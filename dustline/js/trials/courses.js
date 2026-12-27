// The courses. Each is laid out left to right with the builder in build.js; at: [x, z, heading, height, slope] places it in the world.
import { Course } from './build.js';
import { ROCKS } from './rocks.js';
Course.rocks = ROCKS;

const L = [ // straight, open lines through the canyon with cliffs behind them
  [414.283, 140.206, 6.059, 4.0, 0.031], [-385.654, -221.484, 2.461, -0.28, 0.017], [224.966, -404.596, 1.01, 1.71, -0.004], [375.325, 119.12, 6.057, 2.87, 0.012], [-99.882, 454.562, 4.2, 0.92, 0.008],
  [52.378, -466.07, 0.977, 5.23, -0.025], [-298.359, -218.14, 2.555, -0.68, 0.016], [-3.236, -445.478, 0.98, 1.12, 0], [244.231, 410.7, 4.857, 4.56, -0.013], [-190.755, 453.804, 4.26, 7.89, 0.014],
];
const at = (i) => ({ at: L[i], slope: L[i][4] });
const ALPS = [[-420, 360, 1.52, 10.17, -0.0027], [40, 395, 1.66, 7.46, 0.0001], [-440, 215, 1.63, 15.02, 0.0108], [10, 235, 1.5, 11.29, 0.0091], [-400, 70, 1.5, 20.89, 0.0023], [30, 60, 1.62, 23.43, 0.0016], [-420, -85, 1.6, 33.92, -0.0077], [30, -100, 1.52, 33.91, -0.017]];
const LAKE = [[-430, -128, 1.53, 9.26, -0.0022], [20, -150, 1.62, 6.7, 0.0063], [-420, 10, 1.62, 11.6, -0.0015], [40, -5, 1.5, 12.44, -0.0044], [-410, 150, 1.5, 12.27, 0.0071], [20, 165, 1.63, 11.98, 0.0011], [-430, 300, 1.6, 14.2, -0.0045], [30, 315, 1.52, 14.4, -0.0036]];
const alp = (i) => ({ place: 'alps', at: ALPS[i], slope: ALPS[i][4] }), lake = (i) => ({ place: 'lake', at: LAKE[i], slope: LAKE[i][4] });
const DOCK = [[-430, -130], [20, -130], [-430, 10], [20, 10], [-430, 150], [20, 150], [-430, 290], [20, 290]], dock = (i) => ({ place: 'dock', at: [...DOCK[i], 1.5708, 4.0, 0], slope: 0 });

