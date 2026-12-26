// ギルド中二階の受付カウンター越しに吊るす、公開WANTEDの大判掲示。
// The guild posts exactly the notice it already shows on its board: masked
// portrait, alias and danger rank. The public poster is filtered by
// publicPoster() and verifyPoster(); if anything leaks, nothing is drawn at all.
// Geometry/materials only: no DOM window, no bounty state, no new controls.
import * as T from './vendor/three.module.min.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
import {MASKED_POSTER,publicPoster,verifyPoster} from '../04_encounters/wanted-poster.js';
import {wantedPosterSvg} from '../05_art/wanted-poster-art.js';

// Hung on the garage side of the mezzanine reception rail, facing the counter and
// the town entry (player start 3.5, 6.42, -14.1, yaw 2.85). The trimmed format keeps the type clear of the vault at eye level.
export const BILL=Object.freeze({x:1.4,y:5.48,z:-7.3,width:3.55,height:5.02});

const PAPER='#d8d0b8';
const clock=(seed)=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);

// Large-format typography using the same verified public notice as the guild board.
export function guildWantedBillPlan(){
 const poster=publicPoster(MASKED_POSTER);
 const errors=verifyPoster(poster);
 if(errors.length)return null;
 return Object.freeze({poster,svg:wantedPosterSvg(poster,{wallBill:true})});
}

