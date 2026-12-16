// A ground landmark only: no map destination, path rerouting or old ruin slot.
export const DIG_GALLERY=Object.freeze({
  id:'digGallery',type:'dig-site',name:'埋没作業坑',x:-55,z:-270,r:3.6,
  dungeonId:'buried-line',
});
export const DIG_REWARD=Object.freeze({scrap:2,shell:0,coil:1});
export const DIG_RECEIPT='excavation:digGallery:v1';
export function nearDigGallery(s){
  return !s.disabled&&Math.abs(s.speed)<1.2&&s.turnTarget===null&&
    Math.hypot(s.x-DIG_GALLERY.x,s.z-DIG_GALLERY.z)<=DIG_GALLERY.r;
}
export function digInteraction(s){
  if(!nearDigGallery(s))return null;
  const entering=s.digGalleryOpen&&s.digGalleryCollected;
  return {marker:DIG_GALLERY,type:entering?'underground-enter':'excavation-open',
    label:entering?'地下入口へ':s.digGalleryOpen?'回収品を積む':'発掘する'};
}
