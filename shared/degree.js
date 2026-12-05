/**
 * UCF B.S. Computer Science requirements, from the 2023-2024 CS flowchart and semester plan.
 * Course history is never listed here: it belongs to each user's own records.
 */
export const DEGREE_CREDITS = 120;

export const STATUSES = { remaining: 'Not taken', progress: 'In progress', completed: 'Completed', review: 'Needs review' };
export const FOUNDATION = { not_passed: 'Not passed yet', scheduled: 'Scheduled', passed: 'Passed' };
export const AREAS = { composition: 'Composition', communication: 'Communication', humanities: 'Humanities', social: 'Social science', other: 'Other Gen Ed' };

export const CATEGORIES = [
  { id: 'gened', name: 'General Education', unit: 'credits', target: 36 },
  { id: 'math', name: 'Math & Statistics', unit: 'courses', choose: 2, choiceName: 'Approved upper-level math or statistics course' },
  { id: 'science', name: 'Science', unit: 'courses', choose: 2, choiceName: 'Approved science course' },
  { id: 'core', name: 'Computer Science Core', unit: 'courses' },
  { id: 'tech', name: 'CS Technical Electives', unit: 'credits', target: 18 },
  // The semester plan has two 3-credit free electives.
  { id: 'electives', name: 'Prerequisites', unit: 'credits', target: 6 },
  { id: 'design', name: 'Senior Design', unit: 'courses' },
];

/** Categories a course outside the flowchart may be filed under. */
// Science is here so an accepted substitute, such as a transfer biology course, can fill a science choice.
export const OPEN_CATEGORIES = ['gened', 'science', 'tech', 'electives'];

const slot = (category, code, title, credits, extra = {}) => ({ category, code, title, credits, ...extra });
const choice = (category, code, title, credits, extra = {}) => slot(category, code, title, credits, { ...extra, choice: true });
const withLab = (code) => [code, `${code}L`];
const gated = { gate: true };

export const SLOTS = [
  slot('math', 'MAC 2311C', 'Calculus I', 4, { also: ['MAC 2311'] }),
  slot('math', 'MAC 2312', 'Calculus II', 4, { also: ['MAC 2312C'] }),
  slot('math', 'STA 2023', 'Statistical Methods I', 3),
  choice('math', 'MAC 2313', 'Calculus III', 4, { also: ['MAC 2313C'] }),
  choice('math', 'MAP 2302', 'Differential Equations', 3),
  choice('math', 'MAS 3105', 'Matrix and Linear Algebra', 4),
  choice('math', 'MAS 3106', 'Linear Algebra', 4),
  slot('science', 'PHY 2048C', 'Physics I with lab', 4, { pair: withLab('PHY 2048') }),
  slot('science', 'PHY 2049C', 'Physics II with lab', 4, { pair: withLab('PHY 2049') }),
  choice('science', 'BSC 2010C', 'Biology I', 4, { pair: withLab('BSC 2010') }),
  choice('science', 'BSC 2011C', 'Biology II', 4, { pair: withLab('BSC 2011') }),
  choice('science', 'CHM 2045C', 'Chemistry Fundamentals I', 4, { pair: withLab('CHM 2045') }),
  choice('science', 'CHM 2046', 'Chemistry Fundamentals II', 3),
  choice('science', 'PHY 3101', 'Physics for Engineers and Scientists III', 3),
  slot('core', 'COP 3223C', 'Introduction to Programming with C', 3, { also: ['COP 3223'] }),
  slot('core', 'COP 3502C', 'Computer Science I', 3, { also: ['COP 3502'] }),
  slot('core', 'COP 3330', 'Object Oriented Programming', 3),
  slot('core', 'COT 3100C', 'Introduction to Discrete Structures', 3, { also: ['COT 3100'] }),
  slot('core', 'CDA 3103C', 'Computer Logic and Organization', 3, { also: ['CDA 3103'] }),
  slot('core', 'COP 3402', 'Systems Software', 3),
  slot('core', 'COP 3503C', 'Computer Science II', 3, { also: ['COP 3503'] }),
  slot('core', 'CIS 3360', 'Security in Computing', 3),
  slot('core', 'COP 4331C', 'Processes for Object-Oriented Software Development', 3, { ...gated, also: ['COP 4331'] }),
  slot('core', 'COT 4210', 'Discrete Computational Structures', 3, gated),
  // Technical writing: listed with General Education, and still required when the rest is waived.
  slot('gened', 'ENC 3241', 'Technical Report Writing (or ENC 3250)', 3, { also: ['ENC 3250'] }),
  slot('design', 'COP 4934', 'Senior Design I', 3, gated),
  slot('design', 'COP 4935', 'Senior Design II', 3, gated),
];

