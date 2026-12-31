import { ROADSIDE_RETAIL } from './roadside-places.js?v=67';

// Actual business locations; storefront art, floor count (outer sites) and door positions are approximations.
// The detailed town keeps its existing building outlines and physics IDs.
const family = 'https://store.family.co.jp/detail/';
export const SHOPS = [
  { id:'matsubacho', name:'ファミリーマート 所沢松葉町店', lot:1027, duplicateLot:652, center:[29.58,-218.23], faces:[18,-205], style:0, source:family+'21223' },
  { id:'shin_tokorozawa_east', name:'ファミリーマート 新所沢駅東口店', lot:831, center:[-210.87,-404.98], faces:[-222,-403], style:0, source:family+'58665' },
  { id:'shinmachi', ground:[-1.21,-2.49,false], name:'ファミリーマート 所沢新町店', center:[997.26,-696.01], faces:[998,-689], style:0, source:family+'23213',
    points:[[1003.34,-700.13],[987.81,-693.87],[983.87,-703.57],[1000.11,-710.02],[1001.27,-707.1],[1000.68,-706.91]] },
  { id:'keyaki', ground:[6.96,5.7,false], name:'ファミリーマート 所沢けやき通り店', center:[-688.33,-927.8], faces:[-704,-925], style:0, source:family+'57796',
    points:[[-670.73,-933.71],[-675.17,-926.18],[-692.94,-936.49],[-688.49,-944.02]] },
  { id:'neopolis', ground:[-2.46,-3.64,false], name:'ファミリーマート 所沢ネオポリス店', center:[1653.81,-880.86], faces:[1633,-875], style:0, source:family+'26076',
    points:[[1655.29,-870.19],[1644.82,-869.09],[1643.16,-884.86],[1653.63,-885.96]] },
  { id:'shimotomi_bypass', ground:[-13.35,-14.53,false], name:'ファミリーマート バイパス北所沢店', center:[2964.56,72.55], faces:[2987,87], style:0, source:family+'57939',
    points:[[2974.02,80.78],[2966.25,85.61],[2954.45,67.13],[2962.32,62.16]] },
  { id:'kitano', ground:[24.81,23.63,false], name:'ファミリーマート 所沢北野天神通り店', center:[-2904.98,-2872.47], faces:[-2880,-2870], style:0, source:family+'59527',
    points:[[-2893.49,-2871.92],[-2894.06,-2861.15],[-2909.73,-2861.94],[-2909.16,-2872.71]] },
  { id:'shimotomi_north', ground:[-13.7,-15.16,true], name:'ローソン 所沢下富北店', center:[2456.37,761.51], faces:[2470,762], style:1, source:'https://www.areamarker.com/lawson/info/139608',
    points:[[2464.29,763.62],[2451.71,777.12],[2448.89,774.61],[2447.7,775.96],[2444.32,772.78],[2445.52,771.44],[2442.55,768.71],[2455.12,755.09]] },
];

export const INNER_SHOPS = new Map(SHOPS.filter(s=>s.lot!=null).map(s=>[s.lot,s]));
export const SHOP_DUPLICATE_LOTS = new Set(SHOPS.flatMap(s=>s.duplicateLot==null?[]:[s.duplicateLot]));
export const OUTER_SHOPS = SHOPS.filter(s=>s.points).concat(ROADSIDE_RETAIL);
// Avoid a second, fictional house on top of the real store, without suppressing unrelated neighbors.
export const SHOP_LANDMARKS = OUTER_SHOPS.map(s=>({
  id:s.id, status:'custom', footprint:{
    minX:Math.min(...s.points.map(p=>p[0])), maxX:Math.max(...s.points.map(p=>p[0])),
    minZ:Math.min(...s.points.map(p=>p[1])), maxZ:Math.max(...s.points.map(p=>p[1])),
  },
}));

// The builder normalizes the ring to clockwise. Choose a wide outward-facing wall.
export function shopFrontage(points, [roadX,roadZ]) {
  let best=-1, score=0;
  for(let i=0;i<points.length;i++){
    const [x,z]=points[i], [u,v]=points[(i+1)%points.length];
    const dx=u-x, dz=v-z, len=Math.hypot(dx,dz);
    if(len<4)continue;
    const rx=roadX-(x+u)/2, rz=roadZ-(z+v)/2;
    const rank=(-dz*rx+dx*rz)/Math.max(1,Math.hypot(rx,rz));
    if(rank>score){score=rank;best=i;}
  }
  return best;
}

