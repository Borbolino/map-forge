// Elevation from AWS Terrain Tiles (Terrarium encoding), used for mountain symbols.
export const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const cache = new Map();

export function demTile(z, x, y) {
  const key = `${z}/${x}/${y}`;
  let p = cache.get(key);
  if (!p) {
    if (cache.size > 400) cache.delete(cache.keys().next().value);
    p = (async () => {
      const res = await fetch(DEM_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y));
      if (!res.ok) throw new Error(`dem ${res.status}`);
      const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const c = new OffscreenCanvas(256, 256);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, 256, 256).data;
      const f = new Float32Array(256 * 256);
      for (let i = 0; i < f.length; i++) f[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
      return f;
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** DEM zoom giving roughly one elevation sample per 3–4 CSS px. */
export function demTileZoom(Z) {
  return Math.max(0, Math.min(12, Math.round(Z - 1)));
}
