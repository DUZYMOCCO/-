import test from 'node:test';
import assert from 'node:assert/strict';
import { storage } from '../../common/js/storage.js';
import { STAGES } from '../js/data.js?v=13';
import { OboroApp } from '../js/ui.js?v=64';
import { BattleWorld } from '../js/world.js?v=53';
import { createInitialSave } from '../js/rules.js?v=46';
import { createSlotStore } from '../js/save-slots.js?v=14';
import { MAP_NODES, getLocationScene } from '../js/story.js';

function element() {
  const active = new Set();
  return { textContent: '', className: '', children: [], disabled: false, style: {},
    classList: {
      add: name => active.add(name), remove: name => active.delete(name), contains: name => active.has(name),
      toggle(name, force) { force ??= !active.has(name); if (force) active.add(name); else active.delete(name); }
    },
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); },
    setAttribute(){}, focus(){},
  };
}

function fixture(t) {
  const prior = { doc: globalThis.document, win: globalThis.window, option: globalThis.Option, score: storage.setHighScore };
  const highs = [];
  globalThis.document = { createElement: element };
  globalThis.window = { addEventListener(){}, removeEventListener(){} };
  globalThis.Option = function(text, value) { this.textContent = text; this.value = value; };
  storage.setHighScore = (...args) => highs.push(args);
  t.after(() => {
    globalThis.document = prior.doc; globalThis.window = prior.win; globalThis.Option = prior.option;
    storage.setHighScore = prior.score;
  });
  const raw = new Map(), writes = [];
  const backend = {
    readKey(key) { return { ok: true, raw: raw.get(key) ?? null }; },
    writeKey(key, value) { writes.push([key,value]); raw.set(key,value); return true; },
  };
  const store = createSlotStore(backend, { now: () => '2027-01-02T01:02:03.000Z' });
  const base = createInitialSave('soldier', 35);
  base.merit = 30;
  base.materials.forgeScrap = 2;
  const initial = store.commitNew(2, base);
  assert.ok(initial.ok);
  const title = element();
  const nodes = new Map([['#ob-res-title',title]]);
  const node = sel => { if (!nodes.has(sel)) nodes.set(sel, element()); return nodes.get(sel); };
  const to = [];
  const app = Object.assign(Object.create(OboroApp.prototype), {
    save: initial.session.save, activeSlotId: 2, slotSession: initial.session, slotStore: store, battleSlotId: 2,
    useSlotWriteLock: false, pendingBattleResult: null, appliedBattleResult: null, keys: new Set(),
    container: {querySelector: node}, el: { modalResult: element(), modalPause: element(), screens: {battle:element()} },
    showScreen(which) { to.push(which); },
    resetAllInputs(){}, updateRetreatControl(){}, scheduleReplay(){}, drawReplay(){}, renderer:{render(){}},
    replayBuffer: { total: 2, frames: () => [{ at: 0, view: {allies: []} }, { at:1, view:{allies:[]} }] },
    startStage(id, meta) {
      this.activeBattleMeta = meta;
      const world = new BattleWorld(STAGES[id-1], this.save, {meta,
        onFinish: result => this.onBattleFinish(result),
      });
      this.world = world;
      world.startPlaying();
    },
  });
  const town = MAP_NODES[0];
  const action = getLocationScene(town.id, 'day', app.save).actions.find(a => a.kind === 'battle');
  assert.ok(action);
  const before = () => JSON.stringify([...raw]);
  const enter = () => {
    const original = before();
    assert.equal(app.handleLocationAction(town,'day',action), true);
    assert.equal(before(), original, 'clicking the map battle choice is not a save');
    return app.world;
  };
  return {app, raw, writes, highs, title, node, store, backend, initial, to, town, action, before, enter };
}

function partialCombat(w) {
  w.battleMerit = 80;
  w.pickedLoot = { forgeScrap: 3 };
  w.kills = 6;
  w.maxCombo = 5;
  w.classMeritCredit.landed.add('xp');
  const [lost, living] = w.allies.filter(a => a.isPeer);
  lost.alive = false;
  lost.hp = 0;
  living.battleKills = 5;
  living.masteryEarned.heal = 10;
  return [lost,living];
}

test('map battle -> death -> replay -> retry reloads the exact checkpoint; zero writes and no progression', t => {
  const f = fixture(t), checkpoint = f.before(), w = f.enter();
  partialCombat(w);
  w.damagePlayer(10000);
  assert.equal(w.result.nextSave,null);
  assert.equal(w.result.earnedMerit,0);
  assert.equal(f.title.textContent,'討死');
  assert.match(f.node('#ob-res-casualties').children[0].textContent,/最後のセーブ/);
  assert.equal(f.node('#ob-res-save').classList.contains('oboro-hidden'),true);
  assert.equal(f.node('#ob-res-ending').classList.contains('oboro-hidden'),true);
  assert.equal(f.node('#ob-res-class-merit').textContent,'');
  assert.equal(f.before(), checkpoint);
  f.app.saveBattleResult(w.result);
  f.app.retryBattleSave();
  f.app.openReplay();
  assert.ok(f.app.replaySession);
  f.app.closeReplay();
  assert.equal(f.before(), checkpoint);
  // Simulate an accidental in-memory mutation: the retry must actually READ before building the world.
  f.app.save = {...f.app.save, merit:999, roster:[]};
  assert.equal(f.app.retryBattleFromResult(), true);
  assert.equal(f.app.save.merit,30);
  assert.equal(f.app.save.roster.length,12);
  assert.deepEqual(f.store.readSlot(2).save,f.initial.session.save);
  assert.equal(f.before(),checkpoint);
  assert.equal(f.highs.length,0);
});

