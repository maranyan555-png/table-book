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
  const PBKDF2_ITER = 150000;

  const CUISINES = ['armenian', 'european', 'italian', 'georgian', 'asian', 'cafe', 'grill', 'fish', 'vegan', 'bakery'];
  const CITIES = ['yerevan', 'gyumri', 'vanadzor', 'dilijan', 'sevan', 'jermuk', 'tsaghkadzor'];
  const ZONES = ['hall', 'window', 'terrace', 'vip'];
  const STATUSES = ['confirmed', 'cancelled', 'completed', 'no_show'];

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
  const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, createdAt: u.createdAt };
  function requireUser(state) { const u = currentUserRaw(state); if (!u) fail('unauthorized'); return u; }
  function requireAdmin(state) { const u = requireUser(state); if (u.role !== 'admin') fail('forbidden'); return u; }
  function startSession(userId) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ userId, exp: Date.now() + SESSION_DAYS * 864e5 }));
  }

  // ---------- auth ----------
  async function register(input) {
    const name = str(input.name, 80);
    const email = str(input.email, 120).toLowerCase();
    const phone = U.normalizePhone(input.phone);
    const password = String(input.password || '');
    if (name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
    if (!U.isEmail(email)) fail('validation', { field: 'email', msg: 'email_invalid' });
    if (!U.isPhone(phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });
    if (password.length < 8) fail('validation', { field: 'password', msg: 'password_short' });
    const { hash, salt } = await hashPassword(password);
    const user = await db.transact((s) => {
      if (s.users.some((u) => u.email === email)) fail('validation', { field: 'email', msg: 'email_taken' });
      const u = {
        id: U.randomId('u'), name, email, phone, hash, salt,
        role: s.users.length === 0 ? 'admin' : 'user', // first account administers the system
        createdAt: new Date().toISOString(),
      };
      s.users.push(u);
      return u;
    });
    startSession(user.id);
    return publicUser(user);
  }

  async function login(input) {
    const email = str(input.email, 120).toLowerCase();
    const password = String(input.password || '');
    const u = db.get().users.find((x) => x.email === email);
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
  function restaurantCard(state, r) {
    const tables = state.tables.filter((t) => t.restaurantId === r.id && t.active);
    return { ...clone(r), tableCount: tables.length, maxSeats: Math.max(0, ...tables.map((t) => t.seats)) };
  }

  // Venue texts (name, address, description) in the current interface language, where translated.
  // Admin views use the stored originals, so editing always works on the real data.
  const localize = (r) => (TB.seedTranslate ? TB.seedTranslate(r, TB.i18n.current) : r);

  async function listRestaurants(f = {}) {
    const s = db.get();
    const q = str(f.q, 80).toLowerCase();
    const has = (v) => v.toLowerCase().includes(q);
    return s.restaurants
      .filter((r) => r.active)
      .filter((r) => !f.city || r.city === f.city)
      .filter((r) => !f.cuisine || r.cuisine.includes(f.cuisine))
      .map((r) => ({ orig: r, loc: localize(r) }))
      // Search matches both the translated and the original (Armenian) texts
      .filter(({ orig, loc }) => !q || [loc, orig].some((x) => has(x.name) || has(x.address) || has(x.description))
        || orig.cuisine.some((c) => has(TB.t('cuisine.' + c)))
        || has(TB.t('city.' + orig.city)))
      .map(({ loc }) => restaurantCard(s, loc))
      .sort((a, b) => a.name.localeCompare(b.name, TB.i18n.current));
  }

  async function getRestaurant(id) {
    const s = db.get();
    const r = getRestaurantOrFail(s, id);
    return restaurantCard(s, localize(r));
  }

  // Which cities / cuisines actually have venues (for search filters)
  async function filters() {
    const active = db.get().restaurants.filter((r) => r.active);
    return {
      cities: CITIES.filter((c) => active.some((r) => r.city === c)),
      cuisines: CUISINES.filter((c) => active.some((r) => r.cuisine.includes(c))),
    };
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
  function bookingView(s, b) {
    const found = s.restaurants.find((x) => x.id === b.restaurantId);
    const r = found && localize(found);
    const t = s.tables.find((x) => x.id === b.tableId);
    const u = s.users.find((x) => x.id === b.userId);
    const startsAt = new Date(b.date + 'T' + b.time).getTime();
    return {
      ...clone(b),
      restaurant: r ? { id: r.id, name: r.name, address: r.address, city: r.city, image: r.image, phone: r.phone } : null,
      table: t ? { id: t.id, label: t.label, seats: t.seats, zone: t.zone } : null,
      user: u ? { id: u.id, name: u.name, email: u.email } : null,
      upcoming: startsAt + b.durationMin * 60000 > Date.now(),
      canCancel: b.status === 'confirmed' && startsAt > Date.now(),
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
    if (!b || (b.userId !== u.id && u.role !== 'admin')) fail('not_found');
    return bookingView(s, b);
  }

  async function cancelBooking(id) {
    return db.transact((s) => {
      const u = requireUser(s);
      const b = s.bookings.find((x) => x.id === id);
      if (!b || (b.userId !== u.id && u.role !== 'admin')) fail('not_found');
      if (b.status !== 'confirmed') fail('not_cancellable');
      if (u.role !== 'admin' && new Date(b.date + 'T' + b.time).getTime() <= Date.now()) fail('not_cancellable');
      b.status = 'cancelled';
      b.cancelledAt = new Date().toISOString();
      b.cancelledBy = u.role === 'admin' && b.userId !== u.id ? 'admin' : 'user';
      return bookingView(s, b);
    });
  }

  // ---------- delivery ----------
  // Orders live in state.orders (older saved data has none until the first order).
  const ORDER_STATUSES = ['new', 'preparing', 'on_the_way', 'delivered', 'cancelled'];
  // online = card on the site (see js/payments.js); cash / card = paid to the courier
  const PAYMENTS = ['online', 'cash', 'card'];
  // paymentStatus: pending → paid (→ refunded if the order is cancelled) | failed (can retry);
  // on_delivery for cash/card. Orders saved before payments existed have none = on_delivery.
  const payStatus = (o) => o.paymentStatus || 'on_delivery';
  const needsPayment = (o) => o.payment === 'online' && ['pending', 'failed'].includes(payStatus(o)) && o.status !== 'cancelled';
  // When a paid order is cancelled, the money goes back (simulated in test mode)
  function refundIfPaid(o) {
    if (payStatus(o) === 'paid') { o.paymentStatus = 'refunded'; o.refundedAt = new Date().toISOString(); }
  }
  const MAX_QTY = 20;
  const ordersOf = (s) => s.orders || [];

  // Is the venue taking delivery orders right now? (open, and not too close to closing time)
  function deliveryOpen(r) {
    const { open, close } = hours(r);
    const last = close - TB.menu.TERMS.closeBuffer;
    const now = U.nowMin();
    return (now >= open && now <= last) || (now + 1440 >= open && now + 1440 <= last);
  }

  async function getMenu(restaurantId) {
    const s = db.get();
    const r = getRestaurantOrFail(s, restaurantId);
    const items = TB.menu.menuFor(r.id, TB.i18n.current);
    return { restaurant: restaurantCard(s, localize(r)), items: items || [], delivers: !!items, open: !!items && deliveryOpen(r), terms: { ...TB.menu.TERMS } };
  }

  // Totals are always computed here from the menu prices, never taken from the page
  function priceLines(r, lines) {
    const menu = TB.menu.menuFor(r.id, 'hy');
    if (!menu) fail('no_delivery');
    const out = [];
    (Array.isArray(lines) ? lines : []).forEach((l) => {
      const item = menu.find((m) => m.id === l.id);
      const qty = Number(l.qty);
      if (!item || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) return;
      out.push({ id: item.id, emoji: item.emoji, name: item.name, price: item.price, qty });
    });
    if (!out.length) fail('validation', { field: 'cart', msg: 'cart_empty' });
    const subtotal = out.reduce((n, l) => n + l.price * l.qty, 0);
    const T = TB.menu.TERMS;
    if (subtotal < T.minOrder) fail('validation', { field: 'cart', msg: 'min_order', min: TB.i18n.fmt.money(T.minOrder) });
    const fee = subtotal >= T.freeFrom ? 0 : T.fee;
    return { lines: out, subtotal, fee, total: subtotal + fee };
  }

  function orderView(s, o) {
    const found = s.restaurants.find((x) => x.id === o.restaurantId);
    const r = found && localize(found);
    const menu = found ? TB.menu.menuFor(found.id, TB.i18n.current) || [] : [];
    return {
      ...clone(o),
      // Dish names in the current language; the name saved with the order is the fallback
      lines: o.lines.map((l) => ({ ...l, name: (menu.find((m) => m.id === l.id) || l).name })),
      restaurant: r ? { id: r.id, name: r.name, address: r.address, city: r.city, image: r.image, phone: r.phone } : null,
      active: !['delivered', 'cancelled'].includes(o.status),
      canCancel: o.status === 'new',
      paymentStatus: payStatus(o),
      needsPayment: needsPayment(o),
    };
  }

  async function createOrder(input) {
    const name = str(input.name, 80);
    const phone = U.normalizePhone(input.phone);
    const address = str(input.address, 160);
    const apartment = str(input.apartment, 40);
    const note = str(input.note, 300);
    const payment = input.payment;
    if (address.length < 5) fail('validation', { field: 'address', msg: 'address_short' });
    if (name.length < 2) fail('validation', { field: 'name', msg: 'name_short' });
    if (!U.isPhone(phone)) fail('validation', { field: 'phone', msg: 'phone_invalid' });
    if (!PAYMENTS.includes(payment)) fail('validation', { field: 'payment', msg: 'required' });

    return db.transact((s) => {
      const user = requireUser(s);
      const r = getRestaurantOrFail(s, input.restaurantId);
      const priced = priceLines(r, input.lines);
      if (!deliveryOpen(r)) fail('delivery_closed');
      s.orders = ordersOf(s);
      let code;
      do { code = U.bookingCode().replace(/^TB-/, 'DL-'); } while (s.orders.some((o) => o.code === code));
      const now = new Date().toISOString();
      const T = TB.menu.TERMS;
      const o = {
        id: U.randomId('o'), code, userId: user.id, restaurantId: r.id, ...priced,
        city: r.city, address, apartment, name, phone, note, payment,
        etaMin: T.etaMin, etaMax: T.etaMax,
        status: 'new', createdAt: now, history: [{ status: 'new', at: now }],
        paymentStatus: payment === 'online' ? 'pending' : 'on_delivery',
      };
      s.orders.push(o);
      return orderView(s, o);
    });
  }

  async function myOrders() {
    const s = db.get();
    const u = requireUser(s);
    return ordersOf(s).filter((o) => o.userId === u.id).map((o) => orderView(s, o))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async function getOrder(id) {
    const s = db.get();
    const u = requireUser(s);
    const o = ordersOf(s).find((x) => x.id === id);
    if (!o || (o.userId !== u.id && u.role !== 'admin')) fail('not_found');
    return orderView(s, o);
  }

  function setOrderStatusIn(s, o, status, by) {
    o.status = status;
    o.history = o.history || [];
    o.history.push({ status, at: new Date().toISOString(), by });
  }

  async function cancelOrder(id) {
    return db.transact((s) => {
      const u = requireUser(s);
      const o = ordersOf(s).find((x) => x.id === id);
      if (!o || o.userId !== u.id) fail('not_found');
      // Once the kitchen has started, only the venue can cancel
      if (o.status !== 'new') fail('order_not_cancellable');
      setOrderStatusIn(s, o, 'cancelled', 'user');
      refundIfPaid(o);
      return orderView(s, o);
    });
  }

  // Online card payment for an order. Card details go to the gateway only; the order keeps
  // just the brand, the last 4 digits and the transaction id.
  async function payOrder(id, card) {
    const s0 = db.get();
    const u = requireUser(s0);
    const o0 = ordersOf(s0).find((x) => x.id === id);
    if (!o0 || o0.userId !== u.id) fail('not_found');
    if (!needsPayment(o0)) fail(payStatus(o0) === 'paid' ? 'already_paid' : 'not_payable');
    TB.payments.validate(card);

    const res = await TB.payments.charge({ amount: o0.total, card });
    return db.transact((s) => {
      const o = ordersOf(s).find((x) => x.id === id);
      if (!o) fail('not_found');
      const at = new Date().toISOString();
      o.paymentAttempts = (o.paymentAttempts || []).concat({ at, ok: res.ok, code: res.code || null, brand: res.brand, last4: res.last4 });
      if (!res.ok) {
        o.paymentStatus = 'failed';
        // Saved first, then reported, so the attempt shows up for the admin
        return { order: orderView(s, o), error: res.code };
      }
      // Paid while the order was cancelled in another tab → refund straight away
      o.paymentStatus = 'paid';
      o.paidAt = at;
      o.card = { brand: res.brand, last4: res.last4 };
      o.txnId = res.txnId;
      if (o.status === 'cancelled') refundIfPaid(o);
      return { order: orderView(s, o) };
    }).then((r) => { if (r.error) fail(r.error); return r.order; });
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
        next: upcoming.map((b) => bookingView(s, b)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 6),
        activeOrders: ordersOf(s).filter((o) => !['delivered', 'cancelled'].includes(o.status)).length,
        todayOrders: ordersOf(s).filter((o) => U.dateStr(new Date(o.createdAt)) === today).length,
      };
    },

    async orders(f = {}) {
      const s = db.get();
      requireAdmin(s);
      const q = str(f.q, 80).toLowerCase();
      return ordersOf(s)
        .filter((o) => !f.restaurantId || o.restaurantId === f.restaurantId)
        .filter((o) => !f.status || o.status === f.status || (f.status === 'active' && !['delivered', 'cancelled'].includes(o.status)))
        .map((o) => orderView(s, o))
        .filter((o) => !q || o.code.toLowerCase().includes(q) || o.name.toLowerCase().includes(q) || o.phone.includes(q.replace(/\s/g, '')))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async setOrderStatus(id, status) {
      if (!ORDER_STATUSES.includes(status)) fail('validation', { field: 'status', msg: 'required' });
      return db.transact((s) => {
        requireAdmin(s);
        const o = ordersOf(s).find((x) => x.id === id);
        if (!o) fail('not_found');
        // The kitchen waits for online payment before it starts
        if (needsPayment(o) && ['preparing', 'on_the_way', 'delivered'].includes(status)) fail('order_unpaid');
        if (o.status !== status) setOrderStatusIn(s, o, status, 'admin');
        if (status === 'cancelled') refundIfPaid(o);
        return orderView(s, o);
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

    async users() {
      const s = db.get();
      requireAdmin(s);
      return s.users.map((u) => ({
        ...publicUser(u), blocked: !!u.blocked,
        bookings: s.bookings.filter((b) => b.userId === u.id).length,
      })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },

    async setUserRole(id, role) {
      if (!['user', 'admin'].includes(role)) fail('forbidden');
      return db.transact((s) => {
        const me_ = requireAdmin(s);
        if (id === me_.id) fail('self_change');
        const u = s.users.find((x) => x.id === id);
        if (!u) fail('not_found');
        u.role = role;
        return publicUser(u);
      });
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

    async exportData() { const s = db.get(); requireAdmin(s); return clone({ ...s, users: s.users.map(({ hash, salt, ...u }) => u) }); },
  };

  TB.api = {
    CUISINES, CITIES, ZONES, STATUSES, ORDER_STATUSES, PAYMENTS, MAX_DAYS_AHEAD,
    register, login, logout, me, updateProfile,
    listRestaurants, getRestaurant, filters,
    slots, tablesAt,
    createBooking, myBookings, getBooking, cancelBooking,
    getMenu, createOrder, myOrders, getOrder, cancelOrder, payOrder,
    admin,
  };
})(window.TB);
