/* Officina delle tavole.
   Un personaggio da tavola è disegnato intero in più viste (profilo, tre quarti, fronte, spalle); sotto ogni vista c'è uno scheletro
   (tavola/rig.json: ossa, rete di triangoli, pesi, quanto è libera la stoffa). Il motore piega il disegno sulle ossa, la stoffa ha la sua
   fisica, e per voltarsi le viste si danno il cambio.

   Il pavimento: il dipinto della scena è un'immagine piatta, ma ha la sua prospettiva. Il pavimento la descrive (orizzonte, punto di fuga,
   altezza della camera, prospettiva, zona calpestabile, sole) e il motore ne ricava dove sta il suolo: lì la ragazza appoggia l'orlo, lì
   cadono le ombre. Si imposta con lo strumento pavimento e si salva nel progetto.

   La camera: è una camera 2D, come quella che scorre sui fondali dipinti degli anime. Sposta e ingrandisce insieme il dipinto e la ragazza,
   così lei non scivola mai sul pavimento. Va da sola (camera automatica) oppure la si guida col dito. */
(async function () {
'use strict';
const $ = id => document.getElementById(id);
const stato = $('stato');
const dire = s => { stato.textContent = s || ''; stato.hidden = !s; };
try {
  const AE = window.AnimeEngine, AF = window.AnimeFisica, AT = window.AnimeTavola, PR = window.Progetto, clamp = AE.clamp;
  const VH = 1080;
  const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const mix = (A, B, k) => ({ zoom: A.zoom + (B.zoom - A.zoom) * k, tx: A.tx + (B.tx - A.tx) * k, ty: A.ty + (B.ty - A.ty) * k });
  const copia = v => JSON.parse(JSON.stringify(v));

  /* ---------- le regolazioni, ricordate su questo dispositivo ---------- */
  const CHIAVE = 'motore-anime.officina-tavole';
  const reg = { scena: 'strada', passi: 1.1, lato: 1, su: 1, brezza: 1, piatto: true, luce: true, stoffa: true };
  try { Object.assign(reg, JSON.parse(localStorage.getItem(CHIAVE) || '{}')); } catch (e) { /* valori di partenza */ }
  if (reg.scena === 'pavimento') reg.scena = 'strada';
  const salva = () => { try { localStorage.setItem(CHIAVE, JSON.stringify(reg)); } catch (e) { /* va bene lo stesso */ } };

  /* ---------- il pavimento della strada dei ciliegi ----------
     oriz e fuga: altezza dell'orizzonte e punto di fuga della strada, in frazioni del dipinto; altezza: della camera, in metri;
     prosp: la prospettiva (la focale, in altezze del dipinto); sole: dove sta il sole nel dipinto; area: i bordi della zona calpestabile. */
  const PAV0 = { oriz: 0.592, fuga: 0.681, altezza: 1.2, prosp: 0.89, sole: [0.86, 0.02],
    area: [[0, 1], [0, 0.9], [0.33, 0.77], [0.6, 0.63], [0.665, 0.6], [0.7, 0.6], [0.78, 0.68], [0.86, 0.77], [0.92, 0.9], [0.94, 1]] };
  const num = (v, a, b) => typeof v === 'number' && isFinite(v) && v >= a && v <= b;
  const valido = v => v && num(v.oriz, 0.05, 0.95) && num(v.fuga, -0.5, 1.5) && num(v.altezza, 0.2, 5) && num(v.prosp, 0.2, 3) &&
    Array.isArray(v.sole) && v.sole.length === 2 && Array.isArray(v.area) && v.area.every(p => Array.isArray(p) && p.length === 2 && num(p[0], -1, 2) && num(p[1], -1, 2));
  const CHIAVE_PAV = 'motore-anime.pavimento-strada';
  let pav = copia(PAV0);
  try { const v = JSON.parse(localStorage.getItem(CHIAVE_PAV) || 'null'); if (valido(v)) pav = v; } catch (e) { /* niente */ }

  /* ---------- le tavole ---------- */
  const carica = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('non trovo ' + src)); i.src = src; });
  const rig = await (await fetch('tavola/rig.json')).json();
  const lista = [['scena', 'tavola/scena.png']];
  for (const k in rig) {
    lista.push([k, 'tavola/' + rig[k].immagine], [k + ':cel', 'tavola/' + rig[k].immagine.replace('.png', '_cel.png')]);
    if (rig[k].piede) lista.push([k + '_piede', 'tavola/' + rig[k].piede.immagine], [k + '_piede:cel', 'tavola/' + rig[k].piede.immagine.replace('.png', '_cel.png')]);
  }
  const imgs = {};
  let caricate = 0;
  dire(`Carico le tavole… 0 di ${lista.length}`);
  await Promise.all(lista.map(async ([k, src]) => { imgs[k] = await carica(src); caricate++; dire(`Carico le tavole… ${caricate} di ${lista.length}`); }));

  /* ---------- il motore ---------- */
  const canvas = $('stage'), sopra = $('sopra'), engine = new AE.Engine(canvas);
  const cache = new Map(), tex0 = engine.texture.bind(engine);         // ogni immagine diventa una texture una volta sola
  engine.texture = (src, mips) => { if (!cache.has(src)) cache.set(src, tex0(src, mips)); return cache.get(src); };
  if (window.ResizeObserver) new ResizeObserver(() => engine.resize()).observe(canvas);
  window.addEventListener('resize', () => engine.resize());
  const texScena = engine.texture(imgs.scena, false), texImpronta = AT.improntaTex(engine);
  const base = {};
  for (const k in rig) { base[k] = imgs[k]; if (rig[k].piede) base[k + '_piede'] = imgs[k + '_piede']; }
  const disegni = piatto => {
    const out = {};
    for (const k in rig) {
      out[k] = engine.texture(imgs[piatto ? k + ':cel' : k], true);
      if (rig[k].piede) out[k + '_piede'] = engine.texture(imgs[piatto ? k + '_piede:cel' : k + '_piede'], true);
    }
    return out;
  };

  /* ---------- la geometria del pavimento ----------
     "base" sono le coordinate dello schermo senza la camera 2D (zoom 1, nessuno spostamento): lì il dipinto copre la vista come lo
     sistema il motore e il suolo si proietta con orizzonte H, focale F e camera alta E. */
  function geo() {
    const W = engine.view.W, asp = imgs.scena.width / imgs.scena.height;
    const Bh = Math.max(1.04 * VH, 1.08 * W / asp), Bw = Bh * asp;
    const H = 540 + (pav.oriz - 0.5) * Bh, F = pav.prosp * Bh, E = pav.altezza;
    const ib = (u, v) => [W / 2 + (u - 0.5) * Bw, 540 + (v - 0.5) * Bh];
    return {
      W, Bh, Bw, H, F, E, ib,
      bi: (x, y) => [0.5 + (x - W / 2) / Bw, 0.5 + (y - 540) / Bh],
      fb: (X, Z) => [W / 2 + X * F / Z, H + E * F / Z],                                    // dal pavimento allo schermo
      bf: (x, y) => { if (y < H + 1) return null; const Z = E * F / (y - H); return [(x - W / 2) * Z / F, Z]; },
      tanT: (ib(pav.fuga, 0)[0] - W / 2) / F                                              // direzione della strada
    };
  }
  function pavimento(g) {
    const S = sc.scene.setup;
    S.horizon = g.H; S.focal = g.F; S.eye = g.E;
    engine.cam.x = 0; engine.cam.z = 0; engine.cam.y = g.E;
  }

  /* ---------- la luce del dipinto ---------- */
  const lc = document.createElement('canvas'); lc.width = imgs.scena.width; lc.height = imgs.scena.height;
  const lg = lc.getContext('2d', { willReadFrequently: true }); lg.drawImage(imgs.scena, 0, 0);
  const LD = lg.getImageData(0, 0, lc.width, lc.height).data, LW = lc.width, LH = lc.height;
  const lum = (x, y) => { const i = (y * LW + x) * 4; return (0.3 * LD[i] + 0.59 * LD[i + 1] + 0.11 * LD[i + 2]) / 255; };
  // quanto e' illuminato il selciato sotto i suoi piedi (null se i piedi sono fuori dal dipinto)
  function luceSotto(at, g) {
    const s = g.F / at.z, [u, v] = g.bi(g.W / 2 + at.x * s, g.H + g.E * s);
    const cx = u * LW, cy = v * LH, r = Math.max(3, 0.32 * s / g.Bw * LW);
    let L = 0, n = 0;
    for (let y = Math.round(cy - r * 0.4); y <= Math.round(cy + r * 0.2); y++) for (let x = Math.round(cx - r); x <= Math.round(cx + r); x++) {
      if (x < 0 || y < 0 || x >= LW || y >= LH) continue;
      L += lum(x, y); n++;
    }
    return n > 4 ? L / n : null;
  }
  // un punto del pavimento e' al sole? (serve all'ombra portata: sul selciato gia' in ombra non si vede)
  function soleA(g) {
    return (X, Z) => {
      if (Z < 0.3) return 1;
      const s = g.F / Z, [u, v] = g.bi(g.W / 2 + X * s, g.H + g.E * s);
      const x = Math.round(u * LW), y = Math.round(v * LH);
      if (x < 1 || y < 1 || x >= LW - 1 || y >= LH - 1) return 1;
      const L = (lum(x, y) * 2 + lum(x - 1, y) + lum(x + 1, y) + lum(x, y - 1) + lum(x, y + 1)) / 6;
      return clamp((L - 0.36) / 0.22, 0, 1);
    };
  }
  // la direzione dell'ombra: quanto si sposta sul pavimento un punto alto un metro (null se il sole e' sotto l'orizzonte)
  function direzioneSole(g) {
    const [xs, ys] = g.ib(pav.sole[0], pav.sole[1]);
    if (ys > g.H - 8) return null;
    return [(xs - g.W / 2) / (g.H - ys), g.F / (g.H - ys)];
  }

  /* Luce a cel: tinta d'ombra piena (il rapporto ombra/sole del selciato nel dipinto, addolcito) o luce piena. Quando entra nel sole
     un bordo netto scende dalla testa all'orlo; se torna nell'ombra il bordo risale. */
  const OMBRA = [0.6, 0.585, 0.69], NB = [0.331, 0.944], COLORE_OMBRA = [0.16, 0.11, 0.21];
  function luce(sc, dt, g) {
    const at = sc.attrice, node = sc.node, L = sc.luce;
    let k = 1;
    if (!reg.luce) { node.luce = null; at.ombraForza = 1; }
    else {
      const m = luceSotto(at, g);
      if (m !== null) L.liscia = L.liscia === null ? m : L.liscia + (m - L.liscia) * 0.3;
      const vuole = L.liscia === null ? L.verso : L.liscia > 0.47 ? 1 : L.liscia < 0.4 ? 0 : L.verso;
      if (vuole !== L.verso) { L.conta += dt; if (L.conta > 0.15) { L.verso = vuole; L.conta = 0; } } else L.conta = 0;
      L.investe = clamp(L.investe + (L.verso ? 1 : -1) * dt / 0.85, 0, 1);
      k = L.investe * L.investe * (3 - 2 * L.investe);
      const c = 1.98 - k * 2.2;
      node.luce = L.investe >= 1 ? null : { bordo: [NB[0], NB[1], c + NB[0] * at.x], ombra: OMBRA };
    }
    // le ombre per terra: l'impronta sempre, l'ombra portata solo al sole e solo dove il selciato e' illuminato
    at.terra = { cam: engine.cam, sole: direzioneSole(g), luce: k, colore: COLORE_OMBRA, alfa: 0.42, contatto: 0.55, texImpronta, soleA: soleA(g) };
  }

  /* ---------- petali di ciliegio ---------- */
  const ptex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 64, 64);
    gr.addColorStop(0, '#fff2f6'); gr.addColorStop(1, '#f4a9c2');
    g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(58, 14, 58, 44, 36, 60); g.lineTo(32, 54); g.lineTo(28, 60); g.bezierCurveTo(6, 44, 6, 14, 32, 4); g.fill();
    return engine.texture(c, false);
  })();
  // dove guarda la camera 2D, alla profondita' z (i petali nascono attorno a quello che si vede)
  const centroVista = z => { const S = sc.scene.setup; return -(engine.cam.sx || 0) / engine.cam.zoom * z / S.focal; };
  function petali(z, n, size, alpha, seme) {
    const rnd = AE.rng32(seme), mb = new AF.MeshBuilder(ptex, n * 6 + 6), list = [];
    const span = 1920 * z / 1000 * 0.6, alto = 1.2 + 0.6 * 1080 * z / 1000, basso = 1.2 - 0.55 * 1080 * z / 1000;
    for (let i = 0; i < n; i++) list.push({ x: (rnd() - 0.5) * 2.4 * span, y: 1.2 + (rnd() - 0.45) * 1080 * z / 1000 * 1.1, vy: 0.22 + rnd() * 0.3, vx: -0.18 - rnd() * 0.25, a: rnd() * 6.3, w: (rnd() - 0.5) * 4, f: 1.5 + rnd() * 3, ph: rnd() * 6.3, s: size * (0.7 + rnd() * 0.6) });
    return {
      group: 'petali', type: 'mesh', z, pre: false, mirror: false, tint: [1, 1, 1],
      update(dt, eng) {
        const b = 0.6 + 0.4 * reg.brezza;
        for (const p of list) {
          p.y -= p.vy * dt; p.x += (p.vx * b + 0.15 * Math.sin(eng.time * 1.3 + p.ph)) * dt; p.a += p.w * dt;
          if (p.y < Math.max(basso, -0.05)) { p.y = alto + rnd() * 0.3 * z; p.x = centroVista(z) + (rnd() - 0.3) * 2.2 * span; }
        }
      },
      batches(eng) {
        mb.reset();
        for (const p of list) { const fl = Math.abs(Math.cos(eng.time * p.f + p.ph)) * 0.8 + 0.2; mb.quad(p.x, p.y, p.s * fl, p.s, p.a, [0, 0, 1, 1], -alpha); }
        return [mb];
      }
    };
  }
  const setup = zNear => ({ focal: 1000, horizon: 643, eye: 1.2, zFacade: 30, xMin: -400, xMax: 400, zNear });
  const TINTA = [1.0, 0.985, 0.965];

  /* ---------- le scene ---------- */
  const SCENE = {
    strada: {
      desc: 'Di spalle, parte nell\'ombra delle case e passeggia verso la pagoda. Quando mette piede sul selciato al sole, la luce la investe dalla testa all\'orlo.',
      crea() {
        const Z0 = 0.95, Z1 = 9.6, U0 = 0.5624;
        // la linea della strada: parte un poco a sinistra del centro e va verso il punto di fuga (segue il pavimento, anche se cambia)
        const xDiZ = z => { const g = geo(); return (g.ib(U0, 0)[0] - g.W / 2) * Z0 / g.F + (z - Z0) * g.tanT; };
        const { node, attrice } = AT.create(engine, rig, base, { z: Z0, x: xDiZ(Z0), vista: 'dietro', tint: TINTA, vento: -0.3,
          posaBase: { dietro: { braccioS: 6, braccioD: -6, avambraccioS: 2, avambraccioD: -2 } } });
        const scene = { setup: setup(0.5), hazeColor: [0.92, 0.86, 0.95], ground: null,
          nodes: [petali(12, 80, 0.05, 0.9, 11), petali(4.2, 34, 0.032, 0.9, 12), node, petali(0.7, 8, 0.02, 0.8, 13)] };
        attrice.recita([[0.0, 'allontanati', Z0, Z1, xDiZ, false]]);
        return {
          scene, node, attrice, passo: 0.24,
          fine: t => t > 28 || attrice.z >= Z1 - 0.05,
          avanzamento: t => Math.min(1, Math.max(t / 28, (attrice.z - Z0) / (Z1 - Z0))),
          // la camera parte stretta sulla schiena, poi si allarga sulla strada mentre lei si allontana
          camera(t, g) {
            const s = g.F / attrice.z, xb = g.W / 2 + attrice.x * s;
            const A = { zoom: 1.45, tx: xb, ty: g.H + (g.E - 1.28) * s };
            const B = { zoom: 1.0, tx: g.ib(0.589, 0)[0] * 0.85 + xb * 0.15, ty: 540 };
            return mix(A, B, smooth(0.6, 5.5, t));
          },
          dopo() {}
        };
      }
    },
    volta: {
      desc: 'Di profilo, cammina lungo la strada, si ferma e si volta verso di te (tre quarti, poi fronte), mentre la camera si avvicina al viso.',
      crea() {
        const Z = 3.0, g = geo(), xDiU = u => (g.ib(u, 0)[0] - g.W / 2) * Z / g.F;
        const XA = xDiU(0.2282), XB = xDiU(0.4619);
        const { node, attrice } = AT.create(engine, rig, base, { z: Z, x: XA, vista: 'profilo', tint: TINTA, vento: -0.3 });
        const scene = { setup: setup(1.7), hazeColor: [0.92, 0.86, 0.95], ground: null, nodes: [petali(9, 70, 0.05, 0.9, 21), node, petali(2.4, 16, 0.035, 0.85, 22)] };
        attrice.recita([[0.0, 'cammina', XA, XB]]);
        // la giravolta parte quando è arrivata, qualunque sia il passo scelto
        const dopoArrivo = [
          [0.05, ['gesto', { testa: -4, petto: -1 }, -0.006, 0.22]],
          [0.32, ['vista', 'tre_quarti', [0.9, 0.15]]],
          [0.58, ['vista', 'fronte', [0.7, 0.1]]],
          [1.6, ['gesto', { testa: 5, collo: 1.5 }, 0, 0.7]]
        ];
        let arrivo = null, fatti = 0;
        return {
          scene, node, attrice, passo: 0.28,
          fine: t => arrivo !== null && t > arrivo + 4.3,
          avanzamento: t => arrivo === null ? 0.6 * clamp((attrice.x - XA) / (XB - XA), 0, 1) : 0.6 + 0.4 * clamp((t - arrivo) / 4.3, 0, 1),
          // larga sulla strada; quando si volta la camera le va sul viso (tutto il quadro si ingrandisce insieme)
          camera(t, g) {
            const s = g.F / Z, xb = g.W / 2 + attrice.x * s;
            const A = { zoom: 1, tx: g.ib(0.5845, 0)[0], ty: 540 };
            const B = { zoom: 2.0, tx: xb + 0.06 * s, ty: g.H + (g.E - 1.4) * s };
            return mix(A, B, arrivo === null ? 0 : smooth(arrivo + 0.25, arrivo + 2.95, t));
          },
          dopo(t) {
            if (arrivo === null && attrice.meta === null && t > 0.5) arrivo = t;
            while (arrivo !== null && fatti < dopoArrivo.length && t >= arrivo + dopoArrivo[fatti][0]) attrice._ordine([t].concat(dopoArrivo[fatti++][1]));
          }
        };
      }
    },
    // nello strumento pavimento la ragazza sta ferma dove la porti tu
    pavimento: {
      desc: '',
      crea() {
        const g = geo(), p = g.bf(...g.ib(0.62, 0.84)) || [0.4, 4];
        const { node, attrice } = AT.create(engine, rig, base, { z: p[1], x: p[0], vista: 'dietro', tint: TINTA, vento: -0.3,
          posaBase: { dietro: { braccioS: 6, braccioD: -6, avambraccioS: 2, avambraccioD: -2 } } });
        const scene = { setup: setup(0.5), hazeColor: [0.92, 0.86, 0.95], ground: null, nodes: [petali(12, 60, 0.05, 0.9, 31), node] };
        attrice.recita([]);
        return { scene, node, attrice, passo: 0.24, fine: () => false, avanzamento: () => 0, camera: null, dopo() {} };
      }
    }
  };

  /* ---------- la camera 2D ---------- */
  const cam2 = { modo: 'auto', zoom: 1, tx: 960, ty: 540 };          // modo: auto | libera | attrezzo
  function applicaCamera(c, g, lettera) {
    const [bx0, by0] = g.ib(0, 0), [bx1, by1] = g.ib(1, 1);
    const copre = Math.max(g.W / (bx1 - bx0), VH / (by1 - by0));
    const z = clamp(c.zoom, lettera ? Math.min(copre, 0.2) : copre, 4);
    const hw = g.W / 2 / z, hh = 540 / z;
    let tx = c.tx, ty = c.ty;
    if (!lettera) {                                                     // nelle scene il dipinto copre sempre la vista
      tx = 2 * hw > bx1 - bx0 ? (bx0 + bx1) / 2 : clamp(tx, bx0 + hw, bx1 - hw);
      ty = 2 * hh > by1 - by0 ? (by0 + by1) / 2 : clamp(ty, by0 + hh, by1 - hh);
    }
    engine.cam.zoom = z; engine.cam.sx = -z * (tx - g.W / 2); engine.cam.sy = 540 - g.H - z * (ty - g.H);
    cam2.zoom = z; cam2.tx = tx; cam2.ty = ty;
  }
  const vistaDiBase = (g, xb, yb) => [g.W / 2 + engine.cam.sx + engine.cam.zoom * (xb - g.W / 2), g.H + engine.cam.sy + engine.cam.zoom * (yb - g.H)];
  const baseDiVista = (g, vx, vy) => [g.W / 2 + (vx - g.W / 2 - engine.cam.sx) / engine.cam.zoom, g.H + (vy - g.H - engine.cam.sy) / engine.cam.zoom];

  /* ---------- la scena in corso ---------- */
  let sc = null, t = 0, finita = 0, pausa = false, attrezzo = false, scenaPrima = 'strada';
  function stile() {
    AT.stile({ lato: reg.lato, su: reg.su, calcio: 1, stoffa: reg.stoffa ? 1 : 0 });
    if (sc) AT.passo(sc.passo, reg.passi / 2);
  }
  function monta(nome) {
    const nuovo = SCENE[nome] ? nome : 'strada';
    if (nuovo !== 'pavimento') reg.scena = nuovo;
    sc = SCENE[nuovo].crea();
    sc.nome = nuovo;
    sc.luce = { investe: 0, verso: 0, liscia: null, conta: 0 };
    engine.setScene(sc.scene);
    pavimento(geo());
    engine.setBackdrop(texScena);
    Object.assign(engine.env, { rain: 0, wind: -0.35, fog: 0, bloom: 0.3, wet: 0, flash: 0 });
    Object.assign(engine.grade, { exposure: 1.0, contrast: 1.02, sat: 1.03, shadow: [0.0, 0.0, 0.01], high: [1.0, 0.995, 0.99], vignette: 0.05, grain: 0, crush: 0, aberration: 0 });
    engine.groups.rain = false; engine.groups.ground = false;
    sc.attrice.disegni(disegni(reg.piatto));
    t = 0; finita = 0;
    stile();
    for (const b of document.querySelectorAll('[data-scena]')) b.setAttribute('aria-pressed', String(b.dataset.scena === reg.scena));
    $('desc').textContent = SCENE[reg.scena].desc;
  }
  function passo(dt) {
    const g = geo();
    pavimento(g);
    if (!pausa) {
      engine.step(dt); t += dt;
      sc.attrice.brezza = -0.4 * reg.brezza * (0.65 + 0.35 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1));
      sc.dopo(t);
      engine.nearNodes.sort((a, b) => b.z - a.z);
      luce(sc, dt, g);
      if (sc.fine(t)) { finita += dt; if (finita > 1.6) { monta(sc.nome); return; } }
    }
    if (cam2.modo === 'auto' && sc.camera) applicaCamera(sc.camera(t, g), g, false);
    else applicaCamera(cam2, g, cam2.modo === 'attrezzo');
    $('barra').style.width = (100 * sc.avanzamento(t)).toFixed(1) + '%';
  }

  /* ---------- il giro di ogni fotogramma ---------- */
  let ultimo = 0, manuale = false;
  function giro(now) {
    const dt = clamp(((now - ultimo) / 1000) || 1 / 60, 0.001, 0.05);
    ultimo = now;
    if (sc && !document.hidden) { if (!manuale) passo(dt); engine.render(); disegnaSopra(); }
    requestAnimationFrame(giro);
  }

  /* ---------- sopra la scena: le guide dello strumento pavimento ---------- */
  const ctx = sopra.getContext('2d');
  let areaModo = false, presa = null;
  function disegnaSopra() {
    const r = sopra.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (sopra.width !== w || sopra.height !== h) { sopra.width = w; sopra.height = h; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
    if (!attrezzo) return;
    const g = geo(), k = w / g.W;                                       // da unita' della vista a pixel
    ctx.setTransform(k, 0, 0, h / VH, 0, 0);
    const V = (xb, yb) => vistaDiBase(g, xb, yb), px = 1 / k;          // un pixel dello schermo, in unita' della vista
    // la zona calpestabile
    const area = pav.area.map(([u, v]) => V(...g.ib(u, v)));
    const traccia = () => { ctx.beginPath(); area.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
    ctx.save();
    if (area.length >= 3) { traccia(); ctx.fillStyle = 'rgba(86,224,255,0.08)'; ctx.fill(); ctx.clip(); }
    else { ctx.beginPath(); ctx.rect(0, V(0, g.H)[1], g.W, VH); ctx.clip(); }
    // la griglia: quadrati da un metro lungo la strada e di traverso
    const th = Math.atan(g.tanT), d = [Math.sin(th), Math.cos(th)], e = [Math.cos(th), -Math.sin(th)];
    const O = g.bf(...g.ib(0.5, 1)) || [0, 3];
    ctx.lineWidth = 1.4 * px; ctx.strokeStyle = 'rgba(86,224,255,0.6)';
    const linea = punti => {
      ctx.beginPath(); let su = false;
      for (const [X, Z] of punti) { if (Z < 0.4) { su = false; continue; } const p = V(...g.fb(X, Z)); if (su) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); su = true; }
      ctx.stroke();
    };
    for (let b = -16; b <= 16; b++) { const pts = []; for (let a = -6; a <= 60; a += 1) pts.push([O[0] + a * d[0] + b * e[0], O[1] + a * d[1] + b * e[1]]); linea(pts); }
    for (let a = -6; a <= 40; a++) { const pts = []; for (let b = -16; b <= 16; b += 1) pts.push([O[0] + a * d[0] + b * e[0], O[1] + a * d[1] + b * e[1]]); linea(pts); }
    ctx.restore();
    // i bordi della zona e i suoi punti
    if (area.length) {
      ctx.lineWidth = 2 * px; ctx.setLineDash([8 * px, 6 * px]); ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      traccia(); ctx.stroke(); ctx.setLineDash([]);
      for (const [x, y] of area) { ctx.beginPath(); ctx.arc(x, y, (areaModo ? 9 : 6) * px, 0, 6.2832); ctx.fillStyle = areaModo ? '#ffffff' : 'rgba(255,255,255,0.7)'; ctx.fill(); }
    }
    // l'orizzonte e il punto di fuga
    const yh = V(0, g.H)[1], f = V(...g.ib(pav.fuga, pav.oriz));
    ctx.lineWidth = 3 * px; ctx.strokeStyle = '#ffd24a'; ctx.beginPath(); ctx.moveTo(0, yh); ctx.lineTo(g.W, yh); ctx.stroke();
    ctx.font = `${15 * px}px "Zen Kaku Gothic New", system-ui, sans-serif`; ctx.fillStyle = '#ffd24a'; ctx.fillText('orizzonte', 16 * px, yh - 8 * px);
    ctx.lineWidth = 3 * px; ctx.strokeStyle = '#ff5a5a'; ctx.beginPath(); ctx.arc(f[0], f[1], 14 * px, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(f[0] - 22 * px, f[1]); ctx.lineTo(f[0] + 22 * px, f[1]); ctx.moveTo(f[0], f[1] - 22 * px); ctx.lineTo(f[0], f[1] + 22 * px); ctx.stroke();
    // il sole
    const s = V(...g.ib(pav.sole[0], pav.sole[1]));
    ctx.fillStyle = '#ffb648'; ctx.beginPath(); ctx.arc(s[0], s[1], 13 * px, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = '#ffb648'; ctx.lineWidth = 2.5 * px; ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.moveTo(s[0] + Math.cos(a) * 19 * px, s[1] + Math.sin(a) * 19 * px); ctx.lineTo(s[0] + Math.cos(a) * 27 * px, s[1] + Math.sin(a) * 27 * px); }
    ctx.stroke();
    // dove poggia la ragazza
    const at = sc.attrice, piedi = V(...g.fb(at.x, at.z)), sz = engine.cam.zoom * g.F / at.z;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2 * px; ctx.beginPath(); ctx.ellipse(piedi[0], piedi[1], 0.4 * sz, 0.4 * sz * g.E / at.z * 0.9 + 2 * px, 0, 0, 6.2832); ctx.stroke();
  }

  /* ---------- tocchi e trascinamenti ---------- */
  const punti = new Map();
  let pinza = null;
  const vistaDaEvento = (g, ev) => { const r = sopra.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * g.W, (ev.clientY - r.top) / r.height * VH]; };
  const pxVista = g => g.W / Math.max(1, sopra.getBoundingClientRect().width);
  const dentroArea = (u, v) => {
    const A = pav.area; if (A.length < 3) return true;
    let c = false;
    for (let i = 0, j = A.length - 1; i < A.length; j = i++) if ((A[i][1] > v) !== (A[j][1] > v) && u < (A[j][0] - A[i][0]) * (v - A[i][1]) / (A[j][1] - A[i][1]) + A[i][0]) c = !c;
    return c;
  };
  function liberaCamera() { if (cam2.modo === 'auto') { cam2.modo = 'libera'; $('btnAuto').setAttribute('aria-pressed', 'false'); } }
  function zoomIntorno(g, vx, vy, fattore) {
    const b = baseDiVista(g, vx, vy), z = clamp(cam2.zoom * fattore, 0.2, 4);
    const sx = vx - g.W / 2 - z * (b[0] - g.W / 2), sy = vy - g.H - z * (b[1] - g.H);
    cam2.zoom = z; cam2.tx = g.W / 2 - sx / z; cam2.ty = g.H + (540 - g.H - sy) / z;
  }
  sopra.addEventListener('pointerdown', ev => {
    if (!sc) return;
    const g = geo(), [vx, vy] = vistaDaEvento(g, ev), p1 = pxVista(g);
    punti.set(ev.pointerId, [vx, vy]);
    try { sopra.setPointerCapture(ev.pointerId); } catch (e) { /* niente */ }
    if (punti.size === 2) {                                             // due dita: zoom
      const [a, b] = [...punti.values()];
      pinza = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      presa = null; if (!attrezzo) liberaCamera(); return;
    }
    if (attrezzo) {
      const V = (xb, yb) => vistaDiBase(g, xb, yb), vicino = (p, r) => Math.hypot(p[0] - vx, p[1] - vy) < r * p1;
      const s = V(...g.ib(pav.sole[0], pav.sole[1])), f = V(...g.ib(pav.fuga, pav.oriz));
      const at = sc.attrice, sz = engine.cam.zoom * g.F / at.z, piedi = V(...g.fb(at.x, at.z));
      const iA = pav.area.findIndex(([u, v]) => vicino(V(...g.ib(u, v)), 24));
      if (vicino(s, 34)) presa = { cosa: 'sole' };
      else if (vicino(f, 34)) presa = { cosa: 'fuga' };
      else if (iA >= 0) presa = { cosa: 'punto', i: iA };
      else if (Math.abs(vy - V(0, g.H)[1]) < 18 * p1) presa = { cosa: 'orizzonte' };
      else if (Math.abs(vx - piedi[0]) < 0.45 * sz && vy < piedi[1] + 0.15 * sz && vy > piedi[1] - 1.75 * sz) presa = { cosa: 'ragazza', dy: piedi[1] - vy };
      else if (areaModo) { const b = baseDiVista(g, vx, vy); pav.area.push(g.bi(b[0], b[1]).map(x => +x.toFixed(4))); presa = { cosa: 'punto', i: pav.area.length - 1 }; }
      else presa = { cosa: 'scorri', da: [vx, vy], c: { tx: cam2.tx, ty: cam2.ty } };
    } else { liberaCamera(); presa = { cosa: 'scorri', da: [vx, vy], c: { tx: cam2.tx, ty: cam2.ty } }; }
  });
  sopra.addEventListener('pointermove', ev => {
    if (!punti.has(ev.pointerId) || !sc) return;
    const g = geo(), [vx, vy] = vistaDaEvento(g, ev);
    punti.set(ev.pointerId, [vx, vy]);
    if (pinza && punti.size >= 2) {
      const [a, b] = [...punti.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      zoomIntorno(g, m[0], m[1], d / Math.max(1, pinza.d));
      cam2.tx -= (m[0] - pinza.m[0]) / cam2.zoom; cam2.ty -= (m[1] - pinza.m[1]) / cam2.zoom;
      pinza = { d, m }; return;
    }
    if (!presa) return;
    const b = baseDiVista(g, vx, vy), [u, v] = g.bi(b[0], b[1]);
    if (presa.cosa === 'scorri') { cam2.tx = presa.c.tx - (vx - presa.da[0]) / cam2.zoom; cam2.ty = presa.c.ty - (vy - presa.da[1]) / cam2.zoom; }
    else if (presa.cosa === 'sole') { pav.sole = [+clamp(u, -0.3, 1.3).toFixed(4), +clamp(v, -0.3, pav.oriz - 0.01).toFixed(4)]; }
    else if (presa.cosa === 'fuga') { pav.fuga = +clamp(u, -0.4, 1.4).toFixed(4); pav.oriz = +clamp(v, 0.08, 0.92).toFixed(4); }
    else if (presa.cosa === 'orizzonte') { pav.oriz = +clamp(v, 0.08, 0.92).toFixed(4); }
    else if (presa.cosa === 'punto') { pav.area[presa.i] = [+u.toFixed(4), +v.toFixed(4)]; }
    else if (presa.cosa === 'ragazza') {
      const bb = baseDiVista(g, vx, vy + presa.dy), p = g.bf(bb[0], bb[1]), q = g.bi(bb[0], bb[1]);
      if (p && p[1] > 0.6 && p[1] < 80 && dentroArea(q[0], q[1])) { sc.attrice.x = p[0]; sc.attrice.z = p[1]; }
    }
    if (presa.cosa !== 'scorri' && presa.cosa !== 'ragazza') { presa.cambiato = true; mostraPav(); }
  });
  const lascia = ev => {
    punti.delete(ev.pointerId);
    if (punti.size < 2) pinza = null;
    if (presa && presa.cambiato) salvaPav();
    if (!punti.size) presa = null;
  };
  sopra.addEventListener('pointerup', lascia);
  sopra.addEventListener('pointercancel', lascia);
  sopra.addEventListener('wheel', ev => {
    if (!sc) return;
    ev.preventDefault();
    const g = geo(), [vx, vy] = vistaDaEvento(g, ev);
    if (!attrezzo) liberaCamera();
    zoomIntorno(g, vx, vy, Math.exp(-ev.deltaY * 0.0015));
  }, { passive: false });
  sopra.addEventListener('dblclick', () => { if (!attrezzo) tornaAuto(); });

  /* ---------- salvataggio del pavimento: nel progetto (lo vedono tutti i tuoi dispositivi) e su questo dispositivo ---------- */
  function salvaPav() {
    try { localStorage.setItem(CHIAVE_PAV, JSON.stringify(pav)); } catch (e) { /* niente */ }
    if (PR) PR.save('tavole-pavimento', pav);
    mostraPav();
  }
  function mostraPav() {
    const eti = PR ? PR.label() : '';
    $('pavStato').textContent = `Orizzonte al ${Math.round(pav.oriz * 100)}% dell'altezza, camera a ${pav.altezza.toFixed(2).replace('.', ',')} m. ${eti}`;
    $('pavSalva').textContent = eti;
    $('rAltezza').value = pav.altezza; $('oAltezza').textContent = pav.altezza.toFixed(2).replace('.', ',') + ' m';
    $('rProsp').value = pav.prosp; $('oProsp').textContent = Math.round(pav.prosp * 100) + '%';
  }
  if (PR) {
    PR.init();
    PR.open('tavole-pavimento', { apply: data => { if (valido(data)) { pav = copia(data); try { localStorage.setItem(CHIAVE_PAV, JSON.stringify(pav)); } catch (e) { /* niente */ } mostraPav(); } } });
    PR.on(() => mostraPav());
  }

  /* ---------- lo strumento pavimento ---------- */
  /* Nello strumento il dipinto si vede tutto, nello spazio libero accanto al pannello (sopra, sul telefono). */
  function inquadraAttrezzo() {
    const g = geo(), r = sopra.getBoundingClientRect(), P = $('pannelloPav'), pr = P.getBoundingClientRect();
    const kx = g.W / Math.max(1, r.width), ky = VH / Math.max(1, r.height), largo = r.width > 640, aperto = !P.hidden;
    const top = 64 * ky, dx = largo && aperto ? (pr.width + 24) * kx : 0, dy = !largo && aperto ? pr.height * ky : 0;
    const avW = g.W - dx, avH = VH - top - dy, z = Math.min(avW / g.Bw, avH / g.Bh) * 0.97;
    const cx = avW / 2, cy = top + avH / 2;                             // il centro del dipinto va qui
    cam2.zoom = z; cam2.tx = g.W / 2 - (cx - g.W / 2) / z; cam2.ty = g.H + (540 - cy + z * (540 - g.H)) / z;
  }
  function entraAttrezzo() {
    attrezzo = true; scenaPrima = reg.scena; areaModo = false; $('btnArea').setAttribute('aria-pressed', 'false');
    monta('pavimento');
    cam2.modo = 'attrezzo';
    $('panel').hidden = true; $('pannelloPav').hidden = false; $('btnPanel').setAttribute('aria-expanded', 'false');
    sopra.classList.add('attrezzo');
    inquadraAttrezzo();
    mostraPav();
  }
  function esciAttrezzo() {
    attrezzo = false; salvaPav();
    $('pannelloPav').hidden = true; $('panel').hidden = false; $('btnPanel').setAttribute('aria-expanded', 'true');
    sopra.classList.remove('attrezzo');
    tornaAuto();
    monta(scenaPrima);
  }
  function tornaAuto() { cam2.modo = 'auto'; $('btnAuto').setAttribute('aria-pressed', 'true'); }
  $('btnPav').addEventListener('click', entraAttrezzo);
  $('btnFatto').addEventListener('click', esciAttrezzo);
  $('btnArea').addEventListener('click', () => { areaModo = !areaModo; $('btnArea').setAttribute('aria-pressed', String(areaModo)); });
  $('btnTogli').addEventListener('click', () => { pav.area.pop(); salvaPav(); });
  $('btnSvuota').addEventListener('click', () => { pav.area = []; areaModo = true; $('btnArea').setAttribute('aria-pressed', 'true'); salvaPav(); });
  $('btnIniziali').addEventListener('click', () => { pav = copia(PAV0); salvaPav(); });
  $('rAltezza').addEventListener('input', () => { pav.altezza = +$('rAltezza').value; mostraPav(); });
  $('rAltezza').addEventListener('change', salvaPav);
  $('rProsp').addEventListener('input', () => { pav.prosp = +$('rProsp').value; mostraPav(); });
  $('rProsp').addEventListener('change', salvaPav);

  /* ---------- i comandi ---------- */
  const fmt = {
    rPassi: v => v.toFixed(2).replace(/0$/, '').replace('.', ','),
    rLato: v => Math.round(v * 100) + '%', rSu: v => Math.round(v * 100) + '%', rBrezza: v => Math.round(v * 100) + '%'
  };
  const cursori = { rPassi: 'passi', rLato: 'lato', rSu: 'su', rBrezza: 'brezza' };
  for (const id in cursori) {
    const el = $(id), out = $('o' + id.slice(1)), k = cursori[id];
    el.value = reg[k];
    const mostra = () => { out.textContent = fmt[id](+el.value); };
    mostra();
    el.addEventListener('input', () => { reg[k] = +el.value; mostra(); stile(); salva(); });
  }
  const spunte = { cPiatto: 'piatto', cLuce: 'luce', cStoffa: 'stoffa' };
  for (const id in spunte) {
    const el = $(id), k = spunte[id];
    el.checked = !!reg[k];
    el.addEventListener('change', () => {
      reg[k] = el.checked; salva(); stile();
      if (k === 'piatto' && sc) sc.attrice.disegni(disegni(reg.piatto));
    });
  }
  for (const b of document.querySelectorAll('[data-scena]')) b.addEventListener('click', () => { monta(b.dataset.scena); salva(); });
  $('btnCapo').addEventListener('click', () => monta(reg.scena));
  $('btnPausa').addEventListener('click', () => { pausa = !pausa; $('btnPausa').textContent = pausa ? 'Continua' : 'Pausa'; });
  $('btnAuto').addEventListener('click', tornaAuto);
  const pannello = aperto => { $('panel').hidden = !aperto; $('btnPanel').setAttribute('aria-expanded', String(aperto)); };
  $('btnPanel').addEventListener('click', () => { if (attrezzo) { $('pannelloPav').hidden = !$('pannelloPav').hidden; inquadraAttrezzo(); return; } pannello($('panel').hidden); });
  $('btnClose').addEventListener('click', () => pannello(false));
  if (window.matchMedia('(max-width:640px)').matches) pannello(false);

  monta(reg.scena);
  mostraPav();
  dire('');
  requestAnimationFrame(now => { ultimo = now; requestAnimationFrame(giro); });
  // per le prove: un fotogramma a mano, la scena, il pavimento
  window.OFFICINA = { engine, reg, scena: () => sc, tempo: () => t, monta, passo, geo, pav: () => pav, cam2, entraAttrezzo, esciAttrezzo,
    pausa: v => { pausa = !!v; }, manuale: v => { manuale = !!v; } };
} catch (e) {
  dire('Non riesco ad aprire l\'officina delle tavole: ' + (e && e.message || e));
  window.ERRORE = String(e && e.stack || e);
}
})();
