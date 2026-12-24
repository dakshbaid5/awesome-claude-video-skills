// Post chain: AO, camera motion blur that keeps the bike sharp, depth of field, bloom, filmic grade.
import * as THREE from 'three';
import * as PP from '../vendor/postprocessing.js';
import { N8AOPostPass } from '../vendor/N8AO.js';

class MotionBlur extends PP.Effect {
  constructor(cam) {
    super('MotionBlur', `uniform mat4 uInv, uPrev; uniform float uAmt; uniform vec4 uKeep; uniform vec2 uKeepR;
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
        vec4 c = vec4(uv, depth, 1.0) * 2.0 - 1.0; vec4 w = uInv * c; w /= w.w; vec4 p = uPrev * w; vec2 v = (uv - (p.xy / p.w * 0.5 + 0.5)) * uAmt; float l = length(v); if (l > 0.045) v *= 0.045 / l;
        float keep = smoothstep(uKeepR.x, uKeepR.y, distance(w.xyz, uKeep.xyz)); v *= keep; if (dot(v, v) < 4e-7) { outputColor = inputColor; return; }
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5; vec3 a = inputColor.rgb; float n = 1.0;
        for (int i = 0; i < 9; i++) { vec2 q = uv + v * ((float(i) + j) / 9.0 - 0.5); float d = readDepth(q); vec4 e = uInv * (vec4(q, d, 1.0) * 2.0 - 1.0); e /= e.w; float k = smoothstep(uKeepR.x, uKeepR.y, distance(e.xyz, uKeep.xyz)); a += min(texture2D(inputBuffer, q).rgb, vec3(12.0)) * k; n += k; }
        outputColor = vec4(a / n, inputColor.a); }`,
      { attributes: PP.EffectAttribute.DEPTH | PP.EffectAttribute.CONVOLUTION, uniforms: new Map([['uInv', new THREE.Uniform(new THREE.Matrix4())], ['uPrev', new THREE.Uniform(new THREE.Matrix4())], ['uAmt', new THREE.Uniform(0.5)], ['uKeep', new THREE.Uniform(new THREE.Vector4())], ['uKeepR', new THREE.Uniform(new THREE.Vector2(1.35, 2.3))]]) });
    this.cam = cam; this.pv = new THREE.Matrix4(); this.first = true;
  }
  frame(dt, keep, on) { const u = this.uniforms, c = this.cam, m = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (this.first) { this.pv.copy(m); this.first = false; } u.get('uPrev').value.copy(this.pv); u.get('uInv').value.copy(m).invert(); u.get('uAmt').value = on ? Math.min(0.62 * (1 / 60) / Math.max(dt, 1 / 240) * 1.0, 1.0) : 0; u.get('uKeep').value.set(keep.x, keep.y, keep.z, 1); this.pv.copy(m); }
  cut() { this.first = true; }
}
class Grade extends PP.Effect {
  constructor() {
    super('Grade', `uniform float uTimeG, uSlow, uFlash; uniform float uExp;
      float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 hable(vec3 x){ // filmic curve with a long shoulder, per-channel mixed with luminance to hold hue
        const float A=0.22,B=0.30,C=0.10,D=0.20,E=0.01,F=0.30; return ((x*(A*x+C*B)+D*E)/(x*(A*x+B)+D*F))-E/F; }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec3 c = max(inputColor.rgb, 0.0) * uExp; vec2 d = uv - 0.5; d.x *= 1.25; c *= 1.0 - smoothstep(0.32, 1.05, length(d)) * 0.42;
        const float W = 9.0; vec3 w = hable(vec3(W)); vec3 a = hable(c * 1.9) / w; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); float lt = hable(vec3(l * 1.9)).x / w.x; vec3 b = c / max(l, 1e-4) * lt; c = mix(a, min(b, 1.0), 0.28);
        c = clamp(c, 0.0, 1.0); c = pow(c, vec3(1.06)); float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(g), c, 1.08 - uSlow * 0.25);
        c += (vec3(0.010, 0.004, -0.008) * smoothstep(0.3, 0.9, g) + vec3(-0.004, 0.0, 0.007) * smoothstep(0.35, 0.0, g));
        float n = hh(gl_FragCoord.xy + fract(uTimeG) * 917.0) - 0.5; c += n * 0.016 * (1.0 - g * 0.6); c = mix(c, vec3(1.0), uFlash); outputColor = vec4(clamp(c, 0.0, 1.0), 1.0); }`,
      { uniforms: new Map([['uTimeG', new THREE.Uniform(0)], ['uSlow', new THREE.Uniform(0)], ['uFlash', new THREE.Uniform(0)], ['uExp', new THREE.Uniform(1)]]) });
  }
}
export class Post {
  constructor(r, scene, cam, tier) {
    this.r = r; this.tier = tier; this.cam = cam; const C = this.c = new PP.EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: tier.msaa });
    C.addPass(new PP.RenderPass(scene, cam));
    if (tier.ao) { const s = r.getDrawingBufferSize(new THREE.Vector2()); const a = this.ao = new N8AOPostPass(scene, cam, s.x, s.y); Object.assign(a.configuration, { aoRadius: 0.9, distanceFalloff: 0.8, intensity: 2.6, gammaCorrection: false, halfRes: tier.tex !== '4k', depthAwareUpsampling: true }); a.configuration.color = new THREE.Color(0.06, 0.03, 0.02); a.setQualityMode(tier.tex === '4k' ? 'High' : 'Medium'); C.addPass(a); }
    this.dof = new PP.DepthOfFieldEffect(cam, { focusDistance: 5, focusRange: 3, bokehScale: 3.2, resolutionScale: 0.6 }); this.dofPass = new PP.EffectPass(cam, this.dof); this.dofPass.enabled = false; C.addPass(this.dofPass);
    this.mb = new MotionBlur(cam); this.mbPass = new PP.EffectPass(cam, this.mb); this.mbPass.enabled = tier.blur; C.addPass(this.mbPass);
    this.bloom = new PP.BloomEffect({ intensity: 0.55, luminanceThreshold: 2.4, luminanceSmoothing: 1.2, mipmapBlur: true, radius: 0.72 }); this.grade = new Grade();
    const last = [this.bloom, this.grade]; C.addPass(new PP.EffectPass(cam, ...last));
    if (!tier.msaa) C.addPass(new PP.EffectPass(cam, new PP.FXAAEffect()));
  }
  size(w, h) { this.c.setSize(w, h); }
  focus(d, range, bokeh) { this.dofPass.enabled = bokeh > 0; if (bokeh > 0) { this.dof.cocMaterial.focusDistance = d; this.dof.cocMaterial.focusRange = range; this.dof.bokehScale = bokeh; } }
  render(dt, keep, o) { const g = this.grade.uniforms; g.get('uTimeG').value = (g.get('uTimeG').value + 0.137) % 1; g.get('uSlow').value = o.slow; g.get('uFlash').value = o.flash; g.get('uExp').value = o.exposure; this.mb.frame(dt, keep, o.blur); this.c.render(dt); }
  dispose() { this.c.dispose(); }
}
