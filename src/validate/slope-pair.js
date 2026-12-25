import * as THREE from 'three';
import { sfx } from '../fx/fx.js';
import { getResortEntryUrl } from '../config/resorts.js';

const $ = id => document.getElementById(id);
// Coming from trail selection, the page carries back=<trail>:<metres>; returning restores exactly that.
function backHref(resortId){
  const m=/^([a-z0-9_-]+):(\d+)$/i.exec(new URLSearchParams(location.search).get('back')||'');
  return getResortEntryUrl(resortId, m ? { trail: m[1], at: Number(m[2]), relief: true } : { relief: true });
}

export function createSlopePair({scene,renderer,camera,resort,realLayer,sightLine,sharedShadow,from,to,startAt,pace}){
  const trails=resort.trails.slice(0,2);
  const start=Math.max(from, Math.min(to, Number.isFinite(startAt)?startAt:from));
  let distance=start,playing=false,dirty=true,layouts=[];
  const target=new THREE.Vector3();
  const panel=document.createElement('main');panel.id='slopePair';panel.setAttribute('aria-labelledby','pairTitle');
  panel.innerHTML=`<header class="pair-bar"><a href="./" aria-label="返回雪瞰首页"><span class="pair-peaks">◢</span> 雪瞰 <small>SKIVISTA</small></a><a id="pairBack" href="${backHref(resort.resort_id)}">↖ 全山选道</a></header>
    <section class="pair-intro"><div class="pair-place">${resort.config?.name || resort.name}</div><h1 id="pairTitle">同段比坡</h1>
      <div class="pair-distance"><span>同步里程</span><p><output id="pairMetres"></output><small> m</small></p></div>
      <div class="pair-controls"><button id="pairPlay" type="button" aria-pressed="false">▶ 同步滑行</button>
      <label class="pair-scrub"><input id="pairRange" aria-label="同步选择两条雪道的里程" type="range" step="1"><span><i>${from} m</i><i>${to} m</i></span></label></div>
      <button id="pairShowDrops" type="button" aria-pressed="false">看估算落差 <span>＋</span></button><p class="pair-spec">两条线路同尺度播放<br>眼高 3.5 m · 视野 55°</p></section>
    <section class="pair-panels" aria-label="两条雪道实时视野">${trails.map(tr=>`<section id="pair-${tr.key}" class="pair-window ${tr.key}" aria-label="${tr.name}三维坡面"><div class="pair-ribbon"><small>${tr.code} · ${tr.label.replace(/★/g,'').trim()}</small><b>${tr.name}</b></div><div class="pair-drop" hidden><small>这 ${to-from} m 估算落差</small><b></b></div><a class="pair-visit" aria-label="站到${tr.name}所选里程">站到这里 ↘</a></section>`).join('')}</section>`;
  document.body.append(panel);document.body.classList.add('paired-trails');
  const range=$('pairRange'),button=$('pairPlay'),counter=$('pairMetres');
  range.min=from;range.max=to;range.value=distance;
  const windows=trails.map(tr=>{
    const el=$('pair-'+tr.key),at=s=>resort.sampleTrail(tr,s).elevation_m;
    el.querySelector('.pair-drop b').textContent=(at(from)-at(to)).toFixed(1)+' m';
    return {tr,el,visit:el.querySelector('.pair-visit')};
  });
  const dropToggle=$('pairShowDrops');
  dropToggle.onclick=()=>{
    const show=dropToggle.getAttribute('aria-pressed')!=='true';
    dropToggle.setAttribute('aria-pressed',String(show));dropToggle.innerHTML=show?'收起落差 <span>−</span>':'看估算落差 <span>＋</span>';
    for(const {el} of windows)el.querySelector('.pair-drop').hidden=!show;
    if(show){sfx.thump();setTimeout(()=>sfx.bell(1.2,.16),120);}
  };
  function redrawReadout(){
    const value=Math.round(distance);
    counter.value=String(value);range.value=value;range.setAttribute('aria-valuetext',value+' 米');
    for(const {tr,visit} of windows)visit.href=getResortEntryUrl(resort.resort_id,{trail:tr.key,preview:true,eye:1.7,play:0,s:value});
    range.style.setProperty('--travel',100*(distance-from)/(to-from)+'%');dirty=true;
  }
  function setPlaying(on){
    playing=on;sfx.wind(on?.5:0);sfx.carve(on?.4:0);button.textContent=on?'Ⅱ 暂停':distance>=to?'↺ 再滑一次':'▶ 同步滑行';
    button.setAttribute('aria-pressed',String(on));
  }
  button.onclick=()=>{
    if(!playing&&distance>=to){distance=from;redrawReadout();}
    setPlaying(!playing);
  };
  range.oninput=()=>{distance=Number(range.value);setPlaying(false);redrawReadout();};
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();$('pairBack').click();}});
  const layout=()=>{
    layouts=windows.map(({el})=>el.getBoundingClientRect());
    dirty=true;
  };
  const observer=new ResizeObserver(layout);observer.observe(panel);windows.forEach(({el})=>observer.observe(el));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)setPlaying(false);});
  layout();redrawReadout();sharedShadow(trails,from,to);
  const fullW=()=>renderer.domElement.clientWidth,fullH=()=>renderer.domElement.clientHeight;
  function render(dt){
    if(playing){
      distance=Math.min(to,distance+pace*dt);redrawReadout();
      if(distance>=to)setPlaying(false);
    }
    if(!dirty)return;
    dirty=false;
    const height=fullH(),width=fullW();
    renderer.setScissorTest(true);
    for(let i=0;i<windows.length;i++){
      const box=layouts[i],w=Math.round(box.width),h=Math.round(box.height);
      if(w<1||h<1)continue;
      const x=Math.round(box.left),y=height-Math.round(box.bottom);
      renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h);
      camera.aspect=w/h;camera.fov=55;camera.clearViewOffset();camera.updateProjectionMatrix();
      const tr=windows[i].tr;
      sightLine(tr,distance,3.5,camera.position,target);
      camera.lookAt(target);camera.updateMatrixWorld();
      realLayer.setCloseup(tr.key);realLayer.update(0);
      renderer.render(scene,camera);
    }
    renderer.setScissorTest(false);renderer.setViewport(0,0,width,height);
  }
  return {render};
}

