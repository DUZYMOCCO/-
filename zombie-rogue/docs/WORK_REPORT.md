# 作業報告

## 2026-12-04 — 2.31.0 暗殺ペア技2種（頭固め投げ・腕決め制圧）
- 引用元 `chokeslam_v2c.glb` / `armbreaker_v2.glb`（muscle-detective）から、投げ手＋受け手のペアクリップを `survivor.glb` へ**追記**方式で焼いた。ツールは `tools/survivor_tagmoves.py`（再ターゲティング）と `tools/build_tagmoves.py`（追記ビルド）。既存40クリップはバイト一致のまま、44クリップ・1.33MB。
- `stealth_finish.mjs` に `headlock` / `armbreak` を登録（全近接武器で抽選、`hideWeapon: true`）。`survivor_gltf.test.mjs` を44クリップ構成へ更新。
- 検証：自動テスト469件通過。LANブラウザで `StealthKill_Headlock` を実再生し、骨盤間0.44〜0.52mで組み付き→受け手が持ち上がり→落下して制圧、までを骨格座標と映像で確認。腕決めも同条件で計測済み。

## 2026-12-04 — 2.30.1 死体の縮小演出を廃止・ジャーマン調査
- 原作が死後0.55sから0.18sかけて死体を縮小させる処理を、`combat.mjs` の `updateZombies` ラッパーで打ち消した。実ゲームで死体のスケールが1.0のまま40フレーム維持されることを確認。
- ジャーマンスープレックスは実ゲーム再生＋骨格座標で破綻を確認：受け手が前方で持ち上がり前方へ着地する（本来は背後へ投げる）。アセット側（`tools/survivor_german.py`）の修正が必要で、今回は未対応。

## 2026-12-04 — 2.30.0 コンボ（キル連続）システム撤去
- 画面中央バナー、上部ストリップの「Nx」、リザルトの最大コンボ、キル連続の移動速度バフ、`combos.mjs`、専用テストを削除。固有名詞バナー（連続暗殺・車両無双・罠の達人・大爆破）も同じ仕組みで消えた。
- 検証：自動テスト469件通過。LANブラウザでカード v2.30.0、探索開始後のストリップにコンボ表記なし、起動エラーなし。

## 2026-12-04 — 2.29.1 停止時の上体補正（採用）
- 未構えの通常移動で減速したときだけ、胸の前傾を描画側で最大0.10rad加える。再入力・構え・被弾・死亡では即解除し、移動物理へは戻さない。
- 検証：自動テスト474件通過。同一入力・通常カメラで左右の停止と停止途中の再入力を旧版と比較、座標・移動量の差0、再入力の加速フレーム一致、膝と足裏高は同値。頭の前傾は停止4フレーム目で最大2.6cm（控えめ。実機で重さが伝わるかは試遊待ち）。

## 2026-12-04 — 2.29.0 廃墟の隠し箱・敵設計図・感染
- 廃墟4棟の奥に見える隠し物資箱を追加し、未入手のレア以上の設計図と部品5・薬品2を1出撃1回獲得できるようにした。強敵の設計図は15%に下げ、レア以上の重みを縮小。感染の時間加算を廃止し、ゾンビの攻撃による実HP減少時だけ加算する。
- 検証：自動テスト470件通過。LANブラウザでカードの v2.29.0、探索開始と感染0%表示を確認。iPhoneでの報酬配分の体感は未確認。

## 2026-12-04 — 2.28.4 主人公の走り試験
- 主人公の `Run` の再生倍率をホスト側の水平移動量に合わせて補正（0.85〜1.42倍）。通常歩き、敵、移動速度・当たり判定、アセットは無変更。
- `actor_scene.mjs?v=76`・キャッシュ `v76`。テスト 468/468 通過。LAN 用ローカルブラウザで v2.28.4 表示と更新モジュールの読み込みを確認。足滑り・歩調の目視評価はプレイテスト待ち。

## 2026-12-04 — 2.28.3 「ポストアポカリプスウォーク」へ改名
- 新タイトルをゲーム内・工房ハブのカード・README に反映。ゲーム ID `zombie-rogue`、パス、セーブキー、地名は維持。表示更新用にゲームキャッシュ `v75`、ハブキャッシュ `v235` に更新。
- 検証：`node --test zombie-rogue/tests/*.test.mjs` は 466/466 通過。ローカルブラウザでハブカード（v2.28.3）から開き、ゲーム内の新タイトルと起動時エラーなしを確認。
- 次の最優先課題は敵・味方のモーション品質向上。今回はモーション変更なし。

## 2026-12-04 — 2.28.2 軍人式「肩付けライフル構え」刷新＆旧腰だめポーズの盗賊用温存（Round 37 / Sol 6.2）
- **やったこと**：
  - **Sol 6.2（`openai-codex` / `high`）** により、従来の腰だめ風ライフル構えを素人盗賊用クリップ **`BanditRifleAim` / `BanditRifleAimMove`** としてバイト一致で温存しつつ、主人公用の **`RifleAim` / `RifleAimMove`** を軍人式の肩付け・半身・頬付け・左手木製フォアエンド下支えポーズへ刷新（`survivor.glb` 計 40 クリップ・19 ジョイント）。
  - 静止時および構え歩き中の両方で、バレル中心地上約 1.43m 水平・ストック右肩密着（背中＆バックパック非貫通）・左手のひらと木製フォアエンド下面の隙間 8mm 未満・銃身＆マガジン非貫通を幾何学テストで保証。
  - `sw-assets.js` を `v74` / `2.28.2` へ更新（`?v=74` 同期済み）。
- **なぜ**：v2.28.1 の低い腰だめ構えは主人公の熟練ライフル構えとしては不自然だったため、素人盗賊用に活かしつつ主人公には本格的な肩付け構えを実装するため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **466 / 466 pass**（新規 2 件追加）。実ゲーム 4 角度（右側面・左側面・右前 45°・右後ろ 45°）静止画 `docs/previews/sol37/ingame_military_rifle.png` を目視検品し、4 視点すべて合格。

## 2026-12-04 — 2.28.1 ライフル専用構えポーズ（`RifleAim` / `RifleAimMove`）追加＆手持ち修正（Round 36 / Sol 6.2）
- **やったこと**：
  - **Sol 6.2（`openai-codex` / `high`）** により、`tools/build_survivor.py` へ長物専用の `RifleAim` / `RifleAimMove` 2 クリップを追加して `survivor.glb` を再ビルド（38 クリップ・19 ジョイント・1,240,000 bytes、既存 36 クリップはバイト完全一致）。
  - `actor_scene.mjs` / `pipe_gun_visuals.mjs` / `index.js` で長物銃装備時に `RifleAim` / `RifleAimMove` を使うよう切り替え（`pipe_pistol` は従来の `GunAim` / `GunAimMove` を維持）、顔を遮らず背中側へのストック貫通もない自然な高さ・角度へ調整。
  - `sw-assets.js` を `v73` / `2.28.1` へ更新（関連 `?v=73` 同期）。
- **なぜ**：初版のライフル構えが拳銃用 `GunAim` 流用で顔の前に高く浮き気味だったため、長物専用の自然な構えへ手直しするため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **464 / 464 pass**（新規 2 件追加）。実ゲーム 3 角度（右側面・右前 45°・右後ろ 45°）静止画 `docs/previews/sol36/ingame_rifle_stance.png` を目視検品し、顔遮蔽ゼロ・背中貫通ゼロ・銃口＆発砲エフェクト一致を確認。

## 2026-12-04 — 2.28.0 手製パイプ銃2種（リボルバー＆ボルトアクションライフル）Blender GLB 造形＆統合（Round 35 / Sol 6.2）
- **やったこと**：
  - `アセット倉庫/アート倉庫` の 4 面図リファレンス 2 枚をもとに、**Sol 6.2（`openai-codex` / `high`）** が `tools/build_pipe_guns.py` で `assets/models/pipe_guns.glb`（265,112 bytes、各銃 1 メッシュ・1 ドローコール）を制作。
  - `js/pipe_gun_visuals.mjs` / `js/actor_scene.mjs` / `js/index.js` で Tier 2 の `pipe_pistol`（`PipeRevolver`）と `pipe_shotgun`（`PipeRifle`）を `GunGrip` ソケットへ統合（右手グリップ・左手支持・マズル＆リコイル一致・近接/暗殺時非表示・通常銃切替）。
  - 並行して、隔離 worktree 用の Node.js 完全 UTF-8 ランナー `tools/run_overnight_deepseek.mjs`（4 重厳格ガード＋20 分タイムアウト）を整備・稼働。
  - `sw-assets.js` を `v72` / `2.28.0` へ更新（`js/pipe_gun_visuals.mjs`, `assets/models/pipe_guns.glb` 追加・`?v=72` 同期）。
- **なぜ**：序盤チャンバラから初めて解禁される Tier 2 手製パイプ銃に、リファレンスどおりの終末クラフト感と手触りを持たせるため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **462 / 462 pass**（既存 458 件無改変＋新規 `pipe_guns_gltf.test.mjs` 4 件）。総箱数 1,360 不変、Blender 二重ビルド SHA-256 一致、静止画 2 枚（`docs/previews/sol35/pipe_guns_sheet.png`, `ingame_pipe_guns.png`）目視合格。

## 2026-12-03 — 2.27.0 刻々と移ろう空・星空（月暈・天の川・オーロラ）＆境界川リアルタイム水面＋スキル化（Round 34 / Sol 6.2）
- **やったこと**：
  - `アセット倉庫/アート倉庫` のコンセプトアート 4 枚を直接参照し、**Sol 6.2（`openai-codex` / `high`）** により `js/sky_water.mjs` を新設・`day_night.mjs` / `scenery.mjs` / `render_profile.mjs` / `index.js` へ統合。
  - 24 時間連続する太陽軌道・朝焼け/青空/夕焼け/薄明/夜空・薄雲・満天の星・天の川・三日月と月暈・深夜オーロラを単一シェーダーで実装し、南東池〜外周湖を結ぶ清流「境界川」と共有ユニフォームでリアルタイム反射（浅瀬のエメラルドグリーン＆川底小石、薄明残照・月光・オーロラの映り込み、岸辺の苔岩＆葦）を実現。
  - 本設計をスキル化（`.agents/skills/postapoc-sky-water/SKILL.md` および `~/.hermes/skills/postapoc-sky-water/SKILL.md`）。
  - 夜間バッチ用に、Sol 専有ファイルと競合しない 10 フェーズ計画書 `docs/OVERNIGHT_DEEPSEEK_PLAN.md` と自動ループランナー `tools/run_overnight_deepseek.ps1` を整備。
  - `sw-assets.js` を `v71` / `2.27.0` へ更新（`js/sky_water.mjs` をキャッシュ登録）。
- **なぜ**：3D 描画の空気感を決定づける空・星空・水源＆川を Sol 6.2 で最高水準の原型として確立し、スキル化して他作品へも横展開できるようにするため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **458 / 458 pass**（既存 449 件無改変＋新規 `sky_water.test.mjs` 9 件）。総箱数 1,360 / 1,400（増 0）、空・水面・石・葦の合計 4 ドローコール。静止画 4 枚（`docs/previews/sol34/water_day.png`, `water_twilight.png`, `water_night_stars.png`, `highway_dawn.png`）目視合格。

## 2026-12-03 — 2.26.0 既存廃墟4棟すべての真っ暗廃墟ファサード統一＆建築・ライティング規格スキル化（Round 33 / DeepSeek 4.1）
- **やったこと**：
  - Sol 6.2 の「境界マート」リファレンスとライティング二極化基準をスキル化（`.agents/skills/postapoc-building-lighting/SKILL.md` および `~/.hermes/skills/postapoc-building-lighting/SKILL.md`）。
  - 新スキル＋1 棟ずつ分割＋`--reasoning low` の運用で、**DeepSeek 4.1（`commandcode` 枠）** により残り 3 棟を `js/ruin_facade.mjs` へ展開完了：
    - **33-A `office`（境界開発ビル）**：Canvas 劣化看板 7 パネル、1F 受付＆消灯蛍光灯＆書類箱、2F 傾いたデスク、割れ窓サッシ、旧発光灯マスク。
    - **33-B `apartment`（境界ハイツ）**：劣化館銘板、扉の開いた集合ポスト、ベランダ格子＆物干し竿と干し布、1F/2F 部屋番号、古カレンダー、消灯シーリング 8 基、旧発光灯＆旧手すりマスク。
    - **33-C `warehouse`（第2整備倉庫）**：ステンシル看板、巻き上げシャッター収納箱＆歪んだスラット、警戒縞ボラード、消火器箱、換気フード＆ダクト、「安全第一 / BAY-2 / 立入禁止」貼り紙、工具棚・作業台・パレット・金属樽・吊り下げ高天井消灯ランプ 6 基、旧発光灯マスク。
  - `sw-assets.js` を `v70` / `2.26.0`、`index.js` の `ruin_facade.mjs?v=70` へ同期（同時の `2.25.1` 主人公モーション修正も包含して一括検証）。
- **なぜ**：「Sol 6.2 で原型 → スキル化 → DeepSeek 4.1 で量産」のハイブリッド生産ラインを実証し、中央の既存廃墟 4 棟すべてをポストアポカリプス基準へ統一するため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **449 / 449 pass**（`ruin_facade.test.mjs` 7/7 pass）。4 棟すべて追加ドローコール 5・完全無灯火（`emissive` 0・`Light` 0・`porchLight` なし）・総箱数 1,360 不変。
- **つまずいた点・対処**：3 棟まとめて `--reasoning medium` で DeepSeek に渡すと推論トークン上限に当たったため、**1 棟ずつ＋`--reasoning low`** へ切り替えたところ 3 棟すべて一発で高品質通過した。

## 2026-12-03 — 2.25.1 主人公の走りと近接の振りを修正

- 走りの膝とつま先を進行方向へそろえ、接地幅を約24 cmから16 cmに縮小。上体の上下動を抑え、腕振りを前後に広げた。
- 木の棒・バット・ハンマー・日本刀の通常近接13クリップで、肩と腰を使った振りかぶりから振り抜きまでをBlenderで再作成。ゲーム本体の攻撃時刻に合わせてクリップを再生する。プレイヤー用14クリップの出力キーを差し替え、GLBは従来と同じ1,217,620バイトになった。
- `node --test zombie-rogue/tests/*.test.mjs` は449件すべて通過。デスクトップChromeの実ゲームで走行と木の棒の2連撃を撮影し、別の試行でゾンビへの命中とヒットストップ時の同期も確認した。比較動画は左が修正前、右が修正後。確認用の前方カメラで撮ったスロー再生。[比較動画](./previews/player-motion/comparison.mp4)

