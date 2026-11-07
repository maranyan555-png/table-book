'use strict';
// Storage layer. Two modes, same interface (views never touch TB.db, only js/api.js does):
//  - server: the site is served by server.js → data lives in the SQLite database data/table-book.db
//    (GET/PUT /api/state). Every browser sees the same data; changes from others arrive within seconds.
//  - local:  the file is opened directly (no server) → data stays in this browser's localStorage.
// All writes go through transact(), which takes a cross-tab lock, applies the change to the freshest
// data and saves it; in server mode a save is refused if someone else saved first, and the change is
// re-applied to their newer data (so two people can't book the same table at once).
(function (TB) {
  const KEY = 'tablebook.db.v1';
  const LOCK = 'tablebook-db';
  const VERSION = 1;
  const POLL_MS = 3000;
  let cache = null;
  let mode = 'local';
  let rev = 0;
  const listeners = new Set();

  class AppError extends Error {
    constructor(code, extra) { super(code); this.code = code; this.extra = extra || {}; }
  }

  function empty() {
    return { version: VERSION, users: [], restaurants: [], tables: [], bookings: [], menu: [], orders: [] };
  }
  // Collections added after v1 shipped (delivery): fill them in for existing data.
  // The late-cancellation penalty feature was removed: drop its leftovers.
  function upgrade(d) {
    if (!Array.isArray(d.menu)) d.menu = [];
    if (!Array.isArray(d.orders)) d.orders = [];
    delete d.penalties;
    (d.restaurants || []).forEach((r) => { delete r.cancelFee; });
    return d;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // ---------- local mode (localStorage) ----------
  function readLocal() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch { throw new AppError('storage_unavailable'); }
    if (!raw) return null;
    try {
      const d = JSON.parse(raw);
      return d && d.version === VERSION ? upgrade(d) : null;
    } catch { return null; }
  }

  function writeLocal(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) {
      if (e && (e.name === 'QuotaExceededError' || e.code === 22)) throw new AppError('storage_full');
      throw new AppError('storage_unavailable');
    }
    cache = state;
  }

  // ---------- server mode (SQLite via /api) ----------
  async function request(method, url, body) {
    let res;
    try {
      res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body), cache: 'no-store' });
    } catch { throw new AppError('server_unavailable'); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 409) return { conflict: true, ...data };
    if (!res.ok) throw new AppError(res.status === 413 ? 'storage_full' : 'server_unavailable');
    return data;
  }

  // Saves `state` on top of revision `base`; on a conflict returns the newer { rev, state } instead
  async function save(base, state) {
    const r = await request('PUT', '/api/state', { rev: base, state });
    return r.conflict ? { conflict: true, rev: r.rev, state: upgrade(r.state || empty()) } : { conflict: false, rev: r.rev };
  }

  // Applies fn to the latest data and saves it, re-applying on top of newer data if someone saved first
  async function commitRemote(fn) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const draft = clone(cache);
      const result = await fn(draft);
      const r = await save(rev, draft);
      if (!r.conflict) { cache = draft; rev = r.rev; return result; }
      cache = r.state; rev = r.rev; // someone else saved first: take theirs and try again
    }
    throw new AppError('server_busy');
  }

  let pulling = false;
  async function pull() {
    if (pulling || mode !== 'server') return;
    pulling = true;
    try {
      const { rev: latest } = await request('GET', '/api/rev');
      if (latest === rev) return;
      const r = await request('GET', '/api/state');
      if (!r.state) return;
      cache = upgrade(r.state); rev = r.rev;
      emit('remote');
    } catch { /* server briefly unreachable: try again on the next tick */ } finally { pulling = false; }
  }

  // Called once before the app starts. Picks the mode and loads the data.
  async function load() {
    if (location.protocol.startsWith('http')) {
      try { await request('GET', '/api/rev'); mode = 'server'; } catch { mode = 'local'; } // a plain static host has no /api
    }
    if (mode === 'local') { get(); return; }

    const r = await request('GET', '/api/state');
    rev = r.rev;
    if (r.state) {
      cache = upgrade(r.state);
    } else {
      // The database is still empty: start from this browser's earlier local data, if there is any
      const local = readLocal();
      cache = local || empty();
      if (!local && TB.seed) TB.seed(cache);
      if (local) {
        try { localStorage.setItem(KEY + '.imported', JSON.stringify(local)); localStorage.removeItem(KEY); } catch { /* keep it */ }
      }
    }
    // Save only if the data is new to the database or the admin seeder changes something
    const isNew = !r.state;
    if (isNew || (TB.seedAdmin && TB.seedAdmin(clone(cache)))) {
      await commitRemote((s) => { if (TB.seedAdmin) TB.seedAdmin(s); });
    }

    setInterval(pull, POLL_MS);
    window.addEventListener('focus', pull);
  }

  // ---------- shared interface ----------
  // Read-only snapshot. Callers must not mutate it.
  // Seeders: the catalogue on first run, the admin account on every load (see js/seed.js).
  function get() {
    if (mode === 'server') {
      if (!cache) throw new AppError('server_unavailable');
      return cache;
    }
    if (!cache) cache = readLocal();
    if (!cache) {
      cache = empty();
      if (TB.seed) TB.seed(cache);
      if (TB.seedAdmin) TB.seedAdmin(cache);
      writeLocal(cache);
    } else if (TB.seedAdmin && TB.seedAdmin(cache)) {
      writeLocal(cache);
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
      if (mode === 'server') return commitRemote(fn);
      let fresh = readLocal();
      if (!fresh) { cache = null; fresh = get(); } // storage was cleared elsewhere: start from a fresh seed
      const draft = clone(fresh);
      const r = await fn(draft);
      writeLocal(draft);
      return r;
    });
    emit('local');
    return result;
  }

  function emit(source) { listeners.forEach((l) => { try { l(source); } catch (e) { console.error(e); } }); }
  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // Local mode: another tab changed the data → drop cache and notify the current view (real-time updates)
  window.addEventListener('storage', (e) => {
    if (mode === 'local' && (e.key === KEY || e.key === null)) { cache = null; emit('remote'); }
  });

  // Back to the initial data (empty catalogue + the admin account)
  async function reset() {
    if (mode === 'server') {
      await transact((s) => {
        Object.assign(s, empty());
        if (TB.seed) TB.seed(s);
        if (TB.seedAdmin) TB.seedAdmin(s);
      });
      return;
    }
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    cache = null;
    get();
    emit('local');
  }

  TB.AppError = AppError;
  TB.db = { load, get, transact, subscribe, reset, KEY, mode: () => mode };
})(window.TB);
