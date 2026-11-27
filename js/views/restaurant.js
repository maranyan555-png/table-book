'use strict';
// Restaurant page with the booking form and live table availability.
(function (TB) {
  const { esc, t, fmt, ui } = TB;
  const U = TB.util;
  TB.views = TB.views || {};

  const DAY_CHIPS = 7;

  TB.views.restaurant = async (ctx) => {
    const r = await TB.api.getRestaurant(ctx.params[0]);
    const user = ctx.user;
    const today = U.today();
    const maxDate = U.addDays(today, TB.api.MAX_DAYS_AHEAD);
    const state = {
      date: ctx.query.get('date') || today,
      guests: Math.min(Math.max(1, Number(ctx.query.get('guests')) || 2), Math.max(1, r.maxSeats)),
      time: null,
      tableId: null,
      slots: [],
      tables: [],
    };
    if (!U.isDate(state.date) || state.date < today || state.date > maxDate) state.date = today;

    ctx.main.innerHTML = `
      <div class="venue-hero">${ui.img(r.image, r.name)}</div>
      <div class="container venue-page">
        <div class="venue-main">
        <section class="venue-info">
          <a href="#/" class="back-link">${ui.icon('arrowLeft')}${esc(t('common.allRestaurants'))}</a>
          <div class="chips">${r.cuisine.map((c) => `<span class="chip">${esc(t('cuisine.' + c))}</span>`).join('')}</div>
          <h1>${esc(r.name)}</h1>
          <p class="lead">${esc(r.description)}</p>
          <ul class="facts">
            <li>${ui.icon('pin')}<div><strong>${esc(t('venue.address'))}</strong><span>${esc(t('city.' + r.city))}, ${esc(r.address)}</span></div></li>
            <li>${ui.icon('clock')}<div><strong>${esc(t('venue.hours'))}</strong><span>${esc(r.open)}–${esc(r.close)}</span></div></li>
            <li>${ui.icon('wallet')}<div><strong>${esc(t('venue.avgCheck'))}</strong><span>${esc(fmt.money(r.avgCheck))}</span></div></li>
            <li>${ui.icon('phone')}<div><strong>${esc(t('venue.phone'))}</strong><a href="tel:${esc(r.phone)}">${esc(U.formatPhone(r.phone))}</a></div></li>
            <li>${ui.icon('table')}<div><strong>${esc(t('venue.tables'))}</strong><span>${esc(t('venue.tablesInfo', { n: r.tableCount, max: r.maxSeats }))}</span></div></li>
            <li>${ui.icon('calendar')}<div><strong>${esc(t('venue.duration'))}</strong><span>${esc(t('venue.durationInfo', { h: (r.durationMin / 60).toLocaleString() }))}</span></div></li>
          </ul>
          ${r.deliveryOpen ? `<a class="btn btn-delivery delivery-link" href="#/r/${esc(r.id)}" data-scroll-menu>${ui.icon('scooter')}${esc(t('delivery.orderHome'))}</a>` : ''}
        </section>
        <div id="menuMount"></div>
        </div>

        <aside class="booking-panel card" aria-labelledby="bookTitle">
          <div class="booking-head">
            <h2 id="bookTitle">${esc(t('booking.title'))}</h2>
            <span class="live" title="${esc(t('booking.liveHint'))}"><span class="live-dot"></span>${esc(t('booking.live'))}</span>
          </div>
          ${r.tableCount === 0 ? `<p class="muted">${esc(t('booking.noTables'))}</p>` : `
          <form id="bookForm" novalidate>
            <div class="field" data-field="date">
              <span class="label">${ui.icon('calendar')}${esc(t('booking.date'))}</span>
              <div class="day-chips" id="dayChips"></div>
              <input type="date" name="date" class="input input-sm" min="${today}" max="${maxDate}" value="${esc(state.date)}" aria-label="${esc(t('booking.otherDate'))}">
            </div>
            <div class="field" data-field="guests">
              <span class="label">${ui.icon('users')}${esc(t('booking.guests'))}</span>
              <div class="stepper">
                <button type="button" class="icon-btn" data-step="-1" aria-label="${esc(t('booking.lessGuests'))}">−</button>
                <output id="guestsOut" aria-live="polite"></output>
                <button type="button" class="icon-btn" data-step="1" aria-label="${esc(t('booking.moreGuests'))}">+</button>
              </div>
            </div>
            <div class="field" data-field="time">
              <span class="label">${ui.icon('clock')}${esc(t('booking.time'))}</span>
              <div class="slots" id="slots" role="radiogroup" aria-label="${esc(t('booking.time'))}"></div>
            </div>
            <div class="field" data-field="table" id="tablesField" hidden>
              <span class="label">${ui.icon('table')}${esc(t('booking.table'))}</span>
              <div class="tables" id="tables" role="radiogroup" aria-label="${esc(t('booking.table'))}"></div>
              <div class="legend"><span class="lg lg-free"></span>${esc(t('booking.legendFree'))}<span class="lg lg-busy"></span>${esc(t('booking.legendBusy'))}<span class="lg lg-small"></span>${esc(t('booking.legendSmall'))}</div>
            </div>
            <div id="contactBlock" hidden>
              ${user ? `
              <div class="field">
                <label class="label" for="bName">${esc(t('booking.name'))}</label>
                <input class="input" id="bName" name="name" value="${esc(user.name)}" autocomplete="name" required>
              </div>
              <div class="field">
                <label class="label" for="bPhone">${esc(t('booking.phone'))}</label>
                <input class="input" id="bPhone" name="phone" type="tel" value="${esc(U.formatPhone(user.phone))}" autocomplete="tel" placeholder="+374 XX XXX XXX" required>
              </div>
              <div class="field">
                <label class="label" for="bNote">${esc(t('booking.note'))} <span class="muted">${esc(t('common.optional'))}</span></label>
                <textarea class="input" id="bNote" name="note" rows="2" maxlength="300" placeholder="${esc(t('booking.notePlaceholder'))}"></textarea>
              </div>` : ''}
            </div>
            <!-- Always visible: the button stays disabled (with a hint above it) until a time and table are chosen -->
            <div class="summary" id="summary"></div>
            ${user
              ? `<button type="submit" class="btn btn-primary btn-block btn-lg" id="submitBtn" disabled>${esc(r.deposit ? t('deposit.bookAndPay', { v: fmt.money(r.deposit) }) : t('booking.submit'))}</button>`
              : `<a class="btn btn-primary btn-block btn-lg" id="loginToBook" href="#/login">${esc(t('booking.loginToBook'))}</a>
                 <p class="muted center small">${esc(t('booking.loginHint'))}</p>`}
          </form>`}
        </aside>
      </div>`;

    const toMenu = ctx.main.querySelector('[data-scroll-menu]');
    if (toMenu) toMenu.addEventListener('click', (e) => { e.preventDefault(); const m = document.getElementById('menu'); if (m) m.scrollIntoView({ behavior: 'smooth' }); });
    await TB.delivery.menuSection(ctx, r, document.getElementById('menuMount'));
    // Came from a card's "Order" button: jump straight to the menu
    if (ctx.query.get('menu') !== null) {
      const m = document.getElementById('menu');
      if (m) requestAnimationFrame(() => m.scrollIntoView());
    }

    if (r.tableCount === 0) return;
    const form = document.getElementById('bookForm');

    function renderDays() {
      const chips = [];
      for (let i = 0; i < DAY_CHIPS; i++) {
        const d = U.addDays(today, i);
        const label = i === 0 ? t('booking.today') : i === 1 ? t('booking.tomorrow') : fmt.weekday(d);
        chips.push(`<button type="button" class="day${d === state.date ? ' active' : ''}" data-date="${d}" aria-pressed="${d === state.date}">
          <span>${esc(label)}</span><strong>${esc(fmt.date(d, { day: 'numeric' }))}</strong><small>${esc(fmt.date(d, { month: 'short' }))}</small></button>`);
      }
      document.getElementById('dayChips').innerHTML = chips.join('');
      form.date.value = state.date;
    }

    async function loadSlots() {
      document.getElementById('guestsOut').textContent = t('booking.guestsN', { n: state.guests });
      form.querySelector('[data-step="-1"]').disabled = state.guests <= 1;
      form.querySelector('[data-step="1"]').disabled = state.guests >= r.maxSeats;
      state.slots = await TB.api.slots(r.id, state.date, state.guests);
      if (!ctx.isCurrent()) return;
      const box = document.getElementById('slots');
      if (!state.slots.length) {
        box.innerHTML = `<p class="muted small">${esc(state.date === today ? t('booking.noSlotsToday') : t('booking.noSlots'))}</p>`;
      } else {
        box.innerHTML = state.slots.map((s) => `<button type="button" role="radio" class="slot${s.time === state.time ? ' active' : ''}"
          data-time="${s.time}" aria-checked="${s.time === state.time}" ${s.free ? '' : 'disabled'}
          title="${esc(s.free ? t('booking.freeTables', { n: s.free }) : t('booking.full'))}">
          ${esc(s.time)}<small>${esc(s.free ? t('booking.freeShort', { n: s.free }) : t('booking.fullShort'))}</small></button>`).join('');
      }
      const cur = state.slots.find((s) => s.time === state.time);
      if (state.time && (!cur || !cur.free)) {
        if (cur) ui.toast(t('booking.slotGone', { time: state.time }), 'warn');
        state.time = null;
        state.tableId = null;
      }
      await loadTables();
    }

    async function loadTables() {
      const field = document.getElementById('tablesField');
      const contact = document.getElementById('contactBlock');
      if (!state.time) {
        field.hidden = true; contact.hidden = true;
        state.tableId = null;
        renderSummary();
        return;
      }
      state.tables = await TB.api.tablesAt(r.id, state.date, state.time, state.guests);
      if (!ctx.isCurrent()) return;
      field.hidden = false;
      const sel = state.tables.find((x) => x.id === state.tableId);
      if (state.tableId && (!sel || sel.status !== 'free')) {
        ui.toast(t('booking.tableGone'), 'warn');
        state.tableId = null;
      }
      // Pre-select the best-fitting free table
      if (!state.tableId) {
        const best = state.tables.filter((x) => x.status === 'free').sort((a, b) => a.seats - b.seats)[0];
        if (best) state.tableId = best.id;
      }
      document.getElementById('tables').innerHTML = state.tables.map((x) => `
        <button type="button" role="radio" class="tbl tbl-${x.status}${x.id === state.tableId ? ' active' : ''}" data-id="${esc(x.id)}"
          aria-checked="${x.id === state.tableId}" ${x.status === 'free' ? '' : 'disabled'}
          title="${esc(t('booking.tableStatus.' + x.status))}">
          <span class="tbl-shape tbl-s${Math.min(x.seats, 12)}" aria-hidden="true">${Array.from({ length: Math.min(x.seats, 12) }, () => '<i></i>').join('')}</span>
          <strong>${esc(t('booking.tableN', { n: x.label }))}</strong>
          <small>${esc(t('booking.seats', { n: x.seats }))} · ${esc(t('zone.' + x.zone))}</small>
          <em>${esc(t('booking.tableStatus.' + x.status))}</em>
        </button>`).join('');
      contact.hidden = false;
      renderSummary();
    }

    // Cancellation rules shown in the summary box, under the booking details
    function policyHtml() {
      const keep = Math.round((r.deposit || 0) * TB.api.LATE_CANCEL_KEEP_PCT / 100);
      const rules = r.deposit
        ? [t('booking.remind.early', { h: TB.api.LATE_CANCEL_HOURS }), t('booking.remind.late', { h: TB.api.LATE_CANCEL_HOURS, pct: TB.api.LATE_CANCEL_KEEP_PCT, v: fmt.money(keep) })]
        : [t('booking.remind.free')];
      return `<div class="summary-policy"><strong>${esc(t('booking.remind.rulesTitle'))}</strong><ul>${rules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    }

    function renderSummary() {
      const tb = state.time ? state.tables.find((x) => x.id === state.tableId) : null;
      const box = document.getElementById('summary');
      if (!tb) { box.innerHTML = `<p class="muted small">${esc(t(state.time ? 'booking.pickTable' : 'booking.pickTime'))}</p>${policyHtml()}`; }
      else {
        box.innerHTML = `<dl>
          <div><dt>${esc(t('booking.date'))}</dt><dd>${esc(fmt.date(state.date, { weekday: 'long', day: 'numeric', month: 'long' }))}</dd></div>
          <div><dt>${esc(t('booking.time'))}</dt><dd>${esc(state.time)}–${esc(U.fromMin((U.toMin(state.time) + r.durationMin) % 1440))}</dd></div>
          <div><dt>${esc(t('booking.guests'))}</dt><dd>${esc(t('booking.guestsN', { n: state.guests }))}</dd></div>
          <div><dt>${esc(t('booking.table'))}</dt><dd>${esc(t('booking.tableN', { n: tb.label }))}, ${esc(t('zone.' + tb.zone))}</dd></div>
          ${r.deposit ? `<div><dt>${esc(t('deposit.label'))}</dt><dd>${esc(fmt.money(r.deposit))}</dd></div>` : ''}
        </dl>${policyHtml()}`;
      }
      const btn = document.getElementById('submitBtn');
      if (btn) btn.disabled = !tb;
      const lb = document.getElementById('loginToBook');
      if (lb) {
        const next = `/r/${r.id}?date=${state.date}&guests=${state.guests}`;
        lb.href = '#/login?next=' + encodeURIComponent(next);
      }
    }

    // ---------- events ----------
    document.getElementById('dayChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-date]');
      if (!b) return;
      state.date = b.dataset.date; state.time = null; state.tableId = null;
      renderDays(); loadSlots().catch((err) => ui.showError(err, form));
    });
    form.date.addEventListener('change', () => {
      if (!U.isDate(form.date.value) || form.date.value < today || form.date.value > maxDate) { form.date.value = state.date; return; }
      state.date = form.date.value; state.time = null; state.tableId = null;
      renderDays(); loadSlots().catch((err) => ui.showError(err, form));
    });
    form.addEventListener('click', (e) => {
      const step = e.target.closest('[data-step]');
      if (step) {
        state.guests = Math.min(Math.max(1, state.guests + Number(step.dataset.step)), r.maxSeats);
        state.tableId = null;
        loadSlots().catch((err) => ui.showError(err, form));
        return;
      }
      const slot = e.target.closest('.slot');
      if (slot && !slot.disabled) {
        state.time = slot.dataset.time; state.tableId = null;
        TB.util.$$('.slot', form).forEach((s) => { const on = s === slot; s.classList.toggle('active', on); s.setAttribute('aria-checked', on); });
        loadTables().catch((err) => ui.showError(err, form));
        return;
      }
      const tbl = e.target.closest('.tbl');
      if (tbl && !tbl.disabled) {
        state.tableId = tbl.dataset.id;
        TB.util.$$('.tbl', form).forEach((x) => { const on = x === tbl; x.classList.toggle('active', on); x.setAttribute('aria-checked', on); });
        renderSummary();
      }
    });

    // Before the booking is made: summary + the cancellation rules, confirmed by the customer
    function confirmBooking() {
      const tb = state.tables.find((x) => x.id === state.tableId);
      const keep = Math.round((r.deposit || 0) * TB.api.LATE_CANCEL_KEEP_PCT / 100);
      const startsAt = new Date(state.date + 'T' + state.time).getTime();
      const lateFromStart = r.deposit && startsAt - Date.now() < TB.api.LATE_CANCEL_HOURS * 3600000;
      const rules = r.deposit
        ? [
          t('booking.remind.deposit', { v: fmt.money(r.deposit), m: TB.api.HOLD_MINUTES }),
          t('booking.remind.early', { h: TB.api.LATE_CANCEL_HOURS }),
          t('booking.remind.late', { h: TB.api.LATE_CANCEL_HOURS, pct: TB.api.LATE_CANCEL_KEEP_PCT, v: fmt.money(keep) }),
          t('booking.remind.venue'),
        ]
        : [t('booking.remind.free')];
      return new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; ui.closeModal(); resolve(v); } };
        const modal = ui.openModal({
          title: t('booking.remind.title'),
          size: 'modal-sm',
          body: `<div class="summary"><dl>
              <div><dt>${esc(t('booking.place'))}</dt><dd>${esc(r.name)}</dd></div>
              <div><dt>${esc(t('booking.date'))}</dt><dd>${esc(fmt.date(state.date, { weekday: 'short', day: 'numeric', month: 'long' }))}, ${esc(state.time)}</dd></div>
              <div><dt>${esc(t('booking.guests'))}</dt><dd>${esc(t('booking.guestsN', { n: state.guests }))}${tb ? ' · ' + esc(t('booking.tableN', { n: tb.label })) : ''}</dd></div>
            </dl></div>
            <div class="remind">
              <strong>${esc(t('booking.remind.rulesTitle'))}</strong>
              <ul>${rules.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
              ${lateFromStart ? `<p class="deposit-warn">${esc(t('booking.remind.alreadyLate', { h: TB.api.LATE_CANCEL_HOURS, v: fmt.money(keep) }))}</p>` : ''}
            </div>
            <div class="modal-actions">
              <button class="btn btn-ghost" data-no>${esc(t('common.back'))}</button>
              <button class="btn btn-primary" data-yes>${esc(r.deposit ? t('booking.remind.confirmPay') : t('booking.remind.confirm'))}</button>
            </div>`,
        });
        modal.querySelector('[data-yes]').addEventListener('click', () => finish(true));
        modal.querySelector('[data-no]').addEventListener('click', () => finish(false));
        document.querySelectorAll('#modalRoot [data-close]').forEach((el) => el.addEventListener('click', () => finish(false)));
      });
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!user) return;
      const btn = document.getElementById('submitBtn');
      ui.clearErrors(form);
      const data = TB.util.formData(form);
      if (!(await confirmBooking())) return;
      try {
        // The booking is saved as confirmed only after the API re-checks the table inside a lock.
        const b = await ui.busy(btn, () => TB.api.createBooking({
          restaurantId: r.id, tableId: state.tableId, date: state.date, time: state.time,
          guests: state.guests, name: data.name, phone: data.phone, note: data.note,
        }), t('booking.checking'));
        ctx.go('/booking/' + b.id);
      } catch (err) {
        ui.showError(err, form);
        if (err.code === 'table_taken' || err.code === 'slot_unavailable') {
          state.tableId = null;
          await loadSlots();
        }
      }
    });

    // Live updates: another tab/user booked or cancelled → refresh availability
    ctx.onData(() => { if (ctx.isCurrent()) loadSlots().catch(() => {}); });
    // Time moves on: drop slots that are now in the past
    const timer = setInterval(() => loadSlots().catch(() => {}), 60000);
    ctx.onCleanup(() => clearInterval(timer));

    // No date in the link and nothing free today (e.g. late evening): open on the first day that has free times
    if (!ctx.query.get('date')) {
      for (let i = 0; i < DAY_CHIPS; i++) {
        const d = U.addDays(today, i);
        if ((await TB.api.slots(r.id, d, state.guests)).some((s) => s.free)) { state.date = d; break; }
      }
      if (!ctx.isCurrent()) return;
    }
    renderDays();
    await loadSlots();
  };
})(window.TB);
