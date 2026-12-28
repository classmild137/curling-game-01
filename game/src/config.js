// Button & Broom — sheet geometry, teams, venues and the club ladder.
// World units are "sheet units": x runs hack (left) to back line (right),
// y runs across the sheet, 0 on the centre line. The house (button) sits
// at HOUSE.x. Everything the physics and the renderer share lives here.

export const SHEET = {
  hackX: 3,            // where every stone is delivered from
  hogX: 26,            // far hog line: a stone must fully cross it to count
  teeX: 36,            // tee line through the button
  backX: 42,           // back line: fully past it is out of play
  halfWidth: 6.5,      // side lines at y = +/- halfWidth
  stoneR: 0.55,        // stone radius
  houseR: 4.6,         // 12-foot ring radius (stylised, readable from above)
  rings: [4.6, 3.1, 1.7, 0.55], // 12ft, 8ft, 4ft, button
};
export const HOUSE = { x: SHEET.teeX, y: 0 };

export const TEAMS = [
  { id: 0, name: 'You', club: 'Granite Row', main: '#e63b3b', dark: '#8f1d1d', light: '#ffb3ab', symbol: '●' },
  { id: 1, name: 'Rival', club: 'Frostfield', main: '#f2b705', dark: '#96690a', light: '#ffe9a3', symbol: '◆' },
];

// Unlockable handle colours for the player's stones (club ladder rewards).
export const HANDLE_COLOURS = [
  { name: 'Club Red', main: '#e63b3b', dark: '#8f1d1d', light: '#ffb3ab', unlock: 'always yours' },
  { name: 'Aurora Teal', main: '#0fb5a8', dark: '#066b64', light: '#a7f3ea', unlock: 'win ladder match 1' },
  { name: 'Violet Ice', main: '#8b5cf6', dark: '#4c1d95', light: '#ddd6fe', unlock: 'win ladder match 2' },
  { name: 'Midnight', main: '#2b3a67', dark: '#10182e', light: '#9db2e8', unlock: 'win ladder match 3' },
  { name: 'Champion Gold', main: '#f59e0b', dark: '#92400e', light: '#fde68a', unlock: 'win the club final' },
];

// AI personalities: error = execution scatter (weight + line), aggression
// biases take-outs over draws, guardLove biases centre guards, sweepSkill
// is how reliably their sweepers rescue a light stone.
export const PERSONALITIES = {
  rookie:   { label: 'Rookie',   error: 1.0,  aggression: 0.25, guardLove: 0.7, sweepSkill: 0.35 },
  club:     { label: 'Club',     error: 0.55, aggression: 0.5,  guardLove: 0.5, sweepSkill: 0.6 },
  skip:     { label: 'Skip',     error: 0.3,  aggression: 0.65, guardLove: 0.45, sweepSkill: 0.8 },
  champion: { label: 'Champion', error: 0.16, aggression: 0.75, guardLove: 0.4, sweepSkill: 0.95 },
};

// Club championship ladder: five opponents, five rinks. Ice speed scales
// friction (keen ice = less friction = stones run farther), curl scales
// how much a turning stone bends, ends/stones shape the match.
export const LADDER = [
  { opponent: 'Mabel Pruitt', club: 'Granite Row B', venue: 'Granite Row Shed', personality: 'rookie',
    ends: 2, stones: 6, ice: 1.08, curl: 0.9, blurb: 'Slow, honest ice. Mabel guards early and draws late.' },
  { opponent: 'Tomas Lind', club: 'Frostfield', venue: 'Frostfield Arena', personality: 'club',
    ends: 4, stones: 8, ice: 1.0, curl: 1.0, blurb: 'A club regular who loves the centre guard.' },
  { opponent: 'Priya Nair', club: 'Aurora CC', venue: 'Aurora Ice Hall', personality: 'club',
    ends: 4, stones: 8, ice: 0.94, curl: 1.18, blurb: 'Swingy ice — everything curls a foot more here.' },
  { opponent: 'Old Hendry', club: 'Lochside', venue: 'Lochside Rink', personality: 'skip',
    ends: 4, stones: 8, ice: 0.9, curl: 1.05, blurb: 'Forty winters of take-outs. He rarely misses twice.' },
  { opponent: 'Vera Kask', club: 'Northmark', venue: 'Northmark Dome', personality: 'champion',
    ends: 6, stones: 8, ice: 0.86, curl: 1.12, blurb: 'The club champion on keen championship ice. Good luck.' },
];

export const SHOT_NAMES = {
  draw: 'Draw', guard: 'Guard', takeout: 'Take-out', freeze: 'Freeze',
  hitroll: 'Hit & roll', raise: 'Raise', peel: 'Peel', through: 'Through the house',
};
