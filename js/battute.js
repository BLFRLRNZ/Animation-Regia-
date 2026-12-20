/* Officina delle battute.
   Una battuta è quello che il personaggio dice e la faccia con cui lo dice. Dal testo il motore ricava i movimenti della bocca:
   poche posizioni (chiusa, socchiusa, aperta) cambiate dodici volte al secondo, come nei dialoghi degli anime.
   Le battute fanno parte del progetto: vengono salvate, e nella scena il pulsante «Parla» le dice una dopo l'altra. */
(function (global) {
'use strict';
const $ = id => document.getElementById(id);
const PR = global.Progetto, clamp = global.AnimeEngine.clamp;
const MAX_LINES = 12, MAX_TEXT = 140, STEP = 1 / 12;
const SAMPLE = { text: 'Ciao! Questa è una battuta di prova.', expr: 'sorriso' };
const tidy = t => (typeof t === 'string' ? t : '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, MAX_TEXT);

/* ---------- dal testo alla bocca ----------
   Ogni sillaba apre la bocca e poi la richiude un po': di più sulle vocali larghe (a, o), del tutto prima di m, b e p.
   Virgole e punti sono pause a bocca chiusa. Restituisce la traccia (una posizione ogni dodicesimo di secondo)
   e, per ogni parola, il momento in cui comincia: serve a seguire una voce vera. */
const OPEN = { a: 2, o: 2, e: 1, i: 1, u: 1, y: 1 };
const letter = ch => ch.normalize('NFD').charAt(0).toLowerCase();
function mouthTrack(text) {
  const str = String(text || ''), track = [0], marks = [];
  let i = 0, word = false, pause = 0, n = 0;
  const start = at => { if (pause) { for (let k = 0; k < pause; k++) track.push(0); pause = 0; } if (!word) { marks.push([at, track.length * STEP]); word = true; } };
  while (i < str.length) {
    const cp = str.codePointAt(i), ch = String.fromCodePoint(cp), b = letter(ch);
    if (b >= 'a' && b <= 'z') {
      start(i);
      let j = i, open = 0;
      while (j < str.length && /[a-z]/.test(letter(str[j])) && !(letter(str[j]) in OPEN)) j++;                       // consonanti
      while (j < str.length && (letter(str[j]) in OPEN)) { open = Math.max(open, OPEN[letter(str[j])]); j++; }      // vocali: conta la più larga
      if (!open) track.push(0);                                                                                     // consonanti senza vocale: «mmm», «pst»
      else { const next = j < str.length ? letter(str[j]) : ''; track.push(open, /[mbp]/.test(next) ? 0 : open === 2 ? 1 : 0); }
      i = Math.max(j, i + 1);
      continue;
    }
    if ((b >= '0' && b <= '9') || cp > 0x2e7f) { start(i); track.push(n++ % 2 ? 1 : 2, n % 3 ? 0 : 1); }            // cifre, e scritture a sillabe o ideogrammi: un'apertura per segno
    else if (/[.!?…]/.test(ch)) { pause = Math.max(pause, 5); word = false; }
    else if (/[,;:]/.test(ch)) { pause = Math.max(pause, 3); word = false; }
    else if (/[—–\n]/.test(ch)) { pause = Math.max(pause, 3); word = false; }
    else if (/\s/.test(ch)) word = false;
    i += ch.length;
  }
  track.push(0);
  return { track, marks, text: marks.length > 0 };
}
/* Il momento della traccia a cui corrisponde un punto del testo (l'inizio della parola che lo contiene). */
function timeAt(marks, index) {
  let t = null;
  for (const m of marks) { if (m[0] > index) break; t = m[1]; }
  return t;
}

/* Ripulisce quello che arriva dall'archivio: al massimo dodici battute, testi corti, espressioni che esistono. */
function clean(raw, exprs) {
  const out = { list: [], sub: true, close: true, voice: false };
  if (!raw || typeof raw !== 'object') return out;
  for (const l of (Array.isArray(raw.list) ? raw.list : [])) {
    if (!l || typeof l !== 'object' || typeof l.id !== 'string' || !/^[\w-]{1,40}$/.test(l.id) || out.list.length >= MAX_LINES || out.list.some(x => x.id === l.id)) continue;
    out.list.push({ id: l.id, text: tidy(l.text), expr: exprs.indexOf(l.expr) >= 0 ? l.expr : 'neutra' });
  }
  out.sub = raw.sub !== false; out.close = raw.close !== false; out.voice = raw.voice === true;
  return out;
}

function setup(ctx) {
  const engine = ctx.engine, cast = ctx.cast, actor = cast.actor, face = cast.face;
  const EXPRS = face.list.map(e => e[0]);
  // L: le battute e quello che si sta guardando nell'officina; O: come si parla; T: la battuta che si sta dicendo adesso
  const L = { list: [], sel: -1, draft: Object.assign({}, SAMPLE), turn: 0, open: false, note: '', frame: { fx: 0.5, fw: 1, y0: 0.1, y1: 0.86 } };
  const O = { sub: true, close: true, voice: false };
  const T = { on: false, where: '', until: Infinity, text: false, t0: 0, len: 0 };
  const panel = $('talkPanel'), sub = $('sub');
  const synth = global.speechSynthesis, canVoice = !!(synth && global.SpeechSynthesisUtterance);
  const V = { u: null, timer: 0, failed: false };
  const cur = () => L.list[L.sel] || L.draft;
  const say = t => { L.note = t; $('tkStatus').textContent = t + (t ? ' ' : '') + PR.label(); };
  const commit = () => PR.save('battute', { list: L.list, sub: O.sub, close: O.close, voice: O.voice });

  /* ---------- la voce di prova: quella che il dispositivo ha già, se ne ha una ---------- */
  function voiceStop() {
    clearTimeout(V.timer);
    if (!V.u) return;
    V.u = null;
    try { synth.cancel(); } catch (e) { /* niente voce da fermare */ }
  }
  // la voce non è partita o si è interrotta: la bocca va avanti da sola, con i suoi tempi
  function voiceLost(u, tell) {
    if (V.u !== u) return;
    voiceStop();
    const s = actor.say;
    if (s) { s.wait = false; s.hold = false; }
    if (tell && !V.failed) { V.failed = true; if (L.open) say('La voce di questo dispositivo non è partita: la bocca si muove lo stesso.'); }
  }
  function voiceStart(text, tr) {
    let u;
    try {
      synth.cancel();
      u = V.u = new global.SpeechSynthesisUtterance(text);
      u.lang = /[\u3040-\u30ff\u4e00-\u9fff]/.test(text) ? 'ja-JP' : (document.documentElement.lang === 'it' ? 'it-IT' : document.documentElement.lang || 'it-IT');
      const want = u.lang.slice(0, 2).toLowerCase(), all = synth.getVoices() || [], fit = v => v && typeof v.lang === 'string' && v.lang.toLowerCase().indexOf(want) === 0;
      const v = all.find(x => fit(x) && x.localService) || all.find(fit);
      if (v) u.voice = v;
      // la voce detta i tempi: la bocca parte quando parte lei, si riallinea a ogni parola e si ferma quando lei finisce
      u.onstart = () => { if (V.u !== u) return; clearTimeout(V.timer); const s = actor.say; if (s && s.wait) { s.t = 0; s.wait = false; } };
      u.onboundary = e => { const s = actor.say; if (V.u !== u || !s || s.wait || e.name === 'sentence') return; const t = timeAt(tr.marks, e.charIndex); if (t !== null && t < s.track.length * s.step) s.t = t; };
      u.onend = () => {
        if (V.u !== u) return;
        V.u = null; clearTimeout(V.timer);
        const s = actor.say;
        if (!s) return;
        if (s.wait) { s.wait = false; s.hold = false; return; }       // è finita senza mai cominciare: la bocca fa da sé
        actor.hush(); ended();
      };
      u.onerror = () => voiceLost(u, true);
      synth.speak(u);
      V.timer = setTimeout(() => voiceLost(u, true), 1800);
    } catch (e) { if (u) voiceLost(u, true); else { const s = actor.say; if (s) { s.wait = false; s.hold = false; } } }
  }

  /* ---------- dire una battuta ---------- */
  function showSub(text) { sub.textContent = text; sub.hidden = false; }
  function ended() { T.until = engine.time + (T.text ? 0.9 : 1.5); }      // finita la bocca, la faccia resta ancora un momento
  function finish() {
    if (!T.on) return;
    const where = T.where;
    T.on = false; T.until = Infinity;
    sub.hidden = true; sub.textContent = '';
    if (where === 'scene') actor.setExpr('neutra'); else if (L.open) actor.setExpr(cur().expr);
    ctx.onSpeak(false, where);
    ui();
  }
  function quiet() { voiceStop(); actor.hush(); finish(); }
  function speak(line, where) {
    quiet();
    const text = tidy(line.text).trim(), tr = mouthTrack(text), voice = O.voice && canVoice && tr.text && !V.failed;      // una voce che non è partita non si riprova a ogni battuta
    T.on = true; T.where = where; T.until = Infinity; T.text = tr.text; T.t0 = engine.time; T.len = tr.track.length * STEP;
    actor.setExpr(line.expr);
    actor.speak(tr.track, STEP, ended, voice ? { wait: true, hold: true } : null);
    if (O.sub && text) showSub(text);
    if (voice) voiceStart(text, tr);
    ctx.onSpeak(true, where, tr.track.length * STEP);
    ui();
  }
  /* A ogni fotogramma: finita la battuta e passato il momento di attesa, tutto torna a riposo. */
  function update(time) {
    if (!T.on) return;
    if (V.u && time - T.t0 > T.len + 8) voiceLost(V.u, false);            // una voce che non dice mai di aver finito non tiene la bocca in moto per sempre
    if (time >= T.until) finish();
  }
  /* Nella scena: la prossima battuta della lista (o quella di prova, se non ce ne sono ancora). */
  function next() {
    const list = L.list.length ? L.list : [SAMPLE];
    speak(list[L.turn % list.length], 'scene');
    L.turn = (L.turn + 1) % list.length;
  }

  /* ---------- il pannello ---------- */
  function chip(box, text, data, pressed, off) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.textContent = text;
    for (const k in data) b.dataset[k] = data[k];
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    if (off) b.disabled = true;
    box.append(b);
    return b;
  }
  function ui() {
    if (!L.open) return;
    const line = cur(), real = L.sel >= 0, list = $('tkList'), ex = $('tkExpr');
    list.textContent = '';
    L.list.forEach((l, i) => chip(list, String(i + 1), { line: i }, i === L.sel).setAttribute('aria-label', 'Battuta ' + (i + 1) + (l.text ? ': ' + l.text : ', senza parole')));
    if (L.list.length < MAX_LINES) chip(list, '+ Nuova', { line: 'new' }, !real);
    $('tkTitle').textContent = real ? 'Battuta ' + (L.sel + 1) : L.list.length ? 'Battuta nuova' : 'Battuta di prova';
    if (document.activeElement !== $('tkText')) $('tkText').value = line.text;
    ex.textContent = '';
    for (const [id, name] of face.list) chip(ex, name, { expr: id }, id === line.expr, !face.has(id));
    $('tkPlay').textContent = T.on && T.where === 'shop' ? 'Ferma' : 'Prova';
    $('tkDelete').hidden = !real;
    $('tkSub').checked = O.sub; $('tkNear').checked = O.close; $('tkVoice').checked = O.voice; $('tkVoiceRow').hidden = !canVoice;
    // con disegni caricati può mancare qualche testa: lo si dice, invece di lasciare un pulsante che non fa niente
    const missing = face.list.some(e => !face.has(e[0])), mute = !face.talks();
    const note = mute ? 'Con i tuoi disegni la bocca non si muove ancora: nell\'officina del personaggio incornicia la testa «Bocca aperta».' : missing ? 'Per le espressioni spente manca la testa corrispondente: si aggiunge nell\'officina del personaggio.' : '';
    $('tkNote').textContent = note; $('tkNote').hidden = !note;
  }
  /* Quello che si vede sul viso mentre si lavora: l'espressione della battuta scelta. */
  function show() { if (L.open && !T.on) actor.setExpr(cur().expr); ui(); }
  /* Ogni modifica passa di qui: la battuta di prova o quella nuova diventano vere al primo ritocco. */
  function edit(change) {
    if (L.sel < 0) {
      if (L.list.length >= MAX_LINES) return;
      L.list.push({ id: 'b' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), text: tidy(L.draft.text), expr: L.draft.expr });
      L.sel = L.list.length - 1;
    }
    change(L.list[L.sel]);
    commit();
  }
  $('tkList').addEventListener('click', e => {
    const b = e.target.closest('[data-line]');
    if (!b) return;
    quiet(); calmDelete(); say('');
    if (b.dataset.line === 'new') { L.sel = -1; L.draft = L.list.length ? { text: '', expr: 'neutra' } : Object.assign({}, SAMPLE); }
    else L.sel = clamp(Number(b.dataset.line), 0, L.list.length - 1);
    L.turn = Math.max(0, L.sel);
    show();
    if (L.sel < 0) $('tkText').focus({ preventScroll: true });
  });
  $('tkText').addEventListener('input', e => {
    const v = tidy(e.target.value);
    if (L.sel < 0 && !v.trim() && !L.draft.text) return;                 // una battuta nuova resta in sospeso finché non c'è scritto qualcosa
    edit(l => { l.text = v; });
    ui();
  });
  $('tkText').addEventListener('blur', e => { e.target.value = cur().text; });
  $('tkExpr').addEventListener('click', e => {
    const b = e.target.closest('[data-expr]');
    if (!b || b.disabled || EXPRS.indexOf(b.dataset.expr) < 0) return;
    quiet();
    edit(l => { l.expr = b.dataset.expr; });
    show();
  });
  $('tkPlay').addEventListener('click', () => { if (T.on && T.where === 'shop') quiet(); else speak(cur(), 'shop'); });
  // elimina: il primo tocco chiede conferma, il secondo esegue
  const delBtn = $('tkDelete'), delText = delBtn.textContent;
  let armed = 0;
  const calmDelete = () => { clearTimeout(armed); armed = 0; delBtn.textContent = delText; };
  delBtn.addEventListener('click', () => {
    if (L.sel < 0) return;
    if (!armed) { delBtn.textContent = 'Confermi?'; armed = setTimeout(calmDelete, 5000); return; }
    calmDelete(); quiet();
    L.list.splice(L.sel, 1);
    L.sel = L.list.length ? Math.min(L.sel, L.list.length - 1) : -1;
    if (L.sel < 0) L.draft = Object.assign({}, SAMPLE);
    L.turn = 0;
    commit(); say('Battuta eliminata.'); show();
  });
  for (const [id, key] of [['tkSub', 'sub'], ['tkNear', 'close'], ['tkVoice', 'voice']]) {
    $(id).addEventListener('change', e => {
      O[key] = e.target.checked;
      if (key === 'voice') { V.failed = false; if (!O.voice) voiceStop(); }
      if (key === 'sub' && !O.sub) { sub.hidden = true; }
      commit();
    });
  }

  /* ---------- apertura e chiusura ---------- */
  // dove tenere il viso sullo schermo mentre si lavora: al centro dello spazio lasciato libero dal pannello
  function measure() {
    if (panel.hidden) return;
    const r = panel.getBoundingClientRect(), w = global.innerWidth, h = global.innerHeight;
    L.frame = r.width > w * 0.9 ? { fx: 0.5, fw: 1, y0: 0.12, y1: clamp(r.top / h - 0.02, 0.3, 0.96) } : { fx: clamp(r.left / w / 2, 0.22, 0.5), fw: clamp(r.left / w, 0.3, 1), y0: 0.1, y1: 0.9 };
  }
  function open() {
    if (L.open) return;
    quiet();
    L.open = true;
    panel.hidden = false;
    document.body.classList.add('pose-open', 'talk-open');
    if (L.sel < 0 && L.list.length) L.sel = 0;
    measure();
    ctx.onOpen(true);
    actor.rest(); actor.dir = actor.face = 1;          // qui il personaggio sta fermo, rivolto a destra
    show(); say(L.note);
    $('tkClose').focus({ preventScroll: true });
  }
  function close() {
    if (!L.open) return;
    quiet();
    L.open = false;
    panel.hidden = true;
    document.body.classList.remove('pose-open', 'talk-open');
    calmDelete();
    actor.setExpr('neutra');
    L.turn = Math.max(0, L.sel);
    ctx.onOpen(false);
  }
  $('tkClose').addEventListener('click', close);
  global.addEventListener('resize', measure);
  if (global.ResizeObserver) new global.ResizeObserver(measure).observe(panel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) voiceStop(); });

  /* Quello che l'archivio contiene (all'apertura della pagina, o quando cambia da un altro dispositivo). */
  function remote(raw) {
    const c = clean(raw, EXPRS);
    if (PR.canon(c) === PR.canon({ list: L.list, sub: O.sub, close: O.close, voice: O.voice })) return;
    if (document.activeElement === $('tkText') && L.open) return;        // qui si sta scrivendo: vale quello che si scrive
    const id = L.list[L.sel] && L.list[L.sel].id;
    L.list = c.list; O.sub = c.sub; O.close = c.close; O.voice = c.voice;
    L.sel = c.list.findIndex(l => l.id === id);
    if (L.sel < 0 && L.open && c.list.length) L.sel = 0;
    if (!c.list.length) L.draft = Object.assign({}, SAMPLE);
    L.turn = 0;
    if (L.open) show();
  }
  PR.open('battute', { apply: remote, ids: () => [] });
  PR.on(() => { if (L.open) say(L.note); });

  return { open, close, next, update, quiet, speak, isOpen: () => L.open, frame: () => L.frame, talking: () => T.on, state: { L, O, T, V }, track: mouthTrack, sample: SAMPLE };
}
global.Battute = { setup, mouthTrack, timeAt, clean };
})(window);
