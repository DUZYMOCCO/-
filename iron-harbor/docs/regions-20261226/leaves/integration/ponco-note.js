// Tiny in-world note. The flag is distinct from the workshop save; no network or external AI.
export const PONCO_NOTE_KEY='metal-tank-trial-20261226:ponco:first-dock:v1';
const TTL=8800;
export function firstDockNote(storage,now,show){
  let until=0,done=!storage;
  function stillNew(){
    try{return storage.getItem(PONCO_NOTE_KEY)!=='seen';}
    catch{return false;}
  }
  return {
    arrive(){
      if(done||until)return;
      if(!stillNew()){done=true;return;}
      until=now()+TTL;
    },
    update({atDock,paused,busy}){
      if(!until)return false;
      if(!atDock||now()>=until){until=0;return false;}
      if(paused||busy)return false;
      until=0;done=true;
      if(!stillNew())return false;
      try{storage.setItem(PONCO_NOTE_KEY,'seen');}
      catch{return false;} // If it could repeat on refresh, leave it silent.
      show();return true;
    },
  };
}

export function buildDockNote(armorReady){
  const card=document.createElement('span');
  card.className='ponco-note';
  card.innerHTML='<svg aria-hidden="true" viewBox="0 0 30 30" width="28" height="28"><path d="m7 9-2-6m-1 0h3" stroke="#ffcf82" stroke-width="1.7" stroke-linecap="round"/><rect x="5" y="9" width="20" height="16" rx="5" fill="#ecd9af" stroke="#b2d9ff" stroke-width="1.5"/><rect x="7.5" y="12.5" width="15" height="7" rx="2" fill="#18304b"/><path d="M12 15v2m6-2v2" stroke="#77e7ff" stroke-width="1.7" stroke-linecap="round"/><path d="M28 12v10M2 12v10" stroke="#a5d0ff" stroke-width="1.4" stroke-linecap="round"/></svg>';
  const copy=document.createElement('span');
  copy.className='ponco-copy';
  const label=document.createElement('b');
  label.textContent='PONCO｜近距離通信';
  const text=document.createElement('span');
  text.textContent=armorReady?'回線は切れたまま。継ぎ板の作り方なら覚えてるよ。' :'荷下ろし完了。次の行き先は地図から選べるよ。';
  copy.append(label,text);card.append(copy);return card;
}
