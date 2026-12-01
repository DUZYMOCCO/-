import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs'; import vm from 'node:vm';
test('hub entry is importable; worker manifest covers each local runtime module',async()=>{
 const {default:entry}=await import('../js/index.js');for(const k of ['init','prepare','destroy'])assert.equal(typeof entry[k],'function');
 const self={};vm.runInNewContext(readFileSync(new URL('../sw-assets.js',import.meta.url),'utf8'),{self});
 const assets=self.GAME_ASSETS['zombie-rogue'];
 for(const file of ['js/index.js','js/survival.mjs','js/base.mjs','js/scenery.mjs','js/scenery_flora.mjs','js/env_overgrown.mjs','js/ambient_bgm.mjs','js/anime_girl.mjs','js/human_rig_parts.mjs','js/player_rig_parts.mjs','js/house_parts.mjs','js/melee_combos.mjs','js/world_scale.mjs','js/arsenal.mjs','js/armor.mjs','js/clan_looks.mjs','js/char_visuals.mjs','js/growth.mjs','js/shelter.mjs','js/structures.mjs','js/craft_icons.mjs','js/chatter.mjs','js/houses.mjs','js/forge_rhythm.mjs','js/field.mjs','js/combat.mjs','js/traps.mjs','js/vehicles.mjs','js/monsters.mjs','js/humans.mjs','js/stealth.mjs','js/encounters.mjs','js/gadgets.mjs','js/combos.mjs','js/factions.mjs','js/refinery.mjs','js/melee_arts.mjs','js/blueprints.mjs','js/death_anim.mjs','js/props3d.mjs','css/game.css']){
  assert.ok(assets.files.includes(file),`missing ${file} in sw-assets`);
  assert.ok(existsSync(new URL('../'+file,import.meta.url)),`missing ${file} on disk`);
 }
});
