'use strict';
/*
 * Generates peta-layout.svg — a top-down site plan of the LH Club beach party map.
 * Usage: node build-layout-svg.cjs [output-directory]
 */

const fs = require('node:fs');
const path = require('node:path');

const OUT_DIR = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..');

// World -> SVG map transform (world X right, world Z down; stage at the top)
const SCALE = 1.386;
const OX = 70, OY = 170;
const WX0 = -390, WZ0 = -330;
const X = (x) => +(OX + (x - WX0) * SCALE).toFixed(1);
const Y = (z) => +(OY + (z - WZ0) * SCALE).toFixed(1);
const L = (len) => +(len * SCALE).toFixed(1);

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

let out = [];
const push = (s) => out.push(s);

function text(x, y, str, size, fill, opts = {}) {
  const extra = [];
  if (opts.weight) extra.push(`font-weight="${opts.weight}"`);
  if (opts.anchor) extra.push(`text-anchor="${opts.anchor}"`);
  if (opts.spacing) extra.push(`letter-spacing="${opts.spacing}"`);
  if (opts.opacity !== undefined) extra.push(`opacity="${opts.opacity}"`);
  if (opts.rotate) extra.push(`transform="rotate(${opts.rotate} ${x} ${y})"`);
  if (opts.stroke) extra.push(`stroke="${opts.stroke}" stroke-width="${opts.strokeWidth || 0.8}" paint-order="stroke"`);
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="${opts.family || 'Arial, Helvetica, sans-serif'}" ${extra.join(' ')}>${esc(str)}</text>`;
}

function wRect(cx, cz, w, d, attrs = '') {
  return `<rect x="${X(cx - w / 2)}" y="${Y(cz - d / 2)}" width="${L(w)}" height="${L(d)}" ${attrs}/>`;
}
function wBox(x1, z1, x2, z2, attrs = '') {
  const xa = Math.min(x1, x2), xb = Math.max(x1, x2), za = Math.min(z1, z2), zb = Math.max(z1, z2);
  return `<rect x="${X(xa)}" y="${Y(za)}" width="${L(xb - xa)}" height="${L(zb - za)}" ${attrs}/>`;
}
function wCircle(cx, cz, r, attrs = '') {
  return `<circle cx="${X(cx)}" cy="${Y(cz)}" r="${L(r)}" ${attrs}/>`;
}
function wEllipse(cx, cz, rx, rz, attrs = '') {
  return `<ellipse cx="${X(cx)}" cy="${Y(cz)}" rx="${L(rx)}" ry="${L(rz)}" ${attrs}/>`;
}
function wLine(x1, z1, x2, z2, attrs = '') {
  return `<line x1="${X(x1)}" y1="${Y(z1)}" x2="${X(x2)}" y2="${Y(z2)}" ${attrs}/>`;
}

function palm(cx, cz, k = 1) {
  const px = X(cx), py = Y(cz);
  return `<g transform="translate(${px} ${py}) scale(${(k * 0.9).toFixed(2)})">
    <path d="M0 10 C-2 3 -3 -4 1 -11" stroke="#7a5636" stroke-width="3.6" fill="none" stroke-linecap="round"/>
    <g fill="none" stroke="#2f9962" stroke-width="3.4" stroke-linecap="round">
      <path d="M1 -11 C-6 -16 -13 -14 -17 -8"/><path d="M1 -11 C6 -18 14 -16 18 -9"/>
      <path d="M1 -11 C-5 -21 -2 -27 3 -29"/><path d="M1 -11 C7 -22 13 -24 16 -25"/>
      <path d="M1 -11 C-8 -9 -12 -4 -13 2"/><path d="M1 -11 C5 -5 10 -3 17 1"/>
    </g>
    <circle cx="1" cy="-11" r="3.2" fill="#57b67a"/>
  </g>`;
}
function flame(cx, cz, k = 1) {
  const px = X(cx), py = Y(cz);
  return `<g transform="translate(${px} ${py}) scale(${k})">
    <circle r="14" fill="#ff9a3c" opacity=".22"/><circle r="7" fill="#ff8a2e"/><circle r="3.4" fill="#ffe27a"/>
  </g>`;
}
function badge(cx, cz, n, color = '#ffd27a') {
  const px = X(cx), py = Y(cz);
  return `<g><circle cx="${px}" cy="${py}" r="15" fill="#0f0b1e" opacity=".72"/><circle cx="${px}" cy="${py}" r="12.5" fill="${color}" stroke="#1a1230" stroke-width="2"/>${text(px, py + 4.6, String(n), 14, '#1a1230', { weight: 800, anchor: 'middle' })}</g>`;
}
function chip(x, y, w, h, label, fill, textFill, stroke = 'none', size = 12) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1"/>${text(x + w / 2, y + h / 2 + size * 0.36, label, size, textFill, { weight: 700, anchor: 'middle', spacing: '.6' })}`;
}
function wrapWords(str, maxChars) {
  const words = String(str).split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------------------
// Document start + defs + backdrop
// ---------------------------------------------------------------------------
push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1200" width="1600" height="1200" role="img" aria-label="LH Club Beach Party concert map layout">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d0a1c"/><stop offset=".55" stop-color="#120d24"/><stop offset="1" stop-color="#090711"/></linearGradient>
  <linearGradient id="ocean" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#061631"/><stop offset="1" stop-color="#0c2a52"/></linearGradient>
  <linearGradient id="sand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8956a"/><stop offset=".5" stop-color="#c9a678"/><stop offset="1" stop-color="#b28c60"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe6a8"/><stop offset=".5" stop-color="#e6b25a"/><stop offset="1" stop-color="#b57a2e"/></linearGradient>
  <linearGradient id="stageGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#21143f"/><stop offset="1" stop-color="#0f0a1d"/></linearGradient>
  <linearGradient id="screenGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b1466"/><stop offset=".5" stop-color="#7a3be0"/><stop offset="1" stop-color="#1c9ed6"/></linearGradient>
  <linearGradient id="plazaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#221b38"/><stop offset="1" stop-color="#151126"/></linearGradient>
  <linearGradient id="vipGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#33224f"/><stop offset="1" stop-color="#211634"/></linearGradient>
  <linearGradient id="wood" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7d5636"/><stop offset="1" stop-color="#51331f"/></linearGradient>
  <linearGradient id="lawn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1e5a3f"/><stop offset="1" stop-color="#103727"/></linearGradient>
  <linearGradient id="prom" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#241d3b"/><stop offset=".5" stop-color="#3b2b61"/><stop offset="1" stop-color="#241d3b"/></linearGradient>
  <radialGradient id="glowGold" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd27a" stop-opacity=".32"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>
  <radialGradient id="glowViolet" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#a26bff" stop-opacity=".36"/><stop offset="1" stop-color="#a26bff" stop-opacity="0"/></radialGradient>
  <pattern id="tiles" width="28" height="28" patternUnits="userSpaceOnUse"><rect width="28" height="28" fill="none"/><path d="M0 28 L28 0" stroke="#ffffff" stroke-opacity=".035" stroke-width="1"/></pattern>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5"/></filter>
  <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="#ffd27a"/></marker>
</defs>
<rect width="1600" height="1200" fill="url(#bg)"/>
<rect x="0" y="0" width="1600" height="8" fill="url(#gold)"/>`);

// ---------------------------------------------------------------------------
// Map base: sea, sand peninsula, shoreline
// ---------------------------------------------------------------------------
const mapX = X(WX0), mapY = Y(WZ0), mapW = L(780), mapH = L(675);
push(`<clipPath id="mapClip"><rect x="${mapX}" y="${mapY}" width="${mapW}" height="${mapH}" rx="26"/></clipPath>`);
push(`<g clip-path="url(#mapClip)">`);
push(`<rect x="${X(-700)}" y="${Y(-700)}" width="${L(1400)}" height="${L(1500)}" fill="url(#ocean)"/>`);
// waves
for (let i = 0; i < 9; i++) {
  const z = -328 + i * 6;
  const path = [];
  for (let x = -400; x <= 400; x += 20) path.push(`${X(x)},${Y(z + Math.sin((x + i * 17) * 0.09) * 2.2)}`);
  push(`<polyline points="${path.join(' ')}" fill="none" stroke="#7fb2ff" stroke-opacity="${0.1 + (i % 3) * 0.04}" stroke-width="1.4"/>`);
}
// distant islands on the horizon
push(`<ellipse cx="${X(-280)}" cy="${Y(-338)}" rx="${L(95)}" ry="${L(10)}" fill="#0a1d37"/>`);
push(`<ellipse cx="${X(255)}" cy="${Y(-341)}" rx="${L(76)}" ry="${L(9)}" fill="#0a1d37"/>`);
// moon path on the sea
push(`<ellipse cx="${X(262)}" cy="${Y(-314)}" rx="${L(38)}" ry="${L(4)}" fill="#dbe6ff" opacity=".28"/>`);
push(`<ellipse cx="${X(258)}" cy="${Y(-322)}" rx="${L(22)}" ry="${L(2.4)}" fill="#dbe6ff" opacity=".35"/>`);

// sand peninsula with rounded corners (base is a 760 x 660 sand slab)
push(`<rect x="${X(-380)}" y="${Y(-300)}" width="${L(760)}" height="${L(630)}" rx="34" fill="url(#sand)"/>`);
push(`<path d="M ${X(-376)} ${Y(-300)} H ${X(376)}" stroke="#e9f4ff" stroke-opacity=".5" stroke-width="2.2" stroke-dasharray="10 5 2 5"/>`);
// wet sand edge and dune hints
push(`<rect x="${X(-378)}" y="${Y(-300)}" width="${L(756)}" height="${L(10)}" fill="#8d6d4c" opacity=".35"/>`);
push(`<ellipse cx="${X(-330)}" cy="${Y(-250)}" rx="${L(38)}" ry="${L(18)}" fill="#e6cfa6" opacity=".22"/>`);
push(`<ellipse cx="${X(330)}" cy="${Y(-254)}" rx="${L(40)}" ry="${L(18)}" fill="#e6cfa6" opacity=".22"/>`);
push(`<ellipse cx="${X(-338)}" cy="${Y(286)}" rx="${L(34)}" ry="${L(18)}" fill="#e6cfa6" opacity=".2"/>`);
push(`<ellipse cx="${X(338)}" cy="${Y(288)}" rx="${L(34)}" ry="${L(18)}" fill="#e6cfa6" opacity=".2"/>`);

// shoreline rocks
const rocks = [[-330,-305,1.4],[-190,-312,1],[-42,-315,1.2],[142,-311,1.1],[322,-305,1.4],[-362,-168,1.2],[-360,72,1],[-342,236,1.2],[362,-168,1.2],[360,72,1],[344,238,1.2],[-286,306,.9],[294,308,.95],[-324,280,1.2],[322,272,1.1]];
for (const [rx, rz, rs] of rocks) {
  push(`<ellipse cx="${X(rx)}" cy="${Y(rz)}" rx="${L(5.4 * rs)}" ry="${L(3.4 * rs)}" fill="#4a4a5e" stroke="#2a2a3a" stroke-width="1.2"/>`);
  push(`<ellipse cx="${X(rx + 3.5 * rs)}" cy="${Y(rz + 2.0 * rs)}" rx="${L(3.2 * rs)}" ry="${L(2.2 * rs)}" fill="#3c3c50"/>`);
}

// palms (positions mirror the generated place)
const palms = [[-38,114,1],[48,148,1.1],[-70,158,1.15],[-114,128,1],[118,120,1.08],[102,206,1.1],[-100,206,1],[132,200,1.15],[-72,288,1.25],[76,296,1.3],[132,284,1.15],[-134,300,1.2],[-296,-72,1.2],[-304,36,1.12],[-288,112,1.15],[296,-72,1.2],[304,36,1.12],[288,112,1.15],[-205,-244,1.25],[-250,-268,1.35],[-300,-238,1.2],[205,-244,1.25],[250,-268,1.35],[300,-238,1.2],[-56,314,.9],[60,312,.95],[-186,106,1],[188,112,1],[-232,182,1.05],[-166,213,.95]];
for (const [px, pz, pk] of palms) push(palm(px, pz, pk));

// ---------------------------------------------------------------------------
// Backstage production camp
// ---------------------------------------------------------------------------
for (const s of [-1, 1]) {
  push(wRect(s * 218, -178, 28, 32, 'fill="#14121f" stroke="#8b8fa8" stroke-width="1.6" stroke-dasharray="6 3" rx="3"'));
  push(wRect(s * 218, -178, 22, 26, 'fill="none" stroke="#ffd27a" stroke-opacity=".45" stroke-width="1"'));
  push(text(X(s * 218), Y(-178) + 4, 'PRODUCTION TENT', 9.5, '#d7d2ee', { anchor: 'middle', weight: 700, spacing: '.7' }));
  push(wRect(s * 218, -132.4, 9, 6, 'fill="#25263a" stroke="#9fa7c2" stroke-width="1" rx="1"'));
  push(wRect(s * 220.5, -132.5, 4.6, 3.6, 'fill="#202132" stroke="#7e86a0" stroke-width="1" rx="1"'));
}
// merge labels cleanly along the rear waterline and above the arch crest
push(text(X(0), Y(-307), 'LAUTAN  •  OCEAN  •  PANTAI BELAKANG  •  BACKSTAGE', 12.5, '#dbe9ff', { anchor: 'middle', weight: 700, opacity: .86, spacing: '2.4' }));
// ---------------------------------------------------------------------------
// Main plaza, promenade, connector paths
// ---------------------------------------------------------------------------
push(wBox(-162, -126, 162, 98, 'fill="url(#plazaGrad)" stroke="#5b4a8a" stroke-width="2" rx="4"'));
push(wBox(-162, -126, 162, 98, 'fill="url(#tiles)"'));
push(wBox(-157, -121, 157, 93, 'fill="none" stroke="#e2b25c" stroke-opacity=".28" stroke-width="1" rx="2"'));
// connector paths
for (const s of [-1, 1]) {
  push(wBox(s * 142, 118, s * 204, 156, 'fill="#231d38" stroke="#5b4a8a" stroke-width="1.8" rx="3"'));
  push(wLine(s * 148.8, 121, s * 148.8, 153, 'stroke="#b07aff" stroke-width="2" stroke-dasharray="5 5" opacity=".8"'));
  push(wLine(s * 197.2, 121, s * 197.2, 153, 'stroke="#b07aff" stroke-width="2" stroke-dasharray="5 5" opacity=".8"'));
}
// promenade
push(wBox(-20, 96, 20, 246, 'fill="url(#prom)" stroke="#6b56a3" stroke-width="2"'));
push(wBox(-6, 100, 6, 240, 'fill="#3e2c68" opacity=".62"'));
push(wLine(-19.4, 98, -19.4, 244, 'stroke="#ffd27a" stroke-width="1.8" opacity=".85"'));
push(wLine(19.4, 98, 19.4, 244, 'stroke="#ffd27a" stroke-width="1.8" opacity=".85"'));
for (const s of [-1, 1]) push(wLine(s * 15.2, 98, s * 15.2, 244, 'stroke="#9d7aff" stroke-width="1.5" stroke-dasharray="3 7" opacity=".75"'));
for (let i = 0; i < 7; i++) {
  push(`<rect x="${X(-1.4)}" y="${Y(112 + i * 20 - 1.4)}" width="${L(2.8)}" height="${L(2.8)}" fill="#ffe0a0" opacity=".85" transform="rotate(45 ${X(0)} ${Y(112 + i * 20)})"/>`);
}
// outside approach
push(wBox(-10, 250, 10, 329, 'fill="#2b2442" stroke="#6b56a3" stroke-width="1.8"'));
for (const s of [-1, 1]) push(wLine(s * 8.6, 253, s * 8.6, 326, 'stroke="#9d7aff" stroke-width="1.5" stroke-dasharray="4 6" opacity=".7"'));
for (let i = 0; i < 4; i++) push(`<circle cx="${X(i % 2 === 0 ? -14.5 : 14.5)}" cy="${Y(266 + i * 18)}" r="5.5" fill="#ffd27a"/><circle cx="${X(i % 2 === 0 ? -14.5 : 14.5)}" cy="${Y(266 + i * 18)}" r="11" fill="#ffd27a" opacity=".18"/>`);

// dance floor
push(`<ellipse cx="${X(0)}" cy="${Y(32)}" rx="${L(108)}" ry="${L(88)}" fill="url(#glowViolet)"/>`);
push(wRect(0, 32, 132, 112, 'fill="#110d20" stroke="#ffd27a" stroke-width="2.2" rx="4"'));
for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
  const tx = -60.2 + 7 + c * 15.2, tz = -18.2 + 5.75 + r * 12.7;
  const bright = (r + c) % 2 === 0;
  const col = bright ? ((r + c) % 4 === 0 ? '#5a34b8' : '#472a96') : '#211746';
  push(wRect(tx, tz, 14, 11.5, `fill="${col}" stroke="${bright ? '#a984ff' : '#5d4a9a'}" stroke-width="1" rx="1.4"`));
}
push(wCircle(0, 32, 9.1, 'fill="#1c1238" stroke="#ffd27a" stroke-width="2"'));
push(wCircle(0, 32, 4.2, 'fill="none" stroke="#ff8ae0" stroke-width="1.6" stroke-dasharray="3 3"'));
push(text(X(0), Y(32) + 4, 'LH', 15, '#ffe6a8', { weight: 800, anchor: 'middle', family: 'Georgia, serif' }));
push(chip(X(-57), Y(32) - 30, 114, 24, 'LED DANCE FLOOR 8 × 8', '#160f2b', '#ffe6a8', '#ffd27a66', 11));

// stage deck, runway, platform and stairs
push(`<ellipse cx="${X(0)}" cy="${Y(-140)}" rx="${L(190)}" ry="${L(96)}" fill="url(#glowGold)"/>`);
push(wBox(-150, -214, 150, -126, 'fill="url(#stageGrad)" stroke="#ffd27a" stroke-width="2.6" rx="4"'));
push(wBox(-144, -208, 144, -132, 'fill="none" stroke="#ffd27a" stroke-opacity=".22" stroke-width="1" rx="2"'));
push(wBox(-11, -126, 11, -52, 'fill="#2a1b4e" stroke="#ffd27a" stroke-width="2"'));
push(wLine(-2.6, -122, -2.6, -56, 'stroke="#a26bff" stroke-width="1.8" opacity=".8"'));
push(wLine(2.6, -122, 2.6, -56, 'stroke="#a26bff" stroke-width="1.8" opacity=".8"'));
push(wCircle(0, -48, 17.2, 'fill="#241642" stroke="#ffd27a" stroke-width="2.4"'));
push(wCircle(0, -48, 15.5, 'fill="none" stroke="#ffe08a" stroke-width="1.4" stroke-dasharray="5 3"'));
push(wCircle(0, -48, 4.4, 'fill="#3a1d6e" stroke="#ffb4f0" stroke-width="1.2"'));
// stairs
for (const s of [-1, 1]) {
  push(wBox(s * 68 - 14, -126, s * 68 + 14, -107.8, 'fill="#3a2f5c" stroke="#ffd27a" stroke-width="1.4" rx="1.5"'));
  for (let i = 1; i < 7; i++) push(wLine(s * 68 - 13, -126 + i * 2.6, s * 68 + 13, -126 + i * 2.6, 'stroke="#ffd27a" stroke-opacity=".65" stroke-width="1.1"'));
}
// runway end stairs (descending toward +Z)
push(wBox(-8.5, -33.2, 8.5, -20.1, 'fill="#3a2f5c" stroke="#ffd27a" stroke-width="1.4" rx="1.5"'));
for (let i = 1; i < 6; i++) push(wLine(-7.8, -33.2 + i * 2.2, 7.8, -33.2 + i * 2.2, 'stroke="#ffd27a" stroke-opacity=".65" stroke-width="1.1"'));

// crowd barriers around the stage front, runway and dance floor
function barrierLine(x1, z1, x2, z2) {
  push(wLine(x1, z1, x2, z2, 'stroke="#dfe5f3" stroke-width="2.1" stroke-dasharray="5 3" stroke-linecap="round"'));
}
for (const s of [-1, 1]) {
  barrierLine(s * 150, -99, s * 90, -99);
  barrierLine(s * 52, -99, s * 18.5, -99);
  barrierLine(s * 17.5, -98, s * 17.5, -38);
  barrierLine(s * 64, -12, s * 22, -12);
  barrierLine(s * 66.5, -12, s * 66.5, 8);
  barrierLine(s * 66.5, 26, s * 66.5, 86);
  barrierLine(s * 64, 88, s * 22, 88);
}
// FOH booth
push(wRect(0, 105, 24, 12, 'fill="#1c1830" stroke="#ffd27a" stroke-width="1.8" rx="3"'));
push(wRect(0, 104, 16, 4, 'fill="#3d4a7a" stroke="#bfe0ff" stroke-width="1" rx="1"'));
push(text(X(0), Y(109) + 2, 'FOH', 9.5, '#ffe6a8', { anchor: 'middle', weight: 800, spacing: '1' }));

// ---------------------------------------------------------------------------
// The Grand Stage (top-down architectural symbols)
// ---------------------------------------------------------------------------
// top truss frame + towers
push(wBox(-172, -172.2, 172, -167.8, 'fill="#5a5f7c" stroke="#c8cde4" stroke-width="1.5"'));
for (let x = -168; x <= 168; x += 12) push(wLine(x, -172, x, -168, 'stroke="#c8cde4" stroke-width="1" opacity=".8"'));
push(wLine(-168, -172, 168, -168, 'stroke="#c8cde4" stroke-width="1" opacity=".55"'));
push(wLine(-168, -168, 168, -172, 'stroke="#c8cde4" stroke-width="1" opacity=".55"'));
for (const s of [-1, 1]) {
  push(wRect(s * 168, -170, 6.6, 6.6, 'fill="#2c2e44" stroke="#c8cde4" stroke-width="1.8"'));
  push(wLine(s * 52, -170, s * 168, -170, 'stroke="#707696" stroke-width="4" opacity=".75"'));
  // line arrays
  push(wRect(s * 147, -165.6, 13.4, 6.2, 'fill="#14121f" stroke="#b7bdd6" stroke-width="1.2" rx="1.5"'));
  push(wRect(s * 160.5, -156, 13.4, 6.2, 'fill="#14121f" stroke="#b7bdd6" stroke-width="1.2" rx="1.5"'));
  // truss fixtures
  for (const fx of [70, 100, 130]) push(`<circle cx="${X(s * fx)}" cy="${Y(-169)}" r="4.5" fill="${fx === 70 ? '#b07aff' : fx === 100 ? '#5fe0ff' : '#ff7ae0'}"/>`);
  // front corner fire bowls + torches
  push(flame(s * 142.5, -121, 0.9)); push(flame(s * 94, -130.6, 0.65)); push(flame(s * 127, -130.4, 0.6)); push(flame(s * 87, -102.5, 0.6)); push(flame(s * 21.6, -31, 0.6));
}
for (const fx of [-140, -105, -70, -35, 0, 35, 70, 105, 140]) push(`<circle cx="${X(fx)}" cy="${Y(-170)}" r="4.2" fill="#ffe6a8"/>`);
// delay towers
for (const s of [-1, 1]) {
  push(wRect(s * 137, 86, 5.5, 5.5, 'fill="#242238" stroke="#c8cde4" stroke-width="1.5"'));
  push(wRect(s * 137, 89.5, 12, 4, 'fill="#14121f" stroke="#b7bdd6" stroke-width="1" rx="1"'));
}
// central LED arch screen (curved glow in plan)
push(wCircle(0, -200, 44, 'fill="url(#screenGrad)" opacity=".92" stroke="#ffd27a" stroke-width="4"'));
push(wCircle(0, -200, 34, 'fill="#0f0a1e" stroke="#ffb8f0" stroke-width="2"'));
push(`<path d="M ${X(-25)} ${Y(-204)} C ${X(-8)} ${Y(-214)} ${X(10)} ${Y(-190)} ${X(26)} ${Y(-202)}" fill="none" stroke="#ff8ae0" stroke-width="3.2" opacity=".85"/>`);
push(`<path d="M ${X(-27)} ${Y(-193)} C ${X(-6)} ${Y(-182)} ${X(12)} ${Y(-208)} ${X(28)} ${Y(-194)}" fill="none" stroke="#6fe4ff" stroke-width="3" opacity=".85"/>`);
push(`<path d="M ${X(-22)} ${Y(-199)} C ${X(-2)} ${Y(-207)} ${X(7)} ${Y(-196)} ${X(22)} ${Y(-199)}" fill="none" stroke="#b791ff" stroke-width="2.4" opacity=".85"/>`);
push(text(X(0), Y(-200) + 4, 'LH', 17, '#ffffff', { anchor: 'middle', weight: 800, family: 'Georgia, serif' }));
// wing arch screens
for (const s of [-1, 1]) {
  push(wCircle(s * 107, -202, 21, 'fill="#24125c" stroke="#ffd27a" stroke-width="3"'));
  push(wCircle(s * 107, -202, 14, 'fill="#170d3e" stroke="#b98cff" stroke-width="1.6"'));
  push(`<polyline points="${X(s * 101)},${Y(-212)} ${X(s * 109)},${Y(-207)} ${X(s * 103)},${Y(-201)} ${X(s * 111)},${Y(-196)} ${X(s * 106)},${Y(-191)}" fill="none" stroke="#8ce7ff" stroke-width="2.4" stroke-linejoin="round"/>`);
  push(`<polyline points="${X(s * 112)},${Y(-210)} ${X(s * 106)},${Y(-203)} ${X(s * 112)},${Y(-198)}" fill="none" stroke="#ff9bf0" stroke-width="1.8" stroke-linejoin="round" opacity=".9"/>`);
}
// statue pedestals (colossal busts)
for (const s of [-1, 1]) {
  push(wRect(s * 61.5, -187, 32, 21, 'fill="#2c2440" stroke="#ffd27a" stroke-width="2" rx="2"'));
  push(wCircle(s * 61.5, -187, 7.6, 'fill="#e5dccb" stroke="#ffd27a" stroke-width="2.2"'));
  push(wCircle(s * 61.5, -187, 3.2, 'fill="#8c7f72"'));
  push(text(X(s * 61.5), Y(-168.5), 'STATUE', 9.5, '#ffe6a8', { anchor: 'middle', weight: 700, spacing: '1.2' }));
}
// columns
for (const s of [-1, 1]) {
  for (const cx of [43, 83, 133]) {
    push(wCircle(s * cx, cx === 43 ? -197.2 : -184, cx === 43 ? 3.5 : 5.4, `fill="#e8e0d2" stroke="#b58a45" stroke-width="${cx === 133 ? 2 : 1.6}"`));
  }
}
// DJ booth + podium
push(wCircle(0, -152, 13.5, 'fill="#261b46" stroke="#ffd27a" stroke-width="2"'));
push(wRect(0, -143, 15.5, 4, 'fill="#14101f" stroke="#ffd27a" stroke-width="1.5" rx="1.2"'));
push(text(X(0), Y(-152) + 3.2, 'DJ', 10.5, '#ffe6a8', { anchor: 'middle', weight: 800, spacing: '1' }));
push(text(X(0), Y(-152) + 16, 'X', 16, '#ffd27a', { anchor: 'middle', weight: 800, family: 'Georgia, serif' }));
// crest medallion + crown (above arch in object space, drawn to the north)
push(wCircle(0, -200, 10.5, 'fill="#f0c56b" stroke="#7a4f1e" stroke-width="2"'));
push(wCircle(0, -200, 6, 'fill="#1a1130" stroke="#ffe6a8" stroke-width="1.4"'));
push(text(X(0), Y(-200) + 3.4, 'LH', 10.5, '#fff2d2', { anchor: 'middle', weight: 800, family: 'Georgia, serif' }));
push(`<line x1="${X(0)}" y1="${Y(-254)}" x2="${X(0)}" y2="${Y(-248)}" stroke="none"/>`);

// laser fan lines from top rigs
const laserOrigins = [[-168, -170], [168, -170], [-56, -170], [56, -170]];
for (const [lx, lz] of laserOrigins) {
  for (const [dx, dz] of [[-90, -34], [70, -52], [120, -80]]) {
    push(wLine(lx, lz, lx + dx, lz + dz, `stroke="${lx < 0 ? '#8f9cff' : '#c38aff'}" stroke-width="1.4" opacity=".4"`));
  }
}
push(text(X(0), Y(-259), 'MAIN STAGE  •  LH GRAND ARCH  •  LED  •  LASER  •  PYRO', 13.5, '#ffe6a8', { anchor: 'middle', weight: 800, spacing: '2.4', stroke: '#1c1208', strokeWidth: 3 }));

// ---------------------------------------------------------------------------
// VIP terraces (left & right)
// ---------------------------------------------------------------------------
for (const side of [-1, 1]) {
  const cx = side * 207;
  push(wRect(cx, -34, 88, 144, 'fill="url(#vipGrad)" stroke="#8b63c9" stroke-width="2" rx="4"'));
  push(wRect(cx, -34, 7, 140, 'fill="#4b2f78" opacity=".7"'));
  for (const dx of [184, 228]) for (const dz of [-82, -32, 18]) {
    const sx = side * dx;
    push(wRect(sx, dz, 24, 9.2, 'fill="#6e4aa6" stroke="#e7b766" stroke-width="1.2" rx="2.6"'));
    push(wRect(sx, dz + 4.6, 25.4, 2.4, 'fill="#8a62c4" stroke="#e7b766" stroke-width="1" rx="1.2"'));
    push(wCircle(sx, dz - 9.8, 3.8, 'fill="#2a1c3f" stroke="#ffd27a" stroke-width="1.4"'));
    push(`<circle cx="${X(sx)}" cy="${Y(dz - 9.8)}" r="2.2" fill="#ffb35c"/>`);
  }
  // cabana roofs
  for (const [dx, dz] of [[228, -82.5], [228, 17.5], [184, 17.5]]) {
    push(wRect(side * dx, dz, 29, 29, `fill="#ffd27a" fill-opacity=".06" stroke="#ffd27a" stroke-width="1.8" stroke-dasharray="6 3" rx="3"`));
    push(text(X(side * dx), Y(dz) + 3.6, 'CABANA', 8.5, '#ffe0a0', { anchor: 'middle', weight: 700, spacing: '.8' }));
  }
  // fire bowls
  for (const fz of [-98, -7, 32]) push(flame(side * 206, fz, 0.8));
  // velvet rope edge with two entry gaps
  for (const [z1, z2] of [[-101, -67.5], [-42.5, 2], [20, 34]]) push(wLine(side * 165.4, z1, side * 165.4, z2, 'stroke="#c48cff" stroke-width="3.2" stroke-linecap="round"'));
  for (const zz of [-101, -67.5, -42.5, 2, 20, 34]) push(`<circle cx="${X(side * 165.4)}" cy="${Y(zz)}" r="3.6" fill="#ffd27a"/>`);
  // entry steps
  for (const ez of [-55, 11]) push(wRect(side * 161.8, ez, 5, 24, 'fill="#42365f" stroke="#ffd27a" stroke-width="1.2"'));
  // front railing
  push(wLine(side * 164.5, 38, side * 250.5, 38, 'stroke="#dfe5f3" stroke-width="2.2" stroke-dasharray="5 3"'));
  push(chip(X(side * 207) - 38, Y(-108) - 24, 76, 22, 'VIP LOUNGE', '#2e1e4c', '#ffe6a8', '#ffd27a88', 11));
}

// ---------------------------------------------------------------------------
// Tiki bar & chill garden
// ---------------------------------------------------------------------------
push(wRect(198, 185, 92, 86, 'fill="url(#wood)" stroke="#e0b06a" stroke-width="2" rx="4"'));
for (let i = 0; i < 12; i++) push(wLine(155 + i * 7.6, 143, 155 + i * 7.6, 227, 'stroke="#2a1a10" stroke-opacity=".35" stroke-width="1"'));
push(wRect(197, 176, 68, 58, 'fill="#a67a47" stroke="#f3ce8e" stroke-width="2.2" rx="5"'));
push(wRect(197, 176, 54, 45, 'fill="#8e6539" stroke="#f3ce8e" stroke-width="1.6" rx="4"'));
push(wRect(197, 176, 38, 31, 'fill="#b98a52" stroke="#f3ce8e" stroke-width="1.4" rx="3"'));
push(wRect(197, 176, 20, 14, 'fill="#8e6539" stroke="#f3ce8e" stroke-width="1.2" rx="2"'));
for (let i = 0; i < 7; i++) push(wLine(166 + i * 10, 150, 166 + i * 10, 202, 'stroke="#5b3b20" stroke-opacity=".35" stroke-width="1.2"'));
// bar counters (U)
push(wRect(196, 166.2, 44, 3.8, 'fill="#3b2418" stroke="#ffd27a" stroke-width="1.8" rx="1.4"'));
for (const s of [-1, 1]) push(wRect(196 + s * 22.4, 179.4, 3.8, 28, 'fill="#3b2418" stroke="#ffd27a" stroke-width="1.8" rx="1.4"'));
push(wRect(196, 194.2, 46, 3.4, 'fill="#2f1c14" stroke="#ffd27a" stroke-width="1.6" rx="1.2"'));
// sign & stools
push(wRect(197, 145.6, 29, 3.2, 'fill="#140d24" stroke="#ffd27a" stroke-width="1.8" rx="1.5"'));
push(text(X(197), Y(145.6) + 3.8, 'LH BAR', 11, '#ffe6a8', { anchor: 'middle', weight: 800, family: 'Georgia, serif', spacing: '1.4' }));
for (let i = 0; i < 5; i++) push(`<circle cx="${X(180 + i * 8)}" cy="${Y(160.7)}" r="4.4" fill="#5a3478" stroke="#ffd27a" stroke-width="1.4"/>`);
push(flame(236, 153, 0.55)); push(flame(158.5, 202, 0.55));
push(chip(X(197) - 44, Y(228) + 6, 88, 24, 'TIKI BAR & LOUNGE', '#3b2418', '#ffe6a8', '#ffd27a99', 11));

// chill garden
push(wRect(-197, 185, 90, 86, 'fill="url(#lawn)" stroke="#62b987" stroke-width="2" rx="8"'));
for (let i = 0; i < 16; i++) {
  const a = i * 1.7 + 0.3, rr = 7 + (i % 5) * 6;
  const gx = -197 + Math.cos(a * 0.7 + i) * rr, gz = 185 + Math.sin(a * 0.5 + i * 1.9) * rr * 0.8;
  if (Math.hypot(gx + 197, gz - 188) > 9) push(`<circle cx="${X(gx)}" cy="${Y(gz)}" r="1.8" fill="#8fd6a0" opacity=".5"/>`);
}
// stepping stones
for (const [px, pz] of [[-177, 160], [-181, 167], [-187, 173], [-192, 177.5], [-225, 164], [-214, 222], [-168, 204]]) push(wCircle(px, pz, 2.5, 'fill="#5a5370" stroke="#9a93b5" stroke-width="1"'));
// fire ring
push(wCircle(-197, 188, 7.6, 'fill="#ff9a3c" opacity=".22"'));
push(wCircle(-197, 188, 5.2, 'fill="none" stroke="#8c879e" stroke-width="5" stroke-dasharray="7 3" stroke-linecap="round"'));
push(flame(-197, 188, 1.5));
// daybeds
for (const a of [45, 135, 225, 315]) {
  const rad = a * Math.PI / 180;
  const bx = -197 + Math.cos(rad) * 14.2, bz = 188 + Math.sin(rad) * 14.2;
  const deg = (Math.atan2(-Math.cos(rad), -Math.sin(rad)) * 180 / Math.PI) + 90;
  push(`<g transform="rotate(${deg.toFixed(1)} ${X(bx)} ${Y(bz)})">${wRect(bx, bz, 10.2, 5.2, 'fill="#5a3a88" stroke="#e7b766" stroke-width="1.4" rx="2"')}${wRect(bx - 3.1, bz, 2.1, 3.3, 'fill="#d9a860" rx="1"')}${wRect(bx + 3.1, bz, 1.9, 4.1, 'fill="#7b4fb0" rx="1"')}</g>`);
  push(`<circle cx="${X(bx)}" cy="${Y(bz)}" r="2.2" fill="#ffcf7a"/>`);
}
push(chip(X(-197) - 46, Y(230) + 6, 92, 24, 'CHILL GARDEN', '#173e2c', '#d7ffe4', '#62b98799', 11));

// garden beds (mirror generated beds)
const beds = [[103, 242.3, 68, 6.2], [-103, 242.3, 68, 6.2], [104, 107.5, 34, 6.2], [-104, 107.5, 34, 6.2], [128, 74.5, 6, 24], [-128, 74.5, 6, 24], [-198, 235.5, 76, 5.6], [-117.5, 160, 6, 28], [-236, 130, 6, 20]];
for (const [bx, bz, bw, bd] of beds) {
  push(wRect(bx, bz, bw + 1.6, bd + 1.6, 'fill="#5c566f" rx="4"'));
  push(wRect(bx, bz, bw, bd, 'fill="#1f5f42" stroke="#7fd49b" stroke-width="1" rx="3"'));
  const n = Math.max(2, Math.round(bw / 7));
  for (let i = 0; i < n; i++) {
    const fx = bx - bw / 2 + (bw * (i + 0.5)) / n, fz = bz + ((i % 3) - 1) * (bd * 0.16);
    push(`<circle cx="${X(fx)}" cy="${Y(fz)}" r="${L(1.7)}" fill="${i % 3 === 0 ? '#e77ad0' : i % 3 === 1 ? '#ffd86b' : '#8ee6a8'}"/>`);
  }
}
// promenade planters + lanterns
for (const s of [-1, 1]) {
  for (const pz of [131, 161, 191, 221]) push(wRect(s * 27.2, pz, 9, 4.4, 'fill="#1d5a3f" stroke="#ffd27a" stroke-width="1.2" rx="2"'));
  for (const lz of [116, 146, 176, 206, 234]) {
    push(`<circle cx="${X(s * 23.2)}" cy="${Y(lz)}" r="8.5" fill="#ffb85c" opacity=".18"/>`);
    push(`<circle cx="${X(s * 23.2)}" cy="${Y(lz)}" r="3.6" fill="#ffcf7a" stroke="#7a4f1e" stroke-width="1"/>`);
  }
  for (const lz of [116, 146, 176, 206, 234]) push(`<circle cx="${X(s * 90)}" cy="${Y([-16, -20, -24, -28, -32][0] + 0)}" r="0" fill="none"/>`);
}
for (const [lx, lz] of [[-148, -116], [148, -116], [-148, 88], [148, 88], [-90, -16], [90, -16], [-90, 34], [90, 34], [-90, 82], [90, 82], [-18, 104], [18, 104]]) {
  push(`<circle cx="${X(lx)}" cy="${Y(lz)}" r="9" fill="#ffb85c" opacity=".16"/><circle cx="${X(lx)}" cy="${Y(lz)}" r="3.8" fill="#ffcf7a" stroke="#7a4f1e" stroke-width="1"/>`);
}

// string lights across the promenade
for (const sz of [122, 148, 174, 200, 226]) {
  push(`<path d="M ${X(-26.5)} ${Y(sz)} Q ${X(0)} ${Y(sz) + 16} ${X(26.5)} ${Y(sz)}" fill="none" stroke="#ffd27a" stroke-width="1.6" stroke-dasharray="2 5" opacity=".9"/>`);
  for (const s of [-1, 1]) {
    push(wCircle(s * 26.5, sz, 1.3, 'fill="#2d2c42" stroke="#ffd27a" stroke-width="1.2"'));
    push(`<circle cx="${X(s * 26.5)}" cy="${Y(sz)}" r="5" fill="#ffe6a8" opacity=".25"/>`);
  }
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const bx = -26.5 + 53 * t, bz = sz + 4 * (1 - Math.pow(2 * t - 1, 2)) * 2.4 * 0.57;
    push(`<circle cx="${X(bx)}" cy="${Y(bz)}" r="2.3" fill="${i % 3 === 0 ? '#ff9bd8' : '#ffe28a'}"/>`);
  }
}

// ---------------------------------------------------------------------------
// Entrance gate, marquee, check-in kiosks, spawn ring
// ---------------------------------------------------------------------------
const gz = 248.4;
push(wRect(0, gz + 0.4, 54, 9, 'fill="#2a2440" stroke="#8c7ab8" stroke-width="1.6"'));
push(wRect(0, 264, 22, 18, 'fill="#42163e" stroke="#ffd27a" stroke-width="1.2"'));
for (const s of [-1, 1]) {
  push(wRect(s * 27.6, gz, 13, 9, 'fill="#332b4d" stroke="#ffd27a" stroke-width="2.4" rx="2"'));
  push(wCircle(s * 27.6, gz, 7.5, 'fill="#e8e0d2" stroke="#c9973f" stroke-width="1.6"'));
  push(wRect(s * 36, 249.2, 15, 4.8, 'fill="#3a3352" stroke="#ffd27a" stroke-width="1.6" rx="1.4"'));
  push(flame(s * 36, 249.2, 0.55));
  // kiosks
  push(wRect(s * 41, 237, 11.5, 8.5, 'fill="#2c2544" stroke="#ffd27a" stroke-width="1.8" rx="2"'));
  push(wRect(s * 41, 233.4, 9.4, 1.8, 'fill="#1a1230" stroke="#ffe6a8" stroke-width="1" rx=".8"'));
  push(text(X(s * 41), Y(237) + 3.2, 'CHECK-IN', 8.5, '#ffe6a8', { anchor: 'middle', weight: 700, spacing: '.6' }));
  push(wLine(s * 41, 228.8, s * 27, 228.8, 'stroke="#dfe5f3" stroke-width="2" stroke-dasharray="5 3"'));
  push(flame(s * 20.8, gz - 4.6, 0.5));
}
push(wRect(0, gz, 52, 5.6, 'fill="#120c22" stroke="#ffd27a" stroke-width="2.6" rx="2.4"'));
push(text(X(0), Y(gz) + 2.2, 'LH CLUB', 15, '#ffe6a8', { anchor: 'middle', weight: 800, family: 'Georgia, serif', spacing: '3' }));
push(text(X(0), Y(gz) + 13.5, 'BEACH PARTY', 8.5, '#ffcf7a', { anchor: 'middle', weight: 700, spacing: '2.4' }));
push(wCircle(0, gz - 12, 7.4, 'fill="#f0c56b" stroke="#7a4f1e" stroke-width="2"'));
push(text(X(0), Y(gz - 12) + 3, 'LH', 9, '#2b1838', { anchor: 'middle', weight: 800, family: 'Georgia, serif' }));
// spawn ring
push(`<ellipse cx="${X(0)}" cy="${Y(214)}" rx="${L(10.5)}" ry="${L(9.2)}" fill="url(#glowViolet)"/>`);
push(wCircle(0, 214, 8.1, 'fill="#1c1238" stroke="#ffd27a" stroke-width="2.4" stroke-dasharray="6 2"'));
push(wCircle(0, 214, 5.7, 'fill="none" stroke="#ff9be6" stroke-width="1.4" stroke-dasharray="2 3"'));
push(text(X(0), Y(214) + 4, 'SPAWN', 10, '#ffe6a8', { anchor: 'middle', weight: 800, spacing: '1.4', stroke: '#160f2b', strokeWidth: 3 }));
push(`<path d="M ${X(0)} ${Y(203)} L ${X(0)} ${Y(167)}" stroke="#ffd27a" stroke-width="2.4" stroke-dasharray="7 6" fill="none" marker-end="url(#arrow)" opacity=".75"/>`);
push(text(X(7), Y(180), 'jalur ke panggung', 10.5, '#ffe6a8', { anchor: 'start', opacity: .85 }));

// ---------------------------------------------------------------------------
// Perimeter fence (gilded iron + pillars)
// ---------------------------------------------------------------------------
function fence(x1, z1, x2, z2, pillars = true) {
  push(wLine(x1, z1, x2, z2, 'stroke="#1c162e" stroke-width="6" stroke-linecap="round" opacity=".9"'));
  push(wLine(x1, z1, x2, z2, 'stroke="#ffd27a" stroke-width="2.4" stroke-linecap="round"'));
  push(wLine(x1, z1, x2, z2, 'stroke="#fff1cc" stroke-width="0.9" stroke-dasharray="2 9" opacity=".8"'));
  if (pillars) {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(len / 34));
    for (let i = 0; i <= n; i++) {
      const px = x1 + (x2 - x1) * (i / n), pz = z1 + (z2 - z1) * (i / n);
      push(`<circle cx="${X(px)}" cy="${Y(pz)}" r="4.6" fill="#ffcf7a" stroke="#4a3018" stroke-width="1.4"/><circle cx="${X(px)}" cy="${Y(pz)}" r="10" fill="#ffd27a" opacity=".12"/>`);
    }
  }
}
for (const s of [-1, 1]) {
  fence(s * 256, -108, s * 256, 250);
  fence(s * 151, -108, s * 256, -108);
  fence(s * 44, 250, s * 256, 250);
}
// gate wing walls bridge the columns to the fence
for (const s of [-1, 1]) push(wLine(s * 32, 249.2, s * 44, 250, 'stroke="#ffd27a" stroke-width="5" stroke-linecap="round"'));

// ---------------------------------------------------------------------------
// Zone badges + short map labels
// ---------------------------------------------------------------------------
push(badge(-134, -142, 1));
push(badge(27, -74, 2));
push(badge(-50, -4, 3, '#ff9be6'));
push(badge(-238, -101, 4, '#d7b3ff'));
push(badge(238, -101, 4, '#d7b3ff'));
push(badge(238, 188, 5, '#ffcf8e'));
push(badge(-238, 188, 6, '#9fe8b6'));
push(badge(-56, 264, 7, '#ffe6a8'));
push(badge(0, 119, 8, '#bfe0ff'));
push(text(X(0), Y(84) + 2, 'PLAZA UTAMA', 12.5, '#cfc6e8', { anchor: 'middle', weight: 700, spacing: '2.4', opacity: .7 }));
push(text(X(0), Y(62), '•  OPEN PLAZA  •', 10.5, '#a99fc9', { anchor: 'middle', spacing: '2', opacity: .65 }));
push(text(X(31), Y(172), 'PROMENADE', 12, '#ffe6a8', { anchor: 'middle', weight: 700, spacing: '3', rotate: -90, opacity: .8 }));
push(text(X(0), Y(-104), 'STAGE FRONT PIT', 10, '#d9d2f2', { anchor: 'middle', weight: 700, spacing: '1.8', opacity: .72 }));
push(text(X(-108), Y(238), 'TAMAN BUNGA', 9.5, '#ffe6a8', { anchor: 'middle', weight: 700, spacing: '1.4', opacity: .78 }));
push(text(X(108), Y(238), 'TAMAN BUNGA', 9.5, '#ffe6a8', { anchor: 'middle', weight: 700, spacing: '1.4', opacity: .78 }));

// outside approach caption
push(text(X(0), Y(312), 'GERBANG DEPAN', 10, '#ffe6a8', { anchor: 'middle', weight: 700, spacing: '2', opacity: .8 }));
// ocean label already merged along the rear shoreline
// compass
push(`<g transform="translate(${X(332)} ${Y(-286)})"><circle r="27" fill="#0d1730" fill-opacity=".72" stroke="#ffd27a" stroke-opacity=".6"/><path d="M0 -18 L7 3 L0 -2 L-7 3 Z" fill="#ffd27a"/><text y="19" text-anchor="middle" font-size="11" font-weight="800" fill="#ffe6a8" font-family="Arial">STAGE</text></g>`);
push(`</g>`);
// map border
push(`<rect x="${mapX}" y="${mapY}" width="${mapW}" height="${mapH}" rx="26" fill="none" stroke="#5a4a8c" stroke-width="2.2"/>`);
push(`<rect x="${mapX - 2}" y="${mapY - 2}" width="${mapW + 4}" height="${mapH + 4}" rx="28" fill="none" stroke="#ffd27a" stroke-opacity=".28" stroke-width="1.2"/>`);

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------
push(`<rect x="70" y="34" width="1460" height="108" rx="24" fill="#141027" stroke="#3b3160" stroke-width="1.5"/>`);
push(`<rect x="70" y="58" width="6" height="60" rx="3" fill="url(#gold)"/>`);
push(text(98, 88, 'LH CLUB', 46, 'url(#gold)', { family: 'Georgia, serif', weight: 800, spacing: '2' }));
push(text(340, 86, 'BEACH PARTY  •  CONCERT MAP', 22, '#f2e7cf', { weight: 800, spacing: '3.2' }));
push(text(98, 120, 'Peta layout & desain arena pesta pantai malam — panggung konser grand arch, dance floor LED, VIP lounge, tiki bar, chill garden, pagar & dekorasi.', 13.5, '#b9b2d8'));
push(chip(1292, 55, 96, 30, 'RBXL', 'rgba(255,210,122,.12)', '#ffe6a8', '#ffd27a88', 13));
push(chip(1398, 55, 108, 30, 'RBXLX', 'rgba(255,210,122,.12)', '#ffe6a8', '#ffd27a88', 13));
push(text(1514, 118, 'Roblox Studio • 8.700+ parts', 13, '#cfc7ea', { anchor: 'end', weight: 700 }));

// ---------------------------------------------------------------------------
// Right panel: legend, icons, quick specs
// ---------------------------------------------------------------------------
const px = 1176, py = 170, pw = 354, ph = 936;
push(`<rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="24" fill="#120e24" stroke="#3b3160" stroke-width="1.5"/>`);
push(text(px + 22, py + 36, 'ZONA & LEGENDA', 17, '#ffe6a8', { weight: 800, spacing: '2.2' }));
push(`<line x1="${px + 22}" y1="${py + 48}" x2="${px + pw - 22}" y2="${py + 48}" stroke="#3b3160" stroke-width="1.2"/>`);

const zones = [
  ['1', 'Grand Stage LH', 'Arch emas 48 stud, layar LED nebula & emblem LH, 2 patung kolosal, 6 kolom marmer, laser fan, api, line array.', '#ffd27a'],
  ['2', 'Runway & Thrust', 'Catwalk tengah + panggung bundar, tangga LED, barrier penonton, dan panggung DJ di depan arch.', '#ffb86b'],
  ['3', 'LED Dance Floor', 'Grid 8×8 tile warna-warni yang menari otomatis lewat script AtmosphereController.', '#ff9be6'],
  ['4', 'VIP Lounge', 'Teras kiri & kanan: 12 sofa, 6 meja sampanye, 6 cabana, fire bowl, dan velvet rope dengan 2 pintu masuk.', '#d7b3ff'],
  ['5', 'Tiki Bar', 'Bar U-shape, atap jerami bertingkat, rak 21 botol menyala, 5 kursi, dan sign LH BAR menggantung.', '#ffcf8e'],
  ['6', 'Chill Garden', 'Bonfire batu, 4 daybed, lantera, bunga, dan sign CHILL GARDEN untuk area santai.', '#9fe8b6'],
  ['7', 'Gate & Check-in', 'Gerbang marquee LH CLUB dua sisi, 2 kios check-in, taman bunga, 5 baris string lights, dan spawn ring.', '#ffe6a8'],
  ['8', 'FOH & Delay', 'Booth kontrol suara di belakang plaza, 2 delay tower, laser rig, dan panggung tetap terlihat dari segala sisi.', '#bfe0ff'],
];
let y = py + 74;
for (const [num, title, desc, col] of zones) {
  push(`<circle cx="${px + 28}" cy="${y - 4}" r="13" fill="${col}" stroke="#1a1230" stroke-width="2"/>`);
  push(text(px + 28, y + 0.6, num, 13.5, '#1a1230', { weight: 800, anchor: 'middle' }));
  push(text(px + 50, y, title, 15, '#f4ecdc', { weight: 800 }));
  const lines = wrapWords(desc, 49).slice(0, 3);
  lines.forEach((line, li) => push(text(px + 50, y + 17 + li * 13.5, line, 11.2, '#b9b2d8')));
  y += 54 + Math.max(0, lines.length - 2) * 14;
}
y += 4;
push(`<line x1="${px + 22}" y1="${y}" x2="${px + pw - 22}" y2="${y}" stroke="#3b3160" stroke-width="1.2"/>`);
push(text(px + 22, y + 24, 'SIMBOL PETA', 14, '#ffe6a8', { weight: 800, spacing: '1.8' }));
const iconTop = y + 42;
const icons = [
  ['fence', 'Perimeter fence'],
  ['barrier', 'Crowd barrier'],
  ['fire', 'Fire bowl / api'],
  ['string', 'String lights'],
  ['palm', 'Palm & garden'],
  ['rope', 'Velvet rope VIP'],
];
icons.forEach(([kind, label], idx) => {
  const colX = px + 22 + (idx % 2) * (pw / 2 - 4);
  const iy = iconTop + Math.floor(idx / 2) * 27;
  const ix = colX + 14;
  if (kind === 'fence') {
    push(`<line x1="${ix - 11}" y1="${iy}" x2="${ix + 11}" y2="${iy}" stroke="#ffd27a" stroke-width="3"/><circle cx="${ix}" cy="${iy}" r="3.8" fill="#ffcf7a" stroke="#4a3018"/>`);
  } else if (kind === 'barrier') {
    push(`<line x1="${ix - 11}" y1="${iy}" x2="${ix + 11}" y2="${iy}" stroke="#dfe5f3" stroke-width="2.2" stroke-dasharray="5 3"/>`);
  } else if (kind === 'fire') {
    push(`<circle cx="${ix}" cy="${iy}" r="7.5" fill="#ff9a3c" opacity=".25"/><circle cx="${ix}" cy="${iy}" r="4.4" fill="#ff8a2e"/><circle cx="${ix}" cy="${iy}" r="2.1" fill="#ffe27a"/>`);
  } else if (kind === 'string') {
    push(`<path d="M ${ix - 12} ${iy - 3} Q ${ix} ${iy + 8} ${ix + 12} ${iy - 3}" fill="none" stroke="#ffd27a" stroke-width="1.5" stroke-dasharray="2 4"/><circle cx="${ix - 5}" cy="${iy + 2}" r="2.1" fill="#ffe28a"/><circle cx="${ix + 3}" cy="${iy + 3.2}" r="2.1" fill="#ff9bd8"/>`);
  } else if (kind === 'palm') {
    push(`<g transform="translate(${ix} ${iy + 4}) scale(.4)"><path d="M0 10 C-2 3 -3 -4 1 -11" stroke="#7a5636" stroke-width="3.6" fill="none"/><g fill="none" stroke="#3fb97a" stroke-width="3.6" stroke-linecap="round"><path d="M1 -11 C-7 -17 -14 -14 -17 -8"/><path d="M1 -11 C7 -18 15 -16 18 -9"/><path d="M1 -11 C-4 -21 0 -27 4 -29"/><path d="M1 -11 C6 -21 13 -24 16 -25"/></g></g>`);
  } else {
    push(`<path d="M ${ix - 11} ${iy - 4} Q ${ix} ${iy + 7} ${ix + 11} ${iy - 4}" fill="none" stroke="#c48cff" stroke-width="3" stroke-linecap="round"/><circle cx="${ix - 11}" cy="${iy - 4}" r="2.8" fill="#ffd27a"/><circle cx="${ix + 11}" cy="${iy - 4}" r="2.8" fill="#ffd27a"/>`);
  }
  push(text(colX + 34, iy + 4.2, label, 11.6, '#cfc8e8'));
});
const iconsEnd = iconTop + 3 * 27;
// quick specs
const sy = Math.max(iconsEnd + 12, py + ph - 200);
push(`<rect x="${px + 18}" y="${sy}" width="${pw - 36}" height="${py + ph - sy - 18}" rx="16" fill="#191231" stroke="#ffd27a" stroke-opacity=".35" stroke-width="1.2"/>`);
push(text(px + 34, sy + 28, 'SPESIFIKASI CEPAT', 13.5, '#ffe6a8', { weight: 800, spacing: '1.6' }));
const specs = [
  'Area berpagar: ±512 × 358 stud',
  'Pulau & laut: ±760 × 660 stud',
  '8.700+ part • 23 api • 83 lampu • 30 palm',
  'Script: AtmosphereController (server)',
  'Tanpa asset pihak ketiga — part bawaan Roblox',
  'Buka: Roblox Studio → File → Open from File',
  'Publish: Home → Publish to Roblox',
];
let ty = sy + 52;
for (const line of specs) {
  push(`<circle cx="${px + 30}" cy="${ty - 4}" r="2.2" fill="#ffd27a"/>`);
  push(text(px + 40, ty, line, 11.6, '#d8d1ef'));
  ty += 21;
}
// footer under map
push(text(X(-390) + 2, 1140, 'Peta skematik top-down — proporsi, posisi, dan zona mengikuti file place LHClub_BeachParty. Teks LED, pencahayaan malam, api, dan efek laser tampil penuh di Roblox Studio.', 12, '#8f88b3'));
push(text(X(390) - 2, 1140, 'LH CLUB • v1.0', 12, '#ffd27a', { anchor: 'end', weight: 800, spacing: '1.4' }));
push(`</svg>`);

const svg = out.join('\n');
fs.mkdirSync(OUT_DIR, { recursive: true });
const file = path.join(OUT_DIR, 'peta-layout.svg');
fs.writeFileSync(file, svg, 'utf8');
console.log('Layout plan written: ' + file + ' (' + Math.round(Buffer.byteLength(svg) / 1024) + ' KB)');
