/**
 * app.js — the shell around the map.
 *
 * The map module (atlas.js) draws and owns pointer interaction. This file owns
 * everything a single-purpose page can afford: a filterable table over the same
 * filtered set, exports of exactly what is on screen, a shareable URL, and a
 * profile panel that reads like a record rather than a tooltip.
 */

import { createAtlas } from './atlas.js?v=20261214b';

const ARCH_COLOR = {
  'Coastal lowland': '#c8861c',
  'Riverine floodplain': '#2d6fb5',
  'Coastal hinterland': '#2b8a63',
  'Low inland basin': '#8a4f9e',
  'Upland interior': '#5a6672'
};

const $ = id => document.getElementById(id);
const nf = new Intl.NumberFormat('en-GB');
const fmt = v => (v == null ? '—' : nf.format(Math.round(v)));

let atlas = null;
let current = null;          // selected record
let filtered = [];           // whatever the filters currently admit
let sortKey = 'idx';
let sortDir = -1;
let tableRender = 0;

boot().catch(err => {
  console.error(err);
  const stage = $('stage');
  if (stage) stage.insertAdjacentHTML('beforeend',
    '<p class="caveat" style="position:absolute;left:20px;bottom:60px">The data did not load. Check the console, or reload.</p>');
});

async function boot() {
  const instrumented = await fetch('data/sites.json').then(r => r.json());
  const seeds = instrumented.sites || [];

  if ($('n-total')) $('n-total').textContent = nf.format(1114);

  atlas = await createAtlas({
    canvas: $('map'),
    searchEl: $('q'),
    facetsEl: $('facets'),
    thresholdEl: $('min'),
    countEl: $('count'),
    scaleEl: $('scale'),
    tooltipEl: $('tip'),
    landUrl: 'data/land.json',
    sitesUrl: 'data/atlas.json',
    instrumented: seeds,
    onFilter: list => { filtered = list; scheduleTable(); touchURL(); },
    onSelect: r => reflect(r)
  });

  $('min').addEventListener('input', () => { $('min-val').textContent = $('min').value; });
  buildPinned(seeds);
  buildTableHead();
  wantSheet();
  wireExport();
  wireStrip();
  wireKeys();

  restoreFromURL();
  window.addEventListener('popstate', restoreFromURL);
}

/* ------------------------------------------------------------------- rail */

function buildPinned(seeds) {
  const host = $('pinned');
  host.innerHTML = seeds.map(s => `
    <button type="button" data-slug="${s.id}" aria-current="false">
      <span class="pn">${s.short || s.name}</span>
      <span class="pc">${s.country || ''}</span>
    </button>`).join('');
  host.querySelectorAll('button').forEach(b => {
    b.addEventListener('click', () => atlas.focus(b.dataset.slug));
  });
}

/* ----------------------------------------------------------- idle analysis */

function renderIdleStats() {
  const top = [...filtered].sort((a, b) => b.idx - a.idx).slice(0, 6);
  const tl = $('toplist');
  tl.innerHTML = top.length ? top.map((r, i) => `
    <li><button type="button" data-qid="${r.id}" title="${esc(r.name)}">
      <span class="r">${String(i + 1).padStart(2, '0')}</span>
      <span class="t">${esc(r.name)}</span>
      <span class="v">${r.idx}</span>
    </button></li>`).join('')
    : '<li><span class="fine">No property passes these filters.</span></li>';
  tl.querySelectorAll('button').forEach(b => b.addEventListener('click', () => atlas.focus(b.dataset.qid)));

  // the archetype mix of the current view, not of the whole inventory: the
  // point of filtering is to see the composition change
  const n = filtered.length || 1;
  const mix = Object.keys(ARCH_COLOR).map(k => {
    const c = filtered.filter(r => r.arch === k).length;
    return { k, c, pct: (c / n) * 100 };
  }).filter(m => m.c > 0).sort((a, b) => b.c - a.c);

  $('archlist').innerHTML = mix.map(m => `
    <div class="archrow">
      <i class="swatch" style="background:${ARCH_COLOR[m.k]}"></i>
      <span class="an">${m.k}</span>
      <span class="av">${nf.format(m.c)} · ${m.pct.toFixed(0)}%</span>
    </div>`).join('') || '<span class="fine">—</span>';
}

/* ---------------------------------------------------------------- profile */

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function reflect(r) {
  current = r || null;

  $('idle').hidden = !!current;
  $('detail').hidden = !current;
  $('side-foot').hidden = !current;

  document.querySelectorAll('#pinned button').forEach(b => {
    b.setAttribute('aria-current', String(!!(current && (b.dataset.slug === current.id))));
  });
  syncTableSelection();

  if (current) renderProfile(current);
  renderIdleStats();
  writeURL();
}

