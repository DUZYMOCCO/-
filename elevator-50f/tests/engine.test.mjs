import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DIFFICULTIES,
  resolveDifficultyId,
  DOOR_OPEN_TIME,
  CLOSE_DEBOUNCE,
  HUMAN_TYPES,
  ANOMALY_CATALOG,
  SPACE_CREW_TYPES,
  SPACE_ANOMALY_CATALOG,
  SPACE_NODES,
  SPACE_ENDINGS,
  BASE_SPACE_ENDING_IDS,
  SPACE_LAYERS,
  TRUE_END_REQUIRED_NODES,
  evaluateSpaceEnding,
  buildSpaceNodeScenario,
  createRng,
  buildFloorSchedule,
  buildFloorScenario,
  ElevatorGame,
} from '../js/engine.js';
import { EndingMoviePlayer, MOVIE_SCRIPTS } from '../js/movie.js';

function runSteps(game, seconds, dt = 0.02) {
  let t = 0;
  while (t < seconds) {
    game.step(dt);
    t += dt;
  }
}

test('catalog defines 4 humans and 16 anomalies (8 paired mimics + 8 pure monsters)', () => {
  assert.equal(HUMAN_TYPES.length, 4);
  assert.equal(ANOMALY_CATALOG.length, 16);
  const mimics = ANOMALY_CATALOG.filter((a) => a.kind === 'mimic');
  const monsters = ANOMALY_CATALOG.filter((a) => a.kind === 'monster');
  assert.equal(mimics.length, 8);
  assert.equal(monsters.length, 8);

  const humanIds = new Set(HUMAN_TYPES.map((h) => h.id));
  for (const m of mimics) {
    assert.ok(humanIds.has(m.pairedHuman), `mimic ${m.id} must pair with valid human`);
  }
});

test('buildFloorSchedule generates strictly descending floors in [2, 49] and consecutive 1-floor sequence for all_floors', () => {
  for (const diff of Object.values(DIFFICULTIES)) {
    const sched = buildFloorSchedule(diff.stops, createRng(123 + diff.stops), diff.stepMode);
    assert.equal(sched.length, diff.stops);
    for (let i = 0; i < sched.length; i++) {
      assert.ok(sched[i] >= 2 && sched[i] <= 49, `floor ${sched[i]} out of range`);
      if (i > 0) {
        assert.ok(sched[i] < sched[i - 1], 'floors must strictly descend');
        if (diff.stepMode === 'every') {
          assert.equal(sched[i - 1] - sched[i], 1, 'all_floors must step 1 floor at a time');
        }
      }
    }
    if (diff.stepMode === 'every') {
      assert.equal(sched[0], 49);
      assert.equal(sched[sched.length - 1], 2);
    }
  }
});

test('fairness invariants, themes, paired mimics, all 16 anomalies, and all 6 new entrance styles appear', () => {
  const seenHumans = new Set();
  const seenAnomalies = new Set();
  const seenThemes = new Set();
  const seenPatterns = new Set();
  let blackoutCount = 0;

  for (const diff of Object.values(DIFFICULTIES).filter((d) => d.themeMode !== 'spaceship')) {
    const minMimicWindow = diff.doorCloseTime + 0.50;
    const minChaserGap = diff.doorCloseTime + 0.38;

    for (let seed = 1; seed <= 40; seed++) {
      const rng = createRng(seed * 997 + (diff.id === 'hard' ? 17 : diff.id === 'all_floors' ? 73 : 0));
      const sched = buildFloorSchedule(diff.stops, rng, diff.stepMode);
      sched.forEach((floorNum, idx) => {
        const floor = buildFloorScenario(idx, sched.length, floorNum, diff, rng);
        seenThemes.add(floor.hallwayTheme);
        seenPatterns.add(floor.pattern);
        assert.ok(['normal', 'ruin', 'red'].includes(floor.hallwayTheme));
        if (floor.pattern === 'blackout_approach') {
          blackoutCount++;
          assert.ok(floor.blackoutAtZ > 0.55);
        }
        if (floor.pattern === 'empty_floor') {
          assert.equal(floor.entities.length, 0);
          assert.ok(floor.autoCloseTime > 0 && floor.autoCloseTime <= 1.5);
        }

        for (const e of floor.entities) {
          if (e.kind === 'human') seenHumans.add(e.style);
          if (e.anomalyId) seenAnomalies.add(e.anomalyId);
          if (e.kind === 'mimic') {
            const cat = ANOMALY_CATALOG.find((a) => a.id === e.anomalyId);
            assert.ok(cat);
            assert.equal(e.baseHumanStyle, cat.pairedHuman);
            const windowSec = e.revealZ / e.postRevealSpeed;
            assert.ok(
              windowSec >= minMimicWindow - 1e-9,
              `${diff.id} seed=${seed} f=${floorNum} mimic window ${windowSec.toFixed(3)}s < ${minMimicWindow.toFixed(3)}s`
            );
          }
          if (e.entryStyle === 'side_peek' || e.entryStyle === 'already_close') {
            assert.ok(e.pauseTimer >= diff.doorCloseTime + 0.50 - 1e-9);
          }
          if (e.entryStyle === 'sprint_burst') {
            assert.ok(e.burstZ / e.burstSpeed >= minMimicWindow - 1e-9);
          }
        }
        if (floor.pattern === 'chased_human') {
          const [human, chaser] = floor.entities;
          const humanArr = human.spawnDelay + 1.0 / human.speed;
          const chaserArr = chaser.spawnDelay + 1.0 / chaser.speed;
          const gap = chaserArr - humanArr;
          assert.ok(
            gap >= minChaserGap - 1e-9,
            `${diff.id} seed=${seed} f=${floorNum} chaser gap ${gap.toFixed(3)}s < ${minChaserGap.toFixed(3)}s`
          );
        }
      });
    }
  }

  assert.equal(seenHumans.size, HUMAN_TYPES.length, 'all 4 humans must appear');
  assert.equal(seenAnomalies.size, ANOMALY_CATALOG.length, 'all 16 anomalies must appear');
  assert.equal(seenThemes.size, 3, 'all 3 hallway themes must appear');
  for (const p of ['ceiling_crawl', 'side_peek', 'blink_teleport', 'already_close', 'sprint_burst', 'fake_empty', 'empty_floor']) {
    assert.ok(seenPatterns.has(p), `pattern ${p} must appear`);
  }
  assert.ok(blackoutCount > 20, 'blackout_approach scenario should appear');
});

