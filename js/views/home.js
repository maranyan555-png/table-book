'use strict';
(function (TB) {
  const { esc, t, fmt } = TB;
  const { ui } = TB;
  const FILTER_KEY = 'tablebook.filters';
  TB.views = TB.views || {};

  function card(r) {
    return `<article class="card venue-card">
      <a href="#/r/${esc(r.id)}" class="venue-media" tabindex="-1" aria-hidden="true">${ui.img(r.image, r.name)}</a>
      <div class="venue-body">
        <div class="venue-top">
          <div class="chips">${r.cuisine.map((c) => `<span class="chip">${esc(t('cuisine.' + c))}</span>`).join('')}</div>
          ${r.deliveryOpen ? `<a class="btn btn-delivery btn-sm" href="#/r/${esc(r.id)}?menu=1">${ui.icon('scooter')}${esc(t('delivery.badge'))}</a>` : ''}
        </div>
        <h3 class="venue-title"><a href="#/r/${esc(r.id)}">${esc(r.name)}</a></h3>
        <p class="venue-meta">${ui.icon('pin')}${esc(t('city.' + r.city))}, ${esc(r.address)}</p>
        <p class="venue-desc">${esc(r.description)}</p>
        <div class="venue-foot">
          <span class="venue-facts">
            <span>${ui.icon('clock')}${esc(r.open)}–${esc(r.close)}</span>
            <span>${ui.icon('wallet')}${esc(t('venue.avgCheckShort', { v: fmt.money(r.avgCheck) }))}</span>
          </span>
          ${r.tableCount ? `<a class="btn btn-primary btn-sm" href="#/r/${esc(r.id)}">${esc(t('venue.book'))}</a>` : ''}
        </div>
      </div>
    </article>`;
  }

  const HERO_PHOTO = 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1200&q=70';

  TB.views.home = async (ctx) => {
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}'); } catch { /* ignore */ }
    const f = { q: saved.q || '', city: saved.city || '', cuisine: saved.cuisine || '' };
    const opts = await TB.api.filters();

    ctx.main.innerHTML = `
      <section class="hero">
        <img class="hero-photo" src="${HERO_PHOTO}" alt="" aria-hidden="true" decoding="async">
        <div class="container hero-inner">
          <h1>${esc(t('home.title'))}</h1>
          <p class="hero-sub">${esc(t('home.subtitle'))}</p>
          <form class="search" id="search" role="search">
            <label class="search-field search-q">
              ${ui.icon('search')}
              <span class="sr-only">${esc(t('home.searchLabel'))}</span>
              <input type="search" name="q" value="${esc(f.q)}" placeholder="${esc(t('home.searchPlaceholder'))}" autocomplete="off">
            </label>
            <label class="search-field">
              ${ui.icon('pin')}
              <span class="sr-only">${esc(t('home.city'))}</span>
              <select name="city">
                <option value="">${esc(t('home.allCities'))}</option>
                ${opts.cities.map((c) => `<option value="${c}"${c === f.city ? ' selected' : ''}>${esc(t('city.' + c))}</option>`).join('')}
              </select>
            </label>
            <label class="search-field">
              ${ui.icon('plate')}
              <span class="sr-only">${esc(t('home.cuisine'))}</span>
              <select name="cuisine">
                <option value="">${esc(t('home.allCuisines'))}</option>
                ${opts.cuisines.map((c) => `<option value="${c}"${c === f.cuisine ? ' selected' : ''}>${esc(t('cuisine.' + c))}</option>`).join('')}
              </select>
            </label>
          </form>
          <div class="cuisine-pills" id="pills">
            ${opts.cuisines.map((c) => `<button type="button" class="pill${c === f.cuisine ? ' active' : ''}" data-cuisine="${c}">${esc(t('cuisine.' + c))}</button>`).join('')}
          </div>
        </div>
      </section>
      <section class="container section">
        <div class="section-head">
          <h2 id="resultsTitle"></h2>
          <button class="btn btn-ghost btn-sm" id="resetFilters" hidden>${esc(t('home.reset'))}</button>
        </div>
        <div class="grid venues" id="results" aria-live="polite"></div>
      </section>`;

    const form = document.getElementById('search');
    const results = document.getElementById('results');
    const dropdowns = [form.city, form.cuisine].map(ui.enhanceSelect);

    async function refresh() {
      dropdowns.forEach((d) => d.sync()); // pills / reset change the selects programmatically
      Object.assign(f, TB.util.formData(form));
      try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch { /* ignore */ }
      const list = await TB.api.listRestaurants(f);
      if (!ctx.isCurrent()) return;
      document.getElementById('resultsTitle').textContent = t('home.found', { n: list.length });
      document.getElementById('resetFilters').hidden = !(f.q || f.city || f.cuisine);
      TB.util.$$('#pills .pill').forEach((p) => p.classList.toggle('active', p.dataset.cuisine === f.cuisine));
      const filtered = f.q || f.city || f.cuisine;
      const isAdmin = ctx.user && ctx.user.role === 'admin';
      results.innerHTML = list.length
        ? list.map(card).join('')
        : filtered
          ? ui.empty('🔍', t('home.noResults'), t('home.noResultsHint'))
          : ui.empty('🍽', t('home.noVenues'), t(isAdmin ? 'home.noVenuesAdmin' : 'home.noVenuesHint'),
            isAdmin ? `<a class="btn btn-primary" href="#/admin/restaurants">${esc(t('admin.restaurants.add'))}</a>` : '');
    }

    form.addEventListener('input', TB.util.debounce(refresh, 150));
    form.addEventListener('change', refresh);
    form.addEventListener('submit', (e) => { e.preventDefault(); refresh(); });
    document.getElementById('pills').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cuisine]');
      if (!b) return;
      form.cuisine.value = form.cuisine.value === b.dataset.cuisine ? '' : b.dataset.cuisine;
      refresh();
    });
    document.getElementById('resetFilters').addEventListener('click', () => {
      form.q.value = ''; form.city.value = ''; form.cuisine.value = '';
      refresh();
    });
    ctx.onData(refresh);
    await refresh();
  };
})(window.TB);
