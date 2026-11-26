import * as THREE from 'three';
import { mergeGeometries } from './merge-geometry.js';

export function equipCarpet(carpet, length, incline) {
  const up=new THREE.Vector3(0,1,0);
  const mats={
    alloy:new THREE.MeshStandardMaterial({color:0xabb6b5,metalness:.46,roughness:.42}),
    rubber:new THREE.MeshStandardMaterial({color:0x333c40,roughness:.91}),
    snow:new THREE.MeshStandardMaterial({color:0xe9eee8,roughness:.93}),
    glass:new THREE.MeshStandardMaterial({color:0xc0d5d6,roughness:.3,metalness:.17,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide}),
    frost:new THREE.MeshStandardMaterial({color:0xdae3e1,roughness:.57,transparent:true,opacity:.53,depthWrite:false,side:THREE.DoubleSide}),
    paint:new THREE.MeshStandardMaterial({color:0xc65b35,roughness:.7}),
    wood:new THREE.MeshStandardMaterial({map:new THREE.TextureLoader().load('real/lodge-cedar.webp'),roughness:.88}),
    stone:new THREE.MeshStandardMaterial({map:new THREE.TextureLoader().load('real/lodge-masonry.webp'),roughness:.92}),
    window:new THREE.MeshStandardMaterial({color:0x536b6d,metalness:.27,roughness:.34})
  };
  for(const m of [mats.wood,mats.stone])m.map.colorSpace=THREE.SRGBColorSpace;
  const buckets=new Map(),v=(x,y,z)=>new THREE.Vector3(x,y+z*incline,z);
  function add(geo,mat) {
    const g=geo.index?geo.toNonIndexed():geo;
    g.deleteAttribute('uv1');
    if(!buckets.has(mat))buckets.set(mat,[]);buckets.get(mat).push(g);
  }
  function rail(a,b,r,mat){
    const d=b.clone().sub(a),geo=new THREE.CylinderGeometry(r,r,d.length(),9);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,d.normalize()));
    const mid=a.clone().lerp(b,.5);geo.translate(mid.x,mid.y,mid.z);add(geo,mat);
  }
  function box(w,h,d,x,y,z,mat,pitch=0,roll=0){
    const geo=new THREE.BoxGeometry(w,h,d);geo.rotateZ(roll);geo.rotateX(pitch);const p=v(x,y,z);geo.translate(p.x,p.y,p.z);add(geo,mat);
  }
  // The gallery starts beyond the loading ramp. Three-centimetre tubular arches
  // and the clear sheets share their profile so the roof never clips the rider.
  const section=[[-1.05,.48],[-1.05,1.95],[-.98,2.33],[-.77,2.57],[-.44,2.75],[0,2.81],[.44,2.75],[.77,2.57],[.98,2.33],[1.05,1.95],[1.05,.48]];
  const z0=3.1,z1=length-3.5,bays=7;
  for(let k=0;k<=bays;k++){
    const z=z0+(z1-z0)*k/bays;
    for(let j=1;j<section.length;j++){
      const a=section[j-1],b=section[j];rail(v(a[0],a[1],z),v(b[0],b[1],z),.031,mats.alloy);
    }
    for(const x of [-1.05,1.05])box(.16,.08,.24,x,.46,z,mats.rubber);
  }
  for(let j=0;j<section.length;j++){
    const [x,y]=section[j];if([0,2,4,6,8,10].includes(j))rail(v(x,y,z0),v(x,y,z1),.017,mats.alloy);
    if(j===0)continue;
    const [px,py]=section[j-1],a=v(px,py,z0),b=v(x,y,z0),c=v(px,py,z1),d=v(x,y,z1);
    const g=new THREE.BufferGeometry().setFromPoints([a,c,b,b,c,d]);g.computeVertexNormals();
    g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,0,1,1,0,1,0,0,1,1,1],2));add(g,j>=4&&j<=7?mats.frost:mats.glass);
  }
  for(const x of [-1.02,1.02]){
    rail(v(x,.66,z0),v(x,.66,z1),.047,mats.alloy);
    for(let z=z0+.7;z<z1;z+=2.6)box(.12,.06,1.44,x,.49,z,mats.snow,-Math.atan(incline));
  }
  for(let z=0;z<length;z+=1.6)for(const x of [-.74,.74])
    box(.048,.015,.074,x,.42,z,mats.rubber,-Math.atan(incline));
  // Small timber operator hut, a shallow pitched roof, glazing and a ski rack by the loading gate.
  const hx=-4.15,hz=-1.9;
  box(3.5,.45,3.35,hx,.20,hz,mats.stone);box(3.32,2.04,3.19,hx,1.44,hz,mats.wood);
  for(const side of [-1,1]){
    box(1.94,.15,3.77,hx+side*.88,2.59,hz,mats.wood,0,-side*.22);
    box(1.97,.105,3.81,hx+side*.88,2.70,hz,mats.snow,0,-side*.22);
  }
  box(.03,.98,1.92,hx+1.68,1.68,hz,mats.window);
  for(const z of [-.95,0,.95])box(.085,1.13,.073,hx+1.70,1.67,hz+z,mats.wood);
  box(1.67,.81,.03,hx+.17,1.60,hz+1.611,mats.window);
  rail(v(-2.15,.08,-3.7),v(-2.15,.94,-3.7),.04,mats.alloy);rail(v(-2.15,.08,-1.35),v(-2.15,.94,-1.35),.04,mats.alloy);
  rail(v(-2.15,.8,-3.7),v(-2.15,.8,-1.35),.03,mats.alloy);
  for(let i=0;i<5;i++)box(.085,1.35+.05*(i%2),.041,-2.18,.70,-3.40+i*.29,i%2?mats.paint:mats.rubber,0,-.16);
  // Emergency stop, status lamp and snow-capped entrance marker.
  box(.22,1.04,.22,-1.15,.55,-.38,mats.alloy);box(.33,.36,.28,-1.15,1.18,-.38,mats.paint);
  box(.22,.09,.22,-1.15,1.42,-.38,mats.rubber);box(.16,.12,.16,-1.15,1.49,-.38,mats.snow);
  for(const [mat,parts] of buckets) {
    const mesh=new THREE.Mesh(mergeGeometries(parts),mat);
    mesh.castShadow=mat!==mats.glass&&mat!==mats.frost;mesh.receiveShadow=true;
    if(mat===mats.glass||mat===mats.frost)mesh.renderOrder=2;
    carpet.add(mesh);for(const g of parts)g.dispose();
  }
}
