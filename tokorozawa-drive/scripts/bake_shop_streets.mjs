// Offline placement against the same road, terrain and plan data as the game.
import fs from 'node:fs';
import {winnerKey,randomLane01,validateWinnerKeys,compareWinnerKeys} from '../../.agents/skills/threejs-procedural-buildings-and-cities/scripts/deterministic-placement-key.mjs';
import {shopPlan,shopPoint} from '../js/shop-plan.js';
import {sweepBox} from '../js/drive.js';
import {decodeRoads} from '../js/road-network.js';
import {decodePlaceholderHouses} from '../js/placeholder-houses.js';
import {isInsideSceneryZone} from '../js/roadside-scenery.js';
import {SITE} from '../js/rural-site.js';
import {RESERVED_ZONES} from '../js/reserved-zones.js';
import {ARTERIAL_FESTIVAL_SITES,RURAL_SCENERY_SITES} from '../js/world-scenery-sites.js';
import {sampleTerrain5mCell} from '../js/terrain-5m.js';

const url=name=>new URL('../assets/map/'+name,import.meta.url);
const load=name=>JSON.parse(fs.readFileSync(url(name+'.json')));
const core=load('mihara_1km'),outer=load('mihara_4km_roads'),city=load('city-roads/index');
const towns=load('plan/city').areas, terrain=new Map();
function height({x,z}){
  const gx=Math.floor(x/1000),gz=Math.floor(z/1000),key=gx+'_'+gz;
  if(!terrain.has(key)){
    const f=url('terrain-5m/t'+key+'.bin');
    if(!fs.existsSync(f))return NaN;
    const buf=fs.readFileSync(f);
    terrain.set(key,new Int16Array(buf.buffer,buf.byteOffset,buf.length/2));
  }
  return sampleTerrain5mCell(terrain.get(key),gx,gz,x,z);
}
function grid(){
  const pages=new Map(), cell=x=>Math.floor(x/48);
  return {
    add(item,x,z,w,l){
      for(let i=cell(x-w);i<=cell(x+w);i++)for(let j=cell(z-l);j<=cell(z+l);j++){
        const k=i*1024+j;
        if(!pages.has(k))pages.set(k,[]);
        pages.get(k).push(item);
      }
    },
    at(x,z){return pages.get(cell(x)*1024+cell(z))||[];}
  };
}
const blocks=grid(),fixed=grid();
function bound(r){
  const xs=r.filter((_,i)=>!(i%2)),zs=r.filter((_,i)=>i%2);
  const a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...zs),d=Math.max(...zs);
  return [(a+b)/2,(c+d)/2,(b-a)/2,(d-c)/2];
}
function contains(poly,{x,z}){
  let ok=false;
  for(const r of poly)for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){
    if((r[i+1]>z)!==(r[j+1]>z)&&x<r[i]+(z-r[i+1])*(r[j]-r[i])/(r[j+1]-r[i+1]))ok=!ok;
  }
  return ok;
}
for(const [name,scale] of [['local',4],['outer',1]]){
  for(const [ti,id,stage,...rings] of load('plan/'+name)){
    // Namiki civic / aviation district and large institutional parcels stay empty.
    if(/^並木|貯水池|勝楽寺/.test(towns[ti][1]))continue;
    const poly=rings.map(r=>r.map(x=>x/scale)),r=poly[0];
    let area=0;
    for(let i=0,j=r.length-2;i<r.length;j=i,i+=2)area+=r[j]*r[i+1]-r[j+1]*r[i];
    if(Math.abs(area)/2>6500)continue;
    blocks.add(poly,...bound(r));
  }
}
function reserve(x,z,w,l,yaw=0){
  const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
  fixed.add({x,z,w,l,yaw},x,z,w*c+l*s+10,w*s+l*c+10);
}
// Protect the complete volume including curb and projecting awnings, not just the threshold.
for(const {bounds:b} of RESERVED_ZONES)
  reserve((b.minX+b.maxX)/2,(b.minZ+b.maxZ)/2,(b.maxX-b.minX)/2+20,(b.maxZ-b.minZ)/2+20);
for(const s of [SITE,...RURAL_SCENERY_SITES]){
  const mid=(s.first+s.last)/2;
  reserve(s.x+mid*Math.sin(s.yaw),s.z+mid*Math.cos(s.yaw),95,(s.last-s.first)/2+14,s.yaw);
}
for(const s of ARTERIAL_FESTIVAL_SITES)reserve(s.x,s.z,s.halfW+18,s.length/2+16,s.yaw);
reserve(190,65,250,195); // start, home, hospital, festival, schools and gardens
for(const b of core.b)reserve(...bound(b.slice(2).map(x=>x/10)));
for(const a of decodePlaceholderHouses(load('placeholder-houses-near')))
  reserve(a.x,a.z,(a.maxX-a.minX)/2+.5,(a.maxZ-a.minZ)/2+.5);
