import * as THREE from 'three';

// Inspect a measured stretch from a side angle, with the camera travelling back to its saved pose.
export function createSlopeSide({scene,camera,pathPoint,heightAt,elevAt,button,pin,readout,reducedMotion}) {
  const route=new THREE.Group();route.visible=false;scene.add(route);
  const surface=new THREE.MeshBasicMaterial({color:0xd34a2d,side:THREE.DoubleSide,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-3});
  const ribbon=new THREE.Mesh(new THREE.BufferGeometry(),surface);route.add(ribbon);
  const ring=new THREE.Mesh(new THREE.RingGeometry(2.4,3.3,48),new THREE.MeshBasicMaterial({color:0xffe8c3,side:THREE.DoubleSide,toneMapped:false}));
  ring.rotation.x=-Math.PI/2;route.add(ring);
  let view=null;
  const anchor=new THREE.Vector3(),mid=new THREE.Vector3(),direction=new THREE.Vector3(),side=new THREE.Vector3();
  const pos=new THREE.Vector3(),target=new THREE.Vector3(),projected=new THREE.Vector3();
  function sample(tr,s){const p=pathPoint(tr,s);p.y=heightAt(p.x,p.z);return p;}
  function frame(tr,s){
    const end=Math.min(tr.L,s+120),start=Math.max(0,Math.min(s,end-120));
    const points=[],vertices=[],indices=[];
    for(let i=0;i<=60;i++)points.push(sample(tr,start+(end-start)*i/60));
    for(let i=0;i<points.length;i++){
      const a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)],p=points[i];
      const len=Math.hypot(b.x-a.x,b.z-a.z)||1;
      // Slim in the middle so the slope itself, not the paint, carries the reading; full width at the ends.
      const half=.36+.5*Math.abs(2*i/(points.length-1)-1)**2;
      const x=(b.z-a.z)/len*half,z=(a.x-b.x)/len*half;
      for(const k of [-1,1])vertices.push(p.x+k*x,heightAt(p.x+k*x,p.z+k*z)+.26,p.z+k*z);
      if(i){const j=i*2;indices.push(j-2,j-1,j,j,j-1,j+1);}
    }
    ribbon.geometry.dispose();ribbon.geometry=new THREE.BufferGeometry();
    ribbon.geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));ribbon.geometry.setIndex(indices);
    anchor.copy(sample(tr,s));ring.position.copy(anchor);ring.position.y+=.7;
    const a=points[0],b=points.at(-1);
    mid.copy(points[30]);direction.subVectors(b,a).setY(0).normalize();side.set(-direction.z,0,direction.x);
    // Screen slant depends on the camera, so state the estimated fall of exactly this stretch.
    const fall=elevAt?Math.round(elevAt(tr,start)-elevAt(tr,end)):null;
    readout.textContent=tr.name+'  '+Math.round(start)+'–'+Math.round(end)+' m'+(fall!=null?'  ·  前方 '+Math.round(end-start)+' m，估算下降约 '+fall+' m':'');
  }
  function open(tr,s,lookTarget) {
    if(view)return;
    frame(tr,s);
    view={trail:tr.key,s,t:0,way:1,from:camera.position.clone(),gaze:lookTarget.clone()};
    pin.textContent=Math.round(s)+' m · 回到坡上';pin.setAttribute('aria-label',tr.name+' '+Math.round(s)+' 米，回到这个位置');
    document.body.classList.add('slope-side');route.visible=true;readout.hidden=false;
    button.setAttribute('aria-expanded','true');pin.hidden=true;
  }
  function back(){if(view){view.way=-1;pin.hidden=true;}}
  function close(){
    view=null;route.visible=false;pin.hidden=true;readout.hidden=true;
    document.body.classList.remove('slope-side');button.setAttribute('aria-expanded','false');
  }
  function render(dt,lookTarget){
    if(!view)return;
    view.t=THREE.MathUtils.clamp(view.t+dt*view.way/(reducedMotion?.01:2.8),0,1);
    const t=view.t,k=t*t*(3-2*t);
    // The ribbon and start ring are for the side view; near the skier's eye they would fill the lens.
    route.visible=k>.4;
    const dist=Math.max(105,72/(Math.tan(camera.fov*Math.PI/360)*camera.aspect));
    pos.copy(mid).addScaledVector(side,dist*.80).addScaledVector(direction,dist*.56);pos.y+=dist*.54;
    camera.position.lerpVectors(view.from,pos,k);
    camera.position.y+=Math.sin(Math.PI*k)*Math.min(38,dist*.20);
    camera.position.y=Math.max(camera.position.y,heightAt(camera.position.x,camera.position.z)+1.4);
    target.copy(mid);target.y+=7;
    lookTarget.lerpVectors(view.gaze,target,k);camera.lookAt(lookTarget);camera.updateMatrixWorld();
    projected.copy(anchor);projected.y+=2;projected.project(camera);
    const w=window.innerWidth,h=window.innerHeight;
    pin.hidden=t<.59||view.way<0||projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1;
    if(!pin.hidden){
      const x=(projected.x*.5+.5)*w,clamped=THREE.MathUtils.clamp(x,60,w-60);
      pin.style.left=clamped+'px';pin.style.setProperty('--pin-shift',(x-clamped)+'px');
      pin.style.top=((.5-projected.y*.5)*h-5)+'px';
    }
    if(t===0&&view.way<0){close();if(!document.body.classList.contains('immersed'))button.focus({preventScroll:true});}
  }
  return {open,back,close,render,get active(){return Boolean(view);}, get progress(){return view?.t??null;}};
}
