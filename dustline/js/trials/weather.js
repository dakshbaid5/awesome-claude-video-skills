// Rain, its splashes, lightning and the sounds that go with them.
import * as THREE from 'three';
import { U, clamp } from '../shared.js';

export class Weather {
  constructor(scene, field, audio, tier) {
    this.field = field; this.audio = audio; this.scene = scene; this.flash = 0; this.next = 4; this.q = []; const n = tier.tex === '1k' ? 1600 : tier.fine ? 9000 : 4500, R = Math.random;
    const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
    const g = quad(), s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = R(); g.setAttribute('ir', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n; this.u = { uC: { value: new THREE.Color() }, uAspect: { value: 1 }, ...U };
    const add = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide };
    this.rain = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...add, uniforms: this.u, vertexShader: `attribute vec4 ir; uniform float uTime, uRain, uNight; uniform vec2 uWind; uniform sampler2D uFlood; uniform vec3 uFlC, uC; varying vec2 v; varying vec4 vC;
      void main(){ vec3 B = vec3(34.0, 17.0, 34.0), vel = vec3(uWind.x * 2.6, -(9.0 + ir.w * 3.0), uWind.y * 2.6); if (ir.w > uRain) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec3 c = cameraPosition; vec3 f = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); c += f * 13.0;
        vec3 p = mod(ir.xyz * B + vel * uTime - c, B) - B * 0.5 + c; float d = distance(p, cameraPosition); vec3 a = normalize(vel), s = normalize(cross(a, p - cameraPosition)); p += a * position.y * 0.62 + s * position.x * (0.0022 + d * 0.00042);
        v = vec2(position.x, position.y); vec3 l = uC; if (uNight > 0.5) l += uFlC * texture2D(uFlood, p.xz / 1024.0 + 0.5).a * 0.06; vC = vec4(l, 0.24 * smoothstep(0.8, 3.0, d) * smoothstep(30.0, 12.0, d)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: 'varying vec2 v; varying vec4 vC; void main(){ float a = vC.a * (1.0 - v.x * v.x) * smoothstep(0.0, 0.3, v.y) * smoothstep(1.0, 0.6, v.y); gl_FragColor = vec4(vC.rgb * a, a * 0.55); }' })); this.rain.frustumCulled = false; this.rain.renderOrder = 22; scene.add(this.rain);
    // splashes: a short crown where a drop lands
    const M = this.M = tier.tex === '1k' ? 120 : 420, h = quad(); this.sp = new Float32Array(M * 4).fill(-9); this.sa = new THREE.InstancedBufferAttribute(this.sp, 4); this.sa.setUsage(THREE.DynamicDrawUsage); h.setAttribute('ip', this.sa); h.instanceCount = M; this.si = 0; this.acc = 0;
    this.splash = new THREE.Mesh(h, new THREE.ShaderMaterial({ ...add, uniforms: this.u, vertexShader: `attribute vec4 ip; uniform float uTime, uNight; uniform sampler2D uFlood; uniform vec3 uFlC, uC; varying vec2 v; varying float k; varying vec3 vC; void main(){ float t = (uTime - ip.w) / 0.26; if (t < 0.0 || t > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } v = position.xy; k = t; vC = uC; if (uNight > 0.5) vC += uFlC * texture2D(uFlood, ip.xz / 1024.0 + 0.5).a * 0.10; vec4 m = viewMatrix * vec4(ip.xyz, 1.0); m.xy += vec2(position.x * (0.012 + 0.030 * t), position.y * 0.055); gl_Position = projectionMatrix * m; }`,
      fragmentShader: 'varying vec2 v; varying float k; varying vec3 vC; void main(){ float a = smoothstep(1.0, 0.0, length(vec2(v.x, v.y * 1.1 - 0.1 - k * 0.5) * vec2(1.0, 1.4))) * (1.0 - k) * 0.42; gl_FragColor = vec4(vC * a, a * 0.5); }' })); this.splash.frustumCulled = false; this.splash.renderOrder = 21; scene.add(this.splash);
    // snowflakes, blown sideways and tumbling
    const w = quad(), sn = Math.round(n * 1.5), s2 = new Float32Array(sn * 4); for (let i = 0; i < s2.length; i++) s2[i] = R(); w.setAttribute('ir', new THREE.InstancedBufferAttribute(s2, 4)); w.instanceCount = sn; this.u.uFall = { value: 0 };
    this.snow = new THREE.Mesh(w, new THREE.ShaderMaterial({ ...add, uniforms: this.u, vertexShader: `attribute vec4 ir; uniform float uTime, uFall, uNight; uniform vec2 uWind; uniform sampler2D uFlood; uniform vec3 uFlC, uC; varying vec2 v; varying vec4 vC;
      void main(){ if (ir.w > uFall) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec3 B = vec3(38.0, 19.0, 38.0), vel = vec3(uWind.x * (2.0 + 9.0 * uFall), -(1.1 + ir.w * 1.1), uWind.y * (2.0 + 9.0 * uFall)); vec3 c = cameraPosition, f = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]); c += f * 14.0;
        float ph = ir.x * 40.0; vec3 p = ir.xyz * B + vel * uTime + vec3(sin(uTime * 1.7 + ph), sin(uTime * 1.1 + ph * 2.0) * 0.4, cos(uTime * 1.4 + ph)) * 0.35; p = mod(p - c, B) - B * 0.5 + c; float d = distance(p, cameraPosition), r = 0.0075 + 0.012 * fract(ir.w * 17.0) + d * 0.0006;
        vec4 m = viewMatrix * vec4(p, 1.0); vec3 sv = (viewMatrix * vec4(vel, 0.0)).xyz; vec2 a = normalize(sv.xy + 1e-4), s = vec2(-a.y, a.x); v = vec2(position.x, position.y * 2.0 - 1.0); m.xy += a * v.y * r * (1.0 + 0.9 * uFall) + s * v.x * r;
        vec3 l = uC; if (uNight > 0.5) l += uFlC * texture2D(uFlood, p.xz / 1024.0 + 0.5).a * 0.10; vC = vec4(l, 0.80 * smoothstep(0.7, 2.6, d) * smoothstep(33.0, 14.0, d)); gl_Position = projectionMatrix * m; }`,
      fragmentShader: 'varying vec2 v; varying vec4 vC; void main(){ float a = vC.a * smoothstep(1.0, 0.25, length(v)); gl_FragColor = vec4(vC.rgb * a, a); }' })); this.snow.frustumCulled = false; this.snow.renderOrder = 22; this.snow.visible = false; scene.add(this.snow);
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(26, 30, 44), side: THREE.DoubleSide, toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.bolt.frustumCulled = false; this.bolt.visible = false; this.bolt.renderOrder = 3; scene.add(this.bolt);
  }
  set(T) { this.T = T; U.uWet.value = T.wet || 0; U.uRain.value = T.rain || 0; this.rain.visible = this.splash.visible = !!T.rain; this.snow.visible = !!T.snow; this.u.uFall.value = T.snow || 0; this.u.uC.value.setRGB(...(T.snow ? (T.base === 'night' ? [0.05, 0.06, 0.08] : [0.95, 0.98, 1.04]) : T.rainC || [0.5, 0.55, 0.62])); this.next = 3 + Math.random() * 3; this.flash = 0; this.bolt.visible = false; this.q.length = 0; }
  strike(cam) {
    const f = cam.getWorldDirection(new THREE.Vector3()), a = Math.atan2(f.z, f.x) + (Math.random() - 0.5) * 0.9, D = 700 + Math.random() * 700, o = new THREE.Vector3(cam.position.x + Math.cos(a) * D, cam.position.y - 20, cam.position.z + Math.sin(a) * D), s = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), P = [], I = [], R = Math.random;
    const run = (x, y, w, dx, end, lvl) => { let px = x, py = y; while (py > end) { const nx = px + dx * 12 + (R() - 0.5) * 26, ny = py - 9 - R() * 15, i = P.length / 3; for (const [u, v, k] of [[px, py, -1], [px, py, 1], [nx, ny, -1], [nx, ny, 1]]) { const q = o.clone().addScaledVector(s, u + k * w); q.y += v; P.push(q.x, q.y, q.z); } I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); px = nx; py = ny; if (lvl && R() < 0.13) run(px, py, w * 0.42, (R() < 0.5 ? -1 : 1) * (0.6 + R()), py - 40 - R() * 110, lvl - 1); } };
    run(0, 430, D * 0.0011, 0, 0, 2); const g = this.bolt.geometry; g.dispose(); this.bolt.geometry = new THREE.BufferGeometry(); this.bolt.geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.bolt.geometry.setIndex(I); this.bt = 0; this.bolt.visible = true; const near = D < 1000; this.q.push([near ? 0.5 : 1.5, near ? 'thunder_close' : 'thunder_far', near ? 0.9 : 0.75]);
  }
  /** Returns how bright the lightning is right now, 0..1. */
  update(dt, cam, focus) {
    const T = this.T, A = this.audio; if (!T) return 0; A.set && A.set('rain_loop', (T.rain || 0) * 0.5);
    if (T.rain && dt) { this.acc += dt * this.M * 3.2 * T.rain; while (this.acc > 1) { this.acc--; const x = focus.x + (Math.random() - 0.5) * 26, z = focus.z + (Math.random() - 0.5) * 26, i = this.si++ % this.M; this.sp.set([x, this.field.height(x, z, focus.y + 6) + 0.01, z, U.uTime.value + Math.random() * 0.05], i * 4); } this.sa.needsUpdate = true; }
    if (T.storm && dt) { this.next -= dt; if (this.next < 0) { this.next = 6 + Math.random() * 9; this.strike(cam); } }
    if (this.bolt.visible) { this.bt += dt; const t = this.bt; this.flash = t < 0.07 ? 1 : t < 0.12 ? 0.25 : t < 0.2 ? 0.85 : Math.max(0, 0.85 * Math.exp(-(t - 0.2) * 7)); this.bolt.material.opacity = clamp(this.flash * 1.2, 0, 1); if (t > 0.9) { this.bolt.visible = false; this.flash = 0; } }
    for (const e of this.q) if ((e[0] -= dt) <= 0 && !e[3]) { e[3] = 1; A.play && A.play(e[1], e[2], 0.9 + Math.random() * 0.2); } if (this.q.length && this.q.every((e) => e[3])) this.q.length = 0;
    return this.flash;
  }
}
