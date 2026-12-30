// Roads and terrain use the same local metres as the city bake. Exterior
// details, forecourts and playground layouts are intentionally approximate.
const parkURL='https://www.city.tokorozawa.saitama.jp/shisetu/sportskoen/koen/kakutiku/';
export const ROADSIDE_RETAIL=[
 {id:'market_mihara',ground:[-3.07,-4.39,false],kind:'market',style:2,name:'ヤオコー 所沢美原店',center:[738.85,-35.71],faces:[777.8,-35],height:6.2,depth:9,source:'https://www.yaoko-net.com/store/store01/130.html',
 points:[[762.77,-64.69],[762.57,-6.36],[724.71,-6.39],[724.68,2.62],[713.24,2.6],[713.34,-64.73]]},
 {id:'market_tsubakimine',ground:[25.52,23.93,true],kind:'market',style:2,name:'ヤオコー 所沢椿峰店',center:[-2778.59,-2789.34],faces:[-2777,-2825],height:6.5,depth:4.8,source:'https://www.yaoko-net.com/store/store01/102.html',
 points:[[-2754.31,-2807.18],[-2762.6,-2775.99],[-2765.32,-2765.97],[-2784.47,-2763.95],[-2810.78,-2770.93],[-2814.79,-2771.97],[-2815.46,-2769.1],[-2824.85,-2771.52],[-2824.34,-2773.64],[-2827.1,-2774.45],[-2825.4,-2781.44],[-2823.04,-2780.96],[-2819.77,-2792.75],[-2810.26,-2790.34],[-2802.09,-2821.51],[-2773.07,-2814.21]]},
 {id:'drug_hanazono',ground:[-0.89,-2.11,false],kind:'drug',style:3,name:'サンドラッグ 所沢花園店',center:[625.58,-265.16],faces:[614,-211],height:5.3,depth:5,source:'https://sundrug-online.com/blogs/search-store/438/',
 points:[[663.44,-246.48],[654.62,-235.45],[662.76,-228.63],[653.31,-216.68],[583.57,-273.27],[589.63,-280.48],[633.11,-291.86],[641.62,-284.97],[651.05,-287.91],[651.79,-284.33],[647.28,-278.62],[656.6,-271.08],[658.4,-264.33],[656.49,-261.69],[659.93,-259.01],[661.86,-252.28],[660.55,-250.8],[662.67,-249.2]]},
 {id:'drug_koyo',ground:[6.42,5.27,false],kind:'drug',style:4,name:'ドラッグストア セキ 向陽町店',center:[238.53,-1191.6],faces:[238,-1220],height:5.2,depth:10,source:'https://www.sekiyakuhin.co.jp/shop/info.php?i=43',
 points:[[264.03,-1181.21],[216.31,-1174.25],[212.37,-1201.35],[260.09,-1208.31]]},
];
export const ROADSIDE_PLACES=[
 {id:'fuel_hanazono',kind:'fuel',name:'セルフ所沢花園SS',center:[933.58,15.42],faces:[926,32.9],yaw:-.31,width:16,depth:10,source:'https://map.idemitsu.com/b/a/info/0000019991/'},
 {id:'fuel_shimotomi',kind:'fuel',name:'所沢下富SS',center:[2921.92,60.05],faces:[2922,48],yaw:.062,width:16,depth:8,source:'https://map.idemitsu.com/b/a/info/0000015429/'},
 {id:'park_mihara',kind:'park',name:'美原中央公園',center:[416.73,-70.39],faces:[395.7,-70.4],yaw:0,width:27,depth:32,source:parkURL+'sintokorozawahigashi.html'},
 {id:'park_shimotomi_west',kind:'park',name:'西公園',center:[1981.96,-905.45],faces:[1973.39,-889.26],yaw:.41,width:24,depth:22,source:parkURL+'tomiokachikukoen.html'},
];

