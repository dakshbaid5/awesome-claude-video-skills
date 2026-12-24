// Rival riders: a driver that reads the track ahead and works the same controls as the player.
import { wrap } from './physics.js';
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Speed the track allows at every point: corner grip, braking distance, and run-up for the jumps. */
export function speedPlan(T, jumps = [], grip = 8.2, top = 23) {
  const N = T.length, dir = T.map((a, i) => { const b = T[(i + 1) % N]; return Math.atan2(b[0] - a[0], b[1] - a[1]); });
  const step = T.map((a, i) => { const b = T[(i + 1) % N]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
  const v = T.map((_, i) => { let c = 0; for (let j = -2; j <= 2; j++) { const a = (i + j - 3 + N) % N, b = (i + j + 3 + N) % N; c = Math.max(c, Math.abs(wrap(dir[b] - dir[a])) / 12); } return Math.min(top, Math.sqrt(grip / Math.max(c, 0.004))); });
  for (const [i, lo, hi] of jumps) for (let j = -4; j <= 1; j++) { const k = (i + j + N) % N; v[k] = cl(v[k], lo, hi); }
  for (let n = 0; n < 2; n++) for (let i = N - 1; i >= 0; i--) { const j = (i + 1) % N; v[i] = Math.min(v[i], Math.sqrt(v[j] ** 2 + 2 * 5.2 * step[i])); }
  return { T, N, dir, step, v };
}

/** The same circuit ridden the other way, starting behind the same gate. */
export const reverseTrack = (T) => T.map((_, i) => T[(12 - i + T.length) % T.length]);
export function reversePlan(R) { const p = speedPlan(R, [[480, 0, 12], [510, 0, 14], [518, 0, 12], [526, 0, 12], [536, 0, 14]], 8.2, 19); return { ...p, gap: null }; }

export class Driver {
  constructor(plan, { skill = 1, lane = 0, seed = 1 } = {}) { this.P = plan; this.skill = skill; this.lane = lane; this.i = 0; this.lap = 0; this.t = 0; this.seed = seed; this.inp = { throttle: 0, brake: 0, rear: 0, steer: 0, lean: 0, spin: 0, preload: false }; this.whip = 0; this.off = lane; this.stuck = 0; }
  place(i) { this.i = i; this.off = this.lane; this.stuck = 0; }
  /** Total progress in track points; grows across laps. */
  get prog() { return this.lap * this.P.N + this.i; }
  think(b, dt, boost = 1) {
    const { T, N, dir, v } = this.P, I = this.inp; this.t += dt;
    let bd = 1e9, bi = this.i; for (let j = -2; j < 12; j++) { const k = (this.i + j + N) % N, d = (T[k][0] - b.pos[0]) ** 2 + (T[k][1] - b.pos[2]) ** 2; if (d < bd) { bd = d; bi = this.i + j; } }
    if (bi >= N) this.lap++; else if (bi < 0) this.lap--; this.i = (bi + N) % N; this.dev = Math.sqrt(bd);
    const G = this.P.gap === undefined ? [70, 96] : this.P.gap, gap = G && this.i > G[0] && this.i < G[1], vt = v[this.i] * (gap ? Math.max(this.skill * boost, 0.93) : this.skill * boost); // the gap at 180 m has to be cleared, whatever the rider's pace
    this.off += (this.lane + Math.sin(this.t * 0.31 + this.seed * 2.1) * 0.5 - this.off) * Math.min(1, dt * 0.8);
    const k = (this.i + 3 + Math.round(b.speed * 0.24)) % N, h = dir[k], ax = T[k][0] + Math.cos(h) * this.off, az = T[k][1] - Math.sin(h) * this.off;
    const e = wrap(Math.atan2(ax - b.pos[0], az - b.pos[2]) - b.h);
    I.throttle = b.airborne ? 0.15 : cl((vt - b.fwd) * 0.55, 0, 1); I.brake = b.airborne ? 0 : cl((b.fwd - vt - 0.8) * 0.35, 0, 1);
    if (b.airborne) { if (b.airTime < 0.1) this.whip = b.landing && b.landing.t > 0.75 ? (Math.sin(this.seed * 7.7 + this.i) > 0 ? 1 : -1) * (0.35 + 0.65 * Math.abs(Math.sin(this.seed + this.i * 1.3))) : 0; I.steer = b.landing && b.landing.t > 0.45 ? this.whip : 0; }
    else { I.steer = cl(-e * 2.4, -1, 1); this.whip = 0; }
    this.stuck = b.speed < 1.2 ? this.stuck + dt : 0; return I;
  }
}
