// A shallow surface find. It is not a route pin, chassis or underground entrance.
export const SALT_CACHE=Object.freeze({
  id:'saltCache',type:'salt-cache',name:'砂埋もれの整備箱',good:'塩溜の整備箱',
  x:-10,z:-205,r:3.35,
});
export const SALT_CACHE_RECEIPT='excavation:saltCache:v1';
export function saltCacheInteraction(s){
  if(s.saltCacheCollected||s.disabled||!Number.isFinite(s.speed)||Math.abs(s.speed)>=1.0||s.turnTarget!==null)return null;
  if(Math.hypot(s.x-SALT_CACHE.x,s.z-SALT_CACHE.z)>SALT_CACHE.r)return null;
  return {marker:SALT_CACHE,type:'salt-cache-found',label:'整備箱を掘り出す'};
}
