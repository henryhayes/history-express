import test from 'node:test';
import assert from 'node:assert/strict';
import {directory} from '../assets/js/core/directory.js';
import {analyse,summary} from '../assets/js/core/stats.js';
import {history,retained} from '../assets/js/services/history.js';
import {signalReport} from '../assets/js/services/signal.js';

const dir=directory(['unit:1','unit:2','group:3','group:4'].map((id,i)=>({
  id:i+1,ident_uri:'dmr-'+id,grp:i%2?'b':'a'
})),{groups:['a'],roles:['user']});
const voice={entity:'1',event:'voice',timestamp:8000,data:{to:'G3',file:'test.wav'}};
const usage={entity:'1',ref:'G3',start_ts:3000};
const signal=new AbortController().signal;
const noop=()=>{};
function gateway(t,ptt,log){
  t.mock.method(global,'fetch',async path=>{
    if(path.startsWith('/api/devicehistory'))return Response.json([]);
    if(path.includes('/usage'))return Response.json(ptt);
    return log(new URLSearchParams(path.split('?')[1]));
  });
}
test('successful usage is supplemented by recordings without counting them again',async t=>{
  gateway(t,[usage],params=>{
    assert.equal(params.get('events'),'voice');
    return Response.json([voice,{...voice,entity:'2',timestamp:9000},{...voice,data:{to:'G4'},timestamp:9500}]);
  });
  const result=await retained(dir,10000,signal,noop);
  assert.deepEqual(result.warnings,[]);
  assert.equal(result.events.length,1);
  const scope={group:'a',talk:'dmr-group:3'};
  const [radio]=summary(dir,analyse(dir,[],scope),result.events,scope,10000);
  assert.equal(radio.seen,8000);
  assert.equal(radio.calls,0);
  assert.equal(radio.latest.voice.at,8000);
});
test('empty successful history stays quiet',async t=>{
  gateway(t,[],()=>Response.json([]));
  assert.deepEqual((await retained(dir,10000,signal,noop)).warnings,[]);
  assert.deepEqual((await history(dir,{start:1000,end:10000},signal,noop)).warnings,[]);
});
test('failed later page preserves PTT and earlier recordings and warns',async t=>{
  gateway(t,[{...usage,ref:''}],params=>params.get('offset')==='0'?
    Response.json(Array.from({length:1000},(_,i)=>({...voice,uid:'o:'+i}))):new Response(null,{status:503}));
  const r=await retained(dir,10000,signal,noop);
  assert.deepEqual(r.events.map(e=>e.at),[8000,3000]);
  assert.match(r.warnings.join(),/partial/);
});
test('unsupported usage falls back to log starts and recordings',async t=>{
  gateway(t,[{}],params=>{
    assert.equal(params.get('events'),'voice,ptt-enter');
    return Response.json([voice,{entity:'1',event:'ptt-enter',ref:'G3',timestamp:9700,uid:'e:1'}]);
  });
  const r=await retained(dir,10000,signal,noop);
  assert.deepEqual(r.warnings,[]);
  assert.equal(r.events[0].at,9700);
});
test('recording-only signals require no snapshot requests',async t=>{
  const fetch=t.mock.method(global,'fetch',()=>{throw Error('unexpected request');});
  const r=await signalReport(Array(190).fill(voice),signal,noop,new Map());
  assert.equal(r.unlinked,190);
  assert.equal(r.failed,0);
  assert.equal(fetch.mock.callCount(),0);
});
