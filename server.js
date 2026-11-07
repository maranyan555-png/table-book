'use strict';
// Server for Table-Book (Node.js, no dependencies): the site's files + the data API backed by
// the SQLite database data/table-book.db (see server/store.js).
// Usage:  npm start            (http://localhost:3000)
//         PORT=8080 npm start  (another port; HOST=0.0.0.0 to accept connections from other devices)
const http = require('http');
const fs = require('fs');
const path = require('path');
const store = require('./server/store');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || 'localhost';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};

function send(res, status, body = '', headers = {}) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}

const MAX_BODY = 50 * 1024 * 1024; // the data includes uploaded venue photos
const json = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });

// ---------- data API ----------
//   GET /api/rev    -> { rev }          (cheap check whether anything changed)
//   GET /api/state  -> { rev, state }   (state is null while the database is still empty)
//   PUT /api/state  { rev, state }      -> 200 { rev }  or  409 { rev, state } when someone saved first
function api(req, res, route) {
  if (route === 'rev' && req.method === 'GET') return json(res, 200, { rev: store.getRev() });
  if (route !== 'state') return json(res, 404, { error: 'not_found' });
  if (req.method === 'GET') return json(res, 200, store.read());
  if (req.method !== 'PUT') return json(res, 405, { error: 'method_not_allowed' });
  // Only the site's own pages may save (blocks other websites open in the same browser)
  const origin = req.headers.origin;
  if (origin && origin !== `http://${req.headers.host}`) return json(res, 403, { error: 'forbidden' });

  let size = 0;
  const chunks = [];
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY) { json(res, 413, { error: 'too_large' }); req.destroy(); } else chunks.push(c);
  });
  req.on('end', () => {
    if (res.writableEnded) return;
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(res, 400, { error: 'bad_json' }); }
    if (!body || !Number.isInteger(body.rev) || !body.state || typeof body.state !== 'object') return json(res, 400, { error: 'bad_request' });
    try {
      const result = store.write(body.rev, body.state);
      if (result.conflict) return json(res, 409, { rev: result.rev, state: result.state });
      json(res, 200, { rev: result.rev });
    } catch (err) {
      console.error('Saving to the database failed:', err);
      json(res, 500, { error: 'db_error' });
    }
  });
}

const server = http.createServer((req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''); } catch { return send(res, 400); }
  if (rel.startsWith('api/')) return api(req, res, rel.slice(4));
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '', { Allow: 'GET, HEAD' });
  // /admin/ -> /admin, so the page's relative css/js paths keep resolving from the site root
  if (rel === 'admin/') return send(res, 302, '', { Location: '/admin' });
  // /admin opens the site; the app then shows the admin panel
  if (rel === '' || rel === 'admin') rel = 'index.html';

  // Only the site itself is public: the page, its css/js and the built file (not server or tooling files)
  const file = path.resolve(ROOT, rel);
  const type = MIME[path.extname(file).toLowerCase()];
  const publicFile = rel === 'index.html' || /^(css|js|dist)\//.test(rel);
  const hidden = rel.split('/').some((part) => part.startsWith('.'));
  if (!file.startsWith(ROOT + path.sep) || !publicFile || hidden || !type) return send(res, 404, 'Not found');

  fs.readFile(file, (err, data) => {
    if (err) return send(res, err.code === 'ENOENT' || err.code === 'EISDIR' ? 404 : 500, 'Not found');
    send(res, 200, req.method === 'HEAD' ? '' : data, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Table-Book: http://${HOST}:${PORT}/  (Ctrl+C to stop)`);
  console.log(`Database:   ${store.DB_FILE}`);
});
