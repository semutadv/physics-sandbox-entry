// Staged screenshot scenes behind ?shot=start|play|end|build&seed=1.
// Each one builds the real demo scene in a fresh world, fires real actions,
// then advances the simulation a FIXED number of fixed steps — the same seed
// always produces the same frame, with no dependence on wall-clock timing.

import { STEP, GROUND_Y } from './config.js';
import { createWorld, stepWorld, removeBody, addBody } from './engine.js';
import { resetBodyIds, createBoxBody, createCircleBody } from './bodies.js';
import { resetJointIds } from './joints.js';
import { createParticles, updateParticles, consumeWorldEvents } from './particles.js';
import {
  buildDemoScene, buildPyramid, actionTopple, actionLaunchCar,
} from './scenes.js';
import { placeBomb, createLink } from './tools.js';

/** Read ?shot=<name>&seed=<n> from the page URL; null when absent. */
export function readShotRequest() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get('shot');
  if (!name) return null;
  const seed = Number(params.get('seed') ?? 1);
  return { name, seed: Number.isFinite(seed) && seed > 0 ? Math.floor(seed) : 1 };
}

/** Tear the game down to a fresh world with the demo scene built. */
export function resetGame(game, seed) {
  resetBodyIds();
  resetJointIds();
  game.world = createWorld(seed);
  game.particles = createParticles();
  game.linkFirst = null;
  game.dragSpawn = null;
  game.grabJoint = null;
  game.erasing = false;
  game.showTitle = false;
  game.paused = false;
  buildDemoScene(game.world);
}

/** Advance a staged scene n fixed steps, feeding particles as we go. */
function stepStaged(game, n) {
  for (let i = 0; i < n; i++) {
    stepWorld(game.world);
    consumeWorldEvents(game.world, game.particles);
    updateParticles(game.particles, STEP);
  }
}

/** start/cover: the demo scene intact under the title banner. */
function stageStart(game) {
  game.showTitle = true;
  stepStaged(game, 50);
}

/** play: the wrecking ball swings through the tower, mid-collapse. */
function stagePlay(game) {
  const { ball, links } = game.world.wrecking;
  ball.vx -= 560;
  for (const link of links) link.vx -= 250;
  // Two loose crates tumble in from above for extra flying debris.
  addBody(game.world, createBoxBody({ kind: 'box', x: 285, y: 120, w: 40, h: 40, colour: '#8ac926' }));
  addBody(game.world, createBoxBody({ kind: 'box', x: 395, y: 84, w: 34, h: 34, colour: '#4cc9f0' }));
  // 100 steps: the ball has smashed in and is swinging back through the
  // debris while the tower is still folding — the money frame.
  stepStaged(game, 100);
}

/** end: car mid-flight off the ramp, dominoes folding, a bomb bursting. */
function stageEnd(game) {
  actionLaunchCar(game.world);
  actionTopple(game.world);
  placeBomb(game.world, 648, 462, 0.52);
  stepStaged(game, 96);
}

/** build: the car cleared away, a fresh pyramid and parts just spawned. */
function stageBuild(game) {
  stepStaged(game, 30);
  const car = game.world.car;
  removeBody(game.world, car.chassis);
  removeBody(game.world, car.cabin);
  for (const wheel of car.wheels) removeBody(game.world, wheel);
  buildPyramid(game.world, 905, GROUND_Y, 40);
  const plank = createBoxBody({ kind: 'plank', x: 905, y: GROUND_Y - 178, w: 196, h: 14, colour: '#9b5de5' });
  addBody(game.world, plank);
  addBody(game.world, createCircleBody({ kind: 'ball', x: 1064, y: 330, r: 15, colour: '#f15bb5' }));
  addBody(game.world, createCircleBody({ kind: 'wheel', x: 1136, y: GROUND_Y - 21, r: 21, colour: '#4361ee' }));
  const ballA = createCircleBody({ kind: 'ball', x: 856, y: 428, r: 13, colour: '#38b6a5' });
  const ballB = createCircleBody({ kind: 'ball', x: 954, y: 428, r: 13, colour: '#ffd166' });
  addBody(game.world, ballA);
  addBody(game.world, ballB);
  createLink(game.world, 'spring', { body: ballA, x: ballA.x, y: ballA.y }, { body: ballB, x: ballB.x, y: ballB.y });
  game.tool = 'plank';
  stepStaged(game, 25);
}

/**
 * Stage the named screenshot scene in a fresh world. Any unknown name is
 * treated as 'start'. After this returns, one rendered frame IS the shot.
 */
export function stageShot(game, name, seed) {
  resetGame(game, seed);
  if (name === 'play') stagePlay(game);
  else if (name === 'end') stageEnd(game);
  else if (name === 'build') stageBuild(game);
  else stageStart(game);
}
