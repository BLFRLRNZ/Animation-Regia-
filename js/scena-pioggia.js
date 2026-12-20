/* Scena di prova «Notte di pioggia»: disegni provvisori fatti dal codice.
   Ogni livello è un'immagine messa a una certa profondità: quando ci saranno
   i disegni veri basterà sostituire le immagini, il motore resta lo stesso. */
(function (global) {
'use strict';
const AE = global.AnimeEngine;
const rnd = AE.rng32(20261216);
const R = (a, b) => a + (b - a) * rnd();
const pick = a => a[Math.floor(rnd() * a.length)];
const chance = p => rnd() < p;

const C = {
  pink: [255, 61, 154], rose: [255, 110, 199], cyan: [53, 224, 255], blue: [77, 124, 255], amber: [255, 179, 71],
  red: [255, 75, 75], green: [77, 255, 154], violet: [178, 107, 255], yellow: [255, 225, 77],
  warm: [255, 210, 138], cool: [200, 230, 255], lamp: [255, 233, 196], mint: [200, 255, 235]
};
const NEON = [C.pink, C.cyan, C.violet, C.amber, C.blue, C.rose];
const WARM = [[255, 213, 144], [255, 198, 112], [255, 227, 174], [255, 184, 105]];
const FONT = '"Helvetica Neue", Arial, "Segoe UI", sans-serif';
const rgba = (c, a) => 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + a.toFixed(4) + ')';
const css = c => 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const shade = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* Penna in metri: x verso destra, y verso l'alto, origine al livello del suolo. */
function pen(cv, S, ox, gy, SY) {
  const g = cv.getContext('2d');
  SY = SY || S;
  g.setTransform(S, 0, 0, -SY, -ox * S, gy);
  const P = { g, S };
  const rect = P.rect = (x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };
  const lin = P.lin = (x0, y0, x1, y1, stops) => { const gr = g.createLinearGradient(x0, y0, x1, y1); for (const s of stops) gr.addColorStop(s[0], s[1]); return gr; };
  const glow = P.glow = (x, y, r, c, a, sx, sy) => {
    g.save(); g.globalCompositeOperation = 'lighter'; g.translate(x, y); g.scale(sx || 1, sy || 1);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
    gr.addColorStop(0, rgba(c, a)); gr.addColorStop(0.35, rgba(c, a * 0.42)); gr.addColorStop(0.7, rgba(c, a * 0.1)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
  };
  P.line = (x0, y0, x1, y1, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'butt'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const circle = P.circle = (x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  P.poly = (pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); };
  const setFont = (size, o) => {
    g.font = (o.weight || 700) + ' ' + Math.round(size * S) + 'px ' + (o.font || FONT);
    g.textAlign = o.align || 'center'; g.textBaseline = 'middle';
  };
  P.text = (str, x, y, size, col, o) => {
    o = o || {};
    g.save(); g.translate(x, y); g.scale(1 / S, -1 / SY); setFont(size, o);
    g.fillStyle = col; g.fillText(str, 0, 0); g.restore();
  };
  // scritta al neon: alone colorato e anima quasi bianca
  P.neon = (str, x, y, size, c, o) => {
    o = o || {};
    const lw = (o.lw || size * 0.07) * S;
    g.save(); g.translate(x, y); g.scale(1 / S, -1 / SY); setFont(size, o); g.lineJoin = 'round';
    g.shadowColor = rgba(c, 1); g.shadowBlur = lw * 5; g.strokeStyle = rgba(c, 0.95); g.lineWidth = lw;
    g.strokeText(str, 0, 0); g.strokeText(str, 0, 0);
    g.shadowBlur = lw * 1.5; g.strokeStyle = rgba(mixc(c, [255, 255, 255], 0.78), 1); g.lineWidth = lw * 0.42;
    g.strokeText(str, 0, 0);
    g.restore();
  };
  const neonPath = P.neonPath = (build, c, lw) => {
    g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = rgba(c, 1); g.shadowBlur = lw * S * 5; g.strokeStyle = rgba(c, 0.95); g.lineWidth = lw;
    g.beginPath(); build(); g.stroke(); g.stroke();
    g.shadowBlur = lw * S * 1.5; g.strokeStyle = rgba(mixc(c, [255, 255, 255], 0.78), 1); g.lineWidth = lw * 0.42; g.stroke();
    g.restore();
  };
  // segno inventato che da lontano sembra un carattere di un'insegna
  const glyph = P.glyph = (x, y, s, col, k) => {
    const m = s * 0.13, a = x + m, b = x + s - m, lo = y + m, hi = y + s - m, cx = x + s / 2, cy = y + s / 2, hh = hi - lo;
    g.strokeStyle = col; g.lineWidth = s * (k || 0.1); g.lineCap = 'butt'; g.lineJoin = 'miter'; g.beginPath();
    const Hz = yy => { g.moveTo(a, yy); g.lineTo(b, yy); };
    const Vt = (xx, y0, y1) => { g.moveTo(xx, y0 == null ? lo : y0); g.lineTo(xx, y1 == null ? hi : y1); };
    switch (Math.floor(rnd() * 7)) {
      case 0: Hz(hi); Hz(cy); Hz(lo); Vt(cx); break;
      case 1: g.rect(a, cy, b - a, hi - cy); Vt(cx, lo, cy); Hz(lo); break;
      case 2: Hz(hi - hh * 0.25); Vt(cx); g.moveTo(cx, cy); g.lineTo(a, lo); g.moveTo(cx, cy); g.lineTo(b, lo); break;
      case 3: g.rect(a, lo, b - a, hh); Hz(cy + hh * 0.17); Hz(cy - hh * 0.17); break;
      case 4: Hz(hi - hh * 0.3); g.moveTo(cx, hi); g.lineTo(a, lo); g.moveTo(cx - (b - a) * 0.08, cy); g.lineTo(b, lo); break;
      case 5: Vt(a + (b - a) * 0.22); Hz(hi); g.rect(cx - (b - a) * 0.05, lo, (b - a) * 0.55, hh * 0.55); break;
      default: Hz(hi); Hz(lo); Vt(a); g.moveTo(b, hi); g.lineTo(b, cy); g.moveTo(cx, hi); g.lineTo(cx, cy - hh * 0.2);
    }
    g.stroke();
  };
  P.win = (x, y, w, h, st, o) => {
    o = o || {};
    const fr = o.frame || '#0c1024';
    rect(x - 0.06, y - 0.06, w + 0.12, h + 0.12, fr);
    if (st === 'dark') {
      rect(x, y, w, h, lin(0, y, 0, y + h, [[0, '#0a1024'], [1, '#17224c']]));
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = 'rgba(160,185,255,.09)';
      g.beginPath(); g.moveTo(x + w * 0.05, y); g.lineTo(x + w * 0.4, y); g.lineTo(x + w * 0.95, y + h); g.lineTo(x + w * 0.6, y + h); g.fill(); g.restore();
    } else {
      const c = st === 'cool' ? C.cool : st === 'tv' ? [58, 92, 170] : pick(WARM);
      rect(x, y, w, h, lin(0, y, 0, y + h, [[0, css(shade(c, 0.7))], [1, css(c)]]));
      if (st !== 'tv') {
        if (chance(0.65)) rect(x, y, w * R(0.18, 0.42), h, rgba(shade(c, 0.55), 0.6));
        if (chance(0.45)) { const cx = w * R(0.62, 0.8); rect(x + cx, y, w - cx, h, rgba(shade(c, 0.5), 0.55)); }
        if (chance(0.3)) circle(x + w * R(0.3, 0.7), y + 0.15, 0.13, 'rgba(26,44,38,.9)');
      }
      glow(x + w / 2, y + h / 2, Math.max(w, h) * 1.25, c, st === 'tv' ? 0.1 : 0.2);
    }
    rect(x + w / 2 - 0.02, y, 0.04, h, fr);
    if (o.cross) rect(x, y + h * 0.58, w, 0.035, fr);
    rect(x - 0.1, y - 0.11, w + 0.2, 0.05, 'rgba(120,135,190,.5)');
  };
  P.wall = (x0, x1, y0, y1, col, o) => {
    o = o || {};
    const c = hex(col), w = x1 - x0;
    rect(x0, y0, w, y1 - y0, lin(0, y0, 0, y1, [[0, css(shade(c, 1.2))], [0.45, css(c)], [1, css(shade(c, 0.6))]]));
    g.save(); g.beginPath(); g.rect(x0, y0, w, y1 - y0); g.clip();
    if (o.tiles) {
      g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 0.015; g.beginPath();
      for (let y = y0; y < y1; y += o.tiles) { g.moveTo(x0, y); g.lineTo(x1, y); }
      for (let x = x0; x < x1; x += o.tiles * 2) { g.moveTo(x, y0); g.lineTo(x, y1); }
      g.stroke();
    }
    if (o.slats) {
      g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 0.025; g.beginPath();
      for (let x = x0; x < x1; x += o.slats) { g.moveTo(x, y0); g.lineTo(x, y1); }
      g.stroke();
    }
    for (let i = 0; i < w * 1.4; i++) { const len = R(0.5, 2.6), top = R(y0 + (y1 - y0) * 0.35, y1); rect(R(x0, x1), top - len, R(0.03, 0.1), len, 'rgba(0,0,0,.07)'); }
    rect(x0, y0, 0.12, y1 - y0, 'rgba(0,0,0,.18)'); rect(x1 - 0.12, y0, 0.12, y1 - y0, 'rgba(0,0,0,.22)');
    g.restore();
  };
  P.cap = (x0, x1, y, col) => { rect(x0 - 0.08, y, x1 - x0 + 0.16, 0.18, col); rect(x0 - 0.08, y + 0.18, x1 - x0 + 0.16, 0.035, 'rgba(150,170,255,.32)'); };
  P.ac = (x, y) => {
    rect(x, y, 0.78, 0.52, lin(0, y, 0, y + 0.52, [[0, '#2e3656'], [1, '#48527c']]));
    circle(x + 0.27, y + 0.26, 0.19, '#1a2038'); circle(x + 0.27, y + 0.26, 0.05, '#39426a');
    for (let i = 0; i < 4; i++) rect(x + 0.53, y + 0.1 + i * 0.09, 0.19, 0.03, '#1a2038');
    rect(x + 0.05, y - 0.07, 0.06, 0.07, '#10142a'); rect(x + 0.67, y - 0.07, 0.06, 0.07, '#10142a');
  };
  P.balc = (x, y, w) => {
    rect(x - 0.1, y - 0.13, w + 0.2, 0.13, '#2a3154');
    rect(x, y, w, 0.92, 'rgba(46,58,100,.5)');
    for (let bx = x; bx < x + w; bx += 0.14) rect(bx, y, 0.025, 0.92, 'rgba(10,13,30,.55)');
    rect(x - 0.04, y + 0.92, w + 0.08, 0.06, '#39426e');
  };
  P.pipe = (x, y0, y1) => { rect(x, y0, 0.08, y1 - y0, lin(x, 0, x + 0.08, 0, [[0, '#39416a'], [1, '#161a30']])); for (let y = y0 + 0.6; y < y1; y += 1.7) rect(x - 0.03, y, 0.14, 0.05, '#12152a'); };
  // insegna verticale: 'lit' è un cassonetto luminoso, 'neon' ha i segni al neon su fondo scuro
  P.vsign = (x, y, w, h, c, n, style, c2) => {
    rect(x - 0.06, y - 0.06, w + 0.12, h + 0.12, '#0a0c1c');
    const step = h / n, gs = Math.min(w * 0.8, step * 0.84), gx = x + (w - gs) / 2;
    if (style === 'neon') {
      rect(x, y, w, h, '#0e1022');
      for (let i = 0; i < n; i++) {
        g.save(); g.shadowColor = rgba(c2, 1); g.shadowBlur = 14;
        glyph(gx, y + h - (i + 1) * step + (step - gs) / 2, gs, rgba(mixc(c2, [255, 255, 255], 0.45), 1), 0.1);
        g.stroke(); g.restore();
      }
      neonPath(() => g.rect(x + 0.04, y + 0.04, w - 0.08, h - 0.08), c, 0.03);
      glow(x + w / 2, y + h / 2, h * 0.7, c2, 0.26, Math.max(0.45, w * 2.4 / h), 1);
    } else {
      rect(x, y, w, h, lin(0, y, 0, y + h, [[0, css(shade(c, 0.78))], [1, css(mixc(c, [255, 255, 255], 0.28))]]));
      for (let i = 0; i < n; i++) glyph(gx, y + h - (i + 1) * step + (step - gs) / 2, gs, 'rgba(14,10,32,.92)', 0.115);
      glow(x + w / 2, y + h / 2, h * 0.75, c, 0.3, Math.max(0.45, w * 2.2 / h), 1);
    }
  };
  return P;
}

/* ---------- cielo ---------- */
function drawSky() {
  const cv = mk(1300, 420), g = cv.getContext('2d'), H = 383;
  const gr = g.createLinearGradient(0, 0, 0, 420);
  gr.addColorStop(0, '#060818'); gr.addColorStop(0.45, '#0d1130'); gr.addColorStop(0.78, '#221b4c'); gr.addColorStop(0.91, '#4a2c66'); gr.addColorStop(1, '#3a2456');
  g.fillStyle = gr; g.fillRect(0, 0, 1300, 420);
  for (let i = 0; i < 130; i++) {
    const cy = R(10, H - 10), t = cy / H, cx = R(-80, 1380), rx = R(70, 240), ry = rx * R(0.16, 0.32);
    const c = mixc([14, 18, 46], [98, 62, 128], t * t), a = R(0.05, 0.17);
    g.save(); g.translate(cx, cy); g.scale(1, ry / rx);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    rg.addColorStop(0, rgba(c, a)); rg.addColorStop(1, rgba(c, 0));
    g.fillStyle = rg; g.fillRect(-rx, -rx, 2 * rx, 2 * rx); g.restore();
  }
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const cx = R(0, 1300), rx = R(140, 320), c = pick([[255, 90, 170], [255, 140, 90], [120, 110, 255]]);
    g.save(); g.translate(cx, H + 6); g.scale(1, 0.22);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    rg.addColorStop(0, rgba(c, 0.16)); rg.addColorStop(1, rgba(c, 0));
    g.fillStyle = rg; g.fillRect(-rx, -rx, 2 * rx, 2 * rx); g.restore();
  }
  return cv;
}

/* ---------- città lontana (70 m) ---------- */
function drawFar(lights) {
  const cv = mk(2912, 816), P = pen(cv, 8, -182, 808), { g, rect, lin, glow } = P;
  for (const row of [0, 1]) {
    let x = -184 - R(0, 10);
    while (x < 182) {
      const w = R(11, 26), tall = chance(row ? 0.14 : 0.3), h = tall ? R(60, 94) : R(24, 56);
      const c = row ? [30, 34, 78] : [42, 42, 98];
      rect(x, -1, w, h + 1, lin(0, 0, 0, h, [[0, css(shade(c, 0.86))], [1, css(c)]]));
      let top = h;
      if (chance(0.5)) { const ch = R(2, 5); rect(x + w * 0.2, h, w * 0.6, ch, css(c)); top += ch; }
      if (tall) { const m = R(6, 13); rect(x + w / 2 - 0.25, top, 0.5, m, css(c)); lights.push([x + w / 2, top + m]); }
      for (let yy = 4; yy < h - 3; yy += 3.4) for (let xx = x + 1.5; xx < x + w - 2; xx += 3) {
        const q = rnd();
        if (q < 0.15) rect(xx, yy, 1.5, 1.7, q < 0.1 ? 'rgba(255,214,150,.9)' : 'rgba(190,225,255,.85)');
      }
      if (chance(0.2)) { const n = pick(NEON); rect(x, h - 1.2, w, 0.8, css(n)); glow(x + w / 2, h - 0.8, w * 0.8, n, 0.3, 1, 0.3); }
      if (chance(0.14) && h > 30) { const n = pick(NEON), bw = Math.min(w - 3, 12), by = R(h * 0.45, h * 0.7); rect(x + (w - bw) / 2, by, bw, 7, lin(x, 0, x + w, 0, [[0, css(n)], [1, css(pick(NEON))]])); glow(x + w / 2, by + 3.5, 13, n, 0.32); }
      x += w + R(-2, 6);
    }
  }
  return cv;
}

/* ---------- palazzi (22 m) ---------- */
function drawMid() {
  const cv = mk(2976, 940), P = pen(cv, 24, -62, 796), { g, rect, lin, glow, glyph, circle } = P;
  rect(-62, -6.1, 124, 6.8, '#0a0d1d');
  let x = -62;
  while (x < 62) {
    const w = R(7, 13), h = R(13, 27), c = hex(pick(['#161c3b', '#1a2044', '#1d1f42', '#151a36']));
    rect(x, 0, w, h, lin(0, 0, 0, h, [[0, css(shade(c, 1.15))], [1, css(shade(c, 0.8))]]));
    rect(x, 0, 0.25, h, 'rgba(0,0,0,.22)');
    rect(x - 0.1, h, w + 0.2, 0.28, css(shade(c, 0.7))); rect(x - 0.1, h + 0.28, w + 0.2, 0.07, 'rgba(140,160,255,.26)');
    const cols = Math.floor((w - 1) / 2.1), rows = Math.floor((h - 4) / 2.9), ww = 1.15, wh = 1.45, mx = (w - (cols - 1) * 2.1 - ww) / 2;
    for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
      const wx = x + mx + i * 2.1, wy = 3.6 + r * 2.9, q = rnd();
      if (q < 0.2) { const wc = pick(WARM); rect(wx, wy, ww, wh, css(wc)); if (chance(0.5)) rect(wx, wy, ww * 0.38, wh, 'rgba(120,70,20,.4)'); glow(wx + ww / 2, wy + wh / 2, 1.9, wc, 0.16); }
      else if (q < 0.27) { rect(wx, wy, ww, wh, '#bfe0ff'); glow(wx + ww / 2, wy + wh / 2, 1.9, C.cool, 0.14); }
      else rect(wx, wy, ww, wh, 'rgba(8,11,28,.75)');
      rect(wx - 0.1, wy - 0.16, ww + 0.2, 0.08, 'rgba(110,125,185,.3)');
    }
    const t = rnd();
    if (t < 0.3) {
      const tx = x + w * R(0.15, 0.5);
      rect(tx + 0.15, h + 0.28, 0.1, 0.9, '#0d1022'); rect(tx + 1.45, h + 0.28, 0.1, 0.9, '#0d1022');
      rect(tx, h + 1.1, 1.7, 1.5, lin(tx, 0, tx + 1.7, 0, [[0, '#2a3158'], [1, '#141830']])); rect(tx - 0.05, h + 2.6, 1.8, 0.12, '#30386a');
    } else if (t < 0.58) {
      const bw = Math.min(w - 1, R(4, 6.5)), bx = x + (w - bw) / 2, n1 = pick(NEON), n2 = pick(NEON);
      rect(bx + 0.4, h + 0.28, 0.12, 0.7, '#0d1022'); rect(bx + bw - 0.5, h + 0.28, 0.12, 0.7, '#0d1022');
      rect(bx - 0.08, h + 0.9, bw + 0.16, 2.86, '#0a0c1c');
      rect(bx, h + 0.98, bw, 2.7, lin(bx, 0, bx + bw, 0, [[0, css(shade(n1, 0.9))], [1, css(shade(n2, 0.9))]]));
      for (let i = 0; i < 3; i++) glyph(bx + 0.5 + i * (bw - 1) / 3, h + 1.5, Math.min(1.5, (bw - 1) / 3.4), 'rgba(12,10,30,.85)', 0.12);
      glow(bx + bw / 2, h + 2.3, bw * 0.95, mixc(n1, n2, 0.5), 0.3, 1, 0.6);
    } else if (t < 0.8) {
      const ax = x + w * R(0.2, 0.8), ah = R(2.5, 5);
      rect(ax, h + 0.28, 0.08, ah, '#0d1022'); rect(ax - 0.6, h + ah * 0.75, 1.28, 0.06, '#0d1022'); rect(ax - 0.4, h + ah * 0.5, 0.88, 0.06, '#0d1022');
    }
    if (chance(0.5)) {
      const n = pick(NEON), sh = R(4, 7), sx = x + (chance(0.5) ? 0.25 : w - 1.05), sy = h - sh - R(0.8, 2.5), k = Math.round(sh / 1.1);
      rect(sx - 0.06, sy - 0.06, 0.92, sh + 0.12, '#0a0c1c'); rect(sx, sy, 0.8, sh, css(shade(n, 0.92)));
      for (let i = 0; i < k; i++) glyph(sx + 0.08, sy + sh - (i + 1) * (sh / k) + 0.1, 0.64, 'rgba(12,10,30,.88)', 0.13);
      glow(sx + 0.4, sy + sh / 2, sh * 0.8, n, 0.32, 0.5, 1);
    }
    // negozi al piano terra, visibili dai varchi
    if (chance(0.7)) { const wc = pick([C.warm, C.cool, C.rose]); rect(x + 0.8, 0.3, w - 1.6, 2.2, css(shade(wc, 0.85))); glow(x + w / 2, 1.3, w * 0.6, wc, 0.3); }
    x += w + (chance(0.25) ? R(0.6, 2) : 0);
  }
  return cv;
}

/* ---------- la strada con i negozi (8 m) ---------- */
function drawMain() {
  const cv = mk(4096, 1064), P = pen(cv, 80, -25.6, 1056);
  const { g, rect, lin, glow, line, circle, poly, text, neon, neonPath, glyph, win, wall, cap, ac, balc, pipe, vsign } = P;
  const state = () => { const r = rnd(); return r < 0.52 ? 'dark' : r < 0.86 ? 'warm' : 'cool'; };

  function bike(x) {
    const r = 0.33, a = x, b = x + 1.05, wy = r + 0.02;
    g.strokeStyle = '#0a0d1c'; g.lineWidth = 0.045; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.arc(a, wy, r, 0, 7); g.moveTo(b + r, wy); g.arc(b, wy, r, 0, 7); g.stroke();
    g.lineWidth = 0.05; g.beginPath();
    g.moveTo(a, wy); g.lineTo(a + 0.38, wy + 0.5); g.lineTo(a + 0.86, wy + 0.5); g.lineTo(b, wy);
    g.moveTo(a + 0.38, wy + 0.5); g.lineTo(a + 0.5, wy); g.lineTo(a, wy);
    g.moveTo(a + 0.5, wy); g.lineTo(a + 0.86, wy + 0.5);
    g.moveTo(a + 0.38, wy + 0.5); g.lineTo(a + 0.36, wy + 0.64); g.moveTo(a + 0.27, wy + 0.65); g.lineTo(a + 0.46, wy + 0.65);
    g.moveTo(a + 0.86, wy + 0.5); g.lineTo(a + 0.83, wy + 0.74); g.lineTo(a + 1.0, wy + 0.77);
    g.stroke();
    g.strokeStyle = 'rgba(160,200,255,.3)'; g.lineWidth = 0.015; g.beginPath(); g.arc(a, wy, r, 0.4, 2.4); g.moveTo(b + r * Math.cos(0.4), wy + r * Math.sin(0.4)); g.arc(b, wy, r, 0.4, 2.4); g.stroke();
  }
  function vending(x, bodyA, bodyB, accent) {
    const w = 1.02, h = 1.86, y = 0.05, DR = ['#ff5d5d', '#ffd43b', '#51cf66', '#339af0', '#ff922b', '#f783ac', '#e9ecef', '#845ef7', '#20c997'];
    rect(x - 0.02, y, w + 0.04, h, '#0a0c1a');
    rect(x, y + 0.02, w, h - 0.04, lin(x, 0, x + w, 0, [[0, bodyA], [0.82, bodyA], [1, bodyB]]));
    rect(x + 0.06, y + 0.92, w - 0.12, 0.86, '#e2edf9');
    for (let r = 0; r < 3; r++) {
      rect(x + 0.06, y + 0.94 + r * 0.275, w - 0.12, 0.035, '#b3c1d8');
      for (let i = 0; i < 8; i++) {
        rect(x + 0.092 + i * 0.106, y + 0.985 + r * 0.275, 0.074, 0.18, pick(DR));
        rect(x + 0.092 + i * 0.106, y + 1.13 + r * 0.275, 0.074, 0.035, 'rgba(255,255,255,.6)');
        rect(x + 0.11 + i * 0.106, y + 0.948 + r * 0.275, 0.036, 0.018, i % 3 ? '#3d7bff' : '#ff5a5a');
      }
    }
    rect(x + 0.06, y + 0.72, w - 0.12, 0.16, accent);
    rect(x + w - 0.3, y + 0.36, 0.22, 0.3, '#181c30'); rect(x + w - 0.26, y + 0.56, 0.14, 0.04, '#7dffb0');
    rect(x + 0.08, y + 0.1, w - 0.44, 0.2, '#10132a'); rect(x + 0.08, y + 0.3, w - 0.44, 0.02, 'rgba(255,255,255,.35)');
  }
  function gate(x0, x1) {
    rect(x0, 0, x1 - x0, 1.72, '#0c0f20');
    for (let x = x0 + 0.06; x < x1 - 0.05; x += 0.17) rect(x, 0.1, 0.05, 1.66, '#1b2040');
    rect(x0, 1.66, x1 - x0, 0.07, '#262c52');
  }

  { // 1 · condominio
    const x0 = -25.6, x1 = -20.4;
    wall(x0, x1, 0, 13.4, '#1c2244', { tiles: 0.55 });
    rect(x0, 0, x1 - x0, 0.4, '#11152a');
    for (let f = 0; f < 4; f++) {
      const y = 3.3 + f * 2.7;
      rect(x0, y - 0.2, x1 - x0, 0.07, 'rgba(6,8,22,.5)');
      win(x0 + 0.55, y + 0.1, 1.7, 1.85, state()); balc(x0 + 0.35, y, 2.1);
      win(x0 + 3.2, y + 0.7, 1.35, 1.2, state(), { cross: true });
      if (chance(0.6)) ac(x0 + 3.45, y - 0.05);
    }
    const dx = -24.6;
    rect(dx - 0.25, 2.6, 2.3, 0.16, '#2c3460'); rect(dx - 0.25, 2.56, 2.3, 0.04, 'rgba(200,225,255,.5)');
    rect(dx, 0.1, 1.8, 2.46, '#090d1e');
    for (let i = 0; i < 2; i++) rect(dx + 0.08 + i * 0.86, 0.18, 0.78, 2.3, lin(0, 0.18, 0, 2.48, [[0, '#7fa6c9'], [0.6, '#cfe6fa'], [1, '#eef8ff']]));
    rect(dx + 1.2, 0.18, 0.32, 0.8, 'rgba(18,40,36,.6)'); circle(dx + 1.36, 1.1, 0.3, 'rgba(18,48,40,.6)');
    glow(dx + 0.9, 1.4, 2.8, C.cool, 0.24);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) rect(-22.25 + i * 0.33, 1.15 + j * 0.25, 0.29, 0.2, '#3a4470');
    rect(-22.33, 1.08, 1.4, 0.04, '#566099');
    pipe(x1 - 0.24, 0.4, 13.4);
    bike(-22.3);
  }
  { // 2 · karaoke
    const x0 = -20.4, x1 = -14.6, H = 9.6;
    wall(x0, x1, 0, H, '#241a40', { tiles: 0.8 });
    cap(x0, x1, H, '#171030');
    const cols = [C.pink, C.violet, C.blue, C.cyan, C.rose, C.amber];
    for (let f = 0; f < 2; f++) for (let i = 0; i < 3; i++) {
      const c = pick(cols), wx = x0 + 0.4 + i * 1.42, wy = 4.1 + f * 2.7;
      rect(wx - 0.06, wy - 0.06, 1.24, 1.82, '#0c091c');
      rect(wx, wy, 1.12, 1.7, lin(0, wy, 0, wy + 1.7, [[0, css(shade(c, 0.45))], [1, css(shade(c, 0.95))]]));
      if (chance(0.6)) { const hx = wx + R(0.3, 0.8); circle(hx, wy + 0.62, 0.15, 'rgba(12,8,28,.75)'); rect(hx - 0.24, wy, 0.48, 0.5, 'rgba(12,8,28,.75)'); }
      rect(wx, wy + 1.15, 1.12, 0.04, '#0c091c');
      glow(wx + 0.56, wy + 0.85, 1.6, c, 0.17);
    }
    rect(x0 + 0.2, 3.02, 4.5, 0.74, '#100b24');
    neon('KARAOKE', x0 + 2.45, 3.4, 0.42, C.yellow, { lw: 0.05 });
    for (let i = 0; i < 17; i++) { circle(x0 + 0.34 + i * 0.264, 3.69, 0.03, '#fff3c2'); circle(x0 + 0.34 + i * 0.264, 3.09, 0.03, '#fff3c2'); }
    glow(x0 + 2.45, 3.4, 2.7, C.yellow, 0.2, 1.5, 0.5);
    glow(x0 + 2.1, 1.4, 3.5, C.rose, 0.34);
    rect(x0 + 0.5, 0.05, 3.2, 2.85, '#0a0716');
    rect(x0 + 0.62, 0.12, 2.96, 2.7, lin(0, 0.12, 0, 2.82, [[0, '#6f2684'], [0.5, '#d64fb0'], [1, '#ffa6dd']]));
    for (let i = 0; i < 5; i++) rect(x0 + 0.62, 0.3 + i * 0.5, 2.96, 0.05, 'rgba(255,255,255,.24)');
    rect(x0 + 2.06, 0.12, 0.08, 2.7, '#0a0716');
    rect(x0 + 0.62, 0.12, 2.96, 0.5, 'rgba(40,10,50,.45)');
    rect(x0 + 3.95, 0.95, 0.6, 0.95, lin(0, 0.95, 0, 1.9, [[0, '#ff7ab8'], [1, '#ffd166']])); rect(x0 + 3.95, 0.25, 0.6, 0.55, '#3ad6ff');
    vsign(x1 - 1.05, 3.95, 0.82, 5.1, C.cyan, 5, 'neon', C.pink);
  }
  gate(-14.6, -13.4);
  { // 3 · ramen
    const x0 = -13.4, x1 = -7.4, H = 6.4;
    wall(x0, x1, 3.25, H, '#2b2a44');
    wall(x0, x1, 0, 3.25, '#35242c', { slats: 0.14 });
    poly([[x0 - 0.25, H], [x1 + 0.25, H], [x1 + 0.05, H + 0.5], [x0 - 0.05, H + 0.5]], '#191c33');
    for (let i = 0; i < 39; i++) line(x0 - 0.2 + i * 0.165, H + 0.02, x0 - 0.1 + i * 0.16, H + 0.48, 0.02, 'rgba(0,0,0,.35)');
    rect(x0 - 0.25, H - 0.07, x1 - x0 + 0.5, 0.08, 'rgba(150,170,255,.28)');
    win(x0 + 0.7, 4.05, 1.5, 1.4, 'warm', { cross: true }); win(x0 + 3.35, 4.05, 1.5, 1.4, 'dark', { cross: true });
    ac(x0 + 2.37, 3.6);
    rect(x1 - 0.75, 3.1, 0.28, 3.9, lin(x1 - 0.75, 0, x1 - 0.47, 0, [[0, '#454d70'], [0.5, '#7882ab'], [1, '#30375a']]));
    rect(x1 - 0.82, 6.95, 0.42, 0.18, '#59618a');
    rect(x0 + 1.1, 3.38, 3.4, 0.56, '#150d10'); rect(x0 + 1.16, 3.43, 3.28, 0.46, '#241418');
    for (let i = 0; i < 5; i++) glyph(x0 + 1.5 + i * 0.56, 3.47, 0.38, 'rgba(255,232,196,.92)', 0.12);
    glow(x0 + 2.8, 3.66, 2.2, C.amber, 0.2, 1.2, 0.4);
    poly([[x0 - 0.15, 3.05], [x1 + 0.15, 3.05], [x1 + 0.3, 2.72], [x0 - 0.3, 2.72]], '#1a1420');
    rect(x0 - 0.3, 2.66, x1 - x0 + 0.6, 0.07, '#5d3b2e');
    const dx = x0 + 1.9;
    rect(dx, 0.05, 1.9, 2.3, '#100a0c');
    rect(dx + 0.08, 0.1, 1.74, 2.18, lin(0, 0.1, 0, 2.3, [[0, '#c4611c'], [0.5, '#ffb347'], [1, '#ffe2a0']]));
    rect(dx + 0.08, 0.1, 1.74, 0.78, 'rgba(58,22,8,.75)');
    for (let i = 0; i < 3; i++) { circle(dx + 0.42 + i * 0.5, 1.05, 0.14, 'rgba(48,18,8,.85)'); rect(dx + 0.26 + i * 0.5, 0.6, 0.32, 0.36, 'rgba(48,18,8,.85)'); }
    for (let i = 0; i < 4; i++) {
      const nx = dx + 0.06 + i * 0.446, len = 0.78 + (i % 2) * 0.07;
      rect(nx, 2.3 - len, 0.425, len, lin(0, 2.3 - len, 0, 2.3, [[0, '#243478'], [1, '#141c48']]));
      glyph(nx + 0.07, 2.3 - len + 0.2, 0.28, 'rgba(235,240,255,.9)', 0.11);
    }
    rect(dx - 0.05, 2.28, 2.0, 0.06, '#0d0808');
    const wx = x0 + 4.15;
    rect(wx - 0.06, 0.95, 1.55, 1.4, '#140b0b');
    rect(wx, 1.0, 1.43, 1.3, lin(0, 1.0, 0, 2.3, [[0, '#dd8528'], [1, '#ffe7ad']]));
    for (let i = 0; i < 6; i++) rect(wx + 0.08 + i * 0.23, 1.0, 0.12, R(0.18, 0.42), 'rgba(66,26,10,.82)');
    for (let i = 0; i < 4; i++) rect(wx + 0.12 + i * 0.34, 1.76, 0.2, 0.48, 'rgba(255,250,235,.55)');
    for (let i = 0; i < 12; i++) rect(wx + i * 0.12, 1.0, 0.03, 1.3, 'rgba(40,16,8,.5)');
    vsign(x0 + 0.32, 0.7, 0.6, 1.9, [255, 122, 64], 3, 'lit');
    poly([[x1 - 1.35, 0.02], [x1 - 0.75, 0.02], [x1 - 0.86, 0.95], [x1 - 1.24, 0.95]], '#1b1418');
    rect(x1 - 1.2, 0.3, 0.3, 0.55, 'rgba(255,238,205,.8)'); for (let i = 0; i < 4; i++) rect(x1 - 1.17, 0.38 + i * 0.1, 0.24, 0.025, 'rgba(60,30,20,.7)');
    glow(dx + 0.95, 1.2, 3.3, C.amber, 0.3); glow(wx + 0.7, 1.6, 2.2, C.warm, 0.2);
    glow((x0 + x1) / 2, 2.6, 3.6, C.amber, 0.17, 1.5, 0.32);
  }
  { // 4 · bar
    const x0 = -7.4, x1 = -2.4, H = 9.2;
    wall(x0, x1, 0, H, '#181b34', { tiles: 0.22 });
    cap(x0, x1, H, '#0f1228');
    for (let f = 0; f < 2; f++) {
      const y = 3.95 + f * 2.65;
      win(x0 + 0.6, y, 1.25, 1.5, f ? 'tv' : 'dark', { cross: true }); win(x0 + 2.55, y, 1.25, 1.5, f ? 'dark' : 'warm', { cross: true });
      if (!f) ac(x0 + 4.05, y - 0.1);
    }
    pipe(x0 + 0.16, 0.3, H);
    rect(x0, 0, x1 - x0, 0.5, '#0e1124');
    const dx = x0 + 1.5;
    rect(dx - 0.12, 0, 1.24, 2.5, '#090a16');
    rect(dx, 0.05, 1.0, 2.35, lin(0, 0, 0, 2.4, [[0, '#2a1626'], [1, '#3c1e36']]));
    circle(dx + 0.5, 1.6, 0.27, '#090a16'); circle(dx + 0.5, 1.6, 0.21, '#ffc978'); glow(dx + 0.5, 1.6, 0.95, C.amber, 0.45);
    rect(dx + 0.84, 1.0, 0.05, 0.4, '#c9a35a');
    const wx = x0 + 3.0;
    rect(wx - 0.06, 1.05, 1.42, 1.1, '#090a16');
    rect(wx, 1.1, 1.3, 1.0, lin(0, 1.1, 0, 2.1, [[0, '#ac522c'], [1, '#ffcf8a']]));
    for (let i = 0; i < 9; i++) rect(wx, 1.13 + i * 0.11, 1.3, 0.062, 'rgba(28,13,20,.8)');
    glow(wx + 0.65, 1.6, 1.6, C.amber, 0.22);
    rect(x0 + 0.85, 2.7, 3.45, 1.0, 'rgba(7,8,18,.88)');
    text('BAR', x0 + 2.2, 3.2, 0.62, 'rgba(84,38,66,.9)', { weight: 700 });
    vsign(x1 - 0.8, 4.3, 0.6, 3.1, C.violet, 4, 'lit');
  }
  { // 5 · parcheggio con i distributori
    const x0 = -2.4, x1 = 0.6;
    rect(x0, 0, x1 - x0, 1.9, lin(0, 0, 0, 1.9, [[0, '#2a2f4e'], [1, '#1a1e38']]));
    rect(x0, 1.9, x1 - x0, 0.08, '#3a4168');
    g.save(); g.beginPath(); g.rect(x0, 1.98, x1 - x0, 1.5); g.clip();
    g.strokeStyle = 'rgba(125,140,195,.3)'; g.lineWidth = 0.013; g.beginPath();
    for (let i = -14; i < 40; i++) { const sx = x0 + i * 0.12; g.moveTo(sx, 1.98); g.lineTo(sx + 1.5, 3.48); g.moveTo(sx, 1.98); g.lineTo(sx - 1.5, 3.48); }
    g.stroke(); g.restore();
    for (const px of [x0 + 0.02, x0 + 1.47, x1 - 0.08]) rect(px, 1.9, 0.06, 1.62, '#2c3358');
    rect(x0, 3.46, x1 - x0, 0.05, '#2c3358');
    rect(x0 + 0.22, 2.3, 0.66, 0.66, '#0a0c1c'); rect(x0 + 0.25, 2.33, 0.6, 0.6, '#2a5bd8'); text('P', x0 + 0.55, 2.62, 0.46, '#f2f6ff', { weight: 900 });
    glow(x0 + 0.55, 2.63, 0.95, C.blue, 0.3);
    glow(x0 + 1.7, 1.2, 3.2, C.cool, 0.36);
    vending(x0 + 0.62, '#c9d4e6', '#93a1bd', '#2f6fe0');
    vending(x0 + 1.74, '#b92b34', '#7d1b24', '#e6eaf2');
  }
  { // 6 · minimarket
    const x0 = 0.6, x1 = 7.6, H = 9.6, w = x1 - x0;
    wall(x0, x1, 3.55, H, '#1e2548', { tiles: 0.5 });
    cap(x0, x1, H, '#131834');
    for (let f = 0; f < 2; f++) {
      const y = 4.25 + f * 2.7;
      rect(x0, y - 0.21, w, 0.07, 'rgba(6,8,22,.5)');
      for (let i = 0; i < 3; i++) { const bx = x0 + 0.45 + i * 2.2; win(bx + 0.15, y + 0.12, 1.5, 1.75, state()); balc(bx, y, 1.8); }
    }
    ac(x0 + 2.35, 4.3); ac(x0 + 4.55, 7.0);
    rect(x0, 0, w, 3.0, '#0b1024');
    glow(x0 + 3.5, 1.5, 4.4, C.cool, 0.3, 1.25, 0.75);
    const gy = 0.4, gh = 2.42, gx = x0 + 0.14, gw = w - 0.28;
    rect(gx, gy, gw, gh, lin(0, gy, 0, gy + gh, [[0, '#86a8c6'], [0.6, '#c6dcf0'], [1, '#e9f4ff']]));
    for (let i = 0; i < 6; i++) rect(gx + 0.35 + i * 1.1, gy + gh - 0.17, 0.82, 0.05, '#ffffff');
    const PR = ['#ff6b6b', '#ffd166', '#06d6a0', '#4dabf7', '#f783ac', '#ffa94d', '#dfe4ea', '#b197fc'];
    for (const sx of [gx + 0.18, gx + 1.78, gx + 3.36]) {
      rect(sx - 0.04, gy, 1.36, 1.92, 'rgba(150,170,195,.55)');
      for (let r = 0; r < 4; r++) {
        rect(sx - 0.04, gy + 0.06 + r * 0.46, 1.36, 0.045, '#7e92ad');
        for (let i = 0; i < 9; i++) rect(sx + i * 0.143, gy + 0.105 + r * 0.46, 0.113, R(0.17, 0.33), pick(PR));
      }
    }
    const dx = x0 + 4.95;
    rect(dx - 0.06, gy - 0.1, 1.72, gh + 0.1, '#1b2444');
    for (let i = 0; i < 2; i++) {
      rect(dx + i * 0.82, gy - 0.05, 0.78, gh - 0.05, lin(0, gy, 0, gy + gh, [[0, '#9fbdd6'], [1, '#e3f0fb']]));
      rect(dx + i * 0.82, gy + 1.0, 0.78, 0.07, 'rgba(39,214,192,.8)'); rect(dx + i * 0.82, gy + 1.09, 0.78, 0.03, 'rgba(255,216,77,.85)');
    }
    rect(gx + gw - 0.2, gy, 0.2, 0.95, '#8ea3be');
    for (const mx of [gx + 1.62, gx + 3.22]) rect(mx, gy, 0.06, gh, '#1b2444');
    rect(gx, gy + gh - 0.38, gw, 0.05, '#1b2444');
    rect(gx + 0.1, gy + 1.5, 0.55, 0.72, 'rgba(255,90,120,.78)'); rect(gx + 2.05, gy + 1.56, 0.7, 0.46, 'rgba(255,200,60,.82)'); rect(gx + 3.6, gy + 1.45, 0.5, 0.78, 'rgba(70,140,255,.72)');
    rect(x0, 2.96, w, 0.66, '#0e1330');
    rect(x0 + 0.08, 3.02, w - 0.16, 0.54, lin(0, 3.02, 0, 3.56, [[0, '#14a896'], [1, '#2ee0c8']]));
    rect(x0 + 0.08, 3.02, w - 0.16, 0.11, '#ffd84d'); rect(x0 + 0.08, 3.13, w - 0.16, 0.035, '#ffffff');
    text('24H', x0 + 0.95, 3.37, 0.3, '#ffffff', { weight: 900 });
    for (let i = 0; i < 5; i++) glyph(x0 + 2.0 + i * 0.44, 3.21, 0.32, '#ffffff', 0.13);
    for (let i = 0; i < 3; i++) { rect(x1 - 0.62 - i * 0.45, 0.02, 0.4, 0.78, ['#2c3a58', '#32463c', '#4a3438'][i]); rect(x1 - 0.64 - i * 0.45, 0.8, 0.44, 0.07, '#55618c'); }
    glow(x0 + 3.5, 3.3, 3.6, [60, 230, 205], 0.2, 1.3, 0.28);
  }
  { // 7 · negozio chiuso con la croce della farmacia
    const x0 = 7.6, x1 = 12.6, H = 9.0;
    wall(x0, x1, 0, H, '#1f213a', { tiles: 0.4 });
    cap(x0, x1, H, '#12142a');
    for (let f = 0; f < 2; f++) for (let i = 0; i < 3; i++) win(x0 + 0.5 + i * 1.5, 3.85 + f * 2.6, 1.05, 1.45, state(), { cross: true });
    ac(x0 + 0.55, 3.2);
    rect(x0 + 0.5, 0.05, 3.0, 2.55, '#0a0c18');
    rect(x0 + 0.58, 0.1, 2.84, 2.42, lin(0, 0.1, 0, 2.52, [[0, '#3b4362'], [1, '#2a3050']]));
    for (let i = 0; i < 20; i++) rect(x0 + 0.58, 0.1 + i * 0.121, 2.84, 0.022, 'rgba(8,10,22,.55)');
    rect(x0 + 0.4, 2.72, 3.2, 0.5, '#2b3154');
    for (let i = 0; i < 5; i++) glyph(x0 + 0.72 + i * 0.55, 2.79, 0.36, 'rgba(160,175,220,.5)', 0.11);
    rect(x0 + 3.85, 0.05, 0.85, 2.2, '#121630'); rect(x0 + 3.95, 1.2, 0.65, 0.9, '#0b0f22');
    circle(x0 + 4.27, 2.5, 0.07, '#ffe6b0'); glow(x0 + 4.27, 2.45, 1.0, C.warm, 0.4);
    const cx = x1 - 0.75, cy = 4.35, a = 0.16, b = 0.46;
    rect(cx - 0.62, cy - 0.62, 1.24, 1.24, '#090b18');
    neonPath(() => { g.moveTo(cx - a, cy + b); g.lineTo(cx + a, cy + b); g.lineTo(cx + a, cy + a); g.lineTo(cx + b, cy + a); g.lineTo(cx + b, cy - a); g.lineTo(cx + a, cy - a); g.lineTo(cx + a, cy - b); g.lineTo(cx - a, cy - b); g.lineTo(cx - a, cy - a); g.lineTo(cx - b, cy - a); g.lineTo(cx - b, cy + a); g.lineTo(cx - a, cy + a); g.closePath(); }, C.green, 0.045);
    glow(cx, cy, 2.3, C.green, 0.3);
  }
  gate(12.6, 13.6);
  { // 8 · libreria caffè
    const x0 = 13.6, x1 = 19.6, H = 6.7;
    wall(x0, x1, 3.3, H, '#2b2238', { tiles: 0.16 });
    wall(x0, x1, 0, 3.3, '#1d2a2c');
    cap(x0, x1, H, '#17122a');
    for (let i = 0; i < 3; i++) win(x0 + 0.75 + i * 1.8, 4.2, 1.1, 1.6, i === 1 ? 'warm' : state(), { cross: true });
    const BK = ['#b5443c', '#d9a441', '#3d6fa3', '#5d8f5a', '#7a4f8c', '#d8c9a8', '#a8552b', '#2f4b6b'];
    for (const wx of [x0 + 0.4, x0 + 3.75]) {
      glow(wx + 0.92, 1.5, 2.3, C.warm, 0.28);
      rect(wx - 0.07, 0.55, 1.99, 2.0, '#0f1719');
      rect(wx, 0.62, 1.85, 1.86, lin(0, 0.62, 0, 2.48, [[0, '#d68a34'], [1, '#ffe9b5']]));
      for (let r = 0; r < 4; r++) {
        rect(wx, 0.62 + r * 0.46, 1.85, 0.05, '#5a3518');
        let bx = wx + 0.04;
        while (bx < wx + 1.76) { const bw = R(0.035, 0.08); rect(bx, 0.67 + r * 0.46, bw, R(0.24, 0.38), pick(BK)); bx += bw + 0.008; }
      }
      rect(wx + 0.9, 0.62, 0.05, 1.86, '#0f1719');
    }
    rect(x0 + 2.5, 0.05, 1.05, 2.5, '#0e1617'); rect(x0 + 2.6, 0.92, 0.85, 1.5, lin(0, 0.92, 0, 2.42, [[0, '#c9802f'], [1, '#ffe2a4']])); rect(x0 + 2.6, 0.15, 0.85, 0.65, '#1b292b'); rect(x0 + 3.33, 1.1, 0.04, 0.35, '#d9b468');
    // tenda a strisce
    for (let i = 0; i < 19; i++) {
      const ax = x0 + 0.15 + i * 0.3, col = i % 2 ? '#7c2431' : '#d7cab4';
      rect(ax, 2.72, 0.3, 0.52, lin(0, 2.72, 0, 3.24, [[0, col], [1, css(shade(hex(col), 0.55))]]));
      circle(ax + 0.15, 2.72, 0.15, col);
    }
    glow((x0 + x1) / 2, 2.55, 3.4, C.warm, 0.14, 1.5, 0.3);
    const sx = x1 - 0.62, sy = 3.95;
    rect(sx - 0.02, sy + 0.4, 0.04, 0.3, '#0c0e1c'); circle(sx, sy, 0.46, '#0b0d1b');
    neonPath(() => { g.moveTo(sx - 0.2, sy + 0.1); g.lineTo(sx - 0.16, sy - 0.18); g.lineTo(sx + 0.1, sy - 0.18); g.lineTo(sx + 0.14, sy + 0.1); g.closePath(); g.moveTo(sx + 0.13, sy + 0.04); g.quadraticCurveTo(sx + 0.3, sy - 0.02, sx + 0.11, sy - 0.12); g.moveTo(sx - 0.26, sy - 0.25); g.lineTo(sx + 0.2, sy - 0.25); }, C.amber, 0.03);
    glow(sx, sy, 1.4, C.amber, 0.28);
    for (const px of [x0 + 0.1, x0 + 5.45]) { rect(px, 0.02, 0.42, 0.4, '#3a2a22'); circle(px + 0.21, 0.72, 0.36, '#14302a'); circle(px + 0.05, 0.6, 0.24, '#183a30'); circle(px + 0.36, 0.58, 0.22, '#10281f'); }
    // terrazza con le lucine
    for (const px of [x0 + 0.5, x0 + 1.6, x0 + 4.6]) { circle(px, H + 0.55, 0.42, '#101c22'); circle(px + 0.35, H + 0.42, 0.3, '#0c171c'); }
    g.strokeStyle = 'rgba(8,10,22,.9)'; g.lineWidth = 0.02; g.beginPath(); g.moveTo(x0 - 0.1, H + 1.75); g.quadraticCurveTo((x0 + x1) / 2, H + 0.75, x1 + 0.1, H + 1.55); g.stroke();
    for (let i = 1; i < 15; i++) {
      const t = i / 15, bx = (1 - t) * (1 - t) * (x0 - 0.1) + 2 * t * (1 - t) * (x0 + x1) / 2 + t * t * (x1 + 0.1), by = (1 - t) * (1 - t) * (H + 1.75) + 2 * t * (1 - t) * (H + 0.75) + t * t * (H + 1.55);
      circle(bx, by - 0.05, 0.05, '#fff0c4'); glow(bx, by - 0.05, 0.55, C.warm, 0.5);
    }
    rect(x0, H + 0.2, 0.06, 1.6, '#0c0e1c'); rect(x1 - 0.06, H + 0.2, 0.06, 1.4, '#0c0e1c');
  }
  { // 9 · lavanderia a gettoni sotto gli uffici
    const x0 = 19.6, x1 = 25.6;
    wall(x0, x1, 0, 13.4, '#1a2238', { tiles: 0.7 });
    for (let f = 0; f < 4; f++) for (let i = 0; i < 4; i++) win(x0 + 0.45 + i * 1.38, 4.4 + f * 2.2, 1.05, 1.35, chance(0.28) ? 'cool' : 'dark');
    rect(x0 + 0.3, 3.0, 5.2, 0.72, '#0c1024');
    neon('COIN LAUNDRY', x0 + 2.9, 3.37, 0.34, C.cyan, { lw: 0.03 });
    glow(x0 + 2.9, 3.37, 3.0, C.cyan, 0.2, 1.5, 0.45);
    glow(x0 + 2.6, 1.4, 3.8, C.mint, 0.3, 1.2, 0.8);
    rect(x0 + 0.3, 0.05, 4.1, 2.75, '#0a0e20');
    rect(x0 + 0.4, 0.35, 3.9, 2.35, lin(0, 0.35, 0, 2.7, [[0, '#8fbfb0'], [0.6, '#cdeee2'], [1, '#eafff8']]));
    for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) {
      const mx = x0 + 0.5 + i * 0.76, my = 0.38 + r * 0.92;
      rect(mx, my, 0.7, 0.86, lin(0, my, 0, my + 0.86, [[0, '#b7c4cf'], [1, '#e6eef3']]));
      circle(mx + 0.35, my + 0.38, 0.27, '#5d6d80'); circle(mx + 0.35, my + 0.38, 0.21, r ? '#1d2c48' : '#28466e'); circle(mx + 0.28, my + 0.45, 0.06, 'rgba(255,255,255,.5)');
      rect(mx + 0.08, my + 0.72, 0.3, 0.06, '#53627a'); circle(mx + 0.58, my + 0.75, 0.035, '#4dff9a');
    }
    rect(x0 + 0.4, 2.32, 3.9, 0.05, '#0a0e20');
    rect(x0 + 4.6, 0.05, 1.0, 2.6, '#0a0e20'); rect(x0 + 4.68, 0.12, 0.84, 2.45, lin(0, 0.12, 0, 2.57, [[0, '#93c4b4'], [1, '#effcf7']]));
    rect(x0 + 5.38, 1.05, 0.04, 0.4, '#3a4a5a');
  }

  // pali della luce, lampioni e cavi
  const lamps = [], poles = [[-14.0, 1], [-0.95, 1], [13.1, 1], [25.3, -1]];
  for (const [x, dir] of poles) {
    rect(x - 0.11, 0, 0.22, 9.3, lin(x - 0.11, 0, x + 0.11, 0, [[0, '#2c3256'], [0.4, '#161a32'], [1, '#0b0e1f']]));
    rect(x - 0.9, 8.4, 1.8, 0.09, '#141830'); rect(x - 0.7, 7.8, 1.4, 0.08, '#141830');
    for (const ox of [-0.85, -0.45, 0.45, 0.85]) rect(x + ox - 0.03, 8.49, 0.06, 0.12, '#3b4470');
    rect(x + 0.13 * dir - (dir < 0 ? 0.42 : 0), 6.55, 0.42, 0.78, lin(x, 0, x + 0.6 * dir, 0, [[0, '#2a3055'], [1, '#474f78']]));
    const hx = x + dir * 0.95, hy = 5.3;
    line(x, 5.6, hx, hy + 0.08, 0.06, '#1b2040');
    rect(hx - 0.28, hy - 0.03, 0.56, 0.11, '#2a3052'); rect(hx - 0.22, hy - 0.08, 0.44, 0.05, '#fff6dc');
    lamps.push(hx);
  }
  g.strokeStyle = 'rgba(8,10,22,.92)'; g.lineCap = 'round';
  const xs = [-27, -14.0, -0.95, 13.1, 25.3, 28];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], sag = (b - a) * 0.045;
    for (const [off, y, lw] of [[-0.85, 8.6, 0.022], [-0.45, 8.6, 0.022], [0.45, 8.6, 0.022], [0.85, 8.6, 0.022], [-0.6, 7.86, 0.03], [0.6, 7.86, 0.03], [0, 7.1, 0.05]]) {
      g.lineWidth = lw; g.beginPath(); g.moveTo(a + off, y); g.quadraticCurveTo((a + b) / 2 + off, y - sag * 2 - (y < 7.5 ? 0.3 : 0), b + off, y); g.stroke();
    }
  }
  g.lineWidth = 0.02;
  for (const [x0, y0, x1, y1] of [[-14.0, 7.8, -10.2, 6.1], [-14.0, 7.8, -17.2, 8.9], [-0.95, 7.8, -4.3, 8.6], [-0.95, 7.8, 2.6, 8.9], [13.1, 7.8, 10.4, 8.4], [13.1, 7.8, 16.0, 6.3]]) {
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - 0.35, x1, y1); g.stroke();
  }
  // coni di luce dei lampioni
  for (const hx of lamps) {
    g.save(); g.globalCompositeOperation = 'lighter';
    g.fillStyle = lin(0, 5.25, 0, 0, [[0, rgba(C.lamp, 0.2)], [0.5, rgba(C.lamp, 0.08)], [1, rgba(C.lamp, 0.03)]]);
    g.beginPath(); g.moveTo(hx - 0.2, 5.25); g.lineTo(hx + 0.2, 5.25); g.lineTo(hx + 2.5, 0); g.lineTo(hx - 2.5, 0); g.closePath(); g.fill(); g.restore();
    glow(hx, 5.2, 0.55, C.lamp, 0.9); glow(hx, 4.9, 2.4, C.lamp, 0.13);
  }
  return { cv, lamps };
}

