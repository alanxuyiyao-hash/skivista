import * as THREE from 'three';
import {makeFir,spruceSpray} from './spruce-boughs.js';
import { buildVillage } from './lift-scene.js';
import { buildingsAndForecourts } from './village-ground.js';

function randomFor(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

async function localAsset(name) {
  const response = await fetch('real/' + name);
  if (!response.ok) throw Error(name + ' · ' + response.status);
  return response;
}

async function readCover(terrain) {
  const source = await localAsset('winter-cover.webp');
  const bitmap = await createImageBitmap(await source.blob());
  const canvas = document.createElement('canvas');
  const { width, height } = bitmap;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.drawImage(bitmap, 0, 0);
  const pixels = context.getImageData(0, 0, width, height).data;
  bitmap.close();
  return (x, z) => {
    const col = Math.round((x - terrain.X_MIN) / (terrain.X_MAX - terrain.X_MIN) * (width - 1));
    const row = Math.round((z - terrain.Z_MIN) / (terrain.Z_MAX - terrain.Z_MIN) * (height - 1));
    return pixels[4 * (row * width + col)] / 255;
  };
}

function firStems(records,terrain,layer) {
  const geo=new THREE.CylinderGeometry(.004,.023,.98,5,1);
  geo.translate(0,.49,0);
  const mat=new THREE.MeshStandardMaterial({color:0x675e51,roughness:1});
  const mesh=new THREE.InstancedMesh(geo,mat,records.length),object=new THREE.Object3D();
  records.forEach(({x,z,h},i)=>{
    object.position.set(x,terrain.heightAt(x,z)-.28,z);object.scale.setScalar(h);object.updateMatrix();mesh.setMatrixAt(i,object.matrix);
  });
  mesh.computeBoundingSphere();mesh.name='Spruce stems';layer.add(mesh);
}

function trailEdges(trails) {
  const edges = [];
  for (const trail of trails) {
    for (let i = 1; i < trail.pts.length; i++) {
      const a = trail.pts[i - 1], b = trail.pts[i];
      const x = a[0] ?? a.x, z = a[2] ?? a.z;
      const dx = (b[0] ?? b.x) - x, dz = (b[2] ?? b.z) - z;
      edges.push({ x, z, dx, dz, lengthSq: dx * dx + dz * dz || 1 });
    }
  }
  return edges;
}

function clearOfTrails(x, z, edges, radius) {
  return !edges.some(e => {
    const along = THREE.MathUtils.clamp(((x - e.x) * e.dx + (z - e.z) * e.dz) / e.lengthSq, 0, 1);
    return (x - e.x - along * e.dx) ** 2 + (z - e.z - along * e.dz) ** 2 < radius * radius;
  });
}

function addForest(layer, terrain, inside, trails, buildings, cover) {
  const random = randomFor(428192), trees = [], spacing = 49;
  const developed = buildingsAndForecourts(buildings, []), edges = trailEdges(trails);
  for (let row = terrain.Z_MIN; row < terrain.Z_MAX; row += spacing) {
    for (let col = terrain.X_MIN; col < terrain.X_MAX; col += spacing) {
      const cx = col + spacing * random(), cz = row + spacing * random();
      if (!inside(cx, cz, 0)) continue;
      const density = cover(cx, cz);
      const patch = .65 + .22 * Math.sin(cx / 65 + cz / 172) + .12 * Math.sin(cz / 46 - cx / 99);
      if (density < .32 || random() > density * patch) continue;
      const adult = 14 + random() * 5.5, angle = random() * Math.PI * 2;
      const count = 3 + Math.floor(random() * 6);
      for (let i = 0; i < count; i++) {
        const yaw = angle + 2.40 * i + (random() - .5) * .52;
        const reach = i ? (5.8 + random() * 2.2) * Math.sqrt(i) : 0;
        const x = cx + Math.cos(yaw) * reach, z = cz + Math.sin(yaw) * reach;
        const h = i ? adult * (.55 + random() * .54) : adult;
        if (x < terrain.X_MIN || x >= terrain.X_MAX || z < terrain.Z_MIN || z >= terrain.Z_MAX) continue;
        if (!inside(x, z, h * .32) || cover(x, z) < .32) continue;
        if (developed(x, z) || !clearOfTrails(x, z, edges, 20 + .32 * h)) continue;
        trees.push({x, z, h, key: random()});
      }
    }
  }
  if (!trees.length) return;
  // Random priority preserves stands across the entire table when using the cap.
  trees.sort((a, b) => a.key - b.key);
  trees.length = Math.min(2700, trees.length);
  const deciduous=trees.filter(t=>{
    const pool=Math.sin(t.x*.374+t.z*.153)*382.758;
    return pool-Math.floor(pool)<(terrain.heightAt(t.x,t.z)<155?.19:.09);
  });
  const deciduousKeys=new Set(deciduous);
  const conifers=trees.filter(t=>!deciduousKeys.has(t));
  firStems(conifers,terrain,layer);
  if(deciduous.length){
    const cards=new THREE.PlaneGeometry(.63,1).translate(0,.5,0);
    const cross=cards.clone().rotateY(Math.PI/2);
    const size=new THREE.Object3D(),color=new THREE.Color();
    for(let form=0;form<2;form++){
      const subset=deciduous.filter((_,i)=>i%2===form);
      if(!subset.length)continue;
      const photo=new THREE.TextureLoader().load('real/winter-tree-'+form+'.webp');
      photo.colorSpace=THREE.SRGBColorSpace;
      const mat=new THREE.MeshBasicMaterial({map:photo,alphaTest:.32,alphaToCoverage:true,side:THREE.DoubleSide});
      for(const geo of [cards,cross]){
        const mesh=new THREE.InstancedMesh(geo,mat,subset.length);
        subset.forEach(({x,z,h},i)=>{
          const factor=.72+(Math.sin(x*.13-z)*.5+.5)*.26;
          size.position.set(x,terrain.heightAt(x,z)-.24,z);size.rotation.y=(x+z)*.35;
          size.scale.set(h*(.76+factor*.33),h*factor,h*(.76+factor*.33));size.updateMatrix();mesh.setMatrixAt(i,size.matrix);
          color.setRGB(.66*factor,.70*factor,.68*factor);mesh.setColorAt(i,color);
        });
        mesh.computeBoundingSphere();layer.add(mesh);
      }
    }
  }
  const material = new THREE.MeshStandardMaterial({map:spruceSpray(),vertexColors:true,roughness:1,alphaTest:.20,alphaToCoverage:true,side:THREE.DoubleSide});
  material.forceSinglePass=true;
  const transform = new THREE.Object3D(), color = new THREE.Color();
  for (let species = 0; species < Math.min(3, conifers.length); species++) {
    const batch = conifers.filter((_, i) => i % 3 === species);
    const mesh = new THREE.InstancedMesh(makeFir(1201 + species * 193), material, batch.length);
    mesh.name = 'Relief forest ' + (species + 1);
    batch.forEach(({x,z,h}, i) => {
      const width = h * (.82 + random() * .33);
      transform.position.set(x, terrain.heightAt(x, z) - .28, z);
      transform.rotation.set(0, random() * Math.PI * 2, 0);
      transform.scale.set(width, h, width);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      color.setRGB(.68 + random() * .25, .75 + random() * .19, .80 + random() * .18);
      mesh.setColorAt(i, color);
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    layer.add(mesh);
  }
}

export async function addReliefFeatures(group, terrain, inside, trails) {
  const [cover, records] = await Promise.all([
    readCover(terrain),
    localAsset('wanda-buildings.json').then(response => response.json()),
  ]);
  const layer = new THREE.Group();
  layer.name = 'Relief forest and village';
  const buildings = records.filter(b => b.footprint.length >= 3 && b.footprint.every(([x,z]) => inside(x,z,1)));
  // Give the forest and the village a frame each instead of sharing one with the terrain build.
  const frame = () => new Promise(r => document.prerendering ? setTimeout(r, 0) : requestAnimationFrame(() => setTimeout(r, 0)));
  await frame();
  addForest(layer, terrain, inside, trails, records, cover);
  await frame();
  if (buildings.length) {
    // Existing batched facades and hipped snow roofs follow the mapped polygons.
    const village = buildVillage(buildings, (x,z) => terrain.heightAt(x,z)).mesh;
    village.name = 'Relief village';
    layer.add(village);
  }
  group.add(layer);
  return layer;
}
