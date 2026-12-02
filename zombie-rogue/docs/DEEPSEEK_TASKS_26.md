# 第26弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：リアルタイム昼夜サイクル・夜の視界悪化・懐中電灯＆明かりシステム

ユーザーから「昼夜の概念はある？あるなら夜は視界を悪く。明かりが重要に」という要望を受けました。

現在 `zombie-tps` 側に `applyTod` / `todP` の仕組みはあるものの、`zombie-rogue` では `wave = 0` 固定のため時間が進まずずっと昼のままでした。
これを **オープンワールドの時間経過（`f.time`）に連動したリアルタイム昼夜サイクル** へ刷新し、**夜は視界がぐっと悪くなって懐中電灯・暖炉・焚き火・家の明かりが重要になるサバイバル体験** を実装してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/day_night.mjs`（新規：純データ・Three.js 非依存の昼夜サイクル計算モジュール）
  - `zombie-rogue/js/render_profile.mjs`
  - `zombie-rogue/js/scenery.mjs`
  - `zombie-rogue/js/index.js`
  - `zombie-rogue/tests/day_night.test.mjs`（新規テスト）
- **絶対に触らないこと**：`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認して即報告すること。

---

## 仕様

### 1. 昼夜サイクル純データモジュール（`zombie-rogue/js/day_night.mjs`）
- `DAY_CYCLE_SEC = 360`（1日＝6分。開始時刻 `f.time = 0` は爽やかな朝 `08:00` スタート）。
- **`evaluateDayNight(elapsedSec)`** をエクスポートし、以下を返す：
  - `hour`（`0..24` の実数、`0` 秒で `8.0`）、`clockText`（`"08:00"` の HH:MM 形式）。
  - `phase`: `'day' | 'sunset' | 'night' | 'dawn'`
    - `06:30〜17:00`: `'day'`
    - `17:00〜19:30`: `'sunset'`
    - `19:30〜04:30`: `'night'`
    - `04:30〜06:30`: `'dawn'`
  - `phaseLabel`: `'昼' | '夕' | '夜' | '朝'`、`icon`: `'☀' | '🌇' | '🌙' | '🌅'`
  - `night`: `0..1`（昼 `0`、夕方/朝方で滑らかに遷移、深夜 `1.0`）
  - `sunset`: `0..1`（夕焼け・朝焼けのピークで `1.0`）
  - **`nightFogRange(openWorld, wide, night, lightOn)`**：
    - 昼（`night = 0`）：従来通り（`openWorld`: `near 65 / far 240`、`wide`: `38 / 140`、`city`: `23 / 76`）。
    - 夜（`night = 1`）：**視界が大幅に悪化！**
      - ライト OFF：`near 6, far 30`（遠くが濃い闇霧に沈む！）
      - ライト ON：`near 12, far 54`（明かりで前方の視界が開ける！）
    - `night` が `0..1` の間は滑らかに線形補間すること。
  - **`nightStealthMul(night, lightOn)`**（夜の敵視認距離倍率）：
    - 昼（`night = 0`）：`1.0`
    - 夜・ライト OFF：`lerp(1.0, 0.65, night)`（暗闇に紛れて見つかりにくい！）
    - 夜・ライト ON：`lerp(1.0, 1.38, night)`（明かりで自分の視界は確保できるが、敵からも目立つトレードオフ！）
  - `todPeriod`：`game.applyTod` へ渡せる `{ night, moon, lamps, sun, sunI, off, fog, near, far }` を生成。

