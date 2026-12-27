// The places the courses lie in: what covers the ground, what grows there, and the light at each hour.
import { TIMES } from '../shared.js';

const rocks = { mossa: /^mossa/, mossb: /^mossb/ }, texOf = (n) => (rocks.mossa.test(n) ? 'mossa' : rocks.mossb.test(n) ? 'mossb' : /^sap_/.test(n) ? 'firleaf' : n.replace(/^(fern|shrub|stump|trunk)_[a-g]$/, '$1'));
const plants = { firleaf: 1, jacaleaf: 1, smaltleaf: 1 }; for (const k of 'abcd') plants['fern_' + k] = plants['shrub_' + k] = 1;
const reach = {}; for (const k of 'abcd') { reach['fern_' + k] = 70; reach['shrub_' + k] = 130; }

export const PLACES = {
  canyon: { name: 'Red Canyon', board: 'RED CANYON SERIES', about: 'Dry riverbeds and red cliffs', dir: 'world/', look: {} },
  alps: { name: 'Frostjoch', board: 'FROSTJOCH WINTER CUP', about: 'Deep snow under a granite wall', dir: 'world/alps/', dust: [0.70, 0.73, 0.78], tint: [1.36, 1.92, 2.70], clod: 0xb9bfc8, snow: 1,
    look: { ground: ['snow0', 'snow1', 'snow2', 'snow3'], theme: 1, files: ['rock.glb', 'misc.glb', 'wild.glb', 'tree.glb'], texOf, plants, reach, noGrass: true, stones: 0.35 } },
  lake: { name: 'Solvik Lake', board: 'SOLVIK LAKE OPEN', about: 'Meadows and forest along the water', dir: 'world/lake/', dust: [0.13, 0.085, 0.050], tint: [0.62, 0.70, 0.72], clod: 0x3a2517,
    look: { ground: ['green0', 'green1', 'green2', 'green3'], theme: 2, files: ['rock.glb', 'misc.glb', 'wild.glb', 'tree.glb'], texOf, plants, reach, noGrass: true, stones: 0.5, water: 0 } },
  dock: { name: 'Port Kestrel', board: 'KESTREL HARBOUR RUSH', about: 'Cranes, containers and wet concrete', dir: 'world/dock/', docks: true, dust: [0.20, 0.155, 0.115], tint: [0.80, 0.84, 0.90], clod: 0x57493a,
    look: { ground: ['dock0', 'dock1', 'dock2', 'dock3'], theme: 3, files: ['rock.glb', 'misc.glb'], texOf, plants: {}, noGrass: true, stones: 0, bare: true, water: 0 } },
  arena: { name: 'Dustline Arena', board: 'CUP NIGHT', about: 'Forty thousand seats, two lanes, one winner', dir: 'world/arena/', arena: true, dust: [0.30, 0.19, 0.12], look: { bare: true, soil: [0.50, 0.47, 0.47], noGrass: true, files: ['rock.glb', 'misc.glb'] } },
};

