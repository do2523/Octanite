import { Router } from 'express';
import { saysComplete } from '../shared/completion.js';
import { estimateWork } from '../shared/estimate.js';
import { plainText } from '../shared/text.js';
import { addDays, localDate, parseDate } from '../shared/time.js';
import { HttpError } from './errors.js';

const DAY = 24 * 60 * 60 * 1000;
export const PAST_DAYS = 90;
export const FUTURE_DAYS = 365;

function toAssignment(row) {
  const fromCalendar = saysComplete(row.description);
  const estimate = estimateWork(row.description);
  const manualEstimate = row.estimate_override !== null;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    due: row.due,
    allDay: Boolean(row.all_day),
    link: row.link,
    done: row.done_override === null ? fromCalendar : Boolean(row.done_override),
    doneSource: row.done_override !== null ? 'you' : fromCalendar ? 'calendar' : null,
    estimateMinutes: manualEstimate ? row.estimate_override : estimate?.minutes ?? null,
    estimateSource: manualEstimate ? 'you' : estimate ? 'description' : null,
    estimateReasons: manualEstimate ? [] : estimate?.reasons ?? [],
    suggestedMinutes: estimate?.minutes ?? null,
  };
}

/** An all-day event is due on its last day (Google's end date is exclusive). */
function dueOf(event) {
  if (!event.start.date) return { due: new Date(event.start.dateTime).toISOString(), allDay: 0 };
  const last = event.end?.date ? localDate(addDays(parseDate(event.end.date), -1)) : event.start.date;
  return { due: last > event.start.date ? last : event.start.date, allDay: 1 };
}

const sortKey = (a) => Date.parse(a.allDay ? `${a.due}T23:59:59` : a.due);

const isAssignmentsName = (name) => name.trim().toLowerCase() === 'assignments';

