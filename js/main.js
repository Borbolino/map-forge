import { THEMES } from './themes.js';
import { buildStyle } from './style.js';
import { registerBiomeProtocol } from './landcover.js';
import { drawGlyphs } from './glyphs.js';
import { drawDeco, drawPaper } from './deco.js';
import { exportPNG, setWobble } from './export.js';
import { searchPlaces, outsideOf } from './geocode.js';
import { viewOf } from './geo.js';
import { Territories, attachLasso, countryAt, fetchSubdivisions } from './territories.js';
import { Land, Journal, LAND_BIOMES } from './land.js';
import { WORLD, union, difference, intersection, polysOf, orientAll, outlineInside } from './geom.js';

const maplibregl = window.maplibregl;
registerBiomeProtocol(maplibregl);

// ---- Settings ------------------------------------------------------------------
const DEFAULTS = {
  theme: 'parchment',
  seed: 42,
  wobble: 3,
  paper: 0.6,
  vignette: 0.45,
  merge: 2,
  crisp: false,
  mountainZone: true,
  elevScale: 1,
  relief: 0.35,
  mountains: true,
  forestSymbols: true,
  biomeSymbols: true,
  towns: true,
  symbolSize: 1,
  rivers: true,
  ripples: true,
  waves: true,
  borders: 'none',
  trails: false,
  outside: 'sea',
  frame: true,
  compass: 'tr',
  grid: 'none',
  gridSize: 48,
  gridOpacity: 0.35,
  legend: false,
  terrOpacity: 0.4,
  terrBorder: 'glow',
  terrExclusive: true,
  aspect: '4:3',
  longSide: 4096,
};

