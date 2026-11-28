'use strict';
// Runs the site's business rules (js/api.js — the same file the browser used to run) on the server,
// on top of the SQLite store. The browser calls them over HTTP (js/remote.js):
//   REST routes      one method + path per function, listed in js/routes.js, e.g.
//                    POST /api/auth/login, GET /api/restaurants/:id, PUT /api/admin/orders/:id/status
//                    → 2xx { ok, data } | 4xx/5xx { error: { code, extra } }
//   GET  /api/meta   constants the pages need (cities, cuisines, statuses, …)
//   GET  /api/events live updates (Server-Sent Events): "change" whenever data changes
// Authentication: a JWT (HS256, server/jwt.js). Login / registration return it in the response
// ({ ok, data, token, expiresAt }); every client — the browser (js/remote.js keeps it in localStorage),
// Postman, apps — sends it back as "Authorization: Bearer <token>". It is never a cookie and never
// taken from the request body.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const Store = require('./store');
const jwt = require('./jwt');
const { ROUTES, statusOf } = require('../js/routes');

const ROOT = path.join(__dirname, '..');
const OLD_TOKEN_COOKIE = 'tb_token';  // where an earlier version kept the JWT: deleted when seen
const CLIENT_COOKIE = 'tb_cid';      // anonymous client id: keeps a registration in progress (no login)
const SESSION_DAYS = 30;              // longest token lifetime ("Remember me"), same as js/api.js
const MAX_BODY = 4 * 1024 * 1024;     // venue images are sent as data: URLs (≤ 2 MB)

// The signing key: JWT_SECRET from the environment, else a random key kept next to the database
// (created on first start, git-ignored). Changing it signs everyone out.
function loadSecret(dbFile) {
  if (process.env.JWT_SECRET) {
    if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
    return process.env.JWT_SECRET;
  }
  const file = path.join(path.dirname(dbFile), 'jwt-secret.key');
  try { const s = fs.readFileSync(file, 'utf8').trim(); if (s.length >= 32) return s; } catch { /* create it */ }
  const s = crypto.randomBytes(48).toString('base64url');
  fs.writeFileSync(file, s + '\n', { mode: 0o600 });
  return s;
}

