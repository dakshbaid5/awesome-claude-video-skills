// Shared state, asset loading and the lighting patch every world material uses.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/loaders/GLTFLoader.js';

// Thin metal (spokes, cables) can catch a one-pixel sun glint hundreds of times brighter than anything around it;
// cap it, keeping the hue, so bloom does not turn it into a lamp.
THREE.ShaderChunk.opaque_fragment += '\n{ float pk = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b)); gl_FragColor.rgb *= min(1.0, 7.0 / max(pk, 1e-4)); }\n';

export const A = 'assets/';
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Graphics tiers. "ultra" streams 4K terrain and livery maps in after the start.
export const TIERS = {
  low:    { fine: false, tex: '1k', shadow: 1024, dpr: 1,   ao: false, msaa: 0, plants: 0.35, lod: 0.55, grass: 0,    blur: false, crowd: 0.5, parts: 2.6 },
  medium: { fine: false, tex: '2k', shadow: 2048, dpr: 1.25, ao: false, msaa: 2, plants: 0.7,  lod: 0.8,  grass: 900,  blur: true, crowd: 0.75, parts: 1.7 },
  high:   { fine: true, tex: '2k', shadow: 4096, dpr: 1.5, ao: true,  msaa: 4, plants: 1,    lod: 1,    grass: 2200, blur: true },
  ultra:  { fine: true, tex: '4k', shadow: 4096, dpr: 2,   ao: true,  msaa: 4, plants: 1,    lod: 1.35, grass: 3600, blur: true },
};

