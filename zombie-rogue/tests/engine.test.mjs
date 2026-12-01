import test from 'node:test';
import assert from 'node:assert/strict';
import {connectCombat} from '../js/combat.mjs';
import {createField} from '../js/field.mjs';
test('real wave boundary adds enemies under measured cap, armour reduces damage and disposal restores hooks',()=>{
 const f=createField({playerStart:{x:0,z:4}});const g={wave:0,aliveCap(){return 5},updateWaves(){if(!this.wave){this.wave++;this.spec={spawnGap:1};this.queue=['walker'];}},damagePlayer(d){this.received=d;}};
 let ms=16;const restore=connectCombat(g,()=>f,()=>ms);g.updateWaves(.1);assert.ok(g.queue.length>1);const n=g.queue.length;g.updateWaves(.1);assert.equal(g.queue.length,n);const cap=g.aliveCap();ms=45;assert.ok(g.aliveCap()<cap);f.stock.armor=2;g.damagePlayer(20);assert.ok(g.received<20);restore();assert.equal(g.aliveCap(),5);
});