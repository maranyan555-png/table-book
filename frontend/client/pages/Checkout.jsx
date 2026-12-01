// Checkout: the cart and the delivery details.
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fmt, t, U, venueRef } from '../shared';
import { api } from '../api';
import { cart, useCart } from '../cart';
import { useSession } from '../session';
import { BusyButton, Empty, Field, Icon, PageLoading, useBusy, useFormErrors } from '../ui';
import { useAsync, useTitle } from '../hooks';
import { LoadError } from '../App';
import { QtyStepper } from './MenuSection';

function EmptyCart() {
  return (
    <div className="container section narrow">
      <Empty icon="🛒" title={t('delivery.cartEmpty')} text={t('delivery.cartEmptyHint')}>
        <Link className="btn btn-primary" to="/">{t('common.allRestaurants')}</Link>
      </Empty>
    </div>
  );
}

export default function Checkout() {
  useTitle(t('delivery.checkoutTitle'));
  const c = useCart();
  const rid = c.restaurantId;
  const data = useAsync(async () => {
    if (!rid) return null;
    const r = await api.getRestaurant(rid);
    return { r, items: await api.menu(r.id) };
  }, [rid]);

  // The venue is gone: empty the cart. Dishes removed from the menu meanwhile drop out of it.
  const gone = data.error && data.error.code === 'not_found';
  useEffect(() => { if (gone) cart.clear(); }, [gone]);
  useEffect(() => {
    if (!data.data) return;
    const { r, items } = data.data;
    Object.keys(cart.get().items).forEach((id) => { if (!items.some((m) => m.id === id)) cart.setQty(r.id, id, 0); });
  }, [data.data]);

  if (!rid || gone) return <EmptyCart />;
  if (data.error) return <LoadError error={data.error} />;
  if (!data.data || data.data.r.id !== rid) return <PageLoading />;
  return <CheckoutPage r={data.data.r} items={data.data.items} c={c} />;
}

function CheckoutPage({ r, items, c }) {
  const { user } = useSession();
  const navigate = useNavigate();
  const { errors, show, clear } = useFormErrors();
  const [busy, run] = useBusy();
  const rows = items.filter((m) => c.items[m.id]);
  const total = rows.reduce((n, m) => n + m.price * c.items[m.id], 0);

  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clear();
    const d = U.formData(form);
    const now = cart.get();
    try {
      const o = await run(() => api.createOrder({
        restaurantId: r.id, items: Object.entries(now.items).map(([id, qty]) => ({ id, qty })),
        name: d.name, phone: d.phone, address: d.address, note: d.note, payment: d.payment,
      }));
      navigate('/order/' + o.id);
      cart.clear();
    } catch (err) { show(err, form); }
  };

  return (
    <div className="container section checkout">
      <Link to={'/r/' + venueRef(r)} className="back-link"><Icon name="arrowLeft" />{r.name}</Link>
      <h1>{t('delivery.checkoutTitle')}</h1>
      <div className="checkout-grid">
        <section className="card checkout-cart">
          <h2>{t('delivery.yourOrder')}</h2>
          <ul className="menu-list">
            {rows.map((m) => (
              <li key={m.id} className="menu-item">
                <div className="menu-item-main"><strong>{m.name}</strong><span className="muted small">{fmt.money(m.price)}</span></div>
                <span className="menu-price">{fmt.money(m.price * c.items[m.id])}</span>
                <QtyStepper qty={c.items[m.id]} onChange={(q) => cart.setQty(r.id, m.id, q)} />
              </li>
            ))}
          </ul>
          <dl className="order-sum">
            <div><dt>{t('delivery.subtotal')}</dt><dd>{fmt.money(total)}</dd></div>
            <div><dt>{t('delivery.fee')}</dt><dd>{t('delivery.freeShort')}</dd></div>
            <div className="order-total"><dt>{t('delivery.total')}</dt><dd>{fmt.money(total)}</dd></div>
          </dl>
        </section>
        <form className="card checkout-form" noValidate onSubmit={onSubmit}>
          <h2>{t('delivery.whereTo')}</h2>
          <Field name="name" errors={errors} label={t('booking.name')} htmlFor="oName">
            <input className="input" id="oName" name="name" defaultValue={user.name} autoComplete="name" required />
          </Field>
          <Field name="phone" errors={errors} label={t('booking.phone')} htmlFor="oPhone">
            <input className="input" id="oPhone" name="phone" type="tel" defaultValue={user.phone ? U.formatPhone(user.phone) : ''} autoComplete="tel" placeholder="+374 XX XXX XXX" required />
          </Field>
          <Field name="address" errors={errors} label={t('delivery.address')} htmlFor="oAddr">
            <textarea className="input" id="oAddr" name="address" rows={2} maxLength={200} autoComplete="street-address" placeholder={t('delivery.addressPlaceholder')} required />
          </Field>
          <Field name="note" errors={errors} label={<>{t('booking.note')} <span className="muted">{t('common.optional')}</span></>} htmlFor="oNote">
            <textarea className="input" id="oNote" name="note" rows={2} maxLength={300} placeholder={t('delivery.notePlaceholder')} />
          </Field>
          <Field name="payment" errors={errors} label={t('delivery.payment')} hint={t('delivery.payHint')}>
            <div className="pay-options">
              {api.PAYMENTS.map((p, i) => (
                <label key={p} className="pay-option"><input type="radio" name="payment" value={p} defaultChecked={i === 0} /><span>{t('delivery.pay.' + p)}</span></label>
              ))}
            </div>
          </Field>
          <BusyButton className="btn btn-primary btn-block btn-lg" busy={busy}>{t('delivery.place')}</BusyButton>
        </form>
      </div>
    </div>
  );
}
