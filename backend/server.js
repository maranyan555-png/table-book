'use strict';
// Table-Book server (Node.js 22.5+, no runtime dependencies): the site, its API and the SQLite database.
// The site is the React app in ../frontend, built into frontend/dist by Vite (`npm run build` in frontend/).
// Usage:  npm start            (http://localhost:3000)
//         PORT=8080 npm start  (another port; HOST=0.0.0.0 to accept connections from other devices)
// Data is kept in database/table-book.db (created on first start). The API lives in server/app.js.
const http = require('http');
const fs = require('fs');
const path = require('path');

// Եղանակի կոորդինատները (Երևան) և պատասխանի պահման ժամանակը (10 րոպե)
const WEATHER_LAT = 40.18;
const WEATHER_LON = 44.51;
const WEATHER_CACHE_MS = 10 * 60 * 1000;
// Կանխատեսման պահման ժամանակը (1 ժամ) և քանի օր առաջ է տալիս Open-Meteo-ն (7 օր)
const FORECAST_CACHE_MS = 60 * 60 * 1000;
const FORECAST_DAYS = 7;
// Վայրի հասցեի կոորդինատների պահման ժամանակը (24 ժամ) և Nominatim-ի հարցումների նվազագույն ընդմիջումը (1 հարցում վայրկյանում)
const LOCATION_CACHE_MS = 24 * 60 * 60 * 1000;
const NOMINATIM_GAP_MS = 1100;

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

// ---------- GET /api/weather: the current weather in Yerevan from Open-Meteo (no key, no login) ----------
const WEATHER_URL = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_LAT}&longitude=${WEATHER_LON}`
  + '&current=temperature_2m,weather_code&timezone=Asia%2FYerevan';
function weatherText(code) {
  if (code === 0) return 'Պարզ';
  if (code === 1) return 'Հիմնականում պարզ';
  if (code === 2) return 'Մասամբ ամպամած';
  if (code === 3) return 'Ամպամած';
  if (code === 45 || code === 48) return 'Մառախուղ';
  if (code >= 51 && code <= 57) return 'Մանր անձրև';
  if (code >= 61 && code <= 67) return 'Անձրև';
  if (code >= 71 && code <= 77) return 'Ձյուն';
  if (code >= 80 && code <= 82) return 'Տեղատարափ';
  if (code >= 85 && code <= 86) return 'Ձյան տեղումներ';
  if (code >= 95 && code <= 99) return 'Ամպրոպ';
  return 'Անհայտ եղանակ';
}
let weatherCache = null; // { data, at }: the last successful answer (errors are never kept)
async function sendWeather(res) {
  const json = (status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  // Պահված պատասխանը տալիս ենք, եթե այն 10 րոպեից հին չէ (Open-Meteo-ին նոր հարցում չենք ուղարկում)
  if (weatherCache && Date.now() - weatherCache.at < WEATHER_CACHE_MS) return json(200, weatherCache.data);
  console.log('Open-Meteo հարցում');
  try {
    // 5 վայրկյանից ավելի չենք սպասում Open-Meteo-ի պատասխանին
    const r = await fetch(WEATHER_URL, { signal: AbortSignal.timeout(5000) });
    if (r.status !== 200) throw Object.assign(new Error('HTTP ' + r.status), { reason: 'HTTP ' + r.status });
    const body = await r.json();
    const cur = body && body.current;
    if (!cur || typeof cur.temperature_2m !== 'number' || typeof cur.weather_code !== 'number') {
      throw Object.assign(new Error('no data'), { reason: 'պատասխանում չկա current.temperature_2m կամ current.weather_code' });
    }
    const data = { temperature: Math.round(cur.temperature_2m), text: weatherText(cur.weather_code), updatedAt: cur.time };
    weatherCache = { data, at: Date.now() };
    return json(200, data);
  } catch (e) {
    console.log('Open-Meteo սխալ', e.reason || e.name);
    // Open-Meteo-ն հասանելի չէ կամ տվյալները պակաս են. 502, սերվերը շարունակում է աշխատել
    return json(502, { error: 'Եղանակի տվյալները հիմա հասանելի չեն' });
  }
}

// ---------- GET /api/weather/forecast: the next 7 days → { days: [{ date, max, min, text }, …] } ----------
// ----------     …/forecast?date=YYYY-MM-DD: one of those days → { date, max, min, text } (for booking) ----------
const FORECAST_URL = `https://api.open-meteo.com/v1/forecast?latitude=${WEATHER_LAT}&longitude=${WEATHER_LON}`
  + `&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=${FORECAST_DAYS}&timezone=Asia%2FYerevan`;
