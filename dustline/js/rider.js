// The rider: a skinned mesh posed every frame by analytic two-bone IK against the live grips and pegs.
import * as THREE from 'three';
import { glb, json, texture, damp, clamp, lerp } from './shared.js';
import { clone as cloneSkinned } from '../vendor/addons/utils/SkeletonUtils.js';
import { dusty, paint } from './bike.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
// Poses in bike space (origin on the ground between the wheels, +Z forward, +X rider's left).
// hip: pelvis position, lean: torso pitch forward (rad), side: lean, fold: extra spine curl, look: head pitch correction
const POSE = {
  sit: { hip: [0, 1.075, -0.23], lean: 0.42, curl: 0.35, knee: 0.55 },
  stand: { hip: [0, 1.185, -0.36], lean: 0.86, curl: 0.42, knee: 0.45 },
  squat: { hip: [0, 1.075, -0.44], lean: 1.00, curl: 0.50, knee: 0.75 },
  tuck: { hip: [0, 1.12, -0.30], lean: 0.98, curl: 0.60, knee: 0.4 },
  idle: { hip: [0, 1.070, -0.18], lean: 0.24, curl: 0.25, knee: 0.55, fL: [0.40, 0.09, 0.06], tiptoe: 1 },
};
// Tricks: hands/feet are bike-space targets; "null" keeps them on the controls.
export const TRICKS = {
  superman: { name: 'Superman', pts: 900, hip: [0, 1.50, -0.92], lean: 1.50, curl: -0.12, fL: [0.13, 1.62, -1.86], fR: [-0.13, 1.60, -1.84], knee: 0.15, point: 1 },
  nohander: { name: 'No-Hander', pts: 700, hip: [0, 1.08, -0.24], lean: 0.02, curl: 0.0, hL: [0.80, 1.66, -0.18], hR: [-0.80, 1.66, -0.18], knee: 0.1 },
  cancan: { name: 'Can-Can', pts: 550, hip: [0.07, 1.22, -0.32], lean: 0.62, curl: 0.25, fR: [0.52, 1.02, 0.30], roll: -0.22, knee: 0.3 },
  nacnac: { name: 'Nac-Nac', pts: 600, hip: [0.16, 1.30, -0.46], lean: 0.95, curl: 0.2, fR: [0.66, 1.05, -0.98], roll: -0.38, twist: 0.35, knee: 0.3, point: 1 },
  heelclicker: { name: 'Heel Clicker', pts: 750, hip: [0, 1.30, -0.40], lean: 0.42, curl: 0.55, fL: [0.06, 1.42, 0.40], fR: [-0.06, 1.42, 0.40], knee: 1.0 },
  cliffhanger: { name: 'Cliffhanger', pts: 1100, hip: [0, 1.93, -0.02], lean: 0.02, curl: -0.18, fL: [0.20, 1.08, 0.12], fR: [-0.20, 1.08, 0.12], hL: [0.42, 2.92, 0.10], hR: [-0.42, 2.92, 0.10], knee: 0.15 },
  lazyboy: { name: 'Lazy Boy', pts: 1000, hip: [0, 1.09, -0.20], lean: -1.28, curl: 0.10, fL: [0.17, 1.17, 0.30], fR: [-0.17, 1.17, 0.30], hL: [0.42, 1.18, -1.20], hR: [-0.42, 1.18, -1.20], knee: 0.35 },
  hartattack: { name: 'Hart Attack', pts: 1250, hip: [0.05, 1.86, -0.36], lean: 2.55, curl: 0.0, fL: [0.17, 2.72, -0.40], fR: [-0.08, 2.74, -0.46], hR: [-0.10, 1.03, -0.42], knee: 0.12, point: 1 },
};

const basisQ = (dir, pole) => { // Y along dir, Z towards pole
  const y = dir.clone().normalize(), x = pole.clone().cross(y); if (x.lengthSq() < 1e-8) x.set(1, 0, 0); x.normalize(); const z = x.clone().cross(y).normalize(); // x × y = z
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
};

