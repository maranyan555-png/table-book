'use strict';
// "My bookings" page and the booking details / confirmation page.
(function (TB) {
  const { esc, t, fmt, ui } = TB;
  const U = TB.util;
  TB.views = TB.views || {};

  const endTime = (b) => U.fromMin((U.toMin(b.time) + b.durationMin) % 1440);

  function bookingCard(b) {
    const r = b.restaurant || { name: '—', address: '' };
    return `<article class="card booking-card">
      <div class="booking-thumb">${ui.img(r.image, r.name)}</div>
      <div class="booking-main">
        <div class="booking-top">
          <h3><a href="#/booking/${esc(b.id)}">${esc(r.name)}</a></h3>
          ${ui.statusBadge(b.status === 'confirmed' && !b.upcoming ? 'past' : b.status)}
        </div>
        <ul class="booking-facts">
          <li>${ui.icon('calendar')}${esc(fmt.date(b.date, { weekday: 'short', day: 'numeric', month: 'long' }))}</li>
          <li>${ui.icon('clock')}${esc(b.time)}–${esc(endTime(b))}</li>
          <li>${ui.icon('users')}${esc(t('booking.guestsN', { n: b.guests }))}</li>
          ${b.table ? `<li>${ui.icon('table')}${esc(t('booking.tableN', { n: b.table.label }))}</li>` : ''}
        </ul>
        <div class="booking-bottom">
          <span class="code" title="${esc(t('booking.code'))}">${esc(b.code)}</span>
          <span class="booking-actions">
            <a class="btn btn-ghost btn-sm" href="#/booking/${esc(b.id)}">${esc(t('common.details'))}</a>
            ${b.awaitingPayment ? `<a class="btn btn-primary btn-sm" href="#/booking/${esc(b.id)}">${esc(t('deposit.payShort', { v: fmt.money(b.deposit.amount) }))}</a>` : ''}
            ${b.canCancel ? `<button class="btn btn-danger-ghost btn-sm" data-cancel="${esc(b.id)}" data-keep="${esc(b.cancelKeepNow)}" data-paid="${esc(paidDeposit(b))}">${esc(t('booking.cancel'))}</button>` : ''}
          </span>
        </div>
      </div>
    </article>`;
  }

  const paidDeposit = (b) => (b.deposit && b.deposit.status === 'paid' ? b.deposit.amount : 0);

  // What a deposit looks like for the customer, e.g. "5 000 ֏ · paid" or "3 500 ֏ refunded, 1 500 ֏ kept"
  function depositText(d) {
    if (d.status === 'partially_refunded') return t('deposit.partlyRefunded', { refunded: fmt.money(d.refunded), kept: fmt.money(d.kept) });
    return t('deposit.state.' + d.status, { v: fmt.money(d.amount) });
  }

  // `keep`: part of the paid deposit the venue keeps if cancelled now (late); `paid`: the paid deposit
  async function cancelFlow(id, after, keep = 0, paid = 0) {
    keep = Number(keep) || 0; paid = Number(paid) || 0;
    const text = keep
      ? t('deposit.cancelLate', { h: TB.api.LATE_CANCEL_HOURS, pct: TB.api.LATE_CANCEL_KEEP_PCT, kept: fmt.money(keep), refund: fmt.money(paid - keep) })
      : paid ? t('deposit.cancelFull', { v: fmt.money(paid) }) : t('booking.cancelText');
    const ok = await ui.confirmDialog({ title: t('booking.cancelTitle'), text, confirm: t('booking.cancelConfirm'), danger: true });
    if (!ok) return;
    try {
      const b = await TB.api.cancelBooking(id);
      const d = b.deposit;
      ui.toast(d && d.refunded !== undefined ? t('deposit.cancelledRefund', { v: fmt.money(d.refunded) }) : t('booking.cancelled'), 'success', 5000);
      after();
    } catch (err) { ui.showError(err); }
  }

  TB.views.account = async (ctx) => {
    let tab = ['history', 'orders'].includes(ctx.query.get('tab')) ? ctx.query.get('tab') : 'upcoming';
    const user = ctx.user;
    ctx.main.innerHTML = `
      <div class="container section">
        <div class="page-head">
          <div>
            <h1>${esc(t('account.title'))}</h1>
            <p class="muted">${esc(t('account.hello', { name: user.name }))}</p>
          </div>
          <button class="btn btn-ghost" id="editProfile">${ui.icon('edit')}${esc(t('account.editProfile'))}</button>
        </div>
        <div class="tabs" role="tablist">
          <button class="tab" role="tab" data-tab="upcoming"></button>
          <button class="tab" role="tab" data-tab="history"></button>
          <button class="tab" role="tab" data-tab="orders"></button>
        </div>
        <div class="booking-list" id="list"></div>
      </div>`;

    async function refresh() {
      const [all, orders] = await Promise.all([TB.api.myBookings(), TB.api.myOrders()]);
      if (!ctx.isCurrent()) return;
      const active = (b) => (b.status === 'confirmed' || b.status === 'pending_payment') && b.upcoming;
      const upcoming = all.filter(active);
      const history = all.filter((b) => !active(b)).reverse();
      const counts = { upcoming: upcoming.length, history: history.length, orders: orders.length };
      U.$$('.tab', ctx.main).forEach((el) => {
        const on = el.dataset.tab === tab;
        el.classList.toggle('active', on);
        el.setAttribute('aria-selected', on);
        el.textContent = t('account.' + el.dataset.tab, { n: counts[el.dataset.tab] });
      });
      if (tab === 'orders') {
        document.getElementById('list').innerHTML = orders.length
          ? orders.map(TB.delivery.orderCard).join('')
          : ui.empty('🛵', t('delivery.noOrders'), t('delivery.noOrdersHint'));
        return;
      }
      const items = tab === 'upcoming' ? upcoming : history;
      document.getElementById('list').innerHTML = items.length
        ? items.map(bookingCard).join('')
        : ui.empty('📅', t(tab === 'upcoming' ? 'account.emptyUpcoming' : 'account.emptyHistory'), '',
          tab === 'upcoming' ? `<a class="btn btn-primary" href="#/">${esc(t('account.findTable'))}</a>` : '');
    }

    ctx.main.querySelector('.tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) { tab = b.dataset.tab; refresh(); }
    });
    document.getElementById('list').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cancel]');
      if (b) cancelFlow(b.dataset.cancel, refresh, b.dataset.keep, b.dataset.paid);
      const o = e.target.closest('[data-cancel-order]');
      if (o) TB.delivery.cancelOrderFlow(o.dataset.cancelOrder, refresh);
    });
    document.getElementById('editProfile').addEventListener('click', () => {
      const modal = ui.openModal({
        title: t('account.editProfile'),
        size: 'modal-sm',
        body: `<form id="profileForm" novalidate>
          <div class="field"><label class="label" for="pFirst">${esc(t('auth.firstName'))} <span class="req" aria-hidden="true">*</span></label>
            <input class="input" id="pFirst" name="firstName" value="${esc(user.firstName)}" autocomplete="given-name" maxlength="40" required></div>
          <div class="field"><label class="label" for="pLast">${esc(t('auth.lastName'))} <span class="req" aria-hidden="true">*</span></label>
            <input class="input" id="pLast" name="lastName" value="${esc(user.lastName)}" autocomplete="family-name" maxlength="40" required></div>
          <div class="field"><label class="label" for="pPhone">${esc(t('auth.phone'))}</label>
            <input class="input" id="pPhone" name="phone" type="tel" value="${esc(U.formatPhone(user.phone))}" required></div>
          <div class="field"><span class="label">${esc(t('auth.email'))}</span><div class="muted">${esc(user.email)}</div></div>
          <div class="modal-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
        </form>`,
      });
      const form = modal.querySelector('form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await ui.busy(form.querySelector('[type=submit]'), () => TB.api.updateProfile(U.formData(form)));
          ui.toast(t('common.saved'), 'success');
          TB.app.render();
        } catch (err) { ui.showError(err, form); }
      });
    });

    ctx.onData(refresh);
    await refresh();
  };

  TB.views.booking = async (ctx) => {
    const id = ctx.params[0];
    async function draw() {
      const b = await TB.api.getBooking(id);
      if (!ctx.isCurrent()) return;
      const r = b.restaurant || { name: '—', address: '', city: '' };
      const confirmed = b.status === 'confirmed';
      const waiting = b.awaitingPayment;
      const fresh = ctx.query.get('new') !== null || (Date.now() - new Date(b.createdAt).getTime() < 60000);
      ctx.main.innerHTML = `
        <div class="container section narrow">
          <a href="#/me" class="back-link">${ui.icon('arrowLeft')}${esc(t('nav.myBookings'))}</a>
          <div class="card confirm-card">
            <div class="confirm-head status-${esc(b.status)}">
              ${confirmed ? `<div class="confirm-icon">${ui.icons.check}</div>` : ''}
              <h1>${esc(waiting ? t('deposit.payTitle') : confirmed ? (fresh && b.upcoming ? t('booking.confirmedTitle') : t('booking.detailsTitle')) : t('booking.detailsTitle'))}</h1>
              <div>${ui.statusBadge(confirmed && !b.upcoming ? 'past' : b.status)}</div>
              ${confirmed && fresh && b.upcoming ? `<p class="muted">${esc(t('booking.confirmedText'))}</p>` : ''}
              ${b.status === 'expired' ? `<p class="muted">${esc(t('deposit.expiredText'))} <a href="#/r/${esc(r.id)}">${esc(t('deposit.bookAgain'))}</a></p>` : ''}
            </div>
            ${waiting ? `<div class="pay-box">
              <div class="pay-amount"><span class="muted small">${esc(t('deposit.label'))}</span><strong>${esc(fmt.money(b.deposit.amount))}</strong></div>
              <p>${esc(t('deposit.holdText'))} <strong id="holdLeft"></strong></p>
              <p class="muted small">${esc(t('deposit.policy', { h: TB.api.LATE_CANCEL_HOURS, pct: TB.api.LATE_CANCEL_KEEP_PCT }))}</p>
              <div class="notice code-test"><strong>${esc(t('deposit.testTitle'))}</strong> ${esc(t('deposit.testText'))}</div>
              <button class="btn btn-primary btn-block btn-lg" id="payBtn">${esc(t('deposit.pay', { v: fmt.money(b.deposit.amount) }))}</button>
            </div>` : ''}
            <div class="confirm-code">
              <span class="muted small">${esc(t('booking.code'))}</span>
              <strong>${esc(b.code)}</strong>
            </div>
            <dl class="confirm-grid">
              <div><dt>${esc(t('booking.place'))}</dt><dd><a href="#/r/${esc(r.id)}">${esc(r.name)}</a><br><span class="muted">${esc(r.city ? t('city.' + r.city) + ', ' : '')}${esc(r.address)}</span></dd></div>
              <div><dt>${esc(t('booking.date'))}</dt><dd>${esc(fmt.date(b.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</dd></div>
              <div><dt>${esc(t('booking.time'))}</dt><dd>${esc(b.time)}–${esc(endTime(b))}</dd></div>
              <div><dt>${esc(t('booking.guests'))}</dt><dd>${esc(t('booking.guestsN', { n: b.guests }))}</dd></div>
              <div><dt>${esc(t('booking.table'))}</dt><dd>${b.table ? esc(t('booking.tableN', { n: b.table.label }) + ', ' + t('zone.' + b.table.zone) + ' · ' + t('booking.seats', { n: b.table.seats })) : '—'}</dd></div>
              <div><dt>${esc(t('booking.contact'))}</dt><dd>${esc(b.name)}<br><span class="muted">${esc(U.formatPhone(b.phone))}</span></dd></div>
              ${b.note ? `<div class="span2"><dt>${esc(t('booking.note'))}</dt><dd>${esc(b.note)}</dd></div>` : ''}
              ${b.deposit ? `<div class="span2"><dt>${esc(t('deposit.label'))}</dt><dd>${esc(depositText(b.deposit))}</dd></div>` : ''}
              ${b.canCancel && b.cancelKeepNow ? `<div class="span2"><dt>${esc(t('booking.cancel'))}</dt><dd class="deposit-warn">${esc(t('deposit.lateWarning', { h: TB.api.LATE_CANCEL_HOURS, kept: fmt.money(b.cancelKeepNow) }))}</dd></div>` : ''}
              ${b.status === 'cancelled' && b.cancelledAt ? `<div class="span2"><dt>${esc(t('booking.cancelledAt'))}</dt><dd>${esc(fmt.dateTime(b.cancelledAt))}${b.cancelledBy === 'admin' ? ' · ' + esc(t('booking.byVenue')) : ''}</dd></div>` : ''}
            </dl>
            <div class="confirm-actions">
              ${r.phone ? `<a class="btn btn-ghost" href="tel:${esc(r.phone)}">${ui.icon('phone')}${esc(t('booking.callVenue'))}</a>` : ''}
              ${b.canCancel ? `<button class="btn btn-danger-ghost" id="cancelBtn">${esc(t('booking.cancel'))}</button>` : ''}
            </div>
          </div>
        </div>`;
      const c = document.getElementById('cancelBtn');
      if (c) c.addEventListener('click', () => cancelFlow(b.id, draw, b.cancelKeepNow, paidDeposit(b)));
      const pay = document.getElementById('payBtn');
      if (pay) {
        pay.addEventListener('click', async () => {
          try {
            await ui.busy(pay, () => TB.api.payDeposit(b.id));
            ui.toast(t('deposit.paid'), 'success', 5000);
            draw();
          } catch (err) { ui.showError(err); draw(); }
        });
        // Countdown of the table hold; when it runs out the booking expires and the table is freed
        const ends = Date.now() + b.holdSecondsLeft * 1000;
        const tick = () => {
          const left = Math.max(0, Math.round((ends - Date.now()) / 1000));
          const el = document.getElementById('holdLeft');
          if (el) el.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
          if (!left) { clearInterval(timer); draw(); }
        };
        clearInterval(timer);
        timer = setInterval(tick, 1000);
        tick();
      }
    }
    let timer = 0;
    ctx.onCleanup(() => clearInterval(timer));
    ctx.onData(() => draw().catch(() => {}));
    await draw();
  };
})(window.TB);
