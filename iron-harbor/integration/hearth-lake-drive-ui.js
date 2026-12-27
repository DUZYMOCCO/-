import {newDrive,drive,segment,wetGate,dockAt,nextDock} from '../03_field/hearth-lake-drive.js';
import {makeLakeDriveScene} from '../03_field/hearth-lake-drive-art.js';

import {townDriveStart} from './hearth-town-checkpoint.js';

export function mountLakeDrive(T,parent,{onReturn,onDock,inputCanvas=null}) {
 const root=document.createElement('section');
 root.hidden=true;root.setAttribute('aria-label','ロカの車両路');
 root.className='lake-drive';
 root.innerHTML='<header><small>ロカ ／ 車両路の試走</small><strong></strong><progress max="165" value="0"></progress></header><output></output><button data-lake-dock hidden>降りる</button><button data-lake-leave>試走をやめる</button><div class="lake-steer"><button data-lake-axis="left" aria-label="左に曲がる">◀</button><button data-lake-axis="right" aria-label="右に曲がる">▶</button><button data-lake-axis="pivot" aria-label="その場で切り返す">↻</button></div><div class="lake-traction"><button data-lake-axis="back" aria-label="後退">後退</button><button data-lake-axis="go" aria-label="前進">前進</button></div>';
 const style=document.createElement('style');style.textContent=`
 .lake-drive{position:fixed;inset:0;z-index:42;color:#f8e9c8;font:600 15px/1.4 system-ui;touch-action:none;--pad:max(15px,env(safe-area-inset-bottom))}
 .lake-drive[hidden],.lake-drive [hidden]{display:none!important}
 .lake-drive header,.lake-drive output{position:absolute;border:1px solid #95835d;border-left:3px solid #d9a654;background:#192e37e6;border-radius:5px;padding:7px 12px}
 .lake-drive header{top:max(14px,env(safe-area-inset-top));left:var(--pad);display:grid;gap:2px}
 .lake-drive header small{color:#b4d5da;font-size:11px}.lake-drive header strong{font-size:19px}.lake-drive progress{width:115px;height:6px;accent-color:#e2b075}
 .lake-drive output{left:50%;transform:translateX(-50%);bottom:calc(var(--pad) + 62px);width:max-content;max-width:85%;text-align:center;font-size:13px}
 .lake-drive button{touch-action:none;user-select:none;border-radius:8px;min-width:44px;min-height:46px;border:1px solid #b59b72;background:#203741eb;color:#ffe7b7;font:inherit;padding:6px 11px}
 .lake-drive button:active{background:#415767}.lake-drive button:disabled{opacity:.4}
 .lake-drive [data-lake-leave]{position:absolute;top:max(14px,env(safe-area-inset-top));right:var(--pad)}
 .lake-steer,.lake-traction{position:absolute;bottom:var(--pad);display:flex;gap:4px}
 .lake-steer{left:var(--pad)}.lake-traction{right:var(--pad)}
 .lake-traction [data-lake-axis=go]{background:#544530}
 .lake-drive [data-lake-dock]{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(var(--pad) + 112px);background:#5a4630;border-color:#e2b075;max-width:86%}
 `;
 document.head.append(style);parent.append(root);
 let scene=null,p=newDrive(),stamp=0,leaveName='',dockRoom='';
 const out=root.querySelector('output'),title=root.querySelector('strong'),bar=root.querySelector('progress'),leave=root.querySelector('[data-lake-leave]'),pivot=root.querySelector('[data-lake-axis=pivot]'),dockButton=root.querySelector('[data-lake-dock]'),sub=root.querySelector('header small');
 const holds=new Map(),keys=new Set(),unlisten=[];
 const on=(a,e,cb,opts)=>{a.addEventListener(e,cb,opts);unlisten.push(()=>a.removeEventListener(e,cb,opts));};
 for(const b of root.querySelectorAll('[data-lake-axis]')){
  on(b,'pointerdown',e=>{e.preventDefault();holds.set(e.pointerId,b.dataset.lakeAxis);b.setPointerCapture(e.pointerId);});
  for(const k of ['pointercancel','pointerup','lostpointercapture'])on(b,k,e=>holds.delete(e.pointerId));
 }
 const keyMap={ArrowUp:'go',KeyW:'go',ArrowDown:'back',KeyS:'back',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',KeyR:'pivot'};
 function key(e){
  if(root.hidden)return;
  // Enter follows the focused control, not the global disembark shortcut.
  const enterControl=e.code==='Enter'&&e.target?.closest?.('button');
  if(enterControl&&root.contains(enterControl)){
   if(enterControl!==leave&&enterControl!==dockButton)return;
   e.preventDefault();e.stopImmediatePropagation();
   if(e.type==='keydown'&&!e.repeat){
    if(enterControl===leave)onReturn();
    else if(!dockButton.hidden&&dockRoom)onDock?.(dockRoom);
   }
   return;
  }
  const stepped=(e.code==='KeyE'||e.code==='Enter')&&!dockButton.hidden;
  if(e.code==='Escape'||keyMap[e.code]||stepped){
   e.preventDefault();e.stopImmediatePropagation();
   if(e.code==='Escape'){if(e.type==='keydown'&&!e.repeat)onReturn();return;}
   if(stepped){if(e.type==='keydown'&&!e.repeat&&dockRoom)onDock?.(dockRoom);return;}
   // Losing focus clears keys. A repeat from a key still held during
   // the switch must not start the vehicle again.
   if(e.type==='keydown'){if(!e.repeat)keys.add(e.code);}
   else keys.delete(e.code);
  }
 }
 function releaseMotion(){keys.clear();holds.clear();}
 on(window,'keydown',key,true);on(window,'keyup',key,true);on(window,'blur',releaseMotion);
 // The shared renderer pauses the field, not the DOM. Invalidate all old
 // holds, including input made before the renderer has recovered.
 if(inputCanvas){
  on(inputCanvas,'webglcontextlost',releaseMotion);
  on(inputCanvas,'webglcontextrestored',releaseMotion);
 }
 // A physical hold on touch does not wait for a synthesized click suppressed by the field.
 let touch=null,touchAt=-1e5,compat=null;
 on(window,'pointerdown',()=>{compat=null;},true);
 on(window,'click',e=>{
  const c=compat;
  if(!c||!e.detail||performance.now()-touchAt>650||Math.hypot(e.clientX-c[0],e.clientY-c[1])>=13)return;
  compat=null;e.preventDefault();e.stopImmediatePropagation();
 },true);
 on(leave,'pointerdown',e=>{if(e.pointerType==='touch')touch=[e.pointerId,e.clientX,e.clientY];});
 on(leave,'pointerup',e=>{if(touch?.[0]===e.pointerId&&Math.hypot(e.clientX-touch[1],e.clientY-touch[2])<13){e.preventDefault();touchAt=performance.now();compat=[e.clientX,e.clientY];onReturn();}touch=null;});
 on(leave,'pointercancel',()=>{touch=null;});
 on(leave,'click',e=>{if(!e.detail||performance.now()-touchAt>500)onReturn();});
 // Stepping out is its own stationary press; it never fires from a steering hold.
 let dockTouch=null,dockPressed=-1e5;
 on(dockButton,'pointerdown',e=>{if(e.pointerType==='touch')dockTouch=[e.pointerId,e.clientX,e.clientY];});
 on(dockButton,'pointerup',e=>{const f=dockTouch;dockTouch=null;
  if(!f||f[0]!==e.pointerId||Math.hypot(e.clientX-f[1],e.clientY-f[2])>=13)return;
  e.preventDefault();dockPressed=performance.now();compat=[e.clientX,e.clientY];if(dockRoom)onDock?.(dockRoom);});
 on(dockButton,'pointercancel',()=>{dockTouch=null;});
 on(dockButton,'click',e=>{if(!e.detail||performance.now()-dockPressed>500){if(dockRoom)onDock?.(dockRoom);}});
 function close(){root.hidden=true;scene?.dispose();scene=null;keys.clear();holds.clear();dockRoom='';dockButton.hidden=true;delete root.dataset.driveDock;}
 return {
  start(rig,{dock='ramp',parked=null}={}){
   const start=townDriveStart(dock,parked);if(!start)return false;
   close();p=start;
   stamp=0;leaveName='';scene=makeLakeDriveScene(T,rig);root.hidden=false;leave.focus({preventScroll:true});return true;},
  close,cancelMotion:releaseMotion,
  draw(renderer,aspect,dt){
   if(!scene)return;
   const v=new Set([...holds.values(),...[...keys].map(k=>keyMap[k])]);
   p=drive(p,{gas:+v.has('go')-v.has('back'),steer:+v.has('right')-v.has('left'),pivot:+v.has('pivot')},dt);
   const stage=segment(p.z);stamp+=dt||0;
   const landing=onDock?dockAt(p):null;
   dockRoom=landing?landing.room:'';dockButton.hidden=!landing;
   if(landing)dockButton.textContent=landing.label+'へ降りる';
   root.dataset.driveDock=dockRoom;
   root.dataset.driveStage=stage.id;root.dataset.driveZ=p.z.toFixed(2);root.dataset.driveX=p.x.toFixed(2);root.dataset.driveYaw=p.a.toFixed(3);root.dataset.driveArrived=String(p.arrived);
   // Wayfinding: name the next doorway on whichever way the vehicle is pointing.
   const ahead=nextDock(p.z,Math.cos(p.a)>=0?1:-1);
   root.dataset.driveNext=ahead?.room||'';
   const subText='ロカ ／ 車両路の試走'+(ahead?' ・ 次 '+ahead.label+' '+Math.round(Math.abs(ahead.z-p.z))+'m':'');
   if(sub.textContent!==subText)sub.textContent=subText;
   title.textContent=stage.label;bar.value=Math.min(165,Math.max(0,p.z));
   const canPivot=['apron','garage','surface'].includes(stage.id)&&Math.abs(p.v)<.12;
   pivot.disabled=!canPivot;
   const goal=landing?landing.label+'の前で停車中。降りれば町の同じ扉に出る。':p.arrived?'往復完了。旧搬入口から戻れます。':p.z>wetGate-8?'水没洞は未開通。後退して転回場へ。':p.bump&&p.v===0?'余裕のある方向へ切り返そう。':stage.id==='apron'?'転回場。停止して ↻ を長押しで切り返し。':stage.id==='surface'&&stamp<12?'前進を長押し ／ 左右で運転（PC: WASD・R）':'';
   out.textContent=goal;out.hidden=!goal;
   const n=p.arrived?'旧搬入口に戻る':'試走をやめる';if(leaveName!==n)leave.textContent=leaveName=n;
   scene.draw(renderer,p,aspect,dt);
  },
  get active(){return scene!==null;},
  get snapshot(){return {...p};},
  dispose(){close();unlisten.forEach(f=>f());style.remove();root.remove();}
 };
}
