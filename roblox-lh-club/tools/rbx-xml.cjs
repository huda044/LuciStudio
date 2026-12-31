'use strict';
// Minimal Roblox place/model XML builder used by build-map.cjs.
// No dependencies: it writes the .rbxlx schema Roblox Studio reads directly.

const DEG = Math.PI / 180;

class Node {
  constructor(cls, props = {}, children = []) {
    this.cls = cls;
    this.props = props;
    this.children = children;
  }
  add(child) {
    if (child) this.children.push(child);
    return child;
  }
}

// ---- typed property helpers -------------------------------------------------
const S = (v) => ({ t: 'string', v: String(v) });
const B = (v) => ({ t: 'bool', v: !!v });
const F = (v) => ({ t: 'float', v: Number(v) });
const I = (v) => ({ t: 'int', v: Math.trunc(Number(v)) });
const T = (v) => ({ t: 'token', v: Math.trunc(Number(v)) });
const C = (r, g, b) => ({ t: 'Color3', v: ((0xff << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)) >>> 0 });
const C3 = (c) => C(c[0], c[1], c[2]);
const V3 = (x, y, z) => ({ t: 'Vector3', v: [x, y, z] });
const V2 = (x, y) => ({ t: 'Vector2', v: [x, y] });
const UD2 = (xs, xo, ys, yo) => ({ t: 'UDim2', v: [xs, xo, ys, yo] });
const REF = (node) => ({ t: 'Ref', v: node });
const CDATA = (v) => ({ t: 'ProtectedString', v: String(v) });

// ---- 3x3 rotation + CFrame helpers (row-major 9-number matrices) -----------
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function mm(A, B) {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6], A[0] * B[1] + A[1] * B[4] + A[2] * B[7], A[0] * B[2] + A[1] * B[5] + A[2] * B[8],
    A[3] * B[0] + A[4] * B[3] + A[5] * B[6], A[3] * B[1] + A[4] * B[4] + A[5] * B[7], A[3] * B[2] + A[4] * B[5] + A[5] * B[8],
    A[6] * B[0] + A[7] * B[3] + A[8] * B[6], A[6] * B[1] + A[7] * B[4] + A[8] * B[7], A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
  ];
}
const rotX = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
// yaw, pitch, roll
const rot = (rx = 0, ry = 0, rz = 0) => mm(rotY(ry), mm(rotX(rx), rotZ(rz)));

const cf = (x, y, z, r = IDENT) => ({ x, y, z, r });

const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vmul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = (a) => Math.hypot(a[0], a[1], a[2]);
const vnorm = (a) => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vlerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vdist = (a, b) => vlen(vsub(b, a));

// Matrix whose local Z runs from p1 to p2 (for beams, cables, lasers).
function alignZ(p1, p2, upHint = [0, 1, 0]) {
  const z = vnorm(vsub(p2, p1));
  let x = vcross(upHint, z);
  if (vlen(x) < 1e-4) x = vcross([1, 0, 0], z);
  x = vnorm(x);
  const y = vnorm(vcross(z, x));
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}

// Matrix whose local X runs from p1 to p2 (for cylinder segments).
function alignX(p1, p2, hint = [0, 1, 0]) {
  const x = vnorm(vsub(p2, p1));
  let z = vcross(x, hint);
  if (vlen(z) < 1e-4) z = vcross(x, [0, 0, 1]);
  z = vnorm(z);
  const y = vnorm(vcross(z, x));
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}

function midpoint(p1, p2) {
  return [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, (p1[2] + p2[2]) / 2];
}

// ---- XML serialization ------------------------------------------------------
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function num(n) {
  if (!Number.isFinite(n)) throw new Error('Non-finite number in XML: ' + n);
  const r = Math.round(n * 10000) / 10000;
  return Object.is(r, -0) ? '0' : String(r);
}

function assignRefs(root) {
  const map = new Map();
  let n = 0;
  const walk = (node) => {
    map.set(node, 'RBX' + (n++));
    for (const c of node.children) walk(c);
  };
  for (const c of root.children) walk(c);
  return map;
}

