// Fictional modular exhibition pavilion. No structural data or real-world detailing.
import { BOB_PANELS } from './bob-pavilion-track.js';

const BAKE_FRAMES = 72;
const collapseSeconds = 2.48;
// One asymmetric concrete shard shared by the near-field rubble batch.
export function buildFractureShard(T) {
  // Winding is viewed from above. Tight corners preserve the wall/roof silhouette.
  const rim=[[-.50,-.12],[-.34,-.48],[.19,-.50],[.49,-.35],[.50,.24],[.24,.50],[-.28,.45],[-.48,.29]];
  const top=[.31,.42,.49,.45,.36,.43,.49,.40];
  const edges=rim.map(([x,z],i)=>[x,top[i]-.075*(1+i%2),z]);
  const upper=rim.map(([x,z],i)=>[x*.79,top[i],z*.82]);
  const lower=rim.map(([x,z],i)=>[x*.85,-.49+(i%3)*.042,z*.84]);
  const pos=[],uv=[],colors=[];
  let volume=0;
  function tri(a,b,c,tone) {
    const n=new T.Vector3().subVectors(new T.Vector3(...b),new T.Vector3(...a))
      .cross(new T.Vector3().subVectors(new T.Vector3(...c),new T.Vector3(...a)));
    const d=[Math.abs(n.x),Math.abs(n.y),Math.abs(n.z)];
    const ax=d.indexOf(Math.max(...d));
    for(const p of [a,b,c]){
      pos.push(...p);uv.push(p[(ax+1)%3]+.5,p[(ax+2)%3]+.5);
      colors.push(tone,tone,tone);
    }
    volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;
  }
  for(let i=0;i<rim.length;i++){
    const j=(i+1)%rim.length, cut=.65+.07*(i%4);
    tri([-.035,.442,.01],upper[j],upper[i],.76+.05*(i%4));
    tri([0,-.454,0],lower[i],lower[j],.87);
    tri(upper[i],upper[j],edges[j],cut);tri(upper[i],edges[j],edges[i],cut*.94);
    tri(edges[i],edges[j],lower[j],.91);tri(edges[i],lower[j],lower[i],.84+.03*(i%4));
  }
  const g=new T.BufferGeometry();
  const scale=Math.cbrt(1/Math.abs(volume));
  g.setAttribute('position',new T.Float32BufferAttribute(pos.map(v=>v*scale),3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}
export const pavilionBounds = {minX:94,maxX:104,minZ:-1,maxZ:7,bldId:'pavilion'};
export function createPavilion(T,root,sim,pbr,changed,{baked=true,fullRubble=true,fractures=true,impactDust='low'}={}) {
  const x=99,z=3,y=sim.getGroundY(x,z);
  const group=new T.Group();
  group.name='pavilion'; group.position.set(x,y,z); root.add(group);
  const unit=new T.BoxGeometry();
  const material=new T.MeshStandardMaterial({map:pbr?.sets?.ms_concrete?.map,roughness:.8});
  const glass=new T.MeshStandardMaterial({color:'#8bc4d5',transparent:true,opacity:.64,metalness:.36,roughness:.22});
  const walls=new T.InstancedMesh(unit,material,120);
  const panes=new T.InstancedMesh(unit,glass,20);
  const distant=new T.InstancedMesh(unit,material,8);
  const shardMaterial=material.clone();
  shardMaterial.vertexColors=true;
  const shardGeo=buildFractureShard(T);
  const cracked=new T.InstancedMesh(shardGeo,shardMaterial,120);
  cracked.name='pavilion-fractured-slabs';
  cracked.castShadow=cracked.receiveShadow=true;
  group.add(walls,panes,distant,cracked);
  walls.castShadow=walls.receiveShadow=true;
  const point=new T.Object3D(),col=new T.Color(),q0=new T.Quaternion(),q1=new T.Quaternion();
  function add(mesh,a,b,c,w,h,d,tint,rx=0,ry=0,rz=0,track=null) {
    point.position.set(a,b,c);point.rotation.set(rx,ry,rz);point.scale.set(w,h,d);
    if(track){
      const [pos,rot,frame]=track;
      const i=Math.floor(frame), j=Math.min(i+1,BAKE_FRAMES), f=frame-i;
      const v=k=>(pos[i*3+k]+(pos[j*3+k]-pos[i*3+k])*f)/1000;
      point.position.set(v(0),v(1),v(2));
      q0.fromArray(rot,i*4).normalize();q1.fromArray(rot,j*4).normalize();
      point.quaternion.copy(q0.slerp(q1,f));
    }
    point.updateMatrix();
    mesh.setMatrixAt(mesh.count,point.matrix);
    if(tint)mesh.setColorAt(mesh.count,col.set(tint));
    mesh.count++;
  }
  const foundation=new T.Mesh(unit,new T.MeshStandardMaterial({color:'#807d71',roughness:.97}));
  foundation.scale.set(11.4,.32,10.6);
  foundation.position.set(0,-.15,.87);
  foundation.receiveShadow=true;
  group.add(foundation);
  const pieces=[];
  function panel(a,b,c,w,h,d,color,delay,type='wall',bakeKey=null) {
    const id=pieces.length;
    pieces.push({a,b,c,w,h,d,color,delay,type,id,bakeKey});
  }
  const cream='#f3e0be',blue='#215067',red='#d97043';
  for(let i=0;i<5;i++) {
    const a=i*2-4;
    panel(a,2.65,-3.84,1.98,5.4,.3,cream,.86+.09*i);
    panel(a,5.45,0,2,.32,8,blue,.74+.11*i);
    panel(a,4.89,3.89,1.99,.74,.25,red,.32+.12*i,'wall',`panel${i}_0`);
    panel(a,3.92,3.87,1.99,1.14,.25,cream,.52+.14*i,'wall',`panel${i}_1`);
    panel(a,3.23,4.07,1.99,.16,.82,blue,.12+.08*i);
    if(i!==2)panel(a,.54,3.82,1.98,1.12,.32,cream,.29+.08*i);
    panel(a,i===2?1.58:2.13,3.89,1.8,i===2?3:1.92,.055,null,0,'glass');
    panel(a,2.09,2.54,1.91,3.8,.13,'#344857',.48+i*.09);
    panel(a,2.74,3.93,.06,.91,.08,blue,.28+.06*i);
  }
  for(let j=0;j<=5;j++) panel(j*2-5,1.6,3.91,.14,3.23,.18,blue,.49+.11*j);
  for(const sign of [-1,1]) for(let j=0;j<4;j++) {
    panel(sign*4.84,2.65,j*2-3,.3,5.4,1.98,j===3?red:cream,.68+j*.14+sign*.12);
  }
  // A raised three-bar emblem identifies the demo from across the avenue.
  for(let j=-1;j<=1;j++)panel(j*.45,3.95,4.08,.31,.54-j*.16,.1,blue,.05);
  panel(0,.1,4.35,2.15,.2,.8,cream,.36);
  const remains=[[-4.8,-1.4,-.9,2.9],[1.4,4.8,-2.6,2.6]];
  const debrisBounds=remains.map(([l,r,f,b])=>({minX:x+l,maxX:x+r,minZ:z+f,maxZ:z+b,bldId:'pavilion-rubble'}));
  let phase='whole',age=0,far=false;
  const sounds=[];
  const rotationMatrix=new T.Matrix4();
  const volumePose=new T.Euler();
  function render(time) {
    walls.count=panes.count=distant.count=cracked.count=0;
    for (const p of pieces) {
      const {a,b,c,w,h,d,color,type,delay,id,bakeKey}=p;
      const t=time-delay;
      if (t<0) {
        add(type==='glass'?panes:walls,a,b,c,w,h,d,color);
        continue;
      }
      if (type==='glass')continue;
      const motion=baked&&bakeKey&&BOB_PANELS[bakeKey];
      if(motion){
        const frame=BAKE_FRAMES*Math.min(1,t/(collapseSeconds-delay));
        add(walls,a,b,c,w,h,d,color,0,0,0,[motion[0],motion[1],frame]);
        continue;
      }
      const side=a<0?-1:1;
      const span=.28+Math.sqrt(b/8.2);
      const u=Math.min(1,t/span),fall=u*u;
      const k=Math.sin(id*17.1), l=Math.cos(id*5.17);
      const targetX=side*(2.94+1.22*k);
      const thickness=Math.min(.44,Math.min(w,h,d));
      const targetY=.12+thickness*.5+(.5+.5*l)*.81;
      const targetZ=2.28*l;
      const size=Math.min(1.9,Math.max(w,h,d));
      const mix=(from,to,r)=>from+(to-from)*r;
      const landed=Math.max(0,(u-.72)/.28);
      const vertical=h>Math.max(d,w);
      const rx=.21*k*u, ry=.7*l*u, rz=(vertical?side*1.57:.24*k)*fall;
      if(!fullRubble){
        add(walls,mix(a,targetX,u),mix(b,targetY,fall),mix(c,targetZ,u),
          mix(w,vertical?thickness:size,landed),mix(h,vertical?size:thickness,landed),mix(d,.82,landed),color,rx,ry,rz);
        continue;
      }
      // Fold the remaining slabs into the pile, but never discard solid volume.
      // The longest panels (roof/rear) become compact, thick bundles; trims stay slender.
      const long=Math.min(2.22,Math.max(w,h,d));
      const middle=w+h+d-Math.max(w,h,d)-Math.min(w,h,d);
      const width=Math.min(1.58,Math.max(.22,middle));
      const bulk=w*h*d/(long*width);
      const sx=mix(w,vertical?bulk:long,landed);
      const sy=mix(h,vertical?long:bulk,landed);
      const sz=w*h*d/(sx*sy);
      rotationMatrix.makeRotationFromEuler(volumePose.set(rx,ry,rz));
      const pitch=rotationMatrix.elements;
      const halfHeight=.5*(Math.abs(pitch[1])*sx+Math.abs(pitch[5])*sy+Math.abs(pitch[9])*sz);
      const bed=.06+.34*(.5+.5*Math.sin(id*2.3));
      const y=Math.max(mix(b,targetY,fall),halfHeight+bed*landed);
      const px=mix(a,targetX,u), pz=mix(c,targetZ,u);
      if (bulk>.67 && landed>.23) {
        // Split the bulky bundles into two offset slabs while keeping the same volume.
        const axis=vertical?0:4;
        const dims=vertical?[sx*.5,sy,sz]:[sx,sy*.5,sz];
        const spread=(vertical?sx:sy)*.25;
        const f=(landed-.23)/.77;
        for (const side of [-1,1]) {
          add(fractures?cracked:walls,
            px+side*(pitch[axis]*spread+.19*f),
            y+side*pitch[axis+1]*spread+.06*f,
            pz+side*(pitch[axis+2]*spread+.17*f),
            ...dims,color,rx,ry+side*.09*f,rz+side*.08*f);
        }
      } else {
        add(fractures&&landed>.55&&w*h*d>.26?cracked:walls,px,y,pz,sx,sy,sz,color,rx,ry,rz);
      }
    }
    if (time>.84) {
      const rise=Math.min(1,(time-.84)/1.36);
      for(const s of [-1,1])for(let k=0;k<3;k++) {
        const height=(.52+.27*Math.sin(k*8.3))*rise;
        add(walls,s*3,height*.48,(k-1)*1.57,3.18,height,1.8,'#958c81',.09,.06*k*s,.08*s);
      }
    }
    if (phase==='settled') {
      for (const sign of [-1,1]) {
        add(distant,sign*3,fullRubble ? .67 : .44,0,3.5,fullRubble ? 1.28 : .85,4.6,'#928479',.08,.07*sign);
        add(distant,sign*3,fullRubble ? 1.22 : .89,.3,2.9,fullRubble ? .72 : .47,2.9,cream,-.2,.21,.17*sign);
        add(distant,sign*3,fullRubble ? 1.65 : 1.06,1.3,2.4,fullRubble ? .37 : .2,1.6,red,.19,.28,-.27*sign);
      }
    }
    for (const m of [walls,panes,distant,cracked]) {
      m.instanceMatrix.needsUpdate=true;
      if(m.instanceColor)m.instanceColor.needsUpdate=true;
      m.computeBoundingSphere();
    }
  }
  function visibility(){
    distant.visible=phase==='settled' && far;
    walls.visible=!distant.visible;
    panes.visible=phase==='whole';
    cracked.visible=!distant.visible && cracked.count>0;
  }
  function reset(){
    phase='whole';age=0;sounds.length=0;
    render(-1);visibility();
  }
  reset();
  sim.registerBuilding({
    id:'pavilion',name:'試験展示棟',cx:x,cz:z,gy:y,h:5.61,...pavilionBounds,
    staged:true,onCollapse(){
      phase='chipped'; age=0;
      sounds.push('glass');
      sim.scatterFacade(x,y,z+4);
      render(0);visibility();
    }
  });
  return {
    reset,
    colliders:()=>(phase==='settled'||phase==='falling') ? debrisBounds : [pavilionBounds],
    status:()=>({phase,far,wallParts:(walls.visible?walls.count:0)+(cracked.visible?cracked.count:0),proxyParts:distant.visible?distant.count:0}),
    drainSounds:()=>sounds.splice(0),
    update(dt,p) {
      if(p){
        const dist=Math.hypot(p.x-x,p.z-z);
        if (far?dist<78:dist>94){far=!far;visibility();}
      }
      if (phase==='whole'||phase==='settled'||!dt)return;
      const prev=age;
      age+=Math.min(.06,dt);
      if(prev<.48 && age>=.48){phase='falling';changed();}
      for(const [stamp,s] of [[.81,-1],[1.43,1],[1.93,-1]]) {
        if(prev<stamp&&age>=stamp) {
          sim.landPanel(x+2.8*s,y,z,false,far&&impactDust==='low'?'off':impactDust);
          if(!far)sounds.push('wall');
        }
      }
      if(age>=collapseSeconds)phase='settled';
      render(age);visibility();
    },
    dispose(){for(const m of [walls,panes,distant,cracked])m.dispose();shardGeo.dispose();shardMaterial.dispose();}
  };
}
