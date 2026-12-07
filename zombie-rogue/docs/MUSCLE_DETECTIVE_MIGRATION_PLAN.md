# Muscle Detective 移行計画書（`zombie-rogue` v3.6.2 実戦検証基盤ベース）

> **用途**：次回の「筋肉探偵（`muscle-detective`）」セッションの冒頭にそのまま貼り付けて使う引き継ぎ・設計書。
> `zombie-rogue`（ポストアポカリプスウォーク）v3.6.2（commit `076343fe` / 全674テスト通過）で **iPhone 実機 60fps ＆ 安定動作まで検証し切った描画・リグ・プロレス技・カメラ基盤** をベースに、Muscle Detective へ安全・最短で移行するための計画。

---

## 1. ここまでの経過と到達点（何が実証済みか）

`zombie-rogue` 上で以下をすべて実装し、iPhone 実機テストで踏んだ問題（起動重さ・10秒クラッシュ・夜間白霧・関節破綻・投げ後浮き・草むら視界遮り・大柄体格ズレ）まで潰し切った。

| 領域 | 実証済みの到達点 | 参照元（`zombie-rogue/`） |
|---|---|---|
| **屋外ビジュアル基盤 (`world_v2`)** | リニア空間の水彩・ガッシュ陰影（日向＝温かな黄金〜黄緑／影＝澄んだ青紫＋細い黄金リム）、軽量 512px 常時シャドウ、自然な月夜＆星空、模様破綻のない道路アスファルト | `js/world_v2/palette.mjs`, `js/render_profile.mjs`, `js/surface_atlas.mjs` |
| **360° 3重パララックス遠景** | 起動時に `512×64 RGBA DataTexture` × 3（計384KB）へ事前ベイク＋頂点視差＋5行 `mediump` シェーダー。3ドローコールで負荷ほぼゼロ | `js/world_v2/horizon_parallax.mjs` |
| **高密度草原（自然エリア用）** | `256²` プロシージャル草・ススキ・野花（計3,850株・3ドローコール・1フレーム1層分散再構築・Alpha Test 厳守） | `js/world_v2/meadow_v2.mjs` |
| **室内夕陽ライティング** | 焼き込みライトマップ床＋西窓4連夕陽＋群青影＋窓側黄金フレネルリム＋光柱内埃（10ドローコール・影トグルゼロ）→ **探偵事務所の内装へそのまま応用可能** | `js/safehouse_sunset.mjs` |
| **キャラリグ＆動きの柔らかさ** | 19関節・96クリップ（2.89MB）。主要42クリップの 60fps 化・肘逆折れ＆前腕胸部貫通修正、36ms〜220ms 滑らかクロスフェード、旋回時の背骨・胸内傾＋頭部安定化（`turnLean`） | `tools/build_player_motion_polish.py`, `tools/check_motion_quality.py`, `js/survivor_visuals.mjs`, `js/actor_scene.mjs` |
| **プロレス技ペア同期＆余韻** | 投げ手・受け手完全同期（ジャーマン2種・チョークスラム・パワーボム2種・パイルドライバー全4種）、リリース後独立接地（主人公浮きゼロ）、**投げ終わり即解放（`playerFreeAt`）**、受け手自律悶絶＆12秒余韻（同時最大6体キャップ） | `tools/build_chokeslam.py`, `tools/build_powerbomb.py`, `tools/build_piledriver.py`, `js/stealth_finish.mjs`, `js/combat.mjs` |
| **痛がり・転がりテンプレ6種** | Muscle Detective 由来の `HeadHoldPain_*` 6種（うつ伏せ/仰向け頭抱え・バタバタ・横転がり・うつ伏せ/仰向け転がり）を GLB 統合し、ダウン悶絶＆撃破後余韻で自動抽選再生 | `tools/build_pain_templates.py`, `js/actor_scene.mjs` |
| **俯瞰シネマカメラ** | 全6アングルを草や障害物に遮られない俯瞰・高め（`height >= +1.05m`, `minHeight = 1.45m`）へ統一。`playerFree` 到達で即通常カメラへ復帰 | `js/stealth_camera.mjs` |
| **NPC 同士の喧嘩アクション** | 間合い取り（踏み込み／後退／横回り込み）・フルスイング攻撃再生（`skirmishSwingT`）・ノックバック・近距離ヒット火花＆打撃音 | `js/factions.mjs`, `js/index.js`, `js/actor_scene.mjs` |

---

## 2. iPhone 実機（iOS Safari WebGL）で踏んで解決済みの厳守ルール

Muscle Detective へ移植する際、以下の 7 点は**絶対に破らない**こと：

