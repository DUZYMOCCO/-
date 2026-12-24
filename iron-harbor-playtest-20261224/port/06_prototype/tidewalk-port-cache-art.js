import * as T from '../03_field/vendor/three.module.min.js';
import {forge} from '../05_art/foundry.js';
import {buildLimpet,moveLimpet} from '../05_art/limpet.js';
import {heightAt} from '../03_field/world.js';
import {CACHE_ROUTE,CACHE_SITE} from './tidewalk-port-cache.js';

export function createPortCacheArt(scene){
 const group=new T.Group();group.name='ミナトの寄り道';scene.add(group);
 const kit=forge(T);
 const bug=buildLimpet(kit,new T.MeshBasicMaterial({vertexColors:true}));kit.clear();
 bug.scale.setScalar(1.25);group.add(bug);
 const crate=new T.Group();
 function box(w,h,d,x,y,z,c){
   const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color:c}));
   mesh.position.set(x,y,z);crate.add(mesh);
 }
 box(1.6,.95,1.1,0,.475,0,0xb48449);
 for(const x of [-.51,.51]){
   box(.11,.12,1.12,x,.94,0,0xcfc2a1);
   box(.11,.95,.04,x,.47,.557,0x665749);
 }
 crate.position.set(CACHE_SITE.x,heightAt(CACHE_SITE.x,CACHE_SITE.z-1.8),CACHE_SITE.z-1.8);
 group.add(crate);
 const pts=CACHE_ROUTE.points.map(([x,z])=>new T.Vector3(x,heightAt(x,z)+.23,z));
 const line=new T.Line(new T.BufferGeometry().setFromPoints(pts),new T.LineDashedMaterial({color:0xd9ab71,dashSize:.95,gapSize:.85}));
 line.computeLineDistances();group.add(line);
 return {update(cache,showCue){
   group.visible=showCue||cache.onBranch;
   const e=cache.battle?.enemies[0];
   bug.visible=cache.onBranch&&cache.phase==='encounter'&&Boolean(e?.hp>0);
   if(bug.visible){
     bug.position.set(e.x,heightAt(e.x,e.z)+.12,e.z);
     bug.rotation.y=-e.heading;
     moveLimpet(bug,e);
   }
   crate.visible=cache.onBranch&&cache.phase==='encounter'&&!cache.collected;
 }};
}
