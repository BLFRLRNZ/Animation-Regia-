/* Personaggio provvisorio (tappa 2): disegnato a pezzi dal codice, mosso da uno scheletro.
   Le azioni sono poche pose chiave: tutto quello che sta in mezzo lo calcola il motore.
   Quando ci saranno i disegni veri basterà sostituire l'immagine dei pezzi. */
(function (global) {
'use strict';
const AE = global.AnimeEngine, AF = global.AnimeFisica, clamp = AE.clamp, RAD = Math.PI / 180;

/* ---------- i pezzi, tutti in un'immagine sola: [x, y, larghezza, altezza] ---------- */
const AT = {
  torso: [2, 2, 92, 160], arm: [98, 2, 36, 150], leg: [138, 2, 46, 230], pony: [188, 2, 34, 150], scarf: [226, 2, 40, 250],
  head: [270, 2, 100, 104], blink: [374, 2, 100, 104], smear: [478, 2, 24, 128], fist: [270, 110, 32, 32], shoe: [306, 110, 72, 34],
  wrap: [382, 110, 64, 40], shadow: [270, 150, 96, 40], spark: [370, 154, 96, 96], box: [2, 260, 112, 112], cone: [118, 260, 92, 126], can: [214, 260, 26, 44]
};
/* ---------- il viso ----------
   La testa di base ha il viso a riposo. Gli occhi e la bocca delle altre espressioni sono pezzetti presi dalle stesse due zone
   di altre teste intere (una per espressione) e sovrapposti alla testa di base: basta disegnare qualche testa in più,
   e tutto il resto del capo resta fermo mentre il viso cambia. */
const HEADS = { hBlink: 'e', hHalf: 'm', hOpen: 'm', hSmile: 'em', hSad: 'em', hAngry: 'em', hWow: 'em' };      // da ogni testa: e = occhi, m = bocca
const FACES = { hBlink: { eye: 'closed' }, hHalf: { mouth: 'half' }, hOpen: { mouth: 'open' }, hSmile: { eye: 'happy', mouth: 'smile' }, hSad: { eye: 'sad', mouth: 'frown' }, hAngry: { eye: 'angry', mouth: 'grit' }, hWow: { eye: 'wide', mouth: 'o' } };
const ZONES0 = { eyes: [0.55, 29 / 104, 0.28, 37 / 104], mouth: [0.61, 66 / 104, 0.24, 18 / 104] };      // le due zone sulla testa provvisoria, come frazioni del suo riquadro
const OVER = [];                                     // i pezzetti del viso: eBlink, mOpen, eSmile, mSmile…
{
  let ne = 0, nm = 0;
  for (const h in HEADS) for (const z of HEADS[h]) { const k = z + h.slice(1); OVER.push(k); AT[k] = z === 'e' ? [2 + 46 * ne++, 392, 44, 44] : [2 + 42 * nm++, 440, 40, 32]; }
}
const headOf = k => 'h' + k.slice(1);                // da quale testa viene un pezzetto
/* Le espressioni: quali occhi e quale bocca a riposo. Mentre parla la bocca passa a quelle socchiusa e aperta. */
const EXPR = {
  neutra: { name: 'Neutra', eyes: null, mouth: null },
  sorriso: { name: 'Sorriso', eyes: 'eSmile', mouth: 'mSmile' },
  triste: { name: 'Tristezza', eyes: 'eSad', mouth: 'mSad' },
  rabbia: { name: 'Rabbia', eyes: 'eAngry', mouth: 'mAngry' },
  sorpresa: { name: 'Sorpresa', eyes: 'eWow', mouth: 'mWow' }
};
const SC = 4, SIZE = 512 * SC;                       // il foglio dei pezzi è disegnato a 4×
/* Il viso in grande. In un primo piano la testa riempie lo schermo, e a 4× si vedrebbe sgranata: per questo la testa, i pezzetti del viso
   e il giro di sciarpa attorno al collo stanno una seconda volta, molto più grandi, a destra del foglio. L'immagine che il motore usa
   è quindi larga il doppio; qui le caselle sono già in pixel: [x, y, larghezza, altezza]. */
const SH = 10, WIDE = 2 * SIZE;
const HI = { head: [SIZE + 4, 4, AT.head[2] * SH, AT.head[3] * SH], wrap: [SIZE + 1460, 900, AT.wrap[2] * 8, AT.wrap[3] * 8] };
{
  let ne = 0, nm = 0;
  for (const k of OVER) {
    if (k[0] === 'e') { HI[k] = [SIZE + 1012 + 448 * (ne % 2), 4 + 448 * (ne >> 1), AT[k][2] * SH, AT[k][3] * SH]; ne++; }
    else { HI[k] = [SIZE + 4 + 408 * (nm % 2), 1052 + 328 * (nm >> 1), AT[k][2] * SH, AT[k][3] * SH]; nm++; }
  }
}
const cell = k => HI[k] || AT[k].map(v => v * SC);   // dove sta un pezzo nell'immagine del motore, in pixel
const UV = {};
for (const k in AT) { const r = cell(k), e = OVER.indexOf(k) >= 0 ? 0 : 0.5 * r[2] / AT[k][2]; UV[k] = [(r[0] + e) / WIDE, (r[1] + e) / SIZE, (r[0] + r[2] - e) / WIDE, (r[1] + r[3] - e) / SIZE]; }
const BODY = ['head', 'torso', 'arm', 'leg', 'fist', 'shoe', 'pony', 'scarf'];
const LINE = '#0b0d1c', SKIN = '#f6d3b3', SKIN_SH = '#dba98a', HOOD = '#e4e8f2', HOOD_SH = '#aeb5cc', PANT = '#2e3560', PANT_SH = '#1d2244', HAIR = '#1c2244', HAIR_HI = '#46549a', SCARF = '#de2b40', SCARF_SH = '#a11832';
/* Gli attrezzi per disegnare su una tela: contorno, forma piena con ombra, rettangolo arrotondato. */
function pen(g) {
  const ink = w => { g.strokeStyle = LINE; g.lineWidth = w || 2.4; g.stroke(); };
  // riempie una forma, ci dipinge dentro l'ombra, poi ripassa il contorno
  const shape = (path, fill, shade) => { path(); g.fillStyle = fill; g.fill(); if (shade) { g.save(); path(); g.clip(); shade(); g.restore(); } path(); ink(); };
  const rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
  return { ink, shape, rr };
}
/* La testa provvisoria, di profilo, in un riquadro 100 × 104. face dice quali occhi e quale bocca disegnare. */
function paintHead(g, face) {
  const { ink, shape } = pen(g), eye = (face && face.eye) || 'open', mouth = (face && face.mouth) || 'closed';
  const ell = (x, y, rx, ry, fill) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } };
  const curve = (x0, y0, cx, cy, x1, y1, w) => { g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); ink(w); };
  g.fillStyle = SKIN_SH; g.fillRect(40, 72, 17, 32);
  g.beginPath(); g.moveTo(40, 74); g.lineTo(40, 104); g.moveTo(57, 80); g.lineTo(57, 104); ink(2);
  shape(() => { g.beginPath(); g.moveTo(48, 15); g.bezierCurveTo(66, 15, 77, 28, 77, 44); g.lineTo(79, 49); g.lineTo(86, 57); g.lineTo(79, 61); g.lineTo(80.5, 66); g.lineTo(79, 71); g.quadraticCurveTo(78, 80, 70, 83); g.quadraticCurveTo(58, 85, 48, 77); g.quadraticCurveTo(20, 78, 18, 46); g.quadraticCurveTo(18, 15, 48, 15); g.closePath(); },
    SKIN, () => {
      g.fillStyle = SKIN_SH; g.beginPath(); g.moveTo(40, 62); g.quadraticCurveTo(56, 84, 82, 79); g.lineTo(82, 100); g.lineTo(30, 100); g.closePath(); g.fill();
      ell(66.5, 61.4, eye === 'happy' ? 6.4 : 5.6, eye === 'happy' ? 3.6 : 3.1, eye === 'happy' ? 'rgba(240,96,104,.5)' : eye === 'angry' ? 'rgba(240,110,110,.16)' : 'rgba(240,110,110,.3)');
    });
  ell(45, 55, 4.5, 6.5, SKIN_SH); ink(1.6);
  // occhi
  if (eye === 'closed') curve(64, 51, 68, 54, 72, 51, 2);
  else if (eye === 'happy') { curve(63.4, 52.8, 68, 45.8, 72.8, 52.2, 2.3); g.beginPath(); for (const x of [63.6, 66.2, 68.8]) { g.moveTo(x, 62.8); g.lineTo(x + 1.6, 60); } ink(0.8); }
  else if (eye === 'sad') {
    ell(68, 52, 3.4, 5.4, '#171a30'); ell(68.2, 53.8, 2.2, 2.9, '#6b7fd6'); ell(69.4, 51.2, 1.2, 1.2, '#fff'); ell(67, 55.4, 0.9, 0.9, '#fff');
    g.fillStyle = SKIN; g.beginPath(); g.moveTo(61.5, 41); g.lineTo(74.8, 41); g.lineTo(74.8, 46.6); g.lineTo(61.5, 50.4); g.closePath(); g.fill();      // la palpebra pesa verso l'esterno
    curve(62.8, 50, 68, 47.4, 73.6, 46.8, 2.1);
  } else if (eye === 'angry') {
    ell(68, 51.2, 3.5, 5.3, '#171a30'); ell(68.5, 52.7, 2, 2.7, '#6b7fd6'); ell(69.5, 50.6, 1, 1, '#fff');
    g.fillStyle = SKIN; g.beginPath(); g.moveTo(61.5, 40.5); g.lineTo(74.8, 40.5); g.lineTo(74.8, 49); g.lineTo(61.5, 44.6); g.closePath(); g.fill();      // la palpebra scende di traverso sull'occhio
    g.beginPath(); g.moveTo(62.6, 44.8); g.lineTo(73.8, 48.6); ink(2.3);
  } else if (eye === 'wide') {
    ell(68, 50, 4.7, 7.1, '#fff'); ink(1.7); ell(68.7, 50.5, 2, 2.7, '#171a30'); ell(69.4, 49.5, 0.8, 0.8, '#fff');
  } else {
    ell(68, 50.5, 3.6, 6.2, '#171a30'); ell(68.4, 52.5, 2.2, 3.2, '#6b7fd6'); ell(69.4, 47.6, 1.5, 1.5, '#fff');
    curve(63.5, 45.5, 68, 42.5, 72.5, 45.5, 2);
  }
  // bocca: di profilo sta sulla guancia, come negli anime, così il mento non cambia forma quando si apre
  if (mouth === 'half') { ell(75.5, 71.8, 2.7, 1.9, '#6a2330'); ink(1.3); }
  else if (mouth === 'open') {
    ell(74.9, 72.7, 3.2, 3.8, '#6a2330');
    g.save(); g.clip(); ell(74.7, 75.7, 2.6, 1.9, '#e0788a'); g.restore();
    ell(74.9, 72.7, 3.2, 3.8); ink(1.4);
  } else if (mouth === 'smile') curve(73.4, 70.2, 76.8, 73.8, 79.4, 69.4, 1.7);
  else if (mouth === 'frown') curve(73.6, 73.3, 76.6, 69.6, 79.2, 72.3, 1.7);
  else if (mouth === 'grit') {
    g.beginPath(); g.moveTo(73.2, 70); g.lineTo(78.8, 70.5); g.lineTo(78.5, 73.5); g.lineTo(73.7, 73.1); g.closePath(); g.fillStyle = '#fff'; g.fill(); ink(1.3);
    g.beginPath(); g.moveTo(73.5, 71.6); g.lineTo(78.6, 72); g.moveTo(75.2, 70.3); g.lineTo(75.3, 73.2); g.moveTo(77, 70.4); g.lineTo(77, 73.3); ink(0.8);
  } else if (mouth === 'o') { ell(76.2, 72, 1.9, 2.3, '#6a2330'); ink(1.3); }
  else { g.beginPath(); g.moveTo(74.5, 71.5); g.lineTo(79, 70.5); ink(1.5); }
  shape(() => { g.beginPath(); g.moveTo(74, 31); g.bezierCurveTo(72, 4, 18, 0, 11, 40); g.quadraticCurveTo(10, 62, 22, 78); g.quadraticCurveTo(32, 78, 36, 70); g.quadraticCurveTo(34, 56, 40, 46); g.lineTo(46, 72); g.quadraticCurveTo(52, 58, 50, 40); g.lineTo(58, 47); g.lineTo(61, 33); g.lineTo(68, 43); g.closePath(); },
    HAIR, () => { g.strokeStyle = HAIR_HI; g.lineWidth = 3.2; g.beginPath(); g.moveTo(22, 34); g.quadraticCurveTo(40, 12, 62, 20); g.stroke(); });
  // il sopracciglio si disegna sopra i capelli, come negli anime: è lui che fa l'espressione
  if (eye === 'happy') curve(62, 38.4, 68, 35.4, 74, 38.4, 1.8);
  else if (eye === 'sad') curve(61.6, 43, 67, 39, 74.4, 35.6, 2);
  else if (eye === 'angry') curve(61.2, 36, 68, 39.4, 75.2, 42, 2.4);
  else if (eye === 'wide') curve(62, 35.4, 68, 31.8, 74, 34.8, 1.8);
  else curve(62, 39, 68, 36.5, 74, 39.5, 1.8);
  g.fillStyle = SCARF; g.beginPath(); g.ellipse(13, 45, 4.5, 6.5, 0, 0, 7); g.fill(); ink(1.6);
}
/* Una tela con una testa provvisoria: in grande per il motore, oppure alla scala del foglio (s) per mostrarla nell'officina. */
function headCanvas(face, s) {
  s = s || SH;
  const c = document.createElement('canvas');
  c.width = AT.head[2] * s; c.height = AT.head[3] * s;
  const g = c.getContext('2d');
  g.scale(s, s); g.lineJoin = 'round'; g.lineCap = 'round';
  paintHead(g, face);
  return c;
}
/* Il rettangolo che contiene il disegno (dove non è trasparente): [x, y, larghezza, altezza]. */
const boxes = new WeakMap();                         // una testa serve per più pezzetti: il suo contorno si cerca una volta sola
function boxOf(c) {
  if (boxes.has(c)) return boxes.get(c);
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (d[i] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const b = x1 < x0 || y1 < y0 ? [0, 0, w, h] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
  boxes.set(c, b);
  return b;
}
/* Prende una zona del viso (z, frazioni del riquadro della testa di base) da un'altra testa e la mette nella sua casella del foglio.
   Le due teste vengono fatte combaciare sul contorno del disegno, così non importa se sono state incorniciate un po' più larghe o più strette.
   I bordi del pezzetto sfumano, per non lasciare una riga dove si appoggia sulla testa di base. */
function cutZone(g, main, other, z, key) {
  const a = cell(key), W = main.width, H = main.height, bm = boxOf(main), bo = boxOf(other);
  const sx = bo[0] + (z[0] * W - bm[0]) / bm[2] * bo[2], sy = bo[1] + (z[1] * H - bm[1]) / bm[3] * bo[3], sw = z[2] * W / bm[2] * bo[2], sh = z[3] * H / bm[3] * bo[3];
  const t = document.createElement('canvas');
  t.width = a[2]; t.height = a[3];
  const tg = t.getContext('2d');
  tg.imageSmoothingQuality = 'high';
  // la parte della zona che cade fuori dalla testa resta vuota (alcuni browser non disegnano niente se il ritaglio esce dall'immagine)
  const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(other.width, sx + sw), y1 = Math.min(other.height, sy + sh);
  if (x1 - x0 >= 1 && y1 - y0 >= 1 && sw > 0 && sh > 0) tg.drawImage(other, x0, y0, x1 - x0, y1 - y0, (x0 - sx) / sw * a[2], (y0 - sy) / sh * a[3], (x1 - x0) / sw * a[2], (y1 - y0) / sh * a[3]);
  const im = tg.getImageData(0, 0, a[2], a[3]), p = im.data, fx = a[2] * 0.12, fy = a[3] * 0.12;
  for (let y = 0, i = 0; y < a[3]; y++) for (let x = 0; x < a[2]; x++, i += 4) {
    const k = Math.min(1, (x + 0.5) / fx, (a[2] - x - 0.5) / fx, (y + 0.5) / fy, (a[3] - y - 0.5) / fy);
    if (k < 1) p[i + 3] = p[i + 3] * k * k * (3 - 2 * k);
  }
  tg.putImageData(im, 0, 0);
  g.clearRect(a[0] - 2, a[1] - 2, a[2] + 4, a[3] + 4);
  g.drawImage(t, a[0], a[1]);
}
let sheet0 = null, sheetTimer = 0;
function drawSheet() {
  // è un'immagine grande: resta in memoria finché serve (mentre si lavora al personaggio la si chiede di continuo) e poco dopo l'ultimo uso si libera;
  // rifarla costa un decimo di secondo. Chi la riceve la usa subito, senza tenerla da parte
  clearTimeout(sheetTimer);
  sheetTimer = setTimeout(() => { if (sheet0) { sheet0.width = sheet0.height = 0; sheet0 = null; } }, 20000);
  if (sheet0) return sheet0;
  const cv = sheet0 = document.createElement('canvas');
  cv.width = WIDE; cv.height = SIZE;
  const g = cv.getContext('2d');
  g.scale(SC, SC);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const part = (k, fn) => { const r = AT[k]; g.save(); g.translate(r[0], r[1]); g.beginPath(); g.rect(0, 0, r[2], r[3]); g.clip(); fn(); g.restore(); };
  const { ink, shape, rr } = pen(g);

  part('torso', () => {
    shape(() => { g.beginPath(); g.moveTo(31, 9); g.quadraticCurveTo(7, 14, 10, 43); g.quadraticCurveTo(22, 53, 38, 40); g.closePath(); }, HOOD_SH);
    shape(() => { g.beginPath(); g.moveTo(24, 158); g.bezierCurveTo(20, 120, 14, 82, 20, 52); g.bezierCurveTo(24, 32, 34, 20, 40, 7); g.lineTo(54, 7); g.bezierCurveTo(58, 24, 76, 42, 78, 64); g.bezierCurveTo(80, 92, 72, 122, 72, 158); g.closePath(); },
      HOOD, () => { g.fillStyle = HOOD_SH; g.beginPath(); g.moveTo(0, 0); g.lineTo(42, 0); g.bezierCurveTo(30, 52, 34, 112, 40, 160); g.lineTo(0, 160); g.closePath(); g.fill(); g.fillStyle = 'rgba(70,80,125,.32)'; g.fillRect(0, 143, 92, 17); });
    g.beginPath(); g.moveTo(52, 104); g.lineTo(69, 98); g.lineTo(70, 124); ink(1.6);
    g.beginPath(); g.moveTo(22, 143); g.lineTo(73, 143); ink(1.4);
  });
  part('arm', () => {
    g.fillStyle = SKIN; g.fillRect(11, 126, 14, 22); g.beginPath(); g.rect(11, 126, 14, 22); ink(2);
    shape(() => { g.beginPath(); g.moveTo(5, 17); g.quadraticCurveTo(5, 3, 18, 3); g.quadraticCurveTo(31, 3, 31, 17); g.lineTo(28, 130); g.lineTo(8, 130); g.closePath(); },
      HOOD, () => { g.fillStyle = HOOD_SH; g.fillRect(0, 0, 14, 150); g.fillStyle = 'rgba(70,80,125,.32)'; g.fillRect(0, 119, 36, 12); });
    g.beginPath(); g.moveTo(9, 70); g.lineTo(18, 75); g.moveTo(9, 79); g.lineTo(15, 81); ink(1.4);
  });
  part('leg', () => {
    shape(() => { g.beginPath(); g.moveTo(4, 20); g.quadraticCurveTo(4, 3, 23, 3); g.quadraticCurveTo(42, 3, 42, 20); g.bezierCurveTo(42, 60, 38, 100, 37, 114); g.lineTo(33, 224); g.lineTo(13, 224); g.lineTo(9, 114); g.bezierCurveTo(6, 90, 4, 50, 4, 20); g.closePath(); },
      PANT, () => { g.fillStyle = PANT_SH; g.fillRect(0, 0, 17, 230); g.fillStyle = SCARF; g.fillRect(29, 6, 2.5, 212); g.fillStyle = 'rgba(10,12,30,.4)'; g.fillRect(0, 214, 46, 12); });
    g.beginPath(); g.moveTo(12, 108); g.lineTo(22, 113); g.moveTo(12, 118); g.lineTo(19, 120); ink(1.4);
  });
  part('pony', () => {
    shape(() => { g.beginPath(); g.moveTo(17, 2); g.bezierCurveTo(34, 14, 32, 60, 26, 100); g.quadraticCurveTo(22, 132, 17, 147); g.quadraticCurveTo(12, 130, 9, 100); g.bezierCurveTo(2, 60, 0, 14, 17, 2); g.closePath(); },
      HAIR, () => { g.strokeStyle = HAIR_HI; g.lineWidth = 3; g.beginPath(); g.moveTo(21, 12); g.quadraticCurveTo(25, 60, 19, 112); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.moveTo(12, 20); g.quadraticCurveTo(10, 70, 14, 118); g.stroke(); });
  });
  part('scarf', () => {
    shape(() => { g.beginPath(); g.moveTo(5, -4); g.lineTo(35, -4); g.lineTo(35, 236); for (let i = 0; i < 5; i++) { g.lineTo(32 - i * 6, 247); g.lineTo(29 - i * 6, 236); } g.lineTo(5, 236); g.closePath(); },
      SCARF, () => { g.fillStyle = SCARF_SH; g.fillRect(0, 0, 14, 250); g.fillStyle = '#f3e6d2'; g.fillRect(0, 196, 40, 8); g.fillRect(0, 212, 40, 6); g.strokeStyle = 'rgba(90,10,26,.55)'; g.lineWidth = 1.6; for (let y = 24; y < 190; y += 38) { g.beginPath(); g.moveTo(8, y); g.lineTo(30, y + 9); g.stroke(); } });
  });
  part('head', () => paintHead(g, null));
  part('blink', () => paintHead(g, FACES.hBlink));
  part('smear', () => {
    const gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(235,245,255,0)'); gr.addColorStop(0.55, 'rgba(235,245,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,.95)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(12, 0); g.lineTo(23, 128); g.lineTo(1, 128); g.closePath(); g.fill();
  });
  part('fist', () => {
    shape(() => rr(4, 5, 24, 22, 8), SKIN, () => { g.fillStyle = SKIN_SH; g.fillRect(0, 19, 32, 13); });
    g.beginPath(); g.moveTo(22, 9); g.lineTo(22, 23); g.moveTo(16, 10); g.lineTo(16, 16); ink(1.4);
  });
  part('shoe', () => {
    shape(() => { g.beginPath(); g.moveTo(5, 25); g.lineTo(6, 9); g.quadraticCurveTo(16, 2, 28, 6); g.bezierCurveTo(40, 12, 62, 14, 68, 25); g.closePath(); },
      '#f2f4f9', () => { g.fillStyle = '#c3c9da'; g.fillRect(0, 0, 14, 34); g.fillStyle = SCARF; g.beginPath(); g.moveTo(30, 12); g.lineTo(44, 24); g.lineTo(38, 24); g.lineTo(26, 13); g.closePath(); g.fill(); });
    shape(() => { g.beginPath(); g.moveTo(3, 24); g.lineTo(69, 24); g.quadraticCurveTo(71, 32, 64, 32); g.lineTo(6, 32); g.quadraticCurveTo(1, 32, 3, 24); g.closePath(); }, '#aeb5c9');
  });
  const wrap = () => {
    shape(() => { g.beginPath(); g.moveTo(10, 8); g.quadraticCurveTo(32, 2, 56, 10); g.quadraticCurveTo(62, 22, 54, 32); g.quadraticCurveTo(30, 40, 8, 30); g.quadraticCurveTo(2, 18, 10, 8); g.closePath(); },
      SCARF, () => { g.fillStyle = SCARF_SH; g.fillRect(0, 24, 64, 16); g.fillRect(0, 0, 18, 40); });
    g.beginPath(); g.moveTo(16, 14); g.quadraticCurveTo(34, 20, 52, 16); ink(1.4);
  };
  part('wrap', wrap);
  part('shadow', () => {
    g.translate(48, 20); g.scale(1, 20 / 48);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 46);
    gr.addColorStop(0, 'rgba(0,0,8,.75)'); gr.addColorStop(0.6, 'rgba(0,0,8,.4)'); gr.addColorStop(1, 'rgba(0,0,8,0)');
    g.fillStyle = gr; g.fillRect(-48, -48, 96, 96);
  });
  part('spark', () => {
    g.translate(48, 48);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 20);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(-20, -20, 40, 40);
    g.fillStyle = '#fff';
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * 6.283 + (i % 2) * 0.2, len = i % 3 === 0 ? 46 : i % 2 ? 30 : 38;
      g.beginPath(); g.moveTo(Math.cos(a + 1.57) * 3, Math.sin(a + 1.57) * 3); g.lineTo(Math.cos(a) * len, Math.sin(a) * len); g.lineTo(Math.cos(a - 1.57) * 3, Math.sin(a - 1.57) * 3); g.closePath(); g.fill();
    }
  });
  part('box', () => {
    g.fillStyle = '#b98f5e'; g.fillRect(2, 2, 108, 108);
    g.fillStyle = '#9a7448'; g.fillRect(2, 92, 108, 18); g.fillRect(92, 2, 18, 108);
    g.fillStyle = '#dcc8a0'; g.fillRect(46, 2, 18, 108);
    g.fillStyle = 'rgba(255,240,210,.35)'; g.fillRect(2, 2, 108, 6);
    g.strokeStyle = 'rgba(60,40,20,.7)'; g.lineWidth = 2.5; g.beginPath();
    for (const x of [16, 30]) { g.moveTo(x, 38); g.lineTo(x, 18); g.moveTo(x - 6, 25); g.lineTo(x, 17); g.lineTo(x + 6, 25); }
    g.moveTo(74, 70); g.lineTo(98, 70); g.moveTo(74, 78); g.lineTo(90, 78); g.stroke();
    g.beginPath(); g.rect(2, 2, 108, 108); ink(3.2);
  });
  part('cone', () => {
    g.fillStyle = '#171927'; g.fillRect(1, 113, 90, 12);
    shape(() => { g.beginPath(); g.moveTo(17, 113); g.lineTo(39, 4); g.lineTo(53, 4); g.lineTo(75, 113); g.closePath(); },
      '#ff7a2a', () => { g.fillStyle = '#d95a16'; g.fillRect(0, 0, 36, 126); g.fillStyle = '#f4f6fb'; g.fillRect(0, 40, 92, 16); g.fillRect(0, 76, 92, 16); g.fillStyle = 'rgba(160,170,200,.55)'; g.fillRect(0, 40, 36, 16); g.fillRect(0, 76, 36, 16); });
    g.beginPath(); g.rect(1, 113, 90, 12); ink(2.4);
  });
  part('can', () => {
    shape(() => rr(3, 3, 20, 38, 3), '#de2b40', () => { g.fillStyle = '#c9d2e0'; g.fillRect(0, 0, 26, 9); g.fillRect(0, 36, 26, 8); g.fillStyle = '#fff'; g.fillRect(0, 19, 26, 5); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 0, 9, 44); });
  });
  // i pezzetti del viso: dalle teste delle espressioni, con lo stesso procedimento usato per i disegni caricati
  // il viso in grande: il giro di sciarpa, la testa di base e i pezzetti
  { const a = HI.wrap, k = a[2] / AT.wrap[2]; g.setTransform(k, 0, 0, k, a[0], a[1]); g.beginPath(); g.rect(0, 0, AT.wrap[2], AT.wrap[3]); g.save(); g.clip(); wrap(); g.restore(); }
  g.setTransform(1, 0, 0, 1, 0, 0);
  const base = headCanvas(null);
  g.drawImage(base, HI.head[0], HI.head[1]);
  for (const h in HEADS) { const other = headCanvas(FACES[h]); for (const z of HEADS[h]) cutZone(g, base, other, z === 'e' ? ZONES0.eyes : ZONES0.mouth, z + h.slice(1)); other.width = other.height = 0; }
  base.width = base.height = 0;                      // le tele di lavoro sono grandi: si liberano subito
  return cv;
}
/* Il foglio provvisorio come lo si vede nell'officina: gli stessi pezzi, più le teste delle espressioni. Serve da esempio per il proprio. */
const EX = { hBlink: AT.blink, hHalf: [2, 396, 100, 104], hOpen: [106, 396, 100, 104], hSmile: [210, 396, 100, 104], hSad: [314, 396, 100, 104], hAngry: [300, 262, 100, 104], hWow: [404, 262, 100, 104] };
let sheet1 = null;
function exampleSheet() {
  if (sheet1) return sheet1;
  const cv = sheet1 = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  const g = cv.getContext('2d');
  g.drawImage(drawSheet(), 0, 0, SIZE, 390 * SC, 0, 0, SIZE, 390 * SC);
  for (const h in EX) if (h !== 'hBlink') g.drawImage(headCanvas(FACES[h], SC), EX[h][0] * SC, EX[h][1] * SC);
  return cv;
}

