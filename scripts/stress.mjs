// Runs inside the packaged smoke-test frame, with generated data only.
export async function stress(){
  const $=s=>document.querySelector(s);
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const previous=JSON.parse(sessionStorage.getItem('stress')||'null');
  let pages=0,restricted=false,preview=false,downloaded=0;
  const native=window.fetch.bind(window);
  const count=266000;
  const now=previous?.now||Date.now();
  const step=Math.floor(89*86400000/count);
  const started=performance.now();
  window.fetch=async(path,options)=>{
    if(path==='/api/me'&&restricted)return Response.json({login:'test',roles:['user'],groups:['east']});
    if(path==='/api/devicehistory'||String(path).startsWith('/api/devicehistory?'))return Response.json([]);
    if(!String(path).startsWith('/api/module/entityhistory/log?'))return native(path,options);
    pages++;
    const p=new URL(path,location.href).searchParams;
    const first=Math.max(0,Math.ceil((now-+p.get('to'))/step)) + Number(p.get('offset'));
    const last=Math.min(count-1,Math.floor((now-+p.get('from'))/step));
    const rows=[];
    for(let i=first;i<=last&&rows.length<1000;i++){
      rows.push({event:'voice',uid:'o:'+i,timestamp:now-i*step,entity:'10',data:{to:'G20',duration:1,file:'sample.wav'}});
    }
    downloaded+=rows.length;
    return Response.json(rows);
  };
  async function ready(){
    for(let i=0;i<2400;i++){
      if($('#quick')&&$('#loading').hidden)return;
      if($('#loading.preview')&&$('.metrics')&&!$('#quick')&&!$('#coverage').hidden&&$('#progressFill').style.width)preview=true;
      if($('#loading').hidden&&$('#alert').textContent)throw Error($('#alert').textContent);
      await delay(25);
    }
    throw Error('Timeout '+$('#warnings').textContent);
  }
  const total=()=>Number($('.metrics button:nth-child(2) strong').textContent.replaceAll(',',''));
  try{
    await ready();
    if(!previous){
      const first=pages;
      const period=$('[name=period]');
      period.value='90';
      period.dispatchEvent(new Event('change',{bubbles:true}));
      $('#scope').requestSubmit();
      await ready();
      if(!preview||total()!==count||downloaded>count+200)throw Error('Cold load '+total()+' downloaded '+downloaded+' preview '+preview);
      sessionStorage.setItem('stress',JSON.stringify({now,first,pages,ms:Math.round(performance.now()-started)}));
      location.reload();
      return;
    }
    const warm=pages,ms=Math.round(performance.now()-started);
    if(total()!==count||warm>2)throw Error('Warm load '+total()+' pages '+warm);
    for(const [route,selector] of [['report','#events'],['radios','#summaryCsv'],['dashboard','#quick']]){
      location.hash=route;
      for(let i=0;i<500&&!$(selector);i++)await delay(25);
      if(!$(selector)||downloaded>100)throw Error('Period reloaded or missing on '+route+' '+downloaded);
    }
    const afterSummary=pages;
    const group=$('[name=group]');
    group.value='west';
    group.dispatchEvent(new Event('change',{bubbles:true}));
    $('#scope').requestSubmit();
    await ready();
    if(total()!==count||pages!==afterSummary)throw Error('Filter caused history reads');
    group.value='*';
    group.dispatchEvent(new Event('change',{bubbles:true}));
    $('#scope').requestSubmit();
    await ready();
    restricted=true;
    $('#refresh').click();
    await ready();
    if(total()||$('#scope [name=talk]').options.length!==2)throw Error('ACL leak');
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('intaverge-history-express');
      req.onsuccess=()=>resolve(req.result);req.onerror=reject;
    });
    const windows=()=>new Promise((resolve,reject)=>{
      const req=db.transaction('windows').objectStore('windows').getAll();
      req.onsuccess=()=>resolve(req.result);req.onerror=reject;
    });
    const stored=await windows();
    if(!stored.length||stored.some(x=>x.length))throw Error('Restricted cache');
    window.confirm=()=>true;
    $('#clearCache').click();
    await delay(100);
    if((await windows()).length)throw Error('Cache not cleared');
    db.close();
    parent.document.title='PASS '+[previous.first,previous.pages,previous.ms,warm,ms].join(',');
  }catch(e){parent.document.title='FAIL '+e.message;}
  await native('/done');
}
