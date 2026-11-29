// BANGUN! Physics Sandbox Lab — every shared tuning number lives here.
// The playfield is a fixed 1280x720 logical stage; the renderer scales it to
// the window, so no rule in the simulation ever depends on screen size.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

/** Top edge of the ground slab, in stage pixels. Everything rests on this. */
export const GROUND_Y = 664;

/** Height of the toolbar strip across the top of the stage. */
export const TOOLBAR_HEIGHT = 60;

/** The fixed simulation step: 120 substeps a second, whatever the display does. */
export const STEP = 1 / 120;

/** Gravity in px/s^2. Positive pulls down; the Gravity tool flips the sign. */
export const GRAVITY = 1500;

/** Solver effort per substep: more iterations means steadier stacks. */
export const VELOCITY_ITERATIONS = 20;

/** Bodies slower than this for SLEEP_DELAY seconds nod off until disturbed.
 *  15 sits just above the bias solver's resting limit cycle (one gravity
 *  step, 12.5 px/s), so a settled stack can actually fall asleep. */
export const SLEEP_SPEED = 15;
export const SLEEP_ANGULAR_SPEED = 0.09;
export const SLEEP_DELAY = 0.45;

/** Toy-bright palette the renderer cycles through for spawned parts. */
export const PART_COLOURS = [
  '#ef476f', '#f78c6b', '#ffd166', '#8ac926', '#38b6a5',
  '#4cc9f0', '#5e8cff', '#9b5de5', '#f15bb5', '#00c2a8',
];

/** Wood and crate tones for the prebuilt structures. */
export const WOOD_COLOURS = ['#e0a458', '#d18f3f', '#c97e2c', '#eab676'];

/** Default material feel per part kind: friction, restitution, density. */
export const MATERIALS = {
  box:      { friction: 0.85, restitution: 0.05, density: 0.0022 },
  plank:    { friction: 0.80, restitution: 0.05, density: 0.0018 },
  crate:    { friction: 0.90, restitution: 0.02, density: 0.0020 },
  ball:     { friction: 0.55, restitution: 0.55, density: 0.0016 },
  wheel:    { friction: 1.10, restitution: 0.10, density: 0.0024 },
  triangle: { friction: 0.80, restitution: 0.05, density: 0.0020 },
  bomb:     { friction: 0.60, restitution: 0.25, density: 0.0030 },
  metal:    { friction: 0.45, restitution: 0.15, density: 0.0060 },
  domino:   { friction: 0.70, restitution: 0.02, density: 0.0020 },
  static:   { friction: 0.95, restitution: 0.00, density: 0 },
};
