import {roll,sfx} from '../fx/fx.js';
const svgNS='http://www.w3.org/2000/svg';
const svgEl=name=>document.createElementNS(svgNS,name);

export function buildNationalBand(places,regions,regionOf,featured,onArea){
  const host=document.getElementById('nationalBand'),groups=document.getElementById('censusRegions');
  const byRegion=new Map(regions.map(({name})=>[name,new Map()]));
  for(const place of places){
    const area=regionOf(place);
    if(!byRegion.has(area))byRegion.set(area,new Map());
    const provinces=byRegion.get(area),part=provinces.get(place.province)||[];
    part.push(place);provinces.set(place.province,part);
  }
  const provinceCount=new Set(places.map(p=>p.province).filter(Boolean)).size;
  document.getElementById('censusProvinces').textContent=provinceCount+' 个省级地区';
  const maxRows=Math.max(...[...byRegion.values()].flatMap(provs=>[...provs.values()].map(list=>Math.ceil(list.length/4))));
  for(const [area,provinces] of byRegion){
    if(!provinces.size)continue;
    const entries=[...provinces].sort(([a],[b])=>a.localeCompare(b,'zh-CN'));
    const count=entries.reduce((n,[,list])=>n+list.length,0);
    const button=document.createElement('button');
    button.type='button';button.className='census-region';button.dataset.area=area;
    button.style.setProperty('--columns',entries.length);
    button.setAttribute('aria-label','查看'+area+'收录的 '+count+' 家雪场');
    const dots=svgEl('svg');
    const width=entries.length*5.4-1.2;
    dots.setAttribute('viewBox','-.2 -.2 '+width+' '+(maxRows+.5));
    dots.setAttribute('preserveAspectRatio','none');dots.setAttribute('aria-hidden','true');dots.classList.add('census-dots');
    entries.forEach(([province,list],column)=>{
      const g=svgEl('g');g.dataset.province=province;
      list.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')).forEach((place,i)=>{
        const mark=svgEl('circle');
        mark.setAttribute('cx',column*5.4+.48+(i%4));mark.setAttribute('cy',maxRows-.55-Math.floor(i/4));
        mark.setAttribute('r','.35');mark.dataset.resort=place.id;
        if(place.id===featured)mark.classList.add('census-featured');
        g.append(mark);
      });
      dots.append(g);
    });
    const label=document.createElement('span'),name=document.createElement('b'),total=document.createElement('i');
    label.className='census-label';name.textContent=area;total.textContent=count;
    label.append(name,total);button.append(dots,label);
    button.addEventListener('click',()=>onArea(area,button));groups.append(button);
  }
  host.hidden=false;
}


