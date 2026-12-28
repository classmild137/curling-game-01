// Button & Broom — championship curling. Match engine and input:
// ends, hammer, free-guard zone, hog line, burned stones, sweeping stamina,
// a club-championship ladder, hotseat and AI-vs-AI demo. Physics lives in
// physics.js, the rival skip in ai.js, drawing in render.js, sound in audio.js.

import { SHEET, HOUSE, TEAMS, PERSONALITIES, LADDER, HANDLE_COLOURS } from './config.js';
import { makeStone, stepStones, allStopped, cloneStones, previewPath, scoreEnd,
         inHouse, inFreeGuardZone, distToButton, weightToSpeed, speedToWeight, speedOf } from './physics.js';
import { chooseAiShot, aiWantsSweep, evaluatePosition } from './ai.js';
import * as R from './render.js';
import * as A from './audio.js';

const canvas = document.getElementById('game');
const c = canvas.getContext('2d');
const params = new URLSearchParams(location.search);

// Seeded RNG so screenshot states and tests are reproducible.
let rngState = (parseInt(params.get('seed') || '7', 10) * 2654435761) >>> 0;
function rng() {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
}

const G = {
  mode: 'menu', time: 0, frozen: false, paused: false, help: false,
  stones: [], trail: [], particles: [], buttons: [], log: [],
  score: [0, 0], lineScore: [], endNum: 1, totalEnds: 4, extraEnd: false,
  hammer: 1, turnTeam: 0, stonesLeft: [8, 8], stonesPerEnd: 8, thrownThisEnd: 0,
  teamNames: ['You', 'Rival'], teamClubs: ['Granite Row', 'Frostfield'],
  teamColours: [TEAMS[0], TEAMS[1]],
  venue: 'Granite Row Shed', ice: 1, curlScale: 1,
  matchType: 'ai', personalityKey: 'club', ladderIdx: 0,
  aim: { angle: 0, weight: 62, turn: 1, curlAmt: 1, showPreview: true },
  aimTargetY: 0, preview: [], movingStone: null, sweepingNow: false,
  stamina: 100, message: '', subMessage: '', lyingText: 'House empty',
  aiTimer: 0, aiShot: null, bannerTimer: 0, endResult: null,
  chargeDir: 1, sweepHeld: false, burnedTimer: 0, fastForward: false,
  handleIdx: 0, unlockedHandles: 1, ladderProgress: 0,
  career: { played: 0, won: 0, pointsFor: 0, pointsAgainst: 0, bestEnd: 0 },
  shotOfMatch: null, preShot: null, touchedThisShot: false, mouse: { x: 0, y: 0 },
  settings: { difficulty: 'club', ends: 4 },
};
try {
  const saved = JSON.parse(localStorage.getItem('button-broom') || 'null');
  if (saved) { G.career = saved.career || G.career; G.ladderProgress = saved.ladderProgress || 0;
    G.unlockedHandles = saved.unlockedHandles || 1; G.handleIdx = saved.handleIdx || 0; }
} catch { /* private mode: play in-memory */ }
function saveCareer() {
  try { localStorage.setItem('button-broom', JSON.stringify(
    { career: G.career, ladderProgress: G.ladderProgress,
      unlockedHandles: G.unlockedHandles, handleIdx: G.handleIdx })); } catch { /* ignore */ }
}

function isHuman(team) {
  if (G.matchType === 'hotseat') return true;
  if (G.matchType === 'demo') return false;
  return team === 0;
}
function personality() { return PERSONALITIES[G.personalityKey]; }

function say(message, sub = '') { G.message = message; G.subMessage = sub; }
function logShot(s) { G.log.push(s); if (G.log.length > 40) G.log.shift(); }

// ---------------------------------------------------------------- matches
function startMatch(type, opts = {}) {
  G.matchType = type;
  G.score = [0, 0]; G.lineScore = []; G.endNum = 1; G.extraEnd = false;
  G.hammer = rng() < 0.5 ? 0 : 1; // coin toss for first hammer
  G.shotOfMatch = null; G.log = [];
  if (type === 'ladder') {
    const rung = LADDER[Math.min(G.ladderIdx, LADDER.length - 1)];
    G.totalEnds = rung.ends; G.stonesPerEnd = rung.stones;
    G.ice = rung.ice; G.curlScale = rung.curl; G.venue = rung.venue;
    G.personalityKey = rung.personality;
    G.teamNames = ['You', rung.opponent];
    G.teamClubs = ['Granite Row', rung.club];
  } else {
    G.totalEnds = opts.ends ?? G.settings.ends;
    G.stonesPerEnd = 8; G.ice = 1; G.curlScale = 1;
    G.venue = type === 'demo' ? 'Exhibition Sheet' : 'Granite Row Shed';
    G.personalityKey = G.settings.difficulty;
    G.teamNames = type === 'hotseat' ? ['Red', 'Gold']
      : type === 'demo' ? ['Granite Row', 'Frostfield'] : ['You', 'Rival Skip'];
    G.teamClubs = ['Granite Row', 'Frostfield'];
  }
  G.teamColours = [{ ...TEAMS[0], ...HANDLE_COLOURS[G.handleIdx] }, TEAMS[1]];
  startEnd();
  logShot(`Hammer: ${G.teamNames[G.hammer]}`);
}

