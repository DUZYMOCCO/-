// Prototype FX only: no physics bodies, renderer or gameplay mutations.
const ranges={shards:[8,22],life:[.35,.7],lift:[1.5,4],spread:[1.5,4]};
export function checkDebris(p){
 const v={};
 for(const [k,[lo,hi]] of Object.entries(ranges)){if(!Number.isFinite(p?.[k])||p[k]<lo||p[k]>hi)throw Error('Bad FX value: '+k);v[k]=p[k];}
 if(!Number.isInteger(v.shards))throw Error('Integer shard count required');
 return Object.freeze(v);
}
export function sweptCrate(a,b,center,half=[.43,.45,.43]){
 let lo=0,hi=1;
 for(let i=0;i<3;i++){
   const d=b[i]-a[i], l=center[i]-half[i], h=center[i]+half[i];
   if(Math.abs(d)<1e-8){if(a[i]<l||a[i]>h)return false;continue;}
   const u=(l-a[i])/d,v=(h-a[i])/d;
   lo=Math.max(lo,Math.min(u,v));hi=Math.min(hi,Math.max(u,v));
   if(lo>hi)return false;
 }
 return true;
}
export function createBurst(profile) {
 const p=checkDebris(profile), N=p.shards, F=12, slots=new Float32Array(N*F);
 let age=0, remaining=0, seed=1;
 const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const active=(i)=>remaining&&age<slots[i*F+11];
 function sample(i,out){
   if(!active(i))return false;
   const s=i*F, t=age, life=slots[s+11];
   out[0]=slots[s]+slots[s+3]*t;
   out[1]=Math.max(.035,slots[s+1]+slots[s+4]*t-4.9*t*t);
   out[2]=slots[s+2]+slots[s+5]*t;
   out[3]=slots[s+6]+slots[s+9]*t;
   out[4]=slots[s+7]+slots[s+10]*t;
   out[5]=slots[s+8]*Math.min(1,(life-t)/.12);
   return true;
 }
 return {
   spawn(forward=1,key=1){
     age=0;remaining=N;seed=key>>>0||1;
     for(let i=0;i<N;i++){
       const s=i*F;slots[s]=(rnd()-.5)*.74;slots[s+1]=.16+rnd()*.66;slots[s+2]=(rnd()-.5)*.72;
       const ux=Array.isArray(forward)?forward[0]:forward,uz=Array.isArray(forward)?forward[1]:0;
       const along=.46+rnd()*p.spread, side=(rnd()-.5)*p.spread*1.6;
       slots[s+3]=ux*along-uz*side;slots[s+4]=p.lift*(.35+rnd()*.75);slots[s+5]=uz*along+ux*side;
       slots[s+6]=rnd()*6.28;slots[s+7]=rnd()*6.28;slots[s+8]=.50+rnd()*.85;
       slots[s+9]=(rnd()-.5)*17;slots[s+10]=(rnd()-.5)*17;slots[s+11]=p.life*(.72+rnd()*.28);
     }
   },
   step(dt){if(remaining&&dt>0){age+=dt;remaining=0;for(let i=0;i<N;i++)if(age<slots[i*F+11])remaining++;}return remaining;},
   sample,
   reset(){age=0;remaining=0;},
   get active(){return remaining;},get capacity(){return N;}
 };
}
export function createCrateTrial(T,parent,center,profile) {
 const burst=createBurst(profile);
 const group=new T.Group();group.name='Trial crate – FX only';parent.add(group);group.position.set(center[0],center[1],center[2]);
 const geo=new T.BoxGeometry(1,1,1),mat=new T.MeshStandardMaterial({roughness:.92,metalness:0});
 const intact=new T.InstancedMesh(geo,mat,5),shards=new T.InstancedMesh(geo,mat,burst.capacity);
 const dummy=new T.Object3D(),sample=new Float32Array(6);
 const walnut=new T.Color(0x6b3d24),ash=new T.Color(0xba8352);
 for(const [i,a] of [[0,[0,.36,0,.76,.69,.75]],[1,[-.20,.36,.386,.105,.70,.05]],[2,[.20,.36,.386,.105,.70,.05]],[3,[0,.683,0,.83,.08,.80]],[4,[0,.122,0,.82,.11,.81]]]){
   dummy.position.set(...a.slice(0,3));dummy.rotation.set(0,0,0);dummy.scale.set(...a.slice(3));dummy.updateMatrix();
   intact.setMatrixAt(i,dummy.matrix);intact.setColorAt(i,i===0?walnut:ash);
 }
 intact.instanceMatrix.needsUpdate=true;intact.instanceColor.needsUpdate=true;group.add(intact);
 for(let i=0;i<burst.capacity;i++)shards.setColorAt(i,i%3===0?walnut:ash);
 shards.count=0;shards.visible=false;shards.frustumCulled=false;shards.instanceMatrix.setUsage(T.DynamicDrawUsage);group.add(shards);
 let broken=false;
 function draw(){
    let j=0;
    for(let i=0;i<burst.capacity;i++)if(burst.sample(i,sample)){
      dummy.position.set(sample[0],sample[1],sample[2]);dummy.rotation.set(sample[3],sample[4],sample[3]*.51);
      dummy.scale.set(sample[5]*(i%4===0?.37:.24),sample[5]*(i%4===0?.115:.072),sample[5]*.052);
      dummy.updateMatrix();
      const m=dummy.matrix.elements, minY=.005+.5*(Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]));
      if(dummy.position.y<minY){dummy.position.y=minY;dummy.updateMatrix();}
      shards.setMatrixAt(j++,dummy.matrix);
    }
    shards.count=j; shards.visible=j>0;
    if(j) shards.instanceMatrix.needsUpdate=true;
    return {broken,active:j,capacity:burst.capacity,drawMeshes:Number(intact.visible)+Number(shards.visible)};
 }
 return {
   sweep(a,b,eligible=true){
      if(broken||!eligible||!sweptCrate(a,b,[center[0],center[1]+.39,center[2]],[.44,.43,.43]))return false;
      broken=true;intact.visible=false;burst.spawn(b[0]>=a[0]?1:-1,1337);draw();return true;
   },
   tick(dt){burst.step(dt);return draw();},
   replayAt(age,dir=[0,1]){
      if(age<0){broken=false;intact.visible=true;burst.reset();}
      else {broken=true;intact.visible=false;if(age>=profile.life)burst.reset();else{burst.spawn(dir,1337);burst.step(age);}}
      return draw();
   },
   setVisible(on){group.visible=on;},
   reset(){broken=false;intact.visible=true;burst.reset();return draw();},
   dispose(){group.removeFromParent();geo.dispose();mat.dispose();}
 };
}