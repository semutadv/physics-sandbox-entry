// The rigid-body engine: gravity, SAT collision for circles and convex
// polygons, a sequential-impulse solver with friction and restitution,
// positional correction, sleeping, distance joints and explosions.
// Deterministic: fixed substeps, no Math.random, no wall clock.

import {
  GRAVITY, STEP, VELOCITY_ITERATIONS,
  SLEEP_SPEED, SLEEP_ANGULAR_SPEED, SLEEP_DELAY,
} from './config.js';
import { createRng } from './random.js';
import { bodyAabb, bodyWorldVerts, wakeBody, applyImpulseAtPoint } from './bodies.js';
import { jointEndWorld } from './joints.js';
import { clamp } from './vector.js';

const SLOP = 0.6;               // penetration we tolerate before correcting
const BAUMGARTE = 0.22;         // share of overlap fed back as bias velocity per step
const MAX_BIAS_VELOCITY = 500;  // cap so deep overlaps ease out instead of popping
const JOINT_ITERATIONS = 20;    // projection passes for distance joints per substep
const RESTITUTION_VELOCITY = 90; // impacts slower than this do not bounce

/** A fresh, empty world. `events` collects things the renderer should sparkle about. */
export function createWorld(seed = 1) {
  return {
    bodies: [],
    joints: [],
    rng: createRng(seed),
    gravitySign: 1,
    events: [],
    time: 0,
  };
}

export function addBody(world, body) {
  world.bodies.push(body);
  return body;
}

export function addJoint(world, joint) {
  world.joints.push(joint);
  return joint;
}

/** Remove a body and every joint, thruster or bomb reference that touches it. */
export function removeBody(world, body) {
  body.dead = true;
  world.joints = world.joints.filter((j) => j.bodyA !== body && j.bodyB !== body);
  world.bodies = world.bodies.filter((b) => b !== body);
}

/** Remove every dynamic body and joint; the stage itself (statics) stays. */
export function clearDynamics(world) {
  world.bodies = world.bodies.filter((b) => b.isStatic);
  world.joints = [];
}

/* ------------------------------------------------------------------ */
/* Collision detection                                                 */
/* ------------------------------------------------------------------ */

function edgeNormals(verts) {
  const normals = [];
  const cx = verts.reduce((s, v) => s + v.x, 0) / verts.length;
  const cy = verts.reduce((s, v) => s + v.y, 0) / verts.length;
  for (let i = 0; i < verts.length; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % verts.length];
    let nx = b.y - a.y;
    let ny = -(b.x - a.x);
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    if (nx * (cx - a.x) + ny * (cy - a.y) > 0) { nx = -nx; ny = -ny; }
    normals.push({ x: nx, y: ny });
  }
  return normals;
}

/** Least-penetration axis of poly A against poly B; null when separated. */
function leastPenetrationAxis(vertsA, normalsA, vertsB) {
  let bestSep = -Infinity;
  let bestIndex = 0;
  let bestNormal = null;
  for (let i = 0; i < vertsA.length; i++) {
    const n = normalsA[i];
    const a = vertsA[i];
    let support = Infinity;
    for (const v of vertsB) {
      const d = n.x * (v.x - a.x) + n.y * (v.y - a.y);
      if (d < support) support = d;
    }
    if (support > 0) return null;
    if (support > bestSep) {
      bestSep = support;
      bestIndex = i;
      bestNormal = n;
    }
  }
  return { sep: bestSep, index: bestIndex, nx: bestNormal.x, ny: bestNormal.y };
}

function clipSegment(points, nx, ny, offset) {
  const kept = [];
  if (points.length === 0) return kept;
  const d0 = nx * points[0].x + ny * points[0].y - offset;
  const d1 = points.length > 1 ? nx * points[1].x + ny * points[1].y - offset : d0;
  if (d0 <= 0) kept.push(points[0]);
  if (points.length > 1 && d1 <= 0) kept.push(points[1]);
  if (points.length > 1 && d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    kept.push({
      x: points[0].x + (points[1].x - points[0].x) * t,
      y: points[0].y + (points[1].y - points[0].y) * t,
    });
  }
  return kept;
}

