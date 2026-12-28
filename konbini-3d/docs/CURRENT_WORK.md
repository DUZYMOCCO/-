# 僕、アルバイトォォ！3D — 現在の状態（CURRENT_WORK）

## 製作方針（アセット・質感基準）
1. **Poly Haven（CC0 1.0）優先**: 屋外アスファルト・歩道コンクリート・店内テラゾ床・外壁タイル・店内外の小物3Dモデル（`WetFloorSign_01`, `wall_clock`, `utility_box_01`, `security_light`, `trashbag`）を公式配布物＋ローカル保管アーカイブから採用し、512px WebPへ最適化。出典・作者・ライセンスは `konbini-3d/assets/CREDITS.md` に記録。
2. **MatSynth（MPL-2.0）事前ベイクPBR**: 端末での実行時生成を避け、ローカルNVIDIA GPUのWebGPU（`solid.wgsl` / `tools.wgsl`）で `albedo` / `normal` / `rough` の512×512 WebPマップ7種（計21枚・**49KB**）を事前ベイクして導入。
3. **日本コンビニ固有表現＆実在街並みデータ（国土地理院 GSI）**: 看板（`ミニ撃ストップ 24H OPEN 美原小学校前`）、ソフトクリーム・ハロハロ・Xポテトの窓ポスター＆のぼり旗、校舎横連窓・体育館高窓・住宅2階建サイディング＆基礎AO・**`✚ 所沢美原総合病院` 看板＆8階建ファサード**・**10階建アースカラー大規模マンション（オハナ新所沢モデル）**・校門サイン・交差点標識を `pbr-textures.js` で描画。周辺1km×1kmは公式オープンデータ **国土地理院 最適化ベクトルタイル（`optimal_bvmap-v1`）＋5mメッシュ標高（`dem5a`）＋シームレス空中写真（`seamlessphoto` z=17）** をオフライン焼き付け（`assets/map/mihara_1km.json` 188.5 KB + `assets/map/mihara_ortho.webp` 220.7 KB）。さらに外周 **4km×4km（`±2,000m`）** の道路網・鉄道（`optimal_bvmap-v1` z=14）・標高（`dem` z=14）・空中写真（`seamlessphoto` z=15）を `assets/map/mihara_4km_roads.json`（180.6 KB）＋ `assets/map/mihara_ortho_4km.webp`（239.0 KB）としてオフライン同梱。
4. **軽量バッチ化＆接地・露出管理**: 静的パーツを `createGeoBatch` で結合、詳細1km（2,225棟・633本道路・歩道橋・並木ベルト・街灯・プール・西武新宿線）＋広域4km（外側道路6,054本・鉄道60区間・ビーコン）を `mihara-town.js` で合計 **30メッシュ**（全メッシュ `Uint16Array` 安全）に結合、商品は `InstancedMesh` 化、人体リグのジオメトリは `WeakMap` で共有キャッシュ、全什器・車両にソフト接地シャドウを配置、`toneMappingExposure = 1.04` で白飛びゼロを維持。

