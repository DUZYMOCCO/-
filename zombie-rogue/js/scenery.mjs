// Boundary City · mountains at blue hour. No textures, downloads or GPU lights.
// Pass the actual map to dress its existing tree and lamp anchors. Coordinates are metres, +Y up.
import {farBoxes} from '../../zombie-tps/js/world.js?v=46';
import {generateOvergrownCity,stepSpores} from './env_overgrown.mjs?v=25';
const TAU = Math.PI * 2;
function sequence(seed) { return () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296); }

// A painted cyclorama in angular coordinates. Draw back-to-front in a single opaque pass;
// remove camera translation in the vertex stage, so the mountains do not follow head bob.
function cyclorama(T, random) {
  const pos=[], rgb=[], c=new T.Color();
  function vertex(a,h,col) { pos.push(Math.sin(a),h,-Math.cos(a)); c.set(col); rgb.push(c.r,c.g,c.b); }
  function face(p,q,r,col) { for (const [a,h] of [p,q,r]) vertex(a,h,col); }
  const rings=[[-4,0xdfb596],[0,0xf4c298],[.14,0xf9d7b0],[.32,0xe4c8b8],[.58,0x9cafd0],[1.1,0x618ab4],[3,0x40739f],[100,0x31577f]];
  for(let i=0;i<64;i++) for(let j=1;j<rings.length;j++) {
    const a=i*TAU/64,b=(i+1)*TAU/64,[h,k]=rings[j-1],[u,v]=rings[j];
    for(const [x,y,col] of [[a,h,k],[b,h,k],[a,u,v],[a,u,v],[b,h,k],[b,u,v]]) vertex(x,y,col);
  }
  // Wind-stretched cloud banks, soft peach light under lavender shadow.
  for(let i=0;i<55;i++) {
    const a=random()*TAU,h=.17+random()**1.4*.75,w=.08+random()*.42,d=.006+random()*.018;
    face([a,h],[a+w*.38,h+d],[a+w,h+d*.18],0xe6ced0);
    face([a+w*.13,h-.003],[a+w*.58,h+d*.26],[a+w,h+d*.18],0xfce0c6);
  }
  // Peaks are deliberately uneven: high massif to NW, a saddle down the main street.
  for (const [layer,n,base,amp,lit,shade,foot] of [[0,130,.19,.13,0xb4adba,0x999dad,0xc7b3b4],[1,108,.112,.085,0x989faa,0x7e909d,0xb1a6a5],[2,112,.068,.043,0x748d91,0x627e84,0x979796]]) {
    const heights=Array.from({length:n},(_,i)=>{const a=i*TAU/n; return base+amp*(.42*Math.cos(3*a+layer)+.33*Math.cos(8*a+layer*2)+.18*Math.cos(13*a)+random()*.3);});
    for(let i=0;i<n;i++) {const a=i*TAU/n,b=(i+1)*TAU/n,h=heights[i],k=heights[(i+1)%n],toe=[(a+b)*.5+.014,base*.25];
      face([a,h],[b,k],toe,h>k?shade:lit); face([a,h],toe,[a,-.13],foot); face(toe,[b,k],[b,-.13],foot); face([a,-.13],toe,[b,-.13],foot);
    }
  }
  const geo=new T.BufferGeometry(); geo.setAttribute('position',new T.Float32BufferAttribute(pos,3)); geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  const mat=new T.ShaderMaterial({vertexColors:true,side:T.DoubleSide,depthWrite:false,depthTest:false,
    uniforms:{uDay:{value:1}},vertexShader:`varying vec3 tint; void main(){ tint=color; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww; }`,
    fragmentShader:`varying vec3 tint; uniform float uDay; void main(){gl_FragColor=vec4(mix(tint*vec3(.038,.067,.12),tint,uDay),1.);\n#include <colorspace_fragment>\n}`});
  const mesh=new T.Mesh(geo,mat); mesh.frustumCulled=false; mesh.renderOrder=-1000; mesh.name='Painted mountain pass'; return mesh;
}