/** Polygon vs polygon via SAT + reference-face clipping (up to 2 contacts). */
function collidePolyPoly(a, b, contacts) {
  const vertsA = bodyWorldVerts(a);
  const vertsB = bodyWorldVerts(b);
  const normalsA = edgeNormals(vertsA);
  const normalsB = edgeNormals(vertsB);
  const axisAB = leastPenetrationAxis(vertsA, normalsA, vertsB);
  if (!axisAB) return;
  const axisBA = leastPenetrationAxis(vertsB, normalsB, vertsA);
  if (!axisBA) return;

  let refVerts, incVerts, incNormals, axis, flip;
  if (axisBA.sep > axisAB.sep + 0.01) {
    refVerts = vertsB; incVerts = vertsA; incNormals = normalsA; axis = axisBA; flip = true;
  } else {
    refVerts = vertsA; incVerts = vertsB; incNormals = normalsB; axis = axisAB; flip = false;
  }
  const refIndex = axis.index;
  const r1 = refVerts[refIndex];
  const r2 = refVerts[(refIndex + 1) % refVerts.length];
  const rn = { x: axis.nx, y: axis.ny }; // points from reference toward incident

  // Incident face: the edge of the other polygon most opposed to the reference normal.
  let incIndex = 0;
  let worst = Infinity;
  for (let i = 0; i < incNormals.length; i++) {
    const d = incNormals[i].x * rn.x + incNormals[i].y * rn.y;
    if (d < worst) { worst = d; incIndex = i; }
  }
  let face = [incVerts[incIndex], incVerts[(incIndex + 1) % incVerts.length]];

  // Clip the incident face to the reference face's side planes.
  let tx = r2.x - r1.x;
  let ty = r2.y - r1.y;
  const tLen = Math.hypot(tx, ty) || 1;
  tx /= tLen; ty /= tLen;
  face = clipSegment(face, -tx, -ty, -(tx * r1.x + ty * r1.y));
  if (face.length === 0) return;
  face = clipSegment(face, tx, ty, tx * r2.x + ty * r2.y);
  if (face.length === 0) return;

  for (const p of face) {
    const sep = rn.x * (p.x - r1.x) + rn.y * (p.y - r1.y);
    if (sep <= 0) {
      contacts.push({
        a, b,
        nx: flip ? -rn.x : rn.x,
        ny: flip ? -rn.y : rn.y,
        px: p.x, py: p.y,
        depth: -sep,
        accN: 0, accT: 0,
      });
    }
  }
}

function collideCircleCircle(a, b, contacts) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rSum = a.radius + b.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rSum * rSum) return;
  const d = Math.sqrt(d2);
  const nx = d > 1e-6 ? dx / d : 1;
  const ny = d > 1e-6 ? dy / d : 0;
  contacts.push({
    a, b, nx, ny,
    px: a.x + nx * (a.radius - (rSum - d) / 2),
    py: a.y + ny * (a.radius - (rSum - d) / 2),
    depth: rSum - d,
    accN: 0, accT: 0,
  });
}

