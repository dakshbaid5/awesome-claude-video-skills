// Dustline: boot, input, scoring, cameras, replay, HUD.
import * as THREE from 'three';
import { TIERS, U, clamp, lerp, damp, smooth, onProgress, expect, texture } from './shared.js';
import { World, loadField } from './world.js';
import { Bike, SPEC, loc, wrap } from './physics.js';
import { BikeModel, dirtU, paint } from './bike.js';
import { Rider, TRICKS } from './rider.js';
import { Ragdoll } from './ragdoll.js';
import { FX } from './fx.js';
import { Post } from './post.js';
import { Audio } from './audio.js';
import { Rivals, TEAMS } from './rivals.js';
import { reverseTrack } from './ai.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const store = { get(k, d) { try { const v = localStorage.getItem('dustline.' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('dustline.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const Q = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches;
const opts = Object.assign({ quality: touch ? 'medium' : 'high', time: 'golden', volume: 0.8, assist: true, blur: true, units: 'km/h', rivals: 'normal', fov: 84, goggle: true, rumble: true }, store.get('opts', {}));
if (Q.get('q')) opts.quality = Q.get('q'); if (Q.get('time')) opts.time = Q.get('time');
if (!TIERS[opts.quality]) opts.quality = 'high';
const tier = TIERS[opts.quality], V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ renderer
const canvas = $('#view');
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); } catch (e) { fail('This game needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration switched on.'); throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, 0.08, 9000); const nearD = 0.08;
let rivals; let world, field, bike, model, rider, rag, fx, post; const audio = new Audio(); audio.vol = opts.volume;
let fpsT = 0; const gpu = (() => { try { const x = renderer.getContext(), e = x.getExtension('WEBGL_debug_renderer_info'); return x.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : x.RENDERER).replace(/^ANGLE \([^,]*, |\s*(\(0x|Direct3D|OpenGL).*$/g, ''); } catch { return 'unknown graphics'; } })();
let scaleDyn = 1; const maxDpr = () => Math.min(devicePixelRatio || 1, Number(Q.get('dpr')) || tier.dpr);
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(maxDpr() * scaleDyn); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); post && post.size(w, h); }
function fail(m) { $('#load').classList.add('err'); $('#loadmsg').textContent = m; }

// ------------------------------------------------------------------ input
const key = {}; const T_KEYS = { KeyJ: 'superman', KeyK: 'nohander', KeyL: 'cancan', KeyI: 'heelclicker', KeyU: 'nacnac', KeyO: 'cliffhanger', KeyM: 'lazyboy', KeyP: 'hartattack' };
const inp = { throttle: 0, brake: 0, rear: 0, steer: 0, lean: 0, spin: 0, preload: false, trick: null }; const tch = { x: 0, y: 0, gas: 0, brake: 0, pre: false, trick: null };
let padPrev = [], padOn = false, padFeel = 0;
/** The controller in use: an Xbox pad (or any pad the browser maps the same way) first, else any other. */
function getPad() { let all = []; try { all = navigator.getGamepads ? [...navigator.getGamepads()] : []; } catch { /* blocked by the page around the game */ } const L = all.filter((g) => g && g.connected && g.buttons.length > 9), p = L.find((g) => g.mapping === 'standard') || L[0]; if (p && !padOn && (p.buttons.some((b) => b.value > 0.5) || p.axes.some((a, i) => i < 4 && Math.abs(a) > 0.6))) padUse(true); return p; }
const HINT_KEYS = 'W gas, S brake, A and D steer. Hold Space before a lip and let go to pop. In the air: down arrow to backflip, A or D to whip, J to L for tricks.';
const HINT_PAD = '<i class="xb">RT</i> gas, <i class="xb">LT</i> brake, left stick steers. Hold <i class="xb a">A</i> before a lip and let go to pop. In the air: stick back to backflip, sideways to whip, <i class="xb x">X</i> <i class="xb y">Y</i> <i class="xb b">B</i> <i class="xb a">A</i> for tricks.';
function padUse(v) { if (padOn === v) return; padOn = v; document.body.classList.toggle('pad', v); $('#hint').innerHTML = v ? HINT_PAD : HINT_KEYS; $('#viewb kbd').textContent = v ? 'RS' : 'V'; }
/** Controller vibration: s is the heavy motor, w the light one, both 0 to 1. */
function rumble(s, w, ms) { if (!padOn || opts.rumble === false || state !== 'play') return; const p = getPad(), a = p && p.vibrationActuator; if (a && a.playEffect) a.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(s, 0, 1), weakMagnitude: clamp(w, 0, 1) }).catch(() => {}); padFeel = ms / 1000; }
/** The ground through the bars: faint, rises with speed, stops in the air. */
function padGround(dt) { padFeel -= dt; if (padFeel > 0 || !padOn || bike.airborne || bike.crashed) return; const v = clamp(bike.speed / 28, 0, 1); if (v > 0.08) rumble(0.04 + v * 0.08, 0.06 + v * 0.16 + inp.throttle * 0.05, 110); }
addEventListener('gamepadconnected', (e) => { padUse(true); say('Controller connected', /xbox|xinput|045e/i.test(e.gamepad.id) ? 'Xbox controller' : 'Ready to ride'); });
addEventListener('gamepaddisconnected', () => { const was = padOn; padUse(false); if (was && state === 'play') { pause(); say('Controller disconnected', 'Reconnect it, or carry on with the keyboard'); } });
addEventListener('keydown', (e) => { padUse(false);
  if (e.repeat) { if (/^(Space|Arrow)/.test(e.code)) e.preventDefault(); return; } key[e.code] = true; if (/^(Space|Arrow|Tab)/.test(e.code) && state !== 'menu') e.preventDefault();
  if (state === 'play') { if (e.code === 'KeyG') tearOff(); if (e.code === 'KeyR') respawn(); if (e.code === 'KeyC') nextCam(); if (e.code === 'KeyV') toggleView(); if (e.code === 'KeyF') openPhoto(); if (e.code === 'KeyT') openReplay(); if (e.code === 'KeyH') document.body.classList.toggle('nohud'); if (e.code === 'KeyN') toggleTime(); if (e.code === 'Escape') pause(); } else if (e.code === 'Escape') { if (state === 'pause') resume(); else if (state === 'photo' || state === 'replay') closeOverlay(); } else if (state === 'photo' && e.code === 'KeyH') document.body.classList.toggle('nohud'); else if (state === 'replay' && e.code === 'Space') { rep.paused = !rep.paused; e.preventDefault(); }
});
addEventListener('keyup', (e) => { key[e.code] = false; }); addEventListener('blur', () => { for (const k in key) key[k] = false; if (state === 'play') pause(); });
function readInput(dt) {
  const k = (...c) => c.some((x) => key[x]), air = bike.airborne; let th = k('KeyW') ? 1 : 0, br = k('KeyS') ? 1 : 0, st = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0), ln = (k('ArrowDown') ? 1 : 0) - (k('ArrowUp') ? 1 : 0), sp = (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0), rear = k('ShiftLeft', 'ShiftRight') ? 1 : 0, pre = k('Space'), trick = null;
  if (air && br) { ln = ln || 1; br = 0; } for (const c in T_KEYS) if (key[c]) trick = T_KEYS[c];
  const p = getPad();
  if (p) { const dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86), b = p.buttons.map((q) => q.value); th = Math.max(th, b[7]); br = Math.max(br, b[6]); st = clamp(st + dz(p.axes[0]), -1, 1); ln = clamp(ln + dz(p.axes[1]), -1, 1); rear = Math.max(rear, b[1] && !air ? 1 : 0); pre = pre || b[0] > 0.5 && !air; if (Math.abs(p.axes[2]) > 0.4) sp = Math.sign(p.axes[2]);
    if (air) { const lb = b[4] > 0.5 || b[5] > 0.5; if (b[2]) trick = lb ? 'nacnac' : 'superman'; if (b[3]) trick = lb ? 'cliffhanger' : 'nohander'; if (b[1]) trick = lb ? 'lazyboy' : 'cancan'; if (b[0]) trick = lb ? 'hartattack' : 'heelclicker'; }
    const hit = (i) => b[i] > 0.5 && !(padPrev[i] > 0.5); if (state === 'play') { if (hit(8)) nextCam(); if (hit(11)) toggleView(); if (hit(9)) pause(); if (hit(12)) openReplay(); if (hit(13)) respawn(); if (hit(14)) toggleTime(); if (hit(15)) tearOff(); } padPrev = b; }
  if (tch.on) { th = Math.max(th, tch.gas); br = Math.max(br, air ? 0 : tch.brake); st = clamp(st + tch.x, -1, 1); ln = clamp(ln + tch.y, -1, 1); pre = pre || tch.pre; trick = trick || tch.trick; }
  const r = air ? 9 : 5.5; inp.steer += clamp(st - inp.steer, -r * dt, r * dt); if (!st && Math.abs(inp.steer) < 0.02) inp.steer = 0; inp.throttle = th; inp.brake = br; inp.rear = rear; inp.lean = damp(inp.lean, ln, 16, dt); if (Math.abs(inp.lean) < 0.02) inp.lean = 0; inp.spin = sp; inp.preload = pre; inp.trick = trick;
}

/** Menus with a gamepad: stick or d-pad to move, A to choose, B to go back, left and right to change a setting. */
let padT = 0; const _fc = new THREE.Vector3();
function padMenu(dt) {
  const p = getPad(); if (!p) return; const b = p.buttons.map((q) => q.value), hit = (i) => b[i] > 0.5 && !(padPrev[i] > 0.5), pan = $('.panel.on'); padT -= dt;
  const y = (b[13] > 0.5 || p.axes[1] > 0.6 ? 1 : 0) - (b[12] > 0.5 || p.axes[1] < -0.6 ? 1 : 0), x = (b[15] > 0.5 || p.axes[0] > 0.6 ? 1 : 0) - (b[14] > 0.5 || p.axes[0] < -0.6 ? 1 : 0); if (!x && !y) padT = 0;
  if (pan) {
    const L = [...pan.querySelectorAll('button,select,input,a')].filter((e) => e.offsetParent !== null || e.getClientRects().length), cur = document.activeElement, i = L.indexOf(cur), rng = i >= 0 && (cur.tagName === 'SELECT' || cur.type === 'range');
    if ((x || y) && padT <= 0) { padT = 0.2; if (x && rng) { if (cur.tagName === 'SELECT') cur.selectedIndex = clamp(cur.selectedIndex + x, 0, cur.length - 1); else { const st = Math.max(Number(cur.step) || 1, (cur.max - cur.min) / 20); cur.value = Number(cur.value) + x * st; cur.dispatchEvent(new Event('input', { bubbles: true })); } cur.dispatchEvent(new Event('change', { bubbles: true })); }
      else if (i < 0) L[0] && L[0].focus(); else { // nearest control in that direction
        const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, a = c(cur); let best = null, bd = 1e9; for (const e of L) { if (e === cur) continue; const q = c(e), dx = q[0] - a[0], dy = q[1] - a[1], along = y ? dy * y : dx * x, off = Math.abs(y ? dx : dy); if (along < 6) continue; const d = along + off * (y ? 0.6 : 3); if (d < bd) { bd = d; best = e; } } (best || (y ? L[(i + y + L.length) % L.length] : cur)).focus(); }
      document.activeElement.scrollIntoView({ block: 'nearest' }); }
    if (hit(0)) { const e = i >= 0 ? cur : L[0]; e && (e.focus(), e.click()); }
  }
  if (hit(1)) { if (state === 'photo' || state === 'replay') closeOverlay(); else { const q = pan && pan.querySelector('[data-go=back],[data-go=resume]'); q && q.click(); } } if (hit(9) && state === 'pause') resume(); padPrev = b;
}

