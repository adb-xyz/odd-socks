// All sound is synthesised, so there are no audio files to load or license.
let ctx, master, musicGain, musicTimer;
export const prefs = Object.assign({ sound: true, voice: true }, JSON.parse(localStorage.getItem('oddsocks.sound') || '{}'));
export function setPref(k, v) {
  prefs[k] = v;
  localStorage.setItem('oddsocks.sound', JSON.stringify(prefs));
  if (master) master.gain.value = prefs.sound ? 0.5 : 0;
  if (!prefs.voice) window.speechSynthesis?.cancel();
}

/** Call from a click: browsers keep audio locked until then. */
export function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = prefs.sound ? 0.5 : 0;
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.16;
    musicGain.connect(master);
  }
  ctx.resume();
}

function tone(freq, at, len, { type = 'triangle', gain = 0.4, to = freq, out = master } = {}) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  o.frequency.exponentialRampToValueAtTime(to, at + len);
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + len);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + len);
}
let noiseBuf;
function noise(at, len, { gain = 0.3, freq = 1500, type = 'bandpass', out = master } = {}) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const n = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  n.buffer = noiseBuf;
  f.type = type;
  f.frequency.value = freq;
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + len);
  n.connect(f).connect(g).connect(out);
  n.start(at, 0, len);
}

const SFX = {
  join: (t) => { tone(330, t, 0.12, { to: 660 }); tone(880, t + 0.1, 0.18); },
  pop: (t) => tone(420, t, 0.09, { to: 900, gain: 0.3 }),
  tick: (t) => tone(1200, t, 0.05, { type: 'square', gain: 0.1 }),
  buzz: (t) => tone(150, t, 0.5, { type: 'sawtooth', gain: 0.25, to: 90 }),
  slap: (t) => { noise(t, 0.16, { gain: 0.8, freq: 900 }); tone(140, t, 0.2, { to: 50, gain: 0.7 }); },
  score: (t) => [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.09, 0.22)),
  sweep: (t) => { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.08, 0.35, { type: 'square', gain: 0.16 })); noise(t + 0.4, 0.6, { freq: 6000, gain: 0.3 }); },
  round: (t) => [196, 262, 330, 392].forEach((f, i) => tone(f, t + i * 0.13, 0.4, { type: 'sawtooth', gain: 0.16 })),
  bite: (t) => { noise(t, 0.25, { gain: 0.5, freq: 2500 }); tone(220, t, 0.35, { type: 'sawtooth', to: 55, gain: 0.3 }); },
  flutter: (t) => { for (let i = 0; i < 9; i++) noise(t + i * 0.06, 0.04, { gain: 0.35, freq: 500 + (i % 2) * 500 }); },
  dark: (t) => [220, 208, 196, 147].forEach((f, i) => tone(f, t + i * 0.22, 0.5, { type: 'triangle', gain: 0.4 })),
  till: (t) => { tone(1568, t, 0.1, { type: 'square', gain: 0.1 }); tone(2093, t + 0.1, 0.4, { type: 'square', gain: 0.12 }); },
  thump: (t) => { tone(90, t, 0.18, { to: 40, gain: 0.9 }); noise(t + 0.02, 0.1, { gain: 0.3, freq: 400 }); },
  win: (t) => [523, 523, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.14, 0.4, { type: 'square', gain: 0.16 })),
};
export function play(name) {
  if (ctx?.state === 'running' && prefs.sound) SFX[name]?.(ctx.currentTime + 0.01);
}

// One small loop per game, all built from the same bass-and-shaker machine.
const TUNES = {
  lobby: { pace: 0.2, hat: 1, bass: [98, 123, 147, 165, 175, 165, 147, 123, 131, 165, 196, 220, 233, 220, 196, 165] },
  sockit: { pace: 0.2, hat: 1, bass: [98, 123, 147, 165, 175, 165, 147, 123, 131, 165, 196, 220, 233, 220, 196, 165] },
  wool: { pace: 0.24, hat: 0.5, bass: [131, 0, 196, 0, 165, 0, 196, 0, 147, 0, 220, 0, 175, 0, 196, 0] },
  moth: { pace: 0.3, hat: 0.35, bass: [73, 0, 0, 78, 73, 0, 0, 0, 69, 0, 0, 73, 69, 0, 87, 0] },
  press: { pace: 0.15, hat: 1.2, bass: [110, 110, 220, 110, 131, 131, 262, 131, 147, 147, 294, 147, 131, 131, 262, 165] },
};
let tuneName = null;
export function music(name) {
  if (name === tuneName && (musicTimer || !name)) return;
  clearInterval(musicTimer);
  musicTimer = null;
  tuneName = name;
  if (!ctx || !name) return;
  const { pace, hat, bass } = TUNES[name];
  let step = 0;
  let next = ctx.currentTime + 0.1;
  musicTimer = setInterval(() => {
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05; // tab was asleep
    while (next < ctx.currentTime + 0.3) {
      const note = bass[(step / 2) % 16];
      if (step % 2 === 0 && note) tone(note, next, pace * 1.5, { gain: 0.8, out: musicGain });
      noise(next + (step % 2 ? pace / 4 : 0), 0.05, { gain: hat * (step % 4 === 2 ? 0.7 : 0.25), freq: 7000, type: 'highpass', out: musicGain });
      step++;
      next += pace;
    }
  }, 100);
}

export function say(text) {
  const synth = window.speechSynthesis;
  if (!synth || !prefs.voice || !prefs.sound) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB';
  const voices = synth.getVoices().filter((v) => v.lang.startsWith('en'));
  u.voice = voices.find((v) => /natural|google uk/i.test(v.name)) || voices.find((v) => v.lang === 'en-GB') || voices[0] || null;
  u.rate = 1.02;
  synth.speak(u);
}
export const hush = () => window.speechSynthesis?.cancel();
