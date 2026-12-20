/* Officina dei movimenti.
   Si mette in posa il personaggio in pochi momenti chiave trascinando i pallini dello scheletro;
   il motore calcola tutto quello che sta in mezzo, muove capelli e stoffa e fa urtare mani e piedi contro gli oggetti.
   I movimenti fanno parte del progetto: vengono salvati e diventano pulsanti nella scena. */
(function (global) {
'use strict';
const $ = id => document.getElementById(id);
const PR = global.Progetto, clamp = global.AnimeEngine.clamp, DEG = 180 / Math.PI;
const secs = v => (Math.round(v * 100) / 100).toString().replace('.', ',') + ' s';
const norm = a => { a = a % 360; return a > 180 ? a - 360 : a <= -180 ? a + 360 : a; };       // angolo tra −180 e 180
const r3 = v => Math.round(v * 1000) / 1000, r1 = v => Math.round(v * 10) / 10;
const EASES = [['io', 'Morbido'], ['out', 'Arriva piano'], ['in', 'Parte piano'], ['lin', 'Costante']];
// i pallini: nome interno, nome detto a voce, lato (f = lontano da chi guarda, c = centro, n = vicino)
const HANDLES = [['footF', 'piede lontano', 'f'], ['handF', 'mano lontana', 'f'], ['pel', 'bacino', 'c'], ['chest', 'schiena', 'c'], ['neck', 'collo', 'c'], ['head', 'testa', 'c'], ['footN', 'piede vicino', 'n'], ['handN', 'mano vicina', 'n']];
const NAME = {}; for (const h of HANDLES) NAME[h[0]] = h[1];
const MAX_MOVES = 8, MAX_KEYS = 12;

/* Esempi già fatti, da cui partire. Ogni riga è una posa chiave: [posa, tempo per arrivarci, modo]. */
const EXAMPLES = {
  Calcio: { back: 0.4, keys: [
    [{ hip: [-0.06, 0.86], spine: -6, chest: -4, head: 4, twist: -0.5, armN: [40, 80], armF: [-30, 70], footN: [-0.3, 0.3], footF: [0.12, 0.07] }, 0.22, 'out'],
    [{ hip: [0.02, 0.88], spine: -10, chest: -4, head: 6, twist: 0, armN: [-30, 60], armF: [50, 70], footN: [0.3, 0.55], footF: [0.1, 0.07] }, 0.14, 'io'],
    [{ hip: [0.1, 0.9], spine: -18, chest: -6, head: 12, twist: 0.6, armN: [-60, 30], armF: [70, 50], footN: [0.88, 0.72], footF: [0.08, 0.07] }, 0.08, 'in'],
    [{ hip: [0.04, 0.88], spine: -8, chest: -3, head: 4, twist: 0.2, armN: [-20, 50], armF: [40, 60], footN: [0.36, 0.45], footF: [0.09, 0.07] }, 0.18, 'out']] },
  Saluto: { back: 0.45, keys: [
    [{ hip: [0, 0.875], spine: 1, chest: 0, head: -6, twist: 0.3, armN: [150, 35], armF: [-10, 18], footN: [-0.09, 0.07], footF: [0.1, 0.07] }, 0.32, 'io'],
    [{ hip: [0, 0.875], spine: 1, chest: 0, head: -8, twist: 0.3, armN: [146, 80], armF: [-10, 18], footN: [-0.09, 0.07], footF: [0.1, 0.07] }, 0.18, 'io'],
    [{ hip: [0, 0.875], spine: 1, chest: 0, head: -6, twist: 0.3, armN: [152, 28], armF: [-10, 18], footN: [-0.09, 0.07], footF: [0.1, 0.07] }, 0.18, 'io'],
    [{ hip: [0, 0.875], spine: 1, chest: 0, head: -8, twist: 0.3, armN: [146, 80], armF: [-10, 18], footN: [-0.09, 0.07], footF: [0.1, 0.07] }, 0.18, 'io'],
    [{ hip: [0, 0.875], spine: 1, chest: 0, head: -6, twist: 0.3, armN: [152, 28], armF: [-10, 18], footN: [-0.09, 0.07], footF: [0.1, 0.07] }, 0.18, 'io']] },
  Salto: { back: 0.35, keys: [
    [{ hip: [0, 0.58], spine: 24, chest: 8, head: -16, twist: 0, armN: [-45, 30], armF: [-55, 30], footN: [-0.09, 0.07], footF: [0.1, 0.07] }, 0.24, 'out'],
    [{ hip: [0.02, 1.02], spine: -4, chest: -2, head: 4, twist: 0, armN: [150, 20], armF: [140, 20], footN: [-0.09, 0.16], footF: [0.1, 0.16] }, 0.1, 'in'],
    [{ hip: [0.05, 1.3], spine: -8, chest: -4, head: 8, twist: 0, armN: [150, 30], armF: [135, 30], footN: [-0.14, 0.62], footF: [0.16, 0.5] }, 0.2, 'out'],
    [{ hip: [0.07, 0.98], spine: 2, chest: 0, head: 0, twist: 0, armN: [80, 30], armF: [60, 30], footN: [-0.08, 0.14], footF: [0.16, 0.12] }, 0.18, 'in'],
    [{ hip: [0.07, 0.66], spine: 20, chest: 8, head: -14, twist: 0, armN: [30, 40], armF: [20, 40], footN: [-0.08, 0.07], footF: [0.16, 0.07] }, 0.09, 'out']] }
};

function setup(ctx) {
  const engine = ctx.engine, cast = ctx.cast, actor = cast.actor, K = cast.pose;
  const M = { list: [], sel: -1, key: 0, handle: null, drag: null, mode: 'edit', undo: [], open: false, choosing: false, under: [], note: '', frame: { fx: 0.5, fw: 1, y0: 0.1, y1: 0.95 }, tag: '', tagAt: 0 };
  const panel = $('movePanel');
  const cur = () => M.list[M.sel] || null;
  const keyOf = () => { const mv = cur(); return mv ? mv.keys[M.key] || null : null; };
  const total = mv => mv.keys.reduce((s, k) => s + k.dt, 0) + mv.back;
  const say = t => { M.note = t; $('mvStatus').textContent = t + (t ? ' ' : '') + PR.label(); };

  /* ---------- modifiche: ogni cambiamento passa di qui, così si può annullare e viene salvato ---------- */
  // foto di com'era prima; i ritocchi fatti di seguito sullo stesso comando contano come uno solo
  function snap(tag) {
    const now = Date.now();
    if (tag && tag === M.tag && now - M.tagAt < 900) { M.tagAt = now; return; }
    M.tag = tag || ''; M.tagAt = now;
    M.undo.push(JSON.stringify({ list: M.list, sel: M.sel, key: M.key }));
    if (M.undo.length > 40) M.undo.shift();
    $('mvUndo').disabled = false;
  }
  function tidy(p) {
    for (const k of ['hip', 'footN', 'footF']) p[k] = [r3(p[k][0]), r3(p[k][1])];
    for (const k of ['armN', 'armF']) p[k] = [r1(norm(p[k][0])), r1(norm(p[k][1]))];
    for (const k of ['spine', 'chest', 'head']) p[k] = r1(p[k]);
    p.twist = Math.round(p.twist * 100) / 100;
  }
  function commit() {
    for (const mv of M.list) for (const k of mv.keys) tidy(k.pose);
    ctx.onMoves(M.list);
    PR.save('mosse', { list: M.list });
  }
  function undo() {
    const s = M.undo.pop();
    $('mvUndo').disabled = !M.undo.length;
    if (!s) return;
    const o = JSON.parse(s);
    M.list = K.cleanMoves({ list: o.list }); M.sel = clamp(o.sel, -1, M.list.length - 1); M.key = o.key; M.tag = '';
    commit(); show();
  }

  /* ---------- che cosa si vede: una posa da modificare, la prova del movimento, o un punto qualsiasi del tempo ---------- */
  function show() {
    const mv = cur();
    if (mv) M.key = clamp(M.key, 0, mv.keys.length - 1);
    M.mode = 'edit'; M.drag = null;
    if (M.open) { actor.onDone = null; actor.clip = null; actor.edit = mv ? mv.keys[M.key].pose : K.idle(); }
    ui();
  }
  function play() {
    const mv = cur();
    if (!mv) return;
    if (M.mode === 'play') { show(); return; }
    M.mode = 'play'; M.handle = null;
    actor.play(mv, () => { if (M.open) show(); });
    ui();
  }
  function scrub(v) {
    const mv = cur();
    if (!mv) return;
    const t = v / 1000 * total(mv);
    M.mode = 'scrub'; M.handle = null;
    actor.onDone = null; actor.clip = null;
    actor.edit = K.sample(K.moveClip(K.idle(), mv), t);
    $('mvScrubOut').textContent = secs(t);
    $('mvPlay').textContent = 'Prova'; $('mvKey').hidden = true;
    for (const b of $('mvKeys').children) b.setAttribute('aria-pressed', 'false');
  }

  /* ---------- il pannello ---------- */
  function chip(box, text, data, pressed) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = text;
    for (const k in data) b.dataset[k] = data[k];
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    box.append(b);
    return b;
  }
  function ui() {
    const mv = cur(), key = keyOf(), list = $('mvList'), keys = $('mvKeys');
    list.textContent = '';
    M.list.forEach((m, i) => chip(list, m.name, { move: i }, i === M.sel));
    const room = M.list.length < MAX_MOVES;
    if (room) chip(list, '+ Nuovo', { move: 'new' }, M.choosing || !M.list.length);
    $('mvStart').hidden = !room || !(M.choosing || !M.list.length);       // la scelta «da dove partire» compare con «+ Nuovo», o da sola finché non c'è nessun movimento
    $('mvEdit').hidden = $('mvWhole').hidden = !mv;
    $('mvKey').hidden = !mv || M.mode !== 'edit';
    $('mvUndo').disabled = !M.undo.length;
    if (!mv) { $('mvIntro').textContent = 'Un movimento è fatto di poche pose chiave: le metti tu, e tutto quello che sta in mezzo lo disegna il motore. Parti da zero o da un esempio da cambiare come vuoi.'; return; }
    $('mvIntro').textContent = 'Trascina i pallini per mettere in posa il personaggio.';
    if (document.activeElement !== $('mvName')) $('mvName').value = mv.name;
    keys.textContent = '';
    mv.keys.forEach((k, i) => chip(keys, String(i + 1), { key: i }, M.mode === 'edit' && i === M.key));
    if (mv.keys.length < MAX_KEYS) chip(keys, '+ Posa', { key: 'new' });
    $('mvPlay').textContent = M.mode === 'play' ? 'Ferma' : 'Prova';
    $('mvDelKey').disabled = mv.keys.length < 2 || M.mode !== 'edit';
    if (M.mode !== 'scrub') { $('mvScrub').value = 0; $('mvScrubOut').textContent = secs(total(mv)); }
    $('mvBack').value = mv.back; $('mvBackOut').textContent = secs(mv.back);
    $('mvContact').checked = mv.contact !== false;
    if (!key || M.mode !== 'edit') return;
    $('mvKeyTitle').textContent = 'Posa ' + (M.key + 1);
    $('mvDt').value = key.dt; $('mvDtOut').textContent = secs(key.dt);
    $('mvTwist').value = Math.round(key.pose.twist * 100); $('mvTwistOut').textContent = String(Math.round(key.pose.twist * 100));
    for (const b of $('mvEase').children) b.setAttribute('aria-pressed', String(b.dataset.ease === key.ease));
    const hand = M.handle === 'handN' || M.handle === 'handF';
    $('mvElbow').hidden = !hand;
    const below = M.handle && M.under.length > 1 && M.under.indexOf(M.handle) >= 0 ? M.under[(M.under.indexOf(M.handle) + 1) % M.under.length] : '';
    $('mvPicked').textContent = M.handle ? 'Selezionato: ' + NAME[M.handle] + '.' + (below ? ' Tocca ancora nello stesso punto per passare a: ' + NAME[below] + '.' : '') : 'Tocca un pallino per selezionarlo.';
  }
  const eases = $('mvEase');
  for (const [id, text] of EASES) chip(eases, text, { ease: id }, false);
  const examples = $('mvExamples');
  chip(examples, 'Da zero', { example: '' });
  for (const name in EXAMPLES) chip(examples, name, { example: name });

  function fresh(name, src) {
    const taken = n => M.list.some(m => m.name === n);
    let n = name, i = 2;
    while (taken(n)) n = name + ' ' + i++;
    const keys = src ? src.keys.map(k => ({ pose: K.cleanPose(k[0]), dt: k[1], ease: k[2] })) : [{ pose: K.idle(), dt: 0.25, ease: 'io' }];
    return { id: 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), name: n, keys, back: src ? src.back : 0.35, contact: true };
  }
  function add(mv) {
    if (M.list.length >= MAX_MOVES) return;
    snap();
    M.list.push(mv); M.sel = M.list.length - 1; M.key = 0; M.handle = null; M.choosing = false;
    commit(); show();
  }
  $('mvList').addEventListener('click', e => {
    const b = e.target.closest('[data-move]');
    if (!b) return;
    if (b.dataset.move === 'new') { M.choosing = !M.choosing; ui(); return; }
    M.sel = Number(b.dataset.move); M.key = 0; M.handle = null; M.choosing = false; calmDelete(); say(''); show();
  });
  examples.addEventListener('click', e => {
    const b = e.target.closest('[data-example]');
    if (!b) return;
    const name = b.dataset.example;
    if (name && EXAMPLES[name]) { add(fresh(name, EXAMPLES[name])); say('Esempio aggiunto: premi «Prova», poi cambia le pose come vuoi.'); }
    else { add(fresh('Movimento', null)); say('Movimento nuovo: metti in posa il personaggio, poi aggiungi le altre pose con «+ Posa».'); }
  });
  $('mvKeys').addEventListener('click', e => {
    const b = e.target.closest('[data-key]'), mv = cur();
    if (!b || !mv) return;
    if (b.dataset.key === 'new') {
      if (mv.keys.length >= MAX_KEYS) return;
      snap();
      const at = M.mode === 'edit' ? M.key : mv.keys.length - 1, src = mv.keys[at];
      mv.keys.splice(at + 1, 0, { pose: K.cleanPose(src.pose), dt: 0.25, ease: 'io' });       // parte uguale alla posa prima: basta spostare quello che cambia
      M.key = at + 1; M.handle = null;
      commit(); say('Posa aggiunta: è uguale a quella prima, sposta quello che deve cambiare.');
    } else { M.key = Number(b.dataset.key); M.handle = null; say(''); }
    show();
  });
  $('mvName').addEventListener('input', e => {
    const mv = cur();
    if (!mv) return;
    snap('nome');
    mv.name = e.target.value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 20) || 'Movimento';
    commit();
    const b = $('mvList').children[M.sel];
    if (b) b.textContent = mv.name;
  });
  $('mvName').addEventListener('blur', e => { const mv = cur(); if (mv) e.target.value = mv.name; });
  $('mvPlay').addEventListener('click', play);
  $('mvUndo').addEventListener('click', undo);
  $('mvDelKey').addEventListener('click', () => {
    const mv = cur();
    if (!mv || mv.keys.length < 2 || M.mode !== 'edit') return;
    snap();
    mv.keys.splice(M.key, 1); M.key = Math.max(0, M.key - 1); M.handle = null;
    commit(); show();
  });
  $('mvScrub').addEventListener('input', e => scrub(Number(e.target.value)));
  $('mvDt').addEventListener('input', e => { const k = keyOf(); if (!k) return; snap('tempo'); k.dt = clamp(Number(e.target.value), 0.05, 2); $('mvDtOut').textContent = secs(k.dt); $('mvScrubOut').textContent = secs(total(cur())); commit(); });
  $('mvTwist').addEventListener('input', e => { const k = keyOf(); if (!k) return; snap('spalle'); k.pose.twist = clamp(Number(e.target.value) / 100, -1, 1); $('mvTwistOut').textContent = e.target.value; commit(); });
  eases.addEventListener('click', e => { const b = e.target.closest('[data-ease]'), k = keyOf(); if (!b || !k) return; snap(); k.ease = b.dataset.ease; commit(); ui(); });
  $('mvElbow').addEventListener('click', () => {
    const k = keyOf(), side = M.handle === 'handN' ? 'N' : M.handle === 'handF' ? 'F' : '';
    if (!k || !side) return;
    snap();
    const J = K.solve(k.pose, actor.x), a = K.armIK(J['sh' + side], J['wr' + side], !(k.pose['arm' + side][1] < 0));
    k.pose['arm' + side] = [norm(a[0]), norm(a[1])];
    commit();
  });
  $('mvRest').addEventListener('click', () => { const k = keyOf(); if (!k) return; snap(); Object.assign(k.pose, K.idle()); commit(); ui(); });
  $('mvBack').addEventListener('input', e => { const mv = cur(); if (!mv) return; snap('ritorno'); mv.back = clamp(Number(e.target.value), 0.1, 2); $('mvBackOut').textContent = secs(mv.back); if (M.mode !== 'scrub') $('mvScrubOut').textContent = secs(total(mv)); commit(); });
  $('mvContact').addEventListener('change', e => { const mv = cur(); if (!mv) return; snap(); mv.contact = e.target.checked; commit(); });
  $('mvBoxes').addEventListener('click', () => cast.home(actor.x, 1));
  // elimina: il primo tocco chiede conferma, il secondo esegue
  const delBtn = $('mvDelete'), delText = delBtn.textContent;
  let armed = 0;
  const calmDelete = () => { clearTimeout(armed); armed = 0; delBtn.textContent = delText; };
  delBtn.addEventListener('click', () => {
    if (!cur()) return;
    if (!armed) { delBtn.textContent = 'Confermi? Si può annullare'; armed = setTimeout(calmDelete, 5000); return; }
    calmDelete(); snap();
    M.list.splice(M.sel, 1); M.sel = Math.min(M.sel, M.list.length - 1); M.key = 0; M.handle = null;
    commit(); say('Movimento eliminato.'); show();
  });

  /* ---------- i pallini sulla scena ---------- */
  const spots = J => ({ head: [J.neck[0] + 0.27 * Math.sin(J.aH), J.neck[1] + 0.27 * Math.cos(J.aH)], neck: J.neck, chest: J.chest, pel: J.pel, handN: J.wrN, handF: J.wrF, footN: J.anN, footF: J.anF });
  /* Sposta una giuntura della posa verso il punto T (metri, sul piano del personaggio). */
  function pull(P, id, T) {
    const X0 = actor.x, J = K.solve(P, X0), side = id.slice(-1);
    if (id === 'pel') P.hip = [clamp(T[0] - X0, -0.9, 0.9), clamp(T[1], 0.28, 1.7)];
    else if (id === 'chest') P.spine = clamp(Math.atan2(T[0] - J.pel[0], T[1] - J.pel[1]) * DEG, -85, 85);
    else if (id === 'neck') P.chest = clamp(norm(Math.atan2(T[0] - J.chest[0], T[1] - J.chest[1]) * DEG - P.spine), -60, 60);
    else if (id === 'head') P.head = clamp(norm(Math.atan2(T[0] - J.neck[0], T[1] - J.neck[1]) * DEG - P.spine - P.chest), -75, 75);
    else if (id === 'handN' || id === 'handF') { const a = K.armIK(J['sh' + side], T, P['arm' + side][1] < 0); P['arm' + side] = [norm(a[0]), norm(a[1])]; }   // il gomito resta piegato dalla parte in cui era
    else if (id === 'footN' || id === 'footF') P['foot' + side] = [clamp(T[0] - X0, -1.3, 1.3), clamp(T[1], 0.07, 1.7)];
  }
  /* Tocco sulla scena: restituisce true se l'officina lo ha usato. */
  function down(e) {
    if (!M.open) return false;
    if (e.pointerType === 'mouse' && e.button !== 0) return true;
    const mv = cur();
    if (!mv) return true;
    if (M.mode !== 'edit') { show(); return true; }                  // un tocco ferma la prova e riporta alla posa
    if (M.drag || !actor.live) return true;
    const S = spots(actor.live), reach = e.pointerType === 'mouse' ? 20 : 32, near = [];
    for (let i = 0; i < HANDLES.length; i++) { const id = HANDLES[i][0], p = ctx.toScreen(S[id]), d = Math.hypot(p[0] - e.clientX, p[1] - e.clientY); if (d <= reach) near.push([id, d - i * 0.01]); }   // a parità vince quello più vicino a chi guarda
    near.sort((a, b) => a[1] - b[1]);
    const ids = near.map(n => n[0]), was = M.handle;
    // se il pallino già selezionato è lì sotto si prende quello, anche se un altro è più vicino: così si può scegliere tra pallini sovrapposti
    const best = ids.indexOf(was) >= 0 ? was : ids[0] || null;
    M.handle = best; M.under = ids;
    if (best) {
      const w = ctx.toWorld(e.clientX, e.clientY);
      M.drag = { id: best, pointer: e.pointerId, off: [w[0] - S[best][0], w[1] - S[best][1]], moved: false, again: best === was };
    }
    ui();
    return true;
  }
  function move(e) {
    const d = M.drag;
    if (!M.open) return false;
    if (!d || d.pointer !== e.pointerId) return true;
    const k = keyOf();
    if (!k) return true;
    if (!d.moved) { d.moved = true; snap(); }
    const w = ctx.toWorld(e.clientX, e.clientY);
    pull(k.pose, d.id, [w[0] - d.off[0], w[1] - d.off[1]]);
    return true;
  }
  function up(e) {
    const d = M.drag;
    if (!M.open) return false;
    if (!d || d.pointer !== e.pointerId) return true;
    M.drag = null;
    if (d.moved) commit();
    else if (d.again && M.under.length > 1) { M.handle = M.under[(M.under.indexOf(d.id) + 1) % M.under.length]; ui(); }   // un secondo tocco sullo stesso punto passa al pallino che sta sotto
    return true;
  }
  /* Disegna lo scheletro e i pallini sopra la scena (g è la tela trasparente che copre tutto lo schermo). */
  function draw(g, dpr) {
    const mv = cur();
    if (!M.open || !actor.live || !mv || M.mode !== 'edit') return;      // durante la prova e lo scorrimento si guarda il personaggio, senza niente sopra
    const r = ctx.origin(), P = p => { const s = ctx.toScreen(p); return [(s[0] - r[0]) * dpr, (s[1] - r[1]) * dpr]; };
    const bones = J => [[J.pel, J.chest], [J.chest, J.neck], [J.shN, J.elN], [J.elN, J.wrN], [J.shF, J.elF], [J.elF, J.wrF], [J.hpN, J.knN], [J.knN, J.anN], [J.hpF, J.knF], [J.knF, J.anF]];
    const lines = (J, col, lw, dash) => {
      g.beginPath();
      for (const [a, b] of bones(J)) { const p = P(a), q = P(b); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); }
      const n = P(J.neck), h = P(spots(J).head);
      g.moveTo(n[0], n[1]); g.lineTo(h[0], h[1]);
      g.setLineDash(dash ? [7 * dpr, 6 * dpr] : []);
      g.strokeStyle = 'rgba(6,8,24,.6)'; g.lineWidth = (lw + 2.4) * dpr; g.stroke();       // un bordo scuro sotto, perché si legga anche sopra una scena chiara
      g.strokeStyle = col; g.lineWidth = lw * dpr; g.stroke();
    };
    g.lineCap = 'round';
    // la posa di prima, tratteggiata, per vedere da dove si parte
    lines(K.solve(M.key > 0 ? mv.keys[M.key - 1].pose : K.idle(), actor.x), 'rgba(255,255,255,.78)', 1.6, true);
    const J = actor.live;
    lines(J, 'rgba(86,224,255,.9)', 2.4, false);
    g.setLineDash([]);
    const S = spots(J);
    for (const [id, , side] of HANDLES) {
      const p = P(S[id]), on = id === M.handle, R = (on ? 12 : 9) * dpr;
      g.beginPath(); g.arc(p[0], p[1], R, 0, 7);
      g.fillStyle = on ? '#ff5fa8' : side === 'f' ? 'rgba(150,140,220,.85)' : side === 'n' ? '#ffffff' : '#56e0ff';
      g.fill();
      g.lineWidth = 2 * dpr; g.strokeStyle = '#0b0e22'; g.stroke();
      if (on) { g.beginPath(); g.arc(p[0], p[1], R + 5 * dpr, 0, 7); g.strokeStyle = 'rgba(255,95,168,.7)'; g.lineWidth = 2 * dpr; g.stroke(); }
    }
  }

  /* ---------- apertura e chiusura ---------- */
  // dove tenere il personaggio sullo schermo mentre si lavora: al centro dello spazio lasciato libero dal pannello
  function measure() {
    if (panel.hidden) return;
    const r = panel.getBoundingClientRect(), w = window.innerWidth, h = window.innerHeight;
    // fx: centro dello spazio libero, fw: quanto è largo (frazioni della larghezza); y0, y1: da dove a dove in altezza
    M.frame = r.width > w * 0.9 ? { fx: 0.5, fw: 1, y0: 0.11, y1: clamp(r.top / h - 0.03, 0.3, 0.96) } : { fx: clamp(r.left / w / 2, 0.22, 0.5), fw: clamp(r.left / w, 0.3, 1), y0: 0.1, y1: 0.95 };
  }
  function open() {
    if (M.open) return;
    M.open = true; M.choosing = false;
    panel.hidden = false;
    document.body.classList.add('pose-open');
    if (M.sel < 0 && M.list.length) M.sel = 0;
    M.key = 0; M.handle = null;
    measure();
    ctx.onOpen(true);
    actor.rest(); actor.dir = actor.face = 1;        // qui si lavora sempre con il personaggio rivolto a destra
    cast.home(actor.x, 1);                           // e con le scatole davanti, dovunque fosse arrivato camminando
    show(); say(M.note);
    $('mvClose').focus({ preventScroll: true });
  }
  function close() {
    if (!M.open) return;
    M.open = false; M.drag = null;
    panel.hidden = true;
    document.body.classList.remove('pose-open');
    calmDelete();
    actor.edit = null; actor.rest();
    ctx.onOpen(false);
  }
  $('mvClose').addEventListener('click', close);
  window.addEventListener('resize', measure);
  if (window.ResizeObserver) new ResizeObserver(measure).observe(panel);

  /* Quello che l'archivio contiene (all'apertura della pagina, o quando cambia da un altro dispositivo). */
  function remote(raw) {
    if (M.drag) return;
    const list = K.cleanMoves(raw);
    if (PR.canon(list) === PR.canon(M.list)) return;
    const id = cur() && cur().id;
    M.list = list; M.undo.length = 0; M.tag = '';
    M.sel = list.findIndex(m => m.id === id);
    if (M.sel < 0) { M.sel = M.open && list.length ? 0 : -1; M.key = 0; }
    M.handle = null;
    ctx.onMoves(M.list);
    if (M.open) show();
  }
  PR.open('mosse', { apply: remote, ids: () => [] });
  PR.on(() => { if (M.open) say(M.note); });

  return { open, close, down, move, up, draw, isOpen: () => M.open, frame: () => M.frame, state: M, examples: EXAMPLES };
}
global.Mosse = { setup };
})(window);