const CONTROLS = [
  { section: 'Look' },
  { key: 'theme', label: 'Theme', type: 'select', options: Object.entries(THEMES).map(([k, v]) => [k, v.name]) },
  { key: 'seed', label: 'Seed', type: 'seed', hint: 'Changes symbol placement, paper stains and ink wobble.' },
  { key: 'wobble', label: 'Hand-drawn wobble', type: 'range', min: 0, max: 12, step: 1 },
  { key: 'paper', label: 'Paper texture', type: 'range', min: 0, max: 1, step: 0.05 },
  { key: 'vignette', label: 'Aged edges', type: 'range', min: 0, max: 1, step: 0.05 },

  { section: 'Biomes' },
  { key: 'merge', label: 'Merge biomes into regions', type: 'range', min: 0, max: 3, step: 1, hint: 'Higher = bigger, cleaner areas.' },
  { key: 'crisp', label: 'Crisp biome edges', type: 'check' },
  { key: 'mountainZone', label: 'Mountain & peak zones', type: 'check' },
  { key: 'elevScale', label: 'Mountain height threshold', type: 'range', min: 0.2, max: 3, step: 0.05, hint: 'Lower turns gentler hills into mountains.' },
  { key: 'relief', label: 'Relief shading', type: 'range', min: 0, max: 1, step: 0.05 },

  { section: 'Symbols' },
  { key: 'mountains', label: 'Mountains & hills', type: 'check' },
  { key: 'forestSymbols', label: 'Trees in forests', type: 'check' },
  { key: 'biomeSymbols', label: 'Marsh, dunes, grass, fields', type: 'check' },
  { key: 'towns', label: 'Towns in settlements', type: 'check' },
  { key: 'symbolSize', label: 'Symbol size', type: 'range', min: 0.6, max: 2.2, step: 0.05 },

  { section: 'Water' },
  { key: 'rivers', label: 'Rivers', type: 'check' },
  { key: 'ripples', label: 'Coastline ripples', type: 'check' },
  { key: 'waves', label: 'Sea waves', type: 'check' },

  { section: 'Borders & roads' },
  { key: 'borders', label: 'Borders (kingdoms)', type: 'select', options: [['none', 'None'], ['countries', 'Countries'], ['regions', 'Countries + regions']] },
  { key: 'trails', label: 'Major roads as trails', type: 'check' },

  { section: 'Territory style' },
  { key: 'terrOpacity', label: 'Territory colour strength', type: 'range', min: 0.05, max: 0.9, step: 0.05 },
  { key: 'terrBorder', label: 'Territory borders', type: 'select', options: [['glow', 'Glowing band'], ['dashed', 'Dashed line'], ['solid', 'Solid line'], ['none', 'None']] },
  { key: 'terrExclusive', label: 'Painting takes land from other territories', type: 'check' },

  { section: 'Decoration' },
  { key: 'frame', label: 'Frame', type: 'check' },
  { key: 'compass', label: 'Compass rose', type: 'select', options: [['none', 'None'], ['tl', 'Top left'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['br', 'Bottom right']] },
  { key: 'legend', label: 'Biome legend', type: 'check' },
  { key: 'grid', label: 'Game grid', type: 'select', options: [['none', 'None'], ['hex', 'Hex'], ['square', 'Square']] },
  { key: 'gridSize', label: 'Grid cell size', type: 'range', min: 16, max: 140, step: 2 },
  { key: 'gridOpacity', label: 'Grid opacity', type: 'range', min: 0.1, max: 1, step: 0.05 },

  { section: 'Export' },
  { key: 'aspect', label: 'Shape', type: 'select', options: [['1:1', 'Square 1:1'], ['4:3', 'Landscape 4:3'], ['16:9', 'Widescreen 16:9'], ['3:4', 'Portrait 3:4'], ['2:3', 'Portrait 2:3']] },
  { key: 'longSide', label: 'Size (long side)', type: 'select', options: [[2048, '2048 px'], [4096, '4096 px'], [6144, '6144 px'], [8192, '8192 px']] },
];

const STYLE_KEYS = new Set(['theme', 'merge', 'crisp', 'mountainZone', 'elevScale', 'relief', 'rivers', 'ripples', 'borders', 'trails', 'outside', 'terrOpacity', 'terrBorder']);

const saved = JSON.parse(localStorage.getItem('mapforge.settings') || '{}');
const s = { ...DEFAULTS, ...saved };
let region = null; // { name, outside: GeoJSON feature }
try { region = JSON.parse(localStorage.getItem('mapforge.region') || 'null'); } catch { region = null; }

const save = () => {
  localStorage.setItem('mapforge.settings', JSON.stringify(s));
  try { localStorage.setItem('mapforge.region', JSON.stringify(region)); } catch { /* too big: not kept */ }
};
const theme = () => THEMES[s.theme] || THEMES.parchment;
const journal = new Journal();
const terr = new Territories(journal, (what) => onTerritoriesChanged(what));
const land = new Land(journal, () => onLandChanged());
const shownTerritories = () => terr.list.filter((x) => x.visible && x.geom.length);

// ---- Derived geometry (recomputed only when land, region or territories change) ----------------
const FC = (features) => ({ type: 'FeatureCollection', features });
const multi = (coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'MultiPolygon', coordinates } });
const derived = {};

function recomputeLand() {
  const added = land.allAdded();
  const isolated = region && s.outside !== 'show';
  derived.landFill = FC(LAND_BIOMES.filter(([b]) => land.added[b]?.length).map(([b]) => multi(land.added[b], { biome: b })));
  derived.mask = null;
  if (isolated) {
    const inside = polysOf(region.inside);
    if (!inside.length || land.isEmpty()) {
      derived.mask = region.outside;
    } else {
      // Sea = world − ((region ∪ raised land) − sunk land): raised land joins the region where it touches.
      try {
        const effective = difference(union(inside, added), land.sunk);
        derived.mask = multi(orientAll(difference(WORLD, effective), false));
      } catch (e) {
        console.warn('mask failed', e);
        derived.mask = region.outside;
      }
    }
  }
  derived.landCoast = !isolated && added.length ? FC([multi(orientAll(added, true))]) : null;
  derived.sunk = !isolated && land.sunk.length ? FC([multi(orientAll(land.sunk, false))]) : null;
}

