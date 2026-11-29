// Rigid bodies: circles and convex polygons (boxes, planks, triangles,
// dominoes). A body carries its pose, velocity, material and the little bits
// of game state that belong to a single part (bomb fuse, thruster, trail).

import { MATERIALS } from './config.js';
import { vecRotate } from './vector.js';

let nextBodyId = 1;

/** Reset the id counter; called when a fresh world is built so ids stay deterministic. */
export function resetBodyIds() {
  nextBodyId = 1;
}

function baseBody(options) {
  const material = MATERIALS[options.material ?? options.kind] ?? MATERIALS.box;
  return {
    id: nextBodyId++,
    kind: options.kind ?? 'box',
    shape: options.shape,
    x: options.x,
    y: options.y,
    angle: options.angle ?? 0,
    vx: 0,
    vy: 0,
    spin: 0,
    friction: options.friction ?? material.friction,
    restitution: options.restitution ?? material.restitution,
    colour: options.colour ?? '#ffd166',
    isStatic: options.isStatic ?? false,
    asleep: false,
    sleepTimer: 0,
    home: null,
    bomb: null,
    thruster: null,
    ignore: null, // Set of body ids this body never collides with (vehicle parts)
    trail: [],
    dead: false,
    radius: 0,
    verts: null,
    halfW: 0,
    halfH: 0,
    mass: 0,
    invMass: 0,
    invInertia: 0,
  };
}

function finishDynamic(body, area, density, inertiaFactor) {
  if (body.isStatic) {
    body.mass = 0;
    body.invMass = 0;
    body.invInertia = 0;
    return body;
  }
  const mass = Math.max(0.05, area * density);
  body.mass = mass;
  body.invMass = 1 / mass;
  const inertia = Math.max(1, inertiaFactor * mass);
  body.invInertia = 1 / inertia;
  return body;
}

/** An axis-aligned-at-spawn rectangle: boxes, planks, crates, dominoes, chassis. */
export function createBoxBody(options) {
  const body = baseBody({ ...options, shape: 'poly', kind: options.kind ?? 'box' });
  const hw = options.w / 2;
  const hh = options.h / 2;
  body.halfW = hw;
  body.halfH = hh;
  body.verts = [
    { x: -hw, y: -hh }, { x: hw, y: -hh },
    { x: hw, y: hh }, { x: -hw, y: hh },
  ];
  const density = options.density ?? (MATERIALS[body.kind] ?? MATERIALS.box).density;
  const inertia = (options.w * options.w + options.h * options.h) / 12;
  return finishDynamic(body, options.w * options.h, density, inertia);
}

/** A round body: balls, wheels (kind 'wheel' renders spokes), bombs, chain links. */
export function createCircleBody(options) {
  const body = baseBody({ ...options, shape: 'circle', kind: options.kind ?? 'ball' });
  body.radius = options.r;
  const density = options.density ?? (MATERIALS[body.kind] ?? MATERIALS.ball).density;
  const inertia = 0.5 * options.r * options.r;
  return finishDynamic(body, Math.PI * options.r * options.r, density, inertia);
}

/** A convex polygon from local vertices (recentred on their centroid). */
export function createPolygonBody(options) {
  const body = baseBody({ ...options, shape: 'poly', kind: options.kind ?? 'triangle' });
  const raw = options.verts;
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const area = area2 / 2;
  cx /= 6 * area;
  cy /= 6 * area;
  body.verts = raw.map((v) => ({ x: v.x - cx, y: v.y - cy }));
  let inertiaSum = 0;
  for (let i = 0; i < body.verts.length; i++) {
    const a = body.verts[i];
    const b = body.verts[(i + 1) % body.verts.length];
    const cross = a.x * b.y - b.x * a.y;
    inertiaSum += cross * (a.x * b.x + a.x * a.x + b.x * b.x + a.y * b.y + a.y * a.y + b.y * b.y);
  }
  const density = options.density ?? (MATERIALS[body.kind] ?? MATERIALS.triangle).density;
  const inertiaPerMass = Math.abs(inertiaSum / (12 * area));
  return finishDynamic(body, Math.abs(area), density, inertiaPerMass);
}

