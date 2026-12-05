import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';
import { classCount, planOptions, summarize, termName } from '../shared/degree.js';

const course = (code, status, extra = {}) => ({ code, title: code, credits: 3, status, category: 'electives', gened: false, ...extra });
const get = (summary, id) => summary.categories.find((c) => c.id === id);

test('each course counts once overall, even when it meets two requirements', () => {
  const s = summarize([course('MAC 2311C', 'completed', { credits: 4, category: 'math', gened: true })]);
  assert.equal(get(s, 'math').completed, 1);
  assert.equal(get(s, 'gened').completed, 4);
  assert.equal(s.overall.completed, 4);
  assert.equal(summarize([], { genedComplete: true }).overall.completed, 0);
});

test('a lecture and lab complete one requirement only together', () => {
  const lecture = course('PHY 2048', 'completed', { category: 'science' });
  const lab = course('PHY 2048L', 'completed', { category: 'science', credits: 1 });
  assert.equal(get(summarize([lecture]), 'science').completed, 0);
  assert.equal(get(summarize([lecture, lab]), 'science').completed, 1);
  assert.equal(summarize([lecture, lab]).overall.completed, 4);
});

test('choices are capped, extras become elective credit, and review counts nowhere', () => {
  const s = summarize([
    course('MAC 2313', 'completed', { credits: 4, category: 'math' }),
    course('MAP 2302', 'progress', { category: 'math' }),
    course('STA 4164', 'completed', { category: 'math' }),
    course('COP 3330', 'review', { category: 'core' }),
    course('CAP 4630', 'completed', { category: 'tech', credits: 20 }),
  ]);
  const math = get(s, 'math');
  assert.deepEqual([math.target, math.completed, math.progress, math.remaining], [5, 2, 0, 3]);
  assert.equal(get(s, 'tech').completed, 18);
  // The third math choice (in progress) and the two spare technical credits become elective credit.
  assert.deepEqual([get(s, 'electives').completed, get(s, 'electives').progress], [2, 3]);
  assert.equal(get(s, 'core').completed, 0);
  assert.equal(s.overall.review, 3);
});

test('transfer credit under review counts toward the total but fills no bar', () => {
  const s = summarize([course('BSC 1010', 'review', { transfer: true })]);
  assert.equal(s.overall.completed, 3);
  assert.equal(get(s, 'electives').completed, 0);
});

test('a substitute science lecture and lab fill one science choice', () => {
  const s = summarize([
    course('BSC 1010', 'completed', { category: 'science' }),
    course('BSC 1010L', 'completed', { category: 'science', credits: 1 }),
  ]);
  assert.equal(get(s, 'science').completed, 1);
  assert.equal(s.overall.completed, 4);
});

test('credits still needed can take the finish above 120', () => {
  const s = summarize([course('CAP 1000', 'completed', { credits: 110 })], { genedComplete: true });
  assert.deepEqual(get(s, 'math').requiredCredits, [17, 19]);
  assert.deepEqual(get(s, 'math').neededCredits, [17, 19]);
  assert.ok(s.overall.toTake[0] > 10);
  assert.equal(s.overall.finish[0], 110 + s.overall.toTake[0]);
});

test('classes left counts a lecture and lab once, and electives in 3-credit classes', () => {
  const s = summarize([
    course('PHY 2048', 'progress', { category: 'science' }),
    course('PHY 2048L', 'progress', { category: 'science', credits: 1 }),
    course('CAP 4053', 'completed', { category: 'tech', credits: 12 }),
  ], { genedComplete: true });
  const count = classCount(s.categories);
  assert.deepEqual([count.total, count.done, count.left, count.inProgress, count.genedCredits], [30, 4, 26, 1, 0]);
  assert.equal(count.groups.find((g) => g.name === 'Science').classes[0].code, 'PHY 2048 + PHY 2048L');
  assert.equal(count.groups.reduce((n, g) => n + g.classes.length, 0), count.left);
});

test('the planner offers open courses only, starting at Spring 2027', () => {
  assert.deepEqual([0, 4, 5].map(termName), ['Spring 2027', 'Summer 2028', 'Fall 2028']);
  const done = [course('MAC 2311C', 'completed', { category: 'math' })];
  const codes = planOptions(summarize(done).categories, done, [{ code: 'MAC 2312' }]).flatMap((g) => g.courses.map((c) => c.code));
  assert.ok(codes.includes('STA 2023') && codes.includes('MAC 2313'));
  assert.ok(!codes.includes('MAC 2311C') && !codes.includes('MAC 2312'));
});

