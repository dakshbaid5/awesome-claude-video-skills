// Trials physics: a side-on 2D simulation (Planck, a Box2D port). x runs along the course, y is up. No graphics in here, so courses can be tested without a browser.
import { World, Vec2, Chain, Circle, Polygon, Box, Edge, WheelJoint, RevoluteJoint } from '../../vendor/planck.js';

export const H = 1 / 240, G = 11.2, R = 0.335;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), damp = (a, b, k, h) => a + (b - a) * (1 - Math.exp(-k * h));
const CAT = { solid: 1, up: 2, down: 4, bike: 8, dyn: 16 };
// Same suspension numbers as the drawn bike, so what you see is what is simulated. hub: [x, y] at rest, ax: travel direction.
const FRONT = { hub: [0.740, 0.339], ax: [-0.509, 0.861], sag: 0.095, travel: 0.30, k: 7600, k3: 60000, dc: 1000, dr: 1250 };
const REAR = { hub: [-0.740, 0.330], ax: [0, 1], sag: 0.10, travel: 0.305, k: 7900, k3: 65000, dc: 1050, dr: 1350 };
const RIDER_M = 64;
/** The garage. m: mass, I: how hard it is to turn, pull: newtons at the back wheel, top: m/s, lean: how much the rider can throw it, hop, grip, calm: how much it settles by itself. */
export const BIKES = [
  { id: 'k125', name: 'Kora 125', about: 'Light and forgiving. Mild engine, settles by itself in the air.', m: 98, I: 13, pull: 1330, top: 14.2, lean: 0.92, hop: 0.96, grip: 1.05, calm: 1.5, pitch: 1.12, need: 0 },
  { id: 'k250', name: 'Kora 250', about: 'The all-rounder every medal time is set on.', m: 108, I: 13, pull: 1600, top: 16.5, lean: 1, hop: 1, grip: 1, calm: 1, pitch: 1, need: 0 },
  { id: 'pico', name: 'Pico E', about: 'Electric. Very light, instant pull, hops highest, low top speed.', m: 82, I: 10, pull: 1560, top: 13.4, lean: 1.12, hop: 1.14, grip: 1.08, calm: 0.8, pitch: 1.0, electric: true, need: 5 },
  { id: 'v450', name: 'Vanta 450', about: 'Huge pull and speed. Lifts the front wheel at every excuse.', m: 121, I: 16, pull: 2150, top: 19.8, lean: 0.96, hop: 0.95, grip: 1, calm: 0.85, pitch: 0.84, need: 10 },
];

/** Where the rider is on the bike for a given weight shift (-1 back … 1 forward) and crouch (0 … 1, negative = legs stretched). */
export function stance(l, c) {
  const back = Math.max(0, -l), fwd = Math.max(0, l), low = Math.max(0, c), tall = Math.max(0, -c);
  return {
    hip: [-0.34 - back * 0.40 + fwd * 0.30, 1.16 - back * 0.13 + fwd * 0.07 - low * 0.13 + tall * 0.10],
    lean: 0.80 + back * 0.22 - fwd * 0.10 + low * 0.18 - tall * 0.35, curl: 0.42 - back * 0.10 + low * 0.12 + fwd * 0.05, knee: 0.45 + low * 0.35 + back * 0.15,
  };
}

