'use strict';
// Table-Book server (Node.js 22.5+, no runtime dependencies): the site, its API and the SQLite database.
// The site is the React app in ../frontend, built into frontend/dist by Vite (`npm run build` in frontend/).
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
// The React site, built by `npm run build` (Vite) in frontend/ — only these files are public
const DIST = path.join(ROOT, '..', 'frontend', 'dist');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || 'localhost';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.woff2': 'font/woff2',
};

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

  // A file of the built site (dist/assets/…): file names carry a content hash, so they can be cached for good
  const hidden = rel.split('/').some((part) => part.startsWith('.'));
  const ext = path.extname(rel).toLowerCase();
  if (ext) {
    const file = path.resolve(DIST, rel);
    if (!file.startsWith(DIST + path.sep) || hidden || !MIME[ext]) return send(res, 404, 'Not found');
    return fs.readFile(file, (err, data) => {
      if (err) return send(res, err.code === 'ENOENT' || err.code === 'EISDIR' ? 404 : 500, 'Not found');
      const cache = rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
      send(res, 200, req.method === 'HEAD' ? '' : data, { 'Content-Type': MIME[ext], 'Cache-Control': cache });
    });
  }

  // Any page address (/, /r/3, /admin/users, …): the React app, which shows the right page itself
  fs.readFile(path.join(DIST, 'index.html'), (err, data) => {
    if (err) {
      return send(res, 503, 'The site is not built yet. In the frontend folder run:  npm install  and  npm run build  (or use npm run dev: http://localhost:5173).',
        { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    send(res, 200, req.method === 'HEAD' ? '' : data, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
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