// Shared atlas, no extra asset downloads, lights, or store interiors to simulate.
export function createShopAtlas(THREE, registry) {
  const c=document.createElement('canvas'); c.width=512; c.height=1024;
  const ctx=c.getContext('2d');
  const fill=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  fill(0,0,512,1024,'#d9d4c9');
  const bands=[['#41994d','#187abe','#18648c','#f6f4e9','FamilyMart'],['#2267ab','#187abd','#194d82','#edf2f6','LAWSON'],['#9d3440','#584540','#9d2634','#eee5d2','YAOKO'],['#bd2f42','#9f2235','#a7192c','#f6eae0','サンドラッグ'],['#a72e41','#efb641','#98233c','#fbefdd','ドラッグストア セキ']];
  for(let k=0;k<bands.length;k++){
    const [top,line,ink,bg,label]=bands[k];
    const y=k*192;
    fill(0,y,512,192,'#e3ddd1');
    fill(0,y+6,512,8,'#b7b1a8');
    fill(0,y+14,512,7,top);
    fill(0,y+21,512,34,bg);
    fill(0,y+55,512,7,line);
    fill(0,y+62,512,9,'#514f4f');
    ctx.font='bold 24px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillStyle=ink;
    ctx.fillText(label,256,y+39);
    for(let w=0;w<8;w++){
      const x=16+w*60;
      const g=ctx.createLinearGradient(0,y+75,0,y+176);
      g.addColorStop(0,'#7a8987');g.addColorStop(.17,'#e2d9b7');
      g.addColorStop(.54,'#a0a89d');g.addColorStop(1,'#474d4f');
      fill(x,y+76,58,97,g);
      for(let r=0;r<2;r++){
        const sy=y+111+r*22;
        if(w===3||w===4)continue;
        fill(x+5,sy+13,47,2,'#505c5c');
        for(let p=0;p<9;p++)fill(x+6+p*5,sy+3+(p%3),3,10-(p%3),['#e2dac4','#b55c49','#f1eee1','#a2ae79','#d1a270'][(p+3*w+r)%5]);
      }
      fill(x-1,y+74,3,101,'#515e60');
      if(w===3||w===4)fill(x+(w===3?49:6),y+125,2,13,'#ebede5');
    }
    fill(13,y+93,486,2,'#f4eed4'); fill(13,y+172,486,3,'#3c4448');
    fill(0,y+181,512,11,'#a49e93');
  }
  fill(0,962,512,62,'#dfd9ce');
  fill(0,969,512,2,'#c5c0b5');
  fill(0,1007,512,13,'#a49e93');
  const tex=new THREE.CanvasTexture(c);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=4;
  registry.push(tex);
  return tex;
}

export function shopWallUV(style, front) {
  const [top,bottom]=front?[style*192+2,style*192+190]:[963,1020];
  return [2/512,1-bottom/1024,510/512,1-top/1024];
}

// A short apron, not the full surveyed parcel. Never extend it into a street.
export function shopApron(shop) {
  const points=[...shop.points];
  const area=points.reduce((a,[x,z],i)=>{
    const [u,v]=points[(i+1)%points.length];return a+x*v-u*z;
  },0);
  if(area>0)points.reverse();
  const front=shopFrontage(points,shop.faces);
  if(front<0)return null;
  const [x,z]=points[front],[u,v]=points[(front+1)%points.length];
  const l=Math.hypot(u-x,v-z), dx=(u-x)/l,dz=(v-z)/l;
  const depth=shop.depth??(shop.id==='shinmachi'||shop.id==='shimotomi_north'?3.2:7.2);
  return {width:l,depth,point:(along,out)=>[x+dx*along-dz*out,z+dz*along+dx*out]};
}
const APRONS=OUTER_SHOPS.map(s=>{
  const a=shopApron(s);
  return [...s.points,...(a?[a.point(0,a.depth),a.point(a.width,a.depth)]:[])];
}).map(points=>[
  Math.min(...points.map(p=>p[0])), Math.max(...points.map(p=>p[0])),
  Math.min(...points.map(p=>p[1])), Math.max(...points.map(p=>p[1])),
]);
export function inShopPlantingClearance(x,z,pad=3.5) {
  return APRONS.some(([a,b,c,d])=>x>=a-pad&&x<=b+pad&&z>=c-pad&&z<=d+pad);
}

export function createShopPaving(THREE, shop, ground) {
  const a=shopApron(shop);
  const vertices=[],colors=[];
  function slab(l,r,f,b,color,offset){
    for(let row=0;row<Math.ceil(b-f);row++){
      const near=f+row, far=Math.min(near+1,b);
      for(let col=0;col<Math.ceil(r-l);col++){
        const left=l+col, right=Math.min(left+1,r);
        for(const [u,v] of [[left,near],[left,far],[right,far],[left,near],[right,far],[right,near]]) {
          const [x,z]=a.point(u,v);
          vertices.push(x,ground(x,z)+offset,z);
          colors.push(color.r,color.g,color.b);
        }
      }
    }
  }
  slab(.1,a.width-.1,.06,1.35,new THREE.Color('#a19b92'),.075);
  slab(.1,a.width-.1,1.35,a.depth,new THREE.Color('#57585a'),.071);
  if(a.depth>5){
    const paint=new THREE.Color('#d8d5c7');
    for(let u=1.15;u<a.width-1;u+=2.62)slab(u,u+.095,1.65,a.depth-1.1,paint,.088);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.computeVertexNormals();geo.computeBoundingSphere();
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.94});
  const mesh=new THREE.Mesh(geo,mat);
  mesh.name='shop_paving_'+shop.id;
  return mesh;
}