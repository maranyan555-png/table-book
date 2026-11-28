'use strict';
// SQLite storage for the server (Node's built-in node:sqlite, nothing to install).
// The app works on one state object, the same shape as in the browser version
// ({ users, restaurants, tables, bookings, menu, orders, messages, demoSeeded }). This module maps it to
// the tables of database/schema.sql: load() reads everything, save(prev, next) writes only rows that changed.
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DIR = path.join(__dirname, '..', 'database');
const SCHEMA = path.join(DIR, 'schema.sql');

// ---------- state ↔ rows ----------
const bool = (v) => (v ? 1 : 0);
const nn = (v) => (v === undefined ? null : v);
// A booking's deposit object ↔ its deposit_* columns
const depositRow = (d) => (d ? [d.amount, d.status, nn(d.method), nn(d.paidAt), nn(d.kept), nn(d.refunded), nn(d.refundedAt)]
  : [null, null, null, null, null, null, null]);
function depositOf(b) {
  if (b.deposit_amount == null) return null;
  const d = { amount: b.deposit_amount, status: b.deposit_status };
  if (b.deposit_method != null) d.method = b.deposit_method;
  if (b.deposit_paid_at != null) d.paidAt = b.deposit_paid_at;
  if (b.deposit_kept != null) d.kept = b.deposit_kept;
  if (b.deposit_refunded != null) d.refunded = b.deposit_refunded;
  if (b.deposit_refunded_at != null) d.refundedAt = b.deposit_refunded_at;
  return d;
}

