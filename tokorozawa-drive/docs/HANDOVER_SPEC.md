# 所沢ドライブシミュレータ 3D（`tokorozawa-drive`）技術引き継ぎ仕様書

> **最終更新**: 2026-12-29 · 対象版 **`v1.1.0`**（SWキャッシュ `game-tokorozawa-drive-v2` / ハブ `studio-shell-v245` / 基準コミット `eb33e1d4`）  
> 新しいセッションで作業を始める際は、まずこの文書と [CURRENT_WORK.md](CURRENT_WORK.md)・[WORK_REPORT.md](WORK_REPORT.md) を読んでください。

---

## 1. 作業環境・厳守ルール

| 項目 | 内容 |
| --- | --- |
| **作業ワークツリー** | `D:\Konbini_Astra_430\`（ブランチ `konbini-astra-block-430`、`origin/main` と同期） |
| **sparse-checkout** | `common` / `konbini-3d` / `tokorozawa-drive` のみ展開 |
| **編集してよい範囲** | **`D:\Konbini_Astra_430\tokorozawa-drive\` のみ** |
| **絶対に触らない場所** | `d:\スマホゲーム工房`（別セッションが並行稼働中） / `D:\Konbini_Astra_430\konbini-3d\`（`v4.13.1` で凍結保持） |
| **共有ハブファイル** | `sw.js`, `common/js/games-registry.js`, `index.html`, `common/js/app.js` は `studio-shell-v245` で登録済み。通常のゲーム更新では**変更しない** |
| **シェル環境** | Windows PowerShell 5.1（`&&` / `||` 不可、`;` と `$LASTEXITCODE` を使用） |
| **Python 環境** | Python 3.14（`numpy` / `pillow` / `scipy` / `playwright` / `opencv-python` 利用可、`shapely` **なし**） |

### Git・バージョン管理ルール
- `git add -A` / `git add .` 禁止。必ず `git add tokorozawa-drive/` のようにフォルダ指定でステージする。
- プッシュは `git push origin HEAD:main`。`credential.helper` / `cmdkey` / remote URL は絶対にいじらない。ハング時はローカルコミットで停止し、ユーザーに手動 push を依頼する。
- 更新時は必ず **3箇所を揃えて上げる**：
  1. `sw-assets.js` の `version`（例: `v2` → `v3`）と `gameVersion`（例: `1.1.0` → `1.2.0`）
  2. `js/engine.js` の `GAME_VERSION`（`tests/engine.test.mjs` が `sw-assets.js` と一致検証する）
  3. 変更したJSモジュールの内部 `?v=` を**参照元すべてで統一**（不整合だとESモジュールのシングルトンが分裂する）

---

## 2. プロダクト方針（ユーザー確定事項）

1. **「僕、アルバイトォォ！3D」から完全独立したドライブシミュレータ**
   - 目的：所沢市の実在の坂道・起伏・街並み・鉄道を「車で走る／空から眺める／好きな時に壊して戻す」。
   - 地形の高さ倍率は **原則 実寸1倍**。地元の人が走って「坂の始まり・頂上・下り坂の先の景色」が分かる精度を目指す。
2. **破壊・復元は無制限・無料・即時**
   - `BLAST_SPECS`（徒歩／車／空）および `RESTORE_COOLDOWN` はすべて **`cost: 0, cooldown: 0`**。
   - コスト・待ち時間・資金不足ロックは**再導入しない**。
3. **「僕アルバイト」の名残 UI・演出・効果音を一切出さない**
   - 黄色の叫びテロップ（`#k3-shout`）、店員撃退・侵入・会計・レジ・片付け等の通知（`#k3-notice`）、`⭐100%`・`¥` のHUD表示、店員・会計待ち・迷惑客の浮遊マーカー、店舗戦闘・レジ系の背景効果音を `spectate`（ドライブ／徒歩／空）では出さない。
   - 維持するもの：車の衝突音・クラクション・ラグドール着地音・建物崩壊音、空飛行（高度25m超）時のランドマークラベル。