/** Circle vs polygon; `flip` says the circle is body B (normal must run A→B). */
function collideCirclePoly(circle, poly, flip, contacts) {
  const verts = bodyWorldVerts(poly);
  const dx = circle.x - poly.x;
  const dy = circle.y - poly.y;
  const local = {
    x: dx * Math.cos(-poly.angle) - dy * Math.sin(-poly.angle),
    y: dx * Math.sin(-poly.angle) + dy * Math.cos(-poly.angle),
  };
  // Closest point on the polygon (local space) and the containing test.
  let closest = null;
  let closestD2 = Infinity;
  let inside = true;
  let sign = 0;
  const lv = poly.verts;
  for (let i = 0; i < lv.length; i++) {
    const p1 = lv[i];
    const p2 = lv[(i + 1) % lv.length];
    const ex = p2.x - p1.x;
    const ey = p2.y - p1.y;
    const cross = ex * (local.y - p1.y) - ey * (local.x - p1.x);
    if (cross !== 0) {
      if (sign === 0) sign = Math.sign(cross);
      else if (Math.sign(cross) !== sign) inside = false;
    }
    const segLen2 = ex * ex + ey * ey || 1;
    let t = ((local.x - p1.x) * ex + (local.y - p1.y) * ey) / segLen2;
    t = clamp(t, 0, 1);
    const qx = p1.x + ex * t;
    const qy = p1.y + ey * t;
    const ddx = local.x - qx;
    const ddy = local.y - qy;
    const d2 = ddx * ddx + ddy * ddy;
    if (d2 < closestD2) { closestD2 = d2; closest = { x: qx, y: qy }; }
  }
  const dist = Math.sqrt(closestD2);
  if (!inside && dist >= circle.radius) return;
  let nLocal;
  let depth;
  if (inside) {
    // Centre is inside: exit through the closest edge, so the normal runs
    // from the centre out through that edge.
    nLocal = { x: closest.x - local.x, y: closest.y - local.y };
    const l = Math.hypot(nLocal.x, nLocal.y);
    if (l < 1e-6) nLocal = { x: 0, y: -1 };
    else { nLocal.x /= l; nLocal.y /= l; }
    depth = circle.radius + dist;
  } else {
    nLocal = { x: (local.x - closest.x) / dist, y: (local.y - closest.y) / dist };
    depth = circle.radius - dist;
  }
  const c = Math.cos(poly.angle);
  const s = Math.sin(poly.angle);
  const nWorld = { x: nLocal.x * c - nLocal.y * s, y: nLocal.x * s + nLocal.y * c };
  const pWorld = {
    x: poly.x + closest.x * c - closest.y * s,
    y: poly.y + closest.x * s + closest.y * c,
  };
  // nWorld points from the polygon toward the circle.
  if (flip) {
    contacts.push({ a: poly, b: circle, nx: nWorld.x, ny: nWorld.y, px: pWorld.x, py: pWorld.y, depth, accN: 0, accT: 0 });
  } else {
    contacts.push({ a: circle, b: poly, nx: -nWorld.x, ny: -nWorld.y, px: pWorld.x, py: pWorld.y, depth, accN: 0, accT: 0 });
  }
}

function collidePair(a, b, contacts) {
  if (a.shape === 'circle' && b.shape === 'circle') collideCircleCircle(a, b, contacts);
  else if (a.shape === 'poly' && b.shape === 'poly') collidePolyPoly(a, b, contacts);
  else if (a.shape === 'circle') collideCirclePoly(a, b, false, contacts);
  else collideCirclePoly(b, a, true, contacts);
}

function aabbsOverlap(a, b) {
  const x = bodyAabb(a);
  const y = bodyAabb(b);
  return x.minX <= y.maxX && x.maxX >= y.minX && x.minY <= y.maxY && x.maxY >= y.minY;
}

/* ------------------------------------------------------------------ */
/* Solver                                                              */
/* ------------------------------------------------------------------ */

function relativePointVelocity(body, rx, ry) {
  return { x: body.vx - body.spin * ry, y: body.vy + body.spin * rx };
}