// Each table: primary key columns, columns in insert order, state → rows, and rows → state.
// Parents come first: rows are upserted in this order and deleted in reverse.
const TABLES = [
  {
    name: 'users', key: ['id'],
    cols: ['id', 'name', 'first_name', 'last_name', 'email', 'phone', 'pass_hash', 'pass_salt', 'role', 'admin_key', 'blocked', 'created_at'],
    rows: (s) => s.users.map((u) => [u.id, u.name, u.firstName || '', u.lastName || '', u.email, u.phone || '', u.hash, u.salt, u.role === 'admin' ? 'admin' : 'user',
      nn(u.adminKey), bool(u.blocked), u.createdAt]),
  },
  {
    name: 'restaurants', key: ['id'],
    cols: ['id', 'number', 'name', 'city', 'address', 'description', 'image', 'avg_check', 'phone', 'open_time', 'close_time',
      'slot_minutes', 'duration_min', 'deposit', 'active', 'delivery', 'created_at'],
    rows: (s) => s.restaurants.map((r) => [r.id, nn(r.number), r.name, r.city, r.address, r.description || '', r.image || '', r.avgCheck || 0,
      r.phone, r.open, r.close, r.slotMinutes, r.durationMin, r.deposit || 0, bool(r.active), bool(r.delivery !== false), r.createdAt]),
  },
  {
    name: 'restaurant_cuisines', key: ['restaurant_id', 'cuisine'], cols: ['restaurant_id', 'cuisine'],
    rows: (s) => s.restaurants.flatMap((r) => [...new Set(r.cuisine || [])].map((c) => [r.id, c])),
  },
  {
    name: 'restaurant_tables', key: ['id'], cols: ['id', 'restaurant_id', 'label', 'seats', 'zone', 'active'],
    rows: (s) => s.tables.map((t) => [t.id, t.restaurantId, t.label, t.seats, t.zone, bool(t.active)]),
  },
  {
    name: 'menu_items', key: ['id'], cols: ['id', 'restaurant_id', 'name', 'category', 'description', 'price', 'available'],
    rows: (s) => s.menu.map((m) => [m.id, m.restaurantId, m.name, m.category || '', m.description || '', m.price, bool(m.available)]),
  },
  {
    name: 'bookings', key: ['id'],
    cols: ['id', 'code', 'user_id', 'restaurant_id', 'table_id', 'booking_date', 'start_time', 'duration_min', 'guests',
      'name', 'phone', 'note', 'status', 'hold_until', 'cancelled_at', 'cancelled_by', 'created_at',
      'deposit_amount', 'deposit_status', 'deposit_method', 'deposit_paid_at', 'deposit_kept', 'deposit_refunded', 'deposit_refunded_at'],
    // A past booking may point at a table the admin deleted since: store no table then
    rows: (s, has) => s.bookings.map((b) => [b.id, b.code, b.userId, b.restaurantId, has.table(b.tableId) ? b.tableId : null, b.date,
      b.time, b.durationMin, b.guests, b.name, b.phone, b.note || '', b.status, nn(b.holdUntil), nn(b.cancelledAt), nn(b.cancelledBy), b.createdAt,
      ...depositRow(b.deposit)]),
  },
  {
    name: 'orders', key: ['id'],
    cols: ['id', 'code', 'user_id', 'restaurant_id', 'restaurant_name', 'total', 'delivery_fee', 'name', 'phone', 'address', 'note',
      'payment', 'status', 'cancelled_at', 'created_at'],
    rows: (s, has) => s.orders.map((o) => [o.id, o.code, o.userId, has.restaurant(o.restaurantId) ? o.restaurantId : null,
      o.restaurantName, o.total, o.deliveryFee || 0, o.name, o.phone, o.address, o.note || '', o.payment, o.status, nn(o.cancelledAt), o.createdAt]),
  },
  {
    name: 'order_items', key: ['order_id', 'line_no'], cols: ['order_id', 'line_no', 'menu_item_id', 'name', 'price', 'qty'],
    rows: (s, has) => s.orders.flatMap((o) => (o.items || []).map((x, i) => [o.id, i + 1, has.menu(x.menuId) ? x.menuId : null, x.name, x.price, x.qty])),
  },
  {
    name: 'contact_messages', key: ['id'], cols: ['id', 'user_id', 'name', 'email', 'phone', 'message', 'status', 'created_at'],
    rows: (s, has) => (s.messages || []).map((m) => [m.id, has.user(m.userId) ? m.userId : null, m.name, m.email, m.phone || '',
      m.message, m.status, m.createdAt]),
  },
  {
    name: 'app_meta', key: ['key'], cols: ['key', 'value'],
    rows: (s) => [
      ...(s.demoSeeded ? [['demoSeeded', 'true']] : []),
      ...(s.restaurantSeq ? [['restaurantSeq', String(s.restaurantSeq)]] : []),
    ],
  },
];

function toRows(s) {
  const ids = (list) => new Set(list.map((x) => x.id));
  const sets = { table: ids(s.tables), booking: ids(s.bookings), restaurant: ids(s.restaurants), menu: ids(s.menu), user: ids(s.users) };
  const has = Object.fromEntries(Object.entries(sets).map(([k, set]) => [k, (id) => id != null && set.has(id)]));
  const out = {};
  for (const t of TABLES) {
    const m = new Map();
    for (const row of t.rows(s, has)) {
      const keyOf = t.key.map((k) => row[t.cols.indexOf(k)]).join('\u0000');
      m.set(keyOf, row);
    }
    out[t.name] = m;
  }
  return out;
}

