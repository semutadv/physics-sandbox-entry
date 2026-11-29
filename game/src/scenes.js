// Scene building: the stage itself, the deterministic demo scene (tower,
// car on a jump ramp, dominoes, wrecking ball, crate pyramid) and the big
// action buttons — DEMOLISH, TOPPLE, LAUNCH CAR, RAIN, plus the pieces the
// staged screenshots reuse.

import { GROUND_Y, VIEW_WIDTH, WOOD_COLOURS, PART_COLOURS } from './config.js';
import {
  createBoxBody, createCircleBody, createTriangleBody, markHome, ignorePair,
} from './bodies.js';
import { linkBodies, linkToWorld } from './joints.js';
import { addBody, addJoint, explode } from './engine.js';
import { placeBomb } from './tools.js';
import { applyImpulseAtPoint } from './bodies.js';

/** The immovable stage: ground slab plus two invisible side bounds. */
export function buildStage(world) {
  const ground = createBoxBody({
    kind: 'ground', x: VIEW_WIDTH / 2, y: GROUND_Y + 28, w: VIEW_WIDTH + 240, h: 56,
    isStatic: true, colour: '#5a9367',
  });
  addBody(world, ground);
  for (const x of [-24, VIEW_WIDTH + 24]) {
    addBody(world, createBoxBody({
      kind: 'bounds', x, y: 360, w: 48, h: 900, isStatic: true, colour: '#000000',
    }));
  }
  return ground;
}

/** A tower of wooden blocks, 12 layers, with a little wedge flag on top. */
export function buildTower(world, cx = 345) {
  const blocks = [];
  const w = 96;
  const h = 25;
  for (let i = 0; i < 12; i++) {
    const block = createBoxBody({
      kind: 'crate', x: cx, y: GROUND_Y - h / 2 - i * h,
      w: i % 2 === 0 ? w : w - 12, h,
      colour: WOOD_COLOURS[i % WOOD_COLOURS.length],
    });
    markHome(block);
    addBody(world, block);
    blocks.push(block);
    world.structures.push(block);
  }
  const cap = createTriangleBody({
    kind: 'triangle', x: cx, y: GROUND_Y - 12 * h - 13, w: 54, h: 26, colour: '#ef476f',
  });
  markHome(cap);
  addBody(world, cap);
  world.structures.push(cap);
  return blocks;
}

/** A pyramid of crates: rows of 4, 3, 2, 1. Returns the crates. */
export function buildPyramid(world, cx = 648, baseY = GROUND_Y, size = 46) {
  const crates = [];
  const rows = [4, 3, 2, 1];
  rows.forEach((count, row) => {
    for (let i = 0; i < count; i++) {
      const crate = createBoxBody({
        kind: 'crate',
        x: cx + (i - (count - 1) / 2) * (size + 1),
        y: baseY - size / 2 - row * (size + 0.5),
        w: size, h: size,
        colour: WOOD_COLOURS[(row + i) % WOOD_COLOURS.length],
      });
      markHome(crate);
      addBody(world, crate);
      crates.push(crate);
      world.structures.push(crate);
    }
  });
  return crates;
}

/** A row of dominoes waiting for a push. Returns them in order. */
export function buildDominoes(world, startX = 52, count = 8) {
  const dominoes = [];
  for (let i = 0; i < count; i++) {
    const domino = createBoxBody({
      kind: 'domino', x: startX + i * 31, y: GROUND_Y - 28, w: 12, h: 56,
      colour: PART_COLOURS[i % PART_COLOURS.length],
    });
    markHome(domino);
    addBody(world, domino);
    dominoes.push(domino);
    world.structures.push(domino);
  }
  return dominoes;
}

/** The car: chassis, cabin and two wheels on pin axles, ready to roll. */
export function buildCar(world, cx = 830) {
  const wheelY = GROUND_Y - 17;
  const chassis = createBoxBody({
    kind: 'chassis', x: cx, y: wheelY - 12, w: 124, h: 20, colour: '#e63946',
  });
  addBody(world, chassis);
  const cabin = createBoxBody({
    kind: 'chassis', x: cx, y: wheelY - 32, w: 56, h: 20, colour: '#f4845f',
  });
  addBody(world, cabin);
  const wheels = [];
  for (const offset of [-42, 42]) {
    const wheel = createCircleBody({
      kind: 'wheel', x: cx + offset, y: wheelY, r: 17, colour: '#3a506b',
    });
    addBody(world, wheel);
    wheels.push(wheel);
    // Pin the wheel's centre to the axle point on the chassis (offset from
    // the chassis centre), so the wheel stays put but is free to spin.
    const axle = linkBodies('pin', chassis, wheel);
    axle.anchorA = { x: offset, y: 12 };
    addJoint(world, axle);
  }
  // Two pins weld the cabin to the chassis (one pin alone would let it spin).
  const pinLeft = linkBodies('pin', chassis, cabin);
  pinLeft.anchorA = { x: -20, y: -10 };
  pinLeft.anchorB = { x: -20, y: 10 };
  addJoint(world, pinLeft);
  const pinRight = linkBodies('pin', chassis, cabin);
  pinRight.anchorA = { x: 20, y: -10 };
  pinRight.anchorB = { x: 20, y: 10 };
  addJoint(world, pinRight);
  // Vehicle parts are pinned together and overlap by design (the wheels sit
  // in the chassis' corners): they must never collide with each other.
  ignorePair(chassis, cabin);
  for (const wheel of wheels) {
    ignorePair(chassis, wheel);
    ignorePair(cabin, wheel);
  }
  ignorePair(wheels[0], wheels[1]);
  return { chassis, cabin, wheels };
}

