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
  createRng,
  buildFloorSchedule,
  buildFloorScenario,
  ElevatorGame,
} from '../js/engine.js';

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

test('spaceship mode clears DECK 50 -> DECK 01 with escape epilogue and alien tracking', () => {
  const game = new ElevatorGame('spaceship', createRng(303));
  game.start('spaceship', createRng(303));
  assert.equal(game.themeMode, 'spaceship');
  let sawHazardEvent = false;

  for (let tick = 0; tick < 9000 && game.phase !== 'clear' && game.phase !== 'gameover'; tick++) {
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
  assert.equal(game.floor, 1);
  const { rank, epilogue } = game.getRank();
  assert.ok(['S', 'A', 'B', 'C'].includes(rank));
  assert.ok(epilogue.includes('脱出') || epilogue.includes('格納庫'));
  assert.ok(game.encounteredAnomalies.size > 0);
  assert.ok(sawHazardEvent, 'should emit zeroG or hullBreach event during run');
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

    // Play through to 1F / D01 clear
    const game = new ElevatorGame(id, createRng(515));
    game.start(id, createRng(515));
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
    assert.equal(game.phase, 'clear', `${id} must be clearable`);
    assert.equal(game.floor, 1);
  }
});
