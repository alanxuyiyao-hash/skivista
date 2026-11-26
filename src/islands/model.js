import * as THREE from 'three';

const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;
function seed(name) {
  let x = 2166136261;
  for (const c of name) x = Math.imul(x ^ c.charCodeAt(0),16777619);
  return x >>> 0;
}
function generator(n) { return () => ((n = Math.imul(1664525,n)+1013904223|0)>>>0)/4294967296; }
const color = hex => new THREE.Color(hex);
function meshGeometry(pos,uv,colors,indices) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  if(uv.length) g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  if(colors.length) g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  if(indices) g.setIndex(indices);
  g.computeVertexNormals(); return g;
}
const material = options => new THREE.MeshStandardMaterial(options);
function laneSampler(place) {
  const c=document.createElement('canvas'); c.width=c.height=200;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.lineWidth=2.9;ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#fff';
  for(const line of place.paths||[]) {
    ctx.beginPath(); line.forEach(([x,z],i)=>ctx[i?'lineTo':'moveTo']((x+1)*99.5,(z+1)*99.5));ctx.stroke();
  }
  const pixels=ctx.getImageData(0,0,200,200).data;
  return (x,z) => pixels[(Math.round(clamp(z+1,0,2)*99.5)*200+Math.round(clamp(x+1,0,2)*99.5))*4+3]/255;
}
function indoor(group, mats) {
  const build=(w,h,d,x,y,z,mat)=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);group.add(m);return m;
  };
  build(1.42,.08,.85,0,.10,0,mats.stone);
  const pitch=-.23;
  const snow=build(1.26,.04,.71,0,.26,0,mats.snow);snow.rotation.z=pitch;
  for(const z of [-.39,.39])for (let i=0;i<8;i++) {
    const x=-.64+i*.18,h=.55-x*.23;
    build(.018,h,.017,x,h/2+.12,z,mats.structure);
    if(z<0) build(.172,h*.66,.014,x+.077,h*.52+.12,z,mats.glass);
    build(.016,.03,.78,x,h+.12,0,mats.structure);
  }
  build(1.48,.045,.37,0,.69,-.23,mats.glass).rotation.z=pitch;
}
function buildIsland(place,data,dim,mat) {
  const group=new THREE.Group(), rnd=generator(seed(place.id)), phi=rnd()*TAU;
  const hall=place.type==='indoor', valley=laneSampler(place), lift=place.land;
  const block=lift&&data?data.subarray(lift[0]*dim*dim,(lift[0]+1)*dim*dim):null;
  function sample(x,z) {
    if (!block || block.length!==dim*dim) return .22+.35*Math.pow(Math.max(0,1-Math.abs(z+.25*Math.sin(x*4+phi))*.98),2)+.13*Math.sin(x*4+phi);
    const a=clamp((x+1)*.5*(dim-1),0,dim-1.001), b=clamp((z+1)*.5*(dim-1),0,dim-1.001);
    const i=Math.floor(a),j=Math.floor(b),fx=a-i,fz=b-j;
    return ((1-fz)*(block[j*dim+i]*(1-fx)+block[j*dim+i+1]*fx)+fz*(block[(j+1)*dim+i]*(1-fx)+block[(j+1)*dim+i+1]*fx))/255;
  }
  const rAt=a=> .88 + .073*Math.sin(3*a+phi)+.045*Math.cos(5*a-phi)+.031*Math.sin(9*a+2)+.015*Math.cos(17*a+phi);
  const relief=hall?.04:lift?clamp(lift[1]/lift[2]*1.9,.19,.83):.45;
  const terrain=(x,z)=>.06+sample(x,z)*relief;
  const woods=(x,z)=>Math.sin(8*x+2*Math.sin(3.1*z)+phi)*.36+Math.cos(11*z+1.4*Math.sin(3.7*x))*.21+Math.sin(22*z+13*x)*.12+.35;
  const top=[],uv=[],cl=[],ix=[],tint=new THREE.Color(), rim=[];
  const n=96, rings=38;
  for(let j=0;j<=rings;j++)for(let i=0;i<=n;i++){
    const a=i/n*TAU,r=rAt(a)*j/rings,x=r*Math.cos(a),z=r*Math.sin(a)*.83;
    const h=terrain(x,z), timber=hall?0:Math.max(0,woods(x,z))*(1-valley(x,z));
    const slope=(terrain(x+.025,z)-terrain(x-.025,z))*6;
    tint.copy(mat.snowTone).lerp(mat.woodTone,clamp(timber*.82,0,.74)).multiplyScalar(.94+.035*Math.sin(39*x+25*z)+clamp(slope,-.1,.09));
    top.push(x,h,z);uv.push((1+x)*.5,(1-z)*.5);cl.push(tint.r,tint.g,tint.b);
    if(j===rings)rim.push([x,h,z]);
    if(j&&i){const v=j*(n+1)+i;ix.push(v-n-2,v-n-1,v,v-n-2,v,v-1);}
  }
  let groundMat=mat.top;
  if(!hall){
    const canopy=document.createElement('canvas');canopy.width=canopy.height=384;
    const brush=canopy.getContext('2d');brush.fillStyle='#f7f5ea';brush.fillRect(0,0,384,384);
    for(let i=0;i<32000;i++){
      const x=rnd()*2-1,z=rnd()*2-1,density=woods(x,z),chance=rnd();
      if(chance>density*.84)continue;
      const px=(x+1)*192,pz=(z+1)*192,rad=.38+rnd()*1.4;
      brush.fillStyle=chance<.28?'#687a72':'#99a69a';
      brush.fillRect(px,pz,rad,rad*1.47);brush.fillStyle='#d7ded1';brush.fillRect(px,pz,rad*.56,rad*.65);
    }
    brush.lineWidth=2.1;brush.strokeStyle='#f5f3e8';brush.lineCap=brush.lineJoin='round';
    for(const line of place.paths||[]){brush.beginPath();line.forEach(([x,z],i)=>brush[i?'lineTo':'moveTo']((x+1)*192,(z+1)*192));brush.stroke();}
    const map=new THREE.CanvasTexture(canopy);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
    groundMat=mat.top.clone();groundMat.map=map;
  }
  const ground=new THREE.Mesh(meshGeometry(top,uv,cl,ix),groundMat);
  ground.userData.ownedMaterial=!hall;group.add(ground);
  const p=[],u=[],co=[],idx=[],levels=[0,.055,.22,.5,.78,1];
  const cut=(a)=>.20+.063*Math.sin(a*3-phi)+.032*Math.sin(7*a+phi)+.033*Math.cos(15*a-phi);
  for(let j=0;j<levels.length;j++)for(let i=0;i<=n;i++){
    const a=i/n*TAU,w=levels[j],pt=rim[i];
    const s=1-w*w*(.39+.11*Math.cos(a*4+phi)) + .019*Math.sin(a*19+w*6)*Math.sin(w*Math.PI);
    const y=j===0?pt[1]:j===1?pt[1]-.029:THREE.MathUtils.lerp(pt[1]-.032,-cut(a),w);
    p.push(pt[0]*s,y,pt[2]*s);u.push(i/n*5.4,1-w*1.4);tint.copy(j<=1?mat.snowTone:mat.cutTone).multiplyScalar(.8+.16*Math.cos(a*5+w)+.1*Math.cos(a*21+phi));
    co.push(tint.r,tint.g,tint.b);
    if(j&&i){const v=j*(n+1)+i;idx.push(v-n-2,v-n-1,v,v-n-2,v,v-1);}
  }
  const bottom=p.length/3;p.push(0,-.325,0);u.push(0,0);co.push(.13,.13,.13);
  for(let i=1;i<=n;i++)idx.push(bottom,(levels.length-1)*(n+1)+i,(levels.length-1)*(n+1)+i-1);
  const base=new THREE.Mesh(meshGeometry(p,u,co,idx),mat.rock);group.add(base);
  let landscape=null;group.userData.hasLand=Boolean(lift&&!hall);
  group.userData.expand=(enabled,{trees=true}={})=>{
    if(hall || !lift)return;
    if(enabled&&!landscape){
      landscape=new THREE.Group();
      const mesh=new THREE.PlaneGeometry(2,2,dim-1,dim-1);mesh.rotateX(-Math.PI/2);
      const verts=mesh.attributes.position, values=[];
      for(let j=0;j<verts.count;j++){
        const x=verts.getX(j),z=verts.getZ(j);verts.setY(j,terrain(x,z));
        tint.copy(mat.snowTone).lerp(mat.woodTone,clamp(Math.max(0,woods(x,z))*(1-valley(x,z))*.78,0,.70));values.push(tint.r,tint.g,tint.b);
      }
      mesh.setAttribute('color',new THREE.Float32BufferAttribute(values,3));mesh.computeVertexNormals();
      // Contour lines at an even interval of this terrain's relief: the shape reads without props.
      const contourMat=groundMat.clone(),interval=14/Math.max(.2,relief);contourMat.transparent=true;contourMat.depthWrite=true;
      contourMat.onBeforeCompile=shader=>{
        shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float vContourH;varying vec2 vPatch;').replace('#include <begin_vertex>','#include <begin_vertex>\nvContourH=position.y;vPatch=position.xz;');
        shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vContourH;varying vec2 vPatch;').replace('#include <color_fragment>',`#include <color_fragment>
          float ch=vContourH*${interval.toFixed(3)};float cw=fwidth(ch);
          float lineMask=1.-smoothstep(cw*.4,cw*2.2,min(fract(ch),1.-fract(ch)));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.28,.33,.32),lineMask*.55);
          // A sampled patch rather than a square tile: the terrain fades out along an uneven ellipse.
          float edge=length(vPatch*vec2(1.,1.12))+.05*sin(atan(vPatch.y,vPatch.x)*5.+1.3)+.03*sin(atan(vPatch.y,vPatch.x)*11.);
          diffuseColor.a*=1.-smoothstep(.80,.97,edge);`);
      };
      const land=new THREE.Mesh(mesh,contourMat);landscape.add(land);
      const trackPoints=[];
      for(const line of place.paths||[]){
        for(let j=1;j<line.length;j++){
          const [x,z]=line[j-1],[x1,z1]=line[j];
          const steps=Math.max(1,Math.ceil(Math.hypot(x1-x,z1-z)*dim));
          for(let k=1;k<=steps;k++){
            const at=t=>[x+(x1-x)*t,z+(z1-z)*t],u=at((k-1)/steps),v=at(k/steps);
            if([...u,...v].every(n=>Math.abs(n)<=1))trackPoints.push(u[0],terrain(...u)+.009,u[1],v[0],terrain(...v)+.009,v[1]);
          }
        }
      }
      if(trackPoints.length){
        const lines=new THREE.BufferGeometry();lines.setAttribute('position',new THREE.Float32BufferAttribute(trackPoints,3));
        const tracks=new THREE.LineSegments(lines,mat.route);landscape.add(tracks);
      }
      group.add(landscape);
    }
    ground.visible=base.visible=!enabled;
    if(landscape)landscape.visible=enabled;
    if(group.userData.conifers)group.userData.conifers.visible=!enabled||trees;
  };
  if(hall){indoor(group,mat);return group;}
  const trees=[],max=place.paths?1700:1250,helper=new THREE.Object3D();
  for(let i=0;i<max;i++){
    const a=rnd()*TAU,r=Math.sqrt(rnd())*rAt(a)*.984,x=Math.cos(a)*r,z=Math.sin(a)*r*.83;
    if(woods(x,z)<.17||valley(x,z)>.14)continue;
    const k=.015+rnd()*.037,h=terrain(x,z);
    helper.position.set(x,h-.002,z);helper.scale.set(k*(.78+rnd()*.22),k*(.92+rnd()*.45),k);helper.rotation.set(0,rnd()*TAU,0);helper.updateMatrix();trees.push(helper.matrix.clone());
  }
  const conifers=new THREE.InstancedMesh(mat.treeGeo,mat.tree,trees.length);
  trees.forEach((m,i)=>{conifers.setMatrixAt(i,m);tint.setScalar(.61+rnd()*.40);conifers.setColorAt(i,tint);});group.add(conifers);group.userData.conifers=conifers;
  return group;
}
function makeTree() {
  const pos=[],colors=[],ix=[],shade=new THREE.Color();
  for(let l=0;l<5;l++){
    const radius=.27-l*.046,base=l*.17,peak=.5+l*.145;
    for(let k=0;k<7;k++){
      const a=k*TAU/7+l*.64, b=(k+1)*TAU/7+l*.64;
      const start=pos.length/3;
      pos.push(Math.cos(a)*radius,base,Math.sin(a)*radius,0,peak,0,Math.cos(b)*radius,base+.03,Math.sin(b)*radius);
      for(const [j,c] of [0x34453f,l>2?0xc5d0c5:0x96ab9d,0x56685e].entries()){shade.setHex(c);colors.push(shade.r,shade.g,shade.b);}
      ix.push(start,start+1,start+2);
    }
  }
  return meshGeometry(pos,[],colors,ix);
}
export function islandStage(canvas, data, dim, onActivate, onSelect, onTurn) {
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
  renderer.setClearColor(0,0);renderer.setPixelRatio(document.documentElement.classList.contains('rec')?Math.max(2,devicePixelRatio||1):Math.min(devicePixelRatio||1,1.75));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;
  const rockMap=new THREE.TextureLoader().load('islands/schist.webp');
  rockMap.wrapS=rockMap.wrapT=THREE.RepeatWrapping;rockMap.colorSpace=THREE.SRGBColorSpace;rockMap.anisotropy=4;
  const mat={route:new THREE.LineBasicMaterial({color:0xa73f26}),snowTone:color(0xf7f7f0),woodTone:color(0x546e65),cutTone:color(0xe8e5dd),
    top:material({vertexColors:true,side:THREE.DoubleSide,roughness:.91}),
    rock:material({map:rockMap,vertexColors:true,side:THREE.DoubleSide,roughness:.88}),
    tree:material({vertexColors:true,side:THREE.DoubleSide,roughness:1}),treeGeo:makeTree(),
    stone:material({color:0x92897d}), snow:material({color:0xf2f0df}), structure:material({color:0x4b5452}),glass:material({color:0x9fbdba,metalness:.23,roughness:.44})};
  mat.rock.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.22,.22,.205),.24);');
  };
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,40);
  camera.position.z=10;scene.add(new THREE.HemisphereLight(0xf8fcff,0xa99582,1.55));
  const sun=new THREE.DirectionalLight(0xfff2d4,2.15);sun.position.set(-4,6,7);scene.add(sun);
  const fill=new THREE.DirectionalLight(0xafc6d8,.88);fill.position.set(3,2,-4);scene.add(fill);
  const slots=[0,1,2].map(()=>{const g=new THREE.Group();scene.add(g);return g;});
  const cache=new Map();
  function get(p){if(!cache.has(p.id)){cache.set(p.id,buildIsland(p,data,dim,mat));}
    return cache.get(p.id);}
  let expanded=false,zoom=1,zoomGoal=1,cover=false,yaw=-.52,yawGoal=yaw,tilt=.45,tiltGoal=tilt,enterAt=null,activeStart=0,prev=0,disposed=false;
  let w=1,h=1,collection=null;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function resize(){w=Math.max(1,canvas.clientWidth);h=Math.max(1,canvas.clientHeight);renderer.setSize(w,h,false);
    camera.left=-w/2;camera.right=w/2;camera.top=h/2;camera.bottom=-h/2;camera.far=5000;camera.position.z=1700;camera.updateProjectionMatrix();}
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  function select(list,poster,artwork){if(terrainMode&&!expanded)setTerrain(false);cover=poster;enterAt=null;activeStart=performance.now();yaw=yawGoal=-.55;tilt=tiltGoal=.43;
    slots.forEach(g=>g.clear());
    list.forEach((p,i)=>{if(!p)return;slots[i].add(get(p));});
    const keep=new Set(list.filter(Boolean).map(p=>p.id));
    if(cache.size>7)for(const [key,g] of cache){if(keep.has(key))continue;g.traverse(obj=>{if(obj.isInstancedMesh)obj.dispose();if(obj.userData.ownedMaterial){obj.material.map.dispose();obj.material.dispose();}if((obj.isMesh||obj.isLine)&&obj.geometry!==mat.treeGeo)obj.geometry.dispose();});cache.delete(key);if(cache.size<=5)break;}
    slots[0].visible=!cover;
    slots[1].visible=false;slots[2].visible=false;
  }
  function overview(enable){
    expanded=enable;zoom=zoomGoal=1;
    const modelGroup=slots[0].children[0];modelGroup?.userData.expand(enable);
    if(enable){
      slots[0].visible=true;slots[1].visible=slots[2].visible=false;
      tilt=tiltGoal=.74;yaw=yawGoal=-.48;
    }
    resize();
  }
  function zoomBy(factor){if(expanded)zoomGoal=clamp(zoomGoal*factor,.70,2.5);}
  canvas.addEventListener('wheel',e=>{
    if(!expanded)return;e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0012));
  },{passive:false});
  // 「查看立体地形」: the cover turns into the measured terrain (contours, forest tint, recorded runs),
  // framed at the cover's size and angle, instead of the generic floating island.
  let terrainMode=false;
  function setTerrain(on){
    const g=slots[0].children[0];
    if(!g?.userData.expand||!g.userData.hasLand){terrainMode=false;return;}
    terrainMode=on;g.userData.expand(on,{trees:false});
    if(on){tilt=tiltGoal=.62;yaw=yawGoal=-.55;}
  }
  function model(on){cover=!on;slots[0].visible=on;setTerrain(on);}
  let drag=null;
  canvas.addEventListener('pointerdown',e=>{if(collection?.enabled||e.button!==0)return;drag={x:e.clientX,y:e.clientY,a:yawGoal,b:tiltGoal,id:e.pointerId,turn:false};});
  let pinch=null;
  const touchDistance=e=>Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  canvas.addEventListener('touchstart',e=>{
    if(expanded&&e.touches.length===2){pinch={distance:Math.max(1,touchDistance(e)),initial:zoomGoal};drag=null;}
  },{passive:true});
  canvas.addEventListener('touchmove',e=>{
    if(!expanded||!pinch||e.touches.length!==2)return;e.preventDefault();
    zoomGoal=clamp(pinch.initial*touchDistance(e)/pinch.distance,.7,2.5);
  },{passive:false});
  for(const ev of ['touchend','touchcancel'])canvas.addEventListener(ev,()=>{pinch=null;},{passive:true});
  const end=e=>{if(!drag||drag.id!==e.pointerId)return;const moved=drag.turn;drag=null;if(moved||expanded)return;const box=canvas.getBoundingClientRect(),u=(e.clientX-box.left)/w,v=(e.clientY-box.top)/h;
    if(u>.12&&u<.88&&v>.10&&v<.9)onActivate();};
  canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.turn&&Math.hypot(dx,dy)<6)return;if(!drag.turn){drag.turn=true;canvas.setPointerCapture(e.pointerId);if(!expanded)onTurn();}yawGoal=drag.a+dx*.009;tiltGoal=clamp(drag.b+dy*.005,.05,.97);});
  canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',()=>{drag=null;});
  canvas.addEventListener('keydown',e=>{if(collection?.enabled)return;if(expanded){if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();yawGoal+=e.key==='ArrowRight'?.17:-.17;}if(e.key==='+'||e.key==='=')zoomBy(1.19);if(e.key==='-')zoomBy(1/1.19);return;}if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();onSelect(e.key==='ArrowRight'?1:-1);}if(e.key==='Enter')onActivate();});
  function frame(now){if(disposed)return;requestAnimationFrame(frame);if(document.hidden)return;
    if(collection?.enabled){collection.render(renderer,now,w,h);return;}
    if(!slots[0].children.length)return;
    const dt=Math.min(.1,(now-prev)/1000||0);prev=now;const k=1-Math.exp(-dt*11);yaw+=(yawGoal-yaw)*k;tilt+=(tiltGoal-tilt)*k;zoom+=(zoomGoal-zoom)*k;
    const t=reduced?0:now/1000,entry=enterAt===null?0:clamp((now-enterAt)/760,0,1);
    const coords=[[.50,expanded?.57:.51],[.105,.17],[.90,.16]];
    slots.forEach((g,i)=>{const [u,v]=coords[i];const main=i===0;const size=main?(expanded?Math.min(w*.33,h*.48)*zoom:terrainMode?Math.min(w*.40,h*.58):Math.min(w*.45,h*.56)):Math.min(w*.126,h*.151);
      const arrivalScale=main?1+entry*entry*2.5:1;g.scale.setScalar(size*arrivalScale);
      const appeared=reduced?1:clamp((now-activeStart)/430,0,1);
      g.position.set((u-.5)*w,(.5-v)*h+Math.sin(t*.62+i*2)*size*.011-(1-appeared)*size*.045,0);
      g.rotation.x=main?tilt+.20*entry:.41;g.rotation.y=0;g.children[0].rotation.y=main?yaw+entry*.06:(i===1?.92:-1.04)+Math.sin(t*.085+i)*.12;
    });renderer.render(scene,camera);
  }requestAnimationFrame(frame);
  return {select,model,overview,get terrain(){return terrainMode;},zoomBy,attachCollection(value){collection=value;},rotate(delta){yawGoal+=delta;},enter(){enterAt=performance.now();},get hasModel(){return !cover;},dispose(){disposed=true;observer.disconnect();renderer.dispose();}};
}
