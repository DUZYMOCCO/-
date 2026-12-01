// Boundary City · Golden-hour overgrown ruins, with procedural sky and inherited lights.
// Integrates Opus's scenery_flora.mjs (birch/cedar/broadleaf/vineCurtain/meadow/crack)
// + env_overgrown.mjs (abandoned cars, street relics, puddles, sunlit drifting spores)
// within the strict mobile draw budget (<= 8 Meshes via InstancedMesh batching).
import {farBoxes} from '../../zombie-tps/js/world.js?v=46';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {generateOvergrownCity,stepSpores} from './env_overgrown.mjs?v=25';
import {tree,treeKind,birch,cedar,shrub,vineCurtain,meadow,crack,makeRng} from './scenery_flora.mjs?v=30';
import {applyHeightFog,DAY_SUN} from './render_profile.mjs?v=36';

const TAU = Math.PI * 2;
function sequence(seed) { return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296); }

// 根元原点(0..1)の草束ジオメトリ（3枚の細長い三角ブレードが放射状に広がる）
function makeTuftGeo(T) {
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const g = new T.ConeGeometry(0.18, 1, 3);
    g.translate(0, 0.5, 0);
    g.rotateZ((i - 1) * 0.22);
    g.rotateY((i * TAU) / 3);
    blades.push(g);
  }
  const merged = mergeGeometries(blades, false);
  for (const g of blades) g.dispose();
  return merged;
}

