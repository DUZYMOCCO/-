import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMap, playerColliders } from '../../zombie-tps/js/map.js';
import * as field from '../js/field.mjs';
const city=buildMap('city');
test('walk from base to collect, return to build and voluntarily defend without replacing the city',()=>{
 const f=field.createField(city); const g={pos:{...city.playerStart},kills:0,hp:30,maxHp:100,zombies:[]};
 const home={...g.pos}; const site=f.sites[1]; Object.assign(g.pos,site); const before=f.stock.scrap;
 field.stepField(f,g,.1,()=>0); assert.ok(f.stock.scrap>before); const once=f.stock.scrap;
 field.stepField(f,g,1,()=>0); assert.equal(f.stock.scrap,once); assert.equal(field.act(f,g,'wall'),false);
 Object.assign(g.pos,home); assert.equal(field.act(f,g,'wall'),true);assert.equal(f.base.wall,1);
 assert.equal(field.act(f,g,'medkit'),true); assert.ok(g.hp>30);assert.equal(field.act(f,g,'raid'),true);
 const dur=f.base.remaining;field.stepField(f,g,3);assert.equal(f.base.remaining,dur);
 g.zombies=[{...home,alive:true}];g.kills=1; for(let n=0;n<60 && f.defending;n++) field.stepField(f,g,.5);
 assert.equal(f.defending,false); assert.equal(f.held,1);assert.equal(f.reason,'');assert.equal(f.sites[0].z,home.z);
});
test('infection or a breached base ends only the current sortie',()=>{
 const g={pos:city.playerStart,kills:0,hp:100,maxHp:100,zombies:[]}; const f=field.createField(city);
 f.stock.infection=99.99;field.stepField(f,g,60);assert.equal(f.stock.infection,99.99);assert.ok(!f.reason);
 f.stock.infection=100;field.stepField(f,g,1);assert.match(f.reason,/感染/);assert.equal(field.act(f,g,'raid'),false);
 const next=field.createField(city);assert.equal(next.stock.infection,0);assert.equal(next.base.wall,0);assert.equal(next.held,0);
 field.act(next,g,'raid');next.base.hp=1;g.zombies=[{...city.playerStart,alive:true}];field.stepField(next,g,1);assert.match(next.reason,/陥落/);
});
test('marked depot and caches sit on open streets within the actual city',()=>{
 const sites=field.sites(city); assert.equal(sites.length,4); assert.equal(sites[0].id,'home');
 for(const s of sites){ assert.ok(Math.abs(s.x)<city.half && Math.abs(s.z)<city.half);assert.ok(!playerColliders(city).some(b=>b.maxY>.5 && s.x>b.minX-.5 && s.x<b.maxX+.5 && s.z>b.minZ-.5 && s.z<b.maxZ+.5),s.id); }
});
