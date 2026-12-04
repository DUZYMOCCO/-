# 境界街 — 現在地（v2.28.2 / キャッシュ v74）

## 現在の仕様
- **手製パイプ銃 2 種 Blender GLB 造形＆軍人式肩付けライフル構え（`pipe_guns.glb`, `pipe_gun_visuals.mjs`, `survivor.glb` / Round 35〜37 / Sol 6.2）**：
  - `アセット倉庫/アート倉庫` の 4 面図リファレンス 2 枚をもとに、Tier 2 手製銃 **パイプリボルバー（`pipe_pistol` / `PipeRevolver`）** と **パイプ・ボルトアクションライフル（`pipe_shotgun` / `PipeRifle`）** を Blender 4.5 で単一 GLB 化（265,112 bytes・各銃 1 メッシュ・1 ドローコール・二重ビルド SHA-256 完全一致）。
  - 主人公用の **`RifleAim` / `RifleAimMove`** を軍人式の肩付け・半身・頬付け・左手木製フォアエンド下支え（バレル地上約 1.43m 水平、フォアエンド隙間 8mm 未満・銃身＆マガジン＆背中貫通ゼロ）へ刷新し、旧腰だめポーズは素人盗賊用の **`BanditRifleAim` / `BanditRifleAimMove`** として温存（計 40 クリップ・既存 38 本データバイト一致、4 角度確認ショット `docs/previews/sol37/ingame_military_rifle.png` 目視合格）。`pipe_pistol` は拳銃構え（`GunAim` / `GunAimMove`）を維持。
- **24時間刻々と移ろう空・満天の星空（月暈・天の川・オーロラ）＆境界川リアルタイム水面シェーダー（`sky_water.mjs`, `day_night.mjs`, `scenery.mjs` / Round 34 / Sol 6.2）**：
  - コンセプトアート（`アセット倉庫/アート倉庫`）を直接リファレンスに、Sol 6.2（`high`）で `js/sky_water.mjs` を新設。
  - 24 時間連続太陽軌道・朝焼け/青空/夕焼け/薄明/夜空グラデーション・染まる薄雲・離散的な満天の星々・淡い天の川・三日月と月暈・深夜のオーロラカーテンを単一シェーダーで描画。
  - 南東オアシス池から外周湖へ蛇行する清流「境界川」を追加し、流れのさざ波・浅瀬のエメラルドグリーン透過＆川底小石・空/残照/月/オーロラのリアルタイムフレネル反射・岸辺の苔岩＆葦を、**合計 4 ドローコール・総箱数増 0（1,360 / 1,400）** で実現（静止画 4 枚 `docs/previews/sol34/` 目視合格）。
  - 本規格をスキル化：`.agents/skills/postapoc-sky-water/SKILL.md` / `~/.hermes/skills/postapoc-sky-water/SKILL.md`。
- **既存廃墟ビル 4 棟すべての真っ暗廃墟ファサード統一（`ruin_facade.mjs` / Round 32〜33）**：
  - Sol 6.2（`store` 境界マート）のお手本＋新スキル `.agents/skills/postapoc-building-lighting/SKILL.md` を基準に、DeepSeek 4.1（1 棟ずつ＋`--reasoning low`）で残り 3 棟すべてを展開完了：
    - `store`（廃墟コンビニ「境界マート」@ `6, 46`）
    - `office`（廃墟オフィス「境界開発ビル」@ `-24, -4`）
    - `apartment`（集合住宅跡「境界ハイツ」@ `56, -2`）
    - `warehouse`（廃墟倉庫「第2整備倉庫」@ `-68, -6`）
  - **4 棟すべて追加ドローコール 5・完全無灯火（`porchLight` なし・`emissive` 0・追加 `Light` 0・旧発光ランプ全マスク）・総箱数増 0（1,360 / 1,400 維持）**。
