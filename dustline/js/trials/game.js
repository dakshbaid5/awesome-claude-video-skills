// Dustline Trials: one bike, one line from left to right. Boot, input, runs, camera, HUD and menus.
import * as THREE from 'three';
import { TIERS, U, clamp, lerp, damp, smooth, onProgress, expect, json, newTurn, dropOld } from '../shared.js';
import { loadField } from '../world.js';
import { BikeModel, dirtU, paint } from '../bike.js';
import { outfit } from './bikes.js';
import { Contact } from './contact.js';
import { PAINTS, earned, toEarn, wear, swatch } from './paint.js';
import { Rider, TRICKS } from '../rider.js';
import { Ragdoll } from '../ragdoll.js';
import { FX } from '../fx.js';
import { Post } from '../post.js';
import { Audio } from '../audio.js';
import { TEAMS } from '../rivals.js';
import { COURSES as DEFS, LEVELS, rideOrder } from './courses.js';
import { Course } from './build.js';
import { Sim, H, stance, BIKES } from './phys.js';
import { TrialsWorld, Movers, carve, lineOf, LOOP } from './site.js';
import { Fire } from './fire.js';
import { PLACES } from './places.js';
import { Weather } from './weather.js';
import { WetReflect, AirPass } from './air.js';
import { LESSONS, GAMES, CUPS, paced, medalOf, showScore } from './modes.js';
import { LANE, drawScreen } from './arena.js';
import { Editor, build, clean } from './editor.js';
import { Career, contractsFor, tally, LOOKS } from './career.js';
for (const p of PAINTS) if (typeof p[5] === 'number') LOOKS.push([p[0], p[5]]);

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const store = { get(k, d) { try { const v = localStorage.getItem('dustline.trials.' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('dustline.trials.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const Q = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches;
const opts = Object.assign({ quality: touch ? 'medium' : 'high', volume: 0.8, blur: true, dof: true, rumble: true, fps: false, ghost: 'rival', music: 0.6, cam: 1, units: 'km/h', bike: 'k250', free: false, stunt: true, bikePaint: 0, kitPaint: 0 }, store.get('opts', {}));
if (Q.get('q')) opts.quality = Q.get('q'); if (!TIERS[opts.quality]) opts.quality = 'high';
const tier = TIERS[opts.quality], COURSES = DEFS.map((d) => (d instanceof Course ? d : new Course(d, d.make))), RIDES = rideOrder(COURSES), EVENTS = [...LESSONS, ...GAMES];

// ------------------------------------------------------------------ renderer
const canvas = $('#view'); let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); } catch (e) { fail('This game needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration switched on.'); throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, 0.1, 9000), audio = new Audio(); audio.vol = opts.volume;
let world, field, model, rider, rag, fx, post, fire, contact, weather, ghost = null, runs = {}, scaleDyn = 1;
const maxDpr = () => Math.min(devicePixelRatio || 1, Number(Q.get('dpr')) || tier.dpr);
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(maxDpr() * scaleDyn); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); post && post.size(w, h); }
function fail(m) { $('#load').classList.add('err'); $('#loadmsg').textContent = m; }

// ------------------------------------------------------------------ state
let party = null, heat = null, ev = null, state = 'boot', course = null, sim = null, movers = null, time = 0, slow = 1, slowT = 0, flash = 0, cheer = 0, dust = 0.12, gload = 1, shake = 0, crashT = 0, accum = 0, A = null, B = null;
const run = { t: 0, faults: 0, cp: 0, count: 0, live: false, done: 0, rec: [], flips: 0, wheel: 0, booms: new Set(), hold: 0 }, inp = { thr: 0, brk: 0, lean: 0, hop: false };
const best = store.get('best', {}), career = new Career(store, best, RIDES), ghosts = {}; // best: id → {t, f, m}
const MEDALS = ['', 'Bronze', 'Silver', 'Gold', 'Platinum'], round = (v) => Math.ceil(v * 2) / 2;
const targets = (c) => { const t = runs[c.id] ? runs[c.id].t : c.end / 10; return [0, Infinity, round(t * 2), round(t * 1.4), round(t * 1.1)]; };
const medalFor = (c, t, f) => { const T = targets(c); return f === 0 && t <= T[4] ? 4 : f === 0 && t <= T[3] ? 3 : f <= 5 && t <= T[2] ? 2 : 1; };
const deals = (c) => (c.deals ||= contractsFor(c, runs[c.id], targets(c)[3], c.nr));
const tm = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
function say(t, sub = '', cls = '') { const d = document.createElement('div'); d.className = 'pop ' + cls; const b = document.createElement('b'); b.textContent = t; d.append(b); if (sub) { const s = document.createElement('span'); s.textContent = sub; d.append(s); } const f = $('#feed'); f.prepend(d); while (f.children.length > 2) f.lastChild.remove(); setTimeout(() => d.classList.add('out'), 1300); setTimeout(() => d.remove(), 1800); }

// ------------------------------------------------------------------ input
const key = {}, tch = { gas: 0, brake: 0, lean: 0, hop: false }; let padPrev = [], padOn = false, padT = 0;
function getPad() { let all = []; try { all = navigator.getGamepads ? [...navigator.getGamepads()] : []; } catch { /* blocked by the page around the game */ } const L = all.filter((g) => g && g.connected && g.buttons.length > 9), p = L.find((g) => g.mapping === 'standard') || L[0]; if (p && !padOn && (p.buttons.some((b) => b.value > 0.5) || p.axes.some((a, i) => i < 4 && Math.abs(a) > 0.6))) padUse(true); return p; }
function padUse(v) { if (padOn === v) return; padOn = v; document.body.classList.toggle('pad', v); hint(); }
function hint() { $('#hint').innerHTML = padOn ? '<i class="xb">RT</i> gas <i class="xb">LT</i> brake <i class="xb">LS</i> lean back and forward. Hold <i class="xb a">A</i> and let go to hop. <i class="xb b">B</i> back to the checkpoint.' : 'W gas, S brake, A and D lean back and forward. Hold Space and let go to hop. Backspace returns to the checkpoint.'; $('#crashkey').innerHTML = padOn ? '<i class="xb b">B</i> back to the checkpoint' : 'Backspace: back to the checkpoint'; }
function rumble(s, w, ms) { if (!padOn || !opts.rumble || state !== 'play') return; const p = getPad(), a = p && p.vibrationActuator; if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(s, 0, 1), weakMagnitude: clamp(w, 0, 1) }).catch(() => {}); }
addEventListener('gamepadconnected', (e) => { padUse(true); say('Controller connected', /xbox|xinput|045e/i.test(e.gamepad.id) ? 'Xbox controller' : 'Ready to ride'); });
addEventListener('gamepaddisconnected', () => { const was = padOn; padUse(false); if (was && state === 'play') { pause(); say('Controller disconnected', 'Reconnect it, or carry on with the keyboard'); } });
addEventListener('keydown', (e) => {
  padUse(false); if (/^(Space|Arrow|Backspace)/.test(e.code) && state === 'play') e.preventDefault(); if (e.repeat) return; key[e.code] = true;
  if (state === 'play') { if (e.code === 'Backspace') toCheckpoint(); else if (e.code === 'KeyR') restart(); else if (e.code === 'KeyB') bail(); else if (e.code === 'KeyC') nextCam(); else if (e.code === 'KeyH') document.body.classList.toggle('nohud'); else if (e.code === 'Escape' || e.code === 'KeyP') pause(); else if (crashT > 0.5 && /^(Space|Enter)$/.test(e.code)) toCheckpoint(); return; }
  if (e.code === 'Escape') { if (state === 'pause' && $('#pause').classList.contains('on')) resume(); else if (state === 'over') menu(); else if (state !== 'boot') go.back(); return; }
  const m = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code], a = document.activeElement; if (m && !(a && (a.type === 'range' || a.tagName === 'SELECT') && !(m[1] && a.type === 'range'))) { nav(...m); e.preventDefault(); }
});
addEventListener('keyup', (e) => { key[e.code] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; if (state === 'play') pause(); });
function readInput() {
  const k = (...c) => c.some((x) => key[x]); let th = k('KeyW', 'ArrowUp') ? 1 : 0, br = k('KeyS', 'ArrowDown') ? 1 : 0, ln = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0), hop = k('Space'); const p = getPad();
  if (p) { const b = p.buttons.map((q) => q.value), x = p.axes[0], hit = (i) => b[i] > 0.5 && !(padPrev[i] > 0.5); th = Math.max(th, b[7]); br = Math.max(br, b[6]); if (Math.abs(x) > 0.14) ln += (x - Math.sign(x) * 0.14) / 0.86; ln += (b[15] > 0.5 ? 1 : 0) - (b[14] > 0.5 ? 1 : 0); hop ||= b[0] > 0.5; if (state === 'play') { if (hit(1) || (crashT > 0.5 && hit(0))) { toCheckpoint(); } if (hit(8)) restart(); if (hit(2)) bail(); if (hit(3)) nextCam(); if (hit(9)) pause(); } padPrev = b; }
  if (tch.on) { th = Math.max(th, tch.gas); br = Math.max(br, tch.brake); ln += tch.lean; hop ||= tch.hop; }
  inp.thr = clamp(th, 0, 1); inp.brk = clamp(br, 0, 1); inp.lean = clamp(ln, -1, 1); inp.hop = hop;
}
/** Menus with arrows, stick or d-pad: moves to the nearest control in that direction, left and right change a setting. */
function nav(x, y) {
  const pan = $('.panel.on'); if (!pan) return; const L = [...pan.querySelectorAll('button,select,input,a')].filter((e) => e.getClientRects().length), cur = document.activeElement, i = L.indexOf(cur), set = i >= 0 && (cur.tagName === 'SELECT' || cur.type === 'range');
  if (x && set) { if (cur.tagName === 'SELECT') cur.selectedIndex = clamp(cur.selectedIndex + x, 0, cur.length - 1); else cur.value = Number(cur.value) + x * Math.max(Number(cur.step) || 1, (cur.max - cur.min) / 20); cur.dispatchEvent(new Event('change', { bubbles: true })); return; }
  if (i < 0) { (pan.querySelector('.sel') || L[0])?.focus(); return; } const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, a = c(cur); let hitE = null, bd = 1e9; for (const e of L) { if (e === cur) continue; const q = c(e), dx = q[0] - a[0], dy = q[1] - a[1], along = y ? dy * y : dx * x, off = Math.abs(y ? dx : dy); if (along < 6) continue; const d = along + off * (y ? 0.6 : 3); if (d < bd) { bd = d; hitE = e; } }
  if (hitE) { hitE.focus(); hitE.scrollIntoView({ block: 'nearest' }); }
}
function padMenu(dt) {
  const p = getPad(); if (!p) return; const b = p.buttons.map((q) => q.value), was = padPrev, hit = (i) => b[i] > 0.5 && !(was[i] > 0.5); padPrev = b; padT -= dt; const y = (b[13] > 0.5 || p.axes[1] > 0.6 ? 1 : 0) - (b[12] > 0.5 || p.axes[1] < -0.6 ? 1 : 0), x = (b[15] > 0.5 || p.axes[0] > 0.6 ? 1 : 0) - (b[14] > 0.5 || p.axes[0] < -0.6 ? 1 : 0); if (!x && !y) padT = 0;
  if ((x || y) && padT <= 0) { padT = 0.2; nav(x, x ? 0 : y); } if (hit(0)) { const a = document.activeElement; if (a && a.closest('.panel.on')) a.click(); else nav(0, 1); } if (hit(1)) { if (state === 'pause' && $('#pause').classList.contains('on')) resume(); else if (state === 'over') menu(); else go.back(); } if (hit(9)) { if (state === 'pause') resume(); else if (state === 'menu' && $('#menu').classList.contains('on')) go.ride(); }
}