// ------------------------------------------------------------------ state
let state = 'boot', mode = 'free', camMode = store.get('cam', 0), time = 0, slow = 1, slowT = 0, flash = 0, crashT = 0, dust = 0.22, trickAmt = 0, curTrick = null, gload = 1, look = 0;
const S = { score: 0, combo: 1, comboT: 0, best: store.get('best', { free: 0, score: 0, lap: 0 }), run: null, wheelie: 0, stoppie: 0, clock: 0, checkpoint: 0, lapT: 0, lapOn: false, held: {}, maxWhip: 0, whipT: 0, spawn: null };
const CH = [
  ['first', 'Leave the ground for 1 second', (e) => e.air >= 1], ['clean', 'Land a jump cleanly', (e) => e.air > 0.9 && e.q > 0.8], ['back', 'Land a backflip', (e) => e.flips <= -1], ['front', 'Land a frontflip', (e) => e.flips >= 1],
  ['whip', 'Hold a full whip and land it straight', (e) => e.whipT > 0.45 && e.q > 0.6], ['super', 'Hold a Superman for a second', (e) => (e.held.superman || 0) > 0.95], ['combo3', 'Reach a 4x combo', (e) => e.combo >= 4], ['spin', 'Land a 360', (e) => Math.abs(e.spins) >= 1],
  ['double', 'Land a double backflip', (e) => e.flips <= -2], ['flipcan', 'Flip with a trick in it', (e) => e.flips && Object.values(e.held).some((t) => t > 0.35)], ['far', 'Jump 30 metres', (e) => e.dist >= 30], ['ten', 'Score 10,000 in one combo landing', (e) => e.pts >= 10000], ['win', 'Win a race', () => false], ['cup', 'Win the championship', () => false], ['air80', 'Score 80 in a big-air run', () => false]];
const done = new Set(store.get('done', []));
const frames = []; const MAXF = 60 * 22; let recAcc = 0; const rep = { t: 0, paused: false, speed: 1, cam: 0, i: 0 };
const camS = { pos: V(), look: V(), fov: 58, shake: 0, yaw: 0, vel: V(), side: 1, spot: null, spotT: 0, cut: true };

function say(t, sub = '', cls = '') { const d = document.createElement('div'); d.className = 'pop ' + cls; d.innerHTML = `<b></b><span></span>`; d.firstChild.textContent = t; d.lastChild.textContent = sub; const f = $('#feed'); f.prepend(d); while (f.children.length > 4) f.lastChild.remove(); setTimeout(() => d.classList.add('out'), 2100); setTimeout(() => d.remove(), 2600); }
const fmt = (n) => Math.round(n).toLocaleString('en-US'), tm = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

function spawnPoint() {
  if (S.spawn) return S.spawn; const T = field.info.track;
  if (mode === 'race') { const P = rivals.plan, o = 1.1, h = P.dir[2]; return { x: P.T[2][0] + Math.cos(h) * o, z: P.T[2][1] - Math.sin(h) * o, h }; }
  if (mode === 'lap') { const st = world.start; return { x: st.x - Math.sin(st.h) * 6, z: st.z - Math.cos(st.h) * 6, h: st.h }; }
  return { x: -78, z: -8, h: Math.PI / 2 };
}
function nearestTrack(x, z) { const T = field.info.track; let b = 1e9, k = 0; for (let i = 0; i < T.length; i++) { const d = (T[i][0] - x) ** 2 + (T[i][1] - z) ** 2; if (d < b) { b = d; k = i; } } return [k, Math.sqrt(b)]; }
function respawn() {
  let p = spawnPoint(), v = 0; const T = field.info.track;
  if (state === 'play' && (bike.crashed || S.moved)) { const [k, d] = nearestTrack(bike.pos[0], bike.pos[2]), track = mode === 'lap' || mode === 'race', onPad = Math.abs(bike.pos[0] + 5) < 85 && Math.abs(bike.pos[2] - 8) < 42; if (track || (!onPad && d < 45)) { const i = (track ? S.checkpoint : k) % T.length, a = T[i], b = T[(i + 1) % T.length]; p = { x: a[0], z: a[1], h: Math.atan2(b[0] - a[0], b[1] - a[1]) }; } }
  bike.reset(p.x, p.z, p.h, v); bike.crashed = false; crashT = 0; curTrick = null; trickAmt = 0; S.combo = 1; S.comboT = 0; S.moved = false; S.held = {}; S.maxWhip = S.whipT = 0; slow = 1; slowT = 0; camS.cut = true; rider.trick = null; rider.cur.w = { hL: 0, hR: 0, fL: 0, fR: 0 }; $('#crash').classList.remove('on'); prev = snap();
}
const RACE_LAPS = 2, ord = (n) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
// Championship: three races on one evening, points for every place.
const ROUNDS = [['golden', 'Golden hour', false], ['noon', 'Midday, reverse', true], ['night', 'Under the lights', false]], POINTS = [25, 20, 16, 13]; let cup = null;
async function startCup(next) {
  if (!next || !cup || cup.round >= ROUNDS.length) cup = { round: 0, home: cup ? cup.home : opts.time, homeRev: cup ? cup.homeRev : opts.rev, pts: {} }; const [t, name, rev] = ROUNDS[cup.round]; const mine = cup; cup.keep = true; opts.time = t; opts.rev = rev; await setTime(); if (cup !== mine) return; await startMode('race'); if (cup !== mine) return; say(`Round ${cup.round + 1} of ${ROUNDS.length}`, name, 'win');
}
function cupEnd() { if (!cup) return; opts.time = cup.home; opts.rev = cup.homeRev; cup = null; store.set('opts', opts); setTime(); }
/** Adds this race to the standings and returns what the results screen should show. */
function cupScore(rows) {
  rows.forEach((r, i) => { const c = cup.pts[r.n] ||= { n: r.n, no: r.no, p: 0, best: 9 }; c.p += c.got = POINTS[i]; c.best = Math.min(c.best, i); }); cup.round++; const last = cup.round >= ROUNDS.length, L = Object.values(cup.pts).sort((a, b) => b.p - a.p || a.best - b.best || (b.got - a.got)), me = L.findIndex((r) => r.n === 'You') + 1;
  if (last) { if (me === 1) complete('cup'); if (!S.best.cup || me < S.best.cup) { S.best.cup = me; store.set('best', S.best); } }
  return [last ? (me === 1 ? 'Champion' : ord(me) + ' overall') : `${ord(rows.findIndex((r) => r.n === 'You') + 1)} place`, last ? 'Final standings after three rounds' : `Standings after round ${cup.round} of ${ROUNDS.length}. Next: ${ROUNDS[cup.round][1].toLowerCase()}`, L.map((r) => ({ n: r.n, no: r.no, pts: r.p, got: r.got }))];
}
// The circuit can be ridden either way round; times and ghosts are kept apart.
const ways = []; const bk = (k) => (opts.rev ? k + 'R' : k);
function layout() { ways[0] ||= field.info.track; ways[1] ||= reverseTrack(ways[0]); rivals.forward = ways[0]; const T = ways[opts.rev ? 1 : 0]; if (field.info.track === T) return; field.info.track = T; rivals.layout(!!opts.rev); ghost.best = null; gap.src = null; }
async function startMode(m) {
  if (cup && !cup.keep) cupEnd(); if (cup) cup.keep = false; layout();
  if (m === 'race' && !rivals.list[2]) { $('#wait').classList.add('on'); await new Promise((r) => setTimeout(r, 30)); try { await rivals.load(); } catch (e) { console.error(e); $('#wait').classList.remove('on'); say('Rivals could not load', e.message, 'quiet'); return; } $('#wait').classList.remove('on'); }
  begin(m);
  if (m === 'race') { rivals.grid([3.3, -1.1, -3.3], opts.rivals); S.raceT = -4.2; S.lap = 0; S.place = 4; S.checkpoint = 2; S.times = []; } else rivals.hide(); if (m === 'lap') ghostLoad(); else ghostLook(false);
}
function racing(dt) { // gate, laps and places
  const was = S.raceT; S.raceT += dt; const c = $('#count'), n = Math.ceil(-S.raceT); if (S.raceT < 0) { if (n <= 3 && n !== S.cn) { S.cn = n; c.textContent = n; c.className = 'on'; audio.play('ui_click', 1, 0.8); } } else if (was < 0) { c.textContent = 'Go'; c.className = 'on go'; S.cn = 0; audio.play('ui_click', 1, 1.6); audio.play('crowd_cheer_1', 0.6); S.cheer = 1; setTimeout(() => { c.className = ''; }, 900); }
  const N = field.info.track.length, [k, d] = nearestTrack(bike.pos[0], bike.pos[2]); if (d < 11) { const a = (k - S.checkpoint + N) % N; if (a > 0 && a < 40) { if (k < S.checkpoint) { S.lap++; const lt = S.raceT - (S.times.at(-1) || 0); S.times.push(S.raceT); if (S.lap < RACE_LAPS) { say(S.lap === RACE_LAPS - 1 ? 'Final lap' : `Lap ${S.lap + 1}`, tm(lt), 'win'); audio.play('crowd_cheer_2', 0.5); } } S.checkpoint = k; } }
  S.prog = S.lap * N + S.checkpoint; for (const r of rivals.list) if (!r.done && r.drv.lap >= RACE_LAPS) r.done = S.raceT;
  const p = 1 + rivals.list.filter((r) => r.done || r.drv.prog > S.prog).length; if (S.raceT > 6 && p !== S.place && (S.placeT = (S.placeT || 0) + dt) > 0.6) { if (p < S.place) say(ord(p), 'gained a place', 'quiet'); S.place = p; S.placeT = 0; } else if (p === S.place) S.placeT = 0; if (S.raceT <= 6) S.place = p; $('#place').style.opacity = S.raceT > 4 ? 1 : 0;
  if (S.lap >= RACE_LAPS && !S.over) { S.over = true; const nth = 1 + rivals.list.filter((r) => r.done).length, t = S.raceT, rows = [{ n: 'You', no: 27, t }, ...rivals.list.map((r) => ({ n: r.team.name, no: r.team.no, t: r.done || t + (S.prog - r.drv.prog) * 2 / 15 + 0.2, est: !r.done }))].sort((a, b) => a.t - b.t); const nb = !S.best[bk('race')] || t < S.best[bk('race')]; if (nb) { S.best[bk('race')] = t; store.set('best', S.best); }
    if (nth === 1) complete('win'); if (nth === 1) audio.play('crowd_cheer_2', 0.9); say(nth === 1 ? 'You won' : ord(nth), tm(t), 'win'); S.fin = [nth === 1 ? 'You won' : ord(nth) + ' place', `${tm(t)}${nb ? ', your best race' : `, best ${tm(S.best[bk('race')])}`}`, rows]; if (cup) S.fin = cupScore(rows); S.finT = 2.2; }
  if (S.finT > 0 && (S.finT -= dt) <= 0) finish(...S.fin);
}
// Big air: three runs at the steel kicker, scored out of 100 for height, trick, style and landing. The best run counts.
const AIR_RUNS = 3, one = (v) => (Math.round(v * 10) / 10).toFixed(1);
function airBegin() { const base = { easy: 52, normal: 64, hard: 77 }[opts.rivals] || 64; S.air = { run: 1, t: 0, best: 0, used: {}, them: TEAMS.map((t, i) => ({ n: t.name, no: t.no, sc: Math.min(97, base + Math.random() * 11 + (2 - i) * 2) })) }; $('#cards').className = ''; }
function airScore(e, d) { // d: what was done in the air, or null for a crash
  const A = S.air; if (!A || A.t > 0 || S.over) return; let c = [0, 0, 0, 0], tot = 0;
  if (d) { if (e.air < 0.9) return; let diff = Math.abs(d.flips) * (d.flips > 0 ? 1.35 : 1) * (Math.abs(d.flips) > 1 ? 1.3 : 1) + Math.abs(d.spins) * 1.1, hold = 0; for (const k in S.held) if (S.held[k] > 0.22) { diff += TRICKS[k].pts / 1100 * (0.6 + Math.min(S.held[k], 1.2) * 0.5); hold += S.held[k]; }
    const key = d.names.slice().sort().join('+'), again = key && A.used[key]; if (key) A.used[key] = 1; if (again) diff *= 0.6; // the panel has seen that one
    c = [clamp((e.air - 0.7) / 2.1, 0, 1) * 10, (1 - Math.exp(-diff * 1.15)) * 10, clamp(d.whip * 0.5 + S.whipT * 0.6 + hold * 0.45 + Math.max(0, d.names.length - 1) * 0.3, 0, 1) * 10, clamp(e.q, 0, 1) * 10]; tot = c[0] * 2.5 + c[1] * 3.5 + c[2] * 1.5 + c[3] * 2.5; }
  A.cr = !d; A.last = tot; A.best = Math.max(A.best, tot); A.t = d ? 4 : 3.4; const box = $('#cards'); box.innerHTML = ''; ['Height', 'Trick', 'Style', 'Landing', 'Score'].forEach((n, i) => { const p = document.createElement('p'), b = document.createElement('b'); b.textContent = i < 4 ? one(c[i]) : one(tot); p.append(n, b); box.append(p); }); box.className = 'on';
  if (tot > 60) { S.cheer = 1; audio.play(tot > 78 ? 'crowd_cheer_2' : 'crowd_cheer_1', 0.7); } if (tot >= 80) complete('air80');
}
function airTick(dt) {
  const A = S.air; if (A && A.cr && !crashT && A.t > 0) { A.cr = false; A.t = 1e-6; } if (!A || S.over || !(A.t > 0) || (A.t -= dt) > 0) return; $('#cards').className = ''; if (A.run < AIR_RUNS) { A.run++; respawn(); say(`Run ${A.run} of ${AIR_RUNS}`, A.run === AIR_RUNS ? 'last chance' : `best so far ${one(A.best)}`, 'win'); return; }
  S.over = true; if (crashT) respawn(); const nb = A.best > (S.best.air || 0); if (nb) { S.best.air = A.best; store.set('best', S.best); } const rows = [{ n: 'You', no: 27, sc: A.best }, ...A.them].sort((a, b) => b.sc - a.sc), me = rows.findIndex((r) => r.n === 'You') + 1; if (me === 1) audio.play('crowd_cheer_2', 0.9);
  finish(me === 1 ? 'You won' : ord(me) + ' place', `Best run ${one(A.best)}${nb ? ', a new record' : `, record ${one(S.best.air)}`}`, rows);
}
function complete(id) { const c = CH.find((q) => q[0] === id); if (!c || done.has(id)) return; done.add(id); store.set('done', [...done]); const wait = Math.max(700, chAt - performance.now()); chAt = performance.now() + wait + 2700; setTimeout(() => say(c[1], 'Challenge complete', 'quiet'), wait); } let chAt = 0;
function begin(m) { mode = m; S.score = 0; S.clock = m === 'score' ? 120 : 0; S.lapT = 0; S.lapOn = false; S.checkpoint = 0; S.moved = false; S.over = false; S.finT = 0; tearOff(true); S.air = null; $('#cards').className = ''; if (m === 'air') airBegin(); frames.length = 0; intro = 3.4; state = 'play'; bike.crashed = false; bike.assist = opts.assist ? 1 : 0; respawn(); show(null); document.body.dataset.state = 'play'; document.body.dataset.mode = m; $('#hint').classList.add('on'); setTimeout(() => $('#hint').classList.remove('on'), 9000); audio.start().then(() => audio.play('engine_start', 0.7)); canvas.focus(); }
function show(id) { $$('.panel').forEach((p) => p.classList.toggle('on', p.id === id)); }
function pause() { if (state !== 'play') return; state = 'pause'; document.body.dataset.state = 'pause'; show('pause'); $('#pause button').focus(); audio.ctx && audio.volume(audio.vol * 0.25); setTimeout(() => { audio.vol = opts.volume; }, 0); }
function resume() { state = 'play'; document.body.dataset.state = 'play'; show(null); audio.volume(opts.volume); }
function menu() { state = 'menu'; cupEnd(); rivals.hide(); $('#count').className = ''; document.body.dataset.state = 'menu'; S.spawn = null; bike.reset(-66, 26, 2.45, 0); show('menu'); list(); audio.volume(opts.volume * 0.4); audio.vol = opts.volume; camS.cut = true; dust = 0.16; fx.clear(); }
// 0 chase, 1 close, 2 helmet, 3 trackside, 4 far, 5 handlebar
const VIEWS = { tpp: [0, 1, 4, 3], fpp: [2, 5] }, CAMS = ['Chase', 'Close', 'Helmet', 'Trackside', 'Far', 'Handlebar'], viewOf = (c) => (VIEWS.fpp.includes(c) ? 'fpp' : 'tpp'), lastCam = { tpp: 0, fpp: 2 };
function setCam(c, quiet) { camMode = CAMS[c] ? c : 0; const v = viewOf(camMode); lastCam[v] = camMode; store.set('cam', camMode); camS.cut = true; $('#viewb b').textContent = v.toUpperCase(); $('#viewb span').textContent = CAMS[camMode]; $('#viewb').setAttribute('aria-label', `${v === 'fpp' ? 'First' : 'Third'} person, ${CAMS[camMode]} camera. Switch view`); if (!quiet) say(v === 'fpp' ? 'First person' : 'Third person', CAMS[camMode] + ' camera', 'quiet'); }
function nextCam() { const l = VIEWS[viewOf(camMode)]; setCam(l[(l.indexOf(camMode) + 1) % l.length]); }
function toggleView() { setCam(lastCam[viewOf(camMode) === 'fpp' ? 'tpp' : 'fpp']); }
async function toggleTime() { opts.time = { golden: 'noon', noon: 'night', night: 'golden' }[opts.time] || 'golden'; store.set('opts', opts); await setTime(); syncOpts(); }
async function setTime() { await world.setTime(opts.time); fx.light(world.time, opts.time === 'night' ? [0.030, 0.036, 0.052] : opts.time === 'golden' ? [0.46, 0.44, 0.44] : [0.60, 0.64, 0.74]); }

