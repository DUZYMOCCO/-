import {createBurst,sweptCrate} from '../../crate-lab/debris.mjs?v=25';

export const CRATE_CAP=6;
export const PROFILE=Object.freeze({shards:14,life:.58,lift:2.26,spread:2.34});
export const HALF=Object.freeze([.40,.35,.40]);
export function createCrateRegistry(positions, ground){
 if(positions.length>CRATE_CAP)throw new RangeError('Too many west crates');
 return positions.map(([x,z],i)=>({id:'west_crate_'+i,x,z,y:ground(x,z,.16),broken:false,fx:createBurst(PROFILE)}));
}
// A swept receiver-body probe; one event can affect only boxes it actually
// touches. Radii cover the space from the samples to the animated body skin.
export function impactWestCrates(rows, previous, current, direction){
 if(!Array.isArray(previous)||!Array.isArray(current)||previous.length!==current.length)return [];
 const hit=[];
 for(const c of rows){
   if(c.broken)continue;
   const center=[c.x,c.y+HALF[1],c.z];
   const intersects=current.some((b,i)=>{
     const a=previous[i]||b;
     return a?.every(Number.isFinite)&&b?.every(Number.isFinite)&&
       sweptCrate(a,b,center,[HALF[0]+.16,HALF[1]+.12,HALF[2]+.16]);
   });
   if(!intersects)continue;
   c.broken=true;c.fx.spawn(direction,151+rows.indexOf(c)*13);hit.push(c);
 }
 return hit;
}
export function createWestBreakables(T,scene,{positions,ground}){
 const rows=createCrateRegistry(positions,ground);
 const bounds=rows.map(c=>({row:c,x0:c.x-HALF[0],x1:c.x+HALF[0],z0:c.z-HALF[2],z1:c.z+HALF[2],y0:c.y,y1:c.y+2*HALF[1]}));
 const root=new T.Group();root.name='West destructible crates';scene.add(root);
 const wood=new T.MeshStandardMaterial({color:0xfff3df,roughness:.94,emissive:0x9a7452,emissiveIntensity:.22});
 const geo=new T.BoxGeometry(1,1,1);
 const crates=new T.InstancedMesh(geo,wood,rows.length*9);
 const chips=new T.InstancedMesh(geo,wood,CRATE_CAP*PROFILE.shards);
 crates.name='West crates and ground remnants';chips.name='Pooled flying wood';
 for(const g of [crates,chips]){g.castShadow=false;g.receiveShadow=true;g.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(g);}
 for(let i=0;i<chips.instanceMatrix.count;i++)chips.setColorAt(i,new T.Color(0xa46f42));
 chips.count=0;chips.visible=false;chips.frustumCulled=false;
 const dustGeo=new T.OctahedronGeometry(1,0);
 const dustMat=new T.MeshBasicMaterial({color:0xb18b65,transparent:true,opacity:.18,depthWrite:false});
 const dust=new T.InstancedMesh(dustGeo,dustMat,CRATE_CAP*4);
 dust.count=0;dust.visible=false;dust.frustumCulled=false;dust.instanceMatrix.setUsage(T.DynamicDrawUsage);root.add(dust);
 const q=new T.Object3D();const tint=new T.Color(),sample=new Float32Array(6);
 let active=0,peak=0,liveTime=0,visibleDistance=true;
 function pose(m,i,x,y,z,w,h,l,c,rx=0,ry=0,rz=0){
   q.position.set(x,y,z);q.rotation.set(rx,ry,rz);q.scale.set(w,h,l);q.updateMatrix();
   m.setMatrixAt(i,q.matrix);if(c!==null)m.setColorAt(i,tint.setHex(c));
 }
 function redraw(){
   let i=0;
   for(const c of rows){
     const {x,y,z}=c;
     if(c.broken){
       pose(crates,i++,x-.08,y+.031,z+.02,.70,.05,.135,0x6b432d,0,-.32);
       pose(crates,i++,x+.10,y+.023,z-.10,.55,.035,.13,0xa8683c,0,.53);
       continue;
     }
     pose(crates,i++,x,y+.346,z,.758,.66,.74,0x69432e);
     for(let j=0;j<3;j++)pose(crates,i++,x,y+.14+j*.16,z+.373,.73,.146,.04,[0x996139,0xad754a,0x9a6740][j]);
     for(const k of [-1,1]){
       pose(crates,i++,x+k*.28,y+.352,z+.405,.092,.64,.039,0x6f4b35);
       pose(crates,i++,x,y+.069+(k===1?.595:0),z,.80,.074,.799,0x896344);
     }
     pose(crates,i++,x,y+.69,z,.66,.036,.697,0xaa7449);
   }
   crates.count=i;crates.instanceMatrix.needsUpdate=true;if(crates.instanceColor)crates.instanceColor.needsUpdate=true;crates.computeBoundingSphere();
 }
 redraw();
 function tick(dt,player){
   const was=visibleDistance;
   visibleDistance=!player||Math.abs(player.x+53)<34;
   if(was!==visibleDistance)root.visible=visibleDistance;
   if(!active){return;}
   liveTime+=dt;
   let i=0,j=0;
   for(const c of rows){
     if(!c.fx.active)continue;
     c.fx.step(dt);
     for(let n=0;n<c.fx.capacity;n++)if(c.fx.sample(n,sample)){
       const scale=sample[5],px=c.x+sample[0],pz=c.z+sample[2];
       const w=scale*(n%4===0?.40:.26),h=scale*(n%4===0?.12:.073),l=scale*.057;
       pose(chips,i,px,c.y+sample[1],pz,w,h,l,n%4===0?0x6c472d:n%3===1?0xd09860:0xac6a3a,sample[3],sample[4],sample[3]*.51);
       const m=q.matrix.elements,off=.006+.5*(Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]));
       const y=ground(px,pz,c.y);
       if(q.position.y<y+off){q.position.y=y+off;q.updateMatrix();chips.setMatrixAt(i,q.matrix);}
       i++;
     }
     if(liveTime<.23&&c.fx.active){
       for(let n=0;n<4;n++){
         const a=n*1.57;
         const k=.08+liveTime*(.78+n*.17);
         pose(dust,j++,c.x+Math.cos(a)*k*1.7,c.y+.09+liveTime*.65,c.z+Math.sin(a)*k*1.7,k*1.55,k*.53,k*1.45,null,0,a);
       }
     }
   }
   active=i;peak=Math.max(peak,active);chips.count=i;chips.visible=i>0;
   dust.count=j;dust.visible=j>0;dust.material.opacity=.18*(1-Math.min(1,liveTime/.23));
   if(i){chips.instanceMatrix.needsUpdate=true;chips.instanceColor.needsUpdate=true;}
   if(j)dust.instanceMatrix.needsUpdate=true;
 }
 return {
   collide:bounds,
   step:tick,
   impact(a,b,dir){
     const hit=impactWestCrates(rows,a,b,dir);
     if(hit.length){redraw();liveTime=0;active=rows.reduce((n,c)=>n+c.fx.active,0);tick(0);}
     return hit.map(c=>c.id);
   },
   reset(){
     for(const c of rows){c.fx.reset();c.broken=false;}
     active=peak=0;chips.count=0;chips.visible=false;dust.count=0;dust.visible=false;redraw();
   },
   stats(){return {broken:rows.filter(c=>c.broken).length,active,peak,capacity:chips.instanceMatrix.count,positions:rows.map(({id,x,y,z,broken})=>({id,x,y,z,broken}))};}
 };
}
