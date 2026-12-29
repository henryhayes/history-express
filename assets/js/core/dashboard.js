import {pad,weekdays,reportingDate} from './dates.js';

export const dayModes={average:'Average Calls per Day',total:'Total Calls',peak:'Peak Daily Calls'};

function weekdaySeries({stats,calendar,bounds,dayMode='average'}){
  const buckets=weekdays.map(()=>({count:0,peak:0,date:null}));
  const last=reportingDate(bounds.end-1,calendar.minutes);
  // Walk local reporting dates, including quiet days and both partial endpoints.
  for(const d=reportingDate(bounds.start,calendar.minutes);d<=last;d.setDate(d.getDate()+1)){
    const bucket=buckets[d.getDay()],calls=stats.daily.get(+d)||0;
    bucket.count++;
    if(calls>bucket.peak){bucket.peak=calls;bucket.date=new Date(d);}
  }
  return buckets.map((_,i)=>{
    const day=(calendar.first+i)%7,name=weekdays[day].slice(0,3);
    const {count,peak,date}=buckets[day],total=stats.days.get(day)||0;
    if(!count)return [name,null,'Outside selected period'];
    const days=count+' reporting '+(count===1?'day':'days');
    if(dayMode==='peak')return [name,peak,date?date.toLocaleDateString('en-GB'):days];
    if(dayMode==='total')return [name,total,days];
    return [name,Number((total/count).toFixed(2)),total.toLocaleString('en-GB')+' calls across '+days];
  });
}

export const widths=[[3,'Quarter'],[4,'Third'],[6,'Half'],[8,'Two Thirds'],[9,'Three Quarters'],[12,'Full']];
export const heights={auto:'Automatic',compact:'Compact',standard:'Standard',tall:'Tall'};
export const chartTypes={horizontal:'Horizontal Bar',vertical:'Vertical Bar',table:'Table',doughnut:'Doughnut',line:'Line',area:'Area'};
const rankings=['horizontal','vertical','table'];
const comparisons=[...rankings,'doughnut'];
const timeline=['vertical','line','area'];
const ranked=items=>items.filter(([,n])=>n).sort((a,b)=>b[1]-a[1]);

// Each series consumes the existing scoped counters only. No report owns a network request.
export const reports=[
  {id:'overview',title:'Overview',width:12,render:'metrics'},
  {id:'radio',title:'Calls by Radio',width:4,types:rankings,
    series:({stats,top})=>ranked([...stats.radios.values()].map(r=>[r.device.name,r.calls])).slice(0,top)},
  {id:'talkgroup',title:'Calls by Talkgroup',width:4,types:comparisons,
    available:s=>s.talks.length>1,series:({stats})=>ranked(stats.talks.map(r=>[r.device.name,r.calls]))},
  {id:'devicegroup',title:'Calls by Device Group',width:4,types:comparisons,
    available:s=>s.groups.length>1,series:({stats})=>ranked(stats.groups.map(r=>[r.group||'Ungrouped',r.calls]))},
  {id:'day',title:'Calls by Day',width:6,types:timeline,series:weekdaySeries,
    measure:ctx=>dayModes[ctx.dayMode]||dayModes.average},
  {id:'hour',title:'Calls by Hour',width:6,types:timeline,
    series:({stats,calendar,hourTalk})=>{
      const counts=hourTalk?stats.talks.find(t=>t.device.ident_uri===hourTalk)?.hours:stats.hours;
      return Array.from({length:24},(_,i)=>{
        const h=(Math.floor(calendar.minutes/60)+i)%24;
        return [pad(h)+':00',counts?.get(h)||0];
      });
    }},
  {id:'talkgroup.details',title:'Talkgroup Details',width:12,render:'talkgroups'},
  {id:'devicegroup.details',title:'Device Group Details',width:12,render:'groups'}
];
const ids=reports.map(r=>r.id);
export function layout(config,saved){
  const editable=config['dashboard.customise']!=='off';
  const configured=(config['dashboard.preference.layout']||'').split(',').map(v=>v.trim());
  const order=editable&&Array.isArray(saved?.order)?saved.order:configured;
  const cards={};
  for(const r of reports){
    const [size,height]=(config['dashboard.layout.'+r.id]||'').split(',').map(v=>v.trim());
    const previous=editable?saved?.cards?.[r.id]:null;
    const validWidth=n=>widths.some(([w])=>w===n);
    cards[r.id]={
      width:[previous?.width,Number(size),r.width].find(validWidth),
      height:[previous?.height,height,'auto'].find(h=>Object.hasOwn(heights,h)),
      type:[previous?.type,config['dashboard.charts.'+r.id],r.types?.[0]].find(t=>r.types?.includes(t)),
      hidden:typeof previous?.hidden==='boolean'?previous.hidden:config['dashboard.cards.'+r.id]==='off'
    };
  }
  return {editable,order:[...new Set([...order.filter(id=>ids.includes(id)),...ids])],cards};
}
export function move(order,source,target){
  const next=order.slice(),from=order.indexOf(source),to=order.indexOf(target);
  if(from>=0&&to>=0)next.splice(to,0,...next.splice(from,1));
  return next;
}
