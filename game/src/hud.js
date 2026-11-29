// Heads-up display: the always-visible spawn toolbar across the top, the
// action button bar along the bottom, the stats panel, and the title banner
// for the cover shot. Layout lives here so the renderer and the input
// handler agree on every button's rectangle.

import { VIEW_WIDTH, TOOLBAR_HEIGHT } from './config.js';
import { bodyDisplacement } from './bodies.js';

/** Toolbar buttons in order; ids double as tool names in tools.js/main.js. */
export const TOOL_BUTTONS = [
  { id: 'box', label: 'Box' },
  { id: 'ball', label: 'Ball' },
  { id: 'plank', label: 'Plank' },
  { id: 'wheel', label: 'Wheel' },
  { id: 'triangle', label: 'Tri' },
  { id: 'bomb', label: 'Bomb' },
  { id: 'rope', label: 'Rope' },
  { id: 'rod', label: 'Rod' },
  { id: 'spring', label: 'Spring' },
  { id: 'thruster', label: 'Rocket' },
  { id: 'eraser', label: 'Erase' },
  { id: 'drag', label: 'Drag' },
  { id: 'pause', label: 'Pause' },
  { id: 'gravity', label: 'Gravity' },
  { id: 'clear', label: 'Clear' },
];

/** Big scene buttons along the bottom. */
export const ACTION_BUTTONS = [
  { id: 'demolish', label: 'DEMOLISH', w: 124 },
  { id: 'topple', label: 'TOPPLE', w: 106 },
  { id: 'launch', label: 'LAUNCH CAR', w: 138 },
  { id: 'rain', label: 'RAIN', w: 78 },
  { id: 'reset', label: 'RESET', w: 88 },
];

/** Rectangles of the toolbar buttons, in TOOL_BUTTONS order. */
export function toolbarLayout() {
  const gap = 4;
  const w = 80;
  const x0 = 12;
  return TOOL_BUTTONS.map((tool, i) => ({
    ...tool, x: x0 + i * (w + gap), y: 8, w, h: TOOLBAR_HEIGHT - 16,
  }));
}

/** Rectangles of the bottom action buttons. */
export function actionLayout() {
  const rects = [];
  let x = 20;
  for (const action of ACTION_BUTTONS) {
    rects.push({ ...action, x, y: 674, h: 38 });
    x += action.w + 8;
  }
  return rects;
}

/** Rectangle of the bottom-right stats panel. */
export function statsPanelRect() {
  return { x: VIEW_WIDTH - 348, y: 674, w: 328, h: 38 };
}

/** Fraction (0..1) of the prebuilt structures that have been wrecked. */
export function destructionRatio(world) {
  const structures = world.structures ?? [];
  if (structures.length === 0) return 0;
  let total = 0;
  for (const body of structures) {
    if (!body.dead) total += bodyDisplacement(body);
  }
  return total / structures.length;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A tiny pictogram for each tool, drawn inside its button. */
function drawToolIcon(ctx, id, cx, cy, active) {
  ctx.save();
  ctx.strokeStyle = active ? '#14213d' : '#e8f1ff';
  ctx.fillStyle = active ? '#14213d' : '#e8f1ff';
  ctx.lineWidth = 2;
  const s = 7;
  if (id === 'box') ctx.strokeRect(cx - s, cy - s, s * 2, s * 2);
  else if (id === 'ball') { ctx.beginPath(); ctx.arc(cx, cy, s, 0, Math.PI * 2); ctx.stroke(); }
  else if (id === 'plank') ctx.strokeRect(cx - s - 3, cy - 3, (s + 3) * 2, 6);
  else if (id === 'wheel') {
    ctx.beginPath(); ctx.arc(cx, cy, s, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy);
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s);
    ctx.stroke();
  } else if (id === 'triangle') {
    ctx.beginPath();
    ctx.moveTo(cx - s, cy + s); ctx.lineTo(cx + s, cy + s); ctx.lineTo(cx - s, cy - s);
    ctx.closePath(); ctx.stroke();
  } else if (id === 'bomb') {
    ctx.beginPath(); ctx.arc(cx - 1, cy + 2, s - 1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 3, cy - 4); ctx.quadraticCurveTo(cx + 8, cy - 9, cx + 6, cy - 3); ctx.stroke();
  } else if (id === 'rope') {
    ctx.beginPath(); ctx.moveTo(cx - s, cy - 4); ctx.quadraticCurveTo(cx, cy + 9, cx + s, cy - 4); ctx.stroke();
  } else if (id === 'rod') {
    ctx.beginPath(); ctx.moveTo(cx - s, cy + 5); ctx.lineTo(cx + s, cy - 5); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - s, cy + 5, 2.4, 0, Math.PI * 2); ctx.arc(cx + s, cy - 5, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'spring') {
    ctx.beginPath();
    ctx.moveTo(cx - s - 2, cy);
    for (let i = 1; i <= 5; i++) ctx.lineTo(cx - s - 2 + i * ((s + 2) * 2 / 5), cy + (i % 2 === 0 ? 0 : (i % 4 === 1 ? -5 : 5)));
    ctx.stroke();
  } else if (id === 'thruster') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s - 1); ctx.lineTo(cx + 5, cy + 4); ctx.lineTo(cx - 5, cy + 4);
    ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 3, cy + 7); ctx.lineTo(cx, cy + 10); ctx.lineTo(cx + 3, cy + 7); ctx.stroke();
  } else if (id === 'eraser') {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-0.5); ctx.strokeRect(-s, -4, s * 2, 8); ctx.restore();
  } else if (id === 'drag') {
    ctx.beginPath();
    ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy);
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s);
    ctx.moveTo(cx - s, cy); ctx.lineTo(cx - s + 3, cy - 3); ctx.moveTo(cx - s, cy); ctx.lineTo(cx - s + 3, cy + 3);
    ctx.moveTo(cx + s, cy); ctx.lineTo(cx + s - 3, cy - 3); ctx.moveTo(cx + s, cy); ctx.lineTo(cx + s - 3, cy + 3);
    ctx.stroke();
  } else if (id === 'pause') {
    ctx.fillRect(cx - 5, cy - s, 4, s * 2);
    ctx.fillRect(cx + 2, cy - s, 4, s * 2);
  } else if (id === 'gravity') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s - 3);
    ctx.moveTo(cx - 4, cy + 2); ctx.lineTo(cx, cy + s); ctx.lineTo(cx + 4, cy + 2);
    ctx.stroke();
  } else if (id === 'clear') {
    ctx.beginPath();
    ctx.moveTo(cx - s + 1, cy - s + 1); ctx.lineTo(cx + s - 1, cy + s - 1);
    ctx.moveTo(cx + s - 1, cy - s + 1); ctx.lineTo(cx - s + 1, cy + s - 1);
    ctx.stroke();
  }
  ctx.restore();
}