/* ---------- il personaggio come dati ----------
   sheet: immagine con i pezzi (null = disegno provvisorio); parts: dove sta ogni pezzo nel foglio
   [x, y, larghezza, altezza] e, per la testa, il perno del collo; tra i pezzi ci sono anche le teste delle espressioni;
   face: le zone degli occhi e della bocca, come frazioni del riquadro della testa; key: colore di sfondo da togliere. */
const ZONES1 = { eyes: [0.46, 0.26, 0.42, 0.34], mouth: [0.5, 0.6, 0.38, 0.24] };      // zone di partenza su una testa caricata: vanno poi sistemate a mano
const zonesOf = def => (def.sheet && def.parts.head ? def.face || ZONES1 : ZONES0);
const defaultDef = () => ({ sheet: null, key: { on: false, color: [0, 255, 0], tol: 48, all: false }, parts: {}, scale: { head: 1, fist: 1, shoe: 1 }, face: { eyes: ZONES1.eyes.slice(), mouth: ZONES1.mouth.slice() } });
const num = (v, d, a, b) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
/* Ripulisce una descrizione letta dall'archivio: tiene solo numeri sensati. */
function cleanDef(raw) {
  const d = defaultDef();
  if (!raw || typeof raw !== 'object') return d;
  d.sheet = typeof raw.sheet === 'string' && /^[\w.~:@+-]{1,200}$/.test(raw.sheet) ? raw.sheet : null;
  const k = raw.key || {};
  d.key = { on: !!k.on, color: [0, 1, 2].map(i => num(k.color && k.color[i], 0, 0, 255)), tol: num(k.tol, 48, 1, 200), all: !!k.all };
  if (Array.isArray(raw.size) && raw.size[0] > 0 && raw.size[1] > 0) d.size = [num(raw.size[0], 1, 1, 20000), num(raw.size[1], 1, 1, 20000)];    // misure del foglio su cui sono presi i riquadri
  for (const name of BODY.concat(Object.keys(HEADS))) {
    const pt = raw.parts && raw.parts[name];
    if (!pt || !Array.isArray(pt.r) || pt.r.length !== 4) continue;
    const r = pt.r.map(v => num(v, NaN, 0, 20000));
    if (r.some(v => !isFinite(v)) || r[2] < 4 || r[3] < 4) continue;
    d.parts[name] = { r };
    if (name === 'head' && Array.isArray(pt.p)) d.parts[name].p = [num(pt.p[0], 0.4, 0, 1), num(pt.p[1], 0.95, 0, 1)];
  }
  for (const z of ['eyes', 'mouth']) {
    const v = raw.face && raw.face[z];
    if (!Array.isArray(v) || v.length !== 4) continue;
    const w = num(v[2], NaN, 0.04, 1), h = num(v[3], NaN, 0.04, 1);
    if (isFinite(w) && isFinite(h)) d.face[z] = [num(v[0], 0, 0, 1 - w), num(v[1], 0, 0, 1 - h), w, h];
  }
  const sc = raw.scale || {};
  d.scale = { head: num(sc.head, 1, 0.5, 2), fist: num(sc.fist, 1, 0.5, 2), shoe: num(sc.shoe, 1, 0.5, 2) };
  return d;
}
/* Toglie il colore di sfondo da un pezzo. Di norma toglie solo lo sfondo che tocca il bordo del riquadro, così il bianco
   degli occhi o di una maglia resta anche su un foglio bianco; con all toglie quel colore ovunque (utile con il verde).
   Sul bordo sfumato toglie anche la parte di colore che viene dallo sfondo, per non lasciare aloni. */