## 概要
**ミニストップ 所沢美原町店**（埼玉県所沢市美原町1-2912-1、`35.808318, 139.461231`）をモデルにした3Dコンビニ（`ミニ撃ストップ 24H 美原小学校前`）と、**国土地理院（GSI）自然郊外調色オルソ＆昼夜別外壁テクスチャ・統一有機的樹木2種（頂点カラー陰影）＆接地影・多層3D積雲タワー・屋上設備780基・全2,227構造物破壊（割れ傾倒・連鎖崩壊・部位別破片＆ガラス・焦げ跡・費用/CD/3D範囲プレビュー）＆復元＋広域4km×4km（`±2,000m`）道路網＋朝・昼・夕・夜の時間帯切替＋通行人96人（顔/襟/袖/手/靴/接地影）・一般車28台・西武新宿線6両電車2編成**を、**徒歩・🚗 車でドライブ・✈️ 空から見る（天翔風）** の3モードで自由に探索＆ぶっ壊せるアクションコメディ（**`v4.3.0`** / キャッシュ **`v21`**）。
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
- **所沢市美原町 1km×1km 実在街並み＆ミニストップ所沢美原町店モデル（v3.0.0 → v3.2.0 3層道路・歩道橋・総合病院・大規模マンション再現）**:
  - **オフライン焼き付け**: 国土地理院 `optimal_bvmap-v1` z=16（9タイル）＋ `dem5a` z=15（4タイル）→ `mihara_1km.json`（**188.5 KB**）、`seamlessphoto` z=17（36タイル・夕暮れ調色・2048×2048 WebP）→ `mihara_ortho.webp`（**220.7 KB**）。店舗敷地1棟＋2023年建替前の旧病院敷地6棟を除外し、10階建マンション（`idx=1591`）をバケット `6` に分離、`meta.hospitalLot` / `meta.overpass` を出力。
  - **リアル3層断面（`車道 → 植樹帯・並木 → 広い歩道`）**: 80×80 DEM 航空写真ドレープ地形（`gy - 0.06`）に対し、全道路セグメントを `maxSegLen = 10m` で細分割して舗装車道（`+0.006`, `polygonOffset`）・白線＆横断歩道（`+0.026`）・縁石付き緑の**植樹帯（幅 `1.55m`＋沿道街路樹を自動追従配置）**・**広いコンクリート歩道（幅 `2.60m`）** を構築。ローカル店舗駐車場 `roadPlane` を `25.6×10.6m` に絞り、青色の隙間シームを解消。
  - **弥生町歩道橋**: 航空写真から計測した4点（`A,B,C,D`）を結ぶ3スパン立体鋼製歩道橋（`y=+5.2m`、支柱＋コライダー、2段安全柵、歩道へ降りる3本の階段フライト、2ドローコール）。
  - **所沢美原総合病院（地上8階建）**: 実在区画（`x∈[266..314], z∈[-56..-8]`）にアイボリー＆セージPC板ファサードのメイン病棟・低層外来棟・屋上機械室・車寄せキャノピー・2面発光看板 **`✚ 所沢美原総合病院`**（`-X` ＆ `+Z`）を建築。
  - **隣の10階建大規模マンション（オハナ新所沢モデル）**: バケット `6`（`31.5m`）へアースカラータイル＋白い水平バルコニースラブ＋ガラス手すり＋暖かい室内灯の10階建ファサード、屋上パラペット飾り、1Fエントランスキャノピーを適用。
  - **所沢市立美原小学校（航空写真準拠）**: 実在位置の**体育館（バケット5・かまぼこアーチ屋根＋上部高窓バンド）**、**25mプール水面**、実在の**並木ベルト**、正門プレート＆`美原小学校前`交差点標識。
  - **ミニストップ所沢美原町店モデル & 360度歩行**: ロイヤルブルー・イエロー・オレンジ看板＆ポスター、`±480m`・24m空間グリッド衝突判定（`2,230` コライダー）、見学モード遠距離マーカー非表示。
- **景観＆通行人リマスター（`v4.1.0` → `v4.2.0` — muse 景観レポート全面対応）**:
  - **脱・雪原／水色まだらの自然オルソ＋昼 IBL 遮断**: `bake_mihara_1km.py --only-ortho` で霞・青影を抑制した暖色郊外オルソを再焼き付け（`mihara_ortho.webp` 326.5 KB / `mihara_ortho_4km.webp` 363.4 KB）。`morning`/`noon` は `orthoEmissiveInt: 0.0`＋`envMapIntensity: 0.10`、4km 外周道路も昼は灰色アスファルト `#7a7e84` へ切替。
  - **通行人96人・店内人物の軽量兄弟版（`town-life.js`）**: 従来の箱型 44 人から **96 人**（美原小学校前通り 56 人＋他幹線 40 人）へ増員。`CanvasTexture` 顔（目・眉・頬・鼻・口）＆ジャケット（Vネック襟・ラペル・ボタン・裾陰影）・後傾ヘア・`CapsuleGeometry` 胴体/袖/ズボン・肌色の球状ハンド・靴・放射状接地影の 12 `InstancedMesh` 構成。
  - **多層3D積雲タワー＆樹木2種＋頂点カラー陰影**: 雲海を 11 塊多層積雲（`sy=54..88`, `vertexColors`）へ、街路樹 258 本＆店舗 4 本をケヤキ型（155+2）＆縦長カシ/イチョウ型（103+2）の 2 種・6 色パレット・上下陰影付きへ刷新。
  - **屋上設備780基＆夜街灯光だまり強化**: フラット屋根 `h >= 7.0m` に面積別 1〜3 基のペントハウス＋空調＋受水槽（計 **780 基**・1 ドローコール・崩壊復元連動）を配置し、街灯下の暖色路面光だまりを拡大・強調（`mihara_ave_pools`: `11.5×11.5`, `opacity: 0.62*lampScale` / 店舗 `poolMat`: `8.8×8.8`, `opacity: 0.66*ls`）。