function startEnd() {
  G.stones = []; G.trail = []; G.particles = [];
  G.stonesLeft = [G.stonesPerEnd, G.stonesPerEnd];
  G.thrownThisEnd = 0;
  G.turnTeam = 1 - G.hammer; // hammer throws last
  G.movingStone = null; G.sweepingNow = false;
  updateLying();
  beginTurn();
  say(`End ${G.endNum}${G.extraEnd ? ' (extra end)' : ''} — ${G.teamNames[G.turnTeam]} to throw`,
      `${G.teamNames[G.hammer]} hold the hammer · ${G.stonesPerEnd} stones each`);
}

function beginTurn() {
  G.stamina = 100; G.burnedTimer = 0; G.trail = [];
  G.aim = { angle: 0, weight: 62, turn: G.turnTeam === 0 ? 1 : -1, curlAmt: 1, showPreview: G.aim.showPreview };
  G.aimTargetY = 0;
  if (isHuman(G.turnTeam)) {
    G.mode = 'aim';
    say(`${G.teamNames[G.turnTeam]} to throw — stone ${G.stonesPerEnd - G.stonesLeft[G.turnTeam] + 1} of ${G.stonesPerEnd}`,
        'Mouse aims · hold mouse/SPACE to charge weight, release to deliver · Q/E turn · P preview');
    refreshPreview();
  } else {
    const ctx = aiContext(G.turnTeam);
    G.aiShot = chooseAiShot(G.stones, G.turnTeam, personality(), ctx, rng);
    G.aim = { angle: G.aiShot.angle, weight: speedToWeight(G.aiShot.speed),
              turn: G.aiShot.turn, curlAmt: 1, showPreview: true };
    G.aimTargetY = Math.tan(G.aiShot.angle) * (HOUSE.x - SHEET.hackX);
    G.mode = 'aiAim';
    G.aiTimer = G.matchType === 'demo' ? 0.55 : 1.25;
    say(`${G.teamNames[G.turnTeam]} calls: ${G.aiShot.call}`,
        `${personality().label} skip · ${G.aiShot.kind} · hammer ${G.hammer === G.turnTeam ? 'theirs' : 'yours'}`);
    refreshPreview();
  }
}

function aiContext(team) {
  return {
    ice: G.ice, curlScale: G.curlScale,
    lastStone: G.hammer === team,
    stonesLeft: G.stonesLeft[team],
    thrownThisEnd: G.thrownThisEnd,
    scoreDiff: G.score[team] - G.score[1 - team],
    endsLeft: G.totalEnds - G.endNum,
  };
}

function refreshPreview() {
  if (!G.aim.showPreview) { G.preview = []; return; }
  G.preview = previewPath(
    { team: G.turnTeam, angle: G.aim.angle, speed: weightToSpeed(G.aim.weight),
      turn: G.aim.turn, curlAmt: G.aim.curlAmt },
    G.stones, { ice: G.ice, curlScale: G.curlScale });
}

let nextStoneId = 1;
function deliver(angle, speed, turn, curlAmt) {
  G.preShot = cloneStones(G.stones);
  G.preShotValue = evaluatePosition(G.stones, G.turnTeam, aiContext(G.turnTeam));
  const s = makeStone(nextStoneId++, G.turnTeam, SHEET.hackX, 0);
  s.vx = Math.cos(angle) * speed; s.vy = Math.sin(angle) * speed;
  s.turn = turn; s.curlAmt = curlAmt; s.delivered = true;
  G.stones.push(s);
  G.movingStone = s;
  G.stonesLeft[G.turnTeam]--;
  G.thrownThisEnd++;
  G.touchedThisShot = false;
  G.mode = 'slide';
  G.sweepingNow = false;
  G.trail = [{ x: s.x, y: s.y, age: 0, swept: false }];
  A.release();
  say(`${G.teamNames[G.turnTeam]} delivers…`,
      isHuman(G.turnTeam) ? 'Hold SPACE / mouse to sweep — straighter and farther, but stamina burns'
                          : 'Watch the sweepers work the line');
}