## 2026-12-03 — 2.26.0 集合住宅跡「境界ハイツ」の真っ暗廃墟ファサード（Round 33-B / DeepSeek 4.1）
- **やったこと**：
  - `js/ruin_facade.mjs` の `BUILDERS` に `apartment`（`apartment@56,-2`）を追加。`store` / `office` と同じ `makeWeatheredSignAtlas` ＋ `createFacadeBatch`（追加ドローコール 5・材質別 1 バッチ）で、Canvas 劣化館銘板「境界ハイツ / KYOUKAI HEIGHTS」、錆びた集合ポスト（3 枚の扉が開き中は空）、1F/2F 窓サッシ＋`brokenWindow` の割れガラス片、2F 廊下の錆びた手すり格子＆傾いた物干し竿と干し布、軒先のひび割れ庇と室外機、1F「101」「102」／2F「201」「202」の部屋番号、朽ちたローテーブル・傾いた本棚・段ボール・消灯シーリング枠・古カレンダー貼り紙・床のガラス片を実装。
  - `apartmentLegacyBox` で旧 `light` 蛍光灯 8 灯・旧平板ガラス 7 枚・旧窓枠の暗箱・旧ベランダ手すり／物干し竿を描画インデックスだけ縮退（当たり判定と総箱数は不変）。ドローコール `assertDarkFacade` 上限 8 に対し実測 5、`emissive` 0・追加 `Light` 0・`porchLight` なしの完全無灯火。
  - `tests/ruin_facade.test.mjs`：`DISPATCHED` に `apartment` を追加、テスト 2 の untouched control を未登録の `warehouse` へ差し替え、`apartment` の完全無灯火・アトラス 1 枚・`dispose()` 一回解放・歩行経路（入口→1F 奥室、入口→東階段→2F 廊下）・物資回収（`apartment-1f` / `apartment-2f`、階違いでは拾えない）の検証を追加。
- **なぜ**：Sol 6.2 が確立した「真っ暗な廃墟」原型（`store`）と `office` の横展開手順を、ベランダ付き 2 階建て集合住宅という別タイプへ適用し、残る `warehouse` だけを残すため。
- **検証**：`node --test zombie-rogue/tests/ruin_facade.test.mjs` **6 / 6 pass**、`node --test zombie-rogue/tests/*.test.mjs` **445 / 445 pass**（既存は無改変、新規 2 件追加）。総箱数 1,360 不変、コライダー配列・`map.boxes` の JSON も不変をテストで確認。
- **残したこと**：`sw-assets.js` のキャッシュ版（現行 `v68` / `2.25.0`）は今回の指示で編集対象外としたため未更新。ブラウザへ反映する際は統合側で `v69` / `2.26.0` へ上げ、`js/index.js` の `ruin_facade.mjs?v=68` → `?v=69` を同期すること。
- **つまずいた点・対処**：`apartment` は正面壁の外にベランダ（+z 1.78m）を持つため、`apartmentLegacyBox` の棟内外ガードをベランダ分だけ広げないと旧手すり・物干し竿を 1 本もマスクできなかった。ガードを `x ±.12 / z ≤ d/2+1.78` に限定した上で、手すり笠木・縦桟・物干し竿・旧窓台の形状条件を個別に判定している（隣接する他棟の箱には触れない）。

## 2026-12-03 — 2.25.0 ポストアポカリプス「真っ暗な廃墟」お手本（廃墟コンビニ「境界マート」/ Round 32 / Sol 6.2）
- **やったこと**：
  - **Sol 6.2（`openai-codex` / `high`）** により、`js/ruin_facade.mjs` を新設し、廃墟コンビニ（`store @ 6, 46`）を停電・完全無灯火のポストアポカリプス廃墟リファレンスとして構築。
  - 昼は錆びた「境界マート 24H」看板・折れた庇・割れガラス戸・消灯自販機・室外機、夜（ライトOFF）は不気味な月光シルエット、夜（ライトON）は壊れたレジ・傾いた陳列棚・特売貼り紙・STAFF ONLY・床の割れガラス片が浮かび上がる演出を、共通アトラス＆バッチ結合ヘルパー＋`BUILDERS` ディスパッチ構造で実装。
  - `sw-assets.js` を `v68` / `2.25.0` へ更新（`js/ruin_facade.mjs` 追加・関連 `?v=68` 同期）。
- **なぜ**：全建物が明るい「営業中の街」になるのを避け、ポストアポカリプスらしい真っ暗な廃墟の造形＆ライティング基準を Sol 6.2 で確立し、次段の DeepSeek 4.1 による残り廃墟展開＆ワールド再配置のマスター基準にするため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **443 / 443 pass**（既存 439 件無改変＋新規 `ruin_facade.test.mjs` 4 件）。総箱数 1,360 / 1,400（増 0）、追加ドローコール 5、ブラウザエラー 0。静止画 3 枚（`docs/previews/sol32/store_day.png`, `store_night_dark.png`, `store_night_lit.png`）目視検品済み。

## 2026-12-03 — 2.24.0 南北2大路傍ランドマークいいとこ取り統合＆省消費マニュアル整備（Round 31 / DeepSeek 4.1）
- **やったこと**：
  - A/B比較（Hermes-A「廃バス待合所『境界北口』」vs Codex-B「廃道路管理詰所『R2』」）の結果を踏まえ、次回からクォータ制限・箱数上限に引っかからないための標準マニュアル `docs/LANDMARK_AND_AGENT_GUIDE.md` を作成。
  - **DeepSeek 4.1（`commandcode` 枠・Codex 枠ゼロ消費）** により両ランドマークを工房本体へいいとこ取り統合：
    - `js/ab_bus_shelter.mjs`（北・東路肩）＋ `js/ab_road_office.mjs`（南・西路肩・装飾を描画専用局所バッチへ分離）を `map.roadsideLandmarks` へ登録。
    - 両棟とも `porchLight` で `findCampLight` を再利用し追加光源ゼロで夜間ライト OFF 時の視認性を確保、`scenery.mjs` で低い平屋への旧ビル垂れツタ除外、`field.mjs` で屋内限定回収（壁越し回収不可・150秒クールダウン）を統一。
    - `sw-assets.js` を `v67` / `2.24.0` へ更新（2モジュール追加・関連 `?v=67` 同期）。
- **なぜ**：Hermes-A の高密度な造形＆クリーン設計（`roadsideLandmarks`＋局所バッチ＋既存不変）と、Codex-B の夜間玄関灯による探索誘導の強みを両方活かしつつ、総箱数 1,400 上限に余裕を持たせるため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **439 / 439 pass**（既存428件無改変＋待合所8件＋詰所3件）。総箱数は 640m / 1,200m / 2,000m すべて **1,360 / 1,400**（余裕 40 箱）。
- **つまずいた点・対処**：DeepSeek 4.1 が全ファイル編集・テスト成功後にセルフレビュー思考ループへ入ったため、439/439 pass を確認してタスクを停止し、親側で `?v=67`・`sw-assets.js`・ドキュメント更新・コミットを完了。

## 2026-12-03 — 2.23.0 ジャーマンスープレックス（ペアクリップ移植＆ランタイム同期統合 / Round 30 / Sol 6.2 × DeepSeek 4.1）
- **やったこと**：
  - **Sol 6.2（`openai-codex`）**：`tools/survivor_german.py` で `muscle-detective/assets/glbs/german_v4.glb`（読み取り専用）の `Backdrop_A_V4H` / `Backdrop_B_V4H` を共通原点・`+Y` 前方の19ジョイントへリターゲットし、`survivor.glb` に `StealthKill_German`（投げ手）と `StealthVictim_German`（受け手）を追加（計36クリップ・1,217,620 bytes、既存34クリップはバイト一致）。5フェーズ×2視点の確認シート `docs/previews/sol30/german_suplex_sheet.png` を生成・目視確認。
  - **DeepSeek 4.1（`commandcode`）**：`stealth_finish.mjs` に `german`（`duration = 40/24` 秒、`hitAt = 0.625`、`backOffset = 1.03` m、`hideWeapon = true`、全4近接武器対応）を追加。`actor_scene.mjs` で発動中は武器を隠して素手クラッチとし、敵側をプレイヤーと同原点・同向きで `StealthVictim_German` 同期再生（女山賊は別リグのため安全フォールバック）。`index.js` でインパクト時に重めヒットストップ（0.09s）/揺れ（0.24）/打撃音を発火し、終了時に敵座標と `deathAnim`（`zrRagdoll`）を後方 `1.03m` へ固定。
- **なぜ**：背後からのステルスキルに迫力あるプロレス投げ技を加え、2体のキャラクターが完全に噛み合って宙を舞い叩きつけられる手触りを実現するため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **428 / 428 pass**（資産テスト 15/15、`stealth_finish.test.mjs` 8/8）。Blender 4.5 の二重ビルド完全一致、元 GLB 不変。
- **つまずいた点・対処**：DeepSeek 4.1 の最終ステップでスクショ Vision API がタイムアウトして空転していたため、実装・テスト完了と `deathAnim` ラグドール干渉対策を確認した上でタスクを打ち切り、デバッグ用 `window.__zrDebug` を除去してリリース仕上げを行った。

## 2026-12-03 — 2.22.0 近接ステルスキル専用モーション6種（`survivor.glb`）＆武器別ランダム演出統合（Sol 6.2 × DeepSeek 4.1 並列）
- **やったこと**：
  - **Sol 6.2（`openai-codex` 枠）による近接ステルスキル専用モーション6種追加（`tools/build_survivor.py`, `assets/models/survivor.glb`, `tests/survivor_gltf.test.mjs`, `docs/previews/sol29/stealth_kill_sheet.png`）**：
    - `StealthKill_Backstab`（0.90s・背後急所突き）、`StealthKill_Throat`（0.92s・首元一閃）、`StealthKill_Choke`（1.05s・背後絞め落とし）、`StealthKill_Sweep`（0.95s・足払い＆追撃）、`StealthKill_Skull`（0.95s・後頭部強打）、`StealthKill_Iai`（0.88s・居合抜き）の 6 クリップを追加（合計 34 クリップ・1.18MB・既存 28 クリップはバイト単位で完全不変）。
    - 6 種 × 3 位相 × 2 視点（36 セル）の検品シートを Blender でレンダリング＆目視検品済み。
  - **DeepSeek 4.1 Flash（`commandcode` 枠）によるランタイム演出統合（`js/stealth_finish.mjs`, `js/actor_scene.mjs`, `js/index.js`, `tests/stealth_finish.test.mjs`）**：
    - 装備武器（棒・バット・ハンマー・日本刀）に応じた 6 種からの連続被りなしランダム抽選、発動中の専用クリップ優先スクラブ再生、ヒット瞬間（`hitAt`）に合わせた致命ダメージ確定・ヒットストップ・揺れ・技名バナー（`暗殺：居合抜き！` 等）を実装。
  - `survivor.glb?v=65` / `survivor_visuals.mjs?v=65` / `actor_scene.mjs?v=65` 統一、`sw-assets.js` を `v65` / `2.22.0`（`js/stealth_finish.mjs` 追加）へ更新。
- **なぜ**：第29弾。ユーザー要望「近接ステルスキルに専用モーションをつけて欲しい。たくさんあると嬉しい」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **423/423 パス**（新規：`stealth_finish.test.mjs` 5件、`survivor_gltf.test.mjs` +2件）。`docs/previews/sol29/stealth_kill_sheet.png` 目視検品済み。

## 2026-12-02 — 2.21.0 序盤投擲暗殺武器3種（投げナイフ・手裏剣・クナイ）＆未警戒敵の目標点ベース巡回移動
- **やったこと**（第27弾：Sol 6.2 / Codex 枠、第28弾：DeepSeek 4.1 Flash / CommandCode 枠、レビュー・統合：親）：
  - **投擲暗殺武器 3 種＆遠距離無音ステルスキル（`js/throwing_knife.mjs`, `js/craft_icons.mjs`, `js/field.mjs`, `js/index.js`, `tests/throwing_knife.test.mjs`）**：
    - 開始直後からクラフト可能な無音投擲武器 3 種を追加：
      1. **手製投げナイフ**（鉄くず×1 → 3本・射程 18m・通常 42）
      2. **手製手裏剣**（鉄くず×1 → 4枚・射程 15m・超連射 CD 0.24s・通常 30＋出血付与）
      3. **手製クナイ**（鉄くず×1＋布×1 → 3本・最長射程 24m・高威力 58＆強よろめき）
    - 未警戒の敵へ命中すると壁遮蔽を考慮した上で **遠距離ステルスキル（即死 999・`遠距離暗殺！` バナー・隠密＆斬撃 XP）** が成立。左ドックボタン／`Q` キーで投擲、3 種それぞれの 3D 飛翔シルエット＆専用 8×8 アイコン実装、在庫切れ時は所持中の別種へ自動切替。
  - **未警戒敵の激しいふらつき廃止＆目標点ベースの自然な巡回移動（`js/stealth.mjs`, `tests/stealth.test.mjs`）**：
    - 原作 `smokeT` 由来のクネクネ蛇行を上書き廃止し、10〜22m 先の目的地へ真っすぐ歩行 → 到着後 2.2〜4.8 秒立ち止まって周囲を警戒 → 次の巡回先へ移動（引っかかり時は自動再選択）する自然なパトロールへ刷新。
  - `stealth.mjs?v=64` / `combat.mjs?v=64` 統一、`sw-assets.js` を `v64` / `2.21.0`（`js/throwing_knife.mjs` 追加）へ更新。
- **なぜ**：第27〜28弾。ユーザー要望「しばらく銃は手に入れられないけど、投げナイフ・手裏剣・クナイは作れて遠距離ステルスキル可能に」「敵のふらつきが激しいから目標を持った自然な移動にしてステルスキルしやすく」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **416/416 パス**（新規：`throwing_knife.test.mjs` 14件、`stealth.test.mjs` +6件）。

