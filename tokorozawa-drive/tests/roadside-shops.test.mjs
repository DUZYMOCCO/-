import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SHOPS, INNER_SHOPS, OUTER_SHOPS, SHOP_LANDMARKS, shopFrontage, shopWallUV, shopApron, inShopPlantingClearance, SHOP_DUPLICATE_LOTS } from '../js/roadside-shops.js';
import { SEVEN_SPEC } from '../js/seven-eleven.js';
import { computeFootprintElevation } from '../js/core-terrain-5m.js';
import { sampleTerrain5mCell } from '../js/terrain-5m.js';

const fromAsset = fname => new URL('../assets/map/'+fname, import.meta.url);
const town=JSON.parse(fs.readFileSync(fromAsset('mihara_1km.json'),'utf8'));
const pointsFor=(shop)=>{
  if(shop.points)return shop.points;
  const row=town.b[shop.lot].slice(2),points=[];
  for(let i=0;i<row.length;i+=2)points.push([row[i]*.1,row[i+1]*.1]);
  return points;
};
function clockwise(points) {
  const area=points.reduce((a,[x,z],i)=>{
    const [u,v]=points[(i+1)%points.length];return a+x*v-u*z;
  },0);
  return area>0?[...points].reverse():points;
}

test('8 real shop locations have unique IDs, do not replace the existing Seven and face the roadside',()=>{
  assert.equal(SHOPS.length,8);
  assert.equal(new Set(SHOPS.map(s=>s.id)).size,SHOPS.length);
  assert.equal(INNER_SHOPS.size,2);
  for(const shop of SHOPS){
    assert.ok(!SEVEN_SPEC.replaces.gsiLots.includes(shop.lot),shop.id);
    assert.ok(Math.hypot(...shop.center)>100,shop.id); // starting store already placed
    const ring=clockwise(pointsFor(shop));
    const face=shopFrontage(ring,shop.faces);
    assert.ok(face>=0,shop.id);
    const [x,z]=ring[face], [u,v]=ring[(face+1)%ring.length];
    assert.ok(-(v-z)*(shop.faces[0]-(x+u)/2)+(u-x)*(shop.faces[1]-(z+v)/2)>0);
  }
});

test('outer shop foundations match the shipped 5m terrain, without loading distant tiles on startup',()=>{
  const cache=new Map();
  const height=(x,z)=>{
    const gx=Math.floor(x/1000),gz=Math.floor(z/1000),key=gx+'_'+gz;
    if(!cache.has(key)){
      const bytes=fs.readFileSync(fromAsset('terrain-5m/t'+key+'.bin'));
      const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      cache.set(key,Int16Array.from({length:bytes.length/2},(_,i)=>view.getInt16(i*2,true)));
    }
    return sampleTerrain5mCell(cache.get(key),gx,gz,x,z);
  };
  assert.equal(SHOP_LANDMARKS.length,OUTER_SHOPS.length);
  for(const s of OUTER_SHOPS){
    const expected=computeFootprintElevation(s.points,height);
    assert.ok(Math.abs(s.ground[0]-expected.padY)<.011,s.id);
    assert.ok(Math.abs(s.ground[1]-expected.foundationBot)<.011,s.id);
    assert.equal(s.ground[2],expected.hasRetainingWall,s.id);
  }
  const family=shopWallUV(0,true),lawson=shopWallUV(1,true),side=shopWallUV(0,false);
  assert.ok(side[3]<lawson[1] && lawson[3]<family[1]);
});

test('the outer building footprint and forecourt exclude procedural trees', () => {
  assert.deepEqual([...SHOP_DUPLICATE_LOTS],[652]);
  for(const shop of OUTER_SHOPS){
    const apron=shopApron(shop);
    assert.ok(apron.width>=4 && apron.depth<=(shop.depth??7.2),shop.id);
    assert.ok(inShopPlantingClearance(...apron.point(apron.width/2,apron.depth)),shop.id);
    for(const point of shop.points) assert.ok(inShopPlantingClearance(...point),shop.id);
  }
  assert.equal(inShopPlantingClearance(0,0),false);
});