- **街の破壊アーキテクチャ・割れ傾倒＆連鎖崩壊＆バランス調整（`destruction-engine.js`, `engine.js`, `v4.0.0` → `v4.3.0`）**:
  - **割れ・傾倒＆1段階連鎖崩壊＆部位別破片**: 崩壊時に 2〜4 塊の大型壁/屋根セクション（`destruct_falling_slabs`）が爆心から離れる方向へ傾倒し、隣棟接触で時間差連鎖崩壊（`chainDepth <= 1`）、着地で中小スラブ・細長い鉄骨ビーム・コンクリート塊・横拡散粉塵へ二次砕け散り。窓ガラス片（`destruct_glass_shards`）と焦げ・瓦礫斑点跡（`destruct_scorch_marks`）で更地感を解消。
  - **費用・クールダウン・3D着弾範囲プレビュー**: `BLAST_SPECS`（徒歩 `¥300 / 2.5s / 14m`、車 `¥500 / 3.2s / 17m`、空 `¥1,200 / 4.5s / 24m`）、`RESTORE_COOLDOWN = 2.0s`、見学初期資金 `¥5,000`（復元時 `¥2,000` 未満なら `¥3,000` 補充）。地面の 3D 範囲リング（棟あり赤橙／0棟シアン）とボタン上棟数表示（例 `☄️ メテオ ¥1200 (2棟)`）に対応。
  - **ハンマー照準・カウント分離・版単一化**: シフト中の射程内ターゲット足元 3D リング（迷惑客赤／普通客アンバー）＋十字レティクル色分け。見学中は左上カウントを `🏚️${destroyedBuildings}` に完全分離（復元で確実に `🏚️0`）、遠距離見学中のオート店員撃退通知も抑止。`GAME_VERSION = '4.3.0'` を `sw-assets.js` と自動テストで同期。
  - **BOB 物理＆積み上げ高さ場**: `computeBobHalfY()`（Three.js `Matrix4` 誤差 `2.22e-16`）で最大900個の MatSynth コンクリート破片が `pileGrid`（`2.5m` セル＋勾配カスケード）へ積み上がる。二次爆風で再飛散。
- **朝・昼・夕・夜の時間帯切替・3D雲海・街並み全面 MatSynth PBR（v3.5.0）**:
  - **4時間帯切替**: 右上 `🌅`/`☀️`/`🌇`/`🌙` ボタン（PCキー: `T`）で空・太陽ディスク・星・月・PMREM環境マップ（`envCache`）・フォグ濃度・窓明かり・街灯・オルソ色調を一括切替。
  - **3D立体雲海（`sky_clouds_main`）**: `InstancedMesh` **1コール**で68雲塊（7パフ積雲・`y=188..240m`）を漂流配置。飛行上限を `420m` に拡張し、雲の上を飛行可能。
  - **街並み PBR 全面適用**: 道路・歩道（Poly Haven `asphalt` / `concrete` 法線＆粗さ）、歩道橋（MatSynth `ms_mill_steel` / `ms_concrete`）、全建物外壁・屋根（`ms_concrete` / `ms_brushed_steel` 法線＆粗さ）をゼロ追加ダウンロードで接続。
- **「生きた街」通行人・一般車・西武新宿線（`town-life.js`、v3.4.0）**:
  - **17個の `InstancedMesh`** で低ドローコール描画：歩道通行人 **44人**（腕脚スイング＋コンタクトシャドウ・美原小学校前通り＆1km幹線4本）、日本式左側通行の一般車 **28台**（ヘッド／テールライト・プレイヤー運転時は減速／停止）、**西武新宿線 黄色い6両電車 2編成（12両）**（実在軌道上・新所沢駅／航空公園駅付近で減速）。