## 2026-12-02 — 2.20.0 リアルタイム昼夜サイクル・夜の視界悪化＆懐中電灯・暖炉の明かりシステム
- **やったこと**（実装委託：Sol 6.2 / Codex 枠、レビュー・統合：親）：
  - **リアルタイム昼夜サイクル（`js/day_night.mjs`, `js/index.js`, `tests/day_night.test.mjs`）**：
    - 1日＝6分（360秒、08:00 スタート）で昼 → 夕焼け → 夜 → 朝焼けへ滑らかに循環。上部 HUD に時刻＆アイコン（`☀` / `🌇` / `🌙` / `🌅`）を常時表示し、日没・夜の入りに1回ずつ通知。
  - **夜の視界悪化＆空・霧・月光ライティング（`js/render_profile.mjs`, `js/scenery.mjs`）**：
    - 夜間は環境光・太陽光が月明かりレベルへ落ち、空ドームも深い群青へ変化。広域マップの霧視界が昼の **240m → 30m** へ大幅に悪化。
  - **携帯ライト（懐中電灯）＆焚き火・暖炉・家の明かり（`js/render_profile.mjs`, `js/index.js`）**：
    - 左ドックに `[ライト]` ボタン（`L` キー対応）を追加。点灯で前方 34m をスポットライト照射＆霧視界を 54m へ押し広げる一方、敵の視認距離が消灯時 `×0.65` → 点灯時 `×1.38` へ上がるリアルなトレードオフを実装。
    - 近くの暖炉・焚き火・拠点・家にも夜間の暖色環境明かり（`campLight`）を追加（`castShadow = false`・追加ドロー 0）。
  - `render_profile.mjs?v=40` を全 import 元で統一、`sw-assets.js` を `v63` / `2.20.0`（`js/day_night.mjs` 追加）へ更新。
- **なぜ**：第26弾。ユーザー要望「昼夜の概念はある？あるなら夜は視界を悪く。明かりが重要に」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **396/396 パス**（新規 `day_night.test.mjs` 4件）。

## 2026-12-02 — 2.19.0 序盤の謎飛び道具廃止・近接チャンバラ統一＆人間敵への近接武器装着
- **やったこと**（実装委託：DeepSeek 4.1 Flash / CommandCode 枠、レビュー・統合：親）：
  - **山賊の謎飛び道具を完全廃止（`js/humans.mjs`, `tests/humans.test.mjs`）**：`HUMAN_DEFS.bandit.baseKind` を `'spitter'` → `'walker'` へ変更し、全人間敵（山賊・盗賊・武装強盗）を近接戦闘へ統一。`pickHumanWeapon(variant, seed)` を追加（山賊＝棒/バット、盗賊＝刀/棒、武装強盗＝ハンマー/バット）。
  - **序盤・中央エリアの酸スピッター出現ゲート（`js/combat.mjs`）**：武装 Tier 2 未満または中央境界街（半径 120m 以内）では `spitter` を近接ゾンビ（`walker` / `runner`）へ置換。
  - **人間敵への近接武器モデル装着（`js/actor_scene.mjs`）**：男性人間敵の `meleeSocket` へ共有ジオメトリ・マテリアルで近接武器（棒・バット・ハンマー・日本刀）を装着（20m超の遠景LODでは自動非表示）。
  - `arsenal.mjs?v=24` / `combat.mjs?v=62` / `actor_scene.mjs?v=62` 統一、`sw-assets.js` を `v62` / `2.19.0` へ更新。
- **なぜ**：第25弾。ユーザー報告「敵の飛び道具がいまいちなんなのかわからないけど、序盤は敵も銃器を持っている可能性は低く、チャンバラの世界」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **392/392 パス**（新規 2件）。

## 2026-12-02 — 2.18.0 装備の隠密性ステータス＆防御力とのトレードオフ強化・UI常時可視化
- **やったこと**（実装委託：DeepSeek 4.1 Flash / CommandCode 枠、レビュー・統合：親）：
  - **防御力 ↔ 隠密性トレードオフ再設計（`js/armor.mjs`, `tests/armor.test.mjs`）**：
    - 全15防具の `stealthMul` を再設計し、軽装（ボロ布フード `+15%`、革ベスト `+6%`、夜鴉マント `+38%`、布レギンス `+10%` 等）は見つかりにくく、重装（鎖帷子 `-22%`、黒鋼フルヘルム `-24%`、防弾ベスト `-28%`、重装強化鎧 `-48%` 等）ほど防御力と引き換えに隠密性が大きく低下するように強化（`stealthMul` クランプ `[0.55, 2.2]`）。
    - `stealthRatingOf()` / `formatStealthRating()` を新設し、`armorTotals()` に `stealthRating` を追加。
  - **UI 常時可視化（`js/index.js`, `css/game.css`）**：
    - クラフトの防具タブ・バッグの装備タブの全カードに隠密性（緑 `.zr-st-good` / 赤橙 `.zr-st-bad`）を常時表示し、合計チップにも `隠密 +XX% / -XX%` を追加。ステータス画面にも装備×成長の総合視認倍率＆隠密性を併記。
  - `armor.mjs?v=14` を全 import 元で統一し、`sw-assets.js` を `v61` / `2.18.0` へ更新。
- **なぜ**：第24弾。ユーザー要望「装備のステータスに隠密性を加える。防御力の高い装備ほど隠密性が低いトレードオフの関係」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **390/390 パス**（新規 4件）。

## 2026-12-02 — 2.17.0 移動速度・スニーク速度の成長要素（脚力 `athletics`）を追加
- **やったこと**（実装委託：DeepSeek 4.1 Flash / CommandCode 枠、レビュー・統合：親）：
  - **脚力（`athletics`）＆移動・隠密速度成長（`js/growth.mjs`, `js/index.js`, `tests/growth.test.mjs`）**：
    - `STAT_DEFS` に第4の能力 `athletics`（脚力）を追加。歩く・走るほど育ち、通常移動速度が徐々に上昇（`MAX_MOVE_SPEED_MUL = 1.55` で上限キャップ）。
    - スニーク（しゃがみ・伏せ）移動で `stealth`（隠密）と `athletics` の両方が育ち、スニーク移動速度も上昇（`MAX_SNEAK_SPEED_MUL = 1.65` で上限キャップ）。
    - 徒歩移動距離を 2m 単位で積算して `awardMoveGrowth` を付与、レベルアップ時は通知表示。料理・コンボ等と重なっても物理が壊れない最終速度安全上限（`×1.85`）と、バッグ → ステータス画面での現在速度倍率表示を追加。
    - `makeNode()` の NaN 安全化と旧セーブデータ後方互換（`athletics` 欠落時の Lv.1 補完）も整備。
  - `growth.mjs?v=13` を全 import 元で統一し、`sw-assets.js` を `v60` / `2.17.0` へ更新。
- **なぜ**：第23弾。ユーザー要望「成長要素に移動速度。走ったり移動したりするとだんだん早くなる。スニークでも早く動けるようになる。ある程度の限界はある」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **386/386 パス**（新規 5件）。

## 2026-12-02 — 2.16.0 640m 拡張可能オープンワールド（5バイオーム＆O(1)ローカルナビ）＋乗り物用の繋がったハイウェイ網
- **やったこと**（第21弾：DeepSeek 4.1 Flash / CommandCode 枠、第22弾：Sol 6.2 / Codex 枠、レビュー・統合：親）：
  - **無制限拡大対応オープンワールド基盤＆5バイオーム（`js/world_biomes.mjs`, `js/open_world_nav.mjs`, `js/frontier_map.mjs`, `js/scenery.mjs`, `js/render_profile.mjs`, `js/zone_spawn.mjs`, `js/index.js`, `tests/open_world.test.mjs`）**：
    - `FRONTIER.half` を `108 → 320`（640m × 640m・面積 約8.8倍）へ拡張。将来 `600`（1.2km）や `1000`（2km）へ定数1つで拡大できる関数ベース設計へ刷新。
    - 座標 `(x, z)` から決定論的に 5 バイオーム（**境界街／赤土の荒野／深い原生林／南の大湖・湿地帯／旧国道・工業廃墟**）を返す `biomeAt()` を導入し、エリア移動時のバナー表示＆バイオーム別ゾーン連動スポーンを実装。
    - プレイヤー周囲 ±56m だけ局所 BFS する `O(1)` 軽量ナビ `createOpenWorldNav` を導入（2km 四方でも 50ms 未満で動作することをベンチテスト保証）。
    - 外周 4 バイオームに登れる岩丘・見晴らし丘・送電鉄塔・大湖＆木橋・延長国道を追加し、連山リング・カメラ描画距離（420m）・フォグ（65〜240m）を `half` 連動化。
  - **将来的な乗り物用の繋がったハイウェイ網＆車線クリアランス（`js/frontier_map.mjs`, `js/road_props.mjs`, `tests/highway_drive.test.mjs`）**：
    - 幅 10m の **外周環状ハイウェイ（R=230m）＋東西横断ハイウェイ＋南北縦断ハイウェイ** を全バイオームへ接続（中央の住宅集落・廃墟4棟・池・丘・高架橋脚は無傷維持、総箱数 1,310 個）。
    - 640m・1,200m・2,000m 四方の 3 サイズすべてで、半径 1.8m 車両の `collideCircle` により中心線＆左右 ±3.2m の 3 レーン全線走破（押し戻し 0 件）をテスト保証。
    - 路上プロップ（`road_props.mjs`）を 120 個 → 67 個（全7種維持）へ調整し、車線クリアランスを厳守。
  - `sw-assets.js` を `v59` / `2.16.0` へ更新（`js/world_biomes.mjs`, `js/open_world_nav.mjs` を追加）。
- **なぜ**：第21〜22弾。ユーザー要望「オープンワールドだからすごく広いワールドがいい（さらに拡大の余地も残す）」「将来的な乗り物の為に繋がったハイウェイも用意して」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **381/381 パス**（新規：`open_world.test.mjs`, `highway_drive.test.mjs`）。

## 2026-12-02 — 2.15.0 敵の被弾・痛がり・ノックバック・死亡崩れ落ちの脱コミカル＆リアル化（Sol 6.2 × DeepSeek 4.1 並列）
- **やったこと**：
  - **Sol 6.2（`openai-codex` 枠）による被弾・ダウン・痛がり・起き上がり5クリップ全面刷新（`tools/build_survivor.py`, `assets/models/survivor.glb`, `js/girl_pose.mjs`, `tests/survivor_gltf.test.mjs`, `tests/girl_pose.test.mjs`）**：
    - `HurtLight`（肩反動→顎引きガード）、`HurtHeavy`（腹を抱えて前屈みに折れ後ろ足で踏ん張る）、`Knockdown`（膝折れ→尻もち→右手かばい→跳ね返りなく背中から重く接地）、`PainHold`（ジタバタ廃止・傷を押さえて浅く呼吸するリアルな苦悶）、`Getup`（右半身寝返り→手のひら押し→片膝立ち→重い立ち上がり）へ刷新（1.12MB 維持、対象外23クリップ完全不変をバイナリ検証済み）。
    - 女山賊（`girl_pose.mjs`）も反りを抑えた踏ん張り・重みある崩れ落ち・呼吸の間へ調整。16位相×2視点の検品シート（`docs/previews/sol20/hit_reaction_sheet.png`）をレンダリング＆目視確認済み。
  - **DeepSeek 4.1 Flash（`commandcode` 枠）によるノックバック物理・死亡演出・フラッシュの脱コミカル化（`js/death_anim.mjs`, `js/combat.mjs`, `js/actor_scene.mjs`, `js/survivor_visuals.mjs`, `js/hit_reaction.mjs`, `tests/death_anim.test.mjs`, `tests/hit_reaction.test.mjs`）**：
    - `death_anim.mjs` のホームラン吹っ飛び・側転・バク転などの空中大回転＆ゴムボール跳ねを抑制し、重力の効いた地上崩れ落ち主体へ刷新。
    - `actor_scene.mjs` で死亡中（`!enemy.alive`）も新スキン自身に `Knockdown` を再生させ、旧ブロック用の板倒れ二重回転と地面潜りを解消。
    - 生存敵のノックバック初速上限と強い地面摩擦減衰（`stepKnockbackFriction`）で「一歩踏ん張って止まる」手応えにし、アーケード風の明るいオレンジ点滅フラッシュも控えめな暗赤シェードへ抑制。
  - 親セッションで `?v=58` 統一・`sw-assets.js` を `v58` / `2.15.0` へ更新。
- **なぜ**：第20弾。ユーザー要望「敵のノックバックや痛がり方を自然にしたい。ゾンビストライクの時のコミカル感は無くす」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **362/362 パス**（新規 12件）。`docs/previews/sol20/hit_reaction_sheet.png` 目視検品済み。

## 2026-12-02 — 2.14.0 ゾーン読み込み連動スポーン（亜空間タイマースポーン廃止）＆バッグUI微調整
- **やったこと**（実装委託：DeepSeek 4.1 Flash / CommandCode 枠、レビュー・統合：親）：
  - **ゾーン読み込み連動スポーン（`js/zone_spawn.mjs`, `js/combat.mjs`, `tests/zone_spawn.test.mjs`）**：
    - 広大マップ（`frontier`）の通常探索から、タイマーによる亜空間スポーンを完全廃止。
    - マップを 44m 四方のゾーン（5×5＝25ゾーン）に分割し、未ロードのゾーンが読み込み圏内（92m）に入った瞬間に1回だけエリア特性（開始ゾーン安全・西の山賊エリアは人間敵多め・東集落＆池は控えめ・その他ゾンビ多め）に応じて 0〜2 体を抽選・配置（プレイヤーから最低 26m 以上離す）。
    - 同じ場所に留まり続けても亜空間から追加湧きせず、110m 以上離れて 240 秒以上経過したゾーンのみ再抽選可能に。拠点防衛イベント（`f.defending`）時のみ外縁から襲撃隊が出現。
  - **バッグ UI レイアウト微調整（`css/game.css`, `js/index.js`）**：バッグ「アイテム」画面で素材グリッドまで一続きに見やすく整理し、横持ちスマホでの `[バッグ]` / `[クラフト]` ボタン高さを最適化。
  - `sw-assets.js` を `v57` / `2.14.0` へ更新（`js/zone_spawn.mjs` を追加）。
- **なぜ**：第19弾。ユーザー要望「ランダムスポーンだけど、いきなり亜空間から現れるのではなく、ゾーンを読み込んだ時に敵も一緒にスポーン判定してほしい」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **350/350 パス**（新規 `zone_spawn.test.mjs` 9件）。

