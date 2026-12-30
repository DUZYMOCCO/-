# 所沢ドライブシミュレータ 3D — 現在地（`v1.12.1`）

## 沿道の風の演出（v1.12.9）
- 「現実的な描写よりも非現実的な美しさを」。美原町の住宅街では淡い花びら、下富などの茶畑では白い綿毛。美原小学校前ほか既存のお祭りの紙吹雪・杉林の見た目はそのまま。西武球場前で試作した落ち葉は撤去した。
- 決めた道路に沿って走行で入ったときだけ発生。追加演出は走行82秒以上の間隔をあける。同じ地区は走行260秒以内に再発させない。停車中・ワープ時には出さない。約2分は見せ場を置く目安で、経過時間だけでは発生しない。
- 追加演出は最大36点の1描画、画像追加なし。画面の手前では小さくし、数秒で消える。「視差効果を減らす」設定では追加演出を出さない。iPhone実機のFPSと発熱は未測定。

## 西武球場前・杉林と風の試作（v1.12.8）
- 美術方針は「現実的な描写よりも非現実的な美しさを」。道路・実地形・操作・お祭りの演出は維持。
- 西武球場前の半径320mのみ、杉の幹は3Dのまま、葉は枝の隙間を残した1枚のWebPを交差する3面で共有。斜面は数か所に絞って補植し、道路から33mの余白を取り、まとまった空きも残した。再ベイクは `python scripts/bake_stadium_cedar.py`。
- `?forest=wind` は杉林と落ち葉、通常版と `?forest=still` は杉林のみ、`?forest=old` は旧景観。落ち葉は走行中かつ木の近くで短く発生し、一度に22枚まで。動きを減らす設定では風の演出を出さない。
- PCでは杉林単独のフレーム時間中央値は同じ。風ありの走行では末尾のフレーム時間が長い回があったため、風は明示指定の試遊のみ。iPhoneのFPS・発熱は未計測。比較時は同じ端末・西武球場前スタート・同じ時刻で確認。

> **次セッション引き継ぎ資料**: 技術仕様・座標系・方針・落とし穴の全体像は [HANDOVER_SPEC.md](HANDOVER_SPEC.md)、ランドマーク差し替え規格は [LANDMARK_SPEC.md](LANDMARK_SPEC.md)、変更履歴は [WORK_REPORT.md](WORK_REPORT.md) を参照。

