'use strict';
// Delivery cart: dishes from ONE restaurant, kept in this browser until the order is placed.
// Stores only ids and quantities; the API re-reads names and prices when the order is created.
(function (TB) {
  const KEY = 'tablebook.cart';
  const listeners = new Set();

  function read() {
    try {
      const c = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (c && c.restaurantId && c.items && typeof c.items === 'object') return c;
    } catch { /* ignore */ }
    return { restaurantId: null, items: {} };
  }
  function write(c) {
    try {
      if (c.restaurantId && Object.keys(c.items).length) localStorage.setItem(KEY, JSON.stringify(c));
      else localStorage.removeItem(KEY);
    } catch { /* storage unavailable */ }
    listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  }

  const get = () => read();
  const count = () => Object.values(read().items).reduce((n, q) => n + q, 0);

  // Sets the quantity of a dish (0 removes it). Returns false if the cart holds another restaurant's dishes.
  function setQty(restaurantId, menuId, qty) {
    const c = read();
    if (c.restaurantId && c.restaurantId !== restaurantId && Object.keys(c.items).length) return false;
    c.restaurantId = restaurantId;
    qty = Math.max(0, Math.min(TB.api.MAX_QTY, Math.floor(qty)));
    if (qty) c.items[menuId] = qty; else delete c.items[menuId];
    write(c);
    return true;
  }

  function clear() { write({ restaurantId: null, items: {} }); }
  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // Cart changed in another tab
  window.addEventListener('storage', (e) => { if (e.key === KEY) listeners.forEach((fn) => fn()); });

  TB.cart = { get, count, setQty, clear, subscribe };
})(window.TB);
