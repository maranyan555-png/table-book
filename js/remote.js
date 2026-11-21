'use strict';
// Browser side of the server API. The business rules (js/api.js) and the data (SQLite) live on the
// server (server.js); this file gives the pages the same TB.api they always used, with every call
// sent to POST /api/call. Who is signed in travels as a JWT: login / registration return it, it is
// kept in localStorage and sent with every call as "Authorization: Bearer <token>".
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
  const token = {
    get() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
    set(t) {
      try {
        if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
        localStorage.setItem(SESSION_SIGNAL, String(Date.now()));
      } catch { /* storage unavailable: signed in for this page only */ }
    },
  };

  async function call(fn, args) {
    const sent = token.get();
    let res;
    try {
      res = await fetch('/api/call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(sent ? { Authorization: 'Bearer ' + sent } : {}) },
        credentials: 'same-origin', // only the tb_cid cookie (a registration in progress), never the token
        body: JSON.stringify({ fn, args }),
      });
    } catch {
      throw new AppError('server_unavailable');
    }
    let body = null;
    try { body = await res.json(); } catch { /* not JSON */ }
    if (fn === 'logout') token.set(null); // signed out here even if the server could not be told
    if (body && body.error) throw new AppError(body.error.code || 'unknown', body.error.extra);
    if (!res.ok || !body) throw new AppError(res.status === 413 ? 'storage_full' : 'unknown');
    if (body.token) token.set(body.token); // login / confirmed registration
    // The server no longer accepts this token (expired, revoked, account blocked): forget it
    else if (fn === 'me' && body.data === null && sent && token.get() === sent) token.set(null);
    return body.data;
  }

  TB.ready = fetch('/api/meta', { credentials: 'same-origin' })
    .then((r) => { if (!r.ok) throw new Error('meta ' + r.status); return r.json(); })
    .then((meta) => {
      const api = { ...meta.consts, admin: {} };
      meta.fns.forEach((name) => { api[name] = (...args) => call(name, args); });
      meta.admin.forEach((name) => { api.admin[name] = (...args) => call('admin.' + name, args); });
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