- **手元の版**　ゲーム `v1.12.1` / SW `game-tokorozawa-drive-v18` / ハブ `studio-shell-v245`。**半径5km圏の非進入建物（`mihara-town` 2,225棟・総合病院・外周暫定住宅1,100棟・湯楽の里15窓・下富＆全21拠点の農家）へ `facade-interior-mapping` を全面適用**。追加ドローコール 0 / 追加三角形 0 / 追加テクスチャ 0 で、昼の生活感（カーテン・畳/フローリング・本棚・黒板・陳列棚）と夜の明かりを実現。
- **疑似室内 A/B 比較（昼夜・PC Chromium）**　[昼の比較（通常窓 vs 疑似室内）](review/interior-mapping/01_day_flat_vs_depth.png) ・ [夜の比較（通常窓 vs 疑似室内）](review/interior-mapping/02_night_flat_vs_depth.png) ・ [夕方・美原通りの生きた街並み](review/interior-mapping/03_evening_living_street.png) ・ [5km圏・下富の農家の夜](review/interior-mapping/04_outer_5km_night.png) ・ [計測レポートJSON](review/interior-mapping/qa.json)（比較URL：`?windows=flat` で通常窓、`?windows=depth` または通常URLで疑似室内）。
- **植栽の干渉対策（v1.11.1）**　下富の農家の屋根、広域の支道、湯楽の里の建物と駐車車両を植栽配置から除外。沿道の広葉樹は葉だけ浮かないよう軽量の幹を追加。道路の植栽チェックは必要な道路セルの読込後、景観生成時に実行。田園の水田・反射や温泉の建物は維持。
- **新所沢駅南ガード**　美原町側からくぐる手前の路面埋没を修正。変更範囲はガード周辺の道路と地面のみ。
- **5km圏 5m実地形レポート**　[標高＆傾斜マップ（90セル）](review/terrain/elevation_slope.png) ・ [地形数値レポート](review/terrain/terrain_report.json)
- **広域景観ストリーミング（実5m地形適応済み）**　[5kmお祭り幹線（15m道路）](review/world-scenery/01_outer_festival_arterial.png) ・ [5km茶畑と水田（夕景・月夜）](review/world-scenery/02_outer_rural_valley.png) ・ [5km狭山雑木林と茶畝](review/world-scenery/03_outer_forest_hill.png) ・ [湯楽の里の実装前（地形のみ）](review/world-scenery/04_yuraku_reserved_untouched.png) ・ [下富見本（実5m地形で回帰OK）](review/world-scenery/05_shimotomi_regression.png)
- **第6段階：鉄道独立高度＆稼働踏切（6アンダーパス対応）**　[新所沢駅南ガード](review/stage6/01_underpass_shintokorozawa.png) ・ [国道463号ガード](review/stage6/02_underpass_kokukoen_r463.png) ・ [稼働踏切（夕景・月夜）](review/stage6/03_level_crossing_active.png) ・ [武蔵野線・東所沢高架橋](review/stage6/04_viaduct_musashino.png)
- **起動**　タイトル「美原町を走る」「下富の茶畑を走る」「所沢温泉 湯楽の里」「西武球場前の坂を走る」、走行メニュー `☰` 内の「🚆 ガード＆踏切」から新所沢ガード＆踏切へ直接移動可能。
- **保護区画**　`js/reserved-zones.js` の `0570-072` と既存バッファを維持。幹線のお祭り、田園・森林、沿道小物の自動生成を引き続き除外。温泉の外観はこの区画専用。
- **確認結果（PC Chromium）**　Node **141/141 合格**、美原通り A/B 走行（夜・同一シーン `calls: 497→497 / tris: 1,675,883→1,675,883`、`medianMs: 6.3→5.7ms`、`p95Ms: 7.3→7.2ms`、`>50ms: 0`、昼 `depth`：`p95Ms: 7.3ms / >50ms: 0`、ページエラー `[]`）、`scripts/route_qa.py cache` 合格（`game-tokorozawa-drive-v17`, `197` ファイル, 旧 `v16` パージ確認）。**iPhone実機は未測定**。

## 所沢温泉 湯楽の里（v1.11.0）

[走行画面](review/yura-drive-v1110.jpg) ・ [道路、俯瞰、玄関、長屋門、西棟、夜景の6枚](review/yura-views-v1110.jpg) ・ [参照資料と推定箇所](../assets/CREDITS.md)

1. タイトルの「♨️ 所沢温泉 湯楽の里」または走行メニューの「♨️ 湯楽の里」で駐車場へ移動。Windows では `湯楽の里を試す.cmd` で直接起動できる。終了時は起動したコンソールを閉じる。
2. 低速で玄関へ進み、メニューで徒歩に切り替える。右手の長屋門の中央を通って中庭へ進める。暖簾は外観の終端。館内、浴場、入浴機能は実装対象外。
3. `js/yura-site.js` が既存道路と敷地の座標、棟配置、駐車区画、当たり判定を共有。道路原点は (2035.3, 602.7)。`js/yura-house.js` が木組み・屋根・植木・門、`js/yura-art.js` が暖簾、看板、瓦、灯り、`js/yuranosato.js` が駐車場・植栽・車両と生成管理を担当する。
4. 中心から330m未満で生成、405m超で解放。駐車車両は190m未満で表示。標高セル `2_0` および西隣 `1_0`（28mブレンド境界）の着脱時は次の更新で作り直す。MatSynth と Poly Haven の共有テクスチャを区画の解放時に破棄しない。地形更新時は坂下側の門前と道路から入る車の接地を再確認する。
5. 優先確認は現地の道路側写真で案内板の位置と向きを詰めること、次にスマホ実機で繰り返し往復して負荷を測ること。自動配置を広げるときも `0570-072` は保護したままにする。

## 第7段階（半径5km圏パイロット・v1.10.0）