4. **モバイル軽快性の維持と検証区分の明示**
   - 低ドローコール（バッチ化・`InstancedMesh`・ストリーミング）を守り、**PC Chromium 検証と iPhone 実機検証を必ず区別**して報告する（iPhone実機は現時点で**未検証**）。

---

## 3. 座標系・投影・標高基準

基準点：**ミニストップ 所沢美原町店**（埼玉県所沢市美原町1-2912-1）

- `LAT0 = 35.808318`, `LON0 = 139.461231`
- `SHIFT_E = 3.5`, `SHIFT_N = 2.8`
- `THETA = +6.0°`（正対通りが `+Z`、美原小学校方向が `+X` になる剛体回転）
- 局所換算：`M_PER_LAT = 111320.0`, `M_PER_LON = 111320.0 * cos(radians(LAT0))`
- 正逆変換（対称直交行列なので逆変換も同じ式形、`scripts/bake_mihara_1km.py`）：
  - `de = east - SHIFT_E`, `dn = north - SHIFT_N`
  - `x = de * sin(THETA) + dn * cos(THETA)`, `z = de * cos(THETA) - dn * sin(THETA)`
- **標高基準**: `ORIGIN_H0 = 71.58 m`（ゲーム内 `y = 0` が海抜 `71.58 m`、HUDは `71.58 + y` を絶対標高表示）
- **1 km セル番号**: `(gx, gz) = (Math.floor(x / 1000), Math.floor(z / 1000))`

### 主要地点のローカル座標とセル

| 地点 | ローカル `(x, z)` m | セル `(gx, gz)` | 備考 |
| --- | --- | --- | --- |
| 美原町（出発点店前） | `(-3.2, -3.2)` | `(-1, -1)` | 詳細1 kmコア中心（`r<=24..32m` は平坦固定） |
| 新所沢駅 | `(-258.5, -496.6)` | `(-1, -1)` | 1 km詳細コア北端 |
| 航空公園駅 | `(-966.2, 757.9)` | `(-1, 0)` | 4 km外周内（5 m動的追従） |
| 西所沢駅 | `(-1893.9, -188.5)` | `(-2, -1)` | 4 km外周内（5 m動的追従） |
| 所沢駅 | `(-2285.4, 1305.0)` | `(-3, 1)` | 4 km外周外 |
| 東所沢駅 | `(-1033.1, 4913.3)` | `(-2, 4)` | `(-1, 5)` ではない（v1.0.0で座標確認し修正済み） |
| 西武球場前駅 | `(-4754.3, -3228.4)` | `(-5, -4)` | 狭山丘陵パイロット域 |
| 西武球場前 急坂スポーン | `(-4274.1, -3708.2)` | `(-5, -4)` | `yaw = 0.748`、実在8 m舗装路（最大勾配 ~7.7%、標高 ~113.3 m） |

---

## 4. 地理空間データ＆3層地形・道路アーキテクチャ

### 使用データ出典（すべて公式オープンデータ）
- **国土地理院 PNG標高タイル（公式方式のみ）**：
  - 優先順：`dem5a_png` (z=15) → `dem5b_png` (z=15) → `dem5c_png` (z=15) → `dem_png` (z=14)。
  - 復号式：`v = (R<<16)+(G<<8)+B`、`v == 8388608` は欠損、それ以外は `(v < 8388608 ? v : v - 16777216) * 0.01`。
  - **2024年10月更新停止の旧テキスト形式 DEM（`.txt`）は今後一切使用しない。**
- **国土地理院 `optimal_bvmap-v1`**：道路中心線 `RdCL`・建物外周 `BldA`・鉄道 `RailCL`・注記 `Anno`。
- **国土地理院 `seamlessphoto`**：`mihara_ortho.webp`（1 km z=17）、`mihara_ortho_4km.webp`（4 km z=15）。
- **CODH 国勢調査2020 町丁・字境界**（CC BY 4.0）：所沢市 **165区域・3,636街区**（`assets/map/plan/`）。

### 3層ゾーニングと5 m実地形の接続方法

