'use strict';
// SQLite storage for Table-Book: data/table-book.db (Node's built-in node:sqlite, no install needed).
// Each collection of the app's data is a real table you can open in any SQLite tool (DataGrip, DB Browser…).
// The whole app state is read and saved as one unit, guarded by a revision number, so two browsers
// saving at the same time can't overwrite each other (the second one gets the newer data and retries).
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'table-book.db');

// collection in the app  ->  table and columns.  [column, property, type]  (type: text | int | bool | json)
// Properties not listed here are kept in the `extra` JSON column, so nothing the app stores is lost.
const SCHEMA = {
  users: ['users', [
    ['id', 'id', 'text'], ['first_name', 'firstName', 'text'], ['last_name', 'lastName', 'text'], ['name', 'name', 'text'],
    ['email', 'email', 'text'], ['phone', 'phone', 'text'],
    ['role', 'role', 'text'], ['blocked', 'blocked', 'bool'], ['password_hash', 'hash', 'text'], ['password_salt', 'salt', 'text'],
    ['admin_key', 'adminKey', 'text'], ['created_at', 'createdAt', 'text'],
  ]],
  restaurants: ['restaurants', [
    ['id', 'id', 'text'], ['name', 'name', 'text'], ['city', 'city', 'text'], ['cuisine', 'cuisine', 'json'],
    ['address', 'address', 'text'], ['description', 'description', 'text'], ['image', 'image', 'text'],
    ['avg_check', 'avgCheck', 'int'], ['phone', 'phone', 'text'], ['open', 'open', 'text'], ['close', 'close', 'text'],
    ['slot_minutes', 'slotMinutes', 'int'], ['duration_min', 'durationMin', 'int'], ['active', 'active', 'bool'],
    ['delivery', 'delivery', 'bool'], ['deposit', 'deposit', 'int'], ['created_at', 'createdAt', 'text'],
  ]],
  tables: ['dining_tables', [
    ['id', 'id', 'text'], ['restaurant_id', 'restaurantId', 'text'], ['label', 'label', 'text'],
    ['seats', 'seats', 'int'], ['zone', 'zone', 'text'], ['active', 'active', 'bool'],
  ]],
  bookings: ['bookings', [
    ['id', 'id', 'text'], ['code', 'code', 'text'], ['user_id', 'userId', 'text'], ['restaurant_id', 'restaurantId', 'text'],
    ['table_id', 'tableId', 'text'], ['date', 'date', 'text'], ['time', 'time', 'text'], ['duration_min', 'durationMin', 'int'],
    ['guests', 'guests', 'int'], ['name', 'name', 'text'], ['phone', 'phone', 'text'], ['note', 'note', 'text'],
    ['status', 'status', 'text'], ['created_at', 'createdAt', 'text'], ['cancelled_at', 'cancelledAt', 'text'],
    ['cancelled_by', 'cancelledBy', 'text'], ['hold_until', 'holdUntil', 'text'], ['deposit', 'deposit', 'json'],
  ]],
  menu: ['menu_items', [
    ['id', 'id', 'text'], ['restaurant_id', 'restaurantId', 'text'], ['name', 'name', 'text'], ['category', 'category', 'text'],
    ['description', 'description', 'text'], ['price', 'price', 'int'], ['available', 'available', 'bool'],
  ]],
  orders: ['orders', [
    ['id', 'id', 'text'], ['code', 'code', 'text'], ['user_id', 'userId', 'text'], ['restaurant_id', 'restaurantId', 'text'],
    ['restaurant_name', 'restaurantName', 'text'], ['items', 'items', 'json'], ['total', 'total', 'int'],
    ['delivery_fee', 'deliveryFee', 'int'], ['name', 'name', 'text'], ['phone', 'phone', 'text'], ['address', 'address', 'text'],
    ['note', 'note', 'text'], ['payment', 'payment', 'text'], ['status', 'status', 'text'], ['created_at', 'createdAt', 'text'],
    ['cancelled_at', 'cancelledAt', 'text'],
  ]],
};
const SQL_TYPE = { text: 'TEXT', int: 'INTEGER', bool: 'INTEGER', json: 'TEXT' };

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
for (const [, [table, cols]] of Object.entries(SCHEMA)) {
  const defs = cols.map(([col, , type]) => `${col} ${SQL_TYPE[type]}${col === 'id' ? ' PRIMARY KEY' : ''}`);
  db.exec(`CREATE TABLE IF NOT EXISTS ${table} (${defs.join(', ')}, extra TEXT)`);
  // Columns added in later versions: add them to a database file created before
  const have = new Set(db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((r) => r.name));
  for (const [col, , type] of cols) if (!have.has(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${SQL_TYPE[type]}`);
}
db.exec('INSERT OR IGNORE INTO meta (key, value) VALUES (\'rev\', \'0\')');

// The late-cancellation penalty feature was removed: drop its table and the venues' fee column
db.exec('DROP VIEW IF EXISTS cancelled_bookings; DROP TABLE IF EXISTS penalties;');
if (db.prepare("SELECT 1 FROM pragma_table_info('restaurants') WHERE name = 'cancel_fee'").get()) {
  db.exec('ALTER TABLE restaurants DROP COLUMN cancel_fee');
}

// Read-only views for looking at bookings in a database tool: one for confirmed, one for cancelled.
// They are always up to date (computed from `bookings`) and show names instead of ids.
const BOOKING_VIEW_COLUMNS = `
  b.code AS booking_code, r.name AS restaurant, t.label AS table_label, t.seats AS table_seats,
  b.date, b.time, b.duration_min, b.guests,
  b.name AS customer_name, b.phone AS customer_phone, u.email AS customer_email, b.note, b.created_at,
  json_extract(b.deposit, '$.amount') AS deposit_amount, json_extract(b.deposit, '$.status') AS deposit_status`;
const BOOKING_VIEW_JOINS = `
  FROM bookings b
  LEFT JOIN restaurants r ON r.id = b.restaurant_id
  LEFT JOIN dining_tables t ON t.id = b.table_id
  LEFT JOIN users u ON u.id = b.user_id`;
db.exec(`
  DROP VIEW IF EXISTS confirmed_bookings;
  CREATE VIEW confirmed_bookings AS
  SELECT ${BOOKING_VIEW_COLUMNS} ${BOOKING_VIEW_JOINS}
  WHERE b.status = 'confirmed'
  ORDER BY b.date, b.time;

  DROP VIEW IF EXISTS cancelled_bookings;
  CREATE VIEW cancelled_bookings AS
  SELECT ${BOOKING_VIEW_COLUMNS},
    b.cancelled_at,
    CASE b.cancelled_by WHEN 'admin' THEN 'venue' ELSE 'customer' END AS cancelled_by,
    json_extract(b.deposit, '$.kept') AS deposit_kept, json_extract(b.deposit, '$.refunded') AS deposit_refunded
  ${BOOKING_VIEW_JOINS}
  WHERE b.status = 'cancelled'
  ORDER BY b.cancelled_at DESC;
`);

const getRev = () => Number(db.prepare('SELECT value FROM meta WHERE key = ?').get('rev').value);

function toRow(cols, obj) {
  const known = new Set(cols.map(([, prop]) => prop));
  const extra = Object.fromEntries(Object.entries(obj).filter(([k]) => !known.has(k)));
  return cols.map(([, prop, type]) => {
    const v = obj[prop];
    if (v === undefined || v === null) return null;
    if (type === 'json') return JSON.stringify(v);
    if (type === 'bool') return v ? 1 : 0;
    if (type === 'int') return Number.isFinite(Number(v)) ? Math.round(Number(v)) : null;
    return String(v);
  }).concat(Object.keys(extra).length ? JSON.stringify(extra) : null);
}

function fromRow(cols, row) {
  const obj = row.extra ? JSON.parse(row.extra) : {};
  for (const [col, prop, type] of cols) {
    const v = row[col];
    if (v === null || v === undefined) continue;
    obj[prop] = type === 'json' ? JSON.parse(v) : type === 'bool' ? !!v : type === 'int' ? Number(v) : v;
  }
  return obj;
}

// { rev, state } — state has the same shape the app keeps (version, users, restaurants, …); null if empty
function read() {
  const rev = getRev();
  if (rev === 0) return { rev, state: null };
  const state = { version: 1 };
  for (const [key, [table, cols]] of Object.entries(SCHEMA)) {
    state[key] = db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all().map((row) => fromRow(cols, row));
  }
  return { rev, state };
}

// Saves the whole state if `baseRev` is still the latest revision; otherwise returns { conflict: true }
function write(baseRev, state) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (getRev() !== baseRev) { db.exec('ROLLBACK'); return { conflict: true, ...read() }; }
    for (const [key, [table, cols]] of Object.entries(SCHEMA)) {
      db.exec(`DELETE FROM ${table}`);
      const insert = db.prepare(`INSERT INTO ${table} (${cols.map(([c]) => c).join(', ')}, extra) VALUES (${cols.map(() => '?').concat('?').join(', ')})`);
      for (const obj of Array.isArray(state[key]) ? state[key] : []) insert.run(...toRow(cols, obj));
    }
    const rev = baseRev + 1;
    db.prepare('UPDATE meta SET value = ? WHERE key = ?').run(String(rev), 'rev');
    db.exec('COMMIT');
    return { conflict: false, rev };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { DB_FILE, getRev, read, write };
