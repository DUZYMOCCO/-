# 僕、アルバイトォォ！3D — 作業報告（WORK_REPORT）

## 2026-12-28 — v3.0.0 所沢市美原町 1km×1km 実在街並み（国土地理院データ）＆ミニストップ所沢美原町店モデル
- **やったこと**:
  - **1. 国土地理院（GSI）オープンデータのオフライン焼き付け（`scripts/bake_mihara_1km.py` → `assets/map/mihara_1km.json`）**:
    - 埼玉県所沢市美原町1-2912-1（ミニストップ所沢美原町店 `35.808318, 139.461231`）を中心に±500mの `optimal_bvmap-v1` z=16（9タイル）と `dem5a` z=15（4タイル）を pure Python stdlib の自作 MVT デコーダーで変換。
    - 店舗前通りが `+Z` 正面（`z ≈ 17.6m`）、所沢市立美原小学校が `+X` 側（`x≈109.0, z≈83.4`）へ来るよう剛体回転し、店舗敷地の建物1棟のみを除外して **2,231棟の建物・633本の道路・4区間の西武新宿線・26ランドマーク・41×41標高グリッド** を **193,053 B（188.5 KB）** へ圧縮焼き付け。
  - **2. 1km×1km 実在街並みレンダラー（`js/mihara-town.js` 新規）**:
    - 2,231棟の建物（5材質壁＋屋根）・633本道路・破線・鉄道・1800×1800m 地形メッシュをわずか **10ドローコール**（すべて `Uint16Array` 安全・最大 23,044 頂点）へ結合。
    - 所沢市立美原小学校の校庭トラック・フェンス・正門プレート（`所沢市立 美原小学校`）・交差点標識（`美原小学校前`）を追加し、玄関棟を含む校舎6棟を統一バケット化（`area >= 70.0`）。
    - 道路・破線リボンの三角巻きを `+Y` 上向きへ修正し、夕暮れのバウンス光（`emissive` 調整）で暗部潰れと鳥瞰時の地平線四角切れを解消。
  - **3. ミニストップ所沢美原町店モデル＆外装統合（`pbr-textures.js`, `store-builder.js`, `exterior-scenery.js`）**:
    - ロイヤルブルー（`#005bac`）・ウォームイエロー（`#facc15`）・ブライトオレンジ（`#f97316`）のファサード＆ポール看板・店内トリム、`ソフトクリーム`/`ハロハロ`/`Xポテト`/`珈琲` 窓ポスター＆のぼり旗に刷新。
    - 仮の周辺ビル・遠景タワー・バス停を撤去し、実在の美原町街並みへシームレス置換。スカイドーム半径を `640` へ拡大しカメラ追従、帰宅カットシーン走行距離を `+62m` へ延長。
  - **4. 360度歩行＆O(1)空間ハッシュ衝突判定（`store-layout.js`, `engine.js`, `scene-controller.js`, `index.js`）**:
    - `STORE_BOUNDS.exterior*` を `±480m` へ拡大、`store_ext_back` を追加、24mセルの空間グリッドで実在2,231棟の衝突判定をO(1)化。
    - 新規テストで発覚した「店舗裏口からの再入店誤判定」を `enteringDoor` 閾値（`z ∈ [doorZ-1.2, doorZ]`）で修正。カメラ `far = 780`、DEM標高追従、店舗外16m超の移動速度 `7.5 m/s` を実装。
  - **`sw-assets.js`（`v12` / `3.0.0`）・`assets/CREDITS.md`（国土地理院クレジット明記）・`tests/engine.test.mjs`（19件へ拡充）** を更新。
- **なぜ**:
  - ユーザーからの「ミニストップ所沢美原町店をモデルに、所沢市立美原小学校近辺1km四方の実在の街並みを合法的な国土地理院データで再現したい」という要望に応えるため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**19/19 通過**（115.7ms）。
  - ヘッドレス Chrome CDP 実画面確認（3視点目視、`ERRORS: []`, `colliders: 2231`）：
    - `view1_ministop_front.png`：`calls: 416`, `triangles: 169,546`（ミニ撃ストップ外観・駐車場・背後の実在住宅街を確認）。
    - `view2_to_school.png`：`calls: 21`, `triangles: 45,330`（美原小学校正門・校庭・白系校舎・破線道路を確認）。
    - `view3_birdseye_1km.png`：`calls: 460`, `triangles: 169,910`（1km四方の建物・道路・シームレス地平線を確認）。
- **残したこと**:
  - iPhone Safari 実機でのフレームレート・散歩操作感の確認、および必要に応じた店舗内装メッシュ（152個）のドローコール削減。
- **つまずいた点**:
  - 初回鳥瞰で道路・中央破線リボンが裏向き（`-Y`）でカリングされていた → 頂点順を修正し解決。
  - `mihara_1km` 外壁テストで `enteringDoor` が店舗裏（`z=-5.1`）でも真になっていた → `z >= doorZ - 1.2` の閾値追加で修正。
  - 美原小学校の玄関棟が `area < 120` で暗色商業バケットに入っていた → 閾値を `area >= 70.0` に調整して校舎6棟を統一。

