/* Officina della regia.
   Una scena è una fila di inquadrature. Ognuna dice quanto è stretta, che cosa fa la camera, come ci si arriva dall'inquadratura di prima,
   che cosa fa e che cosa dice il personaggio, quanto dura e a che velocità scorre il tempo.
   La regia fa parte del progetto: viene salvata, e nella scena il pulsante «Riproduci» la mostra dall'inizio alla fine. */
(function (global) {
'use strict';
const $ = id => document.getElementById(id);
const AE = global.AnimeEngine, PR = global.Progetto, clamp = AE.clamp;
const MAX_SHOTS = 24;
const SIZES = [['totale', 'Campo lungo'], ['intera', 'Figura intera'], ['americano', 'Piano americano'], ['busto', 'Mezzo busto'], ['primo', 'Primo piano']];
/* Le grandezze, dalla più larga alla più stretta. v: metri che si vedono in altezza nella parte utile dello schermo;
   y: l'altezza tenuta al centro, oppure neck: quanto sopra o sotto il collo (così l'inquadratura segue la testa se il personaggio si abbassa);
   w: metri che devono restare visibili in larghezza, per gli schermi stretti.
   Campo lungo: tutta la strada. Figura intera: dalla testa ai piedi. Piano americano: da sopra il ginocchio.
   Mezzo busto: dal petto in su. Primo piano: il viso e le spalle, con gli occhi poco sopra la metà. */
const SHOT = {
  totale: { v: 6.75 },
  intera: { v: 2.3, y: 0.93 },
  americano: { v: 1.316, neck: -0.175, w: 0.66 },
  busto: { v: 0.736, neck: 0.07, w: 0.54 },
  primo: { v: 0.488, neck: 0.145, w: 0.44 }
};
const ZOOM_MAX = 13;                                                         // oltre, anche il viso disegnato in grande comincia a sgranare
const CAMS = [['ferma', 'Ferma'], ['segue', 'Lo segue'], ['avanti', 'Si avvicina'], ['indietro', 'Si allontana'], ['destra', 'Scorre a destra'], ['sinistra', 'Scorre a sinistra']];
const TRANS = [['stacco', 'Stacco'], ['dissolvenza', 'Dissolvenza'], ['nero', 'Dal nero']];
const ACTS = [['niente', 'Sta fermo'], ['cammina', 'Cammina'], ['gira', 'Si gira'], ['pugno', 'Pugno'], ['abbassa', 'Si abbassa o si alza'], ['lancia', 'Lancia']];
const SPEEDS = [[1, 'Normale'], [0.5, 'Rallentato'], [0.25, 'Molto rallentato']];
const FULL = { fx: 0.5, fw: 1, y0: 0.04, y1: 0.96 };                         // riproducendo, la scena prende tutto lo schermo
const has = (list, v) => list.some(e => e[0] === v);
const num = (v, d, a, b) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
const secs = v => (Math.round(v * 10) / 10).toString().replace('.', ',') + ' s';
const newId = () => 'q' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
const fresh = o => Object.assign({ id: newId(), size: 'intera', cam: 'segue', hand: false, tilt: 0, trans: 'stacco', act: 'niente', dist: 3, move: '', line: '', expr: 'neutra', bolt: false, speed: 1, dur: 0, hold: 0.6 }, o || {});

/* Un esempio da cui partire: apertura dal nero, camminata, battuta in primo piano, pugno al rallentatore, chiusura. */
const EXAMPLE = [
  { size: 'totale', cam: 'destra', trans: 'nero', dur: 3 },
  { size: 'intera', cam: 'segue', act: 'cammina', dist: 4 },
  { size: 'primo', cam: 'avanti', line: '*' },
  { size: 'americano', cam: 'ferma', act: 'pugno', speed: 0.5, tilt: 7, hand: true, hold: 0.4 },
  { size: 'totale', cam: 'indietro', trans: 'dissolvenza', dur: 3.5 }
];

/* Ripulisce quello che arriva dall'archivio: al massimo ventiquattro inquadrature, solo valori che esistono. */
function clean(raw, exprs) {
  const out = { shots: [], dir: 1 };
  if (!raw || typeof raw !== 'object') return out;
  out.dir = raw.dir === -1 ? -1 : 1;
  const name = v => (typeof v === 'string' && /^[\w*-]{1,40}$/.test(v) ? v : '');
  for (const s of (Array.isArray(raw.shots) ? raw.shots : [])) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !/^[\w-]{1,40}$/.test(s.id) || out.shots.length >= MAX_SHOTS || out.shots.some(x => x.id === s.id)) continue;
    out.shots.push({
      id: s.id, size: has(SIZES, s.size) ? s.size : 'intera', cam: has(CAMS, s.cam) ? s.cam : 'segue', hand: s.hand === true, tilt: Math.round(num(s.tilt, 0, -12, 12)),
      trans: has(TRANS, s.trans) ? s.trans : 'stacco', act: has(ACTS, s.act) || s.act === 'mossa' ? s.act : 'niente', dist: Math.round(num(s.dist, 3, -10, 10) * 2) / 2,
      move: name(s.move), line: name(s.line), expr: exprs.indexOf(s.expr) >= 0 ? s.expr : 'neutra', bolt: s.bolt === true,
      speed: s.speed === 0.5 || s.speed === 0.25 ? s.speed : 1, dur: Math.round(num(s.dur, 0, 0, 10) * 2) / 2, hold: Math.round(num(s.hold, 0.6, 0, 3) * 10) / 10
    });
  }
  return out;
}

