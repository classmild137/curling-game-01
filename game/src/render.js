// Button & Broom — all drawing: pebbled ice, the house, granite stones with
// coloured handles, sweepers and their brush trail, the scoreboard with
// hammer, menus, help and the match scorecard. Canvas 2D, logical 1280x720.

import { SHEET, HOUSE, TEAMS } from './config.js';
import { inHouse, distToButton } from './physics.js';

export const W = 1280, H = 720;
const SHEET_RECT = { x: 24, y: 96, w: 1232, h: 512 };
const WORLD = { x0: -1.5, x1: 44.5, y0: -9.2, y1: 9.2 };
export function px(x) { return SHEET_RECT.x + (x - WORLD.x0) / (WORLD.x1 - WORLD.x0) * SHEET_RECT.w; }
export function py(y) { return SHEET_RECT.y + (y - WORLD.y0) / (WORLD.y1 - WORLD.y0) * SHEET_RECT.h; }
export function unpx(mx) { return WORLD.x0 + (mx - SHEET_RECT.x) / SHEET_RECT.w * (WORLD.x1 - WORLD.x0); }
export function unpy(my) { return WORLD.y0 + (my - SHEET_RECT.y) / SHEET_RECT.h * (WORLD.y1 - WORLD.y0); }
const SX = SHEET_RECT.w / (WORLD.x1 - WORLD.x0);
const SY = SHEET_RECT.h / (WORLD.y1 - WORLD.y0);
export const STONE_PX = 17;

