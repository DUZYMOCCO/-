import {churchPoint} from './refuge-site.js';import {outskirtsTerrain,outskirtsSurface,OUTSKIRT_TREES,OUTSKIRT_BLOCKS} from './hearth-outskirts.js';
import {POST} from '../04_encounters/town-watch.js';
import {RELAY} from './linebox.js';
import {SEA_ROUTE_MARKERS} from './sea-routes.js';
// The field is a new survey. +X east, -Z north; no legacy map, save or event data.
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const lerp=(a,b,f)=>a+(b-a)*f;
export function smooth(a,b,x){let f=clamp((x-a)/(b-a));return f*f*(3-2*f)}
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const TAU=2*Math.PI;
export const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
export function rng(seed){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
export const bounds={x0:-485,x1:478,z0:-678,z1:83};
const mark=(id,type,name,x,z,r,trade,good)=>Object.freeze({id,type,name,x,z,r,trade,good});
export const markers=Object.freeze([
  mark('home','town','ロカ',0,0,16,'谷の奥の再生工房。拾った鉄をもう一度、走る形に。','再生鋼'),
  mark('workshop','workshop','ロカ工房',0,0,16,'積み荷を降ろし、次の旅の支度をする。','再生鋼'),
  mark('overlook','overlook','カザキ',0,-95,13,'谷の切れ目から、干上がった海と巨獣を望む。',''),
  mark('salvage','salvage','サビバ',0,-222,14,'傾いた鉄塔の下。橙の布が目印。','鉄片'),
  mark('relay','ruin','クレーン',-32,-246,13,'貨車を引き揚げていたクレーンだけが残る。','旧型車台'),
  mark('timber','town','モク',-335,-314,16,'防風林の内側に建つ製材所。倒木から樹脂を採る。','防水樹脂'),
  mark('tide','town','シオ',325,-315,16,'干潟の風を使い、海水を汲み上げる塩工房。','結晶塩'),
  mark('steam','town','ユゲ',-208,-628,16,'雪原の蒸気井を囲む、古い暖房管の修理町。','耐熱管'),
  mark('tower','ruin','ミズトウ',302,-585,15,'真水を送れなくなった浄水塔。回収屋の印が残る。','ろ過網'),
  mark('giant','giant','移動体',67,-755,0,'遠い地平の外を歩いている。',''),
]);
// One settlement boundary for the HUD location label and the fast-travel
// origin. Only towns own this range; stockyards and ruins keep their own 21 m
// label range and are never fast-travel origins.
export const settlementRange=31;
export function settlementAt(p){
  return markers.find(m=>m.type==='town'&&distance(m,p)<settlementRange)??null;
}
// An unmarked lay-by: don't feed this to seeded scenery, settlement flattening,
// discovery, map pins or delivery. The road-facing apron is the interaction area.
export const fieldGarage=Object.freeze({
  ...mark('fieldGarage','garage','廃ガレージ',-7.15,-166.7,3.35,'',''),
  building:Object.freeze({x:-12.5,z:-168.4,yaw:1.17})
});
export const byId=Object.freeze(Object.fromEntries([...markers,fieldGarage,...SEA_ROUTE_MARKERS].map(m=>[m.id,m])));
export const roads=Object.freeze([
  [[0,22],[0,0],[0,-95],[0,-155],[0,-222],[0,-259],[3,-298],[37,-362],[72,-428],[64,-511],[-35,-571],[-208,-628]],
  [[0,-222],[-32,-246],[-98,-290],[-173,-289],[-257,-326],[-335,-314],[-388,-267]],
  [[-335,-314],[-362,-405],[-325,-465],[-254,-542],[-208,-628]],
  [[0,-222],[80,-281],[154,-296],[231,-359],[289,-358],[325,-315],[414,-312]],
  [[325,-315],[360,-427],[330,-518],[302,-585],[218,-614],[119,-606],[64,-511]],
  [[72,-428],[149,-431],[231,-359]],
  [[-325,-465],[-176,-425],[-80,-461],[72,-428]],
]);
const segments=roads.flatMap(road=>road.slice(1).map(([x2,z2],i)=>{
  const [x,z]=road[i],dx=x2-x,dz=z2-z;
  return {x,z,dx,dz,inverse:1/(dx*dx+dz*dz)};
}));
export function roadDistance(x,z){
  let nearest=Infinity;
  for(let i=0;i<segments.length;i++){
    const p=segments[i],sx=x-p.x,sz=z-p.z,t=clamp((sx*p.dx+sz*p.dz)*p.inverse);
    const dx=sx-p.dx*t,dz=sz-p.dz*t,v=dx*dx+dz*dz;if(v<nearest)nearest=v;
  }
  return Math.sqrt(nearest);
}
// The coastal ford bites into the direct crossing. The U-shaped raised causeway stays dry.
export function inlet(x,z){
  const center=-253+Math.sin((x-42)*.018)*16+Math.sin(x*.042)*4.5;
  const tr=1-smooth(18,49,Math.abs(z-center));
  const salt=smooth(34,92,x)*(1-smooth(353,411,x))*tr;
  const estuary=(1-smooth(65,122,Math.abs(z+238+.1*(x-350))))*smooth(242,391,x);
  const creek=(1-smooth(1.8,5.6,Math.abs(x-11-5*Math.sin(z*.055)-2*Math.cos(z*.2))))*smooth(161,183,-z)*(1-smooth(300,362,-z));
  const dell=(1-smooth(5,22,Math.abs(x-36+8*Math.cos(z*.042))))*smooth(145,201,-z)*(1-smooth(305,365,-z));
  return Math.max(salt,estuary,creek,dell);
}
export function climate(x,z,road=roadDistance(x,z)){
  const pass=smooth(3.6,8,road);
  const snow=smooth(456,566,-z+Math.cos(x*.029)*18+Math.sin(x*.07)*8)*(1-smooth(-28,111,x));
  const forest=(1-smooth(.63,1.06,Math.hypot((x+306)/199,(z+362)/162)+.048*Math.sin(x*.061+z*.074)))*(1-snow*.86);
  const shallow=inlet(x,z)*pass;
  return {snow,forest,shallow,road};
}
export function terrainAt(x,z){
  const c=climate(x,z);
  const outskirts=c.road<4.3?null:outskirtsSurface(x,z);
  const type=c.road<4.3?'road':outskirts??(c.shallow>.42?'shallow':c.snow>.5?'snow':c.forest>.48?'forest':'sand');
  return {...c,type,key:type};
}
export const surfaceAt=(x,z)=>terrainAt(x,z).type;
function hash(x,z){
  let p=Math.imul(x,73856093)^Math.imul(z,19349663)^918325;
  p=Math.imul((p^(p>>>13)),1274126177);return ((p^(p>>>16))>>>0)/4294967295;
}
export function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),s=smooth(0,1,x-i),t=smooth(0,1,z-j);
  return lerp(lerp(hash(i,j),hash(i+1,j),s),lerp(hash(i,j+1),hash(i+1,j+1),s),t);
}
const hills=[
  [-109,-124,55,60,43],[128,-65,65,80,54],[-256,-63,99,100,66],[273,-96,150,75,44],
  [-195,-217,75,44,28],[172,-481,39,53,25],[234,-515,77,61,28],
  [-270,-384,72,52,24],[-103,-533,54,42,26],[-385,-584,90,55,49],
  [397,-568,49,59,32],[475,-426,37,72,27],[-445,-344,57,55,36],
  [-158,-642,33,48,22],[357,-670,68,50,45],
];
const towns=markers.filter(m=>m.type==='town'||m.type==='ruin');
function shape(x,z,c){
  const d=c.road,n=-z,ax=Math.abs(x),out=smooth(4.8,27,d);
  const deep=1-smooth(-14,19,z),west=1-smooth(-408,-154,x);
  // A sheltered, gently rising pocket, a lip, then a descent to the salt basin.
  const apron=1-smooth(72,193,ax);
  const pass=1-smooth(92,181,n);
  const trough=(8.3+7.6*smooth(28,91,n))*pass*apron;
  const side=smooth(9+4*(1-smooth(18,54,n)),40,ax+2*Math.sin(z*.09));
  const throat=side*(1-smooth(73,126,n))*(1-smooth(66,115,ax));
  const backwall=smooth(24,61,z)*(1-smooth(47,106,ax));
  const relief=(throat+backwall)*(.33+.67*noise(.035*x,.044*z));
  const wind=(noise(x*.006,z*.009)-.5)*13+(noise(.023*x,-z*.023)-.5)*4;
  const crag=(noise(x*.079,z*.079)-.53)*1.8+(noise(x*.19,z*.19)-.55)*.64;
  const highlands=(2+22*west)*smooth(373,592,n);
  let bulge=0;
  for(let i=0;i<hills.length;i++){
    const h=hills[i],a=(x-h[0])/h[2],b=(z-h[1])/h[3],v=a*a+b*b;
    if(v<1)bulge+=h[4]*(1-smooth(0,1,v));
  }
  let settlement=1;
  for(let i=0;i<towns.length;i++){const m=towns[i];settlement=Math.min(settlement,smooth(17,44,Math.hypot(m.x-x,m.z-z)))}
  const gentle=(1-smooth(20,44,ax))*(1-smooth(221,264,n));
  const local=(1-.84*gentle)*out*settlement;
  const shelf=deep*west*smooth(360,480,n)*7;
  const ripples=.074*Math.sin(x*.37+.3*z)+.055*Math.sin(z*.72)*Math.cos(x*.45);
  const base=trough+highlands+shelf+bulge*(.05+.95*out)*settlement+relief*31+wind*(.08+.77*local)+crag*(.095+.9*local)+ripples*(.23+.6*out);
  const outskirts=outskirtsTerrain(x,z);
  if(outskirts){const lifted=base+outskirts.add;return lerp(outskirts.weight>0?lerp(lifted,outskirts.height,outskirts.weight):lifted,-.11+Math.sin(z*.12+x*.056)*.028,c.shallow*.97)}
  return lerp(base,-.11+Math.sin(z*.12+x*.056)*.028,c.shallow*.97);
}
function axis(parts){
  const a=[parts[0]];for(let i=1;i<parts.length;i++){const [to,count]=parts[i],start=a[a.length-1];for(let j=1;j<=count;j++)a.push(lerp(start,to,j/count))}
  return Float32Array.from(a);
}
// Axes follow the scout road. Each vertex is sampled once; both travel and rendering
// follow the same triangulation, including the diagonal through a non-planar cell.
export const xs=axis([-755,[-476,22],[-89,92],[-23,27],[0,23],[23,23],[89,27],[476,92],[755,22]]);
export const zs=axis([-938,[-678,22],[-321,88],[-262,25],[-116,94],[32,101],[120,21],[410,17]]);
const nx=xs.length,nz=zs.length;
export const heights=new Float32Array(nx*nz);
export const zones=new Float32Array(4*nx*nz);
for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
  const x=xs[i],z=zs[j],c=climate(x,z),q=j*nx+i;
  heights[q]=shape(x,z,c);zones[4*q]=c.road;zones[4*q+1]=c.shallow;zones[4*q+2]=c.snow;zones[4*q+3]=c.forest;
}
function lower(array,v){
  let a=0,b=array.length-1;
  while(b-a>1){const i=(a+b)>>1;if(array[i]>v)b=i;else a=i}return a;
}
export function heightAt(x,z){
  const i=lower(xs,x),j=lower(zs,z),q=j*nx+i;
  const a=clamp((x-xs[i])/(xs[i+1]-xs[i])),b=clamp((z-zs[j])/(zs[j+1]-zs[j]));
  return a+b<=1?heights[q]*(1-a-b)+heights[q+1]*a+heights[q+nx]*b:
    heights[q+1]*(1-b)+heights[q+nx]*(1-a)+heights[q+nx+1]*(a+b-1);
}
export const obstacles=[];
export const dressing=[];
export const trees=[];
export const stones=[];
export function block(x,z,r,h,tag='rock'){
  const o={x,z,r,h,base:heightAt(x,z),tag};obstacles.push(o);return o;
}
export function prop(name,x,z,yaw=0,s=1,r=0,h=2){
  dressing.push({name,x,z,yaw,s});if(r>0)return block(x,z,r*s,h*s,name);
}
export const structures=[
  // Main yard, two sides of the road; the throat remains visibly open underneath the wires.
  ['repair',-11,-3,1.38,1.04],['shack',11,-10,-1.53,.94],['water',-13,-17,.05,.91],
  ['shack',13,5,-1.65,1.02],['shack',-17,11,1.93,.92],['shack',-9,17,2.82,.76],
  ['wind',12,-23,-.51,.89],['gate',0,-28,0,1],
  ['cable',-8.8,-44,0,1],['cable',-8.4,-65,0,1],['cable',-8.2,-88,0,1],
  ['pile',9,-108,-.45,.86],['truss',-11,-221,.46,.86],
  ['wreck',-17,-247,-.64,1.03],['wreck',-42,-230,1.21,.93],['wreck',-48,-244,.4,.8],
  ['wreck',-11,-267,-.4,.94],['crane',-30,-263,-.35,.97],['wreck',28,-222,-1.36,.78],
  ['wreck',43,-285,-.2,.65],['wreck',-92,-333,.35,1.12],['wreck',83,-351,-1.2,.76],
  ['mill',-348,-326,.24,1],['log',-339,-298,1.34,1],['log',-321,-329,-.7,.8],
  ['shack',-322,-304,-1.92,1.04],['water',-355,-310,.2,1],
  ['salt',309,-321,1.39,1.02],['salt',336,-303,-1.7,.9],['wind',314,-302,.21,1.14],
  ['wind',344,-326,-1,1.03],['rack',321,-342,.3,1.15],['rack',307,-351,.34,.84],
  ['well',-219,-640,.3,1.15],['well',-224,-618,1.5,.83],['steam',-194,-637,-.7,1],
  ['steam',-204,-614,-2.65,.92],['water',-192,-615,.2,.88],
  ['broken',286,-578,.12,1.28],['wreck',322,-578,-.6,1.1],['wreck',292,-563,1.66,.8],
  ['wreck',315,-605,.2,.86],['broken',307,-607,-.1,.82],
];
const radii={repair:5.7,shack:4.85,water:3.25,wind:2.3,cable:.55,pile:2.1,truss:2.9,wreck:4,crane:2.2,mill:5.2,log:3.6,salt:4.7,rack:4,well:3.8,steam:4.6,broken:4.5};
for(const [kind,x,z,yaw,s] of structures){
  if(kind==='gate'){block(-7,z,.7,7.1,'gate');block(7,z,.7,7.1,'gate');continue}
  block(x,z,radii[kind]*s,(kind==='cable'?6:kind==='water'||kind==='wind'||kind==='broken'?11:4.5)*s,kind);
}
// The roadside watch platform is solid; the middle of the town road stays clear.
block(POST.x,POST.z,1.10,2.55,'watch-platform');
export const crushProps=[];
// Index the contact envelope once. A drive through a forest only tests the
// trees beside the tracks, even after hundreds of objects have been crushed.
const propCells=new Map(),cellSize=8;
function indexFootprint(cells,o,r){
  for(let ix=Math.floor((o.x-r)/cellSize);ix<=Math.floor((o.x+r)/cellSize);ix++)
    for(let iz=Math.floor((o.z-r)/cellSize);iz<=Math.floor((o.z+r)/cellSize);iz++){
      const key=ix+':'+iz;
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(o);
    }
}
function crushProp(kind,x,z,yaw,s,r,h,host=null){
  const id=kind+':'+x+':'+z; const o=host||block(x,z,r*s,h*s,kind);
  const p=Object.freeze({id,kind,x,z,yaw,s,r:o.r});
  o.propId=id;crushProps.push(p);indexFootprint(propCells,p,p.r+1.75);
  return id;
}
function tree(x,z,s,kind,yaw,r,h){
  const propId=crushProp('tree',x,z,yaw,s,r,h,block(x,z,r,h,'trunk'));
  trees.push({x,z,s,kind,yaw,propId});
}
for(const p of [
  ['CarKeiTruck',7.6,-2,-.52,1.08,1.74],['FurnPalletDrums',-6.2,-7.4,.74,1.2,1.04],
  ['FurnPalletDrums',8.2,-15.5,1.4,1,.94],['CarSedan',-9.8,7.8,-.54,1.12,1.8],
  ['CarVan',-11,-102,-.41,1.07,1.87],['CarSedan',9.7,-125,-.51,1.15,1.73],
  ['CarVan',7.7,-220,-.82,1.27,1.88],['FurnPalletDrums',-5.4,-220,-.52,1.32,.98],
  ['FurnPalletDrums',-26,-252,.44,1.2,1.1],['CarSedan',-25,-261,1.1,1.16,1.74],
  ['CarKeiTruck',-348,-315,-.7,1.2,1.76],['FurnPalletDrums',-328,-324,-.4,1.14,.96],
  ['CarVan',-194,-630,-.62,1.1,1.83],['FurnPalletDrums',333,-321,.2,1.4,1.0],
  ['CarSedan',288,-576,-.53,1.3,1.84],['CarVan',310,-595,-.11,.91,1.84],
 ]){
  const host=prop(...p);
  const [name,x,z,yaw,s,r]=p;
  dressing.at(-1).propId=crushProp(name==='FurnPalletDrums'?'pallet':'car',x,z,yaw,s,r,2,host);
}
// A first taste at the town gate, then optional clusters along the salvage road.
for(const q of [
 ['wood',-.95,-35,-.18,1,.80,1.12],['drum',1.2,-48,.3,1,.54,1.34],
 ['wood',-4.2,-123,.46,1.08,.80,1.12],['drum',4.9,-170,-1.18,.92,.54,1.34],
 ['wood',-3.7,-214,.72,1.04,.80,1.12],['wood',-23,-248,.12,.94,.80,1.12]
])crushProp(...q);
export function eachCrushedProp(x,z,r,broken,visit){
  const near=r>1.75?crushProps:propCells.get(Math.floor(x/cellSize)+':'+Math.floor(z/cellSize));
  if(near)for(const p of near)
    if((p.x-x)**2+(p.z-z)**2<(r+p.r)**2&&!broken.has(p.id))visit(p);
}
const railRuns=[{x:7.1,near:-79,far:-99},{x:-7.5,near:-103,far:-115}];
export const railSegments=[];
for(const rail of railRuns)for(let z=rail.near;z>=rail.far;z-=4){
  const id='rail:'+rail.x+':'+z;
  railSegments.push(Object.freeze({id,x:rail.x,z,length:4}));
  const obstacle=prop('PropGuardrail',rail.x,z,1.57,.99,1.5,.86);
  obstacle.railRun=true;obstacle.railId=id;
  dressing.at(-1).railId=id;
}
Object.freeze(railSegments);
function railContact(rail,x,z,r,destroyed){
  if(destroyed?.has(rail.id))return false;
  const dx=x-rail.x,dz=Math.max(0,Math.abs(z-rail.z)-rail.length*.5);
  return dx*dx+dz*dz<(r+.24)**2;
}
export function guardrailAt(x,z,r=1.75,destroyed){
  return railSegments.find(rail=>railContact(rail,x,z,r,destroyed))??null;
}
export function guardrailHits(x,z,r,destroyed){
  return railSegments.filter(rail=>railContact(rail,x,z,r,destroyed));
}
const rand=rng(902217);
const keepOpen=(x,z)=>Math.abs(x)<19&&z<0&&z>-256||markers.some(m=>Math.hypot(x-m.x,z-m.z)<20);
// The stone mesh rises about .82*h above grade. Keep cliffs and authored
// barriers solid, even when one piece of a wall happens to be low.
const lowRock=(r,h)=>r<=5.5&&h<=3.6;
const lowDebris=new Set(['fallen-trunk','slate-stack','scrap-cart','shelf-winch','cairn']);
export const isRollOver=o=>(o.tag==='rock'&&lowRock(o.r/.88,o.h))||
  (o.tag==='outcrop'&&lowRock(o.r,o.h))||(lowDebris.has(o.tag)&&o.h<=1.5)||
  (o.tag==='apse-step'&&o.h<=.56);