function fromRows(db) {
  const all = (sql) => db.prepare(sql).all();
  const cuisines = new Map();
  for (const c of all('SELECT restaurant_id, cuisine FROM restaurant_cuisines ORDER BY rowid')) {
    if (!cuisines.has(c.restaurant_id)) cuisines.set(c.restaurant_id, []);
    cuisines.get(c.restaurant_id).push(c.cuisine);
  }
  const items = new Map();
  for (const x of all('SELECT * FROM order_items ORDER BY order_id, line_no')) {
    if (!items.has(x.order_id)) items.set(x.order_id, []);
    items.get(x.order_id).push({ menuId: x.menu_item_id, name: x.name, price: x.price, qty: x.qty });
  }
  const opt = (o, k, v) => { if (v !== null && v !== undefined) o[k] = v; return o; };
  const meta = Object.fromEntries(all('SELECT key, value FROM app_meta').map((r) => [r.key, r.value]));
  return {
    version: 1,
    users: all('SELECT * FROM users ORDER BY created_at, rowid').map((u) => opt({
      id: u.id, name: u.name, ...(u.first_name ? { firstName: u.first_name, lastName: u.last_name } : {}), email: u.email, phone: u.phone, hash: u.pass_hash, salt: u.pass_salt, role: u.role,
      blocked: !!u.blocked, createdAt: u.created_at,
    }, 'adminKey', u.admin_key)),
    restaurants: all('SELECT * FROM restaurants ORDER BY rowid').map((r) => ({
      id: r.id, ...(r.number != null ? { number: r.number } : {}), name: r.name, city: r.city, cuisine: cuisines.get(r.id) || [], address: r.address, description: r.description,
      image: r.image, avgCheck: r.avg_check, phone: r.phone, open: r.open_time, close: r.close_time, slotMinutes: r.slot_minutes,
      durationMin: r.duration_min, deposit: r.deposit, active: !!r.active, delivery: !!r.delivery, createdAt: r.created_at,
    })),
    tables: all('SELECT * FROM restaurant_tables ORDER BY rowid').map((t) => ({
      id: t.id, restaurantId: t.restaurant_id, label: t.label, seats: t.seats, zone: t.zone, active: !!t.active,
    })),
    bookings: all('SELECT * FROM bookings ORDER BY rowid').map((b) => opt(opt(opt(opt({
      id: b.id, code: b.code, userId: b.user_id, restaurantId: b.restaurant_id, tableId: b.table_id, date: b.booking_date,
      time: b.start_time, durationMin: b.duration_min, guests: b.guests, name: b.name, phone: b.phone, note: b.note,
      status: b.status, createdAt: b.created_at,
    }, 'cancelledAt', b.cancelled_at), 'cancelledBy', b.cancelled_by), 'holdUntil', b.hold_until), 'deposit', depositOf(b))),
    menu: all('SELECT * FROM menu_items ORDER BY rowid').map((m) => ({
      id: m.id, restaurantId: m.restaurant_id, name: m.name, category: m.category, description: m.description,
      price: m.price, available: !!m.available,
    })),
    orders: all('SELECT * FROM orders ORDER BY rowid').map((o) => opt({
      id: o.id, code: o.code, userId: o.user_id, restaurantId: o.restaurant_id, restaurantName: o.restaurant_name,
      items: items.get(o.id) || [], total: o.total, deliveryFee: o.delivery_fee, name: o.name, phone: o.phone,
      address: o.address, note: o.note, payment: o.payment, status: o.status, createdAt: o.created_at,
    }, 'cancelledAt', o.cancelled_at)),
    messages: all('SELECT * FROM contact_messages ORDER BY created_at, rowid').map((m) => opt({
      id: m.id, name: m.name, email: m.email, phone: m.phone, message: m.message, status: m.status, createdAt: m.created_at,
    }, 'userId', m.user_id)),
    ...(meta.demoSeeded === 'true' ? { demoSeeded: true } : {}),
    ...(Number(meta.restaurantSeq) > 0 ? { restaurantSeq: Number(meta.restaurantSeq) } : {}),
  };
}

