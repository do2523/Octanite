import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { monthTotals } from '../shared/finance.js';
import { localDate } from '../shared/time.js';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { fakeGoogle } from './fake-google.js';

const dir = mkdtempSync(join(tmpdir(), 'ocanite-'));
const google = fakeGoogle();
let server;
let base;
let db;

async function start() {
  db = openDatabase(join(dir, 'test.db'));
  const app = createApp({
    db, secret: 'test-secret', appUrl: 'http://localhost:3000',
    googleClientId: 'id', googleClientSecret: 'secret', fetchImpl: google.fetchImpl,
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
}
const stop = async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  db.close();
};
before(start);
after(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async function call(path, { method = 'GET', body, headers = { 'x-ocanite': '1' } } = {}) {
    const response = await fetch(`${base}/api${path}`, {
      method, redirect: 'manual',
      headers: { ...headers, cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text.startsWith('{') ? JSON.parse(text) : text };
  };
}

const alice = client();
const bob = client();
const person = (email) => ({ firstName: 'Alice', lastName: 'Ng', email, password: 'correct horse' });

async function connect(user) {
  const first = await user('/google/connect');
  const consent = new URL(first.headers.get('location'));
  assert.equal(consent.hostname, 'accounts.google.com');
  assert.equal(consent.searchParams.get('code_challenge_method'), 'S256');
  const done = await user(`/google/callback?code=abc&state=${consent.searchParams.get('state')}`);
  assert.equal(done.headers.get('location'), 'http://localhost:3000/?google=connected');
}

test('sign up, log in, and refuse bad input', async () => {
  assert.equal((await alice('/auth/signup', { method: 'POST', body: { ...person('a@x.edu'), lastName: '' } })).status, 400);
  const made = await alice('/auth/signup', { method: 'POST', body: person('a@x.edu') });
  assert.equal(made.status, 201);
  assert.equal(made.body.user.firstName, 'Alice');
  assert.equal(made.body.google.connected, false);
  assert.match(made.headers.get('set-cookie'), /HttpOnly/);
  assert.equal((await bob('/auth/signup', { method: 'POST', body: person('A@X.edu') })).status, 409);
  assert.equal((await bob('/auth/signup', { method: 'POST', body: person('b@x.edu') })).status, 201);
  assert.equal((await client()('/auth/login', { method: 'POST', body: { email: 'a@x.edu', password: 'nope' } })).status, 401);
  assert.equal((await client()('/auth/login', { method: 'POST', body: { email: 'a@x.edu', password: 'correct horse' } })).status, 200);
  const stored = db.prepare('SELECT password_hash FROM users').get().password_hash;
  assert.ok(!stored.includes('correct horse'));
});

test('financial records: balances, shared transactions, and privacy', async () => {
  const user = client();
  const other = client();
  await user('/auth/signup', { method: 'POST', body: person('money@x.edu') });
  await other('/auth/signup', { method: 'POST', body: person('other@x.edu') });
  assert.equal((await client()('/finance')).status, 401);

  const today = localDate();
  const add = (body) => user('/finance/transactions', { method: 'POST', body: { date: today, description: 'x', account: 'checking', ...body } });
  await add({ kind: 'expense', amount: '999' }); // already part of the balance entered next
  await user('/finance/balances/checking', { method: 'PUT', body: { amount: '1,000.00', today } });
  await add({ kind: 'income', amount: '500', description: 'Paycheck' });
  await add({ kind: 'expense', amount: '20.50', account: 'credit' });
  await add({ kind: 'expense', amount: '10', date: '2020-01-01' }); // back-dated history
  await user('/finance/balances/savings', { method: 'PUT', body: { amount: '0', today } });
  const after = (await add({ kind: 'transfer', amount: '200', toAccount: 'savings' })).body;
  assert.deepEqual(after.balances, { checking: 130000, savings: 20000 });
  assert.equal(after.transactions.at(-1).date, '2020-01-01');
  assert.deepEqual(monthTotals(after.transactions, today), { income: 50000, transfer: 20000 });

  assert.equal((await add({ kind: 'income', amount: '5', account: 'credit' })).status, 400);
  assert.equal((await add({ kind: 'transfer', amount: '5', toAccount: 'checking' })).status, 400);
  assert.equal((await add({ kind: 'expense', amount: '0' })).status, 400);
  assert.equal((await add({ kind: 'expense', amount: '5', date: '2999-01-01' })).status, 400);

  const debt = (await user('/finance/debts', { method: 'POST', body: { name: 'Loan', balance: '2500' } })).body.debts[0];
  assert.equal(debt.balanceCents, 250000);
  assert.equal((await other(`/finance/debts/${debt.id}`, { method: 'DELETE' })).status, 404);
  assert.equal((await other('/finance')).body.transactions.length, 0);
  const edited = await user(`/finance/debts/${debt.id}`, { method: 'PUT', body: { name: 'Loan', balance: '0' } });
  assert.equal(edited.body.debts[0].balanceCents, 0);
  const bill = await user('/finance/recurring', { method: 'POST', body: { name: 'Rent', amount: '900', frequency: 'monthly', due: today } });
  assert.equal(bill.body.recurring[0].amountCents, 90000);
});

test('planner requires a session and blocks forged requests', async () => {
  assert.equal((await client()('/applications')).status, 401);
  assert.equal((await alice('/applications', { method: 'POST', body: { company: 'X' }, headers: {} })).status, 403);
});

let applicationId;
test('applications and goal work before Google, and stay private', async () => {
  const made = await alice('/applications', { method: 'POST', body: { company: 'Acme', appliedOn: '2026-12-04', hourlyPay: '', status: 'Accepted' } });
  assert.equal(made.status, 201);
  assert.deepEqual([made.body.application.status, made.body.application.hourlyPay], ['Applied', null]);
  applicationId = made.body.application.id;
  const edited = await alice(`/applications/${applicationId}`, { method: 'PATCH', body: { status: 'Interview', hourlyPay: '18.50' } });
  assert.deepEqual([edited.body.application.company, edited.body.application.hourlyPay], ['Acme', 18.5]);
  assert.equal((await alice(`/applications/${applicationId}`, { method: 'PATCH', body: { status: 'Rejected' } })).status, 400);

  assert.equal((await bob('/applications')).body.applications.length, 0);
  assert.equal((await bob(`/applications/${applicationId}`, { method: 'PATCH', body: { company: 'Stolen' } })).status, 404);
  assert.equal((await bob(`/applications/${applicationId}`, { method: 'DELETE' })).status, 404);

  await alice('/goal/2026-11-30', { method: 'PUT', body: { goal: 'Apply to 5 internships' } });
  const goal = await alice('/goal/2026-11-30', { method: 'PUT', body: { progress: 3 } });
  assert.deepEqual([goal.body.goal, goal.body.progress], ['Apply to 5 internships', 3]);
  assert.equal((await alice('/goal/2026-11-30', { method: 'PUT', body: { progress: 6 } })).status, 400);
  assert.equal((await alice('/goal/2026-12-01')).status, 400);
  assert.equal((await bob('/goal/2026-11-30')).body.goal, '');
});

test('data and sessions survive a server restart', async () => {
  await stop();
  await start();
  assert.equal((await alice('/me')).body.user.firstName, 'Alice');
  assert.equal((await alice('/applications')).body.applications[0].company, 'Acme');
});

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const allDay = (id, summary, offset, description) => ({ id, summary, description, start: { date: day(offset) }, end: { date: day(offset + 1) } });

test('Google connection rejects a forged state and stores tokens encrypted', async () => {
  const forged = await alice('/google/callback?code=abc&state=forged');
  assert.match(forged.headers.get('location'), /google=failed/);
  await connect(alice);
  const row = db.prepare('SELECT * FROM google_accounts').get();
  assert.equal(row.email, 'me@example.com');
  assert.notEqual(row.refresh_token, 'refresh');
});

test('assignments sync, sort, and keep manual changes', async () => {
  google.state.events.asg = [
    allDay('later', 'Essay', 9, 'Write a 500 word essay'),
    allDay('soon', 'Reading', 2, '<p>Read 20 pages and answer five questions</p>'),
    allDay('old', 'Old quiz', -3, 'Good luck'),
    allDay('finished', 'Lab', 4, 'Status: Submitted'),
  ];
  const first = (await alice('/assignments')).body;
  assert.equal(first.state, 'ready');
  assert.deepEqual(first.items.map((a) => a.title), ['Old quiz', 'Reading', 'Lab', 'Essay']);
  const find = (data, title) => data.items.find((a) => a.title === title);
  assert.equal(find(first, 'Old quiz').done, false, 'past due is not complete');
  assert.equal(find(first, 'Old quiz').estimateMinutes, null);
  assert.equal(find(first, 'Reading').estimateMinutes, 75);
  assert.deepEqual([find(first, 'Lab').done, find(first, 'Lab').doneSource], [true, 'calendar']);

  await alice(`/assignments/${find(first, 'Reading').id}`, { method: 'PATCH', body: { done: true, estimateMinutes: 40 } });
  await alice(`/assignments/${find(first, 'Lab').id}`, { method: 'PATCH', body: { done: false } });
  assert.equal((await bob(`/assignments/${find(first, 'Lab').id}`, { method: 'PATCH', body: { done: true } })).status, 404);

  google.state.events.asg[1] = allDay('soon', 'Reading (updated)', 3, 'Read 30 pages');
  const second = (await alice('/assignments')).body;
  const reading = find(second, 'Reading (updated)');
  assert.deepEqual([reading.done, reading.estimateMinutes, reading.estimateSource, reading.suggestedMinutes], [true, 40, 'you', 75]);
  assert.equal(find(second, 'Lab').done, false);

  const reset = await alice(`/assignments/${reading.id}`, { method: 'PATCH', body: { estimateMinutes: null } });
  assert.equal(reset.body.assignment.estimateSource, 'description');

  // An event that disappears and returns keeps its checkmark.
  const saved = google.state.events.asg;
  google.state.events.asg = [];
  assert.equal((await alice('/assignments')).body.items.length, 0);
  google.state.events.asg = saved;
  assert.equal(find((await alice('/assignments')).body, 'Reading (updated)').done, true);
});

test('a missing Assignments calendar can be chosen by hand', async () => {
  google.state.calendars = [google.state.calendars[0], { id: 'school', summary: 'School stuff', selected: true }];
  google.state.events.school = [allDay('s1', 'Project', 5, '')];
  delete google.state.events.asg;
  const missing = (await alice('/assignments')).body;
  assert.equal(missing.state, 'choose_calendar');
  assert.equal((await alice('/assignments/calendar', { method: 'PUT', body: { calendarId: 'nope' } })).status, 400);
  await alice('/assignments/calendar', { method: 'PUT', body: { calendarId: 'school' } });
  const chosen = (await alice('/assignments')).body;
  assert.deepEqual([chosen.calendar.name, chosen.items[0].title], ['School stuff', 'Project']);
});

test('schedule returns events without declined ones', async () => {
  google.state.events['me@example.com'] = [
    { id: '1', summary: 'Class', start: { dateTime: '2026-12-04T09:00:00-05:00' }, end: { dateTime: '2026-12-04T10:00:00-05:00' } },
    { id: '2', summary: 'Skipped', start: { dateTime: '2026-12-04T11:00:00-05:00' }, end: { dateTime: '2026-12-04T12:00:00-05:00' }, attendees: [{ self: true, responseStatus: 'declined' }] },
  ];
  const result = await alice('/schedule?timeMin=2026-12-04T05:00:00Z&timeMax=2026-12-05T05:00:00Z&timeZone=America/New_York');
  assert.deepEqual(result.body.events.map((e) => e.title), ['Class']);
});

test('outages keep the saved copy; revoked access asks to reconnect', async () => {
  google.state.down = true;
  const stale = (await alice('/assignments')).body;
  assert.equal(stale.syncError.code, 'google_error');
  assert.equal(stale.items[0].title, 'Project');
  google.state.down = false;

  google.state.revoked = true;
  db.prepare('UPDATE google_accounts SET access_expires_at = 0').run();
  const revoked = (await alice('/assignments')).body;
  assert.equal(revoked.google.needsReconnect, true);
  assert.equal(revoked.items.length, 1);
  google.state.revoked = false;

  await connect(alice);
  assert.equal((await alice('/assignments')).body.calendar.name, 'School stuff');
});

test('log out ends the session', async () => {
  await alice('/auth/logout', { method: 'POST' });
  assert.equal((await alice('/applications')).status, 401);
});
