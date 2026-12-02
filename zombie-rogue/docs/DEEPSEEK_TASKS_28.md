# 第28弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：未警戒敵のふらつき廃止＆目標点ベースの自然な巡回移動

ユーザーから「敵のふらつきが激しいから普通にして。ある程度の目標を持った移動を。ステルスキルしにくいので😁」というフィードバックを受けました。

原因：現在 `stealth.mjs` が未警戒の敵を動かすために原作 `zombie-tps` の `z.smokeT` を立てており、原作側が毎フレーム `z.yaw += Math.sin(z.t * 1.3 + i * 0.7) * dt * 1.6`（秒間90°の激しいクネクネ蛇行）を加算していたため、敵が酔っぱらいのようにふらついて背後が取れなくなっていました。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/stealth.mjs`
  - `zombie-rogue/tests/stealth.test.mjs`
- **絶対に触らないこと**：`zombie-rogue/js/index.js`、`field.mjs`、`throwing_knife.mjs`、`craft_icons.mjs`（別エージェントが編集中）、`sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/stealth.test.mjs zombie-rogue/tests/humans.test.mjs` で全件パスを確認して即報告すること。

---

## 仕様（`zombie-rogue/js/stealth.mjs`）

### 1. 目標点（ウェイポイント）ベースの自然な巡回移動
`stepStealth(zombies, player, dt, options = {})` 内で、未警戒（`!z.alerted`）かつ誘引中でない敵に対して、`z.smokeT = Math.max(z.smokeT || 0, 0.25)`（攻撃させないためのフラグ）は維持しつつ、**毎フレームの向き（`z.yaw`）を `stealth.mjs` 側で明確な巡回目標点へ向けて制御し、原作 `smokeT` の激しい蛇行を上書き・打ち消す** こと：

- 各敵に `z.patrol` を管理：
  - `{ anchorX, anchorZ, tx, tz, pauseT, stuckT, lastX, lastZ, holdX, holdZ }`
  - 初期生成時は `anchorX = z.x, anchorZ = z.z` とし、現在地から **10〜22m 先**（`anchor` 周囲 28m 以内、決定的または `options.rng ?? Math.random` で選択）の目標点 `(tx, tz)` を設定する。
  - **移動中（`pauseT <= 0`）**：
    - 目標点 `(tx, tz)` への方向 `wantYaw = Math.atan2(-(tx - z.x), -(tz - z.z))` へ、`z.yaw` を滑らかに向ける（最大旋回速度 `3.2 rad/s`、あるいは角度差が小さければそのまま追従。原作の `sin` 蛇行は完全に上書きされるため真っすぐ歩く！）。
    - 目標点までの距離が `<= 1.8m` になったら到着とみなし、**`pauseT = 2.2 + rng() * 2.6` 秒間その場で立ち止まって周囲を警戒** する（`holdX = z.x, holdZ = z.z` を記録）。
    - 障害物に引っかかって `dt > 0` の間に移動距離が極端に小さい（速度 `< 0.25 m/s` が `1.2s` 続く）場合は、即座に新しい目標点 `(tx, tz)` を選び直す。
  - **立ち止まり中（`pauseT > 0`）**：
    - `pauseT -= step`。
    - 原作 `smokeT` による強制前進を打ち消すため、位置を `(holdX, holdZ)` に留め（ただしプレイヤーや他物体の押し出しでない範囲）、`z.state = 'idle'` に保つ。
    - 向きも激しく振らず、ごくわずかに視線を保つ（これで背後から近づいてステルスキル・投げナイフを決めやすい自然な隙が生まれる！）。
    - `pauseT <= 0` になったら、次の目標点 `(tx, tz)` を新しく選んで歩き出す。
- **警戒移行時（`z.alerted === true`）**：`z.patrol` の `pauseT = 0` にして即座に通常追跡へ引き渡す。
- **既存テストの互換性**：
  - `stepStealth` に `z.x / z.z / z.yaw` だけを持つ軽量モック敵が渡されても安全に動作し、既存の `stealth.test.mjs` および `humans.test.mjs` が 100% パスすること（特に `humans.test.mjs:42` の `stepStealth([thief], ..., 0.3)` で `thief` が勝手に 180° 反転してプレイヤーを発見してしまわないよう、初回フレームの初期目標点は現在の `z.yaw` の前方 ±35° 以内に設定すること！これ超重要！）。

### 2. テスト追加（`zombie-rogue/tests/stealth.test.mjs`）
以下を追加して検証：
- 未警戒の敵が `stepStealth` で巡回目標点 `(tx, tz)` を持ち、目標方向へ安定した `yaw` で真っすぐ歩くこと（フレームごとの `yaw` 変動が激しくふらつかないこと）。
- 目標点へ到達すると `pauseT > 0` で立ち止まり（`state === 'idle'`）、一定時間後に次の目標点へ移動を再開すること。
- 壁等で動けない状態が 1.2s 以上続くと、別の目標点へ切り替わること。
- `node --test zombie-rogue/tests/stealth.test.mjs zombie-rogue/tests/humans.test.mjs` が全件パスすることを確認して簡潔に報告してください。