export function onSite(s,u,v){
 const c=Math.cos(s.yaw),n=Math.sin(s.yaw);
 return [s.center[0]+u*c-v*n,s.center[1]+u*n+v*c];
}
export function placeOutline(s,pad=0){
 const w=s.width/2+pad,d=s.depth/2+pad;
 return [[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>onSite(s,u,v));
}
export function siteBounds(s,pad=0) {
 const ring=placeOutline(s,pad);
 return {minX:Math.min(...ring.map(p=>p[0])),maxX:Math.max(...ring.map(p=>p[0])),
 minZ:Math.min(...ring.map(p=>p[1])),maxZ:Math.max(...ring.map(p=>p[1]))};
}
export const PLACE_LANDMARKS=ROADSIDE_PLACES.map(s=>({id:s.id,status:'custom',footprint:siteBounds(s)}));
export function inPlacePlantingClearance(x,z,pad=3) {
 return ROADSIDE_PLACES.some(s=>{
  const c=Math.cos(s.yaw),n=Math.sin(s.yaw),dx=x-s.center[0],dz=z-s.center[1];
  return Math.abs(c*dx+n*dz)<s.width*.5+pad && Math.abs(-n*dx+c*dz)<s.depth*.5+pad;
 });
}

const pumpLocs=s=>[-.28,.28].map(f=>f*s.width);
export function roadsidePlaceColliders() {
 return ROADSIDE_PLACES.filter(s=>s.kind==='fuel').flatMap(s=>pumpLocs(s).map((u,i)=>{
  const [x,z]=onSite(s,u,0);
  return {id:s.id+'_pump_'+i,kind:'solid',minX:x-.7,maxX:x+.7,minZ:z-.62,maxZ:z+.62};
 }));
}
const palette={fuel:['#d8d4cc','#851e2d','#f5a531'],park:['#68844c','#c6b595','#6f8766']};

// Single small batch per visible site. Uprights carry actual 3D silhouettes rather
// than flat props; parking, trees and surrounding roads are kept as distinct layers.
export function buildRoadsidePlace(T,s,ground) {
 const chunks=[];
 const c=new T.Color(),q=new T.Quaternion();
 const up=new T.Vector3(0,1,0),A=new T.Vector3(),B=new T.Vector3(),dir=new T.Vector3();
 function part(geo,color,position,rotation=null,variation=0){
  let g=geo.index?geo.toNonIndexed():geo;if(g!==geo)geo.dispose();
  if(rotation)g.applyQuaternion(rotation);g.translate(...position);
  c.set(color);
  const P=g.attributes.position,N=g.attributes.normal;
  chunks.push([P.array.slice(),N.array.slice(),[c.r,c.g,c.b],variation]);
  g.dispose();
 }
 function pos(u,v,y){const [x,z]=onSite(s,u,v);return [x,ground(x,z)+y,z];}
 function box(u,v,y,w,h,d,color,absolute=false){
  const p=pos(u,v,y);if(absolute)p[1]=y;
  q.setFromAxisAngle(up,-s.yaw);
  part(new T.BoxGeometry(w,h,d),color,p,q);
 }
 function bar(a,b,r,color){
  A.fromArray(pos(...a));B.fromArray(pos(...b));dir.subVectors(B,A);
  const len=dir.length(); if(len<.01)return;
  q.setFromUnitVectors(up,dir.normalize());
  part(new T.CylinderGeometry(r,r,len,7,1),color,A.add(B).multiplyScalar(.5).toArray(),q);
 }
 function surface(u0,u1,v0,v1,color,lift,variation=0){
  const data=[];
  const cols=Math.ceil((u1-u0)/1.5),rows=Math.ceil((v1-v0)/1.5);
  for(let r=0;r<rows;r++)for(let i=0;i<cols;i++){
   const a=u0+(u1-u0)*i/cols,b=u0+(u1-u0)*(i+1)/cols;
   const p=v0+(v1-v0)*r/rows,z=v0+(v1-v0)*(r+1)/rows;
   for(const uv of [[a,p],[a,z],[b,z],[a,p],[b,z],[b,p]])data.push(...pos(...uv,lift));
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(data,3));
  g.computeVertexNormals();part(g,color,[0,0,0],null,variation);
 }
 const w=s.width/2,d=s.depth/2,p=palette[s.kind];
 if(s.kind==='fuel'){
  surface(-w,w,-d,d,'#777874',.10);
  const y=ground(...s.center)+4.55;
  box(0,0,y,s.width,.46,s.depth*.78,p[0],true);
  box(0,0,y+.29,s.width+.14,.28,s.depth*.8,p[1],true);
  box(0,0,y+.12,s.width+.16,.075,s.depth*.82,p[2],true);
  for(const u of pumpLocs(s)){
   const base=ground(...onSite(s,u,0));
   box(u,0,base+(y-base)/2,.34,y-base,.38,'#d4d3cb',true);
   box(u,0,.16,2.18,.17,1.62,'#b6b3a4');
   box(u,0,.88,1.11,1.47,.68,'#d8d5cb');
   box(u,0,1.52,1.14,.18,.72,p[1]);
   for(const sign of [-1,1]){
    box(u,sign*.348,1.18,.64,.29,.035,'#24333b');
    box(u+.05,sign*.37,1.2,.27,.10,.018,'#9dd7bd');
    bar([u+.43,sign*.367,1.12],[u+.59,sign*.36,.55],.031,'#303437');
    surface(u-2.2,u-2.11,sign<0?-d+.32:1.1,sign<0?-1.1:d-.32,'#e9daba',.125);
   }
   for(const side of [-1,1])box(u,side*.95,.29,.12,.42,.12,'#e7b54a');
  }
  box(0,.04,y-.27,3,.034,.26,'#fff5d8',true);
 }else{
  surface(-w,w,-d,d,p[0],.085,.16);
  surface(-w+1,w-1,-1.4,1.4,p[1],.103);
  surface(-.9,.9,-d+1,d-1,p[1],.105);
  for(const v of [-d*.56,d*.55]){
   box(-w*.48,v,.48,2.1,.16,.46,'#8b6850');
   box(-w*.48,v-.17,.85,2.1,.41,.11,'#916f58');
   for(const u of [-w*.48-.77,-w*.48+.77])box(u,v,.24,.12,.43,.36,'#434743');
  }
  // A small swing frame and a real sloped slide, away from the street.
  const u=w*.44,v=d*.50;
  surface(u-3,u+3,v-2.9,v+2.35,'#bdaf86',.111);
  for(const a of [-2.1,2.1])for(const b of [-1.1,1.1])bar([u+a,v+b,.13],[u+a,v,2.63],.055,'#397d90');
  bar([u-2.1,v,2.61],[u+2.1,v,2.61],.059,'#ebbf54');
  for(const se of [-.94,.94]){
   for(const dx of [-.22,.22])bar([u+se+dx,v,2.61],[u+se+dx,v,.62],.017,'#626d6e');
   box(u+se,v,.61,.55,.09,.25,'#884a3b');
  }
  for(const a of [-.42,.42]){
   const b=-d*.42;bar([u+a,b-1.28,.18],[u+a,b,1.73],.048,'#4c7a85');
   bar([u+a,b,1.73],[u+a,b+2.05,.16],.055,'#b78221');
  }
  bar([u,-d*.42,1.69],[u,-d*.42+2.05,.13],.31,'#deb854');
  for(const v of [-d+1.5,d-1.5])for(const f of [-.84,.82]){
   const u=w*f;
   bar([u,v,.1],[u,v,2.75],.135,'#6b593f');
   const [px,py,pz]=pos(u,v,3.23);
   part(new T.IcosahedronGeometry(1,1).scale(1.56,1.17,1.36),'#547945',[px,py,pz]);
   part(new T.IcosahedronGeometry(1,1).scale(1.27,1.05,1.28),'#68884b',[px+.43,py+.55,pz-.37]);
  }
  for(const v of [-d+.32,d-.32]){
   for(const interval of [[-w+.5,-1.95],[1.95,w-.5]]){
    const [a,b]=interval;
    bar([a,v,.37],[b,v,.37],.032,'#576d62');
    bar([a,v,.76],[b,v,.76],.038,'#576d62');
    for(let x=a;x<=b+.05;x+=2.15)box(x,v,.46,.09,.79,.09,'#576d62');
   }
  }
 }
 const result=new T.BufferGeometry(), ps=[],ns=[],colors=[];
 for(const [pos,norm,rgb,variation] of chunks)for(let i=0;i<pos.length;i+=3){
  ps.push(pos[i],pos[i+1],pos[i+2]);ns.push(norm[i],norm[i+1],norm[i+2]);const x=pos[i],z=pos[i+2];
  const tint=1+variation*(.6*Math.sin(x*.34+z*.17)+.4*Math.sin(x*.7-z*.61));
  colors.push(rgb[0]*tint,rgb[1]*tint,rgb[2]*tint);
 }
 for(const [key,value] of [['position',ps],['normal',ns],['color',colors]])
  result.setAttribute(key,new T.Float32BufferAttribute(value,3));
 result.computeBoundingSphere();
 const mesh=new T.Mesh(result,new T.MeshStandardMaterial({vertexColors:true,roughness:.90}));
 mesh.name='roadside_place_'+s.id;
 return mesh;
}