function solveContactVelocity(c, dt) {
  const a = c.a;
  const b = c.b;
  const ra = { x: c.px - a.x, y: c.py - a.y };
  const rb = { x: c.px - b.x, y: c.py - b.y };
  const invA = a.asleep ? 0 : a.invMass;
  const invB = b.asleep ? 0 : b.invMass;
  const invIA = a.asleep ? 0 : a.invInertia;
  const invIB = b.asleep ? 0 : b.invInertia;
  const raCn = ra.x * c.ny - ra.y * c.nx;
  const rbCn = rb.x * c.ny - rb.y * c.nx;
  const massSum = invA + invB + invIA * raCn * raCn + invIB * rbCn * rbCn;
  if (massSum <= 0) return;

  const va = relativePointVelocity(a, ra.x, ra.y);
  const vb = relativePointVelocity(b, rb.x, rb.y);
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  const vn = rvx * c.nx + rvy * c.ny;

  // Baumgarte bias: penetration becomes a target separating velocity, so a
  // stack's own weight pushes back through the solver instead of creeping.
  // A hard impact's restitution acts as a competing bias, as in Box2D.
  const e = Math.max(a.restitution, b.restitution);
  let bias = BAUMGARTE * Math.max(c.depth - SLOP, 0) / dt;
  if (vn < -RESTITUTION_VELOCITY) bias = Math.max(bias, -e * vn);
  bias = Math.min(bias, MAX_BIAS_VELOCITY);
  let jn = (-(vn - bias)) / massSum;
  const oldN = c.accN;
  c.accN = Math.max(0, oldN + jn);
  jn = c.accN - oldN;
  applyContactImpulse(c, ra, rb, invA, invB, invIA, invIB, c.nx * jn, c.ny * jn);

  // Friction along the tangent, capped by the normal load.
  const va2 = relativePointVelocity(a, ra.x, ra.y);
  const vb2 = relativePointVelocity(b, rb.x, rb.y);
  const tx = -(c.ny);
  const ty = c.nx;
  const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
  const raCt = ra.x * ty - ra.y * tx;
  const rbCt = rb.x * ty - rb.y * tx;
  const massSumT = invA + invB + invIA * raCt * raCt + invIB * rbCt * rbCt;
  if (massSumT <= 0) return;
  let jt = -vt / massSumT;
  const mu = Math.sqrt(a.friction * b.friction);
  const maxF = mu * c.accN;
  const oldT = c.accT;
  c.accT = clamp(oldT + jt, -maxF, maxF);
  jt = c.accT - oldT;
  applyContactImpulse(c, ra, rb, invA, invB, invIA, invIB, tx * jt, ty * jt);
}

function applyContactImpulse(c, ra, rb, invA, invB, invIA, invIB, ix, iy) {
  const a = c.a;
  const b = c.b;
  if (!a.isStatic && !a.asleep) {
    a.vx -= ix * invA;
    a.vy -= iy * invA;
    a.spin -= (ra.x * iy - ra.y * ix) * invIA;
  }
  if (!b.isStatic && !b.asleep) {
    b.vx += ix * invB;
    b.vy += iy * invB;
    b.spin += (rb.x * iy - rb.y * ix) * invIB;
  }
}

/** Project a rope/rod/pin back to its rest length; springs are forces, handled elsewhere. */
function solveDistanceJoint(world, joint, dt, firstPass) {
  if (joint.type === 'spring') return;
  const pa = jointEndWorld(joint, 'A');
  const pb = jointEndWorld(joint, 'B');
  let dx = pb.x - pa.x;
  let dy = pb.y - pa.y;
  let dist = Math.hypot(dx, dy);
  if (dist < 1e-6) { dx = 1; dy = 0; dist = 1; }
  const nx = dx / dist;
  const ny = dy / dist;
  let error;
  if (joint.type === 'rope') {
    if (dist <= joint.restLength) { joint.stress = 0; return; }
    error = dist - joint.restLength;
  } else {
    error = dist - joint.restLength;
  }
  const a = joint.bodyA;
  const b = joint.bodyB;
  const invA = a && !a.isStatic && !a.asleep ? a.invMass : 0;
  const invB = b && !b.isStatic && !b.asleep ? b.invMass : 0;
  const sum = invA + invB;
  if (sum <= 0) return;
  if (firstPass) {
    const effectiveMass = 1 / sum;
    joint.stress = Math.abs(error) * effectiveMass / (dt * dt);
    if (joint.stress > joint.breakForce) {
      joint.broken = true;
      world.events.push({ type: 'jointbreak', x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 });
      return;
    }
    // A hard yank on a sleeping body wakes it instead of anchoring the world to it.
    if (Math.abs(error) > 5) {
      if (a?.asleep) wakeBody(a);
      if (b?.asleep) wakeBody(b);
    }
  }
  const share = error / sum;
  if (a && invA > 0) { a.x += nx * share * invA; a.y += ny * share * invA; }
  if (b && invB > 0) { b.x -= nx * share * invB; b.y -= ny * share * invB; }
}

