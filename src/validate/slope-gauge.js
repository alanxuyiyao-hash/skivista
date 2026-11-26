import * as THREE from 'three';

// 雪瞰 · "how steep is it really": freeze the run, swing out to a level side view of the steepest
// 30 m ahead, and draw the measured angle over the real terrain profile.
//   · the angle comes from the trail's elevation record (same basis as the HUD grade), not from the screen;
//   · the camera is level and square to the stretch with a long lens, so the slant on screen is close to true;
//   · everything nearer than ~28 m in front of the stretch is clipped by the near plane, so trees between
//     the camera and the run never block the view (the cut shows as a clean section).
const WINDOW = 30, SCAN = 150, PAD = 30, LENS = 24;
const deg = g => Math.atan(Math.max(0, g)) * 180 / Math.PI;

export function createSlopeGauge({ camera, pathPoint, heightAt, elevAt, trails, reducedMotion, sfx }) {
  const layer = document.createElement('canvas');
  layer.id = 'gaugeLayer'; layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  const live = document.createElement('p');
  live.className = 'gauge-live'; live.setAttribute('aria-live', 'polite'); document.body.append(live);
  const ctx = layer.getContext('2d');
  let view = null;
  const V = () => new THREE.Vector3();
  const mid = V(), dir = V(), side = V(), pos = V(), target = V(), tmp = V(), right = V();

  const avgDeg = tr => deg((elevAt(tr, 0) - elevAt(tr, tr.L)) / tr.L);
  function steepest(tr, s) {
    let best = { a: Math.max(0, Math.min(s, tr.L - WINDOW)), g: -1 };
    for (let a = Math.max(0, s); a <= Math.min(tr.L - WINDOW, s + SCAN); a += 2) {
      const g = (elevAt(tr, a) - elevAt(tr, a + WINDOW)) / WINDOW;
      if (g > best.g) best = { a, g };
    }
    return best;
  }
  const ground = (tr, s, out) => { pathPoint(tr, s, out); out.y = heightAt(out.x, out.z); return out; };

  function open(tr, s, lookTarget) {
    if (view) return false;
    const { a, g } = steepest(tr, s);
    const b = a + WINDOW;
    ground(tr, a + WINDOW / 2, mid);
    const pa = ground(tr, a, V()), pb = ground(tr, b, V());
    dir.subVectors(pb, pa).setY(0).normalize();
    side.set(-dir.z, 0, dir.x);
    // Downhill reads left → right.
    right.crossVectors(tmp.copy(side).negate(), new THREE.Vector3(0, 1, 0));
    if (right.dot(dir) < 0) side.negate();
    // Profile shown either side of the stretch; fit both its length and its height into a long lens.
    const s0 = Math.max(0, a - PAD), s1 = Math.min(tr.L, b + PAD), prof = [];
    let lo = Infinity, hi = -Infinity;
    for (let x = s0; x <= s1 + .01; x += 2) { const p = ground(tr, Math.min(x, tr.L), V()); prof.push(p); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
    const aspect = innerWidth / innerHeight, half = THREE.MathUtils.degToRad(LENS / 2);
    const across = (s1 - s0) / 2 + 6, tall = (hi - lo) / 2 + 9;
    const dist = Math.max(across / (Math.tan(half) * aspect), tall / Math.tan(half), 90);
    pos.copy(mid).addScaledVector(side, dist); pos.y = (hi + lo) / 2 + 1.5;
    target.set(mid.x, pos.y, mid.z);
    const others = trails.filter(t => t !== tr).map(t => ({ label: t.code + ' ' + t.name + ' 全程平均', v: avgDeg(t) }));
    view = {
      tr, a, b, g, angle: deg(g), prof, dist, t: 0, way: 1, shown: 0,
      from: camera.position.clone(), fromQ: camera.quaternion.clone(), gaze: lookTarget.clone(), fov: camera.fov, near: camera.near,
      refs: [{ label: '常见楼梯', v: 30 }, { label: tr.code + ' ' + tr.name + ' 全程平均', v: avgDeg(tr) }, ...others],
    };
    document.body.classList.add('slope-gauge');
    live.textContent = tr.name + ' 前方 ' + Math.round(a) + ' 到 ' + Math.round(b) + ' 米，坡面约 ' + Math.round(view.angle) + ' 度';
    sfx?.whoosh(1.1, .55);
    return true;
  }
  function back() { if (view && view.way > 0) { view.way = -1; sfx?.whoosh(.9, .4); } }

  function render(dt, lookTarget) {
    if (!view) return;
    const v = view;
    v.t = THREE.MathUtils.clamp(v.t + dt * v.way / (reducedMotion ? .01 : 2.2), 0, 1);
    const k = v.t * v.t * (3 - 2 * v.t);
    camera.position.lerpVectors(v.from, pos, k);
    camera.position.y += Math.sin(Math.PI * k) * 42;   // over the treetops on the way out
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 1.4);
    lookTarget.lerpVectors(v.gaze, target, k);
    camera.lookAt(lookTarget);
    camera.fov = THREE.MathUtils.lerp(v.fov, LENS, k);
    const clip = (camera.position.distanceTo(mid) - 28) * THREE.MathUtils.smoothstep(k, .12, .9);
    camera.near = Math.max(v.near, clip);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (v.t >= 1 && v.way > 0) { if (!v.shown) sfx?.scan(1.2); v.shown += dt; } else if (v.way < 0) v.shown = Math.max(0, Math.min(v.shown, .6) - dt * 3);
    draw();
    if (v.t === 0 && v.way < 0) close();
  }
  function close() {
    if (!view) return;
    camera.near = view.near; camera.fov = view.fov; camera.updateProjectionMatrix();
    view = null; ctx.clearRect(0, 0, layer.width, layer.height);
    document.body.classList.remove('slope-gauge'); live.textContent = '';
  }

  /* ---------- overlay ---------- */
  const scr = p => { tmp.copy(p).project(camera); return [(tmp.x * .5 + .5) * innerWidth, (.5 - tmp.y * .5) * innerHeight]; };
  const ease = x => 1 - Math.pow(1 - THREE.MathUtils.clamp(x, 0, 1), 3);
  function draw() {
    const d = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    if (layer.width !== Math.round(w * d) || layer.height !== Math.round(h * d)) { layer.width = Math.round(w * d); layer.height = Math.round(h * d); }
    ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, w, h);
    const v = view, r = v.shown; if (r <= 0) return;
    const fade = Math.min(1, r / .25);
    ctx.globalAlpha = fade; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // Terrain profile, drawn in from the top of the view.
    const pts = v.prof.map(scr), upto = Math.max(2, Math.floor(pts.length * ease(r / .7)));
    ctx.shadowColor = 'rgba(8,12,24,.55)'; ctx.shadowBlur = 10;
    ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineWidth = 3;
    ctx.beginPath(); pts.slice(0, upto).forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
    // The measured stretch.
    const A = scr(ground(v.tr, v.a, V())), B = scr(ground(v.tr, v.b, V()));
    const seg = ease((r - .45) / .5);
    if (seg > 0) {
      ctx.strokeStyle = '#ff6a3a'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(A[0] + (B[0] - A[0]) * seg, A[1] + (B[1] - A[1]) * seg); ctx.stroke();
      for (const P of [A, B]) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(P[0], P[1], 5, 0, 7); ctx.fill(); }
    }
    ctx.shadowBlur = 0;
    // Level reference, arc and the number.
    const lv = ease((r - .8) / .5);
    if (lv > 0) {
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]) * 1.25;
      ctx.setLineDash([9, 8]); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(A[0] + len * lv, A[1]); ctx.stroke(); ctx.setLineDash([]);
      const screenAng = Math.atan2(B[1] - A[1], B[0] - A[0]), rad = Math.min(120, len * .45);
      ctx.strokeStyle = '#ffd2a8'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(A[0], A[1], rad, 0, screenAng * lv); ctx.stroke();
      const shown = Math.round(v.angle * ease((r - .8) / .9));
      const nx = A[0] + rad * 1.15, ny = A[1] - 26;
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      ctx.shadowColor = 'rgba(8,12,24,.6)'; ctx.shadowBlur = 18;
      ctx.fillStyle = '#fff'; ctx.font = '400 ' + Math.round(Math.min(170, h * .17)) + 'px "Skivista Display","PingFang SC",sans-serif';
      ctx.fillText(shown + '°', nx, ny);
      ctx.shadowBlur = 0;
      ctx.font = '600 ' + Math.round(Math.min(28, h * .027)) + 'px "Barlow Condensed","PingFang SC",sans-serif';
      ctx.fillStyle = '#ffd2a8';
      ctx.fillText(v.tr.code + ' ' + v.tr.name + '  ·  前方 ' + Math.round(v.a) + '–' + Math.round(v.b) + ' m 最陡一段', nx + 4, ny + 40);
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillText('30 m 内下降 ' + Math.round(v.g * WINDOW) + ' m', nx + 4, ny + 74);
    }
    // References at the same scale: small wedges bottom left.
    const rf = ease((r - 1.6) / .6);
    if (rf > 0) {
      ctx.globalAlpha = fade * rf;
      const all = [{ label: '这一段', v: v.angle, hot: true }, ...v.refs], L = Math.min(130, w * .09), x0 = Math.max(24, w * .04), y0 = h - Math.max(64, h * .1);
      all.forEach((it, i) => {
        const x = x0 + i * (L + 46), a = it.v * Math.PI / 180;
        ctx.fillStyle = it.hot ? 'rgba(255,106,58,.9)' : 'rgba(255,255,255,.28)';
        ctx.beginPath(); ctx.moveTo(x, y0 - L * Math.tan(a)); ctx.lineTo(x + L, y0); ctx.lineTo(x, y0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = '600 22px "Barlow Condensed","PingFang SC",sans-serif';
        ctx.fillText(Math.round(it.v) + '°', x, y0 + 26);
        ctx.fillStyle = 'rgba(255,255,255,.78)'; ctx.font = '500 12px "PingFang SC",sans-serif';
        ctx.fillText(it.label, x, y0 + 44);
      });
    }
    ctx.globalAlpha = 1;
  }
  addEventListener('resize', () => { if (view) draw(); });
  return { open, back, close, render, get active() { return Boolean(view); }, get angle() { return view?.angle ?? null; } };
}