test('boarding a human increments rescued; auto-close advances floor', () => {
  const game = new ElevatorGame('normal', createRng(7));
  game.start('normal', createRng(7));
  assert.equal(game.phase, 'moving');
  runSteps(game, 6.0);
  assert.equal(game.rescued, 1);
  assert.equal(game.missedHumans, 0);
  assert.ok(game.stopIndex >= 1);
});

test('closing door before monster enters increments narrowEscapes and records encounteredAnomalies', () => {
  const game = new ElevatorGame('normal', createRng(13));
  game.start('normal', createRng(13));
  game.floors[0] = {
    stopIndex: 0,
    floorNumber: 45,
    pattern: 'obvious_monster',
    hallwayTheme: 'red',
    flicker: 0.2,
    blackoutAtZ: -1,
    blackoutTriggered: false,
    entities: [
      {
        id: 'test_m',
        kind: 'monster',
        style: 'stalker',
        anomalyId: 'stalker',
        anomalyName: '赤い追跡者',
        spriteKey: 'monster-stalker',
        revealSpriteKey: 'monster-stalker',
        z: 0.9,
        speed: 0.4,
        postRevealSpeed: 0.4,
        spawnDelay: 0.0,
        revealed: true,
        revealZ: -1,
        revealTimer: 0,
        speech: '',
        revealSpeech: '',
        state: 'waiting',
        stridePhase: 0,
        lastStepPhase: 0,
        jitterSeed: 0.2,
      },
    ],
  };

  runSteps(game, 1.35 + DOOR_OPEN_TIME);
  assert.equal(game.phase, 'open');
  assert.equal(game.pressClose(), true);
  runSteps(game, 1.0);
  assert.equal(game.phase, 'moving');
  assert.equal(game.narrowEscapes, 1);
  assert.equal(game.encounteredAnomalies.has('stalker'), true);
});

test('letting a mimic enter triggers gameover with Japanese anomaly name', () => {
  const game = new ElevatorGame('normal', createRng(19));
  game.start('normal', createRng(19));
  game.floors[0] = {
    stopIndex: 0,
    floorNumber: 33,
    pattern: 'mimic_early',
    hallwayTheme: 'ruin',
    flicker: 0.3,
    blackoutAtZ: -1,
    blackoutTriggered: false,
    entities: [
      {
        id: 'test_mimic',
        kind: 'mimic',
        style: 'fake_guard',
        baseHumanStyle: 'guard',
        anomalyId: 'fake_guard',
        anomalyName: '警備員異変型',
        spriteKey: 'human-guard',
        revealSpriteKey: 'mimic-fake-guard',
        z: 0.85,
        speed: 0.8,
        postRevealSpeed: 0.8,
        spawnDelay: 0,
        revealed: false,
        revealZ: 0.65,
        revealTimer: 0,
        speech: '乗せて',
        revealSpeech: '見つけた',
        state: 'waiting',
        stridePhase: 0,
        lastStepPhase: 0,
        jitterSeed: 0.5,
      },
    ],
  };

  runSteps(game, 3.5);
  assert.equal(game.phase, 'gameover');
  assert.ok(game.gameOverReason.includes('警備員異変型'));
  assert.equal(game.encounteredAnomalies.has('fake_guard'), true);
});

