// Input-only test driver. The player position, velocity and heading are read-only.
export function course(loop) {
  const turns=[],samples=[];
  // Leave the shop in the left lane. The 4.6 m residential streets have no centre line.
  const via=loop.map(([x,z])=>[x,z>12?z-1.95:z]);
  const points=[[0,16.8],...via,[33,16.6]];
  const dist=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
  function line(a,b){
    const count=Math.ceil(dist(a,b)/.27);
    for(let i=0;i<count;i++)samples.push([a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count]);
  }
  let last=points[0];
  for(let i=1;i<points.length-1;i++){
    const a=points[i-1],b=points[i],c=points[i+1];
    const v=[(b[0]-a[0])/dist(a,b),(b[1]-a[1])/dist(a,b)];
    const w=[(c[0]-b[0])/dist(b,c),(c[1]-b[1])/dist(b,c)];
    const turn=Math.atan2(v[0]*w[1]-v[1]*w[0],v[0]*w[0]+v[1]*w[1]);
    if(Math.abs(turn)<.65){line(last,b);last=b;continue;}
    const r=4.65,d=r*Math.tan(Math.abs(turn)/2);
    const start=[b[0]-v[0]*d,b[1]-v[1]*d];
    const ox=-v[1]*Math.sign(turn)*r,oz=v[0]*Math.sign(turn)*r;
    line(last,start);
    turns.push(samples.length);
    for(let k=0;k<=30;k++){
      const u=turn*k/30;
      last=[start[0]+ox*(1-Math.cos(u))+oz*Math.sin(u),start[1]+oz*(1-Math.cos(u))-ox*Math.sin(u)];
      samples.push(last);
    }
  }
  line(last,points.at(-1));
  return {samples,turns};
}
export function createDriver(loop){
  const {samples,turns}=course(loop);
  let cursor=0;
  return (car)=>{
    const distance=([x,z])=>Math.hypot(x-car.x,z-car.z);
    for(let i=cursor+1;i<Math.min(cursor+14,samples.length);i++){
      if(distance(samples[i])<distance(samples[cursor]))cursor=i;
    }
    const remaining=turns.findIndex(t=>t+32>=cursor);
    const next=remaining<0?1e4:turns[remaining]-cursor;
    const desired=Math.min(cursor<turns[0]?9:11,4.45+Math.max(0,next-9)*.145);
    const [tx,tz]=samples[Math.min(samples.length-1,cursor+(next<17?7:13))];
    const diff=Math.atan2(tx-car.x,tz-car.z)-car.carYaw;
    const yawRate=2*Math.max(1,car.carSpeed)*Math.sin(diff)/Math.max(.35,Math.hypot(tx-car.x,tz-car.z));
    const rate=Math.min(2,.19+Math.abs(car.carSpeed)/4.3,22/Math.max(1,Math.abs(car.carSpeed)));
    const clamp=n=>Math.max(-1,Math.min(1,n));
    const error=desired-car.carSpeed;
    return {throttle:clamp(error/(error<0?2.1:1.6)),steer:clamp(-yawRate/rate),
      cursor,done:cursor>=samples.length-23,miss:distance(samples[cursor])};
  };
}
