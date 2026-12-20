/* Salvataggio del progetto.
   I dati (personaggio, scena) stanno nell'archivio della pagina, un documento per ciascuno; le immagini caricate nel suo deposito di file.
   Regole seguite qui:
   - non si scrive mai sopra dati che l'archivio non ha ancora confermato;
   - una scrittura alla volta per documento, e solo se qualcosa è cambiato davvero;
   - se l'archivio non c'è, tutto continua a funzionare ma resta solo in questa visita. */
(function (global) {
'use strict';
const st = { db: null, assets: null, assetsP: null, ready: false, slow: false, msg: 'attesa' };
const docs = {}, subs = [];
const ID = /^[\w.~:@+-]{1,200}$/;
const GONE = ['revoked', 'not_granted', 'capability_disabled', 'capability_removed'];   // l'archivio non è più raggiungibile da questa visita
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clone = v => JSON.parse(JSON.stringify(v));
/* Testo uguale per dati uguali, anche se l'archivio restituisce le chiavi in un altro ordine. */
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, n) => { o[n] = x[n]; return o; }, {}) : x));
const emit = () => { for (const f of subs) { try { f(st); } catch (e) { /* un ascoltatore rotto non blocca gli altri */ } } };
// aspetta una promessa per un tempo massimo; se non arriva o fallisce restituisce undefined
const wait = (p, ms) => new Promise(res => {
  let done = false;
  const end = v => { if (!done) { done = true; clearTimeout(t); res(v); } }, t = setTimeout(() => end(undefined), ms);
  Promise.resolve(p).then(end, () => end(undefined));
});

function refresh() {
  const list = Object.keys(docs).map(k => docs[k]), some = f => list.some(f);
  let m;
  if (!st.ready) m = st.slow ? 'lento' : 'attesa';
  else if (!st.db) m = 'locale';
  else if (some(d => d.conflict)) m = 'conflitto';
  else if (some(d => d.ro)) m = 'sola lettura';
  else if (some(d => d.dead && !d.ok)) m = 'locale';
  else if (some(d => d.fail === 'quota_exceeded')) m = 'pieno';
  else if (some(d => d.fail)) m = some(d => d.fail && d.retry) ? 'riprovo' : 'errore';
  else if (some(d => !d.ok || (d.applying && !d.loaded))) m = st.slow ? 'lento' : 'attesa';      // il progetto salvato non è ancora tornato
  else if (some(d => d.stuck)) m = 'fermo';
  else if (some(d => d.busy || d.next)) m = 'in corso';
  else m = 'attivo';
  st.msg = m;
  emit();
}

/* Avvio: non blocca la pagina. L'archivio e il deposito si accendono quando rispondono (può volerci più di un minuto, oppure mai). */
function init() {
  const c = global.claude;
  setTimeout(() => { st.slow = true; refresh(); }, 10000);          // oltre questo tempo non si aspetta più per lasciar lavorare
  if (!c || typeof c.use !== 'function') { st.ready = true; refresh(); return; }
  const ask = name => Promise.resolve().then(() => c.use(name)).then(v => v || null, () => null);
  ask('db').then(v => { st.db = v; st.ready = true; if (v) for (const k in docs) listen(docs[k]); refresh(); });
  st.assetsP = ask('assets').then(v => { st.assets = v; return v; });
}

