# 僕、アルバイトォォ！3D — 現在の状態（CURRENT_WORK）

## 製作方針（アセット・質感基準）
1. **Poly Haven（CC0 1.0）優先**: 屋外アスファルト・歩道コンクリート・店内テラゾ床・外壁タイル・店内外の小物3Dモデル（`WetFloorSign_01`, `wall_clock`, `utility_box_01`, `security_light`, `trashbag`）を公式配布物＋ローカル保管アーカイブから採用し、512px WebPへ最適化。出典・作者・ライセンスは `konbini-3d/assets/CREDITS.md` に記録。
2. **MatSynth（MPL-2.0）事前ベイクPBR**: 端末での実行時生成を避け、ローカルNVIDIA GPUのWebGPU（`solid.wgsl` / `tools.wgsl`）で `albedo` / `normal` / `rough` の512×512 WebPマップ7種（計21枚・**49KB**）を事前ベイクして導入。
3. **日本コンビニ固有表現のみカスタム生成**: 看板（`一撃マート 24H OPEN`）、都会の縦型ネオン看板（`ラーメン`/`カラオケ`/`薬ドラッグ`/`CAFE`/`居酒屋`/`P 24H`）、バス停時刻表、路面店ショーウィンドウ、商品パッケージ、雑誌表紙、POS/ATM画面を `pbr-textures.js` で描画。
4. **軽量バッチ化＆接地・露出管理**: 静的パーツ・周辺建築・遠景高層タワーを `createGeoBatch` で結合、商品は `InstancedMesh` 化、人体リグのジオメトリは `WeakMap` で共有キャッシュ、全什器・車両にソフト接地シャドウを配置、`toneMappingExposure = 0.96` で白飛びゼロを維持。

## 概要
Three.js r170 で本格建築した3Dコンビニ（`一撃マート 24H`）と、自動ドアからそのまま歩いて出られる夕暮れの都会の街並みを一人称で移動しながら、普通の客がカウンターに置いた商品をタップでスキャンし、**店内7種（天井ぶち抜き・壁ぶち抜き含む）＋店外7種＝計14種の迷惑客**を殴って吹っ飛ばしたりグニャッと脱力ラグドールで倒したりできるアクションコメディ（**`v2.6.0`** / キャッシュ **`v11`**）。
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
- **歩いて出られる都会の街並み（`store-layout.js` + `exterior-scenery.js`、v2.2.0）**:
  - 自動ドアはプレイヤー自身の接近でも開閉し、店内から駐車場・横断歩道・向かい歩道（`x: -15.2..15.2, z: 5.15..22.6`）へ自由に往来可能。
  - 駐車セダン・自販機・ゴミ箱・ポール看板・生け垣・電柱・バス停・正面ガラス壁に `EXTERIOR_COLLIDERS` / `FRONT_WALL_COLLIDERS` を設定。
  - 日本語縦型ネオン看板6基（壁面固定アーム付き）、1F路面店ショーウィンドウ＆オーニング、ガラス製バス停シェルター＋時刻表、歩行者用信号機、向かい側自販機、遠景高層都市スカイライン10棟（縦リピート窓＋点滅航空障害灯）、横断歩道の暖色街路ライト。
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

## 計測値（v2.6.0 ヘッドレス Chrome CDP 実測）
- `shot_v260_interior`: `calls: 319`, `triangles: 45,450`, `hasEnv: true`
- `shot_v260_exterior`: `calls: 497`, `triangles: 97,532`（GLTF全読込済み・軒下光柱＆路面光だまり＆セダン反射）
- `shot_v260_street`: `calls: 79`, `triangles: 4,394`（街灯ビーム＆光だまり・横断歩道・高層ビル群）
- `ERRS: []`

## 次にやること
1. **スマホ実機確認（優先度: 高）**: iPhone Safari でのフレームレート（特に `shot1`/`shot4` のドローコール負荷）、商品タップ感度、ラグドール見た目、街並み散歩の体感確認。
2. **ドローコール最適化（任意・実機で重ければ）**: キャラクターのパーツ数統合や GLTF マテリアル最適化で店内・外観の `calls` を削減。
3. **深夜ホラーモード展開**: `setLightingMode('night')` を活かした怪異客・停電イベントの追加。

## ファイル構成
- `konbini-3d/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v11'`, `gameVersion: '2.6.0'`）
- `konbini-3d/assets/CREDITS.md` — Poly Haven（CC0）/ MatSynth（MPL-2.0）/ `sedan_cc0.glb` / Lumina SFX（CC0録音クレジット）記録
- `konbini-3d/assets/sfx/` — 21種の 22.05kHz mono WAV（約 **544 KB**）
- `konbini-3d/assets/models/` — `sedan_cc0.glb`, `polyhaven/{WetFloorSign_01,wall_clock,utility_box_01,security_light,trashbag}/`
- `konbini-3d/assets/textures/` — `polyhaven/`（12 WebP）, `matsynth/`（21 WebP）
- `konbini-3d/vendor/` — Three.js r170, `GLTFLoader.js`, `BufferGeometryUtils.js`
- `konbini-3d/js/` — `store-layout.js`, `pbr-textures.js`, `exterior-scenery.js`, `store-builder.js`, `character-rig.js`, `engine.js`, `sfx.js`, `scene-controller.js`, `index.js`
- `konbini-3d/tests/engine.test.mjs` — `node:test` 単体テスト（17件）

## 動作確認手順
1. 単体テスト: `node --test konbini-3d/tests/*.test.mjs`
2. 構文チェック: `Get-ChildItem konbini-3d\js\*.js | ForEach-Object { node --check $_.FullName }`
3. 実機確認: ハブの「カジュアル・パズル」→「僕、アルバイトォォ！3D」を起動し、レジに置かれた商品のタップスキャン、5種のラグドールダウン、自動ドアから外へ出た都会の街並みを確認する。
