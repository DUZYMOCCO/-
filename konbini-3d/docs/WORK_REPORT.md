# 僕、アルバイトォォ！3D — 作業報告（WORK_REPORT）

## v4.19.0 / v40: Metal Tank sky

Reused the Metal Tank field dome shader, cloud grain, twilight palette and painted night WebP. The four Tokorozawa time presets select 06:15, 12:00, 18:39 and 22:00 in the source sky. The previous dome and geometric cloud layer are replaced; street lights, fog, vehicle reflections and game rules keep their existing settings. No salt-lake terrain or water effects are imported.

PC Edge: four presets, standard chase camera, driving, and portrait flight entry verified. Fixed-view before/after showed one fewer draw call at all four times; this is not a mobile frame-time measurement. Node suite: 109 passed.

## 2026-12-29 - v4.18.0 / v39: Tokorozawa vehicles

Ports the three car bodies, wheel bake, traffic LOD, and parked inspection from the separate v4.4.0 experiment onto v4.17.0. Uses the current r188 renderer, road grade, crash, traffic collision, and store systems. The [original experiment comparison](vehicles-v440.jpg) shows the source art, not the merged build.

- PC Edge: all three cars, parked inspection, resume acceleration (50 km/h), portrait controls, return to walking. No page/console or HTTP errors. Node: 109 passing. Phone hardware and sustained performance were not measured.
- Reuse the material recipe independently of this vehicle shape: clearcoat over fine MatSynth roughness/normal maps, separate reflective glass, and a small wheel-face bake from BOB/Poly Haven. For a worn vehicle, keep the body paint less glossy and the stronger reflections local to glass and bare metal.


## 2026-12-29　v4.17.0 / v38　女性同僚の金属バット装備＆「カキーン！」打球音実装

- **やったこと**:
  1. `js/engine.js`（`GAME_VERSION = '4.17.0'`）：`COWORKER_ROSTER` と `_createClerkEntity` に `weapon`（女性 `minami`/`haruka`＝`'bat'`、男性 `genta`/`ren`・見学オート＝`'hammer'`）、`nuisancePriority`（ミナミ・ハルカ＝`'secondary'`）、`nuisanceActingOnly` を追加。`_tryClerkChaseNuisance` を切り出し、本務が空いたときに店内迷惑客をバットで一閃。バット撃退時は高確率 `78%` で放物線ホームラン（`'launched'`）＋`BAT_SHOUTS`＋`punchHit.weapon = 'bat'`＋`⚾ …がカキーンと撃退！`。
  2. `js/character-rig.js`：共有ジオメトリによるアルミ金属バット 3D モデル（黒グリップ・ノブ・高メタリック銀バレル・先端キャップ・パーソナルカラー帯）を追加。箱抱え中は `clerkWeaponProp` を非表示化。スイング時は野球の水平フルスイングアニメーションを再生。
  3. `js/sfx.js`：`playBatCrack()` を新規エクスポート（`punch_baki` 硬質アタック＋アルミバットの非整数倍音 `2160/2194/3490/4820 Hz`＆34Hz うなり金属共鳴）。
  4. `js/scene-controller.js` / `js/index.js`：`spawnHitBurst(..., isBat)` で白銀×水色×金の 18 粒スパーク、マーカー `· バット撃退！`、イベント分岐 `ev.weapon === 'bat' ? playBatCrack() : playPunchHit(...)` を接続。`sw-assets.js`（`v38` / `4.17.0`）、`scripts/cache_qa.py`（旧 `v37` パージ）、`tests/coworker.test.mjs`、`scripts/coworker_qa.py`（`06_minami_bat_swing.png` 追加）を更新。
- **なぜ**: ユーザー要望「女性の同僚はバット。カキーンといい音がする」を実現し、ミナミとハルカに爽快な武器個性とホームラン撃退演出を与えるため。
- **検証結果（PC Chromium）**:
  - `node --test --test-concurrency=1 tests/*.test.mjs`：**107/107 合格**。
  - `node -e "import('./js/character-rig.js')"`：`rig ok`。
  - `python -B -X utf8 scripts/route_qa.py cache`：**合格**（`game-konbini-3d-v38` / `4.17.0` / 159ファイル・旧 `v37` 削除確認）。
  - `python -B -X utf8 scripts/coworker_qa.py`：**合格**（エラー 0、`02_minami_register.png`・`06_minami_bat_swing.png`・`04_haruka_restock.png` 目視確認）。
- **つまずいた点**:
  - `character-rig.js` 編集時、既存の `updateHumanRig` 内の古いデッドコピー（`else if (cust.kind === 'clerk')`）にも置換が当たって括弧が不整合になり、`route_qa.py cache` で `SyntaxError: Unexpected token 'export'` を検出 → デッドブロックを除去し、`createHumanRig` の `litterer` 閉じ括弧を補って解消。
- **残したこと**: **iPhone実機検証は未実施**（実機での「カキーン！」音量バランスは要確認）。

## 2026-12-29　v4.16.0 / v37　同僚AI店員4タイプ共同勤務＆役割協調システム実装

- **やったこと**:
  1. `js/store-layout.js` に同僚待機スポット（`coworkerRegister` / `coworkerFloor` / `coworkerAisle`）を追加し、全5インポーターの `store-layout.js?v=37` を統一。
  2. `js/engine.js`（`GAME_VERSION = '4.16.0'`）に男女4タイプの `COWORKER_ROSTER`（ミナミ・ゲンタ・ハルカ・レン）、`getActiveCoworkerProfile` / `setCoworker` / `cycleCoworker`、シフト中の `_stepAiClerk(dt)` 常時駆動、役割分担＆プレイヤー協調ロジック（レジ譲り・至近迷惑客譲り・至近ゴミ譲り・箱持ち中ターゲット棚回避・レンの通路退避）を実装。見学モードは従来通り全能オート店員を維持。
  3. あわせて `_steerClerkToward()` でレジ裏出入口 `(-1.0, -3.95)` 到達時に `clerkInBooth` が `false` のまま同じ地点へ行き続けて止まる既存デッドロックを解消。
  4. `js/character-rig.js` で性別（スカート）・キャップ色／ハチマキ（ゲンタ）・ハンマー有無・ベストアクセント色を反映し、箱抱えポーズの手貫通を解消。`js/scene-controller.js` で `clerkRigUid` によるリグ再生成と状態別マーカー（`· レジ` / `· 撃退へ！` / `· 品出し` / `· 掃除`）を追加。
  5. `js/index.js` / `css/konbini3d.css` にタイトルの相棒切替ボタン `#k3-coworker-btn` を追加。`sw-assets.js`（`v37` / `4.16.0`）、`scripts/cache_qa.py`（旧 `v36` パージ）、新規 `tests/coworker.test.mjs`（6件）、`scripts/coworker_qa.py` を追加。
- **なぜ**: ユーザー要望「自分が働いている時でも同僚のAI店員が1人勤務する。彼または彼女に合わせて働き方を調整する」を実現し、相棒ごとの得意分野に合わせてプレイヤーの立ち回りが変わる面白さを加えるため。
- **検証結果（PC Chromium）**:
  - `node --check konbini-3d/js/*.js`：エラー 0。
  - `node --test --test-concurrency=1 tests/*.test.mjs`：**106/106 合格**（新規 `tests/coworker.test.mjs` 6件含む）。
  - `python -B -X utf8 scripts/route_qa.py cache`：**合格**（`game-konbini-3d-v37` / `4.16.0` / 159ファイル・旧 `v36` 削除確認）。
  - `python -B -X utf8 scripts/coworker_qa.py`：**合格**（エラー 0、`01_title_coworker.png`〜`05_phone_layout.png` 目視確認）。
- **つまずいた点**:
  - `tests/coworker.test.mjs` の初回実行でハルカとレンが `(-1.0, -3.95)` で停止 → `_steerClerkToward()` のレジ裏進入判定を `Math.abs(clerk.z + 3.95) > 0.55 || clerk.x > -0.75` に直して解消。
  - `04_haruka_restock.png` 初回でハルカの両手が段ボール箱の前面を突き抜けていたため、箱位置 `z: 0.28 → 0.34` と肩・肘角度を調整して解消。
- **残したこと**: **iPhone実機検証は未実施**。

## 2026-12-29　v4.15.0 / v36　陳列棚の商品減少＆補充システム実装

- **やったこと**:
  1. `js/store-layout.js` に 4 売場 `SHELF_ZONES`（食品棚・お菓子棚・ドリンク冷蔵庫・弁当棚）、補充箱スポット `SPOTS.restockSupply`（左奥スタッフルーム扉前）、`browseSpots` の `shelfId` と 6 つ目の弁当ケース前スポットを追加。
  2. `js/engine.js`（`GAME_VERSION = '4.15.0'`）に棚在庫シミュレーションを追加：初期在庫 8/8、通常客の購入減＆残数調整＆売り切れ退店（`stockoutCount`, 評判 `-6%`）、自然売れ行き減（下限 1・`spawnTimer < 900` 時のみ）、迷惑客被害（`wrecker` -3 / `shoplifter` -3 / `fridge` -2）、補充箱取得（`pickupRestockBox`）→ 棚補充（`restockShelf`：全回復・`+¥200`・評判 `+4%`）、コンテキスト操作 `getContextHint`/`interact`、見学モード AI 店員の自動補充ルーチンを実装。
  3. `js/store-builder.js` で既存商品 `InstancedMesh`（5バッチ・**追加ドローコール0**）を決定論的ハッシュ順で在庫数に連動表示し、左奥スタッフルーム扉前に 3D 補充ダンボール箱スタック＋脈動リングを追加。
  4. `js/scene-controller.js` に一人称 `carryBoxPivot`、補充完了バースト `spawnRestockBurst`、棚補充＆補充箱マーカー表示、右端オフスクリーンマーカーの見切れ防止クランプ（`Math.min(72, width * 0.2)`）を追加。`js/character-rig.js` に AI 店員の箱抱えメッシュ・歩行／抱えポーズ、`js/sfx.js` に `playPickupBox` / `playRestock` / `playStockout`、`css/konbini3d.css` に `.k3-marker.warn`、`js/index.js` にイベント接続を追加。
  5. `sw-assets.js`（`v36` / `4.15.0`）、`scripts/cache_qa.py`（旧 `v35` パージ確認）、`avenue.js` / `drive.js` / `exterior-scenery.js` の `store-layout.js?v=36` 統一を実施し、新規 `tests/stock.test.mjs`（6件）と `scripts/stock_qa.py` を追加。
- **なぜ**: ユーザー要望「陳列棚の商品はどんどん減っていくので、補充する必要がある。」に応え、レジ・迷惑客撃退・掃除に加えて「売場を守る・補充する」コンビニバイトらしさを強化するため。
- **検証結果（PC Chromium）**:
  - `node --check konbini-3d/js/*.js`：エラー 0。
  - `node --test --test-concurrency=1 tests/*.test.mjs`：**100/100 合格**（新規 `tests/stock.test.mjs` 6件含む）。
  - `python -B -X utf8 scripts/route_qa.py cache`：**合格**（`game-konbini-3d-v36` / `4.15.0` / 159ファイル・旧 `v35` 削除確認）。
  - `python -B -X utf8 scripts/stock_qa.py`：**合格**（エラー 0、`01_depleted_shelves.png`〜`05_phone_layout.png` 目視確認）。
