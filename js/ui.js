'use strict';
// Shared UI helpers: toasts, modals, error messages, small components.
(function (TB) {
  const { esc, t } = TB;
  const U = TB.util;

  function toast(message, type = 'info', ms = 3800) {
    const root = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast toast-' + type;
    el.textContent = message;
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, ms);
  }

  function errorText(err) {
    if (err instanceof TB.AppError) {
      if (err.code === 'validation') return t('validation.' + (err.extra.msg || 'required'));
      return t('errors.' + err.code);
    }
    console.error(err);
    return t('errors.unknown');
  }

  // Show a field-level error if the error points to a field in `form`, otherwise a toast
  function showError(err, form) {
    if (form) clearErrors(form);
    if (form && err instanceof TB.AppError && err.code === 'validation' && err.extra.field) {
      const field = form.querySelector(`[name="${err.extra.field}"]`) || form.querySelector(`[data-field="${err.extra.field}"]`);
      if (field) {
        const wrap = field.closest('.field') || field.parentElement;
        wrap.classList.add('has-error');
        const msg = document.createElement('div');
        msg.className = 'field-error';
        msg.textContent = errorText(err);
        wrap.appendChild(msg);
        if (field.focus) field.focus();
        return;
      }
    }
    toast(errorText(err), 'error');
  }
  function clearErrors(form) {
    form.querySelectorAll('.has-error').forEach((e) => e.classList.remove('has-error'));
    form.querySelectorAll('.field-error').forEach((e) => e.remove());
  }

  // Run an async action while the button shows a spinner
  async function busy(btn, fn, label) {
    const html = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('is-busy');
    btn.innerHTML = `<span class="spinner" aria-hidden="true"></span>${esc(label || t('common.wait'))}`;
    try { return await fn(); } finally {
      if (btn.isConnected) { btn.disabled = false; btn.classList.remove('is-busy'); btn.innerHTML = html; }
    }
  }

  // ---------- modal ----------
  let lastFocus = null;
  function openModal({ title, body, size = '', onMount }) {
    const root = document.getElementById('modalRoot');
    lastFocus = document.activeElement;
    root.innerHTML = `
      <div class="modal-backdrop" data-close></div>
      <div class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <div class="modal-head">
          <h2 id="modalTitle">${esc(title)}</h2>
          <button class="icon-btn" data-close aria-label="${esc(t('common.close'))}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
        <div class="modal-body">${body}</div>
      </div>`;
    root.classList.add('open');
    document.body.classList.add('no-scroll');
    root.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', closeModal));
    const modal = root.querySelector('.modal');
    const first = modal.querySelector('input, select, textarea, button:not([data-close])');
    (first || modal).focus();
    if (onMount) onMount(modal);
    return modal;
  }
  function closeModal() {
    const root = document.getElementById('modalRoot');
    if (!root.classList.contains('open')) return;
    root.classList.remove('open');
    root.innerHTML = '';
    document.body.classList.remove('no-scroll');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  function confirmDialog({ title, text, confirm, danger }) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; closeModal(); resolve(v); } };
      const modal = openModal({
        title,
        size: 'modal-sm',
        body: `<p class="muted">${esc(text)}</p>
          <div class="modal-actions">
            <button class="btn btn-ghost" data-no>${esc(t('common.back'))}</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(confirm || t('common.confirm'))}</button>
          </div>`,
      });
      modal.querySelector('[data-yes]').addEventListener('click', () => finish(true));
      modal.querySelector('[data-no]').addEventListener('click', () => finish(false));
      document.querySelectorAll('#modalRoot [data-close]').forEach((el) => el.addEventListener('click', () => resolve(false)));
    });
  }

  // ---------- components ----------
  function img(src, name, cls = '') {
    const fallback = U.coverDataUrl(name);
    return `<img class="${cls}" src="${esc(src || fallback)}" alt="${esc(name)}" loading="lazy" data-fallback="${esc(fallback)}">`;
  }
  // Swap broken images for the generated cover (event delegation, capture phase)
  document.addEventListener('error', (e) => {
    const el = e.target;
    if (el.tagName === 'IMG' && el.dataset.fallback && el.src !== el.dataset.fallback) el.src = el.dataset.fallback;
  }, true);

  function statusBadge(status) {
    return `<span class="badge badge-${esc(status)}">${esc(t('status.' + status))}</span>`;
  }

  function empty(icon, title, text, action) {
    return `<div class="empty">
      <div class="empty-icon" aria-hidden="true">${icon}</div>
      <h3>${esc(title)}</h3>
      ${text ? `<p class="muted">${esc(text)}</p>` : ''}
      ${action || ''}
    </div>`;
  }

  const icons = {
    pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    users: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2 .7 3.2 2.5 3.5 5.4"/></svg>',
    calendar: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
    table: '<svg viewBox="0 0 24 24"><path d="M3 9h18M6 9v10M18 9v10M8 5h8"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    wallet: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M16 13h2M3 10h18"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    plate: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
    scooter: '<svg viewBox="0 0 24 24"><circle cx="5.5" cy="17" r="2.5"/><circle cx="18.5" cy="17" r="2.5"/><path d="M8 17h7.5l2-6H14M14 6h2.5l2.5 5M3 13.5h7l1.5 3.5"/><path d="M4 9h5v4.5"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.7 3.6M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>',
  };
  const icon = (name, cls = 'ic') => `<span class="${cls}" aria-hidden="true">${icons[name] || ''}</span>`;

  // ---------- show / hide password ----------
  // Adds an eye button inside every password field under `root`: shows what was typed, and hides it again
  function passwordToggles(root) {
    root.querySelectorAll('input[type="password"]').forEach((input) => {
      const wrap = document.createElement('span');
      wrap.className = 'pw-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pw-toggle';
      const update = () => {
        const shown = input.type === 'text';
        btn.innerHTML = icons[shown ? 'eyeOff' : 'eye'];
        btn.setAttribute('aria-label', t(shown ? 'auth.hidePassword' : 'auth.showPassword'));
        btn.title = btn.getAttribute('aria-label');
        btn.setAttribute('aria-pressed', String(shown));
      };
      btn.addEventListener('click', () => {
        input.type = input.type === 'password' ? 'text' : 'password';
        update();
        input.focus();
      });
      wrap.appendChild(btn);
      update();
    });
  }

  // ---------- custom dropdown ----------
  // Native <select> popups can't be styled (white list on most devices), so the select stays in the
  // form as the source of truth (hidden) and a styled button + listbox drives it.
  let openDropdown = null;
  function closeDropdown() { if (openDropdown) { openDropdown.close(); openDropdown = null; } }
  document.addEventListener('click', (e) => { if (openDropdown && !openDropdown.root.contains(e.target)) closeDropdown(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openDropdown) { const b = openDropdown.btn; closeDropdown(); b.focus(); } });

  let dropdownSeq = 0;
  function enhanceSelect(select) {
    const id = 'dd' + (++dropdownSeq);
    const root = select.closest('.search-field') || select.parentElement;
    root.classList.add('dd');
    select.hidden = true;
    select.tabIndex = -1;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dd-btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', id);
    const label = root.querySelector('.sr-only');
    if (label) btn.setAttribute('aria-label', label.textContent);
    const list = document.createElement('ul');
    list.className = 'dd-list';
    list.id = id;
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    select.after(btn, list);

    const opts = () => Array.from(select.options);
    let active = 0;

    function sync() {
      const cur = select.selectedOptions[0] || select.options[0];
      btn.innerHTML = `<span class="dd-value">${esc(cur ? cur.textContent : '')}</span><span class="dd-caret" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></span>`;
      root.classList.toggle('dd-filled', !!select.value);
    }
    function renderList() {
      list.innerHTML = opts().map((o, i) => `<li role="option" id="${id}-${i}" data-i="${i}" class="dd-opt${i === active ? ' dd-active' : ''}" aria-selected="${o.selected}">
        <span>${esc(o.textContent)}</span>${o.selected ? `<span class="dd-check" aria-hidden="true">${icons.check}</span>` : ''}</li>`).join('');
      btn.setAttribute('aria-activedescendant', `${id}-${active}`);
      const el = list.children[active];
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
    function open() {
      closeDropdown();
      active = Math.max(0, select.selectedIndex);
      list.hidden = false;
      root.classList.add('dd-open');
      btn.setAttribute('aria-expanded', 'true');
      renderList();
      openDropdown = api;
    }
    function close() {
      list.hidden = true;
      root.classList.remove('dd-open');
      btn.setAttribute('aria-expanded', 'false');
      btn.removeAttribute('aria-activedescendant');
    }
    function choose(i) {
      const changed = select.selectedIndex !== i;
      select.selectedIndex = i;
      sync();
      closeDropdown();
      btn.focus();
      if (changed) select.dispatchEvent(new Event('change', { bubbles: true }));
    }

    btn.addEventListener('click', () => (list.hidden ? open() : closeDropdown()));
    btn.addEventListener('keydown', (e) => {
      const n = select.options.length;
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        if (list.hidden) return open();
        if (e.key === 'ArrowDown') active = Math.min(n - 1, active + 1);
        if (e.key === 'ArrowUp') active = Math.max(0, active - 1);
        if (e.key === 'Home') active = 0;
        if (e.key === 'End') active = n - 1;
        renderList();
      } else if ((e.key === 'Enter' || e.key === ' ') && !list.hidden) {
        e.preventDefault();
        choose(active);
      } else if (e.key === 'Tab') closeDropdown();
    });
    list.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus on the button
    list.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) choose(Number(li.dataset.i)); });
    list.addEventListener('mousemove', (e) => {
      const li = e.target.closest('[data-i]');
      if (li && Number(li.dataset.i) !== active) { active = Number(li.dataset.i); renderList(); }
    });
    select.addEventListener('change', sync);

    const api = { root, btn, close, sync };
    sync();
    return api;
  }

  TB.ui = { enhanceSelect, toast, errorText, showError, clearErrors, busy, openModal, closeModal, confirmDialog, img, statusBadge, empty, icon, icons, passwordToggles };
})(window.TB);