// ------------------------------------------------------------------ scoring
function onLand(e) {
  const rot = e.rot / (Math.PI * 2), flips = Math.abs(rot) > 0.72 ? -Math.sign(rot) * Math.round(Math.abs(rot) + 0.12) : 0, spins = Math.round((e.yaw) / (Math.PI * 2) * 1.15), whip = S.maxWhip, names = []; let pts = 0;
  if (flips) { const n = Math.abs(flips), nm = flips < 0 ? 'Backflip' : 'Frontflip'; names.push((n > 1 ? ['', '', 'Double ', 'Triple '][n] || n + 'x ' : '') + nm); pts += (flips < 0 ? 1000 : 1400) * n * (n > 1 ? 1.6 : 1); }
  if (spins) { names.push(`${Math.abs(spins) * 360}`); pts += 1100 * Math.abs(spins); }
  for (const k in S.held) if (S.held[k] > 0.22) { names.push(TRICKS[k].name); pts += TRICKS[k].pts * (0.55 + Math.min(S.held[k], 1.8)); }
  if (whip > 0.45) { names.push(S.whipT > 0.3 ? 'Full Whip' : 'Whip'); pts += 650 * whip * (S.whipT > 0.3 ? 1.5 : 1); }
  if (mode === 'air') airScore(e, { flips, spins, whip, names });
  if (e.air > 0.75) pts += e.air * 160 + e.dist * 5; if (!pts || e.air < 0.55) return;
  if (names.length > 1) pts *= 1 + 0.25 * (names.length - 1); const clean = e.q > 0.8; pts *= clean ? 1.3 : e.q < 0.35 ? 0.6 : 1;
  if (names.length) { S.combo = S.comboT > 0 ? Math.min(S.combo + 1, 12) : 1; S.comboT = 6; } pts = Math.round(pts * S.combo / 10) * 10; S.score += pts;
  if (mode === 'free' || mode === 'score' || flips || spins || names.length > 1) say(names.join(' + ') || (e.dist > 25 ? 'Big air' : 'Air'), `${fmt(pts)}${S.combo > 1 ? `  ·  ${S.combo}x combo` : ''}${clean ? '  ·  clean landing' : e.q < 0.35 ? '  ·  sketchy' : ''}`, names.length ? 'hot' : ''); audio.play('trick_ding', names.length ? 0.35 : 0, 1 + S.combo * 0.04);
  if (e.vn > 4.5) splat(Math.min(5, Math.round(e.vn - 3)), 0.6); if ((mode === 'race' || mode === 'lap') && e.air > 1) { S.cheer = Math.max(S.cheer || 0, 0.75); audio.play('crowd_cheer_1', 0.16, 1, 5); }
  if (pts > 2500) { S.cheer = 1; audio.play(Math.random() < 0.5 ? 'crowd_cheer_1' : 'crowd_cheer_2', 0.5, 1, 4); }
  const ev = { ...e, flips, spins, whip, whipT: S.whipT, held: S.held, combo: S.combo, pts }; for (const [id, txt, t] of CH) if (!done.has(id) && t(ev)) complete(id);
  if (S.score > (S.best[mode] || 0) && mode !== 'lap' && mode !== 'race' && mode !== 'air') { S.best[mode] = S.score; store.set('best', S.best); }
}
function doCrash(e) {
  if (crashT) return; crashT = 0.001; if (mode === 'air') airScore(null, null); state === 'play' && (slowT = 0.9); camS.shake = 0.5; rumble(1, 0.8, 450); audio.play('crash_1', 1); audio.play('land_thud_3', 0.9); S.combo = 1; S.comboT = 0; $('#crashwhy').textContent = e.why; $('#crash').classList.add('on'); fx.burst([bike.pos[0], field.height(bike.pos[0], bike.pos[2], bike.pos[1]), bike.pos[2]], bike.vel, 0.7, 0.5);
  const s = snap(); if (rider.ok) rag.start(rider, { pos: V(...bike.pos).add(V(...bike.b.Y).multiplyScalar(-0.25)), q: s.q }, V(...bike.vel), bike.dth, V(...bike.b.X)); if (bike.speed > 13) audio.play('crowd_cheer_2', 0, 1);
}

