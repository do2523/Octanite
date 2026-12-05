import { Router } from 'express';
import { AREAS, BASE_TERMS, FOUNDATION, MAX_TERMS, OPEN_CATEGORIES, STATUSES, fixedCategory, normalizeCode, overlaps, slotFor, suggestArea, termName } from '../shared/degree.js';
import { HttpError } from './errors.js';

const short = (value, limit, what) => {
  const out = String(value ?? '').trim();
  if (out.length > limit) throw new HttpError(400, `Keep the ${what} under ${limit} characters.`);
  return out;
};

function readCourse(input) {
  const code = normalizeCode(input.code);
  if (!code) throw new HttpError(400, 'Enter a course code, such as COP 3330.');
  const known = slotFor(code);
  const labPart = known?.pair?.includes(code);
  const title = short(input.title, 120, 'title') || (known ? `${known.title}${labPart ? (code.endsWith('L') ? ' (lab)' : ' (lecture)') : ''}` : '');
  if (!title) throw new HttpError(400, 'Enter the course title.');
  const given = String(input.credits ?? '').trim();
  const credits = given === '' && known && !labPart ? known.credits : Number(given || NaN);
  if (!Number.isFinite(credits) || credits < 0 || credits > 20) throw new HttpError(400, 'Enter the credits, from 0 to 20.');
  const status = input.status ?? 'remaining';
  if (!Object.hasOwn(STATUSES, status)) throw new HttpError(400, 'Choose a status.');
  const fixed = fixedCategory(code);
  const category = fixed ?? input.category;
  if (!fixed && !OPEN_CATEGORIES.includes(category)) throw new HttpError(400, 'Choose what the course counts toward.');
  const gened = category !== 'gened' && Boolean(input.gened);
  const area = category === 'gened' || gened ? (Object.hasOwn(AREAS, input.area) ? input.area : suggestArea(code)) : null;
  return {
    code, title, credits, status, category, area,
    gened: gened ? 1 : 0,
    transfer: input.transfer ? 1 : 0,
    term: short(input.term, 40, 'term'),
    note: short(input.note, 200, 'note'),
  };
}

const toCourse = (r) => ({
  id: r.id, code: r.code, title: r.title, credits: r.credits, term: r.term, status: r.status,
  category: r.category, area: r.area, gened: Boolean(r.gened), transfer: Boolean(r.transfer), note: r.note,
});

