// Riding school and skill games: what each asks for and how it is scored. The game calls tick() after every physics step.
// g: { x, vx, b (bike), st (tally of this try), c (course), t (seconds since Go), crash (seconds since coming off, 0 if riding), body (metres along the course where the rider lies), still (rider has stopped) }
// tick returns null, or { ok, score, text }.
const pass = (g, L) => g.x > (g.c.cps[L.cp + 1] ?? g.c.end);
const reach = (L, ok, why) => (g) => (!pass(g, L) ? null : ok(g) ? { ok: true } : { ok: false, text: why });
const lesson = (o) => { o.tick = o.stop ? o.stop : reach(o, o.ok || (() => true), o.why); return { type: 'lesson', course: 'school', ...o }; };

export const LESSONS = [
  lesson({ id: 'brake', name: 'Gas and brake', cp: 0, text: 'Ride onto the platform and stop there for a moment.', why: 'You rode past it. Brake before the platform.', stop: (g) => { const [a, b] = g.c.marks.stop; if (g.x > a && g.x < b && Math.abs(g.vx) < 0.25) { g.st.hold = (g.st.hold || 0) + g.h; if (g.st.hold > 0.5) return { ok: true }; } else g.st.hold = 0; return g.x > b + 3 ? { ok: false, text: 'You rode past it. Brake before the platform.' } : null; } }),
  lesson({ id: 'climb', name: 'Lean into the climb', cp: 1, text: 'Lean forward on the way up, or the bike tips over backwards. Lean back on the way down.' }),
  lesson({ id: 'wheelie', name: 'Back wheel', cp: 2, text: 'Lean back and give gas. Ride 8 m on the back wheel. The brake brings the front down.', ok: (g) => g.st.wheel >= 8, why: 'That was not 8 m in one go.' }),
  lesson({ id: 'hop', name: 'Hop onto a ledge', cp: 3, text: 'Hold Space to crouch, let go just before the ledge. Lean back at the same moment.', ok: (g) => g.st.hops > 0, why: 'You made it over, but without a hop.' }),
  lesson({ id: 'land', name: 'Match the landing', cp: 4, text: 'In the air, lean until the bike is at the same angle as the ground you land on.', ok: (g) => g.st.miss !== undefined && g.st.miss < 0.24, why: 'Both wheels should touch down together. Lean forward a little in the air.' }),
  lesson({ id: 'slow', name: 'Slow over logs', cp: 5, text: 'Roll up slowly. Lean back so the front climbs, then lean forward so the back follows.' }),
  lesson({ id: 'flip', name: 'Backflip', cp: 6, text: 'Full gas up the ramp, then hold lean back. Let go when you see the ground.', ok: (g) => g.st.back > 0, why: 'No flip yet. Keep leaning back until you are all the way round.' }),
  lesson({ id: 'planks', name: 'Falling planks', cp: 7, text: 'The planks drop half a second after you touch them. Keep the gas steady and do not brake.' }),
];

