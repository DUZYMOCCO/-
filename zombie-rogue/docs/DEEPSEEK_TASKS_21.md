# 第21弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：640m × 640m 拡張可能オープンワールド基盤＆5バイオーム実装

ユーザーから「オープンワールドだからすごく広いワールドがいい。600m でもまだ狭いかもしれないので、将来さらに拡大できる余地を残しておいてほしい」という要望を受けました。

現在の `frontier`（`half = 108` / 216m四方）を、**`half` 定数を変えるだけで 640m → 1200m → 2000m へ破綻なく拡大できる無制限拡張アーキテクチャ** に刷新し、まず **`half = 320`（640m × 640m・面積 約8.8倍・5バイオーム）** として実装してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/world_biomes.mjs`（新規：座標 `(x, z)` → バイオーム・エリア名・色・敵テーブルの純データ関数）
  - `zombie-rogue/js/open_world_nav.mjs`（新規：マップサイズに依存せずプレイヤー周囲 ±56m だけ局所 BFS する超軽量 `O(1)` ナビ）
  - `zombie-rogue/js/frontier_map.mjs`
  - `zombie-rogue/js/scenery.mjs`
  - `zombie-rogue/js/render_profile.mjs`
  - `zombie-rogue/js/zone_spawn.mjs`
  - `zombie-rogue/js/index.js`
  - `zombie-rogue/tests/frontier_map.test.mjs`
  - `zombie-rogue/tests/open_world.test.mjs`（新規テスト）
- **絶対に触らないこと**：`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認して即報告すること。

---

## アーキテクチャ＆仕様

### 1. 無制限拡大可能なバイオーム関数（`zombie-rogue/js/world_biomes.mjs`）
固定サイズ配列ではなく、任意の座標 `(x, z)` から決定論的にバイオーム情報を返す純粋関数モジュールを作成する：
- `BIOMES`（5バイオーム）：
  1. `town`（**境界街**）：中心半径 `r < 115m`（既存の住宅集落・ハイウェイ・廃墟4棟・南東の池・2つの芝生丘・西倉庫をそのまま核として維持）。
  2. `wasteland`（**赤土の荒野**）：外周の北〜北西（`z < 0 && x <= 115` 等）。乾いた赤土・岩丘・山賊の前哨地。`humanChance: 0.65`, `minCount: 1, maxCount: 2`。
  3. `forest`（**深い原生林**）：外周の東〜北東（`x > 115 && z <= 115` 等）。濃い緑の森・獣道。`humanChance: 0.30`, `minCount: 1, maxCount: 2`。
  4. `wetlands`（**南の大湖・湿地帯**）：外周の南〜南東（`z > 115 && x >= -115` 等）。広い湖・湿地・葦原。`humanChance: 0.35`, `minCount: 0, maxCount: 2`。
  5. `highway`（**旧国道・工業廃墟**）：外周の西〜南西（`x < -115 && z >= 0` 等）。延びる旧国道・工業地帯・強敵出没。`humanChance: 0.55`, `minCount: 1, maxCount: 2`。
- `biomeAt(x, z)` → `{ id, name, groundTint, humanChance, minCount, maxCount }` を返す（どんな巨大な座標 `(x, z)` でも動作すること）。

### 2. サイズ非依存・超軽量ローカル窓ナビ（`zombie-rogue/js/open_world_nav.mjs`）
- `zombie-tps` の `FlatNav` はマップ全域を毎フレーム BFS するため、640m〜2000m へ拡大すると重くなる。
- `createOpenWorldNav(boxes, half, options = {})` を実装し、`zombie-tps` の `nav` と完全同一のインターフェース（`layered: false`, `update(px, py, pz)`, `dir(x, y, z)`, `lineClear(x0, y0, z0, x1, y1, z1)`, `reachable(x, y, z)`, `free(x, y, z)`, `openCells(limit)`）を提供する。
- **アルゴリズム**：
  - セルサイズ `cell = 2.0m`、プレイヤー周囲 **`windowHalf = 56m`（56×56 = 3,136 セルのみ！）** のローカル窓だけで `update()` 時に軽量 BFS を実行する。
  - これにより、`half = 320`（640m四方）でも将来 `half = 1000`（2km四方）へ拡大しても、**計算量とメモリが完全に `O(1)`** になる！
  - `boxes` は空間ハッシュ（セル 16m）で事前インデックス化し、`free` / `lineClear` / `update` を爆速にする。
  - `openCells(limit)` はプレイヤー周囲（または原点周囲）の通行可能セルを返して既存のスポーン・アイテム配置と互換を保つ。
- `index.js` の `game.loadMap('frontier')` 直後に `this.game.nav = createOpenWorldNav(this.game.zCol ? ... : zombieColliders(this.game.map), this.game.map.half)` へ差し替えること（`zombie-tps` の `zombieColliders` は `map.js` から import 可能、または `this.game.map.boxes` から `collide && !walk` を抽出）。

