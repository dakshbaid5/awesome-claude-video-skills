// Terrain (GPU clipmap), sky, image-based light, instanced rocks and plants, ramps and course furniture.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
import { A, U, TIMES, patch, shareTexture as texture, pixels, bitmap, tick, geometries, json, rng, clamp } from './shared.js';
import { Field } from './field.js';

const unpack = (img, [min, range]) => {
  const n = img.width * img.height, o = new Float32Array(n), d = img.data;
  for (let i = 0; i < n; i++) o[i] = min + (d[i * 4] * 256 + d[i * 4 + 1]) / 65535 * range;
  return o;
};
const dataTex = (data, w, fmt, type, filter, mip) => {
  const t = new THREE.DataTexture(data, w, w, fmt, type); t.magFilter = filter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : filter;
  t.generateMipmaps = !!mip; t.anisotropy = mip ? 8 : 1; t.needsUpdate = true; return t;
};
function slopeTex(h, N, cell) {
  const o = new Uint16Array(N * N * 2), half = THREE.DataUtils.toHalfFloat, k = 1 / (2 * cell);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * N, l = h[a + Math.max(0, i - 1)], r = h[a + Math.min(N - 1, i + 1)], u = h[Math.max(0, j - 1) * N + i], d = h[Math.min(N - 1, j + 1) * N + i];
    o[(a + i) * 2] = half((r - l) * k); o[(a + i) * 2 + 1] = half((d - u) * k);
  }
  return dataTex(o, N, THREE.RGFormat, THREE.HalfFloatType, THREE.LinearFilter, true);
}
const maskTex = (img) => dataTex(new Uint8Array(img.data.buffer.slice(0)), img.width, THREE.RGBAFormat, THREE.UnsignedByteType, THREE.LinearFilter, true);

export async function loadField(dir = 'world/') {
  const [info, near, far, mn, mf, ao] = await Promise.all([json(dir + 'world.json'),
    ...['h_near', 'h_far', 'm_near', 'm_far', 'ao'].map((n) => pixels(A + `${dir}${n}.png`))]);
  const f = new Field(unpack(near, info.near), unpack(far, info.far), info);
  const tr = new Uint8Array(2048 * 2048); for (let i = 0; i < tr.length; i++) tr[i] = mn.data[i * 4]; f.track = tr;
  U.uMaps.value = maskTex(mn); U.uAO.value = maskTex(ao); U.uFarMaps.value = maskTex(mf);
  return f;
}

/** Four square images in one mipmapped array texture, uploaded one at a time. */
function layers(renderer, w, srgb, aniso) {
  const g = renderer.getContext(), T = g.TEXTURE_2D_ARRAY, t = g.createTexture(), bind = () => renderer.state.bindTexture(T, t), x = g.getExtension('EXT_texture_filter_anisotropic');
  bind(); g.texStorage3D(T, Math.floor(Math.log2(w)) + 1, srgb ? g.SRGB8_ALPHA8 : g.RGBA8, w, w, 4);
  g.texParameteri(T, g.TEXTURE_WRAP_S, g.REPEAT); g.texParameteri(T, g.TEXTURE_WRAP_T, g.REPEAT); g.texParameteri(T, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(T, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
  if (x) g.texParameterf(T, x.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, renderer.capabilities.getMaxAnisotropy()));
  return {
    tex: new THREE.ExternalTexture(t),
    put(i, b) { bind(); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); g.pixelStorei(g.UNPACK_ALIGNMENT, 4); g.texSubImage3D(T, 0, 0, 0, i, w, w, 1, g.RGBA, g.UNSIGNED_BYTE, b); b.close && b.close(); },
    done() { bind(); g.generateMipmap(T); renderer.state.unbindTexture(); },
  };
}