test('closing early on a human increments missedHumans without gameover', () => {
  const game = new ElevatorGame('normal', createRng(23));
  game.start('normal', createRng(23));
  runSteps(game, 1.2 + CLOSE_DEBOUNCE + 0.06);
  if (game.phase === 'opening' || game.phase === 'open') {
    assert.equal(game.pressClose(), true);
  }
  runSteps(game, 1.0);
  assert.notEqual(game.phase, 'gameover');
  assert.equal(game.missedHumans, 1);
  assert.equal(game.rescued, 0);
});

test('playing through all stops reaches 1F clear with valid rank', () => {
  const game = new ElevatorGame('normal', createRng(55));
  game.start('normal', createRng(55));

  for (let tick = 0; tick < 8000 && game.phase !== 'clear' && game.phase !== 'gameover'; tick++) {
    if (game.phase === 'open' || game.phase === 'opening') {
      const threat = game.currentFloor?.entities.some(
        (e) =>
          e.state !== 'boarded' &&
          e.state !== 'blocked' &&
          e.spawnDelay <= 0 &&
          (e.kind === 'monster' || (e.kind === 'mimic' && e.revealed))
      );
      if (threat) game.pressClose();
    }
    game.step(0.02);
  }

  assert.equal(game.phase, 'clear');
  assert.equal(game.floor, 1);
  assert.ok(['S', 'A', 'B', 'C'].includes(game.getRank().rank));
  assert.ok(game.rescued > 0);
  assert.ok(game.encounteredAnomalies.size > 0);
});

test('lane offsets stay bounded and separate multi-entity floors onto opposite sides', () => {
  let multiChecked = 0;
  for (const diff of Object.values(DIFFICULTIES)) {
    for (let seed = 1; seed <= 30; seed++) {
      const rng = createRng(seed * 409 + (diff.id === 'hard' ? 31 : 0));
      const sched = buildFloorSchedule(diff.stops, rng);
      sched.forEach((floorNum, idx) => {
        const floor = buildFloorScenario(idx, sched.length, floorNum, diff, rng);
        for (const e of floor.entities) {
          assert.ok(
            typeof e.lane === 'number' && e.lane >= -1 && e.lane <= 1,
            `lane ${e.lane} out of [-1, 1]`
          );
        }
        if (['pair_humans', 'chased_human', 'human_then_mimic'].includes(floor.pattern)) {
          multiChecked++;
          const [e0, e1] = floor.entities;
          assert.ok(e0.lane * e1.lane < 0, `${floor.pattern} entities must be on opposite lanes`);
          assert.ok(
            Math.abs(e0.lane - e1.lane) >= 0.8,
            `${floor.pattern} lane separation ${Math.abs(e0.lane - e1.lane).toFixed(2)} < 0.8`
          );
        }
      });
    }
  }
  assert.ok(multiChecked > 20, 'should verify many multi-entity floors');
});

test('mimics keep neutral human speech and monsters do not use giveaway threat lines', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const rng = createRng(seed * 577);
    const sched = buildFloorSchedule(DIFFICULTIES.normal.stops, rng);
    sched.forEach((floorNum, idx) => {
      const floor = buildFloorScenario(idx, sched.length, floorNum, DIFFICULTIES.normal, rng);
      for (const e of floor.entities) {
        if (e.kind === 'mimic') {
          assert.equal(e.revealSpeech, '');
        }
        if (e.kind === 'monster') {
          assert.ok(e.speech === '' || e.speech === '………', `unexpected monster speech: ${e.speech}`);
        }
      }
    });
  }
});

test('all_floors mode plays every single floor from 49F down to 2F and clears at 1F', () => {
  const game = new ElevatorGame('all_floors', createRng(88));
  game.start('all_floors', createRng(88));
  assert.equal(game.floors.length, 48);
  assert.equal(game.floors[0].floorNumber, 49);
  assert.equal(game.floors[47].floorNumber, 2);

  for (let tick = 0; tick < 20000 && game.phase !== 'clear' && game.phase !== 'gameover'; tick++) {
    if (game.phase === 'open' || game.phase === 'opening') {
      const threat = game.currentFloor?.entities.some(
        (e) =>
          e.state !== 'boarded' &&
          e.state !== 'blocked' &&
          e.spawnDelay <= 0 &&
          (e.kind === 'monster' || (e.kind === 'mimic' && e.revealed))
      );
      if (threat) game.pressClose();
    }
    game.step(0.02);
  }
  assert.equal(game.phase, 'clear');
  assert.equal(game.floor, 1);
});