## 2026-12-02 — 2.13.0 バッグ／クラフト2画面分離＋薬で感染回復＋食料・満腹度システム
- **やったこと**（実装委託：DeepSeek 4.1 Flash / CommandCode 枠、レビュー・統合：親）：
  - **バッグ／クラフト 2ウィンドウ分離（`js/index.js`, `css/game.css`）**：上部 HUD のボタンを **`[バッグ]`** と **`[クラフト]`** に分離。
    - **🎒 バッグ**：`アイテム`（体調サマリー＋薬を飲む／非常食／手当て／ろ過器のワンタップ使用＋日本語名付き素材グリッド）・`装備`（所持済みの武器・防具のみ切替）・`ステータス`（成長）の3タブへ整理。
    - **🔨 クラフト**：武器・防具・建築・精製・拠点・罠・乗物の製作・強化に特化（バッグとの相互切替ボタン付き）。
  - **薬による感染回復（`js/field.mjs`, `js/index.js`）**：新アクション `use_meds`（薬×1 → 感染-40%・HP+10）を追加。既存の `medkit`（手当て）にも感染-15%を付与。
  - **食料＆満腹度システム（`js/field.mjs`, `js/structures.mjs`, `js/houses.mjs`, `js/humans.mjs`, `js/combat.mjs`, `js/craft_icons.mjs`）**：
    - `food`（初期2）と `hunger`（100→0%、約7.5分で空腹）を追加。満腹70%以上で移動+5%、0%で移動-15%＋緩やかな空腹ダメージ。
    - `eat_food`（非常食：満腹+45%・HP+12）、調理台 `cook_meal` の `food` 消費対応（満腹+85%・HP+60・感染-15%）、探索・廃墟コンビニ・人間敵ドロップ・親切な家・行商人取引へ食料入手ルートを追加。
    - 上部 HUD に感染バーと並んで **満腹バー（`満腹 XX%`）** を常時表示、`food` / `bag` アイコンを追加。
  - `sw-assets.js` を `v56` / `2.13.0` へ更新。
- **なぜ**：第18弾。ユーザー要望「感染は薬で回復？食料の概念があったほうがリアル」「所持品と強化・製作が1ウィンドウに混ざって分かりにくい」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **341/341 パス**（新規 `food_meds_ui.test.mjs` 10件）。

## 2026-12-02 — 2.12.2 感染ゲージ＆危険ビネット常時表示・薬（赤十字）等アイコン視認性改善
- **やったこと**：
  - **感染 HUD ＆危険演出（`js/index.js`, `css/game.css`）**：プレイ画面上部ストリップへ「感染 XX%」のプログレスバーを常時表示（50%で黄警告、75%で赤脈打ち＋「感染 危険」）。感染 55% 以上で画面外周に毒紫緑のビネットが出現し、75% 以上で脈打ち強化。さらに 50% / 75% / 90% 到達時に浄化手段（ろ過器・暖炉・水）を案内する警告テロップを追加。
  - **アイコン視認性改善（`js/craft_icons.mjs`）**：`meds`（薬）を白地にクッキリ赤い十字マークへ、`infirmary`（救護所）を赤屋根＋赤十字へ刷新。あわせて `infection`（感染アイコン新設）・`filter`・`scrap`・`cloth`・`parts`・`fuel`・`gunpowder`・`steel` のシルエットも分かりやすく整理し、上部HUDにも薬の所持数を表示。
  - `sw-assets.js` を `v55` / `2.12.2`、`index.js` の `craft_icons.mjs?v=55` / `game.css?v=55` へ更新。
- **なぜ**：ユーザー報告「感染が限界に達したっていうステータスでゲームオーバーするが傍目にわからない」「アイコンがわかりにくすぎる、せめて薬くらいは十字マークに」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` 331/331 パス。

## 2026-12-02 — 2.12.1 階段・丘昇降時の視覚 Y スムージング＆敵の二重ボブ解消
- **やったこと**：
  - `js/actor_scene.mjs` に主人公・敵双方の視覚高さ `playerVisY` / `record.visY` の指数平滑（rate=14、空中は30、テレポート級段差は即スナップ）を導入し、0.25m 刻みの階段・丘を登る際に体全体が1フレームでカクッと縦シフトする問題を解消。
  - 生存中の敵に原作ブロックモデルの上下ボブ（`Math.abs(swing) * 0.04`）が二重に乗っていた点も `record.visY - old.root.position.y` で打ち消し。
  - `sw-assets.js` を `v54` / `2.12.1`、`index.js` の `actor_scene.mjs?v=54` へ更新。
- **なぜ**：ユーザー報告「階段上がるとき体全体がシフトするから結果として動きがガクガクしてる」への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` 331/331 パス。

## 2026-12-02 — 2.12.0 人間リグ全28モーション全面刷新・ランタイム位相同期＆女山賊ブレンド・殴り時消失バグ修正
- **やったこと**：
  - **人間リグ（`survivor.glb`）全28モーションのバイオメカニクス全面刷新（`tools/build_survivor.py`, `assets/models/survivor.glb`, `tests/survivor_gltf.test.mjs`）**：
    - Sol 6.2（`gpt-6.2-sol` / reasoning high）が Blender 4.5 で全クリップを刷新（1.12MB・単一512アトラス・19ジョイント・28クリップ維持）。
    - **歩行・走行（`Walk` / `Run` / `Crouch` / `GunAimMove`）**：単一サイン波を周期 Catmull-Rom 位相キーフレームへ刷新。接地60%/遊脚40%（`Run`は42%＋浮遊期）、踵着地（背屈+0.24rad）→足裏固定→爪先蹴り出し（底屈-0.56rad）、支持脚側への重心横シフト、滑らかな倍周期バウンス、骨盤ロール・胸郭逆回旋・頭安定化、動的肘ポールベクトルを導入。
    - **待機・エイム・近接コンボ・被弾/ダウン/起き上がり・ゾンビ**：`Idle` 非対称スタンス＆呼吸、近接13種の腰→胸→腕→手首の運動連鎖と武器別差別化、`Knockdown` 6段階／`Getup` 4段階、ゾンビの非対称引きずり足へ刷新。全クリップのキーフレームを **frame 0 起点** に修正し、ループ先頭 1/24 秒のフリーズも解消。
  - **ランタイムの位相同期・ブレンド・歩調同期（`js/survivor_visuals.mjs`, `js/actor_scene.mjs`）**：
    - `Walk ↔ Run ↔ GunAimMove` の歩行位相同期、0.18s クロスフェード、近接・被弾突入時の 0.06s ブレンド、`Root.quaternion` 欠損クリップへの identity トラック自動補完、主人公の `Idle ↔ Walk ↔ Run` ヒステリシス、敵の実移動速度に連動した歩調スケーリングを実装。
  - **女山賊リグの滑らかさ改善（`js/girl_pose.mjs`, `js/anime_girl.mjs`）**：
    - 状態遷移時のクォータニオン・スムーズブレンドを導入（1フレームワープ解消）、スローだった歩行周期を実移動速度同期へ修正し、骨盤ロール・肩連動・踵-爪先ロール・2段階起き上がりを追加。
  - **殴った時に敵が目の前から消えて再出現するバグを修正（`js/actor_scene.mjs`, `js/combat.mjs`, `js/survivor_visuals.mjs`）**：
    - 原作 `melee.js` の板倒れ（`z.down` → `old.inner.rotation.x`）と新スキンの仰向け `Knockdown` が二重回転して地面下に潜っていた問題を、生存中 `z.down` と `old.inner` 回転の打ち消しで完全解消。
    - 生存敵の過剰なノックバック初速（バット9・ハンマー15等）を現実的な上限（通常 2.6 m/s・爆風 4.2 m/s）へクランプし、ダウン中の強制座標ワープも廃止。`boundingSphere` 半径も `1.64 → 2.4` へ拡大。
  - `sw-assets.js` を `v53` / `2.12.0` へ更新、関連モジュールの `?v=` をすべて `53` へ統一。
- **なぜ**：第17弾。ユーザーから「人間のリグの動きがぎこちない・不自然」「殴った時のリアクションで目の前から消えて死んでないとまた現れる」という実機フィードバックを受けたため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **331/331 パス**（新規 5 件：ループ連続性、接地＆横重心、胸郭逆回旋＆頭安定化、ダウン/起き上がりの段階姿勢と Idle 収束、武器別軌道差）。Blender レンダリングシート（`docs/previews/sol17/motion_sheet.png`, `motion_sheet_side.png`）を目視検品済み。
- **残したこと**：iPhone 17 実機での 2.12.0 歩行・近接コンボ・被弾リアクションの手触り確認。

## 2026-12-02 — 2.11.0 歩ける2つの芝生丘・人家集落・連続ハイウェイ・南東の池＆桟橋・獣道による4エリア立体マップ再構成
- **やったこと**：
  - **歩ける2つの芝生丘（`frontier_map.mjs`, `scenery.mjs`）**：0.25m刻みの八角形テラス（直交2矩形で円を92%近似・透明 `walk` コライダー）＋ S字プロファイルの滑らかな頂点カラー丘陵メッシュ（+1ドロー）。北東の丘（+2.5m）に給水塔、南西の丘（+2.0m）に無線塔を載せて視線の高低差とランドマーク性を強化。
  - **4エリアの脈絡あるゾーニング（`frontier_map.mjs`, `ruin_buildings.mjs`, `houses.mjs`）**：
    - 東の住宅集落：民家2・親切な家・行商人の家（4軒）と集合住宅跡を石畳路地沿いに集約し、玄関を路地向きに統一。
    - 北西〜中央：東西3径間に延長した崩れた高架ハイウェイ＋南たもとに廃墟オフィス、旧国道沿いに廃墟コンビニ。
    - 南東の池（オアシス）：空を映す反射水面（既存水たまり InstancedMesh 統合・追加ドロー 0）＋岸辺の石28個・背の高い葦・睡蓮・北岸の朽ちた木の桟橋。
    - 西の工業＆山賊エリア：獣道の先に廃墟倉庫と怪しい家（山賊アジト）を固めて危険地帯を演出。
    - 4エリアを結ぶ曲線状の土の獣道4本を敷設。
  - `sw-assets.js` を `v52` / `2.11.0` へ更新。`CURRENT_WORK.md` に「しょぼいクオリティになった原因（再発防止メモ）」と「マルチエージェント運用メモ」を追記。
- **なぜ**：第16弾。ユーザーから「家の配置に脈絡がなく、土地が真っ平らでメリハリがない。人家は固めて、ハイウェイ・獣道・池・起伏を配置したい」という本質的な指摘があったため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **326/326 パス**（新規：本物の `collideCircle` + `groundHeight` による2つの丘の歩行登頂テスト、住宅集落クラスタテスト、池の非干渉テスト）。
- **残したこと**：実機プレイでの丘の登り心地・池と集落の眺めチェック。

## 2026-12-02 — 2.10.0 リファレンス準拠の高品質屋内家具7種（interior_props.glb）＆廃墟4棟 69 点の雑然レイアウト
- **やったこと**：
  - **屋内家具・生活プロップ7種 GLB（`tools/build_interior_props.py`, `assets/models/interior_props.glb`）**：リファレンス画像（`docs/interior_props_reference.jpg`）を描き起こし、Hermes × Sol 6.2 high が Blender 4.5 で7アセット（事務机＋CRT＋回転椅子／半開き引き出し＆カラーファイル付き書類棚＋段ボール／中身が見えるガラス扉冷蔵飲料ケース／落下商品付きコンビニ陳列棚／ドレープ布団＆枕付きベッド／ひび割れCRTテレビ台＋雑誌束／木箱3＋赤青ドラム缶2パレット）を単一 512×512 PNG アトラス・1マテリアル・515KB・5,250 tris で生成。
  - **廃墟4棟の雑然家具レイアウト＆旧箱家具撤去（`js/interior_props.mjs`, `js/ruin_buildings.mjs`, `js/index.js`）**：Hermes × DeepSeek 4.1 Flash が `planInteriorProps()` と `attachInteriorProps()`（7 `InstancedMesh`・`applyHeightFog`・`envMapIntensity=0.25`）を実装。オフィス22・コンビニ13・アパート18・倉庫16 の **合計 69 点** を 1F/2F/ロフトへ壁・階段・入口・物資と完全非干渉で配置し、旧箱家具を削除してフロンティア総箱数を 886 → 752 へスリム化。
  - `sw-assets.js` を `v51` / `2.10.0` へ更新（`js/interior_props.mjs`, `assets/models/interior_props.glb` 追加）。
- **なぜ**：第15弾。廃墟ビルの内装を簡易ボックスからリファレンス準拠の高品質ローポリ家具へ刷新し、探索時の「生活の痕跡・廃墟感」を大幅に引き上げるため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **323/323 パス**（新規：`interior_props_gltf.test.mjs` 4件、`interior_props_layout.test.mjs` 6件）。Blender レンダリングシート（`docs/previews/sol15/interior_props_sheet.png`）を目視確認済み。
- **残したこと**：iPhone 17 実機での屋内探索・フレーム時間チェック。

## 2026-12-02 — 2.9.0 リファレンス準拠の高品質廃車4種＋路上プロップ3種（road_props.glb）・階段修正＆雑然内装・ランドマーク刷新・売店/強化UI縦リスト化
- **やったこと**：
  - **高品質ローポリ廃車4種＋路上プロップ3種（`tools/build_road_props.py`, `assets/models/road_props.glb`, `js/road_props.mjs`）**：コンセプト・リファレンス（`docs/car_wreck_reference.jpg`）を描き起こし、Blender 4.5 で7アセット（セダン／軽トラ／半開き配達バン／パトカー／自販機／W断面ガードレール／傾いた電柱＆「止まれ」標識）を単一 512×512 PNG アトラス・1マテリアル・574KB・5,226 tris の GLB に統合。`road_props.mjs` で全7種を `InstancedMesh`＋接地影で国道・街路沿いへ決定論配置し、旧箱セダン・棒板標識を撤去。
  - **全4棟・計5本の階段バグ修正＆雑然内装追加（`js/ruin_buildings.mjs`）**：アパートの階段入口を塞いでいた間仕切り壁・オフィス階段の極狭踊り場・倉庫ロフト手すりの干渉・コンビニ外階段の屋根蓋を全解消し、実機 `collideCircle` + `groundHeight` での歩行テストを追加。オフィス・コンビニ・アパート・倉庫にデスク・倒れた椅子・商品棚・冷蔵ケース・ベッド・TV台・キッチン・ドラム缶・木箱群などの内装をモバイル箱数予算（900以内）で追加。
  - **3大ランドマーク＆廃墟外観のブラッシュアップ（`js/frontier_map.mjs`, `js/scenery.mjs`）**：崩れた高架橋の緑豆腐ブロックを垂れツタ＆立体低木＋錆びた鉄筋へ置換、給水塔に X 筋交い・中央太パイプ・点検キャットウォーク追加、無線塔を4隅トラス＋パラボラアンテナ2基＋避雷針＆障害灯へ刷新、廃墟4棟上縁からも繊細な垂れツタを追加（追加ドロー 0）。
  - **売店・アップグレード・クラフト UI 縦リスト刷新（`js/index.js`, `css/game.css`）**：見分けづらかったアイコン単体グリッドを廃止し、「アイコン＋名前・説明（常時表示）＋必要素材＋ワンタップ実行ボタン」の縦並びカードリストへ変更。タブにもラベル併記。
  - `sw-assets.js` を `v50` / `2.9.0` へ更新（`js/road_props.mjs`, `assets/models/road_props.glb` 追加）。
