import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { STAGES } from '../js/data.js?v=13';
import {
  SAVE_VERSION,
  createInitialSave,
  normalizeSave,
  buildStageForTime,
} from '../js/rules.js?v=45';
import {
  MAP_NODES,
  CLUES,
  ENDINGS,
  applyStoryAction,
  getStoryActionOutcome,
  evaluateEnding,
  getLocationScene,
} from '../js/story.js?v=2';
import { validateSaveShape } from '../js/save-slots.js?v=13';

test('save keeps SAVE_VERSION 5 and initializes/migrates story state safely', () => {
  assert.equal(SAVE_VERSION, 5);
  const fresh = createInitialSave();
  assert.equal(fresh.version, 5);
  assert.equal(fresh.story.timeOfDay, 'day');
  assert.deepEqual(fresh.story.unlockedNodes, ['katsura']);
  assert.deepEqual(fresh.story.clues, []);

  // Legacy v5 save without story field migrates clearedStages into unlockedNodes
  const legacy = { ...fresh, clearedStages: [1, 2] };
  delete legacy.story;
  const migrated = normalizeSave(legacy);
  assert.ok(migrated.story.unlockedNodes.includes('katsura'));
  assert.ok(migrated.story.unlockedNodes.includes('kaido'));
  assert.ok(migrated.story.unlockedNodes.includes('kaji'));
  assert.equal(validateSaveShape(migrated).ok, true);

  // Corrupt non-object story is rejected by save-slots shape validation
  assert.equal(validateSaveShape({ ...fresh, story: 'broken' }).ok, false);
  assert.equal(validateSaveShape({ ...fresh, story: ['bad'] }).ok, false);
});

test('buildStageForTime switches between day human army and night yokai army', () => {
  const dayStage = buildStageForTime(STAGES[0], 'day');
  assert.equal(dayStage.timeOfDay, 'day');
  assert.equal(dayStage.theme, 'daylight');
  assert.equal(dayStage.yokaiTag, '昼の正規軍');

  const dayRiver = buildStageForTime(STAGES[1], 'day');
  assert.equal(dayRiver.theme, 'fog_river');

  const nightTemple = buildStageForTime(STAGES[0], 'night');
  assert.equal(nightTemple.timeOfDay, 'night');
  assert.equal(nightTemple.theme, 'night_temple');
  assert.equal(nightTemple.yokaiTag, '夜の妖魔');
  const nightTypes = new Set(nightTemple.waves.flatMap(w => w.spawns.map(s => s.type)));
  assert.ok(!nightTypes.has('ashigaru'));
  assert.ok(nightTypes.has('gaki'));

  assert.equal(buildStageForTime(STAGES[3], 'night').theme, 'crimson_pass');
  assert.equal(buildStageForTime(STAGES[4], 'night').theme, 'hyakki_gate');
});

test('non-combat actions unlock next nodes and record clues without winning battles', () => {
  let save = createInitialSave();
  assert.equal(MAP_NODES.length, 5);
  assert.equal(Object.keys(CLUES).length, 8);

  const scene = getLocationScene('katsura', 'day', save);
  assert.ok(scene.actions.length >= 2);
  const evacuate = scene.actions.find(a => a.kind !== 'battle');
  assert.ok(evacuate, 'katsura day should offer a non-combat action');

  save = applyStoryAction(save, evacuate);
  assert.ok(save.story.unlockedNodes.includes('kaido'));
  assert.ok(save.story.clues.length >= 1);
  assert.equal(save.clearedStages.length, 0);
});

test('all four endings are reachable through evaluateEnding', () => {
  assert.equal(Object.keys(ENDINGS).length, 4);
  const base = createInitialSave();

  const iron = evaluateEnding({ ...base, clearedStages: [5], story: { ...base.story, clues: Object.keys(CLUES) } }, 'iron');
  assert.equal(iron.id, 'iron_age');

  const quiet = evaluateEnding({ ...base, story: { ...base.story, clues: Object.keys(CLUES) } }, 'quiet');
  assert.equal(quiet.id, 'quiet_blind');

  const dawn = evaluateEnding(
    {
      ...base,
      story: {
        ...base.story,
        clues: ['silent_bell', 'fathers_past', 'shadow_voice', 'monk_rumor', 'mio_confession'],
        flags: { savedVillagers: true, mioConfessed: true },
      },
    },
    'auto',
  );
  assert.equal(dawn.id, 'noisy_dawn');

  const embers = evaluateEnding(base, 'auto');
  assert.equal(embers.id, 'rashomon_embers');
});

test('sw-assets manifest lists story.js and matches v80 / 0.13.14', async () => {
  const context = { self: {} };
  vm.runInNewContext(await readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'), context);
  const meta = context.self.GAME_ASSETS['oboro-risshi'];
  assert.equal(meta.version, 'v80');
  assert.equal(meta.gameVersion, '0.13.14');
  assert.ok(meta.files.includes('js/story.js'));
  assert.ok(meta.files.includes('js/yokai-night.js'));
});

test('journey note reflects committed discoveries, repeats, and no-dialogue paths', () => {
  const fresh = createInitialSave();
  const evacuate = getLocationScene('katsura', 'day', fresh).actions.find(a => a.id === 'evacuate');
  const saved = applyStoryAction(fresh, evacuate);
  const first = getStoryActionOutcome(fresh, saved, evacuate);
  assert.deepEqual(first.clues.map(c => [c.id, c.fresh]), [['fathers_past', true]]);
  assert.equal(first.destination.id, 'kaido');
  assert.equal(first.newRoad, true);
  assert.equal(first.notes.length, 1);
  const repeat = getStoryActionOutcome(saved, applyStoryAction(saved, evacuate), evacuate);
  assert.equal(repeat.clues[0].fresh, false);
  assert.equal(repeat.newRoad, false);
  assert.deepEqual(repeat.notes, []);
  const noCommit = getStoryActionOutcome(fresh, fresh, evacuate);
  assert.deepEqual(noCommit.clues, []);
  assert.equal(noCommit.destination, null);
  assert.equal(noCommit.merit, 0);
  const leave = getLocationScene('katsura', 'day', saved).actions.find(a => a.id === 'leave');
  const revisit = getStoryActionOutcome(saved, applyStoryAction(saved, leave), leave);
  assert.deepEqual(revisit.clues, []);
  assert.equal(revisit.destination.id, 'kaido');
  assert.equal(revisit.newRoad, false);
});
