// Dust, roost, dirt clods, exhaust and tyre tracks.
import * as THREE from 'three';
import { U, patch, clamp } from './shared.js';

function puffAtlas() { // 2x2 atlas of soft, lumpy puffs with a fake normal in RG and density in A
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), im = g.createImageData(S, S), d = im.data, h = S / 2;
  const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const vn = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (hash(i, j, s) * (1 - u) + hash(i + 1, j, s) * u) * (1 - v) + (hash(i, j + 1, s) * (1 - u) + hash(i + 1, j + 1, s) * u) * v; };
  const den = (x, y, s) => { const r = Math.hypot(x, y); let n = 0, a = 0.5, f = 2.6; for (let k = 0; k < 5; k++) { n += a * vn(x * f + 9, y * f + 9, s + k); a *= 0.52; f *= 2.1; } return clamp((1 - r * 1.02) * 1.5 + (n - 0.5) * 1.55, 0, 1) * clamp((1 - r) * 5, 0, 1); };
  for (let q = 0; q < 4; q++) for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) { const x = (i + 0.5) / h * 2 - 1, y = (j + 0.5) / h * 2 - 1, a = den(x, y, q * 17), e = 0.05, dx = den(x + e, y, q * 17) - a, dy = den(x, y + e, q * 17) - a; const k = ((j + (q >> 1) * h) * S + i + (q & 1) * h) * 4; d[k] = clamp(128 + (x * 0.55 - dx * 1.6) * 127, 0, 255); d[k + 1] = clamp(128 + (-y * 0.55 + dy * 1.6) * 127, 0, 255); d[k + 2] = a * 255; d[k + 3] = 255; }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}
