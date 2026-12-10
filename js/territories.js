// Territories: coloured areas painted freely by the user (lasso add / erase), or imported
// from real administrative subdivisions (geoBoundaries), then edited like any other.
import polygonClipping from 'https://esm.sh/polygon-clipping@0.15.7';
import { iso3 } from './iso.js';
import { union, difference, closeRing } from './geom.js';

export const PALETTE = [
  '#c0504d', '#4f81bd', '#9bbb59', '#8064a2', '#f79646', '#4bacc6',
  '#d4a72c', '#7f6046', '#d16ba5', '#2e8b57', '#a33b3b', '#5f9ea0',
];

const STORE = 'mapforge.territories';

export class Territories {
  constructor(journal, onChange) {
    this.journal = journal;
    this.onChange = onChange; // (what: 'geometry' | 'meta') => void
    this.list = [];
    this.activeId = null;
    this.history = [];
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (saved) { this.list = saved.list || []; this.activeId = saved.activeId ?? null; }
    } catch { /* ignore */ }
    if (!this.active() && this.list.length) this.activeId = this.list[0].id;
  }

  active() {
    return this.list.find((t) => t.id === this.activeId) || null;
  }

  save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ list: this.list, activeId: this.activeId }));
    } catch { /* too big for localStorage: kept for this session only */ }
  }

  snapshot() {
    this.history.push(JSON.stringify({ list: this.list, activeId: this.activeId }));
    if (this.history.length > 40) this.history.shift();
    this.journal.push(this);
  }

  /** Restores the last snapshot. Returns false when there is nothing to undo. */
  undo(notify = true) {
    const prev = this.history.pop();
    if (!prev) return false;
    const p = JSON.parse(prev);
    this.list = p.list;
    this.activeId = p.activeId;
    if (notify) this.changed('geometry');
    return true;
  }

  /** Runs a geometry edit as one undo step; a failed edit leaves everything as it was. */
  edit(fn) {
    this.snapshot();
    try {
      fn();
    } catch (e) {
      console.warn('territory edit failed', e);
      this.undo(false);
      this.journal.drop(this);
      return;
    }
    this.changed('geometry');
  }

  changed(what) {
    this.save();
    this.onChange(what);
  }

  nextColor() {
    const used = new Set(this.list.map((t) => t.color));
    return PALETTE.find((c) => !used.has(c)) || PALETTE[this.list.length % PALETTE.length];
  }

  add(name, color = this.nextColor(), geom = []) {
    this.snapshot();
    const id = Math.max(0, ...this.list.map((t) => t.id)) + 1;
    this.list.push({ id, name: name || `Territory ${id}`, color, visible: true, geom });
    this.activeId = id;
    this.changed('geometry');
    return id;
  }

  remove(id) {
    this.snapshot();
    this.list = this.list.filter((t) => t.id !== id);
    if (this.activeId === id) this.activeId = this.list[0]?.id ?? null;
    this.changed('geometry');
  }

  clear() {
    if (!this.list.length) return;
    this.snapshot();
    this.list = [];
    this.activeId = null;
    this.changed('geometry');
  }

  update(id, props) {
    const t = this.list.find((x) => x.id === id);
    if (!t) return;
    Object.assign(t, props);
    this.changed(props.color !== undefined || props.visible !== undefined ? 'geometry' : 'meta');
  }

  /** Lasso polygon ([[lng,lat],...]) added to the active territory. */
  paint(ring, exclusive) {
    if (!this.active()) this.add();
    const t = this.active();
    const poly = [closeRing(ring)];
    this.edit(() => {
      t.geom = union(t.geom, poly);
      if (exclusive) for (const o of this.list) if (o !== t) o.geom = difference(o.geom, poly);
    });
  }

  /** Lasso polygon removed from every visible territory. */
  erase(ring) {
    const poly = [closeRing(ring)];
    this.edit(() => {
      for (const t of this.list) if (t.visible) t.geom = difference(t.geom, poly);
    });
  }

  /** GeoJSON for the map, one feature per territory. */
  featureCollection() {
    return {
      type: 'FeatureCollection',
      features: this.list
        .filter((t) => t.visible && t.geom.length)
        .map((t) => ({
          type: 'Feature',
          properties: { name: t.name, color: t.color, edge: mix(t.color, '#1e1a16', 0.45) },
          geometry: { type: 'MultiPolygon', coordinates: t.geom },
        })),
    };
  }

  toGeoJSON() {
    return {
      type: 'FeatureCollection',
      features: this.list.filter((t) => t.geom.length).map((t) => ({
        type: 'Feature',
        properties: { name: t.name, color: t.color },
        geometry: { type: 'MultiPolygon', coordinates: t.geom },
      })),
    };
  }

  /** Replaces all territories with the features of a GeoJSON FeatureCollection. */
  load(fc, nameKey = 'name') {
    this.snapshot();
    this.list = [];
    let id = 0;
    for (const f of fc.features || []) {
      const g = f.geometry;
      const geom = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : null;
      if (!geom) continue;
      id++;
      this.list.push({
        id,
        name: f.properties?.[nameKey] || f.properties?.name || `Territory ${id}`,
        color: f.properties?.color || PALETTE[(id - 1) % PALETTE.length],
        visible: true,
        geom,
      });
    }
    this.activeId = this.list[0]?.id ?? null;
    this.changed('geometry');
  }
}

