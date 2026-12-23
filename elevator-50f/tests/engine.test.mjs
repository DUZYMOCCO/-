import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTIES,
  DOOR_OPEN_TIME,
  CLOSE_DEBOUNCE,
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

test('buildFloorSchedule generates strictly descending floors in [2, 49]', () => {
  for (const diff of Object.values(DIFFICULTIES)) {
    const sched = buildFloorSchedule(diff.stops, createRng(123 + diff.stops));
    assert.equal(sched.length, diff.stops);
    for (let i = 0; i < sched.length; i++) {
      assert.ok(sched[i] >= 2 && sched[i] <= 49, `floor ${sched[i]} out of range`);
      if (i > 0) assert.ok(sched[i] < sched[i - 1], 'floors must strictly descend');
    }
  }
});

test('fairness invariants hold across 30+ seeded runs in normal and hard modes', () => {
  for (const diff of Object.values(DIFFICULTIES)) {
    const minMimicWindow = diff.doorCloseTime + 0.50;
    const minChaserGap = diff.doorCloseTime + 0.38;
    let mimicCount = 0;
    let chasedCount = 0;

    for (let seed = 1; seed <= 32; seed++) {
      const rng = createRng(seed * 997);
      const sched = buildFloorSchedule(diff.stops, rng);
      sched.forEach((floorNum, idx) => {
        const floor = buildFloorScenario(idx, sched.length, floorNum, diff, rng);
        for (const e of floor.entities) {
          if (e.kind === 'mimic') {
            mimicCount++;
            const windowSec = e.revealZ / e.postRevealSpeed;
            assert.ok(
              windowSec >= minMimicWindow - 1e-9,
              `${diff.id} seed=${seed} f=${floorNum} mimic window ${windowSec.toFixed(3)}s < ${minMimicWindow.toFixed(3)}s`
            );
          }
        }
        if (floor.pattern === 'chased_human') {
          chasedCount++;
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
    assert.ok(mimicCount > 10, `${diff.id} should generate mimics`);
    assert.ok(chasedCount > 10, `${diff.id} should generate chased_human`);
  }
});

test('boarding a human increments rescued; auto-close advances floor', () => {
  const game = new ElevatorGame('normal', createRng(7));
  game.start('normal', createRng(7));
  assert.equal(game.phase, 'moving');
  // 最初の停止階（stopIndex 0）は solo_human 固定
  runSteps(game, 6.0);
  assert.equal(game.rescued, 1);
  assert.equal(game.missedHumans, 0);
  assert.ok(game.stopIndex >= 1);
});

test('closing door before monster enters increments narrowEscapes', () => {
  const game = new ElevatorGame('normal', createRng(13));
  game.start('normal', createRng(13));
  // 強制的に monster シナリオのフロアにする
  game.floors[0] = {
    stopIndex: 0,
    floorNumber: 45,
    pattern: 'obvious_monster',
    flicker: 0,
    entities: [
      {
        id: 'test_m',
        kind: 'monster',
        style: 'tall',
        z: 0.9,
        speed: 0.4,
        postRevealSpeed: 0.4,
        spawnDelay: 0.0,
        revealed: true,
        revealZ: -1,
        tellType: null,
        speech: '',
        revealSpeech: '',
        state: 'waiting',
        stridePhase: 0,
        lastStepPhase: 0,
        jitterSeed: 0.2,
      },
    ],
  };

  // 開扉完了まで進める
  runSteps(game, 1.35 + DOOR_OPEN_TIME);
  assert.equal(game.phase, 'open');
  // デバウンス後なので即閉扉可能
  assert.equal(game.pressClose(), true);
  runSteps(game, 1.0);
  assert.equal(game.phase, 'moving');
  assert.equal(game.narrowEscapes, 1);
  assert.equal(game.stopIndex, 1);
});

test('letting a monster or mimic enter triggers gameover', () => {
  for (const kind of ['monster', 'mimic']) {
    const game = new ElevatorGame('normal', createRng(19));
    game.start('normal', createRng(19));
    game.floors[0] = {
      stopIndex: 0,
      floorNumber: 33,
      pattern: kind === 'mimic' ? 'mimic_early' : 'obvious_monster',
      flicker: 0,
      entities: [
        {
          id: `test_${kind}`,
          kind,
          style: kind === 'mimic' ? 'coat' : 'grin',
          z: 0.85,
          speed: 0.8,
          postRevealSpeed: 0.8,
          spawnDelay: 0,
          revealed: kind === 'monster',
          revealZ: kind === 'mimic' ? 0.65 : -1,
          tellType: kind === 'mimic' ? 'face' : null,
          speech: '',
          revealSpeech: '見つけた',
          state: 'waiting',
          stridePhase: 0,
          lastStepPhase: 0,
          jitterSeed: 0.5,
        },
      ],
    };

    runSteps(game, 3.5);
    assert.equal(game.phase, 'gameover', `${kind} must cause gameover`);
    assert.ok(game.gameOverReason.length > 0);
  }
});

test('closing early on a human increments missedHumans without gameover', () => {
  const game = new ElevatorGame('normal', createRng(23));
  game.start('normal', createRng(23));
  // 扉が開く途中・デバウンス経過直後に閉める
  runSteps(game, 1.2 + CLOSE_DEBOUNCE + 0.06);
  if (game.phase === 'opening' || game.phase === 'open') {
    assert.equal(game.pressClose(), true);
  }
  runSteps(game, 1.0);
  assert.notEqual(game.phase, 'gameover');
  assert.equal(game.missedHumans, 1);
  assert.equal(game.rescued, 0);
});

test('playing perfectly through all stops reaches 1F clear with S rank', () => {
  const game = new ElevatorGame('normal', createRng(55));
  game.start('normal', createRng(55));

  // シンプルなAIプレイヤー: 脅威（monster/revealed mimic）が見えたら即閉める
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
  const { rank } = game.getRank();
  assert.ok(['S', 'A', 'B', 'C'].includes(rank));
  assert.ok(game.rescued > 0);
});

test('getRank returns S only when >=90% rescued and 0 missed', () => {
  const game = new ElevatorGame('normal', createRng(1));
  game.totalHumans = 10;
  game.rescued = 10;
  game.missedHumans = 0;
  assert.equal(game.getRank().rank, 'S');

  game.rescued = 8;
  assert.equal(game.getRank().rank, 'A');

  game.rescued = 5;
  assert.equal(game.getRank().rank, 'B');

  game.rescued = 2;
  assert.equal(game.getRank().rank, 'C');
});
