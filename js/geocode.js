// OpenStreetMap Nominatim search. Usage policy: at most 1 request/s, so we search on submit only.
export async function searchPlaces(query, signal) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '6');
  url.searchParams.set('polygon_geojson', '1');
  url.searchParams.set('polygon_threshold', '0.001');
  url.searchParams.set('addressdetails', '1');
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  const results = await res.json();
  return results.map((r) => {
    const [south, north, west, east] = r.boundingbox.map(Number);
    return {
      name: r.name || r.display_name.split(',')[0],
      label: r.display_name,
      kind: r.addresstype || r.type,
      bbox: [west, south, east, north],
      geojson: r.geojson,
      country: r.address?.country_code || null,
    };
  });
}

function signedArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return a;
}
function orient(ring, clockwise) {
  return signedArea(ring) > 0 === clockwise ? ring : ring.slice().reverse();
}

/** A polygon covering the whole world except the given place: used to isolate a region. */
export function outsideOf(geojson) {
  const polys = geojson?.type === 'Polygon' ? [geojson.coordinates] : geojson?.type === 'MultiPolygon' ? geojson.coordinates : null;
  if (!polys) return null;
  const world = [[-180, -85.05], [180, -85.05], [180, 85.05], [-180, 85.05], [-180, -85.05]];
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [orient(world, false), ...polys.map((p) => orient(p[0], true))] },
  };
}
