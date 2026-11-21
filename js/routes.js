'use strict';
// REST routes of the API: one HTTP method + path for every function of js/api.js.
// Shared by the server (server/app.js routes requests with it) and the browser (js/remote.js builds
// requests with it), so the two can never disagree. All paths are under /api.
//   method, path   ":id" is a path parameter
//   fn             the js/api.js function ("admin.x" for admin functions)
//   args(req)      request { params, query, body } → the function's arguments (server)
//   req(args)      the function's arguments → { params, query, body } (browser)
//   when(args)     for functions with two routes (create vs update): which one these arguments use
//   status         HTTP status on success (default 200)
(function (define) {
  const none = { args: () => [], req: () => ({}) };
  const body = { args: (r) => [r.body], req: (a) => ({ body: a[0] || {} }) };
  const query = { args: (r) => [r.query], req: (a) => ({ query: a[0] || {} }) };
  const id = { args: (r) => [r.params.id], req: (a) => ({ params: { id: a[0] } }) };
  const num = (v) => (v === undefined || v === '' ? undefined : Number(v));
  const withoutId = (o) => { const c = { ...(o || {}) }; delete c.id; return c; };
  // PUT /…/:id/status { status }  ↔  fn(id, status)
  const idAnd = (key, cast = (v) => v) => ({
    args: (r) => [r.params.id, cast(r.body[key])],
    req: (a) => ({ params: { id: a[0] }, body: { [key]: a[1] } }),
  });

  const R = (method, path, fn, io = none, extra = {}) => ({ method, path, fn, ...io, ...extra });
  const ROUTES = [
    // ----- account -----
    R('POST', '/auth/register', 'register', body),
    R('POST', '/auth/register/confirm', 'confirmRegistration',
      { args: (r) => [r.body.code], req: (a) => ({ body: { code: a[0] } }) }),
    R('POST', '/auth/register/resend', 'resendCode'),
    R('DELETE', '/auth/register', 'cancelRegistration'),
    R('POST', '/auth/login', 'login', body),
    R('POST', '/auth/logout', 'logout'),
    R('GET', '/me', 'me'),
    R('PUT', '/me', 'updateProfile', body),
    R('GET', '/me/bookings', 'myBookings'),
    R('GET', '/me/orders', 'myOrders'),
    R('GET', '/me/penalties', 'myPenalties'),

    // ----- restaurants -----
    R('GET', '/restaurants', 'listRestaurants', query),
    R('GET', '/restaurants/filters', 'filters'),
    R('GET', '/restaurants/:id', 'getRestaurant', id),
    R('GET', '/restaurants/:id/slots', 'slots', {
      args: (r) => [r.params.id, r.query.date, num(r.query.guests)],
      req: (a) => ({ params: { id: a[0] }, query: { date: a[1], guests: a[2] } }),
    }),
    R('GET', '/restaurants/:id/tables', 'tablesAt', {
      args: (r) => [r.params.id, r.query.date, r.query.time, num(r.query.guests)],
      req: (a) => ({ params: { id: a[0] }, query: { date: a[1], time: a[2], guests: a[3] } }),
    }),
    R('GET', '/restaurants/:id/menu', 'menu', id),

    // ----- bookings, orders, contact -----
    R('POST', '/bookings', 'createBooking', body, { status: 201 }),
    R('GET', '/bookings/:id', 'getBooking', id),
    R('POST', '/bookings/:id/cancel', 'cancelBooking', id),
    R('POST', '/orders', 'createOrder', body, { status: 201 }),
    R('GET', '/orders/:id', 'getOrder', id),
    R('POST', '/orders/:id/cancel', 'cancelOrder', id),
    R('POST', '/messages', 'sendMessage', body, { status: 201 }),

    // ----- admin -----
    R('GET', '/admin/stats', 'admin.stats'),
    R('GET', '/admin/restaurants', 'admin.restaurants'),
    R('POST', '/admin/restaurants', 'admin.saveRestaurant',
      { args: (r) => [withoutId(r.body)], req: (a) => ({ body: a[0] }) }, { when: (a) => !a[0].id, status: 201 }),
    R('GET', '/admin/restaurants/:id', 'admin.getRestaurant', id),
    R('PUT', '/admin/restaurants/:id', 'admin.saveRestaurant',
      { args: (r) => [{ ...r.body, id: r.params.id }], req: (a) => ({ params: { id: a[0].id }, body: withoutId(a[0]) }) }, { when: (a) => !!a[0].id }),
    R('DELETE', '/admin/restaurants/:id', 'admin.deleteRestaurant', id),

    R('GET', '/admin/restaurants/:id/tables', 'admin.tables', id),
    R('POST', '/admin/restaurants/:id/tables', 'admin.saveTable',
      { args: (r) => [{ ...withoutId(r.body), restaurantId: r.params.id }], req: (a) => ({ params: { id: a[0].restaurantId }, body: a[0] }) },
      { when: (a) => !a[0].id, status: 201 }),
    R('PUT', '/admin/tables/:id', 'admin.saveTable',
      { args: (r) => [{ ...r.body, id: r.params.id }], req: (a) => ({ params: { id: a[0].id }, body: withoutId(a[0]) }) }, { when: (a) => !!a[0].id }),
    R('DELETE', '/admin/tables/:id', 'admin.deleteTable', id),

    R('GET', '/admin/restaurants/:id/menu', 'admin.menu', id),
    R('POST', '/admin/restaurants/:id/menu', 'admin.saveMenuItem',
      { args: (r) => [{ ...withoutId(r.body), restaurantId: r.params.id }], req: (a) => ({ params: { id: a[0].restaurantId }, body: a[0] }) },
      { when: (a) => !a[0].id, status: 201 }),
    R('PUT', '/admin/menu/:id', 'admin.saveMenuItem',
      { args: (r) => [{ ...r.body, id: r.params.id }], req: (a) => ({ params: { id: a[0].id }, body: withoutId(a[0]) }) }, { when: (a) => !!a[0].id }),
    R('DELETE', '/admin/menu/:id', 'admin.deleteMenuItem', id),

    R('GET', '/admin/bookings', 'admin.bookings', query),
    R('PUT', '/admin/bookings/:id/status', 'admin.setBookingStatus', idAnd('status')),
    R('GET', '/admin/users', 'admin.users', query),
    R('PUT', '/admin/users/:id/blocked', 'admin.setUserBlocked', idAnd('blocked', (v) => v === true || v === 'true')),
    R('DELETE', '/admin/users/:id', 'admin.deleteUser', id),
    R('GET', '/admin/penalties', 'admin.penalties', query),
    R('PUT', '/admin/penalties/:id/status', 'admin.setPenaltyStatus', idAnd('status')),
    R('GET', '/admin/orders', 'admin.orders', query),
    R('PUT', '/admin/orders/:id/status', 'admin.setOrderStatus', idAnd('status')),
    R('GET', '/admin/messages', 'admin.messages'),
    R('PUT', '/admin/messages/:id/status', 'admin.setMessageStatus', idAnd('status')),
    R('DELETE', '/admin/messages/:id', 'admin.deleteMessage', id),
  ];

  // Path → regular expression with the parameter names
  ROUTES.forEach((r) => {
    const names = [];
    const re = r.path.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([\\w-]{1,64})'; });
    r.regex = new RegExp('^' + re + '$');
    r.paramNames = names;
  });

  // Error code (AppError) → HTTP status
  function statusOf(code) {
    if (code === 'unauthorized' || code === 'invalid_credentials') return 401;
    if (code === 'forbidden' || code === 'blocked') return 403;
    if (code === 'not_found') return 404;
    if (code === 'too_many_messages' || code === 'code_attempts') return 429;
    if (code === 'validation' || /_invalid$|_expired$|empty$|short$/.test(code)) return 400;
    if (code === 'storage_full') return 413;
    if (code === 'unknown') return 500;
    return 409; // a business rule refused it: table taken, already cancelled, …
  }

  define({ ROUTES, statusOf });
})((R) => {
  if (typeof module !== 'undefined' && module.exports) module.exports = R; // server (Node)
  else window.TB.routes = R; // browser
});
