'use strict';
// Builds database/table-book.db (SQLite) from database/schema.sql + database/seed.sql.
// Uses Node's built-in SQLite (node:sqlite, Node 22.5+), nothing to install.
// Usage:  npm run db              (creates the file from scratch)
//         npm run db -- --force   (replaces a database that already has users, bookings or orders: they are lost)
const fs = require('fs');
const path = require('path');

let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } catch {
  console.error('node:sqlite is not available: Node.js 22.5 or newer is needed for `npm run db`.');
  process.exit(1);
}

const dir = path.join(__dirname, '..', 'database');
const file = path.join(dir, 'table-book.db');
// The server writes real data into this file: never replace it silently
if (fs.existsSync(file) && !process.argv.includes('--force')) {
  const old = new DatabaseSync(file, { readOnly: true });
  const count = (sql) => { try { return old.prepare(sql).get().n; } catch { return 0; } };
  const data = count("SELECT COUNT(*) AS n FROM users WHERE role <> 'admin'") + count('SELECT COUNT(*) AS n FROM bookings') + count('SELECT COUNT(*) AS n FROM orders');
  old.close();
  if (data) {
    console.error(`database${path.sep}table-book.db already has users, bookings or orders. Not replacing it.`);
    console.error('To start over and lose them:  npm run db -- --force');
    process.exit(1);
  }
}
// Refresh seed.sql first, so the .db always matches js/seed.js
require('./make-seed-sql.js');

for (const f of [file, file + '-journal', file + '-wal', file + '-shm']) fs.rmSync(f, { force: true });
const db = new DatabaseSync(file);
try {
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('BEGIN');
  db.exec(fs.readFileSync(path.join(dir, 'schema.sql'), 'utf8'));
  db.exec(fs.readFileSync(path.join(dir, 'seed.sql'), 'utf8'));
  db.exec('COMMIT');
  const n = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
  console.log(`Wrote database${path.sep}table-book.db: ${n('restaurants')} restaurants, ${n('restaurant_tables')} tables, ${n('menu_items')} menu items`);
} catch (e) {
  db.close();
  fs.rmSync(file, { force: true });
  throw e;
}
db.close();
