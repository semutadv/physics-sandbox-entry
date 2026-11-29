// Renderer: gradient sky, two parallax skyline layers, the ground slab,
// soft shadows, motion trails, every body drawn as a chunky toy part, the
// joints, particles, and finally the HUD. Everything is plain canvas 2D.

import { VIEW_WIDTH, VIEW_HEIGHT, GROUND_Y } from './config.js';
import { createRng } from './random.js';
import { jointEndWorld } from './joints.js';
import { drawParticles } from './particles.js';
import { drawToolbar, drawActionBar, drawStats, drawTitleBanner, drawLinkHint } from './hud.js';

/** Prebuilt scenery (buildings + clouds) from a fixed seed: same every load. */
export function createBackdrop(seed = 7) {
  const rng = createRng(seed);
  const makeLayer = (minH, maxH, windowsPer) => {
    const buildings = [];
    let x = -10;
    while (x < VIEW_WIDTH + 10) {
      const w = 42 + rng() * 74;
      const h = minH + rng() * (maxH - minH);
      const windows = [];
      const count = Math.floor(rng() * windowsPer);
      for (let i = 0; i < count; i++) {
        windows.push({ dx: 6 + rng() * (w - 14), dy: 8 + rng() * (h - 18) });
      }
      buildings.push({ x, w, h, windows });
      x += w + 3 + rng() * 12;
    }
    return buildings;
  };
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({ x: rng() * VIEW_WIDTH, y: 84 + rng() * 110, s: 0.7 + rng() * 0.9 });
  }
  return {
    far: makeLayer(60, 150, 3),
    near: makeLayer(40, 105, 5),
    clouds,
  };
}

/** Darken or lighten a #rrggbb colour by a factor (0..1 darkens toward black). */
function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return 'rgb(' + r + ', ' + g + ', ' + b + ')';
}