// ------------------------------------------------------------------ simulation tick
let acc = 0, prev = null; const H = 1 / 240;
function snap() { const b = bike.b, m = new THREE.Matrix4().makeBasis(V(...b.X), V(...b.Y), V(...b.Z)); return { p: V(...bike.pos), q: new THREE.Quaternion().setFromRotationMatrix(m), cF: bike.F.c, cR: bike.R.c, st: bike.steerVis, sF: bike.F.spin, sR: bike.R.spin }; }
function mix(a, b, t) { return { p: a.p.clone().lerp(b.p, t), q: a.q.clone().slerp(b.q, t), cF: lerp(a.cF, b.cF, t), cR: lerp(a.cR, b.cR, t), st: lerp(a.st, b.st, t), sF: lerp(a.sF, b.sF, t), sR: lerp(a.sR, b.sR, t) }; }
let velPrev = V(), accel = V();
function simulate(dt) {
  acc = Math.min(acc + dt, 0.06); let cur = null; prev ||= snap();
  while (acc >= H) {
    acc -= H; const wasAir = bike.airborne; bike.step(H, inp); if (acc < H) { cur = snap(); } else if (acc < 2 * H) prev = snap();
    for (const e of bike.events) {
      if (e.type === 'land') { if (curTrick && trickAmt > 0.42 && rider.ok) { bike.crash('Bailed ' + TRICKS[curTrick].name, 6); } const k = clamp(e.vn / 11, 0, 1); audio.play(`land_thud_${1 + (Math.random() * 3 | 0)}`, 0.15 + k * 0.85, 0.92 + Math.random() * 0.16); camS.shake = Math.max(camS.shake, k * 0.22); if (!bike.crashed) rumble(k * 1.1, k * 0.6, 90 + k * 200); if (e.vn > 2.5 && bike.surf < 2) fx.burst(bike.R.on ? bike.R.p : bike.F.p, bike.vel, k); if (!bike.crashed) onLand(e); S.held = {}; S.maxWhip = S.whipT = 0; if (e.vn > 9) audio.play('exhaust_pop_1', 0.3); }
      else if (e.type === 'bottom') { camS.shake = Math.max(camS.shake, clamp(e.v / 30, 0, 0.3)); if (padFeel < 0.12) rumble(clamp(e.v / 8, 0.15, 0.7), 0.2, 110); } else if (e.type === 'takeoff') { S.slowed = false; S.held = {}; S.maxWhip = S.whipT = 0; } else if (e.type === 'shift') { if (inp.throttle < 0.3 && Math.random() < 0.5) audio.play('exhaust_pop_' + (1 + (Math.random() * 2 | 0)), 0.35, 1, 0.4); } else if (e.type === 'crash') doCrash(e);
    }
    bike.events.length = 0; if (bike.crashed) break;
  }
  if (cur) { S.curS = cur; } const a = V(...bike.vel).sub(velPrev).divideScalar(Math.max(dt, 1e-3)); velPrev.set(...bike.vel); accel.lerp(a, 0.35);
}
function scoring(dt) {
  if (bike.speed > 2) S.moved = true; if (S.comboT > 0) { S.comboT -= dt * (bike.airborne ? 0.2 : 1); if (S.comboT <= 0) S.combo = 1; }
  // tricks
  if (mode === 'race') racing(dt);
  const near = bike.landing && bike.landing.t < 0.28; if (bike.airborne && inp.trick && bike.airTime > 0.12) { if (curTrick !== inp.trick && trickAmt < 0.25) curTrick = inp.trick; if (curTrick === inp.trick) { trickAmt = Math.min(1, trickAmt + dt / 0.30); if (trickAmt >= 1 && !S.slowed && bike.landing && bike.landing.t > 0.45) { S.slowed = true; slowT = 0.42; } if (trickAmt > 0.7) S.held[curTrick] = (S.held[curTrick] || 0) + dt; } else trickAmt = Math.max(0, trickAmt - dt / 0.22); } else { trickAmt = Math.max(0, trickAmt - dt / (near ? 0.18 : 0.24)); if (!trickAmt) curTrick = null; }
  if (bike.airborne && Math.abs(bike.ps) > 1.05) S.whipT += dt; if (bike.airborne) S.maxWhip = Math.max(S.maxWhip, Math.abs(bike.ps) / 1.02);
  const wh = bike.R.on && !bike.F.on && bike.rel > 0.25 && bike.speed > 3; if (wh) S.wheelie += dt; else { if (S.wheelie > 1.2) { const p = Math.round(S.wheelie * 220 * S.combo / 10) * 10; S.score += p; S.comboT = Math.max(S.comboT, 5); say('Wheelie', `${S.wheelie.toFixed(1)} s  ·  ${fmt(p)}`); } if (!bike.airborne) S.wheelie = 0; }
  if (mode === 'score' && !S.over) { S.clock -= dt; if (S.clock <= 0 && !bike.airborne) { S.over = true; finish(`${fmt(S.score)} points`, `Best ${fmt(Math.max(S.best.score || 0, S.score))}`); } }
  if (mode === 'lap') { const [k, d] = nearestTrack(bike.pos[0], bike.pos[2]), N = field.info.track.length; if (d < 9) { const ahead = (k - S.checkpoint + N) % N; if (ahead > 0 && ahead < 40) { if (!S.lapOn && k > 6 && k < 60) { S.lapOn = true; S.lapT = 0; } if (k < S.checkpoint && S.lapOn) { const t = S.lapT, best = S.best[bk('lap')] || 0, nb = !best || t < best; if (nb) { S.best[bk('lap')] = t; store.set('best', S.best); } ghostLap(t, nb); say('Lap ' + tm(t), nb ? 'new best' : `best ${tm(best)}`, 'win'); S.lapT = 0; audio.play('crowd_cheer_1', 0.6); } S.checkpoint = k; } } if (S.lapOn) S.lapT += dt; }
}
// ------------------------------------------------------------------ ghost: your best lap, recorded 20 times a second and ridden beside you
const GT = 1 / 20, GK = Object.keys(TRICKS), r3 = (v) => Math.round(v * 1000) / 1000;
const ghost = { rec: [], best: null, i: 0, alpha: false };
function ghostLoad() { if (ghost.best === null) { const g = store.get(bk('ghost'), false); ghost.best = g && g.v === 1 && Array.isArray(g.f) && g.f.length > 40 && S.best[bk('lap')] && Math.abs(g.t - S.best[bk('lap')]) < 0.02 ? g : false; } ghost.rec = []; if (ghost.best) rivals.load().then(() => ghostLook(mode === 'lap')).catch(() => {}); }
function ghostLook(on) { const g = rivals.list[2]; if (!g || ghost.alpha === on) return; ghost.alpha = on; g.g.traverse((m) => { if (!m.isMesh) return; for (const q of [m.material].flat()) { q.userData.op ??= q.opacity; q.alphaHash = on; q.opacity = on ? q.userData.op * 0.42 : q.userData.op; q.needsUpdate = true; } }); g.noShadow = on; g.sh = undefined; }
function ghostRec(s, r) { if (!S.lapOn || S.lapT < ghost.rec.length * GT || ghost.rec.length > 6000) return; ghost.rec.push([...s.origin.toArray(), ...s.q.toArray(), s.cF, s.cR, s.st, s.sF, s.sR, r.speed || 0, r.thr || 0, r.brake || 0, r.lean || 0, r.air ? 1 : 0, r.trick ? GK.indexOf(r.trick) + 1 : 0, r.amt || 0, r.steer || 0, r.roll || 0, r.gload ?? 1, r.preload ? 1 : 0].map(r3)); }
function ghostLap(t, nb) { if (nb && ghost.rec.length > 40 && ghost.rec.length * GT > t - 0.3) { ghost.best = { v: 1, t, f: ghost.rec }; store.set(bk('ghost'), ghost.best); rivals.load().then(() => ghostLook(mode === 'lap')).catch(() => {}); } ghost.rec = []; }
function ghostState() {
  const f = ghost.best && ghost.best.f; if (!f || !ghost.alpha) return null; const x = (S.lapOn ? S.lapT : 0) / GT, i = Math.min(Math.floor(x), f.length - 2), k = clamp(x - i, 0, 1), a = f[i], b = f[i + 1], m = a.map((v, j) => v + (b[j] - v) * k);
  const q = new THREE.Quaternion(a[3], a[4], a[5], a[6]).slerp(new THREE.Quaternion(b[3], b[4], b[5], b[6]), k);
  return { o: m.slice(0, 3), q: q.toArray(), cF: m[7], cR: m[8], st: m[9], sF: m[10], sR: m[11], sp: m[12], r: { speed: m[12], thr: m[13], brake: m[14], clutch: 0, lean: m[15], air: a[16] > 0.5, trick: GK[a[17] - 1] || null, amt: a[17] ? m[18] : 0, steer: m[19], roll: m[20], gload: m[21], preload: a[22] > 0.5, rough: false, rpm: 6000, dust: 0.3, look: 0 } };
}
function finish(a, b, rows = null) { const tb = $('#table'); tb.innerHTML = ''; if (rows) rows.forEach((r, i) => { const li = document.createElement('li'); if (r.n === 'You') li.className = 'me'; for (const x of [i + 1, r.no, r.n, r.sc !== undefined ? one(r.sc) : r.pts !== undefined ? `${r.pts} pts (+${r.got})` : (r.est ? 'about ' : '') + tm(r.t)]) { const s = document.createElement('span'); s.textContent = x; li.append(s); } tb.append(li); }); state = 'over'; document.body.dataset.state = 'pause'; $('#overkind').textContent = cup ? 'Championship' : mode === 'air' ? 'Big air' : rows ? 'Race' : 'Time'; $('#over [data-go=restart]').textContent = cup ? (cup.round < ROUNDS.length ? 'Next round' : 'New championship') : 'Go again'; $('#overbig').textContent = a; $('#oversub').textContent = b; show('over'); $('#over button').focus(); audio.play('crowd_cheer_1', 0.7); }

// ------------------------------------------------------------------ presentation of one state (live or replay)
let lastRiderSt = null;
function present(s, r, dt) {
  const origin = s.origin; model.update({ q: s.q, origin, cF: s.cF, cR: s.cR, steer: s.st, spinF: s.sF, spinR: s.sR, brake: r.brake, clutch: r.clutch || 0, rpm: r.rpm, dust: r.dust }, dt);
  const m = visAt(origin); dirtU.uSunVis.value = damp(dirtU.uSunVis.value, m, 14, dt);
  if (rider.ok) { if (r.rag) rider.ragdoll(Object.fromEntries(Object.entries(r.rag).map(([k, v]) => [k, V(...v)]))); else rider.update({ ...r, bike: model, q: s.q, origin, dt }); }
}
let maskPix = null; function visAt(p) { // baked terrain shadow at the bike
  if (opts.time === 'night') return 1;
  const t = U.uAO.value.image, N = t.width, i = clamp(Math.round((p.x / 1024 + 0.5) * N), 0, N - 1), j = clamp(Math.round((p.z / 1024 + 0.5) * N), 0, N - 1), o = (j * N + i) * 4; return (opts.time === 'golden' ? t.data[o + 1] : t.data[o + 2]) / 255; }
function liveFrame(dt) {
  const a = S.curS ? mix(prev, S.curS, clamp(acc / H, 0, 1)) : prev; let s = a, r;
  if (crashT && rag.bike) { const b = rag.bike; s = { ...a, q: b.q.clone(), origin: b.pos.clone().sub(V(0, 0.55, 0).applyQuaternion(b.q)), cF: 0.03, cR: 0.03, st: 0.3 }; r = { rag: Object.fromEntries(Object.entries(rag.p).map(([k, v]) => [k, v.toArray()])), brake: 0, rpm: 0, dust }; }
  else { s.origin = a.p.clone().sub(V(0, SPEC.com[1], SPEC.com[2]).applyQuaternion(a.q)); const gl = bike.nOn ? (bike.F.N + bike.R.N) / (SPEC.mass * 9.81) : 0.25; gload = damp(gload, gl, 20, dt); const idle = state === 'menu';
    r = { speed: bike.speed, thr: inp.throttle, brake: inp.brake, clutch: bike.shift > 0 || bike.speed < 1.5 ? 1 : 0, lean: inp.lean, air: bike.airborne && bike.airTime > 0.1, trick: curTrick, amt: smooth(0, 1, trickAmt), preload: inp.preload || (bike.airborne && bike.airTime < 0.1), steer: inp.steer * (bike.airborne ? 0.4 : 1), roll: bike.airborne ? 0 : bike.ph, gload, rough: bike.nOn && Math.abs(bike.R.cd) + Math.abs(bike.F.cd) > 1.6, rpm: bike.rpm, dust, poseLock: idle ? 'idle' : null, look: bike.airborne && bike.landing ? 0.10 : 0 }; }
  return [s, r];
}

