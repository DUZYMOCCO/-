import test from 'node:test';
import assert from 'node:assert/strict';
import { OboroApp } from '../js/ui.js';

function fixture() {
  const app = Object.create(OboroApp.prototype);
  app.activeSlotId = 1;
  app.slotSession = {};
  app.save = { roster: [{ id: 'peer-1', specialization: null }] };
  const ref = { type: 'peer', id: 'peer-1' };
  const choice = { id: 'guard', label: '防御の道', save: app.save, slot: 1, session: app.slotSession };
  app.specializationView = { ref, choice };
  app.container = { querySelector: () => ({ focus() {} }) };
  app.runSlotMutation = action => action();
  app.renderSpecialization = () => {};
  app.renderPeerDetail = () => {};
  app.saveFailureNotice = fallback => fallback;
  app.renderCamp = () => {};
  app.specializationSave = (target, id) => {
    assert.deepEqual(target, ref);
    return { ...app.save, roster: [{ ...app.save.roster[0], specialization: id }] };
  };
  return app;
}

test('choosing a peer path sends one immutable camp transaction, after confirmation only', async () => {
  const app = fixture();
  const before = app.save;
  let writes = 0;
  app.saveToActiveSlot = save => {
    ++writes;
    assert.equal(save.roster[0].specialization, 'guard');
    return true;
  };
  assert.equal(await app.confirmSpecialization(),true);
  assert.equal(await app.confirmSpecialization(),false);
  assert.equal(writes,1);
  assert.equal(before.roster[0].specialization,null);
  assert.equal(app.save.roster[0].specialization,'guard');
  assert.equal(app.save.specialization,undefined);
});

test('a different slot or a closed sheet cannot commit a stale branch confirmation', async () => {
  for (const change of [
    app => { app.activeSlotId = 2; },
    app => { app.slotSession = {}; },
    app => { app.specializationView = null; },
  ]) {
    const app = fixture();
    app.saveToActiveSlot = () => assert.fail('stale operation wrote');
    app.runSlotMutation = action => { change(app); return action(); };
    assert.equal(await app.confirmSpecialization(),false);
    assert.equal(app.save.roster[0].specialization,null);
  }
});

test('an unavailable path or storage failure never becomes an earned branch', async () => {
  const denied = fixture();
  denied.specializationSave = () => null;
  denied.saveToActiveSlot = () => assert.fail('unavailable path wrote');
  assert.equal(await denied.confirmSpecialization(),false);
  assert.equal(denied.save.roster[0].specialization,null);
  const failure = fixture();
  let writes = 0;
  failure.saveToActiveSlot = () => { ++writes; return false; };
  assert.equal(await failure.confirmSpecialization(),false);
  assert.equal(await failure.confirmSpecialization(),false);
  assert.equal(writes,1);
  assert.equal(failure.save.roster[0].specialization,null);
  assert.match(failure.specializationView.notice,/保存できません/);
});

test('confirming an art spends the shared seal once and grants only the chosen peer', async () => {
  const app = fixture();
  app.save.materials = { secretSeal: 1 };
  const before = app.save;
  const id = 'guard-art';
  Object.assign(app.specializationView.choice, { kind: 'master', id, label: '奥義' });
  app.specializationSave = () => assert.fail('art used the class-up writer');
  app.masterySave = (ref, choice) => {
    assert.equal(ref.id, 'peer-1');
    assert.equal(choice, id);
    return { ...app.save, materials: { secretSeal: 0 }, roster: [{ ...app.save.roster[0], secretArt: id }] };
  };
  let writes = 0;
  app.saveToActiveSlot = () => { writes++; return true; };
  assert.equal(await app.confirmSpecialization(),true);
  assert.equal(await app.confirmSpecialization(),false);
  assert.equal(writes,1);
  assert.equal(before.materials.secretSeal,1);
  assert.equal(app.save.materials.secretSeal,0);
  assert.equal(app.save.roster[0].secretArt,id);
  assert.equal(app.save.secretArt,undefined);
});

test('save rejection after art preview preserves both the seal and the unlearned state', async () => {
  const app = fixture();
  app.save.materials = { secretSeal: 1 };
  Object.assign(app.specializationView.choice, { kind: 'master', id: 'guard-art', label: '奥義' });
  app.masterySave = () => ({ ...app.save, materials: { secretSeal: 0 }, secretArt:'guard-art' });
  app.saveToActiveSlot = () => false;
  assert.equal(await app.confirmSpecialization(),false);
  assert.equal(app.save.materials.secretSeal,1);
  assert.equal(app.save.secretArt,undefined);
  assert.match(app.specializationView.notice,/奥義と所持品は変わっていません/);
});
