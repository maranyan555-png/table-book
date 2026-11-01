'use strict';
// Static server for Table-Book (Node.js, no dependencies).
// Usage:  npm start            (http://localhost:3000)
//         PORT=8080 npm start  (another port; HOST=0.0.0.0 to accept connections from other devices)
const http = require('http');
const fs = require('fs');
const path = require('path');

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

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '', { Allow: 'GET, HEAD' });
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''); } catch { return send(res, 400); }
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

server.listen(PORT, HOST, () => console.log(`Table-Book: http://${HOST}:${PORT}/  (Ctrl+C to stop)`));
