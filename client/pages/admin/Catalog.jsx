// Admin sections for the catalogue: restaurants, tables, delivery menu and delivery orders.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fmt, t, U } from '../../shared';
import { api } from '../../api';
import { BusyButton, confirmDialog, Empty, Field, Icon, Img, Modal, PageLoading, toast, useBusy, useFormErrors } from '../../ui';
import { LoadError } from '../../App';
import { act, orderFilters, useAdminData, useFilters } from './common';

const A = api.admin;

// Save a form from a modal: on success close it, toast and reload the section
function useModalSave(onClose, done) {
  const { errors, show, clear } = useFormErrors();
  const [busy, run] = useBusy();
  const save = async (form, fn) => {
    clear();
    try {
      await run(fn);
      onClose();
      toast(t('common.saved'), 'success');
      done();
    } catch (err) { show(err, form); }
  };
  return { errors, busy, save };
}

async function confirmDelete(title, text, fn, done) {
  const ok = await confirmDialog({ title, text, confirm: t('common.delete'), danger: true });
  if (ok) act(fn, done, t('common.deleted'));
}

// Restaurant picker for the tables / menu sections: /admin/<tab>/<restaurant id>
function RestaurantSelect({ rs, rid, tab }) {
  const navigate = useNavigate();
  return (
    <label className="inline-select">
      <span className="sr-only">{t('admin.f.restaurant')}</span>
      <select className="input" value={rid} onChange={(e) => navigate('/admin/' + tab + '/' + e.target.value)}>
        {rs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
    </label>
  );
}

// ---------- restaurants ----------
export function Restaurants() {
  const list = useAdminData(() => A.restaurants(), []);
  const [editing, setEditing] = useState(null); // null, 'new' or the restaurant
  if (list.error) return <LoadError error={list.error} />;
  if (!list.data) return <PageLoading />;
  const edit = async (id) => {
    try { setEditing(await A.getRestaurant(id)); } catch (err) { act(() => Promise.reject(err)); }
  };
  return (
    <>
      <div className="section-head">
        <h2>{t('admin.restaurants.title', { n: list.data.length })}</h2>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" />{t('admin.restaurants.add')}</button>
      </div>
      <div className="admin-list">
        {list.data.length ? list.data.map((r) => (
          <div key={r.id} className="card admin-row">
            <div className="admin-thumb"><Img src={r.image} name={r.name} /></div>
            <div className="admin-row-main">
              <strong>{r.name}</strong>{' '}
              {r.active ? null : <span className="badge badge-cancelled">{t('admin.hidden')}</span>}
              {r.delivery ? <span className="badge badge-confirmed">{t('admin.menu.deliveryOn')}</span> : null}
              <div className="muted small">{t('city.' + r.city)} · {r.cuisine.map((c) => t('cuisine.' + c)).join(', ')} · {r.open}–{r.close}</div>
              <div className="muted small">
                {t('venue.tablesInfo', { n: r.tableCount, max: r.maxSeats })} · {fmt.money(r.avgCheck)}
                {r.deposit ? ' · ' + t('deposit.short', { v: fmt.money(r.deposit) }) : ''}
              </div>
            </div>
            <div className="row-actions">
              <Link className="btn btn-ghost btn-sm" to={'/admin/tables/' + r.id}><Icon name="table" />{t('admin.tabs.tables')}</Link>
              <Link className="btn btn-ghost btn-sm" to={'/admin/menu/' + r.id}><Icon name="plate" />{t('admin.tabs.menu')}</Link>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => edit(r.id)}><Icon name="edit" />{t('common.edit')}</button>
              <button type="button" className="btn btn-danger-ghost btn-sm" aria-label={t('common.delete')}
                onClick={() => confirmDelete(t('admin.restaurants.deleteTitle'), t('admin.restaurants.deleteText'), () => A.deleteRestaurant(r.id), list.reload)}>
                <Icon name="trash" />
              </button>
            </div>
          </div>
        )) : <Empty icon="🍽" title={t('admin.restaurants.empty')} />}
      </div>
      {editing ? <RestaurantForm r={editing === 'new' ? null : editing} onClose={() => setEditing(null)} done={list.reload} /> : null}
    </>
  );
}