/**
 * Velocity pass for distance joints: cancel the radial part of the relative
 * endpoint velocity. Without this, position projection alone lets hanging
 * bodies accumulate fall speed forever and eventually fling themselves.
 */
function solveDistanceJointVelocity(joint) {
  if (joint.type === 'spring') return;
  const pa = jointEndWorld(joint, 'A');
  const pb = jointEndWorld(joint, 'B');
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return;
  // Zero-length pins have no meaningful axis at rest; position projection
  // alone holds them, and a noisy axis here would damp honest motion.
  if (joint.type === 'pin' && dist < 1.5) return;
  const nx = dx / dist;
  const ny = dy / dist;
  if (joint.type === 'rope' && dist < joint.restLength - 0.5) return;
  const a = joint.bodyA;
  const b = joint.bodyB;
  const ra = a ? { x: pa.x - a.x, y: pa.y - a.y } : { x: 0, y: 0 };
  const rb = b ? { x: pb.x - b.x, y: pb.y - b.y } : { x: 0, y: 0 };
  const va = a ? relativePointVelocity(a, ra.x, ra.y) : { x: 0, y: 0 };
  const vb = b ? relativePointVelocity(b, rb.x, rb.y) : { x: 0, y: 0 };
  const rvn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  if (joint.type === 'rope' && rvn <= 0) return;
  const invA = a && !a.isStatic && !a.asleep ? a.invMass : 0;
  const invB = b && !b.isStatic && !b.asleep ? b.invMass : 0;
  const invIA = a && !a.isStatic && !a.asleep ? a.invInertia : 0;
  const invIB = b && !b.isStatic && !b.asleep ? b.invInertia : 0;
  const raCn = ra.x * ny - ra.y * nx;
  const rbCn = rb.x * ny - rb.y * nx;
  const denom = invA + invB + invIA * raCn * raCn + invIB * rbCn * rbCn;
  if (denom <= 0) return;
  const lambda = -rvn / denom;
  if (a && invA > 0) {
    a.vx -= nx * lambda * invA;
    a.vy -= ny * lambda * invA;
    a.spin -= (ra.x * (ny * lambda) - ra.y * (nx * lambda)) * invIA;
  }
  if (b && invB > 0) {
    b.vx += nx * lambda * invB;
    b.vy += ny * lambda * invB;
    b.spin += (rb.x * (ny * lambda) - rb.y * (nx * lambda)) * invIB;
  }
}

/** Spring forces, applied as impulses through the anchor points before integration. */
function applySpringForces(world, dt) {
  for (const joint of world.joints) {
    if (joint.type !== 'spring') continue;
    const pa = jointEndWorld(joint, 'A');
    const pb = jointEndWorld(joint, 'B');
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) continue;
    const nx = dx / dist;
    const ny = dy / dist;
    const stretch = dist - joint.restLength;
    const va = joint.bodyA ? relativePointVelocity(joint.bodyA, pa.x - joint.bodyA.x, pa.y - joint.bodyA.y) : { x: 0, y: 0 };
    const vb = joint.bodyB ? relativePointVelocity(joint.bodyB, pb.x - joint.bodyB.x, pb.y - joint.bodyB.y) : { x: 0, y: 0 };
    const relAlong = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    const force = joint.stiffness * stretch + joint.damping * relAlong;
    joint.stress = Math.abs(force);
    if (Math.abs(force) > joint.breakForce) {
      joint.broken = true;
      world.events.push({ type: 'jointbreak', x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 });
      continue;
    }
    // `force` is positive when stretched: A is pulled toward B (+n) and B
    // toward A (-n). (An earlier draft had these swapped and springs
    // repelled like magnets — the build-shot test caught it.)
    const impulse = { x: nx * force * dt, y: ny * force * dt };
    if (joint.bodyA && !joint.bodyA.isStatic) applyImpulseAtPoint(joint.bodyA, impulse, pa);
    if (joint.bodyB && !joint.bodyB.isStatic) applyImpulseAtPoint(joint.bodyB, { x: -impulse.x, y: -impulse.y }, pb);
  }
  world.joints = world.joints.filter((j) => !j.broken);
}

