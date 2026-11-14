'use strict';
// Administrator dashboard: overview, restaurants, tables, bookings, users.
(function (TB) {
  const { esc, t, fmt, ui } = TB;
  const U = TB.util;
  const A = () => TB.api.admin;
  TB.views = TB.views || {};

  const TABS = ['overview', 'restaurants', 'tables', 'bookings', 'menu', 'orders', 'penalties', 'messages', 'users'];

  TB.views.admin = async (ctx) => {
    const tab = TABS.includes(ctx.params[0]) ? ctx.params[0] : 'overview';
    ctx.main.innerHTML = `
      <div class="container section">
        <div class="page-head"><h1>${esc(t('admin.title'))}</h1></div>
        <nav class="tabs admin-tabs" aria-label="${esc(t('admin.title'))}">
          ${TABS.map((x) => `<a class="tab${x === tab ? ' active' : ''}" href="#/admin/${x}" ${x === tab ? 'aria-current="page"' : ''}>${esc(t('admin.tabs.' + x))}</a>`).join('')}
        </nav>
        <div id="adminBody"></div>
      </div>`;
    const body = document.getElementById('adminBody');
    const draw = () => SECTIONS[tab](ctx, body);
    // Any data change (this tab or another) refreshes the open section, so counts never go stale.
    // Batched: an action that saves and then redraws itself triggers only one extra redraw.
    let pending = 0;
    ctx.onData(() => {
      clearTimeout(pending);
      pending = setTimeout(() => { if (ctx.isCurrent()) draw().catch(() => {}); }, 50);
    });
    ctx.onCleanup(() => clearTimeout(pending));
    await draw();
  };

  // ---------- overview ----------
  async function overview(ctx, el) {
    const s = await A().stats();
    const stat = (label, v, cls = '') => `<div class="card stat ${cls}"><span class="muted small">${esc(label)}</span><strong>${esc(fmt.number(v))}</strong></div>`;
    el.innerHTML = `
      <div class="stats">
        ${stat(t('admin.stats.todayBookings'), s.todayBookings, 'stat-accent')}
        ${stat(t('admin.stats.newOrders'), s.newOrders, s.newOrders ? 'stat-accent' : '')}
        ${stat(t('admin.stats.newMessages'), s.newMessages, s.newMessages ? 'stat-accent' : '')}
        <div class="card stat"><span class="muted small">${esc(t('admin.stats.unpaidPenalties'))}</span><strong>${esc(fmt.money(s.unpaidPenalties))}</strong></div>
        ${stat(t('admin.stats.todayGuests'), s.todayGuests)}
        ${stat(t('admin.stats.upcoming'), s.upcoming)}
        ${stat(t('admin.stats.cancelled'), s.cancelled)}
        ${stat(t('admin.stats.restaurants'), s.restaurants)}
        ${stat(t('admin.stats.tables'), s.tables)}
        ${stat(t('admin.stats.users'), s.users)}
      </div>
      <div class="section-head"><h2>${esc(t('admin.nextBookings'))}</h2><a class="btn btn-ghost btn-sm" href="#/admin/bookings">${esc(t('admin.allBookings'))}</a></div>
      ${s.next.length ? bookingsTable(s.next, false) : ui.empty('📅', t('admin.noBookings'))}`;
  }

  // ---------- restaurants ----------
  async function restaurants(ctx, el) {
    const list = await A().restaurants();
    el.innerHTML = `
      <div class="section-head">
        <h2>${esc(t('admin.restaurants.title', { n: list.length }))}</h2>
        <button class="btn btn-primary btn-sm" id="addR">${ui.icon('plus')}${esc(t('admin.restaurants.add'))}</button>
      </div>
      <div class="admin-list">
        ${list.map((r) => `
          <div class="card admin-row">
            <div class="admin-thumb">${ui.img(r.image, r.name)}</div>
            <div class="admin-row-main">
              <strong>${esc(r.name)}</strong> ${r.active ? '' : `<span class="badge badge-cancelled">${esc(t('admin.hidden'))}</span>`}
              ${r.delivery ? `<span class="badge badge-confirmed">${esc(t('admin.menu.deliveryOn'))}</span>` : ''}
              <div class="muted small">${esc(t('city.' + r.city))} · ${esc(r.cuisine.map((c) => t('cuisine.' + c)).join(', '))} · ${esc(r.open)}–${esc(r.close)}</div>
              <div class="muted small">${esc(t('venue.tablesInfo', { n: r.tableCount, max: r.maxSeats }))} · ${esc(fmt.money(r.avgCheck))}${r.cancelFee ? ` · ${esc(t('admin.penalties.feeShort', { v: fmt.money(r.cancelFee) }))}` : ''}</div>
            </div>
            <div class="row-actions">
              <a class="btn btn-ghost btn-sm" href="#/admin/tables/${esc(r.id)}">${ui.icon('table')}${esc(t('admin.tabs.tables'))}</a>
              <a class="btn btn-ghost btn-sm" href="#/admin/menu/${esc(r.id)}">${ui.icon('plate')}${esc(t('admin.tabs.menu'))}</a>
              <button class="btn btn-ghost btn-sm" data-edit="${esc(r.id)}">${ui.icon('edit')}${esc(t('common.edit'))}</button>
              <button class="btn btn-danger-ghost btn-sm" data-del="${esc(r.id)}" aria-label="${esc(t('common.delete'))}">${ui.icon('trash')}</button>
            </div>
          </div>`).join('') || ui.empty('🍽', t('admin.restaurants.empty'))}
      </div>`;
    const redraw = () => restaurants(ctx, el);
    document.getElementById('addR').addEventListener('click', () => restaurantForm(null, redraw));
    el.querySelector('.admin-list').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-edit]');
      if (ed) return restaurantForm(await A().getRestaurant(ed.dataset.edit), redraw);
      const del = e.target.closest('[data-del]');
      if (del) {
        const ok = await ui.confirmDialog({ title: t('admin.restaurants.deleteTitle'), text: t('admin.restaurants.deleteText'), confirm: t('common.delete'), danger: true });
        if (!ok) return;
        try { await A().deleteRestaurant(del.dataset.del); ui.toast(t('common.deleted'), 'success'); redraw(); }
        catch (err) { ui.showError(err); }
      }
    });
  }

  function restaurantForm(r, done) {
    const v = r || { name: '', city: 'yerevan', cuisine: [], address: '', description: '', image: '', avgCheck: 8000, phone: '', open: '10:00', close: '23:00', slotMinutes: 30, durationMin: 120, active: true, delivery: true, cancelFee: 0 };
    const opt = (list, cur, prefix) => list.map((x) => `<option value="${x}"${String(x) === String(cur) ? ' selected' : ''}>${esc(prefix ? t(prefix + x) : x)}</option>`).join('');
    const modal = ui.openModal({
      title: r ? t('admin.restaurants.edit') : t('admin.restaurants.add'),
      size: 'modal-lg',
      body: `<form id="rForm" class="form-grid" novalidate>
        <div class="field span2"><label class="label" for="fName">${esc(t('admin.f.name'))}</label><input class="input" id="fName" name="name" value="${esc(v.name)}" required></div>
        <div class="field"><label class="label" for="fCity">${esc(t('home.city'))}</label><select class="input" id="fCity" name="city">${opt(TB.api.CITIES, v.city, 'city.')}</select></div>
        <div class="field"><label class="label" for="fAddr">${esc(t('venue.address'))}</label><input class="input" id="fAddr" name="address" value="${esc(v.address)}" required></div>
        <div class="field span2" data-field="cuisine"><span class="label">${esc(t('home.cuisine'))}</span>
          <div class="check-pills">${TB.api.CUISINES.map((c) => `<label class="check-pill"><input type="checkbox" value="${c}" ${v.cuisine.includes(c) ? 'checked' : ''}><span>${esc(t('cuisine.' + c))}</span></label>`).join('')}</div></div>
        <div class="field span2"><label class="label" for="fDesc">${esc(t('admin.f.description'))}</label><textarea class="input" id="fDesc" name="description" rows="3">${esc(v.description)}</textarea></div>
        <div class="field span2" data-field="image"><label class="label" for="fImg">${esc(t('admin.f.image'))}</label>
          <div class="image-input">
            <div class="admin-thumb" id="imgPrev">${ui.img(v.image, v.name || '?')}</div>
            <div class="image-input-fields">
              <input class="input" id="fImg" name="image" value="${esc(v.image && v.image.startsWith('data:') ? '' : v.image)}" placeholder="https://…">
              <label class="btn btn-ghost btn-sm file-btn">${esc(t('admin.f.upload'))}<input type="file" accept="image/*" id="fFile" hidden></label>
              <small class="hint">${esc(t('admin.f.imageHint'))}</small>
            </div>
          </div></div>
        <div class="field"><label class="label" for="fPhone">${esc(t('venue.phone'))}</label><input class="input" id="fPhone" name="phone" type="tel" value="${esc(v.phone ? U.formatPhone(v.phone) : '')}" placeholder="+374 XX XXX XXX"></div>
        <div class="field"><label class="label" for="fAvg">${esc(t('admin.f.avgCheck'))}</label><input class="input" id="fAvg" name="avgCheck" type="number" min="0" step="500" value="${esc(v.avgCheck)}"></div>
        <div class="field span2" data-field="cancelFee"><label class="label" for="fFee">${esc(t('admin.f.cancelFee'))}</label><input class="input" id="fFee" name="cancelFee" type="number" min="0" step="500" value="${esc(v.cancelFee || 0)}">
          <small class="hint">${esc(t('admin.f.cancelFeeHint', { h: TB.api.LATE_CANCEL_HOURS }))}</small></div>
        <div class="field"><label class="label" for="fOpen">${esc(t('admin.f.open'))}</label><input class="input" id="fOpen" name="open" type="time" value="${esc(v.open)}"></div>
        <div class="field"><label class="label" for="fClose">${esc(t('admin.f.close'))}</label><input class="input" id="fClose" name="close" type="time" value="${esc(v.close)}"></div>
        <div class="field"><label class="label" for="fSlot">${esc(t('admin.f.slot'))}</label><select class="input" id="fSlot" name="slotMinutes">${[15, 30, 60].map((m) => `<option value="${m}"${m === v.slotMinutes ? ' selected' : ''}>${esc(t('admin.f.minutes', { n: m }))}</option>`).join('')}</select></div>
        <div class="field"><label class="label" for="fDur">${esc(t('admin.f.duration'))}</label><select class="input" id="fDur" name="durationMin">${[60, 90, 120, 150, 180, 240].map((m) => `<option value="${m}"${m === v.durationMin ? ' selected' : ''}>${esc(t('admin.f.minutes', { n: m }))}</option>`).join('')}</select></div>
        <label class="switch span2"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}><span>${esc(t('admin.f.active'))}</span></label>
        <label class="switch span2"><input type="checkbox" name="delivery" ${v.delivery ? 'checked' : ''}><span>${esc(t('admin.f.delivery'))}</span></label>
        <div class="modal-actions span2">
          <button type="button" class="btn btn-ghost" data-close>${esc(t('common.cancel'))}</button>
          <button type="submit" class="btn btn-primary">${esc(t('common.save'))}</button>
        </div>
      </form>`,
    });
    const form = modal.querySelector('form');
    form.querySelector('[data-close]').addEventListener('click', ui.closeModal);
    let uploaded = v.image && v.image.startsWith('data:') ? v.image : '';
    const prev = modal.querySelector('#imgPrev');
    form.image.addEventListener('input', () => { uploaded = ''; prev.innerHTML = ui.img(form.image.value.trim(), form.name.value || '?'); });
    modal.querySelector('#fFile').addEventListener('change', async (e) => {
      try {
        uploaded = await U.imageFileToDataUrl(e.target.files[0]);
        form.image.value = '';
        prev.innerHTML = ui.img(uploaded, form.name.value || '?');
      } catch { ui.toast(t('validation.image_invalid'), 'error'); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = U.formData(form);
      d.cuisine = U.$$('.check-pills input:checked', form).map((x) => x.value);
      d.image = uploaded || d.image.trim();
      if (r) d.id = r.id;
      try {
        await ui.busy(form.querySelector('[type=submit]'), () => A().saveRestaurant(d));
        ui.closeModal();
        ui.toast(t('common.saved'), 'success');
        done();
      } catch (err) { ui.showError(err, form); }
    });
  }

  // ---------- tables ----------
  async function tables(ctx, el) {
    const rs = await A().restaurants();
    if (!rs.length) { el.innerHTML = ui.empty('🍽', t('admin.restaurants.empty')); return; }
    const rid = rs.some((r) => r.id === ctx.params[1]) ? ctx.params[1] : rs[0].id;
    const list = await A().tables(rid);
    el.innerHTML = `
      <div class="section-head wrap">
        <label class="inline-select"><span class="sr-only">${esc(t('admin.f.restaurant'))}</span>
          <select class="input" id="rSel">${rs.map((r) => `<option value="${esc(r.id)}"${r.id === rid ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
        </label>
        <button class="btn btn-primary btn-sm" id="addT">${ui.icon('plus')}${esc(t('admin.tables.add'))}</button>
      </div>
      ${list.length ? `<div class="table-wrap"><table class="data">
        <thead><tr><th>${esc(t('admin.tables.label'))}</th><th>${esc(t('admin.tables.seats'))}</th><th>${esc(t('admin.tables.zone'))}</th><th>${esc(t('admin.tables.state'))}</th><th>${esc(t('admin.tables.future'))}</th><th></th></tr></thead>
        <tbody>${list.map((x) => `<tr>
          <td><strong>${esc(x.label)}</strong></td>
          <td>${esc(x.seats)}</td>
          <td>${esc(t('zone.' + x.zone))}</td>
          <td>${x.active ? `<span class="badge badge-confirmed">${esc(t('admin.tables.active'))}</span>` : `<span class="badge badge-cancelled">${esc(t('admin.tables.inactive'))}</span>`}</td>
          <td>${esc(x.futureBookings)}</td>
          <td class="row-actions">
            <button class="btn btn-ghost btn-sm" data-edit="${esc(x.id)}">${ui.icon('edit')}<span class="sr-only">${esc(t('common.edit'))}</span></button>
            <button class="btn btn-danger-ghost btn-sm" data-del="${esc(x.id)}">${ui.icon('trash')}<span class="sr-only">${esc(t('common.delete'))}</span></button>
          </td></tr>`).join('')}</tbody></table></div>` : ui.empty('🪑', t('admin.tables.empty'))}`;
    const redraw = () => tables(ctx, el);
    document.getElementById('rSel').addEventListener('change', (e) => ctx.go('/admin/tables/' + e.target.value));
    document.getElementById('addT').addEventListener('click', () => tableForm(null, rid, redraw));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => tableForm(list.find((x) => x.id === b.dataset.edit), rid, redraw)));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await ui.confirmDialog({ title: t('admin.tables.deleteTitle'), text: t('admin.tables.deleteText'), confirm: t('common.delete'), danger: true });
      if (!ok) return;
      try { await A().deleteTable(b.dataset.del); ui.toast(t('common.deleted'), 'success'); redraw(); }
      catch (err) { ui.showError(err); }
    }));
  }

  function tableForm(tb, restaurantId, done) {
    const v = tb || { label: '', seats: 4, zone: 'hall', active: true };
    const modal = ui.openModal({
      title: tb ? t('admin.tables.edit') : t('admin.tables.add'),
      size: 'modal-sm',
      body: `<form novalidate>
        <div class="field"><label class="label" for="tLabel">${esc(t('admin.tables.label'))}</label><input class="input" id="tLabel" name="label" value="${esc(v.label)}" maxlength="20" required></div>
        <div class="field"><label class="label" for="tSeats">${esc(t('admin.tables.seats'))}</label><input class="input" id="tSeats" name="seats" type="number" min="1" max="30" value="${esc(v.seats)}"></div>
        <div class="field"><label class="label" for="tZone">${esc(t('admin.tables.zone'))}</label><select class="input" id="tZone" name="zone">${TB.api.ZONES.map((z) => `<option value="${z}"${z === v.zone ? ' selected' : ''}>${esc(t('zone.' + z))}</option>`).join('')}</select></div>
        <label class="switch"><input type="checkbox" name="active" ${v.active ? 'checked' : ''}><span>${esc(t('admin.tables.activeLabel'))}</span></label>
        <div class="modal-actions"><button type="submit" class="btn btn-primary">${esc(t('common.save'))}</button></div>
      </form>`,
    });
    const form = modal.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = { ...U.formData(form), restaurantId };
      if (tb) d.id = tb.id;
      try {
        await ui.busy(form.querySelector('[type=submit]'), () => A().saveTable(d));
        ui.closeModal();
        ui.toast(t('common.saved'), 'success');
        done();
      } catch (err) { ui.showError(err, form); }
    });
  }

  // ---------- bookings ----------
  function bookingsTable(list, actions = true) {
    return `<div class="table-wrap"><table class="data">
      <thead><tr>
        <th>${esc(t('booking.code'))}</th><th>${esc(t('booking.place'))}</th><th>${esc(t('booking.date'))}</th>
        <th>${esc(t('booking.guests'))}</th><th>${esc(t('booking.table'))}</th><th>${esc(t('booking.contact'))}</th><th>${esc(t('admin.bookings.status'))}</th>
        ${actions ? '<th></th>' : ''}
      </tr></thead>
      <tbody>${list.map((b) => `<tr>
        <td><span class="code">${esc(b.code)}</span></td>
        <td>${esc(b.restaurant ? b.restaurant.name : '—')}</td>
        <td class="nowrap">${esc(fmt.date(b.date, { day: 'numeric', month: 'short' }))}, ${esc(b.time)}</td>
        <td>${esc(b.guests)}</td>
        <td>${esc(b.table ? b.table.label : '—')}</td>
        <td>${esc(b.name)}<br><a class="muted small" href="tel:${esc(b.phone)}">${esc(U.formatPhone(b.phone))}</a>${b.note ? `<div class="note small" title="${esc(b.note)}">“${esc(b.note)}”</div>` : ''}</td>
        <td>${ui.statusBadge(b.status)}</td>
        ${actions ? `<td><select class="input input-sm" data-status="${esc(b.id)}" aria-label="${esc(t('admin.bookings.status'))}">
          ${TB.api.STATUSES.map((s) => `<option value="${s}"${s === b.status ? ' selected' : ''}>${esc(t('status.' + s))}</option>`).join('')}
        </select></td>` : ''}
      </tr>`).join('')}</tbody></table></div>`;
  }

  const bookingFilters = { restaurantId: '', date: '', status: '', q: '' };
  async function bookings(ctx, el) {
    const rs = await A().restaurants();
    el.innerHTML = `
      <form class="filters" id="bFilters">
        <select class="input" name="restaurantId"><option value="">${esc(t('admin.bookings.allRestaurants'))}</option>${rs.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select>
        <input class="input" type="date" name="date" aria-label="${esc(t('booking.date'))}">
        <select class="input" name="status"><option value="">${esc(t('admin.bookings.allStatuses'))}</option>${TB.api.STATUSES.map((s) => `<option value="${s}">${esc(t('status.' + s))}</option>`).join('')}</select>
        <input class="input" type="search" name="q" placeholder="${esc(t('admin.bookings.search'))}">
        <button type="button" class="btn btn-ghost btn-sm" id="todayBtn">${esc(t('booking.today'))}</button>
      </form>
      <p class="muted small" id="bCount"></p>
      <div id="bList"></div>`;
    const form = document.getElementById('bFilters');
    Object.entries(bookingFilters).forEach(([k, v]) => { form[k].value = v; });
    async function refresh() {
      Object.assign(bookingFilters, U.formData(form));
      const list = await A().bookings(bookingFilters);
      if (!ctx.isCurrent()) return;
      document.getElementById('bCount').textContent = t('admin.bookings.count', { n: list.length });
      document.getElementById('bList').innerHTML = list.length ? bookingsTable(list) : ui.empty('📅', t('admin.noBookings'));
    }
    form.addEventListener('input', U.debounce(refresh, 200));
    form.addEventListener('submit', (e) => e.preventDefault());
    document.getElementById('todayBtn').addEventListener('click', () => { form.date.value = U.today(); refresh(); });
    document.getElementById('bList').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-status]');
      if (!sel) return;
      try {
        await A().setBookingStatus(sel.dataset.status, sel.value);
        ui.toast(t('common.saved'), 'success');
      } catch (err) { ui.showError(err); }
      refresh();
    });
    await refresh();
  }

  // ---------- users ----------
  const userFilters = { q: '' };
  async function users(ctx, el) {
    const meId = ctx.user.id;
    el.innerHTML = `
      <form class="filters" id="uFilters" role="search">
        <input class="input" type="search" name="q" placeholder="${esc(t('admin.users.search'))}" aria-label="${esc(t('admin.users.search'))}" autocomplete="off">
      </form>
      <p class="muted small" id="uCount"></p>
      <div id="uList"></div>`;
    const form = document.getElementById('uFilters');
    form.q.value = userFilters.q;
    let list = [];
    async function refresh() {
      userFilters.q = form.q.value;
      list = await A().users(userFilters);
      if (!ctx.isCurrent()) return;
      document.getElementById('uCount').textContent = t('admin.users.count', { n: list.length });
      document.getElementById('uList').innerHTML = list.length ? `<div class="table-wrap"><table class="data">
        <thead><tr><th>${esc(t('auth.name'))}</th><th>${esc(t('auth.email'))}</th><th>${esc(t('auth.phone'))}</th><th>${esc(t('admin.users.bookings'))}</th><th>${esc(t('admin.users.role'))}</th><th></th></tr></thead>
        <tbody>${list.map((u) => `<tr>
          <td><strong>${esc(u.name)}</strong>${u.id === meId ? ` <span class="muted small">(${esc(t('admin.users.you'))})</span>` : ''}${u.blocked ? ` <span class="badge badge-cancelled">${esc(t('admin.users.blocked'))}</span>` : ''}<div class="muted small">${esc(fmt.dateTime(u.createdAt))}</div></td>
          <td>${esc(u.email)}</td>
          <td class="nowrap">${esc(U.formatPhone(u.phone))}</td>
          <td>${esc(u.bookings)}</td>
          <td>${esc(t(u.role === 'admin' ? 'admin.users.admin' : 'admin.users.user'))}</td>
          <td class="row-actions">${u.id === meId ? '' : `<button class="btn btn-ghost btn-sm" data-block="${esc(u.id)}" data-v="${u.blocked ? '0' : '1'}">${esc(t(u.blocked ? 'admin.users.unblock' : 'admin.users.block'))}</button>
            <button class="btn btn-danger-ghost btn-sm" data-del="${esc(u.id)}" title="${esc(t('common.delete'))}">${ui.icon('trash')}<span class="sr-only">${esc(t('common.delete'))}</span></button>`}</td>
        </tr>`).join('')}</tbody></table></div>` : ui.empty('🔍', t('admin.users.notFound'));
    }
    form.addEventListener('input', U.debounce(refresh, 200));
    form.addEventListener('submit', (e) => e.preventDefault());
    document.getElementById('uList').addEventListener('click', async (e) => {
      const block = e.target.closest('[data-block]');
      if (block) {
        try { await A().setUserBlocked(block.dataset.block, block.dataset.v === '1'); ui.toast(t('common.saved'), 'success'); } catch (err) { ui.showError(err); }
        return refresh();
      }
      const del = e.target.closest('[data-del]');
      if (!del) return;
      const u = list.find((x) => x.id === del.dataset.del);
      const ok = await ui.confirmDialog({ title: t('admin.users.deleteTitle'), text: t('admin.users.deleteText', { name: u.name, email: u.email, n: u.bookings }), confirm: t('common.delete'), danger: true });
      if (!ok) return;
      try { await A().deleteUser(u.id); ui.toast(t('common.deleted'), 'success'); } catch (err) { ui.showError(err); }
      refresh();
    });
    await refresh();
  }

  // ---------- delivery: menu ----------
  async function menu(ctx, el) {
    const rs = await A().restaurants();
    if (!rs.length) { el.innerHTML = ui.empty('🍽', t('admin.restaurants.empty')); return; }
    const rid = rs.some((r) => r.id === ctx.params[1]) ? ctx.params[1] : rs[0].id;
    const r = rs.find((x) => x.id === rid);
    const list = await A().menu(rid);
    el.innerHTML = `
      <div class="section-head wrap">
        <label class="inline-select"><span class="sr-only">${esc(t('admin.f.restaurant'))}</span>
          <select class="input" id="rSel">${rs.map((x) => `<option value="${esc(x.id)}"${x.id === rid ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        </label>
        <button class="btn btn-primary btn-sm" id="addM">${ui.icon('plus')}${esc(t('admin.menu.add'))}</button>
      </div>
      ${r.delivery ? '' : `<div class="notice">${esc(t('admin.menu.deliveryOff'))}</div>`}
      ${list.length ? `<div class="table-wrap"><table class="data">
        <thead><tr><th>${esc(t('admin.f.name'))}</th><th>${esc(t('admin.menu.category'))}</th><th>${esc(t('admin.menu.price'))}</th><th>${esc(t('admin.tables.state'))}</th><th></th></tr></thead>
        <tbody>${list.map((m) => `<tr>
          <td><strong>${esc(m.name)}</strong>${m.description ? `<div class="muted small">${esc(m.description)}</div>` : ''}</td>
          <td>${esc(m.category || '—')}</td>
          <td class="nowrap">${esc(fmt.money(m.price))}</td>
          <td>${m.available ? `<span class="badge badge-confirmed">${esc(t('admin.menu.available'))}</span>` : `<span class="badge badge-cancelled">${esc(t('admin.menu.unavailable'))}</span>`}</td>
          <td class="row-actions">
            <button class="btn btn-ghost btn-sm" data-edit="${esc(m.id)}">${ui.icon('edit')}<span class="sr-only">${esc(t('common.edit'))}</span></button>
            <button class="btn btn-danger-ghost btn-sm" data-del="${esc(m.id)}">${ui.icon('trash')}<span class="sr-only">${esc(t('common.delete'))}</span></button>
          </td></tr>`).join('')}</tbody></table></div>` : ui.empty('🥗', t('admin.menu.empty'))}`;
    const redraw = () => menu(ctx, el);
    document.getElementById('rSel').addEventListener('change', (e) => ctx.go('/admin/menu/' + e.target.value));
    document.getElementById('addM').addEventListener('click', () => menuForm(null, rid, list, redraw));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => menuForm(list.find((x) => x.id === b.dataset.edit), rid, list, redraw)));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      const ok = await ui.confirmDialog({ title: t('admin.menu.deleteTitle'), text: t('admin.menu.deleteText'), confirm: t('common.delete'), danger: true });
      if (!ok) return;
      try { await A().deleteMenuItem(b.dataset.del); ui.toast(t('common.deleted'), 'success'); redraw(); }
      catch (err) { ui.showError(err); }
    }));
  }

  function menuForm(m, restaurantId, list, done) {
    const v = m || { name: '', category: '', description: '', price: '', available: true };
    const cats = [...new Set(list.map((x) => x.category).filter(Boolean))];
    const modal = ui.openModal({
      title: m ? t('admin.menu.edit') : t('admin.menu.add'),
      size: 'modal-sm',
      body: `<form novalidate>
        <div class="field"><label class="label" for="mName">${esc(t('admin.f.name'))}</label><input class="input" id="mName" name="name" value="${esc(v.name)}" maxlength="80" required></div>
        <div class="field"><label class="label" for="mCat">${esc(t('admin.menu.category'))} <span class="muted">${esc(t('common.optional'))}</span></label>
          <input class="input" id="mCat" name="category" value="${esc(v.category)}" maxlength="40" list="mCats" placeholder="${esc(t('admin.menu.categoryPlaceholder'))}">
          <datalist id="mCats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
        <div class="field"><label class="label" for="mDesc">${esc(t('admin.f.description'))} <span class="muted">${esc(t('common.optional'))}</span></label><textarea class="input" id="mDesc" name="description" rows="2" maxlength="300">${esc(v.description)}</textarea></div>
        <div class="field"><label class="label" for="mPrice">${esc(t('admin.menu.price'))}</label><input class="input" id="mPrice" name="price" type="number" min="1" step="100" value="${esc(v.price)}" required></div>
        <label class="switch"><input type="checkbox" name="available" ${v.available ? 'checked' : ''}><span>${esc(t('admin.menu.availableLabel'))}</span></label>
        <div class="modal-actions"><button type="submit" class="btn btn-primary">${esc(t('common.save'))}</button></div>
      </form>`,
    });
    const form = modal.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = { ...U.formData(form), restaurantId };
      if (m) d.id = m.id;
      try {
        await ui.busy(form.querySelector('[type=submit]'), () => A().saveMenuItem(d));
        ui.closeModal();
        ui.toast(t('common.saved'), 'success');
        done();
      } catch (err) { ui.showError(err, form); }
    });
  }

  // ---------- delivery: orders ----------
  const orderFilters = { restaurantId: '', status: '', q: '' };
  async function orders(ctx, el) {
    const rs = await A().restaurants();
    el.innerHTML = `
      <form class="filters" id="oFilters">
        <select class="input" name="restaurantId"><option value="">${esc(t('admin.bookings.allRestaurants'))}</option>${rs.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</select>
        <select class="input" name="status"><option value="">${esc(t('admin.bookings.allStatuses'))}</option>${TB.api.ORDER_STATUSES.map((s) => `<option value="${s}">${esc(t('orderStatus.' + s))}</option>`).join('')}</select>
        <input class="input" type="search" name="q" placeholder="${esc(t('admin.orders.search'))}">
      </form>
      <p class="muted small" id="oCount"></p>
      <div id="oList"></div>`;
    const form = document.getElementById('oFilters');
    Object.entries(orderFilters).forEach(([k, v]) => { form[k].value = v; });
    async function refresh() {
      Object.assign(orderFilters, U.formData(form));
      const list = await A().orders(orderFilters);
      if (!ctx.isCurrent()) return;
      document.getElementById('oCount').textContent = t('admin.orders.count', { n: list.length });
      document.getElementById('oList').innerHTML = list.length ? `<div class="table-wrap"><table class="data">
        <thead><tr><th>${esc(t('delivery.code'))}</th><th>${esc(t('booking.place'))}</th><th>${esc(t('delivery.placedAt'))}</th>
          <th>${esc(t('admin.orders.items'))}</th><th>${esc(t('delivery.total'))}</th><th>${esc(t('admin.orders.customer'))}</th><th>${esc(t('admin.bookings.status'))}</th></tr></thead>
        <tbody>${list.map((o) => `<tr>
          <td><a class="code" href="#/order/${esc(o.id)}">${esc(o.code)}</a></td>
          <td>${esc(o.restaurant.name)}</td>
          <td class="nowrap">${esc(fmt.dateTime(o.createdAt))}</td>
          <td class="small">${o.items.map((x) => `${esc(x.qty)} × ${esc(x.name)}`).join('<br>')}</td>
          <td class="nowrap"><strong>${esc(fmt.money(o.total))}</strong><div class="muted small">${esc(t('delivery.pay.' + o.payment))}</div></td>
          <td>${esc(o.name)}<br><a class="muted small" href="tel:${esc(o.phone)}">${esc(U.formatPhone(o.phone))}</a><div class="small">${esc(o.address)}</div>${o.note ? `<div class="note small" title="${esc(o.note)}">“${esc(o.note)}”</div>` : ''}</td>
          <td><select class="input input-sm" data-status="${esc(o.id)}" aria-label="${esc(t('admin.bookings.status'))}">
            ${TB.api.ORDER_STATUSES.map((s) => `<option value="${s}"${s === o.status ? ' selected' : ''}>${esc(t('orderStatus.' + s))}</option>`).join('')}
          </select></td>
        </tr>`).join('')}</tbody></table></div>` : ui.empty('🛵', t('admin.orders.empty'));
    }
    form.addEventListener('input', U.debounce(refresh, 200));
    form.addEventListener('submit', (e) => e.preventDefault());
    document.getElementById('oList').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-status]');
      if (!sel) return;
      try {
        await A().setOrderStatus(sel.dataset.status, sel.value);
        ui.toast(t('common.saved'), 'success');
      } catch (err) { ui.showError(err); }
      refresh();
    });
    await refresh();
  }

  // ---------- penalties ----------
  const penaltyFilters = { status: 'unpaid' };
  async function penalties(ctx, el) {
    el.innerHTML = `
      <form class="filters" id="pFilters">
        <select class="input" name="status"><option value="">${esc(t('admin.bookings.allStatuses'))}</option>${TB.api.PENALTY_STATUSES.map((s) => `<option value="${s}">${esc(t('penaltyStatus.' + s))}</option>`).join('')}</select>
      </form>
      <p class="muted small">${esc(t('admin.penalties.hint', { h: TB.api.LATE_CANCEL_HOURS }))}</p>
      <div id="pList"></div>`;
    const form = document.getElementById('pFilters');
    form.status.value = penaltyFilters.status;
    async function refresh() {
      penaltyFilters.status = form.status.value;
      const list = await A().penalties(penaltyFilters);
      if (!ctx.isCurrent()) return;
      const total = list.filter((p) => p.status === 'unpaid').reduce((n, p) => n + p.amount, 0);
      document.getElementById('pList').innerHTML = list.length ? `
        ${total ? `<p><strong>${esc(t('admin.penalties.unpaidTotal', { v: fmt.money(total) }))}</strong></p>` : ''}
        <div class="table-wrap"><table class="data">
        <thead><tr><th>${esc(t('admin.orders.customer'))}</th><th>${esc(t('booking.place'))}</th><th>${esc(t('booking.code'))}</th><th>${esc(t('admin.penalties.date'))}</th>
          <th>${esc(t('admin.penalties.amount'))}</th><th>${esc(t('admin.bookings.status'))}</th><th></th></tr></thead>
        <tbody>${list.map((p) => `<tr>
          <td>${p.user ? `${esc(p.user.name)}<div class="muted small">${esc(p.user.email)}</div>` : '—'}</td>
          <td>${esc(p.restaurantName)}</td>
          <td><span class="code">${esc(p.bookingCode)}</span></td>
          <td class="nowrap">${esc(fmt.dateTime(p.createdAt))}</td>
          <td class="nowrap"><strong>${esc(fmt.money(p.amount))}</strong></td>
          <td>${penaltyBadge(p.status)}</td>
          <td class="row-actions">${p.status === 'unpaid'
            ? `<button class="btn btn-primary btn-sm" data-set="${esc(p.id)}" data-v="paid">${esc(t('admin.penalties.markPaid'))}</button>
               <button class="btn btn-ghost btn-sm" data-set="${esc(p.id)}" data-v="waived">${esc(t('admin.penalties.waive'))}</button>`
            : `<button class="btn btn-ghost btn-sm" data-set="${esc(p.id)}" data-v="unpaid">${esc(t('admin.penalties.reopen'))}</button>`}</td>
        </tr>`).join('')}</tbody></table></div>` : ui.empty('✅', t('admin.penalties.empty'));
    }
    form.addEventListener('change', refresh);
    form.addEventListener('submit', (e) => e.preventDefault());
    document.getElementById('pList').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-set]');
      if (!b) return;
      try { await A().setPenaltyStatus(b.dataset.set, b.dataset.v); ui.toast(t('common.saved'), 'success'); } catch (err) { ui.showError(err); }
      refresh();
    });
    await refresh();
  }

  function penaltyBadge(status) {
    const cls = { unpaid: 'badge-cancelled', paid: 'badge-confirmed', waived: 'badge-completed' }[status];
    return `<span class="badge ${cls}">${esc(t('penaltyStatus.' + status))}</span>`;
  }

  // ---------- contact form messages ----------
  async function messages(ctx, el) {
    const list = await A().messages();
    if (!ctx.isCurrent()) return;
    const S = TB.site || {};
    const replyHref = (m) => `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(t('admin.messages.replySubject'))}`;
    el.innerHTML = list.length ? `<div class="table-wrap"><table class="data messages-table">
      <thead><tr><th>${esc(t('admin.messages.from'))}</th><th>${esc(t('admin.messages.message'))}</th><th>${esc(t('admin.messages.date'))}</th><th>${esc(t('admin.bookings.status'))}</th><th></th></tr></thead>
      <tbody>${list.map((m) => `<tr class="${m.status === 'new' ? 'msg-new' : ''}">
        <td><strong>${esc(m.name)}</strong>${m.userId ? ` <span class="muted small">(${esc(t('admin.messages.registered'))})</span>` : ''}
          <div class="small"><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></div>
          ${m.phone ? `<div class="small"><a class="muted" href="tel:${esc(m.phone)}">${esc(U.formatPhone(m.phone))}</a></div>` : ''}</td>
        <td class="msg-text">${esc(m.message)}</td>
        <td class="nowrap">${esc(fmt.dateTime(m.createdAt))}</td>
        <td><span class="badge ${m.status === 'new' ? 'badge-confirmed' : 'badge-completed'}">${esc(t('admin.messages.' + m.status))}</span></td>
        <td class="row-actions">
          <a class="btn btn-primary btn-sm" href="${replyHref(m)}" data-reply="${esc(m.id)}">${esc(t('admin.messages.reply'))}</a>
          <button class="btn btn-ghost btn-sm" data-status="${esc(m.id)}" data-v="${m.status === 'new' ? 'read' : 'new'}">${esc(t(m.status === 'new' ? 'admin.messages.markRead' : 'admin.messages.markUnread'))}</button>
          <button class="btn btn-danger-ghost btn-sm" data-del="${esc(m.id)}" aria-label="${esc(t('common.delete'))}">${ui.icon('trash')}</button>
        </td>
      </tr>`).join('')}</tbody></table></div>` : ui.empty('✉', t('admin.messages.empty'), S.email ? S.email : '');
    const redraw = () => messages(ctx, el);
    // onclick (not addEventListener): each redraw replaces the handler instead of adding another
    el.onclick = async (e) => {
      const st = e.target.closest('[data-status]');
      const del = e.target.closest('[data-del]');
      const reply = e.target.closest('[data-reply]');
      if (reply) { A().setMessageStatus(reply.dataset.reply, 'read').catch(() => {}); return; } // opening a reply marks it read
      if (st) {
        try { await A().setMessageStatus(st.dataset.status, st.dataset.v); } catch (err) { ui.showError(err); }
        redraw();
      } else if (del) {
        const ok = await ui.confirmDialog({ title: t('admin.messages.deleteTitle'), text: t('admin.messages.deleteText'), confirm: t('common.delete'), danger: true });
        if (!ok) return;
        try { await A().deleteMessage(del.dataset.del); ui.toast(t('common.deleted'), 'success'); } catch (err) { ui.showError(err); }
        redraw();
      }
    };
  }

  const SECTIONS = { overview, restaurants, tables, bookings, menu, orders, penalties, messages, users };
})(window.TB);
