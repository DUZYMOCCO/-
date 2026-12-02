# 作業指示書 第10弾（DeepSeek / Sol 共通）：既存ゾンビストライク市街地からの完全脱却＆コンセプトアート準拠の広大フィールド刷新

> **最上位ゴール**：
> これまで `zombie-tps` の `'city'` マップ（半径 44m＝88m×88m の狭い箱庭アリーナ・四方の灰色コンクリ壁・密集した木箱/土嚢/車）をそのまま土台にしていたため、外観とスケール感が既存のゾンビストライクに強く引っ張られていた。
> **`zombie-tps/js/map.js` の公式拡張口 `registerMap('frontier', ...)` を使い、`zombie-tps/` を一切触らずに、コンセプトアート（`zombie-rogue/docs/art_reference.jpg`）そのものの「広大な緑の大地に点々とランドマークが佇む、開放的で美しい終末オープンワールド」へマップ基盤ごと刷新する。**

---

## 0. 必ず最初に読むリファレンス＆導入済みスキル

### 必読アート＆設計リファレンス
- **コンセプトアート（最重要基準）**：`zombie-rogue/docs/art_reference.jpg` / `zombie-rogue/docs/ART_DIRECTION.md`
- 広域スケール設計（第8弾資産）：`zombie-rogue/js/world_scale.mjs`
- 現状構成：`zombie-rogue/docs/CURRENT_WORK.md`
- 拡張口（読み取り専用）：`zombie-tps/js/map.js`（`registerMap(id, fn)` / `builder(half, seed)`）、`zombie-tps/js/world.js`、`zombie-tps/js/game.js`

### 必読スキル（`.agents/skills/` に新規導入済み！）
建築・広大地形・植生・大気・終末景観の設計前に必ず参照すること：
- `.agents/skills/lowpoly-scenery/SKILL.md`（モバイル8メッシュ予算・シラカバ/杉/広葉樹/垂れツタ）
- `.agents/skills/threejs-procedural-buildings-and-cities/SKILL.md`（プロシージャル建築・マス造形・バッチ統合）
- `.agents/skills/threejs-procedural-vegetation/SKILL.md`（インスタンス草・花・構造樹木・風揺れ）
- `.agents/skills/threejs-sky-atmosphere-and-haze/SKILL.md`（空グラデーション・大気・空気遠近・霞）
- `.agents/skills/threejs-ambient-contact-shading/SKILL.md`（接地影・AO）
- `.agents/skills/procedural-landscapes-threejs/SKILL.md`（広大地形・起伏・LOD・傾斜スキャッタリング）
- `.agents/skills/blender-apocalypse-worlds/SKILL.md`（終末世界の廃墟・劣化・物語性ある環境演出）
- `.agents/skills/blender-environment-artist/SKILL.md`（ランドマーク構図・遠中近3スケール整理）

### 絶対に守る制約（`AGENTS.md`）
- **編集範囲は `zombie-rogue/` フォルダ内のみ**（`zombie-tps/` とルート共有ファイルは一切編集禁止）。
- `node --test zombie-rogue/tests/*.test.mjs`（現在249件）をすべて維持・拡張して全件パスさせる。
- iPhone 17 で **60fps 安定**（シーン全体 **100ドローコール以下・250,000 tris 以下** を厳守）。
- `git add -A` / `git add .` 禁止。

---

## 1. なぜ今まで既存ゾンビストライクに引っ張られていたのか（根本原因）

1. `zombie-rogue/js/index.js` が `settings()` で `map: 'city'` を指定し、`zombie-tps/js/map.js` の狭いシューティング用アリーナ（`half = 44m`）をそのまま読み込んでいた。
2. `city` マップ自体が **四方を圧迫感ある灰色壁で囲い、全面に木箱・土嚢・車・歩道ブロック・低壁をギッシリ敷き詰めた構造** になっていたため、上にどれだけ植生やPBRアトラスを乗せても「狭くゴミゴミした箱庭」から抜け出せなかった。
3. 第8弾で作った `world_scale.mjs`（`half = 105m`, 面積約5.7倍の広域配置）も、マップ本体が 44m のままだったため敵密度しか反映されていなかった。

---

## 2. 第10弾の刷新要件（コンセプトアート準拠・広大オープンフィールド）

### 要件1：完全オリジナル広大マップ `js/frontier_map.mjs` の構築＆登録
- `zombie-tps/js/map.js` の `registerMap('frontier', buildFrontierMap)` を使い、**半径 `half = 105〜115m`（約 `210〜230m` 四方・面積約 6 倍）** の広大なオープンフィールドを新規設計する。
- **ゴミゴミした要素の全撤去**：
  - 四方を囲う圧迫感のあるコンクリート壁（`B.perimeter` の灰壁）を廃止し、**見えない移動境界（`barrier: true`）＋遠景の森・山並み・空への抜け** に置き換える。
  - 道路を塞ぐ密集木箱・大量の土嚢・過密な駐車車両・狭い仕切り壁を撤去し、**見通しの良い広大な草原と、緩やかに貫くひび割れた旧国道（メイン道路1〜2本）** を基本地形にする。