// ------------------------------------------------------------------ runs
/** Everything of one place: its terrain with the courses dug in, plants, buildings and people. Only one is in memory at a time. */
const onePerLine = (L) => L.filter((c, i) => L.findIndex((q) => lineOf(q) === lineOf(c)) === i); // the others are dug when they are ridden
async function openPlace(id) {
  const P = PLACES[id], mineC = P.arena ? [] : onePerLine(COURSES.filter((c) => c.place === id)); newTurn(); if (world) { if (movers) movers.dispose(); movers = null; world.dispose(); world = null; }
  const F = await loadField(P.dir); if (field) { for (const k of Object.keys(field)) delete field[k]; Object.assign(field, F); } else field = F; $('#loadmsg').textContent = 'Digging the courses'; await new Promise((r) => setTimeout(r, 20)); carve(field, mineC);
  const w = new TrialsWorld(renderer, scene, field, tier, mineC, P); await w.load(); await w.pendingProps(); world = w; if (fx) { fx.tint = P.tint; fx.clods.material.color.set(P.clod || 0x6b3a20); } dropOld();
  if (tier.tex === '4k') { const tag = $('#tex'); let n = 0; w.streaming = true; setTimeout(() => { if (world !== w) return; tag.classList.add('on'); w.stream4k(() => { tag.textContent = `4K ground ${++n}/8`; }).then(() => setTimeout(() => tag.classList.remove('on'), 1200), () => tag.classList.remove('on')); }, 1200); }
}
let travelling = null;
async function travel(c) {
  const P = PLACES[c.place], L = $('#load'), was = state; state = 'travel'; $('#loadh').textContent = P.name; $('#loadmsg').textContent = P.about; expect(60); $('#bar').style.transform = 'scaleX(0)'; L.classList.remove('gone'); if (ghost) ghost.g.visible = false; await new Promise((r) => setTimeout(r, 420));
  course = null; await openPlace(c.place); L.dataset.p = ''; return was; // nothing is drawn until setCourse has finished with the new place
}
const bikeNow = () => BIKES.find((b) => b.id === opts.bike) || BIKES[1];
async function setCourse(c, quiet) {
  if (travelling) await travelling; if (course === c) return; let far = false, held = null; tab = c.place; if (c.place !== world.site.id) { far = true; travelling = travel(c); try { held = await travelling; } finally { travelling = null; } } const was = course; await world.adopt(c); course = c; if (!c.event) store.set('last', c.id); for (const k in world.groups) world.groups[k].visible = k === c.id; if (movers) movers.dispose(); sim = new Sim(c, bikeNow()); movers = new Movers(world, c); world.setCourse(c); movers.bind(sim); fx.clear(); if (fire) fire.clear();
  if (!was || was.time !== c.time) { await world.setTime(c.time); fx.light(world.time, world.time.fx); fx.wet = world.time.wet || 0; fx.thin = world.time.base === 'night' ? 0.25 : 0.7; weather.set(world.time); } else world.bakeStatic(); if (held && state === 'travel') state = held; if (course !== c) return;
  place(0); flags(); void quiet; if (far) { tick(1 / 60, true); C.cut = true; await new Promise((r) => setTimeout(r, 60)); $('#load').classList.add('gone'); last = performance.now(); }
}
function flags() { world.flagState(course, run.cp); $$('#cps i').forEach((e, i) => e.classList.toggle('on', i < run.cp)); }
function place(i) { crashT = 0; rag.p = null; sim.t = run.t; sim.live = false; sim.spawn(course.cps[i] || 0); accum = 0; for (let k = 0; k < 90; k++) { sim.t = run.t; sim.hold = true; sim.step({ thr: 0, brk: 0.35, lean: 0, hop: false }); } sim.hold = false; sim.live = true; sim.t = run.t; sim.bike.events.length = 0; A = B = snap(); movers.update(); C.cut = true; $('#crash').classList.remove('on'); rider.trick = null; }
async function start(c) {
  if (!career.isOpen(c, opts.free)) { nope(); return; }
  ev = heat = party = null; await setCourse(c); launch(c.name);
}
// ---- stadium cups
const teamOf = (h) => TEAMS[h[1]], nextHeat = (Cu) => Math.min(career.d.cups[Cu.id] || 0, 3) % 3;
async function startHeat(Cu, i = nextHeat(Cu)) {
  if (!opts.free && career.level < Cu.need) { nope(); return; } const h = Cu.heats[i], c = COURSES.find((q) => q.id === h[0]), G = runs[c.id]; ev = null; heat = party = null; await setCourse(c); const T = teamOf(h); await racer(h[1]);
  heat = { cup: Cu, i, h, team: T, G: G ? paced(G, h[2]) : { t: c.end / 9, rec: [] } }; launch(`${Cu.name}, ${HEAT[i]}`); say(HEAT[i], `against ${T.name}`); $('#hint').classList.remove('on'); C.arena = 1;
}
const HEAT = ['Quarter-final', 'Semi-final', 'Final'];
/** Seconds behind the rival at the player's place on the course; negative when ahead. */
function gapNow() { const L = heat.G.rec, x = B.x; if (!L.length) return 0; const n = Math.min(L.length - 1, Math.floor(run.t * 20)); if (L[n][0] < x) { let i = n; while (i < L.length - 1 && L[i][0] < x) i++; return run.t - i * 0.05; } let i = heat.k || 0; if (L[i][0] > x) i = 0; while (i < n && L[i][0] < x) i++; heat.k = Math.max(0, i - 1); return run.t - i * 0.05; }
function finishHeat() {
  const t = Math.round(run.t * 100) / 100, d = heat.G.t - t, won = d > 0, Cu = heat.cup, D = career.d.cups, had = D[Cu.id] || 0, last = heat.i === 2, cupWon = won && last, rows = []; heat.over = true;
  if (won) { if (heat.i >= had) { D[Cu.id] = heat.i + 1; rows.push([`${HEAT[heat.i]} won`, 70 + 15 * course.level]); if (last) rows.push([Cu.name, 200 + CUPS.indexOf(Cu) * 100]); } else rows.push(['Won again', 25]); } else rows.push(['Finished', 10]);
  $('#overm').textContent = cupWon ? 'Champion' : won ? 'First' : 'Second'; $('#overm').dataset.m = won ? 3 : 2; $('#overt').textContent = tm(t); $('#overf').textContent = `${heat.team.name} ${tm(heat.G.t)}`; $('#overn').textContent = run.faults ? `${run.faults} ${run.faults === 1 ? 'fall' : 'falls'}` : 'No falls'; $('#overgoal').textContent = cupWon ? `The ${Cu.name} is yours.` : won ? `${Math.abs(d).toFixed(2)} s ahead. ${teamOf(Cu.heats[heat.i + 1]).name} waits in the ${HEAT[heat.i + 1].toLowerCase()}.` : `${heat.team.name} was ${Math.abs(d).toFixed(2)} s faster.`; result(rows);
  $('#overnext').hidden = !won || last; $('#overnext').firstChild.textContent = 'Next heat'; screen(won); if (won) { cheer = 1.4; world.confetti && world.confetti(course.world(course.end + 3, 1, course.profile(course.end) - course.at[3] * 0 + 0.1)); audio.play('crowd_cheer_2', 1, 1, 0.6); }
}
function screen(won) { if (!world.screen) return; const me = ['You', tm(run.t), '#d4ff12'], G = heat && heat.G; if (!heat) { drawScreen(world, { top: 'DUSTLINE ARENA', big: 'CUP NIGHT' }); return; } const he = [heat.team.name, run.live || run.done ? tm(Math.min(run.t, G.t)) : '0:00.00', heat.team.css], first = run.done ? won : heat.lead !== false; if (run.done) { me[1] = tm(run.t); he[1] = run.t >= G.t ? tm(G.t) : 'riding'; } drawScreen(world, { top: HEAT[heat.i].toUpperCase(), rows: first ? [me, he] : [he, me] }); }
function nope() { audio.play('ui_click', 0.5, 0.6); const e = $('#dlock'); e.classList.remove('no'); void e.offsetWidth; e.classList.add('no'); }
function launch(name) {
  state = 'play'; document.body.dataset.state = 'play'; show(null); audio.start && audio.start(); $('#cname').textContent = name; bar(); document.body.classList.toggle('event', !!ev); restart(true); $('#hint').classList.add('on'); setTimeout(() => $('#hint').classList.remove('on'), 9000); canvas.focus();
}
async function startEvent(E) { const c = COURSES.find((q) => q.id === E.course); ev = E; heat = party = null; await setCourse(c); launch(E.name); }
/** One physics step of a lesson or game: hands the state to its rule and books the result. */
function eventStep() {
  const b = sim.bike, q = run.st; if (run.done || run.evEnd) return; const p = crashT && rag.p ? rag.p.hips : null, v = p ? rag.vel() : null, r = ev.tick({ x: B.x, y: B.y, vx: b.vx, b, st: q, c: course, t: run.t, h: H, crash: crashT, body: p ? course.local(p.x, p.z)[0] : 0, still: v ? Math.hypot(v.x, v.y, v.z) < 0.7 : false });
  if (r) { run.evEnd = r; run.evT = 0; }
}
function eventEnd() {
  const r = run.evEnd; if (!r.ok) { say(ev.type === 'lesson' ? 'Once more' : 'No score', r.text || ''); restart(); return; }
  if (ev.type === 'lesson') { const i = LESSONS.indexOf(ev), first = !career.d.school[ev.id]; career.d.school[ev.id] = 1; const news = career.give(first ? 40 : 0, RIDES); say('Lesson done', first ? '+40 XP' + (news.length ? '. ' + news.join('. ') : '') : '', 'hot'); audio.play('trick_ding', 0.8); if (i < LESSONS.length - 1) { ev = LESSONS[i + 1]; $('#cname').textContent = ev.name; run.evEnd = null; run.cp = ev.cp; run.base = ev.cp; if (B.x < course.cps[ev.cp] - 2 || crashT) restart(); else { run.st = tally(); flags(); } brief(); return; } state = 'over'; document.body.dataset.state = 'over'; $('#overm').textContent = 'Graduated'; $('#overm').dataset.m = 3; $('#overt').textContent = ''; $('#overf').textContent = 'All eight lessons done'; $('#overn').textContent = ''; $('#overgoal').textContent = 'You know everything the hard courses will ask for.'; result([]); $('#overnext').hidden = true; show('over'); return; }
  const v = r.score, o = career.d.games[ev.id] || 0, m = medalOf(ev, v), was = medalOf(ev, o), rows = []; if (v > o) career.d.games[ev.id] = v; if (m > was) rows.push([`${MEDALS[m]} in ${ev.name}`, 60 * (m - was)]); else rows.push(['Played', 10]);
  state = 'over'; document.body.dataset.state = 'over'; $('#overm').textContent = showScore(ev, v); $('#overm').dataset.m = m; $('#overt').textContent = ''; $('#overf').textContent = m ? MEDALS[m] : 'No medal yet'; $('#overn').textContent = v > o ? 'New best' : `Best ${showScore(ev, o)}`; $('#overgoal').textContent = m < 4 ? `${MEDALS[m + 1]}: ${showScore(ev, ev.goals[m])}` : ''; result(rows); $('#overnext').hidden = true; show('over'); if (m > was) { cheer = 1; audio.play('crowd_cheer_1', 1); }
}
function brief() { const h = $('#hint'); h.textContent = ev.type === 'lesson' ? ev.text : ev.about; h.classList.add('on'); clearTimeout(brief.t); if (ev.type !== 'lesson') brief.t = setTimeout(() => { h.classList.remove('on'); hint(); }, 7000); }
function restart(first) { const base = ev ? ev.cp : 0; Object.assign(run, { base, evEnd: null, evT: 0, t: 0, faults: 0, cp: base, count: ev && !first ? 0.9 : first ? 2.6 : 1.5, live: false, done: 0, boom: false, rec: [], flips: 0, wheel: 0, hold: 0 }); run.booms.clear(); slow = 1; slowT = 0; place(base); flags(); if (ev) brief(); C.intro = first ? 1 : 0; fx.clear(); hud(true); run.st = tally(); if (heat) Object.assign(heat, { over: false, t2: 0, k: 0, lead: undefined }); if (sim.k !== bikeNow()) swapBike(); }
function swapBike() { sim = new Sim(course, bikeNow()); movers.bind(sim); place(run.cp || 0); }
function toCheckpoint() { if (state !== 'play' || run.done || !run.live) return; if (ev) { restart(); return; } run.faults++; run.booms.clear(); place(run.cp); slowT = 0; hud(true); }
function pause() { if (state !== 'play') return; state = 'pause'; document.body.dataset.state = 'pause'; show('pause'); audio.volume(opts.volume * 0.25); $('#pname').textContent = course.name; }
function resume() { state = 'play'; document.body.dataset.state = 'play'; show(null); audio.volume(opts.volume); canvas.focus(); }
function menu() { if (party) { party = null; applyPaint(); } if (editor) editor.leave(); state = 'menu'; ev = heat = null; document.body.dataset.state = 'menu'; Object.assign(run, { t: 0, faults: 0, cp: 0, live: false, done: 0 }); place(0); flags(); list(); show('menu'); audio.volume(opts.volume); C.fly = 0; $('#count').className = ''; }
function show(id) { $$('.panel').forEach((p) => p.classList.toggle('on', p.id === id)); if (id && padOn) setTimeout(() => { const a = document.activeElement; if (!a || !a.closest('.panel.on')) nav(0, 1); }, 30); }
/** Result screen: what earned experience, the level bar, what it opened. */
function result(rows) {
  const box = $('#overxp'); box.innerHTML = ''; let n = 0; for (const [a, x] of rows) { n += x; const li = document.createElement('li'), s = document.createElement('span'), b = document.createElement('b'); s.textContent = a; b.textContent = `+${x} XP`; li.append(s, b); box.append(li); }
  const news = career.give(n, RIDES), L = career.bar; $('#overlvl').textContent = `Level ${L.n}`; $('#overbar').style.transform = `scaleX(${L.have / L.need})`; $('#overneed').textContent = `${L.need - L.have} XP to level ${L.n + 1}`; $('#overnews').textContent = news.length ? news.join('. ') + '.' : '';
}
// ---- the track editor and the riders' own tracks
let editor = null, pickM = null; const myTracks = () => (editor ? editor.list : (store.get('tracks', []) || []).map(clean).filter(Boolean));
let showing = Promise.resolve(); const edit = { s: 0, on: 0 };
function editTrack(t) {
  editor ||= new Editor($('#edit'), { store, look: (s) => { edit.s = s; }, leave: () => { pickM = editor.t.id; tab = 'mine'; menu(); }, ride: (T, c) => rideMine(T, c), show: (c) => { showing = showing.catch(() => 0).then(async () => { if (state !== 'edit' || editor.c !== c || course === c) return; await setCourse(c); $('#load').classList.add('gone'); }); } });
  state = 'edit'; document.body.dataset.state = 'edit'; ev = heat = party = null; show('edit'); if (t) editor.t = editor.list.find((q) => q.id === t.id) || editor.t; C.cut = true; editor.enter();
}
async function rideMine(t, c = build(t)) { if (editor) editor.leave(); ev = heat = party = null; pickM = t.id; tab = 'mine'; await showing.catch(() => 0); await setCourse(c); launch(t.name || 'Track'); }
function finishMine() {
  const t = Math.round(run.t * 100) / 100, o = best[course.id], nb = !o || run.faults < o.f || (run.faults === o.f && t < o.t); if (nb) { best[course.id] = { t, f: run.faults, m: 1 }; ghosts[course.id] = { t, rec: run.rec.slice(0, 6000) }; store.set('best', best); }
  $('#overm').textContent = 'Finished'; $('#overm').dataset.m = 0; $('#overt').textContent = tm(t); $('#overf').textContent = faultText(run.faults); $('#overn').textContent = nb ? (o ? 'New best run' : 'First finish') : `Best ${tm(o.t)}, ${faultText(o.f).toLowerCase()}`; $('#overgoal').textContent = ''; result([['Rode your own track', 10]]); $('#overnext').hidden = false; $('#overnext').firstChild.textContent = 'Back to the editor';
}
const faultText = (f) => (f === 0 ? 'No faults' : f === 1 ? '1 fault' : f + ' faults');
// ---- party: two to four riders share the bike, one after the other
async function startParty() {
  const N = $$('#party input[type=text]').map((e) => e.value.trim().slice(0, 14)).filter(Boolean); if (N.length < 2) { $('#pmsg').textContent = 'Fill in at least two names.'; return; } store.set('party', N); const r = Number($('#prounds').value), pl = $('#pplace').value, L = (pl === 'arena' ? COURSES.filter((c) => c.place === 'arena') : RIDES.filter((c) => (pl === 'all' || c.place === pl) && c.level <= Number($('#plevel').value))).slice(); const pickL = []; while (pickL.length < r && L.length) pickL.push(L.splice(Math.floor(Math.random() * L.length), 1)[0]);
  pickL.sort((a, b) => a.level - b.level || (a.place < b.place ? -1 : 1)); if (!pickL.length) { $('#pmsg').textContent = 'No course there is that easy. Allow harder ones.'; return; } party = { N, L: pickL, r: 0, i: 0, pts: N.map(() => 0), res: [] }; partyTurn();
}
async function partyTurn() { const P = party, c = P.L[P.r], n = P.N[(P.i + P.r) % P.N.length]; ev = heat = null; await setCourse(c); if (party !== P) return; const k = 8, a = [0, 3, 1, 5][(P.i + P.r) % P.N.length] % k; for (const q of ['bike', 'kit']) wear(paint[q], PAINTS[a]); launch(`${n}, round ${P.r + 1} of ${P.L.length}`); say(n, c.name); }
function finishParty() {
  const P = party, t = Math.round(run.t * 100) / 100, me = (P.i + P.r) % P.N.length; P.res.push({ n: me, t, f: run.faults }); P.i++; const all = P.i === P.N.length, S = [...P.res].sort((a, b) => a.f - b.f || a.t - b.t); if (all) S.forEach((q, i) => { P.pts[q.n] += P.N.length - i; }); const last = all && P.r === P.L.length - 1, T = P.N.map((n, i) => ({ n, p: P.pts[i] })).sort((a, b) => b.p - a.p), tie = last && T[0].p === T[1].p;
  $('#overm').textContent = last ? (tie ? 'A draw' : `${T[0].n} wins`) : P.N[me]; $('#overm').dataset.m = last ? 3 : 0; $('#overt').textContent = tm(t); $('#overf').textContent = faultText(run.faults); $('#overn').textContent = last ? '' : all ? `Round ${P.r + 1} is over` : `${P.i} of ${P.N.length} have ridden`; $('#overgoal').textContent = 'Fewest faults first, then the fastest time.';
  const rows = last || all ? T.map((q) => { const r = S.find((s) => P.N[s.n] === q.n); return [`${q.n}: ${tm(r.t)}, ${faultText(r.f).toLowerCase()}`, `${q.p} ${q.p === 1 ? 'point' : 'points'}`]; }) : S.map((q) => [P.N[q.n], `${tm(q.t)}, ${faultText(q.f).toLowerCase()}`]); result([]); const box = $('#overxp'); for (const [a, b] of rows) { const li = el('li'); li.append(el('span', '', a), el('b', '', b)); box.append(li); } $('#overnext').hidden = last; if (all && !last) { P.r++; P.i = 0; P.res = []; } if (!last) $('#overnext').firstChild.textContent = `${P.N[(P.i + P.r) % P.N.length]} rides next`; $('#overre').hidden = true; if (last) P.end = true;
}
function finish() {
  run.done = 0.001; const t = Math.round(run.t * 100) / 100, m = medalFor(course, t, run.faults), o = best[course.id], nb = !o || run.faults < o.f || (run.faults === o.f && t < o.t); cheer = 1; slowT = 1.1; audio.play('crowd_cheer_1', 1); audio.play('trick_ding', 0.7); audio.play('land_thud_3', 0.8, 0.5);
  for (const q of [-2.4, 3.6]) boomAt(course.end + 0.6, q, 0.8); $('#overre').hidden = false; if (heat) { finishHeat(); return; } if (party) { finishParty(); return; } if (course.custom) { finishMine(); return; }
  if (nb) { best[course.id] = { t, f: run.faults, m: Math.max(m, o ? o.m : 0) }; const g = run.rec.slice(0, 6000); ghosts[course.id] = { t, rec: g }; store.set('ghost.' + course.id, ghosts[course.id]); } else if (m > o.m) o.m = m; store.set('best', best);
  const T = targets(course), rv = runs[course.id]; $('#overm').textContent = MEDALS[m]; $('#overm').dataset.m = m; $('#overt').textContent = tm(t); $('#overf').textContent = run.faults === 0 ? 'No faults' : run.faults === 1 ? '1 fault' : run.faults + ' faults'; $('#overn').textContent = nb ? (o ? 'New best run' : 'First finish') : `Best ${tm(o.t)}, ${o.f} faults`;
  $('#overgoal').textContent = m === 4 ? (rv ? (t < rv.t ? `You beat Vanta by ${(rv.t - t).toFixed(2)} s.` : `Vanta is still ${(t - rv.t).toFixed(2)} s ahead.`) : '') : `${MEDALS[m + 1]}: ${m === 1 ? 'at most 5 faults' : 'no faults'}, under ${tm(T[m + 1])}`;
  result(career.book(course, { ...run.st, t, f: run.faults, bike: sim.k.id }, o ? o.m : 0, best[course.id].m, deals(course)));
  const i = RIDES.indexOf(course); $('#overnext').hidden = i === RIDES.length - 1; if (i < RIDES.length - 1) $('#overnext').firstChild.textContent = 'Next: ' + RIDES[i + 1].name;
}