export function mountIndexDial(places,regions,regionOf,featured,choose,filter){
  const root=document.getElementById('indexDial'),readout=document.getElementById('dialCount'),scope=document.getElementById('dialScope'),description=document.getElementById('dialNote');
  const cx=200,cy=192,start=-Math.PI/2;
  const grouped=new Map(regions.map(r=>[r.name,[]]));
  for(const place of places){
    const area=regionOf(place);if(!grouped.has(area))grouped.set(area,[]);
    grouped.get(area).push(place);
  }
  const groups=[...grouped].filter(([,rows])=>rows.length);
  const totalColumns=groups.reduce((sum,[,rows])=>sum+Math.ceil(rows.length/5),0);
  const gap=.055,step=(2*Math.PI-gap*groups.length)/totalColumns;
  const logical=new Map(),byId=new Map(places.map(p=>[p.id,p]));
  function point(angle,r){return [cx+Math.cos(angle)*r,cy+Math.sin(angle)*r];}
  function make(tag,attrs,parent=root){
    const el=svgEl(tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);parent.append(el);return el;
  }
  for(const r of [85,172])make('circle',{cx,cy,r,class:'dial-rim'});
  // Everything that turns with the dial lives in one group; the rims stay put.
  const spin=make('g',{class:'dial-spin'}),labels=[];
  let angle=start+.018;
  for(const [sectorIndex,[area,rows]] of groups.entries()){
    const sector=make('g',{class:'dial-sector'},spin);
    sector.style.setProperty('--sector-delay',(sectorIndex*62)+'ms');
    rows.sort((a,b)=>(a.province||'').localeCompare(b.province||'','zh-CN')||a.name.localeCompare(b.name,'zh-CN'));
    const columns=Math.ceil(rows.length/5),end=angle+step*columns;
    const mid=(angle+end)*.5,[tx,ty]=point(mid,185),[x1,y1]=point(angle-.5*gap,93),[x2,y2]=point(angle-.5*gap,167);
    make('line',{x1,y1,x2,y2,class:'dial-divide'},spin);
    const [lx,ly]=point(mid,190),label=make('text',{x:lx,y:ly,'text-anchor':'middle','dominant-baseline':'middle','data-area':area,class:'dial-region'},spin);labels.push([label,lx,ly]);
    const nameSpan=svgEl('tspan');nameSpan.textContent=area;const countSpan=svgEl('tspan');countSpan.textContent=' '+rows.length;countSpan.setAttribute('class','dial-count');label.append(nameSpan,countSpan);
    sector.dataset.area=area;
    for(let i=0;i<rows.length;i++){
      const a=angle+(Math.floor(i/5)+.5)*step,r=100+(i%5)*15.3,[x,y]=point(a,r),p=rows[i];
      const el=make('circle',{cx:x.toFixed(2),cy:y.toFixed(2),r:p.id===featured?3.25:2.35,'data-resort':p.id,class:'dial-star'},sector);
      // Fly-in origin: scattered outward from the centre, delay grows around the ring.
      const out=60+Math.random()*160,spin=a+(Math.random()-.5)*1.4;
      el.style.setProperty('--fx',(Math.cos(spin)*out).toFixed(1)+'px');el.style.setProperty('--fy',(Math.sin(spin)*out).toFixed(1)+'px');
      el.style.setProperty('--sd',Math.round(sectorIndex*70+(i%5)*22+Math.random()*120)+'ms');el.dataset.r=el.getAttribute('r');
      if(p.id===featured)el.classList.add('flagship');
      logical.set(p.id,el);
    }
    angle=end+gap;
  }
  const fallback='点选一点，预览那家雪场';
  // Hover ring + the destination currently on the cover, both drawn above the stars.
  const ring=make('circle',{r:6.4,class:'dial-ring',cx:cx,cy:cy},spin),here=make('circle',{r:5.6,class:'dial-here',cx:cx,cy:cy},spin);
  const depth=p=>p.id===featured?'可第一人称预习':p.trails?.length?p.trails.length+' 条雪道档案':p.land?'有周边地形':p.type==='indoor'?'室内雪馆':'资料待补';
  function show(place,mark){
    description.textContent=place?[place.name,place.province,depth(place)].filter(Boolean).join('　·　'):fallback;
    root.classList.toggle('is-hovering',Boolean(mark));
    if(mark){ring.setAttribute('cx',mark.getAttribute('cx'));ring.setAttribute('cy',mark.getAttribute('cy'));}
  }
  root.addEventListener('pointerover',event=>{
    const mark=event.target.closest('.dial-star:not(.unmatched)');
    if(mark)show(byId.get(mark.dataset.resort),mark);else show(null);
  });
  root.addEventListener('pointerleave',()=>{show(null);lens(null);});
  // Fisheye: stars near the pointer swell, like the slats of a gallery bending under the hand.
  let swollen=[];
  function lens(event){
    for(const el of swollen)el.setAttribute('r',el.dataset.r);swollen=[];
    if(!event||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const m=spin.getScreenCTM();if(!m)return;
    const pt=new DOMPoint(event.clientX,event.clientY).matrixTransform(m.inverse());
    for(const el of logical.values()){
      if(el.classList.contains('unmatched'))continue;
      const dx=el.cx.baseVal.value-pt.x,dy=el.cy.baseVal.value-pt.y,d2=dx*dx+dy*dy;
      if(d2>900)continue;
      el.setAttribute('r',(Number(el.dataset.r)*(1+1.9*Math.exp(-d2/160))).toFixed(2));swollen.push(el);
    }
  }
  root.addEventListener('pointermove',lens);
  // Drag to spin, with inertia: the 457 points turn like a record under the hand.
  let turn=0,vel=0,drag=null,spun=false,coast=0,lastTick=0;
  const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const apply=()=>{spin.setAttribute('transform',`rotate(${turn.toFixed(2)} ${cx} ${cy})`);
    for(const [label,lx,ly] of labels)label.setAttribute('transform',`rotate(${(-turn).toFixed(2)} ${lx} ${ly})`);
    if(Math.abs(turn-lastTick)>9){lastTick=turn;sfx.tick(1.1,.08);}};
  const centre=()=>{const m=root.getScreenCTM();return new DOMPoint(cx,cy).matrixTransform(m);};
  const aim=e=>{const c=centre();return Math.atan2(e.clientY-c.y,e.clientX-c.x)*180/Math.PI;};
  root.addEventListener('pointerdown',e=>{if(e.button)return;cancelAnimationFrame(coast);drag={id:e.pointerId,a:aim(e),x:e.clientX,y:e.clientY,t:performance.now(),live:false};vel=0;});
  root.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    if(!drag.live){if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;drag.live=true;root.setPointerCapture(e.pointerId);root.classList.add('is-spinning');lens(null);}
    const a=aim(e);let d=a-drag.a;if(d>180)d-=360;if(d<-180)d+=360;drag.a=a;
    const now=performance.now(),dt=Math.max(1,now-drag.t);drag.t=now;vel=vel*.6+d/dt*16.7*.4;turn+=d;apply();
  });
  const release=e=>{
    if(drag?.id!==e.pointerId)return;const live=drag.live;drag=null;root.classList.remove('is-spinning');
    if(!live)return;spun=true;setTimeout(()=>{spun=false;},0);
    if(calm)return;
    const glide=()=>{vel*=.955;turn+=vel;apply();if(Math.abs(vel)>.04)coast=requestAnimationFrame(glide);};coast=requestAnimationFrame(glide);
  };
  root.addEventListener('pointerup',release);root.addEventListener('pointercancel',release);
  root.addEventListener('click',event=>{
    if(spun){spun=false;return;}
    const mark=event.target.closest('.dial-star:not(.unmatched)'),area=event.target.closest('[data-area]');
    // On touch the points are ~2 px: they show scale, and a tap opens the whole region's list.
    if(mark&&matchMedia('(pointer: coarse)').matches){filter(mark.closest('.dial-sector').dataset.area);return;}
    if(mark){
      // A ripple from the chosen point before the sheet closes.
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        const wave=make('circle',{cx:mark.getAttribute('cx'),cy:mark.getAttribute('cy'),r:4,class:'dial-wave'},spin);sfx.bell(1.3,.2);
        setTimeout(()=>{wave.remove();choose(byId.get(mark.dataset.resort));},380);
      }else choose(byId.get(mark.dataset.resort));
    }else if(area)filter(area.dataset.area);
  });
  const update=(matches,scopeLabel,area='',currentId=null)=>{
    const ids=new Set(matches.map(p=>p.id));
    for(const [key,el] of logical)el.classList.toggle('unmatched',!ids.has(key));
    root.classList.toggle('is-filtered',matches.length<places.length);
    root.querySelectorAll('.dial-sector').forEach(g=>g.classList.toggle('is-area',g.dataset.area===area));
    root.querySelectorAll('.dial-region').forEach(t=>t.classList.toggle('is-area',t.dataset.area===area));
    root.classList.toggle('has-area',Boolean(area));
    const current=currentId&&logical.get(currentId);here.style.display=current?'':'none';
    if(current){here.setAttribute('cx',current.getAttribute('cx'));here.setAttribute('cy',current.getAttribute('cy'));}
    roll(readout,ids.size);scope.textContent=scopeLabel||'全国收录';
    show(null);
  };
  update.assemble=()=>{root.classList.remove('assemble');void root.getBoundingClientRect();root.classList.add('assemble');sfx.sprinkle(1.2,40);};
  return update;
}

