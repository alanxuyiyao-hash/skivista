// 雪瞰 · 短视频分镜素材：每个高光镜头单独录成一条 1920×1080 原速 mp4，方便剪辑时按脚本拼接。
//
//   node scripts/capture-reel.cjs              全部镜头
//   node scripts/capture-reel.cjs 04 11        只录编号以 04、11 开头的镜头
//   SCALE=2 node scripts/capture-reel.cjs      录 4K（3840×2160，按 2 倍像素密度渲染，输出到 短视频素材_4K）
//   编号带 i 的是交互版（如 06i）：保留网站自带的圆圈光标，鼠标真的移到按钮上再点。
//   FPS=30 改输出帧率（默认 60）
//
// 前提：本机 http://127.0.0.1:5173 已在运行 `npm run dev`，并装有 ffmpeg。
// 画面里隐藏指针和操作提示（与录制模式同一组），但不提高像素密度，保证录制帧率。
// 声音：网页的实时合成音效一并录下，按时间对齐合进 mp4（AAC），另存一份 音效/NN_镜头名.m4a 方便单独做音效轨。
// 输出：docs/视觉改版_坡肩选道_20261119/短视频素材/NN_镜头名.mp4
const pp = require(process.env.PUPPETEER || '/private/tmp/ski-uitest/node_modules/puppeteer-core');
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');

const base = process.env.BASE || 'http://127.0.0.1:5173';
const SCALE = Math.max(1, Number(process.env.SCALE) || 1);
const FPS = Number(process.env.FPS) || 60;
const out = process.env.OUT || path.resolve(__dirname, '../docs/视觉改版_坡肩选道_20261119/短视频素材' + (SCALE > 1 ? '_4K' : ''));
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const pick = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = (page, fn, timeout = 90000) => page.waitForFunction(fn, { timeout, polling: 50 });
const homeReady = () => document.querySelector('#censusCount')?.textContent === '457';
const reliefReady = () => performance.getEntriesByName('relief:warm').length && !document.getElementById('loading');
const skiing = () => document.body.classList.contains('relief-skiing');
const VIEW = { width: 1920, height: 1080, deviceScaleFactor: SCALE };
const W = 1920 * SCALE, H = 1080 * SCALE;
// Same set the recording mode hides: pointer ring, sound toggle, hints.
// Taps every Web Audio context: whatever reaches the speakers is also fed to a MediaRecorder,
// whose chunks are streamed to node with the wall-clock time the recording started.
const AUDIO_TAP = () => {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC || !window.MediaRecorder) return;
  const connect = AudioNode.prototype.connect, taps = new WeakMap(), seg = Math.random().toString(36).slice(2);
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = connect.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode) {
      let tap = taps.get(dest.context);
      if (!tap) {
        tap = dest.context.createMediaStreamDestination(); taps.set(dest.context, tap);
        const rec = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
        let t0 = 0, n = 0;
        rec.onstart = () => { t0 = Date.now(); };
        rec.ondataavailable = async e => { if (!e.data.size) return; const b = new Uint8Array(await e.data.arrayBuffer()); let bin = ''; for (let i = 0; i < b.length; i += 32768) bin += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); window.__reelAudio?.(seg, t0, n++, btoa(bin)); };
        rec.start(100);
        addEventListener('pagehide', () => { try { rec.requestData(); rec.stop(); } catch {} });
      }
      connect.call(this, tap);
    }
    return r;
  };
};
const CLEAN = `.fx-sound,.plate-scale,.relief-help,.dock-hint,.fleet-hint,#fxCursor,.gauge-go{display:none!important}*{cursor:none!important}`;
// Interaction takes keep the site's own ring cursor (and its label) so viewers see what was clicked.
const CURSOR = `.fx-sound,.plate-scale,.relief-help,.dock-hint,.fleet-hint{display:none!important}*{cursor:none!important}html.rec #fxCursor span{display:block!important}`;

async function click(page, sel) { await page.evaluate(s => document.querySelector(s).click(), sel); }
// A visible click: glide the real mouse onto the element, rest a beat, press.
async function tap(page, target, rest = 280) {
  const el = typeof target === 'string' ? await page.waitForSelector(target, { visible: true, timeout: 15000 }) : await page.evaluateHandle(target);
  const b = await el.boundingBox(); if (!b) throw new Error('按钮不可见：' + target);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 28 }); await sleep(rest);
  await page.mouse.down(); await sleep(90); await page.mouse.up();
}
async function selection(page, q = '') {
  await page.goto(base + '/validate.html?style=real&trail=e1&relief=1' + q, { waitUntil: 'load' });
  await until(page, reliefReady); await sleep(900);
}
async function standOn(page, s, trail = 'e1') {
  await selection(page);
  await page.evaluate((k, d) => {
    document.querySelector('#reliefChoices [data-route="' + k + '"]').click();
    const r = document.getElementById('reliefRange'); r.value = d; r.dispatchEvent(new Event('input'));
    document.getElementById('reliefGo').click();
  }, trail, s);
  await until(page, skiing);
}
const STATION = () => [...document.querySelectorAll('.station-tag')].find(e => e.textContent.includes('白虎'));
async function orbit(page) { await page.goto(base + '/validate.html?style=real', { waitUntil: 'load' }); await sleep(7500); }
async function drag(page, x0, y0, dx, dy, ms) {
  await page.mouse.move(x0, y0); await page.mouse.down();
  const n = Math.round(ms / 33);
  for (let i = 1; i <= n; i++) { const t = i / n, e = t * t * (3 - 2 * t); await page.mouse.move(x0 + dx * e, y0 + dy * e); await sleep(33); }
  await page.mouse.up();
}