/* ---------- asfalto visto dall'alto: il motore lo stende in prospettiva ---------- */
function drawGround(lamps, plain) {
  const cv = mk(4096, 1024), SZ = 1024 / 6.3, P = pen(cv, 80, -25.6, 8 * SZ, SZ), { g, rect, glow, circle } = P;
  rect(-25.6, 1.7, 51.2, 6.3, '#13172b');
  if (plain) {           // asfalto senza strisce né luci dipinte: va sotto un fondale dell'utente
    for (let i = 0; i < 230; i++) {
      const x = R(-25.6, 25.6), z = R(1.7, 8), r = R(0.4, 1.8), dark = chance(0.6);
      g.save(); g.translate(x, z); g.scale(R(1.5, 4), 1);
      const rg = g.createRadialGradient(0, 0, 0, 0, 0, r), c = dark ? [5, 6, 14] : [44, 50, 84];
      rg.addColorStop(0, rgba(c, dark ? 0.35 : 0.2)); rg.addColorStop(1, rgba(c, 0));
      g.fillStyle = rg; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
    }
    for (let i = 0; i < 300; i++) rect(R(-25.6, 25.6), R(1.7, 8), R(0.05, 0.5), R(0.02, 0.07), 'rgba(8,9,20,.32)');
    return cv;
  }
  for (let i = 0; i < 170; i++) {
    const x = R(-25.6, 25.6), z = R(1.7, 6.1), r = R(0.4, 1.8), dark = chance(0.6);
    g.save(); g.translate(x, z); g.scale(R(1.5, 4), 1);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, r), c = dark ? [5, 6, 14] : [44, 50, 84];
    rg.addColorStop(0, rgba(c, dark ? 0.35 : 0.2)); rg.addColorStop(1, rgba(c, 0));
    g.fillStyle = rg; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
  }
  rect(-25.6, 4.15, 51.2, 0.5, 'rgba(4,5,12,.2)'); rect(-25.6, 2.35, 51.2, 0.55, 'rgba(4,5,12,.2)');
  // segnaletica
  rect(-25.6, 5.8, 51.2, 0.12, 'rgba(214,220,240,.5)');
  for (let x = -25.6; x < 25.6; x += 6) rect(x, 3.25, 3, 0.14, 'rgba(232,206,120,.42)');
  rect(-3.6, 1.7, 4.2, 4.0, '#13172b');
  for (let i = 0; i < 5; i++) rect(-3.35, 5.15 - i * 0.88, 3.7, 0.46, 'rgba(218,224,244,.62)');
  circle(6.2, 4.3, 0.42, '#0b0d1a'); circle(6.2, 4.3, 0.36, '#1d2238'); circle(6.2, 4.3, 0.26, '#0f1224');
  for (let i = 0; i < 6; i++) rect(6.2 - 0.33, 4.3 - 0.3 + i * 0.11, 0.66, 0.03, 'rgba(60,68,105,.7)');
  for (let i = 0; i < 260; i++) { const x = R(-25.6, 25.6), z = R(1.7, 6.0); rect(x, z, R(0.05, 0.5), R(0.02, 0.07), 'rgba(8,9,20,.32)'); }
  // cordolo e marciapiede
  rect(-25.6, 6.08, 51.2, 0.08, '#070812');
  rect(-25.6, 6.16, 51.2, 0.16, '#3d4466');
  rect(-25.6, 6.32, 51.2, 1.68, '#272d48');
  g.strokeStyle = 'rgba(8,10,24,.5)'; g.lineWidth = 0.02; g.beginPath();
  for (let r = 0; r < 6; r++) {
    const z = 6.32 + r * 0.28;
    g.moveTo(-25.6, z); g.lineTo(25.6, z);
  }
  g.stroke();
  g.lineWidth = 0.014; g.beginPath();
  for (let r = 0; r < 6; r++) for (let x = -25.6 + (r % 2) * 0.3; x < 25.6; x += 0.6) { g.moveTo(x, 6.32 + r * 0.28); g.lineTo(x, 6.6 + r * 0.28); }
  g.stroke();
  rect(-25.6, 7.0, 51.2, 0.3, '#7d6722');
  for (let x = -25.6; x < 25.6; x += 0.3) rect(x, 7.0, 0.02, 0.3, 'rgba(30,22,4,.55)');
  for (let x = -24; x < 25.6; x += 8.7) { rect(x, 6.0, 0.5, 0.1, '#05060e'); for (let i = 0; i < 5; i++) rect(x + 0.04 + i * 0.1, 6.0, 0.03, 0.1, '#2a3050'); }
  // la luce dei negozi e dei lampioni si allarga sul marciapiede
  const spills = [[-23.7, C.cool, 0.34, 1.7, 1], [-18.3, C.rose, 0.5, 2.5, 1.2], [-10.55, C.amber, 0.6, 2.3, 1.1], [-8.5, C.warm, 0.38, 1.7, 1],
    [-5.4, C.amber, 0.2, 1.0, 1], [-5.2, C.pink, 0.26, 2.3, 1.3], [-0.85, C.cool, 0.78, 2.3, 1.1], [4.1, C.cool, 0.72, 3.0, 1.7], [11.85, C.green, 0.22, 1.7, 1],
    [14.9, C.warm, 0.45, 1.9, 1], [18.3, C.warm, 0.45, 1.9, 1], [22.2, C.mint, 0.52, 2.5, 1.4]];
  for (const [x, c, a, r, sx] of spills) glow(x, 8.0, r, c, a, sx, 1);
  for (const hx of lamps) glow(hx, 7.6, 2.4, C.lamp, 0.34, 1.2, 1);
  return cv;
}

