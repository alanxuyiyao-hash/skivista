import * as THREE from 'three';
import { mergeGeometries } from './merge-geometry.js';

/* 滑雪者和第一人称装备共用外观配色。 */
export const SKIER_LOOK = {
  suit: 0xf07f2e, // 暖橙雪服（识别色）
  pants: 0x2b333c,
  helmet: 0x22282e,
  glasses: 0x0b0d10, // 黑框眼镜侧影
  skis: 0xe8a13c,
  boots: 0x1a1e23,
};

// 绘制同一副板的层压顶片。纵向纹路、钢刃与横纹在近距离俯视时仍可分辨。
function makeSkiTopsheet() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 768;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  function paint(accent) {
    const gradient = ctx.createLinearGradient(0, 0, 128, 0);
    for (const [stop, color] of [[0, '#899397'], [.04, '#19242b'], [.28, '#33434b'], [.52, '#42525a'], [.79, '#2a353c'], [.96, '#182027'], [1, '#98a2a3']]) {
      gradient.addColorStop(stop, color);
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 768);
    ctx.fillStyle = new THREE.Color(accent).getStyle();
    ctx.beginPath();
    ctx.moveTo(6, 0); ctx.lineTo(122, 0); ctx.lineTo(122, 93); ctx.lineTo(6, 148); ctx.closePath();
    ctx.fill();
    for (const y of [145, 167]) {
      ctx.fillStyle = y === 145 ? '#e0ded0' : '#778b8d';
      ctx.beginPath(); ctx.moveTo(8, y + 20); ctx.lineTo(120, y - 34);
      ctx.lineTo(120, y - 27); ctx.lineTo(8, y + 27); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#a3ada5';
    ctx.fillRect(61, 235, 2, 360);
    for (let i = 0; i < 380; i++) {
      const x = (i * 43 + 17) % 128, y = (i * 137 + 27) % 768;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(238,241,236,.19)' : 'rgba(12,27,33,.15)';
      ctx.fillRect(x, y, 0.8, 2 + i % 15);
    }
    texture.needsUpdate = true;
  }
  return { texture, paint };
}