function keyOut(g, w, h, c, tol, all) {
  const im = g.getImageData(0, 0, w, h), p = im.data, n = w * h, t1 = tol * 1.7, d = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) { const dr = p[j] - c[0], dg = p[j + 1] - c[1], db = p[j + 2] - c[2]; d[i] = p[j + 3] < 8 ? 0 : Math.sqrt(dr * dr + dg * dg + db * db); }
  let bg = null;
  if (!all) {
    // riempimento a partire dal bordo: è sfondo solo quello che ci arriva senza attraversare il disegno
    bg = new Uint8Array(n);
    const stack = new Int32Array(n);
    let top = 0;
    const push = i => { if (!bg[i] && d[i] < t1) { bg[i] = 1; stack[top++] = i; } };
    for (let x = 0; x < w; x++) { push(x); push(n - w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (top) { const i = stack[--top], x = i % w; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < n - w) push(i + w); }
  }
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    if ((bg && !bg[i]) || d[i] >= t1) continue;
    if (d[i] < tol) { p[j + 3] = 0; continue; }
    const a = (d[i] - tol) / (t1 - tol);
    for (let k = 0; k < 3; k++) p[j + k] = Math.max(0, Math.min(255, (p[j + k] - (1 - a) * c[k]) / a));
    p[j + 3] = p[j + 3] * a;
  }
  g.putImageData(im, 0, 0);
}
/* Compone l'immagine usata dal motore: parte dal foglio provvisorio e ci mette sopra i pezzi incorniciati nel foglio dell'utente. */
function compose(def, img) {
  if (!img || !def.sheet) return drawSheet();          // il personaggio provvisorio: l'immagine è già pronta, senza farne una copia
  const cv = document.createElement('canvas'), temps = [];
  cv.width = WIDE; cv.height = SIZE;
  const g = cv.getContext('2d');
  g.drawImage(drawSheet(), 0, 0);
  // un pezzo del foglio, portato alla misura della sua casella e senza sfondo
  const crop = (k, pt) => {
    const a = cell(k), t = document.createElement('canvas');
    t.width = a[2]; t.height = a[3];
    const tg = t.getContext('2d');
    tg.imageSmoothingQuality = 'high';
    tg.drawImage(img, pt.r[0], pt.r[1], pt.r[2], pt.r[3], 0, 0, a[2], a[3]);
    if (def.key.on) keyOut(tg, a[2], a[3], def.key.color, def.key.tol, def.key.all);
    temps.push(t);
    return t;
  };
  const put = (k, t) => { const a = cell(k); g.clearRect(a[0] - 2, a[1] - 2, a[2] + 4, a[3] + 4); g.drawImage(t, a[0], a[1]); };
  let head = null;
  for (const k of BODY) if (def.parts[k]) { const t = crop(k, def.parts[k]); put(k, t); if (k === 'head') head = t; }
  if (head) {
    // la testa è quella caricata: anche occhi e bocche devono venire dalle teste caricate, non da quelle provvisorie
    const Z = zonesOf(def);
    for (const k of OVER) { const a = cell(k); g.clearRect(a[0] - 2, a[1] - 2, a[2] + 4, a[3] + 4); }
    for (const h in HEADS) {
      if (!def.parts[h]) continue;
      const other = crop('head', def.parts[h]);
      for (const z of HEADS[h]) cutZone(g, head, other, z === 'e' ? Z.eyes : Z.mouth, z + h.slice(1));
    }
  }
  for (const t of temps) t.width = t.height = 0;       // le tele di lavoro sono grandi: si liberano subito
  return cv;
}
/* Misure in metri di ogni pezzo, ricavate dalle proporzioni dei riquadri. */
function dimsOf(def) {
  const Pt = def.parts, custom = !!def.sheet, s = def.scale || {}, asp = (k, d) => (custom && Pt[k] ? Pt[k].r[2] / Pt[k].r[3] : d);
  const D = { arm: asp('arm', 36 / 150) * 0.3, leg: asp('leg', 46 / 230) * 0.465, torso: asp('torso', 92 / 160) * 0.33, pony: asp('pony', 34 / 150) * 0.285, scarf: asp('scarf', 40 / 250) * 0.45 };
  if (custom && Pt.head) { const h = 0.34 * (s.head || 1); D.head = { w: h * asp('head', 1), h, p: Pt.head.p || [0.4, 0.95] }; } else D.head = { w: 0.4, h: 0.416, p: [0.48, 0.923] };
  if (custom && Pt.fist) { const z = 0.125 * (s.fist || 1); D.fist = { w: z * asp('fist', 1), h: z }; } else D.fist = { w: 0.125, h: 0.125 };
  if (custom && Pt.shoe) { const w = 0.29 * (s.shoe || 1); D.shoe = { w, h: w / asp('shoe', 2.13) }; } else D.shoe = { w: 0.29, h: 0.136 };
  D.shoe.p = [0.25, clamp(1 - 0.066 / D.shoe.h, 0, 1)];            // la suola poggia a terra quando il piede è fermo
  D.on = { pony: custom ? !!Pt.pony : true, scarf: custom ? !!Pt.scarf : true };
  D.on.wrap = !custom;
  D.hair = [(0.12 - D.head.p[0]) * D.head.w, (D.head.p[1] - 0.423) * D.head.h];   // attaccatura dei capelli rispetto al collo
  // il viso: ogni zona è un rettangolino che ruota attorno al collo insieme alla testa. Si tiene conto del mezzo punto di bordo
  // che il disegno della testa lascia fuori, così i pezzetti cadono esattamente sopra il viso di base
  const Z = zonesOf(def), HW = AT.head[2], HH = AT.head[3], ownHead = custom && !!Pt.head;
  const zone = z => { const zx = (z[0] * HW - 0.5) / (HW - 1), zy = (z[1] * HH - 0.5) / (HH - 1), zw = z[2] * HW / (HW - 1), zh = z[3] * HH / (HH - 1); return { w: zw * D.head.w, h: zh * D.head.h, p: [(D.head.p[0] - zx) / zw, (D.head.p[1] - zy) / zh] }; };
  D.face = { eyes: zone(Z.eyes), mouth: zone(Z.mouth), has: {} };
  for (const k of OVER) D.face.has[k] = !ownHead || !!Pt[headOf(k)];       // con una testa caricata c'è solo quello che è stato incorniciato
  return D;
}