- **なぜ**：第14弾（描画オブジェクトの大幅クオリティアップ）およびユーザー実機プレイからのフィードバック（階段に入れない・内装ががらんどう・売店/強化UIが分かりにくい）への対応。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **313/313 パス**（新規：`road_props_gltf.test.mjs` 4件、`road_props_layout.test.mjs` 2件、`ruin_buildings.test.mjs` 実機物理階段ウォークスルー）。Blender レンダリングシート（`docs/previews/sol14/road_props_sheet.png`）＋Three.js ビューアで全7アセットを目視確認済み。
- **残したこと**：iPhone 17 実機での 2.9.0 総合チェック。

## 2026-12-02 — 2.8.0 廃墟の屋内ライティング・横たわり接地影・女山賊の顔かばい・ダウン追い打ち修正・屋内草除去
- **やったこと**：
  - **屋内ライティング（`interior_light.mjs`, `environment_surfaces.mjs`, `actor_scene.mjs`, `ruin_buildings.mjs`）**：廃墟4棟の屋内度 `indoorFactor` と灯具・床照り返し `aBounce` を CPU 頂点ベイク（6メッシュ・3,816頂点、オフィス2F天井ベイク輝度 0.389）、光の筋 8 本＋光だまり 40 箇所を InstancedMesh 2 つ（追加ドロー +2）で描画。屋内の人物も `onBeforeRender` で暗く馴染ませた。
  - **横たわり接地影＆高さ検証（`render_profile.mjs`, `actor_scene.mjs`, `survivor_gltf.test.mjs`）**：ダウン／撃破中の影を `0.95×2.05m`・`enemy.yaw` 向き・頭方向 0.45m オフセット・濃さ強化（追加ドロー 0）。女山賊の横たわり高さも骨実測で接地補正。
  - **女山賊の被弾ポーズ（`girl_pose.mjs`）**：`hurt_light` / `hurt_heavy` を両腕で顔をかばうポーズへ修正（手首—頭 ≈0.22m、実骨格テストで T ポーズ逆戻りを検出）。
  - **ダウン追い打ち修正（`hit_reaction.mjs`, `combat.mjs`）**：ダウン中の巻き戻しバグを廃止し、`pain` 中のみ +0.25s 延長（上限 +0.75s）、`knockdown` 後半〜`pain` 中ダメージ ×1.4、起き上がり後 1.2s ダウン無敵、着地土煙を追加。
  - **屋内草除去＆野草シール感軽減（`scenery_flora.mjs`, `scenery.mjs`, `env_overgrown.mjs`）**：廃墟4棟（+0.5m）と家の予約矩形から草花を除外し、苔マットを縮小して立体草束を増量。
  - 内部 `?v=` を全ファイルで統一し、`sw-assets.js` を `v49` / `2.8.0` へ更新（`js/interior_light.mjs` を追加）。
- **なぜ**：指示書第13弾。廃墟内が日向のまま天井だけ暗かった点、倒れた敵の影が小さく浮いて見えた点、女山賊の被弾が T ポーズ寄りだった点、ダウン追い打ちが巻き戻るバグを解消するため。
- **検証**：`node --test zombie-rogue/tests/*.test.mjs` **306/306 パス**（新規 19 件：`interior_light`, `contact_shadow`, `scenery_ruin_clear`, `hit_reaction`, `girl_pose`, `survivor_gltf`）。
- **残したこと**：実機ブラウザでの `sol13/`・`sol11/` プレビュー撮影とシェーダ描画輝度の目視確認。

## 2026-12-02 — 2.7.0 被弾・痛がり・ダウン・起き上がりを追加
- **やったこと**：`survivor.glb` に `HurtLight/HurtHeavy/Knockdown/PainHold/Getup` の5クリップを追加（`tools/build_survivor.py` のIKポーズ、1.12MB）。`hit_reaction.mjs` で「軽い→重い→ダウン」を分類し、敵は 2.2秒のダウン中に移動停止。女山賊は `girl_pose.mjs` の手続きポーズで同じ5状態＋痛がり吹き出し。主人公は非スイング時のみ短くのけぞる。
- **なぜ**：殴った瞬間の手応えが無く、敵が無反応に歩き続けていたため。
- **検証**：`node --test` 287/287。ブラウザで山賊のダウン→頭抱え→起き上がり、女山賊の被弾、survivor 単体5クリップを撮影して目視確認（`docs/previews/sol12/`）。
- **残したこと**：ラグドール物理・部位別ダメージは未導入。

## 2026-12-02 — 2.6.0 中に入れる廃墟ビル4棟と外周の緑箱の除去
- **やったこと**：`ruin_buildings.mjs`（オフィス/コンビニ/集合住宅/倉庫）を新規作成し `frontier` に配置。入口・階段・2F・屋上・ロフト・屋内物資10箇所・入口の待ち伏せを実装（`field.mjs`, `index.js`）。`frontier_map.mjs` の `pine/tree` を幹コライダーへ置換し、`theme.far` を `'office'` にして外周の緑の箱を廃止。
- **なぜ**：指示書第11弾。遠景が緑の豆腐で、探索できる屋内が無かったため。
- **検証**：`node --test` 277/277。実機で廃墟の外観・ロビー・階段を撮影（`docs/previews/sol10/ruin_interior.png`）。
- **残したこと**：室内のフラットライティング、屋内への草の差し込み（低頻度）。

## 2026-12-02 — 2.5.0 連山・広葉樹葉冠カード・針葉樹・草原を全面刷新＆謎の緑豆腐ブロック全廃
- **やったこと**：
  - **雄大な3層リッジド連山（`js/scenery.mjs`）**：従来のギザギザ鋸リングを廃止し、220〜180分割×4段グラデーションの滑らかな多層リッジド山脈（遠景アルプス連峰→中景の青緑連山→手前の緑丘陵＋太陽斜光による日向・日陰陰影＋麓の黄金霞）へ刷新（1ドローコール維持）。
  - **繊細な広葉樹葉冠カード＆針葉樹（`js/scenery.mjs`）**：正二十面体ボールを廃止し、Canvasプロシージャル葉っぱアルファテクスチャ（64小葉）＋8枚交差ドームカードクラスター（柔らかな上向き木漏れ日法線）へ刷新。針葉樹も14方向へ枝先が張り出し垂れ下がる2段有機スカートへ刷新、草束も5枚しなりブレードへ強化して草原全体へ160パッチ展開。
  - **謎の緑豆腐ブロック全廃（`js/frontier_map.mjs`）**：`far: 'forest'` が生成していた外周の巨大緑箱と、地面の豆腐ブロック150個を撤去し、疎林の樹冠も `scenery.mjs` の高品質樹木へ一本化。
  - `sw-assets.js` を `v43` / `2.5.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **264/264 パス**、インゲームプレビュー（`docs/previews/sol10/porch.png`, `encounter.png`）エラー0件・50〜79ドローコールで目視確認済み。

## 2026-12-02 — 2.4.1 女山賊のTポーズと崩れた攻撃モーションを修正
- **やったこと**：
  - **原因**：`girl_bandit.glb` 同梱の `Idle` がバインド姿勢（Tポーズ）とほぼ同一で、`Attack` も数本の骨しか動いていなかった。さらに骨へ絶対クォータニオンを入れていたため、リグの非ゼロのバインド回転（軸変換）を壊していた。
  - **手続きポーズ（`js/girl_pose.mjs`）**：バインドからの差分回転で、立ち（腕を下ろし肘を軽く曲げる）・歩き／走り（脚と逆位相の腕振り）・攻撃（振りかぶり→打ち下ろし→戻り）を生成。腕は Y（前後）→X（下ろす）の `YXZ` 順で合成する。
  - **適用（`js/anime_girl.mjs`）**：生成時に各骨のバインド回転を保存し、`base × delta` で毎フレーム適用。攻撃中は踏み込みから振り直して連撃に対応。
  - `render_profile.mjs` の `?v=` 不一致（v36/v37 の二重読込）を全参照 v37 に統一。`sw-assets.js` を `v42` / `2.4.1` へ更新。
- **なぜ**：ユーザー報告「女山賊がみんなTポーズ。攻撃もすごい変」。クリップ自体が使えないため、ランタイムで骨を駆動する方式に切り替えた。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **264/264 パス**（新規 `girl_pose.test.mjs` 6件）。ゲーム内で女山賊2体が腕を下ろして歩き／待機することをスクリーンショットで確認（`docs/previews/sol10/bandit_fix.png`）。
- **残したこと**：指・髪・スカートの揺れは未対応。攻撃モーションは武器を持たない素手の振りなので、武器を握らせる場合は手のソケット追加が要る。

## 2026-12-02 — 2.4.0 広大フィールド `frontier` へ刷新（原作 city から脱却）
- **やったこと**：
  - **オリジナル広大マップ（`js/frontier_map.mjs`）**：半幅108m（216m四方・約6倍）の草原と旧国道。灰色の囲い壁・木箱・土嚢・仕切り壁を全廃し、見えない境界4面だけ残した。崩れた高架橋（橋脚4本・欠けた桁・瓦礫・ツタ）、給水塔の丘、廃墟3棟の島、24.8m の無線塔を 69〜120m 間隔で点在させ、疎林14クラスタと野草、廃車・標識・水たまりを配置。
  - **公式拡張口だけを使う統合（`js/index.js`）**：`registerMap('frontier', buildFrontierMap)` を登録し、Game 生成直後に `game.loadMap('frontier')` で差し替え。`pickMapId` が既存IDしか通さないための処置で、`zombie-tps/` は無変更。
  - **広域の空気感（`js/render_profile.mjs`）**：`map.half >= 90` のときフォグを near 38 / far 140 の暖色へ。遠景の山とランドマークが白く潰れないようにした。
  - **導線の広域化（`js/world_scale.mjs`, `js/field.mjs`, `js/houses.mjs`, `js/combat.mjs`）**：供給所は開始から32m以上・互いに55m以上、家は42m間隔で地形と玄関前を検査、敵は28〜82mから歩いてくる（同時4体・6.3秒間隔）。探索マーカーは InstancedMesh 3個へ統合。
  - `sw-assets.js` を `v41` / `2.4.0` へ更新。
- **なぜ**：`city` の 44m 箱庭と密集した障害物が、植生やライティングを足しても「狭くゴミゴミしたシューティングアリーナ」に見せていた。コンセプトアートの「緑と光に還りつつある広大な世界」へ地形ごと寄せるため。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **258/258 パス**（新規 `frontier_map.test.mjs` 9件）。開地率 98.8%、マップ箱 781・collider 107。ヘッドレス Chrome の8方向計測で最大 **91 ドローコール / 219,834 tris**。比較ショットは [第10弾報告](./SOL_TASKS_10_REPORT.md)。
- **残したこと**：iPhone 17 実機の 60fps・発熱・ナビ更新コストは未計測。広域マップ専用の遠景LODと、家・エンカウンターの戸口導線の作り込み。
- **つまずいた点**：`pickMapId()` が `MAP_IDS` 外のIDを先頭マップへ落とすため、`settings().map='frontier'` だけでは読み込まれない。`loadMap` を Game 生成直後に呼ぶ順序（field・scenery より前）が必須。フォグは `applyTod` が毎フレーム上書きするので、`render_profile` 側で広域分岐を入れる必要があった。

## 2026-12-02 — 2.3.1 遠距離の敵が旧ブロック造形へ戻るLOD切り替えを解消
- **やったこと**：
  - `js/actor_scene.mjs` で原作（`zombie-tps`）の遠距離マイクラ風群衆LOD（`game.crowd`）を無効化し、`canSkin()` の新スキン適用距離を `35m → 120m` へ拡大＋`enemy.lodOn = false` を保証。20m以遠は `survivor.glb` 内蔵の軽量遠距離モデル（`SurvivorFar`・1,873 tris）で描画するように統一。
  - `sw-assets.js` を `v40` / `2.3.1` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **249/249 パス**。

## 2026-12-02 — 2.3.0 世紀末外観アクセサリ（眼帯・ゴーグル・ガスマスク・バンダナ・モヒカン・角・トゲ肩当て）を全キャラ適用（女の子除外）
- **やったこと**：
  - **世紀末アクセサリビルダー（`js/wasteland_gear.mjs`, `js/survivor_visuals.mjs`, `js/actor_scene.mjs`）**：
    - `survivor.glb` の `Head` / `Chest` ボーンへ1ドローコール頂点カラー統合メッシュで **眼帯・ゴーグル・ガスマスク（左右フィルター＆緑レンズ）・口元バンダナ・5段モヒカンヘアー・骨の角・トゲ肩当て** を自動装着（遠距離LOD時は自動非表示）。
    - 主人公（おでこゴーグル＋首バンダナ、頭防具でガスマスク/角へ切替）、男性人間敵（山賊・盗賊・強盗）、ゾンビへ適用し、**女の子モデル（`friendly_girl` / `girl_casual` / `girl_trader` / `girl_bandit`）は完全除外**。
  - `sw-assets.js` を `v39` / `2.3.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **249/249 パス**、インゲーム比較プレビュー目視確認完了。

