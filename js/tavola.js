/* Personaggio da tavola: le viste intere di un personaggio disegnato (profilo, tre quarti, fronte), ognuna con il suo scheletro.
   Ogni vista è una rete di triangoli legata alle ossa (rig.json: ossa, rete e pesi segnati sul disegno). Il motore muove le ossa
   (camminata, sosta, giravolta, respiro, capo) e la rete si piega con loro: il disegno resta quello della tavola.
   Maniche, nappe e code del fiocco sono catene di molle; per girarsi verso chi guarda le viste si danno il cambio. */
(function (global) {
'use strict';
const AE = global.AnimeEngine, AF = global.AnimeFisica, clamp = AE.clamp, RAD = Math.PI / 180;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* ---------- una vista: disegno, ossa di riposo, rete e pesi ---------- */
class Vista {
  constructor(engine, d, img, piede) {
    this.d = d; this.tex = engine.texture(img, true);
    const s = d.px_m, sx = d.suolo[0], sy = d.suolo[1];
    this.loc = p => [(p[0] - sx) / s, (sy - p[1]) / s];                     // pixel del disegno → metri, piedi a terra in (0, 0)
    this.ossa = d.ossa.map(o => { const h = this.loc(o.da), t = this.loc(o.a); return { nome: o.nome, padre: o.padre, h, t, ang: Math.atan2(t[1] - h[1], t[0] - h[0]), len: Math.hypot(t[0] - h[0], t[1] - h[1]) }; });
    this.per = {}; this.ossa.forEach((o, i) => { this.per[o.nome] = i; });
    const n = d.vertici.length;
    this.V = new Float32Array(n * 2); this.UV = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const p = this.loc(d.vertici[i]); this.V[i * 2] = p[0]; this.V[i * 2 + 1] = p[1]; this.UV[i * 2] = d.vertici[i][0] / d.w; this.UV[i * 2 + 1] = d.vertici[i][1] / d.h; }
    this.I = d.indici; this.W = d.pesi; this.T = d.triangoli;
    this.out = new Float32Array(n * 2);
    this.mb = new AF.MeshBuilder(this.tex, this.T.length * 3 + 12);
    // stoffa: ogni punto ha una sua liberta' (0 segue le ossa, 1 e' stoffa che risponde alla fisica)
    if (d.liberta) {
      this.lib = Float32Array.from(d.liberta);
      this.sp = new Float32Array(n * 2); this.sq = new Float32Array(n * 2); this.tp = new Float32Array(n * 2); this.pronta = false;
      const visti = new Set(), E = [];
      for (const tr of this.T) for (const [a, b] of [[tr[0], tr[1]], [tr[1], tr[2]], [tr[2], tr[0]]]) {
        const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 65536 + hi;
        if (!visti.has(key) && (this.lib[lo] > 0.01 || this.lib[hi] > 0.01)) { visti.add(key); E.push(lo, hi); }
      }
      this.E = Int32Array.from(E);
      this.k = new Float32Array(n);
      for (let i = 0; i < n; i++) { const f = 1 - this.lib[i]; this.k[i] = 16 + 640 * f * f; }      // molla verso la posa: dura dove e' legata, morbida dove e' libera
      // l'orlo che tocca terra: resta sul pavimento e striscia (non si solleva coi passi, scivola di lato con attrito)
      this.aTerra = new Float32Array(n);
      for (let i = 0; i < n; i++) if (this.lib[i] > 0.3) this.aTerra[i] = clamp(1 - (this.V[i * 2 + 1] - 0.02) / 0.03, 0, 1);
    }
    // catene di molle: una per manica, nappa, coda del fiocco
    this.catene = {};
    for (const k in d.catene) {
      const c = d.catene[k], ossa = c.ossa.map(nm => this.ossa[this.per[nm]]), seg = ossa.reduce((a, o) => a + o.len, 0) / ossa.length;
      const ch = new AF.Chain(ossa.length + 1, seg, k.startsWith('manica') ? { drag: 3.2, g: 9.8, damp: 0.975, stiff: 0.9 } : { drag: 1.6, g: 9.8, damp: 0.985, stiff: 0.6 });
      this.catene[k] = { ch, ossa, attacco: c.attacco, peso: c.peso, avvio: null };
    }
    if (piede) {
      const p = d.piede;
      this.piede = { tex: engine.texture(piede, false), d: p, mbN: new AF.MeshBuilder(null, 12), mbF: new AF.MeshBuilder(null, 12) };
      this.piede.mbN.tex = this.piede.mbF.tex = this.piede.tex;
      const g = d.gambe;
      this.gamba = { anca: this.loc(g.anca), gin: this.loc(g.ginocchio), cav: this.loc(g.caviglia) };
      this.gamba.l1 = Math.hypot(this.gamba.gin[0] - this.gamba.anca[0], this.gamba.gin[1] - this.gamba.anca[1]);
      this.gamba.l2 = Math.hypot(this.gamba.cav[0] - this.gamba.gin[0], this.gamba.cav[1] - this.gamba.gin[1]);
    }
  }
  /* Le ossa nella posa: P = { x, y (spostamento del corpo), rot: { osso: gradi }, piedi: { N: [dx, dy], F: [dx, dy] } }.
     Ritorna per ogni osso la trasformazione dalla posa di riposo: centro di riposo, centro adesso, angolo. */
  posa(P, X0, dt, vento, scatto) {
    const O = this.ossa, M = new Array(O.length);
    const giro = i => (P.rot && P.rot[O[i].nome] || 0) * RAD;
    const fatto = new Array(O.length).fill(false);
    const fai = i => {
      if (fatto[i]) return M[i];
      const o = O[i];
      let h, a;
      if (o.padre && this.per[o.padre] !== undefined) {
        const m = fai(this.per[o.padre]);
        h = this._applica(m, o.h); a = m.a + giro(i);
      } else { h = [o.h[0] + X0 + P.x, o.h[1] + P.y]; a = giro(i); }
      fatto[i] = true;
      return (M[i] = { h0: o.h, h, a });
    };
    for (let i = 0; i < O.length; i++) if (!this._inCatena(O[i].nome)) fai(i);
    // orli della gonna: seguono il piede più avanti e quello più indietro
    if (P.piedi && this.per.orloT !== undefined) {
      const dN = P.piedi.N[0], dF = P.piedi.F[0], av = Math.max(dN, dF, 0), in_ = Math.min(dN, dF, 0);
      for (const [nm, d, k] of [['orloD', av, 0.8], ['orloT', in_, 0.55]]) {
        const i = this.per[nm], o = O[i], m = M[i];
        m.a += Math.atan2(d * k, o.len);
      }
    }
    // catene: il primo punto segue l'osso a cui sono attaccate, il resto lo fa la fisica
    for (const k in this.catene) {
      const c = this.catene[k], att = M[this.per[c.attacco]], o0 = c.ossa[0];
      const A = this._applica(att, o0.h);
      if (!c.ch.started || c.ripartire) {
        // la catena parte già nella posa del disegno, girata come l'osso a cui è attaccata
        const pts = [A];
        for (const o of c.ossa) { const q = this._applica(att, o.t); pts.push(q); }
        for (let i = 0; i < c.ch.n; i++) { c.ch.p[i * 2] = c.ch.q[i * 2] = pts[i][0]; c.ch.p[i * 2 + 1] = c.ch.q[i * 2 + 1] = pts[i][1]; }
        c.ch.started = true; c.ripartire = false;
        if (scatto) { const hs = dt / Math.max(1, Math.ceil(dt * 120)); for (let i = 1; i < c.ch.n; i++) { c.ch.q[i * 2] -= scatto[0] * hs * i / c.ch.n; c.ch.q[i * 2 + 1] -= scatto[1] * hs * i / c.ch.n; } }
      }
      const sub = Math.max(1, Math.ceil(dt * 120)), h = dt / sub;
      for (let s = 0; s < sub; s++) c.ch.step(h, A[0], A[1], vento * (k.startsWith('manica') ? 0.25 : 0.6));
      const pts = c.ch.points();
      c.ossa.forEach((o, j) => {
        const i = this.per[o.nome], p0 = pts[j], p1 = pts[j + 1];
        const fis = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) - o.ang;
        const rig = att.a;                                                   // senza fisica seguirebbe l'osso a cui è attaccata
        let d = fis - rig; d = Math.atan2(Math.sin(d), Math.cos(d));
        const a = rig + d * c.peso;
        // il centro: rigido sull'attacco, oppure il punto della catena
        const hr = j === 0 ? A : this._applica({ h0: c.ossa[j - 1].h, h: M[this.per[c.ossa[j - 1].nome]].h, a: M[this.per[c.ossa[j - 1].nome]].a }, o.h);
        M[i] = { h0: o.h, h: j === 0 ? A : hr, a };
      });
    }
    return M;
  }
  _inCatena(nm) { for (const k in this.catene) if (this.catene[k].ossa.some(o => o.nome === nm)) return true; return false; }
  _applica(m, p) { const c = Math.cos(m.a), s = Math.sin(m.a), dx = p[0] - m.h0[0], dy = p[1] - m.h0[1]; return [m.h[0] + dx * c - dy * s, m.h[1] + dx * s + dy * c]; }
  /* La rete piegata dalle ossa (pesi fino a quattro ossa per punto). */
  pelle(M) {
    const V = this.V, I = this.I, W = this.W, n = V.length / 2;
    const out = this.bers || (this.bers = new Float32Array(n * 2));
    const C = M.map(m => [Math.cos(m.a), Math.sin(m.a)]);
    for (let k = 0; k < n; k++) {
      const x = V[k * 2], y = V[k * 2 + 1], ii = I[k], ww = W[k];
      let X = 0, Y = 0;
      for (let j = 0; j < 4; j++) {
        const w = ww[j];
        if (!w) continue;
        const m = M[ii[j]], c = C[ii[j]], dx = x - m.h0[0], dy = y - m.h0[1];
        X += w * (m.h[0] + dx * c[0] - dy * c[1]); Y += w * (m.h[1] + dx * c[1] + dy * c[0]);
      }
      out[k * 2] = X; out[k * 2 + 1] = Y;
    }
    return out;
  }
  /* La stoffa: ogni punto libero e' tirato verso dove lo vorrebbero le ossa da una molla (dura vicino al corpo,
     morbida sull'orlo), ha la sua inerzia, sente il vento, e resta legato ai vicini (la stoffa non si strappa). */
  stoffa(T, dt, tempo, vento, X0) {
    const n = T.length / 2, p = this.sp, q = this.sq, tp = this.tp, L = this.lib, K = this.k, E = this.E, out = this.out;
    if (!this.pronta) {
      for (let i = 0; i < n; i++) { p[i * 2] = q[i * 2] = tp[i * 2] = T[i * 2] - X0; p[i * 2 + 1] = q[i * 2 + 1] = tp[i * 2 + 1] = T[i * 2 + 1]; }
      this.pronta = true;
    }
    const sub = 4, h = Math.min(dt, 1 / 15) / sub, smorza = Math.exp(-1.9 * h), V = this.V;
    // la gamba che avanza spinge l'orlo da dentro: sul suo lato la stoffa in basso si solleva un poco e rientra
    let gS = 0, gD = 0;
    const c = this.calcio;
    if (c && c.w > 0.01) {
      const f = ((c.ph - 0.04) % 1 + 1) % 1, b = Math.sin(Math.PI * (f < 0.5 ? f : f - 0.5) / 0.5);
      if (f < 0.5) gS = b * c.w; else gD = b * c.w;
    }
    const spinta = i => {
      const vx = V[i * 2], basso = clamp(1 - V[i * 2 + 1] / 0.34, 0, 1);
      if (basso <= 0 || (gS === 0 && gD === 0)) return 0;
      return basso * basso * (gS * clamp((0.03 - vx) / 0.12, 0, 1) + gD * clamp((vx + 0.03) / 0.12, 0, 1));
    };
    for (let s = 1; s <= sub; s++) {
      const f = s / sub;
      for (let i = 0; i < n; i++) {
        const g = this.aTerra[i], su = 1 - g;                                // g = 1: tocca terra
        const k0 = L[i] > 0.01 ? spinta(i) * STILE.calcio : 0;
        const tx = tp[i * 2] + (T[i * 2] - X0 - tp[i * 2]) * f - (V[i * 2] < 0 ? -1 : 1) * 0.007 * k0 * su,
              ty0 = tp[i * 2 + 1] + (T[i * 2 + 1] - tp[i * 2 + 1]) * f + 0.028 * k0 * su * su,
              ty = ty0 * su + V[i * 2 + 1] * g, l = L[i];
        if (l < 0.01) { p[i * 2] = q[i * 2] = tx; p[i * 2 + 1] = q[i * 2 + 1] = ty; continue; }
        const attrito = 1 - 0.5 * g;                                          // a terra la stoffa striscia: si muove meno e si ferma prima
        const vx = (p[i * 2] - q[i * 2]) * smorza * attrito, vy = (p[i * 2 + 1] - q[i * 2 + 1]) * smorza;
        const brezza = vento * l * su * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tempo * 1.15 + ty * 4.1 + tx * 1.7)));
        const ax = K[i] * (1 - 0.65 * g) * (tx - p[i * 2]) + brezza, ay = K[i] * (1 + 3 * g) * (ty - p[i * 2 + 1]);
        q[i * 2] = p[i * 2]; q[i * 2 + 1] = p[i * 2 + 1];
        p[i * 2] += vx + ax * h * h; p[i * 2 + 1] += vy + ay * h * h;
      }
      // i vicini restano alla distanza che hanno nella posa: la stoffa si piega ma non si allunga
      for (let it = 0; it < 2; it++) for (let e = 0; e < E.length; e += 2) {
        const a = E[e], b = E[e + 1], la = L[a] < 0.01 ? 0 : L[a], lb = L[b] < 0.01 ? 0 : L[b], w = la + lb;
        if (w <= 0) continue;
        const dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1], d = Math.hypot(dx, dy) || 1e-9;
        const rx = T[b * 2] - T[a * 2], ry = T[b * 2 + 1] - T[a * 2 + 1], r = Math.hypot(rx, ry);
        const c = (d - r) / d * 0.5;
        p[a * 2] += dx * c * la / w * 2 * 0.5; p[a * 2 + 1] += dy * c * la / w * 2 * 0.5;
        p[b * 2] -= dx * c * lb / w * 2 * 0.5; p[b * 2 + 1] -= dy * c * lb / w * 2 * 0.5;
      }
    }
    for (let i = 0; i < n; i++) {
      if (p[i * 2 + 1] < 0) { p[i * 2 + 1] = 0; q[i * 2 + 1] = 0; }                       // sotto il pavimento non si va
      tp[i * 2] = T[i * 2] - X0; tp[i * 2 + 1] = T[i * 2 + 1]; out[i * 2] = p[i * 2] + X0; out[i * 2 + 1] = p[i * 2 + 1];
    }
    return out;
  }
  /* Cambia il disegno della vista (per esempio la versione piatta, a cel): stessa rete e stesse ossa, cambiano solo i colori. */
  usaDisegno(tex, texPiede) {
    if (tex) { this.tex = tex; this.mb.tex = tex; }
    if (this.piede && texPiede) { this.piede.tex = texPiede; this.piede.mbN.tex = this.piede.mbF.tex = texPiede; }
  }
  costruisci(M, luce, squash, cx, dt, tempo, vento, flip) {
    let P = this.pelle(M);
    this.punti = P;
    if (this.lib && dt && STILE.stoffa) {
      if (!this.stoffaViva) this.pronta = false;                          // riaccesa: la stoffa riparte dalla posa, senza strappi
      this.stoffaViva = true;
      P = this.stoffa(P, dt, tempo || 0, vento || 0, cx);
      this.punti = P;
    } else this.stoffaViva = false;
    const mb = this.mb.reset(), T = this.T, UV = this.UV, sq = squash || 1;
    for (let t = 0; t < T.length; t++) {
      const tr = T[t];
      for (let j = 0; j < 3; j++) { const k = tr[j]; mb._p(cx + (P[k * 2] - cx) * sq, P[k * 2 + 1], UV[k * 2], UV[k * 2 + 1], luce); }
    }
    if (flip < 0) mb.scaleX(0, cx, -1);
    return mb;
  }
  /* Le gambe sotto la gonna (servono ai piedi): anca dal bacino, caviglia dove va il piede, ginocchio in avanti. */
  piedi(M, P, luceN, luceF, X0, flip) {
    if (!this.piede) return [];
    const g = this.gamba, b = M[this.per.bacino], anca = this._applica(b, g.anca), out = [];
    for (const [k, mb, luce] of [['F', this.piede.mbF, luceF], ['N', this.piede.mbN, luceN]]) {
      const f = P.piedi ? P.piedi[k] : [0, 0], cav = [g.cav[0] + X0 + P.x + f[0], g.cav[1] + f[1]];
      const ang = f[2] || 0;
      const p = this.piede.d, s = this.d.px_m, c = Math.cos(ang), si = Math.sin(ang);
      // il disegno del piede ha la caviglia nel punto p.caviglia (pixel della vista); lo si mette con la caviglia sulla caviglia
      const q = (px, py) => { const lx = (px - p.caviglia[0]) / s, ly = (p.caviglia[1] - py) / s; return [cav[0] + lx * c - ly * si, cav[1] + lx * si + ly * c]; };
      const x0 = p.origine[0], y0 = p.origine[1], x1 = x0 + p.w, y1 = y0 + p.h;
      const tl = q(x0, y0), tr = q(x1, y0), bl = q(x0, y1), br = q(x1, y1);
      mb.reset();
      mb._p(tl[0], tl[1], 0, 0, luce); mb._p(tr[0], tr[1], 1, 0, luce); mb._p(bl[0], bl[1], 0, 1, luce);
      mb._p(tr[0], tr[1], 1, 0, luce); mb._p(br[0], br[1], 1, 1, luce); mb._p(bl[0], bl[1], 0, 1, luce);
      if (flip < 0) mb.scaleX(0, X0, -1);
      out.push(mb);
      void anca;
    }
    return out;
  }
}

