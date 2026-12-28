// Button & Broom — generated WebAudio: granite clacks, sliding rumble,
// brush swishes, skip calls and crowd swells. No audio files, no network.

let ctx = null, master = null, muted = false;
let rumbleGain = null, brushGain = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    // Looping filtered noise beds for stone rumble and sweeping brush.
    const noise = makeNoiseBuffer();
    const mk = (type, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(master); src.start();
      return g;
    };
    rumbleGain = mk('lowpass', 320, 0.6);
    brushGain = mk('bandpass', 2400, 0.8);
  } catch { ctx = null; }
}

function makeNoiseBuffer() {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { // pinkish noise, kinder than white
    const w = Math.random() * 2 - 1;
    last = last * 0.72 + w * 0.28;
    d[i] = last * 1.6;
  }
  return buf;
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.55;
}
export function isMuted() { return muted; }

// Continuous beds driven by the match loop each frame.
export function setRumble(level) { if (rumbleGain) rumbleGain.gain.value = Math.min(0.5, level); }
export function setBrush(on, intensity = 1) {
  if (brushGain) brushGain.gain.value = on ? 0.16 * intensity : 0;
}

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}

// Granite on granite: a short bright clack, harder hit = louder + brighter.
export function clack(impact) {
  if (!ctx) return;
  const v = Math.min(0.6, 0.08 + impact * 0.09);
  tone(1900 + impact * 160, 0.09, 'triangle', v, 900);
  tone(3400, 0.045, 'square', v * 0.35, 2100);
}
export function release() { tone(520, 0.12, 'sine', 0.1, 760); }
export function uiClick() { tone(880, 0.05, 'triangle', 0.12); }
export function chargeTick(weight) { tone(420 + weight * 6, 0.04, 'sine', 0.05); }
export function hogHorn() { tone(233, 0.35, 'sawtooth', 0.14); tone(233, 0.35, 'sawtooth', 0.1, null, 0.4); }

// Crowd swell for a counting stone / end win; bigger for a stolen end.
export function crowdCheer(big = false) {
  if (!ctx) return;
  const notes = big ? [523, 659, 784, 1047] : [523, 659, 784];
  notes.forEach((n, i) => tone(n, 0.34, 'triangle', 0.13, null, i * 0.09));
  if (brushGain) { // borrow the noise bed as applause hiss
    brushGain.gain.value = 0.1;
    setTimeout(() => { if (brushGain) brushGain.gain.value = 0; }, big ? 1400 : 800);
  }
}
export function crowdGroan() { tone(330, 0.4, 'triangle', 0.1, 262); tone(262, 0.5, 'triangle', 0.08, 220, 0.15); }