// ------------------------------------------------------------------ cameras
const CUT = () => { camS.cut = true; post.mb.cut(); };
function camera(dt, s, vel, info) {
  const p = s.origin.clone().add(V(0, 0.95, 0)), f = V(0, 0, 1).applyQuaternion(s.q), sp = vel.length(), cs = camS; let fov = 60, tgt, pos, k = 1; let dof = 0, dofR = 3;
  const firstPersonView = () => { // eyes inside the helmet: the neck filters the bike's shake, leans with it, looks into turns and spots the landing
    if (cs.cut || !cs.hq) { cs.hq = s.q.clone(); cs.eye = null; cs.yaw = cs.nod = 0; }
    const e = new THREE.Euler().setFromQuaternion(s.q, 'YXZ'), up = V(0, 1, 0).applyQuaternion(s.q).y, steady = info.air ? clamp(1 - Math.abs(e.x) * 1.1, 0, 1) * clamp(up * 2 - 0.6, 0, 1) : 1;
    const eased = new THREE.Quaternion().setFromEuler(new THREE.Euler(e.x * lerp(1, 0.72, steady), e.y, e.z * lerp(1, 0.62, steady), 'YXZ')); cs.hq.slerp(eased, 1 - Math.exp(-(info.air ? 20 : 13) * dt));
    const inv = s.q.clone().invert(), head = info.bar ? V(0, 1.345, 0.36) : rider.ok ? rider.B.head.getWorldPosition(V()).sub(s.origin).applyQuaternion(inv).add(V(0, 0.13, -0.17)) : V(0, 1.6, -0.1);
    if (!cs.eye) cs.eye = head.clone(); cs.eye.x = damp(cs.eye.x, head.x, 14, dt); cs.eye.y = damp(cs.eye.y, head.y, 11, dt); cs.eye.z = damp(cs.eye.z, head.z, 14, dt);
    let yaw = clamp(-(s.st || 0) * 0.55 - (info.roll || 0) * 0.30, -0.45, 0.45), nod = info.bar ? -0.14 : -0.42 - clamp((gload || 1) - 1, -0.6, 2) * 0.035;
    if (info.land && info.air && steady > 0.5) { const d = info.land.clone().sub(s.origin).applyQuaternion(cs.hq.clone().invert()); if (d.z > 1) { yaw += clamp(Math.atan2(d.x, d.z), -0.5, 0.5) * 0.5; nod += clamp(Math.atan2(d.y - 1, d.z), -0.6, 0.1) * 0.22; } }
    cs.yaw = damp(cs.yaw || 0, yaw, 5, dt); cs.nod = damp(cs.nod || 0, nod, 7, dt); const look = cs.hq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-cs.nod, cs.yaw, 0, 'YXZ')));
    pos = cs.eye.clone().applyQuaternion(s.q).add(s.origin); tgt = pos.clone().add(V(0, 0, 1).applyQuaternion(look)); cam.up.set(0, 1, 0).applyQuaternion(look); fov = opts.fov + clamp(sp - 8, 0, 20) * 0.35; cs.cut = true;
  };
  if (info.menu) { const t = time * 0.07 + 0.2, a = 2.45 + 1.05 + Math.sin(t) * 0.42; const R = 3.55 + Math.sin(t * 0.7) * 0.35; pos = V(p.x + Math.sin(a) * R, 0, p.z + Math.cos(a) * R); pos.y = field.terrain(pos.x, pos.z) + 0.78 + Math.sin(t * 1.3) * 0.18; const wide = innerWidth > innerHeight; const rt = V(Math.cos(a), 0, -Math.sin(a)); tgt = p.clone().add(V(0, -0.10 - (wide ? 0 : -0.1), 0)).addScaledVector(rt, wide ? -0.78 : 0); if (!wide) tgt.y -= 0.55; fov = wide ? 40 : 58; dof = tier.ao ? 2.4 : 0; dofR = 2.4; cs.cut = true; }
  else if (info.body && info.cam !== 3 && !info.cine) { // crash: swing out to the side, low, holding both the rider and the bike in frame
    const B = info.body, d = B.distanceTo(p); if (!cs.cr) { cs.cr = { t: 0, m: p.clone(), d: (cs.dir || f).clone().setY(0).normalize() }; const rt = V(cs.cr.d.z, 0, -cs.cr.d.x), a = p.clone().addScaledVector(rt, 6), b = p.clone().addScaledVector(rt, -6); cs.cr.s = field.hit(a.x, a.y - 0.5, a.z, 1.5) || field.terrain(a.x, a.z) > field.terrain(b.x, b.z) + 0.8 ? -1 : 1; }
    const c = cs.cr; c.t += dt; const m = B.clone().lerp(p, 0.30 * clamp(1.6 - d / 9, 0, 1)); c.m.copy(m); const sw = smooth(0.05, 1.5, c.t), R = lerp(4.2, 5.0, sw) + Math.min(d, 7) * 0.42, an = Math.atan2(-c.d.x, -c.d.z) + c.s * (0.25 + sw * 1.05 + c.t * 0.05);
    pos = V(m.x + Math.sin(an) * R, 0, m.z + Math.cos(an) * R); pos.y = Math.max(m.y + 0.75, field.terrain(pos.x, pos.z) + 0.65); for (let i = 0; i < 5 && !clear(pos, m); i++) pos.y += 0.5; tgt = m; fov = 46; dof = tier.ao ? 0.8 : 0; dofR = 4; vel = info.bodyV || vel; cam.up.set(0, 1, 0); }
  else if (info.cam === 2 && !info.crash) firstPersonView();
  else if (info.cam === 3 || info.cine) { // trackside long lens
    cs.spotT -= dt; const d = cs.spot ? cs.spot.distanceTo(p) : 1e9; const dir = sp > 2 ? vel.clone().setY(0).normalize() : f.clone().setY(0).normalize();
    if (!cs.spot || cs.cut || (cs.spotT < 0 && d > 26 && cs.spot.clone().sub(p).dot(dir) < 0) || d > 70) { const L = info.land || p.clone().addScaledVector(dir, clamp(sp * 1.15, 7, 26)); cs.side = Math.random() < 0.5 ? -1 : 1; const rt = V(dir.z, 0, -dir.x), off = 5 + Math.random() * 5; for (let n = 0; n < 6; n++) { const c = L.clone().addScaledVector(rt, cs.side * (off + n)); c.y = Math.max(field.height(c.x, c.z), 0) + 0.55 + Math.random() * 1.1; c.y = Math.max(c.y, field.height(c.x, c.z) + 0.5); cs.spot = c; if (!field.hit(c.x, c.y, c.z, 0.6) && clear(c, p)) break; cs.side *= -1; } cs.spotT = 1.6; CUT(); }
    pos = cs.spot; tgt = p; const D = pos.distanceTo(p); fov = clamp(2 * Math.atan(2.5 / D) * 57.3, 11, 62); dof = tier.ao ? clamp(14 / D + 1.0, 0, 3) : 0; dofR = 2.4 + D * 0.12; cam.up.set(0, 1, 0); }
  else { // chase
    const close = info.cam === 1; let dir = sp > 2.2 ? vel.clone() : f.clone(); if (info.crash) dir = cs.dir ? cs.dir.clone() : dir; dir.y = 0; if (dir.lengthSq() < 0.01) dir.copy(cs.dir || V(0, 0, 1)); dir.normalize(); cs.dir ||= dir.clone(); if (cs.cut) cs.dir.copy(f).setY(0).normalize(); const kk = info.air ? 2.2 : 5.2; cs.dir.lerp(dir, 1 - Math.exp(-kk * dt)).normalize();
    const back = (close ? 2.5 : info.far ? 6.2 : 3.5) + sp * (close ? 0.010 : 0.030) + (info.air ? 0.6 : 0), up = (close ? 0.36 : info.far ? 1.55 : 0.72) + (info.air ? -0.30 : 0); const base = p.clone(); pos = base.clone().addScaledVector(cs.dir, -back); pos.y += up; tgt = p.clone().addScaledVector(cs.dir, 1.6); tgt.y += info.air ? -0.12 : 0.18; if (info.air && info.land) tgt.lerp(info.land, 0.10); fov = (close ? 60 : 57) + sp * 0.50; k = 1; { cs.rl = damp(cs.rl || 0, info.air ? 0 : (info.roll || 0) * 0.13, 5, dt); const R = V(-cs.dir.z, 0, cs.dir.x); cam.up.set(0, 1, 0).addScaledVector(R, Math.sin(cs.rl)).normalize(); }
    const g = field.terrain(pos.x, pos.z) + 0.45; if (pos.y < g) pos.y = g;
  }
  if (intro > 0 && info.cam < 2 && !info.menu && !info.crash) { // crane down from the front of the bike into the chase view
    const k = 1 - smooth(0, 1, intro / 3.4), d = cs.dir, th = Math.atan2(-d.x, -d.z) + (1 - k) * 2.5, R = lerp(6.5, pos.clone().sub(p).setY(0).length(), k); pos.set(p.x + Math.sin(th) * R, 0, p.z + Math.cos(th) * R); pos.y = Math.max(field.terrain(pos.x, pos.z) + 0.4, p.y + lerp(-0.35, cs.pos ? 0.72 : 0.72, k) + Math.sin(k * Math.PI) * 1.5); tgt.lerp(p, 1 - k); fov = lerp(38, fov, k); cs.cut = true; }
  if (!info.body) cs.cr = null;
  if (cs.cut) { cs.pos.copy(pos); cs.look.copy(tgt); cs.fov = fov; cs.cut = false; cs.vy = 0; if (info.cam < 2) post.mb.cut(); }
  else { const lag = 1 - Math.exp(-13 * dt), v = V().copy(vel).multiplyScalar(dt * 0.9); if (!info.cine && info.cam < 2) cs.pos.add(v), cs.look.add(v); cs.pos.x += (pos.x - cs.pos.x) * lag; cs.pos.z += (pos.z - cs.pos.z) * lag; cs.pos.y += (pos.y - cs.pos.y) * (1 - Math.exp(-(info.air ? 7 : 8.5) * dt)); cs.look.lerp(tgt, 1 - Math.exp(-(info.cine || info.cam === 3 ? 13 : 15) * dt)); cs.fov = damp(cs.fov, fov, 5, dt); }
  cs.shake = damp(cs.shake, 0, 6, dt); const q = cs.shake + (info.cam < 3 && !info.menu && !info.cine && !info.air ? clamp((sp - 10) / 26, 0, 1) * 0.010 : 0), n = (a) => Math.sin(time * a) * 0.6 + Math.sin(time * a * 1.73 + 2) * 0.4;
  cam.position.copy(cs.pos).add(V(n(41) * q * 0.4, n(53) * q * 0.5, n(47) * q * 0.4)); const gy = field.height(cam.position.x, cam.position.z, cam.position.y) + 0.22; if (cam.position.y < gy) cam.position.y = gy; cam.lookAt(cs.look); { const nr = !info.menu && info.cam === 2 && !info.crash ? 0.27 : nearD; if (cam.near !== nr) { cam.near = nr; cam.updateProjectionMatrix(); } } if (Math.abs(cam.fov - cs.fov) > 0.01) { cam.fov = cs.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  wearer(!info.menu && info.cam === 2 && !info.crash);
  post.focus(cam.position.distanceTo(info.body || p), dofR, dof);
}
/** The only place that hides the player's head and chest, and only while the camera really sits behind the goggles. Every view must go through it. */
function wearer(fp) {
  rider.firstPerson?.(fp); U.uFP.value.set(cam.position.x, cam.position.y, cam.position.z, fp ? 0.47 : 0); if (fp && rider.B && rider.B.chest) { rider.B.chest.getWorldPosition(_fc); U.uFC.value.set(_fc.x, _fc.y, _fc.z, 0.3); }
  if (camS.fp !== fp) { camS.fp = fp; info2.fp = fp; document.body.classList.toggle('fpp', fp); } if (fp) $('#goggle').style.setProperty('--dirt', dust.toFixed(2));
}
function clear(a, b) { for (let i = 1; i < 12; i++) { const t = i / 12, y = lerp(a.y, b.y, t); if (field.terrain(lerp(a.x, b.x, t), lerp(a.z, b.z, t)) > y - 0.1) return false; } return true; }