// Worn paper: age it in the canvas the SVG is printed onto, never by touching the
// shared poster art. Stains and creases stay faint so alias/rank keep contrast.
function weather(ctx,w,h){
 const next=clock(1717);
 ctx.save();
 for(let i=0;i<140;i++){
  const x=next()*w,y=next()*h,r=1+next()*2.6;
  ctx.fillStyle=`rgba(58,44,28,${(.03+next()*.07).toFixed(3)})`;
  ctx.fillRect(x,y,r,r*(.5+next()));
 }
 for(const [fx,fy,fr] of [[.12,.14,.20],[.88,.10,.16],[.18,.86,.15],[.84,.78,.18],[.5,.03,.12]]){
  const g=ctx.createRadialGradient(fx*w,fy*h,fr*w*.12,fx*w,fy*h,fr*w);
  g.addColorStop(0,'rgba(116,92,56,.13)');g.addColorStop(1,'rgba(116,92,56,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 }
 for(const fx of [.335,.715]){
  ctx.beginPath();ctx.moveTo(fx*w,0);
  for(let y=0;y<=h;y+=h/16)ctx.lineTo(fx*w+Math.sin(y/h*7+fx*9)*w*.0035,y);
  ctx.strokeStyle='rgba(64,50,30,.10)';ctx.lineWidth=2.2;ctx.stroke();
 }
 ctx.beginPath();ctx.moveTo(0,h*.54);
 for(let x=0;x<=w;x+=w/18)ctx.lineTo(x,h*.54+Math.sin(x/w*8)*h*.0026);
 ctx.strokeStyle='rgba(64,50,30,.09)';ctx.lineWidth=1.8;ctx.stroke();
 // Soot at the edges where years of hands and work light have reached.
 for(const [gx,gy] of [[0,0],[w,0],[0,h],[w,h]]){
  const g=ctx.createRadialGradient(gx,gy,0,gx,gy,Math.max(w,h)*.52);
  g.addColorStop(0,'rgba(38,30,20,.30)');g.addColorStop(1,'rgba(38,30,20,0)');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 }
 ctx.restore();
}

const UP=new T.Vector3(0,1,0);
function tubeGeo(a,b,r){
 const A=new T.Vector3(...a),B=new T.Vector3(...b),dir=new T.Vector3().subVectors(B,A),len=dir.length();
 const geo=new T.CylinderGeometry(r,r,len,7,1);
 const m=new T.Matrix4().compose(A.clone().addScaledVector(dir,.5),
   new T.Quaternion().setFromUnitVectors(UP,dir.normalize()),new T.Vector3(1,1,1));
 return geo.applyMatrix4(m);
}

function tint(geo,hex){
 const n=geo.attributes.position.count,colors=new Float32Array(n*3),c=new T.Color(hex);
 for(let i=0;i<n;i++)c.toArray(colors,i*3);
 geo.setAttribute('color',new T.BufferAttribute(colors,3));
 return geo;
}

// Returns null when the poster data is rejected or there is no DOM to print onto.
// The frame, chains and lamp shade are merged into one vertex-coloured mesh, so the
// guild room gains 2 extra draw calls plus one warm PointLight, not a dozen props.
export function makeGuildWantedBill(scene){
 const plan=guildWantedBillPlan();
 if(!plan||typeof document==='undefined')return null;
 const {width:w,height:h}=BILL;
 const group=new T.Group();group.name='Guild wanted bill • masked A';
 const owned={geos:[],mats:[],textures:[]};

 // Print the shared SVG onto an aged sheet; the paper shows through until the
 // (local, data-URI) image decodes, so there is no blank hole in the first frame.
 const cv=document.createElement('canvas');cv.width=840;cv.height=1188;
 const ctx=cv.getContext('2d');ctx.fillStyle=PAPER;ctx.fillRect(0,0,840,1188);
 const texture=new T.CanvasTexture(cv);texture.colorSpace=T.SRGBColorSpace;owned.textures.push(texture);
 const img=new Image();
 img.onload=()=>{
  try{ctx.drawImage(img,0,0,840,1188);weather(ctx,840,1188);texture.needsUpdate=true;}
  catch(err){console.warn('guild wanted bill: print failed',err);}
 };
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(plan.svg);

 const paperGeo=new T.PlaneGeometry(w,h);owned.geos.push(paperGeo);
 const paperMat=new T.MeshLambertMaterial({map:texture,emissive:0x2b2418});owned.mats.push(paperMat);
 const paper=new T.Mesh(paperGeo,paperMat);paper.position.set(BILL.x,BILL.y,BILL.z);
 paper.rotation.y=Math.PI;group.add(paper);

 // Frame, pins, chains and lamp hardware as one merged, vertex-coloured mesh.
 const parts=[];
 parts.push(tint(new T.BoxGeometry(w+.10,h+.10,.05).translate(BILL.x,BILL.y,BILL.z+.033),0x242822));
 const edge=(gw,gh,x,y)=>parts.push(tint(new T.BoxGeometry(gw,gh,.075).translate(x,y,BILL.z-.038),0x6b5339));
 edge(w+.2,.085,BILL.x,BILL.y+h/2+.04);
 edge(w+.2,.085,BILL.x,BILL.y-h/2-.04);
 edge(.085,h,BILL.x-w/2-.04,BILL.y);
 edge(.085,h,BILL.x+w/2+.04,BILL.y);
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const pin=new T.CylinderGeometry(.05,.05,.14,8).rotateX(Math.PI/2);
  parts.push(tint(pin.translate(BILL.x+sx*(w/2+.04),BILL.y+sy*(h/2+.04),BILL.z-.08),0xb0905a));
 }
 const top=BILL.y+h/2,lampX=BILL.x,lampY=top+.30,lampZ=BILL.z-.72;
 for(const sx of [-1,1]){
  const x=BILL.x+sx*(w/2-.25);
  parts.push(tint(tubeGeo([x,top+.02,BILL.z-.02],[x,top+.42,BILL.z-.06],.022),0x4d4a3c));
 }
 parts.push(tint(tubeGeo([lampX,lampY+.42,lampZ],[lampX,lampY,lampZ],.02),0x4d4a3c));
 parts.push(tint(new T.CylinderGeometry(.30,.46,.30,12,1,true).translate(lampX,lampY,lampZ),0x3c4038));
 const frameGeos=parts;
 const frameGeo=mergeGeometries(frameGeos,false);frameGeos.forEach(g=>g.dispose());
 owned.geos.push(frameGeo);
 const frameMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});owned.mats.push(frameMat);
 group.add(new T.Mesh(frameGeo,frameMat));

 const bulbGeo=new T.SphereGeometry(.16,10,8);owned.geos.push(bulbGeo);
 const bulbMat=new T.MeshBasicMaterial({color:0xffd79c});owned.mats.push(bulbMat);
 const bulb=new T.Mesh(bulbGeo,bulbMat);bulb.position.set(lampX,lampY-.13,lampZ);group.add(bulb);

 const light=new T.PointLight(0xffdfc0,18,16,1.6);
 light.position.set(lampX,lampY-.22,BILL.z-.95);group.add(light);

 scene.add(group);
 return {
  group,plan,texture,
  get points(){return {alias:plan.poster.alias,rank:plan.poster.dangerRank,size:[w,h]};},
  dispose(){
   img.onload=null;
   scene.remove(group);
   for(const g of owned.geos)g.dispose?.();
   for(const m of owned.mats)m.dispose?.();
   for(const t of owned.textures)t.dispose?.();
   group.clear();
  }
 };
}