function mix(a, b, k) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (p, s) => (p >> s) & 255;
  const c = [16, 8, 0].map((s) => Math.round(ch(pa, s) * (1 - k) + ch(pb, s) * k));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// ---- Real subdivisions (geoBoundaries, CC BY 4.0 for most countries) -------------------

/** Country (alpha-2) at a point, via Nominatim reverse geocoding. */
export async function countryAt(lng, lat) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=3&lat=${lat}&lon=${lng}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Reverse geocoding failed (${res.status})`);
  const j = await res.json();
  return j.address?.country_code || null;
}

/**
 * Fetches subdivisions of a country at a level (ADM1/ADM2/ADM3), clipped to `clip`
 * (a GeoJSON Polygon/MultiPolygon geometry) or filtered to a bbox, and coloured so
 * that neighbours differ.
 */
export async function fetchSubdivisions(alpha2, level, { clip, bbox } = {}) {
  const code = iso3(alpha2);
  if (!code) throw new Error(`Unknown country code "${alpha2}"`);
  const meta = await fetch(`https://www.geoboundaries.org/api/current/gbOpen/${code}/${level}/`);
  if (!meta.ok) throw new Error(`No ${level} subdivisions available for ${code}`);
  const info = await meta.json();
  const res = await fetch(info.simplifiedGeometryGeoJSON || info.gjDownloadURL);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const fc = await res.json();

  const clipGeom = clip?.type === 'Polygon' ? [clip.coordinates] : clip?.type === 'MultiPolygon' ? clip.coordinates : null;
  const out = [];
  for (const f of fc.features) {
    const g = f.geometry;
    let geom = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : null;
    if (!geom) continue;
    if (clipGeom) {
      const own = area(geom);
      try { geom = polygonClipping.intersection(geom, clipGeom); } catch { continue; }
      // Drop slivers caused by slightly different border data.
      if (!geom.length || area(geom) < own * 0.08) continue;
    } else if (bbox) {
      const [w, s, e, n] = bounds(geom);
      if (e < bbox[0] || w > bbox[2] || n < bbox[1] || s > bbox[3]) continue;
    }
    out.push({ name: f.properties.shapeName, geom });
  }
  colourByNeighbours(out);
  return {
    licence: info.boundaryLicense,
    features: out.map((t) => ({ type: 'Feature', properties: { name: t.name, color: t.color }, geometry: { type: 'MultiPolygon', coordinates: t.geom } })),
  };
}

