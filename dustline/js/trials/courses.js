// The ten courses. Each is laid out left to right with the builder in build.js; at: [x, z, heading, height, slope] places it in the canyon.
import { Course } from './build.js';
import { ROCKS } from './rocks.js';
Course.rocks = ROCKS;

const L = [ // straight, open lines through the canyon with cliffs behind them
  [414.283, 140.206, 6.059, 4.0, 0.031], [-385.654, -221.484, 2.461, -0.28, 0.017], [224.966, -404.596, 1.01, 1.71, -0.004], [375.325, 119.12, 6.057, 2.87, 0.012], [-99.882, 454.562, 4.2, 0.92, 0.008],
  [52.378, -466.07, 0.977, 5.23, -0.025], [-298.359, -218.14, 2.555, -0.68, 0.016], [-3.236, -445.478, 0.98, 1.12, 0], [244.231, 410.7, 4.857, 4.56, -0.013], [-190.755, 453.804, 4.26, 7.89, 0.014],
];
const at = (i) => ({ at: L[i], slope: L[i][4] });

export const LEVELS = ['Beginner', 'Easy', 'Medium', 'Hard', 'Extreme'];
export const COURSES = [
  { id: 'first', name: 'First Light', level: 0, time: 'dawn', tip: 'Lean back over the crests, forward up the hills.', ...at(1), make: (c) => c
    .flat(18).bump(8, 0.9).flat(4).bump(7, 1.2).flat(7).kick(5, 1.1).flat(6).land(6, 1.1).flat(9).cp()
    .whoops(4, 3.6, 0.5).flat(6).hill(10, 2.4).flat(4).land(9, 2.4).flat(7).cp()
    .kick(5, 1.2).gap(4, 3.5).land(8, 1.2).flat(9).log(-3, 0.2).flat(5).cp()
    .bump(9, 1.6).flat(3).kick(4, 0.9).drop(0.9).flat(6).tyre(0, 0.45).flat(7).kick(5, 1.3).gap(5, 3.5).land(8, 1.3).flat(8).cp()
    .hill(13, 4).flat(6).boom(0, 1).kick(5, 1).drop(1.6, 0.4).land(17, 3.4).flat(12).finish() },

  { id: 'timber', name: 'Timber Run', level: 0, time: 'noon', tip: 'Roll up to a log, lean back, then let the front wheel climb it.', ...at(4), make: (c) => c
    .flat(16).log(0, 0.18).flat(7).log(0, 0.24).flat(8).logs(0, 0.2).flat(9).cp()
    .span([[0, 0], [5, 1.2], [11, 1.2], [15, 0]]).flat(7).tyre(0, 0.5).flat(4).tyre(0, 0.62).flat(9).cp()
    .kick(4.5, 1).bridge(11, 0.55).gap(11, 5).flat(4).land(6, 1).flat(6).cp()
    .seesaw(5, 7, 0.9).flat(14).log(0, 0.3).flat(3).log(0, 0.3).flat(9).cp()
    .log(0, 0.22).flat(2.4).log(0, 0.26).flat(2.4).log(0, 0.3).flat(9).kick(4, 0.9).bridge(14, 0.8).gap(14, 5).land(6, 0.9).flat(6).cp()
    .hill(10, 2.6).flat(4).boom().kick(4, 0.8).gap(6, 6).land(12, 3.4).flat(10).finish() },

  { id: 'boxes', name: 'Container Alley', level: 1, time: 'rain', tip: 'Hold Space to crouch, let go to hop onto ledges.', ...at(0), make: (c) => c
    .flat(16).box(0, 5, 0.45, { look: 'pallets' }).flat(13).deck([[-6, 0], [0, 2.59]]).container(0).deck([[3, 2.6], [6.06, 3.05]]).flat(6.06).flat(2.8).container(0).deck([[6.06, 2.59], [12, 0]]).kill1(-2.8, 0).flat(17).cp()
    .deck([[-0.2, 0], [6, 2.2]]).container(6.05, 0, { h: 2.59 }).container(13.6).container(13.6, 2.59).deck([[10.8, 2.6], [13.65, 5.18]]).container(23.2).deck([[29.2, 2.59], [35, 0]]).flat(40).cp()
    .box(0, 2.4, 0.5, { look: 'pallets' }).box(2.4, 2.4, 1.0, { look: 'pallets' }).box(4.8, 4, 1.5, { look: 'pallets' }).deck([[8.75, 1.5], [12.5, 0]]).flat(20).cp()
    .crate(0).crate(0.75).crate(0.36, 1.05).flat(8).boom().kick(6, 1.7).gap(7, 5).land(9, 1.7).flat(10).finish() },

  { id: 'rope', name: 'Rope Walk', level: 1, time: 'golden', tip: 'Keep the gas steady on rope bridges. Stopping makes them sag.', ...at(7), make: (c) => c
    .flat(16).hill(7, 1.4).bridge(16, 0.9).gap(16, 8).flat(6).cp()
    .seesaw(5, 8, 1.1).flat(12).kick(4, 0.8).bridge(9, 0.5).gap(9, 8).flat(1.6).gap(3, 8).flat(8).cp()
    .hill(8, 1.8).flat(3).bridge(13, 1.3).gap(13, 8).hill(4, 0.8).flat(3).gap(4.5, 8).land(7, 1.4).flat(6).cp()
    .seesaw(4, 6, 0.8).seesaw(11.5, 7, 1.0).flat(21).cp()
    .hill(7, 1.2).bridge(22, 1.5).gap(22, 9).flat(5).boom().kick(4, 0.9).drop(1.5, 0.4).land(11, 3.2).flat(9).finish() },

  { id: 'boulder', name: 'Boulder Creek', level: 2, time: 'clearing', tip: 'Slow is fast on rocks: balance first, then gas.', ...at(3), make: (c) => c
    .flat(16).rock(0, 'boulder_05', 0.9).flat(5).rock(0, 'boulder_02', 0.8).flat(7).rock(0, 'boulder_02', 1.1).rock(1.5, 'boulder_02', 1.3).flat(9).cp()
    .rock(0, 'boulder_02', 1).rock(1.7, 'boulder_03', 0.75).rock(4.2, 'boulder_02', 1.2).flat(11).hill(6, 1.5).gap(3.5, 6).flat(3).rock(0, 'boulder_05', 1).flat(6).cp()
    .rock(0, 'boulder_02', 1.2).rock(2, 'boulder_04', 0.8).rock(4.8, 'boulder_04', 1.05).rock(7.4, 'boulder_03', 0.9).flat(13).cp()
    .hill(9, 3).flat(5).rock(-2, 'boulder_02', 0.8).gap(3, 6).flat(3).gap(4, 6).flat(4).land(9, 3).flat(5).cp()
    .rock(0, 'boulder_02', 1.4).rock(2.3, 'boulder_04', 1.1).rock(5.4, 'boulder_04', 1.25).flat(15).boom().kick(6, 1.8).gap(8, 6).land(10, 2.4).flat(9).finish() },

  { id: 'loop', name: 'Loop Season', level: 2, time: 'noon', tip: 'Full gas into the loop. Do not lean until you are out.', ...at(2), make: (c) => c
    .flat(24).loop(14, 3.2).flat(30).cp().kick(5, 1.4).gap(6, 5).land(8, 1.4).flat(8).cp()
    .flat(6).hill(8, 3).flat(3).land(9, 3).loop(12, 3.8).flat(30).cp()
    .kick(6, 1.9).gap(10, 6).land(11, 1.9).flat(20).loop(0, 3.4).flat(15).boom(0, 1.4).kick(7, 2.6).gap(13, 7).land(16, 3.6).flat(10).finish() },

  { id: 'night', name: 'Night Shift', level: 2, time: 'nightrain', tip: 'Wait for the lift. It always comes back.', ...at(5), make: (c) => c
    .flat(16).deck([[-6, 0], [0, 2.59]]).container(0).lift(8.6, 3.6, 2.59, 5.2, 6, 0.6).container(11).container(11, 2.59).deck([[17.05, 5.18], [22.5, 2.6]]).container(22.5).deck([[28.5, 2.59], [34, 0]]).kill1(6.4, 10.8).flat(41).cp()
    .crate(0).crate(0.72).barrel(3, 0.32, 0.32).barrel(3.7, 0.32, 0.32).flat(11).car(0, 'pickup').deck([[-4, 0], [0.12, 1.02]]).flat(13).cp()
    .kick(4, 1).bridge(12, 0.7).gap(12, 6).flat(6).pipe(0, 0.6).flat(9).cp()
    .lift(3, 4, 0.02, 4, 6.5, 0).deck([[5.15, 4], [14, 4], [20, 5.2]]).kill1(5.3, 24).flat(20).boom().gap(4.6, 4).land(0.5, 0).deck([[0, 4.5], [2.5, 4.3], [15, 0]]).kill1(-0.6, 8, 1.5).flat(24).finish() },

  { id: 'scrap', name: 'Scrapyard', level: 3, time: 'dusk', tip: 'Hop, land on the back wheel, keep the front light.', ...at(6), make: (c) => c
    .flat(16).tyre(0, 0.75).tyre(1.9, 0.85).flat(9).car(0, 'pickup').tyre(-0.75, 0.6).flat(12).cp()
    .pipe(0, 0.65).pipe(4, 0.75).flat(12).tyre(-1, 0.75).car(0, 'van').deck([[-6.2, 0], [-1.2, 1.9]]).car(8, 'pickup').flat(20).cp()
    .box(0, 3, 0.75, { look: 'pallets' }).box(3, 3, 1.5, { look: 'pallets' }).seesaw(11.4, 7, 1.2, -0.3).flat(22).cp()
    .crate(0).crate(0, 1.05).crate(0.75).flat(5).logs(0, 0.32).flat(7).car(0, 'pickup').car(6.4, 'pickup').deck([[-3.4, 0], [0.1, 1.0]]).flat(18).cp()
    .hill(6, 1.6).gap(5, 6).flat(3).tyre(-1.2, 0.5).gap(5, 6).flat(4).boom().kick(5, 1.4).drop(2, 0.4).land(14, 3.4).flat(10).finish() },

  { id: 'steel', name: 'High Steel', level: 3, time: 'night', tip: 'Ten metres up. Brake early, hop late.', ...at(8), make: (c) => c
    .flat(16).deck([[0, 0], [8, 2.6], [12, 2.6]]).deck([[14, 2.6], [18, 3.6], [22, 3.6]]).deck([[24.6, 3.6], [30, 3.6]]).kill1(9, 69).flat(30).deck([[2, 4.3], [14, 4.3]]).flat(7).cpAt(3).lift(9.6, 4.8, 4.3, 7.65, 7, 0.1).deck([[12.2, 7.6], [18, 7.6]]).cpAt(15)
    .deck([[20.5, 7.6], [23, 7.6]]).deck([[25.5, 7.6], [28, 7.6]]).deck([[30.5, 7.0], [38, 7.0]]).flat(33).cpAt(2.4).kill1(-3, 60)
    .deck([[8, 7.0], [9.5, 7.3], [10.8, 7.9]]).deck([[16, 6.6], [24, 6.0]]).deck([[25.8, 6.7], [31, 6.7]]).deck([[31.02, 7.3], [35.5, 7.3]], { wall: 1 }).cpAt(33)
    .deck([[38.4, 6.4], [43, 6.4], [49, 7.8]]).flat(56).boom().deck([[2, 5.6], [18, 0]]).kill1(4, 12, 1.4).flat(28).finish() },

  { id: 'spine', name: "Devil's Spine", level: 4, time: 'storm', tip: 'Nobody clears this on the first day.', ...at(9), make: (c) => c
    .flat(16).rock(0, 'boulder_04', 0.9).rock(2.7, 'boulder_04', 1.3).flat(10).hill(5, 2).gap(4, 7).flat(2.2).gap(4.5, 7).flat(2.6).cp()
    .rock(2, 'boulder_04', 0.75).flat(8).gap(4.2, 7).flat(3).drop(1.2).flat(7).box(0, 3, 1.0, { look: 'pallets' }).box(3, 3, 1.9, { look: 'pallets' }).flat(12).cp()
    .seesaw(6, 6, 1.1).flat(10).tyre(0, 0.9).tyre(2.2, 1.0).flat(9).hill(5, 1.8).bridge(14, 2).gap(14, 8).flat(5).cp()
    .rock(1, 'boulder_03', 0.9).rock(3.8, 'boulder_04', 1.1).rock(7.4, 'boulder_04', 1.2).flat(14).gap(5.5, 8).flat(2.4).gap(4, 8).flat(2.4).hill(4, 1).flat(4).cp()
    .flat(8).kick(6, 2.2).gap(10, 8).drop(0.8).flat(5).log(0, 0.42).flat(5).car(0, 'pickup').tyre(-0.7, 0.55).flat(12).cp()
    .hill(9, 3.4).flat(3).gap(4, 7).flat(3).boom(0, 1.5).kick(5, 1.6).drop(3, 0.5).land(18, 5).flat(10).finish() },
].map((m) => new Course(m, m.make));