/* ---------- piccoli elementi animati ---------- */
function drawBarNeon() {      // x -7.0…-2.6, y 2.2…4.4
  const cv = mk(352, 176), P = pen(cv, 80, -7.0, 176 + 2.2 * 80), { g, neon, neonPath, glow } = P;
  neon('BAR', -5.2, 3.2, 0.62, C.pink, { lw: 0.046 });
  const gx = -3.75, gy = 3.2;
  neonPath(() => { g.moveTo(gx - 0.26, gy + 0.3); g.lineTo(gx + 0.26, gy + 0.3); g.lineTo(gx, gy - 0.02); g.closePath(); g.moveTo(gx, gy - 0.02); g.lineTo(gx, gy - 0.3); g.moveTo(gx - 0.14, gy - 0.3); g.lineTo(gx + 0.14, gy - 0.3); g.moveTo(gx + 0.1, gy + 0.18); g.lineTo(gx + 0.24, gy + 0.42); }, C.cyan, 0.03);
  glow(-4.9, 3.2, 1.9, C.pink, 0.3, 1.25, 0.55);
  return cv;
}
function drawLantern() {      // 1,6 × 2,0 m intorno alla lanterna
  const cv = mk(160, 200), P = pen(cv, 100, -0.8, 150), { g, rect, glow, glyph } = P;
  rect(-0.006, 0.4, 0.012, 0.1, '#0a0a12');
  glow(0, 0, 0.75, [255, 110, 70], 0.42);
  g.save(); g.scale(1, 1.22);
  const rg = g.createRadialGradient(0, 0.02, 0.02, 0, 0, 0.27);
  rg.addColorStop(0, '#ffb489'); rg.addColorStop(0.55, '#f0553a'); rg.addColorStop(1, '#a7241d');
  g.fillStyle = rg; g.beginPath(); g.arc(0, 0, 0.26, 0, 7); g.fill(); g.restore();
  g.strokeStyle = 'rgba(90,16,14,.45)'; g.lineWidth = 0.008;
  for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(-0.25, i * 0.075); g.quadraticCurveTo(0, i * 0.075 - 0.02, 0.25, i * 0.075); g.stroke(); }
  rect(-0.13, 0.3, 0.26, 0.06, '#120a0c'); rect(-0.13, -0.36, 0.26, 0.06, '#120a0c');
  glyph(-0.13, -0.14, 0.26, 'rgba(30,8,10,.9)', 0.13);
  return cv;
}
function drawSoft(c, inner) {
  const cv = mk(64, 64), g = cv.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, rgba(c, 1)); rg.addColorStop(inner || 0.25, rgba(c, 0.5)); rg.addColorStop(1, rgba(c, 0));
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  return cv;
}
function drawTv() {
  const cv = mk(64, 72), g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 64, 72);
  gr.addColorStop(0, 'rgba(120,170,255,.9)'); gr.addColorStop(1, 'rgba(210,225,255,.9)');
  g.fillStyle = gr; g.fillRect(6, 6, 52, 60);
  return cv;
}
function drawPole() {         // palo sfocato in primo piano: 0,5 × 4,6 m
  const cv = mk(20, 184), g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 20, 0);
  gr.addColorStop(0, 'rgba(4,5,12,0)'); gr.addColorStop(0.3, 'rgba(4,5,12,1)'); gr.addColorStop(0.62, 'rgba(10,13,28,1)'); gr.addColorStop(0.78, 'rgba(60,80,150,.9)'); gr.addColorStop(1, 'rgba(4,5,12,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 20, 184);
  return cv;
}