export class FX {
  constructor(scene, field, tier) {
    this.f = field; this.N = tier.tex === '1k' ? 500 : 1400; this.i = 0; this.time = 0;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = { p: new Float32Array(this.N * 4), v: new Float32Array(this.N * 4), k: new Float32Array(this.N * 4), c: new Float32Array(this.N * 4) }; this.at = {};
    for (const n in this.a) { const at = new THREE.InstancedBufferAttribute(this.a[n], 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('i' + n, at); this.at[n] = at; }
    for (let i = 0; i < this.N; i++) this.a.p[i * 4 + 3] = -100;
    g.instanceCount = this.N; this.u = { tPuff: { value: puffAtlas() }, uT: { value: 0 }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uSunVis: { value: 1 }, ...U };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 ip, iv, ik, ic; uniform float uT; uniform vec2 uWind; varying vec2 vU, vL; varying vec4 vC; varying float vA, vG; varying vec3 vW;
        void main(){ float t = uT - ip.w, L = ik.x; float a = t / L; if (a < 0.0 || a > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float dr = ik.y, rn = fract(iv.w), den = floor(iv.w) * 0.01; vec3 p = ip.xyz + iv.xyz * (1.0 - exp(-dr * t)) / dr; p.xz += uWind * 0.55 * t * t / (t + 1.2); p.y += ik.w * t - 0.0; 
          float sz = mix(ik.z * 0.35, ik.z, 1.0 - exp(-3.2 * a)) * (1.0 + a * 0.9); float r = rn * 6.28 + (fract(rn * 91.7) - 0.5) * t * 0.9; vec2 q = mat2(cos(r), -sin(r), sin(r), cos(r)) * position.xy;
          vL = vec2(r, 0.0); vec4 mv = viewMatrix * vec4(p, 1.0); vG = (p.y + position.y * sz * 0.8) - ic.w; mv.xy += q * sz; mv.z += sz * 0.35; vW = p + (inverse(viewMatrix) * vec4(q * sz, 0.0, 0.0)).xyz;
          float c = floor(fract(rn * 37.3) * 4.0); vU = (position.xy * 0.5 + 0.5) * 0.5 + vec2(mod(c, 2.0), floor(c / 2.0)) * 0.5; vC = ic; vA = smoothstep(0.0, 0.05, a) * pow(1.0 - a, 1.6) * smoothstep(0.6, 3.6, -mv.z) * den; gl_Position = projectionMatrix * mv; vec4 nz = projectionMatrix * vec4(mv.xy, min(mv.z + sz * 0.95, -0.12), 1.0); gl_Position.z = nz.z / nz.w * gl_Position.w; }`,
      fragmentShader: `uniform sampler2D tPuff; uniform vec3 uSunC, uAmb, uSunDir, uHaze, uHazeSun; uniform float uSunVis, uFog, uNight; varying vec2 vU, vL; varying vec4 vC; varying float vA, vG; varying vec3 vW;
        void main(){ vec4 t = texture2D(tPuff, vU); float a = t.b * vA * smoothstep(-0.30, 0.30, vG); if (a < 0.003) discard; vec2 n = t.rg * 2.0 - 1.0; n = mat2(cos(vL.x), sin(vL.x), -sin(vL.x), cos(vL.x)) * n;
          vec3 N = normalize(vec3(n, 0.55)); vec3 s = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz); vec3 V = normalize(vW - cameraPosition); float fw = pow(max(dot(V, uSunDir), 0.0), 5.0);
          float l = 0.34 + 0.66 * max(dot(N, s), 0.0); vec3 c = vC.rgb * (uSunC * uSunVis * (l * 0.30 + fw * (uNight > 0.5 ? 0.12 : 0.75) * (1.0 - t.b * 0.55)) + uAmb);
          float f = 1.0 - exp(-uFog * distance(vW, cameraPosition));  c = mix(c, mix(uHaze, uHazeSun, fw), f); gl_FragColor = vec4(c * a, a); }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; scene.add(this.mesh);
    // clods
    const cg = new THREE.IcosahedronGeometry(1, 1), P = cg.attributes.position; for (let i = 0; i < P.count; i++) { const k = 0.7 + 0.5 * Math.abs(Math.sin(P.getX(i) * 12.9 + P.getY(i) * 78.2 + P.getZ(i) * 37.7)); P.setXYZ(i, P.getX(i) * k, P.getY(i) * k * 0.75, P.getZ(i) * k); } cg.computeVertexNormals();
    this.C = 260; this.cl = Array.from({ length: this.C }, () => ({ t: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: 0 })); this.ci = 0;
    this.clods = new THREE.InstancedMesh(cg, patch(new THREE.MeshStandardMaterial({ color: 0x6b3a20, roughness: 1 }), { baked: 'object', key: 'clod' }), this.C); this.clods.frustumCulled = false; this.clods.castShadow = true; scene.add(this.clods);
    this.tracks = [new Track(scene, field, 0.062, 0), new Track(scene, field, 0.078, 1)];
  }
  puff(x, y, z, vx, vy, vz, life, drag, size, rise, col, gy, dens = 1) {
    if (this.tint && col[0] > col[2] * 1.15) { col = [col[0] * this.tint[0], col[1] * this.tint[1], col[2] * this.tint[2]]; if (this.tint[0] < 1) dens *= 0.55; }
    if (this.wet && col[0] > col[2] * 1.15) { const w = this.wet; life *= 1 - 0.6 * w; size *= 1 - 0.45 * w; dens *= 1 - 0.45 * w; vy *= 1 + 0.5 * w; rise = -1.2 * w; col = [0.50, 0.47, 0.45]; } // wet ground throws spray, not dust
    const i = this.i++ % this.N, a = this.a, o = i * 4; a.p.set([x, y, z, this.time], o); a.v.set([vx, vy, vz, Math.random() * 0.999 + Math.round(dens * 100)], o); a.k.set([life, drag, size, rise], o); a.c.set([col[0], col[1], col[2], gy], o); this.dirty = true;
  }
  clod(p, v, s) { const c = this.cl[this.ci++ % this.C]; c.t = 2.2; c.p.copy(p); c.v.copy(v); c.w.set(Math.random() * 20 - 10, Math.random() * 20 - 10, Math.random() * 20 - 10); c.s = s; }
  /** s: contact info from the physics for this frame */
  ride(s, dt) {
    const col = s.surf >= 2 ? [0.62, 0.50, 0.40] : s.surf > 0.5 ? [0.58, 0.40, 0.29] : [0.66, 0.46, 0.33], R = Math.random;
    const roost = clamp(Math.abs(s.slip) / 7, 0, 1) * s.rOn, roll = clamp((s.speed - 3) / 22, 0, 1), side = clamp(Math.abs(s.lat) / 5, 0, 1); const am = s.surf >= 2 ? 0.25 : 1;
    this.acc = (this.acc || 0) + dt * ((roost * 70 + side * 40) * am + roll * 40 * (s.rOn ? 1 : 0) * am);
    while (this.acc > 1) { this.acc--; const k = R(), p = s.rp, big = 0.55 + roll * 1.15 + roost * 0.5; this.puff(p[0] + (R() - 0.5) * 0.2, p[1] + 0.08 + R() * 0.12, p[2] + (R() - 0.5) * 0.2, -s.f[0] * (1.2 + roost * 5.5 * k) + s.v[0] * 0.28 + (R() - 0.5) * 1.4, 0.5 + R() * 1.1 + roost * 2.4 * k, -s.f[2] * (1.2 + roost * 5.5 * k) + s.v[2] * 0.28 + (R() - 0.5) * 1.4, 1.1 + R() * 1.6 + roll * 1.3, 1.9, big * (0.6 + R() * 0.9), 0.10 + R() * 0.25, col, p[1], 0.55 + R() * 0.35); }
    this.ca = (this.ca || 0) + dt * (roost * 95 + side * 18) * am;
    while (this.ca > 1) { this.ca--; const p = s.rp, sp = 4 + R() * 8 * (0.4 + roost); this.clod(new THREE.Vector3(p[0] - s.f[0] * 0.18, p[1] + 0.06, p[2] - s.f[2] * 0.18), new THREE.Vector3(-s.f[0] * sp + s.v[0] * 0.6 + (R() - 0.5) * 2.2, 1.8 + R() * 4.2 * (0.4 + roost), -s.f[2] * sp + s.v[2] * 0.6 + (R() - 0.5) * 2.2), 0.006 + R() ** 3 * 0.028); }
    if (s.fOn && s.speed > 6 && s.surf < 2) { this.fa = (this.fa || 0) + dt * roll * 12; while (this.fa > 1) { this.fa--; const p = s.fp; this.puff(p[0], p[1] + 0.06, p[2], s.v[0] * 0.35 + (R() - 0.5), 0.4 + R() * 0.6, s.v[2] * 0.35 + (R() - 0.5), 0.8 + R() * 0.8, 2.2, 0.35 + R() * 0.45, 0.15, col, p[1], 0.35); } }
  }
  burst(p, v, k, thin = 1) { const R = Math.random, col = [0.62, 0.43, 0.31], n = Math.round((8 + 20 * k) * (0.4 + 0.6 * thin)); for (let i = 0; i < n; i++) { const a = R() * 6.283, s = 1.5 + R() * 5 * k; this.puff(p[0] + Math.cos(a) * 0.3, p[1] + 0.12, p[2] + Math.sin(a) * 0.3, Math.cos(a) * s + v[0] * 0.3, 0.6 + R() * 1.8 * k, Math.sin(a) * s + v[2] * 0.3, 1.2 + R() * 2, 2.4, (0.7 + R() * 1.5 * k) * (0.5 + 0.5 * thin), 0.15, col, p[1], (0.22 + R() * 0.16) * thin); } for (let i = 0; i < n * 2; i++) { const a = R() * 6.283, s = 1 + R() * 5 * k; this.clod(new THREE.Vector3(p[0], p[1] + 0.08, p[2]), new THREE.Vector3(Math.cos(a) * s + v[0] * 0.4, 1 + R() * 4 * k, Math.sin(a) * s + v[2] * 0.4), 0.006 + R() ** 3 * 0.03); } }
  exhaust(p, b, thr, dt) { this.ea = (this.ea || 0) + dt * (3 + thr * 16); while (this.ea > 1) { this.ea--; const g = 0.42; this.puff(p.x, p.y, p.z, -b.Z[0] * 2.4, 0.3, -b.Z[2] * 2.4, 0.35 + Math.random() * 0.35, 3, 0.10 + Math.random() * 0.1, 0.35, [g, g, g * 1.04], p.y - 0.55, 0.16 + thr * 0.2); } }
  update(dt, vis) {
    this.time += dt; this.u.uT.value = this.time; this.u.uSunVis.value = vis; if (this.dirty) { for (const n in this.at) this.at[n].needsUpdate = true; this.dirty = false; }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(); let n = 0;
    for (const c of this.cl) { if (c.t <= 0) continue; c.t -= dt; c.v.y -= 9.81 * dt; c.p.addScaledVector(c.v, dt); const h = this.f.height(c.p.x, c.p.z, c.p.y + 0.3); if (c.p.y < h + c.s * 0.5) { c.p.y = h + c.s * 0.5; if (c.v.y < -0.6) { c.v.y *= -0.28; c.v.x *= 0.5; c.v.z *= 0.5; c.w.multiplyScalar(0.5); } else { c.v.set(0, 0, 0); c.w.set(0, 0, 0); } } c.r.addScaledVector(c.w, dt); e.set(c.r.x, c.r.y, c.r.z); q.setFromEuler(e); const near = this.eye ? clamp((c.p.distanceTo(this.eye) - 0.7) / 0.9, 0, 1) : 1; s.setScalar(c.s * clamp(c.t * 4, 0, 1) * near); /* nothing pops right in front of the lens */ this.clods.setMatrixAt(n++, m.compose(c.p, q, s)); }
    this.clods.count = n; this.clods.instanceMatrix.needsUpdate = true;
  }
  /** Low dust drifting over the pad on the wind. */
  ambient(p, dt) {
    if (this.wet > 0.5) return;
    { // every so often the wind picks up and a wall of dust rolls through
      const R = Math.random, w = this.u.uWind.value, wl = Math.hypot(w.x, w.y) || 1, wx = w.x / wl, wz = w.y / wl; this.gt = (this.gt ?? 8) - dt; if (this.gt < 0) { this.gt = 16 + R() * 18; this.gust = 3.2; this.gp = [p.x + (R() - 0.5) * 30, p.z + (R() - 0.5) * 30]; }
      if (this.gust > 0) { this.gust -= dt; this.ga = (this.ga || 0) + dt * 70; while (this.ga > 1) { this.ga--; const s = (R() - 0.5) * 70, b = 30 + R() * 14, x = this.gp[0] - wx * b - wz * s, z = this.gp[1] - wz * b + wx * s, y = this.f.height(x, z), v = 6 + R() * 5; this.puff(x, y + 0.4, z, wx * v * 1.6, 0.25, wz * v * 1.6, 4 + R() * 3.5, 0.28, 2.4 + R() * 4.2, 0.20, [0.68, 0.49, 0.36], y - 0.5, (0.20 + R() * 0.20) * (this.thin || 1)); } } }
 this.am = (this.am || 0) + dt * 5; const R = Math.random; while (this.am > 1) { this.am--; const a = R() * 6.283, d = 9 + R() * 42, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, y = this.f.height(x, z); this.puff(x, y + 0.3, z, 0, 0.05, 0, 5 + R() * 6, 1, 3 + R() * 5, 0.04, [0.66, 0.48, 0.36], y - 0.4, 0.035 + R() * 0.05); } }
  light(T, env) { this.u.uSunC.value.setRGB(...T.sun).multiplyScalar(T.sunI * 0.36); this.u.uAmb.value.setRGB(...env); }
  clear() { this.a.p.fill(-100); this.at.p.needsUpdate = true; for (const c of this.cl) c.t = 0; }
}

class Track {
  constructor(scene, field, half, kind) {
    this.f = field; this.h = half; this.N = 1400; this.n = 0; this.last = null; const g = this.g = new THREE.BufferGeometry();
    this.P = new Float32Array(this.N * 4 * 3); this.Uv = new Float32Array(this.N * 4 * 3); const ix = []; for (let i = 0; i < this.N; i++) { const a = i * 4; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    this.pa = new THREE.BufferAttribute(this.P, 3); this.ua = new THREE.BufferAttribute(this.Uv, 3); g.setAttribute('position', this.pa); g.setAttribute('auv', this.ua); g.setIndex(ix);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 auv; varying vec3 vU; varying float vD; void main(){ vU = auv; vec4 p = modelViewMatrix * vec4(position, 1.0); vD = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 vU; varying float vD; void main(){ float x = abs(vU.x); float e = smoothstep(1.0, 0.72, x); float row = vU.y / 0.052; float sh = step(0.5, fract(row * 0.5)) * 0.5; float kn = smoothstep(0.30, 0.42, abs(fract(vU.x * 1.5 + sh) - 0.5) ) * smoothstep(0.22, 0.34, abs(fract(row) - 0.5));
        kn = mix(kn, 0.35, smoothstep(6.0, 22.0, vD)); float rim = smoothstep(0.78, 0.92, x) * smoothstep(1.0, 0.95, x); float a = e * (0.26 + 0.30 * kn) * vU.z; vec3 c = mix(vec3(1.0), vec3(0.42, 0.36, 0.33), a) + rim * 0.10 * vU.z; gl_FragColor = vec4(c, 1.0); }` });
    this.m = new THREE.Mesh(g, m); this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m); this.d = 0;
  }
  add(p, on, str) {
    if (!on) { this.last = null; return; } const x = p[0], z = p[2]; if (!this.last) { this.last = { x, z, l: null }; return; }
    const dx = x - this.last.x, dz = z - this.last.z, L = Math.hypot(dx, dz); if (L < 0.14) return; if (L > 3) { this.last = { x, z, l: null }; return; }
    const nx = dz / L * this.h, nz = -dx / L * this.h, y = (a, b) => this.f.height(a, b, p[1] + 0.4) + 0.012; const e = [x + nx, y(x + nx, z + nz), z + nz, x - nx, y(x - nx, z - nz), z - nz], l = this.last.l || [this.last.x + nx, y(this.last.x + nx, this.last.z + nz), this.last.z + nz, this.last.x - nx, y(this.last.x - nx, this.last.z - nz), this.last.z - nz];
    const i = this.n++ % this.N, d0 = this.d; this.d += L; this.P.set([...l, ...e], i * 12); this.Uv.set([-1, d0, this.s0 ?? str, 1, d0, this.s0 ?? str, -1, this.d, str, 1, this.d, str], i * 12); this.s0 = str; this.last = { x, z, l: e }; this.pa.needsUpdate = this.ua.needsUpdate = true;
    this.g.setDrawRange(0, Math.min(this.n, this.N) * 6);
  }
}