test('immediate battle abandon through the pause confirmation never writes progress', t => {
  const f = fixture(t), checkpoint = f.before(), w = f.enter();
  partialCombat(w);
  w.togglePause();
  assert.equal(f.app.showAbandonConfirm('camp'),true);
  assert.equal(f.app.confirmAbandon(),true);
  assert.deepEqual(f.to,['camp']);
  assert.equal(f.before(),checkpoint);
  assert.equal(f.app.world,null);
  assert.deepEqual(f.app.save,f.initial.session.save);
  assert.equal(f.highs.length,0);
});

test('a lethal hit during departure does not settle even if the timer had just expired', t => {
  const f = fixture(t), checkpoint = f.before(), w = f.enter();
  partialCombat(w);
  w.player.hp = 5;
  assert.equal(w.requestRetreat(),true);
  w.finishBattle('retreat');
  assert.equal(w.result,null, 'cannot settle before 10 active seconds');
  w.retreatTimer = .05;
  w.updateEnemies = () => w.damagePlayer(10000);
  w.update(.05);
  assert.equal(w.state,'defeat');
  assert.equal(w.result.retreatFailed,true);
  assert.equal(f.title.textContent,'討死・撤退失敗');
  assert.equal(f.before(),checkpoint);
  assert.equal(f.highs.length,0);
});

test('successful 10s withdrawal writes once and preserves only battle earnings and casualties', t => {
  const f = fixture(t), w = f.enter();
  partialCombat(w);
  w.player.hp = 10;
  assert.equal(w.requestRetreat(),true);
  w.updatePlayer = () => {};
  w.updateAllies = () => {};
  w.updateEnemies = () => {};
  for (let i = 0; i < 199; i++) w.update(.05);
  assert.equal(w.state,'playing');
  assert.equal(f.store.readSlot(2).revision,1);
  w.update(.05);
  assert.equal(w.state,'retreat');
  assert.equal(f.title.textContent,'撤退成功');
  const durable = f.store.readSlot(2);
  assert.equal(durable.revision,2);
  assert.equal(durable.save.merit,30+83);
  assert.equal(durable.save.materials.forgeScrap,5);
  assert.equal(durable.save.roster.length,11);
  assert.equal(durable.save.clearedStages.length,0);
  assert.equal(durable.save.battlesSurvived,1);
  assert.deepEqual(durable.save.story, {
    ...f.initial.session.save.story,
    unlockedNodes: ['katsura', 'kaido'],
  }, 'retreat opens only the road; no flags, clues or recorded victory');
  assert.ok(f.node('#ob-res-casualties').children.some(row => row.textContent === '生存 +1戦'));
  assert.ok(f.node('#ob-res-casualties').children.some(row => row.textContent === '街道と関への道が開いた'));
  f.app.saveBattleResult(w.result);
  assert.equal(f.store.readSlot(2).raw,durable.raw);
  assert.equal(f.highs.length,1);
});

test('victory banks the first clear and applies story flags and evidence in the very same write', t => {
  const f = fixture(t), w = f.enter();
  partialCombat(w);
  w.finishBattle(true);
  const durable = f.store.readSlot(2);
  assert.equal(durable.revision,2);
  assert.equal(durable.save.battlesSurvived,1);
  assert.ok(durable.save.merit > 30+83);
  assert.equal(durable.save.materials.forgeScrap,5);
  assert.ok(durable.save.clearedStages.includes(w.stage.id));
  assert.ok((f.action.clues || []).every(c => durable.save.story.clues.includes(c)));
  for (const [k,v] of Object.entries(f.action.flags || {})) assert.equal(durable.save.story.flags[k],v);
  assert.ok(durable.save.story.unlockedNodes.includes(f.action.unlockNode || f.town.nextNodeId));
  f.app.onBattleFinish(w.result);
  f.app.saveBattleResult(w.result);
  assert.equal(f.store.readSlot(2).raw,durable.raw);
  assert.equal(f.highs.length,1);
});

test('a different tab can advance the same slot; rollback reads that save and never overwrites or restarts on stale metadata', t => {
  const f = fixture(t), w = f.enter();
  const updated = f.store.commit(f.initial.session,{...f.initial.session.save, merit:123});
  assert.ok(updated.ok);
  const raw = f.before();
  w.damagePlayer(10000);
  assert.equal(f.app.retryBattleFromResult(),false);
  assert.equal(f.app.world,null);
  assert.equal(f.app.save.merit,123);
  assert.match(f.app.skillNotice,/最新セーブ/);
  assert.equal(f.before(),raw);
});

test('an older tab cannot settle a win over a changed slot', t => {
  const f = fixture(t), w = f.enter();
  assert.ok(f.store.commit(f.initial.session,{...f.initial.session.save,merit:123}).ok);
  const raw=f.before();
  w.finishBattle(true);
  assert.equal(f.app.pendingBattleResult,w.result);
  assert.equal(f.before(),raw);
  f.app.retryBattleSave();
  assert.equal(f.before(),raw);
  assert.equal(f.highs.length,0);
});
