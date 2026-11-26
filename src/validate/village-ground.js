import * as THREE from 'three';
import { mergeGeometries } from './merge-geometry.js';

// A crown must clear both the building and a small margin outside its walls.
export function buildingsAndForecourts(buildings,ways) {
  const rings=[...buildings.map(b=>b.footprint),...ways.filter(w=>w.area).map(w=>w.points)];
  const plots=rings.map(points=>{
    const x=points.map(p=>p[0]),z=points.map(p=>p[1]);
    return {points,minX:Math.min(...x)-3,maxX:Math.max(...x)+3,minZ:Math.min(...z)-3,maxZ:Math.max(...z)+3};
  });
  return (x,z)=>plots.some(p=>{
    if(x<p.minX||x>p.maxX||z<p.minZ||z>p.maxZ)return false;
    let interior=false;
    for(let i=0,j=p.points.length-1;i<p.points.length;j=i++){
      const [ax,az]=p.points[j],[bx,bz]=p.points[i],dx=bx-ax,dz=bz-az;
      if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)interior=!interior;
      const t=THREE.MathUtils.clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1),0,1);
      if((x-ax-t*dx)**2+(z-az-t*dz)**2<9)return true;
    }
    return interior;
  });
}

// Snow-cleared drives and forecourts follow the mapped ways. Width, bank height,
// parked cars and lamps are appearance cues, outside the ski corridors.
export function winterVillage(ways,heightAt,bounds,blocked) {
  const positions=[],colors=[],facilities=[],tint=new THREE.Color(),v=(p,h=0)=>[p[0],heightAt(...p)+h,p[1]];
  const inside=([x,z])=>x>bounds.X_MIN&&x<bounds.X_MAX&&z>bounds.Z_MIN&&z<bounds.Z_MAX;
  function tri(a,b,c,hex){tint.setHex(hex);for(const p of [a,b,c]){positions.push(...p);colors.push(tint.r,tint.g,tint.b);}}
  function quad(a,b,c,d,hex){tri(a,b,c,hex);tri(c,b,d,hex);}
  function shape(geo,hex,x,y,z,angle=0){const g=geo.toNonIndexed();g.rotateY(angle);g.translate(x,y,z);g.deleteAttribute('uv');
    const rgb=new Float32Array(g.attributes.position.count*3);tint.setHex(hex);for(let j=0;j<rgb.length;j+=3){rgb[j]=tint.r;rgb[j+1]=tint.g;rgb[j+2]=tint.b;}
    g.setAttribute('color',new THREE.BufferAttribute(rgb,3));facilities.push(g);}
  function inPoly(p,poly){let odd=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [x,y]=poly[i],[a,b]=poly[j];if((y>p[1])!==(b>p[1])&&p[0]<(a-x)*(p[1]-y)/(b-y)+x)odd=!odd;}return odd;}
  const widths={tertiary:6.7,residential:4.7,unclassified:4.4,service:3.8,pedestrian:3.5,footway:1.9,path:1.4};
  for(const way of ways){
    const pts=way.points;
    if(way.area){
      if(way.kind==='water'||!pts.every(inside))continue;
      const poly=pts.slice(0,-1), tris=THREE.ShapeUtils.triangulateShape(poly.map(p=>new THREE.Vector2(...p)),[]);
      for(const t of tris){const [a,b,c]=t.map(i=>poly[i]),center=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3];if(!blocked(...center))tri(v(a,.14),v(b,.14),v(c,.14),way.kind==='parking'?0xb9c2c0:0xc9ceca);}
      if(way.kind==='parking'){
        const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1]),x0=Math.min(...xs),z0=Math.min(...zs);
        let count=0;
        for(let x=x0+4;x<Math.max(...xs)-4&&count<13;x+=7.8)for(let z=z0+4;z<Math.max(...zs)-3&&count<13;z+=12.9){
          if(!inPoly([x,z],poly)||blocked(x,z)||(Math.floor(x+z)%3===0))continue;
          const y=heightAt(x,z),angle=(way.id%7)*.19;count++;
          shape(new THREE.BoxGeometry(1.74,.64,4.1),[0x6f7777,0xa5a7a0,0x756459,0xd5d9d6][count%4],x,y+.59,z,angle);
          shape(new THREE.BoxGeometry(1.47,.48,2.17),0x6b7879,x,y+1.06,z,angle);
          shape(new THREE.BoxGeometry(1.51,.09,2.08),0xcdd2cc,x,y+1.32,z,angle);
        }
      }
      continue;
    }
    const width=widths[way.kind];if(!width)continue;
    let run=0;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
      if(length<.05)continue;
      const steps=Math.max(1,Math.ceil(length/7)),side=[dz/length,-dx/length];
      const at=(t,offset,j)=>v([a[0]+t*dx+side[0]*offset,a[1]+t*dz+side[1]*offset],j);
      for(let j=1;j<=steps;j++){
        const u=(j-1)/steps,t=j/steps,x=a[0]+dx*(u+t)/2,z=a[1]+dz*(u+t)/2;run+=length/steps;
        if(!inside([x,z])||blocked(x,z))continue;
        const half=width*.5;
        quad(at(u,-half,.11),at(u,half,.11),at(t,-half,.11),at(t,half,.11),width>3?0xb3b9b7:0xd3d8d4);
        if(width<3.5)continue;
        for(const s of [-1,1])quad(at(u,s*half,.12),at(u,s*(half+.65),.38),at(t,s*half,.12),at(t,s*(half+.65),.38),0xe5e8df);
        if(['tertiary','pedestrian'].includes(way.kind)&&run>48){
          run=0;const p=at(t,half+1.1,0);shape(new THREE.CylinderGeometry(.055,.10,3.8,7),0x535e5b,p[0],p[1]+1.9,p[2]);shape(new THREE.BoxGeometry(.60,.14,.33),0x58605c,p[0]+.14,p[1]+3.83,p[2]);
        }
      }
    }
  }
  const obj=new THREE.Group(),geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91,side:THREE.DoubleSide});
  const ground=new THREE.Mesh(geo,mat);ground.receiveShadow=true;obj.add(ground);
  if(facilities.length){const items=new THREE.Mesh(mergeGeometries(facilities),mat);items.castShadow=items.receiveShadow=true;obj.add(items);for(const g of facilities)g.dispose();}
  return obj;
}
