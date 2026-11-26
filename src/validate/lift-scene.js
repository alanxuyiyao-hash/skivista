import * as THREE from 'three';
import { mergeGeometries } from './merge-geometry.js';
import { lodgeFacades } from './village-facades.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const up = V(0, 1, 0);

function solids() {
  const parts = [];
  function add(geometry, color, position, rotation) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    if (rotation) g.applyQuaternion(rotation);
    if (position) g.translate(position.x, position.y, position.z);
    const colors = new Float32Array(g.attributes.position.count * 3),
      tint = new THREE.Color(color);
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
  }
  function box(w, h, d, color, p, rotation) {
    add(new THREE.BoxGeometry(w, h, d), color, p, rotation);
  }
  function bar(a, b, r, color) {
    const dir = b.clone().sub(a);
    if (dir.length() < 0.01) return;
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    add(new THREE.CylinderGeometry(r, r, dir.length(), 8), color, a.clone().lerp(b, 0.5), q);
  }
  function mesh() {
    const m = new THREE.Mesh(
      mergeGeometries(parts),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.81, side: THREE.DoubleSide }),
    );
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  return { add, box, bar, mesh };
}

export function createLift(points, seats, heightAt) {
  if (points[0].y > points.at(-1).y) points = [...points].reverse();
  const base = points[0].clone(),
    top = points.at(-1).clone(),
    fwd = top.clone().sub(base).setY(0).normalize();
  const side = V(fwd.z, 0, -fwd.x),
    yaw = Math.atan2(fwd.x, fwd.z);
  const facing = new THREE.Quaternion().setFromAxisAngle(up, yaw);
  const g = new THREE.Group(),
    kit = solids();
  const local = (p, x, y, z) =>
    p.clone().addScaledVector(side, x).addScaledVector(fwd, z).addScaledVector(up, y);
  const run = new THREE.CurvePath();
  for (let n = 1; n < points.length; n++) run.add(new THREE.LineCurve3(points[n - 1], points[n]));
  const station = (t) => {
    const p = run.getPointAt(t);
    p.y = heightAt(p.x, p.z);
    return p;
  };
  const n = Math.ceil(run.getLength() / 102);
  const towers = Array.from({ length: n + 1 }, (_, i) => station(i / n));
  for (const [i, p] of towers.entries()) {
    const end = i === 0 || i === n,
      h = end ? 6.7 : 10.1;
    if (end) {
      for (const x of [-2.7, 2.7])
        for (const z of [-6, 6]) kit.bar(local(p, x, 0, z), local(p, x, h, z), 0.25, 0x555e61);
      kit.box(9, 0.6, 19, 0x37494e, local(p, 0, h - 0.55, 0), facing);
      kit.box(9.3, 0.4, 19.4, 0xdce5e6, local(p, 0, h, 0), facing);
      kit.box(5.8, 3.9, 6.2, 0x655047, local(p, 7, 2, -3), facing);
      kit.box(4.9, 1.3, 6.27, 0x405a63, local(p, 7, 2.65, -3), facing);
      kit.box(6.8, 0.38, 7.5, 0xe4e9e7, local(p, 7, 4.13, -3), facing);
    } else {
      kit.box(1.6, 0.7, 1.7, 0x92999a, local(p, 0, 0.35, 0), facing);
      kit.bar(p, local(p,0,h,0),.28,0x596168);
      kit.bar(local(p,0,.55,0),local(p,0,2.05,0),.40,0xb96742);
      for(let yy=2.5;yy<h-.4;yy+=.51)kit.bar(local(p,-.16,yy,-.34),local(p,.16,yy,-.34),.022,0x8b928d);
      kit.box(7, 0.34, 0.58, 0x474e53, local(p, 0, h, 0), facing);
      for (const x of [-2.75, 2.75]) {
        kit.bar(local(p, 0, h - 2.2, 0), local(p, x, h, 0), 0.105, 0x60696c);
        kit.box(.36,.24,2.85,0x394044,local(p,x,h-.16,.1),facing);
        for (const z of [-.91,-.34,.34,.91]){
          const wheel=new THREE.CylinderGeometry(.24,.24,.18,14);
          wheel.rotateZ(Math.PI/2);kit.add(wheel,0x343c3c,local(p,x,h-.14,z),facing);
        }
      }
    }
    p.y += h + 0.1;
  }
  const lanes = [];
  for (const direction of [-1, 1]) {
    const cable = [];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 12; k++) {
        const t = k / 12,
          p = towers[i].clone().lerp(towers[i + 1], t);
        p.y -= 4 * t * (1 - t) * 2.1;
        cable.push(p.addScaledVector(side, 2.75 * direction));
      }
    cable.push(towers[n].clone().addScaledVector(side, 2.75 * direction));
    g.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(cable),
        new THREE.LineBasicMaterial({ color: 0x38474c }),
      ),
    );
    lanes.push(cable);
  }
  function terminal(p, upper) {
    const ends = [];
    for (let i = 1; i <= 8; i++) {
      const theta = (i * Math.PI) / 8;
      ends.push(
        local(p, (upper ? -1 : 1) * 2.75 * Math.cos(theta), 0, (upper ? 1 : -1) * 2.75 * Math.sin(theta)),
      );
    }
    return ends;
  }
  const path = [
    ...lanes[0],
    ...terminal(towers[n], true),
    ...lanes[1].slice(0, -1).reverse(),
    ...terminal(towers[0], false),
  ];
  const cumulative = [0];
  for (let i = 1; i < path.length; i++)
    cumulative.push(cumulative.at(-1) + path[i - 1].distanceTo(path[i]));
  const total = cumulative.at(-1),
    upLength = cumulative[lanes[0].length - 1];
  function at(distance, out) {
    const s = THREE.MathUtils.euclideanModulo(distance, total);
    let lo = 0,
      hi = cumulative.length - 1;
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1;
      if (cumulative[k] <= s) lo = k;
      else hi = k;
    }
    return out.lerpVectors(
      path[lo],
      path[hi],
      (s - cumulative[lo]) / Math.max(0.001, cumulative[hi] - cumulative[lo]),
    );
  }
  const chair = solids(),
    w = seats * 0.48;
  chair.bar(V(0, -0.08, 0), V(0, -1.3, 0), 0.041, 0x49565a);
  for (const x of [-w * 0.49, w * 0.49]) {
    chair.bar(V(0, -1.3, 0), V(x, -1.8, -0.13), 0.04, 0x5d6969);
    chair.bar(V(x, -1.8, -0.13), V(x, -2.94, -0.15), 0.038, 0x56666a);
    chair.bar(V(x, -2.94, -0.15), V(x, -2.94, 0.4), 0.035, 0x5c6667);
    chair.bar(V(x, -2.36, -0.16), V(x, -2.36, 0.67), 0.03, 0x657273);
  }
  chair.bar(V(-w*.49,-2.36,.67),V(w*.49,-2.36,.67),.038,0x505d61);
  for(const x of [-w*.25,w*.25]){
    chair.bar(V(x,-2.36,.65),V(x,-3.45,.83),.027,0x677473);
    chair.bar(V(x-.29,-3.45,.83),V(x+.29,-3.45,.83),.038,0x424e51);
  }
  for (let i = 0; i < seats; i++) {
    const x = -w * 0.5 + 0.24 + i * 0.48;
    chair.box(0.45, 0.095, 0.5, 0x374e56, V(x, -2.9, 0.08));
    chair.box(0.45, 0.39, 0.072, 0x48616a, V(x, -2.67, -0.145));
  }
  const seat = chair.mesh(),
    count = Math.max(6, Math.round(total / 46));
  const chairs = new THREE.InstancedMesh(seat.geometry, seat.material, count);
  chairs.castShadow = true;
  chairs.frustumCulled = false;
  chairs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.add(chairs);
  const matrix = new THREE.Matrix4(),
    here = V(0, 0, 0),
    ahead = V(0, 0, 0);
  let distance = 0;
  function distanceOnRide(t){return 6 + (upLength-14)*t;}
  function update(dt, passenger=null) {
    distance=passenger==null?(distance+dt*2.6)%total:distanceOnRide(passenger);
    for (let i = 0; i < count; i++) {
      const s = distance + (i * total) / count;
      at(s, here);
      at(s + 0.28, ahead);
      matrix.makeRotationY(Math.atan2(ahead.x - here.x, ahead.z - here.z));
      matrix.setPosition(here);
      chairs.setMatrixAt(i, matrix);
    }
    chairs.instanceMatrix.needsUpdate = true;
  }
  const travel=V(0,0,0),localSide=V(0,0,0);
  function rideAt(t,pos,target,turn=0) {
    const d=distanceOnRide(t);
    at(d,pos);at(d+15,target);
    travel.copy(target).sub(pos);const slope=travel.y/Math.max(.1,Math.hypot(travel.x,travel.z));
    travel.y=0;travel.normalize();localSide.set(travel.z,0,-travel.x);
    pos.y-=1.94;pos.addScaledVector(travel,-.28).addScaledVector(localSide,-.45);
    const angle=turn*(Math.PI-.16)-.09;
    target.copy(pos).addScaledVector(travel,24*Math.cos(angle)).addScaledVector(localSide,24*Math.sin(angle));
    target.y+=24*(slope*Math.cos(angle)-.105);
  }
  const guide = new THREE.Group();
  const survey = new THREE.MeshBasicMaterial({
    color: seats === 4 ? 0x478d84 : 0xc28346,
    depthTest: false,
    toneMapped: false,
    transparent: true,
    opacity: 0.84,
  });
  const guidePts = lanes[0].filter((_, i) => i % 3 === 0);
  const ribbon = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(guidePts), guidePts.length, 1.35, 4, false),
    survey,
  );
  ribbon.renderOrder = 4;
  guide.add(ribbon);
  for (let i = 10; i < lanes[0].length - 1; i += 25) {
    const a = lanes[0][i],
      b = lanes[0][i + 1];
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(3.6, 12, 7), survey);
    arrow.position.copy(a);
    arrow.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    arrow.renderOrder = 5;
    guide.add(arrow);
  }
  guide.visible = false;
  g.add(guide, kit.mesh());
  update(0);
  return { group: g, base, top, fwd, update, rideAt, guide };
}