// ------------------------------------------------------------------ simulation
/** Sideways place of the bike on the ribbon of a loop, which slips across as it climbs. */
function lateral(x, y, down) {
  for (const l of course.loops) { const dx = x - l.x, dy = y - l.y - l.R; if (dx < -10 || dx > l.R + 10) continue; if (dx > l.R + 0.4 || (down && dx > 0 && dy < 0)) return -LOOP * (1 - smooth(2, l.R + 7, dx)); if (down) return LOOP * (1 - (Math.PI * 2 + Math.atan2(dx, -dy)) / Math.PI) ; if (dx < 0 && dy < 0) return LOOP * smooth(-9, -1.5, dx); return LOOP * (1 - clamp(Math.atan2(dx, -dy), 0, Math.PI) / Math.PI); } return 0;
}
function snap() { const b = sim.bike, p = b.b.getPosition(), a = b.b.getAngle(); return { x: p.x, y: p.y, a, cF: b.F.c, cR: b.R.c, sF: a - b.F.b.getAngle(), sR: a - b.R.b.getAngle(), q: lateral(p.x - Math.sin(a) * 0.35, p.y + Math.cos(a) * 0.35, b.down) }; }
const mixS = (a, b, t) => { const o = {}; for (const k in a) o[k] = lerp(a[k], b[k], t); return o; };
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), XA = V(1, 0, 0), YA = V(0, 1, 0);
function pose(s) { return { origin: V(...course.world(s.x, s.q, s.y)), q: _qa.setFromAxisAngle(YA, course.at[2]).clone().multiply(_qb.setFromAxisAngle(XA, -s.a)), cF: s.cF, cR: s.cR, sF: s.sF, sR: s.sR }; }
const fwd = () => V(Math.sin(course.at[2]), 0, Math.cos(course.at[2])), vel3 = (x, y) => fwd().multiplyScalar(x).add(V(0, y, 0)), wp = (p, q) => course.world(p[0], q, p[1]);
function simulate(dt) {
  accum = Math.min(accum + dt, 0.06); const b = sim.bike, I = run.done ? { thr: 0, brk: 0.55, lean: 0, hop: false } : run.live ? inp : { thr: 0, brk: 0.35, lean: inp.lean * 0.4, hop: false };
  while (accum >= H) {
    accum -= H; A = B; if (state === 'play' && !run.live) sim.t = 0; sim.step(I); B = snap(); if (run.live && !run.done && run.st) { const q = run.st; if (!b.ground()) q.air += H; if (I.brk > 0.1) q.brk += H; if (b.wheelie > q.wheel) q.wheel = b.wheelie; } if (run.live && !run.done) { run.t += H; while (run.rec.length * 0.05 <= run.t && run.rec.length < 6000) run.rec.push([B.x, B.y, B.a, b.F.c, b.R.c, b.lean, b.cr, b.thr].map((v) => Math.round(v * 1000) / 1000)); }
    for (const e of b.events) event(e); b.events.length = 0; if (crashT) return;
    if (run.live && !run.done) { if (B.x >= course.end && !ev) finish(); const n = course.cps[run.cp + 1]; if (ev) eventStep(); else if (n !== undefined && B.x > n) { run.cp++; flags(); say('Checkpoint', `${run.cp} of ${course.cps.length - 1}`, 'quiet'); audio.play('trick_ding', 0.55); cheer = Math.max(cheer, 0.5); rumble(0.1, 0.4, 90); } }
    run.wheel = b.wheelie || (run.wheel > 12 ? (say('Wheelie', run.wheel.toFixed(0) + ' m', 'hot'), 0) : 0);
  }
  for (const d of course.deco) if (d.t === 'boom' && !run.booms.has(d) && B.x > d.x - 1 && B.x < d.x + 8 && run.live) { run.booms.add(d); for (const q of [-2.9, 3.2]) boomAt(d.x, q, d.k || 1); }
}
function boomAt(s, q, k, y) { const p = course.world(s, q); p[1] = y === undefined ? field.terrain(p[0], p[2]) : course.at[3] + y - 0.4; fire.boom(p, k); audio.play('crash_1', 0.35 * k, 0.45, 0.02); audio.play('land_thud_3', 0.9 * k, 0.42, 0.02); for (let i = 0; i < 9; i++) { const g = 0.13 + Math.random() * 0.1; fx.puff(p[0] + Math.random() - 0.5, p[1] + 1 + i * 0.35, p[2] + Math.random() - 0.5, Math.random() - 0.5, 2.5 + Math.random() * 2.5, Math.random() - 0.5, 2 + Math.random() * 1.8, 1.3, 1.1 + Math.random(), 0.7, [g, g * 0.93, g * 0.88], p[1], 0.5); } flash = Math.max(flash, 0.12 * k); shake = Math.max(shake, 0.12 * k); rumble(0.6, 0.3, 200); }
function event(e) {
  const b = sim.bike; if (e.e === 'land') {
    const k = clamp(e.v / 11, 0, 1), P = b.R.p || b.F.p; audio.play(`land_thud_${1 + (Math.random() * 3 | 0)}`, 0.15 + k * 0.85, 0.92 + Math.random() * 0.16); shake = Math.max(shake, k * 0.16); rumble(k * 1.1, k * 0.6, 90 + k * 200); if (P && e.v > 2 && (b.R.on ? b.R : b.F).surf < 2) { const w = wp(P, B.q); fx.burst(w, vel3(b.vx, b.vy).toArray(), k * 0.9); }
    const n = Math.floor((Math.abs(e.turn) + 0.9) / (Math.PI * 2)); if (run.st && !run.done) { run.st.land = B.x; run.st.turn = e.turn; run.st.miss = Math.abs(Math.atan2(Math.sin(B.a - course.slopeAt(B.x)), Math.cos(B.a - course.slopeAt(B.x)))); } if (run.st && !run.done) run.st.big = Math.max(run.st.big, e.air); if (n > 0 && !run.done) { run.flips += n; if (run.st) run.st.turn = e.turn; if (run.st) run.st[e.turn > 0 ? 'back' : 'front'] += n; say((n > 1 ? { 2: 'Double ', 3: 'Triple ' }[n] || n + '× ' : '') + (e.turn > 0 ? 'backflip' : 'front flip'), `${e.air.toFixed(1)} s in the air`, 'hot'); cheer = 1; audio.play('crowd_cheer_2', 0.8, 1, 1); } else if (e.air > 1.35 && !run.done) { say('Big air', e.air.toFixed(1) + ' s'); cheer = Math.max(cheer, 0.7); }
  } else if (e.e === 'blast') { for (const q of [-1.5, 1.6]) boomAt(e.x, q, 0.9, e.y); }
  else if (e.e === 'crack' || e.e === 'drop') { audio.play('crash_2', 0.5, e.e === 'drop' ? 0.6 : 1.1, 0.05); const p = course.world(e.x, 0, e.y); fx.burst(p, [0, 0, 0], 0.35); }
  else if (e.e === 'hop') { if (run.st) run.st.hops++; audio.play('land_thud_2', 0.18, 1.5); } else if (e.e === 'loop') { cheer = 1; audio.play('crowd_cheer_1', 0.6, 1, 2); say('Loop', '', 'hot'); }
  else if (e.e === 'crash') wreck(e.why);
}
/** The rider comes off. kick: extra velocity along the course and up. */
function wreck(why, kick = null, spin = 0) {
  { const b = sim.bike, e = { why }; b.crashed = true;
    crashT = 0.001; const s = pose(B), v = vel3((b.vx || 0) + (kick ? kick[0] : 0), (b.vy || 0) + (kick ? kick[1] : 0)); present(s, riderState(0.001), 0.001); shake = 0.4; slowT = 0.45; rumble(1, 0.8, 450); audio.play('crash_1', 1); audio.play('land_thud_3', 0.9); audio.play('crowd_cheer_2', 0.35, 0.8, 1);
    if (rider.ok) rag.start(rider, { pos: s.origin.clone().add(V(0, 0.55, 0).applyQuaternion(s.q)), q: s.q }, v, b.b.getAngularVelocity() + spin, V(1, 0, 0).applyQuaternion(s.q)); $('#crashwhy').textContent = e.why; if (!run.done && !(ev && ev.bail)) $('#crash').classList.add('on');
    if (e.why === 'Head first') { const w = course.world(B.x, B.q, B.y); w[1] = field.height(w[0], w[2], w[1] + 0.5); fx.burst(w, v.toArray(), 0.6, 0.5); }
  }
}

