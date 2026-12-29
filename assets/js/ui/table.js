import {esc,$,options,btn,fmt} from './common.js';
import {download} from '../services/csv.js';

export const col=(title,get,render,extra={})=>({title,get,render,...extra});
export function exportTable(name,columns,rows){
  const fields=columns.filter(c=>c.csv!==false);
  download(name,fields.map(c=>c.title),rows.map(r=>fields.map(c=>(c.csv||c.get)(r))));
}
const compare=new Intl.Collator('en-GB',{numeric:true,sensitivity:'base'});
export function table(ctx,id,title,columns,data,defaults={},action){
  const state=ctx.tables[id]??={sort:defaults.sort||0,desc:!!defaults.desc,page:0,
    size:defaults.size||100,hidden:columns.flatMap(c=>c.hidden?[c.title]:[])};
  const viewport=()=>host.querySelector('.table-responsive');
  const host=$(id);
  host.className='panel mb-3';
  host.innerHTML=`<div class="tools"><h2 class="me-auto">${esc(title)} <small>${fmt(data.length)}</small></h2>
    <div class="dropdown"><button class="btn btn-sm btn-outline-primary dropdown-toggle" data-bs-toggle="dropdown" data-bs-auto-close="outside">Columns</button>
    <div class="dropdown-menu dropdown-menu-end">${columns.map((c,i)=>`<label class="text-nowrap"><input type="checkbox" class="form-check-input" value="${i}" ${state.hidden.includes(c.title)?'':'checked'}> ${esc(c.title)}</label>`).join('')}</div></div>
    ${ctx.csv?btn(id+'Csv','Download CSV'):''}</div>
    <div class="table-responsive"><table class="table table-hover align-middle mb-0"><thead></thead><tbody></tbody></table></div>
    <div class="tools paging"><select aria-label="Rows per page" class="form-select form-select-sm w-auto">${options([25,50,100,250].map(x=>[x,x+' rows']),state.size)}</select>
    <span class="me-auto"></span>${btn(id+'Prev','Previous')}${btn(id+'Next','Next')}</div>`;
  const body=host.querySelector('tbody'),head=host.querySelector('thead');
  let sorted;
  const visible=()=>columns.filter(c=>!state.hidden.includes(c.title));
  function draw(print=false){
    const fields=visible(),sort=columns[state.sort]||columns[0];
    if(!sorted)sorted=data.slice().sort((a,b)=>{
      const x=sort.get(a),y=sort.get(b);
      if(x==null||y==null)return Number(x==null)-Number(y==null);
      return (state.desc?-1:1)*(typeof x==='number'&&typeof y==='number'?x-y:compare.compare(x,y));
    });
    state.page=Math.max(0,Math.min(state.page,Math.ceil(sorted.length/state.size)-1));
    const start=print?0:state.page*state.size,end=print?sorted.length:Math.min(sorted.length,start+state.size);
    head.innerHTML='<tr>'+fields.map(c=>`<th aria-sort="${sort===c?(state.desc?'descending':'ascending'):'none'}"><button data-sort="${columns.indexOf(c)}">${esc(c.title)}${sort===c?(state.desc?' ↓':' ↑'):''}</button></th>`).join('')+'</tr>';
    body.innerHTML=sorted.slice(start,end).map((r,i)=>`<tr data-index="${start+i}">${fields.map(c=>'<td>'+(c.render?c.render(r):esc(c.get(r)??'—'))+'</td>').join('')}</tr>`).join('')||
      `<tr><td colspan="${fields.length}" class="text-center p-4">No results. Try a longer period or clear a filter.</td></tr>`;
    if(!print)defaults.onRows?.(body,sorted);
    host.querySelector('.paging span').textContent=sorted.length?`${fmt(start+1)}–${fmt(end)} of ${fmt(sorted.length)}`:'0 results';
    $(id+'Prev').disabled=!start;
    $(id+'Next').disabled=end===sorted.length;
    host.querySelector('.paging').hidden=data.length<=25;
    if(ctx.csv)$(id+'Csv').disabled=!sorted.length;
  }
  head.onclick=e=>{
    const b=e.target.closest('[data-sort]');
    if(!b)return;
    const i=+b.dataset.sort;
    state.desc=i===state.sort&&!state.desc;state.sort=i;state.page=0;sorted=null;draw();viewport().scrollTop=0;
  };
  host.querySelector('.dropdown-menu').onchange=e=>{
    if(!e.target.checked&&visible().length===1){e.target.checked=true;return;}
    const name=columns[+e.target.value].title;
    state.hidden=e.target.checked?state.hidden.filter(x=>x!==name):[...state.hidden,name];draw();
  };
  host.querySelector('select').onchange=e=>{state.size=+e.target.value;state.page=0;draw();viewport().scrollTop=0;};
  $(id+'Prev').onclick=()=>{state.page--;draw();viewport().scrollTop=0;};
  $(id+'Next').onclick=()=>{state.page++;draw();viewport().scrollTop=0;};
  if(ctx.csv){
    $(id+'Csv').title='Export all matching rows and columns, including hidden columns';
    $(id+'Csv').onclick=()=>exportTable(ctx.filename(id),columns,sorted);
  }
  body.onclick=body.onkeydown=e=>{
    const row=e.target.closest('tr[data-index]');
    if(!row)return;
    const control=e.target.closest('button,a,input,select,textarea,label');
    if(e.type==='keydown'){
      if(control||!row.dataset.rowAction||!['Enter',' '].includes(e.key))return;
      e.preventDefault();
      if(e.repeat)return;
    }else if(!control&&!window.getSelection()?.isCollapsed)return;
    const kind=control?control.dataset.action:row.dataset.rowAction;
    if(kind)action?.(kind,sorted[+row.dataset.index],sorted);
  };
  ctx.print.set(id,draw);
  draw();
  viewport().scrollTop=state.scroll||0;
  viewport().onscroll=e=>state.scroll=e.target.scrollTop;
  return function reveal(item){
    const index=sorted.indexOf(item);
    if(index<0)return;
    const page=Math.floor(index/state.size);
    if(state.page!==page){state.page=page;draw();}
    const box=viewport(),bounds=box.getBoundingClientRect();
    const row=body.querySelector(`tr[data-index="${index}"]`).getBoundingClientRect();
    const top=bounds.top+head.offsetHeight;
    if(row.top<top)box.scrollTop+=row.top-top;
    else if(row.bottom>bounds.bottom)box.scrollTop+=row.bottom-bounds.bottom;
  };
}