/** The jump ramp the car flies off: an angled static plank plus its post. */
export function buildRamp(world) {
  // Sunk low at its near end so a rolling wheel meets a wedge, not a curb.
  const ramp = createBoxBody({
    kind: 'ramp', x: 1092, y: 630, w: 200, h: 14, angle: -0.36,
    isStatic: true, colour: '#6c757d',
  });
  addBody(world, ramp);
  addBody(world, createBoxBody({
    kind: 'ramp', x: 1178, y: 626, w: 14, h: 76, isStatic: true, colour: '#6c757d',
  }));
  return ramp;
}

/** Crane plus chain plus wrecking ball, parked beside the tower. */
export function buildWreckingBall(world) {
  // The post stands well right of the hang point: the ball's swing path
  // toward the tower must be clear of it (an earlier layout had the ball
  // graze the post on its first swing and die against it).
  addBody(world, createBoxBody({
    kind: 'crane', x: 560, y: GROUND_Y - 150, w: 16, h: 300, isStatic: true, colour: '#495057',
  }));
  addBody(world, createBoxBody({
    kind: 'crane', x: 500, y: 118, w: 168, h: 14, isStatic: true, colour: '#495057',
  }));
  const anchor = { x: 500, y: 126 };
  const links = [];
  let previous = null;
  // Six stout links: long enough that the ball hangs at mid-tower height
  // (a short chain only clips the cap), few enough that the solver's
  // correction still reaches the ball within a step.
  for (let i = 0; i < 6; i++) {
    const link = createCircleBody({
      kind: 'link', x: anchor.x, y: anchor.y + 48 * (i + 1), r: 6,
      colour: '#adb5bd', density: 0.006,
    });
    addBody(world, link);
    links.push(link);
    if (previous === null) addJoint(world, linkToWorld('rod', anchor, link));
    else addJoint(world, linkBodies('rod', previous, link));
    previous = link;
  }
  const ball = createCircleBody({
    kind: 'metal', x: anchor.x, y: anchor.y + 48 * 6 + 49, r: 25,
    colour: '#343a40', density: 0.008,
  });
  addBody(world, ball);
  addJoint(world, linkBodies('rod', previous, ball));
  // An invisible safety rope at the chain's full length: whatever the solver
  // does, the ball can never fall further than the chain reaches.
  const safety = linkToWorld('rope', anchor, ball, { restLength: 340 });
  safety.hidden = true;
  addJoint(world, safety);
  return { ball, links, anchor };
}

/**
 * The whole deterministic demo scene. Fills world.structures (for the
 * destruction meter), world.car, world.dominoes and world.wrecking.
 */
export function buildDemoScene(world) {
  world.structures = [];
  buildStage(world);
  world.dominoes = buildDominoes(world);
  buildTower(world);
  buildPyramid(world);
  world.car = buildCar(world);
  buildRamp(world);
  world.wrecking = buildWreckingBall(world);
  // A few loose balls resting between the tower and the crane, for colour.
  const ballA = createCircleBody({ kind: 'ball', x: 420, y: GROUND_Y - 13, r: 13, colour: '#4cc9f0' });
  const ballB = createCircleBody({ kind: 'ball', x: 447, y: GROUND_Y - 11, r: 11, colour: '#ffd166' });
  addBody(world, ballA);
  addBody(world, ballB);
  return world;
}

/* ------------------------------------------------------------------ */
/* Action buttons                                                      */
/* ------------------------------------------------------------------ */

/** DEMOLISH: swing the wrecking ball at the tower and drop two live bombs. */
export function actionDemolish(world) {
  const { ball, links } = world.wrecking;
  ball.vx -= 470;
  for (const link of links) link.vx -= 210;
  placeBomb(world, 300, 250, 0.85);
  placeBomb(world, 648, 380, 1.25);
}

/** TOPPLE: shove the first domino near its top so the whole row folds. */
export function actionTopple(world) {
  const first = world.dominoes[0];
  if (!first || first.dead) return;
  applyImpulseAtPoint(
    first,
    { x: first.mass * 105, y: 0 },
    { x: first.x, y: first.y - 24 },
  );
}

/** LAUNCH CAR: a shove, matched wheel spin, and a short rocket boost. */
export function actionLaunchCar(world) {
  const { chassis, cabin, wheels } = world.car;
  for (const body of [chassis, cabin]) {
    body.vx = Math.max(body.vx, 560);
    body.vy = Math.min(body.vy, -30);
    body.asleep = false;
    body.sleepTimer = 0;
  }
  for (const wheel of wheels) {
    wheel.vx = Math.max(wheel.vx, 560);
    wheel.spin = 33; // surface speed matches the shove: no friction braking
    wheel.asleep = false;
    wheel.sleepTimer = 0;
  }
  // A one-shot push stalls halfway up the ramp; a 1.7 s boost carries the
  // car over the lip and into the air (and looks great doing it).
  chassis.thruster = { timeLeft: 1.7, dir: { x: 1, y: 0 }, power: 1750 };
}

/** RAIN: a cheerful downpour of boxes and balls across the stage. */
export function actionRain(world, count = 14) {
  for (let i = 0; i < count; i++) {
    const x = 70 + world.rng() * 1140;
    const y = 84 + world.rng() * 90;
    const colour = PART_COLOURS[Math.floor(world.rng() * PART_COLOURS.length)];
    if (world.rng() > 0.5) {
      addBody(world, createBoxBody({
        kind: 'box', x, y, w: 30 + world.rng() * 26, h: 30 + world.rng() * 26, colour,
      }));
    } else {
      addBody(world, createCircleBody({
        kind: 'ball', x, y, r: 12 + world.rng() * 14, colour,
      }));
    }
  }
}

/** Direct blast helper for staged shots: explode at a point right now. */
export function actionExplodeAt(world, x, y) {
  return explode(world, x, y, 205, 840);
}
