# Hermes 作業指示書（ABYSS DIVE 3D — v5.4.0 以降・並行開発用）

作成日: 2026-11-29 / 基準規格: `docs/HERMES_3D_SPEC.md`, `docs/STORY.md`

---

## 0. 絶対ルール（Git 衝突ゼロ・完全無料）
- **編集・作成してよいファイル境界（これ以外は触らないこと）**:
  - `abyss-depth-lab/assets/models/*.glb`
  - `abyss-depth-lab/js/eco-boss-rules.js`（新規純粋ロジック）
  - `abyss-depth-lab/tests/eco-boss-rules.test.mjs`（新規単体テスト）
- **触ってはいけないファイル（Antigravity が並行編集するため）**:
  - `js/dive-3d.js`, `js/tunnel-three.js`, `js/tunnel-runner.js`, `js/radio-rules.js`, `js/cabin-intermission.js`, `js/index.js`, `css/lab.css`, `sw-assets.js`, `package.json`, `docs/CURRENT_WORK.md`, `docs/WORK_REPORT.md`
  - ※ `sw-assets.js` 登録や本編統合は納品後に Antigravity 側で一括マージする。
- **ブランチ / 納品方法**:
  - タスクごと（またはバッチごと）に専用ブランチ（例: `hermes/creatures-glb`, `hermes/stage2-sub`）でコミットし、ローカル検証（同梱 `GLTFLoader` 読込確認・ポリゴン数・ノード名・`node --test`）を通して報告する。
- **完全無料・ローカル完結**: 課金 API 禁止。Blender / ローカルツールのみ使用。
- **座標系・向き・質感の共通規約**:
  - Three.js 右手系（Blender glTF 2.0 Exporter で **`+Y Up` ON**）
  - **正面 = `-Z`**、`+Y` = 上、`+X` = 右舷、`1 unit = 1 meter`
  - **マット実戦塗装・控えめ発光**（`roughness: 0.65〜0.80`、ネオン全面発光は禁止。発光部位は極細スリットや生体発光器官のみ）

---

## 1. 優先タスク一覧（上から順番に進めてください）

### Task H1: 3D 巡回・索敵捕食者（深海ハンター魚）
- **出力パス**: `abyss-depth-lab/assets/models/predator_hunter.glb`
- **狙い**: 現在のプリミティブ捕食者魚（14 匹が描画負荷の主因）を本格 3D モデルへ置き換える。
- **仕様**:
  - サイズ: 全長 約 `2.8 m`、原点 = 胴体中心、正面 = `-Z`
  - ポリゴン予算: **1,000〜2,200 三角**、テクスチャ 512×512 以下（GLB 埋め込み WebP/PNG）
  - 造形: `STORY.md` §2.5「修羅の領域」の深海巨大症・重装甲ハンター魚（アンコウ〜深海サメ寄りの無骨な外骨格、テカリ控えめ）
  - **必須可動ノード名（`Object3D.name`）**:
    - `TailPivot` — 尾びれ付け根（Y 軸回転で遊泳スイングさせる）
    - `LureEmissive` — 提灯・発光器官メッシュ（索敵／追跡時に色と発光強度を自動変調する）

### Task H2: 巨大回遊マンタ（環境そのもの型 3D 生物）
- **出力パス**: `abyss-depth-lab/assets/models/giant_manta.glb`
- **狙い**: 現在の平面スプライト（`PlaneGeometry`）のマンタを、見上げて感動する立体 3D モデルへ刷新する。
- **仕様**:
  - サイズ: 翼幅 約 `12.0 m`、全長 約 `8.5 m`、原点 = 胴体中心、正面 = `-Z`
  - ポリゴン予算: **1,800〜3,800 三角**、テクスチャ 1024×1024 以下
  - 造形: 優雅で神秘的な深海大マンタ。背面に控えめな青白・金色の生体発光ライン。
  - **必須可動ノード名**:
    - `WingL` / `WingR` — 左右の翼（Z 軸回転でゆったり羽ばたかせる）
    - `TailPivot` — 長い尾
    - `GlowEmissive` — 生体発光ラインメッシュ

### Task H3: 縄張り防衛型・発光クラゲ
- **出力パス**: `abyss-depth-lab/assets/models/jelly_territorial.glb`
- **狙い**: 現在のクロス平面クラゲを立体 3D クラゲへ刷新する。
- **仕様**:
  - サイズ: 全高 約 `2.6 m`、傘直径 約 `1.8 m`、原点 = 傘の中心
  - ポリゴン予算: **1,000〜2,200 三角**、テクスチャ 512×512 以下
  - 造形: 半透明・繊細な傘と垂れ下がる触手。
  - **必須可動ノード名**:
    - `Bell` — 傘（スケール脈動で拍動アニメさせる）
    - `Tentacles` — 触手群
    - `GlowEmissive` — 縄張り威嚇時に脈動発光する発光帯メッシュ