/* ---------- camminata in kimono: passi corti, piedi vicini, il corpo resta dritto ---------- */
let PASSO = 0.27, CADENZA = 0.8;                       // passeggiata: un passo ogni 0,62 s                   // metri per passo, cicli (due passi) al secondo
function camminata(ph) {
  const piede = p => {
    p -= Math.floor(p);
    if (p < 0.58) return [PASSO * 0.5 - PASSO * p / 0.58, 0, 0];                           // appoggio: il piede va indietro sotto il corpo
    const u = (p - 0.58) / 0.42, e = u * u * (3 - 2 * u);
    return [-PASSO * 0.5 + PASSO * e, 0.028 * Math.sin(Math.PI * u), -0.12 * Math.sin(Math.PI * u)];   // volo: si stacca appena, il tallone si alza
  };
  const c = Math.cos(ph * 2 * Math.PI);
  return { y: -0.011 * (0.5 + 0.5 * Math.cos(ph * 4 * Math.PI)), piedi: { N: piede(ph), F: piede(ph + 0.5) },
    rot: { bacino: -1.5 + 0.6 * Math.sin(ph * 4 * Math.PI), petto: 0.8, testa: -0.6 * Math.sin(ph * 4 * Math.PI), braccio: -3.5 * c, avambraccio: -1.5 * c } };
}
/* Vista da dietro: il peso passa da un piede all'altro (il bacino ondeggia e si inclina), il busto compensa,
   le braccia oscillano appena, l'orlo segue in ritardo. I piedi stanno sotto lo strascico. */
