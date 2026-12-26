// Two screen passes: reflections on wet ground and decks, and light scattered by mist, rain and dust in the air.
import * as THREE from 'three';
import * as PP from '../../vendor/postprocessing.js';
import { U } from '../shared.js';

const LIN = 'float lin(float d){ return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }';

/** Opaque materials leave 1 - (how mirror-like the wet surface is) in alpha; this traces those pixels through the depth buffer. */
export class WetReflect extends PP.Effect {
  constructor(steps) {
    super('WetReflect', `uniform mat4 uInv, uVP; uniform vec2 uNF; uniform vec3 uCam; uniform float uT, uRn; ${LIN}
      float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + vec2(1, 1)), f.x), f.y); }
      vec3 wpos(vec2 uv, float d){ vec4 w = uInv * (vec4(uv, d, 1.0) * 2.0 - 1.0); return w.xyz / w.w; }
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
        float m = 1.0 - inputColor.a; outputColor = vec4(inputColor.rgb, 1.0); if (m < 0.02 || depth > 0.99999) return;
        vec3 P = wpos(uv, depth), V = normalize(P - uCam); float dist = distance(P, uCam);
        vec2 w = P.xz; float amp = (0.004 + 0.011 * uRn) * smoothstep(45.0, 6.0, dist); vec2 g = (vec2(vn(w * 5.3 + uT * 0.9), vn(w * 5.3 + 31.0 - uT * 0.8)) - 0.5) * 2.2 + (vec2(vn(w * 13.0 - uT * 2.0), vn(w * 13.0 + 57.0 + uT * 1.7)) - 0.5) * 1.6;
        vec3 N = normalize(vec3(amp * g.x, 1.0, amp * g.y));
        vec3 R = reflect(V, N); R.y = max(R.y, 0.015); float F = 0.03 + 0.97 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), t0 = 0.0, t = 0.0, hit = 0.0; vec2 q = uv;
        for (int i = 0; i < ${steps}; i++) { t0 = t; float a = (float(i) + 0.3 + j * 0.7) / float(${steps}); t = 0.04 + 46.0 * a * a; vec4 c = uVP * vec4(P + R * t, 1.0); if (c.w < 0.1) break; q = c.xy / c.w * 0.5 + 0.5; if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) break;
          float z = lin(readDepth(q)); if (c.w > z + 0.02 && c.w - z < 0.35 + (t - t0) * 1.6) { hit = 1.0; break; } }
        if (hit < 0.5) return;
        for (int i = 0; i < 5; i++) { float h = (t0 + t) * 0.5; vec4 c = uVP * vec4(P + R * h, 1.0); q = c.xy / c.w * 0.5 + 0.5; if (c.w > lin(readDepth(q)) + 0.01) t = h; else t0 = h; }
        vec2 e = smoothstep(vec2(0.0), vec2(0.07), q) * smoothstep(vec2(0.0), vec2(0.07), 1.0 - q); vec2 b = vec2(0.0, 0.0012 + t * 0.00022);
        vec3 r = min((texture2D(inputBuffer, q).rgb * 2.0 + texture2D(inputBuffer, q + b).rgb + texture2D(inputBuffer, q - b).rgb) * 0.25, vec3(14.0));
        outputColor.rgb = mix(inputColor.rgb, r * (0.35 + 0.65 * F), clamp(F * 2.3, 0.0, 0.94) * m * e.x * e.y * smoothstep(46.0, 30.0, t)); }`,
      { attributes: PP.EffectAttribute.DEPTH | PP.EffectAttribute.CONVOLUTION, uniforms: new Map([['uInv', new THREE.Uniform(new THREE.Matrix4())], ['uVP', new THREE.Uniform(new THREE.Matrix4())], ['uNF', new THREE.Uniform(new THREE.Vector2())], ['uCam', new THREE.Uniform(new THREE.Vector3())], ['uT', new THREE.Uniform(0)], ['uRn', new THREE.Uniform(0)]]) });
  }
  frame(cam) { const u = this.uniforms, m = u.get('uVP').value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); u.get('uInv').value.copy(m).invert(); u.get('uNF').value.set(cam.near, cam.far); u.get('uCam').value.copy(cam.position); u.get('uT').value = U.uTime.value % 1000; u.get('uRn').value = U.uRain.value; }
}

