import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs'; import vm from 'node:vm';
test('hub entry is importable; worker manifest covers each local runtime module',async()=>{
 const {default:entry}=await import('../js/index.js');for(const k of ['init','prepare','destroy'])assert.equal(typeof entry[k],'function');
 const self={};vm.runInNewContext(readFileSync(new URL('../sw-assets.js',import.meta.url),'utf8'),{self});
 const assets=self.GAME_ASSETS['zombie-rogue'];for(const file of ['js/index.js','js/survival.mjs','js/base.mjs','js/scenery.mjs','js/field.mjs','js/combat.mjs','css/game.css']){assert.ok(assets.files.includes(file));assert.ok(existsSync(new URL('../'+file,import.meta.url)));}
});