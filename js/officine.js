/* Le officine.
   - Officina del personaggio: si carica un foglio con i pezzi e si incornicia ogni pezzo; il motore li monta sullo scheletro.
   - Officina delle scene: si sostituiscono le immagini dei livelli e si regolano distanza, altezza e posizione.
   Tutto quello che si fa qui diventa dati del progetto e viene salvato; all'apertura della pagina il progetto salvato torna com'era. */
(function (global) {
'use strict';
const $ = id => document.getElementById(id);
const PR = global.Progetto, clamp = global.AnimeEngine.clamp, ID = PR.ID;
const num = (v, d, a, b) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
const metres = v => (Math.round(v * 10) / 10).toString().replace('.', ',') + ' m';

/* Prepara un'immagine scelta dal dispositivo: una copia di lavoro (se serve rimpicciolita) e il file da mettere nel deposito.
   I formati che il deposito non accetta diventano PNG. */
async function prepare(file, img, max, copy) {
  // oltre al lato più lungo si limita l'area: su iPad e iPhone una tela più grande di 16 milioni di punti resta vuota
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(w0, h0), copy ? Math.sqrt(16e6 / (w0 * h0)) : 1);
  const plain = k === 1 && /^image\/(png|jpeg|webp)$/.test(file.type);
  if (plain && !copy) return { pic: img, blob: file, type: file.type, w: w0, h: h0 };
  const k2 = Math.min(k, Math.sqrt(16e6 / (w0 * h0))), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w0 * k2)); cv.height = Math.max(1, Math.round(h0 * k2));
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  if (plain) return { pic: cv, blob: file, type: file.type, w: cv.width, h: cv.height };
  const blob = await new Promise(res => { try { cv.toBlob(res, 'image/png'); } catch (e) { res(null); } });
  return { pic: cv, blob, type: 'image/png', w: cv.width, h: cv.height };
}
/* Pulsante che chiede conferma: il primo tocco cambia la scritta, il secondo esegue. */
function confirmButton(btn, question, run) {
  const text = btn.textContent;
  let armed = 0;
  const calm = () => { clearTimeout(armed); armed = 0; btn.textContent = text; };
  btn.addEventListener('click', () => { if (armed) { calm(); run(); } else { btn.textContent = question; armed = setTimeout(calm, 5000); } });
  return calm;
}

