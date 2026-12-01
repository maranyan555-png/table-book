// Delivery menu on the restaurant page, with the cart bar at the bottom of the screen.
import { Fragment, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { fmt, t, U } from '../shared';
import { api } from '../api';
import { cart, useCart } from '../cart';
import { confirmDialog, Icon } from '../ui';
import { useAsync } from '../hooks';

// "+ Add" button, or − n + when the dish is in the cart
export function QtyStepper({ qty, onChange }) {
  if (!qty) {
    return <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(1)}><Icon name="plus" />{t('delivery.add')}</button>;
  }
  return (
    <span className="qty">
      <button type="button" className="icon-btn" aria-label={t('delivery.less')} onClick={() => onChange(qty - 1)}>−</button>
      <output>{qty}</output>
      <button type="button" className="icon-btn" aria-label={t('delivery.more')} disabled={qty >= api.MAX_QTY} onClick={() => onChange(qty + 1)}>+</button>
    </span>
  );
}

// Adds/changes a dish; if the cart holds another restaurant's dishes, offers to start a new cart
async function changeQty(restaurantId, menuId, qty) {
  if (qty > api.MAX_QTY) return false;
  if (cart.setQty(restaurantId, menuId, qty)) return true;
  const ok = await confirmDialog({ title: t('delivery.otherCartTitle'), text: t('delivery.otherCartText'), confirm: t('delivery.otherCartConfirm') });
  if (!ok) return false;
  cart.clear();
  return cart.setQty(restaurantId, menuId, qty);
}

export default function MenuSection({ r, scrollTo }) {
  const menu = useAsync(() => api.menu(r.id), [r.id]);
  const c = useCart();
  const items = menu.data;

  // Came from a card's "Order" button: jump straight to the menu
  useEffect(() => {
    if (!scrollTo || !items) return;
    const m = document.getElementById('menu');
    if (m) requestAnimationFrame(() => m.scrollIntoView());
  }, [scrollTo, items]);

  if (!items) return null;
  // Delivers but the menu isn't filled in yet: say so and offer to order by phone
  if (!items.length) {
    return (
      <section className="card menu-section" id="menu" aria-labelledby="menuTitle">
        <div className="menu-head">
          <h2 id="menuTitle">{t('delivery.menuTitle')}</h2>
          <span className="badge badge-confirmed">{t('delivery.free')}</span>
        </div>
        <p className="muted">{t('delivery.menuSoon')}</p>
        {r.phone ? <a className="btn btn-delivery" href={'tel:' + r.phone}><Icon name="phone" />{t('delivery.orderByPhone', { phone: U.formatPhone(r.phone) })}</a> : null}
      </section>
    );
  }

  const mine = c.restaurantId === r.id ? c.items : {};
  const cats = [...new Set(items.map((m) => m.category || ''))];
  const n = Object.values(mine).reduce((a, q) => a + q, 0);
  const total = items.reduce((sum, m) => sum + (mine[m.id] || 0) * m.price, 0);

  return (
    <>
      <section className="card menu-section" id="menu" aria-labelledby="menuTitle">
        <div className="menu-head">
          <h2 id="menuTitle">{t('delivery.menuTitle')}</h2>
          <span className="badge badge-confirmed">{t('delivery.free')}</span>
        </div>
        <p className="muted small">{t('delivery.menuHint')}</p>
        {cats.map((cat) => (
          <Fragment key={cat}>
            {cat ? <h3 className="menu-cat">{cat}</h3> : null}
            <ul className="menu-list">
              {items.filter((m) => (m.category || '') === cat).map((m) => (
                <li key={m.id} className="menu-item">
                  <div className="menu-item-main">
                    <strong>{m.name}</strong>
                    {m.description ? <span className="muted small">{m.description}</span> : null}
                  </div>
                  <span className="menu-price">{fmt.money(m.price)}</span>
                  <QtyStepper qty={mine[m.id] || 0} onChange={(q) => changeQty(r.id, m.id, q)} />
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
      </section>
      {n ? createPortal(
        <div className="cart-bar">
          <div className="container cart-bar-inner">
            <span><strong>{t('delivery.itemsN', { n })}</strong> · {fmt.money(total)}</span>
            <Link className="btn btn-primary" to="/checkout">{t('delivery.checkout')}</Link>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
