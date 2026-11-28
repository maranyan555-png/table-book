// Order status page; status changes made by the restaurant show up live.
import { Link, useParams } from 'react-router-dom';
import { fmt, t, U, venueRef } from '../shared';
import { api } from '../api';
import { Icon, icons, PageLoading } from '../ui';
import { useAsync, useLive, useTitle } from '../hooks';
import { LoadError } from '../App';
import { cancelOrderFlow, OrderBadge } from './orders';

const STEPS = ['new', 'preparing', 'on_the_way', 'delivered'];

export default function Order() {
  const { id } = useParams();
  const order = useAsync(() => api.getOrder(id), [id]);
  useLive(order.reload);
  const o = order.data;
  const fresh = o && Date.now() - new Date(o.createdAt).getTime() < 60000 && o.status === 'new';
  const title = o ? (fresh ? t('delivery.placedTitle') : t('delivery.orderTitle')) : '';
  useTitle(title);
  if (order.error) return <LoadError error={order.error} />;
  if (!o) return <PageLoading />;
  const at = STEPS.indexOf(o.status);

  return (
    <div className="container section narrow">
      <Link to="/me?tab=orders" className="back-link"><Icon name="arrowLeft" />{t('delivery.myOrders')}</Link>
      <div className="card confirm-card">
        <div className={'confirm-head status-' + (o.status === 'cancelled' ? 'cancelled' : 'confirmed')}>
          {o.status !== 'cancelled' ? <div className="confirm-icon" dangerouslySetInnerHTML={{ __html: icons.check }} /> : null}
          <h1>{title}</h1>
          <div><OrderBadge status={o.status} /></div>
          {fresh ? <p className="muted">{t('delivery.placedText')}</p> : null}
        </div>
        {o.status !== 'cancelled' ? (
          <ol className="order-steps">
            {STEPS.map((s, i) => (
              <li key={s} className={(i <= at ? 'done' : '') + (i === at ? ' current' : '')}><span />{t('orderStatus.' + s)}</li>
            ))}
          </ol>
        ) : null}
        <div className="confirm-code"><span className="muted small">{t('delivery.code')}</span><strong>{o.code}</strong></div>
        <ul className="menu-list order-items">
          {o.items.map((x, i) => (
            <li key={i} className="menu-item">
              <div className="menu-item-main"><strong>{x.name}</strong><span className="muted small">{x.qty} × {fmt.money(x.price)}</span></div>
              <span className="menu-price">{fmt.money(x.qty * x.price)}</span>
            </li>
          ))}
        </ul>
        <dl className="order-sum">
          <div><dt>{t('delivery.fee')}</dt><dd>{t('delivery.freeShort')}</dd></div>
          <div className="order-total"><dt>{t('delivery.total')}</dt><dd>{fmt.money(o.total)}</dd></div>
        </dl>
        <dl className="confirm-grid">
          <div><dt>{t('booking.place')}</dt><dd><Link to={'/r/' + venueRef(o.restaurant)}>{o.restaurant.name}</Link></dd></div>
          <div><dt>{t('delivery.placedAt')}</dt><dd>{fmt.dateTime(o.createdAt)}</dd></div>
          <div className="span2"><dt>{t('delivery.address')}</dt><dd>{o.address}</dd></div>
          <div><dt>{t('booking.contact')}</dt><dd>{o.name}<br /><span className="muted">{U.formatPhone(o.phone)}</span></dd></div>
          <div><dt>{t('delivery.payment')}</dt><dd>{t('delivery.pay.' + o.payment)}</dd></div>
          {o.note ? <div className="span2"><dt>{t('booking.note')}</dt><dd>{o.note}</dd></div> : null}
        </dl>
        <div className="confirm-actions">
          {o.restaurant.phone ? <a className="btn btn-ghost" href={'tel:' + o.restaurant.phone}><Icon name="phone" />{t('booking.callVenue')}</a> : null}
          {o.canCancel ? <button type="button" className="btn btn-danger-ghost" onClick={() => cancelOrderFlow(o.id, order.reload)}>{t('delivery.cancel')}</button> : null}
        </div>
      </div>
    </div>
  );
}
