import {createSlopeSide} from './slope-side.js';
import {createPost} from './post.js';
import { createSpeedFx } from './speed-fx.js';
import {villageNight} from './village-facades.js';
import {cursor,spray,stamp,roll,sfx,rec} from '../fx/fx.js';
import {soundToggle} from '../fx/sound.js';
soundToggle(document.querySelector('.vtop-actions'),{tone:'light'});soundToggle(document.querySelector('#reliefPanel .relief-nav'),{tone:'light'});
cursor();
import {mergeGeometries} from './merge-geometry.js';
import {createLift,buildVillage} from './lift-scene.js';
import {winterVillage,buildingsAndForecourts} from './village-ground.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSnowLayer } from './snow.js';
import { createSkier } from './skier.js';
import { createSlopeGauge } from './slope-gauge.js';
import { createPractice, PRACTICE_RECT, RIDE_SECONDS } from './practice.js';
import { resort, DEG, sampleTrail } from './resort.js';
import { getResortEntryUrl } from '../config/resorts.js';

const isMobile = matchMedia('(pointer: coarse)').matches || /Mobi|Android|iPhone|iPad|MicroMessenger/i.test(navigator.userAgent);
function setLoadingStage(text) {
  const el = document.getElementById('loadingStage');
  if (el) el.textContent = text;
}
/* Hydrate page branding & headings from active resort config (supports DIY resorts) */
{
  const cfg = resort.config || {};
  const displayName = cfg.name || resort.name || '雪场';
  document.title = `雪瞰 · ${displayName} 3D 雪场`;
  const bp = document.getElementById('brandPlace'); if (bp && cfg.regionSlash) bp.textContent = cfg.regionSlash;
  const hr = document.getElementById('headingRegion'); if (hr && cfg.region) hr.textContent = cfg.region;
  const ht = document.getElementById('headingTitle');
  if (ht && cfg.shortName && cfg.fullName) {
    const rest = cfg.fullName.startsWith(cfg.shortName) ? cfg.fullName.slice(cfg.shortName.length) : '';
    ht.innerHTML = rest ? `${cfg.shortName}<span>${rest}</span>` : cfg.fullName;
  }
  const hro = document.getElementById('headingRoman'); if (hro && cfg.roman) hro.textContent = cfg.roman;
  const rr = document.getElementById('reliefRegion'); if (rr && cfg.region) rr.textContent = cfg.region;
  const rrn = document.getElementById('reliefResortName'); if (rrn) rrn.textContent = displayName;
  const rrr = document.getElementById('reliefRegisterResort'); if (rrr) rrr.textContent = displayName;
  setLoadingStage(`正在展开${displayName}…`);
}

/* scene model: one shared terrain + per-trail line/profile, all from the handoff package */
const {
  heightAt, X0, Z0, DX, DZ, COLS, ROWS, REF, elev,
  X_MIN, X_MAX, Z_MIN, Z_MAX, Y_MIN, Y_MAX,
} = resort.terrain;
const profileById = resort.profileById;
const trails = resort.trails.map(t => ({
  ...t,
  pts: t.pts.map(p => new THREE.Vector3(p[0], p[1], p[2])),
}));

function pathPoint(tr, s, out = new THREE.Vector3()) {
  const { dist, pts } = tr;
  const ss = Math.max(0, Math.min(tr.L, s));
  let i = 0;
  while (i < dist.length - 2 && dist[i + 1] < ss) i++;
  const t = (ss - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i]);
  return out.copy(pts[i]).lerp(pts[i + 1], Math.min(1, Math.max(0, t)));
}
function elevAtDist(tr, s) {
  const { dist, prof } = tr;
  const ss = Math.max(0, Math.min(tr.L, s));
  let i = 0;
  while (i < dist.length - 2 && dist[i + 1] < ss) i++;
  const t = Math.min(1, Math.max(0, (ss - dist[i]) / Math.max(1e-6, dist[i + 1] - dist[i])));
  return prof.elevation_m[i] * (1 - t) + prof.elevation_m[i + 1] * t;
}

/* ---------------- renderer / scene ---------------- */
const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: isMobile ? 'default' : 'high-performance' });
} catch (err) {
  const loading = document.getElementById('loading');
  if (loading) loading.innerHTML = '<div style="max-width:300px;text-align:center;line-height:1.7">当前浏览器暂不支持 WebGL 3D 渲染。<br><small style="opacity:.7">建议在系统自带浏览器（Safari / Chrome）中打开。</small><br><a href="./" style="display:inline-block;margin-top:12px;color:#d14428">返回首页</a></div>';
  throw err;
}
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  const t = document.getElementById('toast');
  if (t) { t.textContent = '3D 画面暂时中断，正在恢复…'; t.hidden = false; }
});
canvas.addEventListener('webglcontextrestored', () => {
  renderer.shadowMap.needsUpdate = true;
  const t = document.getElementById('toast');
  if (t) { t.textContent = '3D 画面已恢复'; setTimeout(() => { t.hidden = true; }, 1800); }
});
// Bloom, tilt-shift, speed blur, vignette and grain for every 3D frame on this page (see post.js).
const post = createPost(renderer, { reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, mobile: isMobile }); post.warm();
let fxTurn=0;
renderer.setPixelRatio(rec?Math.max(2,window.devicePixelRatio):Math.min(window.devicePixelRatio,isMobile?1.5:2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe2e5e9);
scene.fog = new THREE.Fog(0xe2e5e9, 2600, 7500);

const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.28, 32000);

const hemi = new THREE.HemisphereLight(0xffffff, 0x8a9098, 0.25);
scene.add(hemi);
const SUN_TARGET = new THREE.Vector3(450, 100, -480);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.castShadow = true;
const shadowRes = isMobile ? 1024 : 2048;
sun.shadow.mapSize.set(shadowRes, shadowRes);
sun.shadow.camera.left = -2300; sun.shadow.camera.right = 2300;
sun.shadow.camera.top = 2300; sun.shadow.camera.bottom = -2300;
sun.shadow.camera.near = 200; sun.shadow.camera.far = 7000;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.4;
sun.target.position.copy(SUN_TARGET);
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.25);
fill.target.position.copy(SUN_TARGET);
scene.add(fill, fill.target);

const LIGHT_DEFAULT = { az: 225, el: 35 };
const LIGHT_REAL = { az: 249, el: 22 };
const lightByStyle = { gray: { ...LIGHT_DEFAULT }, real: { ...LIGHT_REAL } };
function updateSun(azDeg, elDeg, fillElDeg = 35, target = SUN_TARGET) {
  const az = azDeg * DEG, el = elDeg * DEG;
  const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  sun.position.copy(target).addScaledVector(d, 2600);
  const az2 = az + Math.PI, el2 = fillElDeg * DEG;
  fill.position.copy(target).addScaledVector(
    new THREE.Vector3(Math.sin(az2) * Math.cos(el2), Math.sin(el2), -Math.cos(az2) * Math.cos(el2)), 2600
  );
  fill.target.position.copy(target);
  renderer.shadowMap.needsUpdate = true;
  return d;
}
updateSun(LIGHT_DEFAULT.az, LIGHT_DEFAULT.el);

/* ---------------- terrain ---------------- */
const terrainGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(COLS * ROWS * 3);
  const col = new Float32Array(COLS * ROWS * 3);
  const cLow = new THREE.Color(0x9fa5ad), cHigh = new THREE.Color(0xf4f6f8), tmp = new THREE.Color();
  let k = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = X0 + c * DX, z = Z0 + r * DZ, y = elev[r][c] - REF;
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      const t = (y - Y_MIN) / (Y_MAX - Y_MIN);
      tmp.copy(cLow).lerp(cHigh, t);
      col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b;
      k += 3;
    }
  }
  const idx = [];
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      const a = r * COLS + c, b = a + 1, d = a + COLS, e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const uvArr = new Float32Array(COLS * ROWS * 2);
  for (let i = 0; i < COLS * ROWS; i++) { uvArr[i * 2] = pos[i * 3] * 0.02; uvArr[i * 2 + 1] = pos[i * 3 + 2] * 0.02; }
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  terrainGeo.setIndex(idx);
  terrainGeo.computeVertexNormals();
  const nrm = terrainGeo.attributes.normal;
  const colAttr = terrainGeo.attributes.color;
  for (let i = 0; i < nrm.count; i++) {
    const ny = Math.max(0, nrm.getY(i));
    const f = 0.45 + 0.55 * ny * ny;
    colAttr.setXYZ(i, colAttr.getX(i) * f, colAttr.getY(i) * f, colAttr.getZ(i) * f);
  }
}
const terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
const terrain = new THREE.Mesh(terrainGeo, terrainMat);
terrain.castShadow = true;
terrain.receiveShadow = true;
scene.add(terrain);

const studyBase=new THREE.Group();scene.add(studyBase);
/* skirt + base slab */
{
  const yBase = Y_MIN - 60;
  const loop = [];
  for (let c = 0; c < COLS; c++) loop.push([X0 + c * DX, elev[0][c] - REF, Z0]);
  for (let r = 1; r < ROWS; r++) loop.push([X_MAX, elev[r][COLS - 1] - REF, Z0 + r * DZ]);
  for (let c = COLS - 2; c >= 0; c--) loop.push([X0 + c * DX, elev[ROWS - 1][c] - REF, Z_MAX]);
  for (let r = ROWS - 2; r >= 1; r--) loop.push([X_MIN, elev[r][0] - REF, Z0 + r * DZ]);
  const pos = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], a[0], yBase, a[2]);
    pos.push(b[0], b[1], b[2], b[0], yBase, b[2], a[0], yBase, a[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const skirt = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8f959d, roughness: 1, side: THREE.DoubleSide }));
  studyBase.add(skirt);
  const base = new THREE.Mesh(
    new THREE.PlaneGeometry(16000, 16000),
    new THREE.MeshStandardMaterial({ color: 0xc2c7cd, roughness: 1 })
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = yBase - 0.5;
  base.receiveShadow = true;
  studyBase.add(base);
}

/* ---------------- trails ---------------- */
const labels = [];
const labelsEl = document.getElementById('labels');
function addLabel(text, cls, pos, dx = 0, dy = 0) {
  const interactive=cls.includes('clickable') || cls==='practice';
  const el=document.createElement(interactive?'button':'div');
  if(interactive)el.type='button';
  el.className = `lab ${cls}`;
  el.textContent = text;
  labelsEl.appendChild(el);
  const item = { el, pos: pos.clone(), dx, dy };
  labels.push(item);
  return item;
}

const pickMeshes = [];
const trailGroup = new THREE.Group();
scene.add(trailGroup);

for (const tr of trails) {
  // terrain-draped ribbon: no Frenet-frame twisting, hugs the DSM surface
  const buildRibbon = (width, lift, offsets = [0]) => {
    const pos = [], idx = [];
    const p = new THREE.Vector3(), q = new THREE.Vector3(), side = new THREE.Vector3();
    const prevU = new THREE.Vector3(1, 0, 0);
    const V = offsets.length * 2;
    const step = 4;
    let row = 0;
    for (let s = 0; s <= tr.L + 0.001; s += step) {
      const ss = Math.min(tr.L, s);
      pathPoint(tr, ss, p);
      pathPoint(tr, Math.min(tr.L, ss + 4), q);
      pathPoint(tr, Math.max(0, ss - 4), side);
      side.set(q.x - side.x, 0, q.z - side.z);
      if (side.lengthSq() < 1e-8) side.set(0, 0, 1);
      side.normalize();
      side.set(side.z, 0, -side.x);
      if (row > 0) side.lerp(prevU, 0.55).normalize();
      prevU.copy(side);
      for (const o of offsets) {
        const cx = p.x + side.x * o, cz = p.z + side.z * o;
        const hx = side.x * width / 2, hz = side.z * width / 2;
        pos.push(
          cx + hx, heightAt(cx + hx, cz + hz) + lift, cz + hz,
          cx - hx, heightAt(cx - hx, cz - hz) + lift, cz - hz
        );
      }
      if (row > 0) {
        for (let k = 0; k < offsets.length; k++) {
          const a = (row - 1) * V + k * 2, b = a + 1, c = row * V + k * 2, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
      row++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  tr.mat = new THREE.MeshBasicMaterial({ color: tr.color, transparent: true, side: THREE.DoubleSide, toneMapped: false });
  tr.tube = new THREE.Mesh(buildRibbon(2.6, 0.8), tr.mat);
  tr.tube.castShadow = false;
  trailGroup.add(tr.tube);

  tr.edgeMat = new THREE.MeshBasicMaterial({ color: tr.color, transparent: true, side: THREE.DoubleSide, toneMapped: false, opacity: 0.95 });
  tr.edges = new THREE.Mesh(buildRibbon(0.33, 0.85, [-2, 2]), tr.edgeMat);
  tr.edges.visible = false;
  trailGroup.add(tr.edges);

  const pick = new THREE.Mesh(
    buildRibbon(18, 1.4),
    new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
  );
  pick.userData.trailKey = tr.key;
  trailGroup.add(pick);
  pickMeshes.push(pick);

  // downhill direction cones
  tr.cones = new THREE.Group();
  const coneMat = new THREE.MeshBasicMaterial({ color: tr.color, transparent: true, toneMapped: false, side: THREE.DoubleSide });
  tr.coneMat = coneMat;
  const cp = new THREE.Vector3(), cq = new THREE.Vector3(), cd = new THREE.Vector3();
  for (let s = 60; s < tr.L - 40; s += 150) {
    pathPoint(tr, s, cp);
    pathPoint(tr, s + 12, cq);
    cd.copy(cq).sub(cp); cd.y = 0; cd.normalize();
    const sx = cd.z, sz = -cd.x;
    const at = (fwd, lat) => {
      const x = cp.x + cd.x * fwd + sx * lat + sx * 5;
      const z = cp.z + cd.z * fwd + sz * lat + sz * 5;
      return [x, heightAt(x, z) + 0.9, z];
    };
    const T = at(3, 0), M = at(-0.8, 0), L = at(-2.2, -2.2), Rr = at(-2.2, 2.2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...T, ...L, ...M, ...T, ...M, ...Rr], 3));
    g.computeVertexNormals();
    tr.cones.add(new THREE.Mesh(g, coneMat));
  }
  trailGroup.add(tr.cones);

  // start / end markers
  const mkGeo = new THREE.SphereGeometry(3.2, 12, 10);
  const startMk = new THREE.Mesh(mkGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }));
  startMk.position.copy(tr.pts[0]).setY(heightAt(tr.pts[0].x, tr.pts[0].z) + 3);
  const endMk = new THREE.Mesh(mkGeo, new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.4 }));
  const pe = tr.pts[tr.pts.length - 1];
  endMk.position.copy(pe).setY(heightAt(pe.x, pe.z) + 3);
  trailGroup.add(startMk, endMk);tr.markers=[startMk,endMk];

  const mid = pathPoint(tr, tr.L * 0.55);
  mid.y = heightAt(mid.x, mid.z) + 22;
  tr.labelMain = addLabel(`${tr.name} ${tr.code} · ${tr.label}`, `trail ${tr.css} clickable`, mid, tr.key === 'f2' ? -24 : 24, -6);
  tr.labelMain.el.addEventListener('click', () => descendToTrail(tr.key));
  tr.labelStart = addLabel(`起点 ${Math.round(tr.startElev)} m`, 'endpt', tr.pts[0].clone().setY(heightAt(tr.pts[0].x, tr.pts[0].z) + 10));
  tr.labelEnd = addLabel(`终点 ${Math.round(tr.endElev)} m`, 'endpt', pe.clone().setY(heightAt(pe.x, pe.z) + 10), tr.key === 'f2' ? -40 : 40, 6);
}

/* ---------------- lifts (ground alignment + schematic cable) ---------------- */
const liftGroup = new THREE.Group();
scene.add(liftGroup);
const LIFT_DEFS = (resort.config?.lifts || []).filter(def => profileById.has(def.lineId));
const liftViews=new Map();
for(const [i,def] of LIFT_DEFS.entries()){
  const pts=profileById.get(def.lineId).world_xyz_m.map(([x,y,z])=>new THREE.Vector3(x,heightAt(x,z),z));
  const seats = def.seats || (i===0?4:6);
  const lift=createLift(pts,seats,heightAt);
  liftViews.set(def.short,lift);liftGroup.add(lift.group);
  const mid=lift.base.clone().lerp(lift.top,i===0?.49:.64);mid.y=heightAt(mid.x,mid.z)+30;
  const lineLabel=addLabel(def.short+(seats===4?' · 四人吊椅':seats===6?' · 六人吊椅':' · 索道'),'lift line-name',mid,0,-10);lineLabel.el.dataset.liftName=def.short;
  for(const [key,p] of [['下站',lift.base],['上站',lift.top]]){
    const label=addLabel(def.short+' · '+key,'lift station',p.clone().add(new THREE.Vector3(0,12,0)));
    label.el.dataset.station=def.short+key;
  }
}
let hotelPos=null, villageSurface=null, developedGround=()=>false;
const villageParts=[], villageClay=new THREE.MeshStandardMaterial({color:0xbcc1bc,roughness:.93,side:THREE.DoubleSide});
function setVillageMaterials(detailed){
  for(const [mesh,finish] of villageParts)mesh.material=detailed?finish:villageClay;
}
function nearSkiArea(x,z) {
  const r=PRACTICE_RECT;
  if(x>r.x0-6&&x<r.x1+6&&z>r.z0-6&&z<r.z1+6)return true;
  return trails.some(tr=>tr.pts.some((b,i)=>{
    if(!i)return false;
    const a=tr.pts[i-1], dx=b.x-a.x, dz=b.z-a.z;
    const t=THREE.MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
    return (x-a.x-t*dx)**2+(z-a.z-t*dz)**2 < 18**2;
  }));
}
const villageAssets = resort.config?.assets;
const villageReady = (villageAssets?.buildings && villageAssets?.ground)
  ? Promise.all([villageAssets.buildings, villageAssets.ground].map(async url=>{
      const response=await fetch(url);if(!response.ok)throw Error(url+' '+response.status);
      return response.json();
    })).then(([records,ways])=>{
      developedGround=buildingsAndForecourts(records,ways);
      const village=buildVillage(records,heightAt);
      village.mesh.traverse(mesh=>{if(mesh.isMesh)villageParts.push([mesh,mesh.material]);});
      setVillageMaterials(realOn);scene.add(village.mesh);hotelPos=village.hotel;
      villageSurface=winterVillage(ways,heightAt,{X_MIN,X_MAX,Z_MIN,Z_MAX},nearSkiArea);
      villageSurface.visible=realOn;scene.add(villageSurface);
      if(hotelPos&&villageAssets.hotelLabel){const l=addLabel(villageAssets.hotelLabel,'lift station',hotelPos);l.el.dataset.station='柏悦';}
    }).catch(err=>console.error(err))
  : Promise.resolve();
