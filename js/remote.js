'use strict';
// Browser side of the server API. The business rules (js/api.js) and the data (SQLite) live on the
// server (server.js); this file gives the pages the same TB.api they always used, each call sent to
// its own REST route (method + path from js/routes.js). Who is signed in travels as a JWT: login /
// registration return it, it is kept in localStorage and sent as "Authorization: Bearer <token>".
//   TB.ready  resolves once the API is known (app.js waits for it)
//   TB.db     only what the pages still use: subscribe() for live updates from the server
(function (TB) {
  class AppError extends Error {
    constructor(code, extra) { super(code); this.code = code; this.extra = extra || {}; }
  }
  TB.AppError = AppError;

  // ---------- the token ----------
  const TOKEN_KEY = 'tablebook.token';
  const SESSION_SIGNAL = 'tablebook.session'; // other tabs re-render when this changes (app.js)
  // "Remember me": the token stays in localStorage (kept after the browser is closed); without it,
  // in sessionStorage (the browser forgets it on closing)
  const token = {
    get() {
      try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY); } catch { return null; }
    },
    set(t, remember = true) {
      try {
        localStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(TOKEN_KEY);
        if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
        localStorage.setItem(SESSION_SIGNAL, String(Date.now()));
      } catch { /* storage unavailable: signed in for this page only */ }
    },
  };

  // ---------- REST requests ----------
  // The route of a call: the one for this function (and, for create vs update, these arguments)
  function routeOf(fn, args) {
    return TB.routes.ROUTES.find((r) => r.fn === fn && (!r.when || r.when(args)));
  }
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

  TB.ready = fetch('/api/meta', { credentials: 'same-origin' })
    .then((r) => { if (!r.ok) throw new Error('meta ' + r.status); return r.json(); })
    .then((meta) => {
      // TB.api: the constants, plus one function per route name ("admin.x" → TB.api.admin.x)
      const api = { ...meta.consts, admin: {} };
      [...new Set(TB.routes.ROUTES.map((r) => r.fn))].forEach((name) => {
        const [a, b] = name.split('.');
        if (b) api.admin[b] = (...args) => call(name, args);
        else api[a] = (...args) => call(name, args);
      });
      TB.api = api;
    });

  // ---------- live updates ----------
  // One EventSource for the page; every change on the server (any visitor) reaches the subscribers
  const listeners = new Set();
  let source = null;
  function connect() {
    if (source || !window.EventSource) return;
    source = new EventSource('/api/events');
    source.addEventListener('change', () => listeners.forEach((l) => { try { l('remote'); } catch (e) { console.error(e); } }));
  }

  TB.db = {
    get() { return {}; }, // the data is on the server now
    subscribe(fn) { connect(); listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window.TB = window.TB || {});
