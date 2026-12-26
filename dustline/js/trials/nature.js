// Woods, water and grass for the places outside the desert.
import * as THREE from 'three';
import { A, U, patch, shareTexture, json, rng } from '../shared.js';

const KINDS = ['fir_a', 'fir_b', 'sap_a', 'sap_b', 'sap_c', 'jaca', 'smalt'];
// width of the drawn frame, foot and height of every tree, as photographed for the far view
const SIZE = [[7.165, -0.079, 18.955], [6.527, -0.086, 14.092], [5.908, -0.081, 8.856], [4.791, -0.118, 7.828], [4.847, -0.144, 5.93], [25.845, -0.147, 19.498], [5.856, -0.025, 4.579]];
const PAIR = [['firleaf', 'firwood'], ['firleaf', 'firwood'], ['firleaf', 'firwood'], ['firleaf', 'firwood'], ['firleaf', 'firwood'], ['jacaleaf', 'jacawood'], ['smaltleaf', 'smaltwood']];

/** Tens of thousands of trees: modelled ones near the track, and beyond that cards showing each tree from the right side out of eight. */
export async function plantTrees(world, dir) {
  const f = world.field, t = world.tier, k = t.tex === '1k' ? '2k' : t.tex === '4k' ? '4k' : t.fine ? '4k' : '2k', [raw, d, n] = await Promise.all([json(dir + 'trees.json'), shareTexture(`trees_d${k}.webp`, { srgb: true }), shareTexture(`trees_n${k}.webp`)]);
  for (const k in f.info.inst) if (/^sap_/.test(k)) { for (const p of f.info.inst[k]) raw.push(p[0] * 10, p[2] * 10, p[3] * 100, KINDS.indexOf(k)); delete f.info.inst[k]; }
  const N = raw.length / 4, R = rng(99), P = [], T = [], near = KINDS.map(() => []), reach = t.fine ? 78 : t.tex === '1k' ? 40 : 60, keep = t.tex === '1k' ? 0.6 : 1;
  for (let i = 0; i < N; i++) {
    const x = raw[i * 4] / 10, z = raw[i * 4 + 1] / 10, s = raw[i * 4 + 2] / 100, k2 = raw[i * 4 + 3], yaw = R() * 6.283, r = R(); let close = 1e9;
    for (const c of world.courses) { const [a, q] = c.local(x, z); close = Math.min(close, Math.hypot(Math.max(c.s0 - a, a - c.end - 30, 0), q + 10)); }
    if (close > 150 && r > keep) continue; if (close < 26) continue; const y = f.terrain(x, z) - 0.05; if (world.look.water !== undefined && y < world.look.water + 0.3) continue;
    P.push(x, y, z, s); T.push(k2, yaw, r); if (close < reach + 16) near[k2].push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s)), x, y, z, s: 1 });
  }
  for (const [i, L] of near.entries()) if (L.length) for (const [j, part] of ['leaf', 'wood'].entries()) {
    const mat = await world.matFor(PAIR[i][j]), g = [0, 1].map((l) => world.geo[`${KINDS[i]}_${part}_${l}`][0].geo), e = world.addLod(g, mat, L, [reach * 0.48, reach + 4].map((v) => v / t.lod), true); e.meshes.forEach((m) => { m.castShadow = false; }); world.lods.push(e);
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('ip', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('it', new THREE.InstancedBufferAttribute(new Float32Array(T), 3)); g.instanceCount = P.length / 4;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, alphaTest: 0.42 });
  patch(m, { baked: 'none', key: 'treecard', uniforms: { tTD: { value: d }, tTN: { value: n }, uSz: { value: SIZE.map((v) => new THREE.Vector3(...v)) }, uReach: { value: reach } },
    vHead: 'attribute vec4 ip; attribute vec3 it; uniform vec3 uSz[7]; uniform float uReach; varying vec2 vA, vB; varying float vF, vH, vR, vFade; varying vec3 vRt, vBk; varying vec3 vFoot; varying float vX;',
    vMain: `{ int k = int(it.x + 0.5); vec3 S = uSz[k]; vec2 to = cameraPosition.xz - ip.xz; float az = atan(to.x, to.y), D = length(to); vRt = vec3(cos(az), 0.0, -sin(az)); vBk = vec3(sin(az), 0.0, cos(az));
      float a = mod((az - it.y) / 0.7853982, 8.0), i0 = floor(a), i1 = mod(i0 + 1.0, 8.0); vF = smoothstep(0.28, 0.72, a - i0); vec2 q = vec2(position.x + 0.5, 1.0 - position.y); const float P = 6.0 / 512.0; q = P + q * (1.0 - 2.0 * P);
      vA = vec2((i0 + q.x) / 8.0, (it.x + q.y) / 7.0); vB = vec2((i1 + q.x) / 8.0, (it.x + q.y) / 7.0); vH = position.y; vX = position.x * 2.0; vR = it.z; vFade = smoothstep(uReach - 9.0, uReach - 1.0, D); vFoot = ip.xyz;
      transformed = ip.xyz + ip.w * (vRt * position.x * S.x + vec3(0.0, S.y + position.y * S.z, 0.0)); if (vFade <= 0.0) transformed = vec3(0.0, -9000.0, 0.0); }`,
    fHead: 'varying vec2 vA, vB; varying float vF, vH, vR, vFade; varying vec3 vRt, vBk, vFoot; varying float vX; uniform sampler2D tTD, tTN, uFarMaps;',
    fMap: `vec4 tA = texture2D(tTD, vA), tB = texture2D(tTD, vB); vec4 tC = mix(tA, tB, vF); { float w = tA.a * (1.0 - vF) + tB.a * vF; tC.rgb = (tA.rgb * tA.a * (1.0 - vF) + tB.rgb * tB.a * vF) / max(w, 1e-3); }
      { float dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (vFade < 1.0 && dth > vFade) discard; }
      { float px = length(fwidth(vA)) * 2048.0; tC.a *= 1.0 + clamp(px * 0.22, 0.0, 0.9); } diffuseColor.rgb = tC.rgb * (0.78 + 0.44 * vR) * mix(vec3(1.0), vec3(1.10, 1.02, 0.80), fract(vR * 7.3)); diffuseColor.a = clamp((tC.a - 0.42) / max(fwidth(tC.a), 1e-3) + 0.5, 0.0, 1.0);
      { vec2 uvF = vFoot.xz / 8192.0 + 0.5; vec3 fm = texture2D(uFarMaps, uvF).rgb; gBakedSun = dot(fm.gb, uTOD); gBakedAO = fm.r; vec2 un = vFoot.xz / 1024.0 + 0.5; if (un.x > 0.0 && un.x < 1.0 && un.y > 0.0 && un.y < 1.0) { vec3 a3 = texture2D(uAO, un).rgb; gBakedSun = dot(a3.gb, uTOD); gBakedAO = mix(0.75, a3.r, 0.4); } if (uNight > 0.5) gBakedSun = 1.0; gBakedAO *= mix(0.30, 1.0, smoothstep(0.0, 0.65, vH)); }`,
    fNormal: `{ vec3 nx = mix(texture2D(tTN, vA).rgb, texture2D(tTN, vB).rgb, vF) * 2.0 - 1.0; float hx = clamp(vX * 1.25, -1.0, 1.0); /* a rounded crown, roughened by the scanned twigs */ vec3 wn3 = normalize(vRt * hx + vec3(0.0, 0.42 + 0.5 * vH * vH, 0.0) + vBk * sqrt(max(0.05, 1.0 - hx * hx)) + (vRt * nx.x + vec3(0.0, nx.y, 0.0)) * 0.30); normal = normalize((viewMatrix * vec4(wn3, 0.0)).xyz);
      if (uSnow > 0.0) { float s = uSnow * smoothstep(0.40, 0.72, wn3.y * 0.45 + wn(vec2(dot(vWP, vRt) * 1.6, vWP.y * 3.4)) * 0.50 + (nx.z - 0.4) * 0.12 + 0.05) * 0.80; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.79, 0.84), s); } }`,
    fWet: 'if (uWet > 0.0) diffuseColor.rgb *= 1.0 - 0.3 * uWet;',
    fLight: '\n#if NUM_DIR_LIGHTS > 0\n { float back = pow(max(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.0), 3.0) * 0.6 + 0.10; reflectedLight.directDiffuse += directionalLights[0].color * gBakedSun * (1.0 - uNight) * back * diffuseColor.rgb * vec3(0.55, 0.62, 0.25) * 0.34; }\n#endif' });
  m.alphaToCoverage = t.msaa > 0; const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 2; world.root.add(me); return me;
}

