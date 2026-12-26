const wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));

export function controlsFor(actions) {
  const active=new Map(),edges=new Set();
  return {
    start(k,p){if(actions.includes(k)){active.set(p,k);edges.add(k);}},
    end(p){active.delete(p);},
    peek(k){return [...active.values()].includes(k)||edges.has(k);},
    reset(){active.clear();edges.clear();},
    sample(){
      const frame=Object.fromEntries(actions.map(k=>[k,[...active.values()].includes(k)||edges.has(k)]));
      frame.pressed=Object.fromEntries(actions.map(k=>[k,edges.has(k)]));
      edges.clear();return frame;
    }
  };
}

export function receipt(session,index,materials={},chassis=null) {
  const clean={};
  for(const id of ['scrap','shell','coil']){
    const value=Number(materials[id]);
    if(Number.isFinite(value)&&value>0)clean[id]=Math.min(999,Math.trunc(value));
  }
  return {id:String(session)+':'+String(index),materials:clean,chassis:chassis==='skiff'?chassis:null};
}

export function driveCompanion(c,p,dt,blocked){
  const rear=p.rear??3.25,side=p.side??2.30;
  const ax=Math.sin(p.heading)*-rear+Math.cos(p.heading)*side;
  const az=Math.cos(p.heading)*rear+Math.sin(p.heading)*side;
  const dx=p.x+ax-c.x,dz=p.z+az-c.z,d=Math.hypot(dx,dz);
  if(d<.42){c.wait=(c.wait??0)+dt;return false;}
    const pace=Number.isFinite(p.speed)?Math.min(26,Math.abs(p.speed)+3):0;
  const desired=pace*Math.max(0,Math.min(1,(d-0.45)/3.2));
  const maxStep=Math.min(Math.max(dt,0),.075) * Math.max(desired,d>9?13.2:d>5?9.4:5.1);
  const step=Math.min(maxStep,d);
  if(step<=0)return false;
  const h=Math.atan2(dx,-dz);
  const order=[0,.61,-.61,1.08,-1.08,1.58,-1.58];
  let chosen=null;
  for(const v of order){
    const proposal=h+v;
    const x=c.x+Math.sin(proposal)*step,z=c.z-Math.cos(proposal)*step;
    if(!blocked(x,z)&&!blocked((x+c.x)*.5,(z+c.z)*.5)){chosen={x,z,proposal};break;}
  }
  if(!chosen){c.stuck=(c.stuck??0)+dt;return false;}
  c.x=chosen.x;c.z=chosen.z;c.path=(c.path??0)+step;c.stuck=0;c.wait=0;
  const amount=Math.min(1,Math.max(0,dt)*10);
  c.heading=wrap(c.heading+wrap(chosen.proposal-c.heading)*amount);
  return true;
}