/* ---------------- scale reference kit (schematic, same dimensions on both trails) ---------------- */
const rnd = i => { const x = Math.sin(i * 127.1 + 13.7) * 43758.5453; return x - Math.floor(x); };
const refGroup = new THREE.Group();
scene.add(refGroup);
const _m4 = new THREE.Matrix4(), _qId = new THREE.Quaternion(), _one = new THREE.Vector3(1, 1, 1);
const _pos = new THREE.Vector3(), _dir = new THREE.Vector3(), _sid = new THREE.Vector3(), _p2 = new THREE.Vector3();
const inst = { tree: [], trunk: [], pole: [], cap: [], post: [], board: [], stripe: { f2: [], e1: [] } };

function lateral(tr, s, lat, out) {
  pathPoint(tr, s, _pos);
  pathPoint(tr, Math.min(tr.L, s + 6), _p2);
  _dir.set(_p2.x - _pos.x, 0, _p2.z - _pos.z).normalize();
  _sid.set(_dir.z, 0, -_dir.x);
  out.set(_pos.x + _sid.x * lat, 0, _pos.z + _sid.z * lat);
  out.y = heightAt(out.x, out.z);
  return out;
}
const _at = new THREE.Vector3();
for (const [ti, tr] of trails.entries()) {
  let k = 0;
  for (let s = 25; s < tr.L - 15; s += 34, k++) {
    const sideSign = k % 2 ? 1 : -1;
    const lat = sideSign * (10 + rnd(k + ti * 97) * 6);
    lateral(tr, s, lat, _at);
    inst.tree.push(_at.clone()); inst.trunk.push(_at.clone());
    if (rnd(k * 3 + ti) > 0.62) {
      lateral(tr, s + 5, lat + sideSign * 2.6, _at);
      inst.tree.push(_at.clone()); inst.trunk.push(_at.clone());
    }
  }
  for (let s = 10; s < tr.L - 8; s += 20) {
    for (const lat of [-6, 6]) {
      lateral(tr, s, lat, _at);
      inst.pole.push(_at.clone()); inst.cap.push(_at.clone());
    }
  }
  for (const s of [80, 320, 440, tr.L - 60]) {
    lateral(tr, s, 7, _at);
    pathPoint(tr, s, _pos); pathPoint(tr, s + 6, _p2);
    _dir.set(_p2.x - _pos.x, 0, _p2.z - _pos.z).normalize();
    const yaw = Math.atan2(-_dir.x, -_dir.z);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    inst.post.push({ p: _at.clone(), q });
    inst.board.push({ p: _at.clone(), q });
    inst.stripe[tr.key].push({ p: _at.clone(), q });
  }
}
function makeInstanced(geo, mat, items, yOffset = 0) {
  if (!items.length) return null;
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => {
    const p = it.p ?? it;
    const q = it.q ?? _qId;
    _m4.compose(_pos.set(p.x, p.y + yOffset, p.z), q, _one);
    mesh.setMatrixAt(i, _m4);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  refGroup.add(mesh);
  return mesh;
}
{
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.32, 2.4, 6); trunkGeo.translate(0, 1.2, 0);
  const c1 = new THREE.ConeGeometry(2.6, 4.2, 7); c1.translate(0, 4.3, 0);
  const c2 = new THREE.ConeGeometry(2.0, 3.4, 7); c2.translate(0, 6.2, 0);
  const c3 = new THREE.ConeGeometry(1.4, 2.8, 7); c3.translate(0, 8.2, 0);
  const foliageGeo = mergeGeometries([c1, c2, c3]);
  makeInstanced(foliageGeo, new THREE.MeshStandardMaterial({ color: 0x6f7d72, roughness: 0.9 }), inst.tree);
  makeInstanced(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5d564c, roughness: 0.95 }), inst.trunk);
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.13, 3.5, 5); poleGeo.translate(0, 1.75, 0);
  makeInstanced(poleGeo, new THREE.MeshStandardMaterial({ color: 0x878d94, roughness: 0.7 }), inst.pole);
  const capGeo = new THREE.SphereGeometry(0.24, 6, 5); capGeo.translate(0, 3.55, 0);
  makeInstanced(capGeo, new THREE.MeshBasicMaterial({ color: 0xe0a437, toneMapped: false }), inst.cap);
  const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.2, 5); postGeo.translate(0, 1.1, 0);
  makeInstanced(postGeo, new THREE.MeshStandardMaterial({ color: 0x6b7480, roughness: 0.7 }), inst.post);
  const boardGeo = new THREE.BoxGeometry(1.5, 0.9, 0.08); boardGeo.translate(0, 2.0, 0);
  makeInstanced(boardGeo, new THREE.MeshStandardMaterial({ color: 0xe8eaec, roughness: 0.6 }), inst.board);
  const stripeGeo = new THREE.BoxGeometry(1.5, 0.24, 0.1); stripeGeo.translate(0, 2.28, 0);
  for (const tr of trails) {
    makeInstanced(stripeGeo, new THREE.MeshBasicMaterial({ color: tr.color, toneMapped: false }), inst.stripe[tr.key]);
  }
}

// The base station is the geographic anchor for the end-of-run look.
const primaryLift = liftViews.get('白虎索') || [...liftViews.values()][0];
const landmarkTop = (primaryLift ? primaryLift.base.clone() : trails[0].pts[trails[0].pts.length - 1].clone()).add(new THREE.Vector3(0, 7, 0));
/* ---------------- beginner practice area: magic carpet + practice slope (3D 示意) ---------------- */
const practice = createPractice({ scene, heightAt });
const PRACTICE_CENTER = new THREE.Vector3(790, heightAt(790, 145), 145);
const practiceLabel = addLabel('新手练习区 · 3D 示意', 'practice', practice.labelPos, 0, -18);
practiceLabel.el.addEventListener('click', () => enterPractice());
let skier = null;
let skierQueue = null;
const pisteGuests=[];
function vergeStation(route,distance,index){
  const p=pathPoint(route,distance),q=pathPoint(route,distance+3);
  const yaw=Math.atan2(q.x-p.x,q.z-p.z),preferred=index%2?-1:1;
  for(const offset of [10.6,13.3,16.5,20.5,25])for(const sign of [preferred,-preferred]){
    const x=p.x+Math.cos(yaw)*offset*sign,z=p.z-Math.sin(yaw)*offset*sign;
    const clear=trails.every(tr=>tr.pts.every((b,j)=>{
      if(!j)return true;
      const a=tr.pts[j-1],dx=b.x-a.x,dz=b.z-a.z;
      const t=THREE.MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
      return (x-a.x-t*dx)**2+(z-a.z-t*dz)**2>=9.6**2;
    }));
    if(clear)return {x,z,yaw:yaw+.25*sign};
  }
  return null;
}
createSkier().then(s => {
  skier = s;
  const verge=vergeStation(trails.find(t=>t.key==='e1'),320,1);
  if(verge){s.group.position.set(verge.x,heightAt(verge.x,verge.z),verge.z);s.group.rotation.y=verge.yaw;}
  s.group.userData.atVerge=Boolean(verge);s.group.visible=Boolean(verge);scene.add(s.group,s.rider);
  skierQueue = s.group.clone();
  skierQueue.visible = true;
  skierQueue.position.copy(practice.queuePos);
  skierQueue.rotation.y = Math.atan2(-1, 0) + 0.3;
  scene.add(skierQueue);
  function guest(x,z,heading,color,scale=.96){
    const person=s.group.clone();person.visible=true;person.position.set(x,heightAt(x,z),z);
    person.rotation.y=heading;person.scale.setScalar(scale);
    for(const mesh of person.children){if(mesh.material.color.getHex()===s.look.suit){mesh.material=mesh.material.clone();mesh.material.color.setHex(color);}}
    scene.add(person);
  }
  for(const route of trails){
    for(const [index,d] of [487,618,735].entries()){
      const loc=vergeStation(route,d,index);if(!loc)continue;
      guest(loc.x,loc.z,loc.yaw,[0xa34034,0x305669,0xbaa350][index]);
      pisteGuests.push({x:loc.x,z:loc.z});
    }
  }
  guest(800,137.5,1.18,0x3f7882);guest(817,132.6,1.4,0xaa593e);
  // Ski school on the practice slope: lit, shadowed figures instead of photo billboards.
  for(const {x,z,toward,scale,color} of practice.school)guest(x,z,Math.atan2(toward[0]-x,toward[1]-z),color,scale);

  scene.add(camera);

});

function setPreviewVisuals(on) {
  for (const tr of trails) {
    tr.tube.visible = !on;
    tr.edges.visible = on;
  }
}

/* ---------------- winter snow style: bird's-eye vista (orbit) + close-up (preview) ---------------- */
let realLayer = null;
let realOn = false;
let realPending = null;
let shadowWide = null;
const FOG_GRAY = new THREE.Fog(0xe2e5e9, 2600, 7500);
const FOG_REAL = new THREE.Fog(0xb7cddc, 430, 7600);
const BG_GRAY = new THREE.Color(0xe2e5e9);
const isVista = () => state.style === 'real' && state.mode === 'orbit';

function configureShadow(wide,anchor=null) {
  shadowWide = wide;
  const target = wide ? SUN_TARGET : anchor || (state.mode === 'practice' ? PRACTICE_CENTER : realLayer.focusFor(state.selected));
  sun.shadow.normalBias=wide?.40:.085;
  sun.target.position.copy(target);
  const d = updateSun(lightByStyle.real.az, lightByStyle.real.el, 40, target);
  realLayer.setSunDir(d);
  const sc = sun.shadow.camera;
  if (wide) { sc.left = -2300; sc.right = 2300; sc.top = 2300; sc.bottom = -2300; sc.near = 200; sc.far = 7000; }
  else { sc.left = -200; sc.right = 200; sc.top = 200; sc.bottom = -200; sc.near = 1200; sc.far = 4000; }
  sc.updateProjectionMatrix();
  renderer.shadowMap.needsUpdate = true;
}

function applyStyle() {
  realOn = state.style === 'real' && !!realLayer;
  const closeup = realOn && state.mode === 'preview';
  refGroup.visible = !realOn;
  if(villageSurface)villageSurface.visible=realOn;
  setVillageMaterials(realOn);
  studyBase.visible=!realOn;
  for(const id of ['sunAz','sunEl','sunReset'])document.getElementById(id).disabled=!!state.seg;
  trailGroup.visible = !closeup && !activeStation;
  liftGroup.visible = document.getElementById('togLifts').checked;
  terrain.material = realOn ? realLayer.snowBaseMat : terrainMat;
  if (realLayer) {
    realLayer.setEnabled(realOn);
    realLayer.setCloseup(closeup ? state.selected : null);   // corduroy only reads up close; from afar the tinted ribbon marks the piste
  }
  if (isVista()) for (const tr of trails) tr.edges.visible = tr.key === state.selected;
  document.body.classList.toggle('vista', isVista());
  for(const lift of liftViews.values())lift.guide.visible=state.mode==='orbit' && (activeStation==='总览'||(!realOn && !activeStation));
  if (realOn) {
    sun.color.set(0xfff2e5); sun.intensity = 3.32;
    hemi.color.set(0xc0d7ee); hemi.groundColor.set(0xe8eef2); hemi.intensity = 1.05;
    fill.color.set(0xe3eaf3); fill.intensity = 0.39;
    configureShadow(!closeup);
    scene.fog = FOG_REAL;
    scene.background = null;
    renderer.toneMappingExposure = 1.0;
    applyAtmosphere();
  } else {
    sun.color.set(0xfff1dc); sun.intensity = 2.6;
    hemi.color.set(0xffffff); hemi.groundColor.set(0x8a9098); hemi.intensity = 0.25;
    fill.color.set(0xdfe8ff); fill.intensity = 0.25;
    shadowWide = null;
    updateSun(lightByStyle.gray.az, lightByStyle.gray.el);
    sun.target.position.copy(SUN_TARGET);
    const sc = sun.shadow.camera;
    sc.left = -2300; sc.right = 2300; sc.top = 2300; sc.bottom = -2300;
    sc.near = 200; sc.far = 7000;
    sc.updateProjectionMatrix();
    scene.fog = FOG_GRAY;
    scene.background = BG_GRAY;
    renderer.toneMappingExposure = 1.0;
  }
  renderer.shadowMap.needsUpdate = true;
  const light=lightByStyle[realOn?'real':'gray'];
  sunAz.value=light.az;sunEl.value=light.el;
  document.getElementById('sunAzVal').textContent=light.az+'°';document.getElementById('sunElVal').textContent=light.el+'°';
  syncDock();
  const sb = document.getElementById('styleBtn');
  if (sb) sb.textContent = realOn ? '切换白模' : '切换雪景';
  document.getElementById('surfaceMode').textContent=realOn?'地形白模':'冬季雪景';
  const pb = document.getElementById('previewRealBtn');
  if (pb) pb.classList.toggle('active', state.style === 'real');
  const chip = document.querySelector('.chip-gray');
  if (chip) chip.textContent = realOn ? 'DSM ≈30m · 雪景' : 'DSM ≈30m · 灰模';
}

function ensureReal() {
  if (realLayer) return Promise.resolve(realLayer);
  if (realPending) return realPending;
  realPending = (async () => {

    try {
      setLoadingStage(`正在载入${resort.config?.name || resort.name}雪景与林线…`);
      await villageReady;performance.mark('snow:assemble');
      realLayer = await createSnowLayer({
        scene, heightAt, trails, pathPoint, camera, canvas,
        bounds: { X_MIN, X_MAX, Z_MIN, Z_MAX },
        clearRects: [PRACTICE_RECT], developedGround, sightLine, canInspectGear:()=>state.mode==='preview'&&isFP()||onPracticeGear(),
      });
    } catch (err) {
      console.error(err);
      toast('雪景生成失败，保留灰模');
      state.style = 'gray';
    }
    realPending = null;performance.mark('snow:ready');
    return realLayer;
  })();
  return realPending;
}

async function setStyle(style, enterAt = null) {
  state.style = style;
  if (style === 'real') {
    await ensureReal();
    if (state.mode !== 'preview') enterPreview(enterAt != null ? enterAt : (state.s || 380), false);
  }
  applyStyle();
  syncHud();
}

