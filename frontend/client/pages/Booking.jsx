// Booking details / confirmation page, with the deposit payment and its countdown.
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { fmt, t, U, venueRef } from '../shared';
import { api } from '../api';
import { BusyButton, errorText, Icon, icons, PageLoading, StatusBadge, toast, useBusy } from '../ui';
import { useAsync, useLive, useTitle } from '../hooks';
import { LoadError } from '../App';
import { cancelFlow, depositText, endTime, paidDeposit } from './bookings';

// mm:ss left of the table hold; calls onEnd when it runs out
function Countdown({ seconds, onEnd }) {
  const [ends] = useState(() => Date.now() + seconds * 1000);
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const tick = () => {
      const l = Math.max(0, Math.round((ends - Date.now()) / 1000));
      setLeft(l);
      if (!l) { clearInterval(timer); onEnd(); }
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ends]);
  return <strong id="holdLeft">{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</strong>;
}

export default function Booking() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const booking = useAsync(() => api.getBooking(id), [id]);
  useLive(booking.reload);
  const [busy, run] = useBusy();
  const b = booking.data;

  const confirmed = b && b.status === 'confirmed';
  const waiting = b && b.awaitingPayment;
  const fresh = b && (query.get('new') !== null || Date.now() - new Date(b.createdAt).getTime() < 60000);
  const title = !b ? '' : waiting ? t('deposit.payTitle') : confirmed && fresh && b.upcoming ? t('booking.confirmedTitle') : t('booking.detailsTitle');
  useTitle(title);
  if (booking.error) return <LoadError error={booking.error} />;
  if (!b) return <PageLoading />;
  const r = b.restaurant || { name: '—', address: '', city: '' };

  const pay = async () => {
    try {
      await run(() => api.payDeposit(b.id));
      toast(t('deposit.paid'), 'success', 5000);
    } catch (err) { toast(errorText(err), 'error'); }
    booking.reload();
  };

  return (
    <div className="container section narrow">
      <Link to="/me" className="back-link"><Icon name="arrowLeft" />{t('nav.myBookings')}</Link>
      <div className="card confirm-card">
        <div className={'confirm-head status-' + b.status}>
          {confirmed ? <div className="confirm-icon" dangerouslySetInnerHTML={{ __html: icons.check }} /> : null}
          <h1>{title}</h1>
          <div><StatusBadge status={confirmed && !b.upcoming ? 'past' : b.status} /></div>
          {confirmed && fresh && b.upcoming ? <p className="muted">{t('booking.confirmedText')}</p> : null}
          {b.status === 'expired' ? <p className="muted">{t('deposit.expiredText')} <Link to={'/r/' + venueRef(r)}>{t('deposit.bookAgain')}</Link></p> : null}
        </div>
        {waiting ? (
          <div className="pay-box">
            <div className="pay-amount"><span className="muted small">{t('deposit.label')}</span><strong>{fmt.money(b.deposit.amount)}</strong></div>
            <p>{t('deposit.holdText')} <Countdown key={b.id + b.holdSecondsLeft} seconds={b.holdSecondsLeft} onEnd={booking.reload} /></p>
            <p className="muted small">{t('deposit.policy', { h: api.LATE_CANCEL_HOURS, pct: api.LATE_CANCEL_KEEP_PCT })}</p>
            <div className="notice code-test"><strong>{t('deposit.testTitle')}</strong> {t('deposit.testText')}</div>
            <BusyButton type="button" className="btn btn-primary btn-block btn-lg" busy={busy} onClick={pay}>{t('deposit.pay', { v: fmt.money(b.deposit.amount) })}</BusyButton>
          </div>
        ) : null}
        <div className="confirm-code">
          <span className="muted small">{t('booking.code')}</span>
          <strong>{b.code}</strong>
        </div>
        <dl className="confirm-grid">
          <div><dt>{t('booking.place')}</dt><dd><Link to={'/r/' + venueRef(r)}>{r.name}</Link><br /><span className="muted">{r.city ? t('city.' + r.city) + ', ' : ''}{r.address}</span></dd></div>
          <div><dt>{t('booking.date')}</dt><dd>{fmt.date(b.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</dd></div>
          <div><dt>{t('booking.time')}</dt><dd>{b.time}–{endTime(b)}</dd></div>
          <div><dt>{t('booking.guests')}</dt><dd>{t('booking.guestsN', { n: b.guests })}</dd></div>
          <div><dt>{t('booking.table')}</dt><dd>{b.table ? t('booking.tableN', { n: b.table.label }) + ', ' + t('zone.' + b.table.zone) + ' · ' + t('booking.seats', { n: b.table.seats }) : '—'}</dd></div>
          <div><dt>{t('booking.contact')}</dt><dd>{b.name}<br /><span className="muted">{U.formatPhone(b.phone)}</span></dd></div>
          {b.note ? <div className="span2"><dt>{t('booking.note')}</dt><dd>{b.note}</dd></div> : null}
          {b.deposit ? <div className="span2"><dt>{t('deposit.label')}</dt><dd>{depositText(b.deposit)}</dd></div> : null}
          {b.canCancel && b.cancelKeepNow ? (
            <div className="span2"><dt>{t('booking.cancel')}</dt><dd className="deposit-warn">{t('deposit.lateWarning', { h: api.LATE_CANCEL_HOURS, kept: fmt.money(b.cancelKeepNow) })}</dd></div>
          ) : null}
          {b.status === 'cancelled' && b.cancelledAt ? (
            <div className="span2"><dt>{t('booking.cancelledAt')}</dt><dd>{fmt.dateTime(b.cancelledAt)}{b.cancelledBy === 'admin' ? ' · ' + t('booking.byVenue') : ''}</dd></div>
          ) : null}
        </dl>
        <div className="confirm-actions">
          {r.phone ? <a className="btn btn-ghost" href={'tel:' + r.phone}><Icon name="phone" />{t('booking.callVenue')}</a> : null}
          {b.canCancel ? (
            <button type="button" className="btn btn-danger-ghost" onClick={() => cancelFlow(b.id, booking.reload, b.cancelKeepNow, paidDeposit(b))}>{t('booking.cancel')}</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
