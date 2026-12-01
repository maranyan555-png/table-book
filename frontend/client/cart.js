// Delivery cart: dishes from ONE restaurant, until the order is placed.
// Stores only ids and quantities; the API re-reads names and prices when the order is created.
//  - Guest (not signed in): kept only in this page's memory, so a page refresh empties it.
//  - Signed-in user: kept in this browser per account (localStorage), so it survives a refresh and
//    one account never sees another's cart. A guest's cart moves to the account on sign-in;
//    signing out empties it. The session calls setUser() whenever it learns who is signed in.
import { useSyncExternalStore } from 'react';
import { api } from './api';

const PREFIX = 'tablebook.cart.';
const empty = () => ({ restaurantId: null, items: {} });
const listeners = new Set();
let userId = null;
let guest = empty();
let version = 0;

// Carts saved before they were per account
try { localStorage.removeItem('tablebook.cart'); } catch { /* ignore */ }

const valid = (c) => c && c.restaurantId && c.items && typeof c.items === 'object';
const hasItems = (c) => valid(c) && Object.keys(c.items).length > 0;

function read() {
  if (!userId) return JSON.parse(JSON.stringify(guest));
  try {
    const c = JSON.parse(localStorage.getItem(PREFIX + userId) || 'null');
    if (valid(c)) return c;
  } catch { /* ignore */ }
  return empty();
}
function notify() {
  version++;
  listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
}
function write(c) {
  if (!userId) guest = hasItems(c) ? c : empty();
  else {
    try {
      if (hasItems(c)) localStorage.setItem(PREFIX + userId, JSON.stringify(c));
      else localStorage.removeItem(PREFIX + userId);
    } catch { /* storage unavailable */ }
  }
  notify();
}

const get = () => read();
const count = () => Object.values(read().items).reduce((n, q) => n + q, 0);

// Sets the quantity of a dish (0 removes it). Returns false if the cart holds another restaurant's dishes.
function setQty(restaurantId, menuId, qty) {
  const c = read();
  if (c.restaurantId && c.restaurantId !== restaurantId && Object.keys(c.items).length) return false;
  c.restaurantId = restaurantId;
  qty = Math.max(0, Math.min(api.MAX_QTY || 99, Math.floor(qty)));
  if (qty) c.items[menuId] = qty; else delete c.items[menuId];
  write(c);
  return true;
}

function clear() { write(empty()); }
function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// Who is signed in (user id, or null for a guest)
function setUser(id) {
  id = id || null;
  if (id === userId) return;
  const carried = !userId && hasItems(guest) ? guest : null; // guest → signing in: keep what was picked
  userId = id;
  guest = empty();
  if (userId && carried && !hasItems(read())) write(carried);
  else notify();
}

// Cart changed in another tab of the same account
window.addEventListener('storage', (e) => { if (userId && e.key === PREFIX + userId) notify(); });

export const cart = { get, count, setQty, clear, subscribe, setUser };

// The cart in a component; re-renders when it changes
export function useCart() {
  useSyncExternalStore(subscribe, () => version);
  return read();
}
