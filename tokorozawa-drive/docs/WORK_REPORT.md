# 所沢ドライブシミュレータ 3D — 作業報告（追記型）

## 2026-12-31 · v1.15.3（SW v37）スタート地点の電柱を衝突で倒せるように修正

- 店前の電柱6本は足元が曲がっても当たり判定が残っていた。ガードレールと同じ接触で離脱する仕組みにし、柱と付属器具を一緒に倒す。接触した時点で車は支柱を通過できる。接続していた電線と照明だけ消し、隣の支柱や看板は維持。「復元」で当たり判定、柱、照明、電線が戻る。 PC Chromiumで電柱への接触・通過、隣の電線の維持、復元を確認。自動テスト193件合格。iPhone実機は未検証。

## 2026-12-31 · v1.15.2（SW v36）走行時の再生成と初回先読みを局所化

- 5m道路を区画境界で切り出し、隣接区画と合わせて1フレーム1区画を生成。地形退去時は高精細版の描画と当たり判定を解放し、粗い版を即座に復帰。西武球場前の分岐・白線・接地を保つ。
- 沿道設備は道路の変更区画と境界の近隣だけ更新。外周地形の高さ更新は位置索引で対象頂点を選び、隣接法線と変更されたバッファ領域だけ更新。地図リストは道路が出入りして表示される時だけ作り直す。
- ハブ初回はシェルのみ。ゲームは実際に受け取った資産だけ保存し、直前の版も復帰用に残す。未訪問区画のオフライン利用は対象外。iPhone実機は未計測。
- PC Chromium：報告地点の地形 -3_-2 の到着時に同期で行う処理は旧45.8msから0.4–4.4ms（道路生成は後続フレームに分散）。球場前→東側→球場前の各地点で退去済み地形に残留する高精細道路0。ガードと踏切を双方向に走行し、高架下も確認。
- Node 192件合格。初回キャッシュに未選択ゲームを追加せず、所沢の受信後に同作品のみ保存（検証経路で111件）、ネットを切って再訪できることを確認。

## 2026-12-31 · v1.15.1（SW v35）線路の標高更新を区間単位に分割

- 地形の到着・解放で全市の鉄道を作り直さず、標高を参照する区間だけを予約。同じ区間の通知はまとめ、近い区間から1フレーム最大1区画を更新する。旧メッシュは差し替えまで残し、視野外の区間は描画しない。線形・軌道の外観、架線、橋脚の判定、列車と踏切の動作は従来どおり。
- PC Chromium・新所沢駅南ガード手前 (-290,-90)・地形 -3_-2：同期処理 118.5 → 45.8 ms、うち鉄道 75.6 → 計測分解能未満。分割後の鉄道更新は現地の計測中に最大3.6 ms/区画。地形・道路を含む読み込みの引っかかりは残り、iPhone実機は未測定。
- 全市の軌道の頂点・法線・UV・架線柱の変換は、同じ標高条件で旧版と一致。自動テスト181件合格。PCでガード200mと踏切24mを双方向走行し、東・西所沢の桁下とSW v35のオフライン起動も検証。
- 区間分割は遠方の三角形を省く一方で描画呼び出しを増やす場合がある。報告地点のPC静止1フレームでは307→390描画、約186万→166万三角形。継続描画のiPhone負荷は別途確認が必要。

## 2026-12-31 · v1.15.0（SW v34）商店街・鉄道改修を公開版へ統合

- 公開 v1.14.5 を土台に商店街の部位破損と鉄道高架・ガード・踏切を統合。西武球場前の線形と車輪接地、瓦礫からの脱出、既存の実名店舗・下富の沿道は維持。
- PC Chromium：商店の斜め進入・後退・再訪・復元、ガードと踏切の双方向走行、東所沢と西所沢の桁下を確認。iPhone実機は未計測。

## 2026-12-31 · 統合前の鉄道候補（ローカル v1.14.0）ガード・踏切の路面と鉄道高架の更新

- 新所沢駅南の西側では粗い外周地形が車輪位置を最大約3.33m上回り、地形を直すと支道の長い三角形も約1m浮いていた。縦断線形を両端までつなぎ、車道・歩道・排水・白線をまとめて再生成。地形境界を細分化し、支道・区画1409の張り出しも修正した。弥生町はレールと車輪の最大約33cmのずれを解消し、斜交角に合わせて渡り板と遮断機位置を変更。
- 鋼桁橋6橋に主桁と横梁、斜材、支承、警戒帯、高欄、照明を設けた。新所沢の擁壁は両側各304m。東所沢・西所沢は二列の桁、張り出しのあるT型橋脚、防音壁、排水管、架線柱を追加。コンクリートと鋼材の512角WebPを2枚生成した。既存の地形データ自体は変更せず、東所沢の掘り割りは周囲の高さからゲーム内地盤を補間し、西所沢は高架の向きを線路に合わせた。部材はゲーム用の推定形状。
- 修正前 ・ 修正後。PC Chromiumで新所沢は曲線に沿う中央・左右3列、280mの6,732輪位置で最大約1.4mmのめり込み。旧版の測線は直線。弥生町は492輪位置でめり込みなし、浮き最大約9.1mm。車の走行処理でもガード200m・踏切24mを各方向に通過。高架下は交差道路48mの各75点で地盤基準＋2cmと路面の差が東所沢で最大約7.5mm、西所沢で約3.5mm。検査対象のコンクリート桁下端までの最小高さは各約4.90m、約4.38m。
- Node 156/156合格。PC Chromiumで橋の入口・桁下・橋脚・高架側面を目視し、オフライン起動で208ファイルと専用画像2枚の復号を確認。ほかのガード・踏切全地点での実走、iPhone実機は未検証。
- 商店街も再確認。左窓に斜めに進入して1.11m奥まで入り、後退で5.35m手前へ戻れた。再訪後に残った破損は1店の左窓だけ。柱・奥壁の破損と復元も確認。区画移動中に a0.json の取得中断が1件記録された。対象ファイルは存在し、範囲外の取得を取り消す処理がある。ページ・コンソールのエラーは0件。

## 2026-12-31 · 統合前の商店街候補（ローカル v1.13.0）5km圏の商店街と部位破損

- 車で通り過ぎたときの視差と、ガラスを割って進入できる奥行きを両立するため、道路線分に固定した多層の店舗を追加。スタートから1km刻みの各帯は315、1,924、1,969、1,367、1,573軒。旅程の確認用に走行メニューへ「商店街」を追加した。
- 一軒の斜め進入・後退、残る窓の枚数、開口から奥壁までのレイを先にテスト。BOB 1.4 で柱と壁を分割し、破損前後のコンクリート体積を検証。店の状態を保存し、再訪・再読込時も穴を維持する。静止瓦礫は判定に加えない。
- 境界テストで庇の保護区画へのはみ出しを検出し、歩道込みの回転箱で除外。斜めから見える疑似室内の側面、看板の夜間発光、破損後の頂点属性と庇の接地を修正。崩落写真の白い小片はレイで既存の車体脱落部品 `detached_trim` と確認した。
- PC Chromiumで通常起動・メニュー移動・昼夜・縦画面を確認。夕凪の左窓に12m/sで斜めに入り、車体中心は敷居から奥1.11m、後退後は手前5.35m。読み込み区画を一度ゼロにして戻り、左窓だけが破損した状態を確認。別の管理インスタンスでも保存値を再読込できた。続けて柱と奥壁の崩落、全復元を確認。ページ・コンソールエラーなし。比較画像 ・ 崩落後
- Node 154/154合格。オフライン起動 は204ファイル。確認店の無傷の形状は近景648三角形、遠景16三角形。PC Chromium 1080×608で読み込み後に0.7mずつ進めた40回の render 呼び出し時間は中央値2.4ms、p95 3.9ms、50ms超0回。GPU完了や実表示FPSは未計測。初回ロード性能とiPhone実機は未測定。地図に用途のない施設の全件確認は今後の課題。
## 沿道の風の演出（v1.12.9）
- 「現実的な描写よりも非現実的な美しさを」。美原町の住宅街では淡い花びら、下富などの茶畑では白い綿毛。美原小学校前ほか既存のお祭りの紙吹雪・杉林の見た目はそのまま。西武球場前で試作した落ち葉は撤去した。
- 決めた道路に沿って走行で入ったときだけ発生。追加演出は走行82秒以上の間隔をあける。同じ地区は走行260秒以内に再発させない。停車中・ワープ時には出さない。約2分は見せ場を置く目安で、経過時間だけでは発生しない。
- 追加演出は最大36点の1描画、画像追加なし。画面の手前では小さくし、数秒で消える。「視差効果を減らす」設定では追加演出を出さない。iPhone実機のFPSと発熱は未測定。