// ------------------------------------------------------------------ terrain
const T_VHEAD = /* glsl */`
uniform highp sampler2D uHNear, uHFar; uniform vec2 uOrigin; uniform float uCell, uHalf; varying float vNearW;
float hNear(vec2 p){ ivec2 c = ivec2(clamp(floor(p / 0.5 + 1024.0), 0.0, 2047.0)); return texelFetch(uHNear, c, 0).r; }
float hFar(vec2 p){ vec2 u = clamp(p / 8.0 + 511.5, 0.0, 1022.999); ivec2 i = ivec2(u); vec2 f = fract(u);
  return mix(mix(texelFetch(uHFar,i,0).r, texelFetch(uHFar,i+ivec2(1,0),0).r, f.x), mix(texelFetch(uHFar,i+ivec2(0,1),0).r, texelFetch(uHFar,i+ivec2(1,1),0).r, f.x), f.y); }
float hAt(vec2 p){ float w = smoothstep(511.0, 480.0, max(abs(p.x), abs(p.y))); return w <= 0.0 ? hFar(p) : w >= 1.0 ? hNear(p) : mix(hFar(p), hNear(p), w); }
`;
const T_VMAIN = /* glsl */`
{ vec2 g = position.xz; vec2 wp = uOrigin + g * uCell;
  float m = smoothstep(0.72, 0.97, max(abs(g.x), abs(g.y)) / uHalf);
  float h = hAt(wp);
  if (m > 0.0) { vec2 o = mod(g + 512.0, 2.0) * uCell; h = mix(h, 0.5 * (hAt(wp - o) + hAt(wp + vec2(o.x, o.y))), m); }
  transformed = vec3(wp.x, h - position.y * uCell * 1.5, wp.y); }
`;
const T_FHEAD = /* glsl */`
uniform highp sampler2D uRut; uniform float uFine; uniform vec3 uSoil;
uniform sampler2D uSNear, uSFar, uFarMaps;
// sand, stony, dirt and cliff share two array textures: Direct3D allows a shader only 16 textures
uniform highp sampler2DArray tGroundD, tGroundN;
#if THEME == 1
#define DAMP(d) mix(vec3(0.95, 0.95, 0.96), vec3(0.80, 0.80, 0.82), d)
#define TREES 2100.0
#define WOODLINE 430.0
#define WOODGAP 0.46
#elif THEME == 2
#define DAMP(d) mix(vec3(1.0, 0.95, 0.90), vec3(0.62, 0.58, 0.54), d)
#define TREES 1700.0
#define WOODLINE 560.0
#define WOODGAP 0.30
#elif THEME == 3
#define DAMP(d) mix(vec3(0.98, 0.96, 0.94), vec3(0.56, 0.54, 0.53), d)
#define TREES 900.0
#define WOODLINE 640.0
#define WOODGAP 0.34
#else
#define DAMP(d) mix(vec3(0.98, 0.90, 0.84), vec3(0.74, 0.65, 0.60), d)
#endif
vec3 gN; float gR; vec3 tNor; float gRut = 0.0, gTrk = 0.0, gFlat = 0.0;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vno(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
vec4 two(float t, vec2 uv, float far){ vec4 a = texture(tGroundD, vec3(uv, t)); vec4 b = texture(tGroundD, vec3(mat2(0.788, 0.616, -0.616, 0.788) * uv * 0.173 + 0.37, t)); return mix(a, vec4(mix(a.rgb, b.rgb, 0.72), a.a), far); }
vec3 unN(vec3 s){ vec2 n = s.xy * 2.0 - 1.0; return vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))); }
// Lateral and along-track coordinates, bilinear, with the lateral gradient for groove normals.
vec4 lane(vec2 p){ vec2 u = p + 511.5; ivec2 i = ivec2(floor(u)); if (i.x < 0 || i.y < 0 || i.x > 1022 || i.y > 1022) return vec4(99.0, 0.0, 1.0, 0.0); vec2 f = fract(u);
  vec2 a = texelFetch(uRut, i, 0).rg, b = texelFetch(uRut, i + ivec2(1,0), 0).rg, c = texelFetch(uRut, i + ivec2(0,1), 0).rg, d = texelFetch(uRut, i + ivec2(1,1), 0).rg;
  if (max(max(a.x, b.x), max(c.x, d.x)) > 50.0 || abs(a.y - d.y) > 4.0 || abs(b.y - c.y) > 4.0) return vec4(99.0, 0.0, 1.0, 0.0);
  vec2 g = vec2(mix(b.x - a.x, d.x - c.x, f.y), mix(c.x - a.x, d.x - b.x, f.x)); return vec4(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), g / max(length(g), 1e-3)); }
float groove(float l, float a){ float w = (vno(vec2(a * 0.045, 7.0)) - 0.5) * 2.4 + (vno(vec2(a * 0.16, 17.0)) - 0.5) * 0.5; float x = l + w; float n = vno(vec2(x * 3.1, a * 0.030)), m = vno(vec2(x * 7.7 + 31.0, a * 0.055)); float r = 1.0 - smoothstep(0.0, 0.20, abs(n - 0.5)), s = 1.0 - smoothstep(0.0, 0.24, abs(m - 0.5)); return -(r * 0.75 + s * 0.40) + 0.35 * smoothstep(0.16, 0.42, abs(n - 0.5)); }
float swirl(vec2 p, float s){ float n = vno(p * 0.055 + s) * 5.0 + vno(p * 0.17 + s * 3.1) * 0.7; vec2 g = vec2(dFdx(n), dFdy(n)); float e = 0.35; float nx = vno((p + vec2(e, 0.0)) * 0.055 + s) * 5.0 + vno((p + vec2(e, 0.0)) * 0.17 + s * 3.1) * 0.7 - n, ny = vno((p + vec2(0.0, e)) * 0.055 + s) * 5.0 + vno((p + vec2(0.0, e)) * 0.17 + s * 3.1) * 0.7 - n; float k = length(vec2(nx, ny)) / e; return abs(fract(n) - 0.5) / max(k, 0.02); }
#ifdef GROUND_LITE
// plain blend of the same scans, for drivers that refuse the full ground
void ground(out vec3 alb){
  vec3 wp = vWP; vec2 uvN = wp.xz / 1024.0 + 0.5, uvF = wp.xz / 8192.0 + 0.5; float nw = smoothstep(511.0, 480.0, max(abs(wp.x), abs(wp.z)));
  vec2 sl = mix(texture2D(uSFar, uvF).rg, texture2D(uSNear, uvN).rg, nw); vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y)), fm = texture2D(uFarMaps, uvF).rgb;
  gBakedAO = mix(fm.r, gBakedAO, nw); gBakedSun = uNight > 0.5 ? 1.0 : mix(dot(fm.gb, uTOD), gBakedSun, nw);
  float trk = texture2D(uMaps, uvN).r * nw, n1 = vno(wp.xz * 0.035), cl = smoothstep(0.16, 0.34, 1.0 - N.y) * (1.0 - trk), st = smoothstep(0.42, 0.68, n1) * (1.0 - trk);
  vec3 c = mix(mix(texture(tGroundD, vec3(wp.xz / 2.6, 0.0)).rgb, texture(tGroundD, vec3(wp.xz / 3.4, 1.0)).rgb, st), texture(tGroundD, vec3(wp.xz / 3.0, 2.0)).rgb, trk);
  vec3 k = mix(texture(tGroundD, vec3(wp.xy / 7.0, 3.0)).rgb, texture(tGroundD, vec3(wp.zy / 7.0, 3.0)).rgb, step(abs(N.z), abs(N.x)));
  alb = mix(c, k, cl)
#if THEME == 0
 * mix(vec3(1.10, 0.86, 0.72), vec3(1.20, 1.10, 0.98), n1) * uSoil
#endif
 ; tNor = N; gR = 0.8; gN = normalize((viewMatrix * vec4(N, 0.0)).xyz);
}
#else
void ground(out vec3 alb){
  vec3 wp = vWP; float dist = distance(wp, cameraPosition);
  vec2 uvN = wp.xz / 1024.0 + 0.5, uvF = wp.xz / 8192.0 + 0.5;
  float nw = smoothstep(511.0, 480.0, max(abs(wp.x), abs(wp.z)));
  vec2 sl = mix(texture2D(uSFar, uvF).rg, texture2D(uSNear, uvN).rg, nw);
  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));
  vec3 fm = texture2D(uFarMaps, uvF).rgb; float fs = dot(fm.gb, uTOD);
  gBakedAO = mix(fm.r, gBakedAO, nw); gBakedSun = uNight > 0.5 ? 1.0 : mix(fs, gBakedSun, nw);
  float trk = nw > 0.0 ? texture2D(uMaps, uvN).r * nw : 0.0;
  float n1 = vno(wp.xz * 0.035), n2 = vno(wp.xz * 0.21), n3 = vno(wp.xz * 0.9), big = vno(wp.xz * 0.006);
  float far = smoothstep(14.0, 90.0, dist);
  vec2 g = wp.xz; vec2 gx = dFdx(g), gy2 = dFdy(g); float rut = 0.0, rutW = 0.0, micro = 1.0; vec3 rutN = vec3(0.0);
  float steep = 1.0 - N.y;
  #if THEME == 1
  // snow lies on everything but the steep faces; loose rock shows only where the wind keeps it clear
  float crag = vno(wp.xz * 0.011 + 5.0) * 0.6 + vno(wp.xz * 0.043) * 0.4, wCl = smoothstep(0.19, 0.30, steep + (n2 - 0.5) * 0.10 + (crag - 0.5) * 0.12 * smoothstep(60.0, 400.0, dist)) * (1.0 - trk);
  float wSt = smoothstep(0.60, 0.80, n1 * 0.45 + n2 * 0.30 + steep * 2.4) * (1.0 - trk);
#elif THEME == 2
  float wCl = smoothstep(0.22, 0.40, steep + (n2 - 0.5) * 0.10) * (1.0 - trk); float shore = smoothstep(1.35, 0.55, wp.y + (n2 - 0.5) * 0.7) * step(-14.0, wp.y); trk = max(trk, shore * nw * 0.96);
  float wSt = smoothstep(0.44, 0.66, n1 * 0.72 + n2 * 0.28 + steep * 0.8) * (1.0 - trk);
#elif THEME == 3
  // a level concrete yard with asphalt lanes between the courses; every heap is earth that was trucked in
  float quay = step(wp.z, -188.6), zz = mod(wp.z + 130.0, 140.0), lane3 = smoothstep(112.6, 112.8, zz) * smoothstep(124.6, 124.4, zz); trk = max(trk, max(smoothstep(0.004, 0.05, steep), smoothstep(0.42, 0.72, trk + n2 * 0.5 + n3 * 0.2) * step(0.05, trk)) * (1.0 - quay) * nw);
  float wCl = max(quay * nw, smoothstep(0.36, 0.56, steep + (n2 - 0.5) * 0.12) * (1.0 - nw)), wSt = max(lane3, smoothstep(0.70, 0.73, n1 * 0.7 + big * 0.35)) * (1.0 - trk) * nw;
#else
  float wCl = smoothstep(0.16, 0.34, steep + (n2 - 0.5) * 0.09) * (1.0 - trk);
  float wSt = smoothstep(0.42, 0.68, n1 * 0.72 + n2 * 0.28 + steep * 1.6) * (1.0 - trk) ;
#endif
  float wSa = (1.0 - wSt) * (1.0 - trk), wDt = trk;
  if (trk > 0.02 && dist < 170.0) {
    vec4 ln = lane(wp.xz); float wd = ln.y > 2500.0 ? 1.9 : 3.0; rutW = exp(-pow(abs(ln.x) / wd, 3.0)) * trk * smoothstep(170.0, 90.0, dist);
    if (rutW > 0.01) { float e = max(0.035, dist * 0.0016), a0 = groove(ln.x - e, ln.y), a1 = groove(ln.x + e, ln.y); rut = groove(ln.x, ln.y) * rutW; float sl2 = (a1 - a0) / (2.0 * e) * 0.050 * rutW; rutN = vec3(ln.z, 0.0, ln.w) * clamp(sl2, -0.9, 0.9);
      if (dist < 9.0) { float kn = smoothstep(0.35, 0.65, abs(fract(ln.y * 9.0 + floor(ln.x * 14.0) * 0.5) - 0.5) * 2.0); rut += (kn - 0.5) * 0.35 * smoothstep(-0.15, -0.5, rut) * smoothstep(9.0, 4.0, dist); } }
    if (dist < 70.0) { float s1 = min(swirl(wp.xz, 3.0), swirl(wp.xz * 1.13, 11.0)); float k = smoothstep(0.075, 0.045, s1) * smoothstep(70.0, 30.0, dist) * trk * 0.5; rut -= k * (1.0 - rutW * 0.7); }
  }
  gRut = rut; gTrk = trk; gFlat = N.y;
  // parallax and self-shadowing of the ground relief, near the camera only
  float fine = uFine * smoothstep(15.0, 7.0, dist) * (1.0 - wCl);
  if (fine > 0.01) {
    vec3 V = normalize(cameraPosition - wp), S = uNight > 0.5 ? normalize(floodAt(wp).xyz + vec3(-0.015, 0.02, 0.02)) : uSunDir; float vn = max(dot(V, N), 0.22), sn = max(dot(S, N), 0.14); vec2 vt = -(V.xz - N.xz * vn) / vn, st2 = (S.xz - N.xz * sn) / sn; const float DEP = 0.042; vec3 ww = vec3(wSa, wSt, wDt); ww /= dot(ww, vec3(1.0)) + 1e-4;
    float lodB = log2(max(max(length(gx), length(gy2)) * 0.45, 1e-6) * float(textureSize(tGroundD, 0).x) / 3.0);
    #define HG(p) (ww.x * textureLod(tGroundD, vec3((p) / 2.6, 0.0), lodB).a * 0.7 + ww.y * textureLod(tGroundD, vec3((p) / 3.4 + 0.3, 1.0), lodB).a + ww.z * textureLod(tGroundD, vec3((p) / 3.0, 2.0), lodB).a * 0.8)
    vec2 stp = vt * DEP * fine / 9.0, q = g; float hr = 1.0, hq = HG(q); for (int i = 0; i < 9; i++) { if (hq >= hr) break; hr -= 1.0 / 9.0; q += stp; hq = HG(q); }
    vec2 qp = q - stp; float a0 = hq - hr, b0 = hr + 1.0 / 9.0 - HG(qp); q = mix(q, qp, clamp(a0 / max(a0 + b0, 1e-3), 0.0, 1.0)); g = q; float h0 = HG(q), occ = 0.0;
    for (int i = 1; i <= 7; i++) { float t = float(i) / 7.0; t *= t; float hs = HG(q + st2 * DEP * t * 0.62); occ = max(occ, (hs - h0 - t * 0.62) * (1.6 - t) * 5.5); }
    micro = 1.0 - clamp(occ, 0.0, 0.92) * fine;
  }
  vec4 sd = two(0.0, g / 2.6, far), st = two(1.0, g / 3.4 + 0.3, far), dt = two(2.0, g / 3.0, far);
  // height blend
  vec4 w = vec4(wSa * (1.0 - wCl), wSt * (1.0 - wCl), wDt, wCl);
  vec4 cx = vec4(0.0), cz = vec4(0.0); vec3 cn = vec3(0.0, 0.0, 1.0); vec4 cl = vec4(0.5); vec3 bw = pow(abs(N), vec3(4.0)); bw /= bw.x + bw.z + 1e-4;
  // rock beds of uneven thickness: the height is stretched and squeezed before the scan is laid on, so the layers never repeat evenly
  float wy = wp.y + (vno(vec2(wp.y * 0.060, 7.0)) - 0.5) * 9.0 + (vno(vec2(wp.y * 0.021, 19.0)) - 0.5) * 16.0 + (n1 - 0.5) * 7.0;
  if (wCl > 0.01) { cx = two(3.0, vec2(wp.z, wy) / 7.0, far * 0.6); cz = two(3.0, vec2(wp.x, wy) / 7.0, far * 0.6); cl = cx * bw.x + cz * bw.z; }
  vec4 hh = vec4(sd.a * 0.6, st.a, dt.a * 0.85, cl.a) * 0.55 + w * 1.0; float mx = max(max(hh.x, hh.y), max(hh.z, hh.w)) - 0.16;
  vec4 b = max(hh - mx, 0.0) * step(0.004, w); b /= dot(b, vec4(1.0)) + 1e-4;
  alb = sd.rgb * b.x + st.rgb * b.y + dt.rgb * b.z + cl.rgb * b.w;
  // large-scale colour drift keeps the desert from tiling
#if THEME == 1
  vec3 red = vec3(0.97, 0.985, 1.0), pale = vec3(1.03, 1.02, 1.01); n3 = 0.7 * n3 + 0.15; alb = mix(alb, vec3(0.80, 0.815, 0.84), 0.62 * b.x); // fresh snow scatters light within itself
#elif THEME == 2
  vec3 red = vec3(0.78, 0.86, 0.66), pale = vec3(1.16, 1.12, 0.84);
#elif THEME == 3
  vec3 red = vec3(0.86, 0.86, 0.88), pale = vec3(1.10, 1.08, 1.03);
  if (nw > 0.0) { // slab joints, each slab its own shade, painted lanes, oil and tyre marks
    vec2 sl6 = wp.xz / 6.0, fj = abs(fract(sl6) - 0.5) * 6.0; float px = max(length(gx), length(gy2)), jn = 3.0 - max(fj.x, fj.y), sa = b.x * nw; alb *= mix(1.0, 0.84 + 0.30 * h21(floor(sl6) + 3.0), sa); alb *= 1.0 - 0.62 * sa * smoothstep(0.035 + px, 0.012, jn) * min(1.0, 0.045 / max(px, 0.02));
    float oil = smoothstep(0.66, 0.80, vno(wp.xz * 0.31 + 40.0) * 0.7 + n3 * 0.3), sk = smoothstep(0.62, 0.74, vno(vec2(wp.x * 0.020, wp.z * 2.3)) * 0.6 + vno(vec2(wp.x * 0.05, wp.z * 0.5)) * 0.4); alb *= 1.0 - (0.45 * oil + 0.30 * sk) * (b.x + b.y) * nw;
    float wear = smoothstep(0.30, 0.55, n3 * 0.5 + st.a * 0.6), ed = min(abs(zz - 113.2), abs(zz - 124.0)), ce = abs(zz - 118.6), li = smoothstep(0.085 + px, 0.065, ed), da = smoothstep(0.075 + px, 0.055, ce) * step(0.45, fract(wp.x / 7.0)); alb = mix(alb, vec3(0.50, 0.35, 0.035), li * wear * 0.85 * (1.0 - trk)); alb = mix(alb, vec3(0.62), da * wear * 0.85 * (1.0 - trk)); }
  if (nw < 1.0) { vec3 hill = mix(vec3(0.075, 0.095, 0.035), vec3(0.17, 0.15, 0.075), smoothstep(0.3, 0.7, n1 * 0.5 + big * 0.5)); alb = mix(mix(hill, vec3(0.22, 0.215, 0.20) * (0.7 + 0.5 * n2), wCl), alb, nw); }
#else
  vec3 red = vec3(1.10, 0.86, 0.72) * uSoil, pale = vec3(1.20, 1.10, 0.98) * uSoil;
#endif
  alb *= mix(red, pale, smoothstep(0.25, 0.8, big * 0.6 + n1 * 0.4)) 
#if THEME == 1
 * (0.95 + 0.08 * mix(n2, n3, 0.35));
#else
 * (0.82 + 0.36 * mix(n2, n3, 0.35));
#endif
 
  { float damp = smoothstep(0.40, 0.72, n1 * 0.55 + n2 * 0.30 + rutW * 0.30); alb *= mix(vec3(1.0), DAMP(damp), trk); alb *= 1.0 + clamp(rut, -1.0, 0.5) * vec3(0.40, 0.42, 0.44); gBakedSun *= micro; gBakedAO *= 1.0 + clamp(rut, -1.0, 0.0) * 0.35; }
#if THEME == 1
  if (wCl > 0.01) { float along = dot(wp.xz, vec2(bw.z, bw.x)), st0 = vno(vec2(along * 0.30, wp.y * 0.03)), ice = smoothstep(0.62, 0.80, vno(vec2(along * 0.75, wp.y * 0.07)) * 0.6 + vno(vec2(along * 0.21, wp.y * 0.05 + 3.0)) * 0.4); vec3 c = alb * (0.70 + 0.55 * st0) * vec3(0.92, 0.97, 1.05);
    alb = mix(alb, mix(c, vec3(0.62, 0.72, 0.80), ice * 0.35), b.w); }
#elif THEME == 3
  if (wCl > 0.01 && nw > 0.0) alb *= mix(1.0, mix(0.35, 0.9, smoothstep(0.2, 2.2, wp.y)), b.w);
#elif THEME == 2
  if (wCl > 0.01) { float mo = smoothstep(0.35, 0.7, vno(wp.xz * 0.6) * 0.5 + vno(vec2(wp.x + wp.z, wp.y) * 0.9) * 0.5); alb = mix(alb, alb * mix(vec3(0.88, 0.88, 0.90), vec3(0.60, 0.78, 0.42), mo), b.w); }
#else
  if (wCl > 0.01) { float band = vno(vec2(wy * 0.55, 3.0)), bed = vno(vec2(wy * 0.105, 41.0)), bed2 = vno(vec2(wy * 0.21, 67.0)); vec3 c = alb * (0.80 + 0.40 * band);
    c = mix(c, vec3(dot(c, vec3(0.45, 0.42, 0.13))) * vec3(1.42, 1.12, 0.84), smoothstep(0.62, 0.74, bed) * 0.75); // pale sandstone beds
    c *= mix(vec3(1.0), vec3(0.66, 0.50, 0.47), smoothstep(0.60, 0.70, bed2) * 0.7); // dark iron-rich beds
    float along = dot(wp.xz, vec2(bw.z, bw.x)), st0 = vno(vec2(along * 0.42, wp.y * 0.035)), st1 = vno(vec2(along * 0.13 + 9.0, wp.y * 0.02)); c *= 1.0 - 0.42 * smoothstep(0.50, 0.82, st0 * 0.55 + st1 * 0.45); // desert varnish running down the face
    alb = mix(alb, c, b.w); }
#endif
#if THEME > 0
  // woods beyond the last planted tree
  { float sf = smoothstep(TREES, TREES + 700.0, max(dist, length(wp.xz))) * (1.0 - wCl * 0.85); if (sf > 0.01) { float line = smoothstep(WOODLINE, WOODLINE - 130.0, wp.y + (big - 0.5) * 160.0), pat = smoothstep(WOODGAP, WOODGAP + 0.22, vno(wp.xz * 0.0062 + 3.0) * 0.6 + vno(wp.xz * 0.021) * 0.4), t = vno(wp.xz * 0.11) * 0.6 + n2 * 0.4; alb = mix(alb, vec3(0.022, 0.036, 0.016) * (0.55 + 0.95 * t), sf * line * pat * 0.93); gBakedAO *= 1.0 - 0.3 * sf * line * pat; } }
#endif
#if THEME == 0
  // scrub too far off to be drawn as plants still darkens the open ground in patches
  { float sf = smoothstep(90.0, 170.0, dist) * (1.0 - smoothstep(900.0, 1500.0, dist)) * (1.0 - wCl) * (1.0 - trk) * smoothstep(0.86, 0.95, N.y); if (sf > 0.01) { float px = max(length(gx), length(gy2)), dots = smoothstep(0.60, 0.76, vno(wp.xz * 0.62 + 17.0)), avg = 0.16; dots = mix(dots, avg, smoothstep(0.5, 2.5, px)); float pat = smoothstep(0.38, 0.62, n1 * 0.5 + n2 * 0.5); alb = mix(alb, vec3(0.085, 0.080, 0.042), dots * (0.25 + 0.75 * pat) * 0.62 * sf); } }
#endif
  // detail normals
  float dn = 1.0 - smoothstep(22.0, 130.0, dist);
  float fn = smoothstep(8.0, 40.0, dist) * 0.6; mat2 RN = mat2(0.788, 0.616, -0.616, 0.788); vec2 gr = RN * g;
  vec3 a1 = mix(texture(tGroundN, vec3(g / 2.6, 0.0)).rgb, texture(tGroundN, vec3(gr / 9.1, 0.0)).rgb, fn) * b.x + mix(texture(tGroundN, vec3(g / 3.4 + 0.3, 1.0)).rgb, texture(tGroundN, vec3(gr / 11.0, 1.0)).rgb, fn) * b.y + mix(texture(tGroundN, vec3(g / 3.0, 2.0)).rgb, texture(tGroundN, vec3(gr / 10.3, 2.0)).rgb, fn) * b.z + vec3(0.5, 0.5, 0.9) * b.w;
  vec3 d = unN(a1); gR = a1.b;
  vec3 Tn = normalize(vec3(1.0, sl.x, 0.0)), Bn = normalize(vec3(0.0, sl.y, 1.0));
  tNor = normalize(N * d.z + (Tn * d.x - Bn * d.y) * dn * 1.2 - rutN); gR -= trk * 0.10 * smoothstep(0.5, 0.75, n1 * 0.6 + n2 * 0.4);
  if (wCl > 0.01) {
    vec3 px = texture(tGroundN, vec3(vec2(wp.z, wy) / 7.0, 3.0)).rgb, pz = texture(tGroundN, vec3(vec2(wp.x, wy) / 7.0, 3.0)).rgb; vec3 ex = unN(px), ez = unN(pz);
    vec3 cN = normalize(N + (vec3(0.0, ex.y, ex.x) * bw.x + vec3(ez.x, ez.y, 0.0) * bw.z) * 1.1);
    tNor = normalize(mix(tNor, cN, b.w)); gR = mix(gR, px.b * bw.x + pz.b * bw.z, b.w);
  }
#if THEME == 1
  { // ledges and hollows of the rock hold snow
    float led = smoothstep(0.42, 0.62, tNor.y + (n3 - 0.5) * 0.30 + (n2 - 0.5) * 0.12 - smoothstep(0.35, 0.6, steep) * 0.10) * max(b.w, b.y * 0.8); alb = mix(alb, vec3(0.80, 0.82, 0.86), led); gR = mix(gR, 0.72, led); tNor = normalize(mix(tNor, N, led * 0.6)); }
#endif
  float cav = clamp(dot(vec4(sd.a, st.a, dt.a, cl.a), b) * 1.1 + 0.45, 0.0, 1.0); gBakedAO *= mix(1.0, cav, 0.6);
  gN = normalize((viewMatrix * vec4(tNor, 0.0)).xyz);
}
#endif
`;

