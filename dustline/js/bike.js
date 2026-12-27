// The motorcycle: materials, moving parts (fork, swingarm, linkage shock with a real coil, chain, wheels, bars).
import * as THREE from 'three';
import { U, patch, texture, geometries, damp, clamp } from './shared.js';
import { SPEC } from './physics.js';

const PIV = { body: [0, 0, 0], steer: [0, 1.093, 0.277], forkLower: [0, 0.339, 0.740], fwheel: [0, 0.339, 0.740], swing: [0, 0.465, -0.174], rwheel: [0, 0.330, -0.740] };
const ARM = Math.hypot(0.465 - 0.330, 0.740 - 0.174), ANG0 = Math.asin((0.330 - 0.465) / ARM);
const SHOCK = { top: new THREE.Vector3(0, 0.800, -0.212), bot: new THREE.Vector3(0, 0.503, -0.279) };
const CH = { x: 0.066, f: [0.487, -0.150], rf: 0.030, rr: 0.1035, pitch: 0.0159 };

export const dirtU = { uDust: { value: 0.25 }, uDustCol: { value: new THREE.Color(0.46, 0.245, 0.135) }, uSunVis: { value: 1 } };
const DUST_HEAD = /* glsl */`
uniform float uDust; uniform vec3 uDustCol; varying vec3 vOP; varying vec3 vON;
float dh3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dn3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(mix(mix(dh3(i),dh3(i+vec3(1,0,0)),f.x),mix(dh3(i+vec3(0,1,0)),dh3(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh3(i+vec3(0,0,1)),dh3(i+vec3(1,0,1)),f.x),mix(dh3(i+vec3(0,1,1)),dh3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float gDust = 0.0;
float dustAt(float base){ float n = dn3(vOP * 9.0) * 0.5 + dn3(vOP * 31.0) * 0.32 + dn3(vOP * 120.0) * 0.18;
  float low = smoothstep(1.0, 0.15, vOP.y), up = max(vON.y, 0.0);
  return clamp(smoothstep(0.62, 0.20, n - (low * 0.42 + up * 0.20 + base) * uDust * 1.25 + 0.20 * (1.0 - uDust)), 0.0, 1.0) * min(1.0, uDust * 1.6 + base); }
`;
/** Paint schemes: every blue and neon part is un-mixed from the finished textures and repainted, so shading, seams, wear and print edges stay. */
export const paint = { bike: { uPA: { value: new THREE.Color(0x0a36cf) }, uPB: { value: new THREE.Color(0xd4ff12) }, uPC: { value: new THREE.Color(0x0a36cf) }, uPP: { value: 0 } }, kit: { uPA: { value: new THREE.Color(0x0a36cf) }, uPB: { value: new THREE.Color(0xd4ff12) }, uPC: { value: new THREE.Color(0x0a36cf) }, uPP: { value: 0 } } };
/** A second colour laid over the main one: 1 slashes, 2 camouflage, 3 fade, 4 honeycomb, 5 shards, 6 contour lines. */
const PATTERN = /* glsl */`uniform vec3 uPA, uPB, uPC; uniform float uPP;
float edge(float x){ float w = max(fwidth(x), 1e-4); return smoothstep(-w, w, x); }
float pattern(vec3 p){ if (uPP < 0.5) return 0.0; vec2 q = abs(vON.x) > 0.5 ? p.zy : abs(vON.y) > 0.7 ? p.zx : vec2(p.x + p.z * 0.4, p.y);
  if (uPP < 1.5) { float t = (q.x + q.y * 0.6) * 7.0, f = abs(fract(t) - 0.5); float w = max(fwidth(t), 1e-4); return mix(smoothstep(-w, w, 0.21 - f), 0.42, smoothstep(0.35, 0.9, w)); }
  if (uPP < 2.5) return edge(dn3(p * 11.0) * 0.62 + dn3(p * 27.0 + 7.0) * 0.38 - 0.52);
  if (uPP < 3.5) return smoothstep(1.25, 0.62, p.y + p.z * 0.22);
  if (uPP < 4.5) { vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, u = q * 24.0, a = mod(u, r) - h, b = mod(u - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b; g = abs(g); float d = max(dot(g, normalize(r)), g.x), w = max(fwidth(u.x) + fwidth(u.y), 1e-3); return mix(smoothstep(0.415 - w, 0.415 + w, d), 0.3, smoothstep(0.3, 0.9, w)); }
  if (uPP < 5.5) { vec2 u = vec2(q.x * 7.0 + q.y * 5.0, q.y * 9.0 - q.x * 2.0), i = floor(u), f = u - i; return step(0.55, dh3(vec3(i, f.x > f.y ? 3.0 : 9.0) + 0.37)); }
  float t = dn3(p * 5.0) * 9.0, w = max(fwidth(t), 1e-4); return mix(smoothstep(-w, w, 0.11 - abs(fract(t) - 0.5)), 0.22, smoothstep(0.3, 0.8, w)); }`;