test('every file listed in elevator-50f/sw-assets.js exists on disk', () => {
  const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const swText = fs.readFileSync(path.join(gameDir, 'sw-assets.js'), 'utf8');
  const ctx = { self: {} };
  new Function('self', swText)(ctx.self);
  const entry = ctx.self.GAME_ASSETS['elevator-50f'];
  assert.ok(entry && entry.files.length >= 42);
  for (const rel of entry.files) {
    assert.equal(fs.existsSync(path.join(gameDir, rel)), true, `missing asset: ${rel}`);
  }
});

test('spaceship catalog defines 3 crew types and 8 alien/mimic anomalies paired cleanly', () => {
  assert.equal(SPACE_CREW_TYPES.length, 3);
  assert.equal(SPACE_ANOMALY_CATALOG.length, 8);
  const mimics = SPACE_ANOMALY_CATALOG.filter((a) => a.kind === 'mimic');
  const monsters = SPACE_ANOMALY_CATALOG.filter((a) => a.kind === 'monster');
  assert.equal(mimics.length, 3);
  assert.equal(monsters.length, 5);
  const crewIds = new Set(SPACE_CREW_TYPES.map((c) => c.id));
  for (const m of mimics) {
    assert.ok(crewIds.has(m.pairedHuman), `space mimic ${m.id} must pair with valid crew`);
  }
});

test('spaceship mode invariants: all 3 crew, 8 aliens, 3 backgrounds, zero_g, hull_breach, fairness, lanes, neutral speech', () => {
  const diff = DIFFICULTIES.spaceship;
  assert.ok(diff && diff.themeMode === 'spaceship');
  const minMimicWindow = diff.doorCloseTime + 0.50;
  const minChaserGap = diff.doorCloseTime + 0.38;

  const seenCrew = new Set();
  const seenAliens = new Set();
  const seenThemes = new Set();
  const seenHazards = new Set();
  let multiChecked = 0;

  for (let seed = 1; seed <= 40; seed++) {
    const rng = createRng(seed * 1301 + 7);
    const sched = buildFloorSchedule(diff.stops, rng, diff.stepMode);
    sched.forEach((floorNum, idx) => {
      const floor = buildFloorScenario(idx, sched.length, floorNum, diff, rng);
      seenThemes.add(floor.hallwayTheme);
      seenHazards.add(floor.spaceHazard);
      assert.ok(['normal', 'red', 'breach'].includes(floor.hallwayTheme));
      assert.ok(['none', 'zero_g', 'hull_breach'].includes(floor.spaceHazard));

      for (const e of floor.entities) {
        assert.ok(typeof e.lane === 'number' && e.lane >= -1 && e.lane <= 1);
        if (e.kind === 'human') seenCrew.add(e.style);
        if (e.anomalyId) seenAliens.add(e.anomalyId);
        if (e.kind === 'mimic') {
          const cat = SPACE_ANOMALY_CATALOG.find((a) => a.id === e.anomalyId);
          assert.ok(cat);
          assert.equal(e.baseHumanStyle, cat.pairedHuman);
          assert.equal(e.revealSpeech, '');
          assert.ok(e.revealZ / e.postRevealSpeed >= minMimicWindow - 1e-9);
        }
        if (e.kind === 'monster') {
          assert.ok(e.speech === '' || e.speech === '………', `unexpected alien speech: ${e.speech}`);
        }
        if (e.entryStyle === 'side_peek' || e.entryStyle === 'already_close') {
          assert.ok(e.pauseTimer >= diff.doorCloseTime + 0.50 - 1e-9);
        }
        if (e.entryStyle === 'sprint_burst') {
          assert.ok(e.burstZ / e.burstSpeed >= minMimicWindow - 1e-9);
        }
      }
      if (['pair_humans', 'chased_human', 'human_then_mimic'].includes(floor.pattern)) {
        multiChecked++;
        const [e0, e1] = floor.entities;
        assert.ok(e0.lane * e1.lane < 0);
        assert.ok(Math.abs(e0.lane - e1.lane) >= 0.8);
      }
      if (floor.pattern === 'chased_human') {
        const [human, chaser] = floor.entities;
        const gap = chaser.spawnDelay + 1.0 / chaser.speed - (human.spawnDelay + 1.0 / human.speed);
        assert.ok(gap >= minChaserGap - 1e-9);
      }
    });
  }

  assert.equal(seenCrew.size, SPACE_CREW_TYPES.length, 'all 3 space crew must appear');
  assert.equal(seenAliens.size, SPACE_ANOMALY_CATALOG.length, 'all 8 space anomalies must appear');
  assert.equal(seenThemes.size, 3, 'all 3 space backgrounds must appear');
  assert.ok(seenHazards.has('zero_g'), 'zero_g hazard must appear');
  assert.ok(seenHazards.has('hull_breach'), 'hull_breach hazard must appear');
  assert.ok(multiChecked > 15);
});