- `scripts/bake_terrain_5m.py` を拡張し、半径5km圏の全90セル（1km×1km、`201×201` Int16 LE）を国土地理院 PNG標高タイル（DEM5A優先・欠損34セルのみ DEM10B 補完）でベイク。境界シーム誤差 **`0 cm`**（隣接157組）、総容量 **`6.94 MB`**（SWはコア4セルのみプリキャッシュし、残り86セルはオンデマンド遅延キャッシュ）。
- 5m実地形監査で新発見した4か所の掘り割り（西所沢北・所沢駅西・下山口北・西所沢駅東）を `js/railway-grade.js` へ追加（アンダーパス橋梁計 **6基**）。
- 5m実地形基準でサイトを再分類・拡充（[world-scenery-sites.js](../js/world-scenery-sites.js)）：幹線お祭り **24か所**（うち5km圏20か所）、田園・森林 **21か所**（下富見本含む：`tea+paddy` 5か所・風車3基、`forest` 16か所）。
- 5m実地形とのランタイム調和：`js/roadside-scenery.js` が `isInsideSceneryZone()` で下富・全田園／森林・全お祭り・湯楽の里への誤配置をゼロ化。`js/rural-landscape.js` / `js/festival-block.js` / `js/world-scenery.js` が5mセル読込時に `roadLift`・水田床面クランプ・畔スカート深埋設で自動追従。`js/terrain-5m.js` は同時ロードを `3` 本へ引き上げ。
- `v1.9.1`（`59df2f46`）統合：`js/stream-scan.js` によるタイル走査抑制、静的建物バッチのフラスタムカリング、メニュー非表示時の爆破レイキャスト省略、HUD テキスト・マーカー差分更新をすべて維持したまま SW **`v12`**（`190` ファイル）へ更新。

## 広域お祭り幹線＆田園・森林展開（v1.9.0）

- `js/festival-block.js` を汎用化し、`createFestivalSharedAssets()` で1枚の看板アトラス・発光/影テクスチャを共有したまま任意の `8m`/`15m` 幹線道路へ展開する `createCorridorFestival()` を追加（美原小学校前の `MIHARA` 実装は完全互換維持）。
- `js/rural-landscape.js` を汎用化し、`createRuralSharedAssets()` と `buildCountryside()` を追加。風車任意化、水田なし（`forest` モード・反射RTゼロ）、実DEM上の水位安全フィルタに対応。
- `js/world-scenery-sites.js` に実在道路から検証抽出した幹線お祭り14か所・茶畑＆水田6か所・狭山雑木林6か所を収録（全拠点が湯楽の里 `0570-072`＋保護バッファ・鉄道・駅・コア街区から離隔確保）。
- `js/world-scenery.js` が田園／森林を**常時最大1箇所（`paddyMirror` RT 最大1枚）**・お祭り幹線を `245m` 生成 / `315m` 解放で管理。
- あわせて所沢市域DEMの最低標高（`-59.31m`）より高かった `mihara_horizon_skirt`（旧 `-28.0m`）を **`-66.0m`** へ下げ、所沢IC・東所沢低地帯の道路が埋まる潜在不具合を解消。

## 第6段階：鉄道・踏切・高架橋・地下道（v1.8.0）

- `js/railway-grade.js` が地表面DEMから軌道高度を分離。
  - **アンダーパス橋梁 2か所**: 新所沢駅南ガード `(-472.4, -167.9)`（`bridgeY: 1.84m`, 路面 `-3.20m`, 桁下クリアランス `3.79m`）、航空公園駅南・国道463号ガード `(-1455.1, 943.8)`（`bridgeY: -0.68m`, 路面 `-5.31m`, 桁下クリアランス `3.38m`）。鋼製プレートガーダー桁・黄黒斜め警戒帯・深埋設コンクリート橋台／ウィング擁壁を構築し、`mihara_outer_ortho_terrain` の粗い格子が掘り割りを塞がないよう調整。
  - **連続コンクリート高架橋 2区間**: JR武蔵野線・東所沢高架橋（`+6.2m`）、西武池袋線・西所沢幹線高架橋（`+5.8m`）。滑らかなコサインアプローチ＋防音壁＋交差道路クリアランス（`>=13m`）を確保した T型橋脚。
  - **稼働踏切 8か所**: 渡り板・黒黄警報柱・X型踏切標・交互点滅赤色警報灯・列車接近（`145m`）連動の電動遮断機（左側通行対応）。
