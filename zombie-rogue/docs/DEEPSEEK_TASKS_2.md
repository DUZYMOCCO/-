# 作業指示書 第2弾：zombie-rogue（ゾンビストライク：境界街）追加ロジックモジュール実装

## 背景
現在、`zombie-rogue` は v1.3.0 として以下が統合済み：
- オープンワールド＋ランダムスポーン（ゾンビ亜種6種 ＋ 人間の敵3種：山賊・盗賊・武装強盗）
- ステルス（スニーク・視界コーン・音警戒・背後ステルスキル）
- 罠4種（スパイク・電撃コイル・地雷・誘引スピーカー）
- 乗り物3種（武装バイク・戦車・戦闘ヘリ）

今回は **オープンワールドの探索の面白さ・ステルス戦術の幅・一網打尽の爽快感** をさらに引き上げる新規ロジック3本を実装する。

## 厳守ルール
1. **編集・作成してよいのは `zombie-rogue/` 内の新規ファイルのみ**。
   - 既存ファイル（`index.js`, `combat.mjs`, `field.mjs`, `stealth.mjs`, `traps.mjs`, `vehicles.mjs`, `monsters.mjs`, `humans.mjs`, `props3d.mjs`, `css/game.css`, `sw-assets.js` 等）や `zombie-tps/`、ルート共有ファイルは **一切編集しないこと**（統合は別セッションで行う）。
2. Three.js に依存しない **純粋な ES Module（`.mjs`）** で実装し、Node.js 標準テスト（`node:test` + `node:assert/strict`）を書くこと。
3. 完了前に `node --test zombie-rogue/tests/*.test.mjs` を実行して全件パスさせること。
4. `git commit` や `git push` は不要（ファイル作成とテスト通過までで完了）。

---

## タスク1：オープンワールド動的エンカウンター（山賊キャンプ＆投下物資）
- 作成ファイル：
  - `zombie-rogue/js/encounters.mjs`
  - `zombie-rogue/tests/encounters.test.mjs`

### 仕様
固定拠点に頼らず、街を歩き回るだけでワクワクする遭遇イベントを生成・進行するロジック。

- **エンカウンター種別（`ENCOUNTER_DEFS` を export）**：
  1. `bandit_camp`（山賊の物資キャンプ）：見張り（`bandit` / `thief` / `robber` 合計3体）が宝箱を守っている。敵を全滅させるか、ステルスで箱に近づいて強奪するとクリア（`parts`, `fuel`, `scrap`, `meds` を大量獲得）。
  2. `supply_drop`（投下物資クレート）：時間制限（60秒）付きの救援物資。開封するとレア物資を大量獲得できるが、開封時に大きな音（`noiseRadius: 28`）が出て周囲の敵が寄ってくる。
  3. `skirmish`（三つ巴の小競り合い）：山賊グループとゾンビ亜種が同じエリアに湧いており、漁夫の利や戦車・地雷での一網打尽が狙える。
- **必須エクスポート**：
  - `ENCOUNTER_DEFS`
  - `createEncounterState()` → `{ active: [], completed: 0, cooldown: 0, nextId: 1 }`
  - `spawnEncounter(state, kind, x, z)` → 生成されたエンカウンター `{ id, kind, name, x, z, radius, timeLeft, guards: [...], loot, claimed, done }`（不正ID・NaN座標は `false`）
  - `stepEncounters(state, playerPos, enemies, dt, rng = Math.random)`：
    - 寿命カウントダウン、クリア／クレート開封判定（`playerPos` が `x, z` の 3m 以内で、キャンプなら周囲の見張りが片付いているかスニーク中）
    - 戻り値：`{ claimed: [{ id, kind, name, loot, noiseRadius }], expired: [id], activeCount }`

---

## タスク2：ステルス＆戦術ガジェット（消音器・石ころ投げ・煙幕）
- 作成ファイル：
  - `zombie-rogue/js/gadgets.mjs`
  - `zombie-rogue/tests/gadgets.test.mjs`

### 仕様
山賊・盗賊・強盗やゾンビ相手のステルス＆罠誘導をさらに楽しくするガジェットロジック。

- **ガジェット種別（`GADGET_DEFS` を export）**：
  1. `pebble`（石ころ／空き缶）：指定地点へ投げて音を出し、範囲内（10m）の未発見敵をそちらへ向かせる（無料・クールダウン2.5秒）。
  2. `smoke`（煙幕弾）：プレイヤー足元に煙幕（半径 5.5m・持続 8秒）を展開。煙の中にいる間は敵の視界から完全に隠れ、警戒中の敵も一時的に見失う（コスト：`cloth: 1, scrap: 1`）。
  3. `suppressor`（サプレッサー）：銃に装着する消音器（耐久 18発）。装着中は銃声の警戒半径を 22m → 5m に大幅縮小する（コスト：`scrap: 2, parts: 2`）。