// Overhead look at the next bend: only the pose the main camera is drawn with changes (the site's state is untouched),
// and the selected trail's own route ribbon is shown for that draw. Preview is paused, so there is no speed blur.
const TOP_CAM = () => {
  if (window.__topCfg) return;
  const R = __sv.renderer, C = __sv.camera, orig = R.render.bind(R), V = C.position.constructor;
  const P = new V(), T = new V(), sp = new V(), sq = C.quaternion.clone();
  window.__topCfg = { look: 392, dist: 50, h: 60, side: -20, push: 0, dur: 1, t0: performance.now() };
  R.render = function (scene, cam) {
    if (cam !== C) return orig(scene, cam);
    const c = window.__topCfg, a = __sv.sample('e1', c.look), b = __sv.sample('e1', c.look - 60);
    const k = Math.min(1, (performance.now() - c.t0) / 1000 / c.dur), e = k * k * (3 - 2 * k), f = 1 - c.push * e;
    let dx = b.x - a.x, dz = b.z - a.z; const n = Math.hypot(dx, dz); dx /= n; dz /= n;
    T.set(a.x, __sv.heightAt(a.x, a.z), a.z);
    P.set(a.x + (dx * c.dist - dz * c.side) * f, T.y + c.h * f, a.z + (dz * c.dist + dx * c.side) * f);
    const G = scene.children.find(g => g.isGroup && g.children.length === __sv.trails.length * 6 && !g.visible);
    const ti = __sv.trails.findIndex(t => t.key === 'e1'), cv = G ? G.children.map(x => x.visible) : [];
    if (G) { G.visible = true; G.children.forEach((x, i) => x.visible = i === ti * 6); }
    sp.copy(C.position); sq.copy(C.quaternion); C.position.copy(P); C.lookAt(T); C.updateMatrixWorld(true);
    try { return orig(scene, cam); }
    finally { C.position.copy(sp); C.quaternion.copy(sq); C.updateMatrixWorld(true); if (G) { G.visible = false; G.children.forEach((x, i) => x.visible = cv[i]); } }
  };
};

