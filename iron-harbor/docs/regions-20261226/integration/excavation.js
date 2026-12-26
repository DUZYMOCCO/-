import {DIG_GALLERY,DIG_REWARD,DIG_RECEIPT} from '../03_field/dig-gallery.js';
import {excavationPaid} from './salt-cache-store.js';

// Describe the same current reward both before and after loading it.
export function excavationMaterialNote(){
  return '鉄片×'+DIG_REWARD.scrap+'（装甲）・導線束×'+DIG_REWARD.coil+'（旋回補助）';
}
const saveKey='metal-tank-trial-20261226:dig-gallery:v1';
const normal=(open=false,collected=false)=>({version:1,open,collected});
export function readDig(storage){
  try{
    const v=JSON.parse(storage?.getItem(saveKey)??'null');
    if(v?.version===1&&typeof v.open==='boolean'&&typeof v.collected==='boolean'&&(!v.collected||v.open))
      return normal(v.open,v.collected);
  }catch{}
  return normal();
}
export function writeDig(storage,open,collected){
  if(collected&&!open)return null;
  const data=normal(open,collected),raw=JSON.stringify(data);
  try{
    storage?.setItem(saveKey,raw);
    return storage?.getItem(saveKey)===raw?data:null;
  }catch{return null;}
}
export function pendingDig(data,workshop,spent={}){
  return Object.fromEntries(Object.entries(DIG_REWARD).map(([id,n])=>{
    const used=Number.isSafeInteger(spent[id])?Math.max(0,spent[id]):0;
    return [id,data.collected&&!excavationPaid(workshop,DIG_RECEIPT)?Math.max(0,n-used):0];
  }));
}

const css=new URL('../02_workshop/workbench.css',import.meta.url).href;
export function mountDig(holder,api){
  const doc=holder.ownerDocument,opener=doc.activeElement,shadow=holder.shadowRoot??holder.attachShadow({mode:'open'});
  const style=doc.createElement('style');
  style.textContent='.dig-panel .board{width:min(650px,100%);margin:auto}.dig-panel .exit{width:auto;white-space:nowrap}.dig-panel .dig-stage h2{margin:0;font-size:20px}.dig-panel .dig-step{font-size:13px;color:#c5ddff}.dig-panel .dig-reply{color:#ffdfa3;min-height:1.4em}';
  const link=doc.createElement('link');link.rel='stylesheet';link.href=css;
  const panel=doc.createElement('section');panel.className='workshop dig-panel';panel.tabIndex=-1;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',DIG_GALLERY.name);
  shadow.append(link,style,panel);
  let work=0,notice='';
  const stages=[
    ['埋もれた作業坑','古い工具の頭が見える。まわりの土を崩せば手が届きそうだ。','表土をどける'],
    ['鉄板が出てきた','曲がった固定金具の下に細い隙間がある。','留め金を外す'],
  ];
  function render(focus=false){
    const state=api.status();
    const [title,body,button]=state.open
      ?['地中の入口が開いた',excavationMaterialNote()+'。荷台に積むと入口を使える。','荷台に積む']
      :stages[work];
    panel.innerHTML=`<div class="board"><header><div class="sign"><i></i><div><small>地表の発掘</small><h1>埋没作業坑</h1></div></div><button class="exit" data-dig="exit">戻る</button></header>
      <div class="desk"><div class="controls dig-stage"><span class="dig-step">${state.open?'発見済み（未回収）':'未発見・発掘 '+work+' / 2'}</span>
      <h2>${title}</h2><p>${body}</p><button class="primary full" data-dig="work">${button}</button>
      <span role="status" class="dig-reply"></span></div></div></div>`;
    panel.querySelector('.dig-reply').textContent=notice;
    if(focus)panel.querySelector('[data-dig=work]').focus({preventScroll:true});
  }
  panel.addEventListener('click',e=>{
    e.stopPropagation();
    const action=e.target.closest('button')?.dataset.dig;
    if(action==='exit'){api.leave();return;}
    if(action!=='work')return;
    if(api.status().open){
      if(api.collect()){api.leave();return;}
      notice='回収を保存できません。まだ荷台には積んでいません。';render(true);return;
    }
    if(!work){work=1;render(true);return;}
    if(!api.open()){notice='発掘を保存できません。もう一度確認してください。';render(true);return;}
    notice='';render(true);
  });
  panel.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();if(!e.repeat)api.leave();return}
    if(e.key==='Enter'&&e.repeat)e.preventDefault();
    if(e.key!=='Tab')return;
    const options=[...panel.querySelectorAll('button')],active=options.indexOf(shadow.activeElement);
    if(active===-1||(e.shiftKey?active===0:active===options.length-1)){
      e.preventDefault();options[e.shiftKey?options.length-1:0]?.focus();
    }
  });
  render();panel.focus({preventScroll:true});
  return {destroy(){
    style.remove();link.remove();panel.remove();if(opener?.isConnected)opener.focus?.({preventScroll:true});
  }};
}