// ---------- migrations ----------
// Brings a database file made by an earlier version up to database/schema.sql. Returns true if it changed.
function migrate(db) {
  const cols = (t) => db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all().map((c) => c.name);
  const add = (t, col, def) => { if (cols(t).length && !cols(t).includes(col)) { db.exec(`ALTER TABLE ${t} ADD COLUMN ${col} ${def}`); return true; } return false; };
  let changed = false;
  changed = add('users', 'admin_key', 'VARCHAR(64)') || changed;
  changed = add('users', 'first_name', "VARCHAR(40) NOT NULL DEFAULT ''") || changed;
  changed = add('users', 'last_name', "VARCHAR(40) NOT NULL DEFAULT ''") || changed;
  changed = add('restaurants', 'deposit', 'INTEGER NOT NULL DEFAULT 0 CHECK (deposit >= 0)') || changed;
  // Simple venue numbers (1, 2, 3…); the server fills them in for existing venues (js/seed.js seedNumbers)
  changed = add('restaurants', 'number', 'INTEGER') || changed; // its unique index is in schema.sql
  // Late-cancellation penalties were replaced by deposits
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'penalties'").get()) {
    db.exec('DROP TABLE penalties');
    changed = true;
  }
  // bookings: the status list gained 'pending_payment' (a CHECK can't be altered: rebuild the table)
  const old = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'").get();
  if (old && !old.sql.includes('pending_payment')) {
    const keep = cols('bookings');
    const create = fs.readFileSync(SCHEMA, 'utf8').replace(/\r\n/g, '\n').match(/CREATE TABLE IF NOT EXISTS bookings \([\s\S]*?\n\);/)[0];
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DROP VIEW IF EXISTS confirmed_bookings; DROP VIEW IF EXISTS cancelled_bookings;');
      db.exec('DROP INDEX IF EXISTS idx_bookings_table_date; DROP INDEX IF EXISTS idx_bookings_user;');
      db.exec('ALTER TABLE bookings RENAME TO bookings_old');
      db.exec(create);
      db.exec(`INSERT INTO bookings (${keep.join(', ')}) SELECT ${keep.join(', ')} FROM bookings_old`);
      db.exec('DROP TABLE bookings_old');
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
    changed = true;
  }
  return changed;
}

