/* Comandi della scena: azioni del personaggio, camera, cursori, livelli, suono e fondale personale. */
(function () {
'use strict';
const $ = id => document.getElementById(id);
const AE = window.AnimeEngine, clamp = AE.clamp;
const canvas = $('stage');
let engine, scene;
try {
  engine = new AE.Engine(canvas);
  scene = window.SceneRain.build(engine);
  engine.setScene(scene);
} catch (e) {
  $('err').hidden = false; $('hint').hidden = true; $('note').hidden = true; $('btnPanel').hidden = true; $('actions').hidden = true;
  if (window.console) console.error(e);
  return;
}
const env = engine.env, cam = engine.cam, cast = scene.cast, actor = cast.actor;
// fin dove può camminare: la camera si ferma dove finisce il fondale, e il personaggio, che è più vicino a chi guarda,
// uscirebbe dallo schermo prima di arrivare al bordo della scena. Si ferma poco prima del bordo di quello che si vede.
actor.limits = () => {
  const S = scene.setup, f = S.focal * engine.fitZoom, W = engine.view.W;
  const seen = W * (cast.node.z - 4) / f;                    // quanta strada si vede alla profondità del personaggio, con la camera che lo segue
  const m = W * 0.5 * (S.zFacade - cast.node.z) / f + 0.15 + clamp(seen * 0.22, 0.45, 1);      // su uno schermo stretto il margine è più piccolo
  const lo = S.xMin + m, hi = S.xMax - m;
  return lo < hi ? [lo, hi] : [(S.xMin + S.xMax) / 2, (S.xMin + S.xMax) / 2];
};
// dal punto sulla scena (metri, sul piano del personaggio) al punto sullo schermo, e ritorno
const lens = () => { const r = canvas.getBoundingClientRect(); return { r, u: r.height / AE.VH, s: scene.setup.focal * cam.zoom * engine.fitZoom / (cast.node.z - cam.z) }; };
const toScreen = p => { const v = lens(); return [v.r.left + (engine.view.W * 0.5 + (p[0] - cam.x) * v.s) * v.u, v.r.top + (scene.setup.horizon - (p[1] - cam.y) * v.s) * v.u]; };
const toWorld = (cx, cy) => { const v = lens(); return [cam.x + ((cx - v.r.left) / v.u - engine.view.W * 0.5) / v.s, cam.y + (scene.setup.horizon - (cy - v.r.top) / v.u) / v.s]; };
let ac = null, master = null, noiseBuf = null;      // suono
const PR = window.Progetto;
let off = null;                                     // le officine (arrivano più sotto)
// chi usa la pagina ha cambiato l'atmosfera: fa parte della scena salvata. Nei primi istanti, finché il progetto salvato
// non è tornato, la modifica non viene salvata: tra un attimo arriva l'atmosfera del progetto e prende il suo posto
const touched = () => { if (off && !PR.waiting()) off.touched(); };
const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
engine.noFlash = reduce;                            // niente fotogrammi in negativo per chi ha chiesto meno movimento

/* ---------- camera ---------- */
const HOME = -1.4, PERIOD = 130, W = 2 * Math.PI;
// inquadratura sul personaggio: più stretta in verticale, più larga in orizzontale
let labShift = 0;          // officina aperta su schermo largo: il personaggio va inquadrato al centro della striscia libera a destra (frazione della larghezza)
const actorView = () => {
  const big = engine.view.W > 1100, z = big ? 3.9 : 4.1, face = actor.face;      // la camera lascia più spazio dalla parte verso cui il personaggio guarda
  if (labShift) return { x: actor.x + 0.55 * face - (labShift - 0.5) * engine.view.W * (cast.node.z - z) / (scene.setup.focal * cam.zoom * engine.fitZoom), z };
  return { x: actor.x + face * (big ? 1.9 : 0.8), z };
};
let mosse = null;                                   // l'officina dei movimenti (arriva più sotto)
let talk = null;                                    // l'officina delle battute (arriva più sotto)
let regia = null;                                   // l'officina della regia (arriva più sotto)
// mentre si mette in posa il personaggio la camera lo inquadra grande, al centro dello spazio lasciato libero dal pannello
const BASE_HORIZON = scene.setup.horizon;
const poseView = () => {
  const fr = mosse.frame(), z = 3.9, dist = cast.node.z - z, unit = scene.setup.focal * engine.fitZoom / dist;
  // s: unità di schermo per metro. In altezza devono starci 2,35 m (il personaggio con un po' d'aria), in larghezza 2,3 m (braccia e gambe distese)
  const zoom = clamp(Math.min((fr.y1 - fr.y0) * AE.VH / 2.35, fr.fw * engine.view.W / 2.3) / unit, 1, 2.1), s = unit * zoom;
  return { z, zoom, x: actor.x + 0.12 - (fr.fx - 0.5) * engine.view.W / s, horizon: (fr.y0 + fr.y1) * 0.5 * AE.VH - (scene.setup.eye - 1.02) * s };
};
// primo piano sul viso: nell'officina delle battute, oppure nella scena mentre il personaggio dice una battuta (fino a nearUntil)
const focus = { x: 0, y: 1.52 };
// la parte di schermo in cui inquadrare il viso: quella lasciata libera dal pannello delle battute o dall'officina del personaggio, altrimenti tutta
const freeFrame = () => (talk && talk.isOpen() ? talk.frame() : labShift ? { fx: labShift, fw: 2 * (1 - labShift), y0: 0.1, y1: 0.86 } : { fx: 0.5, fw: 1, y0: 0.1, y1: 0.86 });
function faceView(dt, snap) {
  const J = actor.live, fr = freeFrame(), k = snap ? 1 : 1 - Math.exp(-dt * 4);
  // il punto tenuto al centro segue la testa con calma: così il respiro e i cenni del capo si vedono, invece di essere annullati dalla camera
  focus.x += ((J ? J.neck[0] - actor.x : 0) - focus.x) * k; focus.y += ((J ? J.neck[1] + 0.05 : 1.44) - focus.y) * k;
  const z = 3.9, unit = scene.setup.focal * engine.fitZoom / (cast.node.z - z);
  // in altezza si vedono circa novanta centimetri (testa, collo e spalle); in larghezza almeno la testa con un po' d'aria attorno
  const zoom = clamp(Math.min((fr.y1 - fr.y0) * AE.VH / 0.88, fr.fw * engine.view.W / 0.72) / unit, 1, 6), s = unit * zoom;
  // davanti al viso resta più spazio che dietro; se lo spazio è più alto del necessario la testa sta nella parte alta, non a metà
  const wide = fr.fw * engine.view.W / s, tall = (fr.y1 - fr.y0) * AE.VH / s, room = Math.min(0.1, 0.07 * wide) * actor.face, drop = Math.min(0.3, Math.max(0, tall - 0.88) * 0.2);
  return { z, zoom, x: actor.x + focus.x + room - (fr.fx - 0.5) * engine.view.W / s, horizon: (fr.y0 + fr.y1) * 0.5 * AE.VH - (scene.setup.eye - focus.y + drop) * s };
}
const ctl = { mode: 'actor', t: 0, x: 0, z: 0, follow: null, until: 0, nearUntil: 0, temp: false, wasNear: false, back: null, jump: false };
{ const v = actorView(); ctl.x = cam.x = v.x; ctl.z = cam.z = v.z; }
let lightning = !reduce, nextFlash = 12 + Math.random() * 8, second = 0;

function path() {
  const lim = engine.camLimit(), S = scene.setup, mid = engine.backdrop ? 0 : (S.xMin + S.xMax) / 2, centre = engine.backdrop ? 0 : clamp(HOME, mid - lim, mid + lim);
  return { lim, mid, centre, amp: Math.max(0, Math.min(13, lim - Math.abs(centre - mid))) };
}
engine.onUpdate = (dt, time, raw) => {
  if (regia) regia.update(dt, time, raw);            // per prima cosa: se l'inquadratura cambia, camera e scena cambiano nello stesso fotogramma
  let p = path();
  let rate = 3, zoom = 1, horizon = BASE_HORIZON, roll = 0;
  // con la regia è lei a dire, fotogramma per fotogramma, dove sta la camera: qui non si addolcisce niente
  const directed = ctl.mode === 'regia' && regia ? regia.camera(dt, raw) : null;
  // lo stacco sul viso nella scena, e il ritorno all'inquadratura di prima, sono tagli netti come nel montaggio; nelle officine la camera ci arriva scorrendo
  const temp = ctl.mode !== 'face' && ctl.mode !== 'pose' && ctl.mode !== 'regia' && time < ctl.nearUntil, near = ctl.mode === 'face' || temp, cut = temp !== ctl.temp;
  if (cut && temp) ctl.back = [ctl.x, ctl.z];
  if (cut && !temp && ctl.mode === 'free' && ctl.back) { ctl.x = ctl.back[0]; ctl.z = ctl.back[1]; }
  ctl.temp = temp;
  if (directed) { ctl.x = directed.x; ctl.z = directed.z; zoom = directed.zoom; horizon = directed.horizon; roll = directed.roll; }
  else if (ctl.mode === 'pose') { const v = poseView(); ctl.x = v.x; ctl.z = v.z; zoom = v.zoom; horizon = v.horizon; rate = 7; }
  else if (near) { const v = faceView(dt, !ctl.wasNear); ctl.x = v.x; ctl.z = v.z; zoom = v.zoom; horizon = v.horizon; rate = 9; }
  else if (ctl.mode === 'auto') {
    ctl.t += dt;
    ctl.x = p.centre + p.amp * Math.sin(ctl.t * W / PERIOD);
    ctl.z = 0.6 * (1 - Math.cos(ctl.t * W / 47));
  } else if (ctl.mode === 'actor' || ctl.mode === 'regia') {      // (regia senza inquadrature: si guarda il personaggio come al solito)
    const v = actorView();
    ctl.x = v.x; ctl.z = v.z;
    if (ctl.follow && time < ctl.until) { const d = actor.dir, far = v.x + d * 5.5; ctl.x = clamp(ctl.follow.x - d * 0.4, Math.min(v.x, far), Math.max(v.x, far)); rate = 5; }   // segue l'oggetto lanciato
  }
  ctl.wasNear = near;
  const hard = cut || !!directed || ctl.jump;        // finita la riproduzione si torna alla scena con uno stacco
  ctl.jump = false;
  cam.roll = roll;
  if (hard) { cam.zoom = zoom; scene.setup.horizon = horizon; p = path(); }      // quanto può spostarsi la camera dipende da quanto è stretta l'inquadratura
  ctl.x = clamp(ctl.x, p.mid - p.lim, p.mid + p.lim); ctl.z = clamp(ctl.z, 0, 4.4);
  const k = hard ? 1 : 1 - Math.exp(-dt * rate), kz = reduce || hard ? 1 : 1 - Math.exp(-dt * 7);      // chi ha chiesto meno movimento passa da un'inquadratura all'altra senza zoomata
  cam.x += (ctl.x - cam.x) * k; cam.z += (ctl.z - cam.z) * k;
  cam.zoom += (zoom - cam.zoom) * kz; scene.setup.horizon += (horizon - scene.setup.horizon) * kz;
  if (Math.abs(cam.zoom - zoom) < 0.001) cam.zoom = zoom;
  if (Math.abs(scene.setup.horizon - horizon) < 0.05) scene.setup.horizon = horizon;
  const shop = ctl.mode === 'pose' || ctl.mode === 'face' || (ctl.mode === 'regia' && !(regia && regia.playing()));
  cam.y = scene.setup.eye + (reduce || shop || directed ? 0 : (0.02 * Math.sin(time * 0.6) + 0.008 * Math.sin(time * 1.9)) / cam.zoom);      // da vicino il dondolio è più piccolo: sullo schermo resta uguale
  if (shop || ctl.mode === 'regia') nextFlash = Math.max(nextFlash, time + 5);  // niente lampi a caso mentre si lavora sul personaggio, né durante una scena diretta: lì i lampi li decide la regia
  if (lightning && time > nextFlash) strike(time);
  if (second && time > second) { env.flash = Math.max(env.flash, 0.65); second = 0; }
  if (talk) talk.update(time);
};
// lampo: due fotogrammi d'impatto in negativo, poi il bagliore che si spegne
function strike(time) { env.impact = 0.085; env.flash = 1; second = time + 0.16; nextFlash = time + 16 + Math.random() * 24; thunder(); }
function setMode(mode) {
  if (mode === ctl.mode) return;
  if (mode === 'auto') { const p = path(); ctl.t = p.amp > 0.01 ? Math.asin(clamp((cam.x - p.centre) / p.amp, -1, 1)) * PERIOD / W : 0; }
  if (mode === 'free') { ctl.x = cam.x; ctl.z = cam.z; }
  ctl.mode = mode;
  for (const b of $('cams').children) b.setAttribute('aria-pressed', String(b.dataset.cam === mode));
}

// chi sposta la camera a mano durante un primo piano lo interrompe: da lì in poi la camera è sua
function leaveNear() {
  if (!ctl.temp) return;
  ctl.nearUntil = 0; ctl.back = null;
  ctl.x = cam.x; ctl.z = cam.z;
}
const pts = new Map();
let pinch = 0;
const spread = () => { const a = [...pts.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); };
canvas.addEventListener('pointerdown', e => {
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
  if (mosse && mosse.down(e)) return;                 // nell'officina dei movimenti i tocchi sulla scena spostano i pallini, non la camera
  if (talk && talk.isOpen()) return;                  // nell'officina delle battute l'inquadratura resta sul viso
  if (regia && (regia.isOpen() || regia.playing())) return;      // con la regia la camera la decide l'inquadratura
  // slop: di quanto può muoversi il puntatore prima che sia un trascinamento (un dito trema più di un mouse)
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0, travel: 0, t0: performance.now(), alone: pts.size === 0, slop: e.pointerType === 'mouse' ? 4 : 9, panned: false });
  if (pts.size === 2) { pinch = spread(); for (const p of pts.values()) p.alone = false; }
});
canvas.addEventListener('pointermove', e => {
  if (mosse && mosse.move(e)) return;
  const p = pts.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  p.travel += Math.abs(dx) + Math.abs(e.clientY - p.y);
  p.x = e.clientX; p.y = e.clientY; p.moved += Math.abs(dx);
  if (pts.size === 1) {
    if (p.moved < p.slop) return;
    p.panned = true;
    leaveNear();
    setMode('free');
    const units = dx * engine.view.W / canvas.clientWidth;
    ctl.x -= units * (scene.setup.zFacade - cam.z) / (scene.setup.focal * cam.zoom * engine.fitZoom);
  } else if (pts.size === 2) {
    const d = spread();
    if (pinch > 0 && d > 0) { leaveNear(); setMode('free'); ctl.z += Math.log(d / pinch) * 3; }
    pinch = d;
  }
});
const lift = e => {
  if (mosse) mosse.up(e);
  const p = pts.get(e.pointerId);
  pts.delete(e.pointerId); pinch = 0;
  // un tocco breve sulla scena, senza trascinare: il personaggio cammina fin lì
  if (p && e.type === 'pointerup' && p.alone && !p.panned && p.travel < p.slop * 2 && performance.now() - p.t0 < 450 && !engine.backdrop && engine.groups.actor) {
    if (ctl.mode === 'auto') setMode('actor');
    actor.walkTo(toWorld(e.clientX, e.clientY)[0]);
    $('hint').classList.add('off');
  }
};
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', e => { e.preventDefault(); if (ctl.mode === 'pose' || ctl.mode === 'face' || ctl.mode === 'regia') return; leaveNear(); setMode('free'); ctl.z -= e.deltaY * 0.003; }, { passive: false });
$('cams').addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b) setMode(b.dataset.cam); });

