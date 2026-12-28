import {request,propagate} from './gateway.js';

export const day=86400000;
const schema=1;
const stores=['owners','windows','summaries'];
const userRange=login=>IDBKeyRange.bound([login],[login,[]]);
let pending;

export function identity(hardware,user,dir){
  // IndexedDB is already per origin. Detect replaced gateways and changes to
  // both sides of the ACL, including a reused DMR number or reassigned group.
  const devices=[...dir.byId.values()].map(d=>[+d.id,d.ident_uri,d.grp||'']).sort((a,b)=>a[0]-b[0]);
  return JSON.stringify([schema,hardware,user.login,[...(user.roles||[])].sort(),[...(user.groups||[])].sort(),devices]);
}

function open(){
  if(!pending)pending=new Promise((resolve,reject)=>{
    const req=indexedDB.open('intaverge-history-express',schema);
    req.onupgradeneeded=()=>{
      for(const name of stores)req.result.createObjectStore(name);
    };
    req.onsuccess=()=>{
      req.result.onversionchange=()=>{req.result.close();pending=null;};
      resolve(req.result);
    };
    req.onerror=req.onblocked=()=>reject(Error('History storage unavailable.'));
  });
  return pending;
}

// Resolve on commit, including quota errors which can follow a successful put.
function transaction(db,mode,action){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,mode);
    let value;
    tx.oncomplete=()=>resolve(value);
    tx.onabort=()=>reject(tx.error||Error('History transaction aborted.'));
    action(tx.objectStore('owners'),tx.objectStore('windows'),tx.objectStore('summaries'),result=>{value=result;});
  });
}
export async function clearHistory(login){
  const db=await open();
  await transaction(db,'readwrite',(owners,windows,summaries)=>{
    owners.delete(login);
    windows.delete(userRange(login));
    summaries.delete(login);
  });
}

export async function bindHistory(cfg,{user,dir},signal){
  const days=Number(cfg['cache.retention.days']??365);
  if(cfg['cache.enabled']==='off'||!(days>0&&Number.isInteger(days)))return null;
  try{
    const hardware=(await (await request('hardwarekey',{signal})).text()).trim();
    if(!hardware||hardware.startsWith('<'))throw Error('Unknown Gateway');
    const {login}=user,owner=identity(hardware,user,dir),db=await open();
    const cutoff=Date.now()-days*day;
    signal.throwIfAborted();
    await transaction(db,'readwrite',(owners,windows,summaries)=>{
      const old=owners.get(login);
      old.onsuccess=()=>{
        if(old.result!==owner){
          windows.delete(userRange(login));
          summaries.delete(login);
          owners.put(owner,login);
        }
      };
      const keys=windows.openKeyCursor();
      keys.onsuccess=()=>{
        const cursor=keys.result;
        if(!cursor)return;
        if(cursor.key[1]<cutoff)windows.delete(cursor.key);
        cursor.continue();
      };
      const snapshots=summaries.openCursor();
      snapshots.onsuccess=()=>{
        const cursor=snapshots.result;
        if(!cursor)return;
        if(cursor.value.at<cutoff)cursor.delete();
        cursor.continue();
      };
    });
    function access(mode,callback){
      return transaction(db,mode,(owners,windows,summaries,done)=>{
        const check=owners.get(login);
        check.onsuccess=()=>{
          if(check.result!==owner){done(null);return;}
          const req=callback(windows,summaries);
          req.onsuccess=()=>done(req.result);
        };
      });
    }
    return {
      cutoff,owner,
      keys:()=>access('readonly',w=>w.getAllKeys(userRange(login))),
      read:key=>access('readonly',w=>w.get(key)),
      save:(start,end,events,at)=>access('readwrite',w=>{
        const keys=w.getAllKeys(IDBKeyRange.bound([login,Math.min(start,end-day)],[login,end]));
        // Consolidate small overlapping live refreshes into at most a day's
        // data so an unattended kiosk doesn't build thousands of tiny keys.
        keys.addEventListener('success',()=>{
          let previous;
          for(const k of keys.result){
            if(k[3]>at||k[2]>end)continue;
            if(k[1]>=start)w.delete(k);
            else if(k[2]>=start&&k[1]>=end-day)previous=k;
          }
          if(!previous){w.put(events,[login,start,end,at]);return;}
          const old=w.get(previous);
          old.onsuccess=()=>{
            if(old.result&&old.result.length+events.length<=16000){
              w.delete(previous);
              w.put(events.concat(old.result.filter(row=>row.at<start)),[login,previous[1],end,at]);
            }else w.put(events,[login,start,end,at]);
          };
        });
        return keys;
      }),
      snapshot:()=>access('readonly',(_,s)=>s.get(login)),
      saveSnapshot:value=>access('readwrite',(_,s)=>s.put(value,login))
    };
  }catch(error){
    propagate(error);
    return {unavailable:true};
  }
}

// Store normalised events once, never directory objects, raw gateway pages,
// audio or records rejected by the directory. Resolve current aliases on read.
export function pack(events){
  return events.map(({radio,target,...event})=>({...event,sourceId:radio.id,targetId:target?.id}));
}
export function unpack(rows,dir,start,end){
  const result=[];
  for(const {sourceId,targetId,...event} of rows){
    if(event.at<start||event.at>=end)continue;
    const radio=dir.byId.get(+sourceId),target=dir.byId.get(+targetId);
    if(!radio||(targetId!=null&&!target))continue;
    result.push({...event,radio,target});
  }
  return result;
}

// Partition [start,end) into disjoint spans. Newer observations supersede
// older overlapping windows, including corrections and empty responses.
export function plan({start,end},keys,now){
  const tail=600000;
  const fresh=Math.floor((now-tail)/tail)*tail;
  const windows=keys.map(key=>({key,start:Math.max(start,key[1]),end:Math.min(end,key[2],fresh)}))
    .filter(w=>w.start<w.end);
  const edges=[...new Set([start,end,...windows.flatMap(w=>[w.start,w.end])])].sort((a,b)=>b-a);
  windows.sort((a,b)=>b.key[3]-a.key[3]);
  const spans=[];
  for(let i=1;i<edges.length;i++){
    const a=edges[i],b=edges[i-1];
    const key=windows.find(w=>w.start<=a&&w.end>=b)?.key;
    if(spans.length&&spans.at(-1).key===key)spans.at(-1).start=a;
    else spans.push({start:a,end:b,key});
  }
  return spans;
}
