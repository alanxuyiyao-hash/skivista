import * as THREE from 'three';

// 雪瞰 · speed cues for the first-person run (art, not measurement):
//   · streaks: ice dust hanging in the air that the camera rushes through, drawn as short lines
//     stretched along the motion, so speed reads from parallax instead of a blurred frame;
//   · spray: powder kicked up beside the ski tips, thrown to the outside of each turn.
// Both live in world space and only exist while the run is playing.
const STREAKS = 240, SPRAY = 1400;

export function createSpeedFx(scene, { heightAt }) {
  /* ---------- streaks ---------- */
  const air = Array.from({ length: STREAKS }, () => new THREE.Vector3(1e9, 0, 0));
  const linePos = new Float32Array(STREAKS * 6), lineCol = new Float32Array(STREAKS * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3).setUsage(THREE.DynamicDrawUsage));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3).setUsage(THREE.DynamicDrawUsage));
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const lines = new THREE.LineSegments(lineGeo, lineMat); lines.frustumCulled = false; lines.renderOrder = 6; lines.visible = false; scene.add(lines);

  /* ---------- spray ---------- */
  const sp = new Float32Array(SPRAY * 3), sv = new Float32Array(SPRAY * 3), life = new Float32Array(SPRAY), age = new Float32Array(SPRAY).fill(9), alpha = new Float32Array(SPRAY);
  const sprayGeo = new THREE.BufferGeometry();
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3).setUsage(THREE.DynamicDrawUsage));
  sprayGeo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  const sprayMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { scale: { value: 600 }, tint: { value: new THREE.Color(1.55, 1.48, 1.4) } },
    vertexShader: 'attribute float alpha;varying float a;uniform float scale;void main(){a=alpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(scale*.024*(.6+fract(sin(float(gl_VertexID))*91.7)*.8)/-mv.z,1.,16.);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying float a;uniform vec3 tint;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;gl_FragColor=vec4(tint,a*smoothstep(.5,.1,r));}',
  });
  const spray = new THREE.Points(sprayGeo, sprayMat); spray.frustumCulled = false; spray.renderOrder = 7; spray.visible = false; scene.add(spray);

  const last = new THREE.Vector3(), vel = new THREE.Vector3(), fwd = new THREE.Vector3(), side = new THREE.Vector3(), tmp = new THREE.Vector3();
  let have = false, next = 0, budget = 0, level = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  function respawn(p, cam, ahead) {
    const d = ahead ? rnd(55, 95) : rnd(4, 95), lat = rnd(-24, 24);
    p.copy(cam).addScaledVector(fwd, d).addScaledVector(side, lat);
    p.y = heightAt(p.x, p.z) + rnd(.4, 11);
  }

  return {
    /**
     * @param dt seconds; @param camera the live camera; @param on run playing in first person
     * @param turn signed turn rate (-1..1, + = turning left): spray goes to the outside
     */
    update(dt, camera, on, turn = 0, still = false) {
      level += ((on ? 1 : 0) - level) * (1 - Math.exp(-dt * 3));
      const show = level > .01; lines.visible = spray.visible = show || age.some(a => a < 1);
      if (!show && !lines.visible) { have = false; return; }
      const cam = camera.position;
      // Bullet time: the camera is circling, not travelling, so keep the last velocity, hide the
      // streaks and stop emitting; what is already in the air just hangs there.
      if (still) { have = false; lineMat.opacity = 0; }
      else { if (have && dt > 0) vel.subVectors(cam, last).divideScalar(dt); else vel.set(0, 0, 0); last.copy(cam); have = true; }
      const speed = vel.length();
      camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); side.set(-fwd.z, 0, fwd.x);
      sprayMat.uniforms.scale.value = innerHeight * Math.min(2, devicePixelRatio || 1);

      // Streaks: length = distance travelled in ~45 ms, brighter with speed.
      const k = Math.min(1, speed / 22) * level;
      if (!still) lineMat.opacity = .8 * k;
      for (let i = 0; i < STREAKS; i++) {
        const p = air[i]; tmp.subVectors(p, cam);
        const ahead = tmp.dot(fwd), lat = tmp.dot(side);
        if (ahead < -3 || ahead > 110 || Math.abs(lat) > 30) respawn(p, cam, p.x < 1e8);
        const o = i * 6, near = 1 - Math.min(1, Math.max(0, ahead) / 90);
        linePos[o] = p.x; linePos[o + 1] = p.y; linePos[o + 2] = p.z;
        linePos[o + 3] = p.x + vel.x * .045; linePos[o + 4] = p.y + vel.y * .045; linePos[o + 5] = p.z + vel.z * .045;
        const c = .25 + .75 * near; lineCol[o] = lineCol[o + 1] = lineCol[o + 2] = 0; lineCol[o + 3] = c; lineCol[o + 4] = c * .97; lineCol[o + 5] = c * .92;
      }
      lineGeo.attributes.position.needsUpdate = true; lineGeo.attributes.color.needsUpdate = true;

      // Spray: emitted at both tips ~2.6 m ahead, more on steeper/faster/turning stretches.
      if (!still) budget += dt * level * (110 + speed * 18) * (1 + Math.abs(turn) * 1.6);
      while (budget >= 1) {
        budget -= 1; const i = next; next = (next + 1) % SPRAY;
        const tip = Math.random() < .5 ? -1 : 1, out = turn > .05 ? -1 : turn < -.05 ? 1 : tip;
        tmp.copy(cam).addScaledVector(fwd, rnd(2.2, 3.2)).addScaledVector(side, tip * rnd(.2, .55));
        tmp.y = heightAt(tmp.x, tmp.z) + .05;
        sp[i * 3] = tmp.x; sp[i * 3 + 1] = tmp.y; sp[i * 3 + 2] = tmp.z;
        const throwSide = out * rnd(.8, 3.2) * (1 + Math.abs(turn) * 1.5), up = rnd(.8, 2.8);
        sv[i * 3] = vel.x * rnd(.35, .75) + side.x * throwSide; sv[i * 3 + 1] = up; sv[i * 3 + 2] = vel.z * rnd(.35, .75) + side.z * throwSide;
        age[i] = 0; life[i] = rnd(.45, 1.0);
      }
      for (let i = 0; i < SPRAY; i++) {
        if (age[i] >= life[i]) { alpha[i] = 0; continue; }
        age[i] += dt; const o = i * 3;
        sv[o + 1] -= 7.5 * dt; const drag = Math.exp(-dt * 1.6); sv[o] *= drag; sv[o + 2] *= drag;
        sp[o] += sv[o] * dt; sp[o + 1] += sv[o + 1] * dt; sp[o + 2] += sv[o + 2] * dt;
        const g = heightAt(sp[o], sp[o + 2]); if (sp[o + 1] < g) { sp[o + 1] = g; sv[o + 1] = 0; }
        const t = age[i] / life[i]; alpha[i] = Math.min(1, t * 8) * (1 - t) * .6;
      }
      sprayGeo.attributes.position.needsUpdate = true; sprayGeo.attributes.alpha.needsUpdate = true;
    },
    /**
     * A burst from somewhere else on the slope (the lead skier's edges).
     * (fx,fz) unit heading, out = +1/-1 which side of the heading to throw to, speed in m/s.
     */
    puff(x, y, z, fx, fz, out, speed, n) {
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % SPRAY;
        sp[i * 3] = x + rnd(-.25, .25); sp[i * 3 + 1] = y; sp[i * 3 + 2] = z + rnd(-.25, .25);
        const t = out * rnd(1.5, 5), v = speed * rnd(.3, .7);
        sv[i * 3] = fx * v + fz * t; sv[i * 3 + 1] = rnd(1, 3.4); sv[i * 3 + 2] = fz * v - fx * t;
        age[i] = 0; life[i] = rnd(.5, 1.1);
      }
    },
    /** Drop everything (leaving the run, side view). */
    clear() { level = 0; age.fill(9); alpha.fill(0); air.forEach(p => p.set(1e9, 0, 0)); lines.visible = spray.visible = false; have = false; },
  };
}
