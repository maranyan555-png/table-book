// "My bookings": upcoming / history / delivery orders, and editing the profile.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fmt, t, U } from '../shared';
import { api } from '../api';
import { useSession } from '../session';
import { BusyButton, Empty, Field, Icon, Img, Modal, PageLoading, StatusBadge, toast, useBusy, useFormErrors } from '../ui';
import { useAsync, useLive, useTitle } from '../hooks';
import { LoadError } from '../App';
import { OrderCard } from './orders';
import { cancelFlow, endTime, paidDeposit } from './bookings';

const TABS = ['upcoming', 'history', 'orders'];

function BookingCard({ b, onChange }) {
  const r = b.restaurant || { name: '—', address: '' };
  return (
    <article className="card booking-card">
      <div className="booking-thumb"><Img src={r.image} name={r.name} /></div>
      <div className="booking-main">
        <div className="booking-top">
          <h3><Link to={'/booking/' + b.id}>{r.name}</Link></h3>
          <StatusBadge status={b.status === 'confirmed' && !b.upcoming ? 'past' : b.status} />
        </div>
        <ul className="booking-facts">
          <li><Icon name="calendar" />{fmt.date(b.date, { weekday: 'short', day: 'numeric', month: 'long' })}</li>
          <li><Icon name="clock" />{b.time}–{endTime(b)}</li>
          <li><Icon name="users" />{t('booking.guestsN', { n: b.guests })}</li>
          {b.table ? <li><Icon name="table" />{t('booking.tableN', { n: b.table.label })}</li> : null}
        </ul>
        <div className="booking-bottom">
          <span className="code" title={t('booking.code')}>{b.code}</span>
          <span className="booking-actions">
            <Link className="btn btn-ghost btn-sm" to={'/booking/' + b.id}>{t('common.details')}</Link>
            {b.awaitingPayment ? <Link className="btn btn-primary btn-sm" to={'/booking/' + b.id}>{t('deposit.payShort', { v: fmt.money(b.deposit.amount) })}</Link> : null}
            {b.canCancel ? (
              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => cancelFlow(b.id, onChange, b.cancelKeepNow, paidDeposit(b))}>{t('booking.cancel')}</button>
            ) : null}
          </span>
        </div>
      </div>
    </article>
  );
}

export default function Account() {
  useTitle(t('account.title'));
  const { user } = useSession();
  const [query, setQuery] = useSearchParams();
  const tab = TABS.includes(query.get('tab')) ? query.get('tab') : 'upcoming';
  const [editing, setEditing] = useState(false);
  const data = useAsync(() => Promise.all([api.myBookings(), api.myOrders()]), []);
  useLive(data.reload);

  if (data.error) return <LoadError error={data.error} />;
  const [all, orders] = data.data || [[], []];
  const active = (b) => (b.status === 'confirmed' || b.status === 'pending_payment') && b.upcoming;
  const upcoming = all.filter(active);
  const history = all.filter((b) => !active(b)).reverse();
  const counts = { upcoming: upcoming.length, history: history.length, orders: orders.length };
  const items = tab === 'upcoming' ? upcoming : history;

  return (
    <div className="container section">
      <div className="page-head">
        <div>
          <h1>{t('account.title')}</h1>
          <p className="muted">{t('account.hello', { name: user.name })}</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}><Icon name="edit" />{t('account.editProfile')}</button>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((x) => (
          <button key={x} type="button" className={'tab' + (x === tab ? ' active' : '')} role="tab" aria-selected={x === tab}
            onClick={() => setQuery(x === 'upcoming' ? {} : { tab: x }, { replace: true })}>
            {t('account.' + x, { n: counts[x] })}
          </button>
        ))}
      </div>
      <div className="booking-list">
        {!data.data ? <PageLoading />
          : tab === 'orders'
            ? (orders.length ? orders.map((o) => <OrderCard key={o.id} o={o} onChange={data.reload} />)
              : <Empty icon="🛵" title={t('delivery.noOrders')} text={t('delivery.noOrdersHint')} />)
            : items.length ? items.map((b) => <BookingCard key={b.id} b={b} onChange={data.reload} />)
              : (
                <Empty icon="📅" title={t(tab === 'upcoming' ? 'account.emptyUpcoming' : 'account.emptyHistory')}>
                  {tab === 'upcoming' ? <Link className="btn btn-primary" to="/">{t('account.findTable')}</Link> : null}
                </Empty>
              )}
      </div>
      {editing ? <ProfileForm user={user} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}

function ProfileForm({ user, onClose }) {
  const { refresh } = useSession();
  const { errors, show, clear } = useFormErrors();
  const [busy, run] = useBusy();
  const onSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    clear();
    try {
      await run(() => api.updateProfile(U.formData(form)));
      toast(t('common.saved'), 'success');
      onClose();
      refresh();
    } catch (err) { show(err, form); }
  };
  return (
    <Modal title={t('account.editProfile')} size="modal-sm" onClose={onClose}>
      <form noValidate onSubmit={onSubmit}>
        <Field name="firstName" errors={errors} label={t('auth.firstName')} htmlFor="pFirst" required>
          <input className="input" id="pFirst" name="firstName" defaultValue={user.firstName} autoComplete="given-name" maxLength={40} required />
        </Field>
        <Field name="lastName" errors={errors} label={t('auth.lastName')} htmlFor="pLast" required>
          <input className="input" id="pLast" name="lastName" defaultValue={user.lastName} autoComplete="family-name" maxLength={40} required />
        </Field>
        <Field name="phone" errors={errors} label={t('auth.phone')} htmlFor="pPhone">
          <input className="input" id="pPhone" name="phone" type="tel" defaultValue={U.formatPhone(user.phone)} required />
        </Field>
        <Field label={t('auth.email')}><div className="muted">{user.email}</div></Field>
        <div className="modal-actions"><BusyButton busy={busy}>{t('common.save')}</BusyButton></div>
      </form>
    </Modal>
  );
}
