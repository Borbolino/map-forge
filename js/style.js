// Builds the MapLibre style: biome raster + relief + OSM water, rivers, borders and trails.
// No labels and no buildings: the map is meant to become a game world.
import { DEM_URL } from './dem.js';
import { LC_MAX_ZOOM } from './landcover.js';

export const OMT = 'omt';
const EMPTY = { type: 'FeatureCollection', features: [] };

/** Elevation thresholds (metres) after the elevation scale. */
export function elevationBands(s) {
  return { hill: 350 * s.elevScale, mountain: 1100 * s.elevScale, peak: 2800 * s.elevScale };
}

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/**
 * d: GeoJSON computed by the app: territories, mask (outside the isolated region), landFill
 * (raised land by biome), landCoast, sunk, terrLand / terrLandEdges (territories on raised land).
 */
export function buildStyle(t, themeId, s, d = {}) {
  const { territories } = d;
  const E = elevationBands(s);
  const layers = [
    { id: 'bg', type: 'background', paint: { 'background-color': t.grassland } },
    {
      id: 'biomes',
      type: 'raster',
      source: 'biomes',
      paint: { 'raster-fade-duration': 0, 'raster-resampling': s.crisp ? 'nearest' : 'linear' },
    },
  ];

  if (s.mountainZone) {
    layers.push({
      id: 'mountain-zone',
      type: 'color-relief',
      source: 'dem',
      paint: {
        'color-relief-opacity': 0.85,
        'color-relief-color': [
          'interpolate', ['linear'], ['elevation'],
          -500, 'rgba(0,0,0,0)',
          E.mountain - 1, 'rgba(0,0,0,0)',
          E.mountain, rgba(t.mountain, 1),
          E.peak - 1, rgba(t.mountain, 1),
          E.peak, rgba(t.peak, 1),
          9000, rgba(t.peak, 1),
        ],
      },
    });
  }

  if (s.relief > 0) {
    layers.push({
      id: 'relief',
      type: 'hillshade',
      source: 'dem',
      paint: {
        'hillshade-shadow-color': t.shadow,
        'hillshade-highlight-color': t.highlight,
        'hillshade-accent-color': t.shadow,
        'hillshade-exaggeration': s.relief,
        'hillshade-illumination-direction': 315,
      },
    });
  }

  // Territories sit under the water, so seas and lakes stay clean.
  if (territories) {
    layers.push({
      id: 'terr-fill',
      type: 'fill',
      source: 'territories',
      paint: { 'fill-color': ['get', 'color'], 'fill-opacity': s.terrOpacity },
    });
    if (s.terrBorder === 'glow') {
      layers.push({
        id: 'terr-glow',
        type: 'line',
        source: 'territories',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 8, 'line-offset': 4, 'line-blur': 3, 'line-opacity': 0.75 },
      });
    }
    if (s.terrBorder !== 'none') {
      layers.push({
        id: 'terr-edge',
        type: 'line',
        source: 'territories',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'edge'],
          'line-width': 1.4,
          ...(s.terrBorder === 'solid' ? {} : { 'line-dasharray': [3, 2] }),
        },
      });
    }
  }

  const notTunnel = ['!=', ['get', 'brunnel'], 'tunnel'];
  layers.push({ id: 'water', type: 'fill', source: OMT, 'source-layer': 'water', filter: notTunnel, paint: { 'fill-color': t.water } });

  if (s.ripples) {
    [2, 4.5, 7].forEach((off, i) =>
      layers.push({
        id: `ripple-${i}`,
        type: 'line',
        source: OMT,
        'source-layer': 'water',
        filter: notTunnel,
        paint: { 'line-color': t.ripple, 'line-width': 0.8, 'line-offset': off, 'line-opacity': [0.55, 0.35, 0.2][i] },
      }),
    );
  }
  layers.push({
    id: 'coast',
    type: 'line',
    source: OMT,
    'source-layer': 'water',
    filter: notTunnel,
    paint: { 'line-color': t.ink, 'line-width': 1.3, 'line-opacity': 0.9 },
  });

  if (s.rivers) {
    layers.push({
      id: 'rivers',
      type: 'line',
      source: OMT,
      'source-layer': 'waterway',
      filter: ['all', ['match', ['get', 'class'], ['river', 'canal'], true, ['>=', ['zoom'], 11]], notTunnel],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': t.river,
        'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 4, 0.7, 10, 2, 15, 5],
      },
    });
  }

  if (s.trails) {
    layers.push({
      id: 'trails',
      type: 'line',
      source: OMT,
      'source-layer': 'transportation',
      filter: [
        'all',
        notTunnel,
        ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], true, ['secondary'], ['>=', ['zoom'], 9], ['tertiary'], ['>=', ['zoom'], 12], false],
      ],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': t.trail, 'line-width': 1.1, 'line-dasharray': [3, 2.5], 'line-opacity': 0.75 },
    });
  }

  if (s.borders !== 'none') {
    const levels = s.borders === 'regions' ? [2, 3, 4] : [2];
    layers.push({
      id: 'borders',
      type: 'line',
      source: OMT,
      'source-layer': 'boundary',
      filter: ['all', ['match', ['get', 'admin_level'], levels, true, false], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': t.border,
        'line-width': ['match', ['get', 'admin_level'], 2, 1.8, 0.9],
        'line-dasharray': [4, 2, 1, 2],
        'line-opacity': 0.8,
      },
    });
  }

  const sources = {
    [OMT]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    dem: { type: 'raster-dem', tiles: [DEM_URL], encoding: 'terrarium', tileSize: 256, maxzoom: 12 },
    ...(territories ? { territories: { type: 'geojson', data: territories } } : {}),
    land: { type: 'geojson', data: d.landFill || EMPTY },
    'land-coast': { type: 'geojson', data: d.landCoast || EMPTY },
    sunk: { type: 'geojson', data: d.sunk || EMPTY },
    'terr-land': { type: 'geojson', data: d.terrLand || EMPTY },
    'terr-land-edges': { type: 'geojson', data: d.terrLandEdges || EMPTY },
    biomes: { type: 'raster', tiles: [`biome://${themeId}/${s.merge}/{z}/{x}/{y}`], tileSize: 256, maxzoom: LC_MAX_ZOOM },
  };

  const ripples = (id, source) => {
    if (!s.ripples) return;
    [2, 4.5, 7].forEach((off, i) =>
      layers.push({
        id: `${id}-ripple-${i}`,
        type: 'line',
        source,
        paint: { 'line-color': t.ripple, 'line-width': 0.8, 'line-offset': off, 'line-opacity': [0.55, 0.35, 0.2][i] },
      }),
    );
  };
  const coast = (id, source, width = 1.4) =>
    layers.push({ id: `${id}-coast`, type: 'line', source, layout: { 'line-join': 'round' }, paint: { 'line-color': t.ink, 'line-width': width } });

  // Raised land sits above the real water, so it can cover sea and lakes.
  layers.push({ id: 'land-fill', type: 'fill', source: 'land', paint: { 'fill-color': ['match', ['get', 'biome'], 'forest', t.forest, 'farmland', t.farmland, 'wetland', t.wetland, 'barren', t.barren, 'ice', t.ice, 'mountain', t.mountain, 'settlement', t.settlement, t.grassland] } });
  // Territories on raised land (under the water they are drawn with the real land, above).
  if (territories) {
    layers.push({ id: 'terr-land-fill', type: 'fill', source: 'terr-land', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': s.terrOpacity } });
    if (s.terrBorder === 'glow') {
      layers.push({
        id: 'terr-land-glow',
        type: 'line',
        source: 'terr-land-edges',
        layout: { 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 8, 'line-offset': 4, 'line-blur': 3, 'line-opacity': 0.75 },
      });
    }
    if (s.terrBorder !== 'none') {
      layers.push({
        id: 'terr-land-edge',
        type: 'line',
        source: 'terr-land-edges',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'edge'], 'line-width': 1.4, ...(s.terrBorder === 'solid' ? {} : { 'line-dasharray': [3, 2] }) },
      });
    }
  }
  // Coasts of raised land and sunk sea (when no region is isolated; otherwise the mask has them).
  if (d.landCoast) { ripples('land', 'land-coast'); coast('land', 'land-coast'); }
  if (d.sunk) {
    layers.push({ id: 'sunk-fill', type: 'fill', source: 'sunk', paint: { 'fill-color': t.water } });
    ripples('sunk', 'sunk');
    coast('sunk', 'sunk');
  }

  // "Isolate region": everything outside the chosen place (and raised land) becomes sea or parchment.
  if (d.mask && s.outside !== 'show') {
    sources.region = { type: 'geojson', data: d.mask };
    const sea = s.outside === 'sea';
    layers.push({
      id: 'region-mask',
      type: 'fill',
      source: 'region',
      paint: { 'fill-color': sea ? t.water : t.paper, 'fill-opacity': sea ? 1 : 0.92 },
    });
    if (sea) ripples('region', 'region');
    coast('region', 'region', 1.6);
  }

  return { version: 8, sources, layers };
}