function settleShot() {
  const s = G.movingStone;
  G.sweepingNow = false; A.setBrush(false); A.setRumble(0);
  let note = '';
  // Free-guard zone: before the fifth stone, a guard may not be removed.
  if (G.thrownThisEnd <= 5 && G.preShot) {
    const removedGuard = G.preShot.find(p => p.team !== s.team && inFreeGuardZone(p)
      && !G.stones.find(o => o.id === p.id && o.inPlay));
    if (removedGuard) {
      G.stones = G.preShot; // restore the guard and everything it touched
      note = 'Free-guard rule! Guard restored, shooter removed.';
      logShot(`⚖ FGZ violation by ${G.teamNames[s.team]}`);
      finishTurn(note);
      return;
    }
  }
  // Hog line: an untouched stone must fully cross it.
  if (s.inPlay && !G.touchedThisShot && s.x - SHEET.stoneR <= SHEET.hogX) {
    s.inPlay = false;
    note = 'Hogged! Stone never crossed the hog line — removed.';
    A.hogHorn();
    logShot(`🐷 Hogged by ${G.teamNames[s.team]}`);
  }
  const desc = describeShot(s);
  logShot(`${G.teamNames[s.team]}: ${desc}`);
  // Shot of the match = biggest position swing.
  const swing = evaluatePosition(G.stones, s.team, aiContext(s.team)) - (G.preShotValue ?? 0);
  if (!G.shotOfMatch || swing > G.shotOfMatch.swing) {
    G.shotOfMatch = { swing, text: `${G.teamNames[s.team]} — ${desc} (end ${G.endNum})` };
  }
  updateLying();
  finishTurn(note || desc);
}

function describeShot(s) {
  if (!s.inPlay) return G.touchedThisShot ? 'take-out, shooter rolled out' : 'through / out of play';
  if (inHouse(s)) {
    const d = distToButton(s);
    return d < 0.9 ? 'on the button! 🎯' : d < 2 ? 'buried in the 4-foot' : 'drawn into the house';
  }
  if (inFreeGuardZone(s)) return Math.abs(s.y) < 1 ? 'centre guard up' : 'corner guard up';
  if (G.touchedThisShot) return 'hit and stayed in play';
  return 'short of the house';
}

function finishTurn(note) {
  G.movingStone = null;
  if (G.thrownThisEnd >= G.stonesPerEnd * 2) { scoreTheEnd(); return; }
  G.turnTeam = 1 - G.turnTeam;
  beginTurn();
  if (note) G.subMessage = `${note} · ${G.subMessage}`;
}

function scoreTheEnd() {
  const res = scoreEnd(G.stones);
  G.endResult = res;
  G.lineScore.push(res.team < 0 ? [0, 0]
    : res.team === 0 ? [res.points, 0] : [0, res.points]);
  if (res.team >= 0) {
    G.score[res.team] += res.points;
    G.hammer = 1 - res.team; // scorer gives up the hammer
  } // blank end: hammer stays
  G.mode = 'endBanner';
  G.bannerTimer = G.matchType === 'demo' ? 1.6 : 4.5;
  if (res.team < 0) { say(`End ${G.endNum} blanked — no score`, `${G.teamNames[G.hammer]} keep the hammer`); }
  else {
    say(`${G.teamNames[res.team]} score ${res.points} in end ${G.endNum}!`,
        `Score ${G.score[0]}–${G.score[1]} · hammer to ${G.teamNames[G.hammer]}`);
    if (res.team === 0 && G.matchType !== 'demo') A.crowdCheer(res.points >= 3);
    else if (G.matchType !== 'demo') A.crowdGroan();
  }
  logShot(`End ${G.endNum}: ${res.team < 0 ? 'blank' : `${G.teamNames[res.team]} +${res.points}`}`);
  updateLying();
}

function afterEndBanner() {
  const tied = G.score[0] === G.score[1];
  if (G.endNum >= G.totalEnds && tied) {
    G.extraEnd = true; G.endNum++; startEnd();
    say('Tied! Extra end decides it', `${G.teamNames[G.hammer]} hold the hammer`);
    return;
  }
  if (G.endNum >= G.totalEnds) { finishMatch(); return; }
  G.endNum++; startEnd();
}

function finishMatch() {
  G.mode = 'matchEnd';
  const winner = G.score[0] > G.score[1] ? 0 : 1;
  G.winner = winner;
  if (G.matchType !== 'demo' && G.matchType !== 'hotseat') {
    G.career.played++;
    G.career.pointsFor += G.score[0];
    G.career.pointsAgainst += G.score[1];
    G.career.bestEnd = Math.max(G.career.bestEnd, ...G.lineScore.map(l => l[0]));
    if (winner === 0) {
      G.career.won++;
      if (G.matchType === 'ladder' && G.ladderIdx === G.ladderProgress) {
        G.ladderProgress = Math.min(LADDER.length, G.ladderProgress + 1);
        G.unlockedHandles = Math.min(HANDLE_COLOURS.length, G.unlockedHandles + 1);
      }
    }
    saveCareer();
  }
  say(`${G.teamNames[winner]} win ${Math.max(...G.score)}–${Math.min(...G.score)}!`,
      G.shotOfMatch ? `Shot of the match: ${G.shotOfMatch.text}` : '');
  if (winner === 0) A.crowdCheer(true);
}

function updateLying() {
  const res = scoreEnd(G.stones);
  G.lyingText = res.team < 0 ? 'House empty'
    : `${res.points} lying ${G.teamNames[res.team] === 'You' ? 'for you' : `for ${G.teamNames[res.team]}`}`;
  G.countingIds = new Set(G.stones.filter(s => inHouse(s) && s.team === res.team
    && distToButton(s) < Math.min(...G.stones.filter(o => inHouse(o) && o.team !== res.team).map(distToButton), Infinity))
    .map(s => s.id));
  const inH = G.stones.filter(inHouse).sort((a, b) => distToButton(a) - distToButton(b));
  G.shotStoneId = inH.length ? inH[0].id : -1;
}

