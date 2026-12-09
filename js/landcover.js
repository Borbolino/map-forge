// Biomes from the Impact Observatory / Esri global 10 m land-cover map (CC BY 4.0).
// The service returns raw class codes; we merge them into clean regions with a
// majority filter, then recolour them with the theme's palette.
import { THEMES, hexToRgb } from './themes.js';

const SERVICE =
  'https://ic.imagery1.arcgis.com/arcgis/rest/services/Sentinel2_10m_LandCover/ImageServer/exportImage';
const TIME_2024 = '1704067200000,1735689599000';
export const LC_MAX_ZOOM = 14;
const BUF = 12; // extra pixels around each tile so the filter has no seams
const SIZE = 256 + 2 * BUF;
const HALF_WORLD = 20037508.342789244;

// Our biome ids (0 = unknown).
export const B = { unknown: 0, water: 1, forest: 2, wetland: 3, farmland: 4, settlement: 5, barren: 6, ice: 7, grassland: 8 };
const KEYS = ['grassland', 'water', 'forest', 'wetland', 'farmland', 'settlement', 'barren', 'ice', 'grassland'];
const FROM_CLASS = new Uint8Array(256); // service class → biome id
Object.entries({ 1: B.water, 2: B.forest, 4: B.wetland, 5: B.farmland, 7: B.settlement, 8: B.barren, 9: B.ice, 11: B.grassland, 253: B.water, 0: B.water })
  .forEach(([c, b]) => (FROM_CLASS[c] = b)); // 10 (clouds) stays unknown

const raw = new Map(); // "z/x/y" → Promise<Uint8Array SIZE*SIZE>
const smoothed = new Map(); // "z/x/y/s" → Promise<Uint8Array 256*256>

function remember(cache, key, make, max = 600) {
  let p = cache.get(key);
  if (!p) {
    if (cache.size > max) cache.delete(cache.keys().next().value);
    p = make();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

async function fetchRaw(z, x, y) {
  const ts = (2 * HALF_WORLD) / 2 ** z;
  const px = ts / 256;
  const minx = -HALF_WORLD + x * ts - BUF * px;
  const maxy = HALF_WORLD - y * ts + BUF * px;
  const bbox = [minx, maxy - ts - 2 * BUF * px, minx + ts + 2 * BUF * px, maxy].join(',');
  const url =
    `${SERVICE}?bbox=${bbox}&bboxSR=3857&imageSR=3857&size=${SIZE},${SIZE}&format=png&f=image` +
    `&time=${TIME_2024}&renderingRule=${encodeURIComponent('{"rasterFunction":"None"}')}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`land cover ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(SIZE, SIZE);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0, SIZE, SIZE);
  const d = g.getImageData(0, 0, SIZE, SIZE).data;
  const out = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < out.length; i++) out[i] = FROM_CLASS[d[i * 4]];
  return out;
}

/** Majority filter: each pixel takes the most common biome around it. */
function majority(src, size, r) {
  const dst = new Uint8Array(src.length);
  const counts = new Uint16Array(9);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      counts.fill(0);
      const y0 = Math.max(0, y - r), y1 = Math.min(size - 1, y + r);
      const x0 = Math.max(0, x - r), x1 = Math.min(size - 1, x + r);
      for (let yy = y0; yy <= y1; yy++) {
        const row = yy * size;
        for (let xx = x0; xx <= x1; xx++) counts[src[row + xx]]++;
      }
      let best = src[y * size + x], bc = 0;
      for (let k = 1; k < 9; k++) if (counts[k] > bc) { bc = counts[k]; best = k; }
      dst[y * size + x] = bc ? best : B.grassland;
    }
  }
  return dst;
}

/** 256×256 biome ids for a tile, merged with `merge` passes (0–3). */
export function biomeTile(z, x, y, merge) {
  return remember(smoothed, `${z}/${x}/${y}/${merge}`, async () => {
    let d = await remember(raw, `${z}/${x}/${y}`, () => fetchRaw(z, x, y));
    for (let i = 0; i < merge; i++) d = majority(d, SIZE, i === 0 ? 1 : 2);
    const out = new Uint8Array(256 * 256);
    for (let row = 0; row < 256; row++) out.set(d.subarray((row + BUF) * SIZE + BUF, (row + BUF) * SIZE + BUF + 256), row * 256);
    for (let i = 0; i < out.length; i++) if (!out[i]) out[i] = B.grassland;
    return out;
  });
}

/** Tile zoom MapLibre uses for a 256 px raster source at map zoom Z. */
export function lcTileZoom(Z) {
  return Math.max(0, Math.min(LC_MAX_ZOOM, Math.round(Z + 1)));
}

/** MapLibre protocol: biome://<theme>/<merge>/<z>/<x>/<y> → recoloured PNG tile. */
export function registerBiomeProtocol(maplibregl) {
  maplibregl.addProtocol('biome', async (params) => {
    const [theme, merge, z, x, y] = params.url.slice('biome://'.length).split('/');
    const t = THEMES[theme] || THEMES.parchment;
    const pal = KEYS.map((k) => hexToRgb(t[k]));
    const ids = await biomeTile(+z, +x, +y, +merge);
    const img = new ImageData(256, 256);
    for (let i = 0; i < ids.length; i++) {
      const c = pal[ids[i]];
      img.data[i * 4] = c[0];
      img.data[i * 4 + 1] = c[1];
      img.data[i * 4 + 2] = c[2];
      img.data[i * 4 + 3] = 255;
    }
    const c = new OffscreenCanvas(256, 256);
    c.getContext('2d').putImageData(img, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/png' });
    return { data: await blob.arrayBuffer() };
  });
}