/** Jump off on purpose. Costs what a crash costs, unless the game played is about flying. */
function bail() { if (state !== 'play' || !run.live || crashT || run.done) return; const v = Math.max(0, sim.bike.vx || 0); wreck('Bailed out', [1.5 + v * 0.12, 4.2 + v * 0.1], -2); }
/** A bang after the line: the finish is never the end of the show. */
function stunt() { run.boom = true; if (!opts.stunt || crashT) return; for (const q of [-0.7, 0.8]) boomAt(B.x + 0.4, q, 1.1, B.y); shake = 0.5; cheer = 1; wreck('Finish', [1 + Math.random() * 3, 7 + Math.random() * 4], (Math.random() - 0.3) * 9); }

// ------------------------------------------------------------------ drawing the bike and rider
TRICKS.trials = { hip: [0, 1.16, -0.34], lean: 0.8, curl: 0.42, knee: 0.45 }; TRICKS.trials2 = { hip: [0, 1.16, -0.34], lean: 0.8, curl: 0.42, knee: 0.45 };
function setStance(T, l, c) { const S = stance(l, c); T.hip[0] = 0; T.hip[1] = S.hip[1]; T.hip[2] = S.hip[0]; T.lean = S.lean; T.curl = S.curl; T.knee = S.knee; }
/** What the body does on its own: gives on landings, stretches for the ground, keeps the eyes level, balances, breathes. */
const body = { y: 0, v: 0, eye: 0, bal: 0, air: 0, joy: 0 };
function alive(T, dt) {
  const b = sim.bike, gr = b.ground(), h = Math.min(dt, 0.033), hit = gr && body.air > 0.15 ? clamp(body.air * 1.5, 0, 1.6) : 0; body.v -= hit * 1.5; body.air = gr ? 0 : body.air + dt; body.v += (-190 * body.y - 17 * body.v) * h; body.y = clamp(body.y + body.v * h, -0.13, 0.09);
  const reach = !gr && body.air > 0.3 ? smooth(1.6, 0.5, (B.y || 0) - course.top(B.x, B.y + 0.6)) * 0.045 : 0; T.hip[1] += body.y + reach; T.lean -= body.y * 1.4; T.curl += Math.max(0, -body.y) * 1.2;
  const a = Math.atan2(Math.sin(B.a), Math.cos(B.a)); body.eye = damp(body.eye, clamp(a * 0.6, -0.45, 0.6), 7, dt); const slow = run.live && !run.done && gr ? smooth(1.0, 0.2, Math.abs(b.speed())) : 0; body.bal = damp(body.bal, slow, 4, dt); T.roll = Math.sin(time * 2.3) * 0.07 * body.bal + Math.sin(time * 3.7) * 0.03 * body.bal; T.hip[0] = Math.sin(time * 2.3 + 0.5) * 0.03 * body.bal; T.hip[1] += Math.sin(time * 1.7) * 0.004;
  const joy = run.done > 0.05 && !crashT && gr ? 1 : 0; body.joy = damp(body.joy, joy, 5, dt); if (joy) { T.hR = [-0.42, 2.12 + Math.sin(time * 9) * 0.06, 0.12]; T.lean -= 0.45 * body.joy; T.hip[1] += 0.03 * body.joy; } else delete T.hR;
}
function riderState(dt) {
  const b = sim.bike, idle = state === 'menu' || (!run.live && !run.count && !run.done); setStance(TRICKS.trials, b.lean, b.cr); if (!idle) alive(TRICKS.trials, dt); gload = damp(gload, b.ground() ? clamp((b.F.c + b.R.c) / 0.195, 0.4, 3) : 0.35, 20, dt);
  return { speed: Math.abs(b.speed()), thr: b.thr, brake: inp.brk, clutch: Math.abs(b.speed()) < 1.4 ? 1 : 0, lean: 0, air: !b.ground() && b.air > 0.1, trick: idle ? null : 'trials', amt: idle ? 0 : 1, preload: false, steer: idle ? 0 : Math.sin(time * 2.3 + 1.1) * 0.10 * body.bal, roll: 0, gload, rough: false, rpm: b.rpm, dust, poseLock: idle ? 'idle' : null, look: (b.ground() ? 0 : 0.08) + (idle ? 0 : body.eye) };
}
function visAt(p) { if (world.time.base === 'night') return 1; const t = U.uAO.value.image, N = t.width, i = clamp(Math.round((p.x / 1024 + 0.5) * N), 0, N - 1), j = clamp(Math.round((p.z / 1024 + 0.5) * N), 0, N - 1), o = (j * N + i) * 4; return (world.time.base === 'golden' ? t.data[o + 1] : t.data[o + 2]) / 255; }
function present(s, r, dt) {
  model.update({ q: s.q, origin: s.origin, cF: s.cF, cR: s.cR, steer: s.st || 0, spinF: s.sF, spinR: s.sR, brake: r.brake, clutch: r.clutch || 0, rpm: r.rpm, dust: r.dust }, dt); dirtU.uSunVis.value = damp(dirtU.uSunVis.value, visAt(s.origin), 14, dt);
  if (rider.ok) { if (r.rag) rider.ragdoll(r.rag); else rider.update({ ...r, bike: model, q: s.q, origin: s.origin, dt }); }
}