## 西武球場前・杉林と風の試作（v1.12.8）
- 美術方針は「現実的な描写よりも非現実的な美しさを」。道路・実地形・操作・お祭りの演出は維持。
- 西武球場前の半径320mのみ、杉の幹は3Dのまま、葉は枝の隙間を残した1枚のWebPを交差する3面で共有。斜面は数か所に絞って補植し、道路から33mの余白を取り、まとまった空きも残した。再ベイクは `python scripts/bake_stadium_cedar.py`。
- `?forest=wind` は杉林と落ち葉、通常版と `?forest=still` は杉林のみ、`?forest=old` は旧景観。落ち葉は走行中かつ木の近くで短く発生し、一度に22枚まで。動きを減らす設定では風の演出を出さない。
- PCでは杉林単独のフレーム時間中央値は同じ。風ありの走行では末尾のフレーム時間が長い回があったため、風は明示指定の試遊のみ。iPhoneのFPS・発熱は未計測。比較時は同じ端末・西武球場前スタート・同じ時刻で確認。

## 2026-12-30 · v1.12.1（SW v18）新所沢駅南ガードの車体埋没修正

- 東側（美原町側）から線路下へ進むと、幅方向の両端だけを結んだ描画上の道路が、車輪の参照する細かな標高より最大約2.1m高くなって車体を隠していた。
- 当該ガード周辺だけ長さ・幅方向のサンプルを細分化。車道内は横断勾配と進行方向の標高を整え、法面では従来の標高へ戻した。粗い航空写真地面が車道をふさがないよう下側に逃がす。橋・線路・疑似室内・他の交差点は変更しない。
- 5m標高データを使い、補正前の道路が路面基準より1m以上高い実例と、補正後の勾配・境界連続を回帰テスト化。iPhone実機での再通過は未確認。

## 2026-12-30 · v1.12.0（SW `v17`）半径5km圏の非進入建物すべてへ疑似室内（`facade-interior-mapping`）を展開

- **やったこと**:
  1. `js/facade-interior-shader.js` を新設し、既存 `MeshStandardMaterial` の `onBeforeCompile`（`USE_INSTANCING` 対応・`customProgramCacheKey` で6種別共有）へ視差付き疑似室内シェーダーを注入。**追加ドローコール 0 / 追加三角形 0 / 追加テクスチャ 0** で、6種別（住宅・マンション・商店・学校・体育館・総合病院）に昼の生活感（カーテン各色・ブラインド・畳／フローリング・本棚・テレビ・額縁・黒板・陳列棚・暖簾）と夜の3色温度照明・消灯リズム・控えめな空反射・リントル影・サッシ中桟を実装。
  2. `js/mihara-town.js`（2,225棟＋総合病院）・`js/placeholder-houses.js`（外周1,100棟 `InstancedMesh`）へ統合。進入可能な店舗・セブン・オハナ704・北高校・建物外観／当たり判定／破壊処理は無変更。
  3. `js/interior-windows.js` に `cityInteriorEnabled()`（デフォルトON、`?windows=flat` で比較オフ）を追加し、`js/yuranosato.js`（15窓）および `js/rural-art.js`・`js/rural-landscape.js`（下富ほか全21拠点の農家・各棟16窓＝1バッチ）へ展開。
  4. 目視初回レビューで発見した「サッシ内側の旧黄色/白エミッシブ枠の漏れ」を、窓矩形をサッシ内側 `0.5px` まで広げて内側ダークフレームで整えることで完全解消し、昼間のカーテン明度とリントル影を引き締めて再撮影した。
- **A/B 走行ベンチマーク＆検証（PC Chromium Headless / SwiftShader 1280×720）**:
  - 初期読込: `loadMs: 9007.5ms`、`phCount: 1100`、`t5Count: 90`
  - 昼（`noon`, 美原通り20フレーム走行）: `flat` `calls: 454 / tris: 1,406,433 / medianMs: 6.7 / p95Ms: 4444.3 / >50ms: 3` → `depth` `calls: 496 / tris: 1,667,327 / medianMs: 6.6 / p95Ms: 7.3 / >50ms: 0`（※昼 `flat` のスパイクは初期ロード中のストリーミング重畳）
  - 夜（`night`, 同一読み込み後・美原通り20フレーム走行）: `flat` `calls: 497 / tris: 1,675,883 / medianMs: 6.3 / p95Ms: 7.3 / >50ms: 0` → **`depth` `calls: 497 (+0) / tris: 1,675,883 (+0) / medianMs: 5.7 / p95Ms: 7.2 / >50ms: 0`**
  - 比較画像: [昼](review/interior-mapping/01_day_flat_vs_depth.png) ・ [夜](review/interior-mapping/02_night_flat_vs_depth.png) ・ [夕方](review/interior-mapping/03_evening_living_street.png) ・ [下富の夜](review/interior-mapping/04_outer_5km_night.png) ・ [qa.json](review/interior-mapping/qa.json)
  - Node 自動テスト: **141/141 合格**、`scripts/route_qa.py cache` **合格**（`game-tokorozawa-drive-v17`, `1.12.0`, `197` ファイル, 旧 `v16` パージ確認）。
  - `PAGE_ERRORS: []`。コンソールに高速ワープ時の非同期WebP警告2件のみ。
- **未確認事項**: **iPhone実機でのFPS・発熱・メモリ・シェーダー負荷・画面上の見栄えは未測定**です。

## 2026-12-30 · v1.11.3（SW `v16`）湯楽の里前の残留外周道路スラブ＆5m境界ブレンド再同期を修正

- **症状**: 湯楽の里前（`2035.3, 602.7`, 標高 `59.4m`）で、実5m地形・車体より約 `+1.22m` 高い位置に旧200m標高のままの道路面が残り、車のルーフとウイングが埋まっていた。
- **原因**: `mihara_outer_roads` / `mihara_outer_road_lines`（`arteries.json`）が `±2040m` まで延びており、湯楽の里前 `[2040,537]〜[2035,603]〜[2023,645]` が重複描画されていたうえ、`onTerrainCellChanged` の対象が `gx,gz ∈ [-2..1]` に限られていたため `t2_0.bin` 読込後も未更新で残存していた。あわせて `t2_0.bin` 読込後に `t1_0.bin` が届いた際、28mブレンド境界の道路と湯楽の里が再同期されていなかった。
- **修正**:
  1. `js/mihara-town.js`：`mihara_outer_roads` と `mihara_outer_road_lines` を `±2002m` でクリップし、`city-roads` 側へ一本化。`onTerrainCellChanged` を `gx,gz ∈ [-3..2]`、再同期範囲を `±2060m`（`cityRoads` 準備完了時の初回同期含む）へ拡大し、湯楽の里は `2_0`・`1_0` 両方で再フィット。
  2. `js/city-roads.js`：`rebuildCell5mRoads()` を切り出し、`refreshCellFor5m()` で隣接4セル（すでに5m読込済みの場合）も再構築して28mブレンド境界の段差を解消。
  3. `v1.11.2`（`a325c8bc`：湯楽の里の疑似室内試験）上へリベースし、版を `1.11.3` / SW `v16` / 変更モジュール `?v=49` へ統一、`tests/yuranosato.test.mjs` に回帰テストを追加。
