# 僕、アルバイトォォ！3D — 現在の状態（CURRENT_WORK）

## 製作方針（アセット・質感基準）
1. **Poly Haven（CC0 1.0）優先**: 屋外アスファルト・歩道コンクリート・店内テラゾ床・外壁タイル・店内外の小物3Dモデル（`WetFloorSign_01`, `wall_clock`, `utility_box_01`, `security_light`, `trashbag`）を公式配布物＋ローカル保管アーカイブから採用し、512px WebPへ最適化。出典・作者・ライセンスは `konbini-3d/assets/CREDITS.md` に記録。
2. **MatSynth（MPL-2.0）事前ベイクPBR**: 端末での実行時生成を避け、ローカルNVIDIA GPUのWebGPU（`solid.wgsl` / `tools.wgsl`）で `albedo` / `normal` / `rough` の512×512 WebPマップ7種（計21枚・**49KB**）を事前ベイクして導入。
3. **日本コンビニ固有表現＆実在街並みデータ（国土地理院 GSI）**: 看板（`ミニ撃ストップ 24H OPEN 美原小学校前`）、ソフトクリーム・ハロハロ・Xポテトの窓ポスター＆のぼり旗、校舎横連窓・体育館高窓・住宅2階建サイディング＆基礎AO・校門サイン・交差点標識を `pbr-textures.js` で描画。周辺1km×1kmは公式オープンデータ **国土地理院 最適化ベクトルタイル（`optimal_bvmap-v1`）＋5mメッシュ標高（`dem5a`）＋シームレス空中写真（`seamlessphoto` z=17）** をオフライン焼き付け（`assets/map/mihara_1km.json` 188.6 KB + `assets/map/mihara_ortho.webp` 220.7 KB）して使用。
4. **軽量バッチ化＆接地・露出管理**: 静的パーツを `createGeoBatch` で結合、実在街並み2,231棟（切妻屋根住宅・L字校舎・かまぼこ屋根体育館）・633本道路（舗装・白線・立体歩道＆縁石）・実在並木ベルト・沿道街灯・プール・西武新宿線を `mihara-town.js` でわずか **20メッシュ** に結合、商品は `InstancedMesh` 化、人体リグのジオメトリは `WeakMap` で共有キャッシュ、全什器・車両にソフト接地シャドウを配置、`toneMappingExposure = 1.04` で白飛びゼロを維持。

## 概要
**ミニストップ 所沢美原町店**（埼玉県所沢市美原町1-2912-1、`35.808318, 139.461231`）をモデルにした3Dコンビニ（`ミニ撃ストップ 24H 美原小学校前`）と、**国土地理院（GSI）オープンデータからオフライン焼き付けした所沢市美原町 1km×1km の実在街並み**（航空写真ドレープ地形＋細分割舗装道路・路側帯白線・立体コンクリート歩道＆縁石＋切妻屋根住宅＋かまぼこ屋根体育館＆実在プールの**所沢市立美原小学校**＋実在並木ベルト）を一人称で360度自由に歩き回りながら、普通の客の商品スキャンと**店内7種＋店外7種＝計14種の迷惑客**撃退を楽しめるアクションコメディ（**`v3.1.0`** / キャッシュ **`v13`**）。
`store-builder.js` は `setLightingMode('bright' | 'night')` で夕暮れトワイライトと深夜ホラー照明を切替可能。

## いまの機能
- **15関節リアル人体リグ（`character-rig.js`、v2.2.0）**:
  - ブロック型から脱却した滑らかな `CapsuleGeometry` / `SphereGeometry` / `CylinderGeometry` 骨格（骨盤・背骨・胸・首・頭・肩・肘・手・股関節・膝・靴）。
  - なだらかな肩ドーム・襟＆Vシャツ＆ネクタイ・パーカーフード・膝丈スカート・立体ヘア（`short` / `parted` / `bob` / `ponytail` / `pompadour`）・256×256 表情テクスチャ（通常顔／KO気絶顔切替）・サングラス。
- **5種類のKO／脱力ラグドール倒れパターン（`engine.js` + `character-rig.js`、v2.2.0）**:
  - `crumple`（その場で膝からグニャッと脱力崩れ落ち）
  - `fall_back`（後退して仰向けにバタン・かかと接地）
  - `flop_side`（横向きにねじれてグニャリ転倒）
  - `spin_drop`（クルッとよろめいてうつ伏せダウン）
  - `launched`（定番の豪快放物線ぶっ飛び。2コンボ以上は発生率アップ）
  - 接地型は `resolvePlayerCollision` で壁・什器抜けを防止し、`ragdollThud` 音とともに約 `2.8〜2.9秒` 床に倒れた後フェード退場。
