/* Animation Regia · il laboratorio del manichino.
   Un manichino 3D (il corpo CC0 di MakeHuman, con scheletro e pesi) a cui si fanno aderire i disegni del personaggio.
   - Le viste: fino a otto disegni, uno ogni 45 gradi. Ogni disegno si appoggia sul manichino visto dalla stessa parte e si
     allinea a mano (sposta, ingrandisci, specchia).
   - L'aderenza: dove il disegno è più largo del corpo (armatura, pantaloni, capelli) il manichino si gonfia fino al suo bordo.
     Per ogni vista si guarda il contorno: ogni punto del bordo del manichino cammina lungo la sua normale finché resta dentro
     il disegno; se incontra un'altra parte del corpo si ferma a metà strada.
   - La fusione: ogni punto della superficie prende il colore dalle viste che lo guardano più di fronte e che lo vedono
     davvero (non quelle in cui è coperto da un braccio). Il passaggio da una vista all'altra può essere netto o morbido.
   I disegni restano interi in una sola immagine (otto celle); la fusione la fa la scheda grafica punto per punto, quindi
   mentre si allinea un disegno il risultato si vede subito. */
(function (global) {
'use strict';
const CELLA = 1024, BORDO = 10, MASCH = 256, GW = 176, GH = 336, GX0 = -1.1, GY0 = -0.1, GPM = 80, TMAX = 0.22;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const RAD = Math.PI / 180;
/* Le otto viste: l'angolo è di quanto la camera gira attorno al personaggio, verso la sua sinistra. */
const VISTE = [
  { ang: 0, nome: 'Di fronte' }, { ang: 45, nome: 'Tre quarti, verso sinistra' }, { ang: 90, nome: 'Profilo, verso sinistra' },
  { ang: 135, nome: 'Di spalle a tre quarti, verso sinistra' }, { ang: 180, nome: 'Di spalle' },
  { ang: 225, nome: 'Di spalle a tre quarti, verso destra' }, { ang: 270, nome: 'Profilo, verso destra' }, { ang: 315, nome: 'Tre quarti, verso destra' }];

const K1 = 1 - BORDO / CELLA;
const GIRA = `vec3 gira(vec3 p) { float x = p.x * uCam.x - p.z * uCam.y, z = p.x * uCam.y + p.z * uCam.x; return vec3(x, p.y * uCam.z - z * uCam.w, p.y * uCam.w + z * uCam.z); }`;
const VS = `
attribute vec3 aPos, aRest, aNor, aZona; attribute vec4 aW0, aW1, aCorr;
uniform vec4 uCam, uOtt; uniform float uTorna;
varying vec3 vRest; varying vec4 vCorr; varying vec4 vW0, vW1; varying float vLuce;
${GIRA}
void main() {
  vec3 p = aPos + aNor * uOtt.w;
  float t = uTorna * aZona.z;                                           // testa e mani girano meno del corpo: restano quasi come nel disegno del lato più vicino
  if (t != 0.0) { float c = cos(t), s = sin(t); vec2 d = p.xz - aZona.xy; p.xz = aZona.xy + vec2(d.x * c + d.y * s, d.y * c - d.x * s); }
  vec3 v = gira(p - vec3(0.0, uOtt.z, 0.0)), n = gira(aNor);
  vRest = aRest; vCorr = aCorr; vW0 = aW0; vW1 = aW1; vLuce = dot(n, normalize(vec3(-0.35, 0.45, 0.82)));
  gl_Position = vec4(v.x * uOtt.x, v.y * uOtt.y, -v.z * 0.4 + uOtt.w * 10.0, 1.0);   // il contorno sta anche un poco più indietro: così non spunta in mezzo al viso
}`;
/* Il colore di un punto: la media dei disegni che lo guardano, pesata. Ogni peso è fatto di due parti: quanto la vista guarda
   quel punto di fronte (sta nei punti del manichino) e quanto la vista è vicina a dove sta guardando la camera (uV).
   Dove i disegni che contano non hanno niente (sfondo), il manichino si ritaglia: prende la sagoma del disegno. */
const FS = `
precision highp float;
uniform sampler2D uAtl; uniform vec4 uA[8], uB[8]; uniform float uV[8]; uniform vec4 uOpz, uSolo, uAn, uBn;
varying vec3 vRest; varying vec4 vW0, vW1, vCorr; varying float vLuce;
void somma(vec4 A, vec4 B, float w, inout vec4 acc, inout float tot) {
  if (w <= 0.0 || A.w <= 0.0) return;
  vec2 c = vec2(0.5 + (vRest.x * A.x + vRest.z * A.y - B.x) * A.z, ${K1.toFixed(5)} - (vRest.y - B.y) * A.w);
  tot += w;
  if (c.x < 0.004 || c.x > 0.996 || c.y < 0.004 || c.y > 0.996) return;
  acc += texture2D(uAtl, B.zw + c * vec2(0.25, 0.5)) * w;
}
void main() {
  if (uOpz.x < 0.5) { gl_FragColor = vec4(uSolo.a > 0.5 ? uSolo.rgb : vec3(0.56, 0.59, 0.72) * (vLuce > 0.28 ? 1.0 : 0.72), 1.0); return; }   // il manichino nudo: due toni netti
  vec4 acc = vec4(0.0); float tot = 0.0;
  for (int k = 0; k < 4; k++) { somma(uA[k], uB[k], vW0[k] * mix(1.0, uV[k], vCorr.w), acc, tot); somma(uA[k + 4], uB[k + 4], vW1[k] * mix(1.0, uV[k + 4], vCorr.w), acc, tot); }
  float a = tot > 0.0 ? acc.a / tot : 0.0;
  vec3 col = acc.rgb / max(acc.a, 1e-6) + vCorr.rgb * uOpz.z;
  if (uOpz.w > 0.5) {                                                   // pelle unica: la sagoma è quella del disegno del lato più vicino
    vec2 c = vec2(0.5 + (vRest.x * uAn.x + vRest.z * uAn.y - uBn.x) * uAn.z, ${K1.toFixed(5)} - (vRest.y - uBn.y) * uAn.w);
    vec4 t = (c.x < 0.004 || c.x > 0.996 || c.y < 0.004 || c.y > 0.996) ? vec4(0.0) : texture2D(uAtl, uBn.zw + c * vec2(0.25, 0.5));
    col = mix(t.rgb / max(t.a, 1e-6), col, smoothstep(0.3, 0.7, a));     // dove il suo disegno lì non ha niente, il colore lo dà il lato più vicino
    a = t.a;
  }
  if (a < (uOpz.y > 0.5 ? 0.06 : 0.5)) discard;
  gl_FragColor = vec4(uSolo.a > 0.5 ? uSolo.rgb : col, uOpz.y > 0.5 ? smoothstep(0.2, 0.8, a) : 1.0);
}`;
/* Un disegno steso su un foglio piatto che passa per il centro del corpo: serve per appoggiarlo in trasparenza mentre si
   allinea, e per mostrare quello che sporge dal corpo (spada, coda dei capelli), che il manichino non può portare. */
const VQ = `attribute vec3 aP, aT; uniform vec4 uCam, uOtt; uniform vec3 uTorna; varying vec2 vT; varying float vDietro;
${GIRA}
void main() { vec3 p = aP; float t = uTorna.x * aT.z; if (t != 0.0) { float c = cos(t), s = sin(t); vec2 d = p.xz - uTorna.yz; p.xz = uTorna.yz + vec2(d.x * c + d.y * s, d.y * c - d.x * s); }
  vec3 v = gira(p - vec3(0.0, uOtt.z, 0.0)); vT = aT.xy; vDietro = aT.z; gl_Position = vec4(v.x * uOtt.x, v.y * uOtt.y, -v.z * 0.4, 1.0); }`;
const FQ = `precision highp float; uniform sampler2D uAtl, uFuori; uniform vec4 uCella; uniform vec3 uAlfa; varying vec2 vT; varying float vDietro;
void main() {
  vec2 c = uCella.xy + vT * vec2(0.25, 0.5); vec4 t = texture2D(uAtl, c);
  if (uAlfa.z > 0.5) {                                                  // il disegno intero: pieno dove c'è, niente dove non c'è
    if (t.a < (uAlfa.z > 1.5 ? 0.06 : 0.5)) discard;
    gl_FragColor = vec4(t.rgb / t.a * (1.0 - 0.24 * vDietro), uAlfa.z > 1.5 ? smoothstep(0.2, 0.8, t.a) : 1.0); return;   // la gamba e il braccio dietro sono un poco più scuri
  }
  gl_FragColor = t * (uAlfa.x * (uAlfa.y > 0.5 ? texture2D(uFuori, c).a : 1.0));
}`;

/* La distanza di ogni quadretto dal bordo della sagoma: positiva dentro il disegno, negativa fuori. */
function distanze(ms) {
  const n = MASCH, A = new Float32Array(n * n), B = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { const d = ms[i] > 96; A[i] = d ? 1e4 : 0; B[i] = d ? 0 : 1e4; }
  for (const D of [A, B]) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x; let v = D[i];
      if (x > 0) v = Math.min(v, D[i - 1] + 1);
      if (y > 0) { v = Math.min(v, D[i - n] + 1); if (x > 0) v = Math.min(v, D[i - n - 1] + 1.414); if (x < n - 1) v = Math.min(v, D[i - n + 1] + 1.414); }
      D[i] = v;
    }
    for (let y = n - 1; y >= 0; y--) for (let x = n - 1; x >= 0; x--) {
      const i = y * n + x; let v = D[i];
      if (x < n - 1) v = Math.min(v, D[i + 1] + 1);
      if (y < n - 1) { v = Math.min(v, D[i + n] + 1); if (x < n - 1) v = Math.min(v, D[i + n + 1] + 1.414); if (x > 0) v = Math.min(v, D[i + n - 1] + 1.414); }
      D[i] = v;
    }
  }
  for (let i = 0; i < n * n; i++) A[i] -= B[i];
  return A;
}

