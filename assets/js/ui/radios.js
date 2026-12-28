import {esc,$,options,iso} from './common.js';
import {table,col} from './table.js';
import {duration,dateText,stamp} from '../core/dates.js';
import {groupName,numeric} from '../core/directory.js';

const yes=v=>v?'Yes':'No';
const disabled=r=>!!stamp(r.device.stunned_at);
const date=(name,get,hidden=false)=>col(name,get,r=>dateText(get(r)),{csv:r=>iso(get(r)),hidden});
const names=set=>[...set].map(t=>t.name+' ('+numeric(t)+')').join(', ');
export const radioColumns=[
  col('Radio',r=>r.device.name,r=>`<button class="link" data-action="open">${esc(r.device.name)}</button>`),
  col('DMR ID',r=>numeric(r.device)),col('Device Group',r=>groupName(r.device)),
  date('Last Seen',r=>r.seen),col('Days Since',r=>r.days),
  date('Last Call',r=>r.latest.voice?.at),col('Last Call Target',r=>r.latest.voice?.target?.name),
  col('Calls in Period',r=>r.calls),col('Airtime in Period (s)',r=>+r.seconds.toFixed(2),r=>duration(r.seconds)),
  col('Talkgroups in Period',r=>names(r.talks)),col('Retained Talkgroups',r=>names(r.destinations),null,{hidden:true}),
  col('Disabled',r=>yes(disabled(r)),r=>disabled(r)?'<span class="badge text-bg-danger">Yes</span>':'No'),
  date('Last Registration',r=>r.latest.reg?.at,true),date('Last De-Registration',r=>r.latest.dereg?.at,true),
  date('Last Location',r=>r.latest.loc?.at,true),date('Last Message',r=>r.latest.text?.at,true),
  col('GPS Capable',r=>yes(r.device.cL||r.device.cLI||r.device.cLD),null,{hidden:true}),
  col('Text Capable',r=>yes(r.device.cT),null,{hidden:true}),
  col('Gateway ID',r=>r.device.id,null,{hidden:true})
];
export function radios(ctx,rows){
  const f=ctx.radioFilters;
  $('pageFilters').innerHTML=`<div class="filters mt-2 pt-2 border-top">
    <label>Radio<input class="form-control form-control-sm" id="search" type="search" placeholder="Name or DMR ID" value="${esc(f.q)}"></label>
    <label>Activity<select id="activity" class="form-select form-select-sm">${options([['','All Radios'],['period','Active in Period'],['inactive','Last Seen at Least…'],['unknown','No Activity Found'],['disabled','Disabled']],f.mode)}</select></label>
    <label>Days Since Last Seen<input type="number" id="days" class="form-control form-control-sm" min="1" value="${f.days}"></label></div>
    <p class="hint">${ctx.provisional?'Showing the selected period and current register while checking earlier history.':'Last seen and last call use all available history up to the snapshot. Counts use the selected period.'} ${ctx.scope.talk?'Only known participants on this talkgroup are included.':'Missing history does not prove inactivity.'}</p>
    `;
  $('view').innerHTML='<div id="summary"></div>';
  if(ctx.provisional){
    $('warnings').insertAdjacentHTML('beforeend','<div class="mb-2"><span class="spinner-border spinner-border-sm"></span> <span id="summaryProgress" role="status">Checking earlier history…</span> · Provisional results <button id="summaryCancel" class="btn btn-sm btn-outline-primary">Cancel</button></div>');
  }
  function draw(e){
    if(e&&ctx.tables.summary)ctx.tables.summary.page=0;
    f.q=$('search').value;f.mode=$('activity').value;
    f.days=Math.max(1,Math.floor(+$('days').value||1));
    $('days').disabled=f.mode!=='inactive';
    const filtered=rows.filter(r=>(r.device.name+' '+numeric(r.device)).toLowerCase().includes(f.q.trim().toLowerCase())
      &&(!f.mode||({unknown:!r.seen,inactive:r.days>=f.days,disabled:disabled(r),period:r.radios.size>0})[f.mode]));
    table(ctx,'summary','Radios',radioColumns,filtered,{size:ctx.size,sort:3,desc:true},(_,r)=>ctx.go('all',{},r.device.ident_uri));
  }
  $('pageFilters').querySelector('.filters').oninput=draw;
  draw();
  return (updated,csv)=>{
    rows=updated;
    ctx.csv=csv;
    $('pageFilters').querySelector('.hint').textContent='Last seen and last call use available history up to the snapshot. Counts use the selected period. '+(ctx.scope.talk?'Only known participants on this talkgroup are included.':'Missing history does not prove inactivity.');
    draw();
  };
}
