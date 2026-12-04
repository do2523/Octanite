import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { useSession } from './session.jsx';

const AssignmentsContext = createContext(null);
const CHANGED = 'ocanite-assignments';

/** One copy of the assignments, shared by the Today preview and the Assignments page. */
export function AssignmentsProvider({ children }) {
  const { user } = useSession();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const edits = useRef(0);
  const inFlight = useRef(null);
  const channel = useRef(null);

  const refresh = useCallback(() => {
    if (!user) return Promise.resolve();
    inFlight.current ??= (async () => {
      setLoading(true);
      try {
        let next;
        let seen;
        // Ask again if something was edited while the request was on its way.
        do {
          seen = edits.current;
          next = await api('/assignments');
        } while (seen !== edits.current);
        setData(next);
        setError(null);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
        inFlight.current = null;
      }
    })();
    return inFlight.current;
  }, [user]);

  useEffect(() => {
    if (!window.BroadcastChannel) return undefined;
    channel.current = new BroadcastChannel(CHANGED);
    channel.current.onmessage = () => refresh();
    return () => channel.current.close();
  }, [refresh]);

  const replace = (id, item) => setData((d) => d && { ...d, items: d.items.map((a) => (a.id === id ? item : a)) });

  const update = useCallback(async (id, patch, optimistic = {}) => {
    edits.current += 1;
    let before;
    setData((d) => {
      before = d?.items.find((a) => a.id === id);
      return d && { ...d, items: d.items.map((a) => (a.id === id ? { ...a, ...optimistic } : a)) };
    });
    try {
      const { assignment } = await api(`/assignments/${id}`, { method: 'PATCH', body: patch });
      edits.current += 1;
      replace(id, assignment);
      setError(null);
      channel.current?.postMessage('changed');
      return true;
    } catch (e) {
      if (before) replace(id, before);
      setError(e.message);
      return false;
    }
  }, []);

  const chooseCalendar = useCallback(async (calendarId) => {
    edits.current += 1;
    try {
      await api('/assignments/calendar', { method: 'PUT', body: { calendarId } });
      await inFlight.current;
      await refresh();
      channel.current?.postMessage('changed');
    } catch (e) {
      setError(e.message);
    }
  }, [refresh]);

  return (
    <AssignmentsContext.Provider value={{ data, loading, error, refresh, update, chooseCalendar }}>
      {children}
    </AssignmentsContext.Provider>
  );
}

/** Loads on mount and re-syncs with Google when the window regains focus. */
export function useAssignments() {
  const context = useContext(AssignmentsContext);
  const { google } = useSession();
  const { refresh } = context;
  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh, google?.connected]);
  return context;
}
