# 所沢ドライブシミュレータ 3D — 現在地（`v1.0.0`）

- **版**: ゲーム `v1.0.0` / SWキャッシュ `game-tokorozawa-drive-v1` / ハブ `studio-shell-v245`
- **テスト結果**: `node --test --test-concurrency=1 tests\*.test.mjs` → **97/97 PASS**
- **ブラウザQA（PC Chromium）**: ハブ表示・西武球場前の急坂（`113.3m / -5.7%`）・美原町（`71.6m / ±0.0%`）すべて確認済み（`pageErrors: 0`）。**iPhone実機は未検証**。
- **オフラインキャッシュ**: `scripts/route_qa.py cache` PASS（`game-tokorozawa-drive-v1`, `159` files, `lazyBin: true`）
- **分離元**: `konbini-3d/`（`v4.13.1`）は無変更のまま保持

## 主な機能
- 工房ハブ「オープンワールド（3D試作）」の **所沢ドライブシミュレータ 3D** から直接起動
- **国土地理院 5m実地形（PNG標高タイル DEM5A）優先16セル**
  - 西武球場前・山口・狭山湖：`(-5,-4), (-5,-3), (-5,-2), (-4,-4), (-4,-3), (-4,-2)`（最大高低差 **55.7m**）
  - 美原町・新所沢・航空公園：`(-2,-1), (-2,0), (-1,-1), (-1,0), (0,-1), (0,0)`
  - 所沢駅・西所沢駅：`(-3,-1), (-3,1)`
  - 東所沢駅周辺：`(-2,4), (-1,4)`
  - 全セル `201×201` 共有頂点・`80,802 B`、隣接16組の境界誤差 **`0 cm`**
- **進行方向優先ストリーミング**: `js/terrain-5m.js` がバイナリ取得・解放・未ロード辺28mブレンド・標高陰影メッシュを担当
- **急坂道路追従**: `js/city-roads.js` の `refreshCellFor5m()` が細街路＆幹線を `6 m` 分割で5m路面へ再構築
- **坂道物理＆カメラ**: `js/drive.js` が勾配加速度・ブレーキ時坂道ホールド、`js/scene-controller.js` が前方18m見通しカメラを制御
- **既存機能維持**: 鉄道（6編成32両 PBR）・セブン-イレブン・暫定住宅1,100棟・区画図（Mキー）・破壊＆復元

## 次のステップ（所沢市全域・実地形再現計画の続き）
1. **第4段階**: 美原町 1km詳細コア（現在 `max(|x|,|z|) <= 515m` は既存DEMで接地固定）の建物基礎・擁壁・駐車場スロープを5m地形へ完全適応
2. **第6段階**: 鉄道・踏切・高架橋・地下道の独立高度設計（地表面DEMとの分離）
3. **第7段階**: 優先16セル以外の所沢市全域へ `bake_terrain_5m.py` を展開
4. **第8段階**: iPhone実機でのメモリ・ストリーミング・走行FPS実測

## 動作確認コマンド
```powershell
Set-Location D:\Konbini_Astra_430\tokorozawa-drive
node --test --test-concurrency=1 tests\*.test.mjs
python -B -X utf8 scripts/terrain_5m_qa.py
python -B -X utf8 scripts/route_qa.py cache
```
