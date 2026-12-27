// Paint for the bike and the riding gear: colours, patterns, and what has to be done to earn them.
import * as THREE from 'three';

/** Patterns run over the main colour. The numbers are the ones PAINT in bike.js knows. */
const P = { plain: 0, slash: 1, camo: 2, fade: 3, hex: 4, shard: 5, contour: 6 };
/** name, main colour, accent, second colour, pattern, what opens it: a rider level, { gold: n } courses with gold or better, { plat: n } or { cups: n } won. */
export const PAINTS = [
  ['Factory', 0x0a36cf, 0xd4ff12], ['Ember', 0xb3080c, 0xffc21a], ['Violet', 0x4a12b8, 0x2ff0d0], ['Lagoon', 0x007f8c, 0xff6a13], ['Solar', 0xf2a900, 0x101319], ['Rose', 0xe0156f, 0x7fe3ff], ['Stealth', 0x0e1014, 0xff4a12], ['Frost', 0x8fb4c9, 0x0a36cf],
  ['Slipstream', 0x0b0d12, 0x35e0ff, 0x0a6cff, P.slash, 2], ['Dune', 0xa8763a, 0xf4e2b8, 0x4a3118, P.camo, 3], ['Sunset', 0xff7a12, 0xffe08a, 0xa80a4e, P.fade, 4], ['Hive', 0xf0a800, 0xffffff, 0x14110a, P.hex, 6],
  ['Shatter', 0xe8ecf2, 0xff2a2a, 0x11151d, P.shard, 7], ['Pine', 0x1d3b22, 0xff8a1a, 0x7d8a4a, P.camo, 9], ['Contour', 0x0f2a3a, 0xff5a3c, 0x7fe0d0, P.contour, 11], ['Reef', 0x00a39a, 0xffd23c, 0x173aa8, P.fade, 13],
  ['Dazzle', 0xf4f2ea, 0xf4f2ea, 0x0c0d10, P.slash, 15], ['Gilt', 0xc98a1c, 0x14100a, 0x5a2f06, P.hex, { gold: 12 }], ['Champion', 0xb00818, 0xffd66a, 0x1a0508, P.shard, { cups: 4 }], ['Platinum', 0xc9d6de, 0x2ff0ff, 0x5c7486, P.contour, { plat: 10 }],
];

/** Has it been earned? career: the save, best: best run of every course. */
export function earned(p, career, best, free) {
  const n = p[5]; if (!n || free) return true; if (typeof n === 'number') return career.level >= n; const m = Object.values(best);
  return n.gold ? m.filter((b) => b.m >= 3).length >= n.gold : n.plat ? m.filter((b) => b.m >= 4).length >= n.plat : Object.values(career.d.cups).filter((v) => v > 2).length >= n.cups;
}
export const toEarn = (p) => { const n = p[5]; return typeof n === 'number' ? `Rider level ${n}` : n.gold ? `${n.gold} gold medals` : n.plat ? `${n.plat} platinum medals` : `Win all ${n.cups} cups`; };
/** Puts a scheme on: u is one of the two sets of uniforms in bike.js. */
export function wear(u, p) { u.uPA.value.set(p[1]); u.uPB.value.set(p[2]); u.uPC.value.set(p[3] ?? p[1]); u.uPP.value = p[4] || 0; }

const hex = (v) => new THREE.Color(v), fr = (v) => v - Math.floor(v), h2 = (a, b) => fr(Math.sin(a * 127.1 + b * 311.7) * 43758.5453), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = sm(0, 1, x - i), v = sm(0, 1, y - j); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };
/** The same patterns drawn flat for the buttons in the garage. */
export function swatch(p) {
  const c = document.createElement('canvas'), W = c.width = 176, H = c.height = 88, g = c.getContext('2d'), d = g.createImageData(W, H), A = hex(p[1]), B = hex(p[2]), D = hex(p[3] ?? p[1]), t = p[4] || 0, s = [A, B, D].map((q) => q.getStyle().match(/\d+/g).map(Number));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = i / 88, y = 1 - j / 88; let m = 0; if (t === P.slash) m = fr(x * 2.6 + y * 1.5) < 0.42 ? 1 : 0; else if (t === P.camo) m = noise(x * 5, y * 7) * 0.65 + noise(x * 13 + 9, y * 15) * 0.35 > 0.52 ? 1 : 0; else if (t === P.fade) m = sm(0.9, 0.1, y + (x - 1) * 0.25);
    else if (t === P.hex) { const r = 0.16, q = [x / r, y / r / 0.866], o = Math.floor(q[1]) % 2 ? 0.5 : 0, a = fr(q[0] + o) - 0.5, b = fr(q[1]) - 0.5; m = Math.max(Math.abs(a), Math.abs(a) * 0.5 + Math.abs(b) * 0.866) > 0.41 ? 1 : 0; } else if (t === P.shard) { const u = x * 3 + y * 2, v = y * 4 - x; m = h2(Math.floor(u), Math.floor(v) + (fr(u) > fr(v) ? 40 : 0)) > 0.55 ? 1 : 0; } else if (t === P.contour) m = Math.abs(fr(noise(x * 2.4, y * 2.4) * 6) - 0.5) < 0.12 ? 1 : 0;
    const acc = x * 1.0 + y * 0.45 > 1.72, o = (j * W + i) * 4; for (let k = 0; k < 3; k++) d.data[o + k] = acc ? s[1][k] : s[0][k] * (1 - m) + s[2][k] * m; d.data[o + 3] = 255;
  }
  g.putImageData(d, 0, 0); return c;
}