const PAINT = `{ vec3 c = diffuseColor.rgb; float ka = clamp((c.b - max(c.r, c.g)) / 0.585, 0.0, 1.6); ka *= smoothstep(0.004, 0.02, ka); float kb = clamp((min(c.r, c.g) - c.b) / 0.652, 0.0, 1.5) * smoothstep(1.02, 1.18, c.g / max(c.r, 1e-4)); c = max(c - ka * vec3(0.003, 0.037, 0.623) - kb * vec3(0.658, 1.0, 0.006), 0.0) + ka * mix(uPA, uPC, pattern(vOP)) + kb * uPB; diffuseColor.rgb = c; }`;
/** Add dust, vertex AO and one sun-visibility value for the whole object. */
export function dusty(mat, { base = 0, key = 'bike', head = '', color = '', offset = [0, 0, 0], ao = true, dirt = dirtU, tint = null } = {}) {
  mat.vertexColors = ao;
  return patch(mat, {
    baked: 'none', sunVis: true, key: 'dusty' + key + (tint ? 'P' : ''), uniforms: { ...dirt, ...tint, uOff: { value: new THREE.Vector3(...offset) } },
    vHead: 'varying vec3 vOP; varying vec3 vON; uniform vec3 uOff;', vMain: 'vOP = position + uOff; vON = normal;',
    fHead: DUST_HEAD + (tint ? PATTERN : '') + head,
    fMap: `#include <map_fragment>\n${tint ? PAINT : ''}\n${color}\n`,
    fRough: `float roughnessFactor = roughness;\n#ifdef USE_ROUGHNESSMAP\n roughnessFactor *= texture2D(roughnessMap, vRoughnessMapUv).g;\n#endif\n gDust = dustAt(${base.toFixed(2)}); roughnessFactor = mix(roughnessFactor, 0.95, gDust);`,
    fMetal: 'float metalnessFactor = metalness * (1.0 - gDust); diffuseColor.rgb = mix(diffuseColor.rgb, uDustCol * (0.75 + 0.5 * dn3(vOP * 60.0)), gDust * 0.92);',
  });
}

