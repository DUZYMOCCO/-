import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';

// The dock remains clear. Waterworks artifacts are anchored on the old side deck.
export function makeHearthLakeDressing(scene){
 const solid=new Batch(),emit=new Batch(),iron=0x3d4c48,brass=0x8b7854,wood=0x695741,rock=0x4b635e;
 const box=(...a)=>solid.box(...a),tube=(c,a,b,r=.025,n=7)=>solid.beam(c,a,b,r,r,1,n);
 for(let i=0;i<12;i++)box([0x7c6752,wood,0x5f5945][i%3],-2.18,.108,2.92+i*.211,2.10,.094,.202);
 for(const x of [-3.19,-1.49])for(const z of [3.1,5.21]){
  solid.cyl(wood,x,-.40,z,.093,.99,8);tube(iron,[x,.153,z],[x,.91,z],.043);
 }
 tube(iron,[-3.19,.75,3.1],[-3.19,.75,5.2],.022);
 const cx=-2.58,cz=4.62;box(wood,cx,.188,cz,.50,.064,.49);
 solid.cyl(0x677662,cx,.437,cz,.189,.43,12);solid.cyl(0x829076,cx,.668,cz,.203,.057,11);
 solid.cyl(iron,cx,.254,cz,.197,.045,11);tube(brass,[cx-.11,.69,cz],[cx+.095,.69,cz],.023,7);
 for(let i=0;i<11;i++){
   const a=i*.55; const v=[-1.73+Math.cos(a)*.178,.167,3.47+Math.sin(a)*.144];
   const e=[-1.73+Math.cos(a+.57)*.178,.171,3.47+Math.sin(a+.57)*.144];tube(0x997d5c,v,e,.029,5);
 }
 const gx=-2.16,gz=3.99;solid.cyl(iron,gx,.62,gz,.053,.94,8);
 solid.cyl(iron,gx,1.10,gz,.184,.124,13,Math.PI/2);
 solid.cyl(0xa5a89a,gx,1.10,gz+.067,.154,.015,13,Math.PI/2);
 for(let j=0;j<8;j++) {const a=j*.67;box(iron,gx+Math.sin(a)*.115,1.1+Math.cos(a)*.115,gz+.080,.010,.032,.008,0,0,-a);}
 tube(0x564538,[gx,1.1,gz+.084],[gx+.063,1.183,gz+.085],.011,0);
 tube(0x5e8274,[gx,.56,gz],[gx,.56,gz-.52],.046);tube(0x5e8274,[gx,.56,gz-.52],[gx,-.69,gz-.52],.044);
 // Flooded opening is physically open, unreached shore just past the end of the wharf.
 const ax=-4.10,az=-13.7,R=1.85,height=1.75,depth=1.55;
 for(const x of [ax-R-.24,ax+R+.24]){
  box(rock,x,.339,az,.56,2.51,depth+.43);box(0x546c64,x,-.09,az+.365,.71,.58,depth+.41);
  box(0x819185,x,height-.052,az+.45,.679,.144,depth+.34);
 }
 const p=(a,z,r)=>[ax+r*Math.cos(a),height+r*.86*Math.sin(a),z];
 for(let i=0;i<16;i++){
  const a=Math.PI*i/16+.012,b=Math.PI*(i+1)/16-.012;const z=az+depth*.5;
  const c=i%2?rock:0x60766c;
  solid.face(c,2,p(a,z,R),p(b,z,R),p(b,z,R+.32),p(a,z,R+.32));
  solid.face(0x485e59,2,p(a,z,R),p(a,z-depth,R),p(b,z-depth,R),p(b,z,R));
 }
 emit.box(0x568f98,ax,.013,az-1.86,2.70,.065,.10);
 emit.box(0x93bfb5,ax+2.38,.94,az+.84,.08,.09,.052);
 emit.box(0xf0bc7d,-3.04,1.53,4.75,.115,.161,.076);box(iron,-3.04,1.634,4.75,.156,.049,.13);
 tube(iron,[-3.04,.147,4.75],[-3.04,1.62,4.75],.023);
 const task=new T.PointLight(0xffbf83,13,5,1.74),cave=new T.PointLight(0x78c0bf,34,8,1.67);
 task.position.set(-2.75,1.53,4.54);cave.position.set(ax+.10,1.41,az+.60);scene.add(task,cave);
 const materials=[new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),new T.MeshBasicMaterial({vertexColors:true})];
 const meshes=[solid,emit].map((b,i)=>{const o=b.mesh(materials[i],i?'lake distant light':'lake old intake and working wharf');
  o.geometry.setAttribute('color',o.geometry.getAttribute('pigment'));o.geometry.deleteAttribute('pigment');o.geometry.deleteAttribute('surface');scene.add(o);return o;});
 return {triangles:(solid.i.length+emit.i.length)/3,draws:2,dispose(){scene.remove(task,cave,...meshes);for(const o of meshes){o.geometry.dispose();o.material.dispose();}}};
}