- **主人公の走りと通常近接モーション（`survivor.glb`、`tools/build_survivor.py`）**。走りは足の着地幅を約24 cmから16 cmに詰め、膝とつま先を前へ向けて腕を前後に振る。通常近接13種は、肩と腰のひねり、腕の振りかぶり、打撃、振り抜きを焼き直した。描画側はゲーム本体の攻撃進行を参照し、当たり判定とヒットストップに姿勢を同期する。移動入力と `V` キーで動作確認できる。[修正前後の比較動画](./previews/player-motion/comparison.mp4)
- **国道2号・南北2大路傍ランドマーク統合＆省消費標準マニュアル（Round 31）**：
  - Hermes-A（北・東路肩：廃バス待合所「境界北口」`ab_bus_shelter.mjs`）と Codex-B（南・西路肩：廃道路管理詰所「R2」`ab_road_office.mjs`）のいいとこ取り統合を完了。
  - 両方とも `map.roadsideLandmarks` に分離（既存 `ruins` 4棟・既存プロップ RNG・既存テスト完全不変）、コライダー最小＋意匠の描画専用局所バッチ分離により **640m / 1,200m / 2,000m すべて総箱数 1,360（上限 1,400 に対して余裕 40 箱）** を達成。
  - 両棟に `porchLight` を設定し `findCampLight` を再利用することで追加光源ゼロのまま夜間ライト OFF でも入口が暖かく視認可能。屋内限定物資（各1箇所・150秒クールダウン・壁越し回収不可）対応、`scenery.mjs` で低い平屋への旧ビル垂れツタも除外。
  - 今後のランドマーク制作とAI省消費運用の標準書：[LANDMARK_AND_AGENT_GUIDE.md](./LANDMARK_AND_AGENT_GUIDE.md)
- **ジャーマンスープレックス（ペアクリップ同期暗殺 / Round 30）**：`survivor.glb` に `StealthKill_German`（投げ手）と `StealthVictim_German`（受け手）を追加（計36クリップ・19ジョイント・1.22MB）。`tools/build_survivor.py` から `tools/survivor_german.py` が `muscle-detective/assets/glbs/german_v4.glb` を読み取り専用で取り込み、両者を同一タイムラインで焼く（確認シート `docs/previews/sol30/german_suplex_sheet.png`）。
  - 両クリップ共通 `duration = 40 / 24` 秒、`hitAt = 0.625`、`backOffset = 1.03` m。`stealth_finish.mjs` に `german`（全4近接武器で抽選・`hideWeapon: true`）を登録し、`actor_scene.mjs` / `index.js` でプレイヤーと敵を同一原点・向き・`progress` で同期再生（女山賊など別リグ敵には安全フォールバック）。インパクト時に重めのヒットストップ/揺れ/打撃音を発火し、終了時に敵座標と `deathAnim`（`zrRagdoll`）を後方 `1.03m` の着地点へ固定。
- **近接ステルスキル専用モーション6種（`build_survivor.py`, `survivor.glb`, `stealth_finish.mjs`, `actor_scene.mjs`, `index.js`）**：
  - Sol 6.2（`openai-codex`）により `StealthKill_Backstab / Throat / Choke / Sweep / Skull / Iai` の 6 クリップを追加（合計 34 クリップ・1.18MB、`docs/previews/sol29/stealth_kill_sheet.png` 目視検品済み）。装備武器に応じて連続被りなしで抽選し、ヒット瞬間にダメージ・ヒットストップ・技名バナーを同期発火。
- **序盤投擲暗殺武器3種＆目標点ベース巡回（`throwing_knife.mjs`, `stealth.mjs`, `craft_icons.mjs`, `field.mjs`, `index.js`）**：
  - 開始直後からクラフト可能な **手製投げナイフ（18m）・手製手裏剣（15m・超連射＆出血）・手製クナイ（24m・高威力）** を実装（左ドック／`Q` キー投擲、3種3D飛翔、未警戒敵への遠距離無音ステルスキル対応）。
  - 未警戒敵の原作 `smokeT` 蛇行を廃止し、10〜22m 先の目標点へ真っすぐ歩いて一時停止する自然なパトロールへ刷新（背後からの暗殺・遠距離狙撃が決めやすい）。
- **リアルタイム昼夜サイクル＆夜の視界・明かり（`day_night.mjs`, `render_profile.mjs`, `scenery.mjs`, `index.js`）**：
  - 1日6分（08:00スタート）で昼→夕→夜→朝を循環し、HUD に時刻を表示。夜は霧視界が 240m → 30m へ悪化。左ドック `[ライト]`（`L` キー）で前方34m照射＆視界54m確保できるが敵視認距離も `×0.65 → ×1.38` へ上昇するトレードオフ。暖炉・焚き火・家も夜間に周囲を暖色で照らす。
