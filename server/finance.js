import { Router } from 'express';
import { ACCOUNTS, BANK_ACCOUNTS, FREQUENCIES, KINDS, parseCents } from '../shared/finance.js';
import { addDays, isDate, localDate } from '../shared/time.js';
import { HttpError } from './errors.js';

function text(value, what) {
  const out = String(value ?? '').trim();
  if (!out) throw new HttpError(400, `Enter ${what}.`);
  if (out.length > 120) throw new HttpError(400, 'Keep names and descriptions under 120 characters.');
  return out;
}

function amount(value, { negative = false, positive = false } = {}) {
  const cents = parseCents(value, { negative });
  if (cents === null || (positive && cents === 0)) {
    throw new HttpError(400, positive ? 'Enter an amount above zero, such as 42.50.' : 'Enter an amount, such as 1250.00.');
  }
  return cents;
}

// The user's time zone may be a day ahead of the server's.
function pastDate(value) {
  if (!isDate(value)) throw new HttpError(400, 'Choose a date.');
  if (value > localDate(addDays(new Date(), 1))) throw new HttpError(400, 'Transactions can’t be dated in the future.');
  return value;
}

const readDebt = (b) => ({ name: text(b.name, 'the debt name'), balance_cents: amount(b.balance) });

function readRecurring(b) {
  const name = text(b.name, 'a name');
  const cents = amount(b.amount, { positive: true });
  if (!Object.hasOwn(FREQUENCIES, b.frequency)) throw new HttpError(400, 'Choose how often it bills.');
  if (!isDate(b.due)) throw new HttpError(400, 'Choose the next due date.');
  return { name, amount_cents: cents, frequency: b.frequency, due: b.due };
}

function readTransaction(b) {
  if (!Object.hasOwn(KINDS, b.kind)) throw new HttpError(400, 'Choose expense, income, or transfer.');
  const row = {
    kind: b.kind,
    date: pastDate(b.date),
    description: text(b.description, b.kind === 'income' ? 'where the money came from' : 'a description'),
    amount_cents: amount(b.amount, { positive: true }),
  };
  if (!Object.hasOwn(ACCOUNTS, b.account)) throw new HttpError(400, 'Choose an account.');
  if (b.kind === 'income' && !BANK_ACCOUNTS.includes(b.account)) throw new HttpError(400, 'Income goes into Checking or Savings.');
  let to = null;
  if (b.kind === 'transfer') {
    if (!BANK_ACCOUNTS.includes(b.account)) throw new HttpError(400, 'Transfers start from Checking or Savings.');
    if (!Object.hasOwn(ACCOUNTS, b.toAccount) || b.toAccount === b.account) {
      throw new HttpError(400, 'Choose a different account to transfer to.');
    }
    to = b.toAccount;
  }
  return { ...row, account: b.account, to_account: to };
}

export function financeRoutes({ db, plaid, requireUser }) {
  const router = Router();
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  /** A balance is what the user last entered, moved by every transaction recorded after it. */
  function balance(userId, account) {
    const set = db.prepare('SELECT * FROM account_balances WHERE user_id = ? AND account = ?').get(userId, account);
    if (!set) return null;
    const { change } = db.prepare(`
      SELECT COALESCE(SUM(CASE
        WHEN kind = 'income' AND account = :account THEN amount_cents
        WHEN kind <> 'income' AND account = :account THEN -amount_cents
        WHEN to_account = :account THEN amount_cents
        ELSE 0 END), 0) AS change
      FROM transactions
      WHERE user_id = :user AND (date > :asOf OR (date = :asOf AND id > :last))
    `).get({ account, user: userId, asOf: set.as_of, last: set.last_txn_id });
    return set.amount_cents + change;
  }

  /** Typed-in records and synced bank records, presented as one picture. */
  function snapshot(userId) {
    const { bank, accounts, transactions } = plaid.overview(userId);
    const entered = entries(userId);
    // A connected account's balance comes from the bank; otherwise from what was typed in.
    const synced = BANK_ACCOUNTS.filter((a) => accounts.some((x) => x.type === a));
    for (const type of synced) {
      const known = accounts.filter((x) => x.type === type && x.balance_cents !== null);
      entered.balances[type] = known.length ? known.reduce((sum, x) => sum + x.balance_cents, 0) : null;
    }
    // Both lists are already newest first, and the sort keeps that order within a day.
    entered.transactions = [...entered.transactions, ...transactions].sort((a, b) => b.date.localeCompare(a.date));
    return { ...entered, synced, bank };
  }

  const entries = (userId) => ({
    debts: all('SELECT * FROM debts WHERE user_id = ? ORDER BY id', userId)
      .map((r) => ({ id: r.id, name: r.name, balanceCents: r.balance_cents })),
    balances: Object.fromEntries(BANK_ACCOUNTS.map((a) => [a, balance(userId, a)])),
    transactions: all('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC, id DESC', userId)
      .map((r) => ({
        id: r.id, kind: r.kind, date: r.date, description: r.description,
        amountCents: r.amount_cents, account: r.account, toAccount: r.to_account,
      })),
    recurring: all('SELECT * FROM recurring WHERE user_id = ? ORDER BY id', userId)
      .map((r) => ({ id: r.id, name: r.name, amountCents: r.amount_cents, frequency: r.frequency, due: r.due })),
  });

  router.use(plaid.routes({ requireUser, snapshot }));

  router.get('/finance', requireUser, (req, res) => res.json(snapshot(req.user.id)));

  router.put('/finance/balances/:account', requireUser, (req, res) => {
    const { account } = req.params;
    if (!BANK_ACCOUNTS.includes(account)) throw new HttpError(404, 'Not found.');
    const cents = amount(req.body.amount, { negative: true });
    const asOf = pastDate(req.body.today);
    const { last } = db.prepare('SELECT COALESCE(MAX(id), 0) AS last FROM transactions').get();
    db.prepare(`INSERT INTO account_balances (user_id, account, amount_cents, as_of, last_txn_id) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, account) DO UPDATE SET amount_cents = excluded.amount_cents, as_of = excluded.as_of, last_txn_id = excluded.last_txn_id`)
      .run(req.user.id, account, cents, asOf, last);
    res.json(snapshot(req.user.id));
  });

  // Table and column names below come only from this file, never from the request.
  function collection(table, read, gone) {
    const ownedId = (req) => {
      const row = db.prepare(`SELECT id FROM ${table} WHERE id = ? AND user_id = ?`).get(Number(req.params.id) || 0, req.user.id);
      if (!row) throw new HttpError(404, gone);
      return row.id;
    };
    router.post(`/finance/${table}`, requireUser, (req, res) => {
      const row = { user_id: req.user.id, ...read(req.body) };
      const columns = Object.keys(row);
      db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...Object.values(row));
      res.status(201).json(snapshot(req.user.id));
    });
    router.put(`/finance/${table}/:id`, requireUser, (req, res) => {
      const id = ownedId(req);
      const row = read(req.body);
      db.prepare(`UPDATE ${table} SET ${Object.keys(row).map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(row), id);
      res.json(snapshot(req.user.id));
    });
    router.delete(`/finance/${table}/:id`, requireUser, (req, res) => {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(ownedId(req));
      res.json(snapshot(req.user.id));
    });
  }

  collection('debts', readDebt, 'That debt no longer exists.');
  collection('transactions', readTransaction, 'That transaction no longer exists.');
  collection('recurring', readRecurring, 'That bill no longer exists.');

  return router;
}