/* Quanto si muove il corpo camminando (1 = come scritto qui sotto): lato = ondeggiamento da un fianco all'altro,
   su = il su e giu' dei passi, calcio = quanto la gamba spinge l'orlo; stoffa = 0 spegne la fisica della stoffa.
   L'officina delle tavole li regola con AnimeTavola.stile(). */
const STILE = { lato: 1, su: 1, calcio: 1, stoffa: 1 };
function camminataDietro(ph) {
  // passeggiata tranquilla: il corpo resta dritto, il peso passa appena da un piede all'altro, un leggero su e giu'
  const a = ph * 2 * Math.PI, s = Math.sin(a), c4 = Math.cos(2 * a), L = STILE.lato, U = STILE.su;
  return { x: 0.003 * L * s, y: -0.008 * U * (0.5 + 0.5 * c4), piedi: null,
    rot: { bacino: 0.3 * L * s, petto: -0.2 * L * s, collo: 0.05 * L * s, testa: -0.08 * L * s,
      braccioS: 0.5 * Math.sin(a + 0.6), braccioD: 0.5 * Math.sin(a + 0.6),
      avambraccioS: 0.25 * Math.sin(a + 1.0), avambraccioD: 0.25 * Math.sin(a + 1.0),
      orloS: -0.2 * L * Math.sin(a - 0.8), orloD: -0.2 * L * Math.sin(a - 0.8) } };
}
function mescola(A, B, t) {
  const o = { x: (A.x || 0) * (1 - t) + (B.x || 0) * t, y: (A.y || 0) * (1 - t) + (B.y || 0) * t, rot: {}, piedi: { N: [0, 0, 0], F: [0, 0, 0] } };
  for (const k of new Set([...Object.keys(A.rot || {}), ...Object.keys(B.rot || {})])) o.rot[k] = ((A.rot || {})[k] || 0) * (1 - t) + ((B.rot || {})[k] || 0) * t;
  for (const k of ['N', 'F']) for (let j = 0; j < 3; j++) o.piedi[k][j] = ((A.piedi || {})[k] || [0, 0, 0])[j] * (1 - t) + ((B.piedi || {})[k] || [0, 0, 0])[j] * t;
  return o;
}
const FERMA = { x: 0, y: 0, rot: {}, piedi: { N: [0, 0, 0], F: [0, 0, 0] } };
const IMPRONTE = {
  dietro: { rx: 0.36, rz: 0.2, dz: 0.15, dx: 0 },            // di spalle lo strascico si allarga dietro l'orlo
  profilo: { rx: 0.46, rz: 0.16, dz: 0.02, dx: -0.06 },
  tre_quarti: { rx: 0.38, rz: 0.2, dz: 0.06, dx: 0 },
  fronte: { rx: 0.36, rz: 0.2, dz: 0.08, dx: 0 }
};

