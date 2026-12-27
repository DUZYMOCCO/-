// Local coordinates are shared by the church facade, colored light and its solid edges.
export const CHURCH=Object.freeze({x:-10.1,z:-33.4,yaw:Math.PI-.19});
export const OLD_STAIR=Object.freeze({x:-6.6,z:-1.9});
export function churchPoint(u,v){
 const {x,z,yaw}=CHURCH,co=Math.cos(yaw),si=Math.sin(yaw);
 return [x+u*co+v*si,z-u*si+v*co];
}
export function starterPlot(x,z){return Math.abs(x)<23&&z>=-30&&z<21;}