// ------------------------------------------------------------------ update
function update(dt) {
  G.time += dt;
  for (const p of G.trail) p.age += dt;
  G.trail = G.trail.filter(p => p.age < 4);
  for (const p of G.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  G.particles = G.particles.filter(p => p.age < 0.7);
  if (G.frozen || G.paused || G.help) return;

  if (G.mode === 'charge') {
    G.aim.weight += G.chargeDir * 52 * dt;
    if (G.aim.weight >= 100) { G.aim.weight = 100; G.chargeDir = -1; }
    if (G.aim.weight <= 22) { G.aim.weight = 22; G.chargeDir = 1; }
    if (Math.floor(G.aim.weight) % 8 === 0) A.chargeTick(G.aim.weight);
    refreshPreview();
  }
  if (G.mode === 'aiAim') {
    G.aiTimer -= dt;
    if (G.aiTimer <= 0) deliver(G.aiShot.angle, G.aiShot.speed, G.aiShot.turn, 1);
  }
  if (G.mode === 'endBanner') {
    G.bannerTimer -= dt;
    if (G.bannerTimer <= 0) afterEndBanner();
  }
  if (G.mode === 'slide') updateSlide(dt);
}

function updateSlide(dt) {
  const speedFactor = (G.matchType === 'demo' ? 2.0 : 1) * (G.fastForward ? 2.2 : 1);
  const s = G.movingStone;
  // Who is sweeping this stone?
  let wantSweep = false;
  if (s && s.inPlay && speedOf(s) > 0.5) {
    if (isHuman(s.team)) wantSweep = G.sweepHeld;
    else wantSweep = aiWantsSweep(s, HOUSE.x, personality(), rng);
  }
  if (wantSweep && G.stamina > 0) {
    G.sweepingNow = true;
    G.stamina = Math.max(0, G.stamina - 24 * dt * speedFactor);
    G.burnedTimer = 0;
  } else {
    G.sweepingNow = false;
    if (wantSweep && G.stamina <= 0 && isHuman(s?.team)) {
      // Sweeping on empty arms: the brush catches the stone — burned!
      G.burnedTimer += dt;
      if (G.burnedTimer > 0.9 && s && s.inPlay) {
        s.inPlay = false; s.vx = 0; s.vy = 0;
        logShot(`🔥 Burned stone! ${G.teamNames[s.team]} touched it sweeping`);
        say('Burned stone! The brush touched it — stone removed.',
            'Ease off before stamina hits zero');
        A.hogHorn();
      }
    }
  }
  A.setBrush(G.sweepingNow, G.stamina / 100);
  const swept = G.sweepingNow && s ? new Set([s.id]) : new Set();
  const steps = Math.max(1, Math.round(dt * speedFactor / (1 / 240)));
  const sub = dt * speedFactor / steps;
  let lastTrail = G.trail[G.trail.length - 1];
  for (let i = 0; i < steps; i++) {
    stepStones(G.stones, sub, {
      ice: G.ice, curlScale: G.curlScale, sweeping: swept,
      onClack: (a, b, impact) => {
        if (a.id === s?.id || b.id === s?.id) G.touchedThisShot = true;
        A.clack(impact);
        for (let k = 0; k < Math.min(14, impact * 3); k++) {
          const ang = rng() * Math.PI * 2, v = 0.6 + rng() * 1.6;
          G.particles.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
            vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, r: 1.5 + rng() * 2.5, age: 0 });
        }
      },
      onTrail: (stone, isSwept) => {
        if (stone.id !== s?.id) return;
        if (!lastTrail || Math.hypot(stone.x - lastTrail.x, stone.y - lastTrail.y) > 0.55) {
          lastTrail = { x: stone.x, y: stone.y, age: 0, swept: isSwept };
          G.trail.push(lastTrail);
        } else if (isSwept) lastTrail.swept = true;
      },
    });
  }
  A.setRumble(s && s.inPlay ? speedOf(s) * 0.028 : 0);
  if (allStopped(G.stones)) settleShot();
}

// ------------------------------------------------------------------- input
function canvasPos(ev) {
  const rect = canvas.getBoundingClientRect();
  return { x: (ev.clientX - rect.left) / rect.width * R.W,
           y: (ev.clientY - rect.top) / rect.height * R.H };
}
canvas.addEventListener('mousemove', ev => {
  G.mouse = canvasPos(ev);
  for (const b of G.buttons) b.hover = inside(G.mouse, b);
  if (G.mode === 'aim' && isHuman(G.turnTeam)) {
    const wx = R.unpx(G.mouse.x), wy = R.unpy(G.mouse.y);
    if (wx > SHEET.hackX + 2) {
      G.aim.angle = Math.atan2(wy, wx - SHEET.hackX);
      G.aimTargetY = wy;
      refreshPreview();
    }
  }
});
function inside(p, b) { return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; }