/** The top toolbar strip with every spawn/action tool. */
export function drawToolbar(ctx, game) {
  ctx.save();
  ctx.fillStyle = 'rgba(16, 24, 43, 0.88)';
  ctx.fillRect(0, 0, VIEW_WIDTH, TOOLBAR_HEIGHT);
  ctx.fillStyle = 'rgba(255, 209, 102, 0.9)';
  ctx.fillRect(0, TOOLBAR_HEIGHT - 3, VIEW_WIDTH, 3);
  ctx.textAlign = 'center';
  for (const button of toolbarLayout()) {
    const active = game.tool === button.id
      || (button.id === 'pause' && game.paused)
      || (button.id === 'gravity' && game.world.gravitySign < 0);
    ctx.fillStyle = active ? '#ffd166' : 'rgba(255, 255, 255, 0.10)';
    roundedRect(ctx, button.x, button.y, button.w, button.h, 9);
    ctx.fill();
    ctx.strokeStyle = active ? '#ffb703' : 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawToolIcon(ctx, button.id, button.x + button.w / 2, button.y + 15, active);
    ctx.fillStyle = active ? '#14213d' : '#e8f1ff';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText(button.label, button.x + button.w / 2, button.y + button.h - 6);
  }
  ctx.restore();
}

/** The bottom action bar: DEMOLISH / TOPPLE / LAUNCH CAR / RAIN / RESET. */
export function drawActionBar(ctx, game) {
  ctx.save();
  ctx.textAlign = 'center';
  for (const button of actionLayout()) {
    const hot = game.actionFlash === button.id;
    ctx.fillStyle = hot ? '#ffd166' : 'rgba(230, 57, 70, 0.92)';
    if (button.id === 'reset') ctx.fillStyle = hot ? '#ffd166' : 'rgba(16, 24, 43, 0.85)';
    roundedRect(ctx, button.x, button.y, button.w, button.h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = hot ? '#14213d' : '#ffffff';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(button.label, button.x + button.w / 2, button.y + 25);
  }
  ctx.restore();
}

/** Bottom-right stats: object count, destruction %, FPS. */
export function drawStats(ctx, game) {
  const rect = statsPanelRect();
  ctx.save();
  ctx.fillStyle = 'rgba(16, 24, 43, 0.85)';
  roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const objects = game.world.bodies.filter((b) => !b.isStatic).length;
  const destruction = Math.round(destructionRatio(game.world) * 100);
  ctx.fillStyle = '#e8f1ff';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'Objects ' + objects + '   ·   Destruction ' + destruction + '%   ·   FPS ' + Math.round(game.fps),
    rect.x + rect.w / 2, rect.y + 25,
  );
  ctx.restore();
}

/** The big cover banner, drawn only for the title/start framing. */
export function drawTitleBanner(ctx) {
  ctx.save();
  const x = 290;
  const y = 84;
  const w = 700;
  const h = 104;
  ctx.fillStyle = 'rgba(16, 24, 43, 0.82)';
  roundedRect(ctx, x, y, w, h, 18);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 54px system-ui, sans-serif';
  ctx.fillText('BANGUN!', x + w / 2, y + 58);
  ctx.fillStyle = '#e8f1ff';
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText('Physics Sandbox Lab — build it, stack it, then wreck it!', x + w / 2, y + 88);
  ctx.restore();
}

/** Small hint line while the player is mid-link (first point picked). */
export function drawLinkHint(ctx, game) {
  if (!game.linkFirst) return;
  ctx.save();
  ctx.fillStyle = 'rgba(16, 24, 43, 0.85)';
  roundedRect(ctx, 440, TOOLBAR_HEIGHT + 10, 400, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Now click the second point to attach the ' + game.tool, 640, TOOLBAR_HEIGHT + 30);
  ctx.restore();
}
