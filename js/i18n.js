'use strict';
// Localization core. Each locale file calls TB.i18n.register(code, meta, messages).
// To add a language: copy js/locales/hy.js, translate it, and add a <script> tag in index.html.
window.TB = window.TB || {};

(function (TB) {
  const LANG_KEY = 'tablebook.lang';
  const locales = {};
  let current = null;

  function register(code, meta, messages) {
    locales[code] = { code, meta, messages };
    if (!current) current = code;
  }

  function lookup(dict, key) {
    return key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), dict);
  }

  // t('booking.guests', { n: 3 }) → replaces {n}
  function t(key, params) {
    const loc = locales[current];
    let s = loc && lookup(loc.messages, key);
    if (s === undefined) {
      const fallback = Object.values(locales)[0];
      s = fallback && lookup(fallback.messages, key);
    }
    if (s === undefined) {
      console.warn('[i18n] missing key:', key);
      return key;
    }
    if (typeof s === 'function') return s(params || {});
    if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? params[k] : m));
    return s;
  }

  function setLang(code) {
    if (!locales[code]) return;
    current = code;
    try { localStorage.setItem(LANG_KEY, code); } catch { /* storage unavailable */ }
    document.documentElement.lang = code;
  }

  function init() {
    let saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch { /* ignore */ }
    setLang(saved && locales[saved] ? saved : current);
  }

  const meta = () => locales[current].meta;

  // Formatting helpers bound to the current locale.
  // Many browsers ship without Armenian date data in Intl, so a locale may provide its own
  // month/weekday names and formatDate(); otherwise Intl is used.
  const toDate = (dateStr) => { const [y, m, d] = dateStr.split('-').map(Number); return new Date(y, m - 1, d); };
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = {
    number(n) {
      const m = meta();
      return m.groupSeparator !== undefined
        ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, m.groupSeparator)
        : new Intl.NumberFormat(m.intl, { maximumFractionDigits: 0 }).format(n);
    },
    money(n) { return fmt.number(n) + ' ' + meta().currencySymbol; },
    // dateStr = 'YYYY-MM-DD' (local date); opts like Intl: { weekday, day, month, year }
    date(dateStr, opts) {
      const o = opts || { day: 'numeric', month: 'long', year: 'numeric' };
      const m = meta();
      return m.formatDate ? m.formatDate(toDate(dateStr), o) : new Intl.DateTimeFormat(m.intl, o).format(toDate(dateStr));
    },
    weekday(dateStr) { return fmt.date(dateStr, { weekday: 'short' }); },
    dateTime(iso) {
      const d = new Date(iso);
      const ds = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
      return fmt.date(ds, { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    },
  };

  // Fill static markup: <span data-i18n="key">
  function apply(root) {
    (root || document).querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  }

  TB.i18n = { register, t, setLang, init, apply, fmt, get current() { return current; }, get locales() { return locales; } };
  TB.t = t;
  TB.fmt = fmt;
})(window.TB);
