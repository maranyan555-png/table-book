'use strict';
// Table-Book server (Node.js 22.5+, no dependencies): the site, its API and the SQLite database.
// Usage:  npm start            (http://localhost:3000)
//         PORT=8080 npm start  (another port; HOST=0.0.0.0 to accept connections from other devices)
// Data is kept in database/table-book.db (created on first start). The API lives in server/app.js.
const http = require('http');
const fs = require('fs');
const path = require('path');

// --db=path/to/file.db uses another database file (e.g. for tests); default database/table-book.db
const dbArg = process.argv.find((a) => a.startsWith('--db='));

let app;
try {
  app = require('./server/app').create({ dbFile: dbArg ? path.resolve(dbArg.slice(5)) : undefined });
} catch (e) {
  if (e && e.code === 'ERR_UNKNOWN_BUILTIN_MODULE') {
    console.error('Table-Book needs Node.js 22.5 or newer (built-in SQLite). Installed: ' + process.version);
    process.exit(1);
  }
  throw e;
}

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || 'localhost';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};
// Browser scripts that only the server runs now: config.js holds the admin password hash
const SERVER_ONLY = new Set(['js/config.js', 'js/db.js', 'js/seed.js', 'js/api.js']);

function send(res, status, body = '', headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''); } catch { return send(res, 400); }

  try {
    if (await app.handle(req, res, rel)) return;
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, '');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '', { Allow: 'GET, HEAD' });
  // /admin/ -> /admin, so the page's relative css/js paths keep resolving from the site root
  if (rel === 'admin/') return send(res, 302, '', { Location: '/admin' });
  // /admin opens the site; the app then shows the admin panel
  if (rel === '' || rel === 'admin') rel = 'index.html';

  // Only the site itself is public: the page, its css/js and the built file (not server, database or tooling files)
  const file = path.resolve(ROOT, rel);
  const type = MIME[path.extname(file).toLowerCase()];
  const publicFile = rel === 'index.html' || /^(css|js|dist)\//.test(rel);
  const hidden = rel.split('/').some((part) => part.startsWith('.'));
  if (!file.startsWith(ROOT + path.sep) || !publicFile || hidden || !type || SERVER_ONLY.has(rel)) return send(res, 404, 'Not found');

  fs.readFile(file, (err, data) => {
    if (err) return send(res, err.code === 'ENOENT' || err.code === 'EISDIR' ? 404 : 500, 'Not found');
    send(res, 200, req.method === 'HEAD' ? '' : data, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  });
});

server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.error(`Port ${PORT} is already in use: Table-Book (or another program) is probably running already.`);
  console.error(`Open http://localhost:${PORT}/ , stop the other server with Ctrl+C, or use another port:`);
  console.error(process.platform === 'win32' ? '  $env:PORT=3001; npm start      (PowerShell)' : `  PORT=3001 npm start`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  if (app.store.imported) console.log(`Loaded the data from ${path.relative(ROOT, app.store.dataFile)} (it was newer than the database).`);
  console.log(`Table-Book: http://${HOST}:${PORT}/  (database: ${path.relative(ROOT, app.store.file)})  (Ctrl+C to stop)`);
});