// Frame-exact capture: page time only moves when node says so, and every frame is a fresh render captured on its own,
// so a 60 fps clip has 60 different frames per second however slowly the 4K render runs.
const VCLOCK = () => {
  const realNow = performance.now.bind(performance), realRaf = window.requestAnimationFrame.bind(window), q = [];
  let frozen = false, vt = 0;
  performance.now = () => frozen ? vt : realNow();
  window.requestAnimationFrame = cb => { if (frozen) { q.push(cb); return q.length; } return realRaf(t => frozen ? q.push(cb) : cb(t)); };
  // Timers and CSS animations/transitions follow the same clock: timers fire when page time passes them, and every
  // Web Animation is held paused and set to the page time elapsed since it first appeared.
  const realST = window.setTimeout.bind(window), realCT = window.clearTimeout.bind(window), timers = new Map(); let tid = 1e6;
  window.setTimeout = (fn, ms = 0, ...a) => { if (!frozen) return realST(fn, ms, ...a); const id = ++tid; timers.set(id, [vt + (+ms || 0), fn, a]); return id; };
  window.clearTimeout = id => { if (!timers.delete(id)) realCT(id); };
  const anims = () => { for (const an of document.getAnimations()) { if (!an.__v) { an.__v = [an.currentTime || 0, vt]; an.pause(); } an.currentTime = an.__v[0] + vt - an.__v[1]; } };
  window.__freeze = () => { vt = realNow(); frozen = true; anims(); };
  window.__step = ms => {
    vt += ms;
    for (const [id, [due, fn, a]] of [...timers].sort((x, y) => x[1][0] - y[1][0])) if (due <= vt) { timers.delete(id); try { typeof fn === 'function' ? fn(...a) : eval(fn); } catch (e) { console.error(e); } }
    for (const cb of q.splice(0)) try { cb(vt); } catch (e) { console.error(e); }
    anims();
  };
};
// No radial speed blur in the final grade (the snow itself stays sharp); __noGlare also drops the low-sun glow.
const NO_BLUR = () => {
  if (window.__noBlur) return; window.__noBlur = 1;
  const R = __sv.renderer, orig = R.render.bind(R);
  R.render = function (scene, cam) { const m = scene.children.length === 1 && scene.children[0].material; if (m && m.uniforms && m.uniforms.speed) { m.uniforms.speed.value = 0; if (window.__noGlare) m.uniforms.sunGlow.value = 0; } return orig(scene, cam); };
};
// Side-on look at one trail from `from` to `to` m: a long lens 2.4 km away (near-orthographic, so every trail gets the same
// metres per pixel), aimed perpendicular to the chord. Its height never changes; it only slides sideways with the lead
// skier, so how far the skier sinks on screen is how far the trail drops (tilted 10° down so the near snow can't hide it;
// both trails share that factor). Trees and other instanced props between the lens and the trail are clipped away; the
// ground itself is untouched. Overlay: a dashed line at the
// start height, markers at both ends, and the lead skier's distance and drop from the start.
const SIDE_CAM = async ({ key, from, to }) => {
  const THREE = await import('/node_modules/three/build/three.module.js');
  const R = __sv.renderer, C = __sv.camera, S = __sv.scene, orig = R.render.bind(R), V = C.position.constructor;
  const a = __sv.sample(key, from), b = __sv.sample(key, to);
  let dx = b.x - a.x, dz = b.z - a.z; const n = Math.hypot(dx, dz); dx /= n; dz /= n;
  const vx = dz, vz = -dx;   // view direction; screen right is the downhill chord
  let near = 0; for (let s = from - 30; s <= to + 30; s += 2) { const q = __sv.sample(key, s); near = Math.min(near, (q.x - a.x) * vx + (q.z - a.z) * vz); }
  const D = 2400, HM = 50, TILT = 10 * Math.PI / 180, fov = 2 * Math.atan(HM / 2 / D) * 180 / Math.PI, cy = a.y - .35 * HM;
  const P = new V(), T = new V(), sp = new V(), sq = C.quaternion.clone();
  const K = C.clone(); K.fov = fov; K.near = D - 300; K.far = D + 900; K.aspect = innerWidth / innerHeight; K.updateProjectionMatrix();
  const aim = t => { const mx = a.x + dx * t, mz = a.z + dz * t; P.set(mx - vx * D * Math.cos(TILT), cy + D * Math.sin(TILT), mz - vz * D * Math.cos(TILT)); T.set(mx, cy, mz); K.position.copy(P); K.lookAt(T); K.updateMatrixWorld(true); };
  aim(0);
  const sky = S.fog ? S.fog.color.clone().setRGB(.80, .76, .82) : null;   // where a near hill is clipped open, show snow-toned haze rather than a hole
  const cut = [new THREE.Plane(new THREE.Vector3(vx, 0, vz), -(a.x * vx + a.z * vz + near - 8))];   // keeps what lies beyond the trail's near edge
  R.localClippingEnabled = true;
  S.traverse(o => { if (o.isInstancedMesh) for (const m of [].concat(o.material)) { m.clippingPlanes = cut; m.needsUpdate = true; } });
  R.render = function (scene, cam) {
    if (cam !== C) return orig(scene, cam);
    sp.copy(C.position); sq.copy(C.quaternion);
    const keep = { fov: C.fov, near: C.near, far: C.far, fog: scene.fog, bg: scene.background }, hidden = [];
    for (const o of scene.children) if (o.visible && ((o.isGroup && o.position.distanceTo(sp) < 5) || (o.isMesh && o.renderOrder === 1 && !o.frustumCulled))) { o.visible = false; hidden.push(o); }   // first-person gear; lead grooves (they flash red side-on)
    C.position.copy(P); C.quaternion.copy(K.quaternion); C.fov = fov; C.near = K.near; C.far = K.far; C.updateProjectionMatrix(); C.updateMatrixWorld(true);
    scene.fog = null; if (sky) scene.background = sky;
    try { return orig(scene, cam); }
    finally { C.position.copy(sp); C.quaternion.copy(sq); C.fov = keep.fov; C.near = keep.near; C.far = keep.far; C.updateProjectionMatrix(); C.updateMatrixWorld(true); scene.fog = keep.fog; scene.background = keep.bg; hidden.forEach(o => o.visible = true); }
  };
  const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;pointer-events:none';
  cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; document.body.append(cv);
  const g = cv.getContext('2d'), px = (x, y, z) => { const v = new V(x, y, z).project(K); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  window.__sideDraw = at => {
    const here = __sv.sample(key, at), drop = a.elevation_m - here.elevation_m, r = devicePixelRatio;
    aim((here.x - a.x) * dx + (here.z - a.z) * dz);
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, innerWidth, innerHeight);
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 6;
    const [, y0] = px(a.x, a.y, a.z);
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 2.5; g.setLineDash([14, 10]); g.beginPath(); g.moveTo(0, y0); g.lineTo(innerWidth, y0); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#fff'; g.font = '500 20px -apple-system,"PingFang SC",sans-serif'; g.fillText('起点高度（' + from + ' m 处）', 28, y0 - 12);
    for (const [s, q] of [[from, a], [to, b]]) {
      const [x1, y1] = px(q.x, q.y, q.z), [, y2] = px(q.x, q.y + 5, q.z);
      if (x1 < -60 || x1 > innerWidth + 60) continue;
      g.strokeStyle = '#ff5a36'; g.lineWidth = 4; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1, y2); g.stroke();
      g.fillStyle = '#ff5a36'; g.beginPath(); g.arc(x1, y2, 6, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 22px -apple-system,"PingFang SC",sans-serif'; g.fillText(s + ' m', x1, y2 - 16); g.textAlign = 'left';
    }
    { const [lx, ly] = px(here.x, here.y + 3.2, here.z); g.fillStyle = '#ff5a36'; g.beginPath(); g.moveTo(lx - 11, ly - 16); g.lineTo(lx + 11, ly - 16); g.lineTo(lx, ly); g.closePath(); g.fill(); }   // marks the lead skier
    g.fillStyle = '#fff'; g.textAlign = 'right'; g.font = '500 22px -apple-system,"PingFang SC",sans-serif'; g.fillText('里程 ' + Math.round(at) + ' m', innerWidth - 40, 56);
    g.font = '700 34px -apple-system,"PingFang SC",sans-serif'; g.fillText('比起点降 ' + drop.toFixed(1) + ' m', innerWidth - 40, 100); g.textAlign = 'left';
  };
};
// Close bullet time (11c). The site's own bullet time (B) does the slowing; only the lens differs: from 0.8 s it pushes in to
// ~3 m off the lead skier, drifts while the snow hangs, swings round to the front, then pulls out as speed comes back.
// A recorder-side layer of larger snow grains rides along (spray thrown off the skis just before, ice dust in the air);
// it runs on the site's own slow-down curve, so the grains hang during the slow part and drop when speed returns.
const BULLET_CAM = async () => {
  const THREE = await import('/node_modules/three/build/three.module.js');
  const R = __sv.renderer, C = __sv.camera, S = __sv.scene, orig = R.render.bind(R);
  const sm = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const leadS = () => { const st = __sv.state(); return st.s + 13 + 1.5 * Math.sin(st.runT * .45); };
  let lead = null;
  const findLead = () => {
    const q = __sv.sample('e1', leadS()); let best = 1e9;
    for (const o of S.children) if (o.isGroup && o.visible) { const d = Math.hypot(o.position.x - q.x, o.position.z - q.z); if (d < 16 && o.position.distanceTo(C.position) > 6 && d < best) { best = d; lead = o; } }
  };
  // Grains: own Points, same soft round sprite and warm tint as the site's spray, larger on screen.
  const N = 5200, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), al = new Float32Array(N), sz = new Float32Array(N), live = new Uint8Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('alpha', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('sz', new THREE.BufferAttribute(sz, 1));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { scale: { value: innerHeight * devicePixelRatio }, tint: { value: new THREE.Color(2.0, 1.92, 1.78) } },
    vertexShader: 'attribute float alpha;attribute float sz;varying float a;uniform float scale;void main(){a=alpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(scale*sz/-mv.z,1.5,34.);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float a;uniform vec3 tint;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;vec3 c=mix(vec3(.5,.56,.7),tint,smoothstep(.36,.05,r));gl_FragColor=vec4(c,a*smoothstep(.5,.34,r));}' });   // bright core, cool grey rim: reads on sky and snow alike
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 8; S.add(pts);
  let next = 0, lastT = 0;
  const emit = (x, y, z, vx, vy, vz, size) => { const i = next; next = (next + 1) % N; pos.set([x, y, z], i * 3); vel.set([vx, vy, vz], i * 3); sz[i] = size; live[i] = 1; al[i] = 0; };
  const P = new THREE.Vector3(), T = new THREE.Vector3(), F = new THREE.Vector3(), sp = new THREE.Vector3(), sq = new THREE.Quaternion();
  const cfg = window.__bc = { t: 0, side: 1, R0: 2.5 };
  const kAt = t => { const T = t - .8, e = sm; return T < 0 ? 1 : T < .45 ? 1 + (.03 - 1) * e(T / .45) : T < 3.75 ? .03 : .03 + (1 - .03) * e((T - 3.75) / .6); };
  window.__bcStep = t => {
    cfg.t = t; if (!lead) findLead(); if (!lead) return;
    const rdt = Math.max(0, t - lastT), dt = rdt * kAt(t); lastT = t;   // motion runs on the slowed clock, fading in on the real one
    const L = lead.position, s = leadS(), a = __sv.sample('e1', s), b = __sv.sample('e1', s + 2);
    let hx = b.x - a.x, hz = b.z - a.z; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    // spray off the skis while carving into the slow-down; ice dust hanging round the skier, sown once
    if (t >= .55 && t < 1.25) for (let j = 0; j < 30; j++) { const side = Math.random() < .5 ? -1 : 1, v = 12 * rnd(.15, .5), th = rnd(1.2, 4.2);
      emit(L.x + rnd(-.35, .35), L.y + .1, L.z + rnd(-.35, .35), hx * v + hz * th * side, rnd(1.2, 3.6), hz * v - hx * th * side, rnd(.009, .022)); }
    if (t >= .8 && !cfg.dust) { cfg.dust = 1; for (let j = 0; j < 1300; j++) { const r = 4.8 * Math.sqrt(Math.random()), q = rnd(0, 6.283), x = L.x + r * Math.cos(q), z = L.z + r * Math.sin(q);
      emit(x, __sv.heightAt(x, z) + rnd(.2, 2.8), z, rnd(-.3, .3), rnd(-1.2, -.5), rnd(-.3, .3), rnd(.006, .016)); } }
    for (let i = 0; i < N; i++) { if (!live[i]) continue; const o = i * 3;
      vel[o + 1] -= (vel[o + 1] > -1.3 ? 7.5 : 0) * dt; const dr = Math.exp(-dt * 1.4); vel[o] *= dr; vel[o + 2] *= dr;
      pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt;
      const g = __sv.heightAt(pos[o], pos[o + 2]); if (pos[o + 1] <= g + .02) { pos[o + 1] = g + .02; vel[o] = vel[o + 1] = vel[o + 2] = 0; al[i] = Math.max(0, al[i] - dt * 2.5); if (al[i] <= 0) live[i] = 0; }
      else al[i] = Math.min(.95, al[i] + rdt * 8); }
    geo.attributes.position.needsUpdate = true; geo.attributes.alpha.needsUpdate = true; geo.attributes.sz.needsUpdate = true;
  };
  R.render = function (scene, cam) {
    if (cam !== C || !lead) return orig(scene, cam);
    const t = cfg.t, w = sm((t - .8) / .8);
    if (w <= 0) return orig(scene, cam);
    sp.copy(C.position); sq.copy(C.quaternion); C.getWorldDirection(F);
    const L = lead.position, s0 = leadS(), h0 = __sv.sample('e1', s0 - 2), h1 = __sv.sample('e1', s0 + 2), phi0 = Math.atan2(h0.z - h1.z, h0.x - h1.x);   // directly behind the lead
    const ang = cfg.side * (THREE.MathUtils.degToRad(25) * sm((t - .8) / 1.8) + THREE.MathUtils.degToRad(155) * sm((t - 2.6) / 1.9));
    const out = sm((t - 4.55) / 1.95), r = cfg.R0 + 9 * out, phi = phi0 + ang;
    P.set(L.x + Math.cos(phi) * r, 0, L.z + Math.sin(phi) * r); P.y = Math.max(L.y + .7 + 2.9 * out, __sv.heightAt(P.x, P.z) + .8);
    P.lerpVectors(sp, P, w);
    T.set(L.x, L.y + 1.0 - .2 * out, L.z); const fp = sp.clone().addScaledVector(F, 13); T.lerpVectors(fp, T, w);
    const hidden = [];
    for (const o of scene.children) if (o.visible && o !== lead && ((o.isGroup && o.position.distanceTo(sp) < 5) || (o.isLineSegments && o.renderOrder === 6))) { o.visible = false; hidden.push(o); }   // first-person gear, speed streaks
    C.position.copy(P); C.lookAt(T); C.updateMatrixWorld(true);
    try { return orig(scene, cam); }
    finally { C.position.copy(sp); C.quaternion.copy(sq); C.updateMatrixWorld(true); hidden.forEach(o => o.visible = true); }
  };
};
// Puts the lead skier (it runs about 13 m ahead of the eye) at distance `at`, with the run paused.
const LEAD_AT = at => { const st = __sv.state(); __sv.setS(at - 13 - 1.5 * Math.sin(st.runT * .45)); __sideDraw(at); };

