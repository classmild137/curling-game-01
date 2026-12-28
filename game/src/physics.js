// Button & Broom — stone physics: sliding friction, curl that grows as a
// stone slows, elastic stone-on-stone collisions, and the rules helpers
// (house scoring, free-guard zone, out-of-play) the match engine calls.
// Pure functions over plain stone objects so the AI can simulate shots
// with exactly the physics the player feels.

import { SHEET, HOUSE } from './config.js';

export const BASE_FRICTION = 2.15;   // sheet-units / s^2 on standard ice
export const RESTITUTION = 0.92;     // granite on granite: lively, not bouncy
export const STOP_SPEED = 0.06;

// A stone: {id, team, x, y, vx, vy, turn (-1|1), curlAmt, inPlay, delivered}
export function makeStone(id, team, x, y) {
  return { id, team, x, y, vx: 0, vy: 0, turn: 1, curlAmt: 1, inPlay: true, delivered: false, spin: 0 };
}

export function speedOf(s) { return Math.hypot(s.vx, s.vy); }
export function distToButton(s) { return Math.hypot(s.x - HOUSE.x, s.y - HOUSE.y); }
export function inHouse(s) { return s.inPlay && distToButton(s) <= SHEET.houseR + SHEET.stoneR; }
// Free-guard zone: between hog line and tee, outside the house.
export function inFreeGuardZone(s) {
  return s.inPlay && s.x > SHEET.hogX && s.x < SHEET.teeX && !inHouse(s)
    && Math.abs(s.y) < SHEET.halfWidth;
}
export function fullyOut(s) {
  const r = SHEET.stoneR;
  return s.x - r > SHEET.backX || Math.abs(s.y) - r > SHEET.halfWidth || s.x + r < 0;
}

// Weight (0..100 on the meter) -> release speed. Draw weight to the button
// lands near 62; a firm take-out is 82+; 100 is a peel that clears the house.
export function weightToSpeed(weight) { return 5 + (weight / 100) * 11.5; }
export function speedToWeight(speed) { return ((speed - 5) / 11.5) * 100; }

// Advance every moving stone by dt. opts: {ice (friction scale), curlScale,
// sweeping: Set of stone ids being swept, onClack(a,b,impact), onTrail(s)}
// Sweeping warms the ice ahead of the stone: friction drops ~45% and the
// curl straightens ~55%, which is how a light draw is dragged to the button.
export function stepStones(stones, dt, opts) {
  const swept = opts.sweeping || new Set();
  for (const s of stones) {
    if (!s.inPlay) continue;
    const sp = speedOf(s);
    if (sp <= 0) continue;
    const isSwept = swept.has(s.id);
    // Pebble variation: faint friction bands across the sheet so no two
    // lines run quite alike; deterministic, so previews stay honest.
    const pebble = 1 + 0.035 * Math.sin(s.x * 0.55 + s.y * 1.7);
    let friction = BASE_FRICTION * opts.ice * pebble;
    if (isSwept) friction *= 0.55;
    // Curl: lateral acceleration perpendicular to travel, in the turn
    // direction, growing as the stone slows (the classic late bend).
    let curlAccel = s.turn * s.curlAmt * opts.curlScale * 0.95 / (1 + sp * 0.5);
    if (isSwept) curlAccel *= 0.45;
    const px = -s.vy / sp, py = s.vx / sp; // left-hand perpendicular
    s.vx += px * curlAccel * dt;
    s.vy += py * curlAccel * dt;
    // Friction opposes travel.
    const sp2 = speedOf(s);
    const drop = Math.min(sp2, friction * dt);
    s.vx -= (s.vx / sp2) * drop;
    s.vy -= (s.vy / sp2) * drop;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.spin += s.turn * dt * (2.2 / (1 + sp * 0.2));
    if (speedOf(s) < STOP_SPEED) { s.vx = 0; s.vy = 0; }
    if (opts.onTrail && sp > 1.2) opts.onTrail(s, isSwept);
  }
  resolveCollisions(stones, opts.onClack);
  for (const s of stones) {
    if (s.inPlay && fullyOut(s)) { s.inPlay = false; s.vx = 0; s.vy = 0; if (opts.onOut) opts.onOut(s); }
  }
}