/* ---------- scheletro ---------- */
const L = { spine: 0.28, chest: 0.24, shoulder: 0.17, upper: 0.27, fore: 0.25, thigh: 0.43, shin: 0.41 };
const down = a => [Math.sin(a), -Math.cos(a)];           // 0 = verso il basso, 90° = in avanti

/* Dalla posa (pochi numeri) alle posizioni delle giunture. Le gambe sono calcolate al contrario:
   si dice dove sta il piede e il motore trova il ginocchio (cinematica inversa). */
function solve(P, X0) {
  const aS = P.spine * RAD, aC = (P.spine + P.chest) * RAD, aH = (P.spine + P.chest + P.head) * RAD;
  const pel = [X0 + P.hip[0], P.hip[1]];
  const chest = [pel[0] + L.spine * Math.sin(aS), pel[1] + L.spine * Math.cos(aS)];
  const neck = [chest[0] + L.chest * Math.sin(aC), chest[1] + L.chest * Math.cos(aC)];
  const sb = [chest[0] + L.shoulder * Math.sin(aC), chest[1] + L.shoulder * Math.cos(aC)];
  const J = { pel, chest, neck, aC, aH, shN: [sb[0] + P.twist * 0.07, sb[1]], shF: [sb[0] - P.twist * 0.07, sb[1] + 0.01] };
  for (const k of ['N', 'F']) {
    const a = P['arm' + k], d1 = down(a[0] * RAD), d2 = down((a[0] + a[1]) * RAD), sh = J['sh' + k];
    const el = J['el' + k] = [sh[0] + L.upper * d1[0], sh[1] + L.upper * d1[1]];
    J['wr' + k] = [el[0] + L.fore * d2[0], el[1] + L.fore * d2[1]];
    J['fa' + k] = Math.atan2(d2[1], d2[0]);
    const f = P['foot' + k], an = [X0 + f[0], f[1]], hp = [pel[0], pel[1] - 0.02], mx = L.thigh + L.shin - 0.004;
    let dx = an[0] - hp[0], dy = an[1] - hp[1], d = Math.hypot(dx, dy) || 1e-6;
    if (d > mx) { an[0] = hp[0] + dx / d * mx; an[1] = hp[1] + dy / d * mx; d = mx; }
    d = Math.max(d, 0.12);
    const phi = Math.atan2(an[1] - hp[1], an[0] - hp[0]), A = Math.acos(clamp((L.thigh * L.thigh + d * d - L.shin * L.shin) / (2 * L.thigh * d), -1, 1));
    const k1 = [hp[0] + L.thigh * Math.cos(phi + A), hp[1] + L.thigh * Math.sin(phi + A)], k2 = [hp[0] + L.thigh * Math.cos(phi - A), hp[1] + L.thigh * Math.sin(phi - A)];
    J['hp' + k] = hp; J['kn' + k] = k1[0] > k2[0] ? k1 : k2; J['an' + k] = an; J['pl' + k] = f[1] <= 0.095;
  }
  return J;
}
/* Braccio al contrario: dato il punto da raggiungere, trova gli angoli di spalla e gomito.
   Le soluzioni sono due (gomito da una parte o dall'altra): flip sceglie quella con il gomito piegato al contrario. */
