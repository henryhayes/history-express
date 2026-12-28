export function stamp(value){
  const ms=typeof value==='number'?value:Date.parse(value);
  return ms>0 && Number.isFinite(new Date(ms).getTime())?ms:null;
}
const dateFormat=new Intl.DateTimeFormat('en-GB',{dateStyle:'short',timeStyle:'medium'});
export const dateText=ms=>ms?dateFormat.format(ms):'Unknown';
export const pad=n=>String(n).padStart(2,'0');
export function localDay(date){
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
}
export const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function calendar(config={}){
  const day=config['app.day.start'];
  const week=weekdays.findIndex(d=>d.toLowerCase()===config['app.week.start']?.toLowerCase());
  const [h,m]=/^([01]\d|2[0-3]):[0-5]\d$/.test(day)?day.split(':').map(Number):[0,0];
  return {first:week<0?1:week,minutes:h*60+m};
}
const clock=n=>pad(Math.floor(n/60))+':'+pad(n%60);
export function reportingDate(now,minutes){
  const date=new Date(now);
  const earlier=date.getHours()*60+date.getMinutes()<minutes;
  date.setHours(12,0,0,0);
  if(earlier)date.setDate(date.getDate()-1);
  return date;
}
export function preset(period,now=new Date(),{first,minutes}=calendar()){
  const start=reportingDate(now,minutes),end=new Date(start);
  if(period==='yesterday'){
    start.setDate(start.getDate()-1);end.setDate(end.getDate()-1);
  }else if(period.endsWith('week')){
    start.setDate(start.getDate()-(start.getDay()+7-first)%7);
    if(period==='lastweek'){end.setTime(+start);end.setDate(end.getDate()-1);start.setDate(start.getDate()-7);}
  }else if(period.endsWith('month')){
    start.setDate(1);
    if(period==='lastmonth'){end.setDate(0);start.setMonth(start.getMonth()-1);}
  }else start.setDate(start.getDate()+1-Number(period));
  if(minutes)end.setDate(end.getDate()+1);
  return {from:localDay(start),to:localDay(end),after:clock(minutes),before:clock((minutes+1439)%1440)};
}
export function range({from,to,after,before},now=Date.now()){
  const start=+new Date(from+'T'+after),stop=+new Date(to+'T'+before)+60000;
  if(!(start>0 && start<stop && start<=now)) throw new Error('Choose a valid date range starting no later than now.');
  return {start,end:Math.min(stop,now+1)};
}
export function duration(seconds){
  if(seconds==null) return '—';
  if(seconds<60) return Number(seconds.toFixed(2))+' s';
  const s=Math.round(seconds);
  return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(pad).join(':');
}