- **つまずいた点**:
  - `store-layout.js?v=36` 更新時に `avenue.js` / `drive.js` / `exterior-scenery.js` の `?v=34` を取り残したことで二重モジュールインスタンスが発生し `drive.test.mjs` 2件が失敗 → 参照を `?v=36` に統一して解消。
  - `browseSpots` を 6 件にしたことで `tests/engine.test.mjs:57` の RNG がずれ 2 人目の客が同時到着して `counterItems` が 4 点になった → 他 sibling テストと同様に `g.spawnTimer = 999; g.nuisanceTimer = 999;` を追加してテストを独立化。
  - `03_carrying_box.png` / `05_phone_layout.png` で右端オフスクリーンマーカーがわずかに見切れたため、水平クランプを `46px → Math.min(72, width * 0.2)` に調整して解消。
- **残したこと**: **iPhone実機検証は未実施**（実機での棚視認性・箱運搬操作・マーカー密度は要確認）。

## 2026-12-29　v4.14.0 / v35　オハナ新所沢 7階 704号室（3LDK＋バルコニー眺望）移植

- **やったこと**:
  1. `tokorozawa-drive` で制作・検証済みの `assets/models/apartment_furniture_bob.glb`（BOB 1.3.3・169.3 KB・20メッシュ）と `js/home-apartment.js` を `konbini-3d` へ移植（`?v=35` 統一）。
  2. `js/home-plan.js` に 704号室定数と `isNearHomeResidence()` を追加、`js/home-residence.js` で `south` 棟 7F 中央ベイ（`f=6, j=3`）を4分割開口＋バルコニー手すり開口し、`buildHomeApartment` を MatSynth PBR（既存 `pbr`）共有でマウント。
  3. `js/mihara-town.js`・`js/store-builder.js`・`js/engine.js`（`GAME_VERSION = '4.14.0'`）・`js/scene-controller.js` を接続。`insideHome` 中の `setTravelMode('drive'|'fly')`・`warpToStore()`・`teleportDrive()`・`focusCameraOnClerk()` で必ず室外へ安全に脱出できるようにした。
  4. `js/index.js` / `css/konbini3d.css` に導線を追加：帰宅完了モーダル `#k3-cm-enter-room`（`🏠 704号室（3LDK）に入る`）、見学モード `#k3-warp-home`（`🏠 家へ`）、玄関付近／室内コンテキスト `#k3-home-enter-btn`（`🏠 704号室へ入る` / `🚪 外へ出る`、`E`/`Enter` 対応）、左上HUDへの部屋名表示。既存のシフト・セダン・破壊・テスト契約はそのまま維持。
  5. `sw-assets.js`（`v35` / `4.14.0` / 159ファイル）、`assets/CREDITS.md`、`tests/home.test.mjs`、`scripts/cache_qa.py`、`scripts/home_qa.py` を更新。
- **検証結果（PC Chromium）**:
  - `node --test --test-concurrency=1 tests\*.test.mjs`：**94/94 合格**（704号室の入退室・部屋名・バルコニー手すり衝突・移動・GLB検証・脱出ルート検証を含む）。
  - `python -B -X utf8 scripts/home_qa.py`：**合格**（`errors: []`、`room704Enter: calls 621 / tris 1077241`、`room704Balcony: calls 566`）。`room_704_living.jpg`・`room_704_balcony.jpg`・`result.jpg`・`phone-layout.jpg` を目視確認し、バルコニーからの視界が外壁に塞がれず綺麗に抜けていること・390×844 縦画面でボタンが崩れないことを確認。
  - `python -B -X utf8 scripts/route_qa.py cache`：**合格**（`game-konbini-3d-v35` / `4.14.0` / 159ファイル・`aptOk: True`・`lazy: True`・旧 `v34`〜`v26`, `v21` パージ確認）。
- **つまずいた点**: `css/konbini3d.css` 末尾への追記時に余分な `}` が1個入ったため、直後の読み込みチェックで検出して除去した。
- **残したこと**: **iPhone実機検証は未実施**（公開サイトで実機確認待ち）。

## 2026-12-29　v4.13.1 / v34　車での建物突入・破壊時のフリーズ徹底解消

- 報告された「車で建築オブジェクトへ突っ込んで破壊するときに大きく固まる」現象をプロファイルし、5つの原因をまとめて解消した。
  1. **初回突入時の同期シェーダーコンパイル停止**: `createDestructionView` と `createCrashView` のインスタンスカラー属性を事前確保し、街ロード完了時および車モデル読込完了時に `warmup(renderer, camera, scene)` で明示的に `renderer.compile()`（iPhone Safari含む）。`crash-view.js` の煙 `SpriteMaterial` も11個→2個へ共用化。
  2. **巨大結合VBOの丸ごと再アップロード**: `collapseVertexSlices` に `pos.addUpdateRange(i0, i1 - i0)` を適用し、崩壊した1棟分の頂点（数百バイト）のみをGPUへ転送。
  3. **3,800件コライダー空間ハッシュの全件再構築（＋0.35秒ごとの再構築＋二重同期）**: `js/store-layout.js` に `bldIndex` と整数セルキーを導入して **`removeTownCollidersByBldId(bldId)`（O(1)差分削除）** を追加。さらに動的瓦礫専用の軽量グリッド **`setDynamicRubbleColliders()`** を分離し、`placeholder-houses` の重複 `syncActiveColliders` を廃止。
  4. **`ram()` パネル生成数過多＆文字列キーGC**: `DestructionSim.ram()` の壁パネル数を最大 `14×6×4=336` 枚から `8×4` ベース（より見応えのある大判スラブ、実測1棟あたり約60〜130枚）へ最適化。`pileGrid` / `rubbleBounds` を整数キー化して文字列GCを排除。
  5. **静止瓦礫の毎フレーム全件GPU転送**: `createDestructionView.sync()` にダーティ判定（`dirtyRubble` / 移動セル / 件数）を導入。
- あわせて、これまで `?v=27` と `?v=31` が混在していた `store-layout.js` / `drive.js` の参照をすべて `?v=34` へ統一し、二重モジュール化を防止。
- **検証結果**:
  - `node --test --test-concurrency=1 tests/*.test.mjs`：**92/92 合格**（新規 `tests/ram-perf.test.mjs` 含む）。
  - `python -B -X utf8 scripts/city_qa.py`：合格。
  - `python -B -X utf8 scripts/route_qa.py cache`：`game-konbini-3d-v34`（`4.13.1` / 157ファイル）合格。
  - `python -B -X utf8 scripts/ram_perf_qa.py`（Chromium実走 75 km/h 突入計測）：
    - 1 kmコア結合GSI建物（`bld_407`）：**`impactMs: 6.1 ms` / `maxMs: 8.5 ms` / `p95Ms: 5.5 ms` / `medianMs: 4.3 ms`**
    - 近場暫定住宅（`ph_0-005_16`）：**`impactMs: 6.8 ms` / `maxMs: 6.8 ms` / `p95Ms: 4.7 ms` / `medianMs: 3.0 ms`**
    - 復元確認（`dest: 0, ph: 0`）、エラー0、崩壊ビジュアル確認（`docs/review/v4-13-1/ram_impact.png`）。
- **残したこと**: iPhone実機での突入確認は未実施。

## 2026-12-29　v4.13.0 / v33　実在鉄道路線の本格3D線路敷設＆Poly Haven級プロシージャルPBR電車

- `v4.12.0` を `origin/main` へ統合・プッシュ（`09d84d65`）した上で着手。
- **Poly Haven級プロシージャルPBRテクスチャ17枚（`scripts/bake_train_pbr.py` → `assets/textures/rail/`、計 312.5 KB）**: `numpy` / `PIL` / `scipy.ndimage` で Albedo + Sobel接線空間ノーマル + Packed ORM（`R=AO, G=Roughness, B=Metalness`）+ 夜間Emissive を生成。
  - **道床・PC枕木（512×512 シームレス）**: 多スケール破砕花崗岩Voronoiバラスト（920石＋鉄粉サビ帯）、PC枕木6本、ボルト付き金属締結クリップ。
  - **西武2000系風クラシックイエロー（1024×512）**: 光沢イエロー塗装＋無塗装ヘアラインステンレス両開き4扉＋丸みのあるアルミ窓枠＋開閉警戒シール＋LED側面表示（`急行 新宿`）＋雨垂れウェザリング。
  - **西武30000系風スマイルトレイン（1024×512）**: 異方性ブラッシュドステンレス地肌＋青〜緑グラデーション帯＋`各停 所沢` LED表示。
  - **前面運転台・屋根防滑・夜間客室発光**: パノラマ運転台ガラス・ワイパー・貫通扉・`急行 所沢` LED・前照灯/尾灯、屋根の防滑歩廊とパンタグラフ煤汚れ、夜の暖色客室発光。
- **本格3D線路＆マルチ路線PBR電車（`js/railways.js`）**:
  - 既存の平面グレー帯を置き換え、1km・4km・所沢市全域の鉄道路線（約45 km）へ **バラスト台形道床・PC枕木・1,067 mm狭軌複線4本の高金属鋼製レール（`metalness: 0.88`）・架線柱・架線** を敷設。
  - 面取り屋根・冷房装置2基・シングルアームパンタグラフ・床下VVVF機器・2台車8輪フランジ車輪（レール上面 `y=0.30m` 接地）・前照灯路面ビームを備えた **6編成・32両**（西武新宿線2編成×6両＋外周4路線×5両）を、`InstancedMesh` で低ドローコール描画（**線路沿い `calls: 103〜109`**）。前後台車の2点サンプリングで勾配にも滑らかに追従。
- **実画像チェックと改善**: 生成直後の `track_ballast_albedo.webp` の石粒を細かく・PC枕木に微細コンクリート肌とボルトを追加して写真調へ改善。初回のブラウザ実画像確認でスマイルトレインのパンタグラフ集電舟が上腕先端から前へずれていた点を検出し、肘〜集電舟を正確に接合＆枕木間隔を微調整（`/3.4`）して再撮影で確認。
- **検証結果**:
  - `node --test --test-concurrency=1 tests/*.test.mjs`：**90/90 合格**（新規 `tests/railways.test.mjs` 含む）。
  - `python -B -X utf8 scripts/city_qa.py`：合格。
  - `python -B -X utf8 scripts/route_qa.py cache`：`game-konbini-3d-v33`（`4.13.0`、157ファイル・鉄道テクスチャオフライン読込）合格。
  - `python -B -X utf8 scripts/railways_qa.py`：全6編成の走行前進（`26.7〜29.3 m`）、エラー0、4枚の実画像確認（`docs/review/v4-13/`）。
- **残したこと**: 駅舎・ホームの3D造形（新所沢駅・航空公園駅・所沢駅・東所沢駅等）は次フェーズ。iPhone実機検証は未実施。

## 2026-12-29　v4.12.0 / v32　近場の破壊可能な暫定住宅（規格v1・夜照明）＆ セブン-イレブン 所沢市民体育館前店