canvas.addEventListener('mousedown', ev => {
  A.initAudio();
  const p = canvasPos(ev);
  const btn = G.buttons.find(b => inside(p, b));
  if (btn) { A.uiClick(); btn.action(); return; }
  if (G.help || G.paused) return;
  if (G.mode === 'aim' && isHuman(G.turnTeam)) {
    G.mode = 'charge'; G.chargeDir = 1;
    if (G.aim.weight < 24 || G.aim.weight > 96) G.aim.weight = 30;
  } else if (G.mode === 'slide') G.sweepHeld = true;
  else if (G.mode === 'endBanner') afterEndBanner();
});
window.addEventListener('mouseup', () => {
  if (G.mode === 'charge') {
    deliver(G.aim.angle, weightToSpeed(G.aim.weight), G.aim.turn, G.aim.curlAmt);
  }
  G.sweepHeld = false;
});
canvas.addEventListener('wheel', ev => {
  if (G.mode === 'aim') {
    G.aim.weight = Math.max(22, Math.min(100, G.aim.weight + (ev.deltaY < 0 ? 2 : -2)));
    refreshPreview();
  }
  ev.preventDefault();
}, { passive: false });

window.addEventListener('keydown', ev => {
  A.initAudio();
  const k = ev.key.toLowerCase();
  if (k === 'm') { A.setMuted(!A.isMuted()); say(A.isMuted() ? 'Sound off' : 'Sound on'); return; }
  if (k === 'h') { G.help = !G.help; return; }
  if (k === 'escape') {
    if (G.help) G.help = false;
    else if (G.mode !== 'menu') G.paused = !G.paused;
    return;
  }
  if (G.paused || G.help) return;
  if (k === 'f') { G.fastForward = !G.fastForward; return; }
  if (G.mode === 'aim' && isHuman(G.turnTeam)) {
    if (k === 'q') { G.aim.turn = 1; refreshPreview(); }
    if (k === 'e') { G.aim.turn = -1; refreshPreview(); }
    if (k === 'c') { G.aim.curlAmt = G.aim.curlAmt >= 1.4 ? 0.6 : G.aim.curlAmt + 0.4; refreshPreview();
      say(`Curl amount ${G.aim.curlAmt.toFixed(1)}×`, G.subMessage); }
    if (k === 'p') { G.aim.showPreview = !G.aim.showPreview; refreshPreview(); }
    if (k === 'arrowleft') { G.aim.angle -= 0.004; refreshPreview(); }
    if (k === 'arrowright') { G.aim.angle += 0.004; refreshPreview(); }
    if (k === 'arrowup') { G.aim.weight = Math.min(100, G.aim.weight + 2); refreshPreview(); }
    if (k === 'arrowdown') { G.aim.weight = Math.max(22, G.aim.weight - 2); refreshPreview(); }
    if (k === ' ') { G.mode = 'charge'; G.chargeDir = 1; ev.preventDefault(); }
    if (k === 'enter') deliver(G.aim.angle, weightToSpeed(G.aim.weight), G.aim.turn, G.aim.curlAmt);
  } else if (G.mode === 'slide' && k === ' ') { G.sweepHeld = true; ev.preventDefault(); }
  else if (G.mode === 'endBanner' && (k === 'enter' || k === ' ')) afterEndBanner();
});
window.addEventListener('keyup', ev => {
  if (ev.key === ' ') {
    if (G.mode === 'charge') deliver(G.aim.angle, weightToSpeed(G.aim.weight), G.aim.turn, G.aim.curlAmt);
    G.sweepHeld = false;
  }
});

// ------------------------------------------------------------------ menus
function menuButtons() {
  const rung = LADDER[Math.min(G.ladderProgress, LADDER.length - 1)];
  const done = G.ladderProgress >= LADDER.length;
  return [
    { x: 92, y: 252, w: 470, h: 52, label: '▶  Quick Match vs AI',
      sub: `${PERSONALITIES[G.settings.difficulty].label} skip · ${G.settings.ends} ends`,
      action: () => startMatch('ai') },
    { x: 92, y: 314, w: 470, h: 52,
      label: done ? '🏆 Club Champion — replay the final' : `🏆 Club Championship — match ${G.ladderProgress + 1} of ${LADDER.length}`,
      sub: `vs ${rung.opponent} at ${rung.venue}`,
      action: () => { G.ladderIdx = Math.min(G.ladderProgress, LADDER.length - 1); startMatch('ladder'); } },
    { x: 92, y: 376, w: 228, h: 46, label: '👥 2P Hotseat', action: () => startMatch('hotseat') },
    { x: 334, y: 376, w: 228, h: 46, label: '🤖 AI vs AI Demo', action: () => startMatch('demo') },
    { x: 92, y: 432, w: 148, h: 40, size: 13,
      label: `AI: ${PERSONALITIES[G.settings.difficulty].label}`,
      action: () => { const keys = Object.keys(PERSONALITIES);
        G.settings.difficulty = keys[(keys.indexOf(G.settings.difficulty) + 1) % keys.length]; } },
    { x: 250, y: 432, w: 148, h: 40, size: 13, label: `Ends: ${G.settings.ends}`,
      action: () => { G.settings.ends = G.settings.ends >= 8 ? 2 : G.settings.ends * 2; } },
    { x: 408, y: 432, w: 154, h: 40, size: 13,
      label: `Handle: ${HANDLE_COLOURS[G.handleIdx].name}`,
      action: () => { G.handleIdx = (G.handleIdx + 1) % G.unlockedHandles; saveCareer(); } },
    { x: 92, y: 482, w: 228, h: 40, size: 14, label: '📖 How to Play (H)', action: () => { G.help = true; } },
    { x: 334, y: 482, w: 228, h: 40, size: 14, label: A.isMuted() ? '🔇 Sound: Off (M)' : '🔊 Sound: On (M)',
      action: () => A.setMuted(!A.isMuted()) },
  ];
}

