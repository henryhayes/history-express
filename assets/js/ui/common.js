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
// Relative luminance for the six-digit sRGB colours accepted by configure().
function luminance(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(pair=>{
    const c=parseInt(pair,16)/255;
    return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4;
  });
  return 0.2126*r+0.7152*g+0.0722*b;
}
export function navText(background,preferred){
  const bg=luminance(background)+0.05;
  const fg=luminance(preferred)+0.05;
  if(Math.max(bg,fg)/Math.min(bg,fg)>=4.5)return preferred;
  return 1.05/bg>=bg/0.05?'#ffffff':'#000000';
}
export function navFill(accent){
  if(1.05/(luminance(accent)+0.05)>=4.5)return accent;
  // Soften bright accents against the white header before choosing the ink.
  return '#'+accent.slice(1).match(/../g).map(pair=>
    Math.round(255*.84+parseInt(pair,16)*.16).toString(16)).join('');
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
  const root=document.documentElement;
  const colors=getComputedStyle(root);
  const main=colors.getPropertyValue('--navy').trim();
  const accent=colors.getPropertyValue('--accent').trim();
  root.style.setProperty('--nav-text',navText('#ffffff',main));
  const fill=navFill(accent);
  root.style.setProperty('--nav-fill',fill);
  root.style.setProperty('--nav-active-text',navText(fill,main));
  return cfg;
}
