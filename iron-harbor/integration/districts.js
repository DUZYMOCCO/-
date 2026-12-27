// Optional districts reached from the same in-game map. One live scene at a time.
export const DISTRICTS = Object.freeze({
 minato: ['ミナト','docs/minato-workshop-loop/index-r180.html','03_field/assets/tide.svg'],
 salt: ['流星の塩湖','docs/salt-lake-loop/docs/salt-meteor-lookout.html','03_field/assets/painted-night-sky.webp'],
 workshop: ['工房','docs/minato-workshop-loop/workshop-b-trial.html','02_workshop/crew-cart-shell.webp'],
 garage: ['車庫','docs/garage-loadout-preview.html','02_workshop/crew-cart-patch.webp'],
 leaves: ['赤と黄金の葉の海','leaves/docs/leaf-ocean-entry.html','leaves/docs/leaf-ocean-material/ginkgo-bed.webp'],
 rubble: ['瓦礫の海','rubble/private-rubble-r180/','rubble/private-rubble-r180/rubble-sea-bed.webp'],
});
export function installDistricts(host){
 const nav=document.querySelector('#district-map');
 if(!nav)return;
 const root=new URL('../docs/regions-20261226/',import.meta.url);
 const dialog=document.querySelector('#district-view'), slot=dialog.querySelector('.district-scene'), heading=document.querySelector('#district-title');
 const close=document.querySelector('#district-close');
 let frame=null, opener=null;
 function finish(){
  if(!frame)return;
  frame.remove();frame=null;
  host.setPaused(false); opener?.focus({preventScroll:true}); opener=null;
 }
 dialog.addEventListener('close',finish);
 close.addEventListener('click',()=>dialog.close());
 function go(id,from){
  const data=DISTRICTS[id]; if(!Object.hasOwn(DISTRICTS,id)||!data||dialog.open)return;
  opener=from;
  heading.textContent=data[0];
  frame=document.createElement('iframe');frame.title=data[0];frame.allow='fullscreen';
  frame.addEventListener('load',()=>{
   try {
    const child=frame.contentDocument;
    if(!child)return;
    const back=child.querySelector('#backToGuide');
    if(back){back.textContent='地図へ戻る';back.addEventListener('click',e=>{e.preventDefault();dialog.close();});}
    child.addEventListener('keydown',e=>{
     if(e.key==='Escape' && (e.shiftKey||e.ctrlKey)){e.preventDefault();dialog.close();}
    });
   } catch {}
  });
  frame.src=new URL(data[1],root);
  host.setPaused(true);
  slot.append(frame);
  dialog.showModal();close.focus({preventScroll:true});
 }
 for(const [id,[name,,art]] of Object.entries(DISTRICTS)){
  const b=document.createElement('button');b.type='button';b.dataset.district=id;
  const img=document.createElement('img');img.src=new URL(art,root);img.alt='';img.loading='lazy';img.decoding='async';
  const label=document.createElement('span');label.textContent=name;b.append(img,label);b.addEventListener('click',()=>go(id,b));nav.append(b);
 }
}
