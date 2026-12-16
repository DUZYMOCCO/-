import {MATERIALS,RECIPES} from '../02_workshop/workshop.js';

const css=new URL('../02_workshop/workbench.css',import.meta.url).href;
const ids=Object.keys(MATERIALS);
const partName=p=>RECIPES[p.recipe].label+' #'+String(p.serial).padStart(2,'0');
export function mountFieldBench(holder,api){
  const doc=holder.ownerDocument,focusBack=doc.activeElement;
  const shadow=holder.shadowRoot||holder.attachShadow({mode:'open'});
  const link=doc.createElement('link');link.rel='stylesheet';link.href=css;
  const style=doc.createElement('style');
  style.textContent='.field-kit{max-width:720px;margin:auto}.field-kit .part{padding:7px}.field-kit .field-actions{display:flex;flex-wrap:wrap;gap:8px}.field-kit .field-actions button{flex:1;min-width:100px}.field-kit select{width:100%}.field-kit .field-message{margin:0}.field-kit header{min-height:55px}.field-kit .exit{width:auto;white-space:nowrap}.field-kit .field-garage-note{margin:0;font-size:14px;line-height:1.45;color:var(--muted)}';
  const panel=doc.createElement('section');panel.className='workshop';panel.tabIndex=-1;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','廃ガレージ');
  shadow.append(link,style,panel);
  let recipe='patch',coil=false,pick=api.active(),notice='',dead=false;
  const textFor=(v,sep='　')=>ids.filter(k=>v[k]>0).map(k=>MATERIALS[k]+'×'+v[k]).join(sep);
  function render(focus){
    if(dead)return;
    const kit=api.kit(),stock=api.stock(),plan=api.quote(recipe,coil);
    const active=api.active(),parts=api.parts(),fit=api.fit(pick),actual=api.fit(active);
    const current=active===pick,part=parts.find(p=>p.id===pick);
    const price=textFor(plan.cost),missing=textFor(plan.missing),mass=fit.ok||fit.limit?fit.load+'/'+fit.limit:'—';
    const original=parts.length?(active==='bare'?'元の装備（装着中）':'元の装備に戻す'):'予備装甲なし';
    const options=[`<option value="bare">${original}</option>`,...parts.map(p=>
      `<option value="${p.id}">${p.id===active?'装着中：':''}${p.packed?'積込 ':'現地 '}${partName(p)}　重さ${p.mass}</option>`)].join('');
    panel.innerHTML=`<div class="board field-kit"><header><div class="sign"><i></i><div><small>現地整備　／　車上素材のみ</small><h1>廃ガレージ</h1></div></div>
      <button class="exit" type="button" data-field-action="leave">走行へ戻る</button></header>
      <div class="desk"><div class="controls">
        <p class="field-garage-note">積み荷の納品は炉ノ窪の工房へ。ここは車上素材だけで仕上げ、装甲を交換する。</p>
        <div class="stores" aria-label="車上素材">${ids.map(k=>`<div data-field-stock="${k}"><span>${MATERIALS[k]}</span><b>${stock[k]}</b></div>`).join('')}</div>
        <label class="picker">製作する装甲<select data-field-select="recipe">${Object.entries(RECIPES).map(([k,p])=>`<option value="${k}"${k===recipe?' selected':''}>${p.label}</option>`).join('')}</select></label>
        ${stock.coil?`<button type="button" data-field-action="coil" aria-pressed="${coil}">導線束を組み込む</button>`:''}
        <p>${missing?'不足：'+missing:'使用：'+price+'　現地仕上げ70点'}</p>
        <button class="primary" type="button" data-field-action="make"${plan.ok?'':' disabled'}>車上素材で仕上げる</button>
        <label class="picker">装甲交換<select data-field-select="part">${options}</select></label>
        <p data-field-weight>装備重量：${actual.load}/${actual.limit}${!current?' → '+mass:''}${!fit.ok?'　上限超過':''}${part?'　単体耐久 +'+part.hp:''}</p>
        <button class="primary" type="button" data-field-action="equip"${!current&&fit.ok?'':' disabled'}>${current?'車載中':'選んだ装甲を車載する'}</button>
        <p class="field-message" role="status"></p>
      </div></div></div>`;
    panel.querySelector('[data-field-select="part"]').value=pick;
    panel.querySelector('.field-message').textContent=notice;
    if(focus)panel.querySelector(focus)?.focus({preventScroll:true});
  }
  panel.addEventListener('click',e=>{
    e.stopPropagation();
    const act=e.target.closest('button')?.dataset.fieldAction;
    if(act==='leave'){api.leave();return}
    if(act==='coil'){coil=!coil;notice='';render('[data-field-action="coil"]');return}
    if(act==='make'){
      const result=api.make(recipe,coil);
      notice=result.ok?'携行に追加。まだ車載していない。':result.reason;
      if(result.ok){pick=result.part.id;coil=false;}
      render('[data-field-select="part"]');
    }
    if(act==='equip'){
      notice=api.mount(pick)?'装備を切り替えた。':'装着できなかった。';
      render('[data-field-action="leave"]');
    }
  });
  panel.addEventListener('change',e=>{
    e.stopPropagation();const kind=e.target.dataset.fieldSelect;
    if(kind==='recipe'){recipe=e.target.value;notice='';render('[data-field-select="recipe"]')}
    if(kind==='part'){pick=e.target.value;notice='';render('[data-field-select="part"]')}
  });
  panel.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();if(!e.repeat)api.leave();return}
    if(e.key==='Enter'&&e.repeat)e.preventDefault();
    if(e.key!=='Tab')return;
    const buttons=[...panel.querySelectorAll('button:not(:disabled),select')];
    const i=buttons.indexOf(shadow.activeElement);
    if(i===-1||(e.shiftKey?i===0:i===buttons.length-1)){
      e.preventDefault();buttons[e.shiftKey?buttons.length-1:0]?.focus();
    }
  });
  render();panel.focus({preventScroll:true});
  return {destroy(){
    dead=true;panel.remove();link.remove();style.remove();
    if(focusBack?.isConnected)focusBack.focus?.({preventScroll:true});
  }};
}
