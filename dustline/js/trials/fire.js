// Fireballs for the big jumps and the finish: soft additive blobs bright enough to bloom, plus sparks.
import * as THREE from 'three';
const N = 420;
export class Fire {
  constructor(scene) {
    this.i = 0; this.live = 0; this.p = new Float32Array(N * 3).fill(-999); this.d = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.t = new Float32Array(N); this.L = new Float32Array(N).fill(1); this.S = new Float32Array(N); this.k = new Uint8Array(N);
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('aD', new THREE.BufferAttribute(this.d, 3)); // aD: age 0-1, size, spark
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 1000 } },
      vertexShader: 'attribute vec3 aD; varying vec3 vD; varying float vR; uniform float uH; void main(){ vD = aD; vR = fract(sin(float(gl_VertexID) * 12.9) * 4375.5); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = aD.x >= 1.0 ? 0.0 : min(900.0, uH * aD.y * projectionMatrix[1][1] / max(0.5, -p.z)); }',
      fragmentShader: `varying vec3 vD; varying float vR; float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main(){ vec2 u = gl_PointCoord * 2.0 - 1.0; float r = length(u); if (vD.z > 0.5) { gl_FragColor = vec4(vec3(14.0, 5.5, 1.3) * smoothstep(1.0, 0.1, r) * (1.0 - vD.x), 1.0); return; }
          float w = n(u * 2.2 + vR * 40.0 + vec2(0.0, vD.x * 2.5)) * 0.65 + n(u * 5.1 + vR * 90.0) * 0.35, e = smoothstep(1.0, 0.15, r + (w - 0.35) * 0.9), heat = e * (1.0 - vD.x) * (1.15 - vD.x * 0.3); vec3 c = mix(vec3(1.3, 0.13, 0.015), vec3(5.0, 1.55, 0.24), smoothstep(0.15, 0.6, heat)); c = mix(c, vec3(9.0, 5.6, 2.2), smoothstep(0.62, 1.0, heat)); gl_FragColor = vec4(c * e * pow(1.0 - vD.x, 1.4) * 0.75, 1.0); }` });
    this.o = new THREE.Points(g, m); this.o.frustumCulled = false; this.o.visible = false; this.o.renderOrder = 5; this.o.onBeforeRender = (r) => { m.uniforms.uH.value = r.getDrawingBufferSize(this.b ||= new THREE.Vector2()).y / 2; }; scene.add(this.o);
  }
  add(p, v, life, size, spark) { const i = this.i++ % N, j = i * 3; this.p.set(p, j); this.v.set(v, j); this.t[i] = 0; this.L[i] = life; this.S[i] = size; this.k[i] = spark; this.live = 3; }
  boom(p, k = 1) { const R = Math.random; for (let i = 0; i < 46; i++) { const a = R() * 6.283, s = R() * 1.7 * k, u = (2 + R() * 9) * k; this.add([p[0] + Math.cos(a) * 0.25, p[1] + 0.2 + R() * 0.6, p[2] + Math.sin(a) * 0.25], [Math.cos(a) * s, u, Math.sin(a) * s], 0.45 + R() * 0.75, (0.8 + R() * 1.5) * k, 0); } for (let i = 0; i < 36; i++) { const a = R() * 6.283, s = 1 + R() * 5; this.add([p[0], p[1] + 0.4, p[2]], [Math.cos(a) * s, 4 + R() * 10 * k, Math.sin(a) * s], 0.6 + R() * 1.1, 0.05 + R() * 0.05, 1); } }
  update(dt) {
    this.live -= dt; this.o.visible = this.live > 0; if (!this.o.visible || !dt) return;
    for (let i = 0; i < N; i++) { const j = i * 3; if (this.t[i] >= this.L[i]) { this.d[j] = 1; continue; } this.t[i] += dt; const a = Math.min(1, this.t[i] / this.L[i]), k = Math.exp(-(this.k[i] ? 0.5 : 2.3) * dt); this.v[j] *= k; this.v[j + 2] *= k; this.v[j + 1] = this.v[j + 1] * k + (this.k[i] ? -9.8 : 2.2) * dt; for (let q = 0; q < 3; q++) this.p[j + q] += this.v[j + q] * dt; this.d[j] = a; this.d[j + 1] = this.k[i] ? this.S[i] * 2 : this.S[i] * (0.5 + 1.5 * Math.sqrt(a)); this.d[j + 2] = this.k[i]; }
    this.g.attributes.position.needsUpdate = this.g.attributes.aD.needsUpdate = true;
  }
  clear() { this.t.fill(9); this.live = 0; this.o.visible = false; }
}