/** Second riders: see-through ones to chase on a course, solid ones in the other lane of the stadium. */
const racers = {}; function racer(i) { return (racers[i] ||= (async () => { const g = new THREE.Group(); g.visible = false; scene.add(g); const m = new BikeModel(g, tier, TEAMS[i]), r = new Rider(g, tier, TEAMS[i], m.dirt); await m.load(); outfit(m).wear(TEAMS[i].name === 'Vanta' ? 'v450' : 'k250'); await r.load(); const M = new Set(); g.traverse((o) => { if (o.isMesh) for (const q of [o.material].flat()) M.add(q); }); const o = { g, m, r, sF: 0, M: [...M].map((q) => [q, q.opacity]), thin: false }; racers[i].o = o; return o; })()); }
function thin(o, v) { if (o.thin === v) return; o.thin = v; for (const [q, a] of o.M) { q.alphaHash = v; q.opacity = a * (v ? 0.5 : 1); q.needsUpdate = true; } o.g.traverse((e) => { if (e.isMesh) e.castShadow = !v; }); }
async function loadGhost() { ghost = await racer(0); }
const mine = (c) => (ghosts[c.id] ||= store.get('ghost.' + c.id, null));
function drawGhost(dt) {
  const who = heat ? racers[heat.h[1]] && racers[heat.h[1]].o : ghost; for (const k in racers) if (racers[k].o && racers[k].o !== who) racers[k].o.g.visible = false; if (!who) return;
  const G = heat ? heat.G : opts.ghost === 'mine' ? mine(course) : opts.ghost === 'rival' ? runs[course.id] : null, on = G && G.rec.length && (heat ? true : state === 'play' && run.live && !run.done && run.t < G.rec.length * 0.05); who.g.visible = !!on; if (!on) return; thin(who, !heat); follow(who, G, dt, heat ? LANE : 0); }
function follow(ghost, G, dt, side) {
  if (heat && heat.over && state !== 'pause') heat.t2 = (heat.t2 || run.t) + dt; const T = heat ? (heat.over ? heat.t2 : run.live ? run.t : 0) : run.t, u = Math.min(T * 20, G.rec.length - 1), i = Math.min(G.rec.length - 1, Math.floor(u)), a = G.rec[i], b = G.rec[Math.min(G.rec.length - 1, i + 1)], t = Math.abs(a[0] - b[0]) > 3 ? 0 : u - i, w = a.map((v, k) => lerp(v, b[k], t)); let down = false; for (const l of course.loops) for (let k = Math.max(0, i - 160); k <= i; k++) { const r = G.rec[k], dx = r[0] - l.x, dy = r[1] + 0.6 * Math.cos(r[2]) - l.y - l.R; if (dx < 0 && dy > 0 && Math.hypot(dx, dy) < l.R) down = true; if (down && dx > l.R + 1.2) down = false; }
  ghost.sF += (b[0] - a[0]) * 20 / 0.335 * dt; const s = pose({ x: w[0], y: w[1], a: w[2], cF: w[3], cR: w[4], sF: ghost.sF, sR: ghost.sF, q: lateral(w[0] - Math.sin(w[2]) * 0.35, w[1] + Math.cos(w[2]) * 0.35, down) + side }); setStance(TRICKS.trials2, w[5], w[6]);
  ghost.m.update({ q: s.q, origin: s.origin, cF: s.cF, cR: s.cR, steer: 0, spinF: s.sF, spinR: s.sR, brake: 0, clutch: 0, rpm: 5000, dust: 0.2 }, dt); ghost.m.dirt && ghost.m.dirt.uSunVis && (ghost.m.dirt.uSunVis.value = visAt(s.origin)); if (ghost.r.ok) ghost.r.update({ speed: T > 0 ? 6 : 0, thr: w[7], brake: 0, clutch: 0, lean: 0, air: false, trick: 'trials2', amt: T > 0 || !heat ? 1 : 0, poseLock: T > 0 || !heat ? null : 'idle', steer: 0, roll: 0, gload: 1, rpm: 5000, dust: 0.2, look: 0, bike: ghost.m, q: s.q, origin: s.origin, dt });
}

// ------------------------------------------------------------------ camera
const C = { s: 0, y: 0, q: 0, d: 13, yaw: 0.2, h: 0.05, cut: true, intro: 0, fly: 0, pos: V(), at: V() }, CAMS = ['Close', 'Standard', 'Wide'];
function nextCam() { opts.cam = (opts.cam + 1) % 3; store.set('opts', opts); say(CAMS[opts.cam] + ' camera', '', 'quiet'); }
/** How each stretch of a course wants to be seen, worked out once from its shape: wide over the big gaps, back for tall set pieces, low on climbs, and a new angle after every checkpoint. */
function shots(c) {
  if (c.shots) return c.shots; const N = Math.ceil(c.end / 2) + 12, d = new Float32Array(N), y = new Float32Array(N), h = new Float32Array(N), T = (s) => c.top(clamp(s, 0, c.end + 8)), ang = [0.22, 0.38, 0.12, 0.30, 0.44, 0.17];
  for (let i = 0; i < N; i++) {
    const s = i * 2; let lo = 1e9, hi = -1e9; for (let u = -4; u <= 14; u += 1) { const t = T(s + u) - (c.slope || 0) * u; lo = Math.min(lo, t); hi = Math.max(hi, t); } d[i] = clamp((hi - lo - 2.2) * 0.55, 0, 4.2);
    for (const k of c.kill) { const w = k[1] - k[0]; if (w > 5 && w < 40) d[i] = Math.max(d[i], clamp(w * 0.30, 1.4, 4.6) * smooth(16, 5, Math.max(k[0] - s, s - k[1], 0))); }
    const g = (T(s + 7) - T(s - 1)) / 8; h[i] = clamp(0.055 - g * 0.10, 0.008, 0.13); let n = 0; for (let k = 1; k < c.cps.length; k++) if (s > c.cps[k] - 3) n = k; y[i] = ang[(n + c.id.length) % ang.length];
  }
  const soft = (a, r) => a.map((_, i) => { let t = 0, w = 0; for (let k = -r; k <= r; k++) { const e = 1 - Math.abs(k) / (r + 1), j = clamp(i + k, 0, N - 1); t += a[j] * e; w += e; } return t / w; }); return (c.shots = { d: soft(d, 4), y: soft(y, 5), h: soft(h, 5), N });
}
const shotAt = (F, k, s) => { const u = clamp(s / 2, 0, F.N - 1.001), i = Math.floor(u); return lerp(F[k][i], F[k][i + 1], u - i); };
function camera(dt, s, body) {
  const W = (a, q, y) => V(...course.world(a, q, y)), X = body ? body : null, [bs, bq] = X ? course.local(X.x, X.z) : [s.x, s.q], by = X ? X.y - course.at[3] : s.y + 0.95, vx = crashT ? 0 : sim.bike.vx || 0, sp = Math.abs(vx); let pos, at, fov = 36;
  if (state === 'edit') { edit.x = C.cut ? edit.s : damp(edit.x, edit.s, 5, dt); const g = clamp(edit.x, 0, course.end), y = course.profile(g), w = Math.sin(time * 0.12) * 1.6, d = 17; post.focus(d, 9, 0); pos = W(edit.x - 5 + w, -d, y + 5.6); at = W(edit.x, 0.6, y - 2.6); fov = 42; }
  else if (state === 'menu') { // along the course from the finish to the start, then around the bike
    C.fly += dt; const T = 3.2, u = clamp(C.fly / T, 0, 1), e = smooth(0, 1, u), a = lerp(16, 0, e), gy = course.profile(clamp(a, 0, course.end)), w = smooth(0.25, 1, u), z = time * 0.10, wide = cam.aspect > 1.1 ? 1 : 0;
    const p0 = W(a + 3, -15.5, Math.max(gy, course.slope * a) + 4.6), l0 = W(a - 4, 1.5, gy + 1.3), p1 = W(1.9 + Math.sin(z) * 0.8, -5.6, 1.35 + Math.sin(z * 0.7) * 0.2), l1 = W(0.05, 0, 0.72); pos = p0.lerp(p1, w); at = l0.lerp(l1, w); fov = lerp(44, 40, w); post.focus(pos.distanceTo(W(0, 0, 0.9)), 2.2, w > 0.9 && tier.fine ? 1.4 : 0); C.cut ||= C.fly < dt * 2;
    const show = damp(C.show || 0, $('#garage').classList.contains('on') ? 1 : 0, 4, dt); C.show = show; if (show > 0.002) { const e = smooth(0, 1, show), y = 0.40 + Math.sin(time * 0.35) * 0.38, D = wide ? 4.5 : 6.2, o = wide ? 1.05 : 0; pos.lerp(W(Math.sin(y) * D - Math.cos(y) * o, -Math.cos(y) * D - Math.sin(y) * o, 1.25), e); at.lerp(W(-Math.cos(y) * o, -Math.sin(y) * o, 0.82), e); if (show > 0.5) post.focus(pos.distanceTo(W(0, 0, 0.8)), 3.4, tier.fine ? 1.6 : 0); }
  } else {
    const zoom = [0.78, 1, 1.3][opts.cam] * (cam.aspect < 1 ? 1.35 : 1); const F = shots(course); let d = 10.3 + sp * 0.25 + clamp(sim.bike.air - 0.2, 0, 1.2) * 1.8 + shotAt(F, 'd', bs + 2), fy = by, ahead = crashT || run.done ? 0 : clamp((course.top(bs + clamp(vx * 0.55, -2, 8), by + 3) - course.top(bs, by + 1)) * 0.30, -1.6, 1.4), fs; C.look = damp(C.look || 0, clamp(vx * 0.24, -1.5, 3.4), C.cut ? 1e3 : 3.2, dt); C.up = damp(C.up || 0, ahead, C.cut ? 1e3 : 2.6, dt); fs = bs + C.look + 1.5; fy += C.up;
    for (const l of course.loops) { const w = smooth(l.R + 13, l.R + 4, Math.abs(bs - l.x)); d = lerp(d, l.R * 2 + 9.5, w); fy = lerp(fy, l.y + l.R + 0.2, w * 0.72); fs = lerp(fs, l.x, w * 0.6); }
    if (crashT) d = Math.min(d, 9.5); if (run.done) d = lerp(d, 7.5, smooth(0, 2, run.done)); d *= zoom; const k = C.cut ? 1e3 : 1; C.s = damp(C.s, fs, 7 * k, dt); if (Math.abs(C.s - fs) > 5) C.s = fs + Math.sign(C.s - fs) * 5; C.y = damp(C.y, fy, 5 * k, dt); C.y = clamp(C.y, fy - 2.4, fy + 2.4); C.q = damp(C.q, bq * 0.5, 4 * k, dt); C.d = damp(C.d, d, 1.8 * k, dt);
    const yaw = shotAt(F, 'y', C.s) + (run.done ? smooth(0, 3, run.done) * 0.5 : 0); C.yaw = damp(C.yaw, yaw, 1.5 * k, dt);
    pos = W(C.s - Math.sin(C.yaw) * C.d, C.q - Math.cos(C.yaw) * C.d, C.y + 0.30 + C.d * (C.h = damp(C.h, shotAt(F, 'h', C.s), 1.6 * k, dt))); at = W(C.s + 0.2, C.q, C.y + 0.78); if (run.done && cam.aspect > 1.1) { const o = smooth(0.8, 3, run.done) * 2.1; at.sub(W(o, 0, 0).sub(W(0, 0, 0))); pos.sub(W(o, 0, 0).sub(W(0, 0, 0))); }
    if (C.intro > 0) { C.intro = Math.max(0, C.intro - dt / 2.4); const w = smooth(0, 1, C.intro); pos.lerp(W(4.6, -3.6, 0.9), w); at.lerp(W(0.3, 0, 0.95), w); }
    if (run.done > 0 || crashT) { const f = tier.fine; post.focus(pos.distanceTo(at), 3.4, f ? 1.2 : 0); } else { const D = pos.distanceTo(at); post.focus(D, 30 + D, opts.dof && tier.fine && !post.noDof ? 1.4 : 0); }
  }
  const g = field.terrain(pos.x, pos.z) + 0.55; if (pos.y < g) pos.y = g; shake = damp(shake, 0, 6, dt); if (shake > 0.002) { const n = time * 33; pos.x += Math.sin(n * 1.3) * shake * 0.22; pos.y += Math.sin(n * 1.7 + 1) * shake * 0.36; pos.z += Math.cos(n * 1.1) * shake * 0.22; }
  cam.position.copy(pos); cam.up.set(0, 1, 0); cam.lookAt(at); if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); if (C.cut) { post.mb.cut(); C.cut = false; }
}

