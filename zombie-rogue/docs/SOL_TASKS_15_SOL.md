# 第15弾 Sol（Hermes）担当指示書：リファレンス準拠の高品質ローポリ屋内家具7種（`interior_props.glb`）

添付のリファレンス画像（`zombie-rogue/docs/interior_props_reference.jpg`）に合わせて、**Blender 4.5 Python スクリプト**で高品質なローポリ屋内家具・生活プロップ7種を造形し、1つの最適化 GLB（`zombie-rogue/assets/models/interior_props.glb`）として書き出してください。
ランタイム側のローダー・廃墟4棟へのレイアウト配置・既存コードとの配線は並行セッション（DeepSeek 4.1 Flash）が担当するため、**編集範囲を厳守**してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/tools/build_interior_props.py`（新規）
  - `zombie-rogue/assets/models/interior_props.glb`（新規）
  - `zombie-rogue/tests/interior_props_gltf.test.mjs`（新規）
  - `zombie-rogue/docs/previews/sol15/interior_props_sheet.png`（Blender でレンダリングした確認用シート）
- **絶対に触らないこと**：`zombie-rogue/js/*`、`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。

---

## GLB 契約（ランタイムと厳密に合わせる仕様）

### 1. 座標系・原点
- glTF 標準（**+Y 上、+Z 前方**、メートル単位）。
- すべてのアセットは、**底面が `y = 0`**、水平バウンディングボックス中心が **`x = 0, z = 0`** に収まること（`InstancedMesh` で直接配置するため）。
- 各メッシュのトランスフォーム（位置・回転・スケール）は適用済み（identity）にしてジオメトリ頂点へ焼き込むこと。

### 2. ノード名・寸法・造形ディテール（厳守・全7ノード）
リファレンス画像（`interior_props_reference.jpg`）のシルエット・色彩・風化ディテールを忠実に再現すること：

1. **`FurnOfficeDesk`**（幅 ~1.55m × 奥行 ~1.25m × 高さ ~1.15m）
   - 錆びたスチール事務机＋袖引き出し＋レトロなベージュ色のCRTモニター＆キーボード＋机上の散乱書類＋横に置かれた（少し斜め／傾いた）オフィス回転椅子。
2. **`FurnCabinet`**（幅 ~1.20m × 奥行 ~0.52m × 高さ ~1.80m）
   - 錆びたグレーのスチール書類キャビネット＋引き出し1段が半開きでファイルが覗く＋上に積まれた潰れ気味の段ボール箱。
3. **`FurnFridgeCase`**（幅 ~2.20m × 奥行 ~0.72m × 高さ ~2.05m）
   - コンビニのガラス扉付き冷蔵飲料ショーケース。錆びた縁取り＋内部の複数棚に疎らに残る色とりどりの缶・ペットボトル。
4. **`FurnStoreShelf`**（幅 ~2.00m × 奥行 ~0.72m × 高さ ~1.45m）
   - コンビニのゴンドラ商品陳列棚（両面／片面複数段）。カラフルなスナック箱・ボトル類が並び、一部は倒れている。
5. **`FurnBed`**（幅 ~2.05m × 奥行 ~1.25m × 高さ ~0.68m）
   - アパートの木枠ベッド（ヘッドボード付き）＋しわの寄った青緑グレイの掛け布団＆埃をかぶった枕。
6. **`FurnTvSet`**（幅 ~1.10m × 奥行 ~0.62m × 高さ ~1.05m）
   - 木製の古いテレビ台（下段棚付き）＋ひび割れた画面の90年代ブラウン管テレビ＋脇に積まれた雑誌の束。
7. **`FurnPalletDrums`**（幅 ~1.70m × 奥行 ~1.30m × 高さ ~1.35m）
   - 倉庫の木製パレットの上に積まれた木箱2〜3個＋隣に寄り添う錆びた赤と青のスチールドラム缶2本。

### 3. マテリアル・テクスチャ・予算
- **共有マテリアル 1 個**、**埋め込み PNG テクスチャアトラス 1 枚（512×512）**（`tools/build_road_props.py` と同様のペイント風プロシージャルアトラス）。
- 各ノードは **単一メッシュ・単一プリミティブ（`primitives.length === 1`）**、片面描画（`doubleSided: false`）。
- 三角形数：各家具 **200〜1,600 tris**。
- `interior_props.glb` ファイルサイズ：**700KB 以内**（目標 200〜550KB）。

---

## テスト＆確認（必須）
1. `zombie-rogue/tests/interior_props_gltf.test.mjs` を作成し、以下を自動検証：
   - 7ノードすべてが存在し、各ノードが `primitives.length === 1`、共有マテリアル1個・512×512 PNG 画像1枚・`doubleSided` でないこと。
   - 各ノードのバウンディングボックスで、`minY` が `[-0.03, +0.03]`、水平中心 `|cx|, |cz| <= 0.15`、寸法が妥当な範囲であること。
   - ファイルサイズ ≤ 700KB、三角形数が予算内であること。
2. Blender で7アセットを並べた 3/4 ビューの確認画像 `zombie-rogue/docs/previews/sol15/interior_props_sheet.png` をレンダリングして目視確認すること。
3. `node --test zombie-rogue/tests/interior_props_gltf.test.mjs` が全件パスすることを確認し、各アセットの tris・寸法・ファイルサイズを簡潔に報告してください。