- **検証結果（PC Chromium）**: Node **138/138 合格**（`tests/interior-windows.test.mjs` 2件・`tests/yuranosato.test.mjs` 回帰追加含む）、`scripts/route_qa.py cache` 合格（`game-tokorozawa-drive-v16`, `1.11.3`, `196` ファイル, `terrainCells: 90`, `lazyBin: True`, 旧 `v15` パージ確認）。湯楽の里前実画面 [yura-road-fix-v1112.png](review/yura-road-fix-v1112.png) を目視確認済み（車体接地良好・白線くっきり・浮きスラブゼロ）。垂直レイキャスト：`outerMaxCoord: 2008.72`、`(2035.3, 602.7)` の最上面は `city_major_5m_roads_2_0`（`dy: +0.285m`、旧 `mihara_outer_roads` ゼロ）、`(2040, 583)` `dy: +0.249m`、`(2025, 638)` `dy: +0.223m`、`ERRS: []`。**iPhone実機は未検証**。

## 2026-12-30 · v1.11.2（SW v15）湯楽の里の疑似室内・比較試験

- 通常プレイは旧ガラスのまま。比較URLは湯楽の里の同じ位置、同じ向きで開始。 [平面](../preview.html?windows=flat#windows) / [疑似室内](../preview.html?windows=depth#windows)。
- 湯楽の里1棟の15窓（30三角形）を不透明な1バッチにまとめ、視線と箱の床・壁・天井の交点で奥行きを描画。家具メッシュ、個別照明、追加テクスチャなし。進入・当たり判定・他の区画は変更しない。
- Windows Edgeで正面／斜め、夕景／夜景を目視し、横の視点で見える壁と棚が入れ替わること、既存の竹や庇で窓が隠れることを確認。安定した同一夜景は描画命令235→236、テクスチャ57→57、全景三角形2,131,268→2,131,108（旧ガラスの面を置換）。短いPC試料のフレーム中央値は両方16.7ms、p95は約66.7ms。全体のGPU時間やiPhone実機は未測定。
- Node 137件合格。量産SkillにGemini Neonの初回3案を添付した。所沢の商店とメタルタンクの居住区・機関部は提案データのみで、まだ現地配置していない。

## 2026-12-30 · v1.11.1（SW v14）広域景観と湯楽の里の植栽整合

- v1.10.0 の半径5km圏の90地形セルを土台に、v1.11.0 の湯楽の里を統合した版。
- 下富の固定木・乱数木は農家の屋根まで避ける。広域農村・森林では既存の幹線と取得済み道路セルで車道・路肩に木の投影が重なる候補を除外。判定は景観生成時だけで、除外が後続の乱数配置を変えない。
- 湯楽の里は回転した各棟と駐車中の車両に低木が重ならないようにした。温泉の外観、駐車枠、保護区画は維持。
- 沿道広葉樹の遠景素材は葉だけだったため、共用の軽量幹を追加して接地。画面外の広葉樹の幹・葉はセル単位でカリング。
- 既存と回帰追加を合わせ Node 135件合格。iPhoneの性能・発熱は未計測。

## 2026-12-30 · v1.11.0（SW v13）下富・所沢温泉 湯楽の里

- **目的**　走行中の案内看板から駐車場の奥の「ゆ」まで、馴染みのある外観をたどれるようにした。保護中の `0570-072` のみを専用景観にし、広域の自動生成・道路・鉄道・車種・空の設定を維持。
- **実装**　白い壁と格子窓、瓦の重なり、暖簾、長屋門、木の表札、竹林、庭石、刈り込んだ松を作図。駐車枠83、停車車両37台は見た目と走行性を考えたゲーム内の配置。既存の駐車車両モデルをまとめて描画し、夜間は門灯と足元灯を点灯。タイトル、移動メニュー、近距離のミニマップに追加。
- **調整**　初回の試走で西棟の看板が左右反転し、軒が表札を隠し、西棟と3台が重なった。文字の向きと木札の高さを直し、駐車列を短縮。車と電柱の重なりも解消した。実地形セルの非同期読込に合わせ、基礎と石畳が敷地の起伏に追従するようにした。
- **動作確認**　`node --test --test-concurrency=1 tests/*.test.mjs` は 130 件合格。区画内判定、進入路、駐車車両の重なり、徒歩通路の4件を追加。PC Chromium でハブからの起動、富岡中央通りからの進入、門の通過、区画の解放と復帰、390×844表示、ハブ復帰を確認。`python -B -X utf8 scripts/route_qa.py cache` で v12 の削除、v13 の 194 ファイルとオフライン起動に使うモジュールの読込を確認。
- **残る点**　Google マップで航空写真と投稿写真を確認。道路正面のストリートビューは表示されず、看板の正確な位置や建物寸法、背面などは写真からの推定。館内なし。実機での負荷、実際の施設との寸法照合は未実施。[ゲーム画面](review/yura-views-v1110.jpg) と [出典](../assets/CREDITS.md) を参照。

## 2026-12-30 · v1.10.0（SW `v12`）第7段階 半径5km圏90セル5m実地形展開＆景観調和（`v1.9.1` 統合・湯楽の里0570-072完全保護）

- **やったこと**:
  1. `scripts/bake_terrain_5m.py` を拡張し、半径5km圏の全 **90セル**（既存16＋新規74、`201×201` Int16 LE）を国土地理院 PNG標高タイルでベイク。`dem5a_png` 119/119 枚＋欠損部のみ `dem_png` 21/21 枚で補完し、所要10.4秒・総容量6.94MB・**隣接157組すべて境界誤差 `0 cm`**。[標高＆傾斜マップ](review/terrain/elevation_slope.png) を目視確認後、`scripts/.cache_gsi_dem` を完全削除。
  2. 実5m DEM 90セルで鉄道×幹線道路を再監査し、新発見の掘り割り4基（西所沢北・所沢駅西・下山口北・西所沢駅東）を `js/railway-grade.js` へ追加（アンダーパス橋梁計 **6基**）。
  3. 下富見本（`t2_-1.bin`・`t3_-1.bin`）および広域サイトを実5m DEMで再検証し、凹凸の大きかった `rural_00` / `rural_03` を `forest` モードへ自動切替。5km圏の空き区画を補い、幹線お祭り **24か所**（うち5km圏20か所）・田園＆森林 **21か所**（下富見本含む：`tea+paddy` 5か所・風車3基、`forest` 16か所）へ拡充。湯楽の里（`0570-072`＋バッファ）は完全除外を維持。
  4. 5m実地形とのランタイム調和：`js/roadside-scenery.js` に `isInsideSceneryZone()` を追加し下富・田園／森林・お祭り・湯楽の里への誤配置をゼロ化。`js/rural-landscape.js` / `js/festival-block.js` / `js/world-scenery.js` に `roadLift`・水田床面クランプ・畔スカート深埋設（`-0.48m`）・`refreshForCell()` 連動を追加し、`js/terrain-5m.js` は `index.json?v=2`・同時ロード3本化。
  5. `origin/main` の `v1.9.1`（`59df2f46`: `js/stream-scan.js` 走査ゲート・静的建物フラスタムカリング・非表示時爆破レイキャスト省略・HUD差分更新）をリベース統合し、SW **`v12`**（`190` ファイル）・変更モジュール `?v=45` へ統一。
- **検証結果（PC Chromium）**:
  - `node --test --test-concurrency=1 tests\*.test.mjs`：**126/126 合格**（`stream-scan.test.mjs` 3件・90セル全5km網羅・157組0cmシーム・6橋梁クリアランス＆勾配・沿道プロップ誤配置ゼロ・湯楽の里ゼロ侵入・`sw-assets.js` 版一致）。
  - `scripts/world_scenery_qa.py`：**合格**（5枚すべて `t5Count: 90, t5HasNeed: true`、目視確認済み：お祭り幹線・茶畑と水田の月夜・雑木林・湯楽の里保護区画・下富見本）。
  - `scripts/stage6_qa.py`・`scripts/terrain_5m_qa.py`：**合格**（回帰なし）。
  - `scripts/route_qa.py cache`：**合格**（`game-tokorozawa-drive-v12`, `1.10.0`, `terrainCells: 90`, `lazyBin: True` [t-5_-4・t2_-1 ともに遅延キャッシュ], `190` ファイル, 旧 `v11` パージ確認）。
- **残したこと**: **iPhone実機での走行FPS・メモリ・ストリーミング切替は未検証**。5km圏外（`5km〜7.7km` の残り29セル）は次段階で必要に応じて展開。

## 2026-12-30 · v1.9.0（SW `v10`）広域お祭り幹線＆田園・森林ストリーミング展開（湯楽の里0570-072完全保護）

- **やったこと**:
  1. `js/festival-block.js` を拡張し、既存 `MIHARA` 実装を維持したまま `createFestivalSharedAssets()` / `createCorridorFestival()` を追加。任意の `8m`/`15m` 幹線道路へローカル座標 `(s, t)` でゲート・提灯・のぼり・花壇・横断幕・手旗観客・紙吹雪を展開し、共有アトラスで低メモリ化。
  2. `js/rural-landscape.js` を拡張し、`createRuralSharedAssets()` / `buildCountryside()` を追加。風車の任意化、水田なし `forest` モード（`paddyMirror` RT ゼロ）、実DEM上の水位安全フィルタ、共有テクスチャ保護 `dispose()` を実装。
  3. 実在道路データ（`city-roads` / `arteries` / `terrain-5m`）から検証抽出した **`js/world-scenery-sites.js`** を作成：幹線お祭り **14か所**、茶畑＆水田 **6か所**（うち風車あり2か所）、狭山雑木林 **6か所**（下富見本と合わせて田園・森林 **計13か所**）。全拠点が **所沢温泉 湯楽の里（`0570-072`＋保護バッファ）**・鉄道・駅・コア街区から完全離隔。
  4. `js/world-scenery.js`（`createWorldScenery`）を新設し、`js/scene-controller.js` へ統合。田園・森林は常時最大1箇所（`paddyMirror` RT 最大1枚）、お祭り幹線は `245m` 生成 / `315m` 解放で軽量ストリーミング。
  5. 所沢IC付近（`fest_00`）の目視確認で、市域DEM最低標高（`-59.31m`）より高かった `mihara_horizon_skirt`（旧 `-28.0m`）が路面と車体を覆っている不具合を発見し、**`-66.0m`** へ引き下げて解消。
- **検証結果（PC Chromium）**:
  - `node --test --test-concurrency=1 tests\*.test.mjs`：**122/122 合格**（`tests/world-scenery.test.mjs` 4件追加、`0570-072` 実ポリゴン＋保護ゾーンゼロ侵入・実道路整合・水位範囲・単一RT制御を検証）。
  - `scripts/world_scenery_qa.py`：**合格**（5枚すべて目視確認済み：広域お祭り幹線 `117` calls / 茶畑と水田 `120` calls / 狭山雑木林 `130` calls / 湯楽の里 `105` calls & アクティブ0 / 下富見本 `124` calls、エラー0）。
  - `scripts/stage6_qa.py`・`scripts/terrain_5m_qa.py`：**合格**（全回帰テスト通過）。
  - `scripts/route_qa.py cache`：**合格**（`game-tokorozawa-drive-v10`, `1.9.0`, `189` ファイル, 旧 `v9` パージ確認）。
- **残したこと**: **iPhone実機での負荷・メモリ・ストリーミング切替の実測は未検証**（公開サイトで実機確認待ち）。

## 2026-12-30 · v1.8.0（SW `v9`）第6段階 鉄道独立高度・アンダーパス・高架橋・稼働踏切＆湯楽の里保護

- **やったこと**:
  1. Astra の下富田園見本 `v1.7.0`（`7a2cf4e4`）を Fast-Forward マージ。**所沢温泉 湯楽の里**（下富604、`35.826361°, 139.470269°` → `x=2079.7, z=598.3`、広域計画 `0570-072`）が下富見本（`2985.25, -238.75`）から `1,233m` 離れており重複ゼロを確認。
  2. `js/reserved-zones.js` を新設し、`YURAKU_NO_SATO_ZONE`（`bounds: { minX: 1945, maxX: 2510, minZ: 127, maxZ: 980 }`）と判定関数を定義。`js/roadside-scenery.js` の沿道プロップ生成へ保護フィルタを接続。
  3. `js/railway-grade.js` を新設し、5m実地形の急峻な掘り割りをまたぐアンダーパス橋梁2基（新所沢駅南ガード・航空公園駅南国道463号ガード）、滑らかなアプローチ勾配付き連続コンクリート高架橋2区間（JR武蔵野線・東所沢 `+6.2m`、西武池袋線・西所沢 `+5.8m`）、実在踏切8か所、新所沢ガード直前ワープ `STAGE6_GUARD_SPAWN` を定義。
  4. `js/railways.js` を刷新。独立高度 `getRailElevation`・鋼製プレートガーダー桁＆黄黒斜め警戒帯・深埋設コンクリート橋台／コンパクト擁壁・高架橋ボックス桁／防音壁／道路クリアランス確保T型橋脚・左側通行対応の稼働踏切（渡り板・X型踏切標・交互点滅赤色灯・列車接近145m連動遮断機）を実装。`js/mihara-town.js` に `refreshElevations()` 連動を追加し、メニュー `☰` 内に「🚆 ガード＆踏切」を追加。
  5. 掘り割り上で20m格子の `mihara_outer_ortho_terrain` が道路を塞ぐ不具合を特定し、コア内（`<490m`）を `-10.0m`・アンダーパス道路切り通し下を掘り下げて完全解消。
- **検証結果（PC Chromium）**:
  - `node --test --test-concurrency=1 tests\*.test.mjs`：**118/118 合格**（`tests/stage6-rail.test.mjs` 5件追加）。
  - `scripts/stage6_qa.py`：**合格**（エラー0、4枚すべて目視確認済み：新所沢ガード・国道463号ガード・夕景月夜の稼働踏切・武蔵野線高架橋）。
  - `scripts/route_qa.py cache`：**合格**（`game-tokorozawa-drive-v9`, `1.8.0`, `187` ファイル, 旧 `v8` パージ確認）。
- **つまずいた点**: 踏切遮断機の回転符号を左ハンドル側基準（`local +X` 伸長 / `+angle` 上昇）に修正。アンダーパスの道路手前に粗い20m外周メッシュがかぶっていたため `outerTerrainVertexY()` で切り通し下へ退避させ、ウィング擁壁を深埋設・コンパクト化して目視再確認した。
- **残したこと**: 続いて幹線お祭り区画＆田園／森林の広域ストリーミング展開（`v1.9.0`、湯楽の里 `0570-072` は完全保護）を実施。**iPhone実機は未検証**。

## 2026-12-30 · v1.7.0（SW `v8`）下富の茶畑と水鏡

- 幹線沿いのお祭りに続く田園の見本として、大字下富の広域計画 0570-007・017 の間の道路313mを選定。左の水田に空と風車を映し、右に曲線の茶畝を重ね、後半は左右の景色を交代させた。[走行画面](review/rural-drive-v170.jpg) ・ [同地点での描画比較と夕景・上空・縦画面](review/rural-comparison-v170.jpg) ・ [Geminiへの引き継ぎ](RURAL_TEMPLATE.md)
- 第4段階の作業と分けた専用ブランチで作成。作業中に `origin/main` へ入った `f6e5d562` へ土台を進め、既存のコア地形・一般車・空・道路・進行を維持した。タイトルと走行中のメニューから下富へ移動できる。縦画面では出発時に風車へカメラを向け、発進後は既存の追従処理で戻す。独立版のプレビューが分離元を指す問題も修正。
- 風車・農家・茶畝は立体形状、木立と苗は透過部分を切り抜いた面を重ねた。水田の反射は空と区画内の一部だけを別カメラで描く。時刻に合わせて水色と植生・雲の色を変え、既存の空を共用。見本の道路内だけ接地影を重ねた。
- PC Chromiumで再入場時の1フレームが約1,602ms。樹冠の生成だけで約1,332msを要したため、茶・林・稲と花・雲をあらかじめWebP 4枚（計542,036バイト）にした。変更後の同じ再入場時は約135ms、画像読込後の描画は約76ms。個別の計測値であり、通信待ちを含む総時間や走行中の平均FPSは未計測。昼の開始地点の描画呼び出しは区画非表示で100回、反射を含めて124回。三角形は898,809→1,119,987。
- Node全113件合格。追加7件で対象区画と5m道路、離隔と配置、実DEM上の水位、別地点への座標変換、未読込と遠方の抑止、反射失敗時の描画先復帰を確認。出発時の車線位置が中心から1.02m離れていたので、中心へ25cm寄せた。
- PC Chromiumで工房からWキー走行264m、約25m/s、風車の回転、視点の復帰、美原町への移動と5mコアの読込、下富への再入場、工房復帰時の解放を確認。ページエラーなし。単独プレビューでも朝昼夕夜、反対方向、上空、390×844の表示と640×320のタイトルを確認。SWの旧v7削除、オフラインの生成画像デコードとコア標高読込、[v8の185件](review/v8-cache.json)を確認。
- 全域展開、iPhone実機の発熱やメモリ、連続する区間での読込負荷は未検証。農地の種類や風車・山の位置は演出。景観物は走行の障害にしていない。

## 2026-12-30 · v1.6.0（SW `v7`）第4段階 美原町1kmコア 5m実地形適応＆車両・路面質感統一

- **やったこと**:
  1. `js/core-terrain-5m.js` を新設（`TERRAIN_5M_CORE_KEYS`、`applyStorePadBlend`、`computeFootprintElevation`、`sampleEdgeHeights`、`computeApronSlopeY`）。店舗 `r<=24m` を平坦固定、`24..36m` で C1 連続に5m DEM5A へ接続。
  2. `js/terrain-5m.js` にコア4セル（`-1_-1`, `-1_0`, `0_-1`, `0_0`）先行並列ロード `preloadCore()` と `pinned`（解放除外）・`coreLoaded` 状態を追加。
  3. `js/mihara-town.js` の `getUnifiedGroundY()` を1kmコア全域まで5m化し、旧 `515..555m` 境界を撤廃（実測 `coreSeamDiff: 0.00164 m`）。`mihara_terrain_ortho` を `200×200`（5m格子）へ細分化し、全2,225棟へ MatSynth `ms_concrete` の基礎立ち上がり・斜面擁壁（急斜面は台形断面）・急斜面安全柵（`#3b4450`, `ms_mill_steel`）・フラット屋根笠木を付与して破壊・復元スライスへ完全連動。歩道橋基礎フーチング、病院擁壁テラス＋スロープ、美原小学校の勾配追従コンクリート擁壁塀・フェンスも5m化。
  4. `js/exterior-scenery.js`・`js/seven-eleven.js`・`js/kita-campus.js`・`js/home-residence.js` を5m勾配・基礎深さ延長・駐車場スロープ＆擁壁縁石へ対応。1km道路・店舗・セブンのアスファルトを MatSynth 派生 `ms_asphalt_race`（マットチャコール `#4e545d`）へ統一し、駐車セダン＆`js/town-life.js` の一般走行車28台を `sedan_cc0.glb` インスタンス描画＋`MeshPhysicalMaterial` クリアコート＆金属アルミホイール仕様へ引き上げ、ヒーローカーとの質感差を解消。
  5. `sw-assets.js`（`v7` / `1.6.0` / 176ファイル、コア4セル＋`core-terrain-5m.js` をプリキャッシュ、外周12セルは遅延キャッシュ維持）、`assets/CREDITS.md`、`?v=40` 統一、`tests/terrain-5m.test.mjs`、`scripts/cache_qa.py`、`scripts/terrain_5m_qa.py` を更新。
- **検証結果（PC Chromium）**:
  - `node --test --test-concurrency=1 tests\*.test.mjs`：**106/106 合格**（実5mコア4セル×全2,225棟の浮き0・埋没0、`#1409` の擁壁・安全柵検証、フェス区画テスト維持）。
  - `scripts/terrain_5m_qa.py`：**合格**（`coreLoaded: true`, `storeOriginY: 0`, `coreSeamDiff: 0.00164 m`, `roadMinusGround: 0.065 m`, `roadMinusTerr: 0.36 m`, `hasFoundations: true`, `hasRetainingRails: true`, `hasSevenRamp: true`, `greenDup: false`, エラー0）。
  - 一般車・安全柵仕上げの再撮影：`POLISH_QA: {'rimCount': 28, 'rimVerts': 3408} errs: []`。`docs/review/stage4/09〜11` を目視確認済み。
  - `scripts/route_qa.py cache`：**合格**（`game-tokorozawa-drive-v7`, `1.6.0`, `176` ファイル, `coreBinOk: true`, `lazyBin: true`, 旧 `v6` パージ確認）。
- **つまずいた点**: 初回 `terrain_5m_qa.py` が SwiftShader の 30s スクリーンショットタイムアウトにかかったため `90s` に延長し、初回目視レビューで見つけた「ヒーローカー横の箱型一般車」を `sedan_cc0.glb` クリアコート＋アルミホイール仕様へ、「薄い安全柵」を `#3b4450` に改善して再撮影した。
- **残したこと**: **iPhone実機は未検証**（公開サイトで実機確認待ち）。次は第6段階（鉄道・踏切・高架橋・地下道の独立高度設計）。

## 2026-12-30 · v1.5.0（SW `v6`）美原小学校前のドライブフェス

- 市街地を走り抜けるときに景色が変化するよう、独立版の美原町スタートから見える88mだけを試作。2基のゲート、のぼり24本、三角旗と提灯4列、花、応援幕、手旗を振る観客312人、両側からの紙吹雪4か所を追加。[同地点の比較と走行中の画面](review/mihara-festival-v150.jpg) ・ [他区画への展開手順](FESTIVAL_BLOCK.md)
- 公開済みの独立版 v1.4.0 と車両・空の構成が異なるコンビニ版を照合し、独立版の既存地形・車両・空・衝突・進行に手を加えず組み込んだ。樹木と電柱を避けて支柱位置を調整し、校門と車道を開けた。カメラ直前の大きな紙片は距離に応じて縮小。観客は近景と遠景で形状を切り替える。
- Node 105件合格。実地図の歩道・門、歩行者の余白、往復時の発射回数、停止・徒歩・道路外での抑止を追加検証。小数座標の18mちょうどで丸め差が出たため、境界を挟む17.5mと18.5mのサンプルで判定した。
- PC Chromiumでハブから「美原町を走る」を選び、WキーでX=100mを通過、25m/sを記録。徒歩切替、工房復帰時の解放、別途1/30秒刻みの走行、反対方向、4時間帯、縦画面、遠方非表示を確認。昼のX=38mの同条件で画面全体の描画呼び出しは403→411、三角形は1,048,083→1,159,935。端末のフレームレートを示す値ではない。
- 旧 v5 の削除、v6のオフライン起動用モジュールと [キャッシュ171件](review/v6-cache.json) を確認。観客や幕は景観専用で物理接触は扱わない。iPhone実機・長時間走行の負荷は未確認。

## 2026-12-29 · v1.4.0（SW `v5`）

### やったこと
- **オハナ新所沢 7階 704号室（一般的な田の字型3LDK＋バルコニー眺望）**
  - `scripts/bake_apartment_bob.py` を作成し、`assets/models/apartment_furniture_bob.glb`（169.3 KB・全20メッシュ：ソファ・ローテーブル・TV/ボード・ダイニング・チェア・ダブル/シングルベッド・デスク・冷蔵庫・レンジフード・浴槽・トイレ・洗濯機・エアコン室内/室外機・観葉植物）を BOB 1.3.3 で造形。
  - `js/home-plan.js`：704号室定数（`south` 棟 7F 中央）および `isNearHomeResidence()` を追加（既存エクスポート無変更）。
  - `js/home-apartment.js` を新規作成：座標変換・部屋ラベル・純粋コリジョン（転落防止ガラス手すり・ドア開口・家具AABB）・MatSynth PBR 仕上げ（`ms_oak`, `ms_drywall`, `ms_quartz`, `ms_concrete`, `ms_aluminium`, `ms_brushed_steel`＋琉球畳 CanvasTexture）・自動開閉掃き出し窓・軽量室内照明2灯。
  - `js/home-residence.js`：`south` 棟7階中央（`f=6, j=3`）の外壁とバルコニー不透明手すりをくり抜き、704号室を組み込んで透明ガラス手すり越しに所沢の街並みが一望できるように実装。
  - `js/mihara-town.js` / `js/store-builder.js` / `js/engine.js` / `js/scene-controller.js` / `js/index.js` / `css/konbini3d.css`：メニューの `🏠 オハナ新所沢` ワープ、マンション前＆室内のみ表示の入退室チップ（`#k3-home-enter-btn`, `E`/`Enter`対応）、帰宅モーダルの入室ボタン、室内カメラ（`FOV 64°`, `far 1800`, 眺望フォグ）を接続。
- **西武球場前 急坂ガードレールの角度微調整**
  - `js/roadside-scenery.js`：ガードレール設置高さを道路中心線基準（`getGroundY(cx, cz) + 0.08`）にし、Three.js `YXZ` 回転規約に合わせて `pitch` 符号を確定。
- **バージョン・アセット・テスト同期**
  - `sw-assets.js`（`v5` / `1.4.0` / 169 files）・`assets/CREDITS.md`・`js/engine.js`（`1.4.0`）・関連 `?v=38`・`tests/home.test.mjs`・`tests/terrain-5m.test.mjs`・`scripts/terrain_5m_qa.py`・`scripts/cache_qa.py` を統一。

### 検証結果
- 単体テスト：`node --test --test-concurrency=1 tests\*.test.mjs` → **101/101 PASS**
- PC Chromium 実ブラウザQA（`scripts/terrain_5m_qa.py`）：`pageErrors: 0`、オハナ新所沢入室〜退室・4km外周5m接地・全アサーション PASS
- スクリーンショット目視確認：
  - `docs/review/apartment/furniture_preview.png`：BOB 家具20メッシュの接地と造形確認
  - `docs/review/apartment/07_ohana_3ldk_living.png`：廊下/LDK・ソファ・TV・和室・対面キッチン・窓外の所沢の街並みを確認
  - `docs/review/apartment/08_ohana_balcony_view.png`：7階バルコニー透明ガラス手すり越しに隣棟・住宅街・青空・積雲が一望できることを確認
  - `docs/review/apartment/09_ohana_from_balcony_in.png`：バルコニーから自動開閉掃き出し窓越しに室内奥（玄関・キッチン・和室）まで貫通なく連続していることを確認
  - `docs/review/apartment/10_seibu_kyujo_smooth_rail.png`：急坂ガードレールが左右とも一直線に滑らかにつながることを確認
- SWキャッシュ検証（`scripts/route_qa.py cache`）：`game-tokorozawa-drive-v5`（`1.4.0`, `169` files, `lazyBin: true`）PASS
- **未確認**：iPhone実機での表示・操作・ストリーミング・走行FPS

### つまずいた点・解決
- 初期スポーン `rz = 9.20` だと左右の廊下壁が近かったため、入室した瞬間に LDK・和室・バルコニーの景色が開ける `rz = 7.10` へ前進。
- ガードレール `pitch` は `YXZ` オイラー角でローカル `+Z` が `y = -sin(pitch)` になるため、道路中心基準の `side > 0 ? slopePitch : -slopePitch` が正確。
- headless SwiftShader の 1280×720 30連続描画で `screenshot` タイムアウトが1回発生したが、`960×540`・適度なフレーム数で41秒で全4枚撮影完了。

## 2026-12-29 · v1.3.0（SW `v4`）

### やったこと
- **BOB 1.3.3 ヒーローカー刷新＆MatSynth PBR 適用**
  - `scripts/bake_hero_car.py` を作成し、`assets/models/hero_car_bob.glb`（124.8 KB）を独自造形（ファストバックボディ・サイドミラー・ダックテール・GTウイング・4枚フィンリヤディフューザー・4本出しマフラー・横一文字LEDテール・日本ナンバープレート `所沢 330 さ 20-26`・独立4輪＋5本ツインスポーク＋赤キャリパー）。
  - `js/scene-controller.js`：`MeshPhysicalMaterial`（クリアコート＋MatSynth `ms_aluminium` / `ms_mill_steel` / `ms_brushed_steel`）、強化昼環境マップ（太陽ハイライト円盤＋青空反射）、4輪回転＆前輪ステア、加減速ピッチ＆コーナリングロール、速度連動FOV（60〜68.5°）、ロー＆ワイド追従カメラを実装。`sedan_cc0.glb` フォールバック維持。
  - `js/crash-view.js`：`Body`/`Trim`/`Alloy`/`HeadLights`/`Plate` を変形対象に対応し、`wheel_*` は回転軸保護のため除外。
  - `js/store-builder.js`：返り値に `pbr` を公開。
- **MatSynth 派生景観テクスチャ＆BOB 沿道レースプロップ**
  - `scripts/bake_scenery_assets.py` を作成し、MatSynth 由来 512×512 シームレス WebP 5枚（`ms_terrain_meadow_{albedo,normal}.webp`, `ms_asphalt_race_{albedo,normal,rough}.webp`）と `assets/models/roadside_race_bob.glb`（33.0 KB：波形ガードレール・オレンジ反射デリネーター・カーブアームLED街灯・杉/ヒノキ針葉樹）を生成。
  - `js/roadside-scenery.js` を新規作成（`generateRoadsideLayout` 純粋配置関数＋セル単位 `InstancedMesh` マネージャ）。道路クリアランスを厳守しながら急坂沿いのガードレール・デリネーター・LED街灯・狭山丘陵の混交林を配置。
  - `js/terrain-5m.js` / `js/mihara-town.js` / `js/exterior-scenery.js`：`ms_terrain_meadow`＋斜面方位シェーディング、`ms_asphalt_race`（マットチャコール舗装）、昼の斜光ライティング＋地平線大気散乱グロウを適用。
- **バージョン・アセット・テスト同期**
  - `sw-assets.js`（`v4` / `1.3.0` / 167 files）・`assets/CREDITS.md`・`js/engine.js`（`1.3.0`）・関連 `?v=37`（`terrain-5m.js?v=3`）・`tests/terrain-5m.test.mjs`・`scripts/terrain_5m_qa.py`・`scripts/cache_qa.py` を統一。

### 検証結果
- 単体テスト：`node --test --test-concurrency=1 tests\*.test.mjs` → **100/100 PASS**
- 実ブラウザQA（PC Chromium、`scripts/terrain_5m_qa.py`）：
  - `01_hub_new_card.png`：工房ハブに `v1.3.0` 表示確認
  - `02_seibu_kyujo_hill_day.png`：西武球場前の急坂に BOB ヒーローカー・両側ガードレール・オレンジ反射デリネーター・カーブアームLED街灯・濃い常緑杉＋広葉樹混交林・マットアスファルト路面を確認
  - `03_mihara_drive_day.png` / `06_mobile_portrait_clean.png`：新ヒーローカーのGTウイング・4本出しマフラー・ナンバープレート `所沢 330 さ 20-26` が歪みなく描画
  - `04_outer_4km_5m_seam.png`：`roadMinusGround: +0.065m`, `roadMinusTerr: +0.36m`, `greenDup: false`、マットチャコール舗装＆クリアコート車体確認
- SWキャッシュ検証（`scripts/route_qa.py cache`）：`game-tokorozawa-drive-v4`（`1.3.0`, `167` files, `lazyBin: true`）PASS
- **残したこと（軽微な仕上げ候補）**：`02_seibu_kyujo_hill_day.png` 左側の急坂ガードレール継ぎ目で `pitch` の傾き方向がわずかに階段状に見える箇所あり（次回 `pitch` 符号を微調整するとさらに滑らか）。
- **未確認**：iPhone実機での表示・操作・ストリーミング・走行FPS

### つまずいた点・解決
- **BOB `.pipe` 構文**：`def` はワンライナー（`def f(x) = expr`）、`deform` は `deform(noise, ...)` を使用。ホイールハウスライナーが円盤状にタイヤを塞いでいたため、車体内側 `x=±0.61` の壁に変更。
- **遠方セルの `InstancedMesh` カリング**：原点から 5.6km 離れた `-5_-4` セルのプロップが既定 `frustumCulled = true` で消えていたため、`frustumCulled = false`＋`computeBoundingSphere()` を設定。
- **路面クリアランス判定**：`cityRoads` 内の重複セグメントや急カーブ内側でガードレールが食み出さないよう、単体テストで厳密に `gap >= 0.45m` を検証して修正。
- **マットアスファルト＆杉の色味**：初回QAで白光りした路面と淡いミント色の杉を、低コントラスト濃グレー舗装（`roughness: 0.96, envMapIntensity: 0.10`）と深い常緑杉パレット（`#1e3c20`〜`#31592b`）へ再調整。

## 2026-12-29 · v1.2.0（SW `v3`）

### やったこと
- **景観重視のミニマルUI化＆右上の小さいメニューへの統合**
  - 通常ドライブ画面（メニュー閉じ時）に表示する要素を「3D景観・左上ミニマップ・右上 `☰` ボタン（38×38px）・左下極小透かし数値（`km/h  m  %`）」のみに絞り込み。空飛行モード時のみ右下に極小の `▲`/`▼` アイコンボタンを表示。
  - 徒歩/車/空・区画図・球場前の坂・美原町・爆破・復元/修理・時間帯・消音・工房へ戻るをすべて右上の `#k3-menu-panel`（幅 `214px`）へ集約。
  - `js/road-map.js`：左上隅（`top: max(10px, ...)`）へ配置を詰め、余白を解消。
  - `js/city-plan.js`：区画図ボタンの差し込み先を `#k3-menu-plan-slot` へ変更し、モーダル終了時のフォーカス戻り先を `#k3-menu-btn` に変更。
  - `js/scene-controller.js`：`render()` に第4引数 `showBlastPreview = false` を追加し、メニューを開いている時だけ3D着弾リングを表示（計算自体は維持）。
  - `js/index.js`：`setMenuOpen()`・メニュー外タップ/ESC/移動操作での自動クローズを追加。`spectate` のメニュー閉じ時はクロスヘア・通知トースト・破壊棟数ピルを非表示化。タイトル画面もサブ説明文を省いて簡潔化（`所沢ドライブ 3D`）。
  - `css/konbini3d.css`：ミニマルHUD・コンパクトメニュー・極小空ボタン・半透明タイトルカードのスタイルを追加し、狭幅時の `#k3-plan-btn` 絶対配置を上書き削除。
- **バージョン・キャッシュ更新**
  - `sw-assets.js` を `v3` / `1.2.0`、`js/engine.js` の `GAME_VERSION` を `'1.2.0'`、`index.js` / `scene-controller.js` の関連 `?v=` を `36` へ統一。
  - `tests/terrain-5m.test.mjs`・`scripts/terrain_5m_qa.py`・`scripts/cache_qa.py` を `v1.2.0` / `?v=36` へ同期。

### 検証結果
- 単体テスト：`node --test --test-concurrency=1 tests\*.test.mjs` → **98/98 PASS**
- 実ブラウザQA（PC Chromium、`scripts/terrain_5m_qa.py`）：
  - `01_hub_new_card.png`：工房ハブに `v1.2.0` 表示を確認
  - `02_seibu_kyujo_hill_day.png`：`9 km/h  113.3m  -5.8%`、`menuHidden / crossHidden / noticeHidden / hitsHidden` すべて `true`
  - `05_compact_menu_open.png`：パネル `214×265px`、区画図内包、爆破ボタン無料・有効を確認
  - `03_mihara_drive_day.png`：ワープ後のメニュー自動クローズ・全不要要素非表示を確認
  - `06_mobile_portrait_clean.png`：`390×844` 模擬画面でマップ・`☰`・左下数値に重なりなしを確認
  - `04_outer_4km_5m_seam.png`：`roadMinusGround: +0.065m`, `roadMinusTerr: +0.36m`, `greenDup: false`
- SWキャッシュ検証（`scripts/route_qa.py cache`）：`game-tokorozawa-drive-v3`（`1.2.0`, `159` files, `lazyBin: true`）で旧 `v1` 自動パージを確認
- **未確認**：iPhone実機での表示・操作・ストリーミング・走行FPS

### つまずいた点・解決
- `css/konbini3d.css` が CRLF と LF 混在ファイルだったため、Python で元改行を保ったままピンポイント置換して適用。
- `scripts/cache_qa.py` に `gameVersion == '1.1.0'` と `engine.js?v=35` が直書きされていたため `1.2.0` / `v=36` に更新して再検証した。

## 2026-12-29 · v1.1.0（SW `v2`）

### やったこと
- **4km外周（500〜2,000m）の車のめり込み修正**
  - 原因：5mセル（`0_0`, `0_-1`, `-1_0`, `-1_-1`, `-2_0`, `-2_-1`）のロード完了で `getUnifiedGroundY` が5m実標高へ下がった後も、既存の静的メッシュ（`mihara_outer_ortho_terrain`・`mihara_outer_roads`・`mihara_outer_road_lines`・`avenue` の `minor_roads`・`placeholder-houses`・`mihara_outer_beacons`）が古い100m粗標高のまま残っていた。
  - `js/terrain-5m.js`：`isInsideDetailed1km` を `isCoveredBy4kmOrtho`（`[-2..1]^2`）へ広げ、±2km内の緑メッシュ二重描画を停止。`onCellReleased` を追加。
  - `js/avenue.js`：`refreshRoadHeights()` を追加し、常駐 `r*` ページの `minor_roads` 頂点を再追従。
  - `js/placeholder-houses.js`：`syncGround()` を追加し、壁・屋根のインスタンス行列を実標高へ追従。
  - `js/mihara-town.js`：`mihara_outer_ortho_terrain` を `200×200`（`-0.22m`）、`mihara_outer_roads` を `6m` 分割（`+0.045m`）化し、5mセルのロード／解放時および `outerReady` 直後に `syncOuterMeshesForRegion()` で全外周メッシュを同期。
  - `js/city-roads.js`：`depressCoarseMajorInCell()` を追加し、5mセル内の旧200m `city_major_roads` / `city_major_lines` を沈めて浮きを防止。
- **破壊・復元のコスト＆クールダウン完全撤廃**
  - `js/engine.js`：`BLAST_SPECS`（徒歩／車／空すべて `cost: 0, cooldown: 0`）・`RESTORE_COOLDOWN = 0` に変更し、`canBlast()` / `consumeBlast()` / `canRestore()` / `consumeRestore()` を無制限・即時実行に簡素化。
  - `js/index.js`：ドライブ／見学中（`spectate`）は `⭐100%` と `¥` 表示を隠し、`💥 爆破` ボタンと `町を復元` ボタンから金額・待ち時間表示を撤去。
- **僕アルバイト由来のテロップ・通知・マーカー・背景効果音の抑止**
  - `js/engine.js`：開始通知を `'🚗 所沢ドライブシミュレータ'`、店舗前復帰を `'🏪 美原町へ戻りました'` に変更。
  - `js/index.js`：`spectate` 中は `#k3-shout`（`'お客様は神様じゃねぇ！'` 等）を常に非表示にし、店員撃退・侵入・会計・レジ・片付け等の店舗通知および背景効果音（ドアチャイム・殴打・レジ・花火等）を抑止。車の衝突・クラクション・建物崩壊音は維持。
  - `js/scene-controller.js`：`getProjectedMarkers()` で空飛行（`alt > 25m`）のランドマーク以外の店員・会計待ち・迷惑客マーカーを非表示化。
- **バージョン・キャッシュ更新**
  - `sw-assets.js` を `v2` / `1.1.0`、`engine.js` `GAME_VERSION` を `'1.1.0'`、内部 `?v=` を `35`（`terrain-5m.js` は `2`）へ更新。共有ハブファイルおよび `konbini-3d/` は無変更。

### 検証結果
- 単体テスト：`node --test --test-concurrency=1 tests\*.test.mjs` → **98/98 PASS**（無制限破壊・即時復元テストおよび `placeholderHouses.syncGround` テスト追加）
- 実ブラウザQA（PC Chromium、`scripts/terrain_5m_qa.py`）：
  - `04_outer_4km_5m_seam.png`（`x=584.9, z=11.3`, 標高 `68.27m`）：`roadMinusGround: +0.065m`, `roadMinusTerr: +0.36m`, `greenDup: false` — 車体後部バンパーまで舗装路上に cleanly 接地し、めり込み解消を確認
  - `03_mihara_drive_day.png`：`blast: {'text': '💥 爆破 (4棟)', 'disabled': False}`、`shoutHidden: true`、`noticeText: ''`、`ratingHidden: true`、`salesHidden: true`（`🏪 美原町へ戻りました` のみ表示、テロップ・店員通知なし）
  - `02_seibu_kyujo_hill_day.png`：`8km/h · 113.3m (-5.8%) 🏚️0`、`💥 爆破`（無料・即時）で急坂中央に接地
- SWキャッシュ検証（`scripts/route_qa.py cache`）：`game-tokorozawa-drive-v2`（`1.1.0`, `159` files, `lazyBin: true`）で旧 `v1` の自動パージを確認
- **未確認**：iPhone実機での描画・ストリーミング・走行FPS

## 2026-12-29 · v1.0.0（SW `v1` / ハブ `studio-shell-v245`）

### やったこと
- **別ゲームへの移管・工房ハブ新規登録**
  - `konbini-3d`（`v4.13.1`）をそのまま残しつつ、ドライブシミュレータを独立フォルダ `tokorozawa-drive/` へ分離。
  - 共有ハブ4ファイル（`sw.js`、`common/js/games-registry.js`、`index.html`、`common/js/app.js`）に `tokorozawa-drive`（「所沢ドライブシミュレータ 3D」、`sandbox` セクション）を追加し、`SHELL_VERSION` を `v245` へ更新。
  - タイトル画面をドライブ主役の構成に変更（「🚗 美原町からドライブ開始」「⛰️ 西武球場前の急坂を走る（5m実地形）」「✈️ 空から所沢を見る」）。HUD上部に `速度・絶対標高(m)・勾配(%)` を常時表示し、ドライブ中にワンタップで移動できる `⛰️ 球場前の坂` ボタンを追加。
- **第1段階：公式PNG標高タイル（DEM5A）ベイク（優先16セル）**
  - `scripts/bake_terrain_5m.py` を作成し、国土地理院 `dem5a_png`（z=15）40枚を取得（全16セル有効画素 **100.0%**、境界シーム誤差 **0 cm** / 16組）。
  - 西武球場前・狭山湖（6セル）、美原町・新所沢・航空公園（6セル）、所沢駅・西所沢駅（2セル）、東所沢駅周辺（2セル：`(-2,4), (-1,4)`）を各 `80,802 B`（`201×201` Int16 LE）で出力。
  - 報告画像 [elevation_slope.png](../docs/review/terrain/elevation_slope.png) と比較JSON [terrain_report.json](../docs/review/terrain/terrain_report.json) を生成。
- **第2段階：5m地形ストリーミング基盤（`js/terrain-5m.js`）**
  - 進行方向優先ロード、未ロード辺28mスムーズブレンド、1km詳細コア外側の標高・傾斜陰影メッシュ描画を実装。
- **第3段階：西武球場前 急坂の道路追従（`js/city-roads.js`）**
  - `refreshCellFor5m(key, gx, gz)` を追加。5mセル到着時に粗い `city_ground_*` を非表示にし、細街路および該当セルの幹線道路を `6 m` 分割で実地形の坂へ再追従。
- **第5段階：坂道走行物理＆頂上見通しカメラ（`js/drive.js` / `js/scene-controller.js`）**
  - `computeRoadGrade` と `-9.81 * grade * 1.15` の勾配加速・減速、停車ブレーキ時の坂道ホールド、前方 `18 m` 参照の追従カメラピッチ調整を追加。

### なぜ
- 「僕、アルバイトォォ！3D」とドライブシミュレータの責務を分け、工房から直接ドライブ起動できるようにしつつ、所沢市の実地形（特に西武球場前の急坂や東所沢の起伏）を体感できる土台を作るため。

### 検証結果
- 単体テスト：`node --test --test-concurrency=1 tests\*.test.mjs` → **97/97 PASS**（新規 `tests/terrain-5m.test.mjs` 含む）
- 実ブラウザQA（PC Chromium、`scripts/terrain_5m_qa.py`）：`pageErrors: []`（404エラー15件はスパースワークツリーに別ゲーム15本が存在しないためのハブ由来で、`tokorozawa-drive` 由来の404は0件）。
  - `01_hub_new_card.png`：ハブ「オープンワールド（3D試作）」に **所沢ドライブシミュレータ 3D v1.0.0** のカード表示を確認
  - `02_seibu_kyujo_hill_day.png`：西武球場前の急坂（`-4274.1, -3708.2`、標高 `113.3m`・勾配 `-5.7%`）の舗装路中央に接地し、白線・中央破線・狭山丘陵の稜線までクリッピングやちらつきなく描画
  - `03_mihara_drive_day.png`：美原町（`71.6m`・`±0.0%`）で屋内迷惑客トーストを抑止、昼の街並みと `⛰️ 球場前の坂` ボタンを確認
- SWオフラインキャッシュ検証（`scripts/route_qa.py cache`）：`game-tokorozawa-drive-v1` / `studio-shell-v245` / `game-konbini-3d-v34` が共存、`159` ファイル、`lazyBin: true` を確認
- **未確認**：iPhone実機でのメモリ使用量・ストリーミング体感・走行FPS

### つまずいた点・解決
- **東所沢駅のセル座標**: 初期候補 `(-1, 5)` を確認したところ、実際の `東所沢駅 (35.7945, 139.5142)` は `local=(-1033.1, 4913.3)` → セル `(-2, 4)` に位置していたため、`(-1, 5)` を `(-2, 4)` に差し替えて再ベイクした。
- **西武球場前の初期スポーンと路面重なり**: 初回QAで `(-4754, -3228)` が駅脇の草地だったため、実在8m舗装路の連続急坂 `(-4274.1, -3708.2, yaw=0.748)` へ移動し、地形視覚メッシュを `-0.38m` に下げつつ5m等高線ニュアンスを追加、幹線オーバーレイを `+0.24m`・白縁線を `+0.31m`（`polygonOffset` 付き）へ引き上げて解消した。
- **単体テストの既定値互換**: `engine.js` の初期 `timeOfDay` を `'noon'` に変えたところ既存テストが期待値 `'evening'` で落ちたため、`engine.js` 側は `'evening'` を保ち、UI起動時（`js/index.js`）に `'noon'` を設定するよう整理。
