'use strict';
// Generates database/seed.sql from the demo catalogue in js/seed.js, so the SQL seed always matches the site.
// Usage:  npm run seed-sql
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const state = { restaurants: [], tables: [], menu: [], users: [] };
// js/seed.js is a browser script: run it with just the globals it needs
const sandbox = { window: { TB: {} } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'seed.js'), 'utf8'), sandbox);
sandbox.window.TB.seed(state);

const q = (v) => (v === null || v === undefined ? 'NULL'
  : typeof v === 'number' ? String(v)
  : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE')
  : `'${String(v).replace(/'/g, "''")}'`);
const insert = (table, cols, rows) => (rows.length
  ? `INSERT INTO ${table} (${cols.join(', ')}) VALUES\n${rows.map((r) => `  (${r.map(q).join(', ')})`).join(',\n')};\n`
  : '');

const createdAt = '2026-01-01T00:00:00.000Z'; // fixed, so the file doesn't change on every run
const out = [
  '-- Table-Book — demo data (8 venues, their tables and delivery menus).',
  '-- Generated from js/seed.js by scripts/make-seed-sql.js: edit js/seed.js and run `npm run seed-sql`.',
  '-- Load after schema.sql. The admin account is not here: it comes from js/config.js.',
  '',
  insert('restaurants',
    ['id', 'name', 'city', 'address', 'description', 'image', 'avg_check', 'phone', 'open_time', 'close_time', 'slot_minutes', 'duration_min', 'cancel_fee', 'active', 'delivery', 'created_at'],
    state.restaurants.map((r) => [r.id, r.name, r.city, r.address, r.description, r.image, r.avgCheck, r.phone, r.open, r.close,
      r.slotMinutes, r.durationMin, r.cancelFee || 0, r.active, r.delivery !== false, createdAt])),
  insert('restaurant_cuisines', ['restaurant_id', 'cuisine'],
    state.restaurants.flatMap((r) => r.cuisine.map((c) => [r.id, c]))),
  insert('restaurant_tables', ['id', 'restaurant_id', 'label', 'seats', 'zone', 'active'],
    state.tables.map((t) => [t.id, t.restaurantId, t.label, t.seats, t.zone, t.active])),
  insert('menu_items', ['id', 'restaurant_id', 'name', 'category', 'description', 'price', 'available'],
    state.menu.map((m) => [m.id, m.restaurantId, m.name, m.category, m.description, m.price, m.available])),
  // Tells the server the demo is in, so venues the admin deletes don't come back
  state.demoSeeded ? insert('app_meta', ['key', 'value'], [['demoSeeded', 'true']]) : '',
].join('\n');

const file = path.join(root, 'database', 'seed.sql');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, out);
console.log(`Wrote ${path.relative(root, file)}: ${state.restaurants.length} restaurants, ${state.tables.length} tables, ${state.menu.length} menu items`);
