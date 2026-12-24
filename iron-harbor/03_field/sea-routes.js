// Data-only route stub for a future expansion, plus one frozen map marker for
// the eastern shallows crossing. Nothing here adds terrain, collision, a gate
// obstacle, fast travel or a destination transition.
const PORTAL=Object.freeze({x:420,z:-300,heading:Math.PI/2,r:7});
const WRECK_SEA=Object.freeze({
  id:'wreck-sea',
  name:'瓦礫の海',
  from:'tide',
  fromName:'シオ',
  terrain:'水没市街',
  kind:'sea-gate',
  note:'シオの東にあるアサセから水没市街（瓦礫の海）へ抜ける将来の海路。地形・敵・報酬は未実装。',
  // シオの東。既存の東端道路から浅瀬へ入った位置、東向き。
  portal:PORTAL,
  // Same shape as the existing world map pins: id, type, name, x, z, r, trade, good.
  marker:Object.freeze({
    id:'wreck-sea',type:'sea-route',name:'アサセ',
    x:PORTAL.x,z:PORTAL.z,r:PORTAL.r,
    trade:'シオの東。瓦礫の海への道は未開通。',good:'',
  }),
  futureScale:Object.freeze({
    area:'瓦礫の海（水没市街）全体',
    status:'not-implemented',
    note:'将来拡張の別区画。寸法・地形・敵配置は未定。',
  }),
});
export const SEA_ROUTES=Object.freeze({'wreck-sea':WRECK_SEA});
export const SEA_ROUTE_MARKERS=Object.freeze(Object.values(SEA_ROUTES).map(route=>route.marker));
export function routeFrom(id){
  return Object.hasOwn(SEA_ROUTES,id)?SEA_ROUTES[id]:null;
}
