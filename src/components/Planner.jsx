import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { addDays, formatMinutes, localDate, parseDate, weekStart } from '../../shared/time.js';
import { useAssignments } from '../assignments.jsx';
import { dueDate, dueLabel, formatShortDate, isOverdue } from '../format.js';
import { useSession } from '../session.jsx';
import ConnectButton from './ConnectButton.jsx';

function WeeklyGoal({ week }) {
  const [goal, setGoal] = useState(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(null);
  const writes = useRef(0);

  const load = useCallback(async () => {
    const seen = writes.current;
    try {
      const data = await api(`/goal/${week}`);
      if (seen === writes.current) {
        setGoal(data);
        setError(null);
      }
    } catch (e) {
      setError(e.message);
    }
  }, [week]);

  useEffect(() => {
    setGoal(null);
    setEditing(false);
    load();
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const save = async (patch) => {
    writes.current += 1;
    const before = goal;
    setGoal({ ...goal, ...patch });
    try {
      await api(`/goal/${week}`, { method: 'PUT', body: patch });
      setError(null);
      return true;
    } catch (e) {
      setGoal(before);
      setError(e.message);
      return false;
    }
  };

  const monday = parseDate(week);
  const current = goal?.weekStart === week ? goal : null;
  const showForm = current && (editing || !current.goal);

  const submit = async (event) => {
    event.preventDefault();
    if (draft.trim() && await save({ goal: draft.trim() })) setEditing(false);
  };

  return (
    <div className="goal">
      <div className="planner-head">
        <h2>This week’s goal</h2>
        <p className="hint">{formatShortDate(monday)} to {formatShortDate(addDays(monday, 6))}</p>
      </div>
      {!current && !error && <p className="loading" role="status">Opening your planner…</p>}
      {showForm && (
        <form className="goal-form" onSubmit={submit}>
          <label className="sr-only" htmlFor="goal">Weekly goal</label>
          <input id="goal" value={draft} maxLength={140} placeholder="Apply to 5 internships" onChange={(e) => setDraft(e.target.value)} />
          <button type="submit" className="button small" disabled={!draft.trim()}>Set goal</button>
          {editing && current.goal && <button type="button" className="button quiet small" onClick={() => setEditing(false)}>Cancel</button>}
        </form>
      )}
      {current && !showForm && (
        <div className="goal-text">
          <p>{current.goal}</p>
          <button type="button" className="link-button" onClick={() => { setDraft(current.goal); setEditing(true); }}>Edit goal</button>
        </div>
      )}
      {current && (
        <>
          <div className="segments" role="group" aria-label="Goal progress">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className={n <= current.progress ? 'filled' : ''}
                aria-pressed={n <= current.progress}
                aria-label={n === current.progress ? `Lower progress to ${n - 1} of 5` : `Set progress to ${n} of 5`}
                onClick={() => save({ progress: n === current.progress ? n - 1 : n })}
              />
            ))}
          </div>
          <p className="progress-count" aria-live="polite">
            {current.progress === 5 ? '5 of 5. Goal reached!' : `${current.progress} of 5 done`}
          </p>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function UpcomingAssignments({ now }) {
  const { google } = useSession();
  const { data, loading, error, update } = useAssignments();
  const today = localDate(new Date(now));
  const recent = localDate(addDays(new Date(now), -14));
  // Open work from the last two weeks stays in view; anything due today onward shows either way.
  const relevant = (data?.items ?? []).filter((a) => dueDate(a) >= today || (!a.done && dueDate(a) >= recent));
  const shown = relevant.slice(0, 5);

  let body;
  if (!data) {
    body = error ? null : <p className="loading" role="status">Checking your assignments…</p>;
  } else if (data.state === 'not_connected' || (data.google.needsReconnect && !shown.length)) {
    body = (
      <div className="empty">
        <p>{google?.needsReconnect ? 'Reconnect Google Calendar to update your assignments.' : 'Connect Google Calendar to pull in your Assignments calendar.'}</p>
        <ConnectButton className="small" />
      </div>
    );
  } else if (data.state === 'choose_calendar') {
    body = (
      <div className="empty">
        <p>There’s no calendar named “Assignments” in your Google account.</p>
        <Link to="/assignments" className="button small">Choose a calendar</Link>
      </div>
    );
  } else if (!shown.length) {
    body = loading ? <p className="loading" role="status">Syncing…</p>
      : <p className="empty">Nothing coming up in {data.calendar?.name ?? 'your calendar'}. Enjoy the quiet.</p>;
  } else {
    body = (
      <ul className="mini-list">
        {shown.map((a) => (
          <li key={a.id} className={a.done ? 'done' : ''}>
            <label>
              <input type="checkbox" checked={a.done} onChange={(e) => update(a.id, { done: e.target.checked }, { done: e.target.checked })} />
              <span>
                <strong>{a.title}</strong>
                <span className={!a.done && isOverdue(a, new Date(now)) ? 'late' : ''}>
                  {!a.done && isOverdue(a, new Date(now)) ? 'Past due. ' : ''}{dueLabel(a, new Date(now))}
                </span>
              </span>
            </label>
            {a.estimateMinutes
              ? <span className="estimate-tag" title={a.estimateSource === 'you' ? 'Your estimate' : 'Estimated from the description'}>
                  {a.estimateSource === 'you' ? 'Yours' : 'Est.'} {formatMinutes(a.estimateMinutes)}
                </span>
              : <Link to="/assignments" className="estimate-tag add">Add time</Link>}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="upcoming">
      <div className="planner-head">
        <h2>Assignments</h2>
        <Link to="/assignments" className="text-link">
          {relevant.length > shown.length ? `See all ${relevant.length}` : 'See all'}
        </Link>
      </div>
      {data?.syncError && <p className="error">{data.syncError.message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {body}
    </div>
  );
}

export default function Planner({ now }) {
  const { user } = useSession();
  return (
    <aside className="planner" aria-label="Weekly planner">
      <div className="spiral" aria-hidden="true">
        {Array.from({ length: 80 }, (_, i) => <i key={i} />)}
      </div>
      <div className="planner-page">
        {user ? (
          <>
            <WeeklyGoal week={weekStart(new Date(now))} />
            <UpcomingAssignments now={now} />
          </>
        ) : (
          <>
            <div className="goal">
              <div className="planner-head"><h2>This week’s goal</h2></div>
              <p>Log in to write one down and fill in the five steps as you go.</p>
              <div className="segments" aria-hidden="true"><i /><i /><i /><i /><i /></div>
            </div>
            <div className="upcoming">
              <div className="planner-head"><h2>Assignments</h2></div>
              <p>Upcoming work from your Google Calendar shows here, with a time estimate for each.</p>
              <Link to="/login" className="button small">Log in</Link>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
