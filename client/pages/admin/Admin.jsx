// Administrator dashboard: /admin/<tab>[/<restaurant id>]
import { Link, useParams } from 'react-router-dom';
import { fmt, t, U } from '../../shared';
import { api } from '../../api';
import { site } from '../../site';
import { useSession } from '../../session';
import { confirmDialog, Empty, Icon, PageLoading, StatusBadge } from '../../ui';
import { useTitle } from '../../hooks';
import { LoadError } from '../../App';
import { Menu, Orders, Restaurants, Tables } from './Catalog';
import { act, bookingFilters, useAdminData, useFilters, userFilters } from './common';

const A = api.admin;
const TABS = ['overview', 'restaurants', 'tables', 'bookings', 'menu', 'orders', 'messages', 'users'];

export default function Admin() {
  useTitle(t('admin.title'));
  const params = useParams();
  const tab = TABS.includes(params.tab) ? params.tab : 'overview';
  const Section = SECTIONS[tab];
  return (
    <div className="container section">
      <div className="page-head"><h1>{t('admin.title')}</h1></div>
      <nav className="tabs admin-tabs" aria-label={t('admin.title')}>
        {TABS.map((x) => (
          <Link key={x} className={'tab' + (x === tab ? ' active' : '')} to={'/admin/' + x} aria-current={x === tab ? 'page' : undefined}>
            {t('admin.tabs.' + x)}
          </Link>
        ))}
      </nav>
      <div><Section id={params.id} /></div>
    </div>
  );
}

// ---------- overview ----------
function Overview() {
  const { data: s, error } = useAdminData(() => A.stats(), []);
  if (error) return <LoadError error={error} />;
  if (!s) return <PageLoading />;
  const Stat = ({ label, v, accent }) => (
    <div className={'card stat' + (accent ? ' stat-accent' : '')}><span className="muted small">{label}</span><strong>{fmt.number(v)}</strong></div>
  );
  return (
    <>
      <div className="stats">
        <Stat label={t('admin.stats.todayBookings')} v={s.todayBookings} accent />
        <Stat label={t('admin.stats.newOrders')} v={s.newOrders} accent={!!s.newOrders} />
        <Stat label={t('admin.stats.newMessages')} v={s.newMessages} accent={!!s.newMessages} />
        <div className="card stat"><span className="muted small">{t('admin.stats.depositsKept')}</span><strong>{fmt.money(s.depositsKept)}</strong></div>
        <Stat label={t('admin.stats.todayGuests')} v={s.todayGuests} />
        <Stat label={t('admin.stats.upcoming')} v={s.upcoming} />
        <Stat label={t('admin.stats.cancelled')} v={s.cancelled} />
        <Stat label={t('admin.stats.restaurants')} v={s.restaurants} />
        <Stat label={t('admin.stats.tables')} v={s.tables} />
        <Stat label={t('admin.stats.users')} v={s.users} />
      </div>
      <div className="section-head">
        <h2>{t('admin.nextBookings')}</h2>
        <Link className="btn btn-ghost btn-sm" to="/admin/bookings">{t('admin.allBookings')}</Link>
      </div>
      {s.next.length ? <BookingsTable list={s.next} /> : <Empty icon="📅" title={t('admin.noBookings')} />}
    </>
  );
}

// ---------- bookings ----------
// Deposit in one line, e.g. "5 000 ֏ · paid" or "3 500 ֏ refunded / 1 500 ֏ kept"
function depositShort(d) {
  if (d.status === 'partially_refunded') return t('deposit.partlyRefunded', { refunded: fmt.money(d.refunded), kept: fmt.money(d.kept) });
  return t('deposit.state.' + d.status, { v: fmt.money(d.amount) });
}

