// Frame, compass rose, game grid, legend, attribution and paper texture.
// The same functions draw the preview and the export, so what you see is what you get.
import { BIOMES } from './themes.js';
import { mulberry32 } from './rng.js';

export const ATTRIBUTION = '© OpenStreetMap contributors · OpenFreeMap · Land cover © Impact Observatory, Esri · Terrain: Mapzen/AWS';

export function frameWidth(s) {
  return s.frame ? 22 : 0;
}

/** Draws decorations in CSS px (ctx already scaled). */
export function drawDeco(g, w, h, s, t, territories = []) {
  const fw = frameWidth(s);
  const inner = { x: fw, y: fw, w: w - 2 * fw, h: h - 2 * fw };
  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';

  if (s.grid !== 'none') drawGrid(g, inner, s, t);
  if (s.legend) drawLegend(g, inner, s, t, territories);
  if (s.compass !== 'none') drawCompass(g, inner, s, t);

  // Attribution (required by the data licences), small, bottom right inside the map.
  g.font = '9px Georgia, serif';
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  const tw = g.measureText(ATTRIBUTION).width;
  g.fillStyle = t.paper;
  g.globalAlpha = 0.75;
  g.fillRect(inner.x + inner.w - tw - 8, inner.y + inner.h - 13, tw + 8, 13);
  g.globalAlpha = 0.85;
  g.fillStyle = t.ink;
  g.fillText(ATTRIBUTION, inner.x + inner.w - 4, inner.y + inner.h - 2);
  g.globalAlpha = 1;

  if (s.frame) drawFrame(g, w, h, fw, t);
  g.restore();
}

function drawFrame(g, w, h, fw, t) {
  g.beginPath();
  g.rect(0, 0, w, h);
  g.rect(fw, fw, w - 2 * fw, h - 2 * fw);
  g.fillStyle = t.paper;
  g.fill('evenodd');
  g.strokeStyle = t.ink;
  g.lineWidth = 2.2;
  g.strokeRect(fw, fw, w - 2 * fw, h - 2 * fw);
  g.lineWidth = 0.9;
  g.strokeRect(fw * 0.35, fw * 0.35, w - fw * 0.7, h - fw * 0.7);
  // Checkered border band, like old survey maps
  const band = fw * 0.22;
  const y0 = fw * 0.62;
  g.lineWidth = 0.7;
  g.strokeRect(y0, y0, w - 2 * y0, h - 2 * y0);
  const step = 28;
  g.fillStyle = t.ink;
  g.globalAlpha = 0.75;
  for (let x = y0, i = 0; x < w - y0; x += step, i++) {
    if (i % 2) continue;
    const ww = Math.min(step, w - y0 - x);
    g.fillRect(x, y0, ww, band);
    g.fillRect(x, h - y0 - band, ww, band);
  }
  for (let y = y0, i = 0; y < h - y0; y += step, i++) {
    if (i % 2) continue;
    const hh = Math.min(step, h - y0 - y);
    g.fillRect(y0, y, band, hh);
    g.fillRect(w - y0 - band, y, band, hh);
  }
  g.globalAlpha = 1;
  // Corner ornaments
  for (const [cx, cy] of [[fw / 2, fw / 2], [w - fw / 2, fw / 2], [fw / 2, h - fw / 2], [w - fw / 2, h - fw / 2]]) {
    g.beginPath();
    g.rect(cx - fw * 0.42, cy - fw * 0.42, fw * 0.84, fw * 0.84);
    g.fillStyle = t.paper;
    g.fill();
    g.lineWidth = 1.2;
    g.stroke();
    g.beginPath();
    g.moveTo(cx, cy - fw * 0.3);
    g.lineTo(cx + fw * 0.3, cy);
    g.lineTo(cx, cy + fw * 0.3);
    g.lineTo(cx - fw * 0.3, cy);
    g.closePath();
    g.fillStyle = t.border;
    g.fill();
  }
}

