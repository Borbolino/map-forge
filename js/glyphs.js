// Hand-drawn map symbols (mountains, hills, trees, marshes, dunes, towns, waves)
// placed on the real terrain. Placement is anchored to the world, so symbols stay put
// while panning, and it is seeded, so the same seed always draws the same map.
import { viewOf, lngLatToWorld, metresPerPx, TileSampler } from './geo.js';
import { demTile, demTileZoom } from './dem.js';
import { biomeTile, lcTileZoom, B } from './landcover.js';
import { elevationBands } from './style.js';
import { hash } from './rng.js';
import { LAND_BIOMES } from './land.js';

const CUSTOM_BIOME = {
  grassland: B.grassland, forest: B.forest, farmland: B.farmland, wetland: B.wetland,
  barren: B.barren, ice: B.ice, settlement: B.settlement, mountain: 'mountain',
};

/** Rasterise the rendered polygons of some layers into a low-res mask. */
function polygonMask(map, view, layerIds, keep = () => true) {
  const ids = layerIds.filter((id) => map.getLayer(id));
  if (!ids.length) return null;
  const S = 0.5;
  const mw = Math.ceil(view.w * S), mh = Math.ceil(view.h * S);
  const c = new OffscreenCanvas(mw, mh);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000';
  const ring = (coords) => {
    coords.forEach(([lng, lat], i) => {
      const [x, y] = lngLatToWorld(lng, lat, view.Z);
      const px = (x - view.ox) * S, py = (y - view.oy) * S;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    });
    g.closePath();
  };
  for (const f of map.queryRenderedFeatures({ layers: ids })) {
    if (!keep(f)) continue;
    const geom = f.geometry;
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    for (const p of polys) {
      g.beginPath();
      p.forEach(ring);
      g.fill('evenodd');
    }
  }
  const d = g.getImageData(0, 0, mw, mh).data;
  return (x, y) => {
    const ix = Math.floor(x * S), iy = Math.floor(y * S);
    if (ix < 0 || iy < 0 || ix >= mw || iy >= mh) return false;
    return d[(iy * mw + ix) * 4 + 3] > 100;
  };
}

/** Jittered grid in world space; calls fn(x, y, r1, r2, r3) with screen coords. */
function scatter(view, spacing, seed, salt, fn) {
  const m = spacing * 2;
  const gx0 = Math.floor((view.ox - m) / spacing), gx1 = Math.ceil((view.ox + view.w + m) / spacing);
  const gy0 = Math.floor((view.oy - m) / spacing), gy1 = Math.ceil((view.oy + view.h + m) / spacing);
  for (let gy = gy0; gy <= gy1; gy++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      const r1 = hash(gx, gy, seed, salt), r2 = hash(gy, gx, seed, salt + 7), r3 = hash(gx, gy, salt, seed + 3);
      fn((gx + 0.1 + 0.8 * r1) * spacing - view.ox, (gy + 0.1 + 0.8 * r2) * spacing - view.oy, r1, r2, r3);
    }
  }
}

/**
 * Collects and draws symbols for the map's current view onto ctx (already scaled to CSS px).
 * Returns false if `isStale()` became true while data was loading.
 */
