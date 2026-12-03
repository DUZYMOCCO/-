# 境界街（zombie-rogue）夜間 DeepSeek 4.1 大量バッチ計画書

> **目的**：就寝中に **DeepSeek 4.1 Flash（`--provider commandcode --reasoning low`）** を多段ループで自動稼働させ、現在実行中の **Sol 6.2（空・星空・川：`sky_water.mjs` / `day_night.mjs` / `scenery.mjs` / `render_profile.mjs` / `index.js`）と一切ファイル競合しない領域** で、大量の建築モジュール・生態系 AI・世界観ログ・料理システム・大規模バランス検証を一気に量産する。

---

## 0. 絶対ルール（Sol 6.2 との衝突防止＆安全運用）
1. **編集禁止ファイル（Sol 6.2 専有領域）**：
   - `js/sky_water.mjs`, `js/day_night.mjs`, `js/scenery.mjs`, `js/render_profile.mjs`, `js/index.js`, `js/frontier_map.mjs`, `sw-assets.js`, `docs/CURRENT_WORK.md`, `docs/WORK_REPORT.md`
   - 既存テスト 449 件は 1 行も書き換えない。
2. **編集許可範囲（完全独立モジュール＆新規テストのみ）**：
   - `zombie-rogue/js/landmarks/*.mjs`（新規ランドマーク・ファサード独立モジュール）
   - `zombie-rogue/js/wildlife.mjs`, `js/lore_notes.mjs`, `js/cooking_recipes.mjs`（新規独立ロジック）
   - `zombie-rogue/tools/balance_sim.mjs`（大規模バランスシミュレーター）
   - `zombie-rogue/tests/overnight_*.test.mjs`（各フェーズ専用テスト）
   - `zombie-rogue/docs/OVERNIGHT_REPORT.md`（各フェーズの進捗・計測ログ追記）
3. **共通規格（必読スキル）**：
   - 建築・ライティング：`d:\スマホゲーム工房\.agents\skills\postapoc-building-lighting\SKILL.md`
   - 既存お手本：`zombie-rogue/js/ruin_facade.mjs`（`makeWeatheredSignAtlas`, `createFacadeBatch`）および `zombie-rogue/js/ab_bus_shelter.mjs`
4. **省消費＆ハング防止**：
   - 1 フェーズ = 1 モジュール＋1 テストに分割し、`--reasoning low` で確実に完了させる。
   - 各フェーズ終了ごとに `node --test zombie-rogue/tests/*.test.mjs` を実行し、失敗したら最大 2 回まで自動修正ループを回す。

---

## 1. 全 10 フェーズ（夜間ループ・タスク一覧）

### Part I：ポストアポカリプス建築量産パック（6 棟・新スキル完全準拠）
すべて `js/landmarks/<id>.mjs` として独立実装（`build<Name>Spec()` でコライダー最小箱 20〜30 箱以内＋屋内物資＋`porchLight` 有無を返し、`attach<Name>(THREE, { scene, world, origin })` で `ruin_facade.mjs` の `makeWeatheredSignAtlas` / `createFacadeBatch` を使って **追加ドローコール 5〜8 以下・`dispose()` 完備** で描画する規格に統一）。

| Phase | 対象モジュール | 種別・ライティング | 造形・ディテール要件 |
| --- | --- | --- | --- |
| **P01** | `js/landmarks/gas_station.mjs` | **真っ暗な廃墟**（無灯火） | 廃ガソリンスタンド「境界石油」。傾いたキャノピー屋根、錆びた給油機 2 基、価格看板（「レギュラー ---円」）、割れた事務所窓、消灯蛍光灯、床の油染み＆ガラス片。物資：燃料 2・部品 2。 |
| **P02** | `js/landmarks/clinic.mjs` | **真っ暗な廃墟**（無灯火） | 廃診療所「境界内科」。退色した赤十字＆診療時間看板、割れガラス受付カウンター、傾いた薬品棚、待合長椅子、床に散らばるカルテ・空瓶。物資：薬品 3・布 2。 |
| **P03** | `js/landmarks/koban.mjs` | **真っ暗な廃墟**（無灯火） | 廃交番「境界北交番」。消灯した赤い丸灯（発光なし）、錆びた「KOBAN」看板、掲示板（退色した手配書・避難案内）、割れ窓、傾いた机とロッカー。物資：部品 2・鉄くず 3。 |
| **P04** | `js/landmarks/station_stop.mjs` | **真っ暗な廃墟**（無灯火） | 廃無人駅ホーム「旧・境界駅」。朽ちた駅名標、錆びた屋根柱、傾いた木製ベンチ、壊れた改札柵、時刻表パネル、割れた待合ガラス。物資：鉄くず 3・布 2。 |
| **P05** | `js/landmarks/school_gate.mjs` | **真っ暗な廃墟**（無灯火） | 廃校の校門＆守衛室「境界第一小」。コンクリート門柱・錆びた半開き鉄門扉、守衛室の割れ窓、退色した校章プレート＆掲示板、傾いた机。物資：非常食 2・布 2。 |
| **P06** | `js/landmarks/survivor_camp.mjs` | **生きた建造物**（`porchLight` あり） | コンセプトアート 5 枚目モチーフ「生存者の焚き火小屋」。割れ窓の廃室内に **ドラム缶焚き火（`porchLight` 座標定義・暖色木炭と炎の非発光/控えめ表現）**、工具と釘バットが載る作業台、毛布と寝袋。夜に遠くから希望の明かりが見える拠点パーツ。 |

