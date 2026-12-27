// Render-side policies only. Distances are fictional scene units, not combat values.
// The camera, depth buffer, time-mixed fog and opponent silhouette stay in one world pass.
export const VIEWS=Object.freeze([
  Object.freeze({id:'normal',fov:51,detailLimit:38}),
  Object.freeze({id:'lens1',fov:30,detailLimit:132}),
  Object.freeze({id:'lens2',fov:18,detailLimit:255}),
]);
const safe=(n,fallback=0)=>Number.isFinite(n)?n:fallback;
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const smooth=(n)=>{const t=clamp(n,0,1);return t*t*(3-2*t);};
export function lightingAt(hour){
  const h=((safe(hour,12)%24)+24)%24;
  const day=h<5.3||h>=20.2?0:h<7.2?smooth((h-5.3)/1.9):h<17.1?1:1-smooth((h-17.1)/3.1);
  return {hour:h,day,night:1-day,twilight:4*day*(1-day)};
}
export function lensAt(tier,nightVision=false){
  const index=clamp(Math.trunc(safe(tier)),0,2);
  return {...VIEWS[index],nightVision:Boolean(nightVision)};
}
export function detailVisible(view,distance,screenRadius){
  return Number.isFinite(distance)&&distance>=0&&distance<=view.detailLimit&&
    Number.isFinite(screenRadius)&&screenRadius>=0&&screenRadius<=(view.id==='normal'?1.2:.91);
}
export function detailCandidate(view,items){
  return items.filter(x=>detailVisible(view,x.distance,x.screenRadius))
    .sort((a,b)=>a.screenRadius-b.screenRadius||a.distance-b.distance)[0]?.id??null;
}