// Soft darkening where a bike nearly touches what is under it: the part of the shadow that shadow maps are too coarse for.
import * as THREE from 'three';

const FS = `varying vec2 v; uniform float uK, uSoft; void main(){ float d = length(v); float a = uK * pow(max(0.0, 1.0 - d), uSoft); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`;
const blob = (soft) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { uK: { value: 0 }, uSoft: { value: soft } }, vertexShader: 'varying vec2 v; void main(){ v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 })); m.renderOrder = 0; m.frustumCulled = false; return m; };

export class Contact {
  constructor(scene) { this.w = [blob(1.6), blob(1.6)]; this.b = blob(1.2); this.g = new THREE.Group(); this.g.add(this.b, ...this.w); scene.add(this.g); this.x = new THREE.Vector3(); this.y = new THREE.Vector3(); this.z = new THREE.Vector3(); this.m = new THREE.Matrix4(); }
  /** Lays one patch on the course under (s, y): L long, W wide, k dark, gone once the thing is `far` above. */
  lay(m, c, s, q, y, L, W, k, far) {
    const t = c.top(s, y + 0.25), a = c.top(s - 0.22, y + 0.35), b = c.top(s + 0.22, y + 0.35), h = y - t, f = Math.max(0, 1 - Math.max(0, h) / far); m.visible = f > 0.01 && Math.abs(b - a) < 0.9; if (!m.visible) return; m.material.uniforms.uK.value = k * f * f; const wide = 1 + (1 - f) * 0.7;
    const p = c.world(s, q, t + 0.018), n = c.world(s + 0.22, q, b), o = c.world(s - 0.22, q, a), r = c.world(s, q + 1, t); this.z.set(n[0] - o[0], n[1] - o[1], n[2] - o[2]).normalize(); this.x.set(r[0] - p[0], 0, r[2] - p[2]).normalize(); this.y.crossVectors(this.z, this.x).normalize(); if (this.y.y < 0) { this.y.negate(); this.x.negate(); }
    this.m.makeBasis(this.x, this.y, this.z); m.quaternion.setFromRotationMatrix(this.m); m.position.set(p[0], p[1], p[2]); m.scale.set(W * wide, 1, L * wide);
  }
  /** F, R: where the tyres are lowest, as [s, height]; B: the middle of the bike. */
  update(c, q, F, R, B, on) { this.g.visible = on; if (!on) return; this.lay(this.w[0], c, F[0], q, F[1], 0.36, 0.17, 0.95, 0.35); this.lay(this.w[1], c, R[0], q, R[1], 0.36, 0.19, 0.95, 0.35); this.lay(this.b, c, B[0], q, B[1], 1.05, 0.42, 0.42, 1.1); }
}
