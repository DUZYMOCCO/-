// Ordinary west-block pedestrians. No collider, combat actor, external asset,
// texture fetch, shadow pass, or dependency on town_nav.
// +Y up and +Z the pedestrian's local forward, positions in world metres.
const TAU = Math.PI * 2;
const SUPPORT = 0.60;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const mod = (n, m) => ((n % m) + m) % m;
const xyz = (x, y, z) => ({x, y, z});
const lerp = (a,b,t) => a+(b-a)*t;

export const WEST_PEDESTRIAN_ROUTES = Object.freeze([
  // The north lanes run on the curbward edge of the sidewalk, away from crates.
  Object.freeze({id:'west_civilian_patron', x0:-57.65, x1:-50.10, z:-1.90, radius:.39,
    speed:1.13, stride:1.16, scale:1.005, phase:2.10,
    coat:0x536861, trousers:0x82745e, skin:0xbc8a68, collar:0xc0b3a0, hair:0x473630, leather:0x593a2b, look:0}),
  Object.freeze({id:'west_civilian_clerk', x0:-47.72, x1:-40.22, z:-1.91, radius:.38,
    speed:1.00, stride:1.10, scale:.945, phase:1.82,
    coat:0x806d55, trousers:0x4c5460, skin:0xd0a082, collar:0x684b4b, hair:0x62616a, leather:0x393734, look:1}),
  Object.freeze({id:'west_civilian_reader', x0:-57.4, x1:-41.05, z:9.33, radius:.57,
    speed:1.18, stride:1.19, scale:1.035, phase:23.10,
    coat:0x7a5651, trousers:0x59504e, skin:0xa47457, collar:0xbda991, hair:0x3a3330, leather:0x423b3b, look:2}),
]);

// Arc-length parameterization of a racetrack. The turnaround changes heading
// gradually without stopping or mirroring, and wall-time maps to constant speed.
export function samplePedestrianRoute(route, distance) {
  const {x0,x1,z,radius:r}=route, L=x1-x0, half=Math.PI*r;
  let q=mod(distance,2*(L+half));
  if(q<L) return {x:x0+q, z:z-r, dx:1, dz:0};
  q-=L;
  if(q<half){const a=q/r;return {x:x1+r*Math.sin(a),z:z-r*Math.cos(a),dx:Math.cos(a),dz:Math.sin(a)};}
  q-=half;
  if(q<L) return {x:x1-q, z:z+r, dx:-1, dz:0};
  const a=(q-L)/r;return {x:x0-r*Math.sin(a),z:z+r*Math.cos(a),dx:-Math.cos(a),dz:-Math.sin(a)};
}

const vadd=(a,b,s)=>xyz(a.x+b.x*s,a.y+b.y*s,a.z+b.z*s);
const sub=(a,b)=>xyz(a.x-b.x,a.y-b.y,a.z-b.z);
const mag=(a)=>Math.hypot(a.x,a.y,a.z);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
function groundAt(sampleHeight,x,z){
  const h=sampleHeight?.(x,z);
  return Number.isFinite(h)?h:.16;
}

function footAnchor(r,d,side,height) {
  const p=samplePedestrianRoute(r,d), w=side*.100*r.scale;
  const x=p.x+p.dz*w, z=p.z-p.dx*w;
  return xyz(x,groundAt(height,x,z),z);
}

function solePose(r,d,side,height) {
  const S=r.stride, off=side<0?0:S*.5, rel=(d+off)/S;
  const n=Math.floor(rel), t=rel-n, first=n*S-off;
  // Contact location is computed once in world-space mathematically; it stays
  // fixed during support even when the pelvis is turning around an end cap.
  const a=footAnchor(r,first+SUPPORT*S*.5,side,height);
  let foot=a;
  if(t>=SUPPORT){
    const b=footAnchor(r,first+S+SUPPORT*S*.5,side,height);
    const u=(t-SUPPORT)/(1-SUPPORT), alpha=u*u*(3-2*u);
    const x=lerp(a.x,b.x,alpha),z=lerp(a.z,b.z,alpha);
    const up=Math.sin(Math.PI*u);
    foot=xyz(x,Math.max(groundAt(height,x,z),lerp(a.y,b.y,alpha))+.106*r.scale*up*up,z);
  }
  // Planted shoe heading also stays stable while the body changes direction.
  const heading=samplePedestrianRoute(r,first+SUPPORT*S*.5+(t<SUPPORT?0:S*((t-SUPPORT)/(1-SUPPORT))));
  return {sole:foot, yaw:Math.atan2(heading.dx,heading.dz), planted:t<SUPPORT};
}