/* ---------- azioni del personaggio ---------- */
function act(name) {
  if (engine.backdrop) return;
  if (ctl.mode === 'auto') setMode('actor');
  actor.act(name);
  $('hint').classList.add('off');
}
// camminata: le frecce nella barra (finché si tengono premute) e i tasti freccia o A e D
const held = { btn: 0, keys: [] };
function steer() {
  const d = held.btn || (held.keys.length ? held.keys[held.keys.length - 1] : 0);
  if (d) { if (engine.backdrop) return; if (ctl.mode !== 'pose') setMode('actor'); $('hint').classList.add('off'); }      // guidandolo, la camera lo segue
  actor.hold(d);
}
for (const [id, d] of [['goLeft', -1], ['goRight', 1]]) {
  const b = $(id), stop = () => { if (held.btn === d) { held.btn = 0; steer(); } };
  b.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { b.setPointerCapture(e.pointerId); } catch (err) { /* puntatore già rilasciato */ }
    held.btn = d; steer();
  });
  b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop); b.addEventListener('lostpointercapture', stop);
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('click', e => { if (e.detail === 0 && !engine.backdrop) actor.walkTo(actor.x + d * 1.1); });      // dalla tastiera (Invio o spazio): un passo
}
const WALK_KEYS = { ArrowLeft: -1, ArrowRight: 1, a: -1, A: -1, d: 1, D: 1 };
document.addEventListener('keydown', e => {
  if (!Object.prototype.hasOwnProperty.call(WALK_KEYS, e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
  if ((e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) || (mosse && mosse.isOpen()) || (talk && talk.isOpen()) || ctl.mode === 'regia') return;
  e.preventDefault();
  if (e.repeat) return;
  const d = WALK_KEYS[e.key];
  held.keys = held.keys.filter(k => k !== d); held.keys.push(d);
  steer();
});
document.addEventListener('keyup', e => {
  if (!Object.prototype.hasOwnProperty.call(WALK_KEYS, e.key)) return;
  const d = WALK_KEYS[e.key];
  held.keys = held.keys.filter(k => k !== d);
  steer();
});
window.addEventListener('blur', () => { held.btn = 0; held.keys = []; steer(); });
$('actTalk').addEventListener('click', () => {
  if (engine.backdrop || !talk) return;
  if (ctl.mode === 'auto') setMode('actor');
  talk.next();
  $('hint').classList.add('off');
});
$('actPunch').addEventListener('click', () => act('punch'));
$('actCrouch').addEventListener('click', () => act('crouch'));
$('actThrow').addEventListener('click', () => act('throw'));
// i movimenti creati nell'officina diventano pulsanti accanto agli altri (e i tasti da 4 a 9)
let moveIds = [];
function showMoves(list) {
  actor.moves = {}; moveIds = [];
  for (const b of Array.from($('actions').querySelectorAll('[data-move]'))) b.remove();
  for (const mv of list) {
    actor.moves[mv.id] = mv; moveIds.push(mv.id);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'act alt'; b.dataset.move = mv.id; b.textContent = mv.name;
    $('actions').append(b);
  }
}
$('actions').addEventListener('click', e => { const b = e.target.closest('[data-move]'); if (b) act('m:' + b.dataset.move); });
document.addEventListener('keydown', e => {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;     // mentre si scrive o si regola un cursore i tasti restano al campo
  if ((mosse && mosse.isOpen()) || (talk && talk.isOpen()) || ctl.mode === 'regia' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '1') act('punch'); else if (e.key === '2') act('crouch'); else if (e.key === '3') act('throw');
  else if (e.key === 'p' || e.key === 'P') $('actTalk').click();
  else if (e.key >= '4' && e.key <= '9' && moveIds[Number(e.key) - 4]) act('m:' + moveIds[Number(e.key) - 4]);
});
actor.onState = down => { $('actCrouch').textContent = down ? 'Alzati' : 'Abbassati'; };
actor.onThrow = it => { ctl.follow = it; ctl.until = engine.time + 2.6; };
actor.onSwing = () => whoosh();
actor.onHit = v => thud(0.9 * (v || 1));
let lastBounce = 0;
cast.onBounce = v => { if (engine.time - lastBounce > 0.07) { lastBounce = engine.time; thud(clamp(v * 0.07, 0.04, 0.35)); } };
cast.onStep = () => thud(0.045);                     // i passi sull'asfalto bagnato
$('cadence').addEventListener('change', e => { actor.cadence = e.target.checked; touched(); });
$('btnBoxes').addEventListener('click', () => cast.home(actor.x, actor.dir));       // le scatole tornano davanti al personaggio, dovunque sia arrivato
if (!cast.props.M) { $('noPhys').hidden = false; $('btnBoxes').hidden = true; }

/* ---------- scheletro in sovrimpressione ---------- */
const bones = $('bones'), bg = bones.getContext('2d');
let showBones = false;
$('skeleton').addEventListener('change', e => { showBones = e.target.checked; });
let fpsOn = false, fpsT = 0;
$('fpsOn').addEventListener('change', e => { fpsOn = e.target.checked; $('fps').hidden = !fpsOn; });
engine.onFrame = () => {
  if (regia) regia.afterFrame();
  if (fpsOn && engine.time - fpsT > 0.5) { fpsT = engine.time; $('fps').textContent = Math.round(engine.fps || 0) + ' fotogrammi al secondo' + (engine.quality < 1 ? ' · risoluzione al ' + Math.round(engine.quality * 100) + '%' : ''); }
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = Math.round(bones.clientWidth * dpr), h = Math.round(bones.clientHeight * dpr);
  if (bones.width !== w || bones.height !== h) { bones.width = w; bones.height = h; }
  bg.clearRect(0, 0, w, h);
  if (mosse && mosse.isOpen()) { mosse.draw(bg, dpr); return; }
  const go = actor.go;
  if (go && go.to !== undefined && !engine.backdrop && engine.groups.actor) {
    // dove sta andando: un segno a terra
    const lim = actor.limits(), o = canvas.getBoundingClientRect(), p = toScreen([clamp(go.to, lim[0], lim[1]), 0]), x = (p[0] - o.left) * dpr, y = (p[1] - o.top) * dpr;
    bg.lineWidth = 2 * dpr; bg.strokeStyle = 'rgba(255,95,168,.9)';
    bg.beginPath(); bg.ellipse(x, y, 18 * dpr, 6 * dpr, 0, 0, 7); bg.stroke();
    bg.beginPath(); bg.ellipse(x, y, 7 * dpr, 2.4 * dpr, 0, 0, 7); bg.fillStyle = 'rgba(255,95,168,.9)'; bg.fill();
  }
  const J = actor.live;
  if (!showBones || !J || engine.backdrop || !engine.groups.actor) return;
  const k = h / AE.VH, s = scene.setup.focal * cam.zoom * engine.fitZoom / (cast.node.z - cam.z), X = x => (engine.view.W * 0.5 + (x - cam.x) * s) * k, Y = y => (scene.setup.horizon - (y - cam.y) * s) * k;
  const line = (a, b, col, lw) => { bg.strokeStyle = col; bg.lineWidth = lw * dpr; bg.beginPath(); bg.moveTo(X(a[0]), Y(a[1])); bg.lineTo(X(b[0]), Y(b[1])); bg.stroke(); };
  const dot = (p, col, r) => { bg.fillStyle = col; bg.beginPath(); bg.arc(X(p[0]), Y(p[1]), r * dpr, 0, 7); bg.fill(); };
  bg.lineCap = 'round';
  for (const ch of [actor.scarf, actor.pony]) { const q = ch.points(); for (let i = 1; i < q.length; i++) line(q[i - 1], q[i], 'rgba(255,95,168,.95)', 2); for (const p of q) dot(p, '#ffd0e4', 2.2); }
  const B = [[J.pel, J.chest], [J.chest, J.neck], [J.shN, J.elN], [J.elN, J.wrN], [J.shF, J.elF], [J.elF, J.wrF], [J.hpN, J.knN], [J.knN, J.anN], [J.hpF, J.knF], [J.knF, J.anF]];
  for (const [a, b] of B) line(a, b, 'rgba(86,224,255,.95)', 2.6);
  for (const [a, b] of B) { dot(a, '#ffffff', 3); dot(b, '#ffffff', 3); }
  for (const p of [J.anN, J.anF]) { bg.strokeStyle = '#ffe14d'; bg.lineWidth = 2 * dpr; bg.strokeRect(X(p[0]) - 6 * dpr, Y(p[1]) - 6 * dpr, 12 * dpr, 12 * dpr); }
  if (actor.clip && actor.target) { const t = actor.target, r = 9 * dpr; bg.strokeStyle = '#ff4b4b'; bg.lineWidth = 2 * dpr; bg.beginPath(); bg.arc(X(t[0]), Y(t[1]), r, 0, 7); bg.moveTo(X(t[0]) - r * 1.6, Y(t[1])); bg.lineTo(X(t[0]) + r * 1.6, Y(t[1])); bg.moveTo(X(t[0]), Y(t[1]) - r * 1.6); bg.lineTo(X(t[0]), Y(t[1]) + r * 1.6); bg.stroke(); }
};

/* ---------- cursori ---------- */
const sliders = {
  rain: v => { env.rain = v / 100; setVolume(); return v; },
  wind: v => { env.wind = v / 100 * 5; return v === 0 ? '0' : (v < 0 ? '← ' : '→ ') + Math.abs(v); },
  fog: v => { env.fog = v / 100; return v; },
  bloom: v => { env.bloom = v / 100 * 1.8; return v; },
  wet: v => { env.wet = v / 100; return v; }
};
const showSlider = {};
for (const id in sliders) {
  const el = $(id), out = $(id + 'Out'), apply = showSlider[id] = () => { out.textContent = sliders[id](Number(el.value)); };
  el.addEventListener('input', () => { apply(); touched(); });
  apply();
}

/* ---------- tavolozze ---------- */
// palette: [tinta di partenza, tinta di arrivo, saturazione, luminosità]
const BASE = { vignette: 0.42, grain: 0.035, crush: 0, aberration: 0.0012, palette: null };
const LOOKS = {
  cupa: { exposure: 1.07, contrast: 1.16, sat: 0.95, shadow: [0.0, 0.03, 0.034], high: [1.05, 1.0, 0.93], vignette: 0.5, grain: 0.05, crush: 0.028, aberration: 0.0022,
    palette: [[0, 357, 1.1, 1], [25, 22, 0.95, 1], [45, 40, 0.8, 1], [60, 52, 0.65, 1], [100, 120, 0.45, 0.95], [150, 168, 0.6, 1], [185, 190, 1.1, 1.02],
      [215, 205, 0.95, 1], [245, 212, 0.82, 0.97], [270, 222, 0.78, 0.95], [300, 340, 0.7, 0.95], [330, 352, 0.95, 1]] },
  sotto: { exposure: 1.0, contrast: 1.14, sat: 0.88, shadow: [0.0, 0.034, 0.014], high: [1.0, 1.04, 0.9], vignette: 0.52, grain: 0.055, crush: 0.03, aberration: 0.0022,
    palette: [[0, 2, 1.05, 1], [30, 34, 0.85, 1], [50, 58, 0.75, 1], [90, 95, 0.6, 1], [150, 150, 0.7, 1], [185, 168, 0.8, 1],
      [215, 176, 0.7, 0.97], [245, 184, 0.6, 0.95], [270, 196, 0.5, 0.92], [300, 350, 0.6, 0.95], [330, 356, 0.9, 1]] },
  neon: Object.assign({}, BASE, { exposure: 1.05, contrast: 1.06, sat: 1.12, shadow: [0.0, 0.012, 0.045], high: [1.03, 0.98, 1.0] }),
  fredda: Object.assign({}, BASE, { exposure: 1.0, contrast: 1.1, sat: 0.8, shadow: [0.0, 0.03, 0.055], high: [0.9, 1.0, 1.08] }),
  ambra: Object.assign({}, BASE, { exposure: 1.08, contrast: 1.04, sat: 1.0, shadow: [0.035, 0.012, 0.03], high: [1.1, 0.98, 0.84] }),
  bn: Object.assign({}, BASE, { exposure: 1.1, contrast: 1.2, sat: 0.0, shadow: [0.01, 0.012, 0.02], high: [1.0, 1.0, 1.0] })
};
let lookName = 'cupa';
function setLook(name) {
  if (!LOOKS[name]) return;
  lookName = name;
  engine.setLook(LOOKS[name]);
  for (const c of $('grades').children) c.setAttribute('aria-pressed', String(c.dataset.look === name));
}
$('grades').addEventListener('click', e => { const b = e.target.closest('[data-look]'); if (b) { setLook(b.dataset.look); touched(); } });
setLook('cupa');

/* ---------- livelli ---------- */
const LAYERS = [
  ['sky', 'Cielo', 'sfondo'], ['far', 'Città lontana', '70 m'], ['mid', 'Palazzi', '22 m'], ['main', 'Negozi e insegne', '8 m'],
  ['ground', 'Asfalto bagnato', 'suolo'], ['actor', 'Personaggio e oggetti', '7 m'], ['fog', 'Nebbia', '3 strati'],
  ['rain', 'Pioggia', 'gocce'], ['fore', 'Primo piano sfocato', '1,5 m']
];
for (const [id, name, depth] of LAYERS) {
  const lab = document.createElement('label'), box = document.createElement('input'), nm = document.createElement('span'), dp = document.createElement('small');
  lab.className = 'layer'; box.type = 'checkbox'; box.checked = true; box.id = 'ly-' + id;
  nm.textContent = name; dp.textContent = depth;
  box.addEventListener('change', () => { engine.groups[id] = box.checked; });
  lab.append(box, nm, dp);
  $('layers').append(lab);
}
$('lightning').checked = lightning;
$('lightning').addEventListener('change', e => { lightning = e.target.checked; nextFlash = engine.time + 3; touched(); });
$('btnFlash').addEventListener('click', () => strike(engine.time));

/* ---------- suono: pioggia, tuono e colpi fatti con rumore filtrato ---------- */
const soundOn = () => !!ac && ac.state === 'running' && $('sound').checked;
function setVolume() { if (master) master.gain.setTargetAtTime(0.1 + env.rain * 0.55, ac.currentTime, 0.3); }
function startSound() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ac = new AC();
  const len = ac.sampleRate * 3;
  noiseBuf = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = noiseBuf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
  const band = (type, f, q, gain) => { const b = ac.createBiquadFilter(), g = ac.createGain(); b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = gain; src.connect(b); b.connect(g); g.connect(master); };
  band('highpass', 2200, 0.5, 0.12); band('bandpass', 700, 0.5, 0.2); band('lowpass', 160, 0.7, 0.5);
  src.start();
  setVolume();
  return true;
}
function thunder() {
  if (!soundOn()) return;
  const src = ac.createBufferSource(), lp = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime + 0.5 + Math.random() * 1.2;
  src.buffer = noiseBuf; lp.type = 'lowpass'; lp.frequency.value = 95;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1.6, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
  src.connect(lp); lp.connect(g); g.connect(ac.destination);
  src.start(t, Math.random() * 1.5); src.stop(t + 3.3);
}
function whoosh() {
  if (!soundOn()) return;
  const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  src.buffer = noiseBuf; bp.type = 'bandpass'; bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(2600, t + 0.12);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  src.connect(bp); bp.connect(g); g.connect(ac.destination);
  src.start(t, Math.random()); src.stop(t + 0.22);
}
function thud(v) {
  if (!soundOn()) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
  o.connect(g); g.connect(ac.destination);
  o.start(t); o.stop(t + 0.26);
}
$('sound').addEventListener('change', e => {
  try {
    if (e.target.checked) {
      if (!ac && !startSound()) { e.target.checked = false; return; }
      const p = ac.resume(); if (p && p.catch) p.catch(() => { e.target.checked = false; });
    } else if (ac) ac.suspend();
  } catch (err) { e.target.checked = false; }
});

/* ---------- fondale personale ---------- */
const BD_TEXT = $('bdText').textContent;
// la scritta in alto dice che cosa si sta guardando; sparisce quando in scena ci sono disegni caricati da chi usa la pagina
function showNote() {
  const text = engine.backdrop ? 'Il tuo fondale' : off && off.custom() ? '' : 'Scena di prova · disegni provvisori';
  $('note').textContent = text; $('note').hidden = !text;
}
function setBackdrop(tex) {
  const old = engine.backdrop;
  engine.setBackdrop(tex);
  if (old) engine.gl.deleteTexture(old.tex.t);
  $('btnReset').hidden = !tex; $('actions').hidden = !!tex;
  if (tex && talk) talk.quiet();
  if (regia) { if (tex) { regia.stop(); regia.close(); } $('btnFilm').hidden = !!tex || !regia.count(); }
  showNote();
  $('bdText').textContent = tex ? 'Stai guardando la tua immagine. Per ora è un livello solo: più avanti la divideremo in più livelli per dare profondità.' : BD_TEXT;
  for (const id of ['sky', 'far', 'mid', 'main', 'ground', 'actor', 'fore']) $('ly-' + id).disabled = !!tex;
  ctl.t = 0;
  setMode(tex ? 'auto' : 'actor');
}
$('file').addEventListener('change', () => {
  const f = $('file').files && $('file').files[0];
  if (!f) return;
  const url = URL.createObjectURL(f), img = new Image();
  img.onload = () => { try { setBackdrop(engine.texture(img)); } catch (err) { $('bdText').textContent = 'Non riesco a usare questa immagine. Prova con un file JPG o PNG più piccolo.'; } URL.revokeObjectURL(url); };
  img.onerror = () => { $('bdText').textContent = 'Non riesco ad aprire questo file. Prova con un\'immagine JPG o PNG.'; URL.revokeObjectURL(url); };
  img.src = url;
  $('file').value = '';
});
$('btnReset').addEventListener('click', () => setBackdrop(null));

/* ---------- pannello ---------- */
function showPanel(on) {
  if (on && mosse) mosse.close();                     // i comandi e le officine dei movimenti e delle battute occupano lo stesso posto
  if (on && talk) talk.close();
  if (on && regia) regia.close();
  $('panel').hidden = !on;
  $('btnPanel').setAttribute('aria-expanded', String(on));
  $('hint').classList.add('off');
  if (on) $('btnClose').focus({ preventScroll: true }); else $('btnPanel').focus({ preventScroll: true });
}
$('btnPanel').addEventListener('click', () => showPanel($('panel').hidden));
$('btnClose').addEventListener('click', () => showPanel(false));
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (regia && regia.playing()) regia.stop(); else if (regia && regia.isOpen()) regia.close(); else if (talk && talk.isOpen()) talk.close(); else if (mosse && mosse.isOpen()) mosse.close(); else if (off && off.labOpen()) off.closeLab(); else if (!$('scenePanel').hidden) $('scenePanel').hidden = true; else if (!$('panel').hidden) showPanel(false);
});
setTimeout(() => $('hint').classList.add('off'), 9000);