export const normalizeCode = (value) => {
  const compact = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const parts = /^([A-Z]{3})(\d{4}[A-Z]?)$/.exec(compact);
  return parts ? `${parts[1]} ${parts[2]}` : null;
};

const upperMath = /^(STA|MAA|MAD|MAS) [45]\d{3}/;
const codesOf = (s) => [s.code, ...(s.also ?? []), ...(s.pair ?? [])];

/** The flowchart requirement a course code satisfies, if any. */
export const slotFor = (code) => SLOTS.find((s) => codesOf(s).includes(code)) ?? null;

/** Where the flowchart puts a code. Null means the user decides. */
export const fixedCategory = (code) => slotFor(code)?.category ?? (upperMath.test(code) ? 'math' : null);

export function suggestArea(code) {
  if (/^ENC (11|32)/.test(code)) return 'composition';
  if (/^(SPC|COM) /.test(code)) return 'communication';
  if (/^(HUM|PHI|ARH|LIT|MUL|MUH|THE|REL|AML|ENL) /.test(code)) return 'humanities';
  if (/^(PSY|SYG|ECO|POS|AMH|ANT|WOH|GEO) /.test(code)) return 'social';
  return 'other';
}

/** True when two codes would record the same coursework twice. A lecture and its lab are not duplicates. */
export function overlaps(a, b) {
  if (a === b) return true;
  const s = slotFor(a);
  if (!s || s !== slotFor(b)) return false;
  return !(s.pair?.includes(a) && s.pair.includes(b));
}

const RANK = { completed: 0, progress: 1, review: 2, remaining: 3 };
const sum = (list) => Math.round(list.reduce((n, x) => n + x.credits, 0) * 100) / 100;
const best = (records) => records.slice().sort((a, b) => RANK[a.status] - RANK[b.status])[0];

/** One requirement's standing, from a combined course or from a lecture and lab taken separately. */
export function standing(s, courses) {
  const whole = best(courses.filter((c) => c.code === s.code || s.also?.includes(c.code)));
  const parts = (s.pair ?? []).map((code) => courses.find((c) => c.code === code));
  if (whole && (whole.status !== 'remaining' || !parts.some(Boolean))) return { status: whole.status, records: [whole] };
  const records = parts.filter(Boolean);
  if (!records.length) return { status: 'remaining', records: whole ? [whole] : [] };
  if (records.some((r) => r.status === 'review')) return { status: 'review', records };
  if (records.length < s.pair.length || records.some((r) => r.status === 'remaining')) return { status: 'remaining', records };
  return { status: records.every((r) => r.status === 'completed') ? 'completed' : 'progress', records };
}

const item = (c, extra = {}) => ({ code: c.code, title: c.title, credits: c.credits, term: c.term ?? '', ...extra });
const need = (title) => ({ code: '', title, credits: 0, term: '' });

/** Courses off the flowchart that were filed under a choice group. A lecture and its lab count as one. */
function substitutes(category, courses) {
  const groups = new Map();
  for (const c of courses.filter((x) => x.category === category && !slotFor(x.code))) {
    const key = c.code.replace(/L$/, '');
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups].map(([key, records]) => {
    const every = (...allowed) => records.every((r) => allowed.includes(r.status));
    const hasCourse = records.some((r) => r.code === key || !r.code.endsWith('L'));
    const status = !hasCourse ? 'remaining' : every('completed') ? 'completed' : every('completed', 'progress') ? 'progress' : 'remaining';
    return { status, records };
  });
}