function armIK(sh, T, flip) {
  const dx = T[0] - sh[0], dy = T[1] - sh[1], d0 = Math.hypot(dx, dy) || 1e-6, d = clamp(d0, 0.08, L.upper + L.fore - 0.004);
  const phi = Math.atan2(dy, dx), A = Math.acos(clamp((L.upper * L.upper + d * d - L.fore * L.fore) / (2 * L.upper * d), -1, 1)), th1 = flip ? phi + A : phi - A;
  const el = [sh[0] + L.upper * Math.cos(th1), sh[1] + L.upper * Math.sin(th1)], th2 = Math.atan2(sh[1] + dy / d0 * d - el[1], sh[0] + dx / d0 * d - el[0]);
  return [th1 / RAD + 90, (th2 - th1) / RAD];
}
const fistOf = (J, k) => [J['wr' + k][0] + Math.cos(J['fa' + k]) * 0.05, J['wr' + k][1] + Math.sin(J['fa' + k]) * 0.05];

/* ---------- pose chiave ---------- */
const P = o => Object.assign({ hip: [0, 0.875], spine: 3, chest: 2, head: -2, twist: 0, armN: [6, 14], armF: [-10, 18], footN: [-0.09, 0.07], footF: [0.1, 0.07] }, o);
const IDLE = P({});
const CROUCH = P({ hip: [-0.04, 0.41], spine: 30, chest: 12, head: -30, armN: [38, 62], armF: [50, 48], footN: [-0.1, 0.07], footF: [0.13, 0.07] });
const PAIRS = ['hip', 'armN', 'armF', 'footN', 'footF'], NUMS = ['spine', 'chest', 'head', 'twist'];
function mix(A, B, t) {
  const o = {};
  for (const f of NUMS) o[f] = A[f] + (B[f] - A[f]) * t;
  for (const f of PAIRS) o[f] = [A[f][0] + (B[f][0] - A[f][0]) * t, A[f][1] + (B[f][1] - A[f][1]) * t];
  return o;
}
const EASE = { lin: t => t, in: t => t * t * t, out: t => 1 - Math.pow(1 - t, 3), io: t => t * t * (3 - 2 * t) };
const clip = (keys, events, fast) => ({ keys, events: events || [], fast: fast || null, dur: keys[keys.length - 1][0], t: 0 });
function sample(c, t) {
  const k = c.keys;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return mix(k[i - 1][1], k[i][1], EASE[k[i][2] || 'io']((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  return k[k.length - 1][1];
}

/* Pugno: carica, colpo, tenuta, ritorno. Il bersaglio decide quanto si piega e dove arriva la mano. */
function punchClip(from, T, X0) {
  const k = T ? clamp((1.2 - T[1]) / 0.95, 0, 1) : 0;
  const guard = P({ hip: [-0.03, 0.85], spine: -2, chest: -2, head: 2, twist: -0.4, armN: [-18, 112], armF: [44, 96] });
  const wind = P({ hip: [-0.08, 0.82 - 0.1 * k], spine: -9 + 10 * k, chest: -7, head: 7, twist: -1, armN: [-50, 130], armF: [62, 78], footN: [-0.13, 0.07], footF: [0.12, 0.07] });
  const hit = P({ hip: [0.24, 0.78 - 0.27 * k], spine: 15 + 25 * k, chest: 9 + 6 * k, head: -14 - 16 * k, twist: 1, armN: [88, 4], armF: [-40, 118], footN: [-0.2, 0.1], footF: [0.44, 0.07] });
  const J = solve(hit, X0);
  hit.armN = armIK(J.shN, T || [J.shN[0] + 0.5, J.shN[1] - 0.03]);
  const hold = mix(hit, hit, 0);
  hold.hip = [hit.hip[0] - 0.02, hit.hip[1] + 0.01]; hold.armN = [hit.armN[0] - 3, hit.armN[1] + 10];
  const back = P({ hip: [0.1, 0.84], spine: 6, chest: 2, head: -4, twist: 0.3, armN: [30, 96], armF: [10, 70], footN: [-0.12, 0.07], footF: [0.3, 0.07] });
  return clip([[0, from], [0.1, guard, 'out'], [0.27, wind, 'io'], [0.34, hit, 'in'], [0.46, hold, 'out'], [0.68, back, 'io'], [1.0, IDLE, 'io']],
    [{ t: 0.29, until: 0.44, type: 'hit' }, { t: 0.27, type: 'swing' }], [0.25, 0.5]);
}
/* Lancio dall'alto: il braccio gira all'indietro, passa sopra la testa e lascia l'oggetto. */
function throwClip(from) {
  const prep = P({ hip: [-0.04, 0.86], spine: -3, chest: -3, head: 3, twist: -0.5, armN: [-60, 20], armF: [50, 30] });
  const wind = P({ hip: [-0.11, 0.84], spine: -13, chest: -9, head: 8, twist: -1, armN: [-118, -48], armF: [80, 12], footN: [-0.14, 0.07], footF: [0.2, 0.2] });
  const rel = P({ hip: [0.2, 0.8], spine: 16, chest: 10, head: -10, twist: 1, armN: [-236, -12], armF: [-30, 62], footN: [-0.2, 0.1], footF: [0.48, 0.07] });
  const foll = P({ hip: [0.25, 0.76], spine: 28, chest: 14, head: -22, twist: 1, armN: [-312, -18], armF: [-46, 72], footN: [-0.14, 0.14], footF: [0.48, 0.07] });
  const back = P({ hip: [0.12, 0.84], spine: 8, chest: 3, head: -5, armN: [-345, 10], armF: [-20, 40], footN: [-0.1, 0.07], footF: [0.3, 0.07] });
  return clip([[0, from], [0.14, prep, 'out'], [0.44, wind, 'io'], [0.54, rel, 'in'], [0.66, foll, 'out'], [0.95, back, 'io'], [1.25, P({ armN: [-354, 14] }), 'io']],
    [{ t: 0.535, type: 'release' }, { t: 0.46, type: 'swing' }], [0.42, 0.7]);
}
function downClip(from) {
  const over = mix(CROUCH, CROUCH, 0);
  over.hip = [-0.04, 0.37]; over.spine = 34;
  return clip([[0, from], [0.09, P({ hip: [0, 0.89], spine: 1 }), 'out'], [0.34, over, 'in'], [0.5, CROUCH, 'out']]);
}
function upClip(from) {
  const deep = mix(CROUCH, CROUCH, 0);
  deep.hip = [-0.04, 0.38];
  return clip([[0, from], [0.1, deep, 'out'], [0.36, P({ hip: [0, 0.9], spine: 0, chest: 0 }), 'in'], [0.55, IDLE, 'out']]);
}

/* ---------- movimenti creati nell'officina ----------
   Un movimento è una lista di pose chiave, ognuna con il tempo per arrivarci e il modo di arrivarci,
   più il tempo per tornare a riposo. Tutto quello che sta in mezzo lo calcola il motore. */
const pair = (v, d, a0, a1, b0, b1) => [num(v && v[0], d[0], a0, a1), num(v && v[1], d[1], b0, b1)];
/* Ripulisce una posa letta dall'archivio: tutti i campi, con numeri sensati. */
function cleanPose(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  return { hip: pair(r.hip, IDLE.hip, -0.9, 0.9, 0.28, 1.7), spine: num(r.spine, IDLE.spine, -85, 85), chest: num(r.chest, IDLE.chest, -60, 60), head: num(r.head, IDLE.head, -75, 75), twist: num(r.twist, 0, -1, 1),
    armN: pair(r.armN, IDLE.armN, -180, 180, -180, 180), armF: pair(r.armF, IDLE.armF, -180, 180, -180, 180), footN: pair(r.footN, IDLE.footN, -1.3, 1.3, 0.07, 1.7), footF: pair(r.footF, IDLE.footF, -1.3, 1.3, 0.07, 1.7) };
}
function cleanMove(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^[\w-]{1,40}$/.test(raw.id) || !Array.isArray(raw.keys)) return null;
  const keys = raw.keys.slice(0, 12).map(k => ({ pose: cleanPose(k && k.pose), dt: num(k && k.dt, 0.25, 0.05, 2), ease: k && typeof k.ease === 'string' && Object.prototype.hasOwnProperty.call(EASE, k.ease) ? k.ease : 'io' }));
  if (!keys.length) return null;
  const name = (typeof raw.name === 'string' ? raw.name : '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20) || 'Movimento';
  return { id: raw.id, name, keys, back: num(raw.back, 0.35, 0.1, 2), contact: raw.contact !== false };
}
/* La lista dei movimenti così come arriva dall'archivio: al massimo otto, senza doppioni. */
function cleanMoves(raw) {
  const out = [];
  for (const m of (raw && Array.isArray(raw.list) ? raw.list : [])) { const c = cleanMove(m); if (c && out.length < 8 && !out.some(x => x.id === c.id)) out.push(c); }
  return out;
}
/* Dal movimento alla sequenza da eseguire: parte dalla posa in cui si trova il personaggio e alla fine torna a riposo.
   Gli angoli delle braccia sono riportati vicino a quelli della posa prima, così il braccio fa sempre il giro più corto. */
function moveClip(from, mv) {
  const near = (p, q) => {
    const o = mix(p, p, 0);
    for (const k of ['armN', 'armF']) { let a = o[k][0]; while (a - q[k][0] > 180) a -= 360; while (a - q[k][0] < -180) a += 360; o[k][0] = a; }
    return o;
  };
  const keys = [[0, from]];
  let t = 0, prev = from;
  for (const k of mv.keys) { t += k.dt; prev = near(k.pose, prev); keys.push([t, prev, k.ease]); }
  keys.push([t + mv.back, near(IDLE, prev), 'io']);
  const c = clip(keys, [], 'auto');
  c.custom = true; c.contact = mv.contact !== false;
  return c;
}

/* ---------- camminata ----------
   Non è disegnata e non è fatta di pose chiave: il motore la calcola dal punto del passo in cui si trova.
   Il piede in appoggio torna indietro alla stessa velocità con cui il corpo avanza, così a terra resta fermo. */
const WALK = 1.25, STRIDE = 1.1;                   // velocità in metri al secondo, e strada fatta in un passo completo (due appoggi)
function walkPose(ph) {
  const c = Math.cos(ph * 2 * Math.PI);
  const foot = p => {
    p -= Math.floor(p);
    if (p < 0.6) return [0.33 - 1.1 * p, 0.07];                                              // appoggio
    const u = (p - 0.6) / 0.4, e = u * u * (3 - 2 * u);
    return [-0.33 + 0.66 * e, 0.07 + 0.12 * Math.sin(Math.PI * u) + 0.035 * Math.sin(Math.PI * Math.min(1, u * 2.2))];   // volo: il tallone si stacca, il piede passa avanti e si posa
  };
  return { hip: [0.02, 0.832 - 0.018 * Math.cos(ph * 4 * Math.PI)], spine: 5, chest: 2, head: -4, twist: -0.5 * c,
    armN: [6 - 26 * c, 16 + 8 * (1 - c)], armF: [-6 + 26 * c, 16 + 8 * (1 + c)], footN: foot(ph), footF: foot(ph + 0.5) };
}
/* Lo scheletro nel mondo quando il personaggio è girato: f va da 1 (guarda a destra) a −1 (guarda a sinistra); in mezzo si sta girando. */
function turned(J, X0, f) {
  const o = {};
  for (const k in J) { const v = J[k]; o[k] = Array.isArray(v) ? [X0 + (v[0] - X0) * f, v[1]] : v; }
  if (f < 0) { o.aC = -J.aC; o.aH = -J.aH; o.faN = Math.PI - J.faN; o.faF = Math.PI - J.faF; }
  return o;
}

/* ---------- l'attore ---------- */
class Actor {
  constructor(x, props) {
    this.x = x; this.props = props; this.pose = IDLE; this.clip = null; this.queue = []; this.crouched = false; this.t = 0;
    this.cadence = false; this.stepT = 1; this.rnd = AE.rng32(31);      // il movimento fluido è la base; la cadenza a scatti si accende dai comandi
    this.trail = [];                                                      // dove stava la mano negli ultimi istanti, per la scia dei colpi veloci
    this.pony = new AF.Chain(6, 0.085, { drag: 1.5, g: 9.8, damp: 0.985, stiff: 0.82 });
    this.scarf = new AF.Chain(10, 0.1, { drag: 4.2, g: 7, damp: 0.99 });
    this.fx = []; this.cans = []; this.holding = false; this.blinkAt = 2.5; this.blink = 0; this.target = null; this.live = null; this.disp = null; this.lastFist = null;
    this.onState = this.onHit = this.onSwing = this.onThrow = this.onDone = this.onStep = null;
    this.dims = dimsOf(defaultDef());
    this.moves = {};          // movimenti creati nell'officina, per nome interno
    this.edit = null;         // posa tenuta ferma mentre la si modifica nell'officina dei movimenti
    this.marks = null; this.speed = 0; this.swungAt = -9;
    // camminata: da che parte guarda (1 destra, −1 sinistra), a che punto è della giravolta, quanto sta camminando (da 0 a 1),
    // punto del passo, dove sta andando e fin dove può arrivare
    this.dir = 1; this.face = 1; this.w = 0; this.gait = 0.35; this.go = null; this.limits = null; this.cap = 1;
    // viso: espressione, battuta in corso (la bocca segue una traccia a passi fissi), apertura della bocca adesso (0, 1, 2)
    // e quanto sta parlando, addolcito, per accompagnare con il capo
    this.expr = 'neutra'; this.say = null; this.mouth = 0; this.talk = 0;
  }
  /* Cambia espressione. Il cambio avviene dietro un battito di ciglia, come si fa nell'animazione disegnata. */
  setExpr(id, cut) {
    if (!Object.prototype.hasOwnProperty.call(EXPR, id)) return;
    if (cut) this.blink = 0;                           // a uno stacco il viso è già quello nuovo: niente occhi chiusi al primo fotogramma
    if (id === this.expr) return;
    this.expr = id; this.blink = cut ? 0 : 0.1; this.blinkAt = this.t + 1.6 + this.rnd() * 2.5; this.stepT = 1;
  }
  /* Fa muovere la bocca lungo una traccia: una posizione ogni step secondi (0 chiusa, 1 socchiusa, 2 aperta). done viene chiamato alla fine.
     Con o.wait la traccia non parte finché non glielo si dice (say.t = 0 e say.wait = false); con o.hold, finita la traccia,
     la bocca continua a muoversi finché non la si ferma: servono quando una voce vera detta i tempi. */
  speak(track, step, done, o) {
    this.say = { track: track || [], step: step > 0 ? step : 1 / 12, t: 0, done: done || null, wait: !!(o && o.wait), hold: !!(o && o.hold) };
  }
  /* Smette di parlare, senza avvisare nessuno. */
  hush() { this.say = null; this.mouth = 0; }
  /* La bocca in questo momento, secondo la battuta in corso. */
  _lips(dt) {
    const s = this.say;
    if (!s) return 0;
    if (s.wait) return 0;
    s.t += dt;
    const i = Math.floor(s.t / s.step), n = s.track.length;
    if (i < n) return s.track[Math.max(0, i)] | 0;
    if (s.hold) return [1, 2, 1, 0, 2, 1, 0, 1][(i - n) % 8];
    this.say = null;
    if (s.done) s.done();
    return 0;
  }
  /* Torna in piedi e a riposo, lasciando perdere quello che stava facendo. */
  rest() {
    this.clip = null; this.queue.length = 0; this.pose = IDLE; this.holding = false; this.marks = null; this.onDone = null; this.go = null; this.w = 0; this.gait = 0.35;
    if (this.crouched) { this.crouched = false; if (this.onState) this.onState(false); }
  }
  /* Si trova già abbassato, senza il movimento per arrivarci (serve alla regia, quando un'inquadratura comincia così). */
  duck() { this.rest(); this.pose = CROUCH; this.crouched = true; if (this.onState) this.onState(true); }
  /* Esegue subito un movimento dell'officina partendo da riposo; done viene chiamato alla fine. */
  play(mv, done) { this.rest(); this.edit = null; this.clip = moveClip(IDLE, mv); this.onDone = done || null; }
  act(name) { this.queue.push(name); if (this.queue.length > 2) this.queue.shift(); }
  /* Cammina fino a un punto della strada. */
  walkTo(x) { if (!this.edit && typeof x === 'number' && isFinite(x)) this.go = { to: x }; }
  /* Si gira dall'altra parte restando sul posto (se sta camminando o facendo un'azione, lo fa appena si ferma). */
  turnTo(d) { if (!this.edit) this.go = { turn: d < 0 ? -1 : 1 }; }
  /* Cammina finché non arriva l'ordine di fermarsi: d = −1 verso sinistra, 1 verso destra, 0 fermo. */
  hold(d) { if (this.edit) return; if (d) this.go = { hold: d < 0 ? -1 : 1 }; else if (this.go && this.go.hold !== undefined) this.go = null; }
  /* Sceglie il bersaglio del pugno: l'oggetto più alto a portata di braccio, dalla parte verso cui guarda. */
  _aim() {
    const d = this.dir;
    let best = null;
    for (const it of this.props.items) if (it.kind !== 'can' && Math.abs(it.x - (this.x + d * 1.05)) < 0.5 && it.y < 1.5 && (!best || it.y > best.y)) best = it;
    return best ? [best.x - d * (Math.min(best.w * 0.5, 0.2) - 0.05), clamp(best.y, 0.28, 1.45)] : null;
  }
  _next() {
    const name = this.queue.shift();
    if (name === 'crouch') { this.clip = this.crouched ? upClip(this.pose) : downClip(this.pose); this.crouched = !this.crouched; if (this.onState) this.onState(this.crouched); return; }
    if (this.crouched) { this.queue.unshift(name); this.clip = upClip(this.pose); this.crouched = false; if (this.onState) this.onState(false); return; }
    if (name === 'punch') { const T = this.target = this._aim(); this.clip = punchClip(this.pose, T && [this.x + (T[0] - this.x) * this.dir, T[1]], this.x); }   // le pose sono pensate guardando a destra
    else if (name === 'throw') { this.clip = throwClip(this.pose); this.holding = true; }
    else if (name.slice(0, 2) === 'm:' && this.moves[name.slice(2)]) { this.marks = null; this.clip = moveClip(this.pose, this.moves[name.slice(2)]); }
  }
  /* Nei movimenti dell'officina mani e piedi spingono davvero gli oggetti che incontrano: più vanno veloci, più forte è il colpo. */
  _strike(J, dt, engine, c) {
    const toe = 0.08 * this.dir, now = { hN: fistOf(J, 'N'), hF: fistOf(J, 'F'), fN: [J.anN[0] + toe, J.anN[1]], fF: [J.anF[0] + toe, J.anF[1]] }, old = this.marks, r = this.rnd;
    this.marks = now;
    if (!old || dt <= 0) { this.speed = 0; return; }
    let top = 0;
    for (const k in now) {
      const p = now[k], q = old[k], vx = (p[0] - q[0]) / dt, vy = (p[1] - q[1]) / dt, sp = Math.hypot(vx, vy);
      if (sp > top) top = sp;
      if (!c.contact || sp < 1.2) continue;
      const it = this.props.hit(q[0], q[1], p[0] + vx / sp * 0.07, p[1] + vy / sp * 0.07);
      if (!it || this.t - (it.struck === undefined ? -9 : it.struck) < 0.3) continue;
      it.struck = this.t;
      const strong = sp > 3.5, g = clamp(sp * 1.2, 1.5, 11);
      this.props.launch(it, vx / sp * g, vy / sp * g + (strong ? 1.8 : 0.5), -(vx >= 0 ? 1 : -1) * (strong ? 3 + r() * 5 : 1 + r()));
      if (strong) { engine.env.impact = 0.085; engine.kick(0.06, 0.26); this.fx.push({ x: p[0] + vx / sp * 0.1, y: p[1] + vy / sp * 0.1, t: 0, rot: r() * 6 }); }
      if (this.onHit) this.onHit(strong ? 1 : 0.35);
    }
    if (top > 5 && this.t - this.swungAt > 0.3) { this.swungAt = this.t; if (this.onSwing) this.onSwing(); }
    this.speed = top;
  }
  _event(ev, t0, t1, J, engine) {
    if (ev.done || t1 < ev.t) return;
    const f = fistOf(J, 'N'), r = this.rnd, d = this.dir;
    if (ev.type === 'hit') {
      if (t0 > ev.until) { ev.done = true; return; }
      const a = this.lastFist || f, it = this.props.hit(a[0], a[1], f[0] + 0.06 * d, f[1]);
      if (!it) return;
      ev.done = true;
      this.props.launch(it, d * (7.5 + r() * 2.5), 2.6 + r() * 1.8, -d * (4 + r() * 5));
      engine.env.impact = 0.085; engine.kick(0.06, 0.26);
      this.fx.push({ x: f[0] + 0.1 * d, y: f[1], t: 0, rot: r() * 6 });
      if (this.onHit) this.onHit();
      return;
    }
    ev.done = true;
    if (ev.type === 'swing') { if (this.onSwing) this.onSwing(); }
    else if (ev.type === 'release') {
      const w = J.wrN, it = this.props.add('can', w[0] + 0.08 * d, w[1] + 0.05, 0.09, 0.16, { restitution: 0.45, friction: 0.35, density: 0.001 });
      this.props.launch(it, d * (5.6 + r()), 2.2 + r() * 0.8, -9 * d);
      this.holding = false; this.cans.push(it);
      if (this.cans.length > 6) this.props.remove(this.cans.shift());
      if (this.onThrow) this.onThrow(it);
    }
  }
  /* Camminata e giravolta: decide se muoversi, poi aggiorna posizione e punto del passo. */
  _walk(dt) {
    const g = this.go, lim = this.limits ? this.limits() : [-1e6, 1e6];
    let want = 0, cap = 1;
    if (this.x < lim[0] || this.x > lim[1]) this.x = clamp(this.x, lim[0], lim[1]);              // la scena è cambiata e la strada ora è più corta
    if (this.queue.length) { if (g && g.hold === undefined) this.go = null; }                     // c'è un'azione da fare: prima ci si ferma
    else if (g && g.hold !== undefined) want = g.hold;
    else if (g && g.turn !== undefined) { if (this.w === 0) { this.dir = g.turn; this.go = null; } }      // giravolta sul posto
    else if (g) {
      const d = clamp(g.to, lim[0], lim[1]) - this.x;
      if (Math.abs(d) < 0.04) this.go = null; else { want = d > 0 ? 1 : -1; cap = Math.min(1, Math.abs(d) / 0.4 + 0.12); }   // arrivando rallenta
    }
    if ((want > 0 && this.x >= lim[1]) || (want < 0 && this.x <= lim[0])) want = 0;                // la strada finisce qui
    if (want && this.crouched) { this.clip = upClip(this.pose); this.crouched = false; if (this.onState) this.onState(false); return; }   // prima si rialza
    if (want && want !== this.dir && this.w === 0) this.dir = want;                                 // ci si gira solo da fermi
    const turning = this.face !== this.dir;
    this.face += clamp(this.dir - this.face, -dt * 9, dt * 9);
    const on = want !== 0 && want === this.dir && !turning;
    this.w = clamp(this.w + (on ? dt / 0.22 : -dt / 0.26), 0, 1);
    if (this.w === 0) { this.gait = 0.35; this.cap = 1; return; }                                   // da fermo: il prossimo passo parte con il piede lontano
    if (on) this.cap = cap;                                                                         // fermandosi tiene l'andatura che aveva: se stava già rallentando non riaccelera
    const v = WALK * this.w * this.cap, g0 = this.gait;
    this.x = clamp(this.x + this.dir * v * dt, lim[0], lim[1]);
    this.gait = (g0 + v * dt / STRIDE) % 1;
    if (this.onStep && v > 0.3 && (this.gait < g0 || (g0 < 0.5 && this.gait >= 0.5))) this.onStep(this.x + this.dir * 0.3);   // un piede si posa
  }
  update(dt, engine) {
    this.t += dt;
    const still = this.edit;
    if (still) { this.clip = null; this.queue.length = 0; this.go = null; this.w = 0; this.dir = this.face = 1; this.pose = still; }   // nell'officina: fermo, rivolto a destra, nella posa che si sta modificando
    else {
      if (!this.clip && this.queue.length && this.w === 0 && this.face === this.dir) this._next();      // le azioni partono da fermo
      if (!this.clip) this._walk(dt);
    }
    this.mouth = still ? 0 : this._lips(dt);
    this.talk += (this.mouth / 2 - this.talk) * (1 - Math.exp(-dt * 16));
    let pose = this.pose, t0 = 0;
    const c = this.clip, walking = !c && !still && this.w > 0;
    if (c) { t0 = c.t; c.t += dt; pose = this.pose = sample(c, c.t); }
    else if (walking) pose = mix(pose, walkPose(this.gait), this.w * this.w * (3 - 2 * this.w));         // si passa dalla posa da fermo alla camminata senza scatti
    // respiro e piccoli movimenti da fermi (non mentre si mette in posa: il corpo deve restare esattamente dove lo si lascia)
    const b = Math.sin(this.t * 1.7), live = mix(pose, pose, 0);
    if (!still) {
      live.chest += 1.3 * b; live.hip[1] += 0.004 * b - 0.035 * (1 - Math.abs(this.face)); live.head += 1.2 * Math.sin(this.t * 0.83) + 3.2 * this.talk;   // girandosi si abbassa appena; parlando il capo accompagna le sillabe
      if (!c && !walking) { live.armN[0] += 2 * Math.sin(this.t * 1.1); live.armN[1] += 1.5 * b; live.armF[0] -= 2 * Math.sin(this.t * 1.1 + 0.6); }
    }
    // Jl: lo scheletro come se guardasse a destra (serve per disegnarlo); J: lo scheletro dov'è davvero nel mondo (serve per urti, capelli, pallini)
    const X0 = this.x, f = this.face, Jl = solve(live, X0), J = this.live = f === 1 ? Jl : turned(Jl, X0, f);
    this.liveX = X0;                                   // dove si trovava quando le giunture sono state calcolate
    if (c) {
      for (const ev of c.events) this._event(ev, t0, c.t, J, engine);
      if (c.custom) this._strike(J, dt, engine, c);
      if (c.t >= c.dur) {
        this.pose = this.crouched ? CROUCH : IDLE; this.clip = null; this.holding = false; this.marks = null; this.speed = 0;
        if (this.onDone) { const done = this.onDone; this.onDone = null; done(); }
      }
    }
    this.lastFist = fistOf(J, 'N');
    this.trail.push([this.t, this.lastFist[0], this.lastFist[1]]);
    while (this.trail.length > 1 && this.t - this.trail[1][0] >= 1 / 24) this.trail.shift();      // il primo della lista è sempre la posizione di circa 1/24 di secondo fa
    // capelli e sciarpa: catene di molle attaccate alla testa e al collo
    const cH = Math.cos(Jl.aH), sH = Math.sin(Jl.aH), cC = Math.cos(Jl.aC), sC = Math.sin(Jl.aC), wx = x => X0 + (x - X0) * f;
    const hx = this.dims.hair[0], hy = this.dims.hair[1];
    const pa = [wx(Jl.neck[0] + hx * cH + hy * sH), Jl.neck[1] - hx * sH + hy * cH], sa = [wx(Jl.neck[0] - 0.075 * cC + 0.03 * sC), Jl.neck[1] + 0.075 * sC + 0.03 * cC];
    const sub = Math.max(1, Math.ceil(dt * 120)), h = dt / sub, wind = engine.env.wind;
    for (let i = 0; i < sub; i++) { this.pony.step(h, pa[0], pa[1], wind * 0.6); this.scarf.step(h, sa[0], sa[1], wind); }
    if (this.t > this.blinkAt) { if (this.expr === 'neutra') this.blink = 0.13; this.blinkAt = this.t + 2.2 + this.rnd() * 3.5; }      // con le altre espressioni gli occhi restano come sono: hanno il loro sopracciglio
    this.blink -= dt;
    for (let i = this.fx.length - 1; i >= 0; i--) { this.fx[i].t += dt; if (this.fx[i].t > 0.16) this.fx.splice(i, 1); }
    // cadenza da anime: il personaggio cambia posa 12 volte al secondo, 24 nei momenti veloci, mentre cammina e mentre si gira
    this.stepT += dt;
    const cl = this.clip, fast = (cl && cl.fast && (cl.fast === 'auto' ? this.speed > 3.2 : cl.t >= cl.fast[0] && cl.t <= cl.fast[1])) || this.w > 0 || f !== this.dir;
    const period = this.cadence && !still ? (fast ? 1 / 24 : 1 / 12) : 0;
    if (!this.disp || this.stepT >= period) {
      this.stepT = period ? this.stepT % period : 0;
      const fw = this.lastFist;
      const fd = Math.abs(f) < 0.35 ? (f < 0 ? -0.35 : 0.35) : f;      // girandosi non si vede mai esattamente di taglio: il disegno non si riduce a una riga
      // il viso: quali occhi e quale bocca sovrapporre alla testa di base (niente = quelli della testa di base)
      const has = this.dims.face.has, E = EXPR[this.expr] || EXPR.neutra;
      const eyes = this.blink > 0 && has.eBlink ? 'eBlink' : E.eyes && has[E.eyes] ? E.eyes : null;
      let lips = E.mouth && has[E.mouth] ? E.mouth : null;
      if (this.mouth === 2) lips = has.mOpen ? 'mOpen' : has.mHalf ? 'mHalf' : lips;
      else if (this.mouth === 1) lips = has.mHalf ? 'mHalf' : has.mOpen ? 'mOpen' : lips;
      this.disp = { J: Jl, x: X0, face: fd, pony: this.pony.points(), scarf: this.scarf.points(), eyes, lips, holding: this.holding, fist: fw, smear: null };
      // la scia: da dove stava la mano un ventiquattresimo di secondo fa, se nel frattempo ha fatto molta strada (vale con e senza cadenza)
      const old = this.trail.length ? this.trail[0] : null;
      if (old && this.clip && this.t - old[0] > 0.03 && Math.hypot(fw[0] - old[1], fw[1] - old[2]) > 0.32) this.disp.smear = [[old[1], old[2]], fw];
    }
  }
  build(mb, sh, persp) {
    const S = this.disp;
    if (!S) return;
    const J = S.J, D = this.dims, B = AF.bend, X0 = S.x, f = S.face, fl = k => [UV[k][2], UV[k][1], UV[k][0], UV[k][3]], mir = uv => (f < 0 ? [uv[2], uv[1], uv[0], uv[3]] : uv);
    // il corpo è costruito come se guardasse a destra; poi i suoi punti vengono ribaltati attorno a lui se guarda a sinistra (o schiacciati mentre si gira)
    let from = mb.n;
    const flip = () => { if (f !== 1) mb.scaleX(from, X0, f); from = mb.n; };
    const fist = (k, shade) => { const w = J['wr' + k], a = J['fa' + k]; mb.quad(w[0] + Math.cos(a) * 0.045, w[1] + Math.sin(a) * 0.045, D.fist.w, D.fist.h, a, UV.fist, shade); };
    const leg = (k, shade) => {
      const an = J['an' + k], kn = J['kn' + k];
      mb.ribbon(B(J['hp' + k], kn, an, 0.08), D.leg, fl('leg'), shade, 0.06, 0.03);
      mb.quad(an[0], an[1], D.shoe.w, D.shoe.h, J['pl' + k] ? 0 : Math.atan2(an[1] - kn[1], an[0] - kn[0]) + Math.PI / 2, UV.shoe, shade, D.shoe.p[0], D.shoe.p[1]);
    };
    sh.quad(X0 + ((J.anN[0] + J.anF[0]) / 2 - X0) * f, 0, 0.82, 0.55 * persp, 0, UV.shadow, -0.85);
    mb.ribbon(B(J.shF, J.elF, J.wrF, 0.06), D.arm, fl('arm'), 0.68, 0.05, 0.03);
    fist('F', 0.68);
    leg('F', 0.72); leg('N', 1);
    mb.ribbon(B(J.pel, J.chest, J.neck, 0.1), D.torso, [UV.torso[0], UV.torso[3], UV.torso[2], UV.torso[1]], 1, 0.07, 0.07);
    flip();
    // capelli e stoffa sono già al loro posto nel mondo: non vanno ribaltati, cambia solo il verso del disegno
    if (D.on.scarf) mb.ribbon(S.scarf, D.scarf, mir(UV.scarf), 1, 0, 0);
    if (D.on.pony) mb.ribbon(S.pony, D.pony, mir(UV.pony), 1, 0, 0);
    from = mb.n;
    mb.quad(J.neck[0], J.neck[1], D.head.w, D.head.h, -J.aH, UV.head, 1, D.head.p[0], D.head.p[1]);
    const F = D.face;
    if (S.eyes) mb.quad(J.neck[0], J.neck[1], F.eyes.w, F.eyes.h, -J.aH, UV[S.eyes], 1, F.eyes.p[0], F.eyes.p[1]);
    if (S.lips) mb.quad(J.neck[0], J.neck[1], F.mouth.w, F.mouth.h, -J.aH, UV[S.lips], 1, F.mouth.p[0], F.mouth.p[1]);
    if (D.on.wrap) mb.quad(J.neck[0] - 0.01, J.neck[1] - 0.005, 0.26, 0.16, -J.aC, UV.wrap, 1);
    flip();
    if (S.smear) mb.ribbon(S.smear, 0.1, UV.smear, -0.85, 0.05, 0.1);
    from = mb.n;
    mb.ribbon(B(J.shN, J.elN, J.wrN, 0.06), D.arm, fl('arm'), 1, 0.05, 0.03);
    if (S.holding) { const w = J.wrN, a = J.faN; mb.quad(w[0] + Math.cos(a) * 0.07, w[1] + Math.sin(a) * 0.07, 0.09, 0.16, a, UV.can, 1); }
    fist('N', 1);
    flip();
  }
  buildFx(fx) {
    for (const e of this.fx) { const k = e.t / 0.16; fx.quad(e.x, e.y, 0.5 + k * 0.9, 0.5 + k * 0.9, e.rot, UV.spark, -(1 - k)); }
  }
}

/* Mette in scena il personaggio con i suoi oggetti e restituisce il livello da dare al motore. */
function create(engine, o) {
  // l'immagine composta serve solo fino a quando è nella memoria grafica: poi la tela si libera (quella provvisoria resta, serve da base)
  const load = cv => { const t = engine.texture(cv, true); if (cv !== sheet0) cv.width = cv.height = 0; return t; };
  let tex = load(compose(defaultDef(), null));
  const M = AF.MeshBuilder;
  const props = new AF.Props(global.Matter), actor = new Actor(o.x, props);
  const shadow = new M(tex, 600), objs = new M(tex, 600), body = new M(tex, 3000), fx = new M(tex, 300);
  shadow.noMirror = true; fx.noMirror = true; fx.add = true;
  const boxes = [];
  let bx = o.x + 1.08, cx = o.x + 3.9, cone = null, away = 0;       // dove stanno di casa le scatole e il cono
  function reset() {
    for (const it of boxes) props.remove(it);
    boxes.length = 0;
    if (cone) props.remove(cone);
    cone = null;
    if (!props.M) return;
    for (let i = 0; i < 3; i++) boxes.push(props.add('box', bx + (i === 1 ? 0.02 : 0), 0.226 + i * 0.452, 0.45, 0.45, { friction: 0.7, restitution: 0.12, density: 0.0005 }));
    cone = props.add('cone', cx, 0.2, 0.36, 0.5, { friction: 0.8, restitution: 0.15, density: 0.0006 });
  }
  reset();
  props.onBounce = (x, v) => { if (engine.splashes.length < 170) for (let i = 0; i < 3; i++) engine.splashes.push({ X: x + (i - 1) * 0.06, Z: o.z, t: 0 }); if (cast.onBounce) cast.onBounce(v); };
  actor.onStep = x => { if (engine.splashes.length < 170) engine.splashes.push({ X: x, Z: o.z, t: 0 }); if (cast.onStep) cast.onStep(); };   // ogni passo muove l'acqua a terra
  const node = {
    group: 'actor', type: 'mesh', z: o.z, pre: true, mirror: true, tint: [0.9, 0.93, 1],
    update(dt, eng) {
      actor.update(dt, eng);
      props.step(dt);
      // se le scatole sono volate via, dopo qualche secondo tornano al loro posto
      away = boxes.some(b => Math.abs(b.x - bx) < 0.6 && b.y < 1.6) || !boxes.length ? 0 : away + dt;
      if (away > 6) { reset(); away = 0; }
    },
    batches(eng) {
      const persp = eng.cam.y / (o.z - eng.cam.z);
      shadow.reset(); objs.reset(); body.reset(); fx.reset();
      props.build(objs, shadow, UV, persp);
      actor.build(body, shadow, persp);
      actor.buildFx(fx);
      return [shadow, objs, body, fx];
    }
  };
  const cast = {
    node, actor, props, reset, onBounce: null, onStep: null, fistOf, BODY, defaultDef, cleanDef, SC, rects: Object.assign({}, AT, EX), sheet: exampleSheet,
    // il viso: le espressioni che esistono, quelle che i disegni in uso permettono, le teste da cui si prendono occhi e bocca
    face: {
      list: Object.keys(EXPR).map(id => [id, EXPR[id].name]), heads: HEADS, zones: def => zonesOf(def),
      has: id => { const E = EXPR[id], h = actor.dims.face.has; return !!E && (!E.eyes || h[E.eyes] || h[E.mouth]); },
      talks: () => { const h = actor.dims.face.has; return !!(h.mOpen || h.mHalf); }
    },
    // quello che serve all'officina dei movimenti per leggere e scrivere le pose
    pose: { idle: () => mix(IDLE, IDLE, 0), solve, armIK, mix, sample, moveClip, cleanPose, cleanMove, cleanMoves, eases: Object.keys(EASE) },
    /* Cambia i disegni del personaggio: def descrive i pezzi, img è il foglio dell'utente (o niente per il provvisorio). */
    setCharacter(def, img) {
      const old = tex;
      tex = load(compose(def, img));
      for (const b of [shadow, objs, body, fx]) b.tex = tex;
      engine.gl.deleteTexture(old.t);
      actor.dims = dimsOf(def);
    },
    /* Porta le scatole e il cono davanti al punto x (dir: 1 a destra, −1 a sinistra) e li rimette in piedi. */
    home(x, dir) { const d = dir < 0 ? -1 : 1; bx = x + d * 1.08; cx = x + d * 3.9; away = 0; reset(); },
    /* Sposta il personaggio in un punto della strada, fermo e rivolto a destra, con i suoi oggetti davanti. */
    place(x) {
      actor.rest();
      // capelli e sciarpa si spostano con lui così come sono, mossi dal vento: se ripartissero da fermi li si vedrebbe ricadere a ogni spostamento
      for (const c of [actor.pony, actor.scarf]) if (c.started) c.shift(x - actor.x);
      actor.x = x; actor.dir = actor.face = 1;
      for (const c of actor.cans.splice(0)) props.remove(c);
      this.home(x, 1);
    }
  };
  return cast;
}

global.Personaggio = { create };
})(window);
