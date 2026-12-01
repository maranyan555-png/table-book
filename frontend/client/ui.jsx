// Shared UI pieces: icons, images, badges, toasts, modals, confirm dialog, dropdown, form errors.
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { t, U } from './shared';
import { AppError } from './api';

// ---------- icons ----------
export const icons = {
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
  caret: '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

// The icons are fixed markup from this file, never user data
export function Icon({ name, className = 'ic' }) {
  return <span className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: icons[name] || '' }} />;
}

// Image with a generated cover when there is no photo or it fails to load
export function Img({ src, name, className = '' }) {
  const fallback = U.coverDataUrl(name);
  return (
    <img className={className} src={src || fallback} alt={name} loading="lazy"
      onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }} />
  );
}

export const StatusBadge = ({ status }) => <span className={'badge badge-' + status}>{t('status.' + status)}</span>;

export function Empty({ icon, title, text, children }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      <h3>{title}</h3>
      {text ? <p className="muted">{text}</p> : null}
      {children}
    </div>
  );
}

export const PageLoading = () => <div className="page-loading"><span className="spinner" /></div>;

// ---------- errors ----------
export function errorText(err) {
  if (err instanceof AppError) {
    if (err.code === 'validation') return t('validation.' + (err.extra.msg || 'required'));
    return t('errors.' + err.code);
  }
  console.error(err);
  return t('errors.unknown');
}

// ---------- toasts ----------
let toastList = [];
let toastSeq = 0;
const toastListeners = new Set();
const setToasts = (list) => { toastList = list; toastListeners.forEach((l) => l()); };

export function toast(message, type = 'info', ms = 3800) {
  const id = ++toastSeq;
  setToasts([...toastList, { id, message, type, ms }]);
}

function ToastItem({ item }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShown(true));
    let gone = 0;
    const hide = setTimeout(() => {
      setShown(false);
      gone = setTimeout(() => setToasts(toastList.filter((x) => x.id !== item.id)), 300);
    }, item.ms);
    return () => { cancelAnimationFrame(raf); clearTimeout(hide); clearTimeout(gone); };
  }, [item]);
  return <div className={`toast toast-${item.type}${shown ? ' show' : ''}`}>{item.message}</div>;
}

export function Toasts() {
  const list = useSyncExternalStore((l) => { toastListeners.add(l); return () => toastListeners.delete(l); }, () => toastList);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((x) => <ToastItem key={x.id} item={x} />)}
    </div>
  );
}

// ---------- modal ----------
// Rendered over the page; Esc, the × button and the backdrop call onClose
export function Modal({ title, size = '', onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const lastFocus = document.activeElement;
    document.body.classList.add('no-scroll');
    const modal = ref.current;
    const first = modal && modal.querySelector('input, select, textarea, button:not([data-close])');
    (first || modal).focus();
    const onKey = (e) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    };
  }, []);
  return createPortal(
    <div className="modal-root open">
      <div className="modal-backdrop" onClick={() => close.current()} />
      <div className={'modal ' + size} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref} tabIndex={-1}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" data-close aria-label={t('common.close')} onClick={() => close.current()}>
            <Icon name="close" className="" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ---------- confirm dialog ----------
// await confirmDialog({ title, text, confirm, danger }) → true / false
let pendingConfirm = null;
const confirmListeners = new Set();
const setPending = (p) => { pendingConfirm = p; confirmListeners.forEach((l) => l()); };

export function confirmDialog(opts) {
  if (pendingConfirm) pendingConfirm.resolve(false);
  return new Promise((resolve) => setPending({ ...opts, resolve }));
}
export function closeConfirm() { if (pendingConfirm) { pendingConfirm.resolve(false); setPending(null); } }

export function ConfirmHost() {
  const p = useSyncExternalStore((l) => { confirmListeners.add(l); return () => confirmListeners.delete(l); }, () => pendingConfirm);
  if (!p) return null;
  const finish = (v) => { setPending(null); p.resolve(v); };
  return (
    <Modal title={p.title} size="modal-sm" onClose={() => finish(false)}>
      <p className="muted">{p.text}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={() => finish(false)}>{t('common.back')}</button>
        <button type="button" className={'btn ' + (p.danger ? 'btn-danger' : 'btn-primary')} onClick={() => finish(true)}>{p.confirm || t('common.confirm')}</button>
      </div>
    </Modal>
  );
}

// ---------- buttons ----------
// [busy, run]: run(fn) shows the spinner on a BusyButton while fn runs
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = useCallback(async (fn) => {
    setBusy(true);
    try { return await fn(); } finally { if (alive.current) setBusy(false); }
  }, []);
  return [busy, run];
}

