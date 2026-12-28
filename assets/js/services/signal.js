import {list,propagate} from './gateway.js';
import {destination,payload} from '../core/events.js';
import {key} from '../core/directory.js';

// Explicit advanced report only. Never enrich ordinary activity or dashboard rows.
export async function signalReport(events,signal,progress,cache){
  const jobs=new Map(),values=new Map();
  for(const row of events){
    if(!row.stateId)continue;
    if(!jobs.has(row.at))jobs.set(row.at,[]);
    jobs.get(row.at).push(row);
  }
  const queue=[...jobs],total=queue.length;
  let complete=0,missing=0,failed=0;
  async function worker(){
    while(queue.length){
      signal.throwIfAborted();
      const [at,rows]=queue.pop();
      let snapshot;
      for(const row of rows){
        const id=[at,row.stateId,row.radio.id,row.target?.id].join(':');
        if(cache.has(id)){values.set(row,cache.get(id));continue;}
        try{
          snapshot??=await list('module/entityhistory/state?at='+at,signal);
          const state=snapshot.find(x=>x.state==='ptt'&&String(x.state_id)===row.stateId
            &&+x.timestamp===at&&key(x.entity)===row.radio.ident_uri
            &&(!destination(x,payload(x))||destination(x,payload(x))===row.target?.ident_uri));
          const v=state&&payload(state).rssi;
          if(v==null||typeof v==='boolean'||!String(v).trim()||!Number.isFinite(+v)){missing++;continue;}
          values.set(row,+v);
          if(state.exit_timestamp!=null){
            cache.set(id,+v);
            if(cache.size>500)cache.delete(cache.keys().next().value);
          }
        }catch(error){propagate(error);failed++;}
      }
      progress('Signal snapshots',++complete,total);
    }
  }
  await Promise.all(Array.from({length:Math.min(total,4)},worker));
  return {values,missing,failed,unlinked:events.filter(row=>!row.stateId).length};
}
