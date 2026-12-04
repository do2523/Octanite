import { useState } from 'react';
import { formatMinutes } from '../../shared/time.js';
import { useAssignments } from '../assignments.jsx';
import { CalendarArt } from '../components/Art.jsx';
import ConnectButton, { SetupNote } from '../components/ConnectButton.jsx';
import { Duck } from '../components/Duck.jsx';
import SignInPrompt from '../components/SignInPrompt.jsx';
import { dueLabel, formatTime, isOverdue } from '../format.js';
import { useSession } from '../session.jsx';
import { useNow } from './Today.jsx';

function Estimate({ item, update }) {
  const [editing, setEditing] = useState(false);
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [error, setError] = useState(null);

  const open = () => {
    const total = item.estimateMinutes ?? 0;
    setHours(total >= 60 ? String(Math.floor(total / 60)) : '');
    setMinutes(total % 60 ? String(total % 60) : '');
    setError(null);
    setEditing(true);
  };
  const save = async (estimateMinutes) => {
    const shown = estimateMinutes ?? item.suggestedMinutes;
    const ok = await update(item.id, { estimateMinutes }, {
      estimateMinutes: shown,
      estimateSource: estimateMinutes ? 'you' : shown ? 'description' : null,
      estimateReasons: [],
    });
    if (ok) setEditing(false);
  };
  const submit = (event) => {
    event.preventDefault();
    const total = Number(hours || 0) * 60 + Number(minutes || 0);
    if (!Number.isInteger(total) || total < 1 || total > 6000) setError('Enter between 1 minute and 100 hours, in whole numbers.');
    else save(total);
  };

  if (editing) {
    const digits = (set) => (e) => set(e.target.value.replace(/\D/g, '').slice(0, 3));
    return (
      <form className="estimate editing" onSubmit={submit}>
        <label>Hours<input inputMode="numeric" value={hours} onChange={digits(setHours)} autoFocus /></label>
        <label>Minutes<input inputMode="numeric" value={minutes} onChange={digits(setMinutes)} /></label>
        <button type="submit" className="button small">Save estimate</button>
        <button type="button" className="button quiet small" onClick={() => setEditing(false)}>Cancel</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    );
  }

  return (
    <div className="estimate">
      {item.estimateMinutes ? (
        <>
          <strong>{formatMinutes(item.estimateMinutes)}</strong>
          <span>
            {item.estimateSource === 'you'
              ? 'Your estimate'
              : `Estimate from the description${item.estimateReasons.length ? `: ${item.estimateReasons.join(', ')}` : ''}`}
          </span>
          <button type="button" className="link-button" onClick={open} aria-label={`Edit estimate for ${item.title}`}>Edit</button>
          {item.estimateSource === 'you' && item.suggestedMinutes && (
            <button type="button" className="link-button" onClick={() => save(null)}>
              Use suggested {formatMinutes(item.suggestedMinutes)}
            </button>
          )}
        </>
      ) : (
        <>
          <span>The description is too vague to estimate.</span>
          <button type="button" className="button quiet small" onClick={open} aria-label={`Add your estimate for ${item.title}`}>Add your estimate</button>
        </>
      )}
    </div>
  );
}

function Item({ item, now, update }) {
  const [expanded, setExpanded] = useState(false);
  const long = item.description.length > 260 || item.description.split('\n').length > 4;
  const late = !item.done && isOverdue(item, now);
  return (
    <li className={`assignment${item.done ? ' done' : ''}`}>
      <input
        type="checkbox"
        className="big-check"
        checked={item.done}
        aria-label={`Completed: ${item.title}`}
        onChange={(e) => update(item.id, { done: e.target.checked }, { done: e.target.checked, doneSource: 'you' })}
      />
      <div>
        <div className="assignment-head">
          <h3>{item.title}</h3>
          <p className={late ? 'late' : ''}>{dueLabel(item, now)}</p>
        </div>
        <p className="completion">
          {item.done ? 'Completed' : 'Not completed'}
          {item.doneSource === 'calendar' && ', because the description says so'}
          {item.doneSource === 'you' && ', marked by you'}
        </p>
        {item.description
          ? <p className={`description${long && !expanded ? ' clamped' : ''}`}>{item.description}</p>
          : <p className="description none">No description.</p>}
        {long && <button type="button" className="link-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Show more'}</button>}
        <Estimate item={item} update={update} />
        {item.link && <a className="text-link" href={item.link} target="_blank" rel="noreferrer">Open in Google Calendar</a>}
      </div>
    </li>
  );
}

function Section({ title, items, now, update }) {
  if (!items.length) return null;
  const open = items.filter((a) => !a.done);
  const total = open.reduce((t, a) => t + (a.estimateMinutes ?? 0), 0);
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        {total > 0 && <p className="hint">About {formatMinutes(total)} of estimated work left</p>}
      </div>
      <ul className="assignments">
        {items.map((a) => <Item key={a.id} item={a} now={now} update={update} />)}
      </ul>
    </section>
  );
}

