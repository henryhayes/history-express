import {configure,$,options,btn,esc,fmt} from './ui/common.js';
import {login,logout,currentUser,list,SessionExpired,GatewayUnavailable,propagate} from './services/gateway.js';
import {loadPeriod,loadSummary} from './services/reports.js';
import {bindHistory,clearHistory,identity} from './services/history-cache.js';
import {signalReport} from './services/signal.js';
import {directory,numeric,talksInGroup} from './core/directory.js';
import {range,dateText,preset as periodDates,calendar} from './core/dates.js';
import {accumulator,analyse,summary} from './core/stats.js';
import {dashboard} from './ui/dashboard.js';
import {dayModes,layout} from './core/dashboard.js';
import {destroyCharts} from './ui/charts.js';
import {radios,radioColumns} from './ui/radios.js';
import {report,measurements} from './ui/report.js';
import {exportTable} from './ui/table.js';

const pages={dashboard:'Dashboard',report:'Activity Report',radios:'Radio Summary'};
const periods=[['1','Today'],['yesterday','Yesterday'],['7','Last 7 Days'],['30','Last 30 Days'],['90','Last 90 Days'],['week','This Week'],['lastweek','Last Week'],['month','This Month'],['lastmonth','Last Month'],['custom','Custom Dates']];
let cfg,ctx,job,timer;
const preset=period=>periodDates(period,new Date(),calendar(cfg));
function schedule(){
  clearTimeout(timer);
  if(!ctx?.auto||document.hidden||job)return;
  timer=setTimeout(()=>{
    if(!ctx||job||document.hidden)return;
    const now=Date.now();
    const live=!['yesterday','lastweek','lastmonth'].includes(ctx.scope.period)
      &&(ctx.scope.period!=='custom'||range(ctx.scope,now).end>now);
    const busy=ctx.editing||$('detail').open||$('player')?.hidden===false||$('signalResult')?.children.length
      ||document.querySelector('#workspace :is(input,select):focus,.dropdown-menu.show');
    if(!live||busy||!$('view').children.length)return schedule();
    const scroll=$('view').scrollTop;
    openPage(true).then(()=>{if(!job)$('view').scrollTop=scroll;});
  },ctx.interval*1000);
}
$('autoRefresh').onchange=e=>{ctx.auto=e.target.checked;remember();schedule();};
const accessKey=user=>JSON.stringify([user.login,[...(user.roles||[])].sort(),[...(user.groups||[])].sort()]);
document.addEventListener('visibilitychange',async()=>{
  schedule();
  if(document.hidden||!ctx||job)return;
  // A different Gateway app may have ended or changed the shared session.
  const c=ctx,check=c.check=new AbortController();
  try{
    const user=await currentUser(check.signal);
    if(ctx!==c||job||c.check!==check)return;
    if(accessKey(user)!==accessKey(c.user))openPage();
  }catch(error){
    if(ctx!==c||job||c.check!==check)return;
    if(error instanceof SessionExpired)signedOut('Your session has ended. Sign in again to continue.');
    else signedOut('Could not verify your Gateway session.',true);
  }
});
const sessionKey='history-express.views';
function remember(){
  if(!ctx)return;
  const {user,scope,tables,radioFilters,reportFilters}=ctx;
  try{
    sessionStorage.setItem(sessionKey,JSON.stringify({login:user.login,scope,tables,radioFilters,reportFilters,
      layout:ctx.layout,hourTalk:ctx.hourTalk,dayMode:ctx.dayMode,auto:ctx.auto,filtersOpen:$('filters').open}));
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
    ctx.layout=layout(cfg,saved.layout);
    ctx.hourTalk=saved.hourTalk||'';
    if(Object.hasOwn(dayModes,saved.dayMode))ctx.dayMode=saved.dayMode;
    ctx.auto=ctx.interval>0&&saved.auto!==false;
    if(typeof saved.filtersOpen==='boolean')$('filters').open=saved.filtersOpen;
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
function clearResults(pending=false){
  $('loading').classList.remove('preview');
  destroyCharts();
  if(ctx)ctx.editing=false;
  $('coverage').hidden=$('incomplete').hidden=true;
  $('audio')?.pause();
  $('detail').close();
  for(const id of ['view','pageFilters','playback','content','warnings','caption'])$(id).replaceChildren();
  if(pending){
    for(const button of $('actions').querySelectorAll('button'))button.disabled=true;
    $('caption').textContent='Apply the filters to update this report.';
  }else{
    $('actions').replaceChildren();
    $('snapshot').replaceChildren();
  }
  ctx?.print.clear();
}
function signedOut(reason='',unavailable=false){
  ctx?.check?.abort();
  document.querySelector('main').append($('loading'));
  clearTimeout(timer);
  job?.abort();job=null;
  if(unavailable)remember();
  else try{sessionStorage.removeItem(sessionKey);}catch{}
  clearResults();ctx=null;
  $('user').textContent='';
  $('scope').reset();
  fields.group.replaceChildren();fields.talk.replaceChildren();
  for(const id of ['workspace','controls','nav','loading'])$(id).hidden=true;
  $('login').hidden=false;
  $('signIn').reset();
  $('loginLogo').src=$('logo').src;
  $('accessTitle').textContent=unavailable?'Gateway Unavailable':$('name').textContent;
  $('accessNote').textContent=unavailable?'Check your connection and try again.':'Sign in...';
  $('signIn').hidden=unavailable;
  $('retry').hidden=!unavailable;
  $('loginError').textContent=reason;
  $('loginError').hidden=!reason;
  alertUser('');
  (unavailable?$('retry'):$('signIn').elements.login).focus();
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
function showTalks(selected){
  const talks=talksInGroup(ctx.dir,fields.group.value);
  const valid=!selected||talks.some(d=>d.ident_uri===selected);
  fields.talk.innerHTML=options([['',talks.length?'All Talkgroups':'No Assigned Talkgroups'],...talks.map(d=>[d.ident_uri,d.name+' · '+numeric(d)])],valid?selected:'');
  return valid;
}
function showScope(){
  const {dir,scope:s}=ctx;
  fields.period.innerHTML=options(periods,s.period);
  fields.group.innerHTML=options([['*','All Device Groups'],...dir.groups.map(g=>[g,g||'Ungrouped'])],s.group);
  const valid=showTalks(s.talk);
  for(const key of ['from','to','after','before'])fields[key].value=s[key];
  if(fields.group.selectedIndex<0||!valid){
    $('filters').open=true;
    throw Error('The selected group or talkgroup is no longer available. Check the filters and select Apply.');
  }
}
function warnings(items){
  $('warnings').innerHTML=items.length?`<p class="hint">${items.map(esc).join(' ')}</p>`:'';
}
async function run(task){
  if(ctx?.check){ctx.check.abort();ctx.check=null;}
  clearTimeout(timer);
  job?.abort();
  const controller=job=new AbortController(),signal=controller.signal;
  alertUser('');
  $('loading').hidden=false;$('progress').textContent='Reading Gateway data…';
  $('coverage').hidden=true;
  const started=performance.now();
  const clock=setInterval(()=>{
    const seconds=Math.floor((performance.now()-started)/1000);
    $('elapsed').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  },1000);
  $('elapsed').textContent='0:00';
  $('processing').textContent='';
  $('cancel').hidden=!ctx;
  $('actions').inert=$('pageFilters').inert=$('view').inert=true;
  function progress(name,n,total){
    if(!signal.aborted)$('progress').textContent=name+' · '+fmt(n)+(total?' / '+fmt(total):'');
  }
  progress.window=(start,end)=>{
    if(!signal.aborted)$('processing').textContent='Reading '+dateText(start)+' – '+dateText(end-1);
  };
  try{await task(signal,progress);}
  catch(e){
    if(signal.aborted)return;
    if(e instanceof SessionExpired)signedOut(ctx?'Your session has ended. Sign in again to continue.':e.message);
    else if(!ctx||e instanceof GatewayUnavailable)signedOut(e.message,true);
    else alertUser(e.message);
  }finally{
    clearInterval(clock);
    if(controller===job){
      if($('loading').classList.contains('preview')){
        destroyCharts();
        $('incomplete').hidden=true;
        $('snapshot').textContent='';
        $('view').replaceChildren();
        $('loading').classList.remove('preview');
      }
      $('loading').hidden=true;
      $('actions').inert=$('pageFilters').inert=$('view').inert=false;
      job=null;
      schedule();
    }
  }
}
async function devices(signal){
  const user=await currentUser(signal);
  if(user.groups!=null&&!Array.isArray(user.groups))throw Error('Unexpected Gateway group format.');
  const dir=directory(await list('device',signal),user);
  if(!user.groups?.length||user.roles?.includes('admin')){
    try{
      const extra=await list('groups',signal);
      dir.groups=[...new Set([...dir.groups,...extra.filter(g=>typeof g==='string'&&g)])];
    }catch(e){propagate(e);}
  }
  signal.throwIfAborted();
  const store=await bindHistory(cfg,{dir,user},signal);
  signal.throwIfAborted();
  return {dir,user,store,binding:store?.owner||identity('',user,dir)};
}
async function getSummary(signal,progress){
  const c=ctx;
  if(!c.retained){
    const result=await loadSummary(c.dir,c.at,signal,progress,c.store,c.data.complete?{...c.bounds,events:c.data.events}:null);
    signal.throwIfAborted();
    c.retained=result;
  }
  warnings([...c.data.warnings,...c.retained.warnings]);
  return summary(c.dir,c.stats,c.retained.events,c.scope,c.at);
}
function setup(data){
  const seconds=Number(cfg['app.refresh.seconds']);
  const interval=Number.isInteger(seconds)&&seconds>=0&&seconds<=2147483?seconds:600;
  ctx={...data,scope:defaults(),tables:{},print:new Map(),cache:new Map(),
    interval,auto:interval>0,layout:layout(cfg),resetLayout:()=>layout(cfg),hourTalk:'',dayMode:'average',remember,calendar:calendar(cfg),
    csv:cfg['export.csv']!=='off',top:Math.min(100,Math.max(1,+cfg['dashboard.preference.top']||10)),
    filename:id=>[id,ctx.scope.from,ctx.scope.to,ctx.scope.group==='*'?'all':ctx.scope.group||'ungrouped',ctx.scope.talk||'all'].join('-').replace(/[^\w.-]/g,'_'),
    quick:()=>run(async(s,p)=>{
      const rows=await getSummary(s,p);
      s.throwIfAborted();
      if(!ctx.retained.complete)throw Error('Radio summary incomplete. Refresh before downloading.');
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
  $('filters').open=!document.body.classList.contains('kiosk');
  resetLocal();restore();
  $('autoControl').hidden=!interval;
  $('autoControl').title='Refresh every '+interval+' seconds';
  $('autoRefresh').checked=ctx.auto;
  $('login').hidden=true;
  for(const id of ['workspace','controls','nav'])$(id).hidden=false;
  $('results').append($('loading'));
  $('cancel').hidden=false;
  $('user').textContent=data.user.name||data.user.login;
}
async function render(signal,progress,refresh=false,initial=false){
  clearResults();
  const route=page();
  $('title').textContent=pages[route];
  for(const a of $('nav').children){
    const active=a.hash==='#'+route;
    a.classList.toggle('active',active);
    if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  const c=ctx,s=c.scope;
  if(!initial){
    const data=await devices(signal);
    signal.throwIfAborted();
    if(c.user.login!==data.user.login)throw new SessionExpired('Gateway account changed. Sign in again.');
    if(refresh||c.binding!==data.binding||c.data?.complete===false){
      Object.assign(c,data,{data:null,retained:null,stats:null});
      c.cache.clear();
    }else{
      c.store=data.store;
      // Keep references held by the current report, but reflect new names.
      for(const d of data.dir.byId.values())c.dir.byId.get(+d.id).name=d.name;
    }
    if(refresh&&s.period!=='custom')Object.assign(s,preset(s.period));
  }
  showScope();
  const key=[s.from,s.to,s.after,s.before].join('|');
  if(!c.data||c.key!==key){
    const at=Date.now(),bounds=range(s,at);
    let lastDraw=-Infinity;
    const partial=route==='dashboard'?accumulator(c.dir,s,c.calendar):null;
    const preview=(rows,state)=>{
      if(!state.complete||state.processed===state.total)return;
      const percent=Math.floor(state.processed/state.total*100);
      $('coverage').hidden=false;
      $('percent').textContent=percent+'%';
      $('periodProgress').textContent='Covered from '+dateText(state.start);
      $('progressFill').style.width=percent+'%';
      $('progressFill').parentElement.setAttribute('aria-valuenow',percent);
      $('cachedCount').textContent=fmt(state.cached);
      $('fetchedCount').textContent=fmt(state.loaded);
      if(route!=='dashboard')return;
      for(const row of rows)partial.add(row);
      if(performance.now()-lastDraw<1000)return;
      $('loading').classList.add('preview');
      $('snapshot').textContent='Provisional · Loading older activity…';
      $('incomplete').hidden=false;
      dashboard({...c,bounds:{start:state.start,end:bounds.end},csv:false,print:new Map(),tables:{},stats:partial.stats},true);
      lastDraw=performance.now();
    };
    const data=await loadPeriod(c.dir,bounds,at,signal,progress,c.store,preview);
    signal.throwIfAborted();
    $('loading').classList.remove('preview');
    $('coverage').hidden=true;
    $('incomplete').hidden=data.complete;
    Object.assign(c,{at,key,data,bounds,retained:null,stats:null});
  }
  const statsKey=JSON.stringify([key,s.group,s.talk]);
  if(!c.stats||c.statsKey!==statsKey){
    c.stats=analyse(c.dir,c.data.events,s,c.calendar);
    c.statsKey=statsKey;
  }
  c.csv=cfg['export.csv']!=='off'&&c.data.complete;
  if(!c.stats.radios.has(c.dir.byUri.get(c.reportFilters.radio)?.id)&&!s.talk)c.reportFilters.radio='';
  c.size=[25,50,100,250].includes(+cfg[route+'.preference.rows'])?+cfg[route+'.preference.rows']:100;
  $('snapshot').textContent='Snapshot · '+dateText(c.at)+' · Local time';
  $('caption').textContent=[s.from+' '+s.after+' – '+s.to+' '+s.before,fields.group.selectedOptions[0].text,fields.talk.selectedOptions[0].text,'Current names and groups',s.talk?'Only events with this destination':''].filter(Boolean).join('  ·  ');
  warnings(c.data.warnings);
  $('actions').innerHTML=btn('refresh','Refresh')+btn('print','Print / PDF');
  $('refresh').onclick=()=>openPage(true);
  $('print').onclick=()=>window.print();
  $('print').disabled=!c.data.complete;
  if(route==='dashboard')dashboard(c);
  if(route==='report')report(c);
  if(route==='radios'){
    let finish;
    if(!c.retained){
      finish=radios({...c,csv:false,provisional:true},summary(c.dir,c.stats,[],s,c.at));
      $('loading').hidden=$('print').disabled=true;
      $('pageFilters').inert=$('view').inert=false;
      $('summaryCancel').onclick=()=>$('cancel').click();
      const label=$('summaryProgress');
      progress=(name,n)=>{label.textContent=name+' · '+fmt(n);};
      signal.addEventListener('abort',()=>{
        label.parentElement.textContent='Earlier history check cancelled. Results are provisional.';
      },{once:true});
    }
    const rows=await getSummary(signal,progress);
    signal.throwIfAborted();
    $('print').disabled=!c.data.complete;
    if(!c.retained.complete){c.csv=false;$('print').disabled=true;}
    if(finish)finish(rows,c.csv);
    else radios(c,rows);
  }
}
function openPage(refresh=false){return run((s,p)=>render(s,p,refresh));}
function start(credentials){
  return run(async(s,p)=>{
    $('loginError').hidden=true;
    $('progress').textContent=credentials?'Signing in…':'Checking Gateway session…';
    if(credentials){
      await login(credentials.login,credentials.password,s);
      credentials.password='';
    }
    let data;
    try{data=await devices(s);}
    catch(e){
      if(s.aborted)return;
      if(e instanceof SessionExpired){
        signedOut(credentials?'The Gateway did not establish a session. Check your username and password.':'');
        return;
      }
      throw e;
    }
    s.throwIfAborted();setup(data);
    await render(s,p,false,true);
  });
}
$('signIn').onsubmit=e=>{
  e.preventDefault();
  if(job)return;
  const credentials=Object.fromEntries(new FormData(e.target));
  e.target.reset();start(credentials);
};
$('retry').onclick=()=>start();
$('logout').onclick=async()=>{
  signedOut('');
  $('signIn').inert=true;
  try{await logout();}catch(e){
    if(!(e instanceof SessionExpired))signedOut('Gateway sign out could not be confirmed. Close this browser session.');
  }finally{$('signIn').inert=false;}
};
$('cancel').onclick=()=>{
  job?.abort();$('loading').hidden=true;alertUser('Cancelled. Apply the filters to run the report again.');
};
$('clearCache').onclick=async()=>{
  if(!ctx||!confirm('Clear saved history for this account on this browser? The next report will download it again.'))return;
  const c=ctx;
  job?.abort();
  clearResults();
  c.data=c.stats=c.retained=null;
  c.cache.clear();
  try{
    await clearHistory(c.user.login);
    if(ctx===c)alertUser('History cache cleared. Apply the filters to reload.');
  }catch{alertUser('Could not clear browser storage.');}
};
form.onchange=e=>{
  const cleared=e.target===fields.group&&!showTalks(fields.talk.value);
  if(e.target===fields.period&&fields.period.value!=='custom'){
    for(const [k,v] of Object.entries(preset(fields.period.value)))fields[k].value=v;
  }else if(['date','time'].includes(e.target.type))fields.period.value='custom';
  job?.abort();clearResults(true);
  alertUser(cleared?'The previous talkgroup belongs to another group. Select a talkgroup or apply the new group filter.':'');
};
form.onsubmit=e=>{
  e.preventDefault();
  const s=values();
  try{range(s);}catch(e){alertUser(e.message);return;}
  if(s.talk!==ctx.scope.talk||s.group!==ctx.scope.group)resetLocal();
  for(const state of Object.values(ctx.tables))state.page=0;
  ctx.scope=s;openPage();
};
$('resetFilters').onclick=()=>{ctx.scope=defaults();resetLocal();openPage();};
window.onhashchange=()=>{if(ctx){$('reportControls').scrollTop=$('view').scrollTop=0;openPage();}};
window.onbeforeprint=()=>ctx?.print.forEach(draw=>draw(true));
window.onafterprint=()=>ctx?.print.forEach(draw=>draw());
$('theme').onclick=()=>{
  const root=document.documentElement;
  root.dataset.bsTheme=root.dataset.bsTheme==='dark'?'light':'dark';
  if(ctx&&$('board')&&!job){$('actions').querySelectorAll('#customise,#reports,#quick').forEach(b=>b.remove());dashboard(ctx);}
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