Object.assign(TIMES, {
  stadium: { ...TIMES.night, ground: [0.10, 0.075, 0.05], sun: [1.0, 0.97, 0.92], heat: 0, env: 1.7, exposure: 0.72, air: { den: 0.0045, top: 16, far: 120, sun: [0, 0, 0], amb: [0.030, 0.036, 0.055] } },
  alpgold: { ...TIMES.golden, ground: [0.50, 0.50, 0.58], fx: [0.52, 0.52, 0.60], heat: 0, sunI: 9.5, env: 1.05, exposure: 0.60, haze: [0.42, 0.52, 0.74], hazeSun: [1.75, 1.12, 0.66], fog: 0.00016, air: { den: 0.0035, top: 12, far: 110, sun: [2.2, 1.45, 0.85], amb: [0.22, 0.26, 0.36] } },
  alpnoon: { base: 'noon', sunU: 0.6005, ground: [0.70, 0.76, 0.86], fx: [0.60, 0.66, 0.78], shaft: [0.4, 0.4, 0.4], warm: 0, heat: 0,
    sky: 'sky_clear', sun: [1.0, 0.95, 0.88], sunI: 7.2, env: 0.80, skyGain: 0.85, sat: 1.3, exposure: 0.58, haze: [0.58, 0.72, 0.95], hazeSun: [0.98, 0.98, 0.98], fog: 0.00011, disc: [40, 38, 34] },
  alpdawn: { base: 'golden', sunU: 0.6047, ground: [0.42, 0.34, 0.42], fx: [0.46, 0.40, 0.50], shaft: [1.3, 0.8, 0.65], warm: 0.4, heat: 0, air: { den: 0.015, top: 5, far: 130, sun: [1.55, 1.10, 0.82], amb: [0.26, 0.31, 0.42] },
    sky: 'sky_dawn', sun: [1.0, 0.70, 0.50], sunI: 7.8, env: 0.95, skyGain: 0.36, sat: 1.15, exposure: 0.76, haze: [0.35, 0.38, 0.49], hazeSun: [1.45, 0.98, 0.70], fog: 0.0005, disc: [34, 20, 12] },
  blizzard: { base: 'noon', sunU: 0.2531, ground: [0.36, 0.39, 0.44], fx: [0.50, 0.54, 0.60], shaft: [0, 0, 0], warm: 0, heat: 0, snow: 1, air: { den: 0.0100, top: 30, far: 120, sun: [0.05, 0.05, 0.06], amb: [0.44, 0.49, 0.56] },
    sky: 'sky_storm', sun: [0.88, 0.94, 1.0], sunI: 1.6, env: 1.35, skyGain: 1.15, exposure: 0.74, haze: [0.50, 0.55, 0.62], hazeSun: [0.54, 0.58, 0.64], fog: 0.0032, disc: [0, 0, 0] },
  alpnight: { ...TIMES.night, ground: [0.060, 0.062, 0.072], heat: 0, snow: 0.42, sunI: 5.6, exposure: 0.80, env: 1.7, air: { den: 0.0050, top: 9, far: 80, sun: [0, 0, 0], amb: [0.014, 0.019, 0.032] } },
  lakemist: { base: 'golden', sunU: 0.605, ground: [0.15, 0.17, 0.10], fx: [0.32, 0.34, 0.36], shaft: [1.1, 0.95, 0.75], warm: 0.3, heat: 0, air: { den: 0.026, top: 4.5, far: 150, sun: [1.5, 1.25, 0.95], amb: [0.34, 0.37, 0.41] },
    sky: 'sky_mist', sun: [1.0, 0.83, 0.62], sunI: 6.2, env: 0.95, skyGain: 0.72, sat: 1.2, exposure: 0.80, haze: [0.55, 0.60, 0.68], hazeSun: [1.5, 1.18, 0.85], fog: 0.0011, disc: [26, 21, 15] },
  lakenoon: { base: 'noon', sunU: 0.5951, ground: [0.20, 0.23, 0.11], fx: [0.40, 0.42, 0.46], shaft: [0.45, 0.45, 0.4], warm: 0.2, heat: 0,
    sky: 'sky_fair', sun: [1.0, 0.95, 0.87], sunI: 8.8, env: 0.95, skyGain: 1.0, sat: 1.15, exposure: 0.66, haze: [0.55, 0.68, 0.88], hazeSun: [0.95, 0.95, 0.93], fog: 0.00016, disc: [0, 0, 0] },
  lakegold: { ...TIMES.golden, ground: [0.17, 0.17, 0.075], fx: [0.30, 0.28, 0.26], heat: 0, fog: 0.00030, air: { den: 0.0060, top: 7, far: 110, sun: [2.6, 1.8, 1.05], amb: [0.20, 0.21, 0.22] } },
  lakerain: { ...TIMES.rain, ground: [0.10, 0.12, 0.08], haze: [0.33, 0.38, 0.42], fog: 0.0011 },
  lakenight: { ...TIMES.nightrain, ground: [0.026, 0.032, 0.020] },
  dockgold: { ...TIMES.golden, ground: [0.20, 0.17, 0.14], fx: [0.32, 0.28, 0.25], heat: 0, fog: 0.00042, lamps: 2, air: { den: 0.0075, top: 12, far: 130, sun: [2.4, 1.7, 1.0], amb: [0.22, 0.21, 0.22] } },
  docknoon: { base: 'noon', sunU: 0.5951, ground: [0.27, 0.26, 0.24], fx: [0.42, 0.43, 0.46], shaft: [0.45, 0.45, 0.4], warm: 0.2, heat: 0.0002,
    sky: 'sky_fair', sun: [1.0, 0.95, 0.87], sunI: 8.4, env: 0.90, skyGain: 1.0, sat: 1.15, exposure: 0.62, haze: [0.55, 0.66, 0.84], hazeSun: [0.95, 0.95, 0.93], fog: 0.00022, disc: [0, 0, 0] },
  dockrain: { ...TIMES.rain, ground: [0.13, 0.135, 0.14], haze: [0.34, 0.37, 0.41], fog: 0.0010, lamps: 4 },
  dockdusk: { ...TIMES.dusk, ground: [0.13, 0.10, 0.09], lamps: 6 },
  dockdawn: { ...TIMES.dawn, ground: [0.22, 0.17, 0.17], fog: 0.0008, lamps: 5, air: { den: 0.017, top: 7, far: 150, sun: [1.9, 1.2, 0.9], amb: [0.28, 0.25, 0.32] } },
  docknight: { ...TIMES.nightrain, ground: [0.045, 0.045, 0.048] },
  lakedusk: { ...TIMES.dusk, ground: [0.12, 0.11, 0.08] },
});
for (const k in PLACES) PLACES[k].id = k;
