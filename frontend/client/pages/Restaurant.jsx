// Restaurant page with the booking form (live table availability) and the delivery menu.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { fmt, t, U, venueRef } from '../shared';
import { api } from '../api';
import { useSession } from '../session';
import { BusyButton, Field, Icon, Img, Modal, PageLoading, toast, useBusy, useFormErrors } from '../ui';
import { useAsync, useLive, useTitle } from '../hooks';
import { LoadError } from '../App';
import MenuSection from './MenuSection';
import RestaurantMap from '../components/RestaurantMap';
import ForecastBadge, { DayWeather, useWeekForecast } from '../components/ForecastBadge';

const DAY_CHIPS = 7;

export default function Restaurant() {
  const { id } = useParams();
  const venue = useAsync(() => api.getRestaurant(id), [id]);
  useTitle(venue.data && venue.data.name);
  if (venue.error) return <LoadError error={venue.error} />;
  if (!venue.data) return <PageLoading />;
  return <RestaurantPage key={venue.data.id} r={venue.data} />;
}

function RestaurantPage({ r }) {
  const [query] = useSearchParams();
  return (
    <>
      <div className="venue-hero"><Img src={r.image} name={r.name} /></div>
      <div className="container venue-page">
        <div className="venue-main">
          <section className="venue-info">
            <Link to="/" className="back-link"><Icon name="arrowLeft" />{t('common.allRestaurants')}</Link>
            <div className="chips">{r.cuisine.map((c) => <span key={c} className="chip">{t('cuisine.' + c)}</span>)}</div>
            <h1>{r.name}</h1>
            <p className="lead">{r.description}</p>
            <ul className="facts">
              <li><Icon name="pin" /><div><strong>{t('venue.address')}</strong><span>{t('city.' + r.city)}, {r.address}</span></div></li>
              <li><Icon name="clock" /><div><strong>{t('venue.hours')}</strong><span>{r.open}–{r.close}</span></div></li>
              <li><Icon name="wallet" /><div><strong>{t('venue.avgCheck')}</strong><span>{fmt.money(r.avgCheck)}</span></div></li>
              <li><Icon name="phone" /><div><strong>{t('venue.phone')}</strong><a href={'tel:' + r.phone}>{U.formatPhone(r.phone)}</a></div></li>
              <li><Icon name="table" /><div><strong>{t('venue.tables')}</strong><span>{t('venue.tablesInfo', { n: r.tableCount, max: r.maxSeats })}</span></div></li>
              <li><Icon name="calendar" /><div><strong>{t('venue.duration')}</strong><span>{t('venue.durationInfo', { h: (r.durationMin / 60).toLocaleString() })}</span></div></li>
            </ul>
            <RestaurantMap restaurantId={r.id} title={r.name} address={`${t('city.' + r.city)}, ${r.address}`} />
            {r.deliveryOpen ? (
              <a className="btn btn-delivery delivery-link" href="#menu"
                onClick={(e) => { e.preventDefault(); const m = document.getElementById('menu'); if (m) m.scrollIntoView({ behavior: 'smooth' }); }}>
                <Icon name="scooter" />{t('delivery.orderHome')}
              </a>
            ) : null}
          </section>
          {r.deliveryOpen ? <MenuSection r={r} scrollTo={query.get('menu') !== null} /> : null}
        </div>
        <aside className="booking-panel card" aria-labelledby="bookTitle">
          <div className="booking-head">
            <h2 id="bookTitle">{t('booking.title')}</h2>
            <span className="live" title={t('booking.liveHint')}><span className="live-dot" />{t('booking.live')}</span>
          </div>
          {r.tableCount === 0 ? <p className="muted">{t('booking.noTables')}</p> : <BookingForm r={r} />}
        </aside>
      </div>
    </>
  );
}

