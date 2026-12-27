# 僕、アルバイトォォ！3D — 現在の状態（CURRENT_WORK）

## 製作方針（アセット・質感基準）
1. **Poly Haven（CC0 1.0）優先**: 屋外アスファルト・歩道コンクリート・店内テラゾ床・外壁タイル・店内外の小物3Dモデル（`WetFloorSign_01`, `wall_clock`, `utility_box_01`, `security_light`, `trashbag`）を公式配布物＋ローカル保管アーカイブから採用し、512px WebPへ最適化。出典・作者・ライセンスは `konbini-3d/assets/CREDITS.md` に記録。
2. **MatSynth（MPL-2.0）事前ベイクPBR**: 端末での実行時生成を避け、ローカルNVIDIA GPUのWebGPU（`solid.wgsl` / `tools.wgsl`）で `albedo` / `normal` / `rough` の512×512 WebPマップ7種（計21枚・**49KB**）を事前ベイクして導入。
3. **日本コンビニ固有表現のみカスタム生成**: 看板（`一撃マート 24H OPEN`）、ポスター、のぼり旗、商品パッケージ（カップ麺・スナック・パウチ・飲料ラベル・弁当トレイ）、雑誌表紙、POS/ATM画面を `pbr-textures.js` で描画。
4. **軽量バッチ化＆接地・露出管理**: 静的パーツ・周辺建築を `createGeoBatch` で結合、商品は `InstancedMesh` 化、全什器・車両にソフト接地シャドウを配置、`toneMappingExposure = 0.96` で白飛びゼロを維持。

## 概要
Three.js r170 で本格建築した3Dコンビニ（`一撃マート 24H`）を一人称で歩き回り、普通の客はレジ打ち・迷惑客（冷蔵庫ダイバー／店内スモーカー／落書きヤンキー／棚荒らし／ダッシュ万引き）は殴って吹っ飛ばすアクションコメディ（**`v2.1.0`** / キャッシュ **`v4`**）。
`store-builder.js` は `setLightingMode('bright' | 'night')` で夕暮れトワイライトと深夜ホラー照明を切替可能。

## いまの機能（Phase 1 完了：アセット・風景・外観・店内美術）
- **屋外トワイライト街並み（`exterior-scenery.js`）**:
  - GLSL 夕暮れ空ドーム（半径96m・`camera.far = 180` で切り欠けゼロ。群青→薄紫→琥珀夕焼け・流れる雲・ピンポイント星・月）
  - Poly Haven `asphalt_04` 駐車場＆2車線道路、白線・横断歩道、`cracked_concrete` 歩道＆車止め
  - 庇キャノピー（正面専用 `1536×128` 発光看板で横伸び・下面引き伸ばしゼロ）、軒下ダウンライト5灯、屋外自販機、3分別ゴミ箱、風揺れ `のぼり旗` 3本、大型ロードサイド看板、電柱6本＋街灯＋カテナリー電線、ガードレール、信号機
  - 郊外マンション・雑居ビル10棟（MatSynth `ms_concrete`＋点灯窓・バッチ化で2ドローコール）＋街路樹＆生け垣
  - CC0駐車セダン2台（`sedan_cc0.glb`）、Poly Haven `utility_box_01` / `security_light`×2 / `trashbag`
- **店内建築＆什器（`store-builder.js` + `store-layout.js`）**:
  - Poly Haven `terrazzo_tiles` 床、`rectangular_facade_tiles_02` 外壁タイル、`WetFloorSign_01`、`wall_clock`
  - MatSynth `ms_drywall`（壁・天井）、`ms_oak`（レジ本体）、`ms_quartz`（レジ天板）、`ms_brushed_steel`（弁当ケース・コーヒーマシン・ホットスナック枠）、`ms_aluminium`（サッシ・庇枠）、`ms_mill_steel`（巾木・冷蔵庫内壁・雑誌枠・スタッフ扉）
  - レジ裏 `1.45m` スタッフ出入口維持（`v1.0.1` 修正保持）、2段棚付きホットスナックケース、POS端末（視界妨害しない右下ローレディ `batGroup` バット）、両面正向きポスター＆売場ヘッダー
  - ラベル付き `InstancedMesh` 商品（スナック箱・円筒カップ麺・パウチ菓子・飲料ペットボトル＆缶・幕の内弁当トレイ）
