// 雪瞰 · shared motion kit. Every effect degrades to an instant, static result under
// prefers-reduced-motion, and the cursor only exists on fine pointers.
import { sfx } from './sound.js';
export { sfx };
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

/* ---------- recording mode: ?rec=1 turns it on for this tab (survives page changes), ?rec=0 off ----------
   Hides the helper captions, the sound switch and the cursor label so screen recordings stay clean,
   and lets the 3D views render at full device resolution. */
export const rec = (() => {
  try {
    const q = new URLSearchParams(location.search).get('rec');
    if (q === '1') sessionStorage.setItem('skivista:rec', '1'); else if (q === '0') sessionStorage.removeItem('skivista:rec');
    return sessionStorage.getItem('skivista:rec') === '1';
  } catch { return false; }
})();
if (rec) document.documentElement.classList.add('rec');
// One-take mode (?take=1, kept for the tab like rec): the dive from the cover runs straight on
// through trail selection and the flight down onto the snow, with no clicks in between.
export const take = (() => {
  try {
    const q = new URLSearchParams(location.search).get('take');
    if (q === '1') sessionStorage.setItem('skivista:take', '1'); else if (q === '0') sessionStorage.removeItem('skivista:take');
    return sessionStorage.getItem('skivista:take') === '1';
  } catch { return false; }
})();
if (take) document.documentElement.classList.add('take');

/* ---------- odometer: every digit rolls on its own strip ---------- */
export function roll(el, value, { stagger = 45 } = {}) {
  if (!el) return;
  const text = String(value);
  if (reduced) { el.textContent = text; return; }
  const prev = el.dataset.odo || '';
  if (prev !== text) sfx.ticks(Math.min(14, text.length * 3), .75);
  el.dataset.odo = text;
  el.classList.add('odo');
  el.removeAttribute('aria-label');
  // The real value stays as the element's only text (for readers and scripts); strips are CSS-drawn.
  const real = document.createElement('span'); real.className = 'odo-text'; real.textContent = text;
  el.replaceChildren(real, ...[...text].map((ch, i) => {
    if (!/\d/.test(ch)) { const s = document.createElement('span'); s.className = 'odo-sep'; s.setAttribute('aria-hidden', 'true'); s.dataset.ch = ch; return s; }
    const col = document.createElement('span'); col.className = 'odo-col'; col.setAttribute('aria-hidden', 'true');
    const strip = document.createElement('span'); strip.className = 'odo-strip';
    const from = /\d/.test(prev[prev.length - text.length + i] || '') ? Number(prev[prev.length - text.length + i]) : (i * 7 + 3) % 10;
    strip.style.transform = `translateY(${-from}em)`;
    strip.style.transitionDelay = (i * stagger) + 'ms';
    col.append(strip);
    requestAnimationFrame(() => requestAnimationFrame(() => { strip.style.transform = `translateY(${-Number(ch)}em)`; }));
    return col;
  }));
}

/* ---------- scramble: latin text flickers through random letters, then locks left to right ---------- */
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export function scramble(el, text, { duration = 700 } = {}) {
  if (!el) return;
  if (reduced) { el.textContent = text; return; }
  const token = (el._scr = (el._scr || 0) + 1), start = performance.now();
  sfx.ticks(10, duration / 1000, 1.4);
  (function tick(now) {
    if (el._scr !== token) return;
    const t = Math.min(1, (now - start) / duration);
    el.textContent = [...text].map((c, i) => {
      if (c === ' ') return ' ';
      return t * text.length > i + (1 - t) * 2 ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0];
    }).join('');
    if (t < 1) requestAnimationFrame(tick); else { el.textContent = text; el.dispatchEvent(new Event('fx:settled')); }
  })(start);
}

/* ---------- split: each character rises (or flips like a departure board) in a stagger ---------- */
export function split(el, text, { mode = 'rise', stagger = 55 } = {}) {
  if (!el) return;
  el.setAttribute('aria-label', text);
  if (reduced) { el.textContent = text; return; }
  el.classList.add('fx-split', 'fx-' + mode);
  el.replaceChildren(...[...text].map((c, i) => {
    const s = document.createElement('span'); s.className = 'ch'; s.setAttribute('aria-hidden', 'true');
    s.textContent = c; s.style.animationDelay = (i * stagger) + 'ms';
    setTimeout(() => mode === 'flap' ? sfx.flap() : sfx.tick(.7, .1), i * stagger);
    return s;
  }));
}

