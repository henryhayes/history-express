import test from 'node:test';
import assert from 'node:assert/strict';
import {directory} from '../assets/js/core/directory.js';
import {calls,deviceEvent,classifyRegistrations,reportType} from '../assets/js/core/events.js';
import {range,stamp,preset,calendar} from '../assets/js/core/dates.js';
import {summary,analyse} from '../assets/js/core/stats.js';
import {reports} from '../assets/js/core/dashboard.js';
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
test('Still Online follows each radio until deregistration and preserves last registration',()=>{
  const changes=[1,2,1,-1,1,2].map((id,i)=>({
    at:1000+Math.floor(i/2),historyId:i+1,type:id<0?'dereg':'reg',radio:d.byId.get(Math.abs(id))
  })).reverse();
  classifyRegistrations(changes);
  assert.deepEqual(changes.map(reportType),['rereg','reg','dereg','rereg','reg','reg']);
  const all={group:'*',talk:''};
  const radios=summary(d,analyse(d,changes,all),[],all,2000);
  assert.equal(radios.find(r=>r.device.id===2).latest.reg.at,1002);
  classifyRegistrations(changes.slice(0,1));
  assert.equal(reportType(changes[0]),'reg');
});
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
test('admin group selection excludes unrelated targets, including retained calls and idle talkgroups',()=>{
  const group={group:'a',talk:''};
  const s=analyse(d,rows,group);
  assert.deepEqual(s.talks.map(t=>t.device.id),[3]);
  assert.equal(s.total.calls,1);
  const retained=rows.map(e=>({...e,at:e.target.id===4?6000:5000}));
  const result=summary(d,s,retained,group,7000);
  assert.equal(result.length,1);
  assert.equal(result[0].latest.voice.target.id,3);
  assert.deepEqual([...result[0].destinations].map(t=>t.id),[3]);
  assert.equal(analyse(d,rows,{group:''}).talks.length,0);
  assert.equal(analyse(d,rows,{group:'*'}).total.calls,3);
  assert.equal(analyse(d,[deviceEvent({device_id:1,event:'reg',dt:2000},d)],group).total.events,1);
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
test('weekday measures include quiet dates, scoped calls and partial days at the reporting boundary',()=>{
  const cal=calendar({'app.week.start':'Friday','app.day.start':'05:00'});
  const series=reports.find(r=>r.id==='day').series;
  const at=(day,hour,minute=0)=>+new Date(2026,11,day,hour,minute);
  const events=[at(11,18),at(12,4,59),at(25,13),at(25,14),at(25,15)].map(at=>({...rows[0],at}));
  const stats=analyse(d,[...events,{...events[0],target:d.byId.get(4)}],scope,cal);
  const ctx={calendar:cal,stats,bounds:{start:at(11,17),end:at(26,5)}};
  assert.deepEqual(series(ctx)[0],['Fri',1.67,'5 calls across 3 reporting days']);
  assert.equal(series(ctx)[1][1],0);
  assert.equal(series({...ctx,dayMode:'total'})[0][1],5);
  assert.deepEqual(series({...ctx,dayMode:'peak'})[0],['Fri',3,'25/12/2026']);
  const short=series({...ctx,stats:analyse(d,events.slice(0,2),scope,cal),bounds:{start:at(11,17),end:at(12,5)}});
  assert.equal(short[0][1],2);
  assert.equal(short[1][1],null);
});
test('reporting day, week and weekday chart use local calendar boundaries',()=>{
  const cal=calendar({'app.week.start':'Sunday','app.day.start':'05:00'});
  const saturday=new Date(2026,11,26,4,59);
  const day=preset('1',saturday,cal);
  assert.deepEqual(day,{from:'2026-12-25',to:'2026-12-26',after:'05:00',before:'04:59'});
  assert.equal(preset('week',saturday,cal).from,'2026-12-20');
  assert.equal(preset('week',saturday).from,'2026-12-21');
  const s=analyse(d,[+saturday,+saturday+60000].map(at=>({...rows[0],at})),scope,cal);
  assert.deepEqual([...s.days],[[5,1],[6,1]]);
  assert.equal(range(day,+saturday+60000).end,+saturday+60000);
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
