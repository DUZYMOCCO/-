import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveTriangleAdvantage,
  selectIntentionalMove,
  computeMoveDamage,
  classifyFinishRoute,
  createCase1GameState,
  stepCase1Game,
  triggerPlayerAction,
} from '../js/game/core_loop.mjs';

test('闘魂列伝式三すくみ（打撃 > 投げ > 関節 > 打撃）が正しく倍率計算される', () => {
  assert.ok(resolveTriangleAdvantage('strike', 'throw') > 1.2);
  assert.ok(resolveTriangleAdvantage('throw', 'submission') > 1.2);
  assert.ok(resolveTriangleAdvantage('submission', 'strike') > 1.2);
  assert.ok(resolveTriangleAdvantage('throw', 'strike') < 0.9);
  assert.equal(resolveTriangleAdvantage('strike', 'strike'), 1.0);
});

test('意図的な技の出し分け（正面・背後・方向・ダウン4ポジション）が狙い通り選ばれる', () => {
  // 正面投げ＋前入力 → パイルドライバー
  assert.equal(selectIntentionalMove('throw', { enemyDown: false, isBehind: false, forwardInput: 1 }), 'PiledriverSupinePain');
  // 背後投げ → ジャーマンスープレックス
  assert.equal(selectIntentionalMove('throw', { enemyDown: false, isBehind: true, forwardInput: 0 }), 'GermanSuplex');
  // 立ち関節 → アームブリーカー
  assert.equal(selectIntentionalMove('submission', { enemyDown: false }), 'ArmBreaker');
  // ダウン中・うつ伏せ・足側 → 逆エビ固め
  assert.equal(
    selectIntentionalMove('submission', {
      enemyDown: true,
      chestUpVec: { x: 0, y: -1, z: 0 },
      headDirXZ: { x: 0, z: 1 },
      attackerDirXZ: { x: 0, z: -1 },
    }),
    'DownBostonCrab',
  );
  // ダウン中・打撃＋前入力 → エルボードロップ
  assert.equal(selectIntentionalMove('strike', { enemyDown: true, forwardInput: 1 }), 'DownElbowDrop');
});

test('床硬度（hard / soft）と受け身成否が投げ技ダメージへ正しく効く', () => {
  const hardDmg = computeMoveDamage('PowerbombSlam', { groundHardness: 'hard', triangleMul: 1.0, ukemiSuccess: false });
  const softDmg = computeMoveDamage('PowerbombSlam', { groundHardness: 'soft', triangleMul: 1.0, ukemiSuccess: false });
  const ukemiDmg = computeMoveDamage('PowerbombSlam', { groundHardness: 'hard', triangleMul: 1.0, ukemiSuccess: true });
  assert.ok(hardDmg > softDmg, 'hard floor must deal more slam damage than soft floor');
  assert.ok(ukemiDmg < hardDmg, 'successful ukemi must reduce damage');
});

test('第1戦「ナックル・ボビー」で尋問ルートとノックアウトルートの両方が成立する', () => {
  // 1. 尋問ルート（ダウン関節技でトドメ）
  const g1 = createCase1GameState();
  assert.equal(g1.phase, 'office_briefing');
  g1.player.x = g1.enemy.x;
  g1.player.z = g1.enemy.z - 1.5;
  stepCase1Game(g1, 0.05);
  assert.equal(g1.phase, 'boss_fight');

  g1.enemy.hp = 15;
  g1.enemy.down = true;
  const r1 = triggerPlayerAction(g1, 'submission');
  assert.equal(r1.executed, true);
  assert.equal(g1.phase, 'case_resolved');
  assert.equal(g1.lastFinishRoute, 'interrogation');
  assert.equal(g1.routeCounts.interrogation, 1);

  // 2. ノックアウトルート（パイルドライバーでトドメ）
  const g2 = createCase1GameState();
  g2.player.x = g2.enemy.x;
  g2.player.z = g2.enemy.z - 1.5;
  stepCase1Game(g2, 0.05);
  g2.enemy.hp = 20;
  const r2 = triggerPlayerAction(g2, 'throw', { forward: 1, side: 0 });
  assert.equal(r2.executed, true);
  assert.equal(g2.phase, 'case_resolved');
  assert.equal(g2.lastFinishRoute, 'knockout');
  assert.equal(g2.routeCounts.knockout, 1);
  assert.equal(classifyFinishRoute('DownBostonCrab'), 'interrogation');
  assert.equal(classifyFinishRoute('PiledriverSupinePain'), 'knockout');
});
