import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, SIGNED_OUT } from './api.js';

const SessionContext = createContext(null);
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, google: null, error: null });

  const apply = useCallback((data) => {
    setState({ loading: false, user: data.user, google: data.google ?? null, error: null });
  }, []);

  const refresh = useCallback(async () => {
    try {
      apply(await api('/me'));
    } catch (error) {
      setState((s) => ({ ...s, loading: false, error: error.message }));
    }
  }, [apply]);

  useEffect(() => {
    refresh();
    window.addEventListener(SIGNED_OUT, refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener(SIGNED_OUT, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);

  return <SessionContext.Provider value={{ ...state, apply, refresh }}>{children}</SessionContext.Provider>;
}