function recomputeTerritories() {
  const fc = terr.featureCollection();
  derived.territories = fc;
  const added = land.allAdded();
  derived.terrLand = null;
  derived.terrLandEdges = null;
  if (!added.length) return;
  // Territories are drawn under the real water; on raised land they are drawn again above it.
  // Their borders there are the territory outline clipped to the raised land, so no seam shows.
  const shown = shownTerritories();
  const fills = [], edges = [];
  shown.forEach((t, i) => {
    const props = fc.features[i].properties;
    try {
      const part = intersection(t.geom, added);
      if (part.length) fills.push(multi(part, props));
    } catch (e) { console.warn(e); }
    const lines = outlineInside(t.geom, added);
    if (lines.length) edges.push({ type: 'Feature', properties: props, geometry: { type: 'MultiLineString', coordinates: lines } });
  });
  derived.terrLand = FC(fills);
  derived.terrLandEdges = FC(edges);
}

recomputeLand();
recomputeTerritories();
const style = () => buildStyle(theme(), s.theme, s, derived);

// ---- Layout ----------------------------------------------------------------------
const $ = (sel) => document.querySelector(sel);
const viewport = $('#viewport'), stage = $('#stage');
const glyphCanvas = $('#glyphs'), decoCanvas = $('#deco'), paperCanvas = $('#paper');

function layoutStage() {
  const [a, b] = s.aspect.split(':').map(Number);
  const pad = 32;
  const aw = viewport.clientWidth - pad * 2, ah = viewport.clientHeight - pad * 2;
  let w = aw, h = (aw * b) / a;
  if (h > ah) { h = ah; w = (ah * a) / b; }
  stage.style.width = `${Math.round(w)}px`;
  stage.style.height = `${Math.round(h)}px`;
  const dpr = window.devicePixelRatio || 1;
  for (const c of [glyphCanvas, decoCanvas, paperCanvas, $('#sketch')]) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
}
layoutStage();

// ---- Map ---------------------------------------------------------------------------
const map = new maplibregl.Map({
  container: 'map',
  style: style(),
  center: [-18.6, 64.95],
  zoom: 5.3,
  hash: 'view',
  attributionControl: false,
  dragRotate: false,
  pitchWithRotate: false,
  maxPitch: 0,
  fadeDuration: 0,
});
map.touchZoomRotate.disableRotation();
map.keyboard.disableRotation();
window.__map = map; // handy for debugging

// ---- Overlays ------------------------------------------------------------------------
let glyphToken = 0;
let glyphView = null;

async function redrawGlyphs() {
  const token = ++glyphToken;
  $('#busy').hidden = false;
  const dpr = window.devicePixelRatio || 1;
  const off = new OffscreenCanvas(glyphCanvas.width, glyphCanvas.height);
  const g = off.getContext('2d');
  g.scale(dpr, dpr);
  const view = viewOf(map);
  try {
    const ok = await drawGlyphs(g, map, s, theme(), () => token !== glyphToken);
    if (!ok || token !== glyphToken) return;
    const ctx = glyphCanvas.getContext('2d');
    ctx.clearRect(0, 0, glyphCanvas.width, glyphCanvas.height);
    ctx.drawImage(off, 0, 0);
    glyphView = view;
    glyphCanvas.style.transform = '';
  } catch (e) {
    console.error(e);
  } finally {
    if (token === glyphToken) $('#busy').hidden = true;
  }
}

function redrawStatic() {
  const dpr = window.devicePixelRatio || 1;
  const w = stage.clientWidth, h = stage.clientHeight;
  const d = decoCanvas.getContext('2d');
  d.setTransform(1, 0, 0, 1, 0, 0);
  d.clearRect(0, 0, decoCanvas.width, decoCanvas.height);
  d.scale(dpr, dpr);
  drawDeco(d, w, h, s, theme(), shownTerritories());
  const p = paperCanvas.getContext('2d');
  p.clearRect(0, 0, paperCanvas.width, paperCanvas.height);
  p.fillStyle = '#fff';
  p.fillRect(0, 0, paperCanvas.width, paperCanvas.height);
  drawPaper(p, paperCanvas.width, paperCanvas.height, dpr, s, theme());
  setWobble('wobble', s);
  $('#art').style.filter = s.wobble > 0 ? 'url(#wobble)' : 'none';
  stage.style.background = theme().paper;
}