/* ---------------- time of day + night skiing ---------------- */
// day: null = the default afternoon light; 0 dawn → .5 noon → 1 dusk. night: 0..1.
// Default light: low morning sun (az ~122°, el ~7°) roughly down both skiable runs, so first person is backlit.
const atmos={day:.025,night:0,nightGoal:0,sweep:null,mood:0};
const C=(h)=>new THREE.Color(h);
const MOOD_SUN=C(0xffa462),MOOD_HEMI=C(0x7d96cc),MOOD_FOG=C(0xb89c9a),MOOD_TINT=new THREE.Color(1.03,.93,.9);
const BASE={sun:C(0xfff2e5),hemi:C(0xc0d7ee),hemiGround:C(0xe8eef2),fill:C(0xe3eaf3),fog:C(0xb7cddc)};
const _c=new THREE.Color(),_tint=new THREE.Color();
function dayLight(t){
  const arc=Math.sin(Math.PI*t),warm=Math.pow(1-arc,1.2),dusk=t>.5;
  return {az:118+140*t,el:4+38*arc,warm,
    sun:_c.copy(BASE.sun).lerp(C(dusk?0xff9a4a:0xffb98a),warm).clone(),sunI:2.3+1.0*arc,
    hemi:BASE.hemi.clone().lerp(C(dusk?0xe9bfa2:0xa2b9e6),warm*.8),
    fog:BASE.fog.clone().lerp(C(dusk?0xe9c4a6:0xd6c2bd),warm*.85),
    tint:new THREE.Color(1,1,1).lerp(dusk?new THREE.Color(1.18,.86,.7):new THREE.Color(.97,.95,1.03),warm)};
}
// Lamp posts both sides of the two skiable runs, every 24 m, with a warm pool on the snow.
const lamps=new THREE.Group();lamps.visible=false;scene.add(lamps);
{
  const spots=[];
  for(const tr of trails)for(let s=12;s<tr.L-6;s+=24){
    const p=pathPoint(tr,s),q=pathPoint(tr,Math.min(tr.L,s+3)),dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz)||1;
    for(const side of [-1,1]){const x=p.x-dz/l*11.5*side,z=p.z+dx/l*11.5*side;spots.push([x,heightAt(x,z),z]);}
  }
  const m=new THREE.Matrix4(),poleGeo=new THREE.CylinderGeometry(.07,.1,5.2,6);poleGeo.translate(0,2.6,0);
  const poles=new THREE.InstancedMesh(poleGeo,new THREE.MeshStandardMaterial({color:0x2a2f33,roughness:.7}),spots.length);
  const bulbs=new THREE.InstancedMesh(new THREE.SphereGeometry(.34,10,8),new THREE.MeshBasicMaterial({color:new THREE.Color(7,4.6,2.4)}),spots.length);
  const glowCanvas=document.createElement('canvas');glowCanvas.width=glowCanvas.height=64;
  {const g=glowCanvas.getContext('2d'),r=g.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,200,130,1)');r.addColorStop(.45,'rgba(255,170,90,.35)');r.addColorStop(1,'rgba(255,150,70,0)');g.fillStyle=r;g.fillRect(0,0,64,64);}
  const poolMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(glowCanvas),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-4,color:new THREE.Color(1.3,1.1,.9)});
  const poolGeo=new THREE.PlaneGeometry(17,17);poolGeo.rotateX(-Math.PI/2);
  const pools=new THREE.InstancedMesh(poolGeo,poolMat,spots.length);
  spots.forEach(([x,y,z],i)=>{m.makeTranslation(x,y,z);poles.setMatrixAt(i,m);m.makeTranslation(x,y+5.25,z);bulbs.setMatrixAt(i,m);m.makeTranslation(x,y+.25,z);pools.setMatrixAt(i,m);});
  for(const im of [poles,bulbs,pools]){im.frustumCulled=false;lamps.add(im);}
  lamps.userData={bulbs,poolMat};
}
// Giant trail name painted into the snow ahead of the landing point (like race-course dye).
// It reads from the air during the last part of the flight, then fades as the skier runs over it.
const speedFx=createSpeedFx(scene,{heightAt});
const slopeName={mesh:null,s0:0,len:0,key:null,land:0};
function clearSlopeName(){if(!slopeName.mesh)return;scene.remove(slopeName.mesh);slopeName.mesh.geometry.dispose();slopeName.mesh.material.map.dispose();slopeName.mesh.material.dispose();slopeName.mesh=null;}
function paintSlopeName(tr,s){
  clearSlopeName();
  const s0=s+16,len=Math.min(130,tr.L-s0-10);if(len<50)return;
  const W=32,N=64,M=8,pos=[],uv=[],idx=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  for(let i=0;i<=N;i++){
    const ss=s0+len*i/N;pathPoint(tr,ss,c);pathPoint(tr,Math.max(0,ss-8),a);pathPoint(tr,Math.min(tr.L,ss+8),b);
    let dx=b.x-a.x,dz=b.z-a.z;const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
    for(let j=0;j<=M;j++){const u=j/M,o=(u-.5)*W,x=c.x-dz*o,z=c.z+dx*o;pos.push(x,heightAt(x,z)+.14,z);uv.push(u,i/N);}
  }
  for(let i=0;i<N;i++)for(let j=0;j<M;j++){const q=i*(M+1)+j;idx.push(q,q+M+1,q+1,q+1,q+M+1,q+M+2);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
  const cv=document.createElement('canvas');cv.width=1024;cv.height=2048;
  const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const hex='#'+tr.color.toString(16).padStart(6,'0');
  const draw=()=>{
    const g=cv.getContext('2d');g.clearRect(0,0,2048,2048);g.fillStyle=hex;g.textAlign='center';g.textBaseline='alphabetic';
    // Far end (top of the canvas) carries the code; the name, stretched tall like road lettering,
    // fills the rest so it survives the low viewing angle.
    g.save();g.translate(512,330);g.scale(1,1.5);g.font='600 220px "Barlow Condensed","Avenir Next Condensed",sans-serif';g.fillText(tr.code,0,0);g.restore();
    const name=tr.name,n=[...name].length,F=Math.min(520,980/n*1.04);g.font=`400 ${F}px "Skivista Display","PingFang SC",sans-serif`;
    g.save();g.translate(512,2010);g.scale(Math.min(1,980/g.measureText(name).width),1560/(F*.9));g.fillText(name,0,0);g.restore();
    // Dye soaks unevenly into snow: knock out speckles so the surface shows through.
    g.globalCompositeOperation='destination-out';
    for(let k=0;k<9000;k++){const r=Math.random()**2.4*7+.6;g.globalAlpha=.25+Math.random()*.6;g.beginPath();g.arc(Math.random()*1024,Math.random()*2048,r,0,7);g.fill();}
    g.globalAlpha=1;g.globalCompositeOperation='source-over';tex.needsUpdate=true;
  };
  draw();document.fonts?.load('400 200px "Skivista Display"').then(draw).catch(()=>{});
  const mat=new THREE.MeshLambertMaterial({map:tex,transparent:true,opacity:.9,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6});
  const mesh=new THREE.Mesh(geo,mat);mesh.renderOrder=2;mesh.frustumCulled=false;scene.add(mesh);
  Object.assign(slopeName,{mesh,s0,len,key:tr.key,land:s});
  // Compile now (parallel, off the main thread where supported): the flight shows the live scene ~1.2 s later.
  {const prev=renderer.getRenderTarget();renderer.setRenderTarget(post.enabled?post.target:null);renderer.compileAsync(mesh,camera,scene).catch(()=>{});renderer.setRenderTarget(prev);}
}
// Sun glare: project the sun into the frame; hide it when terrain blocks the line of sight.
const glare={v:0},_sd=new THREE.Vector3(),_sp=new THREE.Vector3();
function stepGlare(dt){
  let goal=0;
  if(realOn&&state.mode==='preview'&&!sideView.active&&!gauge.active){
    const az=lightByStyle.real.az*DEG,el=lightByStyle.real.el*DEG;_sd.set(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));
    _sp.copy(camera.position).addScaledVector(_sd,4000).project(camera);
    const ahead=_sd.dot(camera.getWorldDirection(_sp.clone()))>0;
    if(ahead){
      const edge=Math.max(Math.abs(_sp.x),Math.abs(_sp.y));
      goal=(1-THREE.MathUtils.smoothstep(edge,1.05,1.45))*(1-atmos.night);
      for(let i=1;i<=22&&goal>0;i++){const d=i*i*5,x=camera.position.x+_sd.x*d,z=camera.position.z+_sd.z*d,y=camera.position.y+_sd.y*d;if(x<X_MIN||x>X_MAX||z<Z_MIN||z>Z_MAX)break;if(heightAt(x,z)+(d<25?.5:d<250?6:2)>y){goal=0;glare.hit=[i,d];}}
      post.sun(_sp.x*.5+.5,_sp.y*.5+.5);
    }
  }
  glare.v+=(goal-glare.v)*(1-Math.exp(-dt*5));
}
function stepSlopeName(){
  const m=slopeName.mesh;if(!m)return;
  if(state.mode!=='preview'||selTrail().key!==slopeName.key){clearSlopeName();return;}
  // Gone within the first ~12 m, before the skier reaches the lettering (it starts 16 m ahead):
  // half-faded dye seen at a grazing angle reads as a pink stain.
  const k=THREE.MathUtils.smoothstep(state.s-slopeName.land,1,12);
  m.material.opacity=.9*(1-k);if(k>=1)clearSlopeName();
}
// Something for the eye on the open snow: a lead skier a dozen metres ahead carving wide S-turns,
// and the twin tracks of that line running on down the run. Decoration only (not trail data);
// the line is the camera's own weave, widened, so the viewer follows it through every turn.
const lead={grp:null,track:null,key:null,from:0,emit:0};
const _la=new THREE.Vector3(),_lb=new THREE.Vector3(),_lp=new THREE.Vector3(),_lq=new THREE.Vector3();
const leadPull=(tr,s)=>THREE.MathUtils.smoothstep(s,tr.L-60,tr.L-10);   // pulls over to the side before the finish
function leadPoint(tr,s,out){
  pathPoint(tr,Math.max(0,s-2),_la);pathPoint(tr,Math.min(tr.L,s+2),_lb);
  let dx=_lb.x-_la.x,dz=_lb.z-_la.z;const l=Math.hypot(dx,dz)||1;dx/=l;dz/=l;
  const pull=leadPull(tr,s),o=3.4*Math.sin((s-320)*.084)*(1-pull)+13*pull;
  pathPoint(tr,s,out);out.x+=dz*o;out.z-=dx*o;out.y=heightAt(out.x,out.z);return out;
}
function clearLead(){if(lead.track){scene.remove(lead.track);lead.track.geometry.dispose();lead.track.material.dispose();lead.track=null;}lead.key=null;if(lead.grp)lead.grp.visible=false;}
function buildLead(tr,from){
  clearLead();
  const a=Math.max(0,from-4),b=tr.L-9,n=Math.max(2,Math.floor(b-a)),pos=[],idx=[];
  for(let i=0;i<=n;i++){
    const ss=a+(b-a)*i/n;leadPoint(tr,ss,_lp);leadPoint(tr,ss+1,_lq);
    let tx=_lq.x-_lp.x,tz=_lq.z-_lp.z;const l=Math.hypot(tx,tz)||1;tx/=l;tz/=l;
    // Edges bite hardest at the apex of each turn: the grooves widen there.
    const w=(.03+.065*Math.abs(Math.sin((ss-320)*.084)))*(1-.6*leadPull(tr,ss));
    for(const ski of [-.17,.17])for(const e of [-1,1]){const o=ski+e*w,x=_lp.x+tz*o,z=_lp.z-tx*o;pos.push(x,heightAt(x,z)+.05,z);}
  }
  for(let i=0;i<n;i++)for(const k of [0,2]){const q=i*4+k;idx.push(q,q+4,q+1,q+1,q+4,q+5);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);
  const mat=new THREE.MeshBasicMaterial({color:0x7389b4,transparent:true,opacity:.55,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
  lead.track=new THREE.Mesh(geo,mat);lead.track.renderOrder=1;lead.track.frustumCulled=false;scene.add(lead.track);
  lead.key=tr.key;lead.from=from;lead.a=a;lead.per=n/(b-a);lead.n=n;
  {const prev=renderer.getRenderTarget();renderer.setRenderTarget(post.enabled?post.target:null);renderer.compileAsync(lead.track,camera,scene).catch(()=>{});renderer.setRenderTarget(prev);}
}
function stepLead(dt){
  const on=state.mode==='preview'&&isFP()&&realOn&&state.phase==='follow';
  if(!on){if(lead.key)clearLead();return;}
  const tr=selTrail();
  if(lead.key!==tr.key||state.s<lead.from-2)buildLead(tr,state.s);
  // The grooves exist only where the lead skier has already been.
  lead.track.geometry.setDrawRange(0,12*THREE.MathUtils.clamp(Math.floor((state.s+13+1.5*Math.sin(state.runT*.45)-lead.a)*lead.per),0,lead.n));
  if(!lead.grp&&skier){lead.grp=skier.group.clone();lead.grp.rotation.order='YXZ';scene.add(lead.grp);}
  if(!lead.grp)return;
  const ls=state.s+13+1.5*Math.sin(state.runT*.45);
  lead.grp.visible=!reducedMotion&&ls<tr.L-9;
  if(!lead.grp.visible)return;
  leadPoint(tr,ls,_lp);leadPoint(tr,ls+1.5,_lq);
  const fx=_lq.x-_lp.x,fz=_lq.z-_lp.z,fl=Math.hypot(fx,fz)||1,ph=Math.sin((ls-320)*.084)*(1-leadPull(tr,ls));
  lead.grp.position.copy(_lp);
  lead.grp.rotation.set(-.12,Math.atan2(fx,fz),.4*ph);   // crouched a little, leaning into the turn
  // Powder off the outside edge, most at the apex.
  if(state.playing){
    lead.emit+=dt*230*Math.abs(ph)*Math.min(1,state.ramp*state.speed);
    const n=Math.floor(lead.emit);lead.emit-=n;
    if(n)speedFx.puff(_lp.x,_lp.y+.08,_lp.z,fx/fl,fz/fl,Math.sign(ph)||1,paceFor(tr,ls)*state.speed,n);
  }
}
const MOON=C(0x8ea6d8),NIGHT_HEMI=C(0x2a3d66),NIGHT_GROUND=C(0x141c2c),NIGHT_FOG=C(0x0b1322);
function applyAtmosphere(){
  if(!realOn||!realLayer)return;
  sun.color.copy(BASE.sun);sun.intensity=3.32;hemi.color.copy(BASE.hemi);hemi.groundColor.copy(BASE.hemiGround);hemi.intensity=1.05;
  fill.color.copy(BASE.fill);fill.intensity=.39;FOG_REAL.color.copy(BASE.fog);_tint.setRGB(1,1,1);
  if(atmos.day!=null){
    const L=dayLight(atmos.day);lightByStyle.real.az=L.az;lightByStyle.real.el=L.el;
    sun.color.copy(L.sun);sun.intensity=L.sunI;hemi.color.copy(L.hemi);FOG_REAL.color.copy(L.fog);_tint.copy(L.tint);
  }
  // Whole-mountain view: harder, warmer low sun and deeper blue shade, so the overview reads
  // like the dusk selection page instead of a pale grey model.
  if(atmos.mood){sun.intensity*=1.32;sun.color.lerp(MOOD_SUN,.4);hemi.intensity*=.58;hemi.color.lerp(MOOD_HEMI,.55);fill.intensity*=.6;FOG_REAL.color.lerp(MOOD_FOG,.45);_tint.multiply(MOOD_TINT);}
  const n=atmos.night;
  if(n>0){
    sun.intensity*=1-.86*n;sun.color.lerp(MOON,n);hemi.intensity=THREE.MathUtils.lerp(hemi.intensity,.3,n);
    hemi.color.lerp(NIGHT_HEMI,n);hemi.groundColor.lerp(NIGHT_GROUND,n);fill.intensity*=1-.75*n;FOG_REAL.color.lerp(NIGHT_FOG,n);
  }
  realLayer.setSky(_tint,n,FOG_REAL.color);villageNight.value=n;document.body.classList.toggle('night-ski',n>.45);
  lamps.visible=n>.02;lamps.userData.bulbs.material.color.setRGB(7*n,4.6*n,2.4*n);lamps.userData.poolMat.opacity=n;
  const d=updateSun(lightByStyle.real.az,lightByStyle.real.el,40,sun.target.position.clone());realLayer.setSunDir(d);
}
function startDaySweep(){
  if(!realOn)return;
  if(reducedMotion){atmos.day=.88;applyAtmosphere();return;}
  atmos.sweep={t0:performance.now(),dur:7000};sfx.dawn(7);
}
function toggleNight(){atmos.nightGoal=atmos.nightGoal>.5?0:1;sfx.nightfall(atmos.nightGoal>.5);if(reducedMotion){atmos.night=atmos.nightGoal;applyAtmosphere();}syncAtmosButtons();}
function stepAtmosphere(dt){
  let dirty=false;
  {const mood=state.mode==='orbit'&&!activeStation?1:0;if(mood!==atmos.mood){atmos.mood=mood;dirty=true;}}
  if(atmos.sweep){const t=Math.min(1,(performance.now()-atmos.sweep.t0)/atmos.sweep.dur);atmos.day=t;dirty=true;if(t>=1)atmos.sweep=null;}
  if(atmos.night!==atmos.nightGoal){atmos.night=THREE.MathUtils.clamp(atmos.night+Math.sign(atmos.nightGoal-atmos.night)*dt/1.3,0,1);dirty=true;}
  if(dirty)applyAtmosphere();
}
function syncAtmosButtons(){for(const id of ['nightBtn','hudNight']){const b=document.getElementById(id);if(b){b.setAttribute('aria-pressed',String(atmos.nightGoal>.5));b.textContent=atmos.nightGoal>.5?'回到白天':'夜场';}}}

/* ---------------- controls / camera state ---------------- */
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 40;
controls.maxDistance = 5200;
controls.maxPolarAngle = Math.PI * 0.495;

const ORBIT_HOME = {
  pos: new THREE.Vector3(1180, 800, 640),
  target: new THREE.Vector3(450, 150, -480),
};
/* oblique overhead vista: valley forest in front, white ridge against winter sky behind */
const VISTA_HOME = {
  pos: new THREE.Vector3(1420, 470, 680),
  target: new THREE.Vector3(450, 120, -430),
};
camera.position.copy(ORBIT_HOME.pos);
controls.target.copy(ORBIT_HOME.target);
controls.update();

const state = {
  mode: 'orbit',          // orbit | preview
  selected: 'e1',
  playing: false,
  s: 0,
  speed: 1,
  phase: 'idle',          // enter | follow | idle
  seg: null,              // {from,to} comparison segment lock
  endT: 0,
  numsOff: false,
  fogK: 1,                // vista fog distance multiplier (dock slider)
  style: 'gray',          // gray | real (winter snow: vista orbit + per-trail close-up)
  eye: 3.5,               // 3.5 m slope-comparison rig | 1.7 m skier eye
  runT: 0,                // seconds of continuous playback (first-person start envelope)
  ramp: 1,
  practice: null,         // {phase:'entry'|'ride'|'top', t, topT, paused}
};
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
function gradeAt(tr,s) {
  const a=Math.max(0,s-15), b=Math.min(tr.L,s+15);
  return (elevAtDist(tr,a)-elevAtDist(tr,b))/Math.max(.01,b-a);
}
function paceFor(tr,s) {
  return isFP() ? THREE.MathUtils.clamp(8.0+gradeAt(tr,s)*38,7.5,22) : BASE_SPEED;
}
const BASE_SPEED = 15;    // m/s at 1x — playback rate, not skiing speed
const FP_HOLD = 0.33, FP_ACCEL = 2.05;   // first-person: hold half a beat, then ease up to cruise
function fpEnvelope(t) {
  if (t < FP_HOLD) return 0;
  const k = Math.min(1, (t - FP_HOLD) / FP_ACCEL);
  return k * k * (3 - 2 * k);
}
const isFP = () => state.eye < 2.5 && !state.seg;
const FP_WINDOW = { from: 320, to: 440 };   // first-person experience window on E1
const fpWin = () => isFP() && state.selected === 'e1' && !state.fullRoute;
const playBase = () => state.seg ? state.seg.from : fpWin() ? FP_WINDOW.from : 0;
const playLimit = () => state.seg ? state.seg.to : fpWin() ? FP_WINDOW.to : selTrail().L;
function resetRun() {
  const atLaunch=isFP() && state.selected==='e1' && Math.abs(state.s-320)<.6 && !state.fullRoute;
  state.runT=atLaunch?0:FP_HOLD+FP_ACCEL+1;
  state.ramp=atLaunch?0:1;
}
const EYE = 3.5, LOOK_EYE = 2.2, LOOK_AHEAD = 34;
const MAX_PITCH = 5 * DEG; // horizon stays stable; slope falls away instead of camera diving
let camTween = null;
let orbitSnapshot = null;
const lookTarget = ORBIT_HOME.target.clone();
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _desired = new THREE.Vector3(), _desiredT = new THREE.Vector3();

const sideButton=document.getElementById('sideView'),slopePin=document.getElementById('slopeAnchor');
const sideView=createSlopeSide({scene,camera,pathPoint,heightAt,elevAt:(tr,s)=>elevAtDist(tr,s),button:sideButton,pin:slopePin,readout:document.getElementById('slopeReadout'),reducedMotion});
sideButton.onclick=()=>{
  if(state.mode!=='preview'||state.phase!=='follow'||camTween)return;
  state.playing=false;closeQuickProfile();closeGuide();realLayer?.resetLook();
  sideView.open(selTrail(),state.s,lookTarget);syncHud();sfx.whoosh(.9,.45);
};
slopePin.onclick=()=>{sfx.whoosh(.7,.35);sideView.back();};
/* ---------------- how steep: freeze, side section, measured angle ---------------- */
const gauge=createSlopeGauge({camera,pathPoint,heightAt,elevAt:(tr,s)=>elevAtDist(tr,s),trails,reducedMotion,sfx});
let gaugeResume=false;
function toggleGauge(){
  if(gauge.active){gauge.back();return;}
  if(state.mode!=='preview'||sideView.active||camTween||bullet.on)return;
  gaugeResume=state.playing;state.playing=false;gauge.open(selTrail(),state.s,lookTarget);syncHud();
}
document.getElementById('gaugeBtn').onclick=toggleGauge;
document.getElementById('gaugeGo').onclick=()=>gauge.back();
/* ---------------- bullet time: the run slows to a crawl while the camera circles the lead skier ---------------- */
const bullet={on:false,t:0,k:1,phi:0,w:0};
const BT_IN=.45,BT_HOLD=3.3,BT_OUT=.6,BT_SLOW=.03;
const _bc=new THREE.Vector3(),_bp=new THREE.Vector3(),_bt=new THREE.Vector3();
function startBullet(){
  if(bullet.on||reducedMotion||state.mode!=='preview'||!isFP()||!state.playing||sideView.active||gauge.active)return;
  bullet.on=true;bullet.t=0;bullet.phi=null;document.body.classList.add('bullet');sfx.whoosh(.45,1.4);
}
function stepBullet(dt){
  if(!bullet.on){bullet.k=1;bullet.w=0;return;}
  bullet.t+=dt;const T=bullet.t,e=x=>{x=THREE.MathUtils.clamp(x,0,1);return x*x*(3-2*x);};
  bullet.k=T<BT_IN?THREE.MathUtils.lerp(1,BT_SLOW,e(T/BT_IN)):T<BT_IN+BT_HOLD?BT_SLOW:THREE.MathUtils.lerp(BT_SLOW,1,e((T-BT_IN-BT_HOLD)/BT_OUT));
  bullet.w=e(T/.9)*(1-e((T-BT_IN-BT_HOLD+.2)/.8));
  if(T>=BT_IN+BT_HOLD+BT_OUT||state.mode!=='preview'||!isFP()){bullet.on=false;bullet.k=1;bullet.w=0;document.body.classList.remove('bullet');sfx.whoosh(1.5,.9);}
}
// Called after the first-person camera is placed: swing out round the lead skier and back.
function bulletCamera(){
  if(!bullet.on||bullet.w<=0)return;
  if(lead.grp?.visible)_bc.copy(lead.grp.position);else{pathPoint(selTrail(),state.s+12,_bc);_bc.y=heightAt(_bc.x,_bc.z);}
  if(bullet.phi==null)bullet.phi=Math.atan2(camera.position.z-_bc.z,camera.position.x-_bc.x);
  const sweep=THREE.MathUtils.degToRad(205)*THREE.MathUtils.smoothstep(bullet.t,.15,BT_IN+BT_HOLD),phi=bullet.phi+sweep;
  _bp.set(_bc.x+Math.cos(phi)*5.6,0,_bc.z+Math.sin(phi)*5.6);_bp.y=Math.max(_bc.y+1.25,heightAt(_bp.x,_bp.z)+.9);
  camera.position.lerp(_bp,bullet.w);
  _bt.copy(_bc);_bt.y+=.85;_bt.lerpVectors(lookTarget,_bt,bullet.w);camera.lookAt(_bt);
}
document.getElementById('bulletBtn').onclick=startBullet;
if(reducedMotion)document.getElementById('bulletBtn').hidden=true;

const selTrail = () => trails.find(t => t.key === state.selected);

function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

function clampCameraAboveGround(minClearance) {
  const x = Math.max(X_MIN, Math.min(X_MAX, camera.position.x));
  const z = Math.max(Z_MIN, Math.min(Z_MAX, camera.position.z));
  const g = heightAt(x, z);
  if (camera.position.y < g + minClearance) camera.position.y = g + minClearance;
}

// Phone tilt steering (an easter egg for touch devices): tilt left/right to drift up to 9 m
// across the run. iOS asks for motion permission on the button press.
const tilt={on:false,goal:0,v:0};
{
  const btn=document.getElementById('tiltSteer');
  const onTilt=e=>{const a=(screen.orientation?.angle??window.orientation??0)%360,side=a===90?e.beta:(a===270||a===-90)?-e.beta:e.gamma;
    tilt.goal=THREE.MathUtils.clamp((side||0)/28,-1,1)*9;};
  const set=on=>{tilt.on=on;btn.setAttribute('aria-pressed',String(on));btn.textContent=on?'倾斜 开':'倾斜';
    if(on){addEventListener('deviceorientation',onTilt);stamp('倾斜转弯','左右倾斜手机，在雪道上横移',{place:'sky',flash:false,hold:1600});}
    else{removeEventListener('deviceorientation',onTilt);tilt.goal=0;}};
  if(btn&&'DeviceOrientationEvent' in window&&matchMedia('(pointer: coarse)').matches&&!reducedMotion){
    btn.hidden=false;
    btn.onclick=async()=>{
      if(tilt.on)return set(false);
      try{if(typeof DeviceOrientationEvent.requestPermission==='function'&&await DeviceOrientationEvent.requestPermission()!=='granted')return;}catch{return;}
      set(true);
    };
  }
}
function sightLine(tr,s,eyeHeight,outPos,outTarget) {
  const ski=eyeHeight<2.5;
  const grade=THREE.MathUtils.clamp(gradeAt(tr,s),0,.65);
  const eye=eyeHeight;
  const lead=ski?THREE.MathUtils.lerp(25,17,Math.min(1,grade/.36)):LOOK_AHEAD;
  pathPoint(tr,s,_p);pathPoint(tr,Math.min(tr.L,s+lead),_q);
  if(s+lead>tr.L){
    const last=tr.pts.at(-1),prev=tr.pts.at(-2),dx=last.x-prev.x,dz=last.z-prev.z;
    const extra=(s+lead-tr.L)/(Math.hypot(dx,dz)||1);_q.x+=dx*extra;_q.z+=dz*extra;
  }
  const dx=_q.x-_p.x, dz=_q.z-_p.z, run=Math.max(.01,Math.hypot(dx,dz));
  const cross=ski&&!reducedMotion?1.5*Math.sin((s-320)*.084):0;
  const nextCross=ski&&!reducedMotion?1.25*Math.sin((s-320+lead)*.084):0;
  const lean=ski?tilt.v:0;   // phone tilt steering drifts the line across the run
  const x=_p.x+dz/run*(cross+lean), z=_p.z-dx/run*(cross+lean);
  const tx=_q.x+dz/run*(nextCross+lean*.85), tz=_q.z-dx/run*(nextCross+lean*.85);
  outPos.set(x,heightAt(x,z)+eye,z);
  outTarget.set(tx,heightAt(tx,tz)+(ski?.76:LOOK_EYE),tz);
  const maxPitch=ski?27*DEG:MAX_PITCH;
  outTarget.y=Math.max(outTarget.y,outPos.y-run*Math.tan(maxPitch));
}

function previewDesired(s,outPos,outTarget){
  sightLine(selTrail(),s,state.eye,outPos,outTarget);
}

function snapPreviewPose(){
  sideView.close();
  camTween=null;state.phase='follow';state.endT=0;
  previewDesired(state.s,camera.position,lookTarget);
  if(realOn&&realLayer)realLayer.orientCamera(camera,lookTarget);else camera.lookAt(lookTarget);
}

function enterPreview(atS = null, autoplay = true, snap = false, dur = 0.9) {
  const tr = selTrail();
  if (state.mode === 'preview') {
    if(atS!=null)state.s=atS;
    resetRun();state.playing=autoplay;if(snap)snapPreviewPose();syncHud();return;
  }
  if (realLayer) realLayer.resetLook();
  orbitSnapshot = { pos: camera.position.clone(), target: controls.target.clone() };
  state.mode = 'preview';
  state.s = atS != null ? atS : (state.s >= tr.L - 1 ? 0 : state.s);
  resetRun();
  state.playing = autoplay;
  state.endT = 0;
  controls.enabled = false;
  setPreviewVisuals(true);
  previewDesired(state.s, _desired, _desiredT);
  if (snap) {
    snapPreviewPose();
  } else {
    state.phase = 'enter';
    camTween = {
      t: 0, dur,
      fromP: camera.position.clone(), fromT: lookTarget.clone(),
      toP: _desired.clone(), toT: _desiredT.clone(),
      onDone: () => { state.phase = 'follow'; syncHud(); },
    };
  }
  document.body.classList.add('previewing');
  labelsEl.style.display = 'none';
  hud.hidden = false;
  syncHud();
  applyStyle();
}

function exitPreview(instant = false) {
  if (state.mode !== 'preview') return;
  hideRunCard();
  sideView.close();gauge.close();gaugeResume=false;closeQuickProfile();
  state.playing = false;document.getElementById('runMenu').hidden=true;document.getElementById('runOptions').setAttribute('aria-expanded','false');
  state.phase = 'idle';
  state.seg = null;
  state.endT = 0;
  playBtn.classList.remove('invite');
  setPreviewVisuals(false);
  document.body.classList.remove('previewing','relief-skiing','ski-tools-open');
  const toolsButton=document.getElementById('skiTools');toolsButton.hidden=true;toolsButton.setAttribute('aria-pressed','false');toolsButton.textContent='路线工具';
  document.body.classList.remove('no-anim');
  labelsEl.style.display = '';
  hud.hidden = true;
  const back = orbitSnapshot ?? ORBIT_HOME;
  if (instant) {
    camTween = null;
    camera.position.copy(back.pos);
    lookTarget.copy(back.target);
    controls.target.copy(back.target);
    controls.enabled = true;
    controls.update();
    state.mode = 'orbit';
  } else {
    camTween = {
      t: 0, dur: 0.8,
      fromP: camera.position.clone(), fromT: lookTarget.clone(),
      toP: back.pos.clone(), toT: back.target.clone(),
      onDone: () => {
        state.mode = 'orbit';
        applyStyle();
        controls.target.copy(back.target);
        controls.enabled = true;
        controls.update();
      },
    };
  }
  syncModeButtons();
  applyStyle();
}

/* ---------------- selection UI ---------------- */
const cardsEl = document.getElementById('trailCards');
for (const tr of trails) {
  const btn = document.createElement('button');
  btn.className = `tcard ${tr.css}`;
  btn.dataset.key = tr.key;
  const liftShort = tr.lift.name.split('（')[0];
  const liftDetail = (tr.lift.name.match(/（(.+?)）/) || [])[1] ?? '';
  btn.innerHTML = `
    <div class="tcard-head">
      <span class="code-chip">${tr.code}</span><b>${tr.name}</b>
      <span class="diff">${tr.label}</span>
    </div>
    <div class="tcard-stats">
      <div><span>资料长度</span><b>${tr.meta.qoder_fields.length_m} m</b></div>
      <div><span>资料落差</span><b>${tr.meta.qoder_fields.vertical_m} m</b></div>
      <div><span>线位长度</span><b>${Math.round(tr.L)} m</b></div>
      <div><span>线位落差</span><b>${Math.round(tr.startElev - tr.endElev)} m</b></div>
    </div>
    <div class="tcard-lift">⇡ ${liftShort}${liftDetail ? ' · ' + liftDetail.split('，')[0] : ''}</div>
    <div class="tcard-note">独立单段预览 · 完整道段范围与接驳待核</div>`;
  btn.addEventListener('click', () => selectTrail(tr.key));
  cardsEl.appendChild(btn);
  tr.card = btn;
}

function selectTrail(key) {
  if (state.selected === key) return;
  if (state.mode === 'preview') exitPreview(true);
  state.selected = key;
  state.s = 0;
  for (const tr of trails) {
    const sel = tr.key === key;
    tr.card.classList.toggle('sel', sel);
    tr.mat.opacity = sel ? 1 : 0.65;
    tr.edgeMat.opacity = sel ? 0.95 : 0.35;
    tr.coneMat.opacity = sel ? 1 : 0.3;
    tr.labelMain.el.classList.toggle('dim', !sel);
  }
  buildProfileChart();
  renderDelivery();
  syncHud();
  applyStyle();
}

/* ---------------- profile chart ---------------- */
const profileSvg = document.getElementById('profileSvg');
const profileHome=profileSvg.parentElement,quickProfile=document.getElementById('quickProfile'),profileButton=document.getElementById('hudGuide');
function closeQuickProfile(){
  if(!quickProfile.hidden){profileHome.append(profileSvg);quickProfile.hidden=true;}
  profileButton.setAttribute('aria-expanded','false');
}
function toggleQuickProfile(){
  if(!quickProfile.hidden){closeQuickProfile();return;}
  state.playing=false;closeGuide();document.getElementById('quickChart').append(profileSvg);
  quickProfile.hidden=false;profileButton.setAttribute('aria-expanded','true');document.getElementById('quickTitle').textContent=selTrail().name+' · 全程剖面';
  syncHud();profileSvg.focus({preventScroll:true});
}
document.getElementById('quickClose').onclick=()=>{closeQuickProfile();profileButton.focus({preventScroll:true});};
const SVG_NS = 'http://www.w3.org/2000/svg';
let playheadLine = null, playheadDot = null;

function buildProfileChart() {
  const tr = selTrail();
  profileSvg.innerHTML = '';
  const W = 280, H = 84, P = 6;
  const es = tr.prof.elevation_m;
  const eMin = Math.min(...es), eMax = Math.max(...es);
  const px = s => P + (s / tr.L) * (W - 2 * P);
  const py = e => H - P - ((e - eMin) / Math.max(1, eMax - eMin)) * (H - 2 * P - 10);
  let d = `M ${px(0)} ${py(es[0])}`;
  for (let i = 1; i < es.length; i++) d += ` L ${px(tr.dist[i])} ${py(es[i])}`;
  const area = document.createElementNS(SVG_NS, 'path');
  area.setAttribute('d', `${d} L ${px(tr.L)} ${H - P} L ${px(0)} ${H - P} Z`);
  area.setAttribute('fill', `#${tr.color.toString(16).padStart(6, '0')}`);
  area.setAttribute('opacity', '0.22');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', `#${tr.color.toString(16).padStart(6, '0')}`);
  path.setAttribute('stroke-width', '2');
  const hi = document.createElementNS(SVG_NS, 'text');
  hi.setAttribute('x', P + 2); hi.setAttribute('y', 12);
  hi.setAttribute('fill', '#9aa4ad'); hi.setAttribute('font-size', '8');
  hi.textContent = `${Math.round(eMax)} m`;
  const lo = document.createElementNS(SVG_NS, 'text');
  lo.setAttribute('x', W - P - 2); lo.setAttribute('y', H - 8);
  lo.setAttribute('text-anchor', 'end');
  lo.setAttribute('fill', '#9aa4ad'); lo.setAttribute('font-size', '8');
  lo.textContent = `${Math.round(eMin)} m`;
  playheadLine = document.createElementNS(SVG_NS, 'line');
  playheadLine.setAttribute('y1', P); playheadLine.setAttribute('y2', H - P);
  playheadLine.setAttribute('stroke', '#e0a437'); playheadLine.setAttribute('stroke-width', '1.5');
  playheadDot = document.createElementNS(SVG_NS, 'circle');
  playheadDot.setAttribute('r', '3.5');
  playheadDot.setAttribute('fill', '#e0a437');
  profileSvg.append(area, path, hi, lo, playheadLine, playheadDot);
  profileSvg._px = px; profileSvg._py = py;
  document.getElementById('profileSub').textContent = `${tr.name} ${tr.code} · 估算剖面`;
  document.getElementById('profileLen').textContent = `${Math.round(tr.L)} m`;
  updatePlayhead();
}
function updatePlayhead() {
  if (!playheadLine) return;
  const tr = selTrail();
  const x = profileSvg._px(state.s);
  const y = profileSvg._py(elevAtDist(tr, state.s));
  playheadLine.setAttribute('x1', x); playheadLine.setAttribute('x2', x);
  playheadDot.setAttribute('cx', x); playheadDot.setAttribute('cy', y);
}
function seekProfile(fraction) {
  const compact=!quickProfile.hidden;closeQuickProfile();
  const s=THREE.MathUtils.clamp(fraction,0,1)*selTrail().L;
  state.seg=null;state.fullRoute=true;
  if(state.mode==='practice')exitPractice();
  if(state.mode!=='preview')enterPreview(s,false,true);
  else {state.s=s;state.playing=false;resetRun();snapPreviewPose();syncHud();}
  closeGuide();if(compact)sideButton.focus({preventScroll:true});
}
profileSvg.addEventListener('pointerdown',event=>{
  const rect=profileSvg.getBoundingClientRect();
  seekProfile(((event.clientX-rect.left)/rect.width*280-6)/268);
});
profileSvg.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End','Enter'].includes(event.key))return;
  event.preventDefault();let f=state.s/selTrail().L;
  if(event.key==='Home')f=0;else if(event.key==='End')f=1;else if(event.key==='Enter')f=.5;else f+=event.key==='ArrowLeft'?-.025:.025;
  seekProfile(f);
});
/* ---------------- delivery fields & inventory ---------------- */
const deliveryEl = document.getElementById('deliveryJson');
function renderDelivery() {
  deliveryEl.textContent = JSON.stringify(selTrail().delivery, null, 1);
}
function downloadJSON(name, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
document.getElementById('copyDelivery').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(selTrail().delivery, null, 2));
    toast('已复制当前雪道交付字段 JSON');
  } catch {
    toast('复制失败，请改用下载按钮');
  }
});
document.getElementById('dlDelivery').addEventListener('click', () => {
  const tr = selTrail();
  downloadJSON(`skivista-${tr.trailId}.json`, tr.delivery);
  toast(`已下载 ${tr.name} ${tr.code} 交付字段`);
});
document.getElementById('dlInventory').addEventListener('click', () => {
  downloadJSON('skivista-wanda-changbaishan-inventory.json', {
    resort_id: resort.resort_id, name: resort.name, source_date: resort.source_date,
    sources: resort.sources, trails: resort.inventory,
  });
  toast(`已下载缺数据清单（${resort.inventory.length} 条雪道）`);
});
{
  const tm = resort.terrain.meta;
  document.getElementById('sceneMeta').innerHTML = [
    `地形 <b>${tm.source}</b>`,
    `网格 <b>${tm.columns}×${tm.rows}</b> · ≈${tm.nominal_resolution_m} m`,
    `高程基准 <b>${tm.reference_elevation_m} m</b> · 竖直 1:${tm.vertical_exaggeration}`,
    `雪道 <b>${resort.trails.length}</b>/${resort.inventory.length} 入景`,
    `数据 <b>4</b> 份交接文件`,
  ].map(s => `<span>${s}</span>`).join('');
}