function create({ dbFile } = {}) {
  const store = Store.open(dbFile);
  const secret = loadSecret(store.file);
  // Rows in "sessions" are now revoked token ids (signed out before they expire)
  store.sessions.prune(SESSION_DAYS + 1);

  // ---------- per-request browser storage ----------
  // js/api.js keeps the login in localStorage and the pending registration in sessionStorage.
  // On the server both belong to the calling client: AsyncLocalStorage gives each request its own,
  // also across the awaits inside api.js. The login comes from the request's JWT; when api.js
  // starts or ends a session, the request records it and a token is issued / revoked afterwards.
  const als = new AsyncLocalStorage();
  const pending = new Map(); // client id → { value, at }: unconfirmed registrations (short-lived, memory only)
  const SESSION_KEY = 'tablebook.session';
  const PENDING_KEY = 'tablebook.pendingRegistration';
  const req = () => als.getStore() || { cid: null, session: null };
  const localStorageShim = {
    getItem(k) { return k === SESSION_KEY ? req().session : null; },
    setItem(k, v) { const r = req(); if (k === SESSION_KEY && r.cid !== null) { r.session = String(v); r.signedIn = JSON.parse(v); r.signedOut = false; } },
    removeItem(k) { const r = req(); if (k === SESSION_KEY) { r.session = null; r.signedIn = null; r.signedOut = true; } },
  };
  const sessionStorageShim = {
    getItem(k) { const { cid } = req(); const p = k === PENDING_KEY && cid && pending.get(cid); return p ? p.value : null; },
    setItem(k, v) { const { cid } = req(); if (k === PENDING_KEY && cid) pending.set(cid, { value: String(v), at: Date.now() }); },
    removeItem(k) { const { cid } = req(); if (k === PENDING_KEY && cid) pending.delete(cid); },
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
    if (TB.seedNumbers && TB.seedNumbers(state)) changed = true;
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
  // The api.js function behind a route: "name" or "admin.name"
  function resolve(name) {
    const parts = name.split('.');
    let obj = api;
    for (const p of parts) {
      if (!obj || !Object.prototype.hasOwnProperty.call(obj, p)) return null;
      obj = obj[p];
    }
    if (typeof obj !== 'function') return null;
    return parts.length === 1 ? obj : (...a) => obj.apply(api[parts[0]], a);
  }
  // Every exported function must have a route, and every route a function: checked at start
  const exported = [
    ...Object.keys(api).filter((k) => typeof api[k] === 'function'),
    ...Object.keys(api.admin || {}).filter((k) => typeof api.admin[k] === 'function').map((k) => 'admin.' + k),
  ];
  const routed = new Set(ROUTES.map((x) => x.fn));
  const missing = exported.filter((f) => !routed.has(f));
  const unknown = [...routed].filter((f) => !resolve(f));
  if (missing.length || unknown.length) throw new Error(`js/routes.js is out of date. No route: ${missing.join(', ') || '-'}; no function: ${unknown.join(', ') || '-'}`);
  // For js/remote.js: the constants (lists, numbers) api.js exports
  const meta = {
    consts: Object.fromEntries(Object.entries(api).filter(([, v]) => Array.isArray(v) || (typeof v !== 'function' && typeof v !== 'object'))),
  };

  // ---------- HTTP ----------
  const json = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(JSON.stringify(body));
  };
  const cookie = (r, name) => {
    const m = new RegExp(`(?:^|;\\s*)${name}=([A-Za-z0-9._-]{20,2048})`).exec(r.headers.cookie || '');
    return m ? m[1] : null;
  };
  const setCookie = (name, value, maxAge) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;

  // The caller's valid token, from "Authorization: Bearer …" only
  function readToken(r) {
    const auth = /^Bearer\s+(\S+)$/i.exec(r.headers.authorization || '');
    const payload = auth && jwt.verify(auth[1], secret);
    if (!payload) return null;
    if (store.sessions.get('revoked:' + payload.jti)) return null; // signed out
    return payload;
  }
  const revoke = (payload) => store.sessions.set('revoked:' + payload.jti, JSON.stringify({ exp: payload.exp }));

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

    // ----- REST routes (js/routes.js) -----
    const path_ = '/' + route.replace(/\/+$/, '');
    const matches = ROUTES.map((x) => ({ x, m: x.regex.exec(path_) })).filter((y) => y.m);
    if (!matches.length) { json(res, 404, { error: { code: 'not_found' } }); return true; }
    const hit = matches.find((y) => y.x.method === r.method);
    if (!hit) {
      const allow = [...new Set(matches.map((y) => y.x.method))].join(', ');
      json(res, 405, { error: { code: 'method_not_allowed' } }, { Allow: allow });
      return true;
    }
    {
      const spec = hit.x;
      // Only same-site pages or token clients: when sent, the Origin must be our own
      const origin = r.headers.origin;
      if (origin && origin !== `http://${r.headers.host}` && origin !== `https://${r.headers.host}`) { json(res, 403, { error: { code: 'forbidden' } }); return true; }

      // Request → { params, query, body }
      const params = Object.fromEntries(spec.paramNames.map((n, i) => [n, hit.m[i + 1]]));
      const query = Object.fromEntries(new URL(r.url, 'http://x').searchParams);
      let body = {};
      if (r.method !== 'GET' && r.method !== 'DELETE') {
        let text;
        try { text = await readBody(r); } catch (e) { json(res, e.status || 400, { error: { code: e.status === 413 ? 'storage_full' : 'unknown' } }); return true; }
        if (text.trim()) {
          if (!/^application\/json\b/.test(r.headers['content-type'] || '')) { json(res, 415, { error: { code: 'unsupported_media_type' } }); return true; }
          try { body = JSON.parse(text); } catch { json(res, 400, { error: { code: 'invalid_json' } }); return true; }
          if (!body || typeof body !== 'object' || Array.isArray(body)) { json(res, 400, { error: { code: 'invalid_json' } }); return true; }
        }
      }
      // A venue may be named by its simple number (3) instead of its id (r_seed3): in the path of
      // /restaurants/:id routes, and as restaurantId in the query or body
      const venueRef = (v) => {
        if (typeof v !== 'string' && typeof v !== 'number') return v;
        if (!/^\d+$/.test(String(v))) return v;
        const found = db.get().restaurants.find((x) => x.number === Number(v));
        return found ? found.id : String(v); // unknown number: the function answers not_found
      };
      if (/\/restaurants\/:id/.test(spec.path)) params.id = venueRef(params.id);
      if ('restaurantId' in query) query.restaurantId = venueRef(query.restaurantId);
      if ('restaurantId' in body) body.restaurantId = venueRef(body.restaurantId);
      const fn = resolve(spec.fn);
      const args = spec.args({ params, query, body });

      const auth = readToken(r);
      let cid = cookie(r, CLIENT_COOKIE);
      const cookies = [];
      if (!cid) { cid = crypto.randomBytes(24).toString('base64url'); cookies.push(setCookie(CLIENT_COOKIE, cid, 86400)); }
      if (cookie(r, OLD_TOKEN_COOKIE)) cookies.push(setCookie(OLD_TOKEN_COOKIE, '', 0));
      const ctx = {
        cid,
        session: auth ? JSON.stringify({ userId: auth.sub, exp: auth.exp * 1000 }) : null,
        signedIn: null,
        signedOut: false,
      };
      const out = {};
      try {
        const data = await als.run(ctx, () => fn(...args));
        if (ctx.signedIn) {
          // login / confirmed registration: a new token (an old one of this client is retired)
          if (auth) revoke(auth);
          const ttl = Math.max(60, Math.floor((ctx.signedIn.exp - Date.now()) / 1000));
          const { token, payload } = jwt.sign({ sub: ctx.signedIn.userId }, secret, ttl);
          out.token = token;
          out.expiresAt = new Date(payload.exp * 1000).toISOString();
          // "Remember me" off: the browser keeps the token only until it's closed (js/remote.js)
          out.remember = ctx.signedIn.remember !== false;
        } else if (ctx.signedOut) {
          // logout (or an account that may no longer be used): the token stops working now
          if (auth) revoke(auth);
        }
        json(res, spec.status || 200, { ok: true, data: data === undefined ? null : data, ...out }, cookies.length ? { 'Set-Cookie': cookies } : {});
      } catch (e) {
        const headers = cookies.length ? { 'Set-Cookie': cookies } : {};
        if (e instanceof AppError) json(res, statusOf(e.code), { error: { code: e.code, extra: e.extra } }, headers);
        else { console.error(e); json(res, 500, { error: { code: 'unknown' } }, headers); }
      }
      return true;
    }
  }

  return { handle, store, db, api };
}

module.exports = { create };