// ------------------------------------------------------------------ replay and photo
const pack = (s, r, vel) => ({ o: s.origin.toArray(), q: s.q.toArray(), cF: s.cF, cR: s.cR, st: s.st, sF: s.sF, sR: s.sR, r: { ...r }, v: vel.toArray(), w: { rp: [...bike.R.p], fp: [...bike.F.p], rOn: bike.R.on ? 1 : 0, fOn: bike.F.on ? 1 : 0, slip: bike.R.slip, lat: bike.lat, surf: bike.surf }, dt: 0 });
function openReplay() { if (frames.length < 60) { say('Nothing to replay yet', 'ride first', 'quiet'); return; } state = 'replay'; document.body.dataset.state = 'replay'; show('replay'); rep.t = Math.max(0, frames.length / 60 - 9); rep.paused = false; rep.speed = 1; camS.cut = true; camS.spot = null; $('#crash').classList.remove('on'); fx.clear(); }
function openPhoto() { state = 'photo'; document.body.dataset.state = 'photo'; show('photo'); ph.on = true; ph.from = 'play'; const s = lastS; ph.t.copy(s.origin).add(V(0, 0.9, 0)); const d = cam.position.clone().sub(ph.t); ph.r = camS.fp ? 3.6 : clamp(d.length(), 1.6, 12); ph.a = Math.atan2(d.x, d.z); ph.e = Math.asin(clamp(d.y / ph.r, -0.2, 1)); ph.fov = 42; audio.volume(0.0); }
const ph = { on: false, a: 0, e: 0.2, r: 4, t: V(), fov: 42, bokeh: 1.4, roll: 0 };
// ------------------------------------------------------------------ garage: paint for the bike and the riding gear
const PAINTS = [['Factory', 0x0a36cf, 0xd4ff12], ['Ember', 0xb3080c, 0xffc21a], ['Violet', 0x4a12b8, 0x2ff0d0], ['Lagoon', 0x007f8c, 0xff6a13], ['Solar', 0xf2a900, 0x101319], ['Rose', 0xe0156f, 0x7fe3ff], ['Stealth', 0x0e1014, 0xff4a12], ['Frost', 0x8fb4c9, 0x0a36cf]];
function applyPaint() { for (const k of ['bike', 'kit']) { const p = PAINTS[opts[k + 'Paint'] | 0] || PAINTS[0]; paint[k].uPA.value.set(p[1]); paint[k].uPB.value.set(p[2]); } }
function garage() {
  for (const k of ['bike', 'kit']) { const box = $('#g-' + k); box.innerHTML = ''; PAINTS.forEach((p, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'sw'; b.setAttribute('aria-pressed', String((opts[k + 'Paint'] | 0) === i)); const c = document.createElement('i'), h = (v) => '#' + v.toString(16).padStart(6, '0'); c.style.background = `linear-gradient(115deg,${h(p[1])} 62%,${h(p[2])} 62%)`; b.append(c, p[0]);
    b.addEventListener('click', () => { opts[k + 'Paint'] = i; store.set('opts', opts); applyPaint(); [...box.children].forEach((q, j) => q.setAttribute('aria-pressed', String(j === i))); audio.play('ui_click', 0.6, 1.2); }); box.append(b); }); }
  show('garage');
}
// ------------------------------------------------------------------ live gaps: to the ghost on a lap, to the nearest rival in a race
const gap = { k: -1, v: null, t: 0 };
function ghostTimes() { const g = ghost.best; if (!g) return null; if (g !== gap.src) { gap.src = g; const N = field.info.track.length, T = gap.gt = new Float32Array(N).fill(-1); let last = -1; for (let i = 0; i < g.f.length; i += 2) { const [k, d] = nearestTrack(g.f[i][0], g.f[i][2]); if (d < 11 && k > last && (last < 0 || k - last < 40)) { for (let j = Math.max(last + 1, k - 39); j <= k; j++) T[j] = i * GT; last = k; } } } return gap.gt; }
function liveGap() {
  const e = $('#gap'), put = (txt, good) => { e.textContent = txt; e.className = good ? 'good' : 'bad'; };
  if (mode === 'lap') { const T = S.lapOn && ghostTimes(); if (!T) { e.textContent = ''; return; } if (S.checkpoint === gap.k) return; gap.k = S.checkpoint; if (T[gap.k] < 0 || S.lapT < 1) return; const d = S.lapT - T[gap.k]; put(`${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`, d <= 0); return; }
  if (mode === 'air') return; if (mode !== 'race' || S.over) { e.textContent = ''; return; } if (S.raceT <= 0) { e.textContent = ''; gap.k = -1; gap.me = []; for (const r of rivals.list) r.pt = []; return; }
  for (const r of rivals.list) { const p = r.drv.prog; if (r.pt && r.pt[p] === undefined) r.pt[p] = S.raceT; } const p = S.prog; if (!gap.me || p === undefined) return; const fresh = p !== gap.k; if (fresh) { gap.me[p] = S.raceT; gap.k = p; } if (S.raceT < 6) return;
  const L = rivals.list.filter((r) => !r.done), up = L.filter((r) => r.drv.prog > p).sort((a, b) => a.drv.prog - b.drv.prog)[0], dn = L.filter((r) => r.drv.prog <= p).sort((a, b) => b.drv.prog - a.drv.prog)[0];
  const at = (h, q) => { for (let i = q; i > q - 12; i--) if (h[i] !== undefined) return h[i]; };
  if (up) { const t = fresh && at(up.pt, p); if (t) put(`+${(S.raceT - t).toFixed(1)}  ${up.team.name}`, false); } else if (dn) { const q = dn.drv.prog, t = q !== gap.q && at(gap.me, q); gap.q = q; if (t) put(`−${(S.raceT - t).toFixed(1)}  ${dn.team.name}`, true); } else e.textContent = '';
}
function closeOverlay() { const was = state; if (was === 'photo' && ph.from === 'replay') { state = 'replay'; document.body.dataset.state = 'replay'; show('replay'); return; } document.body.classList.remove('nohud'); if (S.over && !(S.finT > 0)) { state = 'over'; document.body.dataset.state = 'pause'; show('over'); camS.cut = true; fx.clear(); return; } state = 'play'; document.body.dataset.state = 'play'; show(null); camS.cut = true; audio.volume(opts.volume); if (was === 'replay') fx.clear(); }
let drag = null; canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointermove', (e) => { if (!drag || state !== 'photo') return; ph.a -= (e.clientX - drag[0]) * 0.006; ph.e = clamp(ph.e + (e.clientY - drag[1]) * 0.005, -0.35, 1.45); drag = [e.clientX, e.clientY]; }); canvas.addEventListener('pointerup', () => { drag = null; }); canvas.addEventListener('wheel', (e) => { if (state === 'photo') { ph.r = clamp(ph.r * (1 + Math.sign(e.deltaY) * 0.08), 0.9, 30); e.preventDefault(); } }, { passive: false });

