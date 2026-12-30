# Credits & Licenses — 所沢ドライブシミュレータ 3D (`tokorozawa-drive`)

## 下富の田園見本（v1.7.0、2026-12-30）

- 茶畝、農家、風車、稲、木立、水面はこのゲーム用の独自生成。樹冠、茶葉、苗と花、雲の4枚は `scripts/rural-textures.js` と `scripts/bake_rural.py` から `assets/textures/rural/` に出力。追加の外部素材は使用していない。地形と道路には既存の地図データを使い、畑や風車の配置は演出用に創作した。

## 第4段階：美原町1kmコア 5m実地形適応＆路面質感統一（v1.6.0、2026-12-30）

- **5m実地形コア常駐＆基礎・擁壁・スロープ適応（`js/core-terrain-5m.js`, `js/terrain-5m.js`, `js/mihara-town.js`）**: コア4セル（`-1_-1`, `-1_0`, `0_-1`, `0_0`）を先行ロード＆ピン留めし、`getUnifiedGroundY()` を1kmコア全域まで5m実寸 DEM5A（店舗 `r<=24m` 平坦固定、`24..36m` 滑らか接続）へ統合。全2,225棟に MatSynth `ms_concrete` のコンクリート基礎立ち上がり・斜面擁壁・急斜面安全柵（`ms_mill_steel`）・フラット屋根笠木を付与し、美原小学校の塀・病院テラス・セブン-イレブン／店舗の駐車場スロープを5m地形へ追従させた。
- **質感統合**: 1kmコア道路（`mihara_roads`）・店舗駐車場・セブン-イレブン駐車場を既存の MatSynth 派生 `ms_asphalt_race`（マットチャコール）へ統一し、駐車中セダン＆一般走行車28台（`js/town-life.js`）を既存の `sedan_cc0.glb` インスタンス描画＋`MeshPhysicalMaterial` クリアコート塗装＆アルミホイール仕様へ引き上げてヒーローカーとの質感差を解消。外部新規素材の追加なし。

## オハナ新所沢 7階 704号室（3LDK・バルコニー眺望、v1.4.0、2026-12-29）

- **BOB 1.3.3（独自造形・`scripts/bake_apartment_bob.py`）**: `assets/models/apartment_furniture_bob.glb`（169.3 KB、ソファ・ローテーブル・TV/ボード・ダイニング・チェア・ダブル/シングルベッド・デスク・冷蔵庫・レンジフード・浴槽・トイレ・洗濯機・エアコン室内/室外機・観葉植物の計20メッシュ）。
- **MatSynth PBR 共用**: 既存の `ms_oak`（フローリング・建具・家具）、`ms_drywall`（壁紙・天井）、`ms_quartz`（キッチン・洗面天板）、`ms_concrete`（バルコニー・玄関土間）、`ms_aluminium`（サッシ・ガラス手すり枠）、`ms_brushed_steel`（冷蔵庫・レンジフード・水回り）を使用。琉球畳のみオリジナル CanvasTexture。
- **創作・推定**: 7階中央の「田の字型3LDK」間取りおよび室内内装・家具配置はゲーム用の一般的な創作モデルであり、実在住戸の図面・専有部ではありません。

## BOB 1.3.3 ヒーローカー・沿道レースプロップ・MatSynth派生テクスチャ（v1.3.0、2026-12-29）

- **BOB 1.3.3（独自造形・`scripts/bake_hero_car.py` / `scripts/bake_scenery_assets.py`）**
  - `assets/models/hero_car_bob.glb`（124.8 KB）— レースゲーム品質のオリジナル JDM GT スポーツクーペ（ファストバックボディ・GTウイング・4本出しマフラー・ディフューザー・横一文字LEDテール・独立4輪＋5本ツインスポーク＋赤キャリパー）。
  - `assets/models/roadside_race_bob.glb`（33.0 KB）— 波形ビームガードレール（4m）・オレンジ反射デリネーター・カーブアームLED街灯・狭山丘陵の針葉樹（杉/ヒノキ）。
