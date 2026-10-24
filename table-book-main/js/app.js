'use strict';
// Hash router, navigation and app bootstrap.
(function (TB) {
  const { esc, t } = TB;
  const main = document.getElementById('main');
  let cleanup = [];
  let renderSeq = 0;

  const ROUTES = [
    [/^\/$/, 'home'],
    [/^\/r\/([\w-]+)$/, 'restaurant'],
    [/^\/r\/([\w-]+)\/order$/, 'order'],
    [/^\/order\/([\w-]+)$/, 'orderDetails', { auth: true }],
    [/^\/pay\/([\w-]+)$/, 'pay', { auth: true }],
    [/^\/login$/, 'login'],
    [/^\/register$/, 'register'],
    [/^\/me$/, 'account', { auth: true }],
    [/^\/booking\/([\w-]+)$/, 'booking', { auth: true }],
    [/^\/admin(?:\/(\w+))?(?:\/([\w-]+))?$/, 'admin', { admin: true }],
  ];

  function parseHash() {
    const raw = location.hash.replace(/^#/, '') || '/';
    const [path, qs] = raw.split('?');
    return { path, query: new URLSearchParams(qs || '') };
  }

  function go(path) {
    if (location.hash === '#' + path) render();
    else location.hash = path;
  }

  async function renderNav(user) {
    const nav = document.getElementById('nav');
    const { path } = parseHash();
    const link = (href, label, extra = '') => {
      const active = href === '#/' ? path === '/' : path.startsWith(href.slice(1));
      return `<a href="${href}" class="nav-link${active ? ' active' : ''}" ${extra}>${esc(label)}</a>`;
    };
    nav.innerHTML = [
      link('#/', t('nav.restaurants')),
      user ? link('#/me', t('nav.myBookings')) : '',
      user && user.role === 'admin' ? link('#/admin', t('nav.admin')) : '',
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
    let user = null;
    try { user = await TB.api.me(); } catch (e) { TB.ui.toast(TB.ui.errorText(e), 'error'); }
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

  function init() {
    TB.i18n.init();
    TB.i18n.apply();
    document.getElementById('year').textContent = new Date().getFullYear();

    const toggle = document.getElementById('navToggle');
    toggle.addEventListener('click', () => {
      const open = document.body.classList.toggle('nav-open');
      toggle.setAttribute('aria-expanded', String(open));
    });

    // Light / dark theme toggle (initial theme is set by the inline script in index.html)
    const THEME_KEY = 'tablebook.theme';
    const root = document.documentElement;
    const themeBtn = document.getElementById('themeToggle');
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const setTheme = (theme, save) => {
      root.dataset.theme = theme;
      themeBtn.setAttribute('aria-label', t(theme === 'dark' ? 'nav.themeLight' : 'nav.themeDark'));
      themeBtn.title = themeBtn.getAttribute('aria-label');
      if (themeMeta) themeMeta.content = theme === 'dark' ? '#121211' : '#0f766e';
      if (save) { try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage unavailable */ } }
    };
    setTheme(root.dataset.theme === 'dark' ? 'dark' : 'light', false);
    themeBtn.addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark', true));
    // Follow the system setting until the user picks a theme themselves
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      let saved = null;
      try { saved = localStorage.getItem(THEME_KEY); } catch { /* ignore */ }
      if (!saved) setTheme(e.matches ? 'dark' : 'light', false);
    });
    // Theme picked in another tab
    window.addEventListener('storage', (e) => { if (e.key === THEME_KEY && e.newValue) setTheme(e.newValue, false); });

    // Language switcher in the header (shown when more than one locale is loaded)
    const langMenu = document.getElementById('langMenu');
    const langBtn = document.getElementById('langBtn');
    const langList = document.getElementById('langList');
    const langs = Object.values(TB.i18n.locales);
    const openLang = (open) => { langList.hidden = !open; langBtn.setAttribute('aria-expanded', String(open)); };
    // Texts that live outside the rendered page
    const applyChrome = () => {
      TB.i18n.apply();
      toggle.setAttribute('aria-label', t('nav.menu'));
      setTheme(root.dataset.theme, false);
      langBtn.setAttribute('aria-label', t('nav.language'));
      langBtn.title = t('nav.language');
      document.getElementById('langCode').textContent = TB.i18n.locales[TB.i18n.current].meta.short || TB.i18n.current.toUpperCase();
      langList.innerHTML = langs.map((l) => `<li><button type="button" class="lang-opt${l.code === TB.i18n.current ? ' active' : ''}" data-lang="${l.code}" lang="${l.code}">
        <span>${esc(l.meta.name)}</span><small>${esc(l.meta.short || l.code.toUpperCase())}</small></button></li>`).join('');
    };
    if (langs.length > 1) {
      langMenu.hidden = false;
      langBtn.addEventListener('click', () => openLang(langList.hidden));
      langList.addEventListener('click', (e) => {
        const b = e.target.closest('[data-lang]');
        if (!b) return;
        openLang(false);
        if (b.dataset.lang === TB.i18n.current) return;
        TB.i18n.setLang(b.dataset.lang);
        applyChrome();
        render();
        langBtn.focus();
      });
      document.addEventListener('click', (e) => { if (!langMenu.contains(e.target)) openLang(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !langList.hidden) { openLang(false); langBtn.focus(); } });
    }
    applyChrome();

    try { TB.db.get(); } catch (e) {
      main.innerHTML = `<div class="container section">${TB.ui.empty('⚠', t('errors.title'), TB.ui.errorText(e))}</div>`;
      return;
    }
    window.addEventListener('hashchange', render);
    // Sign-in / sign-out in another tab
    window.addEventListener('storage', (e) => { if (e.key === 'tablebook.session') render(); });
    render();
  }

  TB.views = TB.views || {};
  TB.app = { go, render };
  document.addEventListener('DOMContentLoaded', init);
})(window.TB);
