import {P} from './foundry.js';

// The tall springback silhouette is readable even before the paint is lit.
// Everything is batched per moving part into the shared weathered-metal surface.
export function buildSpringback(K,material){
  const {Batch,group,xaxis}=K;
  const model=group('バネトビ / ground -Z');
  const joint=group('springback.joint',model);
  const body=group('springback.body',joint,[0,1.05,0]);
  const frame=new Batch();
  frame.oval(P.dark,[0,.22,.07],[.43,.47,.46],[-.22,0,0],12,7);
  frame.oval(P.hull,[0,.36,.23],[.48,.46,.42],[-.38,0,0],12,7);
  frame.box(P.blue,[0,.50,-.12],[.59,.4,.47],[.12,0,0],.095);
  frame.box(P.edge,[0,.53,-.40],[.53,.245,.11],[.08,0,0],.036);
  frame.box(P.glow,[0,.53,-.471],[.38,.089,.043],[.08,0,0],.023);
  frame.ring(P.brass,[0,.41,.62],.31,.047,null,15,6);
  frame.oval(P.mesh,[0,.41,.58],[.24,.20,.16],null,10,5);
  for(const d of [-1,1]){
    frame.cyl(P.brass,[d*.431,.31,.12],.136,.113,xaxis,11);
    frame.cyl(P.edge,[d*.493,.31,.12],.098,.026,xaxis,10);
    frame.cyl(P.nickel,[d*.511,.31,.12],.034,.034,xaxis,8);
    frame.arc(P.hull,[[d*.29,.52,.183,.07],[d*.48,.71,.175,.075],[d*.64,1.07,.198,.047],[d*.66,1.33,.335,.013]],7);
    frame.arc(P.brass,[[d*.393,.687,.18,.018],[d*.53,.87,.18,.022],[d*.62,1.25,.25,.011]],6);
    frame.oval(P.glow,[d*.642,1.19,.29],[.034,.08,.038],[-.33,0,-d*.1],7,4);
    for(let f=0;f<3;f++)frame.box(P.steel,[d*.387,.31+f*.104,.433],[.061,.03,.192],[-.41,0,0],.011);
    frame.arc(P.iron,[[d*.12,-.04,-.38,.087],[d*.20,-.11,-.65,.067],[d*.28,-.309,-.69,.042],[d*.31,-.402,-.57,.012]],7);
  }
  frame.finish(material,'双角センサーと胴',body);
  for(const d of [-1,1]){
    const leg=group('springback.'+d,joint,[d*.30,0,.31]),b=new Batch();
    // A forward thigh followed by a rearward fixed heel: one highly legible Z per side.
    b.pipe(P.edge,[0,1.26,.083],[d*.47,.66,-.062],.103,.144,9);
    b.box(P.hull,[d*.288,.975,.032],[.202,.45,.25],[.02,0,d*.63],.055);
    b.cyl(P.iron,[d*.47,.66,-.062],.16,.26,xaxis,10);
    b.cyl(P.brass,[d*.616,.66,-.062],.11,.031,xaxis,10);
    b.cyl(P.edge,[d*.641,.66,-.062],.045,.021,xaxis,8);
    b.pipe(P.nickel,[d*.43,.59,.034],[d*.43,.185,.37],.054,.047,8);
    b.pipe(P.iron,[d*.55,.59,.026],[d*.57,.205,.389],.061,.045,8);
    const winding=[];
    for(let j=0;j<=30;j++){
      const q=j/30,a=j*Math.PI*.39;
      winding.push([d*.47+.097*Math.cos(a),.58-.34*q+.052*Math.sin(a),.037+.31*q+.071*Math.sin(a),.031]);
    }
    b.arc(P.brass,winding,6);
    b.box(P.iron,[d*.48,.111,.46],[.40,.212,.555],null,.053);
    b.box(P.blue,[d*.48,.202,.449],[.304,.105,.421],[.21,0,0],.031);
    for(let j=0;j<3;j++)b.box(P.steel,[d*.48,.024,.287+j*.16],[.421,.047,.063],null,.014);
    b.finish(material,'ばね脚 '+d,leg);
  }
  return model;
}

export function moveSpringback(model,data,time){
  const hop=Math.max(0,Math.min(1,(data.lift||0)/.95));
  model.getObjectByName('springback.joint').position.y=data.lift||0;
  const lift=Math.sqrt(hop);
  const crouch=data.pose==='windup'?.16:data.pose==='dazed'?.12:0;
  const body=model.getObjectByName('springback.body');
  body.position.y=1.05-.22*lift-crouch;
  body.rotation.x=.26*lift-.17*Number(data.pose==='windup');
  body.rotation.z=.035*Math.sin(time*4.5)*hop;
  for(const sign of [-1,1]){
    const leg=model.getObjectByName('springback.'+sign);
    leg.position.y=.22*hop;
    leg.scale.y=1-.33*lift-crouch*.68;
    leg.rotation.y=sign*.21*hop;
  }
}
