// PNG export: renders a hidden copy of the map at a higher pixel ratio with the same
// camera and CSS size, so labels-free layout, symbols and frame match the preview.
import { drawGlyphs } from './glyphs.js';
import { drawDeco, drawPaper } from './deco.js';

export async function exportPNG({ maplibregl, map, style, s, t, cssW, cssH, longSide, onStatus, territories = [] }) {
  const R = longSide / Math.max(cssW, cssH);
  const W = Math.round(cssW * R), H = Math.round(cssH * R);
  const max = map.painter?.context?.gl?.getParameter?.(0x0d33) || 8192; // MAX_TEXTURE_SIZE
  if (W > max || H > max) throw new Error(`Your GPU can render at most ${max} px per side. Choose a smaller size.`);

  const holder = document.createElement('div');
  holder.style.cssText = `position:fixed;left:-${cssW + 200}px;top:0;width:${cssW}px;height:${cssH}px;pointer-events:none;`;
  document.body.append(holder);
  const hidden = new maplibregl.Map({
    container: holder,
    style,
    center: map.getCenter(),
    zoom: map.getZoom(),
    pixelRatio: R,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
  });
  try {
    onStatus('Loading map data…');
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out loading the map')), 120000);
      hidden.once('idle', () => { clearTimeout(timer); resolve(); });
      hidden.on('error', (e) => console.warn('export map error', e.error));
    });

    onStatus('Drawing symbols…');
    const art = new OffscreenCanvas(W, H);
    const ag = art.getContext('2d');
    ag.drawImage(hidden.getCanvas(), 0, 0, W, H);
    ag.save();
    ag.scale(R, R);
    await drawGlyphs(ag, hidden, s, t);
    ag.restore();

    onStatus('Finishing…');
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const g = out.getContext('2d');
    g.fillStyle = t.paper;
    g.fillRect(0, 0, W, H);
    if (s.wobble > 0 && 'filter' in g) {
      setWobble('wobble-export', s, R);
      g.filter = 'url(#wobble-export)';
    }
    g.drawImage(art, 0, 0);
    g.filter = 'none';
    g.save();
    g.scale(R, R);
    drawDeco(g, cssW, cssH, s, t, territories);
    g.restore();
    drawPaper(g, W, H, R, s, t);

    const blob = await new Promise((res) => out.toBlob(res, 'image/png'));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `fantasy-map-${s.seed}-${W}x${H}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } finally {
    hidden.remove();
    holder.remove();
  }
}

/** Updates an SVG displacement filter: same look at any pixel ratio. */
export function setWobble(id, s, R = 1) {
  const f = document.getElementById(id);
  const turb = f.querySelector('feTurbulence');
  turb.setAttribute('baseFrequency', String(0.018 / R));
  turb.setAttribute('seed', String(s.seed % 997));
  f.querySelector('feDisplacementMap').setAttribute('scale', String(s.wobble * R));
}
