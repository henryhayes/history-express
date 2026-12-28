import {$,esc,btn,iso,options} from './common.js';
import {table,col} from './table.js';
import {labels} from '../core/events.js';
import {dateText,duration} from '../core/dates.js';
import {numeric,groupName} from '../core/directory.js';
import {recording} from '../services/gateway.js';

const label=e=>e.outgoing?'Outgoing text':labels[e.type];
const target=e=>e.target?.name||(e.outgoing?'From Gateway':'');
const info=e=>[e.info,e.lat!=null&&e.lng!=null?e.lat+', '+e.lng:''].filter(Boolean).join(' · ');
const columns=[
  col('Date and time',e=>e.at,e=>dateText(e.at),{csv:e=>iso(e.at)}),
  col('Radio',e=>e.radio.name,e=>`<button class="link" data-action="details">${esc(e.radio.name)}</button>`),
  col('DMR ID',e=>numeric(e.radio)),col('Device Group',e=>groupName(e.radio)),
  col('Target',target),col('Target ID',e=>e.target&&numeric(e.target),null,{hidden:true}),
  col('Target group',e=>e.target&&groupName(e.target),null,{hidden:true}),
  col('Event',label,e=>`<span class="badge text-bg-${e.type==='emg'?'danger':e.type==='voice'?'primary':'secondary'}">${esc(label(e))}</span>`),
  col('Duration (s)',e=>e.duration,e=>duration(e.duration)),
  col('Recording',e=>e.file,e=>recording(e.file)?`<button class="btn btn-sm btn-outline-primary" data-action="play">▶ Play</button> <a class="btn btn-sm btn-outline-primary" href="${esc(recording(e.file))}" download>Save</a>`:'—'),
  col('Details',info,null,{hidden:true}),col('Recorded alias',e=>e.historicalName,null,{hidden:true})
];
export function report(ctx){
  const f=ctx.reportFilters,all=ctx.stats.rows;
  const choices=[...ctx.stats.radios.values()].map(r=>r.device).sort((a,b)=>a.name.localeCompare(b.name));
  if(!choices.some(d=>d.ident_uri===f.radio)&&f.radio){
    const d=ctx.dir.byUri.get(f.radio);
    if(d)choices.unshift(d);else f.radio='';
  }
  $('view').innerHTML=`<div class="panel filters mb-3 p-3">
    <label>Radio<select id="source" class="form-select form-select-sm">${options([['','All radios'],...choices.map(d=>[d.ident_uri,d.name+' · '+numeric(d)])],f.radio)}</select></label>
    <label>Event<select id="event" class="form-select form-select-sm">${options([['','All events'],...Object.entries(labels)],f.type)}</select></label>
    <label>Search<input id="search" type="search" value="${esc(f.q)}" class="form-control form-control-sm" placeholder="Radio, ID, target or details"></label>
    <label class="pb-2"><input id="recorded" type="checkbox" class="form-check-input" ${f.recorded?'checked':''}> Recordings only</label>
    ${btn('signal','Call signal report')}</div>
    <div id="player" class="mb-2" hidden><div class="tools"><strong id="playing"></strong><audio controls id="audio"></audio>
    <label><input id="next" type="checkbox" ${f.next?'checked':''}> Play next</label>${btn('stop','Close')}</div></div>
    <div id="signalResult"></div><div id="events"></div>`;
  const audio=$('audio');
  function stop(){audio.pause();$('player').hidden=true;}
  $('stop').onclick=stop;
  $('next').onchange=e=>f.next=e.target.checked;
  audio.onerror=()=>$('playing').textContent='Recording unavailable.';
  function play(e,rows){
    $('player').hidden=false;
    $('playing').textContent=e.radio.name+' · '+dateText(e.at);
    audio.src=recording(e.file);
    audio.onended=()=>{
      const next=f.next&&rows.slice(rows.indexOf(e)+1).find(row=>recording(row.file));
      if(next)play(next,rows);
    };
    audio.play().catch(()=>{if(audio.isConnected)$('playing').textContent='Press play or check recording access.';});
  }
  function action(kind,e,rows){
    if(kind==='play')return play(e,rows);
    $('content').innerHTML='<h2 class="mb-3">Event details</h2>'+columns.map(c=>{
      const value=c.title==='Date and time'?dateText(e.at):c.get(e);
      return value!=null&&value!==''?`<p><strong>${esc(c.title)}</strong><br>${esc(value)}</p>`:'';
    }).join('');
    $('detail').showModal();
  }
  function draw(change){
    if(change&&ctx.tables.events)ctx.tables.events.page=0;
    stop();
    f.radio=$('source').value;f.type=$('event').value;f.q=$('search').value;f.recorded=$('recorded').checked;
    const q=f.q.toLowerCase().trim();
    const filtered=all.filter(e=>(!f.type||e.type===f.type)&&(!f.radio||e.radio.ident_uri===f.radio)&&(!f.recorded||recording(e.file))
      &&(!q||[e.radio.name,numeric(e.radio),target(e),e.target&&numeric(e.target),label(e),info(e),e.historicalName].join(' ').toLowerCase().includes(q)));
    table(ctx,'events','Activity',columns,filtered,{desc:true,size:ctx.size},action);
    const voice=filtered.filter(e=>e.type==='voice');
    $('signal').disabled=!voice.length;
    $('signal').onclick=()=>ctx.signal(voice);
    $('signalResult').replaceChildren();
    ctx.print.delete('measurements');
  }
  $('view').querySelector('.filters').oninput=draw;
  draw();
}
export function measurements(ctx,rows,{values}){
  $('signalResult').innerHTML=`<p>RSSI available for ${values.size} of ${rows.length} calls. Missing measurements are blank.</p><div id="measurements"></div>`;
  table(ctx,'measurements','Call signal',[{...columns[0]},{...columns[1],render:null},...columns.slice(2,5),col('RSSI',e=>values.get(e),e=>esc(values.get(e)))],rows,{desc:true,size:ctx.size});
}
