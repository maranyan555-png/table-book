'use strict';
// Seeders: data created by the app itself.
//  - TB.seed(state):      first run only — the catalogue (empty by default; the admin adds venues).
//  - TB.seedAdmin(state): every start — the administrator account from js/config.js.
(function (TB) {
  // { name, city, cuisine: [..], address, description, image, avgCheck, phone, open, close, tables: [[seats, zone], ..] }
  // To ship demo venues, add entries here.
  const RESTAURANTS = [];

  TB.seed = function seed(state) {
    const now = new Date().toISOString();
    RESTAURANTS.forEach((r, i) => {
      const id = 'r_seed' + (i + 1);
      const { tables, ...rest } = r;
      state.restaurants.push({ id, ...rest, slotMinutes: 30, durationMin: 120, active: true, createdAt: now });
      tables.forEach(([seats, zone], j) => {
        state.tables.push({ id: `t_seed${i + 1}_${j + 1}`, restaurantId: id, label: String(j + 1), seats, zone, active: true });
      });
    });
  };

  // Ends this browser's session if it belongs to `userId` (same key as the session in js/api.js)
  function signOutIf(userId) {
    // "Remember me" sessions live in localStorage, browser-only ones in sessionStorage
    for (const store of [localStorage, sessionStorage]) {
      try {
        const s = JSON.parse(store.getItem('tablebook.session') || 'null');
        if (s && s.userId === userId) store.removeItem('tablebook.session');
      } catch { /* storage unavailable */ }
    }
  }

  // Creates the admin account if it's missing and keeps it matching js/config.js (login + password hash),
  // so `npm run set-admin` takes effect on the next page load. Only this account is an admin.
  // Returns true when it changed something (the caller saves).
  TB.seedAdmin = function seedAdmin(state) {
    const cfg = TB.config && TB.config.admin;
    if (!cfg) return false;
    let changed = false;
    let admin = state.users.find((u) => u.email === cfg.login);
    if (!admin) {
      admin = { id: TB.util.randomId('u'), name: 'Ադմին', email: cfg.login, phone: '', createdAt: new Date().toISOString() };
      state.users.push(admin);
      changed = true;
    }
    const want = { hash: cfg.hash, salt: cfg.salt, role: 'admin', adminKey: cfg.hash, blocked: false };
    // Password changed in config: whoever is signed in as the admin in this browser must log in again
    if (admin.hash && admin.hash !== cfg.hash) signOutIf(admin.id);
    if (Object.keys(want).some((k) => admin[k] !== want[k])) { Object.assign(admin, want); changed = true; }
    state.users.forEach((u) => {
      if (u !== admin && (u.role === 'admin' || u.adminKey)) { u.role = 'user'; delete u.adminKey; changed = true; }
    });
    return changed;
  };
})(window.TB);
