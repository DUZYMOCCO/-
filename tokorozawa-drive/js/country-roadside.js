import * as T from '../vendor/r188/three.module.min.js';
import { batch } from './rural-art.js?v=67';
import { tuft } from './rural-flora.js?v=67';
import { foliageCards } from './rural-shared-geometry.js?v=67';
import { SITE, world, centre, randomStream } from './rural-site.js?v=67';
import { buildVegetationRoadMask } from './rural-clearance.js?v=67';

export const COUNTRY_ROADSIDE_ENABLED = new URLSearchParams(globalThis.location?.search).get("countryRoadside") !== "off";

const LOOKS = {
  produce: { text:'野菜直売', sub:'朝採れ・地元野菜', trim:'#527d43', wall:'#d9c9ac', roof:'#4e5550', w:9.4,d:6.3,h:3.1, rise:1.05 },
  cafe: { text:'茶房', sub:'SAYAMA TEA', trim:'#985b43', wall:'#ddd0ab', roof:'#594039', w:8.3,d:7.5,h:3.3,rise:1.28 },
  workshop: { text:'自転車店', sub:'販売・空気入れ', trim:'#41677b', wall:'#bebfb3', roof:'#485b65', w:10.3,d:7.9,h:3.55,rise:.38 },
};
// Scenery, not surveyed businesses. Reuse the same kit for future corridors.
export const COUNTRY_STOREFRONTS = [
  ['produce',174,-12],['cafe',193,12], ['workshop',243,-14],
  ['produce',258,-14.5],['cafe',284,12],['workshop',319,-15],
].map(([kind,s,t],i)=>({id:'shimotomi_shop_'+i,kind,s,t,...world(s,t),...LOOKS[kind]}));

export const COUNTRY_VERGE = { first:158, last:332, center:world(245,0) };

const footprint=(p,extra=0)=> {
  const side=Math.sign(p.t);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([s,t])=>world(
    p.s+s*(p.w/2+extra),p.t+t*(p.d/2+extra)+side*.1));
};
export function countryShopColliders() {
  return COUNTRY_STOREFRONTS.map(p=>{
    const points=footprint(p);
    return {id:p.id,kind:'solid',
      minX:Math.min(...points.map(a=>a.x)),maxX:Math.max(...points.map(a=>a.x)),
      minZ:Math.min(...points.map(a=>a.z)),maxZ:Math.max(...points.map(a=>a.z))};
  });
}
export function inCountryShopClearance(x,z,pad=0){
  if(!COUNTRY_ROADSIDE_ENABLED)return false;
  const a=x-SITE.x,b=z-SITE.z;
  const s=a*Math.sin(SITE.yaw)+b*Math.cos(SITE.yaw);
  if(s<157-pad||s>328+pad)return false;
  const t=-a*Math.cos(SITE.yaw)+b*Math.sin(SITE.yaw);
  return COUNTRY_STOREFRONTS.some(p=>Math.abs(s-p.s)<p.w/2+pad+3 && Math.abs(t-p.t)<p.d/2+pad+4);
}
export function countryRoadMask(roads) {
  const {x,z}=COUNTRY_VERGE.center;
  return buildVegetationRoadMask(roads,{minX:x-125,maxX:x+125,minZ:z-125,maxZ:z+125});
}
function signAtlas() {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d');
  Object.values(LOOKS).forEach((p,i)=>{
    const y=i*64;
    ctx.fillStyle=p.trim;ctx.fillRect(0,y,512,64);
    ctx.strokeStyle='#f5e5c6';ctx.lineWidth=1.5;ctx.strokeRect(8,y+5,496,54);
    ctx.textBaseline='middle';ctx.fillStyle='#fff1cf';
    ctx.font='bold 36px "Yu Gothic", sans-serif';ctx.fillText(p.text,35,y+33);
    ctx.font='bold 22px "Yu Gothic", sans-serif';ctx.fillText(p.sub,240,y+33);
  });
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=2;return map;
}

