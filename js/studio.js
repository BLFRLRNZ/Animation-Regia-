/* Animation Regia · il tavolo di lavoro.
   Tre aree: Sequenza (anteprima, linea del tempo, proprietà del blocco scelto), Scene (sfondo, pavimento, luce, atmosfera),
   Personaggi (viste, disegno, camminata, stoffa). Il progetto si salva da solo; Annulla e Ripeti tornano indietro e avanti.
   Il progetto e i calcoli stanno in studio-modello.js, il disegno della scena in studio-palco.js: qui ci sono solo i comandi. */
(function () {
'use strict';
const MD = window.StudioModello, PR = window.Progetto, clamp = MD.clamp, VH = MD.VH;
const $ = id => document.getElementById(id);
const el = (tag, at, ...figli) => {
  const e = document.createElement(tag);
  for (const k in at || {}) {
    const v = at[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = true; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of figli.flat(3)) if (f != null && f !== false) e.append(f);
  return e;
};
const secondi = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + ' s';
const percento = v => Math.round(v * 100) + '%';
const orario = v => { v = Math.max(0, v); const m = Math.floor(v / 60), s = v - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1).replace('.', ','); };

/* ---------- lo stato del tavolo ---------- */
const CHIAVE = 'animation-regia.progetto', CHIAVE_GUIDA = 'animation-regia.guida';
let P = MD.iniziale();
let area = 'sequenza', sel = null, t = 0, suona = false, ciclo = false, insieme = false;
let scenaSel = '', persSel = '', pavAttivo = false, zonaAttiva = false, camScena = null;
let palco = null, pronto = false, montato = '', turno = 0, salto = true, sporco = true;
let pn = null, D = 1, tc = [], camSeq = null, camVera = null, statoOra = null, maniglie = [];
let pps = 40, zoomT = 1;
const X0 = 84;                                                          // dove comincia il tempo zero sulla linea del tempo
const prova = { verso: 'fronte', cammina: false, w: 0, ph: 0.04, u: 0.6, v: 0.86 };
const seq = () => P.sequenze.find(s => s.id === P.attiva) || P.sequenze[0];
const scenaDi = id => P.scene.find(s => s.id === id) || P.scene[0];
const persDi = id => P.personaggi.find(p => p.id === id) || P.personaggi[0];
const azioneDi = id => seq().attore.azioni.find(a => a.id === id);
const cameraDi = id => seq().camera.find(c => c.id === id);
const battutaDi = id => seq().battute.find(b => b.id === id);
const avviso = (s, ms) => { const a = $('avviso'); a.textContent = s || ''; a.hidden = !s; clearTimeout(avviso.t); if (s && ms) avviso.t = setTimeout(() => { a.hidden = true; }, ms); };

/* ---------- salvataggio, Annulla e Ripeti ---------- */
let storia = [], passoStoria = 0;
function fissa() {                                                     // da chiamare dopo ogni modifica finita
  const j = JSON.stringify(P);
  if (j !== storia[passoStoria]) { storia = storia.slice(0, passoStoria + 1); storia.push(j); if (storia.length > 120) storia.shift(); passoStoria = storia.length - 1; }
  try { localStorage.setItem(CHIAVE, j); } catch (e) { /* resta in questa visita */ }
  PR.save('studio', P);
  barra();
}
function tornaA(passo) {
  passoStoria = passo;
  P = MD.normalizza(JSON.parse(storia[passoStoria]));
  try { localStorage.setItem(CHIAVE, storia[passoStoria]); } catch (e) { /* niente */ }
  PR.save('studio', P);
  montato = ''; tutto();
}
function selValida() {
  if (!P.scene.some(s => s.id === scenaSel)) scenaSel = seq().scena;
  if (!P.personaggi.some(p => p.id === persSel)) persSel = P.personaggi[0].id;
  if (!sel) return;
  if (sel.tipo === 'azione' && !azioneDi(sel.id)) sel = null;
  else if (sel.tipo === 'camera' && !cameraDi(sel.id)) sel = null;
  else if (sel.tipo === 'battuta' && !battutaDi(sel.id)) sel = null;
}
function barra() {
  const nelLab = area === 'laboratorio';                                // nel laboratorio annulla e ripeti non valgono: lì ogni cosa si salva da sé
  $('btnAnnulla').disabled = nelLab || passoStoria <= 0; $('btnRipeti').disabled = nelLab || passoStoria >= storia.length - 1;
  if (document.activeElement !== $('nomeProgetto')) $('nomeProgetto').value = P.nome;
  const m = PR.st.msg, s = $('salva');
  let locale = false; try { locale = localStorage.getItem(CHIAVE) !== null; } catch (e) { locale = false; }
  const testi = { attesa: 'Riprendo il progetto…', lento: 'Salvataggio lento', attivo: 'Salvato', 'in corso': 'Salvo…', fermo: 'Aspetto il collegamento',
    locale: locale ? 'Salvato su questo dispositivo' : 'Salvataggio su questo dispositivo', 'sola lettura': 'Sola lettura', pieno: 'Spazio pieno', riprovo: 'Riprovo a salvare…', errore: 'Non salvato', conflitto: 'Riapri la pagina' };
  s.textContent = testi[m] || ''; s.title = PR.label();
  s.dataset.stato = m === 'attivo' || m === 'locale' ? 'ok' : m === 'attesa' || m === 'in corso' ? '' : 'no';
}

/* ---------- mettere in scena quello che serve all'area di lavoro ---------- */
async function rimonta() {
  const mio = ++turno;
  if (area === 'laboratorio') { apriLab(); return; }
  let sc = null, pe;
  if (area === 'sequenza') { const s = seq(); sc = scenaDi(s.scena); pe = persDi(s.attore.personaggio); }
  else if (area === 'scene') { sc = scenaDi(scenaSel); pe = P.personaggi[0]; }
  else pe = persDi(persSel);
  const chiave = (sc ? sc.id + '|' + JSON.stringify(sc.sfondo) : 'neutro') + '|' + pe.id;
  if (chiave === montato && pronto) { salto = true; sporco = true; return; }
  pronto = false; avviso('Preparo la scena…');
  try {
    await palco.caricaPersonaggio(pe, (a, b) => { if (mio === turno) avviso(`Carico i disegni… ${a} di ${b}`); });
    if (pe.tipo === 'manichino') { await apriLab(); if (mio !== turno) return; if (mio === turno) avviso('Preparo la scena…'); }
    const sf = sc ? await palco.sfondo(sc, PR.urlOf) : palco.neutro();
    if (mio !== turno) return;
    palco.monta(sc, sf, pe);
    montato = chiave; pronto = true; salto = true; sporco = true; camScena = null;
    avviso(sf.manca ? 'L\'immagine di questa scena non è stata salvata: caricala di nuovo dalle proprietà.'
      : pe.tipo === 'manichino' && !(lab && lab.vestito()) ? 'Questo personaggio non ha ancora i disegni: mettili nel Laboratorio.' : '', 6000);
    tempo(); proprieta(); liste();
  } catch (e) { if (mio === turno) avviso('Non riesco a preparare la scena: ' + (e && e.message || e)); }
}

/* ---------- un fotogramma ---------- */
function calcola() { const s = seq(); pn = MD.piano(s, palco.suolo); D = MD.durata(s, pn); tc = MD.tempiCamera(s, D); }
function disegna(dt) {
  const g = palco.geo();
  let st, cam, libera = false;
  if (area === 'sequenza') {
    calcola();
    const s = seq();
    st = MD.stato(pn, t);
    camSeq = palco.limita(MD.camera(s, t, g, st), g, false);
    if (insieme) { cam = palco.insieme(g); libera = true; } else cam = camSeq;
    const b = MD.battuta(s, t), so = $('sottotitolo');
    so.textContent = b ? b.testo : ''; so.hidden = !b || !b.testo;
    $('orologio').textContent = ''; $('orologio').append(orario(t), el('span', { text: ' / ' + orario(D) }));
    testina();
  } else if (area === 'scene') {
    const p = palco.suolo(prova.u, prova.v);
    st = { X: p[0], Z: p[1], verso: 'spalle', ph: 0.04, w: 0, passo: 0.27 };
    cam = camScena || palco.insieme(g); libera = true;
  } else {
    prova.w += ((prova.cammina ? 1 : 0) - prova.w) * (1 - Math.exp(-dt * 5));
    if (prova.w > 0.01) prova.ph += dt * 0.8;
    const p = palco.suolo(0.5, 0.93);
    st = { X: p[0], Z: p[1], verso: prova.verso, ph: prova.ph, w: prova.w, passo: 0.27 };
    cam = MD.bersaglio({ tipo: 'segue', taglio: 'intera' }, st, g);
  }
  statoOra = st;
  camVera = palco.fotogramma({ st, cam, libera, dt, salto });
  salto = false;
  sopra(g);
}
let ultimo = 0, aMano = false;                                          // aMano: per le prove, i fotogrammi si chiedono uno a uno
function giro(now) {
  const dt = clamp(((now - ultimo) / 1000) || 1 / 60, 0.001, 0.05);
  ultimo = now;
  if (area === 'laboratorio') { if (lab && lab.pronto() && !document.hidden && !aMano) lab.disegna(dt); requestAnimationFrame(giro); return; }
  if (pronto && !document.hidden && !aMano) {
    let vivo = area !== 'sequenza';                                     // nelle altre aree la scena resta viva (petali, stoffa)
    if (area === 'sequenza' && suona) {
      t += dt; vivo = true;
      if (t >= D) { if (ciclo) { t = 0; salto = true; } else { t = D; suona = false; trasporto(); } }
    }
    if (vivo || sporco) { sporco = false; disegna(vivo ? dt : 0); }
  }
  requestAnimationFrame(giro);
}
function vai(nt) { t = clamp(nt, 0, D); salto = true; sporco = true; }

/* ---------- sopra l'anteprima: segnaposti, riquadro della camera, guide del pavimento ---------- */
const tela = $('sopra'), ctx = tela.getContext('2d');
function sopra(g) {
  const r = tela.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
  const k = w / g.W, px = 1 / k;                                       // px = un punto dello schermo, in unità della vista
  ctx.setTransform(k, 0, 0, h / VH, 0, 0);
  ctx.font = `500 ${13 * px}px "Zen Kaku Gothic New", system-ui, sans-serif`;
  maniglie = [];
  if ((area === 'sequenza' && insieme) || area === 'scene') {            // fuori dal dipinto: niente (nemmeno i petali)
    const a = palco.vistaDiBase(g, ...g.ib(0, 0)), b = palco.vistaDiBase(g, ...g.ib(1, 1));
    ctx.fillStyle = '#07080d';
    ctx.fillRect(0, 0, g.W, a[1]); ctx.fillRect(0, b[1], g.W, VH - b[1]); ctx.fillRect(0, a[1], a[0], b[1] - a[1]); ctx.fillRect(b[0], a[1], g.W - b[0], b[1] - a[1]);
  }
  if (area === 'sequenza') {
    const a = sel && sel.tipo === 'azione' ? azioneDi(sel.id) : null;
    if (insieme && camSeq) riquadro(g, px);
    if (insieme || (sel && sel.tipo === 'partenza') || (a && a.tipo === 'cammina')) percorso(g, px);
    else if (sel && sel.tipo === 'camera' && cameraDi(sel.id).tipo === 'fissa') { ctx.strokeStyle = 'rgba(76,199,230,0.9)'; ctx.lineWidth = 3 * px; ctx.strokeRect(1.5 * px, 1.5 * px, g.W - 3 * px, VH - 3 * px); }
  } else if (area === 'scene' && pavAttivo) guidePavimento(g, px);
}
const V = (g, X, Z) => palco.vistaDiBase(g, ...g.fb(X, Z));
function riquadro(g, px) {
  const c = camSeq, a = palco.vistaDiBase(g, c.tx - g.W / 2 / c.zoom, c.ty - VH / 2 / c.zoom), b = palco.vistaDiBase(g, c.tx + g.W / 2 / c.zoom, c.ty + VH / 2 / c.zoom);
  ctx.fillStyle = 'rgba(5,6,10,0.55)';                                   // fuori dall'inquadratura tutto è più scuro
  ctx.beginPath(); ctx.rect(0, 0, g.W, VH); ctx.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.fill('evenodd');
  ctx.strokeStyle = '#4cc7e6'; ctx.lineWidth = 2.5 * px; ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
  ctx.fillStyle = '#4cc7e6'; ctx.fillText('Inquadratura', a[0] + 6 * px, a[1] - 6 * px);
}
function percorso(g, px) {
  const pts = [pn.p0].concat(pn.tratti.filter(tr => tr.tipo === 'cammina').map(tr => tr.a)).map(p => V(g, p[0], p[1]));
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2 * px; ctx.setLineDash([9 * px, 7 * px]);
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.setLineDash([]);
  const segna = (p, testo, scelto, cosa, id) => {
    const r = (scelto ? 15 : 11) * px;
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 6.2832); ctx.fillStyle = scelto ? '#ff5fa8' : 'rgba(21,24,35,0.9)'; ctx.fill();
    ctx.lineWidth = 2.5 * px; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (testo.length < 3) ctx.fillText(testo, p[0], p[1] + px);
    else { ctx.textBaseline = 'alphabetic'; ctx.lineWidth = 4 * px; ctx.strokeStyle = 'rgba(5,6,10,0.8)'; ctx.strokeText(testo, p[0], p[1] - r - 6 * px); ctx.fillText(testo, p[0], p[1] - r - 6 * px); }
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    maniglie.push({ cosa, id, x: p[0], y: p[1] });
  };
  let n = 0;
  pn.tratti.forEach(tr => { if (tr.tipo === 'cammina') { n++; segna(pts[n], String(n), !!sel && sel.tipo === 'azione' && sel.id === tr.id, 'arrivo', tr.id); } });
  segna(pts[0], 'Partenza', !!sel && sel.tipo === 'partenza', 'partenza');
}
function guidePavimento(g, px) {
  const pav = scenaDi(scenaSel).pav, B = (u, v) => palco.vistaDiBase(g, ...g.ib(u, v));
  const zona = pav.area.map(([u, v]) => B(u, v));
  const traccia = () => { ctx.beginPath(); zona.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  ctx.save();
  if (zona.length >= 3) { traccia(); ctx.fillStyle = 'rgba(86,224,255,0.08)'; ctx.fill(); ctx.clip(); }
  else { ctx.beginPath(); ctx.rect(0, palco.vistaDiBase(g, 0, g.H)[1], g.W, VH); ctx.clip(); }
  // la griglia: quadrati da un metro, lungo la direzione del punto di fuga e di traverso
  const th = Math.atan(g.tanT), d = [Math.sin(th), Math.cos(th)], e = [Math.cos(th), -Math.sin(th)], O = g.bf(...g.ib(0.5, 1)) || [0, 3];
  ctx.lineWidth = 1.4 * px; ctx.strokeStyle = 'rgba(86,224,255,0.6)';
  const linea = punti => {
    ctx.beginPath(); let su = false;
    for (const [X, Z] of punti) { if (Z < 0.4) { su = false; continue; } const p = V(g, X, Z); if (su) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); su = true; }
    ctx.stroke();
  };
  for (let b = -16; b <= 16; b++) { const pts = []; for (let a = -6; a <= 60; a++) pts.push([O[0] + a * d[0] + b * e[0], O[1] + a * d[1] + b * e[1]]); linea(pts); }
  for (let a = -6; a <= 40; a++) { const pts = []; for (let b = -16; b <= 16; b++) pts.push([O[0] + a * d[0] + b * e[0], O[1] + a * d[1] + b * e[1]]); linea(pts); }
  ctx.restore();
  if (zona.length) {
    ctx.lineWidth = 2 * px; ctx.setLineDash([8 * px, 6 * px]); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; traccia(); ctx.stroke(); ctx.setLineDash([]);
    for (const [x, y] of zona) { ctx.beginPath(); ctx.arc(x, y, (zonaAttiva ? 9 : 6) * px, 0, 6.2832); ctx.fillStyle = zonaAttiva ? '#fff' : 'rgba(255,255,255,0.7)'; ctx.fill(); }
  }
  const yh = palco.vistaDiBase(g, 0, g.H)[1], f = B(pav.fuga, pav.oriz), s = B(pav.sole[0], pav.sole[1]);
  ctx.lineWidth = 3 * px; ctx.strokeStyle = '#ffd24a'; ctx.beginPath(); ctx.moveTo(0, yh); ctx.lineTo(g.W, yh); ctx.stroke();
  ctx.fillStyle = '#ffd24a'; ctx.fillText('orizzonte', 14 * px, yh - 7 * px);
  ctx.strokeStyle = '#ff5a5a'; ctx.beginPath(); ctx.arc(f[0], f[1], 14 * px, 0, 6.2832); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(f[0] - 22 * px, f[1]); ctx.lineTo(f[0] + 22 * px, f[1]); ctx.moveTo(f[0], f[1] - 22 * px); ctx.lineTo(f[0], f[1] + 22 * px); ctx.stroke();
  ctx.fillStyle = '#ffb648'; ctx.beginPath(); ctx.arc(s[0], s[1], 13 * px, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = '#ffb648'; ctx.lineWidth = 2.5 * px; ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(s[0] + Math.cos(a) * 19 * px, s[1] + Math.sin(a) * 19 * px); ctx.lineTo(s[0] + Math.cos(a) * 27 * px, s[1] + Math.sin(a) * 27 * px); }
  ctx.stroke();
  maniglie.push({ cosa: 'sole', x: s[0], y: s[1] }, { cosa: 'fuga', x: f[0], y: f[1] });
  pav.area.forEach((c, i) => maniglie.push({ cosa: 'punto', i, x: zona[i][0], y: zona[i][1] }));
}

/* ---------- le dita sull'anteprima ---------- */
const dita = new Map();
let presa = null, pinza = null;
const vistaDa = (ev, g) => { const r = tela.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * g.W, (ev.clientY - r.top) / r.height * VH]; };
const pxVista = g => g.W / Math.max(1, tela.getBoundingClientRect().width);
function dentroZona(pav, u, v) {
  const A = pav.area;
  if (A.length < 3) return true;
  let c = false;
  for (let i = 0, j = A.length - 1; i < A.length; j = i++) if ((A[i][1] > v) !== (A[j][1] > v) && u < (A[j][0] - A[i][0]) * (v - A[i][1]) / (A[j][1] - A[i][1]) + A[i][0]) c = !c;
  return c;
}
const fissaScelta = () => (area === 'sequenza' && sel && sel.tipo === 'camera' && cameraDi(sel.id).tipo === 'fissa' ? cameraDi(sel.id) : null);
/* L'inquadratura fissa scelta, spostata o ingrandita: resta dentro lo sfondo. */
function inquadra(c, g, tx, ty, z) {
  const q = palco.limita({ zoom: z, tx, ty }, g, false), p = g.bi(q.tx, q.ty);
  c.u = +p[0].toFixed(4); c.v = +p[1].toFixed(4); c.z = +q.zoom.toFixed(3);
}
function ingrandisci(g, v, fattore) {
  const c = fissaScelta();
  if (c) { const p = g.ib(c.u, c.v); inquadra(c, g, p[0], p[1], c.z * fattore); presaCambiata(); return; }
  if (area !== 'scene') return;
  const q = camScena || Object.assign({}, camVera), b = palco.baseDiVista(g, v[0], v[1]), z = clamp(q.zoom * fattore, 0.2, 8);
  // il punto sotto il dito resta fermo
  camScena = { zoom: z, tx: b[0] - (v[0] - g.W / 2) / z, ty: b[1] - (v[1] - VH / 2) / z };
  sporco = true;
}
let cambiato = false;
function presaCambiata() { cambiato = true; sporco = true; }
tela.addEventListener('pointerdown', ev => {
  if (!pronto || ev.button) return;
  const g = palco.geo(), v = vistaDa(ev, g), p1 = pxVista(g);
  dita.set(ev.pointerId, v);
  try { tela.setPointerCapture(ev.pointerId); } catch (e) { /* niente */ }
  if (dita.size === 2) { const [a, b] = [...dita.values()]; pinza = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; presa = null; return; }
  const vicino = (m, r) => Math.hypot(m.x - v[0], m.y - v[1]) < r * p1;
  const m = maniglie.slice().reverse().find(x => vicino(x, 28));
  presa = null;
  if (area === 'sequenza') {
    if (m) { presa = { cosa: m.cosa, id: m.id }; scegli(m.cosa === 'partenza' ? { tipo: 'partenza' } : { tipo: 'azione', id: m.id }, true); }
    else { const c = fissaScelta(); if (c) { const p = g.ib(c.u, c.v); presa = { cosa: 'quadro', da: v, c0: p, k: insieme ? 1 / camVera.zoom : -1 / camVera.zoom }; } }
  } else if (area === 'scene') {
    const pav = scenaDi(scenaSel).pav;
    if (pavAttivo) {
      const piedi = V(g, statoOra.X, statoOra.Z), sz = camVera.zoom * g.F / statoOra.Z;
      if (m) presa = { cosa: m.cosa, i: m.i };
      else if (Math.abs(v[1] - palco.vistaDiBase(g, 0, g.H)[1]) < 18 * p1) presa = { cosa: 'orizzonte' };
      else if (Math.abs(v[0] - piedi[0]) < 0.45 * sz && v[1] < piedi[1] + 0.15 * sz && v[1] > piedi[1] - 1.75 * sz) presa = { cosa: 'ragazza', dy: piedi[1] - v[1] };
      else if (zonaAttiva) { const b = palco.baseDiVista(g, v[0], v[1]); pav.area.push(g.bi(b[0], b[1]).map(x => +x.toFixed(4))); presa = { cosa: 'punto', i: pav.area.length - 1 }; presaCambiata(); }
    }
    if (!presa) { const q = camScena || Object.assign({}, camVera); presa = { cosa: 'scorri', da: v, c0: [q.tx, q.ty], zoom: q.zoom }; }
  }
});
tela.addEventListener('pointermove', ev => {
  if (!dita.has(ev.pointerId) || !pronto) return;
  const g = palco.geo(), v = vistaDa(ev, g);
  dita.set(ev.pointerId, v);
  if (pinza && dita.size >= 2) {
    const [a, b] = [...dita.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    ingrandisci(g, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d / Math.max(1, pinza.d));
    pinza.d = d; return;
  }
  if (!presa) return;
  const b = palco.baseDiVista(g, v[0], v[1]), uv = g.bi(b[0], b[1]);
  if (presa.cosa === 'partenza' || presa.cosa === 'arrivo') {
    const sc = scenaDi(seq().scena), v2 = Math.max(uv[1], sc.pav.oriz + 0.02);
    if (!dentroZona(sc.pav, uv[0], v2)) return;
    const o = presa.cosa === 'partenza' ? seq().attore.inizio : azioneDi(presa.id);
    o.u = +uv[0].toFixed(4); o.v = +v2.toFixed(4); presaCambiata(); tempo();
  } else if (presa.cosa === 'quadro') {
    const c = fissaScelta();
    if (c) { inquadra(c, g, presa.c0[0] + (v[0] - presa.da[0]) * presa.k, presa.c0[1] + (v[1] - presa.da[1]) * presa.k, c.z); presaCambiata(); }
  } else if (presa.cosa === 'scorri') { camScena = { zoom: presa.zoom, tx: presa.c0[0] - (v[0] - presa.da[0]) / presa.zoom, ty: presa.c0[1] - (v[1] - presa.da[1]) / presa.zoom }; sporco = true; }
  else {
    const pav = scenaDi(scenaSel).pav;
    if (presa.cosa === 'sole') pav.sole = [+clamp(uv[0], -0.3, 1.3).toFixed(4), +clamp(uv[1], -0.3, pav.oriz - 0.01).toFixed(4)];
    else if (presa.cosa === 'fuga') { pav.fuga = +clamp(uv[0], -0.4, 1.4).toFixed(4); pav.oriz = +clamp(uv[1], 0.08, 0.92).toFixed(4); }
    else if (presa.cosa === 'orizzonte') pav.oriz = +clamp(uv[1], 0.08, 0.92).toFixed(4);
    else if (presa.cosa === 'punto') pav.area[presa.i] = [+uv[0].toFixed(4), +uv[1].toFixed(4)];
    else if (presa.cosa === 'ragazza') {
      const bb = palco.baseDiVista(g, v[0], v[1] + presa.dy), q = g.bi(bb[0], bb[1]);
      if (g.bf(bb[0], bb[1]) && dentroZona(pav, q[0], q[1])) { prova.u = q[0]; prova.v = q[1]; }
      return;
    }
    presaCambiata(); letture();
  }
});
const lascia = ev => {
  dita.delete(ev.pointerId);
  if (dita.size < 2) pinza = null;
  if (!dita.size) { presa = null; if (cambiato) { cambiato = false; fissa(); proprieta(); tempo(); } }
};
tela.addEventListener('pointerup', lascia);
tela.addEventListener('pointercancel', lascia);
let ruotaT = 0;
tela.addEventListener('wheel', ev => {
  if (!pronto || !(fissaScelta() || area === 'scene')) return;
  ev.preventDefault();
  const g = palco.geo();
  ingrandisci(g, vistaDa(ev, g), Math.exp(-ev.deltaY * 0.0015));
  clearTimeout(ruotaT); ruotaT = setTimeout(() => { if (cambiato) { cambiato = false; fissa(); proprieta(); } }, 350);
}, { passive: false });

/* ---------- la linea del tempo ---------- */
const nomeAzione = a => (a.tipo === 'cammina' ? 'Cammina' : a.tipo === 'gira' ? 'Si volta' : 'Aspetta');
const nomeCamera = c => (c.tipo === 'fissa' ? 'Fissa' : 'Segue · ' + MD.TAGLI[c.taglio].nome.toLowerCase());
const scelto = (tipo, id) => !!sel && sel.tipo === tipo && (tipo === 'partenza' || sel.id === id);
function tempo() {
  if (area !== 'sequenza' || !pronto) return;
  calcola();
  const s = seq(), n = $('nastro');
  pps = Math.max(4, ($('scorri').clientWidth - X0 - 24) / Math.max(D, 4)) * zoomT;
  n.textContent = ''; n.style.width = Math.ceil(X0 + D * pps + 24) + 'px';
  const r = el('div', { class: 'righello' }), passo = [0.5, 1, 2, 5, 10, 15, 30, 60].find(p => p * pps >= 52) || 120;
  for (let x = 0; x <= D + 1e-6; x += passo) r.append(el('i', { style: `left:${X0 + x * pps}px`, text: passo < 1 ? x.toFixed(1).replace('.', ',') : String(x) }));
  const corsia = i => el('div', { class: 'corsia', style: `top:${22 + i * 36}px` });
  const blocco = (classe, tipo, id, t0, dur, nome, maniglia) => el('button', { class: 'blocco ' + classe, type: 'button', 'data-tipo': tipo, 'data-id': id || '', 'aria-pressed': String(scelto(tipo, id)),
    style: `left:${X0 + t0 * pps}px;width:${Math.max(14, dur * pps - 2)}px`, title: nome, text: nome }, maniglia && el('span', { class: 'maniglia' }));
  const cC = corsia(0), cA = corsia(1), cB = corsia(2);
  tc.forEach((b, i) => cC.append(blocco('camera', 'camera', b.id, b.t0, b.t1 - b.t0, nomeCamera(s.camera[i]), true)));
  cA.append(el('button', { class: 'blocco partenza', type: 'button', 'data-tipo': 'partenza', 'aria-pressed': String(scelto('partenza')), style: `left:6px;width:${X0 - 8}px`, text: 'Partenza' }));
  pn.tratti.forEach((tr, i) => cA.append(blocco('azione', 'azione', tr.id, tr.t0, tr.dur, nomeAzione(s.attore.azioni[i]), tr.tipo !== 'cammina')));
  s.battute.forEach(b => cB.append(blocco('battuta', 'battuta', b.id, b.t, b.dur, b.testo || 'Battuta', true)));
  n.append(r, cC, cA, cB, el('div', { class: 'testina', id: 'testina' }));
  testina();
}
function testina() { const e = $('testina'); if (e) e.style.left = (X0 + t * pps) + 'px'; }
const tDiX = ev => clamp((ev.clientX - $('nastro').getBoundingClientRect().left - X0) / pps, 0, D);
let tira = null;
$('nastro').addEventListener('pointerdown', ev => {
  if (ev.button || !pronto) return;
  const b = ev.target.closest('.blocco'), m = ev.target.closest('.maniglia');
  if (!b) { tira = { cosa: 'testina' }; vai(tDiX(ev)); ev.preventDefault(); return; }
  const tipo = b.dataset.tipo, id = b.dataset.id;
  scegli(tipo === 'partenza' ? { tipo } : { tipo, id });
  if (m) { const o = tipo === 'camera' ? cameraDi(id) : tipo === 'azione' ? azioneDi(id) : battutaDi(id); tira = { cosa: 'dura', o, x0: ev.clientX, d0: o.dur, min: tipo === 'azione' && o.tipo === 'gira' ? 0.3 : 0.3, max: tipo === 'azione' && o.tipo === 'gira' ? 6 : 60 }; ev.preventDefault(); }
  else if (tipo === 'battuta') { const o = battutaDi(id); tira = { cosa: 'sposta', o, x0: ev.clientX, t0: o.t }; ev.preventDefault(); }
});
window.addEventListener('pointermove', ev => {
  if (!tira) return;
  if (tira.cosa === 'testina') { vai(tDiX(ev)); return; }
  const dx = (ev.clientX - tira.x0) / pps;
  if (Math.abs(ev.clientX - tira.x0) < 3 && !tira.mosso) return;
  tira.mosso = true;
  if (tira.cosa === 'dura') tira.o.dur = +clamp(tira.d0 + dx, tira.min, tira.max).toFixed(2);
  else tira.o.t = +clamp(tira.t0 + dx, 0, 600).toFixed(2);
  sporco = true; tempo();
});
const molla = () => { if (tira && tira.mosso) { fissa(); proprieta(); } tira = null; };
window.addEventListener('pointerup', molla);
window.addEventListener('pointercancel', molla);
// con la tastiera: Invio o Spazio su un blocco lo sceglie
$('nastro').addEventListener('click', ev => { const b = ev.target.closest('.blocco'); if (b && ev.detail === 0) scegli(b.dataset.tipo === 'partenza' ? { tipo: 'partenza' } : { tipo: b.dataset.tipo, id: b.dataset.id }); });

/* ---------- scegliere un blocco ---------- */
function intervallo(s) {                                                // [inizio, fine, da dove guardarlo]
  if (!s || !pn) return null;
  if (s.tipo === 'partenza') return [0, 0.001, 0];
  if (s.tipo === 'azione') { const tr = pn.tratti.find(x => x.id === s.id); return tr ? [tr.t0, tr.t1, tr.t0] : null; }
  if (s.tipo === 'camera') { const i = tc.findIndex(x => x.id === s.id), c = seq().camera[i]; return i < 0 ? null : [tc[i].t0, tc[i].t1, Math.min(tc[i].t1 - 0.05, tc[i].t0 + (i > 0 && c.passaggio === 'morbido' ? c.tempo : 0))]; }
  const b = battutaDi(s.id); return b ? [b.t, b.t + b.dur, b.t] : null;
}
function scegli(nuovo, fermo) {
  sel = nuovo;
  if (pronto && area === 'sequenza') {
    calcola();
    const a = sel && sel.tipo === 'azione' ? azioneDi(sel.id) : null;
    if (sel && (sel.tipo === 'partenza' || (a && a.tipo === 'cammina'))) insieme = true;
    else if (sel && sel.tipo === 'camera') insieme = false;
    const r = intervallo(sel);
    if (r && !fermo && !suona && (t < r[2] - 1e-3 || t >= r[1])) vai(r[2]);
  }
  modo(); tempo(); proprieta(); dritta(); sporco = true;
}

/* ---------- i mattoni delle proprietà ---------- */
let nf = 0;
const titolo = (sopraTitolo, nome) => [el('h2', { text: sopraTitolo }), nome && el('h3', { text: nome })];
const sezione = (...figli) => el('section', null, ...figli);
const dato = (nome, valore, id) => el('div', { class: 'dato' }, el('span', { text: nome }), el('span', { id, text: valore }));
const nota = testo => el('p', { class: 'nota', text: testo });
function cursore(nome, o) {
  const id = 'f' + (++nf), out = el('output', { for: id, text: o.fmt(o.val) });
  const inp = el('input', { type: 'range', id, min: o.min, max: o.max, step: o.step, value: o.val,
    oninput: () => { const v = +inp.value; out.textContent = o.fmt(v); o.su(v); sporco = true; if (area === 'sequenza') tempo(); letture(); },
    onchange: () => { if (o.fine) o.fine(); else fissa(); } });
  return el('div', { class: 'campo riga' }, el('label', { for: id, text: nome }), out, inp);
}
function scelta(nome, opzioni, val, su) {
  const id = 'f' + (++nf), s = el('select', { id, onchange: () => { su(s.value); fissa(); sporco = true; tempo(); proprieta(); liste(); dritta(); } }, opzioni.map(([v, n]) => el('option', { value: v, text: n })));
  s.value = val;
  return el('div', { class: 'campo' }, el('label', { for: id, text: nome }), s);
}
function testo(nome, val, su, lungo) {
  const id = 'f' + (++nf), i = el(lungo ? 'textarea' : 'input', { id, type: lungo ? null : 'text', maxlength: lungo ? 240 : 60, autocomplete: 'off', value: val,
    oninput: () => { su(i.value); sporco = true; tempo(); liste(); }, onchange: () => { fissa(); } });
  return el('div', { class: 'campo' }, el('label', { for: id, text: nome }), i);
}
function spunta(nome, val, su, sotto) {
  const i = el('input', { type: 'checkbox', checked: val, onchange: () => { su(i.checked); fissa(); sporco = true; } });
  return el('label', { class: 'spunta' }, i, el('span', { text: nome }), sotto && el('small', { text: sotto }));
}
const pulsante = (nome, fai, o) => el('button', Object.assign({ class: 'b', type: 'button', text: nome, onclick: fai }, o || {}));
/* Elimina con conferma: il primo tocco cambia la scritta, il secondo esegue. */
function elimina(nome, fai) {
  let armato = 0;
  const b = pulsante(nome, () => {
    if (armato) { clearTimeout(armato); fai(); return; }
    b.textContent = 'Tocca ancora per eliminare'; armato = setTimeout(() => { armato = 0; b.textContent = nome; }, 3000);
  });
  return b;
}
function sposta(lista, o, di) {
  const i = lista.indexOf(o), j = i + di;
  if (i < 0 || j < 0 || j >= lista.length) return;
  lista.splice(i, 1); lista.splice(j, 0, o); fissa(); sporco = true; tempo(); proprieta();
}
function togli(lista, o) { const i = lista.indexOf(o); if (i >= 0) lista.splice(i, 1); sel = null; fissa(); scegli(null); }
/* Le scritte che cambiano mentre si trascina (durate, numeri del pavimento). */
function letture() {
  const a = $('lDurata'); if (a && sel && pn) { const r = intervallo(sel); if (r) a.textContent = secondi(r[1] - r[0]); }
  const d = $('lSeq'); if (d) d.textContent = secondi(D);
  const p = $('lPav'); if (p) { const pav = scenaDi(scenaSel).pav; p.textContent = `Orizzonte al ${Math.round(pav.oriz * 100)}% dell'altezza`; }
}

/* ---------- le proprietà ---------- */
function proprieta() {
  const p = $('prop');
  p.textContent = '';
  p.append(...(area === 'sequenza' ? propSequenza() : area === 'scene' ? propScena() : area === 'laboratorio' ? propLab() : propPersonaggio()).flat(3).filter(Boolean));
  letture();
}
function propSequenza() {
  const s = seq(), at = s.attore;
  if (!sel) return [titolo('SEQUENZA', s.nome),
    sezione(testo('Nome', s.nome, v => { s.nome = v || 'Sequenza'; }),
      scelta('Scena', P.scene.map(x => [x.id, x.nome]), s.scena, v => { s.scena = v; rimonta(); }),
      scelta('Personaggio', P.personaggi.map(x => [x.id, x.nome]), at.personaggio, v => { at.personaggio = v; rimonta(); }),
      dato('Durata', secondi(D), 'lSeq')),
    sezione(el('div', { class: 'azioni' }, pulsante('Duplica', () => { const n = MD.copia(s); n.id = MD.uid('s'); n.nome = s.nome + ' (copia)'; P.sequenze.push(n); P.attiva = n.id; fissa(); tutto(); }),
      P.sequenze.length > 1 && elimina('Elimina la sequenza', () => { P.sequenze.splice(P.sequenze.indexOf(s), 1); P.attiva = P.sequenze[0].id; fissa(); t = 0; tutto(); })))];
  if (sel.tipo === 'partenza') return [titolo('PERSONAGGIO', 'Partenza'),
    sezione(nota('Trascina il segnaposto «Partenza» nell\'anteprima per scegliere da dove comincia.'),
      scelta('All\'inizio è rivolta', MD.VERSI.map(v => [v.id, v.nome]), at.inizio.verso, v => { at.inizio.verso = v; }))];
  if (sel.tipo === 'azione') {
    const a = azioneDi(sel.id), ordine = el('div', { class: 'azioni' }, pulsante('Sposta prima', () => sposta(at.azioni, a, -1)), pulsante('Sposta dopo', () => sposta(at.azioni, a, 1)), elimina('Elimina', () => togli(at.azioni, a)));
    if (a.tipo === 'cammina') return [titolo('PERSONAGGIO', 'Cammina'),
      sezione(nota('Trascina il segnaposto numerato nell\'anteprima per scegliere dove arriva.'),
        scelta('Andatura', Object.keys(MD.ANDATURE).map(k => [k, MD.ANDATURE[k].nome]), a.andatura, v => { a.andatura = v; }),
        scelta('Come la vedi mentre cammina', [['auto', 'Scelta in automatico dalla direzione']].concat(MD.VERSI.filter(v => v.vista !== 'tre_quarti').map(v => [v.id, v.nome])), a.verso, v => { a.verso = v; }),
        dato('Durata', '', 'lDurata')), sezione(ordine)];
    if (a.tipo === 'gira') return [titolo('PERSONAGGIO', 'Si volta'),
      sezione(scelta('Si volta', MD.VERSI.map(v => [v.id, v.nome]), a.verso, v => { a.verso = v; }),
        cursore('Durata', { min: 0.3, max: 4, step: 0.1, val: a.dur, fmt: secondi, su: v => { a.dur = v; } })), sezione(ordine)];
    return [titolo('PERSONAGGIO', 'Aspetta'), sezione(cursore('Durata', { min: 0.3, max: 30, step: 0.1, val: a.dur, fmt: secondi, su: v => { a.dur = v; } })), sezione(ordine)];
  }
  if (sel.tipo === 'camera') {
    const c = cameraDi(sel.id), i = s.camera.indexOf(c), ultima = i === s.camera.length - 1;
    return [titolo('CAMERA', 'Inquadratura ' + (i + 1)),
      sezione(scelta('Che cosa fa la camera', [['segue', 'Segue il personaggio'], ['fissa', 'Resta fissa su un punto']], c.tipo, v => {
          if (v === 'fissa' && camSeq && pronto) { const p = palco.geo().bi(camSeq.tx, camSeq.ty); c.u = +p[0].toFixed(4); c.v = +p[1].toFixed(4); c.z = +camSeq.zoom.toFixed(3); }
          c.tipo = v; }),
        c.tipo === 'segue' ? scelta('Quanto da vicino', Object.keys(MD.TAGLI).map(k => [k, MD.TAGLI[k].nome]), c.taglio, v => { c.taglio = v; })
          : [nota('Trascina l\'anteprima per spostare l\'inquadratura.'), cursore('Ingrandimento', { min: 1, max: 6, step: 0.05, val: clamp(c.z, 1, 6), fmt: v => v.toFixed(2).replace('.', ',') + '×', su: v => { const g = palco.geo(), p = g.ib(c.u, c.v); inquadra(c, g, p[0], p[1], v); } })]),
      i > 0 && sezione(scelta('Come ci arriva', [['stacco', 'Con uno stacco netto'], ['morbido', 'Con un movimento di camera']], c.passaggio, v => { c.passaggio = v; }),
        c.passaggio === 'morbido' && cursore('Durata del movimento', { min: 0.3, max: 12, step: 0.1, val: c.tempo, fmt: secondi, su: v => { c.tempo = v; } })),
      sezione(cursore(ultima ? 'Durata minima' : 'Durata', { min: 0.3, max: 40, step: 0.1, val: c.dur, fmt: secondi, su: v => { c.dur = v; } }),
        ultima && nota('L\'ultima inquadratura dura fino alla fine della sequenza.')),
      sezione(el('div', { class: 'azioni' }, pulsante('Sposta prima', () => sposta(s.camera, c, -1)), pulsante('Sposta dopo', () => sposta(s.camera, c, 1)), s.camera.length > 1 && elimina('Elimina', () => togli(s.camera, c))))];
  }
  const b = battutaDi(sel.id);
  return [titolo('BATTUTA', 'Sottotitolo'),
    sezione(testo('Che cosa dice', b.testo, v => { b.testo = v; }, true),
      cursore('Comincia a', { min: 0, max: Math.max(D, b.t), step: 0.1, val: b.t, fmt: secondi, su: v => { b.t = v; } }),
      cursore('Durata', { min: 0.3, max: 15, step: 0.1, val: b.dur, fmt: secondi, su: v => { b.dur = v; } })),
    sezione(el('div', { class: 'azioni' }, elimina('Elimina', () => togli(s.battute, b))))];
}
function propScena() {
  const sc = scenaDi(scenaSel), pav = sc.pav, usata = P.sequenze.filter(q => q.scena === sc.id).length;
  const guida = el('ol', { class: 'passi' },
    el('li', null, el('span', { class: 'pallino', style: 'background:#ffd24a' }), el('b', { text: 'Orizzonte: ' }), 'trascina la linea gialla dove il pavimento sparisce in lontananza.'),
    el('li', null, el('span', { class: 'pallino', style: 'background:#ff5a5a' }), el('b', { text: 'Fuga: ' }), 'trascina il mirino rosso dove si incontrano le righe del pavimento.'),
    el('li', null, el('span', { class: 'pallino', style: 'background:#56e0ff' }), el('b', { text: 'Griglia: ' }), 'con «Prospettiva» fai combaciare i quadrati da un metro con il pavimento.'),
    el('li', null, el('b', { text: 'Personaggio: ' }), 'spostalo in giro e regola «Altezza della camera» finché sta bene accanto a porte e oggetti.'),
    el('li', null, el('span', { class: 'pallino', style: 'background:#ffb648' }), el('b', { text: 'Sole: ' }), 'trascinalo da dove arriva la luce; le ombre cadono dall\'altra parte.'));
  return [titolo('SCENA', sc.nome),
    sezione(testo('Nome', sc.nome, v => { sc.nome = v || 'Scena'; }),
      el('div', { class: 'azioni' }, pulsante('Cambia l\'immagine di sfondo', () => scegliFile(f => caricaSfondo(f, sc)))),
      sc.sfondo.manca || sc.sfondo.locale ? nota(sc.sfondo.manca ? 'L\'immagine non è stata salvata: caricala di nuovo.' : 'Questa immagine resta finché tieni aperta la pagina.') : null),
    sezione(el('h3', { text: 'Pavimento' }),
      nota('Dice al programma dov\'è il suolo nel dipinto: lì il personaggio appoggia i piedi, con la grandezza giusta a ogni distanza.'),
      el('div', { class: 'azioni' }, pulsante(pavAttivo ? 'Ho finito' : 'Imposta il pavimento', () => { pavAttivo = !pavAttivo; zonaAttiva = false; camScena = null; modo(); proprieta(); dritta(); sporco = true; }, { 'aria-pressed': String(pavAttivo) })),
      pavAttivo ? [guida,
        cursore('Altezza della camera', { min: 0.4, max: 3, step: 0.05, val: pav.altezza, fmt: v => v.toFixed(2).replace('.', ',') + ' m', su: v => { pav.altezza = v; } }),
        cursore('Prospettiva', { min: 0.45, max: 1.8, step: 0.01, val: pav.prosp, fmt: percento, su: v => { pav.prosp = v; } }),
        el('h3', { text: 'Dove si cammina' }), nota('Segna i bordi della zona su cui il personaggio può stare; i punti si trascinano.'),
        el('div', { class: 'azioni' }, pulsante('Segna la zona', () => { zonaAttiva = !zonaAttiva; proprieta(); dritta(); }, { 'aria-pressed': String(zonaAttiva) }),
          pulsante('Togli l\'ultimo punto', () => { pav.area.pop(); fissa(); sporco = true; }), pulsante('Svuota', () => { pav.area = []; zonaAttiva = true; fissa(); proprieta(); sporco = true; }))]
        : dato('Adesso', '', 'lPav')),
    sezione(el('h3', { text: 'Luce e atmosfera' }),
      spunta('Luce e ombre prese dal dipinto', sc.luce, v => { sc.luce = v; salto = true; }, 'all\'ombra il personaggio si scurisce, al sole fa ombra'),
      spunta('Petali che cadono', sc.petali, v => { sc.petali = v; }),
      cursore('Brezza', { min: 0, max: 2.5, step: 0.1, val: sc.brezza, fmt: percento, su: v => { sc.brezza = v; } })),
    sezione(usata ? nota(usata === 1 ? 'È usata da una sequenza.' : `È usata da ${usata} sequenze.`) : nota('Nessuna sequenza la usa ancora.'),
      el('div', { class: 'azioni' }, P.scene.length > 1 && elimina('Elimina la scena', () => {
        P.scene.splice(P.scene.indexOf(sc), 1);
        for (const q of P.sequenze) if (q.scena === sc.id) q.scena = P.scene[0].id;
        scenaSel = P.scene[0].id; pavAttivo = false; fissa(); tutto();
      })))];
}
function propPersonaggio() {
  const pe = persDi(persSel);
  const viste = [['fronte', 'Di fronte'], ['tq-destra', 'Di tre quarti'], ['destra', 'Di profilo'], ['spalle', 'Di spalle']];
  if (pe.tipo === 'manichino') return [titolo('PERSONAGGIO', pe.nome),
    sezione(testo('Nome', pe.nome, v => { pe.nome = v || 'Personaggio'; })),
    sezione(el('h3', { text: 'Come si vede in scena' }),
      el('div', { class: 'azioni' }, viste.map(([id, nome]) => pulsante(nome, () => { prova.verso = id; proprieta(); }, { 'aria-pressed': String(prova.verso === id) }))),
      el('label', { class: 'spunta' }, el('input', { type: 'checkbox', checked: prova.cammina, onchange: ev => { prova.cammina = ev.target.checked; } }), el('span', { text: 'Cammina sul posto' }), el('small', { text: 'per controllare il passo' }))),
    sezione(nota('Questo personaggio è fatto nel Laboratorio: un manichino 3D rivestito con i tuoi disegni. Lì cambi i disegni, la posa e la fusione.'),
      el('div', { class: 'azioni' }, pulsante('Apri nel Laboratorio', () => vaiArea('laboratorio'), { class: 'b primo' })))];
  return [titolo('PERSONAGGIO', pe.nome),
    sezione(testo('Nome', pe.nome, v => { pe.nome = v || 'Personaggio'; })),
    sezione(el('h3', { text: 'Viste della tavola' }),
      el('div', { class: 'azioni' }, viste.map(([id, nome]) => pulsante(nome, () => { prova.verso = id; proprieta(); }, { 'aria-pressed': String(prova.verso === id) }))),
      el('label', { class: 'spunta' }, el('input', { type: 'checkbox', checked: prova.cammina, onchange: ev => { prova.cammina = ev.target.checked; } }), el('span', { text: 'Cammina sul posto' }), el('small', { text: 'per controllare il passo' }))),
    sezione(el('h3', { text: 'Disegno' }), spunta('Colori piatti', pe.piatto, v => { pe.piatto = v; }, 'campiture piene e contorno, come un cel')),
    sezione(el('h3', { text: 'Camminata' }),
      cursore('Ondeggiamento dei fianchi', { min: 0, max: 3, step: 0.1, val: pe.lato, fmt: percento, su: v => { pe.lato = v; } }),
      cursore('Su e giù dei passi', { min: 0, max: 2.5, step: 0.1, val: pe.su, fmt: percento, su: v => { pe.su = v; } })),
    sezione(el('h3', { text: 'Stoffa' }), spunta('Fisica della stoffa', pe.stoffa, v => { pe.stoffa = v; }, 'orlo, maniche e nappe si muovono da soli'))];
}

/* ---------- gli elenchi ---------- */
function liste() {
  const l = $('lista');
  l.textContent = '';
  if (area === 'sequenza') {
    l.append(el('h2', { text: 'SEQUENZE' }), el('div', { class: 'voci' }, P.sequenze.map(s => el('button', { class: 'voce', type: 'button', 'aria-current': String(s.id === P.attiva),
        onclick: () => { if (s.id === P.attiva) { scegli(null); return; } P.attiva = s.id; sel = null; t = 0; suona = false; fissa(); tutto(); } },
        el('b', { text: s.nome }), s.id === P.attiva && pn ? el('small', { text: secondi(D) }) : null))),
      el('div', { class: 'azioni' }, pulsante('Nuova sequenza', nuovaSequenza)));
  } else if (area === 'scene') {
    l.append(el('h2', { text: 'SCENE' }), el('div', { class: 'voci' }, P.scene.map(s => {
        const src = s.sfondo.file || (s.sfondo.a ? PR.urlOf(s.sfondo.a) : '');
        return el('button', { class: 'voce', type: 'button', 'aria-current': String(s.id === scenaSel), onclick: () => { scenaSel = s.id; pavAttivo = false; tutto(); } },
          src ? el('img', { src, alt: '' }) : null, el('b', { text: s.nome }));
      })),
      el('div', { class: 'azioni' }, pulsante('Nuova scena da un\'immagine', () => scegliFile(f => caricaSfondo(f, null)))),
      nota('Uno sfondo è un\'immagine sola: PNG o JPG, meglio se larga.'));
  } else if (area === 'laboratorio') listaLab(l);
  else {
    l.append(el('h2', { text: 'PERSONAGGI' }), el('div', { class: 'voci' }, P.personaggi.map(p => el('button', { class: 'voce', type: 'button', 'aria-current': String(p.id === persSel), onclick: () => { persSel = p.id; tutto(); } }, el('b', { text: p.nome })))),
      nota('Qui ci sono i personaggi pronti per le scene. Per farne uno tuo vai nel Laboratorio: carichi i disegni, li metti sul manichino e lo ritrovi qui.'));
  }
}
function nuovaSequenza() {
  const s = seq(), n = { id: MD.uid('s'), nome: 'Sequenza ' + (P.sequenze.length + 1), scena: s.scena,
    attore: { personaggio: s.attore.personaggio, inizio: MD.copia(s.attore.inizio), azioni: [] },
    camera: [{ id: MD.uid('c'), tipo: 'segue', taglio: 'intera', u: 0.5, v: 0.5, z: 1, dur: 4, passaggio: 'stacco', tempo: 1.5 }], battute: [] };
  P.sequenze.push(n); P.attiva = n.id; sel = null; t = 0; suona = false; fissa(); tutto();
}

/* ---------- aggiungere blocchi alla sequenza ---------- */
function aggiungi(cosa) {
  if (!pronto) return;
  calcola();
  const s = seq(), at = s.attore, g = palco.geo();
  let nuovo;
  if (cosa === 'camera') {
    const dove = tc.findIndex(b => t >= b.t0 && t < b.t1), i = dove < 0 ? tc.length - 1 : dove, b = tc[i], c = { id: MD.uid('c'), tipo: 'segue', taglio: 'intera', u: 0.5, v: 0.5, z: 1, dur: 3, passaggio: 'morbido', tempo: 1.5 };
    if (camSeq) { const p = g.bi(camSeq.tx, camSeq.ty); c.u = +p[0].toFixed(4); c.v = +p[1].toFixed(4); c.z = +camSeq.zoom.toFixed(3); }
    // taglia l'inquadratura in corso nel punto in cui sta la testina
    if (b && t - b.t0 > 0.3 && b.t1 - t > 0.3) { c.dur = +Math.max(0.5, b.t1 - t).toFixed(2); s.camera[i].dur = +(t - b.t0).toFixed(2); }
    s.camera.splice(i + 1, 0, c); nuovo = { tipo: 'camera', id: c.id };
  } else if (cosa === 'battuta') {
    const b = { id: MD.uid('b'), t: +Math.min(t, 600).toFixed(2), dur: 2.5, testo: '' };
    s.battute.push(b); nuovo = { tipo: 'battuta', id: b.id };
  } else {
    const dopo = sel && sel.tipo === 'azione' ? at.azioni.indexOf(azioneDi(sel.id)) + 1 : at.azioni.length;
    let a;
    if (cosa === 'cammina') {
      // parte da dove sarà arrivata: il nuovo punto sta un poco più in là, dentro il dipinto
      const tr = dopo > 0 ? pn.tratti[dopo - 1] : null, da = tr ? tr.a : pn.p0, q = g.bi(...g.fb(da[0], da[1]));
      a = { id: MD.uid('a'), tipo: 'cammina', u: +clamp(q[0] + (q[0] < 0.55 ? 0.12 : -0.12), 0.05, 0.95).toFixed(4), v: +clamp(q[1], 0, 1).toFixed(4), andatura: 'passeggiata', verso: 'auto' };
    } else if (cosa === 'gira') a = { id: MD.uid('a'), tipo: 'gira', verso: 'fronte', dur: 0.9 };
    else a = { id: MD.uid('a'), tipo: 'aspetta', dur: 2 };
    at.azioni.splice(dopo, 0, a); nuovo = { tipo: 'azione', id: a.id };
  }
  fissa(); scegli(nuovo);
  if (cosa === 'battuta') { const c = $('prop').querySelector('textarea'); if (c) c.focus(); }
}

/* ---------- scene: caricare un'immagine di sfondo ---------- */
let conFile = null;
function scegliFile(poi) { conFile = poi; $('fileSfondo').value = ''; $('fileSfondo').click(); }
$('fileSfondo').addEventListener('change', () => { const f = $('fileSfondo').files && $('fileSfondo').files[0]; if (f && conFile) conFile(f); conFile = null; });
async function caricaSfondo(file, scena) {
  avviso('Carico l\'immagine…');
  const url = URL.createObjectURL(file);
  let img = null, cv = null, blob = file, tipo = file.type;
  try { img = await PR.image(url); } catch (e) { img = null; }
  URL.revokeObjectURL(url);
  if (!img) { avviso('Non riesco ad aprire questo file. Usa un\'immagine PNG o JPG.', 6000); return; }
  const w0 = img.naturalWidth, h0 = img.naturalHeight, k = Math.min(1, 4096 / Math.max(w0, h0));
  if (k < 1 || !/^image\/(png|jpeg|webp)$/.test(file.type)) {            // troppo grande o in un formato che non si salva: una copia
    cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    tipo = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    blob = await new Promise(res => { try { cv.toBlob(res, tipo, 0.92); } catch (e) { res(null); } });
  }
  const chiave = 'locale:' + MD.uid('i');
  try { palco.registra(chiave, cv || img); } catch (e) { avviso('Non riesco a usare questa immagine su questo dispositivo: prova con una più piccola.', 6000); return; }
  let sc = scena;
  if (sc) sc.sfondo = { locale: chiave };
  else {
    sc = { id: MD.uid('sc'), nome: (file.name || 'Scena').replace(/\.[^.]+$/, '').slice(0, 40) || 'Scena', sfondo: { locale: chiave }, pav: MD.copia(MD.PAV_NUOVO), luce: false, petali: false, brezza: 1 };
    P.scene.push(sc); scenaSel = sc.id; pavAttivo = true;
  }
  area = 'scene'; fissa(); tutto();
  const su = blob ? await PR.upload(blob, tipo) : { id: null, why: 'errore' };
  if (!P.scene.includes(sc) || sc.sfondo.locale !== chiave) { if (su.id) PR.forget(su.id); return; }
  if (su.id) { palco.registra('a:' + su.id, cv || img); sc.sfondo = { a: su.id }; montato = ''; fissa(); liste(); rimonta(); }
  else avviso(PR.why(su.why) + ': l\'immagine resta finché tieni aperta la pagina.', 7000);
}

/* ---------- il laboratorio: il manichino 3D e i disegni da fargli aderire ---------- */
const CHIAVE_LAB = 'animation-regia.laboratorio';
/* Il personaggio di partenza: il samurai, con le figure delle due tavole già messe nelle loro viste. */
const LAB_INIZIALE = { v: 2, corpo: 'uomo', braccia: -28, dietro: 13, gambe: 5, aderenza: 1, netto: 10, contorno: true, sporgenze: true, modo: 'disegno', sfuma: 1,
  tavole: [{ file: 'manichino/samurai-otto-viste.png' }, { file: 'manichino/samurai-quattro-viste.png' }],
  viste: [[1, 0, -0.0075], [0, 0, -0.015], [1, 1, -0.0125], [0, 7, -0.0175], [1, 2, 0], [0, 2, -0.0225], [1, 3, 0.0125], [0, 5, 0.045]]
    .map(([t, f, ox]) => ({ t, f, specchio: false, alto: 1.8337, ox, oy: -0.012 })) };
let lab = null, labAperto = false, labDaDb = null, confermaVuoto = false;
const apriTavola = o => (o && o.file ? PR.image(o.file) : o && o.a ? PR.image(PR.urlOf(o.a)) : Promise.resolve(null));
function salvaLab() {
  if (!lab || !lab.pronto()) return;
  const d = lab.dati();
  try { localStorage.setItem(CHIAVE_LAB, JSON.stringify(d)); } catch (e) { /* resta in questa visita */ }
  PR.save('laboratorio', d);
}
let labInArrivo = null;
function apriLab() {
  if (labInArrivo) { if (lab) lab.tocca(); return labInArrivo; }
  return (labInArrivo = apriLabDavvero());
}
async function apriLabDavvero() {
  avviso('');
  labAperto = true;
  avviso('Preparo il manichino…');
  try {
    lab = window.StudioLab.crea($('tre'));
    await lab.carica('manichino/');
    let d = labDaDb;
    if (!d) { try { d = JSON.parse(localStorage.getItem(CHIAVE_LAB) || 'null'); } catch (e) { d = null; } }
    avviso('Leggo le tavole…');
    await lab.riprendi(d && Array.isArray(d.viste) ? d : LAB_INIZIALE, apriTavola);
    lab.allaFine(() => { salvaLab(); if (area === 'laboratorio') proprieta(); });
    avviso('');
  } catch (e) { avviso('Non riesco ad aprire il laboratorio: ' + (e && e.message || e)); lab = null; labAperto = false; labInArrivo = null; return; }
  if (area === 'laboratorio') { liste(); proprieta(); dritta(); }
}
function scegliVista(k) { lab.cam.scelta = lab.cam.scelta === k ? -1 : k; lab.tocca(); liste(); proprieta(); dritta(); }
function listaLab(l) {
  l.append(el('h2', { text: 'VISTE DEL PERSONAGGIO' }));
  if (!lab || !lab.pronto()) { l.append(nota('Preparo il manichino…')); return; }
  const k0 = lab.cam.scelta;
  l.append(el('div', { class: 'voci' }, lab.VISTE.map((v, k) => el('button', { class: 'voce', type: 'button', 'aria-current': String(k === k0), onclick: () => scegliVista(k) },
    el('i', { class: lab.S.viste[k].masch ? 'piena' : '' }), el('b', { text: v.nome }), el('small', { text: v.ang + '°' })))));
  l.append(el('h2', { text: 'FIGURE DELLE TUE TAVOLE' }));
  const griglia = el('div', { class: 'figure' });
  lab.tavole().forEach((t, ti) => t.figure.forEach((f, fi) => {
    const c = document.createElement('canvas'), s = Math.min(90 / f.width, 120 / f.height);
    c.width = Math.max(1, Math.round(f.width * s)); c.height = Math.max(1, Math.round(f.height * s));
    c.getContext('2d').drawImage(f, 0, 0, c.width, c.height);
    const usata = k0 >= 0 && lab.S.viste[k0].da && lab.S.viste[k0].da[0] === ti && lab.S.viste[k0].da[1] === fi;
    griglia.append(el('button', { type: 'button', 'aria-pressed': String(!!usata), 'aria-label': `Figura ${fi + 1} della tavola ${ti + 1}`, onclick: () => {
      if (lab.cam.scelta < 0) { avviso('Scegli prima una vista dall\'elenco, poi tocca la figura.', 4000); return; }
      lab.assegna(lab.cam.scelta, ti, fi); salvaLab(); liste(); proprieta(); dritta();
    } }, c));
  }));
  l.append(...[griglia, el('div', { class: 'azioni' }, pulsante('Carica una tavola', () => scegliFile(caricaTavola))),
    lab.tavole().some(t => t.manca) && nota('Una tavola caricata prima non era stata salvata: caricala di nuovo.'),
    nota('Una tavola può avere più viste: le separo io. Scegli una vista, guarda com\'è girato il manichino e tocca la figura girata allo stesso modo.')].filter(Boolean));
}
async function caricaTavola(file) {
  avviso('Leggo la tavola…');
  const url = URL.createObjectURL(file);
  let img = null;
  try { img = await PR.image(url); } catch (e) { img = null; }
  URL.revokeObjectURL(url);
  if (!img) { avviso('Non riesco ad aprire questo file. Usa un\'immagine PNG o JPG.', 6000); return; }
  const t = lab.aggiungiTavola(img, null);
  avviso(t.figure.length === 1 ? 'Ho trovato una figura.' : `Ho trovato ${t.figure.length} figure.`, 4000);
  liste();
  let blob = file, tipo = file.type;
  const w0 = img.naturalWidth, h0 = img.naturalHeight, k = Math.min(1, 3200 / Math.max(w0, h0));
  if (k < 1 || !/^image\/(png|jpeg|webp)$/.test(tipo)) {
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    tipo = 'image/png'; blob = await new Promise(res => { try { cv.toBlob(res, tipo); } catch (e) { res(null); } });
  }
  const su = blob ? await PR.upload(blob, tipo) : { id: null, why: 'upstream_error' };
  if (su.id) { t.origine = { a: su.id }; salvaLab(); }
  else avviso(PR.why(su.why) + ': la tavola resta finché tieni aperta la pagina.', 8000);
}
function propLab() {
  if (!lab || !lab.pronto()) return [titolo('LABORATORIO', 'Manichino'), sezione(nota('Preparo il manichino…'))];
  const S = lab.S, cam = lab.cam, k = cam.scelta, v = k >= 0 ? S.viste[k] : null, gradi = x => Math.round(x) + '°';
  const geo = (nome, o) => cursore(nome, Object.assign({ fine: salvaLab }, o, { su: x => { o.su(x); lab.cambia(); } }));
  return [titolo('LABORATORIO', k >= 0 ? lab.VISTE[k].nome : 'Personaggio sul manichino'),
    !v && sezione(el('h3', { text: '1 · I disegni' }), nota(`${S.viste.filter(x => x.masch).length} viste su 8 hanno il loro disegno. Scegli una vista dall'elenco e tocca la figura girata allo stesso modo; per un personaggio nuovo carica la sua tavola.`)),
    v && sezione(el('h3', { text: '1 · I disegni' }), v.masch ? [nota('Il disegno sta in trasparenza sopra il manichino: trascinalo finché combaciano.'),
        spunta('Specchia il disegno', v.specchio, x => { v.specchio = x; lab.cambia(); salvaLab(); }, 'se guarda dalla parte sbagliata'),
        geo('Grandezza del disegno', { min: 1, max: 2.8, step: 0.005, val: v.alto, fmt: x => Math.round(x * 100) + ' cm', su: x => { v.alto = x; } }),
        cursore('Trasparenza del disegno', { min: 0, max: 1, step: 0.05, val: cam.velo, fmt: percento, su: x => { cam.velo = x; lab.tocca(); }, fine: () => {} }),
        el('div', { class: 'azioni' }, pulsante('Allinea da sola', () => { lab.allinea(k); salvaLab(); proprieta(); }), pulsante('Togli il disegno', () => { lab.togli(k); salvaLab(); liste(); proprieta(); dritta(); }),
          pulsante('Ho finito con questa vista', () => scegliVista(k), { class: 'b primo' }))]
      : nota('Questa vista è vuota. Il manichino è girato come deve essere il disegno: tocca nell\'elenco la figura girata allo stesso modo.')),
    sezione(el('h3', { text: '2 · Il manichino' }),
      scelta('Corpo', [['uomo', 'Uomo'], ['donna', 'Donna']], S.corpo, x => { S.corpo = x; lab.cambia(); salvaLab(); }),
      el('div', { class: 'azioni' }, pulsante('Metti in posa da sola', () => {
        avviso('Cerco la posa…');
        setTimeout(() => { const ok = lab.posaDaSola(); avviso(ok ? '' : 'Mi servono il disegno di fronte, di spalle o di profilo.', 5000); salvaLab(); proprieta(); }, 30);
      })),
      geo('Braccia', { min: -42, max: 50, step: 1, val: S.braccia, fmt: x => (x === 0 ? 'come sono' : x < 0 ? gradi(-x) + ' più giù' : gradi(x) + ' più su'), su: x => { S.braccia = x; } }),
      geo('Gambe', { min: -8, max: 26, step: 1, val: S.gambe, fmt: x => (x === 0 ? 'come sono' : x < 0 ? gradi(-x) + ' più chiuse' : gradi(x) + ' più aperte'), su: x => { S.gambe = x; } }),
      geo('Braccia avanti o indietro', { min: -20, max: 40, step: 1, val: S.dietro, fmt: x => (x === 0 ? 'come sono' : x < 0 ? gradi(-x) + ' più avanti' : gradi(x) + ' più indietro'), su: x => { S.dietro = x; } }),
      nota('Il manichino deve stare come nei disegni, così ogni disegno cade sulla parte giusta. «Metti in posa da sola» lo fa guardando i disegni di fronte, di spalle e di profilo.')),
    sezione(el('h3', { text: '3 · La fusione' }),
      scelta('Come si accoppiano disegno e corpo', [['disegno', 'Il disegno intero segue lo scheletro'], ['pelle', 'Pelle unica sul manichino 3D']], S.modo, x => { S.modo = x; lab.cambia(); salvaLab(); }),
      nota(S.modo === 'disegno' ? 'Da ogni lato vedi il tuo disegno intero, così com\'è. Il manichino gli sta dietro e serve solo da scheletro: decide quali ossa muovono ogni pezzo del disegno. Girando si passa da un disegno al successivo.'
        : 'I disegni sono cuciti sulla superficie del manichino: gira come un oggetto vero, ma dove disegno e corpo non combaciano si vedono bordi frastagliati e pezzi doppi.'),
      geo('Aderenza al disegno', { min: 0, max: 1.4, step: 0.05, val: S.aderenza, fmt: percento, su: x => { S.aderenza = x; } }),
      nota('Dove il disegno è più largo del corpo (armatura, pantaloni, capelli) il manichino si gonfia fino al suo bordo: così ogni pezzo del disegno trova il suo osso.'),
      S.modo === 'pelle' && cursore('Diffusione del colore sulle cuciture', { min: 0, max: 1, step: 0.05, val: S.sfuma, fmt: percento, su: x => { S.sfuma = x; lab.tocca(); }, fine: salvaLab }),
      S.modo === 'pelle' && spunta('Mostra quello che sporge dal corpo', S.sporgenze, x => { S.sporgenze = x; lab.tocca(); salvaLab(); }, 'spada, coda dei capelli: restano piatti'),
      el('label', { class: 'spunta' }, el('input', { type: 'checkbox', checked: cam.mostra !== 'fuso', onchange: ev => { cam.mostra = ev.target.checked ? 'nudo' : 'fuso'; lab.tocca(); } }), el('span', { text: 'Mostra la forma senza i disegni' })),
      el('label', { class: 'spunta' }, el('input', { type: 'checkbox', checked: cam.gira, onchange: ev => { cam.gira = ev.target.checked; if (cam.gira && cam.scelta >= 0) scegliVista(cam.scelta); } }), el('span', { text: 'Gira da solo' }), el('small', { text: 'per guardarlo da tutti i lati' }))),
    sezione(el('h3', { text: '4 · Il movimento' }),
      el('label', { class: 'spunta' }, el('input', { type: 'checkbox', checked: !!cam.cammina, onchange: ev => { cam.cammina = ev.target.checked; if (cam.cammina && cam.scelta >= 0) scegliVista(cam.scelta); lab.tocca(); } }), el('span', { text: 'Cammina sul posto' }), el('small', { text: 'lo scheletro muove gambe e braccia' })),
      nota('Capelli e coda seguono la testa; la spada e gli altri oggetti seguono i fianchi; i bordi di maniche e pantaloni seguono braccia e gambe.')),
    sezione(el('h3', { text: '5 · Nelle scene' }),
      testo('Nome del personaggio', persDi('lab').nome, x => { persDi('lab').nome = x || 'Personaggio'; }),
      nota('Il personaggio è già tra gli attori: in una sequenza lo scegli alla voce «Personaggio». Cammina sul pavimento della scena, prende la sua luce e fa ombra.'),
      el('div', { class: 'azioni' }, pulsante('Mettilo nella sequenza aperta', () => { seq().attore.personaggio = 'lab'; fissa(); vaiArea('sequenza'); }, { class: 'b primo' }))),
    sezione(el('h3', { text: 'Un altro personaggio' }),
      nota('Il Laboratorio tiene un personaggio alla volta. Per farne uno nuovo si tolgono disegni e tavole di questo.'),
      el('div', { class: 'azioni' },
        pulsante(confermaVuoto ? 'Conferma: tolgo disegni e tavole' : 'Ricomincia da un manichino vuoto', () => { if (!confermaVuoto) { confermaVuoto = true; proprieta(); return; } confermaVuoto = false; lab.svuota(); salvaLab(); liste(); proprieta(); dritta(); }, confermaVuoto ? { class: 'b primo' } : {}),
        pulsante('Rimetti il samurai', async () => { lab.svuota(); avviso('Leggo le tavole…'); await lab.riprendi(LAB_INIZIALE, apriTavola); avviso(''); salvaLab(); liste(); proprieta(); dritta(); })))];
}

/* ---------- la barra, il trasporto, le aree ---------- */
function trasporto() { $('btnSuona').textContent = suona ? 'Pausa' : 'Riproduci'; }
function modo() {
  const s = area === 'sequenza';
  $('mInq').hidden = $('mTutta').hidden = !s; $('mVedi').hidden = area !== 'scene'; $('btnSchermo').hidden = area === 'laboratorio';
  $('mInq').setAttribute('aria-pressed', String(!insieme)); $('mTutta').setAttribute('aria-pressed', String(insieme));
}
function dritta() {
  let s;
  if (area === 'sequenza') {
    const a = sel && sel.tipo === 'azione' ? azioneDi(sel.id) : null, c = sel && sel.tipo === 'camera' ? cameraDi(sel.id) : null;
    if (!sel) s = 'Tocca un blocco sulla linea del tempo per cambiarlo, oppure usa «Aggiungi» per metterne uno nuovo.';
    else if (sel.tipo === 'partenza') s = 'Trascina il segnaposto «Partenza» nell\'anteprima: è il punto da cui il personaggio comincia.';
    else if (a && a.tipo === 'cammina') s = 'Trascina il segnaposto numerato nell\'anteprima: è il punto in cui arriva camminando.';
    else if (a) s = 'Regola la durata nelle proprietà, oppure trascina il bordo destro del blocco sulla linea del tempo.';
    else if (c && c.tipo === 'fissa') s = 'Trascina l\'anteprima per spostare l\'inquadratura; pizzica con due dita o usa la rotellina per avvicinarti.';
    else if (c) s = 'La camera tiene il personaggio al centro: nelle proprietà scegli quanto da vicino.';
    else s = 'Scrivi la battuta nelle proprietà; sulla linea del tempo la sposti trascinandola.';
  } else if (area === 'scene') s = pavAttivo ? (zonaAttiva ? 'Tocca lo sfondo per aggiungere i punti della zona; trascinali per correggerli.' : 'Fai combaciare la griglia azzurra con il pavimento del dipinto, poi sposta il personaggio per controllare la grandezza.')
    : 'Trascina per guardare lo sfondo; pizzica con due dita o usa la rotellina per ingrandire.';
  else if (area === 'laboratorio') s = !lab || !lab.pronto() ? 'Preparo il manichino…' : lab.cam.scelta < 0 ? 'Trascina per girare il personaggio; pizzica o usa la rotellina per avvicinarti. Scegli una vista per appoggiarci un disegno.'
    : lab.S.viste[lab.cam.scelta].masch ? 'Trascina il disegno finché combacia col manichino; pizzica o usa la rotellina per ingrandirlo.' : 'Tocca una figura dell\'elenco per metterla in questa vista.';
  else s = 'Scegli una vista per controllare il disegno; «Cammina sul posto» mostra il passo.';
  $('dritta').textContent = s;
}
function tutto() {
  selValida();
  $('app').dataset.area = area;
  for (const b of document.querySelectorAll('.aree button')) b.setAttribute('aria-selected', String(b.dataset.area === area));
  barra(); trasporto(); modo(); tempo(); liste(); proprieta(); dritta();
  rimonta();
}
function vaiArea(a) { if (a === area) return; area = a; sel = null; suona = false; pavAttivo = false; zonaAttiva = false; insieme = false; tutto(); }
for (const b of document.querySelectorAll('.aree button')) b.addEventListener('click', () => vaiArea(b.dataset.area));
for (const b of document.querySelectorAll('[data-agg]')) b.addEventListener('click', () => aggiungi(b.dataset.agg));
$('btnSuona').addEventListener('click', () => { if (!pronto) return; if (!suona && t >= D - 0.02) vai(0); suona = !suona; trasporto(); });
$('btnInizio').addEventListener('click', () => vai(0));
$('ciclo').addEventListener('change', () => { ciclo = $('ciclo').checked; });
$('zMeno').addEventListener('click', () => { zoomT = Math.max(1, zoomT / 1.5); tempo(); });
$('zPiu').addEventListener('click', () => { zoomT = Math.min(8, zoomT * 1.5); tempo(); });
$('mInq').addEventListener('click', () => { insieme = false; modo(); sporco = true; });
$('mTutta').addEventListener('click', () => { insieme = true; modo(); sporco = true; });
$('mVedi').addEventListener('click', () => { camScena = null; sporco = true; });
$('btnAnnulla').addEventListener('click', () => { if (passoStoria > 0) tornaA(passoStoria - 1); });
$('btnRipeti').addEventListener('click', () => { if (passoStoria < storia.length - 1) tornaA(passoStoria + 1); });
$('nomeProgetto').addEventListener('input', () => { P.nome = $('nomeProgetto').value.slice(0, 60) || 'Il mio anime'; });
$('nomeProgetto').addEventListener('change', fissa);
const aSchermo = () => document.fullscreenElement || document.webkitFullscreenElement;
const cambioSchermo = () => { $('btnSchermo').textContent = aSchermo() ? 'Esci dallo schermo intero' : 'Schermo intero'; palco.engine.resize(); sporco = true; };
document.addEventListener('fullscreenchange', cambioSchermo);
document.addEventListener('webkitfullscreenchange', cambioSchermo);
// a schermo intero i comandi non si vedono: un tocco sull'anteprima fa partire e ferma
tela.addEventListener('click', () => { if (aSchermo() && area === 'sequenza') $('btnSuona').click(); });
$('btnSchermo').addEventListener('click', () => {
  if (aSchermo()) { const esci = document.exitFullscreen || document.webkitExitFullscreen; if (esci) esci.call(document); return; }
  const p = $('palco'), fai = p.requestFullscreen || p.webkitRequestFullscreen;
  if (!fai) { avviso('Su questo dispositivo lo schermo intero non è disponibile.', 5000); return; }
  try { Promise.resolve(fai.call(p)).catch(() => avviso('Qui lo schermo intero non si può aprire.', 5000)); } catch (e) { avviso('Qui lo schermo intero non si può aprire.', 5000); }
});
const guida = apri => { $('guida').hidden = !apri; if (apri) $('guidaChiudi').focus(); else { try { localStorage.setItem(CHIAVE_GUIDA, '1'); } catch (e) { /* niente */ } } };
$('btnGuida').addEventListener('click', () => guida(true));
$('guidaChiudi').addEventListener('click', () => guida(false));
$('guida').addEventListener('click', ev => { if (ev.target === $('guida')) guida(false); });
window.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && !$('guida').hidden) { guida(false); return; }
  const dentro = /^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || '');
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && !dentro) { ev.preventDefault(); (ev.shiftKey ? $('btnRipeti') : $('btnAnnulla')).click(); return; }
  if (dentro || area !== 'sequenza') return;
  if (ev.key === ' ') { ev.preventDefault(); $('btnSuona').click(); }
});