- **序盤チャンバラ近接統一＆人間敵への武器装着（`humans.mjs`, `combat.mjs`, `actor_scene.mjs`）**：
  - 山賊の `baseKind` を `walker` へ変更して謎の酸弾飛び道具を廃止し、序盤（Tier 2 未満）や中央境界街（半径 120m 以内）での酸スピッター出現もブロック。男性人間敵の右手ソケットに棒・バット・ハンマー・日本刀を装着。
- **装備の隠密性＆防御力トレードオフ（`armor.mjs`, `index.js`, `game.css`）**：
  - 全15防具に明確な「防御力↑＝隠密性↓」トレードオフを設定（軽装 `+6%〜+38%` vs 重装 `-8%〜-48%`、視認倍率 `0.55〜2.2`）。クラフト防具タブ・バッグ装備タブ・ステータス画面に緑／赤橙の色分けで常時表示。
- **移動速度・スニーク速度の成長（`growth.mjs`, `index.js`）**：
  - 第4の能力「脚力（`athletics`）」を追加。徒歩移動で脚力が育ち通常移動速度が最大 `×1.55` まで上昇、スニーク移動で隠密＋脚力が育ちスニーク移動速度が最大 `×1.65` まで上昇（最終安全上限 `×1.85`、ステータス画面に現在倍率を表示）。
- **640m 拡張可能オープンワールド（5バイオーム）＆繋がったハイウェイ網（`world_biomes.mjs`, `open_world_nav.mjs`, `frontier_map.mjs`, `scenery.mjs`, `render_profile.mjs`, `road_props.mjs`, `zone_spawn.mjs`）**：
  - `FRONTIER.half = 320`（640m×640m・面積8.8倍）。将来 1.2km〜2km 四方へも定数変更で拡大できるよう、座標関数ベースの 5 バイオーム（境界街／赤土の荒野／深い原生林／南の大湖・湿地帯／旧国道・工業廃墟）とプレイヤー周囲 ±56m 局所 BFS の `O(1)` 軽量ナビを採用。
  - 幅 10m の **外周環状ハイウェイ＋東西横断＋南北縦断** を全バイオームへ接続。640m/1200m/2000m すべてで車両半径 1.8m の全線走破（押し戻し 0 件）と路上プロップ 67 個・総箱数 1,310 個をテスト保証。
- **脱コミカル＆リアル被弾・ノックバック・死亡演出（`build_survivor.py`, `survivor.glb`, `girl_pose.mjs`, `death_anim.mjs`, `combat.mjs`, `actor_scene.mjs`, `survivor_visuals.mjs`, `hit_reaction.mjs`）**：
  - Sol 6.2（`openai-codex`）により `HurtLight` / `HurtHeavy` / `Knockdown` / `PainHold` / `Getup` と女山賊被弾ポーズを重みあるリアルな苦痛・崩れ落ち・片膝起き上がりへ刷新（`docs/previews/sol20/hit_reaction_sheet.png` 目視検品済み）。
  - コミカルなホームラン吹っ飛び・側転・バク転・オレンジ発光を抑え、地上崩れ落ち主体＋死亡時新スキン連動＋重い地面摩擦ノックバックへ統一。
- **ゾーン読み込み連動スポーン（`zone_spawn.mjs`, `combat.mjs`）**：
  - 広大マップ（`frontier`）を 44m 四方のゾーンに分割し、読み込み圏内（92m）に入った瞬間に1回だけエリア特性に応じて 0〜2 体を抽選・配置（タイマー亜空間湧き廃止、開始ゾーン安全、110m 以遠＋240秒経過のみ再抽選可、拠点防衛イベント時のみ外縁から襲撃）。
- **バッグ／クラフト2画面分離＋薬で感染回復＋食料・満腹度（`index.js`, `field.mjs`, `structures.mjs`, `houses.mjs`, `humans.mjs`, `combat.mjs`, `craft_icons.mjs`, `game.css`）**：
  - 上部 HUD に `[バッグ]` と `[クラフト]` の2ボタン＋感染バー＆満腹バーを常時表示。バッグは `アイテム / 装備 / ステータス`、クラフトは `武器 / 防具 / 建築 / 精製 / 拠点 / 罠 / 乗物` に分離。
  - 薬×1で感染-40%・HP+10（手当てにも感染-15%）、食料×1で非常食（満腹+45%・HP+12）または調理台の手料理（満腹+85%・HP+60・感染-15%）。探索・コンビニ・人間敵・親切な家・行商人から入手可能。