const vs0 = new THREE.DepthTexture(1, 1); vs0.compareFunction = THREE.LessEqualCompare; vs0.minFilter = vs0.magFilter = THREE.LinearFilter; vs0.needsUpdate = true;
export const TIMES = {
  golden: { base: 'golden', sunU: 0.59985, ground: [0.34, 0.17, 0.085], fx: [0.30, 0.26, 0.26], shaft: [1.5, 1.05, 0.62], warm: 1, heat: 0.0003, air: { den: 0.0030, top: 9, far: 90, sun: [2.6, 1.8, 1.05], amb: [0.22, 0.20, 0.20] },
    sky: 'sky_golden', el: 14, sun: [1.0, 0.75, 0.48], sunI: 10.5, env: 0.92, skyGain: 0.80, exposure: 0.80,
    haze: [0.60, 0.62, 0.66], hazeSun: [1.9, 1.32, 0.74], fog: 0.00026, disc: [60, 44, 26],
  },
  noon: { base: 'noon', sunU: 0.595, ground: [0.62, 0.36, 0.22], fx: [0.42, 0.42, 0.46], shaft: [0.5, 0.48, 0.44], warm: 0.3, heat: 0.0006,
    sky: 'sky_noon', el: 47.9, sun: [1.0, 0.95, 0.87], sunI: 8.6, env: 0.95, skyGain: 1.0, exposure: 0.60,
    haze: [0.60, 0.70, 0.86], hazeSun: [0.95, 0.94, 0.92], fog: 0.00016, disc: [0, 0, 0],
  },
  // First light: pink sky, the canyon floor still full of mist
  dawn: { base: 'golden', sunU: 0.6047, ground: [0.30, 0.17, 0.13], fx: [0.34, 0.27, 0.32], shaft: [1.5, 0.95, 0.75], warm: 0.6, heat: 0, air: { den: 0.030, top: 2.6, far: 130, sun: [2.1, 1.25, 0.90], amb: [0.30, 0.24, 0.32] },
    sky: 'sky_dawn', sun: [1.0, 0.66, 0.48], sunI: 7.6, env: 1.0, skyGain: 0.36, sat: 1.35, exposure: 0.92, haze: [0.42, 0.33, 0.44], hazeSun: [1.5, 0.85, 0.58], fog: 0.0010, disc: [34, 20, 12] },
  // sun low under purple cloud
  dusk: { base: 'golden', sunU: 0.6083, ground: [0.26, 0.12, 0.09], fx: [0.25, 0.20, 0.30], shaft: [2.0, 1.05, 0.45], warm: 0.8, heat: 0, air: { den: 0.0080, top: 7, far: 110, sun: [2.5, 1.10, 0.42], amb: [0.13, 0.10, 0.19] },
    sky: 'sky_dusk', sun: [1.0, 0.52, 0.24], sunI: 9.0, env: 1.24, skyGain: 0.21, sat: 1.5, exposure: 0.95, haze: [0.20, 0.13, 0.27], hazeSun: [1.5, 0.58, 0.20], fog: 0.00050, disc: [0, 0, 0] },
  // the sun is back out and everything is still wet
  clearing: { base: 'golden', sunU: 0.59985, ground: [0.24, 0.13, 0.08], fx: [0.28, 0.27, 0.30], shaft: [1.9, 1.35, 0.82], warm: 0.8, heat: 0, wet: 0.85, air: { den: 0.0085, top: 5, far: 110, sun: [2.7, 1.9, 1.15], amb: [0.20, 0.21, 0.25] },
    sky: 'sky_golden', sun: [1.0, 0.76, 0.50], sunI: 11.0, env: 0.95, skyGain: 0.80, exposure: 0.82, haze: [0.60, 0.63, 0.70], hazeSun: [2.2, 1.55, 0.88], fog: 0.00042, disc: [60, 44, 26] },
  rain: { base: 'noon', sunU: 0.2531, ground: [0.16, 0.10, 0.08], fx: [0.30, 0.32, 0.36], shaft: [0, 0, 0], warm: 0, heat: 0, wet: 1, rain: 0.8, rainC: [0.80, 0.86, 0.95], air: { den: 0.0090, top: 14, far: 120, sun: [0.05, 0.06, 0.07], amb: [0.30, 0.34, 0.39] },
    sky: 'sky_storm', sun: [0.86, 0.93, 1.0], sunI: 2.0, env: 1.7, skyGain: 1.0, exposure: 1.05, haze: [0.32, 0.36, 0.42], hazeSun: [0.36, 0.40, 0.46], fog: 0.0013, disc: [0, 0, 0] },
  storm: { base: 'noon', sunU: 0.2531, ground: [0.09, 0.06, 0.055], fx: [0.17, 0.19, 0.24], shaft: [0, 0, 0], warm: 0, heat: 0, wet: 1, rain: 1, storm: true, rainC: [0.52, 0.60, 0.74], air: { den: 0.0100, top: 14, far: 120, sun: [0.02, 0.03, 0.04], amb: [0.075, 0.095, 0.135] },
    sky: 'sky_storm', sun: [0.75, 0.86, 1.0], sunI: 1.5, env: 1.6, skyGain: 0.50, exposure: 1.25, haze: [0.085, 0.105, 0.15], hazeSun: [0.10, 0.12, 0.17], fog: 0.0012, disc: [0, 0, 0] },
  night: { base: 'night', sunU: 0.59985, ground: [0.050, 0.030, 0.018], fx: [0.05, 0.05, 0.07], shaft: [0, 0, 0], warm: 0.3, heat: 0.0003, air: { den: 0.0050, top: 9, far: 80, sun: [0, 0, 0], amb: [0.010, 0.014, 0.026] }, // floodlit: the "sun" becomes whichever lamps light each point, looked up in a baked light map
    sky: 'sky_golden', el: 33, az: 2.2, sun: [1.0, 0.92, 0.80], sunI: 9.0, dl: 0.4, env: 1.5, skyGain: 0.80, exposure: 1.15,
    haze: [0.020, 0.027, 0.046], hazeSun: [0.030, 0.037, 0.058], fog: 0.00030, disc: [9, 10, 12],
  },
};

TIMES.nightrain = { ...TIMES.night, heat: 0, wet: 1, rain: 0.9, rainC: [0.05, 0.06, 0.09], fog: 0.0005, air: { den: 0.0110, top: 9, far: 90, sun: [0, 0, 0], amb: [0.006, 0.009, 0.018] } };

// Wider, denser shadow filter than the stock five taps.
{ const C = THREE.ShaderChunk, a = C.shadowmap_pars_fragment.indexOf('shadow = (\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5'), b = C.shadowmap_pars_fragment.indexOf(') * 0.2;', a);
  if (a > 0) C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.slice(0, a) + 'shadow = 0.0; for ( int i = 0; i < 14; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 14, phi ) * radius, shadowCoord.z ) ); shadow /= 14.0;' + C.shadowmap_pars_fragment.slice(b + 8); }