// While moving, slide/scale the last symbol layer so it tracks the map until it is redrawn.
map.on('move', () => {
  if (!glyphView) return;
  const v = viewOf(map);
  const k = 2 ** (v.Z - glyphView.Z);
  glyphCanvas.style.transform = `translate(${glyphView.ox * k - v.ox}px, ${glyphView.oy * k - v.oy}px) scale(${k})`;
});
map.on('idle', () => {
  const v = viewOf(map);
  if (!glyphView || v.Z !== glyphView.Z || v.ox !== glyphView.ox || v.oy !== glyphView.oy || glyphsDirty) {
    glyphsDirty = false;
    redrawGlyphs();
  }
});
let glyphsDirty = true;

function applySettings(changed) {
  save();
  if (changed === 'aspect') {
    layoutStage();
    map.resize();
  }
  if (changed === 'outside') recomputeLand();
  if (!changed || STYLE_KEYS.has(changed) || changed === 'aspect') map.setStyle(style());
  redrawStatic();
  glyphsDirty = true;
  map.triggerRepaint();
}

window.addEventListener('resize', () => {
  layoutStage();
  map.resize();
  redrawStatic();
  glyphsDirty = true;
});

// ---- Sidebar controls -------------------------------------------------------------------
function buildControls() {
  const root = $('#controls');
  root.innerHTML = '';
  let section = root;
  for (const c of CONTROLS) {
    if (c.section) {
      const d = document.createElement('details');
      d.open = ['Look', 'Biomes', 'Symbols'].includes(c.section);
      d.innerHTML = `<summary>${c.section}</summary>`;
      root.append(d);
      section = d;
      continue;
    }
    const row = document.createElement('label');
    row.className = `row ${c.type}`;
    const val = s[c.key];
    if (c.type === 'check') {
      row.innerHTML = `<input type="checkbox" ${val ? 'checked' : ''}><span>${c.label}</span>`;
      row.querySelector('input').addEventListener('change', (e) => { s[c.key] = e.target.checked; applySettings(c.key); });
    } else if (c.type === 'select') {
      row.innerHTML = `<span>${c.label}</span><select>${c.options.map(([v, l]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
      row.querySelector('select').addEventListener('change', (e) => {
        s[c.key] = typeof DEFAULTS[c.key] === 'number' ? Number(e.target.value) : e.target.value;
        applySettings(c.key);
      });
    } else if (c.type === 'range') {
      row.innerHTML = `<span>${c.label} <output>${val}</output></span><input type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${val}">`;
      const out = row.querySelector('output');
      const input = row.querySelector('input');
      input.addEventListener('input', () => (out.textContent = input.value));
      input.addEventListener('change', () => { s[c.key] = Number(input.value); applySettings(c.key); });
    } else if (c.type === 'seed') {
      row.innerHTML = `<span>${c.label}</span><div class="seed"><input type="number" min="1" max="999999" value="${val}"><button type="button" title="Random seed">🎲</button></div>`;
      const input = row.querySelector('input');
      input.addEventListener('change', () => { s.seed = Math.max(1, Math.floor(Number(input.value)) || 1); applySettings('seed'); });
      row.querySelector('button').addEventListener('click', () => {
        s.seed = 1 + Math.floor(Math.random() * 999998);
        input.value = s.seed;
        applySettings('seed');
      });
    }
    if (c.hint) row.title = c.hint;
    section.append(row);
  }
}
buildControls();