- **MatSynth 派生テクスチャ（MPL-2.0、512×512 シームレス WebP、`scripts/bake_scenery_assets.py`）**
  - `ms_terrain_meadow_albedo.webp` / `ms_terrain_meadow_normal.webp` — 既存 MatSynth テクスチャ（`ms_concrete` / `ms_oak` / `ms_drywall` / `ms_mill_steel`）のマルチスケール合成による草地・法面マイクロディテール。
  - `ms_asphalt_race_albedo.webp` / `ms_asphalt_race_normal.webp` / `ms_asphalt_race_rough.webp` — 骨材粒・走行轍・粗さムラを持つ峠舗装アスファルト。

## 5m実地形ストリーミング（v1.0.0、2026-12-29）

- **出典：国土地理院 数値標高モデル（PNG標高タイル）**
  - `dem5a_png`（ズーム15、5m航空レーザー測量）を優先し、欠損域のみ `dem5b_png` / `dem5c_png`（ズーム15）、`dem_png`（ズーム14）で補完。2024年10月更新停止の旧テキスト形式標高タイルは未使用。
  - `scripts/bake_terrain_5m.py` により優先16セル（各 `1 km × 1 km`、`201×201` 共有頂点・Int16 LE cm相対標高 = `80,802 B`、`ORIGIN_H0 = 71.58 m`）をオフライン焼き付けし、`assets/map/terrain-5m/` に格納。隣接16組すべての境界段差は `0 cm`。
  - 利用規約：国土地理院コンテンツ利用規約（政府標準利用規約第2.0版 / CC BY 4.0 互換）。2026-12-29取得。

### 移管元（`konbini-3d`）の既存素材クレジット

## 本格3D線路・プロシージャルPBR電車（v4.13.0、2026-12-29）

- **手続生成PBRテクスチャ（`assets/textures/rail/*.webp`、計17枚・312.5 KB）**　`scripts/bake_train_pbr.py` により `numpy` / `PIL` / `scipy.ndimage` で独自生成した Poly Haven `arm` 準拠（`R=AO, G=Roughness, B=Metalness`）＋接線空間ノーマル＋夜間Emissiveマップ。砕石バラスト・PC枕木・Pandrol締結装置、西武2000系風イエロー＋ステンレス扉、西武30000系風ステンレス＋青緑帯、前面運転台、屋根防滑塗装をすべてオリジナル描画（公式ロゴ・写真素材不使用）。
- **路線・配置（`js/railways.js`）**　既存の国土地理院加工データ（`mihara_1km.json` / `arteries.json` / `city-roads/index.json` の鉄道中心線 `RailCL`、計約45 km）上に、1,067 mm狭軌複線（バラスト・PC枕木・高金属鋼製レール4本・架線柱・架線）を敷設し、西武新宿線および外周主要路線へ6編成・32両を配置。

## 近場の暫定住宅・セブン-イレブン・差し替え規格（v4.12.0、2026-12-29）

- **近場の暫定住宅（`assets/map/placeholder-houses-near.json`）**　上記の国勢調査町丁・国土地理院加工データ `assets/map/plan/local.json`（`stage = 1`、半径1,050 m以内の224街区）から、`scripts/bake_placeholder_houses.py` で道路・鉄道・詳細1 kmコア外側に1,100棟を配置したゲーム用の仮データ（実在の個別住宅ではない）。外壁窓は既存アトラス、屋根は手続生成。
- **セブン-イレブン 所沢市民体育館前店（`js/seven-eleven.js`）**　既存 `assets/map/mihara_1km.json` の所沢美原総合病院西側の建物区画（`1639`, `1646`）を置換。看板・3色ストライプ・ポール看板・ポスター・のぼり・内装構成はゲーム用の手続描画であり、店舗ロゴ・写真素材は取り込んでいない。PBR材質（タイル・テラゾ・アスファルト・コンクリート・内装材）および駐車車両は下記の既存Poly Haven / MatSynth / CC0素材を共用。
- **差し替え規格（`js/landmark-spec.js`, `docs/LANDMARK_SPEC.md`）**　今後、暫定住宅やGSI区画を個別ランドマークへ安全に置換するための独自スキーマ。

## 所沢市全域の道路・標高データ（v4.11.0、2026-12-29）

