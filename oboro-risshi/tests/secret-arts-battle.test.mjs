import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/data.js';
import { BattleWorld } from '../js/world.js';
import { createInitialSave, computeDamage } from '../js/rules.js';
import { SECRET_ARTS } from '../js/secret-arts.js';
import { earnedSpecializations } from '../js/specialization.js';

const setup = (branch, enabled = true) => {
  const art = SECRET_ARTS[branch];
  const w = new BattleWorld(STAGES[0], {
    ...createInitialSave(art.classId, 42), specialization: branch, ...(enabled ? { secretArt: art.id } : {}),
  });
  w.state = 'playing'; w.enemies = []; w.rifts = []; w.allies = [];
  return w;
};
const foe = (w,x,y=0,type='ashigaru') => w.spawnEnemy(type,w.player.x+x,w.player.y+y);
const friend = (w,id,x,hp) => ({ id, x:w.player.x+x, y:w.player.y, hp, maxHp:100, alive:hp>0 });
function hit(w,e,kind,amount,who = 'player') {
  w.applyEnemyDamage(e, computeDamage({ baseDamage:amount, kind:kind === 'spirit' ? 'spirit' : 'physical',
    targetIsYokai:e.isYokai, targetWard:e.ward, targetBroken:e.brokenTimer>0 }),0,0,who,kind);
}
const arrow = w => w.resolveHeroPrimaryRelease({type:'arrow',facingX:1,angle:0});

test('secret arts hydrate only an earned matching branch, on hero and real companions', () => {
  const save = {...createInitialSave('archer',42), specialization:'marksman', secretArt:'craneFan'};
  const peer = save.roster.find(x=>x.weapon === 'bow');
  Object.assign(peer, {specialization:'volley',secretArt:'craneFan'});
  const w = new BattleWorld(STAGES[0],save);
  assert.equal(w.player.secretArt, undefined);
  const a = w.allies.find(x=>x.peerId === peer.id);
  assert.equal(a.secretArt,'craneFan');
  w.state='playing';
  const e=foe(w,80);
  w.resolveAllyBasicAttack(a,e,20,0);
  assert.equal(w.projectiles.length,5);
  assert.ok(w.projectiles.every(shot=>shot.owner===a));
  assert.equal(a.secretArtReadyAt,9);
});

test('crimson sweep waits for real reachable collateral and never chains practice or its own cooldown', () => {
  const w=setup('assault'), main=foe(w,36);
  hit(w,main,'melee',15);
  assert.equal(w.player.secretArtReadyAt,undefined);
  const n=foe(w,125), far=foe(w,225), start=n.hp;
  hit(w,main,'melee',15);
  assert.ok(n.hp<start); assert.equal(far.hp,far.maxHp);
  assert.equal(earnedSpecializations(w.player).assault,1);
  const after=n.hp;
  hit(w,main,'melee',6);
  assert.equal(n.hp,after); assert.equal(w.player.secretArtReadyAt,8);
  w.time=100;
  assert.equal(w.useSecretArt(w.player,'melee-hit',{target:main,amount:10}),false,'wall time is not active combat time');
  w.state='paused'; w.specializationTime=8;
  assert.equal(w.useSecretArt(w.player,'melee-hit',{target:main,amount:10}),false);
});

test('iron bastion only triggers after nonfatal enemy melee and its two charges expire', () => {
  const w=setup('guard'), e=foe(w,35);
  const a=friend(w,'near',35,100), b=friend(w,'far',150,100);
  w.allies=[a,b];
  w.damagePlayer(10,null,0,38);
  assert.equal(w.player.secretArtReadyAt,undefined);
  w.player.invuln=0;
  w.damagePlayer(10,e);
  assert.equal(w.player.secretShieldCharges,2); assert.equal(a.secretShieldCharges,2);
  assert.equal(b.secretShieldCharges,undefined);
  assert.equal(w.mitigateClassHit(a,100),45);
  assert.equal(a.secretShieldCharges,1);
  w.specializationTime=5;
  assert.equal(w.mitigateClassHit(a,100),100);
  const doomed=setup('guard'), killer=foe(doomed,25); doomed.player.hp=1;
  doomed.damagePlayer(50,killer);
  assert.notEqual(doomed.state,'playing');
  assert.equal(doomed.player.secretArtReadyAt,undefined);
});