### Task H4: 潜水艇・第 2 段階進化モデル（メビウス機関実装型）
- **出力パス**: `abyss-depth-lab/assets/models/submersible_stage2.glb`
- **狙い**: `STORY.md` §2.7 進行度軸 Stage 2「白銀・パール調バイオ装甲＋可変ウイング」への外観進化を実現する。
- **仕様**:
  - サイズ: `submersible_stage1.glb` と同規格（全長 約 `20.0 m`、全幅・全高 約 `6.5 m`）、原点 = 船体中心、正面 = `-Z`
  - ポリゴン予算: **4,000〜8,000 三角**、テクスチャ 1024×1024 以下
  - 造形: 赤錆の初期スカベンジャー艇から、深海生物のバイオ装甲とメビウス循環リングを実装して洗練された白銀〜パール調ボディ（マット質感維持、過度なテカリ禁止）。
  - **必須可動ノード名（`stage1` と完全同一規約）**:
    - `Propeller`, `WingL`, `WingR`, `PowerPodL`, `PowerPodR`, `CoilF`, `CoilB`, `SlitEmissive`

### Task H5: 深海巨大症「修羅」大型ボス第 1 号（地層背負いの巨蟹）
- **出力パス**: `abyss-depth-lab/assets/models/boss_geocrab.glb`
- **仕様**:
  - サイズ: 全幅 約 `14.0 m`、全高 約 `8.0 m`、原点 = 接地底面中心、正面 = `-Z`
  - ポリゴン予算: **4,500〜10,000 三角**、テクスチャ 1024×1024 以下
  - 造形: 玄武岩の地層と鉱脈を甲羅に背負った重厚な深海巨蟹。
  - **必須可動ノード名**:
    - `ClawL` / `ClawR` — 予告モーションで振り上げる大鋏
    - `WeakCore` — 振り上げ時のみ露出する発光軟部コア

### Task H6: 大型ボス行動＆予告攻撃の純粋状態機械＋単体テスト
- **出力パス**:
  - `abyss-depth-lab/js/eco-boss-rules.js`
  - `abyss-depth-lab/tests/eco-boss-rules.test.mjs`
- **仕様**:
  - DOM / Three.js 非依存の純粋 ES モジュール。
  - **ダメージ原則厳守（`HERMES_3D_SPEC.md` §3）**: 通常移動・待機・予告（`windup`）中は一切接触ダメージ無し。明確な攻撃アクション（`strike`）の有効時間・攻撃範囲内に入った場合のみダメージイベントを発行し、自艇が `barrier` モードならガードイベントへ変換する。
  - 状態遷移: `dormant` → `patrol` → `windup`（大鋏振り上げ・弱点露出・無害） → `strike`（振り下ろし・被弾判定あり） → `recover` → `defeated`。
  - `node --test abyss-depth-lab/tests/eco-boss-rules.test.mjs` が 100% パスすること。

---

## 2. 納品報告テンプレート（完了したタスクごとに報告）
1. ブランチ名・コミットハッシュ
2. 出力ファイルパス・三角ポリゴン数・プリミティブ（ドローコール）数・ファイルサイズ（KB）
3. 確認済みノード名一覧＆向き（`-Z` 前方 / `+Y` 上）確認結果
4. テスト結果（純粋ロジック添付タスクは `node --test` 出力）

---

## 3. 第 2 弾タスク一覧（H7〜H11 / v5.6.0 以降・astla6.2 向け）

※ H1〜H6 は `v5.6.0` で本編完全統合済み。以下も共通ルール（Git 衝突ゼロ境界・Packed ORM・モバイル向けプリミティブ集約・`main` 非直接編集）を継続する。
※ 編集・作成してよいファイル境界:
- `abyss-depth-lab/assets/models/*.glb`
- `abyss-depth-lab/js/eco-leviathan-rules.js`
- `abyss-depth-lab/tests/eco-leviathan-rules.test.mjs`

