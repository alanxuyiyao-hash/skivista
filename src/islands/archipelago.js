import * as THREE from 'three';

// The clusters arrange destinations by region. Positions within a cluster are exhibition space.
export const regions = [
  {name:'东北', provinces:['黑龙江','吉林','辽宁'], center:[2.95,1.94,-1.3]},
  {name:'华北', provinces:['北京','天津','河北','山西','内蒙古'], center:[-2.45,.86,-1.0]},
  {name:'西北', provinces:['新疆','甘肃','青海','宁夏','陕西'], center:[-4.55,2.55,-3.2]},
  {name:'西南', provinces:['四川','重庆','贵州','云南','西藏'], center:[-3.7,-1.65,-.6]},
  {name:'华东', provinces:['上海','江苏','浙江','安徽','福建','江西','山东'], center:[4.25,-1.85,-.2]},
  {name:'华中', provinces:['河南','湖北','湖南'], center:[-.3,-1.28,-3.1]},
  {name:'华南', provinces:['广东','广西','海南'], center:[5.55,.24,-2.6]}
];
const coverPositions={
  'wanda-changbaishan':[.81,.60,3.55,5.95],
  'wanlong':[-3.70,1.56,2.0,2.90],
  'kekutuohai':[-4.14,-1.34,1.40,2.35],
  'vanke-songhuahu':[4.65,1.84,.85,2.40]
};
const tau=Math.PI*2, golden=Math.PI*(3-Math.sqrt(5)), clamp=THREE.MathUtils.clamp;
export const regionOf=p=>regions.find(g=>g.provinces.some(v=>(p.province||'').startsWith(v)))?.name||'其他';
function hash(text){
  let n=2166136261;for(const x of text)n=Math.imul(n^x.charCodeAt(0),16777619);return n>>>0;
}
function random(seed){return ()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;}
const snow=new THREE.Color(0xf3f4e9),trees=new THREE.Color(0x647a70),rock=new THREE.Color(0x908a7d);
function miniature(positions,colors,record,dim,data){
  const {local,place,seed,size}=record,rand=random(seed),phase=rand()*tau;
  const start=place.land?.[0],indoor=place.type==='indoor',sides=14,rings=4;
  const gain=place.land?clamp(place.land[1]/place.land[2]*1.9,.19,.83):.36;
  function h(x,z){
    if(indoor)return .13;
    if(start===undefined)return .09+(.52+.28*Math.cos(2.7*x+phase)+.18*Math.sin(3*z-.8*x+phase))*gain;
    const a=clamp((x+1)/2,0,1)*(dim-1),b=clamp((z+1)/2,0,1)*(dim-1);
    return .08+gain*data[(start*dim+Math.round(b))*dim+Math.round(a)]/255;
  }
  const ringsOfVertices=[],s=new THREE.Color();
  for(let r=0;r<=rings;r++){
    const row=[];
    for(let k=0;k<sides;k++){
      const theta=k*tau/sides,radius=(.91+.075*Math.sin(theta*3+phase)+.05*Math.cos(theta*5+2*phase))*r/rings;
      const x=radius*Math.cos(theta),z=radius*Math.sin(theta)*.79;
      row.push([x,h(x,z),z]);
    }
    ringsOfVertices.push(row);
  }
  function tri(a,b,c,tone){
    for(const p of [a,b,c]){positions.push(local.x+p[0]*size,local.y+p[1]*size,local.z+p[2]*size);colors.push(tone.r,tone.g,tone.b);}
  }
  for(let r=1;r<=rings;r++)for(let k=0;k<sides;k++){
    const j=(k+1)%sides,A=ringsOfVertices[r-1],B=ringsOfVertices[r],q=B[k];
    const woodland=indoor ? .06 : Math.max(0,.22+.16*Math.sin(q[0]*5+phase)+rand()*.37);
    s.copy(snow).lerp(trees,woodland);tri(A[k],A[j],B[j],s);tri(A[k],B[j],B[k],s);
  }
  const rim=ringsOfVertices[rings],base=rim.map(([x,y,z],k)=>[x*.77,-.24-.09*Math.sin(k*1.8+phase),z*.77]);
  for(let k=0;k<sides;k++){
    const j=(k+1)%sides;s.copy(rock).multiplyScalar(.84+rand()*.36);
    tri(rim[k],rim[j],base[j],s);tri(rim[k],base[j],base[k],s);tri(base[k],base[j],[0,-.37,0],s);
  }
  if(!indoor&&record.emphasis){
    const fir=new THREE.Color(0x6d8278);
    for(let i=0;i<22;i++){
      const a=rand()*tau,rr=Math.sqrt(rand())*.78,x=Math.cos(a)*rr,z=Math.sin(a)*rr*.78;
      if(Math.abs(z+.22*x)<.10)continue;
      const y=h(x,z),treeHeight=.09+rand()*.1,hw=treeHeight*.27,tip=[x,y+treeHeight,z];
      const front=[x,y,z+hw],left=[x-hw,y,z-hw*.65],right=[x+hw,y,z-hw*.65];
      tri(front,right,tip,fir);tri(right,left,tip,fir);tri(left,front,tip,fir);
    }
  }
  if(indoor){
    const corners=[[-.52,.51,-.40],[.53,.32,-.40],[.53,.32,.38],[-.52,.51,.38]];
    s.copy(snow);tri(corners[0],corners[2],corners[1],s);tri(corners[0],corners[3],corners[2],s);
    for(let i=0;i<4;i++){const a=corners[i],b=corners[(i+1)%4],c=[a[0],.13,a[2]],d=[b[0],.13,b[2]];s.copy(trees).multiplyScalar(1.05);tri(a,b,c,s);tri(c,b,d,s);}
  }
}
export function createArchipelago(canvas,places,data,dim,{nameOf,plate,featured,labels,onPick,onOpen,onRegion,onMotion}){
  const scene=new THREE.Scene(),world=new THREE.Group(),cam=new THREE.PerspectiveCamera(31,1,.04,150);
  scene.add(world,new THREE.HemisphereLight(0xf1f7fd,0xb4b5a2,1.65));
  const key=new THREE.DirectionalLight(0xffedd8,2.45);key.position.set(-6,10,7);scene.add(key);
  scene.fog=new THREE.FogExp2(0xecf0e7,.015);
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.94});
  const known=new Map(featured.map((id,i)=>[id,i])),layer=new THREE.TextureLoader(),all=[],byId=new Map();
  const areas=[...regions];
  if(places.some(p=>regionOf(p)==='其他'))areas.push({name:'其他',center:[.5,2.6,-3.7]});
  const groupList=areas.map(def=>({...def,origin:new THREE.Vector3(...def.center),node:new THREE.Group(),members:[]}));
  const groups=new Map(groupList.map(g=>[g.name,g]));
  for(const place of places){
    const g=groups.get(regionOf(place));
    if(!g)continue;
    const rec={place,id:place.id,group:g,seed:hash(place.id),rank:known.get(place.id)??99};
    g.members.push(rec);all.push(rec);byId.set(rec.id,rec);
  }
  const labelsById=new Map(),projected=new THREE.Vector3(),lookAt=new THREE.Vector3(),target=new THREE.Vector3();
  const coordinates=new THREE.Vector3(),origin=new THREE.Vector3(),buttonLayer=labels;
  let current=places[0].id,area='',yaw=0,yawTo=0,tilt=.33,tiltTo=.33,zoom=1,zoomTo=1,zoomBias=1;
  let dt=0,previous=0,enabled=false,drag=null,pinch=null,hover=null,closeAt=null,regionBlend=0;
  const pointers=new Map(),motionPreference=matchMedia('(prefers-reduced-motion:reduce)');
  let drifting=!motionPreference.matches,restUntil=0;
  motionPreference.addEventListener('change',()=>{drifting=!motionPreference.matches;onMotion?.(drifting);});
  const ctrl=canvas.closest('#islandViewport');
  ctrl.addEventListener('pointerleave',()=>{hover=null;});
  // At atlas scale a distant destination is a dot. Closer views reveal its relief.
  const dotMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{scale:{value:1}},
    vertexShader:`attribute float size; varying float weight; uniform float scale;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);weight=clamp(1.25+mv.z*.030,.25,.92);
      gl_Position=projectionMatrix*mv;gl_PointSize=clamp(size*scale/max(2.,-mv.z),1.5,5.0);}`,
    fragmentShader:`varying float weight;void main(){float d=length(gl_PointCoord-.5);
      float a=1.0-smoothstep(.22,.50,d);if(a<.015)discard;gl_FragColor=vec4(.29,.40,.38,a*weight*.70);}`
  });
  const marker=new THREE.Mesh(new THREE.RingGeometry(.86,1.0,40),new THREE.MeshBasicMaterial({color:0xa43e27,side:THREE.DoubleSide,transparent:true,opacity:.83,depthWrite:false}));
  marker.rotation.x=-Math.PI/2;world.add(marker);
  for(const g of groupList){
    const smallPos=[],smallCol=[],promPos=[],promCol=[],dots=[],sizes=[];world.add(g.node);
    const total=g.members.length;
    if(total){
      const tag=document.createElement('button');
      tag.type='button';tag.className='fleet-area';tag.hidden=true;tag.dataset.area=g.name;
      tag.textContent=g.name+'  '+total;tag.title='展开'+g.name+'群岛';tag.setAttribute('aria-label','展开'+g.name+'，'+total+' 个雪场');
      tag.addEventListener('click',()=>onRegion(g.name));buttonLayer.append(tag);g.tag=tag;
    }
    g.members.sort((a,b)=>a.rank-b.rank||a.seed-b.seed);
    g.members.forEach((r,i)=>{
      const rnd=random(r.seed),a=i*golden+rnd()*.18,rad=Math.sqrt((i+.48)/total);
      r.local=new THREE.Vector3(Math.cos(a)*rad*2.28+(rnd()-.5)*.22,
        Math.sin(a)*rad*1.20+(rnd()-.5)*.18,
        (rnd()-.5)*1.96+.35*Math.cos(a*2));
      r.emphasis=r.rank<99||i<3;
      if(i<5){
        const seats=[[-.12,-.03,1.05],[1.48,.63,.19],[-1.35,.52,.05],[-1.11,-.66,.51],[.96,-.72,.53]];
        r.local.fromArray(seats[i]);
      }
      r.size=r.emphasis ? .36+.12*rnd() : .085+.105*rnd();
      r.world=new THREE.Vector3();r.screen={x:0,y:0,rx:0,ry:0,depth:0,visible:false};
      const cfg=coverPositions[r.id];
      if(cfg){
        r.cover=new THREE.Sprite(new THREE.SpriteMaterial({map:layer.load(plate(r.place),tex=>{tex.colorSpace=THREE.SRGBColorSpace;}),transparent:true,alphaTest:.035,depthWrite:true,toneMapped:false}));
        r.coverOrigin=new THREE.Vector3(...cfg.slice(0,3));r.coverWidth=cfg[3];world.add(r.cover);
      }else if(r.emphasis)miniature(promPos,promCol,r,dim,data);
      else{
        miniature(smallPos,smallCol,r,dim,data);
        dots.push(r.local.x,r.local.y,r.local.z);sizes.push(1.0+r.size*7);
      }
      if(cfg||r.rank<99||i<7)makeLabel(r);
    });
    for(const [pos,col,field] of [[promPos,promCol,'landmarks'],[smallPos,smallCol,'relief']]){
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.computeVertexNormals();geo.computeBoundingSphere();
      g[field]=new THREE.Mesh(geo,mat);g.node.add(g[field]);
    }
    const points=new THREE.BufferGeometry();points.setAttribute('position',new THREE.Float32BufferAttribute(dots,3));
    points.setAttribute('size',new THREE.Float32BufferAttribute(sizes,1));
    g.dots=new THREE.Points(points,dotMat);g.node.add(g.dots);
  }
  const coverRecords=all.filter(r=>r.cover);
  function makeLabel(rec){
    if(labelsById.has(rec.id))return;
    const b=document.createElement('button');b.type='button';b.className='fleet-label';b.hidden=true;
    b.textContent=nameOf(rec.place);b.dataset.resort=rec.id;b.setAttribute('aria-label','选择'+rec.place.name);
    b.addEventListener('click',e=>decide(rec,e.currentTarget));buttonLayer.append(b);labelsById.set(rec.id,b);
  }
  // The two faint curves give the slowly revolving scene a stationary sense of depth.
  const guideMat=new THREE.LineDashedMaterial({color:0x899c93,transparent:true,opacity:.30,dashSize:.042,gapSize:.145,depthWrite:false});
  const guides=new THREE.Group();world.add(guides);
  for(const [r,y] of [[4.7,-1.35],[7.0,-1.65]]){
    const pts=Array.from({length:241},(_,i)=>{const a=i*tau/240;return new THREE.Vector3(r*Math.cos(a),y+.24*Math.sin(a+.6),r*.64*Math.sin(a));});
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),guideMat);line.computeLineDistances();guides.add(line);
  }
  function decide(rec,trigger){
    if(!enabled||!rec)return;
    restUntil=performance.now()+4000;
    if(rec.id===current)onOpen(trigger||canvas);
    else onPick(rec.id);
  }
  function poseOf(rec,out){
    if(rec.cover)return out.copy(rec.cover.position);
    return out.copy(rec.local).add(rec.group.node.position);
  }
  function select(id){current=id;const r=byId.get(id);if(!r)return;makeLabel(r);if(area&&r.group.name!==area)filter('',false);}
  function filter(value,focus=true){
    area=groups.has(value)?value:'';hover=null;closeAt=null;restUntil=performance.now()+1800;
    if(focus){yawTo=area?-.12:0;tiltTo=area ? .48 : .33;zoomBias=1;}
  }
  function zoomBy(f){zoomBias=clamp(zoomBias*f,.75,2.7);restUntil=performance.now()+3000;}
  function setEnabled(value){
    enabled=value;buttonLayer.hidden=!value;canvas.classList.toggle('fleet-canvas',value);
    if(!value){for(const g of groupList)if(g.tag)g.tag.hidden=true;canvas.style.cursor='';hover=null;drag=null;pinch=null;pointers.clear();labelsById.forEach(b=>b.hidden=true);}
    else{previous=performance.now();closeAt=null;}
  }
  function hit(x,y){
    let best=null,score=Infinity;
    for(const rec of all){
      const p=rec.screen;if(!p.visible)continue;
      const dx=x-p.x,dy=y-p.y,rx=Math.max(p.rx,8),ry=Math.max(p.ry,7);
      const q=dx*dx/(rx*rx)+dy*dy/(ry*ry);
      if(q>1)continue;
      // Foreground specimens cover small distant islands in the same screen area.
      const value=p.depth+q*1.15;
      if(value<score){score=value;best=rec;}
    }
    return best;
  }
  function localXY(e){const b=canvas.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top];}
  const delta=()=>{const [a,b]=Array.from(pointers.values());return Math.hypot(a[0]-b[0],a[1]-b[1]);};
  canvas.addEventListener('pointerdown',e=>{
    if(!enabled||e.button!==0)return;
    pointers.set(e.pointerId,localXY(e));canvas.setPointerCapture(e.pointerId);
    if(pointers.size===2){pinch={initial:zoomBias,d:Math.max(2,delta())};drag=null;return;}
    if(pointers.size===1){const [x,y]=localXY(e);drag={x,y,x0:x,y0:y,moved:false,id:e.pointerId};}
  });
  canvas.addEventListener('pointermove',e=>{
    if(!enabled)return;const [x,y]=localXY(e);
    if(pointers.has(e.pointerId))pointers.set(e.pointerId,[x,y]);
    if(pinch&&pointers.size===2){zoomBias=clamp(pinch.initial*delta()/pinch.d,.75,2.7);return;}
    if(!drag||drag.id!==e.pointerId){hover=e.pointerType==='touch'?null:hit(x,y);if(hover)makeLabel(hover);canvas.style.cursor=hover?'pointer':'grab';return;}
    if(!drag.moved&&Math.hypot(x-drag.x0,y-drag.y0)<6)return;
    drag.moved=true;yawTo+=(x-drag.x)*.0065;tiltTo=clamp(tiltTo+(y-drag.y)*.0037,-.18,.89);drag.x=x;drag.y=y;hover=null;canvas.style.cursor='grabbing';
  });
  function end(e){
    if(!enabled)return;const wasPinch=!!pinch;const d=drag;pointers.delete(e.pointerId);
    if(pointers.size<2)pinch=null;if(d?.id===e.pointerId)drag=null;
    if(e.type==='pointerup'&&!wasPinch&&d?.id===e.pointerId&&!d.moved)decide(hit(...localXY(e)),canvas);
    restUntil=performance.now()+2200;canvas.style.cursor='grab';
  }
  canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);
  canvas.addEventListener('wheel',e=>{if(!enabled)return;e.preventDefault();zoomBy(Math.exp(-e.deltaY*.001));},{passive:false});
  canvas.addEventListener('keydown',e=>{
    if(!enabled)return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','+','=','-'].includes(e.key))e.preventDefault();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')yawTo+=e.key==='ArrowLeft'?-.18:.18;
    if(e.key==='ArrowUp'||e.key==='+'||e.key==='=')zoomBy(1.18);
    if(e.key==='ArrowDown'||e.key==='-')zoomBy(1/1.18);
    if(e.key==='Enter')onOpen(canvas);
  });
  function render(renderer,now,w,h){
    dt=Math.min(.1,Math.max(0,(now-previous)/1000));previous=now;
    const speed=motionPreference.matches ? 1 : 1-Math.exp(-dt*8);
    if(drifting&&!document.querySelector('dialog[open]')&&!hover&&!buttonLayer.matches(':focus-within')&&!drag&&!pinch&&now>restUntil&&!closeAt)yawTo+=dt*.023;
    yaw+=(yawTo-yaw)*speed;tilt+=(tiltTo-tilt)*speed;regionBlend+=((area?1:0)-regionBlend)*speed;
    const active=groups.get(area),narrow=w<510;
    const cameraHeight=narrow?14.5:11.0;
    const distance=Math.max(cameraHeight,15.35/(w/h))/(2*Math.tan(THREE.MathUtils.degToRad(cam.fov*.5)));
    zoomTo=(area?2.57:1)*zoomBias;
    if(closeAt!==null)zoomTo*=1+clamp((now-closeAt)/700,0,1)**2*2.5;
    zoom+=(zoomTo-zoom)*speed;
    const heightGain=narrow?1.62:1.05;
    world.scale.set(1,heightGain,1);
    for(const g of groupList){
      g.node.position.copy(g.origin);g.node.visible=!area||g.name===area;
      g.relief.visible=Boolean(area)||zoom>1.7;g.dots.visible=!g.relief.visible;
    }
    guides.visible=!area;
    for(const rec of all){
      if(!rec.cover)continue;
      rec.cover.visible=!area||rec.group.name===area;
      const local=coordinates.copy(rec.local).add(rec.group.origin);rec.cover.position.copy(rec.coverOrigin).lerp(local,regionBlend);
      const width=THREE.MathUtils.lerp(rec.coverWidth,1.08,regionBlend);
      const im=rec.cover.material.map.image,aspect=im?.naturalHeight?im.naturalHeight/im.naturalWidth:im?.height/im?.width||.64;
      rec.cover.scale.set(width,width*aspect/heightGain,1);
    }
    target.copy(active?active.origin:origin);
    if(closeAt!==null&&byId.has(current))poseOf(byId.get(current),target);
    target.y*=heightGain;
    lookAt.lerp(target,speed);
    cam.position.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt)).multiplyScalar(distance/zoom).add(lookAt);
    cam.aspect=w/h;cam.lookAt(lookAt);cam.updateProjectionMatrix();cam.updateMatrixWorld();world.updateMatrixWorld(true);
    dotMat.uniforms.scale.value=Math.min(h,w)*renderer.getPixelRatio()*.072;
    const focal=h/(2*Math.tan(THREE.MathUtils.degToRad(cam.fov*.5)));
    for(const rec of all){
      const p=rec.screen;if(area&&rec.group.name!==area){p.visible=false;continue;}
      poseOf(rec,rec.world);rec.world.y*=heightGain;
      projected.copy(rec.world).applyMatrix4(cam.matrixWorldInverse);p.depth=-projected.z;
      projected.applyMatrix4(cam.projectionMatrix);p.x=(projected.x*.5+.5)*w;p.y=(.5-projected.y*.5)*h;
      const px=focal/Math.max(.01,p.depth);
      p.rx=rec.cover?rec.cover.scale.x*px*.47:rec.size*px;
      p.ry=rec.cover?rec.cover.scale.y*heightGain*px*.41:Math.max(2,rec.size*px*.56);
      p.visible=projected.z>-1&&projected.z<1&&p.x>-p.rx&&p.x<w+p.rx&&p.y>-p.ry&&p.y<h+p.ry;
    }
    const picked=byId.get(current);
    marker.visible=Boolean(picked&&!picked.cover&&picked.screen.visible);
    if(marker.visible){poseOf(picked,marker.position);marker.position.y+=picked.size*.12;marker.scale.setScalar(picked.size*1.42);}
    const covers=coverRecords.filter(r=>r.screen.visible);
    function behindCover(rec){
      const s=rec.screen;
      return covers.some(r=>{const c=r.screen;return r!==rec&&s.depth>c.depth&&
        ((s.x-c.x)/(c.rx*1.11))**2+((s.y-c.y)/(c.ry*1.08))**2<1;});
    }
    const candidates=[picked,hover,...all.filter(r=>(!area?r.cover:r.group===active)&&labelsById.has(r.id))].filter(Boolean);
    const boxes=[],shown=new Set(),budget=narrow?5:9;
    for(const rec of candidates){
      if(shown.has(rec.id)||shown.size>=budget||!rec.screen.visible||(rec!==picked&&behindCover(rec)))continue;
      const b=labelsById.get(rec.id);if(!b)continue;
      const p=rec.screen,sel=rec===picked||rec===hover,short=nameOf(rec.place);
      const width=Math.min(narrow?97:138,short.length*12+17),left=clamp(p.x-width/2,3,w-width-3),top=p.y+p.ry+4;
      if(!rec.cover&&!sel&&covers.some(r=>((p.x-r.screen.x)/(r.screen.rx*1.03))**2+((top+8-r.screen.y)/(r.screen.ry*1.02))**2<1))continue;
      if(top<35||top>h-46||(!sel&&boxes.some(r=>left<r[2]+5&&left+width>r[0]-5&&top<r[3]+2&&top+18>r[1]-2)))continue;
      boxes.push([left,top,left+width,top+20]);b.hidden=false;b.classList.toggle('chosen',rec===picked);
      b.style.width=width+'px';b.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';shown.add(rec.id);
    }
    labelsById.forEach((b,id)=>{if(!shown.has(id))b.hidden=true;});
    for(const g of groupList){
      const b=g.tag;if(!b)continue;
      b.hidden=true;
      if(area||narrow||zoom>1.65||closeAt!==null)continue;
      coordinates.copy(g.node.position);coordinates.y=(coordinates.y+1.12)*heightGain;coordinates.project(cam);
      const x=(coordinates.x*.5+.5)*w-22,y=(.5-coordinates.y*.5)*h-9;
      if(x<6||y<40||x>w-60||y>h-55||boxes.some(v=>x<v[2]+12&&x+55>v[0]-8&&y<v[3]+7&&y+17>v[1]-6))continue;
      if(covers.some(r=>((x+21-r.screen.x)/(r.screen.rx*1.06))**2+((y+9-r.screen.y)/(r.screen.ry*1.07))**2<1))continue;
      b.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)';b.hidden=false;boxes.push([x,y,x+55,y+17]);
    }
    renderer.render(scene,cam);
  }
  return {render,setEnabled,select,filter,zoomBy, get enabled(){return enabled;}, get area(){return area;},
    setMotion(on){drifting=on;onMotion?.(on);},get motion(){return drifting;},
    enter(){closeAt=performance.now();},
  };
}