### 3. `frontier_map.mjs` の 640m × 640m 拡張＆拡大余地設計
- `FRONTIER.half = 320`（640m × 640m）。将来ここを `600` や `1000` に変えるだけで外周境界・道路・外周ランドマークが自動スケールするよう、`H = FRONTIER.half` を基準に構築する。
- **中央（半径 110m 以内）の既存 4 エリア（住宅集落・3径間ハイウェイ・廃墟4棟・南東の池・北東＆南西の芝生丘・西倉庫＆山賊アジト）はそのまま維持**し、既存の階段・丘歩行テスト・集落テスト・池テストがすべて通るようにすること！
- **外周 4 バイオーム（115m 〜 `H - 25m`）のランドマーク＆地形を追加**（箱数予算はモバイル負荷を抑えて総箱数 **1,400 以内** に収める）：
  - **北〜北西（赤土の荒野）**：歩ける岩丘（`hills` 配列に追加して既存の八角形テラス＋S字丘メッシュ仕組みを再利用！例：北西の赤土岩丘 `(-175, -185, r=24, h=3.25)`）、崩れた送電鉄塔 2 基、荒野の前哨キャンプ跡。
  - **東〜北東（深い原生林）**：見晴らしの芝生丘（`(185, -165, r=22, h=2.75)`）、森の獣道、廃監視小屋。
  - **南〜南東（南の大湖・湿地帯）**：広い大湖（`lakes` 配列または `pond` の拡張で `scenery.mjs` の反射水面へ追加ドロー 0 で統合！例：`(125, 195, rx=38, rz=28)`）、湖を横断する朽ちた木橋（歩行可能）。
  - **西〜南西（旧国道・工業廃墟）**：旧国道を西端（`-H + 15`）および北端・南端へ延長、廃ガソリンスタンド跡・外周の大型倉庫跡。
  - 外周 4 バイオームにも点在する探索物資スポットを `FRONTIER.outerSites` として用意（既存の `field.mjs` / `frontier_map.test.mjs` と整合）。

### 4. `scenery.mjs` / `render_profile.mjs` の広大オープンワールド対応
- `scenery.mjs`：
  - 外周 4 バイオームの地面色（赤土・深い森・湿地・荒地）を、既存の頂点カラー地形／地面オーバーレイへ **追加ドロー 1 以内** で表現（またはバイオーム別の低コスト頂点カラー地形パッチ）。
  - 外周の追加丘（`map.hills` 全件）と大湖（`map.lakes`）を既存の丘メッシュ＆反射水面 `InstancedMesh` へ自動統合。
  - 遠景 3 層連山リングの半径を `half` に連動（`half + 35m`〜`half + 110m`）させ、640m でも 1200m でも水平線が自然に繋がるようにする。
  - 疎林・針葉樹・草束の散布範囲を `half` に連動（ただし総インスタンス数はモバイル 60fps 予算内に収める：木合計 ≤ 180、草束 ≤ 240）。
- `render_profile.mjs`：
  - `map.half >= 200` のとき、`game.camera.far = Math.max(game.camera.far, 420)`、`game.camera.updateProjectionMatrix()`、フォグを `near = 65, far = 240` に調整して、広大な見晴らしと遠景霞を両立する。

### 5. `zone_spawn.mjs` のバイオーム連動＆エリア名表示（`index.js`）
- `zone_spawn.mjs` の `zoneProfile(zx, zz)` が `world_biomes.mjs` の `biomeAt(cx, cz)` を参照するように統合（スタートゾーン `(0,0)` のみ引き続き安全 `maxCount: 0`）。
- `index.js` のループでプレイヤーの現在バイオーム `biomeAt(g.pos.x, g.pos.z)` を監視し、**別のバイオームへ移動した瞬間に 1 回だけ `g.hud?.banner?.(biome.name, '新エリア到達', { zr: true })` を表示** する（初回開始時は出さない）。

---

## テスト＆確認（必須）
1. `zombie-rogue/tests/open_world.test.mjs` を新規作成し、以下を自動検証：
   - `biomeAt(x, z)` が中央（`town`）および東西南北の4バイオーム（`wasteland`, `forest`, `wetlands`, `highway`）を正しく返し、極端な遠方座標（`x=1500, z=-1500` 等）でも破綻しないこと。
   - `createOpenWorldNav` が `half = 320` および将来の拡張想定 `half = 1000`（2km四方！）でも高速（50ms 未満）に初期化・`update`・`dir`・`free`・`lineClear` が動作すること。
   - `FRONTIER.half === 320`（640m四方）で、追加された外周の丘も本物の `collideCircle` + `groundHeight` で歩いて登頂できること。
   - 既存の中央エリア（住宅集落・廃墟4棟・池・2つの丘）が壊れていないこと。
2. `zombie-rogue/tests/frontier_map.test.mjs` の `108` ハードコード箇所を `FRONTIER.half`（`320`）に合わせて整合させること。
3. `node --test zombie-rogue/tests/*.test.mjs` を実行し、**全件パス** を確認して簡潔に報告してください。