// ---- Search & region isolation ---------------------------------------------------------------
const results = $('#results');
let searchAbort = null;
$('#search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (!q) return;
  searchAbort?.abort();
  searchAbort = new AbortController();
  results.innerHTML = '<li class="muted">Searching…</li>';
  try {
    const places = await searchPlaces(q, searchAbort.signal);
    results.innerHTML = places.length ? '' : '<li class="muted">No places found.</li>';
    for (const p of places) {
      const li = document.createElement('li');
      const area = p.geojson && /Polygon/.test(p.geojson.type);
      li.innerHTML = `<button type="button"><b>${escapeHtml(p.name)}</b><small>${escapeHtml(p.label)}</small>${area ? '' : '<em>point only: no outline to isolate</em>'}</button>`;
      li.querySelector('button').addEventListener('click', () => pickPlace(p));
      results.append(li);
    }
  } catch (err) {
    if (err.name !== 'AbortError') results.innerHTML = `<li class="muted">${escapeHtml(err.message)}</li>`;
  }
});

function pickPlace(p) {
  results.innerHTML = '';
  const outside = outsideOf(p.geojson);
  region = outside ? { name: p.name, outside, inside: p.geojson, country: p.country } : null;
  renderRegion();
  const [w, so, e, n] = p.bbox;
  map.fitBounds([[w, so], [e, n]], { padding: 50, duration: 0, maxZoom: 14 });
  applySettings('outside');
}

function renderRegion() {
  const box = $('#region');
  box.hidden = !region;
  if (!region) return;
  $('#region-name').textContent = region.name;
  for (const r of box.querySelectorAll('input[name=outside]')) r.checked = r.value === s.outside;
}
$('#region').addEventListener('change', (e) => {
  if (e.target.name === 'outside') { s.outside = e.target.value; applySettings('outside'); }
});
$('#clear-region').addEventListener('click', () => { region = null; renderRegion(); applySettings('outside'); });
renderRegion();

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---- Export -----------------------------------------------------------------------------
$('#export').addEventListener('click', async () => {
  const btn = $('#export'), status = $('#export-status');
  btn.disabled = true;
  try {
    await exportPNG({
      maplibregl, map, style: style(), s, t: theme(),
      cssW: stage.clientWidth, cssH: stage.clientHeight, longSide: s.longSide,
      onStatus: (m) => (status.textContent = m),
      territories: shownTerritories(),
    });
    status.textContent = 'Saved ✓';
  } catch (err) {
    console.error(err);
    status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

$('#reset').addEventListener('click', () => {
  Object.assign(s, DEFAULTS);
  buildControls();
  applySettings();
});

map.once('load', () => redrawStatic());
redrawStatic();

// ---- Territories ---------------------------------------------------------------------------
let tool = 'pan';
const sketch = $('#sketch');

function onTerritoriesChanged(what) {
  if (what === 'geometry') {
    recomputeTerritories();
    map.setStyle(style());
  }
  renderTerritoryList();
  if (s.legend) redrawStatic();
}

function onLandChanged() {
  recomputeLand();
  recomputeTerritories();
  map.setStyle(style());
  glyphsDirty = true;
  map.triggerRepaint();
}

function setTool(t) {
  tool = t;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
  const drawing = t !== 'pan';
  drawing ? map.dragPan.disable() : map.dragPan.enable();
  drawing ? map.doubleClickZoom.disable() : map.doubleClickZoom.enable();
  map.getCanvasContainer().style.cursor = drawing ? 'crosshair' : '';
  const hints = {
    pan: ['Drag to move the map. Pick a tool to draw.', ''],
    raise: ['Hold the mouse and draw a loop: it becomes new land of the chosen biome. Touching land joins it; in the sea it makes an island. Scroll to zoom, Esc cancels.', ''],
    sink: ['Draw a loop to turn land into sea: bays, lakes, straits. Scroll to zoom, Esc cancels.', ''],
    paint: ['', 'Hold the mouse and draw a loop: the inside joins the selected territory. Scroll to zoom, Esc cancels.'],
    erase: ['', 'Draw a loop around what to remove from the territories.'],
  }[t];
  $('#land-hint').textContent = hints[0];
  $('#tool-hint').textContent = hints[1];
}

function renderTerritoryList() {
  const ul = $('#terr-list');
  ul.innerHTML = '';
  if (!terr.list.length) {
    ul.innerHTML = '<li class="muted">No territories yet. Add one, or import real subdivisions.</li>';
  }
  for (const t of terr.list) {
    const li = document.createElement('li');
    li.className = t.id === terr.activeId ? 'active' : '';
    li.innerHTML = `
      <input type="color" value="${t.color}" title="Colour">
      <input type="text" value="${escapeHtml(t.name)}" aria-label="Name">
      <button type="button" class="eye" title="${t.visible ? 'Hide' : 'Show'}">${t.visible ? '👁' : '◌'}</button>
      <button type="button" class="del" title="Delete">×</button>`;
    li.addEventListener('click', (e) => {
      if (e.target.closest('button,input[type=color]')) return;
      terr.activeId = t.id;
      terr.save();
      renderTerritoryList();
      if (tool === 'pan') setTool('paint');
    });
    const [color, name] = li.querySelectorAll('input');
    color.addEventListener('input', () => terr.update(t.id, { color: color.value }));
    name.addEventListener('change', () => terr.update(t.id, { name: name.value.trim() || t.name }));
    name.addEventListener('focus', () => { terr.activeId = t.id; terr.save(); ul.querySelectorAll('li').forEach((x) => x.classList.toggle('active', x === li)); });
    li.querySelector('.eye').addEventListener('click', () => terr.update(t.id, { visible: !t.visible }));
    li.querySelector('.del').addEventListener('click', () => terr.remove(t.id));
    ul.append(li);
  }
}

attachLasso(map, sketch, () => tool, (mode, ring) => {
  if (mode === 'paint') terr.paint(ring, s.terrExclusive);
  else if (mode === 'erase') terr.erase(ring);
  else if (mode === 'raise') land.raise(ring, $('#land-biome').value);
  else if (mode === 'sink') land.sink(ring);
});

for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
for (const b of document.querySelectorAll('.undo')) b.addEventListener('click', () => journal.undo());
$('#land-biome').innerHTML = LAND_BIOMES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
$('#land-biome').value = localStorage.getItem('mapforge.landBiome') || 'grassland';
$('#land-biome').addEventListener('change', (e) => {
  localStorage.setItem('mapforge.landBiome', e.target.value);
  setTool('raise');
});
$('#land-clear').addEventListener('click', () => { if (confirm('Remove all raised and sunk land?')) land.clear(); });
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.target.closest('input,select,textarea')) {
    e.preventDefault();
    journal.undo();
  }
});
$('#terr-add').addEventListener('click', () => { terr.add(); setTool('paint'); });
$('#terr-clear').addEventListener('click', () => { if (confirm('Delete all territories?')) terr.clear(); });

