// Motocross bike dynamics. Pure JS, no rendering, fixed 240 Hz steps.
// Chassis state: centre of mass, velocity, heading h, pitch th (nose up +), roll ph (right +) and
// an in-air whip offset ps. Pitch is a real rotational degree of freedom driven by the suspension,
// drive and brake forces; roll and yaw are the rider balancing the bike.
export const G = 9.81;
const PI = Math.PI, TAU = PI * 2;
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
export const wrap = (a) => a - TAU * Math.round(a / TAU);

export const SPEC = {
  mass: 183, Ip: 44, com: [0, 0.80, -0.02], r: 0.335,
  front: { hub: [0, 0.339, 0.740], ax: [0, 0.861, -0.509], sag: 0.095, travel: 0.31, k: 7600, k3: 60000, dc: 1050, dr: 1550 },
  rear: { hub: [0, 0.330, -0.740], ax: [0, 1, 0], sag: 0.10, travel: 0.315, k: 7900, k3: 65000, dc: 1150, dr: 1700 },
  gears: [30, 23, 18.2, 15, 12.6], idle: 1800, redline: 11800,
};
// Torque curve of a race 250 four-stroke (rpm, Nm at the crank).
const TQ = [[0, 10], [2000, 14], [4000, 19], [6000, 23.5], [8000, 27], [9500, 27.5], [11000, 25.5], [11800, 23], [12400, 0]];
const torque = (rpm) => { for (let i = 1; i < TQ.length; i++) if (rpm < TQ[i][0]) { const a = TQ[i - 1], b = TQ[i]; return a[1] + (b[1] - a[1]) * (rpm - a[0]) / (b[0] - a[0]); } return 0; };

// Rotation matrix (column vectors X left, Y up, Z forward) from q = Ry(h) Rx(-th) Ry(ps) Rz(ph)
export function basis(h, th, ps, ph, out) {
  const ch = Math.cos(h), sh = Math.sin(h), ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ps), sp = Math.sin(ps), cr = Math.cos(ph), sr = Math.sin(ph);
  // A = Ry(h) * Rx(-th)
  const X0 = [ch, 0, -sh], Y0 = [-sh * st, ct, -ch * st], Z0 = [sh * ct, st, ch * ct];
  const X1 = [0, 0, 0], Z1 = [0, 0, 0];
  for (let i = 0; i < 3; i++) { X1[i] = X0[i] * cp - Z0[i] * sp; Z1[i] = X0[i] * sp + Z0[i] * cp; }
  for (let i = 0; i < 3; i++) { out.X[i] = X1[i] * cr + Y0[i] * sr; out.Y[i] = -X1[i] * sr + Y0[i] * cr; out.Z[i] = Z1[i]; }
  return out;
}
export const loc = (b, p) => [b.X[0] * p[0] + b.Y[0] * p[1] + b.Z[0] * p[2], b.X[1] * p[0] + b.Y[1] * p[1] + b.Z[1] * p[2], b.X[2] * p[0] + b.Y[2] * p[1] + b.Z[2] * p[2]];

const mkWheel = (s) => ({ s, c: s.sag, cd: 0, on: false, N: 0, w: 0, spin: 0, slip: 0, p: [0, 0, 0], n: [0, 1, 0], lastC: s.sag });

