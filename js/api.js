'use strict';
// Application API — all business rules live here. Every function is async and returns plain data,
// so it can later be swapped for HTTP calls to a server with the same shape.
(function (TB) {
  const { AppError, db } = TB;
  const U = TB.util;
  const SESSION_KEY = 'tablebook.session';
  const SESSION_DAYS = 14;
  const MAX_DAYS_AHEAD = 60;
  const LEAD_MINUTES = 15; // can't book a slot starting sooner than this
  const LATE_CANCEL_HOURS = 2; // a customer cancelling closer than this to the booking time pays the venue's penalty
  const PENALTY_STATUSES = ['unpaid', 'paid', 'waived'];
  const PBKDF2_ITER = 150000;

  const CUISINES = ['armenian', 'european', 'italian', 'georgian', 'asian', 'cafe', 'grill', 'fish', 'vegan', 'bakery'];
  const CITIES = ['yerevan', 'gyumri', 'vanadzor', 'dilijan', 'sevan', 'jermuk', 'tsaghkadzor'];
  const ZONES = ['hall', 'window', 'terrace', 'vip'];
  const STATUSES = ['confirmed', 'cancelled', 'completed', 'no_show'];
  const ORDER_STATUSES = ['new', 'preparing', 'on_the_way', 'delivered', 'cancelled'];
  const PAYMENTS = ['cash', 'card']; // paid to the courier on delivery
  const MAX_QTY = 20;

  const clone = (o) => JSON.parse(JSON.stringify(o));
  const fail = (code, extra) => { throw new AppError(code, extra); };
  const str = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);

  // ---------- password hashing (PBKDF2-SHA256, WebCrypto) ----------
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  async function hashPassword(password, saltB64) {
    if (!crypto.subtle) fail('crypto_unavailable');
    const salt = saltB64 ? Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0)) : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITER }, key, 256);
    return { hash: b64(bits), salt: b64(salt) };
  }
  function safeEqual(a, b) {
    if (a.length !== b.length) return false;
    let r = 0;
    for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
  }

  // ---------- session ----------
  function readSession() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (s && s.exp > Date.now()) return s;
    } catch { /* ignore */ }
    return null;
  }
  function currentUserRaw(state) {
    const s = readSession();
    if (!s) return null;
    const u = (state || db.get()).users.find((x) => x.id === s.userId);
    return u && !u.blocked ? u : null;
  }
  // The only administrator is the account seeded from js/config.js (js/seed.js). Its record carries the
  // config hash, so changing the password in config revokes it until the seeder updates it on next load.
  const adminCfg = () => (TB.config && TB.config.admin) || null;
  const isAdmin = (u) => !!(u && adminCfg() && u.email === adminCfg().login && u.adminKey === adminCfg().hash);
  const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, phone: u.phone, role: isAdmin(u) ? 'admin' : 'user', createdAt: u.createdAt };
  function requireUser(state) { const u = currentUserRaw(state); if (!u) fail('unauthorized'); return u; }
  function requireAdmin(state) { const u = requireUser(state); if (!isAdmin(u)) fail('forbidden'); return u; }
  function startSession(userId) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId, exp: Date.now() + SESSION_DAYS * 864e5 }));
  }

  // ---------- auth ----------
  // Registration is two steps: register() checks the details and issues a 6-digit code,
  // confirmRegistration(code) creates the account. Until a mail/SMS service is connected, the code is
  // returned to the page in test mode (TB.config.testCodes) instead of being sent.
  const PENDING_KEY = 'tablebook.pendingRegistration';
  const CODE_MINUTES = 10;
  const CODE_ATTEMPTS = 5;
  const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  function readPending() {
    try { return JSON.parse(sessionStorage.getItem(PENDING_KEY) || 'null'); } catch { return null; }
  }
  function writePending(p) {
    try { if (p) sessionStorage.setItem(PENDING_KEY, JSON.stringify(p)); else sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
  }
  function issueCode(p) {
    Object.assign(p, { code: newCode(), exp: Date.now() + CODE_MINUTES * 6e4, attempts: 0 });
    writePending(p);
    return { email: p.email, testCode: TB.config && TB.config.testCodes ? p.code : null };
  }

  async function register(input) {
    const name = str(input.name, 80);
    const email = str(input.email, 120).toLowerCase();
    const phone = U.normalizePhone(input.phone);
    const password = String(input.password || '');
    if (name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
    if (!U.isEmail(email)) fail('validation', { field: 'email', msg: 'email_invalid' });
    if (!U.isPhone(phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });
    if (password.length < 8) fail('validation', { field: 'password', msg: 'password_short' });
    if (db.get().users.some((u) => u.email === email)) fail('validation', { field: 'email', msg: 'email_taken' });
    const { hash, salt } = await hashPassword(password);
    return issueCode({ name, email, phone, hash, salt });
  }

  async function resendCode() {
    const p = readPending();
    if (!p) fail('code_expired');
    return issueCode(p);
  }

  function cancelRegistration() { writePending(null); }

  async function confirmRegistration(code) {
    const p = readPending();
    if (!p || Date.now() > p.exp) fail('code_expired');
    if (p.attempts >= CODE_ATTEMPTS) fail('code_attempts');
    if (String(code || '').replace(/\D/g, '') !== p.code) {
      p.attempts++;
      writePending(p);
      fail(p.attempts >= CODE_ATTEMPTS ? 'code_attempts' : 'code_invalid');
    }
    const user = await db.transact((s) => {
      if (s.users.some((u) => u.email === p.email)) fail('validation', { field: 'email', msg: 'email_taken' });
      const u = {
        id: U.randomId('u'), name: p.name, email: p.email, phone: p.phone, hash: p.hash, salt: p.salt,
        role: 'user',
        createdAt: new Date().toISOString(),
      };
      s.users.push(u);
      return u;
    });
    writePending(null);
    startSession(user.id);
    return publicUser(user);
  }

  async function login(input) {
    const email = str(input.email, 120).toLowerCase();
    const password = String(input.password || '');
    const u = db.get().users.find((x) => x.email === email); // the admin account is seeded (js/seed.js)
    // Hash even when the user doesn't exist, so timing doesn't reveal registered emails
    const { hash } = await hashPassword(password, u ? u.salt : 'AAAAAAAAAAAAAAAAAAAAAA==');
    if (!u || !safeEqual(hash, u.hash)) fail('invalid_credentials');
    if (u.blocked) fail('blocked');
    startSession(u.id);
    return publicUser(u);
  }

  async function logout() { localStorage.removeItem(SESSION_KEY); }
  async function me() { return publicUser(currentUserRaw()); }

  async function updateProfile(input) {
    const name = str(input.name, 80);
    const phone = U.normalizePhone(input.phone);
    if (name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
    if (!U.isPhone(phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });
    return db.transact((s) => {
      const u = requireUser(s);
      u.name = name; u.phone = phone;
      return publicUser(u);
    });
  }

  // ---------- schedule helpers ----------
  function hours(r) {
    const open = U.toMin(r.open);
    let close = U.toMin(r.close);
    if (close <= open) close += 1440; // closes after midnight
    return { open, close };
  }

  // All start times for a date, ignoring table availability
  function slotTimes(r, date) {
    const { open, close } = hours(r);
    const step = r.slotMinutes || 30;
    const minStart = date === U.today() ? U.nowMin() + LEAD_MINUTES : -1;
    const out = [];
    for (let m = open; m + r.durationMin <= close && m < 1440; m += step) {
      if (m >= minStart) out.push(U.fromMin(m));
    }
    return out;
  }

  function checkDate(date) {
    if (!U.isDate(date)) fail('validation', { field: 'date', msg: 'date_invalid' });
    const today = U.today();
    if (date < today) fail('validation', { field: 'date', msg: 'date_past' });
    if (date > U.addDays(today, MAX_DAYS_AHEAD)) fail('validation', { field: 'date', msg: 'date_far' });
  }

  const overlaps = (aStart, aDur, bStart, bDur) => aStart < bStart + bDur && bStart < aStart + aDur;

  function tableBusy(state, tableId, date, time, dur, excludeId) {
    const start = U.toMin(time);
    return state.bookings.some((b) => b.tableId === tableId && b.date === date && b.status === 'confirmed'
      && b.id !== excludeId && overlaps(start, dur, U.toMin(b.time), b.durationMin));
  }

  function tableStatus(state, r, t, date, time, guests, excludeId) {
    if (!t.active) return 'inactive';
    if (t.seats < guests) return 'small';
    return tableBusy(state, t.id, date, time, r.durationMin, excludeId) ? 'busy' : 'free';
  }

  function getRestaurantOrFail(state, id, allowInactive) {
    const r = state.restaurants.find((x) => x.id === id);
    if (!r || (!r.active && !allowInactive)) fail('not_found');
    return r;
  }

  // ---------- catalogue ----------
  // Venues created before delivery existed have no setting: they deliver unless the admin turns it off
  const hasDelivery = (r) => r.delivery !== false;

  function restaurantCard(state, r) {
    const tables = state.tables.filter((t) => t.restaurantId === r.id && t.active);
    const menuCount = state.menu.filter((m) => m.restaurantId === r.id && m.available).length;
    const delivery = hasDelivery(r);
    return {
      ...clone(r), tableCount: tables.length, maxSeats: Math.max(0, ...tables.map((t) => t.seats)),
      delivery, menuCount, deliveryOpen: delivery,
    };
  }

  async function listRestaurants(f = {}) {
    const s = db.get();
    const q = str(f.q, 80).toLowerCase();
    return s.restaurants
      .filter((r) => r.active)
      .filter((r) => !f.city || r.city === f.city)
      .filter((r) => !f.cuisine || r.cuisine.includes(f.cuisine))
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.address.toLowerCase().includes(q)
        || r.description.toLowerCase().includes(q)
        || r.cuisine.some((c) => TB.t('cuisine.' + c).toLowerCase().includes(q))
        || TB.t('city.' + r.city).toLowerCase().includes(q))
      .map((r) => restaurantCard(s, r))
      .sort((a, b) => a.name.localeCompare(b.name, 'hy'));
  }

  async function getRestaurant(id) {
    const s = db.get();
    const r = getRestaurantOrFail(s, id);
    return restaurantCard(s, r);
  }

  // Search filters: every city and cuisine is always listed, even before any venue offers it
  async function filters() {
    return { cities: CITIES.slice(), cuisines: CUISINES.slice() };
  }

  // ---------- availability ----------
  // Time slots for a date with the number of tables that fit `guests` and are free
  async function slots(restaurantId, date, guests) {
    const s = db.get();
    const r = getRestaurantOrFail(s, restaurantId);
    checkDate(date);
    guests = Math.max(1, Number(guests) || 1);
    const tables = s.tables.filter((t) => t.restaurantId === r.id && t.active && t.seats >= guests);
    return slotTimes(r, date).map((time) => ({
      time,
      free: tables.filter((t) => !tableBusy(s, t.id, date, time, r.durationMin)).length,
    }));
  }

  // Every table of the restaurant with its status at date/time for `guests`
  async function tablesAt(restaurantId, date, time, guests) {
    const s = db.get();
    const r = getRestaurantOrFail(s, restaurantId);
    checkDate(date);
    if (!U.isTime(time)) fail('validation', { field: 'time', msg: 'time_invalid' });
    guests = Math.max(1, Number(guests) || 1);
    return s.tables
      .filter((t) => t.restaurantId === r.id && t.active)
      .map((t) => ({ ...clone(t), status: tableStatus(s, r, t, date, time, guests) }))
      .sort((a, b) => a.seats - b.seats || a.label.localeCompare(b.label, 'hy', { numeric: true }));
  }

  // ---------- bookings ----------
  // Penalty the customer would owe for cancelling this booking right now (0 = free cancellation)
  function lateCancelFee(r, b) {
    const startsAt = new Date(b.date + 'T' + b.time).getTime();
    const fee = r ? Math.max(0, Math.round(Number(r.cancelFee) || 0)) : 0;
    return fee && b.status === 'confirmed' && startsAt - Date.now() < LATE_CANCEL_HOURS * 3600000 ? fee : 0;
  }
  const unpaidPenalties = (s, userId) => s.penalties.filter((p) => p.userId === userId && p.status === 'unpaid');

  function bookingView(s, b) {
    const r = s.restaurants.find((x) => x.id === b.restaurantId);
    const t = s.tables.find((x) => x.id === b.tableId);
    const u = s.users.find((x) => x.id === b.userId);
    const p = s.penalties.find((x) => x.bookingId === b.id);
    const startsAt = new Date(b.date + 'T' + b.time).getTime();
    return {
      ...clone(b),
      restaurant: r ? { id: r.id, name: r.name, address: r.address, city: r.city, image: r.image, phone: r.phone } : null,
      table: t ? { id: t.id, label: t.label, seats: t.seats, zone: t.zone } : null,
      user: u ? { id: u.id, name: u.name, email: u.email } : null,
      upcoming: startsAt + b.durationMin * 60000 > Date.now(),
      canCancel: b.status === 'confirmed' && startsAt > Date.now(),
      cancelFeeNow: lateCancelFee(r, b),
      penalty: p ? { amount: p.amount, status: p.status } : null,
    };
  }

  // Creates a booking ONLY after re-checking, inside the lock, that the table is still free.
  async function createBooking(input) {
    const guests = Number(input.guests);
    const date = input.date;
    const time = input.time;
    const name = str(input.name, 80);
    const phone = U.normalizePhone(input.phone);
    const note = str(input.note, 300);
    if (!Number.isInteger(guests) || guests < 1 || guests > 30) fail('validation', { field: 'guests', msg: 'guests_invalid' });
    checkDate(date);
    if (!U.isTime(time)) fail('validation', { field: 'time', msg: 'time_invalid' });
    if (name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
    if (!U.isPhone(phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });

    return db.transact((s) => {
      const user = requireUser(s);
      if (unpaidPenalties(s, user.id).length) fail('unpaid_penalty');
      const r = getRestaurantOrFail(s, input.restaurantId);
      if (!slotTimes(r, date).includes(time)) fail('slot_unavailable');
      const t = s.tables.find((x) => x.id === input.tableId && x.restaurantId === r.id);
      if (!t) fail('validation', { field: 'table', msg: 'table_required' });
      const st = tableStatus(s, r, t, date, time, guests);
      if (st === 'small') fail('table_small');
      if (st !== 'free') fail('table_taken');
      // One person can't hold two overlapping tables in the same venue
      const dup = s.bookings.some((b) => b.userId === user.id && b.restaurantId === r.id && b.date === date
        && b.status === 'confirmed' && overlaps(U.toMin(time), r.durationMin, U.toMin(b.time), b.durationMin));
      if (dup) fail('duplicate_booking');

      let code;
      do { code = U.bookingCode(); } while (s.bookings.some((b) => b.code === code));
      const b = {
        id: U.randomId('b'), code, userId: user.id, restaurantId: r.id, tableId: t.id,
        date, time, durationMin: r.durationMin, guests, name, phone, note,
        status: 'confirmed', createdAt: new Date().toISOString(),
      };
      s.bookings.push(b);
      return bookingView(s, b);
    });
  }

  async function myBookings() {
    const s = db.get();
    const u = requireUser(s);
    return s.bookings.filter((b) => b.userId === u.id).map((b) => bookingView(s, b))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }

  async function getBooking(id) {
    const s = db.get();
    const u = requireUser(s);
    const b = s.bookings.find((x) => x.id === id);
    if (!b || (b.userId !== u.id && !isAdmin(u))) fail('not_found');
    return bookingView(s, b);
  }

  async function cancelBooking(id) {
    return db.transact((s) => {
      const u = requireUser(s);
      const b = s.bookings.find((x) => x.id === id);
      if (!b || (b.userId !== u.id && !isAdmin(u))) fail('not_found');
      if (b.status !== 'confirmed') fail('not_cancellable');
      if (!isAdmin(u) && new Date(b.date + 'T' + b.time).getTime() <= Date.now()) fail('not_cancellable');
      const byVenue = isAdmin(u) && b.userId !== u.id;
      // The customer cancelling late owes the venue's penalty; a cancellation by the venue is always free
      const r = s.restaurants.find((x) => x.id === b.restaurantId);
      const fee = byVenue ? 0 : lateCancelFee(r, b);
      b.status = 'cancelled';
      b.cancelledAt = new Date().toISOString();
      b.cancelledBy = byVenue ? 'admin' : 'user';
      if (fee) {
        s.penalties.push({
          id: U.randomId('p'), userId: b.userId, bookingId: b.id, restaurantId: b.restaurantId, restaurantName: r.name,
          bookingCode: b.code, amount: fee, reason: 'late_cancel', status: 'unpaid', createdAt: b.cancelledAt,
        });
      }
      return bookingView(s, b);
    });
  }

  // ---------- penalties ----------
  function penaltyView(s, p) {
    const u = s.users.find((x) => x.id === p.userId);
    return { ...clone(p), user: u ? { id: u.id, name: u.name, email: u.email, phone: u.phone } : null };
  }

  async function myPenalties() {
    const s = db.get();
    const u = requireUser(s);
    return s.penalties.filter((p) => p.userId === u.id).map((p) => penaltyView(s, p))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  // ---------- contact form ----------
  const MESSAGE_LIMIT = 3; // per e-mail address per hour, against flooding
  const messagesOf = (s) => s.messages || [];

  async function sendMessage(input) {
    const name = str(input.name, 80);
    const email = str(input.email, 120).toLowerCase();
    const phoneRaw = str(input.phone, 30);
    const phone = phoneRaw ? U.normalizePhone(phoneRaw) : '';
    const message = str(input.message, 2000);
    if (name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
    if (!U.isEmail(email)) fail('validation', { field: 'email', msg: 'email_invalid' });
    if (phoneRaw && !U.isPhone(phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });
    if (message.length < 10) fail('validation', { field: 'message', msg: 'message_short' });
    return db.transact((s) => {
      s.messages = messagesOf(s);
      const hourAgo = new Date(Date.now() - 3600000).toISOString();
      if (s.messages.filter((m) => m.email === email && m.createdAt > hourAgo).length >= MESSAGE_LIMIT) fail('too_many_messages');
      const u = currentUserRaw(s);
      s.messages.push({
        id: U.randomId('c'), ...(u ? { userId: u.id } : {}), name, email, phone, message,
        status: 'new', createdAt: new Date().toISOString(),
      });
      return true;
    });
  }

  // ---------- delivery ----------
  function orderView(s, o) {
    const r = s.restaurants.find((x) => x.id === o.restaurantId);
    return {
      ...clone(o),
      restaurant: r ? { id: r.id, name: r.name, image: r.image, phone: r.phone } : { id: o.restaurantId, name: o.restaurantName, image: '', phone: '' },
      canCancel: o.status === 'new',
    };
  }

  // Dishes a visitor can order from a restaurant (only if it delivers)
  async function menu(restaurantId) {
    const s = db.get();
    const r = getRestaurantOrFail(s, restaurantId);
    if (!hasDelivery(r)) return [];
    return s.menu.filter((m) => m.restaurantId === r.id && m.available).map(clone)
      .sort((a, b) => (a.category || '').localeCompare(b.category || '', 'hy') || a.name.localeCompare(b.name, 'hy'));
  }

  // Prices and availability are re-read from the menu inside the lock: the cart only carries ids and quantities
  async function createOrder(input) {
    const name = str(input.name, 80);
    const phone = U.normalizePhone(input.phone);
    const address = str(input.address, 200);
    const note = str(input.note, 300);
    const payment = input.payment;
    if (name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
    if (!U.isPhone(phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });
    if (address.length < 5) fail('validation', { field: 'address', msg: 'address_short' });
    if (!PAYMENTS.includes(payment)) fail('validation', { field: 'payment', msg: 'required' });
    const wanted = (Array.isArray(input.items) ? input.items : [])
      .map((x) => ({ id: String(x.id), qty: Math.floor(Number(x.qty)) }))
      .filter((x) => x.qty > 0);
    if (!wanted.length) fail('cart_empty');
    if (wanted.some((x) => x.qty > MAX_QTY)) fail('qty_invalid');

    return db.transact((s) => {
      const user = requireUser(s);
      const r = getRestaurantOrFail(s, input.restaurantId);
      if (!hasDelivery(r)) fail('no_delivery');
      const items = wanted.map((x) => {
        const m = s.menu.find((d) => d.id === x.id && d.restaurantId === r.id);
        if (!m || !m.available) fail('item_unavailable', { name: m ? m.name : '' });
        return { menuId: m.id, name: m.name, price: m.price, qty: x.qty };
      });
      let code;
      do { code = 'DL-' + U.bookingCode().slice(3); } while (s.orders.some((o) => o.code === code));
      const o = {
        id: U.randomId('o'), code, userId: user.id, restaurantId: r.id, restaurantName: r.name,
        items, total: items.reduce((n, x) => n + x.price * x.qty, 0), deliveryFee: 0,
        name, phone, address, note, payment, status: 'new', createdAt: new Date().toISOString(),
      };
      s.orders.push(o);
      return orderView(s, o);
    });
  }

  async function myOrders() {
    const s = db.get();
    const u = requireUser(s);
    return s.orders.filter((o) => o.userId === u.id).map((o) => orderView(s, o))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function getOrder(id) {
    const s = db.get();
    const u = requireUser(s);
    const o = s.orders.find((x) => x.id === id);
    if (!o || (o.userId !== u.id && !isAdmin(u))) fail('not_found');
    return orderView(s, o);
  }

  // A customer can cancel only until the restaurant starts preparing the order
  async function cancelOrder(id) {
    return db.transact((s) => {
      const u = requireUser(s);
      const o = s.orders.find((x) => x.id === id);
      if (!o || (o.userId !== u.id && !isAdmin(u))) fail('not_found');
      if (o.status !== 'new') fail('order_not_cancellable');
      o.status = 'cancelled';
      o.cancelledAt = new Date().toISOString();
      return orderView(s, o);
    });
  }

  // ---------- admin ----------
  const admin = {
    async stats() {
      const s = db.get();
      requireAdmin(s);
      const today = U.today();
      const live = s.bookings.filter((b) => b.status === 'confirmed');
      const todays = live.filter((b) => b.date === today);
      const upcoming = live.filter((b) => new Date(b.date + 'T' + b.time).getTime() > Date.now());
      return {
        restaurants: s.restaurants.filter((r) => r.active).length,
        tables: s.tables.filter((t) => t.active).length,
        users: s.users.length,
        todayBookings: todays.length,
        todayGuests: todays.reduce((n, b) => n + b.guests, 0),
        upcoming: upcoming.length,
        cancelled: s.bookings.filter((b) => b.status === 'cancelled').length,
        newOrders: s.orders.filter((o) => o.status === 'new').length,
        newMessages: messagesOf(s).filter((m) => m.status === 'new').length,
        unpaidPenalties: s.penalties.filter((p) => p.status === 'unpaid').reduce((n, p) => n + p.amount, 0),
        next: upcoming.map((b) => bookingView(s, b)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 6),
      };
    },

    // ----- contact form messages -----
    async messages() {
      const s = db.get();
      requireAdmin(s);
      return messagesOf(s).map(clone).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async setMessageStatus(id, status) {
      if (!['new', 'read'].includes(status)) fail('validation', { field: 'status', msg: 'required' });
      return db.transact((s) => {
        requireAdmin(s);
        const m = messagesOf(s).find((x) => x.id === id);
        if (!m) fail('not_found');
        m.status = status;
        return clone(m);
      });
    },

    async deleteMessage(id) {
      return db.transact((s) => {
        requireAdmin(s);
        if (!messagesOf(s).some((m) => m.id === id)) fail('not_found');
        s.messages = messagesOf(s).filter((m) => m.id !== id);
        return true;
      });
    },

    async restaurants() {
      const s = db.get();
      requireAdmin(s);
      return s.restaurants.map((r) => restaurantCard(s, r)).sort((a, b) => a.name.localeCompare(b.name, 'hy'));
    },

    async getRestaurant(id) {
      const s = db.get();
      requireAdmin(s);
      return restaurantCard(s, getRestaurantOrFail(s, id, true));
    },

    async saveRestaurant(input) {
      const data = {
        name: str(input.name, 80),
        city: input.city,
        cuisine: (Array.isArray(input.cuisine) ? input.cuisine : [input.cuisine]).filter((c) => CUISINES.includes(c)),
        address: str(input.address, 160),
        description: str(input.description, 1000),
        image: str(input.image, 2_000_000),
        avgCheck: Math.round(Number(input.avgCheck) || 0),
        phone: U.normalizePhone(input.phone),
        open: input.open,
        close: input.close,
        slotMinutes: Number(input.slotMinutes),
        durationMin: Number(input.durationMin),
        active: !!input.active,
        delivery: !!input.delivery,
        cancelFee: Math.round(Number(input.cancelFee) || 0),
      };
      if (data.name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
      if (!CITIES.includes(data.city)) fail('validation', { field: 'city', msg: 'required' });
      if (!data.cuisine.length) fail('validation', { field: 'cuisine', msg: 'required' });
      if (data.address.length < 3) fail('validation', { field: 'address', msg: 'required' });
      if (!U.isPhone(data.phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });
      if (!U.isTime(data.open)) fail('validation', { field: 'open', msg: 'time_invalid' });
      if (!U.isTime(data.close)) fail('validation', { field: 'close', msg: 'time_invalid' });
      if (![15, 30, 60].includes(data.slotMinutes)) fail('validation', { field: 'slotMinutes', msg: 'required' });
      if (!(data.durationMin >= 30 && data.durationMin <= 360)) fail('validation', { field: 'durationMin', msg: 'duration_invalid' });
      if (data.avgCheck < 0) fail('validation', { field: 'avgCheck', msg: 'required' });
      if (!(data.cancelFee >= 0 && data.cancelFee <= 1_000_000)) fail('validation', { field: 'cancelFee', msg: 'price_invalid' });
      if (data.image && !/^(https:\/\/|data:image\/)/.test(data.image)) fail('validation', { field: 'image', msg: 'image_invalid' });
      const { open, close } = hours(data);
      if (close - open < data.durationMin) fail('validation', { field: 'close', msg: 'hours_short' });

      return db.transact((s) => {
        requireAdmin(s);
        let r;
        if (input.id) {
          r = getRestaurantOrFail(s, input.id, true);
          Object.assign(r, data); // existing bookings keep their own duration snapshot
        } else {
          r = { id: U.randomId('r'), ...data, createdAt: new Date().toISOString() };
          s.restaurants.push(r);
        }
        return restaurantCard(s, r);
      });
    },

    async deleteRestaurant(id) {
      return db.transact((s) => {
        requireAdmin(s);
        getRestaurantOrFail(s, id, true);
        const future = s.bookings.some((b) => b.restaurantId === id && b.status === 'confirmed'
          && new Date(b.date + 'T' + b.time).getTime() > Date.now());
        if (future) fail('has_future_bookings');
        s.restaurants = s.restaurants.filter((r) => r.id !== id);
        s.tables = s.tables.filter((t) => t.restaurantId !== id);
        s.bookings = s.bookings.filter((b) => b.restaurantId !== id);
        s.menu = s.menu.filter((m) => m.restaurantId !== id); // past orders keep the restaurant name snapshot
        return true;
      });
    },

    async tables(restaurantId) {
      const s = db.get();
      requireAdmin(s);
      return s.tables.filter((t) => t.restaurantId === restaurantId).map((t) => {
        const future = s.bookings.filter((b) => b.tableId === t.id && b.status === 'confirmed'
          && new Date(b.date + 'T' + b.time).getTime() > Date.now()).length;
        return { ...clone(t), futureBookings: future };
      }).sort((a, b) => a.label.localeCompare(b.label, 'hy', { numeric: true }));
    },

    async saveTable(input) {
      const data = {
        label: str(input.label, 20),
        seats: Number(input.seats),
        zone: input.zone,
        active: !!input.active,
      };
      if (!data.label) fail('validation', { field: 'label', msg: 'required' });
      if (!Number.isInteger(data.seats) || data.seats < 1 || data.seats > 30) fail('validation', { field: 'seats', msg: 'seats_invalid' });
      if (!ZONES.includes(data.zone)) fail('validation', { field: 'zone', msg: 'required' });
      return db.transact((s) => {
        requireAdmin(s);
        const restaurantId = input.id ? (s.tables.find((t) => t.id === input.id) || {}).restaurantId : input.restaurantId;
        getRestaurantOrFail(s, restaurantId, true);
        if (s.tables.some((t) => t.restaurantId === restaurantId && t.id !== input.id && t.label.toLowerCase() === data.label.toLowerCase())) {
          fail('validation', { field: 'label', msg: 'label_taken' });
        }
        let t;
        if (input.id) {
          t = s.tables.find((x) => x.id === input.id);
          // Shrinking a table must not break bookings that are already confirmed on it
          const conflict = s.bookings.some((b) => b.tableId === t.id && b.status === 'confirmed'
            && new Date(b.date + 'T' + b.time).getTime() > Date.now() && (b.guests > data.seats || !data.active));
          if (conflict) fail('table_has_bookings');
          Object.assign(t, data);
        } else {
          t = { id: U.randomId('t'), restaurantId, ...data };
          s.tables.push(t);
        }
        return clone(t);
      });
    },

    async deleteTable(id) {
      return db.transact((s) => {
        requireAdmin(s);
        const future = s.bookings.some((b) => b.tableId === id && b.status === 'confirmed'
          && new Date(b.date + 'T' + b.time).getTime() > Date.now());
        if (future) fail('table_has_bookings');
        s.tables = s.tables.filter((t) => t.id !== id);
        return true;
      });
    },

    async bookings(f = {}) {
      const s = db.get();
      requireAdmin(s);
      const q = str(f.q, 80).toLowerCase();
      return s.bookings
        .filter((b) => !f.restaurantId || b.restaurantId === f.restaurantId)
        .filter((b) => !f.date || b.date === f.date)
        .filter((b) => !f.status || b.status === f.status)
        .map((b) => bookingView(s, b))
        .filter((b) => !q || b.code.toLowerCase().includes(q) || b.name.toLowerCase().includes(q) || b.phone.includes(q.replace(/\s/g, '')))
        .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    },

    async setBookingStatus(id, status) {
      if (!STATUSES.includes(status)) fail('validation', { field: 'status', msg: 'required' });
      return db.transact((s) => {
        requireAdmin(s);
        const b = s.bookings.find((x) => x.id === id);
        if (!b) fail('not_found');
        // Re-confirming a cancelled booking is allowed only if the table is still free
        if (status === 'confirmed' && b.status !== 'confirmed' && tableBusy(s, b.tableId, b.date, b.time, b.durationMin, b.id)) fail('table_taken');
        b.status = status;
        if (status === 'cancelled') { b.cancelledAt = new Date().toISOString(); b.cancelledBy = 'admin'; }
        return bookingView(s, b);
      });
    },

    // Search matches name, email or phone (phone with or without spaces, +374 or 0XX)
    async users(f = {}) {
      const s = db.get();
      requireAdmin(s);
      const q = str(f.q, 80).toLowerCase();
      const qDigits = q.replace(/\D/g, '');
      const qPhone = /^0\d+$/.test(qDigits) ? '374' + qDigits.slice(1) : qDigits;
      return s.users.filter((u) => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
        || (qPhone.length >= 3 && (u.phone || '').replace(/\D/g, '').includes(qPhone))).map((u) => ({
        ...publicUser(u), blocked: !!u.blocked,
        bookings: s.bookings.filter((b) => b.userId === u.id).length,
      })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },

    async setUserBlocked(id, blocked) {
      return db.transact((s) => {
        const me_ = requireAdmin(s);
        if (id === me_.id) fail('self_change');
        const u = s.users.find((x) => x.id === id);
        if (!u) fail('not_found');
        u.blocked = !!blocked;
        return publicUser(u);
      });
    },

    // Removes the account with all its bookings and orders; the administrator can't delete themselves
    async deleteUser(id) {
      return db.transact((s) => {
        const me_ = requireAdmin(s);
        if (id === me_.id) fail('self_change');
        if (!s.users.some((x) => x.id === id)) fail('not_found');
        s.users = s.users.filter((x) => x.id !== id);
        s.bookings = s.bookings.filter((b) => b.userId !== id);
        s.orders = s.orders.filter((o) => o.userId !== id);
        s.penalties = s.penalties.filter((p) => p.userId !== id);
        return true;
      });
    },

    // ----- penalties -----
    async penalties(f = {}) {
      const s = db.get();
      requireAdmin(s);
      return s.penalties
        .filter((p) => !f.status || p.status === f.status)
        .map((p) => penaltyView(s, p))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    // paid = the customer paid the venue; waived = the venue forgave it. Either one unblocks booking.
    async setPenaltyStatus(id, status) {
      if (!PENALTY_STATUSES.includes(status)) fail('validation', { field: 'status', msg: 'required' });
      return db.transact((s) => {
        requireAdmin(s);
        const p = s.penalties.find((x) => x.id === id);
        if (!p) fail('not_found');
        p.status = status;
        p.settledAt = status === 'unpaid' ? null : new Date().toISOString();
        return penaltyView(s, p);
      });
    },

    // ----- delivery: menu -----
    async menu(restaurantId) {
      const s = db.get();
      requireAdmin(s);
      return s.menu.filter((m) => m.restaurantId === restaurantId).map(clone)
        .sort((a, b) => (a.category || '').localeCompare(b.category || '', 'hy') || a.name.localeCompare(b.name, 'hy'));
    },

    async saveMenuItem(input) {
      const data = {
        name: str(input.name, 80),
        category: str(input.category, 40),
        description: str(input.description, 300),
        price: Math.round(Number(input.price)),
        available: !!input.available,
      };
      if (data.name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
      if (!(data.price > 0 && data.price <= 1_000_000)) fail('validation', { field: 'price', msg: 'price_invalid' });
      return db.transact((s) => {
        requireAdmin(s);
        let m;
        if (input.id) {
          m = s.menu.find((x) => x.id === input.id);
          if (!m) fail('not_found');
          Object.assign(m, data); // placed orders keep their own name/price snapshot
        } else {
          getRestaurantOrFail(s, input.restaurantId, true);
          m = { id: U.randomId('m'), restaurantId: input.restaurantId, ...data };
          s.menu.push(m);
        }
        return clone(m);
      });
    },

    async deleteMenuItem(id) {
      return db.transact((s) => {
        requireAdmin(s);
        if (!s.menu.some((m) => m.id === id)) fail('not_found');
        s.menu = s.menu.filter((m) => m.id !== id);
        return true;
      });
    },

    // ----- delivery: orders -----
    async orders(f = {}) {
      const s = db.get();
      requireAdmin(s);
      const q = str(f.q, 80).toLowerCase();
      return s.orders
        .filter((o) => !f.restaurantId || o.restaurantId === f.restaurantId)
        .filter((o) => !f.status || o.status === f.status)
        .filter((o) => !q || o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q)
          || o.phone.includes(q.replace(/\s/g, '')) || o.address.toLowerCase().includes(q))
        .map((o) => orderView(s, o))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async setOrderStatus(id, status) {
      if (!ORDER_STATUSES.includes(status)) fail('validation', { field: 'status', msg: 'required' });
      return db.transact((s) => {
        requireAdmin(s);
        const o = s.orders.find((x) => x.id === id);
        if (!o) fail('not_found');
        o.status = status;
        if (status === 'cancelled') o.cancelledAt = new Date().toISOString();
        return orderView(s, o);
      });
    },
  };

  TB.api = {
    CUISINES, CITIES, ZONES, STATUSES, ORDER_STATUSES, PAYMENTS, PENALTY_STATUSES, MAX_QTY, MAX_DAYS_AHEAD, LATE_CANCEL_HOURS,
    register, resendCode, cancelRegistration, confirmRegistration, login, logout, me, updateProfile,
    listRestaurants, getRestaurant, filters,
    slots, tablesAt,
    createBooking, myBookings, getBooking, cancelBooking, myPenalties,
    menu, createOrder, myOrders, getOrder, cancelOrder,
    sendMessage,
    admin,
  };
})(window.TB);
