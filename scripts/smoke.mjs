import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {unzipSync,strFromU8} from 'fflate';
import assert from 'node:assert/strict';

const pkg=JSON.parse(readFileSync('package.json'));
const files=unzipSync(readFileSync('release/'+pkg.name+'-v'+pkg.version+'.zip'));
const devices=['unit:10','unit:11','group:20','group:21'].map((id,i)=>({id:i+1,name:'Test '+id,ident_uri:'dmr-'+id,grp:i%2?'east':'west'}));
const timestamp=Date.now()-100;
const calls=[['10','G20'],['11','G20'],['10','G21']].map(([entity,ref],i)=>({entity,ref,event:'ptt-enter',timestamp,uid:'e:'+i}));
const mock={
  me:{login:'test',roles:['admin'],groups:[]},device:devices,groups:['east','west'],
  devicehistory:[{id:1,dt:new Date(timestamp).toISOString(),event:'reg',device_id:1}],
  'module/entityhistory/log':calls,
  'module/entityhistory/usage':calls.map(c=>({...c,start_ts:timestamp}))
};
async function exercise(){
  const $=s=>document.querySelector(s);
  async function wait(s){
    for(let i=0;i<100;i++){
      if($(s))return;
      await new Promise(r=>setTimeout(r,25));
    }
    throw Error('Missing '+s+' '+$('#alert').textContent);
  }
  function check(s,expected){
    if(!$(s)?.textContent.includes(expected))throw Error(s+' expected '+expected);
    if(document.body.scrollWidth>innerWidth)throw Error('Horizontal overflow at '+innerWidth+' on '+location.hash);
  }
  try{
    await wait('#quick');
    check('.metrics button:nth-child(2) strong','3');
    $('[name=group]').value='west';
    $('[name=talk]').value='dmr-group:20';
    $('#scope').requestSubmit();
    await wait('#quick');
    check('.metrics button:nth-child(2) strong','1');
    let download;
    HTMLAnchorElement.prototype.click=function(){download=this.href;};
    $('#quick').click();
    for(let i=0;!download&&i<50;i++)await new Promise(r=>setTimeout(r,25));
    const csv=await (await fetch(download)).text();
    if(!csv.includes('Test unit:10')||csv.includes('unit:11')||csv.includes('group:21'))throw Error('CSV scope');
    $('#groups tbody button').click();
    await wait('#events');
    check('#events tbody','Test unit:10');
    $('#events tbody button').click();
    check('dialog[open]','Event details');
    $('dialog').close();
    location.hash='radios';
    await wait('#summary');
    check('#summary tbody','Test unit:10');
    parent.document.title='PASS '+innerWidth;
  }catch(e){parent.document.title='FAIL '+e.message;}
}
const server=createServer((req,res)=>{
  const path=req.url.slice(1).split('?')[0];
  if(path.startsWith('api/')){
    assert.equal(req.method,'GET');
    res.setHeader('Content-Type','application/json');
    return res.end(JSON.stringify(mock[path.slice(4)]));
  }
  if(path==='frame'){
    const width=Number(new URL(req.url,'http://localhost').searchParams.get('width'));
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end(`<!doctype html><title>Running</title><iframe width="${width}" height="850" src="/"></iframe>`);
  }
  if(!path){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end(strFromU8(files['index.html']).replace('</body>','<script>('+exercise+')()</script></body>'));
  }
  if(!files[path]){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'application/octet-stream');
  res.end(files[path]);
});
server.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
try{
  for(const width of [1366,390]){
    const {stdout}=await promisify(execFile)(process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
      ['--headless','--disable-gpu','--no-first-run','--disable-background-networking','--user-data-dir='+mkdtempSync(join(tmpdir(),'hx-')),
       '--window-size='+width+',860','--virtual-time-budget=7000','--dump-dom','http://127.0.0.1:'+server.address().port+'/frame?width='+width],{timeout:20000});
    const result=stdout.match(/<title>(.*?)<\/title>/)?.[1];
    console.log(width,result);assert.equal(result,'PASS '+width);
  }
}finally{server.close();}