export function calendarRoutes({ db, google, requireUser }) {
  const router = Router();

  /** The calendar the user picked, otherwise the one named "Assignments". */
  function resolveAssignmentsCalendar(userId, calendars) {
    const saved = google.account(userId)?.assignments_calendar_id;
    const match = calendars.find((c) => c.id === saved) ?? calendars.find((c) => isAssignmentsName(c.name)) ?? null;
    if (match) {
      db.prepare('UPDATE google_accounts SET assignments_calendar_id = ?, assignments_calendar_name = ? WHERE user_id = ?')
        .run(match.id, match.name, userId);
    }
    return match;
  }

  async function sync(userId, calendar) {
    const now = Date.now();
    const windowStart = now - PAST_DAYS * DAY;
    const events = await google.listEvents(userId, calendar.id, {
      timeMin: new Date(windowStart).toISOString(),
      timeMax: new Date(now + FUTURE_DAYS * DAY).toISOString(),
    });

    // Only source fields are written. done_override and estimate_override are never touched by a sync.
    const upsert = db.prepare(`INSERT INTO assignments (user_id, calendar_id, event_id, title, description, due, all_day, link)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, calendar_id, event_id) DO UPDATE SET title = excluded.title,
        description = excluded.description, due = excluded.due, all_day = excluded.all_day,
        link = excluded.link, removed = 0`);
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE assignments SET removed = 1 WHERE user_id = ? AND calendar_id = ?').run(userId, calendar.id);
      for (const e of events) {
        const { due, allDay } = dueOf(e);
        const link = /^https:\/\//.test(e.htmlLink ?? '') ? e.htmlLink : null;
        upsert.run(userId, calendar.id, e.id, e.summary?.trim() || 'Untitled assignment',
          plainText(e.description).slice(0, 8000), due, allDay, link);
      }
      db.prepare('UPDATE google_accounts SET last_synced_at = ? WHERE user_id = ?').run(now, userId);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const stored = (userId, calendarId) => db
    .prepare('SELECT * FROM assignments WHERE user_id = ? AND calendar_id = ? AND removed = 0')
    .all(userId, calendarId)
    .map(toAssignment)
    .sort((a, b) => sortKey(a) - sortKey(b) || a.title.localeCompare(b.title));

  router.get('/assignments', requireUser, async (req, res) => {
    const userId = req.user.id;
    const status = google.status(userId);
    if (!status.connected && !status.needsReconnect) return res.json({ state: 'not_connected', google: status, items: [] });
    let calendars = [];
    let syncError = null;
    try {
      calendars = await google.listCalendars(userId);
      const calendar = resolveAssignmentsCalendar(userId, calendars);
      if (!calendar) return res.json({ state: 'choose_calendar', google: google.status(userId), calendars, items: [] });
      await sync(userId, calendar);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      // Fall back to the last good copy and say why it may be stale.
      syncError = { code: error.code, message: error.message };
    }
    const account = google.account(userId);
    const calendarId = account?.assignments_calendar_id;
    return res.json({
      state: 'ready',
      google: google.status(userId),
      calendar: calendarId ? { id: calendarId, name: account.assignments_calendar_name } : null,
      calendars,
      syncedAt: account?.last_synced_at ?? null,
      syncError,
      items: calendarId ? stored(userId, calendarId) : [],
    });
  });

  router.put('/assignments/calendar', requireUser, async (req, res) => {
    const calendars = await google.listCalendars(req.user.id);
    const chosen = calendars.find((c) => c.id === req.body.calendarId);
    if (!chosen) throw new HttpError(400, 'Choose one of your Google calendars.');
    db.prepare('UPDATE google_accounts SET assignments_calendar_id = ?, assignments_calendar_name = ?, last_synced_at = NULL WHERE user_id = ?')
      .run(chosen.id, chosen.name, req.user.id);
    res.json({ calendar: { id: chosen.id, name: chosen.name } });
  });

  router.patch('/assignments/:id', requireUser, (req, res) => {
    const find = () => db.prepare('SELECT * FROM assignments WHERE id = ? AND user_id = ?').get(Number(req.params.id) || 0, req.user.id);
    const row = find();
    if (!row) throw new HttpError(404, 'That assignment is no longer in your calendar.');
    const { done, estimateMinutes } = req.body;
    if (done !== undefined && typeof done !== 'boolean') throw new HttpError(400, 'Completion must be checked or unchecked.');
    // null goes back to the estimate from the description.
    if (estimateMinutes !== undefined && estimateMinutes !== null
      && !(Number.isInteger(estimateMinutes) && estimateMinutes >= 1 && estimateMinutes <= 6000)) {
      throw new HttpError(400, 'Enter an estimate between 1 minute and 100 hours.');
    }
    if (done !== undefined) db.prepare('UPDATE assignments SET done_override = ? WHERE id = ?').run(done ? 1 : 0, row.id);
    if (estimateMinutes !== undefined) db.prepare('UPDATE assignments SET estimate_override = ? WHERE id = ?').run(estimateMinutes, row.id);
    res.json({ assignment: toAssignment(find()) });
  });

  router.get('/schedule', requireUser, async (req, res) => {
    const timeMin = String(req.query.timeMin ?? '');
    const timeMax = String(req.query.timeMax ?? '');
    const timeZone = req.query.timeZone ? String(req.query.timeZone) : undefined;
    const span = Date.parse(timeMax) - Date.parse(timeMin);
    if (!(span > 0 && span <= 2 * DAY)) throw new HttpError(400, 'Ask for one day at a time.');
    const calendars = await google.listCalendars(req.user.id);
    const assignmentsCalendar = resolveAssignmentsCalendar(req.user.id, calendars);
    // Deadlines aren't time blocks, so the Assignments calendar stays in the planner column.
    const shown = calendars.filter((c) => c.selected && c.id !== assignmentsCalendar?.id);
    const results = await Promise.allSettled(shown.map((c) => google.listEvents(req.user.id, c.id, { timeMin, timeMax, timeZone })));
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length && failed.length === results.length) throw failed[0].reason;

    const seen = new Set();
    const events = [];
    results.forEach((result, i) => {
      if (result.status !== 'fulfilled') return;
      for (const e of result.value) {
        const self = e.attendees?.find((a) => a.self);
        if (self?.responseStatus === 'declined' || e.eventType === 'workingLocation') continue;
        const start = e.start.dateTime ?? e.start.date;
        const key = `${e.iCalUID ?? e.id}|${start}`;
        if (seen.has(key)) continue; // The same invite can appear on several calendars.
        seen.add(key);
        events.push({
          id: `${shown[i].id}:${e.id}`,
          title: e.summary?.trim() || (e.visibility === 'private' ? 'Busy' : 'Untitled event'),
          location: e.location ?? null,
          calendar: shown[i].name,
          color: shown[i].color,
          allDay: Boolean(e.start.date),
          start,
          end: e.end?.dateTime ?? e.end?.date ?? start,
          busy: e.transparency !== 'transparent',
          link: /^https:\/\//.test(e.htmlLink ?? '') ? e.htmlLink : null,
        });
      }
    });
    res.json({ events, missingCalendars: shown.filter((_, i) => results[i].status === 'rejected').map((c) => c.name) });
  });

  return router;
}