export class Rider {
  constructor(scene, tier, team = null, dirt = undefined) { this.team = team; this.dirt = dirt; this.scene = scene; this.tier = tier; this.ok = false; this.trick = null; this.trickAmt = 0; this.cur = JSON.parse(JSON.stringify(POSE.idle)); this.cur.w = { hL: 0, hR: 0, fL: 0, fR: 0 }; this.phase = 0; this.lag = V(); }
  async load() {
    const [g, info] = await (Rider.src ||= Promise.all([glb('rider.glb'), json('geo/rider_info.json')]).catch((e) => { Rider.src = null; throw e; })); this.info = info;
    // every rider is a skeleton clone of the untouched source; rivals get their own materials and colour maps
    const lod = this.team && !this.tier.fine ? await (Rider.lod ||= glb('rider_lod.glb')) : null, full = {}; if (lod) g.scene.traverse((o) => { if (o.isMesh) full[o.material.name] = o.material; });
    this.root = cloneSkinned((lod || g).scene); { const mm = new Map(), team = this.team, maps = {}; if (team) for (const k of ['kit', 'helmet', 'boots', 'trim']) maps[k] = await texture(`${k}_${team.id}_color.webp`, { srgb: true, aniso: 8, silent: true }).catch(() => null);
      this.root.traverse((o) => { if (!o.isMesh) return; let c = mm.get(o.material); if (!c) { c = (full[o.material.name] || o.material).clone(); mm.set(o.material, c); for (const k in maps) if (maps[k] && new RegExp(k, 'i').test(c.name)) c.map = maps[k]; } o.material = c; }); } this.scene.add(this.root);
    const B = this.B = {}; this.root.updateMatrixWorld(true);
    this.root.traverse((o) => { if (o.isBone) B[o.name.replace(/[._]/g, '')] = o; if (o.isMesh) { o.frustumCulled = false; o.castShadow = o.receiveShadow = true; (this.meshes ||= []).push(o); } });
    for (const m of this.meshes) for (const mt of [].concat(m.material)) if (!mt.userData.done) { mt.userData.done = 1; this.setup(mt, m); }
    // Rest data: for each posed bone, its rest world rotation relative to a (direction, pole) frame.
    const P = (n) => B[n].getWorldPosition(V()); this.rest = {}; const fwd = V(0, 0, 1);
    const reg = (n, child, pole) => { const a = P(n), b = typeof child === 'string' ? P(child) : child; const d = b.clone().sub(a); this.rest[n] = { len: d.length(), off: basisQ(d, pole).invert().multiply(B[n].getWorldQuaternion(new THREE.Quaternion())), dir: d.normalize() }; };
    reg('hips', 'spine', fwd); reg('spine', 'chest', fwd); reg('chest', 'neck', fwd); reg('neck', 'head', fwd); reg('head', P('head').add(V(0, 0.2, 0)), fwd);
    for (const s of ['L', 'R']) {
      const k = s === 'L' ? 1 : -1; reg('shoulder' + s, 'upperArm' + s, fwd); reg('upperArm' + s, 'foreArm' + s, V(0, 0, -1)); reg('foreArm' + s, 'hand' + s, V(0, 0, -1));
      const hd = P('hand' + s).sub(P('foreArm' + s)).normalize(); reg('hand' + s, P('hand' + s).addScaledVector(hd, 0.09), V(0, 0, 1)); // palm down/back in rest
      reg('thigh' + s, 'shin' + s, fwd); reg('shin' + s, 'foot' + s, fwd); reg('foot' + s, P('foot' + s).add(V(0, 0, 0.15)), UP);
      for (const f of ['fingers', 'fingers2', 'thumb']) { const b = B[f + s]; b.userData.q0 = b.quaternion.clone(); b.userData.ax = V(...info.curl_axis_world_bind[s]).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize(); }
      const gi = info.grip['hand.' + s], ga = V(...gi.axis_bone_local_index_to_pinky).normalize(), gp = V(...gi.palm_dir_bone_local).normalize(), gy = V(0, 1, 0);
      this['gripOff' + s] = V(...gi.offset_bone_local); this['gripQ' + s] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(ga, gy, ga.clone().cross(gy))).invert(); void gp;
      this['sh' + s] = P('upperArm' + s).sub(P('chest')); this['clav' + s] = P('shoulder' + s).sub(P('chest')); this['hp' + s] = P('thigh' + s).sub(P('hips')); this['k' + s] = k;
    }
    this.footH = Math.max(0.06, P('footL').y); this.ok = true; this.jointPos = {};
  }
  async setup(m, mesh) {
    const n = m.name, set = (o) => Object.assign(m, o); const col = !!mesh.geometry.attributes.color;
    if (/lens/i.test(n)) set({ roughness: 0.05, metalness: 0.9, color: new THREE.Color(0xff9a3a) });
    else if (/skin/i.test(n)) set({ roughness: 0.55, metalness: 0 });
    else if (/helmet/i.test(n)) set({ roughness: 0.22, metalness: 0 });
    else set({ metalness: 0, roughness: /boot/i.test(n) ? 0.48 : 0.82 });
    if (m.roughnessMap) m.roughness = 1; for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 12;
    dusty(m, { base: /boot/i.test(n) ? 0.12 : 0.0, key: 'rider' + (this.team ? 'T' : '') + n + col, ao: col, dirt: this.dirt, tint: this.team || /skin|lens/i.test(n) ? null : paint.kit, head: 'uniform vec4 uFP, uFC;', color: this.team ? '' : 'if (uFP.w > 0.0 && (distance(vWP, uFP.xyz) < uFP.w || distance(vWP, uFC.xyz) < uFC.w)) discard;' }); m.needsUpdate = true;
  }
  /** Helmet camera: the head stops drawing but keeps casting its shadow. */
  firstPerson(on) {
    if (this.fp === on) return; this.fp = on;
    this.root.traverse((o) => { if (o.isMesh && /helmet|lens|skin|trim/i.test(o.material.name)) { o.material.colorWrite = o.material.depthWrite = !on; } });
  }
  setWorld(n, q) { const b = this.B[n]; if (!b) return; const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); b.quaternion.copy(pq.multiply(q)); b.updateMatrixWorld(true); }
  aim(n, dir, pole) { this.setWorld(n, basisQ(dir, pole).multiply(this.rest[n].off)); }
  limb(a, b, end, target, pole) { // two-bone IK; end rotation handled by the caller
    const A = this.B[a].getWorldPosition(V()), l1 = this.rest[a].len, l2 = this.rest[b].len, d = target.clone().sub(A); const L = clamp(d.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.996); d.normalize();
    const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), s = Math.sqrt(1 - c * c);
    const mid = A.clone().addScaledVector(d, l1 * c).addScaledVector(p, l1 * s), tip = A.clone().addScaledVector(d, L);
    const back = p.clone().negate();
    this.aim(a, mid.clone().sub(A), /thigh/.test(a) ? p : back.clone().negate().multiplyScalar(this.elbow || 1)); this.aim(b, tip.clone().sub(mid), /shin/.test(b) ? p : p.clone());
    return tip;
  }
  /** st: {bike: BikeModel, q, origin, speed, thr, brake, lean, air, trick, amt, ground, preload, steer, roll, acc, dt} */
  update(st) {
    if (!this.ok) return; const dt = st.dt, W = (p) => p.clone().applyQuaternion(st.q).add(st.origin);
    // choose the base stance
    let base = st.air ? POSE.tuck : st.speed < 1.4 && !st.thr ? POSE.idle : st.speed > 9 && Math.abs(st.roll) < 0.42 || st.rough ? POSE.stand : POSE.sit;
    if (st.preload) base = POSE.squat; if (st.poseLock) base = POSE[st.poseLock];
    const T = st.trick ? TRICKS[st.trick] : null; if (T) { this.lastT = T; } const target = T || base, amt = T ? st.amt : 0;
    const c = this.cur, k = T ? 11 : this.lastT && c.trk > 0.05 ? 10 : 7; c.trk = damp(c.trk || 0, amt, 9, dt);
    for (let i = 0; i < 3; i++) c.hip[i] = damp(c.hip[i], target.hip[i], k, dt);
    for (const f of ['lean', 'curl', 'knee']) c[f] = damp(c[f], target[f], k, dt); for (const f of ['roll', 'twist', 'point', 'tiptoe']) c[f] = damp(c[f] || 0, target[f] || 0, k, dt);
    // weight shift and soft reaction to acceleration of the chassis
    this.lag.lerp(st.acc || V(), 1 - Math.exp(-9 * dt)); const soft = T ? 0.3 : 1;
    this.sq = damp(this.sq || 0, clamp((st.gload || 1) - 1, -0.6, 2.4), 13, dt); this.lf = damp(this.lf || 0, st.lean || 0, 7, dt); this.st = damp(this.st || 0, st.roll || 0, 8, dt);
    const seated = c.hip[1] < 1.10 && !st.air ? 0.25 : 1;
    const hip = V(...c.hip); hip.z -= (this.lf * 0.17) * soft; hip.y -= (this.sq * 0.075 * seated + Math.max(0, this.lf) * 0.05) * soft; hip.x += -this.st * 0.10 * soft; hip.y = Math.max(hip.y, T ? 0.9 : 1.045 - (st.poseLock ? 0.2 : 0));
    const lean = c.lean + (-this.lf * 0.26 + this.sq * 0.10) * soft;
    // torso
    const Q = st.q, X = V(1, 0, 0).applyQuaternion(Q), roll = c.roll - this.st * 0.35 * soft, tw = c.twist + (st.steer || 0) * -0.25 * soft;
    const dirAt = (a, r) => V(Math.sin(r), Math.cos(a) * Math.cos(r), Math.sin(a) * Math.cos(r)); const poleAt = (a, t) => V(Math.sin(t), -Math.sin(a) * Math.cos(t), Math.cos(a) * Math.cos(t));
    const B = this.B; B.hips.position.copy(B.hips.parent.worldToLocal(W(hip))); B.hips.updateMatrixWorld(true);
    const seg = (n, a, r, t) => this.aim(n, dirAt(a, r).applyQuaternion(Q), poleAt(a, t).applyQuaternion(Q));
    const hl = lean - c.curl * 0.75; seg('hips', hl, roll * 0.5, tw * 0.3); seg('spine', lean - c.curl * 0.1, roll * 0.8, tw * 0.6); seg('chest', lean + c.curl * 0.62, roll, tw);
    // head stays level with the horizon and looks where the bike is going
    const f = V(0, 0, 1).applyQuaternion(Q), lookA = clamp((lean + c.curl * 0.62) * 0.42, -0.6, 0.75) + (st.look || 0), ny = clamp(-(st.steer || 0) * 0.9 - this.st * 0.35, -0.7, 0.7);
    seg('neck', lookA + 0.28 * Math.min(1, Math.abs(lean)), roll * 0.4 + this.st * 0.35, ny * 0.5); seg('head', lookA * 0.55 + (st.headPitch || 0.06), roll * 0.2 + this.st * 0.55, ny);
    const jp = this.jointPos;
    // inside leg comes off the peg and skims the dirt through tight, leaned-over corners
    const tilt = Math.abs(X.y), out = !T && !st.air && !st.preload && !st.poseLock && st.speed > 3.5 && st.speed < 15; this.dab = out && tilt > (this.dab ? 0.28 : 0.42) ? (X.y > 0 ? -1 : 1) : 0;
    for (const s of ['L', 'R']) {
      const kx = this['k' + s], w = c.w;
      // hands
      const fh = T && T['h' + s]; w['h' + s] = damp(w['h' + s], fh ? amt : 0, fh ? 9 : 12, dt); if (fh) this['th' + s] = V(...fh);
      const grip = st.bike.g.steer.localToWorld(st.bike.grip[s].clone().add(V(kx * 0.0, 0.0, 0.0))); const wh = w['h' + s];
      const bars = V(kx, 0, 0).applyQuaternion(st.bike.g.steer.getWorldQuaternion(new THREE.Quaternion()));
      // knuckles forward and slightly down, wrist sits behind and above the grip
      const upB = V(0, 1, 0).applyQuaternion(Q), kn = f.clone().addScaledVector(upB, -0.22 - 0.42 * (st.thr || 0) * (s === 'R' ? 1 : 0)); kn.addScaledVector(bars, -kn.dot(bars)).normalize();
      const hq = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(bars, kn, bars.clone().cross(kn))).multiply(this['gripQ' + s]);
      let ht = grip.clone().sub(this['gripOff' + s].clone().applyQuaternion(hq)); let hd = kn.clone();
      if (this['th' + s] && wh > 0.001) { const o = W(this['th' + s]); const e = wh * wh * (3 - 2 * wh); ht.lerp(o, e); const outDir = o.clone().sub(B['upperArm' + s].getWorldPosition(V())).normalize(); hd.lerp(outDir, e).normalize(); }
      const elbow = V(kx * 0.95, 0.35, -0.55).applyQuaternion(Q); this.elbow = 1;
      const tip = this.limb('upperArm' + s, 'foreArm' + s, 'hand' + s, ht, elbow); if (wh < 0.02) this.setWorld('hand' + s, hq); else { const fq = B['foreArm' + s].getWorldQuaternion(new THREE.Quaternion()).multiply(this.handRest(s)); this.setWorld('hand' + s, hq.slerp(fq, wh)); } jp['hand' + s] = tip;
      const curl = lerp(1, 0.12, wh); for (const [fn, a] of [['fingers', 1.25], ['fingers2', 1.35], ['thumb', 0.7]]) { const b = B[fn + s]; if (b) { this.curl(b, a * curl, kx, fn === 'thumb'); } }
      // feet
      const ff = this.dab === kx ? [kx * 0.40, 0.13 + 0.40 * tilt, 0.40] : (T && T['f' + s]) || (!T && target['f' + s]); w['f' + s] = damp(w['f' + s], ff ? (T ? amt : 1) : 0, ff ? 9 : 11, dt); if (ff) this['tf' + s] = V(...ff);
      const wf = w['f' + s], peg = V(kx * 0.165, 0.415, -0.099); let ft = peg.clone().add(V(kx * 0.015, this.footH - 0.012, -0.075)); let fd = V(kx * 0.16, -0.05 - 0.10 * (s === 'R' ? st.brake || 0 : 0), 1).normalize();
      if (this['tf' + s] && wf > 0.001) { const e = wf * wf * (3 - 2 * wf), o = this['tf' + s].clone(); if (!T && !this.lastWasTrick) o.y += this.footH - 0.09; const arc = Math.sin(e * Math.PI) * 0.12; ft.lerp(o, e); ft.y += arc; fd.lerp(V(0.05 * kx, c.point > 0.5 ? -0.3 : 0.0, c.point > 0.5 ? -1 : 1).normalize(), c.point > 0.5 ? e * 0.72 : e * 0.5).normalize(); }
      const kneeP = V(kx * (0.18 + c.knee * 0.55), 0.35, 1).applyQuaternion(Q); jp['foot' + s] = this.limb('thigh' + s, 'shin' + s, 'foot' + s, W(ft), kneeP);
      const fdw = fd.applyQuaternion(Q); this.aim('foot' + s, fdw, UP.clone().applyQuaternion(Q));
    }
  }
  handRest(s) { return this.B['hand' + s].userData.r0 ||= new THREE.Quaternion(...this.info.rest_world_quat_xyzw['foreArm.' + s]).invert().multiply(new THREE.Quaternion(...this.info.rest_world_quat_xyzw['hand.' + s])); }
  curl(b, a, kx, thumb) { b.quaternion.copy(b.userData.q0).multiply(new THREE.Quaternion().setFromAxisAngle(b.userData.ax, a * (thumb ? 0.8 : 1))); }
  /** Pose from ragdoll points: {hips, chest, head, elbowL, handL, kneeL, footL, …} */
  ragdoll(p, fwdHint) {
    if (!this.ok) return; const B = this.B; B.hips.position.copy(B.hips.parent.worldToLocal(p.hips.clone())); B.hips.updateMatrixWorld(true);
    const side = p.shL.clone().sub(p.shR).normalize(), hs = p.hpL.clone().sub(p.hpR).normalize(), up = p.chest.clone().sub(p.hips).normalize(), f = side.clone().cross(up).normalize(), fh = hs.clone().cross(up).normalize();
    this.aim('hips', up, fh); this.aim('spine', up, f.clone().add(fh)); this.aim('chest', up, f); const hd = p.head.clone().sub(p.chest).normalize(); this.aim('neck', hd, f); this.aim('head', hd, f);
    for (const s of ['L', 'R']) { const k = this['k' + s];
      this.limb('upperArm' + s, 'foreArm' + s, 'hand' + s, p['hand' + s], p['elbow' + s].clone().sub(p['sh' + s]).addScaledVector(f, -0.05)); this.aim('hand' + s, p['hand' + s].clone().sub(p['elbow' + s]), f);
      const ft = this.limb('thigh' + s, 'shin' + s, 'foot' + s, p['foot' + s], p['knee' + s].clone().sub(p['hp' + s]).addScaledVector(f, 0.06)); this.aim('foot' + s, f.clone().addScaledVector(up, -0.4), p['knee' + s].clone().sub(p['foot' + s])); }
  }
}