1. **`renderer.shadowMap.enabled` を実行中に切り替えない**：切替で全シェーダー再コンパイルが走り iOS Safari がフリーズする。起動時に 512px `PCFShadowMap`（±28m）を ON 固定する。
2. **全画面透過＋多段 `sin/atan/pow`＋`discard` シェーダーを書かない**：iPhone Retina で約10秒後に GPU Watchdog / Jetsam で落ちる。遠景や背景エフェクトは `DataTexture` / `CanvasTexture` に事前ベイクして数行の `mediump` テクスチャ参照にする。
3. **`alphaTest` の草・葉・シダに `castShadow = true` を付けない**：シャドウパスは不透明の建物・幹・キャラのみ。
4. **リニア空間フック（`#include <opaque_fragment>` / `#include <fog_fragment>`）へ sRGB 値を直接書かない**：ガンマ補正で白飛び・夜の白霧になる。夜霧はリニア `(0.004, 0.008, 0.020)` 程度を使う。
5. **共有 uniform を持つ ES モジュール（`render_profile.mjs` 等）の `?v=` を全ファイルで統一する**：バージョンが分裂すると別インスタンスになり、昼夜フォグ等が反映されなくなる。
6. **ペア投げ技の対象は等身大スケール（`scale <= 1.05`）に統一する**：巨大体格（`brute` 系 `1.4〜2.6x`）は組み手・回転軸・着地座標が破綻するため、巨大敵は封印または専用非組み技扱いとする。
7. **死体・悶絶の余韻は同時最大 6 体程度にキャップする**：乱戦時に `SkinnedMesh` が溜まりすぎるのを防ぐ。

---

## 3. Muscle Detective 移行ロードマップ（推奨 4 フェーズ）

### Phase 1：クリーン器（描画基盤＋街・事務所）の立ち上げ
- `zombie-rogue/js/world_v2/`（`palette.mjs`, `horizon_parallax.mjs`）と `render_profile.mjs`・`surface_atlas.mjs` を `muscle-detective/` へ独立コピーしてベース環境を構築（`zombie-rogue/` 本体は触らない）。
- `safehouse_sunset.mjs` の焼き込みライトマップ＆西窓夕陽の手法を**「探偵事務所」**へ適用し、街（ファイトサークル・路上）とのシームレスな出入りを作る。
- 街の背景（遠景のビル群・山並み）を `horizon_parallax.mjs` の 3 層 `DataTexture` で 3 ドローコール描画。

### Phase 2：プロレス技＆痛がりテンプレ統合（戦闘の核）
- `survivor.glb` で実証した Blender ベイクパイプライン（`build_powerbomb.py` / `build_piledriver.py` / `build_chokeslam.py` / `build_pain_templates.py`）を使い、`muscle-detective/assets/glbs/` の全技を統一リグへ統合：
  - **実装済み移植候補**：ジャーマン2種（投げっぱなし／ホールド）、チョークスラム、パワーボム2種（叩きつけ／投げっぱなし）、パイルドライバー全4種（うつ伏せ／仰向け転がり／うつ伏せ悶絶／仰向け悶絶）、痛がり・転がりテンプレ全6種。
  - **Muscle Detective 固有の追加技候補**（既存 GLB あり）：`armbreaker_v2.glb`、`backdrop_bridge.glb`、`schmidt_v8.glb`。
- すべての投げ技に **リリース後独立接地**・**`playerFreeAt`（投げ終わり即解放）**・**受け手の自律悶絶＆12秒余韻**・**俯瞰シネマカメラ** を標準装備する。
- `build_player_motion_polish.py` と `check_motion_quality.py` を流用し、基本移動・打撃・投げの関節破綻ゼロを自動テスト化する。

### Phase 3：探偵＆プロレス固有のゲームループ実装
- **技の意図的な出し分け**：`zombie-rogue` のランダム抽選から発展させ、Muscle Detective では方向入力・コマンド・状況（背後／正面／ダウン／壁際）や技セット選択で好きなプロレス技を繰り出せるようにする。
- **街の事件＆探索**：探偵事務所での依頼受注 → 街の聞き込み・証拠発見 → チンピラ／悪徳勢力との乱闘（`factions.mjs` の抗争アクション応用）→ 決め技フィニッシュ＆余韻。
- **女性キャラ・NPC 対応**：統一リグまたは `femaleFinishLocalTransform`（純粋スケール除算＋`pairOrigin` 固定）で破綻なく全技対応。

### Phase 4：自動テスト＆iPhone 実機検証
- `node --test muscle-detective/tests/*.test.mjs` に GLB 接地・関節品質・`playerFreeAt`・俯瞰カメラの回帰テストを整備。
- Playwright WebGL で起動時間・JSヒープ・ドローコール・コンソールエラー 0 件を確認し、iPhone 実機で 60fps ＆ 連続プレイ安定性を最終確認。