/** goals: bronze, silver, gold, platinum. */
export const GAMES = [
  { type: 'game', id: 'jump', name: 'Long Jump', course: 'leap', cp: 1, unit: 'm', goals: [20, 30, 36, 40], about: 'One ramp. How far can you fly and still ride away?',
    tick: (g) => { const s = g.st, lip = g.c.marks.lip; if (g.crash) return { ok: false, text: s.at ? 'You have to stay on after landing.' : 'You have to land it.' }; if (!s.at && s.land > lip) { s.at = s.land; s.w = g.t; } return s.at && g.t - s.w > 0.9 ? { ok: true, score: s.at - lip } : null; } },
  { type: 'game', id: 'cannon', name: 'Cannonball', course: 'leap', cp: 1, unit: 'm', goals: [25, 38, 48, 56], bail: true, about: 'Ride off the ramp, bail out, and see how far the rider gets without the bike.',
    tick: (g) => { const lip = g.c.marks.lip; if (g.crash) { if (g.crash > 1.2 && (g.still || g.crash > 8)) return g.body > lip ? { ok: true, score: g.body - lip } : { ok: false, text: 'Bail out after the ramp, not before it.' }; return null; } return g.st.land > lip ? { ok: false, text: 'You landed. Bail out while you fly.' } : null; } },
  { type: 'game', id: 'spin', name: 'Spin Doctor', course: 'leap', cp: 1, unit: 'turns', goals: [1, 1, 2, 3], about: 'As many full turns as you can in one flight. Only a landed flight counts.',
    tick: (g) => { const s = g.st, lip = g.c.marks.lip; if (g.crash) return { ok: false, text: 'Only a landed flight counts.' }; if (!s.at && s.land > lip) { s.at = s.land; s.w = g.t; } return s.at && g.t - s.w > 0.9 ? { ok: true, score: Math.floor((Math.abs(s.turn) + 0.9) / (Math.PI * 2)) } : null; } },
  { type: 'game', id: 'mile', name: 'Wheelie Mile', course: 'mile', cp: 0, unit: 'm', goals: [25, 60, 120, 200], about: 'One wheelie, as long as you can hold it. It ends when the front wheel touches down.',
    tick: (g) => { const s = g.st; if (g.crash) return s.wheel > 5 ? { ok: true, score: s.wheel } : { ok: false, text: 'Keep it below the point of no return.' }; if (s.wheel > 5 && g.b.wheelie < s.wheel - 0.01) return { ok: true, score: s.wheel }; return g.x > g.c.end ? { ok: s.wheel > 5, score: s.wheel, text: 'The front wheel never came up.' } : null; } },
  { type: 'game', id: 'wall', name: 'Up the Wall', course: 'wall', cp: 0, unit: 'm up', goals: [6, 11, 16, 21], about: 'A hill that gets steeper with every step. The highest point you reach in 40 seconds counts.',
    tick: (g) => { const s = g.st, y = g.c.top(g.x, g.y + 0.3) - g.c.base; if (!g.crash && g.b.ground()) s.up = Math.max(s.up || 0, y); return g.crash > 0.8 || g.t > 40 || g.x > g.c.end ? { ok: (s.up || 0) > 1, score: s.up || 0, text: 'That was still the flat part.' } : null; } },
];
export const medalOf = (G, v) => { let m = 0; G.goals.forEach((x, i) => { if (v >= x - 1e-6) m = i + 1; }); return m; };
export const showScore = (G, v) => (G.unit === 'turns' ? `${Math.round(v)} ${Math.round(v) === 1 ? 'turn' : 'turns'}` : `${v.toFixed(1)} ${G.unit}`);

// ---- stadium cups: three heats each, one rival per heat. [course, rider, how much longer than the fastest known run the rider takes]
export const CUPS = [
  { id: 'new', name: 'Newcomers Cup', need: 2, about: 'Three heats under the lights. First over the line goes through.', heats: [['cup1', 2, 1.6], ['cup2', 1, 1.5], ['cup1', 0, 1.38]] },
  { id: 'club', name: 'Club Masters', need: 4, about: 'Bigger gaps and riders who make fewer mistakes.', heats: [['cup2', 2, 1.36], ['cup3', 1, 1.34], ['cup4', 0, 1.30]] },
  { id: 'pro', name: 'Pro Invitational', need: 7, about: 'No room for a second try at anything.', heats: [['cup4', 2, 1.24], ['cup3', 1, 1.22], ['cup5', 0, 1.20]] },
  { id: 'grand', name: 'Grand Final', need: 10, about: 'All three at their best.', heats: [['cup3', 2, 1.13], ['cup4', 1, 1.10], ['cup5', 0, 1.06]] },
];
/** Slows a recorded run to k times its length. Flights keep nearly their own speed, so nobody floats. */
export function paced(run, k) {
  const L = run.rec, n = L.length, fly = L.map((r) => (r[3] < 0.02 && r[4] < 0.02 ? 1 : 0)), air = fly.reduce((s, v) => s + v, 0), fa = 1 + (k - 1) * 0.3, g = Math.max(1, (n * k - air * fa) / Math.max(1, n - air)), raw = fly.map((v) => (v ? fa : g)), at = [0];
  for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -8; j <= 8; j++) if (raw[i + j] !== undefined) { const q = 9 - Math.abs(j); s += raw[i + j] * q; w += q; } at.push(at[i] + 0.05 * s / w); }
  const o = []; for (let t = 0, i = 0; t < at[n - 1]; t += 0.05) { while (i < n - 2 && at[i + 1] < t) i++; const u = Math.min(1, (t - at[i]) / (at[i + 1] - at[i])), a = L[i], b = L[i + 1]; o.push(a.map((v, c) => v + (b[c] - v) * u)); } return { t: at[n - 1], rec: o };
}
