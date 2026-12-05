import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  verifier TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS google_accounts (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT,
  refresh_token TEXT,
  access_token TEXT,
  access_expires_at INTEGER NOT NULL DEFAULT 0,
  assignments_calendar_id TEXT,
  assignments_calendar_name TEXT,
  last_synced_at INTEGER
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company TEXT NOT NULL,
  applied_on TEXT NOT NULL,
  pay_cents INTEGER,
  status TEXT NOT NULL CHECK (status IN ('Applied','Interview','Accepted')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS applications_user ON applications(user_id);
CREATE TABLE IF NOT EXISTS weekly_goals (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start TEXT NOT NULL,
  goal TEXT NOT NULL,
  progress INTEGER NOT NULL CHECK (progress BETWEEN 0 AND 5),
  PRIMARY KEY (user_id, week_start)
);
CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  calendar_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  due TEXT NOT NULL,
  all_day INTEGER NOT NULL,
  link TEXT,
  removed INTEGER NOT NULL DEFAULT 0,
  done_override INTEGER,
  estimate_override INTEGER,
  UNIQUE (user_id, calendar_id, event_id)
);
CREATE TABLE IF NOT EXISTS debts (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  balance_cents INTEGER NOT NULL CHECK (balance_cents >= 0)
);
CREATE INDEX IF NOT EXISTS debts_user ON debts(user_id);
CREATE TABLE IF NOT EXISTS account_balances (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account TEXT NOT NULL CHECK (account IN ('checking','savings')),
  amount_cents INTEGER NOT NULL,
  as_of TEXT NOT NULL,
  last_txn_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, account)
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income','transfer')),
  date TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  account TEXT NOT NULL CHECK (account IN ('checking','savings','credit')),
  to_account TEXT CHECK (to_account IN ('checking','savings','credit'))
);
CREATE INDEX IF NOT EXISTS transactions_user ON transactions(user_id, date);
CREATE TABLE IF NOT EXISTS recurring (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  frequency TEXT NOT NULL,
  due TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS recurring_user ON recurring(user_id);
CREATE TABLE IF NOT EXISTS plaid_items (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL UNIQUE,
  access_token TEXT NOT NULL,
  institution_id TEXT,
  institution_name TEXT NOT NULL,
  cursor TEXT NOT NULL DEFAULT '',
  history_status TEXT,
  error_code TEXT,
  last_synced_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS plaid_accounts (
  account_id TEXT PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES plaid_items(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mask TEXT,
  type TEXT NOT NULL CHECK (type IN ('checking','savings','credit')),
  balance_cents INTEGER
);
CREATE TABLE IF NOT EXISTS plaid_transactions (
  transaction_id TEXT PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES plaid_items(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL,
  date TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  category TEXT NOT NULL,
  detail TEXT NOT NULL,
  pending INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS plaid_transactions_user ON plaid_transactions(user_id, date);
CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  credits REAL NOT NULL CHECK (credits >= 0),
  term TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('remaining','progress','completed','review')),
  category TEXT NOT NULL,
  area TEXT,
  gened INTEGER NOT NULL DEFAULT 0,
  transfer INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (user_id, code)
);
CREATE TABLE IF NOT EXISTS plan_courses (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  term INTEGER NOT NULL CHECK (term >= 0),
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  credits REAL NOT NULL CHECK (credits >= 0)
);
CREATE INDEX IF NOT EXISTS plan_courses_user ON plan_courses(user_id);
CREATE TABLE IF NOT EXISTS plan_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  terms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS degree_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  gened_complete INTEGER NOT NULL DEFAULT 0,
  foundation TEXT NOT NULL DEFAULT 'not_passed'
);
`;

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}