- **本格バイオメカニクス人間リグ＆滑らかブレンド（`tools/build_survivor.py`, `survivor.glb`, `survivor_visuals.mjs`, `actor_scene.mjs`, `girl_pose.mjs`, `anime_girl.mjs`, `combat.mjs`）**：
  - `survivor.glb` 全28クリップを Sol 6.2 により全面刷新（frame 0 起点の継ぎ目ゼロループ、周期 Catmull-Rom による非対称接地期＆踵-爪先ロール、支持脚側への重心横シフト、骨盤ロール＆胸郭逆回旋＆頭安定化、動的肘ポールベクトル、近接13種の運動連鎖＆武器別差別化、6段階 `Knockdown`＆4段階 `Getup`、1.12MB）。
  - ランタイムで `Walk ↔ Run ↔ GunAimMove` 位相同期・0.18s クロスフェード・スイング/被弾突入の 0.06s ブレンド・`Root.quaternion` 自動補完・敵の実移動速度に連動した歩調スケーリングを実装。女山賊もクォータニオン・スムーズブレンド＋実速度同期へ刷新。
  - 原作 `z.down` との二重回転による地面潜り消失・生存時過剰ノックバック・至近距離フラスタムカリングをすべて解消済み。
- **4エリア立体マップ＆歩ける起伏（`frontier_map.mjs`, `scenery.mjs`, `houses.mjs`, `ruin_buildings.mjs`）**：
  - **歩ける2つの芝生丘**：北東（+2.5m・頂上に給水塔）と南西（+2.0m・頂上に無線塔）。0.25m刻みの八角形テラス透明コライダー＋滑らかなS字頂点カラー丘陵メッシュ（+1ドロー）。実機 `collideCircle` + `groundHeight` で登頂可能をテスト保証。
  - **脈絡ある4エリア構成**：①東の住宅集落（路地向き4軒＋集合住宅跡）、②北西〜中央の連続3径間ハイウェイ＋廃墟オフィス＋街道コンビニ、③南東の池（反射水面・朽ちた木の桟橋・岸辺の石・葦・睡蓮・追加ドロー0）、④西の工業倉庫＆山賊アジト。各エリアを曲線状の土の獣道4本で接続。
- **高品質ローポリ屋内家具7種＆廃墟4棟 69 点レイアウト（`interior_props.mjs`, `assets/models/interior_props.glb`, `tools/build_interior_props.py`）**：
  - リファレンス（`docs/interior_props_reference.jpg`）準拠の事務机＆椅子・書類棚＆段ボール・冷蔵飲料ケース・商品陳列棚・布団付きベッド・ブラウン管TV台・木箱＆ドラム缶パレットを単一 512×512 アトラス・1マテリアル・515KB の GLB へ焼き込み。
  - 廃墟4棟の 1F/2F/ロフトへ合計 69 点（オフィス22・コンビニ13・アパート18・倉庫16）を `InstancedMesh`（+7ドロー・`applyHeightFog`）で壁・階段・入口・物資と非干渉配置。旧箱家具は撤去済み（総箱数 752）。
- **高品質ローポリ廃車4種＋路上プロップ3種（`road_props.mjs`, `assets/models/road_props.glb`, `tools/build_road_props.py`）**：
  - リファレンス（`docs/car_wreck_reference.jpg`）準拠のセダン・軽トラ・半開き配達バン・パトカー・自販機・W断面ガードレール・電柱＆「止まれ」標識を、単一 512×512 アトラス・1マテリアル・574KB の GLB へ焼き込み、`InstancedMesh`＋接地影で国道・街路沿いへ決定論配置（旧箱セダン・棒板標識は撤去）。
