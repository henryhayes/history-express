import {key} from './directory.js';
import {stamp} from './dates.js';

export const labels={voice:'Voice Call',reg:'Registration',rereg:'Still Online',dereg:'De-registration',loc:'Location',text:'Text Message',emg:'Emergency',emgexit:'Emergency Clear',stun:'Radio Disabled',revive:'Radio Enabled'};
export const reportType=e=>e.registrationType==='still'?'rereg':e.type;

// Derive the display classification only after combining every window in the
// selected period. Keep reg as the underlying event for last-seen reporting.
export function classifyRegistrations(events){
  const online=new Set();
  const changes=events.filter(e=>e.type==='reg'||e.type==='dereg');
  changes.sort((a,b)=>a.at-b.at||a.historyId-b.historyId);
  for(const row of changes){
    const id=row.radio.id;
    if(row.type==='dereg'){online.delete(id);continue;}
    row.registrationType=online.has(id)?'still':'initial';
    online.add(id);
  }
}
export const evidence=row=>!row.outgoing && ['reg','loc','emg','text','voice'].includes(row.type);
export const payload=row=>{
  try{return typeof row.data==='string'?JSON.parse(row.data)||{}:row.data||{};}
  catch{return {};}
};
export const destination=(row,data)=>key(data.to||row.ref||row.null||data.target_ident_uri);
export function deviceEvent(row,dir){
  if(!Object.hasOwn(labels,row.event)||row.event==='voice'||row.event==='rereg')return;
  const source=dir.byId.get(+row.device_id),target=dir.byId.get(+row.target_device_id);
  if((+row.device_id>0&&!source)||(+row.target_device_id>0&&!target))return;
  const outgoing=!source&&row.event==='text';
  const radio=outgoing?target:source;
  const at=stamp(row.dt);
  if(!at||!radio?.ident_uri.startsWith('dmr-unit:'))return;
  return {at,radio,target:outgoing?null:target,type:row.event,outgoing,info:row.info||'',historyId:row.id,
    historicalName:source?row.device_name:'',lat:row.lat,lng:row.lng};
}
function seconds(value){
  if(typeof value!=='number' && (typeof value!=='string'||!value.trim()))return null;
  return Number.isFinite(+value)&&+value>=0?+value:null;
}
// Match within each source/destination pair. A recording and a start can each
// be consumed once, even for consecutive short transmissions on the same channel.
export function calls(rows,dir){
  const ends=new Map(),streams=new Map(),result=[];
  for(const row of rows)if(row.event==='ptt-exit'&&/^x:\d+$/.test(row.uid))ends.set(row.uid.slice(2),row);
  for(const row of rows){
    if(row.event==='ptt-exit')continue;
    const data=payload(row),from=key(row.entity||data.from),to=destination(row,data);
    const radio=dir.byUri.get(from),target=dir.byUri.get(to),at=stamp(+row.timestamp);
    if(!radio||!from.startsWith('dmr-unit:')||!at||(to&&!target))continue;
    const pair=from+'|'+to;
    if(!streams.has(pair))streams.set(pair,{starts:[],recordings:[]});
    const {starts,recordings}=streams.get(pair);
    const item={at,radio,target,type:'voice'};
    if(row.event==='ptt-enter') {
      const id=/^e:(\d+)$/.exec(row.uid)?.[1],end=ends.get(id);
      const valid=end && +end.timestamp>=at && (end.exit_reason||payload(end).reason)==='end';
      starts.push({...item,stateId:id,duration:valid?(+end.timestamp-at)/1000:null});
    }else if(row.event==='voice'){
      recordings.push({...item,duration:seconds(data.duration),file:data.file});
    }
  }
  for(const {starts,recordings} of streams.values()){
    starts.sort((a,b)=>a.at-b.at);
    recordings.sort((a,b)=>a.at-b.at);
    let cursor=0;
    const pairs=[];
    for(const rec of recordings){
      while(cursor<starts.length && starts[cursor].at<rec.at-1000)cursor++;
      for(let i=cursor;i<starts.length&&starts[i].at<=rec.at+1000;i++){
        pairs.push({rec,start:starts[i],distance:Math.abs(starts[i].at-rec.at)});
      }
    }
    const used=new Set(),nearest=new Map(),ambiguous=new Set();
    for(const {start,rec} of pairs.sort((a,b)=>a.distance-b.distance)){
      const distance=Math.abs(start.at-rec.at);
      for(const item of [rec,start]){
        if(nearest.get(item)===distance)ambiguous.add(item);
        if(!nearest.has(item))nearest.set(item,distance);
      }
    }
    for(const {start,rec} of pairs){
      if(ambiguous.has(rec)||ambiguous.has(start))continue;
      if(used.has(start)||used.has(rec))continue;
      used.add(start);used.add(rec);
      result.push({...start,file:rec.file,duration:rec.duration??start.duration});
    }
    for(const row of [...starts,...recordings])if(!used.has(row))result.push(row);
  }
  return result;
}
