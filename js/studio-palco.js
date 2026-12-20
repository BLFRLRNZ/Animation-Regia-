/* Animation Regia · il palco.
   Disegna un istante: lo sfondo dipinto, il personaggio appoggiato sul pavimento della scena, la luce presa dal dipinto, i petali.
   Il pavimento (orizzonte, punto di fuga, altezza della camera, prospettiva) dice dove sta il suolo nel dipinto: da lì vengono la
   grandezza del personaggio a ogni distanza e dove cadono le ombre.
   La camera è una camera 2D, come quella che scorre sui fondali dipinti: sposta e ingrandisce insieme sfondo e personaggio.
   Le coordinate «di base» sono quelle dello schermo senza la camera (zoom 1, nessuno spostamento); (u, v) sono frazioni del dipinto. */
(function (global) {
'use strict';
const AE = global.AnimeEngine, AF = global.AnimeFisica, AT = global.AnimeTavola, MD = global.StudioModello, clamp = AE.clamp, VH = MD.VH;
const TINTA = [1.0, 0.985, 0.965], OMBRA = [0.6, 0.585, 0.69], NB = [0.331, 0.944], COLORE_OMBRA = [0.16, 0.11, 0.21];
const PAV_NEUTRO = { oriz: 0.62, fuga: 0.5, altezza: 1.2, prosp: 0.9, sole: [0.8, 0.05], area: [] };
const immagine = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error('non trovo ' + src)); i.src = src; });