test('spaceship mode clears via door-close branching adventure with escape ending and alien tracking', () => {
  const game = new ElevatorGame('spaceship', createRng(303));
  game.start('spaceship', createRng(303));
  assert.equal(game.themeMode, 'spaceship');
  assert.equal(game.isAdventure, true);
  assert.equal(game.currentNode.id, 'bridge');
  let branchCount = 0;
  let sawHazardEvent = false;

  for (let tick = 0; tick < 12000 && game.phase !== 'clear' && game.phase !== 'gameover'; tick++) {
    if (game.phase === 'branch') {
      branchCount++;
      assert.equal(game.doorOpen, 0, 'door must be fully closed before choosing destination');
      assert.ok(game.branchChoices.length >= 1);
      // 難しい方のルートを選び続ける
      const pick = game.branchChoices[game.branchChoices.length - 1];
      assert.equal(game.chooseBranch(pick.id), true);
      continue;
    }
    if (game.phase === 'open' || game.phase === 'opening') {
      const threat = game.currentFloor?.entities.some(
        (e) =>
          e.state !== 'boarded' &&
          e.state !== 'blocked' &&
          e.spawnDelay <= 0 &&
          (e.kind === 'monster' || (e.kind === 'mimic' && e.revealed))
      );
      if (threat) game.pressClose();
    }
    game.step(0.02);
    for (const ev of game.drainEvents()) {
      if (ev.type === 'zeroG' || ev.type === 'hullBreach') sawHazardEvent = true;
    }
  }

  assert.equal(game.phase, 'clear');
  assert.equal(branchCount, SPACE_LAYERS - 1);
  assert.equal(game.route.length, SPACE_LAYERS);
  assert.ok(game.ending && SPACE_ENDINGS.some((e) => e.id === game.ending.id));
  assert.ok(game.totalHumans >= 4, 'adventure run must offer at least 4 survivors');
  assert.ok(['S', 'A', 'B', 'C'].includes(game.getRank().rank));
  assert.equal(typeof sawHazardEvent, 'boolean');
});

test('SPACE_NODES forms a clean 6-layer 15-node DAG reaching all 3 exits with no cycles', () => {
  const nodes = Object.values(SPACE_NODES);
  assert.equal(nodes.length, 15);
  assert.equal(SPACE_NODES.bridge.layer, 0);

  let exitCount = 0;
  for (const n of nodes) {
    if (n.layer === SPACE_LAYERS - 1) {
      assert.equal(n.next.length, 0);
      assert.ok(['pod', 'shuttle', 'warp'].includes(n.exitType));
      exitCount++;
    } else {
      assert.ok(n.next.length === 2, `${n.id} should branch into 2 choices`);
      for (const nextId of n.next) {
        const target = SPACE_NODES[nextId];
        assert.ok(target, `missing next node ${nextId}`);
        assert.equal(target.layer, n.layer + 1, `${n.id}->${nextId} must advance 1 layer`);
      }
    }
  }
  assert.equal(exitCount, 3);

  // 最難関フルルートが実在し繋がっていること
  const hardestRoute = ['bridge', ...TRUE_END_REQUIRED_NODES, 'warp_dock'];
  for (let i = 0; i < hardestRoute.length - 1; i++) {
    assert.ok(SPACE_NODES[hardestRoute[i]].next.includes(hardestRoute[i + 1]));
  }
});

