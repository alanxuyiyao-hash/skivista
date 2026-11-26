// 雪瞰 · synthesized interaction sound. Nothing is pre-recorded: every cue is built with the
// Web Audio API at the moment it plays. The context starts on the first user gesture (browser
// autoplay rules); a header toggle mutes everything and is remembered per browser.
const KEY = 'skivista:sound';
let ctx = null, master = null, noiseBuf = null, wind = null, carve = null, air = null, motor = null, airLevel = 0;
let enabled = (() => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } })();
const listeners = new Set();

function boot() {
  if (ctx || !enabled) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
  master = ctx.createGain(); master.gain.value = .55; master.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, () => {
  boot(); if (ctx?.state === 'suspended') ctx.resume().then(() => sfx.ambience(airLevel)); else sfx.ambience(airLevel);
}, { capture: true, passive: true }));
// Every button answers with a soft press, so interactions are audible on screen recordings too.
addEventListener('click', e => { if (e.target instanceof Element && e.target.closest('button,.vbtn,.station-tag,[role="button"],a.enter-island,.region-chip')) sfx.press(); }, { capture: true, passive: true });

const now = () => ctx.currentTime;
function noise(dur = 1) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = dur > 2; return s; }
function env(gain, t0, a, peak, d) { gain.gain.setValueAtTime(0, t0); gain.gain.linearRampToValueAtTime(peak, t0 + a); gain.gain.exponentialRampToValueAtTime(.0001, t0 + a + d); }
function ready() { return enabled && ctx && ctx.state === 'running'; }

