import { addDays, localDate, parseDate } from './time.js';

export const ACCOUNTS = { checking: 'Checking', savings: 'Savings', credit: 'Credit Card' };
/** Accounts that show a balance, can receive income, and can send transfers. */
export const BANK_ACCOUNTS = ['checking', 'savings'];
export const KINDS = { expense: 'Expense', income: 'Income', transfer: 'Transfer between my accounts' };
export const FREQUENCIES = {
  weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', quarterly: 'Every 3 months', yearly: 'Yearly',
};
const STEP_DAYS = { weekly: 7, biweekly: 14 };
const STEP_MONTHS = { monthly: 1, quarterly: 3, yearly: 12 };

/** "$1,250.5" becomes 125050. Returns null for anything that isn't a money amount. */
export function parseCents(value, { negative = false } = {}) {
  const text = String(value ?? '').replace(/[$,\s]/g, '');
  if (!/^-?(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  if (Math.abs(cents) > 100_000_000_000 || (!negative && cents < 0)) return null;
  return cents;
}

/** Adds whole months, keeping to the last day when the target month is shorter. */
function addMonths(date, n) {
  const last = new Date(date.getFullYear(), date.getMonth() + n + 1, 0).getDate();
  return new Date(date.getFullYear(), date.getMonth() + n, Math.min(date.getDate(), last));
}

/** The first due date on or after `today`, repeating from the date the user entered. */
export function nextDue(first, frequency, today = localDate()) {
  const start = parseDate(first);
  let due = first;
  for (let i = 1; due < today; i += 1) {
    due = localDate(STEP_DAYS[frequency]
      ? addDays(start, i * STEP_DAYS[frequency])
      : addMonths(start, i * STEP_MONTHS[frequency]));
  }
  return due;
}

/** Posted totals for the calendar month of `today`. Transfers are never counted as income. */
export function monthTotals(transactions, today = localDate()) {
  const totals = { income: 0, transfer: 0 };
  for (const t of transactions) {
    if (t.pending || !(t.kind in totals) || t.date.slice(0, 7) !== today.slice(0, 7)) continue;
    // A matched bank transfer has two rows; transferCents counts it once.
    totals[t.kind] += t.kind === 'transfer' ? t.transferCents ?? t.amountCents : t.amountCents;
  }
  return totals;
}