### Part II：生態系 AI・世界観ログ・サバイバル拡張（3 モジュール・純データ＆テスト）

| Phase | 対象モジュール | 内容・要件 |
| --- | --- | --- |
| **P07** | `js/wildlife.mjs` | コンセプトアート 2 枚目（清流の鹿）・4 枚目（朝焼けの鳥の群れ）用の **野生動物エコシステム純ロジック**。鹿（水飲み→警戒→逃走、プレイヤーの隠密倍率＆懐中電灯に反応）と鳥の群れ（上空旋回・銃声や急接近で一斉飛び立ち）の状態機械＋座標更新＋30 テストケース。 |
| **P08** | `js/lore_notes.mjs` | 境界街の各地（廃墟 4 棟＋南北ランドマーク＋P01〜P06 の 6 棟＋川・ハイウェイ）に配置する **全 36 通の廃墟メモ・無線傍受ログ・世界観アーカイブ**。エリア別テーブル、未取得優先抽選、既読管理、シリアライズ、全 36 通の整合＆重複ゼロ検証テスト。 |
| **P09** | `js/cooking_recipes.mjs` | 焚き火・シェルターで作れる **サバイバル料理 12 種＋状態異常ケア（低体温・空腹・感染抑止・隠密ハーブ茶等）**。既存リソース（`food`, `meds`, `cloth`, `fuel` 等）との整合、効果時間・バフ上限クランプ、全レシピの経済バランス単体テスト。 |

### Part III：大規模モンテカルロ・バランス検証ループ（重め計算タスク）

| Phase | 対象モジュール | 内容・要件 |
| --- | --- | --- |
| **P10** | `tools/balance_sim.mjs` | 既存の `growth.mjs` / `armor.mjs` / `arsenal.mjs` / `throwing_knife.mjs` / `stealth.mjs` / `day_night.mjs` / `cooking_recipes.mjs` を読み込み、**3 プレイスタイル（隠密暗殺型・軽装機動型・重装正面型）× 昼夜サイクル × 3,000 ラン（計 9,000 シミュレーション）** を実行。極端な破綻（無限稼ぎ・詰み・隠密 0% 固定等）を自動検出し、`docs/OVERNIGHT_REPORT.md` に統計表と改善提案を出力。 |

---

## 2. 朝の統合手順（人間＋親エージェントが 5 分で合体）
1. `docs/OVERNIGHT_REPORT.md` と `node --test zombie-rogue/tests/*.test.mjs` で全フェーズの成果を確認。
2. 気に入った `js/landmarks/*.mjs` を `frontier_map.mjs` の `roadsideLandmarks` と `index.js` に接続（1 棟 2 行の登録だけ！）。
3. `wildlife.mjs` / `lore_notes.mjs` / `cooking_recipes.mjs` を順次 `index.js` へ接続してリリース。

---

## 3. 夜間自動実行コマンド（PowerShell）
寝る前に通常の PowerShell で以下を実行するだけ（Codex 枠はゼロ消費、DeepSeek 4.1 Flash のみ使用）：

```powershell
cd D:\スマホゲーム工房
powershell -ExecutionPolicy Bypass -File zombie-rogue\tools\run_overnight_deepseek.ps1
```