/* ---------- flash + stamp: a freeze-frame mark on the screen ---------- */
export function stamp(main, sub, { tone = 'light', flash = true, place = 'center', hold = 1500 } = {}) {
  let host = document.getElementById('fxStamp');
  if (!host) { host = document.createElement('div'); host.id = 'fxStamp'; host.setAttribute('aria-hidden', 'true'); document.body.append(host); }
  host.dataset.tone = tone; host.dataset.place = place; host.dataset.flash = String(flash); host.style.setProperty('--hold', hold + 'ms');
  host.innerHTML = '<i class="fx-flash"></i><b></b><small></small>';
  host.querySelector('b').textContent = main; host.querySelector('small').textContent = sub || '';
  host.classList.remove('on'); void host.offsetWidth; host.classList.add('on'); sfx.thump();
  clearTimeout(host._t); host._t = setTimeout(() => host.classList.remove('on'), reduced ? 900 : hold);
}

/* ---------- cursor: a ring with a context label; buttons pull it in ---------- */
export function cursor() {
  if (!fine || reduced || document.getElementById('fxCursor')) return;
  const ring = document.createElement('div'); ring.id = 'fxCursor'; ring.setAttribute('aria-hidden', 'true');
  ring.innerHTML = '<i></i><span></span>'; document.body.append(ring);
  document.documentElement.classList.add('fx-cursor-on');
  const label = ring.querySelector('span');
  let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y, target = null, visible = false;
  const SEL = '[data-cursor],button,a,summary,input[type=range],.dial-star,.dial-region';
  function retarget(el) {
    let hit = el?.closest?.(SEL) || null;
    // Ignore controls that are fading out or hidden (e.g. the trail card once the flight starts).
    if (hit && (hit.closest('.flying,.droning,[hidden],[aria-hidden="true"]:not([data-cursor])') || getComputedStyle(hit).visibility === 'hidden')) hit = null;
    if (hit !== target) {
      target = hit;
      const text = hit?.dataset?.cursor || '';
      label.textContent = text;
      ring.classList.toggle('labelled', Boolean(text));
      ring.classList.toggle('hover', Boolean(hit) && !text);
    }
  }
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    tx = e.clientX; ty = e.clientY;
    if (!visible) { visible = true; x = tx; y = ty; ring.classList.add('show'); }
    retarget(e.target);
  }, { passive: true });
  let tick = 0;
  addEventListener('pointerdown', () => ring.classList.add('down'));
  addEventListener('pointerup', () => ring.classList.remove('down'));
  document.addEventListener('pointerleave', () => { visible = false; ring.classList.remove('show'); });
  (function loop() {
    let gx = tx, gy = ty;
    // Magnetic pull towards the centre of small controls.
    if (target && !target.dataset?.cursor && target.matches('button,a,summary')) {
      const r = target.getBoundingClientRect();
      if (r.width < 260 && r.height < 90) { gx = tx + (r.left + r.width / 2 - tx) * .35; gy = ty + (r.top + r.height / 2 - ty) * .35; }
    }
    // A modal <dialog> sits in the browser's top layer above any z-index: ride inside it while open.
    const host = document.querySelector('dialog[open]') || document.body;
    if (ring.parentNode !== host) host.append(ring);
    // The page changes under a still pointer (panels hide, flights start): re-check every few frames.
    if (visible && ++tick % 6 === 0) retarget(document.elementFromPoint(tx, ty));
    x += (gx - x) * .22; y += (gy - y) * .22;
    ring.style.transform = `translate(${x}px,${y}px)`;
    requestAnimationFrame(loop);
  })();
}

