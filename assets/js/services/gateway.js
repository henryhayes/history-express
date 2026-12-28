// Session operations are the only non-reporting requests.
export class SessionExpired extends Error {}
export class GatewayUnavailable extends Error {}
export async function request(path,options={}) {
  let response;
  try{
    response=await fetch('/api/'+path,{credentials:'same-origin',cache:'no-store',...options});
  }catch(error){
    if(error.name==='AbortError')throw error;
    throw new GatewayUnavailable('Could not reach the Gateway.');
  }
  if(response.status===401||(['me','login'].includes(path)&&response.status===403)
    ||(path==='login'&&response.status===400))throw new SessionExpired('Sign in to continue.');
  if(response.status>=500)throw new GatewayUnavailable('Gateway request failed ('+response.status+').');
  if(!response.ok) throw new Error(`Gateway request failed (${response.status}).`);
  return response;
}
export async function json(path, signal) {
  const data=await (await request(path,{signal})).json();
  if(!data || data.error) throw new Error('Gateway data unavailable.');
  return data;
}
export async function list(path,signal) {
  const items=await json(path,signal);
  if(!Array.isArray(items)) throw new Error('Expected a Gateway list.');
  return items;
}
export async function currentUser(signal){
  const response=await request('me',{signal});
  const body=await response.text();
  if(!body.trim())throw new SessionExpired();
  let user;
  try{user=JSON.parse(body);}
  catch{throw new GatewayUnavailable('Unexpected Gateway session response.');}
  if(!user?.login)throw new SessionExpired();
  return user;
}
export async function login(login,password,signal){
  try{
    await request('login',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({login,password})});
  }catch(e){
    if(e instanceof SessionExpired)throw new SessionExpired('Check your username and password.');
    throw e;
  }
}
export const logout=()=>request('logout');
export function recording(file){
  if(!file || /[/\\\x00-\x1f]/.test(file) || /^\.+$/.test(file)) return '';
  return '/api/recordings/'+encodeURIComponent(file);
}
export function propagate(error){
  if(error instanceof SessionExpired || error.name==='AbortError') throw error;
}
