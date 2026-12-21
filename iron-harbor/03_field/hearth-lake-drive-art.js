import {Batch} from './geometry.js';
import {ROAD,roadY,segment,wetGate,DOCKS,routeSigns,surfaceWear} from './hearth-lake-drive.js';
import {createArtPack} from '../05_art/art-pack.js';

// Height of the doorway between the road and the town. Pedestrian scale: the crew
// stops and walks through; the vehicle stays on the vehicle floor.
const DOOR={half:4.4,head:6.4,bay:2.7};

export function makeLakeDriveScene(T,{chassis='skiff',armor='shell'}={}){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.08,105);
 scene.background=new T.Color(0x171f2c);scene.fog=new T.FogExp2(0x17212a,.025);
 scene.add(new T.HemisphereLight(0xa8d2ed,0x82664e,1.28),new T.AmbientLight(0xebcdb8,.12));
 const architecture=new Batch(),signals=new Batch(),accent=[],letters=[];
 const art=createArtPack(T,{chassis,armor,contact:true,onboardCompanion:true});scene.add(art.car);
 const tints=[0x9bb9c8,0xf9b865,0xffb875,0x96b7a4,0x6fcee5,0x95d1e6];
 const limestone=[0x424b49,0x56615a,0x62695d,0x4b5653,0x5e6459];
 function addMat(mat){accent.push(mat);return mat;}
 function box(b,c,x,y,z,w,h,d){b.box(c,x,y,z,w,h,d,0,0,0,2);}
 function label(str,x,y,z,ry=Math.PI){
  const cv=document.createElement('canvas');cv.width=640;cv.height=144;
  const q=cv.getContext('2d');q.fillStyle='#1a252b';q.fillRect(0,0,640,144);
  q.strokeStyle='#bba780';q.lineWidth=6;q.strokeRect(12,9,616,126);
  q.fillStyle='#ead8ad';q.textAlign='center';q.textBaseline='middle';q.font='bold 56px Meiryo,sans-serif';q.fillText(str,320,74,580);
  const tx=new T.CanvasTexture(cv);tx.colorSpace=T.SRGBColorSpace;
  const mat=addMat(new T.MeshBasicMaterial({map:tx,side:T.DoubleSide}));
  const g=new T.PlaneGeometry(4.3,.96),m=new T.Mesh(g,mat);m.position.set(x,y,z);m.rotation.y=ry;
  scene.add(m);letters.push(tx,g);
 }
 ROAD.forEach((r,k)=>{
  const w=r.width*.5,tint=tints[k],lightZ=[];
  const dock=DOCKS.find(d=>d.arch===r.id)||null;
  const cut=z=>!!dock&&z+2>dock.z-DOOR.half&&z<dock.z+DOOR.half;
  // Continuous vehicle slab; rails/fixtures are outside the design envelope.
  for(let z=r.z;z<r.end;z+=2){
   const e=Math.min(z+2,r.end),y=roadY(z),v=roadY(e),i=Math.round(z-r.z);
   architecture.face(limestone[(i+2*k)%5],2,[-w,y,z],[-w,v,e],[w,v,e],[w,y,z]);
   for(const d of [-1,1]){
    const x=d*w;
    const wallH=k<4?r.head:.68;
    // The right-hand wall opens at the town landing; the left wall stays solid.
    if(d>0&&cut(z))continue;
    architecture.face(limestone[(i+k+(d+1))%5],2,[x,y,z],[x,y+wallH,z],[x,v+wallH,e],[x,v,e]);
    if(k>=4){
     architecture.beam(0x667c7f,[x,y+.83,z],[x,v+.83,e],.14,.19,2);
     if(i%4===0)box(architecture,0x728587,x,y+.44,z,.21,.91,.21);
    }
    if(k<4&&i%6===0)box(architecture,0x5d6257,x+d*.16,y+r.head*.5,z,.29,r.head,.37);
    if(i%4===0)box(signals,tint,d*(w-.28),y+.032,z,.09,.07,.40);
    // Low amber kerb reflectors make the lane edge legible for a wide hull.
    if(i%4===0)box(signals,0xd9b077,d*(w-.17),y+.36,z,.055,.05,.34);
   }
   if(i%4===0)box(architecture,0xaaa37d,0,y+.018,z,.105,.033,.65);
   if(k>0&&k<4)architecture.face(0x525b56,2,[-w,y+r.head,z],[w,y+r.head,z],[w,v+r.head,e],[-w,v+r.head,e]);
   if(i%12===0&&i>0){
    if(k>0&&k<4)architecture.beam(0x6f7065,[-w,y+r.head+.25,z],[w,y+r.head+.25,z],.34,.42,2);
    for(const d of [-1,1]){
     const x=d*(w+.14),ly=y+(k<4?4.93:2.12); if(k>=4)box(architecture,0x547078,x,y+1.17,z,.11,2.34,.13);
     box(architecture,0x323b3f,x,ly+.15,z,.33,.24,.61);
     box(signals,tint,x,ly,z,.23,.073,.48);
    }
    lightZ.push(z);
   }
  }
  // A lit doorway on the right wall. Above the opening the wall is rebuilt so the
  // ceiling line stays unbroken; the bay behind it is the walking town's landing.
  if(dock){
   const y=roadY(dock.z),x=w,back=w+DOOR.bay,top=y+DOOR.head;
   const z0=dock.z-DOOR.half,z1=dock.z+DOOR.half;
   for(const zz of [z0,z1]){
    box(architecture,0x5f6257,x,y+DOOR.head*.5,zz,.56,DOOR.head,.42);
    box(architecture,0x8b8574,x,y+.10,zz,.72,.20,.58);
   }
   box(architecture,0x6a6d60,x,y+DOOR.head+.19,dock.z,.62,.38,z1-z0+.34);
   if(k<4&&r.head>DOOR.head)architecture.face(limestone[(2+k)%5],2,[x,top,z0],[x,y+r.head,z0],[x,y+r.head,z1],[x,top,z1]);
   // Bay floor, back wall and reveal, outside the drive width.
   box(architecture,0x5a5950,w+DOOR.bay*.5,y-.05,dock.z,DOOR.bay+.2,.16,z1-z0);
   box(architecture,0x4a4a42,back+.09,y+DOOR.head*.5,dock.z,.22,DOOR.head,z1-z0);
   box(architecture,0x4f4e46,back+.02,top-.05,dock.z,.30,.16,z1-z0);
   for(const zz of [z0,z1])box(architecture,0x4f4e46,w+DOOR.bay*.5,y+2.4,zz,.16,4.8,.24);
   // Warm interior: a strip of lamps and a doorway further inside the town.
   for(const zz of [dock.z-2.6,dock.z,dock.z+2.6])box(signals,0xf3bb72,back-.06,y+4.5,zz,.13,.09,.62);
   box(signals,0xe3a463,back-.05,y+2.35,dock.z,.10,1.30,.92);
   const l=new T.PointLight(0xffb877,74,13,1.72);l.position.set(w+1.0,y+3.6,dock.z);scene.add(l);
   // Painted stop line on the road, so the landing reads before the prompt appears.
   for(const s of [-1,1])box(signals,0xd7d7a8,s*(w*.42),y+.021,dock.z,.055,.026,.9);
   label(dock.label,w-.07,y+DOOR.head+.72,dock.z,-Math.PI/2);
  }
  const prev=ROAD[k-1];
  if(prev&&k<4){
   const a=Math.min(w,prev.width*.5),b=Math.max(w,prev.width*.5),y=roadY(r.z);
   for(const side of [-1,1]) {
    box(architecture,0x565b52,side*(a+b)*.5,y+Math.max(r.head,prev.head)*.5,r.z,b-a,Math.max(r.head,prev.head),.17);
    box(architecture,0x888174,side*(a+.22),y+Math.min(r.head,prev.head)*.5,r.z,.31,Math.min(r.head,prev.head),.38);
   }
  }
  const z=r.z+3,y=roadY(z);
  label(r.label,0,y+r.head-.65,z);
  // Above the guaranteed floor-to-ceiling envelope.
  if(k>0&&k<4)box(architecture,0x354246,0,y+r.head+.14,z,r.width+.4,.46,1);
  for(const q of lightZ){
   const l=new T.PointLight(tint,122,18,1.72);l.position.set(0,roadY(q)+5.5,q);scene.add(l);
  }
 });
 // Route paint: flat quads under the wheels. Wear shows the line a haul road
 // carries and every mark stays below PAINT_LIFT, so it cannot reduce clearance.
 const wearTint={guide:0xb8b197,tyre:0x3a4240,patch:0x545a4e,stain:0x2c3636,crack:0x252d2c,seep:0x384746};
 for(const m of surfaceWear()){
  const y=roadY(m.z)+m.lift,x=m.x,z=m.z,u=m.w*.5,v=m.d*.5;
  architecture.face(wearTint[m.kind],2,[x-u,y,z-v],[x-u,y,z+v],[x+u,y,z+v],[x+u,y,z-v]);
 }
 // A painted turning loop on the apron, so the manoeuvre reads before the stop line.
 for(let i=0;i<18;i++){
  const a=i*Math.PI/9,ax=Math.cos(a)*6.6,az=135+Math.sin(a)*5.0,tx=-Math.sin(a)*6.6,tz=Math.cos(a)*5.0;
  const len=Math.hypot(tx,tz),ux=tx/len*.62,uz=tz/len*.62,nx=Math.cos(a)*.07,nz=Math.sin(a)*.07;
  const y=roadY(az)+.012;
  architecture.face(0x9b967c,2,[ax-ux-nx,y,az-uz-nz],[ax-ux+nx,y,az-uz+nz],[ax+ux+nx,y,az+uz+nz],[ax+ux-nx,y,az+uz-nz]);
 }
 // Boards above the roof envelope: the next doorway outbound, the way home on the
 // return-facing side of the apron gantry. Figures come from routeSigns().
 const dockName={ramp:'旧搬入口',garage:'共同ガレージ',lake:'地底湖・転回場'};
 for(const s of routeSigns()){
  const y=roadY(s.z),r=segment(s.z),out=s.dir>0;
  const zBoard=s.z+(out?.07:-.07),zLabel=s.z;
  for(const side of [-1,1])architecture.beam(0x4b5455,[side*1.9,y+s.y+.70,zBoard],[side*1.9,y+r.head,zBoard],.05,.05);
  box(architecture,0x394243,0,y+s.y+.24,zBoard,4.7,.92,.10);
  box(architecture,0x394243,0,y+s.y-.30,zBoard,4.7,.92,.10);
  if(out){
   label(dockName[s.next]+' まで '+s.metres+'m',0,y+s.y+.24,zLabel);
   label('大型車 幅+'+s.side.toFixed(1)+'m 天井+'+s.headroom.toFixed(1)+'m',0,y+s.y-.30,zLabel);
  }else{
   label(dockName[s.next]+' まで '+s.metres+'m',0,y+s.y+.24,zLabel,0);
   label('大型車 転回可',0,y+s.y-.30,zLabel,0);
  }
 }
 // Two soft pools over the turning area so the painted loop and kerbs read.
 for(const [x,z] of [[-7.5,126],[7.5,143]]){
  const l=new T.PointLight(0xffcf93,96,24,1.7);l.position.set(x,roadY(z)+6.4,z);scene.add(l);
 }
 // Work-bay silhouettes outside the drivable wall, visible from the larger shared garage.
 for(const side of [-1,1]) for(let i=0;i<4;i++){
  const x=side*10.8,z=51+i*5.9;
  box(architecture,0x513f33,x,-1.36,z,.34,2.1,3.2);
  for(let n=0;n<6;n++){
   const zz=z-1.33+n*.44,y=-1.60+(n%2)*.41;
   box(architecture,[0xa79a7f,0x738888,0x836741][n%3],x-side*.19,y,zz,.13,(n%3===0?.49:.21),.31);
  }
  for(let j=0;j<4;j++)box(architecture,0x786f52,x,-2.05+j*.44,z,.28,.059,3.2);
 }
 const waterY=roadY(wetGate)-.09;
 const waterMat=addMat(new T.ShaderMaterial({side:T.DoubleSide,uniforms:{t:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform float t;varying vec2 v;void main(){float w=sin(v.y*205.+sin(v.x*34.+t)*2.+t*1.1);float a=pow(max(0.,w),7.);vec3 c=vec3(.052,.13,.19)+a*vec3(.043,.132,.163)*(0.4+0.6*abs(sin(v.x*11.)));gl_FragColor=vec4(c,1.);}'}));
 const waterGeo=new T.PlaneGeometry(112,83),water=new T.Mesh(waterGeo,waterMat);letters.push(waterGeo);
 water.rotation.x=-Math.PI/2;water.position.set(-1,waterY,162);scene.add(water);
 const grotto=roadY(145);
 for(let i=0;i<20;i++){
  const a=i*Math.PI/20,b=(i+1)*Math.PI/20;
  for(let j=0;j<7;j++){
   const z=116+j*8;
   const v=(q,p)=>[(38+2.0*Math.sin(q*5+p*.18))*Math.cos(q),grotto-3.8+(17+2.4*Math.sin(q*4+p*.09))*Math.sin(q),p];
   architecture.face(limestone[(i+j)%5],2,v(a,z),v(a,z+8),v(b,z+8),v(b,z));
  }
 }
 const rockShape=new T.DodecahedronGeometry(1,0);
 for(let i=0;i<24;i++){
  const side=i%2===0?-1:1,x=side*(17+Math.sin(i*7)*2.1+(i%6)*2.6),z=124+i*2.05;
  architecture.primitive(rockShape,limestone[i%5],x,grotto-.5,z,1.8+i%3*.82,1.2+i%3*.63,1.9,.32,i*.85,.13,2);
 }
 rockShape.dispose();
 for(let i=0;i<13;i++){
  const x=(i-6)*1.14;box(architecture,0x8a7763,x,roadY(wetGate)+.68,wetGate+.05,.14,.15,.17);
  box(signals,0xedb164,x,roadY(wetGate)+.76,wetGate+.02,.13,.045,.115);
 }
 box(architecture,0x5b6054,0,roadY(wetGate)+.62,wetGate+.10,15,.19,.19);
 for(const x of [-6.85,6.85])box(architecture,0x7d8175,x,roadY(wetGate)+.53,wetGate+.09,.21,1.1,.21);
 label('この先・潜航設備が必要',0,roadY(wetGate)+4.0,wetGate+.25);
 for(const [b,basic] of [[architecture,false],[signals,true]]){
  const props={vertexColors:true,side:T.DoubleSide};
  const mat=addMat(basic?new T.MeshBasicMaterial(props):new T.MeshLambertMaterial(props));
  const m=b.mesh(mat,basic?'路面灯':'旧貨物施設');m.geometry.setAttribute('color',m.geometry.getAttribute('pigment'));
  letters.push(m.geometry);scene.add(m);
 }
 let t=0;
 function draw(renderer,p,aspect,dt){
  t+=dt;waterMat.uniforms.t.value=t;
  const {x,z,a,v}=p,d=aspect<.8?9.6:8.8,s=Math.sin(a),c=Math.cos(a);
  const cpZ=z-c*d,cpX=x-s*d,lim=segment(cpZ).width*.5-.28;
  const fy=roadY(z);
  art.car.position.set(x,fy+.045,z);
  art.car.rotation.set(-Math.atan2(roadY(z+1.8)-roadY(z-1.8),3.6)*c,a+Math.PI,0,'YXZ');
  art.update({distance:p.odo,speed:v,light:z<8?.95:.84});
  camera.aspect=aspect;camera.fov=aspect<.8?68:61;camera.updateProjectionMatrix();
  camera.position.set(Math.max(-lim,Math.min(lim,cpX)),Math.max(fy,roadY(cpZ))+4.85,cpZ);
  camera.lookAt(x+s*4,fy+1.5,z+c*4);
  renderer.render(scene,camera);
 }
 return {draw,dispose(){art.dispose();letters.forEach(x=>x.dispose());accent.forEach(x=>x.dispose());scene.clear();}};
}
