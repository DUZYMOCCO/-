# 第2弾 実装報告（DeepSeek 担当分・未統合）

作業指示書: `docs/DEEPSEEK_TASKS_2.md`
状態: **モジュールとテストのみ完成。ゲーム本体へは未統合**（統合は別セッション担当）
既存ファイル: 無変更（`git status` で新規8ファイルのみ）

## 検証結果
`node --test zombie-rogue/tests/*.test.mjs` → **85/85 パス**（既存54＋新規31）

| ファイル | テスト数 |
| --- | --- |
| `tests/encounters.test.mjs` | 7 |
| `tests/gadgets.test.mjs` | 9 |
| `tests/combos.test.mjs` | 7 |
| `tests/factions.test.mjs` | 8 |

## 追加ファイルと公開API

### `js/encounters.mjs`（動的エンカウンター）
- `ENCOUNTER_DEFS`: `bandit_camp`（敷地9m・見張り3体＝bandit/thief/robber が別クラン）, `supply_drop`（60秒・`noiseRadius: 28`）, `skirmish`（14m・人間3＋ゾンビ4）
- `createEncounterState()` → `{ active, completed, cooldown, nextId }`
- `spawnEncounter(state, kind, x, z)` → エンカウンター or `false`。`guards` は `{ kind, faction, clan, x, z, yaw }` の**配置済みスポーン指示**（`yaw` は zombie-rogue の前方向 `(-sin, -cos)` 基準で中心/相手陣営を向く）
- `stepEncounters(state, playerPos, enemies, dt, rng)` → `{ claimed, expired, activeCount }`
  - 判定半径3m。`playerPos.sneaking` で強奪可（camp/skirmish）。camp は敷地内の生存敵ゼロでも可、skirmish は残り1体以下で可、drop は即時
  - `state.cooldown` はスポーン間隔の目安として設定・減算するだけで、`spawnEncounter` を自動では拒否しない

### `js/gadgets.mjs`（ステルスガジェット）
- `GADGET_DEFS`: `pebble`（CD2.5秒・誘引10m/5秒）, `smoke`（布1+鉄1・5.5m/8秒）, `suppressor`（鉄2+部品2・18発・銃声22m→5m）
- `createGadgetState()` → `{ smokes, lures, suppressorShots, pebbleCd }`
- `craftGadget` / `throwPebble` / `deploySmoke` / `consumeSuppressorShot` / `stepGadgets` → `{ inSmoke, activeLure }`

### `js/combos.mjs`（コンボ＆ラン内バフ）
- `createComboState()` / `registerKill(state, cause, count)` → `{ count, scoreMul, banner, buff }` / `stepCombo` / `comboBuffs`
- 称号: `連続暗殺！`（stealth2連）/`車両無双！`（vehicle3連）/`罠の達人！`（trap3連）/`大爆破！`（blast同時3体 or 3連）/`5・10・20コンボ！`
- 倍率 `1 + count*0.05`（上限3.0）、6秒でリセット（`best` は保持）。連続数は `state.streak` に保持

### `js/factions.mjs`（クラン抗争）
- `CLAN_DEFS` / `CLAN_IDS`: `iron_fang`(0xd94b38), `night_crow`(0x5c4b8a), `scrap_dogs`(0xd4a438)
- `rollClan` / `areHostile` / `stepFactionFights(entities, dt, options)` → `{ engagements, attacks, skirmishCount, skirmishes }`
- **`alerted` の敵は抗争に参加しない**（双方未発見のときだけ鉢合わせる）。各員は最寄りの敵対相手1体を選び `fightTargetId` を更新。ダメージはイベント返しのみで HP は減らさない（適用は呼び出し側）

## 統合時の注意
1. 新資源は `parts`（機械部品）と `fuel`（燃料）前提。`stock.meds` も使用。
2. 罠・車両・モンスターと同じく「判定はモジュール、実ダメージ適用は呼び出し側」の分担。
3. 失敗系はすべて「状態を変えず `false` / `null`」。
4. 統合後、`docs/CURRENT_WORK.md`（現在地）と `docs/WORK_REPORT.md`（作業報告）への追記が必要。**この2ファイルは既存ファイルのため本作業では触っていない。**

## 現在地への反映案（統合セッション向け）
- 仕様に「動的エンカウンター（山賊キャンプ／投下物資／三つ巴）」「ステルスガジェット（石ころ／煙幕／サプレッサー）」「コンボ＆バフ」「クラン抗争（鉄牙団・夜鴉組・廃鉄犬）」を追加
- ファイル構成に `encounters.mjs` / `gadgets.mjs` / `combos.mjs` / `factions.mjs` を追加
- テスト件数を 85 件へ更新
