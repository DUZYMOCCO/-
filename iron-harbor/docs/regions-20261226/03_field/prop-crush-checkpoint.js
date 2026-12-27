export const PROP_CRUSH_SAVE='metal-tank-trial-20261226.prop-crush.v1';

function storage(){try{return globalThis.localStorage}catch{return null}}
export function propCrushCheckpoint(places,store=storage()){
  const ids=new Set(places.map(p=>p.id));
  const clean=list=>Array.isArray(list)?[...new Set(list.filter(id=>ids.has(id)))]:[];
  function restore(){
    try{return clean(JSON.parse(store?.getItem(PROP_CRUSH_SAVE)??'[]'));}
    catch{return [];}
  }
  function remember(seen){
    try{
      // Merge with a newer value if another open tab crushed a different prop.
      const keep=clean([...restore(),...seen]);
      store?.setItem(PROP_CRUSH_SAVE,JSON.stringify(keep));
    }catch{/* Storage policy must never interrupt driving. */}
  }
  return {restore,remember};
}
