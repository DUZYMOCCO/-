import * as T from './vendor/three.module.min.js';
import {makeGardenCrops} from './garden-crops.js';
import {makeGardenWater} from './garden-water.js';
import {makeGardenVault} from './garden-vault.js';
import {makeGardenLife} from './garden-life.js';
import {makeGardenHarvest} from './garden-harvest.js';
import {occupants} from './hearth-citizen-roster.js';
import {makeCitizenGroup} from './hearth-citizen-art.js';
import {newGardenWalker,walkGarden,lookGarden,stairLevel,LANDING_STOP} from './garden-path.js';
export function makeGardenRoom(){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(57,1,.07,65);
 scene.background=new T.Color(0x242c2b);scene.fog=new T.FogExp2(0x47514b,.019);
 const water=makeGardenWater(scene),vault=makeGardenVault(scene,water),crops=makeGardenCrops(scene);
 makeGardenLife(scene);
 makeGardenHarvest(scene);
 const locals=makeCitizenGroup(scene,occupants('garden'));
 let p=newGardenWalker(); const eye=new T.Vector3();
 return {
  reset(skip){p=newGardenWalker();if(skip){p.auto=false;p.z=LANDING_STOP;p.y=stairLevel(p.z);}},
  setMove(dir){p.auto=false;p.move=Math.sign(dir);},stop(){p.move=0;},look(dx,dy){lookGarden(p,dx,dy);},get position(){return {x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch};},
  draw(renderer,aspect,dt,t){
   walkGarden(p,dt);const f=aspect<.81?67:54;
   if(camera.aspect!==aspect||camera.fov!==f){camera.aspect=aspect;camera.fov=f;camera.updateProjectionMatrix();}
   camera.position.set(p.x,p.y+1.59,p.z);
   eye.set(Math.sin(p.yaw)*Math.cos(p.pitch),Math.sin(p.pitch),-Math.cos(p.yaw)*Math.cos(p.pitch)).add(camera.position);
   camera.lookAt(eye);water.update(t);vault.update(t);renderer.render(scene,camera);
  },dispose(){
   locals.dispose();const g=new Set(),m=new Set();scene.traverse(o=>{if(o.geometry)g.add(o.geometry);if(o.material)for(const v of Array.isArray(o.material)?o.material:[o.material])m.add(v);});
   vault.dispose();water.dispose?.();crops?.dispose?.();for(const v of g)v.dispose();for(const v of m)v.dispose();
  }
 };
}
