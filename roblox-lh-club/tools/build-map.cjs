'use strict';
/*
 * LH CLUB — Beach Party Concert Map generator.
 * Builds a complete Roblox place (.rbxlx, plus an .rbxl copy Studio opens by header)
 * from code, with no external dependencies.
 *
 * Usage: node build-map.cjs [output-directory]
 */

const fs = require('node:fs');
const path = require('node:path');
const R = require('./rbx-xml.cjs');

const {
  DEG, Node, S, B, F, I, T, C, C3, V3, V2, UD2, REF, CDATA, IDENT,
  rot, rotX, rotY, rotZ, cf, vadd, vsub, vmul, vnorm, vcross, vlerp, vdist, midpoint, alignZ, alignX,
} = R;

const OUT_DIR = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..', 'generated');
const PLACE_NAME = 'LHClub_BeachParty';
const RAD = Math.PI / 180;

// ---------------------------------------------------------------------------
// Palette and Roblox enum tokens
// ---------------------------------------------------------------------------
const COL = {
  gold: [236, 186, 92], goldLight: [255, 220, 138], goldDeep: [168, 118, 46], paleGold: [255, 236, 178],
  marble: [222, 212, 194], marbleMid: [188, 176, 158], marbleShade: [136, 124, 112], marbleDark: [88, 80, 82],
  ink: [10, 9, 16], charcoal: [24, 22, 33], slate: [38, 35, 52], slateLight: [58, 53, 78], plum: [54, 30, 92],
  steel: [158, 164, 184], steelDark: [82, 86, 104], iron: [48, 48, 62],
  neonGold: [255, 196, 96], neonWarm: [255, 170, 84], warmWhite: [255, 236, 206],
  purple: [142, 82, 255], violet: [106, 62, 238], deepViolet: [64, 32, 150], magenta: [234, 92, 255],
  pink: [255, 110, 200], cyan: [92, 214, 255], blue: [78, 120, 255], ice: [198, 188, 255],
  sand: [214, 184, 140], sandWet: [166, 140, 108], sandLight: [230, 204, 162],
  grass: [38, 108, 62], grassDark: [22, 72, 48], leaf: [58, 142, 78], leafLight: [86, 170, 92], leafDark: [26, 86, 54],
  trunk: [102, 74, 48], trunkDark: [72, 52, 36], coconut: [70, 48, 32],
  wood: [122, 82, 54], woodDark: [74, 50, 36], thatch: [156, 118, 70], thatchDark: [112, 82, 48],
  fabric: [62, 34, 88], fabricDark: [34, 28, 48], cushion: [86, 50, 118], cushionGold: [202, 154, 78],
  water: [10, 26, 58], rock: [72, 72, 88], rockDark: [46, 46, 62], foam: [206, 228, 250],
  white: [246, 244, 250], red: [230, 72, 92], orange: [255, 132, 52], yellow: [255, 212, 90],
};

const MAT = {
  Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528, Marble: 784, Slate: 800,
  Concrete: 816, Granite: 832, Brick: 848, Cobblestone: 880, CorrodedMetal: 1040, DiamondPlate: 1056,
  Foil: 1072, Metal: 1088, Grass: 1280, Sand: 1296, Fabric: 1312, Glass: 1568, ForceField: 1584,
};

const SHAPE = { Ball: 0, Block: 1, Cylinder: 2 };
const FACE = { Right: 0, Top: 1, Back: 2, Left: 3, Bottom: 4, Front: 5 };
const FONT = { Sans: 4, Serif: 8, Display: 7, Antique: 15, Light: 5, Mono: 10 };

// ---------------------------------------------------------------------------
// Place tree, counters and model helpers
// ---------------------------------------------------------------------------
const root = new Node('roblox');
const workspace = new Node('Workspace', {
  Name: S('Workspace'), FilteringEnabled: B(true), StreamingEnabled: B(false), Gravity: F(196.2),
});
root.add(workspace);

const stack = [workspace];
const current = () => stack[stack.length - 1];
let partCount = 0;
let fireCount = 0;
let lightCount = 0;
let signCount = 0;
const sectionCounts = [];
let sectionStart = 0;

function add(node) { current().add(node); return node; }
function withModel(name, fn) {
  const before = partCount;
  const m = new Node('Model', { Name: S(name) });
  add(m);
  stack.push(m);
  try { fn(m); } finally { stack.pop(); }
  sectionCounts.push([name, partCount - before]);
  return m;
}
function withFolder(name, fn) {
  const m = new Node('Folder', { Name: S(name) });
  add(m);
  stack.push(m);
  try { fn(m); } finally { stack.pop(); }
  return m;
}

// ---------------------------------------------------------------------------
// Deterministic RNG for natural decoration
// ---------------------------------------------------------------------------
function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Primitive builders
// ---------------------------------------------------------------------------
function addPart(sx, sy, sz, frame, opts = {}) {
  const matName = opts.mat || 'SmoothPlastic';
  const mat = MAT[matName];
  if (mat === undefined) throw new Error('Unknown material ' + matName);
  const color = opts.color || COL.slate;
  const collide = opts.collide !== undefined ? !!opts.collide : true;
  const props = {
    Name: S(opts.name || 'Part'),
    size: V3(sx, sy, sz),
    CFrame: { t: 'CoordinateFrame', v: frame },
    shape: T(opts.shape === undefined ? SHAPE.Block : opts.shape),
    Material: T(mat),
    Color: C3(color),
    Transparency: F(opts.transparency || 0),
    Reflectance: F(opts.reflectance || 0),
    Anchored: B(true),
    CanCollide: B(collide),
    CanTouch: B(opts.touch !== undefined ? opts.touch : collide),
    CastShadow: B(opts.castShadow !== undefined ? opts.castShadow : true),
    TopSurface: T(0), BottomSurface: T(0), FrontSurface: T(0), BackSurface: T(0), LeftSurface: T(0), RightSurface: T(0),
  };
  const node = new Node(opts.class || 'Part', props);
  const parent = opts.parent || current();
  parent.add(node);
  partCount++;
  return node;
}

// Axis-aligned block with centre x,y,z.
function P(sx, sy, sz, x, y, z, opts = {}) {
  const frame = R.cf(x, y, z, opts.r || IDENT);
  return addPart(sx, sy, sz, frame, opts);
}
// Block/part with explicit CFrame (and optional explicit size override).
function PC(sx, sy, sz, frame, opts = {}) {
  return addPart(sx, sy, sz, frame, opts);
}
// Vertical cylinder (axis along Y), diameter dia, height h.
function CY(x, y, z, dia, h, opts = {}) {
  return addPart(h, dia, dia, R.cf(x, y, z, opts.r ? R.mm(rotZ(Math.PI / 2), opts.r) : rotZ(Math.PI / 2)), Object.assign({ shape: SHAPE.Cylinder }, opts));
}
// Cylinder whose axis runs along Z (for rosettes / discs on walls).
function DISC_Z(x, y, z, dia, thick, opts = {}) {
  return addPart(thick, dia, dia, R.cf(x, y, z, opts.r ? R.mm(rotY(Math.PI / 2), opts.r) : rotY(Math.PI / 2)), Object.assign({ shape: SHAPE.Cylinder }, opts));
}
// Cylinder between two points (axis along local X).
function TUBE(p1, p2, dia, opts = {}) {
  const mid = midpoint(p1, p2);
  const len = vdist(p1, p2);
  if (len < 1e-4) return null;
  const m = alignX(p1, p2, opts.hint || [0, 1, 0]);
  return addPart(len, dia, dia, R.cf(mid[0], mid[1], mid[2], m), Object.assign({ shape: SHAPE.Cylinder }, opts));
}
// Block running from p1 to p2; local Z is the long axis. tx/ty are cross-section.
function BEAM(p1, p2, tx, ty, opts = {}) {
  const mid = midpoint(p1, p2);
  const len = vdist(p1, p2);
  if (len < 1e-4) return null;
  const m = alignZ(p1, p2, opts.upHint || [0, 1, 0]);
  return addPart(tx, ty, len, R.cf(mid[0], mid[1], mid[2], m), opts);
}
// Ball / ellipsoid (shape Ball scales to an ellipsoid).
function BALL(x, y, z, sx, sy, sz, opts = {}) {
  return addPart(sx, sy, sz, R.cf(x, y, z, opts.r || IDENT), Object.assign({ shape: SHAPE.Ball }, opts));
}
// Ellipsoid along p1 -> p2 (local X length, local Y thickness, local Z width).
function LEAF(p1, p2, width, thick, opts = {}) {
  const mid = midpoint(p1, p2);
  const len = vdist(p1, p2);
  if (len < 1e-4) return null;
  const m = alignX(p1, p2, opts.hint || [0, 1, 0]);
  return addPart(len, thick, width, R.cf(mid[0], mid[1], mid[2], m), Object.assign({ shape: SHAPE.Ball }, opts));
}

function NEON(sx, sy, sz, x, y, z, color, opts = {}) {
  return P(sx, sy, sz, x, y, z, Object.assign({ mat: 'Neon', color, collide: false, touch: false, castShadow: false, reflectance: 0 }, opts));
}
function NEON_BEAM(p1, p2, thick, color, opts = {}) {
  return BEAM(p1, p2, thick, thick, Object.assign({ mat: 'Neon', color, collide: false, touch: false, castShadow: false }, opts));
}
function sphereGlow(x, y, z, dia, color, opts = {}) {
  return BALL(x, y, z, dia, dia, dia, Object.assign({ mat: 'Neon', color, collide: false, touch: false, castShadow: false }, opts));
}

// ---------------------------------------------------------------------------
// Lights, fire and signs attached to parts
// ---------------------------------------------------------------------------
function addPointLight(partNode, opts = {}) {
  lightCount++;
  const props = {
    Name: S(opts.name || 'Light'),
    Brightness: F(opts.brightness === undefined ? 1.6 : opts.brightness),
    Color: C3(opts.color || COL.neonWarm),
    Range: F(opts.range === undefined ? 24 : opts.range),
    Shadows: B(!!opts.shadows),
    Enabled: B(true),
  };
  partNode.add(new Node('PointLight', props));
  return partNode;
}
function addSpotLight(partNode, opts = {}) {
  lightCount++;
  const props = {
    Name: S(opts.name || 'SpotLight'),
    Brightness: F(opts.brightness === undefined ? 4 : opts.brightness),
    Color: C3(opts.color || COL.purple),
    Range: F(opts.range === undefined ? 110 : opts.range),
    Angle: F(opts.angle === undefined ? 70 : opts.angle),
    Face: T(opts.face === undefined ? FACE.Bottom : opts.face),
    Shadows: B(!!opts.shadows),
    Enabled: B(true),
  };
  partNode.add(new Node('SpotLight', props));
  return partNode;
}
function addFire(partNode, opts = {}) {
  fireCount++;
  const props = {
    Name: S(opts.name || 'FX_Fire_' + fireCount),
    Enabled: B(true),
    Heat: F(opts.heat === undefined ? 10 : opts.heat),
    Size: F(opts.size === undefined ? 7 : opts.size),
  };
  partNode.add(new Node('Fire', props));
  return partNode;
}

// SurfaceGui + TextLabels on one face of a part.
function addSign(partNode, face, labels, opts = {}) {
  signCount++;
  const cw = opts.canvasW || 1200;
  const ch = opts.canvasH || 400;
  const gui = new Node('SurfaceGui', {
    Name: S(opts.name || 'SignGui'),
    Face: T(face),
    Enabled: B(true),
    AlwaysOnTop: B(false),
    LightInfluence: F(opts.lightInfluence === undefined ? 0 : opts.lightInfluence),
    SizingMode: T(0),
    CanvasSize: V2(cw, ch),
    PixelsPerStud: F(25),
    ZOffset: F(0.06),
    ClipsDescendants: B(true),
  });
  for (const l of labels) {
    const label = new Node('TextLabel', {
      Name: S(l.name || 'Label'),
      BackgroundTransparency: F(1),
      BorderSizePixel: I(0),
      Text: S(l.text),
      Font: T(l.font === undefined ? FONT.Sans : l.font),
      TextColor3: C3(l.color || COL.paleGold),
      TextSize: F(l.size || 64),
      TextScaled: B(l.scaled !== false),
      TextWrapped: B(l.wrapped !== false),
      TextXAlignment: T(l.alignX === undefined ? 2 : l.alignX),
      TextYAlignment: T(l.alignY === undefined ? 1 : l.alignY),
      Size: UD2(l.xs === undefined ? 1 : l.xs, l.xo || 0, l.ys === undefined ? 1 : l.ys, l.yo || 0),
      Position: UD2(l.px || 0, l.x || 0, l.py || 0, l.y || 0),
      AnchorPoint: V2(l.ax || 0, l.ay || 0),
      ZIndex: I(l.zIndex || 1),
      Visible: B(true),
      TextTransparency: F(l.transparency || 0),
      TextStrokeTransparency: F(l.stroke === undefined ? 0.9 : l.stroke),
    });
    gui.add(label);
  }
  partNode.add(gui);
  return gui;
}

// A framed dark sign board facing +Z by default. Returns { board, frameParts }.
function signBoard(x, y, z, w, h, labels, opts = {}) {
  const face = opts.face === undefined ? FACE.Back : opts.face;
  const depth = opts.depth || 1.4;
  const frameColor = opts.frameColor || COL.gold;
  const board = P(w, h, depth, x, y, z, {
    name: opts.name || 'SignBoard', color: opts.bg || COL.ink, mat: opts.bgMat || 'SmoothPlastic', collide: opts.collide !== undefined ? opts.collide : false,
    touch: false, r: opts.r || IDENT,
  });
  addSign(board, face, labels, { canvasW: opts.canvasW || Math.round(w * 28), canvasH: opts.canvasH || Math.round(h * 28), name: (opts.name || 'Sign') + '_Gui' });
  const t = opts.frame || 0.75;
  if (opts.frame !== 0) {
    P(w + t * 2, t, depth + 0.3, x, y + h / 2 + t / 2, z, { color: frameColor, mat: 'Metal', collide: false, touch: false, castShadow: false });
    P(w + t * 2, t, depth + 0.3, x, y - h / 2 - t / 2, z, { color: frameColor, mat: 'Metal', collide: false, touch: false, castShadow: false });
    P(t, h, depth + 0.3, x - w / 2 - t / 2, y, z, { color: frameColor, mat: 'Metal', collide: false, touch: false, castShadow: false });
    P(t, h, depth + 0.3, x + w / 2 + t / 2, y, z, { color: frameColor, mat: 'Metal', collide: false, touch: false, castShadow: false });
  }
  return board;
}

// ---------------------------------------------------------------------------
// Shared architectural pieces
// ---------------------------------------------------------------------------
const FLOOR_Y = 0.6;
const STAGE_Y = 9.0;
const STAGE_FRONT_Z = -126;
const STAGE_BACK_Z = -214;

// Staircase descending toward +Z from a top edge at zTopEdge.
function stairs(cx, zTopEdge, width, steps, totalRise, run, baseY, opts = {}) {
  const rise = totalRise / steps;
  const stepColor = opts.color || [34, 30, 46];
  const railColor = opts.railColor || COL.gold;
  for (let i = 0; i < steps; i++) {
    const topY = baseY + rise * (i + 1);
    const h = topY - baseY;
    const zc = zTopEdge + run * (steps - 1 - i + 0.5);
    P(width, h, run + 0.06, cx, baseY + h / 2, zc, {
      name: 'GrandStep', color: stepColor, mat: opts.mat || 'Slate', collide: true, touch: false, castShadow: true,
    });
    // glowing riser edge
    NEON(width - 2.2, Math.min(0.3, rise * 0.28), 0.26, cx, topY - Math.min(0.45, rise * 0.35), zc + run / 2 + 0.06, opts.led || COL.neonGold, {
      name: i % 2 === 0 ? 'FX_Pulse_Step' : 'StepLED', transparency: 0.05,
    });
  }
  // side balustrades following the slope
  const zFront = zTopEdge + run * steps;
  const zBack = zTopEdge;
  for (const s of [-1, 1]) {
    const rx = cx + s * (width / 2 + 0.1);
    const yLow = baseY + 2.4 + rise;
    const yHigh = baseY + totalRise + 2.4;
    BEAM([rx, yLow, zFront], [rx, yHigh, zBack], 0.6, 0.6, {
      name: 'StairRail', color: railColor, mat: 'Metal', collide: false, touch: false, castShadow: false,
    });
    for (let k = 0; k <= 2; k++) {
      const t = k / 2;
      const zz = zFront + (zBack - zFront) * t;
      const yy = yLow + (yHigh - yLow) * t;
      const stepY = baseY + rise + (totalRise - rise) * t;
      P(0.7, yy - stepY + 0.3, 0.7, rx, (yy + stepY) / 2, zz, {
        name: 'StairRailPost', color: railColor, mat: 'Metal', collide: false, touch: false, castShadow: false,
      });
      if (k === 0) sphereGlow(rx, yy + 0.55, zz, 1.15, COL.neonGold, { name: 'StairRailGlobe' });
      if (k === 2) sphereGlow(rx, yy + 0.55, zz, 1.15, COL.neonGold, { name: 'StairRailGlobe' });
    }
  }
}