$('#terr-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(terr.toGeoJSON())], { type: 'application/geo+json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'territories.geojson';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$('#terr-import').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    terr.load(JSON.parse(await file.text()));
  } catch (err) {
    $('#terr-status').textContent = `Could not read that file: ${err.message}`;
  }
});

$('#terr-real').addEventListener('click', async () => {
  const status = $('#terr-status');
  const btn = $('#terr-real');
  btn.disabled = true;
  try {
    let country = region?.country;
    if (!country) {
      status.textContent = 'Finding the country…';
      const c = map.getCenter();
      country = await countryAt(c.lng, c.lat);
      if (!country) throw new Error('No country here: move the map over land.');
    }
    const level = $('#terr-level').value;
    status.textContent = 'Downloading subdivisions…';
    const b = map.getBounds();
    const useRegion = region?.inside && s.outside !== 'show';
    const { features, licence } = await fetchSubdivisions(country, level, {
      clip: useRegion ? region.inside : null,
      bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()],
    });
    if (!features.length) throw new Error('No subdivisions found here. Try the other level.');
    if (terr.list.length && !confirm(`Replace your ${terr.list.length} territories with ${features.length} real subdivisions? (Undo works.)`)) {
      status.textContent = '';
      return;
    }
    terr.load({ type: 'FeatureCollection', features });
    status.textContent = `${features.length} subdivisions from geoBoundaries (${licence}).`;
  } catch (err) {
    console.error(err);
    status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

renderTerritoryList();
setTool('pan');
window.__appReady = true;