---

## 4. 開発体制・スキル・AIモデル・ツールチェーン（これまでの流れと最新知見）

筋肉探偵の作業が一時停止していた間に、`zombie-rogue` 側で以下の制作フロー・ツール活用が確立された。次セッションでは最初からこれを前提に進めると最も効率が良い。

### ① AIモデル・オーケストレーションの使い分け
- **親セッション（Antigravity）直実施**：設計判断、外科的修正、GLB統合、テスト修正、実機不具合の切り分けは親エージェントが直接行う（外部エージェントへ丸投げするよりトークン消費・手戻りが少ない）。
- **HERMES CLI 並列委譲（必要な大規模作業のみ）**：`C:\Users\Yoshiyuki\AppData\Local\hermes\bin\hermes.exe` が導入済み。`--provider commandcode` 経由で **Tinsel Alpha（無料枠あり）** や `deepseek/deepseek-v4-flash` 等をサブ作業・夜間バッチに使える。
- **画像・素材生成**：サブエージェント `image-generator` を使用（`safehouse_window_vista.webp` や `wc_grass_card.webp` のような手描き水彩ビスタ／スプライト生成で実績あり）。

### ② 活用できるスキル（`.agents/skills/`・グローバルスキル）
作業フェーズに応じて該当 `SKILL.md` を読んで進める：
- **Three.js 最適化・描画基礎**：`optimize-threejs-games`, `three-best-practices`, `threejs-performance`, `threejs-materials`, `threejs-lighting`, `threejs-shaders`, `threejs-animation`
- **街並み・建築・環境**：`postapoc-building-lighting`, `postapoc-sky-water`, `lowpoly-scenery`, `threejs-procedural-buildings-and-cities`, `threejs-sky-atmosphere-and-haze`
- **効果音・オーディオ**：`lumina-sfx`（Web Audio / Three.js 向けの打撃・投げ・環境音レシピ）

### ③ 動作確認済みのビルド＆自動検証ツールチェーン
- **Blender 4.5 CLI**（`C:\Program Files\Blender Foundation\Blender 4.5\blender.exe`）
  - ベースリグ：`D:\MuscleDetective\opencode_shape\data\AdultMale_MannyRig18_metres.blend`
  - 元モーション資産：`muscle-detective/assets/glbs/`（`german_v4`, `chokeslam_v2c`, `powerbomb_v2b`, `powerbomb_ragdoll`, `armbreaker_v2`, `backdrop_bridge`, `schmidt_v8`）および `D:\MuscleDetective\runs/`（`paired_motion_smooth/piledriver_*`, `piledriver_sol/final/*`, `piledriver_sol/parts/head_hold_pain*`）
  - `-b --factory-startup --python ...` で数秒〜十数秒で GLB へペア同期ベイク可能。
- **純 Python + numpy モーション修正＆品質監査**（Blender 不要）
  - `zombie-rogue/tools/build_player_motion_polish.py`（60fps 化・肘逆折れクランプ・前腕胸部貫通押し出し・2-bone IK）
  - `zombie-rogue/tools/check_motion_quality.py`（全クリップの `hypExt` / `pen` / `loopGap` / `skate` / `jerk` を自動監査）
- **Playwright WebGL + `ffmpeg.exe` 実機相当検品**
  - `playwright`（Python）＋ローカル `ThreadingTCPServer` で headless Chromium WebGL を起動し、コンソールエラー 0 件・JSヒープ推移・スクリーンショット比較を自動確認。動画化が必要なら `C:\Users\Yoshiyuki\AppData\Local\hermes\tools\ffmpeg-9.0.1-win32-x64\ffmpeg.exe` が使える。
- **Node 単体テスト**：`node --test <ゲーム>/tests/*.test.mjs` をコミット前に必ず全通過させる。

### ④ 画作りで確立した「クリーンリライト（逆転アプローチ）」
- 既存描画コードへ色定数だけツギハギすると旧設定・旧テストに引っ張られて崩れやすい。
- **コンセプトアート／動作確認済みHTMLシミュレーター（Golden Reference）** を唯一の正解として、`world_v2/` のように**「綺麗な器（描画基盤）を独立して立ち上げてから、既存のゲームロジック・キャラ・UIを載せ替える」**進め方が最も速く確実に理想の画に届く。

---

## 5. 次セッション開始時の最初の一手（おすすめ）

次の Muscle Detective セッションでは、この文書を貼ったうえで以下から入るのが最速です：
1. `muscle-detective/` の現状構成（既存の `index.js`・`assets/glbs/`・テスト）を確認。
2. **Phase 1（描画基盤の器）** と **Phase 2（プロレス技＋痛がりテンプレ統合）** のどちらを先に組むか決めて着手する。
