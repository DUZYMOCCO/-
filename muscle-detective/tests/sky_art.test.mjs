import test from 'node:test';
import assert from 'node:assert/strict';
import {selectSkyArt,SKY_ART_BYTES} from '../js/world_v2/sky_art.mjs';
import {readFileSync} from 'node:fs';
test('expressive sky replaces afternoon and evening; morning, night and explicit legacy overrides remain unchanged',()=>{
 assert.equal(selectSkyArt({preset:'afternoon',night:0}),1);
 assert.equal(selectSkyArt({preset:'evening',night:0}),2);
 assert.equal(selectSkyArt({preset:'evening',night:.95}),0);
 assert.equal(selectSkyArt({preset:'evening',moodOverride:'noir_dusk'}),0);
 assert.equal(selectSkyArt({preset:'morning'}),0);
});
test('cloud asset payload stays under 500 KB and all three textures are in the precache list',()=>{
 const names=['lofty-bank.webp','horizon-bank.webp','amber-front.webp'];
 const sw=readFileSync(new URL('../sw-assets.js',import.meta.url),'utf8');
 let size=0;
 for (const name of names){
   const local='assets/sky/'+name;
   assert.ok(sw.includes(local));
   size+=readFileSync(new URL('../'+local,import.meta.url)).length;
 }
 assert.equal(size,SKY_ART_BYTES);
 assert.ok(size<500000);
});