/* ---------- la scena: i livelli in ordine di profondità ---------- */
function build(engine) {
  const tex = c => engine.texture(c);
  const far = [], main = drawMain();
  const farCv = drawFar(far);
  const red = tex(drawSoft([255, 60, 50]));
  const flicker = t => { const k = Math.sin(t * 0.7) + Math.sin(t * 1.13 + 1.7); return k > 1.5 ? (Math.sin(t * 43) > 0.2 ? 1 : 0.1) : 0.96 + 0.04 * Math.sin(t * 60); };
  const tv = t => 0.22 + 0.1 * Math.sin(t * 3.1) + 0.14 * Math.sign(Math.sin(t * 1.7 + Math.sin(t * 0.9) * 3));
  const beacons = far.filter((p, i) => i % 2 === 0).slice(0, 7).map((p, i) => ({ tex: red, x: p[0] - 3.5, y: p[1] + 3.5, w: 7, h: 7, add: true, intensity: t => Math.pow(0.5 + 0.5 * Math.sin(t * 2.1 + i * 1.9), 6) }));
  const fore = [];
  const pole = tex(drawPole());
  for (const x of [-15.2, -8.4, 7.3, 18.6]) fore.push({ tex: pole, x, y: 4.4, w: 0.42, h: 4.6, z: 1.6 });

  const cast = global.Personaggio.create(engine, { x: -1.1, z: 6.9 });

  const scene = {
    cast,
    setup: { focal: 480, horizon: 680, eye: 1.5, zFacade: 8, xMin: -25.6, xMax: 25.6, zNear: 1.7 },
    hazeColor: [0.17, 0.15, 0.34],
    ground: { tex: tex(drawGround(main.lamps)), x0: -25.6, x1: 25.6, zFar: 8, zNear: 1.7 },
    nodes: [
      { group: 'sky', type: 'sprites', z: 5000, flash: 0.55, sprites: [{ tex: tex(drawSky()), x: -13000, y: 7300, w: 26000, h: 8000 }] },
      { group: 'far', type: 'sprites', z: 70, haze: 0.5, flash: 0.2, sprites: [{ tex: tex(farCv), x: -182, y: 101, w: 364, h: 102 }].concat(beacons) },
      { group: 'fog', type: 'fog', z: 48, density: 0.5, color: [0.2, 0.17, 0.38], scale: 0.012, drift: 0.0025, base: 0.55, fall: 0.03 },
      { group: 'mid', type: 'sprites', z: 22, haze: 0.2, flash: 0.1, sprites: [{ tex: tex(drawMid()), x: -62, y: 796 / 24, w: 124, h: 940 / 24 }] },
      { group: 'fog', type: 'fog', z: 14, density: 0.4, color: [0.15, 0.14, 0.3], scale: 0.035, drift: 0.004, base: 0.25, fall: 0.12 },
      { group: 'main', type: 'sprites', z: 8, flash: 0.05, sprites: [
        { tex: tex(main.cv), x: -25.6, y: 13.2, w: 51.2, h: 13.3 },
        { tex: tex(drawBarNeon()), x: -7.0, y: 4.4, w: 4.4, h: 2.2, add: true, intensity: flicker },
        { tex: tex(drawTv()), x: -6.85, y: 8.15, w: 1.35, h: 1.6, add: true, intensity: tv },
        { tex: tex(drawLantern()), x: -12.75, y: 3.66, w: 1.6, h: 2.0, sway: { amp: 0.07, freq: 1.3, px: 0.5, py: 0.5 } }
      ] },
      { group: 'main', type: 'puffs', z: 7.9, x: -7.96, y: 7.2, rate: 2.2, life: 3.4, size: 0.9, rise: 0.55, alpha: 0.13, color: [0.86, 0.84, 0.95], tex: tex(drawSoft([255, 255, 255], 0.4)) },
      cast.node,
      { group: 'fog', type: 'fog', z: 5.2, density: 0.3, color: [0.12, 0.13, 0.26], lit: 0.6, scale: 0.11, drift: 0.012, base: 0.04, fall: 0.9 },
      { group: 'fore', type: 'sprites', z: 1.45, sprites: fore }
    ]
  };
  // riferimenti per l'officina delle scene: i quattro livelli di immagini e il loro stato di partenza
  const byGroup = g => scene.nodes.find(n => n.group === g && n.type === 'sprites');
  scene.layers = { sky: byGroup('sky'), far: byGroup('far'), mid: byGroup('mid'), main: byGroup('main') };
  for (const k in scene.layers) { const n = scene.layers[k]; n.baseSprites = n.sprites; n.baseZ = n.z; }
  scene.puffs = scene.nodes.find(n => n.type === 'puffs');
  scene.baseSetup = Object.assign({}, scene.setup);
  scene.groundFull = scene.ground.tex;
  scene.groundPlain = null;
  scene.plainGround = () => scene.groundPlain || (scene.groundPlain = tex(drawGround([], true)));
  return scene;
}

global.SceneRain = { build };
})(window);
