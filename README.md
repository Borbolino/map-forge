# Map Forge

Turn real places (cities, provinces, states, countries, islands) into stylised **game maps**
for tabletop RPGs and video games, then export them as PNG.

Search a place, pick it, and Map Forge redraws it as a hand-inked fantasy map: real biomes become
clear coloured regions, real mountains become mountain symbols, and everything outside the chosen
region can turn into sea, so any province becomes an island ready for your campaign.

It is a static site: no build step, no API keys.

## Features

- **Real biomes, clean regions.** Water, forest, grassland, farmland, wetland, barren/desert,
  snow & ice and settlements come from a global 10 m land-cover map. A majority filter merges them
  into large, readable areas (*Merge biomes into regions*).
- **Mountain and peak zones** from real elevation, with an adjustable height threshold, so flat
  regions can still get hills and mountains.
- **Hand-drawn symbols** placed on the real terrain: mountains (snow-capped above the peak line),
  hills, deciduous and conifer trees, marshes, dunes, grass, fields, towns and sea waves.
  Placement is seeded: the same seed always gives the same map; the 🎲 button rolls a new one.
- **Isolate a region**: everything outside the chosen place becomes sea (an island) or fades to
  blank parchment.
- **Themes**: Parchment, Biome Atlas, Frostlands, Ink & Quill (print-friendly), Ashen Realm.
- **Ink effects**: hand-drawn wobble, paper grain and stains, aged edges, coastline ripples.
- **Game overlays**: hex or square grid (cell size and opacity), compass rose, decorative frame,
  biome legend. No place names, by design: the world is yours to name.
- **Shape the world**: *Raise land* draws new land with a chosen biome (grassland, forest,
  farmland, wetland, desert, snow, mountains, settlement). Where it touches the isolated region
  it joins it; in the sea it becomes an island, with coastline and ripples. Over existing land it
  repaints the biome (and its symbols). *Sink land* turns land into sea: lakes, bays, straits.
  New land works like real land for territories and symbols. Best used with an isolated region:
  with "Show the surroundings", new land touching real land keeps an ink line at the join.
- **Territories (kingdoms, factions, provinces)**: colour parts of the map.
  - *Paint*: hold the mouse and draw a loop; the inside joins the selected territory (and, by
    default, is taken from the others so territories never overlap). *Erase* removes what you
    loop around. Undo with ↶ or Ctrl+Z.
  - *Start from real subdivisions*: imports states/provinces or counties/districts for the
    country under the map (clipped to the isolated region) and colours them so neighbours differ.
    They are normal territories afterwards: recolour, rename, repaint, hide or delete them.
  - Territories are tinted under the water, with a glowing, dashed or solid border; they appear
    in the legend, and can be saved/loaded as GeoJSON (handy for game engines).
- **Optional real features**: rivers, country/region borders (as kingdom borders), major roads
  as dashed trails.
- **PNG export** up to 8192 px, matching the preview exactly.

## Data sources

| What | Source | Licence |
| --- | --- | --- |
| Biomes | [Impact Observatory / Esri 10 m Land Use/Land Cover](https://livingatlas.arcgis.com/landcover/) (2024), raw class codes from its public ImageServer | CC BY 4.0 |
| Elevation | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Terrarium) | various, see link |
| Coastlines, lakes, rivers, borders, roads | [OpenStreetMap](https://www.openstreetmap.org/copyright) via [OpenFreeMap](https://openfreemap.org) vector tiles | ODbL |
| Real subdivisions | [geoBoundaries](https://www.geoboundaries.org) (gbOpen, simplified) | CC BY 4.0 / open, per country (shown on import) |
| Search and region outlines | [Nominatim](https://nominatim.org) (≤1 request/s: searches only on submit) | ODbL |

OpenStreetMap's own land-cover data only appears when zoomed in close, so it cannot separate
biomes at province or country scale; the satellite-derived land-cover map can, at every zoom.
The attribution line is drawn on every map and export.

## How it works

- `js/landcover.js` registers a `biome://` MapLibre protocol. Each tile is fetched as raw class
  codes (with a 12 px margin so the filter has no seams), merged with a majority filter, and
  recoloured with the theme's palette.
- `js/style.js` builds the MapLibre style: biome raster, mountain/peak zones (`color-relief` on
  the DEM), hillshade, OSM water with offset ripple lines, rivers, borders, trails and the region
  mask.
- `js/glyphs.js` places symbols on a world-anchored, seeded jittered grid. It samples the same
  biome tiles and the DEM, and rasterises the rendered water/region polygons into masks so
  symbols never land in the sea.
- `js/territories.js` keeps territories as MultiPolygons and edits them with
  [polygon-clipping](https://github.com/mfogel/polygon-clipping) (union for paint, difference for
  erase and for exclusive painting). Imported subdivisions are coloured with a greedy graph
  colouring over neighbouring areas.
- `js/land.js` keeps raised land per biome and sunk land as MultiPolygons. With an isolated
  region, the sea mask is `world − ((region ∪ raised) − sunk)`, so coasts follow every edit.
  Territories are drawn under the real water and again on raised land, where their borders are
  their outline clipped to the raised land, so no seam shows. One undo stack covers land and
  territory edits.
- `js/deco.js` draws the frame, compass, grid, legend and paper texture; `js/export.js` renders
  a hidden copy of the map at a higher pixel ratio and composites everything with the same code.

## Run locally

Any static server works, for example:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which publishes the site to GitHub Pages.
It runs `tools/stamp.sh` first, adding `?v=<commit>` to every script and stylesheet URL, so
browsers never mix freshly deployed files with older cached ones (GitHub Pages caches files for
10 minutes). The source files stay unstamped; nothing to do by hand.

## Ideas for next steps

- Export a Tiled/Godot tilemap (biome id per cell) and a heightmap PNG.
- Optional fantasy-name generator for labels.
- Procedural noise on biome borders and coastlines for a more "invented" feel.
- Custom theme editor.

Inspired by [KakeyaK/map-art](https://github.com/KakeyaK/map-art), a map-poster tool built on the same open data.