export class Bike {
  constructor(field) {
    this.f = field; this.b = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };
    this.F = mkWheel(SPEC.front); this.R = mkWheel(SPEC.rear);
    this.assist = 1; this.events = [];
    this.reset(0, 0, 0);
  }
  reset(x, z, h, v = 0) {
    this.pos = [x, this.f.height(x, z) + SPEC.com[1], z]; this.vel = [Math.sin(h) * v, 0, Math.cos(h) * v];
    this.h = h; const n = this.f.normal(x, z);
    this.th = Math.asin(cl(-(n[0] * Math.sin(h) + n[2] * Math.cos(h)), -1, 1)); this.ph = 0; this.ps = 0;
    this.dh = this.dth = this.dph = this.dps = 0;
    this.gear = 0; this.rpm = SPEC.idle; this.shift = 0; this.thr = 0; this.steerVis = 0; this.preload = 0; this.pop = 0;
    this.air = 0; this.airborne = false; this.airTime = 0; this.crashed = false; this.balance = 0; this.settle = 0; this.rel = 0; this.hold = false;
    this.R.w = this.F.w = v / SPEC.r; this.R.c = this.F.c = 0.1; this.R.spin = this.F.spin = 0;
    this.lat = 0; this.slipAng = 0; this.speed = Math.abs(v); this.fwd = v; this.surf = 0; this.gl = 0; this.landing = null; this.take = null; this.tick = 0; this.limiter = false;
    this.events.length = 0;
    basis(this.h, this.th, 0, 0, this.b);
  }
  emit(type, d) { this.events.push({ type, ...d }); }

  /** Where the bike will come down; used by the air assist, the camera and the crowd. */
  predict() {
    let [x, y, z] = this.pos; let [vx, vy, vz] = this.vel; const d = 0.05;
    y -= SPEC.com[1];
    for (let t = 0; t < 6; t += d) {
      x += vx * d; z += vz * d; vy -= G * d; y += vy * d;
      const gh = this.f.height(x, z, y + 0.4);
      if (y < gh) { const n = this.f.normal(x, z, y + 0.6); return { t: t + d, x, y: gh, z, n: [...n], v: [vx, vy, vz] }; }
    }
    return null;
  }

  wheel(w, dt, isF) {
    const s = w.s, b = this.b, f = this.f, r = SPEC.r, C = SPEC.com;
    const e = [s.hub[0] - s.ax[0] * s.sag - C[0], s.hub[1] - s.ax[1] * s.sag - C[1], s.hub[2] - s.ax[2] * s.sag - C[2]];
    const o = loc(b, e), hx = this.pos[0] + o[0], hy = this.pos[1] + o[1], hz = this.pos[2] + o[2], a = loc(b, s.ax);
    let best = -1e9, bp = null; const yRef = hy - r + s.travel;
    for (let k = -2; k <= 2; k++) {
      const an = k * 0.36, sn = Math.sin(an) * r, cs = -Math.cos(an) * r;
      const px = hx + b.Z[0] * sn + b.Y[0] * cs, py = hy + b.Z[1] * sn + b.Y[1] * cs, pz = hz + b.Z[2] * sn + b.Y[2] * cs;
      const pen = f.height(px, pz, yRef) - py;
      if (pen > best) { best = pen; bp = [px, py, pz]; }
    }
    if (best <= 0) { w.on = false; w.N = 0; const c0 = w.c; w.c = Math.max(0, w.c - dt * 2.6); w.cd = (w.c - c0) / dt; return; }
    const n = f.normal(bp[0], bp[2], yRef); w.n[0] = n[0]; w.n[1] = n[1]; w.n[2] = n[2];
    const an = Math.max(0.35, a[0] * n[0] + a[1] * n[1] + a[2] * n[2]);
    const pen = best * n[1]; let c = pen / an;
    const rx = bp[0] - this.pos[0], ry = bp[1] + best - this.pos[1], rz = bp[2] - this.pos[2];
    // velocity of the chassis at the contact point; pitch axis is heading-left
    const ax = Math.cos(this.h), az = -Math.sin(this.h), wx = -this.dth * ax, wz = -this.dth * az;
    const vx = this.vel[0] - wz * ry, vy = this.vel[1] + wz * rx - wx * rz, vz = this.vel[2] + wx * ry;
    const vn = vx * n[0] + vy * n[1] + vz * n[2], cd = -vn / an;
    const deep = Math.min(1, c / s.travel); // position-sensitive rebound: the deeper the stroke, the slower it comes back
    let F = s.k * c + s.k3 * c * c * c + (cd > 0 ? s.dc : s.dr * (1 + 1.6 * deep * deep)) * cd;
    if (c > s.travel) { const o2 = c - s.travel; F += (cd > 0 ? 95000 : 24000) * o2 + 3800 * Math.max(0, cd); if (!w.bott && cd > 2.2) { w.bott = true; this.emit('bottom', { v: cd, front: isF }); } }
    else if (c < s.travel * 0.7) w.bott = false;
    F = cl(F, 0, 21000);
    w.on = true; w.N = F; w.cd = cd; w.c = Math.min(c, s.travel);
    w.p[0] = bp[0]; w.p[1] = bp[1] + best; w.p[2] = bp[2]; w.rel = [rx, ry, rz]; w.v = [vx, vy, vz];
  }
  push(fx, fy, fz, r, dt, pitchOnly = 1) {
    const m = SPEC.mass; this.vel[0] += fx / m * dt; this.vel[1] += fy / m * dt; this.vel[2] += fz / m * dt;
    const tx = r[1] * fz - r[2] * fy, tz = r[0] * fy - r[1] * fx;
    this.dth -= (tx * Math.cos(this.h) - tz * Math.sin(this.h)) / SPEC.Ip * dt * pitchOnly;
  }

  /** in: throttle 0..1, brake 0..1, rear 0..1, steer -1..1 (right +), lean -1..1 (back +), spin -1..1, preload bool, trick 0..1 */
  step(dt, I) {
    // a flip still held at touchdown only becomes wheelie input once the rider lets go
    if (this.hold && this.settle <= 0 && Math.abs(I.lean) < 0.2) this.hold = false; const gLean = this.hold && this.assist ? 0 : I.lean;
    const S = SPEC, b = this.b, F = this.F, R = this.R, vel = this.vel;
    this.thr += (I.throttle - this.thr) * Math.min(1, dt * 14);
    const prevC = [b.Y[0] * S.com[1], b.Y[1] * S.com[1], b.Y[2] * S.com[1]];
    vel[1] -= G * dt;
    this.wheel(F, dt, true); this.wheel(R, dt, false);
    const nOn = (F.on ? 1 : 0) + (R.on ? 1 : 0);
    // ------------------------------------------------ normal forces
    if (F.on) this.push(F.n[0] * F.N, F.n[1] * F.N, F.n[2] * F.N, F.rel, dt);
    if (R.on) this.push(R.n[0] * R.N, R.n[1] * R.N, R.n[2] * R.N, R.rel, dt);
    const N = F.N + R.N;
    // ground frame
    let gn = [0, 1, 0];
    if (nOn) { gn = [0, 1, 2].map((i) => (F.on ? F.n[i] : 0) + (R.on ? R.n[i] : 0)); const l = Math.hypot(...gn); gn = gn.map((v) => v / l); }
    const hf = [Math.sin(this.h), 0, Math.cos(this.h)], d = hf[0] * gn[0] + hf[2] * gn[2];
    let gf = [hf[0] - gn[0] * d, -gn[1] * d, hf[2] - gn[2] * d]; let l = Math.hypot(...gf); gf = gf.map((v) => v / l);
    const gl = [gn[1] * gf[2] - gn[2] * gf[1], gn[2] * gf[0] - gn[0] * gf[2], gn[0] * gf[1] - gn[1] * gf[0]]; // left
    const vf = vel[0] * gf[0] + vel[1] * gf[1] + vel[2] * gf[2], vl = vel[0] * gl[0] + vel[1] * gl[1] + vel[2] * gl[2];
    this.fwd = vf; this.lat = vl; this.speed = Math.hypot(vel[0], vel[1], vel[2]);
    if ((this.tick++ & 7) === 0) this.surf = this.f.surface(this.pos[0], this.pos[2]);
    const mu = this.surf >= 2 ? 1.15 : 0.86 + 0.24 * this.surf;
    // ------------------------------------------------ engine and gearbox
    const ratio = S.gears[this.gear], wheelRpm = R.w * ratio * 60 / TAU;
    const slipClutch = cl(1 - wheelRpm / 3600, 0, 1);
    const freeRpm = S.idle + this.thr * 4600;
    let target = Math.max(wheelRpm, slipClutch > 0 ? freeRpm * slipClutch + wheelRpm * (1 - slipClutch) : 0, S.idle);
    this.rpm += (target - this.rpm) * Math.min(1, dt * 26); this.rpm = Math.min(this.rpm, 12100);
    this.limiter = this.rpm > S.redline;
    let Tw = 0;
    if (this.shift > 0) this.shift -= dt;
    else {
      Tw = this.limiter ? -3 * ratio : torque(this.rpm) * this.thr * ratio * 0.93;
      if (this.thr < 0.05 && R.w > 3) Tw = -3.4 * ratio * cl(wheelRpm / 6000, 0.1, 1);
      if (!this.airborne) {
        if (this.rpm > 11300 && this.gear < 4 && Math.abs(R.slip) < 6) { this.gear++; this.shift = 0.07; this.emit('shift', { up: 1 }); }
        else if (wheelRpm < 5600 && this.gear > 0 && R.w * S.gears[this.gear - 1] * 60 / TAU < 9400) { this.gear--; this.shift = 0.05; this.emit('shift', { up: 0 }); }
      }
    }
    // Traction / wheelie control in the rider's right wrist: rolls off as the bike nears its balance point.
    const slope = Math.asin(cl(-(gn[0] * hf[0] + gn[2] * hf[2]), -1, 1)), rel = wrap(this.th - slope);
    this.rel = rel;
    if (R.on && !F.on && this.assist) { const lim = gLean > 0.3 ? 0.72 : 0.42; Tw *= cl(1 - (rel - lim * 0.72) / (lim * 0.36) - Math.max(0, this.dth) * 0.22, 0, 1); }
    const Iw = 0.55 + 0.0042 * ratio * ratio;
    const rb = Math.max(I.rear, I.brake * 0.55), brakeT = rb * 620;
    // rear tyre
    let fx = 0, w0 = R.w;
    if (R.on) {
      const vr = vf; R.slip = R.w * S.r - vr;
      const lim = mu * R.N; fx = cl(R.slip * 1500, -lim, lim);
    } else R.slip = 0;
    R.w += (Tw - fx * S.r) / Iw * dt;
    const db = brakeT / Iw * dt; R.w = Math.abs(R.w) < db ? (R.on && Math.abs(vf) > 0.4 ? R.w * 0.2 : 0) : R.w - Math.sign(R.w) * db;
    if (!R.on) R.w = cl(R.w - R.w * 0.12 * dt, 0, 125);
    if (R.on) this.push(gf[0] * fx, gf[1] * fx, gf[2] * fx, R.rel, dt);
    // front tyre
    if (F.on) {
      const want = I.brake * 1450, fb = Math.min(want, mu * 0.92 * F.N) * cl(vf * 1.5, -1, 1);
      this.push(-gf[0] * fb, -gf[1] * fb, -gf[2] * fb, F.rel, dt, I.brake > 0.1 && this.assist ? 0.72 : 1);
      F.w += (vf / S.r - F.w) * Math.min(1, dt * 40);
    } else F.w *= 1 - 0.15 * dt - I.brake * 6 * dt;
    // drag and rolling resistance
    const roll = nOn ? (0.018 + (1 - Math.min(1, this.surf)) * 0.035) * N : 0, drag = 0.40 * this.speed;
    for (let i = 0; i < 3; i++) vel[i] -= (vel[i] * drag / S.mass + (nOn ? gf[i] * Math.sign(vf) * Math.min(roll / S.mass, Math.abs(vf) / dt * 0.5) : 0)) * dt;
    // ------------------------------------------------ steering, balance and side grip
    if (nOn && !this.airborne) {
      const sp = Math.abs(vf), two = nOn === 2 ? 1 : 0.45;
      const sliding = cl((Math.abs(R.slip) - 1.5) / 6, 0, 1), lock = I.rear > 0.3 && sp > 4 ? 1 : 0;
      const maxYaw = Math.min(sp / 2.3, mu * G * 1.02 / Math.max(sp, 3)) * (1 + 0.75 * lock + 0.45 * sliding);
      const yr = -I.steer * maxYaw * two;
      this.dh += (yr - this.dh) * Math.min(1, dt * 7.5);
      // tyres pull the velocity towards the heading, limited by friction left after drive/brake
      const used = cl(Math.abs(fx) / (mu * Math.max(R.N, 1)), 0, 1), latMu = mu * (0.55 + 0.45 * Math.sqrt(1 - used * used * 0.94)) * (lock ? 0.62 : 1);
      const fl = cl(-vl * S.mass * 9, -latMu * N, latMu * N);
      for (let i = 0; i < 3; i++) vel[i] += gl[i] * fl / S.mass * dt;
      this.slipAng = sp > 2 ? Math.atan2(vl, sp) : 0;
      const latAcc = -this.dh * sp, bank = Math.asin(cl(gn[0] * Math.cos(this.h) - gn[2] * Math.sin(this.h), -1, 1));
      const lean = cl(Math.atan2(latAcc, G) * 1.02, -0.98, 0.98) - bank * 0.72;
      this.dph += ((lean - this.ph) * 85 - this.dph * 15.5) * dt;
      // a landed whip straightens out as the tyres hook up
      if (this.ps) { const m = this.ps * Math.min(1, dt * 9); this.ps -= m; this.h += m * 0.25; if (Math.abs(this.ps) < 0.002) this.ps = 0; }
      this.dps = 0;
      // rider weight; arms and legs soak up the first moments after a landing
      if (this.settle > 0) { this.settle -= dt; if (this.assist) this.dth -= (this.dth * 9 + rel * 22) * dt; }
      else this.dth += gLean * 285 / S.Ip * dt * (nOn === 2 ? 1 : 0.8);
      this.dth -= this.dth * (nOn === 2 ? 1.1 : 1.6) * dt;
      if (R.on && !F.on && this.assist) { const bal = gLean > 0.3 ? 0.60 : 0.30; if (rel > bal - 0.25) this.dth += cl((bal - rel) * 26 - this.dth * 7.5, -30, gLean > 0.3 && sp > 2.5 ? 5 : 0) * dt; }
      if (F.on && !R.on && this.assist) this.dth += Math.max(0, -rel - 0.12) * 60 * dt;
      // preload: squat into the suspension and release for extra height
      if (I.preload) { this.preload = Math.min(1, this.preload + dt * 3.2); const p = this.preload * 900; this.vel[1] -= p / S.mass * dt; }
      else if (this.preload > 0.15) { this.pop = this.preload; this.preload = 0; this.emit('pop', { v: this.pop }); } else this.preload = 0;
      if (this.pop > 0) { const a = Math.min(this.pop, dt * 7); this.pop -= a; for (let i = 0; i < 3; i++) this.vel[i] += gn[i] * a * 1.75; }
    }
    // ------------------------------------------------ air
    if (nOn === 0) this.air += dt; else this.air = 0;
    if (!this.airborne && this.air > 0.06) {
      this.airborne = true; this.airTime = this.air; this.th0 = this.th; this.h0 = this.h; this.landing = this.predict();
      this.take = { p: [...this.pos], v: [...vel], sp: this.speed }; this.emit('takeoff', { v: this.speed });
    }
    if (this.airborne) {
      this.airTime += dt; if ((this.tick % 24) === 0) this.landing = this.predict();
      const lt = this.landing ? this.landing.t : 9;
      if (nOn === 0) {
        // pitch: rider torque on the bars and pegs, plus the gyroscopic kick of gas and rear brake
        this.dth += (R.w - w0) * 0.62 * 0.35 / S.Ip * 6;
        if (Math.abs(gLean) > 0.12) {
          let t = I.lean * 5.5, k = 3.1;
          if (this.assist && Math.abs(I.lean) > 0.6 && this.landing && lt < 1.7) { // spot the landing: pace the rotation so it comes round on touchdown
            const n = this.landing.n, sl = Math.asin(cl(-(n[0] * hf[0] + n[2] * hf[2]), -1, 1)), s = Math.sign(I.lean); const rem = (((sl + 0.04 - this.th) * s) % TAU + TAU) % TAU, T = Math.max(lt - 0.05, 0.05);
            if (lt < 0.6 && rem > TAU - 0.9) t = s * (rem - TAU) * 3; else { let w = rem / T; const w2 = (rem + TAU) / T; if (w2 < 7.2) w = w2; if (w > 2.2 && w < 8.5) { t = s * w; k = 6; } else if (w <= 2.2 && lt < 0.6) { t = s * w; k = 6; } } }
          this.dth += (t - this.dth) * Math.min(1, dt * k); }
        else if (this.assist) {
          const hv = Math.hypot(vel[0], vel[2]); let want = Math.atan2(vel[1], Math.max(hv, 4)) * 0.62;
          if (this.landing && lt < 1.1) { const n = this.landing.n, sl = Math.asin(cl(-(n[0] * hf[0] + n[2] * hf[2]), -1, 1)); want += (sl + 0.05 - want) * cl((1.1 - lt) / 0.7, 0, 1); }
          let err = wrap(want - this.th); if (Math.abs(err) > 1.45 && Math.abs(this.dth) > 0.8 && err * this.dth < 0) err += Math.sign(this.dth) * TAU;
          const t = cl(err * 3.4, -4.6, 4.6); this.dth += (t - this.dth) * Math.min(1, dt * 4.2);
        } else this.dth -= this.dth * 0.35 * dt;
        // spin: carve the whole trajectory frame around
        const ds = -I.spin * 4.1; this.dh += (ds - this.dh) * Math.min(1, dt * (Math.abs(I.spin) > 0.1 ? 3.0 : 4.5));
        if (Math.abs(I.spin) <= 0.1 && this.assist) { const e = wrap(Math.atan2(vel[0], vel[2]) - this.h); if (Math.hypot(vel[0], vel[2]) > 4) this.h += cl(e * 2.6, -3.6, 3.6) * dt; }
        // whip: bike lies over and swings out, comes back when released or when the ground is near
        const wt = I.steer * (lt < 0.32 ? 0.25 : 1);
        this.dps += ((-wt * 1.28 - this.ps) * 26 - this.dps * 9.0) * dt; this.dph += ((wt * 1.12 - this.ph) * 26 - this.dph * 9.0) * dt;
      } else if (this.airTime > 0.10) this.touch(gn, nOn);
      else this.airborne = false;
    }
    // ------------------------------------------------ integrate
    this.th += this.dth * dt; this.h += this.dh * dt; this.ph += this.dph * dt; this.ps += this.dps * dt;
    basis(this.h, this.th, this.ps, this.ph, b);
    for (let i = 0; i < 3; i++) this.pos[i] += vel[i] * dt;
    if (nOn && !this.airborne) { this.pos[0] += b.Y[0] * S.com[1] - prevC[0]; this.pos[2] += b.Y[2] * S.com[1] - prevC[2]; }
    R.spin = (R.spin + R.w * dt) % (TAU * 1000); F.spin = (F.spin + F.w * dt) % (TAU * 1000);
    const sg = nOn ? cl(Math.atan2(1.48 * -this.dh, Math.max(Math.abs(vf), 1.6)) + this.slipAng * 0.85, -0.62, 0.62) : cl(-this.ps * 0.32 - I.steer * 0.1, -0.5, 0.5);
    this.steerVis += (sg - this.steerVis) * Math.min(1, dt * 14); // right +
    this.nOn = nOn; this.gn = gn; this.gfv = gf; this.glv = gl;
    // ------------------------------------------------ solid things and bodywork
    const lo = this.pos[1] - 0.55, hit = this.f.hit(this.pos[0] + b.Z[0] * 0.55, lo, this.pos[2] + b.Z[2] * 0.55, 0.32) || this.f.hit(this.pos[0], lo, this.pos[2], 0.32);
    if (hit) {
      const vn = vel[0] * hit.nx + vel[2] * hit.nz;
      this.pos[0] += hit.nx * hit.depth; this.pos[2] += hit.nz * hit.depth;
      if (vn < 0) { vel[0] -= hit.nx * vn * 1.2; vel[2] -= hit.nz * vn * 1.2; if (vn < -6.5) this.crash('Hit something solid', -vn); }
    }
    if ((this.tick & 3) === 0 && !(this.settle > 0 && Math.abs(wrap(this.th)) < 1.1 && Math.abs(this.ph) < 0.9)) for (const p of PTS) {
      const o = loc(b, [p[0], p[1] - S.com[1], p[2]]), y = this.pos[1] + o[1], g = this.f.height(this.pos[0] + o[0], this.pos[2] + o[2], y + 0.5);
      if (y < g - 0.03) { this.crash(p[3], 8); break; }
    }
    if (!(this.pos[1] > -500)) this.crash('Lost', 1);
  }
  touch(gn, nOn) {
    const R = this.R, F = this.F, hv = Math.hypot(this.vel[0], this.vel[2]);
    const slope = Math.asin(cl(-(gn[0] * Math.sin(this.h) + gn[2] * Math.cos(this.h)), -1, 1));
    const pe = wrap(this.th - slope), ye = hv > 3 ? wrap(this.h + this.ps - Math.atan2(this.vel[0], this.vel[2])) : 0;
    const vn = -(this.vel[0] * gn[0] + this.vel[1] * gn[1] + this.vel[2] * gn[2]);
    const flat = Math.abs(ye) > PI * 0.72 && hv < 6 ? 0 : Math.abs(ye);
    const q = cl(1 - Math.abs(pe) * 0.95 - Math.abs(this.ph) * 0.55 - flat * 0.6 - Math.max(0, vn - 5) * 0.06, 0, 1);
    this.airborne = false;
    this.emit('land', { q, vn, pe, ye, ph: this.ph, air: this.airTime, rot: this.th - this.th0, yaw: this.h - this.h0, front: F.on && !R.on, dist: this.take ? Math.hypot(this.pos[0] - this.take.p[0], this.pos[2] - this.take.p[2]) : 0 });
    if (pe > 1.12) return this.crash('Looped out', vn); if (pe < -0.98) return this.crash('Over the bars', vn);
    if (Math.abs(this.ph) > 1.0) return this.crash('Landed sideways', vn); if (flat > 0.98) return this.crash('Landed crossed up', vn);
    if (vn > 15.5) return this.crash('Cased it hard', vn);
    this.dth = this.assist ? cl(this.dth * 0.35, -0.9, 0.9) : cl(this.dth, -2.2, 2.2); this.dh *= 0.3; this.settle = 0.35; this.hold = true;
  }
  crash(why, v) { if (this.crashed) return; this.crashed = true; this.emit('crash', { why, v }); }
}
// Bodywork that must not touch the ground: [x, y, z, reason]
const PTS = [[0, 1.16, 0.26, 'Bars in the dirt'], [0, 1.02, -0.78, 'Looped out'], [0, 1.62, -0.05, 'Landed on your head'], [0.40, 1.12, 0.22, 'Low side'], [-0.40, 1.12, 0.22, 'Low side']];
