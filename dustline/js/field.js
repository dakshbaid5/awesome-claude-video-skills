// The ground as the physics sees it: a 0.5 m height field sampled with Catmull-Rom,
// a coarse far field, and exact circular-arc surfaces for the steel ramps.
export class Field {
  constructor(near, far, info) {
    this.near = near; this.far = far; this.info = info;
    this.N = 2048; this.C = 0.5; this.NF = 1024; this.CF = 8;
    this.ramps = info.ramps.map((r) => ({ ...r, c: Math.cos(r.yaw || 0), s: Math.sin(r.yaw || 0) }));
    this.track = null; // Uint8 mask, set by the loader
    this.n = [0, 1, 0]; this.onRamp = null;
    // Bucket the solid circles for cheap queries.
    this.cell = 16; this.buckets = new Map();
    for (const s of info.solid) {
      const k = this._key(s[0], s[1]); (this.buckets.get(k) || this.buckets.set(k, []).get(k)).push(s);
    }
  }
  _key(x, z) { return (Math.floor(x / this.cell) + 512) * 4096 + Math.floor(z / this.cell) + 512; }
  addSolid(x, z, r, top) { const k = this._key(x, z); (this.buckets.get(k) || this.buckets.set(k, []).get(k)).push([x, z, r, top]); }
  farH(x, z) {
    const N = this.NF, a = this.far;
    let u = x / this.CF + N / 2 - 0.5, v = z / this.CF + N / 2 - 0.5;
    u = u < 0 ? 0 : u > N - 1.001 ? N - 1.001 : u; v = v < 0 ? 0 : v > N - 1.001 ? N - 1.001 : v;
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * N + i;
    return (a[k] * (1 - fu) + a[k + 1] * fu) * (1 - fv) + (a[k + N] * (1 - fu) + a[k + N + 1] * fu) * fv;
  }
  /** Smooth terrain height without ramps. */
  terrain(x, z) {
    const N = this.N, u = x / this.C + N / 2 - 0.5, v = z / this.C + N / 2 - 0.5;
    if (u < 2 || v < 2 || u > N - 4 || v > N - 4) return this.farH(x, z);
    const i = Math.floor(u), j = Math.floor(v), t = u - i, s = v - j, a = this.near;
    const t2 = t * t, t3 = t2 * t, w0 = -0.5 * t + t2 - 0.5 * t3, w1 = 1 - 2.5 * t2 + 1.5 * t3, w2 = 0.5 * t + 2 * t2 - 1.5 * t3, w3 = -0.5 * t2 + 0.5 * t3;
    const s2 = s * s, s3 = s2 * s, y0 = -0.5 * s + s2 - 0.5 * s3, y1 = 1 - 2.5 * s2 + 1.5 * s3, y2 = 0.5 * s + 2 * s2 - 1.5 * s3, y3 = -0.5 * s2 + 0.5 * s3;
    let k = (j - 1) * N + i - 1;
    const r0 = a[k] * w0 + a[k + 1] * w1 + a[k + 2] * w2 + a[k + 3] * w3; k += N;
    const r1 = a[k] * w0 + a[k + 1] * w1 + a[k + 2] * w2 + a[k + 3] * w3; k += N;
    const r2 = a[k] * w0 + a[k + 1] * w1 + a[k + 2] * w2 + a[k + 3] * w3; k += N;
    const r3 = a[k] * w0 + a[k + 1] * w1 + a[k + 2] * w2 + a[k + 3] * w3;
    return r0 * y0 + r1 * y1 + r2 * y2 + r3 * y3;
  }
  /** Distance along a ramp (0 at the toe, len at the lip) or -1 when outside its deck. */
  rampT(r, x, z) {
    const dx = x - r.x, dz = z - r.z, l = dx * r.c - dz * r.s, q = dx * r.s + dz * r.c;
    if (l > 0 || l < -r.len || Math.abs(q) > r.w / 2) return -1;
    return l + r.len;
  }
  rampH(r, t) { return r.y + r.R - Math.sqrt(r.R * r.R - t * t); }
  /** Height the wheels can stand on. yRef stops a wheel from being lifted through a ramp's side or back. */
  height(x, z, yRef = 1e9) {
    let h = this.terrain(x, z); this.onRamp = null;
    for (const r of this.ramps) {
      const t = this.rampT(r, x, z);
      if (t >= 0) { const y = this.rampH(r, t); if (y > h - 0.02 && y < yRef + 0.55) { h = Math.max(h, y); this.onRamp = r; this.rt = t; } }
    }
    return h;
  }
  normal(x, z, yRef = 1e9) {
    const n = this.n; this.height(x, z, yRef);
    if (this.onRamp) {
      const r = this.onRamp, t = this.rt, sl = t / Math.sqrt(r.R * r.R - t * t), l = Math.hypot(1, sl);
      n[0] = -sl * r.c / l; n[1] = 1 / l; n[2] = sl * r.s / l; return n;
    }
    const e = 0.22, dx = (this.terrain(x + e, z) - this.terrain(x - e, z)) / (2 * e), dz = (this.terrain(x, z + e) - this.terrain(x, z - e)) / (2 * e);
    const l = Math.hypot(dx, 1, dz); n[0] = -dx / l; n[1] = 1 / l; n[2] = -dz / l; return n;
  }
  /** Solid thing (rock, tree, ramp body) overlapping a circle; returns {nx,nz,depth} or null. */
  hit(x, y, z, rad) {
    const c = this.cell, i = Math.floor(x / c), j = Math.floor(z / c);
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      const l = this.buckets.get((a + 512) * 4096 + b + 512); if (!l) continue;
      for (const s of l) {
        const dx = x - s[0], dz = z - s[1], d = Math.hypot(dx, dz), R = s[2] + rad;
        if (d < R && y < (s[3] ?? this.terrain(s[0], s[1]) + s[2] * 1.5 + 0.3)) return { nx: dx / (d || 1), nz: dz / (d || 1), depth: R - d };
      }
    }
    for (const r of this.ramps) {
      const dx = x - r.x, dz = z - r.z, l = dx * r.c - dz * r.s, q = dx * r.s + dz * r.c, m = r.w / 2 + rad;
      if (l < rad && l > -r.len && Math.abs(q) < m && y < this.rampH(r, Math.max(0, Math.min(r.len, l + r.len))) - 0.6) {
        const back = rad - l, side = m - Math.abs(q);
        if (back < side) return { nx: r.c, nz: -r.s, depth: back };
        const sg = q > 0 ? 1 : -1; return { nx: sg * r.s, nz: sg * r.c, depth: side };
      }
    }
    return null;
  }
  /** 0 = sand, 1 = packed track, 2 = ramp deck */
  surface(x, z) {
    this.height(x, z); if (this.onRamp) return 2;
    if (!this.track) return 0;
    const N = this.N, i = Math.round(x / this.C + N / 2 - 0.5), j = Math.round(z / this.C + N / 2 - 0.5);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.track[j * N + i] / 255;
  }
}