// Uniforms shared by reference between every patched material.
export const U = {
  uTime: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uMirror: { value: 0 }, // wetness, rainfall, whether a reflection pass reads alpha
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uHaze: { value: new THREE.Color() },
  uHazeSun: { value: new THREE.Color() },
  uFog: { value: 0.0003 },
  uMaps: { value: null },       // near: r track mask, g golden shadow, b noon shadow
  uAO: { value: null },         // near: r ambient occlusion, g golden terrain-only shadow, b noon terrain-only
  uFarMaps: { value: null },    // far: r ao, g golden, b noon
  uNight: { value: 0 }, uFlood: { value: null }, uFlC: { value: new THREE.Color(1, 1, 1) }, uMoon: { value: new THREE.Color(0.62, 0.82, 1.25) }, // night: rgb = summed direction, a = brightness
  uTOD: { value: new THREE.Vector2(1, 0) }, // selects golden / noon channel
  uFocus: { value: new THREE.Vector3() },   // centre of the dynamic shadow map
  uVM: { value: new THREE.Matrix4() }, uVS: { value: vs0, none: vs0 }, uVOn: { value: 0 }, uFine: { value: 1 }, uFP: { value: new THREE.Vector4(0, 0, 0, 0) }, uFC: { value: new THREE.Vector4(0, 0, 0, 0) }, uCheer: { value: 0 },
  uWind: { value: new THREE.Vector2(0.8, 0.35) },
};

const COMMON = /* glsl */`
uniform vec3 uSunDir, uHaze, uHazeSun; uniform float uFog, uTime;
uniform sampler2D uMaps, uAO; uniform vec2 uTOD; uniform vec3 uFocus;
varying vec3 vWP; uniform float uWet, uSnow, uRain, uMirror; float gMirror = 0.0;
float wh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
// rings spreading where drops land
vec2 ripple(vec2 p, float t){ vec2 g = vec2(0.0); for (int k = 0; k < 2; k++) { vec2 q = p * (k == 0 ? 3.1 : 4.7) + float(k) * 7.3, c = floor(q); float h = wh(c), a = fract(t * (1.1 + h * 0.5) + h * 9.0); vec2 d = fract(q) - 0.5 - (vec2(wh(c + 3.7), wh(c + 9.1)) - 0.5) * 0.4; float r = length(d), w = sin((r - a * 0.5) * 46.0) * smoothstep(0.07, 0.0, abs(r - a * 0.5)) * (1.0 - a); g += d / max(r, 1e-3) * w; } return g; }
uniform float uNight; uniform sampler2D uFlood; uniform vec3 uFlC, uMoon;
vec4 floodAt(vec3 wp){ vec2 u = wp.xz / 1024.0 + 0.5; if (uNight < 0.5 || u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec4(0.0); return texture2D(uFlood, u); }
float gBakedSun = 1.0; float gBakedAO = 1.0;
uniform mat4 uVM; uniform highp sampler2DShadow uVS; uniform float uVOn;
float venueSun(vec3 wp){ if (uVOn < 0.5) return 1.0; vec3 p = (uVM * vec4(wp, 1.0)).xyz; if (p.x < 0.005 || p.x > 0.995 || p.y < 0.005 || p.y > 0.995 || p.z > 1.0) return 1.0;
  vec2 t = 0.9 / vec2(textureSize(uVS, 0)); p.z -= 0.0012; return (texture(uVS, p) + texture(uVS, p + vec3(t.x, t.y * 0.4, 0.0)) + texture(uVS, p + vec3(-t.x * 0.4, t.y, 0.0)) + texture(uVS, p + vec3(-t.x, -t.y * 0.4, 0.0)) + texture(uVS, p + vec3(t.x * 0.4, -t.y, 0.0))) * 0.2; }
void bakedLight(vec3 wp, vec2 off){
  vec2 uv = (wp.xz + off) / 1024.0 + 0.5;
  if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
    vec3 m = texture2D(uMaps, uv).rgb, a = texture2D(uAO, uv).rgb;
    float all = dot(m.gb, uTOD), terr = dot(a.gb, uTOD);
    float w = smoothstep(26.0, 34.0, distance(wp.xz, uFocus.xz));
    gBakedSun = mix(max(all, terr), all, w); gBakedAO = a.r;
  }
  gBakedSun = uNight > 0.5 ? 1.0 : min(gBakedSun, venueSun(wp));
}
vec3 aerial(vec3 col, vec3 wp){
  vec3 v = wp - cameraPosition; float d = length(v); v /= max(d, 1e-3);
  float h0 = max(cameraPosition.y, -20.0), dh = v.y * d;
  float H = 260.0; float od = uFog * d * exp(-h0 / H) * (abs(dh) > 1.0 ? (1.0 - exp(-dh / H)) / (dh / H) : 1.0);
  float f = 1.0 - exp(-od);
  float s = max(dot(v, uSunDir), 0.0);
  vec3 c = mix(uHaze, uHazeSun, 0.18 * s + 0.82 * pow(s, 9.0));
  return mix(col, c, f);
}
`;