/** Everything solid in a compiled course, plus its moving parts. */
export class Sim {
  constructor(course, bike = BIKES[1]) {
    this.k = bike; this.kin = []; this.c = course; const w = this.w = new World({ gravity: Vec2(0, -G), continuousPhysics: false }); this.t = 0; this.dyn = []; this.parts = []; this.lifts = []; this.booms = [];
    const st = this.st = w.createBody(), solid = { friction: 1, filterCategoryBits: CAT.solid };
    const fix = (sh, surf, mu = 1, cat = CAT.solid) => st.createFixture(sh, { ...solid, friction: mu, filterCategoryBits: cat, userData: { surf } });
    { const p = [], d = course.ds; for (let i = 0; i < course.prof.length; i++) p.push(Vec2(course.s0 + i * d, course.prof[i])); fix(new Chain(p, false), 1); }
    for (const q of course.pieces) {
      if (q.t === 'deck') { const a = q.pts.map(([x, y]) => Vec2(x, y)), th = q.th || 0.12, b = q.pts.map(([x, y]) => Vec2(x, y - th)).reverse(); fix(new Chain([...a, ...b], true), 2, q.mu || 0.95); }
      else if (q.t === 'poly') fix(new Chain(q.pts.map(([x, y]) => Vec2(x, y)), true), q.surf ?? 2, q.mu || 0.95);
      else if (q.t === 'circ') fix(new Circle(Vec2(q.x, q.y), q.r), q.surf ?? 2, q.mu || 0.9);
      else if (q.t === 'loop') {
        const arc = (a0, a1) => { const p = []; for (let i = 0; i <= 30; i++) { const a = a0 + (a1 - a0) * i / 30; p.push(Vec2(q.x + Math.cos(a) * q.R, q.y + q.R + Math.sin(a) * q.R)); } return p; };
        fix(new Chain(arc(-Math.PI / 2 + 0.02, Math.PI / 2 + 0.06), false), 2, 1.1, CAT.up); fix(new Chain(arc(Math.PI / 2 - 0.06, Math.PI * 1.5 - 0.02), false), 2, 1.1, CAT.down);
      } else if (q.t === 'seesaw') {
        const b = this.add({ type: 'dynamic', position: Vec2(q.x, q.y), angle: q.a0 || 0, angularDamping: 0.6 }, q); b.createFixture(new Box(q.len / 2, 0.06), { density: 60 / q.len, friction: 1, filterCategoryBits: CAT.dyn, userData: { surf: 2 } });
        w.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: -q.lim, upperAngle: q.lim }, st, b, Vec2(q.x, q.y)));
      } else if (q.t === 'bridge') { // planks on ropes, each pinned to the next
        const n = q.n, dx = (q.x1 - q.x0) / n; let prev = st; q.body = [];
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n, sag = (x) => -4 * q.sag * x * (1 - x), y = q.y0 + (q.y1 - q.y0) * u + sag(u), a = Math.atan2((q.y1 - q.y0) / n + sag((i + 1) / n) - sag(i / n), dx), len = Math.hypot(dx, (q.y1 - q.y0) / n + sag((i + 1) / n) - sag(i / n));
          const b = this.add({ type: 'dynamic', position: Vec2(q.x0 + dx * (i + 0.5), y), angle: a, linearDamping: 0.9, angularDamping: 2 }, q, i); b.createFixture(new Box(len / 2 * 0.98, 0.045), { density: 260, friction: 1, filterCategoryBits: CAT.dyn, filterMaskBits: CAT.bike, userData: { surf: 2 } });
          const u0 = i / n; w.createJoint(new RevoluteJoint({}, prev, b, Vec2(q.x0 + dx * i, q.y0 + (q.y1 - q.y0) * u0 + sag(u0)))); prev = b;
        }
        w.createJoint(new RevoluteJoint({}, prev, st, Vec2(q.x1, q.y1)));
      } else if (q.t === 'lift') {
        const b = w.createBody({ type: 'kinematic', position: Vec2(q.x, q.y0) }); b.createFixture(new Box(q.w / 2, 0.09, Vec2(0, -0.09), 0), { friction: 1, filterCategoryBits: CAT.solid, userData: { surf: 2 } }); this.lifts.push({ q, b }); this.parts.push({ q, b, kin: true });
      } else if (q.t === 'fall') this.kine(q, new Box(q.w / 2, 0.07, Vec2(0, -0.07), 0), 0.95);
      else if (q.t === 'swing') this.kine(q, new Circle(q.r), 0.7);
      else if (q.t === 'drum') this.kine(q, new Circle(q.r), 1.1);
      else if (q.t === 'draw') this.kine(q, new Box(q.len / 2, 0.07, Vec2(q.len / 2, -0.07), 0), 1);
      else if (q.t === 'tunnel') { const a = []; for (let i = 0; i <= 1; i++) a.push(Vec2(q.x + i * q.len, q.y + q.r * 1.82)); fix(new Chain(a, false), 2, 0.4);
      } else if (q.t === 'barrel' || q.t === 'crate') {
        const b = this.add({ type: 'dynamic', position: Vec2(q.x, q.y), angle: q.a || 0, angularDamping: 0.4 }, q);
        b.createFixture(q.t === 'barrel' ? new Circle(q.r) : new Box(q.w / 2, q.h / 2), { density: q.d || 28, friction: 0.7, restitution: 0.1, filterCategoryBits: CAT.dyn, userData: { surf: 2, loose: true } });
      }
    }
    this.home = this.dyn.map((b) => this.get(b)); this.bike = new TBike(this);
  }
  /** A part that moves by a formula of time: it pushes the bike and is never pushed back. */
  kine(q, shape, mu) { const k = { q, b: this.w.createBody({ type: 'kinematic' }), t0: null, kin: true }; k.b.createFixture(shape, { friction: mu, filterCategoryBits: CAT.solid, userData: { surf: 2, kin: k } }); this.kin.push(k); this.parts.push(k); const p = this.kinAt(k, 0); k.b.setTransform(Vec2(p[0], p[1]), p[2]); return k; }
  kinAt({ q, t0 }, t) {
    if (q.t === 'swing') { const a = q.amp * Math.sin((t / q.per + q.ph) * Math.PI * 2); return [q.x + Math.sin(a) * q.len, q.y - Math.cos(a) * q.len, a]; }
    if (q.t === 'drum') return [q.x, q.y, -q.spin / q.r * t];
    if (q.t === 'fall') { if (t0 === null) return [q.x, q.y, 0]; const u = t - t0, d = Math.max(0, u - (q.trig === undefined ? q.wait : 0.05)); return [q.x, q.y - Math.min(16, 0.5 * G * d * d) - (d ? 0 : 0.02 * Math.abs(Math.sin(u * 40))), d ? Math.min(0.9, d * 0.5) * (q.tip || 0.6) : 0]; }
    const u = t0 === null ? 0 : clamp((t - t0) / 0.75, 0, 1), e = u < 0.72 ? (u / 0.72) ** 2 : 1 - 0.10 * Math.sin((u - 0.72) / 0.28 * Math.PI); return [q.x, q.y, q.a0 + (q.a1 - q.a0) * e];
  }
  add(def, q, i = 0) { const b = this.w.createBody(def); this.dyn.push(b); this.parts.push({ q, b, i }); return b; }
  get(b) { const p = b.getPosition(), v = b.getLinearVelocity(); return [p.x, p.y, b.getAngle(), v.x, v.y, b.getAngularVelocity()]; }
  put(b, s) { b.setTransform(Vec2(s[0], s[1]), s[2]); b.setLinearVelocity(Vec2(s[3], s[4])); b.setAngularVelocity(s[5]); b.setAwake(true); }
  /** Moving platforms run on the clock, so they are the same for everybody. */
  liftY(q, t) { const u = (t / q.per + (q.ph || 0)) % 1, k = u < 0.18 ? 0 : u < 0.5 ? (u - 0.18) / 0.32 : u < 0.68 ? 1 : 1 - (u - 0.68) / 0.32; return q.y0 + (q.y1 - q.y0) * k * k * (3 - 2 * k); }
  /** Loose pieces far from the bike are frozen: nobody sees them and they cost time. */
  wake(x) { this.wx = x; for (const p of this.parts) if (!p.kin) { const m = p.q.x ?? (p.q.x0 + p.q.x1) / 2, on = Math.abs(m - x) < 26 || Math.abs(p.b.getPosition().x - x) < 26; if (p.b.isActive() !== on) p.b.setActive(on); } }
  step(inp) {
    { const x = this.bike.b.getPosition().x; if (Math.abs(x - this.wx) > 3) this.wake(x); }
    this.drive();
    this.bike.pre(inp); this.w.step(H, 8, 3); this.w.clearForces(); this.t += H; this.bike.post(inp);
  }
  /** Lifts follow the clock. */
  drive() {
    const x = this.bike.b.getPosition().x; for (const k of this.kin) { if (k.t0 === null && k.q.trig !== undefined && x > k.q.trig && this.live !== false) { k.t0 = this.t; this.bike.events.push({ e: k.q.t === 'fall' ? 'blast' : 'drop', x: k.q.x, y: k.q.y }); }
      if (k.q.t !== 'drum' && Math.abs(k.q.x - x) > 60) { k.b.setLinearVelocity(Vec2(0, 0)); k.b.setAngularVelocity(0); continue; } const a = this.kinAt(k, this.t + H), p = k.b.getPosition(), dx = a[0] - p.x, dy = a[1] - p.y; if (k.q.t === 'drum') { k.b.setAngularVelocity(-k.q.spin / k.q.r); continue; } if (Math.abs(dx) + Math.abs(dy) > 0.3 || Math.abs(a[2] - k.b.getAngle()) > 0.3) k.b.setTransform(Vec2(a[0], a[1]), a[2]); const f = this.hold ? 0 : 1; k.b.setLinearVelocity(Vec2((a[0] - k.b.getPosition().x) / H * f, (a[1] - k.b.getPosition().y) / H * f)); k.b.setAngularVelocity((a[2] - k.b.getAngle()) / H * f); }
    for (const l of this.lifts) { const y0 = l.b.getPosition().y, y1 = this.liftY(l.q, this.t + H); l.b.setLinearVelocity(Vec2(0, (y1 - y0) / H)); } }
  save() { return { t: this.t, d: this.dyn.map((b) => this.get(b)), b: this.bike.save(), l: this.lifts.map((l) => l.b.getPosition().y), k: this.kin.map((k) => [k.t0, ...this.get(k.b)]) }; }
  load(s) { this.t = s.t; this.dyn.forEach((b, i) => this.put(b, s.d[i])); this.lifts.forEach((l, i) => l.b.setTransform(Vec2(l.q.x, s.l[i]), 0)); this.kin.forEach((k, i) => { k.t0 = s.k[i][0]; this.put(k.b, s.k[i].slice(1)); }); this.bike.load(s.b); this.wake(s.b.b[0]); }
  /** Put the bike on the ground at x, everything loose back in its place. Pieces behind the rider reset as well. */
  spawn(x) { this.dyn.forEach((b, i) => this.put(b, this.home[i])); for (const k of this.kin) { k.t0 = k.q.trig !== undefined && x > k.q.trig ? this.t - 9 : null; const p = this.kinAt(k, this.t); k.b.setTransform(Vec2(p[0], p[1]), p[2]); } this.bike.reset(x, this.c.top(x)); this.wake(x); }
}

