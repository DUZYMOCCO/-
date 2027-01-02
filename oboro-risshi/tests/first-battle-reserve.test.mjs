import test from 'node:test';
import assert from 'node:assert/strict';
import {STAGES} from '../js/data.js?v=13';
import {createInitialSave} from '../js/rules.js?v=44';
import {BattleWorld} from '../js/world.js?v=50';

const start = s => {
 const w=new BattleWorld(s,createInitialSave());
 w.startPlaying();
 return w;
};
const quiet = w => {
 // Keep actual reserve/group/start/phase logic; don't let unrelated AI alter this count fixture.
 for (const key of ['updateAllies','updateEnemies','updateProjectiles','updateTraps']) w[key]=()=>{};
};
const step = (w,n) => {for(let i=0;i<n;i++)w.update(.05);};

test('Suzaku first wave preserves the original 52 formation, adds only human reserves and caps live units', ()=>{
 const stage=STAGES[0], reserve=stage.waves[0].reserve;
 const w=start(stage);
 quiet(w);
 assert.equal(w.enemies.length,52);
 assert.equal(w.getRemainingEnemies(),60);
 assert.equal(w.spawnQueue.length,8);
 assert.equal(w.enemies.some(e=>e.isYokai),false);
 assert.deepEqual(w.spawnQueue,['ashigaru','ashigaru','ashigaru','ashigaru','ashigaru','ashigaru','spearman','spearman']);
 for (const e of w.enemies.slice(0,4)) e.alive=false;
 step(w,90); // room exists, but before reserve time
 assert.equal(w.enemies.length,48);
 assert.equal(w.spawnQueue.length,8);
 step(w,15);
 assert.equal(w.enemies.length,52);
 assert.equal(w.spawnQueue.length,4);
 assert.equal(w.enemies.slice(-4).every(e=>e.x>=reserve.baseX-14),true);
 step(w,75); // earliest time now passed, but still full
 assert.equal(w.spawnQueue.length,4);
 assert.equal(w.enemies.length,52);
 for (const e of w.enemies.slice(0,4)) e.alive=false;
 step(w,2);
 assert.equal(w.enemies.length,52);
 assert.equal(w.spawnQueue.length,0);
});

test('pending reinforcements prevent premature wave clear, but not a normal retreat or later wave transition',()=>{
 const w=start(STAGES[0]);quiet(w);
 for (const e of w.enemies)e.alive=false;
 step(w,40);
 assert.equal(w.enemies.length,0);
 assert.equal(w.waveIndex,0);
 step(w,130);
 assert.equal(w.enemies.length,8);
 for (const e of w.enemies)e.alive=false;
 step(w,18);
 assert.equal(w.waveIndex,1);
 assert.equal(w.enemies.length,56);
 assert.equal(w.spawnQueue.length,2);
 const v=start(STAGES[0]);quiet(v);
 v.player.hp=20;
 assert.equal(v.requestRetreat(),true);
 step(v,202);
 assert.equal(v.state,'retreat');
 assert.equal(v.waveIndex,0);
 assert.equal(v.result.won,false);
 assert.equal(v.result.retreated,true);
 assert.equal(v.spawnQueue.length,8,'retreat is not gated by outstanding reserves');
});

test('the next stage and subsequent Suzaku wave sizes are not retuned', ()=>{
 const w=start(STAGES[1]);
 assert.equal(w.enemies.length,54);
 assert.equal(w.spawnQueue.length,0);
 assert.equal(STAGES[1].waves[0].reserve,undefined);
 assert.deepEqual(STAGES[0].waves.slice(1).map(x=>x.spawns.reduce((n,g)=>n+g.count,0)),[58,52]);
});

test('Toudou delivers the requested retreat warning before stage 1 combat', ()=>{
 const first=STAGES[0].introLines[0];
 assert.deepEqual(first,{speaker:'藤堂 厳',text:'いきなり勝てると思うな。戦果を拾ったら逃げろ。'});
 assert.equal(STAGES[0].introLines.length,4);
});
