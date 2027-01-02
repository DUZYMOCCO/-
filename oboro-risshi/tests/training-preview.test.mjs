import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSave, computePlayerStats } from '../js/rules.js?v=44';
import { OboroApp, trainingPreview } from '../js/ui.js?v=60';

test('training preview is pure and shows a 武 upgrade changing 法 and HP at the harmony boundary', () => {
  const save = createInitialSave('soldier');
  save.points = 10;
  save.skills.hou_spirit = 1;
  const unchanged = structuredClone(save);
  const preview = trainingPreview(save, 'bu_blade');
  assert.deepEqual(save, unchanged);
  assert.equal(preview.cost, 1);
  assert.equal(preview.points, 9);
  assert.deepEqual(preview.rows[0].slice(1), ['0／1','1／1']);
  assert.deepEqual(preview.rows[1].slice(1), ['調和','武法合一']);
  const [oldStats,newStats] = [save,preview.save].map(computePlayerStats);
  for (const key of ['maxHp','slashDmg','talismanDmg']) {
    assert.notEqual(oldStats[key],newStats[key]);
    assert.ok(preview.rows.some(([,before,after]) => before === String(oldStats[key]) && after === String(newStats[key])));
  }
  save.points=0;
  assert.equal(trainingPreview(save, 'bu_blade'),null);
});

function transactionFixture() {
  const app = Object.create(OboroApp.prototype);
  app.save = { ...createInitialSave('soldier'), points: 10 };
  app.slotSession = {};
  app.activeSlotId = 1;
  app.trainingSelection = { save: app.save, session: app.slotSession, slot: 1, skillId:'bu_blade' };
  app.runSlotMutation = action => action();
  app.closeTrainingPreview = () => { app.trainingSelection = null; };
  app.container = {querySelector:()=>null};
  app.renderCamp = () => {};
  return app;
}

test('confirmation cannot spend from another slot after the preview opens', () => {
  const app = transactionFixture();
  app.activeSlotId = 2;
  app.saveToActiveSlot = () => assert.fail('stale view wrote to different slot');
  assert.equal(app.confirmTrainingPreview(),false);
  assert.equal(app.save.points,10);
  assert.equal(app.trainingSelection,null);
});

test('rejected save keeps training points and progress, without retrying automatically', () => {
  const app = transactionFixture();
  let writes=0;
  app.saveToActiveSlot = () => { app.lastSaveReason = 'stale'; ++writes; return false; };
  assert.equal(app.confirmTrainingPreview(),false);
  assert.equal(app.confirmTrainingPreview(),false);
  assert.equal(writes,1);
  assert.equal(app.save.points,10);
  assert.equal(app.save.skills.bu_blade,0);
  assert.match(app.skillNotice,/別のタブ/);
});

test('successful confirmations retain the sheet and refresh its save session one level at a time', () => {
  const app = transactionFixture();
  app.save.points = 2;
  const levels = [];
  app.renderTrainingPreview = preview => levels.push(preview?.level ?? null);
  app.closeTrainingPreview = () => assert.fail('a successful spend closed the sheet');
  let writes = 0;
  app.saveToActiveSlot = () => { app.slotSession = { revision: ++writes }; return true; };
  assert.equal(app.confirmTrainingPreview(), true);
  assert.equal(app.trainingSelection.session, app.slotSession);
  assert.equal(app.trainingSelection.save, app.save);
  assert.equal(app.save.skills.bu_blade, 1);
  assert.equal(app.confirmTrainingPreview(), true);
  assert.equal(app.save.skills.bu_blade, 2);
  assert.equal(app.save.points, 0);
  assert.equal(app.confirmTrainingPreview(), false);
  assert.equal(writes, 2);
  assert.deepEqual(levels, [2, null, null]);
});