const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
/** Marches from the eye through a thin layer of lit air at half size, blurs that, and lays it over the picture. */
export class AirPass extends PP.Pass {
  constructor(steps) {
    super('AirPass'); this.needsDepthTexture = true; const o = { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; this.a = new THREE.WebGLRenderTarget(1, 1, o); this.b = this.a.clone();
    const base = { depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VS, blending: THREE.NoBlending };
    this.u = { tD: { value: null }, uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSh: { value: U.uVS.value }, uSM: { value: new THREE.Matrix4() }, uShOn: { value: 0 }, uDen: { value: 0 }, uTop: { value: 6 }, uBase: { value: 0 }, uSunC: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uFr: { value: 0 }, uFar: { value: 80 }, uTime: U.uTime, uSunDir: U.uSunDir, uVS: U.uVS, uVM: U.uVM, uVOn: U.uVOn, uNight: U.uNight, uFlood: U.uFlood, uFlC: U.uFlC, uWind: U.uWind };
    this.march = new THREE.ShaderMaterial({ ...base, uniforms: this.u, fragmentShader: `precision highp sampler2DShadow; varying vec2 vUv; uniform highp sampler2D tD; uniform sampler2D uFlood; uniform sampler2DShadow uSh, uVS; uniform mat4 uInv, uSM, uVM; uniform vec3 uCam, uSunDir, uSunC, uAmb, uFlC; uniform vec2 uWind; uniform float uShOn, uVOn, uDen, uTop, uBase, uFr, uFar, uNight, uTime;
      float h1(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(0.0, 1.0); return mix(mix(mix(h1(i), h1(i + e.yxx), f.x), mix(h1(i + e.xyx), h1(i + e.yyx), f.x), f.y), mix(mix(h1(i + e.xxy), h1(i + e.yxy), f.x), mix(h1(i + e.xyy), h1(i + e.yyy), f.x), f.y), f.z); }
      float inside(vec3 p){ return step(0.002, p.x) * step(p.x, 0.998) * step(0.002, p.y) * step(p.y, 0.998) * step(p.z, 1.0); }
      float sun(vec3 w){ float v = 1.0; if (uShOn > 0.5) { vec4 s = uSM * vec4(w, 1.0); vec3 p = s.xyz / s.w; if (inside(p) > 0.5) v = texture(uSh, p); } if (uVOn > 0.5) { vec3 p = (uVM * vec4(w, 1.0)).xyz; if (inside(p) > 0.5) v = min(v, texture(uVS, p)); } return v; }
      void main(){ float d = texture2D(tD, vUv).r; vec4 w = uInv * (vec4(vUv, d, 1.0) * 2.0 - 1.0); w /= w.w; vec3 r = w.xyz - uCam; float L = min(length(r), uFar); r = normalize(r);
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uFr * 5.588238, vec2(0.06711056, 0.00583715)))), ds = L / float(${steps}), T = 1.0; vec3 S = vec3(0.0);
        float c = dot(r, uSunDir), g = 0.62, ph = 0.35 + (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.42;
        for (int i = 0; i < ${steps}; i++) { vec3 p = uCam + r * ds * (float(i) + j); float h = p.y - uBase, k = exp(-max(h, 0.0) / uTop); vec3 q = p; q.xz -= uWind * uTime * 0.9; k *= 0.35 + 1.3 * n3(q * vec3(0.16, 0.30, 0.16)); float s = uDen * k * smoothstep(7.0, 30.0, ds * (float(i) + j)); if (s < 1e-5) continue;
          vec3 l = uAmb; if (uNight > 0.5) { vec4 F = texture2D(uFlood, p.xz / 1024.0 + 0.5); l += uFlC * F.a * 0.020; } else l += uSunC * sun(p) * ph;
          float a = exp(-s * ds); S += l * T * (1.0 - a); T *= a; }
        gl_FragColor = vec4(S, T); }` });
    this.blur = new THREE.ShaderMaterial({ ...base, uniforms: { t: { value: null }, tD: this.u.tD, uD: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2() } }, fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform highp sampler2D tD; uniform vec2 uD, uNF; ${LIN}
      void main(){ float z = lin(texture2D(tD, vUv).r), n = 0.0; vec4 s = vec4(0.0); for (int i = -4; i <= 4; i++) { vec2 q = vUv + uD * float(i) * 1.35; float k = exp(-float(i * i) * 0.09) * exp(-abs(lin(texture2D(tD, q).r) - z) / (0.12 + z * 0.06)); s += texture2D(t, q) * k; n += k; } gl_FragColor = s / n; }` });
    this.mix = new THREE.ShaderMaterial({ ...base, uniforms: { tC: { value: null }, tA: { value: null } }, fragmentShader: 'varying vec2 vUv; uniform sampler2D tC, tA; void main(){ vec4 c = texture2D(tC, vUv), a = texture2D(tA, vUv); gl_FragColor = vec4(c.rgb * a.a + a.rgb, c.a); }' });
    this.fullscreenMaterial = this.march;
  }
  setDepthTexture(t) { this.u.tD.value = t; }
  setSize(w, h) { const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1); this.a.setSize(W, H); this.b.setSize(W, H); this.px = [1 / W, 1 / H]; }
  /** T: the time of day, sun: the light whose shadow map cuts the beams, y: ground level by the bike */
  frame(cam, T, sun, y, boost = 0) {
    const u = this.u, a = T.air; this.enabled = !!a && !this.off; if (!this.enabled) return; u.uInv.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); u.uCam.value.copy(cam.position); u.uDen.value = a.den; u.uTop.value = a.top; u.uFar.value = a.far; u.uBase.value = this.y = this.y === undefined || Math.abs(this.y - y) > 8 ? y : this.y + (y - this.y) * 0.03; u.uSunC.value.setRGB(...a.sun); u.uAmb.value.setRGB(...a.amb).multiplyScalar(1 + boost * 5); u.uFr.value = (u.uFr.value + 1) % 32;
    const m = sun.shadow.map, d = m && m.depthTexture; u.uShOn.value = d ? 1 : 0; u.uSh.value = d || U.uVS.value; u.uSM.value.copy(sun.shadow.matrix); this.blur.uniforms.uNF.value.set(cam.near, cam.far);
  }
  render(r, input, output) {
    const go = (m, t) => { this.fullscreenMaterial = m; r.setRenderTarget(t); r.render(this.scene, this.camera); }, B = this.blur.uniforms;
    go(this.march, this.a); B.t.value = this.a.texture; B.uD.value.set(this.px[0], 0); go(this.blur, this.b); B.t.value = this.b.texture; B.uD.value.set(0, this.px[1]); go(this.blur, this.a);
    this.mix.uniforms.tC.value = input.texture; this.mix.uniforms.tA.value = this.a.texture; go(this.mix, this.renderToScreen ? null : output);
  }
}
