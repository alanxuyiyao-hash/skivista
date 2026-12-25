import * as THREE from 'three';
import { loadLandscape } from './landscape.js';

const BASE = 'real/';
const EYE=3.5;
const PISTE_HALF = 10;             // groomed half-width, schematic (道宽待核)
const AUDIT_FROM = 300, AUDIT_TO = 460;   // acceptance window 320–440 m + margin

/* Winter snow scene shared by both trails: one world layer (whole-mountain forest
   sea, backdrop ranges, sky, drifting grains) plus per-trail close-up assets
   (groomed corridor, rime-birch tree line, snow-loaded spruce, edge furniture).
   Trees stay outside a computed sight corridor so slope and fall line read. */
// Hand the main thread back between assembly phases so the arrival cover never sits on one
// 150 ms task (each phase is still synchronous; nothing renders the layer until it resolves).
// Yielding only to the task queue is not enough (continuations run before the next paint),
// so pace() waits for a real frame once ~10 ms of work has accumulated.
let paceFrom = 0;
const pace = () => {
  if (performance.now() - paceFrom < 10) return null;
  // A prerendered page gets no animation frames until it is shown; yield to tasks instead.
  if (document.prerendering) return new Promise(r => setTimeout(() => { paceFrom = performance.now(); r(); }, 0));
  return new Promise(r => requestAnimationFrame(() => setTimeout(() => { paceFrom = performance.now(); r(); }, 0)));
};
const breathe = (name) => { performance.mark('snow:' + name); return pace(); };
export async function createSnowLayer({ scene, heightAt, trails, pathPoint, camera, canvas, bounds, clearRects = [], developedGround=()=>false, sightLine, canInspectGear=()=>false }) {
  const loader = new THREE.TextureLoader();
  const tex = (name, srgb) => new Promise((res, rej) => {
    loader.load(BASE + name, t => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      res(t);
    }, undefined, rej);
  });
  const [snowNor, snowRough, pineMeta, pineBuf, barkDiff, barkNor, barkArm, twigDiff, twigNor, twigArm, landscape] = await Promise.all([
    tex('snow_01_nor_gl_1k.webp'), tex('snow_01_rough_1k.webp'),
    fetch(BASE + 'pine.json').then(r => r.json()),
    fetch(BASE + 'pine.bin').then(r => r.arrayBuffer()),
    tex('bark_diff.webp', true), tex('bark_nor.webp'), tex('bark_arm.webp'),
    tex('twig_diff.webp', true), tex('twig_nor.webp'), tex('twig_arm.webp'), loadLandscape(bounds,heightAt),
  ]);

  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const rnd = i => { const x = Math.sin(i * 127.1 + 31.7) * 43758.5453; return x - Math.floor(x); };
  const inClearRect = (x, z) => developedGround(x,z) || clearRects.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

  /* ---------- per-trail frame + sight corridor ---------- */
  function buildSegs(t) {
    const out = [];
    let acc = 0;
    for (let i = 0; i < t.pts.length - 1; i++) {
      const a = t.pts[i], b = t.pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      out.push({ a, len, s0: acc, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len });
      acc += len;
    }
    return out;
  }
  function closestFrom(segs) {
    return (x, z) => {
      let best = { d: Infinity, s: 0, lat: 0, dx: 1, dz: 0 };
      for (const sg of segs) {
        const vx = x - sg.a.x, vz = z - sg.a.z;
        let t = (vx * sg.dx + vz * sg.dz) / sg.len;
        t = Math.max(0, Math.min(1, t));
        const px = sg.a.x + sg.dx * sg.len * t, pz = sg.a.z + sg.dz * sg.len * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < best.d) best = { d, s: sg.s0 + sg.len * t, lat: (x - px) * sg.dz - (z - pz) * sg.dx, dx: sg.dx, dz: sg.dz };
      }
      return best;
    };
  }
  function trailCtx(tr) {
    const closest = closestFrom(buildSegs(tr));
    const _p = new THREE.Vector3(), _q = new THREE.Vector3();
    function frameAt(s) {
      pathPoint(tr, s, _p);
      pathPoint(tr, Math.min(tr.L, s + 6), _q);
      const fx = _q.x - _p.x, fz = _q.z - _p.z;
      const l = Math.hypot(fx, fz) || 1;
      return { x: _p.x, z: _p.z, fx: fx / l, fz: fz / l, sx: fz / l, sz: -fx / l };
    }
    const at = (s, lat, out = new THREE.Vector3()) => {
      const f = frameAt(Math.min(s, tr.L));
      const over = Math.max(0, s - tr.L);
      out.set(f.x + f.fx * over + f.sx * lat, 0, f.z + f.fz * over + f.sz * lat);
      out.y = heightAt(out.x, out.z);
      return out;
    };
    const cams = [];
    const camsSki = [];
    for (let sc = 6; sc <= tr.L - 30; sc += 4) {
      for(const [eye,out] of [[EYE,cams],[1.7,camsSki]]){
        sightLine(tr,sc,eye,_p,_q);
        const {y}=_p,dx=_q.x-_p.x,dy=_q.y-y,dz=_q.z-_p.z;
        const hl=Math.hypot(dx,dz)||1,l=Math.hypot(dx,dy,dz)||1;
        out.push({ s: sc, x: _p.x, y, z: _p.z, fx: dx / hl, fz: dz / hl, rx: dx / l, ry: dy / l, rz: dz / l });
      }
    }
    // a crown may not rise into the central sight band of any played camera position, at either eye height
    function inBand(x, z, topY) {
      for (const set of [cams, camsSki]) {
        for (const c of set) {
          const vx = x - c.x, vz = z - c.z;
          const along = vx * c.fx + vz * c.fz;
          if (along < 4 || along > 160) continue;
          if (Math.abs(vx * c.fz - vz * c.fx) > 5 + along * 0.05) continue;
          if (topY > c.y + along*c.ry/Math.max(.01,Math.hypot(c.rx,c.rz)) - 0.6) return true;
        }
      }
      return false;
    }
    return { tr, closest, frameAt, at, cams, camsSki, inBand };
  }
  await breathe('textures');
  paceFrom = performance.now();
  const ctxs = {
    e1: trailCtx(trails.find(t => t.key === 'e1')),
    f2: trailCtx(trails.find(t => t.key === 'f2')),
  };
  await breathe('corridors');

  /* ---------- shared materials ---------- */
  const snowParams = { color: 0xf3f7fb, roughness: 0.9, metalness: 0, normalMap: snowNor, roughnessMap: snowRough };
  const snowBaseMat = new THREE.MeshStandardMaterial(snowParams);
  snowBaseMat.normalScale.set(0.28, 0.28);
  landscape.makeTerrain(snowBaseMat);
  group.add(landscape.hills);

  /* ---------- hero conifer: the project's scanned pine, boughs and gaps at arm's length ---------- */
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkDiff, normalMap: barkNor, roughnessMap: barkArm, roughness: 1, metalness: 0, color: 0xc4ccc6,
  });
  const twigMat = new THREE.MeshStandardMaterial({
    map: twigDiff, normalMap: twigNor, roughnessMap: twigArm, roughness: 0.92, metalness: 0,
    color: 0xe6efe8, side: THREE.DoubleSide, alphaTest: 0.4, vertexColors: true,
  });
  twigMat.normalScale.set(0.65, 0.65);
  twigMat.onBeforeCompile = sh => {
    // the scanned atlas ships as JPEG (no alpha): recover needle silhouette from stripe variance,
    // flat atlas padding between fans keys out and bough gaps stay open
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 svTx = vec2(1.0 / 1024.0, 1.0 / 1024.0);
      vec3 svA = texture2D(map, vMapUv + vec2(svTx.x, 0.0)).rgb;
      vec3 svB = texture2D(map, vMapUv - vec2(svTx.x, 0.0)).rgb;
      vec3 svC = texture2D(map, vMapUv + vec2(0.0, svTx.y)).rgb;
      vec3 svD = texture2D(map, vMapUv - vec2(0.0, svTx.y)).rgb;
      float svVar = length(svA - svB) + length(svC - svD);
      diffuseColor.a *= smoothstep(0.05, 0.20, svVar);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.93, 0.92), 0.38);`);
  };
  const twigDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: twigDiff, alphaTest: 0.4, side: THREE.DoubleSide });
  const heroGeos = {};
  for (const v of pineMeta.variants) {
    for (const prim of v.lods.hero) {
      const f = m => new Float32Array(pineBuf, m.offset, m.length);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(f(prim.position), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(f(prim.normal), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(f(prim.uv), 2));
      g.setIndex(new THREE.BufferAttribute(new Uint32Array(pineBuf, prim.indices.offset, prim.indices.length), 1));
      g.scale(2.3, 8.6, 2.3);
      // snow load grows with height: deep frost on upper boughs, darker needles below
      const pc = g.attributes.position.count, ca = new Float32Array(pc * 3);
      for (let i = 0; i < pc; i++) {
        const y = g.attributes.position.getY(i);
        const f2 = THREE.MathUtils.smoothstep(y, 1.6, 8.2) * 0.75;
        ca[i * 3] = 0.62 + f2 * 0.55; ca[i * 3 + 1] = 0.74 + f2 * 0.42; ca[i * 3 + 2] = 0.66 + f2 * 0.5;
      }
      g.setAttribute('color', new THREE.BufferAttribute(ca, 3));
      heroGeos[`${v.id}_${prim.material}`] = g;
    }
  }
  const heroIds = pineMeta.variants.map(v => v.id);

  const _m = new THREE.Matrix4(), _qt = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
  function addIM(geo, mat, items, cast, depthMat, target) {
    if (!items.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((pl, i) => {
      _e.set(pl.lean || 0, pl.yaw, (pl.lean || 0) * 0.7);
      _qt.setFromEuler(_e);
      _s.set(pl.scale * (pl.wide || 1), pl.scale, pl.scale * (pl.wide || 1));
      _m.compose(pl.p, _qt, _s);
      im.setMatrixAt(i, _m);
    });
    im.instanceMatrix.needsUpdate = true;
    if (items[0].tint) {
      const c = new THREE.Color();
      items.forEach((pl, i) => im.setColorAt(i, c.copy(pl.tint)));
      im.instanceColor.needsUpdate = true;
    }
    im.castShadow = cast;
    im.receiveShadow = false;
    im.computeBoundingSphere();
    im.boundingSphere.radius+=12;
    im.frustumCulled=true;
    if (depthMat) im.customDepthMaterial = depthMat;
    (target || group).add(im);
    return im;
  }

  await breathe('pine');
  /* ---------- per-trail close-up assets ---------- */
  function buildAssets(ctx, seedBase, withValley, other) {
    const { tr, closest, frameAt, at, inBand } = ctx;
    const g = new THREE.Group();
    const place = { hero: [], card: [], birch: [], spruce: [], far: [] };
    const solids = [];
    const rejects = [];
    let seed = seedBase;
    const KIND = {
      hero: { hBase: 8.6, topF: 1.02, r: 2.4 },
      card: { hBase: 9.6, topF: 1.12, r: 2.4 },
      birch: { hBase: 8.6, topF: 1.12, r: 1.9 },
      spruce: { hBase: 9.5, topF: 1.05, r: 2.6 },
      far: { hBase: 9.0, topF: 1.05, r: 2.6 },
    };
    function tryTree(kind, s, lat, hVar) {
      const i = seed++;
      const p = at(s + (rnd(i + 1) - 0.5) * 5, lat + (rnd(i + 2) - 0.5) * 4);
      if (inClearRect(p.x, p.z) || landscape.forestAt(p.x,p.z)<0.14) return false;
      const cl = closest(p.x, p.z);
      const minLat = kind === 'far' ? (s > tr.L - 290 ? 0 : 24) : 15.5;
      if (cl.d < minLat) { if (kind === 'birch' && rejects.length < 300) rejects.push({ s: +s.toFixed(0), lat: +lat.toFixed(0), d: +cl.d.toFixed(1), why: 'lat' }); return false; }
      const kd = KIND[kind];
      const h = kd.hBase + rnd(i + 3) * hVar;
      const top = p.y + h * kd.topF;
      if (inBand(p.x, p.z, top)) { if (kind === 'birch' && rejects.length < 300) rejects.push({ s: +s.toFixed(0), lat: +lat.toFixed(0), d: +cl.d.toFixed(1), h: +h.toFixed(1), why: 'band' }); return false; }
      // the two lines run close in places: never plant on the other trail or into its sight band
      const co = other.closest(p.x, p.z);
      if (co.d < 15.5 || other.inBand(p.x, p.z, top)) return false;
      const rec = { p, scale: h / kd.hBase, yaw: rnd(i + 4) * Math.PI * 2, lean: (rnd(i + 8) - 0.5) * 0.09, variant: Math.floor(rnd(i + 6) * (kind === 'hero' ? heroIds.length : 2)) };
      // per-tree snow load: some boughs deep-frosted, some still dark green
      const f = Math.pow(rnd(i + 9), 1.25);
      if (kind === 'hero' || kind === 'card') rec.tint = new THREE.Color(0.60 + f * 0.55, 0.72 + f * 0.46, 0.63 + f * 0.58);
      else if (kind === 'birch') rec.tint = new THREE.Color(0.86 + f * 0.24, 0.90 + f * 0.20, 0.95 + f * 0.16);
      else rec.tint = new THREE.Color(0.80 + f * 0.28, 0.86 + f * 0.24, 0.82 + f * 0.28);
      place[kind].push(rec);
      solids.push({ x: p.x, z: p.z, r: kd.r * rec.scale, base: p.y, top });
      return true;
    }
    // hero pines flanking the acceptance window: real boughs, gaps and snow depth up close
    for (let s = 346; s <= 414; s += 17) {
      for (const side of [-1, 1]) {
        if (rnd(s * 2.9 + side * 7.7 + seedBase) < 0.9) tryTree('hero', s, side * (15.5 + rnd(s + side * 31 + seedBase) * 5.5), 2.6);
      }
    }
    for (const s of [428, 442]) {
      for (const side of [-1, 1]) {
        if (rnd(s * 4.1 + side * 9.3 + seedBase) < 0.55) tryTree('hero', s, side * (16 + rnd(s + side * 37 + seedBase) * 4), 2.2);
      }
    }
    // branch-card snow spruce: the working tree line, clustered with open windows (疏密有致)
    for (let s = 250; s <= 560; s += 7) {
      for (const side of [-1, 1]) {
        for (let lat = 17; lat <= 56; lat += 7.5) {
          const cluster = 0.3 + 0.7 * THREE.MathUtils.smoothstep(rnd(Math.floor(s / 30) * 31 + Math.floor(lat / 24) * 7 + side + seedBase), 0.25, 0.62);
          const open = Math.floor(s / 55) % 3 === 1 ? 0.16 : 1;
          if (rnd(s * 7.3 + lat * 3.1 + side * 5.7 + seedBase) > 0.62 * cluster * open) continue;
          tryTree('card', s, side * lat, 3.4);
        }
      }
    }
    // rime birch pushed back into a sparse second line (schematic positions, 道宽/树位待核)
    for (let s = 10; s <= tr.L - 6; s += 6) {
      for (const side of [-1, 1]) {
        if (rnd(s * 3.7 + side * 13.1 + 11 + seedBase) < 0.55) tryTree('birch', s, side * (17 + rnd(s + side * 21 + seedBase) * 24), 3.4);
        if (rnd(s * 5.3 + side * 17.7 + 23 + seedBase) < 0.3) tryTree('birch', s + 2.4, side * (56 + rnd(s + side * 23 + seedBase) * 14), 3.0);
      }
    }
    // lightweight cone spruce beyond the card line
    for (let s = 6; s <= tr.L; s += 9) {
      for (const side of [-1, 1]) {
        for (let lat = 80; lat <= 108; lat += 8) {
          const cluster = 0.3 + 0.7 * THREE.MathUtils.smoothstep(rnd(Math.floor(s / 30) * 31 + Math.floor(lat / 24) * 7 + side + seedBase), 0.25, 0.62);
          if (rnd(s * 7.3 + lat * 3.1 + side * 5.7 + seedBase) > 0.5 * cluster) continue;
          tryTree('spruce', s, side * lat, 5.0);
        }
      }
    }
    // valley forest sea beyond the trail end, fading into fog (E1 only; F2 flanks/valley come from the vista layer)
    if (withValley) {
      for (let s = 240; s <= tr.L + 120; s += 11) {
        for (let lat = -330; lat <= 330; lat += 11) {
          const aLat = Math.abs(lat);
          if (aLat < 80 && s < tr.L - 290) continue;
          if (aLat < 15 && s < tr.L + 120) continue;   // keep the fall line open into the valley fog
          const dens = (s > tr.L - 290 && aLat < 160) ? 0.9 : 0.5;
          if (rnd(s * 13.7 + lat * 3.3 + seedBase) > dens) continue;
          tryTree('far', s, lat, 6.0);
        }
      }
    }
    landscape.splitByView(place.hero,g,(items,near)=>{
      for (const id of heroIds) {
        const species=items.filter(p=>heroIds[p.variant]===id);
        addIM(heroGeos[id+'_bark'],barkMat,species,true,null,near);
        addIM(heroGeos[id+'_twig'],twigMat,species,true,twigDepth,near);
      }
    },(items,far)=>landscape.plant(items,false,far,addIM));
    landscape.plant([...place.card,...place.birch],true,g,addIM);
    landscape.plant([...place.spruce,...place.far],false,g,addIM);

    /* groomed snow corridor draped along the curve */
    const S0 = 0, S1 = tr.L + 40;
    const ROWS = Math.round((S1 - S0) / 2) + 1, COLS = 23, LAT_HALF = PISTE_HALF + 3.5;
    const pg = new THREE.BufferGeometry();
    const nv = ROWS * COLS;
    const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const aAlong = new Float32Array(nv), aPiste = new Float32Array(nv), aLat = new Float32Array(nv), aDir = new Float32Array(nv * 2), aEdge = new Float32Array(nv);
    let k = 0;
    for (let r = 0; r < ROWS; r++) {
      const s = Math.min(S1, S0 + r * 2);
      const f = frameAt(Math.min(s, tr.L-0.1));
      for (let c = 0; c < COLS; c++) {
        const lat = -LAT_HALF + c * (2 * LAT_HALF / (COLS - 1));
        const over = Math.max(0,s-tr.L);
        const x = f.x + f.sx * lat + f.fx*over, z = f.z + f.sz * lat + f.fz*over;
        pos[k * 3] = x; pos[k * 3 + 1] = heightAt(x, z) + 0.06; pos[k * 3 + 2] = z;
        uv[k * 2] = x * 0.12; uv[k * 2 + 1] = z * 0.12;
        aPiste[k] = 1 - THREE.MathUtils.smoothstep(Math.abs(lat), PISTE_HALF - 0.5, PISTE_HALF + 3.5);
        aAlong[k] = s; aLat[k] = lat;
        aDir[k * 2] = f.fx; aDir[k * 2 + 1] = f.fz;
        aEdge[k] = THREE.MathUtils.smoothstep(LAT_HALF - Math.abs(lat), 0, 2.8) * THREE.MathUtils.smoothstep(Math.min(s - S0, S1 - s), 0, 22);
        k++;
      }
    }
    const idx = [];
    for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) {
      const a = r * COLS + c, b = a + 1, d = a + COLS, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    pg.setAttribute('aPiste', new THREE.BufferAttribute(aPiste, 1));
    pg.setAttribute('aAlong',new THREE.BufferAttribute(aAlong,1));
    pg.setAttribute('aLat', new THREE.BufferAttribute(aLat, 1));
    pg.setAttribute('aDir', new THREE.BufferAttribute(aDir, 2));
    pg.setAttribute('aEdge', new THREE.BufferAttribute(aEdge, 1));
    pg.setIndex(idx);
    {
      const nrm = new Float32Array(nv * 3), e = 11.5;
      for (let i = 0; i < nv; i++) {
        const x = pos[i * 3], z = pos[i * 3 + 2];
        const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
        const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
        const l = Math.hypot(dx, 1, dz);
        nrm[i * 3] = -dx / l; nrm[i * 3 + 1] = 1 / l; nrm[i * 3 + 2] = -dz / l;
      }
      pg.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    }
    const patchMat = new THREE.MeshStandardMaterial(snowParams);
    patchMat.normalScale.set(0.34, 0.34);
    patchMat.polygonOffset = true;
    patchMat.polygonOffsetFactor = -2;
    patchMat.polygonOffsetUnits = -2;
    patchMat.onBeforeCompile = sh => {
      sh.uniforms.uGroom = {value:landscape.groom};
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aAlong; attribute float aPiste; attribute float aLat; attribute vec2 aDir; attribute float aEdge;
          varying float vAlong; varying float vPiste; varying float vLat; varying vec2 vDir; varying float vEdge; varying vec3 vWPos; varying vec3 vNrmView;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vAlong = aAlong; vPiste = aPiste; vLat = aLat; vDir = aDir; vEdge = aEdge;
          vWPos = (modelMatrix * vec4(position, 1.0)).xyz;
          vNrmView = normalize(normalMatrix * normal);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vAlong; varying float vPiste; varying float vLat; varying vec2 vDir; varying float vEdge; varying vec3 vWPos; varying vec3 vNrmView;
          uniform sampler2D uGroom; float svHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          float groom=vPiste*vEdge;
          float nearSnow=1.-smoothstep(22.,78.,distance(cameraPosition,vWPos));
          float wear=smoothstep(.90,.98,texture2D(roughnessMap,vWPos.xz*.075).r);
          normal=normalize(mix(normal,normalize(vNrmView),groom*(.59+.15*wear)));
          float ribCoord=vLat/.058;
          float detail=1.-smoothstep(.16,.65,fwidth(ribCoord));
          vec3 sideView=mat3(viewMatrix)*normalize(vec3(vDir.y,0.,-vDir.x));
          // A pressed ski edge has a transverse normal on each side of the groove.
          // The filtered width makes a distant line disappear before it aliases.
          float arc=vLat+sin(vAlong*.014)*.14-3.3*sin(vAlong*.052+.63)-1.4*sin(vAlong*.111);
          float trackWidth=.069+fwidth(arc)*.85;
          vec2 grooves=vec2(arc-.21,arc+.21)/trackWidth;
          float rut=dot(grooves*exp(-grooves*grooves),vec2(1.))*.050/trackWidth;
          vec3 across=normalize(sideView-normal*dot(sideView,normal));
          float grooveLight=rut*(.29+.65*smoothstep(-.6,.9,sin(vAlong*.073)))*nearSnow;
          normal=normalize(normal+across*(sin(ribCoord*6.283)*detail*(.098-.032*wear)-grooveLight)*groom);`)
        .replace('#include <color_fragment>',`#include <color_fragment>
          float coverage=vPiste*vEdge;
          if(vEdge<.015||vPiste<.05)discard;
          float lane=vLat+sin(vAlong*.014)*.14;
          float seam=1.-smoothstep(.016,.105+fwidth(lane),abs(fract(lane/4.3+.5)-.5)*4.3);
          float grain=texture2D(uGroom,vec2(lane/3.65,vAlong/4.6)).r;
          float windPack=texture2D(roughnessMap,vWPos.xz*.13+vec2(.52,.83)).r;
          float track=lane-3.3*sin(vAlong*.052+.63)-1.4*sin(vAlong*.111);
          float twin=min(abs(track-.21),abs(track+.21));
          float edge=(1.-smoothstep(.02,.085+fwidth(track),twin))*(.55+.45*sin(vAlong*.073));
          float otherTrack=lane+3.9+2.3*sin(vAlong*.039+2.1);
          float oldEdge=(1.-smoothstep(.028,.13+fwidth(otherTrack),abs(abs(otherTrack)-.18)))*smoothstep(.1,.7,sin(vAlong*.034));
          float nearField=1.-smoothstep(19.,88.,distance(cameraPosition,vWPos));
          diffuseColor.rgb*=mix(vec3(.92,.954,.976),vec3(1.,.995,.975),coverage);
          diffuseColor.rgb*=1.+((grain-.75)*.47+(windPack-.936)*.31-seam*.072-edge*.20-oldEdge*.085)*coverage*nearField;`);
    };
    const patch = new THREE.Mesh(pg, patchMat);
    patch.receiveShadow = true;
    patch.visible = false;
    g.add(patch);

    /* piste edge furniture (schematic): marker poles + distance boards in trail colour */
    const poleItems = [], capItems = [];
    for (let s = 17; s <= tr.L - 8; s += 28) {
      for (const side of [-1, 1]) {
        const p = at(s, side * (PISTE_HALF + 1.5));
        poleItems.push({ p: p.clone(), scale: 1, yaw: 0 });
        capItems.push({ p: p.clone(), scale: 1, yaw: 0 });
      }
    }
    addIM(new THREE.CylinderGeometry(0.05, 0.075, 1.6, 5).translate(0, 0.8, 0),
      new THREE.MeshStandardMaterial({ color: 0x7d858d, roughness: 0.7 }), poleItems, true, null, g);
    addIM(new THREE.CylinderGeometry(.057,.061,.49,7).translate(0,1.43,0),
      new THREE.MeshBasicMaterial({ color: tr.key === "e1" ? 0xc25b36 : 0x41897b, toneMapped: false }), capItems, false, null, g);
    {
      const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.1, 5); postGeo.translate(0, 1.05, 0);
      const boardGeo = new THREE.BoxGeometry(1.5, 0.9, 0.08); boardGeo.translate(0, 1.95, 0);
      const stripeGeo = new THREE.BoxGeometry(1.5, 0.24, 0.1); stripeGeo.translate(0, 2.22, 0);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x6b7480, roughness: 0.7 });
      const boardMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.6 });
      const stripeMat = new THREE.MeshBasicMaterial({ color: tr.color, toneMapped: false });
      for (const s of [320, 380, 440]) {
        const p = at(s, PISTE_HALF + 2.5);
        const f = frameAt(s);
        const yaw = Math.atan2(-f.fx, -f.fz);
        const bg = new THREE.Group();
        const post = new THREE.Mesh(postGeo, postMat);
        const board = new THREE.Mesh(boardGeo, boardMat);
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        post.castShadow = board.castShadow = true;
        bg.add(post, board, stripe);
        const face=document.createElement('canvas');face.width=384;face.height=192;
        const ctx=face.getContext('2d');ctx.fillStyle='#263a3d';ctx.fillRect(0,0,384,192);
        ctx.fillStyle=tr.key==='e1'?'#d59172':'#85bba6';ctx.fillRect(0,0,14,192);
        ctx.fillStyle='#f6f2e8';ctx.font='bold 79px system-ui';ctx.fillText(tr.code,35,90);
        ctx.font='500 45px system-ui';ctx.fillText(tr.name,155,84);ctx.font='32px ui-monospace,monospace';ctx.fillText(s+' m',36,153);
        const faceTex=new THREE.CanvasTexture(face);faceTex.colorSpace=THREE.SRGBColorSpace;faceTex.anisotropy=4;
        const lettering=new THREE.Mesh(new THREE.PlaneGeometry(1.46,.73),new THREE.MeshBasicMaterial({map:faceTex}));
        lettering.position.set(0,1.94,.053);bg.add(lettering);

        bg.position.copy(p);
        bg.rotation.y = yaw;
        g.add(bg);
      }
    }

    const focus = pathPoint(tr, 380).clone();
    const fFwd = frameAt(380);
    focus.addScaledVector(new THREE.Vector3(fFwd.fx, 0, fFwd.fz), 30);
    focus.y = heightAt(focus.x, focus.z);

    return {
      group: g, patch, solids, focus, rejects,
      counts: { hero: place.hero.length, card: place.card.length, birch: place.birch.length, spruce: place.spruce.length, far: place.far.length },
    };
  }
  const assets = {};
  assets.e1 = buildAssets(ctxs.e1, 0, true, ctxs.f2);
  await breathe('closeup-e1');
  assets.f2 = buildAssets(ctxs.f2, 7000, false, ctxs.e1);
  await breathe('closeup-f2');
  group.add(assets.e1.group, assets.f2.group);

  /* ---------- whole-mountain forest sea for the bird's-eye vista ---------- */
  const vistaFar = [], vistaSpruce = [], practicePines = [], practiceBirches = [];
  if (bounds) {
    const SP = 13.8;
    let vi = 0;
    for (let z = bounds.Z_MIN + 8; z <= bounds.Z_MAX - 8; z += SP) {
      await pace();
      for (let x = bounds.X_MIN + 8; x <= bounds.X_MAX - 8; x += SP) {
        const i = vi++;
        const px = x + (rnd(i * 3 + 1) - 0.5) * 11, pz = z + (rnd(i * 3 + 2) - 0.5) * 11;
        if (inClearRect(px, pz)) continue;
        const y = heightAt(px, pz);
        const forest = landscape.forestAt(px,pz);
        if (forest < .18 || rnd(i*5+41) > forest) continue;
        const e = 12;
        const gx = (heightAt(px + e, pz) - heightAt(px - e, pz)) / (2 * e);
        const gz = (heightAt(px, pz + e) - heightAt(px, pz - e)) / (2 * e);
        if (Math.hypot(gx, gz) > 0.82) continue;
        const c1 = ctxs.e1.closest(px, pz), c2 = ctxs.f2.closest(px, pz);
        if (c1.d < 92 && c1.s < 1010) continue;   // E1 has its own rime/spruce/valley bands
        if (c2.d < 80) continue;                  // F2 has its own rime/spruce bands
        const cluster = 0.4 + 0.6 * THREE.MathUtils.smoothstep(rnd(Math.floor(px / 70) * 31 + Math.floor(pz / 70) * 7), 0.22, 0.6);
        const flank = c2.d < 110 || c1.d < 130;
        const valley = y + 800 < 905;
        const dens = flank || valley ? 0.9 : 0.72;
        if (rnd(i * 7 + 5) > dens * cluster) continue;
        const h = 7.2 + rnd(i * 11 + 3) * 10.6;
        const rec = { p: new THREE.Vector3(px, y, pz), scale: h / 9, yaw: rnd(i * 13 + 4) * 6.283, lean: (rnd(i * 17 + 8) - 0.5) * 0.08, variant: 0, wide: 1.7 };
        // These trees also appear at eye level from the carpet and practice lane.
        const practiceEdge = clearRects.some(r => Math.hypot(
          Math.max(r.x0 - px, 0, px - r.x1),
          Math.max(r.z0 - pz, 0, pz - r.z1),
        ) < 145);
        if (practiceEdge) {
          rec.scale *= 0.73;
          rec.wide = 1;
          rec.variant = rnd(i * 23 + 3) < 0.5 ? 0 : 1;
          (rnd(i * 11 + 5) < 0.22 ? practiceBirches : practicePines).push(rec);
        } else {
          (flank ? vistaSpruce : vistaFar).push(rec);
        }
      }
    }
  }
  await breathe('forest-rows');
  landscape.plant([...vistaSpruce,...vistaFar],false,group,addIM);
  landscape.plant([...practicePines,...practiceBirches],true,group,addIM);
  const vistaCount = vistaFar.length + vistaSpruce.length + practicePines.length + practiceBirches.length;

  const ridgeFog=new THREE.Color(0xbccfda);
  await breathe('forest-sea');
  /* ---------- winter sky: same fog colour at the horizon, natural light/dark above ---------- */
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(26500, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        sunDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
        uPhoto:{value:landscape.skyMap},
        uZen: { value: new THREE.Color(0x437fa6) },
        uHor: { value: ridgeFog },
        uTint: { value: new THREE.Color(1, 1, 1) }, uNight: { value: 0 },
      },
      vertexShader: `varying vec3 vDirW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vDirW = normalize(wp.xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `varying vec3 vDirW; uniform vec3 sunDir; uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uTint; uniform float uNight;
        uniform sampler2D uPhoto;
        void main(){
          vec3 ray=normalize(vDirW);
          float bearing=atan(sunDir.z,sunDir.x);
          float angle=atan(ray.z,ray.x)-bearing;
          vec2 uv=vec2(fract(angle/6.2831853+.61),clamp(asin(clamp(ray.y,-1.,1.))/3.14159265+.5,0.,1.));
          vec3 photo=texture2D(uPhoto,uv).rgb;
          float h=max(ray.y,0.);vec3 skylight=mix(uHor,uZen,pow(h,.45));
          vec3 col=mix(skylight,photo*vec3(.85,.94,1.07),.75*smoothstep(.003,.24,h));
          col=mix(uHor,col,smoothstep(-.035,.055,ray.y));
          col*=uTint;
          // Night: deep blue dome, a band of stars above the ridgeline.
          vec3 cell=floor(ray*520.);float star=step(.9975,fract(sin(dot(cell,vec3(12.99,78.23,37.71)))*43758.55))*smoothstep(.04,.3,ray.y);
          vec3 nightSky=mix(vec3(.010,.016,.034),vec3(.03,.05,.09),pow(1.-h,3.))+star*vec3(1.6,1.6,1.8);
          col=mix(col,nightSky,uNight);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = -1;
  sky.visible = false;
  scene.add(sky);

  /* ---------- drifting snow grains near the camera ---------- */
  const GRAINS = 240;
  const gPos = new Float32Array(GRAINS * 3);
  const gSeed = new Float32Array(GRAINS);
  for (let i = 0; i < GRAINS; i++) {
    gPos[i * 3] = (rnd(i + 501) - 0.5) * 60;
    gPos[i * 3 + 1] = rnd(i + 601) * 16 - 4;
    gPos[i * 3 + 2] = (rnd(i + 701) - 0.5) * 60;
    gSeed[i] = rnd(i + 801) * 6.28;
  }
  const grainGeo = new THREE.BufferGeometry();
  grainGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
  const grains = new THREE.Points(grainGeo, new THREE.PointsMaterial({
    color: 0xffffff, size: 0.07, transparent: true, opacity: 0.35, depthWrite: false, sizeAttenuation: true,
  }));
  grains.visible = false;
  grains.frustumCulled = false;
  scene.add(grains);
  let grainT = 0;
  function updateGrains(dt) {
    grainT += dt;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < GRAINS; i++) {
      let x = gPos[i * 3] + Math.sin(grainT * 0.7 + gSeed[i]) * 0.35 * dt + 0.5 * dt;
      let y = gPos[i * 3 + 1] - 0.35 * dt;
      let z = gPos[i * 3 + 2] + 0.3 * dt;
      if (x > 30) x -= 60; if (x < -30) x += 60;
      if (y < -6) y += 20; if (y > 14) y -= 20;
      if (z > 30) z -= 60; if (z < -30) z += 60;
      gPos[i * 3] = x; gPos[i * 3 + 1] = y; gPos[i * 3 + 2] = z;
    }
    grainGeo.attributes.position.needsUpdate = true;
    grains.position.set(cx, cy, cz);
  }

  /* ---------- drag-look parallax ---------- */
  const look = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0, dragging: false, lx: 0, ly: 0 };
  let watchingGear=false,gearPreset=false;
  const _y = new THREE.Vector3(0, 1, 0);
  function inspectGear(on,snap=false){
    watchingGear=gearPreset=on;look.yawT=0;look.pitchT=on?-1.48:0;
    if(snap){look.pitch=look.pitchT;look.yaw=0;}
  }
  const onDown = e => { if (!group.visible) return; look.dragging = true; look.lx = e.clientX; look.ly = e.clientY; };
  const onMove = e => {
    if (!look.dragging || !group.visible) return;
    gearPreset=false;
    look.yawT = THREE.MathUtils.clamp(look.yawT - (e.clientX - look.lx) * 0.0032, -0.6, 0.6);
    look.pitchT = THREE.MathUtils.clamp(look.pitchT + (e.clientY - look.ly) * (canInspectGear()?.0046:.0022), canInspectGear()?-1.92:-.16, 0.22);
    watchingGear=canInspectGear()&&look.pitchT<-.52;
    look.lx = e.clientX; look.ly = e.clientY;
  };
  const onUp = () => { look.dragging = false; };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel',onUp);
  const gazeOffset=new THREE.Vector3(),yawTarget=new THREE.Vector3();
  function orientCamera(cam,target) {
    gazeOffset.copy(target).sub(cam.position).applyAxisAngle(_y,look.yaw);
    const elevation=Math.atan2(gazeOffset.y,Math.hypot(gazeOffset.x,gazeOffset.z));
    // Read the bindings on steeper pistes but keep an uphill belt and a flat
    // piste comfortably in front of the wearer. Manual inspection extends slightly farther.
    const inspectAngle=THREE.MathUtils.degToRad(81.5)+.33*THREE.MathUtils.clamp(-elevation,0,.415);
    if(gearPreset)look.pitchT=-inspectAngle-elevation;
    cam.lookAt(yawTarget.copy(cam.position).add(gazeOffset));
    // Rotate around the skier's lateral axis so looking at the boots through vertical
    // keeps left and right stable, even when the local snow falls away steeply.
    cam.rotateX(THREE.MathUtils.clamp(look.pitch,(canInspectGear()?-inspectAngle-.10:-1.47)-elevation,1.1-elevation));
  }
  function update(dt) {
    const k = 1 - Math.exp(-8 * dt);
    look.yaw += (look.yawT - look.yaw) * k;
    look.pitch += (look.pitchT - look.pitch) * k;
    if (group.visible) { sky.position.copy(camera.position); updateGrains(dt); }
  }
  function setEnabled(on) {
    group.visible = on;
    sky.visible = on;
    grains.visible = on;
    if (!on) { look.yawT = 0; look.pitchT = 0; }
  }
  function setCloseup(key) {
    assets.e1.patch.visible = key === 'e1';
    assets.f2.patch.visible = key === 'f2';
  }
  function setSunDir(v) { sky.material.uniforms.sunDir.value.copy(v); }
  function setSky(tint, night, horizon) { sky.material.uniforms.uTint.value.copy(tint); sky.material.uniforms.uNight.value = night; if (horizon) sky.material.uniforms.uHor.value.copy(horizon); }
  function resetLook() { watchingGear=gearPreset=false;look.yaw = look.pitch = look.yawT = look.pitchT = 0; }
  function setLook(y, p) { gearPreset=false;watchingGear=p<-.52;look.yaw = look.yawT = y; look.pitch = look.pitchT = p; }
  const focusFor = key => assets[key].focus;

  /* ---------- QA: march the played centre ray against every crown of that trail ---------- */
  function audit(key = 'e1', eye = EYE) {
    const set = eye < 2.5 ? ctxs[key].camsSki : ctxs[key].cams;
    const cams = set.filter(c => c.s >= AUDIT_FROM && c.s <= AUDIT_TO);
    const solids = assets[key].solids;
    let blocked = 0, worst = null;
    for (const c of cams) {
      for (let d = 6; d <= 150; d += 1.5) {
        const px = c.x + c.rx * d, py = c.y + c.ry * d, pz = c.z + c.rz * d;
        for (const t of solids) {
          const dx = px - t.x, dz = pz - t.z;
          if (dx * dx + dz * dz < (t.r + 0.5) * (t.r + 0.5) && py > t.base && py < t.top) {
            blocked++;
            worst = { s: Math.round(c.s), d, x: t.x, z: t.z };
            break;
          }
        }
      }
    }
    return { trail: key, eye, cameras: cams.length, centerRayHits: blocked, worst, trees: solids.length };
  }

  return {
    group, snowBaseMat, inspectGear, setSky, lookingAtGear:()=>watchingGear, setEnabled, setCloseup, update, orientCamera, setSunDir, audit, resetLook, setLook, focusFor,
    treeCount: assets.e1.solids.length + assets.f2.solids.length + vistaCount,
    nearTreeCount: ['hero', 'card', 'birch', 'spruce'].reduce((n, k) => n + assets.e1.counts[k] + assets.f2.counts[k], 0),
    vistaCount,
    counts: { e1: assets.e1.counts, f2: assets.f2.counts, vistaFar: vistaFar.length, vistaSpruce: vistaSpruce.length, practice: practicePines.length + practiceBirches.length },
    dbg: { ctxs, assets },
    shadowFocus: assets.e1.focus,
    lookDebug: () => ({ yaw: look.yaw, pitch: look.pitch }),
  };
}
