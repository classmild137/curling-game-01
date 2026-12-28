// Button & Broom — the rival skip. It reads the house, proposes candidate
// shots (draws, guards, take-outs, freezes, peels), simulates each one with
// the real physics, grades the position it leaves, and plays the best —
// with execution error scaled by personality, so a rookie sprays shots a
// champion would never miss. Strategy shifts with hammer, score and end.

import { SHEET, HOUSE } from './config.js';
import { simulateShot, scoreEnd, inHouse, inFreeGuardZone, distToButton, weightToSpeed } from './physics.js';

// Grade a resting position from `team`'s point of view. Counting stones are
// king; guards in front of your counters and shot stone buried behind cover
// are worth real fractions; leaving the opponent shot with the hammer to
// come is punished. `lastStone` = this team throws last this end.
export function evaluatePosition(stones, team, ctx) {
  const foe = 1 - team;
  const res = scoreEnd(stones);
  let v = 0;
  if (res.team === team) v += res.points * 10;
  if (res.team === foe) v -= res.points * 10;
  const mine = stones.filter(s => s.inPlay && s.team === team);
  const theirs = stones.filter(s => s.inPlay && s.team === foe);
  // Closest-stone pressure even when not counting yet.
  const myBest = Math.min(...mine.filter(inHouse).map(distToButton), 99);
  const foeBest = Math.min(...theirs.filter(inHouse).map(distToButton), 99);
  if (myBest < 99) v += Math.max(0, 4 - myBest * 0.55);
  if (foeBest < 99) v -= Math.max(0, 4 - foeBest * 0.55);
  // Guards covering counters / sitting on the centre line.
  for (const g of mine.filter(inFreeGuardZone)) {
    v += 0.9 + Math.max(0, 1.1 - Math.abs(g.y) * 0.45);
    if (mine.some(s => inHouse(s) && Math.abs(s.y - g.y) < 1.4 && s.x > g.x)) v += 1.6; // buried behind it
  }
  for (const g of theirs.filter(inFreeGuardZone)) v -= 0.7 + Math.max(0, 0.9 - Math.abs(g.y) * 0.4);
  // Stones in the house that are not counting still crowd the rings.
  v += mine.filter(inHouse).length * 0.55 - theirs.filter(inHouse).length * 0.55;
  // With hammer, a blank end is fine; without it, forcing one is a win.
  if (res.team < 0) v += ctx.lastStone ? 1.2 : 2.2;
  // Late in the match and trailing: value points more, blanks less.
  if (ctx.scoreDiff < 0 && ctx.endsLeft <= 1) v += res.team === team ? res.points * 4 : -3;
  return v;
}

// Candidate target spots: button, buried behind guards, top of the house,
// corner guards, centre guards, and every opponent stone worth hitting.
function candidateShots(stones, team, ctx) {
  const foe = 1 - team;
  const shots = [];
  const add = (kind, tx, ty, weightBias = 0) => shots.push({ kind, tx, ty, weightBias });
  add('draw', HOUSE.x, 0);
  add('draw', HOUSE.x - 2.4, 1.6); add('draw', HOUSE.x - 2.4, -1.6);
  add('draw', HOUSE.x + 2.2, 1.8); add('draw', HOUSE.x + 2.2, -1.8);
  add('draw', HOUSE.x - 4.2, 0);                       // top of the house
  add('guard', SHEET.hogX + 2.5, 0);                     // centre guard
  add('guard', SHEET.hogX + 3.5, 2.8); add('guard', SHEET.hogX + 3.5, -2.8); // corner guards
  add('guard', SHEET.teeX - 6.5, 0.4);
  for (const g of stones.filter(s => s.inPlay && s.team === team && inFreeGuardZone(s))) {
    add('draw', g.x + 6.5, g.y * 0.8);                 // draw buried behind own guard
  }
  for (const t of stones.filter(s => s.inPlay && s.team === foe)) {
    if (inHouse(t)) {
      add('takeout', t.x, t.y, 16);
      add('hitroll', t.x, t.y, 9);
      add('freeze', t.x - SHEET.stoneR * 2.05, t.y, -1.5);
    } else if (inFreeGuardZone(t)) {
      add('peel', t.x, t.y, 20);
      add('raise', t.x, t.y, 6);
    }
  }
  // Own guard in the way of a draw? Raise it in.
  for (const g of stones.filter(s => s.inPlay && s.team === team && inFreeGuardZone(s))) {
    add('raise', g.x, g.y, 5);
  }
  if (ctx.lastStone && ctx.stonesLeft === 1) add('draw', HOUSE.x, 0, 0.5);
  return shots;
}