function drawGrid(g, r, s, t) {
  const c = s.gridSize;
  g.save();
  g.beginPath();
  g.rect(r.x, r.y, r.w, r.h);
  g.clip();
  g.strokeStyle = t.ink;
  g.globalAlpha = s.gridOpacity;
  g.lineWidth = 1;
  g.beginPath();
  if (s.grid === 'square') {
    for (let x = r.x; x <= r.x + r.w; x += c) { g.moveTo(x, r.y); g.lineTo(x, r.y + r.h); }
    for (let y = r.y; y <= r.y + r.h; y += c) { g.moveTo(r.x, y); g.lineTo(r.x + r.w, y); }
  } else {
    // Flat-topped hexes; `c` is the distance between opposite flat sides.
    const R = c / Math.sqrt(3);
    const dx = 1.5 * R;
    for (let col = 0, x = r.x; x <= r.x + r.w + R; col++, x = r.x + col * dx) {
      for (let y = r.y + (col % 2 ? c / 2 : 0); y <= r.y + r.h + c; y += c) {
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k;
          const px = x + R * Math.cos(a), py = y + R * Math.sin(a);
          k ? g.lineTo(px, py) : g.moveTo(px, py);
        }
        g.closePath();
      }
    }
  }
  g.stroke();
  g.restore();
}