- 分離版 `9d370b9a`（`v4.11.0`）から開始。
- **ランドマーク＆暫定オブジェクト差し替え規格（v1）**: `js/landmark-spec.js` と `docs/LANDMARK_SPEC.md` を新設。`SPEC`（`schema`, `id`, `name`, `category`, `center`, `footprint`, `replaces.{gsiLots, planBlocks, houseIds}`, `apron`, `driveway`, `mapPin`）で登録するだけで、①1 kmコアGSI区画置換、②暫定住宅の自動除外（ID／街区キー／占有矩形）、③通りの縁石カット＆植栽退避を自動適用できる。
- **近場の暫定住宅（破壊・復元・昼夜窓照明）**: `scripts/bake_placeholder_houses.py`（標準ライブラリのみ）で、詳細1 kmコア外側の近場計画街区（半径1,050 m・224街区）から道路・鉄道・コアへ食い込まない **1,100棟** を `assets/map/placeholder-houses-near.json`（38.6 KB）へ焼き付け。`js/placeholder-houses.js` が **3ドローコール**（壁A・壁B・切妻屋根 `InstancedMesh`）で描画し、昼は消灯窓・夜は暖色点灯窓へ自動切替。全1,100棟に安定ID（`ph_<blockKey>_<nn>`）を付与し、`DestructionSim` による爆破・瓦礫飛散・焦げ跡・復元へ完全統合した。
- **セブン-イレブン 所沢市民体育館前店（出発点クオリティ・規格v1参照実装）**: `js/seven-eleven.js` を新設し、所沢美原総合病院西側のGSI区画（`1639`, `1646`）を置換。白地に橙・緑・赤の3色ストライプ看板、ロードサイド大型ポール看板（`7 ELEVEN` / `酒` / `たばこ` / `セブン銀行 ATM` / `P`）、自動開閉スライドガラスドア、ガラス越しのフル3D内装（レジ・ホットスナック・セブンカフェ2台・ゴンドラ棚・飲料冷蔵ケース・弁当ケース・マガジンラック・ATM）、自販機・ゴミ箱・のぼり・車止め・ボラード・駐車車両2台、通りから進入できる舗装駐車場、昼夜ライティングを実装。運転地図に `7` ピン、上空表示に `🏪 セブンイレブン` を追加。
- **実画像チェックと改善**: 初回撮影で ①ファサード看板の `SEVEN-ELEVEN` が右ストライプへわずかに重なっていた点、②静的箱の個別描画で `calls: 397` になっていた点、③撮影画角からポール看板が外れていた点を検出。看板白抜き幅・`maxWidth` 調整、静的箱の材質別バッチ化（**`397 → 265` ドローコール、-132削減**）、夜間の店内・暫定住宅窓の暖色輝度調整、3/4画角への更新を実施し再撮影で確認。
- **検証結果**:
  - `node --test --test-concurrency=1 tests/*.test.mjs`：**87/87 合格**（既存80＋新規7）。
  - `python -B -X utf8 scripts/city_qa.py`：エラー0。
  - `python -B -X utf8 scripts/route_qa.py cache`：旧 `v31` 等を破棄、`game-konbini-3d-v32`（`4.12.0`、139ファイル）オフライン確認。
  - `python -B -X utf8 scripts/seven_and_houses_qa.py`：通り（`z=16`）からセブン駐車場（`z=-1.67`）への進入確認、昼夜5枚のスクリーンショットを `docs/review/v4-12/` に出力し全枚実視確認。暫定住宅の爆破（4棟崩壊・焦げ跡4・瓦礫151）→復元（`destroyed: 0`）確認。近場住宅ビューは **`calls: 86`**。
- **残したこと**: 暫定住宅はまず近場1 kmリング（±1,080 m）のみ配置（4 km外側や全市への展開・個別ランドマークへの順次差し替えは今後）。iPhone実機検証・プッシュは未実施。ローカルコミットで保存。

## 2026-12-29　v4.11.0 / v31　所沢市全域の道路・標高整備＆ドライブ対応

- 分離版 `d99f33b9` から開始。プッシュ前に、従来の4 km四方（`±1,960m`）の外側へ広がる所沢市165町丁全域（`X ∈ [-5800, 4100], Z ∈ [-7100, 7700]`）を実際に車でドライブできるよう道路・鉄道・標高を整備した。
- **`scripts/bake_city_roads.py`（標準ライブラリのみ・Shapely 不要）**: 国土地理院 `optimal_bvmap-v1` z=14（41タイル）＋ `dem` z=14（80タイル）から `assets/map/city-roads/index.json`（**232.2 KB**：幹線 **5,112本**・鉄道 **264区間**・主要駅17地点・200m標高 `52×76`）と、1 km単位のオンデマンドセル **119個**（最大 **28.2 KB**、計 1,050.1 KB）を焼き付け。
- **`js/city-roads.js` 新設＆4 kmシームレス接続**: `blendCityElevation`（`1,860〜2,000m` smoothstep）で標高段差を解消し、`mihara_horizon_skirt` を 26 km へ拡大。常駐幹線／中央破線／鉄道（3ドローコール）＋周辺 1 km セルの地面＆細街路ストリーミング（同時通信2本・遠方自動解放）。運転ミニマップ・上空ランドマーク・区画図ラベルに所沢駅・東所沢駅・西所沢駅・狭山ヶ丘駅・武蔵藤沢駅・西武球場前駅を統合。
- **区画図「車で行く」＆ `WORLD_BOUNDS` 拡張**: `js/store-layout.js`・`js/drive.js`・`js/engine.js` を非対称全市範囲へ拡張し、`teleportDrive` を追加。区画図ダイアログから任意の町丁・地点を選び **`車で行く`** ボタンで最寄り道路へ即座に発進可能に。
- **検証結果**:
  - 構文チェック全JSエラーなし、`node --test --test-concurrency=1 tests/*.test.mjs`：**80/80 合格**（既存77＋新規3）。
  - `python -B -X utf8 scripts/city_qa.py`：エラー0、スマホ縦横レイアウト確認。
  - `python -B -X utf8 scripts/route_qa.py cache`：旧キャッシュ（`v21`, `v26..v30`）破棄、`game-konbini-3d-v31`（135ファイル・`4.11.0`）オフライン確認。
  - `python -B -X utf8 scripts/city_roads_qa.py`：4 km境界連続走破 **`maxStep: 0.021m` / `stuck: 0`**、所沢駅（`calls: 89`, `mapRoads: 14,012`）・東所沢一丁目（「車で行く」ボタン経由、`calls: 89`, `mapRoads: 14,237`）・狭山ヶ丘駅（`calls: 83`, `mapRoads: 12,464`）・上空（`calls: 541`, `loaded: 64, evicted: 45`）を実視確認。
- **つまずいた点**: 初回撮影で ① `city_major_roads` が `ready = true` 前に構築されて 0 m 標高になっていた点（東所沢で空中に浮き狭山ヶ丘で埋没）、② `pushQuad` の三角形巻き順が `-Y` 向きで背面カリングされていた点を実画像で発見。両方修正し、`city_ground` も `24×24`・`-0.22m` へ余裕を持たせて全地点でアスファルト・破線・地形の正常描画を確認。
- **残したこと**: 4 km 外側は道路・鉄道・標高・草地のみの整備（建物・信号・並木の設置は今後の区画制作フェーズ）。iPhone実機検証・プッシュは未実施。ローカルコミットで保存。

## 2026-12-29　v4.10.0 / v30　所沢市全域の街区割り

- 分離版 a72a0b40 が出発点。空白のままだった地域を今後作り込めるよう、国勢調査の町丁・字と国土地理院の道路・鉄道等から165区域、3,636街区を製図した。[図面](review/city/city-plan.svg) ・ [町名別集計](review/city/areas.csv) ・ [出典と加工](../assets/CREDITS.md)
- 見学の区画図に町名選択、現在地、拡大縮小、街区番号と進捗を実装。既存の詳細地図に建物がある118街区、建築予定1,044街区、広域計画2,474街区を区別。地面には近くの建築予定線だけを重ねた。建物の新設と移動範囲の拡張は今回の対象外。公園・緑地等を含むゲーム用の仮割り。
- 当初は座標の丸めで境界に隙間や重複が出た。町境は共有辺を一緒に簡略化し、道路や隣の街区に重なる部分は再調整。出力を再読込して不正な図形0、街区同士の面積重複0、4 km内の道路・鉄道6,751件の確保範囲への食い込み0を確認。幅はゲーム用の推定値。検査は平面図形に対して行った。
- 既存73件と追加4件のテストが全て合格。PC Chromiumで店前から区画図を開き、タッチ操作の再現で美原町一丁目 027001-007 を選択。ドラッグ・ホイールと東所沢一丁目への切替、390×844と844×390の表示、上空の予定線、運転再開と出勤時の消去、終了時の解放を確認。[実行記録](review/city/qa.json) ・ [上空の予定線](review/city/ground.jpg)
- 地図データのファイル容量は町境174,385 B、近隣270,525 B、広域448,107 B。単体版は見学開始地点の走行開始まで区画JSONの要求0。ハブのSWはv30で133件を事前保存。旧キャッシュからの移行、オフライン時の町境・近隣の読込、初回取得後の広域の再読込を[確認](review/v30-cache.json)。iPhone実機・広域の現地照合・全道路の走行は未確認。公開・プッシュなし。

## 2026-12-29　v4.9.0 / v29　所沢北高校前

- 分離版 31f2dd5d から開始。正門と上空を同じ視点で記録。マンション風の一体建物になっていた場所に、校舎の並びと中庭、白いひし形の外壁、階段、ロータリー、フェンス、屋根付き駐輪場、体育館、グラウンドを作った。学校名を運転地図と上空表示で識別できるようにした。外観用の固定物として扱う。[比較画像](review/kita/index.html)
- PC Chromium 960×540 で昼と夕方を確認。最初は全開で一般車に追突。交通を残して約33 km/hで走り、通りの約233 mで損傷・建物破壊とも0。徒歩では正門を通過して中央の植え込みで停止、校名板側では塀で停止。町の復元の前後で固定判定115個を維持。上空ラベルとシフト終了後の帰宅、到着後の見学再開も確認。学校部分は近景64,426三角形、共有の街路樹は別集計。実機の性能は未計測。[記録](review/kita/qa.json)
- Node 73件合格。v21、v26、v27、v28を含むキャッシュをv29に更新し、オフラインで129ファイル、Three.js r188とローダーを確認。[更新確認](review/v29-cache.json)。公開・pushなし。

## 2026-12-29　v4.8.0 / v28　美原町の帰り道とオハナ新所沢

- 分離作業場所の v4.7.1 と eab5f6a5 の差を確認。先に後者の店内・見学の挙動と既存試験を 28132ce9 に反映し、64件の合格を確認した。開発元の未コミット作業、他ゲーム、ハブは変更していない。公開・pushなし。
- 病院の隣にあった一律の高さの外観を、3棟の段差、縦長の窓、淡い手すりとタイル、共用玄関と植え込みに置換。植栽は既存の道路除外を通す。目的地の消失を防ぐため、この建物は破壊対象から外した。棟別の階数や玄関の位置は推定。[出典・加工記録](../assets/CREDITS.md)。
- 通常終了、店の出入口での途中退勤、10日ごとの自動帰宅を同じ共用玄関に接続。通常終了と途中退勤はクリア数を二重計上しない。車寄せでタイヤが埋まる問題を路面高さの共通化で修正。のぼりと銘板が重なる撮影位置も調整。帰宅中だけ遠端を短くし、車寄せから遠方の店舗内部を描く負荷を抑えた。
- Node 70件合格（既存64、新規6）。PC Chromiumで通常終了→帰宅→徒歩→車での出発、途中退勤→スキップ→同じ日、10日目→スキップ→11日目を確認。玄関で停止し、車寄せからの発進時に損傷なし。ページ・読み込みエラー0件。旧v21、v26、v27を含むキャッシュからv28へ移行し、オフラインで128ファイル、Three.js r188とローダーの整合を確認。
- [記録](review/home/qa.json) は960×540のPC。建物一式は近景70,110三角形、当たり判定44個。収録時のシーン全体は病院前132描画・802,526三角形、車寄せ129描画・714,695三角形、玄関前112描画・718,906三角形。フレームレートとiPhone実機の性能は未計測。縦画面はPCで表示を確認。帰路は場面を切り替えるゲーム演出。[確認ページ](review/home/index.html) ・ [無音の動画](review/home/home.mp4) ・ [キャッシュ](review/v28-cache.json)。