## 2026-12-28 — v2.6.0 環境マップ（PMREM IBL）・軽量偽ボリューメトリック光・色調補正＆接地AO引き締め
- **やったこと**:
  - **1. PMREM 環境マップ反射（`scene-controller.js` + `store-builder.js` + `exterior-scenery.js`）**:
    - 夕暮れ空グラデーション＋蛍光灯ストリップ2本＋都会ネオン反射板3枚を描いた軽量仮シーンから、起動時に1回だけ `PMREMGenerator.fromScene()` で `scene.environment` をベイク。
    - 駐車セダン塗装・ガラス・店内テラゾ床・ハンマー金具・ステンレス什器に `envMapIntensity` / `roughness` を最適化（`toneMappingExposure = 1.04`）。`dispose()` 時に `envRT` も解放。
  - **2. 軽量な偽ボリューメトリック光＆路面光だまり（`pbr-textures.js` + `exterior-scenery.js` + `store-builder.js`）**:
    - 縦減衰＋横サイン減衰で端が硬くならない `volumetricBeamTex` と放射状 `lightPoolTex` を追加。
    - 街灯6灯＋軒下ダウンライト5灯の半透明光柱コーン（`InstancedMesh` 1コール）、街灯6＋入口漏れ光1の路面光だまり（`InstancedMesh` 1コール）、ドリンク冷蔵庫前の淡いシアン冷気光幕を配置。夜間モード時は不透明度を自動強化。
  - **3. 色調補正（Color Grade）＆接地AO引き締め（`konbini3d.css` + `index.js` + `pbr-textures.js`）**:
    - `.k3-canvas` に `contrast(1.04) saturate(1.08)`、周辺減光ビネット `.k3-grade` を追加。夕暮れの環境色・フォグを `#1b2338` に引き締め、`contactShadowTex` の芯を濃くして接地感を強化。
  - `sw-assets.js` を `version: 'v11'` / `gameVersion: '2.6.0'` に更新し内部 `?v=11` を反映。
- **なぜ**:
  - ユーザーと整理した3D品質向上項目のうち、スマホWebGLで軽く体感差が大きい①環境マップ反射 ②偽ボリューメトリック光 ③色調＆接地AOの3点を導入するため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js konbini-3d/sw-assets.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**17/17 通過**（127.1ms）。
  - ヘッドレス Chrome CDP 実画面確認（3視点目視、`ERRS: []`）：
    - `shot_v260_interior.png`：`calls: 319`, `triangles: 45,450`, `hasEnv: true`（テラゾ床・ハンマー金具のツヤ、クーラー光幕、締まった色調を確認）。
    - `shot_v260_exterior.png`：`calls: 497`, `triangles: 97,532`（軒下5灯の柔らかい光柱コーン、入口漏れ光、セダンボディの環境反射を確認）。
    - `shot_v260_street.png`：`calls: 79`, `triangles: 4,394`（街灯ビームの柔らかい落ち方とネオン街並みを確認）。
- **残したこと**:
  - iPhone Safari 実機でのフレームレート確認（特に外観全景 `calls: 497` 時の滑らかさ）。
- **つまずいた点**:
  - なし。

## 2026-12-27 — v2.5.1 右画面タップ誤パンチを廃止＆商品タップスキャン判定を拡大
- **やったこと**:
  - `js/index.js`: `lookPointerId` のクイックタップ時に `pickCounterItem()` が外れた場合の `this.triggerPunch()` フォールバックを削除。画面タップは商品スキャン専用にし、殴打は右下の `🔨 殴る！` ボタン（押しっぱなし連打＋ドラッグ視点追従）および PC `Space` キー専用に分離。
  - `js/scene-controller.js`: カウンター商品の `hitMesh` 半径を `0.175m` → `0.24m` へ拡大し、`pickCounterItem()` に `Raycaster` がわずかに外れても最寄りの画面上商品（`54px` 以内）を拾うフォールバックを追加。
  - `sw-assets.js`（`v10` / `2.5.1`）および `index.js`（`scene-controller.js?v=10`, 表示版 `v2.5.1`）を更新。
- **なぜ**:
  - ユーザーからの「殴るボタン以外に画面の真ん中右寄りをタップすると殴ってしまい、レジの商品をタップしようとしたら客を殴ってしまう」という操作誤爆を完全に解消するため。
- **検証結果**:
  - `node --check konbini-3d/js/index.js konbini-3d/js/scene-controller.js konbini-3d/sw-assets.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**17/17 通過**。
  - ヘッドレス Chrome CDP 実操作検証：レジ待ち客の目の前で右中央の空きスペースをタップしても殴打が発生せず（`rating: 100`, 客は `waiting` 継続）、商品付近の少しずれた位置をタップしても確実にスキャンでき、`#k3-punch-btn` 押下時のみ殴れることを確認（`ERRS: []`）。
- **残したこと**:
  - なし。
- **つまずいた点**:
  - なし。

