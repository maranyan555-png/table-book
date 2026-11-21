'use strict';
// Builds postman/table-book.postman_collection.json from js/routes.js: one request per route, with
// example bodies. Import it in Postman (File → Import). Login / registration save the token in the
// collection variable {{token}}, which every request sends as "Authorization: Bearer {{token}}".
// Usage:  npm run postman
const fs = require('fs');
const path = require('path');
const { ROUTES } = require('../js/routes');

const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
// Example input per function (the rest need none)
const EXAMPLES = {
  register: { body: { name: 'Postman Test', email: 'postman@example.test', phone: '+37491000099', password: 'testpass-123' } },
  confirmRegistration: { body: { code: '123456' } },
  login: { body: { email: 'postman@example.test', password: 'testpass-123' } },
  updateProfile: { body: { name: 'Postman Test', phone: '+37491000099' } },
  listRestaurants: { query: { q: '', city: 'yerevan', cuisine: '' } },
  getRestaurant: { params: { id: 'r_seed3' } },
  slots: { params: { id: 'r_seed3' }, query: { date: tomorrow, guests: '2' } },
  tablesAt: { params: { id: 'r_seed3' }, query: { date: tomorrow, time: '19:00', guests: '2' } },
  menu: { params: { id: 'r_seed3' } },
  createBooking: { body: { restaurantId: 'r_seed3', tableId: 't_seed3_2', date: tomorrow, time: '19:00', guests: 2, name: 'Postman Test', phone: '+37491000099', note: '' } },
  getBooking: { params: { id: '{{bookingId}}' } },
  cancelBooking: { params: { id: '{{bookingId}}' } },
  createOrder: { body: { restaurantId: 'r_seed3', items: [{ id: 'm_seed3_1', qty: 2 }], name: 'Postman Test', phone: '+37491000099', address: 'Աբովյան 10', note: '', payment: 'cash' } },
  getOrder: { params: { id: '{{orderId}}' } },
  cancelOrder: { params: { id: '{{orderId}}' } },
  sendMessage: { body: { name: 'Postman Test', email: 'postman@example.test', phone: '', message: 'Բարև, սա փորձնական հաղորդագրություն է։' } },
  'admin.getRestaurant': { params: { id: 'r_seed3' } },
  'admin.saveRestaurant': { body: { name: 'Նոր վայր', city: 'yerevan', cuisine: ['armenian'], address: 'Աբովյան 1', description: '', image: '', avgCheck: 5000, phone: '+37410000000', open: '10:00', close: '22:00', slotMinutes: 30, durationMin: 120, active: true, delivery: true, cancelFee: 0 }, params: { id: 'r_seed3' } },
  'admin.deleteRestaurant': { params: { id: '{{restaurantId}}' } },
  'admin.tables': { params: { id: 'r_seed3' } },
  'admin.saveTable': { body: { label: '10', seats: 4, zone: 'hall', active: true }, params: { id: 'r_seed3' } },
  'admin.deleteTable': { params: { id: '{{tableId}}' } },
  'admin.menu': { params: { id: 'r_seed3' } },
  'admin.saveMenuItem': { body: { name: 'Նոր ուտեստ', category: 'Աղանդեր', description: '', price: 1500, available: true }, params: { id: 'r_seed3' } },
  'admin.deleteMenuItem': { params: { id: '{{menuItemId}}' } },
  'admin.bookings': { query: { restaurantId: '', date: '', status: '', q: '' } },
  'admin.setBookingStatus': { params: { id: '{{bookingId}}' }, body: { status: 'completed' } },
  'admin.users': { query: { q: '' } },
  'admin.setUserBlocked': { params: { id: '{{userId}}' }, body: { blocked: true } },
  'admin.deleteUser': { params: { id: '{{userId}}' } },
  'admin.penalties': { query: { status: 'unpaid' } },
  'admin.setPenaltyStatus': { params: { id: '{{penaltyId}}' }, body: { status: 'paid' } },
  'admin.orders': { query: { restaurantId: '', status: '', q: '' } },
  'admin.setOrderStatus': { params: { id: '{{orderId}}' }, body: { status: 'preparing' } },
  'admin.setMessageStatus': { params: { id: '{{messageId}}' }, body: { status: 'read' } },
  'admin.deleteMessage': { params: { id: '{{messageId}}' } },
};
// PUT routes for an existing item use the item's id from the URL
const UPDATE_IDS = { '/admin/tables/:id': '{{tableId}}', '/admin/menu/:id': '{{menuItemId}}' };

// Saves the token returned by login / registration into {{token}}
const SAVE_TOKEN = [
  'const body = pm.response.json();',
  "if (body.token) { pm.collectionVariables.set('token', body.token); console.log('token saved'); }",
];

function item(route) {
  const ex = EXAMPLES[route.fn] || {};
  const params = { ...(ex.params || {}) };
  if (UPDATE_IDS[route.path]) params.id = UPDATE_IDS[route.path];
  const segs = route.path.replace(/:(\w+)/g, (_, n) => params[n] || `{{${n}}}`).split('/').filter(Boolean);
  const query = Object.entries(ex.query || {}).map(([key, value]) => ({ key, value: String(value) }));
  const hasBody = route.method !== 'GET' && route.method !== 'DELETE';
  const raw = ['{{baseUrl}}', 'api', ...segs].join('/') + (query.length ? '?' + query.map((q) => `${q.key}=${q.value}`).join('&') : '');
  const request = {
    method: route.method,
    header: hasBody ? [{ key: 'Content-Type', value: 'application/json' }] : [],
    url: { raw, host: ['{{baseUrl}}'], path: ['api', ...segs], ...(query.length ? { query } : {}) },
    description: `${route.fn}()`,
  };
  if (hasBody) request.body = { mode: 'raw', raw: JSON.stringify(ex.body || {}, null, 2), options: { raw: { language: 'json' } } };
  const out = { name: `${route.method} /api${route.path}`, request };
  if (route.fn === 'login' || route.fn === 'confirmRegistration') out.event = [{ listen: 'test', script: { type: 'text/javascript', exec: SAVE_TOKEN } }];
  return out;
}

const groups = [
  ['Account', (r) => r.path.startsWith('/auth') || r.path === '/me' || r.path.startsWith('/me/')],
  ['Restaurants', (r) => r.path.startsWith('/restaurants')],
  ['Bookings', (r) => r.path.startsWith('/bookings')],
  ['Orders', (r) => r.path.startsWith('/orders')],
  ['Contact', (r) => r.path.startsWith('/messages')],
  ['Admin', (r) => r.path.startsWith('/admin')],
];
const collection = {
  info: {
    name: 'Table-Book API',
    description: 'Generated from js/routes.js (npm run postman). Run "POST /api/auth/login" first: it saves the token in {{token}}.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:3000' },
    { key: 'token', value: '' },
    ...['bookingId', 'orderId', 'restaurantId', 'tableId', 'menuItemId', 'userId', 'penaltyId', 'messageId'].map((key) => ({ key, value: '' })),
  ],
  item: groups.map(([name, test]) => ({ name, item: ROUTES.filter(test).map(item) })),
};
const covered = collection.item.reduce((n, g) => n + g.item.length, 0);
if (covered !== ROUTES.length) throw new Error(`Some routes are in no group: ${covered} of ${ROUTES.length}`);

const file = path.join(__dirname, '..', 'postman', 'table-book.postman_collection.json');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, JSON.stringify(collection, null, 2) + '\n');
console.log(`Wrote ${path.relative(path.join(__dirname, '..'), file)} (${ROUTES.length} requests)`);