function crea(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, depth: true, alpha: true, premultipliedAlpha: true });
  if (!gl) throw new Error('la grafica 3D non è disponibile');
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  };
  const P1 = prog(VS, FS), P2 = prog(VQ, FQ);
  const U = n => gl.getUniformLocation(P1, n), A = n => gl.getAttribLocation(P1, n), U2 = n => gl.getUniformLocation(P2, n);
  const buf = {}; for (const k of ['pos', 'rest', 'nor', 'pos0', 'nor0', 'w0', 'w1', 'corr', 'zona', 'tri', 'quad', 'rete']) buf[k] = gl.createBuffer();
  const immagine = (w, h, formato) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, formato, w, h, 0, formato, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const atl = immagine(CELLA * 4, CELLA * 2, gl.RGBA);                  // le otto celle dei disegni
  const texFuori = immagine(MASCH * 4, MASCH * 2, gl.ALPHA);           // per ogni disegno, quello che resta fuori dal corpo
  const liscio = gl.getParameter(gl.SAMPLES) > 1;                      // i bordi ritagliati si possono sfumare

  /* ---------- lo stato ---------- */
  const S = { corpo: 'uomo', braccia: 0, dietro: 0, gambe: 0, aderenza: 1, netto: 6, contorno: true, sporgenze: true, modo: 'disegno', sfuma: 1,
    viste: VISTE.map(() => ({ fig: null, cella: null, masch: null, sd: null, hc: 0.8, specchio: false, alto: 1.8, ox: 0, oy: 0, da: null })) };
  const cam = { giro: 0, alza: 0.08, zoom: 1, scelta: -1, velo: 0.55, mostra: 'fuso', gira: false };
  let M = null, G = null, tavole = [], sporco = true, daRifare = true, quando = 0;
  const cambia = () => { daRifare = true; quando = performance.now(); };

  /* ---------- il manichino ---------- */
  async function carica(cartella) {
    const meta = await (await fetch(cartella + 'manichino.json')).json();
    const testo = atob(meta.dati), ottetti = new Uint8Array(testo.length);        // punti, triangoli e pesi stanno nello stesso file, scritti come testo
    for (let i = 0; i < testo.length; i++) ottetti[i] = testo.charCodeAt(i);
    const bin = ottetti.buffer;
    delete meta.dati;
    const n = meta.punti, t = meta.triangoli, corpi = {};
    let o = 0;
    for (const nome of meta.ordine) { corpi[nome] = new Float32Array(bin, o, n * 3); o += n * 12; }
    const tri = new Uint16Array(bin, o, t * 3); o += t * 6;
    const si = new Uint8Array(bin, o, n * 4); o += n * 4;
    const sw = new Uint8Array(bin, o, n * 4);
    // i vicini di ogni punto (per lisciare)
    const conta = new Uint32Array(n + 1), tmp = [];
    for (let i = 0; i < tri.length; i += 3) for (const [a, b] of [[tri[i], tri[i + 1]], [tri[i + 1], tri[i + 2]], [tri[i + 2], tri[i]]]) { tmp.push(a, b, b, a); }
    for (let i = 0; i < tmp.length; i += 2) conta[tmp[i] + 1]++;
    for (let i = 0; i < n; i++) conta[i + 1] += conta[i];
    const vic = new Uint16Array(tmp.length / 2), pos = conta.slice(0, n);
    for (let i = 0; i < tmp.length; i += 2) vic[pos[tmp[i]]++] = tmp[i + 1];
    M = { meta, n, corpi, tri, si, sw, vicI: conta, vic, ind: {} };
    meta.ossa.forEach((nm, i) => { M.ind[nm] = i; });
    // testa e mani: le ossa «head», «wrist» e tutte quelle che ne discendono. Per ogni punto: di che gruppo è e quanto ne fa parte
    const gruppi = ['head', 'wrist.L', 'wrist.R'].map(nm => {
      const s = new Set(M.ind[nm] === undefined ? [] : [M.ind[nm]]);
      for (let cambiato = true; cambiato;) { cambiato = false; meta.genitore.forEach((p, i) => { if (s.has(p) && !s.has(i)) { s.add(i); cambiato = true; } }); }
      return s;
    });
    // a che parte del corpo appartiene ogni punto: 0 busto, 1 testa, 2 e 3 braccia, 4 e 5 gambe (decide l'osso che lo tira di più)
    const capi = ['head', 'upperarm01.L', 'upperarm01.R', 'upperleg01.L', 'upperleg01.R'], parte = new Uint8Array(meta.ossa.length);
    capi.forEach((nm, gi) => {
      const s = new Set(M.ind[nm] === undefined ? [] : [M.ind[nm]]);
      for (let cambiato = true; cambiato;) { cambiato = false; meta.genitore.forEach((p, i) => { if (s.has(p) && !s.has(i)) { s.add(i); cambiato = true; } }); }
      s.forEach(b => { parte[b] = gi + 1; });
    });
    M.radici = [-1].concat(capi.map(nm => (M.ind[nm] === undefined ? -1 : M.ind[nm]))); M.gruppo = new Uint8Array(n);
    for (let i = 0; i < n; i++) { let m = 0; for (let j = 1; j < 4; j++) if (sw[i * 4 + j] > sw[i * 4 + m]) m = j; M.gruppo[i] = parte[si[i * 4 + m]]; }
    M.zona = new Uint8Array(n); M.zonaG = new Uint8Array(n); M.zonaF = new Float32Array(n);
    for (let i = 0; i < n; i++) gruppi.forEach((s, g) => {
      let t = 0;
      for (let j = 0; j < 4; j++) if (s.has(si[i * 4 + j])) t += sw[i * 4 + j];
      if (t / 255 > M.zonaF[i]) { M.zonaF[i] = t / 255; M.zonaG[i] = g + 1; M.zona[i] = t > 127 ? 1 : 0; }
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.tri); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tri, gl.STATIC_DRAW);
    daRifare = true;
  }
  /* Il corpo nella posa scelta (braccia e gambe più o meno aperte): ogni punto segue le sue ossa. */
  /* Le ossa in una posa: per ogni osso, come porta un punto dalla posa di partenza (braccia a V) a quella voluta.
     Senza `mossa` è la posa dei disegni (braccia e gambe come nei cursori); con `mossa` si aggiunge il movimento:
     { nome dell'osso: gradi (più = indietro), ..., su: metri }. */
  function ossaPosa(mossa) {
    const c = M.meta.corpi[S.corpo], H = c.teste, nb = H.length, R = new Float64Array(nb * 9), T = new Float64Array(nb * 3);
    const rz = { 'upperarm01.L': S.braccia, 'upperarm01.R': -S.braccia, 'upperleg01.L': S.gambe, 'upperleg01.R': -S.gambe };
    for (let i = 0; i < nb; i++) {
      const nome = M.meta.ossa[i], a = (rz[nome] || 0) * RAD, ca = Math.cos(a), sa = Math.sin(a);
      const d = ((nome.indexOf('upperarm01') === 0 ? S.dietro : 0) + (mossa && mossa[nome] || 0)) * RAD, cd = Math.cos(d), sd = Math.sin(d);
      const L = [ca, -sa, 0, cd * sa, cd * ca, -sd, sd * sa, sd * ca, cd], h = H[i], p = M.meta.genitore[i];   // prima apre o chiude (di lato), poi porta avanti o indietro
      const lt = [0, 1, 2].map(r => h[r] - (L[r * 3] * h[0] + L[r * 3 + 1] * h[1] + L[r * 3 + 2] * h[2]));          // L(p) = L·(p − h) + h
      if (p < 0) { R.set(L, i * 9); T.set(lt, i * 3); if (mossa) T[i * 3 + 1] += mossa.su || 0; continue; }
      const q = p * 9;
      for (let r = 0; r < 3; r++) {
        for (let k = 0; k < 3; k++) R[i * 9 + r * 3 + k] = R[q + r * 3] * L[k] + R[q + r * 3 + 1] * L[3 + k] + R[q + r * 3 + 2] * L[6 + k];
        T[i * 3 + r] = R[q + r * 3] * lt[0] + R[q + r * 3 + 1] * lt[1] + R[q + r * 3 + 2] * lt[2] + T[p * 3 + r];
      }
    }
    return { R, T };
  }
  /* I punti della pelle portati dalle ossa: ogni punto segue fino a quattro ossa, ognuna col suo peso. */
  function pelleSu(V, o, out) {
    const R = o.R, T = o.T;
    out = out || new Float32Array(M.n * 3);
    for (let i = 0; i < M.n; i++) {
      const x = V[i * 3], y = V[i * 3 + 1], z = V[i * 3 + 2];
      let X = 0, Y = 0, Z = 0;
      for (let j = 0; j < 4; j++) {
        const w = M.sw[i * 4 + j] / 255;
        if (!w) continue;
        const b = M.si[i * 4 + j], q = b * 9;
        X += w * (R[q] * x + R[q + 1] * y + R[q + 2] * z + T[b * 3]); Y += w * (R[q + 3] * x + R[q + 4] * y + R[q + 5] * z + T[b * 3 + 1]); Z += w * (R[q + 6] * x + R[q + 7] * y + R[q + 8] * z + T[b * 3 + 2]);
      }
      out[i * 3] = X; out[i * 3 + 1] = Y; out[i * 3 + 2] = Z;
    }
    return out;
  }
  function inPosa() { return pelleSu(M.corpi[S.corpo], ossaPosa(null)); }
  /* Il passo: quanto gira ogni osso in un istante della camminata. ph = passi fatti (1 = due passi, un ciclo intero),
     w = quanto sta camminando (0 fermo, 1 in pieno), passo = lunghezza di un passo in metri. Le gambe aprono quanto basta
     perché il piede a terra non scivoli; il ginocchio si piega quando la gamba viene avanti; le braccia vanno al contrario. */
  function passoOssa(m) {
    if (!m || !(m.w > 0.001)) return null;
    const H = M.meta.corpi[S.corpo].teste, lungo = Math.max(0.3, H[M.ind['upperleg01.L']][1] - H[M.ind['foot.L']][1]);
    const a = 2 * Math.PI * m.ph, s = Math.sin(a), c = Math.cos(a), w = m.w;
    const th = Math.asin(clamp((m.passo || 0.3) / 2 / lungo, 0, 0.6)) / RAD * w, gin = (9 + 1.7 * th) * w;
    const gS = gin * Math.pow(Math.max(0, c), 1.3) + 2 * w, gD = gin * Math.pow(Math.max(0, -c), 1.3) + 2 * w;
    return {
      'upperleg01.L': -th * s, 'upperleg01.R': th * s, 'lowerleg01.L': gS, 'lowerleg01.R': gD, 'foot.L': -(gS - th * s) * 0.5, 'foot.R': -(gD + th * s) * 0.5,
      'upperarm01.L': th * 1.1 * s, 'upperarm01.R': -th * 1.1 * s, 'lowerarm01.L': -(5 + 0.6 * th * Math.max(0, -s)) * w, 'lowerarm01.R': -(5 + 0.6 * th * Math.max(0, s)) * w,
      su: -lungo * (1 - Math.cos(th * RAD * s)) - 0.006 * w
    };
  }
  /* Dalla posa dei disegni a quella del passo: per ogni osso, lo spostamento da applicare alla pelle già rivestita. */
  function inMoto(mossa) {
    const A = ossaPosa(mossa), F = G.ossa, nb = A.T.length / 3, R = new Float64Array(nb * 9), T = new Float64Array(nb * 3);
    for (let b = 0; b < nb; b++) {
      const q = b * 9;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) R[q + r * 3 + k] = A.R[q + r * 3] * F.R[q + k * 3] + A.R[q + r * 3 + 1] * F.R[q + k * 3 + 1] + A.R[q + r * 3 + 2] * F.R[q + k * 3 + 2];
      for (let r = 0; r < 3; r++) T[b * 3 + r] = A.T[b * 3 + r] - (R[q + r * 3] * F.T[b * 3] + R[q + r * 3 + 1] * F.T[b * 3 + 1] + R[q + r * 3 + 2] * F.T[b * 3 + 2]);
    }
    return { R, T };
  }
  /* Quello che sporge dal corpo è un foglio fatto di tante tessere, e ogni tessera è attaccata a delle ossa.
     - I bordi (maniche, pantaloni, sandali: disegno che esce di poco dal corpo) seguono le ossa del punto del corpo più vicino,
       e stanno alla sua profondità.
     - Gli oggetti (spada, coda dei capelli: disegno che si allontana più di 9 cm) sono rigidi: tutti interi, fino a dove toccano
       il corpo, stanno attaccati alla testa se sono sopra il collo e ai fianchi se sono sotto.
     Ogni tessera si muove intera: tra due tessere che seguono ossa diverse può aprirsi una fessura, ma niente si tira come gomma. */
  const NX = 40, NY = 72;
  function rete(v, g, collo, fuori, ox0, oy0) {
    const nc = NX * NY, pr = v.fig.width / v.fig.height, lw = v.alto * pr / 2, hw = v.hc * pr / 2, m = v.specchio ? -1 : 1;
    const fianchi = M.ind.root || 0, testa = M.ind.head === undefined ? fianchi : M.ind.head;
    const chi = new Int32Array(nc).fill(-1), dist = new Float32Array(nc).fill(99), pieno = new Uint8Array(nc), oggetto = new Uint8Array(nc), prof = new Float32Array(nc), coda = [];
    const U = i => 0.5 + m * (i / NX * 2 - 1) * hw, W = j => K1 - j / NY * v.hc;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const q = j * NX + i, x = v.ox + ((i + 0.5) / NX * 2 - 1) * lw, y = v.oy + (j + 0.5) / NY * v.alto;
      const a0 = Math.floor(Math.min(U(i), U(i + 1)) * MASCH), a1 = Math.ceil(Math.max(U(i), U(i + 1)) * MASCH), b0 = Math.floor(W(j + 1) * MASCH), b1 = Math.ceil(W(j) * MASCH);
      for (let b = Math.max(0, b0); b <= Math.min(MASCH - 1, b1) && !pieno[q]; b++) for (let a = Math.max(0, a0); a <= Math.min(MASCH - 1, a1); a++) if (fuori[(oy0 + b) * MASCH * 4 + ox0 + a]) { pieno[q] = 1; break; }
      if (!pieno[q]) continue;
      const ix = Math.round((x - GX0) * GPM), iy = Math.round((y - GY0) * GPM);
      let meglio = 50;
      for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
        const a = ix + dx, b = iy + dy, d2 = dx * dx + dy * dy;
        if (d2 >= meglio || a < 0 || b < 0 || a >= GW || b >= GH) continue;
        const w = g.chi[b * GW + a];
        if (w >= 0) { meglio = d2; chi[q] = w; }
      }
      if (chi[q] >= 0) { dist[q] = Math.sqrt(meglio); prof[q] = g.D[chi[q]]; } else { oggetto[q] = 1; coda.push(q); }
    }
    const vicine = q => { const i = q % NX; return [i > 0 ? q - 1 : -1, i < NX - 1 ? q + 1 : -1, q - NX, q + NX].filter(r => r >= 0 && r < nc && pieno[r]); };
    for (let n = 0; n < coda.length; n++) for (const r of vicine(coda[n])) if (!oggetto[r] && dist[r] < dist[coda[n]]) { oggetto[r] = 1; coda.push(r); }   // dall'oggetto si scende lungo il disegno fino al corpo: anche l'attaccatura è sua
    // l'oggetto sta tutto alla profondità del punto dove tocca il corpo
    const giro = [], fatta = new Uint8Array(nc);
    for (let q = 0; q < nc; q++) if (oggetto[q] && chi[q] >= 0) { fatta[q] = 1; giro.push(q); }
    for (let n = 0; n < giro.length; n++) for (const r of vicine(giro[n])) if (oggetto[r] && !fatta[r]) { fatta[r] = 1; prof[r] = prof[giro[n]]; giro.push(r); }
    const celle = []; for (let q = 0; q < nc; q++) if (pieno[q]) celle.push(q);
    const nv = celle.length * 6, pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 3), osso = new Uint8Array(nv * 4), peso = new Float32Array(nv * 4);
    celle.forEach((q, n) => {
      const i = q % NX, j = Math.floor(q / NX), c = chi[q], yc = v.oy + (j + 0.5) / NY * v.alto, su = yc > collo;
      const zona = oggetto[q] || c < 0 ? (su ? 1 : 0) : M.zonaG[c] === 1 ? M.zonaF[c] : 0;
      [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]].forEach(([di, dj], e) => {
        const o = n * 6 + e, x = v.ox + ((i + di) / NX * 2 - 1) * lw, y = v.oy + (j + dj) / NY * v.alto;
        pos[o * 3] = x * g.c + prof[q] * g.s; pos[o * 3 + 1] = y; pos[o * 3 + 2] = -x * g.s + prof[q] * g.c;
        uv[o * 3] = U(i + di); uv[o * 3 + 1] = W(j + dj); uv[o * 3 + 2] = zona;
        if (oggetto[q] || c < 0) { osso[o * 4] = su ? testa : fianchi; peso[o * 4] = 1; }
        else for (let k = 0; k < 4; k++) { osso[o * 4 + k] = M.si[c * 4 + k]; peso[o * 4 + k] = M.sw[c * 4 + k] / 255; }
      });
    });
    return { pos, uv, osso, peso, dati: new Float32Array(nv * 6) };
  }
  /* Il disegno intero, appoggiato piatto sul piano della sua vista: serve per vederlo in trasparenza mentre lo si allinea. */
  function quadro(v, g) {
    const pr = v.fig.width / v.fig.height, lw = v.alto * pr / 2, hw = v.hc * pr / 2, m = v.specchio ? -1 : 1, pos = [], uv = [];
    for (const [sx, sy] of [[-1, 0], [1, 0], [-1, 1], [1, 0], [1, 1], [-1, 1]]) { const x = v.ox + sx * lw; pos.push(x * g.c, v.oy + sy * v.alto, -x * g.s); uv.push(0.5 + m * sx * hw, K1 - sy * v.hc, 0); }
    const osso = new Uint8Array(24), peso = new Float32Array(24);
    for (let i = 0; i < 6; i++) { osso[i * 4] = M.ind.root || 0; peso[i * 4] = 1; }
    return { pos: new Float32Array(pos), uv: new Float32Array(uv), osso, peso, dati: new Float32Array(36) };
  }
  /* «Il disegno segue lo scheletro»: il disegno di una vista resta intero, così com'è, e diventa una rete di punti.
     Il manichino (messo in posa e gonfiato fino al bordo del disegno) gli sta dietro e dice soltanto, per ogni punto della
     rete, quali ossa lo muovono e quanto è vicino a chi guarda: il punto del corpo che gli sta sotto, o il più vicino.
     - Dove due punti vicini della rete stanno sulla stessa parte del corpo (o su un'articolazione: spalla, anca, collo)
       la rete resta unita e si piega morbida.
     - Dove stanno su parti diverse (un braccio davanti al busto, una gamba davanti all'altra) la maglia va tutta con la parte
       che sta davanti: così il braccio si stacca dal busto invece di tirarselo dietro come gomma.
     - Sotto un braccio che copre il busto resta una copia del disegno ferma col busto: quando il braccio si sposta non c'è il buco.
     - Gli oggetti (spada, coda dei capelli) sono rigidi: attaccati alla testa sopra il collo, ai fianchi sotto. */
  const FX = 44, FY = 80;
  function figura(v, g, collo, fuori, ox0, oy0, P, giunti) {
    const nx = FX + 1, nc = FX * FY, pr = v.fig.width / v.fig.height, lw = v.alto * pr / 2, hw = v.hc * pr / 2, m = v.specchio ? -1 : 1;
    const fianchi = M.ind.root || 0, testa = M.ind.head === undefined ? fianchi : M.ind.head;
    const U = i => 0.5 + m * (i / FX * 2 - 1) * hw, W = j => K1 - j / FY * v.hc, X = i => v.ox + (i / FX * 2 - 1) * lw, Y = j => v.oy + j / FY * v.alto;
    const dentroG = (ix, iy) => ix >= 0 && iy >= 0 && ix < GW && iy < GH;
    const vicino = (x, y, r) => {                                         // il punto del corpo sotto (x, y) o il più vicino entro 9 cm: chi è, quanto dista, a che profondità sta
      const ix = Math.round((x - GX0) * GPM), iy = Math.round((y - GY0) * GPM);
      if (dentroG(ix, iy) && g.chi[iy * GW + ix] >= 0) { r[0] = g.chi[iy * GW + ix]; r[1] = 0; r[2] = g.zb[iy * GW + ix]; return; }
      let meglio = 50; r[0] = -1; r[1] = 99; r[2] = 0;
      for (let dy = -7; dy <= 7; dy++) for (let dx = -7; dx <= 7; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 >= meglio || !dentroG(ix + dx, iy + dy)) continue;
        const w = g.chi[(iy + dy) * GW + ix + dx];
        if (w >= 0) { meglio = d2; r[0] = w; }
      }
      if (r[0] >= 0) { r[1] = Math.sqrt(meglio); r[2] = g.D[r[0]]; }
    };
    const r = [0, 0, 0], vchi = new Int32Array(nx * (FY + 1)), vprof = new Float32Array(nx * (FY + 1));
    for (let j = 0; j <= FY; j++) for (let i = 0; i <= FX; i++) { vicino(X(i), Y(j), r); vchi[j * nx + i] = r[0]; vprof[j * nx + i] = r[2]; }
    const cchi = new Int32Array(nc).fill(-1), dist = new Float32Array(nc).fill(99), cprof = new Float32Array(nc), disegno = new Uint8Array(nc), pieno = new Uint8Array(nc), oggetto = new Uint8Array(nc), coda = [];
    for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) {
      const c = j * FX + i, a0 = Math.max(0, Math.floor(Math.min(U(i), U(i + 1)) * MASCH)), a1 = Math.min(MASCH - 1, Math.ceil(Math.max(U(i), U(i + 1)) * MASCH)), b0 = Math.max(0, Math.floor(W(j + 1) * MASCH)), b1 = Math.min(MASCH - 1, Math.ceil(W(j) * MASCH));
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { if (v.masch[b * MASCH + a] > 96) disegno[c] = 1; if (fuori[(oy0 + b) * MASCH * 4 + ox0 + a]) pieno[c] = 1; }
      if (!disegno[c]) continue;
      vicino(X(i + 0.5), Y(j + 0.5), r); cchi[c] = r[0]; dist[c] = r[1]; cprof[c] = r[2];
      if (pieno[c] && r[0] < 0) { oggetto[c] = 1; coda.push(c); }
    }
    const vicine = c => { const i = c % FX; return [i > 0 ? c - 1 : -1, i < FX - 1 ? c + 1 : -1, c - FX, c + FX].filter(q => q >= 0 && q < nc && pieno[q]); };
    for (let n = 0; n < coda.length; n++) for (const q of vicine(coda[n])) if (!oggetto[q] && dist[q] < dist[coda[n]]) { oggetto[q] = 1; coda.push(q); }   // dall'oggetto si scende lungo il disegno fino al corpo
    const giro = [], fatta = new Uint8Array(nc);
    for (let c = 0; c < nc; c++) if (oggetto[c] && cchi[c] >= 0) { fatta[c] = 1; giro.push(c); }
    for (let n = 0; n < giro.length; n++) for (const q of vicine(giro[n])) if (oggetto[q] && !fatta[q]) { fatta[q] = 1; cprof[q] = cprof[giro[n]]; giro.push(q); }   // l'oggetto sta alla profondità di dove tocca il corpo
    const sotto = [0, 1, 2, 3, 4, 5].map(() => new Int32Array(GW * GH).fill(-1));   // per ogni parte del corpo e ogni quadretto, il suo punto più avanti
    for (let i = 0; i < M.n; i++) { const ix = Math.round(g.X[i]), iy = Math.round(g.Y[i]), s = sotto[M.gruppo[i]]; if (dentroG(ix, iy) && (s[iy * GW + ix] < 0 || g.D[i] > g.D[s[iy * GW + ix]])) s[iy * GW + ix] = i; }
    const sottoA = (parte, x, y) => { const ix = Math.round((x - GX0) * GPM), iy = Math.round((y - GY0) * GPM); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dentroG(ix + dx, iy + dy) && sotto[parte][(iy + dy) * GW + ix + dx] >= 0) return sotto[parte][(iy + dy) * GW + ix + dx]; return -1; };
    const pos = [], uv = [], osso = [], peso = [];
    const punto = (i, j, prof, chi, rigido, zona) => {
      const x = X(i), y = Y(j);
      pos.push(x * g.c + prof * g.s, y, -x * g.s + prof * g.c); uv.push(U(i), W(j), zona);
      if (chi < 0) { osso.push(rigido, 0, 0, 0); peso.push(1, 0, 0, 0); } else for (let k = 0; k < 4; k++) { osso.push(M.si[chi * 4 + k]); peso.push(M.sw[chi * 4 + k] / 255); }
    };
    const unito = (a, b) => {
      const ga = M.gruppo[a], gb = M.gruppo[b];
      if (ga === gb) return true;
      if (ga !== 0 && gb !== 0) return false;
      const arto = ga === 0 ? b : a, q = giunti[M.gruppo[arto]];
      return Math.hypot(P[arto * 3] - q[0], P[arto * 3 + 1] - q[1], P[arto * 3 + 2] - q[2]) < 0.17;
    };
    const META = [[[0, 0], [1, 0], [0, 1]], [[1, 0], [1, 1], [0, 1]]];
    for (let j = 0; j < FY; j++) for (let i = 0; i < FX; i++) {
      const c = j * FX + i;
      if (!disegno[c]) continue;
      const su = Y(j + 0.5) > collo;
      for (const tr of META) {
        const b = tr.map(([di, dj]) => { const q = (j + dj) * nx + i + di; return vchi[q] >= 0 ? vchi[q] : cchi[c]; });
        if (oggetto[c] || b[0] < 0 || b[1] < 0 || b[2] < 0) { for (const [di, dj] of tr) punto(i + di, j + dj, cprof[c], -1, su ? testa : fianchi, su ? 1 : 0); continue; }
        if (unito(b[0], b[1]) && unito(b[1], b[2]) && unito(b[0], b[2])) tr.forEach(([di, dj], e) => { const q = (j + dj) * nx + i + di; punto(i + di, j + dj, vchi[q] >= 0 ? vprof[q] : cprof[c], b[e], 0, 0); });
        else { let capo = b[0]; for (const x of b) if (g.D[x] > g.D[capo]) capo = x; for (const [di, dj] of tr) punto(i + di, j + dj, g.D[capo], capo, 0, 0); }
      }
      // quello che il disegno non mostra perché sta dietro: sotto un braccio il busto (fermo col busto), e dietro una gamba o
      // un braccio il suo gemello, che nel disegno è coperto: ne prende una copia, un poco più scura, e la muove con le sue ossa
      const cc = cchi[c], gc = cc >= 0 ? M.gruppo[cc] : 0;
      if (oggetto[c] || gc < 2) continue;
      const copia = (t, scuro) => { if (t >= 0 && g.D[t] < g.D[cc] - 0.02) for (const tr of META) for (const [di, dj] of tr) punto(i + di, j + dj, g.D[t] - 0.01, t, 0, scuro); };
      if (gc < 4) copia(sottoA(0, X(i + 0.5), Y(j + 0.5)), 0);
      copia(sottoA(gc % 2 ? gc - 1 : gc + 1, X(i + 0.5), Y(j + 0.5)), 1);
    }
    return { pos: new Float32Array(pos), uv: new Float32Array(uv), osso: new Uint8Array(osso), peso: new Float32Array(peso), dati: new Float32Array(pos.length * 2) };
  }
  function normali(P) {
    const N = new Float32Array(P.length), t = M.tri;
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return N;
  }
  /* Il manichino visto da un angolo, su una griglia: per ogni quadretto la profondità del punto più vicino alla camera.
     Serve a sapere che cosa si vede da lì (e che cosa è coperto) e dov'è il corpo nel piano del disegno. */
  function griglia(P, ang) {
    const c = Math.cos(ang * RAD), s = Math.sin(ang * RAD), n = P.length / 3, X = new Float32Array(n), Y = new Float32Array(n), D = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = P[i * 3], z = P[i * 3 + 2]; X[i] = ((x * c - z * s) - GX0) * GPM; Y[i] = (P[i * 3 + 1] - GY0) * GPM; D[i] = x * s + z * c; }
    const zb = new Float32Array(GW * GH).fill(-1e9), chi = new Int32Array(GW * GH).fill(-1), t = M.tri;
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i], b = t[i + 1], e = t[i + 2], x0 = X[a], y0 = Y[a], x1 = X[b], y1 = Y[b], x2 = X[e], y2 = Y[e];
      const ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))), xb = Math.min(GW - 1, Math.ceil(Math.max(x0, x1, x2)));
      const ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))), yb = Math.min(GH - 1, Math.ceil(Math.max(y0, y1, y2)));
      const dm = Math.max(D[a], D[b], D[e]);
      if (Math.abs(ar) < 1e-9) continue;
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const w0 = ((x1 - x) * (y2 - y) - (x2 - x) * (y1 - y)) / ar, w1 = ((x2 - x) * (y0 - y) - (x0 - x) * (y2 - y)) / ar, w2 = 1 - w0 - w1;
        if (w0 < -0.35 || w1 < -0.35 || w2 < -0.35) continue;               // un poco largo: niente buchi tra triangoli piccoli
        const d = Math.min(dm, w0 * D[a] + w1 * D[b] + w2 * D[e]), q = y * GW + x;
        if (d > zb[q]) { zb[q] = d; chi[q] = a; }
      }
    }
    return { X, Y, D, zb, chi, c, s };
  }
  const coperto = (g, x, y) => { const ix = Math.round((x - GX0) * GPM), iy = Math.round((y - GY0) * GPM); return ix >= 0 && iy >= 0 && ix < GW && iy < GH && g.zb[iy * GW + ix] > -1e8; };
  /* Un punto del piano della vista k cade dentro il disegno? */
  function dentro(k, x, y) {
    const v = S.viste[k], m = v.masch;
    if (!m) return false;
    const q = v.hc / v.alto, u = 0.5 + (x - v.ox) * (v.specchio ? -q : q), w = (1 - BORDO / CELLA) - (y - v.oy) * q;
    if (u <= 0 || u >= 1 || w <= 0 || w >= 1) return false;
    return m[Math.floor(w * MASCH) * MASCH + Math.floor(u * MASCH)] > 96;
  }
  /* L'aderenza: di quanto ogni punto del manichino deve uscire (o rientrare) lungo la sua normale per arrivare al bordo dei disegni. */
  function gonfia(P, N) {
    const n = M.n, som = new Float32Array(n), pes = new Float32Array(n);
    let viste = 0;
    S.viste.forEach((v, k) => {
      if (!v.masch) return;
      viste++;
      const g = griglia(P, VISTE[k].ang), c = g.c, s = g.s;
      for (let i = 0; i < n; i++) {
        const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], orlo = 1 - Math.abs(nx * s + nz * c);
        if (orlo < 0.5) continue;                                        // conta solo dove il punto sta sul contorno, visto da qui
        let ux = nx * c - nz * s, uy = ny;
        const l = Math.hypot(ux, uy);
        if (l < 1e-4) continue;
        ux /= l; uy /= l;
        const x0 = g.X[i] / GPM + GX0, y0 = g.Y[i] / GPM + GY0;
        // vale solo se da qui il punto sta davvero sul contorno del manichino: appena fuori non c'è più corpo
        if (coperto(g, x0 + ux * 0.03, y0 + uy * 0.03) && coperto(g, x0 + ux * 0.045, y0 + uy * 0.045)) continue;
        let e = TMAX, t;
        if (!dentro(k, x0, y0)) { for (t = 0.004; t < 0.08; t += 0.004) if (dentro(k, x0 - ux * t, y0 - uy * t)) break; e = -t; }
        else {
          let uscito = -1;
          for (t = 0.004; t <= TMAX; t += 0.004) {
            const x = x0 + ux * t, y = y0 + uy * t;
            if (!dentro(k, x, y)) { e = t; break; }
            if (!coperto(g, x, y)) { if (uscito < 0) uscito = t; } else if (uscito >= 0 && t - uscito > 0.012) { e = (uscito + t) / 2; break; }   // un'altra parte del corpo: a metà strada
          }
        }
        const w = (orlo - 0.5) * 2;
        som[i] += w * w * e; pes[i] += w * w;
      }
    });
    const d = new Float32Array(n);
    if (!viste) return d;
    const sa = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (pes[i] > 1e-4) { d[i] = som[i] / pes[i]; sa[i] = 1; }
    const media = i => { let a = 0, c = 0; for (let j = M.vicI[i]; j < M.vicI[i + 1]; j++) { a += d[M.vic[j]]; c++; } return c ? a / c : d[i]; };
    const t2 = new Float32Array(n);
    for (let giro = 0; giro < 26; giro++) {                               // prima chi non ha una misura la prende dai vicini, poi si liscia tutto
      for (let i = 0; i < n; i++) t2[i] = sa[i] && giro < 20 ? d[i] * 0.72 + media(i) * 0.28 : media(i);
      d.set(t2);
    }
    for (let i = 0; i < n; i++) d[i] = clamp(d[i], -0.06, TMAX);
    return d;
  }
  /* Il colore di un disegno in un punto del suo piano (una media su una piccola zona, così non conta il singolo tratto). */
  function campione(k, x, y, o) {
    const v = S.viste[k], q = v.hc / v.alto, u = 0.5 + (x - v.ox) * (v.specchio ? -q : q), w = K1 - (y - v.oy) * q;
    if (u <= 0.01 || u >= 0.99 || w <= 0.01 || w >= 0.99) return false;
    const cx = Math.floor(u * MASCH), cy = Math.floor(w * MASCH), d = v.col;
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const p = ((cy + dy) * MASCH + cx + dx) * 4; if (d[p + 3] > 200) { r += d[p]; g += d[p + 1]; b += d[p + 2]; n++; } }
    if (n < 5) return false;
    o[0] = r / n / 255; o[1] = g / n / 255; o[2] = b / n / 255;
    return true;
  }
  /* La pelle unica: ogni punto del corpo prende il colore da UN solo disegno, sempre lo stesso da qualunque parte si guardi.
     1. A ogni punto si dà un voto per ogni disegno: quanto lo guarda di fronte, se lo vede davvero, se lì il disegno c'è.
        Fronte e spalle contano di più (così il viso sta tutto nel disegno di fronte), poi i profili, poi i tre quarti.
     2. I voti si lisciano sulla superficie: le cuciture tra un disegno e l'altro vengono linee pulite, senza macchie.
     3. Sulle cuciture i due disegni non hanno mai lo stesso identico colore: la differenza si divide a metà e si diffonde
        dentro le due zone, spegnendosi piano, così il salto di colore non si vede.
     Testa e mani restano fuori: un viso disegnato di fronte e uno disegnato di profilo sono due disegni degli stessi occhi,
     e cuciti sulla stessa superficie si vedrebbero tutti e due. Lì si mostra un disegno alla volta, quello del lato più vicino. */
  const PESO = [1.5, 1, 1.25, 1, 1.5, 1, 1.25, 1];
  function pelle(P, N, voti, W) {
    const n = M.n, tmp = new Float32Array(n * 8), lab = new Int8Array(n), corr = new Float32Array(n * 3);
    for (let giro = 0; giro < 6; giro++) {
      for (let i = 0; i < n; i++) {
        const a = M.vicI[i], b = M.vicI[i + 1];
        for (let k = 0; k < 8; k++) { let s = 0; for (let j = a; j < b; j++) s += voti[M.vic[j] * 8 + k]; tmp[i * 8 + k] = b > a ? voti[i * 8 + k] * 0.5 + s / (b - a) * 0.5 : voti[i * 8 + k]; }
      }
      voti.set(tmp);
    }
    for (let i = 0; i < n; i++) {
      let m = 0, bk = -1;
      for (let k = 0; k < 8; k++) if (voti[i * 8 + k] > m) { m = voti[i * 8 + k]; bk = k; }
      if (bk < 0) { m = -9; for (let k = 0; k < 8; k++) { if (!S.viste[k].masch) continue; const a = VISTE[k].ang * RAD, f = N[i * 3] * Math.sin(a) + N[i * 3 + 2] * Math.cos(a); if (f > m) { m = f; bk = k; } } }
      if (M.zona[i]) { lab[i] = -1; for (let k = 0; k < 8; k++) W[i * 8 + k] = S.viste[k].masch ? 1 : 0; continue; }
      lab[i] = bk;
      for (let k = 0; k < 8; k++) W[i * 8 + k] = k === bk ? 1 : 0;
    }
    // le cuciture: dove un punto ha vicini di un altro disegno, i due colori si incontrano a metà
    const cs = VISTE.map(v => Math.cos(v.ang * RAD)), sn = VISTE.map(v => Math.sin(v.ang * RAD)), fisso = new Uint8Array(n), ca = [0, 0, 0], cb = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const a = lab[i];
      if (a < 0) continue;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (!campione(a, x * cs[a] - z * sn[a], y, ca)) continue;
      let r = ca[0], g = ca[1], b = ca[2], c = 1, visti = 1 << a;
      for (let j = M.vicI[i]; j < M.vicI[i + 1]; j++) {
        const o = lab[M.vic[j]];
        if (o < 0 || (visti & (1 << o))) continue;
        visti |= 1 << o;
        if (campione(o, x * cs[o] - z * sn[o], y, cb)) { r += cb[0]; g += cb[1]; b += cb[2]; c++; }
      }
      if (c < 2) continue;
      fisso[i] = 1;
      corr[i * 3] = clamp(r / c - ca[0], -0.16, 0.16); corr[i * 3 + 1] = clamp(g / c - ca[1], -0.16, 0.16); corr[i * 3 + 2] = clamp(b / c - ca[2], -0.16, 0.16);
    }
    for (let giro = 0; giro < 70; giro++) for (let i = 0; i < n; i++) {     // la diffusione: ogni punto prende la media dei vicini della sua stessa zona, un poco attenuata
      if (fisso[i] || lab[i] < 0) continue;
      let r = 0, g = 0, b = 0, c = 0;
      for (let j = M.vicI[i]; j < M.vicI[i + 1]; j++) { const o = M.vic[j]; if (lab[o] !== lab[i]) continue; r += corr[o * 3]; g += corr[o * 3 + 1]; b += corr[o * 3 + 2]; c++; }
      if (c) { corr[i * 3] = r / c * 0.96; corr[i * 3 + 1] = g / c * 0.96; corr[i * 3 + 2] = b / c * 0.96; }
    }
    return corr;
  }
  /* Tutta la geometria: posa, aderenza, che cosa vede ogni vista, quanto pesa ogni vista su ogni punto, e per ogni disegno
     quello che resta fuori dal corpo. */
  function rifai() {
    daRifare = false; sporco = true;
    const ossa = ossaPosa(null), P0 = pelleSu(M.corpi[S.corpo], ossa), N0 = normali(P0);
    let P = P0;
    if (S.aderenza > 0.001) {
      const d = gonfia(P0, N0);
      P = new Float32Array(P0.length);
      for (let i = 0; i < M.n; i++) for (let j = 0; j < 3; j++) P[i * 3 + j] = P0[i * 3 + j] + N0[i * 3 + j] * d[i] * S.aderenza;
    }
    const N = normali(P), W = new Float32Array(M.n * 8), voti = new Float32Array(M.n * 8), fuori = new Uint8Array(MASCH * 4 * MASCH * 2);
    let viste = 0, collo = 9;
    for (let i = 0; i < M.n; i++) if (M.zonaG[i] === 1 && M.zonaF[i] > 0.5) collo = Math.min(collo, P[i * 3 + 1]);
    const H = M.meta.corpi[S.corpo].teste;                               // dove stanno, nella posa dei disegni, collo, spalle e anche
    const giunti = M.radici.map(b => (b < 0 ? [0, 0, 0] : [0, 1, 2].map(r => ossa.R[b * 9 + r * 3] * H[b][0] + ossa.R[b * 9 + r * 3 + 1] * H[b][1] + ossa.R[b * 9 + r * 3 + 2] * H[b][2] + ossa.T[b * 3 + r])));
    S.viste.forEach((v, k) => {
      v.foglio = v.figura = v.quadro = null;
      if (!v.masch) return;
      viste++;
      const g = griglia(P, VISTE[k].ang);
      for (let i = 0; i < M.n; i++) {
        const ix = Math.round(g.X[i]), iy = Math.round(g.Y[i]);
        const f = N[i * 3] * g.s + N[i * 3 + 2] * g.c, vede = ix >= 0 && iy >= 0 && ix < GW && iy < GH && g.D[i] >= g.zb[iy * GW + ix] - 0.03;
        // chi da qui è coperto conta pochissimo, ma non zero: sulle cose sottili (le dita) la griglia può sbagliare
        W[i * 8 + k] = (Math.pow(Math.max(0, f), 3) + 0.003 * Math.max(0, f + 0.4)) * (vede ? 1 : 0.02);
        voti[i * 8 + k] = PESO[k] * Math.max(0, f) * (vede ? 1 : 0.15) * (dentro(k, g.X[i] / GPM + GX0, g.Y[i] / GPM + GY0) ? 1 : 0.05);
      }
      // quello che del disegno resta fuori dal corpo (un quadretto di margine, così non resta una fessura)
      const q = v.hc / v.alto, qu = v.specchio ? -q : q, ox0 = (k % 4) * MASCH, oy0 = Math.floor(k / 4) * MASCH;
      const pieno = (ix, iy) => ix >= 0 && iy >= 0 && ix < GW && iy < GH && g.zb[iy * GW + ix] > -1e8;
      for (let b = 0; b < MASCH; b++) for (let a = 0; a < MASCH; a++) {
        if (v.masch[b * MASCH + a] < 8) continue;
        const x = v.ox + ((a + 0.5) / MASCH - 0.5) / qu, y = v.oy + (K1 - (b + 0.5) / MASCH) / q;
        const ix = Math.round((x - GX0) * GPM), iy = Math.round((y - GY0) * GPM);
        if (pieno(ix, iy) && pieno(ix - 1, iy) && pieno(ix + 1, iy) && pieno(ix, iy - 1) && pieno(ix, iy + 1)) continue;
        fuori[(oy0 + b) * MASCH * 4 + ox0 + a] = 255;
      }
      v.quadro = quadro(v, g);
      if (S.modo === 'disegno') v.figura = figura(v, g, collo, fuori, ox0, oy0, P, giunti); else v.foglio = rete(v, g, collo, fuori, ox0, oy0);
    });
    for (let i = 0; i < M.n; i++) {
      let t = 0;
      for (let k = 0; k < 8; k++) t += W[i * 8 + k];
      if (t <= 0) for (let k = 0; k < 8; k++) {                           // nessuna vista lo vede (sotto i piedi, in mezzo alle gambe): prende da chi gli sta più di fronte
        if (!S.viste[k].masch) continue;
        const a = VISTE[k].ang * RAD; W[i * 8 + k] = 0.05 + Math.pow(Math.max(0, N[i * 3] * Math.sin(a) + N[i * 3 + 2] * Math.cos(a)), 2); t += W[i * 8 + k];
      }
      if (t > 0) for (let k = 0; k < 8; k++) W[i * 8 + k] /= t;
    }
    const unica = S.modo === 'pelle' && viste > 0, c3 = unica ? pelle(P, N, voti, W) : null, corr = new Float32Array(M.n * 4);
    for (let i = 0; i < M.n; i++) { if (c3) corr.set(c3.subarray(i * 3, i * 3 + 3), i * 4); corr[i * 4 + 3] = unica ? M.zona[i] : 1; }   // l'ultimo numero: 1 dove il disegno cambia con il lato da cui si guarda
    const w0 = new Float32Array(M.n * 4), w1 = new Float32Array(M.n * 4);
    for (let i = 0; i < M.n; i++) for (let k = 0; k < 4; k++) { w0[i * 4 + k] = W[i * 8 + k]; w1[i * 4 + k] = W[i * 8 + 4 + k]; }
    for (const [b, a] of [[buf.pos, P], [buf.rest, P], [buf.nor, N], [buf.pos0, P0], [buf.nor0, N0], [buf.w0, w0], [buf.w1, w1], [buf.corr, corr]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW); }
    gl.bindTexture(gl.TEXTURE_2D, texFuori); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, MASCH * 4, MASCH * 2, 0, gl.ALPHA, gl.UNSIGNED_BYTE, fuori);
    // i perni attorno a cui testa e mani tornano verso il disegno, e l'altezza del collo
    const perni = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], zona = new Float32Array(M.n * 3);
    for (let i = 0; i < M.n; i++) if (M.zonaF[i] > 0.5) { const p = perni[M.zonaG[i] - 1]; p[0] += P[i * 3]; p[1] += P[i * 3 + 2]; p[2]++; }
    for (const p of perni) if (p[2]) { p[0] /= p[2]; p[1] /= p[2]; }
    for (let i = 0; i < M.n; i++) if (M.zonaG[i]) { const p = perni[M.zonaG[i] - 1]; zona[i * 3] = p[0]; zona[i * 3 + 1] = p[1]; zona[i * 3 + 2] = M.zonaF[i]; }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.zona); gl.bufferData(gl.ARRAY_BUFFER, zona, gl.DYNAMIC_DRAW);
    G = { P, P0, viste, collo, testa: perni[0], ossa, mosso: false, punti: new Float32Array(M.n * 3) };
  }

  /* ---------- le tavole e le figure ---------- */
  /* Toglie lo sfondo (bianco o trasparente, collegato ai bordi) e trova le figure: ogni macchia grande è una vista. */
  function leggiTavola(img) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, k = Math.min(1, 3200 / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0, w, h);
    const id = cx.getImageData(0, 0, w, h), px = id.data, sf = new Uint8Array(w * h), pila = [];
    const chiaro = i => { const o = i * 4, r = px[o], g = px[o + 1], b = px[o + 2]; return px[o + 3] < 24 || (Math.min(r, g, b) > 226 && Math.max(r, g, b) - Math.min(r, g, b) < 26); };
    const prova = i => { if (!sf[i] && chiaro(i)) { sf[i] = 1; pila.push(i); } };
    for (let x = 0; x < w; x++) { prova(x); prova((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { prova(y * w); prova(y * w + w - 1); }
    while (pila.length) { const i = pila.pop(), x = i % w; if (x > 0) prova(i - 1); if (x < w - 1) prova(i + 1); if (i >= w) prova(i - w); if (i < w * (h - 1)) prova(i + w); }
    let nb = 0, br = 0, bg = 0, bb = 0, tutti = 0;
    for (let i = 0; i < w * h; i++) if (sf[i]) { tutti++; if (px[i * 4 + 3] >= 24) { nb++; br += px[i * 4]; bg += px[i * 4 + 1]; bb += px[i * 4 + 2]; } }
    if (nb > tutti * 0.5) {                                             // sfondo dipinto (bianco): i buchi chiusi dello stesso bianco, tra un braccio e il fianco, sono sfondo anche loro
      br /= nb; bg /= nb; bb /= nb;
      const visto = new Uint8Array(w * h), minimo = Math.max(24, w * h * 2e-5);
      for (let i0 = 0; i0 < w * h; i0++) {
        if (sf[i0] || visto[i0] || !chiaro(i0)) continue;
        const pezzi = [i0]; let r = 0, g = 0, b = 0, puri = 0;
        visto[i0] = 1;
        for (let j = 0; j < pezzi.length; j++) {
          const i = pezzi[j], o = i * 4, x = i % w;
          r += px[o]; g += px[o + 1]; b += px[o + 2]; if (Math.min(px[o], px[o + 1], px[o + 2]) > 244) puri++;
          for (const v of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (v >= 0 && v < w * h && !sf[v] && !visto[v] && chiaro(v)) { visto[v] = 1; pezzi.push(v); }
        }
        const n = pezzi.length;
        if (n >= minimo && puri >= n * 0.85 && Math.abs(r / n - br) < 3.5 && Math.abs(g / n - bg) < 3.5 && Math.abs(b / n - bb) < 3.5) for (const i of pezzi) sf[i] = 1;
      }
    }
    for (let i = 0; i < w * h; i++) if (sf[i]) px[i * 4 + 3] = 0;
    // figure: macchie di pixel pieni, cercate su una griglia a un quarto
    const q = 4, gw = Math.ceil(w / q), gh = Math.ceil(h / q), pieno = new Uint8Array(gw * gh), eti = new Int32Array(gw * gh);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!sf[y * w + x]) pieno[(y >> 2) * gw + (x >> 2)] = 1;
    const macchie = [];
    for (let i0 = 0; i0 < gw * gh; i0++) {
      if (!pieno[i0] || eti[i0]) continue;
      const m = { id: macchie.length + 1, x0: gw, y0: gh, x1: 0, y1: 0, area: 0 }, coda = [i0];
      eti[i0] = m.id;
      while (coda.length) {
        const i = coda.pop(), x = i % gw, y = (i - x) / gw;
        m.area++; m.x0 = Math.min(m.x0, x); m.x1 = Math.max(m.x1, x); m.y0 = Math.min(m.y0, y); m.y1 = Math.max(m.y1, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, j = Y * gw + X; if (X >= 0 && Y >= 0 && X < gw && Y < gh && pieno[j] && !eti[j]) { eti[j] = m.id; coda.push(j); } }
      }
      macchie.push(m);
    }
    const hmax = Math.max(1, ...macchie.map(m => m.y1 - m.y0)), grandi = macchie.filter(m => m.y1 - m.y0 >= 0.45 * hmax && m.area > 60);
    grandi.sort((a, b) => (Math.abs(a.y0 + a.y1 - b.y0 - b.y1) > hmax ? a.y0 + a.y1 - b.y0 - b.y1 : a.x0 - b.x0));       // come si legge: per righe
    cx.putImageData(id, 0, 0);
    const figure = grandi.map(m => {
      const x = m.x0 * q, y = m.y0 * q, fw = Math.min(w - x, (m.x1 - m.x0 + 1) * q), fh = Math.min(h - y, (m.y1 - m.y0 + 1) * q), f = document.createElement('canvas');
      f.width = fw; f.height = fh;
      const fx = f.getContext('2d'), d = cx.getImageData(x, y, fw, fh), p = d.data;
      for (let Y = 0; Y < fh; Y++) for (let X = 0; X < fw; X++) if (eti[((y + Y) >> 2) * gw + ((x + X) >> 2)] !== m.id) p[(Y * fw + X) * 4 + 3] = 0;   // via quello che è di un'altra figura (o un'etichetta)
      fx.putImageData(d, 0, 0);
      return f;
    });
    return figure.length ? figure : [cv];
  }
  function aggiungiTavola(img, origine) { const t = { origine: origine || null, figure: leggiTavola(img) }; tavole.push(t); return t; }
  /* Mette una figura in una vista: la disegna nella sua cella e ne tiene la sagoma. */
  function assegna(k, tav, f, tieni) {
    const v = S.viste[k], fig = tavole[tav] && tavole[tav].figure[f];
    if (!fig) return false;
    const c = v.cella || (v.cella = document.createElement('canvas'));
    c.width = c.height = CELLA;
    const x = c.getContext('2d', { willReadFrequently: true }), s = Math.min((CELLA - 2 * BORDO) / fig.width, (CELLA - 2 * BORDO) / fig.height), w = fig.width * s, h = fig.height * s;
    x.clearRect(0, 0, CELLA, CELLA); x.imageSmoothingQuality = 'high';
    x.drawImage(fig, (CELLA - w) / 2, CELLA - BORDO - h, w, h);
    const m = document.createElement('canvas'); m.width = m.height = MASCH;
    const mx = m.getContext('2d', { willReadFrequently: true }); mx.drawImage(c, 0, 0, MASCH, MASCH);
    const d = mx.getImageData(0, 0, MASCH, MASCH).data, ms = new Uint8Array(MASCH * MASCH);
    for (let i = 0; i < ms.length; i++) ms[i] = d[i * 4 + 3];
    v.fig = fig; v.masch = ms; v.sd = distanze(ms); v.col = d; v.hc = h / CELLA; v.da = [tav, f];
    gl.bindTexture(gl.TEXTURE_2D, atl); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (k % 4) * CELLA, Math.floor(k / 4) * CELLA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    if (!tieni) allinea(k);
    cambia(); quando = 0;
    return true;
  }
  function togli(k) { const v = S.viste[k]; v.fig = v.masch = v.sd = v.col = v.da = null; cambia(); quando = 0; }
  /* Quanto bene il manichino (visto da una parte) sta dentro il disegno di quella vista: ogni quadretto del corpo vale di più
     quanto più è lontano dal bordo del disegno (fino a 6 cm), e costa il doppio se cade fuori. Sommando, vince chi tiene più
     corpo dentro il disegno: le braccia nelle maniche, non nascoste dentro il busto. */
  function voto(g, k, ox) {
    const v = S.viste[k], q = v.hc / v.alto, qu = v.specchio ? -q : q, m = (v.alto / v.hc) / MASCH;
    let tot = 0;
    for (let iy = 0; iy < GH; iy++) for (let ix = 0; ix < GW; ix++) {
      if (g.zb[iy * GW + ix] < -1e8) continue;
      const u = 0.5 + (ix / GPM + GX0 - ox) * qu, w = K1 - (iy / GPM + GY0 - v.oy) * q;
      if (u <= 0 || u >= 1 || w <= 0 || w >= 1) { tot -= 0.2; continue; }
      const d = v.sd[Math.floor(w * MASCH) * MASCH + Math.floor(u * MASCH)] * m;
      tot += d < 0 ? Math.max(-0.1, d) * 2 : Math.min(0.06, d);
    }
    return tot;
  }
  /* Appoggia il disegno sul manichino: piedi a terra, stessa altezza (più un poco per i capelli), e di lato dove il corpo
     ci sta dentro meglio. */
  function allinea(k) {
    const v = S.viste[k];
    if (!M || !v.masch) return;
    const P = inPosa(), g = griglia(P, VISTE[k].ang);
    let alto = 0;
    for (let i = 1; i < P.length; i += 3) alto = Math.max(alto, P[i]);
    v.alto = alto * 1.06; v.oy = -0.012;
    let meglio = -1e9, bx = 0;
    for (const [a, b, passo] of [[-0.4, 0.4, 0.0125], [-0.01, 0.01, 0.0025]]) {
      const c0 = bx;
      for (let x = c0 + a; x <= c0 + b + 1e-6; x += passo) { const s = voto(g, k, x); if (s > meglio) { meglio = s; bx = x; } }
    }
    v.ox = bx;
    cambia(); quando = 0;
  }
  /* Cerca l'apertura di braccia e gambe con cui il manichino sta meglio dentro i disegni di fronte e di spalle. */
  function posaDaSola() {
    let ks = [0, 4].filter(k => S.viste[k].masch);
    const lati = [2, 6].filter(k => S.viste[k].masch);
    if (!M || !(ks.length + lati.length)) return false;
    const prova = () => { const P = inPosa(); let t = 0; for (const k of ks) t += voto(griglia(P, VISTE[k].ang), k, S.viste[k].ox); return t; };
    const cerca = (campo, a, b, passo) => {
      let meglio = -1e9, bv = S[campo];
      for (let x = a; x <= b + 1e-6; x += passo) { S[campo] = x; const s = prova(); if (s > meglio + 1e-6) { meglio = s; bv = x; } }
      S[campo] = bv;
    };
    if (ks.length) { cerca('braccia', -42, 50, 4); cerca('gambe', -8, 26, 2); }
    if (ks.length) cerca('braccia', Math.max(-42, S.braccia - 3), Math.min(50, S.braccia + 3), 1); if (ks.length) cerca('gambe', Math.max(-8, S.gambe - 1), Math.min(26, S.gambe + 1), 1);
    if (lati.length) { ks = lati; cerca('dietro', -20, 40, 4); cerca('dietro', Math.max(-20, S.dietro - 3), Math.min(40, S.dietro + 3), 1); }
    cambia(); quando = 0;
    return true;
  }

  /* ---------- disegnare ---------- */
  function ottica() {
    const w = canvas.width, h = canvas.height, sy = cam.zoom / 1.08;
    return [sy * h / w, sy, 0.93, 0];
  }
  /* Il foglio piatto del disegno di una vista: quattro punti nello spazio, sul piano che passa per il centro del corpo. */
  /* Disegna il foglio di una vista. Con `rel` (le ossa in movimento) ogni punto della rete segue le sue ossa. */
  function foglio(f, k, alfa, soloFuori, torna, rel, pieno, verso) {
    if (!f || !f.pos.length) return;
    const nv = f.pos.length / 3, d = f.dati;
    for (let q = 0; q < nv; q++) {
      let x = f.pos[q * 3], y = f.pos[q * 3 + 1], z = f.pos[q * 3 + 2];
      if (rel) {
        let X = 0, Y = 0, Z = 0;
        for (let e = 0; e < 4; e++) {
          const w = f.peso[q * 4 + e];
          if (!w) continue;
          const b = f.osso[q * 4 + e], r = b * 9, R = rel.R, T = rel.T;
          X += w * (R[r] * x + R[r + 1] * y + R[r + 2] * z + T[b * 3]); Y += w * (R[r + 3] * x + R[r + 4] * y + R[r + 5] * z + T[b * 3 + 1]); Z += w * (R[r + 6] * x + R[r + 7] * y + R[r + 8] * z + T[b * 3 + 2]);
        }
        if (verso) Y -= ((X - x) * verso[0] + (Z - z) * verso[1]) * 0.26;   // chi viene verso chi guarda scende un poco, chi si allontana sale: così il passo si legge anche di fronte e di spalle
        x = X; y = Y; z = Z;
      }
      const o = q * 6;
      d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = f.uv[q * 3]; d[o + 4] = f.uv[q * 3 + 1]; d[o + 5] = f.uv[q * 3 + 2];
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf.quad); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    const lp = gl.getAttribLocation(P2, 'aP'), lt = gl.getAttribLocation(P2, 'aT');
    gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(lt); gl.vertexAttribPointer(lt, 3, gl.FLOAT, false, 24, 12);
    gl.uniform4f(U2('uCella'), (k % 4) * 0.25, Math.floor(k / 4) * 0.5, 0, 0); gl.uniform3f(U2('uAlfa'), alfa, soloFuori ? 1 : 0, pieno || 0);
    gl.uniform3f(U2('uTorna'), torna || 0, G.testa[0], G.testa[1]);
    if (nv) gl.drawArrays(gl.TRIANGLES, 0, nv);
  }
  let mossa = null;                                                       // il movimento da mostrare: { ph, w, passo }; null = fermo nella posa dei disegni
  const RIQUADRO = 2.4, SOTTO = 0.2;                                      // il ritratto per le scene: un quadrato di 2,4 m, con 20 cm sotto i piedi
  /* Il personaggio rivestito fotografato su fondo trasparente, girato di `giro` gradi e nel movimento `m`: è l'immagine
     che le scene mettono sul pavimento. */
  function ritratto(giro, m, lato) {
    if (!M) return null;
    if (daRifare || !G) rifai();
    if (!G.viste) return null;
    if (canvas.width !== lato || canvas.height !== lato) { canvas.width = lato; canvas.height = lato; }
    mossa = m || null;
    scena3d(((giro % 360) + 360) % 360, 0, [2 / RIQUADRO, 2 / RIQUADRO, RIQUADRO / 2 - SOTTO], -1, true);
    sporco = true;
    return canvas;
  }
  function disegna(dt, subito) {
    if (!M) return;
    const r = canvas.getBoundingClientRect(), dpr = Math.min(global.devicePixelRatio || 1, 2), w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; sporco = true; }
    if (cam.gira && cam.scelta < 0) { cam.giro = (cam.giro + (dt || 0) * 40) % 360; sporco = true; }
    if (cam.cammina && cam.scelta < 0) { cam.fase = (cam.fase || 0) + (dt || 0) * 0.85; mossa = { ph: cam.fase, w: 1, passo: 0.34 }; sporco = true; } else mossa = null;
    if (daRifare && (subito || !G || performance.now() - quando > 130)) rifai();   // mentre si trascina un cursore si aspetta che si fermi
    if (!sporco || !G) return;
    sporco = false;
    const k = cam.scelta;
    scena3d(k >= 0 ? VISTE[k].ang : cam.giro, k >= 0 ? 0 : cam.alza, ottica(), k, false);
  }
  function scena3d(giro, alza, o, k, trasparente) {
    const w = canvas.width, h = canvas.height;
    const fuso = (trasparente || cam.mostra === 'fuso') && k < 0 && G.viste > 0;
    const passo = fuso ? passoOssa(mossa) : null, rel = passo ? inMoto(passo) : null;
    if (rel || G.mosso) { gl.bindBuffer(gl.ARRAY_BUFFER, buf.pos); gl.bufferData(gl.ARRAY_BUFFER, rel ? pelleSu(G.P, rel, G.punti) : G.P, gl.DYNAMIC_DRAW); G.mosso = !!rel; }
    // quanto conta ogni vista da qui: di più quelle che guardano dalla stessa parte della camera
    const unica = S.modo === 'pelle', e = unica ? 0 : S.netto * 5, uv = new Float32Array(8);
    let mx = 0, tot = 0, fogli = [];
    S.viste.forEach((v, i) => {
      if (!v.masch) return;
      const d = Math.max(0, Math.cos((giro - VISTE[i].ang) * RAD));
      uv[i] = unica ? d : e > 0 ? Math.pow(d, e) + 1e-5 : 1; mx = Math.max(mx, uv[i]);
      const f = Math.pow(d, Math.max(e, 20)); fogli.push([i, f]); tot += f;
    });
    if (unica) for (let i = 0; i < 8; i++) uv[i] = uv[i] >= mx && mx > 0 ? 1 : uv[i] > 0 || S.viste[i].masch ? 1e-4 : 0;   // testa e mani: il disegno del lato più vicino, da solo (gli altri solo dove quello non arriva)
    else if (mx > 0) for (let i = 0; i < 8; i++) uv[i] /= mx;
    if (unica && fogli.length) { fogli.sort((a, b) => b[1] - a[1]); fogli = [[fogli[0][0], 1]]; tot = 1; }   // con la pelle unica, di quello che sporge si mostra solo il foglio del lato più vicino
    gl.viewport(0, 0, w, h); if (trasparente) gl.clearColor(0, 0, 0, 0); else gl.clearColor(0.105, 0.115, 0.165, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    if (fuso && S.modo === 'disegno' && fogli.length) {                   // il disegno intero del lato più vicino, mosso dallo scheletro
      fogli.sort((a, b) => b[1] - a[1]);
      const kv = fogli[0][0], ang = VISTE[kv].ang, ge = (ang + (((giro - ang + 540) % 360) - 180) * 0.25) * RAD;   // tra un lato e l'altro gira appena: poi passa al disegno successivo
      const bordi = liscio && !trasparente;
      gl.useProgram(P2); gl.disable(gl.CULL_FACE);
      gl.uniform4f(U2('uCam'), Math.cos(ge), Math.sin(ge), Math.cos(alza), Math.sin(alza)); gl.uniform4f(U2('uOtt'), o[0], o[1], o[2], 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atl); gl.uniform1i(U2('uAtl'), 0); gl.uniform1i(U2('uFuori'), 1);
      if (bordi) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      foglio(S.viste[kv].figura, kv, 1, false, 0, rel, bordi ? 2 : 1, [Math.sin(ge), Math.cos(ge)]);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      if (!trasparente) { gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, true, true, true); }
      return;
    }
    gl.useProgram(P1);
    for (const [nome, b, n] of [['aPos', k >= 0 ? buf.pos0 : buf.pos, 3], ['aRest', buf.rest, 3], ['aNor', k >= 0 ? buf.nor0 : buf.nor, 3], ['aCorr', buf.corr, 4], ['aZona', buf.zona, 3], ['aW0', buf.w0, 4], ['aW1', buf.w1, 4]]) { const l = A(nome); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf.tri);
    const camU = [Math.cos(giro * RAD), Math.sin(giro * RAD), Math.cos(alza), Math.sin(alza)];
    gl.uniform4fv(U('uCam'), camU);
    const torna = fuso && unica && fogli.length ? ((giro - VISTE[fogli[0][0]].ang + 540) % 360 - 180) * RAD * 0.8 : 0;   // di quanto testa e mani tornano verso il disegno del lato più vicino
    gl.uniform1f(U('uTorna'), torna);
    const ua = new Float32Array(32), ub = new Float32Array(32);
    S.viste.forEach((v, i) => {
      const c = Math.cos(VISTE[i].ang * RAD), s = Math.sin(VISTE[i].ang * RAD), q = v.hc / v.alto;
      ua.set([c, -s, v.specchio ? -q : q, v.masch ? q : 0], i * 4); ub.set([v.ox, v.oy, (i % 4) * 0.25, Math.floor(i / 4) * 0.5], i * 4);
    });
    gl.uniform4fv(U('uA[0]'), ua); gl.uniform4fv(U('uB[0]'), ub); gl.uniform1fv(U('uV[0]'), uv);
    const vicina = fogli.length ? fogli[0][0] : 0;
    gl.uniform4fv(U('uAn'), ua.subarray(vicina * 4, vicina * 4 + 4)); gl.uniform4fv(U('uBn'), ub.subarray(vicina * 4, vicina * 4 + 4));
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texFuori);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atl); gl.uniform1i(U('uAtl'), 0);
    const sfumati = fuso && liscio && !trasparente;                       // nel ritratto i bordi restano netti: li ammorbidisce la scena rimpicciolendolo
    gl.uniform4f(U('uOpz'), fuso ? 1 : 0, sfumati ? 1 : 0, unica ? S.sfuma : 0, unica && fogli.length ? 1 : 0);
    if (sfumati) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    if (!fuso && k < 0) {                                                // il contorno del manichino nudo: il corpo un poco più grande, scuro, visto da dietro (sui disegni no: hanno già il loro)
      gl.cullFace(gl.FRONT); gl.uniform4f(U('uOtt'), o[0], o[1], o[2], 0.0045 / cam.zoom); gl.uniform4f(U('uSolo'), 0.09, 0.06, 0.1, 1);
      gl.drawElements(gl.TRIANGLES, M.tri.length, gl.UNSIGNED_SHORT, 0);
    }
    gl.cullFace(gl.BACK); gl.uniform4f(U('uOtt'), o[0], o[1], o[2], 0); gl.uniform4f(U('uSolo'), 0, 0, 0, 0);
    gl.drawElements(gl.TRIANGLES, M.tri.length, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    const sopra = k >= 0 && S.viste[k].masch && cam.velo > 0.01;
    if (sopra || (fuso && S.sporgenze && tot > 0)) {
      gl.useProgram(P2); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniform4fv(U2('uCam'), camU); gl.uniform4f(U2('uOtt'), o[0], o[1], o[2], 0); gl.uniform1i(U2('uAtl'), 0); gl.uniform1i(U2('uFuori'), 1);
      if (sopra) { gl.disable(gl.DEPTH_TEST); foglio(S.viste[k].quadro, k, cam.velo, false, 0, null, 0); }   // il disegno della vista scelta, in trasparenza sopra il manichino
      else if (unica) foglio(S.viste[fogli[0][0]].foglio, fogli[0][0], 1, true, torna, rel, 0);                         // quello che sporge dal corpo: il foglio del lato più vicino, attaccato alle ossa
      else for (const [i, f] of fogli.sort((a, b) => a[1] - b[1])) if (f / tot > 0.02) foglio(S.viste[i].foglio, i, f / tot, true, 0, rel, 0);
      gl.depthMask(true);
    }
    if (!trasparente) { gl.colorMask(false, false, false, true); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.colorMask(true, true, true, true); }   // la schermata del laboratorio è tutta piena
  }

  /* ---------- le dita: girare il personaggio, oppure spostare e ingrandire il disegno della vista scelta ---------- */
  const dita = new Map();
  let presa = null, pinza = 0, mosso = false, suFine = null;
  const metri = () => 2 / (ottica()[1] * canvas.getBoundingClientRect().height);        // metri per punto dello schermo
  function scala(f) {
    const k = cam.scelta;
    if (k >= 0 && S.viste[k].masch) { S.viste[k].alto = clamp(S.viste[k].alto * f, 0.6, 3.5); mosso = true; }
    else cam.zoom = clamp(cam.zoom * f, 0.6, 5);
    quando = performance.now();
    sporco = true;
  }
  canvas.addEventListener('pointerdown', ev => {
    dita.set(ev.pointerId, [ev.clientX, ev.clientY]);
    try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* niente */ }
    if (dita.size === 2) { const [a, b] = [...dita.values()]; pinza = Math.hypot(a[0] - b[0], a[1] - b[1]); presa = null; return; }
    const k = cam.scelta, v = k >= 0 ? S.viste[k] : null;
    presa = v && v.masch ? { x: ev.clientX, y: ev.clientY, ox: v.ox, oy: v.oy } : { x: ev.clientX, y: ev.clientY, giro: cam.giro, alza: cam.alza };
  });
  canvas.addEventListener('pointermove', ev => {
    if (!dita.has(ev.pointerId)) return;
    dita.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (pinza && dita.size >= 2) { const [a, b] = [...dita.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); scala(d / Math.max(1, pinza)); pinza = d; return; }
    if (!presa) return;
    const dx = ev.clientX - presa.x, dy = ev.clientY - presa.y;
    if (presa.ox !== undefined) { const v = S.viste[cam.scelta], m = metri(); v.ox = presa.ox + dx * m; v.oy = presa.oy - dy * m; mosso = true; }
    else if (cam.scelta < 0) { cam.giro = ((presa.giro - dx * 0.5) % 360 + 360) % 360; cam.alza = clamp(presa.alza + dy * 0.004, -0.5, 0.7); cam.gira = false; }
    sporco = true;
  });
  const lascia = ev => {
    dita.delete(ev.pointerId);
    if (dita.size < 2) pinza = 0;
    if (!dita.size) { presa = null; if (mosso) { mosso = false; cambia(); quando = 0; if (suFine) suFine(); } }
  };
  canvas.addEventListener('pointerup', lascia); canvas.addEventListener('pointercancel', lascia);
  let ruota = 0;
  canvas.addEventListener('wheel', ev => { ev.preventDefault(); scala(Math.exp(-ev.deltaY * 0.0012)); clearTimeout(ruota); ruota = setTimeout(() => { if (mosso) { mosso = false; cambia(); quando = 0; if (suFine) suFine(); } }, 300); }, { passive: false });

  /* ---------- salvare e riprendere ---------- */
  const dati = () => ({ v: 2, corpo: S.corpo, braccia: S.braccia, dietro: S.dietro, gambe: S.gambe, aderenza: S.aderenza, netto: S.netto, contorno: S.contorno, sporgenze: S.sporgenze, modo: S.modo, sfuma: S.sfuma,
    tavole: tavole.map(t => t.origine), viste: S.viste.map(v => (v.da ? { t: v.da[0], f: v.da[1], specchio: v.specchio, alto: +v.alto.toFixed(4), ox: +v.ox.toFixed(4), oy: +v.oy.toFixed(4) } : null)) });
  /* d = quello salvato; apri(origine) → immagine della tavola (o null se non si trova). */
  async function riprendi(d, apri) {
    const num = (x, a, b, c) => (typeof x === 'number' && isFinite(x) ? clamp(x, b, c) : a);
    tavole = []; S.viste.forEach((v, k) => togli(k));
    S.corpo = M.corpi[d.corpo] ? d.corpo : 'uomo'; S.braccia = num(d.braccia, 0, -45, 60); S.dietro = num(d.dietro, 0, -30, 50); S.gambe = num(d.gambe, 0, -10, 30);
    S.aderenza = num(d.aderenza, 1, 0, 1.5); S.netto = num(d.netto, 6, 0, 12); S.contorno = d.contorno !== false; S.sporgenze = d.sporgenze !== false; S.modo = d.v >= 2 && (d.modo === 'pelle' || d.modo === 'sguardo') ? d.modo : 'disegno'; S.sfuma = num(d.sfuma, 1, 0, 1);
    for (const o of Array.isArray(d.tavole) ? d.tavole.slice(0, 12) : []) {
      let img = null;
      try { img = o ? await apri(o) : null; } catch (e) { img = null; }
      if (img) aggiungiTavola(img, o); else tavole.push({ origine: o, figure: [], manca: true });
    }
    const da = [];
    (Array.isArray(d.viste) ? d.viste : []).slice(0, 8).forEach((q, k) => {
      if (!q || !assegna(k, q.t, q.f, true)) return;
      const v = S.viste[k]; v.specchio = !!q.specchio;
      if (typeof q.alto !== 'number') { da.push(k); return; }                 // senza misure salvate: si appoggia da sola
      v.alto = num(q.alto, 1.8, 0.6, 3.5); v.ox = num(q.ox, 0, -1, 1); v.oy = num(q.oy, 0, -1, 1);
    });
    for (const k of da) allinea(k);
    if (d.posa === 'da sola' && posaDaSola()) for (const k of da) allinea(k);
    cambia(); quando = 0;
  }

  return { VISTE, S, cam, carica, disegna, aggiungiTavola, assegna, togli, allinea, posaDaSola, dati, riprendi,
    tavole: () => tavole, pronto: () => !!M, cambia, tocca: () => { sporco = true; }, allaFine: f => { suFine = f; },
    ritratto, RIQUADRO, SOTTO, vestito: () => !!(M && S.viste.some(v => v.masch)),
    svuota: () => { S.viste.forEach((v, k) => togli(k)); tavole = []; cam.scelta = -1; },
    foto: () => canvas.toDataURL('image/jpeg', 0.93) };
}
global.StudioLab = { crea, VISTE };
})(window);
