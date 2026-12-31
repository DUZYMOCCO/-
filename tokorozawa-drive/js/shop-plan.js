// Origin = centre of threshold. Local +Z points into the street.
export const shopPoint = (lot,u,v) => ({
  x:lot.x+u*Math.cos(lot.yaw)+v*Math.sin(lot.yaw),
  z:lot.z-u*Math.sin(lot.yaw)+v*Math.cos(lot.yaw)
});

export function shopPlan([x,z,angle,width,style,variant]) {
  const yaw=angle/10000, w=width/100, n=w>=10.5 ? 3 : 2;
  const lot={id:'shop_'+x+'_'+z,x:x/100,z:z/100,yaw,w,style,variant,n,parts:[]};
  const part=(kind,u,v,span,depth,side=false)=>{
    const bit=1<<lot.parts.length;
    lot.parts.push({kind,u,v,span,depth,side,bit});
  };
  const pitch=(w-.28)/n;
  for(let j=0;j<n;j++)part('glass',(j+.5-n/2)*pitch,-.29,pitch-.28,.06);
  for(let j=0;j<=n;j++)part('post',(j-n/2)*pitch,0,.28,.36);
  for(const sign of [-1,1]){
    for(let j=0;j<2;j++)part('wall',sign*(w/2-.09),-1.58-2.8*j,2.8,.18,true);
  }
  for(let j=0;j<n;j++)part('wall',(j+.5-n/2)*w/n,-5.87,w/n,.18);
  // The canopy cloth is overhead. Only its low steel end supports meet a sedan.
  part('awning',0,1.05,w-.5,.10);
  return lot;
}

export function shopBodies(lot,mask,breakPart) {
  const bodies=[];
  for(const p of lot.parts){
    if(mask&p.bit)continue;
    const {kind,u,v,span,depth,bit,side}=p;
    const supports=kind==='awning';
    for(const offset of supports?[-span/2,span/2]:[u]){
      bodies.push({...shopPoint(lot,offset,v),yaw:lot.yaw+(side?Math.PI/2:0),
        id:lot.id+'_'+bit,kind:'shop-'+kind,w:supports?.05:span/2,l:depth/2,
        strike(e){
          if(e.speed<(kind==='glass'?2:supports?4:14.5))return;
          for(const b of bodies)if(b.id===this.id)b.broken=true;
          breakPart(lot,p,this);
        }
      });
    }
  }
  return bodies;
}