// Clip each footprint triangle against parallel roof planes so ridges follow the
// building's real plan. Concave wings and reentrant corners retain their footprint.
function snowRoof(points, kit, eaves, large, variation, walls, station) {
  const n = points.length;
  let axis = [1, 0],
    longest = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i],
      b = points[(i + 1) % n],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz);
    if (len > longest) {
      longest = len;
      axis = [dx / len, dz / len];
    }
  }
  const across = (p) => -p[0] * axis[1] + p[1] * axis[0];
  const low = Math.min(...points.map(across)),
    high = Math.max(...points.map(across));
  const bays = Math.max(1, Math.round((high - low) / (station ? 40 : large ? 27 + variation % 20 : 17 + variation % 8))),
    pitch = (high - low) / bays;
  const height = Math.min(5.35, Math.max(station?1.0:1.65, pitch * (station?.12:large?.17+(variation%7)*.020:.18+(variation%5)*.026)));
  const elev = (u) =>
    eaves + 0.25 + height * (1 - Math.abs(2 * ((u - low) / pitch - Math.floor((u - low) / pitch)) - 1));
  const along=p=>p[0]*axis[0]+p[1]*axis[1];
  const endA=Math.min(...points.map(along)),endB=Math.max(...points.map(along));
  const hip=Math.max(1,Math.min((endB-endA)*.20,height*1.9));
  const roofAt=p=>eaves+.25+(elev(across(p))-eaves-.25)*(variation%4===2?.96:THREE.MathUtils.clamp(Math.min(along(p)-endA,endB-along(p))/hip,.02,1));
  function clip(poly, u, sign,project=across) {
    const out = [];
    for (let j = 0; j < poly.length; j++) {
      const a = poly[j],
        b = poly[(j + 1) % poly.length],
        fa = (project(a) - u) * sign,
        fb = (project(b) - u) * sign;
      if (fa >= -1e-6) out.push(a);
      if (fa < 0 !== fb < 0) {
        const t = fa / (fa - fb);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    return out;
  }
  const groups = [[], []];
  const tris = THREE.ShapeUtils.triangulateShape(
    points.map((p) => new THREE.Vector2(...p)),
    [],
  );
  for (const tri of tris) {
    const base = tri.map((j) => points[j]);
    for (let band = 0; band < bays * 2; band++) {
      const poly = clip(clip(base, low + (band * pitch) / 2, 1), low + ((band + 1) * pitch) / 2, -1);
      const target = groups[band % 2];
      const cuts=[endA,endA+hip,endB-hip,endB];
      for(let h=0;h<3;h++){
        const piece=clip(clip(poly,cuts[h],1,along),cuts[h+1],-1,along);
        for(let j=1;j+1<piece.length;j++)for(const p of [piece[0],piece[j+1],piece[j]])target.push(p[0],roofAt(p),p[1]);
      }
    }
  }
  groups.forEach((positions, i) => {
    if (!positions.length) return;
    const lee=axis[0]*(i?1:-1)*.075;
    const load=.48+(variation%7)*.052+lee-(station?.08:0);
    walls.roof(positions,axis,[0xe4e2dc,0xf7f7ed,0xcfd8d7,0xeae6d9][(variation+i)%4],load,variation);
  });
  // Close each gable on the same ridge/hip intersections as its roof above. A
  // separate timber fascia gives the eave an actual depth in low-angle shots.
  const winding=Math.sign(points.reduce((sum,p,i)=>{const q=points[(i+1)%n];return sum+p[0]*q[1]-q[0]*p[1];},0))||1;
  const lip=[],fascia=[];let walked=0;
  for(let i=0;i<n;i++){
    const a=points[i],b=points[(i+1)%n],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len<.12)continue;
    const cuts=[0,1];
    function cross(project,value){
      const first=project(a),delta=project(b)-first;if(Math.abs(delta)<1e-7)return;
      const t=(value-first)/delta;if(t>1e-6&&t<1-1e-6)cuts.push(t);
    }
    for(let band=1;band<2*bays;band++)cross(across,low+band*pitch*.5);
    for(const bound of [endA+hip,endB-hip])cross(along,bound);
    cuts.sort((x,y)=>x-y);const nose=large?.37:.23;
    const ex=dz/len*winding*nose,ez=-dx/len*winding*nose;
    for(let j=0;j<cuts.length-1;j++){
      const from=cuts[j],to=cuts[j+1];if(to-from<.00001)continue;
      const u=[a[0]+dx*from,a[1]+dz*from],v=[a[0]+dx*to,a[1]+dz*to];
      const yu=roofAt(u),yv=roofAt(v),thickness=large?.32:.22;
      walls.gable(u,v,eaves-.025,yu,yv,walked+len*from,TIMBER[variation%TIMBER.length][0]);
      const A=[u[0],yu,u[1]],B=[v[0],yv,v[1]],C=[v[0]+ex,yv,v[1]+ez],D=[u[0]+ex,yu,u[1]+ez];
      const C0=[C[0],yv-thickness,C[2]],D0=[D[0],yu-thickness,D[2]];
      lip.push(...A,...B,...C,...A,...C,...D);fascia.push(...D,...C,...C0,...D,...C0,...D0);
    }
    walked+=len;
  }
  for(const [vertices,color] of [[lip,0xe4e4db],[fascia,TIMBER[variation%TIMBER.length][1]]]){
    if(!vertices.length)continue;
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();kit.add(geometry,color);
  }
  // Chimneys and roof vents sit inside real roof triangles.
  for (let k = variation % 3; k < tris.length; k += large ? 5 : 9) {
    const [a, b, c] = tris[k].map((j) => points[j]);
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    if (area < 85) continue;
    const center = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3],
      y = roofAt(center);
    if(large && k%2===0){
      const q=new THREE.Quaternion().setFromAxisAngle(up,-Math.atan2(axis[1],axis[0]));
      kit.box(3.65,1.22,2.3,0x786b60,V(center[0],y+.24,center[1]),q);
      kit.box(3.88,.18,2.57,0xd3dcd7,V(center[0],y+.93,center[1]),q);
    }
    kit.box(1.5, 1.85, 1.1, 0x877666, V(center[0], y + 0.5, center[1]));
    kit.box(1.75, 0.18, 1.4, 0xdde2db, V(center[0], y + 1.44, center[1]));
  }
}

