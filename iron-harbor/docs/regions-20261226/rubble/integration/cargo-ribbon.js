// Presentation only. Claims come from the encounter simulation; totals from the HUD.
const types=['scrap','shell','coil'];
export const PICKUP_MERGE_MS=1100;
const paths={
  scrap:'<path fill="#84bbf4" d="M2 10 12 4l10 4v7l-10 6-10-4z"/><path fill="#e2f5ff" d="m2 9 10-6 10 4-10 6z"/><path fill="#3678b1" d="m12 13 10-6v8l-10 6z"/><path d="m3 13 9 4 9-6" stroke="#143565" stroke-width="1.6" fill="none"/>',
  shell:'<path fill="#ffbf59" d="m12 1 10 6-2 11-8 5-8-5L2 7Z"/><path fill="#ffe6a8" d="M12 1 2 7l10 4 10-4Z"/><path fill="#ad6124" d="M12 11 22 7l-2 11-8 5Z"/><path fill="#ffe199" d="m8 9 4 2v8l-4-3Z"/>',
  coil:'<path fill="#ffa571" d="M4 5h16v14H4z"/><path fill="none" stroke="#af481a" stroke-width="1.7" d="M5 9h14M5 12h14M5 15h14"/><path stroke="#ffe8c4" stroke-width="3" stroke-linecap="round" d="M3 5h18M3 19h18"/><path d="M20 15q3 0 3 6" stroke="#ffc591" stroke-width="1.8" fill="none"/>'
};
export function mergePickups(prior,materials,now){
  const recent=prior&&now>=prior.at&&now-prior.at<PICKUP_MERGE_MS;
  const gains={};
  for(const k of types){
    const v=materials[k];
    const n=(recent?prior.gains[k]??0:0)+(Number.isSafeInteger(v)&&v>0?v:0);
    if(n)gains[k]=n;
  }
  return {at:now,gains};
}
export function pickupSummary(batch,total,names){
  const keys=types.filter(k=>batch.gains[k]>0);
  return {
    keys,
    signature:keys.map(k=>k+':'+batch.gains[k]).join(',')+'|'+total,
    label:'自動回収、'+keys.map(k=>names[k]+' '+batch.gains[k]).join('、')+'、積荷合計 '+total
  };
}
function newRibbonView(){
  const row=document.createElement('span');
  row.className='pickup-ribbon';
  const tag=document.createElement('span');
  tag.className='pickup-tag';tag.textContent='回収';
  const total=document.createElement('span');
  total.className='pickup-total';
  total.append('積荷 ');
  const count=document.createElement('b');
  total.append(count);
  row.append(tag,total);
  return {row,total,count,gains:new Map()};
}
function paintRibbon(view,batch,keys,total,label,names){
  view.row.setAttribute('aria-label',label);
  for(const [k,item] of view.gains){
    if(!batch.gains[k]){item.el.remove();view.gains.delete(k);}
  }
  for(const k of keys){
    const n=batch.gains[k];let item=view.gains.get(k);
    if(!item){
      const el=document.createElement('span');
      el.className='pickup-gain';
      // The SVG is entirely local and static; data is only ever added as text.
      el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19">'+paths[k]+'</svg>';
      el.append(names[k]);
      const b=document.createElement('b');
      el.append(b);
      // DOM order follows material order, never the pickup order of the Map.
      const next=types.slice(types.indexOf(k)+1).find(id=>view.gains.has(id));
      const before=next?view.gains.get(next).el:view.total;
      view.row.insertBefore(el,before);
      item={el,b};view.gains.set(k,item);
    }
    item.b.textContent='+'+n;
  }
  view.count.textContent=String(total);
}
export function pickupRibbon(show,names,now=()=>performance.now()){
  let batch=null,last=null,lastKey=null,view=null;
  return (materials,total)=>{
    // A dismissed/replaced notice (map, tutorial, rescue) ends the old batch too.
    const live=!!(last?.isConnected&&!last.parentElement.hidden);
    if(!live){view=null;lastKey=null;}
    const t=now(),prior=live?batch:null;
    const continuing=!!prior&&t>=prior.at&&t-prior.at<PICKUP_MERGE_MS;
    batch=mergePickups(prior,materials,t);
    const summary=pickupSummary(batch,total,names);
    if(!summary.keys.length)return;
    // Same receipt still on screen during a merge window: keep it, don't replay it.
    if(continuing&&view&&summary.signature===lastKey)return;
    if(!view)view=newRibbonView();
    paintRibbon(view,batch,summary.keys,total,summary.label,names);
    last=view.row;lastKey=summary.signature;
    show(last,2100);
  };
}