## 2026-12-29　v4.7.1 / v27　店前の交差点、対向車の押し出しと初回描画

[2地点の夕方比較・計測表・各記録](review/drive-fixes/index.html)

- 7d9fa38f から分離版で作業。写真と同じボタン配置の v4.6.1（443c0cdb）を履歴からメモリ上で読み込み、店前の車線上に木を再現。詳細域の道路中心線と代表幅で判定すると、幹の中心が道路に入った木は263本中11本。v4.7.0 では231本中0本だが、店脇の2本は路端から60cm未満で、交差点の拡幅舗装が検査対象外だった。
- 敷地内の例外を廃止し、交差点の舗装と対応する除外範囲を道路生成時に登録。店脇の木・生垣、車道に出た電柱・信号・ガードレールの位置を調整し、表示と判定を揃えた。230本の幹と接地影、当たり判定が一致。路端から60cm以内と交差点の追加舗装に幹は0本。旧版の幹（-16.08,18.37）から最寄り約25cmを68.4km/hで通過、接触0。学校前経由の650.4mと1,026.9mも損傷・転倒・区画読込失敗0。
- 他車に押し出し速度を持たせた。低速の押し合い、端への衝突、壁での停止、車線への復帰速度、復元時の初期化を確認。30・60・144 Hz、自車20・50・70 km/h、正面と1.25mずらした衝突を比較。60 Hzで自車50・対向37.8 km/hの場合、0.5秒後の車線からの変位は正面1.20→2.02m、端1.20→2.34m。ゲーム向けの簡易衝突で、混雑時の連続多重衝突は未評価。
- 初回のWebGLプログラム準備待ち、道路の結合処理の再走査、掛け時計のカバーが視野に入ると街全体を屈折用に描き直す処理が重かった。対応環境で並列に準備し、外灯のデータを共用、時計カバーを反射と半透明で表現。交通路は旧処理と詳細101列→22列、広域1,143列→117列で出力順と全座標が一致した。
- PC Chromium 960×540、ローカルで各版1回の比較。ページ遷移からタイトル検出7.21→2.45秒。地図・自車・木の準備後、車選択と同時に前進し5cm超の移動まで1,038.6→279.5ms。初回フレームを除く続く63間隔のp95は双方17.6ms。昼の再選択は81.2→83.3ms。初回短縮が主な効果。従来の road_qa.py --timing と入力開始条件が異なる。
- Node 60/60、PCで車体損傷・建物破壊・復元・歩行者転倒と復帰を確認。v21とv26を混在させた更新試験で旧キャッシュが消え、v27の126ファイルとオフラインでのr188・起動モジュール読込を確認。比較ページは1100pxと390pxで確認。iPhone実機、画像の撮影地点の厳密な同定、全道路の走破は未検証。店内進行・操作、メタルタンク、元作業場所は変更なし。公開・pushなし。

## 2026-12-29　v4.7.0 / v26　店から学校前と住宅街を回る道路

- 分離版 konbini-astra-block-430 の 14865441 から作業。地図や3D基盤を維持し、現行の地理院データを再加工。利用者の参照レポートから、出典分類、幹線と住宅街の密度差、遠景から近景へ詳細を足す考え方を採用。店内シフト、メタルタンク、元の作業場所には変更なし。公開・pushなし。
- 駐車場用の除外範囲で消えた店脇の道路を復旧。中心線の交差から縁石・植樹帯の開口を求め、道路面、白線、横断歩道を地形に沿わせた。見通しを確認し、並木と案内板が重なる箇所を調整。ゲーム内で案内板など16か所、住宅街の低い塀・生垣・鉢植え108か所を確認。北固定の地図に現在地、進行方向、店、学校、周回を表示。区画全体の先読みを増やさず、広域の細街路を取得した時だけ地図に追加する。
- 斜めの建物の外接矩形が道路を塞いでいた。輪郭を道路から切り戻し、凹み・傾きのある輪郭を帯ごとに判定。中心線上の同じ12,378標本に車幅1.84 m・長さ4.26 mの矩形を置き、元の建物判定との重なり4,701地点が11地点になった。残りは代表幅2.8 mで9地点、4.6 mで2地点。全道路の実走値ではない。
- PC Chromiumで、ゲームの入力を通した連続走行を2コースで計測。発進と合流後を含め650.4 mと1,026.9 m、最高約39 km/h。車の損傷を伴う衝突、転倒、区画取得失敗はいずれも0件。各周回の途中での座標変更なし。長い周回を4倍速・無音27.95秒のMP4にした。[PC検証と4地点比較](review/roads/index.html) はEdgeで動画、等速切替、比較スライダーを幅1050と390で確認。縦画面はPCの表示幅を変えたもの。
- 北寄りの幹線でX=457～589 mを走行し、詳細域から広域へ移行。1/30秒あたりの標高差は最大約5 mm、細街路3区画が読込済み。別試行の計測開始直後に866.6 msのフレーム間隔が1回あった。通常の描画ループを止めずに計り直すと、車選択開始から最初の移動検出まで969.5 ms、うち運転入力後67 ms。入力後30フレームに続く240フレームでp95は16.8 ms、50 ms超0回。ページ遷移からは全地図・車・樹木の待機条件を含め12.96秒。画面を初めて操作できるまでの時間とは異なる。端末別・長時間の性能は未測定。
- Node全56件合格。既存の検証棟用テストではテクスチャ未指定警告が1件。既存のドライブ検証、ラグドールの途中復元、旧キャッシュからv26への移行とオフラインのr188読み込みを確認。ラグドール検証の再走時に対象の人が移動済みで選べなかったため、進入区間と設備の実寸を使って対象を選び直すようテストを修正した。
- 未検証はiPhone実機、全道の走破、現地での照合。外周の建物と街路設備は未整備。看板と植栽などは創作を含む。出典と加工範囲は assets/CREDITS.md に追記した。

## 2026-12-29　v4.6.0 / v25　車と歩行者の物理ラグドール