- **点々と佇む象徴的ランドマーク（間隔 35〜65m でゆったり配置）**：
  - コンセプトアート（`art_reference.jpg`）の構図・色彩・空気感を基準に、以下を広大な大地へ点在させる：
    1. **崩れた高架橋アーチ**（ツタと若木が垂れ下がり、下をくぐって歩ける巨大ランドマーク）
    2. **錆びた給水塔と松・シラカバの丘エリア**
    3. **緑とツタに侵食された廃墟ビル群（2〜3棟の島状クラスター、視界を塞がない配置）**
    4. **点在するセーフハウス群**（`houses.mjs` の 親切な家・民家・行商人の家・山賊の住処 を広大なスケールに合わせて間隔 35〜60m で配置、車や障害物へのめり込みゼロ）
    5. **まばらな文明の痕跡**（苔と野花に埋もれた廃車数台、傾いた信号機・標識、水たまり、木漏れ日の林クラスター）
- **地面・フォグ・カリングの整合**：
  - `world.js` / `environment_surfaces.mjs` / `scenery.mjs` が `map.half`（105〜115m）に完全追従し、地面メッシュの途切れ・フォグで近景が白く潰れる問題・遠くのランドマーク消失が起きないこと。

### 要件2：コンセプトアート（`art_reference.jpg`）へのビジュアル徹底接近
- **色彩と空気感**：
  - 広大な緑の草原（単調な1色ベタ塗りを避け、新緑〜深緑〜枯れ草〜野花の大きなうねり・パッチグラデーション＋ひび割れアスファルト道路）を主役にする。
  - 空は澄んだ青の天頂から、温かなピーチゴールドの地平線・サンハローへ抜け、遠景の山並み（3層空気遠近）と遠景廃墟シルエットが爽やかに霞む構図にする。
  - 建物やコンクリートの彩度・明度を整え、**「暗く狭い灰色の街」ではなく「緑と光に静かに還りつつある広大な美しい世界」** にすること。
- **植生＆景観予算**：
  - `.agents/skills/lowpoly-scenery/SKILL.md` の手法（シラカバ・多段杉・広葉樹・垂れツタカーテン・3枚ブレード草束・野花・アスファルト割れ目・舞う光の胞子）を広大マップ（`210m`四方）向けに再配置しつつ、**`InstancedMesh` バッチ統合でドローコール予算（全体 100 以下）を厳守**。

### 要件3：広大マップに合わせたゲームプレイ導線（`field.mjs`, `houses.mjs`, `combat.mjs`, `encounters.mjs`）
- `world_scale.mjs` の広域配置（`sites`, `houses`, 敵のプレイヤー周辺スポーン＆デスポーン距離）を `frontier` マップへ完全統合。
- 広大になっても迷子にならないよう、探索ポイント・セーフハウス・エンカウンターの距離感と視認性（遠くから見える給水塔・無線塔・青いUVセーフライト・高架橋・焚き火の煙などの大きな目印）を両立させる。

### 追加の厳守ポイント（既存資産の保護＆開放感の数値基準）
- **既存資産を壊さない**：主人公（`survivor.glb`）・アニメ調女の子4体（`friendly_girl` / `girl_casual` / `girl_trader` / `girl_bandit`）・世紀末アクセサリ（`wasteland_gear.mjs`）・セーフハウス（UVライト＆敵押し戻し）は維持し、マップと景観の刷新に集中すること。
- **開放感の数値基準**：マップ全体の **65〜75% は視界の抜けた緑の大地＋旧国道** にし、ランドマーク同士は **40〜60m** 離して「ゴミゴミ感ゼロ」を徹底すること。
- **遠方からの目印**：マップが広くなるぶん、遠くからでも目的地が一目で分かる大きなランドマーク（給水塔・崩れた高架・UVライト・焚き火の煙）を配置すること。

---

## 3. 進め方と成果物

1. **設計書（`zombie-rogue/docs/SOL_TASKS_10_ARCH.md`）**：
   - `registerMap('frontier', ...)` の統合設計、ランドマーク配置図（座標・間隔）、地面/フォグ/カリングの広域対応、ドローコール＆三角形数予算をまとめる。
2. **実装＆テスト**：
   - `zombie-rogue/js/frontier_map.mjs` の新規作成および `index.js`, `environment_surfaces.mjs`, `scenery.mjs`, `field.mjs`, `houses.mjs`, `combat.mjs`, `sw-assets.js`（バージョン上げ）への統合。
   - 広大マップのクリアランス・境界・ランドマーク配置・描画予算のユニットテスト追加＋`node --test zombie-rogue/tests/*.test.mjs` **全件パス**。
3. **比較プレビュー撮影＆目視検証（必須）**：
   - `docs/previews/sol10/` に以下を撮影し、`art_reference.jpg` と見比べて「狭さ・ゴミゴミ感が消え、コンセプトアートの広大で美しい世界観に近づいたこと」を目視検証すること：
     1. 広大な大地とランドマーク（高架橋・給水塔・廃墟・草原・道路）が一望できる引きのショット
     2. 親切な家（セーフハウス＋女の子＋主人公）と背後の開けた草原・山並みショット
     3. 敵・女山賊・ゾンビとの中景エンカウンターショット
   - 結果を **`zombie-rogue/docs/SOL_TASKS_10_REPORT.md`**、`WORK_REPORT.md`、`CURRENT_WORK.md` に記録する。
