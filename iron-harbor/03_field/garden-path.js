// Only the stone path is walkable. Beds and water are not collision surfaces.
export const PATH_MIN=-20.5, PATH_MAX=7.35;
export function stairLevel(z){return z<=3.05 ? .13 : .13+Math.min(10,Math.floor((z-3.05)/.43)+1)*.145;}
export const LANDING_STOP=5.56;
export function newGardenWalker(){return {z:7.03,x:-2.82,y:stairLevel(7.03),yaw:.38,pitch:-.16,move:0,auto:true};}
export function walkGarden(p,dt){
 dt=Math.max(0,Math.min(.085,Number.isFinite(dt)?dt:0));
 let velocity=p.move*2.75;
 if(p.auto){if(p.z>LANDING_STOP)velocity=-Math.min(1.44,(p.z-LANDING_STOP)/Math.max(dt,.0001));else p.auto=false;}
 p.z=Math.max(PATH_MIN,Math.min(PATH_MAX,p.z+velocity*dt));
 p.y+=(stairLevel(p.z)-p.y)*(1-Math.exp(-13*dt));
 // A slight bend in the aisle, not camera bob.
 const q=Math.max(0,Math.min(1,(3-p.z)/9));
 p.x=-2.82+.72*q*q*(3-2*q);
}
export function lookGarden(p,dx,dy){
 p.yaw=Math.max(-1.62,Math.min(1.72,p.yaw+dx));
 p.pitch=Math.max(-.69,Math.min(.81,p.pitch+dy));
}
