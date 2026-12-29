import {esc,$,fmt,iso,btn,options} from './common.js';
import {table,col} from './table.js';
import {duration,dateText} from '../core/dates.js';
import {groupName,numeric} from '../core/directory.js';

import {chart,destroyCharts} from './charts.js';
import {reports,move,widths,heights,chartTypes,dayModes} from '../core/dashboard.js';
const link=s=>`<button class="link" data-action="open">${esc(s)}</button>`;
function overview(ctx){
  const {total:t,radios}=ctx.stats;
  const metrics=[
    ['Active Radios',fmt(t.radios.size),ctx.scope.talk?'Observed on this talkgroup':fmt(radios.size)+' registered radios in scope','radios'],
    ['Voice Calls',fmt(t.calls),fmt(t.recorded)+' with recording references','voice'],
    ['Measured Airtime',duration(t.seconds),fmt(t.measured)+' calls with duration','voice'],
    ['Talkgroups Used',fmt(t.talks.size),fmt(t.events)+' events in total','all']
  ];
  return `<div class="metrics">${metrics.map(([label,value,hint,route])=>`<button class="panel" data-go="${route}">${label} ↗<strong>${value}</strong>${hint}</button>`).join('')}</div>`;
}
function details(ctx,id){
  const {talks,groups}=ctx.stats;
  const metricsCols=[col('Active Radios',r=>r.radios.size),col('Events',r=>r.events),col('Calls',r=>r.calls),
    col('Airtime (s)',r=>+r.seconds.toFixed(2),r=>duration(r.seconds)),col('Recordings',r=>r.recorded),
    col('Last Activity',r=>r.last,r=>dateText(r.last),{csv:r=>iso(r.last)})];
  if(id==='talkgroups')table(ctx,'talkgroups','Talkgroups',[col('Talkgroup',r=>r.device.name,r=>link(r.device.name)),col('ID',r=>numeric(r.device)),
    col('Talkgroup Group',r=>groupName(r.device)),...metricsCols],talks,{sort:5,desc:true},(_,r)=>ctx.go('all',{talk:r.device.ident_uri}));
  else table(ctx,'groups','Device Groups',[col('Device Group',r=>r.group||'Ungrouped',r=>link(r.group||'Ungrouped')),
    col(ctx.scope.talk?'Participants':'Registered Radios',r=>r.size),col('Talkgroups Used',r=>r.talks.size),...metricsCols],
    groups,{sort:5,desc:true},(_,r)=>ctx.go('all',{group:r.group}));
  {
    const table=$(id),heading=table.querySelector('h2'),tools=heading.parentElement;
    const header=table.closest('section').querySelector('.tools');
    header.querySelector('h2').append(' ',heading.querySelector('small'));
    heading.remove();
    header.querySelector('h2').after(...tools.children);
    tools.remove();
    table.className='';
  }
}
function hourly(ctx){
  const {talks}=ctx.stats;
  const choices=talks.map(({device:d})=>[d.ident_uri,d.name+' · '+numeric(d)]);
  if(!choices.some(([id])=>id===ctx.hourTalk))ctx.hourTalk='';
  return `<select id="hourTalk" aria-label="Hourly Talkgroup" class="form-select form-select-sm">${options([['','All Talkgroups'],...choices],ctx.hourTalk)}</select>`;
}

function editor(r,card,index,count){
  const select=(key,label,list)=>`<label>${label}<select class="form-select form-select-sm" data-setting="${key}">${options(list,card[key])}</select></label>`;
  return `<div class="card-editor">
    <button draggable="true" class="btn btn-sm btn-outline-primary" title="Drag to move" aria-label="Drag ${r.title}" tabindex="-1">⠿</button>
    <button data-step="-1" class="btn btn-sm btn-outline-primary" aria-label="Move ${r.title} earlier" ${index?'':'disabled'}>↑</button>
    <button data-step="1" class="btn btn-sm btn-outline-primary" aria-label="Move ${r.title} later" ${index<count-1?'':'disabled'}>↓</button>
    ${select('width','Width',widths)}
    ${r.render==='metrics'?'':select('height','Height',Object.entries(heights))}
    ${r.types?select('type','Chart',r.types.map(t=>[t,chartTypes[t]])):''}
  </div>`;
}

