# 第15弾 DeepSeek 4.1 Flash 担当指示書：屋内家具 GLB ローダー・廃墟4棟の雑然レイアウト・旧箱家具差し替え＆テスト

あなたは第15弾のうち、**ランタイム実装・廃墟4棟の家具レイアウト・テスト（物量担当）** を担当します。
3Dモデル（`zombie-rogue/assets/models/interior_props.glb`）は並行セッション（Sol 6.2 high）が以下の契約どおりに造形中です。**ファイル衝突を防ぐため編集範囲を厳守**してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/interior_props.mjs`（新規）
  - `zombie-rogue/tests/interior_props_layout.test.mjs`（新規）
  - `zombie-rogue/js/ruin_buildings.mjs`（古い箱家具 `deco()` を整理して `interior_props.glb` と重複しないようにする。外壁・床・階段・開口・灯具・物資ポイント・コライダーは絶対に壊さない）
  - `zombie-rogue/js/index.js`（`attachInteriorProps` の接続と `dispose()` のみ）
- **絶対に触らないこと**：`zombie-rogue/tools/*`、`zombie-rogue/assets/*`、`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**（統合後に親エージェントが実施します）。

---

## GLB 契約（`zombie-rogue/assets/models/interior_props.glb`）
すべて +Y 上、+Z 前方、メートル単位、底面 `y = 0`、水平中心 `(0, 0)`、単一プリミティブ・共有1マテリアル：
1. `FurnOfficeDesk`（約 1.55 × 1.25 × 1.15m）：事務机＋モニター＋倒れた／ずれた椅子
2. `FurnCabinet`（約 1.20 × 0.52 × 1.80m）：書類棚＋段ボール
3. `FurnFridgeCase`（約 2.20 × 0.72 × 2.05m）：コンビニ冷蔵飲料ショーケース
4. `FurnStoreShelf`（約 2.00 × 0.72 × 1.45m）：コンビニ商品陳列棚
5. `FurnBed`（約 2.05 × 1.25 × 0.68m）：布団＆枕付きベッド
6. `FurnTvSet`（約 1.10 × 0.62 × 1.05m）：木製テレビ台＋ブラウン管TV
7. `FurnPalletDrums`（約 1.70 × 1.30 × 1.35m）：木箱パレット＋錆びドラム缶2本

---

## タスク詳細

### 1. `zombie-rogue/js/interior_props.mjs`（新規）
- `INTERIOR_PROPS_GLB = '../assets/models/interior_props.glb?v=1'`
- `INTERIOR_PROP_KINDS`（上記7ノード名の frozen 配列）を export。
- **純粋レイアウトプランナー `planInteriorProps(ruins)`**（Three.js 非依存・100%決定論）：
  - `buildAllRuins()` が返す廃墟4棟（`office`, `store`, `apartment`, `warehouse`）それぞれの **1F・2F・中2階ロフト** へ、部屋らしく雑然と（ただし入口・階段の昇り口／降り口・物資ポイントの周囲は絶対に塞がない！）**4棟合計 45〜70 個** の家具を配置する：
    - **オフィス（1F＋2F）**：`FurnOfficeDesk` を計 10〜14 台（向きを少しずつずらしてリアルに）、壁際に `FurnCabinet` 6〜8 台、`FurnPalletDrums` 2〜3 箇所（物置隅）。
    - **コンビニ（1F）**：奥壁に `FurnFridgeCase` 2〜3 台、売場に `FurnStoreShelf` 4〜6 台、バックヤードに `FurnPalletDrums` 2〜3 箇所、レジ脇に `FurnCabinet` 1〜2 台。
    - **アパート（1F＋2F）**：各部屋に `FurnBed` 計 4 台、`FurnTvSet` 計 3〜4 台、`FurnCabinet` 計 4〜5 台、`FurnOfficeDesk`（ダイニング／書斎机として）2〜3 台、隅に `FurnPalletDrums` 1〜2 箇所。
    - **倉庫（1F＋中2階ロフト）**：`FurnPalletDrums` を 1F とロフトへ計 8〜10 箇所、`FurnCabinet`（工具・資材棚）4 台、`FurnOfficeDesk`（現場事務所の作業机）2 台、`FurnFridgeCase`（壊れた業務用保冷庫）1 台。
  - 各要素：`{ kind, ruinId, floor, x, y, z, yaw, scale }`（`y` は各階の床高 `0` / `FLOOR_H` / `3.6` / `LOFT` に厳密一致。`x, z` は各棟の世界座標 `ruin.x + lx, ruin.z + lz`）。
- **GLB ローダー＆`InstancedMesh` マウント `attachInteriorProps(scene, THREE, ruins)`**：
  - `js/road_props.mjs` と同じ流儀で `GLTFLoader` から非同期ロード（ロード失敗しても例外を投げない）。
  - 共有マテリアルに `applyHeightFog(mat)` を適用。さらに屋内なので少しだけ落ち着いた露出（または屋内でも真っ白に飛ばないよう `envMapIntensity = 0.25` 程度）に調整。
  - 7種ごとに `THREE.InstancedMesh` を 1 本だけ生成（最大 **+7 ドロー**）。
  - `dispose()` でロード前キャンセル含め全リソースを解放。

### 2. `zombie-rogue/js/ruin_buildings.mjs` の旧箱家具整理
- `officeDesk`, `cabinet`, `bedUnit`, `cratePile`, `drumPair` の呼び出しとコンビニの細かい商品箱ループを整理し、新しい `interior_props.glb` と二重に重ならないようにする（受付カウンター・待合ソファ・レジカウンター・キッチン・外壁・床・階段・手すり・空調・ツタ・物資ポイント・開口・灯具はそのまま残す）。
- これにより `frontier_map.test.mjs` の箱数予算（900以内）にも大幅な余裕が生まれます。

### 3. `zombie-rogue/js/index.js` への接続
- `attachInteriorProps` を import し、`this.roadProps = ...` の直後に `this.interiorProps = attachInteriorProps(this.game.scene, THREE, this.ruins);` を追加。
- `destroy()` に `this.interiorProps?.dispose();` を追加。

### 4. 充実した単体テスト `zombie-rogue/tests/interior_props_layout.test.mjs`（新規）
以下をすべて検証すること：
1. 決定論性（2回呼んで `deepEqual`）、全7種が1個以上配置され、合計 45〜75 個であること。
2. すべての家具が所属する廃墟の `interior` 矩形内に収まっていること（外壁からはみ出さない）。
3. すべての家具の `y` が所属する廃墟の有効な床高（`0`, `3.75`, `3.6`, `2.7` 等）に一致すること。
4. **入口前（半径 2.4m 以内）**、**階段の水平領域（+0.4m マージン）**、および **各物資ポイント（半径 1.0m 以内）** に家具が1つも被っていないこと。
5. 家具同士が同じ階で近すぎないこと（中心間距離 ≥ 1.1m）。

最後に `node --test zombie-rogue/tests/*.test.mjs` を実行して **全件パス** を確認し、変更ファイル一覧・配置数内訳・テスト結果を簡潔に報告してください。