function setup(ctx) {
  const engine = ctx.engine, scene = ctx.scene, cast = ctx.cast, actor = cast.actor, talk = ctx.talk;
  const EXPRS = cast.face.list.map(e => e[0]);
  // R: la scena e quello che si sta guardando nell'officina; P: la riproduzione in corso; X: nero e dissolvenza; F: il punto che la camera tiene al centro
  const R = { shots: [], dir: 1, sel: -1, open: false, note: '', frame: FULL };
  let P = null;
  const X = { black: 0, to: 0, ghost: 0 };
  const F = { nx: 0, y: 1.4, lead: 0 };
  const PV = { first: true, t: 0, rt: 0, base: null };               // la camera mentre si guarda un'inquadratura ferma, nell'officina
  const panel = $('filmPanel'), ghost = $('ghost'), fade = $('fade');
  const say = t => { R.note = t; $('rgStatus').textContent = t + (t ? ' ' : '') + PR.label(); };
  const commit = () => { ctx.onShots(R.shots.length); PR.save('regia', { shots: R.shots, dir: R.dir }); };
  const lineOf = s => (s.line === '*' ? talk.sample : s.line ? talk.state.L.list.find(l => l.id === s.line) || null : null);
  const moveOf = s => (s.act === 'mossa' ? ctx.moves().find(m => m.id === s.move) || null : null);

  /* ---------- dove si trova il personaggio all'inizio di ogni inquadratura ---------- */
  // lo si ricava dalle camminate e dalle giravolte delle inquadrature di prima, senza doverle riprodurre
  function stateAt(i) {
    const lim = actor.limits();
    let x = clamp(ctx.home(), lim[0], lim[1]), dir = R.dir, low = false;
    for (let k = 0; k < i && k < R.shots.length; k++) {
      const s = R.shots[k];
      if (s.act === 'cammina' && s.dist) { x = clamp(x + s.dist, lim[0], lim[1]); dir = s.dist > 0 ? 1 : -1; low = false; }      // per camminare si rialza
      else if (s.act === 'gira') dir = -dir;
      else if (s.act === 'abbassa') low = !low;
      else if (s.act === 'pugno' || s.act === 'lancia' || (s.act === 'mossa' && moveOf(s))) low = false;                    // come per ogni altra azione
    }
    return { x, dir, low };
  }
  function place(i) {
    const st = stateAt(i), s0 = stateAt(0);
    F.nx = 0;
    cast.place(st.x);
    actor.dir = actor.face = st.dir;
    if (st.low) actor.duck();
    // le scatole stanno, fin dall'inizio della scena, dove serviranno al primo pugno: così nei campi lunghi non cambiano posto
    const hit = R.shots.findIndex(q => q.act === 'pugno'), h = hit < 0 ? s0 : stateAt(hit);
    cast.home(h.x, h.dir);
    PV.first = true;
  }

  /* ---------- la camera ----------
     Risponde a ogni fotogramma: dove sta, quanto stringe, quanto è inclinata. dt è il tempo della scena, raw quello vero. */
  function camera(dt, raw) {
    const s = P ? R.shots[P.i] : R.shots[R.sel];
    if (!s) return null;
    const C = P ? P.cam : PV, fr = P ? FULL : R.frame, type = P ? s.cam : 'segue';        // nell'officina si guarda l'inizio dell'inquadratura, a camera ferma sul personaggio
    const S = scene.setup, z = 3.9, unit = S.focal * engine.fitZoom / (cast.node.z - z), W = engine.view.W, VH = AE.VH, J = actor.live;
    const first = C.first;
    C.first = false; C.t += dt; C.rt += raw || 0;
    const T = SHOT[s.size];
    let zoom = clamp(Math.min((fr.y1 - fr.y0) * VH / T.v, T.w ? fr.fw * W / T.w : 1e9) / unit, 1, ZOOM_MAX);
    const push = Math.min(1.45, 1 + 0.06 * C.t);
    // avvicinandosi parte dalla grandezza scelta; allontanandosi pure, tranne nel campo lungo, che più largo non può diventare: lì parte un po' più stretta e ci arriva
    if (type === 'avanti') zoom = Math.min(ZOOM_MAX * 1.08, zoom * push); else if (type === 'indietro') zoom = Math.max(1, Math.max(zoom, 1.25) / push);
    let roll = s.tilt * Math.PI / 180;
    if (s.hand && P) roll += 0.004 * Math.sin(C.rt * 1.7 + 0.4);
    // inclinando, l'immagine finale viene ingrandita quel tanto che serve a non mostrare gli angoli vuoti: la camera compensa stringendo meno.
    // seen: unità di schermo per metro come le vede chi guarda, a conti fatti
    const fit = engine.rollFit(roll);
    zoom = Math.max(1, zoom * fit);
    const sc = unit * zoom, seen = sc / fit, visH = VH / seen, visW = W / seen, bandH = (fr.y1 - fr.y0) * visH;
    // il punto tenuto al centro segue la testa con calma, e lascia più spazio davanti al viso che dietro
    const k = first ? 1 : 1 - Math.exp(-(raw || dt) * 4), kl = first ? 1 : 1 - Math.exp(-(raw || dt) * 2.5);
    const neckY = J ? J.neck[1] : 1.39;
    let want = T.neck !== undefined ? neckY + T.neck : T.y || 0.98;
    // su uno schermo stretto non si può stringere quanto si vorrebbe (la testa deve starci in larghezza) e in altezza si vede di più:
    // quel di più va sotto, verso il corpo, non sopra la testa
    if (T.neck !== undefined && bandH > T.v) want = Math.max(want - (bandH - T.v) / 2, bandH / 2 - 0.15);
    F.nx += ((J ? J.neck[0] - actor.liveX : 0) - F.nx) * k;
    F.y += (want - F.y) * k;
    // davanti al viso resta più spazio che dietro; se sta per colpire o lanciare, ancora di più: è lì che succede tutto
    const ahead = clamp(0.085 * visH, 0.09, 0.6) + (s.act === 'pugno' || s.act === 'lancia' ? 0.16 * visW * fr.fw : 0);
    F.lead += (ahead * actor.face - F.lead) * kl;
    const mid = 0.5 * VH, cy = (fr.y0 + fr.y1) * mid;
    let x = actor.x + F.nx + F.lead - (fr.fx - 0.5) * W / seen;
    let horizon = mid + (cy - mid) * fit - (S.eye - F.y) * sc;
    if (s.size === 'totale') {
      // il campo lungo tiene l'orizzonte della scena; se lo spazio libero è basso (pannello sotto, sul telefono) scorre quel tanto che serve a far vedere il personaggio
      const nat = ctx.baseHorizon + (S.eye - 0.95) * unit, half = 0.95 * seen + 12, lo = fr.y0 * VH + half, hi = fr.y1 * VH - half;
      horizon = mid + ((lo < hi ? clamp(nat, lo, hi) : cy) - mid) * fit - (S.eye - 0.95) * sc;
    }
    if (type === 'ferma' || type === 'destra' || type === 'sinistra') {
      if (first || !C.base) C.base = { x, horizon };                 // l'inquadratura si decide all'inizio e poi non insegue più nessuno
      x = C.base.x + (type === 'destra' ? 1 : type === 'sinistra' ? -1 : 0) * 0.11 * visW * C.t;
      horizon = C.base.horizon;
    }
    if (s.hand && P) { x += visW * 0.004 * (Math.sin(C.rt * 1.9) + 0.6 * Math.sin(C.rt * 4.3 + 1.3)); horizon += VH * 0.004 * (Math.sin(C.rt * 2.3 + 0.7) + 0.6 * Math.sin(C.rt * 5.1)); }
    return { x, z, zoom, horizon, roll };
  }

  /* ---------- riproduzione ---------- */
  function begin(i) {
    const s = R.shots[i];
    P.i = i; P.phase = 'run'; P.rt = 0; P.idle = -1; P.bolt = s.bolt ? 0.3 : -1;
    P.cam = { first: true, t: 0, rt: 0, base: null };
    engine.timeScale = s.speed;
    if (s.trans === 'nero') { X.black = 1; X.to = 0; fade.style.opacity = '1'; }
    // viso e voce: la battuta porta la sua espressione; senza battuta vale quella scelta per l'inquadratura
    const line = P.line = lineOf(s);
    P.expr = null;
    if (line) { actor.setExpr(line.expr, true); talk.speak(line, 'regia'); }      // dietro lo stacco il viso cambia di colpo, senza battito di ciglia
    else if (actor.say) P.expr = s.expr;             // la battuta di prima continua sopra lo stacco: l'espressione nuova arriva quando ha finito
    else { talk.quiet(); actor.setExpr(s.expr, true); }
    // corpo
    if (s.act === 'cammina' && s.dist) actor.walkTo(actor.x + s.dist);
    else if (s.act === 'gira') actor.turnTo(-actor.dir);
    else if (s.act === 'pugno') {
      // un pugno ha bisogno di qualcosa da colpire: se davanti non c'è niente, le scatole si trovano lì (lo stacco lo nasconde)
      if (!cast.props.items.some(it => it.kind !== 'can' && Math.abs(it.x - (actor.x + actor.dir * 1.05)) < 0.5 && it.y < 1.5)) cast.home(actor.x, actor.dir);
      actor.act('punch');
    } else if (s.act === 'abbassa') actor.act('crouch');
    else if (s.act === 'lancia') actor.act('throw');
    else if (s.act === 'mossa' && moveOf(s)) actor.act('m:' + s.move);
  }
  // l'inquadratura è finita: come si passa alla prossima
  function leave() {
    const last = P.single || P.i >= R.shots.length - 1, nx = last ? null : R.shots[P.i + 1];
    if (last) { P.phase = 'end'; X.to = 1; }
    else if (nx.trans === 'dissolvenza') { P.phase = 'snap'; P.wait = 0; }      // prima si fotografa l'ultimo fotogramma, poi si cambia
    else if (nx.trans === 'nero') { P.phase = 'out'; X.to = 1; }
    else begin(P.i + 1);
  }
  /* A ogni fotogramma. Nero e dissolvenza vanno con il tempo vero, anche al rallentatore. */
  function update(dt, time, raw) {
    const real = raw || dt;
    if (X.black !== X.to) { const d = real / 0.35; X.black = X.to > X.black ? Math.min(X.to, X.black + d) : Math.max(X.to, X.black - d); fade.style.opacity = String(X.black); }
    if (X.ghost > 0) { X.ghost = Math.max(0, X.ghost - real / 0.5); ghost.style.opacity = String(X.ghost); if (!X.ghost) { ghost.hidden = true; ghost.width = ghost.height = 1; } }      // finita la dissolvenza la copia non serve più
    if (!P) return;
    const s = R.shots[P.i];
    if (!s) { stop(); return; }
    if (P.phase === 'cut') { begin(P.i + 1); return; }
    if (P.phase === 'snap') { if (++P.wait > 3) P.phase = 'cut'; return; }      // se la fotografia non arriva si stacca e basta
    if (P.phase === 'out') { if (X.black >= 1) begin(P.i + 1); return; }
    if (P.phase === 'end') { if (X.black >= 1) stop(); return; }
    P.rt += real;
    if (P.expr && !talk.talking()) { actor.setExpr(P.expr); P.expr = null; }
    if (P.bolt >= 0 && P.rt >= P.bolt) { P.bolt = -1; ctx.strike(); }             // il lampo scelto per questa inquadratura
    const busy = !!(actor.go || actor.w > 0 || actor.clip || actor.queue.length || actor.face !== actor.dir || actor.say);
    if (busy) P.idle = -1; else if (P.idle < 0) P.idle = P.rt;
    const quiet = s.act === 'niente' && !P.line;                       // un'inquadratura dove non succede niente dura comunque un po'
    const over = s.dur > 0 ? P.rt >= s.dur : (P.idle >= 0 && P.rt >= P.idle + s.hold && P.rt >= (quiet ? 2.5 : 1.2)) || P.rt > 40;
    if (over) leave();
  }
  /* Subito dopo che il fotogramma è stato disegnato: per la dissolvenza se ne tiene una copia, che poi svanisce sopra l'inquadratura nuova. */
  function afterFrame() {
    if (!P || P.phase !== 'snap') return;
    const c = $('stage'), k = Math.min(1, Math.sqrt(2.2e6 / Math.max(1, c.width * c.height))), w = Math.max(1, Math.round(c.width * k)), h = Math.max(1, Math.round(c.height * k));
    try {
      if (ghost.width !== w || ghost.height !== h) { ghost.width = w; ghost.height = h; }
      ghost.getContext('2d').drawImage(c, 0, 0, w, h);
      X.ghost = 1; ghost.style.opacity = '1'; ghost.hidden = false;
    } catch (e) { X.ghost = 0; ghost.hidden = true; }                  // senza copia resta uno stacco
    P.phase = 'cut';
  }
  function play(i, from, single) {
    if (!R.shots.length || ctx.blocked()) return;
    if (P) stop();
    i = clamp(i | 0, 0, R.shots.length - 1);
    talk.quiet();
    P = { i, from, single: !!single, phase: 'run', rt: 0, idle: -1, line: null, cam: PV };
    place(i);
    document.body.classList.add('play-on');
    $('filmStop').hidden = false;
    if (from === 'shop') panel.hidden = true;
    ctx.onPlay(true, from);
    begin(i);
    $('filmStop').focus({ preventScroll: true });
  }
  function stop() {
    if (!P) return;
    const from = P.from;
    P = null;
    engine.timeScale = 1;
    talk.quiet(); actor.rest(); actor.setExpr('neutra');
    X.to = 0; X.ghost = 0; ghost.hidden = true; ghost.width = ghost.height = 1;
    document.body.classList.remove('play-on');
    $('filmStop').hidden = true;
    if (from === 'shop' && R.open) { panel.hidden = false; show(); $('rgPlay').focus({ preventScroll: true }); }
    else { cast.place(stateAt(0).x); ctx.onPlay(false, from); if (!$('btnFilm').hidden) $('btnFilm').focus({ preventScroll: true }); }
  }
  $('filmStop').addEventListener('click', stop);

  /* ---------- il pannello ---------- */
  function chips(box, list, value, key, off) {
    box.textContent = '';
    for (const [id, text] of list) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = text; b.dataset[key] = String(id);
      b.setAttribute('aria-pressed', String(id === value));
      if (off && off(id)) b.disabled = true;
      box.append(b);
    }
  }
  const way = d => (d === 0 ? 'resta lì' : (Math.abs(d) + ' m a ' + (d > 0 ? 'destra' : 'sinistra')).replace('.', ','));
  function ui() {
    if (!R.open) return;
    const s = R.shots[R.sel] || null, n = R.shots.length;
    const list = R.shots.map((q, i) => [i, String(i + 1)]);
    if (n < MAX_SHOTS) list.push(['new', '+ Nuova']);
    chips($('rgList'), list, s ? R.sel : -2, 'shot');
    R.shots.forEach((q, i) => $('rgList').children[i].setAttribute('aria-label', 'Inquadratura ' + (i + 1) + ': ' + SIZES.find(e => e[0] === q.size)[1]));
    $('rgIntro').textContent = n ? 'Scegli un\'inquadratura per cambiarla: quello che vedi è il suo inizio. Riproducendo, la scena prende tutto lo schermo.'
      : 'Una scena è una fila di inquadrature. Per ognuna scegli quanto è stretta, che cosa fa la camera e che cosa succede; poi la riproduci dall\'inizio alla fine.';
    $('rgPlay').disabled = $('rgTry').disabled = !n;
    $('rgEmpty').hidden = n > 0;
    for (const id of ['rgShot', 'rgDo', 'rgTime']) $(id).hidden = !s;
    $('rgWhole').hidden = !n;
    chips($('rgStart'), [[1, 'A destra'], [-1, 'A sinistra']], R.dir, 'dir');
    if (!s) return;
    $('rgTitle').textContent = 'Inquadratura ' + (R.sel + 1);
    chips($('rgSize'), SIZES, s.size, 'size');
    chips($('rgCam'), CAMS, s.cam, 'cam');
    $('rgHand').checked = s.hand;
    $('rgTilt').value = s.tilt; $('rgTiltOut').textContent = s.tilt ? Math.abs(s.tilt) + '° ' + (s.tilt > 0 ? '↻' : '↺') : 'dritta';
    chips($('rgTrans'), TRANS, s.trans, 'trans');
    const moves = ctx.moves().map(m => ['m:' + m.id, m.name]);
    chips($('rgAct'), ACTS.concat(moves), s.act === 'mossa' ? (moveOf(s) ? 'm:' + s.move : 'niente') : s.act, 'act');      // un movimento che non c'è più: sta fermo
    $('rgDistRow').hidden = s.act !== 'cammina';
    $('rgDist').value = s.dist; $('rgDistOut').textContent = way(s.dist);
    const lines = talk.state.L.list;
    chips($('rgLine'), [['', 'Nessuna'], ['*', 'Di prova']].concat(lines.map((l, i) => [l.id, String(i + 1)])), lineOf(s) ? s.line : '', 'line');
    const line = lineOf(s);
    $('rgLineText').hidden = !line; $('rgLineText').textContent = line ? (line.text ? '«' + line.text + '»' : 'Senza parole: cambia solo l\'espressione.') : '';
    $('rgExprBox').hidden = !!line;
    chips($('rgExpr'), cast.face.list, s.expr, 'expr', id => !cast.face.has(id));
    $('rgBolt').checked = s.bolt;
    $('rgDur').value = s.dur; $('rgDurOut').textContent = s.dur ? secs(s.dur) : 'automatica';
    $('rgHoldRow').hidden = s.dur > 0;
    $('rgHold').value = s.hold; $('rgHoldOut').textContent = secs(s.hold);
    chips($('rgSpeed'), SPEEDS, s.speed, 'speed');
    $('rgEarlier').disabled = R.sel <= 0; $('rgLater').disabled = R.sel >= n - 1; $('rgCopy').disabled = n >= MAX_SHOTS;
  }
  /* Quello che si vede mentre si lavora: il personaggio dove sarà all'inizio dell'inquadratura scelta, con la sua faccia. */
  function show() {
    if (R.open && !P) {
      R.sel = R.shots.length ? clamp(R.sel, 0, R.shots.length - 1) : -1;
      place(Math.max(0, R.sel));
      const s = R.shots[R.sel], line = s ? lineOf(s) : null;
      actor.setExpr(line ? line.expr : s ? s.expr : 'neutra');
    }
    ui();
  }
  function edit(change, moved) {
    const s = R.shots[R.sel];
    if (!s || P) return;
    change(s);
    commit();
    if (moved) show(); else { const line = lineOf(s); actor.setExpr(line ? line.expr : s.expr); ui(); }
  }
  function add(o) {
    if (R.shots.length >= MAX_SHOTS) return;
    R.shots.splice(R.sel + 1, 0, fresh(o));
    R.sel = Math.min(R.sel + 1, R.shots.length - 1);
    commit(); show();
  }
  const pick = (id, key, fn) => $(id).addEventListener('click', e => { const b = e.target.closest('[data-' + key + ']'); if (b && !b.disabled) fn(b.dataset[key]); });
  pick('rgList', 'shot', v => {
    calmDelete(); say('');
    if (v === 'new') { const s = R.shots[R.sel]; add(s ? { size: s.size, cam: s.cam } : null); return; }
    R.sel = clamp(Number(v), 0, R.shots.length - 1);
    show();
  });
  pick('rgSize', 'size', v => { if (has(SIZES, v)) edit(s => { s.size = v; }); });
  pick('rgCam', 'cam', v => { if (has(CAMS, v)) edit(s => { s.cam = v; }); });
  pick('rgTrans', 'trans', v => { if (has(TRANS, v)) edit(s => { s.trans = v; }); });
  pick('rgAct', 'act', v => {
    if (v.slice(0, 2) === 'm:') edit(s => { s.act = 'mossa'; s.move = v.slice(2); });
    else if (has(ACTS, v)) edit(s => { s.act = v; s.move = ''; });
  });
  pick('rgLine', 'line', v => edit(s => { s.line = v; }));
  pick('rgExpr', 'expr', v => { if (EXPRS.indexOf(v) >= 0) edit(s => { s.expr = v; }); });
  pick('rgSpeed', 'speed', v => edit(s => { s.speed = Number(v) === 0.5 ? 0.5 : Number(v) === 0.25 ? 0.25 : 1; }));
  pick('rgStart', 'dir', v => { if (P) return; R.dir = Number(v) < 0 ? -1 : 1; commit(); show(); });
  $('rgHand').addEventListener('change', e => edit(s => { s.hand = e.target.checked; }));
  $('rgBolt').addEventListener('change', e => edit(s => { s.bolt = e.target.checked; }));
  $('rgTilt').addEventListener('input', e => edit(s => { s.tilt = Math.round(clamp(Number(e.target.value), -12, 12)); }));
  $('rgDist').addEventListener('input', e => edit(s => { s.dist = Math.round(clamp(Number(e.target.value), -10, 10) * 2) / 2; }));
  $('rgDur').addEventListener('input', e => edit(s => { s.dur = Math.round(clamp(Number(e.target.value), 0, 10) * 2) / 2; }));
  $('rgHold').addEventListener('input', e => edit(s => { s.hold = Math.round(clamp(Number(e.target.value), 0, 3) * 10) / 10; }));
  $('rgPlay').addEventListener('click', () => play(0, 'shop', false));
  $('rgTry').addEventListener('click', () => play(R.sel, 'shop', true));
  $('rgExample').addEventListener('click', () => {
    if (R.shots.length) return;
    R.shots = EXAMPLE.map(o => fresh(o)); R.sel = 0;
    commit(); say('Esempio aggiunto: premi «Riproduci tutto», poi cambia le inquadrature come vuoi.'); show();
  });
  const swap = d => { const i = R.sel, j = i + d; if (P || j < 0 || j >= R.shots.length) return; const t = R.shots[i]; R.shots[i] = R.shots[j]; R.shots[j] = t; R.sel = j; commit(); show(); };
  $('rgEarlier').addEventListener('click', () => swap(-1));
  $('rgLater').addEventListener('click', () => swap(1));
  $('rgCopy').addEventListener('click', () => { const s = R.shots[R.sel]; if (s && !P) add(Object.assign({}, s, { id: newId() })); });
  // elimina: il primo tocco chiede conferma, il secondo esegue
  const delBtn = $('rgDelete'), delText = delBtn.textContent;
  let armed = 0;
  const calmDelete = () => { clearTimeout(armed); armed = 0; delBtn.textContent = delText; };
  delBtn.addEventListener('click', () => {
    if (R.sel < 0 || P) return;
    if (!armed) { delBtn.textContent = 'Confermi?'; armed = setTimeout(calmDelete, 5000); return; }
    calmDelete();
    R.shots.splice(R.sel, 1);
    R.sel = Math.min(R.sel, R.shots.length - 1);
    commit(); say('Inquadratura eliminata.'); show();
  });

  /* ---------- apertura e chiusura ---------- */
  // dove tenere la scena mentre si lavora: nello spazio lasciato libero dal pannello
  function measure() {
    if (panel.hidden) return;
    const r = panel.getBoundingClientRect(), w = global.innerWidth, h = global.innerHeight;
    R.frame = r.width > w * 0.9 ? { fx: 0.5, fw: 1, y0: 0.12, y1: clamp(r.top / h - 0.02, 0.3, 0.96) } : { fx: clamp(r.left / w / 2, 0.22, 0.5), fw: clamp(r.left / w, 0.3, 1), y0: 0.1, y1: 0.9 };
  }
  function open() {
    if (R.open || ctx.blocked()) return;
    R.open = true;
    panel.hidden = false;
    ctx.onOpen(true);                                 // chiude le altre officine: la classe qui sotto va messa dopo, perché chiudendosi la tolgono
    document.body.classList.add('pose-open');
    if (R.sel < 0 && R.shots.length) R.sel = 0;
    measure();
    show(); say(R.note);
    $('rgClose').focus({ preventScroll: true });
  }
  function close() {
    if (!R.open) return;
    if (P) stop();
    R.open = false;
    panel.hidden = true;
    document.body.classList.remove('pose-open');
    calmDelete();
    actor.setExpr('neutra');
    cast.place(stateAt(0).x);                         // il personaggio torna al punto di partenza della scena
    ctx.onOpen(false);
  }
  $('rgClose').addEventListener('click', close);
  global.addEventListener('resize', measure);
  if (global.ResizeObserver) new global.ResizeObserver(measure).observe(panel);

  /* Quello che l'archivio contiene (all'apertura della pagina, o quando cambia da un altro dispositivo). */
  function remote(raw) {
    const c = clean(raw, EXPRS);
    if (PR.canon(c) === PR.canon({ shots: R.shots, dir: R.dir })) return;
    if (P) stop();
    const id = R.shots[R.sel] && R.shots[R.sel].id;
    R.shots = c.shots; R.dir = c.dir;
    R.sel = c.shots.findIndex(s => s.id === id);
    if (R.sel < 0) R.sel = c.shots.length ? 0 : -1;
    ctx.onShots(R.shots.length);
    if (R.open) show();
  }
  PR.open('regia', { apply: remote, ids: () => [] });
  PR.on(() => { if (R.open) say(R.note); });

  return { open, close, play, stop, update, afterFrame, camera, refresh: () => { if (R.open && !P) show(); }, isOpen: () => R.open, playing: () => !!P, count: () => R.shots.length, state: { R, X, F, get P() { return P; } } };
}
global.Regia = { setup, clean };
})(window);