- **広域4km×4km 道路網・「🚗 車でドライブ」・「✈️ 空から見る」（v3.3.0）**:
  - **4km×4km 拡張（`±2,000m`）**: `mihara_4km_roads.json`（180.6 KB：外側道路6,054本・鉄道60区間・`41×41` DEM・6ランドマーク）＋ `mihara_ortho_4km.webp`（239.0 KB）を `mihara-town.js` が非同期読込し、9km地平線スカート＆主要駅・公園のシアンビーコンリングを描画。
  - **🚗 車でドライブ**: 白セダン（`sedan_cc0.glb`）の3人称チェイスカメラ（`far=1800`, `fog=0.0016`）、ブレーキランプ点灯、建物衝突時の減速、店頭・駐車場からの切替時は自動で美原小学校前通り `(0.0, 16.8)` へ配置。
  - **✈️ 空から見る（天翔風）**: 高度 `4..320m`、高度連動クルーズ速度（`20..105 m/s`）、動的 `far=3800` ＆フォグ緩和（`0.0032→0.00046`）、`⬆️ 上昇` / `⬇️ 下降` ボタン（PC: `Space`/`E`/`Shift`/`Q`）、`alt > 25m` で主要ランドマークピル（`ミニ撃ストップ` / `美原小学校` / `所沢美原総合病院` / `新所沢駅` / `航空公園駅` / `所沢航空記念公園`）を投影表示。
  - **動的スカイドーム**: 単位球＋`camera.far * 0.85` 追従で、徒歩・ドライブ・空飛行すべてで夕暮れ空と星空をクリップなし表示。`🏪 店へ` ワープ（PC: `R`）、切替（PC: `1`/`2`/`3`）。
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

## 計測値（v4.3.0 ヘッドレス Chrome CDP 実測）
- `v43_blast_preview.png`: `calls: 82`（赤橙 3D 範囲プレビューリング・十字照準・`☄️ メテオ ¥1200 (2棟)`）
- `v43_collapse_midair.png`: `calls: 78`（`fallingParts: 8`, `glassShards: 34`, `scorchMarks: 2`, 残高 `¥3800`, `cd=4.2s`）
- `v43_rubble_scorch_chain.png`: `calls: 74`（`fallingParts: 0` 着地砕け散り完了, `sleepingChunks: 84`, `maxPileHeight: 0.81m`, 焦げ跡＆薄い横拡散粉塵）
- `RESTORE`: `destroyedBuildings: 0`, `activeChunks: 0`, `sleepingChunks: 0`, `fallingParts: 0`, `glassShards: 0`, `scorchMarks: 0`
- `v43_hammer_lockon.png`: `calls: 389`（迷惑客ロックオン・赤×金クロスヘア・足元 3D 赤色リング `ringVisible: true`）
- `tests`: **27/27 pass**（232.9ms）, `ERRORS: []`

## 次にやること
1. **muse 再チェック＆お子さまとiPhone実機確認（優先度: 高）**: `v4.3.0` の破壊手応え・範囲プレビュー・費用＆CD・ハンマー照準を確認。
2. **上空俯瞰のドローコール削減（優先度: 中）**: 大規模マンション（`bk === 6`）の個別パラペット／キャノピーをバッチ化し、上空 `calls: 656` を大幅低減。
3. **破壊のさらなる拡張（優先度: 低）**: 店内棚・商品の近接破壊ギミック、街灯・電柱・街路樹の吹き飛ばし連携、地形変形。

## ファイル構成
- `konbini-3d/sw-assets.js` — Service Worker キャッシュ定義（`version: 'v21'`, `gameVersion: '4.3.0'`）
- `konbini-3d/js/destruction-engine.js` — BOB 瓦礫物理・高さ場スタッキング・衝撃波＆上空ビーム描画モジュール
- `konbini-3d/js/town-life.js` — 通行人・一般車・西武新宿線6両電車の `InstancedMesh` 管理＆ポリライン純粋関数
- `konbini-3d/assets/CREDITS.md` — 国土地理院（GSI 1km+4km）/ Poly Haven（CC0）/ MatSynth（MPL-2.0）/ `sedan_cc0.glb` / Lumina SFX 記録
- `konbini-3d/assets/map/mihara_1km.json` — 所沢市美原町 1km×1km 事前焼き付け地図データ（188.5 KB）
- `konbini-3d/assets/map/mihara_ortho.webp` — 夕暮れ調色・国土地理院シームレス空中写真 z=17（2048×2048 / 220.7 KB）
- `konbini-3d/assets/map/mihara_4km_roads.json` — 広域4km×4km 道路網・鉄道・標高・ランドマークデータ（180.6 KB）
- `konbini-3d/assets/map/mihara_ortho_4km.webp` — 夕暮れ調色・広域4kmシームレス空中写真 z=15（2048×2048 / 239.0 KB）
- `konbini-3d/scripts/bake_mihara_1km.py` — 国土地理院タイル＋航空写真焼き付けスクリプト（`--only-4km` 対応、PWAキャッシュ対象外）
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
