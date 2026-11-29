// Plain {x, y} vector helpers. Functions allocate small result objects on
// purpose: the sandbox runs at most a few hundred bodies, and clarity beats
// micro-optimisation here. Hot solver paths use the *Into variants.

export function vec(x = 0, y = 0) {
  return { x, y };
}

export function vecAdd(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function vecSub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function vecScale(a, s) {
  return { x: a.x * s, y: a.y * s };
}

export function vecDot(a, b) {
  return a.x * b.x + a.y * b.y;
}

/** 2D cross product (a scalar): positive when b turns left from a. */
export function vecCross(a, b) {
  return a.x * b.y - a.y * b.x;
}

/** Cross of a scalar angular velocity with a lever arm: the point velocity. */
export function vecCrossScalar(s, a) {
  return { x: -s * a.y, y: s * a.x };
}

export function vecLength(a) {
  return Math.hypot(a.x, a.y);
}

export function vecLengthSq(a) {
  return a.x * a.x + a.y * a.y;
}

export function vecDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Unit vector in the direction of a; (0, 0) for a zero vector. */
export function vecNormalize(a) {
  const len = Math.hypot(a.x, a.y);
  if (len < 1e-9) return { x: 0, y: 0 };
  return { x: a.x / len, y: a.y / len };
}

/** Rotate a by angle radians (counter-clockwise in math space, screen y down). */
export function vecRotate(a, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

/** Velocity of the point at lever arm r on a body moving with v and spin w. */
export function pointVelocity(v, w, r) {
  return { x: v.x - w * r.y, y: v.y + w * r.x };
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}
