// The track editor: a course is a row of pieces laid from left to right. The strip below shows it from the side, the game shows it in 3D above.
import { Course } from './build.js';
import { ARENA, COURSES } from './courses.js';

const line = (id) => COURSES.find((c) => c.id === id);
/** One free line of ground in every place, and how long a course may be there. */
export const GROUNDS = { arena: { at: ARENA, slope: 0, max: 236 }, canyon: { at: line('first').at, slope: line('first').slope, max: 286 }, lake: { at: line('mile').at, slope: line('mile').slope, max: 304 }, alps: { at: line('leap').at, slope: line('leap').slope, max: 268 } };
export const HOURS = { stadium: 'Floodlights', golden: 'Late sun', noon: 'Midday', dusk: 'Dusk', dawn: 'Dawn', night: 'Night', nightrain: 'Night rain', storm: 'Storm', rain: 'Rain', clearing: 'After the rain', lakegold: 'Late sun', lakenoon: 'Midday', lakedusk: 'Dusk', lakemist: 'Mist', lakerain: 'Rain', lakenight: 'Night', alpnoon: 'Midday', alpgold: 'Late sun', alpdawn: 'Dawn', alpdusk: 'Dusk', blizzard: 'Snowstorm', alpnight: 'Night' };
export const hoursOf = (place) => (place === 'arena' ? ['stadium'] : [...new Set(COURSES.filter((c) => c.place === place).map((c) => c.time))]);