- 分離ブランチ konbini-astra-block-430 の f1f55bb0 から作業。車上で人が直立する所感と、前版で倒れ方が固定だった点を受け、自車が街の通行人・店外の客に接触した際の転倒を物理計算に変更。元の作業場所、メタルタンク、店内シフトの進行・操作は変更していない。公開・pushなし。
- [cannon-es 0.20.0](https://github.com/pmndrs/cannon-es) のESモジュール346,256 BとMITライセンスをゲーム内に同梱。歩幅や関節の姿勢を受け渡し、16剛体・15関節で接触、自身の手足、複数人の衝突を計算。初期の箱形車体で人が残りやすかったため、傾斜を持つボンネットと屋根、低摩擦の接触材を導入。骨盤に集中していた衝撃を胴体や脚にも配分した。
- 学校の塀と門柱は開口部を残して登録。8 m単位の地形と周辺の判定は共有する。静止後の立ち上がりは着地姿勢から補間する。復帰中の再衝突にも対応。客は入口、通行人は元の経路へ戻る。復元・画面破棄の際は剛体、接続、接触面、転倒状態を破棄する。
- [PC検証](review/ragdoll/index.html) は960×540、30コマ/秒、全220コマの無音映像。学校前は初速41.4 km/h、腰の水平移動4.47 m、接触から起き上がり開始まで1.90秒、歩行再開まで3.00秒。店前は初速42.5 km/h、同3.62 m、1.70秒、2.80秒。拘束点の最大ずれはそれぞれ約2.02 cmと1.53 cm。表示は関節間の長さを保つ。両方で着地音イベントが発生し、自然復帰と途中復元後に人物、剛体、関節、接触面がすべて0。ゲームのブラウザエラーなし。
- Node全43件合格。既存の検証棟テストではテクスチャ未指定の警告1件。追加6件で2体型の関節方向、坂・壁、30/60/144 Hzの一致、手への追加衝撃、70 km/hでの通過、2人同時の衝突と解放、復帰中の再接触を検証。PC Chromiumで既存ドライブ検証も再実行。Edgeでコマ送りと1/4倍速再生を確認した。
- 車と街の当たり判定は簡略形状。交通車だけを原因とする新規転倒、店内での殴打は今回の対象外。iPhone実機での動作、長時間の負荷、多数の同時衝突、音の聴感は未検証。

## 2026-12-29　v4.5.0 / v24　ドライブ見学の衝突と復元

- museのv4.3.0所感を受け、分離版v4.4.0で再現した描画間隔依存を修正。車体の回転矩形と相対移動で接触を求め、法線方向に反発、接線方向に滑らせる。店の入口からの侵入を止め、壁が後ろに来た時のカメラ距離を短くした。
- 衝撃に応じて自車が揺れ、凹み、外装が脱落し、前部の重い損傷で発煙。初回の画面確認で車体全体が裂けたため、GLBの頂点と法線が交互に並ぶバッファを正しい間隔で参照するよう修正。店前の衝突で前半の最大変位0.516 m、後半0 m、復元後は両方0 m。
- 通常棟への突入から半径11 mの爆破呼び出しを外し、対象棟の接触部から共通の壁片を順に放す。最初の試作で瓦礫の堆積に壁高を使ってしまったので、倒れた後の厚さに修正。着地音、残骸の当たり判定、復元を連動。検証棟の段階崩壊と既存のF操作を維持した。
- 店外の人に回避・転倒・復帰、交通車に制動・警笛・押し出し・回転と簡易変形を追加。並木・沿道灯・店前電柱・ガードレール・自販機に形状別の反応と素材別の音を追加した。
- Node全37件合格。固定壁に70 km/hで正面と75度の接触を作り、30・60・144 Hzで判定が一致。PC Chromiumで通常の見学→車→前進、条件を固定した各接触、復元ボタン、通常棟・架空棟の復元を確認。通常棟の残骸判定26個が0個となり、元の判定が復帰。ゲーム音声付き11.8秒の動画、静止画、測定JSONを [衝突検証](review/drive/index.html) に収録。画面・音声を確認した。映像は各場面の初期条件を指定している。
- 未検証はiPhone実機、全街区での多重衝突、長時間性能。通行人は転倒アニメーションで、物理ラグドールは未導入。街路設備は変形まで、駐車車両は固定。作業は分離版だけで公開・pushなし。

## 2026-12-28　v4.4.0 / v23　店から学校、東の街区まで

- 先行192 mで歩行・走行・樹冠・破壊復元を確認し、東へ384 mに拡張。地理院の1 km詳細と4 km広域から道路・標高の基盤を残し、沿道6区画、細街路62区画を必要な距離で追加。天翔は分割方法の考え方だけを参考にした。
- BOB 1.3.3のWindows実行ファイルで、根張り・幹・枝・葉の折れを持つ樹木2種を制作。材質別GLB、3段階表示、PCF木陰、草、生垣、土、砂利を追加。Poly Haven公式CC0と既存のMatSynth出力から512 pxの材質を事前加工。配置は推定。出典は assets/CREDITS.md。
- 交差点を横切っていた歩道と重複道路を修正。看板を隠す電柱、埋もれた横断歩道、約229 m先の斜め建物での見えない衝突を実画面と再走で修正した。
- 架空の展示棟1棟に段階崩壊・素材別発音・残骸判定・遠景簡略化を導入。離脱と再訪、途中復元、再破壊、通常UIを検証。復元直後に2回目の復元を試した最初の検証は既存の2秒CDに阻まれた。待ち時間と戻り値確認を試験側に加え、ゲームのCDを維持した。
- PC実測は初回5.513秒、再読込2.560秒。車走行中央値122描画・601,826三角形、p95 16.8 ms。旧版との差と上限は [評価記録](review/REPORT.md) 参照。従来27件と追加4件が合格。iPhone実機と地元の方による評価は未確認。別作業場所のみ、公開・pushなし。

## 2026-12-28　v4.3.1 / v22　Three.js r188へ移行（1604dc0c）

- 基点622224ffのr170で3地点×昼夕、初回・再読込・移動3種・破壊復元を先に保存。同一カメラでr188へ移行し、WebGLを維持した。GLTFLoaderと2ユーティリティのローカル参照を統一した。
- CapsuleGeometryのUV正面が変わり既存テストが1件失敗。実際の上着を使う形状生成関数を共有し、正面+Zの閾値を維持して27/27合格。オフライン起動時に不足する共通CSSヘルパーをゲーム側リストに加え、旧v21キャッシュ排除後に入口とローダーがr188で揃うことを確認。街の変更は後続の差分。

## 2026-12-28 — v4.3.0 破壊リマスター（muse 破壊レポート全面対応：費用/CD/範囲プレビュー・割れ傾倒＆連鎖崩壊・部位別破片＆焦げ跡・ハンマー照準・カウント＆版統一）
- **やったこと**:
  - **1. 割れ・傾倒→隣棟連鎖崩壊→着地砕け散り→焦げ跡（`js/destruction-engine.js`）**:
    - 建物崩壊を即座に均一破片化する方式から刷新し、元の建物サイズに応じた **2〜4 塊の大型倒壊セクション（`destruct_falling_slabs`：屋根板・外壁スラブ）** を生成。爆心から離れる方向へ傾倒トルクで倒れ込む。
    - 倒壊中の大型塊が隣接する未破壊建物の AABB に接触すると、**1段階までの時間差連鎖崩壊**（`drainChainCollapsed()`、無限ドミノ防止）を発火しコライダーを即時解除。
    - 大型塊の着地時には **二次砕け散り（`shatter`）** で中小スラブ・細長い鉄骨ビーム・コンクリート塊・横拡散粉塵を飛散。
    - 崩壊時の初期破片も **部位別 4 種**（`wall_slab` / `roof_plate` / `beam_rebar` / `concrete_chunk`）＋キラキラ舞う **窓ガラス片（`destruct_glass_shards`）** へ刷新。
    - 跡地へ **焦げ・瓦礫斑点デカール（`destruct_scorch_marks`、`CanvasTexture`）** を配置して「消えて更地化」感を解消し、粉塵を「白い球」から薄く横に広がるコンクリート砂煙（`#a89e90`, `opacity: 0.34`）へ改善。
    - 地面に追従する **3D 着弾範囲プレビュー（`destruct_preview_group`）** を新設（範囲内に未破壊棟あり＝赤橙脈動、0棟＝淡シアン）。
  - **2. 費用・クールダウン・カウント分離・バージョン表記単一化（`js/engine.js`, `js/mihara-town.js`, `js/store-builder.js`）**:
    - `GAME_VERSION = '4.3.0'` を単一ソース化し、`index.js` のハードコード `v4.1.0` を撤去。`tests/engine.test.mjs` で `sw-assets.js` との一致を自動検査。
    - `BLAST_SPECS` を新設（徒歩 `¥300 / 2.5s / 半径14m`、車 `¥500 / 3.2s / 半径17m`、空 `¥1,200 / 4.5s / 半径24m`）、`RESTORE_COOLDOWN = 2.0s`、見学開始時解体資金 `¥5,000`（復元時 `¥2,000` 未満なら `¥3,000` 補充）。
    - 見学モード中は左上カウントを **`🏚️${destroyedBuildings}`** に完全分離（シフト中は `💥${defeatedCount}`）。復元で確実に **`🏚️0`** に戻り、店から `22m` 超離れて街見学中のオート店員撃退通知／画面揺れも抑止。
  - **3. 3D ハンマー射程リング＆十字照準 UI（`js/scene-controller.js`, `js/index.js`, `css/konbini3d.css`）**:
    - シフト中は射程内ターゲットの足元に **3D ハイライトリング（`hammerTargetRing`）** を表示（迷惑客＝赤、普通客＝注意アンバー）。
    - 中央レティクルを十字線付きへ強化し、見学モードでも着弾プレビューと連動（ヒット可能＝赤×金）。
    - `💥 ぶっ壊す` ボタンに **価格・範囲内棟数（例: `☄️ メテオ ¥1200 (2棟)`）・残りクールダウン秒数** を表示、`🔄 復元` もクールダウン表示に対応。
    - `sw-assets.js`（`v21` / `4.3.0`）・内部 `?v=21`・`tests/engine.test.mjs`（**27件**）を更新。
- **なぜ**:
  - muse 破壊レポート（無料・即時・CDなしの強すぎ、照準＆範囲プレビュー欠如、均一破片＆更地化＆白い煙玉、復元後カウント残り、一覧 `v4.2.0` vs ゲーム内 `v4.1.0` の表記ズレ）を全面解消するため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**27/27 通過**（232.9ms）。`GAME_VERSION` 一致・費用＆CD＆資金不足＆復元補充・大型倒壊／ガラス／焦げ／着地砕け散り／連鎖を検証済み。
  - ヘッドレス Chrome CDP 4視点確認（`ERRORS: []`）：
    - `v43_blast_preview.png`（`calls: 82`）：赤橙範囲リング＋十字照準＋`☄️ メテオ ¥1200 (2棟)` を確認。
    - `v43_collapse_midair.png`（`calls: 78`）：大型屋根/壁ブロックの割れ傾倒（`fallingParts: 8`）・鉄骨ビーム・ガラス片（`34`）・メテオビーム・資金減算 `¥3800`・`cd=4.2s` を確認。
    - `v43_rubble_scorch_chain.png`（`calls: 74`）：着地砕け散り瓦礫山（`maxPileHeight: 0.81m`, `sleepingChunks: 84`）・焦げ＆瓦礫斑点跡（`scorchMarks: 2`）・薄い横拡散粉塵・0棟シアンプレビューリングを確認。
    - `RESTORE`: `ok: true`, `destroyedBuildings: 0`, `activeChunks: 0`, `sleepingChunks: 0`, `fallingParts: 0`, `glassShards: 0`, `scorchMarks: 0`。
    - `v43_hammer_lockon.png`（`calls: 389`）：店内シフトで喫煙迷惑客への赤×金クロスヘアロックオン＋足元3D赤色リング（`ringVisible: true`）を確認。
- **残したこと**:
  - 店内棚・商品の近接破壊ギミック（現在は客の殴り・レジスキャン中心）、地形の窪み変形、実機FPS測定。
- **つまずいた点**:
  - 初回の焦げ跡デカールで外縁まで伸びる12本の直線亀裂が「巨大な蜘蛛の脚」に見えたため、不揃いな焦げ・瓦礫斑点＋内側だけの短い亀裂へ描き直して解決。粉塵も `opacity: 0.56 → 0.34` かつ横長扁平化して気泡感を軽減。

## 2026-12-28 — v4.2.0 景観＆通行人リマスター（muse v4.1.0 再評価対応：昼空オルソ脱雪原・通行人刷新＆密度2.2倍・積雲タワー・屋上780基・樹木2種・夜街灯強化）
- **やったこと**:
  - **1. 昼の空「雪原／水面に見えるオルソ地面」を完全解消（`scripts/bake_mihara_1km.py`, `exterior-scenery.js`, `mihara-town.js`）**:
    - 1km／4km オルソのカラーグレーディングを霞・青影抑制レンジ（`r=14+v*0.78`, `g=15+v*0.77`, `b=10+v*0.68`, `Contrast 1.12`, `Color 1.06`）で再焼き付け（`mihara_ortho.webp`: **326.5 KB** / `mihara_ortho_4km.webp`: **363.4 KB**）。
    - `TIME_PRESETS` の `morning` / `noon` を暖色ニュートラル `orthoColor`＋**`orthoEmissiveInt: 0.0`** へ変更し、両オルソ材質へ **`envMapIntensity: 0.10`** を設定して昼の青い空 IBL の映り込みを遮断。
    - 4km 外周道路 `oRoadMat` を `surfaceMats` に登録し、昼は自然な灰色アスファルト `#7a7e84` へ切替。
  - **2. 通行人を店内人物の軽量兄弟版へ統一＆密度 2.18 倍（`js/town-life.js`）**:
    - `PED_COUNT` を `44` → **`96`**（`HERO_AVENUE_ROUTE` に 56 人＋その他 1km 幹線 40 人）へ増員し、歩道幅いっぱいに自然分散。
    - 箱型胴体・棒状手足を廃止し、**`CapsuleGeometry` 胴体（Vネック襟・ラペル・ボタン・裾陰影 `CanvasTexture`）＋ `SphereGeometry` 顔（目・眉・頬・鼻・口 `CanvasTexture`）＋後傾ヘア＋袖＆肌色球状ハンド＋個体別ズボン＆靴＋放射状コンタクトシャドウ** の 12 `InstancedMesh` 構成へ刷新。
    - 歩行スイングを `0.45` → **`0.26 rad`** に抑制し、胴体ロール＆捻り・腰〜股関節〜肩のオーバーラップ接続で隙間と不自然な大股を解消。
  - **3. 多層3D積雲タワー・樹木2種＆頂点カラー陰影・屋上780基・夜街灯光だまり強化（`exterior-scenery.js`, `mihara-town.js`）**:
    - 3D雲海 `sky_clouds_main` を **11 塊の多層積雲タワー**（`sy = 54..88`・頂部白〜雲底ブルーグレー影の `vertexColors` 付き）へ刷新（**1 ドローコール維持**）。
    - `createOrganicTreeGeos()` に縦長カシ/イチョウ型 **`canopyGeoTall`** と上下陰影頂点カラーを追加し、並木 258 本（ケヤキ 155 本＋縦長 103 本）＆店舗 4 本（各 2 本）で 6 色の樹葉パレット＆非均一スケールを展開（生け垣用 `foliageMat` と樹冠用 `treeLeafMat` を分離）。
    - `mihara_rooftop_units` を `320` → **`780` 基**（フラット屋根 `h >= 7.0m` に面積別 1〜3 基のペントハウス＋空調＋受水槽、**1 ドローコール維持**）へ大幅拡充し、破壊・復元配列マップに完全連動。
    - 街灯路面光だまりを強化（`mihara_ave_pools`: `11.5×11.5`, `opacity: 0.62*lampScale` / 店舗 `poolMat`: `8.8×8.8`, `opacity: 0.66*ls`）。
    - `sw-assets.js`（`v20` / `4.2.0`）・内部 `?v=20`・`tests/engine.test.mjs`（**26件**）を更新。
- **なぜ**:
  - muse `v4.1.0` 再評価（総合 6.8、昼ドライブ 7.0 に対し、昼の空オルソ 5.8・通行人 4.5 vs 店内人物 6.5・平たい雲・屋上密度・街灯光だまり・樹木反復が課題）を全面解消するため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**26/26 通過**（200.3ms）。`SphereGeometry`/`CapsuleGeometry` の UV 正面向き（`+Z`）・`orthoEmissiveInt === 0`・頂点カラー付き2種樹木・`PED_COUNT >= 90` を検証済み。
  - ヘッドレス Chrome CDP 4視点確認（`ERRORS: []`）：
    - `v42_noon_sky_ground.png`（`calls: 656`）：昼空オルソの雪原／水色まだらが完全消失し自然な土・緑・舗装に。多層3D積雲タワーと屋上780基の密度を確認。
    - `v42_pedestrians_closeup.png`（`calls: 74`）：目・眉・頬・口・後傾ヘア・正面Vネック襟とボタン・袖＆手・ズボン＆靴・接地・隙間ゼロ・2種樹木＆陰影・複数通行人の遠近密度を確認。
    - `v42_night_pools.png`（`calls: 286`）：偽コーンゼロで街灯直下の暖色路面光だまりがくっきり自然に照らす夜景を確認。
    - `v42_noon_drive.png`（`calls: 87`）：昼ドライブ視点で複数通行人・2種樹木・自然地面・病院＆マンションの一体感を確認。
- **残したこと**:
  - 上空俯瞰時の `calls: 656` は既存大規模マンション（`bk === 6`）の個別パラペット＆キャノピー由来の既存構造。将来的にバッチ化すれば上空描画がさらに軽量化可能。iPhone実機での最終見え方＆操作感確認は未実施。
- **つまずいた点**:
  - 1回目の撮影で① `pedGeoHair` の `phiLength=0.64π, rotateX(-0.28)` が目に被っていたこと、②胴体〜脚の隙間、③ `CapsuleGeometry`（`Lathe` ベース）は `u=0.5` が `-Z` のため `rotateY(-Math.PI/2)` では横を向き側面の影帯が正面に出ていたことを実視確認で発見。`phiLength=0.54π, rotateX(-0.52)`・各関節オーバーラップ調整・`rotateY(Math.PI)`（Node 数値検証＆単体テスト追加）で完全解決。

## 2026-12-28 — v4.1.0 景観リマスター（muse景観レポート全面対応：昼地面＆昼窓消灯・有機的樹木統一・接地影・街灯コーン撤去・屋上設備）
- **やったこと**:
  - **1. 自然な昼光オルソ写真への再焼き付け（`scripts/bake_mihara_1km.py --only-ortho`）**:
    - 従来の青い夕暮れ調色（`r*0.41, g*0.44, b*0.52`）を廃止し、ニュートラルな自然昼光（`r*0.94, g*0.95, b*0.90`）で **1km・4km 両方** を再焼き付け。昼・朝・上空俯瞰での「氷・水面に見える青い地面」を完全解消。
    - `mihara_ortho.webp`: **362.7 KB** / `mihara_ortho_4km.webp`: **402.8 KB**。
  - **2. 昼専用・消灯外壁テクスチャ6種新設＆時間帯自動切替（`pbr-textures.js`, `mihara-town.js`）**:
    - 昼・朝（`isDay: true`）は暖色点灯窓ゼロ・空反射ブルーグレーガラス・明るい外壁・強化基礎AOの6種（`buildingWindowsDayTex` / `residentialWindowsDayTex` / `schoolWindowsDayTex` / `gymWindowsDayTex` / `hospitalFacadeDayTex` / `condoFacadeDayTex`）へ自動切替。夕方・夜は従来の点灯テクスチャを維持。
  - **3. 有機的ケヤキ造形統一・接地影強化・街灯コーン撤去（`exterior-scenery.js`, `mihara-town.js`, `town-life.js`, `scene-controller.js`）**:
    - `createOrganicTreeGeos()`（根張り幹＋3本分岐枝＋6塊非対称樹冠）を新設し、店舗周りの箱型木4本と美原町の球体木258本を完全統一＋全木に **`contactShadowTex` 接地影** を配置。
    - 夜の街灯の**半透明円錐コーン（`beamMesh`）を撤去**し、店舗＋美原小学校前通り（`mihara_ave_pools` 18基）に自然な路面光だまりを配置。
    - 走る一般車28台に **サイドミラー・ドアハンドル・フロントグリル・前後ナンバープレート・接地影（`life_car_shadows`）** を追加、自車白セダンにも放射状ソフト接地影を追加。
  - **4. 屋上設備・朝夕分離・地平線シームレス化・店内シェルフ改善（`mihara-town.js`, `exterior-scenery.js`, `store-builder.js`）**:
    - 高さ9m以上のフラット屋根ビルに **`mihara_rooftop_units`（320基・`InstancedMesh` 1コール）** を追加し、建物崩壊・復元とも完全連動。
    - `morning` を涼やかな朝7時の青空へ変更して `evening` と明確分離。スカイシェーダーに `uBg` 地平線ブレンドを追加し、立体雲をさらにふっくら化。
    - 店内のゴンドラ棚に両端・中間の**垂直支柱**を追加（棚板の浮き解消）、床の過度な光沢斑点を抑え（`roughness: 0.80`, `envMapIntensity: 0.42`）、入口マットを適正サイズ（`1.85×0.95`）＆棚トリムを落ち着いた色調へ整理。
    - **`sw-assets.js`（`v19` / `4.1.0`）・`tests/engine.test.mjs`（25件）** を更新。
- **なぜ**:
  - muse の景観テストプレイレポート（総合 6.5/10：昼の青い地面・昼点灯窓・球体木と箱型木の併存・接地影欠如・夜の街灯円錐コーン・平たい屋根・店内棚の浮き）の上位課題をまとめて根本解消するため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**25/25 通過**（179.4ms）。
  - ヘッドレス Chrome CDP 5視点確認（`ERRORS: []`）：
    - `v41_noon_drive.png`（`calls: 82`）：消灯昼窓の病院＆マンション・自然地面・有機的ケヤキ並木＆接地影・左側通行車を確認。
    - `v41_noon_sky_overview.png`（`calls: 644`）：青い氷感ゼロの自然街並み・屋上設備320基・滑らかな地平線霧・ふっくら3D雲を確認。
    - `v41_morning_store_front.png`（`calls: 583`）：夕焼けと明確分離した爽やかな朝・店舗前と街路の統一樹木・接地影付き駐車車両を確認。
    - `v41_night_avenue_lamps.png`（`calls: 280`）：街灯コーン完全撤去・歩道＆車道への自然な暖色光だまり・点灯夜景を確認。
    - `v41_store_interior.png`（`calls: 395`）：棚板を支える垂直支柱・落ち着いた床光沢・整った店内を確認。
- **残したこと**:
  - iPhone実機での最終見え方＆操作感確認、1km端部の景観微調整、店内奥のさらなる商品バリエーション強化。
- **つまずいた点**:
  - 自車 `playerCarShadow` の回転符号を当初 `-carYaw` としていたため、Euler `'XYZ'` 順での正しい `+carYaw` へ修正し、放射状グラデーション影テクスチャを適用。

## 2026-12-28 — v4.0.0 第3弾：街の破壊アーキテクチャ（BOB 瓦礫物理・破片の飛散＆積み上げ・全2,227構造物崩壊＆復元）
- **やったこと**:
  - **1. BOB 瓦礫物理＆スタッキングエンジン新設（`js/destruction-engine.js`）**:
    - 純粋 JS シミュレーター `DestructionSim` と、`computeBobHalfY(rx, ry, rz, hx, hy, hz)`（Three.js `Matrix4` との最大誤差 **`2.22e-16`** 検証済み）を実装。
    - **全2,227構造物**（GSI 2,225棟＋**弥生町歩道橋**＋**所沢美原総合病院**）を AABB レイキャスト＆爆風ダメージに対応登録。
    - 建物崩壊時に 16〜52 個の MatSynth コンクリート破片（スラブ／ブロック混合・最大900個リングバッファ）が爆心から吹き飛び、**空間高さ場 `pileGrid`（`2.5m` セル＋3×3スムージング）** と勾配カスケードにより地面・既存瓦礫の山へ積み上がる。
    - **二次爆風ウェイクアップ**：既に落ち着いた瓦礫をもう一度爆破すると、山から吹き飛んで再飛散する。
    - レンダリングは **わずか4メッシュ**（`destruct_rubble_bob` / `destruct_dust_puffs` / `destruct_shock_ring` / `destruct_sky_beam`）。
  - **2. 追加ドローコール 0 の頂点スライス崩壊＆復元（`mihara-town.js`）**:
    - 2,225棟＋病院＋歩道橋の壁・屋根頂点範囲（`vStart` / `vCount`）と装飾メッシュ（看板・パラペット・キャノピー）を記録。崩壊時は該当頂点だけを地下退避＆バックアップ保持し、コライダーを再構築して**瓦礫跡を徒歩・車で通過可能**に。
    - **`🔄 復元` ボタン**で全建物・コライダー・瓦礫山を瞬時に元通り復元。
  - **3. 破壊UI・操作統合（`engine.js`, `store-builder.js`, `scene-controller.js`, `index.js`, `konbini3d.css`, `sw-assets.js`）**:
    - 見学／ドライブ／空飛行モードに **`💥 ぶっ壊す`** ボタン（PC: `F`、徒歩・車では `Space` も可）と **`🔄 復元`** ボタンを追加。
    - 空飛行中の爆破は **上空メテオビーム**（`radius=28m`）が照準先へ直撃。
    - ドライブ中に **時速約52km/h超（`>14.5 m/s`）** で建物へ突っ込むと体当たり粉砕（`carRamImpact`）が発生。
    - `sw-assets.js` を **`v18` / `4.0.0`** へ更新し `'js/destruction-engine.js'` を登録。
- **なぜ**:
  - ユーザーからの「天翔の投稿コメントにもあったけど、街をぶっ壊して破片が飛んで積み上がる様を見られるようにしたい（BOB活用）」という要望に応えるため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `computeBobHalfY` 精度検証：Three.js `Matrix4` との最大誤差 **`2.22e-16`**。
  - `node --test konbini-3d/tests/*.test.mjs`：**24/24 通過**（136.3ms）。
  - ヘッドレス Chrome CDP 実画面確認（3視点、`ERRORS: []`、`totalBuildings: 2227`）：
    - `v40_blast_hospital_midair.png`：`calls: 67`, `collapsed: ["マンション", "所沢美原総合病院"]`, `activeChunks: 103`（爆破瞬間、背後の10階建マンションが露出し MatSynth コンクリート破片＆砂煙が舞う様子を確認）。
    - `v40_rubble_pile_stacked.png`：`calls: 66`, `sleepingChunks: 97`, `maxPileHeight: 0.82m`（角度スナップ後の接地高さ再計算修正済みで瓦礫の山が接地堆積）。
    - `v40_sky_strike_mihara.png`：`calls: 644`, `collapsedCount: 5`, `activeChunks: 187`（上空からの金色メテオビーム直撃・砂煙・5棟同時崩壊を確認）。
- **残したこと**:
  - iPhone実機での破壊＆復元・ドライブ体当たり・上空メテオの手触り確認、および必要に応じた破片数上限の端末負荷チューニング。
- **つまずいた点**:
  - 初回 `v40_rubble_pile_stacked.png` で着地時の角度スナップ（`rx`/`rz`）後に `y` を再計算しておらず、一部ブロックがわずかに浮いた → `restBot = computeBobHalfY(...)` を再計算して `y` を接地修正し、再撮影＆単体テストで確認済み。

## 2026-12-28 — v3.5.0 第2弾：朝・昼・夕・夜の時間帯切替＋立体3D雲海＋街並み全面 MatSynth / Poly Haven PBR
- **やったこと**:
  - **1. 4時間帯ダイナミック空＆立体3D雲海（`exterior-scenery.js`）**:
    - `TIME_ORDER` / `TIME_PRESETS`（`morning` 朝 / `noon` 昼 / `evening` 夕暮れ / `night` 夜）を新設。空グラデーション・太陽ディスク＆ミー散乱ハロー・星・月・環境光・太陽指向光・フォグ濃度・窓明かり・街灯＆光柱・オルソ地形色調・スカート色を連動切替。
    - **`buildCloudSea()`（`InstancedMesh` 1コール・68雲塊）**：7つの丸みを帯びた積雲パフ（`IcosahedronGeometry(1, 2)`、平らな雲底）を結合した不透明3D雲海（高度 `188..240m`・中央260mは低空視界確保で退避）。`+X` 方向へゆっくり漂流。飛行上限高度を `320m → 420m` へ拡張し、雲の上まで抜けられるように対応。
  - **2. 街並み全面 MatSynth / Poly Haven PBR 適用（`mihara-town.js`）**:
    - 既存読み込み済み `pbr.sets` をゼロ追加ロードで全街並みへ接続：
      - 道路・外周道路：Poly Haven `asphalt`（`normalMap` / `roughnessMap`）
      - 広い歩道：Poly Haven `concrete`（`normalMap` / `roughnessMap`）
      - 弥生町歩道橋：MatSynth `ms_mill_steel`（鉄骨）＆ `ms_concrete`（床版）
      - 学校塀・病院トリム＆屋根・平屋根：MatSynth `ms_concrete`
      - 住宅・アパート・マンション・商業・学校・病院・体育館外壁：MatSynth `ms_concrete`（`normalMap` / `roughnessMap`）
      - 体育館かまぼこ屋根：MatSynth `ms_brushed_steel`（`normalMap` / `roughnessMap`）
    - `setTimeOfDay()` を実装し、非同期読み込み完了時にも現在選択中の時間帯を即反映。
  - **3. 時間帯切替UI・PMREM環境マップキャッシュ（`engine.js`, `store-builder.js`, `scene-controller.js`, `index.js`, `konbini3d.css`, `sw-assets.js`）**:
    - 右上HUDに `🌅`/`☀️`/`🌇`/`🌙` 時間帯切替ボタン（PCキー: `T`）を追加。
    - 時間帯別 PMREM 環境マップを `envCache` で遅延生成＆キャッシュ（`dispose()` で一括解放）。
    - `sw-assets.js` を **`v17` / `3.5.0`** へ更新。`tests/engine.test.mjs` へ時間帯サイクル・無効値ガード・`420m` 雲上飛行テストを追加（計 **23件**）。
- **なぜ**:
  - 天翔のような「朝・昼・夕・夜の空」「雲の上まで抜ける気持ちよさ」を実現しつつ、街並み全体へ MatSynth / Poly Haven の凹凸・粗さ質感を広げて第3弾（破壊アーキテクチャ）の土台を仕上げるため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**23/23 通過**（130.0ms）。
  - ヘッドレス Chrome CDP 実画面確認（4視点、`ERRORS: []`, `cloudMesh: 68`, `envCacheSize: 4`）：
    - `v35_noon_drive_matsynth.png`：`calls: 77`, `triangles: 283,070`, `fogDensity: 0.00093`（青空＆立体雲・左歩道の通行人・左側通行車・所沢美原総合病院を確認）。
    - `v35_morning_overpass.png`：`calls: 54`, `triangles: 280,196`（朝焼けの空・Poly Haven ひび割れ歩道・MatSynth 鉄骨の弥生町歩道橋・立体雲を確認）。
    - `v35_noon_above_clouds.png`：`calls: 638`, `triangles: 651,640`, `alt: 285`（地平線突き抜けゼロ、立体3D雲海、航空公園・美原小・病院のランドマークピルを確認）。
    - `v35_night_sky_train.png`：`calls: 55`, `triangles: 279,676`（深夜星空・新所沢駅・光る西武新宿線の黄色い6両電車を確認）。
- **残したこと**:
  - **第3弾**：BOB（破壊用構造設計）を活かした「建物・車・歩道橋をぶっ壊し、破片が飛び散って積み上がる」破壊アーキテクチャ＆物理シミュレーション。
- **つまずいた点**:
  - 初回 `v35_noon_above_clouds.png` で `mihara_horizon_skirt`（`y=-3.5`）が外周の低地を突き抜けていた → `y=-28.0` へ下げて完全解消。あわせて昼・朝の環境光と立体雲の厚み（パフ7個・`IcosahedronGeometry(1,2)`）を強化して再撮影で確認。

## 2026-12-28 — v3.4.0 第1弾「生きた街」：歩道の通行人・幹線道路の一般車・西武新宿線の黄色い6両電車
- **やったこと**:
  - **1. 「生きた街」モジュール新設（`js/town-life.js`）**:
    - わずか **17個の `InstancedMesh`** で以下を描画・アニメーション更新：
      - **歩道の通行人（44人 / 8 `InstancedMesh`）**：実在 GSI **美原小学校前通り**（24人）とその他1km幹線道路4本（20人）の広いコンクリート歩道上（中央から `±6.75±0.4m`）を往復歩行。腕・脚スイング＋上下ボブ＋足元コンタクトシャドウ＋8色ジャケット。
      - **一般車（28台 / 5 `InstancedMesh`）**：美原小学校前通り（東行5＋西行5＝10台）、その他1km幹線5本（12台）、外周4km幹線3本（6台）。**日本式左側通行（進行方向左手 `+1.95m`）**、ヘッドライト／テールライト発光、プレイヤー運転時の前方譲り・減速対応。
      - **西武新宿線 黄色い6両電車（2編成=12両 / 4 `InstancedMesh`）**：実在 GSI 西武新宿線ルート（約4.4km：新所沢駅 `-225,-439` 〜 航空公園駅 `-1059,505`）の複線軌道上を走行（`22 m/s`、駅前後 `90m` は `8 m/s` 減速）。レモンイエロー車体・窓明かり・銀屋根＆クーラー2基・先頭電球色／後尾赤ライト。
    - DOM/WebGL非依存の純粋関数（`chainPolylines`, `buildPolylineTable`, `samplePolyline`, `HERO_AVENUE_ROUTE`, `SEIBU_SHINJUKU_ROUTE`）をエクスポート。
  - **2. シーン・SW統合（`mihara-town.js`, `store-builder.js`, `scene-controller.js`, `index.js`, `sw-assets.js`）**:
    - `1km` / `4km` データ読み込み後に幹線ポリラインを自動連結して通行人・車両ルートを初期化し、`store.update(dt, elapsed, playerInfo)` で毎フレーム更新。
    - `sw-assets.js` を **`v16` / `3.4.0`** へ更新し `'js/town-life.js'` をキャッシュ登録。
    - `tests/engine.test.mjs` へルート検証・日本式左側法線・ポリライン連結の単体テストを追加（計 **22件**）。
- **なぜ**:
  - 天翔との品質差で最も大きかった「静止した模型感」を解消し、次の第2弾（朝・昼・夕・夜切替＋立体雲＋街並みMatSynth PBR）・第3弾（建物破壊アーキテクチャ）の土台を作るため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**22/22 通過**（127.2ms）。
  - ヘッドレス Chrome CDP 実画面確認（3視点、`ERRORS: []`、`pedestrians: 44, cars: 28, trainCars: 12`）：
    - `v34_live_avenue.png`：`calls: 84`, `triangles: 197,416`（並木道・歩道の通行人・左側通行の赤白車両を確認）。
    - `v34_seibu_train_sky.png`：`calls: 54`, `triangles: 193,996`, `markers: ["🚃 新所沢駅"]`（新所沢駅ホームに進入する黄色い6両の西武新宿線電車を確認）。
    - `v34_drive_hospital.png`：`calls: 76`, `triangles: 197,390`（左歩道の通行人、前方左側車線の車、右交差路の車、所沢美原総合病院、夕暮れ空＆星を確認）。
- **残したこと**:
  - **第2弾**：朝・昼・夕・夜切替＋立体的な雲層＋街並み（道路・歩道・屋根・病院・歩道橋）への MatSynth / Poly Haven 法線・粗さマップ適用。
  - **第3弾**：ビル・家・車・歩道橋をぶっ壊して破片が飛び積み上がる破壊アーキテクチャ。
- **つまずいた点**:
  - なし（単体テストの `chainPolylines` 期待値を、重複頂点を除いた実長 `20`・3頂点へ修正）。

## 2026-12-28 — v3.3.0 天翔風「空から見る」＆「車でドライブ」＋所沢広域4km×4km道路網拡張
- **やったこと**:
  - **1. 広域4km×4km（`±2,000m`）道路網・鉄道・空中写真のオフライン焼き付け（`scripts/bake_mihara_1km.py` `--only-4km`）**:
    - 国土地理院 `optimal_bvmap-v1` z=14（外側細街路除外）＋ `dem` z=14（12/12タイル, `41×41`）＋ `seamlessphoto` z=15（36/36タイル・夕暮れ調色）を焼き付け。
    - **`assets/map/mihara_4km_roads.json`（180.6 KB）**：外側道路 **6,054本**・鉄道 **60区間**（西武新宿線・西武池袋線）・主要駅／公園 **6ランドマーク**（新所沢駅・航空公園駅・所沢航空記念公園・小手指駅 等）。
    - **`assets/map/mihara_ortho_4km.webp`（239.0 KB）**：`2048×2048` 夕暮れ調色オルソ写真。
  - **2. 広域レンダリング＆動的スカイドーム（`mihara-town.js`, `exterior-scenery.js`, `store-builder.js`）**:
    - `9000×9000` 地平線スカート、`4000×4000` 外側オルソ地形（`±515m` 内側は `-0.35m` 沈めて1km高精細地形とシームレス接続）、外側道路／破線／鉄道／主要駅＆公園ビーコンリングの **5メッシュ** を追加（全30メッシュが `Uint16Array` 安全）。
    - スカイドームを単位球＋`scale` 化（`camera.far * 0.85` 追従）し、徒歩（`far=900`）・ドライブ（`far=1800`）・空飛行（`far=3800`）の全モードでクリップなく夕暮れ空と星空を表示。
  - **3. 「🚗 車でドライブ」＆「✈️ 空から見る」モード（`store-layout.js`, `engine.js`, `scene-controller.js`, `index.js`, `konbini3d.css`）**:
    - `WORLD_BOUNDS`（`±1,960m`）を新設し、見学モードに3切替ピル（`🚶 徒歩` / `🚗 車` / `✈️ 空`）、`⬆️ 上昇` / `⬇️ 下降` ボタン、`🏪 店へ` ワープ、リアルタイム速度／高度表示、PC操作キー（`1`/`2`/`3`/`R`/`Space`/`E`/`Shift`/`Q`）を実装。
    - 白セダン（`sedan_cc0.glb`）の3人称チェイスカメラ・ブレーキランプ発光・建物衝突減速、高度連動クルーズ速度（`20..105 m/s`）＆動的フォグ濃度、上空ランドマークピル（`ミニ撃ストップ` / `美原小学校` / `所沢美原総合病院` / `新所沢駅` / `航空公園駅` / `所沢航空記念公園`）を実装。
    - **`sw-assets.js`（`v15` / `3.3.0`）・`assets/CREDITS.md`・`tests/engine.test.mjs`（21件）** を更新。
- **なぜ**:
  - ユーザーからの「天翔みたいに空から見たり、車でドライブできるようにして欲しい。今の区画以外はとりあえず道路だけでいいからそれなりの規模で作って欲しい」という要望に応えるため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**21/21 通過**（121.1ms）。
  - ヘッドレス Chrome CDP 実画面確認（3視点、`ERRORS: []`, `innerReady: true`, `outerReady: true`, `hasPlayerCar: true`、全30メッシュ `Uint16Array`）：
    - `v33_drive_avenue.png`：`calls: 59`, `triangles: 179,254`, `cameraFar: 1800`, `fogDensity: 0.0016`（白セダン後方から並木道・所沢美原総合病院・夕暮れ空＆星を確認）。
    - `v33_sky_flight_mihara.png`：`calls: 603`, `triangles: 444,448`, `cameraFar: 3800`, `fogDensity: 0.00089`（`🏪 ミニ撃ストップ` / `🏫 美原小学校` / `🏥 所沢美原総合病院` ピルと1km→4kmシームレス接続を確認）。
    - `v33_sky_flight_4km.png`：`calls: 35`, `triangles: 132,516`, `cameraFar: 3800`, `fogDensity: 0.00046`（`🚃 航空公園駅` / `✈️ 所沢航空記念公園` ピルとシアンビーコン・西武新宿線・4km道路網を確認）。
- **残したこと**:
  - iPhone実機でのドライブ／空飛行操作感確認、歩道橋スロープ昇降対応、西武新宿線の電車走行、店舗内装ドローコール統合。
- **つまずいた点**:
  - 見学モード初期位置 `(0.0, 7.4, yaw=PI)` から即 `🚗 車` を押すと正面壁に向かって発進してしまう問題をユニットテストで検出 → `nearStoreFront` 時は自動で美原小学校前通り `(0.0, 16.8)` へ配置するよう修正。
  - 初回CDP撮影で `skyDome` 固定半径 `3400` がドライブ時の `camera.far=1800` を超えてクリップされ、夕暮れ空が消えていた → 単位球＋`camera.far * 0.85` 動的スケールへ修正し再撮影で確認済み。

## 2026-12-28 — v3.2.0 第3弾：車道→並木（植樹帯）→広い歩道の3層断面・弥生町歩道橋・所沢美原総合病院・隣の大規模10階建マンション
- **やったこと**:
  - **1. ベーカー更新（`scripts/bake_mihara_1km.py` → `assets/map/mihara_1km.json`）**:
    - 既存 `mihara_ortho.webp`（220.7 KB）を自動再利用して高速再焼き付けできるように対応。
    - 2023年新築の **所沢美原総合病院** 敷地（`x∈[260..320], z∈[-66..-2]`）内の建替前旧建物 **6棟** を除外し、`meta.hospitalLot` / `meta.overpass` を格納。
    - 病院北隣の **10階建大規模マンション（オハナ 新所沢、`idx=1591`, `1,749 m²`）** を専用バケット `6`（`hero_condo`, 高さ `31.5m`）として分離。
  - **2. ヒーロー建築テクスチャ3種新設（`pbr-textures.js`）**:
    - `hospitalFacadeTex`（8階建アイボリー＆セージPC板＋水平病棟窓）、`hospitalSignTex`（緑十字 `✚ 所沢美原総合病院`）、`condoFacadeTex`（10階建アースカラータイル＋白水平バルコニースラブ＋フロストガラス手すり＋暖かい室内灯）。
  - **3. `車道 → 並木（植樹帯＋街路樹） → 広い歩道` 3層断面＆隙間解消（`mihara-town.js`, `exterior-scenery.js`）**:
    - 幹線道路（`cls >= 1`）の両側に、縁石付き緑の **植樹帯（幅 `1.55m`）** と **広いコンクリート歩道（幅 `2.60m`）** を構築し、道路カーブに追従して街路樹を植樹帯の中へ自動配置。
    - ローカル店舗駐車場の `roadPlane` を `25.6×10.6m` へ絞り、`mihara_roads`（`gy+0.006`, `polygonOffset`）とシームレス接続させて青色の隙間を解消。主要交差点2か所に横断歩道を追加。
  - **4. 弥生町歩道橋・所沢美原総合病院・隣10階建マンションの3D造形（`mihara-town.js`）**:
    - **弥生町歩道橋**：航空写真計測4点（`A..D`）を結ぶ3スパン立体鋼製歩道橋（桁高さ `+5.2m`、支柱＋コライダー、2段安全柵、3階段フライト）。
    - **所沢美原総合病院**：地上8階建メイン病棟＋低層外来ウィング＋屋上機械室＋1F車寄せキャノピー＋2面発光看板（ミニストップ側 `-X` ＆ 通り側 `+Z`）。
    - **隣の10階建マンション**：アースカラー10階建ファサード＋屋上パラペット飾り＋1Fエントランスキャノピー。
  - **`sw-assets.js`（`v14` / `3.2.0`）・`tests/engine.test.mjs`（バケット6・病院・歩道橋メタデータ検証追記）** を更新。
- **なぜ**:
  - ユーザーからの「道路・並木・歩道の構成をGoogleマップ準拠で作り込んでほしい」「歩道橋もある」「所沢美原総合病院とその隣の大きなマンション（自宅）も入れて子供に見せたい」という温かい要望に応えるため。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**19/19 通過**（114.5ms）。
  - ヘッドレス Chrome CDP 実画面確認（4視点目視、`ERRORS: []`, `colliders: 2230`, 26メッシュ）：
    - `v32_avenue_cross_section.png`：`calls: 476`, `triangles: 343,482`（車道→緑植樹帯＆並木→広い歩道・隙間シーム解消を確認）。
    - `v32_overpass_closeup.png`：`calls: 29`, `triangles: 132,116`（弥生町歩道橋の3スパン桁・支柱・柵・階段を確認）。
    - `v32_hospital_and_condo.png`：`calls: 43`, `triangles: 132,164`（8階建 `✚ 所沢美原総合病院` と隣の10階建アースカラーマンションを確認）。
    - `v32_birdseye_corridor.png`：`calls: 520`, `triangles: 343,630`（歩道橋〜ミニ撃ストップ〜美原小〜病院〜マンションの1本道全景を確認）。
- **残したこと**:
  - 歩道橋の階段昇降対応、西武新宿線の電車走行、信号機＆ガードレールの沿道展開、店舗内装ドローコール統合。
- **つまずいた点**:
  - `pbr-textures.js` の `edit_file` で `return {` が `loadPBRSuite` 内にも一致して一時的に重複した → 即座に削除し `node --check` で解消。

## 2026-12-28 — v3.1.0 第2弾：道路と建物の境界ディテール強化・地理院航空写真ドレープ・美原小学校（体育館＆並木）再現
- **やったこと**:
  - **1. 国土地理院シームレス空中写真（`seamlessphoto` z=17）の1:1オフライン焼き付け（`bake_mihara_1km.py` → `assets/map/mihara_ortho.webp`）**:
    - 36タイルの空中写真を回転座標へアフィン変換し、夕暮れ調色した **2048×2048 WebP（220.7 KB）** を生成。ミニストップ店舗ピンが `(1018, 1016)` へ1:1一致することを確認。
    - 航空写真確認に基づき、実在の **美原小学校 体育館**（`x=[15.4..52.1], z=[30.5..54.8]`）をバケット `5` (`school_gym`) として分離し、校舎L字棟・玄関棟（全9棟）をバケット `0` (`school`) に統一。
  - **2. 道路突き抜け完全解消・舗装質感・白線・立体歩道＆縁石（`mihara-town.js`）**:
    - 地形を `80×80` DEM メッシュ＋航空写真ドレープ化（外側地平線スカート `2200×2200m`）。
    - 全道路セグメントを `maxSegLen=10m` で細分割し、`地形 -0.04` / `細街路 +0.025` / `幹線 +0.045` / `路側帯白線＆中央破線 +0.072` / `立体コンクリート歩道天面 +0.17`（垂直縁石付き）の厳密な階層化で突き抜けとZファイティングを解消。道路面は Poly Haven アスファルト質感を適用。
  - **3. 切妻屋根住宅・外壁基礎AO・実在の美原小体育館＆プール＆並木（`pbr-textures.js`, `mihara-town.js`）**:
    - `residentialWindowsTex`（512px）を2階建サイディング・引き違い窓・胴差・基礎＆接地AO帯付きへ刷新、`schoolWindowsTex` にも基礎AO帯を追加、`gymWindowsTex`（縦リブ＋上部高窓バンド）を新設。
    - 4頂点住宅にスレート／テラコッタ2色の**切妻屋根＋三角妻壁**を生成。体育館は8分割アーチのかまぼこ屋根（端妻壁の窓写り込み防止UV修正済み）＋実在位置の**25mプール水面**＋航空写真準拠の**並木ベルト**（`InstancedMesh`）＋沿道電柱＆街灯（`InstancedMesh`）を配置。
  - **4. 非番見学の遠距離マーカー非表示（`scene-controller.js`）**:
    - `spectate` モード中に店舗から `26m` 超離れたら店内マーカー（`会計待ち` 等）を非表示にして街並みに没入可能化。
  - **`sw-assets.js`（`v13` / `3.1.0`）・`assets/CREDITS.md`・`tests/engine.test.mjs`（体育館バケット＆`mihara_ortho.webp`検証追記）** を更新。
- **なぜ**:
  - iPhone実機スクリーンショットで確認した「道路が地形に食われて斜めに切れている」「道路と建物の境（歩道・縁石・敷地地面）が曖昧」「実在の美原小学校体育館と並木の再現」を解消するため。あわせて公開データ（国土地理院航空写真・ベクトルタイル）を重ね合わせる手法と、実在の美原町航空写真を照合して反映した。
- **検証結果**:
  - `node --check konbini-3d/js/*.js`：エラーなし。
  - `node --test konbini-3d/tests/*.test.mjs`：**19/19 通過**。
  - ヘッドレス Chrome CDP 実画面確認（4視点目視、`ERRORS: []`, `colliders: 2231`）：
    - `v31_street_walk.png`：`calls: 24`, `triangles: 88,142`（突き抜けゼロ、舗装道路・両端白線・中央破線・立体歩道・縁石・街灯・並木・2階建住宅を確認）。
    - `v31_ministop_and_gym.png`：`calls: 57`, `triangles: 90,052`（かまぼこ屋根体育館・並木・`美原小学校前`標識を確認）。
    - `v31_ministop_front.png`：`calls: 436`, `triangles: 255,218`（ミニ撃ストップ外観・切妻屋根住宅を確認）。
    - `v31_birdseye_1km.png`：`calls: 480`, `triangles: 255,582`（1km航空写真1:1整合・校庭・プール・体育館・住宅街屋根色を確認）。
- **残したこと**:
  - iPhone Safari 実機での `v3.1.0` 確認、および第3弾ディテール（交差点横断歩道・停止線・ガードレール・西武新宿線電車・店舗内装ドローコール統合）。
- **つまずいた点**:
  - `tensho.nokonoko1203.com` はローカルChromeのRemote Debugging未有効のためブラウザ直接閲覧は未実施（公開情報＋国土地理院公式航空写真の分析で代替）。
  - 初回 `v31_ministop_and_gym.png` で体育館アーチ妻壁の三角UVが高窓バンドを参照していた → `appendOrientedTri` へ無地コンクリートUV引数を追加して修正。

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
