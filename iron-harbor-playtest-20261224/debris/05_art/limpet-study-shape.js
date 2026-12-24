import {P as stock,TAU} from './foundry.js';

// Hand-built, fictional tide-pool creature, shared oxidized-metal shader; no imported asset.
export function buildLimpet(K,material,P=stock){
  const {Batch,group,xaxis}=K;
  const model=group('フタヤド / ground -Z');
  const lid=group('limpet.lid',model,[0,.37,.67]);
  const base=new Batch(),hinge=base,plate=new Batch();
  base.oval(P.dark,[0,.207,.07],[1.09,.197,.87],null,14,7);
  base.shell(P.hull,[[0,.048,.055,.67,.55,0],[0,.16,.047,.97,.72,0],[0,.29,.035,1.13,.88,0],[0,.352,.041,1.045,.83,0]],16,1,1);
  base.shell(P.steel,[[0,.304,.042,1.12,.876,0],[0,.354,.042,1.13,.87,0],[0,.389,.041,1.075,.82,0]],16,1,1);
  base.oval(P.void,[0,.348,-.065],[.92,.084,.68],null,12,6);
  base.oval(P.brass,[0,.397,-.073],[.46,.113,.41],[.093,0,0],10,5);
  base.oval(P.glow,[0,.47,-.154],[.282,.104,.20],null,10,5);
  base.ring(P.iron,[0,.45,-.132],.421,.038,[Math.PI/2,0,0],16,4);
  for(const side of [-1,1]){
    for(let j=0;j<3;j++){
      const x=side*(.76+(j===1?.108:0)),z=-.39+j*.377;
      base.box(P.dark,[x,.09,z],[.31,.14,.247],[.01,-side*.16,0],.042);
      base.box(P.teal,[x,.17,z],[.319,.12,.246],[.01,-side*.16,0],.046);
      base.cyl(P.nickel,[x+side*.096,.234,z],.045,.045,null,7);
    }
    hinge.cyl(P.steel,[side*.63,.351,.68],.182,.245,xaxis,10);
    hinge.cyl(P.brass,[side*.763,.351,.68],.134,.053,xaxis,10);
    base.pipe(P.iron,[side*.62,.20,.43],[side*.61,.353,.68],.047,.076,7);
    base.arc(P.blue,[[side*.92,.30,-.47,.048],[side*1.06,.31,-.17,.041],[side*1.085,.31,.19,.033],[side*.91,.30,.47,.01]],6);
  }
  hinge.pipe(P.brass,[-.61,.345,.68],[.61,.345,.68],.086,.078,9);
  // Upper hemisphere grows from the shared seam. With a positive X rotation the front lifts.
  plate.shell(P.edge,[[0,-.035,-.625,1.045,.777,0],[0,.025,-.61,1.136,.862,0],[0,.106,-.59,1.08,.827,0]],16,1,1);
  plate.shell(P.blue,[[0,.075,-.62,1.136,.858,0],[0,.29,-.57,.98,.71,0],[0,.505,-.49,.712,.51,0],[0,.621,-.41,.416,.313,0],[0,.655,-.37,.041,.045,0]],16,1,.84);
  // Pale offset fins read as water-worn fluting at gameplay distance.
  for(let i=-3;i<=3;i++){
    const f=i/3,abs=Math.abs(f);
    plate.arc(i%2===0?P.teal:P.steel,[[f*.74,.193-abs*.034,-1.29+abs*.225,.047],[f*.78,.388-abs*.11,-.974+abs*.088,.047],
      [f*.54,.58-abs*.12,-.628,.041],[f*.197,.644-abs*.06,-.366,.023],[f*.09,.597-abs*.038,-.192,.009]],6);
    if(i!==0)plate.cyl(abs>.55?P.brass:P.nickel,[f*.81,.136-abs*.026,-1.21+abs*.18],.04,.035,null,7);
  }
  for(const side of [-1,1]){
    plate.arc(P.oxide,[[side*.94,.22,-.98,.023],[side*.994,.29,-.69,.031],[side*.895,.37,-.51,.012]],5);
    plate.arc(P.nickel,[[side*.552,.286,-.14,.032],[side*.43,.566,-.285,.024],[side*.21,.644,-.362,.008]],5);
    plate.box(P.dark,[side*.43,.002,-1.467],[.173,.117,.07],[.09,-side*.3,0],.019);
    plate.box(P.blue,[side*.43,.029,-1.508],[.115,.056,.028],[.09,-side*.3,0],.009);
  }
  // Fold the stationary hinge into the bottom draw.
  base.finish(material,'接地殻',model);

  plate.finish(material,'可動殻',lid);
  return model;
}

export function moveLimpet(root,view){
  const hinge=root.getObjectByName('limpet.lid');
  const target=view.sealed?0:view.pose==='dazed'?1.02:.81;
  hinge.rotation.x+=(target-hinge.rotation.x)*.26;
}