/* Una risposta dell'archivio per un documento. */
function got(d, snap) {
  const m = (snap && snap.metadata) || {}, cached = !!m.fromCache;
  if (!snap || m.hasPendingWrites) return;                     // è l'eco di una nostra scrittura non ancora confermata
  if (cached && !snap.exists) return;                          // «niente» letto da una copia vecchia non vuol dire che non ci sia niente
  const data = snap.exists ? clone(snap.data()) : null, json = canon(data), first = !cached && !d.ok;
  if (cached) {
    // copia non confermata: la si mostra soltanto, e solo se qui non è ancora stato fatto niente
    if (!d.ok && d.shown === undefined && !d.next) show(d, data, json);
    return;
  }
  d.ok = true;
  if (d.busy || d.next) {
    if (first) {
      // c'erano modifiche fatte prima della conferma: valgono solo se partivano da quello che l'archivio ha davvero
      if (json === d.shown || (d.shown === undefined && data === null)) { d.shown = json; clearTimeout(d.timer); d.timer = setTimeout(() => flush(d), 300); }
      else { d.conflict = true; d.next = null; }
    }
    refresh();
    return;                                                    // altrimenti vince la modifica fatta qui, che sta per essere scritta
  }
  if (json !== d.shown) show(d, data, json);
  if (!d.applying) d.loaded = true;
  refresh();
}
function show(d, data, json) {
  d.shown = json;
  let p;
  try { p = d.apply ? d.apply(data) : null; } catch (e) { p = null; }
  if (p && typeof p.then === 'function') { d.applying++; const end = () => { d.applying--; if (d.ok && !d.applying) d.loaded = true; refresh(); }; p.then(end, end); }
  refresh();
}
function listen(d) {
  if (d.ref || !st.db) return;
  try {
    d.ref = st.db.doc('progetto/' + d.name);
    d.ref.onSnapshot(snap => got(d, snap), () => { d.dead = true; refresh(); });
  } catch (e) { d.dead = true; refresh(); }
}
/* Apre un documento del progetto. o.apply(dati | null) deve mostrare quello che l'archivio contiene (anche quando cambia da un altro dispositivo);
   o.ids(dati) elenca i file del deposito a cui i dati puntano. */
function open(name, o) {
  const d = docs[name] = { name, apply: o.apply, ids: o.ids, shown: undefined, ok: false, loaded: false, next: null, busy: false, timer: 0, tries: 0, fail: '', retry: false, applying: 0 };
  listen(d);
  refresh();
}

/* Dopo una scrittura riuscita toglie dal deposito i file a cui il documento non punta più.
   Aspetta qualche secondo e ricontrolla: se nel frattempo un altro dispositivo ha rimesso in uso quel file, lo lascia stare. */
function tidy(d, old, body) {
  if (!st.assets || !d.ids || old === undefined) return;
  let before = [], now = [];
  try { before = d.ids(JSON.parse(old)) || []; now = d.ids(body) || []; } catch (e) { return; }
  for (const id of before) if (ID.test(id) && now.indexOf(id) < 0) setTimeout(() => { if (!uses(d, id)) forget(id); }, 8000);
}
function uses(d, id) {
  try {
    const seen = [d.next];
    if (d.shown) seen.push(JSON.parse(d.shown));
    return seen.some(x => x && (d.ids(x) || []).indexOf(id) >= 0);
  } catch (e) { return true; }                                   // nel dubbio il file resta
}
function forget(id) {
  if (!st.assets || typeof id !== 'string' || !ID.test(id)) return;
  try { Promise.resolve(st.assets.delete(id)).catch(() => {}); } catch (e) { /* resta un file in più, niente di grave */ }
}

async function flush(d) {
  if (d.busy || !d.next || !d.ok || d.conflict || d.ro || !d.ref) return;
  const body = d.next, json = canon(body);
  d.next = null; d.retry = false;
  if (json === d.shown) { d.fail = ''; refresh(); return; }       // niente di cambiato: non si scrive
  d.busy = true; d.stuck = false;
  const slowT = setTimeout(() => { d.stuck = true; refresh(); }, 12000);
  refresh();
  let code = '';
  for (let i = 0; i < 2; i++) {
    try { await d.ref.set(body); code = ''; break; }
    catch (e) { code = (e && e.code) || 'unavailable'; if (i || code !== 'unavailable') break; await sleep(700 + Math.random() * 1300); }
  }
  clearTimeout(slowT);
  d.busy = false; d.stuck = false;
  if (!code) {
    const old = d.shown;
    d.shown = json; d.fail = ''; d.tries = 0;
    tidy(d, old, body);
    if (d.next) { clearTimeout(d.timer); d.timer = setTimeout(() => flush(d), 300); }
  } else if (code === 'invalid_argument' || code === 'transform_error') d.ro = true;      // qui non si può scrivere: non si insiste
  else if (GONE.indexOf(code) >= 0) { d.dead = true; d.ok = false; }
  else {
    d.fail = code;
    if (!d.next) d.next = body;                                   // resta da salvare
    if (code !== 'quota_exceeded' && d.tries < 3) { d.retry = true; clearTimeout(d.timer); d.timer = setTimeout(() => flush(d), [5000, 20000, 60000][d.tries++]); }
  }
  refresh();
}
/* Salva un documento: raggruppa le modifiche ravvicinate. Va chiamato solo quando chi usa la pagina ha cambiato qualcosa. */
function save(name, data) {
  const d = docs[name];
  if (!d || d.conflict || d.ro || (st.ready && !st.db) || (d.dead && !d.ok)) return false;
  d.next = clone(data); d.tries = 0; d.retry = false;
  clearTimeout(d.timer);
  if (d.ok) d.timer = setTimeout(() => flush(d), 900);            // se la conferma non c'è ancora, parte quando arriva
  refresh();
  return true;
}