export function BusyButton({ busy, busyLabel, className = 'btn btn-primary', type = 'submit', disabled, children, ...rest }) {
  return (
    <button type={type} className={className + (busy ? ' is-busy' : '')} disabled={busy || disabled} {...rest}>
      {busy ? <><span className="spinner" aria-hidden="true" />{busyLabel || t('common.wait')}</> : children}
    </button>
  );
}

// ---------- form errors ----------
// show(err, formElement): a validation error that names a field of the form is shown under that
// field (and the field is focused); anything else becomes a toast.
export function useFormErrors() {
  const [errors, setErrors] = useState({});
  const show = useCallback((err, form) => {
    if (form && err instanceof AppError && err.code === 'validation' && err.extra.field) {
      const f = err.extra.field;
      const el = form.querySelector(`[name="${f}"]`) || form.querySelector(`[data-field="${f}"]`);
      if (el) {
        setErrors({ [f]: errorText(err) });
        if (el.focus) el.focus();
        return;
      }
    }
    setErrors({});
    toast(errorText(err), 'error');
  }, []);
  const clear = useCallback((name) => setErrors((e) => {
    if (name === undefined) return Object.keys(e).length ? {} : e;
    if (!(name in e)) return e;
    const c = { ...e }; delete c[name]; return c;
  }), []);
  return { errors, show, clear };
}

// <Field name="phone" errors={errors} label="…" htmlFor="…">input</Field>
export function Field({ name, errors = {}, label, htmlFor, hint, required, className = '', children }) {
  const err = name && errors[name];
  return (
    <div className={'field' + (className ? ' ' + className : '') + (err ? ' has-error' : '')} data-field={name}>
      {label != null ? (
        htmlFor
          ? <label className="label" htmlFor={htmlFor}>{label}{required ? <> <span className="req" aria-hidden="true">*</span></> : null}</label>
          : <span className="label">{label}</span>
      ) : null}
      {children}
      {hint ? <small className="hint">{hint}</small> : null}
      {err ? <div className="field-error">{err}</div> : null}
    </div>
  );
}

// ---------- password field with show / hide ----------
export function PasswordInput(props) {
  const [shown, setShown] = useState(false);
  const ref = useRef(null);
  const label = t(shown ? 'auth.hidePassword' : 'auth.showPassword');
  return (
    <span className="pw-wrap">
      <input {...props} ref={ref} type={shown ? 'text' : 'password'} />
      <button type="button" className="pw-toggle" aria-label={label} title={label} aria-pressed={shown}
        onClick={() => { setShown(!shown); if (ref.current) ref.current.focus(); }}
        dangerouslySetInnerHTML={{ __html: icons[shown ? 'eyeOff' : 'eye'] }} />
    </span>
  );
}

// ---------- custom dropdown ----------
// Native <select> popups can't be styled (white list on most devices), so this is a styled button +
// listbox with keyboard support. options: [{ value, label }]
export function Dropdown({ icon, label, value, options, onChange }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef(null);
  const btn = useRef(null);
  const list = useRef(null);
  const id = useId().replace(/:/g, '');
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const cur = options[index];

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); if (btn.current) btn.current.focus(); } };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('click', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  useEffect(() => {
    if (open && list.current && list.current.children[active]) list.current.children[active].scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => { setActive(index); setOpen(true); };
  const choose = (i) => {
    setOpen(false);
    if (btn.current) btn.current.focus();
    if (options[i].value !== value) onChange(options[i].value);
  };
  const onKeyDown = (e) => {
    const n = options.length;
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      if (!open) return show();
      if (e.key === 'ArrowDown') setActive((a) => Math.min(n - 1, a + 1));
      if (e.key === 'ArrowUp') setActive((a) => Math.max(0, a - 1));
      if (e.key === 'Home') setActive(0);
      if (e.key === 'End') setActive(n - 1);
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Tab') setOpen(false);
  };

  return (
    <div className={'search-field dd' + (open ? ' dd-open' : '') + (value ? ' dd-filled' : '')} ref={root}>
      {icon ? <Icon name={icon} /> : null}
      <button type="button" className="dd-btn" ref={btn} aria-haspopup="listbox" aria-expanded={open} aria-controls={id}
        aria-label={label} aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : show())} onKeyDown={onKeyDown}>
        <span className="dd-value">{cur ? cur.label : ''}</span>
        <Icon name="caret" className="dd-caret" />
      </button>
      <ul className="dd-list" id={id} role="listbox" hidden={!open} ref={list} onMouseDown={(e) => e.preventDefault()}>
        {options.map((o, i) => (
          <li key={o.value} role="option" id={`${id}-${i}`} aria-selected={o.value === value}
            className={'dd-opt' + (i === active ? ' dd-active' : '')}
            onClick={() => choose(i)} onMouseMove={() => { if (i !== active) setActive(i); }}>
            <span>{o.label}</span>
            {o.value === value ? <Icon name="check" className="dd-check" /> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
