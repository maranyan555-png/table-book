'use strict';
// Initial data created on first run. The catalogue starts empty: the first account registered
// becomes the administrator and adds venues and tables from the admin panel.
// To ship demo venues, add entries to RESTAURANTS in the shape below.
(function (TB) {
  // { name, city, cuisine: [..], address, description, image, avgCheck, phone, open, close, tables: [[seats, zone], ..] }
  const RESTAURANTS = [];

  TB.seed = function seed(state) {
    const now = new Date().toISOString();
    RESTAURANTS.forEach((r, i) => {
      const id = 'r_seed' + (i + 1);
      const { tables, ...rest } = r;
      state.restaurants.push({ id, ...rest, slotMinutes: 30, durationMin: 120, active: true, createdAt: now });
      tables.forEach(([seats, zone], j) => {
        state.tables.push({ id: `t_seed${i + 1}_${j + 1}`, restaurantId: id, label: String(j + 1), seats, zone, active: true });
      });
    });
  };
})(window.TB);