// 上端原点(0..-1)の垂れツタ。葉の裏表を別の折面で造形する。
function makeFrondGeo(T) {
  const pos = [], index = [];
  for (let i = 0; i < 7; i++) for (const side of [-1, 1]) {
    const y = -i * 0.128 - (side + 1) * 0.027;
    const w = (0.48 - i * 0.048) * side, size = 0.25 - i * 0.018;
    const z = Math.sin(i * 1.1 + side) * 0.15;
    const start = pos.length / 3;
    pos.push(0, y, 0, w * 0.38, y + size * .32, z, w, y - size * .88, z + 0.21,
      w * .38, y - size*.82, z + 0.05, w * .44, y - size*.26, z + 0.39);
    for (let j = 0; j < 4; j++) index.push(start + j, start + (j + 1) % 4, start + 4);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function makePuddleGeo(T) {
  const pos = [0, 0, 0], indices = [];
  const segments = 18;
  for (let i = 0; i < segments; i++) {
    const a = i * TAU / segments;
    const r = 0.43 + 0.064 * Math.sin(3 * a + 0.1) + 0.04 * Math.cos(7 * a);
    pos.push(r * Math.cos(a), 0, r * Math.sin(a));
    indices.push(0, 1 + (i + 1) % segments, i + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Painted golden-hour sky cyclorama with 3 misty mountain ridges and warm sun halo.
function cyclorama(T, random) {
  const pos=[], rgb=[], c=new T.Color();
  function vertex(a,h,col) { pos.push(Math.sin(a),h,-Math.cos(a)); c.set(col); rgb.push(c.r,c.g,c.b); }
  function face(p,q,r,col) { for (const [a,h] of [p,q,r]) vertex(a,h,col); }
  const rings=[[-4,0xdfb596],[0,0xf6c89e],[.14,0xfce0b8],[.32,0xe6ccb8],[.58,0x9ab3d2],[1.1,0x5f8cb8],[3,0x3c72a0],[100,0x2d547c]];
  for(let i=0;i<64;i++) for(let j=1;j<rings.length;j++) {
    const a=i*TAU/64,b=(i+1)*TAU/64,[h,k]=rings[j-1],[u,v]=rings[j];
    for(const [x,y,col] of [[a,h,k],[b,h,k],[a,u,v],[a,u,v],[b,h,k],[b,u,v]]) vertex(x,y,col);
  }
  // Soft peach clouds under lavender shadow.
  for(let i=0;i<55;i++) {
    const a=random()*TAU,h=.17+random()**1.4*.75,w=.08+random()*.42,d=.006+random()*.018;
    face([a,h],[a+w*.38,h+d],[a+w,h+d*.18],0xe6ced0);
    face([a+w*.13,h-.003],[a+w*.58,h+d*.26],[a+w,h+d*.18],0xfce0c6);
  }
  // 3 atmospheric mountain ridges (far lavender -> mid slate -> near blue-green).
  for (const [layer,n,base,amp,lit,shade,foot] of [[0,130,.19,.13,0xb4adba,0x999dad,0xc7b3b4],[1,108,.112,.085,0x94a3aa,0x7a909b,0xb1a9a5],[2,112,.068,.043,0x6e8d88,0x5b7d7c,0x929b92]]) {
    const heights=Array.from({length:n},(_,i)=>{const a=i*TAU/n; return base+amp*(.42*Math.cos(3*a+layer)+.33*Math.cos(8*a+layer*2)+.18*Math.cos(13*a)+random()*.3);});
    for(let i=0;i<n;i++) {const a=i*TAU/n,b=(i+1)*TAU/n,h=heights[i],k=heights[(i+1)%n],toe=[(a+b)*.5+.014,base*.25];
      face([a,h],[b,k],toe,h>k?shade:lit); face([a,h],toe,[a,-.13],foot); face(toe,[b,k],[b,-.13],foot); face([a,-.13],toe,[b,-.13],foot);
    }
  }
  const geo=new T.BufferGeometry(); geo.setAttribute('position',new T.Float32BufferAttribute(pos,3)); geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  const mat=new T.ShaderMaterial({vertexColors:true,side:T.DoubleSide,depthWrite:false,depthTest:false,
    uniforms:{uDay:{value:1},uSun:{value:new T.Vector3(...DAY_SUN).normalize()}},
    vertexShader:`varying vec3 tint; varying vec3 dir; void main(){ tint=color; dir=normalize(position); vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }`,
    fragmentShader:`varying vec3 tint; varying vec3 dir; uniform float uDay; uniform vec3 uSun; void main(){ float s=max(0.0,dot(normalize(dir),uSun)); vec3 halo=vec3(1.0,0.88,0.62)*(pow(s,12.0)*0.27+pow(s,70.0)*0.37+pow(s,1200.0)*0.68); vec3 dayCol=min(vec3(1.0),tint+halo); gl_FragColor=vec4(mix(tint*vec3(.038,.067,.12),dayCol,uDay),1.);\n#include <colorspace_fragment>\n}`});
  const mesh=new T.Mesh(geo,mat); mesh.frustumCulled=false; mesh.renderOrder=-1000; mesh.name='Painted mountain pass'; return mesh;
}

export function attachScenery(scene,T,{map,surfaces}={}) {
  const root=new T.Group(),random=sequence(0x3cd64),floraRng=makeRng(0x6f10a3),half=map?.half??44;
  root.name='Boundary City scenery'; const sky=cyclorama(T,random);root.add(sky);
  const batches=new Map(),geos={
    box:new T.BoxGeometry(1,1,1),
    tank:new T.CylinderGeometry(.5,.5,1,12),
    peak:new T.ConeGeometry(.5,1,9),
    leaf:new T.IcosahedronGeometry(1,0),
    tuft:makeTuftGeo(T),
    frond:makeFrondGeo(T),
  };
  const paint = new T.MeshStandardMaterial({flatShading:true,roughness:.94,envMapIntensity:.58,side:T.DoubleSide});
  applyHeightFog(paint);
  const tmp=new T.Object3D(),color=new T.Color();
  function part(key,x,y,z,w,h,d,tint,rz=0,ry=0,rx=0) {
    if(!geos[key])return;
    tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.set(rx,ry,rz);tmp.updateMatrix();
    if(!batches.has(key))batches.set(key,[]);batches.get(key).push([tmp.matrix.clone(),tint]);
  }
  const emit=list=>{for(const p of list)part(p.shape,p.x,p.y,p.z,p.w,p.h,p.d,p.color,p.rz,p.ry,p.rx);};
  const steel=0x425456,cream=0xe7d7b1,oxide=0xa65236;

  // Elevated rusted municipal water tank (north-west landmark).
  const tx=-8,tz=-half-5;
  for(const dx of [-1.8,1.8])for(const dz of [-1.8,1.8])part('box',tx+dx,6,tz+dz,.28,12,.28,steel);
  for(const dz of [-1.8,1.8])for(const y of [4,9])for(const s of [-1,1])part('box',tx,y,tz+dz,.13,6,.13,steel,s*.63);
  part('tank',tx,14,tz,6.3,5,6.3,oxide);part('tank',tx,14.6,tz,6.36,1.1,6.36,cream);
  part('tank',tx,11.55,tz,6.7,.35,6.7,steel);part('peak',tx,17.25,tz,6.8,1.6,6.8,0x536e70);

  // Eastern emergency relay tower.
  for(let i=0;i<8;i++){const w=1.45-i*.14;part('box',half+5,1.6+3.2*i,-12,w,3.2,w,i%2?cream:oxide);}
  part('box',half+5,25.8,-12,3.2,.16,.18,steel);

  // Distant city shells + rooftop birch/cedar trees.
  if(map?.theme?.far==='city') for(const [i,b] of farBoxes(map).entries()) {
    const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,w=b.maxX-b.minX,h=b.maxY;
    const facingZ=Math.abs(z)>Math.abs(x),front=(facingZ?z:x)-Math.sign(facingZ?z:x)*(w*.5+.05);
    part('box',x,h+.14,z,w+.28,.28,w+.28,0x617579);
    if(i%3!==0)part('box',x+.3,h+.72,z,w*.57,1.16,w*.46,0x687d7e);
    if(i%7===0){part('box',x,h+3,z,.14,6,.14,steel);part('box',x,h+4.7,z,2.5,.08,.1,steel);}
    if(i%4===1) emit(birch(floraRng,x-(w*.18),z,{y:h+.25,height:4.2+floraRng()*2.2}));
    else if(i%4===3) emit(cedar(floraRng,x+(w*.16),z,{y:h+.25,height:4.8+floraRng()*2.6}));
    for(let row=2;row<h-1;row+=2.9){
      for(const col of [-.31,0,.31]){
        const warm=random()<.18,tint=warm?0xe8ba83:0x475961;
        const faceX=facingZ?x+col*w:front,faceZ=facingZ?front:z+col*w;
        part('box',faceX,row,faceZ,facingZ?w*.19:.13,1.14,facingZ?.13:w*.19,tint);
      }
      // Distant concrete strip runs under all three bays, like a shared floor slab.
      part('box',facingZ?x:front,row-.60,facingZ?front:z,facingZ?w*.88:.24,.16,facingZ?.24:w*.88,0x858c84);
      if(i%3===0) part('box',facingZ?x:front,row+.63,facingZ?front:z,facingZ?w*.86:.24,.15,facingZ?.24:w*.86,0x999b8f);
    }
  }

  // Perimeter forest: mixed cedars, birches, and broadleaves (replacing blocky firs).
  for(let i=0;i<78;i++) {
    const side=i%4,axis=(random()*2-1)*(half+12),edge=half+4.5+random()*8;
    const x=side<2?axis:(side===2?edge:-edge),z=side<2?(side===0?edge:-edge):axis;
    if(Math.abs(x-tx)<4.5&&Math.abs(z-tz)<4.5)continue;
    const h=5+random()*5.5;
    const kind=i%5===0?'birch':i%5===2?'broadleaf':'cedar';
    emit(tree(kind,floraRng,x,z,{height:h}));
  }

  // Upgrade street tree anchors (mat==='log') with proper birch / broadleaf / cedar + lush meadow base.
  for(const b of map?.boxes??[]) if(b.mat==='log'&&b.collide&&b.minY===0&&b.maxY>2&&b.maxX-b.minX<1) {
    const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2;
    const kind=treeKind(x,z);
    emit(tree(kind,floraRng,x,z,{height:Math.max(4.6,b.maxY+2.4)}));
    emit(meadow(floraRng,x,z,{radius:1.45,flowers:.8}));
  }

  // Cascading vine curtains & rooftop saplings on ruined brick buildings.
  let roofTrees=0;
  for(const b of map?.boxes??[]) if(b.mat==='brick'&&b.maxY>1.8&&Math.abs(b.minX)<half-2&&Math.abs(b.minZ)<half-2) {
    const w=b.maxX-b.minX,d=b.maxZ-b.minZ,cx=(b.minX+b.maxX)/2,cz=(b.minZ+b.maxZ)/2;
    if(random()<.55){
      const alongX=w>=d;
      const side=random()<.5?1:-1;
      if(alongX){
        emit(vineCurtain(floraRng,{x0:b.minX+.25,z0:side>0?b.maxZ:b.minZ,x1:b.maxX-.25,z1:side>0?b.maxZ:b.minZ,nx:0,nz:side,top:b.maxY,maxLen:b.maxY*.78,density:1.8}));
      }else{
        emit(vineCurtain(floraRng,{x0:side>0?b.maxX:b.minX,z0:b.minZ+.25,x1:side>0?b.maxX:b.minX,z1:b.maxZ-.25,nx:side,nz:0,top:b.maxY,maxLen:b.maxY*.78,density:1.8}));
      }
    }
    if(roofTrees<8&&w>=2.2&&d>=2.2&&random()<.35){
      roofTrees++;
      emit(tree(roofTrees%2?'birch':'cedar',floraRng,cx,cz,{y:b.maxY,height:3.2+floraRng()*1.8}));
    }
    if(random()<.4){
      const mx=cx+(random()-.5)*(w+.8), mz=cz+(random()-.5)*(d+.8);
      emit(meadow(floraRng,mx,mz,{radius:.95,flowers:.7}));
    }
  }

  // Asphalt cracks with sprouting grass & wildflowers along open streets.
  for(let i=0;i<18;i++){
    const cx=(floraRng()*2-1)*(half-6), cz=(floraRng()*2-1)*(half-6);
    emit(crack(floraRng,cx,cz,floraRng()*TAU));
  }

  // Sagging festival remnants between original lamp posts (above head height).
  const lamps=map?.lamps??[];
  for(const l of lamps.filter(l=>l.x===5.5&&(l.z===-6||l.z===18))){const end=lamps.find(p=>p.x===-18.5&&p.z===l.z);if(!end)continue;
    const width=l.x-end.x,n=15,curve=t=>l.h+.1-.53*Math.sin(Math.PI*t);
    for(let j=0;j<n;j++){const t=(j+.5)/n,x=end.x+width*t,y=curve(t),tilt=Math.atan2(curve((j+1)/n)-curve(j/n),width/n);
      part('box',x,y,l.z,width/n+.02,.035,.035,steel,tilt);
      part('peak',x,y-.22,l.z,.42,.44,.07,[0xa85b40,cream,0x288b84][j%3],Math.PI+.13*Math.sin(j),j*.17);}}
  for(const [i,l] of lamps.entries()) if(i%2===0){const y=l.h-.65;
    part('box',l.x+.46,y,l.z,1.14,.065,.08,steel);part('box',l.x+.47,y-.52,l.z,.72,.98,.05,0x227570);
    part('box',l.x+.47,y-.71,l.z,.74,.14,.06,cream);part('box',l.x+.47,y-.93,l.z,.74,.15,.06,oxide);}

  // Broken elevated highway overpass silhouette along northern edge (outside play bounds) with shrubs & vines.
  const ovZ=-half-8;
  for(const px of [-24,-10,12,26]) part('box',px,4.2,ovZ,1.4,8.4,1.6,0x8f928c);
  part('box',-17,8.7,ovZ,19,1.1,4.4,0x9fa199,-.04);
  part('box',19,8.5,ovZ,18,1.1,4.4,0x9fa199,.05);
  part('box',-8,8.1,ovZ,4.2,.8,4.1,0x878b85,-.18);
  part('box',10,7.9,ovZ,3.8,.8,4.0,0x878b85,.2);
  emit(vineCurtain(floraRng,{x0:-22,z0:ovZ+2.2,x1:-10,z1:ovZ+2.2,nx:0,nz:1,top:8.9,maxLen:4.2,density:1.2}));
  emit(vineCurtain(floraRng,{x0:12,z0:ovZ+2.2,x1:25,z1:ovZ+2.2,nx:0,nz:1,top:8.7,maxLen:4.0,density:1.2}));
  for(const sx of [-21,-13,15,23]) emit(shrub(floraRng,sx,9.2,ovZ+1.2,.85));

  // Abandoned cars, tilted street relics, puddles & sunlit drifting spores from env_overgrown.mjs.
  const overgrown=generateOvergrownCity(map||{half});
  for(const p of overgrown.parts) {
    if((!surfaces&&p.layer==='cars')||p.layer==='relics') part(p.shape,p.x,p.y,p.z,p.w,p.h,p.d,p.color,p.rz,p.ry,p.rx);
  }

  // Final InstancedMesh bake (at most 6 instanced meshes + 1 sky = 7 meshes total <= 8 budget).
  for(const [key,items] of batches){const batch=new T.InstancedMesh(geos[key],paint,items.length);
    items.forEach(([matrix,tint],i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,color.set(tint));});batch.computeBoundingSphere();root.add(batch);}

  const wetGeo=makePuddleGeo(T);
  const wetMat=new T.MeshStandardMaterial({color:0x53727c,roughness:.24,metalness:.38,envMapIntensity:1.09});
  applyHeightFog(wetMat);
  const puddles=overgrown.parts.filter(p=>p.layer==='puddles');
  if(puddles.length){
    const wet=new T.InstancedMesh(wetGeo,wetMat,puddles.length);
    puddles.forEach((p,i)=>{
      const pavement=(map?.boxes??[]).find(b=>b.maxY<.15&&p.x>b.minX&&p.x<b.maxX&&p.z>b.minZ&&p.z<b.maxZ);
      tmp.position.set(p.x,(pavement?.maxY??0)+.005,p.z);
      tmp.scale.set(p.w,1,p.d);tmp.rotation.set(0,p.ry,0);tmp.updateMatrix();
      wet.setMatrixAt(i,tmp.matrix);wet.setColorAt(i,color.set(p.color));
    });
    wet.computeBoundingSphere();wet.name='Sky-reflecting puddles';root.add(wet);
  }

  // Sunlit drifting spores / pollen motes (single Points draw call).
  const sporeCount=overgrown.spores.length;
  const sporePos=new Float32Array(sporeCount*3), sporeCol=new Float32Array(sporeCount*3);
  for(let i=0;i<sporeCount;i++){
    const sp=overgrown.spores[i];
    sporePos[i*3]=sp.x;sporePos[i*3+1]=sp.y;sporePos[i*3+2]=sp.z;
    color.set(sp.color);sporeCol[i*3]=color.r;sporeCol[i*3+1]=color.g;sporeCol[i*3+2]=color.b;
  }
  const sporeGeo=new T.BufferGeometry();
  sporeGeo.setAttribute('position',new T.BufferAttribute(sporePos,3));
  sporeGeo.setAttribute('color',new T.BufferAttribute(sporeCol,3));
  const sporeMat=new T.PointsMaterial({size:.24,vertexColors:true,transparent:true,opacity:.82,depthWrite:false});
  const sporePts=new T.Points(sporeGeo,sporeMat);
  sporePts.frustumCulled=false;
  root.add(sporePts);

  scene.add(root); let alive=true, sporeTime=0;
  function update(dt=0){if(!alive)return;const f=scene.fog?.color;
    sky.material.uniforms.uDay.value=f?Math.min(1,Math.max(0,(.25*f.r+.55*f.g+.2*f.b-.006)*8.8)):1;
    if(dt>0&&sporeCount>0){
      sporeTime+=dt;
      const pts=stepSpores(overgrown.spores,sporeTime);
      const attr=sporeGeo.getAttribute('position');
      for(let i=0;i<pts.length;i++) attr.setXYZ(i,pts[i].x,pts[i].y,pts[i].z);
      attr.needsUpdate=true;
    }
  }
  update();return {update,dispose(){if(!alive)return;alive=false;scene.remove(root);for(const m of root.children)if(m.isInstancedMesh)m.dispose();
    for(const g of Object.values(geos))g.dispose();paint.dispose();wetGeo.dispose();wetMat.dispose();sporeGeo.dispose();sporeMat.dispose();sky.geometry.dispose();sky.material.dispose();}};
}
