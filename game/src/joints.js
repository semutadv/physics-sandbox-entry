// Links between bodies. Three flavours share one record shape:
//   rope   — a maximum distance: slack until taut, then it holds.
//   rod    — an exact distance: pushes and pulls to keep its length.
//   spring — a force link: pulls toward its rest length with stiffness.
//   pin    — a rod of length zero (axles, chain links, welded cabins).
// A joint may carry a breakForce: when the solver has to yank harder than
// that to hold it together, the joint snaps (and says so via world events).

let nextJointId = 1;

/** Reset the id counter when a fresh world is built (deterministic runs). */
export function resetJointIds() {
  nextJointId = 1;
}

/**
 * Create a joint. Endpoints are a body plus a local anchor, or null body for a
 * fixed world anchor (anchor then holds world coordinates).
 */
export function createJoint(options) {
  return {
    id: nextJointId++,
    type: options.type, // 'rope' | 'rod' | 'spring' | 'pin'
    bodyA: options.bodyA ?? null,
    bodyB: options.bodyB ?? null,
    anchorA: { x: options.anchorA?.x ?? 0, y: options.anchorA?.y ?? 0 },
    anchorB: { x: options.anchorB?.x ?? 0, y: options.anchorB?.y ?? 0 },
    restLength: options.restLength ?? 0,
    stiffness: options.stiffness ?? 260, // spring only: force per pixel of stretch
    damping: options.damping ?? 14,      // spring only
    breakForce: options.breakForce ?? Infinity,
    stress: 0,      // last measured yank, in impulse units per step
    broken: false,
    hidden: false,  // safety constraints exist but are never drawn
  };
}

/** World position of one end of the joint ('A' or 'B'). */
export function jointEndWorld(joint, end) {
  const body = end === 'A' ? joint.bodyA : joint.bodyB;
  const anchor = end === 'A' ? joint.anchorA : joint.anchorB;
  if (!body) return { x: anchor.x, y: anchor.y };
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return {
    x: body.x + anchor.x * c - anchor.y * s,
    y: body.y + anchor.x * s + anchor.y * c,
  };
}

/** Current distance between the joint's two ends. */
export function jointCurrentLength(joint) {
  const a = jointEndWorld(joint, 'A');
  const b = jointEndWorld(joint, 'B');
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** A distance link between two bodies, rest length taken from their current pose. */
export function linkBodies(type, bodyA, bodyB, extra = {}) {
  const joint = createJoint({
    type,
    bodyA,
    bodyB,
    anchorA: { x: 0, y: 0 },
    anchorB: { x: 0, y: 0 },
    ...extra,
  });
  joint.restLength = extra.restLength ?? jointCurrentLength(joint);
  if (type === 'pin') joint.restLength = 0;
  return joint;
}

/** A link from a fixed world point to a body (the crane's chain hangs on these). */
export function linkToWorld(type, worldPoint, body, extra = {}) {
  const joint = createJoint({
    type,
    bodyA: null,
    bodyB: body,
    anchorA: { x: worldPoint.x, y: worldPoint.y },
    anchorB: { x: 0, y: 0 },
    ...extra,
  });
  joint.restLength = extra.restLength ?? jointCurrentLength(joint);
  if (type === 'pin') joint.restLength = 0;
  return joint;
}