## 2026-12-02 — 2.2.0 服付きアニメ調女の子3種（民家・行商人・汚い服＆乱暴台詞の女山賊）を追加
- **やったこと**：
  - **Blender自動服着せ＆軽量GLB書き出し（`tools/export_anime_girls.py`）**：`YMdp_metres.blend`（155cmユメカ）と `girl_anim.blend`（135cmユメカ＋モーション群）へ `Yumeka_Body` のスキニングを継承した密着衣装（パーカー＋フレアスカート／旅人チュニック＋パンツ／泥・錆・血痕汚れのボロジャケット＋破れパンツ＋赤帯）を装着し、内部肌カリング＋シェイプキー除去＋デシメート＋512pxテクスチャ圧縮で各 1.5〜1.8MB へ軽量化。
    - `assets/models/girl_casual.glb`（1.56 MB・`Idle`）→ **民家の住人**
    - `assets/models/girl_trader.glb`（1.80 MB・`Idle`/`Wave`）→ **行商人の家**
    - `assets/models/girl_bandit.glb`（1.73 MB・`Idle`/`Walk`/`Run`/`Attack`）→ **山賊・盗賊・強盗の女敵（約35%で出現）**
  - **乱暴な女山賊・女盗賊の専用台詞（`js/chatter.mjs`, `js/combat.mjs`）**：`isFemaleBandit` 個体（女山賊／女盗賊／女強盗）に乱暴な吹き出し台詞14種（巡回・発見・乱戦）を実装。
  - **本体統合（`js/anime_girl.mjs`, `js/props3d.mjs`, `js/actor_scene.mjs`, `js/index.js`, `sw-assets.js`）**：`loadAnimeGirlVariant` と `loadBanditGirlLibrary`（`SkinnedMesh`安全クローン）を追加し、`v38` / `2.2.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **249/249 パス**、3体並置レンダリング（`docs/previews/anime_girls_lineup.png`）を目視確認。

## 2026-12-02 — 2.1.0 セーフハウス要塞化・車めり込み解消・死亡時スキン維持・歩行＆殴りモーション刷新
- **やったこと**：
  - **女の子と家への車めり込み解消（`js/houses.mjs`）**：`createHousesState` で `map.boxes`（車・ビル・障害物）とのAABBクリアランス判定と玄関前3.2m先の空き向き探索を導入し、家・住人が障害物へ重ならない配置へ修正。
  - **ダイイングライト風セーフハウス要塞化（`js/environment_surfaces.mjs`, `js/houses.mjs`, `js/props3d.mjs`, `js/index.js`）**：非敵対の家（親切な家・民家・行商人の家）の周囲をバリケード＋鉄パイプ柵＋青白いUVセーフライトで囲い（ドローコール増加ゼロ）、住人を柵の内側の玄関ポーチへ配置。セーフゾーン半径5.2mへ侵入したゾンビ・敵を外へ押し戻す防衛挙動も実装。
  - **ゾンビ死亡時の旧ブロックテクスチャ戻りバグ修正（`js/actor_scene.mjs`）**：死亡ラグドール中（`!enemy.alive`）も新スキン（`survivor.glb`）を維持し、旧ブロックモデルへ絶対に戻らないように修正。
  - **歩行＆殴りモーション刷新（`tools/build_survivor.py`, `assets/models/survivor.glb`, `js/actor_scene.mjs`, `js/survivor_visuals.mjs`）**：
    - 歩行の腰バウンス逆位相＆ナンバ歩き（手足同位相）を修正し、自然な対角腕振り＋足持ち上げ＋`game.moveAmt`連動の再生速度に改善。
    - 近接13段コンボの振りかぶり・振り抜き・腰/胸ひねりを拡大し、打撃急加速＆フォロースルー減速カーブ＋終了時クロスフェード復帰を実装してBlender 4.5で `survivor.glb` を再生成。
  - `sw-assets.js` を `v37` / `2.1.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **249/249 パス**、`sol9_preview.py` エラー0件（45〜53ドローコール）＆目視確認完了。

## 2026-12-02 — 2.0.0 第9弾・人物と街の描画刷新

- 女性NPCに合わせて主人公と敵の等身・質感を調整した。Blenderで生成した共有骨格、LOD、右手ソケット、近接13段と防具4部位を本体へ接続した。家4種と荒廃した街では共有PBRアトラス、斜光、空の反射、接地影を使う。新GLBは1,071,548 B。設計と再現手順は [設計書](./SOL_TASKS_9_ARCH.md) と [実装・検証報告](./SOL_TASKS_9_REPORT.md)。
- プレビューでしゃがみ・伏せの定数キー欠落と見張り台の支柱欠落を発見し、書き出しと街のバッチを修正した。近距離敵5体の描画予算は、近い2体を高詳細にするLODと遠景窓の整理で236,318 tris・61ドローに収めた。
- Nodeテスト249件成功（女性NPCの両腕を体側へ自然に下ろすIdle補正と最新比較プレビュー再撮影まで完了）。主な3構図を撮影・目視し、Chromium横持ちのタッチ、発砲・装備・姿勢、オフライン起動と新旧人物GLBを確認した。iPhone 17実機の60fpsと発熱は未計測。キャッシュ v36。

## 2026-12-02 — 1.26.2 プレイヤーの武器保持＆近接13段コンボの腕振り修正
- **やったこと**：
  - **武器を手で握っていない原因を修正（`js/index.js`, `js/char_visuals.mjs`）**：
    - 原作（`zombie-tps`）の近接武器ホルダー `mHold` は `p.aim` に直付けされ振っていない間は非表示だったため、5.7頭身プレイヤーの右手グローブ中心（`p.armR` ローカル `(-0.046, -0.675, -0.02)`）へ直付け。
    - 近接メイン（無銃）時は常に `mHold.visible = true` として右手に武器を握った構えを維持。銃装備時は下向き素体の両腕を `+1.42rad` 前方へ上げてグリップ・ハンドガードにフィット。
  - **腕の振りがめちゃくちゃだった原因を修正（`js/index.js`）**：
    - 原作 `meleeAnim` による `p.aim` 回転と `melee_combos` による `p.armR` 加算回転の二重適用を廃止し、近接スイング中は `p.aim` 回転をリセットした上で `YXZ` オイラー順で `1.35 - pose.armR.rx * 0.75` / `pose.armR.ry` / `pose.armR.rz` を直接設定。横薙ぎ・逆袈裟・叩きつけ・回転打ち・居合抜きなど13段すべてで武器を握ったまま軌道通りに振り抜くよう改善。
    - 長押し連打（`g.mN` の変化）でも連続してコンボが繋がるようにトリガーを同期。
  - `sw-assets.js` を `v35` / `1.26.2` へ更新（`char_visuals.mjs?v=35`）。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **239/239 パス**。

## 2026-12-02 — 1.26.1 ゾンビストライク由来の古いドロップ・コメントテロップ・スコアHUDを完全除去
- **やったこと**：
  - **原作由来コメントテロップの完全遮断（`js/index.js`, `js/combat.mjs`）**：`mount()` で `hud.kill` / `hud.banner` をラップし、`zombie-rogue` 側から `{ zr: true }` を明示した通知（ステルスキル・レベルアップ・パリィ・設計図発見・コンボ・エンカウンター制圧）だけを表示。原作（`zombie-tps/js/game.js`）が直に流していた `+100` / `+150` / `まとめて ○たい！` / `さけぶ ゾンビが なかまを よんだ！` / `ガスが でた！ はなれて！` / `はこ: スコア +150` / `ボスを たおした！` / ウェーブ通知 / ロボ・おじさん・スーツ・戦車 HUD を全遮断。
  - **古いドロップ＆ギアポップアップの完全撤去（`js/combat.mjs`, `js/index.js`, `css/game.css`）**：`spawnPickup` / `spawnGear` に加え `updatePickups` / `updateGearDrops` も無効化し、`restart()` で残留ドロップと `.zt-feed` をクリア。`gearFound` / `tickGear` / `refundToast` を空実装化し、CSS でも `.zt-score` / `.zt-boticons` / `.zt-gearpop` / `.zt-refund` / `.zt-keyhint` を非表示化。
  - `sw-assets.js` を `v34` / `1.26.1` へ更新（`combat.mjs?v=34`, `game.css?v=34`）。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **239/239 パス**。

## 2026-12-02 — 1.26.0 第8弾完全統合（謎スコア根絶・近接コンボ13段・主人公5.7頭身防具・高ディテール家・ゆったり敵密度）
- **やったこと**：
  - **謎スコア2大経路の完全根絶（`combat.mjs`）**：
    1. NPC抗争・自爆（`factionFight` / `selfPop`）時の `origHit` 実行中、`hud.kill` / `pushHud` / `spawnPickup` / `spawnGear` を入口で遮断し、一時的な `+100` 通知や内部 `bank` 誤入金を完全防止。
    2. 原作の弾箱（`+150` 自動回収）と自動換金ギア（`spawnPickup` / `spawnGear`）を無効化し、境界街独自の素材ドロップへ完全一本化。
  - **近接スイングのバリエーション＆コンボ統合（`melee_combos.mjs`, `field.mjs`, `index.js`, `combat.mjs`）**：木の棒・くぎバット・鉄ハンマー（各3段）、日本刀（4段）の計13段コンボをプレイヤーの両腕・胴体姿勢＆フィニッシュ倍率へ反映。
  - **主人公5.7頭身人型＆防具4部位リアルタイム反映（`player_rig_parts.mjs`, `char_visuals.mjs`, `index.js`）**：従来の角ばった2.5頭身メッシュを隠し、未装備サバイバー素体＋全15種防具を6部位ベイク（6ドローコール）で装着。
  - **家の高ディテール化（`house_parts.mjs`, `char_visuals.mjs`, `props3d.mjs`）**：4種の家（92〜95パーツ：切妻屋根・十字窓＆鎧戸・フラワーボックス・行商人カウンター＆荷車・山賊バリケード＆ドクロ旗・ツタ＆苔）を4形状対応 `bakeParts` で 1〜2 ドローコールへベイク統合。
  - **敵密度のゆったり化（`world_scale.mjs`, `combat.mjs`）**：初期スポーン 10→3体、通常目標 12→4体、防衛目標 16→5体、リスポーン間隔 1.8→6.3秒へ調整。
  - `sw-assets.js` を `v33` / `1.26.0` へ更新、`tests/launch.test.mjs` / `tests/engine.test.mjs` を更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **239/239 パス**。

## 2026-12-02 — 1.25.0 FRACTAL_BLUE 由来アニメ調女の子（`friendly_girl.glb`・Idleアニメ付き）を「親切な家」へ実装
- **やったこと**：
  - `D:\FRACTAL_BLUE\scratch\adult_female_appearance_20261113\out\AF_iter02_legs.blend`（5,333頂点・1マテリアル・163ボーン）を Blender 4.5.10 LTS で軽量テクスチャ（512px）＋腕を体側へ下ろした自然な呼吸＆首揺れループアニメーション（`Idle`, 2.4秒）を焼き込み、`assets/models/friendly_girl.glb`（787KB）として書き出し。
  - `js/anime_girl.mjs` に `loadFriendlyGirlGlb(THREE)` を追加（`SkinnedMesh.clone(true)` を使わず本体をそのまま配置することで原点ズレ＆ボーン切断を防止、3階調トゥーン質感＋`AnimationMixer` 再生）。
  - `js/props3d.mjs` の「親切な家」の玄関先へ接続（ロード中のみ軽量トゥーン版を表示し、完了後に滑らかに切り替え）。
  - `sw-assets.js` を `v32` / `1.25.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **全件パス**。

## 2026-12-01 — 1.24.1 Tポーズ＆原点置き去り不具合を修正し、アニメ調トゥーン女の子NPCへ刷新
- **やったこと**：
  - `doll_f.glb`（リアル等身 `SkinnedMesh`）を `clone(true)` した際のバインド行列ズレによる「スタート地点 `(0,0,0)` にTポーズで取り残される＆素体肌テクスチャのみになる」不具合を修正。
  - `js/anime_girl.mjs` を3階調トゥーン質感（`MeshToonMaterial`）の可愛いアニメ調デフォルメ女の子ビルダー（大きな瞳＋白ハイライト・ピンクチーク・ポニーテール＆リボン・フレアスカート＆緑ベスト・右手で手を振る挨拶モーション＋頭＆ポニテ揺れ）へ刷新し、「親切な家」の玄関先へ確実に配置。
  - `sw-assets.js` を `v31` / `1.24.1` へ更新（重い `doll_f.glb` 等をキャッシュから除外して軽量化）。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **192/192 パス**。

## 2026-12-01 — 1.24.0 景観クオリティ大幅刷新（シラカバ・杉・広葉樹・垂れツタカーテン・草花＆割れ目・サンハロー）
- **やったこと**：
  - Opus 5.5 が残した高品質植生ジェネレータ `js/scenery_flora.mjs` を引き継ぎ、`js/scenery.mjs` へ完全統合。
  - 根元原点の3枚ブレード草束ジオメトリ（`tuft`）と、上端原点の垂れツタ帯ジオメトリ（`frond`）を `mergeGeometries` で生成し、既存の `InstancedMesh` バッチと合わせて **計7メッシュ（モバイル描画予算 `<= 8` 厳守）** のまま描画。
  - 出来の悪い街路樹・外縁の簡易木を、白幹＋黒縞の **シラカバ**・2枚重ね裾の **多段杉**・太陽方向陰影付きの **広葉樹** へ全面刷新。廃墟壁面の垂れツタカーテン・屋上樹木・アスファルトの割れ目草花・崩れた高架橋のツタ＆低木・空のゴールデンアワーサンハローも実装。
  - `sw-assets.js` を `v30` / `1.24.0` へ更新、`tests/launch.test.mjs` に `js/scenery_flora.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **193/193 パス**（`scenery.test.mjs` モバイル描画予算テスト含む）。

## 2026-12-01 — 1.23.0 5.7頭身ベイク人型（`human_rig_parts.mjs`）を人間敵＆住人NPCへ超軽量統合
- **やったこと**：
  - Sol 6.2 実装・改善済みの `js/human_rig_parts.mjs`（5.7頭身プロポーション・5表情・10髪型＆被り物・8衣装・関節重なり強化・バンダナ位置＆頬血色修正済み）を `js/char_visuals.mjs` へ統合。
  - モバイル負荷を抑えるため `BufferGeometryUtils.mergeGeometries`＋頂点カラーで **1部位＝1メッシュ（人間敵1体あたり6ドローコール、家の一般住人＆行商人は全身1ドローコール！）** へベイク統合。
  - 人間敵（`combat.mjs`）は元の2.5頭身ゾンビメッシュを非表示にして6部位ボーンへ差し替え（プール返却時は完全復元）。歩き・攻撃・16種ラグドール死亡モーションがすべて5.7頭身の人間で動作。
  - `sw-assets.js` を `v29` / `1.23.0` へ更新、`tests/launch.test.mjs` に `js/human_rig_parts.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **193/193 パス**。

## 2026-12-01 — 1.22.0 「親切な家」の隣人をアニメ調女の子3Dモデル（`doll_f.glb`）へ実装＆DeepSeek第7弾指示書を作成
- **やったこと**：
  - アセット倉庫の Quaternius CC0 `doll_f.glb`・`skin_01_light.png`・`outfit_drifter_a.png` と `GLTFLoader.js` / `BufferGeometryUtils.js` を `zombie-rogue/` へ配置。
  - `js/anime_girl.mjs` と `tests/anime_girl.test.mjs` を新規追加。3階調トゥーンシェーディング（`MeshToonMaterial`）＋自動身長正規化（1.72m）＋足元接地で、**「親切な家」の隣人（1体限定・超軽量）** をアニメ調の女の子モデルへ差し替え。
  - 数の多い山賊・一般人向けの軽量ローポリ人型造形ビルダーを DeepSeek へ任せるための **第7弾指示書（`docs/DEEPSEEK_TASKS_7.md`）** を作成。
  - `sw-assets.js` を `v28` / `1.22.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **175/175 パス**。

