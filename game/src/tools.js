// The builder's tools: what each toolbar button DOES to the world.
// Shape tools spawn from a drag rectangle; bomb, thruster and eraser act on a
// click; rope, rod and spring link two clicked points (body or bare stage).

import { createBoxBody, createCircleBody, createTriangleBody, bodyContainsPoint, wakeBody } from './bodies.js';
import { createJoint } from './joints.js';
import { addBody, addJoint, removeBody } from './engine.js';
import { clamp } from './vector.js';

export const SHAPE_TOOLS = ['box', 'ball', 'plank', 'wheel', 'triangle'];
export const LINK_TOOLS = ['rope', 'rod', 'spring'];

/** How hard a player-made link pulls before it snaps. */
const LINK_BREAK_FORCE = { rope: 90000, rod: 130000, spring: 52000 };

/** The topmost dynamic body under a stage point, or null. */
export function bodyAtPoint(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const body = world.bodies[i];
    if (body.isStatic) continue;
    if (bodyContainsPoint(body, x, y)) return body;
  }
  return null;
}

/** Any body (static included) under a point — used by the drag hand. */
export function anyBodyAtPoint(world, x, y) {
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const body = world.bodies[i];
    if (bodyContainsPoint(body, x, y)) return body;
  }
  return null;
}

/**
 * Spawn the current shape tool from a drag rectangle (x0,y0)-(x1,y1).
 * A plain click (tiny drag) spawns the tool's default size.
 */
export function spawnShapeFromDrag(world, tool, x0, y0, x1, y1, colour) {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  let w = Math.abs(x1 - x0);
  let h = Math.abs(y1 - y0);
  if (w < 8 && h < 8) { w = 46; h = 46; }
  w = clamp(w, 14, 280);
  h = clamp(h, 12, 280);
  let body = null;
  if (tool === 'box') {
    body = createBoxBody({ kind: 'box', x: cx, y: cy, w, h, colour });
  } else if (tool === 'plank') {
    body = createBoxBody({ kind: 'plank', x: cx, y: cy, w, h: clamp(h, 10, 44), colour });
  } else if (tool === 'ball') {
    body = createCircleBody({ kind: 'ball', x: cx, y: cy, r: clamp(Math.max(w, h) / 2, 10, 95), colour });
  } else if (tool === 'wheel') {
    body = createCircleBody({ kind: 'wheel', x: cx, y: cy, r: clamp(Math.max(w, h) / 2, 12, 95), colour });
  } else if (tool === 'triangle') {
    body = createTriangleBody({ kind: 'triangle', x: cx, y: cy, w, h, colour });
  }
  if (body) addBody(world, body);
  return body;
}

/** Drop a live bomb at a point. It ticks down, blinks, and goes off. */
export function placeBomb(world, x, y, fuseSeconds = 1.4) {
  const bomb = createCircleBody({ kind: 'bomb', x, y, r: 16, colour: '#2b2d42' });
  bomb.bomb = { fuse: fuseSeconds, radius: 205, power: 840 };
  addBody(world, bomb);
  return bomb;
}

/** Bolt a rocket thruster onto a body: thrust points up, burn lasts seconds. */
export function attachThruster(world, body, seconds = 4.5) {
  body.thruster = { timeLeft: seconds, dir: { x: 0, y: -1 }, power: 2500 };
  wakeBody(body);
  return body;
}

/** Spawn a free rocket (a stout little body with its own thruster lit). */
export function spawnRocket(world, x, y) {
  const rocket = createBoxBody({ kind: 'rocket', x, y, w: 24, h: 44, colour: '#ef476f' });
  addBody(world, rocket);
  attachThruster(world, rocket, 3.2);
  rocket.thruster.power = 3400;
  return rocket;
}

/** Erase the topmost dynamic body at a point. Returns what was removed. */
export function eraseAt(world, x, y) {
  const body = bodyAtPoint(world, x, y);
  if (body) removeBody(world, body);
  return body;
}

/** Convert a stage point on a body into that body's local anchor coordinates. */
export function localAnchor(body, x, y) {
  if (!body) return { x, y };
  const dx = x - body.x;
  const dy = y - body.y;
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/**
 * Create a rope/rod/spring between two picked points. Each pick is
 * { body, x, y } where body may be null (a fixed point of the stage itself).
 */
export function createLink(world, type, pickA, pickB) {
  const joint = createJoint({
    type,
    bodyA: pickA.body,
    bodyB: pickB.body,
    anchorA: localAnchor(pickA.body, pickA.x, pickA.y),
    anchorB: localAnchor(pickB.body, pickB.x, pickB.y),
    breakForce: LINK_BREAK_FORCE[type] ?? Infinity,
  });
  joint.restLength = Math.hypot(pickB.x - pickA.x, pickB.y - pickA.y);
  if (type === 'spring') joint.restLength = Math.max(30, joint.restLength * 0.7);
  addJoint(world, joint);
  return joint;
}