const NEW_RESTAURANT = { name: '', city: 'yerevan', cuisine: [], address: '', description: '', image: '', avgCheck: 8000, phone: '', open: '10:00', close: '23:00', slotMinutes: 30, durationMin: 120, active: true, delivery: true, deposit: 0 };

function RestaurantForm({ r, onClose, done }) {
  const v = r || NEW_RESTAURANT;
  const { errors, busy, save } = useModalSave(onClose, done);
  const isData = (s) => !!s && s.startsWith('data:');
  const [uploaded, setUploaded] = useState(isData(v.image) ? v.image : ''); // a photo chosen from the computer
  const [url, setUrl] = useState(isData(v.image) ? '' : v.image || '');
  const [name, setName] = useState(v.name);
  const [cuisine, setCuisine] = useState(v.cuisine);

  const onFile = async (e) => {
    try {
      setUploaded(await U.imageFileToDataUrl(e.target.files[0]));
      setUrl('');
    } catch { toast(t('validation.image_invalid'), 'error'); }
  };
  const onSubmit = (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const d = { ...U.formData(form), cuisine, image: uploaded || url.trim() };
    if (r) d.id = r.id;
    save(form, () => A.saveRestaurant(d));
  };
  const minutes = (list, cur) => list.map((m) => <option key={m} value={m}>{t('admin.f.minutes', { n: m })}</option>);

  return (
    <Modal title={r ? t('admin.restaurants.edit') : t('admin.restaurants.add')} size="modal-lg" onClose={onClose}>
      <form className="form-grid" noValidate onSubmit={onSubmit}>
        <Field name="name" errors={errors} className="span2" label={t('admin.f.name')} htmlFor="fName">
          <input className="input" id="fName" name="name" value={name} onChange={(e) => setName(e.target.value)} required />
        </Field>
        <Field name="city" errors={errors} label={t('home.city')} htmlFor="fCity">
          <select className="input" id="fCity" name="city" defaultValue={v.city}>
            {api.CITIES.map((c) => <option key={c} value={c}>{t('city.' + c)}</option>)}
          </select>
        </Field>
        <Field name="address" errors={errors} label={t('venue.address')} htmlFor="fAddr">
          <input className="input" id="fAddr" name="address" defaultValue={v.address} required />
        </Field>
        <Field name="cuisine" errors={errors} className="span2" label={t('home.cuisine')}>
          <div className="check-pills">
            {api.CUISINES.map((c) => (
              <label key={c} className="check-pill">
                <input type="checkbox" value={c} checked={cuisine.includes(c)}
                  onChange={(e) => setCuisine((p) => (e.target.checked ? [...p, c] : p.filter((x) => x !== c)))} />
                <span>{t('cuisine.' + c)}</span>
              </label>
            ))}
          </div>
        </Field>
        <Field name="description" errors={errors} className="span2" label={t('admin.f.description')} htmlFor="fDesc">
          <textarea className="input" id="fDesc" name="description" rows={3} defaultValue={v.description} />
        </Field>
        <Field name="image" errors={errors} className="span2" label={t('admin.f.image')} htmlFor="fImg">
          <div className="image-input">
            <div className="admin-thumb"><Img key={uploaded || url} src={uploaded || url.trim()} name={name || '?'} /></div>
            <div className="image-input-fields">
              <input className="input" id="fImg" value={url} placeholder="https://…" onChange={(e) => { setUploaded(''); setUrl(e.target.value); }} />
              <label className="btn btn-ghost btn-sm file-btn">{t('admin.f.upload')}<input type="file" accept="image/*" hidden onChange={onFile} /></label>
              <small className="hint">{t('admin.f.imageHint')}</small>
            </div>
          </div>
        </Field>
        <Field name="phone" errors={errors} label={t('venue.phone')} htmlFor="fPhone">
          <input className="input" id="fPhone" name="phone" type="tel" defaultValue={v.phone ? U.formatPhone(v.phone) : ''} placeholder="+374 XX XXX XXX" />
        </Field>
        <Field name="avgCheck" errors={errors} label={t('admin.f.avgCheck')} htmlFor="fAvg">
          <input className="input" id="fAvg" name="avgCheck" type="number" min="0" step="500" defaultValue={v.avgCheck} />
        </Field>
        <Field name="deposit" errors={errors} className="span2" label={t('admin.f.deposit')} htmlFor="fDeposit"
          hint={t('admin.f.depositHint', { m: api.HOLD_MINUTES, h: api.LATE_CANCEL_HOURS, pct: api.LATE_CANCEL_KEEP_PCT })}>
          <input className="input" id="fDeposit" name="deposit" type="number" min="0" step="500" defaultValue={v.deposit || 0} />
        </Field>
        <Field name="open" errors={errors} label={t('admin.f.open')} htmlFor="fOpen">
          <input className="input" id="fOpen" name="open" type="time" defaultValue={v.open} />
        </Field>
        <Field name="close" errors={errors} label={t('admin.f.close')} htmlFor="fClose">
          <input className="input" id="fClose" name="close" type="time" defaultValue={v.close} />
        </Field>
        <Field name="slotMinutes" errors={errors} label={t('admin.f.slot')} htmlFor="fSlot">
          <select className="input" id="fSlot" name="slotMinutes" defaultValue={v.slotMinutes}>{minutes([15, 30, 60])}</select>
        </Field>
        <Field name="durationMin" errors={errors} label={t('admin.f.duration')} htmlFor="fDur">
          <select className="input" id="fDur" name="durationMin" defaultValue={v.durationMin}>{minutes([60, 90, 120, 150, 180, 240])}</select>
        </Field>
        <label className="switch span2"><input type="checkbox" name="active" defaultChecked={v.active} /><span>{t('admin.f.active')}</span></label>
        <label className="switch span2"><input type="checkbox" name="delivery" defaultChecked={v.delivery} /><span>{t('admin.f.delivery')}</span></label>
        <div className="modal-actions span2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t('common.cancel')}</button>
          <BusyButton busy={busy}>{t('common.save')}</BusyButton>
        </div>
      </form>
    </Modal>
  );
}

