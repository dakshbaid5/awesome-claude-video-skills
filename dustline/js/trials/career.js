// The career: experience, rider levels, what they open, and three contracts for every course. No graphics in here.
import { BIKES } from './phys.js';

/** Paint schemes by the level that opens them; filled in by the game so this file stays free of graphics. */
export const LOOKS = [];

/** Rider level needed for a course of each difficulty. */
export const OPENS = [1, 1, 3, 5, 8];
export const MEDAL_XP = [0, 100, 60, 80, 120];
/** Experience needed to get from level n to n + 1. */
const step = (n) => 120 + 40 * n;
export function levelOf(xp) { let n = 1, left = xp; while (left >= step(n)) { left -= step(n); n++; } return { n, have: left, need: step(n) }; }

/** What a recorded run contained: seconds in the air, the longest jump. Both springs fully out means no wheel on the ground. */
export function statsOf(rec) { let air = 0, big = 0, now = 0; for (const r of rec) { if (r[3] < 0.02 && r[4] < 0.02) { air += 0.05; now += 0.05; big = Math.max(big, now); } else now = 0; } return { air, big }; }

/** Fresh tally for a run. */
export const tally = () => ({ back: 0, front: 0, wheel: 0, air: 0, big: 0, brk: 0, hops: 0 });

/** Courses whose usual contract bike has not been shown to get through: another bike, or a time to beat in its place. */
const RIDE = { forge: 'pico', steel: null, cable: null };
const half = (v) => Math.max(1, Math.round(v * 2) / 2);
/** Three contracts for a course. gapMax: widest jump, which decides whether there is room for a flip. */
export function contractsFor(c, ghost, gold, order) {
  const wide = c.gapMax || 0, S = ghost ? statsOf(ghost.rec) : { air: 4, big: 1 }, out = [], lim = [3, 4, 6, 10, 20][c.level], xp = 60 + 25 * c.level;
  if (wide >= 7) { const front = order % 3 === 2; out.push({ id: 'flip', text: front ? 'Land a front flip and finish' : 'Land a backflip and finish', test: (r) => (front ? r.front : r.back) >= 1 }); } else { const m = 12 + (order % 3) * 4; out.push({ id: 'wheel', text: `Ride ${m} m on the back wheel in one go`, test: (r) => r.wheel >= m }); }
  const want = c.id in RIDE ? RIDE[c.id] : BIKES[c.level < 2 ? 0 : order % 2 ? 2 : 3].id, b = BIKES.find((q) => q.id === want);
  if (b) out.push({ id: 'bike', text: `Finish on the ${b.name} with at most ${lim} faults`, test: (r) => r.bike === b.id && r.f <= lim }); else out.push({ id: 'pace', text: `Finish in ${Math.ceil(gold * 1.15)} s, faults allowed`, test: (r) => r.t <= Math.ceil(gold * 1.15) });
  const air = half(S.air * 0.75); [
    () => out.push({ id: 'air', text: `Spend ${air.toFixed(1)} s in the air, with at most ${lim} faults`, test: (r) => r.air >= air && r.f <= lim }),
    () => out.push({ id: 'pace', text: `Finish in ${Math.ceil(gold * 1.15)} s, faults allowed`, test: (r) => r.t <= Math.ceil(gold * 1.15) }),
    () => out.push({ id: 'clean', text: 'Finish without a fault', test: (r) => r.f === 0 }),
  ][order % 3](); return out.map((o) => ({ ...o, xp }));
}

export class Career {
  constructor(store, best, courses) { this.store = store; this.d = store.get('career', null) || { xp: 0, done: {}, games: {}, school: {}, cups: {} }; for (const k of ['done', 'games', 'school', 'cups']) this.d[k] ||= {}; if (!store.get('career', null)) for (const c of courses) if (best[c.id]) this.d.xp += this.medals(c, 0, best[c.id].m); }
  medals(c, from, to) { let s = 0; for (let m = from + 1; m <= to; m++) s += MEDAL_XP[m]; return Math.round(s * (1 + 0.25 * c.level)); }
  get level() { return levelOf(this.d.xp).n; }
  get bar() { return levelOf(this.d.xp); }
  save() { this.store.set('career', this.d); }
  need(c) { return c.need ?? OPENS[c.level]; }
  isOpen(c, free) { return free || this.level >= this.need(c); }
  bikeOpen(b, free) { return free || this.level >= Math.max(1, b.need); }
  /** Adds experience and says what it opened. */
  give(n, courses) { const a = this.level; this.d.xp += Math.round(n); const b = this.level, news = []; if (b > a) { news.push(`Rider level ${b}`); for (const k of BIKES) if (k.need > a && k.need <= b) news.push(`${k.name} is in your garage`); for (const [n, l] of LOOKS) if (l > a && l <= b) news.push(`New paint: ${n}`); for (const L of [2, 3, 4]) if (OPENS[L] > a && OPENS[L] <= b && courses.some((c) => c.level === L)) news.push(`${['', '', 'Medium', 'Hard', 'Extreme'][L]} courses are open`); } this.save(); return news; }
  /** Books a finished run. r: tally plus t, f, bike. Returns the lines for the result screen. */
  book(c, r, was, now, contracts) {
    const rows = [['Finished', 15 + 5 * c.level]]; const m = this.medals(c, was, now); if (m) rows.push(['Medal', m]); const D = (this.d.done[c.id] ||= []); for (const k of contracts) if (!D.includes(k.id) && k.test(r)) { D.push(k.id); rows.push([k.text, k.xp]); } return rows;
  }
}