- **所沢市美原町 1km×1km 実在街並み＆ミニストップ所沢美原町店モデル（v3.0.0 → v3.1.0 境界ディテール・航空写真・体育館強化）**:
  - **オフライン焼き付け**: 国土地理院 `optimal_bvmap-v1` z=16（9タイル）＋ `dem5a` z=15（4タイル）→ `mihara_1km.json`（**188.6 KB**）、および `seamlessphoto` z=17（36タイル・夕暮れ調色・2048×2048 WebP）→ `mihara_ortho.webp`（**220.7 KB**）。ミニストップ敷地1棟を除外し、店舗ピン `(1018, 1016)` へ1:1整列。
  - **地形突き抜け解消＆道路・歩道ディテール**: 80×80 DEM 航空写真ドレープ地形（`gy - 0.04`）に対し、全道路セグメントを `maxSegLen = 10m` で細分割して Poly Haven アスファルト舗装（`+0.025/+0.045`）、全道路両端の路側帯白線＆幹線中央破線（`+0.072`）、幹線両側の**立体コンクリート歩道＆縁石**（天面 `+0.17`）を垂直積層して突き抜け・Zファイティングを解消。
  - **2,231棟の実在建物・屋根・基礎AO**: 4頂点住宅はスレート／テラコッタ2色の**切妻屋根（`切妻`＋三角妻壁）**、外壁はリアルな2階建サイディング＆引き違い窓＆基礎AO帯。校舎9棟は横連窓＆基礎帯。
  - **所沢市立美原小学校（航空写真準拠）**: 実在位置の**体育館（バケット5・かまぼこアーチ屋根＋上部高窓バンド）**、**25mプール水面**（`x=161.8, z=127.1`）、実在の**並木ベルト**（`InstancedMesh` 2コール：小学校西／南・並木四丁目通り）、通り沿いの電柱＆街灯（`InstancedMesh` 2コール）、正門プレート＆`美原小学校前`交差点標識。
  - **非番見学の街散歩クリーンHUD**: `spectate` モードで店舗から `26m` 超離れると店内マーカー（`会計待ち` 等）を非表示にし、街並みに没入可能。
  - **ミニストップ所沢美原町店モデル**: ロイヤルブルー（`#005bac`）＋ウォームイエロー（`#facc15`）＋ブライトオレンジ（`#f97316`）のファサード＆ポール看板・店内トリム、`ソフトクリーム`/`ハロハロ`/`Xポテト`/`珈琲` 窓ポスター、`ソフトクリーム ¥270` のぼり旗。
  - **360度歩行＆O(1)空間ハッシュ衝突判定**: `±480m`、24mセル空間グリッド（`2,231` 棟）。店舗裏口壁保護・正面閾値再入店・店舗外16m超 `7.5 m/s`・10日目帰宅 `+62m` 走行。
- **レジカウンター商品置き＆タップでスキャン（`engine.js` + `scene-controller.js` + `index.js`、v2.2.0）**:
  - 通常客がレジに並ぶと `COUNTER_SLOTS`（POSを左・コーヒーマシンを左端へ寄せた中央開放天板＋スキャン用マット上）に1〜3点の3D商品（おにぎり・幕の内弁当・カップ麺・緑茶PET・サンドイッチ・ホットコーヒー）を配置。
  - 画面上の商品を直接タップ（`THREE.Raycaster` ヒット球 `0.24m` ＋ `54px` 画面距離フォールバック）すると `ピッ！` 音＋赤レーザーフラッシュでスキャン。**画面タップによる誤パンチは無効化済み（v2.5.1）**。殴るのは右下の `🔨 殴る！` ボタン（押しっぱなし連打＋ドラッグ視点追従）および PC `Space` キー専用。
- **店内建築＆什器（`store-builder.js`）**:
  - Poly Haven `terrazzo_tiles` 床、`rectangular_facade_tiles_02` 外壁タイル、`WetFloorSign_01`、`wall_clock`
  - MatSynth `ms_drywall` / `ms_oak` / `ms_quartz` / `ms_brushed_steel` / `ms_aluminium` / `ms_mill_steel`
  - レジ裏 `1.45m` スタッフ出入口維持、POS左移動＆受け渡し開口付き飛沫ガード、2段棚付きホットスナックケース、ラベル付き `InstancedMesh` 商品、両面正向きポスター＆売場ヘッダー。