/** A right-triangle wedge with the right angle at bottom-left, sized w x h. */
export function createTriangleBody(options) {
  const hw = options.w / 2;
  const hh = options.h / 2;
  return createPolygonBody({
    ...options,
    kind: options.kind ?? 'triangle',
    verts: [
      { x: -hw, y: hh }, { x: hw, y: hh }, { x: -hw, y: -hh },
    ],
  });
}

/** World-space vertices of a polygon body at its current pose. */
export function bodyWorldVerts(body) {
  return body.verts.map((v) => {
    const r = vecRotate(v, body.angle);
    return { x: body.x + r.x, y: body.y + r.y };
  });
}

/** Axis-aligned bounding box {minX, minY, maxX, maxY} at the current pose. */
export function bodyAabb(body) {
  if (body.shape === 'circle') {
    return { minX: body.x - body.radius, minY: body.y - body.radius, maxX: body.x + body.radius, maxY: body.y + body.radius };
  }
  const verts = bodyWorldVerts(body);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const v of verts) {
    if (v.x < minX) minX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.x > maxX) maxX = v.x;
    if (v.y > maxY) maxY = v.y;
  }
  return { minX, minY, maxX, maxY };
}

/** True when the stage point (x, y) lies inside the body. */
export function bodyContainsPoint(body, x, y) {
  const dx = x - body.x;
  const dy = y - body.y;
  if (body.shape === 'circle') return dx * dx + dy * dy <= body.radius * body.radius;
  const local = vecRotate({ x: dx, y: dy }, -body.angle);
  const verts = body.verts;
  let sign = 0;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    const cross = (b.x - a.x) * (local.y - a.y) - (b.y - a.y) * (local.x - a.x);
    if (cross !== 0) {
      if (sign === 0) sign = Math.sign(cross);
      else if (Math.sign(cross) !== sign) return false;
    }
  }
  return true;
}

/** Mark two bodies to never collide with each other (e.g. a car's wheels and chassis). */
export function ignorePair(a, b) {
  if (!a.ignore) a.ignore = new Set();
  if (!b.ignore) b.ignore = new Set();
  a.ignore.add(b.id);
  b.ignore.add(a.id);
}

/** Wake a sleeping body (and clear its sleep timer). */
export function wakeBody(body) {
  body.asleep = false;
  body.sleepTimer = 0;
}

/** Apply an impulse at a world point: changes linear and angular velocity at once. */
export function applyImpulseAtPoint(body, impulse, point) {
  if (body.isStatic) return;
  wakeBody(body);
  body.vx += impulse.x * body.invMass;
  body.vy += impulse.y * body.invMass;
  const rx = point.x - body.x;
  const ry = point.y - body.y;
  body.spin += (rx * impulse.y - ry * impulse.x) * body.invInertia;
}

/** Apply an impulse through the centre of mass (no spin). */
export function applyImpulse(body, impulse) {
  if (body.isStatic) return;
  wakeBody(body);
  body.vx += impulse.x * body.invMass;
  body.vy += impulse.y * body.invMass;
}

/** Remember the current pose as "home" so the HUD can measure destruction. */
export function markHome(body) {
  body.home = { x: body.x, y: body.y, angle: body.angle };
  return body;
}

/** How far a body has strayed from home: 0 = untouched, 1 = wrecked. */
export function bodyDisplacement(body) {
  if (!body.home) return 0;
  const moved = Math.hypot(body.x - body.home.x, body.y - body.home.y);
  let turned = Math.abs(body.angle - body.home.angle) % (Math.PI * 2);
  if (turned > Math.PI) turned = Math.PI * 2 - turned;
  return Math.max(Math.min(1, moved / 90), Math.min(1, turned / 0.9));
}
