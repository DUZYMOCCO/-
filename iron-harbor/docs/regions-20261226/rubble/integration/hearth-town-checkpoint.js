import {townLandings} from '../03_field/hearth-town-transit.js';
import {clearance,dockAt,dockOf,newDrive} from '../03_field/hearth-lake-drive.js';

export const HEARTH_TOWN_KEY='metal-tank-trial-20261226:hearth-town:v1';
const areas=new Set(['surface',...townLandings().map(stop=>stop.id)]);

// Only town location and the vehicle floor's parked pose belong here.
// Field world, cargo, inventory and field fast-travel rules remain authoritative
// in their own save. In particular, this checkpoint cannot deliver anything.
export function parkedTownVehicle(dock,pose){
 if(!dockOf(dock)||!pose||![pose.x,pose.z,pose.a].every(Number.isFinite))return null;
 const {x,z}=pose,a=Math.atan2(Math.sin(pose.a),Math.cos(pose.a));
 const p={x,z,a,v:0};
 return dockAt(p)?.room===dock&&clearance(p)?{dock,x,z,a}:null;
}

export function hearthTownState(raw){
 const place=areas.has(raw?.place)?raw.place:'surface';
 const atGate=raw?.atGate===true&&!!dockOf(place);
 return {place,atGate,benchBack:raw?.benchBack==='garage'?'garage':'hall',
  parked:parkedTownVehicle(raw?.parked?.dock,raw?.parked)};
}

export function readHearthTown(storage){
 try{return hearthTownState(JSON.parse(storage?.getItem(HEARTH_TOWN_KEY)??'null'));}
 catch{return hearthTownState(null);}
}

export function writeHearthTown(storage,next){
 if(!storage)return false;
 try{storage.setItem(HEARTH_TOWN_KEY,JSON.stringify(hearthTownState(next)));return true;}
 catch{return false;}
}

export function townDriveStart(dock,parked){
 const d=dockOf(dock);
 if(!d||parked&&parked.dock!==dock)return null;
 const p=parkedTownVehicle(dock,parked);
 // Before the first trip the floor offers the same training entrance as before.
 // Once it is parked, board at that stop without turning or moving the hull.
 return p?{...newDrive(p.z,p.a),x:p.x}:newDrive(d.z+2.4*Math.cos(d.a),d.a);
}

export function canRestoreHearthTown(field){
 return field?.atHome===true&&!field.destination&&!field.cargo&&!field.rescuePassenger
   &&!Object.values(field.cargoGoods||{}).some(n=>n>0)
   &&!Object.values(field.digCargo||{}).some(n=>n>0)
   &&(!field.evacuationMode||field.evacuationMode==='vehicle');
}