- **必須エクスポート**：
  - `GADGET_DEFS`
  - `createGadgetState()` → `{ smokes: [], lures: [], suppressorShots: 0, pebbleCd: 0 }`
  - `craftGadget(state, stock, id)` → `smoke` はインベントリではなく即時発動または所持数加算（`stock.smokes`）、`suppressor` は `state.suppressorShots += 18`（物資不足・不正IDは `false`）
  - `throwPebble(state, x, z)` → クールダウン0なら誘引ポイントを追加して `{ x, z, radius: 10, duration: 5 }` を返す（CD中は `null`）
  - `deploySmoke(state, stock, x, z)` → `stock.smokes > 0`（または材料消費）で煙幕を展開
  - `consumeSuppressorShot(state)` → 装着中なら1発消費して `{ suppressed: true, noiseRadius: 5 }`、未装着なら `{ suppressed: false, noiseRadius: 22 }`
  - `stepGadgets(state, playerPos, dt)` → 期限切れの煙幕・誘引を掃除し、`{ inSmoke: boolean, activeLure: { x, z, radius } | null }` を返す

---

## タスク3：爽快感コンボ＆ラン内バフ（薙ぎ倒し・連続暗殺・大爆破）
- 作成ファイル：
  - `zombie-rogue/js/combos.mjs`
  - `zombie-rogue/tests/combos.test.mjs`

### 仕様
乗り物無双・罠一網打尽・連続ステルスキルの気持ちよさを数値と称号で返すコンボシステム。

- **撃破タグ（`cause`）**：`'stealth' | 'trap' | 'vehicle' | 'blast' | 'gun'`
- **必須エクスポート**：
  - `createComboState()` → `{ count: 0, timer: 0, best: 0, streakCause: null, scoreMul: 1, banner: '' }`
  - `registerKill(state, cause = 'gun', count = 1)`：
    - コンボ加算、タイマーリセット（6秒持続）、倍率更新（最大 `3.0`）
    - 特定条件で爽快な日本語称号 `banner` を返す：
      - `stealth` 2連続以上 → `'連続暗殺！'`
      - `vehicle` 3連続以上 → `'車両無双！'`
      - `trap` 3連続以上 → `'罠の達人！'`
      - `blast` 同時3体以上 or 3連続以上 → `'大爆破！'`
      - 合計コンボ 5 / 10 / 20 達成時 → `'5コンボ！'` 等
    - 戻り値：`{ count, scoreMul, banner, buff: { speedMul, reloadMul } }`
  - `stepCombo(state, dt)` → タイマー経過でコンボが途切れたらリセット
  - `comboBuffs(state)` → コンボ数に応じたラン内一時バフ `{ speedMul, reloadMul }`（例：5コンボ以上で移動 1.12倍・リロード 1.2倍、10コンボ以上で 1.2倍・1.35倍）

---

## タスク4：クラン派閥＆勢力間抗争（鉢合わせ喧嘩システム）
- 作成ファイル：
  - `zombie-rogue/js/factions.mjs`
  - `zombie-rogue/tests/factions.test.mjs`

### 仕様
山賊・盗賊・武装強盗はそれぞれ所属 **クラン派閥** を持ち、異なるクラン同士（および人間クラン vs ゾンビ）が街で鉢合わせると、プレイヤーがいなくても **勝手に喧嘩・抗争を始める** ロジック。

- **クラン定義（`CLAN_DEFS` を export）**：
  1. `iron_fang`（鉄牙団）：赤系アクセント（`color: 0xd94b38`）・好戦的な山賊クラン
  2. `night_crow`（夜鴉組）：紫紺系アクセント（`color: 0x5c4b8a`）・隠密＆素早い盗賊クラン
  3. `scrap_dogs`（廃鉄犬）：黄土系アクセント（`color: 0xd4a438`）・重装備の強盗クラン
- **必須エクスポート**：
  - `CLAN_DEFS`、`CLAN_IDS`
  - `rollClan(rng = Math.random)` → クランIDをランダムに返す
  - `areHostile(a, b)` → 2体（`{ faction, clan? }`）が敵対関係か判定する
    - 同じクラン同士、およびゾンビ同士は `false`
    - 異なる人間クラン同士は `true`（鉢合わせで喧嘩！）
    - 人間（`faction === 'human'`）とゾンビ（`faction === 'zombie'`）も `true`
  - `stepFactionFights(entities, dt, options = {})`：
    - `options`: `{ aggroRadius = 14, attackRange = 2.4, attackCooldown = 1.1, baseDamage = 14 }`
    - `entities` は `{ id, x, z, yaw, alive, faction, clan?, alerted?, fightCd?, fightTargetId? }[]`
    - プレイヤーを発見していない（`!alerted`）敵同士で、最も近い敵対相手が `aggroRadius` 以内にいると鉢合わせ抗争へ移行！
    - 戻り値：
      - `engagements: [{ attacker, target, dx, dz, dist }]`（移動・向きの誘導用）
      - `attacks: [{ attacker, target, damage, clanA, clanB }]`（`attackRange` 内でクールダウン消化時に発生するダメージイベント）
      - `skirmishCount`（現在抗争中のペア数）

---

## 完了時の報告内容
1. `node --test zombie-rogue/tests/*.test.mjs` の実行結果（全件パス）
2. 各モジュールの公開APIサマリー
