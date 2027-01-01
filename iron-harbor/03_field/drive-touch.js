export function driveStickAxes(x,y){
  const scale=Math.max(1,Math.hypot(x,y));x/=scale;y/=scale;
  return {x,y,steer:Math.abs(x)<.15?0:Math.sign(x)*(Math.abs(x)-.15)/.85,
    throttle:Math.abs(y)<.13?0:Math.sign(y)*(Math.abs(y)-.13)/.87};
}

export function bindDriveTouch(doc,{blocked=()=>false,change=()=>{}}={}){
  const win=doc.defaultView,q=id=>doc.getElementById(id);
  const pad=q('drive-pad'),thumb=q('drive-stick'),forward=q('drive-forward'),back=q('drive-back');
  const events=new AbortController(),signal=events.signal;
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal});
  const pedals=new Map();
  let stickId=null,steer=0,stickThrottle=0,portrait=win.innerWidth<win.innerHeight;
  const held=dir=>[...pedals.values()].includes(dir);
  function resetStick(){stickId=null;steer=stickThrottle=0;thumb.style.transform='none';}
  function refresh(){forward.classList.toggle('held',held(1));back.classList.toggle('held',held(-1));}
  function clear(){if(stickId===null&&!pedals.size)return;resetStick();pedals.clear();refresh();change();}
  function capture(el,id){try{el.setPointerCapture(id);}catch{}}
  function begin(e){return !blocked()&&(e.pointerType!=='mouse'||e.button===0);}
  function drag(e){
    if(e.pointerId!==stickId)return;
    const b=pad.getBoundingClientRect(),r=b.width*.34;
    if(!r)return;
    const a=driveStickAxes((e.clientX-b.left-b.width*.5)/r,(b.top+b.height*.5-e.clientY)/r);
    steer=a.steer;stickThrottle=a.throttle;
    thumb.style.transform='translate('+a.x*r+'px,'+-a.y*r+'px)';
    change();
  }
  on(pad,'pointerdown',e=>{if(stickId!==null||!begin(e))return;e.preventDefault();stickId=e.pointerId;capture(pad,stickId);drag(e);});
  on(pad,'pointermove',drag);
  function end(e){
    let changed=pedals.delete(e.pointerId);
    if(e.pointerId===stickId){resetStick();changed=true;}
    if(changed){refresh();change();}
  }
  for(const [el,dir] of [[forward,1],[back,-1]]){
    on(el,'pointerdown',e=>{if(!begin(e))return;e.preventDefault();pedals.set(e.pointerId,dir);refresh();capture(el,e.pointerId);change();});
  }
  for(const el of [win,pad,forward,back])
    for(const type of ['pointerup','pointercancel','lostpointercapture'])on(el,type,end);
  on(win,'blur',clear);on(win,'pagehide',clear);
  on(doc,'visibilitychange',()=>{if(doc.hidden)clear();});
  on(win,'resize',()=>{const next=win.innerWidth<win.innerHeight;if(next!==portrait)clear();portrait=next;});
  return {input:()=>({steer,throttle:Number(held(1))-Number(held(-1))||stickThrottle}),
    get stickThrottle(){return stickThrottle;},get forward(){return held(1);},get back(){return held(-1);},
    clear,dispose(){events.abort();clear();}};
}
