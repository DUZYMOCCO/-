import * as gear from '../02_workshop/workshop.js';

export const FIELD_KIT_KEY='metal-tank-trial-20261226:field-kit:v1';
const ids=Object.keys(gear.MATERIALS);
const bag=()=>Object.fromEntries(ids.map(k=>[k,0]));
export const rawFieldMaterials=(battle,looseScrap,spool)=>({
  scrap:(battle?.scrap??0)+looseScrap,
  shell:battle?.shell??0,
  coil:(battle?.coil??0)+Number(spool)
});
// Allocation is deterministic; returned amounts are the actual cargo to remove,
// not a second inventory. Town deliveries are deliberately not a material input.
export function allocateFieldMaterials(cost,battle,looseScrap,spool){
  const available=rawFieldMaterials(battle,looseScrap,spool);
  if(!ids.every(k=>Number.isSafeInteger(cost?.[k])&&cost[k]>=0&&cost[k]<=available[k]))return null;
  const carried=Object.fromEntries(ids.map(k=>[k,Math.min(cost[k],battle?.[k]??0)]));
  return {battle:carried,looseScrap:cost.scrap-carried.scrap,spool:cost.coil>carried.coil};
}
export const createFieldKit=()=>gear.createWorkshop();
export function readFieldKit(storage){
  const kit=gear.loadWorkshop(storage,FIELD_KIT_KEY)??createFieldKit();
  const manifest=kit.manifest;
  if(!manifest)return kit;
  if(Array.isArray(manifest.packed)&&new Set(manifest.packed).size===manifest.packed.length&&
    manifest.packed.every(id=>/^arm-[1-9][0-9]*$/.test(id))&&
    (manifest.active===null||manifest.packed.includes(manifest.active)))return kit;
  const clean={...kit};delete clean.manifest;return clean;
}
const manifest=kit=>kit.manifest??{packed:[],active:null};
const packedPrefix='packed-';
export const fieldActiveId=kit=>manifest(kit).active?packedPrefix+manifest(kit).active:kit.equipped.armor;
export const isPacked=(kit,id)=>manifest(kit).packed.includes(id);
export const isPackedActive=(kit,id)=>manifest(kit).active===id;
export function setCarriedPart(town,kit,id,carry){
  const m=manifest(kit);
  if(!town.parts.some(p=>p.id===id)||town.equipped.armor===id||
    m.active===id||m.packed.includes(id)===carry)return kit;
  const packed=carry?[...m.packed,id]:m.packed.filter(p=>p!==id);
  return {...kit,revision:kit.revision+1,manifest:{packed,active:m.active}};
}
export function availableFieldParts(town,kit){
  // The manifest holds IDs, never a second copy of a town item.
  return [...kit.parts,...manifest(kit).packed.flatMap(id=>{
    const p=town.parts.find(p=>p.id===id);
    return p&&town.equipped.armor!==id?[{...p,id:packedPrefix+p.id,packed:true}]:[];
  })];
}
export const writeFieldKit=(storage,kit)=>gear.saveWorkshop(storage,kit,FIELD_KIT_KEY);
const pendingCost=(recipe,coil)=>({scrap:gear.RECIPES[recipe]?.cost.scrap??0,
  shell:gear.RECIPES[recipe]?.cost.shell??0,coil:Number(coil)});
export function fieldQuote(kit,available,recipe,coil=false){
  if(!Object.hasOwn(gear.RECIPES,recipe)||typeof coil!=='boolean')return {ok:false,cost:bag(),missing:bag()};
  const cost=pendingCost(recipe,coil),missing=Object.fromEntries(ids.map(k=>[k,Math.max(0,cost[k]-(available[k]??0))]));
  if(ids.some(k=>missing[k]))return {ok:false,cost,missing};
  // Materials on the road have no assigned workshop grade. Use the existing
  // neutral grade and receipt/forge contract; the temporary receipt is for the
  // exact recipe cost only and forge leaves the portable inventory empty.
  const staged=gear.receiveLoot(kit,{id:'field-forge-'+(kit.parts.length+1),materials:cost,quality:2});
  const plan=gear.planCraft(staged,{recipe,coil});
  return {ok:plan.ok,cost,missing,staged,plan};
}
export function forgeFieldPart(kit,available,recipe,coil=false){
  const quote=fieldQuote(kit,available,recipe,coil);
  if(!quote.ok)return {...quote,state:kit};
  const made=gear.forge(quote.staged,{recipe,coil,mode:'auto',revision:quote.plan.revision});
  if(!made.ok)return {...quote,ok:false,state:kit};
  return {ok:true,state:made.state,cost:quote.cost,part:made.part};
}
export function projectedFieldLoadout(town,kit,id=fieldActiveId(kit)){
  if(id==='bare')return town; // the original armor already mounted on the vehicle
  const part=availableFieldParts(town,kit).find(p=>p.id===id);
  if(!part)return null;
  // Do not enumerate town stock in the camp shop or change the town's save.
  // A namespace also keeps a town #01 distinct from a camp #01.
  const portable={...part,id:'field-'+part.id};
  return {...town,parts:[portable],equipped:{...town.equipped,armor:portable.id}};
}
export function fieldFit(town,kit,id){
  const merged=projectedFieldLoadout(town,kit,id);
  return merged?gear.loadoutStatus(merged):{ok:false};
}
export function equipFieldPart(town,kit,id){
  if(id===fieldActiveId(kit)||!fieldFit(town,kit,id).ok)return kit;
  const m=manifest(kit);
  if(id.startsWith(packedPrefix)){
    return {...kit,revision:kit.revision+1,equipped:{...kit.equipped,armor:'bare'},
      manifest:{packed:m.packed,active:id.slice(packedPrefix.length)}};
  }
  const selected=gear.equip(kit,id);
  if(!m.active)return selected;
  if(id!=='bare'&&selected===kit)return kit;
  return {...selected,revision:kit.revision+1,manifest:{packed:m.packed,active:null}};

}
export function fieldRideProfile(town,kit){
  const active=projectedFieldLoadout(town,kit);
  return gear.rideProfile(active&&gear.loadoutStatus(active).ok?active:town);
}
