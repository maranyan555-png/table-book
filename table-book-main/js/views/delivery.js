'use strict';
// Food delivery: menu + cart + checkout (#/r/:id/order) and order tracking (#/order/:id).
(function (TB) {
  const { esc, t, fmt, ui } = TB;
  const U = TB.util;
  TB.views = TB.views || {};

  // ---------- cart (one venue at a time, kept in this browser) ----------
  const CART_KEY = 'tablebook.cart';
  const cart = {
    read() {
      try { const c = JSON.parse(localStorage.getItem(CART_KEY) || 'null'); if (c && c.rid && c.items) return c; } catch { /* ignore */ }
      return { rid: null, items: {} };
    },
    write(c) { try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch { /* storage unavailable */ } },
    clear() { try { localStorage.removeItem(CART_KEY); } catch { /* ignore */ } },
  };

  const STEPS = ['new', 'preparing', 'on_the_way', 'delivered'];
  const badge = (status) => `<span class="badge os-${esc(status)}">${esc(t('order.status.' + status))}</span>`;
  const payBadge = (ps) => `<span class="badge ps-${esc(ps)}">${esc(t('pay.status.' + ps))}</span>`;
  const BRANDS = { visa: 'Visa', mastercard: 'Mastercard', arca: 'ArCa', amex: 'Amex', card: '' };
  const cardLabel = (c) => (c ? `${BRANDS[c.brand] || ''} •••• ${c.last4}`.trim() : '');
  // "Card on the site · Paid · Visa •••• 4242"
  const paymentText = (o) => t('delivery.pay.' + o.payment) + (o.card ? ' · ' + cardLabel(o.card) : '');
  const plusMin = (iso, m) => { const d = new Date(new Date(iso).getTime() + m * 60000); return U.pad(d.getHours()) + ':' + U.pad(d.getMinutes()); };

  // Order card for "My bookings → Orders"
  function orderCard(o) {
    const r = o.restaurant || { name: '—' };
    const n = o.lines.reduce((a, l) => a + l.qty, 0);
    return `<article class="card booking-card">
      <div class="booking-thumb">${ui.img(r.image, r.name)}</div>
      <div class="booking-main">
        <div class="booking-top">
          <h3><a href="#/order/${esc(o.id)}">${esc(r.name)}</a></h3>
          <span class="badges">${badge(o.status)}${o.payment === 'online' ? payBadge(o.paymentStatus) : ''}</span>
        </div>
        <ul class="booking-facts">
          <li>${ui.icon('calendar')}${esc(fmt.dateTime(o.createdAt))}</li>
          <li>${ui.icon('plate')}${esc(t('order.itemsN', { n }))}</li>
          <li>${ui.icon('wallet')}${esc(fmt.money(o.total))}</li>
          <li>${ui.icon('pin')}${esc(o.address)}</li>
        </ul>
        <div class="booking-bottom">
          <span class="code" title="${esc(t('order.code'))}">${esc(o.code)}</span>
          <span class="booking-actions">
            ${o.needsPayment ? `<a class="btn btn-primary btn-sm" href="#/pay/${esc(o.id)}">${esc(t('pay.payBtn', { total: fmt.money(o.total) }))}</a>` : ''}
            <a class="btn btn-ghost btn-sm" href="#/order/${esc(o.id)}">${esc(o.active ? t('order.track') : t('common.details'))}</a>
          </span>
        </div>
      </div>
    </article>`;
  }
  TB.orderUi = { badge, payBadge, paymentText, orderCard };

  // ---------- menu + cart + checkout ----------
  TB.views.order = async (ctx) => {
    const data = await TB.api.getMenu(ctx.params[0]);
    const r = data.restaurant;
    const T = data.terms;
    const user = ctx.user;
    let c = cart.read();
    if (c.rid !== r.id) c = { rid: r.id, items: {}, foreign: c.rid && Object.keys(c.items).length ? c : null };
    const item = (id) => data.items.find((m) => m.id === id);

    const lastOrder = U.fromMin((U.toMin(r.close) - T.closeBuffer + 1440) % 1440);
    ctx.main.innerHTML = `
      <div class="venue-hero venue-hero-sm">${ui.img(r.image, r.name)}</div>
      <div class="container venue-page">
        <section class="venue-info">
          <a href="#/r/${esc(r.id)}" class="back-link">${ui.icon('arrowLeft')}${esc(r.name)}</a>
          <h1>${esc(t('delivery.title'))} · ${esc(r.name)}</h1>
          <ul class="dl-terms">
            <li>${ui.icon('clock')}${esc(t('delivery.eta', { a: T.etaMin, b: T.etaMax }))}</li>
            <li>${ui.icon('wallet')}${esc(t('delivery.minOrder', { v: fmt.money(T.minOrder) }))}</li>
            <li>${ui.icon('check')}${esc(t('delivery.freeFrom', { v: fmt.money(T.freeFrom) }))}</li>
            <li>${ui.icon('pin')}${esc(t('delivery.inCity', { city: t('city.' + r.city) }))}</li>
          </ul>
          ${!data.delivers ? `<p class="notice">${esc(t('delivery.noDelivery'))}</p>`
            : !data.open ? `<p class="notice">${esc(t('delivery.closed', { from: r.open, to: lastOrder }))}</p>` : ''}
          <h2 class="menu-title">${esc(t('delivery.menu'))}</h2>
          <div class="menu-list" id="menu">
            ${data.items.map((m) => `<div class="menu-item" data-id="${esc(m.id)}">
              <span class="menu-emoji" aria-hidden="true">${m.emoji}</span>
              <div class="menu-text"><strong>${esc(m.name)}</strong><span>${esc(m.description)}</span></div>
              <div class="menu-buy">
                <span class="menu-price">${esc(fmt.money(m.price))}</span>
                <span class="qty-slot"></span>
              </div>
            </div>`).join('')}
          </div>
        </section>

        <aside class="booking-panel card cart-panel" id="cartPanel" aria-labelledby="cartTitle">
          <div class="booking-head"><h2 id="cartTitle">${esc(t('delivery.cart'))}</h2></div>
          <div id="cartBody"></div>
        </aside>
      </div>
      <a href="#cartPanel" class="cart-bar" id="cartBar" hidden></a>`;

    const menuEl = document.getElementById('menu');
    const body = document.getElementById('cartBody');
    const bar = document.getElementById('cartBar');

    const lines = () => Object.entries(c.items).filter(([id, q]) => q > 0 && item(id)).map(([id, qty]) => ({ ...item(id), qty }));
    function totals() {
      const subtotal = lines().reduce((n, l) => n + l.price * l.qty, 0);
      const fee = subtotal >= T.freeFrom || subtotal === 0 ? 0 : T.fee;
      return { subtotal, fee, total: subtotal + fee, count: lines().reduce((n, l) => n + l.qty, 0) };
    }
    const qtyCtl = (id, q) => (q > 0
      ? `<span class="qty"><button type="button" class="icon-btn" data-q="-1" data-id="${esc(id)}" aria-label="−">−</button><output>${q}</output><button type="button" class="icon-btn" data-q="1" data-id="${esc(id)}" aria-label="+">+</button></span>`
      : `<button type="button" class="btn btn-primary btn-sm" data-q="1" data-id="${esc(id)}"${data.delivers ? '' : ' disabled'}>${ui.icon('plus')}${esc(t('delivery.add'))}</button>`);

    // Keep what the user typed in the checkout form across cart redraws
    let draft = { address: '', apartment: '', name: user ? user.name : '', phone: user ? U.formatPhone(user.phone) : '', note: '', payment: 'online' };

    function draw() {
      U.$$('.menu-item', menuEl).forEach((el) => { el.querySelector('.qty-slot').innerHTML = qtyCtl(el.dataset.id, c.items[el.dataset.id] || 0); });
      const L = lines();
      const tt = totals();
      const form = document.getElementById('orderForm');
      if (form) draft = { ...draft, ...U.formData(form) };
      bar.hidden = !tt.count;
      bar.innerHTML = `<span>${ui.icon('plate')}${esc(t('delivery.viewCart'))} · ${tt.count}</span><strong>${esc(fmt.money(tt.total))}</strong>`;
      if (!L.length) {
        body.innerHTML = `<div class="cart-empty"><span aria-hidden="true">🛒</span><strong>${esc(t('delivery.cartEmpty'))}</strong><p class="muted small">${esc(t('delivery.cartEmptyHint'))}</p></div>`;
        return;
      }
      const short = tt.subtotal < T.minOrder;
      const next = `/r/${r.id}/order`;
      body.innerHTML = `
        <ul class="cart-lines">${L.map((l) => `<li>
          <span class="cart-name">${l.emoji} ${esc(l.name)}</span>
          ${qtyCtl(l.id, l.qty)}
          <span class="cart-sum">${esc(fmt.money(l.price * l.qty))}</span>
        </li>`).join('')}</ul>
        <dl class="cart-totals">
          <div><dt>${esc(t('delivery.subtotal'))}</dt><dd>${esc(fmt.money(tt.subtotal))}</dd></div>
          <div><dt>${esc(t('delivery.fee'))}</dt><dd>${tt.fee ? esc(fmt.money(tt.fee)) : `<span class="free">${esc(t('delivery.free'))}</span>`}</dd></div>
          <div class="cart-total"><dt>${esc(t('delivery.total'))}</dt><dd>${esc(fmt.money(tt.total))}</dd></div>
        </dl>
        ${short ? `<p class="notice small">${esc(t('validation.min_order', { min: fmt.money(T.minOrder) }))}</p>`
          : tt.fee ? `<p class="muted small">${esc(t('delivery.freeLeft', { v: fmt.money(T.freeFrom - tt.subtotal) }))}</p>` : ''}
        ${user ? `<form id="orderForm" novalidate>
          <div class="field"><label class="label" for="oAddr">${ui.icon('pin')}${esc(t('delivery.address'))}</label>
            <input class="input" id="oAddr" name="address" value="${esc(draft.address)}" placeholder="${esc(t('delivery.addressPh'))}" autocomplete="street-address" required>
            <small class="hint">${esc(t('delivery.inCity', { city: t('city.' + r.city) }))}</small></div>
          <div class="field"><label class="label" for="oApt">${esc(t('delivery.apartment'))} <span class="muted">${esc(t('common.optional'))}</span></label>
            <input class="input" id="oApt" name="apartment" value="${esc(draft.apartment)}"></div>
          <div class="field-row">
            <div class="field"><label class="label" for="oName">${esc(t('booking.name'))}</label>
              <input class="input" id="oName" name="name" value="${esc(draft.name)}" autocomplete="name" required></div>
            <div class="field"><label class="label" for="oPhone">${esc(t('booking.phone'))}</label>
              <input class="input" id="oPhone" name="phone" type="tel" value="${esc(draft.phone)}" autocomplete="tel" placeholder="+374 XX XXX XXX" required></div>
          </div>
          <div class="field" data-field="payment"><span class="label">${ui.icon('wallet')}${esc(t('delivery.payment'))}</span>
            <div class="pay-opts">${TB.api.PAYMENTS.map((p) => `<label class="pay-opt"><input type="radio" name="payment" value="${p}"${draft.payment === p ? ' checked' : ''}><span>${esc(t('delivery.pay.' + p))}</span></label>`).join('')}</div></div>
          <div class="field"><label class="label" for="oNote">${esc(t('booking.note'))} <span class="muted">${esc(t('common.optional'))}</span></label>
            <textarea class="input" id="oNote" name="note" rows="2" maxlength="300" placeholder="${esc(t('delivery.notePh'))}">${esc(draft.note)}</textarea></div>
          <button type="submit" class="btn btn-primary btn-block btn-lg" id="orderBtn"${short || !data.open ? ' disabled' : ''}>${esc(t('delivery.submit', { total: fmt.money(tt.total) }))}</button>
          ${!data.open ? `<p class="muted center small">${esc(t('errors.delivery_closed'))}</p>` : ''}
        </form>` : `<a class="btn btn-primary btn-block btn-lg" href="#/login?next=${encodeURIComponent(next)}">${esc(t('delivery.loginToOrder'))}</a>
          <p class="muted center small">${esc(t('delivery.cartKept'))}</p>`}`;
      const f = document.getElementById('orderForm');
      if (f) f.addEventListener('submit', submit);
    }

    async function setQty(id, delta) {
      if (c.foreign) {
        const ok = await ui.confirmDialog({ title: t('delivery.replaceTitle'), text: t('delivery.replaceText'), confirm: t('delivery.replaceConfirm') });
        if (!ok) return;
        c.foreign = null;
      }
      const q = Math.min(Math.max(0, (c.items[id] || 0) + delta), 20);
      if (q) c.items[id] = q; else delete c.items[id];
      cart.write({ rid: r.id, items: c.items });
      draw();
    }

    async function submit(e) {
      e.preventDefault();
      const form = e.target;
      const btn = document.getElementById('orderBtn');
      ui.clearErrors(form);
      const d = U.formData(form);
      try {
        const o = await ui.busy(btn, () => TB.api.createOrder({
          restaurantId: r.id, lines: lines().map((l) => ({ id: l.id, qty: l.qty })), ...d,
        }), t('delivery.placing'));
        cart.clear();
        ctx.go(o.needsPayment ? '/pay/' + o.id : '/order/' + o.id + '?new=1');
      } catch (err) {
        if (err.code === 'validation' && err.extra.field === 'cart') ui.toast(ui.errorText(err), 'error');
        else ui.showError(err, form);
      }
    }

    // Phone: hide the floating cart button while the cart itself is on screen
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(([en]) => bar.classList.toggle('cart-bar-off', en.isIntersecting), { threshold: 0.05 });
      io.observe(document.getElementById('cartPanel'));
      ctx.onCleanup(() => io.disconnect());
    }
    bar.addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById('cartPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // Listen on this page's own elements: ctx.main is shared by every page
    ctx.main.querySelector('.venue-page').addEventListener('click', (e) => {
      const b = e.target.closest('[data-q]');
      if (b && !b.disabled) setQty(b.dataset.id, Number(b.dataset.q));
    });
    draw();
  };

  // ---------- order tracking ----------
  TB.views.orderDetails = async (ctx) => {
    const id = ctx.params[0];
    async function drawOrder() {
      const o = await TB.api.getOrder(id);
      if (!ctx.isCurrent()) return;
      const r = o.restaurant || { name: '—', address: '', city: '' };
      const fresh = ctx.query.get('new') !== null && o.status === 'new' && !o.needsPayment;
      const cur = STEPS.indexOf(o.status);
      ctx.main.innerHTML = `
        <div class="container section narrow">
          <a href="#/me?tab=orders" class="back-link">${ui.icon('arrowLeft')}${esc(t('account.ordersBack'))}</a>
          <div class="card confirm-card">
            <div class="confirm-head status-${o.status === 'cancelled' ? 'cancelled' : 'confirmed'}">
              ${o.status !== 'cancelled' ? `<div class="confirm-icon">${ui.icons.check}</div>` : ''}
              <h1>${esc(fresh ? t('order.placedTitle') : t('order.title'))}</h1>
              <div class="badges center">${badge(o.status)}${o.payment === 'online' ? payBadge(o.paymentStatus) : ''}</div>
              ${fresh ? `<p class="muted">${esc(t('order.placedText'))}</p>` : ''}
              ${o.needsPayment ? `<p class="notice">${esc(t('pay.waiting'))}</p>
                <a class="btn btn-primary btn-lg" href="#/pay/${esc(o.id)}">${esc(t('pay.payBtn', { total: fmt.money(o.total) }))}</a>` : ''}
              ${o.paymentStatus === 'refunded' ? `<p class="notice">${esc(t('pay.refundedText', { total: fmt.money(o.total) }))}</p>` : ''}
              ${o.active && !o.needsPayment ? `<p class="eta">${ui.icon('clock')}${esc(t('order.etaAt', { from: plusMin(o.createdAt, o.etaMin), to: plusMin(o.createdAt, o.etaMax) }))}</p>` : ''}
            </div>
            ${o.status !== 'cancelled' ? `<ol class="track">${STEPS.map((s, i) => `<li class="${i < cur ? 'done' : i === cur ? 'now' : ''}">
              <span class="track-dot">${i <= cur ? ui.icons.check : ''}</span><span>${esc(t('order.status.' + s))}</span></li>`).join('')}</ol>` : ''}
            <div class="confirm-code"><span class="muted small">${esc(t('order.code'))}</span><strong>${esc(o.code)}</strong></div>
            <ul class="cart-lines order-lines">${o.lines.map((l) => `<li>
              <span class="cart-name">${l.emoji || ''} ${esc(l.name)}</span><span class="muted">× ${l.qty}</span><span class="cart-sum">${esc(fmt.money(l.price * l.qty))}</span></li>`).join('')}</ul>
            <dl class="cart-totals">
              <div><dt>${esc(t('delivery.subtotal'))}</dt><dd>${esc(fmt.money(o.subtotal))}</dd></div>
              <div><dt>${esc(t('delivery.fee'))}</dt><dd>${o.fee ? esc(fmt.money(o.fee)) : `<span class="free">${esc(t('delivery.free'))}</span>`}</dd></div>
              <div class="cart-total"><dt>${esc(t('delivery.total'))}</dt><dd>${esc(fmt.money(o.total))}</dd></div>
            </dl>
            <dl class="confirm-grid">
              <div><dt>${esc(t('booking.place'))}</dt><dd><a href="#/r/${esc(r.id)}">${esc(r.name)}</a></dd></div>
              <div><dt>${esc(t('order.placedAt'))}</dt><dd>${esc(fmt.dateTime(o.createdAt))}</dd></div>
              <div><dt>${esc(t('delivery.address'))}</dt><dd>${esc(t('city.' + o.city))}, ${esc(o.address)}${o.apartment ? ', ' + esc(o.apartment) : ''}</dd></div>
              <div><dt>${esc(t('delivery.payment'))}</dt><dd>${esc(paymentText(o))}</dd></div>
              <div><dt>${esc(t('booking.contact'))}</dt><dd>${esc(o.name)}<br><span class="muted">${esc(U.formatPhone(o.phone))}</span></dd></div>
              ${o.note ? `<div><dt>${esc(t('booking.note'))}</dt><dd>${esc(o.note)}</dd></div>` : ''}
            </dl>
            <div class="confirm-actions">
              ${r.phone ? `<a class="btn btn-ghost" href="tel:${esc(r.phone)}">${ui.icon('phone')}${esc(t('booking.callVenue'))}</a>` : ''}
              ${o.canCancel && o.userId === (ctx.user && ctx.user.id) ? `<button class="btn btn-danger-ghost" id="cancelOrder">${esc(t('order.cancel'))}</button>` : ''}
            </div>
          </div>
        </div>`;
      const cb = document.getElementById('cancelOrder');
      if (cb) cb.addEventListener('click', async () => {
        const ok = await ui.confirmDialog({ title: t('order.cancelTitle'), text: t('order.cancelText'), confirm: t('order.cancelConfirm'), danger: true });
        if (!ok) return;
        try { await TB.api.cancelOrder(o.id); ui.toast(t('order.cancelled'), 'success'); } catch (err) { ui.showError(err); }
        drawOrder();
      });
    }
    // Status changes made by the venue (admin, possibly in another tab) show up live
    ctx.onData(() => drawOrder().catch(() => {}));
    await drawOrder();
  };

  // ---------- online card payment (test mode, see js/payments.js) ----------
  TB.views.pay = async (ctx) => {
    const o = await TB.api.getOrder(ctx.params[0]);
    if (!o.needsPayment) return ctx.go('/order/' + o.id);
    const P = TB.payments;
    const r = o.restaurant || { name: '—' };
    const n = o.lines.reduce((a, l) => a + l.qty, 0);
    const testCards = [
      ['4242 4242 4242 4242', 'pay.test.ok'],
      ['4000 0000 0000 0002', 'pay.test.declined'],
      ['4000 0000 0000 9995', 'pay.test.funds'],
    ];
    ctx.main.innerHTML = `
      <div class="container section narrow pay-page">
        <a href="#/order/${esc(o.id)}" class="back-link">${ui.icon('arrowLeft')}${esc(t('pay.backToOrder'))}</a>
        <div class="card pay-card">
          ${P.TEST_MODE ? `<div class="test-banner">🧪 <div><strong>${esc(t('pay.testTitle'))}</strong><span>${esc(t('pay.testText'))}</span></div></div>` : ''}
          <div class="pay-head">
            <div><span class="muted small">${esc(r.name)} · ${esc(t('order.itemsN', { n }))} · ${esc(o.code)}</span>
              <h1>${esc(t('pay.title'))}</h1></div>
            <strong class="pay-amount">${esc(fmt.money(o.total))}</strong>
          </div>
          <div class="pay-body">
            <div class="card-visual" id="cardVisual" aria-hidden="true">
              <div class="cv-top"><span class="cv-chip"></span><span class="cv-brand" id="cvBrand"></span></div>
              <div class="cv-number" id="cvNumber">•••• •••• •••• ••••</div>
              <div class="cv-bottom"><span id="cvHolder">${esc(t('pay.holderPh'))}</span><span id="cvExp">MM/YY</span></div>
            </div>
            <form id="payForm" novalidate autocomplete="off">
              <div class="field"><label class="label" for="cNum">${esc(t('pay.number'))}</label>
                <input class="input" id="cNum" name="number" inputmode="numeric" autocomplete="off" placeholder="0000 0000 0000 0000" maxlength="23" required></div>
              <div class="field-row">
                <div class="field"><label class="label" for="cExp">${esc(t('pay.expiry'))}</label>
                  <input class="input" id="cExp" name="expiry" inputmode="numeric" autocomplete="off" placeholder="MM/YY" maxlength="5" required></div>
                <div class="field"><label class="label" for="cCvc">CVC</label>
                  <input class="input" id="cCvc" name="cvc" inputmode="numeric" autocomplete="off" placeholder="123" maxlength="4" required></div>
              </div>
              <div class="field"><label class="label" for="cHolder">${esc(t('pay.holder'))}</label>
                <input class="input" id="cHolder" name="holder" autocomplete="off" placeholder="${esc(t('pay.holderPh'))}" required></div>
              <button type="submit" class="btn btn-primary btn-block btn-lg" id="payBtn">🔒 ${esc(t('pay.payBtn', { total: fmt.money(o.total) }))}</button>
              <p class="muted small center pay-secure">${esc(t('pay.secure'))}</p>
            </form>
          </div>
          ${P.TEST_MODE ? `<div class="test-cards">
            <strong class="small">${esc(t('pay.testCards'))}</strong>
            ${testCards.map(([num, k]) => `<button type="button" class="test-card" data-card="${num}"><code>${num}</code><span>${esc(t(k))}</span></button>`).join('')}
            <p class="muted small">${esc(t('pay.testAny'))}</p>
          </div>` : ''}
        </div>
      </div>`;

    const form = document.getElementById('payForm');
    const groups = (d) => d.replace(/(\d{4})(?=\d)/g, '$1 ');
    function preview() {
      const d = P.digits(form.number.value).slice(0, 19);
      document.getElementById('cvNumber').textContent = d.padEnd(16, '•').replace(/(.{4})(?=.)/g, '$1 ');
      document.getElementById('cvBrand').textContent = BRANDS[P.brand(d)] || '';
      document.getElementById('cvHolder').textContent = form.holder.value.trim().toUpperCase() || t('pay.holderPh');
      document.getElementById('cvExp').textContent = form.expiry.value || 'MM/YY';
    }
    form.number.addEventListener('input', () => { form.number.value = groups(P.digits(form.number.value).slice(0, 19)); preview(); });
    form.expiry.addEventListener('input', (e) => {
      let d = P.digits(form.expiry.value).slice(0, 4);
      if (d.length >= 3 || (d.length === 2 && e.inputType !== 'deleteContentBackward')) d = d.slice(0, 2) + '/' + d.slice(2);
      form.expiry.value = d;
      preview();
    });
    form.cvc.addEventListener('input', () => { form.cvc.value = P.digits(form.cvc.value).slice(0, 4); });
    form.holder.addEventListener('input', preview);
    ctx.main.querySelector('.pay-page').addEventListener('click', (e) => {
      const b = e.target.closest('[data-card]');
      if (!b) return;
      const next = new Date(); next.setFullYear(next.getFullYear() + 2);
      form.number.value = b.dataset.card;
      form.expiry.value = U.pad(next.getMonth() + 1) + '/' + String(next.getFullYear()).slice(2);
      form.cvc.value = '123';
      if (!form.holder.value) form.holder.value = (ctx.user && ctx.user.name) || 'Test';
      ui.clearErrors(form);
      preview();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ui.clearErrors(form);
      const btn = document.getElementById('payBtn');
      try {
        await ui.busy(btn, () => TB.api.payOrder(o.id, U.formData(form)), t('pay.processing'));
        ui.toast(t('pay.success'), 'success');
        ctx.go('/order/' + o.id + '?new=1');
      } catch (err) {
        // Declined: keep the page, clear the sensitive fields, let the user try another card
        if (err instanceof TB.AppError && err.code !== 'validation') { form.cvc.value = ''; }
        ui.showError(err, form);
      }
    });
    preview();
  };
})(window.TB);
