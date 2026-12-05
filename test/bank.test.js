import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { monthTotals } from '../shared/finance.js';
import { bankTransaction as tx, fakePlaid } from './fake-plaid.js';

const plaid = fakePlaid();
const db = openDatabase(':memory:');
let server;
let base;

before(async () => {
  const app = createApp({
    db, secret: 'test-secret', appUrl: 'http://localhost:3000',
    plaidClientId: 'client', plaidSecret: 'shh', plaidFetch: plaid.fetchImpl,
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); db.close(); });

function client() {
  let cookie = '';
  return async (path, method = 'GET', body) => {
    const response = await fetch(`${base}/api${path}`, {
      method, headers: { 'x-ocanite': '1', cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await response.text();
    return { status: response.status, text, body: text.startsWith('{') ? JSON.parse(text) : null };
  };
}

const owner = client();
const stranger = client();
const signUp = (user, email) => user('/auth/signup', 'POST', { firstName: 'Sam', lastName: 'Lee', email, password: 'correct horse' });
const cursor = () => db.prepare('SELECT cursor FROM plaid_items').get().cursor;
const byName = (data) => Object.fromEntries(data.transactions.map((t) => [t.description, t]));

test('connecting keeps the access token encrypted and on the server', async () => {
  await signUp(owner, 'owner@x.edu');
  await signUp(stranger, 'stranger@x.edu');
  assert.equal((await client()('/plaid/sync', 'POST')).status, 401);
  assert.equal((await owner('/plaid/sync', 'POST')).status, 409);
  assert.equal((await owner('/plaid/link-token', 'POST', {})).body.linkToken, 'link-sandbox-token');
  const request = plaid.state.requests.at(-1);
  assert.equal(request.host, 'sandbox.plaid.com');
  assert.deepEqual(request.body.products, ['transactions']);

  const made = await owner('/plaid/connect', 'POST', { publicToken: 'public', institutionName: 'First Platypus' });
  assert.equal(made.status, 201);
  assert.ok(!made.text.includes('access-sandbox'));
  assert.ok(!db.prepare('SELECT access_token FROM plaid_items').get().access_token.includes('access-sandbox'));
  assert.equal(made.body.bank.items[0].accounts.length, 3); // the investment account is left out
  assert.deepEqual(made.body.balances, { checking: 11000, savings: 21000 });
  assert.equal(made.body.bank.items[0].lastSyncedAt, null);
  assert.equal((await owner('/plaid/connect', 'POST', { publicToken: 'public' })).status, 409);
  assert.equal(plaid.state.removed, 1);
});

test('a sync that fails part way saves nothing and can be retried', async () => {
  plaid.state.pages[''] = { added: [tx('Paycheck', 'chk', '2026-12-01', -900, 'INCOME', 'INCOME_SALARY')], has_more: true, next_cursor: 'p2' };
  plaid.state.pages.p2 = {
    added: [
      tx('Move out', 'chk', '2026-12-01', 200, 'TRANSFER_OUT', 'TRANSFER_OUT_ACCOUNT_TRANSFER'),
      tx('Move in', 'sav', '2026-12-02', -200, 'INCOME', 'INCOME_OTHER'),
      tx('Card payment', 'chk', '2026-12-02', 50, 'LOAN_PAYMENTS', 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'),
      tx('Card credited', 'card', '2026-12-03', -50, 'LOAN_PAYMENTS', 'LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'),
      tx('Refund', 'chk', '2026-12-03', -15, 'GENERAL_MERCHANDISE', 'GENERAL_MERCHANDISE_OTHER'),
      tx('Coffee pending', 'card', '2026-12-03', 4.5, 'FOOD_AND_DRINK', 'FOOD_AND_DRINK_COFFEE', { pending: true }),
      tx('Tips pending', 'chk', '2026-12-03', -30, 'INCOME', 'INCOME_OTHER', { pending: true }),
    ],
    next_cursor: 'done',
  };
  plaid.state.fail['sync:p2'] = ['INSTITUTION_DOWN'];
  const failed = await owner('/plaid/sync', 'POST');
  assert.equal(failed.body.failures.length, 1);
  assert.equal(failed.body.transactions.length, 0);
  assert.equal(failed.body.bank.items[0].lastSyncedAt, null);
  assert.equal(cursor(), '');

  const retried = await owner('/plaid/sync', 'POST');
  assert.deepEqual(retried.body.failures, []);
  assert.equal(retried.body.transactions.length, 8);
  assert.equal(cursor(), 'done');
  assert.ok(retried.body.bank.items[0].lastSyncedAt);
});

test('income counts posted money only, and never transfers between own accounts', async () => {
  const data = (await owner('/finance')).body;
  const found = byName(data);
  assert.equal(found.Paycheck.kind, 'income');
  assert.equal(found['Move in'].kind, 'transfer'); // matched to the checking side despite its category
  assert.equal(found['Move in'].otherAccount, 'checking');
  assert.equal(found['Card credited'].kind, 'transfer');
  assert.equal(found.Refund.kind, 'credit');
  assert.equal(found['Tips pending'].pending, true);
  assert.deepEqual(monthTotals(data.transactions, '2026-12-04'), { income: 90000, transfer: 25000 });
  assert.equal((await stranger('/finance')).body.transactions.length, 0);
});

test('later syncs apply changes and removals without duplicates', async () => {
  plaid.state.pages.done = {
    added: [tx('Coffee', 'card', '2026-12-04', 4.75, 'FOOD_AND_DRINK', 'FOOD_AND_DRINK_COFFEE', { pending_transaction_id: 'Coffee pending' })],
    modified: [tx('Paycheck', 'chk', '2026-12-01', -950, 'INCOME', 'INCOME_SALARY')],
    removed: [{ transaction_id: 'Coffee pending', account_id: 'card' }],
    next_cursor: 'later',
  };
  plaid.state.accounts[0].balances = { current: 800, available: 777.77 }; // pending spending
  plaid.state.accounts[2].balances = { current: 410, available: 1590 }; // available credit isn't debt
  // Data changing mid-pagination restarts from the saved cursor.
  plaid.state.fail['sync:done'] = ['TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'];
  const first = (await owner('/plaid/sync', 'POST')).body;
  assert.deepEqual(first.failures, []);
  assert.equal(first.transactions.length, 8);
  assert.equal(byName(first).Paycheck.amountCents, 95000);
  assert.equal(byName(first)['Coffee pending'], undefined);
  assert.equal(first.balances.checking, 77777);
  assert.equal(first.bank.items[0].accounts.find((a) => a.type === 'credit').balanceCents, 41000);
  const again = (await owner('/plaid/sync', 'POST')).body;
  assert.equal(again.transactions.length, 8);
  assert.equal(cursor(), 'later');
});

test('an expired bank login is flagged, and disconnecting removes its data', async () => {
  plaid.state.fail['sync:later'] = ['ITEM_LOGIN_REQUIRED'];
  const failed = (await owner('/plaid/sync', 'POST')).body;
  assert.equal(failed.bank.items[0].needsSignIn, true);
  const id = failed.bank.items[0].id;
  await owner('/plaid/link-token', 'POST', { itemId: id });
  assert.equal(plaid.state.requests.at(-1).body.access_token, 'access-sandbox-secret');
  assert.equal(plaid.state.requests.at(-1).body.products, undefined);
  assert.equal((await stranger('/plaid/link-token', 'POST', { itemId: id })).status, 404);
  assert.equal((await stranger(`/plaid/items/${id}`, 'DELETE')).status, 404);
  const gone = (await owner(`/plaid/items/${id}`, 'DELETE')).body;
  assert.deepEqual([gone.bank.items.length, gone.transactions.length], [0, 0]);
  assert.equal(gone.balances.checking, null);
});