function bounds(geom) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of geom) for (const [x, y] of p[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [w, s, e, n];
}

function area(geom) {
  let a = 0;
  for (const p of geom) {
    p.forEach((ring, i) => {
      let r = 0;
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) r += (ring[j][0] - ring[k][0]) * (ring[j][1] + ring[k][1]);
      a += (i ? -1 : 1) * Math.abs(r / 2);
    });
  }
  return a;
}

/** Greedy graph colouring: areas with vertices close to each other count as neighbours. */
function colourByNeighbours(items) {
  const bb = items.map((t) => bounds(t.geom));
  const span = Math.max(...bb.map(([w, s, e, n]) => Math.max(e - w, n - s)), 1e-6);
  const eps = span * 0.01;
  const cells = items.map((t) => {
    const set = new Set();
    for (const p of t.geom) for (const [x, y] of p[0]) set.add(`${Math.round(x / eps)},${Math.round(y / eps)}`);
    return set;
  });
  const adj = items.map(() => new Set());
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const [a, b] = [bb[i], bb[j]];
      if (a[2] + eps < b[0] || b[2] + eps < a[0] || a[3] + eps < b[1] || b[3] + eps < a[1]) continue;
      const [small, big] = cells[i].size < cells[j].size ? [cells[i], cells[j]] : [cells[j], cells[i]];
      outer: for (const c of small) {
        const [cx, cy] = c.split(',').map(Number);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          if (big.has(`${cx + dx},${cy + dy}`)) { adj[i].add(j); adj[j].add(i); break outer; }
        }
      }
    }
  }
  // Most-constrained first; among the free colours pick the least used, for variety.
  const order = items.map((_, i) => i).sort((a, b) => adj[b].size - adj[a].size);
  const colour = new Array(items.length);
  const uses = new Array(PALETTE.length).fill(0);
  for (const i of order) {
    const taken = new Set([...adj[i]].map((j) => colour[j]));
    let best = -1;
    for (let c = 0; c < PALETTE.length; c++) if (!taken.has(c) && (best < 0 || uses[c] < uses[best])) best = c;
    colour[i] = best < 0 ? i % PALETTE.length : best;
    uses[colour[i]]++;
  }
  items.forEach((t, i) => (t.color = PALETTE[colour[i]]));
}

// ---- Lasso drawing on the map ------------------------------------------------------------

/**
 * Mouse/touch lasso. `getMode()` returns 'pan' | 'paint' | 'erase'; `onLasso(mode, ring)`
 * receives the closed shape in [lng, lat]. A preview is drawn on `sketch` (a canvas).
 */
export function attachLasso(map, sketch, getMode, onLasso) {
  const el = map.getCanvasContainer();
  let pts = null;
  let mode = null;

  const local = (e) => {
    const r = el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const draw = () => {
    const dpr = window.devicePixelRatio || 1;
    const g = sketch.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, sketch.width, sketch.height);
    if (!pts || pts.length < 2) return;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = mode === 'erase' ? 'rgba(255,255,255,0.35)' : 'rgba(60,40,20,0.18)';
    g.fill();
    g.setLineDash([6, 4]);
    g.lineWidth = 2;
    g.strokeStyle = mode === 'erase' ? '#b0301f' : '#2a1a10';
    g.stroke();
  };

  el.addEventListener('pointerdown', (e) => {
    const m = getMode();
    if (m === 'pan' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    mode = m;
    pts = [local(e)];
  }, true);
  el.addEventListener('pointermove', (e) => {
    if (!pts) return;
    const p = local(e);
    const last = pts[pts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= 3) { pts.push(p); draw(); }
  });
  const finish = (cancel) => {
    if (!pts) return;
    const ring = pts;
    pts = null;
    // Resizing resets the backing store: some browsers otherwise keep showing the old preview.
    sketch.width = sketch.width;
    if (cancel || ring.length < 3) return;
    onLasso(mode, ring.map((p) => {
      const ll = map.unproject(p);
      return [ll.lng, ll.lat];
    }));
  };
  el.addEventListener('pointerup', () => finish(false));
  el.addEventListener('pointercancel', () => finish(true));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(true); });
}
