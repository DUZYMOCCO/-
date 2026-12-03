# Round 30 (DeepSeek 4.1): ジャーマンスープレックス ランタイム同期統合タスク

## 目的
Sol 6.2 が `zombie-rogue/assets/models/survivor.glb` に追加したペアクリップ
- 投げ手：`StealthKill_German`
- 受け手：`StealthVictim_German`
（共通 `duration = 40 / 24` 秒、`hitAt = 0.625`、終了時後方オフセット `backOffset = 1.03` m）

を `zombie-rogue` のステルスフィニッシュ（暗殺モーション）へ統合し、**プレイヤーと敵が完全に同期してジャーマンスープレックスを決める**ようにする。

## 厳守事項
- 編集範囲は `zombie-rogue/` のみ。
- `sw-assets.js` や `?v=` や `WORK_REPORT.md` / `CURRENT_WORK.md` の更新、および `git commit` は親エージェントが行うため触らないこと。

## 実装タスク

### 1. `zombie-rogue/js/stealth_finish.mjs`
- `STEALTH_FINISHES` に `german` を追加する：
  ```js
  german: {
    id: 'german',
    clip: 'StealthKill_German',
    victimClip: 'StealthVictim_German',
    name: 'ジャーマンスープレックス',
    duration: 40 / 24,
    hitAt: 0.625,
    backOffset: 1.03,
    hideWeapon: true,
    weapons: ['stick', 'bat', 'hammer', 'katana'],
  },
  ```
- `stepStealthFinish(state, dt)` の返り値に以下のフィールドを追加する（未発動時は `id: null, victimClip: null, hideWeapon: false, backOffset: 0`）：
  - `id: def.id`
  - `victimClip: def.victimClip || null`
  - `hideWeapon: Boolean(def.hideWeapon)`
  - `backOffset: def.backOffset || 0`

### 2. `zombie-rogue/js/actor_scene.mjs`
- **`updatePlayer`**：
  - `finishing && finish.hideWeapon` が true のとき、近接武器を非表示（`held = null`）にする。これでジャーマン発動中は素手で腰を抱える見た目になる。
- **`updateEnemies(dt, { finish = null } = {})`**：
  - 引数に `{ finish = null } = {}` を追加する（既存の引数なし呼び出し `updateEnemies(dt)` と後方互換）。
  - 敵ループ内、`!enemy.alive` の死亡分岐より**前**に、ステルスフィニッシュ受け手同期の優先分岐を追加する：
    ```js
    const isFinishVictim = Boolean(finish?.active && finish.victimClip && enemy === finish.target);
    if (isFinishVictim) {
      if (old.root) {
        old.root.position.set(game.pos.x, game.pos.y || 0, game.pos.z);
        old.root.rotation.y = game.yaw;
      }
      actor.root.position.y = 0;
      if (old.inner) {
        old.inner.rotation.set(0, 0, 0);
        old.inner.position.y = 0;
      }
      if (!record.femaleBandit) {
        actor.update(dt, { clip: finish.victimClip, progress: finish.progress, moving: false, speed: 1 });
      } else {
        // 別リグの女性盗賊は StealthVictim_German を持たないため安全フォールバック
        const p = finish.progress || 0;
        const arc = p < 0.625 ? Math.sin((p / 0.625) * Math.PI) * 1.15 : 0;
        const back = Math.min(1, p / 0.72) * (finish.backOffset || 1.03);
        if (old.inner) {
          old.inner.position.set(0, arc, back);
          old.inner.rotation.x = p < 0.625 ? -(p / 0.625) * Math.PI : -Math.PI * 0.5;
        }
        actor.update(dt, { clip: p < 0.625 ? 'HurtHeavy' : 'Knockdown', progress: p, moving: false, speed: 1 });
      }
      // ジャーマン終了直後に Knockdown(1.0) の倒れきり姿勢へそのまま移行し、再立ち上がり・二度倒れを防ぐ
      record.deathT = DEATH_KNOCKDOWN_SEC;
      record.deathGirlT = 0.75;
      continue;
    }
    ```
  - なお、`isFinishVictim` が終了して通常の `!enemy.alive` 分岐へ入ったとき、女山賊フォールバックで動かした `old.inner.position.z` が残らないよう、既存の `!enemy.alive` ブロックで `if (old.inner.position.z !== 0) old.inner.position.z = 0;` もリセットしておくと安全。

### 3. `zombie-rogue/js/index.js`
- `loop()` 内の `this.actors.updateEnemies(dt);` を `this.actors.updateEnemies(dt, { finish: fin });` に変更する（`fin` は `loop()` 内で既に取得済みなので、`g.state === 'play'` 以外のときも安全に参照できるようスコープを確認すること）。
- `fin.strikeNow && fin.target` ブロック：
  - `const isGerman = fin.id === 'german';`
  - `g.hitZombie(tgt, 999, true, dir, { x: tgt.x, y: 1.2, z: tgt.z }, { cause: 'stealth', knock: isGerman ? 0 : 0.4, quiet: true });`
  - `g.hitstop = Math.max(g.hitstop || 0, isGerman ? 0.09 : 0.06);`
  - `g.shake = Math.max(g.shake || 0, isGerman ? 0.24 : 0.14);`
  - `this.sfx.smack?.(isGerman ? 'hammer' : (f.arsenal.melee || 'bat'), isGerman ? 1.0 : 0.9);`
- `fin.done && fin.target && fin.backOffset > 0` ブロック（`fin.strikeNow` ブロックの直後に追加）：
  - 投げ終わった瞬間に、敵の実座標 `(tgt.x, tgt.z)` を投げ手の後方 `fin.backOffset` m へ揃える（プレイヤー正面は `(-sin(g.yaw), -cos(g.yaw))` なので、後方は `(+sin(g.yaw), +cos(g.yaw))`）：
    ```js
    if (fin.done && fin.target && fin.backOffset > 0) {
      const tgt = fin.target;
      tgt.x = g.pos.x + Math.sin(g.yaw) * fin.backOffset;
      tgt.z = g.pos.z + Math.cos(g.yaw) * fin.backOffset;
      tgt.vx = 0; tgt.vz = 0; tgt.vy = 0;
      if (tgt.model?.root) {
        tgt.model.root.position.set(tgt.x, tgt.y || 0, tgt.z);
        tgt.model.root.rotation.y = g.yaw;
      }
    }
    ```

### 4. `zombie-rogue/tests/stealth_finish.test.mjs`
- `german` が `STEALTH_FINISHES` に登録され、`clip === 'StealthKill_German'`, `victimClip === 'StealthVictim_German'`, `hideWeapon === true`, `duration === 40 / 24`, `hitAt === 0.625`, `backOffset === 1.03` であり、4 種の近接武器すべてで抽選可能であることを検証するテストを追加。
- `stepStealthFinish` が `german` 進行中に `id`, `victimClip`, `hideWeapon`, `backOffset` を返し、`hitAt` で `strikeNow`、終端で `done` になることを検証するテストを追加。

### 5. テスト検証
- `node --test zombie-rogue/tests/stealth_finish.test.mjs`
- `node --test zombie-rogue/tests/*.test.mjs`
全件 pass を確認して報告すること。