const len = (d, lo, hi, n = 'Length') => [n, lo, hi, 0.5, d, 'm'], hgt = (d, lo, hi, n = 'Height') => [n, lo, hi, n === 'Radius' ? 0.05 : 0.1, d, 'm'], room = (d) => ['Room after', 2, 20, 0.5, d, 'm'];
/** name, group, parameters [label, least, most, step, usual, unit], and how the piece is laid */
export const PIECES = {
  flat: ['Flat', 'Dirt', [len(8, 2, 40)], (c, l) => c.flat(l)],
  bump: ['Bump', 'Dirt', [len(8, 4, 20), hgt(1.2, 0.3, 3.5)], (c, l, h) => c.bump(l, Math.min(h, l * 0.28))],
  up: ['Climb', 'Dirt', [len(9, 4, 24), hgt(2.4, 0.4, 7)], (c, l, h) => c.hill(l, Math.min(h, l * 0.62, 9 - c.h))],
  down: ['Landing', 'Dirt', [len(10, 4, 26), hgt(2, 0.4, 8)], (c, l, h) => c.land(l, Math.min(h, l * 0.5, c.h + 4))],
  kick: ['Kicker', 'Dirt', [len(5, 3, 10), hgt(1.4, 0.4, 3.4)], (c, l, h) => c.kick(l, Math.min(h, l * 0.42, 9 - c.h))],
  drop: ['Drop', 'Dirt', [hgt(1.5, 0.4, 4)], (c, h) => c.drop(Math.min(h, c.h + 4))],
  gap: ['Gap', 'Dirt', [len(6, 2.5, 20)], (c, l) => c.gap(l, 4)],
  whoops: ['Whoops', 'Dirt', [['How many', 2, 12, 1, 5, ''], hgt(0.5, 0.2, 1)], (c, n, h) => c.whoops(n, 4, h)],
  cp: ['Checkpoint', 'Course', [], (c) => c.cp()],
  boom: ['Fire blast', 'Course', [['Size', 0.6, 1.6, 0.1, 1, '×']], (c, k) => c.boom(0, k)],
  log: ['Log', 'Obstacles', [hgt(0.3, 0.2, 0.55, 'Radius'), room(5)], (c, r, a) => c.log(0, r).flat(a)],
  logs: ['Log pile', 'Obstacles', [hgt(0.3, 0.2, 0.45, 'Radius'), room(6)], (c, r, a) => c.logs(0, r).flat(a)],
  tyre: ['Tyre', 'Obstacles', [hgt(0.65, 0.4, 1.1, 'Radius'), room(5)], (c, r, a) => c.tyre(0, r).flat(a)],
  pipe: ['Pipe', 'Obstacles', [hgt(0.65, 0.4, 1, 'Radius'), room(5)], (c, r, a) => c.pipe(0, r).flat(a)],
  rock: ['Boulder', 'Obstacles', [['Shape', 1, 3, 1, 1, ''], ['Size', 0.6, 1.6, 0.05, 1, '×'], room(6)], (c, k, s, a) => c.rock(0, ['boulder_05', 'boulder_02', 'boulder_04'][k - 1], s).flat(a)],
  box: ['Step', 'Obstacles', [len(3, 1.5, 10), hgt(0.8, 0.3, 2.4), room(6)], (c, l, h, a) => c.box(0, l, h, { look: 'pallets' }).flat(l + a)],
  crates: ['Loose crates', 'Obstacles', [['How many', 1, 6, 1, 3, ''], room(7)], (c, n, a) => { for (let i = 0; i < n; i++) i < 3 ? c.crate(i * 0.72) : i < 5 ? c.crate((i - 3) * 0.72 + 0.36, 1.05) : c.crate(0.72, 1.75); return c.flat(a); }],
  car: ['Vehicle', 'Obstacles', [['Pickup or van', 1, 2, 1, 1, ''], room(8)], (c, k, a) => (k > 1 ? c.car(0, 'van').deck([[-6.2, 0], [-1.2, 1.9]]) : c.car(0, 'pickup').deck([[-4, 0], [0.12, 1.02]])).flat(5.3 + a), 6.4],
  cont: ['Container', 'Obstacles', [['How many', 1, 3, 1, 1, ''], room(8)], (c, n, a) => { c.deck([[-0.2, 0], [6, 2.2]]); for (let i = 0; i < n; i++) c.container(6.05 + i * 8.1); const e = 12.15 + (n - 1) * 8.1; return c.deck([[e, 2.59], [e + 6, 0]]).flat(e + 6 + a); }],
  span: ['Raised deck', 'Obstacles', [len(10, 3, 40), hgt(2.2, 0.6, 5)], (c, l, h) => c.deck([[0, 0], [h * 2.5, h], [h * 2.5 + l, h], [h * 5.4 + l, 0]]).flat(h * 5.4 + l + 1)],
  loop: ['Loop', 'Machines', [hgt(3.3, 3, 3.8, 'Radius'), room(16)], (c, r, a) => c.loop(9, r).flat(9 + r + a), 2],
  bridge: ['Rope bridge', 'Machines', [len(12, 5, 24), ['Sag', 0.3, 2, 0.1, 0.8, 'm']], (c, l, s) => c.bridge(l, s).gap(l, 5)],
  seesaw: ['Seesaw', 'Machines', [len(7, 5, 10), hgt(1, 0.6, 1.8), room(6)], (c, l, h, a) => c.seesaw(l / 2 + 0.6, l, h).flat(l + 1 + a)],
  lift: ['Lift', 'Machines', [hgt(3.4, 1.5, 5), ['Round trip', 4.5, 10, 0.5, 6.5, 's'], room(5)], (c, h, p, a) => { const e = 11 + h * 2.5; return c.lift(3, 4, 0.02, h, p, 0).deck([[5.15, h], [11, h], [e, 0]]).kill1(5.3, e - 3).flat(e + a); }],
  fall: ['Breaking planks', 'Machines', [['How many', 1, 6, 1, 3, ''], ['Hold time', 0.2, 1, 0.05, 0.5, 's'], room(6)], (c, n, w, a) => { c.deck([[0, 0], [6.4, 2.46]]); for (let i = 0; i < n; i++) c.fall(8.1 + i * 3.2, 3, 2.46, { wait: w }); const e = 6.6 + n * 3.2; return c.deck([[e, 2.46], [e + 3, 2.46], [e + 9, 0]]).kill1(6.7, e, 1.2).flat(e + 9 + a); }],
  drum: ['Roller', 'Machines', [hgt(0.95, 0.6, 1.3, 'Radius'), ['Speed', -4, 4, 0.5, -2.5, 'm/s'], room(6)], (c, r, v, a) => c.drum(r, r, 0.2, v || 0.5).flat(r * 2 + a)],
  swing: ['Swinging log', 'Machines', [['Period', 2.4, 5, 0.1, 3.4, 's'], ['Reach', 0.5, 1.2, 0.05, 0.9, ''], room(6)], (c, p, k, a) => c.swing(3, 6.6, 3.3, 0.4, p, k).flat(3 + a)],
  draw: ['Drawbridge', 'Machines', [room(5)], (c, a) => c.draw(0, 6, 0, 1.15, 0.3, -7).deck([[5.7, 1.75], [11.7, 1.75], [17.7, 0.6], [19.7, 0]]).flat(20 + a)],
};
const usual = (k) => [k, ...PIECES[k][2].map((q) => q[4])];
export const blank = (place = 'arena') => ({ id: Date.now().toString(36), name: 'My track', place, time: hoursOf(place)[0], p: [['flat', 16], usual('kick'), usual('gap'), ['down', 9, 1.4], ['flat', 10], ['cp'], usual('log'), usual('tyre'), ['up', 9, 2.4], ['flat', 3], ['kick', 5, 1.2], ['gap', 7], ['down', 13, 3.6], ['flat', 8]] });

