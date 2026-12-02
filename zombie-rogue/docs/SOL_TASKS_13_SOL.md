# 第13弾 Sol（Hermes）担当指示書：廃墟の屋内ライティング＆女山賊の被弾ポーズ修正

あなたは第13弾（`zombie-rogue/docs/SOL_TASKS_13.md`）のうち、**難所（タスク1とタスク3）** を担当します。
他のタスク（タスク2・4・5）は別エージェントが並行実装中なので、**ファイル衝突を防ぐため編集範囲を厳守**してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/interior_light.mjs`（新規）
  - `zombie-rogue/tests/interior_light.test.mjs`（新規）
  - `zombie-rogue/js/ruin_buildings.mjs`（灯具・開口情報の列挙のみ。既存座標・ボックスは壊さない）
  - `zombie-rogue/js/environment_surfaces.mjs`
  - `zombie-rogue/js/actor_scene.mjs`
  - `zombie-rogue/js/index.js`（`ruins` の受け渡し配線など最小限）
  - `zombie-rogue/js/girl_pose.mjs`
  - `zombie-rogue/tests/girl_pose.test.mjs`（または既存女山賊テスト）
  - `zombie-rogue/docs/SOL_TASKS_13_ARCH.md`（設計メモ）
- **絶対に触らないこと**：`zombie-tps/`、`D:\MuscleDetective`、ルート共有ファイル、`sw-assets.js`、`hit_reaction.mjs`、`combat.mjs`、`render_profile.mjs`、`scenery*.mjs`、`env_overgrown.mjs`、`WORK_REPORT.md`、`CURRENT_WORK.md`。
- **`git commit` / `git add` は実行しないこと**（統合後に親エージェントがまとめて実施します）。
- 実装完了後、`node --test zombie-rogue/tests/*.test.mjs` を実行して全件パスを確認し、変更ファイル一覧・設計の要点・テスト結果を簡潔に報告してください。

---

## タスク1：廃墟ビルの屋内ライティング（ベイク方式・追加ドロー最大 +2）

- リアルタイムの PointLight 追加・シャドウマップ有効化は **禁止**（iPhone 17 60fps・100ドローコール以下を維持）。

### 1-1. `zombie-rogue/js/interior_light.mjs`（新規・Three.js 非依存の純関数）
- `ruin_buildings.mjs` の各棟情報（`x, z, w, d, height`, `entrance`, 窓帯 `windowBand`、各階床高）から、任意点 `(x, y, z)` の屋内度（0〜1）を返す `indoorFactor(ruins, x, y, z)` を実装：
  - 外壁の外側＝0。
  - 屋上（最上階スラブより上で天井が無い）＝0。
  - 壁の内側に入ると、最も近い開口（入口・窓帯）からの距離に応じて 0.35 → 1.0 へ滑らかに上昇（距離 0〜4m）。
- `ruinLampSources(ruin)`：`ceilingLamps()` が置いた灯具の中心座標一覧を返す。
- `tests/interior_light.test.mjs`：屋外点=0／入口直内側 ≤0.5／各棟の最奥 ≥0.9／屋上=0／決定論をテスト。

### 1-2. 頂点ベイク（追加ドロー 0）— `environment_surfaces.mjs`
廃墟の箱（`ruin_buildings` 由来）のジオメトリ構築時に CPU で頂点属性を焼く：
- `aIndoor`（float）：頂点位置での `indoorFactor`。
- `aBounce`（vec3）：屋内間接光。
  - 各灯具からの `max(0, dot(N, L)) / (1 + d² * 0.35)` の暖色（`0xffd7a2`）寄与を合算（上限あり）。
  - 下向き面（天井）にも寄与させ、床からの照り返し（`0x8c7f6a` 系の一定量）を足し、天井が焦げ茶一色にならないようにする（目標：天井領域の平均輝度 0.16〜0.45）。
  - 壁と床・天井の入隅から 0.6m 以内は 0.65 倍（簡易AO）。
- マテリアルは `onBeforeCompile` で：
  - 直接光（太陽＋半球）を `mix(1.0, 0.12, aIndoor)` 倍に絞る（屋内奥は暗く、窓際との輝度比 ≥ 1.6、最奥の床 ≤ 0.40）。
  - `aBounce * aIndoor` を拡散光へ加算。
  - `customProgramCacheKey` に `zr-indoor-v1` を付与。
- `aIndoor = 0` の屋外外装・地形・家4種の見た目は一切変えないこと。

### 1-3. 光の筋と光だまり（追加ドロー最大 +2）
- 入口・窓帯から差し込む斜めの **光の筋**（加算合成・`depthWrite:false` のカード）と、床に落ちる **日だまり＋天井灯下の暖色光だまり** を、最大 2 つの `InstancedMesh` で全棟分描く。向きは `DAY_SUN` から算出。
- 夜（`period.night`）は日だまり・光の筋を 0 へフェードし、灯具の光だまりのみ残す。

### 1-4. 屋内にいる人物の明るさ — `actor_scene.mjs`
- 主人公・敵・女山賊の足元の `indoorFactor` を 0.35 秒で平滑化し、共有マテリアルを複製せずに `onBeforeRender` でユニフォーム（直接光倍率）を渡して、屋内で人物が日向のまま浮かないようにする。

---

## タスク3：女山賊の被弾ポーズを「顔をかばう」に修正（`girl_pose.mjs`）

現状 `girl_hurt.png` では両腕がほぼ水平に横へ開いて T ポーズ寄りになっている。以下へ修正すること：
- **`hurt_light`**：右前腕を顔の前へ（手首が頭ボーンの前方 0.10〜0.30m・距離 ≤ 0.30m）、左腕は胸の前で肘を曲げる。体幹は後ろへ 10〜15°、頭は打撃と反対側へ 15°ひねる。
- **`hurt_heavy`**：両前腕を顔の前で交差（両手首とも頭ボーンから ≤ 0.32m）、体幹 20〜25°反り、片膝が軽く折れてよろめく。
- あわせて `pain` / `knockdown` 終端の横たわり高さも確認し、Hips が浮きすぎたり地面に沈みすぎたりしていれば補正する（最小Y −0.03〜+0.12m、Hips ≤ 0.30m）。
- テスト追加：ピーク（`progress = 0.4`）で手首—頭距離と、両肘が肩より 0.10m 以上高く横へ張り出していないことを検証する。
