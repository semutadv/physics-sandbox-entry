// Mouse and keyboard input: toolbar and action-button clicks, drag-to-spawn,
// click tools (bomb, rocket, eraser), two-click linking, and the drag hand
// (a soft spring to the pointer). All coordinates are stage pixels.

import { TOOLBAR_HEIGHT, PART_COLOURS } from './config.js';
import { toolbarLayout, actionLayout } from './hud.js';
import {
  SHAPE_TOOLS, LINK_TOOLS, spawnShapeFromDrag, placeBomb, attachThruster,
  spawnRocket, eraseAt, bodyAtPoint, anyBodyAtPoint, createLink, localAnchor,
} from './tools.js';
import { actionDemolish, actionTopple, actionLaunchCar, actionRain } from './scenes.js';
import { clearDynamics } from './engine.js';
import { createJoint } from './joints.js';

/** The next palette colour for a spawned part (cycles deterministically). */
export function nextColour(game) {
  const colour = PART_COLOURS[game.colourIndex % PART_COLOURS.length];
  game.colourIndex += 1;
  return colour;
}

/** Run one of the big bottom-bar actions. Shared by clicks and keys. */
export function runAction(game, id) {
  game.actionFlash = id;
  game.flashUntil = performance.now() + 180;
  if (id === 'demolish') actionDemolish(game.world);
  else if (id === 'topple') actionTopple(game.world);
  else if (id === 'launch') actionLaunchCar(game.world);
  else if (id === 'rain') actionRain(game.world);
  else if (id === 'reset') game.resetRequested = true;
}

/** Handle a toolbar button: toggles for pause/gravity/clear, else select the tool. */
export function runToolButton(game, id) {
  if (id === 'pause') {
    game.paused = !game.paused;
    return;
  }
  if (id === 'gravity') {
    game.world.gravitySign *= -1;
    return;
  }
  if (id === 'clear') {
    clearDynamics(game.world);
    game.linkFirst = null;
    return;
  }
  game.tool = id;
  if (!LINK_TOOLS.includes(id)) game.linkFirst = null;
}

function hitTest(rects, x, y) {
  for (const rect of rects) {
    if (x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h) return rect;
  }
  return null;
}

function stagePoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (1280 / rect.width),
    y: (event.clientY - rect.top) * (720 / rect.height),
  };
}

/** Pick a link endpoint at a stage point: the body there, or bare stage. */
function pickPoint(game, x, y) {
  return { body: bodyAtPoint(game.world, x, y), x, y };
}

function onPointerDown(game, x, y) {
  const toolButton = hitTest(toolbarLayout(), x, y);
  if (toolButton) {
    runToolButton(game, toolButton.id);
    return;
  }
  const actionButton = hitTest(actionLayout(), x, y);
  if (actionButton) {
    runAction(game, actionButton.id);
    return;
  }
  if (y <= TOOLBAR_HEIGHT) return;
  const tool = game.tool;
  if (SHAPE_TOOLS.includes(tool)) {
    game.dragSpawn = { x0: x, y0: y, x1: x, y1: y };
  } else if (tool === 'bomb') {
    placeBomb(game.world, x, y);
  } else if (tool === 'thruster') {
    const body = bodyAtPoint(game.world, x, y);
    if (body) attachThruster(game.world, body);
    else spawnRocket(game.world, x, y);
  } else if (tool === 'eraser') {
    eraseAt(game.world, x, y);
    game.erasing = true;
  } else if (LINK_TOOLS.includes(tool)) {
    const pick = pickPoint(game, x, y);
    if (!game.linkFirst) {
      game.linkFirst = pick;
    } else {
      createLink(game.world, tool, game.linkFirst, pick);
      game.linkFirst = null;
    }
  } else if (tool === 'drag') {
    const body = anyBodyAtPoint(game.world, x, y);
    if (body && !body.isStatic) {
      const joint = createJoint({
        type: 'spring',
        bodyA: null,
        bodyB: body,
        anchorA: { x, y },
        anchorB: localAnchor(body, x, y),
        stiffness: 480,
        damping: 48,
        breakForce: Infinity,
      });
      joint.restLength = 0;
      game.world.joints.push(joint);
      game.grabJoint = joint;
    }
  }
}

function onPointerMove(game, x, y) {
  game.pointer.x = x;
  game.pointer.y = y;
  if (game.dragSpawn) {
    game.dragSpawn.x1 = x;
    game.dragSpawn.y1 = y;
  }
  if (game.erasing) eraseAt(game.world, x, y);
  if (game.grabJoint) {
    game.grabJoint.anchorA = { x, y };
  }
}

function onPointerUp(game) {
  if (game.dragSpawn) {
    const drag = game.dragSpawn;
    game.dragSpawn = null;
    spawnShapeFromDrag(game.world, game.tool, drag.x0, drag.y0, drag.x1, drag.y1, nextColour(game));
  }
  game.erasing = false;
  if (game.grabJoint) {
    game.world.joints = game.world.joints.filter((j) => j !== game.grabJoint);
    game.grabJoint = null;
  }
}

const TOOL_KEYS = ['box', 'ball', 'plank', 'wheel', 'triangle', 'bomb', 'rope', 'rod', 'spring', 'thruster'];

/** Wire pointer and keyboard listeners for the live (non-screenshot) game. */
export function attachInput(canvas, game) {
  canvas.addEventListener('pointerdown', (event) => {
    const point = stagePoint(canvas, event);
    game.pointer.x = point.x;
    game.pointer.y = point.y;
    game.pointer.down = true;
    onPointerDown(game, point.x, point.y);
  });
  canvas.addEventListener('pointermove', (event) => {
    const point = stagePoint(canvas, event);
    onPointerMove(game, point.x, point.y);
  });
  const release = () => {
    game.pointer.down = false;
    onPointerUp(game);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointerleave', release);
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === ' ') {
      event.preventDefault();
      runToolButton(game, 'pause');
    } else if (key === 'g') runToolButton(game, 'gravity');
    else if (key === 'c') runToolButton(game, 'clear');
    else if (key === 'r') runAction(game, 'reset');
    else if (key === 'd') runAction(game, 'demolish');
    else if (key === 't') runAction(game, 'topple');
    else if (key === 'l') runAction(game, 'launch');
    else if (key === 'n') runAction(game, 'rain');
    else if (/^[0-9]$/.test(key)) {
      const index = key === '0' ? 9 : Number(key) - 1;
      if (TOOL_KEYS[index]) runToolButton(game, TOOL_KEYS[index]);
    }
  });
}