// ------------------------------------------------------------------ frame
let last = 0, fps = 60, tuneT = 0, fpsT = 0, hudT = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min((now - last) / 1000, 0.1); last = now; if (dt <= 0 || state === 'boot' || state === 'travel' || document.hidden) return; tick(dt, true);
  fps = lerp(fps, 1 / dt, 0.05); tuneT += dt; if ((fpsT += dt) > 0.5) { fpsT = 0; $('#fps').textContent = opts.fps ? `${Math.round(fps)} fps, ${canvas.width}×${canvas.height}` : ''; } if (tuneT > 1.5 && state !== 'pause' && !Q.has('dpr')) { tuneT = 0; const o = scaleDyn; if (fps < 47) { if (tier.fine && opts.dof && !post.noDof && scaleDyn < 0.95) post.noDof = true; else if (scaleDyn > 0.75) scaleDyn -= 0.1; else if (post.air && !post.air.off) post.air.off = true; else if (post.ao && post.ao.enabled) post.ao.enabled = false; else scaleDyn = Math.max(0.5, scaleDyn - 0.1); } // shed the costly effects before the picture goes soft
    else if (fps > 58.5 && scaleDyn < 1) scaleDyn = Math.min(1, scaleDyn + 0.05); if (o !== scaleDyn) resize(); }
}
function tick(dt, draw) {
  slowT = Math.max(0, slowT - dt); slow = damp(slow, slowT > 0 ? 0.35 : 1, 8, dt); const paused = state === 'pause', g = paused ? 0 : dt * slow; time += dt; if (state !== 'play') padMenu(dt); if (state === 'play') readInput(); else Object.assign(inp, { thr: 0, brk: 0, lean: 0, hop: false });
  if (state === 'play' && !run.live && !run.done) { run.count -= dt; const n = Math.ceil(run.count / 0.5); const el = $('#count'); if (run.count <= 0) { run.live = true; el.textContent = 'Go'; el.className = 'on go'; audio.play('trick_ding', 0.8, 1.5); setTimeout(() => { el.className = ''; }, 500); } else if (n <= 3) { if (el.textContent !== String(n) || el.className !== 'on') { el.textContent = n; el.className = 'on'; audio.play('ui_click', 0.6); } } else el.className = ''; }
  if (!paused) { if (!crashT) simulate(g); else { accum = Math.min(accum + g, 0.05); while (accum >= H) { accum -= H; sim.drive(); sim.w.step(H, 4, 2); sim.t += H; if (run.live && !run.done) run.t += H; } } movers.update(); }
  const b = sim.bike, t = clamp(accum / H, 0, 1); let S = mixS(A, B, crashT ? 1 : t), s = pose(S), r, body = null;
  if (crashT && !paused) {
    crashT += dt; if (rag.p) { rag.step(g); for (const h of rag.hits) if (h.v > 3) { audio.play(h.k === 'bike' ? 'crash_2' : 'land_thud_1', clamp(h.v / 14, 0.1, 0.8), 0.9 + Math.random() * 0.3, 0.22); if (h.v > 4 && crashT > (rag.puffT || 0) && !field.onRamp) { rag.puffT = crashT + 0.09; const u = h.k === 'bike' ? rag.bike.v : rag.vel(); fx.burst(h.p.toArray(), [u.x, u.y, u.z], clamp(h.v / 18, 0.1, 0.45), 0.42); } } rag.hits.length = 0; }
    if (ev && run.live) eventStep(); if (crashT > 2.6 && state === 'play' && !run.done && !(ev && ev.bail)) { if (!(ev && run.evEnd)) toCheckpoint(); }
  }
  if (crashT && rag.p) { const k = rag.bike; s = { ...s, q: k.q.clone(), origin: k.pos.clone().sub(V(0, 0.55, 0).applyQuaternion(k.q)), cF: 0.03, cR: 0.03, st: 0.3 }; r = { rag: rag.p, brake: 0, rpm: 0, dust }; body = rag.p.hips; } else r = riderState(Math.max(g, 1e-4));
  dust = clamp(dust + g * 0.0009 * (b.R.on ? 1 : 0), 0, 0.8); if (!paused) { present(s, r, Math.max(g, 1e-4)); drawGhost(Math.max(g, 1e-4)); }
  if (!crashT && !paused) { const v = vel3(b.vx || 0, b.vy || 0).toArray(), f = V(0, 0, 1).applyQuaternion(s.q).toArray(), pt = (w, z) => (w.p ? wp(w.p, S.q) : V(0, 0, z).applyQuaternion(s.q).add(s.origin).toArray()); const R = pt(b.R, -0.74), F = pt(b.F, 0.74), surf = b.R.on ? b.R.surf : 1; fx.ride({ rp: R, fp: F, rOn: b.R.on ? 1 : 0, fOn: b.F.on ? 1 : 0, slip: b.slip, lat: 0, surf, speed: Math.abs(b.speed()), v, f }, g); fx.tracks[0].add(F, b.F.on && b.F.surf < 2, 0.7); fx.tracks[1].add(R, b.R.on && surf < 2, clamp(0.6 + Math.abs(b.slip) * 0.1, 0.4, 1.2)); if (!sim.k.electric) fx.exhaust(model.root.localToWorld(model.exhaust.clone()), { Z: f }, b.thr, g); }
  if (!paused) { const w = (e) => { const p = e.b.getPosition(); return [p.x, p.y - 0.335]; }; contact.update(course, S.q, w(b.F), w(b.R), [S.x, S.y], !crashT); }
  if (ev && run.evEnd && state === 'play' && !paused && (run.evT += dt) > (run.evEnd.ok ? (ev.type === 'lesson' ? 0.1 : 0.9) : 0.7)) eventEnd();
  if (run.done && state === 'play') { run.done += dt; if (!run.boom && run.done > 0.85) stunt(); if (run.done > (opts.stunt ? 3.2 : 2.1)) { state = 'over'; document.body.dataset.state = 'over'; show('over'); } } else if (state === 'over') run.done += dt;
  if (!paused) camera(dt, S, body); fx.eye = cam.position; if (g) fx.ambient(s.origin, g); fx.update(g, world.time.base === 'night' ? Math.min(world.floodHere || 0, 1.6) : dirtU.uSunVis.value); fire.update(g); world.update(cam, body || s.origin, time); cheer = damp(cheer, 0, 0.5, dt); U.uCheer.value = cheer;
  if (audio.ready && opts.music !== audio.mvol) audio.music(opts.music); audio.mix(state === 'play' || state === 'over' ? 1 : 0, state !== 'play' ? 0.25 : clamp(0.25 + Math.abs(b.vx || 0) / 14 * 0.5 + cheer * 0.5, 0, 1), slow); audio.update({ electric: sim.k.electric, rpm: b.rpm * (sim.k.pitch || 1), thr: run.live && !run.done ? inp.thr : 0, limiter: false, speed: paused ? 0 : Math.hypot(b.vx || 0, b.vy || 0), slip: b.slip, ground: b.ground() && !crashT && state === 'play', surf: b.R.surf || 1, air: !b.ground(), crowd: 0.10 + 0.3 * cheer, slow, dist: 5, alive: !(crashT > 0.4) });
  if (model.worn !== sim.k.id) model.wear(sim.k.id);
  hud(false, dt); flash = damp(flash, 0, 9, dt); const T = world.time, L = weather.update(paused ? 0 : g, cam, body || s.origin); scene.environmentIntensity = T.env * (1 + L * 1.3); world.skyU.uGain.value = T.skyGain * (1 + L * 0.9); post.air && post.air.frame(cam, T, world.sun, s.origin.y, L);
  if (draw) post.render(Math.max(dt, 1 / 240), s.origin.clone().add(V(0, 0.85, 0)), { slow: 0, flash, exposure: world.time.exposure * (state === 'menu' ? 1 + 0.75 * (C.show || 0) : 1), heat: T.heat, sun: U.uSunDir.value, shaft: T.shaft, warm: T.warm, drops: 0, blur: opts.blur && tier.blur && state === 'play' });
}

