'use strict';
// Runs the site's business rules (js/api.js — the same file the browser used to run) on the server,
// on top of the SQLite store. The browser calls them over HTTP (js/remote.js):
//   POST /api/call   { fn: 'createBooking' | 'admin.users' | …, args: [...] } → { ok, data } | { error: { code, extra } }
//   GET  /api/meta   constants the pages need (cities, cuisines, statuses, …)
//   GET  /api/events live updates (Server-Sent Events): "change" whenever data changes
// Who is calling comes from an HttpOnly cookie, never from the request body.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const Store = require('./store');

const ROOT = path.join(__dirname, '..');
const COOKIE = 'tb_sid';
const SESSION_DAYS = 14;              // same as js/api.js
const MAX_BODY = 4 * 1024 * 1024;     // venue images are sent as data: URLs (≤ 2 MB)

function create({ dbFile } = {}) {
  const store = Store.open(dbFile);
  store.sessions.prune(SESSION_DAYS + 1);

  // ---------- per-request browser storage ----------
  // js/api.js keeps the login in localStorage and the pending registration in sessionStorage.
  // On the server both belong to the calling browser: AsyncLocalStorage gives each request its own,
  // also across the awaits inside api.js.
  const als = new AsyncLocalStorage();
  const pending = new Map(); // sid → { value, at }: unconfirmed registrations (short-lived, memory only)
  const SESSION_KEY = 'tablebook.session';
  const PENDING_KEY = 'tablebook.pendingRegistration';
  const req = () => als.getStore() || { sid: null };
  const localStorageShim = {
    getItem(k) { const { sid } = req(); return k === SESSION_KEY && sid ? store.sessions.get(sid) : null; },
    setItem(k, v) { const r = req(); if (k === SESSION_KEY && r.sid) { store.sessions.set(r.sid, String(v)); r.touched = true; } },
    removeItem(k) { const { sid } = req(); if (k === SESSION_KEY && sid) store.sessions.del(sid); },
  };
  const sessionStorageShim = {
    getItem(k) { const { sid } = req(); const p = k === PENDING_KEY && sid && pending.get(sid); return p ? p.value : null; },
    setItem(k, v) { const { sid } = req(); if (k === PENDING_KEY && sid) pending.set(sid, { value: String(v), at: Date.now() }); },
    removeItem(k) { const { sid } = req(); if (k === PENDING_KEY && sid) pending.delete(sid); },
  };
  setInterval(() => { for (const [k, p] of pending) if (Date.now() - p.at > 30 * 6e4) pending.delete(k); }, 6e4).unref();

  // ---------- the database, as js/api.js expects it (TB.db) ----------
  class AppError extends Error {
    constructor(code, extra) { super(code); this.code = code; this.extra = extra || {}; }
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const listeners = new Set();
  let cache = null;
  let queue = Promise.resolve();
  let TB; // set below

  function seedIfNeeded(state) {
    let changed = false;
    // Same rules as js/db.js: demo venues once into data without venues, the admin account always
    if (TB.seed && !state.demoSeeded && !state.restaurants.length) { TB.seed(state); changed = true; }
    // A database that already has venues (e.g. built by `npm run db`) counts as seeded:
    // otherwise deleting every venue would bring the demo ones back
    if (!state.demoSeeded && state.restaurants.length) { state.demoSeeded = true; changed = true; }
    if (TB.seedAdmin && TB.seedAdmin(state)) changed = true;
    return changed;
  }
  function loadState() {
    const loaded = store.load();
    const next = clone(loaded);
    if (seedIfNeeded(next)) store.save(loaded, next);
    return next;
  }
  const db = {
    KEY: 'sqlite',
    // Read-only snapshot. Callers must not mutate it.
    get() { if (!cache) cache = loadState(); return cache; },
    // One write at a time; the state is saved (and others notified) only if fn doesn't throw
    transact(fn) {
      const run = queue.then(async () => {
        const prev = db.get();
        const draft = clone(prev);
        const r = await fn(draft);
        store.save(prev, draft);
        cache = draft;
        notify();
        return r;
      });
      queue = run.catch(() => {});
      return run;
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    reset() {
      const run = queue.then(() => { store.clear(); cache = null; db.get(); notify(); });
      queue = run.catch(() => {});
      return run;
    },
  };
  function notify() { listeners.forEach((l) => { try { l('remote'); } catch (e) { console.error(e); } }); }

  // ---------- load the browser scripts into a sandbox ----------
  const sandbox = {
    console, setTimeout, clearTimeout, Intl, URL, TextEncoder, TextDecoder,
    crypto: crypto.webcrypto,
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    localStorage: localStorageShim, sessionStorage: sessionStorageShim,
    document: { documentElement: {} }, // i18n.setLang writes <html lang>; harmless here
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const load = (rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
  load('js/i18n.js');
  load('js/locales/hy.js');
  load('js/config.js');
  load('js/util.js');
  TB = sandbox.TB;
  TB.AppError = AppError;
  TB.db = db;
  load('js/seed.js');
  load('js/api.js');
  db.get(); // create/seed the database now, not on the first request

  const api = TB.api;
  // Only the functions api.js exports can be called: "name" or "admin.name"
  function resolve(name) {
    if (typeof name !== 'string') return null;
    const parts = name.split('.');
    let obj = api;
    for (const p of parts) {
      if (!obj || !Object.prototype.hasOwnProperty.call(obj, p)) return null;
      obj = obj[p];
    }
    if (typeof obj !== 'function') return null;
    return parts.length === 1 ? obj : (...a) => obj.apply(api[parts[0]], a);
  }
  // For js/remote.js: the constants (lists, numbers) api.js exports and the names of its functions
  const meta = {
    consts: Object.fromEntries(Object.entries(api).filter(([, v]) => Array.isArray(v) || (typeof v !== 'function' && typeof v !== 'object'))),
    fns: Object.keys(api).filter((k) => typeof api[k] === 'function'),
    admin: Object.keys(api.admin || {}).filter((k) => typeof api.admin[k] === 'function'),
  };

  // ---------- HTTP ----------
  const json = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(JSON.stringify(body));
  };
  const cookieSid = (req_) => {
    const m = /(?:^|;\s*)tb_sid=([A-Za-z0-9_-]{20,64})/.exec(req_.headers.cookie || '');
    return m ? m[1] : null;
  };
  const sidCookie = (sid) => `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;

  function readBody(r) {
    return new Promise((ok, bad) => {
      let size = 0;
      const chunks = [];
      r.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) { bad(Object.assign(new Error('too_large'), { status: 413 })); r.destroy(); return; }
        chunks.push(c);
      });
      r.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
      r.on('error', bad);
    });
  }

  const sse = new Set();
  db.subscribe(() => { for (const res of sse) res.write('event: change\ndata: {}\n\n'); });
  setInterval(() => { for (const res of sse) res.write(': ping\n\n'); }, 25000).unref();

  // Returns true when the request was an /api/ request (handled here)
  async function handle(r, res, rel) {
    if (!rel.startsWith('api/')) return false;
    const route = rel.slice(4);

    if (route === 'meta' && r.method === 'GET') { json(res, 200, meta); return true; }

    if (route === 'events' && r.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      sse.add(res);
      r.on('close', () => sse.delete(res));
      return true;
    }

    if (route === 'call' && r.method === 'POST') {
      // Only same-site pages: a JSON body (needs CORS preflight cross-site) and, when sent, our own Origin
      if (!/^application\/json\b/.test(r.headers['content-type'] || '')) { json(res, 415, { error: { code: 'unknown' } }); return true; }
      const origin = r.headers.origin;
      if (origin && origin !== `http://${r.headers.host}` && origin !== `https://${r.headers.host}`) { json(res, 403, { error: { code: 'forbidden' } }); return true; }

      let body;
      try { body = JSON.parse(await readBody(r)); } catch (e) { json(res, e.status || 400, { error: { code: 'unknown' } }); return true; }
      const fn = resolve(body && body.fn);
      if (!fn) { json(res, 404, { error: { code: 'not_found' } }); return true; }
      const args = Array.isArray(body.args) ? body.args : [];

      let sid = cookieSid(r);
      const newSid = !sid;
      if (newSid) sid = crypto.randomBytes(24).toString('base64url');
      const ctx = { sid, touched: false };
      const headers = newSid ? { 'Set-Cookie': sidCookie(sid) } : {};
      try {
        const data = await als.run(ctx, () => fn(...args));
        // A new login gets a fresh cookie id, so an id known before login can't be reused
        if (ctx.touched && !newSid) {
          const fresh = crypto.randomBytes(24).toString('base64url');
          const v = store.sessions.get(sid);
          store.sessions.del(sid);
          if (v) store.sessions.set(fresh, v);
          const p = pending.get(sid); if (p) { pending.delete(sid); pending.set(fresh, p); }
          headers['Set-Cookie'] = sidCookie(fresh);
        }
        json(res, 200, { ok: true, data: data === undefined ? null : data }, headers);
      } catch (e) {
        if (e instanceof AppError) json(res, 200, { error: { code: e.code, extra: e.extra } }, headers);
        else { console.error(e); json(res, 500, { error: { code: 'unknown' } }, headers); }
      }
      return true;
    }

    json(res, 404, { error: { code: 'not_found' } });
    return true;
  }

  return { handle, store, db, api };
}

module.exports = { create };