- `js/railways.js` が5mセル読み込み完了・変更時に `refreshElevations()` で軌道・高架橋・橋台・踏切高さを自動追従。

## 下富の田園区間（v1.7.0 取り込み済み）

- 大字下富の広域計画 0570-007、0570-017 の間の313mだけを対象とする。茶畑3枚、水田5枚、回転風車1基、農家6棟、林、野花を追加。実在の道路形状を使い、作物と遠景は演出用に創作。装飾に当たり判定はない。
- `js/rural-site.js` は配置表と地面のサンプリング、`js/rural-landscape.js` は365m以内で生成し430m超で解放、`js/rural-art.js` と `js/rural-flora.js` は形状・植生、`js/rural-water.js` は水田5枚で共有する反射。樹冠など4枚は `scripts/bake_rural.py` で生成済み。
- 見本は幅5mのほぼ直線の道と浅い勾配用。新しい5mセルを入れるときは水位、畦と道路の離隔を再検証する。全市展開は未実施。隣接する区画では雲・山と水面反射の重複や進入時の引っかかりに注意。

## 第4段階の検証履歴（v1.6.0）

- **第4段階：美原町1kmコア 5m実地形適応＆質感統合**　[美原フェス＆一般車](review/stage4/09_mihara_festival_5m_day.png) ・ [急斜面擁壁＆安全柵](review/stage4/10_mihara_steep_retaining_day.png) ・ [セブン駐車場スロープ](review/stage4/11_seven_eleven_slope_apron.png) ・ [美原町出発点](review/v1-0/03_mihara_drive_day.png)
- **確認結果（PC Chromium）**:
  - Node 単体テスト **106/106 合格**（実5mコア4セル×全2,225棟の基礎埋設・埋没ゼロ検証、急斜面擁壁＆安全柵検証、長塀分割・スロープ連続性を含む）
  - `scripts/terrain_5m_qa.py` **合格**（`coreLoaded: true`, `storeOriginY: 0`, `coreSeamDiff: 0.00164 m`, `roadMinusGround: 0.065 m`, `roadMinusTerr: 0.36 m`, `hasFoundations: true`, `hasRetainingRails: true`, `hasSevenRamp: true`, `greenDup: false`, エラー0）
  - 目視レビュー反映：一般車28台（`js/town-life.js`）を箱型から `sedan_cc0.glb` クリアコート＋アルミホイール（`rimCount: 28, rimVerts: 3408`）へ刷新、急斜面安全柵を `#3b4450` に引き締め、`09`〜`11` で確認済み
  - オフラインキャッシュ：`scripts/route_qa.py cache` **合格**（`game-tokorozawa-drive-v7`, `1.6.0`, `176` ファイル, `coreBinOk: true`, `lazyBin: true`, 旧 `v6` パージ確認）
  - **iPhone実機は未検証**
- **美原町の歓迎区画（v1.5.0）**　[実画面の比較](review/mihara-festival-v150.jpg) ・ [Gemini用の配置手順](FESTIVAL_BLOCK.md)
- **分離元**: `konbini-3d/`（別セッション担当）は無変更のまま保持

## 美原小学校前のドライブフェス（v1.5.0）

- 「美原町を走る」からそのまま直進。X=16〜104mだけに観客312人、ゲート2基、のぼり24本、三角旗と提灯4列、紙吹雪4か所を設置。校門前の8.5mは開けた。装飾には当たり判定がない。既存の車・空・地形・他の地域は従来どおり。
- `js/festival-block.js` が配置、距離別描画、通行人の経路補正、紙吹雪を管理。`js/festival-art.js` が看板の図柄と観客・旗の形状と動きを担当。`js/mihara-town.js` の詳細街区で初期化・更新・解放する。`js/town-life.js` の補正は幹線の歩行者だけに適用。
- 道幅と学校の塀に合わせた配置。判定と通行人の補正を他の経路へ一律に広げない。紙吹雪は1m/s以上、最大18m手前で発射。23m以上離れると再度発射可能。テストは `tests/festival.test.mjs`。

