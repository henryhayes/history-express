export const numeric=d=>d.ident_uri.split(':')[1];
export const groupOf=d=>String(d.grp||'');
export const groupName=d=>groupOf(d)||'Ungrouped';
export const byName=(a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
export const key=value=>{
  const id=String(value??'');
  if(/^G\d+$/i.test(id)) return 'dmr-group:'+Number(id.slice(1));
  return /^\d+$/.test(id)?'dmr-unit:'+Number(id):id;
};
export function directory(rows,user){
  const groups=new Set(user.groups||[]);
  const restricted=groups.size>0 && !(Array.isArray(user.roles)&&user.roles.includes('admin'));
  const visible=rows.filter(d=>/^dmr-(unit|group):\d+$/.test(d.ident_uri) && (!restricted||groups.has(d.grp)))
    .map(d=>({...d,name:d.name||d.ident_uri})).sort(byName);
  const radios=visible.filter(d=>d.ident_uri.startsWith('dmr-unit:'));
  const talks=visible.filter(d=>d.ident_uri.startsWith('dmr-group:'));
  return {radios,talks,byId:new Map(visible.map(d=>[Number(d.id),d])),byUri:new Map(visible.map(d=>[d.ident_uri,d])),
    groups:[...new Set(visible.map(groupOf))].sort((a,b)=>Number(!a)-Number(!b)||a.localeCompare(b))};
}
export function inGroup(device,group){
  return group==null||group==='*'||groupOf(device)===group;
}
export const talksInGroup=(dir,group)=>dir.talks.filter(t=>inGroup(t,group));
export const matchesScope=(event,scope)=>inGroup(event.radio,scope.group)
  && (!event.target||inGroup(event.target,scope.group))
  && (!scope.talk||event.target?.ident_uri===scope.talk);
