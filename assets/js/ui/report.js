import {$,esc,btn,iso,options} from './common.js';
import {table,col} from './table.js';
import {labels,reportType} from '../core/events.js';
import {dateText,duration} from '../core/dates.js';
import {numeric,groupName} from '../core/directory.js';
import {recording} from '../services/gateway.js';

const label=e=>e.outgoing?'Outgoing Text':labels[reportType(e)];
const target=e=>e.target?.name||(e.outgoing?'From Gateway':'');
const info=e=>[e.info,e.lat!=null&&e.lng!=null?e.lat+', '+e.lng:''].filter(Boolean).join(' · ');
const columns=[
  col('Date and Time',e=>e.at,e=>dateText(e.at),{csv:e=>iso(e.at)}),
  col('Radio',e=>e.radio.name,e=>`<button class="link" data-action="details">${esc(e.radio.name)}</button>`),
  col('DMR ID',e=>numeric(e.radio)),col('Device Group',e=>groupName(e.radio)),
  col('Target',target),col('Target ID',e=>e.target&&numeric(e.target),null,{hidden:true}),
  col('Target Group',e=>e.target&&groupName(e.target),null,{hidden:true}),
  col('Event',label,e=>`<span class="badge text-bg-${e.type==='emg'?'danger':e.type==='voice'?'primary':'secondary'}">${esc(label(e))}</span>`),
  col('Duration (s)',e=>e.duration,e=>duration(e.duration)),
  col('Recording',e=>e.file,e=>recording(e.file)?`<button class="btn btn-sm btn-outline-primary" data-action="play">Play</button> <a class="btn btn-sm btn-outline-primary" href="${esc(recording(e.file))}" download>Save</a>`:'—'),
  col('Details',info,null,{hidden:true}),col('Recorded Alias',e=>e.historicalName,null,{hidden:true})
];
export function report(ctx){
  const f=ctx.reportFilters,all=ctx.stats.rows;
  const choices=[...ctx.stats.radios.values()].map(r=>r.device).sort((a,b)=>a.name.localeCompare(b.name));
  if(!choices.some(d=>d.ident_uri===f.radio)&&f.radio){
    const d=ctx.dir.byUri.get(f.radio);
    if(d)choices.unshift(d);else f.radio='';
  }
  $('actions').insertAdjacentHTML('afterbegin',btn('signal','Call Signal Report'));
  $('pageFilters').innerHTML=`<div class="filters mt-2 pt-2 border-top">
    <label>Radio<select id="source" class="form-select form-select-sm">${options([['','All Radios'],...choices.map(d=>[d.ident_uri,d.name+' · '+numeric(d)])],f.radio)}</select></label>
    <label>Event<select id="event" class="form-select form-select-sm">${options([['','All Events'],...Object.entries(labels)],f.type)}</select></label>
    <label>Search<input id="search" type="search" value="${esc(f.q)}" class="form-control form-control-sm" placeholder="Radio, ID, target or details"></label>
    <label class="pb-2"><input id="recorded" type="checkbox" class="form-check-input" ${f.recorded?'checked':''}> Recordings Only</label>
    </div>`;
  $('playback').innerHTML=`<div id="player" class="panel mb-2" hidden><div class="tools"><strong id="playing"></strong><audio controls id="audio"></audio>
    <label><input id="next" type="checkbox" ${f.next?'checked':''}> Play Next</label>${btn('stop','Close')}</div></div>
    `;
  $('view').innerHTML='<div id="signalResult"></div><div id="events"></div>';
  const audio=$('audio');
  let current,visible=[],attempt=0,voice=[],reveal;
  function sync(){
    for(const [row,event] of visible){
      const active=current===event&&!audio.paused;
      row.classList.toggle('playing',active);
      row.title=active?'Stop recording':'Play recording';
      const button=row.querySelector('[data-action="play"]');
      if(button)button.textContent=active?'Stop':'Play';
    }
  }
  function onRows(body,rows){
    visible=[];
    for(const row of body.querySelectorAll('tr[data-index]')){
      const event=rows[row.dataset.index];
      if(!recording(event.file))continue;
      row.tabIndex=0;
      row.dataset.rowAction='play';
      visible.push([row,event]);
    }
    sync();
  }
  function stop(){
    attempt++;
    current=null;
    audio.onended=null;
    audio.pause();
    $('player').hidden=true;
    sync();
  }
  audio.onplay=audio.onpause=sync;
  $('stop').onclick=stop;
  $('next').onchange=e=>f.next=e.target.checked;
  audio.onerror=()=>{
    if(!current||!audio.isConnected)return;
    current=null;
    $('playing').textContent='Recording unavailable.';
    sync();
  };
  function play(e){
    if(current===e&&!audio.paused)return stop();
    const id=++attempt;
    $('player').hidden=false;
    $('player').scrollIntoView({block:'nearest'});
    $('playing').textContent=e.radio.name+' · '+dateText(e.at);
    if(current!==e)audio.src=recording(e.file);
    current=e;
    audio.onended=()=>{
      if(!audio.isConnected||id!==attempt)return;
      // The filtered history is newest first, independent of the displayed sort.
      if(f.next)for(let i=voice.indexOf(e)-1;i>=0;i--){
        if(recording(voice[i].file)){
          reveal(voice[i]);
          return play(voice[i]);
        }
      }
      sync();
    };
    audio.play().catch(()=>{
      if(audio.isConnected&&id===attempt&&current===e)$('playing').textContent='Press play or check recording access.';
    });
    sync();
  }
  function action(kind,e){
    if(kind==='play')return play(e);
    $('content').innerHTML='<h2 class="mb-3">Event Details</h2>'+columns.map(c=>{
      const value=c.title==='Date and Time'?dateText(e.at):c.get(e);
      return value!=null&&value!==''?`<p><strong>${esc(c.title)}</strong><br>${esc(value)}</p>`:'';
    }).join('');
    $('detail').showModal();
  }
  function draw(change){
    if(change&&ctx.tables.events)ctx.tables.events.page=0;
    stop();
    f.radio=$('source').value;f.type=$('event').value;f.q=$('search').value;f.recorded=$('recorded').checked;
    const q=f.q.toLowerCase().trim();
    const filtered=all.filter(e=>(!f.type||reportType(e)===f.type)&&(!f.radio||e.radio.ident_uri===f.radio)&&(!f.recorded||recording(e.file))
      &&(!q||[e.radio.name,numeric(e.radio),target(e),e.target&&numeric(e.target),label(e),info(e),e.historicalName].join(' ').toLowerCase().includes(q)));
    voice=filtered.filter(e=>e.type==='voice');
    reveal=table(ctx,'events','Activity',columns,filtered,{desc:true,size:ctx.size,onRows},action);
    $('signal').disabled=!voice.length;
    $('signal').onclick=()=>ctx.signal(voice);
    $('signalResult').replaceChildren();
    ctx.print.delete('measurements');
  }
  $('pageFilters').querySelector('.filters').oninput=draw;
  draw();
}
export function measurements(ctx,rows,{values,unlinked,failed,missing}){
  const notes=[`RSSI available for ${values.size} of ${rows.length} calls.`];
  if(unlinked)notes.push(`Calls without a matching push-to-talk (PTT) record: ${unlinked}. A recording alone cannot supply signal strength.`);
  if(missing)notes.push(`PTT records without a matching measurement: ${missing}.`);
  if(failed)notes.push(`Gateway lookup failures: ${failed}. Try again later.`);
  $('signalResult').innerHTML=`<p role="status">${esc(notes.join(' '))}</p><div id="measurements"></div>`;
  table(ctx,'measurements','Call Signal',[{...columns[0]},{...columns[1],render:null},...columns.slice(2,5),col('RSSI',e=>values.get(e),e=>esc(values.get(e)))],rows,{desc:true,size:ctx.size});
}