## 2026-12-01 — 1.21.1 勝手なXP加算の修正＆人間キャラ（敵・プレイヤー・家の住人）の顔と人型造形を改善
- **やったこと**：
  - **勝手なXP／スコア混入の修正**：`combat.mjs` で NPC 抗争中に自爆ボマーが連鎖爆発した際、巻き込みダメージの `hitZombie` に `factionFight` が引き継がれずプレイヤーにXP・スコア・ドロップが入っていた抜けを修正。また、`index.js` のスニーク移動XPも18m以内に敵がいるときだけ加算するよう変更。
  - **人間の顔＆人型造形アップグレード**：`char_visuals.mjs` で人間敵・プレイヤーに白目・瞳・眉・立体鼻・口・両耳・前髪/後頭部・襟・ベルトを追加。`props3d.mjs` の家の住人もブーツ・ズボン・ベルト・ベスト・首・両腕と手・顔パーツ・髪型/帽子・挨拶アニメーション付きへ大幅改善。
  - `sw-assets.js` を `v27` / `1.21.1` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **173/173 パス**。

## 2026-12-01 — 1.21.0 ポストアポカリプス向けアンビエントBGM（アセット倉庫5曲プレイリスト）へ刷新
- **やったこと**：
  - 元のゾンビストライク由来の子供向けシンセBGMを廃止し、アセット倉庫（`kenshi-next/assets/music`）から緑の廃墟に合う落ち着いた5曲（`track05_ruins.m4a` / `track01_solitude.m4a` / `track04_oasis.m4a` / `track07_wind_wanderer.m4a` / `track10_camp_fire.m4a`）を `zombie-rogue/assets/music/` へ導入。
  - `js/ambient_bgm.mjs`（`AmbientBgmPlayer`）と `tests/ambient_bgm.test.mjs` を新規追加し、`js/index.js` の `BgmPlayer` と完全差し替え。音量0.36・ミュート連動・自動再生ロック復帰・曲終了時の自動次曲送りに対応。
  - `sw-assets.js` を `v26` / `1.21.0` へ更新（`js/ambient_bgm.mjs` と5曲の `.m4a` をキャッシュ登録）。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **173/173 パス**。

## 2026-12-01 — 1.20.0 緑に侵食された廃墟環境（`env_overgrown.mjs`）＆崩れた高架・光の胞子を3Dシーンへ統合
- **やったこと**：
  - DeepSeek 第6弾 `js/env_overgrown.mjs`（`ART_DIRECTION.md` 準拠の7レイヤー環境ジェネレータ：路面の苔＆草むら・野生の花・ビル壁面の垂れツタ・屋上樹木・苔に埋もれた廃車・傾いた信号＆ベンチ・空を映す水たまり＋空中に舞う光の胞子）を `js/scenery.mjs` へ完全統合。
  - 既存の `InstancedMesh` バッチ（`box`/`leaf`/`peak`/`tank`）へそのまま統合することで、メッシュ数（ドローコール予算 `<= 8`）を一切増やさず全パーツを描画。光の胞子パーティクルは 1 ドローコールの `THREE.Points` として `update(dt)` で滑らかに浮遊アニメーション。
  - 北側外縁にコンセプトアート準拠の「崩れた高架橋」シルエットも追加。
  - `sw-assets.js` を `v25` / `1.20.0` へ更新、`tests/launch.test.mjs` に `js/env_overgrown.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **171/171 パス**（`scenery.test.mjs` モバイル描画予算テスト含む）。

## 2026-12-01 — 1.19.0 加工・武器強化のリズムゲーム（3ビート鍛冶＆大成功・補正PLUS）
- **やったこと**：
  - `js/forge_rhythm.mjs` と `tests/forge_rhythm.test.mjs` を新規追加。武器強化（`upgrade:`）と材料精製（`refine:`）実行時に、60fpsで動くタイミングゲージを3回叩くリズムミニゲームを導入（タップ／Spaceキー対応）。
  - 判定結果に応じてボーナスを付与：
    - **大成功！ 補正PLUS**（PERFECT 2回以上・MISSなし）：武器強化は一気に **+2段階＆品質補正 +6%**（`arsenal.quality` に加算、上限+50%）、材料精製は **生産量 +2 おまけ**。
    - **上出来！ +補正**（GREAT以上 2回以上）：武器強化は **+1段階＆品質補正 +3%**、材料精製は **生産量 +1 おまけ**。
    - **成功**：通常どおりの強化／精製（素材ロストなし）。
  - `sw-assets.js` を `v24` / `1.19.0` へ更新、`tests/launch.test.mjs` に `js/forge_rhythm.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **159/159 パス**。

## 2026-12-01 — 1.18.0 武器強化システム（+1〜+10：初期装備でも鍛えれば十分戦える）
- **やったこと**：
  - `js/arsenal.mjs` に全近接・遠距離武器の強化システム（`MAX_WEAPON_UPGRADE = 10`、`weaponLevel` / `weaponUpgradeMul` / `weaponUpgradeCost` / `canUpgradeWeapon` / `upgradeWeapon`）を追加。
  - 初期装備（Tier 0：木の棒・くぎバット・手作り弓）ほど伸び幅を大きく設計（+1ごとに+16%、+10で2.6倍。木の棒+10は素の0.55×2.6＝1.43倍まで成長し中後半でも戦える）。Tier 1〜2は+11%/Lv、Tier 3〜5は+7%/Lv。
  - `js/field.mjs` / `js/index.js` に配線し、装備中の武器スロットからそのまま強化（`強化 → +1`）でき、近接ボタンやダメージ倍率へリアルタイム反映されるようにした。
  - `sw-assets.js` を `v23` / `1.18.0` へ更新、`tests/arsenal.test.mjs` に強化テストを追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **157/157 パス**。

## 2026-12-01 — 1.17.0 街に点在する「誰かの家」（普通の住人・親切な隣人・行商人・山賊の住処）
- **やったこと**：
  - `js/houses.mjs` と `tests/houses.test.mjs` を新規追加。マップ上に4種（5軒）の「誰かの家」をランダム配置：
    - **民家（普通の人）**：ゆるい雑談吹き出し＋初回おすそ分け（布1・薬1）＆小休憩（HP+25）。
    - **親切な家（フレンドリー）**：温かいおもてなし（HP+60・感染-25%・初回 鉄2 薬2）。
    - **行商人の家（取引）**：近づいて「取引」を押すとマイクラ風の物々交換パネル（6種の交換オファー）が開く。
    - **怪しい家（山賊の住処）**：近づくと山賊2〜3人が待ち伏せ出現。倒してから家を漁るとレア物資（鉄5・部3・燃2＋設計図抽選）。
  - `js/props3d.mjs` に4種の家＋玄関先の住人ボクセル3Dモデルを追加。
  - `js/field.mjs` / `js/index.js` に住人の頭上吹き出し、近接アクションボタン（`話す` / `取引` / `漁る`）、行商人取引UIを配線。
  - `sw-assets.js` を `v22` / `1.17.0` へ更新、`tests/launch.test.mjs` に `js/houses.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **156/156 パス**。

## 2026-12-01 — 1.16.0 人間敵のどうでもいいジョーク雑談＆頭上コミック吹き出し
- **やったこと**：
  - `js/chatter.mjs` と `tests/chatter.test.mjs` を新規追加。ゾンビ以外の人間敵（26m以内）が、巡回中・発見時・抗争中・8クラン別ネタなど全49種のどうでもいいジョーク台詞をたまに喋る仕組みを実装。
  - `js/index.js` と `css/game.css` に3D座標→2D投影のコミック風吹き出しオーバーレイ（最大同時2個・死亡時即消滅・フェードアウト）を配線。
  - `sw-assets.js` を `v21` / `1.16.0` へ更新、`tests/launch.test.mjs` に `js/chatter.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **153/153 パス**。

## 2026-12-01 — 1.15.1 UIの脱テキスト化（アイコン主体＋`?`詳細トグル）
- **やったこと**：
  - タイトル画面・HUD上部ストリップ・クラフト手帳のタブ／資源バー／スロットから冗長な説明文やラベルを削除し、ドット絵アイコン＋数値＋色枠で直感的に分かる設計へ整理。
  - クラフト詳細パネルに **`?`（詳細トグル）ボタン** を追加し、通常時はアイコン・名前・必要素材（アイコン＋`所持/必要`）・実行ボタンのみ表示、必要なときだけ説明文を展開する構造に変更。
  - `sw-assets.js` を `v20` / `1.15.1` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **150/150 パス**。

## 2026-12-01 — 1.15.0 マイクラ風ドット絵アイコン＆クラフトスロットUIへ刷新
- **やったこと**：
  - `js/craft_icons.mjs` と `tests/craft_icons.test.mjs` を新規追加。資源・技術・武器・防具・防御建築・生活設備・精製素材・矢・拠点設備・罠・乗り物すべてに 8×8 ピクセル調のインライン SVG ドット絵アイコンを実装。
  - `css/game.css` と `js/index.js` のクラフト手帳をマイクラ風の **インベントリ資源バー＋正方形ベベルスロットグリッド＋右側レシピ詳細パネル（必要素材の過不足を緑/赤で表示）** に刷新。
  - スロット1回タップで詳細プレビュー、選択中スロットをもう1回タップ（または右パネルの実行ボタン）で即クラフト・設置・装備が可能。
  - `sw-assets.js` を `v19` / `1.15.0` へ更新、`tests/launch.test.mjs` に `js/craft_icons.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **150/150 パス**。

## 2026-12-01 — 1.14.0 防御用建築（フェンス・バリケード・鉄壁・監視塔）＆生活クラフト設備（暖炉・調理台・作業台・雨水タンク・ベッド）
- **やったこと**：
  - `js/structures.mjs` と `tests/structures.test.mjs` を新規追加。最大24基まで好きな場所へ設置できる10種の建築・生活設備を実装：
    - **防御用建築（5種）**：`木の柵`（敵押し戻し）・`有刺鉄線フェンス`（押し戻し＋接触トゲダメージ＆減速）・`土嚢バリケード`（高耐久カバー）・`鉄の防壁`（超高耐久280）・`見張りやぐら`（半径14mの自動牽制射撃）。
    - **生活クラフト設備（5種）**：`石の暖炉`（5m以内で毎秒HP自然回復＆感染浄化）・`調理台`（布1＋薬1で温かい手料理：HP+60・感染-15%・60秒間移動速度UP）・`作業台`（5m以内で武器研ぎが無料＆35秒持続）・`雨水タンク`（きれいな給水：HP+20・感染-30%）・`簡易ベッド`（ぐっすり睡眠：HP全回復・感染-25%）。
  - `js/props3d.mjs` に全10種のボクセル3Dモデル（暖炉の揺らめく炎・監視塔ランプ・鍋付き調理台・工具ラック付き作業台・雨水樽・毛布付きベッド等）を追加。
  - `js/field.mjs` / `js/index.js` に手帳の **「建築」タブ**、生活アクション、防御建築の敵押し戻し・反撃・暖炉回復ループを配線。
  - `sw-assets.js` を `v18` / `1.14.0` へ更新、`tests/launch.test.mjs` に `js/structures.mjs` を追加。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **148/148 パス**。

## 2026-12-01 — 1.13.0 建築段階を8段階（Lv.0 根無し草〜Lv.7 要塞ベース）へ拡張
- **やったこと**：
  - `js/shelter.mjs` と `index.js` の3D建築メッシュを8段階に拡張：
    - キャンプ段階（拠点扱いなし）：Lv.0 根無し草 → Lv.1 焚き火＆寝袋 → Lv.2 野営テント → Lv.3 トタン仮小屋 → Lv.4 木造の小屋
    - 拠点段階（Lv.5から正式認定）：Lv.5 柵付き前哨基地 → Lv.6 鉄壁の砦（耐久160＋監視櫓）→ Lv.7 要塞ベース（耐久240＋4隅サーチライト塔）
  - `sw-assets.js` を `v17` / `1.13.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **145/145 パス**。

## 2026-12-01 — 1.12.0 段階的建築（テント→小屋→前哨基地→要塞ベース）＆キャンプ／拠点分離
- **やったこと**：
  - `js/shelter.mjs` と `tests/shelter.test.mjs` を新規追加。建築レベルを5段階に整理：
    - Lv.0 根無し草（建築なし）→ Lv.1 野営テント（三角テント＋焚き火・休憩可・拠点扱いなし）→ Lv.2 木造の小屋（壁＆屋根の小屋・休憩強化・拠点扱いなし）→ **Lv.3 武装前哨基地（ここから初めて拠点認定！青い無線塔・防壁・救護所・防衛解放）** → Lv.4 要塞ベース（装甲壁・拠点耐久200）。
  - `index.js` の3D建築メッシュと手帳UIを連動。`sw-assets.js` を `v16` / `1.12.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **145/145 パス**。

## 2026-12-01 — 1.11.2 NPC抗争スコア混入修正＋根無し草スタート（拠点は建築開始までなし）
- **やったこと**：
  - クラン同士・人間vsゾンビの自動抗争（`factionFight: true`）で敵が倒れた際にプレイヤーの `score` / `kills` が増えてしまう不具合を修正（`combat.mjs` で退避・復元）。
  - `startGame()` 直後に原作の自動配置ロボ・味方・パワードスーツ・戦車を完全撤去（`endRobot / endArmy / endGuests / endSuit / endTank`）し、完全な孤独スタート＆勝手なスコア加算を防止。
  - 初期状態は拠点なし（`baseBuilt: false`・青い無線塔も非表示の根無し草）に変更。手帳「装備・拠点」から好きな場所で「この場所に拠点を築く（鉄2 布1）」を実行した瞬間に初めて拠点が建つ仕様へ変更。`sw-assets.js` を `v15` / `1.11.2` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **143/143 パス**。

## 2026-12-01 — 1.11.0 しゃがみ・伏せの本格関節ポーズ＋8クラン外見バリエーション＋4部位防具システム統合
- **やったこと**：
  - 雑な Y スケール縮小スニークを廃止し、プレイヤー素体の腰・胴・頭・脚・腕ボーンを駆動する **立ち → しゃがみ（前傾・腰落とし・膝曲げ）→ 伏せ（うつ伏せ匍匐前進・視認距離 4.2m）** の3段階ポーズを実装。
  - DeepSeek 第5弾の `js/armor.mjs`（頭・胴・マント・脚の4部位15種防具）と `js/clan_looks.mjs`（8クラン＋髪型7・ヒゲ5・アクセサリ7・服/鎧6・マント5）を、`js/char_visuals.mjs`（3Dボクセル着せ替えビルダー）経由で人間敵＆プレイヤー双方の3Dモデルへ完全統合。
  - 手帳に **「防具」タブ** を追加（防御軽減・HP補正・隠密補正・感染耐性）。`sw-assets.js` を `v13` / `1.11.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **143/143 パス**。