function drawMenu() {
  R.panel(c, 66, 118, 522, 432, null);
  R.text(c, 'BUTTON & BROOM', 327, 162, 40, '#ffd94d', 'center', 900);
  R.text(c, 'Championship curling — draw, guard, take out, sweep it home', 327, 196, 15, '#cfe8f5', 'center', 600);
  R.text(c, `Career: ${G.career.won}W / ${G.career.played} played · ladder ${Math.min(G.ladderProgress, LADDER.length)}/${LADDER.length} · handles ${G.unlockedHandles}/${HANDLE_COLOURS.length}`,
         327, 224, 13, '#9fc6dd', 'center', 600);
  G.buttons = menuButtons();
  R.drawButtons(c, G);
  // Ladder card on the right, over the house end.
  R.panel(c, 856, 330, 392, 218, null);
  R.text(c, 'CLUB CHAMPIONSHIP LADDER', 1052, 356, 15, '#ffd94d', 'center', 900);
  LADDER.forEach((rung, i) => {
    const y = 386 + i * 31;
    const state = i < G.ladderProgress ? '✓ beaten' : i === G.ladderProgress ? '▶ next' : 'locked';
    R.text(c, `${i + 1}. ${rung.opponent} — ${rung.venue}`, 876, y, 13,
           i === G.ladderProgress ? '#ffffff' : '#9fc6dd', 'left', 700);
    R.text(c, state, 1228, y, 12, i < G.ladderProgress ? '#5aa469' : '#ffd94d', 'right', 800);
  });
}

function drawHelp() {
  R.panel(c, 290, 104, 700, 512, 'HOW TO PLAY');
  const lines = [
    ['The game', 'Two teams slide 8 stones each per end toward the house (rings).'],
    ['', 'Closest stone to the button scores; every stone closer than the'],
    ['', 'opponent’s best counts. Hammer (🔨) throws last — a big edge.'],
    ['Aim', 'Mouse sets the line. The dotted path shows the curl bend and'],
    ['', 'where the stone stops (P toggles it). Q = in-turn, E = out-turn,'],
    ['', 'C = curl amount, arrows fine-tune, wheel sets weight.'],
    ['Deliver', 'Hold mouse / SPACE: weight charges. Release to throw.'],
    ['', 'Guard ≈ 47 · Draw to button ≈ 62 · Take-out ≈ 84+.'],
    ['Sweep', 'Hold mouse / SPACE while your stone slides: sweeping makes'],
    ['', 'it run farther and straighter — watch the brush trail. Stamina'],
    ['', 'is limited; sweeping on empty can burn (touch) the stone!'],
    ['Rules', 'Hog line: untouched stones must fully cross it or be removed.'],
    ['', 'Free-guard zone: guards cannot be removed before stone five.'],
    ['', 'Blank end keeps the hammer. Tied match → extra end.'],
    ['Keys', 'F fast-forward · M mute · H help · Esc pause.'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 168 + i * 27;
    if (head) R.text(c, head, 330, y, 15, '#ffd94d', 'left', 900);
    R.text(c, body, 440, y, 15, '#e8f4fb', 'left', 600);
  });
  G.buttons = [{ x: 540, y: 552, w: 200, h: 44, label: 'Back to the ice', action: () => { G.help = false; } }];
  R.drawButtons(c, G);
}

function drawPause() {
  R.panel(c, 440, 210, 400, 300, 'PAUSED');
  G.buttons = [
    { x: 500, y: 280, w: 280, h: 48, label: '▶ Resume', action: () => { G.paused = false; } },
    { x: 500, y: 340, w: 280, h: 48, label: '↻ Restart match', action: () => { G.paused = false; startMatch(G.matchType); } },
    { x: 500, y: 400, w: 280, h: 48, label: '🏠 Main menu', action: () => { G.paused = false; G.mode = 'menu'; setupMenuScene(); } },
  ];
  R.drawButtons(c, G);
}