/* ---------- snowfall: flakes drift in the dark; the pointer pushes them; warp() streaks them ---------- */
export function snowfall(canvas, { density = 1 } = {}) {
  if (!canvas || reduced) return { warp() {}, stop() {} };
  const ctx = canvas.getContext('2d'), dpr = Math.min(2, devicePixelRatio || 1);
  let w = 0, h = 0, flakes = [], warpT = 0, warpFrom = 0, mx = -1e4, my = -1e4, pvx = 0, pvy = 0, lx = 0, ly = 0, running = true;
  function size() {
    w = canvas.clientWidth; h = canvas.clientHeight; canvas.width = w * dpr; canvas.height = h * dpr;
    const n = Math.round(Math.min(260, w * h / 7200) * density * (innerWidth < 760 ? .5 : 1));
    flakes = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, z: .25 + Math.random() * .75, vx: 0, vy: 0, s: Math.random() * 6.28 }));
  }
  size(); addEventListener('resize', size);
  addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; pvx = mx - lx; pvy = my - ly; lx = mx; ly = my; }, { passive: true });
  let last = performance.now();
  function frame(now) {
    if (!running) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const warp = warpT ? Math.min(1, (now - warpFrom) / 900) : 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const cx = w * .62, cy = h * .45;
    for (const f of flakes) {
      f.s += dt;
      const dx = f.x - mx, dy = f.y - my, d2 = dx * dx + dy * dy;
      if (d2 < 22000) { const k = (1 - d2 / 22000) * 14 * f.z; f.vx += (pvx * .06 + dx * .004) * k; f.vy += (pvy * .06 + dy * .004) * k; }
      f.vx *= .92; f.vy *= .92;
      let ux = Math.sin(f.s * .9 + f.z * 9) * 14 * f.z + f.vx, uy = 26 + 52 * f.z + f.vy;
      if (warp) { const ox = f.x - cx, oy = f.y - cy, l = Math.hypot(ox, oy) || 1; const sp = 2600 * warp * warp * f.z; ux = ox / l * sp; uy = oy / l * sp; }
      const px = f.x, py = f.y;
      f.x += ux * dt; f.y += uy * dt;
      if (f.y > h + 8) { f.y = -8; f.x = Math.random() * w; }
      if (f.x > w + 8) f.x = -8; if (f.x < -8) f.x = w + 8;
      if (warp && (f.x < -40 || f.x > w + 40 || f.y < -40 || f.y > h + 40)) { f.x = cx + (Math.random() - .5) * 60; f.y = cy + (Math.random() - .5) * 60; }
      ctx.strokeStyle = ctx.fillStyle = `rgba(244,239,228,${.25 + .6 * f.z})`;
      if (warp > .05) { ctx.lineWidth = 1 + f.z * 1.6; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(f.x, f.y); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(f.x, f.y, .6 + f.z * 1.7, 0, 6.283); ctx.fill(); }
    }
    pvx *= .8; pvy *= .8;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return { warp() { warpT = 1; warpFrom = performance.now(); }, stop() { running = false; } };
}

/* ---------- spray: a burst of snow from the bottom of the frame (landing on the slope) ---------- */
export function spray() {
  if (reduced) return;
  const c = document.createElement('canvas'); c.className = 'fx-spray'; c.setAttribute('aria-hidden', 'true'); document.body.append(c);
  const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
  c.width = w * dpr; c.height = h * dpr; const ctx = c.getContext('2d');
  const parts = Array.from({ length: innerWidth < 760 ? 90 : 180 }, () => {
    const a = -Math.PI / 2 + (Math.random() - .5) * 2.2, sp = 500 + Math.random() * 1100;
    return { x: w * (.3 + Math.random() * .4), y: h + 20, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 1.5 + Math.random() * 5.5 };
  });
  const start = performance.now();
  (function frame(now) {
    const t = (now - start) / 1000, dt = 1 / 60;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    for (const p of parts) { p.vy += 1500 * dt; p.vx *= .985; p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.fillStyle = `rgba(255,255,255,${Math.max(0, .9 - t * .9)})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); }
    if (t < 1.1) requestAnimationFrame(frame); else c.remove();
  })(start);
}

/* ---------- kinetic type: letters near the pointer stretch up and lean away ----------
   Uses the individual `translate` / `scale` / `rotate` properties so it stacks on top of the
   split-letter rise animation (which owns `transform`). Fine pointers only; off under reduced motion. */
export function kinetic(el, { radius = 1.6, lift = .12, stretch = .26, lean = 7 } = {}) {
  if (!el || !fine || reduced) return;
  let rects = [], px = -1e4, py = -1e4, raf = 0, live = new Map();
  const measure = () => { rects = [...el.querySelectorAll('.ch')].map(ch => { const r = ch.getBoundingClientRect(); return { ch, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; }); };
  const tick = () => {
    raf = 0; let moving = false;
    for (const r of rects) {
      const R = r.h * radius, dx = px - r.x, dy = py - r.y, k = Math.exp(-(dx * dx + dy * dy) / (R * R));
      const c = live.get(r.ch) || 0, n = c + (k - c) * .22; live.set(r.ch, n);
      if (Math.abs(n - c) > .002) moving = true;
      const side = Math.max(-1, Math.min(1, -dx / R));
      r.ch.style.translate = `0 ${(-lift * n).toFixed(3)}em`;
      r.ch.style.scale = `${(1 - .06 * n).toFixed(3)} ${(1 + stretch * n).toFixed(3)}`;
      r.ch.style.rotate = `${(side * lean * n).toFixed(2)}deg`;
    }
    if (moving) raf = requestAnimationFrame(tick);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; if (!rects.length || !rects[0].ch.isConnected) measure(); px = e.clientX; py = e.clientY; kick(); }, { passive: true });
  document.addEventListener('pointerleave', () => { px = py = -1e4; kick(); });
  addEventListener('resize', measure); addEventListener('scroll', measure, { passive: true });
  // Letters are rebuilt on every change of destination: re-measure once they have settled.
  new MutationObserver(() => { live = new Map(); setTimeout(measure, 900); }).observe(el, { childList: true });
  el.classList.add('fx-kinetic'); measure();
}
