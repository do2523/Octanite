import { Router } from 'express';
import { classify } from '../shared/bank.js';
import { HttpError } from './errors.js';

const ENVIRONMENTS = ['sandbox', 'production'];
const PAGE_SIZE = 500;
const MAX_PAGES = 200;
const RESTARTS = 3;
const MUTATED = 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION';

const MESSAGES = {
  ITEM_LOGIN_REQUIRED: 'Your bank needs you to sign in again.',
  INSTITUTION_DOWN: 'The bank isn’t responding right now. Try again later.',
  INSTITUTION_NOT_RESPONDING: 'The bank isn’t responding right now. Try again later.',
  RATE_LIMIT_EXCEEDED: 'Too many requests to the bank. Wait a minute and try again.',
  INVALID_API_KEYS: 'The Plaid keys on this server were rejected. Check them in .env.',
};

class PlaidError extends HttpError {
  constructor(code, message) {
    super(502, message ?? MESSAGES[code] ?? 'The bank connection didn’t respond. Try again in a moment.', 'plaid_error');
    this.plaidCode = code;
  }
}

/** The account types Ocanite shows. Anything else is ignored. */
function accountType(a) {
  if (a.type === 'depository' && (a.subtype === 'checking' || a.subtype === 'savings')) return a.subtype;
  if (a.type === 'credit' && a.subtype === 'credit card') return 'credit';
  return null;
}

const toCents = (n) => (typeof n === 'number' ? Math.round(n * 100) : null);

/**
 * Checking and savings show what's available, which already reflects pending activity and matches
 * the bank's app. For a credit card, "available" is unused credit, so the amount owed is `current`.
 */
function shownBalance(a, type) {
  const { available, current } = a.balances ?? {};
  return toCents(type === 'credit' ? current : available ?? current);
}