/* ------------------------------------------------------------------ */
/* Explosions                                                          */
/* ------------------------------------------------------------------ */

/**
 * Radial blast: bodies inside the radius get a velocity kick that fades with
 * distance, joints caught in the middle snap. Returns the bodies hit.
 */
export function explode(world, x, y, radius = 190, power = 760) {
  const hit = [];
  for (const body of world.bodies) {
    if (body.isStatic) continue;
    const dx = body.x - x;
    const dy = body.y - y;
    const dist = Math.hypot(dx, dy);
    const reach = radius + (body.shape === 'circle' ? body.radius : 30);
    if (dist > reach) continue;
    wakeBody(body);
    const falloff = clamp(1 - dist / reach, 0.15, 1);
    const nx = dist > 1e-4 ? dx / dist : 0;
    const ny = dist > 1e-4 ? dy / dist : -1;
    body.vx += nx * power * falloff;
    body.vy += (ny - 0.22) * power * falloff;
    body.spin += (world.rng() - 0.5) * 9 * falloff;
    hit.push(body);
  }
  for (const joint of world.joints) {
    const pa = jointEndWorld(joint, 'A');
    const pb = jointEndWorld(joint, 'B');
    const mx = (pa.x + pb.x) / 2;
    const my = (pa.y + pb.y) / 2;
    if (Math.hypot(mx - x, my - y) < radius * 0.85 && joint.breakForce !== Infinity) {
      joint.broken = true;
      world.events.push({ type: 'jointbreak', x: mx, y: my });
    }
  }
  world.joints = world.joints.filter((j) => !j.broken);
  world.events.push({ type: 'explosion', x, y, radius });
  return hit;
}

/* ------------------------------------------------------------------ */
/* Stepping                                                            */
/* ------------------------------------------------------------------ */

function updateBombs(world, dt) {
  for (const body of [...world.bodies]) {
    if (!body.bomb || body.dead) continue;
    body.bomb.fuse -= dt;
    if (body.bomb.fuse <= 0) {
      const { x, y } = body;
      removeBody(world, body);
      explode(world, x, y, body.bomb.radius, body.bomb.power);
    }
  }
}

function updateThrusters(world, dt) {
  for (const body of world.bodies) {
    if (!body.thruster || body.isStatic) continue;
    body.thruster.timeLeft -= dt;
    if (body.thruster.timeLeft <= 0) {
      body.thruster = null;
      continue;
    }
    wakeBody(body);
    const dir = body.thruster.dir;
    const thrust = body.thruster.power * body.mass;
    body.vx += dir.x * thrust * body.invMass * dt;
    body.vy += dir.y * thrust * body.invMass * dt;
    if (Math.floor(world.time * 30) % 2 === 0) {
      world.events.push({
        type: 'flame',
        x: body.x - dir.x * 20,
        y: body.y - dir.y * 20,
        vx: -dir.x * 130 + (world.rng() - 0.5) * 50,
        vy: -dir.y * 130 + (world.rng() - 0.5) * 50,
      });
    }
  }
}

