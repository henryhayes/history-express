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

async function* logPages(start,end,signal,events,read=list){
  let to=end-1,offset=0;
  let previous;
  for(;;){
    signal.throwIfAborted();
    const params=new URLSearchParams({events,limit:size,from:start,to,offset});
    const page=await read('module/entityhistory/log?'+params,signal);
    signal.throwIfAborted();
    const first=page[0]?.uid||JSON.stringify(page[0]);
    if(page.length&&first===previous)throw Error('Repeated history page.');
    previous=first;
    yield page.filter(row=>+row.timestamp>=start&&+row.timestamp<end);
    if(page.length<size)return;
    const oldest=Math.min(...page.map(row=>+row.timestamp));
    if(!Number.isFinite(oldest)||oldest>to||oldest<start)throw Error('History paging did not advance.');
    offset=oldest===to?offset+page.length:page.filter(row=>+row.timestamp===oldest).length;
    to=oldest;
  }
}

export async function callLog(start,end,signal,progress,read=list){
  const rows=new Map();
  for await(const page of logPages(start,end,signal,'voice,ptt-enter,ptt-exit',read)){
    for(const row of page)rows.set(row.uid||JSON.stringify(row),row);
    progress('Call records',rows.size);
  }
  return [...rows.values()];
}

async function lastCalls(dir,at,signal,remember,since){
  let previous;
  for(let offset=0;;offset+=size){
    signal.throwIfAborted();
    const params=new URLSearchParams({state:'ptt',at,dur:(Math.ceil((at-since)/3600000)+1)+'h',limit:size,offset});
    const page=await list('module/entityhistory/usage?'+params,signal);
    const first=JSON.stringify(page[0]);
    if(page.length&&previous===first)throw Error('Repeated usage page.');
    previous=first;
    for(const item of page){
      const time=stamp(item.start_ts);
      if(!time)throw Error('Unsupported usage response.');
      const radio=dir.byUri.get(key(item.entity)),target=dir.byUri.get(key(item.ref));
      if(!radio||!radio.ident_uri.startsWith('dmr-unit:')||(item.ref&&!target)||time>at||time<since)continue;
      remember({type:'voice',at:time,radio,target});
    }
    if(page.length<size)return;
  }
}

async function combine(sources){
  const warnings=[],events=[];
  await Promise.all(Object.entries(sources).map(async ([name,load])=>{
    try{
      const items=await load();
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

export async function retained(dir,at,signal,progress,{since=0,period}={}){
  // Group text by destination too, so the last message to one talkgroup
  // never supplies evidence of activity on a different one.
  const where=`id IN (SELECT last_id FROM (SELECT id AS last_id, MAX(julianday(dt)) AS last_seen FROM history NOT INDEXED WHERE event IN ('reg','loc','emg','text','dereg') AND julianday(dt)<=julianday('${iso(at)}') GROUP BY device_id,event,target_device_id))`;
  // Usage can succeed even when the gateway only logs recordings for a
  // particular interface. Keep the latest visible call per pair across both.
  const latest=new Map();
  function remember({radio,target,at}){
    const pair=radio.id+':'+(target?.id||0);
    if(at>(latest.get(pair)?.at||0))latest.set(pair,{type:'voice',radio,target,at});
  }
  const result=await combine({
    'Retained device history':async()=>{
      if(since&&period?.start<=since&&period.end>at)return [];
      const condition=since?`julianday(dt)>=julianday('${iso(since)}') AND julianday(dt)<=julianday('${iso(at)}')`:where;
      return (await devices(condition,signal,progress)).map(row=>deviceEvent(row,dir)).filter(Boolean);
    },
    'Retained calls':async()=>{
      let pages=0;
      // The loaded period already contains normalised recordings and PTT.
      const gaps=period?[[since,period.start],[Math.max(since,period.end),at+1]]:[[since,at+1]];
      if(period)for(const row of period.events)if(row.type==='voice')remember(row);
      for(const [start,end] of gaps){
        if(start>=end)continue;
        let events='voice';
        try{await lastCalls(dir,end-1,signal,remember,start);}
        catch(error){propagate(error);events='voice,ptt-enter';}
        for await(const page of logPages(start,end,signal,events)){
          for(const row of calls(page,dir))remember(row);
          progress('Checking retained call history · page',++pages);
        }
      }
      return [];
    }
  });
  // A later page failure must not discard earlier pages or valid PTT evidence.
  for(const event of latest.values())result.events.push(event);
  result.events.sort((a,b)=>b.at-a.at);
  return result;
}
