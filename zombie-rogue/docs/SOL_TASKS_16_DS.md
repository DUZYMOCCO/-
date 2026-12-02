# 第16弾 DeepSeek 4.1 Flash 担当指示書：メリハリのある4エリア構成（人家集落・連続ハイウェイ・獣道・池・歩ける起伏の丘）

現在の `frontier` マップは「完全に平坦（y=0）で、家や廃墟が脈絡なく散らばっている」状態です。
これを **「人家が路地沿いに固まる集落」「連続する崩れたハイウェイ」「曲がりくねった獣道」「南東の池」「歩いて登れる2つの芝生丘」** がある、メリハリと物語性のある立体オープンフィールドへ刷新してください。

並行セッションが `scenery.mjs`（滑らかな丘陵メッシュ・池の水面＆桟橋・葦）を担当するため、**編集範囲を厳守**してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/frontier_map.mjs`
  - `zombie-rogue/js/ruin_buildings.mjs`（**`RUIN_SITES` の座標変更のみ**。4棟の建物構造・階段・開口・灯具・内装は触らない）
  - `zombie-rogue/js/houses.mjs`（`frontier` 広大マップ時の家5軒を「住宅集落4軒＋西の山賊アジト1軒」へ脈絡ある配置に）
  - `zombie-rogue/js/world_scale.mjs`（必要なら `planWideHouses` の最小距離等を調整）
  - `zombie-rogue/tests/frontier_map.test.mjs` / `zombie-rogue/tests/ruin_buildings.test.mjs` / `zombie-rogue/tests/road_props_layout.test.mjs`（座標変更に伴うテスト整合・新規の丘歩行＆集落配置テスト追加）
- **絶対に触らないこと**：`zombie-rogue/js/scenery.mjs`、`zombie-rogue/js/interior_props.mjs`、`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。

---

## マップ設計（216m × 216m、half = 108、座標は確定値で共有！）

`scenery.mjs` 側も同じ座標定数を参照して滑らかな丘・池・葦を重ねるため、以下の座標と定数名を **`FRONTIER`（`frontier_map.mjs` から export）に厳密に定義**してください：

### 1. 4つのエリアと主要ランドマーク（`FRONTIER` に export）
- **スタート地点**：`playerStart: { x: 0, z: 6, yaw: 0 }`（中央の旧国道交差点付近。開けていて四方のランドマークが見える）
- **道路（`FRONTIER.roads`）**：
  - 南北旧国道：`{ axis: 'z', at: -7, width: 10 }`
  - 東西幹線道：`{ axis: 'x', at: 26, width: 8 }`
- **【エリア1：東の住宅集落（人家が固まるエリア）】**
  - 中心 `(x: 42, z: 12)` 付近に、南北・東西の **生活路地（幅 4.2m の石畳／土道）** を敷く（例：`x = 42, z = -12..34` と `z = 12, x = 22..62`）。
  - **集合住宅跡（`apartment`）**：`{ kind: 'apartment', x: 56, z: -2 }`（集落の北東角）
  - **家4軒（`houses.mjs` で広大マップ時に集落へ配置）**：
    - `ordinary`（民家1）：`x: 33, z: 2, yaw: Math.PI * 0.5`（路地向き）
    - `friendly`（親切な家）：`x: 33, z: 19, yaw: Math.PI * 0.5`（路地向き）
    - `trader`（行商人の家）：`x: 24, z: 20, yaw: 0`（幹線道と集落の入口角、立ち寄りやすい）
    - `ordinary`（民家2）：`x: 52, z: 21, yaw: -Math.PI * 0.5`（路地向き）
    - ※いずれも相互 10m 以上離し、建物コライダーと一切干渉しないこと！
- **【エリア2：北西〜中央の崩れた高架ハイウェイ＆商業通り】**
  - `landmarks` の `overpass`：`{ id: 'overpass', kind: 'overpass', x: -34, z: -40, radius: 16 }`
  - 既存の短い高架橋を **東西に長く延長（x = -62 〜 +8 まで連続する橋脚と途切れた高架スラブ3径間＋落ちた桁＋瓦礫）** して、「街を貫く崩れたハイウェイ」の迫力を出す！
  - **廃墟コンビニ（`store`）**：`{ kind: 'store', x: 6, z: 46 }`（旧国道交差点の南側、街道沿いの商業拠点）
  - **廃墟オフィス（`office`）**：`{ kind: 'office', x: -24, z: -14 }`（ハイウェイの南たもと、旧ビジネス街）