function renderProfile(r) {
  const host = $('detail');
  const arch = r.pinned ? 'Instrumented site' : (r.arch || '—');
  const color = r.pinned ? '#123f4d' : (ARCH_COLOR[r.arch] || '#5a6672');

  const rows = [
    ['Country', r.country || '—'],
    ['Inscribed', r.year || r.inscribed || '—'],
    ['Elevation', r.elev == null ? '—' : `${fmt(r.elev)} m`],
    ['Distance to coast', r.d_coast == null ? '—' : `${fmt(r.d_coast)} km`],
    ['Distance to river', r.d_river == null ? '—' : `${fmt(r.d_river)} km`],
    ['Coordinates', `${r.lon.toFixed(3)}°, ${r.lat.toFixed(3)}°`]
  ].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');

  const scale = r.idx == null ? '' : `
    <div class="ladder">
      <div class="track"><div class="fill" style="width:${Math.max(2, Math.min(100, r.idx))}%"></div></div>
      <div class="marks"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
    </div>`;

  host.innerHTML = `
    <p class="kicker">${r.pinned ? 'Instrumented · satellite chapter' : 'Screened property'}</p>
    <h2>${esc(r.name)}</h2>
    <p class="kicker" style="margin-bottom:12px">
      <span class="arch-chip"><i style="background:${color}"></i>${esc(arch)}</span>
    </p>
    ${r.idx == null
      ? `<div class="score"><span class="n" style="color:var(--faint)">—</span><span class="u">not in the screen</span></div>`
      : `<div class="score"><span class="n">${r.idx}</span><span class="u">exposure index</span></div>${scale}`}
    <dl>${rows}</dl>
    ${r.pinned && r.screened === false
      ? `<p class="prose warn">This property is absent from the Wikidata-derived inventory behind the screen, so it has no index. A gap in the source — not a clean bill of health.</p>`
      : ''}
    ${r.pinned && r.event
      ? `<p class="prose">Chaptered against <b>${esc(r.event)}</b>: Sentinel-2 before, during and after, with the water surface draped over a Copernicus DEM model.</p>`
      : `<p class="prose">Screened only. A high index means “check this one first”, not “this one will flood”.</p>`}
    ${r.pinned && r.chapter
      ? `<a class="chapter" href="${r.chapter}" target="_blank" rel="noopener">Open the satellite chapter ↗</a>`
      : ''}`;
}

/* ------------------------------------------------------------------ table */

const COLS = [
  { k: 'name', label: 'Property', num: false },
  { k: 'country', label: 'Country', num: false },
  { k: 'idx', label: 'Index', num: true },
  { k: 'elev', label: 'Elev.', num: true },
  { k: 'd_coast', label: 'To coast', num: true },
  { k: 'd_river', label: 'To river', num: true },
  { k: 'arch', label: 'Archetype', num: false }
];

function buildTableHead() {
  document.querySelectorAll('.table thead th').forEach(th => {
    th.insertAdjacentHTML('beforeend', '<span class="arrow" aria-hidden="true">↑</span>');
    th.addEventListener('click', () => {
      const k = th.dataset.k;
      if (sortKey === k) sortDir *= -1;
      else { sortKey = k; sortDir = (k === 'name' || k === 'country' || k === 'arch') ? 1 : -1; }
      renderTable();
    });
  });
}

function scheduleTable() {
  renderIdleStats();
  if (tableRender) return;
  tableRender = requestAnimationFrame(() => {
    tableRender = 0;
    renderTable();
  });
}

const LIMIT = 400;

function renderTable() {
  const tbody = $('tbody');
  if (!tbody) return;

  const sorted = [...filtered].sort((a, b) => {
    const av = a[sortKey], bv = b[sortKey];
    if (typeof av === 'string' || typeof bv === 'string') {
      return String(av ?? '').localeCompare(String(bv ?? '')) * sortDir;
    }
    return ((av ?? -1) - (bv ?? -1)) * sortDir;
  });

  document.querySelectorAll('.table thead th').forEach(th => {
    if (th.dataset.k === sortKey) {
      th.setAttribute('aria-sort', sortDir > 0 ? 'ascending' : 'descending');
      th.querySelector('.arrow').textContent = sortDir > 0 ? '↑' : '↓';
    } else {
      th.removeAttribute('aria-sort');
      th.querySelector('.arrow').textContent = '↑';
    }
  });

  const slice = sorted.slice(0, LIMIT);

  tbody.innerHTML = slice.map(r => `
    <tr data-qid="${r.id}" ${current && current.id === r.id ? 'aria-selected="true"' : ''}>
      <td title="${esc(r.name)}">${esc(r.name)}</td>
      <td>${esc(r.country || '—')}</td>
      <td class="num-col">${r.idx}</td>
      <td class="num-col">${r.elev == null ? '—' : fmt(r.elev)}</td>
      <td class="num-col">${r.d_coast == null ? '—' : fmt(r.d_coast)}</td>
      <td class="num-col">${r.d_river == null ? '—' : fmt(r.d_river)}</td>
      <td><span class="chip"><i style="background:${ARCH_COLOR[r.arch] || '#5a6672'}"></i>${esc(r.arch)}</span></td>
    </tr>`).join('');

  tbody.querySelectorAll('tr').forEach(tr => {
    tr.addEventListener('click', () => atlas.focus(tr.dataset.qid));
  });

  $('strip-count').textContent = `${nf.format(filtered.length)} ${filtered.length === 1 ? 'row' : 'rows'}`;
  $('table-note').textContent = filtered.length > LIMIT
    ? `Showing the first ${nf.format(LIMIT)} of ${nf.format(filtered.length)} rows — sort, narrow the filters, or export the full set.`
    : 'Elevation in metres; distances in kilometres. Click a row to fly to the property.';
}