- **道路・鉄道・注記**　出典は国土地理院。[最適化ベクトルタイル](https://github.com/gsi-cyberjapan/optimal_bvmap) の `optimal_bvmap-v1`、ズーム14の41タイルを `scripts/bake_city_roads.py` で加工。従来4 km四方（`±2,000m`）の外側（`X ∈ [-5800, 4100], Z ∈ [-7100, 7700]`）の `RdCL`（幅員別4等級）・`RailCL`・駅／ランドマーク注記 `Anno` を抽出・簡略化し、常駐幹線（5,112本・鉄道264区間）＋1 kmストリーミングセル（119セル）として `assets/map/city-roads/` に格納。2026-12-29取得。
- **標高**　出典は国土地理院。基盤地図情報 `dem` ズーム14の80タイルを200 m間隔（`52×76` 点）に加工し、4 km境界（`1,860〜2,000m`）で既存地形へ滑らかに補間接続。道幅・路面テクスチャ・周辺草地色はゲーム用。

## 所沢市の区画図（v4.10.0、2026-12-29）

- **町丁・字境界**　[『国勢調査町丁・字等別境界データセット』（CODH作成）](https://geoshape.ex.nii.ac.jp/ka/resource/11208.html) 「令和2年国勢調査町丁・字等別境界データ」（e-Stat）を加工 [doi:10.20676/00000450](https://doi.org/10.20676/00000450) ／ [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。[所沢市の2020年版TopoJSON](https://geoshape.ex.nii.ac.jp/ka/topojson/2020/11/r2ka11208.topojson) から町名・地域コード・境界のみを使用。同じコードの図形をまとめて165区域に整理し、地図をゲーム座標に変換、共有境界を簡略化し、表示用の町名位置を設定した。
- **道路・鉄道・水部**　出典は国土地理院。[最適化ベクトルタイル](https://github.com/gsi-cyberjapan/optimal_bvmap) の optimal_bvmap-v1、ズーム14の33タイルを加工。道路中心線 RdCL と鉄道中心線 RailCL の周囲を推定幅で除外し、水部 WA を控除した。4 km四方の道路と鉄道は下記の既存地理院データ加工物を使用し、ゲームの交差点補正に追従。地点名と地形は同じ既存資料に基づく。2026-12-29取得。
- **ゲーム用に推定・創作した部分**　街区の形と番号、幅員、建物の有無による分類、建築予定と広域計画の色分け、地面の線。街区には公園や緑地なども含む。実際の筆界・用途地域・建築計画を示す資料には使えない。対象は `assets/map/plan/`、区画図と地面表示、`docs/review/city/` の図面・集計表・確認画像。地理院資料の加工に関する既存の出典は下記を参照。

## 埼玉県立所沢北高等学校の外観（v4.9.0、2026-12-29）

- **地図の加工**　出典は国土地理院。下記の既存資料のうち `assets/map/mihara_1km.json` の校名注記、建物外周線、道路、標高と `assets/map/mihara_ortho.webp` の空中写真を使用し、校舎の並び、中庭と道路に対する向きをゲーム用に近似した。建物19件分の汎用描画を差し替えた。確認画像にも地理院資料の加工物を含む。
- **公開写真で目視**　学校公式の [所北アルバム](https://tokokita-h.spec.ed.jp/home/学校概要/所北アルバム) で正門、玄関前ロータリー、駐輪場、門脇のヤマモモと玄関横の糸杉を確認。[施設・設備](https://tokokita-h.spec.ed.jp/home/学校概要/施設設備) で生徒玄関の階段、赤茶色の壁にある白いひし形、校舎の横長窓、中庭、グラウンドの外観を参照した。両ページとも2026-12-29参照。写真・人物・校章データは取り込んでいない。
- **推定と創作**　棟ごとの階数・幅・色、校門と植栽の位置、樹形、照明、校名板、運動設備の配置はゲーム用。グラウンドは詳細地図の端で短縮し、ロータリーには独自の抽象オブジェを置いた。校内の部屋や実際の構造は再現していない。高木に既存BOBモデル、舗装と校庭に既存のベイク素材 `assets/avenue/grit.webp` を共用した。

## オハナ新所沢の外観と帰宅シーン（v4.8.0、2026-12-29）

- **地図の加工**　国土地理院の既存建物外周線を加工した `assets/map/mihara_1km.json` の2件（配列の1591と1586）を基に、3棟の大きさと向きをゲーム座標に合わせた。道路と標高は既存の地理院資料の加工物を使用。下記の地理院データの出典を参照。確認用画像・動画もゲーム内での再描画。
- **公開写真で目視**　[野村不動産 オハナ竣工フォトギャラリー](https://www.087sumai.com/gallery/) の Debut.09 オハナ 新所沢（2014年9月竣工）。淡い外壁、横に連なるバルコニー、階によって異なる手すり、妻壁の窓、庇、木目の天井、銘板と共用玄関を参考にした。
- **公開情報**　[東急リバブル オハナ新所沢](https://www.livable.co.jp/mansion/library/000000810446/) で地上10階、L字をなす3棟、主な開口の南・西向き、タイルの色調、待合ベンチを確認。両資料とも2026-12-29参照。写真、図面、ロゴデータは取り込んでいない。
- **推定と創作**　段状の4〜6階部分、10階部分、西向きの7階部分の境界や棟別の階数、階高、窓割り、共用玄関の位置と内装、車寄せ、駐車区画、樹種・植栽位置、照明、帰路と時間はゲーム用。現地測量は行っていない。個々の住戸や居住者は再現していない。
- **制作**　`js/home-plan.js` と `js/home-residence.js` で外観を組み立て、石・木目・銘板と照明を独自に描画した。高木は下記の既存BOBモデルを共用。実物の構造を模した破壊は行わず、ゲームの目的地として保持する。

## 美原町の道路と街路設備（v4.7.0、2026-12-29）

出典は国土地理院。既存の最適化ベクトルタイル（道路中心線 RdCL、建物外周線を含む建築物 BldA、注記 Anno）、標高、シームレス空中写真の工房内加工物を再加工した。原資料とリンクは下記の地理院データ欄に記載。今回の現地実測、街路写真による新たな目視確認はない。

| 区分 | 内容 |
| --- | --- |
| 既存資料の値 | assets/map/mihara_1km.json の道路中心線、建物外形、学校と町名の注記点、同 mihara_4km_roads.json の道路と標高。店を基準に回転・平行移動したゲーム座標。地図は真北を上として表示 |
| 加工 | 道路の重複短縮、外周で切れた中心線の接続、内外の標高補間、路面の分割、道路と重なる建物輪郭の切り戻し。中心線から選んだ2本の周回路はゲーム用。地図・動画・比較画像も同じ資料を加工 |
| 推定 | 幅員階級ごとのゲーム内代表幅2.8、4.6、7.8、15 m、歩道と路肩、標高間の勾配、案内板が示す方面。個別の測量値には相当しない |
| 創作 | 案内板、標識、カーブミラーの絵、反射ポール、横断歩道、停止線、路面文字、植栽、塀、鉢植えの意匠と配置。実際の道路規制や個人の住宅を示す用途には使わない |

- scripts/bake_clearance.py は Shapely 2.2.0 を作成時だけ使用。道路と重なる173件の建物について、差し替える輪郭だけを assets/avenue/clearance.json に記録。10件では道路を挟む部分を別メッシュとして扱う。Shapelyは端末に配布しない。
- scripts/bake_avenue.py の maps() で詳細域をまたぐ細街路を再抽出。3区画のデータを更新した。道路・路肩は既存の舗装、コンクリート、土の素材を利用。外部の都市サイトは利用者提供の比較レポートを設計の参考とし、コード・画像・モデルは取り込んでいない。

## 車両接触時のラグドール物理（v4.6.0）

[cannon-es 0.20.0](https://github.com/pmndrs/cannon-es) を [npm 配布物](https://registry.npmjs.org/cannon-es/-/cannon-es-0.20.0.tgz) から取得し、レジストリの SHA-512 と照合。ES モジュール dist/cannon-es.js を vendor/cannon-es-0.20.0.js として同梱。ライセンスは [MIT](../vendor/cannon-es-LICENSE.txt)。人体の寸法・関節設定・姿勢変換・復帰処理は工房側で作成。人体モデルと着地音にはゲーム既存の素材を使用。

## Poly Haven Assets (CC0 1.0 Public Domain)
License: https://polyhaven.com/license

### Textures (converted to 512×512 WebP, quality 82)
- **Asphalt 04** (`asphalt_04`): https://polyhaven.com/a/asphalt_04 — parking lot & road PBR (`diff`, `nor`, `arm`) [from local studio archive]
- **Cracked Concrete** (`cracked_concrete`): https://polyhaven.com/a/cracked_concrete — sidewalk & wheel stops PBR (`diff`, `nor`, `arm`) [from local studio archive]
- **Terrazzo Tiles** (`terrazzo_tiles`) by Amal Kumar: https://polyhaven.com/a/terrazzo_tiles — interior convenience store floor PBR (`diff`, `nor`, `arm`)
- **Rectangular Facade Tiles 02** (`rectangular_facade_tiles_02`) by Charlotte Baglioni: https://polyhaven.com/a/rectangular_facade_tiles_02 — exterior convenience store wall tile cladding PBR (`diff`, `nor`, `arm`)

### 3D Models (glTF 1K, embedded/referenced textures resized to 512px WebP)
- **Wet Floor Sign 01** (`WetFloorSign_01`) by Fran Calvente: https://polyhaven.com/a/WetFloorSign_01 (228 tris) — entrance interior caution sign
- **Wall Clock** (`wall_clock`) by PierreB3D: https://polyhaven.com/a/wall_clock (3,658 tris) — back wall clock
- **Utility Box 01** (`utility_box_01`) by James Ray Cock: https://polyhaven.com/a/utility_box_01 (4,404 tris) — exterior side electrical utility box
- **Security Light** (`security_light`) by Maximilian Schuster: https://polyhaven.com/a/security_light (4,668 tris) — exterior facade floodlights
- **Trashbag** (`trashbag`) by Benny Weimer: https://polyhaven.com/a/trashbag (4,482 tris) — exterior recycling station trash bag

## MatSynth Procedural PBR Textures (MPL-2.0)
Pre-baked offline at 512×512 WebP (`albedo`, `normal`, `rough`) from the local MatSynth WGSL shader (`solid.wgsl` / `tools.wgsl`, SPDX-License-Identifier: MPL-2.0):
- `ms_drywall` (`SOLID_DRYWALL`) — interior plaster walls & acoustic ceiling
- `ms_oak` (`SOLID_OAK`) — checkout counter wood-grain body
- `ms_quartz` (`SOLID_QUARTZ`) — checkout countertop
- `ms_brushed_steel` (`SOLID_BRUSHED_STEEL`) — bento chiller, coffee machine, hot-snack warmer trim
- `ms_aluminium` (`SOLID_ALUMINIUM`) — storefront glass mullions, door frames, canopy soffit
- `ms_mill_steel` (`SOLID_MILL_STEEL`) — backroom door, cooler interior, magazine rack frame, vending chassis
- `ms_concrete` (`SOLID_CONCRETE`) — utility poles & surrounding suburban buildings

## Other CC0 Models
- **`sedan_cc0.glb`**: CC0 parked sedan vehicle model reused from the studio's `muscle-detective/assets/models/vehicles/` archive.

## Map & Geospatial Open Data
- **出典：国土地理院（Geospatial Information Authority of Japan）**
  - 最適化ベクトルタイル（`optimal_bvmap-v1`, z=16）：詳細1km四方の建物外周（`BldA`）・道路中心線（`RdCL`）・鉄道（`RailCL`）・注記（`Anno`）
  - 基盤地図情報 数値標高モデル 5mメッシュ（`dem5a`, z=15）：詳細1km四方の地形標高グリッド
  - シームレス空中写真（`seamlessphoto`, z=17）：`assets/map/mihara_ortho.webp`（夕暮れ調色・オフライン同梱）
  - 広域4km×4km 道路網・鉄道（`optimal_bvmap-v1`, z=14）：`assets/map/mihara_4km_roads.json`（新所沢駅・航空公園駅・所沢航空記念公園・小手指駅・西武新宿線／池袋線）
  - 広域4km×4km 標高グリッド（`dem`, z=14）＆シームレス空中写真（`seamlessphoto`, z=15）：`assets/map/mihara_ortho_4km.webp`（夕暮れ調色・オフライン同梱）
  - 対象範囲：埼玉県所沢市美原町・並木（ミニストップ 所沢美原町店 `35.808318, 139.461231` 〜 所沢市立美原小学校周辺 約1km四方詳細＋周辺約4km四方広域道路網）
  - 焼き付けファイル：`assets/map/mihara_1km.json` / `assets/map/mihara_ortho.webp` / `assets/map/mihara_4km_roads.json` / `assets/map/mihara_ortho_4km.webp`（`scripts/bake_mihara_1km.py` により事前変換・オフライン同梱）
  - 利用規約：国土地理院コンテンツ利用規約（政府標準利用規約第2.0版 / CC BY 4.0 互換）

## Sound Effects (`assets/sfx/*.wav` — 21 mono 22.05 kHz WAV, ~544 KB total)
Rendered offline via **Lumina SFX** (`scripts/remix.mjs`; permitted for commercial project use without audio attribution; no competing library redistribution). `checkout_chime.wav` layers real cash-drawer and coin recordings with a physically modeled inharmonic cast-brass bell (`C7 = 2093 Hz` modal partials + small-room early reflections).

Underlying Freesound CC0-1.0 source recordings referenced by Lumina SFX:
- `Cabbage being chopped 2.wav` — MessyAcousticApocalypse666 (CC0-1.0) https://freesound.org/people/MessyAcousticApocalypse666/sounds/594781/
- `digging into mud.wav` — Stefan21100190 (CC0-1.0) https://freesound.org/people/Stefan21100190/sounds/593113/
- `Feet Landing On Ground` — elynch0901 (CC0-1.0) https://freesound.org/people/elynch0901/sounds/464489/
- `Foley_Clothes_Jacket_Whoosh_Sequence_Stereo.wav` — Nox_Sound (CC0-1.0) https://freesound.org/people/Nox_Sound/sounds/495390/
- `Rustling foliage.WAV` — DDT197 (CC0-1.0) https://freesound.org/people/DDT197/sounds/445788/
- `Wooden Object Snapping` — CheatinSloth (CC0-1.0) https://freesound.org/people/CheatinSloth/sounds/738787/
- `Long Wet Pepper Crunch with Rip.wav` — minituffy (CC0-1.0) https://freesound.org/people/minituffy/sounds/385965/
- `egg - crack 02.wav` — Anthousai (CC0-1.0) https://freesound.org/people/Anthousai/sounds/336612/
- `WhooshSFX_1.wav` — scotthopkins (CC0-1.0) https://freesound.org/people/scotthopkins/sounds/351724/
- `concrete_17a_boots_walk.wav` — sturmankin (CC0-1.0) https://freesound.org/people/sturmankin/sounds/272253/
- `Keyboard Typing 001.wav` — ristooooo1 (CC0-1.0) https://freesound.org/people/ristooooo1/sounds/539146/
- `Steel Drawer Open & Close` — The_Isot_is_Back (CC0-1.0) https://freesound.org/people/The_Isot_is_Back/sounds/643502/
- `OBJCoin_coins_drop_on_table_Olympus_LS-P4.wav` — DBS_Sounds (CC0-1.0) https://freesound.org/people/DBS_Sounds/sounds/613164/
- `mechanism.mp3` — Rhulk (CC0-1.0) https://freesound.org/people/Rhulk/sounds/245462/
- `Light Switch ON / OFF` — FillSoko (CC0-1.0) https://freesound.org/people/FillSoko/sounds/257958/
- `Microwave Beeps` — joe_anderson22 (CC0-1.0) https://freesound.org/people/joe_anderson22/sounds/389214/
- `Ceramic_Mug_Cup.wav` — Jamitch2 (CC0-1.0) https://freesound.org/people/Jamitch2/sounds/344704/
- `SWITCH BUTTON PRESSING.wav` — EricsSoundschmiede (CC0-1.0) https://freesound.org/people/EricsSoundschmiede/sounds/457411/
- `Page Flip` — qubodup (CC0-1.0) https://freesound.org/people/qubodup/sounds/442858/
- `Door Smash 1` — qubodup (CC0-1.0) https://freesound.org/people/qubodup/sounds/218890/
- `Leather` — Vendarro (CC0-1.0) https://freesound.org/people/Vendarro/sounds/399540/
- `Hiking Boot Footsteps on Wooden Planks` — Fission9 (CC0-1.0) https://freesound.org/people/Fission9/sounds/521589/
- `Big door creak.wav` — jemburyturner (CC0-1.0) https://freesound.org/people/jemburyturner/sounds/273466/
- `Footsteps_Mountain_Boots_Gravel_Mono.wav` — Nox_Sound (CC0-1.0) https://freesound.org/people/Nox_Sound/sounds/556002/
- `Jump_Landing_Wood_01.wav` — IPaddeh (CC0-1.0) https://freesound.org/people/IPaddeh/sounds/422857/
- `Firecracker Explosion` — unfa (CC0-1.0) https://freesound.org/people/unfa/sounds/609588/
- `Car Door Close 2` — AardsReal (CC0-1.0) https://freesound.org/people/AardsReal/sounds/842580/
- `Factory Warning Buzzer` — qubodup (CC0-1.0) https://freesound.org/people/qubodup/sounds/832414/
- `snd_box_smash.wav` — gristi (CC0-1.0) https://freesound.org/people/gristi/sounds/562189/
- `Concrete Breaks Several Denoised` — loganzsound (CC0-1.0) https://freesound.org/people/loganzsound/sounds/843339/
- `Footsteps on Sand.wav` — BrendanSound12 (CC0-1.0) https://freesound.org/people/BrendanSound12/sounds/445155/
- `Foley_Rocks_Stones_Impacts_Mono.wav` — Nox_Sound (CC0-1.0) https://freesound.org/people/Nox_Sound/sounds/567701/
- `Lettuce Ripping - Senn K6 SD 788T.WAV` — lunchmoney (CC0-1.0) https://freesound.org/people/lunchmoney/sounds/382042/
- `Car Starting and Accelerating` — jackthemurray (CC0-1.0) https://freesound.org/people/jackthemurray/sounds/433584/
- `Car Go Fast!` — Beetlemuse (CC0-1.0) https://freesound.org/people/Beetlemuse/sounds/678961/

## Three.js r188 (MIT)
three@0.188.0 from https://www.npmjs.com/package/three/v/0.188.0 . WebGL ES module bundled with esbuild 0.27.4 --bundle --minify --format=esm. GLTFLoader, SkeletonUtils and BufferGeometryUtils from the same examples/jsm distribution with local imports. See vendor/three-LICENSE.txt.

## 美原町の沿道追加分（v4.4.0 / 2026-12-28）

- 出典：国土地理院。上記の最適化ベクトルタイル、標高、シームレス空中写真を引き続き使用。工房の既存加工データを再加工した。1 km 内の重複道路を整理し、4 km の道路・鉄道・標高を「assets/avenue/arteries.json」と「cells/r*.json」に分割した。道路幅7.8 mは既存データ値。沿道の区画「cells/a0.json」〜「a5.json」は中心線を基準にした推定配置。樹種、本数、位置、樹形、剪定、生垣、草、歩道の細かな形、信号や柵は現地調査によるものではない。試験展示棟は架空。私的な標識や個人情報を追加していない。
- 樹木は本作独自のモデル。Windows BOB 1.3.3（https://github.com/Bndrwe/bob ）の tube / join / sheet / smooth と GLB 出力を使用。scripts/bake_avenue.py が同じ作業場所の一時ディレクトリに Pipe 入力、BOB 出力を作成し、根・幹・枝の木質部 wood、折り目のある樹冠 crown、簡略表示 mid / far を別ノードにした。葉の厚みを省き、両面描画用に UV、頂点色、法線を加工。最終モデルは spreading.glb / upright.glb。葉の小枝と葉脈のマスク spray.webp も本作で描画。風アニメーションなし。樹木名は形状の記述で、樹種の特定ではない。
- Poly Haven 公式 CC0 1.0（https://polyhaven.com/license ）の配布物を2026-12-28取得。Bark Willow 02（https://polyhaven.com/a/bark_willow_02 、bark_willow_02_diff_1k.jpg）を樹皮表現に使用。Gravelly Sand（https://polyhaven.com/a/gravelly_sand 、gravelly_sand_diff_1k.jpg）を土・砂利に使用。元スキャンの樹種や土壌は現地と同定していない。512 pxに縮小して明度と彩度を調整し、下記のベイクに使用した。道路と歩道、小物は既存の工房保管素材を継続使用。
- MatSynth の素材は v4.3.0（622224ff）に同梱された MPL-2.0 表記の既存ベイク ms_oak_albedo / ms_concrete_albedo / ms_concrete_rough を使用。元ツールの版番号は既存資料にない。材質の輝度・粗さの分布をオフラインで再合成し、bark / loam / grit / curb.webp に樹皮の色むら、土・砂利の粒、縁石の汚れを焼き付けた。全て512×512。新しい WGSL 実行や端末上での合成なし。上記 Python スクリプトで再生成可能。
- glass_fall.wav と panel_land.wav は本作のために scripts/bake_impacts.py で合成した22.05 kHz モノラルPCM。ガラスには減衰の速い高音の重なり、壁には低い衝撃音と減衰雑音を使用。外部録音や生成サービスは使用していない。
- 比較画像と動画は本作の WebGL 画面を収録。地図・写真は上記の国土地理院データを加工。「天翔」のコード・素材は使用していない。

## 所沢温泉 湯楽の里の外観（v1.11.0）

- [公式アクセス案内](https://www.yurakirari.com/tokorozawa/access/)で住所と下富交差点からの位置を、[Google マップ](https://www.google.com/maps/place/所沢温泉+湯楽の里/@35.82643,139.47048,185m/data=!3m1!1e3!4m6!3m5!1s0x6018dc4bbbd1d289:0xef1f0eb2133ed183!8m2!3d35.8263589!4d139.4702993!16s%2Fg%2F1tcw3mzt)の航空写真と施設の投稿写真で本館と駐車場の向き、長屋門を確認した。富岡中央通りの正面のストリートビューは表示できなかった。
- [玄関の外観](https://www.kamikiridokoro.co.jp/salons/img/salon/tokorozawa2.jpg)、[駐車場側の外壁](https://cdn-ak.f.st-hatena.com/images/fotolife/k/kenichirouk/20220314/20220314072016.jpg)、[入口の案内看板・竹林・庭石と玄関の写真](https://takashiapr22.com/onsen-3064-3064/amp)、[看板の近景](https://img.sauna-ikitai.com/sauna/1534_20200306_180852_QATh8YJFc0_large.jpg)を目視で参照。撮影時期により異なる意匠を組み合わせ、寸法、掲示物、看板の本数と位置、駐車枠、建物の裏側と植栽は推定した。施設公式のモデルではない。
- 建物、竹、庭石、瓦と「ゆ」の暖簾、木札、案内板はプログラムで作図。写真や地図の画像データをモデルや配布物に含めていない。地形と道路は上記の加工済み地図を使用。木材・舗装・コンクリート、樹木、低木と駐車車両には同梱の MatSynth、Poly Haven、田園用テクスチャ、sedan_cc0.glb を再使用した。レビュー画像は本作の WebGL 画面。

## Roadside convenience stores (v1.13.0)
- `js/roadside-shops.js` records the store locator for each placement. The Lawson location was cross-checked against its public map listing: https://map.yahoo.co.jp/v3/place/76_8Zzu4Avg .
- Outlines and ground are derived from GSI's vector building layer (optimal_bvmap-v1, BldA) and the game's existing GSI 5 m elevations. The two inside the detailed district reuse existing building outlines and IDs. The outer stores reclaim coincident fictional placeholders. See the GSI attribution above.
- Storefront artwork was redrawn for the game, not copied from photographs. Heights outside the detailed district, materials, glazing and display arrangements are approximations. These are roadside exteriors, not enterable stores. The existing detailed Seven-Eleven and starting store remain unchanged.