// ---------- database ----------
// file: the SQLite database. Its text copy for git is database/data.sql for the default file,
// or <name>.data.sql next to any other file (e.g. a test database).
function open(file = path.join(DIR, 'table-book.db')) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const dataFile = path.resolve(file) === path.resolve(DIR, 'table-book.db')
    ? path.join(DIR, 'data.sql')
    : file.replace(/\.db$/i, '') + '.data.sql';
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL'); // readers don't wait for the writer
  db.exec('PRAGMA busy_timeout = 5000');
  // Files made before a column existed: add it, then (re)apply the schema (CREATE … IF NOT EXISTS)
  const migrated = migrate(db);
  db.exec(fs.readFileSync(SCHEMA, 'utf8'));

  const stmts = {};
  for (const t of TABLES) {
    const keyCols = t.key;
    const other = t.cols.filter((c) => !keyCols.includes(c));
    stmts[t.name] = {
      upsert: db.prepare(`INSERT INTO ${t.name} (${t.cols.join(', ')}) VALUES (${t.cols.map(() => '?').join(', ')})
        ON CONFLICT (${keyCols.join(', ')}) DO ${other.length ? `UPDATE SET ${other.map((c) => `${c} = excluded.${c}`).join(', ')}` : 'NOTHING'}`),
      del: db.prepare(`DELETE FROM ${t.name} WHERE ${keyCols.map((k) => `${k} = ?`).join(' AND ')}`),
    };
  }

  function load() { return fromRows(db); }

  // ---------- data.sql: the data as text, for git ----------
  // The .db file is binary and holds login sessions, so it stays out of git. Instead, after every change
  // all data (no sessions) is written to data.sql, one INSERT per row in a fixed order, so it diffs well.
  // On start, if data.sql differs from the database (e.g. it came with `git pull`), it is loaded.
  const sqlValue = (v) => (v === null || v === undefined ? 'NULL'
    : typeof v === 'number' || typeof v === 'bigint' ? String(v)
    : `'${String(v).replace(/'/g, "''")}'`);
  function dumpSql() {
    const out = [
      '-- Table-Book data, written by the server after every change (server/store.js). Kept in git:',
      '-- on another computer `git pull` + `npm start` loads it. Login sessions are not included.',
      '-- Contains users\' password hashes: keep the repository private.',
      '',
    ];
    for (const t of TABLES) {
      const rows = db.prepare(`SELECT ${t.cols.join(', ')} FROM ${t.name} ORDER BY ${t.key.join(', ')}`).all();
      if (!rows.length) continue;
      out.push(`-- ${t.name}`);
      for (const r of rows) out.push(`INSERT INTO ${t.name} (${t.cols.join(', ')}) VALUES (${t.cols.map((c) => sqlValue(r[c])).join(', ')});`);
      out.push('');
    }
    return out.join('\n');
  }
  const norm = (s) => s.replace(/\r\n/g, '\n').trim();
  function writeDataFile() {
    if (!dataFile) return;
    const text = dumpSql();
    let old = null;
    try { old = fs.readFileSync(dataFile, 'utf8'); } catch { /* none yet */ }
    if (old === null || norm(old) !== norm(text)) fs.writeFileSync(dataFile, text + '\n');
  }
  // Replaces all data with data.sql (sessions stay); returns true if it loaded something
  function readDataFile() {
    if (!dataFile || !fs.existsSync(dataFile)) return false;
    const text = fs.readFileSync(dataFile, 'utf8');
    if (norm(text) === norm(dumpSql())) return false;
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of [...TABLES].reverse()) db.exec(`DELETE FROM ${t.name}`);
      db.exec(text);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw new Error(`${path.basename(dataFile)} could not be loaded, the database was not changed: ${e.message}`);
    }
    return true;
  }
  // After a migration the database is the newer copy: rewrite data.sql from it instead of loading it
  const imported = migrated ? false : readDataFile();
  writeDataFile();

  // Writes the difference between two states in one transaction (all or nothing)
  function save(prev, next) {
    const a = prev ? toRows(prev) : Object.fromEntries(TABLES.map((t) => [t.name, new Map()]));
    const b = toRows(next);
    db.exec('BEGIN IMMEDIATE');
    try {
      // Deletes children first, so foreign keys never point at a missing row
      for (const t of [...TABLES].reverse()) {
        for (const [k, row] of a[t.name]) {
          if (!b[t.name].has(k)) stmts[t.name].del.run(...t.key.map((c) => row[t.cols.indexOf(c)]));
        }
      }
      for (const t of TABLES) {
        for (const [k, row] of b[t.name]) {
          const old = a[t.name].get(k);
          if (!old || JSON.stringify(old) !== JSON.stringify(row)) stmts[t.name].upsert.run(...row);
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    writeDataFile();
  }

  // Wipe all site data; sessions stay
  function clear() {
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of [...TABLES].reverse()) db.exec(`DELETE FROM ${t.name}`);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    writeDataFile();
  }

  // ---------- sessions (login cookie → { userId, exp }) ----------
  const sGet = db.prepare('SELECT data FROM sessions WHERE sid = ?');
  const sSet = db.prepare(`INSERT INTO sessions (sid, data, updated_at) VALUES (?, ?, ?)
    ON CONFLICT (sid) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`);
  const sDel = db.prepare('DELETE FROM sessions WHERE sid = ?');
  const sOld = db.prepare('DELETE FROM sessions WHERE updated_at < ?');
  const sessions = {
    get(sid) { const r = sGet.get(sid); return r ? r.data : null; },
    set(sid, data) { sSet.run(sid, data, new Date().toISOString()); },
    del(sid) { sDel.run(sid); },
    prune(days) { sOld.run(new Date(Date.now() - days * 864e5).toISOString()); },
  };

  return { load, save, clear, sessions, close: () => db.close(), file, dataFile, imported };
}

module.exports = { open, toRows, fromRows };