- **中に入れる廃墟ビル4棟の階段＆雑然内装（`ruin_buildings.mjs`, `interior_light.mjs`）**：
  - 全4棟・計5本の階段すべてが実機物理（`collideCircle` + `groundHeight`）でスムーズに登れるよう動線・踊り場・手すり・屋根穴を修正済み。
  - 各棟にデスク・倒れた椅子・商品陳列棚・冷蔵ケース・ベッド・TV台・キッチン・ドラム缶・木箱群などの内装を配置（追加ドロー 0・箱数予算 900 以内）。
- **売店・アップグレード・クラフト縦リスト UI（`index.js`, `css/game.css`）**：
  - アイコン単体グリッドを廃止し、「アイコン＋名前・説明（常時表示）＋必要素材＋ワンタップ実行ボタン」の縦並びカード形式へ刷新。タブにも短い日本語ラベルを併記。
- **3大ランドマーク刷新（`frontier_map.mjs`, `scenery.mjs`）**：
  - 高架橋の緑豆腐を撤去して繊細な垂れツタ＆錆びた鉄筋へ、給水塔に X 筋交い・中央パイプ・点検デッキ、無線塔に4隅トラス・パラボラ2基・避雷針＆障害灯を追加（追加ドロー 0）。
- **廃墟の屋内ライティング＆屋内草除去（`interior_light.mjs`, `environment_surfaces.mjs`, `actor_scene.mjs`, `scenery_flora.mjs`）**：
  - 廃墟4棟の内側ほど直接光を絞り（0.12倍）、天井灯と床照り返しを頂点属性（`aIndoor`, `aBounce`）にベイク。窓・入口からの光の筋と床の光だまりを InstancedMesh 2つ（追加ドロー +2）で描画。屋内の人物も `onBeforeRender` で明るさを合わせる。
  - 廃墟4棟（+0.5m マージン）と家の予約矩形から地上草花・ツタを除外。至近距離の野草マットも縮小し立体草束を増量。
- **被弾・ダウン・追い打ち・横たわり接地影（`hit_reaction.mjs`, `combat.mjs`, `render_profile.mjs`, `actor_scene.mjs`, `girl_pose.mjs`, `survivor.glb`）**：
  - 5クリップ `HurtLight`(0.35) / `HurtHeavy`(0.55) / `Knockdown`(0.75) / `PainHold`(1.2 loop) / `Getup`(0.75) を `survivor.glb` に搭載（1.12MB・28クリップ）。
  - `classifyHit` が「軽い・重い・ダウン」を判定。ダウン中（`knockdown` 後半〜`pain`）への追い打ちは **×1.4 ダメージ**、巻き戻さず `pain` のみ +0.25s 延長（上限 +0.75s）。起き上がり後 1.2s はダウン無敵（ハメ防止）。着地時に既存パーティクルで土煙を発生。
  - 横たわり中は接地影が `0.95×2.05m`・`enemy.yaw` 向き・頭方向 0.45m オフセットで濃く伸びる（追加ドロー 0）。
  - 女山賊は `girl_pose.mjs` で顔をかばう被弾ポーズ＋骨実測の横たわり接地補正（`groundLyingGirl`）を行い、被弾時に専用台詞を低確率で喋る。主人公は非スイング時のみ 0.24〜0.36 秒のけぞる（入力ロックなし）。
- **中に入れる廃墟ビル4棟（`ruin_buildings.mjs`, `frontier_map.mjs`, `field.mjs`）**：
  - 廃墟オフィス／コンビニ／集合住宅／倉庫。入口 2.8〜6.0m、天井 3.4m 以上、0.25m 刻みの階段で 2F・屋上・中2階ロフトへ。
  - 屋内の物資 10 箇所（同じ階にいるときだけ回収可・150秒で復活）。入口 18m 以内で山賊2体が待ち伏せ。
  - 外周の緑の豆腐（`far: leaves` の箱）は `far: 'office'` の霞んだシルエットへ置換、針葉樹は幹コライダーのみに。
- **女山賊・女盗賊の手続きポーズ（`girl_pose.mjs`, `anime_girl.mjs`）**：
  - `girl_bandit.glb` の同梱クリップが Idle=Tポーズ／Attack がほぼ動かないため、バインドからの差分回転で立ち・歩き・走り・攻撃を生成する。腕は Y（前後）→X（下ろす）の `YXZ` 合成。
  - 骨は `base × delta` で毎フレーム適用（リグの非ゼロのバインド回転を壊さない）。ゲーム内確認は `docs/previews/sol10/bandit_fix.png`。
