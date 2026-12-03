# 第29弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：近接ステルスキル専用モーション 6 種のランタイム統合＆演出

並行セッション（Sol 6.2）が `survivor.glb` に **6 種類の近接ステルスキル専用クリップ** を追加しています：
- `StealthKill_Backstab`（0.90s・背後急所突き、ヒット 0.45）
- `StealthKill_Throat`（0.92s・首元一閃、ヒット 0.46）
- `StealthKill_Choke`（1.05s・背後絞め落とし、ヒット 0.55）
- `StealthKill_Sweep`（0.95s・足払い＆追撃、ヒット 0.54）
- `StealthKill_Skull`（0.95s・後頭部叩き伏せ、ヒット 0.48）
- `StealthKill_Iai`（0.88s・居合抜き、ヒット 0.42）

あなたはランタイム側でこれら 6 種を武器種＆ランダムで多彩に選出し、発動〜ヒット確定〜完了までを滑らかに再生・同期する仕組みを実装してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/stealth_finish.mjs`（新規：純データ・Three.js 非依存のステルスフィニッシュ状態管理モジュール）
  - `zombie-rogue/js/actor_scene.mjs`
  - `zombie-rogue/js/index.js`
  - `zombie-rogue/tests/stealth_finish.test.mjs`（新規テスト）
- **絶対に触らないこと**：`zombie-rogue/tools/build_survivor.py`、`assets/models/survivor.glb`、`tests/survivor_gltf.test.mjs`、`sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/stealth_finish.test.mjs zombie-rogue/tests/visual_refresh.test.mjs` 等で全件パスを確認して即報告すること（`survivor_gltf.test.mjs` は Sol 6.2 が更新中なので触らないこと）。

---

## 仕様

### 1. `zombie-rogue/js/stealth_finish.mjs`（純データ・Three.js 非依存）
- **`STEALTH_FINISHES`**（6種定義）：
  - `backstab`: `{ id: 'backstab', clip: 'StealthKill_Backstab', name: '背後急所突き', duration: 0.90, hitAt: 0.45, weapons: ['stick', 'bat', 'katana'] }`
  - `throat`: `{ id: 'throat', clip: 'StealthKill_Throat', name: '首元一閃', duration: 0.92, hitAt: 0.46, weapons: ['katana', 'stick', 'bat'] }`
  - `choke`: `{ id: 'choke', clip: 'StealthKill_Choke', name: '背後絞め落とし', duration: 1.05, hitAt: 0.55, weapons: ['stick', 'bat', 'hammer', 'katana'] }`
  - `sweep`: `{ id: 'sweep', clip: 'StealthKill_Sweep', name: '足払い追撃', duration: 0.95, hitAt: 0.54, weapons: ['stick', 'bat', 'hammer', 'katana'] }`
  - `skull`: `{ id: 'skull', clip: 'StealthKill_Skull', name: '後頭部強打', duration: 0.95, hitAt: 0.48, weapons: ['hammer', 'bat', 'stick'] }`
  - `iai`: `{ id: 'iai', clip: 'StealthKill_Iai', name: '居合抜き', duration: 0.88, hitAt: 0.42, weapons: ['katana', 'stick'] }`
- `STEALTH_FINISH_IDS = Object.freeze(Object.keys(STEALTH_FINISHES))`
- **`pickStealthFinish(weaponId = 'stick', lastId = null, rng = Math.random)`**：
  - 装備中の近接武器（`stick`, `bat`, `hammer`, `katana`）に合う技を候補とし、連続で同じ技が出にくいよう `lastId` を除外（候補が複数あるとき）してランダムに 1 つ返す。未知の武器 ID なら全 6 種から選ぶ。
- **`createStealthFinishState()`**：`{ active: null, lastId: null }`
- **`beginStealthFinish(state, target, weaponId, rng = Math.random)`**：
  - すでに `state.active` が進行中、または `!target || !target.alive` なら `null`。
  - `pickStealthFinish` で技を選び、`state.lastId = def.id`、
    `state.active = { ...def, target, elapsed: 0, progress: 0, struck: false }` をセットして返す。
- **`stepStealthFinish(state, dt)`**：
  - `state.active` が無ければ `{ active: false, strikeNow: false, done: false, clip: null, progress: 0 }`。
  - `elapsed += Math.max(0, Math.min(0.1, dt || 0))`、`progress = Math.min(1, elapsed / duration)`。
  - `!struck && progress >= hitAt` なら `struck = true` にして **`strikeNow: true`** を 1 回だけ返す！
  - `progress >= 1` になったら `state.active = null` にして `done: true` を返す。
  - 返り値：`{ active: !done, strikeNow, done, clip: def.clip, name: def.name, progress, target: def.target }`。

### 2. `zombie-rogue/js/actor_scene.mjs` への統合
- `playerClip(stance, armed, combo, moveAmount, prevClip = null, finish = null)`：
  - 第6引数 `finish`（省略可能なので既存テスト 100% 互換！）が `finish?.active && finish.clip` なら **最優先で `finish.clip` を返す**！
- `updatePlayer(dt, { stance, armed, combo, meleeId, finish } = {})`：
  - `finish?.active` のときは `react` より優先して `finish.clip` と `progress: finish.progress` で再生し、近接武器メッシュ（`nextMelee`）も必ず手元に表示する（`Choke` のときだけ武器を隠すか携行のままでもOK、手に持たせたままでも自然）。

### 3. `zombie-rogue/js/index.js` への統合
- `stealth_finish.mjs` を import し、`this.stealthFinish = createStealthFinishState()` を保持（`restart()` でリセット）。
- `doStealthKill()` を刷新：
  - `findStealthTarget` で対象を見つけたら即座に敵を消すのではなく、`beginStealthFinish(this.stealthFinish, target, f.arsenal.melee || 'stick')` を開始！
  - 開始時にターゲットの動きを一時止め（`target.stagger = Math.max(target.stagger || 0, fin.duration + 0.2); target.smokeT = Math.max(target.smokeT || 0, fin.duration + 0.2);`）、プレイヤーの向き（`g.yaw`）をターゲット方向へ向け、風切り音（`sfx.swish?.('katana')`）を鳴らす。
- `loop()` 内：
  - `const fin = stepStealthFinish(this.stealthFinish, dt);`
  - `fin.active` 中は移動入力 `inp.mx = 0; inp.my = 0; inp.fire = false; inp.melee = false;` にして専用モーションを堪能できるようにする（短く 0.9 秒で終わるので爽快！）。
  - **`fin.strikeNow`（ヒット瞬間！）**：
    - ここで初めて対象へ致命ダメージ `g.hitZombie(fin.target, 999, true, dir, pos, { cause: 'stealth', knock: 0.4, quiet: true })` を確定させ、`g.hitstop = Math.max(g.hitstop || 0, 0.06)`、`g.shake = Math.max(g.shake || 0, 0.14)`、`sfx.smack?.(f.arsenal.melee || 'bat', 0.9)`、`g.hud?.banner?.(`暗殺：${fin.name}！`, 'STEALTH KILL', { zr: true })`、`f.stealthKills++` を実行！
  - `this.actors.updatePlayer(...)` に `finish: fin` を渡す。

---

## テスト＆確認（必須）
1. `zombie-rogue/tests/stealth_finish.test.mjs` を新規作成し、以下を検証：
   - 6 種すべての定義（ID・クリップ名・duration・hitAt）が揃っていること。
   - `pickStealthFinish` が武器種に合った技を選び、`lastId` と連続被りしないこと（複数回抽選で多様な技が出ること）。
   - `beginStealthFinish` → `stepStealthFinish` で `progress` が 0→1 に進み、`hitAt` 通過時に `strikeNow` がちょうど 1 回だけ `true` になり、完了時に `done: true` になること。
   - `actor_scene.mjs` の `playerClip` が `finish.active` 時に最優先で `StealthKill_*` を返すこと。
2. `node --test zombie-rogue/tests/stealth_finish.test.mjs zombie-rogue/tests/visual_refresh.test.mjs` を実行して全件パスを確認し、簡潔に報告してください。