/* ---------------- HUD ---------------- */
const hud = document.getElementById('hud');
const playBtn = document.getElementById('playBtn');
const scrub = document.getElementById('scrub');
const stDist = document.getElementById('stDist');
const stElev = document.getElementById('stElev');
const stSlope = document.getElementById('stSlope');
const stDrop = document.getElementById('stDrop');

function syncModeButtons() {
  document.getElementById('orbitBtn').classList.toggle('active', state.mode === 'orbit');
  document.getElementById('previewBtn').classList.toggle('active', state.mode === 'preview');
}
const bootOrigin=new THREE.Vector3(),riderForward=new THREE.Vector3(),riderRight=new THREE.Vector3(),surfaceNormal=new THREE.Vector3();
const riderBasis=new THREE.Matrix4(),directionA=new THREE.Vector3(),directionB=new THREE.Vector3();
let gearClearance=0;
function onPracticeGear(){return state.mode==='practice'&&['ride','slide'].includes(state.practice?.phase);}
function updateSkierVisuals(){
  if(!skier)return;
  const fp=state.mode==='preview'&&isFP()&&state.phase==='follow';
  const practiceGear=onPracticeGear();
  skier.group.visible=state.mode==='orbit'&&skier.group.userData.atVerge;
  const gear=skier.rider;gear.visible=!camTween&&!sideView.active&&!gauge.active&&bullet.w<.05&&(fp||practiceGear);
  if(!gear.visible)return;
  if(fp){
    const tr=selTrail();pathPoint(tr,Math.max(0,state.s-3),directionA);pathPoint(tr,Math.min(tr.L,state.s+3),directionB);
    riderForward.subVectors(directionB,directionA).setY(0).normalize();
    if(!reducedMotion){
      const turn=.79*.084*Math.cos((state.s-320)*.084),x=riderForward.x,z=riderForward.z;
      riderForward.set(x+z*turn,0,z-x*turn).normalize();
    }
  }else riderForward.subVectors(lookTarget,camera.position).setY(0).normalize();
  const fx=riderForward.x,fz=riderForward.z;
  let x=camera.position.x-fx*.20,z=camera.position.z-fz*.20;
  // The eyes of a skier on an incline sit downhill of the boot contact patch.
  if(fp){
    const gx=(heightAt(x+.5,z)-heightAt(x-.5,z)),gz=(heightAt(x,z+.5)-heightAt(x,z-.5));
    const normalLength=Math.hypot(1,gx,gz);
    x+=1.48*gx/normalLength;z+=1.48*gz/normalLength;
  }
  const belt=practiceGear&&state.practice.phase==='ride';
  let y=heightAt(x,z)+(practiceGear?.125:realOn?.063:.004);
  let dx=(heightAt(x+.55,z)-heightAt(x-.55,z))/1.1;
  let dz=(heightAt(x,z+.55)-heightAt(x,z-.55))/1.1;
  if(belt){
    practice.beltContact(x,bootOrigin);y=bootOrigin.y;dx=practice.beltGradient;dz=0;
  }
  surfaceNormal.set(-dx,1,-dz).normalize();
  riderForward.set(fx,fx*dx+fz*dz,fz).normalize();
  riderRight.crossVectors(surfaceNormal,riderForward).normalize();
  riderForward.crossVectors(riderRight,surfaceNormal).normalize();
  gear.position.set(x,y,z);gear.quaternion.setFromRotationMatrix(riderBasis.makeBasis(riderRight,surfaceNormal,riderForward));
  gearClearance=camera.position.y-y;
}