- **広大フィールド `frontier`（`frontier_map.mjs`, `index.js`, `render_profile.mjs`）**：
  - 原作の `city`（44m 四方・灰色の囲い壁・木箱と土嚢の密集）をやめ、半幅108m（216m四方）の草原と旧国道へ。`registerMap('frontier', ...)` で登録し、Game 生成後に `loadMap('frontier')` で差し替える（`zombie-tps` は無変更）。
  - 見えない境界4面のみ。崩れた高架橋・給水塔・廃墟3棟の島・無線塔を 69〜120m 間隔で配置し、疎林と野草、廃車・標識・水たまりを点在。開地率 98.8%。
  - 広域時はフォグ near 38 / far 140 の暖色。敵は28〜82mから歩いてくる（同時4体・6.3秒間隔）。供給所は32m以上・55m間隔、家は42m間隔で地形と玄関前を検査。探索マーカーは InstancedMesh 3個。
  - 設計と実測は [第10弾の設計書](./SOL_TASKS_10_ARCH.md) / [報告](./SOL_TASKS_10_REPORT.md)。
- **原作由来ドロップ＆コメントテロップ完全除去（`index.js`, `combat.mjs`, `game.css`）**：
  - `hud.kill` / `hud.banner` は `zombie-rogue` 明示呼び出し（`{ zr: true }`）のみ表示し、`zombie-tps` 由来の `+100` / `+150` / 子ども向けコメント / 弾箱＆ギア自動ドロップ・回収 / スコア・ロボ・おじさん HUD を完全遮断。
- **スキン付き主人公・敵・装備（`actor_scene.mjs`, `survivor_visuals.mjs`, `melee_visuals.mjs`）**：
  - 主人公は通常1ドローの人型に、頭・胴・マント・脚をまとめた防具1ドローを追加。近距離の人間敵とゾンビも同じ骨格を使い、色・装具と姿勢で描き分ける。20m超で低詳細メッシュ、17m未満で高詳細に復帰する。コンパクト画面では高詳細を近い2体までに抑え、遠景はホストのインスタンス表示へ移る。特殊技や撃破演出ではホストのポーズを表示する。
  - 木の棒・くぎバット・鉄ハンマー（各3段）、日本刀（4段）の命中処理と倍率は `melee_combos.mjs`。それぞれのモーションを同じ進行率で再生し、武器の柄の中心を右手骨の `MeleeGrip` に置く。刃先の軌跡は実際の武器姿勢をサンプルする。
  - 女性NPCは元の `friendly_girl.glb` と Idle を使用し、主人公や街と同じ照明・高さ霧で描く。モデルの生成手順・契約と比較画像は [第9弾の報告](./SOL_TASKS_9_REPORT.md)。
- **家4種・風化した街＆ゆったり敵密度（`environment_surfaces.mjs`, `surface_atlas.mjs`, `house_parts.mjs`, `world_scale.mjs`, `combat.mjs`）**：
  - 民家・親切な家・行商人の家・山賊の住処は既存の間取りを使い、風化した躯体と反射・室内灯を2ドローに焼き込む。512pxアトラス2枚を家、路面、縁石、廃車、街灯で共有する。
  - 敵密度を大幅緩和（初期3体・通常4体・間隔6.3秒）。NPC抗争の `+100` 通知/銀行誤入金および原作箱の `+150` 自動回収を完全遮断。
- **緑に侵食されたゴールデンアワー景観（`ART_DIRECTION.md`, `scenery_flora.mjs`, `env_overgrown.mjs`, `scenery.mjs`, `render_profile.mjs`）**：
  - 植生と遺物はインスタンスを共有。空の反射光は起動時に生成し、方向光・半球光と合わせる。人物と建物にはバッチ化した接地影を使い、水たまりは空環境を反射する。
- **ポストアポカリプス向けアンビエントBGM（`ambient_bgm.mjs`, `assets/music/*.m4a`）**：
  - `track05_ruins` / `track01_solitude` / `track04_oasis` / `track07_wind_wanderer` / `track10_camp_fire` の5曲プレイリストで静かで美しい廃墟の空気を演出。
