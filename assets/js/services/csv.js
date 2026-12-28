export function csvCell(value){
  let s=String(value??'');
  if(typeof value==='string' && /^[\s\u0000-\u001f]*[=+@-]/.test(s)) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
export function csvText(headers,rows){
  return '\ufeff'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');
}
export function download(name,headers,rows){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([csvText(headers,rows)],{type:'text/csv;charset=utf-8'}));
  link.download=name+'.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
