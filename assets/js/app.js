import {configure,$,options,btn,esc,fmt} from './ui/common.js';
import {login,logout,request,list,SessionExpired,propagate} from './services/gateway.js';
import {history,retained} from './services/history.js';
import {signalReport} from './services/signal.js';
import {directory,numeric} from './core/directory.js';
import {range,dateText,preset} from './core/dates.js';
import {analyse,summary} from './core/stats.js';
import {dashboard} from './ui/dashboard.js';
import {radios,radioColumns} from './ui/radios.js';
import {report,measurements} from './ui/report.js';
import {exportTable} from './ui/table.js';

const pages={dashboard:'Dashboard',report:'Activity Report',radios:'Radio Summary'};
const periods=[['1','Today'],['yesterday','Yesterday'],['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days'],['week','This week'],['lastweek','Last week'],['month','This month'],['lastmonth','Last month'],['custom','Custom dates']];
let cfg,ctx,job;
const sessionKey='history-express.views';
function remember(){
  if(!ctx)return;
  const {user,scope,tables,radioFilters,reportFilters}=ctx;
  try{
    sessionStorage.setItem(sessionKey,JSON.stringify({login:user.login,scope,tables,radioFilters,reportFilters}));
  }catch{/* Storage is optional on kiosk browsers. */}
}
function restore(){
  try{
    const saved=JSON.parse(sessionStorage.getItem(sessionKey));
    if(saved?.login!==ctx.user.login)return;
    const s=saved.scope;
    if(!periods.some(([k])=>k===s.period))return;
    if(s.period!=='custom')Object.assign(s,preset(s.period));
    range(s);
    ctx.scope=s;
    ctx.tables=saved.tables;
    ctx.reportFilters=saved.reportFilters;
    ctx.radioFilters={...saved.radioFilters,days:Math.max(1,+saved.radioFilters.days||1)};
  }catch{/* Fall back to the configured defaults. */}
}
window.addEventListener('pagehide',remember);
const form=$('scope'),fields=form.elements;
const values=()=>Object.fromEntries(new FormData(form));
const page=()=>Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'dashboard';
function alertUser(text){
  $('alert').innerHTML=text?`<div class="alert alert-warning">${esc(text)}</div>`:'';
}
function clearResults(){
  $('audio')?.pause();
  $('detail').close();
  for(const id of ['view','actions','content','warnings','caption','snapshot'])$(id).replaceChildren();
  ctx?.print.clear();
}
function signedOut(reason){
  job?.abort();job=null;
  try{sessionStorage.removeItem(sessionKey);}catch{}
  clearResults();ctx=null;
  $('user').textContent='';
  $('scope').reset();
  fields.group.replaceChildren();fields.talk.replaceChildren();
  for(const id of ['workspace','controls','nav','loading'])$(id).hidden=true;
  $('login').hidden=false;
  $('signIn').reset();
  alertUser(reason);
}
function defaults(){
  const configured=cfg[page()+'.preference.period'];
  const period=periods.some(([k])=>k===configured&&k!=='custom')?configured:'7';
  return {period,group:'*',talk:'',...preset(period)};
}
function resetLocal(){
  ctx.radioFilters={q:'',mode:'',days:Math.max(1,+cfg['radios.preference.inactive.days']||30)};
  ctx.reportFilters={q:'',type:'',radio:'',recorded:false,next:cfg['report.preference.recording.playback']==='on'};
  for(const state of Object.values(ctx.tables))state.page=0;
}
function showScope(){
  const {dir,scope:s}=ctx;
  fields.period.innerHTML=options(periods,s.period);
  fields.group.innerHTML=options([['*','All device groups'],...dir.groups.map(g=>[g,g||'Ungrouped'])],s.group);
  fields.talk.innerHTML=options([['','All talkgroups'],...dir.talks.map(d=>[d.ident_uri,d.name+' · '+numeric(d)])],s.talk);
  for(const key of ['from','to','after','before'])fields[key].value=s[key];
  if(fields.group.selectedIndex<0||fields.talk.selectedIndex<0)throw Error('The selected group is no longer available. Choose another scope.');
}
function warnings(items){
  $('warnings').innerHTML=items.length?`<p class="hint">${items.map(esc).join(' ')}</p>`:'';
}
async function run(task){
  job?.abort();
  const controller=job=new AbortController(),signal=controller.signal;
  alertUser('');
  $('loading').hidden=false;$('progress').textContent='Reading Gateway data…';
  $('cancel').hidden=!ctx;
  $('actions').inert=$('view').inert=true;
  function progress(name,n,total){
    if(!signal.aborted)$('progress').textContent=name+' · '+fmt(n)+(total?' / '+fmt(total):'');
  }
  try{await task(signal,progress);}
  catch(e){
    if(signal.aborted)return;
    if(e instanceof SessionExpired||!ctx)signedOut(e.message);
    else alertUser(e.message);
  }finally{
    if(controller===job){
      $('loading').hidden=true;
      $('actions').inert=$('view').inert=false;
      job=null;
    }
  }
}
async function devices(signal){
  const user=await (await request('me',{signal})).json();
  if(!user?.login)throw new SessionExpired('Sign in with your Gateway account.');
  if(user.groups!=null&&!Array.isArray(user.groups))throw Error('Unexpected Gateway group format.');
  const dir=directory(await list('device',signal),user);
  if(!user.groups?.length||user.roles?.includes('admin')){
    try{
      const extra=await list('groups',signal);
      dir.groups=[...new Set([...dir.groups,...extra.filter(g=>typeof g==='string'&&g)])];
    }catch(e){propagate(e);}
  }
  signal.throwIfAborted();
  return {dir,user};
}
async function getSummary(signal,progress){
  const c=ctx;
  if(!c.retained){
    const result=await retained(c.dir,c.at,signal,progress);
    signal.throwIfAborted();
    c.retained=result;
  }
  warnings([...c.data.warnings,...c.retained.warnings]);
  return summary(c.dir,c.stats,c.retained.events,c.scope,c.at);
}
function setup(data){
  ctx={...data,scope:defaults(),tables:{},print:new Map(),cache:new Map(),
    csv:cfg['export.csv']!=='off',top:Math.min(100,Math.max(1,+cfg['dashboard.preference.top']||10)),
    filename:id=>[id,ctx.scope.from,ctx.scope.to,ctx.scope.group==='*'?'all':ctx.scope.group||'ungrouped',ctx.scope.talk||'all'].join('-').replace(/[^\w.-]/g,'_'),
    quick:()=>run(async(s,p)=>{
      const rows=await getSummary(s,p);
      s.throwIfAborted();
      exportTable(ctx.filename('radios'),radioColumns,rows);
    }),
    signal:rows=>run(async(s,p)=>{
      const result=await signalReport(rows,s,p,ctx.cache);
      s.throwIfAborted();
      measurements(ctx,rows,result);
    }),
    go:(type,scope={},radio='')=>{
      Object.assign(ctx.scope,scope);
      resetLocal();
      if(type==='radios')ctx.radioFilters.mode='period';
      else Object.assign(ctx.reportFilters,{type:type==='all'?'':type,radio});
      location.hash=type==='radios'?'radios':'report';
    }};
  resetLocal();restore();
  $('login').hidden=true;
  for(const id of ['workspace','controls','nav'])$(id).hidden=false;
  $('user').textContent=data.user.name||data.user.login;
}
async function render(signal,progress,refresh=false){
  clearResults();
  const route=page();
  $('title').textContent=pages[route];
  for(const a of $('nav').children){
    const active=a.hash==='#'+route;
    a.classList.toggle('active',active);
    if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  const c=ctx,s=c.scope;
  if(refresh){
    const data=await devices(signal);
    signal.throwIfAborted();
    if(c.user.login!==data.user.login)throw new SessionExpired('Gateway account changed. Sign in again.');
    Object.assign(c,data,{data:null,retained:null});
    c.cache.clear();
    if(s.period!=='custom')Object.assign(s,preset(s.period));
  }
  showScope();
  const key=[s.from,s.to,s.after,s.before].join('|');
  if(!c.data||c.key!==key){
    const at=Date.now(),bounds=range(s,at);
    const data=await history(c.dir,bounds,signal,progress);
    signal.throwIfAborted();
    Object.assign(c,{at,key,data,retained:null});
  }
  c.stats=analyse(c.dir,c.data.events,s);
  if(!c.stats.radios.has(c.dir.byUri.get(c.reportFilters.radio)?.id)&&!s.talk)c.reportFilters.radio='';
  c.size=[25,50,100,250].includes(+cfg[route+'.preference.rows'])?+cfg[route+'.preference.rows']:100;
  $('snapshot').textContent='Snapshot · '+dateText(c.at)+' · Local time';
  $('caption').textContent=[s.from+' '+s.after+' – '+s.to+' '+s.before,fields.group.selectedOptions[0].text,fields.talk.selectedOptions[0].text,'Current names and groups',s.talk?'Only events with this destination':''].filter(Boolean).join('  ·  ');
  warnings(c.data.warnings);
  $('actions').innerHTML=btn('refresh','Refresh')+btn('print','Print / PDF');
  $('refresh').onclick=()=>openPage(true);
  $('print').onclick=()=>window.print();
  if(route==='dashboard')dashboard(c);
  if(route==='report')report(c);
  if(route==='radios'){
    const rows=await getSummary(signal,progress);
    signal.throwIfAborted();radios(c,rows);
  }
}
function openPage(refresh=false){return run((s,p)=>render(s,p,refresh));}
function start(credentials){
  return run(async(s,p)=>{
    if(credentials)await login(credentials.login,credentials.password);
    const data=await devices(s);
    s.throwIfAborted();setup(data);
    await render(s,p);
  });
}
$('signIn').onsubmit=e=>{
  e.preventDefault();
  const credentials=Object.fromEntries(new FormData(e.target));
  e.target.reset();start(credentials);
};
$('logout').onclick=async()=>{
  signedOut('');
  try{await logout();}catch{alertUser('Gateway sign out could not be confirmed. Close this browser session.');}
};
$('cancel').onclick=()=>{
  job?.abort();$('loading').hidden=true;alertUser('Cancelled. Apply the filters to run the report again.');
};
form.onchange=e=>{
  if(e.target===fields.period&&fields.period.value!=='custom'){
    for(const [k,v] of Object.entries(preset(fields.period.value)))fields[k].value=v;
  }else if(['date','time'].includes(e.target.type))fields.period.value='custom';
  job?.abort();clearResults();alertUser('Apply the filters to update the report.');
};
form.onsubmit=e=>{
  e.preventDefault();
  const s=values();
  try{range(s);}catch(e){alertUser(e.message);return;}
  if(s.talk!==ctx.scope.talk||s.group!==ctx.scope.group)resetLocal();
  for(const state of Object.values(ctx.tables))state.page=0;
  ctx.scope=s;openPage();
};
$('reset').onclick=()=>{ctx.scope=defaults();resetLocal();openPage();};
window.onhashchange=()=>{if(ctx){window.scrollTo(0,0);openPage();}};
window.onbeforeprint=()=>ctx?.print.forEach(draw=>draw(true));
window.onafterprint=()=>ctx?.print.forEach(draw=>draw());
$('theme').onclick=()=>{
  const root=document.documentElement;
  root.dataset.bsTheme=root.dataset.bsTheme==='dark'?'light':'dark';
};
$('kiosk').onclick=async()=>{
  const on=document.body.classList.toggle('kiosk');
  $('filters').open=!on;
  if(on)await document.documentElement.requestFullscreen?.().catch(()=>{});
  else if(document.fullscreenElement)await document.exitFullscreen();
};
document.onfullscreenchange=()=>{if(!document.fullscreenElement)document.body.classList.remove('kiosk');};
configure().then(config=>{
  cfg=config;
  document.documentElement.dataset.bsTheme=cfg['display.theme']==='dark'?'dark':'light';
  if(cfg['app.kiosk']==='on'){document.body.classList.add('kiosk');$('filters').open=false;}
  if(!Object.hasOwn(pages,location.hash.slice(1)))window.history.replaceState(null,'','#'+(Object.hasOwn(pages,cfg['app.landing'])?cfg['app.landing']:'dashboard'));
  start();
}).catch(e=>{$('loading').hidden=true;alertUser(e.message);});
