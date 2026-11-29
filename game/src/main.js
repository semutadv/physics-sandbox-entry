// BANGUN! Physics Sandbox Lab — entry point. Wires the world, renderer and
// input together, runs the fixed-step loop, and (when ?shot= is present)
// stages one deterministic screenshot frame instead of playing live.

import { STEP } from './config.js';
import { stepWorld } from './engine.js';
import { consumeWorldEvents, updateParticles } from './particles.js';
import { createBackdrop, drawScene } from './render.js';
import { attachInput } from './input.js';
import { readShotRequest, resetGame, stageShot } from './shots.js';
import { destructionRatio } from './hud.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

/** All mutable game state in one place; modules receive this, never globals. */
const game = {
  world: null,
  particles: null,
  backdrop: createBackdrop(),
  tool: 'box',
  paused: false,
  colourIndex: 0,
  linkFirst: null,
  dragSpawn: null,
  grabJoint: null,
  erasing: false,
  pointer: { x: 0, y: 0, down: false },
  showTitle: false,
  fps: 60,
  actionFlash: null,
  flashUntil: 0,
  resetRequested: false,
  seed: 1,
};

function announceStatus() {
  if (!statusEl || !game.world) return;
  const objects = game.world.bodies.filter((b) => !b.isStatic).length;
  const destruction = Math.round(destructionRatio(game.world) * 100);
  statusEl.textContent =
    'BANGUN! Physics Sandbox Lab. ' + objects + ' objects, destruction ' + destruction + ' percent.';
}

const shotRequest = readShotRequest();
if (shotRequest) {
  // Screenshot mode: stage deterministically, draw exactly one frame, done.
  stageShot(game, shotRequest.name, shotRequest.seed);
  drawScene(ctx, game);
  announceStatus();
  window.__shotReady = true;
} else {
  resetGame(game, game.seed);
  attachInput(canvas, game);
  announceStatus();

  let last = performance.now();
  let accumulator = 0;
  let frameCount = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (dt > 0) game.fps = game.fps * 0.92 + (1 / dt) * 0.08;

    if (game.resetRequested) {
      game.resetRequested = false;
      resetGame(game, game.seed);
    }
    if (game.actionFlash && now > game.flashUntil) game.actionFlash = null;

    accumulator += dt;
    while (accumulator >= STEP) {
      if (!game.paused) stepWorld(game.world);
      accumulator -= STEP;
    }
    consumeWorldEvents(game.world, game.particles);
    if (!game.paused) updateParticles(game.particles, dt);
    drawScene(ctx, game);

    frameCount += 1;
    if (frameCount % 30 === 0) announceStatus();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