## 2026-12-27 — v2.5.0 ハンマー上下修正・10日帰宅カットシーン・非番見学モード（オート店員VS迷惑客）
- **やったこと**:
  - **一人称＆店員ハンマーを正位置へ修正（`scene-controller.js` + `character-rig.js`）**:
    - 従来の赤い円筒バット状表示を、下の黒グリップを拳で握り・木柄が上へ伸び・上端に赤×金の円筒打撃ヘッドが付いた**正位置ヘビーハンマー**へ刷新。振り上げ→前下方へ叩き下ろすモーションに変更。
  - **10連勤ごとに車で帰宅（`engine.js` + `exterior-scenery.js` + `store-builder.js` + `scene-controller.js` + `index.js` + `car_commute.wav`）**:
    - `currentDay` を `localStorage` に永続化。10の倍数の日（`COMMUTE_DAY_INTERVAL = 10`）を終えると `commute_home` カットシーンへ遷移し、エンジン始動＆加速音（`car_commute.wav`・Lumina SFX 試聴済み）とともに白いセダンが駐車場から横断歩道を抜けて夕暮れの都会道路へ走り去る。`スキップ` ボタン付き。完了後に `👀 休日のコンビニを見学する` / `🚗 次のシフトへ` を表示。
  - **非番の見学モード＆オート店員AI（`engine.js` + `character-rig.js` + `index.js` + `konbini3d.css`）**:
    - タイトルの `👀 非番で見学（オート店員）` または10日目帰宅後から入店可能。
    - 緑ベスト＆キャップ＋正位置ハンマー装備の `aiClerk` が、レジブースの出入口・自動ドアのウェイポイントを経由して**店内も店外の迷惑客も自動で追いかけてハンマー撃退**し、合間にカウンター商品のスキャンやゴミ片付けも実行。プレイヤーは自由に歩き回りつつ `📸 店員を見る` / `🏢 出勤する` で操作可能。
  - **`sw-assets.js`（`v9` / `2.5.0`）・`CREDITS.md`（21 WAV・車エンジンCC0クレジット追記）・`tests/engine.test.mjs`（17件へ拡充）** を更新。
- **なぜ**:
  - ユーザーからの「ハンマーの持ち方が上下逆」「10日経過すると一度車で帰宅し、バイトじゃない日はコンビニでオート店員と迷惑客の対戦を見学したい」という要望に応えるため。
- **検証結果**:
  - 試聴確認（`read_file`）：`car-commute.wav`（始動〜加速）を確認。
  - `node --check konbini-3d/js/*.js konbini-3d/sw-assets.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**17/17 通過**（111.9ms。10日目帰宅・スキップ・オート店員による店内＆店外迷惑客撃退を含む）。
  - ヘッドレス Chrome CDP 検証：
    - `AUDIO`: **21/21 WAV デコード成功**（`ctxState: "running"`, `ERRS: []`）。
    - `shot_hammer_upright.png`：正位置赤×金ハンマーを確認。
    - `shot_commute_car.png`：夕暮れ街並みへ走る白セダンを確認。
    - `shot_spectate_brawl.png`：緑ベスト店員が正位置ハンマーでヤンキー迷惑客と対戦する構図を確認。
- **残したこと**:
  - なし（実機でのカットシーンカメラ距離・見学時の移動速度などはいつでも微調整可能）。
- **つまずいた点**:
  - なし。

## 2026-12-27 — v2.4.1 殴打音に「グキッ！」（`punch_guki.wav`）を追加
- **やったこと**:
  - Lumina SFX で乾いた近接関節・骨クラック系の2候補（Take A / Take B）をレンダリングして試聴比較し、厚みと歯切れのある **Take A** を採用。
  - `konbini-3d/assets/sfx/punch_guki.wav`（`0.360s`, `15,902 B`, 22.05kHz 16-bit mono）として最適化（全 **20 WAV / 434.7 KB**）。
  - `js/sfx.js`: `SFX_IDS` に `punch_guki` を追加し、`playPunchHit(fallStyle)` を4種ローテーション化（`crumple` / `flop_side` / `spin_drop` の脱力ダウン時は特に `punch_guki` の重みを高めた）。
  - `js/index.js`（`sfx.js?v=8`, 表示版 `v2.4.1`）、`sw-assets.js`（`version: 'v8'`, `gameVersion: '2.4.1'`）、`assets/CREDITS.md`（CC0録音クレジット1件追記）を更新。
- **なぜ**:
  - ユーザーからの「ヒカキンの動画でよく出てくるグキッみたいな効果音も殴った時の音に入れて」という要望に応えるため。
- **検証結果**:
  - 試聴確認（`read_file`）：Take A が最も鮮明な **`グキィッ！`** 感であることを確認。
  - `node --check konbini-3d/js/sfx.js konbini-3d/js/index.js konbini-3d/sw-assets.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**15/15 通過**（104.3ms）。
  - ヘッドレス Chrome CDP Web Audio 検証：`total: 20, decoded: 20, ctxState: "running"`, `ERRS: []`。
- **残したこと**:
  - なし（スマホ実機での `punch_guki` 出現頻度・音量好みがあれば調整可能）。
- **つまずいた点**:
  - なし。