export async function createSkier() {
  const look = { ...SKIER_LOOK },
    group = new THREE.Group(),
    surface = makeSkiTopsheet();
  surface.paint(look.skis);
  const palette = Object.fromEntries(
    Object.entries(look).map(([name, color]) => [
      name,
      new THREE.MeshStandardMaterial({
        color,
        roughness: name === 'glasses' ? 0.19 : 0.78,
        metalness: name === 'glasses' ? 0.26 : 0.04,
      }),
    ]),
  );
  palette.skis.color.set(0xffffff);
  palette.skis.map = surface.texture;
  palette.skis.roughness = 0.44;
  const trim = new THREE.MeshStandardMaterial({ color: 0x575651, roughness: 0.85 });
  const lens = new THREE.MeshStandardMaterial({ color: 0x777b6c, metalness: 0.55, roughness: 0.18 });
  const tape = new THREE.MeshStandardMaterial({ color: 0xd7d4b9, roughness: 0.74 });
  const pantSeam=new THREE.MeshStandardMaterial({color:0x4d595c,roughness:.91});
  const shell=new THREE.MeshStandardMaterial({color:0xc8ccbd,roughness:.46,metalness:.08});
  const catchMetal=new THREE.MeshStandardMaterial({color:0xba5b30,roughness:.47,metalness:.47});
  const fabricCanvas=document.createElement('canvas');fabricCanvas.width=fabricCanvas.height=128;
  const fabric=fabricCanvas.getContext('2d');
  fabric.fillStyle='#838383';fabric.fillRect(0,0,128,128);
  for(let i=0;i<128;i+=3){
    fabric.fillStyle=i%2?'#747474':'#949494';fabric.fillRect(i,0,1,128);
    fabric.fillStyle='#777';fabric.fillRect(0,i,128,1);
  }
  const weave=new THREE.CanvasTexture(fabricCanvas);
  weave.wrapS=weave.wrapT=THREE.RepeatWrapping;weave.repeat.set(2,3);
  palette.pants.bumpMap=weave;palette.pants.bumpScale=.0015;
  const glove = new THREE.MeshStandardMaterial({color:0x292f32,roughness:.91});
  const buckleMetal = new THREE.MeshStandardMaterial({color:0xadb3b1,metalness:.52,roughness:.43});
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  function part(geo, mat, pos) {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(pos);
    m.castShadow = true;
    group.add(m);
    return m;
  }
  function oval(pos, size, mat) {
    const m = part(new THREE.SphereGeometry(1, 22, 16), mat, pos);
    m.scale.copy(size);
    return m;
  }
  function link(a, b, w, mat, depth = 1) {
    const stretch = a.distanceTo(b);
    const m = part(
      new THREE.CapsuleGeometry(w, Math.max(0.001, stretch - w * 1.25), 5, 14),
      mat,
      a.clone().lerp(b, 0.5),
    );
    m.quaternion.setFromUnitVectors(v(0, 1, 0), b.clone().sub(a).normalize());
    m.scale.z = depth;
    return m;
  }
  function shaft(a, b, r, mat) {
    const m = part(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), mat, a.clone().lerp(b, 0.5));
    m.quaternion.setFromUnitVectors(v(0, 1, 0), b.clone().sub(a).normalize());
    return m;
  }
  function board(s) {
    const geom = new THREE.BoxGeometry(0.102, 0.018, 1.68, 4, 1, 72);
    const p = geom.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i),
        round = THREE.MathUtils.clamp((Math.abs(z) - 0.71) / 0.13, 0, 0.998);
      p.setX(i, p.getX(i) * (1 - 0.12 * Math.exp(-18 * z * z)) * Math.sqrt(1 - round * round));
      p.setY(i, p.getY(i) + 0.064 * THREE.MathUtils.smoothstep(z, 0.62, 0.84) + 0.018 * THREE.MathUtils.smoothstep(-z, 0.71, 0.84));
    }
    geom.computeVertexNormals();
    const uv = geom.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const ski = part(geom, palette.skis, v(s * 0.205, 0.017, 0.07));
    ski.rotation.y = s * 0.025;
  }
  // Continuous, bent trouser leg with folds at the gaiter and knee, over the boot cuff.
  function trouser(side){
    const profile=[
      [.275,.038,.080,.078],[.286,.040,.085,.085],[.297,.046,.079,.080],
      [.316,.051,.083,.085],[.35,.048,.077,.077],[.37,.056,.081,.079],
      [.47,.077,.085,.084],[.495,.082,.088,.091],[.516,.083,.087,.087],
      [.535,.080,.089,.093],[.557,.068,.091,.091],[.59,.036,.089,.091],
      [.66,-.006,.097,.102],[.77,-.065,.105,.109],[.88,-.114,.109,.125]
    ];
    const pos=[],uv=[],idx=[],outside=[],segments=24;
    for(const [i,[y,z,rx,rz]] of profile.entries()){
      const x=side*(.205-.059*THREE.MathUtils.smoothstep(y,.53,.88));
      for(let j=0;j<=segments;j++){
        const a=j*Math.PI*2/segments,fold=1+.022*Math.sin(3*a+.5*i)+.016*Math.sin(a*7-i*.3);
        pos.push(x+rx*Math.cos(a)*fold,y,z+rz*Math.sin(a)*fold);uv.push(j/segments,(y-.275)/.60);
        if(i&&j){const v=i*(segments+1)+j;idx.push(v-segments-2,v-1,v,v-segments-2,v,v-segments-1);}
      }
      outside.push(v(x+side*rx*1.011,y,z+.009));
    }
    // Stitch the tops of both legs into one continuous seat; the jacket overlaps the waistband.
    const top=(profile.length-1)*(segments+1);
    for(let k=0;k<=segments;k++){
      const a=k*2*Math.PI/segments;
      const lateral=Math.cos(a);
      // Each leg's inside semicircle converges to the shared crotch seam.
      const x=side*Math.max(0,side*lateral)*.253;
      const z=-.104+Math.sin(a)*.147;
      pos.push(x,.949,z);uv.push(k/segments,1.035);
      if(k){const t=top+k,b=t+segments+1;idx.push(t-1,b-1,b,t-1,b,t);}
    }
    const cap=pos.length/3,upper=top+segments+1;
    pos.push(side*.113,.949,-.104);uv.push(.5,1);
    const cuffCenter=cap+1;
    pos.push(side*.205,.275,.038);uv.push(.5,0);
    for(let k=0;k<segments;k++)idx.push(cap,upper+k+1,upper+k,cuffCenter,k,k+1);
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);geo.computeVertexNormals();part(geo,palette.pants,v(0,0,0));
    for(let i=1;i<outside.length;i++)shaft(outside[i-1],outside[i],.0027,pantSeam);
  }
  const equipment=[];
  for (const s of [-1, 1]) {
    const start=group.children.length;
    board(s);
    // Toe and heel pieces sit over the same continuous board as the ski boot.
    const rail=part(new THREE.BoxGeometry(.083,.025,.41),trim,v(s*.205,.038,.035));
    rail.rotation.y=s*.025;
    part(new THREE.BoxGeometry(.099,.078,.090),palette.glasses,v(s*.205,.079,.210));
    part(new THREE.BoxGeometry(.096,.09,.114),palette.glasses,v(s*.205,.083,-.115));
    part(new THREE.BoxGeometry(.058,.020,.055),tape,v(s*.205,.123,-.13));
    const x=s*.205;
    // Molded shell, rubber sole, tongue and levers. The front toe cap and binding
    // remain visible just ahead of the trouser while standing over the skis.
    oval(v(x,.070,.074),v(.080,.029,.177),palette.boots);
    oval(v(x,.106,.100),v(.077,.063,.155),shell);
    oval(v(x,.143,.045),v(.078,.083,.112),shell);
    oval(v(x,.201,.008),v(.081,.111,.084),shell);
    oval(v(x,.219,.060),v(.057,.088,.050),palette.boots);
    for(const [y,z] of [[.117,.163],[.15,.122],[.197,.105],[.246,.090]]){
      const band=part(new THREE.BoxGeometry(.126,.014,.029),buckleMetal,v(x,y,z));
      band.rotation.x=-.27;
      const lever=part(new THREE.BoxGeometry(.044,.014,.034),catchMetal,v(x+s*.049,y+.009,z+.007));
      lever.rotation.z=s*.18;
    }
    const toe=part(new THREE.BoxGeometry(.099,.044,.065),trim,v(x,.060,.270));toe.rotation.x=-.12;
    for(const offset of [-.031,.031])oval(v(x+offset,.086,.268),v(.009,.004,.012),buckleMetal);
    trouser(s);
    equipment.push(...group.children.slice(start));
    const shoulder = v(s * 0.182, 1.32, 0.1),
      elbow = v(s * 0.35, 1.075, 0.08),
      hand = v(s * 0.412, 1.05, 0.30);
    link(shoulder, elbow, 0.085, palette.suit);
    link(elbow, hand, 0.069, palette.suit);
    oval(hand, v(0.055, 0.063, 0.072), glove);
    const basket = v(s * 0.53, 0.13, -0.23),
      poleEnd = v(s * 0.55, 0.01, -0.29);
    shaft(hand, poleEnd, 0.012, trim);
    shaft(hand, v(hand.x, hand.y + 0.089, hand.z + 0.025), 0.021, palette.glasses);
    part(new THREE.CylinderGeometry(0.046, 0.048, 0.013, 14), palette.glasses, basket);
  }
  const rider=new THREE.Group();
  for(const piece of equipment)rider.add(piece.clone());
  // The eye is forward of the collar. A closed shell from hem to chest fills
  // the bottom of a deep downward gaze without bringing a head into the camera.
  const jacketProfile=[
    [.895,-.105,.247,.144],[.906,-.105,.256,.150],
    [.923,-.105,.253,.150],[.944,-.102,.251,.153],
    [1.03,-.090,.238,.160],[1.14,-.076,.239,.154],
    [1.23,-.065,.249,.146],[1.30,-.054,.222,.131],
    [1.345,-.047,.146,.099],[1.37,-.047,.106,.079]
  ];
  const panels=32,positions=[],texcoords=[],triangles=[];
  const zipper=[];
  for(const [i,[y,z,rx,rz]] of jacketProfile.entries()){
    for(let j=0;j<=panels;j++){
      const a=2*Math.PI*j/panels,fold=1+.015*Math.cos(6*a+.7*i);
      positions.push(rx*Math.cos(a)*fold,y,z+rz*Math.sin(a)*fold);
      texcoords.push(j/panels,i/(jacketProfile.length-1));
      if(i&&j){
        const k=i*(panels+1)+j;
        triangles.push(k-panels-2,k-1,k,k-panels-2,k,k-panels-1);
      }
    }
    zipper.push(v(0,y,z+rz*(1+.015*Math.cos(3*Math.PI+.7*i))+.002));
  }
  for(const end of [0,jacketProfile.length-1]){
    const center=positions.length/3,base=end*(panels+1);
    positions.push(0,jacketProfile[end][0],jacketProfile[end][1]);texcoords.push(.5,.5);
    for(let j=0;j<panels;j++)triangles.push(center,base+j+(end?1:0),base+j+(end?0:1));
  }
  const shellGeometry=new THREE.BufferGeometry();
  shellGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  shellGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(texcoords,2));
  shellGeometry.setIndex(triangles);shellGeometry.computeVertexNormals();
  rider.add(new THREE.Mesh(shellGeometry,palette.suit));
  for(let i=1;i<zipper.length;i++){
    const a=zipper[i-1],b=zipper[i],direction=b.clone().sub(a);
    const zip=new THREE.Mesh(new THREE.CylinderGeometry(.003,.003,direction.length(),6),trim);
    zip.position.copy(a).lerp(b,.5);zip.quaternion.setFromUnitVectors(v(0,1,0),direction.normalize());rider.add(zip);
  }
  rider.visible=false;
  const coat = oval(v(0, 1.08, 0.015), v(0.252, 0.317, 0.173), palette.suit);
  coat.rotation.x = 0.22;
  oval(v(0, 0.873, -0.035), v(0.208, 0.144, 0.145), palette.pants);
  const hood = oval(v(0, 1.337, 0.017), v(0.164, 0.094, 0.145), palette.suit);
  hood.rotation.x = 0.35;
  oval(v(0, 1.415, 0.123), v(0.11, 0.101, 0.097), palette.glasses);
  oval(v(0, 1.548, 0.15), v(0.132, 0.146, 0.137), palette.helmet);
  const strap = oval(v(0, 1.542, 0.149), v(0.135, 0.042, 0.14), trim);
  strap.rotation.x = 0.09;
  const goggle = oval(v(0, 1.543, 0.253), v(0.124, 0.061, 0.052), palette.glasses);
  goggle.rotation.x = 0.09;
  oval(v(0, 1.542, 0.278), v(0.108, 0.043, 0.03), lens);
  for (const x of [-0.075, 0.075]) {
    const seam = part(new THREE.BoxGeometry(0.014, 0.182, 0.012), tape, v(x, 1.13, -0.14));
    seam.rotation.z = x > 0.0 ? -0.15 : 0.15;
    seam.rotation.x = 0.22;
  }
  function batch(model){
    const pieces = new Map();
    for (const part of model.children) {
      part.updateMatrix();
      const geom = part.geometry.clone().applyMatrix4(part.matrix);
      const bucket = pieces.get(part.material) || [];
      bucket.push(geom);
      pieces.set(part.material, bucket);
    }
    model.clear();
    for (const [material, geometries] of pieces) {
      const joined = mergeGeometries(geometries);
      const mesh = new THREE.Mesh(joined, material);
      mesh.castShadow = true;
      model.add(mesh);
      for (const geo of geometries) geo.dispose();
    }
  }
  batch(group);batch(rider);
  function setLook(partial) {
    Object.assign(look, partial);
    for (const [key, mat] of Object.entries(palette)) {
      if (key !== 'skis') mat.color.set(look[key]);
    }
    surface.paint(look.skis);
  }
  return { group, rider, setLook, look, height: 1.7 };
}
