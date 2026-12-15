import {markers,byId,angle,distance,roads,clamp} from './world.js';
import {surfaces,objective,pathTo,actionFor,navigate} from './travel.js';
import {ROUTES} from './survey.js';
import {MATERIALS} from '../02_workshop/workshop.js';
const q=s=>document.querySelector(s);
export function fieldControls(host,callbacks){
  const s=host.state;
  const keys=new Set(),pedals=new Map(),stick={id:null,x:0,y:0};
  const menu=q('#field-menu'),action=q('#field-action'),turn=q('#field-turn'),hint=q('#field-hint');
  const pad=q('#drive-pad'),thumb=q('#drive-stick'),msg=q('#field-message');
  let timeout=null,open=false,selected='home';
  const touched=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  
  function toast(text,ms=2600){
    clearTimeout(timeout);msg.textContent=text;msg.hidden=!text;
    if(text)timeout=setTimeout(()=>msg.hidden=true,ms);
  }
  function resetStick(){
    stick.id=null;stick.x=stick.y=0;thumb.style.transform='none';
  }
  function release(){
    resetStick();keys.clear();pedals.clear();
    document.querySelectorAll('#drive-pedals .held').forEach(el=>el.classList.remove('held'));
  }
  function input(){
    const values=Array.from(pedals.values());
    const drive=Number(keys.has('KeyW')||keys.has('ArrowUp')||values.includes(1))-Number(keys.has('KeyS')||keys.has('ArrowDown')||values.includes(-1));
    const steer=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    return {drive:drive||stick.y,steer:steer||stick.x,brake:keys.has('ShiftLeft')||keys.has('ShiftRight')};
  }
  function drag(e){
    if(e.pointerId!==stick.id)return;
    const b=pad.getBoundingClientRect(),r=b.width*.34;
    let x=(e.clientX-b.left-b.width*.5)/r,y=(b.top+b.height*.5-e.clientY)/r;
    const scale=Math.max(1,Math.hypot(x,y));x/=scale;y/=scale;
    stick.x=Math.abs(x)<.15?0:Math.sign(x)*(Math.abs(x)-.15)/.85;
    stick.y=Math.abs(y)<.13?0:Math.sign(y)*(Math.abs(y)-.13)/.87;
    thumb.style.transform='translate('+x*r+'px,'+-y*r+'px)';
  }
  pad.addEventListener('pointerdown',e=>{
    if(stick.id!==null||host.paused)return;e.preventDefault();
    stick.id=e.pointerId;pad.setPointerCapture(e.pointerId);drag(e);
  });
  pad.addEventListener('pointermove',drag);
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(ev,e=>{if(e.pointerId===stick.id)resetStick()});
  for(const [id,dir] of [['#drive-forward',1],['#drive-back',-1]]){
    const el=q(id);el.addEventListener('pointerdown',e=>{
      if(host.paused)return;e.preventDefault();pedals.set(e.pointerId,dir);el.classList.add('held');el.setPointerCapture(e.pointerId);
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(ev,e=>{
      pedals.delete(e.pointerId);if(!Array.from(pedals.values()).includes(dir))el.classList.remove('held');
    });
  }
  action.onclick=()=>{if(!host.paused)host.interact()};turn.onclick=()=>{if(!host.paused)host.turnAround()};
  function choose(id){
    selected=id;const m=byId[id];
    q('#map-title').textContent=m.name+'　'+Math.round(distance(m,s))+' m';q('#map-text').textContent=m.trade;
    const row=ROUTES[id],stamp=s.survey?.[id]??0;
    const detail=q('#map-supply');
    detail.hidden=!row||!s.survey;
    if(!detail.hidden)detail.textContent=row.terrain+' ｜ '+['未訪問','訪問済み','納品済み'][stamp]
      +'。'+row.note+' 工房で '+MATERIALS[row.material]+' ×'+row.amount+'。';
    for(const b of document.querySelectorAll('#chart button')){
      b.classList.toggle('selected',b.dataset.id===id);b.setAttribute('aria-pressed',String(b.dataset.id===id));
    }
  }
  function settings(){
    for(const b of document.querySelectorAll('[data-hour]'))b.setAttribute('aria-pressed',String((s.fixedHour===null&&b.dataset.hour==='auto')||s.fixedHour!==null&&Math.abs(s.fixedHour-Number(b.dataset.hour))<.01));
    for(const b of document.querySelectorAll('[data-tier]'))b.setAttribute('aria-pressed',String(Number(b.dataset.tier)===s.tier));
    q('#field-thermal').setAttribute('aria-pressed',String(s.thermal));
  }
  function drawMap(){
    const el=q('#chart'),px=x=>50+x*.103,pz=z=>87+z*.119;
    const point=([x,z])=>px(x)+','+pz(z);
    const lines=roads.map(r=>'<polyline points="'+r.map(point).join(' ')+'" fill="none" stroke="#80562f" stroke-width=".56" stroke-dasharray="1.38 .5"/>').join('');
    el.innerHTML='<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H54L50 17L24 31L0 27Z" fill="#eeeeda" opacity=".65"/><path d="M0 32Q38 22 36 46Q36 70 0 63Z" fill="#718357" opacity=".56"/><path d="M54 57Q67 48 79 56L100 44V78Q78 70 54 62Z" fill="#739599" opacity=".58"/>'+lines+'<path d="M0 -3L2.5 3L0 1.6L-2.5 3Z" fill="#b82a17" stroke="#fff1cc" stroke-width=".45" transform="translate('+px(s.x)+' '+pz(s.z)+') rotate('+s.heading*180/Math.PI+')"/></svg>';
    for(const m of markers){
      if(!['town','ruin','salvage'].includes(m.type))continue;
      const button=document.createElement('button');button.dataset.id=m.id;
      const delivered=(s.survey?.[m.id]??0)===2;
      button.textContent=delivered?'✓ '+m.name:(m.type==='ruin'?'◇ ':m.type==='town'?'● ':'')+(m.type==='salvage'?'積み場':m.name);
      if(delivered)button.setAttribute('aria-label',m.name+'、納品済み');
      button.style.left=px(m.x)+(m.id==='relay'?-3:m.id==='salvage'?10:0)+'%';
      button.style.top=pz(m.z)+(m.id==='relay'?-15:m.id==='salvage'?3:0)+'%';
      button.onclick=()=>choose(m.id);el.append(button);
    }
    choose(s.destination==='workshop'?'home':s.destination||selected);
    const count=Object.values(s.survey??{}).filter(stamp=>stamp===2).length;
    q('#field-route-stamps').textContent=s.survey?'　✓ 納品 '+count+' / '+Object.keys(ROUTES).length:'';
    q('#field-delivered').textContent=Object.keys(s.delivered).length?'工房の受取：'+Object.entries(s.delivered).map(([k,n])=>k+' ×'+n).join('　'):'';
  }
  function showMenu(want){
    if(want&&host.paused&&!open)return;
    open=want;menu.hidden=!want;release();callbacks.menu(want);
    q('#field-hud').inert=want;
    const aux=q('.adventure-tools');if(aux)aux.inert=want;
    if(want){menu.scrollTop=0;toast('');}
    if(want){drawMap();settings();q('#field-close').focus({preventScroll:true})}
    else{q('#field-map-toggle').focus({preventScroll:true});if(touched)q('#field-map-toggle').blur();}
  }
  q('#field-map-toggle').onclick=()=>showMenu(true);q('#field-close').onclick=()=>showMenu(false);
  q('#field-pin').onclick=()=>{navigate(s,selected);showMenu(false);toast(byId[selected].name+'に向かう')};
  q('#field-follow').onclick=()=>{s.destination=null;showMenu(false)};
  for(const b of document.querySelectorAll('[data-hour]'))b.onclick=()=>{
    host.setHour(b.dataset.hour==='auto'?null:Number(b.dataset.hour));settings();
  };
  for(const b of document.querySelectorAll('[data-tier]'))b.onclick=()=>{host.setLens(Number(b.dataset.tier));settings()};
  q('#field-thermal').onclick=()=>{s.thermal=!s.thermal;settings()};
  const handled=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowRight','ArrowLeft','ArrowDown','KeyQ','KeyE','Enter','KeyV','KeyI','ShiftLeft','ShiftRight'];
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.target?.matches('input,textarea,select,[contenteditable=true]'))return;
    const k=e.code;
    if(k==='KeyM'||k==='Escape'&&open){
      if(!e.repeat){e.preventDefault();showMenu(!open)}return;
    }
    if(host.paused||!handled.includes(k)||k==='Enter'&&e.target?.matches('button:focus-visible'))return;
    e.preventDefault();keys.add(k);if(e.repeat)return;
    if(k==='KeyQ')host.turnAround();
    if(k==='KeyE'||k==='Enter')host.interact();
    if(k==='KeyV')host.setLens((s.tier+1)%3);
    if(k==='KeyI')s.thermal=!s.thermal;
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',release);
  window.addEventListener('contextmenu',e=>{if(e.target.closest('#field-hud'))e.preventDefault()});
  document.addEventListener('visibilitychange',release);
  const setText=(el,v)=>{if(el.textContent!==v)el.textContent=v};
  let prev=-1,waypoint=null,lastKey='';
  function update(){
    const m=objective(s),d=distance(m,s),near=d<=m.r;
    const actionNow=actionFor(s);
    const newKey=m.id+':'+s.stage+':'+s.destination;
    if(newKey!==lastKey||prev+1/9<s.time||prev>s.time){
      prev=s.time;lastKey=newKey;
      waypoint=pathTo(s,m)[0]||m;
    }
    const arrow=angle(Math.atan2(waypoint.x-s.x,s.z-waypoint.z)-s.heading);
    q('#field-arrow').style.transform='rotate('+arrow+'rad)';
    q('#field-route').classList.toggle('arrived',near);
    const ctx=markers.find(a=>a.type!=='giant'&&a.type!=='workshop'&&distance(a,s)<(a.type==='town'?31:21));
    const loc=ctx?.name||(s.z>-92?'炉ノ窪街道':s.z>-215?'干海盆・南縁':'干海盆');
    const time=Math.floor(s.hour*60);
    const txt=String(Math.floor(time/60)).padStart(2,'0')+':'+String(time%60).padStart(2,'0');
    setText(q('#field-location'),loc+'　'+txt);
    setText(q('#field-goal'),near?(m.id==='workshop'?'工房に帰着':'目的地に到着'):(m.id==='workshop'?'工房に戻る':m.id==='salvage'?'積み場へ':m.name+'へ'));
    setText(q('#field-meters'),String(Math.round(d)));
    setText(q('#speed-number'),String(Math.abs(Math.round(s.speed*3.6))));
    setText(q('#field-ground'),surfaces[s.surface]?.name+(s.thermal?'　赤外線':''));
    action.hidden=!actionNow;if(actionNow)setText(action,touched?actionNow.label:actionNow.label+'　E');
    let next='';
    const turnKey=touched?'切り返し':'切り返し（Q）';
    const forward=touched?'前進を長押し':'W を長押し';
    const straight=Math.abs(arrow)<.33;
    const atBase=s.atHome&&actionNow?.type==='workshop';
    const waiting=s.stage==='return'&&!s.destination&&!straight&&s.turnTarget===null&&!s.disabled;
    if(s.disabled)next='「工房へ救援」で素材を持ち帰れます';
    else if(!s.destination&&!s.tier){
      if(s.stage==='home'&&atBase)next=s.hasGear?'工房に戻るか、地図から次の町を選ぼう':'工房へ → 製作 → 装備する';
      else if(waiting)next=turnKey+'で工房の方へ';
      else if(s.stage==='return'&&s.turnTarget!==null)next='方向転換中。そのまま '+forward;
      else if(s.stage==='return'&&Math.abs(s.speed)<1)next=forward+'で工房へ戻ろう';
      else if(s.stage==='outbound'&&atBase&&Math.cos(s.heading)<0&&s.turnTarget===null)next=turnKey+'で峠の方へ';
      else if(s.stage==='outbound'&&atBase)next=s.hasGear?'装甲を装備中。地図で次の町を選ぼう':forward+'で出発。鉄片を2枚拾おう';
      else if(s.stage==='salvage'&&Math.abs(s.speed)<1&&actionNow?.type==='salvage')next='鉄片を回収して工房へ戻ろう';
      else if(Math.abs(s.speed)<1&&Math.abs(s.x)<18&&s.z<0&&s.z>=-230)next=straight?forward+'で先へ':'左の矢印に合わせて進もう';
    }
    turn.classList.toggle('ready',waiting);
    hint.hidden=!next;if(next)setText(hint,next);
    q('#field-scope').hidden=!s.tier;
    if(s.tier)setText(q('#field-optic'),(s.scenic?'峠の巨影　':'')+(s.tier===1?'望遠':'精密')+(s.thermal?' / IR':''));
    turn.style.opacity=s.turnTarget===null?'1':'.59';
  }
  return {toast,release,input,update,showMenu};
}