// ------------------------------------------------------------------ HUD and menus
function hud(now, dt = 0) { hudT += dt; if (!now && hudT < 0.05) return; hudT = 0; $('#clock').textContent = tm(run.t); if (heat) { const d = run.done ? run.t - heat.G.t : gapNow(), a = d <= 0; if (heat.lead !== a && Math.abs(d) > 0.08) { if (heat.lead !== undefined && run.t > 2) { say(a ? 'You lead' : `${heat.team.name} leads`, '', 'quiet'); cheer = Math.max(cheer, 0.6); } heat.lead = a; } const lv = heat.lead !== undefined; $('#faults').textContent = !lv ? '' : heat.lead ? '1st' : '2nd'; $('#faultw').textContent = !lv ? `against ${heat.team.name}` : Math.abs(d) < 0.05 ? 'level' : `${Math.abs(d).toFixed(1)} s ${a ? 'ahead' : 'behind'}`; if ((heat.scr = (heat.scr || 0) + 1) % 5 === 0) screen(heat.lead); } else { $('#faults').textContent = run.faults; $('#faultw').textContent = run.faults === 1 ? 'fault' : 'faults'; } const p = clamp(B ? B.x / course.end : 0, 0, 1); $('#prog').style.transform = `scaleX(${p.toFixed(4)})`; $('#me').style.left = (p * 100).toFixed(2) + '%'; const G = heat ? (heat.G.rec.length ? heat.G : null) : ghost && ghost.g.visible ? (opts.ghost === 'mine' ? mine(course) : runs[course.id]) : null; $('#gh').hidden = !G; if (G) $('#gh').style.left = (clamp(G.rec[Math.min(G.rec.length - 1, Math.floor(run.t * 20))][0] / course.end, 0, 1) * 100).toFixed(2) + '%'; $('#spd').textContent = Math.round(crashT ? 0 : Math.abs(sim.bike.speed()) * (opts.units === 'mph' ? 2.237 : 3.6)); $('#unit').textContent = opts.units; }
function bar() { const e = $('#cps'); e.innerHTML = ''; for (const x of course.cps.slice(1)) { const i = document.createElement('i'); i.style.left = (x / course.end * 100) + '%'; e.append(i); } }
/** Side view of a course as one line, drawn from the same shape the wheels run on. */
function profile(c) { const n = 200, P = []; let lo = 1e9, hi = -1e9; for (let i = 0; i <= n; i++) { const x = c.end * i / n, y = c.top(x) - c.slope * x; P.push([x, y]); lo = Math.min(lo, Math.max(y, -5)); hi = Math.max(hi, y); } for (const l of c.loops) hi = Math.max(hi, l.y - c.slope * l.x + l.R * 2); const W = 600, H0 = 110, k = Math.min(W / c.end * 1.9, 92 / Math.max(3, hi - lo)), Y = (y) => H0 - 8 - (Math.max(y, -5) - lo) * k, X = (x) => x / c.end * W; const d = P.map(([x, y], i) => `${i ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`).join(''); return `<svg viewBox="0 0 ${W} ${H0}" role="img" aria-label="Side view of ${c.name}"><path d="${d}L${W} ${H0}L0 ${H0}Z" fill="rgba(243,240,232,.16)"/><path d="${d}" fill="none" stroke="#f3f0e8" stroke-width="2" vector-effect="non-scaling-stroke"/>${c.loops.map((l) => `<ellipse cx="${X(l.x)}" cy="${Y(l.y - c.slope * l.x + l.R)}" rx="${l.R * k}" ry="${l.R * k}" fill="none" stroke="#d4ff12" stroke-width="2"/>`).join('')}${c.cps.slice(1).map((x) => `<path d="M${X(x)} ${H0}V${Y(c.top(x) - c.slope * x) - 16}" stroke="#d4ff12" stroke-width="2"/>`).join('')}</svg>`; }
let pick = null, pickT = 0, tab = null;
const el = (t, cls, text) => { const e = document.createElement(t); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let pickE = null, pickC = null;
const tabs = () => [...Object.keys(PLACES).filter((id) => RIDES.some((c) => c.place === id)), 'arena', 'events', 'mine'];
function showTab(id) { if (tab === id) return; tab = id; if (id === 'events') { pickE ||= LESSONS.find((q) => !career.d.school[q.id]) || GAMES[0]; list(); } else if (id === 'mine') { const T = myTracks(); pickM = (T.find((t) => t.id === pickM) || T[0] || {}).id; list(); showMine(); } else if (id === 'arena') { pickC ||= CUPS.find((q) => (career.d.cups[q.id] || 0) < 3) || CUPS[0]; chooseCup(pickC); } else { const C2 = RIDES.filter((c) => c.place === id); choose(C2.find((c) => !best[c.id] && career.isOpen(c, opts.free)) || C2[0]); } }
function row(L, cur, data, name, medal, right, shut) { const b = el('button', (cur ? 'sel' : '') + (shut ? ' shut' : '')); b.type = 'button'; Object.assign(b.dataset, data); const i = el('i', 'medal'); i.dataset.m = medal; b.append(i, el('span', '', name), el('small', '', right)); L.append(b); return b; }
function list() {
  const cur = pick || course; tab ||= cur.custom ? 'mine' : RIDES.includes(cur) ? cur.place : cur.place === 'arena' ? 'arena' : 'events'; const T = $('#places'); if (!T.children.length) for (const id of tabs()) { const b = el('button', '', { events: 'Events', arena: 'Stadium', mine: 'My tracks' }[id] || PLACES[id].name); b.type = 'button'; b.dataset.place = id; b.addEventListener('click', () => showTab(id)); T.append(b); }
  for (const b of T.children) b.setAttribute('aria-pressed', String(b.dataset.place === tab));
  const L = $('#courses'), had = L.contains(document.activeElement) ? document.activeElement.dataset.id : null; L.innerHTML = '';
  if (tab === 'events') {
    const put = (E, m, right) => { const b = row(L, E === pickE, { id: E.id }, E.name, m, right); const pickIt = () => { if (pickE === E) return; pickE = E; pickT = performance.now(); list(); }; b.addEventListener('focus', pickIt); b.addEventListener('click', () => { if (pickE === E && performance.now() - pickT > 350) startEvent(E); else pickIt(); }); };
    L.append(el('h3', '', 'Riding school')); LESSONS.forEach((E, i) => put(E, career.d.school[E.id] ? 3 : 0, `Lesson ${i + 1}`)); L.append(el('h3', '', 'Skill games')); for (const E of GAMES) { const v = career.d.games[E.id]; put(E, v ? medalOf(E, v) : 0, v ? showScore(E, v) : ''); }
  } else if (tab === 'mine') { const T = myTracks(); for (const t of T) { const b = row(L, t.id === pickM, { id: t.id }, t.name, 0, PLACES[t.place].name); b.addEventListener('focus', () => { if (pickM !== t.id) { pickT = performance.now(); pickM = t.id; list(); showMine(); } }); b.addEventListener('click', () => { if (pickM === t.id && performance.now() - pickT > 350) rideMine(t); }); } const n = row(L, false, { id: 'new' }, T.length ? 'Open the editor' : 'Build your first track', 0, ''); n.addEventListener('click', () => editTrack(T.find((t) => t.id === pickM)));
  } else if (tab === 'arena') { pickC ||= CUPS[0]; for (const Cu of CUPS) { const n = career.d.cups[Cu.id] || 0, open = opts.free || career.level >= Cu.need, b = row(L, Cu === pickC, { id: Cu.id }, Cu.name, n > 2 ? 3 : 0, open ? (n > 2 ? 'Won' : `${n} of 3`) : `Level ${Cu.need}`, !open); b.addEventListener('focus', () => { if (pickC !== Cu) chooseCup(Cu); }); b.addEventListener('click', () => { if (pickC === Cu && performance.now() - pickT > 350) startHeat(Cu); else chooseCup(Cu); }); }
  } else for (const c of RIDES.filter((q) => q.place === tab)) { const r = best[c.id], open = career.isOpen(c, opts.free), b = row(L, c === cur, { id: c.id }, c.name, r ? r.m : 0, !open ? `Level ${career.need(c)}` : r ? tm(r.t) : LEVELS[c.level], !open); b.addEventListener('focus', () => { if (pick !== c) choose(c); }); b.addEventListener('click', () => { if (pick === c && performance.now() - pickT > 350) start(c); else choose(c); }); }
  if (had) { const f = [...L.children].find((b) => b.dataset.id === had); if (f) f.focus(); }
  const n = RIDES.filter((c) => best[c.id] && best[c.id].m > 0).length, B0 = career.bar; $('#lvl').textContent = `Level ${B0.n}`; $('#lvlbar').style.transform = `scaleX(${B0.have / B0.need})`; $('#medaln').textContent = `${n} of ${RIDES.length} courses finished`; if (tab === 'events') detailE(pickE); else if (tab === 'mine') detailM(); else if (tab === 'arena') detailC(pickC); else detail(RIDES.includes(cur) ? cur : RIDES.find((c) => c.place === tab));
}
function detailE(E) {
  $('#dname').textContent = E.name; $('#dlevel').textContent = E.type === 'lesson' ? `Riding school, lesson ${LESSONS.indexOf(E) + 1} of ${LESSONS.length}` : `Skill game, on the ${bikeNow().name}`; $('#dtip').textContent = E.text || E.about; $('#dprof').innerHTML = profile(COURSES.find((c) => c.id === E.course)); $('#dt').innerHTML = ''; const v = career.d.games[E.id] || 0;
  if (E.goals) for (const m of [4, 3, 2, 1]) { const li = el('li', v >= E.goals[m - 1] ? 'got' : ''), i = el('i', 'medal'); i.dataset.m = m; li.append(i, el('span', '', showScore(E, E.goals[m - 1]))); $('#dt').append(li); }
  $('#dc').innerHTML = ''; $('#dch').hidden = true; $('#dlock').hidden = true; $('#dgo').disabled = false;
}
function detailM() {
  const t = myTracks().find((q) => q.id === pickM); for (const s of ['#dt', '#dc']) $(s).innerHTML = ''; $('#dch').hidden = true; $('#dlock').hidden = true; $('#dgo').disabled = false; if (!t) { $('#dname').textContent = 'Track editor'; $('#dlevel').textContent = 'Lay your own course'; $('#dprof').innerHTML = ''; $('#dtip').textContent = 'Put kickers, gaps, loops, lifts and boulders in a row, watch them appear on the ground, ride them, and send the code to a friend.'; return; }
  const c = build(t), o = best[c.id]; $('#dname').textContent = t.name; $('#dlevel').textContent = `${PLACES[t.place].name}, ${c.end.toFixed(0)} m`; $('#dprof').innerHTML = profile(c); $('#dtip').textContent = o ? `Best run ${tm(o.t)}, ${faultText(o.f).toLowerCase()}` : 'Not finished yet';
}
function showMine() { const t = myTracks().find((q) => q.id === pickM); if (t) show2(build(t)); }
function detailC(Cu) {
  const n = career.d.cups[Cu.id] || 0, i = nextHeat(Cu), open = opts.free || career.level >= Cu.need, c = COURSES.find((q) => q.id === Cu.heats[i][0]); $('#dname').textContent = Cu.name; $('#dlevel').textContent = `${n > 2 ? 'Won. Ride it again from the' : 'Next: the'} ${HEAT[i].toLowerCase()}, on ${c.name}`; $('#dtip').textContent = Cu.about; $('#dprof').innerHTML = profile(c); $('#dt').innerHTML = '';
  Cu.heats.forEach((h, k) => { const li = el('li', k < n ? 'got' : ''), m = el('i', 'medal'); m.dataset.m = k < n ? 3 : 0; li.append(m, el('span', '', `${HEAT[k]}: ${teamOf(h).name}`)); $('#dt').append(li); }); $('#dc').innerHTML = ''; $('#dch').hidden = true; $('#dlock').hidden = open; $('#dlock').textContent = open ? '' : `Opens at rider level ${Cu.need}. You are at level ${career.level}.`; $('#dgo').disabled = !open;
}
function chooseCup(Cu) { if (pickC !== Cu) pickT = performance.now(); pickC = Cu; pick = null; tab = 'arena'; list(); show2(COURSES.find((q) => q.id === Cu.heats[nextHeat(Cu)][0])); }
function detail(c) {
  const T = targets(c), r = best[c.id], open = career.isOpen(c, opts.free), got = career.d.done[c.id] || []; $('#dname').textContent = c.name; $('#dlevel').textContent = `${LEVELS[c.level]}, ${Math.round(c.end)} m, on the ${bikeNow().name}`; $('#dtip').textContent = c.tip; $('#dprof').innerHTML = profile(c); $('#dt').innerHTML = '';
  for (const [m, t] of [[4, 'No faults, ' + tm(T[4])], [3, 'No faults, ' + tm(T[3])], [2, 'Up to 5 faults, ' + tm(T[2])], [1, 'Finish']]) { const li = el('li', r && r.m >= m ? 'got' : ''), i = el('i', 'medal'); i.dataset.m = m; li.append(i, el('span', '', t)); $('#dt').append(li); }
  const D = $('#dc'); D.innerHTML = ''; for (const k of deals(c)) { const li = el('li', got.includes(k.id) ? 'got' : ''); li.append(el('span', '', k.text), el('b', '', got.includes(k.id) ? 'Done' : `${k.xp} XP`)); D.append(li); }
  $('#dch').hidden = false; $('#dlock').hidden = open; $('#dlock').textContent = open ? '' : `Opens at rider level ${career.need(c)}. You are at level ${career.level}.`; $('#dgo').disabled = !open;
}
let pickN = 0; function choose(c) { if (pick !== c) pickT = performance.now(); pick = c; tab = c.place; list(); show2(c); }
/** Brings the chosen course on screen behind the menu once the choice has settled. */
function show2(c) { const n = ++pickN; clearTimeout(choose.t); choose.t = setTimeout(async () => { if (state === 'menu' && n === pickN && course !== c && course.id !== c.id) { await setCourse(c); C.fly = 0; C.cut = true; } }, 180); }
function applyPaint() { for (const k of ['bike', 'kit']) { const p = PAINTS[opts[k + 'Paint'] | 0]; wear(paint[k], p && earned(p, career, best, opts.free) ? p : PAINTS[0]); } }
function garage() { show('garage'); const G = $('#g-model'); G.innerHTML = ''; const top = { pull: 2150 / 121, top: 19.8, hop: 1.14, calm: 1.5 }; for (const b of BIKES) { const open = career.bikeOpen(b, opts.free), e = el('button', 'model'); e.type = 'button'; e.disabled = !open; e.setAttribute('aria-pressed', String(bikeNow() === b)); e.append(el('strong', '', b.name), el('small', '', open ? b.about : `Opens at rider level ${b.need}`)); const S = el('span', 'stats'); for (const [n, v] of [['Pull', b.pull / b.m / top.pull], ['Speed', b.top / top.top], ['Hop', b.hop / top.hop], ['Calm', b.calm / top.calm]]) { const r = el('span'), i = el('i'); i.style.setProperty('--v', v.toFixed(3)); r.append(n, i); S.append(r); } e.append(S); e.addEventListener('click', () => { opts.bike = b.id; store.set('opts', opts); swapBike(); garage(); [...G.children].find((q) => q.getAttribute('aria-pressed') === 'true')?.focus(); }); G.append(e); }
  for (const k of ['bike', 'kit']) { const box = $('#g-' + k); box.innerHTML = ''; PAINTS.forEach((p, i) => { const open = earned(p, career, best, opts.free), b = el('button', 'sw'); b.type = 'button'; b.disabled = !open; b.setAttribute('aria-pressed', String((opts[k + 'Paint'] | 0) === i)); b.append(swatch(p), el('span', '', p[0])); if (!open) b.append(el('small', '', toEarn(p))); b.addEventListener('click', () => { opts[k + 'Paint'] = i; store.set('opts', opts); applyPaint(); garage(); box.isConnected && $('#g-' + k).children[i].focus(); }); box.append(b); }); } }
let back = 'menu'; const open = (id) => () => { const on = $('.panel.on'); back = on ? on.id : 'menu'; show(id); };
const go = { ride: () => (tab === 'mine' ? (myTracks().find((t) => t.id === pickM) ? rideMine(myTracks().find((t) => t.id === pickM)) : editTrack()) : tab === 'events' ? startEvent(pickE) : tab === 'arena' ? startHeat(pickC) : start(pick || course)), resume, menu, restart: () => { audio.volume(opts.volume); if (ev) startEvent(ev); else if (heat) startHeat(heat.cup, heat.i); else if (party) partyTurn(); else if (course.custom) rideMine(myTracks().find((t) => t.id === course.custom) || {}, course); else start(course); }, party: () => { back = 'menu'; const N = store.get('party', []); $$('#party input[type=text]').forEach((e, i) => { if (!e.value) e.value = N[i] || ''; }); $('#pmsg').textContent = ''; show('party'); }, partygo: startParty, next: () => { if (party) { partyTurn(); return; } if (course.custom) { editTrack({ id: course.custom }); return; } if (heat) { startHeat(heat.cup, heat.i + 1); return; } const c = RIDES[Math.min(RIDES.length - 1, RIDES.indexOf(course) + 1)]; pick = c; if (career.isOpen(c, opts.free)) start(c); else { menu(); choose(c); } }, garage: () => { back = 'menu'; garage(); }, settings: () => { sync(); open('settings')(); }, controls: open('controls'), credits: open('credits'), back: () => { const on = $('.panel.on'); if (state === 'edit') { editor.h.leave(); return; } if (on && !['menu', 'pause', 'over'].includes(on.id)) show(back); }, full: () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } };
function sync() { for (const e of $$('[data-opt]')) { const k = e.dataset.opt; if (e.type === 'checkbox') e.checked = !!opts[k]; else e.value = opts[k]; } }
function wire() {
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => { audio.start && audio.start(); go[b.dataset.go](); })); $('#reload').addEventListener('click', () => location.reload());
  $$('[data-opt]').forEach((e) => e.addEventListener('change', () => { const k = e.dataset.opt; opts[k] = e.type === 'checkbox' ? e.checked : e.type === 'range' || k === 'cam' ? Number(e.value) : e.value; store.set('opts', opts); if (k === 'volume') audio.volume(opts.volume); if (k === 'free') list(); if (k === 'quality') $('#reload').classList.add('on'); }));
  if (touch || Q.has('touch')) { tch.on = true; document.body.classList.add('touch'); $$('[data-touch]').forEach((b) => { const k = b.dataset.touch, on = (v) => { b.classList.toggle('dn', !!v); if (k === 'gas') tch.gas = v; else if (k === 'brake') tch.brake = v; else if (k === 'hop') tch.hop = !!v; else if (k === 'back') tch.lean = v ? -1 : 0; else if (k === 'fwd') tch.lean = v ? 1 : 0; }; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); on(1); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => on(0)); }); $('#tcp').addEventListener('click', toCheckpoint); $('#tmenu').addEventListener('click', pause); }
}

