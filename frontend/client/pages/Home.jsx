// Home: hero with search + filters, and the list of venues.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fmt, t, venueRef } from '../shared';
import { api } from '../api';
import { useSession } from '../session';
import { Dropdown, Empty, Icon, Img } from '../ui';
import { useAsync, useLive, useTitle } from '../hooks';
import WeatherBadge from '../components/WeatherBadge';

const FILTER_KEY = 'tablebook.filters';
const HERO_PHOTO = 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=70';

function savedFilters() {
  let s = {};
  try { s = JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}'); } catch { /* ignore */ }
  return { q: s.q || '', city: s.city || '', cuisine: s.cuisine || '' };
}

export function VenueCard({ r }) {
  const href = '/r/' + venueRef(r);
  return (
    <article className="card venue-card">
      <Link to={href} className="venue-media" tabIndex={-1} aria-hidden="true"><Img src={r.image} name={r.name} /></Link>
      <div className="venue-body">
        <div className="venue-top">
          <div className="chips">{r.cuisine.map((c) => <span key={c} className="chip">{t('cuisine.' + c)}</span>)}</div>
          {r.deliveryOpen ? <Link className="btn btn-delivery btn-sm" to={href + '?menu=1'}><Icon name="scooter" />{t('delivery.badge')}</Link> : null}
        </div>
        <h3 className="venue-title"><Link to={href}>{r.name}</Link></h3>
        <p className="venue-meta"><Icon name="pin" />{t('city.' + r.city)}, {r.address}</p>
        <p className="venue-desc">{r.description}</p>
        <div className="venue-foot">
          <span className="venue-facts">
            <span><Icon name="clock" />{r.open}–{r.close}</span>
            <span><Icon name="wallet" />{t('venue.avgCheckShort', { v: fmt.money(r.avgCheck) })}</span>
          </span>
          {r.tableCount ? <Link className="btn btn-primary btn-sm" to={href}>{t('venue.book')}</Link> : null}
        </div>
      </div>
    </article>
  );
}

export default function Home() {
  useTitle(t('home.title'));
  const { user } = useSession();
  const [f, setF] = useState(savedFilters);
  const [list, setList] = useState(null);
  const [tick, setTick] = useState(0);
  const opts = useAsync(() => api.filters(), []);
  useLive(() => setTick((n) => n + 1));

  const first = useRef(true);
  useEffect(() => {
    try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch { /* ignore */ }
    let stale = false;
    // The first load at once; later ones after a short pause in typing
    const timer = setTimeout(() => {
      api.listRestaurants(f).then((l) => { if (!stale) setList(l); }, () => { if (!stale) setList([]); });
    }, first.current ? 0 : 150);
    first.current = false;
    return () => { stale = true; clearTimeout(timer); };
  }, [f, tick]);

  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const filtered = f.q || f.city || f.cuisine;
  const isAdmin = user && user.role === 'admin';
  const cities = (opts.data && opts.data.cities) || [];
  const cuisines = (opts.data && opts.data.cuisines) || [];

  return (
    <>
      <section className="hero">
        <img className="hero-photo" src={HERO_PHOTO} alt="" aria-hidden="true" decoding="async" />
        <div className="container hero-inner">
          <h1>{t('home.title')}</h1>
          <p className="hero-sub">{t('home.subtitle')}</p>
          <WeatherBadge />
          <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
            <label className="search-field search-q">
              <Icon name="search" />
              <span className="sr-only">{t('home.searchLabel')}</span>
              <input type="search" name="q" value={f.q} placeholder={t('home.searchPlaceholder')} autoComplete="off"
                onChange={(e) => set('q', e.target.value)} />
            </label>
            <Dropdown icon="pin" label={t('home.city')} value={f.city} onChange={(v) => set('city', v)}
              options={[{ value: '', label: t('home.allCities') }, ...cities.map((c) => ({ value: c, label: t('city.' + c) }))]} />
            <Dropdown icon="plate" label={t('home.cuisine')} value={f.cuisine} onChange={(v) => set('cuisine', v)}
              options={[{ value: '', label: t('home.allCuisines') }, ...cuisines.map((c) => ({ value: c, label: t('cuisine.' + c) }))]} />
          </form>
          <div className="cuisine-pills">
            {cuisines.map((c) => (
              <button key={c} type="button" className={'pill' + (c === f.cuisine ? ' active' : '')}
                onClick={() => set('cuisine', f.cuisine === c ? '' : c)}>{t('cuisine.' + c)}</button>
            ))}
          </div>
        </div>
      </section>
      <section className="container section">
        <div className="section-head">
          <h2>{list ? t('home.found', { n: list.length }) : ''}</h2>
          {filtered ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF({ q: '', city: '', cuisine: '' })}>{t('home.reset')}</button> : null}
        </div>
        <div className="grid venues" aria-live="polite">
          {!list ? null : list.length ? list.map((r) => <VenueCard key={r.id} r={r} />)
            : filtered ? <Empty icon="🔍" title={t('home.noResults')} text={t('home.noResultsHint')} />
              : (
                <Empty icon="🍽" title={t('home.noVenues')} text={t(isAdmin ? 'home.noVenuesAdmin' : 'home.noVenuesHint')}>
                  {isAdmin ? <Link className="btn btn-primary" to="/admin/restaurants">{t('admin.restaurants.add')}</Link> : null}
                </Empty>
              )}
        </div>
      </section>
    </>
  );
}