const db = openDatabase(':memory:');
let server;
let base;
before(async () => {
  server = createApp({ db, secret: 's', appUrl: 'http://localhost:3000' }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => { server.closeAllConnections(); server.close(); db.close(); });

test('courses are saved per user, updated in part, and never recorded twice', async () => {
  const client = () => {
    let cookie = '';
    return async (path, method = 'GET', body) => {
      const r = await fetch(base + path, { method, headers: { 'x-ocanite': '1', cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
      cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return { status: r.status, body: await r.json() };
    };
  };
  const me = client();
  const other = client();
  assert.equal((await me('/academic')).status, 401);
  for (const [user, email] of [[me, 'a@x.edu'], [other, 'b@x.edu']]) {
    await user('/auth/signup', 'POST', { firstName: 'Sam', lastName: 'Lee', email, password: 'correct horse' });
  }
  const made = await me('/academic/courses', 'POST', { code: 'mac2311c', status: 'progress', term: 'Fall 2026' });
  assert.equal(made.status, 201);
  const [saved] = made.body.courses;
  assert.deepEqual([saved.code, saved.title, saved.credits, saved.category], ['MAC 2311C', 'Calculus I', 4, 'math']);
  assert.equal((await me('/academic/courses', 'POST', { code: 'MAC 2311', status: 'completed' })).status, 409);
  const updated = (await me(`/academic/courses/${saved.id}`, 'PUT', { status: 'completed' })).body.courses[0];
  assert.deepEqual([updated.status, updated.term], ['completed', 'Fall 2026']);
  assert.equal((await other(`/academic/courses/${saved.id}`, 'PUT', { status: 'review' })).status, 404);
  assert.equal((await other('/academic')).body.courses.length, 0);
  assert.equal((await me('/academic/settings', 'PUT', { foundation: 'passed' })).body.foundation, 'passed');
  assert.equal((await me('/academic/settings', 'PUT', { genedComplete: true })).body.foundation, 'passed');

  // schedule plan
  const planned = await me('/academic/plan', 'POST', { term: 0, code: 'MAC 2312', title: 'Calculus II', credits: 4 });
  assert.equal(planned.status, 201);
  assert.equal(planned.body.plan.terms, 5);
  assert.equal((await me('/academic/plan', 'POST', { term: 1, code: 'mac2312', title: 'Again', credits: 4 })).status, 409);
  assert.equal((await me('/academic/plan', 'POST', { term: 5, title: 'Too far', credits: 3 })).status, 400);
  assert.equal((await me('/academic/plan-terms', 'PUT', { terms: 6 })).body.plan.terms, 6);
  await me('/academic/plan', 'POST', { term: 5, title: 'CS technical elective', credits: 3 });
  assert.equal((await me('/academic/plan-terms', 'PUT', { terms: 5 })).status, 409);
  assert.equal((await other(`/academic/plan/${planned.body.plan.courses[0].id}`, 'DELETE')).status, 404);
  assert.equal((await other('/academic')).body.plan.courses.length, 0);
  assert.equal(planned.body.courses.length, 1); // planning never changes course records
});

test('technical writing sits in General Education and stays required when the rest is waived', () => {
  const open = get(summarize([], { genedComplete: true }), 'gened');
  assert.deepEqual([open.completed, open.remaining, open.target, Boolean(open.waived)], [36, 3, 39, false]);
  const met = summarize([course('ENC 3241', 'completed', { category: 'gened' })], { genedComplete: true });
  assert.equal(get(met, 'gened').waived, true);
  assert.equal(classCount(met.categories).done, 1);
  assert.equal(met.overall.completed, 3);
});

test('whatever is added to the plan leaves the choices', () => {
  const planned = [];
  const offered = () => planOptions(summarize([]).categories, [], planned).flatMap((g) => g.courses);
  const take = (title) => { const found = offered().find((c) => c.title === title); assert.ok(found, title); planned.push(found); };
  take('CS technical elective 1');
  assert.ok(!offered().some((c) => c.title === 'CS technical elective 1'));
  assert.equal(offered().filter((c) => c.title.startsWith('CS technical elective')).length, 5);
  take('Calculus III');
  take('Approved upper-level math or statistics course 1');
  assert.ok(!offered().some((c) => c.code === 'MAP 2302' || c.title.startsWith('Approved upper-level')));
  assert.ok(offered().some((c) => c.code === 'STA 2023')); // required courses stay until planned
});
