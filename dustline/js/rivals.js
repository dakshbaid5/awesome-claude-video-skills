// Three rival riders: the same bike physics as the player, driven by ai.js, drawn with their own team colours.
import * as THREE from 'three';
import { clamp, damp, json } from './shared.js';
import { Bike, SPEC, wrap } from './physics.js';
import { BikeModel } from './bike.js';
import { Rider } from './rider.js';
import { Ragdoll } from './ragdoll.js';
import { Driver, speedPlan, reversePlan, reverseTrack } from './ai.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), H = 1 / 240;
export const TEAMS = [
  { id: 'A', name: 'Vanta', no: 8, paint: 0xb00a22, accent: 0xf1f2ee, css: '#ff3b52', skill: 1.0, lane: 0.5 },
  { id: 'B', name: 'Rigg', no: 41, paint: 0xe05500, accent: 0xf1f2ee, css: '#ff8a2a', skill: 0.975, lane: -1.2 },
  { id: 'C', name: 'Ostera', no: 93, paint: 0x00893f, accent: 0xf4e409, css: '#2fd67c', skill: 0.95, lane: 1.5 },
];
export const LEVEL = { easy: 0.86, normal: 0.94, hard: 1.0 };
export const snapOf = (bike) => { const b = bike.b, m = new THREE.Matrix4().makeBasis(V(...b.X), V(...b.Y), V(...b.Z)); return { p: V(...bike.pos), q: new THREE.Quaternion().setFromRotationMatrix(m), cF: bike.F.c, cR: bike.R.c, st: bike.steerVis, sF: bike.F.spin, sR: bike.R.spin }; };

