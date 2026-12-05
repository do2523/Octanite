import { nextDue, parseCents } from '../shared/finance.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saysComplete } from '../shared/completion.js';
import { estimateWork } from '../shared/estimate.js';
import { takeBatch, uniqueName } from '../shared/files.js';
import { checkLink } from '../shared/link.js';
import { targetSize } from '../shared/resize.js';
import { freeGaps, layoutColumns, pickGap, splitDay } from '../shared/schedule.js';
import { plainText } from '../shared/text.js';
import { isDate, weekStart } from '../shared/time.js';

const minutes = (text) => estimateWork(text)?.minutes ?? null;

test('estimates quantified work', () => {
  assert.equal(minutes('Read 20 pages and answer five questions'), 75);
  assert.equal(minutes('Read pages 40-62.'), 60);
  assert.equal(minutes('Write a 500-word reflection'), 60);
  assert.equal(minutes('Write a 3 page paper'), 135);
  assert.equal(minutes('Complete problems 1–10'), 80);
  assert.equal(minutes('Watch a 20 minute video, then answer 3 questions'), 35);
  assert.equal(minutes('This should take about 2 hours. Read 5 pages.'), 120);
  assert.equal(minutes('Estimated time: 1h 30 min'), 90);
  assert.equal(minutes('Read chapter 4'), 35);
  assert.equal(minutes('Practice scales for 30 minutes'), 30);
});

test('leaves vague descriptions without an estimate', () => {
  for (const text of ['', 'Do the homework', 'Study for the exam', 'See Canvas for details', 'Chapter 3', 'Due in 2 hours', 'Answer the chapter 5 questions', 'Lab 4, room 210, worth 50 points']) {
    assert.equal(minutes(text), null, text);
  }
});

test('recognises explicit completion', () => {
  for (const text of ['Done', 'COMPLETED ✅', 'Status: Submitted', 'Read ch. 2\n[done]', '✅ Submitted on Canvas', 'This assignment is complete.', 'I already turned in the assignment.', 'Already submitted.', 'Completed: yes']) {
    assert.equal(saysComplete(text), true, text);
  }
});

test('does not mistake instructions for completion', () => {
  for (const text of [
    '', 'Complete questions 1-5', 'Submit once the draft is done.', 'Status: not complete', 'Incomplete',
    'This assignment is not complete.', 'Check that the assignment is complete before uploading.',
    'When this assignment is completed, email me.', 'Is this assignment complete?',
    'This is done in groups of three.', 'Completed: no', 'Must be completed by Friday.', 'Finish the lab',
  ]) {
    assert.equal(saysComplete(text), false, text);
  }
});

const at = (h, m = 0) => new Date(2026, 11, 4, h, m).getTime();
const block = (a, b, extra = {}) => ({ startMs: a, endMs: b, ...extra });

test('free time comes from real gaps between busy events', () => {
  const gaps = freeGaps([
    block(at(9), at(10)), block(at(9, 30), at(9, 45)), block(at(10, 45), at(12)),
    block(at(12, 5), at(13)), block(at(13, 30), at(14), { busy: false }), block(at(15), at(16)),
  ]);
  assert.deepEqual(gaps.map((g) => g.minutes), [45, 120]);
  assert.equal(pickGap(gaps, at(8)).minutes, 45);
  assert.equal(pickGap(gaps, at(11)).minutes, 120);
  assert.equal(pickGap(gaps, at(16)), null);
  assert.deepEqual(freeGaps([block(at(9), at(10))]), []);
});

test('overlapping events get separate columns', () => {
  const laid = layoutColumns([block(at(9), at(11)), block(at(10), at(12)), block(at(13), at(14))]);
  assert.deepEqual(laid.map((e) => [e.column, e.columns]), [[0, 2], [1, 2], [0, 1]]);
  // Two short events that would be drawn on top of each other.
  const short = layoutColumns([block(at(9), at(9, 5)), block(at(9, 10), at(9, 15))], 22);
  assert.deepEqual(short.map((e) => e.column), [0, 1]);
});

test('splits all-day from timed events and clips to the day', () => {
  const { allDay, timed } = splitDay([
    { allDay: true, start: '2026-12-04', end: '2026-12-05' },
    { allDay: true, start: '2026-12-03', end: '2026-12-04' },
    { allDay: false, start: new Date(at(-2)).toISOString(), end: new Date(at(1)).toISOString() },
  ], '2026-12-04', at(0), at(24));
  assert.equal(allDay.length, 1);
  assert.equal(timed[0].startMs, at(0));
  assert.equal(timed[0].endMs, at(1));
});

test('link checking', () => {
  assert.equal(checkLink('example.com/a?b=1').url, 'https://example.com/a?b=1');
  assert.equal(checkLink(' http://localhost:3000 ').url, 'http://localhost:3000/');
  for (const bad of ['', 'hello', 'two words.com', 'ftp://example.com', 'javascript:alert(1)', 'mailto:a@b.com', 'https:example.com', 'http://', 'a@b.com']) {
    assert.ok(checkLink(bad).error, bad);
  }
});

test('resize dimensions', () => {
  const source = { width: 4000, height: 3000 };
  assert.deepEqual(targetSize(source, { width: '800', locked: true, driver: 'width' }), { width: 800, height: 600 });
  assert.deepEqual(targetSize(source, { height: '300', locked: true, driver: 'height' }), { width: 400, height: 300 });
  assert.deepEqual(targetSize(source, { width: '10', height: '20', locked: false }), { width: 10, height: 20 });
  assert.ok(targetSize(source, { width: '', locked: true, driver: 'width' }).error);
  assert.ok(targetSize(source, { width: '0', height: '5', locked: false }).error);
  assert.ok(targetSize(source, { width: '20000', locked: true, driver: 'width' }).error);
});

test('batches, names, text and dates', () => {
  const { accepted, rejected } = takeBatch(8, [1, 2, 3, 4]);
  assert.deepEqual([accepted, rejected], [[1, 2], [3, 4]]);
  const used = new Set();
  assert.deepEqual([uniqueName('a.png', used), uniqueName('A.png', used)], ['a.png', 'A (2).png']);
  assert.equal(plainText('<p>Read &amp; reply</p><ul><li>One</li></ul><script>x</script>'), 'Read & reply\n\n• One');
  assert.equal(weekStart(new Date(2026, 11, 6)), '2026-11-30');
  assert.equal(weekStart(new Date(2026, 11, 7)), '2026-12-07');
  assert.equal(isDate('2026-02-30'), false);
});

test('money amounts and recurring due dates', () => {
  assert.equal(parseCents('$1,250.5'), 125050);
  assert.equal(parseCents('-3', { negative: true }), -300);
  for (const bad of ['', 'abc', '-3', '1.234', '1e5']) assert.equal(parseCents(bad), null, bad);
  assert.equal(nextDue('2026-01-31', 'monthly', '2026-02-01'), '2026-02-28');
  assert.equal(nextDue('2026-01-31', 'monthly', '2026-03-01'), '2026-03-31');
  assert.equal(nextDue('2026-12-01', 'weekly', '2026-12-04'), '2026-12-08');
  assert.equal(nextDue('2024-02-29', 'yearly', '2025-01-01'), '2025-02-28');
  assert.equal(nextDue('2027-01-01', 'quarterly', '2026-12-04'), '2027-01-01');
});