### 2. 夜の暗闇ライティング＆携帯ライト・焚き火ライト（`render_profile.mjs`, `scenery.mjs`）
- **`render_profile.mjs`**：
  - `game.applyTod` のラッパーを強化：
    - `period.night` に応じて、昼の暖色光（`sunI = 2.25`, `hemi = 0.82`, `env = 0.57`）から **夜の暗い月光（`sunI = 0.24`, `hemi = 0.16`, `env = 0.05`, 霧色 `#0b111c`）** へ、夕焼け時は暖かい茜色（`#d98758`）へ滑らかに遷移させる。
    - `fog.near` / `fog.far` に `nightFogRange(openWorld, wide, night, lightOn)` を適用する。
  - **モバイル軽量光源（`castShadow = false`、追加ドロー 0）を `installRenderProfile` 内に 2 灯追加**：
    1. **プレイヤー携帯ライト（懐中電灯 `torchLight`）**：`THREE.SpotLight(0xfff0d4, 0, 34, Math.PI * 0.28, 0.55, 1.4)` ＋ 足元補助の弱い `PointLight(0xffe6bd, 0, 10, 1.8)`。`setLightState({ lightOn, night, pos, yaw, pitch, campPos })` を毎フレーム呼ぶことで、ライト ON 時にプレイヤー前方へくっきり光を照射する（昼間は控えめ、夜間にしっかり明るく照らす）。
    2. **焚き火・暖炉・拠点の環境明かり（`campLight`）**：`THREE.PointLight(0xff9c4a, 0, 18, 1.6)`。プレイヤーの近くに暖炉・焚き火・セーフハウス（`nearWarmth` または最寄りの家/キャンプ）があるとき、夜間に暖色の明かりがゆらめきながら周囲を照らす！
- **`scenery.mjs`**：
  - `update(dt, todP)` の第2引数（省略可能・後方互換）で `night` / `sunset` を受け取り、空の背景ドーム色（または頂点カラー・マテリアル乗算色）が昼の青空 → 夕焼けの茜色 → 夜の深い群青へ自然に暗くなるようにする（既存の `scenery.test.mjs` で `update(dt)` 1引数呼び出しが壊れないこと！）。

### 3. プレイヤー操作＆HUD統合（`zombie-rogue/js/index.js`）
- `day_night.mjs` を import。
- **左ドック（`.zr-dock`）に `[ライト]` ボタン（`data-field="light"`）を追加**（キーボード `KeyL` でもトグル可）：
  - `this.lightOn`（初期 `false`、夜に自動で「ライト:OFF」表示、ON時は `.on` クラス＆`ライト:ON`）。
- **上部ストリップ（`.zr-strip`）に現在時刻＆アイコン表示**（例：`☀ 08:15` / `🌙 22:30`）。
- **ゲームループ（`loop()`）**：
  - `const dn = evaluateDayNight(f.time);`
  - 一定間隔（毎フレームでも軽量、または 0.25s ごと）に `g.applyTod(dn.todPeriod)` を呼んで昼夜を滑らかに進行させる。
  - `phase` が `'sunset'` や `'night'` に切り替わった瞬間に1回だけ `g.hud?.kill?.('日が沈みます… 明かりや拠点の準備を', false, { zr: true })` / `g.hud?.kill?.('夜になりました。ライト(L)や暖炉の明かりが頼りです', true, { zr: true })` を通知。
  - ステルス視認倍率へ `nightStealthMul(dn.night, this.lightOn)` を掛け合わせる（夜の暗闇とライトON/OFFのトレードオフ！）。
  - `this.renderProfile.update({ lightOn: this.lightOn, night: dn.night, pos: g.pos, yaw: g.yaw, pitch: g.pitch, campPos: ... })` と `this.scenery.update(dt, dn.todPeriod)` を呼ぶ。
  - `restart()` で `this.lightOn = false; this._lastDayPhase = 'day';` をリセット。

---

## テスト＆確認（必須）
1. `zombie-rogue/tests/day_night.test.mjs` を新規作成し、以下を検証：
   - `evaluateDayNight(0)` が朝・昼（`08:00`, `phase: 'day'`, `night === 0`）を返し、時間経過で `day → sunset → night → dawn → day` と 360 秒周期で滑らかに循環すること。
   - 夜間（`night === 1`）に `nightFogRange` の視界距離が昼の 1/4 以下へ大幅に悪化し、ライト ON で視界が明確に広がること。
   - 夜間ライト OFF で `nightStealthMul < 1`（見つかりにくい）、ライト ON で `nightStealthMul > 1`（目立つ）のトレードオフが成立すること。
2. `node --test zombie-rogue/tests/*.test.mjs` を実行し、**全件パス** を確認して簡潔に報告してください。