// Deterministic pebble texture, baked once.
let iceCanvas = null;
function bakeIce() {
  iceCanvas = document.createElement('canvas');
  iceCanvas.width = SHEET_RECT.w; iceCanvas.height = SHEET_RECT.h;
  const c = iceCanvas.getContext('2d');
  const grad = c.createLinearGradient(0, 0, SHEET_RECT.w, SHEET_RECT.h);
  grad.addColorStop(0, '#dceef7'); grad.addColorStop(0.5, '#eef7fc'); grad.addColorStop(1, '#d4e9f4');
  c.fillStyle = grad; c.fillRect(0, 0, SHEET_RECT.w, SHEET_RECT.h);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 9000; i++) { // pebble droplets catch the light
    const x = rnd() * SHEET_RECT.w, y = rnd() * SHEET_RECT.h, r = 0.6 + rnd() * 1.5;
    c.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(150,190,215,0.35)';
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  }
  for (let i = 0; i < 46; i++) { // old slide tracks, faint
    c.strokeStyle = 'rgba(170,205,230,0.16)'; c.lineWidth = 5 + rnd() * 8;
    c.beginPath();
    const y = rnd() * SHEET_RECT.h;
    c.moveTo(rnd() * 300, y);
    c.bezierCurveTo(400, y + (rnd() - 0.5) * 60, 800, y + (rnd() - 0.5) * 60, SHEET_RECT.w, y + (rnd() - 0.5) * 40);
    c.stroke();
  }
}

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function text(c, s, x, y, size, colour, align = 'left', weight = 700) {
  c.fillStyle = colour; c.font = `${weight} ${size}px system-ui, sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle'; c.fillText(s, x, y);
}

export function drawSheet(c, G) {
  if (!iceCanvas) bakeIce();
  // Rink surround: dark boards, crowd banks top and bottom, banners.
  c.fillStyle = '#10222e'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#1b3a4a'; rr(c, SHEET_RECT.x - 10, SHEET_RECT.y - 10, SHEET_RECT.w + 20, SHEET_RECT.h + 20, 14); c.fill();
  c.save();
  rr(c, SHEET_RECT.x, SHEET_RECT.y, SHEET_RECT.w, SHEET_RECT.h, 8); c.clip();
  c.drawImage(iceCanvas, SHEET_RECT.x, SHEET_RECT.y);
  // House rings, painted under the ice sheen.
  const ringColours = ['#2e6fb7', '#f4f8fb', '#d63a3a', '#f4f8fb'];
  SHEET.rings.forEach((r, i) => {
    c.fillStyle = ringColours[i];
    c.beginPath(); c.ellipse(px(HOUSE.x), py(0), r * SX, r * SY, 0, 0, 7); c.fill();
  });
  c.strokeStyle = 'rgba(20,50,80,0.35)'; c.lineWidth = 1.5;
  SHEET.rings.forEach(r => { c.beginPath(); c.ellipse(px(HOUSE.x), py(0), r * SX, r * SY, 0, 0, 7); c.stroke(); });
  // Lines: centre, tee, hog, back, sides, hack.
  c.strokeStyle = 'rgba(30,70,110,0.5)'; c.lineWidth = 2;
  line(c, px(-1), py(0), px(44), py(0));
  c.strokeStyle = 'rgba(214,58,58,0.75)'; c.lineWidth = 4;
  line(c, px(SHEET.hogX), py(-SHEET.halfWidth), px(SHEET.hogX), py(SHEET.halfWidth));
  c.strokeStyle = 'rgba(30,70,110,0.65)'; c.lineWidth = 2.5;
  line(c, px(SHEET.teeX), py(-SHEET.halfWidth), px(SHEET.teeX), py(SHEET.halfWidth));
  line(c, px(SHEET.backX), py(-SHEET.halfWidth), px(SHEET.backX), py(SHEET.halfWidth));
  line(c, px(-1), py(-SHEET.halfWidth), px(44), py(-SHEET.halfWidth));
  line(c, px(-1), py(SHEET.halfWidth), px(44), py(SHEET.halfWidth));
  // Free-guard zone shading between hog and house.
  c.fillStyle = 'rgba(46,111,183,0.07)';
  c.fillRect(px(SHEET.hogX), py(-SHEET.halfWidth), px(SHEET.teeX - SHEET.houseR) - px(SHEET.hogX), py(SHEET.halfWidth) - py(-SHEET.halfWidth));
  // Hack: two footholds.
  c.fillStyle = '#33424e';
  rr(c, px(SHEET.hackX) - 16, py(0) - 26, 10, 20, 3); c.fill();
  rr(c, px(SHEET.hackX) - 16, py(0) + 6, 10, 20, 3); c.fill();
  text(c, 'HOG LINE', px(SHEET.hogX) - 6, py(-SHEET.halfWidth) + 14, 11, 'rgba(160,40,40,0.85)', 'right');
  text(c, 'FREE-GUARD ZONE', (px(SHEET.hogX) + px(SHEET.teeX - SHEET.houseR)) / 2, py(SHEET.halfWidth) - 13, 11, 'rgba(30,80,140,0.7)', 'center');
  text(c, 'BACK LINE', px(SHEET.backX) + 5, py(-SHEET.halfWidth) + 14, 11, 'rgba(30,70,110,0.8)', 'left');
  text(c, G.venue.toUpperCase(), px(12), py(-SHEET.halfWidth) + 16, 13, 'rgba(30,80,140,0.55)', 'center', 800);
  drawTrail(c, G);
  c.restore();
  drawCrowd(c, G.time); // banks in the aprons above and below the sheet
}

function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }

function drawCrowd(c, time) {
  c.fillStyle = '#16303f'; // dark aprons the crowd banks sit on
  c.fillRect(SHEET_RECT.x, SHEET_RECT.y + 2, SHEET_RECT.w, 46);
  c.fillRect(SHEET_RECT.x, SHEET_RECT.y + SHEET_RECT.h - 48, SHEET_RECT.w, 46);
  let seed = 987654;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const coats = ['#c94f4f', '#4f79c9', '#e0b34f', '#5aa469', '#8b5cf6', '#d97b4f', '#4fb3c9'];
  for (const bankY of [112, 566]) {
    for (let i = 0; i < 110; i++) {
      const x = 20 + rnd() * (W - 40), y = bankY + rnd() * 26;
      const bob = Math.sin(time * 2.2 + i * 1.7) * 1.6;
      c.fillStyle = coats[i % coats.length];
      c.beginPath(); c.arc(x, y + bob, 5.5, 0, 7); c.fill();
      c.fillStyle = '#e8c39a';
      c.beginPath(); c.arc(x, y - 6 + bob, 3.6, 0, 7); c.fill();
    }
  }
}

// The brush trail: a polished sheen ribbon where sweepers have worked,
// plus fading ice spray. This is the visible proof sweeping bends the line.
function drawTrail(c, G) {
  if (G.trail.length < 2) return;
  for (let i = 1; i < G.trail.length; i++) {
    const a = G.trail[i - 1], b = G.trail[i];
    const alpha = Math.max(0, 0.5 - b.age * 0.14);
    if (alpha <= 0) continue;
    c.strokeStyle = b.swept ? `rgba(120,200,240,${alpha})` : `rgba(190,220,240,${alpha * 0.55})`;
    c.lineWidth = b.swept ? 30 : 15; c.lineCap = 'round';
    line(c, px(a.x), py(a.y), px(b.x), py(b.y));
  }
  c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 2;
  c.beginPath();
  G.trail.forEach((p, i) => { const X = px(p.x), Y = py(p.y); i ? c.lineTo(X, Y) : c.moveTo(X, Y); });
  c.stroke();
}

export function drawStone(c, s, teamColour, opts = {}) {
  const X = px(s.x), Y = py(s.y), R = STONE_PX * (opts.scale || 1);
  c.fillStyle = 'rgba(20,40,60,0.28)';
  c.beginPath(); c.ellipse(X + 3, Y + 5, R, R * 0.82, 0, 0, 7); c.fill();
  const granite = c.createRadialGradient(X - R * 0.4, Y - R * 0.45, R * 0.2, X, Y, R);
  granite.addColorStop(0, '#9aa7b1'); granite.addColorStop(0.55, '#5d6a74'); granite.addColorStop(1, '#39434b');
  c.fillStyle = granite;
  c.beginPath(); c.arc(X, Y, R, 0, 7); c.fill();
  c.strokeStyle = 'rgba(15,25,35,0.6)'; c.lineWidth = 1.5; c.stroke();
  // Running band + speckles.
  c.strokeStyle = 'rgba(220,235,245,0.5)'; c.lineWidth = 2;
  c.beginPath(); c.arc(X, Y, R * 0.8, 0, 7); c.stroke();
  // Handle: coloured grip rotating with the stone's turn.
  const a = s.spin || 0;
  c.save(); c.translate(X, Y); c.rotate(a);
  c.fillStyle = teamColour.dark;
  rr(c, -R * 0.62, -R * 0.3, R * 1.24, R * 0.6, R * 0.28); c.fill();
  const grip = c.createLinearGradient(0, -R * 0.3, 0, R * 0.3);
  grip.addColorStop(0, teamColour.light); grip.addColorStop(0.5, teamColour.main); grip.addColorStop(1, teamColour.dark);
  c.fillStyle = grip;
  rr(c, -R * 0.55, -R * 0.24, R * 1.1, R * 0.48, R * 0.22); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.85)';
  c.beginPath(); c.arc(0, 0, R * 0.13, 0, 7); c.fill();
  c.restore();
  if (opts.counting) {
    c.strokeStyle = '#ffd94d'; c.lineWidth = 3;
    c.setLineDash([5, 4]);
    c.beginPath(); c.arc(X, Y, R + 5, 0, 7); c.stroke();
    c.setLineDash([]);
  }
  if (opts.shotStone) text(c, '★', X, Y - R - 11, 15, '#ffd94d', 'center');
}

// Two sweepers skating beside the moving stone, brooms scrubbing the ice.
export function drawSweepers(c, G) {
  const s = G.movingStone;
  if (!s || !G.sweepingNow) return;
  const colour = G.teamColours[s.team];
  for (const side of [-1, 1]) {
    const X = px(s.x) + 40, Y = py(s.y) + side * 44;
    const scrub = Math.sin(G.time * 26 + side * 2) * 7;
    // Broom: shaft to the ice just ahead of the stone, head scrubbing.
    c.strokeStyle = '#7a5230'; c.lineWidth = 4; c.lineCap = 'round';
    line(c, X, Y - 8, px(s.x) + 30 + scrub, py(s.y) + side * 10);
    c.fillStyle = colour.main;
    rr(c, px(s.x) + 20 + scrub, py(s.y) + side * 10 - 5, 22, 10, 3); c.fill();
    // Sweeper body from above: shoulders, head, team jacket.
    c.fillStyle = 'rgba(20,40,60,0.25)';
    c.beginPath(); c.ellipse(X + 2, Y + 4, 13, 10, 0, 0, 7); c.fill();
    c.fillStyle = colour.main;
    c.beginPath(); c.ellipse(X, Y, 13, 10.5, side * 0.4, 0, 7); c.fill();
    c.fillStyle = '#f4f8fb'; // jacket stripe so sweepers read as people
    c.beginPath(); c.ellipse(X, Y, 9, 4, side * 0.4, 0, 7); c.fill();
    c.fillStyle = colour.dark;
    c.beginPath(); c.ellipse(X + 6, Y + side * 5, 7, 5, side * 0.4, 0, 7); c.fill();
    c.fillStyle = '#e8c39a';
    c.beginPath(); c.arc(X - 3, Y - side * 3, 5.5, 0, 7); c.fill();
    c.fillStyle = colour.dark;
    c.beginPath(); c.arc(X - 3, Y - side * 3, 5.5, Math.PI, 0); c.fill(); // cap
  }
  text(c, 'SWEEP! SWEEP!', px(s.x) + 30, py(s.y) - 58, 15, '#0b5e8a', 'center', 900);
}

// The skip stands behind the house, broom on the target, gesturing.
export function drawSkip(c, G) {
  const team = G.turnTeam;
  const X = px(SHEET.backX) + 34, Y = py(G.aimTargetY ?? 0);
  const colour = G.teamColours[team];
  c.fillStyle = colour.main;
  c.beginPath(); c.ellipse(X, Y, 12, 15, 0, 0, 7); c.fill();
  c.fillStyle = '#e8c39a';
  c.beginPath(); c.arc(X, Y - 4, 6, 0, 7); c.fill();
  c.strokeStyle = '#7a5230'; c.lineWidth = 3.5;
  const wave = G.mode === 'slide' && G.sweepingNow ? Math.sin(G.time * 10) * 8 : 0;
  line(c, X - 8, Y + 6, X - 34, Y + 16 + wave);
  text(c, 'SKIP', X, Y + 30, 10, 'rgba(255,255,255,0.75)', 'center', 800);
}

export function drawAimPreview(c, G) {
  if (!G.preview || !G.preview.length) return;
  G.preview.forEach((p, i) => {
    if (i % 2) return;
    const t = i / G.preview.length;
    c.fillStyle = `rgba(255,140,0,${0.95 - t * 0.45})`;
    c.beginPath(); c.arc(px(p.x), py(p.y), 4.5 - t * 2, 0, 7); c.fill();
  });
  const rest = G.preview[G.preview.length - 1];
  c.strokeStyle = '#ff8c00'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(px(rest.x), py(rest.y), STONE_PX, 0, 7); c.stroke();
  line(c, px(rest.x) - 8, py(rest.y), px(rest.x) + 8, py(rest.y));
  line(c, px(rest.x), py(rest.y) - 8, px(rest.x), py(rest.y) + 8);
  if (rest.hitId != null) text(c, 'CONTACT', px(rest.x), py(rest.y) - 30, 12, '#b35c00', 'center', 900);
}

// Top scoreboard: end, hammer, score, stones left — always on screen.
export function drawHud(c, G) {
  c.fillStyle = 'rgba(8,24,36,0.94)'; rr(c, 14, 8, W - 28, 78, 12); c.fill();
  c.strokeStyle = 'rgba(120,190,230,0.4)'; c.lineWidth = 1.5; rr(c, 14, 8, W - 28, 78, 12); c.stroke();
  text(c, 'BUTTON & BROOM', 34, 32, 21, '#ffffff', 'left', 900);
  text(c, G.venue, 34, 58, 13, '#9fc6dd', 'left', 600);
  // Team panels.
  [0, 1].forEach(t => {
    const x = 330 + t * 330;
    const active = G.turnTeam === t && (G.mode === 'aim' || G.mode === 'charge' || G.mode === 'slide' || G.mode === 'aiAim');
    c.fillStyle = active ? 'rgba(255,217,77,0.16)' : 'rgba(255,255,255,0.05)';
    rr(c, x, 16, 312, 62, 10); c.fill();
    if (active) { c.strokeStyle = '#ffd94d'; c.lineWidth = 2; rr(c, x, 16, 312, 62, 10); c.stroke(); }
    c.fillStyle = G.teamColours[t].main;
    c.beginPath(); c.arc(x + 24, 47, 13, 0, 7); c.fill();
    text(c, TEAMS[t].symbol, x + 24, 48, 13, '#ffffff', 'center', 900);
    text(c, G.teamNames[t], x + 46, 34, 17, '#ffffff', 'left', 800);
    text(c, G.teamClubs[t], x + 46, 58, 12, '#9fc6dd', 'left', 600);
    text(c, String(G.score[t]), x + 252, 47, 38, '#ffffff', 'center', 900);
    if (G.hammer === t) text(c, '⚒ HAMMER', x + 252, 72, 11, '#ffd94d', 'center', 900);
    // Stones remaining as pips.
    for (let i = 0; i < G.stonesPerEnd; i++) {
      c.fillStyle = i < G.stonesLeft[t] ? G.teamColours[t].main : 'rgba(255,255,255,0.16)';
      c.beginPath(); c.arc(x + 150 + i * 13, 66, 5, 0, 7); c.fill();
    }
  });
  text(c, `END ${Math.min(G.endNum, G.totalEnds)} / ${G.totalEnds}${G.extraEnd ? ' +' : ''}`, 1062, 32, 20, '#ffd94d', 'left', 900);
  text(c, G.lyingText, 1062, 58, 14, '#cfe8f5', 'left', 700);
  // Bottom strip: message, shot log tail, controls hint.
  c.fillStyle = 'rgba(8,24,36,0.94)'; rr(c, 14, H - 88, W - 28, 80, 12); c.fill();
  c.strokeStyle = 'rgba(120,190,230,0.4)'; rr(c, 14, H - 88, W - 28, 80, 12); c.stroke();
  text(c, G.message, 34, H - 62, 19, '#ffffff', 'left', 800);
  text(c, G.subMessage, 34, H - 34, 14, '#9fc6dd', 'left', 600);
  const logTail = G.log.slice(-3);
  logTail.forEach((entry, i) => text(c, entry, W - 34, H - 66 + i * 22, 13, '#cfe8f5', 'right', 600));
  if (G.mode === 'slide') drawStamina(c, G);
  if (G.mode === 'aim' || G.mode === 'charge' || G.mode === 'aiAim') drawWeightMeter(c, G);
}

function drawWeightMeter(c, G) {
  const x = 470, y = H - 122, w = 340, h = 20;
  c.fillStyle = 'rgba(8,24,36,0.9)'; rr(c, x - 12, y - 30, w + 24, 62, 10); c.fill();
  text(c, `WEIGHT ${Math.round(G.aim.weight)}`, x, y - 14, 13, '#ffffff', 'left', 900);
  text(c, G.aim.turn > 0 ? 'IN-TURN ↷ curls right' : 'OUT-TURN ↶ curls left', x + w, y - 14, 13, '#ffd94d', 'right', 800);
  const grad = c.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#4fb3c9'); grad.addColorStop(0.55, '#5aa469');
  grad.addColorStop(0.8, '#e0b34f'); grad.addColorStop(1, '#d63a3a');
  c.fillStyle = 'rgba(255,255,255,0.14)'; rr(c, x, y, w, h, 6); c.fill();
  c.fillStyle = grad; rr(c, x, y, w * Math.min(1, G.aim.weight / 100), h, 6); c.fill();
  // Zone markers: guard / draw / take-out.
  [[47, 'GUARD'], [62, 'DRAW'], [84, 'TAKE-OUT']].forEach(([wgt, label]) => {
    const mx = x + w * wgt / 100;
    c.fillStyle = '#ffffff'; c.fillRect(mx - 1, y - 3, 2, h + 6);
    text(c, label, mx, y + h + 11, 10, '#cfe8f5', 'center', 800);
  });
}

function drawStamina(c, G) {
  const x = 470, y = H - 122, w = 340;
  c.fillStyle = 'rgba(8,24,36,0.9)'; rr(c, x - 12, y - 30, w + 24, 56, 10); c.fill();
  text(c, G.sweepingNow ? 'SWEEPING — line straightening, stone carrying!' : 'Hold SPACE / mouse to sweep', x, y - 14, 13, '#ffffff', 'left', 900);
  c.fillStyle = 'rgba(255,255,255,0.14)'; rr(c, x, y, w, 16, 6); c.fill();
  c.fillStyle = G.stamina > 25 ? '#4fd1c5' : '#d63a3a';
  rr(c, x, y, w * Math.max(0, G.stamina) / 100, 16, 6); c.fill();
  text(c, 'sweeper stamina', x + w, y + 28, 11, '#9fc6dd', 'right', 600);
}

// House close-up inset so buried stones stay readable.
export function drawHouseInset(c, G) {
  const cx = 118, cy = 494, R = 72;
  c.fillStyle = 'rgba(8,24,36,0.88)';
  c.beginPath(); c.arc(cx, cy, R + 14, 0, 7); c.fill();
  c.strokeStyle = 'rgba(120,190,230,0.5)'; c.lineWidth = 2;
  c.beginPath(); c.arc(cx, cy, R + 14, 0, 7); c.stroke();
  const ringColours = ['#2e6fb7', '#f4f8fb', '#d63a3a', '#f4f8fb'];
  SHEET.rings.forEach((r, i) => {
    c.fillStyle = ringColours[i];
    c.beginPath(); c.arc(cx, cy, r / SHEET.houseR * R, 0, 7); c.fill();
  });
  const scale = R / SHEET.houseR;
  const sorted = [...G.stones].filter(s => s.inPlay).sort((a, b) => a.x - b.x);
  for (const s of sorted) {
    const dx = (s.x - HOUSE.x) * scale, dy = s.y * scale;
    if (Math.hypot(dx, dy) > R + 16) continue;
    c.fillStyle = '#4a565f';
    c.beginPath(); c.arc(cx + dx, cy + dy, SHEET.stoneR * scale, 0, 7); c.fill();
    c.fillStyle = G.teamColours[s.team].main;
    c.beginPath(); c.arc(cx + dx, cy + dy, SHEET.stoneR * scale * 0.55, 0, 7); c.fill();
  }
  c.fillStyle = 'rgba(8,24,36,0.9)'; rr(c, cx - 34, cy - R - 34, 68, 20, 8); c.fill();
  text(c, 'HOUSE', cx, cy - R - 24, 12, '#cfe8f5', 'center', 900);
}

export function drawParticles(c, G) {
  for (const p of G.particles) {
    c.fillStyle = `rgba(255,255,255,${Math.max(0, 0.85 - p.age * 1.4)})`;
    c.beginPath(); c.arc(px(p.x), py(p.y), p.r, 0, 7); c.fill();
  }
}

export function drawButtons(c, G) {
  for (const b of G.buttons) {
    c.fillStyle = b.active ? '#ffd94d' : b.hover ? 'rgba(70,140,190,0.95)' : 'rgba(24,58,82,0.95)';
    rr(c, b.x, b.y, b.w, b.h, 10); c.fill();
    c.strokeStyle = b.active ? '#fff3c4' : 'rgba(150,205,240,0.6)'; c.lineWidth = 1.5;
    rr(c, b.x, b.y, b.w, b.h, 10); c.stroke();
    text(c, b.label, b.x + b.w / 2, b.y + b.h / 2, b.size || 16, b.active ? '#17303f' : '#ffffff', 'center', 800);
    if (b.sub) text(c, b.sub, b.x + b.w / 2, b.y + b.h / 2 + 17, 11, b.active ? '#4a5a3a' : '#9fc6dd', 'center', 600);
  }
}

export function panel(c, x, y, w, h, title) {
  c.fillStyle = 'rgba(6,20,32,0.93)'; rr(c, x, y, w, h, 16); c.fill();
  c.strokeStyle = 'rgba(255,217,77,0.55)'; c.lineWidth = 2; rr(c, x, y, w, h, 16); c.stroke();
  if (title) text(c, title, x + w / 2, y + 34, 26, '#ffd94d', 'center', 900);
}
export { rr, text };
