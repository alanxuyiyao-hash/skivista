import { islandStage } from './model.js';
import { buildNationalBand, mountIndexDial } from './national-index.js';
import {createArchipelago,regions,regionOf} from './archipelago.js';
import {roll,scramble,split,cursor,snowfall,kinetic,reduced as calm,sfx,take} from '../fx/fx.js';
import {soundToggle} from '../fx/sound.js';
soundToggle(document.querySelector('.atlas-head nav'));sfx.ambience(.45);
const snow=snowfall(document.getElementById('snowfx'));cursor();
const $=id=>document.getElementById(id);
const featured={
  'wanda-changbaishan':['长白山','Changbaishan','吉林 · 抚松','从白虎的坡肩，到小绅士的林间缓坡。'],
  'wanlong':['万龙','Wanlong','河北 · 崇礼'],
  'kekutuohai':['可可托海','Koktokay','新疆 · 富蕴'],
  'beidahu':['北大湖','Beidahu','吉林 · 永吉'],
  'yabuli-sun-mountain':['亚布力','Yabuli','黑龙江 · 尚志'],
  'jikepulin':['吉克普林','Jikepulin','新疆 · 禾木'],
  'thaiwoo':['太舞','Thaiwoo','河北 · 崇礼'],
  'jiangjunshan':['将军山','Jiangjunshan','新疆 · 阿勒泰'],
  'vanke-songhuahu':['松花湖','Songhua Lake','吉林 · 吉林市'],
  'xiling-snowmountain':['西岭雪山','Xiling Snow Mountain','四川 · 大邑']
};
const prime='wanda-changbaishan';
const covers={'wanda-changbaishan':'changbai-forest',wanlong:'wanlong-plate',kekutuohai:'koktokay-plate','vanke-songhuahu':'songhua-plate'};
const plate=p=>covers[p.id]&&'islands/'+covers[p.id]+'.webp';
const order=Object.keys(featured), get=(p,i)=>featured[p.id]?.[i];
const name=p=>get(p,0)||p.name;
const region=p=>get(p,2)||[p.province,p.city].filter(Boolean).join(' · ');
const status={closed_permanently:'资料记为已关闭',under_construction:'资料记为建设中',intermittent:'资料记为间歇运营'};
const degree={beginner:'初级',intermediate:'中级',advanced:'高级',expert:'专家',novice:'入门',freeride:'自由式'};
const small=(v,n)=>{const e=document.createElement(v);if(n!=null)e.textContent=n;return e;};
const modal=$('indexDialog'), detail=$('placeDialog');
let index=[],current=0,stage=null,showCover=true,leaving=false,openedBy=null;
let needleRows=[];
async function initAtlas() {
const archive=await fetch('islands/destinations.json').then(r=>{if(!r.ok)throw Error('目的地资料载入失败');return r.json();});
const byId=new Map(archive.places.map(p=>[p.id,p]));
index=[...order.filter(id=>id!=='vanke-songhuahu').map(id=>byId.get(id)).filter(Boolean),...archive.places.filter(p=>!order.includes(p.id)),byId.get('vanke-songhuahu')].filter(Boolean);
const wrap=i=>(i%index.length+index.length)%index.length;
const nearby=()=>[index[current],index[wrap(current-1)],index[wrap(current+1)]];
const query=new URL(location.href);
let fleet=null, fleetMode=['collection','fleet'].includes(query.searchParams.get('view'));
const requested=query.searchParams.get('island');if(requested&&byId.has(requested))current=index.indexOf(byId.get(requested));
function facts(p){ return [[p.drop,'m','雪场落差'],[p.summit,'m','最高海拔'],[p.runs,'条','资料记载雪道']].filter(([v])=>typeof v==='number'&&v>0); }
function scope(p){return p.type==='indoor'?'室内雪馆 · 建筑意象':p.land?'周边地貌 · 高程取样':'地貌示意 · 待补高程';}
// The romanization is set to the same measure as the Chinese name, so a two-character
// and a five-character place read as one locked block. Long names fall back to a fixed track.
// Long names: size against the real column (not the design measure) so they never take more than
// two lines, then shrink until the whole title block fits the spread with the button clear of the shelf.
function fitName(){
  const h=$('placeName'),copy=document.querySelector('.cover-copy'),spread=document.querySelector('.island-spread');
  h.style.fontSize='';
  const glyphs=[...(h.getAttribute('aria-label')||h.textContent)].length;
  if(copy.hasAttribute('data-long')){
    const perLine=Math.ceil(glyphs/2),cs=getComputedStyle(h);
    h.style.fontSize=Math.max(30,Math.min(parseFloat(cs.fontSize),copy.clientWidth/(perLine*.97)))+'px';
  }
  if(innerWidth>760){
    for(let i=0;i<8&&copy.scrollHeight>spread.clientHeight-24;i++)h.style.fontSize=parseFloat(getComputedStyle(h).fontSize)*.9+'px';
  }
}
function fitRoman(){
  const h=$('placeName'),r=$('placeRoman');if(r.hidden)return;
  r.style.letterSpacing='0px';r.style.marginRight='0px';
  const range=document.createRange();range.selectNodeContents(h);
  const tuck=h.closest('[data-long]')||innerWidth<=760?0:.5*parseFloat(getComputedStyle(h).fontSize),target=range.getBoundingClientRect().width-tuck;range.selectNodeContents(r);const natural=range.getBoundingClientRect().width,count=[...r.textContent].length;
  const em=parseFloat(getComputedStyle(r).fontSize),track=Math.min(2.6*em,Math.max(.06*em,(target-natural)/Math.max(1,count-1)));
  r.style.letterSpacing=track.toFixed(2)+'px';r.style.marginRight=(-track).toFixed(2)+'px';
}
kinetic($('placeName'));
addEventListener('resize',()=>{fitName();fitRoman();});document.fonts?.ready.then(()=>{fitName();fitRoman();});document.getElementById('placeRoman').addEventListener('fx:settled',fitRoman);
function captions(){const p=index[current];$('plateCaption').textContent=showCover?name(p)+' · 山形意象':scope(p);
  if(!showCover&&p.land){const credit=small('a',scope(p)+' ↗');credit.href='real/CREDITS.md';credit.target='_blank';credit.rel='noopener';credit.title='查看地形与雪道线位来源';$('plateCaption').replaceChildren(credit);}
  $('turnIsland').setAttribute('aria-pressed',String(!showCover));$('turnIsland').querySelector('b').textContent=showCover?(p.land?'查看立体地形':'转动山体'):covers[p.id]?'回到封面':'复位山体';
  if(!showCover&&p.land&&p.paths?.length)$('plateCaption').append('　·　朱红为已收录雪道');}
function motionControl(on){
  const b=$('fleetMotion'),verb=on?'暂停群岛旋转':'开始群岛旋转';
  b.textContent=on?'Ⅱ':'▷';b.setAttribute('aria-label',verb);b.title=verb;
  b.setAttribute('aria-pressed',String(on));
}
function showFleetMode(on,save=false){
  fleetMode=on;
  if(!fleet)return;
  const live=on&&!detail.open;
  fleet.setEnabled(live);
  document.body.classList.toggle('fleet-view',live);
  $('fleetNav').hidden=detail.open;
  $('fleetTools').hidden=$('fleetHint').hidden=!live;
  $('toCollection').setAttribute('aria-pressed',String(on));
  $('toSpecimen').setAttribute('aria-pressed',String(!on));
  $('regionsRail').hidden=!on;$('placesRail').hidden=on;
  document.querySelector('.browse').hidden=on;
  $('shelfName').textContent=on?'按地区探索':'精选雪场';$('shelfEnglish').textContent=on?'Regions':'Selected destinations';
  $('islandsCanvas').setAttribute('aria-label',live?'全国雪岛群。拖动环视，方向键旋转或缩放，回车进入已选雪场':'雪岛立体模型，左右方向键选择目的地，回车进入');
  if(!live&&!detail.open)stage.select(nearby(),showCover,nearby().map(plate));
  if(save){const url=new URL(location.href);if(on)url.searchParams.set('view','collection');else url.searchParams.delete('view');history.replaceState(null,'',url);}
}
const regionRail=$('regionsRail');
function syncRegion(){
  regionRail.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.region===(fleet?.area||''))));
}
const areaNames=regions.map(r=>r.name);
if(index.some(p=>regionOf(p)==='其他'))areaNames.push('其他');
for(const key of ['',...areaNames]){
  const members=key?index.filter(p=>regionOf(p)===key):index;
  if(!members.length)continue;
  const b=small('button');b.type='button';b.dataset.region=key;b.dataset.count=members.length;b.className='region-chip';
  b.append(small('b',key||'全国'),small('span',String(members.length)));
  b.setAttribute('aria-label',(key||'全国')+'，'+members.length+' 个雪场');
  b.onclick=()=>{if(!fleet)return;fleet.filter(key);if(key&&regionOf(index[current])!==key)choose(members[0].id);syncRegion();};
  regionRail.append(b);
}
$('toCollection').onclick=()=>showFleetMode(true,true);$('toSpecimen').onclick=()=>showFleetMode(false,true);
$('fleetMore').onclick=()=>fleet?.zoomBy(1.26);$('fleetLess').onclick=()=>fleet?.zoomBy(1/1.26);
$('fleetMotion').onclick=()=>fleet?.setMotion(!fleet.motion);
function change(delta){choose(index[wrap(current+delta)].id);}
function turn(){if(!stage)return;showCover=false;document.body.classList.remove('showing-plate');
  $('heroArt').classList.add('depart');$('heroArt').inert=true;stage.model(true);captions();}