const taking = (status) => status === 'completed' || status === 'progress';

/** The fewest and most credits that `count` courses picked from these could come to. */
function range(credits, count) {
  const sorted = [...credits].sort((a, b) => a - b);
  const add = (list) => list.reduce((n, x) => n + x, 0);
  return count > 0 ? [add(sorted.slice(0, count)), add(sorted.slice(-count))] : [0, 0];
}

/** Credits a course-counted category asks for in total, and still lacks once current courses finish. */
function slotCredits(category, courses, unfilled) {
  const slots = SLOTS.filter((s) => s.category === category.id);
  const required = slots.filter((s) => !s.choice);
  const choices = slots.filter((s) => s.choice);
  // Two 4000-level math or statistics courses of 3 credits also qualify.
  const upper = category.id === 'math' ? [3, 3] : [];
  const fixed = required.reduce((n, s) => n + s.credits, 0);
  const lacking = required.reduce((n, s) => {
    const { status, records } = standing(s, courses);
    return taking(status) ? n : n + Math.max(0, s.credits - sum(records.filter((r) => taking(r.status))));
  }, 0);
  const open = choices.filter((s) => !taking(standing(s, courses).status));
  return {
    requiredCredits: range([...choices.map((s) => s.credits), ...upper], category.choose ?? 0).map((n) => n + fixed),
    neededCredits: range([...open.map((s) => s.credits), ...upper], unfilled).map((n) => n + lacking),
  };
}

function slotCategory(category, courses) {
  const segments = { completed: [], progress: [], remaining: [] };
  const counts = { completed: 0, progress: 0, remaining: 0 };
  const extras = [];
  const current = []; // one entry per class being taken now, even when it is a lecture plus a lab
  let unfilled = 0;
  const add = (status, items) => {
    const key = status === 'completed' || status === 'progress' ? status : 'remaining';
    counts[key] += 1;
    segments[key].push(...items);
    if (key === 'progress') current.push({ code: items.map((i) => i.code).join(' + '), title: items[0].title });
  };

  const required = SLOTS.filter((s) => s.category === category.id && !s.choice);
  for (const s of required) {
    const { status, records } = standing(s, courses);
    const counted = status === 'completed' || status === 'progress';
    add(status, counted ? records.map((r) => item(r)) : [item(s, { note: status === 'review' ? 'Needs review' : '' })]);
  }

  if (category.choose) {
    const options = SLOTS.filter((s) => s.category === category.id && s.choice).map((s) => standing(s, courses));
    const taken = [...options, ...substitutes(category.id, courses)]
      .filter((o) => o.status === 'completed' || o.status === 'progress')
      .sort((a, b) => RANK[a.status] - RANK[b.status]);
    for (const o of taken.slice(0, category.choose)) add(o.status, o.records.map((r) => item(r)));
    unfilled = Math.max(0, category.choose - taken.length);
    for (let n = taken.length; n < category.choose; n += 1) add('remaining', [need(category.choiceName)]);
    // Approved courses beyond the required number still earn elective credit.
    for (const o of taken.slice(category.choose)) extras.push(...o.records);
  }

  const total = required.length + (category.choose ?? 0);
  return { ...category, target: total, ...counts, segments, extras, current, ...slotCredits(category, courses, unfilled) };
}

function creditCategory(category, records) {
  const done = records.filter((c) => c.status === 'completed');
  const doing = records.filter((c) => c.status === 'progress');
  const completed = Math.min(category.target, sum(done));
  const progress = Math.min(category.target - completed, sum(doing));
  const remaining = category.target - completed - progress;
  return {
    ...category, completed, progress, remaining,
    extraCredits: Math.max(0, sum(done) - category.target),
    requiredCredits: [category.target, category.target],
    neededCredits: [remaining, remaining],
    segments: {
      completed: done.map((c) => item(c, { note: c.note ?? '' })),
      progress: doing.map((c) => item(c)),
      remaining: remaining ? [need(`${remaining} more ${remaining === 1 ? 'credit' : 'credits'} needed`)] : [],
    },
    extras: [],
  };
}

