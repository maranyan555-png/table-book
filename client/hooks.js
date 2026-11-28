import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeLive } from './api';

// Runs fn() whenever data changes on the server (any visitor): live availability, statuses, counts
export function useLive(fn, delay = 0) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let timer = 0;
    const off = subscribeLive(() => {
      if (!delay) return ref.current();
      clearTimeout(timer);
      timer = setTimeout(() => ref.current(), delay); // batch bursts of changes into one reload
    });
    return () => { off(); clearTimeout(timer); };
  }, [delay]);
}

// Loads data with fn() when deps change. { data, error, loading, reload }
// reload() keeps showing the current data while the fresh copy loads (no flicker on live updates).
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: undefined, error: null, loading: true });
  const seq = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const load = useCallback(async (quiet) => {
    const my = ++seq.current;
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fnRef.current();
      if (my === seq.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (my === seq.current) setState((s) => (quiet && s.data !== undefined ? s : { data: undefined, error, loading: false }));
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(false); }, deps);
  useEffect(() => () => { seq.current++; }, []);
  const reload = useCallback(() => load(true), [load]);
  return { ...state, reload };
}

// Page title: "<h1 text> · Table-Book"
export function useTitle(text) {
  useEffect(() => { document.title = (text ? text + ' · ' : '') + 'Table-Book'; }, [text]);
}
