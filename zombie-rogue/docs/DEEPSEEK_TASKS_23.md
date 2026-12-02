# 第23弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：移動速度・スニーク速度の成長要素（脚力 `athletics`）

ユーザーから「成長要素に移動速度を追加してほしい。走ったり移動したりするとだんだん早くなり、スニークでも早く動けるようになる。ある程度の限界はある」という要望を受けました。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/growth.mjs`
  - `zombie-rogue/js/index.js`
  - `zombie-rogue/tests/growth.test.mjs`
- **絶対に触らないこと**：`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認して即報告すること。

---

## 仕様

### 1. `zombie-rogue/js/growth.mjs`
- `STAT_DEFS` に `athletics` を追加：
  - `athletics: { id: 'athletics', name: '脚力', desc: '歩く・走るほど上昇（移動速度＆スニーク速度UP）' }`
- 定数エクスポート（上限キャップを明確に）：
  - `export const MAX_MOVE_SPEED_MUL = 1.55;`（通常移動速度の上限：+55%）
  - `export const MAX_SNEAK_SPEED_MUL = 1.65;`（スニーク移動速度の上限：+65%）
- `growthBonuses(state, masteryKey = null)` の返り値に以下を追加：
  - `athLv = state?.stats?.athletics?.lv ?? 1`
  - `moveSpeedMul: Math.min(MAX_MOVE_SPEED_MUL, 1 + (athLv - 1) * 0.0056)`（Lv.1 で `1.0`、Lv.100 で `1.55` にキャップ）
  - `sneakSpeedMul: Math.min(MAX_SNEAK_SPEED_MUL, 1 + (athLv - 1) * 0.003 + (stealthLv - 1) * 0.0036)`（Lv.1 で `1.0`、脚力＆隠密カンストで `1.65` にキャップ）
- 移動距離から経験値を付与する純粋関数 **`awardMoveGrowth(state, distMeters, sneaking = false)`** をエクスポート（テストしやすくするため）：
  - `distMeters` が有限かつ `0 < distMeters < 5` のときのみ処理。
  - 通常移動（`!sneaking`）：`athletics` に `distMeters * 1.6` XP を付与。
  - スニーク移動（`sneaking`）：`stealth` に `distMeters * 2.4` XP、`athletics` に `distMeters * 0.9` XP を付与。
  - 返り値：`{ athRes, stealthRes, leveled: [レベルアップした label 配列] }`。

### 2. `zombie-rogue/js/index.js`
- `growth.mjs` の import を更新（`awardMoveGrowth` を追加、`?v=` も上げる）。
- **移動速度への適用**（`loop()` 内の `moveMul` 計算）：
  - `const gb = growthBonuses(f.growth);`
  - 通常移動時は `gb.moveSpeedMul` を掛け、スニーク時（`f.sneaking`）はベースのスニーク倍率（`proneSpeedMul` / `sneakSpeedMul`）に `gb.sneakSpeedMul` を掛ける。
  - ただし料理バフ・コンボバフ・防具等すべて掛け合わせた最終 `moveMul` にも安全上限 **`Math.min(1.85, ...)`** を掛けて、物理・当たり判定が破綻しないようにする。
- **徒歩移動による経験値獲得**：
  - `this._movePrev = { x, z }` と `this._moveDistAcc = { normal: 0, sneak: 0 }` を保持（`restart()` でリセット）。
  - `g.state === 'play' && !mounted` のとき、フレーム間の実移動距離 `d = Math.hypot(g.pos.x - prev.x, g.pos.z - prev.z)` を計測（`d > 0.005 && d < 2.5`）。
  - 蓄積距離が `2.0m` 以上に達したら `awardMoveGrowth(f.growth, acc, sneaking)` を呼び出し、`f.growthDirty = true`。レベルアップしたら `g.hud?.kill?.(`${label}！`, false, { zr: true })` で通知。
- **ステータス画面表示**（バッグ → `ステータス` タブ）：
  - 見出しに `移動 ×${gb.moveSpeedMul.toFixed(2)} ／ 隠密速度 ×${gb.sneakSpeedMul.toFixed(2)}` を表示し、成長の効果が一目で分かるようにする。

### 3. テスト（`zombie-rogue/tests/growth.test.mjs`）
以下を追加して検証すること：
- `athletics` が初期 Lv.1 で `moveSpeedMul === 1`、`sneakSpeedMul === 1` であること。
- `awardMoveGrowth` を通常移動で繰り返すと `athletics` がレベルアップし `moveSpeedMul` が上がるが、`MAX_MOVE_SPEED_MUL (1.55)` を超えないこと。
- `awardMoveGrowth` をスニーク移動で繰り返すと `stealth` と `athletics` の両方が育ち `sneakSpeedMul` が上がるが、`MAX_SNEAK_SPEED_MUL (1.65)` を超えないこと。
- 古いセーブデータ（`athletics` が無いオブジェクト）を `createGrowthState` に渡しても安全に Lv.1 で補完されること。
- `node --test zombie-rogue/tests/*.test.mjs` が **全件パス** することを確認して報告してください。