- **14種の迷惑客（店内7種＋店外7種、v2.4.0）**:
  - **店内（従来5種）**: `fridge`（冷蔵庫侵入）, `smoker`（店内喫煙）, `graffiti`（壁に落書き）, `wrecker`（棚荒らし）, `shoplifter`（ダッシュ万引き）。
  - **店内ぶち抜き乱入（新2種）**: `ceiling_crasher`（黄色ヘルメットで天井をぶち抜いて落下着地・穴＋垂れボード＋瓦礫＋`breach_crash`音）, `wall_breacher`（赤ハチマキの巨漢が左壁をぶち抜いてショルダータックル突進・壁穴＋瓦礫＋`breach_crash`音）。
  - **店外（新7種・`外` マーカー付き）**: `fireworks`（駐車場で花火打ち上げ・星パーティクル＆`firework_pop`）, `drunk`（泥酔赤ら顔＋酒瓶でふらつき絶叫・音波リング）, `boombox`（スピーカー発光ラジカセ担ぎ・シアン音波リング＆重低音`street_noise`）, `litterer`（ゴミ箱横でポイ捨て・屋外ゴミ発生）, `squatter`（入口横でリーゼント＆ヤンキー座り）, `car_kicker`（駐車セダンへ蹴り・オレンジ点滅＆`car_alarm`）, `jaywalker`（横断歩道ど真ん中で自撮り棒ダンス）。
- **環境マップ（PMREM IBL）・偽ボリューメトリック光・色調補正（v2.6.0）**:
  - `scene-controller.js`: `buildTwilightEnvMap()` で夕暮れの空・店内蛍光灯・街ネオンを1回だけ `PMREMGenerator` ベイクして `scene.environment` へ適用（駐車セダン・ガラス・床・ハンマー金属へ自然な映り込み、`toneMappingExposure = 1.04`）。
  - `exterior-scenery.js` / `store-builder.js`: 街灯6灯＋軒下ダウンライト5灯の光柱コーン（`InstancedMesh` 1コール）、路面光だまり＋入口漏れ光（`InstancedMesh` 1コール）、ドリンク冷蔵庫の冷気光幕（`coolerVeil`）を追加。
  - `konbini3d.css` / `index.js`: `contrast(1.04) saturate(1.08)` と周辺減光ビネット `.k3-grade` を追加し、接地シャドウ（`contactShadowTex`）を少し引き締め。
- **正位置ヘビーハンマー（v2.5.0）**:
  - 一人称の手元武器を、下が黒いグリップ・上が赤×金の打撃ヘッドの正位置ハンマー（`hammerGroup`）に刷新。振り上げ→前下方へ叩き下ろすモーションに変更。
- **10連勤ごとに車で帰宅＆非番の見学モード（v2.5.0）**:
  - `currentDay` を `localStorage` に保存。10日・20日…のシフト終了時に自動ドアを出て白いセダンで夕暮れの都会道路へ走り去る **`commute_home` カットシーン**（`car_commute.wav` 始動＋加速音、`スキップ` ボタン付き）を再生し、完了後に `👀 休日のコンビニを見学する` / `🚗 次のシフトへ` を選択可能。
  - **見学モード（`startSpectate()`）**：タイトルの `👀 非番で見学（オート店員）` または10日目帰宅後から入店可能。緑ベスト＆キャップ＋正位置ハンマー装備の **オート店員AI（`aiClerk`）** が、店内はもちろん自動ドアを出て屋外の迷惑客まで追いかけてハンマー撃退し、通常客の商品スキャンやゴミ掃除も自動実行する様子を自由に歩いて見学可能（`📸 店員を見る` / `🏢 出勤する` ボタン付き）。
- **実録フォーリー＆物理モデルベル効果音（`js/sfx.js` + `assets/sfx/*.wav`、v2.5.0）**:
  - 従来の電子オシレーター音を全廃し、**Lumina SFX** で事前レンダリングした CC0 実録フォーリー＋物理モデルベル（22.05kHz 16-bit mono WAV、全**21本**・約**544 KB**）を Web Audio `AudioBuffer` で先読み・低遅延再生（`DynamicsCompressorNode` 通過）。
  - 殴打音4種ランダム（`punch_bogo` / `punch_baki` / `punch_bashi` / **`punch_guki` グキィッ！**。脱力ラグドール系では `punch_guki` 発生率アップ）、**全5倒れ方対応の重量落下音**（`ragdoll_thud` ドサァァッ！／`launched` 着地時 `ragdoll_crash` ドゴォ・ドサッ！）、ぶち抜き破壊音（`breach_crash` ドガァン・ガラガラ）、花火（`firework_pop`）、車アラーム（`car_alarm`）、爆音重低音（`street_noise`）、レジ会計（`checkout_chime` 実録ドロワー＋コイン＋真鍮ベル `ガチャン…チィィーン！`）、POSスキャン（`scan_beep`）、商品置き（`place_item`）、入店チャイム（`door_chime`）、クビ時シャッター音（`gameover`）。
