// Turns an assignment description into a rough work time, or null when the
// description doesn't give enough to go on. Deliberately conservative: it only
// counts things that are actually quantified.

const WORDS = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50,
};
const NUM = `(?:\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?|${Object.keys(WORDS).join('|')})`;
const DASH = '(?:-|–|—|\\bto\\b|\\bthrough\\b)';
const COUNT = `\\b(${NUM})(?:\\s*${DASH}\\s*(${NUM}))?`;
const ADJ = '(?:(?:short|long|more|additional|practice|review|multiple[- ]choice|discussion|reflection|textbook|odd|even|brief|written)[- ]+){0,3}';

function toNumber(s) {
  const t = s.toLowerCase();
  return t in WORDS ? WORDS[t] : Number(t.replace(/,/g, ''));
}

/** "20 pages", "3-5 questions": a range counts as its upper end. */
function counts(text, noun) {
  const re = new RegExp(`${COUNT}[- ]*${ADJ}(?:${noun})\\b`, 'gi');
  return [...text.matchAll(re)]
    // In "chapter 5 questions" the number names the chapter, not how many questions.
    .filter((m) => !/\b(?:chapter|ch\.|section|unit|lesson|week|part|module|set|lab)\s*$/i.test(text.slice(0, m.index)))
    .map((m) => ({ n: toNumber(m[2] ?? m[1]), index: m.index, match: m[0] }));
}

/** "pages 40-62", "questions 1–8": an inclusive numbered range. */
function ranges(text, noun) {
  const re = new RegExp(`\\b(?:${noun})\\s*#?\\s*(\\d+)\\s*${DASH}\\s*(\\d+)`, 'gi');
  return [...text.matchAll(re)]
    .map((m) => ({ n: Number(m[2]) - Number(m[1]) + 1, index: m.index, match: m[0] }))
    .filter((r) => r.n > 0 && r.n <= 500);
}

const sum = (list) => list.reduce((t, x) => t + x.n, 0);

const DURATION = new RegExp(
  `${COUNT}[- ]*(hours?|hrs?|h|minutes?|mins?)\\b(?:\\s*(?:and\\s*)?(\\d+)\\s*(?:minutes?|mins?|m)\\b)?`,
  'gi',
);

function durations(text) {
  return [...text.matchAll(DURATION)].map((m) => {
    const value = toNumber(m[2] ?? m[1]);
    const minutes = /^h/i.test(m[3]) ? value * 60 + Number(m[4] ?? 0) : value;
    return { minutes, index: m.index, length: m[0].length };
  });
}

const ESTIMATE_CUE = /(?:take[sn]?|taking|estimated?(?: (?:work )?time)?|expect(?:ed)?|plan (?:on|for)|budget|set aside|spend|time(?: needed| required)?\s*:)[^.\n]{0,25}$/i;
const MEDIA = /video|lecture|recording|podcast|film|episode|documentary/i;
const NOT_WORK = /(?:due(?: in)?|late|within|in the next|opens? in|closes? in|every|presentation of|exam is)\s*$/i;

export function estimateWork(description) {
  const text = String(description ?? '').replace(/ /g, ' ').trim();
  if (!text) return null;

  const times = durations(text).filter((d) => !NOT_WORK.test(text.slice(Math.max(0, d.index - 20), d.index)));

  // A stated total ("should take about 2 hours") beats anything we could infer.
  const stated = times.find((d) => ESTIMATE_CUE.test(text.slice(Math.max(0, d.index - 45), d.index)));
  if (stated) return finish(stated.minutes, ['time stated in the description']);

  const parts = [];
  const add = (minutes, why) => { if (minutes > 0) parts.push({ minutes, why }); };

  // Media with a running time.
  let mediaTimed = false;
  const otherTimes = [];
  for (const d of times) {
    const around = text.slice(Math.max(0, d.index - 30), d.index + d.length + 30);
    if (MEDIA.test(around)) { mediaTimed = true; add(d.minutes, `${d.minutes} min of video or audio`); }
    else otherTimes.push(d);
  }
  if (!mediaTimed) {
    const n = sum(counts(text, 'videos?|lectures?|recordings?|podcasts?|episodes?'));
    add(n * 15, `${n} video${n === 1 ? '' : 's'}`);
  }

  // Words to write.
  const words = counts(text, 'words?').filter((w) => w.n >= 50);
  const wordTotal = words.length ? Math.max(...words.map((w) => w.n)) : 0;
  add(wordTotal * 0.12, `${wordTotal} words of writing`);

  // Pages: written or read depending on the nearby verb.
  let read = 0;
  let written = 0;
  for (const p of [...counts(text, 'pages?|pgs?'), ...ranges(text, 'pages|pp\\.?|pgs\\.?')]) {
    const before = text.slice(Math.max(0, p.index - 40), p.index);
    const after = text.slice(p.index + p.match.length, p.index + p.match.length + 30);
    const clause = before.split(/[.;\n]|\band\b|\bthen\b/i).pop();
    const writing = /\b(?:write|draft|compose|submit|type)\b/i.test(clause)
      || /^\s*(?:\w+\s+){0,2}(?:essay|paper|report|reflection|memo|response|proposal)\b/i.test(after);
    if (writing) written += p.n; else read += p.n;
  }
  add(read * 2.5, `${read} pages of reading`);
  if (!wordTotal) add(written * 45, `${written} pages of writing`);

  if (!read) {
    const listed = sum(ranges(text, 'chapters|chs?\\.?'));
    const counted = sum(counts(text, 'chapters?'));
    const single = /\bread\b[^.\n]{0,30}\bchapter\s+\d+/i.test(text) ? 1 : 0;
    const n = listed || counted || single;
    add(n * 35, `${n} chapter${n === 1 ? '' : 's'}`);
  }

  const items = (noun, per, label) => {
    const n = sum(ranges(text, noun)) || sum(counts(text, noun));
    add(n * per, `${n} ${label}`);
  };
  const quiz = /\bquiz\b|multiple[- ]choice/i.test(text);
  items('questions?', quiz ? 1.5 : 5, 'questions');
  items('problems?', 8, 'problems');
  items('exercises?', 8, 'exercises');
  items('slides?', /\b(?:make|create|build|design|prepare|submit)\b/i.test(text) ? 8 : 1, 'slides');
  items('flash ?cards?', 1, 'flashcards');

  if (/\bdiscussion (?:board )?post\b|\bpost (?:to|on) the discussion\b/i.test(text) && !wordTotal) add(25, 'a discussion post');
  const replies = sum(counts(text, '(?:classmates?|peers?|repl(?:y|ies)|responses? to (?:classmates?|peers?))'));
  if (/\b(?:reply|replies|respond|comment)\b/i.test(text)) add(replies * 10, `${replies} replies`);

  // A bare duration with nothing else to count ("practice scales, 30 minutes").
  if (!parts.length && otherTimes.length) {
    add(otherTimes.reduce((t, d) => t + d.minutes, 0), 'time stated in the description');
  }

  if (!parts.length) return null;
  return finish(parts.reduce((t, p) => t + p.minutes, 0), parts.map((p) => p.why));
}

function finish(minutes, reasons) {
  if (!Number.isFinite(minutes) || minutes <= 0) return null;
  return { minutes: Math.min(2400, Math.max(5, Math.round(minutes / 5) * 5)), reasons };
}
