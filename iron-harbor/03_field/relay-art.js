import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {heightAt} from './world.js';
import {RELAY} from './linebox.js';

// The shelter joins the existing utility-pole draw; one spool, one two-sided sign.
export function relayStop(scene,b,material){
  const {x,z}=RELAY,y=heightAt(x,z);
  const wood=0x7a5235,ash=0x3c3434,blue=0x387476,old=0x936244,rust=0x9e4e37,sun=0xffce64;
  b.at(x,y,z,Math.PI);
  for(const a of [-1,1]){
    for(const h of [-1,1])b.box(wood,1.31*a,1.74,.79*h,.15,4.48,.15,0,0,0,2);
    for(const h of [-1,1])b.beam(ash,[1.32*a,2.04,h*.81],[.59*a,2.74,h*.81],.12);
    b.box(ash,1.31*a,.76,0,.18,.21,1.9);
    b.box(blue,0,3.43,a*.89,2.9,1.4,.17);
    b.box(ash,0,2.69,a*.89,3.43,.13,.22);
    b.box(wood,0,4.17,a*.89,3.64,.14,.18,0,0,0,2);
    b.cyl(ash,-1.6,3.97,a*.88,.067,.48,6);
    b.cyl(sun,-1.6,3.6,a*.88,.132,.36,8,0,0,0,4);
    b.cyl(ash,-1.6,3.42,a*.88,.173,.09,8);
  }
  for(let k=0;k<13;k++)b.box(k%5===1?rust:blue,-1.73+k*.288,4.32+(k-6)*.021,0,.302,.12,2.53,0,0,.074);
  for(let k=0;k<5;k++)b.box(k===2?old:wood,0,.937,(k-2)*.383,3,.135,.373,0,0,0,2);
  for(let k=0;k<3;k++)b.box(k===1?old:wood,1.32,1.31+.367*k,0,.151,.33,1.71,0,0,0,2);
  for(let k=0;k<3;k++)b.box(k%2?old:ash,0,1.11,-.12+k*.22,.72,.24,.21,0,.32*k,0,2);
  b.box(ash,1.04,4.85,0,.125,2.04,.125);
  b.beam(ash,[1.1,5.76,0],[-1.1,5.76,0],.08);
  b.face(0xe9b54c,3,[1,4.67,0],[1,5.72,0],[-1.01,5.72,0],[-.5,5.21,.2],[-1.01,4.66,0]);
  b.at();
  const reel=new Batch().at(x,y,z,Math.PI);
  for(const i of [-1,1]){
    reel.cyl(wood,-.36,1.8,i*.44,.76,.13,16,Math.PI/2);
    reel.cyl(ash,-.36,1.8,i*.51,.28,.12,10,Math.PI/2);
    reel.cyl(sun,-.36,1.8,i*.57,.136,.13,8,Math.PI/2,0,0,4);
    for(let k=0;k<5;k++){
      const a=k*1.25663;
      reel.box(old,-.36+Math.cos(a)*.46,1.8+Math.sin(a)*.46,i*.53,.5,.13,.04,0,0,a,2);
    }
  }
  for(let k=0;k<9;k++)reel.cyl(k%2?0xeb723c:0xc34c2a,-.36,1.8,(k-4)*.085,.63,.079,16,Math.PI/2);
  const load=reel.mesh(material,'持ち帰れる銅巻');scene.add(load);
  const cv=document.createElement('canvas');cv.width=512;cv.height=224;
  const c=cv.getContext('2d');c.fillStyle='#17454c';c.fillRect(0,0,512,224);
  c.strokeStyle='#e2c27c';c.lineWidth=7;c.strokeRect(6,6,500,212);
  c.textAlign='center';c.textBaseline='middle';
  c.fillStyle='#ffcf60';c.font='900 66px "Yu Gothic", sans-serif';c.fillText('旧 線',256,58);
  c.fillStyle='#fff0cc';c.font='900 98px "Yu Gothic", sans-serif';c.fillText('導 線 束',256,146);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
  const pos=[],uv=[],idx=[];
  for(const side of [-1,1]){
    const j=pos.length/3;
    for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
      pos.push(x+side*(u-.5)*2.86,y+3.43+(v-.5)*1.34,z+side*.987);uv.push(u,v);
    }
    idx.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const g=new T.BufferGeometry();g.setIndex(idx);
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const sign=new T.Mesh(g,new T.MeshBasicMaterial({map:tex}));sign.name='旧線詰所・往復の案内';scene.add(sign);
  return (s,camera)=>{
    sign.visible=Math.hypot(camera.position.x-x,camera.position.z-z)<115&&Math.hypot(s.x-x,s.z-z)<=38;
    load.visible=sign.visible&&!s.excavated.includes(RELAY.id);
    sign.material.color.setScalar((s.thermal?.19:.48+.52*s.day)*(load.visible?1:.42));
  };
}