const trackBumps=new Map();
function addTrackBump(o){
  // Spread the approach over the leading track shoe, including narrow logs.
  const r=o.tag==='apse-step'?o.r:o.r*1.18+1.05;
  indexFootprint(trackBumps,{x:o.x,z:o.z,r,h:o.h},r);
}
// Rounded tread contact around the rendered stone, without deforming the ground.
export function trackBumpAt(x,z){
  let rise=0;
  const candidates=trackBumps.get(Math.floor(x/cellSize)+':'+Math.floor(z/cellSize));
  if(candidates)for(const o of candidates){
    const t=1-((x-o.x)**2+(z-o.z)**2)/(o.r*o.r);
    if(t>0)rise=Math.max(rise,o.h*.78*t*t*(3-2*t));
  }
  return rise;
}
export function isBlocked(x,z,r=1.75,{treads=false,ignoreRails=false,destroyedRails,destroyedProps}={}){
  if(x<bounds.x0+r||x>bounds.x1-r||z<bounds.z0+r||z>bounds.z1-r)return true;
  if(!ignoreRails&&guardrailAt(x,z,r,destroyedRails))return true;
  for(let i=0;i<obstacles.length;i++){const o=obstacles[i];if(o.railRun||(o.propId&&(treads||destroyedProps?.has(o.propId)))||(treads&&isRollOver(o)))continue;const dx=x-o.x,dz=z-o.z;if(dx*dx+dz*dz<(o.r+r)**2)return true}
  return false;
}
for(let i=0;i<1120;i++){
  const x=-480+rand()*422,z=-520+rand()*339,c=climate(x,z);
  if(c.forest<.44||c.road<7||keepOpen(x,z)||isBlocked(x,z,3.8))continue;
  const s=.52+rand()*.49,kind=rand()>.39?'TreeCedar':'TreeBirch';tree(x,z,s,kind,TAU*rand(),.44*s,(kind==='TreeCedar'?14:9)*s);
}
for(let i=0;i<135;i++){
  const x=-463+rand()*895,z=-646+rand()*663,c=climate(x,z);
  if(c.road<8||c.shallow>.18||keepOpen(x,z)||isBlocked(x,z,2.3))continue;
  tree(x,z,.47+rand()*.78,'TreeDead',TAU*rand(),.31,5.8);
}
for(const [x,z,s,kind] of [[-17.0,-22,.65,'TreeBirch'],[10.7,-32,.82,'TreeDead'],[-12,-74,.86,'TreeDead'],[11.8,-95,.71,'TreeDead'],[-19.5,-140,1,'TreeDead'],[19.3,-191,.84,'TreeDead'],[17.6,-243,1.18,'TreeDead']]){
  tree(x,z,s,kind,rand()*TAU,.39,6.2*s);
}
for(let i=0;i<443;i++){
  const near=i<161,x=near?(i%2?1:-1)*(10+rand()*67):rand()*932-452,z=near?17-rand()*351:rand()*694-654;
  const size=near?.47+rand()**2*5.2:1.5+rand()**2*11.2;
  if(roadDistance(x,z)<size+5.7||keepOpen(x,z)||isBlocked(x,z,size*.89)||inlet(x,z)>.34)continue;
  const h=size*(.55+rand()*.93);stones.push({x,z,r:size,h,seed:i});if(size>1.02)block(x,z,size*.88,h,'rock');
  if(lowRock(size,h))addTrackBump(stones[stones.length-1]);
}
// The garage occupies a lay-by only. Use the existing vehicle clearance rule
// on its stone back/sides; nothing enters either lane of the graded road.
{
  const {x,z,yaw}=fieldGarage.building,c=Math.cos(yaw),s=Math.sin(yaw);
  for(const [u,v,r] of [[-2,-2.55,1],[0,-2.55,1],[2,-2.55,1],[-3,-.55,.70],[3,-.55,.70],[-3,1.7,.62],[3,1.7,.62]])
    block(x+u*c+v*s,z-u*s+v*c,r,2.7,'garage-wall');
}
// Add after the seeded landscape: same random stream, rocks and trees as the trial.
// Keep the authored rose-window shell and its collisions together.
function churchBlock(u,v,r,h,name){
  const [x,z]=churchPoint(u,v),o=block(x,z,r,h,name);
  // This entrance is only a thin broken sill visually. Preserve the old
  // walking blocker and all facade/side walls, but let vehicle treads climb it.
  if(name==='apse-step'&&isRollOver(o))addTrackBump({...o,h:.16});
}
for(let i=-4;i<=4;i++)churchBlock(i,-8.15,1.03,.56,'apse-step');
for(let j=-5;j<=5;j++)churchBlock(j,-.25,.91,10.6,'apse');
for(const side of [-1,1])for(let j=0;j<5;j++)
  churchBlock(side*4.72,-7+j*1.36,1.10,side>0?3.7:1.65,'pew');
