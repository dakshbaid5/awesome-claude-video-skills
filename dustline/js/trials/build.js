// Course builder: a small language for laying dirt and obstacles from left to right, compiled into one profile plus a list of pieces.
const lerp = (a, b, t) => a + (b - a) * t;
export class Course {
  constructor(meta, make) { Object.assign(this, meta); this.p = [[-40, 0]]; this.x = 0; this.h = 0; this.pieces = []; this.cps = [0]; this.kill = []; this.loops = []; this.deco = []; this.slope = meta.slope || 0; make(this); this.compile(); }
  // ---- dirt
  to(dx, h = this.h) { if (this.p.at(-1)[0] < this.x - 1e-6) this.p.push([this.x, this.h]); this.x += dx; this.h = h; this.p.push([this.x, h]); return this; }
  flat(n) { return this.to(n); }
  curve(L, h, f, n = Math.max(6, Math.ceil(L / 0.5))) { const h0 = this.h, x0 = this.x; if (this.p.at(-1)[0] < x0 - 1e-6) this.p.push([x0, h0]); for (let i = 1; i <= n; i++) this.p.push([x0 + L * i / n, lerp(h0, h, f(i / n))]); this.x = x0 + L; this.h = h; return this; }
  /** Kicker: gets steeper towards the lip. */ kick(L, H) { return this.curve(L, this.h + H, (t) => t ** 1.9); }
  hill(L, H) { return this.curve(L, this.h + H, (t) => t * t * (3 - 2 * t)); }
  drop(H, L = 0.35) { return this.to(L, this.h - H); }
  /** Landing: steep at the top, easing out flat. */ land(L, H) { return this.curve(L, this.h - H, (t) => 1 - (1 - t) ** 1.9); }
  whoops(n, L, H) { for (let i = 0; i < n; i++) this.curve(L, this.h, () => 0, 1), this.p.pop(), this.x -= L, this.bump(L, H); return this; }
  bump(L, H) { const h0 = this.h, x0 = this.x; if (this.p.at(-1)[0] < x0 - 1e-6) this.p.push([x0, h0]); for (let i = 1; i <= 10; i++) this.p.push([x0 + L * i / 10, h0 + H * Math.sin(Math.PI * i / 10) ** 2]); this.x = x0 + L; return this; }
  /** A hole to clear. Falling in costs a fault. */ gap(L, D = 5) { const h = this.h; const q0 = this.pieces.at(-1); if (!(q0 && q0.t === 'bridge' && Math.abs((q0.x0 ?? 0) - this.x) < 1)) this.gapMax = Math.max(this.gapMax || 0, L); this.to(0.3, h - D); this.to(L - 0.6, h - D); this.to(0.3, h); this.kill.push([this.x - L, this.x, h - Math.min(D * 0.55, 2.2), h]); return this; }
  // ---- obstacles: at() places relative to the cursor, y is height above the dirt there
  put(q, dx = 0) { q.x0rel = this.x + dx; q.hb = q.hb ?? this.h; this.pieces.push(q); return this; }
  deck(pts, o = {}) { return this.put({ t: 'deck', pts: pts.map(([x, y]) => [this.x + x, y]), ...o, rel: true }); }
  /** A deck that sits on the course line and moves the cursor to its far end. */
  span(pts, o = {}) { this.deck(pts, o); const L = pts.at(-1)[0]; this.x += L; return this; }
  log(dx, r = 0.28, y = 0) { return this.put({ t: 'circ', x: this.x + dx, y: y + r * 0.72, r, look: 'log' }); }
  logs(dx, r = 0.26) { this.log(dx, r); this.log(dx + r * 1.9, r); return this.put({ t: 'circ', x: this.x + dx + r * 0.95, y: r * 0.72 + r * 1.65, r, look: 'log' }); }
  tyre(dx, r = 0.62) { return this.put({ t: 'circ', x: this.x + dx, y: r * 0.28, r, look: 'tyre', surf: 2, mu: 1.1 }); }
  pipe(dx, r = 0.7) { return this.put({ t: 'circ', x: this.x + dx, y: r * 0.72, r, look: 'pipe', mu: 0.8 }); }
  box(dx, w, h, o = {}) { const x = this.x + dx, y = o.y || 0; return this.put({ t: 'poly', pts: [[x, y - 0.3 * !o.y], [x + w, y - 0.3 * !o.y], [x + w, y + h], [x, y + h]], look: 'crate', w, h, bx: x + w / 2, by: y, ...o, rigid: true }); }
  container(dx, y = 0, o = {}) { return this.box(dx, 6.06, 2.59, { y, look: 'container', ...o }); }
  car(dx, look = 'pickup') { const x = this.x + dx, P = { pickup: [[0, 0.45], [0.05, 1.18], [1.45, 1.2], [1.62, 1.5], [1.9, 1.63], [3.35, 1.62], [3.95, 1.22], [5.05, 1.0], [5.2, 0.8], [5.2, 0.45]], van: [[0, 0.4], [0.02, 1.6], [0.22, 2.08], [0.5, 2.14], [4.15, 2.14], [4.4, 1.95], [4.85, 1.46], [5.2, 1.33], [5.29, 1.0], [5.29, 0.4]] }[look]; return this.put({ t: 'poly', pts: P.map(([a, b]) => [x + a, b]), look, bx: x + P.at(-1)[0] / 2, by: 0, rigid: true, mu: 0.85 }); }
  rock(dx, kind, s = 1, y = 0) { return this.put({ t: 'rock', x: this.x + dx, y, kind, s, rigid: true }); }
  loop(dx, R = 3.3) { return this.put({ t: 'loop', x: this.x + dx, y: 0, R }); }
  seesaw(dx, len, y, a0 = 0.3) { const lim = Math.min(0.42, Math.asin(Math.min(0.9, (y - 0.02) / (len / 2)))); return this.put({ t: 'seesaw', x: this.x + dx, y, len, lim, a0: Math.min(a0, lim) }); }
  bridge(L, sag = 0.5) { this.put({ t: 'bridge', x0: this.x, x1: this.x + L, y0: 0, y1: 0, n: Math.max(6, Math.round(L / 0.62)), sag }); return this; }
  lift(dx, w, y0, y1, per = 5, ph = 0) { return this.put({ t: 'lift', x: this.x + dx, w, y0, y1, per, ph }); }
  /** Planks that give way shortly after a wheel touches them, or at once when the bike passes `trig` (an explosive charge). */
  fall(dx, w, y, o = {}) { return this.put({ t: 'fall', x: this.x + dx, w, y, wait: 0.5, ...o, trig: o.trig === undefined ? undefined : this.x + o.trig }); }
  /** A log on cables, swinging along the course on the clock. y: height of the beam it hangs from. */
  swing(dx, y, len, r, per = 3.6, amp = 0.9, ph = 0) { return this.put({ t: 'swing', x: this.x + dx, y, len, r, per, amp, ph }); }
  /** A powered roller. spin: surface speed in m/s, positive carries the wheels forward. */
  drum(dx, r, y, spin = -2) { return this.put({ t: 'drum', x: this.x + dx, y, r, spin }); }
  /** A ramp hinged at its near end that drops from angle a0 to a1 once the bike passes trig. */
  draw(dx, len, y, a0, a1, trig = -10) { return this.put({ t: 'draw', x: this.x + dx, y, len, a0, a1, trig: this.x + dx + trig }); }
  /** Corrugated pipe to ride through. */
  tunnel(dx, len, r = 2.1) { return this.put({ t: 'tunnel', x: this.x + dx, y: 0, len, r }); }
  barrel(dx, y = 0.3, r = 0.3) { return this.put({ t: 'barrel', x: this.x + dx, y, r }); }
  crate(dx, y = 0.35, w = 0.7, h = 0.7) { return this.put({ t: 'crate', x: this.x + dx, y, w, h, d: 16 }); }
  /** Remembers a place on the course by name. */ mark(name, ...dx) { (this.marks ||= {})[name] = dx.length > 1 ? dx.map((d) => this.x + d) : this.x + (dx[0] || 0); return this; }
  boom(dx = 0, k = 1) { this.deco.push({ t: 'boom', x: this.x + dx, h: this.h, k }); return this; }
  show(t, dx = 0, o = {}) { this.deco.push({ t, x: this.x + dx, h: this.h, ...o }); return this; }
  /** Ground where a fall counts as a miss, for courses built above the dirt. */ kill1(a, b, y = 1.4) { this.kill.push([this.x + a, this.x + b, this.h + y, this.h]); return this; }
  cpAt(dx) { this.cps.push(this.x + dx); return this; }
  /** Checkpoint, with room to get going again. */
  cp() { this.cps.push(this.x); return this.flat(6); }
  finish(run = 26) { this.end = this.x + 4; this.flat(run); return this; }
  // ---- compile
  compile() {
    const P = this.p; P.push([this.x + 60, this.h]); this.s0 = -36; this.ds = 0.25; const n = Math.round((this.x + 40 - this.s0) / this.ds) + 1, raw = new Float64Array(n); let k = 0;
    for (let i = 0; i < n; i++) { const x = this.s0 + i * this.ds; while (k < P.length - 2 && P[k + 1][0] <= x) k++; const [a, ha] = P[k], [b, hb] = P[k + 1]; raw[i] = lerp(ha, hb, b > a ? (x - a) / (b - a) : 1); }
    const w = [0.06, 0.24, 0.4, 0.24, 0.06]; this.dirt = new Float64Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = -2; j <= 2; j++) s += w[j + 2] * raw[Math.min(n - 1, Math.max(0, i + j))]; this.dirt[i] = s; }
    this.prof = Float64Array.from(this.dirt, (h, i) => h + this.slope * (this.s0 + i * this.ds)); this.L = this.end;
    this.soft = this.prof; if (this.at) { const src = this.soft; this.prof = src.map((_, i) => this.mesh(this.s0 + i * this.ds)); }
    const b = (x) => this.slope * x, res = [];
    for (const q of this.pieces) {
      const hb = q.hb;
      if (q.t === 'deck') q.pts = q.pts.map(([x, y]) => [x, y + hb + b(x)]);
      else if (q.t === 'poly') { const o = hb + b(q.bx); q.pts = q.pts.map(([x, y]) => [x, y + o]); q.by += o; }
      else if (q.t === 'rock') { const o = hb + b(q.x), sl = (Course.rocks || {})[q.kind]; q.y += o; if (sl) res.push({ t: 'poly', surf: 2, mu: 1.05, look: null, pts: sl.map(([a, c]) => [q.x + a * q.s, q.y + c * q.s]) }); }
      else if (q.t === 'bridge') { q.y0 += hb + b(q.x0); q.y1 += hb + b(q.x1); }
      else if (q.t === 'lift') { const o = hb + b(q.x); q.y0 += o; q.y1 += o; }
      else { q.y += hb + b(q.x); if (q.t === 'loop') this.loops.push(q); }
    }
    this.pieces.push(...res); this.kill = this.kill.map(([x0, x1, y]) => [x0, x1, y + b((x0 + x1) / 2)]);
    this.tops = []; // every surface a crashed rider or a clod can land on: [x0, y0, x1, y1, half width]
    for (const q of this.pieces) { const L = q.t === 'deck' ? q.pts : q.t === 'poly' ? q.pts : null; if (!L) continue; const N = q.t === 'poly' ? L.length : L.length - 1, w2 = (q.wid || (q.look === 'container' ? 2.44 : 2.6)) / 2; for (let i = 0; i < N; i++) { let a = L[i], c = L[(i + 1) % L.length]; if (q.t === 'poly') { const cy = L.reduce((s, p) => s + p[1], 0) / L.length; if ((a[1] + c[1]) / 2 < cy) continue; } if (a[0] > c[0]) [a, c] = [c, a]; if (c[0] - a[0] > 0.03 && Math.abs(c[1] - a[1]) < 5 * (c[0] - a[0])) this.tops.push([a[0], a[1], c[0], c[1], w2]); } }
  }
  /** World position of a point s along, q to the left of and y above the course. */
  world(s, q = 0, y = 0) { const [x, z, h, y0] = this.at, a = Math.sin(h), b = Math.cos(h); return [x + a * s + b * q, y0 + y, z + b * s - a * q]; }
  local(x, z) { const a = Math.sin(this.at[2]), b = Math.cos(this.at[2]), dx = x - this.at[0], dz = z - this.at[1]; return [a * dx + b * dz, b * dx - a * dz]; }
  profile(s) { const u = (s - this.s0) / this.ds, i = Math.max(0, Math.min(this.soft.length - 2, Math.floor(u))); return lerp(this.soft[i], this.soft[i + 1], Math.max(0, Math.min(1, u - i))); }
  /** Height of the drawn terrain mesh on the riding line: half-metre squares, each split into the same two triangles the graphics card draws. */
  mesh(s) {
    const [X, , Z] = this.world(s), u = (X + 512) * 2 - 0.5, v = (Z + 512) * 2 - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, n = (a, b) => this.profile(this.local((a + 0.5) / 2 - 512, (b + 0.5) / 2 - 512)[0]);
    const A = n(i, j), B = n(i + 1, j), C = n(i, j + 1), D = n(i + 1, j + 1);
    if ((i + j) & 1) return f + g <= 1 ? A + (B - A) * f + (C - A) * g : D + (C - D) * (1 - f) + (B - D) * (1 - g);
    return f >= g ? A + (B - A) * f + (D - B) * g : A + (D - C) * f + (C - A) * g;
  }
  ground(x) { const u = (x - this.s0) / this.ds, i = Math.max(0, Math.min(this.prof.length - 2, Math.floor(u))); return lerp(this.prof[i], this.prof[i + 1], Math.max(0, Math.min(1, u - i))); }
  /** Highest thing to stand on under yRef. */
  top(x, yRef = 1e9) { let y = this.ground(x); for (const t of this.tops) if (x >= t[0] && x <= t[2]) { const h = lerp(t[1], t[3], (x - t[0]) / (t[2] - t[0])); if (h > y && h < yRef) y = h; } return y; }
  slopeAt(x) { return Math.atan2(this.top(x + 0.74) - this.top(x - 0.74), 1.48); }
}
