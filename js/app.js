'use strict';
// Hash router, navigation and app bootstrap.
(function (TB) {
  const { esc, t } = TB;
  const main = document.getElementById('main');
  let cleanup = [];
  let renderSeq = 0;
  let navUser = null; // last signed-in user, so the cart link can refresh the nav on its own
  let renderedAt = ''; // address of the last render, to ignore duplicate navigation events

  const ROUTES = [
    [/^\/$/, 'home'],
    [/^\/r\/([\w-]+)$/, 'restaurant'],
    [/^\/login$/, 'login'],
    [/^\/register$/, 'register'],
    [/^\/me$/, 'account', { auth: true }],
    [/^\/booking\/([\w-]+)$/, 'booking', { auth: true }],
    [/^\/checkout$/, 'checkout', { auth: true }],
    [/^\/order\/([\w-]+)$/, 'order', { auth: true }],
    [/^\/contact$/, 'contact'],
    [/^\/admin(?:\/(\w+))?(?:\/([\w-]+))?$/, 'admin', { admin: true }],
  ];

  // Served from the site root (server.js / hosting), the admin panel has a clean address: /admin.
  // Everything else — and the whole app when the file is opened directly — uses #/ routes.
  const ROOT_MODE = location.protocol.startsWith('http') && /^\/(admin\/?)?$/.test(location.pathname);
  const onAdminPath = () => ROOT_MODE && /^\/admin\/?$/.test(location.pathname);
  const ADMIN_HREF = ROOT_MODE ? '/admin' : '#/admin';

  function parseHash() {
    const raw = location.hash.replace(/^#/, '') || (onAdminPath() ? '/admin' : '/');
    const [path, qs] = raw.split('?');
    return { path, query: new URLSearchParams(qs || '') };
  }

  // Keep the address bar at /admin while in the admin panel, and back at / elsewhere
  function syncAddress(path) {
    if (!ROOT_MODE) return;
    const inAdmin = /^\/admin(\/|$)/.test(path);
    const want = inAdmin ? (path === '/admin' ? '/admin' : '/admin' + location.hash) : '/' + location.hash;
    if (location.pathname + location.hash !== want) history.replaceState(history.state, '', want);
  }

  function go(path) {
    if (location.hash === '#' + path) render();
    else location.hash = path;
  }

  async function renderNav(user) {
    const nav = document.getElementById('nav');
    const { path } = parseHash();
    const link = (href, label, extra = '') => {
      const route = href.replace(/^#/, '');
      const active = route === '/' ? path === '/' : path.startsWith(route);
      return `<a href="${href}" class="nav-link${active ? ' active' : ''}" ${extra}>${esc(label)}</a>`;
    };
    nav.innerHTML = [
      link('#/', t('nav.restaurants')),
      user ? link('#/me', t('nav.myBookings')) : '',
      TB.cart.count() ? link('#/checkout', t('nav.cart', { n: TB.cart.count() })) : '',
      link('#/contact', t('nav.contact')),
      user && user.role === 'admin' ? link(ADMIN_HREF, t('nav.admin'), 'data-admin-link') : '',
      user
        ? `<span class="nav-user" title="${esc(user.email)}"><span class="avatar">${esc(Array.from(user.name)[0] || '?')}</span><span class="nav-user-name">${esc(user.name)}</span></span>
           <button class="btn btn-ghost btn-sm" id="logoutBtn">${esc(t('nav.logout'))}</button>`
        : `${link('#/login', t('nav.login'))}<a href="#/register" class="btn btn-primary btn-sm">${esc(t('nav.register'))}</a>`,
    ].join('');
    const lo = document.getElementById('logoutBtn');
    if (lo) lo.addEventListener('click', async () => { await TB.api.logout(); TB.ui.toast(t('auth.loggedOut')); go('/'); });
  }

  async function render() {
    const seq = ++renderSeq;
    cleanup.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
    cleanup = [];
    document.body.classList.remove('nav-open');
    document.getElementById('navToggle').setAttribute('aria-expanded', 'false');
    TB.ui.closeModal();

    const { path, query } = parseHash();
    syncAddress(path);
    renderedAt = location.pathname + location.hash;
    let user = null;
    let known = false;
    try { user = await TB.api.me(); known = true; } catch (e) { TB.ui.toast(TB.ui.errorText(e), 'error'); }
    navUser = user;
    // The cart follows the account (a guest's cart lives only until the page is refreshed)
    if (known) TB.cart.setUser(user && user.id);
    renderNav(user);

    const match = ROUTES.map(([re, name, opts]) => ({ m: path.match(re), name, opts: opts || {} })).find((r) => r.m);
    if (!match) { main.innerHTML = notFound(); return; }
    if ((match.opts.auth || match.opts.admin) && !user) { go('/login?next=' + encodeURIComponent(path)); return; }
    if (match.opts.admin && user.role !== 'admin') { main.innerHTML = notFound(t('errors.forbidden')); return; }

    const ctx = {
      main, user, query, params: match.m.slice(1), go,
      onCleanup: (fn) => cleanup.push(fn),
      // Called whenever data changes (this tab or another tab) — used for live availability
      onData: (fn) => cleanup.push(TB.db.subscribe(fn)),
      isCurrent: () => seq === renderSeq,
    };
    main.innerHTML = '<div class="page-loading"><span class="spinner"></span></div>';
    try {
      await TB.views[match.name](ctx);
    } catch (e) {
      if (e instanceof TB.AppError && e.code === 'not_found') main.innerHTML = notFound();
      else if (e instanceof TB.AppError && e.code === 'unauthorized') go('/login?next=' + encodeURIComponent(path));
      else main.innerHTML = `<div class="container section">${TB.ui.empty('⚠', t('errors.title'), TB.ui.errorText(e))}</div>`;
    }
    if (seq === renderSeq) {
      document.title = (main.querySelector('h1') ? main.querySelector('h1').textContent + ' · ' : '') + 'Table-Book';
      if (!query.get('keepScroll')) window.scrollTo(0, 0);
    }
  }

  function notFound(text) {
    return `<div class="container section">${TB.ui.empty('🍽', text || t('errors.not_found'), '', `<a class="btn btn-primary" href="#/">${esc(t('common.toHome'))}</a>`)}</div>`;
  }

  // Light / dark theme. index.html applies it before first paint; this wires up the toggle.
  // Without a saved choice the theme follows the system setting.
  const THEME_KEY = 'tablebook.theme';
  function initTheme() {
    const root = document.documentElement;
    const btn = document.getElementById('themeToggle');
    const media = matchMedia('(prefers-color-scheme: dark)');
    const saved = () => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } };
    const apply = (theme) => {
      root.setAttribute('data-theme', theme);
      const label = t(theme === 'dark' ? 'nav.themeLight' : 'nav.themeDark');
      btn.setAttribute('aria-label', label);
      btn.title = label;
    };
    apply(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    btn.addEventListener('click', () => {
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(THEME_KEY, next); } catch { /* storage unavailable */ }
      apply(next);
    });
    media.addEventListener('change', (e) => { if (!saved()) apply(e.matches ? 'dark' : 'light'); });
    // Theme changed in another tab
    window.addEventListener('storage', (e) => {
      if (e.key === THEME_KEY) apply(e.newValue || (media.matches ? 'dark' : 'light'));
    });
  }

  function init() {
    TB.i18n.init();
    TB.i18n.apply();
    document.getElementById('year').textContent = new Date().getFullYear();

    // Language selector appears automatically when more than one locale is loaded
    const langs = Object.values(TB.i18n.locales);
    if (langs.length > 1) {
      const sel = document.getElementById('langSelect');
      sel.innerHTML = langs.map((l) => `<option value="${l.code}"${l.code === TB.i18n.current ? ' selected' : ''}>${esc(l.meta.name)}</option>`).join('');
      sel.addEventListener('change', () => { TB.i18n.setLang(sel.value); TB.i18n.apply(); render(); });
      document.getElementById('langWrap').hidden = false;
    }

    const toggle = document.getElementById('navToggle');
    toggle.setAttribute('aria-label', t('nav.menu'));
    toggle.addEventListener('click', () => {
      const open = document.body.classList.toggle('nav-open');
      toggle.setAttribute('aria-expanded', String(open));
    });

    initTheme();
    TB.cart.subscribe(() => renderNav(navUser));
    // The /admin link opens the panel in place instead of reloading the page
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-admin-link]');
      if (!a || !ROOT_MODE || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      go('/admin');
    });

    try { TB.db.get(); } catch (e) {
      main.innerHTML = `<div class="container section">${TB.ui.empty('⚠', t('errors.title'), TB.ui.errorText(e))}</div>`;
      return;
    }
    // Back/forward between /admin and / changes the path, which fires popstate but not hashchange.
    // Both events can fire for one step, so render only when the address actually changed.
    const onAddress = () => { if (location.pathname + location.hash !== renderedAt) render(); };
    window.addEventListener('hashchange', onAddress);
    window.addEventListener('popstate', onAddress);
    // Sign-in / sign-out in another tab
    window.addEventListener('storage', (e) => { if (e.key === 'tablebook.session') render(); });
    render();
  }

  TB.views = TB.views || {};
  TB.app = { go, render };
  // Start once the page is parsed and the server's API is known (js/remote.js)
  document.addEventListener('DOMContentLoaded', () => {
    (TB.ready || Promise.resolve()).then(init, () => {
      TB.i18n.init();
      main.innerHTML = `<div class="container section">${TB.ui.empty('⚠', t('errors.title'), t('errors.server_unavailable'))}</div>`;
    });
  });
})(window.TB);