function syncTableSelection() {
  document.querySelectorAll('#tbody tr').forEach(tr => {
    tr.setAttribute('aria-selected', String(!!(current && tr.dataset.qid === current.id)));
  });
}

/* ---------------------------------------------------------------- exports */

function wireExport() {
  $('exp-csv').addEventListener('click', () => {
    const head = ['name', 'country', 'wikidata', 'inscribed', 'lon', 'lat',
      'elev_m', 'dist_coast_km', 'dist_river_km', 'exposure_index', 'archetype'];
    const rows = filtered.map(r => [
      r.name, r.country || '', r.id, r.year ?? '', r.lon, r.lat,
      r.elev ?? '', r.d_coast ?? '', r.d_river ?? '', r.idx ?? '', r.arch
    ]);
    const csv = [head, ...rows]
      .map(cols => cols.map(v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(','))
      .join('\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'csv');
  });

  $('exp-geojson').addEventListener('click', () => {
    const fc = {
      type: 'FeatureCollection',
      name: 'water-arrives-first-screen',
      crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
      features: filtered.map(r => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
        properties: {
          name: r.name, country: r.country, wikidata: r.id, inscribed: r.year ?? null,
          elev_m: r.elev, dist_coast_km: r.d_coast, dist_river_km: r.d_river,
          exposure_index: r.idx, archetype: r.arch
        }
      }))
    };
    download(new Blob([JSON.stringify(fc, null, 1)], { type: 'application/geo+json' }),
      'geojson');
  });
}

function download(blob, ext) {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `water-arrives-first-screen-${stamp}.${ext}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ------------------------------------------------------------------- chrome */

function wireStrip() {
  const strip = $('strip');
  const btn = $('strip-toggle');
  const wrap = $('tablewrap');

  const setOpen = open => {
    strip.dataset.open = String(open);
    btn.setAttribute('aria-expanded', String(open));
    wrap.hidden = !open;
  };
  btn.addEventListener('click', () => setOpen(strip.dataset.open !== 'true'));
  if (window.innerHeight > 900 && window.innerWidth > 1000) setOpen(true);
}

function wantSheet() {
  const sheet = $('sheet');
  $('btn-method').addEventListener('click', () => sheet.showModal());
}

function wireKeys() {
  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) {
      e.preventDefault();
      $('q').focus();
      $('q').select();
    }
    if (e.key === 'Escape' && !typing && !$('sheet').open) {
      atlas.clear();
    }
  });
}

/* --------------------------------------------------------------- url state */

const params = () => new URLSearchParams(location.search);

function writeURL() {
  const p = params();
  const q = $('q').value.trim();
  q ? p.set('q', q) : p.delete('q');

  const off = [...document.querySelectorAll('.facet[aria-pressed="false"]')].map(b => b.dataset.arch);
  off.length ? p.set('off', off.join('|')) : p.delete('off');

  const min = +$('min').value;
  min ? p.set('min', String(min)) : p.delete('min');

  current ? p.set('sel', current.id) : p.delete('sel');

  const qs = p.toString();
  history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
}

let urlTimer = 0;
function touchURL() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(writeURL, 220);
}

function restoreFromURL() {
  const p = params();
  const q = p.get('q') || '';
  const min = p.get('min') || '0';

  // start from the full set, then subtract whatever the URL switched off
  const off = p.get('off') ? new Set(p.get('off').split('|')) : new Set();
  const all = [...document.querySelectorAll('.facet')].map(b => b.dataset.arch);
  const arch = all.filter(a => !off.has(a));

  if (q) $('q').value = q;
  $('min').value = min;
  $('min-val').textContent = min;

  atlas.setState({ q, arch, min: +min });

  const sel = p.get('sel');
  if (sel) atlas.selectById(sel, { centre: true });
  writeURL();
}

/* ------------------------------------------------------------------- share */

document.addEventListener('click', async e => {
  const btn = e.target.closest('#share');
  if (!btn) return;
  const label = $('share-label');
  const url = location.href;
  const done = () => {
    btn.classList.add('is-done');
    const keep = label.textContent;
    label.textContent = 'Link copied';
    setTimeout(() => { label.textContent = keep; btn.classList.remove('is-done'); }, 1600);
  };
  try {
    await navigator.clipboard.writeText(url);
    done();
  } catch {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    ok ? done() : (label.textContent = 'Copy blocked — use the address bar');
  }
});