- **【エリア3：南東の池（オアシス）＆獣道】**
  - `FRONTIER.pond` を export：`Object.freeze({ x: 38, z: 58, rx: 13, rz: 9.5 })`
  - 池の周囲には背の低い砂利・土の岸辺と疎林を置き、池本体（楕円内）には建物・木・草を置かない（`B.reserve` で確保）。見た目（反射水面・桟橋・葦）は `scenery.mjs` が描く。
  - **獣道（`FRONTIER.trails`）**：土色の踏み分け道ステップ（`deco('dirt', ...)` または `deco('cobble', ..., { tint: 0x8b775a })`）を点々と曲線状に並べる：
    1. 住宅集落 `(42, 30)` → 南東の池 `(38, 47)` へ続く小道
    2. 幹線道 `(-12, 26)` → 西の倉庫＆山賊エリア `(-64, -4)` へ続く獣道
    3. 集落北 `(48, -14)` → 北東の見晴らし丘 `(60, -56)` へ登る山道
    4. 南西の無線塔の丘 `(-52, 42)` へ登る獣道
- **【エリア4：西の工業倉庫＆山賊の縄張り】**
  - **廃墟倉庫（`warehouse`）**：`{ kind: 'warehouse', x: -68, z: -6 }`
  - **怪しい家（`bandit` 山賊アジト）**：`x: -54, z: -24, yaw: 0.4`（倉庫のすぐ裏手、荒れた縄張り感）
- **【歩ける2つの芝生丘（`FRONTIER.hills` を export）】**
  - `zombie-tps` の `collideCircle / groundHeight`（`step = 0.3m`）で**四方どこからでも普通に歩いて登れる 0.25m 刻みの段差テラス丘**（コライダーは `mat: 'grass'` または `mat: 'none'`＋`walk: true` で、視覚的な滑らか丘メッシュは `scenery.mjs` が `FRONTIER.hills` を読んで描く！）：
    1. **北東・給水塔の見晴らし丘**：`{ id: 'east_hill', x: 56, z: -58, rBase: 22, rTop: 9, height: 2.5, steps: 10 }`（1段 0.25m × 10段 = 2.5m！頂上の平地 `y = 2.5` に **給水塔 `watertower`** を建てる！`landmarks` の `watertower` も `{ id: 'watertower', kind: 'watertower', x: 56, z: -58, radius: 11 }` に更新！）
    2. **南西・無線塔の丘**：`{ id: 'west_hill', x: -54, z: 44, rBase: 19, rTop: 7.5, height: 2.0, steps: 8 }`（1段 0.25m × 8段 = 2.0m！頂上の平地 `y = 2.0` に **無線塔 `radio`** を建てる！`landmarks` の `radio` も `{ id: 'radio', kind: 'radio', x: -54, z: 44, radius: 9 }` に更新！）
  - ※重要：丘の段差テラスは `add('none', ...)` ではなく `add('grass', ...)` だと四角い階段が見えるため、**コライダーは `add('none', x, y0, z, w, h, d, { walk: true })`** にして見た目は `scenery.mjs` の滑らかな芝生丘メッシュに任せる！（これで階段の角が一切見えず、かつ物理は100%滑らかに歩いて登れる！）。
  - ※丘の上の給水塔・無線塔の足元座標も `y = hill.height`（2.5m / 2.0m）にしっかり載せること！

---

## 検証・テスト要件（必須）
1. `node --test zombie-rogue/tests/*.test.mjs` が **全件パス** すること（既存の `boxes <= 900`, `colliders <= 500`, 開地率、廃墟間距離、ランドマーク距離、物資非埋没、階段歩行、屋内家具69点、道路プロップ配置すべてパス！）。
   - ※もし新配置で `RUIN_SITES` の 4棟相互距離が 40m 未満にならないか必ず確認（上記座標なら office(-24,-14), store(6,46), apartment(56,-2), warehouse(-68,-6) で最小距離は 45m 以上！）。
2. `frontier_map.test.mjs` に新規テストを追加：
   - **丘の歩行テスト**：本物の `collideCircle` + `groundHeight` で、`east_hill`（給水塔の丘）と `west_hill`（無線塔の丘）の麓から頂上（`y >= 2.3` / `y >= 1.8`）まで引っかからず歩いて登れること。
   - **集落のまとまりテスト**：`createHousesState(map)` で生成される家5軒のうち、住宅4軒が集落エリア（中心付近 28m 以内）にまとまり、山賊アジト1軒だけが西エリアに分離していること。
   - **池の非干渉テスト**：`FRONTIER.pond` の楕円内に建物コライダーが存在しないこと。

完了後、変更ファイル一覧・エリア配置サマリ・テスト結果を簡潔に報告してください。