const num = (v, q) => { const n = Number(v); return Number.isFinite(n) ? Math.min(q[2], Math.max(q[1], Math.round(n / q[3]) * q[3])) : q[4]; };
/** Makes anything read from storage or a share code into a track that can be built, or nothing. */
export function clean(t) {
  if (!t || typeof t !== 'object' || !Array.isArray(t.p) || !GROUNDS[t.place]) return null; const p = t.p.slice(0, 90).filter((q) => Array.isArray(q) && Object.hasOwn(PIECES, q[0])).map((q) => [q[0], ...PIECES[q[0]][2].map((s, i) => Number(num(q[i + 1], s).toFixed(2)))]);
  return { id: /^[a-z0-9]{1,16}$/.test(t.id) ? t.id : Date.now().toString(36), name: String(t.name || 'Track').slice(0, 32), place: t.place, time: hoursOf(t.place).includes(t.time) ? t.time : hoursOf(t.place)[0], p };
}
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), unb = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
export const toCode = (t) => 'DT1-' + b64(JSON.stringify([t.name, t.place, t.time, t.p]));
export function fromCode(s) { try { const m = String(s).trim().match(/DT1-([\w-]{4,20000})/); if (!m) return null; const [name, place, time, p] = JSON.parse(unb(m[1])); return clean({ name, place, time, p, id: Date.now().toString(36) }); } catch { return null; } }

/** Builds the course of a track. Its spans say which metres belong to which piece; pieces past the end of the ground are left out. */
export function build(t) {
  const G = GROUNDS[t.place], spans = []; let cut = -1; let h = 0; for (const ch of JSON.stringify([t.p, t.place])) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const c = new Course({ id: `my-${t.id}-${(h >>> 0).toString(36)}`, name: t.name, place: t.place, time: t.time, at: G.at, slope: G.slope, level: 2, need: 0, tip: '', custom: t.id, make: null }, (q) => {
    t.p.forEach((p, i) => { const D = PIECES[p[0]]; if (cut >= 0) return; const x = q.x, save = [q.x, q.h, q.p.length, q.pieces.length, q.cps.length, q.kill.length, q.deco.length]; D[3](q, ...p.slice(1)); if (q.x > G.max - 8) { cut = i;[q.x, q.h] = save; q.p.length = save[2]; q.pieces.length = save[3]; q.cps.length = save[4]; q.kill.length = save[5]; q.deco.length = save[6]; return; } spans.push([x, q.x]); }); if (q.x < 12) q.flat(12 - q.x); q.flat(4).finish();
  }); c.spans = spans; c.cut = cut; return c;
}