for(const lm of [...city.landmarks,...outer.landmarks,...core.landmarks.filter(l=>![800,210,7201].includes(l.code))]){
  const r=/公園/.test(lm.name)?480:/学校|体育館|センター|研修所/.test(lm.name)?130:50;
  reserve(lm.x,lm.z,r,r);
}
const segments=[];
function streets(roads,rail=false){
  for(const {points,width} of roads)for(let j=1;j<points.length;j++){
    const [x,z]=points[j-1],[a,b]=points[j],len=Math.hypot(a-x,b-z);
    if(len<.1)continue;
    reserve((x+a)/2,(z+b)/2,rail?14:width/2+.5,len/2+.5,Math.atan2(a-x,b-z));
    if(!rail && len>=19 && width>=4.5)segments.push({x,z,width,len,ux:(a-x)/len,uz:(b-z)/len});
  }
}
streets(decodeRoads(core.r));
streets(decodeRoads(outer.r,1));
streets(decodeRoads(city.major,1));
for(const [x,z] of city.cells)streets(decodeRoads(load('city-roads/c'+x+'_'+z),1));
for(const [data,scale] of [[core,10],[outer,1],[city,1]])
  streets(decodeRoads(data.rail.map(r=>[0,0,...r]),scale),true);

const runs=[];
for(const [i,{x,z,width,len,ux,uz}] of segments.entries()){
  const key={generatorSchemaVersion:'1',stableSeed:42,familyId:'shop',sourceCellId:'road'+i,candidateOrdinal:0};
  if(width<7 && randomLane01(key,0)>.32)continue;
  const count=Math.floor(len/10), pitch=Math.min(11.4,len/count);
  const rows=[];
  for(const sign of [-1,1])for(let k=0;k<count;k++){
    const rand=n=>randomLane01({...key,candidateOrdinal:2*k+(sign+1)/2},n);
    const along=(len-count*pitch)/2+pitch*(k+.5);
    const setback=width/2+2.7+rand(1)*1.5;
    const px=x+along*ux+sign*uz*setback,pz=z+along*uz-sign*ux*setback;
    if(Math.hypot(px,pz-16.8)>4990 || isInsideSceneryZone(px,pz))continue;
    const row=[Math.round(px*100),Math.round(pz*100),Math.round(Math.atan2(-sign*uz,sign*ux)*1e4),
      Math.round(100*(pitch-.45-rand(2)*1.2)),(Math.floor(randomLane01(key,4)*15)+k*7+sign*3+15)%15,Math.floor(rand(5)*12)];
    const lot=shopPlan(row),c=shopPoint(lot,0,-2);
    const rect={...c,w:lot.w/2+.18,l:4.16,yaw:lot.yaw};
    const points=[c,...[-rect.w,rect.w].flatMap(u=>[-6.2,0].map(v=>shopPoint(lot,u,v)))];
    if(points.some(p=>isInsideSceneryZone(p.x,p.z)))continue;
    if(!blocks.at(c.x,c.z).some(poly=>points.every(p=>contains(poly,p))))continue;
    if(fixed.at(c.x,c.z).some(box=>sweepBox(rect,box,0,0)))continue;
    const ys=points.map(height);
    if(!(Math.max(...ys)-Math.min(...ys)<.52))continue;
    rows.push({rect,row,k,sign});
  }
  if(rows.length>=2)runs.push({rows,key:winnerKey(key,{priorityRank:-width,scoreRank:-rows.length})});
}
validateWinnerKeys(runs.map(r=>r.key));
runs.sort((a,b)=>compareWinnerKeys(a.key,b.key));
const result=[];
let paired=0;
for(const {rows} of runs){
  const free=rows.filter(({rect:r})=>!fixed.at(r.x,r.z).some(b=>sweepBox(r,b,0,0)));
  const group=free.filter(a=>free.some(b=>a.sign===b.sign && Math.abs(a.k-b.k)===1));
  if(group.some(a=>group.some(b=>b.sign!==a.sign&&a.k===b.k)))paired++;
  for(const {rect:r,row} of group){
    if(fixed.at(r.x,r.z).some(b=>sweepBox(r,b,0,0)))throw Error('overlapping shop');
    reserve(r.x,r.z,r.w,r.l,r.yaw);
    result.push(row);
  }
}
const dist=r=>Math.hypot(r[0],r[1]-1680)/100;
result.sort((a,b)=>dist(a)-dist(b));
console.log({shops:result.length,paired,nearest:result.slice(0,6),last:dist(result.at(-1)),
  rings:[1,2,3,4,5].map(n=>result.filter(r=>Math.ceil(dist(r)/1000)===n).length)});
fs.writeFileSync(url('shop-streets.js'),'// Generated by scripts/bake_shop_streets.mjs. cm, yaw x 10000, cm, style, variant.\nexport default [\n'+result.map(r=>JSON.stringify(r)).join(',\n')+'\n];\n');