function drawEndBanner() {
  const res = G.endResult;
  R.panel(c, 390, 240, 500, 190, `END ${G.endNum} COMPLETE`);
  const line = res.team < 0 ? 'Blank end — hammer stays put'
    : `${G.teamNames[res.team]} score ${res.points}`;
  R.text(c, line, 640, 316, 24, '#ffffff', 'center', 900);
  R.text(c, `${G.teamNames[0]}  ${G.score[0]}  —  ${G.score[1]}  ${G.teamNames[1]}`,
         640, 356, 22, '#cfe8f5', 'center', 800);
  R.text(c, 'Click or press Enter for the next end', 640, 396, 13, '#9fc6dd', 'center', 600);
}

function drawMatchEnd() {
  R.panel(c, 340, 150, 600, 420, 'MATCH RESULT');
  R.text(c, `${G.teamNames[G.winner]} win!`, 640, 226, 34, '#ffd94d', 'center', 900);
  R.text(c, `${G.score[0]} — ${G.score[1]}`, 640, 272, 40, '#ffffff', 'center', 900);
  // Line score table.
  const ends = G.lineScore.length;
  const x0 = 640 - (ends + 1) * 26;
  R.text(c, 'End', x0, 322, 13, '#9fc6dd', 'center', 800);
  G.lineScore.forEach((_, i) => R.text(c, String(i + 1), x0 + (i + 1) * 52, 322, 13, '#9fc6dd', 'center', 800));
  [0, 1].forEach(t => {
    R.text(c, G.teamNames[t].slice(0, 10), x0, 352 + t * 32, 14, '#ffffff', 'center', 800);
    G.lineScore.forEach((l, i) => R.text(c, String(l[t]), x0 + (i + 1) * 52, 352 + t * 32, 16,
      l[t] > 0 ? '#ffd94d' : '#7d99ad', 'center', 900));
  });
  if (G.shotOfMatch) R.text(c, `⭐ Shot of the match: ${G.shotOfMatch.text}`, 640, 438, 14, '#cfe8f5', 'center', 700);
  if (G.matchType === 'ladder' && G.winner === 0) {
    const next = LADDER[G.ladderProgress];
    R.text(c, next ? `Unlocked handle colour! Next: ${next.opponent} at ${next.venue}`
                   : '🏆 You are the club champion!', 640, 466, 14, '#5aa469', 'center', 800);
  }
  const buttons = [
    { x: 400, y: 492, w: 220, h: 48, label: '↻ Rematch', action: () => startMatch(G.matchType) },
    { x: 660, y: 492, w: 220, h: 48, label: '🏠 Main menu', action: () => { G.mode = 'menu'; setupMenuScene(); } },
  ];
  if (G.matchType === 'ladder' && G.winner === 0 && G.ladderProgress < LADDER.length) {
    buttons[0] = { x: 400, y: 492, w: 220, h: 48, label: '▶ Next ladder match',
      action: () => { G.ladderIdx = G.ladderProgress; startMatch('ladder'); } };
  }
  G.buttons = buttons;
  R.drawButtons(c, G);
}

// ------------------------------------------------------- screenshot scenes
function placeStone(team, x, y, spin = 0) {
  const s = makeStone(nextStoneId++, team, x, y);
  s.spin = spin; s.delivered = true;
  G.stones.push(s);
  return s;
}
function setupMenuScene() {
  G.stones = []; G.trail = []; G.particles = [];
  G.score = [0, 0]; G.endNum = 1; G.totalEnds = 4; G.hammer = 0; G.turnTeam = 0;
  G.stonesLeft = [5, 5]; G.venue = 'Granite Row Shed';
  G.teamNames = ['You', 'Rival Skip']; G.teamClubs = ['Granite Row', 'Frostfield'];
  G.teamColours = [{ ...TEAMS[0], ...HANDLE_COLOURS[G.handleIdx] }, TEAMS[1]];
  placeStone(0, HOUSE.x - 0.8, 0.7, 0.6); placeStone(1, HOUSE.x + 1.6, -1.4, 2.1);
  placeStone(0, HOUSE.x - 5.6, 0.3, 1.2); placeStone(1, HOUSE.x - 3.4, 2.6, 0.2);
  placeStone(1, HOUSE.x + 3.2, 2.2, 1.7); placeStone(0, HOUSE.x + 2.8, -2.9, 2.8);
  updateLying();
  say('Welcome to Button & Broom', 'Draw to the button, guard it, sweep it home — hammer wins ends');
}