/* ---------- avvio ---------- */
function avvia(caldo) {
  let salvato = null;
  try { salvato = JSON.parse(localStorage.getItem(CHIAVE) || 'null'); } catch (e) { salvato = null; }
  const da = (caldo && caldo.progetto) || salvato;
  if (da) P = MD.normalizza(da);
  if (caldo && ['sequenza', 'scene', 'personaggi', 'laboratorio'].indexOf(caldo.area) >= 0) area = caldo.area;
  storia = [JSON.stringify(P)]; passoStoria = 0;
  scenaSel = seq().scena; persSel = P.personaggi[0].id;
  try { palco = window.StudioPalco.crea($('scena')); palco.conLab(() => (lab && lab.pronto() ? lab : null)); }
  catch (e) { avviso('Su questo dispositivo non riesco ad aprire l\'anteprima: ' + (e && e.message || e)); return; }
  if (window.ResizeObserver) new ResizeObserver(() => { palco.engine.resize(); sporco = true; tempo(); }).observe($('quadro'));
  window.addEventListener('resize', () => { palco.engine.resize(); sporco = true; tempo(); });
  PR.init();
  // il progetto salvato, anche quando cambia da un altro dispositivo
  PR.open('studio', { apply: dati => {
    if (!dati) return;
    const n = MD.normalizza(dati);
    if (PR.canon(n) === PR.canon(P)) return;
    P = n; storia = [JSON.stringify(P)]; passoStoria = 0; montato = ''; t = 0; suona = false;
    try { localStorage.setItem(CHIAVE, storia[0]); } catch (e) { /* niente */ }
    tutto();
  }, ids: d => ((d && d.scene) || []).map(s => s && s.sfondo && s.sfondo.a).filter(Boolean) });
  PR.open('laboratorio', { apply: dati => { if (!dati || !Array.isArray(dati.viste)) return; labDaDb = dati; if (lab && lab.pronto()) lab.riprendi(dati, apriTavola).then(() => { if (area === 'laboratorio') { liste(); proprieta(); } }); },
    ids: d => ((d && d.tavole) || []).map(t => t && t.a).filter(Boolean) });
  PR.on(barra);
  tutto();
  let vista = null; try { vista = localStorage.getItem(CHIAVE_GUIDA); } catch (e) { vista = '1'; }
  if (!vista && !(caldo && caldo.area)) guida(true);
  requestAnimationFrame(now => { ultimo = now; requestAnimationFrame(giro); });
  // per le prove: stato e comandi a mano
  window.STUDIO = { palco, progetto: () => P, stato: () => ({ area, t, D, sel, pronto, insieme, suona }), vai, scegli, vaiArea, aggiungi, fotogramma: dt => { if (pronto) disegna(dt || 0); }, aMano: v => { aMano = !!v; }, prova, lab: () => lab, attore: id => { seq().attore.personaggio = id; fissa(); return rimonta(); },
    avanza: nt => { if (!pronto) return; const dt = Math.max(0, nt - t); t = clamp(nt, 0, D); disegna(dt || 1 / 24); } };
}
const caldo = window.claude && window.claude.hot;
if (caldo && caldo.snapshot) caldo.snapshot(() => ({ area, progetto: P }));
if (caldo && caldo.ready) caldo.ready(d => avvia(d || {})); else avvia((caldo && caldo.data) || {});
})();
