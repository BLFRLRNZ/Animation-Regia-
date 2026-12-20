/* Animation Regia · il progetto e la linea del tempo.
   Un progetto ha scene (uno sfondo dipinto con il suo pavimento), personaggi (le viste disegnate con lo scheletro) e sequenze.
   Una sequenza mette un personaggio in una scena e ha tre piste sulla linea del tempo:
   - le azioni del personaggio, una dopo l'altra: cammina fino a un punto, si volta, aspetta;
   - le inquadrature della camera, una dopo l'altra: segue il personaggio oppure sta fissa su un punto della scena;
   - le battute, cioè i sottotitoli, ognuna col suo momento.
   Qui tutto è un calcolo: dato un istante si sa dov'è il personaggio, com'è rivolto, a che punto del passo, e che cosa inquadra
   la camera. Per questo la linea del tempo si può scorrere avanti e indietro. */
(function (global) {
'use strict';
const VH = 1080;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const copia = v => JSON.parse(JSON.stringify(v));
const uid = p => p + Date.now().toString(36).slice(-4) + Math.random().toString(36).slice(2, 6);
const num = (v, d, a, b) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
const txt = (v, d, n) => (typeof v === 'string' && v.trim() ? v.slice(0, n || 60) : d);

/* Le andature: lunghezza del passo in metri e passi al secondo. */
const ANDATURE = {
  passeggiata: { nome: 'Passeggiata lenta', passo: 0.24, passi: 1.1 },
  normale: { nome: 'Passo normale', passo: 0.3, passi: 1.7 },
  svelta: { nome: 'Passo svelto', passo: 0.34, passi: 2.3 }
};
/* Com'è rivolto il personaggio, in giro: ogni verso usa una vista della tavola, dritta o specchiata. */
const VERSI = [
  { id: 'fronte', nome: 'Verso di te', vista: 'fronte', specchio: false, ang: 0 },
  { id: 'tq-destra', nome: 'Di tre quarti, verso destra', vista: 'tre_quarti', specchio: false, ang: 45 },
  { id: 'destra', nome: 'Di profilo, verso destra', vista: 'profilo', specchio: false, ang: 90 },
  { id: 'spalle', nome: 'Di spalle', vista: 'dietro', specchio: false, ang: 180 },
  { id: 'sinistra', nome: 'Di profilo, verso sinistra', vista: 'profilo', specchio: true, ang: 270 },
  { id: 'tq-sinistra', nome: 'Di tre quarti, verso sinistra', vista: 'tre_quarti', specchio: true, ang: 315 }
];
const VERSO = {}; VERSI.forEach(v => { VERSO[v.id] = v; });
/* Quanto del personaggio prende l'inquadratura che lo segue: metri inquadrati, altezza del centro, quanta parte del quadro. */
const TAGLI = {
  intera: { nome: 'Figura intera', alto: 1.95, centro: 0.9, riempie: 0.92 },
  busto: { nome: 'Mezzo busto', alto: 1.1, centro: 1.24, riempie: 1 },
  viso: { nome: 'Primo piano', alto: 0.52, centro: 1.5, riempie: 1 }
};
const PAV_STRADA = { oriz: 0.592, fuga: 0.681, altezza: 1.2, prosp: 0.89, sole: [0.86, 0.02],
  area: [[0, 1], [0, 0.9], [0.33, 0.77], [0.6, 0.63], [0.665, 0.6], [0.7, 0.6], [0.78, 0.68], [0.86, 0.77], [0.92, 0.9], [0.94, 1]] };
const PAV_NUOVO = { oriz: 0.55, fuga: 0.5, altezza: 1.2, prosp: 0.9, sole: [0.8, 0.05], area: [] };

/* ---------- il progetto di partenza: la ragazza in kimono nella strada dei ciliegi ---------- */
function iniziale() {
  return {
    v: 1, nome: 'Il mio anime',
    scene: [{ id: 'strada', nome: 'La strada dei ciliegi', sfondo: { file: 'tavola/scena.png' }, pav: copia(PAV_STRADA), luce: true, petali: true, brezza: 1 }],
    personaggi: [{ id: 'kimono', nome: 'La ragazza in kimono', rig: 'tavola/rig.json', piatto: true, lato: 1, su: 1, stoffa: true,
      posa: { dietro: { braccioS: 6, braccioD: -6, avambraccioS: 2, avambraccioD: -2 } } },
      { id: 'lab', nome: 'Il samurai', tipo: 'manichino' }],
    sequenze: [
      { id: 'passeggiata', nome: 'Passeggiata verso la pagoda', scena: 'strada',
        attore: { personaggio: 'kimono', inizio: { u: 0.641, v: 0.97, verso: 'spalle' },
          azioni: [{ id: 'a1', tipo: 'cammina', u: 0.6675, v: 0.72, andatura: 'passeggiata', verso: 'auto' }] },
        camera: [
          { id: 'c1', tipo: 'segue', taglio: 'busto', u: 0.5, v: 0.5, z: 1, dur: 3, passaggio: 'stacco', tempo: 1.5 },
          { id: 'c2', tipo: 'fissa', taglio: 'intera', u: 0.6, v: 0.5, z: 1, dur: 6, passaggio: 'morbido', tempo: 5 }],
        battute: [] },
      { id: 'volta', nome: 'Cammina e si volta', scena: 'strada',
        attore: { personaggio: 'kimono', inizio: { u: 0.25, v: 0.948, verso: 'destra' },
          azioni: [
            { id: 'a1', tipo: 'cammina', u: 0.47, v: 0.948, andatura: 'normale', verso: 'auto' },
            { id: 'a2', tipo: 'gira', verso: 'fronte', dur: 0.9 },
            { id: 'a3', tipo: 'aspetta', dur: 3.5 }] },
        camera: [
          { id: 'c1', tipo: 'fissa', taglio: 'intera', u: 0.45, v: 0.5, z: 1, dur: 4.6, passaggio: 'stacco', tempo: 1.5 },
          { id: 'c2', tipo: 'segue', taglio: 'viso', u: 0.5, v: 0.5, z: 1, dur: 3, passaggio: 'morbido', tempo: 2.6 }],
        battute: [{ id: 'b1', t: 6.4, dur: 2.2, testo: 'Eccoti, finalmente.' }] }
    ],
    attiva: 'passeggiata'
  };
}

/* ---------- controllo dei dati: quello che arriva dal salvataggio torna sempre un progetto intero ---------- */
function pavimento(p, d) {
  p = p && typeof p === 'object' ? p : {};
  const coppia = (c, a) => (Array.isArray(c) && c.length === 2 && c.every(x => typeof x === 'number' && isFinite(x)) ? [clamp(c[0], -1, 2), clamp(c[1], -1, 2)] : a);
  return { oriz: num(p.oriz, d.oriz, 0.05, 0.95), fuga: num(p.fuga, d.fuga, -0.5, 1.5), altezza: num(p.altezza, d.altezza, 0.2, 5), prosp: num(p.prosp, d.prosp, 0.2, 3),
    sole: coppia(p.sole, d.sole.slice()), area: Array.isArray(p.area) ? p.area.map(c => coppia(c, null)).filter(Boolean).slice(0, 40) : copia(d.area) };
}
function normalizza(raw) {
  const base = iniziale();
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.scene) || !Array.isArray(raw.sequenze)) return base;
  const P = { v: 1, nome: txt(raw.nome, base.nome, 60), scene: [], personaggi: [], sequenze: [], attiva: '' };
  const idOk = v => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
  for (const s of raw.scene.slice(0, 30)) {
    if (!s || !idOk(s.id) || P.scene.some(x => x.id === s.id)) continue;
    const f = s.sfondo || {};
    let sfondo = { manca: true };
    if (typeof f.file === 'string' && /^[\w./-]{1,120}$/.test(f.file) && f.file.indexOf('..') < 0) sfondo = { file: f.file };
    else if (typeof f.a === 'string' && /^[\w.~:@+-]{1,200}$/.test(f.a)) sfondo = { a: f.a };
    else if (typeof f.locale === 'string') sfondo = { locale: f.locale };
    P.scene.push({ id: s.id, nome: txt(s.nome, 'Scena', 60), sfondo, pav: pavimento(s.pav, PAV_NUOVO), luce: !!s.luce, petali: !!s.petali, brezza: num(s.brezza, 1, 0, 2.5) });
  }
  if (!P.scene.length) P.scene = base.scene;
  // i personaggi: per ora quelli preparati con il loro scheletro; dal salvataggio tornano solo le regolazioni
  for (const b of base.personaggi) {
    const s = (Array.isArray(raw.personaggi) ? raw.personaggi : []).find(x => x && x.id === b.id) || {};
    P.personaggi.push(Object.assign({}, b, { nome: txt(s.nome, b.nome, 60), piatto: s.piatto === undefined ? b.piatto : !!s.piatto, lato: num(s.lato, b.lato, 0, 3), su: num(s.su, b.su, 0, 2.5), stoffa: s.stoffa === undefined ? b.stoffa : !!s.stoffa }));
  }
  const versoOk = (v, d) => (VERSO[v] ? v : d);
  for (const q of raw.sequenze.slice(0, 60)) {
    if (!q || !idOk(q.id) || P.sequenze.some(x => x.id === q.id)) continue;
    const at = q.attore || {}, ini = at.inizio || {};
    const S = { id: q.id, nome: txt(q.nome, 'Sequenza', 60), scena: P.scene.some(x => x.id === q.scena) ? q.scena : P.scene[0].id,
      attore: { personaggio: P.personaggi.some(x => x.id === at.personaggio) ? at.personaggio : P.personaggi[0].id,
        inizio: { u: num(ini.u, 0.5, -0.5, 1.5), v: num(ini.v, 0.9, 0, 2), verso: versoOk(ini.verso, 'fronte') }, azioni: [] },
      camera: [], battute: [] };
    for (const a of (Array.isArray(at.azioni) ? at.azioni : []).slice(0, 80)) {
      if (!a || !idOk(a.id) || S.attore.azioni.some(x => x.id === a.id)) continue;
      if (a.tipo === 'cammina') S.attore.azioni.push({ id: a.id, tipo: 'cammina', u: num(a.u, 0.5, -0.5, 1.5), v: num(a.v, 0.9, 0, 2), andatura: ANDATURE[a.andatura] ? a.andatura : 'passeggiata', verso: a.verso === 'auto' ? 'auto' : versoOk(a.verso, 'auto') });
      else if (a.tipo === 'gira') S.attore.azioni.push({ id: a.id, tipo: 'gira', verso: versoOk(a.verso, 'fronte'), dur: num(a.dur, 0.9, 0.2, 6) });
      else if (a.tipo === 'aspetta') S.attore.azioni.push({ id: a.id, tipo: 'aspetta', dur: num(a.dur, 2, 0.2, 60) });
    }
    for (const c of (Array.isArray(q.camera) ? q.camera : []).slice(0, 60)) {
      if (!c || !idOk(c.id) || S.camera.some(x => x.id === c.id)) continue;
      S.camera.push({ id: c.id, tipo: c.tipo === 'fissa' ? 'fissa' : 'segue', taglio: TAGLI[c.taglio] ? c.taglio : 'intera', u: num(c.u, 0.5, -0.5, 1.5), v: num(c.v, 0.5, -0.5, 1.5), z: num(c.z, 1, 0.2, 8),
        dur: num(c.dur, 3, 0.3, 120), passaggio: c.passaggio === 'morbido' ? 'morbido' : 'stacco', tempo: num(c.tempo, 1.5, 0.1, 30) });
    }
    if (!S.camera.length) S.camera.push({ id: uid('c'), tipo: 'segue', taglio: 'intera', u: 0.5, v: 0.5, z: 1, dur: 3, passaggio: 'stacco', tempo: 1.5 });
    for (const b of (Array.isArray(q.battute) ? q.battute : []).slice(0, 120)) {
      if (!b || !idOk(b.id) || S.battute.some(x => x.id === b.id)) continue;
      S.battute.push({ id: b.id, t: num(b.t, 0, 0, 3600), dur: num(b.dur, 2.5, 0.3, 60), testo: typeof b.testo === 'string' ? b.testo.slice(0, 240) : '' });
    }
    P.sequenze.push(S);
  }
  if (!P.sequenze.length) P.sequenze = base.sequenze.map(s => Object.assign(s, { scena: P.scene[0].id }));
  P.attiva = P.sequenze.some(x => x.id === raw.attiva) ? raw.attiva : P.sequenze[0].id;
  return P;
}