/** Patch a MeshStandard/Physical material: baked sun visibility + AO, dynamic shadow, aerial perspective.
 *  opts: baked ('ground'|'object'|'none'), bakedOffset, sunVis uniform, vertexPre/vertexMain, fragHead, fragColor, fragNormal … */
export function patch(mat, opts = {}) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => {
    prev && prev.call(mat, s, r);
    Object.assign(s.uniforms, U, opts.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform float uTime;\n' + (opts.vHead || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (opts.vMain || ''))
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWP = (modelMatrix * wp4).xyz; }` + (opts.vEnd || ''));
    let f = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + COMMON + (opts.fHead || ''))
      .replace('#include <fog_fragment>', '')
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = aerial(gl_FragColor.rgb, vWP);\n#ifdef OPAQUE\n gl_FragColor.a = 1.0 - gMirror * uMirror;\n#endif\n#include <tonemapping_fragment>');
    const baked = opts.baked || 'object', cap = baked === 'object' ? opts.snow ?? 0.6 : 0;
    const pre = baked === 'none' ? (opts.sunVis ? 'gBakedSun = uSunVis;' : '')
      : `bakedLight(vWP, ${baked === 'ground' ? 'vec2(0.0)' : `uSunDir.xz * ${(opts.bakedOffset || 0).toFixed(2)}`});`;
    f = f.replace('#include <map_fragment>', pre + '\n' + (opts.fMap || '#include <map_fragment>'));
    f = f.replace('#include <normal_fragment_maps>', (opts.fNormal || '#include <normal_fragment_maps>') + '\n' + (cap ? `if (uSnow > 0.0) { vec3 gw = (vec4(normalize(nonPerturbedNormal), 0.0) * viewMatrix).xyz, dw = (vec4(normal, 0.0) * viewMatrix).xyz; float up = ${opts.snowLeaf ? 'abs(gw.y) * 0.45 + abs(dw.y) * 0.45' : 'gw.y * 0.6 + dw.y * 0.4'}, nz = wn(vWP.xz * 2.1 + vWP.y) * 0.6 + wn(vWP.xz * 7.3) * 0.4, sn = uSnow * smoothstep(${opts.snowLeaf ? '0.30, 0.62' : '0.52, 0.74'}, up + (nz - 0.5) * 0.42) * ${cap.toFixed(2)};
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.82, 0.86), sn); roughnessFactor = mix(roughnessFactor, 0.80, sn); metalnessFactor *= 1.0 - sn; normal = normalize(mix(normal, normalize(nonPerturbedNormal), sn * 0.65)); }\n` : '') + (opts.fWet || `if (uWet > 0.0) { float up = (vec4(normal, 0.0) * viewMatrix).y, fl = smoothstep(0.25, 0.9, up); float w = uWet * (0.30 + 0.70 * fl), pool = uWet * smoothstep(0.93, 0.99, up) * smoothstep(0.35, 0.62, wn(vWP.xz * 1.3) * 0.6 + wn(vWP.xz * 4.1) * 0.4);
      diffuseColor.rgb *= 1.0 - 0.34 * w * (1.0 - metalnessFactor); roughnessFactor = max(0.05, mix(roughnessFactor * (1.0 - 0.45 * w), 0.07, pool * 0.85)); normal = normalize(mix(normal, normalize(nonPerturbedNormal), pool * 0.8)); gMirror = pool * 0.7 * step(vWP.y, cameraPosition.y); }`));
    if (opts.fRough) f = f.replace('#include <roughnessmap_fragment>', opts.fRough);
    if (opts.fMetal) f = f.replace('#include <metalnessmap_fragment>', opts.fMetal);
    const L = THREE.ShaderChunk.lights_fragment_begin.replace(
      'getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n if (uNight > 0.5) { vec4 F = floodAt(vWP); vec3 md = vec3(-0.49, 0.54, 0.68); directLight.direction = normalize((viewMatrix * vec4(F.xyz + md * 0.03, 0.0)).xyz); directLight.color = uFlC * length(F.xyz) + uMoon; }\n directLight.color *= gBakedSun;');
    f = f.replace('#include <lights_fragment_begin>', L + (opts.fLight || ''));
    f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gBakedAO; reflectedLight.indirectSpecular *= gBakedAO; if (uNight > 0.5) { vec4 F = floodAt(vWP); reflectedLight.indirectDiffuse += diffuseColor.rgb * gBakedAO * uFlC * (vec3(1.0, 0.72, 0.52) * F.a * 0.036 + max(F.a - length(F.xyz), 0.0) * 0.13); }' + (opts.fAO || ''));
    if (opts.sunVis) f = f.replace('#include <common>', '#include <common>\nuniform float uSunVis;');
    s.fragmentShader = f;
    opts.onShader && opts.onShader(s);
  };
  const key = opts.key || JSON.stringify([opts.baked, opts.bakedOffset, opts.fMap, opts.vMain, opts.fNormal, opts.fHead, opts.fLight]);
  mat.customProgramCacheKey = () => key;
  return mat;
}

// ---------------------------------------------------------------- loading
const progress = { done: 0, total: 1, cb: null };
export function onProgress(cb) { progress.cb = cb; }
export function expect(n) { progress.total = n; }
export const tick = () => { progress.done++; progress.cb && progress.cb(clamp(progress.done / progress.total, 0, 1)); };

export async function bitmap(url, flip = false) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flip ? 'flipY' : 'none' });
  return b;
}
export async function texture(name, { srgb = false, repeat = false, aniso = 8, dir = 'tex/', mip = true, silent = false } = {}) {
  const b = await bitmap(A + dir + name);
  const t = new THREE.Texture(b);
  t.flipY = false; t.premultiplyAlpha = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.needsUpdate = true;
  if (!silent) tick();
  return t;
}
/** The same file is loaded once and kept until a place that does not use it has replaced the one that did. */
const kept = new Map(); let turn = 0;
export function shareTexture(name, o = {}) { const k = (o.dir || 'tex/') + name + (o.srgb ? '|s' : ''); let e = kept.get(k); if (!e) { e = { p: texture(name, o) }; kept.set(k, e); e.p.catch(() => kept.delete(k)); } e.turn = turn; return e.p; }
export function newTurn() { turn++; }
export function dropOld() { for (const [k, e] of kept) if (e.turn < turn) { kept.delete(k); e.p.then((t) => { t.dispose(); t.image && t.image.close && t.image.close(); }, () => {}); } }
/** Raw bytes of an image, bypassing colour management and premultiplication. */
export async function pixels(url) {
  const b = await bitmap(url);
  const c = document.createElement('canvas'); c.width = b.width; c.height = b.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0);
  const d = g.getImageData(0, 0, b.width, b.height); b.close && b.close(); tick();
  return d;
}
const gltf = new GLTFLoader();
// Some hosts do not serve .glb to every visitor; a base64 copy named .glb.txt is used when the model itself is refused.
async function loadGlb(file) {
  const u = A + 'geo/' + file; let r = null; try { r = await fetch(u); } catch { /* fall through */ }
  let buf = r && r.ok ? await r.arrayBuffer() : null;
  if (!buf || new DataView(buf).getUint32(0, true) !== 0x46546C67) { const t = await fetch(u + '.txt'); if (!t.ok) throw new Error('Missing model ' + file); const s = atob((await t.text()).trim()); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); buf = b.buffer; }
  return gltf.parseAsync(buf, A + 'geo/');
}
/** Load a GLB and bake node transforms into plain float geometry (undoes quantisation offsets). */
const models = new Map();
export function geometries(file) { let p = models.get(file); if (!p) { p = readGeometries(file); models.set(file, p); p.catch(() => models.delete(file)); } return p; }
async function readGeometries(file) {
  const g = await loadGlb(file); g.scene.updateMatrixWorld(true);
  const out = {};
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.geometry, geo = new THREE.BufferGeometry();
    for (const k in src.attributes) {
      const a = src.attributes[k], n = a.itemSize, f = new Float32Array(a.count * n);
      for (let i = 0; i < a.count; i++) { f[i * n] = a.getX(i); if (n > 1) f[i * n + 1] = a.getY(i); if (n > 2) f[i * n + 2] = a.getZ(i); if (n > 3) f[i * n + 3] = a.getW(i); }
      geo.setAttribute(k, new THREE.BufferAttribute(f, n));
    }
    geo.setIndex(src.index); geo.applyMatrix4(o.matrixWorld);
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const key = o.parent && o.parent.isGroup && o.parent.name && o.parent !== g.scene ? o.parent.name : o.name;
    (out[key] ||= []).push({ geo, mat: o.material.name });
  });
  tick();
  return out;
}
export async function glb(file) { const g = await loadGlb(file); tick(); return g; }
export async function json(p) { const r = await fetch(A + p); const j = await r.json(); tick(); return j; }

export function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
