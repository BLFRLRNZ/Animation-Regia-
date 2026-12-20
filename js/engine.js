/* Motore anime 2D · tappa 1
   Livelli a profondità diverse, camera multipiano, suolo riflettente,
   pioggia illuminata dalle luci della scena, bagliore e correzione colore.
   Unità: metri nel mondo (X a destra, Y in alto, Z in profondità),
   1080 "unità vista" in altezza sullo schermo. */
(function (global) {
'use strict';

const VH = 1080;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function rng32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HP = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n';

const SH = {
  vsSprite: `
attribute vec2 aPos;
uniform vec4 uRect; uniform vec2 uView; uniform vec4 uUV; uniform vec3 uRot;
varying vec2 vUV; varying vec2 vLocal;
void main(){
  vec2 p = uRect.xy + aPos * uRect.zw;
  vec2 d = p - uRot.yz; float c = cos(uRot.x); float s = sin(uRot.x);
  p = uRot.yz + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
  vUV = vec2(mix(uUV.x, uUV.z, aPos.x), mix(uUV.y, uUV.w, aPos.y));
  vLocal = aPos;
}`,
  fsSprite: HP + `
uniform sampler2D uTex; uniform vec4 uTint; uniform vec4 uHaze; uniform vec3 uFlash; uniform vec3 uFx;
varying vec2 vUV; varying vec2 vLocal;
void main(){
  vec2 uv = vUV;
  uv.x += sin(vLocal.y * 34.0 + uFx.y) * uFx.x * vLocal.y;
  vec4 c = texture2D(uTex, uv);
  c.rgb = mix(c.rgb, uHaze.rgb * c.a, uHaze.a);
  c.rgb += uFlash * c.a;
  float fade = mix(1.0, (1.0 - vLocal.y) * (1.0 - vLocal.y), uFx.z);
  gl_FragColor = c * uTint * fade;
}`,
  vsView: `
attribute vec2 aPos;
uniform vec4 uRect; uniform vec2 uView;
varying vec2 vPos;
void main(){
  vec2 p = uRect.xy + aPos * uRect.zw;
  vPos = p;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`,
  vsFull: `
attribute vec2 aPos; varying vec2 vUV;
void main(){ vUV = aPos; gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0); }`,
  fsCopy: HP + `
varying vec2 vUV; uniform sampler2D uTex;
void main(){ gl_FragColor = vec4(texture2D(uTex, vUV).rgb, 1.0); }`,
  fsBright: HP + `
varying vec2 vUV; uniform sampler2D uTex; uniform vec2 uTexel; uniform vec2 uThresh;
void main(){
  vec3 c = texture2D(uTex, vUV + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(uTex, vUV + uTexel * vec2(1.0, -1.0)).rgb
         + texture2D(uTex, vUV + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(uTex, vUV + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(uThresh.x, uThresh.x + uThresh.y, l), 1.0);
}`,
  fsBlur: HP + `
varying vec2 vUV; uniform sampler2D uTex; uniform vec2 uDir;
void main(){
  vec3 c = texture2D(uTex, vUV).rgb * 0.227027;
  c += (texture2D(uTex, vUV + uDir * 1.3846).rgb + texture2D(uTex, vUV - uDir * 1.3846).rgb) * 0.316216;
  c += (texture2D(uTex, vUV + uDir * 3.2308).rgb + texture2D(uTex, vUV - uDir * 3.2308).rgb) * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}`,
  // Suolo in prospettiva: asfalto bagnato che riflette la scena sopra la linea di base
  fsGround: HP + `
varying vec2 vPos;
uniform vec2 uVw; uniform vec3 uCam; uniform float uFocal; uniform float uHorizon; uniform float uBaseY;
uniform vec4 uExt;
uniform sampler2D uScene; uniform sampler2D uGround; uniform sampler2D uNoise;
uniform float uTime; uniform float uWet; uniform float uRain; uniform float uRefl; uniform float uFlash;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
vec2 rings(vec2 p, float t, float sc, float seed){
  vec2 q = p * sc + seed;
  vec2 cell = floor(q); vec2 f = fract(q);
  float h = hash(cell);
  float tt = t * (0.6 + h * 0.5) + h * 9.0;
  float cyc = floor(tt); float ph = fract(tt);
  vec2 ctr = 0.32 + 0.36 * vec2(hash(cell + cyc * 1.31 + 3.1), hash(cell + cyc * 2.17 + 9.2));
  vec2 d = f - ctr; float r = length(d);
  float R = ph * 0.3;
  float on = step(hash(cell + cyc * 0.71 + 5.5), uRain);
  float w = smoothstep(0.04, 0.0, abs(r - R)) * (1.0 - ph) * (1.0 - ph) * on;
  return (d / (r + 0.001)) * sin((r - R) * 80.0) * w;
}
void main(){
  float dy = max(vPos.y - uHorizon, 0.5);
  float zr = uFocal * uCam.y / dy;
  vec2 P = vec2(uCam.x + (vPos.x - uVw.x * 0.5) * zr / uFocal, uCam.z + zr);
  vec2 guv = vec2((P.x - uExt.x) / (uExt.y - uExt.x), (uExt.z - P.y) / (uExt.z - uExt.w));
  vec3 alb = texture2D(uGround, guv).rgb;
  float n1 = texture2D(uNoise, P * vec2(0.05, 0.12)).r;
  float n2 = texture2D(uNoise, P * vec2(0.16, 0.33) + 0.37).g;
  float pud = smoothstep(0.50, 0.60, n1 * 0.7 + n2 * 0.3 + (uWet - 0.6) * 0.3);
  float wet = clamp(uWet * 0.6 + pud * 0.55, 0.0, 1.0);
  vec2 mn = texture2D(uNoise, P * vec2(0.31, 0.7) + vec2(uTime * 0.006, uTime * 0.01)).ba - 0.5;
  vec2 rg = rings(P, uTime, 2.1, 0.0) + rings(P, uTime * 1.17, 3.4, 11.7) * 0.7;
  vec2 nrm = mn * mix(0.8, 0.2, pud) + rg * (0.5 + 0.5 * pud);
  float d = vPos.y - uBaseY;
  float rough = mix(0.5, 0.10, pud);
  vec3 refl = vec3(0.0); float ws = 0.0;
  for (int i = 0; i < 7; i++) {
    float o = float(i) / 6.0 - 0.5;
    float w = 1.0 - abs(o) * 1.3;
    vec2 s = vec2(vPos.x + nrm.x * (7.0 + d * 0.11) + o * rough * 9.0,
                  uBaseY - d * 1.45 * (1.0 + o * rough * 1.7) - nrm.y * (5.0 + d * 0.09) - 1.0);
    s.y = min(s.y, uBaseY - 1.0);
    refl += texture2D(uScene, vec2(s.x / uVw.x, 1.0 - s.y / uVw.y)).rgb * w;
    ws += w;
  }
  refl /= ws;
  float cosT = uCam.y / sqrt(zr * zr + uCam.y * uCam.y);
  float F = mix(0.2, 0.95, pow(1.0 - cosT, 2.0)) * mix(0.3, 1.0, wet) * uRefl;
  float grain = texture2D(uNoise, P * vec2(5.3, 11.0)).b;
  vec3 col = alb * mix(1.0, 0.62, wet) * (0.82 + grain * 0.36);
  col *= 1.0 + uFlash * 0.5;
  float sp = pow(texture2D(uNoise, P * vec2(11.0, 23.0) + 0.5).a, 9.0) * 1.6;
  col = col * (1.0 - F * 0.55) + refl * F * (1.0 + sp * wet);
  col += refl * dot(abs(rg), vec2(0.8)) * uRefl;
  col *= 0.72 + 0.28 * smoothstep(0.0, 18.0, d);
  gl_FragColor = vec4(col, 1.0);
}`,
  // Foschia a una data profondità, schiarita dalle luci della scena
  fsFog: HP + `
varying vec2 vPos;
uniform vec2 uVw; uniform vec3 uCam; uniform float uFocal; uniform float uHorizon; uniform float uZ;
uniform sampler2D uNoise; uniform sampler2D uL2; uniform sampler2D uL3;
uniform float uTime; uniform float uDensity; uniform vec3 uColor; uniform float uLit;
uniform vec4 uShape;
void main(){
  float zr = uZ - uCam.z;
  vec2 Wd = vec2(uCam.x + (vPos.x - uVw.x * 0.5) * zr / uFocal, uCam.y - (vPos.y - uHorizon) * zr / uFocal);
  vec2 q = Wd * uShape.z;
  float n = texture2D(uNoise, q * vec2(1.0, 2.2) + vec2(uTime * uShape.w, 0.0)).r * 0.6
          + texture2D(uNoise, q * vec2(2.3, 4.1) - vec2(uTime * uShape.w * 1.7, uTime * uShape.w * 0.4)).g * 0.4;
  float h = exp(-max(Wd.y, 0.0) * uShape.y);
  float a = clamp(uDensity * (uShape.x + h) * smoothstep(0.3, 0.75, n), 0.0, 0.9);
  vec2 uv = vec2(vPos.x / uVw.x, 1.0 - vPos.y / uVw.y);
  vec3 L = texture2D(uL2, uv).rgb * 0.5 + texture2D(uL3, uv).rgb;
  vec3 col = uColor + L * uLit;
  gl_FragColor = vec4(col * a, a);
}`,
  vsMesh: `
attribute vec2 aPos; attribute vec3 aData;
uniform vec4 uProj; uniform vec2 uView; uniform vec2 uWob;
varying vec3 vData; varying float vH; varying vec2 vW;
void main(){
  vW = aPos;
  float y = aPos.y;
  float x = aPos.x;
  if (uProj.w < 0.0) { y = -aPos.y * 0.92; x += sin(aPos.y * 9.0 + uWob.y) * uWob.x * min(aPos.y, 1.0); }
  vec2 p = vec2(uProj.x + x * uProj.z, uProj.y - y * uProj.z);
  vH = max(aPos.y, 0.0);
  vData = aData;
  gl_Position = vec4(p.x / uView.x * 2.0 - 1.0, 1.0 - p.y / uView.y * 2.0, 0.0, 1.0);
}`,
  // aData = (u, v, luce): luce >= 0 scurisce o schiarisce il colore, luce < 0 rende trasparente
  fsMesh: HP + `
varying vec3 vData; varying float vH; varying vec2 vW;
uniform sampler2D uTex; uniform vec4 uTint; uniform float uFade; uniform vec4 uEdge; uniform vec4 uShade;
void main(){
  vec4 c = texture2D(uTex, vData.xy);
  if (vData.z < 0.0) c *= -vData.z; else c.rgb *= vData.z;
  // sagoma: un colore pieno con la forma del disegno (le ombre portate sul pavimento)
  if (uShade.w > 1.5) c.rgb = uShade.rgb * c.a;
  // luce a cel: da un lato del bordo il colore pieno, dall'altro la tinta d'ombra (bordo netto, largo un punto)
  else if (uShade.w > 0.5) c.rgb *= mix(uShade.rgb, vec3(1.0), clamp((dot(vW, uEdge.xy) - uEdge.z) / uEdge.w + 0.5, 0.0, 1.0));
  float f = mix(1.0, clamp(1.0 - vH / 1.7, 0.0, 1.0), uFade);
  gl_FragColor = c * uTint * f;
}`,
  vsRain: `
attribute vec2 aPos; attribute vec3 aData;
uniform vec2 uView; varying vec3 vData;
void main(){
  vData = aData;
  gl_Position = vec4(aPos.x / uView.x * 2.0 - 1.0, 1.0 - aPos.y / uView.y * 2.0, 0.0, 1.0);
}`,
  fsRain: HP + `
varying vec3 vData;
uniform sampler2D uL2; uniform sampler2D uL3; uniform vec2 uInvPx; uniform vec3 uAmb; uniform float uLit;
void main(){
  float e = 1.0 - abs(vData.x);
  float t = smoothstep(0.0, 0.35, vData.y) * (1.0 - smoothstep(0.85, 1.0, vData.y));
  vec2 uv = gl_FragCoord.xy * uInvPx;
  vec3 L = texture2D(uL2, uv).rgb * 0.6 + texture2D(uL3, uv).rgb * 0.9;
  vec3 c = (uAmb + L * uLit) * (vData.z * e * t);
  gl_FragColor = vec4(c, 0.0);
}`,
  fsFinal: HP + `
varying vec2 vUV;
uniform sampler2D uScene; uniform sampler2D uB1; uniform sampler2D uB2; uniform sampler2D uB3; uniform sampler2D uPal;
uniform vec3 uBloom; uniform vec4 uGrade; uniform vec3 uShadow; uniform vec3 uHigh;
uniform vec2 uRes; uniform vec3 uFx; uniform vec3 uLook; uniform vec3 uRoll;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 rgb2hsv(vec3 c){
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1.0e-6)), d / (q.x + 1.0e-6), q.x);
}
vec3 hsv2rgb(vec3 c){
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
void main(){
  vec2 q = vUV - 0.5;
  vec2 r = q * uRes;
  vec2 uv = vec2(r.x * uRoll.x - r.y * uRoll.y, r.x * uRoll.y + r.y * uRoll.x) * uRoll.z / uRes + 0.5;
  vec2 ab = q * uLook.y;
  vec3 c = vec3(texture2D(uScene, uv + ab).r, texture2D(uScene, uv).g, texture2D(uScene, uv - ab).b);
  vec3 b = texture2D(uB1, uv).rgb * uBloom.x + texture2D(uB2, uv).rgb * uBloom.y + texture2D(uB3, uv).rgb * uBloom.z;
  c = 1.0 - (1.0 - min(c, vec3(1.0))) * (1.0 - min(b, vec3(1.0)));
  c *= uGrade.x;
  // tavolozza: ogni tinta viene spostata, schiarita o spenta secondo la curva scelta
  vec3 h = rgb2hsv(c);
  vec3 k = texture2D(uPal, vec2(h.x, 0.5)).rgb;
  float wg = smoothstep(0.03, 0.22, h.y) * uLook.x;
  h.x = fract(h.x + (k.r - 0.50196) * wg + 1.0);
  h.y = clamp(h.y * mix(1.0, k.g * 1.9922, wg), 0.0, 1.0);
  h.z *= mix(1.0, k.b * 1.9922, wg);
  c = hsv2rgb(h);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uGrade.z);
  c += uShadow * (1.0 - smoothstep(0.0, 0.5, l));
  c *= mix(vec3(1.0), uHigh, smoothstep(0.2, 1.0, l));
  c = (c - 0.5) * uGrade.y + 0.5;
  c = max(c - uGrade.w, 0.0) / (1.0 - uGrade.w);
  vec3 x = max(c - 0.7, 0.0);
  c = min(c, vec3(0.7)) + x / (1.0 + x * 1.6);
  // fotogramma d'impatto: negativo a tre toni, come un disegno a inchiostro
  if (uLook.z > 0.5) {
    float n = 1.0 - dot(c, vec3(0.299, 0.587, 0.114));
    vec3 ink = mix(vec3(0.02, 0.03, 0.05), vec3(0.2, 0.75, 0.95), smoothstep(0.3, 0.36, n));
    c = mix(ink, vec3(0.96, 0.98, 1.0), smoothstep(0.56, 0.62, n));
  }
  q.x *= min(uRes.x / uRes.y, 1.6);
  c *= mix(1.0 - uFx.x, 1.0, smoothstep(0.95, 0.3, length(q)));
  c += (hash(gl_FragCoord.xy + fract(uFx.z) * 61.0) - 0.5) * uFx.y;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`
};

class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL non disponibile');
    this.gl = gl;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.rnd = rng32(7);
    this.pg = {
      sprite: this._prog(SH.vsSprite, SH.fsSprite, ['aPos']),
      ground: this._prog(SH.vsView, SH.fsGround, ['aPos']),
      fog: this._prog(SH.vsView, SH.fsFog, ['aPos']),
      rain: this._prog(SH.vsRain, SH.fsRain, ['aPos', 'aData']),
      mesh: this._prog(SH.vsMesh, SH.fsMesh, ['aPos', 'aData']),
      copy: this._prog(SH.vsFull, SH.fsCopy, ['aPos']),
      bright: this._prog(SH.vsFull, SH.fsBright, ['aPos']),
      blur: this._prog(SH.vsFull, SH.fsBlur, ['aPos']),
      final: this._prog(SH.vsFull, SH.fsFinal, ['aPos'])
    };
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);

    // pioggia: 5 valori per goccia (X, Y, Z, velocità, libero), 4 vertici da 5 float per striscia
    this.RAIN_MAX = 1500; this.QUAD_MAX = 2200;
    this.drops = new Float32Array(this.RAIN_MAX * 5);
    this.splashes = [];
    this.rv = new Float32Array(this.QUAD_MAX * 20);
    this.rbuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rbuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.rv.byteLength, gl.DYNAMIC_DRAW);
    const idx = new Uint16Array(this.QUAD_MAX * 6);
    for (let k = 0; k < this.QUAD_MAX; k++) idx.set([4 * k, 4 * k + 1, 4 * k + 2, 4 * k + 2, 4 * k + 1, 4 * k + 3], k * 6);
    this.ribuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ribuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    this.mbuf = gl.createBuffer();
    this.shake = { amp: 0, dur: 1, t: 0 }; this._sk = [0, 0];
    this.noise = this._noise();
    this.view = { W: 1920 };
    this.cam = { x: 0, y: 1.5, z: 0, zoom: 1, sx: 0, sy: 0 };          // sx, sy: camera 2D, spostamento sullo schermo uguale per tutti i livelli
    this.env = { rain: 0.7, wind: -1.5, fog: 0.5, bloom: 0.9, wet: 0.75, flash: 0, impact: 0 };
    this.grade = { exposure: 1.05, contrast: 1.06, sat: 1.12, shadow: [0.0, 0.012, 0.045], high: [1.03, 0.98, 1.0], vignette: 0.42, grain: 0.035, crush: 0, aberration: 0, pal: 1 };
    this.palTex = gl.createTexture();
    this.setPalette(null);
    this.groups = {};
    this.time = 0; this.quality = 1; this.running = false; this.fitZoom = 1; this.rainCount = 0;
    this.timeScale = 1;          // 1 = tempo normale, 0,5 = rallentatore: vale per tutto quello che si muove nella scena
    this.scene = null; this.backdrop = null; this.onUpdate = null;
    this._tick = this._tick.bind(this);
    this.resize();
  }

  _prog(vs, fs, attribs) {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link: ' + gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }

  /* Carica un'immagine o un canvas come texture (alfa premoltiplicato). Con mips, se i lati sono potenze di due, prepara anche
     le copie rimpicciolite: un disegno ricco di dettagli resta pulito quando è piccolo sullo schermo, senza sfarfallare. */
  texture(src, mips) {
    const gl = this.gl;
    let s = src, w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
    if (w > this.maxTex || h > this.maxTex) {
      const k = Math.min(this.maxTex / w, this.maxTex / h), c = document.createElement('canvas');
      c.width = Math.floor(w * k); c.height = Math.floor(h * k);
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      s = c;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s);
    const pot = v => v > 0 && (v & (v - 1)) === 0, fine = !!mips && pot(s === src ? w : s.width) && pot(s === src ? h : s.height);
    if (fine) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fine ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { t, w, h };
  }

  /* Rumore ripetibile 256×256: R e G a macchie larghe, B e A a grana fine. */
  _noise() {
    const gl = this.gl, N = 256, rnd = rng32(99), data = new Uint8Array(N * N * 4);
    const layer = period => {
      const lat = new Float32Array(period * period);
      for (let i = 0; i < lat.length; i++) lat[i] = rnd();
      return (x, y) => {
        const fx = x / N * period, fy = y / N * period, x0 = Math.floor(fx), y0 = Math.floor(fy);
        let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
        const a = lat[y0 * period + x0], b = lat[y0 * period + x1], c = lat[y1 * period + x0], d = lat[y1 * period + x1];
        return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
      };
    };
    const fbm = (periods, weights) => {
      const ls = periods.map(layer), tot = weights.reduce((s, v) => s + v, 0);
      return (x, y) => { let s = 0; for (let i = 0; i < ls.length; i++) s += ls[i](x, y) * weights[i]; return s / tot; };
    };
    const ch = [fbm([4, 8, 16, 32], [1, 0.5, 0.25, 0.12]), fbm([4, 8, 16, 32], [1, 0.5, 0.25, 0.12]), fbm([16, 32, 64], [1, 0.6, 0.35]), fbm([16, 32, 64], [1, 0.6, 0.35])];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let k = 0; k < 4; k++) {
      data[(y * N + x) * 4 + k] = clamp(((ch[k](x, y) - 0.5) * 1.9 + 0.5) * 255, 0, 255);
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  }

  /* Tavolozza: punti [tinta di partenza, tinta di arrivo, saturazione, luminosità] in gradi 0-360.
     Tra un punto e l'altro i valori sfumano; senza punti i colori restano quelli dei disegni. */
  setPalette(points) {
    const gl = this.gl, N = 256, data = new Uint8Array(N * 4);
    const pts = (points && points.length ? points : [[0, 0, 1, 1]])
      .map(p => ({ h: p[0], d: ((p[1] - p[0] + 540) % 360) - 180, s: p[2], v: p[3] })).sort((a, b) => a.h - b.h);
    const last = pts[pts.length - 1], first = pts[0];
    const ext = [{ h: last.h - 360, d: last.d, s: last.s, v: last.v }].concat(pts, [{ h: first.h + 360, d: first.d, s: first.s, v: first.v }]);
    for (let i = 0; i < N; i++) {
      const h = (i + 0.5) / N * 360;
      let k = 0;
      while (k < ext.length - 2 && ext[k + 1].h <= h) k++;
      const a = ext[k], b = ext[k + 1], t = (h - a.h) / Math.max(1e-6, b.h - a.h);
      data[i * 4] = clamp(Math.round(128 + (a.d + (b.d - a.d) * t) / 360 * 255), 0, 255);
      data[i * 4 + 1] = clamp(Math.round((a.s + (b.s - a.s) * t) * 128), 0, 255);
      data[i * 4 + 2] = clamp(Math.round((a.v + (b.v - a.v) * t) * 128), 0, 255);
      data[i * 4 + 3] = 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  /* Aspetto completo: tavolozza più contrasto, tinte di ombre e luci, grana. */
  setLook(look) {
    const g = this.grade;
    for (const k in look) if (k !== 'palette') g[k] = look[k];
    this.setPalette(look.palette);
  }

  _target(w, h) {
    const gl = this.gl, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h };
  }

  resize() {
    const c = this.canvas, gl = this.gl;
    const cw = c.clientWidth || 2, ch = c.clientHeight || 2;
    const dpr = Math.min(global.devicePixelRatio || 1, 2) * this.quality;
    let w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    const k = Math.sqrt(1.7e6 / (w * h));
    if (k < 1) { w = Math.round(w * k); h = Math.round(h * k); }
    w = Math.max(16, w); h = Math.max(16, h);
    if (w === this.pw && h === this.ph) return;
    this.pw = c.width = w; this.ph = c.height = h;
    this.view.W = VH * w / h;
    if (this.T) for (const k2 in this.T) { gl.deleteFramebuffer(this.T[k2].fbo); gl.deleteTexture(this.T[k2].tex); }
    const q = d => [Math.max(4, Math.ceil(w / d)), Math.max(4, Math.ceil(h / d))];
    this.T = {
      world: this._target(w, h), comp: this._target(w, h),
      a1: this._target(...q(4)), b1: this._target(...q(4)),
      a2: this._target(...q(8)), b2: this._target(...q(8)),
      a3: this._target(...q(16)), b3: this._target(...q(16))
    };
  }

  setScene(scene) {
    this.scene = scene;
    const zf = scene.setup.zFacade - 0.5;
    const far = (a, b) => b.z - a.z;
    this.worldNodes = scene.nodes.filter(n => n.z >= zf).sort(far);
    this.nearNodes = scene.nodes.filter(n => n.z < zf).sort(far);
    for (const n of scene.nodes) if (!(n.group in this.groups)) this.groups[n.group] = true;
    for (const g of ['ground', 'rain']) if (!(g in this.groups)) this.groups[g] = true;
    this.cam.y = scene.setup.eye;
    this._fit();
  }

  /* Fondale personale: un'immagine sola al posto dei livelli della scena. */
  setBackdrop(tex) {
    this.backdrop = tex ? { tex, w: 1, node: { z: this.scene.setup.zFacade, sprites: [] } } : null;
    this._fit();
  }

  _focal() { return this.scene.setup.focal * this.cam.zoom * this.fitZoom; }

  /* Quanto può spostarsi la camera di lato senza uscire dal fondale (metri). */
  camLimit() {
    const S = this.scene.setup, hw = (this.view.W * 0.5) * (S.zFacade - this.cam.z) / this._focal();
    const half = this.backdrop ? this.backdrop.w * 0.5 : (S.xMax - S.xMin) * 0.5;
    return Math.max(0, half - hw - 0.15);
  }

  _fit() {
    const S = this.scene.setup, hw0 = (this.view.W * 0.5) * S.zFacade / S.focal;
    const half = (S.xMax - S.xMin) * 0.5 - 0.3;
    this.fitZoom = Math.max(1, hw0 / half);
    if (this.backdrop) {
      // copre tutta la vista alla profondità della facciata, con un po' di margine per la carrellata
      const b = this.backdrop, asp = b.tex.w / b.tex.h, f = S.focal * this.fitZoom;
      const visH = VH * S.zFacade / f, visW = this.view.W * S.zFacade / f;
      let h = visH * 1.04, w = h * asp;
      if (w < visW * 1.08) { w = visW * 1.08; h = w / asp; }
      const yMid = S.eye + (S.horizon - VH * 0.5) * S.zFacade / f;
      b.w = w;
      b.node.sprites[0] = { tex: b.tex, x: -w / 2, y: yMid + h / 2, w, h };
    }
  }

  /* Scossa della camera, per gli impatti: ampiezza in metri, durata in secondi. */
  kick(amp, dur) { this.shake = { amp, dur, t: dur }; }

  step(real) {
    const dt = real * this.timeScale;      // il tempo della scena; chi ascolta riceve anche quello vero, per dissolvenze e durate
    this.time += dt;
    this._fit();
    this.cam.x -= this._sk[0]; this.cam.y -= this._sk[1];
    if (this.onUpdate) this.onUpdate(dt, this.time, real);
    for (const n of this.scene.nodes) if (n.update) n.update(dt, this);
    const lim = this.camLimit(), S = this.scene.setup, mid = this.backdrop ? 0 : (S.xMin + S.xMax) * 0.5;
    this.cam.x = clamp(this.cam.x, mid - lim, mid + lim);
    this.cam.z = clamp(this.cam.z, 0, S.zFacade - 3.5);
    this.env.flash *= Math.exp(-dt * 6);
    if (this.env.impact > 0) this.env.impact -= dt;
    const sh = this.shake;
    if (sh.t > 0) { sh.t -= dt; const a = sh.amp * Math.max(0, sh.t / sh.dur); this._sk = [(this.rnd() * 2 - 1) * a, (this.rnd() * 2 - 1) * a * 0.7]; }
    else this._sk = [0, 0];
    this.cam.x += this._sk[0]; this.cam.y += this._sk[1];
    this._rainStep(dt);
    for (const n of this.scene.nodes) if (n.type === 'puffs') this._puffStep(n, dt);
  }

  _spawn(i, anywhere) {
    const d = this.drops, o = i * 5, r = this.rnd, cam = this.cam, f = this._focal(), S = this.scene.setup;
    const Z = cam.z + 0.9 + (S.zFacade - cam.z - 1.0) * Math.pow(r(), 0.6), zr = Z - cam.z;
    const hw = (this.view.W * 0.5 + 90) * zr / f, top = cam.y + (S.horizon + (cam.sy || 0) + 60) * zr / f;
    d[o] = cam.x - (cam.sx || 0) * zr / f + (r() * 2 - 1) * hw;
    d[o + 1] = anywhere ? r() * top : top + r() * 2.5;
    d[o + 2] = Z;
    d[o + 3] = 7.5 + r() * 3.5;
  }

  _rainStep(dt) {
    const d = this.drops, cam = this.cam, f = this._focal(), env = this.env, S = this.scene.setup;
    const n = this.rainCount = Math.floor(this.RAIN_MAX * clamp(env.rain, 0, 1));
    const ground = !this.backdrop && this.groups.ground;
    for (let i = 0; i < n; i++) {
      const o = i * 5;
      if (!(d[o + 2] > 0)) { this._spawn(i, true); continue; }
      let X = d[o] + env.wind * dt, Y = d[o + 1] - d[o + 3] * dt;
      const Z = d[o + 2], zr = Z - cam.z;
      if (zr < 0.6 || Z > S.zFacade) { this._spawn(i, true); continue; }
      const hw = (this.view.W * 0.5 + 90) * zr / f, rel = X - cam.x + (cam.sx || 0) * zr / f;
      if (rel < -hw) X += 2 * hw; else if (rel > hw) X -= 2 * hw;
      if (Y < 0) {
        if (ground && zr > S.zNear && this.splashes.length < 180 && this.rnd() < 0.7) this.splashes.push({ X, Z, t: 0 });
        this._spawn(i, false);
        continue;
      }
      d[o] = X; d[o + 1] = Y;
    }
    for (let i = this.splashes.length - 1; i >= 0; i--) { const s = this.splashes[i]; s.t += dt; if (s.t > 0.2) this.splashes.splice(i, 1); }
  }

  /* Costruisce le strisce di pioggia: prima le lontane, poi quelle davanti al primo piano. */
  _rainBuild() {
    const d = this.drops, v = this.rv, cam = this.cam, f = this._focal(), W = this.view.W, H = this.scene.setup.horizon + (cam.sy || 0), wind = this.env.wind, CX = W * 0.5 + (cam.sx || 0);
    // al rallentatore la pioggia è ripresa come da una cinepresa veloce: ogni goccia lascia una scia più corta, fino a sembrare una goccia e non una riga
    const EXP = 0.05 * clamp(this.timeScale, 0.2, 1), SPLIT = 1.9;
    // da vicino (camera stretta) ogni goccia diventa più lunga e più larga: la si disegna più sottile e più leggera, così la pioggia resta pioggia e non copre il viso
    const zk = Math.max(1, cam.zoom), thin = 1 / Math.sqrt(zk), light = Math.max(0.2, 1 / (1 + 0.6 * (zk - 1)));
    let q = 0;
    const put = (tx, ty, hx, hy, th, a) => {
      if (q >= this.QUAD_MAX) return;
      const dx = hx - tx, dy = hy - ty, len = Math.hypot(dx, dy) || 1, nx = -dy / len * th, ny = dx / len * th;
      let o = q * 20;
      v[o++] = tx - nx; v[o++] = ty - ny; v[o++] = -1; v[o++] = 0; v[o++] = a;
      v[o++] = tx + nx; v[o++] = ty + ny; v[o++] = 1; v[o++] = 0; v[o++] = a;
      v[o++] = hx - nx; v[o++] = hy - ny; v[o++] = -1; v[o++] = 1; v[o++] = a;
      v[o++] = hx + nx; v[o++] = hy + ny; v[o++] = 1; v[o++] = 1; v[o++] = a;
      q++;
    };
    const pass = near => {
      for (let i = 0; i < this.rainCount; i++) {
        const o = i * 5, zr = d[o + 2] - cam.z;
        if ((zr < SPLIT) !== near || zr <= 0.3) continue;
        const s = f / zr, hx = CX + (d[o] - cam.x) * s, hy = H - (d[o + 1] - cam.y) * s;
        if (hx < -60 || hx > W + 60 || hy < -20) continue;
        const tx = hx - wind * EXP * s, ty = hy - d[o + 3] * EXP * s;
        if (ty > VH + 20) continue;
        const blur = Math.max(0, 2.4 - zr);                       // le gocce vicine sono fuori fuoco
        put(tx, ty, hx, hy, clamp(0.5 + s * thin * 0.0042, 0.75, 4) * (1 + blur * 1.3), clamp(0.35 + s * thin * 0.0035, 0.4, 1.1) * light / (1 + blur * 1.6 * zk));      // con la camera stretta le gocce vicine sono ancora più fuori fuoco: quasi spariscono
      }
    };
    pass(false);
    for (const sp of this.splashes) {
      const zr = sp.Z - cam.z; if (zr <= 0.5) continue;
      const s = f / zr, bx = CX + (sp.X - cam.x) * s, by = H + cam.y * s, p = sp.t / 0.2, r = (0.035 + 0.11 * p) * s, a = (1 - p) * 0.9;
      const th = clamp(s * 0.006, 0.7, 1.6);
      put(bx - r * 0.25, by - r * 0.3, bx - r * 0.8, by - r * 0.95, th, a);
      put(bx, by - r * 0.35, bx, by - r * 1.25, th, a);
      put(bx + r * 0.25, by - r * 0.3, bx + r * 0.8, by - r * 0.95, th, a);
    }
    const far = q;
    pass(true);
    return [far, q];
  }

  _puffStep(n, dt) {
    n.acc = (n.acc || 0) + dt * n.rate;
    n.list = n.list || [];
    while (n.acc > 1) {
      n.acc -= 1;
      n.list.push({ x: n.x + (this.rnd() - 0.5) * 0.2, y: n.y, age: 0, life: n.life * (0.7 + this.rnd() * 0.6), size: n.size * (0.7 + this.rnd() * 0.6), vx: (this.rnd() - 0.5) * 0.15 });
    }
    for (let i = n.list.length - 1; i >= 0; i--) {
      const p = n.list[i];
      p.age += dt; p.y += n.rise * dt; p.x += (p.vx + this.env.wind * 0.12) * dt;
      if (p.age > p.life) n.list.splice(i, 1);
    }
  }

  _bind(t) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : this.pw, t ? t.h : this.ph);
  }
  _use(P) {
    const gl = this.gl;
    gl.useProgram(P.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  _tex(unit, t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }
  _full(P, tex) { const gl = this.gl; this._use(P); this._tex(0, tex); gl.uniform1i(P.u.uTex, 0); return P.u; }

  /* Soglia + sfocatura a tre scale: serve sia come mappa di luce sia come bagliore. */
  _lightChain(src, thresh, knee) {
    const gl = this.gl, T = this.T;
    gl.disable(gl.BLEND);
    this._bind(T.a1);
    let u = this._full(this.pg.bright, src.tex);
    gl.uniform2f(u.uTexel, 1 / src.w, 1 / src.h); gl.uniform2f(u.uThresh, thresh, knee);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const blur = (a, b) => {
      for (let i = 0; i < 2; i++) {
        this._bind(b); u = this._full(this.pg.blur, a.tex); gl.uniform2f(u.uDir, 1 / a.w, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        this._bind(a); u = this._full(this.pg.blur, b.tex); gl.uniform2f(u.uDir, 0, 1 / a.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    };
    blur(T.a1, T.b1);
    this._bind(T.a2); this._full(this.pg.copy, T.a1.tex); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    blur(T.a2, T.b2);
    this._bind(T.a3); this._full(this.pg.copy, T.a2.tex); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    blur(T.a3, T.b3);
  }

  _sprites(n) {
    const gl = this.gl, P = this.pg.sprite, u = P.u, W = this.view.W, cam = this.cam, f = this._focal(), H = this.scene.setup.horizon + (cam.sy || 0), t = this.time, CX = W * 0.5 + (cam.sx || 0);
    this._use(P);
    gl.uniform2f(u.uView, W, VH); gl.uniform1i(u.uTex, 0); gl.activeTexture(gl.TEXTURE0);
    const hc = this.scene.hazeColor, hz = clamp((n.haze || 0) * (0.4 + this.env.fog * 1.2), 0, 0.92);
    gl.uniform4f(u.uHaze, hc[0], hc[1], hc[2], hz);
    const fl = this.env.flash * (n.flash || 0);
    gl.uniform3f(u.uFlash, fl * 0.72, fl * 0.8, fl);
    gl.uniform4f(u.uUV, 0, 0, 1, 1);
    const mirror = !this.backdrop && this.groups.ground;
    for (const s of n.sprites) {
      const zr = (s.z || n.z) - cam.z;
      if (zr <= 0.2) continue;
      const sc = f / zr, x = CX + (s.x - cam.x) * sc, y = H - (s.y - cam.y) * sc, w = s.w * sc, h = s.h * sc;
      if (x > W + 4 || x + w < -4) continue;
      let a = s.alpha == null ? 1 : s.alpha;
      if (s.intensity) a *= s.intensity(t);
      if (a < 0.004) continue;
      gl.bindTexture(gl.TEXTURE_2D, s.tex.t);
      if (s.mirror && mirror) {
        const yb = H + cam.y * sc, m = a * 0.5 * this.env.wet;
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform4f(u.uRect, x, yb, w, h * 0.92); gl.uniform4f(u.uUV, 0, 1, 1, 0);
        gl.uniform3f(u.uRot, 0, 0, 0); gl.uniform4f(u.uTint, m, m, m, m); gl.uniform3f(u.uFx, 0.012, (t * 3.2) % 6.2831853, 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.uniform4f(u.uUV, 0, 0, 1, 1);
      }
      let rot = 0, px = 0, py = 0;
      if (s.sway) { rot = Math.sin(t * s.sway.freq + (s.sway.phase || 0)) * s.sway.amp * (0.6 + Math.abs(this.env.wind) * 0.35); px = x + w * s.sway.px; py = y + h * s.sway.py; }
      gl.blendFunc(gl.ONE, s.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform4f(u.uRect, x, y, w, h); gl.uniform3f(u.uRot, rot, px, py);
      gl.uniform4f(u.uTint, a, a, a, a); gl.uniform3f(u.uFx, 0, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  _puffs(n) {
    const gl = this.gl, P = this.pg.sprite, u = P.u, W = this.view.W, cam = this.cam, sc = this._focal() / (n.z - cam.z), H = this.scene.setup.horizon + (cam.sy || 0), CX = W * 0.5 + (cam.sx || 0);
    if (!n.list || !n.list.length || sc <= 0) return;
    this._use(P);
    gl.uniform2f(u.uView, W, VH); gl.uniform1i(u.uTex, 0); this._tex(0, n.tex.t);
    gl.uniform4f(u.uHaze, 0, 0, 0, 0); gl.uniform3f(u.uFlash, 0, 0, 0); gl.uniform4f(u.uUV, 0, 0, 1, 1);
    gl.uniform3f(u.uRot, 0, 0, 0); gl.uniform3f(u.uFx, 0, 0, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const p of n.list) {
      const k = p.age / p.life, size = p.size * (0.5 + k * 1.6) * sc, a = n.alpha * Math.sin(Math.PI * Math.min(1, k * 1.05)) * (1 - k * 0.4);
      const x = CX + (p.x - cam.x) * sc, y = H - (p.y - cam.y) * sc;
      gl.uniform4f(u.uRect, x - size / 2, y - size / 2, size, size);
      gl.uniform4f(u.uTint, n.color[0] * a, n.color[1] * a, n.color[2] * a, a);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  /* Geometria libera: ogni blocco ha un'immagine e una lista di triangoli in metri sul piano a profondità z. */
  _mesh(n) {
    const list = n.batches ? n.batches(this) : null;
    if (!list || !list.length) return;
    const gl = this.gl, P = this.pg.mesh, u = P.u, cam = this.cam, W = this.view.W, s = this._focal() / (n.z - cam.z);
    if (!(s > 0)) return;
    gl.useProgram(P.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mbuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
    gl.uniform2f(u.uView, W, VH); gl.uniform1i(u.uTex, 0); gl.activeTexture(gl.TEXTURE0);
    // n.luce = { bordo: [nx, ny, c], ombra: [r, g, b] }: dove nx*x + ny*y > c la luce piena, altrove la tinta d'ombra
    // un lotto con b.sagoma = [r, g, b] si disegna come sagoma piena di quel colore (le ombre portate)
    const L = n.luce, base = L && L.bordo && L.ombra ? [L.ombra[0], L.ombra[1], L.ombra[2], 1] : [1, 1, 1, 0];
    if (base[3]) gl.uniform4f(u.uEdge, L.bordo[0], L.bordo[1], L.bordo[2], 1.2 / s);
    const ox = W * 0.5 + (cam.sx || 0) - cam.x * s, oy = this.scene.setup.horizon + (cam.sy || 0) + cam.y * s, t = n.tint || [1, 1, 1];
    const pass = mirror => {
      const a = mirror ? 0.5 * this.env.wet : 1;
      gl.uniform4f(u.uProj, ox, oy, s, mirror ? -1 : 1);
      gl.uniform2f(u.uWob, 0.012, (this.time * 3.2) % 6.2831853);
      gl.uniform4f(u.uTint, t[0] * a, t[1] * a, t[2] * a, a);
      gl.uniform1f(u.uFade, mirror ? 1 : 0);
      for (const b of list) {
        if (!b.n || (mirror && b.noMirror)) continue;
        const sh = b.sagoma ? b.sagoma : base;
        gl.uniform4f(u.uShade, sh[0], sh[1], sh[2], b.sagoma ? 2 : base[3]);
        gl.bindTexture(gl.TEXTURE_2D, b.tex.t);
        gl.bufferData(gl.ARRAY_BUFFER, b.v.subarray(0, b.n * 5), gl.DYNAMIC_DRAW);
        gl.blendFunc(gl.ONE, b.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, b.n);
      }
    };
    if (n.mirror && this.groups.ground) pass(true);
    pass(false);
    gl.disableVertexAttribArray(1);
  }

  _fog(n) {
    const gl = this.gl, P = this.pg.fog, u = P.u, T = this.T, cam = this.cam;
    const dens = n.density * this.env.fog * 2;
    if (dens <= 0.002) return;
    this._use(P);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(u.uRect, 0, 0, this.view.W, VH); gl.uniform2f(u.uView, this.view.W, VH); gl.uniform2f(u.uVw, this.view.W, VH);
    gl.uniform3f(u.uCam, cam.x, cam.y, cam.z); gl.uniform1f(u.uFocal, this._focal()); gl.uniform1f(u.uHorizon, this.scene.setup.horizon);
    gl.uniform1f(u.uZ, n.z); gl.uniform1f(u.uTime, this.time); gl.uniform1f(u.uDensity, dens);
    const fl = this.env.flash * 0.25;
    gl.uniform3f(u.uColor, n.color[0] + fl, n.color[1] + fl, n.color[2] + fl * 1.2);
    gl.uniform1f(u.uLit, n.lit || 0); gl.uniform4f(u.uShape, n.base, n.fall, n.scale, n.drift);
    this._tex(0, this.noise); gl.uniform1i(u.uNoise, 0);
    this._tex(1, T.a2.tex); gl.uniform1i(u.uL2, 1);
    this._tex(2, T.a3.tex); gl.uniform1i(u.uL3, 2);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  _ground() {
    const gl = this.gl, P = this.pg.ground, u = P.u, S = this.scene.setup, G = this.scene.ground, cam = this.cam, f = this._focal(), W = this.view.W;
    const baseY = S.horizon + f * cam.y / (S.zFacade - cam.z);
    this._use(P);
    gl.uniform4f(u.uRect, 0, baseY - 0.75, W, VH - baseY + 1); gl.uniform2f(u.uView, W, VH); gl.uniform2f(u.uVw, W, VH);
    gl.uniform3f(u.uCam, cam.x, cam.y, cam.z); gl.uniform1f(u.uFocal, f); gl.uniform1f(u.uHorizon, S.horizon); gl.uniform1f(u.uBaseY, baseY);
    gl.uniform4f(u.uExt, G.x0, G.x1, G.zFar, G.zNear);
    gl.uniform1f(u.uTime, this.time); gl.uniform1f(u.uWet, this.env.wet); gl.uniform1f(u.uRain, clamp(this.env.rain * 1.1, 0, 1));
    gl.uniform1f(u.uRefl, 0.25 + this.env.wet * 0.95); gl.uniform1f(u.uFlash, this.env.flash);
    this._tex(0, this.T.world.tex); gl.uniform1i(u.uScene, 0);
    this._tex(1, G.tex.t); gl.uniform1i(u.uGround, 1);
    this._tex(2, this.noise); gl.uniform1i(u.uNoise, 2);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  _rainDraw(first, count) {
    if (count <= 0) return;
    const gl = this.gl, P = this.pg.rain, u = P.u, T = this.T;
    gl.useProgram(P.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rbuf);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ribuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform2f(u.uView, this.view.W, VH); gl.uniform2f(u.uInvPx, 1 / this.pw, 1 / this.ph);
    const fl = this.env.flash * 0.5;
    gl.uniform3f(u.uAmb, 0.05 + fl, 0.062 + fl, 0.095 + fl); gl.uniform1f(u.uLit, 1.15);
    this._tex(0, T.a2.tex); gl.uniform1i(u.uL2, 0);
    this._tex(1, T.a3.tex); gl.uniform1i(u.uL3, 1);
    gl.drawElements(gl.TRIANGLES, count * 6, gl.UNSIGNED_SHORT, first * 12);
    gl.disableVertexAttribArray(1);
  }

  _node(n) {
    if (!this.groups[n.group] || n.hidden) return;
    if (n.type === 'sprites') this._sprites(n);
    else if (n.type === 'fog') this._fog(n);
    else if (n.type === 'puffs') this._puffs(n);
    else if (n.type === 'mesh') this._mesh(n);
  }

  render() {
    const gl = this.gl, T = this.T, G = this.groups, env = this.env, bd = this.backdrop;
    // 1 · mondo oltre la linea di base delle facciate
    this._bind(T.world);
    gl.clearColor(0.02, 0.025, 0.06, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    if (bd) this._sprites(bd.node);
    else for (const n of this.worldNodes) this._node(n);
    // 2 · suolo riflettente e figure appoggiate a terra
    this._bind(T.comp);
    gl.disable(gl.BLEND);
    this._full(this.pg.copy, T.world.tex); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!bd && G.ground) this._ground();
    gl.enable(gl.BLEND);
    if (!bd) for (const n of this.nearNodes) if (n.pre) this._node(n);
    // 3 · mappa di luce: illumina foschia e pioggia
    this._lightChain(T.comp, 0.1, 0.5);
    this._bind(T.comp);
    gl.enable(gl.BLEND);
    let far = 0, tot = 0;
    if (G.rain && env.rain > 0.005) {
      [far, tot] = this._rainBuild();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.rbuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rv.subarray(0, tot * 20));
    }
    let rained = false;
    for (const n of this.nearNodes) {
      if (n.pre) continue;
      if (!rained && n.z < 1.9) { this._rainDraw(0, far); rained = true; }
      if (bd && n.type === 'sprites') continue;
      this._node(n);
    }
    if (!rained) this._rainDraw(0, far);
    this._rainDraw(far, tot - far);
    // 4 · bagliore e correzione colore
    this._lightChain(T.comp, 0.42, 0.45);
    this._bind(null);
    const P = this.pg.final, u = P.u, g = this.grade;
    this._use(P);
    this._tex(0, T.comp.tex); gl.uniform1i(u.uScene, 0);
    this._tex(1, T.a1.tex); gl.uniform1i(u.uB1, 1);
    this._tex(2, T.a2.tex); gl.uniform1i(u.uB2, 2);
    this._tex(3, T.a3.tex); gl.uniform1i(u.uB3, 3);
    gl.uniform3f(u.uBloom, env.bloom * 0.42, env.bloom * 0.36, env.bloom * 0.36);
    gl.uniform4f(u.uGrade, g.exposure * (1 + env.flash * 0.25), g.contrast, g.sat, g.crush);
    this._tex(4, this.palTex); gl.uniform1i(u.uPal, 4);
    gl.uniform3f(u.uLook, g.pal, g.aberration, env.impact > 0 && !this.noFlash ? 1 : 0);
    gl.uniform3f(u.uShadow, g.shadow[0], g.shadow[1], g.shadow[2]);
    gl.uniform3f(u.uHigh, g.high[0], g.high[1], g.high[2]);
    gl.uniform2f(u.uRes, this.pw, this.ph);
    gl.uniform3f(u.uFx, g.vignette, g.grain, this.time);
    const roll = this.cam.roll || 0, rc = Math.cos(roll), rs = Math.sin(roll);
    gl.uniform3f(u.uRoll, rc, rs, this.rollFit(roll));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /* Di quanto si stringe l'immagine quando la camera è inclinata, per non far vedere i bordi (1 = per niente). */
  rollFit(roll) {
    const c = Math.abs(Math.cos(roll || 0)), s = Math.abs(Math.sin(roll || 0)), w = this.pw || 1, h = this.ph || 1;
    return Math.min(w / (w * c + h * s), h / (w * s + h * c));
  }

  _tick(now) {
    if (!this.running) return;
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = clamp(raw || 0.016, 0.001, 0.05);
    this.step(dt);
    this.render();
    // se il dispositivo fatica, abbassa la risoluzione interna
    if (raw > 0 && raw < 0.5) {
      this.fa = (this.fa || 0) + raw; this.fn = (this.fn || 0) + 1;
      if (this.fn >= 90) {
        const avg = this.fa / this.fn; this.fa = 0; this.fn = 0;
        if (avg > 0.027 && this.quality > 0.5) { this.quality *= 0.8; this.resize(); }
      }
    }
    if (raw > 0 && raw < 1) this.fps = this.fps ? this.fps * 0.92 + 0.08 / raw : 1 / raw;
    if (this.onFrame) this.onFrame();
    this.raf = requestAnimationFrame(this._tick);
  }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); this.raf = requestAnimationFrame(this._tick); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
}

global.AnimeEngine = { Engine, rng32, clamp, VH };
})(window);