/* ---------- il personaggio nel tempo ---------- */
/* Da che parte gira per passare da un verso all'altro: i versi di mezzo, per la via più corta. */
function giro(da, a) {
  const i = VERSI.findIndex(v => v.id === da), j = VERSI.findIndex(v => v.id === a), n = VERSI.length, out = [];
  if (i < 0 || j < 0 || i === j) return out;
  const diff = ((VERSI[j].ang - VERSI[i].ang) % 360 + 360) % 360, passo = diff <= 180 ? 1 : -1;
  for (let k = i; k !== j;) { k = (k + passo + n) % n; out.push(VERSI[k].id); }
  return out;
}
/* Come la si vede camminando in una direzione del pavimento (dx di lato, dz in profondità). */
const versoDi = (dx, dz) => (Math.abs(dz) > Math.abs(dx) ? (dz > 0 ? 'spalle' : 'fronte') : (dx >= 0 ? 'destra' : 'sinistra'));

/* Il piano delle azioni: per ognuna quando comincia e finisce, da dove a dove, con che passo.
   suolo(u, v) dà il punto del pavimento (metri: di lato, in profondità) sotto un punto del dipinto. */
function piano(seq, suolo) {
  const at = seq.attore, p0 = suolo(at.inizio.u, at.inizio.v), tratti = [];
  let pos = p0, verso = at.inizio.verso, t = 0, ph = 0.04;                 // 0,04: i due piedi a terra
  for (const a of at.azioni) {
    const tr = { id: a.id, tipo: a.tipo, t0: t, da: pos, a: pos, verso0: verso, verso, ph0: ph };
    if (a.tipo === 'cammina') {
      const q = suolo(a.u, a.v), D = Math.hypot(q[0] - pos[0], q[1] - pos[1]), and = ANDATURE[a.andatura] || ANDATURE.passeggiata, v = and.passo * and.passi;
      let ta = 0.7, td = 0.6;                                                // parte e si ferma senza scatti
      if (D / v < (ta + td) / 2) ta = td = D / v;
      Object.assign(tr, { a: q, D, v, ta, td, dur: Math.max(0.05, D / v + (ta + td) / 2), passi: Math.max(1, Math.round(D / and.passo)) });
      tr.passo = D / tr.passi;                                               // il passo si adatta, così arriva con i piedi uniti
      tr.verso = a.verso && a.verso !== 'auto' ? a.verso : (D > 0.02 ? versoDi(q[0] - pos[0], q[1] - pos[1]) : verso);
      pos = q; verso = tr.verso; ph += tr.passi / 2;
    } else if (a.tipo === 'gira') { tr.dur = a.dur; tr.giro = giro(verso, a.verso); tr.verso = verso = a.verso; }
    else tr.dur = a.dur;
    t += tr.dur; tr.t1 = t; tr.ph1 = ph;
    tratti.push(tr);
  }
  return { tratti, fine: t, p0, verso0: at.inizio.verso };
}
/* Il personaggio in un istante: dove sta (X di lato, Z in profondità), com'è rivolto, fase e forza del passo. */
function stato(pn, t) {
  let s = { X: pn.p0[0], Z: pn.p0[1], verso: pn.verso0, ph: 0.04, w: 0, passo: 0.27, i: -1 };
  for (let i = 0; i < pn.tratti.length; i++) {
    const tr = pn.tratti[i];
    if (t >= tr.t1) { s = { X: tr.a[0], Z: tr.a[1], verso: tr.verso, ph: tr.ph1, w: 0, passo: tr.passo || s.passo, i }; continue; }
    const tau = Math.max(0, t - tr.t0);
    if (tr.tipo === 'cammina') {
      const T = tr.dur, ta = tr.ta, td = tr.td, v = tr.v, D = tr.D;
      const d = tau < ta ? v * tau * tau / (2 * ta) : tau > T - td ? D - v * (T - tau) * (T - tau) / (2 * td) : v * ta / 2 + v * (tau - ta);
      const k = D > 1e-6 ? clamp(d / D, 0, 1) : 1;
      return { X: tr.da[0] + (tr.a[0] - tr.da[0]) * k, Z: tr.da[1] + (tr.a[1] - tr.da[1]) * k, verso: tr.verso, ph: tr.ph0 + k * tr.passi / 2,
        w: Math.min(smooth(tau / 0.5), smooth((T - tau) / 0.45)), passo: tr.passo, i };
    }
    if (tr.tipo === 'gira') {
      const n = tr.giro.length;
      let verso = tr.verso0;
      for (let j = 0; j < n; j++) if (tau >= (j + 0.5) / n * tr.dur) verso = tr.giro[j];
      // per chi sa girarsi davvero (il personaggio sul manichino): l'angolo, che passa liscio da un verso al successivo
      const A = [tr.verso0].concat(tr.giro).map(v => (VERSO[v] || VERSO.fronte).ang), pos = clamp(tau / tr.dur, 0, 1) * n, j = Math.min(n - 1, Math.floor(pos));
      const gradi = (A[j] + (((A[j + 1] - A[j] + 540) % 360) - 180) * smooth(pos - j) + 360) % 360;
      return { X: tr.da[0], Z: tr.da[1], verso, gradi, ph: tr.ph0, w: 0, passo: s.passo, i };
    }
    return { X: tr.da[0], Z: tr.da[1], verso: tr.verso0, ph: tr.ph0, w: 0, passo: s.passo, i };
  }
  return s;
}

