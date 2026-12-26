// Existing shallow entrance pin. The visible coast has landscape dressing in
// the private playtest; the deep sea still adds no gate, travel or save rules.
const PORTAL=Object.freeze({x:420,z:-300,heading:Math.PI/2,r:7});
const WRECK_SEA=Object.freeze({
  id:'wreck-sea',
  name:'瓦礫の海',
  from:'tide',
  fromName:'シオ',
  terrain:'水没市街',
  kind:'sea-gate',
  note:'シオの東道からアサセまで走れる。廃車の山の先に瓦礫の海が見える。沖の奥は未開通。',
  // シオの東。既存の東端道路から浅瀬へ入った位置、東向き。
  portal:PORTAL,
  // Same shape as the existing world map pins: id, type, name, x, z, r, trade, good.
  marker:Object.freeze({
    id:'wreck-sea',type:'sea-route',name:'アサセ',
    x:PORTAL.x,z:PORTAL.z,r:PORTAL.r,
    trade:'シオの東道にある浅瀬。瓦礫の海の入口。沖の奥は未開通。',good:'',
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
