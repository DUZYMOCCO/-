import {Batch} from './geometry.js';
import {heightAt,roadDistance} from './world.js';
import {snowAnchor,woodsAnchor,shortcutHoldReason,safeAnchor,putAtAnchor,buildSnowMouth} from './basin-second-exit.js';

const apron={x:-348,z:-415,r:2.6},cross={x:-344.2,z:-422.9,yaw:-.49};
// Prototype-only origin storage; no workshop records, cargo, or other excavation keys.
export const BASIN_LINK_PREVIEW_KEY='metal-tank-trial-20261226:preview:basin-link:v1';
const OPEN_RECORD='open';
export function isBasinLinkPreviewOpen(getStorage=()=>globalThis.localStorage){
  try{return getStorage()?.getItem(BASIN_LINK_PREVIEW_KEY)===OPEN_RECORD;}catch{return false;}
}
export function rememberBasinLinkPreviewOpen(getStorage=()=>globalThis.localStorage){
  try{
    const storage=getStorage();
    if(storage?.getItem(BASIN_LINK_PREVIEW_KEY)===OPEN_RECORD)return true;
    storage?.setItem(BASIN_LINK_PREVIEW_KEY,OPEN_RECORD);
    return storage?.getItem(BASIN_LINK_PREVIEW_KEY)===OPEN_RECORD;
  }catch{return false;}
}
const ROCK=[0x776454,0x8c755f,0x907b67,0x81796c,0x625d55];
const deckCSS=[
  '#basin-ground{position:fixed;z-index:49;bottom:calc(max(12px, env(safe-area-inset-bottom)) + 68px);left:50%;transform:translateX(-50%);background:#e3c084;color:#211b15;border:1px solid #f2d7ad;border-radius:7px;padding:10px 12px;min-height:47px;white-space:nowrap;font:700 14px/1.16 system-ui,sans-serif;touch-action:manipulation;}',
  '#basin-ground[hidden]{display:none!important}',
  'body.basin-area #field-hud,body.basin-area #field-vignette,body.basin-area #field-scope,body.basin-area .adventure-status,body.basin-area .adventure-buttons,body.basin-area .cargo-ribbon,body.basin-area #basin-ground{visibility:hidden!important;}',
].join('');
function groundRock(b,x,z,w,h,d,i){
  const n=6,base=heightAt(x,z)-.14,ring=[];
  for(const [a,e] of [[.90,0],[1,.29],[.54,.92]])
    ring.push(Array.from({length:n},(_,j)=>{const t=(j+.1*i)*Math.PI/3;
       return [x+w*a*Math.cos(t),base+(e+.089*Math.sin(j*9.4+i))*h,z+d*a*Math.sin(t)];}));
  for(let j=1;j<ring.length;j++)for(let k=0;k<n;k++){
    const u=(k+1)%n;b.face(ROCK[(k+j+i)%5],0,ring[j-1][k],ring[j-1][u],ring[j][u],ring[j][k]);
  }
  b.face(ROCK[(i+1)%5],0,...ring.at(-1).slice().reverse());
}
function addMouth(host){
  const {scene,camera}=host,paint=scene.children.find(o=>o.name.startsWith('集落・廃構 '))?.material;
  if(!paint)return ()=>{};
  const b=new Batch(),lo=new Batch(),hi=new Batch(),a=Math.cos(cross.yaw),t=Math.sin(cross.yaw);
  const point=(u,v)=>[cross.x+a*u+t*v,cross.z-t*u+a*v];
  const things=[
    [-2.35,-1.0,.93,1.65,1.42],[-2.76,-2.5,1.23,2.39,1.28],[2.4,-1.4,.95,1.71,1.32],
    [2.8,-2.86,1.03,2.55,1.61],[1.73,-3.56,1.13,1.78,1.45],[-2.17,-3.86,.88,1.66,1.15]
  ];
  for(const [i,[u,v,w,h,d]] of things.entries()){
    const [x,z]=point(u,v);groundRock(b,x,z,w,h,d,3+i);
  }
  const blocks=[[-1.04,-2.18,.91,2.06,.98],[.29,-1.83,1.07,1.24,1.29],[1.25,-1.35,.72,1.55,1.08],
    [.16,-3.29,1.42,2.46,1.30],[-.78,-3.09,.93,2.37,1.12],[1.23,-2.82,1.00,1.88,1.08]];
  for(const [i,[u,v,w,h,d]] of blocks.entries()){
    const [x,z]=point(u,v);groundRock(i<3?lo:hi,x,z,w,h,d,11+i);
  }
  for(const [u,v] of [[-1.91,.42],[1.96,.54]]){
    const [x,z]=point(u,v);b.at(x,heightAt(x,z),z,cross.yaw);
    b.box(0x796958,0,.46,0,.48,.93,.51,0,0,.03,0);
    b.box(0x8e785b,0,.94,0,.57,.116,.58,0,0,.03,0);
  }
  // Put the existing worn plate on the branch shoulder, where a driver can see it before turning.
  const px=-354.7,pz=-408.55;
  b.at(px,heightAt(px,pz),pz,cross.yaw);
  b.box(0x6f523a,0,1.09,0,.162,2.2,.14,0,0,.12,2);
  b.box(0x4e6a62,.09,1.96,.05,1.05,.48,.12,0,0,.08,3);
  b.box(0xc2a76b,.07,1.97,.123,.58,.1,.03,0,0,.08,3);
  b.at();
  const v=(u,z)=>{const [x,k]=point(u,z);return [x,heightAt(x,k)+.045,k];};
  for(const u of [-.57,.54]){
    b.beam(0x856752,v(u,-.4),v(u,1.82),.122,.079,1);
    b.beam(0x786448,v(u-.08,2.08),v(u+.10,3.8),.084,.057,1);
  }
  for(const z of [.2,1.1,2.23,3.04]){
    const [x,k]=point(0,z);b.at(x,heightAt(x,k),k,cross.yaw);
    b.box(0x7b684e,0,-.007,0,1.62,.095,.151,0,0,.07*Math.sin(z),2);
  }
  const base=b.mesh(paint,'崩れた峠口・岩と旧レール'),topRubble=hi.mesh(paint,'崩れた峠口・上の岩'),bottomRubble=lo.mesh(paint,'崩れた峠口・残った土砂');
  scene.add(base,topRubble,bottomRubble);
  const [x,z]=point(0,-2.05),stop={x,z,r:1.79,h:1.48,base:heightAt(x,z),tag:'basin-demonstration-rubble'};
  // Same collision system, but only in this separately enabled prototype and only beyond the parking apron.
  host.obstacles.push(stop);
  return digs=>{
    const near=Math.hypot(camera.position.x-cross.x,camera.position.z-cross.z)<119;
    base.visible=near;topRubble.visible=near&&digs===0;bottomRubble.visible=near&&digs<2;
    if(digs===2){const i=host.obstacles.indexOf(stop);if(i!==-1)host.obstacles.splice(i,1);}
  };
}

