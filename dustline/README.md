# Dustline: Ultimate Edition

Freestyle motocross and racing in the browser: three rival riders on the same physics as you, a red desert canyon, two steel kickers, dirt landings and a 1.7 km track. No build step.

The folder holds two games that share their models and terrain: Dustline (`index.html`, open world) and **Dustline Trials** (`trials.html`, side-on).

## Dustline Trials

Forty-four side-on courses in five places: Red Canyon, Frostjoch (snow), Solvik Lake (forest and water), Port Kestrel (container harbour) and Dustline Arena (stadium). Checkpoints, faults, medals, a rival ghost, and an hour and weather for each course. Open http://localhost:8000/trials.html.

- **Career:** XP and levels open harder courses, bikes and paint; contracts set side goals.
- **Bikes:** Kora 125, Kora 250, Pico E (electric), Vanta 450.
- **Events:** riding school lessons and skill games. **Stadium:** four cups of three heats, two lanes, one rival.
- **My tracks:** a track editor with 28 pieces, a live 3D view, and share codes to paste to a friend.
- **Party:** two to four riders take turns on one keyboard or controller.

W gas, S brake, A and D lean, hold and release Space to hop, Backspace back to the checkpoint, R restart. Xbox controllers and touch work too.

Courses are lists of pieces in `js/trials/courses.js`; the bike is a 2D rigid-body model in `js/trials/phys.js`; places are in `js/trials/places.js` and the editor in `js/trials/editor.js`.

## Run it

```
cd dustline
python3 -m http.server 8000
```

Open http://localhost:8000 in a desktop browser with a real graphics card. Chrome or Edge is the best bet. "Ultra 4K" in Settings loads 4096 px ground and cliff maps.

## Controls

| Keys | Action |
|---|---|
| W / S | Gas / brakes |
| A / D | Steer, whip in the air |
| ↑ / ↓ | Lean forward / back (front and back flips in the air) |
| Q / E | Spin |
| Space | Hold to load the suspension, let go at the lip to pop |
| Shift | Lock the rear brake |
| J K L I U O M P | Superman, No-Hander, Can-Can, Heel Clicker, Nac-Nac, Cliffhanger, Lazy Boy, Hart Attack |
| V | First person or third person (FPP / TPP) |
| C / N | Next camera in that view / golden hour, midday or floodlit night |
| T / F | Replay / photo mode |
| G | Tear off a muddy goggle lens (first person) |
| R / H | Reset / hide the display |

**Xbox controller** (others with the same layout work too): right and left triggers for gas and brakes, left stick to steer and lean, right stick to spin, A to pop. In the air, A, B, X and Y do tricks, and holding a bumper gives four more. Menus work with the stick or d-pad: A chooses, B goes back, left and right change a setting. It vibrates on landings, crashes and contact, which you can turn off in Settings.

**Touch:** a stick on the left, with gas, brake, pop and trick buttons on the right. Tap the view name to switch between first and third person.

## Modes

| Mode | What it is |
|---|---|
| Free ride | No clock, any trick |
| Race | Two laps against three rivals |
| Championship | Three races: golden hour, midday on the reversed track, and night |
| Big air | Three judged runs at the steel ramp, best one counts |
| Score attack | Two minutes of tricks |
| Track lap | One lap against your own ghost |

"Track: Forward / Reverse" on the menu turns the track around for races and laps. The Garage has eight paint schemes for the bike and the rider's kit.

## How it works

| File | What it does |
|---|---|
| `js/physics.js` | 240 Hz bike model: separate fork and shock with progressive springs, position-sensitive rebound damping and bump stops; engine torque curve, five gears, clutch slip; tyre slip and grip by surface; gyroscopic pitch from gas and rear brake in the air |
| `js/field.js` | Terrain, ramp and obstacle queries |
| `js/world.js` | Terrain material (relief, tyre ruts, sun-traced micro shadows), course, rocks, plants, sky, venue |
| `js/bike.js`, `js/rider.js` | Bike rig (steering, fork, swingarm, chain, wheels) and rider posing with IK |
| `js/ai.js`, `js/rivals.js` | Rival riders: a learned speed plan for every 2 m of track, a driver that works the same controls as the player, bike-to-bike contact |
| `js/ragdoll.js`, `js/fx.js`, `js/audio.js` | Crashes, dust and dirt, RPM-crossfaded engine sound |
| `js/post.js`, `js/game.js` | Post-processing; modes, tricks, scoring, cameras, replay, UI |

Add `?q=low`, `medium`, `high` or `ultra` to the address to force a graphics level.

See [CREDITS.md](CREDITS.md) for sources and licences.

### Paint, rider and camera (Trials)

- `js/trials/paint.js`: twenty paint schemes for the bike and the riding gear. Eight are open from the start; the rest are earned by rider level, medals or cups. The patterns themselves are drawn in the shader (`PATTERN` in `js/bike.js`).
- `js/trials/contact.js`: soft contact shadows under the tyres.
- `shots()` in `js/trials/game.js` reads each course's shape once and decides how far back, how high and from what angle every stretch is filmed.
- The contract that names a bike has been ridden on that bike by the test rider on every course that has one.