function ringGeometry(half, hole) {
  // Lattice in units of the ring's cell; y=1 marks the skirt that hides cracks.
  const pos = [], idx = [], id = new Map(), at = (x, z, s) => { const k = `${x},${z},${s}`; let i = id.get(k); if (i === undefined) { i = pos.length / 3; pos.push(x, s, z); id.set(k, i); } return i; };
  for (let z = -half; z < half; z++) for (let x = -half; x < half; x++) {
    if (hole && x >= -hole && x < hole && z >= -hole && z < hole) continue;
    const a = at(x, z, 0), b = at(x + 1, z, 0), c = at(x, z + 1, 0), d = at(x + 1, z + 1, 0);
    if ((x + z) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  for (let i = -half; i < half; i++) for (const [p, q] of [[[i, -half], [i + 1, -half]], [[i + 1, half], [i, half]], [[-half, i + 1], [-half, i]], [[half, i], [half, i + 1]]]) {
    const a = at(p[0], p[1], 0), b = at(q[0], q[1], 0), c = at(p[0], p[1], 1), d = at(q[0], q[1], 1); idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx); return g;
}

export class World {
  constructor(renderer, scene, field, tier, look = {}) { Object.assign(this, { renderer, scene, field, tier, look, root: scene }); this.last = new THREE.Vector3(1e9, 0, 0); this.lastCell = null; }

  async load() {
    this.watchShaders(); const t = this.tier, k = t.tex === '4k' ? '2k' : t.tex, f = this.field;
    const o = { repeat: true, aniso: t.tex === '1k' ? 4 : 12 };
    const names = this.look.ground || ['sand', 'stony', 'dirt', 'cliff'];
    const tasks = names.flatMap((n) => ['d', 'n'].map((c) => bitmap(`${A}tex/${n}_${c}${k}.webp`).then((b) => { tick(); return b; })));
    const [maps, geos] = await Promise.all([Promise.all(tasks), Promise.all((this.look.files || ['rock.glb', 'misc.glb', 'plant.glb']).map((n) => geometries(n)))]);
    this.geo = Object.assign({}, ...geos);
    const u = this.tu = {
      uHNear: { value: dataTex(f.near, 2048, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter) },
      uHFar: { value: dataTex(f.far, 1024, THREE.RedFormat, THREE.FloatType, THREE.NearestFilter) },
      uSNear: { value: slopeTex(f.near, 2048, 0.5) }, uSFar: { value: slopeTex(f.far, 1024, 8) },
    };
    u.uRut = { value: this.lanes() }; u.uSoil = { value: new THREE.Vector3(...(this.look.soil || [1, 1, 1])) }; U.uFine.value = t.fine ? 1 : 0;
    for (const [c, j] of [['D', 0], ['N', 1]]) { const T = layers(this.renderer, maps[j].width, c === 'D', o.aniso); names.forEach((n, i) => T.put(i, maps[i * 2 + j])); T.done(); u['tGround' + c] = { value: T.tex }; }
    const half = t.tex === '1k' ? 64 : 96, levels = t.tex === '1k' ? 9 : 8; this.rings = []; this.half = half;
    const g0 = ringGeometry(half, 0), g1 = ringGeometry(half, half / 2 - 1);
    for (let i = 0; i < levels; i++) {
      const own = { uOrigin: { value: new THREE.Vector2() }, uCell: { value: 0.5 * 2 ** i }, uHalf: { value: half } };
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 }); m.defines.THEME = this.look.theme || 0;
      patch(m, {
        baked: 'ground', uniforms: { ...u, ...own }, vHead: T_VHEAD, vMain: T_VMAIN, fHead: T_FHEAD, key: 'terrain' + (this.look.theme || 0),
        fMap: 'vec3 gAlb; ground(gAlb); diffuseColor.rgb = gAlb;', fRough: 'float roughnessFactor = clamp(gR * 0.75 + 0.28, 0.45, 1.0);', fNormal: 'normal = gN;',
        // soaked soil, and water standing in the ruts and hollows of level ground
        fWet: `if (uWet > 0.0) { vec2 p = vWP.xz; float d = distance(vWP, cameraPosition), lv = smoothstep(0.975, 0.9965, gFlat), h = wn(p * 0.23) * 0.56 + wn(p * 0.71 + 5.0) * 0.30 + wn(p * 2.9 + 11.0) * 0.14 - gRut * 0.10 + gTrk * 0.05;
          float pud = lv * smoothstep(0.560, 0.615, h) * uWet, rim = lv * smoothstep(0.44, 0.58, h) * uWet; diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50, 0.46, 0.44), uWet * (0.62 + 0.38 * rim)); roughnessFactor = mix(roughnessFactor, clamp(roughnessFactor * 0.62 - 0.10 * rim, 0.22, 1.0), uWet);
          vec2 rp = uRain > 0.0 ? ripple(p, uTime) * uRain * smoothstep(34.0, 10.0, d) * 0.16 : vec2(0.0); vec3 wN = normalize(vec3(rp.x, 1.0, rp.y)); diffuseColor.rgb = mix(diffuseColor.rgb, ${this.look.theme ? 'vec3(0.030, 0.030, 0.026)' : 'vec3(0.050, 0.030, 0.020)'}, pud * 0.80); roughnessFactor = mix(roughnessFactor, 0.045, pud); normal = normalize(mix(normal, (viewMatrix * vec4(wN, 0.0)).xyz, pud * 0.985)); gMirror = pud; }`,
      });
      const me = new THREE.Mesh(i ? g1 : g0, m); me.frustumCulled = false; me.receiveShadow = i < 3; me.renderOrder = 2; this.root.add(me);
      this.rings.push({ me, own, cell: 0.5 * 2 ** i });
    }
    await Promise.all([this.buildInstances(), this.buildCourse(), this.extras && this.extras()]);
    this.buildSky();
  }
  slopes() { return slopeTex(this.field.near, 2048, 0.5); }
  /** Lateral offset and distance along the riding line, one metre per texel: drives tyre ruts. */
  lanes() {
    const N = 1024, o = new Float32Array(N * N * 2), best = new Float32Array(N * N).fill(1e9); for (let i = 0; i < N * N; i++) o[i * 2] = 99;
    const T = this.field.info.track; let s = 0;
    for (let k = 0; k < T.length; k++) { const a = T[k], b = T[(k + 1) % T.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz); if (L > 6 || L < 1e-3) { s += L; continue; } const R = 9, x0 = Math.floor(Math.min(a[0], b[0]) - R + 511.5), x1 = Math.ceil(Math.max(a[0], b[0]) + R + 511.5), z0 = Math.floor(Math.min(a[1], b[1]) - R + 511.5), z1 = Math.ceil(Math.max(a[1], b[1]) + R + 511.5);
      for (let j = Math.max(0, z0); j <= Math.min(N - 1, z1); j++) for (let i = Math.max(0, x0); i <= Math.min(N - 1, x1); i++) { const px = i - 511.5 - a[0], pz = j - 511.5 - a[1], t = clamp((px * dx + pz * dz) / (L * L), 0, 1), ex = px - dx * t, ez = pz - dz * t, d = Math.hypot(ex, ez), c = j * N + i; if (d < best[c]) { best[c] = d; o[c * 2] = (px * dz - pz * dx) / L; o[c * 2 + 1] = s + t * L; } } s += L; }
    if (!this.look.theme && !this.look.bare) for (let j = 460; j < 560; j++) for (let i = 420; i < 600; i++) { const x = i - 511.5, z = j - 511.5; if (Math.abs(x + 5) > 78 || Math.abs(z - 8) > 34 && z < -44) continue; let l = 99; for (const q of [-34, -8, 40]) if (Math.abs(z - q) < Math.abs(l)) l = z - q; const c = j * N + i; if (Math.abs(l) < 7 && best[c] > 7) { o[c * 2] = l; o[c * 2 + 1] = 3000 + x + (Math.abs(z + 34) < 8 ? 0 : z > 20 ? 700 : 350); } }
    return dataTex(o, N, THREE.RGFormat, THREE.FloatType, THREE.NearestFilter);
  }
  /** Falls back to a plain ground when the driver refuses the full shader. */
  watchShaders() {
    const d = this.renderer.debug; d.onShaderError = (g, p, v, f) => { const terrain = /uFarMaps/.test(g.getShaderSource(f) || ''), why = [g.getProgramInfoLog(p), g.getShaderInfoLog(v), g.getShaderInfoLog(f)].join(' ').trim().slice(0, 600); console.error('Shader refused:', terrain ? 'ground' : 'other', why); if (terrain && !this.lite) { this.lite = true; setTimeout(() => { for (const r of this.rings) { r.me.material.defines = { ...r.me.material.defines, GROUND_LITE: 1 }; r.me.material.needsUpdate = true; } }, 0); } };
  }
  /** Swap in the 4K sets one at a time once play has started. */
  async stream4k(onStep) {
    for (const c of ['D', 'N']) try {
      let T = null;
      for (const [i, n] of (this.look.ground || ['sand', 'stony', 'dirt', 'cliff']).entries()) {
        const b = await bitmap(`${A}tex/${n}_${c.toLowerCase()}4k.webp`); T ||= layers(this.renderer, b.width, c === 'D', 16); T.put(i, b);
        if (i === 3) { T.done(); const u = this.tu['tGround' + c], old = u.value; u.value = T.tex; this.renderer.getContext().deleteTexture(old.sourceTexture); }
        onStep && onStep(); await new Promise((r) => setTimeout(r, 250));
      }
    } catch (e) { console.info('4K', c, 'not here, keeping 2K'); }
  }

  // ---------------------------------------------------------------- sky and light
  buildSky() {
    const g = new THREE.SphereGeometry(1, 48, 32);
    this.skyU = { tSky: { value: null }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uNight: U.uNight, uSunU: { value: 0.638 }, uGain: { value: 1 }, uDisc: { value: new THREE.Vector3() }, uGround: { value: new THREE.Color(0.3, 0.17, 0.1) }, uEnv: { value: 0 }, uSat: { value: 1 }, uRain: U.uRain, uHaze: U.uHaze, uHazeSun: U.uHazeSun };
    const m = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, depthTest: true, toneMapped: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform sampler2D tSky; uniform vec3 uSun, uDisc, uGround, uHaze, uHazeSun; uniform float uSunU, uGain, uEnv, uNight, uSat, uRain; float h3(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        // one layer of stars: s cells per unit, share of cells left empty, dot radius
        vec3 stars(vec3 d, float s, float empty, float r){ vec3 g = d * s, id = floor(g), q = fract(g) - 0.5; vec3 j = vec3(h3(id + 3.1), h3(id + 7.7), h3(id + 1.3)) - 0.5; float m = pow(h3(id + 9.2), 5.0); return step(empty, h3(id)) * smoothstep(r + m * 0.08, 0.0, length(q - j * 0.6)) * (0.10 + 1.6 * m) * mix(vec3(1.0, 0.82, 0.66), vec3(0.72, 0.84, 1.0), h3(id + 5.0)); }
        void main(){ vec3 d = normalize(vD); float az = atan(d.z, d.x) - atan(uSun.z, uSun.x); float el = asin(clamp(d.y, -1.0, 1.0)) * 57.29578;
          float u = fract(uSunU + az / 6.2831853); float v = clamp((90.0 - el) / 94.0, 0.001, 0.999);
          vec2 gx = dFdx(vec2(u, v)), gy = dFdy(vec2(u, v)); gx.x -= floor(gx.x + 0.5); gy.x -= floor(gy.x + 0.5); vec3 c = textureGrad(tSky, vec2(u, v), gx, gy).rgb; c = 8.0 * pow(c, vec3(2.4)) * uGain; c = max(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, uSat), 0.0);
          if (uNight > 0.5) { float cl = dot(c, vec3(0.3, 0.6, 0.1)); vec3 g = d * 120.0, id = floor(g), q = fract(g) - 0.5; float h = h3(id); vec3 j = vec3(h3(id + 3.1), h3(id + 7.7), h3(id + 1.3)) - 0.5; float mag = pow(h3(id + 9.2), 6.0);
            float st = step(0.978, h) * smoothstep(0.13 + mag * 0.09, 0.0, length(q - j * 0.6)) * (0.22 + 3.2 * mag) * (1.0 - smoothstep(0.25, 0.9, cl * 0.45)) * (1.0 - uEnv);
            c = mix(vec3(0.030, 0.040, 0.070), vec3(0.0055, 0.0085, 0.020), smoothstep(0.0, 0.75, d.y)) + min(c, vec3(3.0)) * vec3(0.0065, 0.0080, 0.0125) + st * mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.85, 1.0), h3(id + 5.0));
            if (uEnv < 0.5 && d.y > 0.0) { // the Milky Way, with its dark dust lanes, and the fainter stars around it
              const vec3 MW = vec3(0.5345, 0.4676, 0.7040); float x = dot(d, MW), w = exp(-x * x * 16.0), core = exp(-x * x * 90.0), n = n3(d * 6.0) * 0.5 + n3(d * 13.0 + 4.0) * 0.3 + n3(d * 29.0 + 9.0) * 0.2, lane = smoothstep(0.44, 0.62, n3(d * 9.0 + 21.0) * 0.6 + n3(d * 21.0 + 2.0) * 0.4) * core;
              float hi = smoothstep(0.02, 0.35, d.y); c += (vec3(0.030, 0.034, 0.050) * w + vec3(0.075, 0.062, 0.060) * core) * (0.25 + 0.75 * smoothstep(0.25, 0.80, n)) * (1.0 - 0.8 * lane) * hi;
              c += (stars(d, 210.0, 0.962 - 0.05 * w, 0.21) * 3.2 + stars(d.zxy, 330.0, 0.950 - 0.10 * w, 0.26) * 1.5) * hi * (1.0 - 0.6 * lane); } }
          if (uNight > 0.5) c = mix(c, vec3(0.012, 0.015, 0.024) * (0.6 + 0.8 * n3(d * vec3(3.0, 7.0, 3.0) + 3.0)), min(uRain, 0.97));
          float s = max(dot(d, uSun), 0.0);
          vec3 hz = mix(uHaze, uHazeSun, 0.18 * s + 0.82 * pow(s, 9.0));
          c = mix(c, hz, exp(-max(el, 0.0) * 0.50) * 0.55);
          c += uDisc * smoothstep(0.99990, 0.99997, s) + uDisc * 0.010 * pow(s, 900.0);
          if (d.y < 0.0) c = mix(hz, uGround, uEnv * smoothstep(0.0, 0.10, -d.y));
          gl_FragColor = vec4(min(c, vec3(60.0)), 1.0); }`,
    });
    this.sky = new THREE.Mesh(g, m); this.sky.frustumCulled = false; this.sky.renderOrder = 1; this.root.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); const S = this.sun.shadow, e = 27;
    this.sun.castShadow = true; S.mapSize.set(this.tier.shadow, this.tier.shadow); Object.assign(S.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 190 });
    S.bias = -0.00025; S.normalBias = 0.022; S.radius = 2.2; this.root.add(this.sun, this.sun.target);
    this.skies = {}; this.envs = {};
  }
  async setTime(name) {
    const T = TIMES[name]; this.time = T; this.timeName = T.base;
    if (!this.skies[name]) { const t = await texture(`${T.sky}.webp`, { dir: 'world/', repeat: false, silent: true }); t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; this.skies[name] = t; }
    const night = T.base === 'night'; if (night) this.bakeFloods(); U.uNight.value = night ? 1 : 0; U.uFlC.value.setRGB(...T.sun).multiplyScalar(T.sunI); if (this.glow) this.glow.visible = night; if (this.flashes) this.flashes.visible = night;
    const [el, az] = this.field.info.sun[T.base] || [T.el, T.az], e = el * Math.PI / 180;
    U.uSunDir.value.set(Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)); U.uTOD.value.set(T.base === 'golden' ? 1 : 0, T.base === 'golden' ? 0 : 1);
    U.uHaze.value.setRGB(...T.haze); U.uHazeSun.value.setRGB(...T.hazeSun); U.uFog.value = T.fog;
    const s = this.skyU; s.uSun.value.copy(U.uSunDir.value); s.tSky.value = this.skies[name]; s.uSunU.value = T.sunU; s.uGain.value = T.skyGain; s.uSat.value = T.sat || 1; s.uDisc.value.set(...T.disc);
    this.sun.color.setRGB(...T.sun); this.sun.intensity = T.dl || T.sunI;
    if (!this.envs[name]) {
      const pm = new THREE.PMREMGenerator(this.renderer), sc = new THREE.Scene(), d = new THREE.Mesh(this.sky.geometry, this.sky.material); d.scale.setScalar(50); sc.add(d); d.frustumCulled = false;
      const disc = s.uDisc.value.clone(); s.uDisc.value.set(0, 0, 0); s.uEnv.value = 1;
      s.uGround.value.setRGB(...T.ground);
      this.envs[name] = pm.fromScene(sc, 0, 0.1, 100).texture; s.uEnv.value = 0; s.uDisc.value.copy(disc);
    }
    this.scene.environment = this.envs[name]; if (this.onTime) this.onTime(T); this.scene.environmentIntensity = T.env; this.bakeStatic();
    this.lastCell = null;
  }

  /** Lighting masts beside the track and around the jumps. Each entry: lamp head position and the point it is aimed at. */
  floodPlan() {
    if (this.floods) return this.floods; const T = this.field.info.track, N = T.length, f = this.field, L = this.floods = []; const add = (x, z, tx, tz, k = 1) => { const y = f.terrain(x, z); L.push({ x, z, y, h: 10.1, tx, tz, k }); };
    for (let i = 8, s = 1; i < N - 8; i += 27, s = -s) { const a = T[i], b = T[(i + 3) % N], h = Math.atan2(b[0] - a[0], b[1] - a[1]); for (const q of [s, -s]) { const x = a[0] + Math.cos(h) * q * 11.5, z = a[1] - Math.sin(h) * q * 11.5; let ok = true; for (const t of T) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < 100) { ok = false; break; } if (!ok || (Math.abs(x + 5) < 92 && z > -60 && z < 76)) continue; const m = T[(i + 4) % N]; add(x, z, m[0], m[1]); break; } }
    for (const [x, z, tx, tz] of [[-74, -46, -45, -10], [80, -46, 50, -10], [-60, 62, -40, 25], [80, 62, 50, 25], [-22, -47.5, -10, -8], [30, -47.5, 24, -8], [2, 66, 0, 24], [40, 66, 34, 30], [-32, 66, -24, 30], [84, 8, 50, 12], [-88, 8, -50, 12]]) { add(x, z, tx, tz, 0.72); L.at(-1).pad = true; }
    return L;
  }
  /** Sums every lamp into one map: direction towards the light and its brightness, with hills casting shadows. */
  bakeFloods() {
    if (U.uFlood.value) return; const N = 512, C = 1024 / N, D = new Float32Array(N * N * 4), f = this.field;
    for (const l of this.floodPlan()) {
      const R = l.pad ? 74 * Math.sqrt(l.k) : 60, pw = l.pad ? 1 : 0.60, low = l.pad ? 0.12 : 0.03, hy = l.y + l.h, ax = l.tx - l.x, ay = f.terrain(l.tx, l.tz) - hy, az = l.tz - l.z, al = Math.hypot(ax, ay, az);
      const i0 = Math.max(0, Math.floor((l.x - R + 512) / C)), i1 = Math.min(N - 1, Math.ceil((l.x + R + 512) / C)), j0 = Math.max(0, Math.floor((l.z - R + 512) / C)), j1 = Math.min(N - 1, Math.ceil((l.z + R + 512) / C));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * C - 512, z = (j + 0.5) * C - 512, dx = x - l.x, dz = z - l.z, r = Math.hypot(dx, dz); if (r > R) continue; const y = f.terrain(x, z) + 0.6, dy = y - hy, d = Math.hypot(dx, dy, dz), c = (dx * ax + dy * ay + dz * az) / (d * al);
        const cone = low + (1 - low) * Math.min(1, Math.max(0, (c - 0.05) / 0.70)) ** 1.3, e = l.k * pw * cone * (1000 / (d * d + 520)) * (1 - (r / R) ** 4); if (e < 0.004) continue; let v = 1; for (let s = 1; s < 8; s++) { const t = s / 8, g = f.terrain(x - dx * t, z - dz * t) - (y - dy * t); if (g > 0) { v = Math.min(v, Math.max(l.pad ? 0.30 : 0.12, 1 - g * 0.9)); } }
        const k = e * v, o = (j * N + i) * 4; D[o] -= dx / d * k; D[o + 1] -= dy / d * k; D[o + 2] -= dz / d * k; D[o + 3] += k;
      }
    }
    this.floodData = D; const H = new Uint16Array(D.length); for (let i = 0; i < D.length; i++) H[i] = THREE.DataUtils.toHalfFloat(D[i]);
    const t = new THREE.DataTexture(H, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uFlood.value = t; this.buildGlow();
  }
  floodAt(x, z) { const D = this.floodData, N = 512; if (!D) return [0, 1, 0, 0]; const u = Math.min(N - 2, Math.max(0, (x + 512) / 2 - 0.5)), v = Math.min(N - 2, Math.max(0, (z + 512) / 2 - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = (j * N + i) * 4; return [0, 1, 2, 3].map((k) => (D[o + k] * (1 - a) + D[o + 4 + k] * a) * (1 - b) + (D[o + N * 4 + k] * (1 - a) + D[o + N * 4 + 4 + k] * a) * b); }
  /** The lamps themselves: a hot core and a dusty halo that dim when seen from behind. */
  buildGlow() {
    const L = this.floods, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const P = [], A = [];
    for (const l of L) { const h = Math.atan2(l.tx - l.x, l.tz - l.z); for (const u of [-1.15, 0, 1.15]) { P.push(l.x + Math.cos(h) * u + Math.sin(h) * 0.35, l.y + l.h - 0.15, l.z - Math.sin(h) * u + Math.cos(h) * 0.35, 0); A.push(Math.sin(h), Math.cos(h)); } P.push(l.x + Math.sin(h) * 0.5, l.y + l.h - 0.1, l.z + Math.cos(h) * 0.5, 1); A.push(Math.sin(h), Math.cos(h)); }
    g.setAttribute('ip', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('ia', new THREE.InstancedBufferAttribute(new Float32Array(A), 2)); g.instanceCount = P.length / 4;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'attribute vec4 ip; attribute vec2 ia; varying vec2 v; varying float k, h; void main(){ v = position.xy; h = ip.w; vec3 c = cameraPosition - ip.xyz; float d = length(c); float f = dot(normalize(c.xz), ia); k = mix(smoothstep(-0.05, 0.35, f), 0.18 + 0.82 * smoothstep(-0.5, 0.9, f), h); float r = mix(0.42, 5.5, h) * (1.0 + d * mix(0.004, 0.006, h)); vec4 mv = viewMatrix * vec4(ip.xyz, 1.0); mv.xy += position.xy * r; mv.z += mix(0.3, 1.2, h); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 v; varying float k, h; void main(){ float d = length(v); if (d > 1.0) discard; float a = h < 0.5 ? smoothstep(1.0, 0.45, d) * 22.0 : (pow(1.0 - d, 3.0) * 0.55 + pow(1.0 - d, 14.0) * 1.6); gl_FragColor = vec4(vec3(1.0, 0.90, 0.74) * a * k, 1.0); }' });
    this.glow = new THREE.Mesh(g, m); this.glow.frustumCulled = false; this.glow.renderOrder = 19; this.root.add(this.glow);
  }

  /** Phones and cameras going off in the crowd after dark; more of them when it cheers. */
  buildFlashes(P) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('ip', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.instanceCount = P.length / 4;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { uTime: U.uTime, uCheer: U.uCheer },
      vertexShader: 'attribute vec4 ip; uniform float uTime, uCheer; varying vec2 v; varying float k; void main(){ float t = uTime * 1.6 + ip.w * 31.0, n = floor(t); float r = fract(sin(n * 12.9898 + ip.w * 781.233) * 43758.5453); k = r < 0.010 + 0.14 * min(uCheer, 1.0) ? exp(-fract(t) * 11.0) : 0.0; v = position.xy; if (k < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec4 mv = viewMatrix * vec4(ip.xyz, 1.0); float d = length(mv.xyz); mv.xy += position.xy * (0.40 + d * 0.016); mv.z += 0.3; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 v; varying float k; void main(){ float d = length(v); if (d > 1.0) discard; float s = pow(max(0.0, 1.0 - abs(v.x)), 5.0) * exp(-abs(v.y) * 30.0) + pow(max(0.0, 1.0 - abs(v.y)), 5.0) * exp(-abs(v.x) * 30.0); gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * (pow(1.0 - d, 6.0) * 14.0 + s * 3.0 + pow(1.0 - d, 2.0) * 0.12) * k, 1.0); }' });
    this.flashes = new THREE.Mesh(g, m); this.flashes.frustumCulled = false; this.flashes.renderOrder = 19; this.flashes.visible = U.uNight.value > 0.5; this.root.add(this.flashes);
  }

  /** Long shadows of everything that never moves (ramps, venue, flags), rendered once per time of day. */
  bakeStatic() {
    if (this.timeName === 'night') { U.uVOn.value = 0; return; }
    const d = U.uSunDir.value, c = new THREE.OrthographicCamera(); c.layers.set(1); const golden = this.timeName === 'golden', w = 96, h = golden ? 48 : 84; Object.assign(c, { left: -w, right: w, top: h, bottom: -h, near: 1, far: 420 }); c.position.set(-5, 2, 10).addScaledVector(d, 210); c.lookAt(-5, 2, 10); c.updateProjectionMatrix(); c.updateMatrixWorld();
    if (!this.sRT) { const S = this.tier.tex === '1k' ? 2048 : 4096, dt = new THREE.DepthTexture(S, S); dt.compareFunction = THREE.LessEqualCompare; dt.magFilter = dt.minFilter = THREE.LinearFilter; this.sRT = new THREE.WebGLRenderTarget(S, S, { depthTexture: dt, depthBuffer: true, generateMipmaps: false }); this.sMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); }
    const R = this.renderer, old = this.scene.overrideMaterial, env = this.scene.environment, sh = R.shadowMap.autoUpdate; U.uVOn.value = 0; this.scene.overrideMaterial = this.sMat; R.shadowMap.autoUpdate = false; R.setRenderTarget(this.sRT); R.clear(); R.render(this.scene, c); R.setRenderTarget(null); this.scene.overrideMaterial = old; R.shadowMap.autoUpdate = sh;
    U.uVS.value = this.sRT.depthTexture; U.uVM.value.makeTranslation(0.5, 0.5, 0.5).multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5)).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); U.uVOn.value = 1;
  }

  // ---------------------------------------------------------------- instances
  async buildInstances() {
    const kinds = {}; const tex = {};
    const load = (n) => (tex[n] ||= Promise.all([texture(`${n}_d.webp`, { srgb: true, repeat: true }), texture(`${n}_n.webp`, { repeat: true })])), texOf = this.look.texOf || ((n) => n);
    const plants = this.look.plants || { rooibos: 1, othonna: 1, searsia: 1, grass: 1, quiver_01: 1, quiver_02: 1 };
    const matFor = async (n) => {
      const [d, nm] = await load(texOf(n)), leafy = plants[n], stiff = /leaf$/.test(texOf(n));
      const m = new THREE.MeshStandardMaterial({ map: d, metalness: 0, roughness: 1, side: leafy ? THREE.DoubleSide : THREE.FrontSide, alphaTest: leafy ? 0.45 : 0 });
      const base = n[0];
      patch(m, {
        baked: 'object', bakedOffset: leafy ? 0.9 : 1.6, uniforms: { tNR: { value: nm }, uWind: U.uWind }, key: 'inst' + (leafy ? (n === 'grass' ? 'g' : stiff ? 't' : 'p') : this.look.theme === 1 ? 's' : 'r') + (n.startsWith('boulder') || n[0] === 'c' ? 'c' + (this.look.theme || 0) : ''), snow: leafy ? (stiff ? 0.75 : 0.5) : 1, snowLeaf: !!leafy,
        vHead: 'uniform vec2 uWind;' + (stiff ? ' varying vec3 vCrown;' : ''), vMain: stiff ? `{ vCrown = normalize(mat3(instanceMatrix) * vec3(position.x, 0.55 * length(position.xz) + 0.35, position.z)); vec3 o = vec3(instanceMatrix[3]); float ph = uTime * 1.3 + o.x * 0.7 + o.z * 0.9, k = position.y * position.y * 0.00016 + length(position.xz) * 0.006; transformed.xz += uWind * k * (1.0 + sin(ph) + 0.5 * sin(ph * 2.3 + position.x * 2.0 + position.y)); }` : leafy && !n.startsWith('quiver') ? `{ vec3 o = vec3(instanceMatrix[3]); float ph = uTime * 2.1 + o.x * 0.7 + o.z * 0.9; float k = max(transformed.y, 0.0); transformed.xz += uWind * 0.045 * k * (sin(ph) + 0.5 * sin(ph * 2.7 + position.x * 9.0)); }` : '',
        fHead: `${stiff ? 'varying vec3 vCrown;' : ''} uniform sampler2D tNR; vec3 pbrT(){ return texture2D(tNR, vMapUv).rgb; }
          mat3 cotan(vec3 N, vec3 p, vec2 uv){ vec3 a = dFdx(p), b = dFdy(p); vec2 c = dFdx(uv), d = dFdy(uv); vec3 e = cross(b, N), f = cross(N, a); vec3 T = e * c.x + f * d.x, B = e * c.y + f * d.y; float i = inversesqrt(max(max(dot(T,T), dot(B,B)), 1e-12)); return mat3(T * i, B * i, N); }`,
        fRough: 'vec3 nr = pbrT(); float roughnessFactor = clamp(nr.b * 0.9 + 0.12, 0.35, 1.0);',
        fNormal: 'vec2 nx = nr.xy * 2.0 - 1.0; normal = normalize(cotan(normal, -vViewPosition, vMapUv) * vec3(nx, sqrt(max(0.05, 1.0 - dot(nx, nx)))));' + (stiff ? ' { vec3 cr = normalize((viewMatrix * vec4(normalize(vCrown), 0.0)).xyz); normal = normalize(mix(normal, cr, 0.78)); }' : ''),
        fMap: base === 'c' || n.startsWith('boulder') ? '#include <map_fragment>\n diffuseColor.rgb *= ' + (this.look.theme === 1 ? '0.0; { vec3 q = texture2D(map, vMapUv).rgb; diffuseColor.rgb = mix(vec3(dot(q, vec3(0.3, 0.6, 0.1))), q, 0.2) * vec3(0.92, 0.98, 1.06); } diffuseColor.rgb *= 1.0' : this.look.theme ? 'vec3(0.86, 0.90, 0.94)' : 'vec3(1.06, 0.92, 0.80)') + ';' : this.look.theme === 1 && !leafy ? '#include <map_fragment>\n diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.22) * vec3(0.92, 0.97, 1.05);' : leafy ? '#include <map_fragment>\n diffuseColor.a = clamp((diffuseColor.a - 0.45) / max(fwidth(diffuseColor.a), 1e-3) + 0.5, 0.0, 1.0);' : undefined,
        fLight: leafy ? `\n#if NUM_DIR_LIGHTS > 0\n { float back = pow(max(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.0), 3.0) * 0.55 + 0.12; reflectedLight.directDiffuse += directionalLights[0].color * gBakedSun * back * diffuseColor.rgb * vec3(0.55, 0.62, 0.25) * 0.32; }\n#endif` : '',
      });
      if (leafy) m.alphaToCoverage = this.tier.msaa > 0;
      return m;
    };
    this.matFor = matFor; this.lods = [];
    const inst = { ...this.field.info.inst }, frac = this.tier.plants; for (const [n, L] of Object.entries(this.scrub())) inst[n] = [...inst[n], ...L];
    for (const name in inst) {
      const list = inst[name].filter((_, i) => !plants[name] || i % 100 < frac * 100);
      const variants = Object.keys(this.geo).filter((k) => k === `${name}_0` || (new RegExp(`^${name}_[a-g]_0$`)).test(k)).map((k) => k.slice(0, -2)).sort();
      const mat = await matFor(name);
      variants.forEach((v, vi) => {
        const items = list.filter((_, i) => i % variants.length === vi).map((p) => {
          const m = new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(p[5] || 0, p[4], p[6] || 0, 'YXZ')), new THREE.Vector3(p[3], p[3], p[3]));
          return { m, x: p[0], y: p[1], z: p[2], s: p[3] };
        });
        const L = []; for (let l = 0; this.geo[`${v}_${l}`]; l++) L.push(this.geo[`${v}_${l}`][0].geo);
        const size = L[0].boundingSphere.radius;
        const max = (this.look.reach || {})[name] || { rooibos: 85, othonna: 100, searsia: 300, quiver_01: 900, quiver_02: 900 }[name] || (name.startsWith('cliff') ? 6000 : 1300);
        const steps = L.map((_, l) => (l === L.length - 1 ? max : size * [11, 34, 90][l] * 1.0));
        this.lods.push(Object.assign(this.addLod(L, mat, items, steps, true), { plant: !!plants[name] }));
      });
    }
    // Small stuff scattered procedurally around the rider
    this.scatter = [];
    const sc = async (names, tn, per, r, smin, smax, cast) => {
      const mat = await matFor(tn);
      for (const nm of names) { const gs = this.geo[`${nm}_0`]; const g1 = this.geo[`${nm}_1`]; if (!gs) continue; const cap = Math.max(8, Math.round(per / names.length));
        const mk = (g, c) => { const me = new THREE.InstancedMesh(g, mat, c); me.frustumCulled = false; me.castShadow = cast; me.receiveShadow = true; me.count = 0; this.root.add(me); return me; };
        this.scatter.push({ near: mk(gs[0].geo, cap), far: g1 ? mk(g1[0].geo, cap) : null, cap, r, smin, smax, tn, seed: this.scatter.length * 7919 + 13 }); }
    };
    const G = this.look.bare ? 0 : this.tier.grass;
    if (G) await Promise.all([
      this.look.noGrass ? 0 : sc(['grass_a', 'grass_b', 'grass_c', 'grass_d', 'grass_e'], 'grass', G, 46, 0.8, 1.7, false),
      sc(['stone_a', 'stone_b', 'stone_c', 'stone_d', 'stone_e'], 'stone', G * 0.8 * (this.look.stones ?? 1), 40, 0.5, 1.6, true),
      sc(['rock_a', 'rock_b', 'rock_c', 'rock_d'], 'rock', G * 0.16 * (this.look.stones ?? 1), 60, 0.4, 1.5, true)]);
  }
  /** Desert scrub within sight of the track: grows in patches, thicker in hollows, never on the racing line, the pad or steep ground. */
  scrub() {
    const f = this.field, T = f.info.track, R = rng(4711), out = { rooibos: [], othonna: [], searsia: [] }, near = new Map(), C = 12; // coarse grid of track points
    for (const [x, z] of T) { const k = Math.floor(x / C) * 9973 + Math.floor(z / C); (near.get(k) || near.set(k, []).get(k)).push([x, z]); }
    const clear = (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const p of near.get((i + a) * 9973 + j + b) || []) if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < 110) return false; return true; };
    const want = { rooibos: 4600, othonna: 2400, searsia: 700 }, size = { rooibos: [0.9, 2.3], othonna: [0.9, 2.6], searsia: [0.55, 1.35] };
    for (const n in want) for (let tries = 0; out[n].length < want[n] && tries < want[n] * 14; tries++) {
      const t = T[(R() * T.length) | 0], a = R() * 6.283, d = 11 + 80 * R() ** 1.3, x = t[0] + Math.cos(a) * d, z = t[1] + Math.sin(a) * d; const patch = Math.sin(x * 0.061 + 1.3) * Math.sin(z * 0.053 + 0.4) + 0.6 * Math.sin(x * 0.021 - z * 0.027) + 0.5 * Math.sin(x * 0.17 + z * 0.13);
      if (R() > 0.30 + patch * 0.6 || Math.abs(x + 5) < 100 && Math.abs(z - 8) < 62 || !clear(x, z) || f.surface(x, z) > 0.12) continue;
      const nn = f.normal(x, z); if (nn[1] < 0.9) continue; const s = size[n], k = s[0] + (s[1] - s[0]) * R() ** 1.6; out[n].push([x, f.terrain(x, z) - 0.03 * k, z, k, R() * 6.283, nn[2] * 0.5, -nn[0] * 0.5]);
    }
    return out;
  }
  addLod(geos, mat, items, steps, cast) {
    const meshes = geos.map((g, l) => { const m = new THREE.InstancedMesh(g, mat, items.length); m.count = 0; m.frustumCulled = false; m.castShadow = cast && l < 2; m.receiveShadow = l === 0; this.root.add(m); return m; });
    return { meshes, items, steps };
  }
  updateLods(cam) {
    const q = this.tier.lod, c = cam.position, fw = this.lf || cam.getWorldDirection(new THREE.Vector3()), ty = Math.tan((cam.fov + 8) * Math.PI / 360), cc = Math.cos(Math.min(Math.atan(Math.hypot(ty, ty * cam.aspect)) + 0.20, 3)); // what lies well outside the view is not drawn at all
    if (this.folk) { for (const L of this.lods) if (L.plant) L.items = L.items.filter((i) => !this.folk.has(Math.round(i.x / 2) * 4099 + Math.round(i.z / 2))); this.folk = null; } // no bushes growing through people or barriers
    for (const L of this.lods) {
      const n = L.meshes.map(() => 0);
      for (const it of L.items) {
        const d = Math.hypot(it.x - c.x, it.y - c.y, it.z - c.z); let l = 0; if (d > 42 && ((it.x - c.x) * fw.x + (it.y - c.y) * fw.y + (it.z - c.z) * fw.z) / d < cc - 12 / d * 0.5) continue;
        while (l < L.steps.length && d > L.steps[l] * it.s * q && !(l === L.steps.length - 1 && d < L.steps[l] * q)) l++;
        if (l >= L.steps.length) continue; L.meshes[l].setMatrixAt(n[l]++, it.m);
      }
      L.meshes.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; });
    }
  }
  updateScatter(p) {
    const cell = 4, ci = Math.round(p.x / cell), cj = Math.round(p.z / cell), key = ci * 100003 + cj; if (key === this.lastCell) return; this.lastCell = key;
    const f = this.field, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
    for (const S of this.scatter) {
      const R = Math.ceil(S.r / cell), cells = Math.PI * R * R, per = S.cap / cells; let a = 0, b = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        if (i * i + j * j > R * R) continue;
        const X = ci + i, Z = cj + j, rnd = rng(Math.imul(X, 73856093) ^ Math.imul(Z, 19349663) ^ S.seed); rnd(); rnd();
        // clumps: density follows low-frequency noise
        const cl = Math.sin(X * 0.37 + S.seed) * Math.sin(Z * 0.31 + S.seed * 0.7) + Math.sin(X * 0.11 - Z * 0.13); let k = per * clamp(0.9 + cl * 1.1, 0, 3); k = Math.floor(k) + (rnd() < k % 1 ? 1 : 0);
        while (k-- > 0) {
          const x = (X + rnd()) * cell, z = (Z + rnd()) * cell, sz = S.smin + (S.smax - S.smin) * rnd() ** 2, r1 = rnd(), r2 = rnd(), r3 = rnd();
          const t = f.surface(x, z); if (t > 0.16 || !this.look.theme && Math.abs(x + 5) < 76 && Math.abs(z - 8) < 32 && r3 > (S.tn === 'grass' ? 0.04 : 0.16)) continue;
          const n = f.normal(x, z); if (n[1] < (S.tn === 'grass' ? 0.88 : 0.75)) continue;
          if (a >= S.cap && b >= S.cap) break;
          const d = Math.hypot(x - p.x, z - p.z), fade = clamp((S.r - d) / 9, 0, 1); if (fade <= 0) continue;
          if (this.look.water !== undefined && f.terrain(x, z) < this.look.water + 0.1) continue; e.set(n[2] * 0.8, r1 * 6.283, -n[0] * 0.8, 'YXZ'); q.setFromEuler(e); v.set(x, f.terrain(x, z) - 0.015 * sz, z); s.setScalar(sz * (0.3 + 0.7 * fade)); s.y *= 0.8 + 0.4 * r2; m.compose(v, q, s);
          if (S.far && d > 14) { if (b < S.cap) S.far.setMatrixAt(b++, m); } else if (a < S.cap) S.near.setMatrixAt(a++, m);
        }
      }
      S.near.count = a; S.near.instanceMatrix.needsUpdate = true; if (S.far) { S.far.count = b; S.far.instanceMatrix.needsUpdate = true; }
    }
  }

  // ---------------------------------------------------------------- course
  async buildCourse() {
    const tx = async (n, rx = 1, ry = 1) => { const [d, m] = await Promise.all([texture(`${n}_d.webp`, { srgb: true, repeat: true, aniso: 12 }), texture(`${n}_n.webp`, { repeat: true, aniso: 12 })]); return [d, m]; };
    const [metal, rust, wood] = await Promise.all([tx('metal'), tx('rust'), tx('wood')]);
    const pbr = (t, o = {}, k = '') => patch(new THREE.MeshStandardMaterial({ map: t[0], normalMap: t[1], roughnessMap: null, ...o }), { baked: 'object', bakedOffset: 0.6, key: 'course' + k, uniforms: { tNR: { value: t[1] } }, fHead: 'uniform sampler2D tNR;', fNormal: 'vec3 mapN = vec3(texture2D(tNR, vMapUv).xy * 2.0 - 1.0, 0.0); mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN);', fRough: 'float roughnessFactor = clamp(texture2D(tNR, vMapUv).b * roughness, 0.08, 1.0);' });
    const M = this.M = {
      deck: pbr(wood, { color: 0xd8c3a6, roughness: 0.95 }), steel: pbr(metal, { color: 0xbfc4c9, metalness: 0.85, roughness: 0.75 }), rust: pbr(rust, { color: 0xffffff, metalness: 0.35, roughness: 1 }),
      frame: patch(new THREE.MeshStandardMaterial({ color: 0x0c2f9e, metalness: 0.2, roughness: 0.42 }), { baked: 'object', key: 'plain' }),
      yellow: patch(new THREE.MeshStandardMaterial({ color: 0xc6ee10, metalness: 0, roughness: 0.5 }), { baked: 'object', key: 'plain' }),
      black: patch(new THREE.MeshStandardMaterial({ color: 0x101114, metalness: 0.1, roughness: 0.6 }), { baked: 'object', key: 'plain' }),
    };
    const parts = {}; const add = (k, g) => { const c = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(a)) c.deleteAttribute(a); (parts[k] ||= []).push(c); };
    const box = (k, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, uv = 1) => { const g = new THREE.BoxGeometry(w, h, d); const p = g.attributes.uv, s = [d, h, d, h, w, d, w, d, w, h, w, h]; for (let i = 0; i < p.count; i++) { const f = Math.floor(i / 4); p.setXY(i, p.getX(i) * s[f * 2] * uv, p.getY(i) * s[f * 2 + 1] * uv); } g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); add(k, g); };
    const tube = (k, a, b, r) => { const A0 = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A0), L = d.length(); const g = new THREE.CylinderGeometry(r, r, L, 10); const p = g.attributes.uv; for (let i = 0; i < p.count; i++) p.setXY(i, p.getX(i) * r * 6, p.getY(i) * L); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...A0.add(B).multiplyScalar(0.5).toArray()); add(k, g); };
    const f = this.field;
    for (const r of f.ramps) {
      // curved deck: planks across, steel toe plate and lip, side rails, tube truss below
      const seg = 40, H = (t) => f.rampH(r, t), X = (t) => r.x - r.len + t, w = r.w / 2;
      const strip = (t0, t1, off, hw, key, uvs, n = seg) => {
        const p = [], uv = [], nn = [], ix = [];
        for (let i = 0; i <= n; i++) { const t = t0 + (t1 - t0) * i / n, y = H(t) + off, sl = t / Math.sqrt(r.R * r.R - t * t), l = Math.hypot(1, sl), al = r.R * Math.asin(t / r.R);
          for (const s of [-1, 1]) { p.push(X(t), y, r.z + s * hw); nn.push(-sl / l, 1 / l, 0); uv.push(s * hw * uvs, al * uvs); } if (i < n) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); add(key, g);
      };
      strip(0.0, r.len - 0.42, 0.0, w, 'deck', 0.55); strip(r.len - 0.42, r.len, 0.004, w, 'steel', 1.4, 6); strip(0, 0.7, 0.006, w, 'steel', 1.4, 6);
      // underside so the deck has thickness
      for (let i = 0; i < 26; i++) { const t = (i + 0.5) / 26 * r.len, sl = Math.asin(t / r.R); box('deck', r.len / 26 * 1.04 / Math.cos(sl), 0.045, r.w, X(t) - Math.sin(-sl) * 0 , H(t) - 0.032, r.z, 0, 0, sl, 0.55); }
      for (const s of [-1, 1]) {
        const z = r.z + s * (w + 0.035);
        for (let i = 0; i < 16; i++) { const a = r.len * i / 16, b = r.len * (i + 1) / 16; tube('frame', [X(a), H(a) - 0.05, z], [X(b), H(b) - 0.05, z], 0.042); }
        const y0 = r.y; tube('frame', [X(0.6), y0 + 0.05, z], [X(r.len), y0 + 0.05, z], 0.045);
        const N = 6; for (let i = 1; i <= N; i++) { const t = r.len * (0.28 + 0.72 * i / N), tp = r.len * (0.28 + 0.72 * (i - 1) / N); tube('frame', [X(t), y0, z], [X(t), H(t) - 0.05, z], 0.036); tube('frame', [X(tp), y0 + 0.05, z], [X(t), H(t) - 0.08, z], 0.022); }
        box('yellow', 0.05, 0.16, 0.05, X(r.len) - 0.02, H(r.len) + 0.02, z);
      }
      const N = 6; for (let i = 1; i <= N; i++) { const t = r.len * (0.28 + 0.72 * i / N); for (const y of [r.y + 0.05, H(t) - 0.09]) tube('frame', [X(t), y, r.z - w], [X(t), y, r.z + w], 0.034); }
      tube('frame', [X(r.len), r.y + 0.05, r.z - w], [X(r.len), H(r.len) - 0.1, r.z + w], 0.024); tube('frame', [X(r.len), r.y + 0.05, r.z + w], [X(r.len), H(r.len) - 0.1, r.z - w], 0.024);
      box('steel', 0.03, 0.12, r.w, X(r.len) + 0.02, H(r.len) - 0.06, r.z, 0, 0, 0, 1.4);
    }
    // start arch over the first straight
    const T = f.info.track, si = 6, a = T[si], b = T[si + 1], dir = Math.atan2(b[0] - a[0], b[1] - a[1]); this.start = { x: a[0], z: a[1], h: dir };
    const L = [Math.cos(dir), -Math.sin(dir)], hw = 6.4, gy = (x, z) => f.terrain(x, z);
    const pl = [a[0] + L[0] * hw, a[1] + L[1] * hw], pr = [a[0] - L[0] * hw, a[1] - L[1] * hw], top = Math.max(gy(...pl), gy(...pr)) + 5.2;
    for (const p of [pl, pr]) { const y = gy(...p) - 0.3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [p[0] + i * 0.22, p[1] + j * 0.22]; tube('steel', [q[0], y, q[1]], [q[0], top + 0.9, q[1]], 0.03); }
      for (let h = y; h < top + 0.4; h += 0.55) { tube('steel', [p[0] - 0.22, h, p[1] - 0.22], [p[0] + 0.22, h + 0.55, p[1] - 0.22], 0.016); tube('steel', [p[0] + 0.22, h, p[1] + 0.22], [p[0] - 0.22, h + 0.55, p[1] + 0.22], 0.016); tube('steel', [p[0] - 0.22, h, p[1] + 0.22], [p[0] - 0.22, h + 0.55, p[1] - 0.22], 0.016); } }
    // dimension lumber, tyre stacks, barriers, lights
    const props = { barrier_a: [], barrier_b: [], tyre: [], floodlight: [] };
    const put = (n, x, z, yaw, s = 1, dy = 0, tilt = 0) => props[n].push([x, gy(x, z) + dy, z, s, yaw, tilt, 0]);
    const R = rng(77);
    for (let i = 0; i < 26; i++) { put(i % 3 ? 'barrier_a' : 'barrier_b', -70 + i * 5.4 + R() * 0.3, 71 + R() * 0.25, R() * 0.05); }
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) { const x = -30.5 + i * 0.66; put('tyre', x + R() * 0.05, -21 + R() * 0.05, R() * 6, 1, 0.085 + k * 0.17, Math.PI / 2); }
    for (const r of f.ramps) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) put('tyre', r.x - r.len - 0.2, r.z + s * (r.w / 2 + 0.7), R() * 6, 1, 0.085 + k * 0.17, Math.PI / 2);
    // tyre stacks mark the inside of tight corners
    for (let i = 20; i < T.length - 14; i += 7) { const p = T[i - 6], c = T[i], n = T[i + 6]; const d0 = Math.atan2(c[0] - p[0], c[1] - p[1]), d1 = Math.atan2(n[0] - c[0], n[1] - c[1]); let k = d1 - d0; k = Math.atan2(Math.sin(k), Math.cos(k)); if (Math.abs(k) < 0.42) continue; const sg = Math.sign(k), nx = Math.cos(d1), nz = -Math.sin(d1); for (let h = 0; h < 3; h++) put('tyre', c[0] + nx * sg * 5.6, c[1] + nz * sg * 5.6, R() * 6, 1, 0.085 + h * 0.17, Math.PI / 2); }
    const fl = [[-82, -52, 0.8], [68, -50, -0.7], [-84, 68, 2.3], [66, 66, -2.4]];
    for (const [x, z, yw] of fl) put('floodlight', x, z, yw, 1);
    this.lods ||= [];
    const wait = async () => {
      for (const n in props) {
        const mat = await this.matFor(n); const L2 = []; for (let l = 0; this.geo[`${n}_${l}`]; l++) L2.push(this.geo[`${n}_${l}`][0].geo);
        const items = props[n].map((p) => ({ m: new THREE.Matrix4().compose(new THREE.Vector3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(p[5], p[4], 0, 'YXZ')), new THREE.Vector3(p[3], p[3], p[3])), x: p[0], y: p[1], z: p[2], s: 1 }));
        this.lods.push(this.addLod(L2, mat, items, L2.length > 1 ? [28, 900] : [900], true));
      }
    };
    this.pendingProps = async () => { await wait(); await this.buildVenue(); };
    this.buildBanners(pl, pr, top, dir, tube, box, gy);
    for (const k in parts) { const g = mergeGeometries(parts[k]); if (k === 'deck' || k === 'steel' || k === 'rust') { /* tangent frame comes from derivatives */ } const m = new THREE.Mesh(g, M[k]); m.castShadow = m.receiveShadow = true; m.layers.enable(1); this.root.add(m); }
  }
  /** Everything around the riding area: grandstands and crowd, barriers, paddock, light towers. */
  async buildVenue() {
    let info; try { const r = await fetch(A + 'geo/venue.json'); if (!r.ok) return; info = await r.json(); } catch { return; }
    const [v, p] = await Promise.all([geometries('venue.glb'), Object.keys(info).some((n) => /^person/.test(n)) ? geometries('people.glb') : {}]); Object.assign(v, p); const f = this.field, R = rng(this.crowdSeed || 2027), sets = {}, made = this.venueMade = []; const tex = {};
    const names = Object.keys(info).filter((n) => v[`${n}_0`]); const has = (re) => names.filter((n) => re.test(n));
    const gy = (x, z) => f.terrain(x, z), put = (n, x, z, yaw, o = {}) => { if (!n || !info[n]) return; (sets[n] ||= []).push({ x, z, y: (o.y ?? gy(x, z)) + (o.dy || 0), yaw, s: o.s || 1, c: o.c }); if (o.solid) for (const [dx, dz, r] of o.solid) { const c = Math.cos(yaw), s = Math.sin(yaw); f.addSolid(x + dx * c + dz * s, z - dx * s + dz * c, r, gy(x, z) + (o.top || 3)); } };
    const recent = [], pick = (l) => { let n; for (let i = 0; i < 9; i++) { n = l[Math.floor(R() * l.length)]; if (!recent.includes(n)) break; } recent.push(n); if (recent.length > Math.min(3, l.length - 1)) recent.shift(); return n; }, P = (re) => has(re)[0];
    const seats = has(/^person.*(sit|seat)/), cheer = has(/^person.*(cheer|clap|arms|point|phone|film)/), stand = names.filter((n) => /^person/.test(n) && !seats.includes(n) && !cheer.includes(n)), bar = P(/barrier(?!.*(plastic|water))/), hyd = P(/(plastic|water).*barrier|barrier.*(plastic|water)/), stands = P(/bleacher|grandstand/), truck = P(/^(truck|transporter)/), tent = P(/tent|canopy/), tower = P(/tower/), gen = P(/generator/), hay = P(/hay/), pal = P(/pallet/), cont = P(/container/), pick2 = P(/pickup/), van = P(/^van/), can = P(/can$|jerry|fuel/), spk = P(/speaker|pa_/);
    if (this.place) this.place({ put, pick, R, info, seats, cheer, stand, gy, f, kinds: { bar, hyd, stands, truck, tent, tower, gen, hay, pal, cont, pick2, van, can, spk } }); else { // another game built on this world sets out its own scenery
    const wall = (x0, x1, z, yaw) => { for (let x = x0; x < x1; x += 2.32) { put(bar, x + 1.16, z + (R() - 0.5) * 0.08, yaw + (R() - 0.5) * 0.04, { solid: [[-0.6, 0, 0.62], [0.6, 0, 0.62]], top: 1.1 }); } };
    wall(-58, 78, -41.6, 0); wall(-36, 78, 52.4, Math.PI);
    const crowd = (x, z, yaw, k = 1) => put(R() < 0.55 * k && cheer.length ? pick(cheer) : pick(stand), x, z, yaw + (R() - 0.5) * 0.7, { s: 0.95 + R() * 0.09, c: R() });
    for (let x = -52; x < 74; x += 0.62) { const d = 0.55 + 0.45 * Math.sin(x * 0.21); if (R() < 0.55 + d * 0.4) crowd(x + (R() - 0.5) * 0.3, -42.5 - R() * 0.3, 0); if (R() < d * 0.75) crowd(x + (R() - 0.5) * 0.5, -43.5 - R() * 0.7, 0); }
    for (let x = -32; x < 74; x += 0.8) if (R() < 0.45 + 0.4 * Math.sin(x * 0.17)) crowd(x + (R() - 0.5) * 0.5, 53.4 + R() * 1.1, Math.PI);
    const st = info[stands] || {}, rows = st.rows || [[0.45, 1.4], [0.85, 0.7], [1.25, 0], [1.65, -0.7], [2.05, -1.4]], sw = (st.size || [8, 2.4, 4])[0];
    for (let i = 0; i < 7; i++) for (const [z, yaw] of i < 5 ? [[-49.5, 0], [60, Math.PI]] : [[-49.5, 0]]) { const x = -26 + i * (sw + 1.2) + (z > 0 ? 8 : 0), y = gy(x, z); put(stands, x, z, yaw); if (seats.length) for (const [sy, sz] of rows) for (let u = -sw / 2 + 0.5; u < sw / 2 - 0.4; u += 0.58) if (R() < 0.8) { const s = Math.cos(yaw); if (R() < 0.12 && cheer.length) put(pick(cheer), x + u * s, z + (sz + 0.3) * s, yaw + (R() - 0.5) * 0.4, { y: y + sy - 0.42, c: R() }); else put(pick(seats), x + u * s, z + sz * s, yaw + (R() - 0.5) * 0.5, { y: y + sy, c: R() }); } }
    // fans along the start straight and beside every big jump, behind barriers
    const T = f.info.track, N = T.length, clear = (x, z, r) => { for (const t of T) if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < r * r) return false; return Math.abs(x + 5) > 90 || z < -58 || z > 72; };
    const line = (i0, i1, side, dens) => { for (let i = i0; i < i1; i++) { const a = T[(i + N) % N], b = T[(i + 1 + N) % N], h = Math.atan2(b[0] - a[0], b[1] - a[1]), cx = Math.cos(h) * side, cz = -Math.sin(h) * side, face = Math.atan2(-cx, -cz);
      for (const u of [0, 0.5]) { const px = a[0] + (b[0] - a[0]) * u, pz = a[1] + (b[1] - a[1]) * u; if (!u && clear(px + cx * 9.6, pz + cz * 9.6, 8.8)) put(bar, px + cx * 9.6, pz + cz * 9.6, face, { solid: [[-0.6, 0, 0.6], [0.6, 0, 0.6]], top: 1.1 }); for (const o of [10.4, 11.3]) if (R() < dens * (o > 11 ? 0.6 : 1)) { const q = o + R() * 0.35, x = px + cx * q + (R() - 0.5) * 0.35, z = pz + cz * q + (R() - 0.5) * 0.35; if (clear(x, z, 9.6)) crowd(x, z, face + (R() - 0.5) * 0.3); } } } };
    line(-6, 16, 1, 0.85); line(-6, 16, -1, 0.85);
    (f.info.jumps || []).forEach((j, n) => { if (j.type === 'whoops' || j.len < 34) return; const i = Math.round((j.s + j.len * 0.5) / 2); line(i - 9, i + 10, n % 2 ? 1 : -1, 0.6); });
    // paddock behind the start of the run-in
    const box4 = (l, w) => { const o = []; for (let z = -l / 2; z <= l / 2; z += w) o.push([0, z, w * 0.75]); return o; };
    put(truck, -98, 26, 1.32, { solid: box4(15, 2.6), top: 4 }); put(truck, -101, 38, 1.38, { solid: box4(15, 2.6), top: 4 }); put(van, -90, 52, 2.2, { solid: box4(5, 2), top: 2.2 }); put(pick2, -88, -22, 0.5, { solid: box4(5, 2), top: 2 }); put(pick2, -96, -30, 2.7, { solid: box4(5, 2), top: 2 }); put(cont, -92, -46, 1.2, { solid: box4(6, 2.4), top: 3 }); put(cont, 86, 30, 0.2, { solid: box4(6, 2.4), top: 3 }); put(cont, 86.4, 23, 0.15, { solid: box4(6, 2.4), top: 3 }); put(van, 88, -30, -0.7, { solid: box4(5, 2), top: 2.2 });
    for (const [x, z, y] of [[-86, 19, 0.1], [-86, 23.6, 0.05], [-87, 36, -0.1], [-86, 42, 0], [-84, -34, 0.3], [82, 44, 0.1], [83, -40, -0.1]]) { put(tent, x, z, y + Math.PI / 2, { solid: [[-1.4, -1.4, 0.15], [1.4, 1.4, 0.15], [1.4, -1.4, 0.15], [-1.4, 1.4, 0.15]], top: 3 }); for (let i = 0; i < 4; i++) crowd(x + 1 + R() * 2.4, z - 1.6 + R() * 3.2, 1.2 + R(), 0.2); put(can, x - 0.8, z + 0.7, R() * 6); put(pal, x - 1.6, z - 2.4, R()); }
    for (const l of this.floodPlan()) { const { x, z } = l; put(tower, x, z, Math.atan2(l.tx - x, l.tz - z), { s: 1.25, solid: [[0, 0, 0.9]], top: 10 }); if (!l.pad) continue; put(gen, x - 2.4, z + Math.sign(z) * 1.5, R(), { solid: [[0, 0, 0.7]], top: 1.4 }); }
    for (const x of [-40, 6, 54]) { put(spk, x, -45.4, 0.1); put(spk, x, 56.4, Math.PI); }
    for (let i = 0; i < 16; i++) { put(hay, 78 + (R() - 0.5) * 0.3, -36 + i * 1.45, Math.PI / 2 + (R() - 0.5) * 0.12, { solid: [[0, 0, 0.7]], top: 0.6 }); if (i % 3) put(hay, 78, -35.3 + i * 1.45, Math.PI / 2 + (R() - 0.5) * 0.2, { dy: 0.47 }); }
    for (let i = 0; i < 12; i++) put(hyd, 77.5, -8 + i * 1.9, Math.PI / 2 + (R() - 0.5) * 0.06, { solid: [[-0.5, 0, 0.5], [0.5, 0, 0.5]], top: 1 });
    }
    // materials per atlas; the crowd hops and sways in the vertex shader
    const load = (a) => (tex[a] ||= Promise.all([texture(`${a}_d.webp`, { dir: 'venue/', srgb: true, repeat: true, aniso: 8 }), texture(`${a}_n.webp`, { dir: 'venue/', repeat: true, aniso: 8 }), a === 'people' ? null : texture(`${a}_m.webp`, { dir: 'venue/', repeat: true, aniso: 4 }).catch(() => null)])), mats = this.venueMats ||= {};
    const matOf = async (n) => { const i = info[n], per = /^person/.test(n), box = /container/.test(n), k = i.atlas + (box ? 'box' : '') + (per ? 'c' + (/clap/.test(n) ? 2 : cheer.includes(n) ? 1 : 0) : '') + (i.doubleSided ? 'd' : ''); if (mats[k]) return mats[k]; const [d, nm, mm] = await load(i.atlas);
      const m = new THREE.MeshStandardMaterial({ map: d, roughness: 1, metalness: mm ? 1 : 0, side: i.doubleSided ? THREE.DoubleSide : THREE.FrontSide }); const L = i.size || [2.4, 2.6, 6.1], ax = L[0] > L[2] ? 'x' : 'z', len = Math.max(L[0], L[2]).toFixed(2);
      return (mats[k] = patch(m, { baked: 'object', bakedOffset: 0.9, snow: per ? 0 : 0.8, key: 'venue' + (per ? (/clap/.test(n) ? 3 : cheer.includes(n) ? 2 : 1) : 0) + (mm ? 'm' : '') + (box ? 'box' : ''), uniforms: { ...(box ? { tDecal: { value: this.boxDecal() } } : {}), tNR: { value: nm }, tMM: { value: mm }, uCheer: U.uCheer }, vHead: 'uniform float uCheer;' + (per ? ' varying vec2 vWho; varying float vTall;' : box ? ' varying vec2 vWho; varying vec3 vObj; varying float vSide;' : ''),
        // the same ten people wear different clothes: everything that is not skin or hair is shifted in hue and brightness
        fMap: per ? `#include <map_fragment>
          { vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / (mx + 1e-4), hu = c.r >= mx ? (c.g - c.b) / (mx - mn + 1e-4) : 3.0;
            float cloth = smoothstep(0.25, 0.5, sat) * (1.0 - smoothstep(0.02, 0.14, hu) * (1.0 - smoothstep(0.50, 0.62, hu)));
            float a = (vWho.x - 0.5) * 5.6; vec3 k = vec3(0.57735); vec3 rot = c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a)); rot = mix(vec3(dot(rot, vec3(0.3, 0.6, 0.1))), rot, 0.28 + 0.42 * vWho.y);
            float plain = (1.0 - smoothstep(0.10, 0.22, sat)) * smoothstep(0.10, 0.35, mx); vec3 tint = mix(vec3(1.0), 0.35 + 0.65 * vec3(vWho.y, fract(vWho.x * 7.3), fract(vWho.y * 5.1)), 0.75);
            diffuseColor.rgb = mix(c * mix(vec3(1.0), tint, plain), max(rot, vec3(0.01)) * (0.55 + 0.5 * vWho.y), cloth);
            float skin = (1.0 - cloth) * (1.0 - plain) * smoothstep(0.22, 0.42, mx); diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.96, 0.82, 0.71), vec3(0.56, 0.38, 0.28), pow(fract(vWho.x * 3.7), 1.3)), skin);
            if (uSnow > 0.0 && skin > 0.02 && vTall < 1.40) { vec3 coat = mix(vec3(0.05, 0.06, 0.09), 0.10 + 0.40 * vec3(vWho.x, fract(vWho.y * 3.1), fract(vWho.x * 9.7)), step(0.45, vWho.y)); diffuseColor.rgb = mix(diffuseColor.rgb, coat * (0.6 + 0.6 * mx), skin); } }` : box ? `#include <map_fragment>
          { // steel boxes in weathered shipping colours, the lettering painted flat across the ridges
            vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.30, 0.59, 0.11)), rust = smoothstep(1.25, 2.0, c.r / (c.b + 0.012)) * (1.0 - smoothstep(0.10, 0.30, c.g)); float bl = smoothstep(1.2, 2.2, c.b / (c.r + 0.01)), shade = mix(0.95, clamp(c.b / 0.42, 0.45, 1.25), bl);
            float h = vWho.x; vec3 paint = h < 0.24 ? vec3(0.020, 0.095, 0.40) : h < 0.44 ? vec3(0.36, 0.045, 0.026) : h < 0.60 ? vec3(0.035, 0.155, 0.085) : h < 0.78 ? vec3(0.50, 0.215, 0.030) : h < 0.90 ? vec3(0.42, 0.42, 0.39) : vec3(0.045, 0.150, 0.190);
            float streak = wn(vec2(vObj.${ax} * 5.0, vObj.y * 0.35)) * 0.6 + wn(vec2(vObj.${ax} * 17.0, vObj.y * 0.9)) * 0.4; vec3 p = paint * shade * (0.80 + 0.34 * streak); vec2 u = vec2(vObj.${ax} * vSide / ${len} + 0.5, (vObj.y - 0.35) / 2.0);
            if (abs(vSide) > 0.5 && u.y > 0.0 && u.y < 1.0) { vec4 d = texture2D(tDecal, u); float wear = smoothstep(0.14, 0.30, wn(vObj.${ax}y * 9.0) * 0.55 + wn(vObj.${ax}y * 27.0) * 0.45); p = mix(p, (h > 0.78 && h < 0.90 ? vec3(0.03, 0.05, 0.10) : vec3(0.72)) * shade, d.a * wear * 0.92); }
            float low = smoothstep(0.9, 0.0, vObj.y) * 0.45 * streak; p = mix(p, vec3(0.20, 0.10, 0.055), low); p = mix(vec3(dot(p, vec3(0.3, 0.6, 0.1))), p, 0.80); vec3 rc = mix(vec3(0.165, 0.070, 0.036), vec3(0.30, 0.135, 0.062), wn(vec2(vObj.${ax} * 23.0, vObj.y * 19.0))); diffuseColor.rgb = mix(p, mix(rc, p * 0.7, 0.35), rust * (0.45 + 0.45 * smoothstep(0.35, 0.65, wn(vec2(vObj.${ax} * 6.0, vObj.y * 5.0))))); }` : undefined,
        vMain: per ? `{ vTall = position.y; vec3 o = vec3(instanceMatrix[3]); vWho = fract(sin(vec2(dot(o.xz, vec2(41.3, 17.9)), dot(o.xz, vec2(23.7, 61.1)))) * 917.3); float ph = fract(sin(dot(o.xz, vec2(12.9, 78.2))) * 437.5); float t = uTime * (1.1 + ph * 0.8) + ph * 40.0; float h = clamp(position.y - 0.4, 0.0, 1.4); transformed.x += sin(t) * 0.014 * h; transformed.z += sin(t * 0.7 + 2.0) * 0.012 * h; float j = max(0.0, uCheer * 1.5 - ph * 0.6); transformed.y += abs(sin(uTime * (6.0 + ph * 3.0) + ph * 20.0)) * 0.13 * min(j, 1.0) * ${cheer.includes(n) ? '1.0' : '0.35'};
          float ex = 0.35 + 0.65 * min(j, 1.0); ${/clap/.test(n) ? 'float w = smoothstep(0.20, 0.38, position.z) * smoothstep(0.85, 1.05, position.y); transformed.x += sign(position.x + 1e-4) * w * 0.085 * (0.5 + 0.5 * sin(uTime * (9.0 + ph * 4.0) + ph * 50.0)) * ex;' : /cheer/.test(n) ? 'float w = smoothstep(1.42, 1.95, position.y) * smoothstep(0.10, 0.24, abs(position.x)); float sw = uTime * (4.5 + ph * 3.0) + ph * 50.0; transformed.x += w * 0.16 * sin(sw) * ex; transformed.z += w * 0.12 * cos(sw * 1.3) * ex; transformed.y -= w * 0.05 * abs(sin(sw)) * ex;' : 'transformed.x += sin(t * 0.31) * 0.03 * h * h;'} }` : box ? `{ vec3 o = vec3(instanceMatrix[3]); vWho = fract(sin(vec2(dot(o, vec3(41.3, 23.1, 17.9)), dot(o, vec3(23.7, 9.2, 61.1)))) * 917.3); vObj = position; vSide = ${ax === 'z' ? '-position.x' : 'position.z'}; vSide = abs(vSide) > ${(Math.min(L[0], L[2]) * 0.42).toFixed(2)} ? sign(vSide) : 0.0; }` : '',
        fHead: `${per ? 'varying vec2 vWho; varying float vTall;' : box ? 'varying vec2 vWho; varying vec3 vObj; varying float vSide; uniform sampler2D tDecal;' : ''} uniform sampler2D tNR, tMM; vec3 pbrT(){ return texture2D(tNR, vMapUv).rgb; } mat3 cotan(vec3 N, vec3 p, vec2 uv){ vec3 a = dFdx(p), b = dFdy(p); vec2 c = dFdx(uv), d = dFdy(uv); vec3 e = cross(b, N), f = cross(N, a); vec3 T = e * c.x + f * d.x, B = e * c.y + f * d.y; float i = inversesqrt(max(max(dot(T,T), dot(B,B)), 1e-12)); return mat3(T * i, B * i, N); }`,
        fRough: per ? 'vec3 nr = pbrT(); float roughnessFactor = clamp(nr.b * 0.4 + 0.6, 0.70, 1.0);' : 'vec3 nr = pbrT(); float roughnessFactor = clamp(nr.b, 0.08, 1.0);', fMetal: mm ? 'float metalnessFactor = texture2D(tMM, vMapUv).r;' : undefined,
        fNormal: 'vec2 nx = nr.xy * 2.0 - 1.0; normal = normalize(cotan(normal, -vViewPosition, vMapUv) * vec3(nx, sqrt(max(0.05, 1.0 - dot(nx, nx)))));' })); };
    this.venueMat = matOf; this.venueGeo = v; this.folk = new Set(); for (const n in sets) for (const q of sets[n]) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.folk.add((Math.round(q.x / 2) + a) * 4099 + Math.round(q.z / 2) + b);
    { const P = []; for (const n in sets) if (/^person/.test(n)) for (const q of sets[n]) if (R() < 0.4) P.push(q.x + Math.sin(q.yaw) * 0.32, q.y + (seats.includes(n) ? 1.0 : 1.55), q.z + Math.cos(q.yaw) * 0.32, R()); if (P.length) { this.buildFlashes(P); made.push(this.flashes); } }
    for (const n in sets) {
      const L = []; for (let l = 0; v[`${n}_${l}`]; l++) L.push(v[`${n}_${l}`][0].geo); const mat = await matOf(n), per = /^person/.test(n), keep = per ? this.tier.crowd || 1 : 1, size = L[0].boundingSphere.radius;
      const items = sets[n].filter((_, i) => (i * 0.618034) % 1 < keep).map((q) => ({ m: new THREE.Matrix4().compose(new THREE.Vector3(q.x, q.y - 0.01, q.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, q.yaw, 0)), new THREE.Vector3(q.s, q.s, q.s)), x: q.x, y: q.y, z: q.z, s: 1 }));
      this.lods.push(this.addLod(L, mat, items, L.length === 1 ? [900] : L.length === 2 ? [per ? 17 : size * 9, per ? 230 : 900] : [size * 5, size * 16, 1600], true)); made.push(this.lods.at(-1));
      const sh = new THREE.InstancedMesh(L[Math.min(1, L.length - 1)], this.shadowProxy ||= new THREE.MeshBasicMaterial(), items.length); items.forEach((q, i) => sh.setMatrixAt(i, q.m)); sh.layers.set(1); sh.frustumCulled = false; this.root.add(sh); made.push(sh);
    }
  }
  boxDecal() {
    const e = document.createElement('canvas'), W = e.width = 2048, H = e.height = 680, x = e.getContext('2d'), w = (t, X, Y, s, i = 'italic ') => { x.font = `${i}900 ${s}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; x.fillText(t, X, Y); }; x.fillStyle = '#fff'; x.textBaseline = 'middle';
    w('KORA', 170, 340, 330); x.fillRect(1180, 250, 640, 14); w('DUSTLINE TRIALS', 1180, 195, 66); w('EVENT FREIGHT', 1180, 320, 60, ''); w('KRTU 270 184 3   22G1', 1180, 420, 42, ''); for (const o of [0, 1]) { x.beginPath(); x.moveTo(170 + o * 60, 560); x.lineTo(200 + o * 60, 560); x.lineTo(170 + o * 60 - 30, 630); x.lineTo(140 + o * 60 - 30 + 30, 630); x.fill(); } x.fillRect(320, 590, 700, 16);
    const t = new THREE.CanvasTexture(e); t.anisotropy = 12; return t;
  }
  buildBanners(pl, pr, top, dir, tube, box, gy) {
    const cv = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 12; return t; };
    const stripes = (g, w, h, a, b) => { g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; for (let i = -2; i < 14; i++) { g.beginPath(); g.moveTo(w - i * h * 0.34, 0); g.lineTo(w - i * h * 0.34 - h * 0.12, 0); g.lineTo(w - i * h * 0.34 - h * 0.62, h); g.lineTo(w - i * h * 0.34 - h * 0.5, h); g.fill(); if (i > 1) break; } };
    const word = (g, t, x, y, s, c) => { g.font = `italic 900 ${s}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; g.fillStyle = c; g.textBaseline = 'middle'; g.fillText(t, x, y); };
    const arch = cv(2048, 256, (g, w, h) => { stripes(g, w, h, '#0a36cf', '#d4ff12'); g.textAlign = 'center'; word(g, 'DUSTLINE', w / 2, h / 2 + 8, 190, '#fff'); });
    const flags = [['#0a36cf', '#fff', 'KORA'], ['#f4f4ef', '#0a36cf', 'DUSTLINE'], ['#0b0d12', '#d4ff12', 'FMX']].map(([bg, fg, t]) => cv(256, 1024, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.save(); g.translate(w / 2 + 6, h * 0.55); g.rotate(-Math.PI / 2); g.textAlign = 'center'; word(g, t, 0, 0, t.length > 5 ? 150 : 190, fg); g.restore(); g.fillStyle = '#d4ff12'; g.fillRect(0, h - 60, w, 18); }));
    const long = cv(2048, 256, (g, w, h) => { stripes(g, w, h, '#f1f1ec', '#0a36cf'); g.textAlign = 'left'; word(g, 'KORA RACING', 60, h / 2 + 6, 170, '#0b0d12'); });
    const cloth = (map, flag) => patch(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.78, metalness: 0 }), {
      baked: 'object', key: 'cloth' + (flag ? 1 : 0), uniforms: { uWind: U.uWind }, vHead: 'uniform vec2 uWind;',
      vMain: flag ? 'float k = uv.x; float ph = uTime * 5.0 - k * 5.0 + position.x * 0.4 + position.z * 0.7; transformed += normal * sin(ph) * 0.10 * k + normal * 0.05 * k * sin(ph * 1.7 + uv.y * 4.0);' : 'transformed += normal * 0.02 * sin(uTime * 3.0 + uv.x * 24.0) * uv.y;',
    });
    const s = this.scene, mid = [(pl[0] + pr[0]) / 2, (pl[1] + pr[1]) / 2], W = Math.hypot(pl[0] - pr[0], pl[1] - pr[1]);
    for (const [o, r] of [[0.24, 0], [-0.24, Math.PI]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.5, 24, 1), cloth(arch)); m.material.side = THREE.FrontSide; m.position.set(mid[0] - Math.sin(dir) * o, top + 0.1, mid[1] - Math.cos(dir) * o); m.rotation.y = dir + Math.PI + r; m.castShadow = true; s.add(m); }
    // feather flags along the pad and the start straight
    const pts = []; for (let i = 0; i < 9; i++) pts.push([-74 + i * 18, -44]); for (const q of [pl, pr]) pts.push([q[0] + Math.sin(dir) * 7, q[1] + Math.cos(dir) * 7], [q[0] - Math.sin(dir) * 7, q[1] - Math.cos(dir) * 7]);
    pts.forEach(([x, z], i) => { const y = gy(x, z); tube('steel', [x, y - 0.2, z], [x, y + 4.5, z], 0.022); const g = new THREE.PlaneGeometry(0.85, 3.6, 8, 12); g.translate(0.425, 2.55, 0); const m = new THREE.Mesh(g, cloth(flags[i % 3], true)); m.position.set(x, y, z); m.rotation.y = -Math.atan2(U.uWind.value.y, U.uWind.value.x); m.castShadow = true; s.add(m); });
    // long banners hung on fence posts behind the pad
    for (let i = 0; i < 6; i++) { const x = -62 + i * 22, z = 68.6, y = gy(x, z); const m = new THREE.Mesh(new THREE.PlaneGeometry(11, 1.35, 20, 1), cloth(long)); m.position.set(x, y + 0.95, z); m.rotation.y = Math.PI; m.castShadow = true; s.add(m); for (const q of [-5.5, 0, 5.5]) tube('steel', [x + q, y - 0.2, z + 0.05], [x + q, y + 1.7, z + 0.05], 0.025); }
  }

  // ---------------------------------------------------------------- per frame
  update(cam, focus, time) {
    U.uTime.value = time; U.uFocus.value.copy(focus);
    for (const r of this.rings) { const c = r.cell, s = c * 2; r.own.uOrigin.value.set(Math.round(cam.position.x / s) * s + 0.25, Math.round(cam.position.z / s) * s + 0.25); }
    this.sky.position.copy(cam.position);
    const fw = cam.getWorldDirection(this.fw ||= new THREE.Vector3()); if (cam.position.distanceTo(this.last) > 5 || !this.lf || fw.dot(this.lf) < 0.990 || this.lfov !== Math.round(cam.fov / 8) || this.lasp !== cam.aspect) { this.last.copy(cam.position); (this.lf ||= new THREE.Vector3()).copy(fw); this.lfov = Math.round(cam.fov / 8); this.lasp = cam.aspect; this.updateLods(cam); }
    this.updateScatter(focus);
    if (this.timeName === 'night') { const F = this.floodAt(focus.x, focus.z), v = new THREE.Vector3(F[0], Math.max(F[1], 0.42 * Math.hypot(F[0], F[2])), F[2]); if (v.lengthSq() > 1e-4) U.uSunDir.value.lerp(v.normalize(), 0.12).normalize(); this.floodHere = F[3]; }
    // Shadow frustum follows the bike, snapped to texels so edges do not crawl.
    const e = 27, tx = (2 * e) / this.tier.shadow, d = U.uSunDir.value, t = this.sun.target.position;
    const R = new THREE.Vector3(0, 1, 0).cross(d).normalize(), Up = d.clone().cross(R);
    const a = Math.round(focus.dot(R) / tx) * tx, b = Math.round(focus.dot(Up) / tx) * tx, c = focus.dot(d);
    t.copy(R).multiplyScalar(a).addScaledVector(Up, b).addScaledVector(d, c); this.sun.position.copy(t).addScaledVector(d, 90); this.sun.target.updateMatrixWorld();
  }
}
