import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleWorld} from '../js/world.js';
import {SOLDIER_WEAPONS,normalizeSave,chooseSoldierWeapon,createInitialSave} from '../js/rules.js';
import {OboroApp} from '../js/ui.js';
import {SLASH_DURATION} from '../js/slash-timing.js';
import {STAGES} from '../js/data.js';

const wFor=(id, job='soldier')=>Object.assign(new BattleWorld(STAGES[0],{...createInitialSave(job),soldierWeapon:id}),{state:'playing'});
const target=(p,id,x=36,y=0)=>({id,alive:true,x:p.x+x,y:p.y+y,hp:100,maxHp:100,ward:0,radius:10,brokenTimer:0,kbX:0,kbY:0});

test('weapon pick is a free per-soldier save field, legacy stays sword, canceled write retains equipment',()=>{
 const initial=createInitialSave();
 delete initial.soldierWeapon;
 assert.equal(normalizeSave(initial).soldierWeapon,'sword');
 assert.equal(normalizeSave({...initial,soldierWeapon:'__proto__'}).soldierWeapon,'sword');
 const changed=chooseSoldierWeapon(initial,'hammer');
 assert.equal(normalizeSave(JSON.parse(JSON.stringify(changed))).soldierWeapon,'hammer');
 assert.equal(changed.points,initial.points);
 assert.equal(changed.materials,initial.materials);
 assert.equal(changed.equipment,initial.equipment);
 assert.equal(chooseSoldierWeapon(createInitialSave('archer'),'hammer'),null);
 const app=Object.assign(Object.create(OboroApp.prototype),{
   save:initial,renderSoldierWeapons(){},syncActionButtons(){},renderCamp(){},saveToActiveSlot(){return false;},
 });
 assert.equal(app.changeSoldierWeapon('axe'),false);assert.equal(app.save,initial);
 app.saveToActiveSlot=()=>true;
 assert.equal(app.changeSoldierWeapon('axe'),true);assert.equal(app.save.soldierWeapon,'axe');
 assert.equal(wFor('hammer','archer').player.soldierWeapon,'sword');
});
test('alternate contacts resolve once at configured windup; heavy tools beat basic sword in all-contact sustained damage',()=>{
 const result={};
 for(const id of ['axe','hammer','spear']) {
   const w=wFor(id),p=w.player,c=SOLDIER_WEAPONS[id],e=target(p,'a');
   w.enemies=[e];w.rifts=[];w.projectiles=[];
   assert.equal(w.triggerSlash(),true);
   assert.equal(w.triggerSlash(),false);
   w.updatePlayer(c.contact-.002);assert.equal(e.hp,100);
   w.updatePlayer(.004);
   const loss=100-e.hp;assert.ok(Math.abs(loss-w.stats.slashDmg*c.damageMult)<1e-8);
   assert.equal(w.slashes.at(-1).meleeWeapon,id);
   assert.equal(w.slashes.at(-1).range,w.stats.slashRange*c.rangeMult);
   assert.equal(w.classMeritBreakdown().landed,3);
   w.updatePlayer(1);assert.equal(100-e.hp,loss);
   assert.equal(p.bufferedSlash,null);
   assert.ok(id === 'spear' ? c.damageMult/c.duration < 1/SLASH_DURATION : c.damageMult/c.duration > 1/SLASH_DURATION);
   result[id]={loss,duration:c.duration};
 }
 assert.ok(result.hammer.loss>result.axe.loss&&result.axe.loss>result.spear.loss);
 const sword=wFor('sword');sword.triggerSlash();
 assert.equal(sword.player.slashAnim,SLASH_DURATION);
 assert.equal(sword.player.meleeWeaponTime,0);
});
test('spear reaches ahead but not wide; hammer caps crowd contacts; interruption cancels hit',()=>{
 const w=wFor('spear'), p=w.player;
 const front=target(p,'front',79,0), side=target(p,'side',38,30);
 w.enemies=[side,front];w.rifts=[];
 w.triggerSlash();w.updatePlayer(.12);assert.equal(side.hp,100);assert.ok(front.hp<100);
 const h=wFor('hammer'),q=h.player;
 h.enemies=['a','b','c'].map(id=>target(q,id));h.rifts=[];
 h.triggerSlash();h.updatePlayer(.30);assert.equal(h.enemies.filter(e=>e.hp<100).length,2);
 const a=wFor('axe'),r=a.player,e=target(r,'a');
 a.enemies=[e];a.triggerSlash();a.startImpactReaction(r,20,0,60);a.updatePlayer(.3);
 assert.equal(e.hp,100);assert.equal(r.meleeWeaponTime,0);
});