export function createPlaid({ db, vault, clientId, secret, environment = 'sandbox', fetchImpl = fetch }) {
  const configured = Boolean(clientId && secret) && ENVIRONMENTS.includes(environment);
  const running = new Map();

  async function call(path, body) {
    if (!configured) throw new HttpError(503, 'Bank sync isn’t set up on this server yet. See README.md.', 'plaid_unconfigured');
    let response;
    let data;
    try {
      response = await fetchImpl(`https://${environment}.plaid.com${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'PLAID-CLIENT-ID': clientId, 'PLAID-SECRET': secret, 'Plaid-Version': '2020-09-14' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
      });
      data = await response.json();
    } catch {
      throw new PlaidError('UNREACHABLE', 'Couldn’t reach Plaid. Check the connection and try again.');
    }
    if (!response.ok) {
      // Only Plaid's error code is logged, never the request, which carries keys and tokens.
      if (data.error_code !== MUTATED) console.warn('Plaid error', path, response.status, data.error_code ?? '');
      throw new PlaidError(data.error_code ?? 'UNKNOWN');
    }
    return data;
  }

  const items = (userId) => db.prepare('SELECT * FROM plaid_items WHERE user_id = ? ORDER BY id').all(userId);
  const ownedItem = (userId, id) => {
    const row = db.prepare('SELECT * FROM plaid_items WHERE id = ? AND user_id = ?').get(Number(id) || 0, userId);
    if (!row) throw new HttpError(404, 'That bank connection no longer exists.');
    return row;
  };

  function openToken(item) {
    try {
      return vault.open(item.access_token);
    } catch {
      throw new HttpError(409, 'This connection can’t be read anymore. Disconnect it and connect again.');
    }
  }

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      work();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function saveAccounts(userId, itemId, accounts) {
    const save = db.prepare(`INSERT INTO plaid_accounts (account_id, item_id, user_id, name, mask, type, balance_cents)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(account_id) DO UPDATE SET name = excluded.name, mask = excluded.mask, type = excluded.type, balance_cents = excluded.balance_cents`);
    for (const a of accounts) {
      const type = accountType(a);
      if (!type) continue;
      save.run(a.account_id, itemId, userId, a.name, a.mask ?? null, type, shownBalance(a, type));
    }
  }

  /** Collects every page after `cursor`. Nothing is written until the whole set has arrived. */
  async function changesSince(token, cursor) {
    for (let attempt = 1; ; attempt += 1) {
      const pages = [];
      let next = cursor;
      try {
        let page;
        do {
          page = await call('/transactions/sync', { access_token: token, count: PAGE_SIZE, ...(next ? { cursor: next } : {}) });
          pages.push(page);
          next = page.next_cursor;
          if (pages.length > MAX_PAGES) throw new PlaidError('TOO_MANY_PAGES');
        } while (page.has_more);
        return { pages, cursor: next, status: page.transactions_update_status };
      } catch (error) {
        // Plaid requires starting again from the first cursor if data changed between pages.
        if (error.plaidCode !== MUTATED || attempt >= RESTARTS) throw error;
      }
    }
  }

  async function syncItem(item) {
    const token = openToken(item);
    const changes = await changesSince(token, item.cursor);
    const { accounts } = await call('/accounts/balance/get', { access_token: token });
    const ready = changes.status !== 'NOT_READY';

    // The changes and the new cursor are saved together, or not at all.
    transaction(() => {
      if (!db.prepare('SELECT 1 FROM plaid_items WHERE id = ?').get(item.id)) return; // disconnected meanwhile
      saveAccounts(item.user_id, item.id, accounts);
      const upsert = db.prepare(`INSERT INTO plaid_transactions
        (transaction_id, item_id, user_id, account_id, date, description, amount_cents, category, detail, pending)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(transaction_id) DO UPDATE SET account_id = excluded.account_id, date = excluded.date,
          description = excluded.description, amount_cents = excluded.amount_cents, category = excluded.category,
          detail = excluded.detail, pending = excluded.pending`);
      const remove = db.prepare('DELETE FROM plaid_transactions WHERE transaction_id = ? AND item_id = ?');
      for (const page of changes.pages) {
        for (const t of [...page.added, ...page.modified]) {
          upsert.run(
            t.transaction_id, item.id, item.user_id, t.account_id, t.date, t.merchant_name || t.name || 'Transaction',
            toCents(t.amount), t.personal_finance_category?.primary ?? '', t.personal_finance_category?.detailed ?? '', t.pending ? 1 : 0,
          );
        }
        for (const t of page.removed) remove.run(t.transaction_id, item.id);
      }
      db.prepare(`UPDATE plaid_items SET cursor = ?, history_status = ?, error_code = NULL,
        last_synced_at = CASE WHEN ? THEN ? ELSE last_synced_at END WHERE id = ?`)
        .run(changes.cursor ?? '', changes.status ?? null, ready ? 1 : 0, Date.now(), item.id);
    });
  }

  /** Syncs every connected bank. One bank failing doesn't undo the others. */
  async function syncAll(userId) {
    const failures = [];
    for (const item of items(userId)) {
      try {
        await syncItem(item);
      } catch (error) {
        if (!(error instanceof HttpError)) console.error(error);
        if (error.plaidCode) db.prepare('UPDATE plaid_items SET error_code = ? WHERE id = ?').run(error.plaidCode, item.id);
        failures.push({
          itemId: item.id,
          name: item.institution_name,
          message: error instanceof HttpError ? error.message : 'Saving the update failed. Try again.',
        });
      }
    }
    return failures;
  }

  // A second Sync while one is running waits for the same result instead of racing it.
  function sync(userId) {
    if (!configured) throw new HttpError(503, 'Bank sync isn’t set up on this server yet. See README.md.', 'plaid_unconfigured');
    if (items(userId).length === 0) throw new HttpError(409, 'Connect a bank account first.');
    if (!running.has(userId)) running.set(userId, syncAll(userId).finally(() => running.delete(userId)));
    return running.get(userId);
  }

  async function linkToken(userId, itemId) {
    const base = { client_name: 'Ocanite', language: 'en', country_codes: ['US'], user: { client_user_id: String(userId) } };
    const body = itemId
      ? { ...base, access_token: openToken(ownedItem(userId, itemId)) } // update mode, to sign in again
      : {
        ...base,
        products: ['transactions'],
        transactions: { days_requested: 730 },
        account_filters: { depository: { account_subtypes: ['checking', 'savings'] }, credit: { account_subtypes: ['credit card'] } },
      };
    return (await call('/link/token/create', body)).link_token;
  }

  async function connect(userId, publicToken, institutionName) {
    if (typeof publicToken !== 'string' || !publicToken) throw new HttpError(400, 'The bank connection didn’t finish. Try again.');
    const { access_token: token, item_id: plaidItemId } = await call('/item/public_token/exchange', { public_token: publicToken });
    const discard = () => call('/item/remove', { access_token: token }).catch(() => {});
    try {
      const { accounts, item } = await call('/accounts/get', { access_token: token });
      const supported = accounts.filter(accountType);
      if (!supported.length) throw new HttpError(400, 'That bank didn’t share a checking, savings, or credit card account.');
      const institution = item?.institution_id ?? null;
      const known = db.prepare(`SELECT a.mask, a.type FROM plaid_accounts a JOIN plaid_items i ON i.id = a.item_id
        WHERE i.user_id = ? AND i.institution_id = ?`).all(userId, institution);
      if (supported.some((a) => known.some((k) => k.mask === (a.mask ?? null) && k.type === accountType(a)))) {
        throw new HttpError(409, 'Those accounts are already connected.');
      }
      const name = String(institutionName || item?.institution_name || 'Bank').trim().slice(0, 80);
      transaction(() => {
        const { lastInsertRowid } = db.prepare(
          'INSERT INTO plaid_items (user_id, item_id, access_token, institution_id, institution_name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ).run(userId, plaidItemId, vault.seal(token), institution, name, Date.now());
        saveAccounts(userId, Number(lastInsertRowid), supported);
      });
    } catch (error) {
      await discard();
      throw error;
    }
  }

  async function disconnect(userId, id) {
    const item = ownedItem(userId, id);
    let token = null;
    try { token = vault.open(item.access_token); } catch { /* unreadable, so only the local copy can go */ }
    if (token && configured) {
      try {
        await call('/item/remove', { access_token: token });
      } catch (error) {
        if (!['ITEM_NOT_FOUND', 'INVALID_ACCESS_TOKEN'].includes(error.plaidCode)) throw error;
      }
    }
    db.prepare('DELETE FROM plaid_items WHERE id = ?').run(item.id);
  }

  /** What the page may see. Access tokens, cursors and Plaid ids stay on the server. */
  function overview(userId) {
    const accounts = db.prepare('SELECT * FROM plaid_accounts WHERE user_id = ? ORDER BY rowid').all(userId);
    const rows = db.prepare(`SELECT t.*, a.type FROM plaid_transactions t JOIN plaid_accounts a ON a.account_id = t.account_id
      WHERE t.user_id = ? ORDER BY t.date DESC, t.rowid DESC`).all(userId);
    return {
      bank: {
        configured,
        sandbox: environment === 'sandbox',
        items: items(userId).map((i) => ({
          id: i.id,
          name: i.institution_name,
          lastSyncedAt: i.last_synced_at,
          history: i.history_status,
          needsSignIn: i.error_code === 'ITEM_LOGIN_REQUIRED',
          accounts: accounts.filter((a) => a.item_id === i.id)
            .map((a, n) => ({ key: `${i.id}-${n}`, name: a.name, mask: a.mask, type: a.type, balanceCents: a.balance_cents })),
        })),
      },
      accounts,
      transactions: classify(rows.map((r) => ({
        id: r.transaction_id, accountId: r.account_id, account: r.type, date: r.date, description: r.description,
        amountCents: r.amount_cents, category: r.category, detail: r.detail, pending: Boolean(r.pending),
      }))),
    };
  }

  function routes({ requireUser, snapshot }) {
    const router = Router();
    router.post('/plaid/link-token', requireUser, async (req, res) => {
      res.json({ linkToken: await linkToken(req.user.id, req.body.itemId) });
    });
    router.post('/plaid/connect', requireUser, async (req, res) => {
      await connect(req.user.id, req.body.publicToken, req.body.institutionName);
      res.status(201).json(snapshot(req.user.id));
    });
    router.post('/plaid/sync', requireUser, async (req, res) => {
      const failures = await sync(req.user.id);
      res.json({ ...snapshot(req.user.id), failures });
    });
    router.delete('/plaid/items/:id', requireUser, async (req, res) => {
      await disconnect(req.user.id, req.params.id);
      res.json(snapshot(req.user.id));
    });
    return router;
  }

  return { overview, routes };
}
