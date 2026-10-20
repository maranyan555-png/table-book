'use strict';
(function (TB) {
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

  const pad = (n) => String(n).padStart(2, '0');
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const fromMin = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const dateStr = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const today = () => dateStr(new Date());
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number); return dateStr(new Date(y, m - 1, d + n)); };
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dateStr(new Date(s + 'T00:00')) === s;
  const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

  function randomId(prefix) {
    const a = crypto.getRandomValues(new Uint32Array(2));
    return prefix + '_' + Date.now().toString(36) + a[0].toString(36) + a[1].toString(36).slice(0, 4);
  }
  // Human-friendly booking code without ambiguous characters (0/O, 1/I)
  function bookingCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const a = crypto.getRandomValues(new Uint8Array(6));
    return 'TB-' + Array.from(a, (b) => abc[b % abc.length]).join('');
  }

  // Normalise Armenian phone numbers to +374XXXXXXXX
  function normalizePhone(s) {
    let d = String(s || '').replace(/[^\d+]/g, '');
    if (d.startsWith('00')) d = '+' + d.slice(2);
    if (/^0\d{8}$/.test(d)) d = '+374' + d.slice(1);
    if (/^374\d{8}$/.test(d)) d = '+' + d;
    if (/^\d{8}$/.test(d)) d = '+374' + d;
    return d;
  }
  const isPhone = (s) => /^\+374\d{8}$/.test(normalizePhone(s));
  const formatPhone = (s) => {
    const p = normalizePhone(s);
    return /^\+374\d{8}$/.test(p) ? `+374 ${p.slice(4, 6)} ${p.slice(6, 9)} ${p.slice(9)}` : s;
  };
  const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());

  const debounce = (fn, ms) => { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  // Read a form into a plain object (checkbox → boolean)
  function formData(form) {
    const out = {};
    for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') out[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
      else if (el.multiple) out[el.name] = Array.from(el.selectedOptions, (o) => o.value);
      else out[el.name] = el.value;
    }
    return out;
  }

  // Resize an uploaded image to keep local storage small
  function imageFileToDataUrl(file, max = 1000) {
    return new Promise((resolve, reject) => {
      if (!file || !/^image\//.test(file.type)) return reject(new Error('not_image'));
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not_image')); };
      img.src = url;
    });
  }

  // Deterministic gradient cover used when a restaurant has no photo or it fails to load
  function coverDataUrl(name) {
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.codePointAt(0)) % 360;
    const initial = esc(Array.from(String(name).trim())[0] || '•');
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 500'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${h},45%,38%)'/><stop offset='1' stop-color='hsl(${(h + 40) % 360},55%,22%)'/></linearGradient></defs><rect width='800' height='500' fill='url(#g)'/><g fill='none' stroke='rgba(255,255,255,.08)' stroke-width='2'><circle cx='640' cy='90' r='160'/><circle cx='640' cy='90' r='230'/><circle cx='120' cy='460' r='140'/></g><text x='400' y='300' font-family='sans-serif' font-size='170' font-weight='700' text-anchor='middle' fill='rgba(255,255,255,.85)'>${initial}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  TB.util = {
    esc, pad, toMin, fromMin, dateStr, today, addDays, nowMin, isDate, isTime,
    randomId, bookingCode, normalizePhone, isPhone, formatPhone, isEmail, debounce,
    $, $$, formData, imageFileToDataUrl, coverDataUrl,
  };
  TB.esc = esc;
})(window.TB);