function drawSky(ctx, backdrop) {
  const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  grad.addColorStop(0, '#5db9f5');
  grad.addColorStop(0.6, '#9fd8fb');
  grad.addColorStop(1, '#dff3ff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  // Sun with a soft halo.
  const sun = ctx.createRadialGradient(1150, 108, 8, 1150, 108, 90);
  sun.addColorStop(0, 'rgba(255, 236, 170, 0.95)');
  sun.addColorStop(0.35, 'rgba(255, 224, 130, 0.55)');
  sun.addColorStop(1, 'rgba(255, 224, 130, 0)');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(1150, 108, 90, 0, Math.PI * 2);
  ctx.fill();
  // Clouds.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  for (const cloud of backdrop.clouds) {
    ctx.beginPath();
    ctx.ellipse(cloud.x, cloud.y, 44 * cloud.s, 15 * cloud.s, 0, 0, Math.PI * 2);
    ctx.ellipse(cloud.x + 26 * cloud.s, cloud.y + 3, 30 * cloud.s, 11 * cloud.s, 0, 0, Math.PI * 2);
    ctx.ellipse(cloud.x - 28 * cloud.s, cloud.y + 4, 26 * cloud.s, 10 * cloud.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSkylineLayer(ctx, buildings, colour, windowColour) {
  ctx.fillStyle = colour;
  for (const b of buildings) {
    ctx.fillRect(b.x, GROUND_Y - b.h, b.w, b.h);
    ctx.fillStyle = windowColour;
    for (const win of b.windows) ctx.fillRect(b.x + win.dx, GROUND_Y - b.h + win.dy, 5, 7);
    ctx.fillStyle = colour;
  }
}

function drawGround(ctx) {
  const dirt = ctx.createLinearGradient(0, GROUND_Y, 0, VIEW_HEIGHT);
  dirt.addColorStop(0, '#9c6b3f');
  dirt.addColorStop(1, '#6f4525');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, GROUND_Y, VIEW_WIDTH, VIEW_HEIGHT - GROUND_Y);
  ctx.fillStyle = '#69a85f';
  ctx.fillRect(0, GROUND_Y, VIEW_WIDTH, 9);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
  ctx.fillRect(0, GROUND_Y, VIEW_WIDTH, 3);
}

function traceBodyPath(ctx, body) {
  ctx.beginPath();
  if (body.shape === 'circle') {
    ctx.arc(0, 0, body.radius, 0, Math.PI * 2);
    return;
  }
  const verts = body.verts;
  ctx.moveTo(verts[0].x, verts[0].y);
  for (let i = 1; i < verts.length; i++) ctx.lineTo(verts[i].x, verts[i].y);
  ctx.closePath();
}

function drawBodyDetails(ctx, body) {
  const kind = body.kind;
  if (kind === 'crate') {
    ctx.strokeStyle = 'rgba(90, 50, 10, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(-body.halfW + 4, -body.halfH + 4, body.halfW * 2 - 8, body.halfH * 2 - 8);
    ctx.beginPath();
    ctx.moveTo(-body.halfW + 4, -body.halfH + 4);
    ctx.lineTo(body.halfW - 4, body.halfH - 4);
    ctx.moveTo(body.halfW - 4, -body.halfH + 4);
    ctx.lineTo(-body.halfW + 4, body.halfH - 4);
    ctx.stroke();
  } else if (kind === 'domino') {
    ctx.strokeStyle = 'rgba(20, 20, 40, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-body.halfW + 2, 0);
    ctx.lineTo(body.halfW - 2, 0);
    ctx.stroke();
    ctx.fillStyle = 'rgba(20, 20, 40, 0.55)';
    ctx.beginPath();
    ctx.arc(0, -14, 2.6, 0, Math.PI * 2);
    ctx.arc(0, 14, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'wheel') {
    ctx.strokeStyle = 'rgba(10, 16, 30, 0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      ctx.moveTo(Math.cos(a) * -body.radius * 0.82, Math.sin(a) * -body.radius * 0.82);
      ctx.lineTo(Math.cos(a) * body.radius * 0.82, Math.sin(a) * body.radius * 0.82);
    }
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'ball' || kind === 'metal') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.beginPath();
    ctx.arc(-body.radius * 0.35, -body.radius * 0.4, body.radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
    if (kind === 'metal') {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, body.radius * 0.7, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  } else if (kind === 'bomb') {
    ctx.fillStyle = '#e8e8f0';
    ctx.fillRect(-2, -body.radius - 6, 4, 7);
    const urgent = body.bomb && body.bomb.fuse < 0.6;
    ctx.fillStyle = urgent && Math.sin(body.bomb.fuse * 40) > 0 ? '#ff5964' : '#ffd166';
    ctx.beginPath();
    ctx.arc(3, -body.radius - 8, 3.4, 0, Math.PI * 2);
    ctx.fill();
    if (urgent) {
      ctx.strokeStyle = 'rgba(255, 89, 100, 0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, body.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (kind === 'chassis') {
    ctx.fillStyle = 'rgba(190, 235, 255, 0.85)';
    if (body.halfW > 40) ctx.fillRect(-body.halfW + 12, -body.halfH + 3, 34, 8);
    else ctx.fillRect(-body.halfW + 8, -body.halfH + 3, body.halfW * 2 - 16, 9);
  } else if (kind === 'rocket') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-body.halfW, -body.halfH, body.halfW * 2, 8);
    ctx.fillStyle = '#4cc9f0';
    ctx.beginPath();
    ctx.arc(0, -4, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (body.shape === 'poly' && body.halfH > 0) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(-body.halfW, -body.halfH, body.halfW * 2, Math.min(6, body.halfH));
  }
}

function drawBody(ctx, body) {
  if (body.kind === 'bounds' || body.kind === 'ground') return;
  ctx.save();
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  traceBodyPath(ctx, body);
  ctx.fillStyle = body.colour;
  ctx.fill();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = shade(body.colour.startsWith('#') ? body.colour : '#888888', 0.55);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  drawBodyDetails(ctx, body);
  ctx.restore();
}

function drawBodyShadow(ctx, body) {
  if (body.kind === 'bounds' || body.kind === 'ground') return;
  ctx.save();
  ctx.translate(body.x + 7, body.y + 10);
  ctx.rotate(body.angle);
  traceBodyPath(ctx, body);
  ctx.fillStyle = 'rgba(15, 30, 55, 0.16)';
  ctx.fill();
  ctx.restore();
}

function drawTrails(ctx, world) {
  for (const body of world.bodies) {
    if (!body.trail || body.trail.length === 0) continue;
    const baseR = body.shape === 'circle' ? body.radius : 17;
    body.trail.forEach((point, i) => {
      const t = 1 - i / body.trail.length;
      ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.28 * t).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(point.x, point.y, baseR * (0.35 + 0.5 * t), 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

function drawJoint(ctx, joint) {
  if (joint.hidden) return;
  const a = jointEndWorld(joint, 'A');
  const b = jointEndWorld(joint, 'B');
  ctx.save();
  if (joint.type === 'spring') {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const coils = 9;
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const off = (i % 2 === 0 ? -7 : 7) * (i === coils - 1 ? 0 : 1);
      ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
    }
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  } else if (joint.type === 'rope') {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const sag = Math.min(70, Math.max(2, (joint.restLength - dist) * 0.35 + 2));
    ctx.strokeStyle = '#b08968';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y);
    ctx.stroke();
  } else if (joint.type === 'pin') {
    ctx.fillStyle = '#ffd166';
    ctx.strokeStyle = 'rgba(10, 16, 30, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // rod (including the crane chain): a straight, chunky link.
    ctx.strokeStyle = '#dee2e6';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.fillStyle = '#868e96';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 3, 0, Math.PI * 2);
    ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDragGhost(ctx, game) {
  const drag = game.dragSpawn;
  if (!drag) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  const x = Math.min(drag.x0, drag.x1);
  const y = Math.min(drag.y0, drag.y1);
  const w = Math.abs(drag.x1 - drag.x0);
  const h = Math.abs(drag.y1 - drag.y0);
  if (game.tool === 'ball' || game.tool === 'wheel') {
    ctx.beginPath();
    ctx.arc((drag.x0 + drag.x1) / 2, (drag.y0 + drag.y1) / 2, Math.max(w, h) / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

function drawLinkPreview(ctx, game) {
  if (!game.linkFirst) return;
  const first = game.linkFirst;
  ctx.save();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  ctx.lineTo(game.pointer.x, game.pointer.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(first.x, first.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Draw one complete frame of the game. */
export function drawScene(ctx, game) {
  const world = game.world;
  drawSky(ctx, game.backdrop);
  drawSkylineLayer(ctx, game.backdrop.far, 'rgba(110, 155, 205, 0.55)', 'rgba(255, 244, 190, 0.5)');
  drawSkylineLayer(ctx, game.backdrop.near, 'rgba(70, 110, 165, 0.75)', 'rgba(255, 244, 190, 0.75)');
  drawGround(ctx);
  drawTrails(ctx, world);
  for (const body of world.bodies) drawBodyShadow(ctx, body);
  for (const body of world.bodies) drawBody(ctx, body);
  for (const joint of world.joints) drawJoint(ctx, joint);
  drawParticles(ctx, game.particles);
  drawDragGhost(ctx, game);
  drawLinkPreview(ctx, game);
  if (game.showTitle) drawTitleBanner(ctx);
  drawToolbar(ctx, game);
  drawActionBar(ctx, game);
  drawStats(ctx, game);
  drawLinkHint(ctx, game);
}