function choose(id,save=true){
  if(leaving||!byId.has(id))return; const p=byId.get(id);current=index.indexOf(p);
  showCover=Boolean(plate(p));document.body.classList.toggle('showing-plate',showCover);const [,last,next]=nearby();
  $('placeRegion').textContent=region(p);
  if($('placeName').getAttribute('aria-label')!==name(p)){split($('placeName'),name(p),{stagger:70});}   // letters rise one by one on every change of destination
  const glyphs=[...name(p)].length;document.querySelector('.cover-copy').toggleAttribute('data-long',glyphs>6);
  $('placeName').style.setProperty('--n',String(glyphs>6?Math.ceil(glyphs/2):Math.max(glyphs,2)));
  if($('placeFacts').dataset.place!==p.id){$('placeFacts').dataset.place=p.id;
  $('placeFacts').replaceChildren(...facts(p).map(([v,unit,label])=>{const d=small('div'),dd=small('dd'),num=small('span');dd.append(num,small('small',unit));d.append(small('dt',label),dd);roll(num,Math.round(v));return d;}));}
  const roman=get(p,1)||'';$('placeRoman').hidden=!roman;
  if($('placeRoman').dataset.text!==roman){$('placeRoman').dataset.text=roman;scramble($('placeRoman'),roman.toUpperCase(),{duration:760});}
  fitRoman();
  $('placeNote').textContent=get(p,3)||[p.type==='indoor'?'室内雪馆':p.name!==name(p)?p.name:''].filter(Boolean).join('　·　')||scope(p);
  $('enterText').textContent=p.id===prime?'进入全山':'查看雪场档案';
  fitName();fitRoman();
  $('venueAction').href=p.id===prime?'validate.html?style=real&trail=e1&relief=1'+(take?'&take=1':''):'?island='+encodeURIComponent(p.id)+'#details';
  $('placeCount').textContent=String(current+1).padStart(2,'0')+' / '+index.length;
  $('buddyPrev').querySelector('span').textContent=name(last);$('buddyNext').querySelector('span').textContent=name(next);
  for(const [b,place] of [[$('buddyPrev'),last],[$('buddyNext'),next]]){
    b.setAttribute('aria-label','选择'+name(place));
    const thumb=b.querySelector('img'),url=plate(place);thumb.hidden=!url;if(url)thumb.src=url;
  }
  if(showCover){
    const art=$('heroArt'),img=art.querySelector('img');img.src=plate(p);img.alt=name(p)+'的雪岛封面';
    art.setAttribute('aria-label',(p.id===prime?'进入':'查看')+p.name);
  }
  $('heroArt').hidden=!showCover;$('heroArt').inert=!showCover;$('heroArt').classList.toggle('depart',!showCover);
  fleet?.select(id);syncRegion();
  if(!fleet?.enabled)stage?.select(nearby(),showCover,nearby().map(plate));captions();renderRail();
  if(save){const u=new URL(location.href);u.searchParams.set('island',id);u.hash='';history.replaceState(null,'',u);}
}
function renderRail(){
  const rail=$('placesRail'),p=index[current];
  const list=['wanda-changbaishan','wanlong','kekutuohai','beidahu','yabuli-sun-mountain','vanke-songhuahu','thaiwoo'].map(id=>byId.get(id)).filter(Boolean);
  if(!list.includes(p))list.splice(3,0,p);
  rail.replaceChildren(...list.map((v)=>{
    const b=small('button');b.className='place-ticket';
    b.setAttribute('aria-current',String(v.id===p.id));b.append(small('b',name(v)),small('em',region(v)));
    b.addEventListener('click',()=>choose(v.id));return b;}));
  const active=rail.querySelector('[aria-current="true"]');if(active)rail.scrollLeft=Math.max(0,active.offsetLeft-rail.offsetLeft-rail.clientWidth*.43);
}
function openDialog(el,trigger){
  openedBy=trigger instanceof HTMLElement?trigger:document.activeElement;el.showModal();document.body.style.overflow='hidden';
}
const specimen=$('islandViewport'),homeAnchor=document.createComment('island-home');
specimen.before(homeAnchor);
function showRegionalModel(){
  if(!stage)return;
  if(fleet){showFleetMode(fleetMode);stage.select(nearby(),false,nearby().map(plate));}
  $('regionStage').append(specimen);
  document.body.classList.add('regional-open');stage.overview(true);
}
function closeRegion(){
  if(!specimen.parentNode.isSameNode($('regionStage')))return;
  homeAnchor.after(specimen);stage.overview(false);
  document.body.classList.remove('regional-open');if(fleet)showFleetMode(fleetMode);else stage.select(nearby(),showCover,nearby().map(plate));captions();
}
detail.addEventListener('close',()=>{if(!detail.open)closeRegion();});
$('regionMinus').onclick=()=>stage?.zoomBy(1/1.22);$('regionPlus').onclick=()=>stage?.zoomBy(1.22);
function openDetail(trigger){
  const p=index[current];$('detailArea').textContent=region(p);$('detailName').textContent=p.name;
  $('detailScope').textContent=[scope(p),status[p.status],p.id===prime?'可进入白虎和小绅士预习':'第一人称雪道尚待制作'].filter(Boolean).join('　·　');
  const stats=$('detailsStats');stats.replaceChildren(...facts(p).map(([v,u,k])=>{const el=small('div'),num=small('strong',String(Math.round(v)));num.append(small('em',u));el.append(num,small('small',k));return el;}));stats.hidden=!stats.children.length;
  $('detailTrailsTitle').textContent=p.trails.length?'已收录雪道档案 · '+p.trails.length+' 条'+(p.paths?.length?'（其中 '+p.paths.length+' 段有线位）':''):'雪道资料待补';
  $('detailTrails').replaceChildren(...p.trails.map(([n,d])=>{const s=small('span',n);s.append(small('i',degree[d]||''));return s;}));
  $('regionalCaption').textContent=p.land?('周边 '+(2*p.land[2]/1000).toFixed(1)+' 公里'+(p.paths?.length?'　·　朱红线为已收录雪道':'')):scope(p);
  openDialog(detail,trigger);showRegionalModel();
}
let transitionTimer=0;
function enter(trigger){
  if(leaving)return;const p=index[current];if(p.id!==prime){openDetail(trigger);return;}
  leaving=true;$('islandViewport').classList.add('departing');if(fleet?.enabled)fleet.enter();else stage?.enter();
  // The dive: the island rushes at the lens, the snow streaks past, black burns out to snow white.
  document.body.classList.add('diving');snow.warp();sfx.whoosh(.8,1.3);
  transitionTimer=setTimeout(()=>{document.body.classList.add('entering');setTimeout(()=>location.assign($('venueAction').href),calm?0:220);},calm?0:520);
}
window.addEventListener('pageshow',()=>{leaving=false;clearTimeout(transitionTimer);document.body.classList.remove('entering','diving');$('islandViewport').classList.remove('departing');if(stage&&!detail.open)choose(index[current].id,false);});
$('venueAction').addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();enter(e.currentTarget);});
$('heroArt').addEventListener('click',e=>{if(!showCover)return;enter(e.currentTarget);});
let gesture=null;
const viewport=$('islandViewport');
const art=$('heroArt');
if(matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)').matches){
  art.addEventListener('pointermove',e=>{
    if(e.buttons||!showCover||leaving)return;
    const box=art.getBoundingClientRect();
    const u=(e.clientX-box.left)/box.width-.5,v=(e.clientY-box.top)/box.height-.5;
    // The island behaves like an object in the hand: it tilts towards the pointer and its shadow swings away.
    art.style.setProperty('--art-x',u*18+'px');art.style.setProperty('--art-y',v*10+'px');
    art.style.setProperty('--tilt-x',(-v*14).toFixed(2)+'deg');art.style.setProperty('--tilt-y',(u*18).toFixed(2)+'deg');
    art.style.setProperty('--shade-x',(-u*40).toFixed(1)+'px');art.style.setProperty('--shade-y',(30-v*24).toFixed(1)+'px');
  });
  art.addEventListener('pointerleave',()=>{for(const k of ['--art-x','--art-y','--tilt-x','--tilt-y','--shade-x','--shade-y'])art.style.removeProperty(k);});
}