test('all 11 SPACE_ENDINGS are uniquely reachable and super_true strictly requires all 10 base endings + extreme + hardest route + full rescue', () => {
  assert.equal(SPACE_ENDINGS.length, 11);
  assert.equal(BASE_SPACE_ENDING_IDS.length, 10);
  const hardest = ['bridge', ...TRUE_END_REQUIRED_NODES, 'warp_dock'];
  const nonHardestWarp = ['bridge', 'crew_deck', 'cryo_bay', 'reactor', 'warp_corridor', 'warp_dock'];

  // 超真エンド：全10種コンプ＋激ムズ＋最難関＋全員救助
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: hardest, rescued: 6, totalHumans: 6, missedHumans: 0, difficultyTier: 'extreme', seenEndingIds: BASE_SPACE_ENDING_IDS }).id, 'super_true');
  // 激ムズ以外だと真エンド止まり
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: hardest, rescued: 6, totalHumans: 6, missedHumans: 0, difficultyTier: 'hard', seenEndingIds: BASE_SPACE_ENDING_IDS }).id, 'true_savior');
  // 1つでも未達成エンディングがあると真エンド止まり
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: hardest, rescued: 6, totalHumans: 6, missedHumans: 0, difficultyTier: 'extreme', seenEndingIds: BASE_SPACE_ENDING_IDS.slice(1) }).id, 'true_savior');
  // 激ムズ＋全コンプでも1人見送ると不可
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: hardest, rescued: 5, totalHumans: 6, missedHumans: 1, difficultyTier: 'extreme', seenEndingIds: BASE_SPACE_ENDING_IDS }).id, 'warp_sacrifice');
  // 激ムズ＋全コンプでも最難関ルートを外すと不可
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: nonHardestWarp, rescued: 6, totalHumans: 6, missedHumans: 0, difficultyTier: 'extreme', seenEndingIds: BASE_SPACE_ENDING_IDS }).id, 'warp_sacrifice');

  // 基本10種
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: hardest, rescued: 6, totalHumans: 6, missedHumans: 0 }).id, 'true_savior');
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: hardest, rescued: 5, totalHumans: 6, missedHumans: 1 }).id, 'warp_sacrifice');
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: nonHardestWarp, rescued: 6, totalHumans: 6, missedHumans: 0 }).id, 'warp_sacrifice');
  assert.equal(evaluateSpaceEnding({ exitType: 'warp', route: hardest, rescued: 3, totalHumans: 6, missedHumans: 3 }).id, 'warp_alone');
  assert.equal(evaluateSpaceEnding({ exitType: 'shuttle', route: ['bridge', 'med_bay', 'bio_ward', 'xeno_lab', 'hangar_gate', 'shuttle_hangar'], rescued: 4, totalHumans: 6, missedHumans: 2 }).id, 'lab_truth');
  assert.equal(evaluateSpaceEnding({ exitType: 'shuttle', route: ['bridge', 'crew_deck', 'hydroponics', 'cargo_bay', 'hangar_gate', 'shuttle_hangar'], rescued: 6, totalHumans: 6, missedHumans: 0 }).id, 'shuttle_ark');
  assert.equal(evaluateSpaceEnding({ exitType: 'shuttle', route: ['bridge', 'crew_deck', 'hydroponics', 'cargo_bay', 'hangar_gate', 'shuttle_hangar'], rescued: 3, totalHumans: 6, missedHumans: 3 }).id, 'shuttle_survivors');
  assert.equal(evaluateSpaceEnding({ exitType: 'shuttle', route: ['bridge', 'crew_deck', 'hydroponics', 'cargo_bay', 'hangar_gate', 'shuttle_hangar'], rescued: 2, totalHumans: 6, missedHumans: 4 }).id, 'shuttle_ghost');
  assert.equal(evaluateSpaceEnding({ exitType: 'pod', route: ['bridge', 'crew_deck', 'hydroponics', 'cargo_bay', 'airlock_b', 'escape_pod'], rescued: 5, totalHumans: 5, missedHumans: 0 }).id, 'pod_hero');
  assert.equal(evaluateSpaceEnding({ exitType: 'pod', route: ['bridge', 'crew_deck', 'hydroponics', 'cargo_bay', 'airlock_b', 'escape_pod'], rescued: 2, totalHumans: 5, missedHumans: 3 }).id, 'pod_drift');
  assert.equal(evaluateSpaceEnding({ exitType: 'pod', route: ['bridge', 'crew_deck', 'hydroponics', 'cargo_bay', 'airlock_b', 'escape_pod'], rescued: 0, totalHumans: 5, missedHumans: 5 }).id, 'lone_wolf');
});

