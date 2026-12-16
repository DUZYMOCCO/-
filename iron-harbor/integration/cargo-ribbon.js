// Presentation only. Claims come from the encounter simulation; totals from the HUD.
const types=['scrap','shell','coil'];
const paths={
  scrap:'<path fill="#84bbf4" d="M2 10 12 4l10 4v7l-10 6-10-4z"/><path fill="#e2f5ff" d="m2 9 10-6 10 4-10 6z"/><path fill="#3678b1" d="m12 13 10-6v8l-10 6z"/><path d="m3 13 9 4 9-6" stroke="#143565" stroke-width="1.6" fill="none"/>',
  shell:'<path fill="#ffbf59" d="m12 1 10 6-2 11-8 5-8-5L2 7Z"/><path fill="#ffe6a8" d="M12 1 2 7l10 4 10-4Z"/><path fill="#ad6124" d="M12 11 22 7l-2 11-8 5Z"/><path fill="#ffe199" d="m8 9 4 2v8l-4-3Z"/>',
  coil:'<path fill="#ffa571" d="M4 5h16v14H4z"/><path fill="none" stroke="#af481a" stroke-width="1.7" d="M5 9h14M5 12h14M5 15h14"/><path stroke="#ffe8c4" stroke-width="3" stroke-linecap="round" d="M3 5h18M3 19h18"/><path d="M20 15q3 0 3 6" stroke="#ffc591" stroke-width="1.8" fill="none"/>'
};
export function mergePickups(prior,materials,now){
  const recent=prior&&now>=prior.at&&now-prior.at<1100;
  const gains={};
  for(const k of types){
    const v=materials[k];
    const n=(recent?prior.gains[k]??0:0)+(Number.isSafeInteger(v)&&v>0?v:0);
    if(n)gains[k]=n;
  }
  return {at:now,gains};
}
export function pickupRibbon(show,names){
  let batch=null,last=null;
  return (materials,total)=>{
    // A dismissed/replaced notice (map, tutorial, rescue) ends the old batch too.
    batch=mergePickups(last?.isConnected&&!last.parentElement.hidden?batch:null,materials,performance.now());
    const keys=Object.keys(batch.gains);
    if(!keys.length)return;
    const row=document.createElement('span');
    row.className='pickup-ribbon';
    row.setAttribute('aria-label','自動回収、'+keys.map(k=>names[k]+' '+batch.gains[k]).join('、')+'、積荷合計 '+total);
    const tag=document.createElement('span');
    tag.className='pickup-tag';tag.textContent='回収';row.append(tag);
    for(const k of keys){
      const el=document.createElement('span');
      el.className='pickup-gain';
      // The SVG is entirely local and static; data is only ever added as text.
      el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19">'+paths[k]+'</svg>';
      const gain=document.createElement('b');
      gain.textContent='+'+batch.gains[k];
      el.append(names[k],gain);row.append(el);
    }
    const sum=document.createElement('span');
    sum.className='pickup-total';
    sum.append('積荷 ');
    const count=document.createElement('b');count.textContent=String(total);
    sum.append(count);row.append(sum);
    show(row,2100);last=row;
  };
}