export function attachScenery(scene,T,{map}={}) {
  const root=new T.Group(),random=sequence(0x3cd64),half=map?.half??44;
  root.name='Boundary City scenery'; const sky=cyclorama(T,random);root.add(sky);
  const batches=new Map(),geos={box:new T.BoxGeometry(1,1,1), tank:new T.CylinderGeometry(.5,.5,1,14),
    peak:new T.ConeGeometry(.5,1,10), leaf:new T.IcosahedronGeometry(1,0)};
  const paint = new T.MeshLambertMaterial({flatShading:true}), tmp=new T.Object3D(),color=new T.Color();
  function part(key,x,y,z,w,h,d,tint,rz=0,ry=0,rx=0) {
    tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.set(rx,ry,rz);tmp.updateMatrix();
    if(!batches.has(key))batches.set(key,[]);batches.get(key).push([tmp.matrix.clone(),tint]);
  }
  const steel=0x425456,cream=0xe7d7b1,oxide=0xa65236;
  // Elevated municipal water tank and its battered enamel band. Entire footprint outside play bounds.
  const tx=-8,tz=-half-5;
  for(const dx of [-1.8,1.8])for(const dz of [-1.8,1.8])part('box',tx+dx,6,tz+dz,.28,12,.28,steel);
  for(const dz of [-1.8,1.8])for(const y of [4,9])for(const s of [-1,1])part('box',tx,y,tz+dz,.13,6,.13,steel,s*.63);
  part('tank',tx,14,tz,6.3,5,6.3,oxide);part('tank',tx,14.6,tz,6.36,1.1,6.36,cream);
  part('tank',tx,11.55,tz,6.7,.35,6.7,steel);part('peak',tx,17.25,tz,6.8,1.6,6.8,0x536e70);
  // A striped emergency relay distinguishes the eastern edge from the tank in the north.
  for(let i=0;i<8;i++){const w=1.45-i*.14;part('box',half+5,1.6+3.2*i,-12,w,3.2,w,i%2?cream:oxide);}
  part('box',half+5,25.8,-12,3.2,.16,.18,steel);
  // Dress the actual distant shells rather than adding a second, intersecting city.
  if(map?.theme?.far==='city') for(const [i,b] of farBoxes(map).entries()) {
    const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,w=b.maxX-b.minX,h=b.maxY;
    const facingZ=Math.abs(z)>Math.abs(x),front=(facingZ?z:x)-Math.sign(facingZ?z:x)*(w*.5+.05);
    part('box',x,h+.14,z,w+.28,.28,w+.28,0x617579);
    if(i%3!==0)part('box',x+.3,h+.72,z,w*.57,1.16,w*.46,0x687d7e);
    if(i%7===0){part('box',x,h+3,z,.14,6,.14,steel);part('box',x,h+4.7,z,2.5,.08,.1,steel);}
    for(let row=2;row<h-1;row+=2.9)for(const col of [-.29,0,.29]){
      const warm=random()<.18,tint=warm?0xe8ba83:0x475961;
      part('box',facingZ?x+col*w:front,row,facingZ?front:z+col*w,facingZ?w*.19:.1,.78,facingZ?.1:w*.19,tint);
    }
  }
  // Quiet bands of firs, with irregular breaks instead of a continuous boundary wall.
  for(let i=0;i<118;i++) {const side=i%4,axis=(random()*2-1)*(half+12),edge=half+4+random()*8;
    const x=side<2?axis:(side===2?edge:-edge),z=side<2?(side===0?edge:-edge):axis;
    const h=4+random()*5,w=1.7+random()*1.8; if(Math.abs(x-tx)<4&&Math.abs(z-tz)<4)continue;
    part('box',x,h*.28,z,.33,h*.56,.33,0x6e5844);
    for(let j=0;j<3;j++)part('peak',x,h*(.42+j*.19),z,w*(1-j*.22),h*(.57-j*.08),w*(1-j*.22),[0x345950,0x486c5b,0x628268][j],0,random()*3);
  }
  // Golden-green boughs and small tufts grow only around trunks already present in collision geometry.
  const canopy=[0x78884e,0xa69b56,0xc69a55,0x659071];
  for(const b of map?.boxes??[]) if(b.mat==='log'&&b.collide&&b.minY===0&&b.maxY>2&&b.maxX-b.minX<1) {
    const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,tint=canopy[Math.floor(random()*canopy.length)];
    for(let j=0;j<5;j++){const a=random()*TAU,r=.6+random()*.64;
      part('leaf',x+Math.sin(a)*r,b.maxY+.35+random()*.85,z+Math.cos(a)*r,.9,.56,.86,tint,random()*.3,a);}
    for(let j=0;j<10;j++){const a=random()*TAU,r=.38+random()*1.2;
      part('peak',x+Math.sin(a)*r,.16,z+Math.cos(a)*r,.17,.35+random()*.22,.14,j%3?0x7d8650:0xc9ad69,.28*Math.sin(a),a);}
  }
  // Scrubby vines cling to the segmented brick shells, not the walkable street.
  for(const b of map?.boxes??[]) if(b.mat==='brick'&&b.maxY>1.5&&Math.abs(b.minX)<half-2&&Math.abs(b.minZ)<half-2&&random()<.4){
    const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2,along=b.maxX-b.minX>b.maxZ-b.minZ;
    for(let j=0;j<4;j++){const u=random()-.5;part('leaf',along?x+u:x+.25,b.maxY+.06-j*.18,along?z+.29:z+u,.4-j*.047,.26,.39-j*.045,j%2?0x698454:0x839157,0,random()*3);}}
  // Sagging festival remnants between original lamp posts. All cloth is above head height.
  const lamps=map?.lamps??[];
  for(const l of lamps.filter(l=>l.x===5.5&&(l.z===-6||l.z===18))){const end=lamps.find(p=>p.x===-18.5&&p.z===l.z);if(!end)continue;
    const width=l.x-end.x,n=15,curve=t=>l.h+.1-.53*Math.sin(Math.PI*t);
    for(let j=0;j<n;j++){const t=(j+.5)/n,x=end.x+width*t,y=curve(t),tilt=Math.atan2(curve((j+1)/n)-curve(j/n),width/n);
      part('box',x,y,l.z,width/n+.02,.035,.035,steel,tilt);
      part('peak',x,y-.22,l.z,.42,.44,.07,[0xa85b40,cream,0x288b84][j%3],Math.PI+.13*Math.sin(j),j*.17);}}
  // Weathered turquoise trail pennants mounted on existing lamps, never freestanding cover.
  for(const [i,l] of (map?.lamps??[]).entries()) if(i%2===0){const y=l.h-.65;
    part('box',l.x+.46,y,l.z,1.14,.065,.08,steel);part('box',l.x+.47,y-.52,l.z,.72,.98,.05,0x227570);
    part('box',l.x+.47,y-.71,l.z,.74,.14,.06,cream);part('box',l.x+.47,y-.93,l.z,.74,.15,.06,oxide);}
  // Broken elevated highway overpass silhouette along the distant northern edge (outside play bounds).
  const ovZ=-half-8;
  for(const px of [-24,-10,12,26]) part('box',px,4.2,ovZ,1.4,8.4,1.6,0x8f928c);
  part('box',-17,8.7,ovZ,19,1.1,4.4,0x9fa199,-.04);
  part('box',19,8.5,ovZ,18,1.1,4.4,0x9fa199,.05);
  part('box',-8,8.1,ovZ,4.2,.8,4.1,0x878b85,-.18);
  part('box',10,7.9,ovZ,3.8,.8,4.0,0x878b85,.2);
  for(let i=0;i<6;i++) part('leaf',-20+i*8,9.3,ovZ+1.9,.95,.55,.8,i%2?0x659054:0x78a65a,0,i*.7);
  // Overgrown city layers (moss, wildflowers, hanging vines, rooftop trees, abandoned cars, street relics, puddles).
  const overgrown=generateOvergrownCity(map||{half});
  for(const p of overgrown.parts) part(p.shape,p.x,p.y,p.z,p.w,p.h,p.d,p.color,p.rz,p.ry,p.rx);
  for(const [key,items] of batches){const batch=new T.InstancedMesh(geos[key],paint,items.length);
    items.forEach(([matrix,tint],i)=>{batch.setMatrixAt(i,matrix);batch.setColorAt(i,color.set(tint));});batch.computeBoundingSphere();root.add(batch);}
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
  const sporeMat=new T.PointsMaterial({size:.22,vertexColors:true,transparent:true,opacity:.8,depthWrite:false});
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
    for(const g of Object.values(geos))g.dispose();paint.dispose();sporeGeo.dispose();sporeMat.dispose();sky.geometry.dispose();sky.material.dispose();}};
}