// ------------------------------------------------------------------ boot
async function boot() {
  expect(64); onProgress((p) => { $('#bar').style.transform = `scaleX(${p})`; });
  try {
    runs = await fetch(new URL('./runs.json', import.meta.url)).then((r) => (r.ok ? r.json() : {})).catch(() => ({})); const c = COURSES.find((q) => q.id === (Q.get('course') || store.get('last'))) || COURSES[0]; $('#loadh').textContent = PLACES[c.place].name; $('#loadmsg').textContent = PLACES[c.place].about; const op = openPlace(c.place); while (!field) await Promise.race([op, new Promise((r) => setTimeout(r, 30))]); model = new BikeModel(scene, tier); rider = new Rider(scene, tier); rag = new Ragdoll(field); applyPaint();
    await Promise.all([op, model.load(), rider.load().catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => rider.load()))]); const min = tier.fine ? 0.018 : 0.05; outfit(model); model.root.updateMatrixWorld(true); model.root.traverse((m) => { if (!m.isMesh || m.isInstancedMesh || !m.castShadow) return; const g = m.geometry; g.boundingSphere || g.computeBoundingSphere(); if (g.boundingSphere.radius * m.getWorldScale(V()).x < min) m.castShadow = false; });
    fx = new FX(scene, field, tier); fire = new Fire(scene); contact = new Contact(scene); weather = new Weather(scene, field, audio, tier); post = new Post(renderer, scene, cam, tier, { WetReflect, AirPass }); post.mb.k = 0.3; post.mb.uniforms.get('uKeepR').value.set(3, 8); resize(); wire(); hint(); sync(); fx.tint = PLACES[c.place].tint; fx.clods.material.color.set(PLACES[c.place].clod || 0x6b3a20); pick = c; await setCourse(c); $('#loadmsg').textContent = 'Compiling shaders'; bar(); menu(); await new Promise((r) => setTimeout(r, 30)); tick(1 / 60, true); $('#load').classList.add('gone'); last = performance.now(); if (!Q.has('manual')) requestAnimationFrame(frame);
    if (!Q.has('manual')) setTimeout(() => loadGhost().catch((e) => console.warn('ghost', e)), 1500);
    window.DT = { COURSES, PLACES, get state() { return state; }, get sim() { return sim; }, get B() { return B; }, get crash() { return crashT; }, get course() { return course; }, get ghost() { return ghost; }, loadGhost, runs, best, run, inp, key, tick, start, setCourse, restart, toCheckpoint, menu, bail, startEvent, EVENTS, startHeat, CUPS, racer, editTrack, rideMine, startParty, get party() { return party; }, get editor() { return editor; }, get heat() { return heat; }, get cheer() { return cheer; }, set cheer(v) { cheer = v; }, get ev() { return ev; }, career, deals, store, pause, C, cam, get world() { return world; }, get field() { return field; }, model, rider, rag, fx, fire, post, weather, scene, renderer, opts, go, THREE, targets, place: (i) => { run.cp = i; place(i); flags(); } };
  } catch (e) { console.error(e); fail('Loading failed: ' + e.message); }
}
void json; addEventListener('resize', () => { if (renderer) resize(); }); addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });
boot();