function articulateLeg(r,foot,side,face) {
  const hip=xyz(face.x+face.dz*side*.100*r.scale,face.hipY,face.z-face.dx*side*.100*r.scale);
  const ankle=vadd(foot.sole,xyz(0,1,0),.066*r.scale);
  const raw=sub(ankle,hip), len=Math.max(.0001,mag(raw));
  const u=xyz(raw.x/len,raw.y/len,raw.z/len);
  const fwd=xyz(face.dx,0,face.dz), dir=vadd(fwd,u,-dot(fwd,u)), dirLen=Math.max(.0001,mag(dir));
  const thigh=.455*r.scale, shin=.435*r.scale;
  const dIK=clamp(len,.021,thigh+shin-.0001);
  const along=(thigh*thigh-shin*shin+dIK*dIK)/(2*dIK);
  const lift=Math.sqrt(Math.max(0,thigh*thigh-along*along));
  const knee=vadd(vadd(hip,u,along),dir,lift/dirLen);
  return {hip,ankle,knee,...foot};
}

export function samplePedestrianPose(route,distance,sampleHeight) {
  const p=samplePedestrianRoute(route,distance), phase=mod(distance/route.stride,1);
  const ground=groundAt(sampleHeight,p.x,p.z), s=route.scale;
  const side=[-1,1], soles=side.map(i=>solePose(route,distance,i,sampleHeight));
  // Rise over the planted foot, then lower only enough to reach the next
  // planted heel. This avoids a perpetual bent-knee crouch while preserving
  // the same foot contacts, stride spacing and world position.
  let hipY=ground+(.944+.004*Math.cos(phase*TAU*2+.6))*s;
  for(let i=0;i<2;i++){
    const w=side[i]*.100*s, f=soles[i].sole;
    const H=Math.hypot(f.x-(p.x+p.dz*w),f.z-(p.z-p.dx*w));
    const reach=(soles[i].planted?.888:.875)*s;
    hipY=Math.min(hipY,f.y+.066*s+Math.sqrt(Math.max(.001,reach*reach-H*H)));
  }
  const face={...p,hipY};
  return {...face,ground,yaw:Math.atan2(p.dx,p.dz),phase,
    feet:side.map((x,i)=>articulateLeg(route,soles[i],x,face))};
}

