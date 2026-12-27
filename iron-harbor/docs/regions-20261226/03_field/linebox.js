// One loose spool beside the old relay. No new save keys, town stamps or objective markers.
export const RELAY=Object.freeze({id:'linebox',type:'cache',name:'旧線詰所',good:'旧線の銅巻',x:-4.96,z:-69});
export function nearLine(s){
  // The mechanical hook reaches the near lane without a steering detour.
  return !s.disabled && !s.excavated.includes(RELAY.id) &&
    Math.abs(s.x-RELAY.x)<8.5 && s.z>RELAY.z-13 && s.z<RELAY.z+26;
}