- **加工・武器強化リズムゲーム（`forge_rhythm.mjs`, `arsenal.mjs`, `index.js`）**：
  - 武器強化（`+1`〜`+10`）と材料精製で3ビートのタイミングバーが出現（タップ／Space）。大成功すると武器は一気に `+2`＆品質補正 `+6%`（補正PLUS）、精製は生産量 `+2` おまけ。
  - Tier 0 初期装備（木の棒・手作り弓等）は +16%/Lv（+10で2.6倍＋品質補正）と伸び幅が大きく、鍛えれば中後半でも戦える。
- **街に点在する「誰かの家」（`houses.mjs`, `props3d.mjs`, `index.js`）**：
  - 民家（普通の住人）・親切な家（無料回復＆ギフト）・行商人の家（マイクラ風アイコン物々交換6種）・怪しい家（山賊の待ち伏せアジト＆制圧後レア物資）の4種・計5軒をマップ上に生成。住人は頭上吹き出しで話しかけてくる。
- **人間敵のジョーク雑談＆頭上吹き出し（`chatter.mjs`, `index.js`, `game.css`）**：
  - 26m以内の生存人間敵（ゾンビ除外）が、巡回・発見・抗争・8クラン別のどうでもいいジョーク台詞（全49種）をたまに頭上のコミック吹き出しで喋る。
- **アイコン主体のマイクラ風UI（`craft_icons.mjs`, `game.css`, `index.js`）**：
  - タイトル・HUD・クラフト手帳から長文説明を排し、8×8 ピクセル調 SVG アイコン＋数値＋色枠で表現。
  - 正方形ベベルスロット＋選択中パネル（必要素材アイコン＋`所持/必要`）で直感的に操作でき、説明を読みたいときだけ `?` ボタンで展開可能。
- **防御用建築＆生活クラフト設備（`structures.mjs`, `props3d.mjs`, `index.js`）**：
  - 手帳の「建築」タブから最大24基まで自由設置（すべて3Dボクセルモデル対応）。
  - **防御建築（5種）**：木の柵・有刺鉄線フェンス（トゲ＆減速）・土嚢バリケード・鉄の防壁・見張りやぐら（14m自動牽制）。
  - **生活設備（5種）**：石の暖炉（5m以内で自動HP回復＆感染浄化）・調理台（手料理でHP+60＆60秒元気UP）・作業台（武器研ぎ無料＆35秒）・雨水タンク（給水で感染-30%）・簡易ベッド（HP全回復）。
- **8段階シェルター建築＆キャンプ／拠点分離（`shelter.mjs`, `index.js`）**：
  - キャンプ段階（拠点扱いなし）：Lv.0 根無し草 → Lv.1 焚き火＆寝袋 → Lv.2 野営テント → Lv.3 トタン仮小屋 → Lv.4 木造の小屋。
  - 拠点段階（Lv.5から正式認定）：Lv.5 柵付き前哨基地 → Lv.6 鉄壁の砦 → Lv.7 要塞ベース。
- **3段階の本格関節ステルス姿勢**：立ち → しゃがみ（前傾・膝曲げ）→ 伏せ／匍匐前進（視認4.2m）。
- **8クラン3D外見バリエーション＆4部位防具システム（`clan_looks.mjs`, `char_visuals.mjs`, `armor.mjs`）**。
- **キャラクター成長＆7武器種別熟練（`growth.mjs`, 5時間カンスト設計）**／**6段階 Tier 武装進行**／**16種疑似ラグドール撃破モーション**／**材料精製・矢種・パリィ・設計図・クラン抗争（NPC抗争はプレイヤースコア非加算）・動的エンカウンター・横持ち対応**：すべて統合済み。

## 動作確認手順

