import { THEMES } from './themes.js';
import { buildStyle } from './style.js';
import { registerBiomeProtocol } from './landcover.js';
import { drawGlyphs } from './glyphs.js';
import { drawDeco, drawPaper } from './deco.js';
import { exportPNG, setWobble } from './export.js';
import { searchPlaces, outsideOf } from './geocode.js';
import { viewOf } from './geo.js';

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

const STYLE_KEYS = new Set(['theme', 'merge', 'crisp', 'mountainZone', 'elevScale', 'relief', 'rivers', 'ripples', 'borders', 'trails', 'outside']);

const saved = JSON.parse(localStorage.getItem('mapforge.settings') || '{}');
const s = { ...DEFAULTS, ...saved };
let region = null; // { name, outside: GeoJSON feature }
try { region = JSON.parse(localStorage.getItem('mapforge.region') || 'null'); } catch { region = null; }

const save = () => {
  localStorage.setItem('mapforge.settings', JSON.stringify(s));
  try { localStorage.setItem('mapforge.region', JSON.stringify(region)); } catch { /* too big: not kept */ }
};
const theme = () => THEMES[s.theme] || THEMES.parchment;
const style = () => buildStyle(theme(), s.theme, s, region?.outside);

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
  for (const c of [glyphCanvas, decoCanvas, paperCanvas]) {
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
  drawDeco(d, w, h, s, theme());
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
  region = outside ? { name: p.name, outside } : null;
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
