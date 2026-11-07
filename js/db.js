'use strict';
// Storage layer. Persists the whole database as JSON in localStorage.
// All writes go through transact(), which:
//   1. takes a cross-tab lock (Web Locks API) so two tabs can't book the same table at once,
//   2. re-reads the freshest copy from storage (another tab may have written in the meantime),
//   3. runs the mutation, saves, and notifies all open tabs.
// To move to a real backend, replace TB.api (js/api.js) with fetch() calls — views never touch TB.db.
(function (TB) {
  const KEY = 'tablebook.db.v1';
  const LOCK = 'tablebook-db';
  const VERSION = 1;
  let cache = null;
  const listeners = new Set();

  class AppError extends Error {
    constructor(code, extra) { super(code); this.code = code; this.extra = extra || {}; }
  }

  function empty() {
    return { version: VERSION, users: [], restaurants: [], tables: [], bookings: [], menu: [], orders: [], penalties: [] };
  }
  // Collections added after v1 shipped (delivery, penalties): fill them in for existing data
  function upgrade(d) {
    if (!Array.isArray(d.menu)) d.menu = [];
    if (!Array.isArray(d.orders)) d.orders = [];
    if (!Array.isArray(d.penalties)) d.penalties = [];
    return d;
  }

  function read() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { throw new AppError('storage_unavailable'); }
    if (!raw) return null;
    try {
      const d = JSON.parse(raw);
      return d && d.version === VERSION ? upgrade(d) : null;
    } catch { return null; }
  }

  function write(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) {
      if (e && (e.name === 'QuotaExceededError' || e.code === 22)) throw new AppError('storage_full');
      throw new AppError('storage_unavailable');
    }
    cache = state;
  }

  // Read-only snapshot. Callers must not mutate it.
  // Seeders: the catalogue on first run, the admin account on every load (see js/seed.js).
  function get() {
    if (!cache) cache = read();
    if (!cache) {
      cache = empty();
      if (TB.seed) TB.seed(cache);
      if (TB.seedAdmin) TB.seedAdmin(cache);
      write(cache);
    } else {
      let changed = false;
      // Data saved while the catalogue started empty: add the demo venues once
      if (TB.seed && !cache.demoSeeded && !cache.restaurants.length) { TB.seed(cache); changed = true; }
      if (TB.seedAdmin && TB.seedAdmin(cache)) changed = true;
      if (changed) write(cache);
    }
    return cache;
  }

  async function withLock(fn) {
    if (navigator.locks && navigator.locks.request) {
      return navigator.locks.request(LOCK, { mode: 'exclusive' }, fn);
    }
    return fn();
  }

  // fn(state) mutates state and returns a result; state is saved only if fn doesn't throw.
  async function transact(fn) {
    const result = await withLock(async () => {
      let fresh = read();
      if (!fresh) { cache = null; fresh = get(); } // storage was cleared elsewhere: start from a fresh seed
      const draft = JSON.parse(JSON.stringify(fresh));
      const r = await fn(draft);
      write(draft);
      return r;
    });
    emit('local');
    return result;
  }

  function emit(source) { listeners.forEach((l) => { try { l(source); } catch (e) { console.error(e); } }); }
  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // Another tab changed the data → drop cache and notify the current view (real-time updates)
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) { cache = null; emit('remote'); }
  });

  function reset() {
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    cache = null;
    get();
    emit('local');
  }

  TB.AppError = AppError;
  TB.db = { get, transact, subscribe, reset, KEY };
})(window.TB);