## 主な機能
- 工房ハブ「オープンワールド（3D試作）」の **所沢ドライブシミュレータ 3D** から直接起動
- **オハナ新所沢 7階 704号室（3LDK・バルコニー眺望、`v1.4.0`）**: メニューの `🏠 オハナ新所沢`（またはマンション前・帰宅完了モーダル）から入室。`south` 棟7階中央の外壁・バルコニー手すりを実空間でくり抜き、透明ガラス手すり越しに所沢市街を一望可能。田の字型3LDK（LDK・モダン和室・対面キッチン・洗面室/浴室・トイレ・洋室1主寝室・洋室2・廊下/玄関・バルコニー）＋自動開閉掃き出し窓＋BOB 1.3.3 家具GLB（169.3 KB、20メッシュ）＋MatSynth PBR 室内仕上げ。マンション前または室内のみ右下に入退室チップを表示（`E`/`Enter`対応）。
- **BOB 1.3.3 ヒーローカー＋MatSynth PBR（`v1.3.0`）**: `assets/models/hero_car_bob.glb`（124.8 KB）のオリジナル JDM GT スポーツクーペ＋クリアコートPBR＋4輪回転/ステア＋サス挙動＋速度連動FOV＋ロー&ワイド追従カメラ。
- **レースゲーム品質の景観＆沿道プロップ（`v1.3.0`〜`v1.4.0`）**: `assets/models/roadside_race_bob.glb`（33.0 KB）＋ `js/roadside-scenery.js` で波形ガードレール（YXZ勾配整合済み）・オレンジ反射デリネーター・LED街灯・杉/広葉樹混交林を配置。MatSynth 派生テクスチャ（`ms_terrain_meadow` / `ms_asphalt_race`）と昼の斜光ライティング。
- **景観重視のミニマルUI（`v1.2.0`）**: 通常ドライブ画面は「3D景観・左上ミニマップ・右上 `☰` ボタン・左下極小数値（`km/h  m  %`）」のみ。
- **無制限の無料破壊＆即時復元**: 徒歩・車・空・復元すべてコスト0・クールダウン0
- **国土地理院 5m実地形（PNG標高タイル DEM5A）優先16セル＋4km外周メッシュ動的追従**
  - 西武球場前・山口・狭山湖：`(-5,-4), (-5,-3), (-5,-2), (-4,-4), (-4,-3), (-4,-2)`（最大高低差 **55.7m**）
  - 美原町・新所沢・航空公園：`(-2,-1), (-2,0), (-1,-1), (-1,0), (0,-1), (0,0)`
  - 所沢駅・西所沢駅：`(-3,-1), (-3,1)`
  - 東所沢駅周辺：`(-2,4), (-1,4)`
  - 全セル `201×201` 共有頂点・`80,802 B`、隣接16組の境界誤差 **`0 cm`**
- **進行方向優先ストリーミング**: `js/terrain-5m.js` がバイナリ取得・解放・未ロード辺28mブレンド・標高陰影メッシュを担当
- **急坂道路追従**: `js/city-roads.js` の `refreshCellFor5m()` が細街路＆幹線を `6 m` 分割で5m路面へ再構築
- **坂道物理＆カメラ**: `js/drive.js` が勾配加速度・ブレーキ時坂道ホールド、`js/scene-controller.js` が前方18m見通しカメラを制御
- **既存機能維持**: 鉄道（6編成32両 PBR）・セブン-イレブン・暫定住宅1,100棟・区画図（Mキー）・破壊＆復元

## 次のステップ（所沢市全域・実地形再現計画の続き）

1. **第7段階（残り29セル）**: 5km圏外（`5km〜7.7km`）の残り29セルへ `bake_terrain_5m.py` を展開（幹線は [FESTIVAL_BLOCK.md](FESTIVAL_BLOCK.md) 手順でお祭り区画、その他は[下富の見本](RURAL_TEMPLATE.md)を使って森と田園に分ける）
2. **第8段階**: iPhone実機でのメモリ・ストリーミング・走行FPS実測（特にフェス密集区間と田園進入時）

## 動作確認コマンド
```powershell
Set-Location D:\Konbini_Astra_430\tokorozawa-drive
node --test --test-concurrency=1 tests\*.test.mjs
python -B -X utf8 scripts/world_scenery_qa.py
python -B -X utf8 scripts/stage6_qa.py
python -B -X utf8 scripts/terrain_5m_qa.py
python -B -X utf8 scripts/route_qa.py cache
```
