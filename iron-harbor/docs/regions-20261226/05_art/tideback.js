import {P,PI,clamp} from './foundry.js';
// 潮錆の背 | long arms, fluted shell, a blood-orange seam under the cowl.
export function buildTideback(K,material){
  const {Batch,group,T}=K;
  const giant=group('潮錆の背 / ground +Z'),upper=group('胸郭',giant,[0,45,0]);
  const legs=new Batch(),torso=new Batch(),arms=[],feet=[];
  const rock=[0x3d3434,.72,.27,.55],scale=[0x69554a,.56,.35,.62],rib=[0x967456,.49,.43,.68];
  const vein=[0xff7931,.31,.18,0,1.6],oil=[0x251e25,.56,.31,.2];
  legs.shell(rock,[[0,37,-2,9,8],[0,42,-1,15,11],[0,49,0,12,9],[0,52,0,10,7]],11);
  for(const d of [-1,1]){
    const s=x=>x*d,k=d<0?-4:4;
    legs.shell(rock,[[s(13.4),4,k,5.8,5.9],[s(14.5),10,k-.2,4.5,4.7],[s(14.6),16,k-1.8,6.1,6.3],[s(14.1),23,k+3,5.7,6],[s(12.4),30,k+3.4,9,8.3],[s(9),43,k,8,8.2],[s(7),47,0,5.3,5.3]],9,1,.3);
    legs.shell(scale,[[s(14),6,k+3.7,2.3,1.8],[s(14),17,k+3.5,5.3,3.7],[s(14.8),25,k+7,5.7,4.5],[s(15.9),29,k+8.3,2.7,1.8]],7,1,.64);
    legs.arc(rib,[[s(16),18,k+7,1.9],[s(17.8),25,k+8,3.1],[s(22),29,k+5,.22]],6);
    legs.arc(scale,[[s(16),28,k+1,4.7],[s(17.5),34,k,5.3],[s(19),42,k-6,.3]],7);
    const f=new Batch();
    f.shell(rock,[[0,0,2.6,6.5,9.1],[0,2,2.9,7,8.2],[0,6,0,5.3,6.6],[0,9,0,4.1,3.9]],9);
    for(let j=-1;j<=1;j++)f.arc(scale,[[j*3.1,3,5.4,2.78],[j*3.6,2.6,8.9,2.08],[j*4.6,.37,12.5-1.5*Math.abs(j),.21]],6);
    const foot=f.finish(material,'荷重足 '+d,giant,false,false);foot.position.set(s(13.4),0,k);
    feet.push(foot);
  }
  legs.finish(material,'巨獣・下肢',giant,false,false);
  torso.shell(rock,[[0,-3,-1,10,8],[0,5,-1,12,10],[-2,14,-1,15,11],[-1,23,0,21.2,14],[0,33,1,27.4,17],[1.4,41,-1,25.2,16.8],[.4,47,-3,17,12],[0,51,-6,9,7]],13,1,.26);
  torso.shell(scale,[[0,11,-7,8,8],[0,29,-9,22,11],[0,39,-10,23,12],[0,46,-9,18,10],[0,50,-8,11,6]],11,1,.32);
  // Curved, overlapping horns rooted below the ridges. Irregular breaks help the skyline.
  for(let i=-3;i<=3;i++){
    const x=i*5.43,height=[9,10,21,13,17,11,7][i+3],y=45-Math.abs(i)*1.28;
    torso.arc(i%2===0?scale:rib,[[x*.83,y-6,-4,5.1],[x,y+2,-8,4.2],[x*1.2+.6,y+height*.7,-14,2.3],[x*1.29+2.2,y+height,-19,.23]],7);
  }
  for(const side of [-1,1]){
    const s=x=>x*side;
    for(let i=0;i<4;i++){
      const h=6.5+i*5.43,w=10.3+i*2.59;
      torso.arc(i===3?rib:scale,[[s(1.5),h,9+i*1.6,1.31],[s(7.6+i*.7),h+1.3,9.5+i*1.2,2.05],[s(w),h+4.8,7,.94+i*.49],[s(w+2.7),h+9,1,.52]],7);
      torso.arc(oil,[[s(2),h-.9,9+i*1.4,.6],[s(7.1+i*.81),h-.47,10+i*.9,.82],[s(w),h+3.2,6,.68]],5);
    }
    const arm=group('腕 '+side,upper,[s(23),34,side*3]);
    const a=new Batch(),dx=side===1?2:-2;
    a.shell(rock,[[s(8.5),-29,2.6,4,4],[s(10),-23,1,5.5,5.7],[s(8.7),-15,-.8,6.4,5.6],[s(5.5),-8,0,8.35,8.7],[s(1),.3,0,9.6,10.7],[s(.3),7.3,0,7,6]],9);
    a.shell(scale,[[s(5),-8,3.5,5.9,5],[s(3.7),-3.7,2,10.6,11],[s(.5),5,-1,10.1,11.5],[s(-.5),10,-4,6.2,8],[s(-3),13,-6,2.9,3.8]],9,1,.4);
    for(let j=0;j<3;j++){
      const x=3+j*3.67,y=6.4-j*3.72;
      a.arc(j===1?rib:scale,[[s(x-4),y,-2,4.44],[s(x+2),y+1,-2,3.76],[s(x+8+dx),y+7,-6,.18]],6);
    }
    a.arc(rock,[[s(8),-20,1,5.1],[s(10.8),-27,3,7.8],[s(13.3),-36,9,6.1],[s(14),-44,12,4.46]],9);
    a.arc(scale,[[s(13),-43,9,3.51],[s(17),-37,6,5.6],[s(17.8),-26,2,5.7],[s(20.6),-15,-1,.23]],8);
    a.arc(rib,[[s(13),-38,13,1.71],[s(15),-31,10,2.4],[s(18.8),-21,9,.12]],6);
    a.arc(scale,[[s(12),-44,13,3.74],[s(13.5),-49,15,5.6],[s(12),-51.5,16,4.43]],8);
    for(let i=-1;i<=1;i++){
      const n=11.6+i*3.5;
      a.arc(i===-1?rib:rock,[[s(n),-49,16,2.2],[s(n+.8),-53,18+i*1.18,1.61],[s(n-1.1),-58+Math.abs(i)*1.4,18.71,1.28],[s(n-3.2),-59+Math.abs(i)*1.4,17.5,.17]],6);
    }
    a.arc(scale,[[s(9),-46.5,14,2.8],[s(5.5),-50,15,1.93],[s(5),-54,16,.19]],6);
    a.finish(material,'侵食した腕節 '+side,arm,false,false);
    arms.push({arm,side});
  }
  // Deep hood and protruding brow enclose the eye line of the creature.
  torso.arc(rock,[[2,39,5,13],[3,35,12,11.3],[3,32,17,8.7],[3,27,21,6.4]],10);
  torso.oval(oil,[3,31,21],[8.67,6.51,5.7],[.27,.013,0],10,6);
  torso.shell(scale,[[3,31.6,20,8.9,7.17],[3.2,34,18,11,9],[3.2,40,14,10.4,10],[2,45,9,6,6.4]],9,1,.61);
  for(const d of [-1,1]){
    const x=3;
    torso.arc(rib,[[x+d*2,32.4,26,1.06],[x+d*7.3,34,24.6,2.22],[x+d*11.7,39,18,.2]],6);
    torso.arc(scale,[[x+d*6.7,31,22,2.76],[x+d*7.6,27,23,2],[x+d*5.2,21,24,.21]],6);
    torso.arc(vein,[[x+d*.63,30.7,26.61,.51],[x+d*3.87,31.38,26.23,1.06],[x+d*6.2,32.12,24.8,.27]],6);
    for(let j=0;j<3;j++)torso.arc(P.edge,[[x+d*(1+j*1.7),28.2,26-j*.62,.85],[x+d*(.6+j*1.6),25+j*.42,26-j*.57,.075]],5);
  }
  torso.finish(material,'負い殻・海鳴りの孔',upper,false,false);
  const fine=new Batch();
  for(const sign of [-1,1]){
    // These do not define the silhouette. Parent scope policy changes a single mesh.
    for(let i=0;i<3;i++){
      const pt=[3+sign*(1.61+i*1.62),29.54+.4*i,26.68-.236*i*i];
      fine.oval(oil,pt,[.86,.79,.58],null,9,5);
      fine.oval(i===1?P.amber:vein,[pt[0],pt[1],pt[2]+.46],[.541,.401,.344],null,8,4);
    }
    for(let i=0;i<3;i++){
      const h=6.5+i*5.43;
      for(let j=1;j<=4;j++){
        const x=sign*(1.97+j*1.35),z=10.59+i*1.38;
        fine.arc(i===1?P.edge:P.brass,[[x,h+.288*j-.84,z,.226],[x+.31*sign,h+.288*j+.49,z+.46,.36],[x+.55*sign,h+.288*j+1.72,z-.18,.186]],5);
      }
    }
    fine.arc(rib,[[3+sign*3.87,34,26.05,.32],[3+sign*5.7,38,23.02,.43],[3+sign*6.71,40.37,19.52,.28]],6);
  }
  const scope=fine.finish(material,'観測細部・複眼と肋帯',upper,false,false);
  scope.userData.scopeDetail=true;scope.visible=false;
  const probe=new T.Vector3();
  function alignGiant(groundAt){
    giant.updateWorldMatrix(true,false);const adjustments=[];
    for(const foot of feet){
      probe.set(foot.position.x,0,foot.position.z).applyMatrix4(giant.matrixWorld);
      const gy=groundAt(probe.x,probe.z);
      if(!Number.isFinite(gy))throw new RangeError('groundAt returned non-finite height');
      probe.y=gy;giant.worldToLocal(probe);
      foot.position.y=clamp(probe.y,-4,4);
      adjustments.push({offset:foot.position.y,unmet:probe.y-foot.position.y});
    }
    return adjustments;
  }
  function update({time}){
    upper.rotation.z=.039+.022*Math.sin(time*.49);upper.rotation.x=.052+.028*Math.sin(time*.8);
    for(const {arm,side} of arms){
      arm.rotation.x=side*.156-.031+side*.046*Math.cos(time*.48);
      arm.rotation.z=side*.05+.043*Math.sin(time*.56);
    }
  }
  return {giant,alignGiant,update};
}