// ------------------------------------------------------------------ main loop
let rst = null, intro = 0; let last = 0, lastS = null, fps = 60, slowFrames = 0, tuneT = 0;
function frame(now) {
  requestAnimationFrame(frame); let dt = Math.min((now - last) / 1000, 0.1); last = now; if (dt <= 0 || state === 'boot' || document.hidden) return; tick(dt, true);
  fps = lerp(fps, 1 / dt, 0.05); tuneT += dt; if ((fpsT += dt) > 0.5) { fpsT = 0; $('#fps').textContent = opts.fps ? `${Math.round(fps)} fps, ${canvas.width}×${canvas.height}, ${gpu}` : ''; } if (tuneT > 1.5 && (state === 'play' || state === 'menu') && !Q.has('dpr')) { tuneT = 0; const o = scaleDyn; if (fps < 47) scaleDyn = Math.max(0.5, scaleDyn - 0.1); else if (fps > 58.5 && scaleDyn < 1) scaleDyn = Math.min(1, scaleDyn + 0.05); if (o !== scaleDyn) resize(); }
}
function tick(dt, draw) {
  slowT = Math.max(0, slowT - dt); const want = state === 'play' && slowT > 0 ? 0.32 : 1; slow = damp(slow, want, 7, dt); const g = dt * slow; time += dt; let s, r, vel, info = {}; if (state !== 'play') padMenu(dt); else padGround(dt);
  if (state === 'play' || state === 'menu') {
    if (state === 'play') { mudFrom(g); readInput(g); if (intro > 0) { intro -= dt; if (inp.throttle || inp.brake || inp.steer) intro = Math.min(intro, 0.9); } document.body.classList.toggle('cine', intro > 0.4); } else Object.assign(inp, { throttle: 0, brake: 0, rear: 0, steer: 0, lean: 0, spin: 0, preload: false, trick: null });
    if (mode === 'race' && state === 'play' && S.raceT < 0) { S.rev = inp.throttle; Object.assign(inp, { throttle: 0, brake: 1, steer: 0, lean: 0, preload: false }); } else S.rev = 0;
    if (state === 'play' && rivals.on) { const ev = []; rivals.update(g, S.raceT, bike, S.prog || 0, ev, crashT ? rag : null); for (const e of ev) if (e.r.d < 60) { if (e.type === 'hit') { audio.play('land_thud_1', clamp(e.v / 14, 0.1, 0.8) * clamp(8 / (e.r.d + 6), 0, 0.7), 0.9 + Math.random() * 0.3, 0.22); fx.burst(e.p.toArray(), [e.vel.x, e.vel.y, e.vel.z], clamp(e.v / 18, 0.1, 0.45), 0.42); } else if (e.type === 'crash') { audio.play('crash_2', clamp(12 / (e.r.d + 6), 0.05, 0.7)); fx.burst(e.r.bike.pos.map((v, i) => (i === 1 ? field.height(e.r.bike.pos[0], e.r.bike.pos[2], v) : v)), e.r.bike.vel, 0.7, 0.5); } else { audio.play('land_thud_2', clamp(e.vn / 12, 0, 1) * clamp(8 / (e.r.d + 6), 0, 0.6)); if (e.vn > 2.5) fx.burst(e.r.bike.R.p, e.r.bike.vel, clamp(e.vn / 14, 0, 0.8)); } } if (rivals.hit) { rumble(clamp(rivals.hit / 8, 0.2, 0.8), 0.4, 140); camS.shake = Math.max(camS.shake, clamp(rivals.hit / 20, 0.05, 0.3)); audio.play('land_thud_1', clamp(rivals.hit / 8, 0.15, 0.7), 1.3, 0.3); rivals.hit = 0; } }
    if (!bike.crashed) { simulate(g); if (state === 'play') scoring(g); } else if (mode === 'race' && state === 'play') racing(g); if (mode === 'air' && state === 'play') airTick(g);
    if (crashT) { crashT += dt; if (rag.p) { rag.step(g); for (const h of rag.hits) { if (h.v > 3) { audio.play(h.k === 'bike' ? 'crash_2' : 'land_thud_1', clamp(h.v / 14, 0.1, 0.8), 0.9 + Math.random() * 0.3, 0.22); if (h.v > 4 && crashT > (rag.puffT || 0)) { rag.puffT = crashT + 0.09; const u = h.k === 'bike' ? rag.bike.v : rag.vel(); fx.burst(h.p.toArray(), [u.x, u.y, u.z], clamp(h.v / 18, 0.1, 0.45), 0.42); } } } rag.hits.length = 0; } if (crashT > 3.6) respawn(); }
    [s, r] = liveFrame(g); vel = crashT && rag.bike ? rag.bike.v : V(...bike.vel); dust = clamp(dust + g * (0.0006 + (bike.R.on ? Math.abs(bike.R.slip) * 0.0004 + bike.speed * 0.00006 : 0)), 0, 0.85);
    if (rivals.on && state === 'play') { rst = rivals.states(g); for (const r of rivals.list) if (r.vis && r.d < 70 && !r.crashT) { const b = r.bike; fx.ride({ rp: b.R.p, fp: b.F.p, rOn: b.R.on ? 1 : 0, fOn: 0, slip: b.R.slip, lat: b.lat, surf: b.surf, speed: b.speed, v: b.vel, f: b.b.Z }, g); } } else if (mode === 'lap' && state === 'play') { ghostRec(s, r); const q = rivals.list[2] && ghostState(); rst = q ? [null, null, q] : null; } else rst = null;
    const L = bike.landing; info = { cam: camMode === 4 ? 0 : camMode === 5 ? 2 : camMode, far: camMode === 4, bar: camMode === 5, menu: state === 'menu', air: bike.airborne && bike.airTime > 0.12, crash: !!crashT, body: crashT && rag.p ? rag.p.hips : null, bodyV: crashT && rag.p ? rag.vel() : null, roll: bike.ph, land: bike.airborne && L ? V(L.x, L.y + 0.6, L.z) : null };
    if (!crashT) { const w = { rp: bike.R.p, fp: bike.F.p, rOn: bike.R.on ? 1 : 0, fOn: bike.F.on ? 1 : 0, slip: bike.R.slip, lat: bike.lat, surf: bike.surf, speed: bike.speed, v: bike.vel, f: bike.b.Z }; fx.ride(w, g); fx.tracks[0].add(bike.F.p, bike.F.on && bike.surf < 2, clamp(bike.F.N / 1500, 0.3, 1)); fx.tracks[1].add(bike.R.p, bike.R.on && bike.surf < 2, clamp(bike.R.N / 1500 + Math.abs(bike.R.slip) * 0.1, 0.35, 1.25)); }
    recAcc += dt; if (state === 'play' && recAcc >= 1 / 60) { recAcc = Math.min(recAcc - 1 / 60, 1 / 60); { const fr = pack(s, r, vel); if (rst) fr.riv = rst; frames.push(fr); } if (frames.length > MAXF) frames.shift(); }
  } else if (state === 'replay') {
    if (!rep.paused) rep.t += dt * rep.speed; const n = frames.length; if (rep.t * 60 >= n - 1) rep.t = 0, camS.spot = null, fx.clear(); const x = clamp(rep.t * 60, 0, n - 1.001), i = Math.floor(x), t = x - i, A = frames[i], B = frames[i + 1] || A; const j = A.o[0] - B.o[0], cut = Math.hypot(j, A.o[2] - B.o[2]) > 3 ? 0 : t;
    s = { origin: V(...A.o).lerp(V(...B.o), cut), q: new THREE.Quaternion(...A.q).slerp(new THREE.Quaternion(...B.q), cut), cF: lerp(A.cF, B.cF, cut), cR: lerp(A.cR, B.cR, cut), st: A.st, sF: lerp(A.sF, B.sF, cut), sR: lerp(A.sR, B.sR, cut) }; r = A.r; vel = V(...A.v); if (rep.cam === 0) { info = { cine: true, cam: 3 }; } else info = { cam: rep.cam === 1 ? 0 : rep.cam === 2 ? 1 : 2, air: r.air, crash: !!r.rag, body: r.rag ? V(...r.rag.hips) : null };
    if (!rep.paused) fx.ride({ ...A.w, speed: r.rag ? 0 : vel.length(), rOn: r.rag ? 0 : A.w.rOn, v: A.v, f: V(0, 0, 1).applyQuaternion(s.q).toArray() }, dt * rep.speed); $('#seek').value = rep.t * 60 / n * 1000; r = { ...r }; rst = A.riv ? A.riv.map((a, k) => { if (!a) return a; const b = B.riv && B.riv[k] || a, c = Math.hypot(a.o[0] - b.o[0], a.o[2] - b.o[2]) > 3 ? 0 : t; return { ...a, o: a.o.map((v, n) => lerp(v, b.o[n], c)), q: new THREE.Quaternion(...a.q).slerp(new THREE.Quaternion(...b.q), c).toArray() }; }) : null;
  } else { s = lastS; r = null; vel = V(); }
  const step = state === 'replay' ? (rep.paused ? 0 : dt * rep.speed) : state === 'play' || state === 'menu' ? g : 0;
  if (r) present(s, r, Math.max(step, 1e-4)); if (rivals.list[2] && (r || rst)) rivals.draw(rst || [], Math.max(step, 1e-4), cam); lastS = s; fx.eye = cam.position; if (step) fx.ambient(s.origin, step); fx.update(step, opts.time === 'night' ? Math.min(world.floodHere || 0, 1.6) : dirtU.uSunVis.value); if (step && !crashT && state !== 'replay' && bike.rpm) fx.exhaust(model.root.localToWorld(model.exhaust.clone()), bike.b, inp.throttle, step);
  if (state === 'photo') { const c = ph; cam.position.set(c.t.x + Math.sin(c.a) * Math.cos(c.e) * c.r, c.t.y + Math.sin(c.e) * c.r, c.t.z + Math.cos(c.a) * Math.cos(c.e) * c.r); const y = field.terrain(cam.position.x, cam.position.z) + 0.15; if (cam.position.y < y) cam.position.y = y; cam.up.set(0, 1, 0); cam.lookAt(c.t); cam.rotateZ(c.roll); cam.fov = c.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); post.focus(c.r, 1.2 + c.r * 0.16, c.bokeh); camS.cut = true; wearer(false); }
  else if (state === 'over') { camera(dt, s, V(), { cam: 0, menu: true, body: null }); } // results: always seen from outside
  else if (state !== 'pause') camera(dt, s, vel, info);
  world.update(cam, s.origin, time);
  rivals.list.forEach((q, i) => { const on = rivals.on && rst && !q.crashT && state !== 'pause' && state !== 'photo' && state !== 'over'; let pan = 0; if (on) { const v = V(...q.bike.pos).applyMatrix4(cam.matrixWorldInverse); pan = v.x / (Math.abs(v.z) + 4); } audio.rival(i, on ? clamp(7 / (q.d + 6), 0, 0.7) * (q.d > 120 ? 0 : 1) : 0, q.bike.rpm, pan); });
  audio.update({ rpm: state === 'replay' ? r.rpm || 1500 : S.rev ? 2200 + S.rev * 6200 : bike.rpm, thr: state === 'replay' ? r.thr || 0 : S.rev || inp.throttle, limiter: bike.limiter, speed: state === 'pause' ? 0 : vel.length(), slip: bike.R.slip, ground: bike.nOn && !crashT && state === 'play', surf: bike.surf, air: bike.airborne, crowd: 0.05 + 0.25 * (S.cheer = damp(S.cheer || 0, 0, 0.5, dt)), slow: state === 'replay' ? rep.speed : slow, dist: info.cam === 3 || state === 'replay' ? cam.position.distanceTo(s.origin) : 0, alive: state !== 'photo' && !(crashT > 0.4) });
  U.uCheer.value = S.cheer || 0; hud(dt); flash = damp(flash, 0, 9, dt);
  if (draw) post.render(state === 'photo' ? 1 : Math.max(dt, 1 / 240), s.origin.clone().add(V(0, 0.85, 0)), { slow: 1 - clamp((slow - 0.32) / 0.68, 0, 1), flash, exposure: world.time.exposure, heat: opts.time === 'noon' ? 0.00085 : opts.time === 'golden' ? 0.0004 : 0, sun: U.uSunDir.value, shaft: opts.time === 'night' ? [0, 0, 0] : opts.time === 'golden' ? [1.5, 1.05, 0.62] : [0.5, 0.48, 0.44], warm: opts.time === 'golden' ? 1 : 0.3, blur: opts.blur && tier.blur && (state === 'play' || (state === 'replay' && !rep.paused)) && info.cam !== 2 });
}