test('piercing moon grants exactly two extra penetrations on a real arrow release', () => {
  const w=setup('marksman');
  const boosted=arrow(w), ordinary=arrow(w);
  assert.equal(boosted.classUpArrow.remaining,ordinary.classUpArrow.remaining+2);
  assert.equal(boosted.classUpArrow.damageRatio,.72);
  assert.equal(w.player.secretArtReadyAt,11);
  w.specializationTime=11;
  assert.equal(arrow(w).classUpArrow.remaining,4);
});

test('crane fan sends five independent paths then returns to three until ready', () => {
  const w=setup('volley'), shot=arrow(w);
  assert.equal(w.projectiles.length,5);
  assert.equal(new Set(w.projectiles.map(p=>p.vy)).size,5);
  assert.equal(w.projectiles.filter(p=>p.dmg<shot.dmg).length,2);
  arrow(w); assert.equal(w.projectiles.length,8);
});

test('demon cascade waits for a real ward break and reaches new yokai wards, not bodies', () => {
  const w=setup('fury'), e=foe(w,38,0,'oni_minor'), next=foe(w,150,0,'oni_minor'), human=foe(w,115);
  e.ward=100;
  hit(w,e,'spirit',4);
  assert.equal(w.player.secretArtReadyAt,undefined);
  // Isolate the extra art from the short base chain, which was just used.
  e.ward=2; w.player.specializationReadyAt=999; next.ward=48; const before=next.hp;
  hit(w,e,'spirit',55);
  assert.equal(next.ward,22);
  assert.equal(next.hp,before);
  assert.equal(human.hp,human.maxHp);
  assert.equal(w.player.secretArtReadyAt,10);
});

test('returning spring spreads a real ally heal, not self-healing, full HP or revival', () => {
  const a=setup('heal'), b=setup('heal',false);
  for (const w of [a,b]) {
    w.player.spirit=w.player.maxSpirit;
    w.allies=[friend(w,'anchor',28,5),friend(w,'other',50,4),friend(w,'full',77,100),friend(w,'fallen',40,0)];
    assert.ok(w.triggerBarrier());
    assert.equal(w.allies[2].hp,100); assert.equal(w.allies[3].hp,0);
  }
  assert.ok(a.allies[1].hp>b.allies[1].hp);
  assert.equal(a.player.secretArtReadyAt,13);
  const no=setup('heal'); no.player.hp=4; no.player.spirit=no.player.maxSpirit;
  no.triggerBarrier(); assert.equal(no.player.secretArtReadyAt,undefined);
});

test('eightfold aegis shields up to five, taking only three reduced attacks per member', () => {
  const w=setup('ward'); w.player.spirit=w.player.maxSpirit;
  w.allies=Array.from({length:7},(_,i)=>friend(w,'a'+i,12+i*12,100));
  w.triggerBarrier();
  assert.equal(w.player.secretShieldCharges,3);
  assert.equal(w.allies.filter(a=>a.secretShieldCharges===3).length,4);
  const m=w.allies[0];
  for (let i=0;i<3;i++) assert.equal(w.mitigateClassHit(m,100),58);
  assert.equal(m.secretShieldCharges,0);
  assert.equal(m.specializationShieldCharges,2);
  assert.equal(w.mitigateClassHit(m,100),40,'existing two-hit cover remains underneath');
});

test('shadow mine extends a real single-use seal without triggering other seals', () => {
  const w=setup('trap'), target=foe(w,15), other=foe(w,69), far=foe(w,130);
  assert.ok(w.triggerSecondary());
  assert.equal(w.caltrops.length,1);
  w.updateTraps(.01);
  assert.ok(target.hp<target.maxHp);
  assert.ok(other.hp<other.maxHp);
  assert.equal(far.hp,far.maxHp);
  assert.equal(w.player.secretArtReadyAt,10);
  const current=other.hp;
  w.updateTraps(.01);
  assert.equal(other.hp,current);
});

test('still moon affects fresh nearby foes without damage and leaves already hindered foes alone', () => {
  const w=setup('bind'), trigger=foe(w,32), fresh=foe(w,100), prior=foe(w,50), far=foe(w,134);
  prior.slowTimer=2; prior.slowFactor=.7;
  const hp=fresh.hp;
  hit(w,trigger,'throw',6);
  assert.equal(fresh.disruptedTimer,.95);
  assert.equal(prior.disruptedTimer,0);
  assert.equal(far.disruptedTimer,0);
  assert.equal(fresh.hp,hp);
  assert.equal(w.player.secretArtReadyAt,11);
});