/* ---------- officine e progetto salvato ---------- */
// l'atmosfera della scena, letta dai comandi e rimessa nei comandi quando torna dal progetto salvato
const atmo = {
  looks: Object.keys(LOOKS),
  get: () => ({ rain: Number($('rain').value), wind: Number($('wind').value), fog: Number($('fog').value), bloom: Number($('bloom').value), wet: Number($('wet').value), look: lookName, lightning: $('lightning').checked, cadence: $('cadence').checked }),
  set(a) {
    for (const id in sliders) { $(id).value = a[id]; showSlider[id](); }
    setLook(a.look);
    $('lightning').checked = lightning = !!a.lightning && !reduce; nextFlash = engine.time + 6;
    $('cadence').checked = actor.cadence = !!a.cadence;
  }
};
off = window.Officine.setup({ engine, scene, cast, atmo, onContent: showNote, onLab: open => { labShift = off.strip(); if (open) setMode('actor'); } });
mosse = window.Mosse.setup({
  engine, cast, toScreen, toWorld,
  origin: () => { const r = canvas.getBoundingClientRect(); return [r.left, r.top]; },
  onMoves: showMoves,
  onOpen: open => { if (open) { showPanel(false); $('scenePanel').hidden = true; off.closeLab(); talk.close(); talk.quiet(); regia.close(); if (engine.backdrop) setBackdrop(null); } setMode(open ? 'pose' : 'actor'); }
});
talk = window.Battute.setup({
  engine, cast,
  onOpen: open => { if (open) { showPanel(false); $('scenePanel').hidden = true; off.closeLab(); mosse.close(); regia.close(); if (engine.backdrop) setBackdrop(null); } setMode(open ? 'face' : 'actor'); },
  // nella scena, mentre il personaggio dice una battuta, la camera stacca sul suo viso (se non è stato tolto dall'officina delle battute)
  onSpeak: (on, where) => { if (where === 'scene') ctl.nearUntil = on && talk.state.O.close && engine.groups.actor !== false && !engine.backdrop ? Infinity : 0; }
});
regia = window.Regia.setup({
  engine, scene, cast, talk, baseHorizon: BASE_HORIZON,
  moves: () => mosse.state.list,
  home: () => off.state.S.actorX,
  blocked: () => !!engine.backdrop,
  strike: () => strike(engine.time),
  onShots: n => { $('btnFilm').hidden = !n || !!engine.backdrop; },
  onOpen: open => { if (open) { showPanel(false); $('scenePanel').hidden = true; off.closeLab(); mosse.close(); talk.close(); } setMode(open ? 'regia' : 'actor'); },
  onPlay: (on, from) => { if (from === 'scene') { setMode(on ? 'regia' : 'actor'); ctl.jump = !on; } if (on) { ctl.nearUntil = 0; ctl.follow = null; held.btn = 0; held.keys = []; } }
});
$('btnRegia').addEventListener('click', () => regia.open());
$('btnFilm').addEventListener('click', () => { showPanel(false); $('scenePanel').hidden = true; off.closeLab(); mosse.close(); talk.close(); regia.close(); regia.play(0, 'scene', false); });
$('btnLab').addEventListener('click', () => { showPanel(false); $('scenePanel').hidden = true; mosse.close(); talk.close(); regia.close(); if (engine.backdrop) setBackdrop(null); off.openLab(); });
$('btnScene').addEventListener('click', () => { showPanel(false); off.closeLab(); mosse.close(); talk.close(); regia.close(); if (engine.backdrop) setBackdrop(null); off.openScene(); });
$('btnMoves').addEventListener('click', () => mosse.open());
$('btnTalk').addEventListener('click', () => talk.open());
window.addEventListener('resize', () => { labShift = off.strip(); });
// finché il progetto salvato non è tornato (al massimo dieci secondi) le officine restano chiuse, per non lavorarci sopra alla cieca
const gate = () => { const wait = PR.waiting(); $('btnLab').disabled = $('btnScene').disabled = $('btnMoves').disabled = $('btnTalk').disabled = $('btnRegia').disabled = wait; $('projState').textContent = PR.label(); };
PR.on(gate);
PR.init();
gate();
// quando la pagina non è in vista il motore e il suono si fermano, per non consumare batteria
document.addEventListener('visibilitychange', () => {
  if (window.__AE_TEST) return;
  if (document.hidden) { engine.stop(); held.btn = 0; held.keys = []; actor.hold(0); } else engine.start();
  try { if (ac) { if (document.hidden) ac.suspend(); else if ($('sound').checked) ac.resume(); } } catch (err) { /* il suono riparte al prossimo tocco */ }
});

// se il telefono toglie la grafica alla pagina (per esempio in background), si riparte da capo
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); engine.stop(); });
canvas.addEventListener('webglcontextrestored', () => window.location.reload());
if (window.ResizeObserver) new ResizeObserver(() => engine.resize()).observe(canvas);
window.addEventListener('resize', () => engine.resize());
window.__ae = { engine, ctl, setLook, strike, cast, act, off, mosse, talk, regia };
if (!window.__AE_TEST) engine.start();
})();