let forecastCache = null; // { days: { 'YYYY-MM-DD': { max, min, code } }, at }: one answer covers all the days (errors are never kept)
async function sendForecast(res, date) {
  const json = (status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json(400, { error: 'Ամսաթիվը պետք է լինի date=YYYY-MM-DD' });
  // Պահված կանխատեսումը տալիս ենք, եթե այն 1 ժամից հին չէ (Open-Meteo-ին նոր հարցում չենք ուղարկում)
  if (!forecastCache || Date.now() - forecastCache.at >= FORECAST_CACHE_MS) {
    console.log('Open-Meteo կանխատեսման հարցում');
    try {
      // 5 վայրկյանից ավելի չենք սպասում Open-Meteo-ի պատասխանին
      const r = await fetch(FORECAST_URL, { signal: AbortSignal.timeout(5000) });
      if (r.status !== 200) throw Object.assign(new Error('HTTP ' + r.status), { reason: 'HTTP ' + r.status });
      const body = await r.json();
      const d = body && body.daily;
      if (!d || !Array.isArray(d.time) || !Array.isArray(d.temperature_2m_max) || !Array.isArray(d.temperature_2m_min) || !Array.isArray(d.weather_code)) {
        throw Object.assign(new Error('no data'), { reason: 'պատասխանում չկա daily.time / temperature_2m_max / temperature_2m_min / weather_code' });
      }
      const days = {};
      d.time.forEach((day, i) => {
        if (typeof d.temperature_2m_max[i] === 'number' && typeof d.temperature_2m_min[i] === 'number' && typeof d.weather_code[i] === 'number') {
          days[day] = { max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], code: d.weather_code[i] };
        }
      });
      forecastCache = { days, at: Date.now() };
    } catch (e) {
      console.log('Open-Meteo սխալ', e.reason || e.name);
      // Open-Meteo-ն հասանելի չէ կամ տվյալները պակաս են. 502, սերվերը շարունակում է աշխատել
      return json(502, { error: 'Եղանակի տվյալները հիմա հասանելի չեն' });
    }
  }
  const view = (d, x) => ({ date: d, max: Math.round(x.max), min: Math.round(x.min), text: weatherText(x.code) });
  if (!date) return json(200, { days: Object.entries(forecastCache.days).map(([d, x]) => view(d, x)) });
  const day = forecastCache.days[date];
  if (!day) return json(404, { error: 'Այս օրվա կանխատեսում չկա' }); // more than FORECAST_DAYS ahead, or in the past
  return json(200, view(date, day));
}

// ---------- GET /api/restaurants/:id/location: a venue's address on the map, from OpenStreetMap Nominatim ----------
// Nominatim's usage policy: at most 1 request per second, a User-Agent naming the app, results kept (not asked again).
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=am&q=';
const CITY_NAMES = { yerevan: 'Yerevan', gyumri: 'Gyumri', vanadzor: 'Vanadzor', dilijan: 'Dilijan', sevan: 'Sevan', jermuk: 'Jermuk', tsaghkadzor: 'Tsaghkadzor' };
const locationCache = new Map(); // address → { data, at }: found places and "not found" (errors are never kept)
let nominatimQueue = Promise.resolve(); // one request at a time, NOMINATIM_GAP_MS apart
function nominatim(q) {
  const run = nominatimQueue.then(async () => {
    console.log('Nominatim հարցում');
    try {
      // 5 վայրկյանից ավելի չենք սպասում Nominatim-ի պատասխանին
      const r = await fetch(NOMINATIM_URL + encodeURIComponent(q), {
        headers: { 'User-Agent': 'Table-Book/2.0 (table booking site)', 'Accept-Language': 'hy' },
        signal: AbortSignal.timeout(5000),
      });
      if (r.status !== 200) throw Object.assign(new Error('HTTP ' + r.status), { reason: 'HTTP ' + r.status });
      const list = await r.json();
      if (!Array.isArray(list)) throw Object.assign(new Error('bad data'), { reason: 'պատասխանը ցանկ չէ' });
      return list[0] || null;
    } finally {
      await new Promise((ok) => setTimeout(ok, NOMINATIM_GAP_MS));
    }
  });
  nominatimQueue = run.catch(() => {});
  return run;
}
async function sendLocation(res, idOrNumber) {
  const json = (status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  const r = app.db.get().restaurants.find((x) => x.id === idOrNumber || String(x.number) === idOrNumber);
  if (!r) return json(404, { error: 'not_found' });
  // "Աբովյան փ. 12" → "Աբովյան 12": Nominatim finds the house only without the abbreviations
  const street = String(r.address || '').replace(/\s*(փ\.|փողոց|պող\.|պողոտա)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const q = `${street}, ${CITY_NAMES[r.city] || r.city}, Armenia`;
  // Պահված պատասխանը տալիս ենք, եթե այն 24 ժամից հին չէ (Nominatim-ին նոր հարցում չենք ուղարկում)
  const cached = locationCache.get(q);
  if (cached && Date.now() - cached.at < LOCATION_CACHE_MS) {
    return cached.data ? json(200, cached.data) : json(404, { error: 'not_found' });
  }
  try {
    const place = await nominatim(q);
    const data = place ? { lat: Number(place.lat), lon: Number(place.lon), name: place.display_name } : null;
    locationCache.set(q, { data, at: Date.now() });
    return data ? json(200, data) : json(404, { error: 'not_found' });
  } catch (e) {
    console.log('Nominatim սխալ', e.reason || e.name);
    // Nominatim-ը հասանելի չէ. 502, սերվերը շարունակում է աշխատել
    return json(502, { error: 'Քարտեզի տվյալները հիմա հասանելի չեն' });
  }
}

const server = http.createServer(async (req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, ''); } catch { return send(res, 400); }

  if (rel === 'api/weather' && req.method === 'GET') return sendWeather(res);
  if (rel === 'api/weather/forecast' && req.method === 'GET') return sendForecast(res, new URL(req.url, 'http://x').searchParams.get('date'));
  const loc = req.method === 'GET' && rel.match(/^api\/restaurants\/([\w-]{1,64})\/location$/);
  if (loc) return sendLocation(res, loc[1]);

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
