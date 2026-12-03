# Round 31 (DeepSeek 4.1): 南北2ランドマーク「いいとこ取り」統合タスク

## 目的
以下の 2 つの作業コピー（**読み取り専用・絶対に変更しない**）の成果物を「いいとこ取り」して、工房本体 `D:\スマホゲーム工房\zombie-rogue` に両方同時に統合する。

1. **Hermes-A（北・東路肩）**：`D:\工房比較-境界街\hermes-a\zombie-rogue\`
   - **廃バス待合所「境界北口」**（`ab_bus_shelter`）
   - 採用する強み：`map.roadsideLandmarks` 設計、コライダー最小（33箱）＋描画専用局所バッチ分離、既存 `ruins`／既存プロップ RNG／既存テスト無変更、高精細な看板・時刻表・路線図・ベンチ・備蓄ケース。
2. **Codex-B（南・西路肩）**：`D:\工房比較-境界街\codex-b\zombie-rogue\`
   - **廃道路管理詰所（R2）**（`ab_road_office`）
   - 採用する強み：`findCampLight` を再利用した夜間玄関灯（`porchLight`、光源追加ゼロ）、`scenery.mjs` の低い建物（`height < 4.5`）への垂れツタ除外、国道2号南側の路肩詰所＋作業用ロッカー回収。

## 厳守事項
- **編集範囲は `D:\スマホゲーム工房\zombie-rogue\` のみ**。`D:\工房比較-境界街\` 配下は読み取り専用。
- **既存テストファイル（`frontier_map.test.mjs`, `open_world.test.mjs`, `ruin_loot.test.mjs` 等）は一切書き換えない**。
- **総箱数上限（1,400 箱）を 640m / 1,200m / 2,000m の全サイズで余裕を持って守る**（目標：最大 1,385 箱以下）。
- `sw-assets.js`・`?v=`・`WORK_REPORT.md`・`CURRENT_WORK.md` の更新および `git commit` は親エージェントが行うため触らないこと。
- ブラウザ起動・スクショ撮影・Vision API 呼び出しは不要（今回は既存検証済みコードのクリーン統合＋Node テスト全件 pass までで完了とする）。

## 実装手順

### 1. 廃バス待合所（Hermes-A ベース）の移植
- `D:\工房比較-境界街\hermes-a\zombie-rogue\js\ab_bus_shelter.mjs` を `zombie-rogue/js/ab_bus_shelter.mjs` へコピーし、ランドマーク定義に **夜間玄関灯 `porchLight`** を追加する：
  - 待合所の入口中央 `(x=7.72, z=-73.735)` の軒下付近：`porchLight: { x: 7.45, y: 2.35, z: -73.74 }`（既存の `findCampLight` で夜間ライト OFF 時にもほんのり照らされるようにする）。
- `D:\工房比較-境界街\hermes-a\zombie-rogue\tests\ab_bus_shelter.test.mjs` を `zombie-rogue/tests/ab_bus_shelter.test.mjs` へコピー。
  - 注意：`ab_bus_shelter.test.mjs` 内に「A の 33 箱を除いた既存箱数と完全一致」などの厳密比較テストがある場合は、**`ab_road_office` の箱数も同時に乗る前提**に整合させるか、ランドマーク配列（`map.roadsideLandmarks`）の合計コライダー箱数を差し引いて既存不変を検証するよう綺麗に調整する。

### 2. 廃道路管理詰所（Codex-B）を「コライダー最小＋局所バッチ分離」方式へ最適化して移植
- `D:\工房比較-境界街\codex-b\zombie-rogue\js\ab_road_office.mjs` を読み込み、`zombie-rogue/js/ab_road_office.mjs` として移植・整理する。
- **重要（1,400 箱上限対策＆設計統一）**：
  - `buildAbRoadOffice(B)`（または既存名 `addRoadOffice(B)` もエイリアス export して互換維持）では、`B`（マップの `boxes`）には **当たり判定に必要な構造箱のみ（床・外壁・入口枠・腰壁・屋根・基礎ステップなど、最大 28 箱以内）** を登録し、**`map.ruins` ではなく `map.roadsideLandmarks`** にオブジェクトを返す。
  - 装飾・什器パーツ（`R2` 看板板・ブロック文字・窓の縦桟や割れガラス・路肩の縞バリケード・室内の路線図・作業台・非常ケース・作業用ロッカー本体・玄関灯器具など、当たり判定不要またはロッカー本体以外の細かいパーツ）は、`attachAbRoadOffice(T, { scene, world, map })` として **描画専用の局所グループ** で生成する（`ab_bus_shelter.mjs` の `attachAbBusShelter` と同じパターン！）。
  - ロッカーの見た目メッシュは、回収済み（クールダウン中）になってもロッカー自体は残しつつ上の非常用ケース等を非表示にする（または `ab_bus_shelter` 同様に同期メソッド `sync(field)` を持たせる）。
  - `porchLight`（Codex-B の玄関灯座標）と屋内限定物資（部品 2・鉄くず 3・薬品 1、屋内矩形内のみ回収可、150 秒クールダウン）は Codex-B の仕様をそのまま維持する。
- `D:\工房比較-境界街\codex-b\zombie-rogue\tests\ab_road_office.test.mjs` を `zombie-rogue/tests/ab_road_office.test.mjs` へ移植し、`map.roadsideLandmarks` から `ab_road_office` を参照するよう合わせる（道路→入口→ロッカー→出口の往復、壁衝突、外から回収不可、3 サイズの車線クリアランス、総箱数 1,400 未満をすべて検証！）。

### 3. 本体モジュールへの統合（Hermes-A ＋ Codex-B の差分をマージ）
以下のファイルを両作業コピーの差分を参考に綺麗に統合する：
- `zombie-rogue/js/frontier_map.mjs`：
  - 既存の地図生成完了後、`map.roadsideLandmarks = [buildAbBusShelter(B), buildAbRoadOffice(B)]` のように両方登録する（既存 `map.ruins` 4 棟は変更しない）。
- `zombie-rogue/js/field.mjs`：
  - Hermes-A の `roadsideLandmarks` の屋内物資回収ループ＋クールダウン管理を採用し、Codex-B の「屋内矩形外からは回収不可（`insideOnly` / 境界チェック）」を両ランドマークで確実に効かせる。
- `zombie-rogue/js/env_overgrown.mjs`：
  - Hermes-A 同様、`map.roadsideLandmarks` を散布障害物には含め、既存抽選アンカーには足さない。
- `zombie-rogue/js/environment_surfaces.mjs`：
  - 両者が調整した「短い奥行きの開口・日陰開口の強すぎる光芒抑制」を適用。
- `zombie-rogue/js/scenery.mjs`：
  - Codex-B の `if (r.height < 4.5) continue;` を適用（低い建物に旧ビル用垂れツタが掛からないようにする）。
- `zombie-rogue/js/index.js`：
  - `attachAbBusShelter` と `attachAbRoadOffice` を描画登録し、回収状態同期と `destroy()` 時の破棄を行う。
  - `findCampLight(f, pos)` で `f.roadsideLandmarks`（および `map.roadsideLandmarks`）の `porchLight` を巡回するようにし、**夜のライト OFF 時も北の待合所・南の詰所の両方がほのかに光る**ようにする！
  - `ruin.ambush` のガード `if (!ruin.ambush?.length || this.ruinAmbush.has(ruin.id)) continue;` も入れて安全にする。

### 4. 検証
- `node --test zombie-rogue/tests/ab_bus_shelter.test.mjs`
- `node --test zombie-rogue/tests/ab_road_office.test.mjs`
- `node --test zombie-rogue/tests/*.test.mjs`（**全件 pass・既存テスト無改変**を確認）
- 640m / 1,200m / 2,000m それぞれの総箱数（1,400 未満であること）を報告すること。
