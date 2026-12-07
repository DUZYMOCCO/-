# 作業報告

## 2026-12-07 — v3.6.2 起動重さ＆iOS Safari 10秒クラッシュ対策（遠景DataTexture事前ベイク・草原テクスチャ4分の1軽量化・死体上限6体）

- **やったこと**：
  - **3重パララックス遠景の事前ベイク化（[horizon_parallax.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/horizon_parallax.mjs)）**：iOS Safari の GPU 負荷・10秒クラッシュ原因になっていた「全画面透過3層 × 毎ピクセル 28回の sin/pow/atan + discard」を完全撤去し、起動時に `512×64 RGBA DataTexture` × 3（計 384KB）へ事前ベイク＋頂点シェーダー視差計算＋5行の軽量 `mediump` テクスチャ参照シェーダーへ置換（GPU負荷 20分の1以下）。
  - **草原起動負荷・VRAM 4分の1化（[meadow_v2.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/meadow_v2.mjs)）**：プロシージャル草・ススキ・野花キャンバスを `512² → 256²` へ軽量化（起動時の描画＋カラーブリード＆GPUテクスチャRAMを 4分の1に削減）し、インスタンス数も `5,350 → 3,850` へ最適化。
  - **死体余韻の同時上限キャップ（[combat.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/combat.mjs) / [index.js](file:///D:/スマホゲーム工房/zombie-rogue/js/index.js)）**：余韻時間を 12秒・同時最大 6体（超過時は古い死体から先に片付け）へ整え、派閥抗争による SkinnedMesh 過多を防止。
- **検証結果**：**全674テスト通過（pass 674 / fail 0）**。キャッシュ `v130` / `3.6.2` へ更新。

## 2026-12-07 — v3.6.1 女性盗賊パワーボム軌道修正＋敵同士抗争のアクション化（武器振り・回り込み・ノックバック・火花）

- **やったこと**：
  - **女性盗賊パワーボム修正（[actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs)）**：`evalFemalePowerbombPose` でプレイヤー胴体へめり込んでいた持ち上げ位置（`apexZ: -0.27 → -0.46`）と過剰な後傾（`rotX: -0.75/-1.40 → -0.32/-0.95`）を修正し、前方リフト→叩きつけ→バウンド接地へ自然な軌道に整えた。
  - **敵同士の抗争アクション化（[index.js](file:///D:/スマホゲーム工房/zombie-rogue/js/index.js) / [actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs)）**：密着棒立ちだった勢力間抗争に、距離に応じた間合い取り（`>2.1m` 踏み込み・`<1.25m` 後退・待機中の横回り込み）、攻撃時の `HumanAttack`/`ZombieAttack`/`Attack` フルスイング再生（`skirmishSwingT`）、踏み込み＆ノックバック、視認距離内のヒット火花＆打撃音を追加。
- **検証結果**：**全674テスト通過（pass 674 / fail 0）**。キャッシュ `v129` / `3.6.1` へ更新。

## 2026-12-07 — v3.6.0 痛がり・転がりテンプレ6種移植＋暗殺カメラの上空・高めアングル刷新

- **やったこと**：
  - **Muscle Detective 痛がり・転がりテンプレート全6種の移植（[build_pain_templates.py](file:///D:/スマホゲーム工房/zombie-rogue/tools/build_pain_templates.py) / [survivor.glb](file:///D:/スマホゲーム工房/zombie-rogue/assets/models/survivor.glb)）**：`Pain_HeadHoldProne`・`Pain_HeadHoldSupine`・`Pain_RapidSupine`・`Pain_RollAfterRapid`・`Pain_RollProne`・`Pain_RollSupine` をベイク追加（全96クリップ・2.89MB・既存90クリップ完全バイト不変）。
  - **敵のダウン悶絶＆撃破後余韻への統合（[actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs)）**：ダウン中の `PainHold`（全7種抽選）および通常撃破の倒れきり後（全6種から1周再生して静止）に痛がり・転がりテンプレートを適用。
  - **暗殺カメラの上空・俯瞰化（[stealth_camera.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/stealth_camera.mjs) / [index.js](file:///D:/スマホゲーム工房/zombie-rogue/js/index.js)）**：ススキ草むらで視界が塞がれる下からのアングルを全廃し、全6プリセットを俯瞰・高めアングル（`heightStart/End >= +1.05m`、`minHeight = 1.45m`）へ刷新。
- **検証結果**：**全674テスト通過（pass 674 / fail 0）**。キャッシュ `v128` / `3.6.0` へ更新。

## 2026-12-07 — v3.5.4 ジャーマン着弾後のくの字姿勢・通常撃破死体の18秒余韻キープ

- **やったこと**：
  - [index.js](file:///D:/スマホゲーム工房/zombie-rogue/js/index.js)：ペア暗殺（ジャーマンくの字・パワーボム・パイルドライバー・チョークスラム等）完了後の `tgt.deadT` を `0 → -18` へ延長し、着弾した最終姿勢のまま約18秒間フィールドに残るようにした。
  - [combat.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/combat.mjs)：通常撃破（近接・銃・弓・ノックアウト）の死体も `CORPSE_LINGER_SEC = 18` 秒間、縮小せず最終の倒れ姿勢のまま残るようにした。
- **検証結果**：**全674テスト通過（pass 674 / fail 0）**。キャッシュ `v127` / `3.5.4` へ更新。

## 2026-12-07 — v3.5.3 女性盗賊ジャーマンスープレックスの過剰浮き補正を撤去

- **やったこと**：[actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) の `femaleFinishLocalTransform` で大柄個体向けに足していた腰ピボット高さ加算（`pivotY` が反り投げ時に最大 `+1.5m` 上乗せされ通常体格の女性盗賊が宙高くズレていた原因）を撤去し、純粋なスケール除算へ戻した。また非対象フレームで `record.pairOrigin` を確実にクリアするようにした。
- **検証結果**：**全674テスト通過（pass 674 / fail 0）**。キャッシュ `v126` / `3.5.3` へ更新。

## 2026-12-07 — v3.5.2 巨大敵（ジャガーノート／武装強盗 brute 系）の出現封印

- **やったこと**：[combat.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/combat.mjs) でペア投げ技・組み手モーションの障害になる巨大敵（`juggernaut`・`robber` の `brute` ベース個体）の出現を封印し、等身大の `bandit`/`thief`/`walker`/`runner` へ置き換えるゲート（`gateHumanKind` / `gateZombieKind`）＋安全スケール上限（人間 `1.05`・ゾンビ `1.08`）を追加（定義自体は残して将来再解禁可能）。
- **検証結果**：**全674テスト通過（pass 674 / fail 0）**。キャッシュ `v125` / `3.5.2` へ更新。

## 2026-12-07 — v3.5.1 夜間の過輝度・白飛び霧修正＋投げ技後の受け手悶絶中に主人公が即動けるよう解放

- **やったこと**：
  - **夜間の過輝度・白飛び霧修正**：
    - `index.js`（`?v=118`）と他全モジュール（`?v=113`）で `render_profile.mjs` の ES モジュールインスタンスが分裂し、夜間も `heightFogUniforms.uZrFogNightMix = 0`（昼の白霧）が参照されていたバグを全17ファイル `?v=124` 統一で根絶。
    - [render_profile.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/render_profile.mjs) の `uZrFogNight` と [world_v2/palette.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/palette.mjs) の `nightFogCol` をリニア空間の深い月夜藍（`0.004, 0.008, 0.020`）へ修正し、[world_v2/meadow_v2.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/meadow_v2.mjs) の夜間ススキ・草輝度をリニア `0.055`＋青銀月光ティントへ自然に減衰（昼間は一切不変）。
  - **投げ技後の受け手悶絶中に主人公が動けるよう分離（[stealth_finish.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/stealth_finish.mjs) / [actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) / [index.js](file:///D:/スマホゲーム工房/zombie-rogue/js/index.js)）**：
    - `german`・`chokeslam`・`powerbomb_slam/release`・`piledriver_*` 全4種に `playerFreeAt`（投げ完了直後の解放点）を設定。解放後は主人公の移動・攻撃・カメラ操作が即復帰し、受け手は投げ開始原点（`pairOrigin`）に固定されたまま転がり・悶絶モーションを自律完走する。
- **検証結果**：[stealth_finish.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/stealth_finish.test.mjs) に `playerFreeAt` 早期解放テストを追加し、**全674テスト通過（pass 674 / fail 0）**。キャッシュ `v124` / `3.5.1` へ更新。

## 2026-12-07 — v3.5.0 投げっぱなしパワーボム浮き修正＋パイルドライバー全4種（うつ伏せ／仰向け転がり／うつ伏せ悶絶／仰向け悶絶）導入

- **やったこと**：
  - **投げっぱなしパワーボム後の主人公浮き修正（[build_powerbomb.py](file:///D:/スマホゲーム工房/zombie-rogue/tools/build_powerbomb.py)）**：リリース（`f=47`）後に受け手バウンドの `mesh_shift` が `common = max(...)` で投げ手（主人公）まで持ち上げていた不具合を修正し、リリース後は投げ手・受け手を独立接地＋復帰中も厳密接地へ変更（足裏高さ `<= 0.035m` をテスト保証）。
  - **パイルドライバー全4種の完全ペア同期移植（[build_piledriver.py](file:///D:/スマホゲーム工房/zombie-rogue/tools/build_piledriver.py) / [survivor.glb](file:///D:/スマホゲーム工房/zombie-rogue/assets/models/survivor.glb)）**：`D:\MuscleDetective\runs` の完成版4種をすべてベイクして追加（全90クリップ・2.78MB・既存78本完全バイト不変・リリース後独立接地）。
    1. **パイルドライバー（うつ伏せ）**（`piledriver_prone` / 4.17s / `z=-1.18m`）
    2. **パイルドライバー（仰向け転がり）**（`piledriver_supine` / 4.58s / `z=-1.49m`）
    3. **パイルドライバー（うつ伏せ悶絶）**（`piledriver_prone_pain` / 6.17s / `z=-1.18m`）
    4. **パイルドライバー（仰向け悶絶）**（`piledriver_supine_pain` / 6.58s / `z=-1.49m`）
  - **ゲーム＆女性盗賊対応（[stealth_finish.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/stealth_finish.mjs) / [actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) / [survivor_visuals.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/survivor_visuals.mjs)）**：全近接武器の抽選プール（全12技）へ4種すべてを追加し、女性盗賊専用 `evalFemalePiledriverPose`（大柄体格スケール補正対応）および復帰ポーズ維持を実装。
- **検証結果**：投げっぱなしパワーボム＆パイルドライバーの投げ手接地回帰テスト・女性盗賊4種テストを追加し、**全673テスト通過（pass 673 / fail 0）**。キャッシュ `v123` / `3.5.0` へ更新。

## 2026-12-07 — v3.4.0 360° 3重パララックス水彩遠景（連山・尾根・樹冠＆廃墟シルエット）導入

- **やったこと**：
  - **3重パララックス遠景モジュール新設（[horizon_parallax.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/horizon_parallax.mjs)）**：360° 同心円3層シリンダー（最遠連峰 `R=148m`・中遠尾根 `R=142m`・近遠樹冠＋廃給水塔／送電鉄塔シルエット `R=136m`、`camera.far=160` 内・合計3ドローコール・`depthWrite: false`・`depthTest: true`）を実装。
    - プレイヤーの移動量を視線接線へ射影し、層ごとに異なるスクロール係数（`0.0014 / 0.0036 / 0.0072`）＋わずかなズームパララックスで 360° 完全シームレスに視差移動。
    - 連続勾配による柔らかな水彩ガッシュの斜面塗り分け・大気遠近法（谷霧）・朝光／夕焼け／夜の時間帯＆太陽方向リムライトへ自動連動。
  - **統合＆テスト（[scenery.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/scenery.mjs) / [horizon_parallax.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/horizon_parallax.test.mjs)）**：既存の空・川（`sky_water.mjs`）や地形には触れず `world_v2` へ統合し、半径・描画順・パララックス単調増加・時間帯連動・破棄のユニットテストを追加。
- **検証結果**：Playwright WebGL 実機撮影で 3重連山・樹冠シルエット・道路修正後の見た目およびコンソールエラー 0 件を確認し、山頂の縦折り目を連続勾配へ調整。**全671テスト通過（pass 671 / fail 0）**。キャッシュ `v122` / `3.4.0` へ更新。

## 2026-12-07 — v3.3.1 大柄な女性盗賊のジャーマン／ステルスフィニッシュ破綻修正

- **やったこと**：[actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) の女性盗賊ステルスフィニッシュ同期を体格スケール対応に修正。
  - `femaleFinishLocalTransform(pose, scale)` を新設し、大柄な個体（`old.root.scale > 1`）でも `old.inner.position` がスケール倍されて掴み・空中軌道・`pairedPose` 着地がズレないよう `old.root.scale` で正規化（首絞め等の `-0.58` も正規化）。
  - ジャーマン／チョークスラム／パワーボムの回転（`rotX`）を足元（`y=0`）ではなく腰中心（`H=0.80`）ピボット補正＋頭頂の最小地面クリアランス補償へ変更し、大柄個体が反り投げ中に頭から地中へ深く埋まる破綻を解消。
  - `groundLyingGirl` の腰下げ量も `root.getWorldScale().y` で除算して大柄個体の沈み過ぎを防止。
- **検証結果**：[stealth_finish.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/stealth_finish.test.mjs) に `scale=1.45` 大柄女性盗賊のジャーマン検証テストを追加し、**全669テスト通過（pass 669 / fail 0）**。キャッシュ `v121` / `3.3.1` へ更新。

## 2026-12-07 — v3.3.0 道路アスファルト謎模様の修正＋ステルスフィニッシュ「パワーボム2種（叩きつけ／投げっぱなし）」導入

- **やったこと**：
  - **道路アスファルトの謎模様修正（[surface_atlas.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/surface_atlas.mjs)）**：`SURFACE_TILE.asphalt` で等高線リング模様を生んでいた `Math.abs(crackField)` と平行横縞を生んでいた `brush('h')` を撤去し、穏やかなスレート・ガッシュ斑＋微細骨材粒子＋控えめな苔へ整理（カラー・バンプ両方）。
  - **パワーボム2種の完全ペア同期移植（[build_powerbomb.py](file:///D:/スマホゲーム工房/zombie-rogue/tools/build_powerbomb.py) / [survivor.glb](file:///D:/スマホゲーム工房/zombie-rogue/assets/models/survivor.glb)）**：`muscle-detective/assets/glbs/powerbomb_v2b.glb`（叩きつけ）と `powerbomb_ragdoll.glb`（投げっぱなし）を Blender 4.5 でベイクし、`StealthKill_PowerbombSlam` / `StealthVictim_PowerbombSlam`・`StealthKill_PowerbombRelease` / `StealthVictim_PowerbombRelease` を追加（全82クリップ・2.46MB・既存78クリップ完全バイト不変）。
    - **叩きつけパワーボム（`powerbomb_slam`）**：肩上最高点（`y=+1.28m`）から両手で地面まで深く沈み込んで押し込み叩きつけ（最終着地 `pairedPose: { x: 0.0000, z: -1.0891 }`）。
    - **投げっぱなしパワーボム（`powerbomb_release`）**：頂点から前方へ投げ放ち、地面激突後に大きくバウンド＆前方滑走（最終着地 `pairedPose: { x: -0.0269, z: -1.4536 }`）。
  - **ステルスフィニッシュ＆女性盗賊対応（[stealth_finish.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/stealth_finish.mjs) / [actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) / [survivor_visuals.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/survivor_visuals.mjs)）**：全近接武器の抽選プール（全8本）へ両技を追加し、女性盗賊用の `evalFemalePowerbombPose` および復帰ポーズ維持を実装。
- **検証結果**：**全668テスト通過（pass 668 / fail 0）**。キャッシュ `v120` / `3.3.0` へ更新。

## 2026-12-07 — v3.2.0 キャラクターリグ＆モーション突き詰め（関節破綻修正・60fps滑らか化・旋回バンク導入）

- **やったこと**：
  - **純Python GLBモーション最適化ツール新設（[build_player_motion_polish.py](file:///D:/スマホゲーム工房/zombie-rogue/tools/build_player_motion_polish.py)）**：`assets/models/survivor.glb` の主要プレイヤー42クリップ（未変更36クリップはバイト不変）を FK/IK 空間で決定論的に修正・60fps化。
    - **関節破綻（肘逆折れ・前腕の胸部貫通）の解消**：
      - `Melee_Precision_bat_0..2`・`Melee_Weighted_*`（全9本）・`Melee_*`（棒・バット・ハンマー・刀）・`Knockdown`/`PainHold`/`Getup`・`GunAimMove`・アクティブ暗殺（`StealthKill_ThroatPair`/`Chokeslam`/`GermanRelease`/`GermanHold`）に対し、肩・肘の2段階カプセル押し出しと肘逆折れクランプ（`signedBend` 検証付き）を適用。
      - `Melee_Precision_katana_0..2` には2-bone IK＋ポール旋回を導入し、左手柄頭グリップ（`MeleeGrip` 誤差 `< 0.002m`）を全25フレーム維持したまま胸部貫通を大幅に低減。
      - `Knockdown(終端) == PainHold(始端/終端) == Getup(始端)` の接地引き継ぎと `Idle(0)` 引き継ぎを厳密維持。
    - **動きの硬さ解消（24fps → 60fps SQUAD/Catmull-Rom）**：
      - `Idle`（`t=0/dur` 厳密一致の自然な呼吸＆肩・肘マイクロ揺らぎ）、`Walk`（足滑り `0.10 → 0.01 m/s`・ジャーク `414 → 293`）、`Run`（ジャーク `1629 → 1202`）、`Crouch`・`GunAim`・`GunAimMove`・全 `Melee_Weighted_*` / `Melee_*` / 地上リアクションを滑らかな 60fps へ引き上げ。
  - **ランタイムブレンド＆旋回バンク改善（[survivor_visuals.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/survivor_visuals.mjs)・[actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs)）**：
    - `Melee_Precision_*` への遷移時ハードスナップ（0ms）を 36ms の軽快ブレンドへ変更し、通常クロスフェードも `0.16s〜0.22s` へ滑らか化。
    - 歩行・走行中の旋回角速度に応じて背骨・胸が小さく内傾＆先行回旋し、頭で視線を安定化する純ビジュアルの `turnLean` を導入（毎フレーム `mixer.update` 前にリセットするため累積・ゲームロジック影響ゼロ）。
  - **テスト・回帰ガード更新**：[survivor_gltf.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/survivor_gltf.test.mjs)（v3.2.0 ベースラインハッシュ・GLB予算 `2.45MB`）、[motion_quality.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/motion_quality.test.mjs)（v3.2.0 プレイヤー18クリップの60fps・肘逆折れ・貫通回帰テスト追加）、[locomotion_quality.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/locomotion_quality.test.mjs)。
- **検証結果**：
  - `check_motion_quality.py` 全78クリップ監査：**FAIL 32 → 11**（アクティブ通常移動・`Melee_Precision_bat_*`・`Melee_Weighted_*` 全9本・`GunAimMove`・`Knockdown`/`PainHold`/`Getup`・`StealthKill_ThroatPair` は **FAIL 0**）。
  - **全667テスト通過（pass 667 / fail 0）**。Playwright WebGL 実機起動でコンソールエラー 0 件を確認。キャッシュ `v119` / `3.2.0` へ更新。

## 2026-12-07 — v3.1.0 4コンセプト統一シェーディング刷新（Loop 1〜3 検証完了）

- **やったこと**：
  - **Loop 1（基盤・木・草）**：[world_v2/palette.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/palette.mjs) に共通水彩シェーディング `applyWorldV2Painterly`（リニア空間青紫影リフト＋温色日向ハイライト＋黄金リム）を新設し、[scenery.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/scenery.mjs)・[forest_visuals.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/forest_visuals.mjs)（深い青緑〜スレート藍の影＋日向黄緑エッジ＋不透明幹のみ `castShadow`）・[world_v2/meadow_v2.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/meadow_v2.mjs)（ティール青紫根元AO強化）・[render_profile.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/render_profile.mjs)（日向×落ち影の明暗差強化）を統一。
  - **Loop 2（オブジェクト）**：[environment_surfaces.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/environment_surfaces.mjs) の全建物・構造物シェーダーへ屋外限定のリニア空間スレート青紫影リフト＋黄金リムを追加。
  - **Loop 3（人間・屋内外統合）**：[actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) へ屋外用の青紫影リフト＋肩・バックパック・武器への細い黄金リムライト＋`castShadow = true` を統合（教室入室時は自動で室内夕陽リムへシームレス切替）。
- **検証結果**：Playwright 実機 WebGL（08:22 基準・UIオフ）で4コンセプト並列比較（木・草・オブジェクト・人間）を検品し、原生林紺色過多とリニア空間白飛びを実機ループで修正。ドローコール 116〜173・コンソールエラー 0 件・**全666テスト通過（pass 666 / fail 0）**。キャッシュ `v118` / `3.1.0` へ更新。

## 2026-12-07 — v3.0.3 非スニーク時の敵視界コーン非表示化

- **やったこと**：[props3d.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/props3d.mjs) の敵3D視界コーン描画を `sneaking === true`（しゃがみ・伏せ中）のみに限定し、通常歩行・走行時（立ち姿勢）は視界コーンを非表示にした。
- **検証結果**：**全666テスト通過（pass 666 / fail 0）**。キャッシュ `v117` / `3.0.3` へ更新。

## 2026-12-07 — v3.0.2 スタート地点付近のカクつき解消（シャドウパス軽量化＆教室屋外GCゼロ化）

- **やったこと**：
  - **シャドウキャスターの厳格絞り込み（[scenery.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/scenery.mjs)）**：アルファテスト葉クラスター（`leaf`）・垂れツタ（`frond`）・原生林 1,280+ メッシュ（`forestVis`）をシャドウキャスターから外し、不透明の建物・橋脚・針葉樹（`box`/`peak`/`tank`）のみに限定（中央街区・スタート地点での iOS TBDR シャドウパス過負荷を解消）。
  - **軽量シャドウマップ設定（[render_profile.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/render_profile.mjs)）**：9タップ `PCFSoftShadowMap`（1024px・±40m）→ 軽量 `PCFShadowMap`（512px・±28m）へ最適化し、iOS フリーズゼロのまま濃い落ち影と 60fps を両立。
  - **教室セーフハウス屋外時の毎フレーム GC ゼロ化（[safehouse_sunset.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/safehouse_sunset.mjs)）**：毎フレームの `new T.Color()`・配列生成を撤去し、屋外滞在時（`weight <= 0.001`）はパレット uniform 更新自体をスキップ。
- **検証結果**：**全666テスト通過（pass 666 / fail 0）**。キャッシュ `v116` / `3.0.2` へ更新。

## 2026-12-07 — v3.0.1 `world_v2` 起動時＆移動中のカクつき解消

- **やったこと**（[world_v2/meadow_v2.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/meadow_v2.mjs)）：
  - **起動時ヒッチ解消**：`applyColorBleed` を全26万画素×12パス走査（約7,500万ループ）から、`Int32Array` フロンティアキュー方式の境界5パス拡張へ書き換え（数十倍高速化・数msで完了）。
  - **移動中ヒッチ解消**：
    1. 3層（草・ススキ・野花）の再構築を1フレーム一括から **1フレーム1層ずつの分散再構築** へ変更し、再構築トリガー距離を `2.5m → 5.5m` へ最適化。
    2. 近傍パッド事前抽出（`collectNearPads`）・セル毎の `normalAt`（4回追加高さサンプル）廃止・4×4行列の直接配列書き込み（`Object3D.updateMatrix()` ゼロ）・`DynamicDrawUsage` 設定で1フレームあたり負荷を極小化。
- **検証結果**：**全666テスト通過（pass 666 / fail 0）**。キャッシュ `v115` / `3.0.1` へ更新。

## 2026-12-07 — v3.0.0 クリーン描画基盤 `world_v2/` 構築（Golden Reference 3層高密度草原＋常時ソフトシャドウ＋廃校木壁外装）

- **やったこと**：
  - **新クリーン描画基盤 `js/world_v2/` 新設（旧描画モジュール非依存）**：
    - [world_v2/palette.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/palette.mjs)：`watercolor_meadow_sim.html` そのままの `WORLD_V2_TIME_PRESETS`・`GLSL_V2_NOISE_AND_FOG`・共有ユニフォーム群。
    - [world_v2/meadow_v2.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/world_v2/meadow_v2.mjs)：Golden Reference 100% 忠実移植の **3層高密度ストリーミング草原（合計3ドローコール）** — 水彩草タフト（2,800株）＋腰〜胸高の黄金アイボリーススキ穂（1,600株・`1.04m`）＋白い野花クラスター（950株）。純粋 `ShaderMaterial`（Alpha Test `0.42`・85%上向き法線・広域風の波＆シマー・逆光透過・青紫接地AO・プレイヤー押し分け・方向性フォグ）＋12パス `applyColorBleed` テクスチャ。
  - **起動時固定ソフトシャドウ＆濃い青紫の落ち影（[render_profile.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/render_profile.mjs)・[scenery.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/scenery.mjs)）**：
    - `renderer.shadowMap.enabled = true`（`PCFSoftShadowMap`・1024px・40m四方シャドウカメラ）を起動時のみ有効固定（実行中のON/OFF切替ゼロ＝iOS Safari フリーズゼロ）。木・高架橋・建物に `castShadow = true`、地形に `receiveShadow = true` を設定し、環境光過多を抑えて濃い青紫の落ち影と陽だまりの明暗差を確立。
  - **廃校教室セーフハウスの外壁クラッディング（[safehouse_sunset.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/safehouse_sunset.mjs)）**：
    - 内壁の群青ペイントが外へ露出していた不具合を解消し、追加ドローコール 0 のまま温かな木造校舎外壁（`WOOD_TILE`＋クリームティント）と軒庇付き屋根を追加。
- **検証結果**：Playwright 実機 WebGL で屋外（朝・池＆腰〜胸高ススキ草原／夕方・ラベンダー道路＆木造校舎外装＆落ち影）および室内3アングル＋入室動画を目視検品。ドローコール **121**・コンソールエラー **0件**・**全666テスト通過（pass 666 / fail 0）**。水面（`sky_water.mjs`・`waterfall.mjs`）と全ゲームロジックは無変更維持。キャッシュ `v114` / `3.0.0` へ更新。

## 2026-12-07 — v2.50.0 Golden Reference（屋外水彩・室内夕陽セーフハウス）忠実移植統合

- **やったこと**：
  - **Track 1 — 直立水彩草タフト＆カラーブリード（`js/grass_carpet.mjs`, `js/stealth_grass.mjs`）**：
    - `watercolor_meadow_sim.html` 準拠の直立3枚交差クロスカード（0°/60°/120°・上部のみ自然な湾曲）へ修正し、地面に寝る星形・バツ印現象を完全解消。
    - `applyColorBleed(canvas, 10)` を両モジュールへ移植してミップマップ白フチ・黒ハローを消滅。足元草（`grass_carpet.mjs`）は緑〜黄緑の草タフト＋小さな白い野花に特化し、背高ステルス草むら（`stealth_grass.mjs`）は黄金・アイボリーのススキ穂へ明確分離。
  - **Track 2 — 地面ガッシュウォッシュ＆時間帯プリセット＆方向性フォグ（`js/terrain_mesh.mjs`, `js/painterly_style.mjs`, `js/render_profile.mjs`）**：
    - `terrain_mesh.mjs` へ 4オクターブ回転FBMドメインワープのガッシュ4色ウォッシュ（`colSunGreen`/`colOchre`/`colSage`/`colTealDip`）・エッジ溜まり・紙目粒状感・ラベンダーグレー道路・青紫影リフトを移植（水面 `sky_water.mjs`・`waterfall.mjs` は無変更維持）。
    - `painterly_style.mjs` へ `TIME_PRESETS`（`morning` 08:22 / `afternoon` / `evening` 抑えめ夕方）と `evaluateOutdoorPreset` を定義・統合。
    - `render_profile.mjs` の `applyHeightFog` へ太陽方向暖色クリーム↔逆側ラベンダーブルーの方向性＋高さ減衰フォグを統合し、全モジュール間の `?v=113` 統一で共有ユニフォームを一括同期（`renderer.shadowMap.enabled` 実行中切替なし）。
  - **Track 3 — 室内セーフハウス明暗＆`inBeam`埃＆プレイヤー室内リムライト（`js/safehouse_sunset.mjs`, `js/actor_scene.mjs`）**：
    - 机・床・壁の白飛びを解消し（床 `#5c4132`・机 `#7e593e`・スチール `#3c4054`・漆喰 `#9b9187`・黒板 `#203832`）、深い群青影リフト（`#272b6b`）と西窓側黄金フレネルリムライトを `applyGoldenRim` へ忠実移植。
    - 埃パーティクルへ `inBeam` マスクを移植し、光の筋の中に入った粒だけが黄金に輝く演出へ修正（部屋全体への白い雪散乱を解消）。
    - `SAFEHOUSE_ACTOR_LIGHT` を `actor_scene.mjs` の共有マテリアルへ接続し、室内滞在時のみプレイヤーキャラにも同じ群青影＋黄金リムライトが滑らかに掛かるよう統合（屋外時は `blend === 0` で影響ゼロ）。
- **検証結果**：ローカル実機 WebGL（Playwright + `ffmpeg`）で「屋外・朝（池＆直立草原）」「屋外・夕方（抑えめプリセット）」「室内セーフハウス3アングル＋入室動画」を目視検品。コンソールエラー **0件**・室内ドローコール **10**・`shadowEnabled: false`・**全666テスト通過（pass 666 / fail 0）**。キャッシュ `v113` / `2.50.0` へ更新。

## 2026-12-07 — v2.49.0 muscle-detective よりチョークスラム（完全ペア同期ステルスフィニッシュ）移植

- **やったこと**：
  - [build_chokeslam.py](file:///D:/スマホゲーム工房/zombie-rogue/tools/build_chokeslam.py) を新設し、`muscle-detective/assets/glbs/chokeslam_v2c.glb`（`Chokeslam_A_V6` / `Chokeslam_B_V6`）を Blender 4.5 でリターゲットして `StealthKill_Chokeslam` / `StealthVictim_Chokeslam`（88フレーム・3.67s・叩きつけヒット `56/88`）を [survivor.glb](file:///D:/スマホゲーム工房/zombie-rogue/assets/models/survivor.glb)（全78クリップ・2.04MB、既存76クリップはバイト不変）へ追記。
  - [stealth_finish.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/stealth_finish.mjs) の標準ペア抽選プールへ `chokeslam`（チョークスラム、全近接武器対応、`pairedPose: { x: 0.4358, z: -0.4596 }`、`hideWeapon: true`）を追加（計6本）。
  - [actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) に女性盗賊用の `evalFemaleChokeslamPose`（前方喉掴み→片手リフト→真下叩きつけ→`Knockdown`接地＋`pairedPose`一致）を追加し、[index.js](file:///D:/スマホゲーム工房/zombie-rogue/js/index.js) で重叩きつけ演出（ヒットストップ `0.09s`・画面揺れ `0.24`・重打撃SE）、[survivor_visuals.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/survivor_visuals.mjs) で Idle 復帰時ポーズ固定を追加。
  - [stealth_finish.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/stealth_finish.test.mjs)・[survivor_gltf.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/survivor_gltf.test.mjs)・[motion_quality.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/motion_quality.test.mjs) を更新。
- **検証結果**：既存76クリップのバイト不変ハッシュを含め **全660テスト通過（pass 660 / fail 0）**。キャッシュ `v112` / `2.49.0` へ更新。

## 2026-12-07 — v2.48.1 女性盗賊へのジャーマンスープレックス挙動修正

- **やったこと**：
  - [actor_scene.mjs](file:///D:/スマホゲーム工房/zombie-rogue/js/actor_scene.mjs) に `evalFemaleGermanPose` を実装し、別リグの女性盗賊（`record.femaleBandit`）に対するジャーマンスープレックス（`german` / `german_hold`）の3つの不具合を修正：
    1. **開始位置とタイミングズレ**：開始直後からプレイヤー内部（`z=0`）で宙に浮いて逆さまに回っていたのを、`survivor.glb` の実骨盤軌道に合わせて「`0.00..0.38` プレイヤー前方 `z=-0.40/-0.50` で掴まれ直立 → `0.38..0.66` 頭上後方へ反り投げ → `0.66..1.00` 着地」の3相へ同期。
    2. **着地後の二重回転・地中めり込み**：`old.inner.rotation.x = -π/2` と `girl_pose.mjs` の `Knockdown`（`Hips.x = -1.49 rad`）が二重加算され約180°逆さまに沈んでいたのを、`0.66..0.84` で `inner.rotation.x` を `0` へ戻しながら `Knockdown(0→1)` と `groundLyingGirl` へ滑らかに引き継ぐ形へ修正。
    3. **完了時の位置テレポート**：着地最終座標を `finish.pairedPose` と一致させ、完了直後の死体固定で位置ズレ・反転が起きないよう解消。
  - [stealth_finish.test.mjs](file:///D:/スマホゲーム工房/zombie-rogue/tests/stealth_finish.test.mjs) に回帰テストを追加。
- **検証結果**：**全659テスト通過（pass 659 / fail 0）**。キャッシュ `v111` / `2.48.1` へ更新。

## 2026-12-07 — v2.48.0 全面手描き水彩テクスチャ刷新＆十三機兵風・焼き込みライトマップ教室（実絵アセット統合）

- **やったこと**：
  - **屋外・水彩ガッシュ手描きアトラス全面刷新（`js/surface_atlas.mjs`, `js/environment_surfaces.mjs`, 新設 `tests/wc_atlas.test.mjs`）**：
    - 全16タイルを暗いプロシージャルノイズから手描き水彩・ガッシュ表現（`wash()` の柔らかな色ムラ、`stroke()` の異方性ブラシ筋、`mortar()` の筆圧で揺らぐ手描き目地）へ刷新。
    - 漆喰・コンクリート（明るいクリーム〜淡ラベンダー影）、レンガ（温かなテラコッタ＋クリーム目地）、木材（蜂蜜〜飴色の手描き木目）、アスファルト・石畳（空を映す明るいラベンダー・スレート）、屋根・金属（緑青〜スレート青＋柔らかな錆にじみ）、ガラス（水彩の空色＋斜め白光反射ストローク）へ統一。水面（`sky_water.mjs` / `waterfall.mjs`）は無変更でそのまま維持。
  - **手描き水彩ススキ・野花スプライト実絵統合（`assets/textures/wc_grass_card.webp`, `js/grass_carpet.mjs`, `js/stealth_grass.mjs`）**：
    - 背景白抜き・エッジカラーブリード済みの手描き水彩ススキ＆野花カード（512² WebP・99KB）を非同期ロード（CanvasTexture 即時フォールバック＋Node安全維持）。草カード形状の上端絞り込みを緩和して穂と野花が自然に立ち上がるよう調整。
  - **廃校教室セーフハウス全面手描き化＆焼き込みライトマップ（`js/safehouse_sunset.mjs`, `assets/textures/safehouse_window_vista.webp`, `tests/safehouse_sunset.test.mjs`）**：
    - 単色ポリゴン箱を廃止し、3枚の手描きガッシュ CanvasTexture（1024×512 フローリング＋西4連窓の黄金ライトパッチ＆窓格子影＆群青影＆机接地影のベイク、1024×512 壁・腰壁・チョーク跡付き黒板・掲示板アトラス、512×512 机・椅子・スチールロッカー・物資箱アトラス）を `aTile` UV 注入で適用（ドローコール 10 維持）。
    - 窓外に実絵アセット `safehouse_window_vista.webp`（1024×576・121KB、白飛び寸前の黄金夕陽＋逆光樹枝）を `import.meta.url` 基準で非同期ロードし、読み込み完了時に手前のプロシージャル葉ブロブを自動非表示化。
    - 薔薇紫の縦ひだ＆黄金裏透けカーテン、机・物資箱上へ接地したランタン（琥珀の炎コア＋ハロー）を実装。
    - `sun.castShadow` は既定 `false`（v2.47.1 の `renderer.shadowMap.enabled` 実行中切替廃止と合わせ、iOS Safari WebGL 入室フリーズを構造的に根絶）。
- **検証結果**：ローカル実機 WebGL（Playwright + `ffmpeg`）で屋外（池・水彩草むら・街並み建物）と室内3アングル＋入室プレビュー動画を目視検品。コンソールエラー 0 件・室内ドローコール 10・`shadowEnabled: false` を確認。**全658テスト通過（pass 658 / fail 0）**。キャッシュ `v110` / `2.48.0` へ更新。

## 2026-12-06 — v2.47.0 屋外水彩ガッシュ明度刷新（黒潰れ根絶）＆廃校教室セーフハウス「黄金の夕陽差し込みセット」

- **やったこと**：
  - **屋外・水彩ガッシュ明度刷新＆草の黒潰れ完全解消（`js/painterly_style.mjs`, `js/render_profile.mjs`, `js/terrain_mesh.mjs`, `js/environment_surfaces.mjs`, `js/grass_carpet.mjs`, `js/stealth_grass.mjs`）**：
    - 草の黒潰れの正体（暗い頂点カラー×暗いカードテクスチャ×暗い `instanceColor` の3重乗算）を解消。頂点AO・512pxカード色・インスタンス色ティント（`0.68 + 0.32 * c`）を陽だまりの黄緑・黄土・アイボリー黄金へ持ち上げ、95%上向き法線＋`uNight`連動の昼間アンリット底上げ＋強い逆光透過を導入。
    - 地面を明るく温かな黄緑〜黄土のガッシュウォッシュ × 澄んだ青紫影へ引き上げ、道路アスファルトも空を映す明るいラベンダー・スレートブルー（`#8d95aa` / `#9299ac`）へ刷新。
    - 露出（`1.30`）・太陽光（`2.85`）・明るい青紫アンビエント（`0x7886b8` × `1.45`）・40m以遠のクリーム〜青紫の空気遠近フォグ（`0xdce4ee`, `fogNearMul: 0.54`）を強化。
  - **廃校の教室セーフハウス「黄金の夕陽差し込みセット」（新設 `js/safehouse_sunset.mjs`, `tests/safehouse_sunset.test.mjs`, `frontier_map.mjs` / `scenery.mjs` / `render_profile.mjs` / `index.js` 統合）**：
    - スタートから歩いて 24.9m の空き地 `(18, -5)` に廃校教室セーフハウス（13.5m × 9.2m × 天井 3.8m、北側 2.4m 開口、西〜南西 4連大窓）を配置。
    - 室内進入時 0.75秒で滑らかにブレンド切替（退出 0.35秒）：4連大窓の白飛び寸前レモン〜黄金グラデ外景＋逆光琥珀の樹枝シルエット、風で揺れる半透過カーテン、171インスタンスの机・椅子・ロッカー・黒板・物資箱・ランタン、黄金フレネルリムライト、低仰角14° DirectionalLight＋室内限定 1024px シャドウマップ、深い群青アンビエント、4連斜めゴッドレイ、220粒の黄金埃パーティクル、時間帯遷移（黄金→茜→逢魔時）、60fps割れ時のブルーム自動フォールバック。
    - 室内専用ドローコール合計 **9（予算10以内）**、屋外滞在時は演出7本・室内ライト・シャドウを完全停止して屋外FPSへの影響ゼロ。
- **検証結果**：ローカル実機 WebGL（Playwright + `ffmpeg`）でコンソールエラー 0 件・屋外リファレンス並列比較・室内3視点・屋内外切替プレビュー動画を目視検品（床への地表貫通・窓外ボード斜め切れ・逆光葉シルエットも実機検品ループで修正済み）。**全644テスト通過（pass 644 / fail 0）**。キャッシュ `v108` / `2.47.0` へ更新。

## 2026-12-06 — v2.46.0 水彩・ガッシュ背景美術調（`watercolor_gouache`）アートディレクション刷新

- **やったこと**：
  - **水彩・ガッシュ光＆空気遠近パレット（`js/painterly_style.mjs`, `js/render_profile.mjs`, `tests/painterly_style.test.mjs`）**：温かな薄黄〜黄金の斜光 × 澄んだ青紫・インディゴの影（アンビエント）× 60m 以遠を空の光へ溶かす水彩ブルー霞（`fogNearMul: 0.72 / fogFarMul: 0.88`）を実装。重い画布オーバーレイは既定 OFF でモバイル負荷ゼロ。
  - **柔らかなガッシュ色面の地面シェーダー（`js/terrain_mesh.mjs`, `tests/oil_terrain.test.mjs`）**：のっぺりした単色床を、大ぶりの柔らかい水彩ウォッシュ色面（8.0×3.5 / 5.5×4.0 / 3.5×3.5m）＋澄んだ青紫影シフト＋水際 0.75m の柔らかい砂・小石・苔ボカシ遷移へ刷新（既存3層木漏れ日＆`applyHeightFog` 維持、追加ドロー 0）。
  - **アルファ抜き多葉ブレード草＆ステルスススキ茂み（`js/grass_carpet.mjs`, `js/stealth_grass.mjs`, `js/scenery.mjs`, `tests/oil_grass.test.mjs`）**：太い三角ポリゴンを廃止し、512px プロシージャル水彩カード（`alphaTest: 0.42`, `transparent: false` 厳守でオーバードロー回避）× 3枚交差立体クラスター＋上向き法線85%ブレンド＋草原を駆け抜ける2層「風の波（傾き＋葉先薄黄緑シマー）」＋乗算青紫接地AOへ刷新。`scenery.mjs` の草密度も `radius: 34, cellSize: 1.18, maxInstances: 3200` へ引き上げ。
- **検証結果**：ローカル実機 WebGL（Playwright）で静止画3枚＋5秒プレビュー動画を撮影し、コンソールエラー 0 件・根元灰色帯＆リニアAO不具合を実機確認で解消。**全627テスト通過（pass 627 / fail 0）**。キャッシュ `v107` / `2.46.0` へ更新。

## 2026-12-06 — v2.45.0 滝ランドマーク＆空間自然音エンジン＆夜間モンスター活動数ブースト（Wave 3・3並列統合）

- **やったこと**（HERMES CLI + Command Code `deepseek/deepseek-v4-flash` 3並列実装を親オーケストレーターが検収・統合）：
  - **Track 1 — 滝ランドマーク＆空間音源クエリ（`js/waterfall.mjs`, `tests/waterfall.test.mjs`）**：東の原生林の高台と境界川下流の段差に2箇所の滝を決定論的配置（道路・パッド除外）。苔岩の崖＋縦スクロール白泡シェーダー＋水しぶきミスト粒子（60粒/滝）を **合計3ドローコール・`map.boxes` 増0** で描画。川・池・湖・滝への最短距離＆方向ベクトルを返す `nearestWaterSoundSource` を実装。
  - **Track 2 — 空間自然音エンジン（`js/nature_audio.mjs`, `tests/nature_audio.test.mjs`）**：外部音声ファイル増ゼロの Web Audio API プロシージャル合成（既存 `sfx.ctx` 再利用・iOS Safari アンロック対応・ミュート連動）。バイオーム別の風＆突風、草原のざわめき＆背高草むらでの足元草擦れ、川のせせらぎ（0〜42m・左右ステレオ定位）、滝の轟音（0〜65m・左右ステレオ定位）、静寂を壊さない極控えめな夜の虫の声（警戒敵がいる時は静まる緊張演出付き）＆稀に遠くから聴こえるフクロウ（24〜48秒クールダウン）。
  - **Track 3 — 夜間モンスター活動数ブースト（`js/zone_spawn.mjs`, `js/combat.mjs`, `tests/night_activity.test.mjs`）**：夜間（`night > 0.35`）は読み込みゾーンのゾンビ・モンスター出現数（+1〜+2体）と同時アクティブ上限（×1.45）が増加し、人間山賊の割合は減少（×0.55）。26m以上離れた位置から自然に徘徊増し、ステルス・暗闇しゃがみ・草むら隠密への弱さはそのまま維持。
- **検証結果**：新規テスト30件を含め **全603テスト通過（pass 603 / fail 0）**。キャッシュ `v106` / `2.45.0` へ更新。

## 2026-12-06 — v2.44.0 雑草カーペット＆ステルスできる背の高い草むら（3並列トラック統合）

- **やったこと**（HERMES CLI による3並列ワークツリー実装を親オーケストレーターが検収・統合）：
  - **Track 1 — ストリーミング雑草カーペット（`js/grass_carpet.mjs`, `tests/grass_carpet.test.mjs`）**：プレイヤー周囲 44m に最大 2,600 株の6ブレード立体草束（根元暗→穂先明AO）を **1 `InstancedMesh`（1ドローコール）** でワールド座標グリッド決定論ストリーミング。歩いても既存の草がズレず、全5バイオーム別の密度・背丈・色パレット＋道路割れ目雑草・風の波・足元かき分け（半径1.15m）・外周距離フェード付き。
  - **Track 2 — ステルスできる背の高い草むら（`js/stealth_grass.mjs`, `tests/stealth_grass.test.mjs`）**：中央核（`r=20–95m`）から外周4バイオーム・道路脇まで **230パッチ**（`half=600`、高さ `1.20〜1.50m`、半径 `2.2〜3.8m`、ススキ・アシ・シダ茂み）を決定論的配置。`map.boxes` 増 0 の O(1) 空間ハッシュ判定＋プレイヤー進入時に大きく左右へかき分かれる演出（最大2 `InstancedMesh`）。
  - **Track 3 — 草むら隠密ロジック（`js/stealth.mjs`, `tests/grass_stealth.test.mjs`）**：背の高い草むら内でしゃがみ／伏せ＋ライトOFFなら敵の視認距離が **28%**・極近接察知距離も昼 `0.55m`／暗闇 `0.25m` へ大幅短縮（立ち上がり・ライトONで隠蔽解除）。`frontier_map.mjs` / `scenery.mjs` / `props3d.mjs` / `index.js` へ統合し、隠蔽中は姿勢ボタンが「草隠れ」表示・3D視界コーンも連動短縮。
- **検証結果**：新規テスト27件を含め **全573テスト通過（pass 573 / fail 0）**。キャッシュ `v105` / `2.44.0` へ更新。

## 2026-12-06 — v2.43.0 目線放射3D視界コーン＆暗闇しゃがみステルス

- **やったこと**：
  - **3D 目線放射視界＆暗闇しゃがみ死角（`js/stealth.mjs`, `js/index.js`）**：敵の目（`+1.52m`）から水平±55°・垂直（上`+26°`／下`-22°`、暗闇で`-17.2°`へ絞る）へ広がる3D仰角・俯角判定を導入。しゃがみ頭頂（`0.85m`）は直近で目線コーンの下に入り死角になる。さらに暗闇（`night > 0 && !lightOn`）＋しゃがみ・伏せ時は極近接察知が `1.25m → 0.35m`（伏せ `0.85m → 0.25m`）まで縮み、暗闇でしゃがんでいれば直近でも気づかれず、立ち上がりやライトONで即座に発見される仕様へ刷新。
  - **目から放射状に広がる 3D 視界コーン描画（`js/props3d.mjs`）**：地面べったりの扇形から、敵の目（`+1.52m`）を頂点（apex）に前方へ放射状に広がる半透明楕円錐シェル（6リング×周囲20分割・目元→先端フェード・地面クランプ付き・毎フレームGCゼロ）へ刷新。`effectiveVisionLength` を共有し、暗闇やライトONによる視認距離の変化が3Dコーンの長さと角度にそのまま一致する。
- **検証結果**：[vision_and_stealth_light.test.mjs](file:///d:/スマホゲーム工房/zombie-rogue/tests/vision_and_stealth_light.test.mjs) を拡充し、既存 `stealth.test.mjs` / `day_night.test.mjs` を含め **全546テスト通過（pass 546 / fail 0）**。キャッシュ `v104` / `2.43.0` へ更新。

## 2026-12-06 — v2.42.1 視界コーンの地形追従化＆ステルス暗殺シーン専用演出ライト

- **やったこと**：
  - **視界コーンの起伏地形追従（`js/props3d.mjs`）**：外周の坂道や丘で水平の `CircleGeometry` が地面に潜って消えていた問題を修正。同心リング6×角度12分割の扇形 `BufferGeometry` をプール各要素ごとに事前確保（毎フレームGCゼロ）し、各頂点を `groundAt(wx, wz) + max(0, origin.y - groundAt(origin)) + 0.08` へ追従させ、`polygonOffset` で Z ファイティングも防止。
  - **ステルス暗殺シネマ中だけの演出ライト（`js/render_profile.mjs`, `js/index.js`）**：暗闇でステルス暗殺アングルが見えなくなる問題に対応。`this.lightOn`（HUD表示・敵の発見判定・プレイ上のライト扱い）は一切変えず、シネマカメラ稼働中（`sc.blend > 0`）のみ既存の `torchLight` / `torchFill` と夜間フォグを視覚演出専用で滑らかにブレンド点灯。
- **検証結果**：新規 `tests/vision_and_stealth_light.test.mjs` 8件を含め **全542テスト通過（pass 542 / fail 0）**。キャッシュ `v103` / `2.42.1` へ更新。

## 2026-12-06 — v2.42.0 並列4トラック大型アップデート（敵60fpsモーション磨き・女山賊9状態ポーズ・原生林3層木漏れ日＆光塵・他3バイオーム環境プロップ＆湿地霧）

- **やったこと**（HERMES CLI + OpenRouter `stealth/tinsel-alpha` による4並列ワークツリー実装を親オーケストレーターが検収・統合）：
  - **Track A — 敵モーション60fps磨き＆品質チェッカー（`tools/check_motion_quality.py`, `tools/build_enemy_motion_polish.py`, `assets/models/survivor.glb`, `tests/motion_quality.test.mjs`）**：
    - Blender不要の高速FK品質チェッカー（関節可動域・カプセル自己貫通・ループ連続性・足滑り・ジャーク）を新設。
    - 既存保護クリップ73本を1バイトも変更せず、`ZombieWalk`（24→60.3fps・足滑り 0.06→0.04 m/s・歩調同期の両腕スウェイ）、`ZombieAttack`（24→60.6fps・ジャーク 6682→5777・打撃時支持足ピン）、`HumanAttack`（24→60.8fps・前腕×胸部貫通 **0.124m→0.025m**・ジャーク 2857→2465）を60fps化。GLBサイズは 1.95MB → 1.98MB（76クリップ維持）。
  - **Track B — 女山賊9状態プロシージャルポーズ刷新（`js/girl_pose.mjs`, `tests/girl_pose.test.mjs`）**：
    - `IDLE` / `WALK` / `RUN` / `ATTACK` / `HURT` / `AIM` の6状態を非対称重心・呼吸・逆相胸腰ひねり・歩調連動バウンス・4相近接振り（溜め→振り下ろし→フォロースルー→戻し）・軸安定照準へ全面刷新。接地済み3状態（`DOWN` / `FALL` / `GETUP`）は完全不変。
  - **Track C — 東の原生林アンダーストーリー拡充＋3層木漏れ日＋光条＆森の光の粒（`js/forest_layout.mjs`, `js/forest_visuals.mjs`, `js/terrain_mesh.mjs`, `tests/forest_trees.test.mjs`）**：
    - 林床密度を拡充（シダ 300→440株・低木 210→300株・苔倒木 52→64本・ゴッドレイ 68→88本）。
    - 地形木漏れ日を3層（大樹冠まだら＋小葉フリッカー＋朝夕斜光伸長）へ強化（追加ドローコール0）、森の光の粒（`ForestMotes`・208粒・`THREE.Points` 1ドロー）を追加。
  - **Track D — 他3バイオーム環境プロップ＆湿地朝霧（`js/biome_props.mjs`, `js/scenery.mjs`, `tests/biome_props.test.mjs`）**：
    - 赤土の荒野（岩・錆ドラム缶・鉄骨・枯れ低木）、南の湿地帯（葦・苔岩・朝夕/夜連動の低い霧シェーダー）、西の旧国道・工業廃墟（コンクリート瓦礫・鉄骨・ガードレール残骸）へ約1,006個を決定論的配置。`map.boxes` 増0・最大4 `InstancedMesh` 以内で `scenery.mjs` へ統合。
- **検証結果**：全534テスト通過（`pass 534 / fail 0`）。キャッシュ `v102` / `gameVersion: '2.42.0'` へ更新。
- **残したこと／次**：iPhone 17 実機で4バイオーム全体の景観密度・湿地霧・原生林の光塵・敵60fpsモーション・女山賊モーションの体感をチェック。

## 2026-12-06 — v2.41.0 ステルス技名テロップ削除＆シネマティックカメラ

- **やったこと**：ステルス暗殺発動時・ヒット確定時の技名テロップ／バナー（`暗殺：…` / `STEALTH KILL`）を `js/index.js` から全て削除（報酬・XP・効果音・ヒットストップ・画面揺れは維持）。暗殺中だけランダムアングルで回り込むシネマカメラを追加（新規 `js/stealth_camera.mjs`、Three.js 非依存の純データ6プリセット／連続重複回避抽選／hitAt 寄り演出／終了後0.30秒の復帰ブレンド、壁手前・地形最低高度クランプ付き）。
- **検証結果**：新規 `tests/stealth_camera.test.mjs` 6件を含め **全509テスト通過**（既存503件は不変）。`index.js` の構文チェック通過。
- **残したこと／次**：実機で各アングルの見え方・壁際でのクランプ具合を確認し、距離や高さの微調整を行う。

## 2026-12-06 — v2.39.0 原生林＆木漏れ日フェーズ（ハイブリッドLOD樹木・4層ライティング・空間ハッシュ幹衝突）

- **やったこと**：
  - **GLB アセット刷新（`tools/build_forest_trees.py`, `assets/models/forest_trees.glb`）**：Poly Haven CC0 実写樹皮（`pine_bark` / `bark_willow` / `bark_brown_02`）＋実写枝葉（`fir_tree_01` / `island_tree_02` / `tree_small_02` から単葉・小枝を抽出合成した Branch Card）＋林床実物スキャン（`fern_02_b` / `dead_tree_trunk`）＋一体型バットレス根張り（`Z=-0.35m` まで延長・タコ足廃止）＋遠景クロスカード LOD 4種（各 4 tris）を Blender 4.5 でビルド。WebP 圧縮（品質 84）により **27.4MB → 3.56MB**（11,311 tris / 14 メッシュ）へ軽量化。
  - **高密度林分＆16m空間ハッシュ（`js/forest_layout.mjs`, `js/terrain.mjs`, `js/frontier_map.mjs`）**：東の原生林を中心に約 475 本の樹木＋林床シダ（最大300株）・濃緑低木（最大210株）・苔倒木（最大52本）・ゴッドレイアンカー（最大68本）を決定論的配置（道路・造成パッド・水系・急崖は除外）。`map.boxes` を 1 箱も増やさず（1,360 / 1,400 維持）16m 空間ハッシュで幹コリジョン・弾道遮蔽・ステルス視線切りを統合。あわせて遠景で草地が細い川筋を横切るのを防ぐため、`terrain.mjs` の川底掘り込み最小幅を 3.6m 基準へ微調整。
  - **4層ライティング＆ハイブリッド LOD（`js/forest_visuals.mjs`, `js/terrain_mesh.mjs`, `js/scenery.mjs`）**：近景3D（0〜68m）↔ 遠景インポスター（56〜620m）切替、葉の逆光透過（Subsurface Translucency）＋微風揺れ＋樹冠AO、幹・倒木の根元苔ブレンド、太陽軌道連動のボリューメトリック風ゴッドレイ（1 InstancedMesh）、地形シェーダーへの揺れる木漏れ日（Dappled Light、追加ドローコール 0）を実装。
- **検証結果**：新規 `tests/forest_trees.test.mjs` 4件を含め **全 502 テスト通過**（`pass 502 / fail 0`）。Blender プレビュー動画（`forest_trees_preview.mp4`・390フレーム）と検品静止画5枚で目視確認済み。
- **残したこと／次**：iPhone 17 実機での東原生林（`+X` 方向）の木漏れ日・ゴッドレイ強度・林床密度の体感チェックと微調整。
- **つまずいた点**：日本語 UI の Blender 4.5 では `nodes.get("Background")` / `"Principled BSDF"` が `None` になるため、`node.type` 検索へ修正。また `shrub_03` は赤花穂かつ Collapse デシメートで UV が崩れたため実写広葉 Branch Card 茂みへ置換。

## 2026-12-05 — v2.36.0 仲間を主人公仕様（所持品・装備・自己治療・拾って装備）に作り直し

報告「仲間を独自の仕様にはしない。武器防具アイテムは渡すことができ、独自のインベントリを持つ。回復も自律的に使用し、落ちている武器を拾ったら自動で装備してそれを使う。本当に主人公がオートで動くイメージ。インベントリや装備をこちらが編集できるインターフェースがある感じ」への対応。

- **仲間モデル**：専用フィールドを廃止し、主人公と同じ形にした（所持品ストック・武器袋・装備スロット＝近接／銃／防具4部位）。ステータス画面の「仲間」行をタップすると詳細シートが開き、装備の変更と所持品の「渡す／受け取る」ができる。渡せるのは薬・食料・鉄くず・布・部品・燃料。
- **武器ドロップ**：人間の武器は死亡時とKO消滅時に地面へ落ちる（`spawnWeaponDrop`、描画は `attachWeaponDrops`）。主人公が拾うと未所持なら解放、所持済みなら鉄くず+1に分解。仲間は今より強い武器を見つけると拾いに行って自動装備する。
- **自律行動**：体力低下・感染進行で自分の薬を使い（無ければ食料）、銃装備時は距離5〜9mを保って視線の通る敵だけを撃つ。スニーク時は3.2m離れて静止する。レベルアップで体力・攻撃力が伸びる（武器の自動段階強化は廃止し、装備はシートから変更する形に）。
- **被弾**：装備防具の防御値でダメージを軽減し、感染耐性で感染の進みを抑える。ゾンビは仲間を標的にできる（`allyFor` をラップ）。HP切れか感染100で死亡し、装備した近接武器だけを落としてロストする。
- **検証**：新規テスト4件（自己治療・武器拾いの自動装備・防具軽減・銃ダメージ）を含め全749件通過。実ゲームでKO→治療→仲間化（確率を固定して再現）→追随、武器ドロップの拾いと解放、仲間シートからの渡し、工房ボタンの二段階確認、コンソールエラー0件を確認。

## 2026-12-05 — v2.36.0 ノックアウトした人間の治療・仲間化＋工房ボタンの二段階確認

報告「ゾンビ以外の人間はノックアウトしてから15秒で消滅する。その間に治療してやると起き上がるがそのクランの友好度が上がる。超低確率で仲間になる」「仲間は自律的に行動する。体力がなくなったり感染度が上がれば死んでロストする。主人公と同じように成長し装備をする。主人公がスニークすれば一緒にスニークする」「ステータスウィンドウに仲間欄を増やす」への対応。

- **KO（combat.mjs のラッパー）**：人間への致命傷は、ステルス／爆発／炎／車両を除き即死させず、一度だけ蘇生させてKO状態（15秒）にする。KO中は倒れた姿勢を維持し、制限時間で消滅（ドロップなし）。追い打ちは専用HP（上限の30%）を削り、尽きたら通常の致命傷として処理する。
- **治療（field.mjs `treatHuman`）**：近くのKO人間に「治療」ボタンが出る。薬×1で起き上がり（HP35%）、クラン友好度+10。友好度50以上でそのクランは襲ってこない。治療ごとに3%で仲間化（最大3人）。
- **仲間（自律行動）**：同行・追随（スニーク時は距離を取って静止）、近くのゾンビを武器で殴る。撃破で経験値、レベルアップで体力＋15%・攻撃力＋12%、3レベルごとに武器が段階強化。ゾンビの攻撃を受けると感染が進み、感染100かHP切れで死亡してロストする。ステータス画面に仲間欄（Lv・HP・感染・武器・状態）とクラン友好度を追加。
- **工房ボタンの誤タップ対策**：ポーズ中の「工房」は危険色に分離し、1回目のタップで警告表示、2回目で確定。他の操作で解除される。
- **scope**：友好度と仲間はランの間だけ保持する（成長データの永続化とは別扱い）。仲間への装備交換UIは入れていない（レベルで武器が段階強化される形）。
- **検証**：新規 `human_ko.test.mjs` 12件を含め全745件通過。実ゲームでKO発動（15秒→倒伏維持）→治療（薬-1・HP回復）→仲間化（3%を固定して再現）→2m追随、工房ボタンの二段階確認、コンソールエラー0件を確認。

## 2026-12-05 — v2.35.4 バッグをカテゴリ階層の一画面遷移に変更

「下にスクロールさせる設計が良くない。一画面で見渡してタップで次のカテゴリ階層に行くデザインがいい」への対応。

- バッグ「アイテム」はスクロール型リストを廃止し、カテゴリ一覧（回復・状態／素材／投げ道具の大カード＋概要）→ タップで中身の階層へ、戻るボタンで一覧へ戻る一画面遷移に変更した。各画面はスクロールなしで収まる。
- カテゴリ状態は `bagCat` で保持し、バッグを開く／アイテムタブへ切り替えるときにリセットする。
- 検証：全733テスト通過。実ゲームで一覧画面と素材・回復の階層画面、戻る遷移を確認、コンソールエラー0件。

## 2026-12-05 — v2.35.3 バッグのアイテム欄を2列レイアウトに

「死んでるスペースが多い。横2列にしよう」への対応。バッグ「アイテム」の3カテゴリ行リストを、横幅に応じて2列へ折り返すグリッドに変更した（狭い画面では1列のまま）。全カテゴリが画面内に収まり、スクロール量も減った。

## 2026-12-05 — v2.35.2 バッグのアイテム欄をカテゴリ別リストに作り直し

報告「アイテム欄がわかりにくい。最初のアイコンの案は良かったけど結局説明見なきゃいけなくなってる」への対応（途中のタイル＋詳細窓案は撤回し、行リストへ寄せ直した）。

- バッグ「アイテム」を3階層の行リストに変更：回復・状態（使用ボタン付き）／素材（アイコン＋名前＋用途1行＋右端に所持数チップ）／投げ道具（定義の説明文＋所持数）。
- 素材には用途の1行（鉄くず＝「武器・建築・修理のコスト」等）を追加。所持0の行は減光して有無が一目で分かる形にした。
- 検証：全733テスト通過。実ゲームで3カテゴリの表示とスクロール到達を確認、コンソールエラー0件。

## 2026-12-05 — v2.35.1 路上プロップの遮蔽と警戒解除

スクリーンショット報告「自販機越しに殴ってくる／発見状態になると視界も防げない」への対処。

- **原因1（当たり判定なし）**：`planRoadProps` の廃車・自販機・ガードレール・標識は InstancedMesh 描画のみで、`map.boxes` にコライダーが登録されていなかった。移動（pCol/zCol）・射撃（sCol）・カメラ（camCol）・ナビ視線（`lineClear`）の全てを素通りしていた。
- **修正**：`road_props.mjs` に `roadPropColliders(items)` を追加（種類別の寸法。高さ0.45mのガードレールはナビ視線からは外し「移動は止まるが視線は抜ける」形）。`index.js` は `attachRoadProps` 直後に箱を登録し、pCol/zCol/sCol/camCol と窓ナビを再構築する。既にコライダーを持つ手置き品は `hero` フラグで除外。
- **原因2（警戒が解けない）**：`stealth.mjs` は「26m以上離れて見えない」場合にしか `unseenT` を数えなかったため、至近距離で物陰に隠れても一生追跡された。距離条件を外し、見えない時間が `loseDelay`（4.5秒）に達したら解除するよう変更。`loseDist` は廃止。
- **原因3（近接の視線無視）**：ゾンビの通常攻撃（および味方ロボ攻撃）が距離だけで発動し、突進技だけが持っていた `nav.lineClear` チェックを追加（`zombie-tps/js/game.js` 共有の変更）。
- **検証**：新規テスト2件（プロップコライダーの遮断／至近距離で隠れ切れば解除）を含め全733件通過。実ゲームではプロップ箱54件登録・自販機越しの視線遮断・自販機背後で1秒密着しても無被害を確認、コンソールエラー0件。

## 2026-12-05 — v2.35.0 ステルスフィニッシュ完全ペア同期5本構成

外部作成の `stealth_finish_pairs_pack.zip`（`tools/build_stealth_pairs.py` / `js/stealth_finish.mjs` / `js/index.js`）を作業ブランチへ無改変で配置し、GLB再ベイクと仕様適合だけをこちらで行った。

- **GLB**：`--baseline` に64クリップ版を指定して6クリップ追記。既存64クリップは JSON・BIN とも完全一致、計70クリップ・1,813,264 bytes（JSON 294,600 / BIN 1,518,636）。
- **頭のめり込み修正**：初回ベイクは二人の頭の骨が最小 0.026m まで接近し、頭蓋（半径約0.105m）が完全に食い込んでいた。`build_stealth_pairs.py` に `SPACE`（`a_back` / `a_side` / `a_head_yaw` / `a_head_pitch` ほか）を追加し、攻撃側を 0.18m 後方・0.10m 側方へ、頭を 0.45rad 外へ・0.30rad 下げる。足も同量移動。頭蓋中心の最小間隔 0.026m → 0.228m、保持中は 0.23〜0.30m。
- **テスト更新**：`tests/stealth_finish.test.mjs` を新5本＋フォールバック3本へ書き換え（`cueNow` の検証を追加）。`tests/survivor_gltf.test.mjs` はヘッドロックのペアを「GLBに残置・抽選対象外」として扱い、70クリップ予算・ペア技の頭部クリアランス（throat は斬撃のため対象外）を追加。
- **キャッシュ**：`sw-assets.js` を `v87` / `2.35.0`、`survivor.glb?v=87`、`stealth_finish.mjs?v=87` へ。
- **検証**：`node --test` 731/731。実ゲームの回帰は `scratch/main_regression.py` で5技＋女山賊＋近接2コンボ＋銃撃＋爆風を通し、コンソールエラー0件。

## 2.34.0 — 被弾リアクション3種と方向性ヒットエフェクト（外部提供コードを採用）
- 外部版 `build_weighted_melee.py` / `hit_reaction.mjs` / `actor_scene.mjs` / `melee.js` / `fx.js` を改変せず配置。`combat.mjs` は 5 行だけ、提供元の `precisionStyle` を `applyHitReaction` へ渡す配管に修正（旧 `precisionHeavy` 分岐は提供版の判定に置換）。
- `HurtHoriz`(0.42s) / `HurtDiag`(0.48s) / `HurtCrush`(0.62s) を 60fps で追加し、9本とも追記ベイク。既存55本とバイナリは不変、GLB は 64 クリップ。
- 実ゲームで3段すべて確認：各段の `hurtKind` が `HurtHoriz`→`HurtDiag`→`HurtCrush` に切り替わり、`down` は全段 0、`meleeHitFx` が3段とも発火。全728テスト通過。

## 2.33.0 — くぎバットと日本刀の近接コンボ（外部版ジェネレータで再ベイク）
- `build_weighted_melee.py` を外部提供版へ丸ごと差し替え（`sb.apply_pose` は使わず専用の `apply_precision_pose` で適用、`build_survivor.py` は HEAD のまま）。6本を `Melee_Precision_*` として再追記し、既存55本はバイト不変。
- 実測（GLB の60Hzキー）：手首軌跡 2.74〜3.07m、武器先端 3.84〜4.93m（旧 `Melee_Weighted_bat_0` は先端4.20m）。日本刀3段の左手掌と柄のずれは24キーすべてで 0.000m。
- 実ゲーム計測は前回同条件（発生6/7/8F・判定2F・停止8/9/10F・縦振り非転倒）で再確認。全728テスト通過。
- ローカル検証用 worktree のみ。60fpsのペア6本（各25キー）、水平→斜め→縦の3段。旧クリップと既存アセットはバイトを保存して追記方式で出力。
- 日本刀は `MeleeGrip` 柄尻の左手IK、くぎバットは片手。縦振りは生存敵を転倒させず強ひるみ。既存のジャンプ入力はコンボ中のみ回避キャンセルへ予約。

## 2026-12-05 — 2.32.1 鈍器コンボ9本のモーション刷新
- 外部モーションは同梱せず手付け。候補のLAFAN1は配布元が CC BY-NC-ND 4.0 と明記しているため、改変素材としての取り込みは見送った。提案から腰・胸・手の時間差、前足の接地、打点を越えてからの減速を選び、既存リグとコンボ時刻に合わせた。
- 木の棒・バット・ハンマーに各3本。従来のゲーム側ヒット時刻をクリップ50%へ合わせる経路は維持。新規9本を `survivor.glb` に追記し、更新前の46本およびバイナリ範囲は一致。完成版55本、1,503,228バイト。
- 全472テスト通過。PCブラウザで実入力経路から全3武器・全3段を確認し、バット初段を同一カメラ・同一位相で旧版と比較。支持区間の前足首の移動は2.3cm→0.15cm（停止状態、姿勢サンプル）。iPhoneでの見た目・入力感は未確認。

## 2026-12-05 — 2.32.0 投げっぱなしジャーマン／ジャーマン・ホールド
- 原作は1つのシーンで両クリップを同時再生していた。GLBのルート変換込みで測り、アニメ開始時の骨盤前後差は `german_v4` が0.44m、`backdrop_bridge` が0.55mだった。片方ずつの軌道の作り直しはやめ、同じ座標変換で2体を移植。投げっぱなしは原作の空中リリース、ホールドは原作ブリッジの着地後のつながりを残した。
- `tools/build_german_variants.py` は公開ベースへクリップ4本を追加。旧42クリップの定義と旧バイナリ全体が一致、完成版46クリップ・1,420,472バイト。フィニッシュ中は両アクターの原点と再生時刻を合わせ、同リグ近距離限定で抽選し、受け手を着地後の汎用ラグドールから外した。
- 検証：全471テスト成功。PCブラウザで両方を強制抽選して実ゲームの更新経路で発動。2つの向きで後方着地、空中でのリリース／着地後の腰保持、完了から死体消失までの座標継続、遠距離では既存技に戻ることを確認。横視点でホールド姿勢も確認。iPhone実機・公開サイトは未確認。

## 2026-12-04 — 2.31.x 暗殺ペア技（頭固め投げ）追加、腕決めは不採用
- 引用元 `chokeslam_v2c.glb` から投げ手＋受け手のペアクリップを `survivor.glb` へ**追記**方式で焼いた。ツールは `tools/survivor_tagmoves.py`（再ターゲティング）と `tools/build_tagmoves.py`（追記ビルド）。既存40クリップはバイト一致のまま、42クリップ・1.30MB。
- `stealth_finish.mjs` に `headlock` を登録（全近接武器、`hideWeapon: true`）。`survivor_gltf.test.mjs` を42クリップ構成へ更新。
- 検証：自動テスト469件通過。LANブラウザで `StealthKill_Headlock` を実再生し、骨盤間0.44〜0.52mで組み付き→受け手が持ち上がり→落下して制圧、までを骨格座標と映像で確認。
- `armbreaker_v2.glb` の「腕決め制圧」も試作したが、流れが読めず最終フレームで受け手が36m飛ぶ座標破綻が出たため**不採用**（クリップ・登録とも撤回）。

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