/* ---------- la camera nel tempo ---------- */
/* Quando comincia e finisce ogni inquadratura; l'ultima dura fino alla fine della sequenza. */
function tempiCamera(seq, fine) {
  const out = [];
  let t = 0;
  seq.camera.forEach((c, i) => { const t1 = i === seq.camera.length - 1 ? Math.max(fine, t + c.dur) : t + c.dur; out.push({ id: c.id, t0: t, t1 }); t = t1; });
  return out;
}
/* Quello che un'inquadratura chiede in un istante: { zoom, tx, ty } nelle coordinate di base del palco.
   G = { W, H (orizzonte), E (altezza camera), F (focale), ib(u, v) } è la geometria della scena. */
function bersaglio(c, st, G) {
  if (c.tipo === 'segue') {
    const s = G.F / Math.max(0.3, st.Z), T = TAGLI[c.taglio] || TAGLI.intera;
    return { zoom: clamp(VH * T.riempie / (T.alto * s), 0.2, 5), tx: G.W / 2 + st.X * s, ty: G.H + (G.E - T.centro) * s };
  }
  const p = G.ib(c.u, c.v);
  return { zoom: c.z, tx: p[0], ty: p[1] };
}
function camera(seq, t, G, st) {
  const C = seq.camera;
  if (!C.length) return { zoom: 1, tx: G.W / 2, ty: VH / 2, i: -1 };
  let t0 = 0, i = 0;
  for (; i < C.length - 1; i++) { if (t < t0 + C[i].dur) break; t0 += C[i].dur; }
  const c = C[i], q = bersaglio(c, st, G);
  q.i = i;
  if (i > 0 && c.passaggio === 'morbido') {
    const k = smooth((t - t0) / Math.max(0.05, c.tempo));
    if (k < 1) { const p = bersaglio(C[i - 1], st, G); return { zoom: Math.exp(Math.log(p.zoom) * (1 - k) + Math.log(q.zoom) * k), tx: p.tx + (q.tx - p.tx) * k, ty: p.ty + (q.ty - p.ty) * k, i }; }
  }
  return q;
}
/* Quanto dura la sequenza: finché c'è un'azione, un'inquadratura o una battuta. */
function durata(seq, pn) {
  let d = Math.max(1, pn.fine, seq.camera.reduce((a, c) => a + c.dur, 0));
  for (const b of seq.battute) d = Math.max(d, b.t + b.dur);
  return d;
}
/* La battuta da mostrare in un istante (l'ultima cominciata). */
function battuta(seq, t) {
  let out = null;
  for (const b of seq.battute) if (t >= b.t && t < b.t + b.dur && (!out || b.t >= out.t)) out = b;
  return out;
}

global.StudioModello = { VH, ANDATURE, VERSI, VERSO, TAGLI, PAV_NUOVO, PAV_STRADA, iniziale, normalizza, piano, stato, tempiCamera, bersaglio, camera, durata, battuta, copia, uid, clamp, smooth };
})(window);