/* Mette un file nel deposito della pagina: { id } oppure { id: null, why: motivo }. */
async function upload(blob, type) {
  const a = st.assets || (st.assetsP ? await wait(st.assetsP, 8000) : null);
  if (!a) return { id: null, why: 'locale' };
  for (let i = 0; i < 2; i++) {
    try {
      const r = await a.upload(blob, type ? { type } : undefined);
      return r && typeof r.id === 'string' && ID.test(r.id) ? { id: r.id } : { id: null, why: 'upstream_error' };
    } catch (e) {
      const code = (e && e.code) || 'upstream_error';
      if (i || code !== 'store_unavailable') return { id: null, why: code };
      await sleep(900 + Math.random() * 1100);
    }
  }
  return { id: null, why: 'upstream_error' };
}
/* Perché un file non è stato salvato, in parole semplici (masc: si parla di un foglio e non di un'immagine). */
function why(code, masc) {
  const o = masc ? 'o' : 'a', no = 'Qui non posso salvarl' + o;
  return ({ locale: no, not_granted: no, capability_disabled: no, capability_removed: no, too_large: 'È troppo pesante per essere salvat' + o + ' (il massimo è 32 MB)',
    quota_or_state: 'Lo spazio per i file di questa pagina è pieno', rate_limited: 'Troppi caricamenti uno dietro l\'altro' })[code] || 'Non sono riuscito a salvarl' + o;
}
/* Carica un'immagine; se dopo mezzo minuto non è arrivata si considera non riuscita, così niente resta in attesa per sempre. */
const image = src => new Promise((res, rej) => {
  const im = new Image(), t = setTimeout(() => rej(new Error('immagine troppo lenta')), 30000);
  im.onload = () => { clearTimeout(t); res(im); };
  im.onerror = () => { clearTimeout(t); rej(new Error('immagine non leggibile')); };
  im.src = src;
});
/* Frase da mostrare nelle officine. */
function label() {
  return ({
    attesa: 'Riprendo il progetto salvato…',
    lento: 'Il salvataggio non risponde ancora: quello che fai resta per ora solo su questa pagina.',
    attivo: 'Salvataggio automatico attivo.',
    'in corso': 'Salvataggio in corso…',
    fermo: 'Il salvataggio non risponde: continua da solo appena torna il collegamento.',
    locale: 'Qui il salvataggio non è disponibile: le modifiche restano finché tieni aperta la pagina.',
    'sola lettura': 'Qui non hai il permesso di salvare: le modifiche restano finché tieni aperta la pagina.',
    pieno: 'Lo spazio del progetto è pieno: le ultime modifiche non sono salvate.',
    riprovo: 'Non sono riuscito a salvare le ultime modifiche. Riprovo tra poco.',
    errore: 'Non sono riuscito a salvare le ultime modifiche.',
    conflitto: 'Il progetto salvato è arrivato in ritardo ed è diverso da questo: per non perderlo non salvo queste modifiche. Riapri la pagina per riprenderlo.'
  })[st.msg] || '';
}
global.Progetto = { st, init, open, save, upload, forget, why, image, label, canon, waiting: () => st.msg === 'attesa', urlOf: id => '/_blob/' + id, on: f => { subs.push(f); }, ID };
})(window);