// ---------- tables ----------
export function Tables({ id }) {
  const data = useAdminData(async () => {
    const rs = await A.restaurants();
    if (!rs.length) return { rs };
    const rid = rs.some((r) => r.id === id) ? id : rs[0].id;
    return { rs, rid, list: await A.tables(rid) };
  }, [id]);
  const [editing, setEditing] = useState(null);
  if (data.error) return <LoadError error={data.error} />;
  if (!data.data) return <PageLoading />;
  const { rs, rid, list } = data.data;
  if (!rs.length) return <Empty icon="🍽" title={t('admin.restaurants.empty')} />;
  return (
    <>
      <div className="section-head wrap">
        <RestaurantSelect rs={rs} rid={rid} tab="tables" />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" />{t('admin.tables.add')}</button>
      </div>
      {list.length ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>{t('admin.tables.label')}</th><th>{t('admin.tables.seats')}</th><th>{t('admin.tables.zone')}</th><th>{t('admin.tables.state')}</th><th>{t('admin.tables.future')}</th><th /></tr></thead>
          <tbody>{list.map((x) => (
            <tr key={x.id}>
              <td><strong>{x.label}</strong></td>
              <td>{x.seats}</td>
              <td>{t('zone.' + x.zone)}</td>
              <td>{x.active ? <span className="badge badge-confirmed">{t('admin.tables.active')}</span> : <span className="badge badge-cancelled">{t('admin.tables.inactive')}</span>}</td>
              <td>{x.futureBookings}</td>
              <td className="row-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(x)}><Icon name="edit" /><span className="sr-only">{t('common.edit')}</span></button>
                <button type="button" className="btn btn-danger-ghost btn-sm"
                  onClick={() => confirmDelete(t('admin.tables.deleteTitle'), t('admin.tables.deleteText'), () => A.deleteTable(x.id), data.reload)}>
                  <Icon name="trash" /><span className="sr-only">{t('common.delete')}</span>
                </button>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <Empty icon="🪑" title={t('admin.tables.empty')} />}
      {editing ? <TableForm tb={editing === 'new' ? null : editing} restaurantId={rid} onClose={() => setEditing(null)} done={data.reload} /> : null}
    </>
  );
}

function TableForm({ tb, restaurantId, onClose, done }) {
  const v = tb || { label: '', seats: 4, zone: 'hall', active: true };
  const { errors, busy, save } = useModalSave(onClose, done);
  const onSubmit = (e) => {
    e.preventDefault();
    const d = { ...U.formData(e.currentTarget), restaurantId };
    if (tb) d.id = tb.id;
    save(e.currentTarget, () => A.saveTable(d));
  };
  return (
    <Modal title={tb ? t('admin.tables.edit') : t('admin.tables.add')} size="modal-sm" onClose={onClose}>
      <form noValidate onSubmit={onSubmit}>
        <Field name="label" errors={errors} label={t('admin.tables.label')} htmlFor="tLabel">
          <input className="input" id="tLabel" name="label" defaultValue={v.label} maxLength={20} required />
        </Field>
        <Field name="seats" errors={errors} label={t('admin.tables.seats')} htmlFor="tSeats">
          <input className="input" id="tSeats" name="seats" type="number" min="1" max="30" defaultValue={v.seats} />
        </Field>
        <Field name="zone" errors={errors} label={t('admin.tables.zone')} htmlFor="tZone">
          <select className="input" id="tZone" name="zone" defaultValue={v.zone}>
            {api.ZONES.map((z) => <option key={z} value={z}>{t('zone.' + z)}</option>)}
          </select>
        </Field>
        <label className="switch"><input type="checkbox" name="active" defaultChecked={v.active} /><span>{t('admin.tables.activeLabel')}</span></label>
        <div className="modal-actions"><BusyButton busy={busy}>{t('common.save')}</BusyButton></div>
      </form>
    </Modal>
  );
}

// ---------- delivery: menu ----------
export function Menu({ id }) {
  const data = useAdminData(async () => {
    const rs = await A.restaurants();
    if (!rs.length) return { rs };
    const rid = rs.some((r) => r.id === id) ? id : rs[0].id;
    return { rs, rid, list: await A.menu(rid) };
  }, [id]);
  const [editing, setEditing] = useState(null);
  if (data.error) return <LoadError error={data.error} />;
  if (!data.data) return <PageLoading />;
  const { rs, rid, list } = data.data;
  if (!rs.length) return <Empty icon="🍽" title={t('admin.restaurants.empty')} />;
  const r = rs.find((x) => x.id === rid);
  return (
    <>
      <div className="section-head wrap">
        <RestaurantSelect rs={rs} rid={rid} tab="menu" />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" />{t('admin.menu.add')}</button>
      </div>
      {r.delivery ? null : <div className="notice">{t('admin.menu.deliveryOff')}</div>}
      {list.length ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>{t('admin.f.name')}</th><th>{t('admin.menu.category')}</th><th>{t('admin.menu.price')}</th><th>{t('admin.tables.state')}</th><th /></tr></thead>
          <tbody>{list.map((m) => (
            <tr key={m.id}>
              <td><strong>{m.name}</strong>{m.description ? <div className="muted small">{m.description}</div> : null}</td>
              <td>{m.category || '—'}</td>
              <td className="nowrap">{fmt.money(m.price)}</td>
              <td>{m.available ? <span className="badge badge-confirmed">{t('admin.menu.available')}</span> : <span className="badge badge-cancelled">{t('admin.menu.unavailable')}</span>}</td>
              <td className="row-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(m)}><Icon name="edit" /><span className="sr-only">{t('common.edit')}</span></button>
                <button type="button" className="btn btn-danger-ghost btn-sm"
                  onClick={() => confirmDelete(t('admin.menu.deleteTitle'), t('admin.menu.deleteText'), () => A.deleteMenuItem(m.id), data.reload)}>
                  <Icon name="trash" /><span className="sr-only">{t('common.delete')}</span>
                </button>
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <Empty icon="🥗" title={t('admin.menu.empty')} />}
      {editing ? <MenuForm m={editing === 'new' ? null : editing} restaurantId={rid} list={list} onClose={() => setEditing(null)} done={data.reload} /> : null}
    </>
  );
}

function MenuForm({ m, restaurantId, list, onClose, done }) {
  const v = m || { name: '', category: '', description: '', price: '', available: true };
  const cats = [...new Set(list.map((x) => x.category).filter(Boolean))];
  const { errors, busy, save } = useModalSave(onClose, done);
  const onSubmit = (e) => {
    e.preventDefault();
    const d = { ...U.formData(e.currentTarget), restaurantId };
    if (m) d.id = m.id;
    save(e.currentTarget, () => A.saveMenuItem(d));
  };
  const optional = <span className="muted">{t('common.optional')}</span>;
  return (
    <Modal title={m ? t('admin.menu.edit') : t('admin.menu.add')} size="modal-sm" onClose={onClose}>
      <form noValidate onSubmit={onSubmit}>
        <Field name="name" errors={errors} label={t('admin.f.name')} htmlFor="mName">
          <input className="input" id="mName" name="name" defaultValue={v.name} maxLength={80} required />
        </Field>
        <Field name="category" errors={errors} label={<>{t('admin.menu.category')} {optional}</>} htmlFor="mCat">
          <input className="input" id="mCat" name="category" defaultValue={v.category} maxLength={40} list="mCats" placeholder={t('admin.menu.categoryPlaceholder')} />
          <datalist id="mCats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field name="description" errors={errors} label={<>{t('admin.f.description')} {optional}</>} htmlFor="mDesc">
          <textarea className="input" id="mDesc" name="description" rows={2} maxLength={300} defaultValue={v.description} />
        </Field>
        <Field name="price" errors={errors} label={t('admin.menu.price')} htmlFor="mPrice">
          <input className="input" id="mPrice" name="price" type="number" min="1" step="100" defaultValue={v.price} required />
        </Field>
        <label className="switch"><input type="checkbox" name="available" defaultChecked={v.available} /><span>{t('admin.menu.availableLabel')}</span></label>
        <div className="modal-actions"><BusyButton busy={busy}>{t('common.save')}</BusyButton></div>
      </form>
    </Modal>
  );
}

// ---------- delivery: orders ----------
export function Orders() {
  const rs = useAdminData(() => A.restaurants(), []);
  const [f, set, applied] = useFilters(orderFilters);
  const list = useAdminData(() => A.orders(applied), [applied]);
  if (rs.error) return <LoadError error={rs.error} />;
  return (
    <>
      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <select className="input" value={f.restaurantId} onChange={set('restaurantId')}>
          <option value="">{t('admin.bookings.allRestaurants')}</option>
          {(rs.data || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select className="input" value={f.status} onChange={set('status')}>
          <option value="">{t('admin.bookings.allStatuses')}</option>
          {api.ORDER_STATUSES.map((s) => <option key={s} value={s}>{t('orderStatus.' + s)}</option>)}
        </select>
        <input className="input" type="search" value={f.q} onChange={set('q')} placeholder={t('admin.orders.search')} />
      </form>
      {list.error ? <LoadError error={list.error} /> : !list.data ? <PageLoading /> : (
        <>
          <p className="muted small">{t('admin.orders.count', { n: list.data.length })}</p>
          {list.data.length ? (
            <div className="table-wrap"><table className="data">
              <thead><tr>
                <th>{t('delivery.code')}</th><th>{t('booking.place')}</th><th>{t('delivery.placedAt')}</th>
                <th>{t('admin.orders.items')}</th><th>{t('delivery.total')}</th><th>{t('admin.orders.customer')}</th><th>{t('admin.bookings.status')}</th>
              </tr></thead>
              <tbody>{list.data.map((o) => (
                <tr key={o.id}>
                  <td><Link className="code" to={'/order/' + o.id}>{o.code}</Link></td>
                  <td>{o.restaurant.name}</td>
                  <td className="nowrap">{fmt.dateTime(o.createdAt)}</td>
                  <td className="small">{o.items.map((x, i) => <div key={i}>{x.qty} × {x.name}</div>)}</td>
                  <td className="nowrap"><strong>{fmt.money(o.total)}</strong><div className="muted small">{t('delivery.pay.' + o.payment)}</div></td>
                  <td>
                    {o.name}<br /><a className="muted small" href={'tel:' + o.phone}>{U.formatPhone(o.phone)}</a>
                    <div className="small">{o.address}</div>
                    {o.note ? <div className="note small" title={o.note}>“{o.note}”</div> : null}
                  </td>
                  <td>
                    <select className="input input-sm" value={o.status} aria-label={t('admin.bookings.status')}
                      onChange={(e) => act(() => A.setOrderStatus(o.id, e.target.value), list.reload)}>
                      {api.ORDER_STATUSES.map((s) => <option key={s} value={s}>{t('orderStatus.' + s)}</option>)}
                    </select>
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Empty icon="🛵" title={t('admin.orders.empty')} />}
        </>
      )}
    </>
  );
}