/** Side view of a course on a canvas. v: { x: metre at the left edge, k: pixels per metre }. */
export function side(cv, c, v, sel = -1, hover = -1) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; } const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H); const k = v.k, base = H * 0.66, X = (s) => (s - v.x) * k, Y = (y, s) => base - (y - c.slope * s) * k, x0 = v.x, x1 = v.x + W / k;
  x.font = '600 12px Bahnschrift, "Roboto Condensed", Arial, sans-serif'; x.textAlign = 'center'; const step = k > 14 ? 5 : k > 6 ? 10 : 25; x.fillStyle = 'rgba(243,240,232,.5)'; x.strokeStyle = 'rgba(243,240,232,.10)'; x.lineWidth = 1; for (let s = Math.ceil(x0 / step) * step; s < x1; s += step) { x.beginPath(); x.moveTo(X(s), 0); x.lineTo(X(s), H - 16); x.stroke(); if (s >= 0) x.fillText(s + ' m', X(s), H - 4); }
  const band = (i, col) => { const q = c.spans[i]; if (!q) return; x.fillStyle = col; x.fillRect(X(q[0]), 0, Math.max(3, (q[1] - q[0]) * k), H - 16); }; if (hover >= 0 && hover !== sel) band(hover, 'rgba(243,240,232,.07)'); if (sel >= 0) band(sel, 'rgba(212,255,18,.16)');
  x.beginPath(); x.moveTo(-9, H - 16); for (let s = x0 - 1; s <= x1 + 1; s += Math.max(0.25, 1.5 / k)) x.lineTo(X(s), Y(c.profile(s), s)); x.lineTo(W + 9, H - 16); x.closePath(); x.fillStyle = '#5a3420'; x.fill(); x.strokeStyle = '#e8b182'; x.lineWidth = 2; x.stroke();
  const poly = (P, f, st) => { x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(X(a), Y(b, a)) : x.moveTo(X(a), Y(b, a)))); x.closePath(); if (f) { x.fillStyle = f; x.fill(); } if (st) { x.strokeStyle = st; x.lineWidth = 1.5; x.stroke(); } }, disc = (a, b, r, f, st, w = 2) => { x.beginPath(); x.arc(X(a), Y(b, a), Math.max(1.5, r * k), 0, 7); if (f) { x.fillStyle = f; x.fill(); } if (st) { x.strokeStyle = st; x.lineWidth = w; x.stroke(); } }, bar = (a, b, a1, b1, col, w = 4) => { x.beginPath(); x.moveTo(X(a), Y(b, a)); x.lineTo(X(a1), Y(b1, a1)); x.strokeStyle = col; x.lineWidth = w; x.stroke(); };
  for (const q of c.pieces) {
    if (q.t === 'deck') { for (let i = 1; i < q.pts.length; i++) bar(...q.pts[i - 1], ...q.pts[i], '#d6b98c', 4); for (const [a, b] of q.pts) if (b - c.ground(a) > 0.3) bar(a, b, a, c.ground(a), '#3f6dff', 2); } else if (q.t === 'poly') poly(q.pts, q.look === 'container' ? '#a8442c' : q.look ? '#b89a6a' : '#8d8176', '#1a120c'); else if (q.t === 'circ') disc(q.x, q.y, q.r, { log: '#8a5b35', tyre: '#26262b', pipe: '#9aa0a8' }[q.look] || '#888', '#f3f0e8', 1);
    else if (q.t === 'crate') poly([[q.x - q.w / 2, q.y - q.h / 2], [q.x + q.w / 2, q.y - q.h / 2], [q.x + q.w / 2, q.y + q.h / 2], [q.x - q.w / 2, q.y + q.h / 2]], '#c79a5b', '#1a120c'); else if (q.t === 'loop') disc(q.x, q.y + q.R, q.R, null, '#3f6dff', 4); else if (q.t === 'seesaw') bar(q.x - q.len / 2, q.y - Math.sin(q.a0) * q.len / 2, q.x + q.len / 2, q.y + Math.sin(q.a0) * q.len / 2, '#d4ff12'); else if (q.t === 'bridge') { x.beginPath(); for (let i = 0; i <= 12; i++) { const u = i / 12, a = q.x0 + (q.x1 - q.x0) * u; x[i ? 'lineTo' : 'moveTo'](X(a), Y(q.y0 + (q.y1 - q.y0) * u - q.sag * 4 * u * (1 - u), a)); } x.strokeStyle = '#d6b98c'; x.lineWidth = 4; x.stroke(); }
    else if (q.t === 'lift') { x.setLineDash([4, 4]); bar(q.x, q.y0, q.x, q.y1, 'rgba(212,255,18,.6)', 1.5); x.setLineDash([]); bar(q.x - q.w / 2, q.y0, q.x + q.w / 2, q.y0, '#d4ff12'); bar(q.x - q.w / 2, q.y1, q.x + q.w / 2, q.y1, 'rgba(212,255,18,.4)'); } else if (q.t === 'fall') bar(q.x - q.w / 2, q.y, q.x + q.w / 2, q.y, '#ff4a26'); else if (q.t === 'drum') disc(q.x, q.y, q.r, '#6d7178', '#d4ff12'); else if (q.t === 'swing') { bar(q.x, q.y, q.x + Math.sin(q.amp) * q.len, q.y - Math.cos(q.amp) * q.len, 'rgba(243,240,232,.6)', 1.5); disc(q.x + Math.sin(q.amp) * q.len, q.y - Math.cos(q.amp) * q.len, q.r, '#8a5b35', '#ff4a26'); bar(q.x - 1, q.y, q.x + 1, q.y, '#3f6dff'); } else if (q.t === 'draw') bar(q.x, q.y, q.x + Math.cos(q.a1) * q.len, q.y + Math.sin(q.a1) * q.len, '#ff4a26');
  }
  for (const s of c.cps.slice(1)) { const y = c.top(s); bar(s, y, s, y + 34 / k, '#ff7a2e', 2); x.fillStyle = '#ff7a2e'; x.fillRect(X(s), Y(y + 34 / k, s), 13, 9); } for (const d of c.deco) if (d.t === 'boom') { x.fillStyle = '#ffb02e'; x.beginPath(); x.arc(X(d.x), Y(c.ground(d.x), d.x) - 10, 5, 0, 7); x.fill(); }
  for (const [s, n, col] of [[0, 'Start', '#3f6dff'], [c.end, 'Finish', '#d4ff12']]) { const y = c.top(s); bar(s, y, s, y + 46 / k, col, 3); x.fillStyle = col; x.textAlign = 'left'; x.fillText(n, X(s) + 6, Y(y + 46 / k, s) + 9); }
}

