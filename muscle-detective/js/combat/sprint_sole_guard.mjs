/** Render-only sprint sole correction. No capsule, world or animation-asset writes. */
export function createSprintSoleGuard(T, root, floor){
  const get=n=>root.getObjectByName(n), V=()=>new T.Vector3(), Q=()=>new T.Quaternion();
  const q=(o,out)=>o.getWorldQuaternion(out);
  const pos=(o,out)=>o.getWorldPosition(out);
  const from=V(), to=V(), delta=Q(), pq=Q(), wq=Q(), tmp=V(), x0=V(), x1=V(), x2=V();
  const hip=V(), knee=V(), ankle=V(), goal=V(), axis=V(), pole=V(), normal=V(), aim=V(), footQ=Q();
  const legs=['l','r'].map(s=>{
    const shoe=get('sil-tank-shoe-foot_'+s), h=get('thigh_'+s), k=get('calf_'+s), a=get('foot_'+s);
    if(!shoe||!h||!k||!a)return null;
    const p=shoe.geometry.attributes.position;
    const P=[],edges=[],key=new Map(),seen=new Set(),ids=[];
    for(let i=0;i<p.count;i++){
      const v=V().fromBufferAttribute(p,i),id=v.toArray().join(',');
      if(!key.has(id)){key.set(id,P.length);P.push(v);}
      ids.push(key.get(id));
    }
    const indices=shoe.geometry.index?.array??ids.map((_,i)=>i);
    for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
      const u=ids[indices[i+j]],v=ids[indices[i+(j+1)%3]],id=Math.min(u,v)*P.length+Math.max(u,v);
      if(!seen.has(id)){seen.add(id);edges.push([u,v]);}
    }
    return {shoe,h,k,a,P,W:P.map(V),Y:new Float64Array(P.length),edges,want:0,need:0};
  });
  const curb=.12, reach=.30;
  const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t);};
  let lastBase=null,lastLift=0;
  function measure(leg,base,fx,fz){
    let exact=0,ahead=0,localLow=Infinity,lx=0,lz=0,lo=Infinity,hi=-Infinity;
    let xMin=Infinity,xMax=-Infinity,zMin=Infinity,zMax=-Infinity;
    for(let i=0;i<leg.P.length;i++){
      const v=leg.W[i].copy(leg.P[i]).applyMatrix4(leg.shoe.matrixWorld);
      if(v.y<localLow){localLow=v.y;lx=v.x;lz=v.z;}
      xMin=Math.min(xMin,v.x);xMax=Math.max(xMax,v.x);
      zMin=Math.min(zMin,v.z);zMax=Math.max(zMax,v.z);
    }
    // Use the quick plane only on the open, measured central street and away
    // from sidewalk ends, hills and tile transitions. Everywhere else: exact.
    const inRoad=xMin>=-24&&xMax<=23&&zMin>-.85&&zMax<8.3;
    const minProbe=floor(xMin,zMin,base),maxProbe=floor(xMax,zMax,base);
    const checkX=(xMin+xMax)*.5,checkZ=(zMin+zMax)*.5;
    const flatRoad=inRoad&&minProbe===.04&&maxProbe===.04
      &&floor(xMin,zMax,base)===.04&&floor(xMax,zMin,base)===.04&&floor(checkX,checkZ,base)===.04;
    if(flatRoad){
      exact=Math.max(0,.04-localLow);lo=hi=.04;
    } else for(let i=0;i<leg.W.length;i++){
      const v=leg.W[i],y=leg.Y[i]=floor(v.x,v.z,base);
      lo=Math.min(lo,y);hi=Math.max(hi,y);
      exact=Math.max(exact,y-v.y);
    }
    if(hi-lo>.025 && hi-lo<=.16){
      // Boundary may fall between mesh vertices. For crossing edges, get a conservative
      // limit from the high side of the lip without hard-coding a town coordinate.
      for (const [i,j] of leg.edges) {
        if(Math.abs(leg.Y[i]-leg.Y[j])<.025)continue;
        const high=leg.Y[i]>leg.Y[j]?i:j, low=high===i?j:i;
        x0.copy(leg.W[high]);x1.copy(leg.W[low]);
        const highY=leg.Y[high];
        if(highY-Math.min(x0.y,x1.y)<=exact)continue;
        for(let n=0;n<5;n++){
          x2.copy(x0).lerp(x1,.5);
          if(floor(x2.x,x2.z,base)>=highY-.01)x0.copy(x2);else x1.copy(x2);
        }
        exact=Math.max(exact,highY-Math.min(x0.y,x1.y));
      }
    }
    // Small lead/trail envelope across the curb keeps corrective motion from arriving
    // on the exact render sample where the edge is first touched.
    for(const side of [-1,1])for(let step=1;step<=4;step++){
      const d=step*reach*.25;
      const y=floor(lx+side*d*fx,lz+side*d*fz,base);
      if(y-lo>.025 && y-lo<=.16)ahead=Math.max(ahead,y-localLow-curb*smooth(d/reach));
    }
    leg.need=exact;
    leg.want=Math.max(exact,ahead);
  }
  function align(b,a,z){
    delta.setFromUnitVectors(a.normalize(),z.normalize());
    q(b,wq); q(b.parent,pq).invert();
    b.quaternion.copy(pq.multiply(delta).multiply(wq));
    b.updateMatrixWorld(true);
  }
  function lift(leg,y){
    if(y<1e-6)return;
    const {h,k,a}=leg;
    pos(h,hip);pos(k,knee);pos(a,ankle);q(a,footQ);
    goal.copy(ankle).y+=y;
    const l1=knee.distanceTo(hip),l2=ankle.distanceTo(knee),d=goal.distanceTo(hip);
    if(d<=Math.abs(l1-l2)+1e-5||d>=l1+l2-1e-5)return;
    axis.subVectors(goal,hip).normalize();
    normal.subVectors(knee,hip).cross(tmp.subVectors(ankle,hip));
    if(normal.lengthSq()<1e-10)return;
    pole.crossVectors(axis,normal).normalize();
    const along=(l1*l1-l2*l2+d*d)/(2*d);
    aim.copy(hip).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,l1*l1-along*along)));
    align(h,from.subVectors(knee,hip),to.subVectors(aim,hip));
    pos(a,ankle);pos(k,knee);
    align(k,from.subVectors(ankle,knee),to.subVectors(goal,knee));
    a.quaternion.copy(q(a.parent,pq).invert().multiply(footQ));a.updateMatrixWorld(true);
  }
  return {
    apply(dt,state,on,safeToRelease=false){
      if(!on||!state.onGround||legs.some(x=>!x)){
        lastBase=null;
        if(safeToRelease&&state.onGround&&lastLift>0){
          lastLift=Math.max(0,lastLift-.75*Math.min(.04,Math.max(dt,0)));
          root.position.y+=lastLift;root.updateMatrixWorld(true);
        }else lastLift=0;
        return lastLift;
      }
      root.updateMatrixWorld(true);
      const base=state.y, fx=Math.sin(state.yaw),fz=Math.cos(state.yaw);
      for(const leg of legs)measure(leg,base,fx,fz);
      const need=Math.max(...legs.map(l=>l.need)),want=Math.max(...legs.map(l=>l.want));
      const maxLeg=.055;
      const planned=Math.min(.14, Math.max(need-maxLeg,Math.min(want,.025)+.68*Math.max(0,want-.025)));
      // Limit vertical drift in world space; the exact contact constraint has priority.
      const abs=base+planned, previous=lastBase??abs;
      const step=Math.max(0, Math.min(dt,.06));
      const mild=Math.min(previous+2.0*step,Math.max(previous-1.2*step,abs));
      const guarded=Math.min(base+.14,Math.max(base+Math.max(0,need-maxLeg),mild));
      lastBase=guarded;
      const shift=guarded-base;lastLift=shift;
      root.position.y+=shift;root.updateMatrixWorld(true);
      for(const l of legs) lift(l,Math.min(maxLeg,Math.max(0,l.need-shift, .55*(l.want-shift))));
      return shift;
    },
    reset(){lastBase=null;lastLift=0;}
  };
}