function BookingsTable({ list, onChange }) {
  const actions = !!onChange;
  const del = async (b) => {
    const ok = await confirmDialog({
      title: t('admin.bookings.deleteTitle'),
      text: t('admin.bookings.deleteText', { code: b.code, name: b.name }),
      confirm: t('common.delete'), danger: true,
    });
    if (ok) act(() => A.deleteBooking(b.id), onChange, t('common.deleted'));
  };
  return (
    <div className="table-wrap"><table className="data">
      <thead><tr>
        <th>{t('booking.code')}</th><th>{t('booking.place')}</th><th>{t('booking.date')}</th>
        <th>{t('booking.guests')}</th><th>{t('booking.table')}</th><th>{t('booking.contact')}</th><th>{t('deposit.label')}</th><th>{t('admin.bookings.status')}</th>
        {actions ? <><th /><th /></> : null}
      </tr></thead>
      <tbody>{list.map((b) => (
        <tr key={b.id}>
          <td><span className="code">{b.code}</span></td>
          <td>{b.restaurant ? b.restaurant.name : '—'}</td>
          <td className="nowrap">{fmt.date(b.date, { day: 'numeric', month: 'short' })}, {b.time}</td>
          <td>{b.guests}</td>
          <td>{b.table ? b.table.label : '—'}</td>
          <td>{b.name}<br /><a className="muted small" href={'tel:' + b.phone}>{U.formatPhone(b.phone)}</a>
            {b.note ? <div className="note small" title={b.note}>“{b.note}”</div> : null}</td>
          <td className="small">{b.deposit ? depositShort(b.deposit) : '—'}</td>
          <td><StatusBadge status={b.status} /></td>
          {actions ? (
            <>
              <td>
                <select className="input input-sm" value={b.status} aria-label={t('admin.bookings.status')}
                  onChange={(e) => act(() => A.setBookingStatus(b.id, e.target.value), onChange)}>
                  {(api.ADMIN_STATUSES.includes(b.status) ? [] : [b.status]).concat(api.ADMIN_STATUSES).map((s) => (
                    <option key={s} value={s} disabled={!api.ADMIN_STATUSES.includes(s)}>{t('status.' + s)}</option>
                  ))}
                </select>
              </td>
              <td>
                <button type="button" className="btn btn-danger-ghost btn-sm" title={t('common.delete')} onClick={() => del(b)}>
                  <Icon name="trash" /><span className="sr-only">{t('common.delete')}</span>
                </button>
              </td>
            </>
          ) : null}
        </tr>
      ))}</tbody>
    </table></div>
  );
}