// Cancellation rules shown under the booking details
function Policy({ r }) {
  const keep = Math.round((r.deposit || 0) * api.LATE_CANCEL_KEEP_PCT / 100);
  const rules = r.deposit
    ? [t('booking.remind.early', { h: api.LATE_CANCEL_HOURS }), t('booking.remind.late', { h: api.LATE_CANCEL_HOURS, pct: api.LATE_CANCEL_KEEP_PCT, v: fmt.money(keep) })]
    : [t('booking.remind.free')];
  return (
    <div className="summary-policy">
      <strong>{t('booking.remind.rulesTitle')}</strong>
      <ul>{rules.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function BookingForm({ r }) {
  const forecast = useWeekForecast(); // the next 7 days, shown on the day buttons
  const { user } = useSession();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const today = U.today();
  const maxDate = U.addDays(today, api.MAX_DAYS_AHEAD);
  const queryDate = query.get('date');
  const startDate = U.isDate(queryDate) && queryDate >= today && queryDate <= maxDate ? queryDate : today;

  const [st, setSt] = useState(() => ({
    date: startDate,
    guests: Math.min(Math.max(1, Number(query.get('guests')) || 2), Math.max(1, r.maxSeats)),
    time: null,
    tableId: null,
    slots: null,
    tables: [],
  }));
  const stRef = useRef(st);
  stRef.current = st;
  const seq = useRef(0);
  const formRef = useRef(null);
  const { errors, show } = useFormErrors();
  const [busy, run] = useBusy();
  const [confirming, setConfirming] = useState(null); // form data waiting for the reminder dialog

  // Free times for the date and guests; the tables for the chosen time. A time or table taken
  // meanwhile (another visitor) is dropped with a warning; the best-fitting free table is preselected.
  const load = useCallback(async () => {
    const my = ++seq.current;
    const s = stRef.current;
    const slots = await api.slots(r.id, s.date, s.guests);
    if (my !== seq.current) return;
    let { time, tableId } = s;
    const cur = slots.find((x) => x.time === time);
    if (time && (!cur || !cur.free)) {
      if (cur) toast(t('booking.slotGone', { time }), 'warn');
      time = null;
    }
    let tables = [];
    if (time) {
      tables = await api.tablesAt(r.id, s.date, time, s.guests);
      if (my !== seq.current) return;
      const sel = tables.find((x) => x.id === tableId);
      if (tableId && (!sel || sel.status !== 'free')) { toast(t('booking.tableGone'), 'warn'); tableId = null; }
      if (!tableId) {
        const best = tables.filter((x) => x.status === 'free').sort((a, b) => a.seats - b.seats)[0];
        if (best) tableId = best.id;
      }
    } else tableId = null;
    setSt((p) => ({ ...p, slots, time, tableId, tables }));
  }, [r.id]);
  const safeLoad = useCallback(() => load().catch((err) => show(err, formRef.current)), [load, show]);

  const change = (next) => {
    stRef.current = { ...stRef.current, ...next };
    setSt(stRef.current);
    safeLoad();
  };

  // First load: no date in the link and nothing free today (e.g. late evening) → the first day with free times
  useEffect(() => {
    let stale = false;
    (async () => {
      if (!queryDate) {
        for (let i = 0; i < DAY_CHIPS; i++) {
          const d = U.addDays(today, i);
          if ((await api.slots(r.id, d, stRef.current.guests)).some((s) => s.free)) {
            if (stale) return;
            stRef.current = { ...stRef.current, date: d };
            break;
          }
        }
      }
      if (!stale) { setSt(stRef.current); safeLoad(); }
    })().catch(() => { if (!stale) safeLoad(); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.id]);

  // Live updates: another visitor booked or cancelled → refresh availability; time moves on → drop past slots
  useLive(() => { if (stRef.current.slots) load().catch(() => {}); });
  useEffect(() => {
    const timer = setInterval(() => load().catch(() => {}), 60000);
    return () => clearInterval(timer);
  }, [load]);

  const tb = st.time ? st.tables.find((x) => x.id === st.tableId) : null;
  const endTime = st.time ? U.fromMin((U.toMin(st.time) + r.durationMin) % 1440) : '';
  const loginNext = '/login?next=' + encodeURIComponent(`/r/${venueRef(r)}?date=${st.date}&guests=${st.guests}`);

  const days = [];
  for (let i = 0; i < DAY_CHIPS; i++) {
    const d = U.addDays(today, i);
    days.push({ d, label: i === 0 ? t('booking.today') : i === 1 ? t('booking.tomorrow') : fmt.weekday(d) });
  }

  const onSubmit = (e) => {
    e.preventDefault();
    if (!user || !tb) return;
    setConfirming(readContact(e.currentTarget));
  };

  const book = async () => {
    const data = confirming;
    setConfirming(null);
    try {
      // The booking is saved only after the API re-checks the table inside a lock
      const b = await run(() => api.createBooking({
        restaurantId: r.id, tableId: st.tableId, date: st.date, time: st.time,
        guests: st.guests, name: data.name, phone: data.phone, note: data.note,
      }));
      navigate('/booking/' + b.id);
    } catch (err) {
      show(err, formRef.current);
      if (err.code === 'table_taken' || err.code === 'slot_unavailable') change({ tableId: null });
    }
  };

  return (
    <form ref={formRef} noValidate onSubmit={onSubmit}>
      <Field name="date" errors={errors} label={<><Icon name="calendar" />{t('booking.date')}</>}>
        <div className="day-chips">
          {days.map(({ d, label }) => (
            <button key={d} type="button" className={'day' + (d === st.date ? ' active' : '')} aria-pressed={d === st.date}
              onClick={() => change({ date: d, time: null, tableId: null })}>
              <span>{label}</span><strong>{fmt.date(d, { day: 'numeric' })}</strong><small>{fmt.date(d, { month: 'short' })}</small>
              <DayWeather day={forecast[d]} />
            </button>
          ))}
        </div>
        <input type="date" name="date" className="input input-sm" min={today} max={maxDate} value={st.date} aria-label={t('booking.otherDate')}
          onChange={(e) => {
            const v = e.target.value;
            if (U.isDate(v) && v >= today && v <= maxDate) change({ date: v, time: null, tableId: null });
          }} />
        <ForecastBadge date={st.date} />
      </Field>

      <Field name="guests" errors={errors} label={<><Icon name="users" />{t('booking.guests')}</>}>
        <div className="stepper">
          <button type="button" className="icon-btn" aria-label={t('booking.lessGuests')} disabled={st.guests <= 1}
            onClick={() => change({ guests: Math.max(1, st.guests - 1), tableId: null })}>−</button>
          <output aria-live="polite">{t('booking.guestsN', { n: st.guests })}</output>
          <button type="button" className="icon-btn" aria-label={t('booking.moreGuests')} disabled={st.guests >= r.maxSeats}
            onClick={() => change({ guests: Math.min(r.maxSeats, st.guests + 1), tableId: null })}>+</button>
        </div>
      </Field>

      <Field name="time" errors={errors} label={<><Icon name="clock" />{t('booking.time')}</>}>
        <div className="slots" role="radiogroup" aria-label={t('booking.time')}>
          {!st.slots ? null : !st.slots.length
            ? <p className="muted small">{st.date === today ? t('booking.noSlotsToday') : t('booking.noSlots')}</p>
            : st.slots.map((s) => (
              <button key={s.time} type="button" role="radio" className={'slot' + (s.time === st.time ? ' active' : '')}
                aria-checked={s.time === st.time} disabled={!s.free}
                title={s.free ? t('booking.freeTables', { n: s.free }) : t('booking.full')}
                onClick={() => change({ time: s.time, tableId: null })}>
                {s.time}<small>{s.free ? t('booking.freeShort', { n: s.free }) : t('booking.fullShort')}</small>
              </button>
            ))}
        </div>
      </Field>

      {st.time ? (
        <Field name="table" errors={errors} label={<><Icon name="table" />{t('booking.table')}</>}>
          <div className="tables" role="radiogroup" aria-label={t('booking.table')}>
            {st.tables.map((x) => (
              <button key={x.id} type="button" role="radio" className={`tbl tbl-${x.status}${x.id === st.tableId ? ' active' : ''}`}
                aria-checked={x.id === st.tableId} disabled={x.status !== 'free'} title={t('booking.tableStatus.' + x.status)}
                onClick={() => setSt((p) => ({ ...p, tableId: x.id }))}>
                <span className={'tbl-shape tbl-s' + Math.min(x.seats, 12)} aria-hidden="true">
                  {Array.from({ length: Math.min(x.seats, 12) }, (_, i) => <i key={i} />)}
                </span>
                <strong>{t('booking.tableN', { n: x.label })}</strong>
                <small>{t('booking.seats', { n: x.seats })} · {t('zone.' + x.zone)}</small>
                <em>{t('booking.tableStatus.' + x.status)}</em>
              </button>
            ))}
          </div>
          <div className="legend">
            <span className="lg lg-free" />{t('booking.legendFree')}
            <span className="lg lg-busy" />{t('booking.legendBusy')}
            <span className="lg lg-small" />{t('booking.legendSmall')}
          </div>
        </Field>
      ) : null}

      {st.time && user ? (
        <div>
          <Field name="name" errors={errors} label={t('booking.name')} htmlFor="bName">
            <input className="input" id="bName" name="name" defaultValue={user.name} autoComplete="name" required />
          </Field>
          <Field name="phone" errors={errors} label={t('booking.phone')} htmlFor="bPhone">
            <input className="input" id="bPhone" name="phone" type="tel" defaultValue={U.formatPhone(user.phone)} autoComplete="tel" placeholder="+374 XX XXX XXX" required />
          </Field>
          <Field name="note" errors={errors} label={<>{t('booking.note')} <span className="muted">{t('common.optional')}</span></>} htmlFor="bNote">
            <textarea className="input" id="bNote" name="note" rows={2} maxLength={300} placeholder={t('booking.notePlaceholder')} />
          </Field>
        </div>
      ) : null}

      {/* Always visible: the button stays disabled (with a hint above it) until a time and table are chosen */}
      <div className="summary">
        {!tb ? <p className="muted small">{t(st.time ? 'booking.pickTable' : 'booking.pickTime')}</p> : (
          <dl>
            <div><dt>{t('booking.date')}</dt><dd>{fmt.date(st.date, { weekday: 'long', day: 'numeric', month: 'long' })}</dd></div>
            <div><dt>{t('booking.time')}</dt><dd>{st.time}–{endTime}</dd></div>
            <div><dt>{t('booking.guests')}</dt><dd>{t('booking.guestsN', { n: st.guests })}</dd></div>
            <div><dt>{t('booking.table')}</dt><dd>{t('booking.tableN', { n: tb.label })}, {t('zone.' + tb.zone)}</dd></div>
            {r.deposit ? <div><dt>{t('deposit.label')}</dt><dd>{fmt.money(r.deposit)}</dd></div> : null}
          </dl>
        )}
        <Policy r={r} />
      </div>

      {user ? (
        <BusyButton className="btn btn-primary btn-block btn-lg" busy={busy} busyLabel={t('booking.checking')} disabled={!tb}>
          {r.deposit ? t('deposit.bookAndPay', { v: fmt.money(r.deposit) }) : t('booking.submit')}
        </BusyButton>
      ) : (
        <>
          <Link className="btn btn-primary btn-block btn-lg" to={loginNext}>{t('booking.loginToBook')}</Link>
          <p className="muted center small">{t('booking.loginHint')}</p>
        </>
      )}

      {confirming ? <BookingReminder r={r} st={st} tb={tb} onCancel={() => setConfirming(null)} onConfirm={book} /> : null}
    </form>
  );
}

// Read the contact fields of the booking form
function readContact(form) {
  return { name: form.elements.name ? form.elements.name.value : '', phone: form.elements.phone ? form.elements.phone.value : '', note: form.elements.note ? form.elements.note.value : '' };
}

// Before the booking is made: summary + the cancellation rules, confirmed by the customer
function BookingReminder({ r, st, tb, onCancel, onConfirm }) {
  const keep = Math.round((r.deposit || 0) * api.LATE_CANCEL_KEEP_PCT / 100);
  const startsAt = new Date(st.date + 'T' + st.time).getTime();
  const lateFromStart = r.deposit && startsAt - Date.now() < api.LATE_CANCEL_HOURS * 3600000;
  const rules = r.deposit
    ? [
      t('booking.remind.deposit', { v: fmt.money(r.deposit), m: api.HOLD_MINUTES }),
      t('booking.remind.early', { h: api.LATE_CANCEL_HOURS }),
      t('booking.remind.late', { h: api.LATE_CANCEL_HOURS, pct: api.LATE_CANCEL_KEEP_PCT, v: fmt.money(keep) }),
      t('booking.remind.venue'),
    ]
    : [t('booking.remind.free')];
  return (
    <Modal title={t('booking.remind.title')} size="modal-sm" onClose={onCancel}>
      <div className="summary"><dl>
        <div><dt>{t('booking.place')}</dt><dd>{r.name}</dd></div>
        <div><dt>{t('booking.date')}</dt><dd>{fmt.date(st.date, { weekday: 'short', day: 'numeric', month: 'long' })}, {st.time}</dd></div>
        <div><dt>{t('booking.guests')}</dt><dd>{t('booking.guestsN', { n: st.guests })}{tb ? ' · ' + t('booking.tableN', { n: tb.label }) : ''}</dd></div>
      </dl></div>
      <div className="remind">
        <strong>{t('booking.remind.rulesTitle')}</strong>
        <ul>{rules.map((x) => <li key={x}>{x}</li>)}</ul>
        {lateFromStart ? <p className="deposit-warn">{t('booking.remind.alreadyLate', { h: api.LATE_CANCEL_HOURS, v: fmt.money(keep) })}</p> : null}
      </div>
      <div className="modal-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('common.back')}</button>
        <button type="button" className="btn btn-primary" onClick={onConfirm}>{r.deposit ? t('booking.remind.confirmPay') : t('booking.remind.confirm')}</button>
      </div>
    </Modal>
  );
}