// Reusable smooth, slightly bevelled profiles with no external texture. The
// torso's shoulder ring is wider, the hips narrower. All pieces are instanced.
function loft(T, rings, n){
  const pos=[], idx=[];
  for(const [y,rx,rz] of rings) for(let j=0;j<n;j++){
    const theta=TAU*j/n;pos.push(rx*Math.sin(theta),y,rz*Math.cos(theta));
  }
  for(let i=0;i<rings.length-1;i++) for(let j=0;j<n;j++){
    const a=i*n+j,b=i*n+(j+1)%n;
    idx.push(a,b,a+n,b,b+n,a+n);
  }
  // A central fan cap avoids cap vertices counted against a second draw/material.
  const low=pos.length/3;pos.push(0,rings[0][0],0);
  const high=pos.length/3;pos.push(0,rings.at(-1)[0],0);
  const top=(rings.length-1)*n;
  for(let j=0;j<n;j++){
    const k=(j+1)%n;idx.push(low,k,j,high,top+j,top+k);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setIndex(idx);g.computeVertexNormals();return g;
}

export function createStreetPedestrians(T,scene,{sampleHeight}={}){
  const routes=WEST_PEDESTRIAN_ROUTES, N=routes.length, group=new T.Group();
  group.name='WestBlockCivilianPedestrians';
  const fabric=new T.MeshStandardMaterial({color:0xffffff,roughness:.90,metalness:0});
  // A small warm bounce shares the evening block's dress colours without adding lights.
  fabric.onBeforeCompile=(shader)=>{
    shader.fragmentShader=shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.16;'
    );
  };
  fabric.customProgramCacheKey=()=> 'civilian-bounce-016';
  const wide=loft(T,[[-.50,.39,.40],[-.34,.48,.48],[.13,.45,.47],[.36,.60,.49],[.50,.46,.43]],8);
  const limb=loft(T,[[-.50,.34,.35],[-.33,.43,.43],[.25,.50,.48],[.50,.43,.41]],6);
  const round=new T.SphereGeometry(1,8,5);
  const block=new T.BoxGeometry(1,1,1);
  const shade=new T.CircleGeometry(1,12);
  shade.rotateX(-Math.PI/2);
  const shadowMaterial=new T.MeshBasicMaterial({color:0x261e25,transparent:true,opacity:.21,depthWrite:false});
  const meshSpec=[
    ['coat',wide,3,fabric], ['limb',limb,8,fabric], ['soft',round,6,fabric],
    ['trim',block,10,fabric], ['contact',shade,1,shadowMaterial],
  ];
  const slots={};
  const bboxCenter = new T.Vector3(-49.3,1,3.5);
  for(const [id,g,n,mat] of meshSpec){
    const m=new T.InstancedMesh(g,mat,n*N);
    m.name='Civilian shared '+id;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Imported set is always inside this aggregate dynamic bounding sphere.
    m.boundingSphere=new T.Sphere(bboxCenter.clone(),13.9);
    m.castShadow=false;m.receiveShadow=id!=='contact';
    group.add(m);slots[id]={m,n,i:0};
  }
  scene.add(group);
  const p0=new T.Vector3(), p1=new T.Vector3(), up=new T.Vector3(0,1,0),
    q=new T.Quaternion(), s=new T.Vector3(), matrix=new T.Matrix4(), e=new T.Euler(0,0,0,'YXZ');
  const c=new T.Color();
  let tint=true,distances=routes.map((r)=>r.phase), states=[], elapsed=0, active=true;
  function matrixFor(id,x,y,z,sx,sy,sz, color,yaw=0, pitch=0, roll=0){
    const slot=slots[id], index=slot.i++;
    e.set(pitch,yaw,roll,'YXZ');q.setFromEuler(e);
    matrix.compose(p0.set(x,y,z),q,s.set(sx,sy,sz));
    slot.m.setMatrixAt(index,matrix);
    if(tint&&id!=='contact')slot.m.setColorAt(index,c.setHex(color));
  }
  function limbBetween(a,b,diam, color, flatten=1){
    const slot=slots.limb, index=slot.i++;
    p1.set(b.x-a.x,b.y-a.y,b.z-a.z);
    const len=Math.max(.001,p1.length());q.setFromUnitVectors(up,p1.multiplyScalar(1/len));
    matrix.compose(p0.set((a.x+b.x)*.5,(a.y+b.y)*.5,(a.z+b.z)*.5), q,s.set(diam,len+.025,diam*flatten));
    slot.m.setMatrixAt(index,matrix);if(tint)slot.m.setColorAt(index,c.setHex(color));
  }
  function person(r,p){
    const S=r.scale, face=p.yaw, sway=.027*Math.sin(p.phase*TAU), shoulders=p.hipY+.477*S;
    const local=(x,y,z)=>{
      const X=x*S, Z=z*S;
      return xyz(p.x+X*p.dz+Z*p.dx,y,p.z-X*p.dx+Z*p.dz);
    };
    const at=(id,x,y,z,sx,sy,sz,col,pitch=0,roll=0,turn=0)=>{
      const v=local(x,y,z);matrixFor(id,v.x,v.y,v.z,sx*S,sy*S,sz*S,col,face+turn,pitch,roll);
    };
    // Coat/jacket and lower waistband. A lower ring reads as coat tails on the clerk.
    const coatLength=r.look===1?.58:.49;
    at('coat',0,p.hipY+.237*S,0,.44,coatLength,.247,r.coat,.015,sway);
    at('coat',0,p.hipY-.007*S,0,.424,r.look===1?.205:.136,.231,r.look===1?r.coat:r.trousers,.008,-sway*.55);
    // Head, neckline, rounded hair and discreet nose. Pattern varies by clothes.
    at('soft',0,p.hipY+.49*S,.014,.068,.080,.062,r.skin);
    at('soft',0,p.hipY+.664*S,.026,.106,.136,.098,r.skin,.015);
    at('soft',0,p.hipY+.731*S,-.002,.111,r.look===1?.080:.069,.106,r.hair,-.16);
    at('soft',0,p.hipY+.658*S,.118,.024,.030,.025,r.skin);
    at('trim',0,p.hipY+.413*S,.106,.126,.125,.033,r.collar,-.06,0);
    at('trim',-.066,p.hipY+.36*S,.116,.055,.219,.024,r.coat,-.045,-.29);
    at('trim', .066,p.hipY+.36*S,.116,.055,.219,.024,r.coat,-.045,.29);
    // A bag, pocket square, or jacket accent; one bounded stylized detail.
    if(r.look===0){
      at('trim',-.167,p.hipY+.064*S,-.067,.162,.237,.147,r.leather,-.03,-.13);
      at('trim',0,p.hipY+.282*S,.119,.024,.449,.015,r.leather,0,-.62);
    }else if(r.look===1){
      at('trim',.128,p.hipY+.225*S,.121,.088,.060,.016,r.collar,0,.07);
      at('trim',0,p.hipY+.045*S,.115,.267,.042,.022,r.leather,0,0);
    }else{
      at('trim',.121,p.hipY+.280*S,.125,.076,.112,.016,0xc9b899,-.08,.08);
      at('trim',0,p.hipY+.074*S,.102,.252,.032,.023,r.collar,0,0);
    }
    for(let i=0;i<2;i++){
      const side=i===0?-1:1, leg=p.feet[i];
      // Opposite arm naturally counter-swings, with wrist/forearm following.
      const swing=Math.sin(TAU*p.phase+side*Math.PI*.5)*(r.look===0&&side<0?.080:.149);
      const shoulder=local(side*.244,shoulders,0);
      const elbow=local(side*.270,shoulders-.242*S,swing*.62);
      const wrist=local(side*.254,shoulders-.450*S,swing-.023);
      limbBetween(elbow,shoulder,.112*S,r.coat,1);
      limbBetween(wrist,elbow,.089*S,r.coat,.95);
      at('soft',side*.254,shoulders-.463*S,swing-.013,.039,.054,.040,r.skin);
      limbBetween(leg.knee,leg.hip,.154*S,r.trousers,.99);
      limbBetween(leg.ankle,leg.knee,.119*S,r.trousers,.93);
      const v=leg.sole, L=.220*S, shift=.042*S;
      matrixFor('trim',v.x+Math.sin(leg.yaw)*shift,v.y+.041*S,v.z+Math.cos(leg.yaw)*shift,
        .118*S,.082*S,L,r.leather,leg.yaw);
      matrixFor('trim',v.x+Math.sin(leg.yaw)*shift,v.y+.009*S,v.z+Math.cos(leg.yaw)*shift,
        .120*S,.018*S,L+.002,0x342c28,leg.yaw);
    }
    matrixFor('contact',p.x,p.ground+.005,p.z,.302*S,1,.259*S,0xffffff);
  }
  function update(dt,player) {
    const step=Number.isFinite(dt)?clamp(dt,0,.10):0;
    elapsed+=step;for(let i=0;i<N;i++)distances[i]+=step*routes[i].speed;
    // Rooms/east district do not run pose math or submit anything.
    active=!player || (player.x>=-89 && player.x<=-12 && player.z>=-32 && player.z<=30);
    group.visible=active;
    if(!active)return;
    states=routes.map((r,i)=>samplePedestrianPose(r,distances[i],sampleHeight));
    for(const slot of Object.values(slots))slot.i=0;
    for(let i=0;i<N;i++)person(routes[i],states[i]);
    for(const slot of Object.values(slots)){
      slot.m.count=slot.i;slot.m.instanceMatrix.needsUpdate=true;
      if(tint&&slot.m.instanceColor)slot.m.instanceColor.needsUpdate=true;
    }
    tint=false;
  }
  update(0);
  const triangles=Object.values(slots).reduce((sum,o)=>sum+o.m.count*(o.m.geometry.index?.count??o.m.geometry.attributes.position.count)/3,0);
  return {
    update,
    getState:()=>({
      count:N,active,triangles,drawCalls:meshSpec.length,elapsed,
      people:states.map((p,i)=>({id:routes[i].id,x:p.x,y:p.ground,z:p.z,
        yaw:p.yaw,feet:p.feet.map(f=>({...f.sole,planted:f.planted}))}))
    }),
    dispose(){
      group.removeFromParent();
      for(const slot of Object.values(slots)){slot.m.geometry.dispose();slot.m.dispose?.();}
      fabric.dispose();shadowMaterial.dispose();
    },
  };
}
