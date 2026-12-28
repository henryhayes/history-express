// Exercise the packaged entry point before the first session check.
export async function session(){
  const $=s=>document.querySelector(s);
  const native=window.fetch.bind(window);
  let state='guest',attempts=0,historyReads=0;
  let failure='';
  window.addEventListener('unhandledrejection',e=>failure=String(e.reason));
  window.addEventListener('error',e=>failure=e.message);
  location.hash='report';
  window.fetch=async(path,opts)=>{
    if(path==='/api/me'){
      if(state==='down')return new Response(null,{status:503});
      if(state==='guest')return new Response(null,{status:401});
      return Response.json({login:'tester',roles:['user'],groups:['west']});
    }
    if(path==='/api/login'){
      const data=JSON.parse(opts.body);
      if(opts.method!=='POST'||data.login!=='tester'||!data.password)throw Error('Invalid submission');
      if(!attempts++)return new Response(null,{status:401});
      state='active';
      return Response.json({login:data.login});
    }
    if(path==='/api/logout'){state='guest';return new Response(null,{status:204});}
    if(String(path).includes('history'))historyReads++;
    if(String(path).startsWith('/api/devicehistory?')){
      const now=Date.now()-60000;
      return Response.json([1,2].map(id=>({id,device_id:1,event:'reg',dt:new Date(now+id).toISOString()})));
    }
    return native(path,opts);
  };
  async function wait(selector){
    for(let i=0;i<160;i++){
      if($(selector)?.checkVisibility())return;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    throw Error('Missing '+selector+' '+failure+' '+$('#alert').textContent+' '+document.body.innerText.slice(0,150));
  }
  function submit(){
    $('#signIn [name=login]').value='tester';
    $('#signIn [name=password]').value=String(Math.random());
    $('#signIn').requestSubmit();
  }
  try{
    await wait('#signIn button');
    if(historyReads||!$('#workspace').hidden)throw Error('Anonymous report');
    submit();
    await wait('#loginError:not([hidden])');
    if($('#signIn [name=password]').value||historyReads)throw Error('Failed sign in');
    submit();
    await wait('#events tbody');
    if($('[name=talk]').options.length!==2||$('#events tbody').textContent.includes('unit:11'))throw Error('Restricted access');
    for(const [type,name] of [['rereg','Still Online'],['reg','Registration']]){
      $('#event').value=type;
      $('#event').dispatchEvent(new Event('input',{bubbles:true}));
      if($('#events tbody').rows.length!==1||!$('#events tbody').textContent.includes(name))throw Error('Registration filter '+type);
      $('#events tbody td').click();
      if(!$('#player').hidden)throw Error('Non-recording playback');
    }
    state='guest';
    $('#refresh').click();
    await wait('#signIn button');
    if($('#events')||location.hash!=='#report')throw Error('Session expiry');
    submit();
    await wait('#events tbody');
    state='guest';
    document.dispatchEvent(new Event('visibilitychange'));
    await wait('#signIn button');
    if($('#events'))throw Error('Expired session on return');
    submit();
    await wait('#events tbody');
    state='down';
    $('#refresh').click();
    await wait('#retry');
    state='active';
    $('#retry').click();
    await wait('#events tbody');
    $('#logout').click();
    await wait('#signIn button');
    parent.document.title='PASS '+innerWidth;
  }catch(error){parent.document.title='FAIL '+error.message.replace(/\s+/g,' ');}
  await native('/done');
}
