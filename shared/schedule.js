const MIN = 60_000;

/** Splits Google events into all-day events and timed events clipped to one day. */
export function splitDay(events, dateString, dayStart, dayEnd) {
  const allDay = [];
  const timed = [];
  for (const e of events) {
    if (e.allDay) {
      // Google's all-day end date is exclusive.
      if (e.start <= dateString && dateString < e.end) allDay.push(e);
      continue;
    }
    const s = Date.parse(e.start);
    const f = Date.parse(e.end);
    if (!(s < dayEnd && f > dayStart)) continue;
    timed.push({ ...e, startMs: Math.max(s, dayStart), endMs: Math.min(Math.max(f, s), dayEnd) });
  }
  timed.sort((a, b) => a.startMs - b.startMs || b.endMs - a.endMs);
  return { allDay, timed };
}

/** Gaps between busy events. Time before the first and after the last isn't a "gap". */
export function freeGaps(timed, minMinutes = 10) {
  const busy = timed.filter((e) => e.busy !== false && e.endMs > e.startMs).sort((a, b) => a.startMs - b.startMs);
  const gaps = [];
  let coveredUntil = null;
  for (const e of busy) {
    if (coveredUntil !== null && e.startMs - coveredUntil >= minMinutes * MIN) {
      gaps.push({ startMs: coveredUntil, endMs: e.startMs, minutes: Math.round((e.startMs - coveredUntil) / MIN) });
    }
    coveredUntil = coveredUntil === null ? e.endMs : Math.max(coveredUntil, e.endMs);
  }
  return gaps;
}

/**
 * Assigns side-by-side columns to overlapping blocks. `minMinutes` is the
 * shortest height a block is drawn at, so short events never cover each other.
 */
export function layoutColumns(timed, minMinutes = 0) {
  const out = [];
  let cluster = [];
  let columnEnds = [];
  let clusterEnd = -Infinity;
  const flush = () => {
    for (const item of cluster) item.columns = columnEnds.length;
    cluster = [];
    columnEnds = [];
  };
  for (const e of [...timed].sort((a, b) => a.startMs - b.startMs || b.endMs - a.endMs)) {
    const visualEnd = Math.max(e.endMs, e.startMs + minMinutes * MIN);
    if (e.startMs >= clusterEnd) flush();
    let column = columnEnds.findIndex((end) => end <= e.startMs);
    if (column < 0) column = columnEnds.length;
    columnEnds[column] = visualEnd;
    clusterEnd = cluster.length ? Math.max(clusterEnd, visualEnd) : visualEnd;
    const item = { ...e, column, visualEnd };
    cluster.push(item);
    out.push(item);
  }
  flush();
  return out;
}

/** The current or next gap big enough to seat the mascot, else the current or next gap of any size. */
export function pickGap(gaps, now, roomyMinutes = 40) {
  const ahead = gaps.filter((g) => g.endMs > now);
  return ahead.find((g) => g.minutes >= roomyMinutes) ?? ahead[0] ?? null;
}