export class TBike {
  constructor(sim) {
    this.sim = sim; this.k = sim.k; const w = sim.w, f = { filterCategoryBits: CAT.bike, filterMaskBits: CAT.solid | CAT.dyn | CAT.up, filterGroupIndex: -1 };
    this.b = w.createBody({ type: 'dynamic', allowSleep: false }); // its origin is the point on the ground midway between the wheels
    this.b.createFixture(new Polygon([[-0.36, 0.40], [0.22, 0.36], [0.40, 0.52], [0.34, 0.86], [-0.30, 0.86], [-0.46, 0.58]].map((p) => Vec2(...p))), { ...f, density: 1, friction: 0.35, userData: { part: 'engine' } });
    this.b.createFixture(new Circle(Vec2(-0.86, 0.95), 0.07), { ...f, density: 0, friction: 0.3, userData: { part: 'tail' } }); this.b.createFixture(new Circle(Vec2(0.36, 1.12), 0.09), { ...f, density: 0, friction: 0.3, userData: { part: 'bars' } });
    const wheel = () => { const b = w.createBody({ type: 'dynamic', allowSleep: false }); b.createFixture(new Circle(R), { ...f, density: 9 / (Math.PI * R * R), friction: 1.6 * this.k.grip, restitution: 0 }); b.setMassData({ mass: 9, center: Vec2(0, 0), I: 0.62 }); return b; };
    this.F = { s: FRONT, b: wheel(), c: FRONT.sag, cd: 0, on: false }; this.R = { s: REAR, b: wheel(), c: REAR.sag, cd: 0, on: false };
    for (const q of [this.F, this.R]) { q.b.setPosition(Vec2(...q.s.hub)); q.j = w.createJoint(new WheelJoint({ frequencyHz: 0.01, dampingRatio: 0 }, this.b, q.b, Vec2(...q.s.hub), Vec2(...q.s.ax))); }
    this.lean = 0; this.cr = 0; this.crouch = 0; this.mass(); this.reset(0, 0);
  }
  reset(x, y) {
    Object.assign(this, { lean: 0, cr: 0, crouch: 0, crashed: false, why: '', air: 0, since: 0, stretch: 0, loop: 0, turn: 0, stuck: 0, impact: 0, slip: 0, rpm: 1800, gear: 1, wheelie: 0, thr: 0, press: 0 }); this.events = [];
    const a = this.sim.c.slopeAt(x); this.b.setTransform(Vec2(x, y + 0.02), a); const c = Math.cos(a), s = Math.sin(a); for (const q of [this.F, this.R]) { const [hx, hy] = q.s.hub; q.b.setTransform(Vec2(x + hx * c - hy * s, y + 0.02 + hx * s + hy * c), 0); q.c = q.s.sag; q.cd = 0; q.on = true; }
    for (const b of [this.b, this.F.b, this.R.b]) { b.setLinearVelocity(Vec2(0, 0)); b.setAngularVelocity(0); } this.mask(false); this.mass();
  }
  mask(down) { this.down = down; for (const b of [this.b, this.F.b, this.R.b]) for (let f = b.getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: -1, categoryBits: CAT.bike, maskBits: CAT.solid | CAT.dyn | (down ? CAT.down : CAT.up) }); }
  /** Rider weight moves the centre of mass of the whole bike. */
  mass() {
    const l = this.lean, rx = -0.24 + l * (l < 0 ? 0.40 : 0.36), ry = 1.12 - Math.abs(l) * 0.05 - this.cr * 0.14, BIKE_M = this.k.m, BIKE_I = this.k.I, m = BIKE_M + RIDER_M, by = 0.60;
    const cx = RIDER_M * rx / m, cy = (BIKE_M * by + RIDER_M * ry) / m; this.com = [cx, cy];
    this.b.setMassData({ mass: m, center: Vec2(cx, cy), I: BIKE_I + BIKE_M * by * by + 5 + RIDER_M * (rx * rx + ry * ry) }); this.I = BIKE_I + 5 + BIKE_M * (cx * cx + (by - cy) ** 2) + RIDER_M * ((rx - cx) ** 2 + (ry - cy) ** 2);
  }
  pre(inp) {
    const h = H, B = this.b, ang = B.getAngle(), ca = Math.cos(ang), sa = Math.sin(ang), dead = this.crashed;
    const thr = dead ? 0 : inp.thr, brk = dead ? 0.3 : inp.brk, lean = dead ? 0 : inp.lean; this.thr = thr;
    this.lean = damp(this.lean, lean, 11, h); this.crouch = inp.hop && !dead ? Math.min(1, this.crouch + 5 * h) : this.crouch; this.stretch = Math.max(0, this.stretch - 3.2 * h); this.cr = damp(this.cr, inp.hop && !dead ? this.crouch : -this.stretch, 16, h); this.mass();
    // suspension: springs and dampers along each travel axis, stiffer towards the end, hard stops at both ends
    for (const q of [this.F, this.R]) {
      const ax = [q.s.ax[0] * ca - q.s.ax[1] * sa, q.s.ax[0] * sa + q.s.ax[1] * ca], hub = B.getWorldPoint(Vec2(...q.s.hub)), p = q.b.getPosition(), va = B.getLinearVelocityFromWorldPoint(p), vb = q.b.getLinearVelocity();
      const c = q.c = q.s.sag + (p.x - hub.x) * ax[0] + (p.y - hub.y) * ax[1], cd = q.cd = (vb.x - va.x) * ax[0] + (vb.y - va.y) * ax[1];
      let f = c > 0 ? Math.max(0, q.s.k * c + q.s.k3 * c * c * c + cd * (cd > 0 ? q.s.dc : q.s.dr)) : 42000 * c + 700 * cd; if (c > q.s.travel) f += 110000 * (c - q.s.travel) + Math.max(0, cd) * 700; f = clamp(f, -6000, 26000);
      const F = Vec2(ax[0] * f, ax[1] * f); B.applyForce(F, p, true); q.b.applyForce(Vec2(-F.x, -F.y), p, true);
    }
    // engine: pulls hard from walking pace, fades towards top speed; its reaction lifts the front wheel
    const wv = -(this.R.b.getAngularVelocity()) * R, v = this.speed(); let T = 0;
    if (thr > 0) T = thr * this.k.pull * R * clamp(1.12 - (Math.max(0, wv) / this.k.top) ** 2 * 1.12, 0, 1);
    else if (brk < 0.05 && Math.abs(wv) > 0.4) T = -Math.sign(wv) * 16;
    if (brk > 0.4 && !thr && v < 0.7 && v > -3.2 && this.R.on && !dead) { this.back = Math.min(1, (this.back || 0) + h * 3.5); if (this.back > 0.7) T = -190 * brk; } else if (v > 0.7 || !brk) this.back = 0;
    this.R.b.applyTorque(-T, true); B.applyTorque(T, true);
    const rolling = this.back > 0.7;
    if (brk > 0 && !rolling) for (const [q, max] of [[this.F, 330], [this.R, 300]]) { const w = q.b.getAngularVelocity() - B.getAngularVelocity(), t = clamp(-w * 0.62 / h * 0.45, -max * brk, max * brk); q.b.applyTorque(t, true); B.applyTorque(-t, true); }
    // the rider throwing weight around
    const on = this.F.on || this.R.on, w = B.getAngularVelocity(), want = -lean, lim = 5.9;
    if (lean) { const room = clamp(1 - (w * Math.sign(want)) / lim, 0, 1.6); B.applyTorque(want * (on ? (this.F.on && this.R.on ? 330 : 400) : 640) * this.k.lean * room, true); }
    else if (!on && !dead) B.applyTorque(-w * this.I * 1.7 * this.k.calm, true);
    if (on && !lean && !dead) B.applyTorque(-w * this.I * 0.9, true);
    // hop: crouch, then jump the bike off the ground
    // weight held back loads the springs; throwing it forward springs the bike off the ground, on its own or on top of a hop
    const snap = lean > 0.3 && this.press > 0.25 && this.lean < 0.35 && !dead; if (this.R.on && this.lean < -0.45 && !dead) this.press = Math.min(1, (this.press || 0) + 2.4 * h); else if (!snap) this.press = Math.max(0, (this.press || 0) - 3.2 * h);
    if (snap && !inp.hop && this.crouch < 0.12 && this.R.on && this.lean > -0.35) { this.jump((0.5 + 1.9 * this.press) * this.k.hop, sa, ca, this.press * 0.6); this.press = 0; }
    if (!inp.hop && this.crouch > 0.12 && !dead) { if (this.ground() || this.air < 0.09) { const j = (1.3 + 3.0 * this.crouch + (snap ? 0.9 * this.press : 0)) * this.k.hop; this.press = 0; const k = this.crouch; this.jump(j, sa, ca, k); } this.stretch = 1; this.crouch = 0; }
    const lv = B.getLinearVelocity(), sp = Math.hypot(lv.x, lv.y); B.applyForceToCenter(Vec2(-lv.x * sp * 0.22, -lv.y * sp * 0.05), true);
  }
  jump(j, sa, ca, k) { const nx = -sa * 0.55, ny = Math.max(0.2, ca); for (const b of [this.b, this.F.b, this.R.b]) { const lv = b.getLinearVelocity(); b.setLinearVelocity(Vec2(lv.x + nx * j, lv.y + ny * j)); } this.stretch = Math.max(this.stretch, k); this.events.push({ e: 'hop', k }); }
  post(inp) {
    const B = this.b, was = this.F.on || this.R.on, vy = this.vy || 0; for (const q of [this.F, this.R]) { q.on = false; for (let e = q.b.getContactList(); e; e = e.next) { const c = e.contact; if (!c.isTouching() || !c.isEnabled()) continue; q.on = true; const m = c.getWorldManifold(null); if (m && m.points[0]) { q.p = [m.points[0].x, m.points[0].y]; } const o = e.other === q.b ? null : (c.getFixtureA().getBody() === q.b ? c.getFixtureB() : c.getFixtureA()); const ud = o && o.getUserData(); q.surf = ud ? ud.surf : 1; if (ud && ud.kin && ud.kin.q.t === 'fall' && ud.kin.t0 === null && ud.kin.q.trig === undefined && this.sim.live !== false) { ud.kin.t0 = this.sim.t; this.events.push({ e: 'crack', x: ud.kin.q.x, y: ud.kin.q.y }); } } if (!q.on) q.p = null; }
    const on = this.ground(), v = B.getLinearVelocity(); this.vx = v.x; this.vy = v.y;
    const w = B.getAngularVelocity(); if (!on) { this.air += H; this.turn += w * H; if (!was && this.air < 2 * H) this.turn = 0; } else { if (this.air > 0.18) this.events.push({ e: 'land', air: this.air, v: Math.max(0, -vy), turn: this.turn }); this.air = 0; this.turn = 0; }
    this.wheelie = this.R.on && !this.F.on && v.x > 1 ? this.wheelie + v.x * H : 0;
    this.slip = this.R.on ? -this.R.b.getAngularVelocity() * R - this.speed() : 0;
    const wv = Math.abs(this.R.b.getAngularVelocity()) * R, g = wv < 6 ? 1 : wv < 11 ? 2 : wv < 16 ? 3 : 4; this.gear = g; this.rpm = damp(this.rpm, clamp(1800 + [0, 1500, 880, 620, 470][g] * wv * (on ? 1 : 1.05) + this.thr * (wv < 3 ? 2600 : 300), 1800, 11800), 14, H);
    // loops: once over the top the way out opens and the way in closes
    for (const q of this.sim.c.loops) { const p = B.getWorldPoint(Vec2(0, 0.6)), dx = p.x - q.x, dy = p.y - q.y - q.R; if (!this.down && dx < 0 && dy > 0 && Math.hypot(dx, dy) < q.R) { this.mask(true); this.events.push({ e: 'loop' }); } else if (this.down && (dx > q.R + 1.2 && dx < q.R + 6)) this.mask(false); }
    if (!this.crashed) this.check();
  }
  /** The rider is off when the head or back touches anything solid. */
  check() {
    const S = stance(this.lean, this.cr), B = this.b, hip = B.getWorldPoint(Vec2(S.hip[0] - 0.02, S.hip[1] + 0.06)), a = S.lean + S.curl * 0.3, hd = [S.hip[0] + Math.sin(a) * 0.62 + 0.10, S.hip[1] + Math.cos(a) * 0.62 + 0.20]; let hit = false; const head = B.getWorldPoint(Vec2(...hd)), back = B.getWorldPoint(Vec2(S.hip[0] + Math.sin(a) * 0.4 - 0.16, S.hip[1] + Math.cos(a) * 0.4 + 0.10));
    const cb = (f) => { const c = f.getFilterCategoryBits(); if (c === CAT.bike || (f.getUserData() || {}).loose || (c === CAT.up && this.down) || (c === CAT.down && !this.down)) return -1; hit = true; return 0; };
    this.sim.w.rayCast(hip, head, cb); if (!hit) this.sim.w.rayCast(hip, back, cb); this.head = [head.x, head.y];
    if (hit) return this.crash('Head first'); const p = B.getPosition(); for (const k of this.sim.c.kill) if (p.x > k[0] && p.x < k[1] && p.y < k[2]) return this.crash('Missed the gap');
  }
  crash(why) { if (this.crashed) return; this.crashed = true; this.why = why; this.events.push({ e: 'crash', why }); }
  ground() { return this.F.on || this.R.on; }
  speed() { const v = this.b.getLinearVelocity(), a = this.b.getAngle(); return v.x * Math.cos(a) + v.y * Math.sin(a); }
  save() { const g = (b) => this.sim.get(b); return { b: g(this.b), f: g(this.F.b), r: g(this.R.b), s: [this.lean, this.cr, this.crouch, this.stretch, this.crashed, this.air, this.turn, this.down, this.F.on, this.R.on, this.back || 0, this.rpm, this.press] }; }
  load(s) { const p = (b, d) => this.sim.put(b, d); [this.lean, this.cr, this.crouch, this.stretch, this.crashed, this.air, this.turn, this.down, this.F.on, this.R.on, this.back, this.rpm, this.press] = s.s; this.mass(); p(this.b, s.b); p(this.F.b, s.f); p(this.R.b, s.r); this.mask(this.down); this.events.length = 0; }
}