function CalendarPicker({ calendars, current, onChoose }) {
  return (
    <label className="picker">
      Calendar to read
      <select value={current ?? ''} onChange={(e) => e.target.value && onChoose(e.target.value)}>
        {!current && <option value="">Choose a calendar</option>}
        {calendars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </label>
  );
}

function Tracker() {
  const { google } = useSession();
  const { data, loading, error, refresh, update, chooseCalendar } = useAssignments();
  const now = new Date(useNow());

  let body;
  if (!data) {
    body = error
      ? <div className="panel invitation"><p className="error" role="alert">{error}</p><button type="button" className="button" onClick={refresh}>Try again</button></div>
      : <p className="loading" role="status">Syncing with Google Calendar…</p>;
  } else if (data.state === 'not_connected') {
    body = (
      <div className="panel invitation">
        <CalendarArt />
        <h2>Connect your Assignments calendar</h2>
        <p>Ocanite reads events from the Google Calendar named “Assignments”. It never changes your calendar.</p>
        <ConnectButton />
        <SetupNote />
      </div>
    );
  } else if (data.state === 'choose_calendar') {
    body = (
      <div className="panel invitation">
        <CalendarArt />
        <h2>Which calendar holds your assignments?</h2>
        <p>There’s no calendar named “Assignments” in your Google account. Pick the one to use.</p>
        <CalendarPicker calendars={data.calendars} onChoose={chooseCalendar} />
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    );
  } else {
    const upcoming = data.items.filter((a) => !a.done && !isOverdue(a, now));
    const overdue = data.items.filter((a) => !a.done && isOverdue(a, now));
    const done = data.items.filter((a) => a.done).reverse();
    body = (
      <>
        <div className="panel sync-bar">
          {data.calendars.length > 0
            ? <CalendarPicker calendars={data.calendars} current={data.calendar?.id} onChoose={chooseCalendar} />
            : <p>Calendar: {data.calendar?.name ?? 'not available'}</p>}
          <p className="hint" role="status">
            {loading ? 'Syncing…' : data.syncedAt ? `Last synced at ${formatTime(data.syncedAt)}` : 'Not synced yet'}
          </p>
          {data.google.needsReconnect || google?.needsReconnect
            ? <ConnectButton />
            : <button type="button" className="button quiet" onClick={refresh} disabled={loading}>Sync now</button>}
        </div>
        {data.syncError && <p className="banner warn" role="alert">{data.syncError.message} Showing what was saved last.</p>}
        {error && <p className="banner warn" role="alert">{error}</p>}
        {data.items.length === 0 && !loading && (
          <p className="panel empty">No assignments found in {data.calendar?.name ?? 'this calendar'}. Add an event there, then sync.</p>
        )}
        <Section title="Past due" items={overdue} now={now} update={update} />
        <Section title="Upcoming" items={upcoming} now={now} update={update} />
        <Section title="Completed" items={done} now={now} update={update} />
      </>
    );
  }

  return (
    <div className="page">
      <div className="page-title with-duck">
        <div>
          <h1>Assignments</h1>
          <p>Sorted by due date, with a rough idea of how long each will take.</p>
        </div>
        <Duck pose="sit" className="title-duck" />
      </div>
      {body}
    </div>
  );
}

export default function Assignments() {
  const { user } = useSession();
  if (!user) {
    return <SignInPrompt title="See what’s due and how long it’ll take">Log in and connect Google Calendar to bring in your assignments.</SignInPrompt>;
  }
  return <Tracker />;
}
