import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Planner from '../components/Planner.jsx';
import Schedule from '../components/Schedule.jsx';
import Shortcuts from '../components/Shortcuts.jsx';
import { longDate } from '../format.js';
import { useSession } from '../session.jsx';

const RESULTS = {
  connected: ['good', 'Google Calendar is connected.'],
  cancelled: ['warn', 'Google Calendar wasn’t connected because the request was cancelled.'],
  permission: ['warn', 'Calendar access wasn’t granted. Connect again and leave the calendar permission ticked.'],
  failed: ['warn', 'Connecting to Google didn’t work. Try again.'],
  unconfigured: ['warn', 'Google sign-in isn’t set up on this server yet. See README.md.'],
};

export function useNow(interval = 30000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, interval);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, [interval]);
  return now;
}

const greeting = (hour) => (hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');

export default function Today() {
  const { user } = useSession();
  const now = useNow();
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState(null);

  useEffect(() => {
    const code = params.get('google');
    if (!code) return;
    setResult(RESULTS[code] ?? null);
    setParams({}, { replace: true });
  }, [params, setParams]);

  return (
    <div className="page today">
      <div className="page-title">
        <h1>{longDate.format(now)}</h1>
        <p>{user ? `${greeting(new Date(now).getHours())}, ${user.firstName}.` : 'A planner for students, with handy image and link tools.'}</p>
      </div>
      {result && <p className={`banner ${result[0]}`} role="status">{result[1]}</p>}
      <div className="today-grid">
        <Schedule now={now} />
        <Planner now={now} />
      </div>
      <section aria-labelledby="shortcuts-title" className="today-tools">
        <h2 id="shortcuts-title">Quick tools</h2>
        <Shortcuts />
      </section>
    </div>
  );
}