## 2026-12-27 — v2.4.0 「ドサァッ！」落下音強化・店外迷惑客7種・天井＆壁ぶち抜き乱入2種を追加
- **やったこと**:
  - **重量落下音＆新規効果音（Lumina SFX / 試聴選定済み）**:
    - `ragdoll_thud.wav` を重厚な衣擦れ付き **`ドサァァッ！！`** へ差し替え。
    - `ragdoll_crash.wav`（豪快ぶっ飛び着地の `ドゴォ・ドサッ！`）、`breach_crash.wav`（天井・壁ぶち抜きの `ドガァン・ガラガラ！`）、`firework_pop.wav`（花火破裂）、`car_alarm.wav`（車蹴りバンパー音＋クラクション）、`street_noise.wav`（爆音重低音）を追加（計 **19 WAV / 約419 KB**）。
    - `engine.js`: `launched` は**初回床バウンド時**、`spin_drop` は**うつ伏せ接触（`t >= 0.60s`）**、`crumple` は `0.25s`、`fall_back`/`flop_side` は `0.28s` に `ragdollThud` を正確同期。
  - **天井＆壁ぶち抜き乱入（`engine.js` + `pbr-textures.js` + `character-rig.js` + `scene-controller.js`）**:
    - `ceiling_crasher`（黄色ヘルメット）：天井をぶち抜いて自由落下着地し、破孔デカール＋垂れ天井ボード4枚＋石膏瓦礫＋粉塵を生成。
    - `wall_breacher`（赤ハチマキ・厚い胸板）：左壁をぶち抜いてショルダータックル突進し、壁破孔デカール＋散乱ブロック瓦礫＋粉塵を生成。
  - **店外の迷惑客7種（`store-layout.js` + `engine.js` + `character-rig.js` + `scene-controller.js`）**:
    - `fireworks`（駐車場で花火・打ち上げ星バースト）, `drunk`（赤ら顔＋酒瓶でふらつき絶叫・音波リング）, `boombox`（ラジカセ担ぎ・シアン音波リング）, `litterer`（ゴミ箱横でポイ捨て・屋外ゴミ発生）, `squatter`（入口横でヤンキー座り）, `car_kicker`（駐車セダンへ蹴り・オレンジ点滅＆アラーム）, `jaywalker`（横断歩道で自撮り棒ダンス）。
    - 店内と店外が交互寄りに出現するスポーンバランスへ調整し、屋外客は `外 <icon> <label>` マーカー＆ `【店外】` 通知で案内。
  - **`sw-assets.js`（`v7` / `2.4.0`）・`CREDITS.md`（CC0クレジット12件追記）・`tests/engine.test.mjs`（15件へ拡充）** を更新。
- **なぜ**:
  - ユーザーからの「倒れた時にドサァって音をつけて欲しい」「店の外側にも花火・酔っ払い・騒音など迷惑客をたくさん出して欲しい」「天井・壁をぶち抜いて入ってくる迷惑客も追加して欲しい」という3要望をまとめて実現するため。