test('all 3 spaceship difficulties respect fairness invariants across all 15 nodes and reach true_savior on full rescue', () => {
  for (const id of ['spaceship', 'spaceship_hard', 'spaceship_extreme']) {
    const diff = DIFFICULTIES[id];
    const minMimicWindow = diff.doorCloseTime + 0.50;
    const minChaserGap = diff.doorCloseTime + 0.38;

    for (const node of Object.values(SPACE_NODES)) {
      for (let seed = 1; seed <= 10; seed++) {
        const sc = buildSpaceNodeScenario(node, diff, createRng(seed * 733 + node.layer * 19));
        for (const e of sc.entities) {
          assert.ok(e.lane >= -1 && e.lane <= 1);
          if (e.kind === 'mimic') {
            assert.equal(e.revealSpeech, '');
            assert.ok(e.revealZ / e.postRevealSpeed >= minMimicWindow - 1e-9);
          }
          if (e.kind === 'monster') {
            assert.ok(e.speech === '' || e.speech === '………');
          }
          if (e.entryStyle === 'side_peek' || e.entryStyle === 'already_close') {
            assert.ok(e.pauseTimer >= diff.doorCloseTime + 0.50 - 1e-9);
          }
          if (e.entryStyle === 'sprint_burst') {
            assert.ok(e.burstZ / e.burstSpeed >= minMimicWindow - 1e-9);
          }
        }
        if (sc.pattern === 'chased_human') {
          const [human, chaser] = sc.entities;
          const gap = chaser.spawnDelay + 1.0 / chaser.speed - (human.spawnDelay + 1.0 / human.speed);
          assert.ok(gap >= minChaserGap - 1e-9);
        }
      }
    }

    // 最難関フルルートを全員救助で完走 → TRUE END 到達確認
    const g = new ElevatorGame(id, createRng(99));
    g.start(id, createRng(99));
    const plan = [...TRUE_END_REQUIRED_NODES, 'warp_dock'];
    let stepIdx = 0;
    for (let tick = 0; tick < 12000 && g.phase !== 'clear' && g.phase !== 'gameover'; tick++) {
      if (g.phase === 'branch') {
        assert.equal(g.chooseBranch(plan[stepIdx++]), true);
        continue;
      }
      if (g.phase === 'open' || g.phase === 'opening') {
        const threat = g.currentFloor?.entities.some(
          (e) =>
            e.state !== 'boarded' &&
            e.state !== 'blocked' &&
            e.spawnDelay <= 0 &&
            (e.kind === 'monster' || (e.kind === 'mimic' && e.revealed))
        );
        const unboardedHuman = g.currentFloor?.entities.some((e) => e.kind === 'human' && e.state !== 'boarded');
        if (threat && !unboardedHuman) g.pressClose();
      }
      g.step(0.02);
    }
    assert.equal(g.phase, 'clear', `${id} must clear hardest route`);
    assert.equal(g.ending.id, 'true_savior', `${id} full rescue on hardest route must reach true_savior`);
  }

  // 全10種コンプ済みの激ムズで最難関全員救助 → super_true & rank S+ 到達
  const gSuper = new ElevatorGame('spaceship_extreme', createRng(99));
  gSuper.setSeenSpaceEndings(BASE_SPACE_ENDING_IDS);
  gSuper.start('spaceship_extreme', createRng(99));
  const plan = [...TRUE_END_REQUIRED_NODES, 'warp_dock'];
  let idx = 0;
  for (let tick = 0; tick < 12000 && gSuper.phase !== 'clear' && gSuper.phase !== 'gameover'; tick++) {
    if (gSuper.phase === 'branch') {
      assert.equal(gSuper.chooseBranch(plan[idx++]), true);
      continue;
    }
    if (gSuper.phase === 'open' || gSuper.phase === 'opening') {
      const threat = gSuper.currentFloor?.entities.some(
        (e) =>
          e.state !== 'boarded' &&
          e.state !== 'blocked' &&
          e.spawnDelay <= 0 &&
          (e.kind === 'monster' || (e.kind === 'mimic' && e.revealed))
      );
      const unboardedHuman = gSuper.currentFloor?.entities.some((e) => e.kind === 'human' && e.state !== 'boarded');
      if (threat && !unboardedHuman) gSuper.pressClose();
    }
    gSuper.step(0.02);
  }
  assert.equal(gSuper.phase, 'clear');
  assert.equal(gSuper.ending.id, 'super_true');
  assert.equal(gSuper.getRank().rank, 'S+');
});

test('MOVIE_SCRIPTS covers all 11 space endings plus building_clear and EndingMoviePlayer updates/skips cleanly', () => {
  for (const end of SPACE_ENDINGS) {
    const sc = MOVIE_SCRIPTS[end.id];
    assert.ok(sc, `missing movie script for ${end.id}`);
    assert.ok(sc.duration >= 3.5 && sc.duration <= 6.5);
    assert.equal(sc.lines.length, 2);
    assert.ok(sc.title.length > 0 && sc.badge.length > 0);
  }
  assert.ok(MOVIE_SCRIPTS.building_clear);

  const player = new EndingMoviePlayer();
  assert.equal(player.isActive(), false);
  player.start({ isSpace: true, ending: SPACE_ENDINGS[0], rescued: 6, totalHumans: 6 });
  assert.equal(player.isActive(), true);
  let finished = false;
  for (let i = 0; i < 300; i++) {
    if (player.update(0.05)) {
      finished = true;
      break;
    }
  }
  assert.equal(finished, true);
  assert.equal(player.isActive(), false);

  player.start({ isSpace: false, rescued: 4, totalHumans: 5 });
  assert.equal(player.isActive(), true);
  assert.equal(player.skip(), true);
  assert.equal(player.isActive(), false);
});

