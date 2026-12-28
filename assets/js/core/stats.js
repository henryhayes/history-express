import {groupOf,inGroup,matchesScope} from './directory.js';
import {evidence} from './events.js';
import {stamp,localDay,pad} from './dates.js';

function counter(){
  return {calls:0,seconds:0,measured:0,events:0,recorded:0,radios:new Set(),talks:new Set(),last:0};
}
function count(c,e){
  c.events++;
  if(evidence(e)){
    c.radios.add(e.radio.id);
    c.last=Math.max(c.last,e.at);
  }
  if(e.target?.ident_uri.startsWith('dmr-group:'))c.talks.add(e.target);
  if(e.type==='voice'){
    c.calls++;
    if(e.duration!=null){c.seconds+=e.duration;c.measured++;}
    if(e.file)c.recorded++;
  }
}
export function analyse(dir,events,scope){
  const total=counter(),groups=new Map(),talks=new Map(),radios=new Map(),days=new Map(),hours=new Map();
  for(const g of dir.groups)if(scope.group==='*'||scope.group===g)groups.set(g,{...counter(),group:g,size:0});
  for(const t of dir.talks)if(!scope.talk||t.ident_uri===scope.talk)talks.set(t.id,{...counter(),device:t});
  function include(d){
    if(radios.has(d.id))return;
    radios.set(d.id,{...counter(),device:d});
    groups.get(groupOf(d)).size++;
  }
  if(!scope.talk)for(const d of dir.radios)if(inGroup(d,scope.group))include(d);
  const rows=events.filter(e=>matchesScope(e,scope));
  for(const e of rows){
    include(e.radio);
    count(total,e);
    count(radios.get(e.radio.id),e);
    count(groups.get(groupOf(e.radio)),e);
    if(talks.has(e.target?.id))count(talks.get(e.target.id),e);
    if(e.type==='voice'){
      const date=new Date(e.at),day=localDay(date),hour=pad(date.getHours())+':00';
      days.set(day,(days.get(day)||0)+1);
      hours.set(hour,(hours.get(hour)||0)+1);
    }
  }
  return {total,rows,radios,groups:[...groups.values()],talks:[...talks.values()],days,hours};
}
export function summary(dir,stats,retained,scope,at){
  const results=new Map();
  function include(device){
    if(!results.has(device.id)){
      const heard=scope.talk?null:stamp(device.heard_at);
      results.set(device.id,{...(stats.radios.get(device.id)||counter()),device,
        seen:heard<=at?heard:null,latest:{},destinations:new Set()});
    }
    return results.get(device.id);
  }
  for(const {device} of stats.radios.values())include(device);
  for(const source of [stats.rows,retained])for(const e of source){
    if(!matchesScope(e,scope)||e.at>at||e.outgoing)continue;
    const r=include(e.radio);
    if(evidence(e)&&e.at> (r.seen||0))r.seen=e.at;
    if(e.at>(r.latest[e.type]?.at||0))r.latest[e.type]=e;
    if(e.target?.ident_uri.startsWith('dmr-group:'))r.destinations.add(e.target);
  }
  return [...results.values()].map(r=>({...r,days:r.seen?Math.floor((at-r.seen)/86400000):null}));
}
