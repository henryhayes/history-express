import {list,propagate} from './gateway.js';
import {calls,deviceEvent} from '../core/events.js';
import {key} from '../core/directory.js';
import {stamp} from '../core/dates.js';

const size=1000;
const iso=ms=>new Date(ms).toISOString();
async function devices(condition,signal,progress){
  const rows=[];
  let cursor=0;
  for(;;){
    signal.throwIfAborted();
    const where=`id IN (SELECT id FROM history WHERE (${condition}) AND id > ${cursor} ORDER BY id ASC LIMIT ${size})`;
    const page=await list('devicehistory?where='+encodeURIComponent(where),signal);
    page.sort((a,b)=>a.id-b.id);
    if(page.some(row=>!Number.isSafeInteger(+row.id)||row.id<=cursor))throw Error('Invalid device history cursor.');
    rows.push(...page);
    progress('Device events',rows.length);
    if(page.length<size)return rows;
    cursor=+page.at(-1).id;
  }
}

export async function callLog(start,end,signal,progress,read=list){
  const events='voice,ptt-enter,ptt-exit';
  const rows=new Map();
  let to=end-1,offset=0;
  for(;;){
    signal.throwIfAborted();
    const params=new URLSearchParams({events,limit:size,from:start,to,offset});
    const page=await read('module/entityhistory/log?'+params,signal);
    const before=rows.size;
    for(const row of page)if(+row.timestamp>=start&&+row.timestamp<end)
      rows.set(row.uid||JSON.stringify(row),row);
    progress('Call records',rows.size);
    if(page.length<size)return [...rows.values()];
    const oldest=Math.min(...page.map(row=>+row.timestamp));
    if(!Number.isFinite(oldest)||oldest>to||before===rows.size)throw Error('History paging did not advance.');
    offset=oldest===to?offset+page.length:page.filter(row=>+row.timestamp===oldest).length;
    to=oldest;
  }
}

async function lastCalls(dir,at,signal,progress){
  const latest=new Map();
  let previous;
  for(let offset=0;;offset+=size){
    signal.throwIfAborted();
    const params=new URLSearchParams({state:'ptt',at,dur:(Math.ceil(at/3600000)+1)+'h',limit:size,offset});
    const page=await list('module/entityhistory/usage?'+params,signal);
    const first=JSON.stringify(page[0]);
    if(page.length&&previous===first)throw Error('Repeated usage page.');
    previous=first;
    for(const item of page){
      const time=stamp(item.start_ts);
      if(!time)throw Error('Unsupported usage response.');
      const radio=dir.byUri.get(key(item.entity)),target=dir.byUri.get(key(item.ref));
      if(!radio||!radio.ident_uri.startsWith('dmr-unit:')||(item.ref&&!target)||time>at)continue;
      const pair=radio.id+':'+(target?.id||0);
      if(time>(latest.get(pair)?.at||0))latest.set(pair,{type:'voice',at:time,radio,target});
    }
    progress('Retained transmissions',offset+page.length);
    if(page.length<size)return [...latest.values()];
  }
}

async function combine(sources){
  const warnings=[],events=[];
  await Promise.all(Object.entries(sources).map(async ([name,load])=>{
    try{
      const items=await load();
      if(!items.length)warnings.push(name+': no matching records returned.');
      for(const event of items)events.push(event);
    }catch(error){
      propagate(error);
      warnings.push(name+' unavailable. Results are partial.');
    }
  }));
  return {events:events.sort((a,b)=>b.at-a.at),warnings};
}
export function history(dir,{start,end},signal,progress){
  const where=`julianday(dt)>=julianday('${iso(start)}') AND julianday(dt)<julianday('${iso(end)}')`;
  const within=row=>row&&row.at>=start&&row.at<end;
  return combine({
    'Device history':async()=> (await devices(where,signal,progress)).map(row=>deviceEvent(row,dir)).filter(within),
    'Call history':async()=>calls(await callLog(start-1000,Math.min(Date.now()+1,end+1000),signal,progress),dir).filter(within)
  });
}

export function retained(dir,at,signal,progress){
  // Group text by destination too, so the last message to one talkgroup
  // never supplies evidence of activity on a different one.
  const where=`id IN (SELECT last_id FROM (SELECT id AS last_id, MAX(julianday(dt)) AS last_seen FROM history NOT INDEXED WHERE event IN ('reg','loc','emg','text','dereg') AND julianday(dt)<=julianday('${iso(at)}') GROUP BY device_id,event,target_device_id))`;
  return combine({
    'Retained device history':async()=> (await devices(where,signal,progress)).map(row=>deviceEvent(row,dir)).filter(Boolean),
    'Retained calls':async()=>{
      try{return await lastCalls(dir,at,signal,progress);}
      catch(error){propagate(error);return calls(await callLog(0,at+1,signal,progress),dir);}
    }
  });
}