- **スマホ向け「移動しながら殴る」操作（v2.1.0）**:
  - 左画面仮想スティック移動中に、右画面の **クイックタップ**（`<=230ms` / 移動 `<=16px`）で即パンチ。
  - `🥊 殴る！` ボタン（`106×84px`, `touch-action: none`）は **押しっぱなし連打＋押したままドラッグで視点追従** に対応。
  - `getPunchTarget()` で **迷惑客優先ロックオン**（間合い `3.35m` / 前方寄り `dot >= 0.14`、通常客誤殴り防止で通常客は `2.35m` / `dot >= 0.42`）＋ソフトエイム補正（`yaw` 45% 吸着）＋`0.18m` 微踏み込み（`resolvePlayerCollision` 経由）。
  - ロック中はボタンが `💥 殴れる！`（金発光）＆中央レティクルが金赤リングに変化。
- **5種の迷惑客＆通常客・90秒シフト**: 評価（S/A/B/C）・セーブ維持。

## 計測値（v2.0.0 ヘッドレス Chrome CDP 実測）
- `renderer.info`: `calls: 85`（ポートレート視点）, `triangles: 10,314`, `geometries: 193`, `textures: 78`, `ERRS: []`
- MatSynth 事前ベイク 21 WebP 合計: **49 KB**
- Poly Haven 4テクスチャセット＋5モデル（512px WebP化済み）同梱

## 次にやること（Phase 2 以降）
1. **キャラクターリグ刷新（優先度: 高）**: 現在のブロック型顧客メッシュ（`scene-controller.js`）を滑らかな関節リグ・頭部/髪/衣服のディテール・歩行/悪さ/吹っ飛びアニメーションへ差し替え。
2. **スマホ実機確認**: iPhone Safari でのフレームレート・初回ロード・操作感・夜間モードの見え方確認。
3. **深夜ホラーモード展開**: `setLightingMode('night')` を活かした怪異客・停電イベントの追加。

## ファイル構成
- `konbini-3d/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v4'`, `gameVersion: '2.1.0'`）
- `konbini-3d/assets/CREDITS.md` — Poly Haven（CC0）/ MatSynth（MPL-2.0）/ `sedan_cc0.glb` 出典記録
- `konbini-3d/assets/models/` — `sedan_cc0.glb`, `polyhaven/{WetFloorSign_01,wall_clock,utility_box_01,security_light,trashbag}/`
- `konbini-3d/assets/textures/` — `polyhaven/`（12 WebP）, `matsynth/`（21 WebP）
- `konbini-3d/vendor/` — Three.js r170, `GLTFLoader.js`, `BufferGeometryUtils.js`
- `konbini-3d/js/` — `store-layout.js`, `pbr-textures.js`, `exterior-scenery.js`, `store-builder.js`, `engine.js`, `sfx.js`, `scene-controller.js`, `index.js`
- `konbini-3d/tests/engine.test.mjs` — `node:test` 単体テスト（9件）

## 動作確認手順
1. 単体テスト: `node --test konbini-3d/tests/*.test.mjs`
2. 構文チェック: `node --check konbini-3d/js/*.js konbini-3d/vendor/GLTFLoader.js konbini-3d/vendor/BufferGeometryUtils.js konbini-3d/sw-assets.js`
3. 実機確認: ハブの「カジュアル・パズル」→「僕、アルバイトォォ！3D」を起動し、夕暮れ外観・レジ出入り・POS視認性・商品質感・迷惑客撃退を確認する。