export class BikeModel {
  constructor(scene, tier, team = null) {
    this.team = team; this.dirt = team ? { uDust: { value: 0.3 }, uDustCol: dirtU.uDustCol, uSunVis: { value: 1 } } : dirtU;
    this.root = new THREE.Group(); this.tier = tier; scene.add(this.root); this.g = {};
    for (const k in PIV) this.g[k] = new THREE.Group();
    const G = this.g; this.root.add(G.body, G.steer, G.swing);
    this.steerTilt = new THREE.Group(); // axis frame of the steering head
    G.steer.position.fromArray(PIV.steer); G.swing.position.fromArray(PIV.swing);
    const rel = (a, b) => new THREE.Vector3(...PIV[a]).sub(new THREE.Vector3(...PIV[b]));
    this.fork0 = rel('forkLower', 'steer'); G.forkLower.position.copy(this.fork0); G.steer.add(G.forkLower); G.forkLower.add(G.fwheel);
    G.rwheel.position.copy(rel('rwheel', 'swing')); G.swing.add(G.rwheel);
    this.axis = new THREE.Vector3(...SPEC.front.ax).normalize(); this.vis = { f: 0, r: 0, steer: 0 }; this.chainPhase = 0;
  }
  async load() {
    const k = this.tier.tex === '1k' ? '2k' : this.tier.tex === '4k' ? '4k' : '2k';
    const [geo, liv, md, mn] = await Promise.all([BikeModel.geo ||= geometries('bike.glb'), texture(this.team ? `livery_${this.team.id}.webp` : `livery_${k}.webp`, { srgb: true, aniso: 16 }), texture('metal_n.webp', { repeat: true }), texture('rust_n.webp', { repeat: true })]);
    const P = (o) => new THREE.MeshPhysicalMaterial(o);
    const S = (o) => new THREE.MeshStandardMaterial(o);
    const defs = {
      plastic: [() => P({ map: liv, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.16, specularIntensity: 1, side: THREE.DoubleSide }), 0],
      blackplastic: [() => S({ color: 0x0b0c0e, roughness: 0.62 }), 0.02], blackmetal: [() => S({ color: 0x15171b, roughness: 0.36, metalness: 0.75 }), 0.02],
      alu: [() => S({ color: 0xb4b8bd, roughness: 0.36, metalness: 1 }), 0.02], chrome: [() => S({ color: 0xc9ccd1, roughness: 0.17, metalness: 1 }), 0],
      gold: [() => S({ color: 0xd9a33c, roughness: 0.24, metalness: 1 }), 0], tank: [() => S({ color: 0xd8d8d0, roughness: 0.5 }), 0.02],
      rim: [() => S({ color: this.team ? this.team.paint : 0x0c3bd6, roughness: 0.3, metalness: 0.85 }), 0.02], rubber: [() => S({ color: 0x17171a, roughness: 0.86 }), 0.18],
    };
    const mats = {}; this.mats = mats;
    for (const grp in geo) {
      if (!PIV[grp]) continue; const [x, y, z] = PIV[grp];
      for (const { geo: g, mat } of geo[grp]) {
        const id = grp + mat, wheel = grp.endsWith('wheel');
        const [mk, base] = defs[mat] || defs.blackplastic;
        const m = mats[id] ||= dusty(mk(), { base: wheel && mat === 'rubber' ? 0.34 : base, offset: PIV[grp], dirt: this.dirt, tint: this.team ? null : paint.bike, key: mat === 'plastic' ? 'pl' : 'st' });
        if (!g.userData.home) { g.userData.home = true; g.setAttribute('color', g.attributes.color || g.attributes.color_0); g.translate(-x, -y, -z); }
        const me = new THREE.Mesh(g, m); me.castShadow = me.receiveShadow = true; this.g[grp].add(me);
      }
    }
    // grips: hand targets, relative to the bars
    this.grip = { L: new THREE.Vector3(0.292, 1.147, 0.252).sub(new THREE.Vector3(...PIV.steer)), R: new THREE.Vector3(-0.292, 1.147, 0.252).sub(new THREE.Vector3(...PIV.steer)) };
    this.buildFork(); this.buildShock(); this.buildChain(); this.buildSmall();
  }
  m(o, base = 0, key = 'x') { return dusty(new THREE.MeshStandardMaterial(o), { base, key: 'n' + key, ao: false, dirt: this.dirt, tint: this.team ? null : paint.bike }); }
  /** Upside-down fork: anodised outer tubes in the clamps, hard-chromed inner legs that travel with the wheel. */
  buildFork() {
    const ax = this.axis, fw = new THREE.Vector3(0, 0.509, 0.861), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), ax), OFF = -0.014, X = 0.0925;
    const dlc = this.m({ color: 0x8d939b, metalness: 1, roughness: 0.07 }), outer = this.m({ color: this.team ? this.team.paint : 0x0c2fb4, metalness: 0.92, roughness: 0.30 }), black = this.m({ color: 0x16181c, metalness: 0.5, roughness: 0.45 }), alu = this.m({ color: 0x9da2a8, metalness: 1, roughness: 0.38 }), gold = this.m({ color: 0xd9a33c, metalness: 1, roughness: 0.25 }), gum = this.m({ color: 0x0d0d0f, roughness: 0.8 });
    const part = (g, m, p, s, x, off = OFF, base = null) => { const o = new THREE.Mesh(g, m); o.quaternion.copy(q); o.position.copy(ax).multiplyScalar(s).addScaledVector(fw, off); o.position.x = x; if (base) o.position.sub(base); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const C = (r0, r1, h, n = 36) => new THREE.CylinderGeometry(r0, r1, h, n), S0 = this.fork0.clone().negate();
    for (const s of [-1, 1]) {
      part(C(0.0222, 0.0222, 0.62), dlc, this.g.forkLower, 0.33, s * X); part(C(0.027, 0.029, 0.05), alu, this.g.forkLower, 0.035, s * X);
      const up = (g, m, h, off = OFF) => part(g, m, this.g.steer, h, s * X, off, S0);
      up(C(0.0292, 0.0292, 0.20), outer, 0.535); up(C(0.0315, 0.0315, 0.05), outer, 0.635); up(C(0.0300, 0.0300, 0.30), outer, 0.80); up(C(0.0310, 0.0300, 0.022), black, 0.432); up(C(0.0262, 0.0290, 0.012), gum, 0.418); up(C(0.0285, 0.0300, 0.014), gold, 0.957); up(C(0.010, 0.012, 0.012, 12), black, 0.969);
      up(C(0.0296, 0.0296, 0.004), alu, 0.58);
    }
    const clamp3 = (h, th, dep, m) => { const sh = new THREE.Shape(), r = 0.043; sh.absarc(X, 0, r, -Math.PI / 2, Math.PI / 2); sh.quadraticCurveTo(0.02, dep, 0, dep * 0.8); sh.quadraticCurveTo(-0.02, dep, -X, r); sh.absarc(-X, 0, r, Math.PI / 2, Math.PI * 1.5); sh.quadraticCurveTo(0, -dep * 0.7, X, -r); const g = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 20 }); g.translate(0, 0, -th / 2); g.rotateX(-Math.PI / 2); part(g, m, this.g.steer, h, 0, OFF, S0); };
    clamp3(0.655, 0.034, 0.05, alu); clamp3(0.925, 0.026, 0.05, alu);
    // braided brake line from the bars down the left leg
    const P = (h, x, off) => ax.clone().multiplyScalar(h).addScaledVector(fw, off).setX(x).sub(S0), hose = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(1.02, -0.20, 0.02), P(1.03, -0.08, 0.085), P(0.90, 0.02, 0.075), P(0.72, 0.075, 0.050), P(0.55, 0.128, 0.022), P(0.44, 0.130, 0.012)]), 60, 0.0036, 8); const hm = new THREE.Mesh(hose, gum); hm.castShadow = true; this.g.steer.add(hm);
  }
  buildShock() {
    const steel = this.m({ color: 0xd7dade, metalness: 1, roughness: 0.12 }), body = this.m({ color: 0x2a2d33, metalness: 0.9, roughness: 0.3 }), gold = this.m({ color: 0xd9a33c, metalness: 1, roughness: 0.25 }), spring = this.m({ color: this.team ? this.team.accent : 0xd4ff12, metalness: 0.1, roughness: 0.32 });
    const cyl = (r0, r1, h, y, m, p) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 28), m); o.position.y = y; o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const s = this.shock = new THREE.Group(); s.position.copy(SHOCK.top); this.g.body.add(s);
    // damper body hangs from the top mount (local -Y points at the lower mount)
    cyl(0.0225, 0.0225, 0.155, -0.095, body, s); cyl(0.033, 0.033, 0.010, -0.052, gold, s); cyl(0.034, 0.031, 0.012, -0.066, body, s); cyl(0.016, 0.016, 0.03, -0.01, body, s);
    for (let i = 0; i < 9; i++) cyl(0.0235, 0.0235, 0.0025, -0.075 - i * 0.0085, gold, s);
    const eye = (p, y) => { const o = new THREE.Mesh(new THREE.TorusGeometry(0.013, 0.006, 10, 20), steel); o.rotation.y = Math.PI / 2; o.position.y = y; p.add(o); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 14), steel); b.rotation.z = Math.PI / 2; b.position.y = y; p.add(b); };
    eye(s, 0);
    // piggyback reservoir and its adjuster
    const rv = new THREE.Group(); rv.position.set(0.034, -0.045, 0.030); rv.rotation.x = 0.15; s.add(rv); cyl(0.018, 0.018, 0.105, -0.02, gold, rv); cyl(0.0185, 0.0185, 0.012, 0.034, body, rv); cyl(0.006, 0.006, 0.012, 0.044, spring, rv);
    this.shaft = new THREE.Group(); s.add(this.shaft); cyl(0.008, 0.008, 0.20, 0.10, steel, this.shaft); this.seat = cyl(0.033, 0.030, 0.010, 0.022, body, this.shaft); cyl(0.0135, 0.0135, 0.022, 0.045, this.m({ color: 0xe6c417, roughness: 0.7 }), this.shaft); eye(this.shaft, 0);
    // coil: unit-height helix scaled along Y; wire normals stay believable because the scale is mild
    class Helix extends THREE.Curve { getPoint(t, o = new THREE.Vector3()) { const n = 7.5, a = t * n * Math.PI * 2, e = 0.055, y = t < e ? t * 0.35 : t > 1 - e ? 1 - (1 - t) * 0.35 : THREE.MathUtils.mapLinear(t, e, 1 - e, e * 0.35, 1 - e * 0.35); return o.set(Math.cos(a) * 0.0278, -y * 0.2, Math.sin(a) * 0.0278); } }
    this.coil = new THREE.Mesh(new THREE.TubeGeometry(new Helix(), 260, 0.0052, 9), spring); this.coil.position.y = -0.072; this.coil.castShadow = this.coil.receiveShadow = true; s.add(this.coil);
    // pull rod / rocker from the swingarm to the lower mount
    this.rocker = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.022, 0.11), body); this.rocker.castShadow = true; this.g.body.add(this.rocker);
  }
  buildChain() {
    const plate = new THREE.Shape(); const p = CH.pitch / 2, r = 0.0068; plate.absarc(-p, 0, r, Math.PI / 2, Math.PI * 1.5); plate.quadraticCurveTo(0, -r * 0.55, p, -r); plate.absarc(p, 0, r, -Math.PI / 2, Math.PI / 2); plate.quadraticCurveTo(0, r * 0.55, -p, r);
    const pg = new THREE.ExtrudeGeometry(plate, { depth: 0.0016, bevelEnabled: false, curveSegments: 5 }); pg.rotateY(Math.PI / 2);
    const mk = (off) => { const a = pg.clone(); a.translate(off, 0, 0); const b = pg.clone(); b.translate(-off - 0.0016, 0, 0); return [a, b]; };
    const roll = new THREE.CylinderGeometry(0.0042, 0.0042, 0.0165, 10); roll.rotateZ(Math.PI / 2); roll.translate(0, 0, p);
    const merge = (l) => { const pos = [], nor = [], uv = []; for (const g0 of l) { const g = g0.index ? g0.toNonIndexed() : g0; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; };
    const a = merge([...mk(0.0048), roll]), b = merge([...mk(0.0066), roll]);
    const gold = this.m({ color: 0xb98d3e, metalness: 1, roughness: 0.34 }, 0.05), dark = this.m({ color: 0x54575c, metalness: 1, roughness: 0.4 }, 0.05);
    this.links = [new THREE.InstancedMesh(a, dark, 64), new THREE.InstancedMesh(b, gold, 64)]; for (const l of this.links) { l.frustumCulled = false; l.castShadow = l.receiveShadow = true; this.g.body.add(l); }
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(CH.rf - 0.002, CH.rf - 0.002, 0.007, 13), dark); sp.rotation.z = Math.PI / 2; this.fs = new THREE.Group(); this.fs.position.set(CH.x, ...CH.f); this.fs.add(sp); this.g.body.add(this.fs);
  }
  buildSmall() {
    // working levers in front of the grips
    const m = this.m({ color: 0xc7cace, metalness: 1, roughness: 0.25 }), red = this.m({ color: this.team ? this.team.paint : 0x0a36cf, metalness: 0.6, roughness: 0.3 }); this.lever = {};
    for (const s of ['L', 'R']) { const k = s === 'L' ? 1 : -1, g = new THREE.Group(); g.position.copy(this.grip[s]).add(new THREE.Vector3(-k * 0.085, -0.004, 0.035)); const c = new THREE.CatmullRomCurve3([[0, 0, 0], [0.03, 0, 0.022], [0.08, -0.002, 0.024], [0.14, -0.002, 0.012], [0.155, 0, 0.014]].map(([x, y, z]) => new THREE.Vector3(x * k, y, z))); g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 20, 0.0052, 8), m)); const b = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 12, 8), m); b.position.set(0.156 * k, 0, 0.014); g.add(b); const pv = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.02, 12), red); g.add(pv); g.traverse((o) => { o.castShadow = true; }); this.g.steer.add(g); this.lever[s] = g; }
    // heat haze source / exhaust tip, used by the particle system
    this.exhaust = new THREE.Vector3(-0.057, 0.80, -0.72);
  }
  /** st: {q, origin, cF, cR (m of compression), steer, spinF, spinR, brake, clutch, rpm, dust} */
  update(st, dt) {
    const G = this.g, v = this.vis; this.root.position.copy(st.origin); this.root.quaternion.copy(st.q);
    v.f = st.cF - SPEC.front.sag; v.r = st.cR - SPEC.rear.sag;
    G.forkLower.position.copy(this.fork0).addScaledVector(this.axis, clamp(v.f, -0.095, 0.205));
    const a = Math.asin(clamp((0.330 - 0.465 + v.r) / ARM, -0.9, 0.9)) - ANG0; G.swing.rotation.x = a;
    G.steer.quaternion.setFromAxisAngle(this.axis, -st.steer);
    G.fwheel.rotation.x = st.spinF % (Math.PI * 2); G.rwheel.rotation.x = st.spinR % (Math.PI * 2);
    if (st.rpm) { const k = 0.00035 + 0.00025 * Math.min(1, st.rpm / 9000); G.body.position.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k * 2, 0); }
    // shock geometry
    const piv = new THREE.Vector3(...PIV.swing), low = SHOCK.bot.clone().sub(piv).applyAxisAngle(new THREE.Vector3(1, 0, 0), a * 1.75).add(piv);
    const d = low.clone().sub(SHOCK.top), L = d.length(); this.shock.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
    this.shaft.position.y = -L; this.coil.scale.y = Math.max(0.25, (L - 0.072 - 0.027) / 0.2);
    this.rocker.position.copy(low).add(piv).multiplyScalar(0.5); this.rocker.position.y -= 0.01; this.rocker.lookAt(this.rocker.getWorldPosition(new THREE.Vector3()).add(low.clone().sub(piv).applyQuaternion(st.q)));
    // chain run: front sprocket to the moving rear sprocket
    this.chainPhase = (((st.spinR * CH.rr) % (CH.pitch * 2)) + CH.pitch * 2) % (CH.pitch * 2);
    const rc = new THREE.Vector2(PIV.rwheel[2], PIV.rwheel[1]).sub(new THREE.Vector2(piv.z, piv.y)); const ry = piv.y + rc.y * Math.cos(a) - rc.x * Math.sin(a), rz = piv.z + rc.y * Math.sin(a) + rc.x * Math.cos(a);
    const [fy, fz] = CH.f, dz = fz - rz, dy = fy - ry, D = Math.hypot(dz, dy), base = Math.atan2(dy, dz), off = Math.asin((CH.rr - CH.rf) / D), run = Math.sqrt(D * D - (CH.rr - CH.rf) ** 2);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), one = new THREE.Vector3(1, 1, 1); let n = [0, 0], idx = 0;
    const put = (y, z, ang) => { const k = idx++ & 1; if (n[k] >= 64) return; q.setFromAxisAngle(X, -ang); this.links[k].setMatrixAt(n[k]++, M.compose(new THREE.Vector3(CH.x, y, z), q, one)); };
    const t1 = base - off, up = [ry + Math.cos(t1) * CH.rr, rz - Math.sin(t1) * CH.rr]; // top run, moving forward (+Z)
    let s = this.chainPhase; const wrapL = CH.rf * (Math.PI - 2 * off + 0.0), total = run * 2 + wrapL;
    const t2 = base + off, slack = 0.010 + 0.022 * Math.max(0, 1 - Math.abs(v.r) * 9);
    while (s < total) {
      if (s < run) put(up[0] + Math.sin(t1) * s, up[1] + Math.cos(t1) * s, t1);
      else if (s < run + wrapL) { const w = t1 - (s - run) / CH.rf; put(fy + Math.cos(w) * CH.rf, fz - Math.sin(w) * CH.rf, w); }
      else { const u = s - run - wrapL, c = (u / run) * (1 - u / run) * 4; put(fy - Math.cos(t2) * CH.rf - Math.sin(t2) * u - c * slack, fz + Math.sin(t2) * CH.rf - Math.cos(t2) * u, t2 + Math.PI); }
      s += CH.pitch;
    }
    this.links.forEach((l, i) => { l.count = n[i]; l.instanceMatrix.needsUpdate = true; }); this.fs.rotation.x = st.spinR * CH.rr / CH.rf;
    this.lever.R.rotation.y = damp(this.lever.R.rotation.y, -st.brake * 0.24, 18, dt); this.lever.L.rotation.y = damp(this.lever.L.rotation.y, st.clutch * 0.24, 18, dt);
    this.dirt.uDust.value = st.dust; this.root.updateMatrixWorld(true);
  }
}
