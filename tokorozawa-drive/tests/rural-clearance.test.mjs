import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { vegetationRoadCells, buildVegetationRoadMask, farmBlocksTree } from '../js/rural-clearance.js';
import { RURAL_SCENERY_SITES } from '../js/world-scenery-sites.js';
import { SITE } from '../js/rural-site.js';

test('Shimotomi farm roof and wall exclude the overlapping tree, not the roadside trees',()=>{
  assert.ok(farmBlocksTree(SITE,-17,-49,9));
  assert.ok(farmBlocksTree(SITE,-19.6,-49,9));
  assert.equal(farmBlocksTree(SITE,-61,4.81,10),false);
});
test('forest verge mask clears the streamed side roads at the two reproduced coordinates',()=>{
  for(const [id,x,z] of [['forest_14',-845.227,4332.298],['forest_17',-187.284,-4433.771]]){
    const site=RURAL_SCENERY_SITES.find(s=>s.id===id);
    const bounds=vegetationRoadCells(site);
    const key=[Math.floor(x/1000),Math.floor(z/1000)].join('_');
    assert.ok(bounds.cells.some(cell=>cell.join('_')===key));
    const roads=JSON.parse(readFileSync(new URL('../assets/map/city-roads/c'+key+'.json',import.meta.url)));
    const rows=roads.map(([width,cls,...coords])=>({
      width,points:coords.flatMap((v,i)=>i%2===0?[[v,coords[i+1]]]:[]),
    }));
    assert.ok(buildVegetationRoadMask(rows,bounds)(x,z),id);
  }
});
test('a rotated road excludes road-width and shoulder, not trees well off the road',()=>{
  const hit=buildVegetationRoadMask([{width:8,points:[[-30,-30],[30,30]]}],
    {minX:-35,maxX:35,minZ:-35,maxZ:35});
  assert.equal(hit(0,0),true);
  assert.equal(hit(2,-2),true);
  assert.equal(hit(7,-7),false);
  assert.equal(hit(7,-7,8),true);
  assert.equal(hit(15,-15,8),false);
});