let miniChartKey='';
function miniProfile(tr,base,limit){
  const id=tr.key+'/'+base+'/'+limit;
  if(id!==miniChartKey){
    miniChartKey=id;
    const e0=elevAtDist(tr,base), elevations=Array.from({length:65},(_,i)=>elevAtDist(tr,base+(limit-base)*i/64));
    const y0=state.seg?e0:Math.max(...elevations);
    const span=state.seg?45:Math.max(8,y0-Math.min(...elevations));
    const d=elevations.map((e,i)=>(i?'L':'M')+(i*500/64).toFixed(2)+' '+(3.5+(y0-e)/span*36).toFixed(2)).join(' ');
    document.getElementById('miniLine').setAttribute('d',d);document.getElementById('miniArea').setAttribute('d',d+' L500 43H0Z');
    document.querySelector('.profile-seek').style.color=tr.key==='e1'?'#ac4a31':'#387052';
  }
  const x=500*THREE.MathUtils.clamp((state.s-base)/(limit-base),0,1),cursor=document.getElementById('miniCursor');
  cursor.setAttribute('x1',x);cursor.setAttribute('x2',x);
}
document.getElementById('runOptions').addEventListener('click',e=>{
  const menu=document.getElementById('runMenu');menu.hidden=!menu.hidden;e.currentTarget.setAttribute('aria-expanded',String(!menu.hidden));
});


let lastGearGaze=null;
function syncGearGaze(){
  const active=!!realLayer?.lookingAtGear(),fp=state.mode==='preview'&&isFP();
  lastGearGaze=active;
  document.body.classList.toggle('looking-down',active&&realOn&&(fp||onPracticeGear()));
  for(const [id,show] of [['gazeGear',fp],['carpetGear',onPracticeGear()]]){
    const btn=document.getElementById(id);btn.hidden=!(show&&realOn);btn.setAttribute('aria-pressed',String(active));btn.textContent=active?'看前方':'低头看板';
  }
}
for(const id of ['gazeGear','carpetGear'])document.getElementById(id).onclick=()=>{
  if(!realLayer)return;realLayer.inspectGear(!realLayer.lookingAtGear(),reducedMotion);syncGearGaze();
};
function syncHud() {
  sideButton.disabled=state.mode!=='preview'||state.phase!=='follow'||!!camTween;
  syncGearGaze();
  const tr = selTrail();
  document.getElementById('hudCode').textContent = tr.code;
  document.getElementById('hudCode').className = `code-chip ${tr.css}`;
  document.getElementById('hudName').textContent = tr.name;
  document.getElementById('hudDiff').textContent = tr.label.replace(/★/g,'');
  playBtn.textContent = state.playing ? '❚❚' : '▶';
  playBtn.setAttribute('aria-label',state.playing?'暂停滑行':'开始滑行');
  const seg = state.seg;
  document.getElementById('speedSel').disabled=!!seg;
  for(const id of ['sunAz','sunEl','sunReset'])document.getElementById(id).disabled=!!seg;
  const base = playBase(), limit = playLimit();
  miniProfile(tr,base,limit);
  const span = limit - base;
  scrub.value = Math.round(((state.s - base) / span) * 1000);
  const hudSeg = document.getElementById('hudSeg');
  hudSeg.hidden = !seg && !fpWin();
  if (seg) hudSeg.textContent = `对照段 ${seg.from}–${seg.to} m`;
  else if (fpWin()) hudSeg.textContent = `第一人称 ${FP_WINDOW.from}–${FP_WINDOW.to} m`;
  stDist.textContent = seg || fpWin()
    ? `${Math.round(state.s)} m · 段内 ${Math.round(state.s - base)}/${span}`
    : `${Math.round(state.s)} / ${Math.round(tr.L)} m`;
  const e = elevAtDist(tr, state.s);
  stElev.textContent = `${e.toFixed(1)} m`;
  const slope=gradeAt(tr,state.s)*100;
  document.getElementById("slopeAngle").textContent=(Math.atan(slope/100)/DEG).toFixed(1)+"°";
  stSlope.textContent = `${slope.toFixed(1)} %`;
  document.getElementById('dropLabel').textContent=seg?'段内下降':'已下降';
  stDrop.textContent=(Math.max(0,(seg?elevAtDist(tr,seg.from):tr.startElev)-e)).toFixed(seg?1:0)+' m';
  document.getElementById('switchTrail').textContent=state.selected==='e1'?'对照小绅士 F2':'对照白虎 E1';
  document.getElementById('wholeRoute').hidden=!fpWin() && !seg;
  profileSvg.setAttribute('aria-valuemax',String(Math.round(tr.L)));
  profileSvg.setAttribute('aria-valuenow',String(Math.round(state.s)));
  updatePlayhead();
  syncModeButtons();
  syncEyeUI();
  const fpChip = document.getElementById('fpChip');
  const fp = state.mode === 'preview' && isFP();
  fpChip.hidden = !fp;
  if (fp) fpChip.textContent = state.playing
    ? (state.runT < FP_HOLD ? '起滑' : state.ramp < 1 ? '加速' : '滑行中')
    : (state.s <= 320.5 ? '起滑位' : '暂停');
}

playBtn.addEventListener('click', event => {
  hideRunCard();
  const limit = playLimit();
  const start = playBase();
  if (!state.playing && state.s >= limit - 1) {state.s=start;snapPreviewPose();}
  state.playing = !state.playing;
  if (state.playing && state.s<=start+.6) resetRun();
  playBtn.classList.remove('invite');
  syncHud();
  // Freeze frame: a hand-made pause gets a flash and the distance stamped on the snow.
  if(!state.playing&&state.mode==='preview'&&event?.isTrusted){
    const tr=selTrail();stamp(Math.round(state.s)+' M',tr.name+'  ·  已暂停  ·  坡面约 '+Math.round(Math.atan(Math.max(0,gradeAt(tr,state.s)))*57.3)+'°',{place:'sky',flash:false,hold:1300});
  }
});
document.getElementById('restartBtn').addEventListener('click', () => {
  state.s = playBase();
  snapPreviewPose();
  state.playing = true;
  resetRun();
  syncHud();
});
scrub.addEventListener('input', () => {
  state.playing=false;
  state.s = playBase() + (scrub.value / 1000) * (playLimit() - playBase());
  resetRun();snapPreviewPose();
  syncHud();
});
document.getElementById('speedSel').addEventListener('change', e => { state.speed = parseFloat(e.target.value); });
document.getElementById('exitPreviewBtn').addEventListener('click', () => exitPreview());
document.getElementById('previewBtn').addEventListener('click', async () => {
  state.seg = null;
  if (state.style === 'real') await ensureReal();
  enterPreview(null, true);
});
document.getElementById('orbitBtn').addEventListener('click', () => exitPreview());

/* slope comparison: identical camera params, locked 320–440 m window */
const CMP = { from: 320, to: 440 };
async function startCompare(key,at=CMP.from,autoplay=true,snap=false) {
  closeGuide();clearStationView();state.fullRoute=false;
  if(state.mode==='practice')exitPractice();
  if (state.selected !== key) selectTrail(key);
  else if (state.mode === 'preview') exitPreview(true);
  state.seg = { ...CMP };
  camera.fov=55;camera.updateProjectionMatrix();
  state.speed = 1;
  setEye(EYE);
  document.getElementById('speedSel').value = '1';
  const preset = state.style === 'real' ? LIGHT_REAL : LIGHT_DEFAULT;
  lightByStyle[state.style] = { ...preset };
  sunAz.value = preset.az;
  sunEl.value = preset.el;
  applyLightUI();
  if (state.style === 'real') await ensureReal();
  enterPreview(THREE.MathUtils.clamp(at,CMP.from,CMP.to),autoplay,snap);
}
for (const tr of trails) {
  const btn = document.getElementById(tr.key === 'f2' ? 'cmpF2' : 'cmpE1');
  const drop = elevAtDist(tr, CMP.from) - elevAtDist(tr, CMP.to);
  btn.querySelector('.cmp-stat').textContent = `120 m 降 ${drop.toFixed(1)} m · 均坡 ${(drop / (CMP.to - CMP.from) * 100).toFixed(1)}%`;
  btn.addEventListener('click', () => startCompare(tr.key));
}

async function openSlopePair(startAt){
  const {createSlopePair}=await import('./slope-pair.js');
  await startCompare('f2',CMP.from,false,true);
  controls.enabled=false;updateSkierVisuals();
  FOG_REAL.near=270;FOG_REAL.far=5650;
  const byKey=new Map(trails.map(tr=>[tr.key,tr]));
  pairView=createSlopePair({scene,renderer,camera,resort,realLayer,from:CMP.from,to:CMP.to,startAt,pace:BASE_SPEED,
    sightLine(tr,s,h,pos,aim){sightLine(byKey.get(tr.key),s,h,pos,aim);},
    sharedShadow(routes,from,to){
      // One shadow map covers both 120 m windows, preserving identical lighting.
      const bounds=new THREE.Box3();
      for(const tr of routes)for(let s=from;s<=to;s+=15)bounds.expandByPoint(pathPoint(byKey.get(tr.key),s));
      configureShadow(false,bounds.getCenter(new THREE.Vector3()));
      const extent=bounds.getSize(new THREE.Vector3()).length()*.5+180;
      const sc=sun.shadow.camera;
      sc.left=sc.bottom=-extent;sc.right=sc.top=extent;sc.updateProjectionMatrix();renderer.shadowMap.needsUpdate=true;
    }
  });
  const loading=document.getElementById('loading');if(loading)loading.remove();
  document.getElementById('pairPlay').focus({preventScroll:true});
}

/* ---------------- practice area: magic carpet ride + look-back at the top ---------------- */
const phud = document.getElementById('phud');
const rideBtn = document.getElementById('rideBtn');
const rideBack = document.getElementById('rideBack');
const rideStat = document.getElementById('rideStat');
const rideFill = document.getElementById('rideFill');
let pendingRide = false;
function syncPracticeHud() {
  syncGearGaze();
  const pr = state.practice;
  if (!pr) return;
  const pct=['ride','slide'].includes(pr.phase)?pr.t:['top','bottom'].includes(pr.phase)?1:0;
  document.getElementById('tryPractice').hidden=pr.phase!=='top';
  rideFill.style.width = `${Math.round(pct * 100)}%`;
  rideStat.textContent = pr.phase === 'entry'
    ? '入口 · 输送带待机 · 约 10 s 上行'
    : pr.phase === 'ride'
      ? (pr.paused ? `上行暂停 · ${Math.round(pr.t * 100)}%` : `魔毯上行 · ${Math.round(pr.t * 100)}%`)
      : '到顶自动停 · 回看练习坡';
  if(pr.phase==='slide')rideStat.textContent='练习坡下滑 · '+Math.round(pr.t*38)+' m';
  if(pr.phase==='bottom')rideStat.textContent='已到练习坡底';
  rideBtn.textContent=pr.phase==='entry'?'乘魔毯':['ride','slide'].includes(pr.phase)?(pr.paused?'继续':'暂停'):'再乘一次';
}
function startRide() {
  const pr = state.practice;
  if (!pr) return;
  pr.phase = 'ride';
  pr.t = 0;
  sfx.motor(1);
  pr.paused = false;
  practice.update(0);
  syncPracticeHud();
}
function enterPractice() {
  realLayer?.resetLook();
  closeGuide();clearStationView();
  if (state.mode === 'practice') return;
  if (state.mode === 'preview') exitPreview(true);
  orbitSnapshot = { pos: camera.position.clone(), target: controls.target.clone() };
  state.mode = 'practice';
  state.practice = { phase: 'entry', t: 0, topT: 0, paused: false };
  applyStyle();
  controls.enabled = false;
  document.body.classList.add('practicing');
  phud.hidden = false;
  hud.hidden = true;
  const ev = practice.entryView();
  camTween = {
    t: 0, dur: 1.6,
    fromP: camera.position.clone(), fromT: lookTarget.clone(),
    toP: ev.pos, toT: ev.target,
    onDone: () => { if (pendingRide) { pendingRide = false; startRide(); } },
  };
  syncPracticeHud();
  syncDock();
}
function exitPractice() {
  if (state.mode !== 'practice') return;
  state.practice = null;
  state.mode = 'orbit';
  sfx.motor(0);
  applyStyle();
  controls.enabled = true;
  document.body.classList.remove('practicing');
  phud.hidden = true;
  const back = orbitSnapshot ?? VISTA_HOME;
  camTween = {
    t: 0, dur: 1.4,
    fromP: camera.position.clone(), fromT: lookTarget.clone(),
    toP: back.pos, toT: back.target,
    onDone: () => { controls.target.copy(back.target); controls.update(); },
  };
  syncDock();
}
rideBtn.addEventListener('click', () => {
  const pr = state.practice;
  if (!pr) return;
  if (pr.phase === 'entry') startRide();
  else if (['ride','slide'].includes(pr.phase)) { pr.paused = !pr.paused; syncPracticeHud(); }
  else {
    const p0 = practice.ridePoint(0), l0 = practice.rideLook(0);
    camTween = { t: 0, dur: 1.2, fromP: camera.position.clone(), fromT: lookTarget.clone(), toP: p0, toT: l0, onDone: startRide };
  }
});
document.getElementById('tryPractice').addEventListener('click',()=>{
  const pr=state.practice;if(pr?.phase!=='top')return;
  pr.phase='slide';pr.t=0;pr.paused=false;const pos=new THREE.Vector3(),target=new THREE.Vector3();
  practice.practiceGlide(0,pos,target);
  camTween={t:0,dur:.7,fromP:camera.position.clone(),fromT:lookTarget.clone(),toP:pos,toT:target};
  syncPracticeHud();
});
rideBack.addEventListener('click', () => exitPractice());
document.getElementById('dockPractice').addEventListener('click', () => enterPractice());

