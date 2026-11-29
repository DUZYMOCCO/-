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
2. 出力ファイルパス・三角ポリゴン数・ファイルサイズ（KB）
3. 確認済みノード名一覧＆向き（`-Z` 前方 / `+Y` 上）確認結果
4. テスト結果（Task H6 は `node --test` 出力）
