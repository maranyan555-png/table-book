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
        <div class="chips">${r.cuisine.map((c) => `<span class="chip">${esc(t('cuisine.' + c))}</span>`).join('')}</div>
        <h3 class="venue-title"><a href="#/r/${esc(r.id)}">${esc(r.name)}</a></h3>
        <p class="venue-meta">${ui.icon('pin')}${esc(t('city.' + r.city))}, ${esc(r.address)}</p>
        <p class="venue-desc">${esc(r.description)}</p>
        <div class="venue-foot">
          <span class="venue-facts">
            <span>${ui.icon('clock')}${esc(r.open)}–${esc(r.close)}</span>
            <span>${ui.icon('wallet')}${esc(t('venue.avgCheckShort', { v: fmt.money(r.avgCheck) }))}</span>
          </span>
          <span class="venue-btns">
            ${TB.menu.menuFor(r.id, 'hy') ? `<a class="btn btn-ghost btn-sm" href="#/r/${esc(r.id)}/order" title="${esc(t('delivery.order'))}">🛵 ${esc(t('delivery.short'))}</a>` : ''}
            <a class="btn btn-primary btn-sm" href="#/r/${esc(r.id)}">${esc(t('venue.book'))}</a>
          </span>
        </div>
      </div>
    </article>`;
  }

  // Mini floor plan for the hero: free, taken and "your" table (decorative)
  function floorPlan() {
    const T = [
      { x: 30, y: 26, s: 'free' }, { x: 90, y: 26, s: 'taken' }, { x: 150, y: 26, s: 'free' },
      { x: 30, y: 78, s: 'taken' }, { x: 90, y: 78, s: 'mine' }, { x: 150, y: 78, s: 'free' },
    ];
    const seats = (x, y) => [[0, -17], [0, 17], [-17, 0], [17, 0]]
      .map(([dx, dy]) => `<circle cx="${x + dx}" cy="${y + dy}" r="4"/>`).join('');
    return `<svg class="plan" viewBox="0 0 180 104" aria-hidden="true">
      ${T.map((p) => `<g class="plan-t plan-${p.s}">${seats(p.x, p.y)}<circle class="plan-top" cx="${p.x}" cy="${p.y}" r="11"/>${
        p.s === 'mine' ? `<path class="plan-check" d="M${p.x - 4.5} ${p.y}l3 3 6-6.5"/>` : ''}</g>`).join('')}
    </svg>`;
  }

  function heroVisual(r) {
    return `<div class="hero-visual" aria-hidden="true">
      <div class="hv-photo">${r ? ui.img(r.image, r.name).replace('loading="lazy"', 'loading="eager"') : ''}</div>
      <div class="hv-ticket card">
        <div class="hv-status">${ui.icons.check}<span>${esc(t('home.demo.booked'))}</span></div>
        <strong class="hv-name">${esc(r ? r.name : 'Table-Book')}</strong>
        <ul class="hv-facts">
          <li>${ui.icon('calendar')}${esc(t('home.demo.when'))}</li>
          <li>${ui.icon('users')}${esc(t('booking.guestsN', { n: 4 }))}</li>
          <li>${ui.icon('table')}${esc(t('booking.tableN', { n: 5 }))}</li>
        </ul>
      </div>
      <div class="hv-plan card">
        ${floorPlan()}
        <div class="plan-legend">
          <span><i class="lg-free"></i>${esc(t('home.demo.free'))}</span>
          <span><i class="lg-taken"></i>${esc(t('home.demo.taken'))}</span>
          <span><i class="lg-mine"></i>${esc(t('home.demo.mine'))}</span>
        </div>
      </div>
    </div>`;
  }

  function steps() {
    const items = [
      ['search', t('home.steps.s1'), t('home.steps.s1d')],
      ['calendar', t('home.steps.s2'), t('home.steps.s2d')],
      ['table', t('home.steps.s3'), t('home.steps.s3d')],
    ];
    return `<section class="container steps" aria-labelledby="stepsTitle">
      <h2 id="stepsTitle" class="sr-only">${esc(t('home.steps.title'))}</h2>
      <ol class="steps-list">
        ${items.map(([ic, title, desc], i) => `<li class="step">
          <span class="step-ic">${ui.icon(ic)}<b>${i + 1}</b></span>
          <div><strong>${esc(title)}</strong><p>${esc(desc)}</p></div>
        </li>`).join('')}
      </ol>
    </section>`;
  }

  TB.views.home = async (ctx) => {
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem(FILTER_KEY) || '{}'); } catch { /* ignore */ }
    const f = { q: saved.q || '', city: saved.city || '', cuisine: saved.cuisine || '' };
    const opts = await TB.api.filters();
    const all = await TB.api.listRestaurants({});

    ctx.main.innerHTML = `
      <section class="hero">
        <div class="container hero-inner">
          <div class="hero-text">
          <span class="hero-eyebrow">${ui.icon('plate')}${esc(t('home.eyebrow'))}</span>
          <h1>${esc(t('home.titleA'))} <span class="hl">${esc(t('home.titleHi'))}</span> ${esc(t('home.titleB'))}</h1>
          <p class="hero-sub">${esc(t('home.subtitle'))}</p>
          <ul class="hero-stats">
            <li><strong>${all.length}</strong> ${esc(t('home.stats.venues', { n: all.length }))}</li>
            <li><strong>${opts.cities.length}</strong> ${esc(t('home.stats.cities', { n: opts.cities.length }))}</li>
            <li>${ui.icon('clock')}${esc(t('home.stats.instant'))}</li>
          </ul>
          <form class="search" id="search" role="search">
            <label class="search-field search-q">
              ${ui.icon('search')}
              <span class="sr-only">${esc(t('home.searchLabel'))}</span>
              <input type="search" name="q" value="${esc(f.q)}" placeholder="${esc(matchMedia('(max-width: 480px)').matches ? t('home.searchLabel') + '…' : t('home.searchPlaceholder'))}" autocomplete="off">
            </label>
            <label class="search-field">
              ${ui.icon('pin')}
              <span class="sr-only">${esc(t('home.city'))}</span>
              <select name="city">
                <option value="" title="${esc(t('home.allCities'))}">${esc(t('home.city'))}</option>
                ${opts.cities.map((c) => `<option value="${c}"${c === f.city ? ' selected' : ''}>${esc(t('city.' + c))}</option>`).join('')}
              </select>
            </label>
            <label class="search-field">
              ${ui.icon('plate')}
              <span class="sr-only">${esc(t('home.cuisine'))}</span>
              <select name="cuisine">
                <option value="" title="${esc(t('home.allCuisines'))}">${esc(t('home.cuisine'))}</option>
                ${opts.cuisines.map((c) => `<option value="${c}"${c === f.cuisine ? ' selected' : ''}>${esc(t('cuisine.' + c))}</option>`).join('')}
              </select>
            </label>
          </form>
          </div>
          ${heroVisual(all[0])}
          <div class="cuisine-pills" id="pills">
            ${opts.cuisines.map((c) => `<button type="button" class="pill${c === f.cuisine ? ' active' : ''}" data-cuisine="${c}">${esc(t('cuisine.' + c))}</button>`).join('')}
          </div>
        </div>
      </section>
      ${steps()}
      <section class="container section">
        <div class="section-head">
          <h2 id="resultsTitle"></h2>
          <button class="btn btn-ghost btn-sm" id="resetFilters" hidden>${esc(t('home.reset'))}</button>
        </div>
        <div class="grid venues" id="results" aria-live="polite"></div>
      </section>`;

    const form = document.getElementById('search');
    const results = document.getElementById('results');

    async function refresh() {
      Object.assign(f, TB.util.formData(form));
      try { sessionStorage.setItem(FILTER_KEY, JSON.stringify(f)); } catch { /* ignore */ }
      const list = await TB.api.listRestaurants(f);
      if (!ctx.isCurrent()) return;
      document.getElementById('resultsTitle').textContent = t('home.found', { n: list.length });
      document.getElementById('resetFilters').hidden = !(f.q || f.city || f.cuisine);
      TB.util.$$('#pills .pill').forEach((p) => p.classList.toggle('active', p.dataset.cuisine === f.cuisine));
      results.innerHTML = list.length
        ? list.map(card).join('')
        : ui.empty('🔍', t('home.noResults'), t('home.noResultsHint'));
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
