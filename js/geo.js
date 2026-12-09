// Web Mercator helpers. The map never rotates or tilts, so screen = world px - origin.
export const TILE = 512; // MapLibre world size at zoom 0, in CSS px

export function worldSize(z) {
  return TILE * 2 ** z;
}

export function lngLatToWorld(lng, lat, z) {
  const W = worldSize(z);
  const s = Math.sin((Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * W, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * W];
}

/** Where the map is: zoom, size in CSS px and the world px of its top-left corner. */
export function viewOf(map) {
  const el = map.getContainer();
  const w = el.clientWidth;
  const h = el.clientHeight;
  const Z = map.getZoom();
  const c = map.getCenter();
  const [cx, cy] = lngLatToWorld(c.lng, c.lat, Z);
  return { Z, w, h, ox: cx - w / 2, oy: cy - h / 2, lat: c.lat };
}

/** Metres per CSS px at the view's centre. */
export function metresPerPx(view) {
  return (40075016.686 * Math.cos((view.lat * Math.PI) / 180)) / worldSize(view.Z);
}

/**
 * Samples a raster tile pyramid (256 px tiles) at screen positions.
 * `getTile(z,x,y)` returns a Promise of a 256*256 typed array, or null.
 */
export class TileSampler {
  constructor(view, tz, getTile) {
    this.view = view;
    this.tz = tz;
    this.f = (2 ** tz * 256) / worldSize(view.Z); // tile px per CSS px
    this.n = 2 ** tz;
    this.getTile = getTile;
    this.tiles = new Map();
  }

  async load() {
    const { ox, oy, w, h } = this.view;
    const pad = 64;
    const x0 = Math.floor(((ox - pad) * this.f) / 256);
    const x1 = Math.floor(((ox + w + pad) * this.f) / 256);
    const y0 = Math.max(0, Math.floor(((oy - pad) * this.f) / 256));
    const y1 = Math.min(this.n - 1, Math.floor(((oy + h + pad) * this.f) / 256));
    const jobs = [];
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const wx = ((tx % this.n) + this.n) % this.n;
        jobs.push(
          this.getTile(this.tz, wx, ty).then(
            (d) => this.tiles.set(`${tx}/${ty}`, d),
            () => this.tiles.set(`${tx}/${ty}`, null),
          ),
        );
      }
    }
    await Promise.all(jobs);
  }

  /** Value at a screen position, or undefined when not loaded. */
  at(sx, sy) {
    const px = (this.view.ox + sx) * this.f;
    const py = (this.view.oy + sy) * this.f;
    const tx = Math.floor(px / 256);
    const ty = Math.floor(py / 256);
    const d = this.tiles.get(`${tx}/${ty}`);
    if (!d) return undefined;
    const ix = Math.min(255, Math.floor(px - tx * 256));
    const iy = Math.min(255, Math.floor(py - ty * 256));
    return d[iy * 256 + ix];
  }
}