/* hide HUD numbers for imagery-only comparison */
const numsBtn = document.getElementById('numsBtn');
function setNums(off) {
  state.numsOff = off;
  document.body.classList.toggle('nums-off', off);
  numsBtn.textContent = off ? '显示读数' : '隐藏读数';
}
numsBtn.addEventListener('click', () => setNums(!state.numsOff));

/* eye height: 1.7 m skier gaze vs the 3.5 m slope-comparison rig, same position and route */
const eyeBtn = document.getElementById('eyeBtn');
const dockEye = document.getElementById('dockEye');
function setEye(h) {
  realLayer?.resetLook();
  state.eye = h;
  if(skier && h >= 2.5)skier.rider.visible=false;
  resetRun();
  syncHud();
  syncDock();
}
function toggleEye() { if(state.seg){state.seg=null;state.fullRoute=false;} if(state.s<320 || state.s>440)state.fullRoute=true;setEye(state.eye < 2.5 ? 3.5 : 1.7); }
eyeBtn.addEventListener('click', toggleEye);
dockEye.addEventListener('click', toggleEye);
function syncEyeUI() {
  const ski = state.eye < 2.5;
  eyeBtn.textContent = ski ? '3.5 m 对照机位' : '1.7 m 滑雪者';
  eyeBtn.classList.toggle('active', ski);
  eyeBtn.title = ski ? '切回 3.5 m 坡度对照机位' : '切到 1.7 m 滑雪者视线，略向下看坡面';
  dockEye.textContent = ski ? '机位 1.7 m' : '机位 3.5 m';
  dockEye.classList.toggle('active', ski);
}
document.getElementById('styleBtn').addEventListener('click', () => {
  sfx.swap();
  if (state.mode !== 'preview') setStyle('real', state.s || 380);
  else setStyle(state.style === 'real' ? 'gray' : 'real');
});
document.getElementById('previewRealBtn').addEventListener('click', async () => {
  const at = state.mode === 'preview' ? state.s : 380;
  await setStyle('real', at);
  syncHud();
});

window.addEventListener('keydown', e => {
  if(pairView||reliefView?.active)return;
  if(gauge.active){if(e.code==='Escape'||e.code==='KeyG'){e.preventDefault();gauge.back();}return;}
  if(sideView.active){if(e.code==='Escape'){e.preventDefault();sideView.back();}return;}
  if(state.mode==='preview'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName||'')){
    if(e.code==='KeyG'){e.preventDefault();toggleGauge();return;}
    if(e.code==='KeyB'){e.preventDefault();startBullet();return;}
  }
  if(e.code==='Escape'&&!quickProfile.hidden){closeQuickProfile();profileButton.focus({preventScroll:true});return;}
  if(e.code==='Escape' && document.body.classList.contains('immersed')){immerse(false);return;}
  if(e.code==='Space' && document.body.classList.contains('immersed')){e.preventDefault();if(state.mode==='preview')playBtn.click();else if(state.mode==='practice')rideBtn.click();return;}
  if(e.code==='Escape' && document.body.classList.contains('guide-open')){closeGuide();return;}
  if(e.code==='Escape' && state.mode==='preview'){e.preventDefault();exitPreview();return;}
  if(e.target.closest('input, select, summary, button, [role=slider]')) return;
  if (e.code === 'Space' && state.mode === 'preview') { e.preventDefault(); playBtn.click(); }
  if (e.code === 'KeyH' && state.mode === 'preview') setNums(!state.numsOff);
  if (e.code === 'KeyV' && state.mode === 'preview') toggleEye();
});

/* ---------------- toggles / panel / misc ---------------- */
document.getElementById('togLifts').addEventListener('change', e => {
  liftGroup.visible = e.target.checked;
  for (const l of labels) if (l.el.classList.contains('lift')) l.el.style.display = e.target.checked ? '' : 'none';
});
document.getElementById('togLabels').addEventListener('change', e => {
  labelsEl.dataset.off = e.target.checked ? '' : '1';
});
document.getElementById('togWire').addEventListener('change', e => { terrainMat.wireframe = e.target.checked; });

const sunAz = document.getElementById('sunAz');
const sunEl = document.getElementById('sunEl');
function applyLightUI() {
  document.getElementById('sunAzVal').textContent = `${sunAz.value}°`;
  document.getElementById('sunElVal').textContent = `${sunEl.value}°`;
  lightByStyle[state.style] = { az: parseFloat(sunAz.value), el: parseFloat(sunEl.value) };
  const target = state.style === 'real' && realLayer ? (shadowWide ? SUN_TARGET : realLayer.focusFor(state.selected)) : SUN_TARGET;
  const d = updateSun(parseFloat(sunAz.value), parseFloat(sunEl.value), state.style === 'real' ? 40 : 35, target);
  if (realOn && realLayer) realLayer.setSunDir(d);
  syncDock();
}
sunAz.addEventListener('input', applyLightUI);
sunEl.addEventListener('input', applyLightUI);
document.getElementById('sunReset').addEventListener('click', () => {
  const preset = state.style === 'real' ? LIGHT_REAL : LIGHT_DEFAULT;
  lightByStyle[state.style] = { ...preset };
  sunAz.value = preset.az;
  sunEl.value = preset.el;
  applyLightUI();
});

const panel = document.getElementById('panel');
const panelToggle = document.getElementById('panelToggle');
function immerse(on){
  document.body.classList.toggle('immersed',on);
  document.getElementById('immerse').setAttribute('aria-pressed',String(on));
  const restore=document.getElementById('restoreView');restore.hidden=!on;
  if(on){closeGuide();restore.focus({preventScroll:true});}else document.getElementById('immerse').focus({preventScroll:true});
}
document.getElementById('immerse').addEventListener('click',()=>immerse(true));
document.getElementById('restoreView').addEventListener('click',()=>immerse(false));
function closeGuide(){panel.classList.add('closed');document.body.classList.remove('guide-open');panelToggle.setAttribute('aria-expanded','false');}
function toggleGuide(){closeQuickProfile();const opened=panel.classList.contains('closed');panel.classList.toggle('closed',!opened);document.body.classList.toggle('guide-open',opened);panelToggle.setAttribute('aria-expanded',String(opened));}
panelToggle.addEventListener('click',toggleGuide);
document.getElementById('closeGuide').addEventListener('click',closeGuide);
profileButton.addEventListener('click',toggleQuickProfile);
if (window.innerWidth <= 860) panel.classList.add('closed');

let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  if (document.body.classList.contains('bare')) return;   // no timer: keeps headless virtual-time budgets short
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

document.getElementById('shotBtn').addEventListener('click', () => {
  if(atmos.night>.01)post.set({threshold:1.15-.62*atmos.night,bloom:.3+.65*atmos.night});
  post.begin();renderer.render(scene, camera);post.end();
  const a = document.createElement('a');
  a.href = renderer.domElement.toDataURL('image/png');
  a.download = `长白山万达-${state.style === 'real' ? '冬季雪景' : '地形白模'}-${state.mode === 'preview' ? '贴地' : '鸟瞰'}.png`;
  a.click();
  toast('已导出当前画面 PNG');
});

/* ---------------- vista descent: click a line / name -> fly to its 320 m start ---------------- */
async function descendToTrail(key) {
  closeGuide();clearStationView();
  if(state.mode==='practice')exitPractice();
  state.fullRoute=false;
  if (state.mode === 'preview') exitPreview(true);
  if (state.selected !== key) selectTrail(key);
  state.seg = null;
  state.style = 'real';
  await ensureReal();
  applyStyle();
  setEye(1.7);
  enterPreview(320, false, false, 2.4);
  playBtn.classList.add('invite');
}

function goHome() {
  clearStationView();closeGuide();
  if(state.mode==='practice')exitPractice();
  if (state.mode === 'preview') exitPreview(true);
  const home = state.style === 'real' ? VISTA_HOME : ORBIT_HOME;
  controls.enabled = false;
  camTween = {
    t: 0, dur: 1.2,
    fromP: camera.position.clone(), fromT: lookTarget.clone(),
    toP: home.pos.clone(), toT: home.target.clone(),
    onDone: () => { controls.target.copy(home.target); controls.enabled = true; controls.update(); },
  };
}

// The first frame that shows the close-up slope used to compile its shaders, upload the
// hero forest and draw the near shadow map inside the flight (one 130-380 ms frame).
// While the trail page is idle, do that work once: both shader variants (screen and the
// off-screen buffers the cross-fade renders into), plus one tiny draw from the chosen start.
let liveWarm=null;
const nextFrame=()=>new Promise(r=>document.prerendering?setTimeout(r,0):requestAnimationFrame(()=>setTimeout(r,0)));
// three's compile() builds every program of a subtree in one synchronous call. Programs only
// depend on material + object traits, so compile one representative object at a time and hand
// the frame back every ~8 ms; the GPU side then links in parallel (KHR_parallel_shader_compile).
async function compileSliced(root,cam,target=null){
  const seen=new Set(),list=[];
  root.traverse(o=>{
    if(!(o.isMesh||o.isPoints||o.isLine||o.isSprite)||!o.material)return;
    const key=[].concat(o.material).map(m=>m.uuid).join()+(o.isInstancedMesh?'i':'')+(o.isSkinnedMesh?'s':'')+(o.geometry?.attributes.color?'c':'')+(o.morphTargetInfluences?'m':'')+(o.isPoints?'p':o.isLine?'l':'');
    if(!seen.has(key)){seen.add(key);list.push(o);}
  });
  const pending=[];
  for(let i=0;i<list.length;){
    const t=performance.now();renderer.setRenderTarget(target);
    while(i<list.length&&performance.now()-t<6){const one=list[i++];pending.push(renderer.compileAsync({traverse:f=>f(one),traverseVisible(){}},cam,root));}
    renderer.setRenderTarget(null);await nextFrame();
  }
  await Promise.all(pending);
}
function warmLive(key,s){
  if(liveWarm||!realLayer)return liveWarm;
  liveWarm=(async()=>{
    const t0=performance.now(),rt=new THREE.WebGLRenderTarget(96,54,{type:THREE.HalfFloatType});
    await compileSliced(scene,camera);performance.mark('warm:screen');
    await compileSliced(scene,camera,rt);performance.mark('warm:offscreen');
    await nextFrame();
    const live=()=>reliefView?.active&&!reliefView.mixing;   // keeps going through the flight until the cross-fade starts
    if(!live()){rt.dispose();return;}
    const tr=trails.find(t=>t.key===key)||selTrail(),eye=pathPoint(tr,s),ahead=pathPoint(tr,Math.min(tr.L,s+40));
    eye.y=heightAt(eye.x,eye.z)+1.7;ahead.y=heightAt(ahead.x,ahead.z)+1;
    const probe=new THREE.PerspectiveCamera(57,16/9,.3,9000);probe.position.copy(eye);probe.lookAt(ahead);probe.updateMatrixWorld();
    const shown=[];for(const o of [realLayer.dbg.assets.e1.patch,realLayer.dbg.assets.f2.patch,...trails.map(t=>t.edges),skier?.rider])if(o&&!o.visible){o.visible=true;shown.push(o);}
    const wasWide=shadowWide;configureShadow(false,pathPoint(tr,s+30));
    // First draws upload geometry and build the shadow-depth programs. Draw the close-up set a
    // few objects at a time (batch size adapts to a ~10 ms budget) instead of in one frame.
    const drawable=[];scene.traverseVisible(o=>{if((o.isMesh||o.isPoints||o.isLine||o.isSprite)&&o.material)drawable.push(o);});
    performance.mark('warm:draw-start');
    for(let i=0,n=6;i<drawable.length;){
      if(!live())break;   // left the page, or the cross-fade has begun
      const batch=drawable.slice(i,i+n),t=performance.now(),was=drawable.map(o=>o.visible);
      for(const o of drawable)o.visible=false;for(const o of batch)o.visible=true;
      renderer.shadowMap.needsUpdate=true;renderer.setRenderTarget(rt);renderer.render(scene,probe);renderer.setRenderTarget(null);
      drawable.forEach((o,k)=>{o.visible=was[k];});
      i+=n;const spent=performance.now()-t;n=spent<5?Math.min(n*2,256):spent>14?Math.max(1,n>>1):n;
      await nextFrame();
    }
    performance.mark('warm:draw-end');rt.dispose();
    if(state.mode!=='orbit'){configureShadow(false,pathPoint(selTrail(),state.s+30));return;}   // the flight started meanwhile and owns the scene now
    for(const o of shown)o.visible=false;
    configureShadow(wasWide!==false);
    performance.mark('relief:warm',{detail:{ms:Math.round(performance.now()-t0)}});
  })().catch(err=>console.warn('预热跳过',err));
  return liveWarm;
}
async function openRelief(){
  if(reliefOpening||reliefView?.active)return;
  reliefOpening=true;
  const trigger=document.getElementById('dockRelief');trigger.disabled=true;
  try{
    state.style='real';const real=ensureReal();
    await primeRelief();   // the diagram prepares while the snow layer is still assembling
    await real;applyStyle();
    if(!realOn)throw new Error('雪景尚未就绪');
    await reliefView.open(state.selected);
  }catch(error){console.error(error);reliefView=null;reliefPrimed=null;toast('地形剖面暂未载入，可重试');}
  finally{
    reliefOpening=false;reliefHold=false;trigger.disabled=false;
    if(document.documentElement.classList.contains('relief-arrival'))requestAnimationFrame(()=>{
      const loading=document.getElementById('loading');
      if(loading){loading.classList.add('ready');setTimeout(()=>loading.remove(),reducedMotion?0:500);}
    });
  }
}
// Build the trail diagram and start its shader compile / texture upload / pre-draw.
// Called at boot when arriving for trail selection, so it overlaps the snow assembly.
let reliefPrimed=null;
function primeRelief(){
  if(reliefPrimed)return reliefPrimed;
  const trigger=document.getElementById('dockRelief');
  reliefPrimed=import('./relief-view.js').then(({createReliefView})=>{
    if(!reliefView)reliefView=createReliefView({renderer,liveScene:scene,liveCamera:camera,resort,reducedMotion,warm:warmOff?null:warmLive,precompile:!warmOff,post,
      liveReady(){if(state.mode==='orbit'&&realOn){configureShadow(true);renderer.shadowMap.needsUpdate=true;}},
      droneLive(on){for(const tr of trails)for(const m of tr.markers)m.visible=!on;
        // The fly-through keeps the selection page's dusk: low western sun, warm sky.
        if(on){if(atmos.keepDay===undefined){atmos.keepDay=atmos.day;atmos.sweep=null;atmos.day=.955;applyAtmosphere();}}
        else if(atmos.keepDay!==undefined){atmos.day=atmos.keepDay;atmos.keepDay=undefined;applyAtmosphere();}},   // the white start ball reads as a glitch at drone height
      prepare(key,s){
        closeGuide();clearStationView();
        if(state.mode==='practice')exitPractice();
        if(state.mode==='preview')exitPreview(true);
        selectTrail(key);state.seg=null;state.fullRoute=true;
        setEye(1.7);state.manualFov=false;camera.fov=57;camera.updateProjectionMatrix();
        enterPreview(s,false,true);configureShadow(false,pathPoint(selTrail(),s+30));paintSlopeName(selTrail(),s);buildLead(selTrail(),s);
      },
      land(){spray();sfx.poof();{const tr=selTrail();stamp(Math.round(state.s)+' M',tr.code+' '+tr.name+'  ·  站上坡',{place:'sky',hold:1100});}document.body.classList.add('relief-skiing');document.getElementById('skiTools').hidden=false;if(!reducedMotion){state.runT=0;state.ramp=0;}if(!state.playing)playBtn.click();playBtn.focus({preventScroll:true});},
      visit(kind,key){
        closeGuide();clearStationView();
        if(kind==='practice'){enterPractice();rideBtn.focus({preventScroll:true});}
        if(kind==='chair'){boardChair(key==='f2'?'绅士索':'白虎索').then(()=>document.getElementById('chairTurn').focus({preventScroll:true}));}
      },
      leave(wasFlying){if(wasFlying||state.mode!=='orbit')goHome();trigger.focus({preventScroll:true});}
    });
    reliefView.prime();
  });
  return reliefPrimed;
}
document.getElementById('dockRelief').addEventListener('click',openRelief);
for(const id of ['dayBtn','hudDay'])document.getElementById(id)?.addEventListener('click',startDaySweep);
for(const id of ['nightBtn','hudNight'])document.getElementById(id)?.addEventListener('click',toggleNight);
document.getElementById('skiTools').addEventListener('click',event=>{
  const show=document.body.classList.toggle('ski-tools-open');
  event.currentTarget.setAttribute('aria-pressed',String(show));
  event.currentTarget.textContent=show?'收起工具':'路线工具';
});

/* ---------------- picking ---------------- */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPos = null;
canvas.addEventListener('pointerdown', e => { downPos = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!downPos || state.mode !== 'orbit') return;
  const moved = Math.hypot(e.clientX - downPos[0], e.clientY - downPos[1]);
  downPos = null;
  if (moved > 6) return;
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickMeshes, false);
  if (hits.length) {
    const key = hits[0].object.userData.trailKey;
    descendToTrail(key);
  }
});
canvas.addEventListener('pointermove', e => {
  if (state.mode !== 'orbit') { canvas.style.cursor = ''; return; }
  pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  canvas.style.cursor = raycaster.intersectObjects(pickMeshes, false).length ? 'pointer' : '';
});

