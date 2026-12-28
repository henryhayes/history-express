import {esc,$,fmt,iso,btn} from './common.js';
import {table,col} from './table.js';
import {duration,dateText,pad} from '../core/dates.js';
import {groupName,numeric} from '../core/directory.js';

function bars(title,pairs){
  const max=pairs.reduce((n,[,v])=>Math.max(n,v),0);
  return `<article class="panel p-3"><h2>${title}</h2><div class="bars">${max?pairs.map(([k,v])=>
    `<div class="bar"><span title="${esc(k)}">${esc(k)}</span><i style="width:${44*v/max}%"></i><b>${fmt(v)}</b></div>`).join(''):'No calls in this period.'}</div></article>`;
}
const link=s=>`<button class="link" data-action="open">${esc(s)}</button>`;
export function dashboard(ctx){
  const {total:t,groups,talks,radios,hours,days}=ctx.stats;
  const top=[...radios.values()].filter(r=>r.calls).sort((a,b)=>b.calls-a.calls).slice(0,ctx.top);
  const metrics=[
    ['Active radios',fmt(t.radios.size),ctx.scope.talk?'Observed on this talkgroup':fmt(radios.size)+' registered radios in scope','radios'],
    ['Voice calls',fmt(t.calls),fmt(t.recorded)+' with recording references','voice'],
    ['Measured airtime',duration(t.seconds),fmt(t.measured)+' calls with duration','voice'],
    ['Talkgroups used',fmt(t.talks.size),fmt(t.events)+' events in total','all']
  ];
  $('view').innerHTML=`<div class="metrics">${metrics.map(([label,value,hint,route])=>`<button class="panel" data-go="${route}">${label} ↗<strong>${value}</strong>${hint}</button>`).join('')}</div>
    <div class="charts">${bars('Busiest radios · calls',top.map(r=>[r.device.name,r.calls]))}
    ${bars('Calls by day',[...days].sort(([a],[b])=>b.localeCompare(a)))}
    ${bars('Calls by hour',Array.from({length:24},(_,i)=>{const h=pad(i)+':00';return [h,hours.get(h)||0];}))}</div>
    <div id="talkgroups"></div><div id="groups"></div>`;
  $('view').querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>ctx.go(b.dataset.go));
  const metricsCols=[col('Active radios',r=>r.radios.size),col('Events',r=>r.events),col('Calls',r=>r.calls),
    col('Airtime (s)',r=>+r.seconds.toFixed(2),r=>duration(r.seconds)),col('Recordings',r=>r.recorded),
    col('Last activity',r=>r.last,r=>dateText(r.last),{csv:r=>iso(r.last)})];
  table(ctx,'talkgroups','Talkgroups',[col('Talkgroup',r=>r.device.name,r=>link(r.device.name)),col('ID',r=>numeric(r.device)),
    col('Talkgroup group',r=>groupName(r.device)),...metricsCols],talks,{sort:5,desc:true},(_,r)=>ctx.go('all',{talk:r.device.ident_uri}));
  table(ctx,'groups','Device groups',[col('Device Group',r=>r.group||'Ungrouped',r=>link(r.group||'Ungrouped')),
    col(ctx.scope.talk?'Participants':'Registered radios',r=>r.size),col('Talkgroups used',r=>r.talks.size),...metricsCols],
    groups,{sort:5,desc:true},(_,r)=>ctx.go('all',{group:r.group}));
  if(ctx.csv){
    $('actions').insertAdjacentHTML('afterbegin',btn('quick','Download radio summary','primary'));
    $('quick').onclick=ctx.quick;
  }
}
