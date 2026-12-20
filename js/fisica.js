/* Fisica del motore (tappa 2).
   - MeshBuilder: trasforma ossa e catene in triangoli, così un disegno si piega senza ridisegnarlo.
   - Chain: catena di molle per capelli e stoffa, spinta da gravità, vento e movimento del corpo.
   - Props: corpi rigidi (scatole, cono, lattine) con gravità, urti e rimbalzi; usa Matter.js. */
(function (global) {
'use strict';
const AE = global.AnimeEngine, clamp = AE.clamp;

/* Raccoglie triangoli: posizione in metri, coordinate dell'immagine, luce. */
class MeshBuilder {
  constructor(tex, maxVerts) { this.tex = tex; this.cap = maxVerts || 4000; this.v = new Float32Array(this.cap * 5); this.n = 0; }
  reset() { this.n = 0; return this; }
  /* Ribalta o schiaccia in orizzontale, attorno alla linea x = ax, i punti aggiunti da `from` in poi (f = −1 li specchia). */
  scaleX(from, ax, f) { const a = this.v; for (let i = from; i < this.n; i++) a[i * 5] = ax + (a[i * 5] - ax) * f; }
  _p(x, y, u, v, s) { if (this.n >= this.cap) return; const o = this.n * 5, a = this.v; a[o] = x; a[o + 1] = y; a[o + 2] = u; a[o + 3] = v; a[o + 4] = s; this.n++; }
  /* Rettangolo ruotato attorno a un perno. (x, y) è dove va il perno; px, py dicono dov'è il perno
     dentro il rettangolo, da 0 a 1 partendo dall'angolo in alto a sinistra. Angolo antiorario. */
  quad(x, y, w, h, ang, uv, shade, px, py) {
    const c = Math.cos(ang || 0), s = Math.sin(ang || 0), sh = shade == null ? 1 : shade;
    const ax = -(px == null ? 0.5 : px) * w, ay = (py == null ? 0.5 : py) * h;
    const P = (lx, ly) => [x + lx * c - ly * s, y + lx * s + ly * c];
    const tl = P(ax, ay), tr = P(ax + w, ay), bl = P(ax, ay - h), br = P(ax + w, ay - h), u0 = uv[0], v0 = uv[1], u1 = uv[2], v1 = uv[3];
    this._p(tl[0], tl[1], u0, v0, sh); this._p(tr[0], tr[1], u1, v0, sh); this._p(bl[0], bl[1], u0, v1, sh);
    this._p(tr[0], tr[1], u1, v0, sh); this._p(br[0], br[1], u1, v1, sh); this._p(bl[0], bl[1], u0, v1, sh);
  }
  /* Nastro lungo una linea di punti: il disegno viene steso lungo la linea e si piega con lei.
     hw = mezza larghezza in metri; capA e capB allungano le due estremità. */
  ribbon(pts, hw, uv, shade, capA, capB) {
    const n = pts.length;
    if (n < 2) return;
    const sh = shade == null ? 1 : shade, P = [];
    let dx = pts[1][0] - pts[0][0], dy = pts[1][1] - pts[0][1], l = Math.hypot(dx, dy) || 1;
    if (capA) P.push([pts[0][0] - dx / l * capA, pts[0][1] - dy / l * capA]);
    for (const p of pts) P.push(p);
    dx = pts[n - 1][0] - pts[n - 2][0]; dy = pts[n - 1][1] - pts[n - 2][1]; l = Math.hypot(dx, dy) || 1;
    if (capB) P.push([pts[n - 1][0] + dx / l * capB, pts[n - 1][1] + dy / l * capB]);
    const m = P.length, len = new Float32Array(m);
    for (let i = 1; i < m; i++) len[i] = len[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
    const tot = len[m - 1] || 1, u0 = uv[0], v0 = uv[1], u1 = uv[2], v1 = uv[3];
    let lx = 0, ly = 0, rx = 0, ry = 0, lv = 0;
    for (let i = 0; i < m; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(m - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl; ty /= tl;
      const nx = ty * hw, ny = -tx * hw, Lx = P[i][0] - nx, Ly = P[i][1] - ny, Rx = P[i][0] + nx, Ry = P[i][1] + ny, v = v0 + (v1 - v0) * len[i] / tot;
      if (i > 0) {
        this._p(lx, ly, u0, lv, sh); this._p(rx, ry, u1, lv, sh); this._p(Lx, Ly, u0, v, sh);
        this._p(rx, ry, u1, lv, sh); this._p(Rx, Ry, u1, v, sh); this._p(Lx, Ly, u0, v, sh);
      }
      lx = Lx; ly = Ly; rx = Rx; ry = Ry; lv = v;
    }
  }
}

/* Due ossa a → j → b con la giuntura arrotondata, così gomito e ginocchio si piegano morbidi. */
function bend(a, j, b, r) {
  const d1x = j[0] - a[0], d1y = j[1] - a[1], l1 = Math.hypot(d1x, d1y) || 1, d2x = b[0] - j[0], d2y = b[1] - j[1], l2 = Math.hypot(d2x, d2y) || 1;
  const r1 = Math.min(r, l1 * 0.45), r2 = Math.min(r, l2 * 0.45);
  const p0 = [j[0] - d1x / l1 * r1, j[1] - d1y / l1 * r1], p2 = [j[0] + d2x / l2 * r2, j[1] + d2y / l2 * r2], out = [a, p0];
  for (const t of [0.25, 0.5, 0.75]) { const s = 1 - t; out.push([s * s * p0[0] + 2 * s * t * j[0] + t * t * p2[0], s * s * p0[1] + 2 * s * t * j[1] + t * t * p2[1]]); }
  out.push(p2, b);
  return out;
}

/* Catena di molle (integrazione di Verlet): il primo punto è attaccato al corpo, gli altri lo seguono. */
class Chain {
  constructor(n, seg, o) {
    this.n = n; this.seg = seg; this.p = new Float32Array(n * 2); this.q = new Float32Array(n * 2);
    this.drag = o.drag; this.g = o.g; this.damp = o.damp; this.stiff = o.stiff || 0; this.t = Math.random() * 10; this.started = false;
  }
  place(ax, ay, dx, dy) {
    for (let i = 0; i < this.n; i++) { this.p[i * 2] = this.q[i * 2] = ax + dx * this.seg * i; this.p[i * 2 + 1] = this.q[i * 2 + 1] = ay + dy * this.seg * i; }
    this.started = true;
  }
  /* Sposta tutta la catena di lato insieme a chi la porta, senza cambiarne la forma. */
  shift(dx) { for (let i = 0; i < this.n; i++) { this.p[i * 2] += dx; this.q[i * 2] += dx; } }
  step(dt, ax, ay, wind) {
    if (!this.started) this.place(ax, ay, -0.35, -0.94);
    const p = this.p, q = this.q, n = this.n, h2 = dt * dt;
    this.t += dt;
    for (let i = 1; i < n; i++) {
      const o = i * 2, vx = p[o] - q[o], vy = p[o + 1] - q[o + 1];
      const gust = wind * (1 + 0.45 * Math.sin(this.t * 1.9 + i * 0.6) + 0.3 * Math.sin(this.t * 5.3 + i * 1.7));
      const fx = this.drag * (gust - vx / dt), fy = -this.g + this.drag * 0.35 * (0.6 * Math.sin(this.t * 3.1 + i) - vy / dt);
      q[o] = p[o]; q[o + 1] = p[o + 1];
      p[o] += vx * this.damp + fx * h2; p[o + 1] += vy * this.damp + fy * h2;
    }
    p[0] = q[0] = ax; p[1] = q[1] = ay;
    for (let k = 0; k < 4; k++) {
      for (let i = 1; i < n; i++) {
        const a = (i - 1) * 2, b = i * 2, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], d = Math.hypot(dx, dy) || 1e-6, f = (d - this.seg) / d;
        if (i === 1) { p[b] -= dx * f; p[b + 1] -= dy * f; }
        else { p[a] += dx * f * 0.5; p[a + 1] += dy * f * 0.5; p[b] -= dx * f * 0.5; p[b + 1] -= dy * f * 0.5; }
      }
      if (this.stiff) for (let i = 2; i < n; i++) {           // tiene un po' la forma: la catena non si ripiega su se stessa
        const a = (i - 2) * 2, b = i * 2, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], d = Math.hypot(dx, dy) || 1e-6, rest = this.seg * 2 * this.stiff;
        if (d < rest) { const f = (d - rest) / d * 0.5; if (i > 2) { p[a] += dx * f; p[a + 1] += dy * f; } p[b] -= dx * f; p[b + 1] -= dy * f; }
      }
    }
    for (let i = 1; i < n; i++) if (p[i * 2 + 1] < 0.03) p[i * 2 + 1] = 0.03;
  }
  points() { const out = []; for (let i = 0; i < this.n; i++) out.push([this.p[i * 2], this.p[i * 2 + 1]]); return out; }
}

/* Corpi rigidi sul piano del personaggio. Unità esterne: metri e secondi, y verso l'alto.
   Dentro Matter: 100 punti per metro, y verso il basso, passi fissi a 60 al secondo. */
class Props {
  constructor(M) {
    this.M = M || null; this.items = []; this.acc = 0; this.onBounce = null;
    if (!M) return;
    const e = this.engine = M.Engine.create({ enableSleeping: true });
    e.positionIterations = 8; e.velocityIterations = 6;
    this.ground = M.Bodies.rectangle(0, 60, 400000, 120, { isStatic: true, friction: 0.85, restitution: 0.1 });
    M.Composite.add(e.world, this.ground);
    M.Events.on(e, 'collisionStart', ev => {
      if (!this.onBounce) return;
      for (const pr of ev.pairs) {
        const b = pr.bodyA === this.ground ? pr.bodyB : pr.bodyB === this.ground ? pr.bodyA : null;
        if (b && b.speed > 1.2) this.onBounce(b.position.x / 100, b.speed * 0.6);
      }
    });
  }
  add(kind, x, y, w, h, o) {
    const it = { kind, w, h, x, y, a: 0, vx: 0, vy: 0, spin: 0, off: [0, 0] }, M = this.M;
    if (M) {
      const S = 100, opt = Object.assign({ friction: 0.6, frictionStatic: 0.9, restitution: 0.2, density: 0.0008 }, o || {});
      const b = it.body = kind === 'cone' ? M.Bodies.trapezoid(x * S, -y * S, w * S, h * S, 0.8, opt) : M.Bodies.rectangle(x * S, -y * S, w * S, h * S, opt);
      it.off = [((b.bounds.min.x + b.bounds.max.x) / 2 - b.position.x) / S, -((b.bounds.min.y + b.bounds.max.y) / 2 - b.position.y) / S];
      M.Composite.add(this.engine.world, b);
    }
    this.items.push(it);
    return it;
  }
  remove(it) {
    const i = this.items.indexOf(it);
    if (i >= 0) this.items.splice(i, 1);
    if (it.body) this.M.Composite.remove(this.engine.world, it.body);
  }
  /* Dà una spinta: velocità in metri al secondo, rotazione in radianti al secondo (antioraria). */
  launch(it, vx, vy, spin) {
    if (it.body) {
      const M = this.M;
      M.Sleeping.set(it.body, false);
      M.Body.setVelocity(it.body, { x: vx * 100 / 60, y: -vy * 100 / 60 });
      M.Body.setAngularVelocity(it.body, -spin / 60);
    } else { it.vx = vx; it.vy = vy; it.spin = spin; }
  }
  step(dt) {
    const M = this.M;
    if (M) {
      this.acc += dt;
      let k = 0;
      while (this.acc >= 1 / 60 && k < 3) { M.Engine.update(this.engine, 1000 / 60); this.acc -= 1 / 60; k++; }
      if (k === 3) this.acc = 0;
      for (const it of this.items) { const b = it.body; it.x = b.position.x / 100; it.y = -b.position.y / 100; it.a = -b.angle; }
    } else {
      for (const it of this.items) {          // senza libreria: solo caduta e rimbalzo, per le lattine
        if (it.kind !== 'can') continue;
        it.vy -= 9.8 * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.a += it.spin * dt;
        if (it.y < it.h / 2) { it.y = it.h / 2; if (this.onBounce && it.vy < -1.5) this.onBounce(it.x, -it.vy); it.vy = -it.vy * 0.4; it.vx *= 0.7; it.spin *= 0.5; if (Math.abs(it.vy) < 0.7) { it.vy = 0; it.vx *= 0.9; it.spin = 0; it.a = Math.PI / 2; } }
      }
    }
  }
  /* Primo oggetto colpibile toccato lungo il segmento (x0,y0) → (x1,y1). */
  hit(x0, y0, x1, y1) {
    const M = this.M;
    if (!M) return null;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5, pt = { x: (x0 + (x1 - x0) * t) * 100, y: -(y0 + (y1 - y0) * t) * 100 };
      for (const it of this.items) if (it.kind !== 'can' && M.Vertices.contains(it.body.vertices, pt)) return it;
    }
    return null;
  }
  /* Disegna gli oggetti: un rettangolo ruotato per ciascuno, più l'ombra a terra. */
  build(mb, shadow, uvs, persp) {
    for (const it of this.items) {
      const c = Math.cos(it.a), s = Math.sin(it.a), cx = it.x + it.off[0] * c - it.off[1] * s, cy = it.y + it.off[0] * s + it.off[1] * c;
      mb.quad(cx, cy, it.w, it.h, it.a, uvs[it.kind], 1);
      const k = clamp(1 - (it.y - it.h * 0.5) / 1.6, 0, 1);
      if (k > 0.02) shadow.quad(it.x, 0, it.w * (1.9 - 0.5 * k), it.w * 1.2 * persp, 0, uvs.shadow, -0.75 * k);
    }
  }
}

global.AnimeFisica = { MeshBuilder, Chain, Props, bend };
})(window);
