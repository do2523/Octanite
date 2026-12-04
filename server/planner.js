import { Router } from 'express';
import { isDate } from '../shared/time.js';
import { HttpError } from './errors.js';

export const STATUSES = ['Applied', 'Interview', 'Accepted'];

const toApplication = (r) => ({
  id: r.id,
  company: r.company,
  appliedOn: r.applied_on,
  hourlyPay: r.pay_cents === null ? null : r.pay_cents / 100,
  status: r.status,
});

function readApplication(body) {
  const company = String(body.company ?? '').trim();
  if (!company) throw new HttpError(400, 'Enter the company name.');
  if (company.length > 120) throw new HttpError(400, 'Company names can be up to 120 characters.');
  if (!isDate(body.appliedOn)) throw new HttpError(400, 'Choose the date you applied.');
  let pay = null;
  if (body.hourlyPay !== null && body.hourlyPay !== undefined && String(body.hourlyPay).trim() !== '') {
    pay = Number(body.hourlyPay);
    if (!Number.isFinite(pay) || pay < 0 || pay > 10000) {
      throw new HttpError(400, 'Hourly pay should be a number from 0 to 10,000, or left blank.');
    }
    pay = Math.round(pay * 100);
  }
  if (!STATUSES.includes(body.status)) throw new HttpError(400, 'Status must be Applied, Interview, or Accepted.');
  return { company, appliedOn: body.appliedOn, pay, status: body.status };
}

export function plannerRoutes({ db, requireUser }) {
  const router = Router();
  const byId = (id) => db.prepare('SELECT * FROM applications WHERE id = ?').get(id);

  const owned = (req) => {
    const row = db.prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?').get(Number(req.params.id) || 0, req.user.id);
    if (!row) throw new HttpError(404, 'That application no longer exists.');
    return row;
  };

  router.get('/applications', requireUser, (req, res) => {
    const rows = db.prepare('SELECT * FROM applications WHERE user_id = ? ORDER BY applied_on DESC, id DESC').all(req.user.id);
    res.json({ applications: rows.map(toApplication) });
  });

  router.post('/applications', requireUser, (req, res) => {
    const a = readApplication({ ...req.body, status: 'Applied' });
    const { lastInsertRowid } = db.prepare(
      'INSERT INTO applications (user_id, company, applied_on, pay_cents, status, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(req.user.id, a.company, a.appliedOn, a.pay, a.status, Date.now());
    res.status(201).json({ application: toApplication(byId(lastInsertRowid)) });
  });

  router.patch('/applications/:id', requireUser, (req, res) => {
    const row = owned(req);
    const a = readApplication({ ...toApplication(row), ...req.body });
    db.prepare('UPDATE applications SET company = ?, applied_on = ?, pay_cents = ?, status = ? WHERE id = ?')
      .run(a.company, a.appliedOn, a.pay, a.status, row.id);
    res.json({ application: toApplication(byId(row.id)) });
  });

  router.delete('/applications/:id', requireUser, (req, res) => {
    db.prepare('DELETE FROM applications WHERE id = ?').run(owned(req).id);
    res.status(204).end();
  });

  // A week is identified by the date of its Monday.
  const week = (value) => {
    if (!isDate(value) || new Date(`${value}T00:00:00Z`).getUTCDay() !== 1) throw new HttpError(400, 'A week starts on a Monday.');
    return value;
  };
  const goalFor = (userId, start) => {
    const row = db.prepare('SELECT goal, progress FROM weekly_goals WHERE user_id = ? AND week_start = ?').get(userId, start);
    return { weekStart: start, goal: row?.goal ?? '', progress: row?.progress ?? 0 };
  };

  router.get('/goal/:week', requireUser, (req, res) => res.json(goalFor(req.user.id, week(req.params.week))));

  router.put('/goal/:week', requireUser, (req, res) => {
    const start = week(req.params.week);
    const next = { ...goalFor(req.user.id, start), ...req.body };
    const goal = String(next.goal ?? '').trim();
    if (goal.length > 140) throw new HttpError(400, 'Keep the goal under 140 characters.');
    if (!Number.isInteger(next.progress) || next.progress < 0 || next.progress > 5) throw new HttpError(400, 'Progress goes from 0 to 5.');
    db.prepare(`INSERT INTO weekly_goals (user_id, week_start, goal, progress) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, week_start) DO UPDATE SET goal = excluded.goal, progress = excluded.progress`)
      .run(req.user.id, start, goal, next.progress);
    res.json(goalFor(req.user.id, start));
  });

  return router;
}