// Solve line+weight for a target: try both turns and a fan of aim offsets,
// keep the simulated rest closest to the target (for hits: the target gone
// and the shooter still in play). This is the skip "reading the ice".
function solveShot(stones, team, cand, opts) {
  let best = null;
  const dist = Math.hypot(cand.tx - SHEET.hackX, cand.ty);
  // Speed whose friction distance equals dist, from v = sqrt(2 a d).
  const baseSpeed = Math.sqrt(2 * 2.15 * opts.ice * dist) ;
  for (const turn of [1, -1]) {
    for (const wOff of [-1.2, 0, 1.2]) {
      for (const aOff of [-0.018, 0, 0.018]) {
        const speed = baseSpeed + cand.weightBias * 0.16 + wOff * 0.28;
        // Aim wide of the target opposite the curl so the bend brings it in.
        const angle = Math.atan2(cand.ty, cand.tx - SHEET.hackX) - turn * 0.05 + aOff;
        const shot = { team, angle, speed, turn, curlAmt: 1 };
        const { stones: after, delivered } = simulateShot(stones, shot, opts);
        let err;
        if (cand.kind === 'takeout' || cand.kind === 'peel' || cand.kind === 'hitroll') {
          const targetGone = !after.some(s => s.inPlay && s.team !== team
            && Math.hypot(s.x - cand.tx, s.y - cand.ty) < 1.2);
          err = (targetGone ? 0 : 14) + (delivered.inPlay ? 0 : 3)
            + Math.min(6, Math.hypot(delivered.x - HOUSE.x, delivered.y) * 0.4);
        } else {
          err = Math.hypot(delivered.x - cand.tx, delivered.y - cand.ty)
            + (delivered.inPlay ? 0 : 20);
        }
        if (!best || err < best.err) best = { shot, after, err };
      }
    }
  }
  return best;
}

// Pick and play one AI shot. Returns {kind, angle, speed, turn, curlAmt,
// call} where call is the skip's shouted instruction shown on screen.
export function chooseAiShot(stones, team, personality, ctx, rng) {
  const opts = { ice: ctx.ice, curlScale: ctx.curlScale };
  const cands = candidateShots(stones, team, ctx);
  let best = null;
  for (const cand of cands) {
    const solved = solveShot(stones, team, cand, opts);
    let value = evaluatePosition(solved.after, team, ctx) - solved.err * 0.35;
    // Personality flavour on top of the cold maths.
    if (cand.kind === 'takeout' || cand.kind === 'peel') value += personality.aggression * 2.4;
    if (cand.kind === 'guard') value += personality.guardLove * (ctx.stonesLeft > 4 ? 2.6 : 0.4);
    if (cand.kind === 'draw' && ctx.lastStone) value += 1.4;
    // Free-guard rule: never propose removing a guard before stone five.
    if (ctx.thrownThisEnd < 5 && (cand.kind === 'peel')) value -= 60;
    value += (rng() - 0.5) * 0.7; // skips are not calculators
    if (!best || value > best.value) best = { ...solved, kind: cand.kind, value };
  }
  // Execution error: line and weight scatter, champion-tight to rookie-wide.
  const e = personality.error;
  const angle = best.shot.angle + (rng() + rng() - 1) * 0.011 * e;
  const speed = best.shot.speed * (1 + (rng() + rng() - 1) * 0.035 * e);
  const calls = {
    draw: '“Draw to the button — sweep it home!”', guard: '“Guard the centre, nice and high.”',
    takeout: '“Take it out! Firm weight!”', freeze: '“Freeze onto it, dead weight.”',
    hitroll: '“Hit and roll behind cover.”', raise: '“Raise our guard in.”',
    peel: '“Peel that guard clean off.”', through: '“Through the house, no touch.”',
  };
  return { kind: best.kind, angle, speed, turn: best.shot.turn, curlAmt: 1,
           call: calls[best.kind] || calls.draw, value: best.value };
}

// Should the AI sweepers jump on this stone? Yes when it is light for its
// target or curling off line, scaled by sweepSkill.
export function aiWantsSweep(stone, targetX, personality, rng) {
  const sp = Math.hypot(stone.vx, stone.vy);
  if (sp < 0.4 || stone.x > targetX) return false;
  const reach = stone.x + (sp * sp) / (2 * 2.15);
  const light = reach < targetX - 1.5;
  return light && rng() < personality.sweepSkill;
}

export { weightToSpeed };