/* ---------------- labels / compass / scalebar ---------------- */
let activeStation='',liftRide=null;
const _v = new THREE.Vector3();
function updateLabels() {
  if (labelsEl.dataset.off === '1' || state.mode === 'preview') return;
  const w = window.innerWidth, h = window.innerHeight, placed=[];
  for (const l of labels) {
    _v.copy(l.pos).project(camera);
    if (_v.z > 1 || _v.x < -1.1 || _v.x > 1.1 || _v.y < -1.1 || _v.y > 1.1) {
      l.el.style.display = 'none';
      continue;
    }
    if (l.el.classList.contains('lift') && !liftGroup.visible) { l.el.style.display = 'none'; continue; }
    if (state.mode === 'practice') { l.el.style.display = 'none'; continue; }
    if(l.el.classList.contains('station') && l.el.dataset.station!==activeStation){l.el.style.display='none';continue;}
    if(l.el.classList.contains('line-name') && activeStation!=='总览' && (activeStation||state.style!=='gray')){l.el.style.display='none';continue;}
    if(activeStation && activeStation!=='总览' && !l.el.classList.contains('station')){l.el.style.display='none';continue;}
    if (isVista() && l.el.classList.contains('endpt')) { l.el.style.display = 'none'; continue; }
    l.el.style.display = '';
    const tw=l.el.offsetWidth,th=l.el.offsetHeight;
    const x=THREE.MathUtils.clamp((_v.x+1)*w/2+l.dx,tw/2+7,w-tw/2-7);
    let y=THREE.MathUtils.clamp((1-_v.y)*h/2+l.dy,69,h-105);
    for(const prev of placed){
      if(Math.abs(prev.x-x)<(prev.w+tw)/2+5 && Math.abs(prev.y-y)<th+4)y=prev.y+th+5;
    }
    placed.push({x,y,w:tw});l.el.style.left=x+'px';l.el.style.top=y+'px';
  }
}
const compassSvg = document.querySelector('#compass svg');
const scalebarEl = document.getElementById('scalebar');
const _right = new THREE.Vector3(), _sA = new THREE.Vector3(), _sB = new THREE.Vector3();
function updateCompassScale() {
  const az = state.mode === 'orbit' ? controls.getAzimuthalAngle() : Math.atan2(
    camera.position.x - lookTarget.x, camera.position.z - lookTarget.z
  );
  compassSvg.style.transform = `rotate(${az * 180 / Math.PI}deg)`;
  _right.setFromMatrixColumn(camera.matrixWorld, 0);
  const center = state.mode === 'orbit' ? controls.target : lookTarget;
  for (const L of [50, 100, 200, 500, 1000, 2000]) {
    _sA.copy(center).project(camera);
    _sB.copy(center).addScaledVector(_right, L).project(camera);
    const px = Math.abs(_sB.x - _sA.x) * window.innerWidth / 2;
    if (px <= 150 || L === 2000) {
      scalebarEl.querySelector('i').style.width = `${Math.max(20, px)}px`;
      scalebarEl.querySelector('span').textContent = `${L} m`;
      break;
    }
  }
}

/* ---------------- run summary card: the broadcast-style finish ---------------- */
let runRec=null;
const _lbF=new THREE.Vector3(),_lbB=new THREE.Vector3(),_lbUp=new THREE.Vector3(0,1,0);
const soundState={w:0,c:0,a:-1};
const runCard=document.getElementById('runCard');
function hideRunCard(){runCard.hidden=true;document.body.classList.remove('run-done');}
function showRunCard(tr,end){
  const other=trails.find(t=>t.key!==tr.key);
  document.getElementById('runCardTag').textContent=tr.code+'  '+tr.name+'  ·  '+tr.label.replace(/★/g,'').trim()+'  ·  '+Math.round(runRec.from)+'–'+Math.round(end)+' m';
  document.getElementById('rcOther').textContent='换 '+other.name+' ↗';document.getElementById('rcOther').dataset.key=other.key;
  runCard.hidden=false;document.body.classList.add('run-done');sfx.chord();
  const vals=[['rcDist',Math.round(end-runRec.from)],['rcDrop',Math.round(elevAtDist(tr,runRec.from)-elevAtDist(tr,end))],['rcMax',Math.round(Math.atan(Math.max(0,runRec.maxGrade))*180/Math.PI)],['rcTime',Math.round(runRec.time)]];
  vals.forEach(([id,v],i)=>setTimeout(()=>roll(document.getElementById(id),v),reducedMotion?0:260+i*180));
  document.getElementById('rcAgain').focus({preventScroll:true});
}
document.getElementById('rcAgain').addEventListener('click',()=>{
  const from=runRec?.from??playBase();hideRunCard();state.s=from;snapPreviewPose();state.playing=true;resetRun();runRec=null;syncHud();
});
function backToSelection(key){hideRunCard();sfx.whoosh(1,.5);if(state.mode==='preview')exitPreview(true);if(key)selectTrail(key);openRelief();}
document.getElementById('rcOther').addEventListener('click',e=>backToSelection(e.currentTarget.dataset.key));
document.getElementById('rcPick').addEventListener('click',()=>backToSelection(null));

/* ---------------- main loop ---------------- */
let reliefView=null, reliefOpening=false;
// Arriving straight into trail selection: the vista is covered until the relief opens, so skip drawing it.
const warmOff=new URLSearchParams(location.search).has('nowarm');   // A/B switch for timing the old path
let reliefHold=!warmOff&&document.documentElement.classList.contains('relief-arrival');
if(reliefHold)queueMicrotask(()=>primeRelief().catch(()=>{}));
let pairView=null;
const clock = new THREE.Clock();
let firstFrame = true;
document.addEventListener('visibilitychange',()=>clock.getDelta());

function animate() {
  requestAnimationFrame(animate);
  const elapsed=clock.getDelta();
  if(!document.hidden)step(Math.min(.18,elapsed));
}