// Weathered timber families (gable tint, fascia) and facade bodies, chosen per building so a
// row of lodges reads as several buildings rather than one repeated module.
const TIMBER=[[0xb9b3aa,0x6f675e],[0x8c7b6c,0x4e443c],[0xc8a88c,0x7d634f],[0x9a958d,0x55524d]];
const BODY=[0xf4ede1,0xe2ddd5,0xd9d6cf,0xcfc6b9,0xeae3d6];
export function buildVillage(buildings, heightAt) {
  const kit = solids(), walls=lodgeFacades(),
    named = {};
  for (const [i, building] of buildings.entries()) {
    const pts = building.footprint,
      n = pts.length;
    if (n < 3) continue;
    const cx = pts.reduce((a, b) => a + b[0], 0) / n,
      cz = pts.reduce((a, b) => a + b[1], 0) / n;
    const ys = pts.map((p) => heightAt(...p)),
      ground = Math.min(...ys) - 1.5;
    const lift = /索（/.test(building.name);
    const floors = Number.parseInt(building.levels) || (/酒店/.test(building.name) ? 4 : lift ? 1 : 2);
    const ordered = [...ys].sort((a, b) => a - b);
    const high = ordered[Math.floor((n - 1) * 0.33)] + floors * 3.05;
    if (building.name.includes('柏悦')) named.hotel = V(cx, high + 3, cz);
    snowRoof(pts,kit,high,floors>2,Math.abs(Number(building.id)||i)%991,walls,lift);
    const isLodge = /柏悦|凯悦|威斯汀|喜来登|餐厅/.test(building.name);
    const longest = Math.max(...pts.map((p,j)=>Math.hypot(p[0]-pts[(j+1)%n][0],p[1]-pts[(j+1)%n][1])));
    const orientation=Math.sign(pts.reduce((sum,a,j)=>{const b=pts[(j+1)%n];return sum+a[0]*b[1]-b[0]*a[1];},0))||1;
    const stoneLine = high - Math.max(1,floors - 1)*3.12;
    for (let j=0;j<n;j++) {
      const a=pts[j], b=pts[(j+1)%n], dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
      if(len<.15) continue;
      const q=new THREE.Quaternion().setFromAxisAngle(up,-Math.atan2(dz,dx));
      const v=(t,y)=>V(a[0]+t*dx,y,a[1]+t*dz);
      const bays=Math.max(1,Math.round(len/(isLodge?4.35:3.95)));
      walls.panel('masonry',a,b,ground,Math.min(high,stoneLine),len/5.3,(stoneLine-ground)/3.2,0xd2c9b9);
      if(lift) {
        walls.panel('cedar',a,b,stoneLine,high,len/4.1,(high-stoneLine)/3.4,0xc2bbb4);
      } else {
        const kind=len<4.5?'cedar':isLodge||((i+j)%4===0&&floors>2)?'balcony':'glazing';
        walls.panel(kind,a,b,stoneLine,high,bays,Math.max(1,floors-1),BODY[(Math.abs(Number(building.id)||i)>>1)%BODY.length]);
      }
      kit.box(len+.48,.19,.76,0x504b44,v(.5,high-.06),q);
      if(!lift&&len>=10){
        kit.box(len,.17,.65,0x948574,v(.5,stoneLine+.09),q);
        for(let k=0;k<=bays;k+=isLodge?2:3)
          kit.box(.20,Math.max(2.2,high-stoneLine),.43,0x625747,v(k/bays,(high+stoneLine)/2),q);
        if(len>longest*.82&&len>24&&floors>1){
          const depth=isLodge?3.2:2.1, width=Math.min(13,len*.33);
          const y=stoneLine+.05, x0=.5-width/(2*len), x1=.5+width/(2*len);
          kit.box(width,.32,depth*2,0x614e42,v(.5,y),q);
          kit.box(width+.19,.13,depth*2+.16,0xe0dfd1,v(.5,y+.23),q);
          for(const k of [x0+.006,x1-.006]) for(const side of [-1,1]){
            const col=v(k,y-1.5);col.x+=-dz/len*side*depth*.83;col.z+=dx/len*side*depth*.83;
            kit.box(.32,2.95,.32,0x6c5f4f,col,q);
          }
        }
        if(isLodge&&floors>=3&&len>=31){
          const rise=Math.min(4.2,len*.062),half=Math.min(8,len*.17),depth=3.3;
          const out=V(dz/len*orientation,0,-dx/len*orientation),along=V(dx/len,0,dz/len);
          for(const at of (len>71?[.28,.73]:[.52])){
            const base=v(at,high-.17);
            const local=(s,y,d)=>base.clone().addScaledVector(along,s).addScaledVector(out,d).addScaledVector(up,y);
            const a=local(-half,0,depth),b=local(half,0,depth),ridge=local(0,rise,depth);
            const a2=local(-half,0,-half*.85),b2=local(half,0,-half*.85),peak=local(0,rise,-half*.85);
            walls.roof([a,ridge,a2,ridge,peak,a2,ridge,b,peak,b,b2,peak].flatMap(p=>p.toArray()),[dx/len,dz/len],0xf1eee5);
            const face=new THREE.BufferGeometry().setFromPoints([a,b,ridge]);face.computeVertexNormals();kit.add(face,0x526565);
            for(const [from,to] of [[a,ridge],[ridge,b],[a,b],[local(0,0,depth),ridge]])kit.bar(from,to,.17,0x695446);
            for(const t of [-.71,.71]){
              const col=local(half*t,0,depth-.45),foot=heightAt(col.x,col.z);
              kit.box(.45,Math.max(.4,col.y-foot),.45,0x796552,V(col.x,(col.y+foot)*.5,col.z),q);
            }
          }
        }
        if(floors>2&&isLodge&&len>19){
          for(let level=1;level<floors-1;level++) kit.box(len+.05,.12,.87,0xadb2a8,v(.5,high-3.12*level),q);
        }
      }
    }
  }
  const village=walls.finish();village.add(kit.mesh());
  return { mesh: village, hotel: named.hotel };
}