export function installOpenBasinLink(host){
  let dug=isBasinLinkPreviewOpen()?2:0,opening=false,live=null;
  const showShape=addMouth(host);
  showShape(dug);
  const style=document.createElement('style');style.textContent=deckCSS;document.head.append(style);
  const act=document.createElement('button');act.id='basin-ground';act.type='button';act.hidden=true;document.body.append(act);
  const field=document.querySelector('#field-hud');
  const withSnow=new URLSearchParams(location.search).get('snow-exit')==='1';
  const paint=host.scene.children.find(o=>o.name.startsWith('集落・廃構 '))?.material;
  const snowShape=withSnow?buildSnowMouth(host,paint):null,snowAct=withSnow?document.createElement('button'):null;
  if(snowAct){snowAct.id='basin-snow-ground';snowAct.type='button';snowAct.hidden=true;
    snowAct.style.cssText='position:fixed;z-index:49;bottom:calc(max(12px, env(safe-area-inset-bottom)) + 68px);left:50%;transform:translateX(-50%);background:#dae3dd;color:#203232;border:1px solid #f2efcf;border-radius:7px;padding:10px 12px;min-height:47px;white-space:nowrap;font:700 14px/1.16 system-ui,sans-serif;touch-action:manipulation';
    snowAct.textContent='雪道の切通しへ';document.body.append(snowAct);}
  const hold=()=>shortcutHoldReason(host.state,host.previewRoadRestrictions?.());
  const canSwitch=side=>hold()||(!safeAnchor(host,side==='snow'?snowAnchor:woodsAnchor)?'切通しの先がふさがっています。元の道へ戻れます。':'');
  function snowEligible(){
    const s=host.state;
    return withSnow&&dug===2&&!opening&&!host.paused&&!s.disabled&&s.turnTarget===null&&Math.abs(s.speed)<.5
      &&Math.hypot(s.x-snowAnchor.x,s.z-snowAnchor.z)<snowAnchor.r;
  }
  function eligible(){
    const s=host.state;
    return !opening&&!host.paused&&!s.disabled&&s.turnTarget===null&&Math.abs(s.speed)<.5
      &&Math.hypot(s.x-apron.x,s.z-apron.z)<apron.r&&roadDistance(s.x,s.z)>4.5;
  }
  function close(run){
    if(live!==run)return;
    live=null;opening=false;run.renderer?.dispose();run.element.remove();
    document.body.classList.remove('basin-area');if(field)field.inert=run.inert;
    host.setPaused(false);
    requestAnimationFrame(()=>{if(eligible()&&!act.hidden)act.focus({preventScroll:true});});
  }
  function leave(run,side){
    if(live!==run)return;
    if(!side||side===run.origin){close(run);return;}
    const reason=canSwitch(side);if(reason)return reason;
    if(!putAtAnchor(host,side==='snow'?snowAnchor:woodsAnchor))return '切通しの先がふさがっています。';
    close(run);
    host.toast(side==='snow'?'ユゲの手前に出た。雪道からも盆地へ戻れる。':'西の林道に出た。',2700);
    return '';
  }
  async function enter(origin='woods'){
    opening=true;act.hidden=true;if(snowAct)snowAct.hidden=true;host.setPaused(true);
    const layer=document.createElement('div');layer.id='open-basin-layer';
    const body=layer.attachShadow({mode:'open'}),css=document.createElement('link');
    css.rel='stylesheet';css.href=new URL('./open-basin-runtime.css',import.meta.url).href;
    const run={element:layer,inert:!!field?.inert,renderer:null,origin};
    live=run;if(field)field.inert=true;document.body.classList.add('basin-area');
    layer.hidden=true;body.append(css);
    const structure=document.createElement('div');
    structure.innerHTML=[
      '<header><strong id="place">開いた旧峠</strong><small id="caption" role="status">林道から続く岩の切通し</small></header>',
      '<output id="trip">峠口</output><button id="basin-to-main" type="button">林道へ戻る</button>',
      '<div id="prompt" role="status" hidden></div>',
      '<section class="side steering" aria-label="ハンドル"><button data-hold="left" aria-label="左に寄る">←</button><button data-hold="right" aria-label="右に寄る">→</button></section>',
      '<section class="side motion" aria-label="移動"><button id="forward" data-hold="forward">前進</button><button id="back" data-hold="back">後退</button></section>',
      '<section id="action"><button id="dig" hidden>土砂を掘る</button><button id="turn" hidden>切り返し</button></section>',
      '<section id="finished" role="dialog" aria-modal="true" aria-labelledby="finished-title" hidden><div><h1 id="finished-title">峠口に戻った</h1>',
      '<p>西の林道の停車地点へ戻れる。</p><button id="again">林道へ戻る</button></div></section>',
      '<div id="loading" role="status">風鳴りの盆地を読み込んでいます</div>'
    ].join('');
    body.append(structure);
    if(withSnow){
      const st=document.createElement('style');st.textContent='#north-exit{position:fixed;z-index:4;left:50%;bottom:calc(max(12px,env(safe-area-inset-bottom)) + 128px);transform:translateX(-50%);color:#1d2221;background:#e7c78c;min-height:45px;white-space:nowrap}';body.append(st);
      const north=document.createElement('button');north.id='north-exit';north.type='button';north.hidden=true;north.textContent='北の雪道へ';structure.append(north);
    }
    if(origin==='snow')body.querySelector('#basin-to-main').textContent='来た雪道へ戻る';
    body.querySelector('#basin-to-main').addEventListener('click',()=>close(run));
    css.addEventListener('load',()=>{if(live===run)layer.hidden=false;},{once:true});
    css.addEventListener('error',()=>{if(live===run){close(run);host.toast('盆地の表示を開けませんでした');}},{once:true});
    document.body.append(layer);
    try{
      const {mountBasinRuntime}=await import('./open-basin-runtime.js');
      const runner=await mountBasinRuntime(body,host,side=>leave(run,side),withSnow?{origin,canSwitch}:null);
      if(live===run){run.renderer=runner;runner.start();}
      else runner.dispose();
    }catch(error){
      if(live===run){close(run);host.toast('盆地の表示を開けませんでした');}
      console.warn('盆地試作の起動を中断',error);
    }
  }
  function action(){
    if(!eligible())return;
    if(dug<2){
      dug++;
      if(dug===1)host.toast('細い入口から岩が崩れた。土砂がまだ残っている。',2300);
      else if(rememberBasinLinkPreviewOpen())host.toast('林道から切通しが開いた。入るか、このまま戻るか選べる。',2300);
      else host.toast('切通しが開いた。この環境では再読み込み後まで記録できません。',3100);
      return;
    }
    enter();
  }
  act.addEventListener('click',action);
  function snowAction(){
    if(!snowEligible())return;
    const reason=canSwitch('woods');
    if(reason){host.toast(reason,2800);return;}
    enter('snow');
  }
  snowAct?.addEventListener('click',snowAction);
  addEventListener('keydown',e=>{
    if(e.code!=='KeyE'||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return;
    if(!eligible()&&!snowEligible())return;
    e.preventDefault();e.stopImmediatePropagation();if(snowEligible())snowAction();else action();
  },true);
  host.on('render',()=>{
    showShape(dug);snowShape?.(dug===2);
    if(snowAct)snowAct.hidden=!snowEligible();
    act.hidden=!eligible();
    if(!act.hidden){
      const next=dug===2?'切通しを進む':dug===1?'残りの土砂をどける':'崩れた峠道を掘る';
      if(act.textContent!==next)act.textContent=next;
    }
  });
}
