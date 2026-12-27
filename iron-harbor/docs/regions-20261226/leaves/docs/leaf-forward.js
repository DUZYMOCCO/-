// Shared native forward button; only supplies throttle, not turning or scene state.
export function attachLeafForward(button,changed){
 let pointer=null,key=null;
 const no=()=>{};
 if(!button)return {held:false,used:no,dispose:no};
 const signal=()=>{button.classList.toggle('held',pointer!==null||key!==null);changed();};
 const release=()=>{if(pointer===null&&key===null)return;pointer=key=null;signal();};
 const down=e=>{if(e.button!==0||!e.isPrimary||pointer!==null||key!==null)return;e.preventDefault();pointer=e.pointerId;try{button.setPointerCapture(pointer);}catch{}signal();};
 const up=e=>{if(e.pointerId===pointer)release();};
 const kd=e=>{if(!['Enter','Space'].includes(e.code))return;e.preventDefault();e.stopPropagation();if(e.repeat||pointer!==null||key!==null)return;key=e.code;signal();};
 const ku=e=>{if(!['Enter','Space'].includes(e.code))return;e.preventDefault();e.stopPropagation();if(e.code===key)release();};
 const hooks=[[button,'pointerdown',down],[button,'keydown',kd],[button,'keyup',ku],[button,'blur',release],[globalThis,'blur',release],[document,'visibilitychange',release],...['pointerup','pointercancel','lostpointercapture'].map(k=>[button,k,up])];
 for(const [el,k,fn] of hooks)el.addEventListener(k,fn);
 return {get held(){return pointer!==null||key!==null;},used:()=>{if(!button.classList.contains('used'))button.classList.add('used');},dispose(){for(const [el,k,fn] of hooks)el.removeEventListener(k,fn);}};
}
