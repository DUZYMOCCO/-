// Local screen slots for the single transparent town line. The town tour
// measures each slot's real text box and calls pickTownLineSlot with the
// rectangles of the controls that must stay readable: walking buttons, doorway
// prompt, map toggle/panel, plus the header, guild board and hint. Pure
// geometry so Node can check it without a browser.
// Only off-centre spots are offered: the screen centre is never a candidate,
// and there is no centred "above-controls" or mid-height slot here.
export const TOWN_LINE_SLOTS=Object.freeze(['above-walk','top-right']);
export const TOWN_LINE_CLEARANCE=6;

const span=(a,b)=>Math.max(0,b-a);
export function overlapArea(a,b){
 return span(Math.max(a.left,b.left),Math.min(a.right,b.right))*span(Math.max(a.top,b.top),Math.min(a.bottom,b.bottom));
}
export function outsideArea(rect,viewport){
 const w=span(rect.left,rect.right),h=span(rect.top,rect.bottom);
 return Math.max(0,-rect.left)*h+Math.max(0,rect.right-viewport.width)*h+
  Math.max(0,-rect.top)*w+Math.max(0,rect.bottom-viewport.height)*w;
}
export function townLineRectCost(rect,blockers,viewport,clearance=TOWN_LINE_CLEARANCE){
 let cost=outsideArea(rect,viewport);
 for(const b of blockers||[]){
  cost+=overlapArea(rect,{left:b.left-clearance,right:b.right+clearance,top:b.top-clearance,bottom:b.bottom+clearance});
 }
 return cost;
}
// Preference order decides ties: the first offered slot with zero cost wins.
// A slot that is not in TOWN_LINE_SLOTS is ignored even if handed in. When
// every offered slot clips or touches a control there is no answer: null tells
// the caller to hide the line rather than show it over something.
export function pickTownLineSlot(candidates,blockers,viewport,clearance=TOWN_LINE_CLEARANCE){
 const list=candidates||[];
 for(let i=0;i<list.length;i++){
  const c=list[i];if(!c?.rect)continue;
  if(!TOWN_LINE_SLOTS.includes(c.slot))continue;
  const cost=townLineRectCost(c.rect,blockers||[],viewport,clearance);
  if(cost===0)return {slot:c.slot,rect:c.rect,cost,index:i};
 }
 return null;
}