/* ---------- l'attrice ---------- */
class Attrice {
  constructor(engine, rig, imgs, o) {
    this.viste = {};
    for (const k in rig) this.viste[k] = new Vista(engine, rig[k], imgs[k], imgs[k + '_piede']);
    this.x = o.x || 0; this.t = 0; this.prima = null; this.cambio = 0; this.ph = 0; this.w = 0;
    this.vento = o.vento || -0.3; this.luce = o.luce || 1;
    this.copione = []; this.extra = { rot: {}, y: 0 }; this.z = o.z; this.posaBase = o.posaBase || {};
    this.vista = o.vista || 'profilo';
    this.ombra = o.ombra;
  }
  /* I disegni delle viste: { profilo: texture, profilo_piede: texture, dietro: texture, ... } (quelli che mancano restano come sono). */
  disegni(texs) { for (const k in this.viste) this.viste[k].usaDisegno(texs[k], texs[k + '_piede']); }
  /* Il copione: [[tempo, 'cammina', da, a] | [tempo, 'fermati'] | [tempo, 'vista', nome, scatto] | [tempo, 'capo', gradi, durata]] */
  recita(copione) { this.copione = copione.slice().sort((a, b) => a[0] - b[0]); this.fatti = 0; }
  /* Guidata da fuori (la linea del tempo del programma): posizione, vista, verso e passo arrivano gia' calcolati per
     l'istante da mostrare; all'attrice restano il respiro, la stoffa e lo scatto dei cambi di vista.
     s = { x, z, vista, specchio, ph (fase del passo), w (0 ferma, 1 cammina) }; secco = cambio di vista senza scatto. */
  metti(s, secco) {
    const sp = !!s.specchio;
    if (s.vista !== this.vista || sp !== !!this.specchio) {
      this.prima = this.vista; this.vista = s.vista; this.specchio = sp; this.cambio = secco ? 0 : 1; this.scatto = null;
      const v = this.viste[this.vista];
      for (const k in v.catene) v.catene[k].ripartire = true;
      v.pronta = false;
    }
    this.x = s.x; this.z = s.z; this.ph = s.ph; this.w = s.w; this.guidata = true;
  }
  /* Dopo un salto nel tempo: stoffa e catene ripartono dalla posa, senza frustate. */
  riparti() {
    for (const k in this.viste) { const v = this.viste[k]; v.pronta = false; for (const c in v.catene) v.catene[c].ripartire = true; }
    this.cambio = 0;
  }
  update(dt) {
    this.t += dt;
    if (this.guidata) { if (this.cambio > 0) this.cambio = Math.max(0, this.cambio - dt / 0.13); return; }
    while (this.fatti < this.copione.length && this.copione[this.fatti][0] <= this.t) this._ordine(this.copione[this.fatti++]);
    // camminata: si avvia e si ferma senza scatti
    const vuole = (this.meta !== undefined && this.meta !== null) || this.via ? 1 : 0;
    this.w += (vuole - this.w) * (1 - Math.exp(-dt * (vuole ? 3.2 : 5)));
    if (this.via) {                                                         // si allontana verso il fondo
      const v = PASSO * 2 * CADENZA, dz = Math.min(this.via.z1 - this.z, v * dt * Math.max(this.w, 0.15));
      this.z += dz; this.ph += dz / (PASSO * 2); this.x = this.via.x(this.z);
      if (this.z >= this.via.z1 - 1e-4) this.via = null;
    } else if (this.meta !== null && this.meta !== undefined) {
      const v = PASSO * 2 * CADENZA, resta = this.meta - this.x;
      if (resta <= 0.02) { this.meta = null; }
      else { const passo = Math.min(resta, v * dt * Math.max(this.w, 0.15)); this.x += passo; this.ph += passo / (PASSO * 2); }
    } else if (this.w > 0.01) {
      // si ferma: il piede in volo va a posarsi, il ciclo rallenta verso l'appoggio doppio
      const fase = this.ph - Math.floor(this.ph), meta = fase < 0.04 ? 0.04 : fase < 0.54 ? 0.54 : 1.04;      // appoggio doppio
      this.ph += Math.min(meta - fase, dt * CADENZA * 0.8);
    }
    // cambio di vista: stacco netto, il disegno nuovo entra stretto e si apre in pochi fotogrammi
    if (this.cambio > 0) this.cambio = Math.max(0, this.cambio - dt / 0.13);
    // le azioni del capo e del corpo (piccoli movimenti scritti nel copione)
    for (const a of this.azioni || []) a.t += dt;
    this.azioni = (this.azioni || []).filter(a => a.t < a.dur + 0.6);
  }
  _ordine(c) {
    const [, cosa] = c;
    if (cosa === 'cammina') { this.x = c[2]; this.meta = c[3]; this.w = 0; }
    else if (cosa === 'allontanati') { this.z = c[2]; this.via = { z1: c[3], x: c[4] }; this.x = c[4](c[2]); this.w = c[5] ? 1 : 0; this.vista = 'dietro'; }
    else if (cosa === 'fermati') this.meta = null;
    else if (cosa === 'vista') {
      this.prima = this.vista; this.vista = c[2]; this.cambio = 1;
      const v = this.viste[c[2]];
      for (const k in v.catene) { v.catene[k].ripartire = true; }
      this.scatto = c[3] || null;
    } else if (cosa === 'gesto') (this.azioni = this.azioni || []).push({ rot: c[2], y: c[3] || 0, dur: c[4] || 0.4, t: 0 });
  }
  /* La posa adesso: camminata mescolata alla posa ferma, respiro, gesti del copione. */
  _posa() {
    const cam = this.w > 0.001 ? (this.vista === 'dietro' || this.vista === 'fronte' ? camminataDietro(this.ph) : camminata(this.ph)) : FERMA;
    const P = mescola(FERMA, cam, ease(this.w));
    // a camminata finita i piedi restano dove si sono posati, poi si riaccostano
    const resp = Math.sin(this.t * 1.6);
    P.rot.petto = (P.rot.petto || 0) + 0.5 * resp; P.rot.testa = (P.rot.testa || 0) + 0.6 * Math.sin(this.t * 0.7);
    P.y += 0.002 * resp;
    const base = (this.posaBase || {})[this.vista] || {};
    for (const o in base) P.rot[o] = (P.rot[o] || 0) + base[o];
    for (const a of this.azioni || []) {
      const k = a.t < a.dur ? ease(a.t / a.dur) : 1;
      for (const o in a.rot) P.rot[o] = (P.rot[o] || 0) + a.rot[o] * k;
      P.y += a.y * (a.t < a.dur ? Math.sin(Math.PI * a.t / a.dur) : 0);
    }
    return P;
  }
  costruisci(dt) {
    const P = this._posa(), out = [];
    const flip = this.specchio ? -1 : 1;                                  // specchiata: il vento va girato, cosi' sullo schermo soffia dalla stessa parte
    const v = this.viste[this.vista], M = v.posa(P, this.x, dt, this.vento * flip, this.cambio > 0.99 ? this.scatto : null);
    if (this.ombra && !this.terra) out.push(this.ombra(this.x, P, this.vista, this.z));
    v.calcio = this.vista === 'dietro' || this.vista === 'fronte' ? { ph: this.ph, w: ease(this.w) } : null;
    const k = this.cambio, sq = k > 0 ? 1 - 0.13 * k * k : 1;
    const piedi = v.piedi(M, P, this.luce, this.luce * 0.72, this.x, flip);
    const corpo = v.costruisci(M, this.luce, sq, this.x, dt, this.t, (this.brezza !== undefined ? this.brezza : this.vento * 0.9) * flip, flip);
    if (this.terra) out.push(...this._ombreATerra(v, P));                   // prima le ombre: stanno sotto di lei
    out.push(...piedi, corpo);
    return out;
  }
  /* Le ombre stanno sul pavimento, in prospettiva: l'impronta scura dove la stoffa tocca terra (sempre) e, al sole,
     l'ombra portata con la sua sagoma, allungata nella direzione opposta al sole. terra = { cam, sole: [kx, kz] | null,
     luce: 0..1 (quanto e' al sole), colore: [r, g, b], alfa, contatto }. Un punto del pavimento (X, 0, Z) si disegna alla
     profondita' di lei con le proporzioni della prospettiva: cosi' segue anche la camera. */
  _ombreATerra(v, P) {
    const T = this.terra, cam = T.cam, cz = cam.z, cx = cam.x, cy = cam.y, z = this.z, out = [];
    const aNodo = (X, Z) => { const k = (z - cz) / Math.max(0.25, Z - cz); return [cx + (X - cx) * k, cy * (1 - k)]; };
    // impronta: un'ellisse sul pavimento attorno ai piedi, un poco piu' dietro dell'orlo
    const flip = this.specchio ? -1 : 1;
    const imp = IMPRONTE[this.vista] || IMPRONTE.profilo, xc = this.x + ((P.x || 0) + imp.dx) * flip;
    const mb = this.mbImpronta || (this.mbImpronta = new AF.MeshBuilder(T.texImpronta, 12));
    mb.tex = T.texImpronta; mb.sagoma = T.colore; mb.reset();
    const a = -(T.contatto == null ? 0.5 : T.contatto);
    const c = [[xc - imp.rx, z + imp.dz + imp.rz, 0, 0], [xc + imp.rx, z + imp.dz + imp.rz, 1, 0], [xc + imp.rx, z + imp.dz - imp.rz, 1, 1], [xc - imp.rx, z + imp.dz - imp.rz, 0, 1]];
    const q = c.map(([X, Z, u, w]) => { const n = aNodo(X, Z); return [n[0], n[1], u, w]; });
    for (const i of [0, 1, 3, 1, 2, 3]) mb._p(q[i][0], q[i][1], q[i][2], q[i][3], a);
    out.push(mb);
    // ombra portata: ogni punto del disegno (alto y sopra il pavimento) cade sul pavimento lungo la direzione del sole
    const forza = (T.luce || 0) * (T.alfa == null ? 0.42 : T.alfa);
    if (T.sole && forza > 0.01 && v.punti) {
      const pts = v.punti, n = pts.length / 2, kx = T.sole[0], kz = T.sole[1];
      const o = v.ombraPunti || (v.ombraPunti = new Float32Array(n * 2)), al = v.ombraAlfa || (v.ombraAlfa = new Float32Array(n));
      for (let i = 0; i < n; i++) {
        const y = Math.max(0, pts[i * 2 + 1]), Xs = this.x + (pts[i * 2] - this.x) * flip - y * kx, Zs = z - y * kz, r = aNodo(Xs, Zs);
        o[i * 2] = r[0]; o[i * 2 + 1] = r[1];
        al[i] = -forza * (T.soleA ? T.soleA(Xs, Zs) : 1);                  // sul selciato gia' in ombra l'ombra non si vede
      }
      const ms = v.mbOmbra || (v.mbOmbra = new AF.MeshBuilder(v.tex, v.T.length * 3 + 6));
      ms.tex = v.tex; ms.sagoma = T.colore; ms.reset();
      const UV = v.UV;
      for (const tr of v.T) for (const j of tr) ms._p(o[j * 2], o[j * 2 + 1], UV[j * 2], UV[j * 2 + 1], al[j] > -0.002 ? -0.002 : al[j]);
      out.push(ms);
    }
    return out;
  }
}