function setupShotScene(kind) {
  setupMenuScene();
  G.frozen = true; G.time = 2.4;
  G.score = [4, 3]; G.endNum = 3; G.totalEnds = 4; G.hammer = 0;
  G.lineScore = [[2, 0], [0, 3]];
  G.venue = 'Northmark Dome';
  G.teamNames = ['You', 'Vera Kask']; G.teamClubs = ['Granite Row', 'Northmark'];
  G.stones = [];
  // A real mid-end fight: guards up, counters buried, both colours counting.
  placeStone(1, HOUSE.x - 6.4, 0.2, 0.4);   // gold centre guard
  placeStone(0, HOUSE.x - 5.2, -2.7, 1.9);  // red corner guard
  placeStone(1, HOUSE.x - 1.1, 1.5, 2.4);
  placeStone(0, HOUSE.x - 0.5, -0.6, 0.9);  // red shot stone
  placeStone(1, HOUSE.x + 1.9, -2.1, 1.4);
  placeStone(0, HOUSE.x + 2.6, 1.8, 2.9);
  placeStone(1, HOUSE.x + 3.4, 0.4, 0.1);
  placeStone(0, HOUSE.x - 3.1, 3.3, 1.1);
  G.stonesLeft = [3, 4]; G.turnTeam = 0; G.thrownThisEnd = 9;
  logShot('Vera Kask: centre guard up');
  logShot('You: buried in the 4-foot');
  logShot('Vera Kask: drawn into the house');
  updateLying();
  if (kind === 'cover' || kind === 'sweep') {
    // Your draw sliding in, sweepers on it, brush trail polished behind.
    if (kind === 'sweep') { G.endNum = 4; G.score = [5, 4]; G.stamina = 34; }
    const s = placeStone(0, kind === 'cover' ? HOUSE.x - 9.5 : HOUSE.x - 7.6,
                         kind === 'cover' ? 1.15 : -0.5, 2.2);
    s.vx = 4.2; s.vy = -0.25;
    G.movingStone = s; G.sweepingNow = true; G.mode = 'slide'; if (kind === 'cover') G.stamina = 68;
    G.trail = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      G.trail.push({ x: 8 + t * (s.x - 8), y: 2.6 * Math.sin(t * 1.9) * (1 - t * 0.55) + t * s.y,
                     age: (1 - t) * 1.6, swept: t > 0.35 });
    }
    if (kind === 'cover') say('SWEEP! Dragging the draw behind the guard…',
        'End 3 · You hold the hammer · sweeping straightens the curl and carries the stone');
    else say('Hard sweeping! Stamina nearly gone — will it carry?',
        'End 4 · last stones · the brush trail shows where the ice was polished');
  } else if (kind === 'aim') {
    G.mode = 'aim';
    G.aim = { angle: 0.075, weight: 66, turn: -1, curlAmt: 1, showPreview: true };
    G.aimTargetY = 2.4;
    refreshPreview();
    say('Your throw — out-turn draw around the guard',
        'Mouse aims · hold to charge weight · Q/E turn · dotted line shows the curl');
  } else if (kind === 'finish') {
    G.mode = 'matchEnd'; G.winner = 0; G.score = [6, 4]; G.endNum = 4;
    G.lineScore = [[2, 0], [0, 3], [3, 0], [1, 1]];
    G.shotOfMatch = { swing: 9, text: 'You — hit and roll behind cover (end 3)' };
    G.stonesLeft = [0, 0];
    say('You win 6–4!', 'Shot of the match: hit and roll behind cover (end 3)');
  }
}

// ------------------------------------------------------------------- loop
function draw() {
  G.buttons = [];
  R.drawSheet(c, G);
  if (G.mode === 'aim' || G.mode === 'charge' || G.mode === 'aiAim') R.drawAimPreview(c, G);
  const sorted = [...G.stones].filter(s => s.inPlay).sort((a, b) => a.y - b.y);
  for (const s of sorted) {
    R.drawStone(c, s, G.teamColours[s.team],
      { counting: G.countingIds?.has(s.id), shotStone: s.id === G.shotStoneId });
  }
  // The stone about to be delivered sits in the hack.
  if (G.mode === 'aim' || G.mode === 'charge' || G.mode === 'aiAim') {
    const ghost = makeStone(-1, G.turnTeam, SHEET.hackX, 0);
    ghost.spin = G.aim.turn * 0.5;
    R.drawStone(c, ghost, G.teamColours[G.turnTeam]);
  }
  R.drawSweepers(c, G);
  R.drawSkip(c, G);
  R.drawParticles(c, G);
  R.drawHouseInset(c, G);
  R.drawHud(c, G);
  if (G.mode === 'menu') drawMenu();
  if (G.mode === 'endBanner') drawEndBanner();
  if (G.mode === 'matchEnd') drawMatchEnd();
  if (G.paused) drawPause();
  if (G.help) drawHelp();
  const status = document.getElementById('status');
  if (status) status.textContent = `${G.message} Score ${G.score[0]} to ${G.score[1]}, end ${G.endNum}.`;
}

let lastTs = performance.now();
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

// Boot: menu scene, or a deterministic screenshot state (?shot=cover etc).
const shot = params.get('shot');
if (shot) setupShotScene(shot);
else { G.mode = 'menu'; setupMenuScene(); }
requestAnimationFrame(frame);

// Test hook: headless checks drive full AI-vs-AI matches through this.
window.__curling = { G, startMatch, deliver, update, setupShotScene, beginTurn,
  physics: { scoreEnd, previewPath }, ai: { chooseAiShot } };
