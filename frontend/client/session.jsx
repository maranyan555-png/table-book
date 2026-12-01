// Who is signed in. Asked from the server (GET /api/me with the JWT) on start, on every page change
// (an account blocked or a token revoked meanwhile is noticed) and when another tab signs in or out.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, SESSION_SIGNAL } from './api';
import { cart } from './cart';
import { errorText, toast } from './ui';

const SessionContext = createContext({ user: null, known: false, refresh: async () => null });

export function SessionProvider({ children }) {
  const [state, setState] = useState({ user: null, known: false });
  const refresh = useCallback(async () => {
    try {
      const user = await api.me();
      // The cart follows the account (a guest's cart lives only until the page is refreshed)
      cart.setUser(user && user.id);
      setState({ user, known: true });
      return user;
    } catch (e) {
      toast(errorText(e), 'error');
      setState((s) => ({ ...s, known: true }));
      return null;
    }
  }, []);

  const { pathname } = useLocation();
  useEffect(() => { refresh(); }, [pathname, refresh]);
  useEffect(() => {
    const onStorage = (e) => { if (e.key === SESSION_SIGNAL) refresh(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export const useSession = () => useContext(SessionContext);
