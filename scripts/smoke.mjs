import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {unzipSync,strFromU8} from 'fflate';
import assert from 'node:assert/strict';
import {stress} from './stress.mjs';
import {session} from './session.mjs';
const auth=process.argv.includes('--session');
const large=process.argv.includes('--stress');

const pkg=JSON.parse(readFileSync('package.json'));
const files=unzipSync(readFileSync('release/'+pkg.name+'-v'+pkg.version+'.zip'));
const devices=['unit:10','unit:11','group:20','group:21'].map((id,i)=>({id:i+1,name:'Test '+id,ident_uri:'dmr-'+id,grp:i%2?'east':'west'}));
const timestamp=Date.now()-100;
const calls=[['10','G20'],['11','G20'],['10','G21']].map(([entity,ref],i)=>({entity,ref,event:'ptt-enter',timestamp,uid:'e:'+i}));
for(let i=3;i<192;i++)calls.push({...calls[0],uid:'e:'+i});
const mock={
  hardwarekey:'fixture-gateway',
  me:{login:'test',roles:['admin'],groups:[]},device:devices,groups:['east','west'],
  devicehistory:[{id:1,dt:new Date(timestamp).toISOString(),event:'reg',device_id:1}],
  'module/entityhistory/log':calls.map((c,i)=>({...c,timestamp:timestamp-i,event:'voice',data:{to:c.ref,file:'sample-'+i+'.wav'}})),
  'module/entityhistory/usage':calls.map(c=>({...c,start_ts:timestamp}))
};
async function exercise(){
  const delay=window.setTimeout;
  let scheduled;
  window.setTimeout=(fn,ms,...args)=>{
    if(ms!==600000)return delay(fn,ms,...args);
    scheduled=fn;
    return 'refresh';
  };
  const clear=window.clearTimeout;
  window.clearTimeout=id=>{if(id==='refresh')scheduled=null;else clear(id);};
  const $=s=>document.querySelector(s);
  async function wait(s){
    for(let i=0;i<100;i++){
      if($(s))return;
      await new Promise(r=>setTimeout(r,25));
    }
    throw Error('Missing '+s+' '+$('#alert').textContent+' '+$('#progress').textContent+' '+$('#warnings').textContent);
  }
  function check(s,expected){
    if(!$(s)?.textContent.includes(expected))throw Error(s+' expected '+expected);
    if(document.body.scrollWidth>innerWidth||$('main').scrollWidth>$('main').clientWidth)throw Error('Horizontal overflow at '+innerWidth+' on '+location.hash);
  }
  function checkHeader(action){
    const header=$('#reportHeader');
    for(const id of ['title','snapshot','refresh','print','filters','pageFilters',action]){
      if(!header.querySelector('#'+id))throw Error('Missing header element '+id);
    }
    $('#filters').open=false;
    for(const id of ['snapshot',action,'scope','pageFilters']){
      const visible=$('#'+id).checkVisibility();
      if(visible!==['snapshot',action].includes(id))throw Error('Header collapse '+id+' '+action);
    }
    $('#filters').open=true;
  }
  try{
    await wait('#quick');
    checkHeader('quick');
    if(!$('#autoRefresh').checked||!$('#autoControl').title.includes('600'))throw Error('Refresh defaults');
    if(document.querySelectorAll('#board canvas').length!==5)throw Error('Chart count');
    if(!$('#dayChart tbody td').textContent.startsWith('Mon')||$('#dayMode').value!=='average')throw Error('Day defaults');
    for(const mode of ['peak','total']){
      $('#dayMode').value=mode;
      $('#dayMode').dispatchEvent(new Event('change'));
      const series=Chart.getChart($('#dayChart canvas')).data.datasets[0];
      if(series.data.reduce((a,b)=>a+b,0)!==192||series.label!==$('#dayMode').selectedOptions[0].text)throw Error('Day measure '+mode);
    }
    if(document.querySelectorAll('#dayChart tbody tr').length!==7)throw Error('Weekdays');
    $('#hourTalk').value='dmr-group:21';
    $('#hourTalk').dispatchEvent(new Event('change'));
    if([...document.querySelectorAll('#hourChart tbody td:last-child')].reduce((n,b)=>n+Number(b.textContent),0)!==1)throw Error('Hourly scope');
    if(!$('#controls #clearCache + #theme'))throw Error('Header cache action');
    $('#customise').click();
    const chart=$('[data-card=day] [data-setting=type]');
    chart.value='line';chart.dispatchEvent(new Event('change'));
    if(Chart.getChart($('#dayChart canvas')).config.type!=='line')throw Error('Chart type');
    $('[data-card=day] [data-step="1"]').click();
    if(!$('[data-card=hour]+[data-card=day]'))throw Error('Reorder');
    $('#customise').click();
    $('[data-card=day] [data-hide]').click();
    if(!scheduled)throw Error('Refresh not scheduled');
    const quick=$('#quick');
    scheduled();
    const loader=$('#loading .panel').getBoundingClientRect();
    const area=innerHeight>720?$('#results').getBoundingClientRect():{top:0,height:innerHeight};
    if(!loader.height||Math.abs(loader.top+loader.height/2-area.top-area.height/2)>1||
      Math.abs(loader.left+loader.width/2-innerWidth/2)>10||!$('#cancel').offsetHeight)throw Error('Loader position');
    await wait('#quick');
    if(!$('#loading').hidden)throw Error('Loader still visible');
    if(quick===$('#quick')||$('#dayChart'))throw Error('Refresh failed');
    $('#autoRefresh').click();
    if(scheduled)throw Error('Refresh still scheduled');
    check('.metrics button:nth-child(2) strong','192');
    const group=$('[name=group]'),talk=$('[name=talk]');
    talk.value='dmr-group:21';
    group.value='west';
    group.dispatchEvent(new Event('change',{bubbles:true}));
    if(talk.value!==''||talk.options.length!==2||talk.options[1].value!=='dmr-group:20')throw Error('Linked filters');
    $('#scope').requestSubmit();
    await wait('#quick');
    check('.metrics button:nth-child(2) strong','190');
    if($('#talkgroups tbody').rows.length!==1)throw Error('Talkgroup table scope');
    if(!$('.wide-radio')||$('#hourTalk').options.length!==2)throw Error('Narrowed scope');
    const main=$('main');
    main.scrollTop=main.scrollHeight;
    if(innerHeight>720&&($('header').getBoundingClientRect().top!==0||Math.abs($('footer').getBoundingClientRect().bottom-innerHeight)>1))throw Error('Fixed layout');
    main.scrollTop=0;
    if($('#nav .active').offsetHeight!==$('#nav').offsetHeight)throw Error('Nav height');
    const active=getComputedStyle($('#nav .active'));
    const expected=innerWidth===1280||innerWidth===390?'rgb(255, 255, 255)':'rgb(9, 40, 65)';
    if(active.color!==expected)throw Error('Active tab colour '+active.color);
    const fill=innerWidth===1280||innerWidth===390?'rgb(213, 34, 34)':'rgb(214, 242, 247)';
    if(active.backgroundColor!==fill||active.fontWeight!=='400')throw Error('Active tab styling');
    $('[name=talk]').value='dmr-group:20';
    $('#scope').requestSubmit();
    await wait('#quick');
    check('.metrics button:nth-child(2) strong','190');
    let download;
    HTMLAnchorElement.prototype.click=function(){download=this.href;};
    $('#quick').click();
    for(let i=0;!download&&i<50;i++)await new Promise(r=>setTimeout(r,25));
    const csv=await (await fetch(download)).text();
    if(!csv.includes('Test unit:10')||csv.includes('unit:11')||csv.includes('group:21'))throw Error('CSV scope');
    $('#groups tbody button').click();
    await wait('#events');
    checkHeader('signal');
    check('#events tbody','Test unit:10');
    // Simulate the media element without fetching a recording or requiring audio hardware.
    const audio=$('#audio');
    let paused=true,starts=0;
    Object.defineProperties(audio,{paused:{get:()=>paused},src:{writable:true,value:''}});
    audio.play=async()=>{paused=false;starts++;};
    audio.pause=()=>{paused=true;};
    const playable=document.querySelectorAll('#events tr[data-row-action]');
    const first=playable[0],second=playable[1];
    first.cells[0].click();
    if(paused||!first.classList.contains('playing')||$('#player').hidden)throw Error('Row playback');
    first.querySelector('a').addEventListener('click',e=>e.preventDefault());
    first.querySelector('a').click();
    first.querySelector('[data-action=details]').click();
    if(!$('#detail').open||paused||starts!==1)throw Error('Playback intercepted a control');
    $('#detail').close();
    first.cells[2].click();
    if(!paused||!$('#player').hidden)throw Error('Row stop');
    first.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    second.cells[0].click();
    if(starts!==3||first.classList.contains('playing')||!second.classList.contains('playing'))throw Error('Switch recording');
    second.querySelector('[data-action=play]').click();
    if(!paused)throw Error('Button stop');
    $('#next').click();
    second.cells[0].click();
    paused=true;audio.onended();
    if(!first.classList.contains('playing')||!audio.src.endsWith('sample-0.wav'))throw Error('Play Next must advance to newer calls');
    const atNewest=starts;
    paused=true;audio.onended();
    if(starts!==atNewest)throw Error('Play Next wrapped');
    $('#stop').click();
    const rows=$('#events .table-responsive');
    function checkLayout(){
      if(innerHeight<=720){
        if(document.documentElement.scrollHeight<=innerHeight||rows.scrollHeight>rows.clientHeight+1)throw Error('Short layout');
        return;
      }
      for(const el of [document.documentElement,main,$('#workspace'),$('#view')]){
        if(el.scrollHeight>el.clientHeight+1)throw Error('Outer scroll '+(el.id||el.tagName)+' at '+innerWidth);
      }
      if(rows.clientHeight<75||rows.scrollHeight<=rows.clientHeight)throw Error('Table height '+rows.clientHeight);
      if($('#eventsNext').getBoundingClientRect().bottom>$('footer').getBoundingClientRect().top)throw Error('Clipped pager');
    }
    checkLayout();
    rows.scrollTop=rows.scrollHeight;
    if(innerHeight>720&&!rows.scrollTop)throw Error('Rows cannot scroll');
    $('#eventsNext').click();
    if(rows.scrollTop||!$('#eventsNext').disabled)throw Error('Paging failed');
    $('#events tr[data-row-action]').cells[0].click();
    paused=true;audio.onended();
    if(!$('#eventsPrev').disabled||!$('#events tbody tr:last-child.playing'))throw Error('Play Next across pages');
    $('#stop').click();
    $('#next').click();
    $('#filters').open=false;
    checkLayout();
    $('#filters').open=true;
    $('#events tbody button').click();
    check('dialog[open]','Event Details');
    $('dialog').close();
    $('#signal').click();
    await wait('#measurements');
    check('#signalResult','(PTT) record: 190');
    location.hash='radios';
    await wait('#summary');
    checkHeader('refresh');
    check('#summary tbody','Test unit:10');
    location.hash='dashboard';
    await wait('#quick');
    if($('#dayChart'))throw Error('Lost collapse state');
    $('#reports').click();
    $('#reportList input[value=day]').click();
    if(!$('#dayChart canvas'))throw Error('Restore chart');
    if($('#dayMode').value!=='total')throw Error('Lost day measure');
    $('#restoreLayout').click();
    if(!$('[data-card=day]+[data-card=hour]'))throw Error('Reset');
    $('#logout').click();
    if(sessionStorage.getItem('history-express.views')||scheduled)throw Error('Logout state');
    parent.document.title='PASS '+innerWidth;
  }catch(e){parent.document.title='FAIL '+e.message;}
}
let pending;
const server=createServer((req,res)=>{
  const path=req.url.slice(1).split('?')[0];
  if(path==='pending'){pending=res;return;}
  if(path==='done'){pending.end();res.end();return;}
  if(path.startsWith('api/')){
    assert.equal(req.method,'GET');
    res.setHeader('Content-Type','application/json');
    const rows=mock[path.slice(4)];
    if(path.endsWith('/log')){
      const p=new URL(req.url,'http://localhost').searchParams;
      return res.end(JSON.stringify(rows.filter(r=>r.timestamp>=+p.get('from')&&r.timestamp<=+p.get('to'))));
    }
    return res.end(JSON.stringify(rows));
  }
  if(path==='frame'){
    const width=Number(new URL(req.url,'http://localhost').searchParams.get('width'));
    // The synthetic server exercises one browser at a time.
    if(width===1280||width===390){
      files._settings=Buffer.from('[brand]\ncolor.accent.main=#314990\ncolor.accent.secondary=#d52222');
    }else delete files._settings;
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end(`<!doctype html><title>Running</title><img hidden src="/pending"><iframe width="${width}" height="${width===1280?640:850}" src="/"></iframe>`);
  }
  if(!path){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    const script=auth?'('+session+')()':large?'('+stress+')()':'('+exercise+')().finally(()=>fetch("/done"))';
    return res.end(strFromU8(files['index.html']).replace('</body>','<script>'+script+'</script></body>'));
  }
  if(!files[path]){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'application/octet-stream');
  res.end(files[path]);
});
server.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
try{
  for(const width of auth?[1366,320]:large?[1366]:[1366,1280,1181,768,390,320]){
    const {stdout}=await promisify(execFile)(process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      ['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+mkdtempSync(join(tmpdir(),'hx-')),
       '--window-size='+width+',860','--dump-dom','http://127.0.0.1:'+server.address().port+'/frame?width='+width],{timeout:large?120000:20000});
    const result=stdout.match(/<title>(.*?)<\/title>/)?.[1];
    if(large){
      console.log('7d pages, total cold pages, cold ms, reload pages, reload ms',result);
      assert.match(result,/^PASS /);
    }else{console.log(width,result);assert.equal(result,'PASS '+width);}
  }
}finally{server.close();}
