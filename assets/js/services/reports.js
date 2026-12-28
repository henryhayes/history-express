import {history,retained} from './history.js';
import {classifyRegistrations} from '../core/events.js';
import {day,plan,pack,unpack} from './history-cache.js';

const unavailable='Browser history storage is unavailable. This report uses Gateway data.';
const newest=(a,b)=>b.at-a.at;
export async function loadPeriod(dir,bounds,at,signal,progress,store,preview,read=history){
  const warnings=new Set(),events=[];
  let keys=[],complete=true,cached=0,loaded=0;
  function fallback(){
    store=null;
    warnings.add(unavailable);
  }
  if(store?.unavailable)fallback();
  if(store)try{keys=await store.keys()||[];}catch{fallback();}
  const spans=plan(bounds,keys,at);
  let processed=0;
  const total=bounds.end-bounds.start;
  function accept(rows,start,end,local){
    for(const row of rows)events.push(row);
    processed+=end-start;
    if(local)cached+=rows.length;
    else loaded+=rows.length;
    preview?.(rows,{processed,total,start,cached,loaded,complete});
  }
  for(const span of spans){
    signal.throwIfAborted();
    if(span.key&&store){
      let rows;
      try{
        rows=await store.read(span.key);
      }catch{signal.throwIfAborted();fallback();}
      signal.throwIfAborted();
      if(rows){
        accept(unpack(rows,dir,span.start,span.end),span.start,span.end,true);
        continue;
      }
    }
    // Start with a small recent sample, then adapt to traffic density.
    // Checkpoint only complete spans, including successful empty responses.
    let end=span.end,width=day;
    while(end>span.start){
      signal.throwIfAborted();
      let start=Math.max(span.start,end-width);
      if(store&&end>store.cutoff&&start<store.cutoff)start=store.cutoff;
      progress.window?.(start,end);
      const result=await read(dir,{start,end},signal,progress);
      signal.throwIfAborted();
      if(result.warnings.length){
        complete=false;
        for(const warning of result.warnings)warnings.add(warning);
      }else if(store&&start>=store.cutoff){
        try{await store.save(start,end,pack(result.events),at);}catch{fallback();}
      }
      signal.throwIfAborted();
      accept(result.events,start,end,false);
      width=Math.min(7*day,Math.max(3600000,Math.floor((end-start)*12000/Math.max(1,result.events.length))));
      end=start;
      if(!complete)break;
    }
    if(!complete)break;
  }
  if(!complete)warnings.add('History is incomplete. Refresh to retry missing periods.');
  classifyRegistrations(events);
  return {events:events.sort(newest),warnings:[...warnings],complete};
}

export async function loadSummary(dir,at,signal,progress,store,period){
  if(store?.unavailable)store=null;
  let previous;
  try{previous=await store?.snapshot();}catch{store=null;}
  signal.throwIfAborted();
  if(previous?.at>at||previous?.at<store?.cutoff)previous=null;
  if(previous?.at===at)return {events:unpack(previous.rows,dir,0,at+1),warnings:[],complete:true};
  const since=previous?Math.max(0,previous.at-600000):0;
  const result=await retained(dir,at,signal,progress,{since,period});
  signal.throwIfAborted();
  // All-time summary facts contain just the latest timestamp per type
  // and visible source/target pair. No message body, filename or position.
  const pairs=new Map();
  function add({radio,target,at,type,outgoing}){
    if(outgoing)return;
    const key=type+':'+radio.id+':'+(target?.id||0);
    if(at>(pairs.get(key)?.at||0))pairs.set(key,{type,at,radio,target});
  }
  if(previous)for(const row of unpack(previous.rows,dir,0,at+1))add(row);
  if(period)for(const row of period.events)if(row.type!=='voice')add(row);
  for(const row of result.events)add(row);
  const complete=!result.warnings.length;
  if(store&&complete){
    try{await store.saveSnapshot({at,rows:pack([...pairs.values()])});}
    catch{result.warnings.push(unavailable);}
  }
  return {events:[...pairs.values()].sort(newest),warnings:result.warnings,complete};
}
