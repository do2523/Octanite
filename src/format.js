import { addDays, localDate, parseDate } from '../shared/time.js';

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const hour = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const withWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const withYear = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
export const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
export const formatMoney = (cents) => money.format(cents / 100);
const stamp = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const formatStamp = (ms) => stamp.format(ms);
export const formatTime = (ms) => time.format(ms);
export const formatHour = (ms) => hour.format(ms);
export const formatRange = (a, b) => (a === b ? time.format(a) : time.formatRange(a, b));
export const formatShortDate = (date) => shortDate.format(date);

export function formatDay(dateString) {
  const d = parseDate(dateString);
  return d.getFullYear() === new Date().getFullYear() ? shortDate.format(d) : withYear.format(d);
}

export const dueDate = (a) => (a.allDay ? a.due : localDate(new Date(a.due)));

export function isOverdue(a, now = new Date()) {
  return a.allDay ? a.due < localDate(now) : Date.parse(a.due) < now.getTime();
}

export function dueLabel(a, now = new Date()) {
  const day = dueDate(a);
  const today = localDate(now);
  const date = parseDate(day);
  let label;
  if (day === today) label = 'today';
  else if (day === localDate(addDays(now, 1))) label = 'tomorrow';
  else if (day === localDate(addDays(now, -1))) label = 'yesterday';
  else label = date.getFullYear() === now.getFullYear() ? withWeekday.format(date) : withYear.format(date);
  return a.allDay ? `Due ${label}` : `Due ${label} at ${time.format(new Date(a.due))}`;
}
