// Opt-in, unmarked roadside salvage. The ceramic carrier holds old copper line.
export const DRY_RUIN=Object.freeze({
  id:'dryRuinCoil',type:'dry-ruin',name:'干海盆の倒壊小屋',good:'碍子に残った銅線',x:79.4,z:-354.3,r:2.5
});
export const DRY_RUIN_RECEIPT='excavation:dryRuinCoil:v1';

export function dryRuinAction(s){
  if(!s.dryRuinPreview||s.dryRuinPaid||s.disabled||s.turnTarget!==null||
    !Number.isFinite(s.x)||!Number.isFinite(s.z)||!s.cargoGoods||
    !Number.isFinite(s.speed)||Math.abs(s.speed)>=.8||
    Object.hasOwn(s.cargoGoods??{},DRY_RUIN.good)||
    Math.hypot(s.x-DRY_RUIN.x,s.z-DRY_RUIN.z)>DRY_RUIN.r)return null;
  return {marker:DRY_RUIN,type:'dry-ruin-find',label:'砂を払って銅線を拾う'};
}
export function takeDryRuinCoil(s){
  if(!dryRuinAction(s))return false;
  s.cargoGoods[DRY_RUIN.good]=1;
  return true;
}
export const looseDryRuinCoil=goods=>goods?.[DRY_RUIN.good]===1?1:0;
