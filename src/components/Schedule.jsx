import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { splitDay } from '../../shared/schedule.js';
import { addDays, localDate, parseDate } from '../../shared/time.js';
import { useAssignments } from '../assignments.jsx';
import { dueDate } from '../format.js';
import { useSession } from '../session.jsx';
import { CalendarArt } from './Art.jsx';
import ConnectButton, { SetupNote } from './ConnectButton.jsx';
import { Duck } from './Duck.jsx';
import Timeline, { duckRemark } from './Timeline.jsx';

function useSchedule(date, connected) {
  const { refresh: refreshSession } = useSession();
  const [state, setState] = useState({ date: null, events: null, error: null, missing: [] });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!connected) return undefined;
    let live = true;
    const load = async () => {
      const day = parseDate(date);
      const query = new URLSearchParams({
        timeMin: day.toISOString(),
        timeMax: addDays(day, 1).toISOString(),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      try {
        const data = await api(`/schedule?${query}`);
        if (live) setState({ date, events: data.events, error: null, missing: data.missingCalendars });
      } catch (error) {
        if (!live) return;
        if (error.code === 'google_reconnect') refreshSession();
        // Keep showing today's last good copy if there is one.
        setState((s) => ({ date, events: s.date === date ? s.events : null, error: error.message, missing: [] }));
      }
    };
    load();
    const timer = setInterval(load, 5 * 60 * 1000);
    window.addEventListener('focus', load);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, [date, connected, attempt, refreshSession]);

  const current = state.date === date ? state : { events: null, error: null, missing: [] };
  return { ...current, retry };
}

function Invitation({ title, children, art }) {
  return (
    <div className="invitation">
      {art ?? <Duck pose="wave" className="invitation-duck" />}
      <h3>{title}</h3>
      {children}
    </div>
  );
}

function ConnectedSchedule({ now }) {
  const date = localDate(new Date(now));
  const { events, error, missing, retry } = useSchedule(date, true);
  const { data } = useAssignments();

  if (!events) {
    return error ? (
      <Invitation title="Your calendar didn’t load" art={<CalendarArt />}>
        <p role="alert">{error}</p>
        <button type="button" className="button" onClick={retry}>Try again</button>
      </Invitation>
    ) : <p className="loading" role="status">Fetching today from Google Calendar…</p>;
  }

  const dayStart = parseDate(date).getTime();
  const dayEnd = addDays(parseDate(date), 1).getTime();
  const { allDay, timed } = splitDay(events, date, dayStart, dayEnd);
  const due = (data?.items ?? []).filter((a) => dueDate(a) === date);
  const remark = duckRemark(timed, now);

  return (
    <>
      {error && <p className="banner warn" role="alert">{error} Showing the last copy.</p>}
      {missing.length > 0 && <p className="banner warn">Couldn’t read: {missing.join(', ')}.</p>}
      {(allDay.length > 0 || due.length > 0) && (
        <div className="all-day">
          <h3>All day</h3>
          <ul>
            {allDay.map((e) => (
              <li key={e.id} style={{ '--stripe': e.color || undefined }}>{e.title}</li>
            ))}
            {due.map((a) => (
              <li key={a.id} className={`due-chip${a.done ? ' done' : ''}`}>
                <Link to="/assignments">Due: {a.title}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {remark && (
        <div className="perch">
          <p className="duck-note">
            <span>{remark.note}</span>
            <small>{remark.detail}</small>
          </p>
          <Duck className="perch-duck" />
        </div>
      )}
      <Timeline timed={timed} now={now} dayStart={dayStart} dayEnd={dayEnd} />
    </>
  );
}

export default function Schedule({ now }) {
  const { user, google } = useSession();
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ');

  let content;
  if (!user) {
    content = (
      <Invitation title="Your day, drawn to scale">
        <p>Sign up to see your Google Calendar as a timeline, keep a weekly goal, and track applications and assignments.</p>
        <div className="row center">
          <Link to="/signup" className="button">Create an account</Link>
          <Link to="/login" className="button quiet">Log in</Link>
        </div>
        <p className="hint">The image and QR tools work without an account.</p>
      </Invitation>
    );
  } else if (!google?.connected) {
    content = (
      <Invitation title={google?.needsReconnect ? 'Google Calendar needs reconnecting' : 'Bring in your calendar'}>
        <p>
          {google?.needsReconnect
            ? 'Google ended the previous permission. Connect again to see today’s events.'
            : 'Connect Google Calendar to see today’s events and the free time between them. Ocanite only reads your calendar.'}
        </p>
        <ConnectButton />
        <SetupNote />
      </Invitation>
    );
  } else {
    content = <ConnectedSchedule now={now} />;
  }

  return (
    <section className="panel schedule" aria-labelledby="schedule-title">
      <div className="panel-head">
        <h2 id="schedule-title">Schedule</h2>
        {user && google?.connected && <p className="hint">Times in {zone}</p>}
      </div>
      {content}
    </section>
  );
}