$('heroArt').addEventListener('pointerdown',e=>{if(e.button===0)gesture={id:e.pointerId,x:e.clientX,y:e.clientY,dragging:false};});
viewport.addEventListener('pointermove',e=>{
  if(!gesture||gesture.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  if(!gesture.dragging){
    if(Math.abs(dx)<=9||Math.abs(dx)<Math.abs(dy))return;
    gesture.dragging=true;viewport.setPointerCapture(e.pointerId);turn();
  }
  stage?.rotate(dx*.009);gesture.x=e.clientX;gesture.y=e.clientY;
});
for(const end of ['pointerup','pointercancel'])window.addEventListener(end,()=>{gesture=null;});
$('turnIsland').onclick=()=>{const p=index[current];if(!stage)return;if(showCover){turn();stage.rotate(.32);}else if(plate(p)){choose(p.id,false);}else{stage.select(nearby(),false,nearby().map(plate));}};
for(const [id,n] of [['prevPlace',-1],['nextPlace',1],['buddyPrev',-1],['buddyNext',1]])$(id).onclick=()=>change(n);
for(const dialog of [modal,detail]){
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener('close',()=>{document.body.style.overflow='';if(openedBy?.isConnected)openedBy.focus({preventScroll:true});});
}
$('detailTurn').onclick=()=>{
  detail.close();closeRegion();showFleetMode(false,true);turn();requestAnimationFrame(()=>$('islandsCanvas').focus({preventScroll:true}));
};
const provinces=[...new Set(index.map(p=>p.province).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
let indexArea='';
const areaButtons=new Map();
for(const area of ['',...areaNames]){
  if(area&&!index.some(p=>regionOf(p)===area))continue;
  const button=small('button',area||'全国');button.type='button';button.dataset.area=area;
  button.onclick=()=>{$('province').value='';setIndexArea(area);renderResults();};
  $('indexAreas').append(button);areaButtons.set(area,button);
}
function setIndexArea(area){
  indexArea=area;
  const select=$('province'),previous=select.value;
  const available=area?new Set(index.filter(p=>regionOf(p)===area).map(p=>p.province)):null;
  const options=provinces.filter(n=>!available||available.has(n));
  select.replaceChildren(new Option('所有省份',''),...options.map(n=>new Option(n,n)));
  if(options.includes(previous))select.value=previous;
  for(const [key,button] of areaButtons)button.setAttribute('aria-pressed',String(key===area));
}
// A region from the census band opens straight onto that region; the generic entries (header,
// census total) bring back whatever was searched or filtered last time.
function openNational(area,trigger){
  if(area){$('islandSearch').value='';$('province').value='';setIndexArea(area);}
  else{const keep=$('province').value;setIndexArea(indexArea);$('province').value=keep;}
  openDialog(modal,trigger);renderResults();updateDial.assemble?.();
  if(matchMedia('(pointer:fine)').matches)$('islandSearch').focus({preventScroll:true});
  else areaButtons.get(area)?.focus({preventScroll:true});
}
buildNationalBand(index,regions,regionOf,prime,openNational);
$('censusAll').onclick=e=>openNational('',e.currentTarget);
const normalize=t=>String(t??'').toLocaleLowerCase().replace(/\s+/g,'');
needleRows=index.map(p=>[p,normalize([p.id,p.name,get(p,1),get(p,0),p.province,p.city,region(p),...p.aliases].join(' '))]);
function selectFromIndex(p){
  openedBy=$('venueAction');modal.close();if(fleet?.enabled&&!plate(p))fleet.filter(regionOf(p));
  choose(p.id);$('venueAction').focus({preventScroll:true});
}
const updateDial=mountIndexDial(index,regions,regionOf,prime,selectFromIndex,area=>{
  $('islandSearch').value='';$('province').value='';setIndexArea(area);renderResults();
});
function renderResults(){
  const n=normalize($('islandSearch').value), prov=$('province').value;
  const found=needleRows.filter(([p,s])=>(!indexArea||regionOf(p)===indexArea)&&(!prov||prov===p.province)&&(!n||s.includes(n)));
  updateDial(found.map(([p])=>p),prov||indexArea||(n?'搜索结果':'全国收录'),indexArea,index[current]?.id);
  $('indexChangbai').hidden=Boolean(n||prov||indexArea);   // the featured way in belongs to the unfiltered national view only
  $('matchCount').textContent=found.length?(prov||indexArea||'全国')+' · '+found.length+' 家雪场':'0 家雪场';
  const rows=found.map(([p])=>{const b=small('button');b.className='index-row';b.toggleAttribute('data-prime',p.id===prime);
    const depth=p.id===prime?'可滑行':p.trails?.length?p.trails.length+' 条档案':p.land?'地形':'';
    b.append(small('b',p.name),small('span',status[p.status]||region(p)));if(depth)b.append(small('em',depth));
    b.onclick=()=>selectFromIndex(p);return b;});
  if(!found.length){
    const empty=small('div');empty.className='index-empty';
    empty.append(small('strong','没有找到「'+($('islandSearch').value.trim()||prov||indexArea)+'」'),small('p','收录以雪场名、省份和城市为准，可以试试简称或换个地区。'));
    const reset=small('button','清除筛选，回到全国');reset.type='button';reset.onclick=()=>{$('islandSearch').value='';$('province').value='';setIndexArea('');renderResults();$('islandSearch').focus();};
    empty.append(reset);rows.push(empty);
  }
  $('searchResults').replaceChildren(...rows);$('searchResults').scrollTop=0;
}
$('openIndex').onclick=e=>openNational('',e.currentTarget);
// The index shortcut into Changbaishan takes the same dive as the cover button.
$('indexChangbai').addEventListener('click',e=>{if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();openedBy=$('venueAction');modal.close();choose(prime);enter($('venueAction'));});
$('province').onchange=renderResults;$('islandSearch').addEventListener('input',renderResults);
roll($('headCount'),index.length);roll($('censusCount'),index.length,{stagger:120});choose(index[current].id,false);
if(location.hash==='#details'&&index[current].id!==prime)openDetail($('venueAction'));
const canvas=$('islandsCanvas');
try{
  const r=await fetch('islands/relief.bin');if(!r.ok)throw Error('terrain');
  const data=new Uint8Array(await r.arrayBuffer());
  stage=islandStage(canvas,data,archive.dim,()=>enter(canvas),change,turn);
  fleet=createArchipelago(canvas,index,data,archive.dim,{nameOf:name,plate,featured:order,labels:$('fleetLabels'),onPick:id=>choose(id),onOpen:enter,onRegion:key=>regionRail.querySelector('[data-region="'+key+'"]').click(),onMotion:motionControl});
  stage.attachCollection(fleet);fleet.select(index[current].id);syncRegion();motionControl(fleet.motion);
  showFleetMode(fleetMode);if(detail.open)showRegionalModel();
}catch(err){$('turnIsland').hidden=true;canvas.hidden=true;document.body.classList.add('no-model');}


}
initAtlas().catch(() => { $("openIndex").disabled=true; $("turnIsland").hidden=true; $("placeNote").textContent="目的地索引暂时未能载入，可直接进入长白山雪场。"; });

/* ---------- cover island: hook light sweep on arrival, snow scratch on hover ---------- */
{
  const art=$('heroArt'),img=art.querySelector('img');
  const maskFor=()=>{art.style.setProperty('--art-mask',`url("${img.currentSrc||img.src}")`);};
  // Hook: the island arrives in the dark and a band of light reveals it, once per page load.
  const hook=()=>{
    if(calm||!showCover)return;
    maskFor();
    const dark=img.cloneNode();dark.removeAttribute('fetchpriority');dark.alt='';dark.className='hook-dark';dark.setAttribute('aria-hidden','true');
    const glint=document.createElement('i');glint.className='art-layer hook-glint';glint.setAttribute('aria-hidden','true');
    img.before(dark);art.append(glint);art.classList.add('hooking');
    setTimeout(()=>{art.classList.remove('hooking');dark.remove();glint.remove();},2400);
  };
  (img.complete?Promise.resolve():new Promise(r=>img.addEventListener('load',r,{once:true}))).then(()=>img.decode?.().catch(()=>{})).then(hook);
  // Scratch: fine pointers carve a groove that fills back in over about a second.
  if(!calm&&matchMedia('(hover:hover) and (pointer:fine)').matches){
    const cv=document.createElement('canvas');cv.className='art-layer scratch';cv.setAttribute('aria-hidden','true');art.append(cv);
    const g=cv.getContext('2d');let last=null,raf=0,ink=0;
    const size=()=>{const r=art.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);cv.width=Math.round(r.width*d);cv.height=Math.round(r.height*d);};
    const fade=()=>{raf=0;g.globalCompositeOperation='destination-out';g.fillStyle='rgba(0,0,0,.035)';g.fillRect(0,0,cv.width,cv.height);g.globalCompositeOperation='source-over';
      if(--ink>0)raf=requestAnimationFrame(fade);else g.clearRect(0,0,cv.width,cv.height);};
    img.addEventListener('load',()=>{maskFor();g.clearRect(0,0,cv.width,cv.height);});
    art.addEventListener('pointerenter',()=>{maskFor();size();last=null;});
    art.addEventListener('pointerleave',()=>{last=null;});
    art.addEventListener('pointermove',e=>{
      if(e.pointerType!=='mouse'||e.buttons||!showCover)return;
      const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*cv.width,y=(e.clientY-r.top)/r.height*cv.height,d=cv.width/r.width;
      if(last){
        const v=Math.hypot(x-last.x,y-last.y);if(v<1)return;const w=Math.min(10,3.2+v*.12)*d;
        g.lineCap='round';
        // Shadowed groove, then a bright lip on the far side: reads as a cut in the snow.
        g.strokeStyle='rgba(70,96,120,.55)';g.lineWidth=w;g.beginPath();g.moveTo(last.x,last.y);g.lineTo(x,y);g.stroke();
        g.strokeStyle='rgba(255,255,255,.95)';g.lineWidth=w*.45;g.beginPath();g.moveTo(last.x+w*.35,last.y-w*.35);g.lineTo(x+w*.35,y-w*.35);g.stroke();
        // A few flakes kicked up behind the stroke.
        g.fillStyle='rgba(255,255,255,.9)';for(let i=0;i<2;i++){g.beginPath();g.arc(x+(Math.random()-.5)*w*5,y+(Math.random()-.5)*w*5,Math.random()*1.3*d+.4,0,7);g.fill();}
      }
      last={x,y};ink=110;if(!raf)raf=requestAnimationFrame(fade);
    },{passive:true});
  }
}