| ゾーン | 範囲 | 地面メッシュ | 道路・建物追従方式 |
| --- | --- | --- | --- |
| **Zone A：1 km詳細コア** | `max(\|x\|,\|z\|) <= 515 m` | `mihara_1km.json`（既存25 m DEM5A） | 既存建物・縁石の浮き防止のため**現行は既存DEM固定**（**第4段階で5 m適応予定**）。`515..555 m` で滑らかに5 mへ補間 |
| **Zone B：4 km外周** | `515 m < max(\|x\|,\|z\|) <= 2000 m` | `mihara_outer_ortho_terrain`（`200×200`, `-0.22 m`） | 5 mセル（`[-2..1]^2`）のロード／解放時に **`syncOuterMeshesForRegion()`** で地形・外周道路（`6 m`分割, `+0.045 m`）・白線（`+0.105 m`）・`avenue.refreshRoadHeights()`・`placeholderHouses.syncGround()`・`outerBeacons` を一括再追従。緑の5 mメッシュ二重描画はしない |
| **Zone C：所沢市全域** | `max(\|x\|,\|z\|) > 2000 m` | `terrain-5m.js` の頂点カラー陰影メッシュ（`100×100`, `-0.38 m`, 5 m等高線ニュアンス） | `city-roads.js` の **`refreshCellFor5m()`** で粗い地面を非表示にし、細街路＆幹線を `6 m` 分割（`+0.16 / +0.24 m`, 白縁線 `+0.31 m`, `polygonOffset`）で再構築。旧200 m幹線は **`depressCoarseMajorInCell()`** で `-1.5 m` 沈めて浮き防止 |

### 5 m地形バイナリセル規格（`assets/map/terrain-5m/`）
- ファイル：`t{gx}_{gz}.bin` ＋ `index.json`（SWでは `index.json` のみプリキャッシュ、`t*.bin` はオンデマンド遅延キャッシュ）。
- 形式：**`201×201` 共有境界頂点・Int16 LE cm相対標高（`ORIGIN_H0 = 71.58 m`）＝ `80,802 B`（78.9 KiB / セル）**。
- 境界保証：現在収録の優先16セル（`dem5a_png` 有効画素 100.0%）で隣接16組すべて **シーム誤差 `0 cm`**。未ロード辺のみ **`28 m` 幅**で粗いDEMへスムーズブレンド。

**収録済み16セル**:
- 西武球場前・山口・狭山湖（6）：`(-5,-4), (-5,-3), (-5,-2), (-4,-4), (-4,-3), (-4,-2)`
- 美原町・新所沢・航空公園（6）：`(-2,-1), (-2,0), (-1,-1), (-1,0), (0,-1), (0,0)`
- 所沢駅・西所沢駅（2）：`(-3,-1), (-3,1)`
- 東所沢駅周辺（2）：`(-2,4), (-1,4)`

---

## 5. 技術的手法一覧

- **マテリアル・PBR**:
  - Poly Haven CC0（アスファルト・ひびコンクリート・テラゾ・外壁タイル・小物glTF 5種）＋ MatSynth 事前ベイク WebP（`assets/textures/matsynth/`）。
  - 鉄道・電車は `scripts/bake_train_pbr.py` による独自手続PBR WebP 17枚（計312.5 KB、`R=AO, G=Rough, B=Metal` の `arm` 準拠・ノーマル・夜間Emissive）。
  - 街路樹は BOB 3段階LOD GLB（`assets/avenue/spreading.glb`, `upright.glb`）。
- **鉄道・電車（`js/railways.js`）**:
  - 西武新宿線・池袋線ほか市内全域 約45 km の狭軌（`1,067 mm`）複線（バラスト・PC枕木・鋼製レール4本・架線柱・架線）。
  - 西武2000系風イエロー＋30000系風ステンレスの **6編成・32両** が台車ピッチ角で線路勾配を追従（**第6段階で高架・踏切・地下道の独立高度へ拡張予定**）。