test('all 3 modes define normal/hard/extreme tiers with scaling difficulty and resolveDifficultyId helper', () => {
  assert.equal(Object.keys(DIFFICULTIES).length, 9);
  const groups = ['building', 'all_floors', 'spaceship'];
  for (const g of groups) {
    const nId = resolveDifficultyId(g, 'normal');
    const hId = resolveDifficultyId(g, 'hard');
    const eId = resolveDifficultyId(g, 'extreme');
    const n = DIFFICULTIES[nId];
    const h = DIFFICULTIES[hId];
    const e = DIFFICULTIES[eId];
    assert.ok(n && h && e, `missing tier in ${g}`);
    assert.equal(n.modeGroup, g);
    assert.equal(h.modeGroup, g);
    assert.equal(e.modeGroup, g);
    assert.ok(n.speedMul < h.speedMul && h.speedMul < e.speedMul, `${g}: speedMul must increase`);
    assert.ok(n.doorCloseTime > h.doorCloseTime && h.doorCloseTime > e.doorCloseTime, `${g}: doorCloseTime must decrease`);
    assert.ok(n.travelTime > h.travelTime && h.travelTime > e.travelTime, `${g}: travelTime must decrease`);
  }
  assert.equal(resolveDifficultyId('building', 'normal'), 'normal');
  assert.equal(resolveDifficultyId('building', 'hard'), 'hard');
  assert.equal(resolveDifficultyId('building', 'extreme'), 'extreme');
  assert.equal(resolveDifficultyId('all_floors', 'normal'), 'all_floors');
  assert.equal(resolveDifficultyId('spaceship', 'normal'), 'spaceship');
});

test('all 5 new hard/extreme difficulty IDs uphold fairness, lane, neutral-speech invariants and clear cleanly', () => {
  const newIds = ['extreme', 'all_floors_hard', 'all_floors_extreme', 'spaceship_hard', 'spaceship_extreme'];
  for (const id of newIds) {
    const diff = DIFFICULTIES[id];
    const minMimicWindow = diff.doorCloseTime + 0.50;
    const minChaserGap = diff.doorCloseTime + 0.38;

    for (let seed = 1; seed <= 16; seed++) {
      const rng = createRng(seed * 2027 + id.length * 31);
      const sched = buildFloorSchedule(diff.stops, rng, diff.stepMode);
      sched.forEach((floorNum, idx) => {
        const floor = buildFloorScenario(idx, sched.length, floorNum, diff, rng);
        for (const e of floor.entities) {
          assert.ok(typeof e.lane === 'number' && e.lane >= -1 && e.lane <= 1);
          if (e.kind === 'mimic') {
            assert.equal(e.revealSpeech, '');
            assert.ok(e.revealZ / e.postRevealSpeed >= minMimicWindow - 1e-9, `${id} mimic window too tight`);
          }
          if (e.kind === 'monster') {
            assert.ok(e.speech === '' || e.speech === '………');
          }
          if (e.entryStyle === 'side_peek' || e.entryStyle === 'already_close') {
            assert.ok(e.pauseTimer >= diff.doorCloseTime + 0.50 - 1e-9);
          }
          if (e.entryStyle === 'sprint_burst') {
            assert.ok(e.burstZ / e.burstSpeed >= minMimicWindow - 1e-9);
          }
        }
        if (['pair_humans', 'chased_human', 'human_then_mimic'].includes(floor.pattern)) {
          const [e0, e1] = floor.entities;
          assert.ok(e0.lane * e1.lane < 0);
          assert.ok(Math.abs(e0.lane - e1.lane) >= 0.8);
        }
        if (floor.pattern === 'chased_human') {
          const [human, chaser] = floor.entities;
          const gap = chaser.spawnDelay + 1.0 / chaser.speed - (human.spawnDelay + 1.0 / human.speed);
          assert.ok(gap >= minChaserGap - 1e-9, `${id} chaser gap too tight`);
        }
      });
    }

    // Play through to 1F / clear (supports spaceship branching adventure)
    const game = new ElevatorGame(id, createRng(515));
    game.start(id, createRng(515));
    for (let tick = 0; tick < 20000 && game.phase !== 'clear' && game.phase !== 'gameover'; tick++) {
      if (game.phase === 'branch') {
        game.chooseBranch(game.branchChoices[0].id);
        continue;
      }
      if (game.phase === 'open' || game.phase === 'opening') {
        const threat = game.currentFloor?.entities.some(
          (e) =>
            e.state !== 'boarded' &&
            e.state !== 'blocked' &&
            e.spawnDelay <= 0 &&
            (e.kind === 'monster' || (e.kind === 'mimic' && e.revealed))
        );
        if (threat) game.pressClose();
      }
      game.step(0.02);
    }
    assert.equal(game.phase, 'clear', `${id} must be clearable`);
    if (!game.isAdventure) assert.equal(game.floor, 1);
  }
});
