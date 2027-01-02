import test from 'node:test';
import assert from 'node:assert/strict';
import {soldierWeaponPose} from '../js/soldier-melee-art.js?v=1';
import {SOLDIER_WEAPONS,createInitialSave} from '../js/rules.js?v=40';
import {BattleWorld} from '../js/world.js?v=46';
import {BattleReplay,replaySceneAt} from '../js/battle-replay.js?v=35';
import {STAGES} from '../js/data.js?v=13';

function visual(id, progress, aiming=0,reduced=false) {
 const kit=SOLDIER_WEAPONS[id];
 return soldierWeaponPose({
  soldierWeapon:id,meleeWeaponDuration:kit.duration,meleeWeaponTime:kit.duration-progress,
  meleeWeaponContact:kit.contact,meleeWeaponAngle:aiming,
 },reduced);
}

test('axe, hammer and spear have distinct windup/grips and stay continuous at the real contact',()=>{
 assert.equal(soldierWeaponPose({soldierWeapon:'sword'}),null);
 assert.equal(soldierWeaponPose({soldierWeapon:'__proto__'}),null);
 for(const id of ['axe','hammer','spear']){
  const {contact,duration}=SOLDIER_WEAPONS[id];
  const a=visual(id,contact-.00005),b=visual(id,contact+.00005);
  assert.equal(a.phase,'windup');
  assert.equal(b.phase,'contact');
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<.02);
  assert.ok(Math.abs(a.angle-b.angle)<.02);
  assert.equal(visual(id,duration-.006).phase,'recovery');
  assert.equal(visual(id,duration).phase,'idle');
  assert.ok(Math.abs(visual(id,contact,Math.PI).angle-visual(id,contact,0).angle)<.001,'mirrored world facing, same local forward reach');
 }
 const hammer=SOLDIER_WEAPONS.hammer;
 const rise=visual('hammer',hammer.contact*.76);
 assert.ok(rise.twoHand&&rise.y< -68);
 assert.ok(!visual('axe',.10).twoHand);
 assert.ok(visual('spear',.113).x>visual('axe',.173).x);
 assert.deepEqual(visual('hammer',.02,0,true),visual('hammer',.13,0,true),'reduced motion uses discrete windup');
});

test('replay preserves the chosen weapon and interpolates the same actual strike timer',()=>{
 const w=new BattleWorld(STAGES[0],{...createInitialSave('soldier'),soldierWeapon:'hammer'});
 w.startPlaying();w.enemies=[];w.rifts=[];
 assert.ok(w.triggerSlash());
 const r=new BattleReplay();r.record(w,.04,true);
 w.updatePlayer(.06);r.record(w,.06,true);
 const a=r.frames()[0].view.player,b=r.frames()[1].view.player;
 assert.equal(a.soldierWeapon,'hammer');assert.equal(a.meleeWeaponContact,.29);
 const p=replaySceneAt(r.frames(),.03).player;
 assert.equal(p.soldierWeapon,'hammer');
 assert.ok(Math.abs(p.meleeWeaponTime-(a.meleeWeaponTime+b.meleeWeaponTime)/2)<.001);
 assert.equal(soldierWeaponPose(p).phase,'windup');
});