- **ランドマーク差し替え規格（`js/landmark-spec.js` / [LANDMARK_SPEC.md](LANDMARK_SPEC.md)）**:
  - `SPEC` 定義＋`bounds()`＋`build<Name>(ctx)` の3点セット。`CUSTOM_LANDMARK_SPECS` へ1行足すだけで暫定住宅（`placeholder-houses-near.json` 1,100棟）やGSI建物を自動置換。参照実装は `js/seven-eleven.js`（`createBoxBatch` で低ドローコール化）。
- **走行物理＆カメラ（`js/drive.js`, `js/scene-controller.js`）**:
  - 連続SAT（`sweepBox`）衝突、道路勾配 `computeRoadGrade`、勾配加速度 **`-9.81 * grade * 1.15`**、停車ブレーキ時の坂道ホールド、`roadAttitude` による4輪ピッチ・ロール追従。
  - 追従カメラは前方 `18 m` の路面高さを参照し、坂の頂上を越える瞬間に視界が開けるようピッチ調整。
  - 人体・車両接触ラグドールは `cannon-es 0.20.0`（`js/ragdoll.js`）。
- **低負荷破壊アーキテクチャ（`js/destruction-engine.js`, `js/crash-view.js`, `js/store-layout.js`）**:
  - 衝突瞬間のフリーズ防止策を維持すること：`warmup()` によるシェーダー事前コンパイル、煙 `SpriteMaterial` 共有、部分VBO更新（`pos.addUpdateRange`）、`removeTownCollidersByBldId` の O(1) 削除、動的瓦礫コライダーの整数キー管理＆分離、`ram()` パネル数上限（`8×4`）。

---

## 6. 主要ファイルマップ＆検証コマンド

### 主要ファイル
| パス | 役割 |
| --- | --- |
| `js/index.js` | UI・入力・HUD・ドライブ主役タイトル・不要テロップ/背景SFX抑止 |
| `js/engine.js` | 状態管理・`GAME_VERSION`・無料/無制限破壊・`SEIBU_KYUJO_SPAWN`・`warpToSeibuKyujo()` |
| `js/terrain-5m.js` | 5 mバイナリ地形ストリーミング・優先順位制御・28 mブレンド・陰影メッシュ |
| `js/mihara-town.js` | 3層統合 `getUnifiedGroundY`・4 km外周メッシュ動的再同期 `syncOuterMeshesForRegion` |
| `js/city-roads.js` | 全市200 m道路網・1 kmセル細街路・5 m対応 `refreshCellFor5m`・`depressCoarseMajorInCell` |
| `js/avenue.js` | 街路樹・縁石・外周細街路 `refreshRoadHeights` |
| `js/placeholder-houses.js` | 暫定住宅1,100棟（昼夜・破壊・`syncGround`） |
| `js/drive.js` | SAT衝突・`computeRoadGrade`・坂道加減速＆ホールド |
| `js/scene-controller.js` | Three.js r188 描画・前方18 m見通し追従カメラ・マーカー制御 |
| `js/railways.js` | 3D複線鉄道・PBR電車6編成32両 |
| `js/landmark-spec.js` / `js/seven-eleven.js` | 差し替え規格・セブン-イレブン参照実装 |
| `js/destruction-engine.js` / `js/store-layout.js` | 破壊物理・O(1)コライダー管理 |
| `scripts/bake_terrain_5m.py` | 公式PNG標高タイル → `201×201` `.bin`・報告画像ベイク |
| `scripts/terrain_5m_qa.py` | PC Chromium 実画面QA（ハブ／西武球場前／美原町／4 km外周5 m接地） |
| `scripts/route_qa.py` / `scripts/cache_qa.py` | SWオフラインキャッシュ＆旧版パージ検証 |
| `tests/terrain-5m.test.mjs` | 16セル境界0 cm・勾配物理・`placeholderHouses.syncGround` 検証 |

### 検証・ベイクコマンド（PowerShell）
```powershell
Set-Location D:\Konbini_Astra_430\tokorozawa-drive

# 単体テスト（現在 98/98 PASS）
node --test --test-concurrency=1 tests\*.test.mjs

# PC Chromium 実画面QA（01〜04 PNG出力＋めり込み・テロップ・無料破壊アサーション）
python -B -X utf8 scripts/terrain_5m_qa.py

# SWオフラインキャッシュ検証（旧キャッシュ自動パージ確認）
python -B -X utf8 scripts/route_qa.py cache

# 5m地形ベイク（実行後、コミット前に scripts/.cache_gsi_dem を削除すること！）
python -B -X utf8 scripts/bake_terrain_5m.py
```

