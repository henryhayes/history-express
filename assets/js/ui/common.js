export const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
export const $=id=>document.getElementById(id);
export const options=(pairs,selected)=>pairs.map(([k,v])=>`<option value="${esc(k)}" ${String(k)===String(selected)?'selected':''}>${esc(v)}</option>`).join('');
export const btn=(id,label,style='outline-primary')=>`<button type="button" id="${id}" class="btn btn-sm btn-${style}">${label}</button>`;
export const fmt=n=>n.toLocaleString('en-GB');
export const iso=ms=>ms?new Date(ms).toISOString():'';
export function settings(text){
  const config=Object.create(null);
  let section='';
  for(let line of text.split(/\r?\n/)){
    line=line.trim();
    if(!line||/^[;#]/.test(line))continue;
    if(line.startsWith('[')){section=line.slice(1,-1).trim();continue;}
    const i=line.indexOf('=');
    if(i>0)config[section+'.'+line.slice(0,i).trim()]=line.slice(i+1).trim();
  }
  return config;
}
export async function configure(){
  const cfg={};
  for(const path of ['_settings.default','_settings']){
    const r=await fetch('./'+path,{cache:'no-store'});
    if(r.ok)Object.assign(cfg,settings(await r.text()));
    else if(path.endsWith('.default'))throw Error('Unable to load default settings.');
  }
  document.title=$('name').textContent=cfg['brand.name']||'History Express';
  $('subtitle').textContent=cfg['brand.subtitle']||'';
  for(const [id,key,prop] of [['logo','logo','src'],['icon','icon','href']]){
    const path=cfg['brand.'+key];
    if(path&&new URL(path,location.href).origin===location.origin)$(id)[prop]=path;
  }
  for(const [name,key] of [['navy','accent.main'],['accent','accent.secondary'],['ink','text']]){
    const value=cfg['brand.color.'+key];
    if(/^#[\da-f]{6}$/i.test(value))document.documentElement.style.setProperty('--'+name,value);
  }
  return cfg;
}
