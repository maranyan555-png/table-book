// Browser side of the server API. The business rules (js/api.js) and the data (SQLite) live on the
// server; every call goes to its own REST route (method + path from js/routes.js).
// Who is signed in travels as a JWT: login / registration return it, it is kept in localStorage
// ("Remember me") or sessionStorage, and sent as "Authorization: Bearer <token>" — never in a cookie.
import { ROUTES } from './shared';

export class AppError extends Error {
  constructor(code, extra) { super(code); this.code = code; this.extra = extra || {}; }
}

// ---------- the token ----------
const TOKEN_KEY = 'tablebook.token';
export const SESSION_SIGNAL = 'tablebook.session'; // other tabs reload who is signed in when this changes
const token = {
  get() {
    try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set(value, remember = true) {
    try {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
      if (value) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, value);
      localStorage.setItem(SESSION_SIGNAL, String(Date.now()));
    } catch { /* storage unavailable: signed in for this page only */ }
  },
};

// ---------- REST requests ----------
// The route of a call: the one for this function (and, for create vs update, these arguments)
const routeOf = (fn, args) => ROUTES.find((r) => r.fn === fn && (!r.when || r.when(args)));

function urlOf(route, req) {
  const params = req.params || {};
  const path = route.path.replace(/:(\w+)/g, (_, n) => encodeURIComponent(params[n] == null ? '' : params[n]));
  const q = new URLSearchParams();
  Object.entries(req.query || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, v); });
  const qs = q.toString();
  return '/api' + path + (qs ? '?' + qs : '');
}

async function call(fn, args) {
  const route = routeOf(fn, args);
  if (!route) throw new AppError('not_found');
  const req = route.req(args);
  const hasBody = route.method !== 'GET' && route.method !== 'DELETE';
  const sent = token.get();
  let res;
  try {
    res = await fetch(urlOf(route, req), {
      method: route.method,
      headers: {
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...(sent ? { Authorization: 'Bearer ' + sent } : {}),
      },
      credentials: 'same-origin', // only the tb_cid cookie (a registration in progress), never the token
      ...(hasBody ? { body: JSON.stringify(req.body || {}) } : {}),
    });
  } catch {
    throw new AppError('server_unavailable');
  }
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (fn === 'logout') token.set(null); // signed out here even if the server could not be told
  if (body && body.error) throw new AppError(body.error.code || 'unknown', body.error.extra);
  if (!res.ok || !body) throw new AppError(res.status === 413 ? 'storage_full' : 'unknown');
  if (body.token) token.set(body.token, body.remember !== false); // login / confirmed registration
  // The server no longer accepts this token (expired, revoked, account blocked): forget it
  else if (fn === 'me' && body.data === null && sent && token.get() === sent) token.set(null);
  return body.data;
}

// api.login(…), api.admin.stats(), … — one function per route; the constants (MAX_QTY, CITIES, …)
// arrive from the server with `ready`
export const api = { admin: {} };
[...new Set(ROUTES.map((r) => r.fn))].forEach((name) => {
  const [a, b] = name.split('.');
  if (b) api.admin[b] = (...args) => call(name, args);
  else api[a] = (...args) => call(name, args);
});

export const ready = fetch('/api/meta', { credentials: 'same-origin' })
  .then((r) => { if (!r.ok) throw new Error('meta ' + r.status); return r.json(); })
  .then((meta) => { Object.assign(api, meta.consts); });

// ---------- live updates ----------
// One EventSource for the page; every change on the server (any visitor) reaches the subscribers
const listeners = new Set();
let source = null;
export function subscribeLive(fn) {
  if (!source && window.EventSource) {
    source = new EventSource('/api/events');
    source.addEventListener('change', () => listeners.forEach((l) => { try { l(); } catch (e) { console.error(e); } }));
  }
  listeners.add(fn);
  return () => listeners.delete(fn);
}