function emitProp(name, d, refs, indent) {
  const open = `${indent}<${d.t} name="${name}">`;
  const close = `</${d.t}>`;
  switch (d.t) {
    case 'string': return `${open}${esc(d.v)}${close}`;
    case 'bool': return `${open}${d.v ? 'true' : 'false'}${close}`;
    case 'float': return `${open}${num(Number(d.v))}${close}`;
    case 'int': return `${open}${Math.trunc(d.v)}${close}`;
    case 'token': return `${open}${Math.trunc(d.v)}${close}`;
    case 'Color3': return `${open}${d.v >>> 0}${close}`;
    case 'Vector3': return `${open}\n${indent}\t<X>${num(d.v[0])}</X>\n${indent}\t<Y>${num(d.v[1])}</Y>\n${indent}\t<Z>${num(d.v[2])}</Z>\n${indent}${close}`;
    case 'Vector2': return `${open}\n${indent}\t<X>${num(d.v[0])}</X>\n${indent}\t<Y>${num(d.v[1])}</Y>\n${indent}${close}`;
    case 'UDim2':
      return `${open}\n${indent}\t<XS>${num(d.v[0])}</XS>\n${indent}\t<XO>${num(d.v[1])}</XO>\n${indent}\t<YS>${num(d.v[2])}</YS>\n${indent}\t<YO>${num(d.v[3])}</YO>\n${indent}${close}`;
    case 'CoordinateFrame': {
      const r = d.v.r;
      return `${open}\n${indent}\t<X>${num(d.v.x)}</X>\n${indent}\t<Y>${num(d.v.y)}</Y>\n${indent}\t<Z>${num(d.v.z)}</Z>\n` +
        r.map((val, i) => `${indent}\t<R${String(Math.floor(i / 3))}${i % 3}>${num(val)}</R${String(Math.floor(i / 3))}${i % 3}>`).join('\n') +
        `\n${indent}${close}`;
    }
    case 'Ref': {
      const ref = refs.get(d.v);
      if (!ref) throw new Error('Unresolved Ref for property ' + name);
      return `${open}${ref}${close}`;
    }
    case 'ProtectedString': {
      const text = String(d.v).replace(/\]\]>/g, ']]]]><![CDATA[>');
      return `${open}<![CDATA[${text}]]>${close}`;
    }
    default: throw new Error('Unknown property type ' + d.t);
  }
}

function emitNode(node, refs, indent, lines) {
  const ref = refs.get(node);
  lines.push(`${indent}<Item class="${esc(node.cls)}" referent="${ref}">`);
  lines.push(`${indent}\t<Properties>`);
  for (const [name, desc] of Object.entries(node.props)) {
    if (desc === undefined || desc === null) continue;
    lines.push(emitProp(name, desc, refs, indent + '\t\t'));
  }
  lines.push(`${indent}\t</Properties>`);
  for (const child of node.children) emitNode(child, refs, indent + '\t', lines);
  lines.push(`${indent}</Item>`);
}

function serializePlace(root) {
  if (root.cls !== 'roblox') throw new Error('Root must be a roblox node');
  const refs = assignRefs(root);
  const lines = [
    '<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">',
    '\t<External>null</External>',
    '\t<External>nil</External>',
  ];
  for (const child of root.children) emitNode(child, refs, '\t', lines);
  lines.push('</roblox>');
  return lines.join('\n') + '\n';
}

// Lightweight well-formedness check for the XML we generate. Throws on any
// unbalanced tag, stray '<' or unterminated CDATA so a broken place is never built.
function validateXml(xml) {
  const stack = [];
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    if (lt === -1) break;
    if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt + 9);
      if (end === -1) throw new Error('Unterminated CDATA at ' + lt);
      i = end + 3;
      continue;
    }
    if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt + 4);
      if (end === -1) throw new Error('Unterminated comment at ' + lt);
      i = end + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt + 2);
      if (end === -1) throw new Error('Unterminated PI');
      i = end + 2;
      continue;
    }
    const gt = xml.indexOf('>', lt + 1);
    if (gt === -1) throw new Error('Unterminated tag at ' + lt);
    const raw = xml.slice(lt + 1, gt).trim();
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim();
      const top = stack.pop();
      if (top !== name) throw new Error(`Mismatched closing tag </${name}> (expected </${top}>)`);
    } else if (raw.endsWith('/')) {
      // self-closing: nothing to push
    } else {
      const name = raw.split(/\s+/)[0];
      if (!/^[A-Za-z_][\w:.-]*$/.test(name)) throw new Error('Bad tag name: ' + name);
      stack.push(name);
    }
    i = gt + 1;
  }
  if (stack.length) throw new Error('Unclosed tags: ' + stack.slice(-5).join(', '));
  if (!xml.trimEnd().endsWith('</roblox>')) throw new Error('Missing </roblox>');
}

module.exports = {
  DEG, Node,
  S, B, F, I, T, C, C3, V3, V2, UD2, REF, CDATA,
  IDENT, mm, rotX, rotY, rotZ, rot, cf,
  vadd, vsub, vmul, vdot, vcross, vlen, vnorm, vlerp, vdist,
  alignZ, alignX, midpoint,
  serializePlace, validateXml,
};
