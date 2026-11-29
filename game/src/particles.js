// Particles: sparks, debris chunks, smoke puffs, explosion flashes and
// thruster flames. Purely cosmetic — they read the world, never feed back
// into it. They draw from their OWN seeded generator: if cosmetics shared
// the world's generator, how many sparks a frame spawned would change the
// physics randomness downstream and staged shots would stop being
// deterministic (this actually happened — see the shot tests).

import { createRng } from './random.js';

const MAX_PARTICLES = 700;

export function createParticles(seed = 987) {
  return { list: [], rng: createRng(seed) };
}

function pushParticle(particles, particle) {
  if (particles.list.length >= MAX_PARTICLES) particles.list.shift();
  particles.list.push(particle);
}

/** A starburst of fast sparks, for impacts and snapping joints. */
export function spawnBurst(particles, rng, x, y, count = 10, colour = '#ffe66d') {
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = 90 + rng() * 320;
    pushParticle(particles, {
      type: 'spark', x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      life: 0, maxLife: 0.3 + rng() * 0.4,
      size: 2 + rng() * 2.5,
      colour, gravity: 500, drag: 0.92, angle: 0, spin: 0,
    });
  }
}

/** Tumbling solid chunks, for demolitions. */
export function spawnDebris(particles, rng, x, y, count = 8, colour = '#c97e2c') {
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = 60 + rng() * 260;
    pushParticle(particles, {
      type: 'debris', x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 140,
      life: 0, maxLife: 0.7 + rng() * 0.9,
      size: 3 + rng() * 6,
      colour, gravity: 1100, drag: 0.995, angle: rng() * 6.28, spin: (rng() - 0.5) * 14,
    });
  }
}

/** Slow rising smoke. */
export function spawnSmoke(particles, rng, x, y, count = 5) {
  for (let i = 0; i < count; i++) {
    pushParticle(particles, {
      type: 'smoke',
      x: x + (rng() - 0.5) * 26,
      y: y + (rng() - 0.5) * 18,
      vx: (rng() - 0.5) * 40,
      vy: -40 - rng() * 70,
      life: 0, maxLife: 0.9 + rng() * 1.1,
      size: 10 + rng() * 16,
      colour: '#8d99ae', gravity: -60, drag: 0.97, angle: 0, spin: 0,
    });
  }
}

/** The full explosion package: flash, sparks, debris and smoke in one call. */
export function spawnExplosion(particles, rng, x, y) {
  pushParticle(particles, {
    type: 'flash', x, y, vx: 0, vy: 0,
    life: 0, maxLife: 0.22, size: 120,
    colour: '#fff3b0', gravity: 0, drag: 1, angle: 0, spin: 0,
  });
  spawnBurst(particles, rng, x, y, 26, '#ffb703');
  spawnBurst(particles, rng, x, y, 14, '#fb8500');
  spawnDebris(particles, rng, x, y, 12, '#6c757d');
  spawnSmoke(particles, rng, x, y, 9);
}

/** One short-lived flame lick behind a thruster. */
export function spawnFlame(particles, rng, x, y, vx, vy) {
  pushParticle(particles, {
    type: 'flame', x, y,
    vx: vx + (rng() - 0.5) * 40,
    vy: vy + (rng() - 0.5) * 40,
    life: 0, maxLife: 0.18 + rng() * 0.16,
    size: 6 + rng() * 8,
    colour: rng() > 0.5 ? '#ffb703' : '#fb8500',
    gravity: 0, drag: 0.9, angle: 0, spin: 0,
  });
}

let impactCounter = 0;

/**
 * Turn the engine's event list (explosions, snapped joints, hard impacts,
 * thruster flames) into particles, then empty the list. Impact sparks are
 * sampled — a busy scene knocks constantly and every knock need not sparkle.
 */
export function consumeWorldEvents(world, particles) {
  const rng = particles.rng;
  for (const event of world.events) {
    if (event.type === 'explosion') {
      spawnExplosion(particles, rng, event.x, event.y);
    } else if (event.type === 'jointbreak') {
      spawnBurst(particles, rng, event.x, event.y, 9, '#ced4da');
      spawnDebris(particles, rng, event.x, event.y, 4, '#868e96');
    } else if (event.type === 'flame') {
      spawnFlame(particles, rng, event.x, event.y, event.vx, event.vy);
    } else if (event.type === 'impact') {
      impactCounter += 1;
      if (impactCounter % 5 === 0) spawnBurst(particles, rng, event.x, event.y, 3, '#fff3b0');
    }
  }
  world.events.length = 0;
}

/** Age and move every particle; dead ones are dropped. dt is real seconds. */
export function updateParticles(particles, dt) {
  const list = particles.list;
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      list.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.vx *= p.drag;
    p.vy *= p.drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
  }
}

/** Draw all particles; called by the renderer between the world and the HUD. */
export function drawParticles(ctx, particles) {
  for (const p of particles.list) {
    const t = 1 - p.life / p.maxLife;
    ctx.save();
    if (p.type === 'flash') {
      const r = p.size * (1.4 - t * 0.4);
      const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, r);
      grad.addColorStop(0, 'rgba(255, 243, 176, ' + (0.9 * t).toFixed(3) + ')');
      grad.addColorStop(0.55, 'rgba(251, 133, 0, ' + (0.55 * t).toFixed(3) + ')');
      grad.addColorStop(1, 'rgba(251, 133, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'smoke') {
      ctx.globalAlpha = 0.32 * t;
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - t * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'debris') {
      ctx.globalAlpha = Math.min(1, t * 1.6);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = p.colour;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
    } else {
      ctx.globalAlpha = Math.min(1, t * 1.8);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.type === 'flame' ? t : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