for(const [x,z,s,kind] of [[6.4,-4.15,.80,'TreeBirch'],[7.9,-8.6,.77,'TreeCedar'],[11.2,-4.0,.70,'TreeBirch'],[-15.7,-4,.80,'TreeBirch'],[-19,-17,.80,'TreeCedar'],[-18.6,-33,.76,'TreeDead'],[16,-13,.75,'TreeBirch'],[-6.8,12,.68,'TreeDead']]){
  tree(x,z,s,kind,(x+z)*.49,.39*s,7*s);
}
block(RELAY.x,RELAY.z,1.79,4.52,'linebox');
// ロカ・北の坂: the west ridge grove and the solid pieces of the slate cutting.
for(const {x,z,s,kind} of OUTSKIRT_TREES)tree(x,z,s,kind,(x*1.7+z*.9)%TAU,.39*s,6.4*s);
Object.freeze(crushProps);
for(const o of OUTSKIRT_BLOCKS){
  block(o.x,o.z,o.r,o.h,o.tag);
  if(isRollOver(o))addTrackBump(o);
}
// The stranded lighter sits entirely in the old inlet, not across either road.
for(const [u,r,h] of [[-5,2.1,3.1],[-2.8,2.65,6],[0,2.88,5.4],[2.7,2.49,3.6],[4.7,1.83,3.7],[6.05,.85,3.7]])
  block(8.8+Math.sin(-.48)*u,-250+Math.cos(-.48)*u,r,h,'salt-lighter');
export function canSee(x1,y1,z1,x2,y2,z2,destroyedRails,destroyedProps){
  const dx=x2-x1,dz=z2-z1,d2=dx*dx+dz*dz;
  const slices=Math.max(1,Math.ceil(Math.sqrt(d2)/1.3));
  for(let k=1;k<slices;k++){const t=k/slices;if(heightAt(x1+t*dx,z1+t*dz)>lerp(y1,y2,t))return false}
  if(d2<1e-6)return true;
  for(const o of obstacles){
    if((o.railId&&destroyedRails?.has(o.railId))||(o.propId&&destroyedProps?.has(o.propId)))continue;
    const t=((o.x-x1)*dx+(o.z-z1)*dz)/d2;
    if(t<=0||t>=1||lerp(y1,y2,t)>o.base+o.h)continue;
    if((x1+t*dx-o.x)**2+(z1+t*dz-o.z)**2<o.r**2)return false;
  }return true;
}