/** The editor's screen. h: { store, show(course), ride(track, course), look(metre), leave(), tick() } */
export class Editor {
  constructor(root, h) {
    this.h = h; this.root = root; const $ = (s) => root.querySelector(s); this.$ = $; this.list = (h.store.get('tracks', []) || []).map(clean).filter(Boolean); this.v = { x: -4, k: 9 }; this.sel = 0; this.undo = []; const cv = this.cv = $('#ecv');
    const pal = $('#epal'); let last = ''; for (const [k, [n, g]] of Object.entries(PIECES)) { if (g !== last) { const s = document.createElement('span'); s.textContent = g; pal.append(s); last = g; } const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.addEventListener('click', () => this.add(k)); pal.append(b); }
    $('#ename').addEventListener('input', (e) => { this.t.name = e.target.value.slice(0, 32); this.save(); }); $('#eplace').addEventListener('change', (e) => { this.t.place = e.target.value; this.t.time = hoursOf(this.t.place)[0]; this.change(); }); $('#etime').addEventListener('change', (e) => { this.t.time = e.target.value; this.change(); }); $('#epick').addEventListener('change', (e) => this.open(this.list.find((t) => t.id === e.target.value)));
    const act = { ride: () => h.ride(this.t, this.c), left: () => this.move(-1), right: () => this.move(1), copy: () => { this.mark(); this.t.p.splice(this.sel + 1, 0, [...this.t.p[this.sel]]); this.sel++; this.change(); }, del: () => this.del(), undo: () => { const p = this.undo.pop(); if (!p) return; this.t.p = JSON.parse(p); this.sel = Math.min(this.sel, this.t.p.length - 1); this.change(); }, fresh: () => { const t = blank(this.t.place); t.name = `My track ${this.list.length + 1}`; this.list.push(t); this.open(t); }, share: () => this.share(), load: () => this.load(), drop: () => { if (!this.sure) { this.sure = true; $('[data-e=drop]').textContent = 'Really delete?'; setTimeout(() => { this.sure = false; $('[data-e=drop]').textContent = 'Delete track'; }, 2500); return; } this.sure = false; this.list = this.list.filter((q) => q !== this.t); if (!this.list.length) this.list.push(blank()); this.open(this.list[0]); }, back: () => h.leave() };
    root.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => act[b.dataset.e]()));
    let drag = null; const at = (e) => { const r = cv.getBoundingClientRect(); return this.v.x + (e.clientX - r.left) / this.v.k; }, hit = (x) => this.c.spans.findIndex(([a, b], i) => x >= a && (x < b || (a === b && x < a + 1.2 && i >= 0)));
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, v: this.v.x, far: false }; cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointermove', (e) => { if (drag) { if (Math.abs(e.clientX - drag.x) > 4) drag.far = true; if (drag.far) { this.v.x = drag.v - (e.clientX - drag.x) / this.v.k; this.limit(); this.h.look(this.v.x + cv.clientWidth / this.v.k / 2); } } else this.hover = hit(at(e)); this.draw(); }); cv.addEventListener('pointerup', (e) => { if (drag && !drag.far) { const i = hit(at(e)); if (i >= 0) this.pick(i); } drag = null; }); cv.addEventListener('pointerleave', () => { this.hover = -1; this.draw(); });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const a = at(e), k = Math.min(40, Math.max(3, this.v.k * Math.exp(-e.deltaY * 0.0012))); this.v.x = a - (a - this.v.x) * this.v.k / k; this.v.k = k; this.limit(); this.draw(); }, { passive: false }); addEventListener('resize', () => { if (this.on) this.draw(); });
    cv.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') this.pick(Math.max(0, this.sel - 1)); else if (e.key === 'ArrowRight') this.pick(Math.min(this.t.p.length - 1, this.sel + 1)); else if (e.key === 'Delete' || e.key === 'Backspace') this.del(); else return; e.preventDefault(); e.stopPropagation(); });
  }
  enter() { this.on = true; if (!this.list.length) this.list.push(blank()); this.open(this.t && this.list.includes(this.t) ? this.t : this.list[0]); }
  leave() { this.on = false; clearTimeout(this.w); }
  open(t) { if (!t) return; this.t = t; this.sel = 0; this.undo = []; this.v.x = -4; this.change(true); }
  save() { this.h.store.set('tracks', this.list); }
  mark() { this.undo.push(JSON.stringify(this.t.p)); if (this.undo.length > 60) this.undo.shift(); }
  add(k) { this.mark(); this.t.p.splice(this.sel + 1, 0, usual(k)); this.sel = Math.min(this.sel + 1, this.t.p.length - 1); this.change(); if (this.c.cut >= 0) { this.t.p = JSON.parse(this.undo.pop()); this.sel = Math.min(this.sel, this.t.p.length - 1); this.change(); this.say('No room left on this ground. Remove or shorten something first.'); } }
  del() { if (this.t.p.length < 2) return; this.mark(); this.t.p.splice(this.sel, 1); this.sel = Math.max(0, Math.min(this.sel, this.t.p.length - 1)); this.change(); }
  move(d) { const j = this.sel + d; if (j < 0 || j >= this.t.p.length) return; this.mark(); const [p] = this.t.p.splice(this.sel, 1); this.t.p.splice(j, 0, p); this.sel = j; this.change(); }
  pick(i) { this.sel = i; this.props(); this.follow(); this.draw(); }
  say(s) { const m = this.$('#emsg'); m.textContent = s; clearTimeout(this.m); this.m = setTimeout(() => { m.textContent = ''; }, 6000); }
  async share() { const c = toCode(this.t), i = this.$('#ecode'); i.value = c; try { await navigator.clipboard.writeText(c); this.say('Code copied. Anyone can paste it into their own editor.'); } catch { i.focus(); i.select(); this.say('Copy the code from the box.'); } }
  load() { const t = fromCode(this.$('#ecode').value); if (!t) { this.say('That is not a track code. Paste one that starts with DT1.'); return; } this.list.push(t); this.$('#ecode').value = ''; this.open(t); this.say(`${t.name} added to your tracks.`); }
  limit() { const w = this.cv.clientWidth / this.v.k; this.v.x = Math.max(-10, Math.min(this.v.x, Math.max(-10, this.c.end + 14 - w))); }
  follow() { const q = this.c.spans[this.sel]; if (!q) return; const w = this.cv.clientWidth / this.v.k; if (q[0] < this.v.x + 2) this.v.x = q[0] - w * 0.25; else if (q[1] > this.v.x + w - 2) this.v.x = q[1] - w * 0.7; this.limit(); this.h.look((q[0] + q[1]) / 2); }
  /** Rebuilds after an edit: the drawing at once, the ground in the game a moment later. */
  change(now) {
    this.c = build(this.t); const $ = this.$, sel = (e, L, v) => { e.innerHTML = ''; for (const [a, b] of L) { const o = document.createElement('option'); o.value = a; o.textContent = b; e.append(o); } e.value = v; }; if ($('#ename').value !== this.t.name) $('#ename').value = this.t.name; $('#eplace').value = this.t.place; sel($('#etime'), hoursOf(this.t.place).map((k) => [k, HOURS[k] || k]), this.t.time); sel($('#epick'), this.list.map((t) => [t.id, t.name]), this.t.id);
    $('#elen').textContent = `${this.c.end.toFixed(0)} of ${GROUNDS[this.t.place].max} m`; this.props(); this.follow(); this.draw(); this.save(); clearTimeout(this.w); this.w = setTimeout(() => this.h.show(this.c), now ? 0 : 420);
  }
  props() {
    const p = this.t.p[this.sel], box = this.$('#eprop'); box.innerHTML = ''; if (!p) return; const D = PIECES[p[0]], h = document.createElement('strong'); h.textContent = D[0]; box.append(h);
    D[2].forEach((s, i) => { const l = document.createElement('label'), n = document.createElement('span'), r = document.createElement('input'), v = document.createElement('b'); r.type = 'range';[r.min, r.max, r.step] = [s[1], s[2], s[3]]; r.value = p[i + 1]; const show = () => { v.textContent = `${Number(r.value).toFixed(s[3] < 0.1 ? 2 : s[3] < 1 ? 1 : 0)} ${s[5]}`.trim(); }; n.textContent = s[0]; show(); r.addEventListener('pointerdown', () => this.mark()); r.addEventListener('input', () => { p[i + 1] = Number(r.value); show(); this.soon(); }); r.addEventListener('change', () => { p[i + 1] = Number(r.value); show(); this.soon(); }); l.append(n, r, v); box.append(l); });
    if (!D[2].length) { const s = document.createElement('p'); s.textContent = 'Nothing to set. Riders come back here after a fall.'; box.append(s); }
  }
  soon() { this.c = build(this.t); this.$('#elen').textContent = `${this.c.end.toFixed(0)} of ${GROUNDS[this.t.place].max} m`; this.draw(); this.save(); clearTimeout(this.w); this.w = setTimeout(() => this.h.show(this.c), 420); if (this.c.cut >= 0) this.say('The last pieces no longer fit on this ground and are left out.'); }
  draw() { if (this.on) side(this.cv, this.c, this.v, this.sel, this.hover ?? -1); }
}
