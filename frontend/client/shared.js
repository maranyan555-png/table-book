// Code shared with the server: translations (js/i18n.js + js/locales), helpers (js/util.js) and the
// REST route table (js/routes.js). They are plain scripts that fill window.TB; the server runs the same
// files, so texts and routes can never differ between the two. Import order matters.
import '../../backend/js/i18n.js';
import '../../backend/js/locales/hy.js';
import '../../backend/js/util.js';
import '../../backend/js/routes.js';

export const TB = window.TB;
export const i18n = TB.i18n;
export const t = (key, params) => TB.t(key, params);
export const fmt = TB.fmt;
export const U = TB.util;
export const ROUTES = TB.routes.ROUTES;

// Link to a venue page: its simple number (/r/3) when it has one
export const venueRef = (r) => (r && r.number ? String(r.number) : r ? r.id : '');