/** A lake: rippled, mirrors the hills by walking the height map, and shows its bed near the shore. */
export function pourLake(world, level) {
  const S = world.skyU, u = world.tu, m = new THREE.ShaderMaterial({ toneMapped: false, uniforms: { ...U, ...S, uSunDir: U.uSunDir, uHNear: u.uHNear, uHFar: u.uHFar, uLvl: { value: level }, uSunC: world.sunC ||= { value: new THREE.Vector3() }, uDim: world.dim ||= { value: 1 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; uniform highp sampler2D uHNear, uHFar; uniform sampler2D tSky, uFarMaps; uniform vec3 uSunDir, uHaze, uHazeSun, uSunC; uniform float uSunU, uGain, uSat, uFog, uTime, uLvl, uNight, uRain, uDim; uniform vec2 uWind, uTOD;
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      vec3 nd(vec2 p){ vec2 i = floor(p), f = fract(p), w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), dw = 30.0 * f * f * (f * (f - 2.0) + 1.0); float a = h2(i), b = h2(i + vec2(1, 0)), c = h2(i + vec2(0, 1)), d = h2(i + vec2(1, 1)), k = a - b - c + d; return vec3(a + (b - a) * w.x + (c - a) * w.y + k * w.x * w.y, dw * (vec2(b - a, c - a) + k * w.yx)); }
      float hF(vec2 p){ vec2 q = clamp(p / 8.0 + 511.5, 0.0, 1022.999); ivec2 i = ivec2(q); vec2 f = fract(q); return mix(mix(texelFetch(uHFar, i, 0).r, texelFetch(uHFar, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHFar, i + ivec2(0, 1), 0).r, texelFetch(uHFar, i + ivec2(1, 1), 0).r, f.x), f.y); }
      float hN(vec2 p){ if (max(abs(p.x), abs(p.y)) > 505.0) return hF(p); vec2 q = p / 0.5 + 1023.5; ivec2 i = ivec2(q); vec2 f = fract(q); return mix(mix(texelFetch(uHNear, i, 0).r, texelFetch(uHNear, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHNear, i + ivec2(0, 1), 0).r, texelFetch(uHNear, i + ivec2(1, 1), 0).r, f.x), f.y); }
      vec3 sky(vec3 d){ float az = atan(d.z, d.x) - atan(uSunDir.z, uSunDir.x), el = asin(clamp(d.y, 0.0, 1.0)) * 57.29578; vec3 c = textureLod(tSky, vec2(fract(uSunU + az / 6.2831853), clamp((90.0 - el) / 94.0, 0.001, 0.999)), 2.0).rgb; c = 8.0 * pow(c, vec3(2.4)) * uGain; c = max(mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, uSat), 0.0); if (uNight > 0.5) c = mix(vec3(0.030, 0.040, 0.070), vec3(0.0055, 0.0085, 0.020), smoothstep(0.0, 0.75, d.y)) + min(c, vec3(3.0)) * vec3(0.0065, 0.0080, 0.0125);
        float s = max(dot(d, uSunDir), 0.0); return mix(c, mix(uHaze, uHazeSun, 0.18 * s + 0.82 * pow(s, 9.0)), exp(-max(el, 0.0) * 0.50) * 0.55); }
      vec3 air(vec3 col, vec3 a, vec3 b){ vec3 v = b - a; float d = length(v); v /= max(d, 1e-3); float dh = v.y * d, od = uFog * d * exp(-max(a.y, -20.0) / 260.0) * (abs(dh) > 1.0 ? (1.0 - exp(-dh / 260.0)) / (dh / 260.0) : 1.0), s = max(dot(v, uSunDir), 0.0); return mix(col, mix(uHaze, uHazeSun, 0.18 * s + 0.82 * pow(s, 9.0)), 1.0 - exp(-od)); }
      void main(){ vec3 V = vP - cameraPosition; float D = length(V); V /= D; vec2 p = vP.xz, w = uWind; float t = uTime, near = 1.0 - smoothstep(60.0, 900.0, D), calm = nd(p * 0.006 + t * 0.004).x;
        vec2 g = vec2(0.0); float amp = mix(0.35, 1.0, smoothstep(0.35, 0.65, calm)); mat2 r = mat2(0.80, 0.60, -0.60, 0.80); vec2 q = p; float f = 0.22, a = 1.0; for (int i = 0; i < 5; i++) { vec3 n = nd(q * f + w * t * (0.55 + 0.25 * float(i))); g += n.yz * a * f; q = r * q; f *= 1.95; a *= 0.50; if (float(i) > 1.0) a *= mix(0.15, 1.0, near); }
        g *= 0.115 * amp; vec3 N = normalize(vec3(-g.x, 1.0, -g.y)), NM = normalize(vec3(-g.x * 0.35, 1.0, -g.y * 0.35)); vec3 R = reflect(V, NM); R.y = max(R.y, 0.006);
        vec3 c = sky(R); float st = 14.0, tt = 14.0; bool hit = false; for (int i = 0; i < 26; i++) { vec3 o = vP + R * tt; if (o.y > 1050.0) break; float h = hF(o.xz); h += h > uLvl + 1.0 ? 11.0 : 0.0; if (h > o.y) { hit = true; break; } tt += st; st *= 1.22; }
        if (hit) { float lo = tt - st / 1.22, hi = tt; for (int i = 0; i < 4; i++) { float mid = (lo + hi) * 0.5; vec3 o = vP + R * mid; float h = hF(o.xz); h += h > uLvl + 1.0 ? 11.0 : 0.0; if (h > o.y) hi = mid; else lo = mid; } vec3 o = vP + R * hi; vec2 e = vec2(8.0, 0.0); vec3 gn = normalize(vec3(hF(o.xz - e) - hF(o.xz + e), 16.0, hF(o.xz - e.yx) - hF(o.xz + e.yx))); vec3 fm = texture2D(uFarMaps, o.xz / 8192.0 + 0.5).rgb; float lit = dot(fm.gb, uTOD) * max(dot(gn, uSunDir), 0.0); float tr = nd(o.xz * 0.09).x; vec3 al = mix(vec3(0.030, 0.050, 0.022) * (0.5 + tr), vec3(0.16, 0.15, 0.12), smoothstep(0.66, 0.50, gn.y)); c = air(al * (uSunC * lit * 0.32 + sky(vec3(0.0, 1.0, 0.0)) * 0.9), vP, o); }
        float F = 0.02 + 0.98 * pow(1.0 - max(dot(-V, N), 0.0), 5.0); F = clamp(F, 0.0, 1.0); float bed = hN(p), dep = max(uLvl - bed, 0.0) / max(-V.y, 0.08); vec3 amb = sky(vec3(0.0, 1.0, 0.0)) * 0.55 + uSunC * 0.10, body = vec3(0.008, 0.032, 0.030) * amb, sand = vec3(0.17, 0.13, 0.085) * (0.7 + 0.6 * nd(p * 3.0).x) * amb; vec3 under = mix(body, sand, exp(-dep * vec3(0.95, 0.42, 0.55)));
        c = mix(under, c, F); vec3 Hh = normalize(uSunDir - V); float sp = pow(max(dot(N, Hh), 0.0), mix(260.0, 1400.0, near)); c += uSunC * sp * (uNight > 0.5 ? 0.02 : 6.0) * F;
        float edge = uLvl - bed, foam = smoothstep(0.16, 0.0, edge - 0.05 * sin(t * 0.9 + nd(p * 0.2).x * 9.0)) * smoothstep(0.45, 0.75, nd(p * 2.3 + t * 0.2).x + 0.2); c = mix(c, amb * 0.8, foam * 0.6);
        c = air(c, cameraPosition, vP); float pk = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * min(1.0, 9.0 / max(pk, 1e-4)), 1.0); }` });
  const pos = [], L = [-4096, -1600, -512, 0, 512, 1600, 4096], ix = []; for (const z of L) for (const x of L) pos.push(x, level, z); for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { const a = j * 7 + i; ix.push(a, a + 7, a + 1, a + 1, a + 7, a + 8); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 3; world.root.add(me); return me;
}

/** Meadow grass: a square of blades that travels with the rider; every blade finds the ground, the wind and its place by itself. */
export function sowGrass(world, { count, size = 60, tall = 0.34, dry = 0.25 }) {
  const R = rng(5), B = 8, pos = [], uv = [], nor = [], ix = []; for (let b = 0; b < B; b++) { const a = R() * 6.283, r = 0.30 * Math.sqrt(R()), x = Math.cos(a) * r, z = Math.sin(a) * r, y = R() * 6.283, h = 0.55 + R() * 0.6, l = 0.10 + R() * 0.30, w = 0.0075 + R() * 0.005, cx = Math.cos(y), cz = Math.sin(y), k = pos.length / 3; for (const [t, s] of [[0, 1], [0.45, 0.85], [1, 0]]) { const o = l * t * t * h; for (const q of s ? [-1, 1] : [0]) { pos.push(x + cx * w * q * s * 1.0 - cz * o, h * t * (1 - 0.18 * t), z + cz * w * q * s + cx * o); uv.push(t, b / B); nor.push(-cz * 0.35 + cx * q * 0.5, 0.9, cx * 0.35 + cz * q * 0.5); } } ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('gt', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); const I = new Float32Array(count * 4); for (let i = 0; i < I.length; i++) I[i] = R(); g.setAttribute('ig', new THREE.InstancedBufferAttribute(I, 4)); g.instanceCount = count;
  const u = world.tu, m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide }), at = { value: new THREE.Vector2() };
  patch(m, { baked: 'object', bakedOffset: 0.2, snow: 0, key: 'meadow', uniforms: { uHNear: u.uHNear, uSNear: u.uSNear, uAt: at, uSize: { value: size }, uTall: { value: tall }, uDry: { value: dry }, uLow: { value: world.look.water ?? -999 } },
    vHead: `attribute vec4 ig; attribute vec2 gt; uniform highp sampler2D uHNear; uniform sampler2D uMaps, uSNear; uniform vec2 uAt, uWind; uniform float uSize, uTall, uDry, uLow; varying vec3 vG; varying float vT;
      float gh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
      float gH(vec2 p){ vec2 q = p / 0.5 + 1023.5; ivec2 i = ivec2(floor(q)); vec2 f = fract(q); return mix(mix(texelFetch(uHNear, i, 0).r, texelFetch(uHNear, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(uHNear, i + ivec2(0, 1), 0).r, texelFetch(uHNear, i + ivec2(1, 1), 0).r, f.x), f.y); }`,
    vMain: `{ vec2 p = mod(ig.xy * uSize - uAt, uSize) - uSize * 0.5 + uAt; float e = length(p - uAt) / (uSize * 0.5), h = gH(p); vec2 un = p / 1024.0 + 0.5, sl = textureLod(uSNear, un, 0.0).rg; float trk = textureLod(uMaps, un, 0.0).r, cl = gn(p * 0.13) * 0.6 + gn(p * 0.47) * 0.4;
      float k = (1.0 - smoothstep(0.72, 1.0, e)) * (1.0 - smoothstep(0.02, 0.22, trk)) * (1.0 - smoothstep(0.45, 0.75, length(sl))) * step(uLow + 0.55, h); k *= smoothstep(0.10, 0.45, cl + ig.z * 0.45 - 0.18); vT = gt.x;
      float tall = uTall * (0.45 + 1.1 * cl) * (0.75 + 0.5 * ig.w), a = ig.w * 6.283; mat2 ro = mat2(cos(a), sin(a), -sin(a), cos(a)); vec3 q = position; q.xz = ro * q.xz * (1.0 + 0.5 * ig.z); float gu = gn(p * 0.09 - uWind * uTime * 1.1), ph = uTime * (2.0 + ig.z) + p.x * 0.8 + p.y * 0.6; q.y *= tall; q.xz *= mix(0.9, tall * 1.6, gt.x); q.xz += uWind * gt.x * gt.x * tall * (0.25 + 1.1 * gu + 0.16 * sin(ph)); q *= k;
      transformed = vec3(p.x, h - 0.02, p.y) + q; objectNormal; float dr = smoothstep(0.45, 0.8, gn(p * 0.05 + 9.0) * 0.6 + gh(ig.zw + gt.y) * 0.5) * (0.4 + uDry); vG = mix(vec3(0.105, 0.170, 0.030), vec3(0.165, 0.210, 0.050), gh(ig.wz + gt.y * 3.1)); vG = mix(vG, vec3(0.24, 0.20, 0.080), dr);
      if (gh(ig.xz) > 0.975 && gt.y < 0.3) { vG = mix(vG, gh(ig.zy) > 0.45 ? vec3(0.62, 0.60, 0.55) : vec3(0.62, 0.42, 0.03), step(0.9, gt.x)); } vG *= mix(0.30, 1.35, gt.x); if (k < 0.02) transformed = vec3(0.0, -9000.0, 0.0); }`,
    fHead: 'varying vec3 vG; varying float vT;', fMap: 'diffuseColor.rgb = vG; gBakedAO *= mix(0.45, 1.0, vT);',
    fNormal: 'normal = normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, 0.55));',
    fLight: '\n#if NUM_DIR_LIGHTS > 0\n { float back = pow(max(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.0), 2.0) * 0.9 + 0.14; reflectedLight.directDiffuse += directionalLights[0].color * gBakedSun * (1.0 - uNight) * back * vG * vT * vec3(0.75, 0.80, 0.30) * 0.5; }\n#endif' });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.receiveShadow = true; world.root.add(me); return { me, at };
}