export function academicRoutes({ db, requireUser }) {
  const router = Router();

  function snapshot(userId) {
    const settings = db.prepare('SELECT * FROM degree_settings WHERE user_id = ?').get(userId);
    return {
      courses: db.prepare('SELECT * FROM courses WHERE user_id = ? ORDER BY code').all(userId).map(toCourse),
      genedComplete: Boolean(settings?.gened_complete),
      foundation: settings?.foundation ?? 'not_passed',
      plan: {
        terms: db.prepare('SELECT terms FROM plan_settings WHERE user_id = ?').get(userId)?.terms ?? BASE_TERMS,
        courses: db.prepare('SELECT id, term, code, title, credits FROM plan_courses WHERE user_id = ? ORDER BY id').all(userId),
      },
    };
  }

  const owned = (req) => {
    const row = db.prepare('SELECT * FROM courses WHERE id = ? AND user_id = ?').get(Number(req.params.id) || 0, req.user.id);
    if (!row) throw new HttpError(404, 'That course no longer exists.');
    return row;
  };

  function refuseDuplicate(userId, code, ownId = 0) {
    const clash = db.prepare('SELECT id, code FROM courses WHERE user_id = ?').all(userId).find((r) => r.id !== ownId && overlaps(r.code, code));
    if (clash) throw new HttpError(409, `That coursework is already recorded as ${clash.code}. Edit that entry instead, so its credits count once.`);
  }

  router.get('/academic', requireUser, (req, res) => res.json(snapshot(req.user.id)));

  router.put('/academic/settings', requireUser, (req, res) => {
    const now = snapshot(req.user.id);
    const genedComplete = req.body.genedComplete ?? now.genedComplete;
    const foundation = req.body.foundation ?? now.foundation;
    if (typeof genedComplete !== 'boolean' || !Object.hasOwn(FOUNDATION, foundation)) throw new HttpError(400, 'Choose a status.');
    db.prepare(`INSERT INTO degree_settings (user_id, gened_complete, foundation) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET gened_complete = excluded.gened_complete, foundation = excluded.foundation`)
      .run(req.user.id, genedComplete ? 1 : 0, foundation);
    res.json(snapshot(req.user.id));
  });

  // Column names come only from readCourse, never from the request.
  router.post('/academic/courses', requireUser, (req, res) => {
    const row = readCourse(req.body);
    refuseDuplicate(req.user.id, row.code);
    const full = { user_id: req.user.id, ...row };
    const columns = Object.keys(full);
    db.prepare(`INSERT INTO courses (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...Object.values(full));
    res.status(201).json(snapshot(req.user.id));
  });

  // Only the fields sent are changed.
  router.put('/academic/courses/:id', requireUser, (req, res) => {
    const old = owned(req);
    const row = readCourse({ ...toCourse(old), ...req.body });
    if (row.code !== old.code) refuseDuplicate(req.user.id, row.code, old.id);
    db.prepare(`UPDATE courses SET ${Object.keys(row).map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(row), old.id);
    res.json(snapshot(req.user.id));
  });

  router.delete('/academic/courses/:id', requireUser, (req, res) => {
    db.prepare('DELETE FROM courses WHERE id = ?').run(owned(req).id);
    res.json(snapshot(req.user.id));
  });

  router.post('/academic/plan', requireUser, (req, res) => {
    const { terms, courses } = snapshot(req.user.id).plan;
    const term = Number(req.body.term);
    if (!Number.isInteger(term) || term < 0 || term >= terms) throw new HttpError(400, 'Choose a semester.');
    const typed = short(req.body.code, 20, 'course code');
    const code = typed ? normalizeCode(typed) : '';
    if (code === null) throw new HttpError(400, 'Enter a course code such as COP 3330, or leave it blank.');
    const title = short(req.body.title, 120, 'title');
    if (!title) throw new HttpError(400, 'Enter the course title.');
    const credits = Number(String(req.body.credits ?? '').trim() || NaN);
    if (!Number.isFinite(credits) || credits < 0 || credits > 20) throw new HttpError(400, 'Enter the credits, from 0 to 20.');
    const clash = code && courses.find((c) => c.code && overlaps(c.code, code));
    if (clash) throw new HttpError(409, `${clash.code} is already planned for ${termName(clash.term)}.`);
    db.prepare('INSERT INTO plan_courses (user_id, term, code, title, credits) VALUES (?, ?, ?, ?, ?)').run(req.user.id, term, code, title, credits);
    res.status(201).json(snapshot(req.user.id));
  });

  router.delete('/academic/plan/:id', requireUser, (req, res) => {
    const gone = db.prepare('DELETE FROM plan_courses WHERE id = ? AND user_id = ?').run(Number(req.params.id) || 0, req.user.id);
    if (!gone.changes) throw new HttpError(404, 'That planned class no longer exists.');
    res.json(snapshot(req.user.id));
  });

  router.put('/academic/plan-terms', requireUser, (req, res) => {
    const terms = Number(req.body.terms);
    if (!Number.isInteger(terms) || terms < BASE_TERMS || terms > MAX_TERMS) throw new HttpError(400, 'That many semesters isn’t supported.');
    if (snapshot(req.user.id).plan.courses.some((c) => c.term >= terms)) throw new HttpError(409, 'Remove the classes in that semester first.');
    db.prepare('INSERT INTO plan_settings (user_id, terms) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET terms = excluded.terms').run(req.user.id, terms);
    res.json(snapshot(req.user.id));
  });

  return router;
}