export function dashboard(ctx,preview=false){
  const available=reports.filter(r=>!r.available||r.available(ctx.stats));
  const view=$('view'),editable=ctx.layout.editable&&!preview;
  const wide=ctx.stats.talks.length<=1||ctx.stats.groups.length<=1;
  view.innerHTML='<div id="reportList" class="panel p-2 mb-2" hidden></div><div id="board"></div>';
  const list=$('reportList'),board=$('board');
  if(!preview&&ctx.csv){
    $('actions').insertAdjacentHTML('afterbegin',btn('quick','Download Radio Summary','primary'));
    $('quick').onclick=ctx.quick;
  }
  if(editable){
    $('actions').insertAdjacentHTML('afterbegin',btn('reports','Reports')+btn('customise','Customise'));
    $('reports').setAttribute('aria-controls','reportList');
    $('reports').onclick=()=>{
      list.hidden=!list.hidden;
      $('reports').setAttribute('aria-expanded',String(!list.hidden));
      if(!list.hidden)view.scrollTop=0;
    };
    $('customise').onclick=()=>{ctx.editing=!ctx.editing;draw();};
    list.innerHTML=available.map(r=>`<label class="m-2"><input type="checkbox" class="form-check-input me-1" value="${r.id}">${r.title}</label>`).join('')+
      btn('showAll','Show All')+' '+btn('restoreLayout','Reset Layout');
    list.onchange=e=>{ctx.layout.cards[e.target.value].hidden=!e.target.checked;save();};
    $('showAll').onclick=()=>{for(const r of available)ctx.layout.cards[r.id].hidden=false;save();};
    $('restoreLayout').onclick=()=>{ctx.layout=ctx.resetLayout();save();};
  }
  function save(){ctx.remember();draw();}
  function reorder(source,target){
    ctx.layout.order=move(ctx.layout.order,source,target);
    save();
    $(source+'Chart').closest('section').focus();
  }
  function draw(){
    destroyCharts();
    ctx.print.clear();
    const {cards,order}=ctx.layout;
    const visible=order.map(id=>available.find(r=>r.id===id)).filter(r=>r&&!cards[r.id].hidden);
    if(editable){
      $('reports').textContent=`Reports (${visible.length}/${available.length})`;
      if(!visible.length)list.hidden=false;
      $('reports').setAttribute('aria-expanded',String(!list.hidden));
      $('customise').textContent=ctx.editing?'Done':'Customise';
      $('customise').classList.toggle('active',!!ctx.editing);
      for(const input of list.querySelectorAll('input'))input.checked=!cards[input.value].hidden;
    }
    board.className='dashboard-grid'+(wide?' wide-radio':'');
    board.innerHTML=visible.map((r,i)=>{
      const card=cards[r.id],width=wide&&r.id==='radio'&&card.width===4?12:card.width;
      return `<section tabindex="-1" class="panel chart-card" data-card="${r.id}" data-height="${card.height}" style="--span:${width}">
        <div class="tools"><h2 class="me-auto">${r.title}</h2>${r.id==='hour'?hourly(ctx):''}
        ${r.id==='day'?`<select id="dayMode" aria-label="Calls by Day measure" class="form-select form-select-sm" ${preview?'disabled':''}>${options(Object.entries(dayModes),ctx.dayMode)}</select>`:''}
        ${editable?`<button class="btn-close" title="Hide ${r.title}" aria-label="Hide ${r.title}" data-hide></button>`:''}</div>
        ${editable&&ctx.editing?editor(r,card,i,visible.length):''}
        <div id="${r.id}Chart" class="chart-body">${r.render==='metrics'?overview(ctx):r.render?`<div id="${r.render}"></div>`:''}</div></section>`;
    }).join('')||'<p class="hint">No visible reports.</p>';
    for(const [i,r] of visible.entries()){
      const host=$(r.id+'Chart'),panel=host.closest('section'),card=cards[r.id];
      if(r.types)chart(host,r,ctx,card);
      else if(r.render!=='metrics')details(ctx,r.render);
      const selector=r.id==='hour'?'hourTalk':r.id==='day'?'dayMode':null;
      if(selector)$(selector).onchange=e=>{
        ctx[selector]=e.target.value;chart(host,r,ctx,card);ctx.remember();
      };
      if(!editable)continue;
      panel.querySelector('[data-hide]').onclick=()=>{card.hidden=true;save();$('reports').focus();};
      if(!ctx.editing)continue;
      for(const select of panel.querySelectorAll('[data-setting]'))select.onchange=()=>{
        const key=select.dataset.setting;
        card[key]=key==='width'?Number(select.value):select.value;
        save();
        $(r.id+'Chart').closest('section').querySelector(`[data-setting="${key}"]`).focus();
      };
      for(const button of panel.querySelectorAll('[data-step]'))button.onclick=()=>reorder(r.id,visible[i+Number(button.dataset.step)].id);
      panel.ondragstart=e=>e.dataTransfer.setData('application/x-history-card',r.id);
      panel.ondragover=e=>{
        if(!e.dataTransfer.types.includes('application/x-history-card'))return;
        e.preventDefault();panel.classList.add('drop-target');
      };
      panel.ondragleave=()=>panel.classList.remove('drop-target');
      panel.ondrop=e=>{
        e.preventDefault();
        const source=e.dataTransfer.getData('application/x-history-card');
        if(visible.some(v=>v.id===source))reorder(source,r.id);
      };
    }
    board.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>ctx.go(b.dataset.go));
  }
  draw();
}