---

## 7. 壊れやすい箇所・既知の落とし穴

1. **ESモジュール `?v=` 分裂**: `index.js`・`scene-controller.js`・`store-builder.js`・`mihara-town.js`・`kita-campus.js` で `?v=` がズレると `store-layout.js` / `engine.js` 等のシングルトンが二重化する。更新時は `Select-String` で横断確認する。
2. **非同期5 mロードと静的メッシュのズレ**: 5 mセルが後から届いた時、静的メッシュ（道路・地面・住宅・ガードレール等）を更新し忘れると車がめり込む／建物が浮く。新しい地物を追加したら `syncOuterMeshesForRegion()` や `onCellLoaded` に接続すること。
3. **急斜面での道路クリッピング**: 粗い三角形メッシュは急な凹凸で道路より上に飛び出し得る。道路の `yOff`（`+0.045〜+0.24 m`）＋ `polygonOffset`、地形側の沈め（`-0.22〜-0.38 m`）を保つこと。
4. **Playwright 複数タブでの rAF スロットリング**: バックグラウンドタブの `requestAnimationFrame` は止まる。QAスクリプトでは単一タブを再利用し、`setTimeout` フォールバックを併用する。
5. **`.cache_gsi_dem` の誤コミット**: `bake_terrain_5m.py` が作るキャッシュフォルダはコミット前に必ず削除する。
6. **ハブ経由ローカルQAの404**: `D:\Konbini_Astra_430` は sparse-checkout のため他15ゲームの `sw-assets.js` が404になるが、`tokorozawa-drive` 由来の404は0件であること。
7. **`tests/shift-home.test.mjs`**: `engine.js` の `_setNotice()` 契約に依存しているため、通知抑止は `js/index.js` 側で行うこと。

---

## 8. 8段階ロードマップ進捗と次セッションの優先タスク

| 段階 | 内容 | 状態 |
| --- | --- | --- |
| 第1段階 | 優先16セルの公式PNG DEM5A取得・標高/傾斜図作成 | **完了**（`v1.0.0`） |
| 第2段階 | 5 mバイナリ地形ストリーミング基盤 | **完了**（`v1.0.0`〜`v1.1.0` 4km外周追従） |
| 第3段階 | 西武球場前周辺の急坂道路追従パイロット | **完了**（`v1.0.0`） |
| **第4段階** | **美原町1 km詳細コア（`<=515 m`）の建物基礎・擁壁・駐車場スロープを5 m地形へ適応** | **次（最優先）** |
| 第5段階 | 坂道走行物理（加減速・ホールド）＆頂上見通しカメラ | **完了**（`v1.0.0`） |
| **第6段階** | **鉄道・踏切・高架橋・地下道の独立高度設計（地表面DEMとの分離）** | 未着手 |
| **第7段階** | **優先16セル以外の所沢市全域へ `bake_terrain_5m.py` を展開** | 未着手 |
| **第8段階** | **PC・iPhone実機でのメモリ／ストリーミング／走行FPS総合検証** | 未着手（iPhone未検証） |

併せて進められる改善候補：
- ランドマーク差し替え（[LANDMARK_SPEC.md](LANDMARK_SPEC.md)）：西武球場前（ベルーナドーム）・所沢駅・航空公園など
- 郊外5 mセル（西武球場前など）への樹木・電柱・ガードレール・暫定住宅の順次配置
- **次セッション最初に確認するとよいこと**：まずは `D:\Konbini_Astra_430\tokorozawa-drive` で `git status` と `node --test --test-concurrency=1 tests\*.test.mjs` を実行し、ユーザーが次に優先したい段階（第4段階／第6段階／第7段階／iPhone実機フィードバック）を確認して着手する。
