import test from 'node:test';
import assert from 'node:assert/strict';
import { startGatePuzzle, openGateDoor } from '../js/gate-puzzle.js';
import { getLocationScene, applyStoryAction } from '../js/story.js';
import { createInitialSave } from '../js/rules.js';

const choose = (state, ...doors) => doors.reduce(openGateDoor, state);

test('through three rooms, bell before passage and orders before exit', () => {
  const initial = startGatePuzzle();
  assert.equal(choose(initial, 'front').room, 0);
  assert.equal(choose(initial, 'stall').room, 0);
  assert.equal(choose(initial, 'store', 'passage').room, 1);
  const finalRoom = choose(initial, 'store', 'bell', 'passage');
  assert.equal(finalRoom.room, 2);
  assert.equal(choose(finalRoom, 'exit').cleared, false);
  assert.equal(choose(finalRoom, 'orders', 'quarters', 'exit').cleared, false);
  const done = choose(finalRoom, 'orders', 'exit');
  assert.equal(done.cleared, true);
  assert.equal(openGateDoor(done, 'quarters'), done);
});

test('solution opens the route without combat and cannot farm the same reward twice', () => {
  const save = createInitialSave();
  const act = getLocationScene('kaido', 'day', save).actions.find(a => a.kind === 'puzzle');
  assert.ok(act);
  assert.equal(getLocationScene('kaido', 'night', save).actions.some(a => a.kind === 'puzzle'), false);
  const action = { ...act, receiptKey: 'story:kaido:day:gate_infiltration' };
  const after = applyStoryAction(save, action);
  assert.equal(after.story.flags.gateInfiltrated, true);
  assert.ok(after.story.unlockedNodes.includes('kaji'));
  assert.deepEqual(after.clearedStages, []);
  assert.equal(after.merit - save.merit, 45);
  assert.equal(applyStoryAction(after, action).merit, after.merit);
});
