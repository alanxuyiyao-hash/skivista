import * as THREE from 'three';

const BASE = 'real/';

/* Realistic winter sample layer: snow patch with groomed corridor, instanced
   conifer forest (Poly Haven pine_sapling_small, decimated), winter sky. */
export async function createRealLayer({ scene, heightAt, trails, pathPoint, camera, canvas }) {
  const loader = new THREE.TextureLoader();
  const tex = (name, srgb) => new Promise((res, rej) => {
    loader.load(BASE + name, t => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      res(t);
    }, undefined, rej);
  });
  const [pineMeta, pineBuf, barkDiff, barkNor, barkArm, twigDiff, twigNor, twigArm, snowNor, snowRough] = await Promise.all([
    fetch(BASE + 'pine.json').then(r => r.json()),
    fetch(BASE + 'pine.bin').then(r => r.arrayBuffer()),
    tex('bark_diff.webp', true), tex('bark_nor.webp'), tex('bark_arm.webp'),
    tex('twig_diff.webp', true), tex('twig_nor.webp'), tex('twig_arm.webp'),
    tex('snow_01_nor_gl_1k.webp'), tex('snow_01_rough_1k.webp'),
  ]);

  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  /* ---------- materials ---------- */
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkDiff, normalMap: barkNor, roughnessMap: barkArm,
    roughness: 1, metalness: 0, color: 0xbfc6c2, side: THREE.DoubleSide,
  });
  const twigMat = new THREE.MeshStandardMaterial({
    map: twigDiff, normalMap: twigNor, roughnessMap: twigArm,
    roughness: 0.95, metalness: 0, color: 0xdfe9e2, side: THREE.DoubleSide,
    alphaTest: 0.4,
  });
  twigMat.normalScale.set(0.7, 0.7);

  const snowParams = {
    color: 0xf2f5f9, roughness: 0.88, metalness: 0,
    normalMap: snowNor, roughnessMap: snowRough,
  };
  const snowBaseMat = new THREE.MeshStandardMaterial(snowParams);
  snowBaseMat.normalScale.set(0.5, 0.5);
  snowNor.repeat.set(1, 1);

  /* ---------- tree geometries: real needles for hero, procedural branch cards for mass/distance ---------- */
  const geoms = {};
  for (const v of pineMeta.variants) {
    for (const prim of v.lods.hero) {
      const g = new THREE.BufferGeometry();
      const f = m => new Float32Array(pineBuf, m.offset, m.length);
      g.setAttribute('position', new THREE.BufferAttribute(f(prim.position), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(f(prim.normal), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(f(prim.uv), 2));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(pineBuf, prim.indices.offset, prim.indices.length), 1));
      g.scale(2.2, 7.0, 2.2);
      geoms[`${v.id}_hero_${prim.material}`] = g;
    }
  }

  function foliageTexture() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 512;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, 512, 512);
    c.fillStyle = '#6b5f52';
    c.fillRect(0, 448, 64, 64);
    c.strokeStyle = 'rgba(40,34,28,0.5)';
    for (let i = 0; i < 24; i++) {
      c.beginPath(); c.moveTo(Math.random() * 64, 448); c.lineTo(Math.random() * 64, 512); c.stroke();
    }
    const greens = ['#4e6b55', '#5d7a63', '#6f8f74', '#86a68b', '#dfe9e2', '#eef4ee'];
    const rr = i => { const x = Math.sin(i * 91.7 + 7.3) * 43758.5453; return x - Math.floor(x); };
    c.lineCap = 'round';
    let k = 0;
    for (let bx = 12; bx < 506; bx += 3) {
      const by = 256 + Math.sin(bx * 0.02) * 40;
      c.fillStyle = 'rgba(72,98,78,0.35)';
      c.beginPath();
      c.moveTo(bx, by);
      c.lineTo(bx + 20, by - 235);
      c.lineTo(bx + 20, by + 235);
      c.closePath();
      c.fill();
      c.strokeStyle = '#5a4c3e'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(bx - 3, by); c.lineTo(bx, by); c.stroke();
      for (const sgn of [-1, 1]) {
        for (let j = 0; j < 12; j++) {
          const ang = sgn * (0.25 + rr(k++) * 0.9);
          const len = 60 + rr(k++) * 180;
          c.strokeStyle = greens[Math.floor(rr(k++) * greens.length)];
          c.lineWidth = 3 + rr(k++) * 3;
          c.beginPath();
          c.moveTo(bx, by);
          c.lineTo(bx + Math.cos(ang) * len * 0.45, by + Math.sin(ang) * len);
          c.stroke();
          const ang2 = sgn * (1.2 + rr(k++) * 0.5);
          const len2 = 30 + rr(k++) * 70;
          c.strokeStyle = greens[Math.floor(rr(k++) * greens.length)];
          c.lineWidth = 2.5 + rr(k++) * 2;
          c.beginPath();
          c.moveTo(bx, by);
          c.lineTo(bx + Math.cos(ang2) * len2 * 0.4, by + Math.sin(ang2) * len2);
          c.stroke();
        }
      }
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const cardMat = new THREE.MeshStandardMaterial({
    map: foliageTexture(), alphaTest: 0.5, side: THREE.DoubleSide,
    roughness: 0.95, metalness: 0,
  });
  twigMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.84), 0.55);`);
  };

  function mergeGeos(list) {
    let vc = 0, ic = 0;
    for (const g of list) { vc += g.attributes.position.count; ic += g.index.count; }
    const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3), uv = new Float32Array(vc * 2);
    const idx = new Uint32Array(ic);
    let vo = 0, io = 0;
    for (const g of list) {
      pos.set(g.attributes.position.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      uv.set(g.attributes.uv.array, vo * 2);
      const gi = g.index.array;
      for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
      vo += g.attributes.position.count; io += gi.length;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }
  const BARK_UV = [0.06, 0.06];
  function setBarkUV(g) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, BARK_UV[0], BARK_UV[1]);
    return g;
  }
  function cardCrown(seed) {
    const rr = i => { const x = Math.sin(i * 57.3 + seed * 13.1) * 43758.5453; return x - Math.floor(x); };
    const parts = [];
    const trunk = new THREE.CylinderGeometry(0.1, 0.24, 3.2, 5);
    trunk.translate(0, 1.6, 0);
    parts.push(setBarkUV(trunk));
    for (let i = 0; i < 15; i++) {
      const y = 1.3 + i * 0.52;
      const len = 2.3 * (1 - i / 16) + 0.35;
      const branches = 7;
      for (let j = 0; j < branches; j++) {
        const roll = (rr(i * 3 + j) - 0.5) * 0.3;
        const droop = 0.18 + rr(i * 5 + j) * 0.3;
        const yaw = (j / branches) * Math.PI * 2 + rr(i * 7 + j) * 0.5;
        for (const extra of [0, 1.05]) {
          const p = new THREE.PlaneGeometry(len, 0.55);
          p.translate(len / 2, 0, 0);
          p.rotateX(-Math.PI / 2 + roll + extra);
          p.rotateZ(-droop);
          p.rotateY(yaw);
          p.translate(0, y, 0);
          parts.push(p);
        }
      }
    }
    return mergeGeos(parts);
  }
  const crownGeoms = [cardCrown(1), cardCrown(2), cardCrown(3)];

  /* ---------- placement wedge around the E1 380 m camera ---------- */
  const tr = trails.find(t => t.key === 'e1');
  const anchor = pathPoint(tr, 380);
  const ahead = pathPoint(tr, 392);
  const fwd = new THREE.Vector3(ahead.x - anchor.x, 0, ahead.z - anchor.z).normalize();
  const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const rnd = i => { const x = Math.sin(i * 127.1 + 31.7) * 43758.5453; return x - Math.floor(x); };
  const world = (d, lat, out) => out.set(
    anchor.x + fwd.x * d + right.x * lat, 0, anchor.z + fwd.z * d + right.z * lat
  );

  const placements = { hero: [], mid: [] };
  const heroSpots = [[-6, 3.5], [7, 5], [-9, 8], [5, 11], [-4, 16], [9, 22]];
  heroSpots.forEach(([lat, d], i) => {
    const p = world(d, lat, new THREE.Vector3());
    p.y = heightAt(p.x, p.z) - 0.15;
    placements.hero.push({ p, scale: 1.0 + rnd(i + 5) * 0.25, yaw: rnd(i + 11) * Math.PI * 2, variant: i % 3 });
  });
  let n = 0;
  for (let d = 45; d <= 430 && n < 120; d += 6.5) {
    for (let lat = -85; lat <= 85 && n < 120; lat += 5.5) {
      if (Math.abs(lat) > d * 1.4 + 25) continue;
      const i = n * 7 + Math.floor(d) * 13 + Math.floor(lat + 90);
      const gap = THREE.MathUtils.smoothstep(Math.abs(lat), 10, 20);
      const cluster = 0.3 + 0.7 * THREE.MathUtils.smoothstep(rnd(Math.floor(d / 26) * 31 + Math.floor((lat + 90) / 26) * 7), 0.25, 0.6);
      let density = (Math.abs(lat) > 18 && Math.abs(lat) < 62) ? 0.72 : 0.2;
      if ((d > 150 && d < 195) || (d > 265 && d < 310)) density += 0.42;
      if (d > 340) density *= 0.7;
      if (rnd(i) > density * gap * cluster) continue;
      const p = world(d + rnd(i + 1) * 4, lat + rnd(i + 2) * 3, new THREE.Vector3());
      p.y = heightAt(p.x, p.z) - 0.12;
      placements.mid.push({
        p, scale: 0.5 + rnd(i + 3) * 0.75 + (d > 260 ? 0.25 : 0),
        yaw: rnd(i + 4) * Math.PI * 2, variant: Math.floor(rnd(i + 6) * 3),
        lean: (rnd(i + 8) - 0.5) * 0.12,
      });
      n++;
    }
  }
  for (let i = 0; i < 6; i++) {
    const lat = (i % 2 ? 1 : -1) * (12 + rnd(i + 40) * 18);
    const p = world(-10 - rnd(i + 41) * 16, lat, new THREE.Vector3());
    p.y = heightAt(p.x, p.z) - 0.12;
    placements.mid.push({ p, scale: 0.7 + rnd(i + 42) * 0.4, yaw: rnd(i + 43) * 6.28, variant: i % 3 });
  }

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
  const treeMeshes = [];
  const addIM = (geo, mat, items, cast) => {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((pl, i) => {
      _e.set(pl.lean || 0, pl.yaw, (pl.lean || 0) * 0.7);
      _q.setFromEuler(_e);
      _s.setScalar(pl.scale * (pl.mul || 1));
      _m.compose(pl.p, _q, _s);
      im.setMatrixAt(i, _m);
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = cast;
    im.receiveShadow = false;
    im.frustumCulled = false;
    group.add(im);
    treeMeshes.push(im);
  };
  for (let v = 0; v < 3; v++) {
    const heroes = placements.hero.filter(pl => pl.variant === v);
    const mids = placements.mid.filter(pl => pl.variant === v);
    addIM(geoms[`${'abc'[v]}_hero_bark`], barkMat, heroes.map(pl => ({ ...pl, mul: 0.8 })), true);
    addIM(geoms[`${'abc'[v]}_hero_twig`], twigMat, heroes.map(pl => ({ ...pl, mul: 0.8 })), false);
    addIM(crownGeoms[v], cardMat, heroes, true);
    addIM(crownGeoms[v], cardMat, mids, true);
  }

  /* ---------- snow patch with groomed corridor ---------- */
  const SIZE = 320, RES = 1.25;
  const N = Math.round(SIZE / RES) + 1;
  const center = anchor.clone().addScaledVector(fwd, 110);
  const cx = Math.max(-1400, Math.min(1400, center.x));
  const cz = Math.max(-1700, Math.min(1700, center.z));
  const segs = [];
  let acc = 0;
  for (let i = 0; i < tr.pts.length - 1; i++) {
    const a = tr.pts[i], b = tr.pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segs.push({ a, b, len, s0: acc, dir: new THREE.Vector2((b.x - a.x) / len, (b.z - a.z) / len) });
    acc += len;
  }
  const closest = (x, z) => {
    let best = { d: Infinity, s: 0, dir: segs[0].dir, lat: 0 };
    for (const sg of segs) {
      const vx = x - sg.a.x, vz = z - sg.a.z;
      let t = (vx * sg.dir.x + vz * sg.dir.y) / sg.len;
      t = Math.max(0, Math.min(1, t));
      const px = sg.a.x + sg.dir.x * sg.len * t, pz = sg.a.z + sg.dir.y * sg.len * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < best.d) {
        const lat = (x - px) * sg.dir.y - (z - pz) * sg.dir.x;
        best = { d, s: sg.s0 + sg.len * t, dir: sg.dir, lat };
      }
    }
    return best;
  };
  const pg = new THREE.BufferGeometry();
  const pos = new Float32Array(N * N * 3);
  const uv = new Float32Array(N * N * 2);
  const aPiste = new Float32Array(N * N);
  const aLat = new Float32Array(N * N);
  const aS = new Float32Array(N * N);
  const aDir = new Float32Array(N * N * 2);
  const aEdge = new Float32Array(N * N);
  let k = 0;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const x = cx - SIZE / 2 + c * RES, z = cz - SIZE / 2 + r * RES;
      const y = heightAt(x, z) + 0.06;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      uv[k * 2] = x * 0.12; uv[k * 2 + 1] = z * 0.12;
      const cl = closest(x, z);
      aPiste[k] = 1 - THREE.MathUtils.smoothstep(cl.d, 9, 15);
      aLat[k] = cl.lat; aS[k] = cl.s;
      aDir[k * 2] = cl.dir.x; aDir[k * 2 + 1] = cl.dir.y;
      const border = Math.min(c, r, N - 1 - c, N - 1 - r) * RES;
      aEdge[k] = THREE.MathUtils.smoothstep(border, 0, 22);
      k++;
    }
  }
  const idx = [];
  for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
    const a = r * N + c, b = a + 1, d = a + N, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  pg.setAttribute('aPiste', new THREE.BufferAttribute(aPiste, 1));
  pg.setAttribute('aLat', new THREE.BufferAttribute(aLat, 1));
  pg.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  pg.setAttribute('aDir', new THREE.BufferAttribute(aDir, 2));
  pg.setAttribute('aEdge', new THREE.BufferAttribute(aEdge, 1));
  pg.setIndex(idx);
  // coarse-scale normals match the base terrain shading so the patch border is invisible
  {
    const nrm = new Float32Array(N * N * 3);
    const e = 11.5;
    for (let i = 0; i < N * N; i++) {
      const x = pos[i * 3], z = pos[i * 3 + 2];
      const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
      const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
      const l = Math.hypot(dx, 1, dz);
      nrm[i * 3] = -dx / l; nrm[i * 3 + 1] = 1 / l; nrm[i * 3 + 2] = -dz / l;
    }
    pg.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  }

  const patchMat = new THREE.MeshStandardMaterial(snowParams);
  patchMat.normalScale.set(0.55, 0.55);
  patchMat.polygonOffset = true;
  patchMat.polygonOffsetFactor = -2;
  patchMat.polygonOffsetUnits = -2;
  patchMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aPiste; attribute float aLat; attribute float aS; attribute vec2 aDir; attribute float aEdge;
        varying float vPiste; varying float vLat; varying float vS; varying vec2 vDir; varying float vEdge; varying vec3 vWPos; varying vec3 vNrmView;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPiste = aPiste; vLat = aLat; vS = aS; vDir = aDir; vEdge = aEdge;
        vWPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vNrmView = normalize(normalMatrix * normal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vPiste; varying float vLat; varying float vS; varying vec2 vDir; varying float vEdge; varying vec3 vWPos; varying vec3 vNrmView;
        float svHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float groom = vPiste * vEdge;
        float distFade = 1.0 - smoothstep(60.0, 150.0, distance(cameraPosition, vWPos));
        normal = normalize(mix(normal, vNrmView, groom * 0.65));
        vec3 macro = vec3(sin(vWPos.x * 0.11) + sin(vWPos.z * 0.07), 0.0, cos(vWPos.z * 0.09) + sin(vWPos.x * 0.05));
        normal = normalize(normal + macro * 0.1 * (1.0 - groom));
        float cord = pow(sin(vLat * 6.28318 / 0.75) * 0.5 + 0.5, 3.0);
        vec3 cordSide = normalize(vec3(vDir.y, 0.0, -vDir.x));
        normal = normalize(normal + cordSide * (cord - 0.5) * 0.38 * groom * distFade);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float groomR = vPiste * vEdge * (1.0 - smoothstep(60.0, 150.0, distance(cameraPosition, vWPos)));
        float cordR = pow(sin(vLat * 6.28318 / 0.75) * 0.5 + 0.5, 3.0);
        roughnessFactor = mix(roughnessFactor, 0.45 + cordR * 0.14, groomR);
        float glint = step(0.9965, svHash(floor(vWPos.xz * 22.0)));
        roughnessFactor = max(0.25, roughnessFactor - glint * 0.4 * (1.0 - smoothstep(40.0, 90.0, distance(cameraPosition, vWPos))));`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float groomC = vPiste * vEdge;
        diffuseColor.rgb *= mix(vec3(0.86, 0.89, 0.95), vec3(1.06, 1.07, 1.09), groomC);`);
  };
  const patch = new THREE.Mesh(pg, patchMat);
  patch.receiveShadow = true;
  group.add(patch);

  /* ---------- winter sky dome ---------- */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(6500, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() } },
      vertexShader: `varying vec3 vDirW; void main(){ vDirW = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDirW; uniform vec3 sunDir;
        void main(){
          float h = clamp(vDirW.y, -0.1, 1.0);
          vec3 zen = vec3(0.55, 0.68, 0.85);
          vec3 hor = vec3(0.90, 0.93, 0.96);
          vec3 col = mix(hor, zen, pow(max(h, 0.0), 0.55));
          float sun = pow(max(dot(normalize(vDirW), normalize(sunDir)), 0.0), 24.0);
          col += vec3(1.0, 0.92, 0.78) * sun * 0.22;
          col = mix(col, hor, smoothstep(0.06, -0.05, h));
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  sky.renderOrder = -1;
  sky.visible = false;
  scene.add(sky);

  /* ---------- drag-look parallax ---------- */
  const look = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0, dragging: false, lx: 0, ly: 0 };
  const onDown = e => { if (!group.visible) return; look.dragging = true; look.lx = e.clientX; look.ly = e.clientY; };
  const onMove = e => {
    if (!look.dragging || !group.visible) return;
    look.yawT = THREE.MathUtils.clamp(look.yawT - (e.clientX - look.lx) * 0.0032, -0.6, 0.6);
    look.pitchT = THREE.MathUtils.clamp(look.pitchT + (e.clientY - look.ly) * 0.0022, -0.16, 0.22);
    look.lx = e.clientX; look.ly = e.clientY;
  };
  const onUp = () => { look.dragging = false; };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  const _off = new THREE.Vector3(), _axis = new THREE.Vector3(), _rightV = new THREE.Vector3();
  function applyLook(camPos, target) {
    _off.copy(target).sub(camPos);
    _off.applyAxisAngle(_y, look.yaw);
    _rightV.crossVectors(_off, _y).normalize();
    _off.applyAxisAngle(_rightV, look.pitch);
    return _axis.copy(camPos).add(_off);
  }
  function update(dt) {
    const k = 1 - Math.exp(-8 * dt);
    look.yaw += (look.yawT - look.yaw) * k;
    look.pitch += (look.pitchT - look.pitch) * k;
  }
  function setEnabled(on) {
    group.visible = on;
    sky.visible = on;
    if (!on) { look.yawT = 0; look.pitchT = 0; }
  }
  function setSunDir(v) { sky.material.uniforms.sunDir.value.copy(v); }

  return {
    group, snowBaseMat, patch, setEnabled, update, applyLook, setSunDir,
    treeCount: placements.hero.length + placements.mid.length,
    shadowFocus: anchor.clone().addScaledVector(fwd, 70),
    lookDebug: () => ({ yaw: look.yaw, pitch: look.pitch }),
  };
}