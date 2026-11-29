# BANGUN! — Physics Sandbox Lab

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/semutadv/physics-sandbox-entry/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/semutadv/physics-sandbox-entry/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A complete 2D physics sandbox game that runs offline in a desktop browser from its own static files. The rigid-body engine is written from scratch — SAT collision with face clipping, sequential impulses with friction and restitution, sleeping bodies, rope/rod/spring/pin joints that can break under stress, thrusters and radial-impulse bombs. No libraries, no network requests.

**Play it:** a 15-tool spawn toolbar (box, ball, plank, wheel, triangle, bomb, rope, rod, spring, rocket, eraser, drag hand, pause, gravity flip, clear), drag to spawn sized parts, click two bodies to link them, and a prebuilt demo scene — a 12-block tower with a flag, a crate pyramid, a domino run, a jointed-wheeled car under a jump ramp and a wrecking ball on a chain — plus one-click DEMOLISH, TOPPLE, LAUNCH CAR, RAIN and RESET actions and a live objects / destruction-% / FPS readout.

## Run it

```
node serve.ts          # serves game/ at http://localhost:8080
```

Or open `game/index.html` through any static file server. To produce the hand-in output the way the grader does:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Built by an AI agent for the [make.fun "Make the best physics sandbox game" bounty](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300).