// [编号_名字, 准备（不录）, 动作（录）, 选项]
const SHOTS = [
  ['01_开场_暗色雪岛被光扫亮', null, async p => {
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' }); await until(p, homeReady); await sleep(3800);
  }, { fromNav: true }],
  ['02_手里转雪岛_换目的地', async p => { await p.goto(base + '/', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(2500); }, async p => {
    await p.mouse.move(1180, 380, { steps: 20 }); await sleep(300);
    await p.mouse.move(1500, 300, { steps: 26 }); await p.mouse.move(1250, 560, { steps: 26 }); await sleep(300);
    await click(p, '#nextPlace'); await sleep(2000); await click(p, '#prevPlace'); await sleep(1900);
  }],
  ['03_目的地转盘_457家', async p => { await p.goto(base + '/', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(2000); }, async p => {
    await click(p, '#openIndex'); await p.waitForSelector('#indexDial', { visible: true }); await sleep(1500);
    const d = await (await p.$('#indexDial')).boundingBox();
    for (const [u, v] of [[.75, .25], [.85, .55], [.5, .85]]) await p.mouse.move(d.x + d.width * u, d.y + d.height * v, { steps: 18 });
    const cx = d.x + d.width / 2, cy = d.y + d.height * 192 / 400, R = d.width * .4;
    await p.mouse.move(cx + R * Math.cos(-.5), cy + R * Math.sin(-.5), { steps: 8 }); await p.mouse.down();
    for (let i = 1; i <= 16; i++) { const a = -.5 + i * .08; await p.mouse.move(cx + R * Math.cos(a), cy + R * Math.sin(a)); await sleep(16); }
    await p.mouse.up(); await sleep(2200);
  }],
  ['04_一镜到底_从雪岛扎进雪道', async p => { await p.goto(base + '/?take=1', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(2500); }, async p => {
    await sleep(600); await click(p, '#venueAction');
    await until(p, () => location.pathname === '/validate.html');
    await until(p, () => document.body.classList.contains('relief-skiing')); await sleep(6000);
  }, { after: async p => { await p.goto(base + '/?take=0', { waitUntil: 'domcontentloaded' }); } }],
  ['05_黄昏选道_翻牌换道_山体转向', selection, async p => {
    await sleep(1000); await click(p, '#reliefChoices [data-route="f2"]'); await sleep(2600);
    await click(p, '#reliefChoices [data-route="e1"]'); await sleep(2600);
  }],
  ['06_坡度热力_整座山变色', selection, async p => { await sleep(600); await click(p, '#reliefHeat'); await sleep(4200); }],
  ['07_索道站点亮雪道', selection, async p => {
    await sleep(500); await p.evaluate(() => [...document.querySelectorAll('.station-tag')].find(e => e.textContent.includes('白虎')).click()); await sleep(4200);
  }],
  ['08_低空飞行_贴着雪道压弯', selection, async p => {
    await sleep(400); await click(p, '#reliefDrone');
    await until(p, () => !document.getElementById('droneHud').hidden); await until(p, () => document.getElementById('droneHud').hidden, 60000); await sleep(900);
  }],
  ['09_起飞俯冲_落到雪面大字', p => selection(p), async p => {
    await sleep(500); await click(p, '#reliefGo'); await until(p, skiing); await sleep(4500);
  }],
  ['09t_从上面看下一个弯', async p => {
    await standOn(p, 345); await sleep(3000); await click(p, '#playBtn'); await sleep(1200);
    await p.addStyleTag({ content: '#restoreView{display:none!important}' }); await click(p, '#immerse');
    await p.evaluate(TOP_CAM); await sleep(1500);
  }, null, { stepped: { secs: 5.6, frame: (p, i) => i ? null : p.evaluate(() => Object.assign(window.__topCfg, { push: .1, dur: 5.6, t0: performance.now() })) } }],
  ['10d_低头看脚下', async p => {
    await standOn(p, 430); await p.addStyleTag({ content: '#restoreView{display:none!important}' }); await click(p, '#immerse');
    await p.evaluate(NO_BLUR); await sleep(3500);
  }, null, { stepped: { secs: 3.5, frame: (p, i, t) => p.evaluate(t => {
    const k = Math.min(1, Math.max(0, (t - .5) / 1)), e = k * k * (3 - 2 * k); __sv.snowLayer().setLook(0, -1.75 * e);   // forward 0.5 s, look down over 1 s, hold
  }, t) } }],
  ...['f2', 'e1'].map(key => [key === 'f2' ? '22a_小绅士120米' : '22b_白虎120米', async p => {
    await standOn(p, 270, key); await until(p, () => __sv.state().s > 290); await click(p, '#playBtn'); await sleep(800);   // land early so the painted trail name has faded before 320 m
    await p.addStyleTag({ content: '#restoreView{display:none!important}' }); await click(p, '#immerse');
    await p.evaluate(() => { window.__noGlare = 1; }); await p.evaluate(NO_BLUR); await p.evaluate(SIDE_CAM, { key, from: 320, to: 440 }); await p.evaluate(LEAD_AT, 320); await sleep(2500);
  }, null, { stepped: { secs: 5, frames: 301, frame: (p, i) => p.evaluate(LEAD_AT, 320 + 120 * i / 300) } }]),
  // Featured row, one destination after another: 0.6 s each, back to 长白山 for 1.5 s. Every change is the rail's own click.
  ['25_精选雪场_连换', async p => { await p.goto(base + '/', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(2500); }, null, { stepped: { secs: 5.6, realAudio: true, frame: (p, i) => {
    const k = ['万龙', '可可托海', '北大湖', '亚布力', '松花湖', '太舞', '长白山'].findIndex((_, j) => i === Math.round((.5 + .6 * j) * FPS));
    return k < 0 ? null : p.evaluate(nm => [...document.querySelectorAll('#placesRail .place-ticket')].find(b => b.querySelector('b').textContent === nm).click(), ['万龙', '可可托海', '北大湖', '亚布力', '松花湖', '太舞', '长白山'][k]);
  } } }],
  ['11c_子弹时间_近景', async p => {
    await standOn(p, 290); await p.addStyleTag({ content: '#restoreView{display:none!important}' }); await click(p, '#immerse');
    await p.evaluate(NO_BLUR); await p.evaluate(BULLET_CAM);
    await until(p, () => { const st = __sv.state(); return st.s + 13 + 1.3 * st.playbackMetersPerSecond * st.speed >= 336; }, 60000);   // the lead is at a carve's apex when time slows
  }, null, { stepped: { secs: 6.5, realAudio: true, frame: async (p, i, t) => {
    if (i === Math.round(.8 * FPS)) await p.keyboard.press('KeyB');
    await p.evaluate(t => __bcStep(t), t);
  } } }],
  // Last second on the carpet, then the site's own turn at the top played 3× (its 1.8 s ease in 0.6 s),
  // then 3.4 s held on the practice slope. Practice panel and top bar hidden.
  ['23b_练习区_到顶回看', async p => {
    await p.goto(base + '/validate.html?style=real&practice=1', { waitUntil: 'load' }); await p.waitForSelector('#rideBtn', { visible: true, timeout: 90000 }); await sleep(3000);
    await p.addStyleTag({ content: '#phud,.vtop{display:none!important}' }); await click(p, '#rideBtn');
    await until(p, () => __sv.state().practice.t >= .87, 30000);
  }, null, { stepped: { secs: 5, realAudio: true, frame: (p, i) => i ? p.evaluate(() => { const pr = __sv.state().practice; return pr.phase === 'top' && pr.t >= 1 && (window.__topN = (window.__topN || 0) + 1) <= 36 ? 3000 / 60 : undefined; }) : null } }],
  // The run card from the moment it appears, 5 s, drawn 1.5× larger (≈60% of the frame width; 15 shows it at 40%).
  ['15b_成绩单_近景', async p => {
    await standOn(p, 780); await p.addStyleTag({ content: '.run-card{transform:translate(-50%,-50%) scale(1.5)!important}' });
    await until(p, () => !document.getElementById('runCard').hidden, 60000);
  }, null, { stepped: { secs: 5, warm: 1, realAudio: true } }],
  ['10_第一人称逆光_跟着领滑者', async p => { await standOn(p, 420); await sleep(4000); }, async p => { await sleep(10000); }],
  ['11_子弹时间_绕到领滑者正面', async p => { await standOn(p, 300); await sleep(4200); }, async p => {
    await sleep(1200); await p.keyboard.press('KeyB'); await sleep(5600);
  }],
  ['12_坡度实感_这条道有多陡', async p => { await standOn(p, 280); await sleep(3800); }, async p => {
    await sleep(800); await p.keyboard.press('KeyG'); await sleep(6800); await p.keyboard.press('KeyG'); await sleep(3200);
  }],
  ['13_手机倾斜转弯_屏幕画面', async p => { await standOn(p, 330); await sleep(3500); await click(p, '#tiltSteer'); }, async p => {
    // Phone held in landscape, tilted left and right (gamma, degrees), like steering a wheel.
    const t0 = Date.now();
    while (Date.now() - t0 < 9000) {
      const t = (Date.now() - t0) / 1000, g = 26 * Math.sin(t * 1.5) * Math.min(1, t / .8);
      await p.evaluate(v => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma: v })), g); await sleep(33);
    }
  }, { view: { ...VIEW, hasTouch: true } }],
  ['14_侧面看坡', async p => { await standOn(p, 360); await sleep(3200); await click(p, '#playBtn'); await sleep(600); }, async p => {
    await sleep(500); await click(p, '#sideView'); await sleep(4300); await click(p, '#slopeAnchor'); await sleep(3000);
  }],
  ['15_滑到底_转身回望_成绩单', async p => { await standOn(p, 780); }, async p => {
    await until(p, () => !document.getElementById('runCard').hidden, 60000); await sleep(4200);
  }],
  ['16_全山晚霞_缓慢环绕', orbit, async p => { await drag(p, 1300, 600, -520, 30, 9000); await sleep(800); }],
  ['17_一天的光_日出到黄昏', orbit, async p => { await sleep(400); await click(p, '#dayBtn'); await sleep(7800); }],
  ['18_夜场_灯光亮起', orbit, async p => { await sleep(400); await click(p, '#nightBtn'); await sleep(2600); await drag(p, 1300, 600, -300, 0, 4500); await sleep(600); }],
  ['03b_目的地索引_名单到长白山万达', async p => { await p.goto(base + '/', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(2000); }, async p => {
    await tap(p, '#openIndex'); await p.waitForSelector('#indexDial', { visible: true }); await sleep(1800);
    const d = await (await p.$('#indexDial')).boundingBox();
    for (const [u, v] of [[.3, .3], [.72, .35], [.62, .75], [.3, .68]]) { await p.mouse.move(d.x + d.width * u, d.y + d.height * v, { steps: 22 }); await sleep(250); }
    const rows = await p.$$('#searchResults > *');
    for (const r of rows.slice(0, 5)) { const b = await r.boundingBox(); if (b) { await p.mouse.move(b.x + b.width * .4, b.y + b.height / 2, { steps: 12 }); await sleep(260); } }
    const f = await (await p.$('#indexChangbai')).boundingBox(); await p.mouse.move(f.x + f.width / 2, f.y + f.height / 2, { steps: 24 }); await sleep(2200);
  }, { cursor: true }],
  ['19_东北107_点进长白山万达', async p => { await p.goto(base + '/', { waitUntil: 'networkidle0' }); await until(p, homeReady); await sleep(2000); }, async p => {
    await tap(p, '#toCollection'); await sleep(2200);
    await tap(p, '#regionsRail [data-region="东北"]'); await sleep(2600);
    await tap(p, '#venueAction'); await sleep(1600);
  }, { cursor: true }],
  ['20_成绩单_回到选道_返回全景', async p => { await standOn(p, 780); await until(p, () => !document.getElementById('runCard').hidden, 60000); await sleep(2500); }, async p => {
    await tap(p, '#rcPick'); await sleep(2600);
    await tap(p, '#reliefBack'); await sleep(3200);
  }, { cursor: true }],
  ['21_同一位置_切换白模', async p => { await standOn(p, 380); await sleep(1500); await click(p, '#playBtn'); await sleep(400); await click(p, '#skiTools'); await sleep(500); await click(p, '#styleBtn'); await sleep(2500); }, async p => {
    // White model held long enough for the line about building it; then snow, and one more round trip for rhythm.
    await sleep(6800); await tap(p, '#styleBtn'); await sleep(4200); await tap(p, '#styleBtn'); await sleep(1800); await tap(p, '#styleBtn'); await sleep(2600);
  }, { cursor: true }],
  ['22_同段比坡_小绅士对白虎120米', async p => { await p.goto(base + '/validate.html?style=real&duo=1', { waitUntil: 'load' }); await p.waitForSelector('#pairPlay', { visible: true, timeout: 90000 }); await sleep(3500); }, async p => {
    await sleep(600); await click(p, '#pairPlay');
    await until(p, () => /再滑一次/.test(document.getElementById('pairPlay').textContent), 40000); await sleep(800);
    await click(p, '#pairShowDrops'); await sleep(3500);
  }],
  ['23_练习区_乘魔毯到顶回看', async p => { await p.goto(base + '/validate.html?style=real&practice=1', { waitUntil: 'load' }); await p.waitForSelector('#rideBtn', { visible: true, timeout: 90000 }); await sleep(3000); }, async p => {
    await sleep(500); await click(p, '#rideBtn'); await sleep(15000);
  }],
  ['24_小绅士第一人称', async p => { await standOn(p, 250, 'f2'); await sleep(3500); }, async p => { await sleep(10000); }],
  ['06i_坡度热力_交互版', selection, async p => { await sleep(400); await tap(p, '#reliefHeat'); await sleep(4200); }, { cursor: true }],
  ['07i_索道站点亮雪道_交互版', selection, async p => { await sleep(400); await tap(p, STATION); await sleep(4200); }, { cursor: true }],
  ['08i_低空飞行_交互版', selection, async p => {
    await sleep(300); await tap(p, '#reliefDrone');
    await until(p, () => !document.getElementById('droneHud').hidden); await until(p, () => document.getElementById('droneHud').hidden, 60000); await sleep(900);
  }, { cursor: true }],
  ['11i_子弹时间_交互版', async p => { await standOn(p, 290); await sleep(3600); }, async p => { await sleep(600); await tap(p, '#bulletBtn'); await sleep(5600); }, { cursor: true }],
  ['12i_坡度实感_交互版', async p => { await standOn(p, 272); await sleep(3400); }, async p => {
    await sleep(500); await tap(p, '#gaugeBtn'); await sleep(6800); await tap(p, '#gaugeGo').catch(() => p.keyboard.press('KeyG')); await sleep(3000);
  }, { cursor: true }],
  ['17i_一天的光_交互版', orbit, async p => { await sleep(300); await tap(p, '#dayBtn'); await sleep(7800); }, { cursor: true }],
  ['18i_夜场_交互版', orbit, async p => { await sleep(300); await tap(p, '#nightBtn'); await sleep(2600); await drag(p, 1300, 600, -300, 0, 4500); await sleep(600); }, { cursor: true }],
];

async function record(browser, [name, setup, action, opt = {}]) {
  const page = await browser.newPage(); await page.setViewport(opt.view || VIEW);
  await page.evaluateOnNewDocument(css => {
    // 4K: the site's recording mode renders every 3D canvas at 2× or more.
    try { if (devicePixelRatio > 1) sessionStorage.setItem('skivista:rec', '1'); else sessionStorage.removeItem('skivista:rec'); } catch {}
    addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); });
  }, opt.cursor ? CURSOR : CLEAN);
  // Sound: chunks per page (a one-take crosses pages), each with its start time.
  const audio = new Map();
  await page.exposeFunction('__reelAudio', (seg, t0, n, b64) => {
    const a = audio.get(seg) || { t0, parts: [] }; a.t0 = a.t0 || t0; a.parts[n] = Buffer.from(b64, 'base64'); audio.set(seg, a);
  });
  await page.evaluateOnNewDocument(AUDIO_TAP);
  if (opt.stepped) await page.evaluateOnNewDocument(VCLOCK);
  // The site starts its audio on the first real gesture; a Shift press after every load counts as one.
  const wake = () => page.keyboard.press('Shift').catch(() => {});
  page.on('load', wake);
  await page.goto('about:blank'); await page.mouse.move(1919, 1079);
  if (setup) await setup(page);
  await page.mouse.move(...(opt.cursor ? [1460, 720] : [1919, 1079]));
  if (opt.stepped) return stepped(page, name, { ...opt, browser: page.browser(), setup }, audio);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skivista-reel-')), frames = [];
  let keepFrom = 0, navs = 0;
  const cdp = await page.createCDPSession();
  cdp.on('Page.screencastFrame', f => {
    const file = path.join(dir, String(frames.length).padStart(5, '0') + '.jpg');
    fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push([file, f.metadata.timestamp]);
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  const cast = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 }).catch(() => {});
  const onNav = fr => { if (fr === page.mainFrame()) { if (!navs++ && opt.fromNav) keepFrom = frames.length; cast(); } };
  page.on('framenavigated', onNav);
  await cast();
  try { await action(page); }
  finally { page.off('framenavigated', onNav); await cdp.send('Page.stopScreencast').catch(() => {}); await sleep(200); }
  frames.splice(0, keepFrom);
  if (frames.length < 10) throw new Error('帧数过少');
  const list = path.join(dir, 'list.txt'), lines = [];
  frames.forEach(([file, t], i) => { const next = frames[i + 1]?.[1] ?? t + .2; lines.push(`file '${file}'`, `duration ${Math.max(.001, next - t).toFixed(4)}`); });
  lines.push(`file '${frames.at(-1)[0]}'`); fs.writeFileSync(list, lines.join('\n'));
  const video = path.join(out, name + '.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
    '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-movflags', '+faststart', video]);
  const secs = frames.at(-1)[1] - frames[0][1];
  await sleep(300);   // last audio chunks
  const sound = mux(video, dir, audio, frames[0][1], secs, name);
  console.log(`✓ ${name}  ${secs.toFixed(1)} 秒 · ${frames.length} 帧（约 ${Math.round(frames.length / secs)} fps）${sound}`);
  if (opt.after) await opt.after(page).catch(() => {});
  await page.close(); fs.rmSync(dir, { recursive: true, force: true });
}

