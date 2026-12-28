import test from 'node:test';
import assert from 'node:assert/strict';
import {directory} from '../assets/js/core/directory.js';
import {day,identity,pack,unpack,plan} from '../assets/js/services/history-cache.js';
import {loadPeriod,loadSummary} from '../assets/js/services/reports.js';

const now=Date.UTC(2026,11,28,18);
const user={login:'operator',roles:['user'],groups:['a']};
const devices=['unit:1','group:2'].map((id,i)=>({id:i+1,ident_uri:'dmr-'+id,grp:'a',name:id}));
const dir=directory(devices,user);
const example={at:now-2*day,type:'voice',radio:dir.radios[0],target:dir.talks[0],file:'r.wav'};
const noop=()=>{};
function memory(){
  const cache=new Map();
  return {cutoff:now-365*day,keys:()=>[...cache.keys()],read:key=>cache.get(key),
    save:(start,end,events,at)=>cache.set(['operator',start,end,at],events)};
}
test('partition changes with gateway, login, groups, roles and ID mapping but not aliases',()=>{
  const value=identity('one',user,dir);
  assert.notEqual(value,identity('two',user,dir));
  for(const change of [{login:'other'},{groups:['b']},{roles:['admin']}]){
    assert.notEqual(value,identity('one',{...user,...change},dir));
  }
  assert.notEqual(value,identity('one',user,directory(devices.map(d=>({...d,id:d.id+3})),user)));
  const renamed=directory(devices.map(d=>({...d,name:'new'})),user);
  assert.equal(value,identity('one',user,renamed));
  const rows=pack([example]);
  assert.equal(rows[0].radio,undefined);
  assert.equal(unpack(rows,renamed,0,now)[0].radio.name,'new');
  assert.deepEqual(unpack(rows,directory(devices.slice(0,1),user),0,now),[]);
});
test('newest overlapping window wins without gaps or duplicates',()=>{
  const keys=[['u',0,100,1],['u',10,60,2],['u',40,70,3]];
  const spans=plan({start:5,end:110},keys,now);
  assert.deepEqual(spans.map(s=>[s.start,s.end,s.key?.[3]]),[[100,110,undefined],[70,100,1],[40,70,3],[10,40,2],[5,10,1]]);
});
test('7 to 30 to 90 day reports read gaps plus live overlap. Closed dates stay local',async()=>{
  const cache=memory(),signal=new AbortController().signal;
  let requested=0;
  const load=(days,end=now)=>loadPeriod(dir,{start:now-days*day,end},now,signal,noop,cache,null,async(_,span)=>{
    requested+=span.end-span.start;
    return {events:[example].filter(e=>e.at>=span.start&&e.at<span.end),warnings:[]};
  });
  for(const [days,missing] of [[7,7],[30,23],[90,60],[90,0]]){
    requested=0;
    assert.equal((await load(days)).events.length,1);
    assert.ok(requested>=missing*day&&requested<=missing*day+1200000);
  }
  requested=0;
  await load(30,now-day);
  assert.equal(requested,0);
});
test('cancelled and failed scans resume at the last complete window',async()=>{
  const cache=memory(),end=now-day,bounds={start:end-10*day,end};
  const c=new AbortController();
  const success=async()=>({events:[],warnings:[]});
  await assert.rejects(loadPeriod(dir,bounds,now,c.signal,noop,cache,()=>c.abort(),success),{name:'AbortError'});
  assert.equal(cache.keys().length,1);
  const signal=new AbortController().signal;
  const bad=await loadPeriod(dir,bounds,now,signal,noop,cache,null,async()=>({events:[],warnings:['partial']}));
  assert.equal(bad.complete,false);
  assert.equal(cache.keys().length,1);
  let gap=0;
  const done=await loadPeriod(dir,bounds,now,signal,noop,cache,null,async(_,s)=>{gap+=s.end-s.start;return success();});
  assert.equal(done.complete,true);assert.equal(gap,9*day);
});
test('expired ranges are never saved and quota errors fall back to memory',async()=>{
  const cache=memory(),signal=new AbortController().signal;
  const success=async()=>({events:[],warnings:[]});
  await loadPeriod(dir,{start:now-370*day,end:now-364*day},now,signal,noop,cache,null,success);
  assert.ok(cache.keys().length&&cache.keys().every(k=>k[1]>=cache.cutoff));
  cache.save=()=>{throw Error('quota');};
  const result=await loadPeriod(dir,{start:now-day,end:now},now,signal,noop,cache,null,success);
  assert.equal(result.complete,true);
  assert.match(result.warnings.join(),/storage/);
});
test('warm radio summary skips the historical log and device scan',async t=>{
  let saved;
  const cache={...memory(),snapshot:()=>saved,saveSnapshot:x=>saved=x};
  const urls=[];
  t.mock.method(global,'fetch',async url=>{urls.push(url);return Response.json([]);});
  const signal=new AbortController().signal;
  const period={start:now-7*day,end:now+1,events:[example]};
  await loadSummary(dir,now,signal,noop,cache,period);
  assert.equal(saved.rows[0].file,undefined);
  urls.length=0;
  const result=await loadSummary(dir,now+1000,signal,noop,cache,{...period,end:now+1001,events:[]});
  assert.equal(result.events[0].at,example.at);
  assert.deepEqual(urls,[]);
});
