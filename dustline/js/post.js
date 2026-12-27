// Post chain: AO, camera motion blur that keeps the bike sharp, depth of field, bloom, filmic grade.
import * as THREE from 'three';
import * as PP from '../vendor/postprocessing.js';
import { N8AOPostPass } from '../vendor/N8AO.js';
import { U } from './shared.js';

class MotionBlur extends PP.Effect {
  constructor(cam) {
    super('MotionBlur', `uniform mat4 uInv, uPrev; uniform float uAmt; uniform vec4 uKeep; uniform vec2 uKeepR;
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
        vec4 c = vec4(uv, depth, 1.0) * 2.0 - 1.0; vec4 w = uInv * c; w /= w.w; vec4 p = uPrev * w; vec2 v = (uv - (p.xy / p.w * 0.5 + 0.5)) * uAmt; float l = length(v); v *= 0.013 / (0.013 + l);
        float keep = smoothstep(uKeepR.x, uKeepR.y, distance(w.xyz, uKeep.xyz)); v *= keep; if (dot(v, v) < 4e-7) { outputColor = inputColor; return; }
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; vec3 a = inputColor.rgb; float n = 1.0;
        for (int i = 0; i < 9; i++) { vec2 q = uv + v * ((float(i) + j) / 9.0 - 0.5); float d = readDepth(q); vec4 e = uInv * (vec4(q, d, 1.0) * 2.0 - 1.0); e /= e.w; float k = smoothstep(uKeepR.x, uKeepR.y, distance(e.xyz, uKeep.xyz)); a += min(texture2D(inputBuffer, q).rgb, vec3(12.0)) * k; n += k; }
        outputColor = vec4(a / n, inputColor.a); }`,
      { attributes: PP.EffectAttribute.DEPTH | PP.EffectAttribute.CONVOLUTION, uniforms: new Map([['uInv', new THREE.Uniform(new THREE.Matrix4())], ['uPrev', new THREE.Uniform(new THREE.Matrix4())], ['uAmt', new THREE.Uniform(0.5)], ['uKeep', new THREE.Uniform(new THREE.Vector4())], ['uKeepR', new THREE.Uniform(new THREE.Vector2(1.6, 4.5))]]) });
    this.cam = cam; this.pv = new THREE.Matrix4(); this.first = true;
  }
  frame(dt, keep, on) { const u = this.uniforms, c = this.cam, m = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (this.first) { this.pv.copy(m); this.first = false; } u.get('uPrev').value.copy(this.pv); u.get('uInv').value.copy(m).invert(); u.get('uAmt').value = on ? Math.min(0.30 * (this.k || 1) * (1 / 60) / Math.max(dt, 1 / 240) * 1.0, 1.0) : 0; u.get('uKeep').value.set(keep.x, keep.y, keep.z, 1); this.pv.copy(m); }
  cut() { this.first = true; }
}
class Grade extends PP.Effect {
  constructor(tier, flare = '1.0') {
    super('Grade', `uniform float uDrops, uDT, uTimeG, uSlow, uFlash, uExp, uWarm, uAsp; uniform vec3 uSunP, uShaft; uniform vec4 uHeat;
      // hot air over the ground bends distant things a little; only far pixels near the horizon move
      vec2 h22(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
      void mainUv(inout vec2 uv){ if (uDrops > 0.0) { // a few drops on the lens, each bending the picture like a small ball
          for (int k = 0; k < 2; k++) { float s = k == 0 ? 7.0 : 13.0; vec2 p = uv * vec2(uAsp, 1.0) * s, c = floor(p), r = h22(c + float(k) * 41.0); float T = uDT * (0.10 + 0.08 * r.x) + r.y * 7.0, n = floor(T), f = fract(T); r = h22(c + n * 17.0 + float(k) * 41.0); if (r.x > uDrops * 0.20) continue; vec2 o = p - c - 0.5 - (h22(c + n * 3.0 + 9.0) - 0.5) * 0.5; float R = (0.09 + 0.12 * r.y) * smoothstep(0.0, 0.03, f) * smoothstep(1.0, 0.55, f), l = length(o * vec2(1.0, 0.88)); if (l < R) { float z = l / R; uv -= o / s * (1.6 * z * z) * smoothstep(1.0, 0.8, z) / vec2(uAsp, 1.0); } } }
        if (uHeat.x <= 0.0) return; float band = exp(-abs(uv.y - uHeat.y) * 13.0); if (band < 0.05) return; float z = readDepth(uv), dist = uHeat.w / max(1.0 - z, 1e-6); float k = band * smoothstep(45.0, 220.0, dist); if (k < 0.01) return;
        float t = uHeat.z; vec2 o = vec2(sin(uv.y * 310.0 - t * 5.1 + sin(uv.x * 37.0 + t)) + 0.6 * sin(uv.y * 523.0 - t * 8.3 + uv.x * 61.0), 0.7 * sin(uv.y * 190.0 - t * 6.7 + uv.x * 83.0)) * uHeat.x * k; vec2 q = uv + o; if (uHeat.w / max(1.0 - readDepth(q), 1e-6) > 45.0) uv = q; }
      float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 RRT(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
      vec3 aces(vec3 c){ const mat3 I = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), O = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); return clamp(O * RRT(I * c), 0.0, 1.0); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
        vec3 c = max(inputColor.rgb, 0.0); vec2 d = uv - 0.5; float n = hh(gl_FragCoord.xy + fract(uTimeG) * 917.0);
        #if SHAFTS > 0
        if (uSunP.z > 0.0) { // light shafts through dust plus a restrained lens response
          vec2 st = (uSunP.xy - uv) * 0.72 / float(SHAFTS), q = uv + st * n; float s = 0.0; for (int i = 0; i < SHAFTS; i++) { float k = 1.0 - float(i) / float(SHAFTS); if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) s += step(0.99999, readDepth(q)) * k; q += st; }
          s /= float(SHAFTS) * 0.5; vec2 e = (uv - uSunP.xy) * vec2(uAsp, 1.0); float r = length(e); float fall = exp(-r * 2.3); c += uShaft * s * fall * uSunP.z * 0.40;
          float vis = 0.0; for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; vec2 u = clamp(uSunP.xy + vec2(cos(a), sin(a)) * vec2(0.010 / uAsp, 0.010), 0.001, 0.999); vis += step(0.99999, readDepth(u)); } vis *= 0.125 * uSunP.z;
          vec2 g = -d * vec2(uAsp, 1.0), sp = (uSunP.xy - 0.5) * vec2(uAsp, 1.0); float gh = smoothstep(0.060, 0.045, length(g - sp * 0.42)) * 0.030 + smoothstep(0.110, 0.085, length(g - sp * 0.85)) * 0.016 + smoothstep(0.024, 0.016, length(g + sp * 0.30)) * 0.045; gh *= float(FLARE);
          float str = exp(-abs(e.y) * 90.0) * exp(-abs(e.x) * 3.2) * 0.07; c += vis * (uShaft * (gh * vec3(0.5, 0.9, 1.2) + str) + uShaft * 0.10 * exp(-r * 9.0)); }
        #endif
        c *= uExp; c.g += max(0.0, c.b - max(c.r, c.g)) * 0.16; c.r *= 1.0 - 0.35 * clamp((c.b - c.r) / (c.b + 0.05), 0.0, 1.0); d.x *= 1.2; c *= 1.0 - smoothstep(0.30, 1.0, length(d)) * 0.38;
        c = aces(c * 1.55); float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(g), c, 1.10 - uSlow * 0.22);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.22); c += vec3(0.012, 0.004, -0.010) * uWarm * smoothstep(0.25, 0.9, g) + vec3(-0.006, 0.001, 0.010) * smoothstep(0.38, 0.0, g);
        c += (n - 0.5) * 0.011 * (1.0 - g * 0.6); c = mix(c, vec3(1.0), uFlash); outputColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
      { attributes: PP.EffectAttribute.DEPTH, defines: new Map([['SHAFTS', tier.fine ? '20' : tier.blur ? '10' : '0'], ['FLARE', flare]]), uniforms: new Map([['uDrops', new THREE.Uniform(0)], ['uDT', new THREE.Uniform(0)], ['uTimeG', new THREE.Uniform(0)], ['uSlow', new THREE.Uniform(0)], ['uFlash', new THREE.Uniform(0)], ['uExp', new THREE.Uniform(1)], ['uWarm', new THREE.Uniform(1)], ['uAsp', new THREE.Uniform(1.78)], ['uSunP', new THREE.Uniform(new THREE.Vector3())], ['uShaft', new THREE.Uniform(new THREE.Vector3())], ['uHeat', new THREE.Uniform(new THREE.Vector4())]]) });
  }
}
export class Post {
  constructor(r, scene, cam, tier, x) {
    this.r = r; this.tier = tier; this.cam = cam; const C = this.c = new PP.EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: tier.msaa });
    C.addPass(new PP.RenderPass(scene, cam));
    if (x && tier.blur) { this.wet = new x.WetReflect(tier.fine ? 30 : 16); this.wetPass = new PP.EffectPass(cam, this.wet); C.addPass(this.wetPass); U.uMirror.value = 1; }
    if (tier.ao) { const s = r.getDrawingBufferSize(new THREE.Vector2()); const a = this.ao = new N8AOPostPass(scene, cam, s.x, s.y); Object.assign(a.configuration, { aoRadius: 0.7, distanceFalloff: 0.6, intensity: 2.2, gammaCorrection: false, halfRes: tier.tex !== '4k', depthAwareUpsampling: true }); a.configuration.color = new THREE.Color(0.06, 0.03, 0.02); a.setQualityMode(tier.tex === '4k' ? 'High' : 'Medium'); C.addPass(a); }
    if (x && tier.fine) C.addPass(this.air = new x.AirPass(tier.tex === '4k' ? 28 : 18));
    this.dof = new PP.DepthOfFieldEffect(cam, { focusDistance: 5, focusRange: 3, bokehScale: 3.2, resolutionScale: 0.6 }); this.dofPass = new PP.EffectPass(cam, this.dof); this.dofPass.enabled = false; C.addPass(this.dofPass);
    this.mb = new MotionBlur(cam); this.mbPass = new PP.EffectPass(cam, this.mb); this.mbPass.enabled = tier.blur; C.addPass(this.mbPass);
    this.bloom = new PP.BloomEffect({ intensity: 0.42, luminanceThreshold: 2.6, luminanceSmoothing: 1.6, mipmapBlur: true, radius: 0.72 }); this.grade = new Grade(tier, x ? '0.0' : '1.0');
    const last = [this.bloom, this.grade]; C.addPass(new PP.EffectPass(cam, ...last));
    C.addPass(new PP.EffectPass(cam, tier.fine ? new PP.SMAAEffect({ preset: PP.SMAAPreset.HIGH }) : new PP.FXAAEffect()));
  }
  size(w, h) { this.c.setSize(w, h); }
  focus(d, range, bokeh) { this.dofPass.enabled = bokeh > 0; if (bokeh > 0) { this.dof.cocMaterial.focusDistance = d; this.dof.cocMaterial.focusRange = range; this.dof.bokehScale = bokeh; } }
  render(dt, keep, o) { const g = this.grade.uniforms; if (this.wet) { this.wetPass.enabled = U.uWet.value > 0; if (this.wetPass.enabled) this.wet.frame(this.cam); } g.get('uDrops').value = this.tier.blur ? o.drops || 0 : 0; g.get('uDT').value = U.uTime.value % 500; g.get('uTimeG').value = (g.get('uTimeG').value + 0.137) % 1; g.get('uSlow').value = o.slow; g.get('uFlash').value = o.flash; g.get('uExp').value = o.exposure; g.get('uAsp').value = this.cam.aspect; { const s = o.sun.clone().multiplyScalar(5000).add(this.cam.position).project(this.cam), f = this.cam.getWorldDirection(new THREE.Vector3()).dot(o.sun); const e = Math.max(Math.abs(s.x), Math.abs(s.y)); g.get('uSunP').value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, f > 0.05 ? Math.max(0, Math.min(1, (1.5 - e) / 0.5)) : 0); g.get('uShaft').value.fromArray(o.shaft); g.get('uWarm').value = o.warm; } { const f = this.cam.getWorldDirection(new THREE.Vector3()), l = Math.hypot(f.x, f.z) || 1, h = new THREE.Vector3(f.x / l * 1000, -14, f.z / l * 1000).add(this.cam.position).project(this.cam), on = o.heat && this.tier.blur && l > 0.5; this.ht = ((this.ht || 0) + dt) % 600; g.get('uHeat').value.set(on ? o.heat : 0, h.y * 0.5 + 0.5, this.ht, this.cam.near); } this.mb.frame(dt, keep, o.blur); this.c.render(dt); }
  dispose() { this.c.dispose(); }
}