export function buildCountryRoadside(scene,ground,roads,riceMap) {
  const root=new T.Group();root.name='shimotomi_country_roadside';
  const faces=batch(), signs=batch(), grass=foliageCards(), boxes=[], lamps=[];
  const mask=countryRoadMask(roads);
  const v0=COUNTRY_VERGE.first,v1=COUNTRY_VERGE.last;
  const pos=(s,t)=>{const p=world(s,t);return [p.x,ground(p.x,p.z),p.z]};
  const at=(s,t,y)=>{const {x,z}=world(s,t);return [x,y,z]};
  const rng=randomStream(58129);
  for(const side of [-1,1])for(let s=v0;s<v1;s++){
    const patch=Math.sin(s*.145+side*1.7)+Math.sin(s*.46)*.64;
    const open=(u,v)=>{
      const p=world(u,v);
      return !mask(p.x,p.z,.27);
    };
    const edge=s=>centre(s)+side*3.18, outer=s=>centre(s)+side*4.55;
    if(open(s,edge(s))&&open(s+1,edge(s+1))&&open(s+.5,edge(s+.5))){
      const lay=(s,t)=>{const p=pos(s,t);p[1]+=.075;return p};
      faces.quad(lay(s,edge(s)),lay(s+1,edge(s+1)),lay(s+1,outer(s+1)),lay(s,outer(s)),'#6f862f',.88,1.02);
    }
    for(let i=0;i<7;i++){
      const u=s+rng(),t=centre(u)+side*(3.2+rng()*1.11);
      const type=patch>.21&&i%2===0?(patch>1.05?4:5+i%3):(2+i%2);
      const angle=i%2===0?.5+rng():-.74;
      const height=(type>=4?.44:.23)+rng()*.27,width=.56+rng()*.41,light=.78+rng()*.32;
      if(!open(u,t))continue;
      const [x,y,z]=pos(u,t);
      tuft(grass,x,y+.071,z,height,width,type,angle,light);
    }
  }
  for(const p of COUNTRY_STOREFRONTS){
    const {s,t,w,d,h,rise}=p, side=Math.sign(t), front=t-side*d/2;
    const rim=[[-1,-1],[1,-1],[1,1],[-1,1]];
    const heights=rim.map(([a,b])=>pos(s+a*w/2,t+b*d/2)[1]);
    const y=Math.max(...heights)+.045;
    const box=(u,v,y0,w,h,d,color)=>boxes.push([u,v,y0,w,h,d,color]);
    const pad=(u,v,r,q,col)=>{
      const pv=(a,b)=>{const pp=pos(a,b);pp[1]+=.07;return pp};
      for(let a=u;a<r;a+=2)for(let b=v;b<q;b+=2){
        faces.quad(pv(a,b),pv(Math.min(a+2,r),b),pv(Math.min(a+2,r),Math.min(b+2,q)),pv(a,Math.min(b+2,q)),col,.98);
      }
    };
    const extra=1.55, near=front-side*3.7, far=t+side*(d/2+.7);
    pad(s-w/2-extra,Math.min(near,far),s+w/2+extra,Math.max(near,far),'#696b60');
    const low=Math.min(...heights)-.28;
    box(s,t,(y+low)/2,w,y-low,d,'#898477');
    box(s,t,y+h/2,w,h,d,p.wall);
    const top=y+h, e=d/2+.45, a=s-w/2-.53,b=s+w/2+.53;
    const roof=(u,v,h)=>at(u,t+v,h);
    faces.quad(roof(a,-e,top),roof(b,-e,top),roof(b,0,top+rise),roof(a,0,top+rise),p.roof,.95,1.05);
    faces.quad(roof(a,0,top+rise),roof(b,0,top+rise),roof(b,e,top),roof(a,e,top),p.roof,1.08,.90);
    for(const a of [s-w/2,s+w/2]){
      const j=[roof(a,-d/2,top),roof(a,0,top+rise),roof(a,d/2,top)].map(v=>faces.pt(v,p.wall,.93));
      faces.face(j[0],j[1],j[2],j[2]);
    }
    for(const q of [-1,1]){
      box(s,t+q*e,top-.05,w+1.09,.14,.15,'#494942');
      // Shallow roof seams give the ridge a readable scale without a new texture.
      for(let u=a+.42;u<b-.2;u+=.49){
        faces.quad(roof(u,0,top+rise+.02),roof(u+.035,0,top+rise+.02),
          roof(u+.035,q*e,top+.02),roof(u,q*e,top+.02),p.roof,.78,.74);
      }
    }
    // Side walls are prominent on approach, before the window frontage is exposed.
    for(const sign of [-1,1]){
      const end=s+sign*w/2;
      box(end+sign*.032,t,y+.36,.091,.37,d,p.trim);
      box(end+sign*.038,t,y+h-.20,.08,.14,d,'#baad91');
      for(const j of [-1,1]){
        const q=t+j*d*.22;
        box(end+sign*.024,q,y+1.65,.09,1.27,1.49,'#b09c7c');
        box(end+sign*.076,q,y+1.65,.05,1.03,1.30,'#475957');
        box(end+sign*.108,q,y+1.64,.036,1.08,.078,'#a18d6c');
        box(end+sign*.115,q,y+1.05,.28,.11,1.62,'#917d60');
        box(end+sign*.112,q,y+1.89,.04,.21,1.24,'#718479');
      }
      if(p.kind==='workshop')for(let i=1;i<8;i++)
        box(end+sign*.045,t,y+.60+i*.286,.025,.033,d-.12,'#9d9f91');
    }
    const zf=(v)=>front-side*v;
    box(s,zf(.05),y+1.49,w-.54,2.28,.12,'#ded3b3'); // reveal
    box(s,zf(.125),y+1.39,w-1.02,1.8,.07,'#273436');
    const panes=5,u0=s-(w-1.02)/2, span=(w-1.02)/panes;
    for(let n=0;n<panes;n++){
      const u=u0+span*(n+.5);
      box(u,zf(.17),y+1.42,span-.14,1.68,.038,n===2?'#394945':'#3b5556');
      if(n!==2){
        box(u,zf(.195),y+1.92,span-.19,.23,.02,'#77877b');
        box(u,zf(.197),y+.83,span-.17,.32,.02,'#888167');
      } else {
        box(u,zf(.196),y+.67,span-.17,.37,.021,'#675c48');
        box(u+.29,zf(.229),y+1.34,.066,.23,.034,'#dfc791');
      }
      box(u-span*.5,zf(.218),y+1.44,.085,1.78,.069,'#b6a889');
    }
    box(u0+panes*span,zf(.218),y+1.44,.085,1.78,.069,'#b6a889');
    box(s,zf(.222),y+.55,w-1.02,.10,.068,'#a0967e');
    box(s,zf(.228),y+2.34,w-1.02,.13,.074,'#d7c59c');
    const canopy=([u,h,v])=>at(s+u,zf(v),y+h);
    const stripew=(w+.18)/14;
    for(let i=0;i<14;i++){
      const u=-(w+.18)/2+i*stripew;
      const fill=i%2?p.trim:'#e1d6b9';
      faces.quad(...[[u,2.52,1.17],[u+stripew,2.52,1.17],[u+stripew,2.87,.17],[u,2.87,.17]].map(canopy),fill,.80,1.0);
      faces.quad(...[[u,2.41,1.17],[u+stripew,2.41,1.17],[u+stripew,2.52,1.17],[u,2.52,1.17]].map(canopy),fill,.64,.81);
    }
    const idx=Object.keys(LOOKS).indexOf(p.kind);
    const ss=side<0?1:-1, sx=w*.456, sz=zf(.105);
    const signH=.45;
    signs.quad(at(s-ss*sx,sz,top-.11-signH),at(s+ss*sx,sz,top-.11-signH),
      at(s+ss*sx,sz,top-.11),at(s-ss*sx,sz,top-.11),'white',1,1,[.003,1-(idx+1)/4+.004,.997,1-idx/4-.004]);
    for(const sign of [-1,1]){
      box(s+sign*(w/2-.5),zf(1.08),y+1.34,.115,2.69,.12,p.trim);
      box(s+sign*(w/2-.77),zf(.37),y+2.40,.22,.11,.25,'#403b31');
      lamps.push([s+sign*(w/2-.77),zf(.39),y+2.33,.15,.045,.19,'#f9d89b']);
    }
    if(p.kind==='produce')for(let i=0;i<4;i++){
      const u=s-w*.42+i*.63;
      box(u,zf(.70),y+.23,.56,.46,.45,'#986b41');
      box(u,zf(.70),y+.47,.49,.10,.37,['#8a9a3e','#c78947','#bcc273','#a6604b'][i]);
    }
    if(p.kind==='cafe'){
      box(s+w*.28,zf(.68),y+.46,1.53,.12,.38,'#7e563b');
      for(const a of [-.56,.56])box(s+w*.28+a,zf(.68),y+.22,.11,.44,.28,'#494338');
    }
    if(p.kind==='workshop')for(let i=0;i<4;i++)box(s-w*.40+i*.40,zf(.85),y+.30,.12,.60,.26,'#5c6260');
  }
  const atlas=signAtlas();
  const geom=new T.BoxGeometry(1,1,1), chunk=new T.MeshLambertMaterial();
  function instances(list,material){
    const mesh=new T.InstancedMesh(geom,material,list.length);
    const obj=new T.Object3D(),color=new T.Color();
    obj.rotation.y=SITE.yaw-Math.PI*.5;
    list.forEach(([s,t,y,w,h,d,c],i)=>{
      obj.position.fromArray(at(s,t,y));obj.scale.set(w,h,d);obj.updateMatrix();
      mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,color.set(c));
    });
    mesh.computeBoundingSphere();root.add(mesh);return mesh;
  }
  const block=instances(boxes,chunk);block.name='country-shop-shared-boxes';
  const lightMaterial=new T.MeshBasicMaterial({color:'#9c7b52'});
  instances(lamps,lightMaterial);
  const mat=(options={})=>new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false,...options});
  const roof=faces.mesh(mat(),'country-shop-roofs-and-verges');
  const letters=signs.mesh(mat({map:atlas}),'country-shop-signs');
  const plants=grass.mesh(mat({map:riceMap,alphaTest:.39}),'country-roadside-flowers');
  root.add(roof,letters,plants);
  scene.add(root);
  return {
    count:COUNTRY_STOREFRONTS.length,
    update(tod){
      plants.visible=!!riceMap.image;
      plants.material.color.set(tod==='night'?'#546a8e':tod==='evening'?'#c8a881':'white');
      roof.material.color.copy(plants.material.color);
      letters.material.color.set(tod==='night'?'#7687a0':'white');
      lightMaterial.color.set(tod==='night'?'#fff1bc':tod==='evening'?'#e5c288':'#9c7b52');
    },
    dispose(){
      root.removeFromParent();geom.dispose();atlas.dispose();
      for(const mat of [chunk,lightMaterial])mat.dispose();
      for(const o of [roof,letters,plants]){o.geometry.dispose();o.material.dispose()}
      root.clear();
    },
  };
}