function setup(ctx) {
  const engine = ctx.engine, scene = ctx.scene, cast = ctx.cast;
  // con uno schermo largo l'officina del personaggio lascia a destra una striscia con la scena dal vivo:
  // qui si dice dove cade il centro di quella striscia (frazione della larghezza), oppure 0 se non c'è
  const strip = () => {
    if ($('lab').hidden || !window.matchMedia('(orientation:landscape) and (min-width:1000px)').matches) return 0;
    const r = $('lab').getBoundingClientRect().right, w = window.innerWidth;
    return w - r > 120 ? (r + w) / 2 / w : 0;
  };
  const told = () => { if (ctx.onContent) ctx.onContent(); };

  /* ================= officina del personaggio ================= */
  const NAMES = { head: 'Testa', torso: 'Busto', arm: 'Braccio', leg: 'Gamba', fist: 'Mano', shoe: 'Scarpa', pony: 'Capelli', scarf: 'Stoffa',
    hBlink: 'Occhi chiusi', hHalf: 'Bocca socchiusa', hOpen: 'Bocca aperta', hSmile: 'Sorriso', hSad: 'Tristezza', hAngry: 'Rabbia', hWow: 'Sorpresa', zEyes: 'Zona degli occhi', zMouth: 'Zona della bocca' };
  const COLORS = { head: '#ff5fa8', torso: '#56e0ff', arm: '#ffd84d', leg: '#7dffb0', fist: '#ff9d4d', shoe: '#b99cff', pony: '#ff7b7b', scarf: '#8fd0ff',
    hBlink: '#9be7c4', hHalf: '#ffc27a', hOpen: '#ff8c5a', hSmile: '#ffe066', hSad: '#8fb4ff', hAngry: '#ff6b6b', hWow: '#d7a6ff', zEyes: '#7df0ff', zMouth: '#ffb36b' };
  // le teste delle espressioni (da ognuna il motore prende gli occhi, la bocca o tutti e due) e le due zone del viso, che si regolano sulla testa di base
  const HEADS = Object.keys(cast.face.heads), ZONES = { zEyes: 'eyes', zMouth: 'mouth' }, ALL = cast.BODY.concat(HEADS), FREE = ['pony', 'scarf'].concat(HEADS);
  const SAME = ' Deve essere uguale alla prima in tutto il resto, e va incorniciata intera, come la prima.';
  const HELP = {
    hBlink: 'Facoltativo: la stessa testa con gli occhi chiusi, per il battito di ciglia.' + SAME,
    hHalf: 'Facoltativo: la stessa testa con la bocca socchiusa.' + SAME,
    hOpen: 'La stessa testa con la bocca aperta: è quella che serve per farlo parlare.' + SAME,
    hSmile: 'Facoltativo: la stessa testa che sorride. Il motore ne prende solo gli occhi e la bocca.' + SAME,
    hSad: 'Facoltativo: la stessa testa con l\'espressione triste. Il motore ne prende solo gli occhi e la bocca.' + SAME,
    hAngry: 'Facoltativo: la stessa testa con l\'espressione arrabbiata. Il motore ne prende solo gli occhi e la bocca.' + SAME,
    hWow: 'Facoltativo: la stessa testa con l\'espressione sorpresa. Il motore ne prende solo gli occhi e la bocca.' + SAME,
    zEyes: 'Sposta il riquadro tratteggiato sulla prima testa in modo che contenga occhio e sopracciglio, con un po\' di pelle attorno. Dalle altre teste il motore prende questa stessa zona.',
    zMouth: 'Sposta il riquadro tratteggiato sulla prima testa in modo che contenga la bocca, con un po\' di pelle attorno. Dalle altre teste il motore prende questa stessa zona.',
    head: 'Incornicia la testa, rivolta verso destra. Poi premi «Segna il collo» e tocca il punto dove la testa si attacca al collo.',
    torso: 'Incornicia il busto in piedi: collo in alto, fianchi in basso.',
    arm: 'Incornicia un braccio disteso in verticale: spalla in alto, polso in basso. Vale per tutte e due le braccia.',
    leg: 'Incornicia una gamba distesa in verticale: anca in alto, caviglia in basso. Vale per tutte e due le gambe.',
    fist: 'Incornicia la mano chiusa a pugno.',
    shoe: 'Incornicia la scarpa, con la punta verso destra.',
    pony: 'Facoltativo: una ciocca o una coda di capelli in verticale, con l\'attaccatura in alto. Si muoverà con la fisica.',
    scarf: 'Facoltativo: una striscia di stoffa in verticale, con l\'attaccatura in alto: sciarpa, nastro, mantello. Si muoverà con la fisica.'
  };
  const C = { def: cast.defaultDef(), img: null, sel: 'head', pivot: false, drag: null, timer: 0, dirty: false, note: '', alone: false, rev: 0 };
  const V = { z: 1, cx: 0.5, cy: 0.5 };                     // ingrandimento del foglio e punto al centro del riquadro di lavoro
  const lab = $('labCanvas'), lg = lab.getContext('2d');
  const sheetImg = () => C.img || cast.sheet();
  const zoneIn = (z, hr) => [hr[0] + z[0] * hr[2], hr[1] + z[1] * hr[3], z[2] * hr[2], z[3] * hr[3]];
  const rectOf = k => {
    if (ZONES[k]) { const hr = rectOf('head'); return hr ? zoneIn(cast.face.zones(C.def)[ZONES[k]], hr) : null; }      // le zone stanno dentro la testa e la seguono
    return C.def.sheet ? (C.def.parts[k] ? C.def.parts[k].r : null) : cast.rects[k].map(v => v * cast.SC);
  };
  // fin dove può arrivare il riquadro che si sta disegnando: tutto il foglio, oppure la testa per le zone del viso
  const bounds = v => { const hr = ZONES[C.sel] ? rectOf('head') : null; return hr ? [hr[0], hr[1], hr[0] + hr[2], hr[1] + hr[3]] : [0, 0, v.sw, v.sh]; };
  const pivotOf = () => (C.def.sheet ? (C.def.parts.head && C.def.parts.head.p) || [0.4, 0.95] : [0.48, 0.923]);
  // riga di stato: una frase dell'officina e, dopo, lo stato del salvataggio (alone: la frase dice già tutto, per esempio che il foglio non è salvato)
  const status = (el, note, alone) => { el.textContent = alone ? note : note + (note ? ' ' : '') + PR.label(); };
  const say = (t, alone) => { C.note = t; C.alone = !!alone; status($('labStatus'), C.note, C.alone); };

  function view() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), cw = lab.clientWidth, ch = lab.clientHeight, im = sheetImg(), sw = im.naturalWidth || im.width, sh = im.naturalHeight || im.height;
    if (lab.width !== Math.round(cw * dpr) || lab.height !== Math.round(ch * dpr)) { lab.width = Math.round(cw * dpr); lab.height = Math.round(ch * dpr); }
    const k0 = Math.max(0.001, Math.min((cw - 28) / sw, (ch - 44) / sh)), k = k0 * V.z, W = sw * k, H = sh * k, hx = cw / 2 / W, hy = ch / 2 / H;
    V.cx = W <= cw ? 0.5 : clamp(V.cx, hx, 1 - hx);        // il foglio non esce mai dal riquadro
    V.cy = H <= ch ? 0.5 : clamp(V.cy, hy, 1 - hy);
    return { dpr, cw, ch, sw, sh, k0, k, ox: cw / 2 - V.cx * W, oy: ch / 2 - V.cy * H };
  }
  /* Cambia l'ingrandimento tenendo fermo il punto del foglio che sta sotto (px, py). */
  function zoomAt(px, py, z) {
    const v = view(), ix = (px - v.ox) / v.k, iy = (py - v.oy) / v.k;
    V.z = clamp(z, 1, 10);
    const k = v.k0 * V.z;
    V.cx = (v.cw / 2 - px + ix * k) / (v.sw * k); V.cy = (v.ch / 2 - py + iy * k) / (v.sh * k);
    drawLab();
  }
  function drawLab() {
    if ($('lab').hidden) return;
    const v = view(), W = v.sw * v.k, H = v.sh * v.k;
    lg.setTransform(v.dpr, 0, 0, v.dpr, 0, 0);
    lg.clearRect(0, 0, v.cw, v.ch);
    lg.save(); lg.beginPath(); lg.rect(Math.max(0, v.ox), Math.max(0, v.oy), Math.min(W, v.cw), Math.min(H, v.ch)); lg.clip();
    const x0 = Math.max(0, Math.floor(-v.ox / 16)), y0 = Math.max(0, Math.floor(-v.oy / 16));
    for (let y = y0; y * 16 < H && v.oy + y * 16 < v.ch; y++) for (let x = x0; x * 16 < W && v.ox + x * 16 < v.cw; x++) { lg.fillStyle = (x + y) & 1 ? '#1a1f3a' : '#242b4e'; lg.fillRect(v.ox + x * 16, v.oy + y * 16, 16, 16); }
    lg.imageSmoothingEnabled = v.k < 3; lg.imageSmoothingQuality = 'high';
    lg.drawImage(sheetImg(), v.ox, v.oy, W, H);
    lg.restore();
    lg.font = '700 12px system-ui, sans-serif'; lg.textBaseline = 'alphabetic';
    const zones = cast.face.zones(C.def);
    for (const k of ALL.concat(Object.keys(ZONES))) {
      const on = k === C.sel, zone = !!ZONES[k], r = on && C.drag && C.drag.rect ? C.drag.rect : rectOf(k);
      if (!r) continue;
      const x = v.ox + r[0] * v.k, y = v.oy + r[1] * v.k, w = r[2] * v.k, h = r[3] * v.k;
      lg.setLineDash(zone ? [6, 4] : []);
      lg.globalAlpha = on ? 1 : 0.75; lg.strokeStyle = COLORS[k]; lg.lineWidth = on ? 3 : 1.5; lg.strokeRect(x, y, w, h);
      lg.setLineDash([]);
      // su ogni testa delle espressioni si vede, sottile, la zona che il motore ne prenderà
      if (cast.face.heads[k]) {
        lg.setLineDash([4, 4]); lg.lineWidth = 1; lg.globalAlpha = 0.9;
        for (const c of cast.face.heads[k]) { const z = zoneIn(zones[c === 'e' ? 'eyes' : 'mouth'], r); lg.strokeStyle = COLORS[c === 'e' ? 'zEyes' : 'zMouth']; lg.strokeRect(v.ox + z[0] * v.k, v.oy + z[1] * v.k, z[2] * v.k, z[3] * v.k); }
        lg.setLineDash([]);
      }
      if (!on) continue;
      lg.globalAlpha = 1;
      const tw = lg.measureText(NAMES[k]).width + 10, ty = y >= 20 ? y - 18 : y + h + 1;
      lg.fillStyle = COLORS[k]; lg.fillRect(x - 1, ty, tw, 18); lg.fillStyle = '#0b0e22'; lg.fillText(NAMES[k], x + 4, ty + 13);
      if (C.def.sheet) { lg.fillStyle = '#ffffff'; lg.strokeStyle = '#0b0e22'; lg.lineWidth = 1.5; for (const c of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { lg.fillRect(c[0] - 5, c[1] - 5, 10, 10); lg.strokeRect(c[0] - 5, c[1] - 5, 10, 10); } }
      if (k === 'head') {
        const p = pivotOf(), px = x + p[0] * w, py = y + p[1] * h;
        lg.strokeStyle = '#0b0e22'; lg.lineWidth = 4; lg.beginPath(); lg.arc(px, py, 7, 0, 7); lg.stroke();
        lg.strokeStyle = '#ffffff'; lg.lineWidth = 2; lg.beginPath(); lg.arc(px, py, 7, 0, 7); lg.moveTo(px - 12, py); lg.lineTo(px + 12, py); lg.moveTo(px, py - 12); lg.lineTo(px, py + 12); lg.stroke();
      }
    }
    lg.globalAlpha = 1;
  }
  function chips() {
    for (const [id, list] of [['labParts', cast.BODY], ['labHeads', HEADS], ['labZones', Object.keys(ZONES)]]) {
      const box = $(id);
      box.textContent = '';
      for (const k of list) {
        const b = document.createElement('button'), dot = document.createElement('i');
        b.type = 'button'; b.className = 'chip'; b.dataset.part = k;
        dot.style.background = COLORS[k];
        b.append(dot, NAMES[k] + (C.def.sheet && C.def.parts[k] ? ' ✓' : ''));
        b.setAttribute('aria-pressed', String(k === C.sel));
        box.append(b);
      }
    }
    $('labHelp').textContent = C.def.sheet ? HELP[C.sel] : 'Questo è il foglio provvisorio e serve da esempio: ogni pezzo è separato dagli altri, di profilo, rivolto a destra; oltre alla testa ci sono le stesse teste con gli occhi chiusi, la bocca aperta e le varie espressioni. Carica il tuo foglio fatto allo stesso modo, poi incornicia i pezzi uno alla volta.';
    $('labDrop').hidden = !(C.def.sheet && FREE.indexOf(C.sel) >= 0 && C.def.parts[C.sel]);
    $('labPivot').hidden = !(C.def.sheet && C.sel === 'head' && C.def.parts.head);
    $('labPivot').setAttribute('aria-pressed', String(C.pivot));
    $('labTune').hidden = !C.def.sheet;
    $('labDefault').hidden = !C.def.sheet;
  }
  function controls() {
    $('labKey').checked = C.def.key.on; $('labAll').checked = !!C.def.key.all; $('labTol').value = C.def.key.tol;
    $('labAll').disabled = $('labTol').disabled = !C.def.key.on;
    for (const k of ['head', 'fist', 'shoe']) $('lab-' + k).value = Math.round(C.def.scale[k] * 100);
  }
  const syncLab = () => { if (!$('lab').hidden) { controls(); chips(); drawLab(); } };
  /* Mette in scena il personaggio descritto in C; se la modifica è di chi usa la pagina, la salva. */
  function useChar(mine) {
    try { cast.setCharacter(C.def, C.img); } catch (e) { say('Non riesco a usare questo foglio su questo dispositivo.'); return false; }
    if (mine && C.def.sheet !== 'locale') PR.save('personaggio', C.def);
    told();
    return true;
  }
  function changed(now) {
    C.rev++; C.dirty = true;
    drawLab(); chips();
    clearTimeout(C.timer);
    C.timer = setTimeout(() => { C.dirty = false; useChar(true); }, now ? 0 : 300);
  }

  // ---- gesti sul foglio: un dito o il mouse disegna, due dita spostano e ingrandiscono
  const ptr = new Map();
  let pinch = null, block = false;
  const at = e => { const b = lab.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  const toImg = (p, v) => [(p.x - v.ox) / v.k, (p.y - v.oy) / v.k];
  const inside = (p, r) => p[0] >= r[0] && p[1] >= r[1] && p[0] <= r[0] + r[2] && p[1] <= r[1] + r[3];
  lab.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pos = at(e);
    ptr.set(e.pointerId, pos);
    try { lab.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
    if (ptr.size === 2) {
      const a = [...ptr.values()], v = view(), mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
      C.drag = null; block = true;
      pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, z: V.z, ix: (mx - v.ox) / v.k, iy: (my - v.oy) / v.k };
      drawLab();
      return;
    }
    if (ptr.size > 2 || block) return;
    if (!C.def.sheet) { say('Carica il tuo foglio per incorniciare i pezzi.'); return; }
    if (ZONES[C.sel] && !C.def.parts.head) { say('Prima incornicia la testa: le zone del viso stanno dentro il suo riquadro.'); return; }
    const v = view(), p = toImg(pos, v), r = rectOf(C.sel), tol = 18 / v.k;
    if (C.pivot) {
      const hr = rectOf('head');
      if (hr && inside(p, hr)) { C.def.parts.head.p = [(p[0] - hr[0]) / hr[2], (p[1] - hr[1]) / hr[3]]; C.pivot = false; say('Collo segnato.'); changed(); }
      else say('Tocca dentro il riquadro della testa.');
      return;
    }
    if (r) {
      const cs = [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0], r[1] + r[3]], [r[0] + r[2], r[1] + r[3]]];
      for (let i = 0; i < 4; i++) if (Math.hypot(p[0] - cs[i][0], p[1] - cs[i][1]) < tol) { C.drag = { mode: 'corner', a: cs[3 - i], rect: r.slice() }; return; }
      if (inside(p, r)) { C.drag = { mode: 'move', a: p, base: r.slice(), rect: r.slice() }; return; }
    }
    C.drag = { mode: 'new', a: p, rect: null };
  });
  lab.addEventListener('pointermove', e => {
    if (!ptr.has(e.pointerId)) return;
    const pos = at(e);
    ptr.set(e.pointerId, pos);
    if (pinch && ptr.size >= 2) {
      const a = [...ptr.values()], v = view(), mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
      V.z = clamp(pinch.z * Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) / pinch.d, 1, 10);
      const k = v.k0 * V.z;
      V.cx = (v.cw / 2 - mx + pinch.ix * k) / (v.sw * k); V.cy = (v.ch / 2 - my + pinch.iy * k) / (v.sh * k);
      drawLab();
      return;
    }
    const d = C.drag;
    if (!d) return;
    const v = view(), p = toImg(pos, v), B = bounds(v);
    if (d.mode === 'move') d.rect = [clamp(d.base[0] + p[0] - d.a[0], B[0], Math.max(B[0], B[2] - d.base[2])), clamp(d.base[1] + p[1] - d.a[1], B[1], Math.max(B[1], B[3] - d.base[3])), d.base[2], d.base[3]];
    else {
      const x0 = clamp(Math.min(d.a[0], p[0]), B[0], B[2]), y0 = clamp(Math.min(d.a[1], p[1]), B[1], B[3]), x1 = clamp(Math.max(d.a[0], p[0]), B[0], B[2]), y1 = clamp(Math.max(d.a[1], p[1]), B[1], B[3]);
      d.rect = [x0, y0, x1 - x0, y1 - y0];
    }
    drawLab();
  });
  const lift = e => {
    if (!ptr.delete(e.pointerId)) return;
    if (ptr.size < 2) pinch = null;
    if (ptr.size) return;
    if (block) { block = false; C.drag = null; drawLab(); return; }
    const d = C.drag;
    C.drag = null;
    const hr = ZONES[C.sel] ? rectOf('head') : null;
    if (d && d.rect && hr && C.def.sheet) {
      // una zona del viso: si salva come frazione del riquadro della testa, così resta al suo posto se la testa viene incorniciata di nuovo
      const z = [(d.rect[0] - hr[0]) / hr[2], (d.rect[1] - hr[1]) / hr[3], d.rect[2] / hr[2], d.rect[3] / hr[3]];
      if (z[2] >= 0.05 && z[3] >= 0.05) { C.def.face[ZONES[C.sel]] = z.map(n => Math.round(n * 1000) / 1000); changed(); } else drawLab();
    } else if (d && d.rect && d.rect[2] >= 6 && d.rect[3] >= 6 && C.def.sheet && !ZONES[C.sel]) {
      const old = C.def.parts[C.sel], pt = C.def.parts[C.sel] = { r: d.rect.map(Math.round) };
      if (old && old.p) pt.p = old.p;
      changed();
    } else drawLab();
  };
  lab.addEventListener('pointerup', lift);
  lab.addEventListener('pointercancel', lift);
  lab.addEventListener('wheel', e => {
    e.preventDefault();
    const p = at(e);
    if (e.ctrlKey || e.metaKey) { zoomAt(p.x, p.y, V.z * Math.exp(-e.deltaY * 0.01)); return; }   // pizzico sul trackpad o Ctrl + rotella
    const v = view();
    V.cx += e.deltaX / (v.sw * v.k); V.cy += e.deltaY / (v.sh * v.k);
    drawLab();
  }, { passive: false });
  // pizzico sul trackpad in Safari su Mac (con le dita sullo schermo ci pensano già i gesti qui sopra)
  let g0 = 1;
  lab.addEventListener('gesturestart', e => { e.preventDefault(); g0 = V.z; });
  lab.addEventListener('gesturechange', e => { e.preventDefault(); if (!ptr.size && e.scale > 0) zoomAt(lab.clientWidth / 2, lab.clientHeight / 2, g0 * e.scale); });
  const zoomBy = f => zoomAt(lab.clientWidth / 2, lab.clientHeight / 2, V.z * f);
  $('labIn').addEventListener('click', () => zoomBy(1.6));
  $('labOut').addEventListener('click', () => zoomBy(1 / 1.6));
  $('labFit').addEventListener('click', () => { V.z = 1; V.cx = V.cy = 0.5; drawLab(); });

  // porta in primo piano una parte del foglio: le zone del viso sono piccole, e da lontano non si riescono a prendere con precisione
  function lookAt(r) {
    const v = view();
    V.z = clamp(Math.min((v.cw - 28) / (r[2] * v.k0), (v.ch - 44) / (r[3] * v.k0)) * 0.8, 1, 10);
    V.cx = (r[0] + r[2] / 2) / v.sw; V.cy = (r[1] + r[3] / 2) / v.sh;
  }
  $('labPick').addEventListener('click', e => {
    const b = e.target.closest('[data-part]');
    if (!b) return;
    C.sel = b.dataset.part; C.pivot = false; say('');
    const hr = ZONES[C.sel] ? rectOf('head') : null;
    if (hr) lookAt(hr);
    drawLab(); chips();
  });
  $('labDrop').addEventListener('click', () => { if (C.def.sheet && FREE.indexOf(C.sel) >= 0 && C.def.parts[C.sel]) { delete C.def.parts[C.sel]; say('Riquadro tolto.'); changed(); } });
  $('labPivot').addEventListener('click', () => { C.pivot = !C.pivot; say(C.pivot ? 'Tocca il punto del collo dentro il riquadro della testa.' : ''); chips(); });
  $('labKey').addEventListener('change', e => { C.def.key.on = e.target.checked; controls(); changed(); });
  $('labAll').addEventListener('change', e => { C.def.key.all = e.target.checked; changed(); });
  $('labTol').addEventListener('input', e => { C.def.key.tol = Number(e.target.value); changed(); });
  for (const k of ['head', 'fist', 'shoe']) $('lab-' + k).addEventListener('input', e => { C.def.scale[k] = Number(e.target.value) / 100; changed(); });
  const calmDefault = confirmButton($('labDefault'), 'Confermi? I riquadri si perdono', () => {
    C.def = cast.defaultDef(); C.img = null; C.sel = 'head'; C.pivot = false; V.z = 1;
    say('Ora c\'è di nuovo il personaggio provvisorio.');
    controls(); changed(true);
  });
  $('labFile').addEventListener('change', async () => {
    const file = $('labFile').files && $('labFile').files[0];
    $('labFile').value = '';
    if (!file) return;
    say('Carico il foglio…');
    const url = URL.createObjectURL(file);
    let f = null;
    try { f = await prepare(file, await PR.image(url), 3000, true); } catch (e) { f = null; }
    URL.revokeObjectURL(url);
    if (!f) { say('Non riesco ad aprire questo file. Usa un\'immagine PNG o JPG.'); return; }
    // i riquadri restano se il foglio nuovo ha le stesse misure di quello di prima: basta ricaricare un foglio ritoccato
    const old = C.def, keep = !!(old.sheet && old.size && old.size[0] === f.w && old.size[1] === f.h && Object.keys(old.parts).length);
    const def = keep ? cast.cleanDef(old) : cast.defaultDef();
    if (!keep) {
      const g = f.pic.getContext('2d'), px = g.getImageData(2, 2, 1, 1).data, far = g.getImageData(f.w - 3, f.h - 3, 1, 1).data;
      const solid = px[3] > 250 && far[3] > 250 && Math.abs(px[0] - far[0]) + Math.abs(px[1] - far[1]) + Math.abs(px[2] - far[2]) < 60;
      // sfondo pieno: si toglie il colore dell'angolo. Se è un colore acceso (verde, magenta) lo si toglie ovunque, se è bianco o grigio solo attorno al pezzo
      def.key = { on: solid, color: [px[0], px[1], px[2]], tol: 48, all: solid && Math.max(px[0], px[1], px[2]) - Math.min(px[0], px[1], px[2]) > 90 };
    }
    def.sheet = 'locale'; def.size = [f.w, f.h];
    C.def = def; C.img = f.pic; C.pivot = false; V.z = 1;
    if (!keep) C.sel = 'head';
    calmDefault(); controls(); changed(true);
    say('Salvo il foglio…');
    const up = f.blob ? await PR.upload(f.blob, f.type) : { id: null, why: 'errore' };
    if (C.def !== def) { if (up.id) PR.forget(up.id); return; }              // nel frattempo è stato caricato altro
    const done = keep ? 'Foglio caricato: ho tenuto i riquadri perché ha le stesse misure di prima.' : 'Foglio caricato. Per lavorare con più precisione ingrandiscilo con due dita o con i pulsanti + e −.';
    if (up.id) { def.sheet = up.id; PR.save('personaggio', def); say(done); }
    else say(done + ' ' + PR.why(up.why, true) + ': il foglio resta finché tieni aperta la pagina.', true);
  });
  function openLab() {
    $('lab').hidden = false;
    document.body.classList.add('lab-open');
    controls(); chips(); status($('labStatus'), C.note, C.alone);
    requestAnimationFrame(drawLab);
    $('labClose').focus({ preventScroll: true });
    if (ctx.onLab) ctx.onLab(true);
  }
  function closeLab() {
    if ($('lab').hidden) return;
    $('lab').hidden = true;
    document.body.classList.remove('lab-open');
    calmDefault();
    if (C.dirty) { clearTimeout(C.timer); C.dirty = false; useChar(true); }
    if (ctx.onLab) ctx.onLab(false);
  }
  $('labClose').addEventListener('click', closeLab);
  $('labTry').addEventListener('click', closeLab);
  window.addEventListener('resize', drawLab);

  /* Quello che l'archivio contiene per il personaggio (all'apertura, o quando cambia da un altro dispositivo). */
  async function remoteChar(raw) {
    if (C.def.sheet === 'locale' || C.dirty) return;                 // qui c'è un lavoro in corso: vale quello
    const def = cast.cleanDef(raw);
    if (PR.canon(def) === PR.canon(cast.cleanDef(C.def))) return;      // è già quello che si vede
    const rev = ++C.rev;
    if (!def.sheet) { C.def = def; C.img = null; useChar(false); syncLab(); return; }
    let img = def.sheet === C.def.sheet ? C.img : null;
    if (!img) {
      try { img = await PR.image(PR.urlOf(def.sheet)); }
      catch (e) { if (rev === C.rev) say('Il foglio salvato non si è caricato: per ora c\'è il personaggio provvisorio.'); return; }
    }
    if (rev !== C.rev) return;                                         // nel frattempo qui è cambiato altro
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    if (def.size && def.size[0] > 0 && def.size[1] > 0 && (def.size[0] !== w || def.size[1] !== h)) {
      // l'immagine non ha le misure su cui erano stati presi i riquadri: li si riporta in proporzione
      const kx = w / def.size[0], ky = h / def.size[1];
      for (const k in def.parts) { const r = def.parts[k].r; def.parts[k].r = [r[0] * kx, r[1] * ky, r[2] * kx, r[3] * ky]; }
      def.size = [w, h];
    }
    const was = { def: C.def, img: C.img };
    C.def = def; C.img = img;
    if (!useChar(false)) { C.def = was.def; C.img = was.img; try { cast.setCharacter(C.def, C.img); } catch (e) { /* resta com'era */ } }
    syncLab();
  }

  /* ================= officina delle scene ================= */
  const LNAMES = { sky: 'Cielo', far: 'Città lontana', mid: 'Palazzi', main: 'Piano principale' };
  const START = { sky: { z: 5000, h: 0 }, far: { z: 70, h: 100 }, mid: { z: 22, h: 34 }, main: { z: 8, h: 12 }, extra: { z: 14, h: 10 } };
  const RANGE = { far: { z: [25, 200], h: [20, 200] }, mid: { z: [10, 60], h: [8, 80] }, main: { z: null, h: [4, 40] }, extra: { z: [2, 120], h: [1, 60] } };
  const HOME_X = cast.actor.x, AIR = ctx.atmo, AIR0 = AIR.get();          // posizione e atmosfera con cui la pagina parte
  const S = { layers: {}, extra: [], actorX: HOME_X, rev: 0 };      // i dati della scena
  const RT = {};                                                    // immagini in uso: livello → { tex, a } (a = il file del deposito da cui viene)
  let selL = 'main', note2 = '', alone2 = false;
  const say2 = (t, alone) => { note2 = t; alone2 = !!alone; status($('scStatus'), note2, alone2); };
  const layerOf = id => (id in scene.layers ? S.layers[id] : S.extra.find(e => e.id === id));
  const kindOf = id => (id in scene.layers ? id : 'extra');
  const drop = id => { if (RT[id]) { engine.gl.deleteTexture(RT[id].tex.t); delete RT[id]; } };
  function spriteFor(id, L, tex) {
    const r = tex.w / tex.h;
    if (id === 'sky') { const w = Math.max(26000, 8000 * r); return { tex, x: -w / 2, y: 7300, w, h: w / r }; }   // riempie il cielo senza deformare l'immagine
    const h = L.h, w = h * r;
    return { tex, x: -w / 2 + L.dx, y: L.dy + h, w, h };
  }
  function applyScene() {
    for (const id in scene.layers) {
      const node = scene.layers[id], L = S.layers[id], rt = RT[id];
      if (!L || !rt) { node.sprites = node.baseSprites; node.z = node.baseZ; continue; }
      node.sprites = [spriteFor(id, L, rt.tex)];
      node.z = id === 'far' || id === 'mid' ? L.z : node.baseZ;
    }
    const own = !!(S.layers.main && RT.main), st = scene.setup;
    scene.puffs.hidden = own;
    scene.ground.tex = own ? scene.plainGround() : scene.groundFull;       // sotto un fondale tuo va un asfalto senza strisce né luci dipinte
    if (own) { const sp = scene.layers.main.sprites[0]; st.xMin = Math.max(sp.x, -25.6); st.xMax = Math.min(sp.x + sp.w, 25.6); if (st.xMax - st.xMin < 4) { st.xMin = -2; st.xMax = 2; } }
    else { st.xMin = scene.baseSetup.xMin; st.xMax = scene.baseSetup.xMax; }
    scene.nodes = scene.nodes.filter(n => n.group !== 'extra');
    // un livello appena dietro il personaggio va disegnato prima di lui (pre), uno davanti dopo
    for (const L of S.extra) if (RT[L.id]) scene.nodes.push({ group: 'extra', type: 'sprites', z: L.z, pre: L.z > cast.node.z, haze: L.z > 12 ? Math.min(0.5, (L.z - 12) / 120) : 0, flash: 0.05, sprites: [spriteFor('extra', L, RT[L.id].tex)] });
    engine.setScene(scene);
    told();
  }
  /* I dati della scena così come vanno nell'archivio: solo i livelli la cui immagine è già nel deposito. */
  function sceneData() {
    const keep = L => L && typeof L.a === 'string' && L.a !== 'locale', pick = L => ({ a: L.a, z: L.z, h: L.h, dx: L.dx, dy: L.dy });
    const data = { layers: {}, extra: [], actorX: S.actorX, atmo: AIR.get() };
    for (const id in scene.layers) if (keep(S.layers[id])) data.layers[id] = pick(S.layers[id]);
    for (const L of S.extra) if (keep(L)) data.extra.push(Object.assign({ id: L.id }, pick(L)));
    return data;
  }
  const saveScene = () => { S.rev++; PR.save('scena', sceneData()); };
  function cleanLayer(raw, kind) {
    if (!raw || typeof raw !== 'object' || typeof raw.a !== 'string' || !ID.test(raw.a) || raw.a === 'locale') return null;
    const st = START[kind], rg = RANGE[kind] || {};
    return { a: raw.a, z: rg.z ? num(raw.z, st.z, rg.z[0], rg.z[1]) : st.z, h: rg.h ? num(raw.h, st.h, rg.h[0], rg.h[1]) : st.h, dx: num(raw.dx, 0, -40, 40), dy: num(raw.dy, 0, -10, 30) };
  }
  /* Ripulisce quello che arriva dall'archivio: tiene solo livelli e numeri sensati. */
  function cleanScene(raw) {
    const out = { layers: {}, extra: [], actorX: HOME_X, atmo: Object.assign({}, AIR0) };
    if (!raw || typeof raw !== 'object') return out;
    const a = raw.atmo && typeof raw.atmo === 'object' ? raw.atmo : {}, o = out.atmo;
    for (const k of ['rain', 'fog', 'bloom', 'wet']) o[k] = num(a[k], AIR0[k], 0, 100);
    o.wind = num(a.wind, AIR0.wind, -100, 100);
    if (typeof a.look === 'string' && AIR.looks.indexOf(a.look) >= 0) o.look = a.look;
    if (typeof a.lightning === 'boolean') o.lightning = a.lightning;
    if (typeof a.cadence === 'boolean') o.cadence = a.cadence;
    for (const id in scene.layers) { const L = cleanLayer(raw.layers && raw.layers[id], id); if (L) out.layers[id] = L; }
    for (const e of (Array.isArray(raw.extra) ? raw.extra : [])) {
      const L = cleanLayer(e, 'extra');
      if (L && typeof e.id === 'string' && ID.test(e.id) && !(e.id in scene.layers) && e.id !== 'new' && out.extra.length < 4 && !out.extra.some(x => x.id === e.id)) out.extra.push(Object.assign({ id: e.id }, L));
    }
    out.actorX = num(raw.actorX, HOME_X, -20, 20);
    return out;
  }
  function panel() {
    const box = $('scLayers');
    box.textContent = '';
    const add = (id, text) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.layer = id; b.textContent = text; b.setAttribute('aria-pressed', String(id === selL)); box.append(b); };
    for (const id in LNAMES) add(id, LNAMES[id] + (S.layers[id] ? ' ✓' : ''));
    S.extra.forEach((e, i) => add(e.id, 'Livello ' + (i + 1)));
    if (S.extra.length < 4) add('new', '+ Nuovo livello');
    const L = layerOf(selL), kind = kindOf(selL), rg = RANGE[kind], shown = !!(L && RT[selL]);
    $('scInfo').textContent = selL === 'new' ? 'Carica un\'immagine per aggiungere un livello: per esempio un albero, un muro, una montagna. Poi scegli a che distanza metterlo.'
      : L && !shown ? 'L\'immagine salvata per questo livello non si è caricata. Riapri la pagina per riprovare, oppure caricane un\'altra.'
      : L ? (selL === 'sky' ? 'Stai usando una tua immagine: riempie il cielo partendo dall\'alto.' : 'Stai usando una tua immagine. Il bordo basso poggia a terra.')
      : 'Stai usando il disegno provvisorio. Carica una tua immagine per sostituirlo e regolarla.';
    $('scFileLabel').textContent = L ? 'Cambia immagine' : 'Carica un\'immagine';
    $('scRestore').hidden = !L;
    $('scRestore').textContent = kind === 'extra' ? 'Togli questo livello' : 'Ripristina il provvisorio';
    $('scSliders').hidden = !shown || selL === 'sky';
    if (shown && rg) {
      $('scRowZ').hidden = !rg.z;
      const set = (id, v, mn, mx, step) => { const el = $(id); el.min = mn; el.max = mx; el.step = step; el.value = v; $(id + 'Out').textContent = metres(v); };
      if (rg.z) set('scZ', L.z, rg.z[0], rg.z[1], 1);
      set('scH', L.h, rg.h[0], rg.h[1], 0.5); set('scDy', L.dy, -10, 30, 0.1); set('scDx', L.dx, -40, 40, 0.5);
    }
    $('scActor').value = S.actorX; $('scActorOut').textContent = metres(S.actorX);
  }
  const syncScene = () => { if (!$('scenePanel').hidden) panel(); };
  $('scLayers').addEventListener('click', e => { const b = e.target.closest('[data-layer]'); if (b) { selL = b.dataset.layer; say2(''); panel(); } });
  for (const [id, key] of [['scZ', 'z'], ['scH', 'h'], ['scDy', 'dy'], ['scDx', 'dx']]) $(id).addEventListener('input', e => {
    const L = layerOf(selL);
    if (!L || !RT[selL]) return;
    L[key] = Number(e.target.value);
    $(id + 'Out').textContent = metres(L[key]);
    applyScene(); saveScene();
  });
  $('scActor').addEventListener('input', e => { $('scActorOut').textContent = metres(Number(e.target.value)); });
  $('scActor').addEventListener('change', e => { S.actorX = Number(e.target.value); cast.place(S.actorX); saveScene(); });
  $('scRestore').addEventListener('click', () => {
    const id = selL;
    if (!layerOf(id)) return;
    drop(id);
    if (id in scene.layers) delete S.layers[id]; else { S.extra = S.extra.filter(e => e.id !== id); selL = 'main'; }
    applyScene(); saveScene(); say2(''); panel();
  });
  $('scFile').addEventListener('change', async () => {
    const file = $('scFile').files && $('scFile').files[0];
    $('scFile').value = '';
    if (!file) return;
    say2('Carico l\'immagine…');
    const url = URL.createObjectURL(file);
    let f = null, tex = null;
    try { f = await prepare(file, await PR.image(url), 8192, false); } catch (e) { f = null; }
    if (f) { try { tex = engine.texture(f.pic); } catch (e) { tex = null; } }
    URL.revokeObjectURL(url);
    if (!f) { say2('Non riesco ad aprire questo file. Usa un\'immagine PNG o JPG.'); return; }
    if (!tex) { say2('Non riesco a usare questa immagine su questo dispositivo: prova con una più piccola.'); return; }
    let id = selL;
    if (id === 'new') {
      if (S.extra.length >= 4) { engine.gl.deleteTexture(tex.t); return; }
      id = 'x' + Date.now().toString(36); S.extra.push(Object.assign({ id, dx: 0, dy: 0 }, START.extra)); selL = id;
    } else if (id in scene.layers) S.layers[id] = Object.assign({ dx: 0, dy: 0 }, START[id], S.layers[id] || {});
    const L = layerOf(id);
    if (!L) { engine.gl.deleteTexture(tex.t); return; }
    S.rev++;
    drop(id);
    L.a = 'locale'; RT[id] = { tex, a: 'locale' };
    applyScene(); panel();
    say2('Salvo l\'immagine…');
    const up = f.blob ? await PR.upload(f.blob, f.type) : { id: null, why: 'errore' };
    if (layerOf(id) !== L || !RT[id] || RT[id].tex !== tex) { if (up.id) PR.forget(up.id); return; }   // nel frattempo il livello è cambiato
    if (up.id) { L.a = RT[id].a = up.id; saveScene(); say2('Immagine caricata.'); }
    else say2('Immagine caricata. ' + PR.why(up.why) + ': resta finché tieni aperta la pagina.', true);
  });
  function openScene() { $('scenePanel').hidden = false; status($('scStatus'), note2, alone2); panel(); }
  $('scClose').addEventListener('click', () => { $('scenePanel').hidden = true; });

  /* Quello che l'archivio contiene per la scena (all'apertura, o quando cambia da un altro dispositivo). */
  async function remoteScene(raw) {
    const want = cleanScene(raw);
    if (PR.canon(want) === PR.canon(sceneData())) return;              // è già quello che si vede
    const rev = ++S.rev, list = [], imgs = {};
    for (const id in want.layers) list.push([id, want.layers[id]]);
    for (const L of want.extra) list.push([L.id, L]);
    await Promise.all(list.map(async ([id, L]) => {
      if (RT[id] && RT[id].a === L.a) return;
      try { imgs[id] = await PR.image(PR.urlOf(L.a)); } catch (e) { imgs[id] = null; }
    }));
    if (rev !== S.rev) return;                                          // nel frattempo qui è cambiato altro
    const local = id => { const L = layerOf(id); return !!(L && L.a === 'locale'); }, wanted = {};
    for (const [id, L] of list) wanted[id] = L;
    for (const id of Object.keys(RT)) if (!local(id) && (!wanted[id] || RT[id].a !== wanted[id].a)) drop(id);
    for (const [id, L] of list) if (imgs[id] && !local(id)) { try { RT[id] = { tex: engine.texture(imgs[id]), a: L.a }; } catch (e) { /* resta il disegno provvisorio */ } }
    const layers = {}, extra = S.extra.filter(L => L.a === 'locale');
    for (const id in scene.layers) { if (local(id)) layers[id] = S.layers[id]; else if (want.layers[id]) layers[id] = want.layers[id]; }
    for (const L of want.extra) if (extra.length < 4 && !extra.some(x => x.id === L.id)) extra.push(L);
    S.layers = layers; S.extra = extra;
    if (Math.abs(want.actorX - S.actorX) > 0.01) { S.actorX = want.actorX; cast.place(S.actorX); }
    AIR.set(want.atmo);
    if (selL !== 'new' && !(selL in scene.layers) && !layerOf(selL)) selL = 'main';
    applyScene(); syncScene();
  }

  /* ================= progetto salvato ================= */
  PR.open('personaggio', { apply: remoteChar, ids: d => (d && typeof d.sheet === 'string' && d.sheet !== 'locale' ? [d.sheet] : []) });
  PR.open('scena', { apply: remoteScene, ids: d => {
    const out = [];
    if (!d || typeof d !== 'object') return out;
    for (const id in (d.layers || {})) if (d.layers[id] && typeof d.layers[id].a === 'string') out.push(d.layers[id].a);
    for (const e of (Array.isArray(d.extra) ? d.extra : [])) if (e && typeof e.a === 'string') out.push(e.a);
    return out;
  } });
  PR.on(() => { if (!$('lab').hidden) status($('labStatus'), C.note, C.alone); if (!$('scenePanel').hidden) status($('scStatus'), note2, alone2); });

  return { openLab, closeLab, openScene, touched: saveScene, labOpen: () => !$('lab').hidden, strip, custom: () => !!C.def.sheet || Object.keys(S.layers).some(id => RT[id]) || S.extra.some(L => RT[L.id]), state: { C, S, RT, V } };
}
global.Officine = { setup };
})(window);