function crea(canvas) {
  const engine = new AE.Engine(canvas);
  const cache = new Map(), tex0 = engine.texture.bind(engine);            // ogni immagine diventa una texture una volta sola
  engine.texture = (src, mips) => { if (!cache.has(src)) cache.set(src, tex0(src, mips)); return cache.get(src); };
  const texImpronta = AT.improntaTex(engine);
  let M = null;                                                            // quello che è in scena adesso

  /* ---------- personaggi: le viste, lo scheletro, i disegni pieni e quelli piatti ---------- */
  const cast = {};
  let ilLab = () => null;                                                  // da dove si prende il Laboratorio (per i personaggi sul manichino)
  async function caricaPersonaggio(p, avanza) {
    if (cast[p.id]) return cast[p.id];
    if (p.tipo === 'manichino') return (cast[p.id] = { lab: true });
    const cartella = p.rig.replace(/[^/]*$/, ''), rig = await (await fetch(p.rig)).json(), imgs = {}, lista = [];
    for (const k in rig) {
      lista.push([k, rig[k].immagine], [k + ':cel', rig[k].immagine.replace('.png', '_cel.png')]);
      if (rig[k].piede) lista.push([k + '_piede', rig[k].piede.immagine], [k + '_piede:cel', rig[k].piede.immagine.replace('.png', '_cel.png')]);
    }
    let fatti = 0;
    await Promise.all(lista.map(async ([k, f]) => { imgs[k] = await immagine(cartella + f); if (avanza) avanza(++fatti, lista.length); }));
    const base = {};
    for (const k in rig) { base[k] = imgs[k]; if (rig[k].piede) base[k + '_piede'] = imgs[k + '_piede']; }
    return (cast[p.id] = { rig, imgs, base });
  }
  function disegni(c, piatto) {
    const out = {};
    for (const k in c.rig) {
      out[k] = engine.texture(c.imgs[piatto ? k + ':cel' : k], true);
      if (c.rig[k].piede) out[k + '_piede'] = engine.texture(c.imgs[piatto ? k + '_piede:cel' : k + '_piede'], true);
    }
    return out;
  }

  /* ---------- sfondi: l'immagine, la sua texture e la sua luminosità (per la luce) ---------- */
  const sfondi = new Map();
  function sfondoDa(pic) {
    const w = pic.naturalWidth || pic.width, h = pic.naturalHeight || pic.height;
    const k = Math.min(1, 1024 / w), lw = Math.max(2, Math.round(w * k)), lh = Math.max(2, Math.round(h * k));
    let lum = null;
    try {
      const c = document.createElement('canvas'); c.width = lw; c.height = lh;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(pic, 0, 0, lw, lh);
      const px = x.getImageData(0, 0, lw, lh).data, d = new Uint8Array(lw * lh);
      for (let i = 0; i < lw * lh; i++) d[i] = 0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2];
      lum = { d, w: lw, h: lh };
    } catch (e) { lum = null; }                                              // senza lettura dei colori la luce resta piena
    return { pic, tex: engine.texture(pic, false), w, h, lum };
  }
  const chiaveSfondo = s => (s.file ? 'file:' + s.file : s.a ? 'a:' + s.a : s.locale ? s.locale : '');
  function registra(chiave, pic) { const s = sfondoDa(pic); sfondi.set(chiave, s); return s; }
  /* Lo sfondo di una scena; se l'immagine non si trova torna quello neutro, con manca = true. */
  async function sfondo(scena, urlDi) {
    const k = chiaveSfondo(scena.sfondo);
    if (k && sfondi.has(k)) return sfondi.get(k);
    const src = scena.sfondo.file || (scena.sfondo.a ? urlDi(scena.sfondo.a) : '');
    if (src) { try { return registra(k, await immagine(src)); } catch (e) { /* sotto */ } }
    return Object.assign({}, neutro(), { manca: true });
  }
  function neutro() {
    if (sfondi.has('neutro')) return sfondi.get('neutro');
    const c = document.createElement('canvas'); c.width = 1600; c.height = 900;
    const x = c.getContext('2d'), yo = 900 * PAV_NEUTRO.oriz;
    let g = x.createLinearGradient(0, 0, 0, yo);
    g.addColorStop(0, '#2a2e42'); g.addColorStop(1, '#434966');
    x.fillStyle = g; x.fillRect(0, 0, 1600, yo);
    g = x.createLinearGradient(0, yo, 0, 900);
    g.addColorStop(0, '#343a52'); g.addColorStop(1, '#20232f');
    x.fillStyle = g; x.fillRect(0, yo, 1600, 900 - yo);
    x.strokeStyle = 'rgba(255,255,255,0.07)'; x.lineWidth = 2;               // le righe del pavimento, verso il punto di fuga
    for (let i = -6; i <= 6; i++) { x.beginPath(); x.moveTo(800, yo); x.lineTo(800 + i * 620, 900); x.stroke(); }
    for (const d of [0.08, 0.24, 0.55]) { x.beginPath(); x.moveTo(0, yo + (900 - yo) * d); x.lineTo(1600, yo + (900 - yo) * d); x.stroke(); }
    return registra('neutro', c);
  }

  /* ---------- petali di ciliegio ---------- */
  const ptex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 64, 64);
    gr.addColorStop(0, '#fff2f6'); gr.addColorStop(1, '#f4a9c2');
    g.fillStyle = gr; g.beginPath(); g.moveTo(32, 4); g.bezierCurveTo(58, 14, 58, 44, 36, 60); g.lineTo(32, 54); g.lineTo(28, 60); g.bezierCurveTo(6, 44, 6, 14, 32, 4); g.fill();
    return engine.texture(c, false);
  })();
  // dove guarda la camera, alla profondità z (i petali nascono attorno a quello che si vede)
  const centroVista = z => -(engine.cam.sx || 0) / engine.cam.zoom * z / M.scene.setup.focal;
  function petali(z, n, size, alpha, seme) {
    const rnd = AE.rng32(seme), mb = new AF.MeshBuilder(ptex, n * 6 + 6), list = [];
    const span = 1920 * z / 1000 * 0.6, alto = 1.2 + 0.6 * 1080 * z / 1000, basso = 1.2 - 0.55 * 1080 * z / 1000;
    for (let i = 0; i < n; i++) list.push({ x: (rnd() - 0.5) * 2.4 * span, y: 1.2 + (rnd() - 0.45) * 1080 * z / 1000 * 1.1, vy: 0.22 + rnd() * 0.3, vx: -0.18 - rnd() * 0.25, a: rnd() * 6.3, w: (rnd() - 0.5) * 4, f: 1.5 + rnd() * 3, ph: rnd() * 6.3, s: size * (0.7 + rnd() * 0.6) });
    return {
      group: 'petali', type: 'mesh', z, pre: false, mirror: false, tint: [1, 1, 1],
      update(dt, eng) {
        const b = 0.6 + 0.4 * M.scena.brezza;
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

  /* ---------- mettere in scena ---------- */
  /* ---------- il personaggio del Laboratorio ----------
     Il manichino rivestito viene fotografato a ogni istante (girato dal lato giusto, nella posa del passo) e la fotografia
     sta in scena come un disegno ritto sul pavimento: prende la luce del dipinto e fa ombra come gli altri personaggi. */
  function attoreLab() {
    const gl = engine.gl, LATO = 1024, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const tex = { t, w: LATO, h: LATO }, mb = new AF.MeshBuilder(tex, 12), mbO = new AF.MeshBuilder(tex, 60), mbI = new AF.MeshBuilder(texImpronta, 12);
    const a = {
      x: 0, z: 3, terra: null, brezza: 0, guidata: true, pronta: false,
      riparti() {}, disegni() {},
      metti(s) {
        a.x = s.x; a.z = s.z;
        const L = ilLab(), cv = L ? L.ritratto(s.gradi, s.w > 0.001 ? { ph: s.ph, w: s.w, passo: s.passo } : null, LATO) : null;
        a.pronta = !!cv;
        if (!cv) return;
        a.lato = L.RIQUADRO; a.sotto = L.SOTTO;
        gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      },
      costruisci() {
        const out = [], T = a.terra, x = a.x, z = a.z;
        if (!a.pronta) return out;
        const meta = a.lato / 2, alto = a.lato - a.sotto;
        if (T) {
          const cam = T.cam, aNodo = (X, Z) => { const k = (z - cam.z) / Math.max(0.25, Z - cam.z); return [cam.x + (X - cam.x) * k, cam.y * (1 - k)]; };
          mbI.tex = T.texImpronta; mbI.sagoma = T.colore; mbI.reset();
          const rx = 0.44, rz = 0.2, al = -(T.contatto == null ? 0.5 : T.contatto);
          const q = [[x - rx, z + rz, 0, 0], [x + rx, z + rz, 1, 0], [x + rx, z - rz, 1, 1], [x - rx, z - rz, 0, 1]].map(([X, Z, u, w]) => { const n = aNodo(X, Z); return [n[0], n[1], u, w]; });
          for (const i of [0, 1, 3, 1, 2, 3]) mbI._p(q[i][0], q[i][1], q[i][2], q[i][3], al);
          out.push(mbI);
          const forza = (T.luce || 0) * (T.alfa == null ? 0.42 : T.alfa);
          if (T.sole && forza > 0.01) {                                      // l'ombra portata: la sua sagoma stesa sul pavimento, dalla parte opposta al sole
            mbO.tex = tex; mbO.sagoma = T.colore; mbO.reset();
            const N = 8, riga = j => {
              const y = alto * j / N, v = (alto - y) / a.lato;
              return [-1, 1].map(s => { const X = x + s * meta - y * T.sole[0], Z = z - y * T.sole[1], n = aNodo(X, Z); return [n[0], n[1], s < 0 ? 0 : 1, v, Math.min(-0.002, -forza * (T.soleA ? T.soleA(X, Z) : 1))]; });
            };
            for (let j = 0; j < N; j++) { const [p0, p1] = riga(j), [p2, p3] = riga(j + 1); for (const p of [p0, p1, p2, p1, p3, p2]) mbO._p(p[0], p[1], p[2], p[3], p[4]); }
            out.push(mbO);
          }
        }
        mb.reset();
        const c = [[x - meta, alto, 0, 0], [x + meta, alto, 1, 0], [x - meta, -a.sotto, 0, 1], [x + meta, -a.sotto, 1, 1]];
        for (const i of [0, 1, 2, 1, 3, 2]) mb._p(c[i][0], c[i][1], c[i][2], c[i][3], 1);
        out.push(mb);
        return out;
      }
    };
    const node = { group: 'actor', type: 'mesh', z: 3, pre: false, mirror: false, tint: TINTA, update() {}, batches() { return a.costruisci(); } };
    return { node, attrice: a };
  }

  /* scena = quella del progetto (pavimento, luce, petali, brezza si leggono dal vivo), oppure null per lo studio neutro;
     sf = il suo sfondo già caricato; pers = il personaggio del progetto, già caricato con caricaPersonaggio. */
  function monta(scena, sf, pers) {
    const c = cast[pers.id];
    const sc = scena || { pav: PAV_NEUTRO, luce: false, petali: false, brezza: 0.5 };
    const lab = pers.tipo === 'manichino';
    const { node, attrice } = lab ? attoreLab() : AT.create(engine, c.rig, c.base, { z: 3, x: 0, vista: 'fronte', tint: TINTA, vento: -0.3, posaBase: pers.posa || {} });
    attrice.guidata = true;
    const nodes = [petali(12, 80, 0.05, 0.9, 11), petali(4.2, 34, 0.032, 0.9, 12), node, petali(0.7, 8, 0.02, 0.8, 13)];
    const scene = { setup: { focal: 1000, horizon: 643, eye: 1.2, zFacade: 30, xMin: -400, xMax: 400, zNear: 0.5 }, hazeColor: [0.92, 0.86, 0.95], ground: null, nodes };
    M = { scena: sc, sf, pers, c, scene, node, attrice, lab, piatto: null, luce: { investe: 0, verso: 0, liscia: null, conta: 0 } };
    engine.setScene(scene);
    engine.setBackdrop(sf.tex);
    Object.assign(engine.env, { rain: 0, wind: -0.35, fog: 0, bloom: 0.3, wet: 0, flash: 0 });
    Object.assign(engine.grade, { exposure: 1.0, contrast: 1.02, sat: 1.03, shadow: [0.0, 0.0, 0.01], high: [1.0, 0.995, 0.99], vignette: 0.05, grain: 0, crush: 0, aberration: 0 });
    engine.groups.rain = false; engine.groups.ground = false;
  }

  /* ---------- la geometria del pavimento ---------- */
  function geo() {
    const W = engine.view.W, sf = M.sf, pav = M.scena.pav, asp = sf.w / sf.h;
    const Bh = Math.max(1.04 * VH, 1.08 * W / asp), Bw = Bh * asp;          // il dipinto copre la vista, come lo sistema il motore
    const H = VH / 2 + (pav.oriz - 0.5) * Bh, F = pav.prosp * Bh, E = pav.altezza;
    const ib = (u, v) => [W / 2 + (u - 0.5) * Bw, VH / 2 + (v - 0.5) * Bh];
    return {
      W, Bh, Bw, H, F, E, ib,
      bi: (x, y) => [0.5 + (x - W / 2) / Bw, 0.5 + (y - VH / 2) / Bh],
      fb: (X, Z) => [W / 2 + X * F / Z, H + E * F / Z],                                    // dal pavimento allo schermo
      bf: (x, y) => { if (y < H + 1) return null; const Z = E * F / (y - H); return [(x - W / 2) * Z / F, Z]; },
      tanT: (ib(pav.fuga, 0)[0] - W / 2) / F
    };
  }
  /* Il punto del pavimento sotto un punto del dipinto (sopra l'orizzonte non c'è pavimento: si ferma poco sotto). */
  function suolo(u, v) { const g = geo(); return g.bf(...g.ib(u, Math.max(v, M.scena.pav.oriz + 0.015))) || [0, 60]; }

  /* ---------- la luce del dipinto ---------- */
  const lum = (L, x, y) => L.d[y * L.w + x] / 255;
  // quanto è illuminato il suolo sotto i piedi (null se i piedi sono fuori dal dipinto)
  function luceSotto(X, Z, g) {
    const L = M.sf.lum;
    if (!L) return null;
    const s = g.F / Z, [u, v] = g.bi(g.W / 2 + X * s, g.H + g.E * s);
    const cx = u * L.w, cy = v * L.h, r = Math.max(2, 0.32 * s / g.Bw * L.w);
    let tot = 0, n = 0;
    for (let y = Math.round(cy - r * 0.4); y <= Math.round(cy + r * 0.2); y++) for (let x = Math.round(cx - r); x <= Math.round(cx + r); x++) {
      if (x < 0 || y < 0 || x >= L.w || y >= L.h) continue;
      tot += lum(L, x, y); n++;
    }
    return n > 4 ? tot / n : null;
  }
  // un punto del pavimento è al sole? (l'ombra portata non si vede dove il suolo è già in ombra)
  function soleA(g) {
    const L = M.sf.lum;
    return (X, Z) => {
      if (!L || Z < 0.3) return 1;
      const s = g.F / Z, [u, v] = g.bi(g.W / 2 + X * s, g.H + g.E * s);
      const x = Math.round(u * L.w), y = Math.round(v * L.h);
      if (x < 1 || y < 1 || x >= L.w - 1 || y >= L.h - 1) return 1;
      return clamp(((lum(L, x, y) * 2 + lum(L, x - 1, y) + lum(L, x + 1, y) + lum(L, x, y - 1) + lum(L, x, y + 1)) / 6 - 0.36) / 0.22, 0, 1);
    };
  }
  // quanto si sposta sul pavimento l'ombra di un punto alto un metro (null se il sole è sotto l'orizzonte)
  function direzioneSole(g) {
    const [xs, ys] = g.ib(M.scena.pav.sole[0], M.scena.pav.sole[1]);
    if (ys > g.H - 8) return null;
    return [(xs - g.W / 2) / (g.H - ys), g.F / (g.H - ys)];
  }
  /* Luce a cel: o la tinta d'ombra piena o la luce piena. Quando entra nel sole un bordo netto scende dalla testa all'orlo;
     se torna nell'ombra risale. Con salto = true (si è saltati a un altro istante) la luce è subito quella giusta. */
  function luce(dt, salto, g) {
    const at = M.attrice, L = M.luce;
    let k = 0;
    if (!M.scena.luce) M.node.luce = null;
    else {
      const m = luceSotto(at.x, at.z, g);
      if (m !== null) L.liscia = salto || L.liscia === null ? m : L.liscia + (m - L.liscia) * 0.3;
      const vuole = L.liscia === null ? 1 : L.liscia > 0.47 ? 1 : L.liscia < 0.4 ? 0 : L.verso;
      if (salto) { L.verso = vuole; L.investe = vuole; L.conta = 0; }
      else if (vuole !== L.verso) { L.conta += dt; if (L.conta > 0.15) { L.verso = vuole; L.conta = 0; } } else L.conta = 0;
      L.investe = clamp(L.investe + (L.verso ? 1 : -1) * dt / 0.85, 0, 1);
      k = L.investe * L.investe * (3 - 2 * L.investe);
      M.node.luce = L.investe >= 1 ? null : { bordo: [NB[0], NB[1], 1.98 - k * 2.2 + NB[0] * at.x], ombra: OMBRA };
    }
    // le ombre per terra: l'impronta sempre, l'ombra portata solo al sole e solo dove il suolo è illuminato
    at.terra = { cam: engine.cam, sole: M.scena.luce ? direzioneSole(g) : null, luce: k, colore: COLORE_OMBRA, alfa: 0.42, contatto: 0.55, texImpronta, soleA: soleA(g) };
  }

  /* ---------- la camera 2D ---------- */
  /* c = { zoom, tx, ty }: il punto di base (tx, ty) va al centro del quadro, ingrandito zoom volte. Nelle inquadrature lo sfondo
     copre sempre il quadro; con libera = true si può anche allontanarsi fino a vederlo tutto. Ritorna la camera davvero applicata. */
  function limita(c, g, libera) {
    const [bx0, by0] = g.ib(0, 0), [bx1, by1] = g.ib(1, 1);
    const copre = Math.max(g.W / (bx1 - bx0), VH / (by1 - by0));
    const z = clamp(c.zoom, libera ? Math.min(copre, 0.2) : copre, 8), hw = g.W / 2 / z, hh = VH / 2 / z;
    let tx = c.tx, ty = c.ty;
    if (!libera) {
      tx = 2 * hw > bx1 - bx0 ? (bx0 + bx1) / 2 : clamp(tx, bx0 + hw, bx1 - hw);
      ty = 2 * hh > by1 - by0 ? (by0 + by1) / 2 : clamp(ty, by0 + hh, by1 - hh);
    }
    return { zoom: z, tx, ty, copre };
  }
  function applicaCamera(c, g, libera) {
    const q = limita(c, g, libera), z = q.zoom;
    engine.cam.zoom = z; engine.cam.sx = -z * (q.tx - g.W / 2); engine.cam.sy = VH / 2 - g.H - z * (q.ty - g.H);
    return q;
  }
  /* Tutto il dipinto dentro il quadro (per impostare il pavimento e per la vista d'insieme). */
  const insieme = g => ({ zoom: Math.min(g.W / g.Bw, VH / g.Bh) * 0.97, tx: g.W / 2, ty: VH / 2 });
  const vistaDiBase = (g, xb, yb) => [g.W / 2 + engine.cam.sx + engine.cam.zoom * (xb - g.W / 2), g.H + engine.cam.sy + engine.cam.zoom * (yb - g.H)];
  const baseDiVista = (g, vx, vy) => [g.W / 2 + (vx - g.W / 2 - engine.cam.sx) / engine.cam.zoom, g.H + (vy - g.H - engine.cam.sy) / engine.cam.zoom];

  /* ---------- un fotogramma ----------
     f = { st: stato del personaggio (X, Z, verso, ph, w, passo), cam: { zoom, tx, ty }, libera, dt (0 = fermo immagine), salto } */
  function fotogramma(f) {
    if (!M) return null;
    const g = geo(), S = M.scene.setup, a = M.attrice, pe = M.pers, st = f.st;
    S.horizon = g.H; S.focal = g.F; S.eye = g.E;
    engine.cam.x = 0; engine.cam.z = 0; engine.cam.y = g.E;
    engine.groups.petali = !!M.scena.petali;
    const V = MD.VERSO[st.verso] || MD.VERSO.fronte;
    if (M.lab) a.metti({ x: st.X, z: st.Z, gradi: 360 - (st.gradi == null ? V.ang : st.gradi), ph: st.ph, w: st.w, passo: st.passo || 0.3 });   // nel Laboratorio «90» guarda a sinistra, nelle scene a destra
    else {
      if (M.piatto !== !!pe.piatto) { M.piatto = !!pe.piatto; a.disegni(disegni(M.c, M.piatto)); }
      AT.passo(st.passo || 0.27, 1);
      AT.stile({ lato: pe.lato, su: pe.su, calcio: 1, stoffa: pe.stoffa ? 1 : 0 });
      if (f.salto) a.riparti();
      a.metti({ x: st.X, z: st.Z, vista: V.vista, specchio: V.specchio, ph: st.ph, w: st.w }, !!f.salto);
    }
    M.node.z = st.Z;
    if (f.dt > 0) engine.step(f.dt); else engine._fit();
    a.brezza = -0.4 * M.scena.brezza * (0.65 + 0.35 * Math.sin(engine.time * 0.37) * Math.sin(engine.time * 0.23 + 1));
    engine.nearNodes.sort((p, q) => q.z - p.z);
    luce(f.dt || 0, !!f.salto, g);
    const c = applicaCamera(f.cam, g, !!f.libera);
    engine.render();
    return c;
  }

  return { engine, conLab: f => { ilLab = f; }, caricaPersonaggio, sfondo, registra, neutro, monta, geo, suolo, fotogramma, insieme, limita, vistaDiBase, baseDiVista,
    inScena: () => !!M, sfondoInScena: () => (M ? M.sf : null), PAV_NEUTRO };
}

global.StudioPalco = { crea };
})(window);