- **スマホ向け「移動しながら殴る」操作（v2.1.0 継続・v2.5.1 誤パンチ防止調整）**:
  - 殴るのは `🔨 殴る！` ボタン専用（押しっぱなし連打＋ドラッグ視点追従）。画面タップは商品スキャン専用に分離し、レジ客への誤爆を防止。迷惑客優先ロックオン＋`yaw` 45% 吸着＋`0.18m` 微踏み込み。

## 計測値（v3.1.0 ヘッドレス Chrome CDP 実測）
- `mihara_1km.json`: **193,138 B（188.6 KB）** / `mihara_ortho.webp`: **225,962 B（220.7 KB）**
- 建物 **2,231棟**（school: 9, gym: 1, house: 1,854, apt: 366, comm: 1, 店舗除外: 1）/ 道路 **633本** / 鉄道 **4区間**
- `mihara_town_1km`: **20メッシュ**（地形・航空写真・道路・白線・歩道・鉄道・壁6・屋根4・並木2・街灯2）
- `v31_street_walk`: `calls: 24`, `triangles: 88,142`（美原小学校前通りの実写目線・突き抜けゼロ・歩道＆縁石＆切妻屋根）
- `v31_ministop_and_gym`: `calls: 57`, `triangles: 90,052`（美原小学校体育館かまぼこ屋根・並木・`美原小学校前`標識）
- `v31_ministop_front`: `calls: 436`, `triangles: 255,218`（ミニ撃ストップ外観・切妻屋根住宅・マンション）
- `v31_birdseye_1km`: `calls: 480`, `triangles: 255,582`（1km航空写真1:1整合・プール・校庭・道路網）
- `colliders: 2231`, `ERRORS: []`

## 次にやること
1. **スマホ実機確認（優先度: 高）**: iPhone Safari での `v3.1.0` 街歩き・道路境界・歩道・体育館・フレームレート確認。
2. **第3弾ディテール強化**: 道路交差点の横断歩道＆停止線、ガードレール・標識の沿道展開、西武新宿線の電車走行、店舗内装の細い `Mesh`（152個）結合による `view1` の `calls` 削減。
3. **深夜ホラーモード展開**: `setLightingMode('night')` を活かした怪異客・停電イベントの追加。

## ファイル構成
- `konbini-3d/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v13'`, `gameVersion: '3.1.0'`）
- `konbini-3d/assets/CREDITS.md` — 国土地理院（GSI）/ Poly Haven（CC0）/ MatSynth（MPL-2.0）/ `sedan_cc0.glb` / Lumina SFX 記録
- `konbini-3d/assets/map/mihara_1km.json` — 所沢市美原町 1km×1km 事前焼き付け地図データ（188.6 KB）
- `konbini-3d/assets/map/mihara_ortho.webp` — 夕暮れ調色・国土地理院シームレス空中写真（2048×2048 / 220.7 KB）
- `konbini-3d/scripts/bake_mihara_1km.py` — 国土地理院タイル＋航空写真焼き付けスクリプト（PWAキャッシュ対象外）
- `konbini-3d/assets/sfx/` — 21種の 22.05kHz mono WAV（約 **544 KB**）
- `konbini-3d/assets/models/` — `sedan_cc0.glb`, `polyhaven/{WetFloorSign_01,wall_clock,utility_box_01,security_light,trashbag}/`
- `konbini-3d/assets/textures/` — `polyhaven/`（12 WebP）, `matsynth/`（21 WebP）
- `konbini-3d/vendor/` — Three.js r170, `GLTFLoader.js`, `BufferGeometryUtils.js`
- `konbini-3d/js/` — `store-layout.js`, `pbr-textures.js`, `exterior-scenery.js`, `mihara-town.js`, `store-builder.js`, `character-rig.js`, `engine.js`, `sfx.js`, `scene-controller.js`, `index.js`
- `konbini-3d/tests/engine.test.mjs` — `node:test` 単体テスト（19件）

## 動作確認手順
1. 単体テスト: `node --test konbini-3d/tests/*.test.mjs`
2. 構文チェック: `Get-ChildItem konbini-3d\js\*.js | ForEach-Object { node --check $_.FullName }`
3. 実機確認: ハブの「カジュアル・パズル」→「僕、アルバイトォォ！3D」を起動し、レジに置かれた商品のタップスキャン、5種のラグドールダウン、自動ドアから外へ出た都会の街並みを確認する。