export const ARENA = [-100, 0, Math.PI / 2, 0, 0];
const cup = { place: 'arena', at: ARENA, slope: 0, wide: 6.2, event: true, time: 'stadium', tip: '' };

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

  { id: 'steel', steel: true, name: 'High Steel', level: 3, time: 'night', tip: 'Ten metres up. Brake early, hop late.', ...at(8), make: (c) => c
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

  { id: 'quarry', name: 'Quarry Run', level: 1, time: 'golden', tip: 'Loose crates scatter when you hit them. Hit them straight.', ...at(1), make: (c) => c
    .flat(18).crate(0).crate(0.75).flat(8).bump(8, 1.2).pipe(10, 0.6).flat(18).cp()
    .deck([[0, 0], [6.2, 2.59]]).container(6.2).deck([[12.3, 2.59], [15.5, 2.59], [22, 0]]).flat(31).cp()
    .rock(0, 'boulder_02', 1).flat(8).kick(5, 1.3).gap(5.5, 4).land(8, 1.3).flat(9).cp()
    .seesaw(5, 7, 1.0).flat(16).pipe(0, 0.65).flat(3.2).pipe(0, 0.72).flat(10).cp()
    .hill(9, 2.6).flat(4).drop(0.9).flat(6).boom().kick(5, 1.4).gap(7, 5).land(12, 3.0).flat(10).finish() },

  { id: 'freight', name: 'Freight Line', level: 2, time: 'dusk', tip: 'Stay on the roofs. The ground costs you a fault.', ...at(5), make: (c) => c
    .flat(18).deck([[0, 0], [7, 2.59]]).container(7).container(15.2).container(23.6).deck([[29.7, 2.59], [37, 0]]).kill1(13.2, 15).kill1(21.4, 23.4).flat(45).cp()
    .kick(6, 1.9).gap(8, 5).land(10, 1.9).flat(12).loop(6, 3.5).flat(24).cp()
    .deck([[0, 0], [6.5, 2.59]]).container(6.5).fall(14.1, 2.6, 2.59, { wait: 0.4 }).container(15.8).deck([[21.9, 2.59], [24.5, 3.5]]).deck([[29, 2.6], [34, 2.6], [41, 0]]).kill1(12.8, 15.6).kill1(24.6, 28.8).flat(49).cp()
    .bump(9, 1.7).flat(4).bump(8, 1.5).flat(8).boom(0, 1.2).kick(6.5, 2.2).gap(11, 6).land(14, 3.4).flat(10).finish() },

  { id: 'forge', name: 'Red Forge', level: 3, time: 'night', tip: 'Watch one full swing before you go.', ...at(4), make: (c) => c
    .flat(16).drum(0, 0.85, 0.12, -2).flat(4).drum(0, 0.95, 0.2, -2.4).flat(11).cp()
    .hill(5, 1.7).gap(4.2, 6).flat(2.6).swing(-1.2, 6.6, 3.2, 0.42, 3, 0.95).gap(4, 6).flat(6).cp()
    .lift(3, 4, 0.02, 3.8, 6, 0).deck([[5.15, 3.8], [11, 3.8]]).swing(13.6, 9.0, 3.8, 0.44, 3.4, 0.85).deck([[11, 3.8], [18, 3.8]]).fall(19.6, 2.6, 3.8, { wait: 0.4 }).deck([[21.2, 3.8], [25, 3.8], [34, 0]]).kill1(5.3, 25).flat(41).cp()
    .box(0, 2.8, 1.0, { look: 'pallets' }).box(2.8, 2.8, 1.8, { look: 'pallets' }).flat(13).tyre(0, 0.75).tyre(2.1, 0.85).flat(10).cp()
    .kick(6, 1.9).gap(9, 6).land(10, 1.9).flat(11).boom(0, 1.4).kick(6, 2.0).gap(9, 7).land(13, 3.2).flat(10).finish() },

  // ---------------------------------------------------------------- the lake
  { id: 'jetty', name: 'Morning Jetty', level: 0, time: 'lakemist', tip: 'Loose planks give way. Do not stop on them.', ...lake(1), make: (c) => c
    .flat(18).bump(9, 1.0).flat(5).log(0, 0.2).flat(8).hill(8, 1.6).flat(3).land(8, 1.6).flat(8).cp()
    .span([[0, 0], [4, 0.8], [8, 0.8]]).fall(1.3, 2.4, 0.8, { wait: 0.7 }).fall(3.8, 2.4, 0.8, { wait: 0.7 }).deck([[5.1, 0.8], [10, 0.8], [15, 0]]).flat(22).cp()
    .kick(5, 1.3).gap(5, 3.5).land(8, 1.3).flat(9).tunnel(0, 12).bump(6, 0.5).bump(6, 0.5).flat(8).cp()
    .hill(9, 2.6).flat(4).bridge(12, 0.6).gap(12, 5).flat(4).land(10, 2.6).flat(8).cp()
    .whoops(3, 4, 0.55).flat(6).boom().kick(5.5, 1.5).gap(6, 4).land(10, 2.2).flat(10).finish() },

  { id: 'sawmill', name: 'Old Sawmill', level: 1, time: 'lakenoon', tip: 'The rollers turn against you. Carry speed onto them and lean forward.', ...lake(3), make: (c) => c
    .flat(16).log(0, 0.26).flat(3).log(0, 0.3).flat(3).logs(0, 0.22).flat(10).cp()
    .drum(0, 0.75, 0.12, -1.5).flat(5).drum(0, 0.85, 0.15, -2).flat(11).cp()
    .deck([[0, 0], [6, 1.9], [9, 1.9]]).swing(13, 7.4, 3.7, 0.42, 3.6, 0.85).deck([[9, 1.9], [17, 1.9], [23, 0]]).flat(31).cp()
    .crate(0).crate(0.75).flat(7).span([[0, 0], [6, 2.0]]).fall(1.4, 2.6, 2.0).fall(4.2, 2.6, 2.0).fall(7.0, 2.6, 2.0).deck([[8.4, 2.0], [11, 2.0], [16, 0]]).flat(23).cp()
    .seesaw(5, 7, 1.0).flat(14).drum(0, 0.6, 0.1, 3).flat(7).boom().kick(5, 1.5).gap(7, 5).land(10, 2.0).flat(10).finish() },

  { id: 'barn', name: 'Harvest Loop', level: 1, time: 'lakegold', tip: 'The drawbridge drops when you come close. Keep rolling.', ...lake(4), make: (c) => c
    .flat(20).kick(6, 1.6).gap(7, 5).land(9, 1.6).flat(9).cp()
    .draw(0, 6, 0.0, 1.15, 0.30, -7).flat(5.7).deck([[0, 1.75], [6, 1.75], [12, 0.6], [14, 0]]).flat(23).cp()
    .loop(18, 3.3).flat(35).cp()
    .hill(8, 2.4).flat(2.5).gap(5, 6).flat(3).swing(2.6, 6.4, 3.2, 0.38, 3.2, 0.95, 0.25).flat(7).land(8, 2.4).flat(8).cp()
    .box(0, 3, 0.6, { look: 'pallets' }).box(3, 3, 1.2, { look: 'pallets' }).car(8.4, 'pickup').flat(20).boom(0, 1.2).kick(6.5, 2.2).gap(10, 6).land(14, 3.4).flat(10).finish() },

  { id: 'wetwood', name: 'Wet Wood', level: 2, time: 'lakerain', tip: 'Wet logs are slippery: unload the front, then drive over with the rear.', ...lake(6), make: (c) => c
    .flat(16).log(0, 0.36).flat(3.4).log(0, 0.42).flat(8).logs(0, 0.3).flat(8).cp()
    .rock(0, 'boulder_02', 1).rock(2, 'boulder_04', 0.8).flat(9).hill(5, 1.6).gap(4, 6).flat(2.4).log(0, 0.3).flat(2.4).gap(4, 6).flat(5).cp()
    .span([[0, 0], [5, 1.6]]).fall(1.2, 2.2, 1.7, { wait: 0.4 }).fall(4.0, 2.2, 2.1, { wait: 0.4 }).fall(6.8, 2.2, 2.5, { wait: 0.4 }).deck([[8.2, 2.7], [13, 2.7], [18, 0]]).flat(25).cp()
    .drum(0, 1.0, 0.1, -2.5).drum(3.2, 1.0, 0.35, -2.5).flat(13).bridge(14, 1.4).gap(14, 7).flat(6).cp()
    .hill(6, 2).swing(3.4, 6.6, 3.3, 0.42, 3, 1.0).flat(8).gap(4, 6).flat(2.6).swing(2.5, 6.6, 3.3, 0.42, 3, 1.0, 0.5).flat(6).land(7, 2).flat(8).cp()
    .rock(0, 'boulder_02', 1.3).rock(2.4, 'boulder_03', 0.9).flat(12).boom().kick(6, 1.9).gap(8, 6).land(11, 2.8).flat(9).finish() },

  { id: 'dam', name: 'Night Dam', level: 3, time: 'lakenight', tip: 'Charges are wired to the deck. When you hear them, you should be gone.', steel: true, ...lake(7), make: (c) => c
    .flat(18).draw(0, 7, 0, 1.2, 0.36, -8).deck([[6.6, 2.46], [12, 2.46]]).kill1(7, 62).flat(24).deck([[-12, 2.46], [-7, 2.46]]).fall(-5.4, 3, 2.46, { trig: -4.6 }).fall(-2.2, 3, 2.46, { trig: -1.4 }).fall(1.0, 3, 2.46, { trig: 1.8 }).deck([[2.6, 2.46], [9, 2.46], [13, 4.2]]).flat(8).cpAt(-0.6)
    .deck([[8, 3.6], [14, 3.6]]).drum(16.6, 1.0, 2.75, -2).drum(19.6, 1.0, 3.0, -2).deck([[21.8, 3.6], [26, 3.6], [34, 0]]).flat(42).cp()
    .lift(3, 4, 0.02, 4.2, 6.5, 0).deck([[5.15, 4.2], [11, 4.2]]).swing(14.4, 9.6, 3.9, 0.45, 3.2, 0.9).deck([[11, 4.2], [18, 4.2], [20, 5.0]]).kill1(5.3, 40).deck([[24, 4.4], [30, 4.4], [39, 0]]).flat(46).cp()
    .box(0, 2.4, 0.9, { look: 'pallets' }).box(2.4, 2.4, 1.8, { look: 'pallets' }).flat(12).tyre(0, 0.8).tyre(2, 0.9).flat(10).boom(0, 1.4).kick(6.5, 2.3).gap(10, 7).land(14, 3.6).flat(10).finish() },

  { id: 'troll', name: "Troll's Ladder", level: 4, time: 'lakedusk', tip: 'Compress, throw the weight forward, and trust the rear wheel.', ...lake(5), make: (c) => c
    .flat(16).rock(0, 'boulder_04', 1.0).rock(3, 'boulder_04', 1.35).flat(11).box(0, 2.6, 1.0, { look: 'pallets' }).box(2.6, 2.6, 2.0, { look: 'pallets' }).flat(12).cp()
    .drum(0, 0.9, 0.2, -3).drum(2.8, 1.0, 0.6, -3).drum(5.9, 1.0, 1.0, -3).flat(15).cp()
    .hill(5, 1.8).gap(4, 7).flat(2.2).gap(4.4, 7).flat(2.2).swing(-1.1, 6.6, 3.2, 0.42, 2.8, 1.05).gap(4, 7).flat(5).cp()
    .span([[0, 0], [5, 1.8]]).fall(1.0, 1.8, 2.0, { wait: 0.28 }).fall(3.9, 1.8, 2.5, { wait: 0.28 }).fall(6.8, 1.8, 3.0, { wait: 0.28 }).fall(9.7, 1.8, 3.5, { wait: 0.28 }).deck([[11.4, 3.6], [15, 3.6], [21, 0]]).flat(28).cp()
    .logs(0, 0.36).flat(5).tyre(0, 0.95).tyre(2.3, 1.05).flat(9).car(0, 'van').deck([[-6.2, 0], [-1.2, 1.9]]).flat(15).cp()
    .hill(9, 3.2).flat(3).gap(4.5, 7).flat(3).boom(0, 1.5).kick(5, 1.6).drop(3, 0.5).land(17, 4.8).flat(10).finish() },

  { id: 'ferry', name: 'Ferry Crossing', level: 1, time: 'lakemist', tip: 'The platforms move on their own clock. Roll on slowly, stop, and wait.', ...lake(0), make: (c) => c
    .flat(18).bump(8, 1.0).flat(6).log(0, 0.26).flat(9).cp()
    .lift(4, 4.4, 0.02, 2.8, 6.5, 0).deck([[6.3, 2.8], [12, 2.8]]).deck([[13.8, 2.6], [18, 2.6], [25, 0]]).kill1(6.5, 18).flat(33).cp()
    .bridge(15, 0.9).gap(15, 6).flat(8).tyre(0, 0.6).flat(9).cp()
    .span([[0, 0], [5, 1.3]]).fall(1.4, 2.6, 1.3, { wait: 0.6 }).fall(4.2, 2.6, 1.3, { wait: 0.6 }).deck([[5.6, 1.3], [10, 1.3], [15, 0]]).flat(23).cp()
    .hill(8, 2.2).flat(4).land(8, 2.2).flat(6).boom().kick(5, 1.4).gap(6, 5).land(10, 2.0).flat(10).finish() },

  { id: 'logjam', name: 'Log Jam', level: 2, time: 'lakegold', tip: 'Let the front climb, then lean forward so the rear follows.', ...lake(3), make: (c) => c
    .flat(16).log(0, 0.3).flat(2.6).log(0, 0.36).flat(2.6).log(0, 0.42).flat(8).logs(0, 0.3).flat(9).cp()
    .hill(6, 1.8).swing(2.6, 6.6, 3.3, 0.42, 3.4, 0.9).flat(7).land(7, 1.8).flat(9).cp()
    .drum(0, 0.9, 0.12, -2).drum(3, 0.95, 0.3, -2).flat(13).rock(0, 'boulder_02', 1.1).flat(9).cp()
    .hill(5, 1.5).gap(4, 6).flat(2.6).log(0, 0.26).flat(2.6).gap(4, 6).flat(2.6).gap(4.2, 6).flat(6).cp()
    .logs(0, 0.32).flat(8).seesaw(4, 6.6, 1.05).flat(13).boom(0, 1.2).kick(6, 1.9).gap(8, 6).land(12, 2.8).flat(10).finish() },

  { id: 'millrace', name: 'Mill Race', level: 3, time: 'lakerain', tip: 'Never stop on a roller. Never brake on a wet plank.', ...lake(4), make: (c) => c
    .flat(16).drum(0, 0.85, 0.1, -2.5).drum(2.9, 0.95, 0.35, -2.5).drum(6, 1.0, 0.65, -2.5).flat(15).cp()
    .bridge(16, 1.6).gap(16, 7).flat(2.6).gap(4, 6).flat(6).cp()
    .draw(0, 7, 0, 1.2, 0.36, -7).fall(8.4, 2.8, 2.46, { trig: 7.6 }).deck([[10, 2.46], [15, 2.46]]).swing(12.6, 8.0, 3.8, 0.42, 3.2, 0.9).fall(16.6, 2.8, 2.46, { wait: 0.35 }).deck([[18.2, 2.46], [22, 2.46], [29, 0]]).kill1(7.2, 21.5, 1.2).flat(36).cp()
    .rock(0, 'boulder_04', 1.0).rock(2.6, 'boulder_02', 1.3).flat(11).logs(0, 0.32).flat(9).cp()
    .hill(5, 1.8).gap(4.4, 6).flat(2.4).swing(-1.1, 6.6, 3.2, 0.42, 3, 1.0).gap(4, 6).flat(5).boom(0, 1.3).kick(6, 2).gap(9, 7).land(14, 3.8).flat(10).finish() },

  // ---------------------------------------------------------------- the mountains
  { id: 'powder', name: 'First Snow', level: 0, time: 'alpnoon', tip: 'Snow rolls you to a stop. Keep the gas on between the crests.', ...alp(1), make: (c) => c
    .flat(18).bump(9, 1.1).flat(4).bump(8, 1.3).flat(7).kick(5, 1.1).flat(5).land(7, 1.1).flat(8).cp()
    .hill(11, 3).flat(4).land(10, 3).flat(7).tunnel(0, 10).flat(16).cp()
    .kick(5, 1.3).gap(5, 3.5).land(8, 1.3).flat(8).log(0, 0.22).flat(9).cp()
    .bump(10, 1.8).flat(3).kick(5, 1.2).drop(1.0).flat(8).whoops(3, 4, 0.5).flat(8).cp()
    .hill(12, 3.8).flat(5).boom().kick(5, 1.1).drop(1.6, 0.4).land(17, 3.6).flat(12).finish() },

  { id: 'cable', name: 'Cable Station', level: 1, time: 'alpgold', tip: 'Wait for the platform, then ride on slowly.', ...alp(3), make: (c) => c
    .flat(16).hill(7, 1.5).bridge(13, 0.8).gap(13, 7).flat(7).cp()
    .lift(4, 4.4, 0.02, 3.4, 6.5, 0).deck([[6.3, 3.4], [12, 3.4]]).deck([[14.4, 3.2], [20, 3.2], [28, 0]]).kill1(6.5, 24).flat(35).cp()
    .seesaw(5, 7, 1).flat(14).deck([[-0.2, 0], [6, 2.2]]).container(6.05).fall(13.7, 3, 2.59).container(15.4).deck([[21.4, 2.59], [27, 0]]).flat(34).cp()
    .kick(5, 1.2).swing(8.6, 6.8, 3.3, 0.4, 3.6, 0.9).flat(15).gap(4, 6).flat(3).land(7, 1.2).flat(8).cp()
    .hill(8, 2.2).flat(3).boom().kick(5, 1.4).gap(8, 6).land(14, 3.8).flat(10).finish() },

  { id: 'whiteout', name: 'Whiteout Pass', level: 2, time: 'blizzard', tip: 'You cannot see far. Ride by rhythm.', ...alp(4), make: (c) => c
    .flat(16).rock(0, 'boulder_05', 1).flat(6).rock(0, 'boulder_02', 1.1).flat(9).hill(6, 1.8).gap(4, 6).flat(3).gap(4.5, 6).flat(6).cp()
    .bridge(17, 1.6).gap(17, 8).flat(2.4).gap(3.6, 7).flat(7).cp()
    .rock(0, 'boulder_02', 1.2).rock(2.2, 'boulder_04', 0.9).rock(5, 'boulder_03', 0.9).flat(13).hill(8, 2.6).flat(4).drop(1.2).flat(6).drop(1.4).flat(8).cp()
    .span([[0, 0], [5, 1.4]]).fall(1.4, 2.6, 1.4, { wait: 0.4 }).fall(4.2, 2.6, 1.4, { wait: 0.4 }).fall(7.0, 2.6, 1.4, { wait: 0.4 }).fall(9.8, 2.6, 1.4, { wait: 0.4 }).deck([[11.2, 1.4], [14, 1.4], [18, 0]]).flat(25).cp()
    .kick(6, 1.8).gap(8, 6).land(9, 1.8).flat(11).log(0, 0.36).flat(6).boom(0, 1.2).kick(6, 2).gap(10, 7).land(14, 3.6).flat(10).finish() },

  { id: 'bigair', name: 'Ski Jump', level: 2, time: 'alpdawn', tip: 'Stay on the gas down the ramp. Lean to match the landing.', ...alp(0), make: (c) => c
    .flat(18).hill(14, 5).flat(5).land(14, 5).kick(8, 2.6).gap(13, 7).land(15, 2.6).flat(14).cp()
    .loop(10, 3.6).flat(28).kick(7, 2.2).gap(10, 6).land(12, 2.2).flat(12).cp()
    .hill(15, 6).flat(6).land(13, 4.4).kick(7, 2.6).gap(16, 8).land(19, 4.2).flat(16).cp()
    .bump(10, 2).flat(4).bump(10, 2.2).flat(10).loop(6, 4.0).flat(26).boom(0, 1.5).kick(8, 3.1).gap(15, 8).land(18, 4.4).flat(12).finish() },

  { id: 'icefall', name: 'Icefall', level: 3, time: 'alpnight', tip: 'The planks hold half a second. Never brake on them.', ...alp(6), make: (c) => c
    .flat(16).box(0, 3, 0.9, { look: 'pallets' }).box(3, 3, 1.7, { look: 'pallets' }).flat(13).rock(0, 'boulder_04', 1.1).flat(9).cp()
    .draw(0, 7, 0, 1.2, 0.36, -7).fall(8.4, 3, 2.46, { trig: 7.6 }).fall(11.6, 3, 2.46, { trig: 10.8 }).deck([[13.2, 2.46], [18, 2.46], [25, 0]]).kill1(7.2, 13, 1.2).flat(32).cp()
    .drum(0, 0.95, 0.15, -2.6).drum(3.1, 1.05, 0.5, -2.6).flat(12).hill(5, 1.6).gap(4.4, 7).flat(2.4).swing(-1.2, 6.8, 3.3, 0.42, 3, 1.0).gap(4.2, 7).flat(6).cp()
    .lift(3, 4, 0.02, 4.0, 6, 0).deck([[5.15, 4.0], [9, 4.0]]).fall(10.8, 2.6, 4.0, { wait: 0.35 }).fall(13.9, 2.6, 4.3, { wait: 0.35 }).fall(17.0, 2.6, 4.6, { wait: 0.35 }).deck([[18.8, 4.7], [23, 4.7], [33, 0]]).kill1(5.3, 24).flat(40).cp()
    .crate(0).crate(0, 1.05).crate(0.75).flat(5).logs(0, 0.33).flat(8).boom(0, 1.3).kick(6, 2).gap(9, 7).land(13, 3.4).flat(10).finish() },

  { id: 'north', name: 'North Face', level: 4, time: 'alpgold', tip: 'One long climb over bare granite. Patience, then everything at once.', ...alp(5), make: (c) => c
    .flat(16).rock(0, 'boulder_04', 1.0).rock(2.8, 'boulder_04', 1.4).flat(10).rock(0, 'boulder_02', 1.4).rock(2.3, 'boulder_04', 1.2).flat(9).cp()
    .hill(5, 2).gap(4.4, 7).flat(2.2).gap(4.6, 7).hill(3, 0.8).flat(2.4).gap(4.2, 7).flat(6).cp()
    .seesaw(6, 6, 1.1).flat(11).box(0, 2.6, 1.05, { look: 'pallets' }).box(2.6, 2.6, 2.0, { look: 'pallets' }).seesaw(11, 6.4, 1.2, -0.3).flat(20).cp()
    .bridge(16, 2.2).gap(16, 8).flat(2.4).rock(-0.6, 'boulder_04', 0.7).gap(4.4, 8).flat(6).cp()
    .rock(0, 'boulder_03', 1).rock(3, 'boulder_04', 1.25).rock(6.4, 'boulder_04', 1.4).rock(9.6, 'boulder_02', 1.3).flat(18).cp()
    .hill(10, 4).flat(3).gap(4.6, 8).flat(3).boom(0, 1.5).kick(5, 1.7).drop(3.2, 0.5).land(19, 5.4).flat(10).finish() },

  { id: 'sledge', name: 'Sledge Track', level: 1, time: 'alpnoon', tip: 'Pump the waves: back over the top, forward down the far side.', ...alp(0), make: (c) => c
    .flat(18).hill(14, 5).flat(4).land(12, 3.2).bump(8, 1.4).bump(8, 1.4).flat(3).land(8, 1.8).flat(9).cp()
    .tunnel(0, 14).whoops(4, 4, 0.55).flat(8).kick(6, 1.7).gap(7.5, 5).land(10, 1.7).flat(9).cp()
    .hill(12, 4).flat(4).drop(1).flat(6).drop(1).flat(6).land(9, 2).flat(8).cp()
    .bump(9, 1.6).bump(9, 1.8).flat(9).loop(5, 3.4).flat(22).cp()
    .hill(11, 3.4).flat(4).boom().kick(6, 1.7).gap(10, 6).land(17, 5.1).flat(11).finish() },

  { id: 'glacier', name: 'Glacier Steps', level: 2, time: 'alpgold', tip: 'Hop from edge to edge. Land both wheels, then hop again.', ...alp(4), make: (c) => c
    .flat(16).box(0, 3.4, 0.7, { look: 'pallets' }).box(3.4, 3.4, 1.4, { look: 'pallets' }).flat(14).cp()
    .hill(6, 1.8).gap(4, 6).flat(3).gap(4.2, 6).flat(3).gap(4.4, 6).flat(7).cp()
    .rock(0, 'boulder_04', 0.9).flat(4).rock(0, 'boulder_02', 1.2).flat(10).seesaw(5, 6.6, 1.05).flat(15).cp()
    .bridge(16, 1.3).gap(16, 7).flat(2.6).drop(0.9).flat(5).drop(0.9).flat(8).cp()
    .span([[0, 0], [5, 1.4]]).fall(1.4, 2.6, 1.4, { wait: 0.45 }).fall(4.2, 2.6, 1.7, { wait: 0.45 }).fall(7, 2.6, 2.0, { wait: 0.45 }).deck([[8.5, 2.1], [13, 2.1], [19, 0]]).flat(27).boom(0, 1.2).kick(6, 2).gap(10, 6).land(14, 3.6).flat(10).finish() },

  { id: 'avalanche', name: 'Avalanche', level: 4, time: 'blizzard', tip: 'Everything behind you is falling. Do not look back.', ...alp(7), make: (c) => c
    .flat(18).rock(0, 'boulder_04', 1.1).rock(3, 'boulder_04', 1.4).flat(12).cp()
    .span([[0, 0], [5, 1.8]]).fall(1.1, 2, 1.9, { wait: 0.28 }).fall(4.0, 2, 2.4, { wait: 0.28 }).fall(6.9, 2, 2.9, { wait: 0.28 }).fall(9.8, 2, 3.4, { wait: 0.28 }).deck([[11.5, 3.5], [15, 3.5], [22, 0]]).flat(29).cp()
    .hill(5, 1.9).gap(4.4, 7).flat(2.3).gap(4.6, 7).flat(2.3).swing(-1.1, 6.6, 3.2, 0.42, 2.9, 1.0).gap(4.2, 7).flat(6).cp()
    .drum(0, 0.95, 0.2, -3).drum(2.9, 1.0, 0.6, -3).flat(12).box(0, 2.6, 1.05, { look: 'pallets' }).box(2.6, 2.6, 2.0, { look: 'pallets' }).flat(13).cp()
    .rock(0, 'boulder_03', 1).rock(3, 'boulder_04', 1.2).rock(6.2, 'boulder_02', 1.4).flat(14).tyre(0, 0.95).tyre(2.3, 1.0).flat(11).cp()
    .hill(10, 3.8).flat(3).gap(4.5, 8).flat(3).boom(0, 1.5).kick(5, 1.6).drop(3, 0.5).land(18, 5.2).flat(10).finish() },

  // ---------------------------------------------------------------- riding school and skill games
  { id: 'school', event: true, name: 'Riding School', level: 0, time: 'lakenoon', tip: '', ...lake(0), make: (c) => c
    .flat(24).mark('stop', 1.4, 6.4).span([[0, 0], [1.4, 0.4], [6.4, 0.4], [7.8, 0]]).flat(9).cp()
    .flat(4).hill(10, 5.4).flat(4).land(13, 5.4).flat(8).cp()
    .flat(34).cp()
    .flat(6).box(0, 5, 0.75, { look: 'pallets' }).flat(16).cp()
    .flat(10).kick(6, 2.0).gap(6, 5).land(15, 3.2).flat(10).cp()
    .flat(6).log(0, 0.3).flat(6).log(0, 0.38).flat(6).logs(0, 0.28).flat(9).cp()
    .flat(16).kick(8, 3.2).gap(9, 7).land(17, 3.8).flat(12).cp()
    .flat(4).span([[0, 0], [5, 1.5]]).fall(1.4, 2.6, 1.5).fall(4.2, 2.6, 1.5).fall(7.0, 2.6, 1.5).deck([[8.4, 1.5], [12, 1.5], [17, 0]]).flat(26).finish() },
  // ---------------------------------------------------------------- the harbour
  { id: 'quayside', name: 'Quayside', level: 0, time: 'dockgold', tip: 'Smooth gas. The ramps do the work, you do the landing.', ...dock(0), make: (c) => c
    .flat(18).bump(8, 1.0).flat(5).kick(5, 1.2).flat(5).land(7, 1.2).flat(8).cp()
    .span([[0, 0], [5, 1.3], [11, 1.3], [15, 0]]).flat(7).pipe(0, 0.42).flat(8).cp()
    .kick(5, 1.3).gap(5, 3.4).land(8, 1.3).flat(9).tunnel(0, 14).bump(7, 0.5).bump(7, 0.5).flat(9).cp()
    .hill(8, 1.9).bridge(11, 0.6).gap(11, 5).flat(4).land(8, 1.9).flat(8).cp()
    .whoops(4, 4, 0.55).flat(6).boom().kick(5.5, 1.5).gap(6, 3.4).land(11, 2.4).flat(10).finish() },

  { id: 'boxtown', name: 'Box Town', level: 1, time: 'docknoon', tip: 'Roof to roof. Brake on the steel, not in the air.', ...dock(2), make: (c) => c
    .flat(18).deck([[0, 0], [7, 2.59]]).container(7).container(14.9).deck([[21, 2.59], [28, 0]]).kill1(13.2, 14.8).flat(36).cp()
    .crate(0).crate(0.75).crate(0.36, 1.05).flat(8).car(0, 'van').deck([[-6.2, 0], [-1.0, 1.95]]).flat(16).cp()
    .deck([[0, 0], [6.5, 2.59]]).container(6.5).deck([[9.3, 2.6], [12.5, 3.7]]).container(15.4).seesaw(25.6, 7, 3.45, 0.3).container(29.6).deck([[35.7, 2.59], [42.5, 0]]).kill1(12.6, 29.5).flat(50).cp()
    .kick(5.5, 1.6).gap(7, 3.4).land(9, 1.6).flat(9).log(0, 0.3).flat(7).cp()
    .hill(9, 2.4).flat(4).boom().kick(5, 1.4).gap(7, 3.4).land(13, 3.2).flat(10).finish() },

  { id: 'pipeline', name: 'Pipeline', level: 1, time: 'dockdawn', tip: 'Front wheel over, weight forward, rear wheel follows.', ...dock(6), make: (c) => c
    .flat(16).pipe(0, 0.45).flat(5).pipe(0, 0.55).flat(8).tunnel(0, 11).pipe(5.5, 0.3).flat(17).cp()
    .drum(0, 0.8, 0.12, -1.6).flat(6).pipe(0, 0.62).flat(3.4).pipe(0, 0.62).flat(9).cp()
    .hill(7, 1.7).flat(2.6).gap(4.6, 3.4).flat(3.4).bridge(13, 0.8).gap(13, 5).flat(4).land(7, 1.7).flat(8).cp()
    .lift(4, 4.2, 0.02, 3.0, 6.2, 0).deck([[6.2, 3.0], [12, 3.0]]).deck([[14, 2.8], [18.5, 2.8], [26, 0]]).kill1(6.4, 18.6).flat(34).cp()
    .loop(18, 3.3).flat(32).boom(0, 1.2).kick(6, 1.9).gap(8, 3.4).land(12, 2.8).flat(10).finish() },

  { id: 'nightcargo', name: 'Night Cargo', level: 2, time: 'docknight', tip: 'The platforms are the only way up. Count them in.', ...dock(1), make: (c) => c
    .flat(18).deck([[0, 0], [6.4, 2.59]]).container(6.4).lift(14.9, 4, 2.59, 5.2, 6, 0.4).container(17.3).container(17.3, 2.59).deck([[23.4, 5.18], [29, 2.6]]).container(29).deck([[35.1, 2.59], [41, 0]]).kill1(12.6, 17.2).flat(49).cp()
    .kick(6, 1.8).gap(9, 3.4).land(10, 1.8).flat(8).barrel(0, 0.32, 0.32).barrel(0.7, 0.32, 0.32).flat(9).cp()
    .deck([[0, 0], [6.4, 2.59]]).container(6.4).fall(14.0, 2.6, 2.59, { wait: 0.45 }).fall(16.9, 2.6, 2.59, { wait: 0.45 }).container(18.5).deck([[24.6, 2.59], [27.4, 3.5]]).deck([[32, 2.6], [37, 2.6], [44, 0]]).kill1(12.6, 18.4).kill1(27.5, 31.9).flat(52).cp()
    .hill(6, 1.8).swing(2.6, 6.6, 3.3, 0.42, 3.4, 0.9).flat(7).land(7, 1.8).flat(8).cp()
    .bump(9, 1.7).flat(6).boom(0, 1.3).kick(6.5, 2.2).gap(11, 5).land(14, 3.4).flat(10).finish() },

  { id: 'tankfarm', name: 'Tank Farm', level: 2, time: 'dockdusk', tip: 'Two loops, one throttle. Keep it open.', ...dock(7), make: (c) => c
    .flat(22).loop(8, 3.4).flat(23).cp()
    .pipe(0, 0.6).flat(3.0).pipe(0, 0.7).flat(3.0).pipe(0, 0.78).flat(10).drum(0, 0.95, 0.15, -2.2).flat(10).cp()
    .kick(6, 1.9).gap(9, 3.4).land(10, 1.9).flat(9).draw(0, 6.4, 0, 1.15, 0.33, -8).deck([[6.1, 2.05], [11.5, 2.05], [18, 0]]).flat(27).cp()
    .hill(6, 1.9).gap(4.2, 5).flat(2.6).pipe(0, 0.3).flat(2.6).gap(4.4, 5).flat(6).bridge(12, 1.1).gap(12, 5).flat(4).land(7, 1.9).flat(8).cp()
    .flat(6).loop(8, 3.7).flat(26).boom(0, 1.4).kick(7, 2.4).gap(12, 5).land(15, 3.6).flat(10).finish() },

  { id: 'brickworks', name: 'Brickworks', level: 3, time: 'dockrain', tip: 'Wet steel. Short bursts of gas, long looks ahead.', ...dock(4), make: (c) => c
    .flat(16).box(0, 2.8, 1.0, { look: 'pallets' }).box(2.8, 2.8, 1.9, { look: 'pallets' }).flat(13).pipe(0, 0.78).flat(3.6).pipe(0, 0.85).flat(10).cp()
    .hill(5, 1.8).gap(4.2, 5).flat(2.4).swing(-1.2, 6.6, 3.2, 0.42, 3, 0.98).gap(4.2, 5).flat(2.4).gap(4.4, 5).flat(6).cp()
    .drum(0, 0.95, 0.15, -2.6).drum(3.1, 1.0, 0.5, -2.6).flat(14).lift(3, 4, 0.02, 3.9, 6, 0).deck([[5.15, 3.9], [11, 3.9]]).fall(12.6, 2.4, 3.9, { wait: 0.35 }).fall(15.5, 2.4, 3.9, { wait: 0.35 }).deck([[17.1, 3.9], [21, 3.9], [30, 0]]).kill1(5.3, 21).flat(38).cp()
    .crate(0).crate(0, 1.05).crate(0.75).flat(6).logs(0, 0.32).flat(8).car(0, 'pickup').deck([[-3.4, 0], [0.1, 1.0]]).tyre(5.9, 0.6).flat(18).cp()
    .hill(8, 2.6).flat(3).gap(4.6, 5).flat(3).boom(0, 1.4).kick(6, 2.0).gap(9, 5).land(14, 4.2).flat(10).finish() },

  { id: 'stevedore', name: 'Stevedore', level: 3, time: 'dockgold', tip: 'Hop to the second box from a standstill: crouch, release, lean.', ...dock(5), make: (c) => c
    .flat(16).deck([[0, 0], [6.4, 2.59]]).container(6.4).container(13.9).box(13.9, 3, 0.95, { y: 2.59, look: 'pallets' }).container(22.0).deck([[28.1, 2.59], [35, 0]]).kill1(12.6, 13.8).kill1(20.1, 21.9).flat(43).cp()
    .seesaw(5, 7, 1.2).flat(13).tyre(0, 0.8).tyre(2.0, 0.9).flat(10).cp()
    .deck([[0, 0], [6.4, 2.59]]).container(6.4).swing(16.3, 8.9, 4.0, 0.44, 3.2, 0.9).deck([[12.5, 2.59], [14.6, 2.59]]).deck([[18.2, 2.59], [20.4, 2.59]]).fall(22.1, 2.6, 2.59, { wait: 0.4 }).container(23.9).deck([[30, 2.59], [37, 0]]).kill1(14.8, 18.1).kill1(20.6, 23.7).flat(45).cp()
    .box(0, 2.6, 1.0, { look: 'pallets' }).box(2.6, 2.6, 2.0, { look: 'pallets' }).flat(12).drum(0, 1.0, 0.2, -2.6).flat(10).cp()
    .kick(6.5, 2.2).gap(11, 5).land(11, 2.2).flat(10).boom(0, 1.4).kick(6, 2.1).gap(10, 5).land(14, 3.6).flat(10).finish() },

  { id: 'overtime', steel: true, name: 'Overtime', level: 4, time: 'docknight', tip: 'Nothing here holds still. Neither should you.', ...dock(3), make: (c) => c
    .flat(16).rock(0, 'boulder_04', 1.0).pipe(3.6, 0.9).flat(11).box(0, 2.6, 1.0, { look: 'pallets' }).box(2.6, 2.6, 2.05, { look: 'pallets' }).flat(12).cp()
    .drum(0, 0.95, 0.2, -3).drum(2.9, 1.0, 0.6, -3).drum(6.0, 1.0, 1.0, -3).flat(15).cp()
    .lift(3, 4, 0.02, 4.2, 6, 0).deck([[5.15, 4.2], [9.5, 4.2]]).fall(10.9, 2.0, 4.2, { wait: 0.3 }).fall(13.6, 2.0, 4.4, { wait: 0.3 }).swing(18.6, 9.6, 3.9, 0.45, 3.0, 0.95).deck([[15.1, 4.5], [22.5, 4.5]]).deck([[25.0, 4.0], [30, 4.0], [39, 0]]).kill1(5.3, 30).flat(47).cp()
    .hill(5, 1.8).gap(4.4, 5).flat(2.2).gap(4.6, 5).flat(2.2).swing(-1.1, 6.6, 3.2, 0.42, 2.8, 1.02).gap(4.2, 5).flat(5).cp()
    .logs(0, 0.36).flat(5).tyre(0, 0.95).tyre(2.3, 1.05).flat(10).container(6.2, 0, { h: 2.59 }).deck([[0, 0], [6.2, 2.59]]).deck([[12.3, 2.59], [14.6, 3.4]]).deck([[19, 2.4], [23, 2.4], [30, 0]]).kill1(14.7, 18.9).flat(38).cp()
    .hill(9, 3.0).flat(3).gap(4.5, 5).flat(3).boom(0, 1.5).kick(5.5, 1.8).gap(9, 6).land(17, 4.8).flat(10).finish() },

  { id: 'leap', event: true, name: 'The Ramp', level: 1, time: 'alpdawn', tip: '', ...alp(2), make: (c) => c
    .flat(16).hill(36, 17).flat(4).cp().flat(5).curve(40, 2, (t) => t * t * (3 - 2 * t)).kick(13, 6.4).mark('lip').drop(3.2, 0.5).curve(56, -4, (t) => t).curve(44, -7, (t) => 1 - (1 - t) ** 2).flat(46).finish() },
  { id: 'mile', event: true, name: 'The Long Straight', level: 0, time: 'lakegold', tip: '', ...lake(2), make: (c) => c.flat(120).bump(14, 0.25).flat(60).bump(16, 0.35).flat(60).bump(12, 0.3).flat(20).finish() },
  { id: 'wall', event: true, name: 'The Wall', level: 2, time: 'alpnoon', tip: '', ...alp(7), make: (c) => c
    .flat(20).hill(10, 2.4).flat(6).hill(9, 3.0).flat(6).hill(9, 3.6).flat(6).hill(8.5, 4.1).flat(6).hill(8, 4.6).flat(6).hill(7.5, 5.2).flat(6).finish() },

  // ---------------------------------------------------------------- the stadium: two lanes, nothing that moves, short and fast
  { id: 'cup1', name: 'Opening Night', level: 0, ...cup, make: (c) => c
    .flat(18).bump(8, 1.1).flat(4).kick(5, 1.2).gap(5, 3).land(8, 1.2).flat(8).cp()
    .span([[0, 0], [5, 1.4], [11, 1.4], [15, 0]]).flat(6).log(0, 0.24).flat(8).cp()
    .whoops(4, 4, 0.5).flat(5).kick(5, 1.3).gap(6, 3).land(9, 1.3).flat(8).cp()
    .hill(10, 2.8).flat(3).boom().kick(5, 1.1).gap(6, 3).land(12, 3.9).flat(8).finish() },
  { id: 'cup2', name: 'Double Header', level: 1, ...cup, make: (c) => c
    .flat(18).kick(5, 1.3).gap(6, 3).land(5, 0.8).kick(5, 1.2).gap(6, 3).land(9, 1.7).flat(8).cp()
    .deck([[-0.2, 0], [6, 2.2]]).container(6.05).container(14.4).deck([[20.5, 2.59], [26, 0]]).flat(33).cp()
    .log(0, 0.3).flat(6).logs(0, 0.26).flat(9).cp()
    .kick(6, 1.8).gap(8, 3.5).land(11, 1.8).flat(6).boom().bump(10, 2).flat(10).finish() },
  { id: 'cup3', name: 'Floodlights', level: 2, ...cup, make: (c) => c
    .flat(17).box(0, 3, 0.8, { look: 'pallets' }).box(3, 3, 1.5, { look: 'pallets' }).flat(14).cp()
    .kick(6, 1.9).gap(9, 3.5).land(11, 1.9).flat(11).loop(8, 3.3).flat(24).cp()
    .tyre(0, 0.55).flat(4).tyre(0, 0.65).flat(9).hill(5, 1.6).gap(4.4, 3.5).flat(3).gap(4.6, 3.5).flat(3).land(6, 1.6).flat(6).cp()
    .hill(10, 3.2).flat(3).boom(0, 1.2).kick(6, 1.8).gap(9, 3.5).land(14, 5).flat(8).finish() },
  { id: 'cup4', name: 'Steel and Noise', level: 2, ...cup, make: (c) => c
    .flat(18).kick(6, 2).gap(8, 3.5).land(10, 2).flat(9).cp()
    .deck([[-0.2, 0], [6, 2.2]]).container(6.05).deck([[7.4, 2.59], [12.06, 4.75]]).container(12.11).container(12.11, 2.59).deck([[18.2, 5.18], [35, 0]]).flat(41).cp()
    .rock(0, 'boulder_05', 0.9).flat(6).rock(0, 'boulder_02', 1.0).flat(10).cp()
    .hill(9, 2.8).flat(3).kick(5, 1.6).gap(9, 3.5).land(8, 2.0).boom(0, 1.2).kick(6, 1.8).gap(9, 3.5).land(13, 4.2).flat(8).finish() },
  { id: 'cup5', name: 'The Final', level: 3, ...cup, make: (c) => c
    .flat(17).logs(0, 0.32).flat(8).box(0, 2.8, 1.0, { look: 'pallets' }).box(2.8, 2.8, 1.9, { look: 'pallets' }).flat(14).cp()
    .hill(6, 2).gap(4.6, 3.5).flat(2.6).gap(4.6, 3.5).flat(2.4).gap(4.4, 3.5).flat(3).land(6, 2).flat(6).cp()
    .kick(7, 2.4).gap(12, 3.5).land(13, 2.4).flat(11).loop(8, 3.5).flat(24).cp()
    .rock(0, 'boulder_04', 1.0).rock(3, 'boulder_02', 1.2).flat(11).hill(8, 3).flat(3).boom(0, 1.4).kick(7, 2.3).gap(12, 3.5).land(15, 5.3).flat(8).finish() },
].map((m) => { m.place ||= 'canyon'; return new Course(m, m.make); });

const LATER = ['quarry', 'freight', 'forge', 'ferry', 'logjam', 'millrace', 'sledge', 'glacier', 'avalanche', 'quayside', 'boxtown', 'pipeline', 'nightcargo', 'tankfarm', 'brickworks', 'stevedore', 'overtime']; // added after the first 22; numbered last so that older courses keep their contracts
/** The career courses, place by place and easy to hard. nr is the number a course's contracts are drawn from. */
export function rideOrder(all) {
  const R = all.filter((c) => !c.event), P = [...new Set(R.map((c) => c.place))]; [...R.filter((c) => !LATER.includes(c.id)), ...LATER.map((id) => R.find((c) => c.id === id))].forEach((c, i) => { c.nr = i; });
  return R.map((c, i) => [P.indexOf(c.place) * 100 + c.level * 10 + i / 100, c]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
}