/* Ombra sotto i piedi: piatta, colore pieno e bordo netto, come nei cartoni (niente sfumatura da oggetto 3D). */
function ombraTex(engine) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(58,40,72,0.5)'; g.beginPath(); g.ellipse(128, 64, 124, 60, 0, 0, Math.PI * 2); g.fill();
  return engine.texture(c, false);
}

/* L'impronta sul pavimento: un'ellisse piena dal bordo netto, appena ammorbidito. */
function improntaTex(engine) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(128, 64, 122, 58, 0, 0, Math.PI * 2); g.fill();
  return engine.texture(c, false);
}

/* Mette in scena l'attrice: restituisce il livello per il motore e l'attrice da comandare. */
function create(engine, rig, imgs, o) {
  const tex = ombraTex(engine), mbO = new AF.MeshBuilder(tex, 12);
  const ombra = (x, P, vista, z) => {
    mbO.reset();
    const dietro = vista === 'dietro', w = dietro ? 0.72 : 0.95;
    // la macchia sta per terra: vista da vicino e' piu' alta, lontano si schiaccia
    const h = dietro && z ? clamp(0.34 * 1.2 / z, 0.05, 0.3) : 0.2, x0 = x + (P.x || 0) - w * (dietro ? 0.5 : 0.62), y = 0.0;
    const a = -0.9 * (attrice.ombraForza !== undefined ? attrice.ombraForza : 1);
    mbO._p(x0, y + h * 0.5, 0, 0, a); mbO._p(x0 + w, y + h * 0.5, 1, 0, a); mbO._p(x0, y - h * 0.5, 0, 1, a);
    mbO._p(x0 + w, y + h * 0.5, 1, 0, a); mbO._p(x0 + w, y - h * 0.5, 1, 1, a); mbO._p(x0, y - h * 0.5, 0, 1, a);
    return mbO;
  };
  const attrice = new Attrice(engine, rig, imgs, Object.assign({ ombra }, o));
  let ultimo = 1 / 60;
  const node = {
    group: 'actor', type: 'mesh', z: o.z, pre: false, mirror: false, tint: o.tint || [1, 1, 1],
    update(dt) { attrice.update(dt); ultimo = dt; node.z = attrice.z; },
    batches() { return attrice.costruisci(ultimo); }
  };
  return { node, attrice };
}

global.AnimeTavola = { create, camminata, camminataDietro, improntaTex, IMPRONTE,
  passo(p, c) { PASSO = p; CADENZA = c; },
  stile(o) { Object.assign(STILE, o || {}); return Object.assign({}, STILE, { passo: PASSO, cadenza: CADENZA }); } };
})(window);
