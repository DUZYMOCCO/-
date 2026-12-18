// Safari may skip the synthesized click immediately after a captured drag.
// A short touch inside the same button counts once; keyboard and mouse still click.
export function seatTap(button,fn){
  let start=null,lastTouch=-Infinity;
  button.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch'&&!start)start={id:e.pointerId,x:e.clientX,y:e.clientY};
  });
  function clear(e){if(e.pointerId===start?.id)start=null;}
  button.addEventListener('pointercancel',clear);
  button.addEventListener('lostpointercapture',clear);
  button.addEventListener('pointerup',e=>{
    if(e.pointerId!==start?.id)return;
    const d=Math.hypot(e.clientX-start.x,e.clientY-start.y);start=null;
    if(d>13||!button.contains(document.elementFromPoint(e.clientX,e.clientY)))return;
    lastTouch=performance.now();
    fn();
  });
  button.addEventListener('click',e=>{
    if(e.detail===0||performance.now()-lastTouch>550)fn();
  });
}
