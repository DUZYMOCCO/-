// One optional drive-in connector. The parent terrain, physics and saves stay untouched.
import * as T from '../../03_field/vendor/three.module.min.js';
import {heightAt, isBlocked, roadDistance, terrainAt} from '../../03_field/world.js';

const START=Object.freeze({x:215.6,z:-346.4});
const END=Object.freeze({x:253.1,z:-411.3519052838329});
const LENGTH=Math.hypot(END.x-START.x,END.z-START.z);
const DX=(END.x-START.x)/LENGTH,DZ=(END.z-START.z)/LENGTH;
const HALF=6, GATE=5, ENTRY=8;
const point=(at,side=0)=>({x:START.x+DX*at-DZ*side,z:START.z+DZ*at+DX*side});

export function createWildernessPlan({distance=roadDistance,blocked=isBlocked,ground=terrainAt}={}){
 if(distance(START.x,START.z)>.02 || distance(END.x,END.z)<25)return null;
 for(let i=0;i<=Math.ceil(LENGTH);i++){
  const {x,z}=point(LENGTH*i/Math.ceil(LENGTH));
  if(blocked(x,z,3.4,{treads:true})||ground(x,z).type==='shallow')return null;
 }
 return Object.freeze({id:'dry-road-to-ginkgo',mode:'main-field',wilderness:true,
  from:START,to:END,length:LENGTH,gate:Object.freeze({...END,r:GATE}),
  halfWidth:HALF,minDriven:LENGTH-ENTRY-GATE,maxSpeed:22});
}

// Directional witness: start at the fork, stay on the earth track, physically
// reach the far end. A save/load jump, shortcut, or backing in cannot open it.
export function observeWilderness(watch,sample,plan=watch.plan){
 if(!plan)return watch;
 const {x,z,dt,speed}=sample;
 if(!Number.isFinite(x)||!Number.isFinite(z))return watch;
 const p={x,z}, old=watch.last;
 const travelled=old?Math.hypot(x-old.x,z-old.z):0;
 const max=Math.max(.6,plan.maxSpeed*(Number.isFinite(dt)&&dt>0?dt:1/60)*1.25+.05);
 const along=(x-START.x)*DX+(z-START.z)*DZ;
 const cross=Math.abs((x-START.x)*DZ-(z-START.z)*DX);
 const lane=cross<=HALF&&along>=-ENTRY&&along<=LENGTH+GATE;
 const dc=Math.hypot(x-END.x,z-END.z);
 watch.distanceToGate=dc;watch.inZone=dc<=GATE;
 watch.x=x;watch.z=z;watch.last=p;watch.samples++;
 if(travelled>max){watch.rejectedJumps++;watch.armed=false;}
 else if(!lane){watch.armed=false;watch.total+=travelled;}
 else {
  watch.total+=travelled;
  if(along<=ENTRY&&!watch.armed){watch.armed=true;watch.startAlong=Math.max(0,along);}
  const forward=old?(x-old.x)*DX+(z-old.z)*DZ:0;
  if(forward<-.02&&Number.isFinite(watch.highAlong)&&along<watch.highAlong-5)watch.armed=false;
  if(watch.armed)watch.highAlong=Math.max(along,watch.highAlong??along);
 }
 if(!watch.armed)watch.highAlong=undefined;
 watch.driven=watch.armed?Math.max(0,along-watch.startAlong):0;
 // Require forward motion at the physical crossing, not merely persistence.
 const forward=old?(x-old.x)*DX+(z-old.z)*DZ:0;
 watch.inward=travelled>.005&&forward>.003&&speed>0;
 watch.arrived=Boolean(watch.armed&&watch.inZone&&watch.driven>=plan.minDriven-1e-6
  && (watch.inward||watch.arrived));
 return watch;
}

export function mayEnterWilderness(watch,state,{paused=false,otherScreen=false,autoDriving=false}={}){
 return !!(watch?.arrived && watch.inward && state && state.speed>0 && !paused&&!otherScreen&&!autoDriving
  && !state.disabled&&!state.townSeat&&!state.tier&&!state.thermal
  && (!state.evacuationMode||state.evacuationMode==='vehicle'));
}

// A single unlit mesh: an old paired wheel track, skinned to the existing ground.
// No lights, props, colliders, terrain changes, shaders or external assets.
export function addWildernessTrack(scene,plan,groundY=heightAt){
 if(!scene?.add||!plan)return ()=>{};
 const vertices=[],colors=[],ink=new T.Color(0x5e482f);
 const width=.29, segments=Math.ceil(LENGTH/1.6);
 function quad(a,b,side){
  for(const [v,s] of [[a,side-width],[a,side+width],[b,side-width],
                       [b,side-width],[a,side+width],[b,side+width]]){
   const {x,z}=point(v,s);vertices.push(x,groundY(x,z)+.035,z);
   const wear=.90+.10*Math.sin(v*.72+side);
   colors.push(ink.r*wear,ink.g*wear,ink.b*wear);
  }
 }
 for(let i=0;i<segments;i++)for(const side of [-1.1,1.1])quad(LENGTH*i/segments,LENGTH*(i+1)/segments,side);
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.39,
  depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1});
 const mesh=new T.Mesh(geometry,material);
 mesh.name='Wilderness • old wheel tracks to the gold leaf sea';
 scene.add(mesh);
 return ()=>{mesh.removeFromParent();geometry.dispose();material.dispose();};
}
