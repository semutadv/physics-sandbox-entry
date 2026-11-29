// A tiny seeded random generator (mulberry32). The sandbox never touches
// Math.random: the demo scene, the rain and every staged screenshot must come
// out identical for a given seed, on every machine, every run.

/** Create a generator function returning floats in [0, 1) from an integer seed. */
export function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random float in [min, max) drawn from the given generator. */
export function randomRange(rng, min, max) {
  return min + rng() * (max - min);
}

/** Random integer in [min, max] (both ends included). */
export function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Pick one element of a non-empty array using the generator. */
export function randomPick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}