function groundLantern(x, z, baseY, opts = {}) {
  const s = opts.scale || 1;
  const y0 = baseY;
  P(2.7 * s, 0.5 * s, 2.7 * s, x, y0 + 0.25 * s, z, { name: 'LanternBase', color: COL.charcoal, mat: 'Slate', castShadow: false });
  CY(x, y0 + 1.25 * s, z, 0.8 * s, 1.6 * s, { name: 'LanternStem', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  const bodyY = y0 + 3.25 * s;
  const glowColor = opts.color || COL.neonWarm;
  const body = P(1.85 * s, 2.3 * s, 1.85 * s, x, bodyY, z, {
    name: 'FX_Pulse_Lantern', color: glowColor, mat: 'Neon', collide: false, touch: false, castShadow: false,
  });
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    P(0.24 * s, 2.55 * s, 0.24 * s, x + dx * 0.97 * s, bodyY, z + dz * 0.97 * s, {
      name: 'LanternCage', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false, touch: false,
    });
  }
  P(2.55 * s, 0.28 * s, 2.55 * s, x, bodyY + 1.25 * s, z, { name: 'LanternCap', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  P(1.7 * s, 0.26 * s, 1.7 * s, x, bodyY + 1.55 * s, z, { name: 'LanternCap', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  sphereGlow(x, bodyY + 2.0 * s, z, 0.7 * s, COL.goldLight, { name: 'LanternFinial' });
  if (opts.light) {
    addPointLight(body, { name: 'FX_LanternLight', brightness: opts.brightness || 1.5, range: opts.range || 24, color: glowColor });
  }
  return bodyY + 2.2 * s;
}

function brazier(x, z, groundY, pedestalH, bowlDia, opts = {}) {
  const yTop = groundY + pedestalH;
  const w = bowlDia;
  if (pedestalH > 0.2) {
    P(w * 0.72, Math.min(1.1, pedestalH * 0.3), w * 0.72, x, groundY + Math.min(1.1, pedestalH * 0.3) / 2, z, {
      name: 'BrazierPlinth', color: COL.charcoal, mat: 'Slate', castShadow: false,
    });
    const shaftH = Math.max(0.4, pedestalH - 1.2);
    const shaftW = w * 0.36;
    P(shaftW, shaftH, shaftW, x, groundY + 0.8 + shaftH / 2 - 0.3, z, {
      name: 'BrazierPedestal', color: opts.pedestalColor || COL.marbleMid, mat: opts.pedestalMat || 'Marble', castShadow: false,
    });
    P(shaftW + 0.5, 0.45, shaftW + 0.5, x, groundY + pedestalH * 0.5, z, {
      name: 'BrazierBand', color: COL.gold, mat: 'Metal', collide: false, castShadow: false,
    });
  }
  CY(x, yTop + 0.2, z, w + 1.0, 0.42, { name: 'BrazierRim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  CY(x, yTop + 0.55, z, w, 0.55, { name: 'BrazierBowl', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  const embers = CY(x, yTop + 0.86, z, w * 0.78, 0.22, { name: 'FX_Pulse_Embers', color: COL.orange, mat: 'Neon', collide: false, castShadow: false, touch: false });
  if (opts.light) addPointLight(embers, { name: 'FX_FireLight', brightness: opts.brightness || 2.6, range: opts.range || 42, color: COL.neonWarm });
  if (!opts.noFire) {
    const core = BALL(x, yTop + 1.65, z, 0.75, 0.75, 0.75, {
      name: 'FlameCore', color: COL.orange, mat: 'Neon', collide: false, touch: false, castShadow: false, transparency: 0.35,
    });
    addFire(core, { size: opts.fireSize || 7, heat: 10 });
  }
  return yTop + 1;
}

function palm(x, z, baseY, height, seed, opts = {}) {
  const rng = seeded(seed * 7919 + 13);
  const segments = 6;
  const leanX = (rng() - 0.5) * height * 0.34 + (opts.leanX || 0);
  const leanZ = (rng() - 0.5) * height * 0.34 + (opts.leanZ || 0);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    pts.push([x + leanX * Math.pow(t, 1.7), baseY + height * t, z + leanZ * Math.pow(t, 1.7)]);
  }
  for (let i = 0; i < segments; i++) {
    const d0 = 2.5 - (i / segments) * 1.15;
    TUBE(pts[i], pts[i + 1], d0, {
      name: 'PalmTrunk', color: i % 2 === 0 ? COL.trunk : COL.trunkDark, mat: 'Wood', collide: true, touch: false, castShadow: false,
    });
  }
  const top = pts[segments];
  // crown knot + coconuts
  sphereGlow(top[0], top[1], top[2], 3.2, COL.trunkDark, { mat: 'Wood', name: 'PalmCrown', collide: false, touch: false, castShadow: false, transparency: 0 });
  const coconuts = 2 + Math.floor(rng() * 2);
  for (let c = 0; c < coconuts; c++) {
    const a = rng() * Math.PI * 2;
    BALL(top[0] + Math.cos(a) * 2.0, top[1] - 1.0 - rng() * 0.8, top[2] + Math.sin(a) * 2.0, 2.0, 2.0, 2.0, {
      name: 'Coconut', color: COL.coconut, mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false,
    });
  }
  const fronds = 8 + Math.floor(rng() * 2);
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const dir = [Math.cos(a), Math.sin(a)];
    let pitch = 0.28 + rng() * 0.34;
    let p = [top[0] + dir[0] * 0.8, top[1] + 0.5, top[2] + dir[1] * 0.8];
    const leafTotal = 11.5 + rng() * 4.5;
    const segs = 4;
    for (let k = 0; k < segs; k++) {
      const segLen = leafTotal / segs;
      const drop = pitch - k * 0.34;
      const np = [
        p[0] + dir[0] * Math.cos(drop) * segLen,
        p[1] + Math.sin(drop) * segLen,
        p[2] + dir[1] * Math.cos(drop) * segLen,
      ];
      const w0 = 3.5 - k * 0.62;
      const color = k === 0 ? COL.leafDark : (k >= 3 ? COL.leafLight : (f % 2 === 0 ? COL.leaf : COL.grass));
      LEAF(p, np, w0, 0.78 - k * 0.09, {
        name: 'PalmFrond', color, mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false,
      });
      p = np;
    }
  }
}

function planterBox(x, z, baseY, opts = {}) {
  const w = opts.w || 11, d = opts.d || 4.4, h = opts.h || 2.1;
  const rng = seeded((opts.seed || 1) * 104729 + 7);
  P(w, h, d, x, baseY + h / 2, z, { name: 'PlanterBox', color: COL.charcoal, mat: 'Slate', collide: true, castShadow: false });
  P(w + 0.5, 0.3, d + 0.5, x, baseY + h, z, { name: 'PlanterTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false, touch: false });
  P(w - 1.2, 0.22, d - 1.2, x, baseY + h + 0.2, z, { name: 'PlanterSoil', color: COL.trunkDark, mat: 'Ground' in MAT ? 'Ground' : 'Slate', collide: false, castShadow: false, touch: false });
  const bushes = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < bushes; i++) {
    const bx = x + (rng() - 0.5) * (w - 3);
    const bz = z + (rng() - 0.5) * (d - 2.4);
    const s = 2.4 + rng() * 2.2;
    BALL(bx, baseY + h + 1.1 + rng() * 0.9, bz, s * 1.15, s, s * 1.05, {
      name: 'PlanterBush', color: i % 3 === 0 ? COL.leafLight : (i % 2 === 0 ? COL.grass : COL.leafDark), mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false,
    });
    // flowers
    const fl = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < fl; k++) {
      const fc = [COL.pink, COL.yellow, COL.magenta, COL.warmWhite][Math.floor(rng() * 4)];
      const fs = 0.65 + rng() * 0.45;
      sphereGlow(bx + (rng() - 0.5) * s, baseY + h + 2.0 + rng() * 1.1, bz + (rng() - 0.5) * s * 0.8, fs, fc, {
        name: 'PlanterFlower', mat: 'SmoothPlastic', transparency: 0, castShadow: false, collide: false, touch: false,
      });
    }
  }
}

function rockCluster(x, z, baseY, scale, seed) {
  const rng = seeded(seed * 31337 + 5);
  const n = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < n; i++) {
    const s = (3.5 + rng() * 5.5) * scale * (i === 0 ? 1.45 : 1);
    const px = x + (rng() - 0.5) * 9 * scale;
    const pz = z + (rng() - 0.5) * 8 * scale;
    BALL(px, baseY + s * 0.28, pz, s * 1.15, s * 0.72, s, {
      name: 'BeachRock', color: i % 2 === 0 ? COL.rock : COL.rockDark, mat: 'Granite', collide: true, touch: false, castShadow: false,
      r: rotX((rng() - 0.5) * 0.5, (rng() - 0.5) * 1.4, (rng() - 0.5) * 0.5),
    });
  }
}

// Festival crowd-control barrier between two points at floor level (baseY = top floor).
function crowdBarrier(x1, z1, x2, z2, baseY, opts = {}) {
  const h = opts.height || 4.3;
  const topCol = opts.topColor || COL.goldLight;
  const a = [x1, baseY, z1];
  const b = [x2, baseY, z2];
  const len = vdist(a, b);
  const mid = midpoint(a, b);
  // posts
  for (const p of [a, b]) {
    CY(p[0], baseY + h / 2, p[2], 0.58, h, { name: 'BarrierPost', color: COL.gold, mat: 'Metal', collide: false, castShadow: false, touch: false });
    sphereGlow(p[0], baseY + h + 0.28, p[2], 0.8, COL.goldLight, { name: 'BarrierFinial', mat: 'Metal', transparency: 0, castShadow: false });
    P(1.5, 0.28, 1.5, p[0], baseY + 0.14, p[2], { name: 'BarrierFoot', color: COL.steelDark, mat: 'Metal', collide: false, castShadow: false });
  }
  // silver rails
  BEAM([x1, baseY + h - 0.25, z1], [x2, baseY + h - 0.25, z2], 0.42, 0.42, { name: 'BarrierTopRail', color: topCol, mat: 'Metal', collide: false, touch: false, castShadow: false });
  BEAM([x1, baseY + 0.55, z1], [x2, baseY + 0.55, z2], 0.32, 0.32, { name: 'BarrierBottomRail', color: COL.steel, mat: 'Metal', collide: false, touch: false, castShadow: false });
  const bars = Math.max(2, Math.round(len / 1.45));
  for (let i = 1; i < bars; i++) {
    const t = i / bars;
    const bx = x1 + (x2 - x1) * t;
    const bz = z1 + (z2 - z1) * t;
    P(0.18, h - 1.0, 0.18, bx, baseY + h / 2 + 0.15, bz, { name: 'BarrierBar', color: COL.steel, mat: 'Metal', collide: false, touch: false, castShadow: false });
  }
  // solid invisible blocker so players cannot slip through the rails
  BEAM([x1, baseY + h / 2, z1], [x2, baseY + h / 2, z2], 0.55, h, {
    name: 'BarrierCollider', transparency: 1, color: COL.white, mat: 'SmoothPlastic', collide: opts.collide !== false, touch: false, castShadow: false,
  });
  return { length: len, mid };
}

// Premium perimeter fence: stone base, iron bars, gold rails and lantern pillars.
function fencePillar(x, z, baseY, opts = {}) {
  P(3.7, 0.8, 3.7, x, baseY + 0.4, z, { name: 'FencePillarFoot', color: COL.charcoal, mat: 'Slate', castShadow: false });
  P(2.9, 7.4, 2.9, x, baseY + 4.5, z, { name: 'FencePillarBody', color: [38, 36, 52], mat: 'Granite', castShadow: false });
  P(3.25, 0.35, 3.25, x, baseY + 1.55, z, { name: 'FencePillarBand', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  P(3.25, 0.35, 3.25, x, baseY + 7.55, z, { name: 'FencePillarBand', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  P(3.6, 0.45, 3.6, x, baseY + 8.45, z, { name: 'FencePillarCap', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  P(2.3, 0.35, 2.3, x, baseY + 8.85, z, { name: 'FencePillarCap', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  const glow = P(1.45, 1.85, 1.45, x, baseY + 9.95, z, {
    name: 'FX_Pulse_FenceLantern', color: COL.neonWarm, mat: 'Neon', collide: false, touch: false, castShadow: false,
  });
  for (const dx of [-0.78, 0.78]) for (const dz of [-0.78, 0.78]) {
    P(0.16, 2.0, 0.16, x + dx, baseY + 9.95, z + dz, { name: 'FenceLanternCage', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
  }
  P(2.05, 0.3, 2.05, x, baseY + 11.0, z, { name: 'FenceLanternRoof', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
  sphereGlow(x, baseY + 11.55, z, 0.78, COL.goldLight, { name: 'FenceLanternFinial' });
  if (opts.light) {
    addPointLight(glow, { name: 'FX_LanternLight', brightness: 1.25, range: 26, color: COL.neonWarm });
  }
}

function fenceSpan(x1, z1, x2, z2, baseY) {
  const top = baseY + 6.1;
  BEAM([x1, baseY + 0.8, z1], [x2, baseY + 0.8, z2], 1.5, 1.6, { name: 'FenceBase', color: COL.charcoal, mat: 'Concrete', collide: false, touch: false, castShadow: false });
  BEAM([x1, baseY + 1.72, z1], [x2, baseY + 1.72, z2], 1.72, 0.24, { name: 'FenceBaseTrim', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
  BEAM([x1, top, z1], [x2, top, z2], 0.5, 0.5, { name: 'FenceTopRail', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
  BEAM([x1, baseY + 2.0, z1], [x2, baseY + 2.0, z2], 0.28, 0.28, { name: 'FenceLowRail', color: COL.iron, mat: 'Metal', collide: false, touch: false, castShadow: false });
  const len = Math.hypot(x2 - x1, z2 - z1);
  const bars = Math.max(1, Math.round(len / 2.7));
  for (let i = 1; i < bars; i++) {
    const t = i / bars;
    const bx = x1 + (x2 - x1) * t;
    const bz = z1 + (z2 - z1) * t;
    P(0.24, 4.05, 0.24, bx, baseY + 4.0, bz, { name: 'FenceBar', color: COL.iron, mat: 'Metal', collide: false, touch: false, castShadow: false });
    sphereGlow(bx, baseY + 6.42, bz, 0.42, COL.goldLight, { name: 'FenceBarTip', mat: 'Metal', transparency: 0, castShadow: false });
  }
  BEAM([x1, baseY + 3.35, z1], [x2, baseY + 3.35, z2], 0.85, 6.7, {
    name: 'FenceCollider', transparency: 1, color: COL.white, mat: 'SmoothPlastic', collide: true, touch: false, castShadow: false,
  });
}

// Fence line split into spans with lantern pillars; returns nothing, places everything.
function fenceRun(x1, z1, x2, z2, baseY, opts = {}) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const spans = Math.max(1, Math.round(len / (opts.spacing || 34)));
  const lightEvery = opts.lightEvery === undefined ? 2 : opts.lightEvery;
  let lightIdx = opts.lightOffset || 0;
  for (let i = 0; i < spans; i++) {
    const t0 = i / spans, t1 = (i + 1) / spans;
    const ax = x1 + (x2 - x1) * t0, az = z1 + (z2 - z1) * t0;
    const bx = x1 + (x2 - x1) * t1, bz = z1 + (z2 - z1) * t1;
    fenceSpan(ax, az, bx, bz, baseY);
    fencePillar(ax, az, baseY, { light: lightEvery > 0 && lightIdx % lightEvery === 0 });
    lightIdx++;
    if (i === spans - 1) fencePillar(bx, bz, baseY, { light: lightEvery > 0 && lightIdx % lightEvery === 0 });
  }
}

// Classical marble + gold column. Returns the top Y.
function column(x, z, baseY, height, dia, opts = {}) {
  const top = baseY + height;
  const shaftMat = opts.mat || 'Marble';
  const shaftColor = opts.color || COL.marble;
  // stepped plinth
  P(dia * 1.75, 3.2, dia * 1.75, x, baseY + 1.6, z, { name: 'ColumnPlinth', color: COL.charcoal, mat: 'Marble', castShadow: true });
  P(dia * 1.9, 0.45, dia * 1.9, x, baseY + 3.25, z, { name: 'ColumnPlinthTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  // torus base rings
  CY(x, baseY + 4.25, z, dia * 1.42, 1.55, { name: 'ColumnBaseLower', color: COL.goldDeep, mat: 'Metal' });
  CY(x, baseY + 5.35, z, dia * 1.22, 0.75, { name: 'ColumnBaseUpper', color: COL.gold, mat: 'Metal' });
  // shaft
  const shaftBottom = baseY + 5.75;
  const shaftH = height - 11.5;
  const shaftCenter = shaftBottom + shaftH / 2;
  CY(x, shaftCenter, z, dia, shaftH, { name: 'ColumnShaft', color: shaftColor, mat: shaftMat });
  // front fluting grooves (three slim shadow lines) for sculpted depth
  for (const th of [-0.58, 0, 0.58]) {
    const off = Math.sin(th) * (dia / 2 + 0.02);
    const zOff = Math.cos(th) * (dia / 2 - 0.08);
    P(dia * 0.075, shaftH - 1.6, 0.2, x + off, shaftCenter, z + zOff, {
      name: 'ColumnFlute', color: COL.marbleShade, mat: 'Marble', collide: false, touch: false, castShadow: false,
    });
  }
  // gold bands
  CY(x, shaftBottom + shaftH * 0.38, z, dia + 0.26, 0.72, { name: 'ColumnBand', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  CY(x, shaftBottom + shaftH * 0.72, z, dia + 0.26, 0.72, { name: 'ColumnBand', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  // capital
  CY(x, top - 5.2, z, dia * 1.28, 1.15, { name: 'ColumnCapitalNeck', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  CY(x, top - 3.75, z, dia * 1.62, 1.65, { name: 'ColumnCapitalEchinus', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  P(dia * 1.82, 1.85, dia * 1.82, x, top - 1.0, z, { name: 'ColumnAbacus', color: COL.marble, mat: 'Marble', collide: false, castShadow: false });
  P(dia * 1.9, 0.32, dia * 1.9, x, top - 0.16, z, { name: 'ColumnAbacusTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  // corner volutes
  for (const s of [-1, 1]) {
    sphereGlow(x + s * dia * 0.78, top - 2.9, z + dia * 0.56, dia * 0.62, COL.gold, { mat: 'Metal', transparency: 0, castShadow: false, name: 'ColumnVolute' });
  }
  return top;
}

// Box-truss beam along X between x1 and x2, with its lower chord at yLow.
function trussBeamX(x1, x2, yLow, z, height, depth, opts = {}) {
  const color = opts.color || [66, 68, 88];
  const mat = 'Metal';
  const len = Math.abs(x2 - x1);
  const xa = Math.min(x1, x2), xb = Math.max(x1, x2);
  const yy0 = yLow, yy1 = yLow + height;
  const zf = z + depth / 2, zb = z - depth / 2;
  // four chords
  P(len, 0.55, 0.55, (xa + xb) / 2, yy0, zf, { name: 'TrussChord', color, mat, collide: false, touch: false, castShadow: false });
  P(len, 0.55, 0.55, (xa + xb) / 2, yy0, zb, { name: 'TrussChord', color, mat, collide: false, touch: false, castShadow: false });
  P(len, 0.55, 0.55, (xa + xb) / 2, yy1, zf, { name: 'TrussChord', color, mat, collide: false, touch: false, castShadow: false });
  P(len, 0.55, 0.55, (xa + xb) / 2, yy1, zb, { name: 'TrussChord', color, mat, collide: false, touch: false, castShadow: false });
  const bays = Math.max(2, Math.round(len / (opts.bay || 11)));
  for (let i = 0; i <= bays; i++) {
    const x = xa + (len * i) / bays;
    for (const zz of [zf, zb]) {
      P(0.42, height, 0.42, x, (yy0 + yy1) / 2, zz, { name: 'TrussPost', color, mat, collide: false, touch: false, castShadow: false });
    }
    P(0.42, 0.42, depth, x, yy0, z, { name: 'TrussTie', color, mat, collide: false, touch: false, castShadow: false });
    P(0.42, 0.42, depth, x, yy1, z, { name: 'TrussTie', color, mat, collide: false, touch: false, castShadow: false });
    if (i < bays) {
      const xn = xa + (len * (i + 1)) / bays;
      const up = i % 2 === 0;
      for (const zz of [zf, zb]) {
        BEAM([x, up ? yy0 : yy1, zz], [xn, up ? yy1 : yy0, zz], 0.36, 0.36, { name: 'TrussDiagonal', color, mat, collide: false, touch: false, castShadow: false });
      }
    }
  }
}

// Vertical box-truss tower, square cross-section.
function trussTower(x, z, yBottom, yTop, opts = {}) {
  const color = opts.color || [66, 68, 88];
  const mat = 'Metal';
  const h = yTop - yBottom;
  const half = (opts.width || 4.2) / 2;
  const yc = (yBottom + yTop) / 2;
  for (const dx of [-half, half]) for (const dz of [-half, half]) {
    P(0.58, h, 0.58, x + dx, yc, z + dz, { name: 'TrussChord', color, mat, collide: false, touch: false, castShadow: false });
  }
  const bays = Math.max(2, Math.round(h / (opts.bay || 12)));
  for (let i = 0; i <= bays; i++) {
    const y = yBottom + (h * i) / bays;
    for (const s of [-1, 1]) {
      P(half * 2, 0.42, 0.42, x, y, z + s * half, { name: 'TrussFrame', color, mat, collide: false, touch: false, castShadow: false });
      P(0.42, 0.42, half * 2, x + s * half, y, z, { name: 'TrussFrame', color, mat, collide: false, touch: false, castShadow: false });
    }
    if (i < bays) {
      const yn = yBottom + (h * (i + 1)) / bays;
      const up = i % 2 === 0;
      for (const s of [-1, 1]) {
        BEAM([x - half, up ? y : yn, z + s * half], [x + half, up ? yn : y, z + s * half], 0.34, 0.34, { name: 'TrussBrace', color, mat, collide: false, touch: false, castShadow: false });
        BEAM([x + s * half, up ? y : yn, z - half], [x + s * half, up ? yn : y, z + half], 0.34, 0.34, { name: 'TrussBrace', color, mat, collide: false, touch: false, castShadow: false });
      }
    }
  }
}

function buildStageFire() {
  withModel('Stage_Fire_Braziers', () => {
    // grand corner fire bowls framing the stage
    for (const s of [-1, 1]) {
      brazier(s * 142.5, -121.0, 0.0, 8.4, 6.2, { light: true, fireSize: 8, range: 46, pedestalColor: COL.charcoal, pedestalMat: 'Marble' });
      brazier(s * 94, -130.6, STAGE_Y, 4.2, 4.6, { light: true, fireSize: 6.5, range: 34, brightness: 2.0, pedestalColor: COL.goldDeep, pedestalMat: 'Metal' });
      brazier(s * 127, -130.4, STAGE_Y, 3.4, 3.8, { fireSize: 6, pedestalColor: COL.goldDeep, pedestalMat: 'Metal' });
      // torches marking the stair approaches
      brazier(s * 87.0, -102.5, FLOOR_Y, 4.8, 3.4, { fireSize: 6, pedestalColor: COL.charcoal, pedestalMat: 'Marble' });
      brazier(s * 21.6, -31.0, FLOOR_Y, 5.2, 3.4, { light: s > 0, fireSize: 6, range: 32, pedestalColor: COL.charcoal, pedestalMat: 'Marble' });
    }
  });
}

// ---------------------------------------------------------------------------
// Lighting and atmosphere
// ---------------------------------------------------------------------------
function buildLighting() {
  const lighting = new Node('Lighting', {
    Name: S('Lighting'),
    ClockTime: F(0.2),
    GeographicLatitude: F(16),
    Brightness: F(2.4),
    Technology: T(4),
    ExposureCompensation: F(0.25),
    Ambient: C3([76, 68, 112]),
    OutdoorAmbient: C3([92, 82, 138]),
    ColorShift_Top: C3([34, 26, 74]),
    ColorShift_Bottom: C3([18, 14, 42]),
    FogColor: C3([28, 24, 58]),
    FogStart: F(520),
    FogEnd: F(1700),
    GlobalShadows: B(true),
    EnvironmentDiffuseScale: F(0.45),
    EnvironmentSpecularScale: F(0.85),
    ShadowSoftness: F(0.32),
  });
  lighting.add(new Node('Atmosphere', {
    Name: S('NightHaze'), Density: F(0.3), Offset: F(0.12), Color: C3([96, 84, 158]), Decay: C3([72, 58, 118]), Glare: F(0.22), Haze: F(1.5),
  }));
  lighting.add(new Node('BloomEffect', {
    Name: S('NeonBloom'), Intensity: F(1.05), Size: F(30), Threshold: F(0.88), Enabled: B(true),
  }));
  lighting.add(new Node('ColorCorrectionEffect', {
    Name: S('NightGrade'), Brightness: F(0.04), Contrast: F(0.14), Saturation: F(0.18), TintColor: C3([255, 242, 255]), Enabled: B(true),
  }));
  lighting.add(new Node('SunRaysEffect', {
    Name: S('NightRays'), Intensity: F(0.05), Spread: F(0.85), Enabled: B(true),
  }));
  root.add(lighting);
}

// ---------------------------------------------------------------------------
// Environment: sand peninsula, sea, moon, foam and the horizon
// ---------------------------------------------------------------------------
function buildEnvironment() {
  withModel('Environment_Beach_Ocean', () => {
    // sand peninsula
    P(760, 6.2, 660, 0, -3.1, 0, { name: 'BeachSand', color: COL.sand, mat: 'Sand', collide: true, castShadow: false });
    // gentle dry/wet sand bands near the waterline
    P(760, 0.12, 14, 0, 0.06, -291, { name: 'WetSand', color: COL.sandWet, mat: 'Sand', collide: false, touch: false, castShadow: false });
    P(14, 0.12, 628, -373, 0.06, 2, { name: 'WetSand', color: COL.sandWet, mat: 'Sand', collide: false, touch: false, castShadow: false });
    P(14, 0.12, 628, 373, 0.06, 2, { name: 'WetSand', color: COL.sandWet, mat: 'Sand', collide: false, touch: false, castShadow: false });
    // low sand dunes at the corners
    const dunes = [[-330, -250, 42], [330, -255, 46], [-345, 285, 40], [345, 290, 44], [-300, 150, 30], [305, 140, 32]];
    for (const [dx, dz, ds] of dunes) {
      BALL(dx, -1.2, dz, ds * 2.4, 9, ds * 2.0, { name: 'SandDune', color: COL.sandLight, mat: 'Sand', collide: false, touch: false, castShadow: false });
    }
    // open ocean wrapping the back and both sides of the peninsula
    const waterOpts = { name: 'OceanWater', color: COL.water, mat: 'Glass', transparency: 0.22, reflectance: 0.5, collide: false, touch: false, castShadow: false };
    P(2600, 1.4, 760, 0, -3.1, -680, waterOpts);
    P(920, 1.4, 760, -840, -3.1, 50, waterOpts);
    P(920, 1.4, 760, 840, -3.1, 50, waterOpts);
    P(2600, 1.4, 520, 0, -3.1, 590, waterOpts);
    // shoreline foam
    for (let i = 0; i < 4; i++) {
      P(740 - i * 60, 0.08, 0.9 + i * 0.3, 0, -2.36 + i * 0.02, -301 - i * 2.8, {
        name: 'ShoreFoam', color: COL.foam, mat: 'SmoothPlastic', transparency: 0.55 + i * 0.09, collide: false, touch: false, castShadow: false,
      });
      P(0.9 + i * 0.3, 0.08, 610 - i * 40, -381 - i * 2.8, -2.36 + i * 0.02, 10, { name: 'ShoreFoam', color: COL.foam, mat: 'SmoothPlastic', transparency: 0.6 + i * 0.08, collide: false, touch: false, castShadow: false });
      P(0.9 + i * 0.3, 0.08, 610 - i * 40, 381 + i * 2.8, -2.36 + i * 0.02, 10, { name: 'ShoreFoam', color: COL.foam, mat: 'SmoothPlastic', transparency: 0.6 + i * 0.08, collide: false, touch: false, castShadow: false });
    }
    // scattered wave glints
    const wr = seeded(4242);
    for (let i = 0; i < 26; i++) {
      const wx = -360 + wr() * 1160;
      const wz = -318 - wr() * 280;
      if (wx > 120 && wx < 430 && wz > -540) continue;
      const wl = 5 + wr() * 16;
      NEON(wl, 0.05, 0.42 + wr() * 0.3, wx, -2.32, wz, [150, 190, 255], { name: 'WaveGlint', transparency: 0.55 + wr() * 0.25 });
    }
    // moon + halo
    const moonX = 262, moonY = 346, moonZ = -760;
    sphereGlow(moonX, moonY, moonZ, 56, [236, 238, 255], { name: 'Moon', transparency: 0.02 });
    sphereGlow(moonX, moonY, moonZ, 88, [150, 168, 255], { name: 'MoonHalo', transparency: 0.82 });
    sphereGlow(moonX, moonY, moonZ, 124, [110, 124, 255], { name: 'MoonHaloOuter', transparency: 0.91 });
    // soft craters / maria on the moon face
    BALL(moonX - 12, moonY + 10, moonZ + 20, 12, 10, 4, { name: 'MoonMare', color: [198, 204, 238], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    BALL(moonX + 9, moonY - 8, moonZ + 21, 8, 7, 3, { name: 'MoonMare', color: [200, 204, 236], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    BALL(moonX + 12, moonY + 17, moonZ + 17, 6, 5, 3, { name: 'MoonMare', color: [202, 206, 240], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    // moon glitter path on the sea
    const mr = seeded(909);
    for (let i = 0; i < 22; i++) {
      const t = i / 21;
      const gz = -308 - t * 300;
      const spread = 7 + t * 34;
      const gx = 262 + (mr() - 0.5) * spread * 2 - t * 18;
      const gw = 5 + t * 15 + mr() * 10;
      const gp = P(gw, 0.07, 2.0 + t * 2.5 + mr() * 2.4, gx, -2.315, gz, {
        name: 'MoonReflection', color: [204, 218, 255], mat: 'Neon', transparency: 0.45 + mr() * 0.35, collide: false, touch: false, castShadow: false,
      });
      if (i < 5) addPointLight(gp, { name: 'MoonGlintLight', brightness: 0.7, range: 26, color: [160, 180, 255] });
    }
    // distant island silhouettes with a handful of warm lights
    BALL(-560, -10, -770, 330, 32, 90, { name: 'DistantIsland', color: [14, 20, 40], mat: 'Slate', collide: false, touch: false, castShadow: false });
    BALL(-430, -8, -780, 170, 24, 70, { name: 'DistantIsland', color: [12, 18, 36], mat: 'Slate', collide: false, touch: false, castShadow: false });
    BALL(610, -14, -840, 270, 24, 78, { name: 'DistantIsland', color: [12, 18, 38], mat: 'Slate', collide: false, touch: false, castShadow: false });
    for (let i = 0; i < 5; i++) {
      sphereGlow(-610 + i * 26, 4 + (i % 2) * 3, -735, 1.5, COL.neonWarm, { name: 'IslandLight', transparency: 0.3 });
    }
  });
}

// ---------------------------------------------------------------------------
// Plaza, LED dance floor, promenade and crowd barriers
// ---------------------------------------------------------------------------
const DANCE = { cols: 8, rows: 8, tileW: 14, tileD: 11.5, gap: 1.2, cx: 0, cz: 32 };

function buildPlaza() {
  withModel('Plaza_DanceFloor_Promenade', () => {
    // main plaza slab, top at y = 0.6
    P(324, 1.2, 224, 0, 0, -14, { name: 'PlazaFloor', color: [30, 28, 44], mat: 'Slate', collide: true, touch: false });
    // subtle alternating large paving panels
    for (let ix = 0; ix < 6; ix++) for (let iz = 0; iz < 4; iz++) {
      if (ix >= 2 && ix <= 3 && iz >= 1 && iz <= 2) continue;
      P(46, 0.08, 46, -132 + ix * 53, 0.62, -105 + iz * 54, {
        name: 'PlazaPanel', color: (ix + iz) % 2 === 0 ? [36, 33, 52] : [27, 25, 40], mat: 'Slate', collide: false, touch: false, castShadow: false,
      });
    }
    // gold + violet perimeter inlay around the plaza
    for (const s of [-1, 1]) {
      P(2.0, 0.1, 218, s * 158.5, 0.64, -14, { name: 'PlazaGoldInlay', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
      NEON(0.55, 0.07, 196, s * 155.6, 0.67, -14, COL.purple, { name: 'FX_Pulse_PlazaLine', transparency: 0.2 });
      P(316, 0.1, 2.0, 0, 0.64, s * 92.8 - 0.8, { name: 'PlazaGoldInlay', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
      NEON(286, 0.07, 0.55, 0, 0.67, s * 89.6 - 0.6, COL.purple, { name: 'FX_Pulse_PlazaLine', transparency: 0.2 });
    }
    // slim gold accents leading from the plaza corners
    for (const s of [-1, 1]) {
      P(54, 0.09, 1.2, s * 119, 0.65, -118, { name: 'PlazaGoldInlay', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
      P(1.2, 0.09, 70, s * 148, 0.65, -84, { name: 'PlazaGoldInlay', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
    }

    // ---- LED dance floor ----
    const { cols, rows, tileW, tileD, gap, cx, cz } = DANCE;
    const totalW = cols * tileW + (cols - 1) * gap;
    const totalD = rows * tileD + (rows - 1) * gap;
    P(totalW + 12, 0.4, totalD + 12, cx, 0.62, cz, { name: 'DanceFloorBed', color: [15, 13, 24], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    // gold frame + violet glow rails around the LED floor
    for (const s of [-1, 1]) {
      P(totalW + 15, 0.38, 1.6, cx, 0.78, cz + s * (totalD / 2 + 6.3), { name: 'DanceFrameGold', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
      P(1.6, 0.38, totalD + 15, cx + s * (totalW / 2 + 6.3), 0.78, cz, { name: 'DanceFrameGold', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
      NEON(totalW + 10, 0.12, 0.45, cx, 0.98, cz + s * (totalD / 2 + 5.1), COL.magenta, { name: 'FX_Pulse_DanceEdge', transparency: 0.15 });
      NEON(0.45, 0.12, totalD + 10, cx + s * (totalW / 2 + 5.1), 0.98, cz, COL.purple, { name: 'FX_Pulse_DanceEdge', transparency: 0.15 });
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = cx - totalW / 2 + tileW / 2 + c * (tileW + gap);
        const z = cz - totalD / 2 + tileD / 2 + r * (tileD + gap);
        const col = (r + c) % 2 === 0 ? [44, 28, 96] : [22, 16, 46];
        P(tileW, 0.2, tileD, x, 0.7, z, {
          name: `DanceTile_${r}_${c}`, color: col, mat: 'SmoothPlastic', reflectance: 0.22, collide: true, touch: false, castShadow: false,
        });
      }
    }
    // central floor medallion (sits over the middle four tiles)
    CY(cx, 0.86, cz, 19.5, 0.26, { name: 'DanceMedallionOuter', color: COL.charcoal, mat: 'Metal', collide: false, touch: false, castShadow: false });
    CY(cx, 0.9, cz, 15.5, 0.24, { name: 'DanceMedallion', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
    CY(cx, 0.94, cz, 12.2, 0.22, { name: 'DanceMedallionInner', color: [24, 16, 46], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const rr = 10.4;
      P(2.2, 0.12, 0.42, cx + Math.cos(a) * rr, 1.06, cz + Math.sin(a) * rr, {
        name: 'DanceMedallionRay', color: COL.neonGold, mat: 'Neon', collide: false, touch: false, castShadow: false, r: rotY(-a + Math.PI / 2),
      });
    }

    // ---- promenade from the entrance gate to the plaza ----
    P(40, 1.2, 150, 0, 0, 171, { name: 'PromenadeSlab', color: [32, 29, 46], mat: 'Slate', collide: true, touch: false });
    P(12, 0.1, 148, 0, 0.62, 171, { name: 'PromenadeRunner', color: [44, 30, 74], mat: 'Slate', collide: false, touch: false, castShadow: false });
    for (const s of [-1, 1]) {
      P(1.3, 0.1, 148, s * 19.4, 0.63, 171, { name: 'PromenadeGoldInlay', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
      NEON(0.42, 0.08, 150, s * 15.2, 0.66, 171, COL.purple, { name: 'FX_Pulse_PromenadeLine', transparency: 0.25 });
    }
    for (let i = 0; i < 7; i++) {
      P(3.0, 0.08, 3.0, 0, 0.66, 112 + i * 20, { name: 'PromenadeGoldDiamond', color: COL.goldLight, mat: 'Metal', collide: false, touch: false, castShadow: false, r: rotY(Math.PI / 4) });
    }
    // short connector paths to the side terraces, bar and chill garden
    for (const s of [-1, 1]) {
      P(62, 1.2, 38, s * 173, 0.02, 137, { name: 'TerracePath', color: [34, 31, 48], mat: 'Slate', collide: true, touch: false });
      for (const dz of [-16.6, 16.6]) {
        P(58, 0.08, 0.6, s * 173, 0.63, 137 + dz, { name: 'PathGoldInlay', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
      }
      NEON(0.4, 0.07, 32, s * 148.8, 0.66, 137, COL.purple, { name: 'FX_Pulse_PathLine', transparency: 0.25 });
      NEON(0.4, 0.07, 32, s * 197.2, 0.66, 137, COL.purple, { name: 'FX_Pulse_PathLine', transparency: 0.25 });
    }

    // ---- ground lanterns around the plaza ----
    const lanterns = [
      [-148, -116, true], [148, -116, true], [-148, 88, true], [148, 88, true],
      [-90, -16, false], [90, -16, false], [-90, 34, false], [90, 34, false], [-90, 82, false], [90, 82, false],
      [-18, 104, false], [18, 104, false],
    ];
    for (const [lx, lz, lit] of lanterns) {
      groundLantern(lx, lz, FLOOR_Y, { light: lit, scale: lit ? 1.2 : 1.05, range: 28, brightness: 1.7 });
    }

    // ---- crowd barriers around the dance floor (with clear entry gaps) ----
    const f = FLOOR_Y + 0.15;
    // stage-front line
    for (const s of [-1, 1]) {
      crowdBarrier(s * 150, -99, s * 90, -99, f);
      crowdBarrier(s * 52, -99, s * 18.5, -99, f);
      // runway flanking barriers
      crowdBarrier(s * 17.5, -98, s * 17.5, -38, f);
      // dance floor stage-side line with central gap for the runway stairs
      crowdBarrier(s * 64, -12, s * 22, -12, f);
    }
    // side barriers, leaving side entrances open
    for (const s of [-1, 1]) {
      crowdBarrier(s * 66.5, -12, s * 66.5, 8, f);
      crowdBarrier(s * 66.5, 26, s * 66.5, 86, f);
      // entrance-side line with central promenade gap
      crowdBarrier(s * 64, 88, s * 22, 88, f);
    }
    // small gate gaps in the side barrier are marked with gold posts
    for (const s of [-1, 1]) {
      for (const zz of [8, 26]) {
        CY(s * 66.5, f + 2.4, zz, 0.72, 4.8, { name: 'EntryPost', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
        sphereGlow(s * 66.5, f + 5.0, zz, 1.1, COL.neonGold, { name: 'EntryPostGlobe' });
      }
    }

    // ---- FOH sound / lighting control booth at the back of the plaza ----
    const fx = 0, fz = 105;
    P(23, 2.2, 11, fx, 1.6, fz, { name: 'FOH_Riser', color: COL.charcoal, mat: 'Slate', collide: true, castShadow: true });
    NEON(21, 0.16, 0.24, fx, 2.78, fz + 5.5, COL.neonGold, { name: 'FOH_RiserLED' });
    NEON(21, 0.16, 0.24, fx, 2.78, fz - 5.5, COL.neonGold, { name: 'FOH_RiserLED' });
    // mixing desk with glowing screen edge
    P(15, 1.5, 3.4, fx, 3.55, fz - 1.8, { name: 'FOH_MixDesk', color: [20, 20, 30], mat: 'SmoothPlastic', collide: true, castShadow: false });
    P(15.4, 0.2, 3.8, fx, 4.35, fz - 1.8, { name: 'FOH_DeskTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    for (let i = 0; i < 3; i++) {
      P(2.8, 0.85, 0.2, fx - 4 + i * 4, 3.95, fz - 0.05, { name: 'FOH_Screen', color: [64, 148, 255], mat: 'Neon', collide: false, castShadow: false, r: rotX(-0.25) });
      for (let k = 0; k < 4; k++) {
        CY(fx - 5.8 + i * 4 + k * 0.8, 4.45, fz - 2.1, 0.34, 0.24, { name: 'FOH_Fader', color: i === 1 && k === 2 ? COL.red : COL.steel, mat: 'Metal', collide: false, castShadow: false });
      }
    }
    // canopy posts and roof
    for (const dx of [-11, 11]) for (const dz of [-5, 5]) {
      P(0.45, 8.0, 0.45, fx + dx, 6.8, fz + dz, { name: 'FOH_CanopyPole', color: COL.steelDark, mat: 'Metal', collide: false, castShadow: false });
    }
    P(25, 0.6, 13, fx, 11.0, fz, { name: 'FOH_Canopy', color: COL.charcoal, mat: 'Fabric', collide: false, castShadow: true });
    P(25.8, 0.28, 13.8, fx, 11.45, fz, { name: 'FOH_CanopyTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    NEON(22, 0.2, 0.24, fx, 10.64, fz + 5.6, COL.purple, { name: 'FOH_CanopyLED' });
    NEON(22, 0.2, 0.24, fx, 10.64, fz - 5.6, COL.magenta, { name: 'FOH_CanopyLED' });
    const fohSign = P(8, 2.2, 0.5, fx, 9.4, fz + 6.75, { name: 'FOH_Sign', color: COL.ink, mat: 'SmoothPlastic', collide: false, castShadow: false });
    addSign(fohSign, FACE.Back, [
      { text: 'FOH', font: FONT.Sans, color: COL.neonGold, xs: 1, ys: 1 },
    ], { canvasW: 480, canvasH: 140 });
    // small booth monitor speakers
    for (const s of [-1, 1]) {
      P(2.6, 3.2, 2.2, fx + s * 15.5, 4.4, fz + 3.6, { name: 'FOH_Monitor', color: [18, 18, 26], mat: 'SmoothPlastic', collide: true, castShadow: false, r: rotX(-0.12) });
      P(2.0, 0.3, 0.2, fx + s * 15.5, 5.3, fz + 4.64, { name: 'FOH_MonitorGrille', color: COL.steelDark, mat: 'Metal', collide: false, castShadow: false });
    }
  });
}

// ---------------------------------------------------------------------------
// Stage: deck, grand stairs, runway / catwalk and front subwoofers
// ---------------------------------------------------------------------------
function subwoofer(x, y, z, opts = {}) {
  const w = opts.w || 15, h = opts.h || 6.4, d = opts.d || 6.4;
  P(w, h, d, x, y, z, { name: 'SubwooferCabinet', color: [16, 15, 23], mat: 'SmoothPlastic', collide: true, castShadow: false });
  P(w + 0.5, 0.42, d + 0.4, x, y + h / 2 - 0.1, z, { name: 'SubwooferTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  P(w - 1.6, h - 1.4, 0.35, x, y, z + d / 2 + 0.05, { name: 'SubwooferGrille', color: [30, 30, 42], mat: 'Metal', collide: false, castShadow: false });
  for (const s of [-1, 1]) {
    DISC_Z(x + s * w * 0.24, y - 0.1, z + d / 2 + 0.28, w * 0.3, 0.42, { name: 'SubwooferRing', color: COL.steelDark, mat: 'Metal', collide: false, castShadow: false });
    DISC_Z(x + s * w * 0.24, y - 0.1, z + d / 2 + 0.5, w * 0.22, 0.36, { name: 'SubwooferCone', color: [8, 8, 14], mat: 'SmoothPlastic', collide: false, castShadow: false });
    sphereGlow(x + s * w * 0.24, y - 0.1, z + d / 2 + 0.74, w * 0.065, COL.gold, { name: 'SubwooferDustCap', mat: 'Metal', transparency: 0 });
  }
}

function buildStageDeck() {
  withModel('Stage_Deck_Stairs_Runway', () => {
    // main deck
    P(300, 8.4, 88, 0, 4.8, -170, { name: 'StageDeck', color: [17, 15, 26], mat: 'Slate', collide: true, touch: false });
    // deep stage front fascia with gold frame and warm LED lip
    P(300, 1.15, 0.9, 0, 8.15, -125.5, { name: 'StageFasciaTop', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    P(300, 0.85, 0.9, 0, 0.95, -125.5, { name: 'StageFasciaBottom', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    NEON(298, 0.32, 0.34, 0, 8.72, -125.05, COL.neonGold, { name: 'FX_Pulse_StageLip' });
    for (const xx of [-20, -49, -88, -101, -139, 20, 49, 88, 101, 139]) {
      P(0.85, 6.5, 0.9, xx, 4.55, -125.35, { name: 'StageFasciaPost', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    }
    for (const xx of [-34.5, -118.5]) {
      P(24, 6.1, 0.8, xx, 4.55, -125.32, { name: 'StageFasciaPanel', color: [28, 22, 42], mat: 'SmoothPlastic', collide: false, castShadow: false });
      P(16, 0.55, 0.3, xx, 5.4, -124.9, { name: 'StageFasciaInlay', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(11, 0.4, 0.3, xx, 4.25, -124.9, { name: 'StageFasciaInlay', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }
    for (const xx of [34.5, 118.5]) {
      P(24, 6.1, 0.8, xx, 4.55, -125.32, { name: 'StageFasciaPanel', color: [28, 22, 42], mat: 'SmoothPlastic', collide: false, castShadow: false });
      P(16, 0.55, 0.3, xx, 5.4, -124.9, { name: 'StageFasciaInlay', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(11, 0.4, 0.3, xx, 4.25, -124.9, { name: 'StageFasciaInlay', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }
    // subwoofer stacks tucked under the deck, flanking the stairs
    for (const s of [-1, 1]) {
      for (const xx of [95, 113, 131]) subwoofer(s * xx, 3.8, -122.4);
    }

    // twin grand staircases up to the deck
    for (const s of [-1, 1]) stairs(s * 68, STAGE_FRONT_Z, 28, 7, 8.4, 2.6, FLOOR_Y, { color: [34, 29, 48] });

    // central runway / catwalk
    P(22, 6.6, 74, 0, 3.9, -89, { name: 'RunwayBody', color: [16, 14, 26], mat: 'Slate', collide: true, touch: false });
    P(20.6, 0.18, 73, 0, 7.2, -89, { name: 'RunwayTop', color: [38, 28, 62], mat: 'SmoothPlastic', collide: true, touch: false, castShadow: false });
    for (const s of [-1, 1]) {
      NEON(0.48, 0.12, 72, s * 10.25, 7.34, -88.5, COL.neonGold, { name: 'FX_Pulse_RunwayEdge' });
      NEON(0.3, 0.1, 62, s * 2.6, 7.32, -92, COL.purple, { name: 'FX_Pulse_RunwayLine', transparency: 0.2 });
      P(0.85, 6.6, 0.85, s * 10.85, 4.0, -88.5, { name: 'RunwayFascia', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }
    // step deck (9.0) down to the runway (7.2)
    P(22, 0.95, 2.4, 0, 7.68, -124.6, { name: 'RunwayTopStep', color: [34, 28, 50], mat: 'Slate', collide: true, touch: false });
    NEON(21, 0.22, 0.22, 0, 8.12, -123.36, COL.neonGold, { name: 'StepLED' });

    // circular thrust platform at the runway end
    CY(0, 3.9, -48, 34, 6.6, { name: 'RunwayPlatform', color: [16, 14, 26], mat: 'Slate', collide: true, touch: false });
    CY(0, 7.22, -48, 31, 0.16, { name: 'RunwayPlatformTop', color: [40, 29, 66], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const rr = 15.5;
      P(3.9, 0.14, 0.55, Math.cos(a) * rr, 7.37, -48 + Math.sin(a) * rr, {
        name: 'PlatformGoldRing', color: i % 2 === 0 ? COL.neonGold : COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false, r: rotY(-a + Math.PI / 2),
      });
    }
    CY(0, 7.38, -48, 9.2, 0.15, { name: 'PlatformMedallion', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
    CY(0, 7.43, -48, 6.4, 0.12, { name: 'PlatformMedallionInner', color: [28, 18, 52], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    // stairs from the platform down to the dance floor (top edge tucked under the disc rim)
    stairs(0, -33.2, 17, 6, 6.6, 2.2, FLOOR_Y, { color: [36, 30, 52] });
  });
}

// ---------------------------------------------------------------------------
// Stage: DJ booth, console and the DJ silhouette
// ---------------------------------------------------------------------------
function buildDjBooth() {
  withModel('Stage_DJ_Booth', () => {
    const cy = STAGE_Y;
    const bz = -152;
    // raised round DJ podium
    CY(0, cy + 1.0, bz, 27, 2.0, { name: 'DJ_Podium', color: [19, 16, 30], mat: 'Slate', collide: true, touch: false });
    CY(0, cy + 2.06, bz, 23.5, 0.16, { name: 'DJ_PodiumTop', color: [42, 28, 72], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      P(3.3, 0.12, 0.42, Math.cos(a) * 12.9, cy + 2.19, bz + Math.sin(a) * 12.9, {
        name: 'DJ_PodiumRing', color: i % 2 === 0 ? COL.neonGold : COL.goldDeep, mat: 'Neon', collide: false, touch: false, castShadow: false, r: rotY(-a + Math.PI / 2), transparency: 0.05,
      });
    }
    stairs(0, bz + 13.5, 13, 3, 2.0, 1.15, cy, { color: [30, 25, 46], led: COL.neonGold });

    // booth front panels: a three-facet bow facing the crowd
    const frontZ = -141.0;
    P(15.5, 4.4, 1.8, 0, cy + 2.2 + 2.2, frontZ, { name: 'DJ_BoothFront', color: [15, 13, 24], mat: 'SmoothPlastic', collide: true, castShadow: false });
    // gold frame around the front panel
    P(16.3, 0.42, 2.1, 0, cy + 6.55, frontZ, { name: 'DJ_BoothTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    P(16.3, 0.42, 2.1, 0, cy + 2.25, frontZ, { name: 'DJ_BoothTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    P(5.0, 3.35, 0.35, 0, cy + 4.4, frontZ + 0.95, { name: 'DJ_BoothBadge', color: [22, 15, 40], mat: 'SmoothPlastic', collide: false, castShadow: false });
    // glowing golden X on the booth front
    for (const s of [-1, 1]) {
      BEAM([s * -4.1, cy + 2.65, frontZ + 1.22], [s * 4.1, cy + 6.15, frontZ + 1.22], 0.95, 0.36, {
        name: 'DJ_BoothX', color: COL.goldLight, mat: 'Neon', collide: false, touch: false, castShadow: false, upHint: [0, 0, 1], transparency: 0.05,
      });
    }
    sphereGlow(0, cy + 4.4, frontZ + 1.35, 1.1, COL.ice, { name: 'DJ_BoothGem' });

    for (const s of [-1, 1]) {
      const ang = s * 0.66;
      const px = Math.sin(ang) * 11.6 * (s > 0 ? 1 : 1);
      const pz = bz + Math.cos(ang) * 11.6;
      const rr = rotY(ang);
      P(6.6, 4.4, 1.5, px, cy + 4.4, pz, { name: 'DJ_BoothSide', color: [15, 13, 24], mat: 'SmoothPlastic', collide: true, castShadow: false, r: rr });
      P(7.0, 0.4, 1.8, px, cy + 6.55, pz, { name: 'DJ_BoothSideTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false, r: rr });
      P(7.0, 0.4, 1.8, px, cy + 2.25, pz, { name: 'DJ_BoothSideTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false, r: rr });
      const lx = Math.sin(ang) * 12.25, lz = bz + Math.cos(ang) * 12.25;
      P(4.4, 0.5, 0.2, lx, cy + 4.45, lz + 0.55 * Math.cos(ang), { name: 'DJ_BoothSideLED', color: COL.purple, mat: 'Neon', collide: false, castShadow: false, r: rr });
    }

    // console desk and gear
    const deskY = cy + 6.75;
    P(21, 0.65, 5.6, 0, deskY, bz + 2.2, { name: 'DJ_Console', color: [22, 19, 34], mat: 'SmoothPlastic', collide: true, castShadow: false });
    P(21.6, 0.24, 6.2, 0, deskY + 0.42, bz + 2.2, { name: 'DJ_ConsoleTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    NEON(20.2, 0.15, 0.2, 0, deskY + 0.3, bz + 5.02, COL.neonGold, { name: 'DJ_ConsoleLED' });
    for (const s of [-1, 1]) {
      const tx = s * 5.7, tz = bz + 2.6;
      CY(tx, deskY + 0.55, tz, 4.6, 0.3, { name: 'DJ_TurntableRing', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      CY(tx, deskY + 0.68, tz, 3.7, 0.24, { name: 'DJ_TurntablePlatter', color: [12, 12, 20], mat: 'SmoothPlastic', collide: false, castShadow: false });
      CY(tx, deskY + 0.84, tz, 1.0, 0.16, { name: 'DJ_TurntableCenter', color: COL.cyan, mat: 'Neon', collide: false, castShadow: false });
      P(0.5, 0.12, 3.0, tx + s * 2.2, deskY + 0.82, tz, { name: 'DJ_Tonearm', color: COL.steel, mat: 'Metal', collide: false, castShadow: false, r: rotY(s * 0.25) });
    }
    P(5.2, 0.52, 3.8, 0, deskY + 0.65, bz + 2.6, { name: 'DJ_Mixer', color: [31, 30, 44], mat: 'SmoothPlastic', collide: false, castShadow: false });
    for (let i = 0; i < 6; i++) {
      CY(-2.0 + i * 0.8, deskY + 0.98, bz + 1.4, 0.42, 0.22, { name: 'DJ_Knob', color: i % 2 === 0 ? COL.neonGold : COL.cyan, mat: 'Neon', collide: false, castShadow: false, transparency: 0.1 });
      CY(-2.0 + i * 0.8, deskY + 0.98, bz + 3.7, 0.32, 0.22, { name: 'DJ_Fader', color: COL.steel, mat: 'Metal', collide: false, castShadow: false });
    }
    P(6.0, 3.0, 0.28, -6.4, deskY + 1.7, bz - 0.3, { name: 'DJ_LaptopScreen', color: [58, 128, 255], mat: 'Neon', collide: false, castShadow: false, r: rotX(-0.18) });
    P(6.4, 0.35, 3.4, -6.4, deskY + 0.45, bz - 0.9, { name: 'DJ_LaptopBase', color: [26, 26, 38], mat: 'Metal', collide: false, castShadow: false });
    P(6.0, 3.0, 0.28, 6.4, deskY + 1.7, bz - 0.3, { name: 'DJ_LaptopScreen', color: [160, 82, 255], mat: 'Neon', collide: false, castShadow: false, r: rotX(-0.18) });
    P(6.4, 0.35, 3.4, 6.4, deskY + 0.45, bz - 0.9, { name: 'DJ_LaptopBase', color: [26, 26, 38], mat: 'Metal', collide: false, castShadow: false });

    // DJ silhouette with arms raised (matte black figure behind the console)
    const djZ = bz - 1.1;
    const djCol = [7, 7, 11];
    P(5.8, 8.0, 2.9, 0, cy + 9.3, djZ, { name: 'DJ_SilhouetteTorso', color: djCol, mat: 'SmoothPlastic', collide: false, castShadow: false });
    BALL(0, cy + 14.6, djZ + 0.15, 3.9, 4.4, 4.0, { name: 'DJ_SilhouetteHead', color: djCol, mat: 'SmoothPlastic', collide: false, castShadow: false });
    // cap brim
    P(4.3, 0.9, 4.5, 0, cy + 16.7, djZ + 0.1, { name: 'DJ_Cap', color: [15, 15, 22], mat: 'SmoothPlastic', collide: false, castShadow: false });
    P(3.4, 0.35, 2.2, 0, cy + 16.35, djZ + 2.4, { name: 'DJ_CapBrim', color: [15, 15, 22], mat: 'SmoothPlastic', collide: false, castShadow: false });
    // glowing headphones
    TUBE([-2.15, cy + 14.8, djZ + 0.2], [-1.0, cy + 17.1, djZ + 0.2], 0.42, { name: 'DJ_Headphones', color: COL.cyan, mat: 'Neon', collide: false, castShadow: false });
    TUBE([1.0, cy + 17.1, djZ + 0.2], [2.15, cy + 14.8, djZ + 0.2], 0.42, { name: 'DJ_Headphones', color: COL.cyan, mat: 'Neon', collide: false, castShadow: false });
    sphereGlow(-2.35, cy + 14.3, djZ + 0.25, 1.5, COL.cyan, { name: 'DJ_HeadphoneCup' });
    sphereGlow(2.35, cy + 14.3, djZ + 0.25, 1.5, COL.cyan, { name: 'DJ_HeadphoneCup' });
    for (const s of [-1, 1]) {
      BEAM([s * 2.6, cy + 12.2, djZ + 0.2], [s * 5.2, cy + 15.4, djZ + 0.5], 1.55, 1.55, { name: 'DJ_SilhouetteArm', color: djCol, mat: 'SmoothPlastic', collide: false, castShadow: false });
      BEAM([s * 5.2, cy + 15.4, djZ + 0.5], [s * 4.4, cy + 19.0, djZ + 0.8], 1.35, 1.35, { name: 'DJ_SilhouetteForearm', color: djCol, mat: 'SmoothPlastic', collide: false, castShadow: false });
      BALL(s * 4.25, cy + 19.6, djZ + 0.85, 1.9, 2.1, 1.9, { name: 'DJ_SilhouetteHand', color: djCol, mat: 'SmoothPlastic', collide: false, castShadow: false });
    }
    // subtle purple rim light block behind the DJ
    NEON(18, 2.4, 0.25, 0, cy + 6.4, bz - 6.5, COL.purple, { name: 'FX_Pulse_DJBackdrop', transparency: 0.25 });
  });
}

function mixCol(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k)];
}

// ---------------------------------------------------------------------------
// Stage: the great golden arch, arched LED wall, nebula ribbons and LH emblem
// ---------------------------------------------------------------------------
const ARCH = { cy: 52, rIn: 38, rOut: 48, rMid: 43, zRing: -202.0, depth: 4.4, zScreen: -205.35 };
const WING = { cy: 50, rIn: 18, rOut: 23.5, rMid: 20.75, zRing: -202.2, depth: 4.0, zScreen: -205.5 };

function hwMain(y, margin = 1.6) {
  const r = ARCH.rIn - margin;
  if (y < STAGE_Y + 1.0) return -1;
  if (y <= ARCH.cy) return r;
  const dy = y - ARCH.cy;
  if (dy >= r) return -1;
  return Math.sqrt(r * r - dy * dy);
}
function insideMain(x, y, margin = 1.6) {
  const hw = hwMain(y, margin);
  return hw > 0 && Math.abs(x) <= hw;
}
function hwWing(y, margin = 1.4) {
  const r = WING.rIn - margin;
  if (y < STAGE_Y + 1.0) return -1;
  if (y <= WING.cy) return r;
  const dy = y - WING.cy;
  if (dy >= r) return -1;
  return Math.sqrt(r * r - dy * dy);
}
function insideWing(x, y, xc, margin = 1.4) {
  const hw = hwWing(y, margin);
  return hw > 0 && Math.abs(x - xc) <= hw;
}

function buildGrandArch() {
  withModel('Stage_GrandArch_LED_Emblem', () => {
    // dark monumental backdrop behind the screens
    P(304, 91, 5.2, 0, 54.5, -211.6, { name: 'StageBackWall', color: [14, 12, 26], mat: 'Slate', collide: false, touch: false });
    P(304, 1.1, 0.9, 0, 99.6, -208.9, { name: 'StageBackWallTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        P(1.1, 90, 0.9, s * (59 + i * 21), 54.5, -208.9, { name: 'BackWallGoldRib', color: [72, 52, 32], mat: 'Metal', collide: false, castShadow: false });
      }
    }

    // ---- arched LED backing rows (true arch silhouette) ----
    for (let i = 0; i < 64; i++) {
      const y = STAGE_Y + 1.15 + i * 1.55;
      const hw = hwMain(y, 0.7);
      if (hw < 0.6) continue;
      if (y > ARCH.cy + ARCH.rIn - 0.3) break;
      const t = (y - STAGE_Y) / 82;
      const color = mixCol([16, 9, 46], [54, 26, 122], t);
      P(hw * 2, 1.62, 0.9, 0, y, ARCH.zScreen, { name: 'MainScreenPanel', color, mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
    }

    // ---- flowing nebula ribbons in the LED wall ----
    const ribbons = [
      { base: 25, amp: 6.5, freq: 0.8, phase: 0.4, slope: 8, span: 34.6, n: 18, dia: 2.6, color: COL.purple, tr: 0.14 },
      { base: 35, amp: 8.0, freq: 0.9, phase: 2.1, slope: 6, span: 34.8, n: 18, dia: 2.3, color: COL.magenta, tr: 0.2 },
      { base: 45, amp: 7.0, freq: 0.75, phase: 4.0, slope: 5, span: 34.2, n: 18, dia: 2.5, color: COL.cyan, tr: 0.14 },
      { base: 53, amp: 7.0, freq: 0.85, phase: 1.2, slope: 5, span: 31.0, n: 18, dia: 2.6, color: COL.blue, tr: 0.18 },
      { base: 61, amp: 6.0, freq: 0.8, phase: 3.3, slope: 4, span: 24.0, n: 16, dia: 2.4, color: COL.violet, tr: 0.14 },
      { base: 66, amp: 5.0, freq: 0.95, phase: 0.2, slope: 3, span: 18.0, n: 14, dia: 1.8, color: COL.pink, tr: 0.2 },
      { base: 39, amp: 6.0, freq: 1.05, phase: 5.1, slope: 4, span: 29.0, n: 18, dia: 1.35, color: COL.ice, tr: 0.1 },
      { base: 20, amp: 4.0, freq: 1.25, phase: 2.4, slope: 3, span: 33.0, n: 18, dia: 1.5, color: COL.cyan, tr: 0.2 },
      { base: 29, amp: 5.0, freq: 1.1, phase: 3.8, slope: -5, span: 32.0, n: 18, dia: 1.3, color: COL.paleGold, tr: 0.24 },
    ];
    ribbons.forEach((rb, ri) => {
      const pts = [];
      for (let i = 0; i <= rb.n; i++) {
        const t = i / rb.n;
        const env = Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.5);
        const x = -rb.span + 2 * rb.span * t;
        const y = rb.base + rb.slope * (t - 0.5) + rb.amp * Math.sin(t * Math.PI * 2 * rb.freq + rb.phase) * env;
        pts.push([x, y]);
      }
      for (let i = 0; i < rb.n; i++) {
        const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
        if (!insideMain(x1, y1, 1.9) || !insideMain(x2, y2, 1.9)) continue;
        TUBE([x1, y1, -204.35], [x2, y2, -204.35], rb.dia, {
          name: 'FX_Pulse_Nebula_' + ri, color: rb.color, mat: 'Neon', transparency: rb.tr, collide: false, touch: false, castShadow: false,
        });
      }
    });

    // star-like glints inside the screen
    const sr = seeded(20260501);
    let placed = 0, tries = 0;
    while (placed < 30 && tries < 400) {
      tries++;
      const x = -35 + sr() * 70;
      const y = 12 + sr() * 78;
      if (!insideMain(x, y, 2.6)) continue;
      const dia = 0.45 + sr() * 0.8;
      const col = [COL.ice, COL.white, COL.cyan, COL.pink, COL.paleGold][Math.floor(sr() * 5)];
      sphereGlow(x, y, -203.9, dia, col, { name: 'FX_Pulse_ScreenStar', transparency: 0.05, castShadow: false });
      placed++;
    }

    // ---- central LH emblem over the nebula ----
    const ex = 0, ey = 49.0, ez = -203.7;
    DISC_Z(ex, ey, ez, 37, 0.9, { name: 'EmblemBacking', color: [22, 11, 56], mat: 'SmoothPlastic', collide: false, castShadow: false });
    DISC_Z(ex, ey, ez + 0.35, 26, 0.84, { name: 'EmblemInnerDisc', color: [34, 16, 78], mat: 'SmoothPlastic', collide: false, castShadow: false });
    // glowing ring built from 22 arc blocks
    const ringN = 22, ringR = 17.6;
    for (let i = 0; i < ringN; i++) {
      const th = ((i + 0.5) / ringN) * Math.PI * 2;
      const w = 2 * ringR * Math.tan(Math.PI / ringN) + 0.25;
      const px = ex + Math.cos(th) * ringR;
      const py = ey + Math.sin(th) * ringR;
      P(w, 1.05, 0.55, px, py, -202.75, {
        name: 'FX_Pulse_EmblemRing', color: i % 2 === 0 ? COL.neonGold : COL.magenta, mat: 'Neon', collide: false, touch: false, castShadow: false,
        r: rotZ(th - Math.PI / 2), transparency: 0.08,
      });
    }
    const emblemPanel = P(23.5, 16.5, 0.75, ex, ey, -202.25, { name: 'EmblemLH', color: [14, 8, 38], mat: 'SmoothPlastic', collide: false, castShadow: false });
    addSign(emblemPanel, FACE.Back, [
      { text: 'LH', font: FONT.Display, color: [250, 240, 255], xs: 1, ys: 0.7, py: 0.02, name: 'EmblemLHText' },
      { text: 'CLUB', font: FONT.Serif, color: COL.paleGold, xs: 1, ys: 0.18, py: 0.74, name: 'EmblemClubText' },
    ], { canvasW: 760, canvasH: 540, name: 'EmblemGui' });
    addPointLight(emblemPanel, { name: 'FX_ColorLight_Main', brightness: 2.2, range: 56, color: COL.purple });

    // ---- semicircular golden arch ring ----
    const N = 28;
    const tanW = 2 * ARCH.rMid * Math.tan(Math.PI / (2 * N)) + 0.55;
    const innerW = 2 * (ARCH.rIn + 0.25) * Math.tan(Math.PI / (2 * N)) + 0.5;
    const outerW = 2 * (ARCH.rOut - 0.5) * Math.tan(Math.PI / (2 * N)) + 0.5;
    for (let i = 0; i < N; i++) {
      const th = ((i + 0.5) / N) * Math.PI;
      const rr = rotZ(th - Math.PI / 2);
      const cx = Math.cos(th) * ARCH.rMid, cy = ARCH.cy + Math.sin(th) * ARCH.rMid;
      P(tanW, 10, ARCH.depth, cx, cy, ARCH.zRing, { name: 'GrandArchGold', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false, r: rr });
      // inner glowing trim
      const ix = Math.cos(th) * (ARCH.rIn + 0.25), iy = ARCH.cy + Math.sin(th) * (ARCH.rIn + 0.25);
      P(innerW, 1.35, ARCH.depth + 0.55, ix, iy, ARCH.zRing - 0.12, { name: 'FX_Pulse_ArchInner', color: COL.neonGold, mat: 'Neon', collide: false, touch: false, castShadow: false, r: rr, transparency: 0.05 });
      // outer dark-gold trim
      const ox = Math.cos(th) * (ARCH.rOut - 0.5), oy = ARCH.cy + Math.sin(th) * (ARCH.rOut - 0.5);
      P(outerW, 1.45, ARCH.depth + 0.4, ox, oy, ARCH.zRing, { name: 'GrandArchOuterTrim', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false, r: rr });
      // ornate studs at the segment joints
      if (i % 2 === 0) {
        const js = (i + 0.5) / N * Math.PI;
        sphereGlow(Math.cos(js) * 46.6, ARCH.cy + Math.sin(js) * 46.6, ARCH.zRing + 2.25, 2.1, COL.goldLight, { name: 'ArchJointStud', mat: 'Metal', transparency: 0, castShadow: false });
      }
    }
    // glowing bulbs along the middle of the arch band
    for (let i = 0; i < 15; i++) {
      const th = ((i + 0.5) / 15) * Math.PI;
      sphereGlow(Math.cos(th) * ARCH.rMid, ARCH.cy + Math.sin(th) * ARCH.rMid, ARCH.zRing + 2.32, 2.25, COL.neonGold, { name: 'FX_Pulse_ArchBulb', transparency: 0.02 });
    }

    // ---- vertical arch jambs and engaged columns ----
    for (const s of [-1, 1]) {
      const x = s * ARCH.rMid;
      P(10, 43, ARCH.depth - 0.3, x, 30.5, ARCH.zRing, { name: 'GrandArchJamb', color: [27, 21, 42], mat: 'SmoothPlastic', collide: false, castShadow: false });
      P(2.6, 43, ARCH.depth + 0.4, s * 46.7, 30.5, ARCH.zRing + 0.1, { name: 'GrandArchJambOuter', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      P(1.65, 43, ARCH.depth + 0.5, s * 38.55, 30.5, ARCH.zRing + 0.05, { name: 'FX_Pulse_ArchJamb', color: COL.neonGold, mat: 'Neon', collide: false, castShadow: false, transparency: 0.04 });
      P(12.2, 2.7, 6.2, x, 10.35, ARCH.zRing + 0.2, { name: 'GrandArchJambPlinth', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      P(12.8, 0.5, 6.8, x, 11.55, ARCH.zRing + 0.3, { name: 'GrandArchJambPlinthTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(x, 38.5, ARCH.zRing + 2.45, 6.8, 0.85, { name: 'ArchJambMedallion', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(x, 38.5, ARCH.zRing + 2.95, 4.4, 0.7, { name: 'ArchJambMedallionInner', color: [28, 15, 58], mat: 'SmoothPlastic', collide: false, castShadow: false });
      sphereGlow(x, 38.5, ARCH.zRing + 3.35, 1.8, COL.neonGold, { name: 'ArchJambGem' });
      // scroll disc where the arch springs from the jamb
      DISC_Z(x, ARCH.cy, ARCH.zRing + 2.55, 10.8, 1.2, { name: 'ArchSpringScroll', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(x, ARCH.cy, ARCH.zRing + 3.2, 7.0, 0.9, { name: 'ArchSpringScrollInner', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(x, ARCH.cy, ARCH.zRing + 3.7, 3.0, COL.ice, { name: 'ArchSpringJewel' });
      // engaged marble columns in front of the jambs
      column(x, -197.2, STAGE_Y, 40.5, 2.9, { mat: 'Marble', color: COL.marble });
    }

    // ---- keystone ----
    P(13.5, 9.2, 5.3, 0, 97.2, ARCH.zRing + 0.1, { name: 'ArchKeystone', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    P(9.2, 5.4, 5.8, 0, 97.4, ARCH.zRing + 0.45, { name: 'ArchKeystoneInner', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    DISC_Z(0, 97.3, ARCH.zRing + 3.65, 6.8, 0.8, { name: 'ArchKeystoneRosette', color: COL.neonGold, mat: 'Neon', collide: false, castShadow: false, transparency: 0.05 });

    // ---- crest sign board ----
    signBoard(0, 108.8, -198.9, 56, 11.6, [
      { text: 'LH', font: FONT.Display, color: [255, 240, 206], xs: 1, ys: 0.7, py: 0.02, name: 'CrestLH' },
      { text: 'CLUB', font: FONT.Serif, color: COL.goldLight, xs: 1, ys: 0.18, py: 0.75, name: 'CrestClub' },
    ], { name: 'CrestSign', bg: [12, 9, 26], frame: 0.95, canvasW: 1500, canvasH: 320 });

    // scrolls sweeping from the board to the arch shoulders
    for (const s of [-1, 1]) {
      TUBE([s * 28.5, 113.6, -199.1], [s * 35.5, 110.0, -199.7], 1.6, { name: 'CrestScroll', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      TUBE([s * 35.5, 110.0, -199.7], [s * 39.2, 103.8, -200.7], 1.6, { name: 'CrestScroll', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      TUBE([s * 39.2, 103.8, -200.7], [s * 46.0, 100.6, -201.5], 1.5, { name: 'CrestScroll', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(s * 35.5, 110.0, -199.6, 3.0, COL.goldLight, { name: 'CrestScrollBead', mat: 'Metal', transparency: 0 });
    }

    // ---- top medallion, crown and side volutes ----
    const my = 126.6, mz = -198.6;
    DISC_Z(0, my, mz, 24, 2.2, { name: 'CrestMedallionOuter', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    DISC_Z(0, my, mz + 0.75, 20.8, 1.7, { name: 'CrestMedallionMid', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    DISC_Z(0, my, mz + 1.35, 18.2, 1.5, { name: 'CrestMedallionInner', color: [22, 13, 44], mat: 'SmoothPlastic', collide: false, castShadow: false });
    const medPanel = P(12.6, 10.4, 0.65, 0, my, mz + 2.35, { name: 'CrestMedallionLH', color: [16, 9, 34], mat: 'SmoothPlastic', collide: false, castShadow: false });
    addSign(medPanel, FACE.Back, [
      { text: 'LH', font: FONT.Display, color: [255, 244, 214], xs: 1, ys: 1, name: 'MedallionLH' },
    ], { canvasW: 500, canvasH: 420, name: 'MedallionGui' });
    for (let i = 0; i < 14; i++) {
      const th = (i / 14) * Math.PI * 2;
      sphereGlow(Math.cos(th) * 11.1, my + Math.sin(th) * 11.1, mz + 1.35, 1.35, i % 2 === 0 ? COL.goldLight : COL.ice, { name: 'CrestMedallionBead', mat: 'Metal', transparency: 0.05 });
    }
    // crown fan
    for (let i = -3; i <= 3; i++) {
      const bx = i * 2.0, tx = i * 4.2;
      const ty = 150.4 - Math.abs(i) * 2.3;
      LEAF([bx, 137.2, -198.5], [tx, ty, -198.5], 2.5, 1.35, {
        name: 'CrestCrownLeaf', color: i === 0 ? COL.goldLight : COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false,
      });
      sphereGlow(tx, ty + 0.6, -198.3, 1.7, COL.goldLight, { name: 'CrestCrownTip', mat: 'Metal', transparency: 0 });
    }
    sphereGlow(0, 152.0, -198.2, 2.8, COL.neonGold, { name: 'FX_Pulse_CrestTip' });
    // side volutes
    for (const s of [-1, 1]) {
      DISC_Z(s * 15.2, my - 0.2, mz + 0.35, 7.0, 1.7, { name: 'CrestVolute', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(s * 15.2, my - 0.2, mz + 1.1, 3.8, 1.2, { name: 'CrestVoluteInner', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(s * 19.8, my - 8.8, mz + 0.2, 5.4, 1.5, { name: 'CrestVoluteLower', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      TUBE([s * 11.4, my + 2.4, mz + 0.5], [s * 15.2, my + 2.8, mz + 0.4], 1.5, { name: 'CrestVoluteLink', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(s * 19.8, my - 8.8, mz + 1.15, 2.0, COL.goldLight, { name: 'CrestVoluteBead', mat: 'Metal', transparency: 0 });
    }
  });
}

// ---------------------------------------------------------------------------
// Stage: wing arches with lightning LED screens, marble columns, cornice
// ---------------------------------------------------------------------------
function buildWingScreensAndColumns() {
  withModel('Stage_WingArches_Columns_Cornice', () => {
    for (const s of [-1, 1]) {
      const xc = s * 107;
      const zr = WING.zRing, zs = WING.zScreen;

      // arched screen backing rows
      for (let i = 0; i < 52; i++) {
        const y = STAGE_Y + 0.9 + i * 1.5;
        if (y > WING.cy + WING.rIn - 0.5) break;
        const hw = hwWing(y, 0.75);
        if (hw < 0.55) continue;
        const col = mixCol([19, 10, 58], [58, 28, 124], (y - STAGE_Y) / 66);
        P(hw * 2, 1.56, 0.85, xc, y, zs, { name: 'WingScreenPanel', color: col, mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
      }

      // swirling energy ribbons
      const swirls = [
        { base: 25, amp: 4.0, freq: 0.9, phase: s > 0 ? 0.6 : 2.4, slope: 4, dia: 2.0, color: s > 0 ? COL.purple : COL.magenta, tr: 0.18 },
        { base: 40, amp: 4.2, freq: 0.8, phase: s > 0 ? 2.8 : 0.9, slope: -3, dia: 1.8, color: s > 0 ? COL.magenta : COL.purple, tr: 0.2 },
        { base: 54, amp: 3.4, freq: 0.95, phase: s > 0 ? 4.2 : 5.0, slope: 3, dia: 1.5, color: COL.blue, tr: 0.22 },
      ];
      swirls.forEach((sw, si) => {
        const n = 14, span = 14.6;
        let prev = null;
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const env = Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.5);
          const x = xc - span + 2 * span * t;
          const y = sw.base + sw.slope * (t - 0.5) + sw.amp * Math.sin(t * Math.PI * 2 * sw.freq + sw.phase) * env;
          const cur = insideWing(x, y, xc, 1.8) ? [x, y] : null;
          if (prev && cur) {
            TUBE([prev[0], prev[1], -204.6], [cur[0], cur[1], -204.6], sw.dia, {
              name: 'FX_Pulse_WingNebula_' + si, color: sw.color, mat: 'Neon', transparency: sw.tr, collide: false, touch: false, castShadow: false,
            });
          }
          prev = cur;
        }
      });

      // lightning bolts
      const lr = seeded(s > 0 ? 5150 : 2718);
      for (let b = 0; b < 3; b++) {
        const steps = 8;
        const topY = 63.5 - b * 2.6, botY = 12.8 + b * 0.8;
        const pts = [];
        for (let k = 0; k <= steps; k++) {
          const t = k / steps;
          const y = topY + (botY - topY) * t;
          const hw = hwWing(y, 2.3);
          if (hw <= 1.2) { pts.push(null); continue; }
          const zig = (k % 2 === 0 ? 1 : -1) * (2.0 + lr() * 2.6);
          const raw = (b - 1) * 5.2 + Math.sin(t * Math.PI * 1.5 + b * 1.9) * 2.4 + zig * Math.sin(Math.PI * t);
          const ox = Math.max(-hw + 0.9, Math.min(hw - 0.9, raw));
          pts.push([xc + ox, y]);
        }
        for (let k = 0; k < steps; k++) {
          const a = pts[k], c = pts[k + 1];
          if (!a || !c) continue;
          const col = b === 1 ? COL.ice : (b === 0 ? COL.cyan : [214, 180, 255]);
          TUBE([a[0], a[1], -204.35], [c[0], c[1], -204.35], b === 1 ? 1.3 : 1.0, {
            name: 'FX_Pulse_Lightning', color: col, mat: 'Neon', transparency: 0.05, collide: false, touch: false, castShadow: false,
          });
          if (k === 3 + b) {
            // small fork
            const fx = c[0] + (b === 1 ? 4.2 : -4.0), fy = c[1] - 3.4;
            if (insideWing(fx, fy, xc, 1.4)) {
              TUBE([c[0], c[1], -204.32], [fx, fy, -204.32], 0.6, {
                name: 'FX_Pulse_LightningFork', color: col, mat: 'Neon', transparency: 0.12, collide: false, touch: false, castShadow: false,
              });
            }
          }
        }
      }
      // a few sparkles
      let sp = 0, st = 0;
      while (sp < 9 && st < 120) {
        st++;
        const x = xc + (lr() - 0.5) * 29, y = 11.5 + lr() * 54;
        if (!insideWing(x, y, xc, 2.4)) continue;
        sphereGlow(x, y, -203.95, 0.45 + lr() * 0.6, [COL.ice, COL.white, COL.cyan, COL.pink][Math.floor(lr() * 4)], { name: 'FX_Pulse_ScreenStar', transparency: 0.05 });
        sp++;
      }

      // wing arch ring
      const N = 14, midR = WING.rMid;
      const tanW = 2 * midR * Math.tan(Math.PI / (2 * N)) + 0.4;
      const inW = 2 * (WING.rIn + 0.22) * Math.tan(Math.PI / (2 * N)) + 0.35;
      const outW = 2 * (WING.rOut - 0.45) * Math.tan(Math.PI / (2 * N)) + 0.35;
      for (let i = 0; i < N; i++) {
        const th = ((i + 0.5) / N) * Math.PI;
        const rr = rotZ(th - Math.PI / 2);
        P(tanW, 5.5, WING.depth, xc + Math.cos(th) * midR, WING.cy + Math.sin(th) * midR, zr, {
          name: 'WingArchGold', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false, r: rr,
        });
        P(inW, 1.0, WING.depth + 0.5, xc + Math.cos(th) * (WING.rIn + 0.22), WING.cy + Math.sin(th) * (WING.rIn + 0.22), zr - 0.08, {
          name: 'FX_Pulse_WingArchInner', color: COL.neonGold, mat: 'Neon', collide: false, touch: false, castShadow: false, r: rr, transparency: 0.05,
        });
        P(outW, 1.1, WING.depth + 0.35, xc + Math.cos(th) * (WING.rOut - 0.45), WING.cy + Math.sin(th) * (WING.rOut - 0.45), zr, {
          name: 'WingArchOuterTrim', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false, r: rr,
        });
      }
      for (let i = 0; i < 7; i++) {
        const th = ((i + 0.5) / 7) * Math.PI;
        sphereGlow(xc + Math.cos(th) * midR, WING.cy + Math.sin(th) * midR, zr + 2.15, 1.65, COL.neonGold, { name: 'FX_Pulse_ArchBulb', transparency: 0.02 });
      }
      // wing jambs
      for (const js of [-1, 1]) {
        const jx = xc + js * midR;
        P(5.5, 41, WING.depth - 0.3, jx, 29.5, zr, { name: 'WingJamb', color: [26, 20, 42], mat: 'SmoothPlastic', collide: false, castShadow: false });
        P(1.5, 41, WING.depth + 0.4, xc + js * (midR + 2.2), 29.5, zr + 0.1, { name: 'WingJambTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
        P(0.95, 41, WING.depth + 0.45, xc + js * (WING.rIn + 0.2), 29.5, zr + 0.05, { name: 'FX_Pulse_WingJamb', color: COL.neonGold, mat: 'Neon', collide: false, castShadow: false, transparency: 0.05 });
        P(6.6, 2.2, 5.2, jx, 10.0, zr + 0.2, { name: 'WingJambPlinth', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
        DISC_Z(jx, 31.0, zr + 2.15, 3.6, 0.7, { name: 'WingJambMedallion', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      }
      // crest rosette at the top of the wing arch
      DISC_Z(xc, 76.4, zr + 1.25, 8.6, 1.3, { name: 'WingCrestDisc', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(xc, 76.4, zr + 1.95, 5.6, 0.95, { name: 'WingCrestDiscInner', color: [26, 14, 58], mat: 'SmoothPlastic', collide: false, castShadow: false });
      sphereGlow(xc, 76.4, zr + 2.65, 2.3, COL.cyan, { name: 'FX_Pulse_WingGem' });

      // ornamental panel between wing arch and cornice
      P(9.0, 10.2, 1.9, xc, 85.3, -203.5, { name: 'WingFriezePanel', color: [24, 19, 40], mat: 'SmoothPlastic', collide: false, castShadow: false });
      P(1.0, 10.2, 2.2, xc - 4.6, 85.3, -203.3, { name: 'WingFriezeTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      P(1.0, 10.2, 2.2, xc + 4.6, 85.3, -203.3, { name: 'WingFriezeTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(xc, 85.3, -202.25, 5.6, 0.8, { name: 'WingFriezeRosette', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(xc, 85.3, -201.78, 3.2, 0.7, { name: 'WingFriezeRosetteInner', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(xc, 85.3, -201.35, 1.35, COL.purple, { name: 'FX_Pulse_FriezeGem' });

      // ---- upper cornice / entablature ----
      const cornX = s * 109;
      P(64, 7.8, 5.2, cornX, 95.05, -202.4, { name: 'WingCornice', color: [23, 19, 38], mat: 'Slate', collide: false, castShadow: true });
      P(65.2, 0.85, 6.0, cornX, 98.62, -202.2, { name: 'WingCorniceTop', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(65.2, 0.72, 6.0, cornX, 91.52, -202.2, { name: 'WingCorniceBase', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      for (const rx of [89, 102, 116, 129]) {
        const gx = s * rx;
        DISC_Z(gx, 95.2, -199.7, 5.4, 0.85, { name: 'CorniceRosette', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
        DISC_Z(gx, 95.2, -199.2, 3.3, 0.7, { name: 'CorniceRosetteInner', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
        sphereGlow(gx, 95.2, -198.8, 1.35, COL.purple, { name: 'FX_Pulse_CorniceGem' });
      }
      // small roof finials on the cornice corners
      for (const fx2 of [78.4, 139.6]) {
        const fx = s * fx2;
        P(2.2, 2.6, 2.2, fx, 99.9, -202.2, { name: 'CorniceFinialBase', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
        sphereGlow(fx, 102.0, -202.2, 3.2, COL.goldLight, { name: 'CorniceFinial', mat: 'Metal', transparency: 0 });
      }

      // ---- grand marble columns framing the statue bay and wings ----
      column(s * 83, -184.0, STAGE_Y, 82, 6.4, { mat: 'Marble', color: COL.marble });
      column(s * 133, -184.0, STAGE_Y, 82, 6.4, { mat: 'Marble', color: COL.marble });
      for (const cx2 of [83, 133]) {
        NEON(5.2, 0.24, 0.3, s * cx2, STAGE_Y + 0.18, -179.2, COL.neonGold, { name: 'FX_Pulse_ColumnUplight', transparency: 0.05 });
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Stage: twin colossal classical marble busts on gilded pedestals
// ---------------------------------------------------------------------------
function buildStatues() {
  withModel('Stage_Colossal_Statues', () => {
    for (const side of [-1, 1]) {
      const x = side * 61.5;
      const z = -187.0;
      const label = side < 0 ? 'L' : 'R';
      const marble = COL.marble, midMarble = COL.marbleMid, shade = COL.marbleShade;

      // pedestal
      P(32, 4.8, 21, x, 11.4, z, { name: 'StatuePlinth', color: [38, 32, 54], mat: 'Marble', collide: true, touch: false });
      P(33.6, 0.78, 22.6, x, 14.15, z, { name: 'StatuePlinthTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      P(25.2, 17.3, 17.2, x, 23.3, z, { name: 'StatuePedestal', color: [58, 48, 76], mat: 'Marble', collide: true, touch: false });
      P(32.0, 3.5, 21.0, x, 33.55, z, { name: 'StatuePedestalCap', color: marble, mat: 'Marble', collide: true, touch: false });
      P(33.2, 0.42, 22.0, x, 35.3, z, { name: 'StatuePedestalCapTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      // pedestal front panel: inset + gold frame + glowing gem
      P(15.5, 10.6, 0.5, x, 23.3, z + 8.75, { name: 'StatuePedestalInset', color: [17, 13, 36], mat: 'SmoothPlastic', collide: false, castShadow: false });
      for (const dy of [-5.65, 5.65]) P(17.2, 0.7, 0.9, x, 23.3 + dy, z + 8.9, { name: 'StatuePedestalFrame', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      for (const dx of [-8.25, 8.25]) P(0.7, 12.0, 0.9, x + dx, 23.3, z + 8.9, { name: 'StatuePedestalFrame', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(x, 23.3, z + 9.2, 6.8, 0.85, { name: 'StatuePedestalMedallion', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(x, 23.3, z + 9.68, 3.8, 0.7, { name: 'StatuePedestalMedallionInner', color: [26, 14, 58], mat: 'SmoothPlastic', collide: false, castShadow: false });
      sphereGlow(x, 23.3, z + 10.08, 1.6, COL.purple, { name: 'FX_Pulse_StatueGem' });
      NEON(24.4, 0.32, 0.32, x, 31.72, z + 8.76, COL.neonGold, { name: 'FX_Pulse_StatueTrim', transparency: 0.05 });
      for (const dx of [-11.9, 11.9]) P(1.0, 16.0, 0.55, x + dx, 23.2, z + 8.68, { name: 'StatuePedestalSideGold', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });

      // bust: shoulders and torso
      BALL(x, 42.4, -187.1, 36.5, 17.6, 19.0, { name: 'StatueShoulders_' + label, color: marble, mat: 'Marble', collide: false, castShadow: true });
      // carved robe folds across the chest
      for (let k = 0; k < 5; k++) {
        TUBE([x - 11.4 + k * 1.25, 47.0 - k * 0.35, -176.95 + k * 0.06], [x + 7.6 + k * 1.25, 38.1 + k * 0.25, -176.45 + k * 0.06], 1.45, {
          name: 'StatueRobeFold_' + label, color: k % 2 === 0 ? midMarble : shade, mat: 'Marble', collide: false, touch: false, castShadow: false,
        });
      }
      BEAM([x + 11.2, 47.4, -176.35], [x - 7.4, 37.5, -176.3], 2.7, 0.9, {
        name: 'StatueSash_' + label, color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false, upHint: [0, 0, 1],
      });
      for (const sx of [-1, 1]) {
        DISC_Z(x + sx * 14.2, 43.8, -176.25, 5.5, 0.85, { name: 'StatueClasp', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
        DISC_Z(x + sx * 14.2, 43.8, -175.7, 3.1, 0.65, { name: 'StatueClaspInner', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
        sphereGlow(x + sx * 14.2, 43.8, -175.28, 1.25, COL.purple, { name: 'FX_Pulse_StatueGem' });
      }

      // neck + head
      CY(x, 54.4, -186.4, 10.8, 12.0, { name: 'StatueNeck_' + label, color: marble, mat: 'Marble', collide: false, castShadow: false });
      BALL(x, 68.0, -186.0, 18.5, 24.5, 20.5, { name: 'StatueHead_' + label, color: marble, mat: 'Marble', collide: false, castShadow: true });
      BALL(x, 59.2, -180.0, 11.5, 8.8, 10.6, { name: 'StatueJaw_' + label, color: marble, mat: 'Marble', collide: false, castShadow: false });
      BALL(x, 64.45, -175.65, 3.2, 8.3, 5.6, { name: 'StatueNose_' + label, color: marble, mat: 'Marble', collide: false, castShadow: false });
      P(2.2, 6.2, 2.0, x, 66.6, -175.95, { name: 'StatueNoseBridge', color: marble, mat: 'Marble', collide: false, castShadow: false });
      BALL(x, 69.5, -175.5, 11.4, 1.9, 3.0, { name: 'StatueBrow_' + label, color: marble, mat: 'Marble', collide: false, castShadow: false });
      for (const sx of [-1, 1]) {
        P(3.0, 0.95, 0.9, x + sx * 4.0, 67.2, -175.12, { name: 'StatueEye', color: [108, 98, 92], mat: 'Marble', collide: false, castShadow: false, r: rotZ(sx * 0.06) });
        P(3.8, 0.62, 0.7, x + sx * 4.0, 68.78, -175.18, { name: 'StatueEyebrow', color: shade, mat: 'Marble', collide: false, castShadow: false, r: rotZ(sx * 0.09) });
      }
      P(3.6, 0.55, 1.0, x, 59.4, -174.85, { name: 'StatueLips_' + label, color: [150, 136, 130], mat: 'Marble', collide: false, castShadow: false });
      P(2.8, 0.45, 0.85, x, 58.92, -174.95, { name: 'StatueLowerLip_' + label, color: [188, 172, 162], mat: 'Marble', collide: false, castShadow: false });

      // sculpted wavy hair, bun and curls
      BALL(x, 75.0, -188.0, 20.8, 12.8, 21.8, { name: 'StatueHairCap_' + label, color: [208, 198, 180], mat: 'Marble', collide: false, castShadow: false });
      BALL(x, 68.5, -191.6, 19.5, 21.0, 13.0, { name: 'StatueHairBack_' + label, color: midMarble, mat: 'Marble', collide: false, castShadow: false });
      BALL(x, 83.4, -192.2, 11.8, 11.8, 11.8, { name: 'StatueHairBun_' + label, color: marble, mat: 'Marble', collide: false, castShadow: false });
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          BALL(x + sx * 9.6, 61.8 + k * 5.0, -187.6, 5.4, 6.4, 6.8, {
            name: 'StatueHairCurl_' + label, color: k === 1 ? midMarble : marble, mat: 'Marble', collide: false, castShadow: false,
          });
        }
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        BALL(x + Math.cos(a) * 9.1, 77.35, -187.3 + Math.sin(a) * 9.9, 5.0, 5.0, 5.0, {
          name: 'StatueHairCrownCurl_' + label, color: i % 2 === 0 ? marble : midMarble, mat: 'Marble', collide: false, castShadow: false,
        });
      }
      const topCurls = [[0, 82.6, -184.6], [-5.6, 81.2, -185.4], [5.6, 81.2, -185.4], [-4.3, 82.7, -190.2], [4.3, 82.7, -190.2]];
      topCurls.forEach(([cx2, cy2, cz2], i) => {
        BALL(x + cx2, cy2, cz2, 5.3, 5.3, 5.3, { name: 'StatueHairTopCurl_' + label, color: i % 2 === 0 ? marble : midMarble, mat: 'Marble', collide: false, castShadow: false });
      });
      // golden laurel wreath around the head
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        P(4.3, 1.7, 1.1, x + Math.cos(a) * 10.45, 77.0 + 0.55 * Math.sin(a * 2 + 0.4), -187.2 + Math.sin(a) * 11.25, {
          name: 'StatueLaurelLeaf_' + label, color: i % 2 === 0 ? COL.gold : COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false,
          r: rotY(-a - Math.PI / 2),
        });
      }
      // tiny gold wreath studs at the brow sides
      for (const sx of [-1, 1]) {
        sphereGlow(x + sx * 10.0, 77.4, -178.4, 1.7, COL.goldLight, { name: 'StatueLaurelBead', mat: 'Metal', transparency: 0 });
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Stage: trusses, line-array speakers, delay towers, lights and laser rigs
// ---------------------------------------------------------------------------
function addLaserRig(name, source, targets, colors, opts = {}) {
  const m = new Node('Model', { Name: S(name) });
  add(m);
  stack.push(m);
  try {
    const pivot = P(0.8, 0.8, 0.8, source[0], source[1], source[2], {
      name: 'Pivot', color: COL.iron, mat: 'Metal', transparency: 0.35, collide: false, touch: false, castShadow: false,
    });
    m.props.PrimaryPart = REF(pivot);
    targets.forEach((to, i) => {
      const color = colors[i % colors.length];
      NEON_BEAM(source, to, 0.58, color, { name: 'LaserBeam', transparency: 0.16 });
      NEON_BEAM(source, to, 1.55, color, { name: 'LaserHalo', transparency: 0.82 });
    });
    // emitter housing
    P(2.1, 2.1, 2.1, source[0], source[1], source[2], { name: 'LaserEmitter', color: COL.charcoal, mat: 'Metal', collide: false, castShadow: false });
    sphereGlow(source[0], source[1] + 0.2, source[2] + 1.15, 1.5, colors[0], { name: 'FX_Pulse_LaserLens' });
    if (opts.light) {
      addPointLight(pivot, { name: 'FX_ColorLight_Rig', brightness: 2.4, range: 78, color: opts.lightColor || colors[0] });
    }
  } finally {
    stack.pop();
  }
}

function hangingSpeakerArray(x, z, topY, opts = {}) {
  const count = opts.count || 7;
  // fly bar and straps
  P(15, 0.8, 5.0, x, topY - 0.4, z, { name: 'ArrayFlyBar', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
  for (const dx of [-5.5, 5.5]) {
    if (opts.hangToY) {
      BEAM([x + dx, opts.hangToY + 0.4, z - 2.0], [x + dx, topY - 0.3, z], 0.6, 0.6, { name: 'ArrayHangArm', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
    } else {
      BEAM([x + dx, topY + 1.1, z - 3.4], [x + dx, topY - 0.25, z], 0.55, 0.55, { name: 'ArrayHangArm', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
      BEAM([x + dx, topY + 0.7, z], [x + dx, topY - 0.35, z], 0.5, 0.5, { name: 'ArrayStrap', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }
  }
  for (let i = 0; i < count; i++) {
    const by = topY - 2.6 - i * 4.15;
    const bz = z + 1.5 + i * 0.34;
    const tilt = 0.035 * i;
    P(13.4, 4.15, 6.2, x, by, bz, {
      name: 'LineArrayBox', color: [15, 14, 22], mat: 'SmoothPlastic', collide: false, castShadow: false, r: rotX(tilt),
    });
    P(12.0, 3.15, 0.32, x, by - 0.18, bz + 3.22 + i * 0.04, { name: 'LineArrayGrille', color: [34, 34, 48], mat: 'Metal', collide: false, castShadow: false, r: rotX(tilt) });
    P(12.0, 0.26, 0.38, x, by - 1.84, bz + 3.26 + i * 0.04, { name: 'LineArrayGoldLip', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    sphereGlow(x - 5.5, by + 0.1, bz + 3.35, 0.75, COL.neonGold, { name: 'LineArrayBadge', transparency: 0.15 });
    sphereGlow(x + 5.5, by + 0.1, bz + 3.35, 0.75, COL.neonGold, { name: 'LineArrayBadge', transparency: 0.15 });
  }
}

function buildTrussesAndLights() {
  withModel('Stage_Trusses_Speakers_Lasers', () => {
    // heavy lattice towers on both stage wings
    for (const s of [-1, 1]) {
      const tx = s * 168, tz = -170;
      trussTower(tx, tz, 0.0, 160.5, { width: 4.6, bay: 13.2 });
      P(6.8, 1.3, 6.8, tx, 0.65, tz, { name: 'TowerFooting', color: COL.charcoal, mat: 'Slate', collide: true, castShadow: false });
      P(7.3, 0.34, 7.3, tx, 1.42, tz, { name: 'TowerFootingTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      NEON(5.2, 0.22, 0.28, tx, 1.78, tz + 3.5, COL.neonGold, { name: 'FX_Pulse_TowerUplight' });
    }
    // full-width top truss above the crest
    trussBeamX(-172, 172, 154.5, -170, 6.0, 4.4, { bay: 12 });
    // side wing trusses connecting to the arch shoulders
    for (const s of [-1, 1]) {
      trussBeamX(s * 50, s * 168, 100.5, -170, 5.6, 4.0, { bay: 11.8 });
      BEAM([s * 52, 103.5, -170], [s * 36, 96.5, -198.2], 1.25, 1.25, { name: 'TrussArchBrace', color: [74, 76, 98], mat: 'Metal', collide: false, castShadow: false });
      BEAM([s * 58, 103.5, -170], [s * 86, 90.8, -183.8], 1.25, 1.25, { name: 'TrussArchBrace', color: [74, 76, 98], mat: 'Metal', collide: false, castShadow: false });
    }

    // main left/right line arrays
    for (const s of [-1, 1]) hangingSpeakerArray(s * 147, -165.6, 99.4, { count: 7 });
    // smaller outer down-fills on the towers
    for (const s of [-1, 1]) hangingSpeakerArray(s * 160.5, -156.0, 86.0, { count: 3, hangToY: 100.5 });

    // moving-head fixtures along the top truss with stage spotlights
    const topColors = [COL.blue, COL.purple, COL.cyan, COL.magenta, COL.neonGold, COL.magenta, COL.cyan, COL.purple, COL.blue];
    const topXs = [-140, -105, -70, -35, 0, 35, 70, 105, 140];
    topXs.forEach((x, i) => {
      const col = topColors[i];
      const body = P(3.4, 3.4, 3.4, x, 152.6, -168.0, { name: 'MovingHeadBody', color: [21, 20, 30], mat: 'Metal', collide: false, castShadow: false });
      P(4.6, 0.55, 4.6, x, 154.55, -168.0, { name: 'MovingHeadBracket', color: COL.steelDark, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(x, 150.55, -168.0, 2.5, col, { name: 'FX_Pulse_MovingHeadLens', transparency: 0.02 });
      CY(x, 154.12, -168.0, 1.0, 0.5, { name: 'MovingHeadClamp', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      if (i % 2 === 0) {
        addSpotLight(body, { name: 'FX_Spot_Top', face: FACE.Bottom, color: col, range: 190, angle: 64, brightness: 6.5, shadows: false });
      }
      if (i === 2 || i === 6) {
        addPointLight(body, { name: 'FX_ColorLight_Top', brightness: 1.5, range: 60, color: col });
      }
    });

    // wing-truss moving heads, angled toward the dance floor
    for (const s of [-1, 1]) {
      [70, 100, 130].forEach((dx, i) => {
        const x = s * dx, y = 98.6, z = -168.6;
        const col = [COL.purple, COL.cyan, COL.magenta][i];
        const body = P(3.0, 3.0, 3.0, x, y, z, { name: 'WingMovingHeadBody', color: [21, 20, 30], mat: 'Metal', collide: false, castShadow: false, r: rotX(0.35) });
        sphereGlow(x, y - 0.25, z + 1.72, 2.2, col, { name: 'FX_Pulse_MovingHeadLens', transparency: 0.02 });
        P(3.9, 0.45, 3.9, x, y + 1.85, z, { name: 'WingMovingHeadBracket', color: COL.steelDark, mat: 'Metal', collide: false, castShadow: false });
        if (i === 1) addSpotLight(body, { name: 'FX_Spot_Wing', face: FACE.Bottom, color: col, range: 130, angle: 66, brightness: 5.5, shadows: false });
      });
    }

    // laser rigs: vertical fan from the towers, criss-cross from the top truss
    const beamBlue = [128, 152, 255], beamViolet = [168, 112, 255], beamCyan = [112, 208, 255], beamPink = [255, 126, 236], beamWhite = [214, 224, 255];
    addLaserRig('LaserRig_TowerL', [-168, 161.3, -170], [[-360, 315, -110], [-255, 335, -45], [-420, 288, -20]], [beamBlue, beamViolet, beamCyan], { light: true, lightColor: COL.blue });
    addLaserRig('LaserRig_TowerR', [168, 161.3, -170], [[360, 315, -110], [255, 335, -45], [420, 288, -20]], [beamBlue, beamViolet, beamCyan], { light: true, lightColor: COL.blue });
    addLaserRig('LaserRig_TopL2', [-105, 161.2, -170], [[-225, 305, -70], [-120, 312, -125]], [beamCyan, beamBlue], { light: true, lightColor: COL.cyan });
    addLaserRig('LaserRig_TopL1', [-35, 161.2, -170], [[-105, 308, -150], [55, 325, -120]], [beamViolet, beamWhite], {});
    addLaserRig('LaserRig_TopC', [0, 161.2, -170], [[-60, 310, -170], [60, 310, -170]], [beamPink, beamBlue], {});
    addLaserRig('LaserRig_TopR1', [35, 161.2, -170], [[105, 308, -150], [-55, 325, -120]], [beamViolet, beamWhite], {});
    addLaserRig('LaserRig_TopR2', [105, 161.2, -170], [[225, 305, -70], [120, 312, -125]], [beamCyan, beamBlue], { light: true, lightColor: COL.cyan });
    addLaserRig('LaserRig_WingL', [-56, 107.2, -170], [[-215, 280, -105], [-25, 292, -55]], [beamBlue, beamViolet], { light: true, lightColor: COL.violet });
    addLaserRig('LaserRig_WingR', [56, 107.2, -170], [[215, 280, -105], [25, 292, -55]], [beamBlue, beamViolet], { light: true, lightColor: COL.violet });

    // ---- delay towers at the back corners of the plaza ----
    for (const s of [-1, 1]) {
      const tx = s * 137, tz = 86;
      trussTower(tx, tz, FLOOR_Y, 41.0, { width: 3.2, bay: 10 });
      P(5.4, 1.0, 5.4, tx, FLOOR_Y + 0.5, tz, { name: 'DelayTowerBase', color: COL.charcoal, mat: 'Slate', collide: true, castShadow: false });
      P(5.8, 0.3, 5.8, tx, FLOOR_Y + 1.12, tz, { name: 'DelayTowerBaseTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      for (let i = 0; i < 3; i++) {
        const by = 35.0 - i * 4.6;
        const bz = tz + 1.6 + i * 0.3;
        P(10.6, 4.1, 5.4, tx, by, bz, { name: 'DelaySpeakerBox', color: [15, 14, 22], mat: 'SmoothPlastic', collide: false, castShadow: false, r: rotX(0.1 + i * 0.05) });
        P(9.4, 3.0, 0.32, tx, by - 0.14, bz + 2.78, { name: 'DelaySpeakerGrille', color: [34, 34, 48], mat: 'Metal', collide: false, castShadow: false });
        sphereGlow(tx, by - 1.55, bz + 2.82, 1.15, COL.neonGold, { name: 'DelaySpeakerBadge', transparency: 0.12 });
      }
      P(11.6, 0.6, 5.8, tx, 38.8, tz + 1.2, { name: 'DelaySpeakerTop', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
      NEON(3.2, 0.3, 0.3, tx, 40.9, tz + 1.4, COL.neonGold, { name: 'FX_Pulse_DelayBeacon' });
      sphereGlow(tx, 41.55, tz, 1.6, COL.neonGold, { name: 'DelayTowerBeacon' });
    }
  });
}

// ---------------------------------------------------------------------------
// VIP lounges: raised terraces, luxe sofas, cabanas, fire bowls, rope barriers
// ---------------------------------------------------------------------------
const VIP_FLOOR = 1.5;

function makeSofa(x, z, floorY, width = 24, opts = {}) {
  const fabric = [58, 32, 86], fabricDark = [34, 26, 52], cushion = [88, 54, 124];
  const cw = width / 3;
  // feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P(1.2, 0.9, 1.2, x + sx * (width / 2 - 1.6), floorY + 0.45, z + sz * 3.6, { name: 'SofaFoot', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  }
  // base, seat and back
  P(width, 2.35, 9.2, x, floorY + 1.6, z, { name: 'SofaBase', color: fabricDark, mat: 'Fabric', collide: true, touch: false });
  P(width, 5.4, 2.3, x, floorY + 4.15, z + 4.45, { name: 'SofaBack', color: fabric, mat: 'Fabric', collide: true, touch: false });
  for (const sx of [-1, 1]) {
    P(2.1, 4.6, 9.4, x + sx * (width / 2 + 0.95), floorY + 2.85, z, { name: 'SofaArm', color: fabric, mat: 'Fabric', collide: true, touch: false });
    P(2.4, 0.26, 9.7, x + sx * (width / 2 + 0.95), floorY + 5.2, z, { name: 'SofaArmTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    // accent cushions leaning on the arms
    P(3.2, 3.3, 1.4, x + sx * (width / 2 - 3.1), floorY + 4.7, z + 2.75, { name: 'SofaAccentPillow', color: sx === 1 ? COL.cushionGold : [118, 74, 164], mat: 'Fabric', collide: false, castShadow: false, r: rotZ(sx * 0.18) });
  }
  for (let i = 0; i < 3; i++) {
    const cx = x - width / 2 + cw * (i + 0.5);
    P(cw - 1.0, 1.05, 8.0, cx, floorY + 3.2, z - 0.05, { name: 'SofaSeatCushion', color: cushion, mat: 'Fabric', collide: true, touch: false });
    P(cw - 1.4, 3.1, 1.3, cx, floorY + 5.45, z + 3.2, { name: 'SofaBackPillow', color: i % 2 === 0 ? cushion : fabric, mat: 'Fabric', collide: false, castShadow: false, r: rotX(-0.14) });
  }
  // gold top rail along the sofa back
  P(width + 4.0, 0.36, 0.46, x, floorY + 6.92, z + 5.35, { name: 'SofaGoldRail', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
}

function loungeTable(x, z, floorY, opts = {}) {
  CY(x, floorY + 0.95, z, 3.0, 1.9, { name: 'LoungeTableBase', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  CY(x, floorY + 2.25, z, 1.1, 2.6, { name: 'LoungeTableStem', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  CY(x, floorY + 3.6, z, 7.6, 0.42, { name: 'LoungeTableTop', color: [30, 20, 44], mat: 'Marble', collide: true, touch: false });
  CY(x, floorY + 3.84, z, 8.0, 0.18, { name: 'LoungeTableRim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  const lant = CY(x - 1.9, floorY + 4.55, z - 0.4, 1.7, 1.45, { name: 'FX_Pulse_TableLantern', color: COL.neonWarm, mat: 'Neon', collide: false, castShadow: false });
  CY(x - 1.9, floorY + 5.4, z - 0.4, 2.0, 0.22, { name: 'TableLanternCap', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  CY(x - 1.9, floorY + 3.86, z - 0.4, 2.0, 0.12, { name: 'TableLanternBase', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  if (opts.light) addPointLight(lant, { name: 'FX_LanternLight', brightness: 1.1, range: 16, color: COL.neonWarm });
  // champagne bucket with two bottles
  CY(x + 2.1, floorY + 4.38, z + 0.5, 1.7, 1.9, { name: 'ChampagneBucket', color: COL.steel, mat: 'Metal', collide: false, castShadow: false });
  CY(x + 1.8, floorY + 5.45, z + 0.7, 0.55, 1.5, { name: 'ChampagneBottle', color: [30, 52, 44], mat: 'Glass', collide: false, castShadow: false, reflectance: 0.3 });
  CY(x + 2.45, floorY + 5.55, z + 0.2, 0.55, 1.6, { name: 'ChampagneBottle', color: [44, 30, 56], mat: 'Glass', collide: false, castShadow: false, reflectance: 0.3 });
  sphereGlow(x + 1.8, floorY + 6.25, z + 0.7, 0.55, COL.goldLight, { name: 'ChampagneFoil', mat: 'Metal', transparency: 0 });
}

function makeCabana(x, z, floorY, opts = {}) {
  const half = 13.4, h = 17.0;
  const fabric = [40, 24, 62], trim = [98, 62, 140];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P(0.95, h, 0.95, x + sx * half, floorY + h / 2, z + sz * half, { name: 'CabanaPost', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    P(1.6, 0.9, 1.6, x + sx * half, floorY + 0.45, z + sz * half, { name: 'CabanaPostFoot', color: COL.charcoal, mat: 'Marble', collide: false, castShadow: false });
    sphereGlow(x + sx * half, floorY + h + 0.15, z + sz * half, 1.25, COL.goldLight, { name: 'CabanaPostFinial', mat: 'Metal', transparency: 0 });
  }
  // layered roof
  P(half * 2 + 2.0, 0.82, half * 2 + 2.0, x, floorY + h + 0.5, z, { name: 'CabanaRoof', color: fabric, mat: 'Fabric', collide: false, castShadow: true });
  P(half * 2 + 2.8, 0.36, half * 2 + 2.8, x, floorY + h + 0.98, z, { name: 'CabanaRoofTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  P(half * 2 - 3.0, 0.55, half * 2 - 3.0, x, floorY + h + 1.42, z, { name: 'CabanaRoofUpper', color: [54, 32, 82], mat: 'Fabric', collide: false, castShadow: false });
  P(6.4, 0.45, 6.4, x, floorY + h + 1.85, z, { name: 'CabanaRoofCrown', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  sphereGlow(x, floorY + h + 2.5, z, 2.2, COL.goldLight, { name: 'CabanaRoofFinial', mat: 'Metal', transparency: 0 });
  // front valance facing the stage (-Z) and the back curtain
  P(half * 2 - 1.2, 1.2, 0.42, x, floorY + h - 0.15, z - half, { name: 'CabanaValance', color: trim, mat: 'Fabric', collide: false, castShadow: false });
  NEON(half * 2 - 2.4, 0.2, 0.26, x, floorY + h - 0.86, z - half - 0.1, COL.neonGold, { name: 'FX_Pulse_CabanaLED', transparency: 0.05 });
  for (let i = 0; i < 5; i++) {
    P(2.0, 14.6, 0.36, x - half + 2.8 + i * 5.2, floorY + 8.7, z + half - 0.2, { name: 'CabanaBackCurtain', color: i % 2 === 0 ? trim : [70, 44, 104], mat: 'Fabric', transparency: 0.18, collide: false, castShadow: false });
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      P(0.36, 14.2, 2.6, x + sx * (half - 0.15), floorY + 8.9, z - half + 2.4 + i * 3.2, { name: 'CabanaSideCurtain', color: i === 0 ? trim : [66, 42, 100], mat: 'Fabric', transparency: 0.22, collide: false, castShadow: false });
    }
  }
  // hanging lantern inside the cabana
  TUBE([x, floorY + h - 0.3, z], [x, floorY + 13.9, z], 0.26, { name: 'CabanaLanternChain', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  const lant = sphereGlow(x, floorY + 13.0, z, 2.4, COL.neonWarm, { name: 'FX_Pulse_CabanaLantern', transparency: 0.03 });
  if (opts.light) addPointLight(lant, { name: 'FX_LanternLight', brightness: 1.8, range: 26, color: COL.neonWarm });
}

function ropeRun(x, z1, z2, baseY, opts = {}) {
  const a = Math.min(z1, z2), b = Math.max(z1, z2);
  const spans = Math.max(1, Math.round((b - a) / 11));
  const ropeColor = [64, 24, 98];
  const pts = [];
  for (let i = 0; i <= spans; i++) pts.push(a + ((b - a) * i) / spans);
  for (let i = 0; i <= spans; i++) {
    const pz = pts[i];
    CY(x, baseY + 0.12, pz, 1.9, 0.24, { name: 'RopeStanchionFoot', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    CY(x, baseY + 2.5, pz, 0.72, 4.8, { name: 'RopeStanchion', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    sphereGlow(x, baseY + 5.15, pz, 1.15, COL.goldLight, { name: 'RopeStanchionGlobe', mat: 'Metal', transparency: 0 });
    if (i < spans) {
      const pz2 = pts[i + 1], midZ = (pz + pz2) / 2;
      TUBE([x, baseY + 4.3, pz], [x, baseY + 3.35, midZ], 0.55, { name: 'VelvetRope', color: ropeColor, mat: 'Fabric', collide: false, touch: false, castShadow: false });
      TUBE([x, baseY + 3.35, midZ], [x, baseY + 4.3, pz2], 0.55, { name: 'VelvetRope', color: ropeColor, mat: 'Fabric', collide: false, touch: false, castShadow: false });
    }
  }
  BEAM([x, baseY + 2.2, a], [x, baseY + 2.2, b], 0.55, 4.4, {
    name: 'RopeCollider', transparency: 1, color: COL.white, mat: 'SmoothPlastic', collide: true, touch: false, castShadow: false,
  });
}

function vipSign(x, y, z, side) {
  const board = P(0.85, 5.4, 13.5, x, y, z, { name: 'VIP_Sign', color: COL.ink, mat: 'SmoothPlastic', collide: false, castShadow: false });
  addSign(board, side > 0 ? FACE.Left : FACE.Right, [
    { text: 'VIP', font: FONT.Display, color: COL.neonGold, xs: 1, ys: 1, name: 'VIP_Text' },
  ], { canvasW: 640, canvasH: 256, name: 'VIP_Gui' });
  for (const dy of [-3.1, 3.1]) P(0.85, 0.75, 14.4, x, y + dy, z, { name: 'VIP_SignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  for (const dz of [-7.05, 7.05]) P(0.9, 5.4, 0.75, x, y, z + dz, { name: 'VIP_SignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
  const postH = Math.max(1, y - 2.7 - VIP_FLOOR);
  P(0.6, postH, 0.6, x, VIP_FLOOR + postH / 2, z, { name: 'VIP_SignPost', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  P(1.5, 0.35, 1.5, x, VIP_FLOOR + 0.18, z, { name: 'VIP_SignFoot', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
}

function buildVipLounges() {
  for (const side of [-1, 1]) {
    withModel(side < 0 ? 'VIP_Lounge_Left' : 'VIP_Lounge_Right', () => {
      const cx = side * 207;
      // raised terrace
      P(88, 1.7, 144, cx, 0.65, -34, { name: 'VIP_Terrace', color: [24, 20, 36], mat: 'Slate', collide: true, touch: false });
      P(88, 0.16, 8, cx, 1.55, -34, { name: 'VIP_CenterRunner', color: [44, 30, 66], mat: 'Slate', collide: false, touch: false, castShadow: false });
      // gold / violet border inlays
      NEON(0.5, 0.08, 140, side * 163.2, 1.56, -34, COL.purple, { name: 'FX_Pulse_VIPEdge', transparency: 0.2 });
      P(2.0, 0.1, 142, side * 164.6, 1.56, -34, { name: 'VIP_GoldInlay', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
      P(86, 0.1, 2.0, cx, 1.56, -104.8, { name: 'VIP_GoldInlay', color: COL.goldDeep, mat: 'Metal', collide: false, touch: false, castShadow: false });
      // entry steps from the plaza
      for (const ez of [-55, 11]) {
        P(5.0, 0.9, 25, side * 161.8, 0.5, ez, { name: 'VIP_EntryStep', color: [36, 30, 52], mat: 'Slate', collide: true, touch: false });
        NEON(0.34, 0.2, 23, side * 159.4, 0.78, ez, COL.neonGold, { name: 'FX_Pulse_VIPStepLED', transparency: 0.05 });
      }

      // sofa pods: 2 columns x 3 rows facing the stage
      const podRows = [-82, -32, 18];
      const podCols = [184, 228];
      for (let r = 0; r < podRows.length; r++) {
        for (let c = 0; c < podCols.length; c++) {
          const sx = side * podCols[c];
          const sz = podRows[r];
          makeSofa(sx, sz, VIP_FLOOR, 24);
          loungeTable(sx, sz - 9.8, VIP_FLOOR, { light: r === 1 && c === 0 });
          // small planter divider between pods
          if (r < 2) {
            P(18, 0.4, 1.0, sx, VIP_FLOOR + 0.2, sz + 21.5, { name: 'VIP_Divider', color: [44, 34, 62], mat: 'Slate', collide: false, castShadow: false });
          }
        }
      }
      // cabanas over select outer pods
      makeCabana(side * 228, -82.5, VIP_FLOOR, { light: true });
      makeCabana(side * 228, 17.5, VIP_FLOOR, { light: false });
      makeCabana(side * 184, 17.5, VIP_FLOOR, { light: true });

      // fire bowls along the central aisle
      for (const [i, fz] of [-98, -7, 32].entries()) {
        brazier(side * 206, fz, VIP_FLOOR, 5.0, 4.0, { light: i !== 1, fireSize: 6.2, range: 26, brightness: 1.7, pedestalColor: COL.charcoal, pedestalMat: 'Marble' });
      }

      // velvet rope line along the plaza side, leaving the two entrances open
      ropeRun(side * 165.4, -101, -67.5, VIP_FLOOR);
      ropeRun(side * 165.4, -42.5, 2.0, VIP_FLOOR);
      ropeRun(side * 165.4, 20.0, 34.0, VIP_FLOOR);
      // VIP plaques over the main entrance
      vipSign(side * 164.6, VIP_FLOOR + 9.8, -55, side);
      // front railing at the +Z edge of the terrace
      crowdBarrier(side * 164.5, 38.0, side * 250.5, 38.0, VIP_FLOOR, { height: 4.4 });
      // side and back gold trim
      P(86, 0.14, 1.0, cx, 1.6, 37.3, { name: 'VIP_FrontGoldTrim', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
    });
  }
}

// ---------------------------------------------------------------------------
// Perimeter: gilded iron fence and lantern pillars around the venue
// ---------------------------------------------------------------------------
function buildPerimeterFence() {
  withModel('Perimeter_Fence', () => {
    // long side runs
    for (const s of [-1, 1]) {
      fenceRun(s * 256, -108, s * 256, 250, 0.0, { spacing: 34, lightEvery: 3, lightOffset: s > 0 ? 1 : 0 });
      // back return behind the VIP terraces (stops at the stage wings)
      fenceRun(s * 151, -108, s * 256, -108, 0.0, { spacing: 35, lightEvery: 3, lightOffset: 1 });
    }
    // front runs flanking the great gate (the gate wing walls bridge columns to fence)
    fenceRun(-256, 250, -44, 250, 0.0, { spacing: 33, lightEvery: 3, lightOffset: 1 });
    fenceRun(44, 250, 256, 250, 0.0, { spacing: 33, lightEvery: 3, lightOffset: 2 });
    // corner lanterns just inside the venue
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      groundLantern(sx * 249, sz > 0 ? 243 : -101, 0.0, { scale: 1.35, light: true, range: 28, brightness: 1.5 });
    }
  });
}

// ---------------------------------------------------------------------------
// Grand entrance gate, LH CLUB marquee and check-in kiosks
// ---------------------------------------------------------------------------
function buildEntranceGate() {
  withModel('Entrance_Gate_CheckIn', () => {
    const gz = 248.4;
    // threshold plate and red-violet carpet through the gate
    P(54, 0.22, 9, 0, 0.11, gz + 0.4, { name: 'GateThreshold', color: [36, 30, 50], mat: 'Slate', collide: true, touch: false });
    P(22, 0.12, 18, 0, 0.66, 258, { name: 'GateCarpet', color: [64, 22, 58], mat: 'Fabric', collide: false, touch: false, castShadow: false });
    for (const s of [-1, 1]) {
      P(1.6, 0.1, 18, s * 11.8, 0.68, 258, { name: 'GateCarpetTrim', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
      // gate columns
      column(s * 27.6, gz, 0.0, 25.0, 4.6, { mat: 'Marble', color: COL.marble });
      P(9.2, 2.6, 9.2, s * 27.6, 1.3, gz, { name: 'GateColumnBase', color: COL.charcoal, mat: 'Slate', collide: true, touch: false });
      P(9.8, 0.4, 9.8, s * 27.6, 2.6, gz, { name: 'GateColumnBaseTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      // short stone plinths linking the columns to the front fence
      P(6.0, 2.4, 4.2, s * 36.0, 1.2, 249.2, { name: 'GateWingWall', color: COL.charcoal, mat: 'Granite', collide: true, touch: false });
      P(16.4, 0.55, 4.8, s * 36.0, 2.55, 249.2, { name: 'GateWingCap', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(s * 36.0, 4.1, 249.2, 3.2, COL.neonGold, { name: 'GateWingGlobe', transparency: 0.03 });
      P(2.4, 1.2, 2.4, s * 36.0, 3.15, 249.2, { name: 'GateWingGlobeBase', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      // big glowing urns beside the passage
      groundLantern(s * 20.8, gz - 4.6, 0.0, { scale: 1.5, light: true, range: 30, brightness: 1.8 });
    }

    // entablature and double-sided marquee
    P(64, 1.0, 5.8, 0, 25.1, gz, { name: 'GateCorniceBase', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    P(62, 5.6, 5.0, 0, 28.1, gz, { name: 'GateEntablature', color: [20, 16, 34], mat: 'Slate', collide: false, castShadow: true });
    const board = P(52, 4.72, 5.55, 0, 28.1, gz, { name: 'GateMarquee', color: [11, 9, 24], mat: 'SmoothPlastic', collide: false, castShadow: false });
    const labelsBack = [
      { text: 'LH CLUB', font: FONT.Display, color: [255, 240, 204], xs: 1, ys: 0.72, py: 0.02, name: 'GateTitle' },
      { text: 'BEACH PARTY', font: FONT.Sans, color: COL.goldLight, xs: 1, ys: 0.19, py: 0.75, name: 'GateSubtitle' },
    ];
    const labelsFront = [
      { text: 'LH CLUB', font: FONT.Display, color: [255, 240, 204], xs: 1, ys: 0.72, py: 0.02, name: 'GateTitleIn' },
      { text: 'WELCOME • STAGE • VIP • BAR', font: FONT.Sans, color: COL.goldLight, xs: 1, ys: 0.18, py: 0.75, name: 'GateSubtitleIn' },
    ];
    addSign(board, FACE.Back, labelsBack, { canvasW: 1560, canvasH: 142, name: 'GateGuiOutside' });
    addSign(board, FACE.Front, labelsFront, { canvasW: 1560, canvasH: 142, name: 'GateGuiInside' });
    addPointLight(board, { name: 'GateSignLight', brightness: 1.8, range: 34, color: COL.neonGold });
    // gold frame around the marquee
    P(55.4, 0.62, 6.0, 0, 30.78, gz, { name: 'GateMarqueeTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    P(55.4, 0.62, 6.0, 0, 25.42, gz, { name: 'GateMarqueeTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    for (const s of [-1, 1]) P(0.62, 4.95, 6.0, s * 26.32, 28.1, gz, { name: 'GateMarqueeTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    P(66, 0.85, 6.3, 0, 31.4, gz, { name: 'GateRoofCornice', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    // upper pediment slab
    P(46, 2.4, 4.8, 0, 33.0, gz, { name: 'GatePediment', color: [25, 20, 42], mat: 'Slate', collide: false, castShadow: true });
    P(48, 0.5, 5.3, 0, 34.42, gz, { name: 'GatePedimentTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    // crest medallion, readable from both sides
    const my = 41.5;
    DISC_Z(0, my, gz, 12.8, 2.6, { name: 'GateMedallion', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    DISC_Z(0, my, gz + 1.0, 10.8, 1.3, { name: 'GateMedallionFaceOut', color: [20, 12, 42], mat: 'SmoothPlastic', collide: false, castShadow: false });
    DISC_Z(0, my, gz - 1.0, 10.8, 1.3, { name: 'GateMedallionFaceIn', color: [20, 12, 42], mat: 'SmoothPlastic', collide: false, castShadow: false });
    const medOut = P(7.6, 6.6, 0.5, 0, my, gz + 1.95, { name: 'GateMedallionLHOut', color: [16, 9, 34], mat: 'SmoothPlastic', collide: false, castShadow: false });
    addSign(medOut, FACE.Back, [{ text: 'LH', font: FONT.Display, color: [255, 244, 214], xs: 1, ys: 1, name: 'GateMedallionTextOut' }], { canvasW: 420, canvasH: 360, name: 'GateMedallionGuiOut' });
    const medIn = P(7.6, 6.6, 0.5, 0, my, gz - 1.95, { name: 'GateMedallionLHIn', color: [16, 9, 34], mat: 'SmoothPlastic', collide: false, castShadow: false });
    addSign(medIn, FACE.Front, [{ text: 'LH', font: FONT.Display, color: [255, 244, 214], xs: 1, ys: 1, name: 'GateMedallionTextIn' }], { canvasW: 420, canvasH: 360, name: 'GateMedallionGuiIn' });
    // crown fan above the medallion
    for (let i = -2; i <= 2; i++) {
      LEAF([i * 2.0, 47.4, gz], [i * 3.9, 53.2 - Math.abs(i) * 2.2, gz], 2.2, 1.25, { name: 'GateCrownLeaf', color: i === 0 ? COL.goldLight : COL.gold, mat: 'Metal', collide: false, castShadow: false });
    }
    sphereGlow(0, 54.0, gz, 2.4, COL.neonGold, { name: 'FX_Pulse_GateTip' });
    // side scrolls on the pediment
    for (const s of [-1, 1]) {
      DISC_Z(s * 17.2, 35.6, gz + 0.5, 5.6, 1.6, { name: 'GateVolute', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      DISC_Z(s * 17.2, 35.6, gz + 1.3, 3.0, 1.0, { name: 'GateVoluteInner', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      TUBE([s * 22.5, 33.4, gz + 0.4], [s * 17.2, 35.6, gz + 0.4], 1.4, { name: 'GateScroll', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }

    // ---- check-in kiosks facing the spawn ----
    for (const s of [-1, 1]) {
      const kx = s * 41.0, kz = 237.0;
      P(11.5, 1.1, 8.5, kx, 0.55, kz, { name: 'CheckInPlatform', color: [38, 32, 54], mat: 'Slate', collide: true, touch: false });
      NEON(10.2, 0.22, 0.25, kx, 1.12, kz - 4.2, COL.neonGold, { name: 'FX_Pulse_CheckInStep' });
      P(10.5, 8.6, 7.2, kx, 5.6, kz, { name: 'CheckInBooth', color: [22, 18, 36], mat: 'SmoothPlastic', collide: true, touch: false });
      P(11.2, 0.55, 8.0, kx, 10.15, kz, { name: 'CheckInCornice', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      P(12.6, 0.7, 9.6, kx, 10.82, kz, { name: 'CheckInRoof', color: COL.charcoal, mat: 'Fabric', collide: false, castShadow: true });
      P(12.9, 0.22, 9.9, kx, 11.25, kz, { name: 'CheckInRoofTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      // front counter facing -Z and a glowing service window
      P(11.4, 1.2, 2.2, kx, 2.5, kz - 4.15, { name: 'CheckInCounter', color: [34, 26, 52], mat: 'Marble', collide: true, touch: false });
      P(11.8, 0.3, 2.6, kx, 3.2, kz - 4.2, { name: 'CheckInCounterTop', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(8.4, 4.2, 0.4, kx, 6.5, kz - 3.68, { name: 'CheckInWindow', color: [34, 76, 132], mat: 'Glass', transparency: 0.35, reflectance: 0.4, collide: false, castShadow: false });
      for (const dx of [-4.7, 4.7]) P(0.7, 7.8, 0.75, kx + dx, 5.6, kz - 3.66, { name: 'CheckInTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      P(9.6, 0.65, 0.75, kx, 8.85, kz - 3.66, { name: 'CheckInTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(9.2, 0.55, 0.6, kx, 4.35, kz - 3.66, { name: 'CheckInTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      // round check-in sign crowning the kiosk
      const sign = P(10.2, 2.5, 0.6, kx, 12.85, kz - 4.2, { name: 'CheckInSign', color: COL.ink, mat: 'SmoothPlastic', collide: false, castShadow: false });
      addSign(sign, FACE.Front, [{ text: 'CHECK-IN', font: FONT.Sans, color: COL.neonGold, xs: 1, ys: 1, name: 'CheckInText' }], { canvasW: 640, canvasH: 160, name: 'CheckInGui' });
      P(11.0, 0.45, 0.9, kx, 14.3, kz - 4.2, { name: 'CheckInSignTop', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(11.0, 0.45, 0.9, kx, 11.4, kz - 4.2, { name: 'CheckInSignBottom', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      // small queue barrier beside each kiosk
      crowdBarrier(kx, kz - 8.2, kx - s * 14, kz - 8.2, 0.0, { height: 4.2 });
    }
  });
}

// Transform a local offset by a pure-yaw rotation matrix around a world point.
function localPoint(px, py, pz, r, lx, ly, lz) {
  return [px + r[0] * lx + r[2] * lz, py + ly, pz + r[6] * lx + r[8] * lz];
}
// Part placed at a local offset of a rotated assembly.
function PL(sx, sy, sz, px, py, pz, r, lx, ly, lz, opts = {}) {
  return PC(sx, sy, sz, cf(px + r[0] * lx + r[2] * lz, py + ly, pz + r[6] * lx + r[8] * lz, r), opts);
}

function gardenBed(x, z, w, d, baseY, seed) {
  const rng = seeded(seed * 65537 + 3);
  P(w + 1.8, 0.5, d + 1.8, x, baseY + 0.14, z, { name: 'GardenBedStone', color: [62, 58, 78], mat: 'Granite', collide: false, touch: false, castShadow: false });
  P(w, 0.62, d, x, baseY + 0.32, z, { name: 'GardenBedGrass', color: COL.grassDark, mat: 'Grass', collide: true, touch: false, castShadow: false });
  const n = Math.max(3, Math.round(w / 5.2));
  for (let i = 0; i < n; i++) {
    const bx = x - w / 2 + (w * (i + 0.5)) / n + (rng() - 0.5) * 2.6;
    const bz = z + (rng() - 0.5) * (d - 2.6);
    const s = 2.4 + rng() * 2.4;
    BALL(bx, baseY + 1.0 + rng() * 0.9, bz, s * 1.2, s, s * 1.05, {
      name: 'GardenBush', color: i % 3 === 0 ? COL.leafLight : (i % 2 === 0 ? COL.grass : COL.leafDark), mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false,
    });
    const fl = 1 + Math.floor(rng() * 3);
    for (let k = 0; k < fl; k++) {
      const fc = [COL.pink, COL.yellow, COL.magenta, COL.warmWhite, COL.cyan][Math.floor(rng() * 5)];
      sphereGlow(bx + (rng() - 0.5) * s, baseY + 2.2 + rng() * 1.0, bz + (rng() - 0.5) * s * 0.8, 0.6 + rng() * 0.45, fc, {
        name: 'GardenFlower', mat: 'SmoothPlastic', transparency: 0, castShadow: false, collide: false, touch: false,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Entrance garden: promenade string lights, planters, garden beds and spawn
// ---------------------------------------------------------------------------
function buildPromenadeGarden() {
  withModel('Entrance_Promenade_Garden', () => {
    // overhead festival string lights across the promenade
    const stringZs = [122, 148, 174, 200, 226];
    const bulbCols = [COL.neonWarm, COL.goldLight, COL.neonWarm, COL.pink, COL.neonWarm, COL.ice];
    stringZs.forEach((sz, si) => {
      for (const s of [-1, 1]) {
        const px = s * 26.5;
        CY(px, 0.3, sz, 1.9, 0.6, { name: 'StringPoleBase', color: COL.charcoal, mat: 'Slate', collide: false, castShadow: false });
        CY(px, 6.5, sz, 0.72, 12.6, { name: 'StringPole', color: COL.iron, mat: 'Metal', collide: true, touch: false, castShadow: false });
        CY(px, 3.4, sz, 0.95, 0.4, { name: 'StringPoleCollar', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
        CY(px, 12.3, sz, 0.95, 0.4, { name: 'StringPoleCollar', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
        sphereGlow(px, 13.2, sz, 1.15, COL.goldLight, { name: 'StringPoleFinial', mat: 'Metal', transparency: 0 });
      }
      const sag = 3.5, yEnd = 12.45, span = 26.5 * 2;
      const at = (t) => [-26.5 + span * t, yEnd - sag * 4 * t * (1 - t), sz];
      for (let i = 0; i < 10; i++) {
        TUBE(at(i / 10), at((i + 1) / 10), 0.16, { name: 'StringCable', color: [28, 26, 36], mat: 'SmoothPlastic', collide: false, touch: false, castShadow: false });
      }
      for (let i = 0; i < 13; i++) {
        const t = 0.07 + (i / 12) * 0.86;
        const p = at(t);
        const bulb = sphereGlow(p[0], p[1] - 0.42, p[2], 1.02, bulbCols[(i + si * 2) % bulbCols.length], { name: 'FX_Pulse_StringBulb', transparency: 0.03 });
        CY(p[0], p[1] - 0.18, p[2], 0.3, 0.4, { name: 'StringSocket', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
        if (si % 2 === 0 && (i === 3 || i === 9)) addPointLight(bulb, { name: 'FX_LanternLight', brightness: 1.1, range: 24, color: COL.neonWarm });
      }
    });

    // promenade lanterns and planters (interleaved)
    for (const s of [-1, 1]) {
      for (const [i, lz] of [116, 146, 176, 206, 234].entries()) {
        groundLantern(s * 23.2, lz, 0.0, { scale: 1.0, light: i % 2 === 1 && s > 0, range: 22, brightness: 1.25 });
      }
      for (const [i, pz] of [131, 161, 191, 221].entries()) {
        planterBox(s * 27.2, pz, 0.0, { w: 9.2, d: 4.6, seed: 50 + i * 7 + (s > 0 ? 3 : 0) });
      }
    }

    // large flower beds along the front fence and the plaza corners
    gardenBed(103, 242.3, 68, 6.2, 0.0, 11);
    gardenBed(-103, 242.3, 68, 6.2, 0.0, 12);
    gardenBed(104, 107.5, 34, 6.2, 0.0, 13);
    gardenBed(-104, 107.5, 34, 6.2, 0.0, 14);
    gardenBed(128, 74.5, 6, 24, 0.0, 15);
    gardenBed(-128, 74.5, 6, 24, 0.0, 16);

    // stepping-stone pads across the grass-less sand corners
    for (let i = 0; i < 5; i++) {
      for (const s of [-1, 1]) {
        CY(s * (38 + i * 10), 0.08, 100 + i * 9, 5.4, 0.16, { name: 'GardenSteppingStone', color: [64, 58, 80], mat: 'Slate', collide: false, touch: false, castShadow: false });
      }
    }

    // Welcome gate to the outside approach path
    P(20, 0.7, 78, 0, 0.1, 290, { name: 'ApproachPath', color: [42, 36, 54], mat: 'Slate', collide: true, touch: false });
    for (const s of [-1, 1]) {
      NEON(0.42, 0.08, 72, s * 8.6, 0.47, 290, COL.purple, { name: 'FX_Pulse_ApproachLine', transparency: 0.25 });
      P(1.1, 0.1, 74, s * 10.2, 0.47, 290, { name: 'ApproachGoldInlay', color: COL.gold, mat: 'Metal', collide: false, touch: false, castShadow: false });
    }
    for (let i = 0; i < 4; i++) {
      groundLantern(i % 2 === 0 ? -14.5 : 14.5, 266 + i * 18, 0.0, { scale: 1.25, light: i % 2 === 0, range: 26, brightness: 1.4 });
    }
    for (let i = 0; i < 3; i++) {
      P(3.4, 0.09, 3.4, 0, 0.46, 266 + i * 24, { name: 'ApproachGoldDiamond', color: COL.goldLight, mat: 'Metal', collide: false, touch: false, castShadow: false, r: rotY(Math.PI / 4) });
    }
  });
}

// ---------------------------------------------------------------------------
// Tiki bar: thatched roof, stocked back bar, bar stools and glowing sign
// ---------------------------------------------------------------------------
function buildTikiBar() {
  withModel('Tiki_Bar', () => {
    const deckY = 1.0;
    // raised wooden deck
    P(92, 1.2, 86, 198, 0.4, 185, { name: 'BarDeck', color: [80, 54, 36], mat: 'WoodPlanks', collide: true, touch: false });
    P(92.8, 0.35, 6.0, 198, 0.95, 142.6, { name: 'BarDeckFrontTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    NEON(88, 0.16, 0.26, 198, 1.12, 142.2, COL.neonGold, { name: 'FX_Pulse_BarDeckLED', transparency: 0.05 });
    // entry step from the connector path
    P(42, 0.82, 3.2, 196, 0.41, 140.9, { name: 'BarEntryStep', color: [44, 34, 50], mat: 'Slate', collide: true, touch: false });
    NEON(40, 0.2, 0.22, 196, 0.84, 139.35, COL.neonGold, { name: 'StepLED', transparency: 0.05 });
    // deck plank accent strips
    for (let i = 0; i < 5; i++) {
      P(0.35, 0.06, 74, 192.5 + i * 2.8, 1.035, 186, { name: 'DeckPlankLine', color: [54, 36, 28], mat: 'Wood', collide: false, castShadow: false, touch: false });
    }

    // ---- U-shaped bar counter ----
    const counterColor = [58, 36, 28], counterDark = [40, 26, 22];
    // front counter
    P(44, 4.0, 3.4, 196, deckY + 2.0, 166.2, { name: 'BarCounterFront', color: counterColor, mat: 'WoodPlanks', collide: true, touch: false });
    P(47.4, 0.58, 5.2, 196, deckY + 4.29, 166.2, { name: 'BarCounterTop', color: [38, 24, 34], mat: 'Marble', collide: true, touch: false });
    P(48.0, 0.28, 5.8, 196, deckY + 4.7, 166.2, { name: 'BarCounterGoldRim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    NEON(42.0, 0.22, 0.24, 196, deckY + 0.62, 164.45, COL.neonGold, { name: 'FX_Pulse_BarCounterLED', transparency: 0.05 });
    P(42.0, 0.55, 0.3, 196, deckY + 1.65, 164.44, { name: 'BarCounterInlay', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    // carved front panels
    for (let i = 0; i < 4; i++) {
      const px = 177.5 + i * 12.3;
      P(9.4, 2.2, 0.28, px, deckY + 2.6, 164.38, { name: 'BarCounterPanel', color: counterDark, mat: 'WoodPlanks', collide: false, castShadow: false });
      P(7.4, 0.34, 0.3, px, deckY + 3.35, 164.2, { name: 'BarCounterCarving', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }
    // side counters returning to the back bar
    for (const s of [-1, 1]) {
      const sx = 196 + s * 22.4;
      P(3.4, 4.0, 27.5, sx, deckY + 2.0, 179.4, { name: 'BarCounterSide', color: counterColor, mat: 'WoodPlanks', collide: true, touch: false });
      P(5.2, 0.58, 28.0, sx, deckY + 4.29, 179.4, { name: 'BarCounterSideTop', color: [38, 24, 34], mat: 'Marble', collide: true, touch: false });
      P(5.8, 0.28, 28.4, sx, deckY + 4.7, 179.4, { name: 'BarCounterSideRim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    }
    // beer taps
    for (const tx of [188, 196, 204]) {
      CY(tx, deckY + 5.45, 167.0, 0.72, 1.3, { name: 'BeerTapTower', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(0.45, 2.0, 0.45, tx, deckY + 6.9, 167.2, { name: 'BeerTapHandle', color: [24, 22, 32], mat: 'SmoothPlastic', collide: false, castShadow: false, r: rotX(-0.25) });
      sphereGlow(tx, deckY + 7.92, 167.44, 0.62, COL.neonGold, { name: 'BeerTapKnob' });
    }
    // hanging stem glasses above the bar
    for (let i = 0; i < 8; i++) {
      const gx = 178.5 + i * 5.0;
      TUBE([gx, deckY + 10.6, 166.4], [gx, deckY + 9.5, 166.4], 0.5, { name: 'GlassBowl', color: COL.ice, mat: 'Glass', transparency: 0.35, reflectance: 0.4, collide: false, castShadow: false });
      TUBE([gx, deckY + 9.5, 166.4], [gx, deckY + 8.85, 166.4], 0.16, { name: 'GlassStem', color: COL.ice, mat: 'Glass', transparency: 0.3, collide: false, castShadow: false });
      CY(gx, deckY + 8.82, 166.4, 0.8, 0.12, { name: 'GlassFoot', color: COL.ice, mat: 'Glass', transparency: 0.3, collide: false, castShadow: false });
    }

    // ---- back bar with glowing mirror and bottle shelves ----
    P(46, 7.2, 3.0, 196, deckY + 3.6, 194.2, { name: 'BackBarCabinet', color: counterDark, mat: 'WoodPlanks', collide: true, touch: false });
    P(48.2, 0.55, 3.8, 196, deckY + 7.48, 194.2, { name: 'BackBarCornice', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    P(43.6, 6.1, 0.28, 196, deckY + 4.6, 192.62, { name: 'BackBarMirror', color: [64, 104, 156], mat: 'Glass', transparency: 0.42, reflectance: 0.55, collide: false, castShadow: false });
    const bottleCols = [[255, 160, 58], [92, 214, 255], [255, 104, 186], [112, 230, 138], [176, 112, 255], [250, 238, 210], [255, 96, 96], [120, 160, 255]];
    for (let s = 0; s < 3; s++) {
      const sy = deckY + 2.9 + s * 1.75;
      P(43.4, 0.34, 1.5, 196, sy, 191.95, { name: 'BackBarShelf', color: [94, 62, 42], mat: 'Wood', collide: false, castShadow: false });
      NEON(41.6, 0.12, 0.16, 196, sy - 0.06, 191.2, COL.neonWarm, { name: 'FX_Pulse_BarShelfLED', transparency: 0.25 });
      for (let b = 0; b < 7; b++) {
        const bx = 178.2 + b * 5.9, bz = 191.6;
        const col = bottleCols[(b + s * 3) % bottleCols.length];
        const isNeon = (b + s) % 3 === 0;
        CY(bx, sy + 0.95, bz, 0.86, 1.55, { name: 'BarBottle', color: col, mat: isNeon ? 'Neon' : 'Glass', transparency: isNeon ? 0.12 : 0.22, reflectance: 0.35, collide: false, castShadow: false });
        CY(bx, sy + 1.95, bz, 0.38, 0.75, { name: 'BarBottleNeck', color: col, mat: isNeon ? 'Neon' : 'Glass', transparency: isNeon ? 0.12 : 0.22, collide: false, castShadow: false });
        CY(bx, sy + 2.38, bz, 0.45, 0.22, { name: 'BarBottleCap', color: COL.goldLight, mat: 'Metal', collide: false, castShadow: false });
      }
    }

    // ---- thatched roof structure ----
    for (const px of [170, 224]) for (const pz of [150, 202]) {
      P(1.05, 16.0, 1.05, px, deckY + 8.0, pz, { name: 'BarPost', color: COL.woodDark, mat: 'Wood', collide: true, touch: false });
      P(1.5, 0.8, 1.5, px, deckY + 0.4, pz, { name: 'BarPostFoot', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      P(1.35, 0.42, 1.35, px, deckY + 6.0, pz, { name: 'BarPostGoldBand', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    }
    // beams under the roof
    for (const bz of [150.0, 202.0]) P(62, 0.9, 0.9, 197, deckY + 16.1, bz, { name: 'BarRoofBeam', color: COL.woodDark, mat: 'Wood', collide: false, castShadow: false });
    for (const bx of [170.0, 224.0]) P(0.9, 0.9, 54, bx, deckY + 16.1, 176, { name: 'BarRoofBeam', color: COL.woodDark, mat: 'Wood', collide: false, castShadow: false });
    // layered thatch
    const thatchLayers = [
      [68, 1.2, 58, 18.95], [56, 1.35, 46, 20.4], [42, 1.45, 34, 21.8], [26, 1.35, 20, 23.1], [14, 1.1, 9, 24.2],
    ];
    thatchLayers.forEach(([w, h, d, y], i) => {
      P(w, h, d, 197, deckY + y - 1.0, 176, { name: 'BarThatch', color: i % 2 === 0 ? COL.thatch : COL.thatchDark, mat: 'Fabric', collide: false, castShadow: true });
      P(w + 0.6, 0.22, d + 0.6, 197, deckY + y - 1.0 - h / 2, 176, { name: 'BarThatchRidge', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    });
    sphereGlow(197, deckY + 24.0, 176, 2.8, COL.goldLight, { name: 'BarRoofFinial', mat: 'Metal', transparency: 0 });
    P(68.8, 1.5, 0.9, 197, deckY + 16.45, 147.6, { name: 'BarThatchFringeFront', color: COL.thatchDark, mat: 'Fabric', collide: false, castShadow: false });
    for (const s of [-1, 1]) P(0.9, 1.5, 58.5, 197 + s * 34.1, deckY + 16.45, 176, { name: 'BarThatchFringeSide', color: COL.thatchDark, mat: 'Fabric', collide: false, castShadow: false });

    // hanging LH BAR neon sign facing the plaza
    const signZ = 145.6;
    const barSign = P(29, 5.0, 0.8, 197, deckY + 13.3, signZ, { name: 'BarSign', color: [12, 9, 24], mat: 'SmoothPlastic', collide: false, castShadow: false });
    addSign(barSign, FACE.Front, [
      { text: 'LH BAR', font: FONT.Display, color: [255, 236, 194], xs: 1, ys: 0.66, py: 0.02, name: 'BarSignTitle' },
      { text: 'COCKTAILS • SUNSETS', font: FONT.Sans, color: COL.neonGold, xs: 1, ys: 0.24, py: 0.7, name: 'BarSignSub' },
    ], { canvasW: 880, canvasH: 160, name: 'BarSignGui' });
    P(30.2, 0.6, 1.1, 197, deckY + 14.25, signZ, { name: 'BarSignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    P(30.2, 0.6, 1.1, 197, deckY + 12.35, signZ, { name: 'BarSignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    for (const s of [-1, 1]) P(0.6, 2.5, 1.1, 197 + s * 14.8, deckY + 13.3, signZ, { name: 'BarSignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    for (const s of [-1, 1]) TUBE([197 + s * 10, deckY + 15.8, signZ], [197 + s * 10, deckY + 16.4, 149.5], 0.25, { name: 'BarSignChain', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    addPointLight(barSign, { name: 'FX_BarSignLight', brightness: 1.7, range: 26, color: COL.neonGold });

    // festoon bulbs under the roof
    for (const [row, bz] of [[0, 157.5], [1, 183.0]]) {
      for (let i = 0; i < 9; i++) {
        const bx = 174 + i * 5.75;
        sphereGlow(bx, deckY + 13.35, bz, 1.1, i % 3 === 0 ? COL.pink : (i % 2 === 0 ? COL.neonWarm : COL.goldLight), { name: 'FX_Pulse_StringBulb', transparency: 0.03 });
      }
      for (let i = 0; i < 8; i++) {
        TUBE([174 + i * 5.75, deckY + 13.75 - 0.3 * Math.sin((i / 8) * Math.PI), bz], [174 + (i + 1) * 5.75, deckY + 13.75 - 0.3 * Math.sin(((i + 1) / 8) * Math.PI), bz], 0.12, { name: 'BarStringCable', color: [24, 22, 32], mat: 'SmoothPlastic', collide: false, castShadow: false });
      }
      addPointLight(sphereGlow(183, deckY + 13.9, bz, 0.1, COL.neonWarm, { name: 'BarFestoonLightSource', transparency: 1 }), { name: 'FX_LanternLight', brightness: 1.7, range: 28, color: COL.neonWarm });
    }

    // five bar stools along the front counter
    for (const sx of [180, 188, 196, 204, 212]) {
      const sz = 160.7;
      CY(sx, deckY + 0.12, sz, 2.5, 0.24, { name: 'BarStoolFoot', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      CY(sx, deckY + 1.9, sz, 0.72, 3.3, { name: 'BarStoolStem', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      CY(sx, deckY + 3.92, sz, 3.0, 0.72, { name: 'BarStoolSeat', color: [64, 36, 86], mat: 'Fabric', collide: true, touch: false });
      CY(sx, deckY + 4.74, sz, 3.25, 0.26, { name: 'BarStoolSeatRim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      P(2.5, 1.25, 0.36, sx, deckY + 5.1, sz - 1.3, { name: 'BarStoolBack', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }

    // barrels and crates on the deck corners
    for (const [bx, bz] of [[236.0, 153.0], [158.5, 202.0]]) {
      CY(bx, deckY + 2.25, bz, 3.5, 4.5, { name: 'Barrel', color: COL.woodDark, mat: 'WoodPlanks', collide: true, touch: false });
      for (const hy of [1.2, 3.25, 5.3]) CY(bx, hy, bz, 3.68, 0.3, { name: 'BarrelHoop', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    }
    P(3.4, 2.8, 3.4, 232.6, deckY + 1.4, 158.8, { name: 'BarCrate', color: [92, 62, 40], mat: 'WoodPlanks', collide: true, touch: false });
    P(3.6, 0.3, 3.6, 232.6, deckY + 2.9, 158.8, { name: 'BarCrateTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    P(2.8, 2.2, 2.8, 233.8, deckY + 1.1, 155.6, { name: 'BarCrateSmall', color: [74, 50, 34], mat: 'WoodPlanks', collide: true, touch: false });
    // corner lanterns on the deck
    groundLantern(238.5, 224.5, deckY, { scale: 1.35, light: true, range: 28, brightness: 1.6 });
    groundLantern(157.5, 224.5, deckY, { scale: 1.35, light: false });
    // decorative rope posts along the deck step
    for (const s of [-1, 1]) {
      CY(196 + s * 21.5, deckY + 2.2, 143.5, 0.7, 4.4, { name: 'BarRopePost', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(196 + s * 21.5, deckY + 4.65, 143.5, 1.05, COL.goldLight, { name: 'BarRopePostGlobe', mat: 'Metal', transparency: 0 });
    }
  });
}

// ---------------------------------------------------------------------------
// Chill garden: bonfire, daybeds, flowers and a warm lounge atmosphere
// ---------------------------------------------------------------------------
function buildChillGarden() {
  withModel('Chill_Garden_Bonfire', () => {
    const cx = -197, cz = 188;
    // lawn
    P(90, 0.26, 86, -197, 0.13, 185, { name: 'ChillLawn', color: [30, 82, 52], mat: 'Grass', collide: true, touch: false, castShadow: false });
    // stepping stones from the connector path
    const pads = [[-177, 160], [-181, 167], [-187, 173], [-192, 177.5], [-225, 164], [-214, 222], [-168, 204]];
    for (const [px, pz] of pads) CY(px, 0.3, pz, 5.0, 0.14, { name: 'ChillSteppingStone', color: [70, 62, 84], mat: 'Slate', collide: false, touch: false, castShadow: false });

    // stone fire ring and bonfire
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const px = cx + Math.cos(a) * 5.4, pz = cz + Math.sin(a) * 5.4;
      BALL(px, 0.85, pz, 2.7, 1.9, 2.4, { name: 'FireRingStone', color: i % 2 === 0 ? COL.rock : COL.rockDark, mat: 'Granite', collide: true, touch: false, castShadow: false, r: rotY(-a) });
    }
    const embers = CY(cx, 0.68, cz, 8.0, 0.3, { name: 'FX_Pulse_BonfireEmbers', color: COL.orange, mat: 'Neon', collide: false, touch: false, castShadow: false });
    addPointLight(embers, { name: 'FX_FireLight', brightness: 3.2, range: 48, color: COL.neonWarm });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + 0.35;
      TUBE([cx + Math.cos(a) * 4.3, 1.05, cz + Math.sin(a) * 4.3], [cx - Math.cos(a) * 4.1, 2.05, cz - Math.sin(a) * 4.1], 1.05, {
        name: 'BonfireLog', color: i % 2 === 0 ? COL.trunkDark : COL.trunk, mat: 'Wood', collide: false, touch: false, castShadow: false,
      });
    }
    const flame = BALL(cx, 2.1, cz, 1.6, 1.6, 1.6, { name: 'FlameCore', color: COL.orange, mat: 'Neon', transparency: 0.35, collide: false, touch: false, castShadow: false });
    addFire(flame, { size: 9.5, heat: 12 });

    // four daybeds facing the fire
    const bayAngles = [45, 135, 225, 315];
    bayAngles.forEach((deg, i) => {
      const a = deg * DEG;
      const bx = cx + Math.cos(a) * 14.2, bz = cz + Math.sin(a) * 14.2;
      const yaw = Math.atan2(-Math.cos(a), -Math.sin(a));
      const r = rotY(yaw);
      const y0 = 0.26;
      // local +Z points at the fire
      PL(10.2, 1.0, 5.2, bx, y0, bz, r, 0, 0.5, 0, { name: 'DaybedFrame', color: COL.woodDark, mat: 'Wood', collide: true, touch: false });
      PL(9.4, 1.35, 4.4, bx, y0, bz, r, 0, 1.65, 0, { name: 'DaybedMattress', color: i % 2 === 0 ? [72, 42, 106] : [58, 34, 92], mat: 'Fabric', collide: true, touch: false });
      PL(2.1, 1.15, 3.3, bx, y0, bz, r, -3.35, 2.72, 0.25, { name: 'DaybedPillow', color: COL.cushionGold, mat: 'Fabric', collide: false, castShadow: false, r: rotY(yaw) });
      PL(1.9, 1.35, 4.1, bx, y0, bz, r, 3.55, 2.45, -0.05, { name: 'DaybedBlanket', color: [112, 68, 150], mat: 'Fabric', collide: false, castShadow: false });
      // gold trim on the frame front
      PL(9.8, 0.24, 0.3, bx, y0, bz, r, 0, 0.5, 2.65, { name: 'DaybedGoldTrim', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      // a small candle lantern beside each bed
      const lp = localPoint(bx, y0, bz, r, 5.6, 0, 2.0);
      CY(lp[0], y0 + 0.62, lp[2], 1.3, 1.2, { name: 'FX_Pulse_Candle', color: COL.neonWarm, mat: 'Neon', collide: false, castShadow: false });
      CY(lp[0], y0 + 1.3, lp[2], 1.55, 0.18, { name: 'CandleCap', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    });

    // hanging lanterns and lantern posts around the lawn
    groundLantern(-160.5, 170.0, 0.26, { scale: 1.25, light: true, range: 28, brightness: 1.7 });
    groundLantern(-230.0, 206.5, 0.26, { scale: 1.25, light: true, range: 28, brightness: 1.6 });
    groundLantern(-226.0, 158.0, 0.26, { scale: 1.15, light: false });
    groundLantern(-168.0, 224.0, 0.26, { scale: 1.15, light: false });

    // CHILL GARDEN entrance sign facing the stage/plaza
    const sx = -150.5, sz = 147.8;
    CY(sx, 3.6, sz, 0.72, 7.2, { name: 'ChillSignPost', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
    CY(sx, 0.3, sz, 1.9, 0.6, { name: 'ChillSignPostFoot', color: COL.charcoal, mat: 'Slate', collide: false, castShadow: false });
    const chillSign = P(19.5, 4.6, 0.75, sx, 8.35, sz - 0.3, { name: 'ChillSign', color: [14, 18, 22], mat: 'SmoothPlastic', collide: false, castShadow: false });
    addSign(chillSign, FACE.Front, [
      { text: 'CHILL GARDEN', font: FONT.Display, color: [220, 250, 224], xs: 1, ys: 0.66, py: 0.02, name: 'ChillSignTitle' },
      { text: 'BONFIRE LOUNGE', font: FONT.Sans, color: COL.neonGold, xs: 1, ys: 0.24, py: 0.7, name: 'ChillSignSub' },
    ], { canvasW: 720, canvasH: 170, name: 'ChillSignGui' });
    P(20.6, 0.52, 1.05, sx, 10.42, sz - 0.3, { name: 'ChillSignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    P(20.6, 0.52, 1.05, sx, 6.28, sz - 0.3, { name: 'ChillSignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
    for (const ss of [-1, 1]) {
      P(0.52, 4.6, 1.05, sx + ss * 9.75, 8.35, sz - 0.3, { name: 'ChillSignTrim', color: COL.gold, mat: 'Metal', collide: false, castShadow: false });
      sphereGlow(sx + ss * 9.75, 11.1, sz - 0.3, 1.5, COL.neonGold, { name: 'ChillSignGlobe' });
    }

    // flower borders framing the lawn
    gardenBed(-198, 235.5, 76, 5.6, 0.0, 31);
    gardenBed(-117.5, 160, 6, 28, 0.0, 32);
    gardenBed(-236, 130, 6, 20, 0.0, 33);
  });
}

// ---------------------------------------------------------------------------
// Beach scenery: palm groves, shoreline rocks and backstage production camp
// ---------------------------------------------------------------------------
function productionTent(x, z, openSide) {
  const col = [24, 24, 34], wall = [19, 19, 28];
  P(26, 0.5, 30, x, 0.25, z, { name: 'TentDeck', color: [32, 32, 44], mat: 'Concrete', collide: false, castShadow: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P(0.55, 11.6, 0.55, x + sx * 12.6, 6.1, z + sz * 14.6, { name: 'TentPole', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
  }
  P(28, 0.55, 32, x, 12.3, z, { name: 'TentRoof', color: col, mat: 'Fabric', collide: false, castShadow: true });
  P(28.8, 0.35, 0.8, x, 12.72, z, { name: 'TentRoofRidge', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  P(28.8, 0.3, 0.5, x, 12.45, z - 15.8, { name: 'TentRoofTrim', color: [56, 58, 78], mat: 'Metal', collide: false, castShadow: false });
  P(26, 10.6, 0.45, x, 5.85, z + 14.8, { name: 'TentWallBack', color: wall, mat: 'Fabric', collide: true, touch: false });
  P(26, 10.6, 0.45, x, 5.85, z - 14.8, { name: 'TentWallFront', color: wall, mat: 'Fabric', collide: true, touch: false });
  // outer closed wall (openSide points toward the stage / center)
  P(0.45, 10.6, 29.2, x - openSide * 13.0, 5.85, z, { name: 'TentWallOuter', color: wall, mat: 'Fabric', collide: true, touch: false });
  // roll-up door flaps framing the opening
  for (const dz of [-6.8, 6.8]) {
    P(0.5, 9.8, 14.2, x + openSide * 12.9, 5.4, z + dz, { name: 'TentDoorFlap', color: [30, 30, 42], mat: 'Fabric', collide: false, castShadow: false, r: rotY(openSide * 0.25) });
  }
  // cool work light bar
  const lightBar = NEON(16, 0.35, 0.45, x + openSide * 2.0, 11.2, z, [206, 224, 255], { name: 'BackstageWorkLight' });
  addPointLight(lightBar, { name: 'BackstageLight', brightness: 1.6, range: 28, color: [186, 210, 255] });
  // road cases and equipment inside
  const cases = [
    [7.2, 4.0, 4.2, openSide * 3.0, 2.5, -5.5],
    [5.0, 3.0, 3.6, openSide * 4.5, 2.0, 3.2],
    [6.2, 3.2, 3.8, openSide * 5.8, 2.1, 8.4],
  ];
  cases.forEach(([cw, ch, cd, ox, oy, oz], i) => {
    P(cw, ch, cd, x + ox, oy, z + oz, { name: 'RoadCase', color: [22, 22, 32], mat: 'SmoothPlastic', collide: false, castShadow: false });
    P(cw + 0.3, 0.35, cd + 0.3, x + ox, oy + ch / 2 - 0.1, z + oz, { name: 'RoadCaseTrim', color: COL.steel, mat: 'Metal', collide: false, castShadow: false });
    P(0.5, 0.35, cd + 0.4, x + ox - cw / 2 - 0.1, oy, z + oz, { name: 'RoadCaseLatch', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
  });
  // lighting stand with two small par cans
  CY(x + openSide * 1.6, 5.6, z - 10.2, 0.42, 10.4, { name: 'BackstageStand', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
  P(6.0, 0.35, 0.35, x + openSide * 1.6, 10.85, z - 10.2, { name: 'BackstageTBar', color: COL.iron, mat: 'Metal', collide: false, castShadow: false });
  for (const dx of [-2.2, 2.2]) {
    P(1.6, 1.6, 1.6, x + openSide * 1.6 + dx, 11.9, z - 10.2, { name: 'BackstageParCan', color: [20, 20, 30], mat: 'Metal', collide: false, castShadow: false, r: rotX(0.5) });
    sphereGlow(x + openSide * 1.6 + dx, 11.7, z - 9.2, 1.2, COL.neonWarm, { name: 'BackstageParLens', transparency: 0.05 });
  }
}

function buildBeachScenery() {
  withModel('Beach_Scenery_Backstage', () => {
    // palm groves: inside gardens, outside approach, side beaches and behind the stage
    const palms = [
      [-38, 114, 26, 101], [48, 148, 29, 102], [-70, 158, 30, 103], [-114, 128, 25, 104],
      [118, 120, 28, 105], [102, 206, 29, 106], [-100, 206, 26, 107], [132, 200, 30, 108],
      [-72, 288, 32, 201], [76, 296, 33, 202], [132, 284, 30, 203], [-134, 300, 31, 204],
      [-296, -72, 31, 301], [-304, 36, 29, 302], [-288, 112, 30, 303], [296, -72, 31, 304], [304, 36, 29, 305], [288, 112, 30, 306],
      [-205, -244, 33, 401], [-250, -268, 35, 402], [-300, -238, 31, 403], [205, -244, 33, 404], [250, -268, 35, 405], [300, -238, 31, 406],
    ];
    for (const [px, pz, ph, seed] of palms) palm(px, pz, 0.0, ph, seed);
    // small extra fan of young palms near the outside approach and VIP back
    palm(-56, 314, 0.0, 21, 501);
    palm(60, 312, 0.0, 22, 502);
    palm(-186, 106, 0.0, 23, 503);
    palm(188, 112, 0.0, 22, 504);
    palm(-232, 182, 0.26, 27, 505);
    palm(-166, 213, 0.26, 24, 506);

    // shoreline and garden boulders
    const rocks = [
      [-330, -305, 1.4, 601], [-190, -312, 1.0, 602], [-42, -315, 1.2, 603], [142, -311, 1.1, 604], [322, -305, 1.4, 605],
      [-362, -168, 1.2, 606], [-360, 72, 1.0, 607], [-342, 236, 1.2, 608], [362, -168, 1.2, 609], [360, 72, 1.0, 610], [344, 238, 1.2, 611],
      [-286, 306, 0.9, 612], [294, 308, 0.95, 613], [-324, 280, 1.2, 614], [322, 272, 1.1, 615],
    ];
    for (const [rx, rz, rs, seed] of rocks) rockCluster(rx, rz, 0.0, rs, seed);

    // backstage production tents and road cases on the beach behind the wings
    productionTent(218, -178, -1);
    productionTent(-218, -178, 1);
    // extra flight cases and cable drums beside each tent
    for (const s of [-1, 1]) {
      P(6.4, 3.8, 4.2, s * 216, 1.9, -132, { name: 'FlightCase', color: [22, 22, 32], mat: 'SmoothPlastic', collide: true, castShadow: false });
      P(6.8, 0.4, 4.6, s * 216, 3.75, -132, { name: 'FlightCaseTrim', color: COL.steel, mat: 'Metal', collide: false, castShadow: false });
      P(4.6, 2.8, 3.6, s * 220.5, 1.4, -132.5, { name: 'FlightCaseSmall', color: [26, 26, 38], mat: 'SmoothPlastic', collide: true, castShadow: false });
      CY(s * 208, 1.8, -134, 3.8, 1.5, { name: 'CableDrum', color: COL.woodDark, mat: 'Wood', collide: true, castShadow: false, r: rotZ(Math.PI / 2) });
      groundLantern(s * 176, -118.5, 0.0, { scale: 1.3, light: s > 0, range: 28, brightness: 1.5 });
      brazier(s * 174, -226, 0.0, 5.6, 4.2, { fireSize: 6, pedestalColor: COL.charcoal, pedestalMat: 'Marble' });
    }
    // tiki torches leading along the back beach path
    for (let i = 0; i < 5; i++) {
      const tx = -156 + i * 78;
      if (Math.abs(tx) < 30) continue;
      const torch = CY(tx, 5.2, -286, 0.55, 9.6, { name: 'BeachTorchPole', color: COL.trunkDark, mat: 'Wood', collide: false, castShadow: false });
      CY(tx, 10.1, -286, 1.7, 0.4, { name: 'BeachTorchBowl', color: COL.goldDeep, mat: 'Metal', collide: false, castShadow: false });
      const core = BALL(tx, 11.1, -286, 0.75, 0.75, 0.75, { name: 'FlameCore', color: COL.orange, mat: 'Neon', transparency: 0.35, collide: false, castShadow: false });
      addFire(core, { size: 6, heat: 9 });
    }
    // beach path lights along the shoreline
    for (let i = 0; i < 6; i++) {
      groundLantern(-150 + i * 60, -300, 0.0, { scale: 1.25, light: i === 2 || i === 3, range: 24, brightness: 1.2 });
    }
  });
}

// ---------------------------------------------------------------------------
// Gameplay setup: spawn pad, starter player tuning and the live FX script
// ---------------------------------------------------------------------------
function buildSpawnAndPlayer() {
  // glowing LH spawn ring flush with the promenade
  const sy = 0.67;
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    P(2.2, 0.12, 0.55, Math.cos(a) * 8.1, 0.68, 214 + Math.sin(a) * 8.1, {
      name: 'SpawnGoldRing', color: i % 2 === 0 ? COL.neonGold : COL.goldDeep, mat: i % 2 === 0 ? 'Neon' : 'Metal', collide: false, touch: false, castShadow: false,
      r: rotY(-a + Math.PI / 2),
    });
  }
  CY(0, 0.66, 214, 15.4, 0.1, { name: 'SpawnHalo', color: [44, 30, 78], mat: 'Neon', transparency: 0.35, collide: false, touch: false, castShadow: false });
  const spawn = new Node('SpawnLocation', {
    Name: S('Spawn_LH_Club'),
    size: V3(11.5, 0.24, 11.5),
    CFrame: { t: 'CoordinateFrame', v: cf(0, sy, 214, IDENT) },
    shape: T(SHAPE.Block),
    Material: T(MAT.SmoothPlastic),
    Color: C3([22, 16, 42]),
    Transparency: F(0.05),
    Reflectance: F(0.08),
    Anchored: B(true),
    CanCollide: B(true),
    CanTouch: B(true),
    CastShadow: B(false),
    Neutral: B(true),
    Duration: I(0),
    AllowTeamChangeOnTouch: B(false),
    Enabled: B(true),
    TopSurface: T(0), BottomSurface: T(0), FrontSurface: T(0), BackSurface: T(0), LeftSurface: T(0), RightSurface: T(0),
  });
  workspace.add(spawn);
  partCount++;

  root.add(new Node('StarterPlayer', {
    Name: S('StarterPlayer'),
    CameraMaxZoomDistance: F(260),
    CameraMinZoomDistance: F(6),
    EnableMouseLockOption: B(true),
    CharacterWalkSpeed: F(18),
    CharacterJumpPower: F(54),
  }));
}

const FX_SCRIPT = `--!nocheck
-- LH CLUB Beach Party | live atmosphere controller
-- Animates the LED dance floor, neon pulses, laser rigs, fire bowls and colour lights.
-- Everything is anchored and cosmetic; no gameplay state is touched.

local tiles, pulses, rigs, fires, colorLights = {}, {}, {}, {}, {}

for _, item in ipairs(workspace:GetDescendants()) do
	local name = item.Name
	if item:IsA("Model") and string.sub(name, 1, 9) == "LaserRig_" and item.PrimaryPart then
		table.insert(rigs, { model = item, base = item:GetPivot(), phase = #rigs * 1.17 })
	elseif item:IsA("BasePart") then
		if string.sub(name, 1, 10) == "DanceTile_" then
			table.insert(tiles, item)
		elseif string.sub(name, 1, 9) == "FX_Pulse_" then
			table.insert(pulses, { part = item, phase = #pulses * 0.73, base = item.Transparency })
		end
	elseif item:IsA("Fire") and string.sub(name, 1, 8) == "FX_Fire_" then
		item.Size = 8
		item.Heat = 11
		table.insert(fires, { fire = item, phase = #fires * 1.31 })
	elseif item:IsA("PointLight") and string.sub(name, 1, 14) == "FX_ColorLight_" then
		table.insert(colorLights, { light = item, phase = #colorLights * 0.37, speed = 0.035 + (#colorLights % 3) * 0.012 })
	end
end

local function tileWave(t, index)
	local row = math.floor(index / 8)
	local col = index % 8
	local wave = 0.5 + 0.5 * math.sin(t * 2.1 - (row + col) * 0.78)
	local chase = 0.5 + 0.5 * math.sin(t * 1.1 + row * 0.9 - col * 0.45)
	return (t * 0.045 + (row + col) * 0.037 + chase * 0.06) % 1, 0.5 + 0.28 * wave, 0.24 + 0.34 * wave
end

local elapsed = 0
while true do
	elapsed = elapsed + 0.06
	for index, part in ipairs(tiles) do
		local hue, saturation, value = tileWave(elapsed, index - 1)
		part.Color = Color3.fromHSV(hue, saturation, value)
	end
	for _, entry in ipairs(pulses) do
		local k = 0.5 + 0.5 * math.sin(elapsed * 1.9 + entry.phase)
		entry.part.Transparency = math.clamp(entry.base + 0.22 * k, 0, 1)
	end
	for _, entry in ipairs(rigs) do
		local yaw = math.sin(elapsed * 0.44 + entry.phase) * 0.17
		local roll = math.sin(elapsed * 0.3 + entry.phase * 1.7) * 0.05
		local tilt = math.sin(elapsed * 0.37 + entry.phase * 0.6) * 0.035
		entry.model:PivotTo(entry.base * CFrame.Angles(tilt, yaw, roll))
	end
	for _, entry in ipairs(fires) do
		local flicker = 0.5 + 0.5 * math.sin(elapsed * 7.3 + entry.phase)
		entry.fire.Size = 7.2 + flicker * 2.2
		entry.fire.Heat = 10 + flicker * 6
	end
	for _, entry in ipairs(colorLights) do
		local hue = (elapsed * entry.speed + entry.phase) % 1
		entry.light.Color = Color3.fromHSV(hue, 0.58, 1)
	end
	task.wait(0.06)
end
`;

function buildCoreServices() {
  const sss = new Node('ServerScriptService', { Name: S('ServerScriptService'), LoadStringEnabled: B(false) });
  sss.add(new Node('Script', { Name: S('AtmosphereController'), Source: CDATA(FX_SCRIPT), Disabled: B(false) }));
  root.add(sss);
  root.add(new Node('SoundService', { Name: S('SoundService'), RespectFilteringEnabled: B(true) }));
  root.add(new Node('ReplicatedStorage', { Name: S('ReplicatedStorage') }));
  root.add(new Node('StarterGui', { Name: S('StarterGui') }));
}

// ---------------------------------------------------------------------------
// Assemble, validate and write the place files
// ---------------------------------------------------------------------------
function main() {
  const t0 = Date.now();
  buildLighting();
  buildEnvironment();
  buildPlaza();
  buildStageDeck();
  buildDjBooth();
  buildGrandArch();
  buildWingScreensAndColumns();
  buildStatues();
  buildTrussesAndLights();
  buildStageFire();
  buildVipLounges();
  buildPerimeterFence();
  buildEntranceGate();
  buildPromenadeGarden();
  buildTikiBar();
  buildChillGarden();
  buildBeachScenery();
  buildSpawnAndPlayer();
  buildCoreServices();

  const xml = R.serializePlace(root);
  R.validateXml(xml);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rbxlxPath = path.join(OUT_DIR, PLACE_NAME + '.rbxlx');
  const rbxlPath = path.join(OUT_DIR, PLACE_NAME + '.rbxl');
  fs.writeFileSync(rbxlxPath, xml, 'utf8');
  // Studio detects the format from the file header, so the XML place under the
  // .rbxl name opens the same way. Both files carry the full map.
  fs.writeFileSync(rbxlPath, xml, 'utf8');

  const sizeKb = Math.round(Buffer.byteLength(xml) / 1024);
  console.log(`LH CLUB Beach Party generated: ${partCount} parts, ${fireCount} fires, ${lightCount} lights, ${signCount} signs, ${sizeKb} KB`);
  const sorted = [...sectionCounts].sort((a, b) => b[1] - a[1]);
  for (const [name, count] of sorted.slice(0, 12)) console.log(`  ${String(count).padStart(5)}  ${name}`);
  console.log(`Wrote ${rbxlxPath}`);
  console.log(`Wrote ${rbxlPath}`);
  console.log(`Done in ${Date.now() - t0} ms`);
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error('MAP BUILD FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  }
}

module.exports = { main };
