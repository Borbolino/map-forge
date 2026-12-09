// Polygon helpers shared by land editing and territories. Geometries are MultiPolygon
// coordinate arrays ([[ring, ...holes], ...]) in [lng, lat].
import polygonClipping from 'https://esm.sh/polygon-clipping@0.15.7';

export const WORLD = [[[[-180, -85.05], [180, -85.05], [180, 85.05], [-180, 85.05], [-180, -85.05]]]];

export const union = (a, b) => (!a.length ? (b.length ? polygonClipping.union(b) : []) : !b.length ? a : polygonClipping.union(a, b));
export const difference = (a, b) => (!a.length ? [] : !b.length ? a : polygonClipping.difference(a, b));
export const intersection = (a, b) => (!a.length || !b.length ? [] : polygonClipping.intersection(a, b));

export function closeRing(ring) {
  const r = ring.slice();
  const [a, b] = [r[0], r[r.length - 1]];
  if (a[0] !== b[0] || a[1] !== b[1]) r.push(a);
  return r;
}

/** Polygon/MultiPolygon GeoJSON geometry → MultiPolygon coordinates. */
export function polysOf(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function signedArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return a;
}
/** Winding control: MapLibre's line-offset side depends on it (ripples must face the sea). */
export function orient(ring, positive) {
  return signedArea(ring) > 0 === positive ? ring : ring.slice().reverse();
}
/** Orients rings so that positive line-offsets point out of `polys` when `outward`, into them otherwise. */
export function orientAll(polys, outward) {
  return polys.map((p) => p.map((ring, i) => orient(ring, i === 0 ? outward : !outward)));
}

export function bbox(polys) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of polys) for (const [x, y] of p[0]) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  return [w, s, e, n];
}

/** Even-odd point-in-polygon over every ring of a MultiPolygon. */
export function contains(polys, x, y) {
  let inside = false;
  for (const p of polys) {
    for (const ring of p) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
  }
  return inside;
}

/**
 * The outline of `polys`, as lines, keeping only the parts inside `clip`.
 * Segments are subdivided so the cut follows the clip boundary closely.
 */
export function outlineInside(polys, clip) {
  if (!polys.length || !clip.length) return [];
  const [cw, cs, ce, cn] = bbox(clip);
  const step = Math.max(ce - cw, cn - cs) / 1500;
  const lines = [];
  for (const p of polys) {
    for (const ring of p) {
      let run = [];
      const flush = () => { if (run.length > 1) lines.push(run); run = []; };
      for (let i = 1; i < ring.length; i++) {
        const [x0, y0] = ring[i - 1], [x1, y1] = ring[i];
        if (Math.max(x0, x1) < cw || Math.min(x0, x1) > ce || Math.max(y0, y1) < cs || Math.min(y0, y1) > cn) { flush(); continue; }
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
        for (let k = i === 1 || !run.length ? 0 : 1; k <= n; k++) {
          const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
          if (contains(clip, x, y)) run.push([x, y]);
          else flush();
        }
      }
      flush();
    }
  }
  return lines;
}