- **検証結果**:
  - 試聴確認（`read_file`）：`ragdoll_thud` / `ragdoll_crash` / `breach_crash` / `firework_pop` / `car_alarm` / `street_noise` 全6本を実聴確認。
  - `node --check konbini-3d/js/*.js konbini-3d/sw-assets.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**15/15 通過**（103.7ms。全14種迷惑客・ぶち抜き穴＆`breachCrash`・`launched`/`spin_drop` 落下音タイミング・屋外イベント＆ゴミ生成を含む）。
  - ヘッドレス Chrome CDP 検証：
    - `AUDIO`: **19/19 WAV デコード成功**（`ctxState: "running"`, `ERRS: []`）。
    - `shot_breachers.png`：天井破孔＋ヘルメット男＋左壁破孔＋瓦礫・粉塵を確認（`calls: 398`）。
    - `shot_outdoor_chaos.png`：ヤンキー座り・ラジカセ＋シアン音波リング・花火破裂・車蹴り・横断歩道ダンス・泥酔赤ら顔を確認（`calls: 334`）。
- **残したこと**:
  - iPhone Safari 実機での音量バランス（ぶち抜き音・花火・落下音）とフレームレート確認。
- **つまずいた点**:
  - 初回 `shot_outdoor_chaos.png` でラジカセのスピーカー面が肘曲げ角で下向きになっていた → `bb.rotation.x = 1.15` で正面発光スピーカーがプレイヤー側へ向くよう修正。

## 2026-12-27 — v2.3.0 実録フォーリー殴打音＆レジ会計「ガチャン・チーン！」ベルへ刷新
- **やったこと**:
  - **Lumina SFX で全14種の効果音をオフライン制作＆試聴選定**:
    - 殴打ヒット3種：`punch_bogo`（重厚なボゴォッ！）、`punch_baki`（硬質なバキッ！）、`punch_bashi`（鋭いバシィッ！）。倒れ方に応じて重み付けし連続同一音を回避。
    - 空振り（`punch_whiff`）、誤殴り（`punch_wrong`）、床への脱力落下（`ragdoll_thud` ドサッ！）、POSスキャン（`scan_beep`）、商品置き（`place_item`）、入店チャイム（`door_chime`）、片付け（`clean_mess`）、迷惑客アラート（`nuisance_alert`）、シフト終了（`shift_clear`）、クビ時の重金属シャッター（`gameover`）。
    - **レジ会計 `checkout_chime.wav`**：Lumina 実録候補3案を試聴したところいずれも電子音・短鳴りで「チーン！」の余韻が不足していたため、CC0 実録の `coin-counter-till-close`（ドロワー音）＋`coin-counter-payout-settle`（小銭音）に、非整数次倍音を持つ**物理モデル真鍮ベル（`C7 = 2093Hz`＋うなり＋打撃クリック＋小部屋初期反射）**を合成したハイブリッド版を制作し、試聴確認済み。
  - **容量最適化**：全14ファイルを 22,050Hz / 16-bit PCM mono WAV・先頭無音トリム（3msマージン）・`-1.0 dBFS` ピーク正規化・末尾10msフェードアウトへ変換し、合計 **287.5 KB** に抑制（`konbini-3d/assets/sfx/*.wav`）。
  - **`js/sfx.js` 刷新**：オシレーター合成を全廃し、`fetch` 先読み＋`AudioContext.decodeAudioData` キャッシュ＋`DynamicsCompressorNode` 経由の低遅延 `AudioBuffer` プレーヤーへ差し替え。`getSfxDebugState()` も追加。
  - **`js/index.js` / `sw-assets.js` / `assets/CREDITS.md` 更新**：`sfx.js?v=6`、`playPunchHit(ev.fallStyle)`、表示版 `v2.3.0`、キャッシュ `version: 'v6'` / `gameVersion: '2.3.0'` に全14 WAVを登録、Freesound CC0-1.0 録音クレジット20件を追記。
- **なぜ**:
  - ユーザーからの「効果音が電子音なので、殴る音をボゴォ／バキッに、レジ会計終了をチーンのようにちゃんとした音にしてほしい」という要望に応えるため。
- **検証結果**:
  - 試聴確認（`read_file`）：`punch_bogo` / `punch_baki` / `punch_bashi` / `ragdoll_thud` / `scan_beep` / `checkout_chime`（ガチャン…チィィーン！＋小銭）の実音品質を確認。
  - `node --check konbini-3d/js/sfx.js konbini-3d/js/index.js konbini-3d/sw-assets.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**12/12 通過**（97.2ms。全14 WAVの `sw-assets.js` 実在確認を含む）。
  - ヘッドレス Chrome CDP Web Audio デコード検証：`total: 14, decoded: 14, ctxState: "running"`, 全効果音呼び出しエラー **`ERRS: []`**（WAV 404ゼロ。テストHTMLの `/favicon.ico` のみ）。
- **残したこと**:
  - iPhone Safari 実機での音量バランス（殴打・レジベル・スキャン音の相対音量）と初回タップ時のデコード体感確認。
- **つまずいた点**:
  - Lumina SFX `remix.mjs` はアンダースコアIDを拒否（ハイフン必須）→ 生成時のみハイフン化し変換時にゲーム側ファイル名へ出力して解消。
  - Lumina 既製のベル系プリセット3種は試聴すると「電子ピピッ」「カチッ」で現金レジ特有の伸びる真鍮ベルにならなかった → 実録ドロワー＆小銭に物理モデル真鍮ベルを重ねて解消。

## 2026-12-27 — v2.2.0 リアル人体リグ・5種ラグドールダウン・外出できる都会の街・カウンター商品タップスキャン
- **やったこと**:
  - **15関節リアル人体リグ（`js/character-rig.js` 新規）**: `CapsuleGeometry` / `SphereGeometry` / `CylinderGeometry` の共有キャッシュで軽量な人体骨格（骨盤・背骨・胸・首・頭・肩・肘・手・股関節・膝・靴）を構築。なだらかな肩ドーム、Vネック白シャツ＋ネクタイ（`salaryman`）、パーカーフード、膝丈スカート、立体ヘア（`short` / `parted` / `bob` / `ponytail` / `pompadour`）、256×256 表情テクスチャ（通常顔／KO気絶顔切替）、サングラスを実装。
  - **5種類のKO／脱力ラグドール演出（`engine.js` + `character-rig.js`）**: `crumple`（その場で膝からグニャッと脱力崩壊）、`fall_back`（仰向けバタン）、`flop_side`（横向きグニャリ転倒）、`spin_drop`（回転よろめき→うつ伏せ）、`launched`（定番の豪快放物線ぶっ飛び。2コンボ以上は発生率アップ）。接地型は `resolvePlayerCollision` で壁抜けを防ぎ、`ragdollThud` 音と長めの床残留（`2.8〜2.9秒`）＋フェード退場に対応。
  - **歩いて出られる都会の街並み（`store-layout.js` + `pbr-textures.js` + `exterior-scenery.js` + `engine.js`）**: プレイヤー接近で自動ドアが開き、駐車場・横断歩道・向かい歩道（`x: -15.2..15.2, z: 5.15..22.6`）へ外出可能に。`FRONT_WALL_COLLIDERS` と `EXTERIOR_COLLIDERS`（駐車セダン・自販機・ゴミ箱・ポール看板・生け垣・電柱・バス停）を追加。日本語縦型ネオン看板6基（壁面ボルト固定アーム付き）、1F路面店ショーウィンドウ＆オーニング、ガラス製バス停シェルター＋時刻表、歩行者用信号機、向かい側自販機、遠景高層タワー10棟（縦リピート窓＋点滅航空障害灯）、横断歩道ライトを配置。
  - **レジカウンター商品置き＆タップでスキャン（`store-builder.js` + `engine.js` + `scene-controller.js` + `index.js` + `sfx.js`）**: POS端末・コーヒーマシンを左へ寄せて中央スキャン天板（スキャンマット付き）を開放し、受け渡し隙間を設けた飛沫ガードに調整。通常客がレジに並ぶと `1〜3点` の3D商品（丸みのあるおにぎり・幕の内弁当・カップ麺・緑茶PET・サンドイッチ・ホットコーヒー）を配置し、`THREE.Raycaster`（`pickCounterItem`）での直接タップ（左/右どちらのクイックタップでも優先判定し誤パンチ防止）と `📟 スキャン (残N)` ボタン/`E`/`Enter` で順次スキャン完了する流れを実装。`playScanBeep` / `playPlaceItem` / `playRagdollThud` を追加。
  - `sw-assets.js` を `version: 'v5'` / `gameVersion: '2.2.0'` に更新し `js/character-rig.js` を追加、内部 `?v=5` を統一。`tests/engine.test.mjs` を12件へ拡充。
- **なぜ**:
  - ユーザーからの4要望（①人の形をもう少しリアルに ②倒れるパターンを増やし、グニャッと倒れるラグドールを追加 ③外に出てちょっとした都会の街を歩けるように ④客が商品をカウンターに置き、タップでスキャンする会計体験）をすべて統合するため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`: 全ファイルエラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`: **12/12 通過**（96.1ms。カウンター商品置き・直接スキャン・殴った時の商品片付け・5種ラグドール挙動と `ragdollThud`・自動ドア外出と駐車車両/壁衝突を含む）。
  - ヘッドレス Chrome CDP 実画面検証（5視点すべて目視確認）:
    - `shot1_counter_items`: `calls: 312`, `triangles: 44,872`, `picked: 2 === expected: 2`（おにぎり・弁当・緑茶の3D造形とサラリーマンのスーツ襟・前髪・表情を確認）。
    - `shot2_ragdoll_poses`: `calls: 285`, `triangles: 44,720`（`crumple` と `fall_back` が床にかかと接地・影追従）。
    - `shot3_city_street`: `calls: 73`, `triangles: 3,720`（横断歩道と中央破線の重なり解消、壁固定ネオン看板、縦リピート高層ビル窓を確認）。
    - `shot4_exterior_konbini`: `calls: 381`, `triangles: 82,324`（GLTF読込済み道路側外観）。
    - `shot5_ragdoll_more`: `flop_side` / `spin_drop` の脱力倒れ姿勢を確認。
    - `ERRS: []`（コンソール/実行エラーゼロ）。
- **残したこと**:
  - iPhone Safari 実機でのフレームレート（特に GLTF 込の `calls: 312〜381`）と商品タップ感度の確認。
  - 深夜ホラーモード（`setLightingMode('night')` 活用）の怪異・停電イベント。
- **つまずいた点**:
  - 初回キャプチャで①人体の上胴体が樽状に角張る・前髪が帽子のつば風・`fall_back` のかかとがわずかに浮く ②横断歩道に中央破線が重なる・縦型ネオンが建物の隙間寄り・高層ビルの窓が縦伸び ③おにぎりが尖り過ぎる・弁当の彩りが単調、が見つかったためすべて修正して再キャプチャで確認した。

## 2026-12-27 — v2.1.0 スマホの「移動しながら殴る」操作性を抜本改善
- **やったこと**:
  - `engine.js`: `getPunchTarget()` を新設し、**迷惑客優先ロックオン**（間合い `3.35m` / `dot >= 0.14` または近距離 `1.75m`）と通常客の誤殴り抑止（`2.35m` / `dot >= 0.42` または `1.15m`）を実装。迷惑客を殴る際はソフトエイム補正（`yaw` 45% 吸着）＋`0.18m` の微踏み込み（`resolvePlayerCollision` 経由で壁抜け防止）を適用。
  - `index.js`: マルチタッチを独立ポインタID（`stickPointerId` / `lookPointerId` / `punchPointerId`）で分離し、以下3つの同時操作に対応。
    1. 左スティック移動中に **右画面クイックタップ**（`<=230ms` & 移動 `<=16px`）で即パンチ（`pointercancel` では誤発射しない）。
    2. `🥊 殴る！` ボタンを **押したままドラッグで視点追従＋押しっぱなし自動連打**。
    3. 左・右・ボタンの `e.preventDefault()` で iOS Safari のジェスチャー誤奪取を防止。
    - 迷惑客ロック中はボタンを `💥 殴れる！`（金発光）＋中央レティクルを金赤リング（`.target-lock`）へ切替。タイトル副文に操作ガイドを1行追記（プレイ中のHUD要素増加なし）。
  - `konbini3d.css`: `.k3-btn-punch` を `106×84px` / `touch-action: none` に拡大し、`.target-lock` 発光・パルス演出を追加。
  - `sw-assets.js` を `version: 'v4'` / `gameVersion: '2.1.0'` へ更新（CSS/engine `?v=4`）。
  - `tests/engine.test.mjs`: 迷惑客優先ロック・遠め間合い・移動しながら殴る際のエイム補正＆衝突安全テスト2件を追加。
- **なぜ**:
  - スマホの両手親指操作では「左で移動＋右で視点＋右で殴るボタン押し直し」が3操作競合し、移動しながらの殴りが難しかったため。
- **検証結果**:
  - `node --test konbini-3d/tests/*.test.mjs`: **9/9 通過**（93.1ms）。
  - `node --check`: `engine.js` / `index.js` / `sw-assets.js` エラーなし（`CHECK_EXIT=0`）。
  - ヘッドレス Chrome CDP マルチタッチ検証: `{"locked":true,"lockText":"💥 殴れる！","crossLocked":true,"stickActive":true,"hitAfterTap":true,"stickReleased":true}`, `ERRS: []`。
- **残したこと**:
  - iPhone Safari 実機でのクイックタップ誤爆感・吸着強さ（45%）の体感チューニング。
  - Phase 2: キャラクターリグ刷新。
- **つまずいた点**:
  - なし。

## 2026-12-27 — v2.0.0 Poly Haven＋MatSynth導入でアセット・風景・外観・店内美術を全面刷新（Phase 1）
- **やったこと**:
  - **Poly Haven（CC0 1.0）導入**:
    - ローカル保管アーカイブ（`asphalt_04`, `cracked_concrete`）＋公式API取得（`terrazzo_tiles`, `rectangular_facade_tiles_02`）を512×512 WebPへ変換し `assets/textures/polyhaven/` に同梱。
    - 軽量3Dモデル5種（`WetFloorSign_01`, `wall_clock`, `utility_box_01`, `security_light`, `trashbag`）を公式APIからMD5/サイズ検証付きで取得し、内包テクスチャを512px WebP化して `assets/models/polyhaven/` に同梱。`muscle-detective` の `sedan_cc0.glb` も再利用。出典は `assets/CREDITS.md` に記録。
    - `zombie-rogue/vendor/` の `GLTFLoader.js` / `BufferGeometryUtils.js` を `konbini-3d/vendor/` へ同梱（import先を `./three.module.min.js` に修正）。
  - **MatSynth（MPL-2.0）事前ベイクPBR導入**:
    - ローカルの MatSynth WGSL（`D:\制作試行\検証ログ\MetalTank_Matsynth_probe_20261227\{tools,solid}.wgsl`）を NVIDIA GPU の WebGPU でオフライン実行し、`ms_drywall`, `ms_oak`, `ms_quartz`, `ms_brushed_steel`, `ms_aluminium`, `ms_mill_steel`, `ms_concrete` の `albedo` / `normal` / `rough`（計21枚・512×512 WebP・合計 **49KB**）を事前ベイクして `assets/textures/matsynth/` へ同梱。
  - **外観・風景・店内刷新（`pbr-textures.js`, `exterior-scenery.js`, `store-builder.js`, `scene-controller.js`）**:
    - GLSL 夕暮れトワイライト空ドーム（半径96m・`camera.far = 180`、流れる雲・ピンポイント星・月）、2車線道路・白線・横断歩道・車止め・庇キャノピー（`1536×128` 正面専用発光看板）・軒下ダウンライト5灯・屋外自販機・3分別ゴミ箱・風揺れ `のぼり旗` 3本・大型ポール看板・電柱6本＋街灯＋電線・ガードレール・信号機・郊外ビル10棟（バッチ化で60→2ドローコール）・街路樹＆生け垣を実装。
    - 店内床（`terrazzo_tiles`）・壁/天井（`ms_drywall`）・レジ（`ms_oak`＋`ms_quartz`）・2段棚付きホットスナックケース・コーヒーマシン・ラベル付き `InstancedMesh` 商品（スナック箱・円筒カップ麺・パウチ菓子・ペットボトル・幕の内弁当）・暗い庫内のドリンク冷蔵庫・両面正向きポスター＆売場ヘッダー・ソフト接地シャドウ・`batGroup` で一体化した右下ローレディバットを構築。
    - `sw-assets.js` を `version: 'v3'` / `gameVersion: '2.0.0'` へ更新し全アセットを登録。`tests/engine.test.mjs` に `sw-assets.js` 実在確認＆`CREDITS.md` テストを追加。
- **なぜ**:
  - ユーザーからの「製作方針を確認して作り直してください。まずはアセット・風景・外観から。特に Poly Haven と MatSynth の使用」を受け、単色ブロック・白飛び・看板引き伸ばし・無地の外景を一新するため。
- **検証結果**:
  - `node --test konbini-3d/tests/*.test.mjs`: **7/7 通過**（103.0ms。既存6件＋`sw-assets.js`/`CREDITS.md` 実在検証）。
  - `node --check`: JS 11ファイルすべてエラーなし（`CHECK_EXIT=0`）。
  - ヘッドレス Chrome CDP 実画面比較（`844×390` 横4視点＋`390×844` 縦1視点）で全画面を目視確認:
    - 初回キャプチャで発見した反転文字（ホットスナック・棚端・窓ポスター）、バット部品分離、四角い星、看板の横伸び、ホットスナック浮き見え、`v2_side_lot.png` での空ドーム遠クリップ切り欠けをすべて修正し再キャプチャ確認済み。
    - 最終計測: `calls: 85`, `triangles: 10,314`, `geometries: 193`, `textures: 78`, `ERRS: []`。
- **残したこと**:
  - Phase 2: キャラクターリグ刷新（現在のブロック型顧客メッシュを滑らかな関節リグ・髪・衣服・モーションへ改善）。
  - iPhone Safari 実機でのフレームレート・初回ロード・夜間モード確認。
- **つまずいた点**:
  - 当初 `camera.far = 55` に対し空ドーム半径 `52` だったため屋外側面視点で空が丸くクリップされた → `camera.far = 180`＋空ドーム半径 `96` に拡大して解消。
  - 郊外ビル10棟をマルチマテリアル `BoxGeometry` で組んだ際にドローコールが増大 → バッチ化（`ext_ms_conc` + `ext_bldg_win`）で2ドローコールへ削減。

## 2026-12-26 — v1.0.1 レジ裏から出られない不具合の修正
- **やったこと**:
  - `store-layout.js`: `counter_main` を左壁寄り（`x: -5.75 .. -1.65`, `z: -3.20 .. -2.55`）に調整し、`counter_side` を `z: -3.35 .. -2.55` に短縮。奥壁（`z = -4.8`）との間に **`1.45m`** のスタッフ出入口を確保（プレイヤー直径 `0.84m` に対して十分な余白）。`SPOTS.playerStart` を `{ x: -3.1, z: -3.95, yaw: 0.32 }` に調整。
  - `store-builder.js`: 3Dメッシュ（`counterBody` / `counterStripe` / `counterTop` / `counterSide` / `counterSideTop`）を新しい当たり判定寸法に完全一致させた。
  - バージョン更新: `sw-assets.js`（`version: 'v2'`, `gameVersion: '1.0.1'`）、内部 `?v=2`（`store-builder.js` / `engine.js` / `scene-controller.js` / `index.js`）、タイトル表示版 `v1.0.1`。
  - `tests/engine.test.mjs`: `SPOTS.playerStart` から `movePlayer()` でレジ裏を右（`x > -1.0`）→売場側（`z > -2.0`）へ抜けられる回帰テストを追加。
- **なぜ**:
  - `v1.0.0` では `counter_side` の奥端（`z = -4.35`）と奥壁（`z = -4.8`）の隙間が `0.45m` しかなく、プレイヤーの当たり判定直径 `0.84m`（半径 `0.42m`）が通れずレジ内に閉じ込められていたため。
- **検証結果**:
  - `node --test konbini-3d/tests/*.test.mjs`: **6/6 通過**（85.5ms。追加したレジ脱出テストを含む）。
  - `node --check`: `konbini-3d/js/{store-layout,store-builder,engine,sfx,scene-controller,index}.js` および `konbini-3d/sw-assets.js` すべてエラーなし（`CHECK_EXIT=0`）。
- **残したこと**:
  - スマホ実機でのレジ出入り・操作感・3Dフレームレート確認。
  - 次期フェーズ: 夜のライティング（`setLightingMode('night')`）を使ったホラー客・怪異イベントモード追加。
- **つまずいた点**:
  - なし。

## 2026-12-26 — v1.0.0 新規作成（3Dコンビニ建築＆迷惑客アクション再現）
- **やったこと**:
  - `iron-journey/vendor/` から `three.module.min.js`（r170）を `konbini-3d/vendor/` へ同梱し、完全オフライン3D構成を構築。
  - `store-layout.js`（空間寸法・什器AABB・`resolvePlayerCollision`・AIスポット）と `store-builder.js`（タイル床・駐車場・3色看板・蛍光灯6本・スライド自動ドア・L字レジ・ホットスナックケース・コーヒーマシン・タバコ棚・ゴンドラ2列・開閉扉付き冷蔵庫・弁当ケース・マガジンラック・ATM/コピー機・`InstancedMesh` 140+商品）を実装。将来のホラーモード用に `setLightingMode('bright' | 'night')` を内蔵。
  - `engine.js`（90秒シフト、通常客レジ打ち、5種迷惑客＝冷蔵庫侵入／喫煙／落書き／棚荒らし／万引き、ヒットストップ・放物線ラグドール吹っ飛び・誤殴りペナルティ・片付け・評価S/A/B/C）と `sfx.js`（Web Audio 効果音）を作成。
  - `scene-controller.js`（表情テクスチャ付き3Dキャラ・小道具・手元バール風バット・ヒットスパーク・喫煙煙・落書き・散乱箱・3Dマーカー投影）、`konbini3d.css`、`index.js`、`sw-assets.js` を作成。
  - 共有ハブ（`common/js/games-registry.js` / `sw.js` / `common/js/app.js` / `index.html`、`SHELL_VERSION`: `v243` → `v244`）へ登録。
- **なぜ**:
  - 2D写真の奥行き破綻で仕切り直し、まず3Dでしっかりコンビニを建築してYouTubeで話題の『僕、アルバイトォォ！！』風の爽快アクションを再現し、その上に今後ホラー要素を乗せる土台を作るため。
- **検証結果**:
  - `node --test konbini-3d/tests/*.test.mjs`: **5/5 通過**（97.3ms。壁・什器当たり判定、通常客の自動ドア入店〜レジ会計、全5種迷惑客の行動・冷蔵庫開閉・放物線吹っ飛び、誤殴りペナルティ、ゴミ片付け、評価0ゲームオーバー、90秒クリア評価を検証）。
  - `node --check`: `konbini-3d/js/{store-layout,store-builder,engine,sfx,scene-controller,index}.js` / `konbini-3d/sw-assets.js` / `sw.js` / `common/js/games-registry.js` / `common/js/app.js` すべて **エラーなし**（`CHECK_EXIT=0`）。
- **残したこと**:
  - スマホ実機での3Dフレームレート・操作感・カメラ視野角の確認。
  - 次期フェーズ: 夜のライティング（`setLightingMode('night')`）を使ったホラー客・怪異イベントモード追加。
- **つまずいた点**:
  - なし。
