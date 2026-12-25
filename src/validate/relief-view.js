import * as THREE from 'three';
import {buildReliefTerrain} from './relief-terrain.js';
import {createArchiveViewer} from './relief-archive.js';
import {bindReliefRegister} from './relief-register.js';
import {roll,split,sfx} from '../fx/fx.js';
import {addReliefFeatures} from './relief-features.js';
import {getResortEntryUrl} from '../config/resorts.js';

const $=id=>document.getElementById(id);
const smooth=(a,b,t)=>THREE.MathUtils.smoothstep(t,a,b);
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
function safeRtType(renderer){
  const cap=renderer.capabilities;
  const hasHF=cap.isWebGL2
    ? (renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float'))
    : renderer.extensions.has('EXT_color_buffer_half_float');
  return hasHF?THREE.HalfFloatType:THREE.UnsignedByteType;
}

function lineMesh(points,radius,color){
  const curve=new THREE.CatmullRomCurve3(points);
  const geo=new THREE.TubeGeometry(curve,points.length-1,radius,6,false);
  return new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color}));
}

export function createReliefView({renderer,liveScene,liveCamera,resort,prepare,land,leave,visit,reducedMotion,warm,precompile=true,liveReady=()=>{},droneLive=()=>{},post=null}){
  const panel=$('reliefPanel'),hit=$('reliefSurface'),range=$('reliefRange');
  const stage=new THREE.Scene(),cam=new THREE.PerspectiveCamera(35,1,.4,28000);
  const relief=buildReliefTerrain(resort.terrain);stage.add(relief.group);
  const featuresReady=addReliefFeatures(relief.group,resort.terrain,relief.inside,resort.trails);
  // Dusk: a low warm sun rakes across the snow (alpenglow on the lit faces), shade goes blue.
  stage.add(new THREE.HemisphereLight(0x8a9cc8,0x3a3448,.95));
  const sun=new THREE.DirectionalLight(0xffb27a,3.6);
  sun.position.set(-760,330,620);stage.add(sun);
  const rim=new THREE.DirectionalLight(0x8fb4ff,1.0);rim.position.set(850,260,730);stage.add(rim);
  const sky=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms:{},depthWrite:false,depthTest:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.999,1.);}',
    // Dusk sky: deep navy overhead, a warm band low behind the mountain, and a few stars.
    fragmentShader:'varying vec2 v;float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}void main(){vec2 d=(v-vec2(.64,.42))*vec2(1.0,1.7);float g=exp(-2.2*dot(d,d));vec3 top=vec3(.010,.018,.045),mid=vec3(.045,.050,.11),low=vec3(.55,.24,.12);vec3 c=mix(mid,top,smoothstep(.45,1.,v.y));c=mix(c,low,smoothstep(.62,.18,v.y)*.55);c+=vec3(.95,.48,.22)*g*.42;c=mix(c,vec3(.035,.045,.085),smoothstep(.30,.0,v.y)*.85);vec2 q=floor(gl_FragCoord.xy/2.);float st=step(.9965,h1(q))*smoothstep(.5,.95,v.y)*(.4+.6*h1(q+7.));c+=vec3(st);gl_FragColor=vec4(c,1.);}',
  }));sky.frustumCulled=false;sky.renderOrder=-1000;stage.add(sky);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(2750,2350),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;void main(){vec2 d=(v-.5)*2.;gl_FragColor=vec4(.01,.015,.035,exp(-2.6*dot(d,d))*.55*(1.-smoothstep(.70,1.,length(d))));}',
  }));ground.rotation.x=-Math.PI/2;ground.position.set(370,Math.min(...resort.terrain.elev.flat())-resort.terrain.REF-120,-440);stage.add(ground);
  // A sea of cloud around the foot of the block: two drifting fbm layers lit warm from the sun side,
  // fading into the sky towards the horizon.
  const cloudU={time:{value:0},camY:{value:1e4}};
  const clouds=new THREE.Group();
  {
    const base=Math.min(...resort.terrain.elev.flat())-resort.terrain.REF;

    const frag=`varying vec3 w;uniform float time,seed,density,camY;
      float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+1.),f.x),f.y);}
      float fbm(vec2 p){float a=.5,s=0.;for(int k=0;k<5;k++){s+=a*n(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}
      void main(){
        vec2 p=w.xz/900.+vec2(time*.012,time*.005)+seed;
        float f=fbm(p),f2=fbm(p*2.3+f*1.4);
        float body=smoothstep(.45,.80,f*.6+f2*.5);
        float r=length((w.xz-vec2(370.,-440.))/vec2(5200.,4200.));
        float a=body*density*(1.-smoothstep(.35,1.,r))*smoothstep(.0,.08,r)*smoothstep(w.y+25.,w.y+170.,camY);   // thins out when the camera dips to cloud height
        // lit from the low sun (west): warm on the up-sun side of each billow, blue in its lee
        float lit=clamp(fbm(p+vec2(.05,0.))-f+.55,0.,1.);
        vec3 c=mix(vec3(.05,.06,.12),vec3(1.0,.55,.34),lit*lit*.95);
        c=mix(c,vec3(.06,.07,.13),smoothstep(.25,1.,r));
        gl_FragColor=vec4(c,a);
      }`;
    const vert='varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}';
    [[base-14,0,.85],[base+16,3.7,.4]].forEach(([y,seed,density])=>{
      const m=new THREE.Mesh(new THREE.PlaneGeometry(14000,12000),new THREE.ShaderMaterial({uniforms:{time:cloudU.time,camY:cloudU.camY,seed:{value:seed},density:{value:density}},vertexShader:vert,fragmentShader:frag,transparent:true,depthWrite:false,toneMapped:false}));
      m.rotation.x=-Math.PI/2;m.position.set(370,y,-440);m.renderOrder=5;m.frustumCulled=false;clouds.add(m);
    });
    stage.add(clouds);
  }
  const paths=resort.trails.map(tr=>{
    const pts=Array.from({length:170},(_,i)=>point(tr,i*tr.L/169,3.1));
    const outer=lineMesh(pts,4.15,0x263738),core=lineMesh(pts.map(p=>p.clone().add(V(0,3.8,0))),2.6,0xff824d);
    // The top inlay follows the measured grade. TubeGeometry stores each cross-section
    // together, so every edge of a section receives the same pigment.
    const pigment=[],distance=[],apricot=new THREE.Color(tr.key==='f2'?0xb3edbc:0xffaa65),vermillion=new THREE.Color(tr.key==='f2'?0x50ba8e:0xf65a2a);
    for(let i=0;i<pts.length;i++){
      const ink=apricot.clone().lerp(vermillion,smooth(6,23,slopeAt(tr,i*tr.L/(pts.length-1))));
      for(let j=0;j<=6;j++){pigment.push(ink.r,ink.g,ink.b);distance.push(i/(pts.length-1));}
    }
    core.geometry.setAttribute('color',new THREE.Float32BufferAttribute(pigment,3));
    core.geometry.setAttribute('runProgress',new THREE.Float32BufferAttribute(distance,1));
    const scan={value:2},draw={value:1};
    core.material.onBeforeCompile=shader=>{
      shader.uniforms.selectedSweep=scan;shader.uniforms.drawTo=draw;
      shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute float runProgress; varying float routePosition;').replace('#include <begin_vertex>','#include <begin_vertex>\nroutePosition=runProgress;');
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float routePosition; uniform float selectedSweep; uniform float drawTo;').replace('#include <color_fragment>',`#include <color_fragment>
        if(routePosition>drawTo)discard;   // the route draws itself from the top
        float gap=selectedSweep-routePosition;
        float glint=smoothstep(-.018,0.,gap)*(1.-smoothstep(.006,.16,gap));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.89,.52),glint*.94);`);
    };
    stage.add(outer,core);return {tr,pts,core,outer,scan,draw};
  });
  function slopeAt(tr,s){
    const a=Math.max(0,s-15),b=Math.min(tr.L,s+15);
    return THREE.MathUtils.radToDeg(Math.atan((resort.sampleTrail(tr,a).elevation_m-resort.sampleTrail(tr,b).elevation_m)/Math.max(1,b-a)));
  }
  function point(tr,s,offset=0){
    const q=resort.sampleTrail(tr,s);return V(q.x,resort.terrain.heightAt(q.x,q.z)+offset,q.z);
  }
  const cursor=new THREE.Group();stage.add(cursor);
  const dot=new THREE.Mesh(new THREE.SphereGeometry(7,18,12),new THREE.MeshBasicMaterial({color:0xf0582c}));cursor.add(dot);
  const ring=new THREE.Mesh(new THREE.RingGeometry(11,13,48),new THREE.MeshBasicMaterial({color:0x14212a,side:THREE.DoubleSide,transparent:true,opacity:.75}));
  ring.rotation.x=-Math.PI/2;ring.position.y=.7;cursor.add(ring);
  const startTag=$('reliefStart'),pin=$('reliefPin');
  let angleGoal=null,openKey=null,active=false,selected=paths[0],flight=null,angle=.79,pitch=.57,zoom=1,time=0,fov=34;
  const otherTag=$('reliefOtherPath'),choices=$('reliefChoices');
  const ordered=[...paths].sort((a,b)=>a.tr.code.localeCompare(b.tr.code));
  const tickets=ordered.map(({tr})=>{
    const button=document.createElement('button'),code=document.createElement('i'),name=document.createElement('b'),level=document.createElement('small'),meta=document.createElement('span');
    button.type='button';button.dataset.route=tr.key;code.textContent=tr.code;name.textContent=tr.name;level.textContent=tr.label.replace(/★/g,'').trim();
    meta.className='meta';meta.textContent=Math.round(tr.L)+' m · 落差 '+Math.round(tr.startElev-tr.endElev)+' m';
    button.append(code,name,level,meta);button.onclick=()=>choosePath(tr.key);choices.append(button);return button;
  });
  let archive=null;
  function showDiagram(show){
    relief.group.visible=show;cursor.visible=show;ground.visible=show;clouds.visible=show;
    for(const p of paths){p.outer.visible=show;p.core.visible=show;}
    panel.classList.toggle('in-archive',!show);
    $('reliefBack').textContent=show?'返回全景 ↗':'返回选道 ↖';
  }
  function closeArchive(){
    if(!archive?.active)return;
    archive.close();showDiagram(true);
  }
  function inspect(row){
    if(!archive)archive=createArchiveViewer({stage,renderer,resort,place,post});
    showDiagram(false);archive.open(row);
  }
  const register=bindReliefRegister(resort,inspect,key=>{closeArchive();choosePath(key);});
  const saved=new Map([['e1',205],['f2',175]]);
  {const q=new URLSearchParams(location.search),at=Number(q.get('at'));if(/^(e1|f2)$/.test(q.get('trail')||'')&&Number.isFinite(at)&&q.has('at'))saved.set(q.get('trail'),at);}
  let pointer=null,selection=205,handMoved=false,sweepAt=0,intro=null,tookOnce=false;
  const take=document.documentElement.classList.contains('take')&&!reducedMotion;
  const center=V(340,85,-485),target=V();
  const mixScene=new THREE.Scene(),mixCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const mixMat=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{a:{value:null},b:{value:null},f:{value:0}},
    vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 v;uniform sampler2D a;uniform sampler2D b;uniform float f;void main(){gl_FragColor=mix(texture2D(a,v),texture2D(b,v),f);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
  mixScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),mixMat));let buffers=null;
  function blend(f){
    cloudU.camY.value=cam.position.y;
    const size=renderer.getDrawingBufferSize(new THREE.Vector2());
    if(!buffers)buffers=[0,1].map(()=>new THREE.WebGLRenderTarget(size.x,size.y,{type:safeRtType(renderer)}));
    for(const b of buffers)if(b.width!==size.x||b.height!==size.y)b.setSize(size.x,size.y);
    renderer.setRenderTarget(buffers[0]);renderer.render(stage,cam);
    renderer.setRenderTarget(buffers[1]);renderer.render(liveScene,cam);
    mixMat.uniforms.a.value=buffers[0].texture;mixMat.uniforms.b.value=buffers[1].texture;mixMat.uniforms.f.value=f;
    if(post){post.begin();renderer.render(mixScene,mixCam);post.end();}else{renderer.setRenderTarget(null);renderer.render(mixScene,mixCam);}
  }
  // Every visible frame goes through the page's post chain when one is provided.
  function show(scene){cloudU.camY.value=cam.position.y;if(post){post.begin();renderer.render(scene,cam);post.end();}else{renderer.setRenderTarget(null);renderer.render(scene,cam);}}
  function sizeCamera(shift,vertical,f){
    const w=window.innerWidth,h=window.innerHeight;cam.aspect=w/h;cam.fov=f;
    cam.setViewOffset(w,h,-w*shift,h*vertical,w,h);cam.updateProjectionMatrix();
  }
  // Narrower landscape screens push the mountain further right so it clears the trail card.
  const sideShift=()=>THREE.MathUtils.clamp(.145+(1.78-innerWidth/innerHeight)*.16,.145,.22);
  function diagramCamera(){
    const a=window.innerWidth/window.innerHeight,portrait=a<.88;
    const dist=Math.max(2930,3630/a)*zoom;
    const yaw=angle+(handMoved||reducedMotion?0:.045*Math.sin(time*.36));
    cam.position.set(center.x+Math.sin(yaw)*Math.cos(pitch)*dist,center.y+Math.sin(pitch)*dist,center.z+Math.cos(yaw)*Math.cos(pitch)*dist);
    sizeCamera(portrait?0:sideShift(),portrait?.126:0,fov);cam.lookAt(center);cam.updateMatrixWorld();
  }
  function chartPoint(tr,s){
    const q=resort.sampleTrail(tr,s);
    return [3+254*s/tr.L,3+33*(tr.startElev-q.elevation_m)/Math.max(1,tr.startElev-tr.endElev)];
  }
  // Swing the mountain towards a newly chosen run: half of the difference in the runs' facing,
  // relative to the run the panel opened on (which keeps the designed .79 view).
  const facing=tr=>{const pts=paths.find(p=>p.tr===tr).pts,a=pts[0],b=pts[pts.length-1];return Math.atan2(b.x-a.x,b.z-a.z);};
  function faceGoal(tr){const base=paths.find(p=>p.tr.key===openKey)?.tr;if(!base||base===tr)return .79;let d=facing(tr)-facing(base);d=Math.atan2(Math.sin(d),Math.cos(d));return .79+THREE.MathUtils.clamp(d*.5,-.45,.45);}
  function choosePath(key){
    const was=selected;selected=paths.find(p=>p.tr.key===key)||paths[0];const tr=selected.tr;sweepAt=performance.now();
    if(active&&was!==selected&&!reducedMotion){const g=faceGoal(tr);if(Number.isFinite(g))angleGoal=g;sfx.whoosh(.7,.35);}
    for(const p of paths){p.scan.value=2;const on=p===selected;if(p.core.material.vertexColors!==on){p.core.material.vertexColors=on;p.core.material.needsUpdate=true;}p.core.material.color.setHex(on?0xffffff:p.tr.key==='f2'?0x7bb6a0:0xd09777);p.outer.material.color.setHex(p.tr.key==='f2'?0x3e6457:0x7e452a);}
    $('reliefName').textContent=tr.name;panel.dataset.route=tr.key;
    for(const btn of tickets){const on=btn.dataset.route===tr.key,was=btn.getAttribute('aria-pressed')==='true';btn.setAttribute('aria-pressed',String(on));
      if(on&&!was)split(btn.querySelector('b'),tr.name,{mode:'flap',stagger:70});}   // departure-board flip on the chosen name
    selected.draw.value=reducedMotion?1:0;
    const other=paths.find(p=>p!==selected).tr;
    otherTag.textContent=other.code+'  '+other.name;otherTag.dataset.route=other.key;otherTag.setAttribute('aria-label','选择'+other.name);
    roll($('reliefLength'),Math.round(tr.L));roll($('reliefFall'),Math.round(tr.startElev-tr.endElev));range.max=Math.floor(tr.L)-1;
    let d=Array.from({length:90},(_,i)=>chartPoint(tr,tr.L*i/89)).map((p,i)=>(i?'L':'M')+p.join(' ')).join(' ');
    $('reliefLine').setAttribute('d',d);$('reliefFill').setAttribute('d',d+' L257 39H3Z');
    startTag.textContent=tr.code+'  '+tr.name+' · '+Math.round(tr.startElev)+' m';setDistance(saved.get(tr.key));
  }
  function setDistance(s){
    const tr=selected.tr;selection=THREE.MathUtils.clamp(Math.round(s),0,Math.floor(tr.L)-1);saved.set(tr.key,selection);range.value=selection;
    range.setAttribute('aria-valuetext',selection+' 米');const [x,y]=chartPoint(tr,selection);
    $('reliefRule').setAttribute('x1',x);$('reliefRule').setAttribute('x2',x);$('reliefDot').setAttribute('cx',x);$('reliefDot').setAttribute('cy',y);
    cursor.position.copy(point(tr,selection,6));const grade=slopeAt(tr,selection).toFixed(0);pin.textContent='↘ '+selection+' m  ·  约 '+grade+'°';
    roll($('reliefAt'),selection,{stagger:0});$('reliefSlope').textContent='此处坡面约 '+grade+'°';pin.setAttribute('aria-label','从'+tr.name+selection+'米处起滑');
    $('reliefGo').setAttribute('aria-label','站到'+tr.name+selection+'米处');
    $('reliefDuo').href=getResortEntryUrl(resort.resort_id,{duo:true,back:tr.key+':'+selection});   // compare, then come back to this trail and distance
  }
  function place(el,world,dx,dy){
    const p=world.clone().project(cam),x=(.5+.5*p.x)*innerWidth,y=(.5-.5*p.y)*innerHeight;
    el.style.transform='translate('+Math.round(x+dx)+'px,'+Math.round(y+dy)+'px) translate(-50%,-100%)';
    return {x:x+dx,y:y+dy};
  }
  function releaseBuffers(){if(buffers){buffers.forEach(b=>b.dispose());buffers=null;blendReady=null;}}
  function close(){
    cam.near=.4;opening++;if(drone)droneLive(false);drone=null;panel.classList.remove('droning');$('droneHud').hidden=true;clearNetwork();setHeat(false);relief.slope.mix.value=0;if(featureLayer)featureLayer.visible=true;placeStations(false);closeArchive();active=false;flight=null;pointer=null;panel.hidden=true;panel.classList.remove('flying');document.body.classList.remove('relief-open');releaseBuffers();
  }
  function cancel(){if(archive?.active){closeArchive();return;}sfx.whoosh(1,.5);const wasFlying=!!flight;close();leave(wasFlying);}
  // Cross-fade resources: the two half-float buffers and the off-screen variant of the
  // diagram shaders, prepared before the first click instead of inside the flight.
  let blendReady=null;
  function warmBlend(){
    if(blendReady)return blendReady;
    const size=renderer.getDrawingBufferSize(new THREE.Vector2());
    buffers=[0,1].map(()=>new THREE.WebGLRenderTarget(size.x,size.y,{type:safeRtType(renderer)}));
    for(const b of buffers)renderer.initRenderTarget(b);
    renderer.setRenderTarget(buffers[0]);const off=renderer.compileAsync(stage,cam);renderer.setRenderTarget(null);
    blendReady=Promise.all([off,renderer.compileAsync(mixScene,mixCam)]).catch(()=>{});
    return blendReady;
  }
  let compiled=null;
  function warmUp(){if(active&&!flight?.mixed&&warm)warmBlend().then(()=>active&&!flight?.mixed&&warm(selected.tr.key,selection));}
  // Upload the diagram's textures one per frame, so the first visible frame only draws.
  async function uploadTextures(){
    const seen=new Set();
    stage.traverse(o=>{for(const m of [].concat(o.material||[]))for(const v of Object.values(m))if(v?.isTexture&&v.image)seen.add(v);});
    for(const t of seen){renderer.initTexture(t);await new Promise(r=>document.prerendering?setTimeout(r,0):requestAnimationFrame(()=>setTimeout(r,0)));}
  }
  // First draws upload geometry; do them off-screen in ~8 ms batches before the panel shows.
  async function preDraw(){
    const rt=new THREE.WebGLRenderTarget(64,36),list=[];
    renderer.setRenderTarget(rt);const variant=renderer.compileAsync(stage,cam);renderer.setRenderTarget(null);await variant;   // off-screen variant (also used by the cross-fade)
    stage.traverseVisible(o=>{if((o.isMesh||o.isLine||o.isPoints)&&o.material)list.push(o);});
    for(let i=0,n=8;i<list.length;){
      const batch=list.slice(i,i+n),t=performance.now(),was=list.map(o=>o.visible);
      for(const o of list)o.visible=false;for(const o of batch)o.visible=true;
      renderer.setRenderTarget(rt);renderer.render(stage,cam);renderer.setRenderTarget(null);
      list.forEach((o,k)=>{o.visible=was[k];});
      i+=n;const spent=performance.now()-t;n=spent<10?Math.min(n*3,256):spent>24?Math.max(1,n>>1):n;
      await new Promise(r=>document.prerendering?setTimeout(r,0):requestAnimationFrame(()=>setTimeout(r,0)));
    }
    rt.dispose();
  }
  let opening=0;
  // Start the expensive preparation without showing anything; open() reuses it.
  function prime(){
    if(compiled)return compiled;
    compiled=featuresReady.then(()=>{diagramCamera();
      return precompile?Promise.all([renderer.compileAsync(stage,cam).then(()=>performance.mark('relief:compiled')),uploadTextures().then(()=>performance.mark('relief:textures'))]).then(preDraw).then(()=>performance.mark('relief:predrawn')):null;
    }).catch(()=>{});
    return compiled;
  }
  async function open(key){
    const ticket=++opening;
    await featuresReady;cursor.visible=true;handMoved=false;time=0;flight=null;angle=.79;angleGoal=null;pitch=.57;zoom=1;openKey=key;
    choosePath(key);diagramCamera();
    // Parallel shader compile + staged texture upload keep the first diagram frame short; the
    // arrival cover stays up meanwhile, and the loop does not draw the diagram until both finish.
    prime();
    await compiled;if(ticket!==opening)return;active=true;panel.hidden=false;document.body.classList.add('relief-open');panel.focus({preventScroll:true});
    performance.mark('relief:shown');
    // One take: push in from high above (continuing the dive), hold on the card, then fly down.
    if(take&&!tookOnce){tookOnce=true;intro={t0:performance.now()};zoom=2.3;pitch=.93;angle=.79-.5;}
    // Timing breadcrumb for entry measurements (prerendered pages activate later than they load).
    {const shownAt=performance.now(),write=()=>{try{const n=performance.getEntriesByType('navigation')[0];localStorage.setItem('skivista:entry',JSON.stringify({origin:performance.timeOrigin,activation:n?.activationStart||0,shown:shownAt}));}catch{}};
     if(document.prerendering)document.addEventListener('prerenderingchange',write,{once:true});else write();}
    const idle=window.requestIdleCallback||(f=>setTimeout(f,350));
    // Let the card settle first; the warm-up then runs in ~10 ms slices while the user reads.
    if(warm)setTimeout(()=>idle(warmUp,{timeout:400}),reducedMotion?0:250);
  }
  function start(){
    if(flight||drone||!active)return;
    performance.mark('relief:go');const tr=selected.tr,from=cam.position.clone(),startQ=cam.quaternion.clone(),startF=cam.fov;
    prepare(tr.key,selection);performance.mark('relief:prepared');warmUp();   // no-op if already warm; otherwise it uses the first second of the flight
    const finish=liveCamera.position.clone(),finalQ=liveCamera.quaternion.clone();
    const fwd=V();liveCamera.getWorldDirection(fwd);const ankle=finish.clone().addScaledVector(fwd,-62);ankle.y=Math.max(ankle.y,resort.terrain.heightAt(ankle.x,ankle.z)+12);   // a lower last approach spends less time at chair height
    const high=from.clone().lerp(finish,.57);high.y=Math.max(high.y,finish.y+310);
    sfx.whoosh(2.6,.75);cursor.visible=false;flight={start:performance.now(),from,startQ,startF,finish,finalQ,arc:new THREE.CatmullRomCurve3([from,high,ankle,finish]),fwd};
    panel.classList.add('flying');pin.hidden=true;otherTag.hidden=true;startTag.hidden=true;
    if(reducedMotion){close();land();}
  }
  /* ================= showpiece 1 · slope heat-map scan ================= */
  const heat={on:false,t0:0};let featureLayer=null;featuresReady.then(l=>{featureLayer=l;});
  function setHeat(on){
    if(heat.on===on)return;heat.on=on;heat.t0=performance.now();
    $('reliefHeat').setAttribute('aria-pressed',String(on));$('reliefLegend').hidden=!on;panel.classList.toggle('heat-on',on);
    if(on){clearNetwork();sfx.scan(1.8);}
  }
  function updateHeat(){
    const k=(performance.now()-heat.t0)/1000,[lo,hi]=relief.heightRange;
    if(heat.on){
      relief.slope.mix.value=1;
      relief.slope.scan.value=reducedMotion?lo-30:THREE.MathUtils.lerp(hi+20,lo-30,smooth(0,1,Math.min(1,k/1.8)));
      if(featureLayer)featureLayer.visible=false;
    }else if(relief.slope.mix.value>0){
      relief.slope.mix.value=reducedMotion?0:Math.max(0,1-k/.45);
      if(relief.slope.mix.value===0&&featureLayer)featureLayer.visible=true;
    }
  }

  /* ================= showpiece 3 · lift stations light up the runs below them ================= */
  function glowTube(points,radius,color){
    const curve=new THREE.CatmullRomCurve3(points),geo=new THREE.TubeGeometry(curve,Math.max(8,points.length*2),radius,6,false);
    const progress=[];const rings=geo.parameters.tubularSegments+1;
    for(let i=0;i<rings;i++)for(let j=0;j<=6;j++)progress.push(i/(rings-1));
    geo.setAttribute('runProgress',new THREE.Float32BufferAttribute(progress,1));
    const draw={value:0},mat=new THREE.MeshBasicMaterial({color,transparent:true,depthTest:true});
    mat.onBeforeCompile=sh=>{sh.uniforms.drawTo=draw;
      sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float runProgress;varying float vRun;').replace('#include <begin_vertex>','#include <begin_vertex>\nvRun=runProgress;');
      sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vRun;uniform float drawTo;').replace('#include <color_fragment>','#include <color_fragment>\nif(vRun>drawTo)discard;\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.95,.78),smoothstep(drawTo-.08,drawTo,vRun));');};
    return {mesh:new THREE.Mesh(geo,mat),draw};
  }
  const lineDraped=(pts,lift)=>pts.map(([x,,z])=>V(x,resort.terrain.heightAt(x,z)+lift,z));
  const liftLayer=new THREE.Group();stage.add(liftLayer);
  const stations=[];
  for(const lift of resort.lifts||[]){
    const prof=resort.profileById.get(lift.line_ids?.[0]);if(!prof||prof.world_xyz_m.length<2)continue;
    let pts=prof.world_xyz_m.filter(([x,,z])=>relief.inside(x,z,0));if(pts.length<2)continue;
    if(pts[0][1]>pts.at(-1)[1])pts=[...pts].reverse();      // bottom → top
    const cable=lineDraped(pts,14);liftLayer.add(lineMesh(cable,1.5,0x2a363d));
    const name=(lift.name||'').split('（')[0];
    const top=pts.at(-1),topV=V(top[0],resort.terrain.heightAt(top[0],top[2])+6,top[2]);
    const dot=new THREE.Mesh(new THREE.SphereGeometry(5.5,14,10),new THREE.MeshBasicMaterial({color:0x14212a}));dot.position.copy(topV);liftLayer.add(dot);
    const el=document.createElement('button');el.type='button';el.className='station-tag';el.dataset.cursor='点亮这座站';
    el.hidden=true;if(!/白虎|绅士/.test(name))el.classList.add('minor');el.innerHTML='<i></i>'+name+' · 上站';el.onclick=()=>lightStation(stations.find(s=>s.el===el));
    $('stationLayer').append(el);stations.push({name,el,top:topV,cable});
  }
  const runLines=[];
  for(const [id,f] of resort.lineById){
    if(f.properties?.type!=='run')continue;const prof=resort.profileById.get(id);if(!prof||prof.world_xyz_m.length<2)continue;
    let pts=prof.world_xyz_m;if(pts[0][1]<pts.at(-1)[1])pts=[...pts].reverse();   // top → bottom
    runLines.push({id,name:(f.properties.source_name||f.properties.source_ref||'未命名雪道').replace(/（.*）/,''),ref:f.properties.source_ref,pts});
  }
  let network=null;
  function clearNetwork(){
    if(!network)return;
    for(const o of network.objects){stage.remove(o);o.geometry?.dispose();o.material?.dispose();}
    for(const t of network.tags)t.remove();
    network.station.el.classList.remove('lit');$('networkNote').hidden=true;network=null;
  }
  function lightStation(st){
    if(!st)return;const same=network?.station===st;clearNetwork();if(same)return;setHeat(false);
    const objects=[],tags=[],t0=performance.now();
    const wave=new THREE.Mesh(new THREE.RingGeometry(6,8,64),new THREE.MeshBasicMaterial({color:0xee6a3a,transparent:true,side:THREE.DoubleSide,depthTest:false}));
    wave.rotation.x=-Math.PI/2;wave.position.copy(st.top);stage.add(wave);objects.push(wave);
    const cableGlow=glowTube(st.cable,4.2,0xee6a3a);stage.add(cableGlow.mesh);objects.push(cableGlow.mesh);
    const near=runLines.map(r=>({r,d:Math.hypot(r.pts[0][0]-st.top.x,r.pts[0][2]-st.top.z)})).filter(x=>x.d<160).sort((a,b)=>a.d-b.d);
    const runs=near.map(({r},i)=>{
      const pts=[];for(let k=0;k<r.pts.length;k++){const a=r.pts[k],b=r.pts[Math.min(k+1,r.pts.length-1)];const n=Math.max(1,Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/10));
        for(let j=0;j<n;j++){const x=THREE.MathUtils.lerp(a[0],b[0],j/n),z=THREE.MathUtils.lerp(a[2],b[2],j/n);if(relief.inside(x,z,0))pts.push(V(x,resort.terrain.heightAt(x,z)+5,z));}}
      if(pts.length<2)return null;
      const g=glowTube(pts,5.2,0xffb35c);stage.add(g.mesh);objects.push(g.mesh);
      const tag=document.createElement('span');tag.className='relief-tag network-tag';tag.textContent=(r.ref?r.ref+'  ':'')+r.name;tag.hidden=true;panel.append(tag);tags.push(tag);
      return {g,tag,at:pts[0],delay:.75+i*.22};
    }).filter(Boolean);
    st.el.classList.add('lit');
    $('networkNote').textContent=st.name+'上站 · 起点在 160 m 内的雪道 '+runs.length+' 条  ·  按线位距离示意，接驳待核';$('networkNote').hidden=false;
    network={station:st,objects,tags,runs,wave,cableGlow,t0};
    sfx.bell(1,.28);runs.forEach((r,i)=>setTimeout(()=>{if(network?.runs.includes(r))sfx.bell(1.5+i*.12,.12);},r.delay*1000));
  }
  function updateNetwork(){
    if(!network)return;const k=reducedMotion?9:(performance.now()-network.t0)/1000;
    const w=Math.min(1,k/.9);network.wave.scale.setScalar(1+w*16);network.wave.material.opacity=1-w;
    network.cableGlow.draw.value=Math.min(1,k/.7);
    for(const r of network.runs){const u=Math.min(1,Math.max(0,(k-r.delay)/.8));r.g.draw.value=u;r.tag.hidden=u<=0;if(u>0)place(r.tag,r.at,0,-8);}
  }
  function placeStations(show){for(const st of stations){st.el.hidden=!show;if(show)place(st.el,st.top,0,-10);}}

  /* ================= showpiece 2 · low drone run along the trail ================= */
  let drone=null;const dPos=V(),dLook=V(),dDir=V(),dDir2=V(),dQ=new THREE.Quaternion(),dTmp=new THREE.PerspectiveCamera();
  function dronePose(tr,s,pos,look){
    const L=tr.L,p=point(tr,Math.min(L,s)),a=point(tr,Math.min(L,s+70));
    dDir.subVectors(a,p).setY(0);if(dDir.lengthSq()<1)dDir.set(0,0,1);dDir.normalize();
    pos.copy(p).addScaledVector(dDir,-50);pos.y=Math.max(p.y+28,resort.terrain.heightAt(pos.x,pos.z)+18);
    // Look well down the fall line, not at the next roll of terrain.
    const far=point(tr,Math.min(L,s+110));look.copy(far);look.y-=6;
  }
  function startDrone(){
    if(drone||flight||!active||reducedMotion)return;clearNetwork();setHeat(false);liveReady();warmUp();
    const tr=selected.tr;droneLive(true);drone={tr,phase:'in',t0:performance.now(),s:Math.min(110,tr.L*.12),roll:0,from:cam.position.clone(),fromQ:cam.quaternion.clone(),fromF:cam.fov,shift:sideShift()};
    panel.classList.add('droning');$('droneHud').hidden=false;sfx.whoosh(1.4,.9);$('droneDist').textContent=Math.round(drone.s);$('droneTag').textContent='低空飞行 · '+tr.code+' '+tr.name;
  }
  function endDrone(){
    if(!drone||drone.phase==='out')return;
    const back={pos:cam.position.clone(),q:cam.quaternion.clone(),f:cam.fov};
    diagramCamera();const goal={pos:cam.position.clone(),q:cam.quaternion.clone(),f:cam.fov};
    cam.position.copy(back.pos);cam.quaternion.copy(back.q);
    Object.assign(drone,{phase:'out',t0:performance.now(),back,goal});
  }
  function renderDrone(dt){
    const d=drone,now=performance.now(),tr=d.tr;
    let alpha=1;
    if(d.phase==='in'){
      // Close the distance early (cubic ease-out) so the live scene only fades in once the camera
      // is already low over the trail; from high up it would show the bare edge of the map.
      const u=Math.min(1,(now-d.t0)/1600),e=u*u*(3-2*u),e3=1-Math.pow(1-u,3);
      dronePose(tr,d.s,dPos,dLook);dTmp.position.copy(dPos);dTmp.lookAt(dLook);
      cam.position.lerpVectors(d.from,dPos,e3);cam.position.y+=Math.sin(Math.PI*e3)*90;
      cam.quaternion.slerpQuaternions(d.fromQ,dTmp.quaternion,smooth(.1,.8,u));
      cam.near=THREE.MathUtils.lerp(.4,6,u);sizeCamera(d.shift*(1-e),0,THREE.MathUtils.lerp(d.fromF,62,e));
      alpha=smooth(.62,.94,u);if(u>=1){d.phase='fly';d.t0=now;}
    }else if(d.phase==='fly'){
      const f=d.s/tr.L,v=60+75*smooth(0,.22,f)*(1-.45*smooth(.8,1,f));
      d.s=Math.min(tr.L,d.s+v*dt);
      dronePose(tr,d.s,dPos,dLook);cam.position.lerp(dPos,1-Math.exp(-dt*9));
      dTmp.position.copy(cam.position);dTmp.lookAt(dLook);
      // Bank into the turns: compare the heading now with the heading 80 m further down.
      dDir2.copy(dDir);const p2=point(tr,Math.min(tr.L,d.s+80)),p3=point(tr,Math.min(tr.L,d.s+150));dDir.subVectors(p3,p2).setY(0).normalize();
      const turn=Math.atan2(dDir2.x*dDir.z-dDir2.z*dDir.x,dDir2.x*dDir.x+dDir2.z*dDir.z);
      d.roll+=(THREE.MathUtils.clamp(-turn*1.3,-.32,.32)-d.roll)*(1-Math.exp(-dt*3));
      dTmp.rotateZ(d.roll);cam.quaternion.slerp(dTmp.quaternion,1-Math.exp(-dt*7));
      cam.near=6;sizeCamera(0,0,62);
      sfx.wind(Math.min(1,v/120));const dd=$('droneDist');dd.textContent=Math.round(d.s);dd.style.scale=(1-.12*Math.min(1,v/135)).toFixed(3)+' '+(1+.34*Math.min(1,v/135)).toFixed(3);dd.style.setProperty('--lean',(-9*Math.min(1,v/135)).toFixed(1)+'deg');$('droneSlope').textContent='坡面约 '+Math.max(0,Math.round(slopeAt(tr,d.s)))+'°';
      if(d.s>=tr.L-70)endDrone();
    }else{
      const u=Math.min(1,(now-d.t0)/1400),e=u*u*(3-2*u);
      cam.position.lerpVectors(d.back.pos,d.goal.pos,e);cam.position.y+=Math.sin(Math.PI*e)*80;
      cam.quaternion.slerpQuaternions(d.back.q,d.goal.q,e);
      cam.near=THREE.MathUtils.lerp(6,.4,u);sizeCamera((innerWidth/innerHeight<.88?0:sideShift())*e,(innerWidth/innerHeight<.88?.126:0)*e,THREE.MathUtils.lerp(62,d.goal.f,e));
      alpha=1-smooth(0,.26,u);   // back to the diagram before the camera climbs off the end of the map
      sfx.wind(0);
      if(u>=1){droneLive(false);drone=null;cam.near=.4;panel.classList.remove('droning');$('droneHud').hidden=true;$('reliefDrone').focus({preventScroll:true});}
    }
    cam.updateMatrixWorld();
    post?.set({tilt:.25,focus:.44,band:.2,speed:d.phase==='fly'?.55:.25,bloom:.34,threshold:1.15,vignette:.42,contrast:.45,sat:1.12,split:.6*alpha,expo:1});
    if(alpha<=0)show(stage);else if(alpha>=1)show(liveScene);else blend(alpha);
  }

  function render(dt){
    if(!active)return;time+=dt;cloudU.time.value=reducedMotion?0:time;
    if(archive?.active){archive.render();placeStations(false);return;}
    if(drone){placeStations(false);for(const t of network?.tags||[])t.hidden=true;renderDrone(dt);return;}
    if(!flight){
      updateHeat();updateNetwork();placeStations(true);
      selected.scan.value=reducedMotion?2:Math.min(2,(performance.now()-sweepAt)/1300-.03);
      if(selected.draw.value<1)selected.draw.value=Math.min(1,(performance.now()-sweepAt)/950);
      if(intro){
        const u=Math.min(1,(performance.now()-intro.t0)/2300),e=1-Math.pow(1-u,3);
        zoom=THREE.MathUtils.lerp(2.3,1,e);pitch=THREE.MathUtils.lerp(.93,.57,e);angle=THREE.MathUtils.lerp(.79-.5,.79,e);
        if(performance.now()-intro.t0>3400){intro=null;start();}
      }
      if(angleGoal!=null&&!pointer){angle+=(angleGoal-angle)*(1-Math.exp(-dt*2.6));if(Math.abs(angleGoal-angle)<.002)angleGoal=null;}
      diagramCamera();
      const pinAt=place(pin,cursor.position,0,-12),other=paths.find(p=>p!==selected),source=point(selected.tr,0,6);
      const near=(a,b,width)=>Math.abs(a.x-b.x)<width&&Math.abs(a.y-b.y)<25;
      let otherAt=place(otherTag,other.pts[73],0,-7);
      if(near(otherAt,pinAt,97))otherAt=place(otherTag,other.pts[73],0,24);
      let sourceAt=place(startTag,source,0,-10);
      if(near(sourceAt,pinAt,100)||near(sourceAt,otherAt,77))sourceAt=place(startTag,source,0,-36);
      pin.hidden=false;otherTag.hidden=false;
      startTag.hidden=Math.abs(selection)<75||near(sourceAt,pinAt,100)||near(sourceAt,otherAt,77);
      post?.set({tilt:.85,focus:.5,band:.15,speed:0,bloom:.3,threshold:1.05,vignette:.4,contrast:.35,sat:1.12,sunGlow:0,split:0,expo:1});
      ring.scale.setScalar(reducedMotion?1:1+.2*Math.sin(time*2));show(stage);return;
    }
    placeStations(false);clearNetwork();
    const f=flight,u=Math.min(1,(performance.now()-f.start)/3650),p=u*u*(3-2*u);
    f.arc.getPoint(p,cam.position);cam.position.y=Math.max(cam.position.y,resort.terrain.heightAt(cam.position.x,cam.position.z)+1.58);
    target.lerpVectors(center,f.finish,smooth(0,.69,u));target.addScaledVector(f.fwd,32*smooth(.48,1,u));
    cam.lookAt(target);cam.quaternion.slerp(f.finalQ,smooth(.60,.96,u));
    // Airborne, nothing closer than ~14 m is drawn, so the arc can pass a chair or tower without
    // filling the lens; the near plane returns to normal as the camera settles onto the snow.
    cam.near=u<.9?THREE.MathUtils.lerp(14,6,smooth(.6,.9,u)):THREE.MathUtils.lerp(6,.4,smooth(.9,.99,u));
    // Close to the snow the clipped ground would show as a grey band: keep the near plane under the camera's height.
    {const above=cam.position.y-resort.terrain.heightAt(cam.position.x,cam.position.z);cam.near=Math.max(.4,Math.min(cam.near,above*.45));}
    sizeCamera((innerWidth/innerHeight<.88?0:sideShift())*(1-smooth(0,.72,u)),(innerWidth/innerHeight<.88?.126:0)*(1-smooth(0,.72,u)),THREE.MathUtils.lerp(f.startF,liveCamera.fov,smooth(.15,.96,u)));
    cam.updateMatrixWorld();const alpha=smooth(.32,.65,u);
    post?.set({tilt:.85*(1-u),speed:.6*Math.sin(Math.PI*u),bloom:.3,vignette:.32+.12*Math.sin(Math.PI*u),split:.6*alpha,contrast:.35+.15*alpha});
    if(alpha<=0)show(stage);else if(alpha>=1)show(liveScene);else{if(!f.mixed){f.mixed=true;performance.mark('relief:blend');}blend(alpha);}
    if(u>=1){close();land();performance.mark('relief:landed');}
  }
  const activePointers=new Map();
  let pinchStart=null;
  hit.addEventListener('pointerdown',e=>{
    if(flight)return;
    intro=null;handMoved=true;angleGoal=null;
    hit.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(activePointers.size===2){
      const [[x1,y1],[x2,y2]]=[...activePointers.values()];
      pinchStart={d:Math.max(10,Math.hypot(x2-x1,y2-y1)),z:zoom};
      pointer=null;
    }else if(activePointers.size===1){
      pointer={id:e.pointerId,x:e.clientX,y:e.clientY,a:angle,p:pitch};
    }
  });
  hit.addEventListener('pointermove',e=>{
    if(activePointers.has(e.pointerId))activePointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(pinchStart&&activePointers.size===2){
      const [[x1,y1],[x2,y2]]=[...activePointers.values()];
      const dist=Math.max(10,Math.hypot(x2-x1,y2-y1));
      zoom=THREE.MathUtils.clamp(pinchStart.z*(pinchStart.d/dist),.73,1.48);
      return;
    }
    if(pointer?.id!==e.pointerId)return;
    angle=pointer.a-(e.clientX-pointer.x)*.004;
    pitch=THREE.MathUtils.clamp(pointer.p+(e.clientY-pointer.y)*.002,.32,.95);
  });
  hit.addEventListener('pointerup',e=>{
    activePointers.delete(e.pointerId);
    if(activePointers.size<2)pinchStart=null;
    if(pointer?.id!==e.pointerId)return;
    const click=Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)<6;pointer=null;
    if(!click)return;let best=32,found=null;
    for(const path of paths)path.pts.forEach((v,i)=>{const p=v.clone().project(cam),dist=Math.hypot((p.x*.5+.5)*innerWidth-e.clientX,(.5-p.y*.5)*innerHeight-e.clientY);if(dist<best){best=dist;found=[path.tr.key,path.tr.L*i/(path.pts.length-1)];}});
    if(found){if(found[0]!==selected.tr.key)choosePath(found[0]);setDistance(found[1]);}
  });
  hit.addEventListener('pointercancel',e=>{activePointers.delete(e.pointerId);if(activePointers.size<2)pinchStart=null;pointer=null;});
  hit.addEventListener('wheel',e=>{e.preventDefault();if(!flight)zoom=THREE.MathUtils.clamp(zoom*Math.exp(e.deltaY*.0008),.73,1.48);},{passive:false});
  range.addEventListener('input',()=>setDistance(Number(range.value)));
  otherTag.onclick=()=>choosePath(otherTag.dataset.route);
  for(const button of panel.querySelectorAll('[data-relief-experience]'))button.onclick=()=>{
    if(flight||!active)return;
    const key=selected.tr.key;close();visit(button.dataset.reliefExperience,key);
  };
  $('reliefGo').onclick=()=>{if(!drone)start();};pin.onclick=()=>{if(!drone)start();};$('reliefBack').onclick=cancel;
  $('reliefHeat').onclick=()=>setHeat(!heat.on);$('reliefDrone').onclick=startDrone;$('droneStop').onclick=endDrone;
  if(reducedMotion)$('reliefDrone').hidden=true;
  panel.addEventListener('keydown',e=>{
    if(register.open)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(drone){endDrone();return;}if(network){clearNetwork();return;}cancel();}
    if(e.key==='Tab'){const focus=[...panel.querySelectorAll('button,input,a[href],select')].filter(el=>el.getClientRects().length&&!el.closest('dialog')&&getComputedStyle(el).visibility!=='hidden');const last=focus.length-1;if(document.activeElement===focus[e.shiftKey?0:last]){e.preventDefault();focus[e.shiftKey?last:0].focus();}}
  });
  return {open,prime,render,get active(){return active;},get mixing(){return !!flight?.mixed;},getSelection(){return {trail:selected?.tr?.key||null,at:selection};}};
}