/** Advance the world by one fixed STEP (callers loop for real time). */
export function stepWorld(world) {
  const dt = STEP;
  world.time += dt;

  applySpringForces(world, dt);
  updateThrusters(world, dt);

  // Integrate forces, then positions.
  for (const body of world.bodies) {
    if (body.isStatic || body.asleep) continue;
    body.vy += GRAVITY * world.gravitySign * dt;
    body.vx *= 0.9995;
    body.vy *= 0.9998;
    body.spin *= 0.998;
  }
  for (const body of world.bodies) {
    if (body.isStatic || body.asleep) continue;
    body.x += body.vx * dt;
    body.y += body.vy * dt;
    body.angle += body.spin * dt;
  }

  // Collision detection.
  const contacts = [];
  const bodies = world.bodies;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      if (a.isStatic && b.isStatic) continue;
      if (a.asleep && b.asleep) continue;
      if (a.ignore?.has(b.id) || b.ignore?.has(a.id)) continue;
      if (!aabbsOverlap(a, b)) continue;
      // A sleeper struck by something moving briskly wakes and joins in;
      // otherwise it simply acts as static support for whatever rests on it
      // (the solver already treats sleeping bodies as immovable).
      if (a.asleep !== b.asleep) {
        const sleeper = a.asleep ? a : b;
        const awake = a.asleep ? b : a;
        if (Math.hypot(awake.vx, awake.vy) > 60) wakeBody(sleeper);
      }
      collidePair(a, b, contacts);
    }
  }

  // A hard knock on a bomb lights it right now.
  for (const c of contacts) {
    for (const body of [c.a, c.b]) {
      if (body.bomb && !body.dead) {
        const other = body === c.a ? c.b : c.a;
        const impact = Math.abs(other.vx * c.nx + other.vy * c.ny);
        if (impact > 420) body.bomb.fuse = Math.min(body.bomb.fuse, 0.04);
      }
    }
    if (Math.abs(c.a.vy - c.b.vy) > 300 || Math.abs(c.a.vx - c.b.vx) > 300) {
      world.events.push({ type: 'impact', x: c.px, y: c.py, strength: 1 });
    }
  }

  for (let k = 0; k < VELOCITY_ITERATIONS; k++) {
    for (const c of contacts) solveContactVelocity(c, dt);
  }
  // No separate contact position pass: the Baumgarte bias above does that
  // work through velocities, which is what keeps tall stacks from creeping.
  // Joints get many more passes than contacts: a chain's correction has to
  // travel link by link from its anchor, and four passes never reach a heavy
  // load hanging off the far end — the chain would stretch like rubber.
  for (let k = 0; k < JOINT_ITERATIONS; k++) {
    for (const joint of world.joints) solveDistanceJoint(world, joint, dt, k === 0);
    world.joints = world.joints.filter((j) => !j.broken);
  }
  for (const joint of world.joints) solveDistanceJointVelocity(joint);

  updateBombs(world, dt);

  // Sleeping bookkeeping and motion trails.
  for (const body of world.bodies) {
    if (body.isStatic) continue;
    const speed = Math.hypot(body.vx, body.vy);
    // Settling damping: a body that is barely moving is almost certainly
    // resting on something — bleed its jitter away so stacks can sleep
    // instead of trembling forever under the bias solver.
    if (!body.asleep && speed < 26 && Math.abs(body.spin) < 0.3) {
      body.vx *= 0.86;
      body.vy *= 0.86;
      body.spin *= 0.86;
    }
    if (!body.asleep) {
      if (speed < SLEEP_SPEED && Math.abs(body.spin) < SLEEP_ANGULAR_SPEED) {
        body.sleepTimer += dt;
        if (body.sleepTimer > SLEEP_DELAY) {
          body.asleep = true;
          body.vx = 0;
          body.vy = 0;
          body.spin = 0;
        }
      } else {
        body.sleepTimer = 0;
      }
    }
    if (speed > 330 && !body.asleep) {
      body.trail.unshift({ x: body.x, y: body.y });
      if (body.trail.length > 12) body.trail.pop();
    } else if (body.trail.length > 0) {
      body.trail.pop();
    }
  }
}