- 工房ルートで `node --test zombie-rogue/tests/*.test.mjs`（第10弾の最終結果は258件成功）。
- 広大フィールドの比較ショットは `docs/previews/sol10/`、計測と再現手順は [第10弾の報告](./SOL_TASKS_10_REPORT.md) を参照。
- 比較ショットと横持ちタッチ・オフライン確認は [第9弾の報告](./SOL_TASKS_9_REPORT.md) の再現手順を参照。
- `survivor.glb` の `MeleeGrip`、`GunGrip`、モーション名、UVアトラスの区分はランタイムとの契約。Blenderの再出力後は資産テストとブラウザ画面を両方確認する。
- ジャーマンの資産単体確認：`node --test zombie-rogue/tests/survivor_gltf.test.mjs`。Blender 4.5 で `tools/preview_german.py` をバックグラウンド実行し、`docs/previews/sol30/german_suplex_sheet.png` の正横・斜め45度を確認する。
- 優先度高。iPhone 17のSafari／ホーム画面に追加したPWAで、探索・交戦・繰り返し起動を計測する。PCでの横持ちタッチ検証と実機のフレーム時間・発熱は評価を分ける。

## しょぼいクオリティになった原因（再発防止メモ）
1. **プロシージャルの箱組みで複雑な物（車・家具・木・ツタ・野草）を作ろうとする**：箱セダン・緑の豆腐ツタ・三角錐3段の木・`scale.y=0.03` で潰した平たい緑シール野草は一発で安っぽくなる。→ **`image-generator` で 3/4 リファレンスシートを描き起こし、Blender 4.5 で単一 512px アトラス・1マテリアル GLB を作って `InstancedMesh` 配置する** パイプラインを標準にする。
2. **「中身が空っぽ・土地が真っ平ら・配置がランダム散布」**：室内ががらんどう、土地が y=0 一枚板、家や廃墟が脈絡なく点在すると探索の楽しさが出ない。→ 集落・ハイウェイ・池・獣道・歩ける丘のゾーニング＋雑然とした家具配置を徹底する。
3. **シャドウマップ OFF 環境で屋内光と接地影をサボる**：日光が屋内を素通りして床が日向のまま・天井だけ真っ暗になり、倒れた敵も小さな丸影だけで浮く。→ CPU 頂点ベイク（`aIndoor`/`aBounce`）＋光の筋＋横たわり用接地影で軽量なまま説得力を出す。
4. **簡易テストだけで「動いたつもり」にする**：階段の昇り口が壁で塞がっていた・屋根が階段を塞いでいた・女山賊の被弾ポーズが T ポーズ寄りだった。→ 必ず **`zombie-tps/js/rules.js` の本物の `collideCircle` + `groundHeight` 歩行テスト**、**実 GLB 骨格の座標テスト**、**Blender/実機レンダリングの目視検品** をセットで行う。
5. **UI のアイコン単体グリッド**：同系統の武器・アイテム・交換品が見分けにくくなる。→ 売店・強化・クラフトは「アイコン＋名前・説明常時表示＋必要素材＋ワンタップ実行」の縦リストを維持する。

## マルチエージェント運用メモ（次セッション引き継ぎ）
- **役割分担（厳守）**：親（Antigravity）は原則コード実装をせず、**原因調査・設計・指示書作成・レビュー・最終統合（`sw-assets.js` / ドキュメント / コミット）** に徹する。実装は Hermes 経由で以下の専用枠へ委託する。
- **Hermes 直接並列起動**：`hermes chat --query-file <指示書> --oneshot --in "D:\スマホゲーム工房" --yolo`。編集可能ファイルと禁止ファイル（`sw-assets.js`, `WORK_REPORT.md`, `CURRENT_WORK.md`, `git commit`）を厳格に分離し、最後に親が統合・`?v=` 統一・コミットする。
- **モデル指定（プロバイダ厳守）**：
  - DeepSeek 4.1 Flash（CommandCode 枠）：**`-m "deepseek/deepseek-v4.1-flash" --provider commandcode`**（`deepseek/` 必須。CommandCode 枠は DeepSeek 専用であり、Sol を渡さないこと）。
  - Sol 6.2（Codex 枠）：**`-m "gpt-6.2-sol" --provider openai-codex`**（Sol を使うときは必ず `openai-codex` を明示指定）。
- **過思考ループ回避**：DeepSeek 4.1 Flash に `--reasoning high` で複雑な幾何最適化を丸投げすると長時間ループすることがある。幾何設計は親が決めて仕様を具体化してから渡すか、`--reasoning medium` を使うと速くて安定する。
- **モジュール `?v=` 統一**：`render_profile.mjs` / `ruin_buildings.mjs` / `frontier_map.mjs` / `houses.mjs` 等の更新時は全 import 元の `?v=` を揃えて二重読込を防ぐ。