### Task H7: 潜水艇 Stage 3（深部マントル・超臨界適応型）
- **出力パス**: `abyss-depth-lab/assets/models/submersible_stage3.glb`
- **狙い**: `STORY.md` §2.7 進行度軸 Stage 3「放熱フィン＋多重リング・流線形化」への外観進化。
- **仕様**:
  - サイズ: `stage1` / `stage2` 同規格（全長 約 `20.0 m`、全幅・全高 約 `6.5 m`）、`-Z` 前方、`+Y` 上
  - 予算: **5,000〜9,000 三角**、**12 プリミティブ（ドローコール）以下**（H4 と同様に静的部・可動サブツリーを集約）、1024 Packed ORM
  - 造形: 白銀バイオ装甲をベースに、超臨界水・高熱を逃がす多層放熱フィン、二重〜三重のメビウス超電導リング、より鋭く流線形化した艦首。
  - **必須可動ノード名（`stage1/2` 完全互換）**:
    - `Propeller`, `WingL`, `WingR`, `PowerPodL`, `PowerPodR`, `CoilF`, `CoilB`, `SlitEmissive`

### Task H8: 潜水艇 Stage 4 ＆ 父の愛機「スティングレー号」
- **出力パス**: `abyss-depth-lab/assets/models/stingray.glb`
- **狙い**: `STORY.md` §2.7 Stage 4「白銀×濃紺の洗練された流線形フォルム」兼、第 5 章・太陽内部海で共闘する父の愛機「スティングレー号」。
- **仕様**:
  - サイズ: 全長 約 `20.0 m`、全幅 約 `7.8 m`（エイのような優雅な翼張り出し）、`-Z` 前方、`+Y` 上
  - 予算: **5,500〜9,500 三角**、**12 プリミティブ以下**、1024 Packed ORM
  - 造形: 白銀×深い濃紺の流線形ボディ、極細の黄金〜蒼白スリット発光。歴戦のわずかな擦れ跡を残しつつも荘厳で美しい完成形。
  - **必須可動ノード名（`stage1/2` 完全互換）**:
    - `Propeller`, `WingL`, `WingR`, `PowerPodL`, `PowerPodR`, `CoilF`, `CoilB`, `SlitEmissive`

### Task H9: 3D 環境ランドマーク 3 種（第 1 基地ドーム・父の仮設ドック・古代遺跡アーチ）
- **出力パス**:
  - `abyss-depth-lab/assets/models/landmark_base1.glb`（表層・第 1 基地ドーム：直径約 `10 m`、原点 = 底面中心、**4,000 三角以下 / 4 プリミティブ以下**、窓とビーコンの控えめ発光 `GlowEmissive`）
  - `abyss-depth-lab/assets/models/landmark_mark1_dock.glb`（深部マントルの父＆Mark I 仮設溶接ドック痕跡：全幅約 `9 m`、原点 = 底面中心、**3,500 三角以下 / 4 プリミティブ以下**、残留熱紋と微弱ビーコン `GlowEmissive`）
  - `abyss-depth-lab/assets/models/landmark_ruins_arch.glb`（薄明〜深海棚の立体古代遺跡アーチ：幅約 `12 m`・高さ約 `10 m`、原点 = 底面中心、**3,500 三角以下 / 3 プリミティブ以下**、苔・侵食・Packed ORM）

### Task H10: 木星内部海＆太陽内部海の専用 3D 生物 2 種
- **出力パス**:
  - `abyss-depth-lab/assets/models/jupiter_ribbon_jelly.glb`（木星・液体水素海を舞う優雅なリボン状発光生物：全長約 `5.0 m`、**2,500 三角以下 / 3 プリミティブ以下**、半透明＋シアン/白銀発光。必須ノード: `Bell`, `RibbonL`, `RibbonR`, `GlowEmissive`）
  - `abyss-depth-lab/assets/models/solar_phoenix_ray.glb`（太陽内部海・対流層〜磁場ループを泳ぐプラズマ回遊エイ：翼幅約 `10.0 m`、**3,500 三角以下 / 3 プリミティブ以下**、SkinnedMesh またはピボット構造。必須ノード: `WingL`, `WingR`, `TailPivot`, `GlowEmissive`）

### Task H11: 大型ボス第 2 号「深淵リヴァイアサン」＋ 純粋行動ロジック＆単体テスト
- **出力パス**:
  - `abyss-depth-lab/assets/models/boss_leviathan.glb`（全長約 `26.0 m`、**6,000〜11,000 三角 / 5 プリミティブ以下**、1024 Packed ORM、`-Z` 前方、`+Y` 上。必須ノード: `Head`, `Jaw`, `BodySeg1`, `BodySeg2`, `TailPivot`, `WeakCore`）
  - `abyss-depth-lab/js/eco-leviathan-rules.js`（不変純粋状態機械・H6 `eco-boss-rules.js` と同等の設計品質。通常接触無害、`windup` で顎を開き `WeakCore` 露出 → `charge` / `beam` の有効判定時のみ被弾＆`barrier` モードでガード変換）
  - `abyss-depth-lab/tests/eco-leviathan-rules.test.mjs`（`node --test` 100% パス）
