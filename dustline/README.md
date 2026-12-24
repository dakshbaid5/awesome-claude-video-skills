# Dustline

Freestyle motocross and racing in the browser: three rival riders on the same physics as you, a red desert canyon, two steel kickers, dirt landings and a 1.7 km track. No build step.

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

Gamepads and touch screens are supported.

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
