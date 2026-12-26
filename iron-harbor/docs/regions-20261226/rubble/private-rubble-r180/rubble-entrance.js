import {installRubbleSea} from './rubble-sea.js';
import {lightingAt} from '../03_field/observation.js';
import {buildRubbleRouteGuide,SOURCE_NAMES} from './rubble-route-guide.js';

function guideSign(T,heightAt){
 const canvas=document.createElement('canvas');
 canvas.width=384;canvas.height=112;
 const c=canvas.getContext('2d');
 c.fillStyle='#325c61';c.fillRect(0,0,384,112);
 c.fillStyle='#284c50';c.fillRect(4,83,376,22);
 c.strokeStyle='#cbb086';c.lineWidth=3;c.strokeRect(7,7,370,98);
 for(let i=0;i<175;i++){
  const x=(49+i*71)%381,y=(17+i*29)%111;
  c.fillStyle=i%3?'#b9976d4f':'#261f1d50';c.fillRect(x,y,i%12+2,1+i%3);
 }
 c.fillStyle='#f4dfb2';c.beginPath();c.moveTo(48,22);c.lineTo(65,43);c.lineTo(57,43);c.lineTo(57,67);
 c.lineTo(39,67);c.lineTo(39,43);c.lineTo(31,43);c.closePath();c.fill();
 c.font='bold 59px "Yu Gothic", "Hiragino Kaku Gothic ProN", sans-serif';
 c.textBaseline='middle';c.fillText('アサセ',80,55);
 // An open three-rib contour reads as the landmark before the small text.
 c.strokeStyle='#e0c495';c.lineWidth=5;c.lineCap='round';c.beginPath();
 c.moveTo(276,67);c.quadraticCurveTo(292,35,354,34);
 for(const x of [294,315,335]){c.moveTo(x,40);c.quadraticCurveTo(x+5,46,x,71)}
 c.stroke();
 for(const x of [16,369])for(const y of [16,95]){
  c.fillStyle='#52402f';c.beginPath();c.arc(x,y,4,0,2*Math.PI);c.fill();
 }
 const tex=new T.CanvasTexture(canvas);
 tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
 const sign=new T.Mesh(new T.PlaneGeometry(3.6,1.05),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));
 sign.name='東道の案内・アサセ';
 const x=350.8,z=-308.15;
 sign.position.set(x,heightAt(x,z)+2.36,z);
 sign.rotation.y=-Math.PI/2-.052;
 const postGeo=new T.BoxGeometry(.115,2.45,.13);
 const postMat=new T.MeshLambertMaterial({color:0x67513b});
 const posts=new T.InstancedMesh(postGeo,postMat,2),o=new T.Object3D();
 for(let j=0;j<2;j++){
  const zz=z+(j===0?-1:1)*1.44;
  o.position.set(x+.065,heightAt(x,zz)+1.18,zz);
  o.rotation.y=sign.rotation.y;o.updateMatrix();
  posts.setMatrixAt(j,o.matrix);
 }
 posts.computeBoundingSphere();posts.name='案内板の古い角材';
 const group=new T.Group();group.add(sign,posts);group.name='アサセ入口の既存道案内';
 return {group,board:sign,posts,update(state){sign.material.color.setScalar(state.thermal?.21:.35+lightingAt(state.hour).day*.65)},
 dispose(){group.removeFromParent();tex.dispose();sign.material.dispose();sign.geometry.dispose();postGeo.dispose();postMat.dispose()}};
}

export function installRubbleEntrance(host){
 // No save, destination or state mutation. Existing field input & pin remain.
 const view=installRubbleSea(host,{regional:true});
 const sign=guideSign(host.THREE,host.heightAt);
 host.scene.add(sign.group);
 // Edge stones reuse the existing rubble-chip shape/material; small boards and
 // posts reuse the entrance sign's exact geometry/material. Visual only.
 const guide=buildRubbleRouteGuide(host.THREE,{
  heightAt:host.heightAt,
  stone:view.root.getObjectByName(SOURCE_NAMES.stone),
  board:sign.board,post:sign.posts,
 });
 host.scene.add(guide.group);
 const render=host.on('render',({state})=>{view.update(state);sign.update(state)});
 return {stats:view.stats,ready:view.glb,guide:guide.stats,dispose(){render();guide.dispose();sign.dispose();view.dispose()}};
}