## 2026-12-01 — 1.10.0 キャラクター成長（筋力・頑丈さ/HP・隠密）＆武器種別熟練（5時間カンスト設計）
- **やったこと**：
  - `js/growth.mjs` と `tests/growth.test.mjs` を新規追加。殴るほど **筋力（近接ダメージUP）**、殴られる／パリィするほど **頑丈さ（防御軽減＆最大HP+3/Lv）**、スニーク・暗殺で **隠密** が成長。
  - 7種類の武器種別熟練度（打撃・斬撃・弓術・拳銃・散弾・小銃・重火器）を実装。各 Lv.1〜Lv.100（ランク `E 素人` 〜 `S+ 伝説`）で、序盤は数回殴るだけでレベルアップしつつ、最高ランク Lv.100 到達は **約5時間ぶっ通し** を想定した長期成長カーブ（累計約34万XP）。
  - 独自セーブキー `zombie_rogue_growth_v1` での永続保存＆手帳 **「成長」タブ**（初期化ボタン付き）を追加。`sw-assets.js` を `v12` / `1.10.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **126/126 パス**。

## 2026-12-01 — 1.9.0 16種類の倒れ方・吹っ飛び＆疑似ラグドール物理を3Dモデルへ完全統合
- **やったこと**：
  - DeepSeek 第4弾 `js/death_anim.mjs`（16種類の撃破モーション＆疑似ラグドール物理）を `js/combat.mjs` の `hitZombie` / `updateFly` フックへ完全統合。
  - 死因（ステルスキル・近接・弓・銃・ヘッドショット・爆風・車両轢き・電撃痙攣・炎上）とノックバック量に応じて、ゾンビ・人間敵の3Dボーン（`root`, `inner`, `head`, `body`, `arms`, `legs`）を毎フレーム駆動し、着地多段バウンド・四肢の慣性揺れ・フェードアウト後にボーンをリセットしてプール返却。
  - 電撃コイル撃破時に `cause: 'shock'` を渡すよう `index.js` を調整し、`shock_convulse`（感電痙攣倒れ）を発動。
  - `sw-assets.js` を `v11` / `1.9.0` へ更新（全22ローカルファイル登録）。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **123/123 パス**。

## 2026-12-01 — 1.8.0 材料精製・矢種切替＆パリィ・設計図発見システムを完全統合
- **やったこと**：
  - DeepSeek 第3弾の3モジュール（`js/refinery.mjs`, `js/melee_arts.mjs`, `js/blueprints.mjs`）をゲーム本体へ統合。
  - **材料精製（手帳「精製・矢」タブ）**：黒色火薬・強化鋼・精密バネ・成形爆薬の精製と生産段階（原始→鍛冶→火薬→重工業）を追加。
  - **物理近接＆弓戦術**：左ドックに **パリィ（`B`・0.45秒ガード窓で被ダメ0＋敵スタン）** を追加。弓／クロスボウの矢種切替（木矢・鉄矢・火矢・衝撃ボルト）と武器研ぎ（30秒間 物理1.3倍）を実装。
  - **設計図発見**：探索・山賊キャンプ制圧・強盗／ジャガーノート撃破で設計図をドロップ（全所持時は部品・鉄くずボーナス）。
  - `sw-assets.js` を `v10` / `1.8.0` へ更新（全21ローカルファイル登録）。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **112/112 パス**。

## 2026-12-01 — 1.7.0 6段階 Tier ツリー＆手作りパイプ銃（パイプピストル／パイプ散弾銃）追加
- **やったこと**：
  - `js/arsenal.mjs` を Tier 0〜5 の6段階進行へ拡張（T0 原始 → T1 工作・鍛冶 → T2 パイプ銃開発 → T3 旋盤・精密銃器 → T4 軍用火器・地雷 → T5 重火器・戦車ヘリ）。
  - 最初の火薬銃として **パイプピストル（`pipe_pistol`）**・**パイプ散弾銃（`pipe_shotgun`）** を Tier 2 に追加（正式銃より控えめな `dmgScale` で段階的なパワーアップ感を演出）。
  - HUD最上段に現在 Tier（`T0`〜`T5`）を表示、手帳の各武器・罠・乗り物に Tier 番号と前提技術を表示。`sw-assets.js` を `v9` / `1.7.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` 全件パス。

## 2026-12-01 — 1.6.0 物理打撃・斬撃＆弓・クロスボウ序盤＋技術開発（火薬／重火器）進行
- **やったこと**：
  - `js/arsenal.mjs` に2段階の技術開発（`gunsmith` 火薬・銃器開発、`ordnance` 重火器・爆発物開発）と、序盤の静音物理飛び道具 **手作り弓（`bow`・音半径4m）**・**スポーツクロスボウ（`crossbow`・音半径4.5m）** を追加。
  - 銃器・電撃コイル・武装バイクは「火薬・銃器開発」後、地雷・ロケット・戦車・戦闘ヘリは「重火器・爆発物開発」後に生産ルート解放されるよう `field.mjs` / `index.js` で制御。
  - `sw-assets.js` を `v8` / `1.6.0` へ更新。
  - DeepSeek 第3弾作業指示書 `docs/DEEPSEEK_TASKS_3.md`（材料精製・物理近接＆矢種戦術・ローグライク設計図）を作成。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` 全件パス。

## 2026-12-01 — 1.5.0 クラン派閥抗争・動的エンカウンター・ステルスガジェット・コンボ統合
- **やったこと**：
  - DeepSeek 第2弾の4モジュール（`js/factions.mjs`, `js/encounters.mjs`, `js/gadgets.mjs`, `js/combos.mjs`）をゲーム本体へ完全統合。
  - **クラン派閥＆鉢合わせ喧嘩**：人間敵に鉄牙団（赤）・夜鴉組（紫紺）・廃鉄犬（黄土）の3クランを割り当て、異なるクラン同士や人間 vs ゾンビが鉢合わせると自動的に抗争（接近・ダメージ）が発生。
  - **動的エンカウンター**：山賊の物資キャンプ／投下物資クレート／三つ巴の小競り合いが街に自動発生し、宝箱＋光柱（`props3d.mjs`）と制圧報酬を実装。
  - **ステルスガジェット**：左ドックに「石ころ（`G`・視線誘導）」「煙幕（`X`・煙幕ドームで視線完全遮断＆再ステルス）」を追加。手帳から煙幕弾・サプレッサー（消音18発・銃声22m→5m）をクラフト可能に。
  - **爽快感コンボ＆バフ**：連続暗殺／車両無双／罠の達人／大爆破／コンボマイルストーンのバナー表示と、コンボ数に応じた移動速度バフを実装。
  - `sw-assets.js` を `v7` / `1.5.0` へ更新（全18ローカルファイル登録）。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **88/88 パス**。

## 2026-12-01 — 1.4.0 ローグライク武装進行（銃なし・木の棒スタート → 1から武器クラフト）
- **やったこと**：
  - `js/arsenal.mjs` と `tests/arsenal.test.mjs` を新規追加。ラン開始時は **銃0本・木の棒（弱め近接・出血なし）のみ・部品0・燃料0** からスタート。
  - 近接武器（木の棒 → くぎバット → 鉄ハンマー → 日本刀）と銃器6種（ハンドガン → ショットガン → ライフル → マグナム → スナイパー → ロケットランチャー）を物資から1つずつクラフト＆解放していくローグライク進行を実装。
  - 銃未所持時は3Dの銃モデルおよび銃HUD（スロット・弾薬・リロード・エイム）を隠し、「うつ」操作でも木の棒で殴れるように統合。初めて銃を作った瞬間に銃HUDとモデルが解放される。
  - 手帳に **「武器」タブ** を先頭追加（横持ち2カラム：左＝近接／右＝銃器）。`sw-assets.js` を `v6` / `1.4.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` 全件パス。

## 2026-12-01 — 1.3.0 人間の敵（山賊・盗賊・武装強盗）を追加＆ステルス対応
- **やったこと**：
  - `js/humans.mjs` と `tests/humans.test.mjs` を新規追加し、人間の敵3種（山賊 `bandit`・盗賊 `thief`・武装強盗 `robber`）を実装。ゾンビより鋭い視界（`visionMul` 1.2〜1.35倍）と豪華ドロップ（部品・燃料・薬品）を持つ。
  - `js/stealth.mjs` に `visionMul` 反映、`js/props3d.mjs` に人間敵専用のオレンジ赤視界コーンを追加。
  - `js/combat.mjs` で街の敵の約30%を人間敵としてランダム出現させ、肌色ヘッド＋コート色のボクセル見た目（発光目オフ）を適用。ステルス・罠・乗り物すべてに対象化。
  - `sw-assets.js` を `v5` / `1.3.0` へ更新。
  - 次期開発用の DeepSeek 作業指示書 `docs/DEEPSEEK_TASKS_2.md` を作成。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` 54/54 パス。

## 2026-12-01 — 1.2.0 罠・乗り物（バイク／戦車／ヘリ）・亜種モンスター・ステルスプレイ統合
- **やったこと**：
  - DeepSeek 実装の `js/traps.mjs`（スパイク・電撃コイル・地雷・誘引スピーカー）、`js/vehicles.mjs`（武装バイク・戦車・戦闘ヘリ）、`js/monsters.mjs`（6種の亜種＋ボマー誘爆＋部品／燃料ドロップ）をゲーム本体へ完全統合。
  - ステルスモジュール `js/stealth.mjs`（スニーク移動・敵の視界コーン・銃声/爆発/走行音による警戒拡散・未発見敵への背後ステルスキル）とテスト `tests/stealth.test.mjs` を新規実装。
  - ボクセル調3Dモデル＆視界コーン描画モジュール `js/props3d.mjs` を新規作成し、罠・バイク・戦車・ヘリの3D表示と未発見敵の視界可視化を実装。
  - `js/index.js`・`css/game.css` に横持ち対応アクションドック（スニーク・ステルスキル・乗降・ヘリ昇降）と、手帳3タブ（装備・拠点／罠を設置／乗り物）を追加。`sw-assets.js` を `v4` / `1.2.0` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` **51/51 パス**（`launch.test.mjs` での新モジュール全カバー確認含む）。

## 2026-12-01 — 1.1.1 時間経過サイクル・脅威度上昇・自動弾薬補給を削除
- **やったこと**：固定拠点や時間進行前提の仕組みを外し、`js/combat.mjs` から昼夜サイクル・脅威度スケーリング、`js/field.mjs` / `js/combat.mjs` から自動弾薬補給を削除して、シンプルなオープンワールド・ランダムスポーンに整理。`sw-assets.js` を `v3` / `1.1.1` へ更新。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` 24/24 パス。

## 2026-12-01 — 1.1.0 完全オープンワールド化（ランダムスポーン）＋横持ち画面対応
- **やったこと**：
  - `js/combat.mjs` で原作の `updateWaves` 呼び出しを完全撤去し、ウェーブ開始・クリア・インターバルなしのオープンワールド・ランダムスポーナーへ刷新。出撃直後の初期配置、マップ開けた場所への継続ランダムスポーン、プレイヤーから 54m 以上離れた通常敵の自動回収・再配置、経過時間に応じた脅威度上昇および昼→夕→夜→昼の自然サイクル、襲撃時の拠点周囲 360° ランダム出現を実装。
  - `js/field.mjs` に撃破・採取・防衛成功時の予備弾薬補給（`resupplyAmmo`）を追加し、ウェーブ開始時リフィル廃止による弾切れ詰みを防止。
  - `js/index.js`・`css/game.css` から `.zt-wave` やリザルトのウェーブ表記を完全削除し、生存時間表示へ置換。
  - 横持ち画面対応：横持ち時に情報バー（`.zr-strip`）を最上段中央へ収めて3D視界を開放、探索手帳（`.zr-book`）を2カラム構成にしてスマホ横向き（高さ 375〜440px）でもスクロール不要化、セーフエリア（ノッチ・ホームバー）対応、`orientationchange` / `visualViewport` リサイズ追従を追加。
  - `sw-assets.js` を `v2` / `gameVersion: '1.1.0'` へ更新、内部 `?v=2` 付与。
- **検証結果**：`node --test zombie-rogue/tests/*.test.mjs` 24/24 パス（オープンワールド・ランダムスポーン・遠距離デスポーン・襲撃全方位スポーン・弾薬補給・フック復元のテストを更新・追加）。ブラウザ自動接続は Chrome リモートデバッグ未有効のためスキップ。
- **残したこと**：実機（iPhone 17 等）横持ちでの目視・操作感確認と難易度バランス調整。

## 2026-12-01 — 1.0.0 初版
ゾンビストライク本編を変えずに独立ゲーム化。同じ街を探索し、物資を装備と拠点に振り分け、防衛後は探索に戻る。ゲーム一覧とSWに追加。

ローカルブラウザでハブ → 探索 → 手帳で防壁Lv.1 → 探索再開 → ハブ復帰を確認。終了時に保留中のWeb Audio・任意のポインタ取得が失敗する場合をゲーム側で処理し、再試験で未処理エラーなし。実機FPS・持続負荷と長時間のプレイ検証は未実施。