export class Rivals {
  constructor(scene, field, tier, visAt) { this.scene = scene; this.field = field; this.tier = tier; this.visAt = visAt; this.list = []; this.on = false; this.acc = 0; }
  load() {
    return this.ready ||= (async () => {
      const T = this.forward ||= this.field.info.track, p = await json('world/plan.json'); this.plans = [{ ...speedPlan(T), v: p.v }, reversePlan(reverseTrack(T))]; this.plan = this.plans[this.rev ? 1 : 0];
      for (const [i, team] of TEAMS.entries()) {
        const g = new THREE.Group(); g.visible = false; this.scene.add(g); const model = new BikeModel(g, this.tier, team), rider = new Rider(g, this.tier, team, model.dirt); await model.load(); await rider.load();
        this.list.push({ team, g, model, rider, bike: new Bike(this.field), drv: new Driver(this.plan, { skill: team.skill, lane: team.lane, seed: i * 3 + 1 }), rag: new Ragdoll(this.field), crashT: 0, dust: 0.2, gload: 1 });
        await new Promise((r) => setTimeout(r, 30));
      }
    })();
  }
  hide() { this.on = false; for (const r of this.list) r.g.visible = false; }
  /** Line up on the gate: slots are lateral offsets in metres; the player has the remaining one. */
  grid(slots, level) {
    this.on = true; this.level = LEVEL[level] || LEVEL.normal; this.acc = 0; const { T, dir } = this.plan, k = 2;
    this.list.forEach((r, i) => { const h = dir[k], o = slots[i]; r.bike.crashed = false; r.bike.reset(T[k][0] + Math.cos(h) * o, T[k][1] - Math.sin(h) * o, h, 0); r.drv.lap = 0; r.drv.t = 0; r.drv.place(k); r.drv.off = o; r.crashT = 0; r.done = 0; r.cur = r.prev = snapOf(r.bike); r.rider.trick = null; r.vis = true; });
  }
  /** go: seconds since the gate dropped (negative while waiting). */
  update(dt, go, player, playerProg, events, playerRag) {
    if (!this.on) return; this.acc = Math.min(this.acc + dt, 0.06); const N = this.plan.N;
    this.seen = [player, ...this.list.map((r) => r.bike)].map((b, i) => { const g = i ? this.list[i - 1].rag : playerRag, lie = b.crashed && g && g.p; return { b, x: lie ? g.p.hips.x : b.pos[0], z: lie ? g.p.hips.z : b.pos[2], v: b.crashed ? 0 : b.speed, down: b.crashed }; });
    for (const [b, g] of [[player, playerRag], ...this.list.map((r) => [r.bike, r.rag])]) if (b.crashed && g && g.p && g.bike) this.seen.push({ b, x: g.bike.pos.x, z: g.bike.pos.z, v: 0, down: true }); // the fallen bike is an obstacle of its own
    while (this.acc >= H) {
      this.acc -= H;
      for (const r of this.list) {
        const b = r.bike; if (r.crashT) continue; const gap = playerProg - r.drv.prog, boost = this.level * clamp(1 + gap * 0.0010, 0.95, 1.04);
        r.drv.near = this.seen.filter((o) => o.b !== b && Math.abs(o.x - b.pos[0]) < 40 && Math.abs(o.z - b.pos[2]) < 40);
        const I = r.drv.think(b, H, boost); if (go < 0.12 + r.drv.seed * 0.03) { I.throttle = 0; I.brake = 1; I.steer = 0; }
        if (r.done) { I.throttle = Math.min(I.throttle, 0.4); }
        r.prev = this.acc < 2 * H ? r.cur : r.prev; b.step(H, I); if (this.acc < 2 * H) r.cur = snapOf(b);
        for (const e of b.events) { if (e.type === 'crash') { r.crashT = 0.001; if (r.rider.ok && r.vis) { const s = snapOf(b); r.rag.start(r.rider, { pos: s.p.clone().add(V(...b.b.Y).multiplyScalar(-0.25)), q: s.q }, V(...b.vel), b.dth, V(...b.b.X)); } else r.rag.p = null; events.push({ type: 'crash', r }); } else if (e.type === 'land' && r.vis) events.push({ type: 'land', r, vn: e.vn }); }
        b.events.length = 0; if (r.drv.stuck > 3 && go > 4 || r.drv.dev > 16) this.recover(r);
      }
      this.bump(player);
    }
    for (const r of this.list) if (r.crashT) { r.crashT += dt; if (r.rag.p) { r.rag.step(dt); for (const h of r.rag.hits) if (h.v > 4 && r.crashT > r.rag.puffT) { r.rag.puffT = r.crashT + 0.1; events.push({ type: 'hit', r, p: h.p, v: h.v, vel: h.k === 'bike' ? r.rag.bike.v : r.rag.vel() }); } r.rag.hits.length = 0; } if (r.crashT > 3.2) this.recover(r); }
    void N;
  }
  /** Which way round everyone races. */
  layout(rev) { this.rev = rev; if (!this.plans) return; this.plan = this.plans[rev ? 1 : 0]; for (const r of this.list) r.drv.P = this.plan; }
  recover(r) { const { T, dir, N } = this.plan, k = (r.drv.i + 4) % N; if (r.drv.i + 4 >= N) r.drv.lap++; r.bike.crashed = false; r.bike.reset(T[k][0], T[k][1], dir[k], 7); r.drv.place(k); r.crashT = 0; r.rag.p = null; r.cur = r.prev = snapOf(r.bike); }
  /** Bikes shoulder each other aside instead of passing through. */
  bump(player) {
    const L = [player, ...this.list.map((r) => (r.crashT ? null : r.bike))];
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!a || !b || a.crashed || b.crashed) continue; const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2]; if (Math.abs(dx) > 2.4 || Math.abs(dz) > 2.4 || Math.abs(a.pos[1] - b.pos[1]) > 1.1) continue;
      // two capsules along the bikes: narrow side by side, long nose to tail
      const fx = Math.sin(a.h), fz = Math.cos(a.h), along = dx * fx + dz * fz, side = dx * fz - dz * fx; let nx, nz, dep;
      if (Math.abs(along) < 1.35) { dep = 0.72 - Math.abs(side); const s = Math.sign(side) || 1; nx = fz * s; nz = -fx * s; } else { dep = Math.abs(side) < 0.5 ? 2.0 - Math.abs(along) : 0; const s = Math.sign(along); nx = fx * s; nz = fz * s; }
      if (dep <= 0) continue; const k = Math.min(dep * 0.5, 0.02); a.pos[0] -= nx * k; a.pos[2] -= nz * k; b.pos[0] += nx * k; b.pos[2] += nz * k;
      const vn = (b.vel[0] - a.vel[0]) * nx + (b.vel[2] - a.vel[2]) * nz; if (vn < 0) { const J = -vn * 0.55; a.vel[0] -= nx * J; a.vel[2] -= nz * J; b.vel[0] += nx * J; b.vel[2] += nz * J; if (vn < -1.2 && (!i || this.list[0].bike === player)) this.hit = Math.max(this.hit || 0, -vn);
        const L2 = b.crashed ? null : this.list.find((r) => r.bike === b); if (!i && vn < (Math.abs(along) < 1.35 ? -4.5 : -8) && L2 && !b.airborne) { b.vel[0] += nx * 1.5; b.vel[2] += nz * 1.5; b.vel[1] += 1.2; b.crash('Knocked off', -vn); } } // a hard enough hit from the player puts a rival on the ground
    }
  }
  /** State of every rival for drawing or for the replay buffer. */
  states(dt) {
    const t = clamp(this.acc / H, 0, 1);
    return this.list.map((r) => {
      const b = r.bike, a = r.prev, c = r.cur; r.dust = clamp(r.dust + dt * 0.0012, 0, 0.8);
      if (r.crashT && r.rag.p && r.rag.bike) { const k = r.rag.bike; return { o: k.pos.clone().sub(V(0, 0.55, 0).applyQuaternion(k.q)).toArray(), q: k.q.toArray(), cF: 0.03, cR: 0.03, st: 0.3, sF: a.sF, sR: a.sR, r: { rag: Object.fromEntries(Object.entries(r.rag.p).map(([n, v]) => [n, v.toArray()])), brake: 0, rpm: 0, dust: r.dust }, sp: 0 }; }
      const q = a.q.clone().slerp(c.q, t), p = a.p.clone().lerp(c.p, t), I = r.drv.inp; r.gload = damp(r.gload, b.nOn ? (b.F.N + b.R.N) / (SPEC.mass * 9.81) : 0.25, 20, dt);
      return { o: p.sub(V(0, SPEC.com[1], SPEC.com[2]).applyQuaternion(q)).toArray(), q: q.toArray(), cF: a.cF + (c.cF - a.cF) * t, cR: a.cR + (c.cR - a.cR) * t, st: c.st, sF: c.sF, sR: c.sR, sp: b.speed,
        r: { speed: b.speed, thr: I.throttle, brake: I.brake, clutch: b.speed < 1.5 ? 1 : 0, lean: 0, air: b.airborne && b.airTime > 0.1, trick: null, amt: 0, preload: b.airborne && b.airTime < 0.1, steer: I.steer * (b.airborne ? 0.4 : 1), roll: b.airborne ? 0 : b.ph, gload: r.gload, rough: b.nOn && Math.abs(b.R.cd) + Math.abs(b.F.cd) > 1.6, rpm: b.rpm, dust: r.dust, look: 0 } };
    });
  }
  draw(st, dt, cam) {
    this.list.forEach((r, i) => {
      const s = st[i]; if (!s) { r.g.visible = false; return; } const o = V(...s.o), d = o.distanceTo(cam.position); r.d = d; r.vis = d < 420; r.g.visible = r.vis && (r.near = Math.min(d, V(0, 1.25, 0).add(o).distanceTo(cam.position))) > (r.g.visible ? 1.7 : 2.0); if (!r.vis || !r.g.visible) return;
      // bolts, cables and spokes are dropped with distance: they are smaller than a pixel by then
      if (!r.parts) { r.parts = []; r.g.updateMatrixWorld(true); r.g.traverse((m) => { if (!m.isMesh) return; const g = m.geometry; g.boundingSphere || g.computeBoundingSphere(); const z = m.getWorldScale(V()).x * g.boundingSphere.radius; r.parts.push([m, m.isInstancedMesh ? 0.09 : m.isSkinnedMesh ? 1 : z]); }); }
      const zoom = Math.tan(cam.fov * Math.PI / 360) / 0.6, pk = this.tier.parts || 1, cut = Math.round(clamp((d * zoom - 7 / pk) * 0.0032 * pk, 0, pk > 1 ? 0.17 : 0.13) * 50) / 50, sh = d < 60 && !r.noShadow; if (r.sh !== sh || r.cut !== cut) { r.sh = sh; r.cut = cut; for (const [m, z] of r.parts) { m.layers.set(z < cut ? 5 : 0); m.castShadow = sh && z > 0.1; } }
      const q = new THREE.Quaternion(...s.q); r.model.update({ q, origin: o, cF: s.cF, cR: s.cR, steer: s.st, spinF: s.sF, spinR: s.sR, brake: s.r.brake, clutch: s.r.clutch || 0, rpm: s.r.rpm, dust: s.r.dust }, dt); const u = r.model.dirt.uSunVis; u.value = damp(u.value, this.visAt(o), 14, dt);
      if (!r.rider.ok) return; if (s.r.rag) r.rider.ragdoll(Object.fromEntries(Object.entries(s.r.rag).map(([k, v]) => [k, V(...v)]))); else r.rider.update({ ...s.r, bike: r.model, q, origin: o, dt });
    });
  }
}
void wrap;