/** Records whose credits count, so the same coursework entered two ways is only counted once. */
function countable(courses) {
  const ignored = new Set();
  for (const s of SLOTS) {
    const { records } = standing(s, courses);
    for (const c of courses) if (slotFor(c.code) === s && records.length && !records.includes(c) && !s.pair?.includes(c.code)) ignored.add(c);
    if (s.pair && records.some((r) => r.code === s.code)) for (const c of courses) if (s.pair.includes(c.code)) ignored.add(c);
  }
  return courses.filter((c) => !ignored.has(c));
}

const CLASS_CREDITS = 3;

/**
 * Flowchart classes done and left. Elective bars are measured in credits, so they count as 3-credit
 * classes. General Education is reported in credits, because its courses overlap the other sections.
 */
export function classCount(categories) {
  let done = 0;
  let total = 0;
  let inProgress = 0;
  const groups = [];
  let genedCredits = 0;
  for (const c of categories) {
    if (c.id === 'gened') {
      genedCredits = c.genedCredits;
      total += c.requirements.length;
      done += c.requirements.filter((r) => r.status === 'completed').length;
      const open = c.requirements.filter((r) => r.status !== 'completed')
        .map((r) => ({ code: r.code, title: r.title, now: r.status === 'progress' }));
      inProgress += open.filter((x) => x.now).length;
      if (open.length) groups.push({ name: c.name, classes: open });
      continue;
    }
    let classes;
    if (c.unit === 'courses') {
      total += c.target;
      done += c.completed;
      classes = [...c.current.map((x) => ({ ...x, now: true })), ...c.segments.remaining];
    } else {
      const all = Math.ceil(c.target / CLASS_CREDITS);
      const left = Math.ceil((c.target - c.completed) / CLASS_CREDITS);
      total += all;
      done += all - left;
      classes = c.segments.progress.slice(0, left).map((x) => ({ code: x.code, title: x.title, now: true }));
      const name = c.id === 'tech' ? 'CS technical elective' : 'Prerequisite';
      while (classes.length < left) classes.push({ code: '', title: name });
    }
    inProgress += classes.filter((x) => x.now).length;
    if (classes.length) groups.push({ name: c.name, classes });
  }
  return { done, total, left: total - done, inProgress, groups, genedCredits };
}

// The schedule builder starts at Spring 2027 and always shows at least through Summer 2028.
export const BASE_TERMS = 5;
export const MAX_TERMS = 30;
const SEASONS = ['Spring', 'Summer', 'Fall'];
export const termName = (index) => `${SEASONS[index % 3]} ${2027 + Math.floor(index / 3)}`;

const TECH = 'CS technical elective';

/** Numbered stand-ins for classes not yet chosen. Each one leaves the list once it is planned. */
function placeholders(name, wanted, planned, credits) {
  const out = [];
  for (let n = 1; out.length < wanted; n += 1) {
    const title = `${name} ${n}`;
    if (!planned.some((p) => p.title === title)) out.push({ code: '', title, credits });
  }
  return out;
}

/**
 * What can still be scheduled: open flowchart courses, grouped by section. A planned course drops out,
 * and so do a section's other choices once enough have been planned to fill it.
 */
export function planOptions(categories, courses, planned) {
  const used = planned.map((p) => p.code).filter(Boolean);
  const standIns = (name) => planned.filter((p) => !p.code && p.title?.startsWith(name)).length;
  return categories.map((c) => {
    const unfilled = c.choose ? c.segments.remaining.filter((x) => x.title === c.choiceName).length : 0;
    const chosen = c.choose
      ? used.filter((code) => (slotFor(code) ? slotFor(code).choice && slotFor(code).category === c.id : fixedCategory(code) === c.id)).length
        + standIns(c.choiceName)
      : 0;
    const choicesWanted = Math.max(0, unfilled - chosen);
    const open = SLOTS.filter((s) => s.category === c.id && !taking(standing(s, courses).status))
      .filter((s) => !s.choice || choicesWanted > 0)
      .filter((s) => !used.some((code) => overlaps(code, s.code)))
      .map((s) => ({ code: s.code, title: s.title, credits: s.credits }));
    if (c.id === 'math') open.push(...placeholders(c.choiceName, choicesWanted, planned, 3));
    if (c.id === 'tech') {
      const wanted = Math.max(0, Math.ceil(c.neededCredits[1] / CLASS_CREDITS) - standIns(TECH));
      open.push(...placeholders(TECH, wanted, planned, CLASS_CREDITS));
    }
    return { name: c.name, courses: open };
  }).filter((g) => g.courses.length);
}