function Bookings() {
  const rs = useAdminData(() => A.restaurants(), []);
  const [f, set, applied] = useFilters(bookingFilters);
  const list = useAdminData(() => A.bookings(applied), [applied]);
  if (rs.error) return <LoadError error={rs.error} />;
  return (
    <>
      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <select className="input" value={f.restaurantId} onChange={set('restaurantId')}>
          <option value="">{t('admin.bookings.allRestaurants')}</option>
          {(rs.data || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <input className="input" type="date" value={f.date} onChange={set('date')} aria-label={t('booking.date')} />
        <select className="input" value={f.status} onChange={set('status')}>
          <option value="">{t('admin.bookings.allStatuses')}</option>
          {api.STATUSES.map((s) => <option key={s} value={s}>{t('status.' + s)}</option>)}
        </select>
        <input className="input" type="search" value={f.q} onChange={set('q')} placeholder={t('admin.bookings.search')} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('date')(U.today())}>{t('booking.today')}</button>
      </form>
      {list.error ? <LoadError error={list.error} /> : !list.data ? <PageLoading /> : (
        <>
          <p className="muted small">{t('admin.bookings.count', { n: list.data.length })}</p>
          {list.data.length ? <BookingsTable list={list.data} onChange={list.reload} /> : <Empty icon="📅" title={t('admin.noBookings')} />}
        </>
      )}
    </>
  );
}

// ---------- users ----------
function Users() {
  const { user: me } = useSession();
  const [f, set, applied] = useFilters(userFilters);
  const list = useAdminData(() => A.users(applied), [applied]);
  const del = async (u) => {
    const ok = await confirmDialog({ title: t('admin.users.deleteTitle'), text: t('admin.users.deleteText', { name: u.name, email: u.email, n: u.bookings }), confirm: t('common.delete'), danger: true });
    if (ok) act(() => A.deleteUser(u.id), list.reload, t('common.deleted'));
  };
  return (
    <>
      <form className="filters" id="uFilters" role="search" onSubmit={(e) => e.preventDefault()}>
        <input className="input" type="search" value={f.q} onChange={set('q')} placeholder={t('admin.users.search')} aria-label={t('admin.users.search')} autoComplete="off" />
      </form>
      {list.error ? <LoadError error={list.error} /> : !list.data ? <PageLoading /> : (
        <>
          <p className="muted small">{t('admin.users.count', { n: list.data.length })}</p>
          {list.data.length ? (
            <div className="table-wrap"><table className="data">
              <thead><tr><th>{t('auth.name')}</th><th>{t('auth.email')}</th><th>{t('auth.phone')}</th><th>{t('admin.users.bookings')}</th><th>{t('admin.users.role')}</th><th /></tr></thead>
              <tbody>{list.data.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.name}</strong>
                    {u.id === me.id ? <> <span className="muted small">({t('admin.users.you')})</span></> : null}
                    {u.blocked ? <> <span className="badge badge-cancelled">{t('admin.users.blocked')}</span></> : null}
                    <div className="muted small">{fmt.dateTime(u.createdAt)}</div>
                  </td>
                  <td>{u.email}</td>
                  <td className="nowrap">{U.formatPhone(u.phone)}</td>
                  <td>{u.bookings}</td>
                  <td>{t(u.role === 'admin' ? 'admin.users.admin' : 'admin.users.user')}</td>
                  <td className="row-actions">{u.id === me.id ? null : (
                    <>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(() => A.setUserBlocked(u.id, !u.blocked), list.reload)}>
                        {t(u.blocked ? 'admin.users.unblock' : 'admin.users.block')}
                      </button>
                      <button type="button" className="btn btn-danger-ghost btn-sm" title={t('common.delete')} onClick={() => del(u)}>
                        <Icon name="trash" /><span className="sr-only">{t('common.delete')}</span>
                      </button>
                    </>
                  )}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty icon="🔍" title={t('admin.users.notFound')} />}
        </>
      )}
    </>
  );
}

// ---------- contact form messages ----------
function Messages() {
  const list = useAdminData(() => A.messages(), []);
  if (list.error) return <LoadError error={list.error} />;
  if (!list.data) return <PageLoading />;
  const replyHref = (m) => `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(t('admin.messages.replySubject'))}`;
  const del = async (m) => {
    const ok = await confirmDialog({ title: t('admin.messages.deleteTitle'), text: t('admin.messages.deleteText'), confirm: t('common.delete'), danger: true });
    if (ok) act(() => A.deleteMessage(m.id), list.reload, t('common.deleted'));
  };
  if (!list.data.length) return <Empty icon="✉" title={t('admin.messages.empty')} text={site.email} />;
  return (
    <div className="table-wrap"><table className="data messages-table">
      <thead><tr><th>{t('admin.messages.from')}</th><th>{t('admin.messages.message')}</th><th>{t('admin.messages.date')}</th><th>{t('admin.bookings.status')}</th><th /></tr></thead>
      <tbody>{list.data.map((m) => (
        <tr key={m.id} className={m.status === 'new' ? 'msg-new' : ''}>
          <td>
            <strong>{m.name}</strong>{m.userId ? <> <span className="muted small">({t('admin.messages.registered')})</span></> : null}
            <div className="small"><a href={'mailto:' + m.email}>{m.email}</a></div>
            {m.phone ? <div className="small"><a className="muted" href={'tel:' + m.phone}>{U.formatPhone(m.phone)}</a></div> : null}
          </td>
          <td className="msg-text">{m.message}</td>
          <td className="nowrap">{fmt.dateTime(m.createdAt)}</td>
          <td><span className={'badge ' + (m.status === 'new' ? 'badge-confirmed' : 'badge-completed')}>{t('admin.messages.' + m.status)}</span></td>
          <td className="row-actions">
            {/* Opening a reply marks the message read */}
            <a className="btn btn-primary btn-sm" href={replyHref(m)} onClick={() => { A.setMessageStatus(m.id, 'read').catch(() => {}); }}>{t('admin.messages.reply')}</a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(() => A.setMessageStatus(m.id, m.status === 'new' ? 'read' : 'new'), list.reload, '')}>
              {t(m.status === 'new' ? 'admin.messages.markRead' : 'admin.messages.markUnread')}
            </button>
            <button type="button" className="btn btn-danger-ghost btn-sm" aria-label={t('common.delete')} onClick={() => del(m)}><Icon name="trash" /></button>
          </td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}

const SECTIONS = { overview: Overview, restaurants: Restaurants, tables: Tables, bookings: Bookings, menu: Menu, orders: Orders, messages: Messages, users: Users };
