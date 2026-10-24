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
      // err.extra doubles as message parameters, e.g. { min } in "minimum order is {min}"
      if (err.code === 'validation') return t('validation.' + (err.extra.msg || 'required'), err.extra);
      return t('errors.' + err.code, err.extra);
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
    table: '<svg viewBox="0 0 24 24"><path d="M3 9h18M6 9v10M18 9v10M8 5h8"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    wallet: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M16 13h2M3 10h18"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    plate: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>',
  };
  const icon = (name, cls = 'ic') => `<span class="${cls}" aria-hidden="true">${icons[name] || ''}</span>`;

  TB.ui = { toast, errorText, showError, clearErrors, busy, openModal, closeModal, confirmDialog, img, statusBadge, empty, icon, icons };
})(window.TB);