export async function drawGlyphs(ctx, map, s, t, isStale = () => false) {
  const view = viewOf(map);
  const dem = new TileSampler(view, demTileZoom(view.Z), demTile);
  const lc = new TileSampler(view, lcTileZoom(view.Z), (z, x, y) => biomeTile(z, x, y, s.merge));
  await Promise.all([s.mountains ? dem.load() : null, lc.load()]);
  if (isStale()) return false;

  const sea = map.getLayer('region-mask') && s.outside === 'sea';
  const water = polygonMask(map, view, ['water', ...(sea ? ['region-mask'] : [])]);
  const blocked = polygonMask(map, view, ['region-mask']);
  const sunk = polygonMask(map, view, ['sunk-fill']);
  // Raised land: one mask per biome painted by the user; it overrides the real data beneath.
  const raised = LAND_BIOMES.map(([b]) => [b, polygonMask(map, view, ['land-fill'], (f) => f.properties.biome === b)])
    .filter(([, m]) => m);
  const custom = (x, y) => {
    for (const [b, m] of raised) if (m(x, y)) return b;
    return null;
  };
  const isWater = (x, y) => {
    if (custom(x, y)) return false;
    if (sunk && sunk(x, y)) return true;
    return (water ? water(x, y) : false) || lc.at(x, y) === B.water;
  };
  const free = (x, y) => !(blocked && blocked(x, y)) && !isWater(x, y);
  const biomeAt = (x, y) => {
    const c = custom(x, y);
    return c ? CUSTOM_BIOME[c] : lc.at(x, y);
  };

  const items = [];
  const ss = s.symbolSize;
  const E = elevationBands(s);
  const mpp = metresPerPx(view);

  if (s.mountains) {
    const sp = 25 * ss;
    scatter(view, sp, s.seed, 11, (x, y, r1, r2, r3) => {
      if (!free(x, y)) return;
      // The symbol's whole base must sit on land.
      if (!free(x - sp * 0.6, y) || !free(x + sp * 0.6, y) || !free(x, y - sp * 0.8)) return;
      // Leave gaps so ranges read as ranges, not a wall.
      if (hash(Math.round(x + view.ox), Math.round(y + view.oy), s.seed, 99) < 0.22) return;
      // Raised land has no real elevation: its biome decides (only "Mountains" gets peaks).
      const c = custom(x, y);
      if (c) {
        if (c === 'mountain') items.push({ type: 'mountain', x, y, size: sp * (0.85 + 0.5 * r3), snow: r2 > 0.75, r: r1 });
        return;
      }
      const e = dem.at(x, y);
      if (e === undefined || e < E.hill) return;
      const d = sp * 0.7;
      const n = [dem.at(x - d, y), dem.at(x + d, y), dem.at(x, y - d), dem.at(x, y + d), e].filter((v) => v !== undefined);
      const relief = Math.max(...n) - Math.min(...n);
      // Relief needed grows a little as we zoom in (fewer metres per pixel).
      const need = Math.min(120, 25 + mpp * 0.6) * s.elevScale;
      if (e >= E.mountain && relief > need) {
        const k = Math.min(1, (e - E.mountain) / (E.peak * 1.4 - E.mountain));
        items.push({ type: 'mountain', x, y, size: sp * (0.75 + 0.75 * k) * (0.8 + 0.4 * r3), snow: e >= E.peak, r: r1 });
      } else if (relief > need * 0.4 && r3 < 0.7) {
        items.push({ type: 'hill', x, y, size: sp * 0.8 * (0.8 + 0.4 * r3), r: r2 });
      }
    });
  }

  const byBiome = (biome, spacing, salt, chance, make) =>
    scatter(view, spacing * ss, s.seed, salt, (x, y, r1, r2, r3) => {
      if (r3 > chance || biomeAt(x, y) !== biome || !free(x, y)) return;
      items.push(make(x, y, r1, r2));
    });

  if (s.forestSymbols) {
    byBiome(B.forest, 9, 21, 0.92, (x, y, r1) => {
      const e = s.mountains && !custom(x, y) ? dem.at(x, y) : 0;
      return { type: 'tree', x, y, size: 8 * ss * (0.8 + 0.4 * r1), conifer: (e ?? 0) > E.hill || r1 < 0.15 };
    });
  }
  if (s.biomeSymbols) {
    byBiome(B.wetland, 15, 31, 0.8, (x, y, r1) => ({ type: 'marsh', x, y, size: 9 * ss * (0.8 + 0.4 * r1) }));
    byBiome(B.barren, 17, 41, 0.75, (x, y, r1) => ({ type: 'dune', x, y, size: 10 * ss * (0.8 + 0.4 * r1) }));
    byBiome(B.grassland, 22, 51, 0.35, (x, y, r1) => ({ type: 'grass', x, y, size: 6 * ss * (0.8 + 0.4 * r1) }));
    byBiome(B.farmland, 20, 61, 0.45, (x, y, r1) => ({ type: 'field', x, y, size: 8 * ss * (0.8 + 0.4 * r1), r: r1 }));
  }
  if (s.towns) {
    byBiome(B.settlement, 30, 71, 0.9, (x, y, r1, r2) => ({ type: 'town', x, y, size: 9 * ss * (0.85 + 0.3 * r1), r: r2 }));
  }
  if (s.waves) {
    const sp = 55 * ss;
    scatter(view, sp, s.seed, 81, (x, y, r1, r2, r3) => {
      if (r3 > 0.6) return;
      const d = 16 * ss;
      const wet = (px, py) => isWater(px, py) || (sea && blocked && blocked(px, py));
      if (wet(x, y) && wet(x - d, y) && wet(x + d, y) && wet(x, y - d) && wet(x, y + d)) {
        items.push({ type: 'wave', x, y, size: 10 * ss * (0.8 + 0.4 * r1) });
      }
    });
  }

  if (isStale()) return false;
  items.sort((a, b) => a.y - b.y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const it of items) DRAW[it.type](ctx, it, t);
  return true;
}

