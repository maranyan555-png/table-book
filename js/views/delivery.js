'use strict';
// Delivery: menu + cart on the restaurant page, checkout, order status page.
(function (TB) {
  const { esc, t, fmt, ui } = TB;
  const U = TB.util;
  TB.views = TB.views || {};

  const STEPS = ['new', 'preparing', 'on_the_way', 'delivered'];

  function stepper(id, qty) {
    return qty
      ? `<span class="qty" data-id="${esc(id)}">
          <button type="button" class="icon-btn" data-qty="-1" aria-label="${esc(t('delivery.less'))}">−</button>
          <output>${esc(qty)}</output>
          <button type="button" class="icon-btn" data-qty="1" aria-label="${esc(t('delivery.more'))}">+</button>
        </span>`
      : `<button type="button" class="btn btn-ghost btn-sm" data-add="${esc(id)}">${ui.icon('plus')}${esc(t('delivery.add'))}</button>`;
  }

  // Adds/changes a dish; if the cart holds another restaurant's dishes, offers to start a new cart
  async function changeQty(restaurantId, menuId, qty) {
    if (TB.cart.setQty(restaurantId, menuId, qty)) return true;
    const ok = await ui.confirmDialog({ title: t('delivery.otherCartTitle'), text: t('delivery.otherCartText'), confirm: t('delivery.otherCartConfirm') });
    if (!ok) return false;
    TB.cart.clear();
    return TB.cart.setQty(restaurantId, menuId, qty);
  }

  // ---------- restaurant page: menu + cart bar ----------
  async function menuSection(ctx, r, mount) {
    if (!r.deliveryOpen) return;
    const items = await TB.api.menu(r.id);
    if (!ctx.isCurrent()) return;
    // Delivers but the menu isn't filled in yet: say so and offer to order by phone
    if (!items.length) {
      mount.innerHTML = `
        <section class="card menu-section" id="menu" aria-labelledby="menuTitle">
          <div class="menu-head">
            <h2 id="menuTitle">${esc(t('delivery.menuTitle'))}</h2>
            <span class="badge badge-confirmed">${esc(t('delivery.free'))}</span>
          </div>
          <p class="muted">${esc(t('delivery.menuSoon'))}</p>
          ${r.phone ? `<a class="btn btn-delivery" href="tel:${esc(r.phone)}">${ui.icon('phone')}${esc(t('delivery.orderByPhone', { phone: U.formatPhone(r.phone) }))}</a>` : ''}
        </section>`;
      return;
    }

    function draw() {
      const cart = TB.cart.get();
      const mine = cart.restaurantId === r.id ? cart.items : {};
      const cats = [...new Set(items.map((m) => m.category || ''))];
      mount.innerHTML = `
        <section class="card menu-section" id="menu" aria-labelledby="menuTitle">
          <div class="menu-head">
            <h2 id="menuTitle">${esc(t('delivery.menuTitle'))}</h2>
            <span class="badge badge-confirmed">${esc(t('delivery.free'))}</span>
          </div>
          <p class="muted small">${esc(t('delivery.menuHint'))}</p>
          ${cats.map((c) => `
            ${c ? `<h3 class="menu-cat">${esc(c)}</h3>` : ''}
            <ul class="menu-list">${items.filter((m) => (m.category || '') === c).map((m) => `
              <li class="menu-item">
                <div class="menu-item-main"><strong>${esc(m.name)}</strong>${m.description ? `<span class="muted small">${esc(m.description)}</span>` : ''}</div>
                <span class="menu-price">${esc(fmt.money(m.price))}</span>
                ${stepper(m.id, mine[m.id] || 0)}
              </li>`).join('')}
            </ul>`).join('')}
        </section>`;
      drawBar();
    }

    function drawBar() {
      let bar = document.getElementById('cartBar');
      const cart = TB.cart.get();
      const n = cart.restaurantId === r.id ? Object.values(cart.items).reduce((a, q) => a + q, 0) : 0;
      if (!n) { if (bar) bar.remove(); return; }
      const total = items.reduce((sum, m) => sum + (cart.items[m.id] || 0) * m.price, 0);
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'cartBar';
        bar.className = 'cart-bar';
        document.body.appendChild(bar);
      }
      bar.innerHTML = `<div class="container cart-bar-inner">
        <span><strong>${esc(t('delivery.itemsN', { n }))}</strong> · ${esc(fmt.money(total))}</span>
        <a class="btn btn-primary" href="#/checkout">${esc(t('delivery.checkout'))}</a>
      </div>`;
    }

    mount.addEventListener('click', async (e) => {
      const add = e.target.closest('[data-add]');
      const step = e.target.closest('[data-qty]');
      if (!add && !step) return;
      const id = add ? add.dataset.add : step.closest('.qty').dataset.id;
      const cur = TB.cart.get();
      const qty = (cur.restaurantId === r.id ? cur.items[id] || 0 : 0) + (add ? 1 : Number(step.dataset.qty));
      if (qty > TB.api.MAX_QTY) return;
      await changeQty(r.id, id, qty);
    });
    ctx.onCleanup(TB.cart.subscribe(() => { if (ctx.isCurrent()) draw(); }));
    ctx.onCleanup(() => { const bar = document.getElementById('cartBar'); if (bar) bar.remove(); });
    draw();
  }

  // ---------- checkout ----------
  TB.views.checkout = async (ctx) => {
    const user = ctx.user;
    let cart = TB.cart.get();
    const emptyView = () => {
      ctx.main.innerHTML = `<div class="container section narrow">${ui.empty('🛒', t('delivery.cartEmpty'), t('delivery.cartEmptyHint'),
        `<a class="btn btn-primary" href="#/">${esc(t('common.allRestaurants'))}</a>`)}</div>`;
    };
    if (!cart.restaurantId) return emptyView();
    let r;
    let items;
    try {
      r = await TB.api.getRestaurant(cart.restaurantId);
      items = await TB.api.menu(r.id);
    } catch (err) {
      if (err.code === 'not_found') { TB.cart.clear(); return emptyView(); }
      throw err;
    }
    // Dishes removed from the menu meanwhile drop out of the cart
    Object.keys(cart.items).forEach((id) => { if (!items.some((m) => m.id === id)) TB.cart.setQty(r.id, id, 0); });
    cart = TB.cart.get();
    if (!cart.restaurantId) return emptyView();

    ctx.main.innerHTML = `
      <div class="container section checkout">
        <a href="#/r/${esc(r.id)}" class="back-link">${ui.icon('arrowLeft')}${esc(r.name)}</a>
        <h1>${esc(t('delivery.checkoutTitle'))}</h1>
        <div class="checkout-grid">
          <section class="card checkout-cart">
            <h2>${esc(t('delivery.yourOrder'))}</h2>
            <ul class="menu-list" id="cartList"></ul>
            <dl class="order-sum" id="cartSum"></dl>
          </section>
          <form class="card checkout-form" id="orderForm" novalidate>
            <h2>${esc(t('delivery.whereTo'))}</h2>
            <div class="field"><label class="label" for="oName">${esc(t('booking.name'))}</label>
              <input class="input" id="oName" name="name" value="${esc(user.name)}" autocomplete="name" required></div>
            <div class="field"><label class="label" for="oPhone">${esc(t('booking.phone'))}</label>
              <input class="input" id="oPhone" name="phone" type="tel" value="${esc(user.phone ? U.formatPhone(user.phone) : '')}" autocomplete="tel" placeholder="+374 XX XXX XXX" required></div>
            <div class="field"><label class="label" for="oAddr">${esc(t('delivery.address'))}</label>
              <textarea class="input" id="oAddr" name="address" rows="2" maxlength="200" autocomplete="street-address" placeholder="${esc(t('delivery.addressPlaceholder'))}" required></textarea></div>
            <div class="field"><label class="label" for="oNote">${esc(t('booking.note'))} <span class="muted">${esc(t('common.optional'))}</span></label>
              <textarea class="input" id="oNote" name="note" rows="2" maxlength="300" placeholder="${esc(t('delivery.notePlaceholder'))}"></textarea></div>
            <div class="field" data-field="payment"><span class="label">${esc(t('delivery.payment'))}</span>
              <div class="pay-options">${TB.api.PAYMENTS.map((p, i) => `
                <label class="pay-option"><input type="radio" name="payment" value="${p}" ${i === 0 ? 'checked' : ''}><span>${esc(t('delivery.pay.' + p))}</span></label>`).join('')}
              </div>
              <small class="hint">${esc(t('delivery.payHint'))}</small></div>
            <button type="submit" class="btn btn-primary btn-block btn-lg">${esc(t('delivery.place'))}</button>
          </form>
        </div>
      </div>`;

    function drawCart() {
      const c = TB.cart.get();
      if (!c.restaurantId) { emptyView(); return; }
      const rows = items.filter((m) => c.items[m.id]);
      const total = rows.reduce((n, m) => n + m.price * c.items[m.id], 0);
      document.getElementById('cartList').innerHTML = rows.map((m) => `
        <li class="menu-item">
          <div class="menu-item-main"><strong>${esc(m.name)}</strong><span class="muted small">${esc(fmt.money(m.price))}</span></div>
          <span class="menu-price">${esc(fmt.money(m.price * c.items[m.id]))}</span>
          ${stepper(m.id, c.items[m.id])}
        </li>`).join('');
      document.getElementById('cartSum').innerHTML = `
        <div><dt>${esc(t('delivery.subtotal'))}</dt><dd>${esc(fmt.money(total))}</dd></div>
        <div><dt>${esc(t('delivery.fee'))}</dt><dd>${esc(t('delivery.freeShort'))}</dd></div>
        <div class="order-total"><dt>${esc(t('delivery.total'))}</dt><dd>${esc(fmt.money(total))}</dd></div>`;
    }

    document.getElementById('cartList').addEventListener('click', (e) => {
      const step = e.target.closest('[data-qty]');
      if (!step) return;
      const id = step.closest('.qty').dataset.id;
      TB.cart.setQty(r.id, id, (TB.cart.get().items[id] || 0) + Number(step.dataset.qty));
    });
    ctx.onCleanup(TB.cart.subscribe(() => { if (ctx.isCurrent() && document.getElementById('cartList')) drawCart(); }));

    const form = document.getElementById('orderForm');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ui.clearErrors(form);
      const d = U.formData(form);
      const c = TB.cart.get();
      try {
        const o = await ui.busy(form.querySelector('[type=submit]'), () => TB.api.createOrder({
          restaurantId: r.id, items: Object.entries(c.items).map(([id, qty]) => ({ id, qty })),
          name: d.name, phone: d.phone, address: d.address, note: d.note, payment: d.payment,
        }));
        TB.cart.clear();
        ctx.go('/order/' + o.id);
      } catch (err) { ui.showError(err, form); }
    });
    drawCart();
  };

  // ---------- order status ----------
  TB.views.order = async (ctx) => {
    const id = ctx.params[0];
    async function draw() {
      const o = await TB.api.getOrder(id);
      if (!ctx.isCurrent()) return;
      const at = STEPS.indexOf(o.status);
      const fresh = Date.now() - new Date(o.createdAt).getTime() < 60000;
      ctx.main.innerHTML = `
        <div class="container section narrow">
          <a href="#/me?tab=orders" class="back-link">${ui.icon('arrowLeft')}${esc(t('delivery.myOrders'))}</a>
          <div class="card confirm-card">
            <div class="confirm-head status-${o.status === 'cancelled' ? 'cancelled' : 'confirmed'}">
              ${o.status !== 'cancelled' ? `<div class="confirm-icon">${ui.icons.check}</div>` : ''}
              <h1>${esc(fresh && o.status === 'new' ? t('delivery.placedTitle') : t('delivery.orderTitle'))}</h1>
              <div>${orderBadge(o.status)}</div>
              ${fresh && o.status === 'new' ? `<p class="muted">${esc(t('delivery.placedText'))}</p>` : ''}
            </div>
            ${o.status !== 'cancelled' ? `<ol class="order-steps">${STEPS.map((s, i) => `<li class="${i <= at ? 'done' : ''}${i === at ? ' current' : ''}"><span></span>${esc(t('orderStatus.' + s))}</li>`).join('')}</ol>` : ''}
            <div class="confirm-code"><span class="muted small">${esc(t('delivery.code'))}</span><strong>${esc(o.code)}</strong></div>
            <ul class="menu-list order-items">${o.items.map((x) => `
              <li class="menu-item"><div class="menu-item-main"><strong>${esc(x.name)}</strong><span class="muted small">${esc(x.qty)} × ${esc(fmt.money(x.price))}</span></div>
              <span class="menu-price">${esc(fmt.money(x.qty * x.price))}</span></li>`).join('')}
            </ul>
            <dl class="order-sum">
              <div><dt>${esc(t('delivery.fee'))}</dt><dd>${esc(t('delivery.freeShort'))}</dd></div>
              <div class="order-total"><dt>${esc(t('delivery.total'))}</dt><dd>${esc(fmt.money(o.total))}</dd></div>
            </dl>
            <dl class="confirm-grid">
              <div><dt>${esc(t('booking.place'))}</dt><dd><a href="#/r/${esc(o.restaurant.id)}">${esc(o.restaurant.name)}</a></dd></div>
              <div><dt>${esc(t('delivery.placedAt'))}</dt><dd>${esc(fmt.dateTime(o.createdAt))}</dd></div>
              <div class="span2"><dt>${esc(t('delivery.address'))}</dt><dd>${esc(o.address)}</dd></div>
              <div><dt>${esc(t('booking.contact'))}</dt><dd>${esc(o.name)}<br><span class="muted">${esc(U.formatPhone(o.phone))}</span></dd></div>
              <div><dt>${esc(t('delivery.payment'))}</dt><dd>${esc(t('delivery.pay.' + o.payment))}</dd></div>
              ${o.note ? `<div class="span2"><dt>${esc(t('booking.note'))}</dt><dd>${esc(o.note)}</dd></div>` : ''}
            </dl>
            <div class="confirm-actions">
              ${o.restaurant.phone ? `<a class="btn btn-ghost" href="tel:${esc(o.restaurant.phone)}">${ui.icon('phone')}${esc(t('booking.callVenue'))}</a>` : ''}
              ${o.canCancel ? `<button class="btn btn-danger-ghost" id="cancelOrder">${esc(t('delivery.cancel'))}</button>` : ''}
            </div>
          </div>
        </div>`;
      const c = document.getElementById('cancelOrder');
      if (c) c.addEventListener('click', () => cancelOrderFlow(o.id, draw));
    }
    // Status changes made by the restaurant (admin) show up live
    ctx.onData(() => draw().catch(() => {}));
    await draw();
  };

  function orderBadge(status) {
    const cls = { new: 'badge-no_show', preparing: 'badge-no_show', on_the_way: 'badge-confirmed', delivered: 'badge-completed', cancelled: 'badge-cancelled' }[status];
    return `<span class="badge ${cls}">${esc(t('orderStatus.' + status))}</span>`;
  }

  async function cancelOrderFlow(id, after) {
    const ok = await ui.confirmDialog({ title: t('delivery.cancelTitle'), text: t('delivery.cancelText'), confirm: t('delivery.cancel'), danger: true });
    if (!ok) return;
    try {
      await TB.api.cancelOrder(id);
      ui.toast(t('delivery.cancelled'), 'success');
      after();
    } catch (err) { ui.showError(err); }
  }

  // Compact card for the "My bookings → Orders" tab
  function orderCard(o) {
    const n = o.items.reduce((a, x) => a + x.qty, 0);
    return `<article class="card booking-card">
      <div class="booking-thumb">${ui.img(o.restaurant.image, o.restaurant.name)}</div>
      <div class="booking-main">
        <div class="booking-top">
          <h3><a href="#/order/${esc(o.id)}">${esc(o.restaurant.name)}</a></h3>
          ${orderBadge(o.status)}
        </div>
        <ul class="booking-facts">
          <li>${ui.icon('calendar')}${esc(fmt.dateTime(o.createdAt))}</li>
          <li>${ui.icon('plate')}${esc(t('delivery.itemsN', { n }))}</li>
          <li>${ui.icon('wallet')}${esc(fmt.money(o.total))}</li>
          <li>${ui.icon('pin')}${esc(o.address)}</li>
        </ul>
        <div class="booking-bottom">
          <span class="code" title="${esc(t('delivery.code'))}">${esc(o.code)}</span>
          <span class="booking-actions">
            <a class="btn btn-ghost btn-sm" href="#/order/${esc(o.id)}">${esc(t('common.details'))}</a>
            ${o.canCancel ? `<button class="btn btn-danger-ghost btn-sm" data-cancel-order="${esc(o.id)}">${esc(t('delivery.cancel'))}</button>` : ''}
          </span>
        </div>
      </div>
    </article>`;
  }

  TB.delivery = { menuSection, orderCard, orderBadge, cancelOrderFlow };
})(window.TB);