function drawCompass(g, r, s, t) {
  const size = 46 * s.symbolSize;
  const m = size + 14;
  const pos = s.compass;
  const cx = pos.endsWith('l') ? r.x + m : r.x + r.w - m;
  const cy = pos.startsWith('t') ? r.y + m : r.y + r.h - m - 12;
  g.save();
  g.translate(cx, cy);
  g.strokeStyle = t.ink;
  g.lineWidth = 1;
  g.beginPath();
  g.arc(0, 0, size * 0.62, 0, Math.PI * 2);
  g.fillStyle = t.paper;
  g.globalAlpha = 0.8;
  g.fill();
  g.globalAlpha = 1;
  g.stroke();
  g.beginPath();
  g.arc(0, 0, size * 0.55, 0, Math.PI * 2);
  g.stroke();
  const point = (a, len, wid, fill) => {
    g.save();
    g.rotate(a);
    // Two halves: light and dark, the classic compass look
    g.beginPath();
    g.moveTo(0, -len);
    g.lineTo(wid, 0);
    g.lineTo(0, 0);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(0, -len);
    g.lineTo(-wid, 0);
    g.lineTo(0, 0);
    g.closePath();
    g.fillStyle = t.paper;
    g.fill();
    g.stroke();
    g.restore();
  };
  for (let k = 0; k < 4; k++) point(Math.PI / 4 + (k * Math.PI) / 2, size * 0.5, size * 0.09, t.ink);
  for (let k = 0; k < 4; k++) point((k * Math.PI) / 2, size * (k === 0 ? 0.95 : 0.8), size * 0.14, k === 0 ? t.border : t.ink);
  g.beginPath();
  g.arc(0, 0, size * 0.06, 0, Math.PI * 2);
  g.fillStyle = t.paper;
  g.fill();
  g.stroke();
  g.font = `bold ${Math.round(size * 0.26)}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'bottom';
  g.fillStyle = t.ink;
  g.fillText('N', 0, -size * 0.97);
  g.restore();
}

function drawLegend(g, r, s, t, territories) {
  const biomes = BIOMES.filter((b) => (b.key !== 'mountain' && b.key !== 'peak') || s.mountainZone)
    .map((b) => ({ label: b.label, color: t[b.key] }));
  const MAX_T = 12;
  const terr = territories.slice(0, MAX_T).map((x) => ({ label: x.name, color: x.color, alpha: s.terrOpacity }));
  if (territories.length > MAX_T) terr.push({ label: `+ ${territories.length - MAX_T} more`, color: null });
  const groups = [['Biomes', biomes], ...(terr.length ? [['Territories', terr]] : [])];

  const lh = 16, pad = 10, sw = 18, head = 20;
  g.font = '12px Georgia, serif';
  const tw = Math.max(...groups.flatMap(([, rows]) => rows.map((b) => g.measureText(b.label).width)), 60);
  const colW = pad * 2 + sw + 8 + tw;
  const colH = (rows) => pad * 2 + head + rows.length * lh;
  const bh = Math.max(...groups.map(([, rows]) => colH(rows)));
  const bw = colW * groups.length;
  const x = r.x + 14, y = r.y + r.h - bh - 20;
  g.fillStyle = t.paper;
  g.globalAlpha = 0.92;
  g.fillRect(x, y, bw, bh);
  g.globalAlpha = 1;
  g.strokeStyle = t.ink;
  g.lineWidth = 1.2;
  g.strokeRect(x, y, bw, bh);
  g.strokeRect(x + 3, y + 3, bw - 6, bh - 6);
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  groups.forEach(([title, rows], gi) => {
    const x0 = x + gi * colW;
    g.fillStyle = t.ink;
    g.font = 'bold 12px Georgia, serif';
    g.fillText(title, x0 + pad, y + pad + 6);
    g.font = '12px Georgia, serif';
    rows.forEach((b, i) => {
      const yy = y + pad + head + i * lh;
      if (b.color) {
        g.fillStyle = t.paper;
        g.fillRect(x0 + pad, yy + 2, sw, lh - 5);
        g.globalAlpha = b.alpha ?? 1;
        g.fillStyle = b.color;
        g.fillRect(x0 + pad, yy + 2, sw, lh - 5);
        g.globalAlpha = 1;
        g.lineWidth = 0.8;
        g.strokeRect(x0 + pad, yy + 2, sw, lh - 5);
      }
      g.fillStyle = t.ink;
      g.fillText(b.label, x0 + pad + sw + 8, yy + lh / 2);
    });
  });
}

// ---- Paper -------------------------------------------------------------------

let grainTile = null;
function grain() {
  if (grainTile) return grainTile;
  const n = 256;
  const c = new OffscreenCanvas(n, n);
  const g = c.getContext('2d');
  const img = g.createImageData(n, n);
  const rnd = mulberry32(1234);
  for (let i = 0; i < n * n; i++) {
    const v = 255 - Math.floor(rnd() * rnd() * 70);
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = Math.max(0, v - 4);
    img.data[i * 4 + 2] = Math.max(0, v - 12);
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return (grainTile = c);
}

/** Multiplies a paper texture over everything; W/H in device px, R = device px per CSS px. */
export function drawPaper(g, W, H, R, s, t) {
  if (s.paper <= 0 && s.vignette <= 0) return;
  g.save();
  g.globalCompositeOperation = 'multiply';
  if (s.paper > 0) {
    g.globalAlpha = s.paper;
    const p = g.createPattern(grain(), 'repeat');
    p.setTransform(new DOMMatrix().scale(R * 1.2));
    g.fillStyle = p;
    g.fillRect(0, 0, W, H);
    // Stains and fibres, seeded
    const rnd = mulberry32(s.seed * 7919 + 1);
    const span = Math.max(W, H);
    for (let i = 0; i < 9; i++) {
      const x = rnd() * W, y = rnd() * H, rad = span * (0.05 + rnd() * 0.18);
      const grd = g.createRadialGradient(x, y, rad * 0.2, x, y, rad);
      grd.addColorStop(0, t.stain + '00');
      grd.addColorStop(0.75, t.stain + '40');
      grd.addColorStop(1, t.stain + '00');
      g.fillStyle = grd;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.strokeStyle = t.stain;
    g.lineWidth = 0.6 * R;
    g.globalAlpha = 0.25 * s.paper;
    const fibres = Math.round((W * H) / (R * R * 2500));
    g.beginPath();
    for (let i = 0; i < fibres; i++) {
      const x = rnd() * W, y = rnd() * H, a = rnd() * Math.PI * 2, l = (4 + rnd() * 14) * R;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a + 0.5) * l * 0.6, y + Math.sin(a + 0.5) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
    }
    g.stroke();
  }
  if (s.vignette > 0) {
    g.globalAlpha = s.vignette;
    const grd = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) / 2);
    grd.addColorStop(0, t.vignette + '00');
    grd.addColorStop(1, t.vignette + 'aa');
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);
  }
  g.restore();
}