const DRAW = {
  mountain(g, { x, y, size, snow, r }, t) {
    const hw = size * 0.62, h = size;
    const px = x + (r - 0.5) * size * 0.25, py = y - h;
    g.beginPath();
    g.moveTo(x - hw, y);
    g.quadraticCurveTo(x - hw * 0.45, y - h * 0.5, px, py);
    g.quadraticCurveTo(x + hw * 0.4, y - h * 0.45, x + hw, y);
    g.closePath();
    g.fillStyle = t.mtnFill;
    g.fill();
    // Shadowed east face
    g.beginPath();
    g.moveTo(px, py);
    g.quadraticCurveTo(x + hw * 0.4, y - h * 0.45, x + hw, y);
    g.lineTo(x + hw * 0.05, y);
    g.quadraticCurveTo(px + hw * 0.05, y - h * 0.45, px, py);
    g.fillStyle = t.mtnShade;
    g.fill();
    if (snow) {
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px - hw * 0.28, py + h * 0.3);
      g.lineTo(px - hw * 0.08, py + h * 0.24);
      g.lineTo(px + hw * 0.05, py + h * 0.33);
      g.lineTo(px + hw * 0.22, py + h * 0.26);
      g.closePath();
      g.fillStyle = t.snow;
      g.fill();
    }
    g.beginPath();
    g.moveTo(x - hw, y);
    g.quadraticCurveTo(x - hw * 0.45, y - h * 0.5, px, py);
    g.quadraticCurveTo(x + hw * 0.4, y - h * 0.45, x + hw, y);
    g.strokeStyle = t.ink;
    g.lineWidth = Math.max(0.8, size * 0.055);
    g.stroke();
    // Hatching on the shadow side
    g.lineWidth = Math.max(0.5, size * 0.03);
    g.beginPath();
    for (let i = 1; i <= 3; i++) {
      const f = i / 4.2;
      const sx = px + (x + hw - px) * f, sy = py + (y - py) * f * 0.9;
      g.moveTo(sx, sy);
      g.lineTo(sx - hw * 0.25, sy + h * 0.18);
    }
    g.stroke();
  },
  hill(g, { x, y, size, r }, t) {
    const w = size * 0.7, h = size * 0.45;
    g.beginPath();
    g.moveTo(x - w, y);
    g.bezierCurveTo(x - w * 0.6, y - h * 1.3, x + w * 0.5, y - h * 1.3, x + w, y);
    g.closePath();
    g.fillStyle = t.mtnFill;
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 1;
    g.beginPath();
    g.moveTo(x - w, y);
    g.bezierCurveTo(x - w * 0.6, y - h * 1.3, x + w * 0.5, y - h * 1.3, x + w, y);
    g.strokeStyle = t.ink;
    g.lineWidth = Math.max(0.7, size * 0.05);
    g.stroke();
    g.beginPath();
    g.moveTo(x + w * 0.35, y - h * 0.55);
    g.lineTo(x + w * 0.2, y - h * 0.1);
    g.moveTo(x + w * 0.6, y - h * 0.3);
    g.lineTo(x + w * 0.5, y);
    g.lineWidth = Math.max(0.5, size * 0.035);
    g.stroke();
  },
  tree(g, { x, y, size, conifer }, t) {
    g.strokeStyle = t.ink;
    g.lineWidth = Math.max(0.6, size * 0.08);
    if (conifer) {
      g.beginPath();
      g.moveTo(x, y - size);
      g.lineTo(x + size * 0.38, y - size * 0.15);
      g.lineTo(x - size * 0.38, y - size * 0.15);
      g.closePath();
      g.fillStyle = t.treeFill;
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(x, y - size * 0.15);
      g.lineTo(x, y);
      g.stroke();
    } else {
      const r = size * 0.36;
      g.beginPath();
      g.moveTo(x, y - size * 0.2);
      g.lineTo(x, y);
      g.stroke();
      g.beginPath();
      g.arc(x, y - size * 0.2 - r, r, 0, Math.PI * 2);
      g.fillStyle = t.treeFill;
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(x, y - size * 0.2 - r, r * 0.92, -0.2, Math.PI * 0.6);
      g.strokeStyle = t.treeShade;
      g.stroke();
    }
  },
  marsh(g, { x, y, size }, t) {
    g.strokeStyle = t.ink;
    g.lineWidth = Math.max(0.5, size * 0.07);
    g.beginPath();
    g.moveTo(x - size * 0.5, y);
    g.lineTo(x + size * 0.5, y);
    for (const dx of [-0.25, 0, 0.25]) {
      g.moveTo(x + dx * size, y - 1);
      g.lineTo(x + dx * size * 1.4, y - size * (dx ? 0.45 : 0.6));
    }
    g.moveTo(x - size * 0.3, y + size * 0.25);
    g.lineTo(x + size * 0.2, y + size * 0.25);
    g.stroke();
  },
  dune(g, { x, y, size }, t) {
    g.strokeStyle = t.ink;
    g.lineWidth = Math.max(0.5, size * 0.07);
    g.beginPath();
    g.moveTo(x - size * 0.5, y);
    g.quadraticCurveTo(x - size * 0.1, y - size * 0.45, x + size * 0.5, y);
    g.stroke();
    g.fillStyle = t.ink;
    for (const [dx, dy] of [[-0.3, 0.25], [0.15, 0.3], [0.4, 0.15]]) {
      g.beginPath();
      g.arc(x + dx * size, y + dy * size, Math.max(0.4, size * 0.04), 0, Math.PI * 2);
      g.fill();
    }
  },
  grass(g, { x, y, size }, t) {
    g.strokeStyle = t.ink;
    g.globalAlpha = 0.6;
    g.lineWidth = Math.max(0.5, size * 0.09);
    g.beginPath();
    g.moveTo(x - size * 0.35, y - size * 0.4);
    g.lineTo(x - size * 0.1, y);
    g.moveTo(x, y - size * 0.6);
    g.lineTo(x, y);
    g.moveTo(x + size * 0.35, y - size * 0.4);
    g.lineTo(x + size * 0.1, y);
    g.stroke();
    g.globalAlpha = 1;
  },
  field(g, { x, y, size, r }, t) {
    g.strokeStyle = t.ink;
    g.globalAlpha = 0.45;
    g.lineWidth = Math.max(0.5, size * 0.07);
    const a = r > 0.5 ? 0.35 : -0.35;
    g.beginPath();
    for (let i = -1; i <= 1; i++) {
      const ox = i * size * 0.28;
      g.moveTo(x + ox - size * 0.4, y - size * 0.4 * a);
      g.lineTo(x + ox + size * 0.4, y + size * 0.4 * a);
    }
    g.stroke();
    g.globalAlpha = 1;
  },
  town(g, { x, y, size, r }, t) {
    // A tiny cluster of houses around a tower: a map symbol, not building detail.
    const house = (hx, hy, w, h) => {
      g.beginPath();
      g.rect(hx - w / 2, hy - h, w, h);
      g.fillStyle = t.mtnFill;
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(hx - w * 0.65, hy - h);
      g.lineTo(hx, hy - h - w * 0.6);
      g.lineTo(hx + w * 0.65, hy - h);
      g.closePath();
      g.fillStyle = t.roof;
      g.fill();
      g.stroke();
    };
    g.strokeStyle = t.ink;
    g.lineWidth = Math.max(0.6, size * 0.06);
    const flip = r > 0.5 ? 1 : -1;
    house(x - flip * size * 0.45, y + size * 0.05, size * 0.45, size * 0.35);
    house(x, y, size * 0.32, size * 0.8);
    house(x + flip * size * 0.42, y + size * 0.12, size * 0.5, size * 0.38);
  },
  wave(g, { x, y, size }, t) {
    g.strokeStyle = t.ripple;
    g.globalAlpha = 0.6;
    g.lineWidth = Math.max(0.6, size * 0.08);
    g.beginPath();
    g.moveTo(x - size * 0.6, y);
    g.quadraticCurveTo(x - size * 0.3, y - size * 0.35, x, y);
    g.quadraticCurveTo(x + size * 0.3, y + size * 0.35, x + size * 0.6, y);
    g.stroke();
    g.globalAlpha = 1;
  },
};