// Steps page time by exactly 1/FPS, renders, captures that frame, repeats; sound is the page's live audio from the first frame on.
async function stepped(page, name, opt, audio) {
  let start;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skivista-step-')), cdp = await page.createCDPSession();
  const n = opt.stepped.frames || Math.round(opt.stepped.secs * FPS);
  await page.evaluate(() => __freeze());
  const ms = v => typeof v === 'number' ? v : 1000 / FPS;   // a frame hook may return how much page time this frame covers
  for (let i = 0; i < (opt.stepped.warm ?? 30); i++) { const v = await opt.stepped.frame?.(page, 0, 0); await page.evaluate(ms => __step(ms), ms(v)); }   // settle half a second first
  start = Date.now() / 1000;
  for (let i = 0; i < n; i++) {
    const v = await opt.stepped.frame?.(page, i, i / FPS);
    await page.evaluate(ms => __step(ms), ms(v));
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 94 });
    fs.writeFileSync(path.join(dir, String(i).padStart(5, '0') + '.jpg'), Buffer.from(data, 'base64'));
  }
  const video = path.join(out, name + '.mp4'), secs = n / FPS;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', path.join(dir, '%05d.jpg'),
    '-vf', `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
    '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-r', String(FPS), '-movflags', '+faststart', video]);
  await sleep(300);
  await page.close();
  // Rendering frame by frame is slower than real time, so sounds the page plays would be stretched; with realAudio the
  // same shot is played once more in real time, frame hooks on the wall clock, and only that pass's sound is kept.
  if (opt.stepped.realAudio) ({ audio, start } = await realPass(opt, secs));
  const sound = mux(video, dir, audio, start, secs, name);
  console.log(`✓ ${name}  ${secs.toFixed(2)} 秒 · ${n} 帧逐帧渲染（${FPS} fps）${sound}`);
  fs.rmSync(dir, { recursive: true, force: true });
}
async function realPass(opt, secs) {
  const page = await opt.browser.newPage(); await page.setViewport({ ...(opt.view || VIEW), deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(css => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }), CLEAN);
  const audio = new Map();
  await page.exposeFunction('__reelAudio', (seg, t0, n, b64) => { const a = audio.get(seg) || { t0, parts: [] }; a.t0 = a.t0 || t0; a.parts[n] = Buffer.from(b64, 'base64'); audio.set(seg, a); });
  await page.evaluateOnNewDocument(AUDIO_TAP);
  page.on('load', () => page.keyboard.press('Shift').catch(() => {}));
  await page.goto('about:blank'); await page.mouse.move(1919, 1079);
  await opt.setup(page); await sleep((opt.stepped.warm ?? 30) * 1000 / FPS);   // same lead-in as the stepped take
  const start = Date.now() / 1000, n = Math.round(secs * FPS); let done = -1;
  while (done < n - 1) {
    const now = Math.min(n - 1, Math.floor((Date.now() / 1000 - start) * FPS));
    for (let i = done + 1; i <= now; i++) await opt.stepped.frame?.(page, i, i / FPS);
    done = now; await sleep(4);
  }
  await sleep(500); await page.close();
  return { audio, start };
}

// Lay each page's audio at its offset from the first video frame, mix, and add it to the mp4.
function mux(video, dir, audio, videoStart, secs, name) {
  const segs = [...audio.values()].filter(a => a.parts.length && a.t0);
  if (!segs.length) return ' · 无声音（页面没有发出声音）';
  const inputs = [], chains = [], labels = [];
  segs.forEach((a, i) => {
    const file = path.join(dir, `a${i}.webm`); fs.writeFileSync(file, Buffer.concat(a.parts.filter(Boolean)));
    inputs.push('-i', file);
    const off = a.t0 / 1000 - videoStart;
    chains.push(off >= 0 ? `[${i + 1}:a]adelay=${Math.round(off * 1000)}:all=1[s${i}]` : `[${i + 1}:a]atrim=start=${(-off).toFixed(3)},asetpts=PTS-STARTPTS[s${i}]`);
    labels.push(`[s${i}]`);
  });
  const mix = `${chains.join(';')};${labels.join('')}amix=inputs=${labels.length}:normalize=0:duration=longest,apad,atrim=0:${(secs + .2).toFixed(3)}[a]`;
  const tmp = video.replace(/\.mp4$/, '.tmp.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', video, ...inputs, '-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', tmp]);
  fs.renameSync(tmp, video);
  const sfxDir = path.join(out, '音效'); fs.mkdirSync(sfxDir, { recursive: true });
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', video, '-vn', '-c:a', 'copy', path.join(sfxDir, name + '.m4a')]);
  return ' · 有声音';
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await pp.launch({
    executablePath: chrome, headless: true,
    userDataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'skivista-chrome-')),
    args: ['--ignore-gpu-blocklist', '--hide-scrollbars', '--disable-features=Prerender2', '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
  });
  try {
    for (const shot of SHOTS.filter(([n]) => !pick.length || pick.some(k => n.startsWith(k)))) {
      try { await record(browser, shot); } catch (e) { console.warn('✗', shot[0], e.message.split('\n')[0]); }
    }
  } finally { await browser.close(); }
})();
