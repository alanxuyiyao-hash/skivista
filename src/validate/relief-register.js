const byId=id=>document.getElementById(id);
const el=(tag,message)=>{const node=document.createElement(tag);node.textContent=message;return node;};

export function bindReliefRegister(resort,inspect,selectLive){
  const dialog=byId('reliefRegister'),find=byId('reliefFind'),rows=byId('reliefRows'),filters=byId('reliefFilter');
  const live=new Map(resort.trails.map(tr=>[tr.trailId,tr]));
  const hasGeometry=row=>row.line_ids.some(id=>resort.profileById.has(id)&&resort.lineById.has(id));
  const records=[...resort.inventory].sort((a,b)=>
    Number(live.has(b.trail_id))-Number(live.has(a.trail_id))||
    Number(hasGeometry(b))-Number(hasGeometry(a))||
    (a.number_operator||'ZZ').localeCompare(b.number_operator||'ZZ')||a.name.localeCompare(b.name,'zh-CN'));
  let level='';
  byId('reliefCount').textContent=records.length;
  byId('reliefScope').textContent=records.length+' 条雪道及练习区档案 · '+records.filter(hasGeometry).length+' 条可看地形线路 · '+live.size+' 条可滑行';
  const render=()=>{
    rows.replaceChildren();
    const query=find.value.trim().toLowerCase();
    for(const row of records){
      const code=row.number_operator||row.number_qoder||'';
      const grade=row.difficulty_operator?.replace(/★/g,'').trim()||'官方难度待核';
      if((level&&!grade.includes(level))||!(row.name+' '+code).toLowerCase().includes(query))continue;
      const run=live.get(row.trail_id),canView=hasGeometry(row);
      const item=el(run||canView?'button':'div','');
      item.className='register-row';item.dataset.trailId=row.trail_id;
      item.append(el('i',code||'—'),el('b',row.name),el('small',grade),el('span',run?'滑行 ↘':canView?'山上看线 ↗':'名录'));
      if(run||canView){
        item.type='button';item.onclick=()=>{dialog.close();if(run)selectLive(run.key);else inspect(row);};
      }
      rows.append(item);
    }
    if(!rows.children.length)rows.append(el('p','没有找到匹配的雪道。'));
    rows.scrollTop=0;
  };
  find.addEventListener('input',render);
  filters.addEventListener('click',e=>{
    const btn=e.target.closest('[data-level]');if(!btn)return;
    level=btn.dataset.level;
    for(const chip of filters.children)chip.setAttribute('aria-pressed',String(chip===btn));
    render();
  });
  byId('reliefIndex').onclick=()=>{render();dialog.showModal();byId('reliefIndexClose').focus({preventScroll:true});};
  byId('reliefIndexClose').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;const b=dialog.getBoundingClientRect();
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();
  });
  return dialog;
}