let lastTick = 0;
export const sfx = {
  get on() { return enabled; },
  toggle(force) {
    enabled = force ?? !enabled; try { localStorage.setItem(KEY, enabled ? 'on' : 'off'); } catch {}
    if (enabled) { boot(); ctx?.resume(); } else { sfx.wind(0); sfx.carve(0); }
    if (master) master.gain.setTargetAtTime(enabled ? .55 : 0, now(), .05);
    listeners.forEach(f => f(enabled));
  },
  onChange(f) { listeners.add(f); f(enabled); },

  /** A dry mechanical click: odometer digits, flip-board letters. */
  tick(pitch = 1, level = .18) {
    if (!ready()) return; const t = now(); if (t - lastTick < .018) return; lastTick = t;
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'square'; o.frequency.value = 1800 * pitch; f.type = 'bandpass'; f.frequency.value = 2600 * pitch; f.Q.value = 6;
    env(g, t, .001, level, .03); o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + .05);
  },
  /** A run of clicks spread over a duration (rolling digits). */
  ticks(count = 6, span = .7, pitch = 1) { if (!ready()) return; for (let i = 0; i < count; i++) setTimeout(() => sfx.tick(pitch * (.9 + Math.random() * .25), .12), span * 1000 * (i / count) ** .8); },
  /** Flip-board clack. */
  flap() {
    if (!ready()) return; const t = now(), s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 1400 + Math.random() * 600; f.Q.value = 1.8; env(g, t, .002, .35, .06);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + .1);
  },
  /** A sprinkle of tiny blips: 457 points flying home. */
  sprinkle(dur = 1.1, count = 34) {
    if (!ready()) return;
    for (let i = 0; i < count; i++) {
      const t = now() + Math.random() ** 1.4 * dur, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 1500 + Math.random() * 2600; env(g, t, .002, .05 + Math.random() * .05, .07);
      o.connect(g).connect(master); o.start(t); o.stop(t + .1);
    }
  },
  /** Rushing air with a low swell: the dive into the island, the flight onto the slope. */
  whoosh(dur = .9, power = 1) {
    if (!ready()) return; const t = now(), s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3200, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.45 * power, t + dur * .8); g.gain.exponentialRampToValueAtTime(.001, t + dur * 1.15);
    s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur * 1.2);
    const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(32, t + dur);
    og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(.5 * power, t + dur * .7); og.gain.exponentialRampToValueAtTime(.001, t + dur * 1.1);
    o.connect(og).connect(master); o.start(t); o.stop(t + dur * 1.2);
  },
  /** Soft powder impact: landing on the snow. */
  poof() {
    if (!ready()) return; const t = now(), s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(260, t + .5);
    env(g, t, .006, .7, .55); s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + .7);
  },
  /** A deep stamp for freeze-frame marks. */
  thump() {
    if (!ready()) return; const t = now(), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(48, t + .25);
    env(g, t, .003, .6, .35); o.connect(g).connect(master); o.start(t); o.stop(t + .45); sfx.tick(.6, .2);
  },
  /** A rising shimmer for the slope scan coming down the mountain. */
  scan(dur = 1.8) {
    if (!ready()) return; const t = now();
    [0, 7, 12].forEach((step, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = i ? 'triangle' : 'sawtooth';
      o.frequency.setValueAtTime(220 * 2 ** (step / 12), t); o.frequency.exponentialRampToValueAtTime(880 * 2 ** (step / 12), t + dur);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.06, t + .15); g.gain.setValueAtTime(.06, t + dur * .85); g.gain.exponentialRampToValueAtTime(.001, t + dur + .3);
      o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + dur + .4);
    });
  },
  /** A bell for a lit lift station; a softer second strike per connected run. */
  bell(pitch = 1, level = .25) {
    if (!ready()) return; const t = now();
    [1, 2.76, 5.4].forEach((m, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 660 * pitch * m; env(g, t, .003, level / (i + 1), 1.4 / (i + 1)); o.connect(g).connect(master); o.start(t); o.stop(t + 1.6); });
  },
  /** A short major chord: the run is done. */
  chord() { if (!ready()) return; [0, 4, 7, 12].forEach((s, i) => setTimeout(() => sfx.bell(2 ** (s / 12) * .75, .16), i * 90)); },

  /** A soft UI press: a muted click with a little body. */
  press() {
    if (!ready()) return; const t = now(), o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(180, t + .07);
    f.type = 'lowpass'; f.frequency.value = 1800; env(g, t, .002, .22, .09); o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + .14);
    sfx.tick(1.15, .08);
  },
  /** Mountain air (0..1): a low, slowly breathing bed under every view, remembered until audio can start. */
  ambience(level = airLevel) {
    airLevel = level; if (!ready()) return;
    if (!air) {
      const s = noise(3), f = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = .4; g.gain.value = 0;
      lfo.frequency.value = .09; lg.gain.value = 160; lfo.connect(lg).connect(f.frequency); lfo.start();
      s.connect(f).connect(g).connect(master); s.start(); air = { g };
    }
    air.g.gain.setTargetAtTime(.25 * level, now(), .8);
  },
  /** Sunrise to dusk: a warm pad that opens up and settles over the sweep. */
  dawn(dur = 7) {
    if (!ready()) return; const t = now(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + dur * .55); f.frequency.exponentialRampToValueAtTime(700, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.11, t + dur * .35); g.gain.setValueAtTime(.11, t + dur * .7); g.gain.exponentialRampToValueAtTime(.001, t + dur + 1.2);
    f.connect(g).connect(master);
    [0, 7, 14, 19].forEach((st, i) => { [-4, 4].forEach(cents => {
      const o = ctx.createOscillator(); o.type = i ? 'triangle' : 'sawtooth'; o.detune.value = cents;
      o.frequency.setValueAtTime(110 * 2 ** (st / 12), t); o.connect(f); o.start(t); o.stop(t + dur + 1.4);
    }); });
    [1.2, 2.4, 3.5, 4.4].forEach((d, i) => setTimeout(() => sfx.bell(2 ** ([0, 4, 7, 12][i] / 12) * 1.1, .05), d * 1000));
  },
  /** Lights on: a low descending hum, then the lamps switching on one by one. */
  nightfall(on = true) {
    if (!ready()) return; const t = now(), o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(on ? 98 : 55, t); o.frequency.exponentialRampToValueAtTime(on ? 55 : 98, t + 1.6);
    f.type = 'lowpass'; f.frequency.value = 420; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.24, t + .5); g.gain.exponentialRampToValueAtTime(.001, t + 2.6);
    o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + 2.8);
    if (on) for (let i = 0; i < 9; i++) setTimeout(() => { sfx.tick(1.6 + Math.random() * .5, .14); if (i % 3 === 2) sfx.bell(1.8 + i * .06, .09); }, 900 + i * 210 + Math.random() * 90);
    else sfx.bell(1.2, .08);
  },
  /** Swap the look: an airy sweep with a glassy top. */
  swap() {
    if (!ready()) return; sfx.whoosh(.45, .45); sfx.bell(1.6, .07);
    const t = now(), s = noise(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'highpass'; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(1500, t + .35);
    env(g, t, .01, .12, .35); s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + .5);
  },
  /** Conveyor belt (0..1): a low motor with a light rattle of rollers. */
  motor(level) {
    if (!ready()) return;
    if (!motor) {
      const o = ctx.createOscillator(), of = ctx.createBiquadFilter(), s = noise(3), sf = ctx.createBiquadFilter(), am = ctx.createGain(), lfo = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 46; of.type = 'lowpass'; of.frequency.value = 260;
      sf.type = 'bandpass'; sf.frequency.value = 1300; sf.Q.value = 2; am.gain.value = .25; lfo.frequency.value = 11; lfo.connect(am.gain); lfo.start();
      g.gain.value = 0; o.connect(of).connect(g); s.connect(sf).connect(am).connect(g); g.connect(master); o.start(); s.start(); motor = { g };
    }
    motor.g.gain.setTargetAtTime(.22 * level, now(), .35);
  },
  /** Continuous wind (0..1): rises with speed through the air or down the slope. */
  wind(level) {
    if (!ready()) { if (!level) return; else return; }
    if (!wind) {
      const s = noise(3), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'bandpass'; f.Q.value = .6; f.frequency.value = 500; g.gain.value = 0;
      s.connect(f).connect(g).connect(master); s.start(); wind = { f, g };
    }
    wind.g.gain.setTargetAtTime(.32 * level, now(), .25); wind.f.frequency.setTargetAtTime(380 + 1400 * level, now(), .3);
  },
  /** Edge on snow (0..1): a hiss that sharpens on steeper pitches. */
  carve(level) {
    if (!ready()) return;
    if (!carve) {
      const s = noise(3), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'highpass'; f.frequency.value = 2400; g.gain.value = 0;
      s.connect(f).connect(g).connect(master); s.start(); carve = { f, g };
    }
    carve.g.gain.setTargetAtTime(.1 * level, now(), .2); carve.f.frequency.setTargetAtTime(1800 + 2400 * level, now(), .3);
  },
};

/** A small header button: 声音 开 / 关. */
export function soundToggle(host, { tone = 'dark' } = {}) {
  if (!host) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'fx-sound'; b.dataset.tone = tone;
  b.innerHTML = '<i aria-hidden="true"><span></span><span></span><span></span><span></span></i><b></b>';
  b.onclick = () => sfx.toggle();
  sfx.onChange(on => { b.setAttribute('aria-pressed', String(on)); b.querySelector('b').textContent = on ? '声音 开' : '声音 关'; b.classList.toggle('off', !on); });
  host.prepend(b); return b;
}
