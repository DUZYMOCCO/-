import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CITY_BOTANICAL_TREE_PACK,TREE_DRAW_CALLS} from '../js/scene/stylized_trees.mjs';

const file=CITY_BOTANICAL_TREE_PACK.replace(/^\.\//,'').split('?')[0];
const data=readFileSync(new URL('../'+file,import.meta.url));
const json=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString('utf8'));
test('botanical pack is under 1 MB, two sources and one alpha-masked canopy material',()=>{
 assert.equal(data.toString('ascii',0,4),'glTF');
 assert.equal(data.readUInt32LE(8),data.length);
 assert.ok(data.length<1e6);
 assert.deepEqual(json.nodes.map(n=>n.name),['TreeBroadleaf_Trunk','TreeBroadleaf_Leaves','TreeBirch_Trunk','TreeBirch_Leaves']);
 assert.equal(json.images.length,3);
 assert.ok(json.images.every(x=>x.mimeType==='image/webp'));
 assert.equal(json.materials[1].alphaMode,'MASK');
 assert.equal(json.materials[1].doubleSided,true);
 assert.equal(TREE_DRAW_CALLS,2);
});

test('botanical binary is cached locally and credits source texture origin',()=>{
 const precache=readFileSync(new URL('../sw-assets.js',import.meta.url),'utf8');
 assert.ok(precache.includes(file));
 assert.equal(json.asset.extras.texturesLicense,'Poly Haven CC0');
});
