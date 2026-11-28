// Delivery order pieces used by several pages: status badge, cancel flow, order card.
import { Link } from 'react-router-dom';
import { fmt, t } from '../shared';
import { api } from '../api';
import { confirmDialog, errorText, Icon, Img, toast } from '../ui';

const BADGE = { new: 'badge-no_show', preparing: 'badge-no_show', on_the_way: 'badge-confirmed', delivered: 'badge-completed', cancelled: 'badge-cancelled' };
export const OrderBadge = ({ status }) => <span className={'badge ' + BADGE[status]}>{t('orderStatus.' + status)}</span>;

export async function cancelOrderFlow(id, after) {
  const ok = await confirmDialog({ title: t('delivery.cancelTitle'), text: t('delivery.cancelText'), confirm: t('delivery.cancel'), danger: true });
  if (!ok) return;
  try {
    await api.cancelOrder(id);
    toast(t('delivery.cancelled'), 'success');
    after();
  } catch (err) { toast(errorText(err), 'error'); }
}

// Compact card for the "My bookings → Orders" tab
export function OrderCard({ o, onChange }) {
  const n = o.items.reduce((a, x) => a + x.qty, 0);
  return (
    <article className="card booking-card">
      <div className="booking-thumb"><Img src={o.restaurant.image} name={o.restaurant.name} /></div>
      <div className="booking-main">
        <div className="booking-top">
          <h3><Link to={'/order/' + o.id}>{o.restaurant.name}</Link></h3>
          <OrderBadge status={o.status} />
        </div>
        <ul className="booking-facts">
          <li><Icon name="calendar" />{fmt.dateTime(o.createdAt)}</li>
          <li><Icon name="plate" />{t('delivery.itemsN', { n })}</li>
          <li><Icon name="wallet" />{fmt.money(o.total)}</li>
          <li><Icon name="pin" />{o.address}</li>
        </ul>
        <div className="booking-bottom">
          <span className="code" title={t('delivery.code')}>{o.code}</span>
          <span className="booking-actions">
            <Link className="btn btn-ghost btn-sm" to={'/order/' + o.id}>{t('common.details')}</Link>
            {o.canCancel ? <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => cancelOrderFlow(o.id, onChange)}>{t('delivery.cancel')}</button> : null}
          </span>
        </div>
      </div>
    </article>
  );
}
