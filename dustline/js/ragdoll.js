// Crash simulation: verlet rider and a tumbling rigid bike.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const L = [['hips', 'chest', 1], ['chest', 'head', 1], ['shL', 'shR', 1], ['hpL', 'hpR', 1], ['chest', 'shL', 1], ['chest', 'shR', 1], ['hips', 'hpL', 1], ['hips', 'hpR', 1], ['shL', 'hips', 1], ['shR', 'hips', 1], ['hpL', 'chest', 1], ['hpR', 'chest', 1], ['shL', 'hpR', 1], ['shR', 'hpL', 1], ['head', 'shL', 1], ['head', 'shR', 1], ['shL', 'elbowL', 1], ['elbowL', 'handL', 1], ['shR', 'elbowR', 1], ['elbowR', 'handR', 1], ['hpL', 'kneeL', 1], ['kneeL', 'footL', 1], ['hpR', 'kneeR', 1], ['kneeR', 'footR', 1]];
const MIN = [['head', 'hips', 0.55], ['footL', 'hpL', 0.36], ['footR', 'hpR', 0.36], ['handL', 'shL', 0.22], ['handR', 'shR', 0.22], ['kneeL', 'chest', 0.34], ['kneeR', 'chest', 0.34], ['kneeL', 'kneeR', 0.15], ['footL', 'footR', 0.14]];
const RAD = { head: 0.15, chest: 0.16, hips: 0.14, shL: 0.1, shR: 0.1, hpL: 0.11, hpR: 0.11 };
export class Ragdoll {
  constructor(field) { this.f = field; }
  start(rider, bikeSt, vel, dth, X) {
    const B = rider.B, g = (n) => B[n].getWorldPosition(V()); const p = this.p = { hips: g('hips'), chest: g('neck'), head: g('head').add(V(0, 0.1, 0)) };
    for (const s of ['L', 'R']) { p['sh' + s] = g('upperArm' + s); p['elbow' + s] = g('foreArm' + s); p['hand' + s] = g('hand' + s); p['hp' + s] = g('thigh' + s); p['knee' + s] = g('shin' + s); p['foot' + s] = g('foot' + s); }
    this.o = {}; const w = X.clone().multiplyScalar(-dth), c = p.hips.clone();
    for (const k in p) { const r = p[k].clone().sub(c), v = vel.clone().add(w.clone().cross(r)).add(V(Math.random() - 0.5, Math.random() * 0.8 + 0.6, Math.random() - 0.5).multiplyScalar(1.1)); this.o[k] = p[k].clone().addScaledVector(v, -1 / 120); }
    this.len = L.map(([a, b]) => p[a].distanceTo(p[b]));
    this.bike = { pos: bikeSt.pos.clone(), q: bikeSt.q.clone(), v: vel.clone().multiplyScalar(0.92), w: w.add(V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(3.5)) }; this.t = 0; this.acc = 0; this.hits = []; this.puffT = 0;
  }
  /** speed of the rider's body, m/s */
  vel() { return this.p.hips.clone().sub(this.o.hips).multiplyScalar(120); }
  step(dt) { this.acc += Math.min(dt, 0.05); while (this.acc > 1 / 120) { this.acc -= 1 / 120; this.sub(1 / 120); } this.t += dt; }
  /** Knees and elbows only bend the way they should; for the first second the rider also tucks in and covers the head. */
  joints() {
    const p = this.p, o = this.o, up = p.chest.clone().sub(p.hips).normalize(), move = (k, d) => { p[k].add(d); o[k].addScaledVector(d, 0.7); };
    const fs = p.shL.clone().sub(p.shR).cross(up).normalize(), fh = p.hpL.clone().sub(p.hpR).cross(up).normalize();
    for (const s of ['L', 'R']) for (const [a, b, c, f, m] of [['hp', 'knee', 'foot', fh, 0.03], ['sh', 'elbow', 'hand', fs, -0.03]]) {
      const mid = p[a + s].clone().add(p[c + s]).multiplyScalar(0.5), e = p[b + s].clone().sub(mid).dot(f), bad = m - e; if (m > 0 ? bad <= 0 : bad >= 0) continue; const d = f.clone().multiplyScalar(bad * 0.35); move(b + s, d); d.multiplyScalar(-0.5); move(a + s, d); move(c + s, d);
    }
    const tone = Math.max(0, 1 - this.t / 1.3) * 0.030 + 0.002; if (this.t < 0.12) return;
    const pull = (a, b, len, k) => { const d = p[b].clone().sub(p[a]), l = d.length() || 1e-6; d.multiplyScalar((l - len) / l * 0.5 * k); move(a, d); d.negate(); move(b, d); };
    for (const s of ['L', 'R']) { pull('hand' + s, 'head', 0.30, tone); pull('foot' + s, 'hp' + s, 0.62, tone); pull('knee' + s, 'chest', 0.50, tone * 0.7); }
  }
  sub(h) {
    const p = this.p, o = this.o; for (const k in p) { const a = p[k], b = o[k], vx = (a.x - b.x) * 0.9985, vy = (a.y - b.y) * 0.9985, vz = (a.z - b.z) * 0.9985; b.copy(a); a.x += vx; a.y += vy - 9.81 * h * h; a.z += vz; }
    for (let it = 0; it < 10; it++) {
      L.forEach(([a, b], i) => { const A = p[a], B = p[b], d = B.clone().sub(A), l = d.length() || 1e-6; d.multiplyScalar((l - this.len[i]) / l * 0.5); A.add(d); B.sub(d); });
      for (const [a, b, m] of MIN) { const A = p[a], B = p[b], d = B.clone().sub(A), l = d.length() || 1e-6; if (l < m) { d.multiplyScalar((l - m) / l * 0.5); A.add(d); B.sub(d); } }
      if (it === 4) this.joints();
      if (it % 3 === 2) for (const k in p) { const a = p[k], r = RAD[k] || 0.06, y = this.f.height(a.x, a.z, a.y + 0.5) + r; if (a.y < y) { const n = this.f.normal(a.x, a.z, a.y + 0.5), pen = (y - a.y) * n[1], b = o[k]; const v = a.clone().sub(b), N = V(n[0], n[1], n[2]), vn = v.dot(N); if (vn < -0.02 && it === 2) this.hits.push({ k, v: -vn / h, p: a.clone() }); a.addScaledVector(N, pen); const t = v.addScaledVector(N, -vn); const tl = t.length(), keep = Math.max(0, 1 - (k === 'head' || k[0] === 'f' ? 0.95 : 0.78) * pen / (tl + 1e-9)); b.copy(a).addScaledVector(t, -keep); /* the dirt drags in proportion to how hard the body presses on it, so it slides and tumbles */ b.addScaledVector(N, Math.min(0, vn) * 0.12); } }
    }
    for (const k of ['hips', 'chest', 'head', 'footL', 'footR']) { const a = p[k], hit = this.f.hit(a.x, a.y - 0.1, a.z, 0.2); if (!hit) continue; const b = o[k], vx = a.x - b.x, vz = a.z - b.z, vn = vx * hit.nx + vz * hit.nz; a.x += hit.nx * hit.depth; a.z += hit.nz * hit.depth; const j = vn < 0 ? vn * 1.15 : 0; b.x = a.x - (vx - hit.nx * j); b.z = a.z - (vz - hit.nz * j); }
    if (this.t > 0.25) { // the bike is solid to the rider: a capsule from wheel to wheel
      const c = this.bike, ax = V(0, 0, 1).applyQuaternion(c.q), oy = V(0, 1, 0).applyQuaternion(c.q); for (const k of ['hips', 'chest', 'head', 'kneeL', 'kneeR', 'footL', 'footR']) { const r = p[k].clone().sub(c.pos), t = Math.max(-0.75, Math.min(0.75, r.dot(ax))), d = r.addScaledVector(ax, -t).addScaledVector(oy, 0.1); d.y *= 0.3; const l = d.length(), pen = 0.42 - l; if (pen <= 0 || l < 1e-4) continue; d.multiplyScalar(Math.min(pen * 0.12, 0.012) / l); p[k].add(d); o[k].addScaledVector(d, 0.8); c.pos.x -= d.x * 0.5; c.pos.z -= d.z * 0.5; }
      const sd = V(1, 0, 0).applyQuaternion(c.q); if (Math.abs(sd.y) < 0.75 && oy.y > 0 && c.v.length() < 6) c.w.addScaledVector(ax, (sd.y < 0 ? -1 : 1) * 5 * h); // nobody is holding it up: it falls over
    }
    const b = this.bike, m = 1 / 108, I = 1 / 16; b.v.y -= 9.81 * h; const inv = [];
    for (const c of PTS) { const r = V(...c).sub(V(0, 0.55, 0)).applyQuaternion(b.q), w = r.clone().add(b.pos), y = this.f.height(w.x, w.z, w.y + 0.6), pen = y - w.y; if (pen <= 0) continue; const nn = this.f.normal(w.x, w.z, w.y + 0.6), N = V(nn[0], nn[1], nn[2]), v = b.v.clone().add(b.w.clone().cross(r)), vn = v.dot(N); const rn = r.clone().cross(N), K = m + rn.dot(rn) * I; let j = Math.max(0, (-vn * (vn < -2 ? 1.22 : 1) + pen * 12) / K); if (vn < -3.5) this.hits.push({ k: 'bike', v: -vn, p: w }); const t = v.addScaledVector(N, -vn), tl = t.length(); const J = N.multiplyScalar(j); if (tl > 0.02) { t.divideScalar(tl); const rt = r.clone().cross(t); J.addScaledVector(t, -Math.min(j * 0.72, tl / (m + rt.dot(rt) * I) * 0.6)); } b.v.addScaledVector(J, m); b.w.addScaledVector(r.clone().cross(J), I); }
    b.w.multiplyScalar(1 - 0.9 * h); const wl = b.w.length(); if (wl > 11) b.w.multiplyScalar(11 / wl); b.pos.addScaledVector(b.v, h); const a = b.w.length() * h; if (a > 1e-6) b.q.premultiply(new THREE.Quaternion().setFromAxisAngle(b.w.clone().normalize(), a)).normalize();
    const hit = this.f.hit(b.pos.x, b.pos.y - 0.3, b.pos.z, 0.5); if (hit) { b.pos.x += hit.nx * hit.depth; b.pos.z += hit.nz * hit.depth; const vn = b.v.x * hit.nx + b.v.z * hit.nz; if (vn < 0) { b.v.x -= hit.nx * vn * 1.4; b.v.z -= hit.nz * vn * 1.4; } }
  }
}
const PTS = [[0, 0, 0.74], [0, 0.07, 1.0], [0, 0.07, 0.48], [0, 0, -0.74], [0, 0.07, -1.0], [0.38, 1.12, 0.22], [-0.38, 1.12, 0.22], [0, 1.2, 0.3], [0, 1.0, -0.85], [0, 0.98, -0.2], [0.2, 0.39, -0.1], [-0.2, 0.39, -0.1], [0.14, 0.75, 0.25], [-0.14, 0.75, 0.25], [0.06, 0.34, 1.07], [0.06, 0.34, -1.07], [-0.06, 0.67, 0.74], [0.06, 0.67, -0.74], [0, 0.3, 0.1], [0, 0.82, 1.15]];
