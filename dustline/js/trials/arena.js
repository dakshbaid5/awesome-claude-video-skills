// The stadium: a rounded bowl of stands around a dirt floor, a crowd of thousands, light banks under the roof, LED boards and screens.
import * as THREE from 'three';
import { U, patch, texture, rng } from '../shared.js';
import { frameOf } from './site.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const LANE = 6.2; // the rival rides this far to the left of the player
const Q0 = -46, Q1 = 20, S0 = -40, S1 = 268, RAD = 20;
const LOW = { d: 1.6, h: 1.55, n: 15, dd: 0.86, dh: 0.44 }, UP = { d: 13.2, h: 11.2, n: 17, dd: 0.80, dh: 0.62 };

/** The inner edge of the bowl, as points with an outward direction and the distance walked so far. */
const EDGE = (() => {
  const P = [], put = (q, s, a) => P.push({ q, s, nq: Math.cos(a), ns: Math.sin(a) }), line = (q0, s0, q1, s1, a) => { const L = Math.hypot(q1 - q0, s1 - s0), n = Math.max(1, Math.round(L / 6)); for (let i = 0; i < n; i++) put(q0 + (q1 - q0) * i / n, s0 + (s1 - s0) * i / n, a); }, arc = (q, s, a0) => { for (let i = 0; i < 10; i++) { const a = a0 + i / 10 * Math.PI / 2; put(q + Math.cos(a) * RAD, s + Math.sin(a) * RAD, a); } };
  line(Q1, S0 + RAD, Q1, S1 - RAD, 0); arc(Q1 - RAD, S1 - RAD, 0); line(Q1 - RAD, S1, Q0 + RAD, S1, Math.PI / 2); arc(Q0 + RAD, S1 - RAD, Math.PI / 2); line(Q0, S1 - RAD, Q0, S0 + RAD, Math.PI); arc(Q0 + RAD, S0 + RAD, Math.PI); line(Q0 + RAD, S0, Q1 - RAD, S0, Math.PI * 1.5); arc(Q1 - RAD, S0 + RAD, Math.PI * 1.5); P.push({ ...P[0] });
  let l = 0; P.forEach((p, i) => { if (i) l += Math.hypot(p.q - P[i - 1].q, p.s - P[i - 1].s); p.l = l; }); return P;
})();
const ROUND = EDGE.at(-1).l;
function edge(l) { let i = 1; while (i < EDGE.length - 1 && EDGE[i].l < l) i++; const a = EDGE[i - 1], b = EDGE[i], t = (l - a.l) / (b.l - a.l), nq = a.nq + (b.nq - a.nq) * t, ns = a.ns + (b.ns - a.ns) * t, k = Math.hypot(nq, ns); return { q: a.q + (b.q - a.q) * t, s: a.s + (b.s - a.s) * t, nq: nq / k, ns: ns / k }; }