// Equal-mass elastic collisions with restitution; positional separation so
// stones never overlap or jitter at rest. A struck stone keeps a little of
// the shooter's turn, which is what makes hit-and-roll shots possible.
export function resolveCollisions(stones, onClack) {
  const minD = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.inPlay) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.inPlay) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      const overlap = (minD - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const along = rvx * nx + rvy * ny;
      if (along < 0) {
        const impulse = -(1 + RESTITUTION) / 2 * along;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        if (speedOf(b) > speedOf(a)) { b.turn = a.turn; b.curlAmt = Math.max(0.35, a.curlAmt * 0.7); }
        if (onClack) onClack(a, b, Math.abs(along));
      }
    }
  }
}

export function allStopped(stones) {
  return stones.every(s => !s.inPlay || speedOf(s) === 0);
}

export function cloneStones(stones) {
  return stones.map(s => ({ ...s }));
}

// Simulate one delivered stone to rest on a clone; returns the final stone
// list. The AI grades candidate shots with this, and the aim preview uses
// previewPath below (same integrator, no collisions, stops at first contact).
export function simulateShot(stones, shot, opts) {
  const sim = cloneStones(stones);
  const s = makeStone(shot.id ?? 999, shot.team, SHEET.hackX, 0);
  s.vx = Math.cos(shot.angle) * shot.speed;
  s.vy = Math.sin(shot.angle) * shot.speed;
  s.turn = shot.turn; s.curlAmt = shot.curlAmt ?? 1; s.delivered = true;
  sim.push(s);
  const dt = 1 / 120;
  let touched = false;
  for (let t = 0; t < 30 && !allStopped(sim); t += dt) {
    const before = sim.filter(o => o.id !== s.id && speedOf(o) > 0).length;
    stepStones(sim, dt, { ice: opts.ice, curlScale: opts.curlScale,
      onClack: () => { touched = true; } });
    if (before === 0 && speedOf(s) > 0) { /* still sliding */ }
  }
  return { stones: sim, delivered: s, touched };
}

// Dotted aim preview: where this line/weight/turn actually finishes,
// bending with curl, stopping at the first stone it would meet.
export function previewPath(shot, stones, opts) {
  const s = makeStone(998, shot.team, SHEET.hackX, 0);
  s.vx = Math.cos(shot.angle) * shot.speed;
  s.vy = Math.sin(shot.angle) * shot.speed;
  s.turn = shot.turn; s.curlAmt = shot.curlAmt ?? 1;
  const pts = [{ x: s.x, y: s.y }];
  const dt = 1 / 60;
  for (let t = 0; t < 30; t += dt) {
    stepStones([s], dt, { ice: opts.ice, curlScale: opts.curlScale });
    if (Math.round(t / dt) % 4 === 0) pts.push({ x: s.x, y: s.y });
    const hit = stones.find(o => o.inPlay && o.id !== shot.id
      && Math.hypot(o.x - s.x, o.y - s.y) < SHEET.stoneR * 2.05);
    if (hit) { pts.push({ x: s.x, y: s.y, hitId: hit.id }); break; }
    if (speedOf(s) === 0 || !s.inPlay) break;
  }
  pts.push({ x: s.x, y: s.y, rest: true });
  return pts;
}

// End scoring: the team with the stone closest to the button scores one
// for each of its stones closer than the opponent's best. Blank = 0-0.
export function scoreEnd(stones) {
  const inH = stones.filter(inHouse)
    .map(s => ({ team: s.team, d: distToButton(s) }))
    .sort((a, b) => a.d - b.d);
  if (!inH.length) return { team: -1, points: 0, counting: [] };
  const winner = inH[0].team;
  const oppBest = inH.find(s => s.team !== winner);
  const limit = oppBest ? oppBest.d : Infinity;
  const counting = inH.filter(s => s.team === winner && s.d < limit);
  return { team: winner, points: counting.length, counting };
}

// Who is counting right now, for the live "lying" indicator.
export function lying(stones) {
  const r = scoreEnd(stones);
  return r.team < 0 ? 'House empty' : `${r.points} lying`;
}