// ------------------------------------------------------------------ HUD and menus
const el = {}; for (const i of ['spd', 'unit', 'gear', 'rev', 'score', 'combo', 'comboBar', 'clock', 'clockL', 'air', 'susF', 'susR']) el[i] = $('#' + i); let hudT = 0;
function hud(dt) {
  el.rev.style.transform = `scaleX(${clamp((bike.rpm - 1000) / 11000, 0, 1).toFixed(3)})`; el.rev.classList.toggle('hot', bike.rpm > 10800); el.susF.style.transform = `scaleY(${clamp(bike.F.c / 0.31, 0.02, 1).toFixed(3)})`; el.susR.style.transform = `scaleY(${clamp(bike.R.c / 0.315, 0.02, 1).toFixed(3)})`;
  hudT += dt; if (hudT < 0.07) return; hudT = 0; minimap(); const mph = opts.units === 'mph'; el.spd.textContent = Math.round((crashT ? 0 : bike.speed) * (mph ? 2.237 : 3.6)); el.unit.textContent = opts.units; el.gear.textContent = bike.speed < 0.8 && !inp.throttle ? 'N' : bike.gear + 1; el.score.textContent = fmt(S.score); el.combo.textContent = S.combo > 1 ? S.combo + 'x' : ''; el.comboBar.style.transform = `scaleX(${S.combo > 1 || S.comboT > 0 ? clamp(S.comboT / 6, 0, 1) : 0})`;
  liveGap(); if (mode === 'score') { el.clock.textContent = tm(Math.max(0, S.clock)).slice(0, -3); el.clockL.textContent = 'time left'; el.clock.classList.toggle('low', S.clock < 15); } else if (mode === 'air' && S.air) { const A = S.air, top = A.them.reduce((a, b) => (b.sc > a.sc ? b : a)); el.clock.textContent = one(A.best); el.clockL.textContent = `best  ·  run ${A.run} of ${AIR_RUNS}`; const g = $('#gap'); g.textContent = A.best > top.sc ? 'leading' : `${one(top.sc)} to beat`; g.className = A.best > top.sc ? 'good' : 'bad'; } else if (mode === 'race') { el.clock.textContent = tm(Math.max(0, S.raceT)); el.clockL.textContent = `lap ${Math.min(RACE_LAPS, S.lap + 1)} of ${RACE_LAPS}`; const pn = $('#place'); pn.firstElementChild.textContent = S.place; pn.children[1].textContent = ord(S.place).slice(-2); } else if (mode === 'lap') { el.clock.textContent = tm(S.lapT); el.clockL.textContent = S.best[bk('lap')] ? 'best ' + tm(S.best[bk('lap')]) : 'lap'; } const a = bike.airborne && bike.airTime > 0.45 && !crashT; el.air.classList.toggle('on', a); if (a) el.air.firstElementChild.textContent = bike.airTime.toFixed(1);
}
let mapBase = null; const mc = $('#map'), mx = mc.getContext('2d');
function minimap() { // the track seen from above with a dot per rider
  if (state !== 'play' || (mode !== 'race' && mode !== 'lap')) return; const W = 176, T = field.info.track, R = Math.min(2, devicePixelRatio || 1);
  if (!mapBase) { mc.width = mc.height = W * R; let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const t of T) { a = Math.min(a, t[0]); b = Math.max(b, t[0]); c = Math.min(c, t[1]); d = Math.max(d, t[1]); } const k = (W - 24) / Math.max(b - a, d - c); mapBase = { X: (x) => W / 2 - (x - (a + b) / 2) * k, Y: (z) => W / 2 - (z - (c + d) / 2) * k }; }
  const { X, Y } = mapBase; mx.setTransform(R, 0, 0, R, 0, 0); mx.clearRect(0, 0, W, W); mx.lineJoin = 'round'; mx.beginPath(); T.forEach((t, i) => (i ? mx.lineTo(X(t[0]), Y(t[1])) : mx.moveTo(X(t[0]), Y(t[1])))); mx.closePath(); mx.lineWidth = 7; mx.strokeStyle = 'rgba(11,13,18,.55)'; mx.stroke(); mx.lineWidth = 3; mx.strokeStyle = '#f3f0e8'; mx.stroke();
  const dot = (x, z, c, r) => { mx.beginPath(); mx.arc(X(x), Y(z), r, 0, 7); mx.fillStyle = c; mx.fill(); mx.lineWidth = 1.5; mx.strokeStyle = '#0b0d12'; mx.stroke(); };
  mx.fillStyle = '#0b0d12'; mx.fillRect(X(T[6][0]) - 6, Y(T[6][1]) - 1.5, 12, 3); if (rivals.on) for (const r of rivals.list) dot(r.bike.pos[0], r.bike.pos[2], r.team.css, 4.5); if (mode === 'lap' && rst && rst[2]) dot(rst[2].o[0], rst[2].o[2], '#ffffff', 4); dot(bike.pos[0], bike.pos[2], '#d4ff12', 5.5);
}
function list() { $('#wayv').textContent = opts.rev ? 'Reverse' : 'Forward'; $('#chal').innerHTML = ''; for (const [id, t] of CH) { const li = document.createElement('li'); li.textContent = t; if (done.has(id)) li.className = 'ok'; $('#chal').append(li); } $('#chaln').textContent = `${done.size} of ${CH.length}`; $('#bScore').textContent = S.best.score ? 'best ' + fmt(S.best.score) : 'two minutes'; $('#bRace').textContent = S.best[bk('race')] ? 'best ' + tm(S.best[bk('race')]) : 'two laps, three rivals'; $('#bAir').textContent = S.best.air ? 'best ' + one(S.best.air) : 'three runs, best one counts'; $('#bCup').textContent = S.best.cup ? (S.best.cup === 1 ? 'champion' : 'best ' + ord(S.best.cup)) : 'three races, day to night'; $('#bLap').textContent = S.best[bk('lap')] ? 'best ' + tm(S.best[bk('lap')]) : '1.7 km'; $('#bFree').textContent = S.best.free ? 'best ' + fmt(S.best.free) : 'no clock'; }
// ------------------------------------------------------------------ mud on the goggles: thrown up by rivals and hard landings, gone with a tear-off (G)
const mud = { n: 0, acc: 0 };
function splat(n, big = 1) {
  if (info2.fp !== true || !opts.goggle) return; const c = $('#mud'); if (!mud.g) { c.width = 960; c.height = 540; mud.g = c.getContext('2d'); } const g = mud.g, R = Math.random;
  for (let i = 0; i < n && mud.n < 90; i++) { mud.n++; const a = R() * 6.283, r = 0.30 + 0.62 * Math.sqrt(R()), x = 480 + Math.cos(a) * r * 500, y = 275 + Math.sin(a) * r * 285, s = (2 + R() ** 3 * 15) * big, col = [70 + R() * 40, 42 + R() * 24, 26 + R() * 14].map(Math.round);
    const b = g.createRadialGradient(x, y, 0, x, y, s * 1.5); b.addColorStop(0, `rgba(${col},.80)`); b.addColorStop(0.55, `rgba(${col},.55)`); b.addColorStop(1, `rgba(${col},0)`); g.fillStyle = b; g.beginPath(); g.ellipse(x, y, s * 1.5, s * (1.0 + R() * 0.6), a, 0, 6.283); g.fill(); for (let k = 0; k < 4; k++) { const q = R() * 6.283, w = s * (1.5 + R() * 2); g.fillStyle = `rgba(${col},.45)`; g.beginPath(); g.arc(x + Math.cos(q) * w, y + Math.sin(q) * w, 0.6 + R() * s * 0.16, 0, 6.283); g.fill(); } }
}
const info2 = { fp: false };
function tearOff(quiet) { if (!mud.n) return; mud.n = 0; const c = $('#mud'); if (quiet) { mud.g.clearRect(0, 0, 960, 540); return; } c.classList.add('off'); setTimeout(() => { mud.g.clearRect(0, 0, 960, 540); c.classList.remove('off'); }, 260); audio.play('land_thud_1', 0.12, 2.4); }
function mudFrom(dt) { // riding in someone's roost
  if (tch.on) $('#tclean').classList.toggle('on', info2.fp && mud.n > 8); if (!info2.fp || !rivals.on) return; const f = bike.b.Z; for (const r of rivals.list) { if (r.crashT || !r.bike.R.on) continue; const dx = r.bike.pos[0] - bike.pos[0], dz = r.bike.pos[2] - bike.pos[2], d = Math.hypot(dx, dz); if (d < 2 || d > 13 || (dx * f[0] + dz * f[2]) / d < 0.86) continue; mud.acc += dt * (1 - d / 14) * (1 + Math.min(Math.abs(r.bike.R.slip), 8) * 0.8); } while (mud.acc > 1) { mud.acc--; splat(1 + Math.floor(Math.random() * 2)); }
}
function syncOpts() { opts.view = viewOf(camMode); document.body.classList.toggle('nogog', !opts.goggle); for (const e of $$('[data-opt]')) { const k = e.dataset.opt; if (e.type === 'checkbox') e.checked = !!opts[k]; else e.value = opts[k]; } }
function wire() {
  $$('button[data-mode]').forEach((b) => b.addEventListener('click', () => startMode(b.dataset.mode))); const go = { resume, menu, restart: () => (cup ? startCup(true) : startMode(mode)), cup: () => startCup(false), way: () => { opts.rev = !opts.rev; store.set('opts', opts); list(); }, garage: () => { back = 'menu'; garage(); }, settings: () => { back = $('.panel.on').id; syncOpts(); show('settings'); }, challenges: () => { back = $('.panel.on').id; list(); show('challenges'); }, credits: () => { back = $('.panel.on').id; show('credits'); }, controls: () => { back = $('.panel.on').id; show('controls'); }, back: () => show(back), closeOverlay, replay: () => { state = 'play'; openReplay(); }, photo: () => { if (state === 'replay') { openPhoto(); ph.from = 'replay'; } else { state = 'play'; openPhoto(); } }, playpause: () => { rep.paused = !rep.paused; }, full: () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {}); } }; let back = 'menu';
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => go[b.dataset.go]()));
  $$('[data-opt]').forEach((e) => e.addEventListener('change', async () => { const k = e.dataset.opt; opts[k] = e.type === 'checkbox' ? e.checked : e.type === 'range' ? Number(e.value) : e.value; store.set('opts', opts); if (k === 'view' && viewOf(camMode) !== opts.view) toggleView(); if (k === 'goggle') syncOpts(); if (k === 'volume') audio.volume(opts.volume); if (k === 'assist') bike.assist = opts.assist ? 1 : 0; if (k === 'time') await setTime(); if (k === 'quality') $('#reload').classList.add('on'); }));
  $('#viewb').addEventListener('click', (e) => { toggleView(); e.currentTarget.blur(); }); setCam(camMode, true);
  $('#reload').addEventListener('click', () => location.reload()); $('#seek').addEventListener('input', (e) => { rep.t = e.target.value / 1000 * frames.length / 60; camS.spot = null; }); $$('[data-speed]').forEach((b) => b.addEventListener('click', () => { rep.speed = Number(b.dataset.speed); $$('[data-speed]').forEach((q) => q.classList.toggle('sel', q === b)); })); $$('[data-rcam]').forEach((b) => b.addEventListener('click', () => { rep.cam = Number(b.dataset.rcam); camS.spot = null; camS.cut = true; $$('[data-rcam]').forEach((q) => q.classList.toggle('sel', q === b)); }));
  $('#pfov').addEventListener('input', (e) => { ph.fov = 90 - e.target.value; }); $('#pbok').addEventListener('input', (e) => { ph.bokeh = Number(e.target.value); }); $('#prol').addEventListener('input', (e) => { ph.roll = Number(e.target.value); });
  if (touch || Q.has('touch')) { tch.on = true; document.body.classList.add('touch'); const st = $('#stick'), nub = st.firstElementChild; let id = null; const mv = (e) => { const r = st.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / R, y = (e.clientY - r.top - R) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } nub.style.transform = `translate(${x * R * 0.6}px,${y * R * 0.6}px)`; tch.x = Math.abs(x) < 0.15 ? 0 : x; tch.y = Math.abs(y) < 0.3 ? 0 : y; }; st.addEventListener('pointerdown', (e) => { id = e.pointerId; st.setPointerCapture(id); mv(e); }); st.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); }); const up = () => { id = null; tch.x = tch.y = 0; nub.style.transform = ''; }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    $$('[data-touch]').forEach((b) => { const k = b.dataset.touch, on = (v) => { b.classList.toggle('dn', !!v); if (k === 'gas') tch.gas = v; else if (k === 'brake') tch.brake = v; else if (k === 'pre') tch.pre = !!v; else tch.trick = v ? k : null; }; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); on(1); }); b.addEventListener('pointerup', () => on(0)); b.addEventListener('pointercancel', () => on(0)); }); }
  $('#tmenu').addEventListener('click', () => pause()); $('#treset').addEventListener('click', () => { if (state === 'play') respawn(); }); $('#tclean').addEventListener('click', () => tearOff());
}

// ------------------------------------------------------------------ boot
async function boot() {
  expect(64); onProgress((p) => { $('#bar').style.transform = `scaleX(${p})`; });
  try {
    field = await loadField(); world = new World(renderer, scene, field, tier); model = new BikeModel(scene, tier); rider = new Rider(scene, tier); bike = new Bike(field); rag = new Ragdoll(field); rivals = new Rivals(scene, field, tier, visAt); applyPaint(); const thin = () => { const min = tier.fine ? 0.018 : 0.05; model.root.updateMatrixWorld(true); model.root.traverse((m) => { if (!m.isMesh || m.isInstancedMesh || !m.castShadow) return; const g = m.geometry; g.boundingSphere || g.computeBoundingSphere(); if (g.boundingSphere.radius * m.getWorldScale(V()).x < min) m.castShadow = false; }); }; /* bolts and clips do not need their own shadow */
    await Promise.all([world.load(), model.load(), rider.load().catch((e) => { console.warn('rider model, second try', e); return new Promise((r) => setTimeout(r, 1500)).then(() => rider.load()); })]); await world.pendingProps(); thin(); fx = new FX(scene, field, tier); post = new Post(renderer, scene, cam, tier); resize(); await setTime(); wire(); syncOpts(); $('#loadmsg').textContent = 'Compiling shaders'; menu(); prev = snap(); await new Promise((r) => setTimeout(r, 30)); tick(1 / 60, true); $('#load').classList.add('gone'); last = performance.now(); if (!Q.has('manual')) requestAnimationFrame(frame);
    if (!Q.has('manual')) setTimeout(() => rivals.load().catch((e) => console.warn('rivals', e)), 2500);
    if (tier.tex === '4k') { const tag = $('#tex'); let n = 0; tag.classList.add('on'); world.stream4k(() => { tag.textContent = `4K terrain ${++n}/8`; if (n === 8) setTimeout(() => tag.classList.remove('on'), 1200); }).catch(() => tag.classList.remove('on')); }
    window.DL = { rivals, ghost, get fx() { return fx; }, get state() { return state; }, bike, rider, model, world, field, cam, inp, key, tick, startMode, respawn, S, frames, camS, ph, rep, openReplay, openPhoto, setCam: (c) => setCam(c, true), scene, renderer, post, opts, setTime: (t) => { if (t) opts.time = t; return setTime(); }, dirt: (v) => { dust = v; }, menu, pause };
  } catch (e) { console.error(e); fail('Loading failed: ' + e.message); }
}
addEventListener('resize', () => { if (renderer) resize(); }); addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') pause(); });
boot();
