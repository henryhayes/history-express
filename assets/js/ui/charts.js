import {esc,fmt} from './common.js';

const charts=new Map();
export function destroyCharts(){
  for(const chart of charts.values())chart.destroy();
  charts.clear();
}
function palette(){
  const style=getComputedStyle(document.documentElement);
  return ['--accent','--title','--line','--muted'].map(k=>style.getPropertyValue(k).trim());
}
export function chart(host,report,ctx,card){
  charts.get(report.id)?.destroy();
  charts.delete(report.id);
  const pairs=report.series(ctx),kind=card.type;
  const labels=pairs.map(([name])=>name),values=pairs.map(([,n])=>n);
  const measure=report.measure?.(ctx)||'Calls';
  const title=report.measure?report.title+' · '+measure:report.title;
  if(report.measure){
    const heading=host.closest('section').querySelector('h2');
    heading.innerHTML=esc(report.title)+'<span class="d-none d-print-inline"> · '+esc(measure)+'</span>';
  }
  const table=`<table class="table table-sm align-middle mb-0"><caption class="visually-hidden">${title}</caption><thead><tr><th>${report.title.slice(9)}</th><th class="text-end">${measure}</th></tr></thead><tbody>${pairs.map(([k,n,hint])=>`<tr><td>${esc(k)}${hint?`<span class="visually-hidden"> · ${esc(hint)}</span>`:''}</td><td class="text-end">${n==null?'—':fmt(n)}</td></tr>`).join('')}</tbody></table>`;
  if(!pairs.length){host.innerHTML='<p class="hint mb-0">No calls in this period.</p>';return;}
  if(kind==='table'||!window.Chart){host.innerHTML=`<div class="table-responsive">${table}</div>`;return;}
  const [accent,text,grid,muted]=palette();
  const pie=kind==='doughnut',horizontal=kind==='horizontal',line=kind==='line'||kind==='area';
  const colors=values.map((_,i)=>i===0?accent:`hsl(${(204+137.5*(i-1))%360} 60% 47%)`);
  host.innerHTML=`<div class="plot"><canvas role="img" aria-label="${title}"></canvas></div><div class="visually-hidden">${table}</div>`;
  const category={grid:{display:false},ticks:{color:text,autoSkip:!horizontal,maxRotation:40,
    callback(value){
      const label=this.getLabelForValue(value);
      const max=horizontal?Math.max(10,Math.floor(this.chart.width/17)):18;
      return label.length>max?label.slice(0,max-1)+'…':label;
    }}};
  const number={beginAtZero:true,grace:'8%',grid:{color:grid},ticks:{precision:report.id==='day'&&ctx.dayMode==='average'?2:0,color:muted,maxTicksLimit:7}};
  const dataset={label:measure,data:values,barPercentage:.8,maxBarThickness:36,
    backgroundColor:pie?colors:line?accent+'33':accent,borderColor:pie?grid:accent,
    borderWidth:line?2:pie?1:0,borderRadius:line||pie?0:4,fill:kind==='area',pointBackgroundColor:accent,pointRadius:3};
  if(horizontal&&card.height==='auto')host.style.setProperty('--plot-height',Math.max(228,values.length*29+30)+'px');
  const instance=new Chart(host.querySelector('canvas'),{
    type:pie?'doughnut':line?'line':'bar',data:{labels,datasets:[dataset]},
    options:{animation:false,responsive:true,maintainAspectRatio:false,normalized:true,
      indexAxis:horizontal?'y':'x',interaction:{mode:'nearest',intersect:false},
      scales:pie?{}:horizontal?{x:number,y:category}:{x:category,y:number},
      plugins:{legend:{display:pie,position:'bottom',labels:{color:text,boxWidth:11}},
        tooltip:{callbacks:{label:item=>measure+' · '+fmt(item.raw),afterLabel:item=>pairs[item.dataIndex][2]||''}}}}
  });
  charts.set(report.id,instance);
}
