import test from 'node:test';
import assert from 'node:assert/strict';
import {directory} from '../assets/js/core/directory.js';
import {calls,deviceEvent} from '../assets/js/core/events.js';
import {range,stamp,preset} from '../assets/js/core/dates.js';
import {summary,analyse} from '../assets/js/core/stats.js';
import {csvText} from '../assets/js/services/csv.js';
import {callLog} from '../assets/js/services/history.js';
import {recording} from '../assets/js/services/gateway.js';
import {signalReport} from '../assets/js/services/signal.js';
const devices=['unit:10','unit:11','group:20','group:21','unit:12'].map((id,i)=>({id:i+1,ident_uri:'dmr-'+id,grp:['a','b','a','b',''][i]}));
const d=directory(devices,{}),scope={group:'a',talk:'dmr-group:20'};
const start={uid:'e:1',timestamp:2000,event:'ptt-enter',entity:'10',ref:'G20'};
const end={uid:'x:1',timestamp:4000,event:'ptt-exit',exit_reason:'end'};
const rec={event:'voice',entity:'10',timestamp:2001,data:{duration:1.2,to:'G20',file:'demo.wav'}};
const rows=calls([start,end,rec,{...start,entity:'11'},{...start,ref:'G21'}],d);
test('ACL covers radio and destination, including unknown references',()=>{
  const restricted=directory(devices,{groups:['a'],roles:['user']});
  assert.equal(restricted.radios.length,1);
  assert.equal(calls([start,{...start,ref:'G21'},{...start,entity:'11'}],restricted).length,1);
  assert.equal(directory(devices,{groups:['a'],roles:['admin']}).radios.length,3);
  assert.equal(deviceEvent({device_id:1,target_device_id:4,event:'text',dt:2000},restricted),undefined);
});
test('intersection applies to every counter and retained last seen',()=>{
  const s=analyse(d,rows,scope);
  assert.equal(s.total.calls,1);assert.equal(s.total.seconds,1.2);
  assert.equal(s.groups.length,1);assert.equal(s.talks.length,1);
  assert.equal(s.hours.size,1);assert.equal(s.radios.size,1);
  const res=summary(d,s,[{...rows[0],at:5000,target:d.talks[1]}],scope,6000);
  assert.equal(res.length,1);assert.equal(res[0].seen,2000);
  assert.equal(analyse(d,rows,{group:''}).radios.size,1);
});
test('deregistration is not last seen and sent messages do not prove activity',()=>{
  const all={group:'*'};
  const s=analyse(d,[deviceEvent({event:'dereg',device_id:1,dt:5000},d),deviceEvent({event:'text',target_device_id:1,dt:6000},d)],all);
  const r=summary(d,s,[],all,7000)[0];
  assert.equal(r.seen,null);assert.equal(r.latest.dereg.at,5000);
  assert.equal(stamp('1970-01-01T00:00:00Z'),null);
});
test('PTT identifiers pair independent of order and preserve measured duration',()=>{
  assert.equal(rows.length,3);assert.equal(rows[0].duration,1.2);
  assert.equal(calls([start,end],d)[0].duration,2);
  assert.equal(calls([start,{...end,exit_reason:'timeout'}],d)[0].duration,null);
  assert.equal(calls([start,{...rec,timestamp:3001}],d).length,2);
  assert.equal(calls([start,rec,{...start,timestamp:2002,uid:'e:2'}],d).length,3);
});
test('time windows are exclusive at next local midnight',()=>{
  const p=preset('lastmonth',new Date(2024,2,31));
  assert.equal(p.to,'2024-02-29');
  assert.equal(range(p).end,+new Date(2024,2,1));
  assert.throws(()=>range({...p,to:'2023-02-01'}));
});
test('timestamp pagination advances past ties',async()=>{
  const page=Array.from({length:1000},(_,i)=>({timestamp:500,uid:'e:'+i}));
  const result=await callLog(1,1000,new AbortController().signal,()=>{},async path=>{
    const p=new URLSearchParams(path.split('?')[1]);
    if(p.get('to')==='999')return page;
    assert.equal(p.get('offset'),'1000');return [{timestamp:500,uid:'e:1001'}];
  });
  assert.equal(result.length,1001);
});
test('safe CSV, recording paths and zero signal',async()=>{
  assert.equal(csvText(['A'],[['=1,"x"']]),'\ufeff"A"\r\n"\'=1,""x"""');
  assert.equal(recording('../test'),'');
  const previous=global.fetch;
  try{
    global.fetch=async()=>Response.json([{state:'ptt',state_id:1,entity:'10',timestamp:2000,data:{rssi:0}}]);
    const result=await signalReport([rows[0]],new AbortController().signal,()=>{},new Map());
    assert.equal(result.values.get(rows[0]),0);
  }finally{global.fetch=previous;}
});