function step(dt) {
  if(pairView){pairView.render(dt);return;}
  stepBullet(dt);const sdt=dt*bullet.k;
  if(reliefView?.active){reliefView.render(dt);return;}
  if(reliefHold)return;
  if(liftGroup.visible)for(const [name,lift] of liftViews)
    lift.update(dt,liftRide?.name===name?liftRide.t:null);
  if (realOn && realLayer) {
    realLayer.update(dt);
    // fog + shadow frustum open up with camera distance: close-up slope <-> whole-mountain vista
    const focusPt = state.mode === 'orbit' ? controls.target : lookTarget;
    const d = camera.position.distanceTo(focusPt);
    const t = THREE.MathUtils.smoothstep(d, 120, 1500);
    FOG_REAL.near = (270 + 600 * t) * state.fogK;
    FOG_REAL.far = (5650 + 4250 * t) * state.fogK;
    const wide = d > 700;
    if(wide!==shadowWide)configureShadow(wide);
    else if(!wide && state.mode==='preview' && camera.position.distanceToSquared(sun.target.position)>110*110){
      pathPoint(selTrail(),Math.min(selTrail().L,state.s+38),_q);
      configureShadow(false,_q);
    }
  }

  if(gauge.active){
    gauge.render(dt,lookTarget);
    if(!gauge.active&&gaugeResume){gaugeResume=false;state.playing=true;syncHud();}
  } else if(sideView.active){
    sideView.render(dt,lookTarget);
  } else if (camTween) {
    camTween.t += dt / camTween.dur;
    const k = easeInOut(Math.min(1, camTween.t));
    camera.position.lerpVectors(camTween.fromP, camTween.toP, k);
    if(state.phase==='enter' && camTween.dur>=2)camera.position.y+=Math.sin(Math.PI*k)*82;
    lookTarget.lerpVectors(camTween.fromT, camTween.toT, k);
    camera.lookAt(lookTarget);
    clampCameraAboveGround(1.5);
    if (camTween.t >= 1) { const done = camTween.onDone; camTween = null; done && done(); }
  } else if(liftRide && state.mode==='orbit'){
    const ride=liftRide;
    if(!ride.paused)ride.t=Math.min(1,ride.t+dt/22);
    ride.turn=THREE.MathUtils.lerp(ride.turn,ride.lookBack?1:0,1-Math.exp(-dt*(reducedMotion?40:3)));
    const lift=liftViews.get(ride.name);lift.update(0,ride.t);lift.rideAt(ride.t,camera.position,lookTarget,ride.turn);camera.lookAt(lookTarget);
    document.getElementById('chairFill').style.width=Math.round(ride.t*100)+'%';
    if(ride.t===1)stationView(ride.name,'上站');
  } else if (state.mode === 'practice') {
    const pr = state.practice;
    if (pr.phase === 'ride' && !pr.paused) {
      pr.t = Math.min(1, pr.t + dt / RIDE_SECONDS);
      practice.update(pr.t);
      if (pr.t >= 1) {
        pr.phase = 'top';
        sfx.motor(0);sfx.whoosh(.8,.3);
        realLayer?.resetLook();
        pr.topT = 0;
        syncPracticeHud();
      }
      syncPracticeHud();
    }
    if(pr.phase==='slide'||pr.phase==='bottom'){
      if(!pr.paused&&pr.phase==='slide'){
        pr.t=Math.min(1,pr.t+dt/10);if(pr.t===1){pr.phase='bottom';realLayer?.resetLook();}syncPracticeHud();
      }
      practice.practiceGlide(pr.t,_desired,_desiredT);
    }else if (pr.phase === 'ride') {
      practice.ridePoint(pr.t, _desired);
      practice.rideLook(pr.t, _desiredT);
    } else if (pr.phase === 'top') {
      pr.topT += dt;
      const k = easeInOut(Math.min(1, pr.topT / 1.8));
      practice.topView(k, _desired, _desiredT);
    } else {
      const ev = practice.entryView();
      _desired.copy(ev.pos);
      _desiredT.copy(ev.target);
    }
    const kp = 1 - Math.exp(-5 * dt), kt = 1 - Math.exp(-4 * dt);
    camera.position.lerp(_desired, kp);
    lookTarget.lerp(_desiredT, kt);
    clampCameraAboveGround(1.2);
    if(realOn&&realLayer&&onPracticeGear())realLayer.orientCamera(camera,lookTarget);else camera.lookAt(lookTarget);
  } else if (state.mode === 'preview') {
    const tr = selTrail();
    if (state.playing && state.phase === 'follow') {
      state.runT += sdt;
      state.ramp = isFP() ? fpEnvelope(state.runT) : 1;
      if(!runRec||runRec.trail!==state.selected||state.s<runRec.from-1||Math.abs(state.s-runRec.last)>40)runRec={trail:state.selected,from:state.s,last:state.s,time:0,maxGrade:0};
      state.s += paceFor(tr,state.s) * state.speed * state.ramp * sdt;
      runRec.time+=state.speed*state.ramp*sdt;runRec.maxGrade=Math.max(runRec.maxGrade,gradeAt(tr,state.s));runRec.last=state.s;
      const limit = playLimit();
      if (state.s >= limit) {
        state.s = limit;
        state.playing = false;
        if(!state.seg&&document.body.classList.contains('relief-skiing')&&limit-runRec.from>60)showRunCard(tr,limit);
        else toast(state.seg
          ? `对照段结束（${state.seg.to} m）· 可重播本段或返回鸟瞰`
          : fpWin()
            ? '第一人称段结束（440 m）· 可重播本段或返回鸟瞰'
            : '已到本段终点 · 出站/返回与换道衔接待核，仅独立单段预览');
      }
      syncHud();
    }
    previewDesired(state.s, _desired, _desiredT);
    if (!state.seg && state.s >= tr.L - 0.5) {
      state.endT += dt;
      _desiredT.lerp(landmarkTop, easeInOut(Math.min(1, state.endT / 2.5)));
    } else {
      state.endT = 0;
    }
    // Finish shot: once the run card is up, turn round and look back up the run just skied,
    // rising a little, so the card sits over the mountain instead of the base village.
    if (document.body.classList.contains('run-done') && !reducedMotion && !state.seg) {
      state.doneT = (state.doneT || 0) + dt;
      const k = easeInOut(Math.min(1, state.doneT / 2.8));
      pathPoint(tr, Math.max(0, state.s - 170), _sA);
      _lbF.subVectors(_desiredT, _desired).setY(0); const fl = _lbF.length() || 1; _lbF.divideScalar(fl);
      _lbB.subVectors(_sA, _desired).setY(0); const bl = _lbB.length() || 1; _lbB.divideScalar(bl);
      let ang = Math.atan2(_lbF.z, _lbF.x) - Math.atan2(_lbB.z, _lbB.x);
      ang = Math.atan2(Math.sin(ang), Math.cos(ang));
      const y0 = _desiredT.y;
      _lbF.applyAxisAngle(_lbUp, ang * k);
      _desiredT.copy(_desired).addScaledVector(_lbF, THREE.MathUtils.lerp(fl, Math.min(bl, 160), k));
      _desiredT.y = THREE.MathUtils.lerp(y0, _sA.y + 16, k);
      _desired.y += 2.6 * k;
    } else state.doneT = 0;
    const kp = 1 - Math.exp(-(isFP()?12:6) * dt), kt = 1 - Math.exp(-(isFP()?8:4.5) * dt);
    if(isFP()&&state.playing&&!reducedMotion)_desired.y+=Math.sin(state.runT*6.8)*.014*state.ramp;
    camera.position.lerp(_desired, kp);
    lookTarget.lerp(_desiredT, kt);
    clampCameraAboveGround(1.4);
    if(realOn&&realLayer)realLayer.orientCamera(camera,lookTarget);else camera.lookAt(lookTarget);
    if (isFP() && !reducedMotion && state.phase === 'follow') {
      const sn = state.playing ? Math.min(1, state.ramp * state.speed) : 0;

      pathPoint(tr, Math.max(0, state.s - 4), _sA); pathPoint(tr, state.s + 4, _sB);
      const y1 = Math.atan2(_sB.x - _sA.x, _sB.z - _sA.z);
      pathPoint(tr, state.s + 6, _sA); pathPoint(tr, state.s + 14, _sB);
      let dyaw = Math.atan2(_sB.x - _sA.x, _sB.z - _sA.z) - y1;
      if (dyaw > Math.PI) dyaw -= 2 * Math.PI;
      if (dyaw < -Math.PI) dyaw += 2 * Math.PI;
      // Bank into the run's own bends and the carved S-turns; tilt steering leans the same way.
      fxTurn=THREE.MathUtils.clamp(dyaw/.12+Math.cos((state.s-320)*.084)*.6,-1,1)*sn;
      camera.rotateZ(THREE.MathUtils.clamp(dyaw * 0.9, -0.08, 0.08) * sn + Math.cos((state.s-320)*.084) * .042 * sn + (tilt.goal-tilt.v)*.012);
    }
    bulletCamera();
  } else {
    controls.update();
    controls.target.x = Math.max(X_MIN, Math.min(X_MAX, controls.target.x));
    controls.target.z = Math.max(Z_MIN, Math.min(Z_MAX, controls.target.z));
    controls.target.y = Math.max(Y_MIN, Math.min(Y_MAX + 100, controls.target.y));
    clampCameraAboveGround(3);
    lookTarget.copy(controls.target);
  }

  if (!state.manualFov && !gauge.active) {
    const touring=state.mode==='preview'&&isFP()&&!reducedMotion;
    // Steeper pitch widens the lens (the drop feels like it pulls you in); eases back on the flats.
    const targetFov=touring?57+Math.min(.42,Math.max(0,gradeAt(selTrail(),state.s)))*32*(state.playing?state.ramp:0):55;
    const next=state.seg?55:THREE.MathUtils.lerp(camera.fov,targetFov,1-Math.exp(-dt*4.3));
    if(Math.abs(next-camera.fov)>.002){camera.fov=next;camera.updateProjectionMatrix();}
  }
  updateSkierVisuals();
  // Wind follows playback speed, the edge hiss follows the pitch underfoot.
  {const skiing=state.mode==='preview'&&state.playing&&!sideView.active&&!gauge.active,tr=selTrail();
   const w=skiing?Math.min(1,paceFor(tr,state.s)*state.speed*state.ramp*bullet.k/14):0,c=skiing?Math.min(1,Math.max(0,gradeAt(tr,state.s))*2.4)*state.ramp:0;
   if(Math.abs(w-soundState.w)>.03||Math.abs(c-soundState.c)>.03){soundState.w=w;soundState.c=c;sfx.wind(w);sfx.carve(c);}
   // Mountain air under every view: fuller when the camera is still, thinner under the ski wind.
   const a=skiing?.3:state.mode==='practice'?.6:.75;if(Math.abs(a-soundState.a)>.01){soundState.a=a;sfx.ambience(a);}}
  if(realLayer&&lastGearGaze!==realLayer.lookingAtGear())syncGearGaze();
  updateLabels();
  updateCompassScale();
  stepAtmosphere(dt);stepSlopeName();stepLead(sdt);stepGlare(dt);
  {const run=state.mode==='preview'&&state.playing&&isFP()&&!sideView.active&&!gauge.active&&!reducedMotion&&realOn;speedFx.update(sdt,camera,run,run?fxTurn:0,bullet.on);if(!run)fxTurn*=.9;}
  if(tilt.on||tilt.v){tilt.v+=(tilt.goal-tilt.v)*(1-Math.exp(-dt*4));if(!tilt.on&&Math.abs(tilt.v)<.01)tilt.v=0;}
  // Per-mode grade: miniature tilt from above, speed blur and a tighter vignette on the slope.
  if(state.mode==='preview'){const sp=state.playing?Math.min(1,paceFor(selTrail(),state.s)*state.speed*state.ramp/16):0,steep=THREE.MathUtils.smoothstep(gradeAt(selTrail(),state.s),.18,.36);post.set({tilt:gauge.active?.0:0,speed:(.3+.22*steep)*sp*bullet.k,bloom:.34+.12*bullet.w,threshold:1.1,vignette:.3+.2*sp+.18*bullet.w,sunGlow:glare.v,contrast:.5+.12*bullet.w,sat:1.12,split:.6,expo:1});}
  else if(state.mode==='orbit')post.set({tilt:.45,focus:.42,band:.2,speed:0,bloom:.3,threshold:1.1,vignette:.5,sunGlow:0,contrast:.55,sat:1.16,split:1,expo:realOn?.86:1});
  else post.set({tilt:0,speed:0,bloom:.3,threshold:1.15,vignette:.28,sunGlow:0,contrast:.2,sat:1.05,split:.3,expo:1});
  post.begin();renderer.render(scene, camera);post.end();

  if (firstFrame && !vistaPending) {
    firstFrame = false;
    const loading=document.getElementById('loading');
    if(realOn&&!reducedMotion&&document.documentElement.classList.contains('island-arrival')){
      loading.classList.add('ready');setTimeout(()=>loading.remove(),600);
    }else if(!document.documentElement.classList.contains('relief-arrival'))loading.remove();
    renderer.shadowMap.needsUpdate = true;
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

/* ---------------- vista dock: simplified, always-visible controls ---------------- */
const dockAz = document.getElementById('dockAz');
const dockEl = document.getElementById('dockEl');
const dockFog = document.getElementById('dockFog');
function syncDock() {
  document.getElementById('dockE1').classList.toggle('sel', state.selected === 'e1');
  document.getElementById('dockF2').classList.toggle('sel', state.selected === 'f2');
  document.getElementById('dockPractice').classList.toggle('sel', state.mode === 'practice');
  dockAz.value = sunAz.value;
  dockEl.value = sunEl.value;
  document.getElementById('dockAzVal').textContent = `${sunAz.value}°`;
  document.getElementById('dockElVal').textContent = `${sunEl.value}°`;
  syncEyeUI();
}
dockAz.addEventListener('input', () => { sunAz.value = dockAz.value; applyLightUI(); });
dockEl.addEventListener('input', () => { sunEl.value = dockEl.value; applyLightUI(); });
dockFog.addEventListener('input', () => {
  state.fogK = 0.4 + (parseFloat(dockFog.value) / 100) * 1.5;
  document.getElementById('dockFogVal').textContent = dockFog.value;
});
document.getElementById('dockE1').addEventListener('click', () => descendToTrail('e1'));
document.getElementById('dockF2').addEventListener('click', () => descendToTrail('f2'));
document.getElementById('dockHome').addEventListener('click', goHome);
document.getElementById('dockPanel').addEventListener('click',toggleGuide);

function setRideUI(on){
  document.body.classList.toggle('riding-chair',on);
  document.getElementById('chairControls').hidden=!on;
  document.getElementById('stationsTitle').textContent=on?(liftRide.name+' · 吊椅上行'):'索道与山脚';
  document.getElementById('chairPause').textContent='暂停';
  document.getElementById('chairTurn').textContent='回看山谷';
  for(const id of ['chairPause','chairTurn'])document.getElementById(id).setAttribute('aria-pressed','false');
  document.getElementById('chairFill').style.width='0%';
}
let stationRequest=0;
function clearStationView(){
  stationRequest++;setRideUI(false);
  liftRide=null;document.getElementById('liftStatus').textContent='';
  for(const lift of liftViews.values())lift.guide.visible=false;
  activeStation='';trailGroup.visible=state.mode==='orbit';document.body.classList.remove('station-view');
  document.getElementById('stations').hidden=true;
  document.getElementById('dockLift').setAttribute('aria-expanded','false');
}
async function stationView(name='总览',end='下站'){
  const seq=++stationRequest;setRideUI(false);document.getElementById('fieldTools').open=false;
  liftRide=null;
  document.getElementById('liftStatus').textContent='';
  for(const lift of liftViews.values())lift.guide.visible=name==='总览';
  if(state.mode==='practice')exitPractice();
  if(state.mode==='preview')exitPreview(true);
  closeGuide();await villageReady;if(seq!==stationRequest)return false;
  const hotel=name==='柏悦',overview=name==='总览',lift=liftViews.get((hotel||overview)?'白虎索':name);
  const p=hotel?hotelPos:end==='上站'?lift.top:lift.base;
  if(!p)return;
  trailGroup.visible=overview;activeStation=overview?'总览':hotel?'柏悦':name+end;document.body.classList.add('station-view');
  document.getElementById('stations').hidden=false;
  document.getElementById('dockLift').setAttribute('aria-expanded','true');
  document.querySelectorAll('[data-station-view]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.stationView===activeStation)));
  document.getElementById('togLifts').checked=true;liftGroup.visible=true;
  const target=overview?new THREE.Vector3(490,145,-440):p.clone().add(new THREE.Vector3(0,hotel?3:19,0));
  const dir=lift.fwd.clone().multiplyScalar(end==='上站'?1:-1);
  const pos=p.clone().addScaledVector(dir,hotel?112:106).add(new THREE.Vector3(45,hotel?29:52,32));
  if(overview)pos.set(1320,630,342);
  pos.y=Math.max(pos.y,heightAt(pos.x,pos.z)+24);
  controls.enabled=false;camTween={t:0,dur:1.2,fromP:camera.position.clone(),fromT:lookTarget.clone(),toP:pos,toT:target,onDone:()=>{controls.target.copy(target);controls.enabled=true;controls.update();}};
}
document.getElementById('stationOverview').addEventListener('click',()=>stationView());
async function boardChair(name){
  if(liftRide?.name===name)return;
  const arrival=stationView(name,'下站'), seq=stationRequest;
  await arrival;if(seq!==stationRequest)return;
  const lift=liftViews.get(name),pos=new THREE.Vector3(),target=new THREE.Vector3();
  if(!lift)return;
  lift.rideAt(0,pos,target);
  document.getElementById('liftStatus').textContent='下站 → 上站 · 22 秒行程预览';
  for(const item of labels)if(item.el.classList.contains('station'))item.el.style.display='none';
  activeStation='乘索';liftRide={name,t:0,paused:false,turn:0,lookBack:false};setRideUI(true);
  controls.enabled=false;
  camTween={t:0,dur:reducedMotion?.12:1.1,fromP:camera.position.clone(),fromT:lookTarget.clone(),toP:pos,toT:target};
}
document.querySelectorAll('[data-lift-ride]').forEach(btn=>btn.addEventListener('click',()=>boardChair(btn.dataset.liftRide)));
document.getElementById('ridePrimary').addEventListener('click',()=>boardChair('白虎索'));
document.getElementById('chairPause').addEventListener('click',e=>{
  if(!liftRide)return;liftRide.paused=!liftRide.paused;e.currentTarget.textContent=liftRide.paused?'继续上行':'暂停';e.currentTarget.setAttribute('aria-pressed',String(liftRide.paused));
});
document.getElementById('chairTurn').addEventListener('click',e=>{
  if(!liftRide)return;liftRide.lookBack=!liftRide.lookBack;e.currentTarget.textContent=liftRide.lookBack?'面向山顶':'回看山谷';e.currentTarget.setAttribute('aria-pressed',String(liftRide.lookBack));
});
document.getElementById('chairExit').addEventListener('click',()=>{if(liftRide)stationView(liftRide.name,'上站');});
document.getElementById('dockLift').addEventListener('click',()=>activeStation?goHome():stationView());
document.querySelectorAll('[data-station-view]').forEach(btn=>btn.addEventListener('click',()=>stationView(btn.dataset.stationView.slice(0,3),btn.dataset.stationView.slice(3))));
document.getElementById('surfaceMode').addEventListener('click',async()=>{
  document.getElementById('fieldTools').open=false;
  state.style=state.style==='real'?'gray':'real';if(state.style==='real')await ensureReal();applyStyle();
});
document.getElementById('switchTrail').addEventListener('click',()=>startCompare(state.selected==='e1'?'f2':'e1',state.s>=CMP.from&&state.s<=CMP.to?state.s:CMP.from,state.playing,true));
document.getElementById('wholeRoute').addEventListener('click',()=>{state.seg=null;state.fullRoute=true;resetRun();syncHud();});
document.getElementById('compareStart').addEventListener('click',()=>location.assign(getResortEntryUrl(resort.resort_id,{duo:true})));
async function shareCurrentView(){
  const sel = reliefView?.active ? reliefView.getSelection?.() : null;
  const trailKey = sel?.trail || state.selected || resort.config?.defaultTrail || 'e1';
  const tr = trails.find(t=>t.key===trailKey) || trails[0];
  const dist = sel?.at ?? (state.mode==='preview' ? Math.round(state.s) : null);
  const relHref = getResortEntryUrl(resort.resort_id,
    state.mode==='preview'
      ? { trail: trailKey, preview: true, eye: isFP()?1.7:3.5, play: 0, s: dist ?? 320 }
      : { trail: trailKey, relief: true, at: dist }
  );
  const shareUrl = new URL(relHref, location.href).href;
  const title = `雪瞰 · ${resort.config?.name || resort.name}${tr ? ' ' + tr.name : ''}`;
  const text = tr && dist != null
    ? `滑之前先看一眼：${resort.config?.name || resort.name} ${tr.code} ${tr.name} ${Math.round(dist)} m 处坡面`
    : `滑之前，先在手机上 3D 看一眼${resort.config?.name || resort.name}雪道坡度`;
  if (navigator.share) {
    try { await navigator.share({ title, text, url: shareUrl }); return; }
    catch (err) { if (err?.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(shareUrl);
    toast('已复制坡段链接，可直接发给雪友');
  } catch {
    prompt('复制下方链接分享给雪友：', shareUrl);
  }
}
document.getElementById('shareBtn')?.addEventListener('click', shareCurrentView);
document.getElementById('reliefShare')?.addEventListener('click', shareCurrentView);
document.getElementById('stationBack').addEventListener('click',goHome);
const moreTools=document.getElementById('fieldTools'),lightBox=document.getElementById('lightTools');
function closeLightTools(){
  lightBox.hidden=true;document.getElementById('lightToggle').setAttribute('aria-expanded','false');
}
moreTools.querySelector('summary').addEventListener('click',()=>{if(!moreTools.open)closeLightTools();});
document.addEventListener('pointerdown',e=>{
  if(!moreTools.contains(e.target))moreTools.open=false;
  if(!lightBox.hidden&&!lightBox.contains(e.target)&&!moreTools.contains(e.target))closeLightTools();
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||(!moreTools.open&&lightBox.hidden))return;
  moreTools.open=false;closeLightTools();moreTools.querySelector('summary').focus();e.stopImmediatePropagation();
},true);
document.getElementById('lightToggle').addEventListener('click',e=>{
  document.getElementById('fieldTools').open=false;const el=document.getElementById('lightTools');el.hidden=!el.hidden;e.currentTarget.setAttribute('aria-expanded',String(!el.hidden));
});


/* ---------------- init ---------------- */
const params = new URLSearchParams(location.search);
const cmp = params.get('cmp');
const legacyGray = params.get('gray') === '1';
const defaultVista = !params.has('style') && !legacyGray && !cmp && params.get('preview') !== '1' && !params.has('seg');
const wantReal = params.get('style') === 'real' || defaultVista;
const initKey = (params.get('trail') === 'f2' || cmp === 'f2') ? 'f2' : 'e1';
let initSeg = null;
const segRaw = params.get('seg');
if (segRaw) {
  const [a, b] = segRaw.split('-').map(Number);
  if (Number.isFinite(a) && Number.isFinite(b) && b > a) initSeg = { from: a, to: b };
}
if (cmp && !initSeg) initSeg = { ...CMP };
state.selected = null;
selectTrail(initKey);
state.s = 0;
if (params.get('hud') === '0') setNums(true);
if (params.get('eye') === '1.7') setEye(1.7);
if (params.get('practice') === '1') {
  pendingRide = params.get('ride') === '1';
  enterPractice();
}
if (params.get('bare') === '1') document.body.classList.add('bare');
panel.classList.add('closed');
let vistaPending = wantReal;
if (wantReal) {
  state.style = 'real';
  sunAz.value = LIGHT_REAL.az;
  sunEl.value = LIGHT_REAL.el;
  document.getElementById('sunAzVal').textContent = `${LIGHT_REAL.az}°`;
  document.getElementById('sunElVal').textContent = `${LIGHT_REAL.el}°`;
  if (!initSeg && params.get('preview') !== '1') {
    camera.position.copy(VISTA_HOME.pos);
    controls.target.copy(VISTA_HOME.target);
    lookTarget.copy(VISTA_HOME.target);
    controls.update();
  }
  syncDock();
}
if (initSeg || params.get('preview') === '1') {
  if (initSeg) {
    state.seg = initSeg;
    state.speed = 1;
    document.getElementById('speedSel').value = '1';
    const preset = state.style === 'real' ? LIGHT_REAL : LIGHT_DEFAULT;
    lightByStyle[state.style] = { ...preset };
    sunAz.value = preset.az;
    sunEl.value = preset.el;
    applyLightUI();
  } else {
    const speed = parseFloat(params.get('speed') ?? '1');
    if ([0.5, 1, 2, 4].includes(speed)) {
      state.speed = speed;
      document.getElementById('speedSel').value = String(speed);
    }
  }
  const s = Math.max(0, Math.min(selTrail().L, parseFloat(params.get('s') ?? String(initSeg ? initSeg.from : 0)) || 0));
  if(!initSeg && state.eye<2.5 && (s<320||s>440))state.fullRoute=true;
  enterPreview(s, params.get('play') !== '0', true);
  document.body.classList.add('no-anim');
}
if (wantReal) {
  (async () => {
    await ensureReal();
    vistaPending = false;
    applyStyle();
    if(params.get('duo')==='1'&&realOn){
      try{await openSlopePair(parseFloat(params.get('s')));return;}
      catch(err){console.error(err);toast('双画面对照暂未载入，可重新打开');}
    }
    if(params.get('arrival')==='island'&&state.mode==='orbit'&&!reducedMotion){
      const p=VISTA_HOME.pos.clone(), t=VISTA_HOME.target.clone();
      const above=t.clone().add(p.clone().sub(t).multiplyScalar(1.32));above.y+=260;
      camera.position.copy(above);controls.enabled=false;
      camTween={t:0,dur:1.65,fromP:above,fromT:t.clone(),toP:p,toT:t,onDone:()=>{controls.target.copy(t);controls.enabled=true;}};
      document.body.classList.add('from-island');
    }
    if(state.mode==='orbit' && params.get('relief')==='1'){if(document.prerendering)setTimeout(openRelief,0);else requestAnimationFrame(()=>requestAnimationFrame(openRelief));}
    if(state.mode==='orbit' && params.get('chair')==='1')await boardChair(params.get('line')==='gentleman'?'绅士索':'白虎索');
    if(state.mode==='orbit' && ['lifts','hotel'].includes(params.get('view')))await stationView(params.get('view')==='hotel'?'柏悦':'总览');
    const fv = parseFloat(params.get('fov'));
    if (Number.isFinite(fv) && fv >= 8 && fv <= 75) { state.manualFov=true;camera.fov = fv; camera.updateProjectionMatrix(); }
    const lk = params.get('look');
    if (lk && realLayer) {
      const [ly, lp] = lk.split(',').map(Number);
      if (Number.isFinite(ly) && Number.isFinite(lp)) realLayer.setLook(ly, lp);
    }
    const tk = parseInt(params.get('tick') ?? '0', 10);
    if (tk > 0) for (let i = 0; i < Math.min(tk, 600); i++) step(0.05);
    syncHud();
  })();
}
syncHud();
animate();

/* QA / automation hook */
window.__sv = {
  state: () => ({
    sideView:sideView.progress,mode: state.mode, phase: state.phase, selected: state.selected, playing: state.playing,
    playbackMetersPerSecond:paceFor(selTrail(),state.s), chair:liftRide?{name:liftRide.name,t:liftRide.t,paused:liftRide.paused,lookBack:liftRide.lookBack}:null,
    s: state.s, speed: state.speed, seg: state.seg, numsOff: state.numsOff,
    style: state.style, realReady: !!realLayer, realOn, eye: state.eye,
    runT: +state.runT.toFixed(2), ramp: +state.ramp.toFixed(2),
    practice: state.practice ? { phase: state.practice.phase, t: +state.practice.t.toFixed(2), paused: state.practice.paused } : null,
    skierReady: !!skier,
    skierVis: skier ? skier.group.visible : null,
    tipVis: skier ? skier.rider.visible : null,
    rider:skier?.rider.visible?{foot:skier.rider.position.toArray(),eyeOverEquipment:gearClearance}:null,
    pisteGuests,
    look: realLayer ? realLayer.lookDebug() : null,
    treeCount: realLayer ? realLayer.treeCount : 0,
    nearTreeCount: realLayer ? realLayer.nearTreeCount : 0,
    snowAudit: realLayer && realLayer.audit ? realLayer.audit(state.selected, state.eye) : null,
    cam: camera.position.toArray(),
    fov: camera.fov,
    groundAtCam: heightAt(camera.position.x, camera.position.z),
    clearance: camera.position.y - heightAt(camera.position.x, camera.position.z),
    pitchDeg: Math.atan2(camera.position.y - lookTarget.y, Math.hypot(camera.position.x - lookTarget.x, camera.position.z - lookTarget.z)) * 180 / Math.PI,
  }),
  glare:()=>({hit:glare.hit,realOn,side:sideView.active,v:glare.v,az:lightByStyle.real.az,el:lightByStyle.real.el,day:atmos.day,uv:_sp.toArray()}),
  heightAt,
  heading:(key,a,b)=>{const tr=trails.find(t=>t.key===key),p=pathPoint(tr,a),q=pathPoint(tr,b);return Math.atan2(q.x-p.x,-(q.z-p.z))*180/Math.PI;},
  selectTrail,
  enterPreview,
  exitPreview,
  compare: startCompare,
  setNums,
  tick: (n = 1, dt = 0.05) => { for (let i = 0; i < n; i++) step(dt); },
  landmark: landmarkTop.toArray(),
  setS: s => { state.s = s; syncHud(); },
  trailScreenMid: key => {
    const tr = trails.find(t => t.key === key);
    const p = pathPoint(tr, tr.L * 0.5);
    p.y = heightAt(p.x, p.z) + 1;
    p.project(camera);
    return { x: (p.x + 1) / 2 * window.innerWidth, y: (1 - p.y) / 2 * window.innerHeight };
  },
  trails: trails.map(t => ({ key: t.key, name: t.name, code: t.code, label: t.label, L: t.L, startElev: t.startElev, endElev: t.endElev })),
  resort,
  inventory: resort.inventory,
  selectedDelivery: () => selTrail().delivery,
  sample: (key, s) => sampleTrail(resort.trails.find(t => t.key === key) ?? resort.trails.find(t => t.key === state.selected), s),
  terrainHeight: heightAt,
  scene,
  renderer,
  camera,
  snowLayer: () => realLayer,
  auditTrail: (key, eye) => (realLayer ? realLayer.audit(key, eye ?? state.eye) : null),
  setEye,
  enterPractice,
  exitPractice,
  ride: startRide,
  setSkierLook: p => skier && skier.setLook(p),
  descend: descendToTrail,
  goHome,
  isVista,
  vistaCount: () => (realLayer ? realLayer.vistaCount : 0),
};
