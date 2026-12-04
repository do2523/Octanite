import { freeGaps, layoutColumns, pickGap } from '../../shared/schedule.js';
import { formatMinutes } from '../../shared/time.js';
import { formatHour, formatRange, formatTime } from '../format.js';
import { Duck } from './Duck.jsx';

const HOUR = 3_600_000;
const PX = 1.5; // pixels per minute
const MIN_BLOCK = 33; // px
const DUCK_MINUTES = 40;

function visibleRange(timed, now, dayStart, dayEnd) {
  const floor = (ms) => { const d = new Date(ms); d.setMinutes(0, 0, 0); return d.getTime(); };
  const ceil = (ms) => (floor(ms) === ms ? ms : floor(ms) + HOUR);
  const nine = new Date(dayStart); nine.setHours(8);
  let start = timed.length ? floor(Math.min(...timed.map((e) => e.startMs))) : nine.getTime();
  let end = timed.length ? ceil(Math.max(...timed.map((e) => e.endMs))) : start + 10 * HOUR;
  // Stretch to include the current time when it's close to the day's events.
  if (now < start && start - now <= 3 * HOUR) start = floor(now);
  if (now > end && now - end <= 3 * HOUR) end = ceil(now);
  while (end - start < 6 * HOUR) {
    if (end < dayEnd) end += HOUR; else start -= HOUR;
  }
  return [Math.max(start, dayStart), Math.min(end, dayEnd)];
}

export default function Timeline({ timed, now, dayStart, dayEnd }) {
  const [start, end] = visibleRange(timed, now, dayStart, dayEnd);
  const y = (ms) => ((ms - start) / 60000) * PX;
  const blocks = layoutColumns(timed, MIN_BLOCK / PX);
  const hours = [];
  for (let t = start; t <= end; t += HOUR) hours.push(t);

  // A gap is only drawn where nothing marked "free" is already sitting in it.
  const gaps = freeGaps(timed).filter((g) => !blocks.some((b) => b.startMs < g.endMs && b.visualEnd > g.startMs && b.busy === false));
  const featured = pickGap(gaps, now, DUCK_MINUTES);
  const seated = featured && featured.minutes >= DUCK_MINUTES ? featured : null;
  const showNow = now >= start && now <= end;

  return (
    <div className="timeline" style={{ height: y(end) + 2 }}>
      {hours.map((t) => (
        <div key={t} className="hour" style={{ top: y(t) }}>
          <span>{formatHour(t)}</span>
        </div>
      ))}
      <div className="track">
        {gaps.map((gap) => {
          const height = y(gap.endMs) - y(gap.startMs);
          const current = gap.startMs <= now && gap.endMs > now;
          const left = Math.ceil((gap.endMs - now) / 60000);
          return (
            <div
              key={gap.startMs}
              className={`gap${gap === seated ? ' seated' : ''}${gap.endMs <= now ? ' past' : ''}`}
              style={{ top: y(gap.startMs), height }}
            >
              {gap === seated ? (
                <>
                  <p className="duck-note">
                    <span>{formatMinutes(gap.minutes)} free</span>
                    <small>{current ? `${formatMinutes(left)} left until ${formatTime(gap.endMs)}` : formatRange(gap.startMs, gap.endMs)}</small>
                  </p>
                  <Duck className="gap-duck" />
                </>
              ) : (
                <p className="gap-label">{formatMinutes(gap.minutes)} free</p>
              )}
            </div>
          );
        })}
        <ol className="events">
          {blocks.map((e) => {
            const height = Math.max(MIN_BLOCK, y(e.visualEnd) - y(e.startMs)) - 3;
            const label = `${e.title}, ${formatRange(Date.parse(e.start), Date.parse(e.end))}${e.location ? `, ${e.location}` : ''}`;
            const body = (
              <>
                <strong>{e.title}</strong>
                {/* Short blocks sharing the width only have room for the start time. */}
                <span className="when">
                  {e.columns > 1 && height < 64 ? formatTime(Date.parse(e.start)) : formatRange(Date.parse(e.start), Date.parse(e.end))}
                </span>
                {height > 64 && e.location && <span className="where">{e.location}</span>}
              </>
            );
            return (
              <li
                key={e.id}
                className={`event${height < 38 ? ' compact' : ''}${height >= 64 ? ' tall' : ''}${e.endMs <= now ? ' past' : ''}${e.busy === false ? ' open' : ''}`}
                style={{
                  top: y(e.startMs) + 1.5,
                  height,
                  left: `${(e.column / e.columns) * 100}%`,
                  width: `calc(${100 / e.columns}% - 4px)`,
                  '--stripe': e.color || undefined,
                }}
              >
                {e.link
                  ? <a href={e.link} target="_blank" rel="noreferrer" title={label}>{body}</a>
                  : <div title={label}>{body}</div>}
              </li>
            );
          })}
        </ol>
      </div>
      {showNow && <div className="now" style={{ top: y(now) }}><span className="sr-only">Current time {formatTime(now)}</span></div>}
    </div>
  );
}

/** What the duck says when no gap in the schedule has room for it. */
export function duckRemark(timed, now) {
  const gaps = freeGaps(timed);
  const next = pickGap(gaps, now, DUCK_MINUTES);
  if (next && next.minutes >= DUCK_MINUTES) return null;
  if (next) return { note: `${formatMinutes(next.minutes)} free`, detail: formatRange(next.startMs, next.endMs) };
  if (!timed.length) return { note: 'A clear calendar', detail: 'No timed events today' };
  if (timed.every((e) => e.endMs <= now)) return { note: 'That’s a wrap', detail: 'Today’s events are done' };
  return { note: 'No breaks ahead', detail: 'No more gaps between events' };
}
