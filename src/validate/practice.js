import * as THREE from 'three';
import { equipCarpet } from './carpet-equipment.js';

/* 新手练习区 · 3D 示意：魔毯输送带 + 练习坡。位置为美术示意（谷底缓坡），
   运营资料出处：万达雪场官网 https://www.wandaresorts.com/cn/snow/ ；接驳关系待核。 */
export const PRACTICE_RECT = { x0: 735, x1: 832, z0: 106, z1: 180 };
export const RIDE_SECONDS = 10;

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function signTexture(title, detail, credit) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#20262c'; c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#e0a437'; c.fillRect(0, 0, 512, 10);
  c.fillStyle = '#f2f5f7';
  c.font = `700 ${credit ? 44 : 64}px system-ui, sans-serif`;
  c.textAlign = 'center';
  c.fillText(title, 256, credit ? 92 : 115);
  c.fillStyle = '#bcd7f2';
  c.font = `400 ${credit ? 30 : 38}px system-ui, sans-serif`;
  c.fillText(detail, 256, credit ? 148 : 185);
  if (credit) {
    c.fillStyle = '#8b949e';
    c.font = '400 22px system-ui, sans-serif';
    c.fillText(credit, 256, 204);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function beltTexture(length) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#343b3d';
  c.fillRect(0, 0, 128, 128);
  for(let row=0;row<16;row++){
    const y=row*8;
    for(let x=-20;x<140;x+=15){
      c.lineWidth=2.1;c.strokeStyle='#53605d';
      c.beginPath();c.moveTo(x,y);c.lineTo(x+6,y+3);c.lineTo(x+12,y);c.stroke();
      c.strokeStyle='#222b2c';c.beginPath();c.moveTo(x,y+2);c.lineTo(x+6,y+5);c.lineTo(x+12,y+2);c.stroke();
    }
  }
  for(let i=0;i<390;i++){c.fillStyle=i%3?'#64716b50':'#d5dbcf83';c.fillRect((i*67)%128,(i*49)%127,1,.7);}
  c.fillStyle='#9a9f94';c.fillRect(0,0,128,1);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.y = length / 0.85;
  t.anisotropy = 4;
  return t;
}

function packedSnowTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 512;
  const c = cv.getContext('2d');
  c.fillStyle = '#f1f5f9';
  c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = '#dce6ed';
  for (let y = 0; y < cv.height; y += 5) c.fillRect(0, y, cv.width, 1);
  c.globalCompositeOperation = 'destination-in';
  for (const [x, y] of [[cv.width, 0], [0, cv.height]]) {
    const fade = c.createLinearGradient(0, 0, x, y);
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(0.13, 'black');
    fade.addColorStop(0.87, 'black');
    fade.addColorStop(1, 'transparent');
    c.fillStyle = fade;
    c.fillRect(0, 0, cv.width, cv.height);
  }
  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createPractice({ scene, heightAt }) {
  const group = new THREE.Group();
  scene.add(group);
  const B = V(800, 0, 152);
  B.y = heightAt(B.x, B.z);
  const LEN = 26;
  const topY = heightAt(B.x - LEN, B.z);
  const rise = topY - B.y;
  const tan = rise / LEN;
  const theta = Math.atan(tan);
  const length = Math.hypot(LEN, rise);
  const beltY = 0.35, eye = 1.6;

  const graphite = new THREE.MeshStandardMaterial({ color: 0x333b40, roughness: 0.8 });
  const rail = new THREE.MeshStandardMaterial({ color: 0x565f62, roughness: 0.65 });
  const amber = new THREE.MeshStandardMaterial({ color: 0xd38b25, roughness: 0.74 });
  const belt = beltTexture(length);
  const rubber = new THREE.MeshStandardMaterial({ map: belt, roughness: 0.95 });
  const ground = (x, z, offset = 0) => V(x, heightAt(x, z) + offset, z);

  const carpet = new THREE.Group();
  equipCarpet(carpet,LEN,tan);
  carpet.position.copy(B);
  carpet.rotation.y = -Math.PI / 2; // local +Z points uphill
  group.add(carpet);
  const part = (geo, mat, x, y, z, pitch = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.x = pitch;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    carpet.add(mesh);
    return mesh;
  };
  const incline = (geo, mat, x, y) => part(geo, mat, x, rise / 2 + y, LEN / 2, -theta);
  incline(new THREE.BoxGeometry(1.4, 0.18, length), graphite, 0, beltY - 0.095);
  const surface = new THREE.PlaneGeometry(1.34, length);
  surface.rotateX(-Math.PI / 2);
  incline(surface, rubber, 0, beltY).castShadow = false;
  const railGeo = new THREE.BoxGeometry(0.12, 0.18, length);
  const trimGeo = new THREE.BoxGeometry(0.035, 0.015, length);
  const housingGeo = new THREE.BoxGeometry(0.24, 0.40, 1.32);
  for (const sx of [-1, 1]) {
    incline(railGeo, rail, sx * 0.73, beltY - 0.04);
    incline(trimGeo, amber, sx * 0.729, beltY + 0.057);
    part(housingGeo, graphite, sx * 0.85, 0.24, 0.05);
    part(housingGeo, graphite, sx * 0.85, rise + 0.24, LEN - 0.05);
  }
  const ramp = new THREE.BoxGeometry(1.38, 0.07, 1.86);
  part(ramp, rail, 0, 0.21, -0.91, -0.12);
  part(ramp, rail, 0, rise + 0.21, LEN + 0.91, 0.12);
  const support = new THREE.BoxGeometry(0.10, 0.32, 0.19);
  for (let z = 0; z <= LEN; z += 6.5) {
    for (const sx of [-1, 1]) {
      part(support, graphite, sx * 0.72, z * tan + 0.10, z);
    }
  }

  // Flexible safety mesh and tension poles along the outer edge of the conveyor.
  const posts=new THREE.MeshStandardMaterial({color:0xb25535,roughness:.75});
  const fenceVertices=[],step=3.9,outer=1.65;
  for(let i=0;i<7;i++){
    const z=i*step, y=z*tan;
    part(new THREE.CylinderGeometry(.028,.039,1.12,7),posts,outer,y+.53,z);
    if(i===6)break;
    for(let k=0;k<14;k++){
      const t=k/14,u=(k+1)/14,z1=z+step*t,z2=z+step*u,sag=t=>.09*Math.sin(Math.PI*t);
      for(let row=0;row<4;row++){
        const a=.24+row*.17,b=.24+(row+1)*.17;
        fenceVertices.push(outer,z1*tan+a-sag(t),z1,outer,z2*tan+b-sag(u),z2,outer,z1*tan+b-sag(t),z1,outer,z2*tan+a-sag(u),z2);
      }
      fenceVertices.push(outer,z1*tan+.97-sag(t),z1,outer,z2*tan+.97-sag(u),z2);
    }
  }
  const fg=new THREE.BufferGeometry();fg.setAttribute('position',new THREE.Float32BufferAttribute(fenceVertices,3));
  carpet.add(new THREE.LineSegments(fg,new THREE.LineBasicMaterial({color:0xae7655,transparent:true,opacity:.72})));
  for(const z of [0,LEN]){
    for(const x of [-.78,.78])part(new THREE.CylinderGeometry(.17,.17,.16,16),rail,x,z*tan+.28,z).rotation.z=Math.PI/2;
  }
  part(new THREE.BoxGeometry(.28,.46,.24),graphite,-1.03,.87,1.85);
  part(new THREE.CylinderGeometry(.058,.069,.07,14),posts,-1.03,1.13,1.85);


  // Place both edges of the learning lane on the existing terrain.
  const poleGeo = new THREE.CylinderGeometry(0.029, 0.041, 0.82, 8);
  const flagGeo = new THREE.BoxGeometry(0.032, 0.26, 0.31);
  const green = new THREE.MeshStandardMaterial({ color: 0x287d6a, roughness: 0.8 });
  const laneCenter = x => 134.5 + 0.7 * Math.sin((x - 779) * Math.PI / 46);
  const laneGeo = new THREE.PlaneGeometry(50, 11, 25, 6);
  laneGeo.rotateX(-Math.PI / 2);
  const lanePos = laneGeo.attributes.position;
  for (let i = 0; i < lanePos.count; i++) {
    const x = 802 + lanePos.getX(i), z = laneCenter(x) + lanePos.getZ(i);
    lanePos.setXYZ(i, x, heightAt(x, z) + 0.12, z);
  }
  laneGeo.computeVertexNormals();
  const packedSnow = new THREE.Mesh(laneGeo, new THREE.MeshStandardMaterial({
    map: packedSnowTexture(), roughness: 0.92, opacity: 0.58, transparent: true, depthWrite: false,
  }));
  packedSnow.receiveShadow = true;
  group.add(packedSnow);
  for (const x of [779, 787, 796, 805, 815, 825]) {
    for (const sx of [-1, 1]) {
      const z = laneCenter(x) + sx * 5.1;
      const mat = sx < 0 ? green : amber;
      const pole = new THREE.Mesh(poleGeo, graphite);
      pole.position.copy(ground(x, z, 0.41));
      pole.castShadow = true;
      const flag = new THREE.Mesh(flagGeo, mat);
      flag.position.copy(ground(x, z - sx * 0.12, 0.70));
      flag.castShadow = true;
      group.add(pole, flag);
    }
  }

  function addSign(pos, yaw, width, h, y, texture) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshStandardMaterial({
      map: texture, roughness: 0.75, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.24,
    }));
    face.position.copy(pos);
    face.position.y += y;
    face.rotation.y = yaw;
    const back = new THREE.Mesh(new THREE.BoxGeometry(width, h, 0.05), graphite);
    back.position.copy(face.position).add(V(-Math.sin(yaw) * 0.027, 0, -Math.cos(yaw) * 0.027));
    back.rotation.y = yaw;
    back.castShadow = true;
    const postGeo = new THREE.CylinderGeometry(0.035, 0.045, y, 8);
    for (const sx of [-width * 0.39, width * 0.39]) {
      const post = new THREE.Mesh(postGeo, graphite);
      post.position.copy(pos).add(V(Math.cos(yaw) * sx, y / 2, -Math.sin(yaw) * sx));
      post.castShadow = true;
      group.add(post);
    }
    group.add(face, back);
  }
  addSign(ground(801.5, 156.7), 1.27, 1.55, .775, 1.22,
    signTexture('魔毯入口', '练习坡上行  ↑'));
  addSign(ground(782, 140.7), -Math.PI / 2, 1.9, 0.95, 1.15,
    signTexture('练习坡', '沿标旗下滑'));

  // Ski-school groups are local scale references, each pair stands on the snow.
  const contactMap=document.createElement('canvas');contactMap.width=contactMap.height=48;
  const ctx=contactMap.getContext('2d'), gradient=ctx.createRadialGradient(24,24,0,24,24,24);
  gradient.addColorStop(0,'rgba(39,52,54,.50)');gradient.addColorStop(1,'rgba(39,52,54,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,48,48);
  const contact=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(contactMap),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  // Instructor, child and a waiting adult. main.js stands the shared 3D skier rig on these
  // spots (the old photo billboards turned with the camera and ignored the light).
  const school=[
    {x:789.5,z:141.6,toward:[791.0,141.1],scale:.97,color:0x26384a},
    {x:791.0,z:141.1,toward:[789.5,141.6],scale:.7,color:0xc9a43a},
    {x:800.7,z:148.4,toward:[804,152],scale:.95,color:0x7a3b52},
  ];
  for(const {x,z} of school){
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.72),contact);
    shadow.rotation.x=-Math.PI/2;shadow.position.copy(ground(x+.12,z+.12,.055));group.add(shadow);
  }

  const rideZ = t => 1.2 + t * (LEN - 2.4);
  const beltWorld = (z, offset, out) => carpet.localToWorld(out.set(0, z * tan + offset, z));
  function ridePoint(t, out = new THREE.Vector3()) {
    return beltWorld(rideZ(t), beltY + eye, out);
  }
  const sight = 7, lookDrop = 1.2;
  const ridePitch = tan * sight - lookDrop;
  function rideLook(t, out = new THREE.Vector3()) {
    return beltWorld(rideZ(t) + sight, beltY + eye - lookDrop, out);
  }
  const entryPos = ground(809.4, 156.8, 1.76);
  const entryTarget = ground(797, 150.5, 1.42);
  const exitPos = ground(773, 139.2, 1.72);
  const exitTarget = ground(809, laneCenter(809), 0.55);
  const yawEnd = 2 * Math.PI + Math.atan2(exitTarget.z - exitPos.z, exitTarget.x - exitPos.x);
  const exitPitch = (exitTarget.y - exitPos.y) * sight / Math.hypot(exitTarget.x - exitPos.x, exitTarget.z - exitPos.z);
  function topView(turn, pos, target) {
    ridePoint(1, pos).lerp(exitPos, turn);
    const yaw = THREE.MathUtils.lerp(Math.PI, yawEnd, turn);
    target.set(
      pos.x + Math.cos(yaw) * sight,
      pos.y + THREE.MathUtils.lerp(ridePitch, exitPitch, turn),
      pos.z + Math.sin(yaw) * sight,
    );
  }
  function practiceGlide(t,pos,target){
    const x=776+38*t;
    const z=laneCenter(x)+2*Math.cos(t*Math.PI*2-.2);
    pos.copy(ground(x,z,1.58));const ahead=Math.min(1.15,t+.16),ax=776+38*ahead;
    target.copy(ground(ax,laneCenter(ax)+2*Math.cos(ahead*Math.PI*2-.2),1.20));
  }
  function update(progress) {
    belt.offset.y = progress * (LEN - 2.4) / LEN * belt.repeat.y % 1;
  }
  return {
    group, update, ridePoint, rideLook, topView, practiceGlide,
    beltGradient:-tan,
    beltContact(worldX,out){return beltWorld(B.x-worldX,beltY+.006,out);},
    entryView: () => ({ pos: entryPos, target: entryTarget }),
    labelPos: V(790, heightAt(790, 152) + 5.6, 152),
    queuePos: V(810, heightAt(810, 149), 149),
    rect: PRACTICE_RECT,
    school,
  };
}