/** Runs strips of a cross-section around the bowl. strips: [d0, h0, d1, h1, shade], seen from the inside or from above. */
function sweep(strips, uk = 1, vk = 1) {
  const P = [], N = [], T = [], C = [], ix = []; for (const [d0, h0, d1, h1, k = 1] of strips) {
    const L = Math.hypot(d1 - d0, h1 - h0), nd = -(h1 - h0) / L, nh = (d1 - d0) / L, b = P.length / 3; // the normal points to the middle and upwards
    EDGE.forEach((e, i) => { for (const [d, h, v] of [[d0, h0, 0], [d1, h1, L]]) { P.push(e.q + e.nq * d, h, e.s + e.ns * d); N.push(e.nq * nd, nh, e.ns * nd); T.push(e.l * uk, v * vk); C.push(...(Array.isArray(k) ? k : [k, k, k])); } if (i) { const j = b + i * 2; ix.push(j - 2, j, j - 1, j - 1, j, j + 1); } });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(ix); return g;
}
const canvas = (w, h, draw) => { const e = document.createElement('canvas'); e.width = w; e.height = h; draw(e.getContext('2d'), w, h); const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const word = (x, t, X, Y, s, c, al = 'left') => { x.font = `italic 900 ${s}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; x.fillStyle = c; x.textAlign = al; x.textBaseline = 'middle'; x.fillText(t, X, Y); };

/** Lamps under the edge of the roof on both long sides. */
export function arenaLamps(at) {
  const L = [], c = { at }, W = frameOf(c), p = (q, s) => V(q, 0, s).applyMatrix4(W); for (let s = -22, i = 0; s < 250; s += 12, i++) for (const [q, tq, k] of [[Q0 + 3, 2, 1.0], [Q1 + 2, 1, 0.30]]) { const a = p(q, s + (q > 0 ? 6 : 0)), b = p(tq, s + (q > 0 ? 6 : 0) + (i % 3 - 1) * 3); L.push({ x: a.x, z: a.z, y: 0, h: 23.2, tx: b.x, tz: b.z, k, pad: true }); } return L;
}

export async function buildArena(world, at, venue) {
  const G = new THREE.Group(), R = rng(77), low = Math.max(0.85, world.tier.crowd || 1), M = world.M; G.applyMatrix4(frameOf({ at })); world.root.add(G); const mesh = (g, m, o = {}) => { const e = new THREE.Mesh(g, m); e.receiveShadow = false; e.castShadow = false; Object.assign(e, o); G.add(e); return e; };
  // --- stands: treads and risers, tier by tier
  const tier = (t) => { const o = []; for (let i = 0; i < t.n; i++) { const d = t.d + i * t.dd, h = t.h + i * t.dh; o.push([d, h, d + t.dd, h, 0.62 + R() * 0.12], [d + t.dd, h, d + t.dd, h + t.dh, 0.40]); } return o; }, endL = [LOW.d + LOW.n * LOW.dd, LOW.h + LOW.n * LOW.dh], endU = [UP.d + UP.n * UP.dd, UP.h + UP.n * UP.dh];
  mesh(sweep([[0, 0, 0, 1.5, 0.5], [0, 1.5, LOW.d, LOW.h, 0.6], ...tier(LOW), [endL[0], endL[1], endL[0] + 1.6, endL[1], 0.5], [endL[0] + 1.6, endL[1], endL[0] + 1.6, UP.h - 1.4, 0.16], [UP.d, UP.h - 1.4, UP.d, UP.h, 0.5], ...tier(UP), [endU[0], endU[1], endU[0], 27.5, 0.10]]), M.concrete);
  // the roof: its underside, the fascia and the beams
  mesh(sweep([[endU[0] + 1, 27.3, 2.2, 24.6, 0.35], [2.2, 24.6, 1.8, 26.2, [0.02, 0.11, 0.50]]]), patch(new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.6, metalness: 0.2, vertexColors: true, side: THREE.DoubleSide }), { baked: 'object', key: 'trialplain' }));
  const K = world.kit(G); for (let l = 4; l < ROUND - 4; l += 12) { const e = edge(l), b = (d, h) => [e.q + e.nq * d, h, e.s + e.ns * d]; K.tube('steel', b(2.6, 24.0), b(endU[0], 26.6), 0.11); K.tube('steel', b(2.6, 22.7), b(endU[0] - 4, 25.0), 0.08); for (let i = 0; i < 7; i++) { const u = i / 7, v = (i + 1) / 7, D = (t) => 2.6 + (endU[0] - 6.6) * t; K.tube('steel', b(D(u), 22.7 + 2.3 * u), b(D(v), 24.0 + 2.6 * v), 0.045, 6); K.tube('steel', b(D(v), 22.7 + 2.3 * v), b(D(v), 24.0 + 2.6 * v), 0.045, 6); } }
  let last = null; for (let l = 0; l <= ROUND; l += 3) { const e = edge(Math.min(l, ROUND - 0.01)), p = [e.q + e.nq * 2.6, 22.7, e.s + e.ns * 2.6]; if (last) { K.tube('steel', last, p, 0.07, 6); K.tube('steel', [last[0], 23.9, last[2]], [p[0], 23.9, p[2]], 0.07, 6); K.tube('steel', last, [p[0], 23.9, p[2]], 0.035, 5); } last = p; }
  for (const L of arenaLamps([0, 0, 0, 0])) { const s = L.z, q = L.x, to = q < 0 ? 1 : -1; for (const u of [-1.15, 0, 1.15]) K.box('black', 0.5, 0.75, 0.95, q - to * 0.15, 23.05, s + u, [0, 0, to * 0.5]); }
  // --- seats: one tile per seat, cut out of a strip behind every row
  const seat = canvas(64, 64, (x) => { x.clearRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.beginPath(); x.roundRect(5, 4, 54, 60, 12); x.fill(); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(5, 44, 54, 20); }); seat.wrapS = THREE.RepeatWrapping;
  const rows = (t) => Array.from({ length: t.n }, (_, i) => { const d = t.d + i * t.dd + 0.52, h = t.h + i * t.dh; return [d, h + 0.36, d + 0.10, h + 0.80, i % 6 < 3 ? [0.012, 0.050, 0.30] : [0.018, 0.022, 0.034]]; });
  { const g = sweep([...rows(LOW), ...rows(UP)], 1 / 0.55, 1 / 0.45); mesh(g, patch(new THREE.MeshStandardMaterial({ map: seat, alphaTest: 0.5, roughness: 0.5, vertexColors: true, side: THREE.DoubleSide }), { baked: 'object', key: 'trialplain' })); }
  // --- LED boards along the fence and between the tiers
  const led = canvas(4096, 128, (x, w, h) => { x.fillStyle = '#05070c'; x.fillRect(0, 0, w, h); const S = [['#0a36cf', '#fff', 'DUSTLINE ARENA'], ['#d4ff12', '#0b0d12', 'KORA RACING'], ['#0b0d12', '#ff4a26', 'CUP NIGHT'], ['#f1f1ec', '#0a36cf', 'DUSTLINE TRIALS']]; S.forEach(([b, f, t], i) => { const X = i * 1024; x.fillStyle = b; x.fillRect(X, 0, 1024, h); word(x, t, X + 512, h / 2 + 5, 84, f, 'center'); x.fillStyle = f; for (const o of [0, 1]) { x.beginPath(); x.moveTo(X + 20 + o * 34, h); x.lineTo(X + 40 + o * 34, h); x.lineTo(X + 78 + o * 34, 0); x.lineTo(X + 58 + o * 34, 0); x.fill(); } }); x.fillStyle = 'rgba(0,0,0,.30)'; for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h); for (let i = 0; i < h; i += 4) x.fillRect(0, i, w, 1); }); led.wrapS = THREE.RepeatWrapping;
  const glow = (t, k) => new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(k, k, k) }), strip = (d, h0, h1) => sweep([[d, h0, d, h1]], 1 / 34, 1 / (h1 - h0)); world.led = led; mesh(strip(-0.12, 0.22, 1.28), glow(led, 1.25)); mesh(strip(endL[0] + 1.45, UP.h - 1.35, UP.h - 0.25), glow(led, 1.1));
  // --- screens under the roof
  const scr = document.createElement('canvas'); scr.width = 1024; scr.height = 448; const st = world.screenT = new THREE.CanvasTexture(scr); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8; world.screen = scr;
  for (const [q, s, y, w] of [[Q1 + 7, 62, -Math.PI / 2, 21], [Q1 + 7, 166, -Math.PI / 2, 21], [-13, S1 + 7, Math.PI, 24], [-13, S0 - 7, 0, 24]]) { const h = w * 448 / 1024, e = mesh(new THREE.PlaneGeometry(w, h), glow(st, 1.5)); e.position.set(q, 17.9, s); e.rotation.y = y; const f = mesh(new THREE.BoxGeometry(w + 0.7, h + 0.7, 0.8), M.black); if (!f.geometry.attributes.color) f.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(f.geometry.attributes.position.count * 3).fill(1), 3)); f.position.set(q + Math.sin(y) * -0.45, 17.9, s + Math.cos(y) * -0.45); f.rotation.y = y; }
  drawScreen(world, { top: 'DUSTLINE ARENA', big: 'CUP NIGHT' });
  K.flush();
  // --- the crowd: every tier full, stairs kept clear
  const P = [], sit = venue.seats.map((n) => venue.people.indexOf(n)), up = [...venue.cheer, ...venue.stand].map((n) => venue.people.indexOf(n)), F = [], wm = G.matrixWorld.clone().copy(G.matrix), h0 = at[2];
  for (const t of [LOW, UP]) for (let i = 0; i < t.n; i++) { const d = t.d + i * t.dd + 0.40, h = t.h + i * t.dh; for (let l = R() * 0.5; l < ROUND; l += 0.56) { if ((l + 5) % 11.8 < 1.25 || R() > 0.90 * low) continue; const e = edge(l), on = R() < 0.34, w = V(e.q + e.nq * d, h + (on ? 0 : -0.02), e.s + e.ns * d).applyMatrix4(wm), yaw = Math.atan2(-e.nq, -e.ns) + h0 + (R() - 0.5) * 0.3, L = on ? up : sit; P.push([w.x, w.y + at[3] * 0, w.z, yaw, L[(R() * L.length) | 0], R(), 0.94 + R() * 0.12, l]); if (R() < 0.12) F.push(w.x, w.y + 1.3, w.z, R()); } }
  await crowd(world, P, venue); if (F.length) world.buildFlashes(F);
  world.confetti = confetti(world, at); return G;
}

/** Tells the big screens what to show. */
export function drawScreen(world, o) {
  const k = JSON.stringify(o); if (!world.screen || world.screenK === k) return; world.screenK = k; const x = world.screen.getContext('2d'), w = 1024, h = 448; const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#0a36cf'); g.addColorStop(1, '#061a66'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.fillStyle = '#d4ff12'; for (const i of [0, 1, 2]) { x.beginPath(); x.moveTo(w - 330 + i * 70, 0); x.lineTo(w - 295 + i * 70, 0); x.lineTo(w - 495 + i * 70, h); x.lineTo(w - 530 + i * 70, h); x.globalAlpha = 0.18; x.fill(); x.globalAlpha = 1; }
  if (o.rows) { word(x, o.top, 44, 58, 52, '#d4ff12'); o.rows.forEach(([a, b, c], i) => { const y = 160 + i * 128; x.fillStyle = 'rgba(5,7,12,.62)'; x.fillRect(30, y - 54, w - 60, 108); x.fillStyle = c; x.fillRect(30, y - 54, 18, 108); word(x, a, 76, y + 4, 76, '#fff'); word(x, b, w - 60, y + 4, 76, '#fff', 'right'); }); }
  else { word(x, o.top, w / 2, 120, 72, '#d4ff12', 'center'); word(x, o.big, w / 2, 268, o.big.length > 9 ? 120 : 170, '#fff', 'center'); }
  x.fillStyle = 'rgba(0,0,0,.20)'; for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h); for (let i = 0; i < h; i += 4) x.fillRect(0, i, w, 1); world.screenT.needsUpdate = true;
}

/** Photographs the ten modelled spectators from three sides and stands thousands of those pictures in the seats. */
async function crowd(world, P, venue) {
  const R = world.renderer, cw = 144, ch = 256, nP = venue.people.length, A = 3, rt = new THREE.WebGLRenderTarget(cw * nP, ch * A, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-0.62, 0.62, 2.16, -0.045, 0.1, 9), map = await texture('people_d.webp', { dir: 'venue/', srgb: true, repeat: true, aniso: 4 });
  const sm = new THREE.ShaderMaterial({ uniforms: { t: { value: map } }, vertexShader: 'varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 u; varying vec3 n; void main(){ vec3 c = texture2D(t, u).rgb; float k = 0.62 + 0.38 * normalize(n).y; gl_FragColor = vec4(sqrt(c * k), 1.0); }', side: THREE.DoubleSide });
  const old = { a: R.autoClear, c: R.getClearColor(new THREE.Color()), al: R.getClearAlpha() }; R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.autoClear = false; cam.position.set(0, 0, 4);
  for (let i = 0; i < nP; i++) for (let a = 0; a < A; a++) { const m = new THREE.Mesh(venue.geo[`${venue.people[i]}_0`][0].geo, sm); m.rotation.y = (a - 1) * 0.85; sc.add(m); rt.viewport.set(i * cw, a * ch, cw, ch); rt.scissor.set(i * cw, a * ch, cw, ch); rt.scissorTest = true; R.setRenderTarget(rt); R.render(sc, cam); sc.remove(m); }
  rt.viewport.set(0, 0, cw * nP, ch * A); rt.scissorTest = false; R.setRenderTarget(null); R.autoClear = old.a; R.setClearColor(old.c, old.al); sm.dispose(); map.dispose();
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('ip', new THREE.InstancedBufferAttribute(new Float32Array(P.flatMap((p) => p.slice(0, 4))), 4)); g.setAttribute('it', new THREE.InstancedBufferAttribute(new Float32Array(P.flatMap((p) => p.slice(4))), 4)); g.instanceCount = P.length;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, alphaTest: 0.4 }); patch(m, { baked: 'none', key: 'crowdcard', uniforms: { tCr: { value: rt.texture }, uCheer: U.uCheer },
    vHead: 'attribute vec4 ip, it; uniform float uCheer; varying vec2 vC; varying vec2 vWho; varying vec3 vRt, vBk; varying float vX, vH;',
    vMain: `{ vec2 to = normalize(cameraPosition.xz - ip.xz); float az = atan(to.x, to.y), rel = atan(sin(az - ip.w), cos(az - ip.w)); vRt = vec3(to.y, 0.0, -to.x); vBk = vec3(to.x, 0.0, to.y); float row = floor(clamp(1.5 - rel / 0.85, 0.0, 2.999)); vC = vec2((it.x + position.x + 0.5) / ${nP}.0, (row + position.y) / 3.0); vWho = vec2(it.y, fract(it.y * 57.31)); vX = position.x * 2.0; vH = position.y;
      float ph = it.y, t = uTime * (1.1 + ph) + ph * 40.0, j = clamp(uCheer * 1.6 - fract(ph * 9.1) * 0.6, 0.0, 1.0), wave = pow(max(0.0, sin(it.w * 0.0209 - uTime * 0.55)), 60.0); float hop = abs(sin(uTime * (5.5 + ph * 3.0) + ph * 20.0)) * 0.16 * j + wave * 0.32;
      transformed = ip.xyz + it.z * (vRt * (position.x * 1.24 + sin(t) * 0.03 * position.y * (0.4 + j)) + vec3(0.0, position.y * 2.205 - 0.045, 0.0)) + vec3(0.0, hop, 0.0); }`,
    fHead: 'uniform sampler2D tCr; varying vec2 vC; varying vec2 vWho; varying vec3 vRt, vBk; varying float vX, vH;',
    fMap: `vec4 tc = texture2D(tCr, vC); { vec3 c = tc.rgb / max(tc.a, 0.02); c *= c; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / (mx + 1e-4), hu = c.r >= mx ? (c.g - c.b) / (mx - mn + 1e-4) : 3.0; float cloth = max(smoothstep(0.25, 0.5, sat) * (1.0 - smoothstep(0.02, 0.14, hu) * (1.0 - smoothstep(0.50, 0.62, hu))), 1.0 - smoothstep(0.10, 0.22, sat)); vec3 hue = 0.5 + 0.5 * cos(6.2831 * (vWho.x * 3.0 + vec3(0.0, 0.33, 0.67))); vec3 dye = mix(vec3(0.05 + 0.75 * vWho.y), hue * (0.25 + 0.6 * vWho.y), step(0.55, fract(vWho.x * 11.7))); diffuseColor.rgb = mix(c, dye * (0.18 + 0.95 * mx), cloth * 0.72) * 0.62; diffuseColor.a = clamp((tc.a - 0.4) / max(fwidth(tc.a), 1e-3) + 0.5, 0.0, 1.0); gBakedSun = 1.0; gBakedAO = mix(0.35, 1.0, smoothstep(0.0, 0.6, vH)); }`,
    fNormal: '{ float hx = clamp(vX * 1.7, -1.0, 1.0); vec3 n3 = normalize(vRt * hx + vec3(0.0, 0.35, 0.0) + vBk * sqrt(max(0.05, 1.0 - hx * hx))); normal = normalize((viewMatrix * vec4(n3, 0.0)).xyz); }' });
  m.alphaToCoverage = world.tier.msaa > 0; const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 2; world.root.add(me); world.crowdRT = rt; return me;
}

/** Paper strips blown over the floor when a cup is won. */
function confetti(world, at) {
  const n = world.tier.fine ? 2600 : 1200, R = rng(9), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = R(); g.setAttribute('ir', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
  const t0 = { value: -99 }, o = { value: V() }, m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, toneMapped: false, uniforms: { uTime: U.uTime, t0, o }, vertexShader: `attribute vec4 ir; uniform float uTime, t0; uniform vec3 o; varying vec3 c; varying float l; void main(){ float t = uTime - t0 - ir.w * 0.9; if (t < 0.0 || t > 11.0) { gl_Position = vec4(2.0); return; } float a = ir.x * 6.2831, sp = 2.0 + ir.y * 7.0, u = 13.0 + ir.z * 8.0, dr = 1.5, T = (1.0 - exp(-dr * t)) / dr; vec3 p = o + vec3(cos(a) * sp * T * 1.5, 0.6 + (u + 1.6 / dr) * T - 1.6 * t, sin(a) * sp * T * 1.5); p.x += sin(t * 2.0 + ir.y * 30.0) * 0.35; p.z += cos(t * 1.7 + ir.x * 30.0) * 0.35; p.y = max(p.y, o.y + 0.02);
      float s = p.y <= o.y + 0.021 ? 0.0 : 1.0, r = t * (4.0 + ir.z * 9.0) * s + ir.y * 9.0; vec3 q = vec3(position.x * 0.045, position.y * 0.10, 0.0); q = vec3(q.x, q.y * cos(r), q.y * sin(r)); float b = ir.w * 6.28 + t * s; q.xz = mat2(cos(b), -sin(b), sin(b), cos(b)) * q.xz; l = 0.35 + 0.65 * abs(cos(r)); c = ir.x < 0.34 ? vec3(0.66, 1.0, 0.006) : ir.x < 0.67 ? vec3(0.02, 0.10, 0.9) : vec3(0.9, 0.9, 0.86); gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0); }`, fragmentShader: 'varying vec3 c; varying float l; void main(){ gl_FragColor = vec4(c * l * 1.3, 1.0); }' });
  const e = new THREE.Mesh(g, m); e.frustumCulled = false; world.root.add(e); void at; return (p) => { o.value.set(...p); t0.value = U.uTime.value; };
}