export const formatRange = ([low, high]) => (low === high ? `${low}` : `${low} to ${high}`);

export function summarize(courses, { genedComplete = false } = {}) {
  const byId = {};
  const spill = [];
  const order = [...CATEGORIES].sort((a, b) => (a.id === 'electives') - (b.id === 'electives')); // electives last, to receive extras
  for (const category of order) {
    if (category.unit === 'courses') {
      byId[category.id] = slotCategory(category, courses);
      spill.push(...byId[category.id].extras.map((c) => ({ ...c, note: 'Extra approved course' })));
    } else if (category.id === 'gened') {
      const result = creditCategory(category, courses.filter((c) => c.category === 'gened' || c.gened));
      if (genedComplete) {
        Object.assign(result, { completed: category.target, progress: 0, remaining: 0, extraCredits: 0, neededCredits: [0, 0], waived: true });
        result.segments = { completed: [need('Marked complete on your UCF transcript'), ...result.segments.completed], progress: [], remaining: [] };
      }
      result.genedCredits = result.remaining + result.progress;
      // The flowchart's own courses in this section, which the transcript's Gen Ed mark doesn't cover.
      result.requirements = SLOTS.filter((s) => s.category === 'gened').map((s) => ({ ...s, status: standing(s, courses).status }));
      for (const s of genedComplete ? result.requirements : []) {
        if (s.status === 'completed') continue;
        const key = s.status === 'progress' ? 'progress' : 'remaining';
        result.waived = false;
        result.target += s.credits;
        result[key] += s.credits;
        result.segments[key].push(item(s));
        result.requiredCredits = [result.target, result.target];
        if (key === 'remaining') result.neededCredits = result.neededCredits.map((n) => n + s.credits);
      }
      byId.gened = result;
    } else if (category.id === 'tech') {
      byId.tech = creditCategory(category, courses.filter((c) => c.category === 'tech'));
      if (byId.tech.extraCredits) {
        spill.push({ code: '', title: 'Technical elective credits beyond 18', credits: byId.tech.extraCredits, status: 'completed' });
      }
    } else {
      byId.electives = creditCategory(category, [...courses.filter((c) => c.category === 'electives'), ...spill]);
    }
  }

  const real = countable(courses);
  // A transfer course under review is already earned; only the requirement it meets is undecided.
  const earned = (c) => c.status === 'completed' || (c.status === 'review' && c.transfer);
  const completed = sum(real.filter(earned));
  const progress = sum(real.filter((c) => c.status === 'progress'));
  // 120 is a minimum: open requirements can call for more than the gap up to it.
  const gap = Math.max(0, Math.round((DEGREE_CREDITS - completed - progress) * 100) / 100);
  const toTake = [0, 1].map((i) => Math.max(gap, CATEGORIES.reduce((n, c) => n + byId[c.id].neededCredits[i], 0)));
  return {
    categories: CATEGORIES.map((c) => byId[c.id]),
    overall: {
      toTake,
      finish: toTake.map((n) => Math.round((completed + progress + n) * 100) / 100),
      completed, progress,
      remaining: Math.max(0, Math.round((DEGREE_CREDITS - completed - progress) * 100) / 100),
      review: sum(real.filter((c) => c.status === 'review' && !c.transfer)),
      reviewCount: courses.filter((c) => c.status === 'review').length,
    },
  };
}
