import * as THREE from 'three';
import {buildReliefTerrain} from './relief-terrain.js';
import {addReliefFeatures} from './relief-features.js';

const $=id=>document.getElementById(id);
const clamp=THREE.MathUtils.clamp;

export function createArchiveViewer({stage,renderer,resort,post=null}){
  const {terrain}=resort,view=$('archiveView'),surface=$('archiveSurface'),range=$('archiveRange');
  const camera=new THREE.PerspectiveCamera(39,1,.4,25000);
  const mountain=buildReliefTerrain(terrain,true),group=mountain.group;
  stage.add(group);group.visible=false;
  const context=new THREE.MeshBasicMaterial({color:0x64857d}),ink=new THREE.MeshBasicMaterial({color:0xf47d3d});
  const runs=new Map(),center=new THREE.Vector3(),temp=new THREE.Vector3();
  for(const item of resort.inventory){
    for(const id of item.line_ids){
      const prof=resort.profileById.get(id);
      if(!prof||runs.has(id)||prof.world_xyz_m.length<2)continue;
      const pts=prof.world_xyz_m,dist=prof.distance_m,L=dist.at(-1);
      const tr={pts,dist,L,prof},points=[],box=new THREE.Box3();
      // Subdivide each original OSM segment in place, keeping every surveyed vertex.
      for(let i=0;i<pts.length;i++){
        const a=pts[i],b=pts[Math.min(i+1,pts.length-1)];
        const steps=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/9));
        for(let j=0;j<steps;j++){
          const t=j/steps,x=THREE.MathUtils.lerp(a[0],b[0],t),z=THREE.MathUtils.lerp(a[2],b[2],t);
          const v=new THREE.Vector3(x,terrain.heightAt(x,z)+4.2,z);points.push(v);box.expandByPoint(v);
        }
      }
      const curve=new THREE.CatmullRomCurve3(points);
      const line=new THREE.Mesh(new THREE.TubeGeometry(curve,points.length-1,3.0,5,false),context);
      group.add(line);runs.set(id,{tr,line,box});
    }
  }
  // The survey remains readable while the forest and real building footprints load.
  addReliefFeatures(group,terrain,mountain.inside,[...runs.values()].map(r=>r.tr)).catch(e=>console.warn('全山地物暂未加载',e));
  const cursor=new THREE.Mesh(new THREE.SphereGeometry(7,14,10),new THREE.MeshBasicMaterial({color:0xffc894}));
  group.add(cursor);
  let segments=[],run,lookDistance=1980,angle=.76,pitch=.63,zoom=1,pointer=null;
  let distance=0,userPlaced=false,playing=false,following=false,lastFrameAt=0,currentDistance=1980;
  const aim=new THREE.Vector3(),cameraCenter=new THREE.Vector3();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  function setPlaying(on){
    playing=on;$('archivePlay').textContent=on?'暂停鸟瞰 Ⅱ':'沿线鸟瞰 ▷';$('archivePlay').setAttribute('aria-pressed',String(on));
  }
  const xs=s=>4+252*s/run.tr.L;
  const ys=e=>5+37*(run.tr.prof.maximum_elevation_m-e)/Math.max(1,run.tr.prof.maximum_elevation_m-run.tr.prof.minimum_elevation_m);
  function setDistance(s){
    distance=clamp(s,0,Math.floor(run.tr.L));s=Math.round(distance);
    const q=resort.sampleTrail(run.tr,s);
    cursor.position.set(q.x,terrain.heightAt(q.x,q.z)+8.5,q.z);range.value=s;
    const height=Math.round(q.elevation_m),pointText=s+' m · 海拔 '+height+' m';
    $('archivePosition').textContent=pointText;$('archivePin').textContent=height+' m';
    range.setAttribute('aria-valuetext',pointText);
    $('archiveRule').setAttribute('x1',xs(s));$('archiveRule').setAttribute('x2',xs(s));
    $('archiveDot').setAttribute('cx',xs(s));$('archiveDot').setAttribute('cy',ys(q.elevation_m));
  }
  function segment(index){
    setPlaying(false);following=false;userPlaced=false;$('archiveOverview').hidden=true;
    if(run)run.line.material=context;
    run=segments[index];run.line.material=ink;
    const {tr,box}=run,p=tr.prof;
    $('archiveLength').textContent=Math.round(tr.L);$('archiveDrop').textContent=Math.round(Math.abs(p.start_elevation_m-p.end_elevation_m));
    $('archiveStart').textContent='起点 '+Math.round(p.start_elevation_m)+' m';
    $('archiveEnd').textContent='终点 '+Math.round(p.end_elevation_m)+' m';
    const path=p.distance_m.map((s,i)=>(i?'L':'M')+xs(s).toFixed(2)+' '+ys(p.elevation_m[i]).toFixed(2)).join(' ');
    $('archiveFill').setAttribute('d',path+' L256 48 H4 Z');$('archiveLine').setAttribute('d',path);
    range.max=Math.floor(tr.L);setDistance(tr.L*.43);
    box.getCenter(center);box.getSize(temp);
    // Include the full selected corridor with space around the start and finish signs.
    lookDistance=Math.max(1080,Math.hypot(temp.x,temp.z)*1.83);zoom=1;cameraCenter.copy(center);currentDistance=lookDistance;lastFrameAt=0;
  }
  function open(row){
    if(run)run.line.material=context;
    segments=row.line_ids.map(id=>runs.get(id)).filter(Boolean);
    if(!segments.length)return;
    const code=row.number_operator||row.number_qoder||'';
    const grade=row.difficulty_operator?.replace(/★/g,'').trim()||'官方难度待核';
    $('archiveGrade').textContent=[code,grade,'线路地形'].filter(Boolean).join('  ·  ');
    $('archiveName').textContent=row.name;
    const select=$('archiveSegment');select.replaceChildren();
    segments.forEach((part,i)=>select.add(new Option('第 '+(i+1)+' 段 · '+Math.round(part.tr.L)+' m',String(i))));
    $('archiveSegmentLabel').hidden=segments.length<2;select.selectedIndex=0;
    group.visible=true;view.hidden=false;view.dataset.trailId=row.trail_id;angle=.76;pitch=.63;
    segment(0);range.focus({preventScroll:true});
  }
  function placeLabel(el,v,dy){
    temp.copy(v).project(camera);
    const x=(temp.x*.5+.5)*innerWidth,y=(.5-temp.y*.5)*innerHeight;
    el.style.transform='translate('+Math.round(x)+'px,'+Math.round(y+dy)+'px) translate(-50%,-100%)';
    return [x,y+dy];
  }
  function render(){
    const w=innerWidth,h=innerHeight,a=w/h,portrait=a<.88;
    const now=performance.now(),dt=lastFrameAt?Math.min(.12,(now-lastFrameAt)/1000):0;lastFrameAt=now;
    if(playing){
      const next=distance+dt*run.tr.L/23;
      setDistance(next);
      if(next>=Math.floor(run.tr.L))setPlaying(false);
    }
    aim.copy(center);let desired=lookDistance;
    if(following&&!reduced){
      const ahead=resort.sampleTrail(run.tr,Math.min(run.tr.L,distance+24));
      aim.set(ahead.x,terrain.heightAt(ahead.x,ahead.z)+7,ahead.z);
      desired=clamp(lookDistance*.48,510,940);
    }
    const blend=1-Math.exp(-dt*3.1);cameraCenter.lerp(aim,blend);currentDistance+=(desired-currentDistance)*blend;
    const d=currentDistance*zoom*Math.max(1,1.1/a);
    camera.aspect=a;camera.setViewOffset(w,h,-w*(portrait?0:.14),h*(portrait?.155:0),w,h);
    camera.position.set(cameraCenter.x+Math.sin(angle)*Math.cos(pitch)*d,cameraCenter.y+Math.sin(pitch)*d,cameraCenter.z+Math.cos(angle)*Math.cos(pitch)*d);
    camera.lookAt(cameraCenter);camera.updateMatrixWorld();
    const pts=run.tr.pts,marker=placeLabel($('archivePin'),cursor.position,-11);
    const anchors=[pts[0],pts.at(-1)].map(a=>new THREE.Vector3(a[0],terrain.heightAt(a[0],a[2])+5,a[2]));
    const first=placeLabel($('archiveStart'),anchors[0],-9),last=placeLabel($('archiveEnd'),anchors[1],-9);
    $('archivePin').hidden=[first,last].some(v=>Math.abs(v[0]-marker[0])<65&&Math.abs(v[1]-marker[1])<21);
    if(Math.abs(first[0]-last[0])<75&&Math.abs(first[1]-last[1])<27)placeLabel($('archiveEnd'),anchors[1],22);
    if(post){post.set({tilt:.6,focus:.46,band:.17,speed:0,bloom:.22,threshold:1.2,vignette:.3,split:0,expo:1,contrast:.2,sat:1.05});post.begin();renderer.render(stage,camera);post.end();}else renderer.render(stage,camera);
  }
  function close(){setPlaying(false);group.visible=false;view.hidden=true;pointer=null;}
  $('archivePlay').onclick=()=>{
    if(playing){setPlaying(false);return;}
    if((!userPlaced&&!following)||distance>=Math.floor(run.tr.L))setDistance(0);
    following=true;$('archiveOverview').hidden=false;setPlaying(true);
  };
  $('archiveOverview').onclick=()=>{setPlaying(false);following=false;zoom=1;$('archiveOverview').hidden=true;};
  range.oninput=()=>{userPlaced=true;setPlaying(false);setDistance(Number(range.value));};$('archiveSegment').onchange=e=>segment(Number(e.target.value));
  surface.onpointerdown=e=>{surface.setPointerCapture(e.pointerId);pointer={id:e.pointerId,x:e.clientX,y:e.clientY,a:angle,p:pitch};};
  surface.onpointermove=e=>{
    if(pointer?.id!==e.pointerId)return;
    angle=pointer.a-(e.clientX-pointer.x)*.004;pitch=clamp(pointer.p+(e.clientY-pointer.y)*.0025,.28,1.33);
  };
  surface.onpointerup=surface.onpointercancel=()=>{pointer=null;};
  surface.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(e.deltaY*.001),.57,1.72);},{passive:false});
  return {open,render,close,get active(){return group.visible;}};
}
