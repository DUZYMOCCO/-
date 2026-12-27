# 50Fエレベーター — 作業報告（WORK_REPORT）

## 2026-12-27 — v1.2.0 怪異16種へ拡充・出方6種追加・1階ずつモード実装
- **やったこと**:
  - **新規実写ホラー怪異6体（`image-generator` ＋ クロマキー透過384×512 WebP化）**:
    - `monster-crawler.webp`（天井這い・26KB） / `monster-long-hair.webp`（濡れ女・14KB） / `monster-peeker.webp`（隙間覗き・19KB） / `monster-doll.webp`（市松人形・20KB） / `monster-shadow-tall.webp`（八尺影・15KB） / `monster-nurse.webp`（包帯の女・16KB）
    - 合計 110KB 増で全23 WebP 約397KB。緑フチ・ハローなしを確認。
  - **異変16種化＆出方バリエーション6種＋無人階（`engine.js` / `renderer.js` / `sfx.js`）**:
    - `ANOMALY_CATALOG` を **10 → 16種**（擬態8＋純怪物8）へ拡張。
    - 新規出方6種（フェアネス猶予を全シード検証）: `ceiling_crawl`（天井這い＋カサカサ足音SE）、`side_peek`（左右ドア枠から内側へ覗き込み・左枠時は自動左右反転）、`blink_teleport`（無動＋ノイズ閃光で `0.94→0.68→0.42→0` 瞬転＋`playBlinkStatic`）、`already_close`（開いた瞬間に至近距離 `z=0.46`）、`sprint_burst`（途中から急加速ダッシュ）、`fake_empty`（最初無人→遅れて出現）。
    - `1階ずつ` モード限定の静寂休憩階 `empty_floor`（`1.15s` 自動閉）を追加。
    - 既存不変条件（`lane ∈ [-1, 1]`・中立吹き出し・赤い警告色なし）を完全維持。
  - **1階ずつモード（`all_floors`）実装（`engine.js` / `index.js` / `elevator.css`）**:
    - `DIFFICULTIES` に `all_floors`（`49F → 48F → … → 2F → 1F` の48階連続停車、`travelTime: 0.56s`）を追加。
    - タイトル画面のモード選択を `ふつう` / `むずかしい` / `1階ずつ` の3ボタンへ変更し、`stats.all_floors` と `遭遇した異変 X / 16種` を永続保存。
  - `sw-assets.js` を `version: 'v4'` / `gameVersion: '1.2.0'` に更新し新6 WebPを追加。
  - `tests/engine.test.mjs`: 16異変・全6出方・`all_floors` 48階連続走破・`sw-assets.js` 実在確認テストを追加（全12件）。
- **なぜ**:
  - ユーザーからの「お化けのバリエーションと出方のバリエーションを増やして」「階層が3階ずつ下がるけど1ずつ版も入れて」の要望に応え、緊張感とリプレイ性を大幅に高めるため。
- **検証結果**:
  - `node --test elevator-50f/tests/*.test.mjs`: **12/12 通過**（118.6ms。初回に `side_peek` の `lane = 1.18` が `[-1, 1]` テストで検知され、`0.98`＋描画スケール補正で解消）。
  - `node --check`: `engine.js` / `renderer.js` / `sfx.js` / `index.js` / `sw-assets.js` すべてエラーなし（`CHECK_EXIT=0`）。
  - ヘッドレス Chrome CDP（`390×844` 縦画面）でタイトル3ボタン＋`X / 16種` および `crawler` / `peeker`（左右両方）/ `doll` / `shadow_tall` / `nurse` / `long_hair` を目視確認: `ERRS: []`。初回に左枠 `peeker` の顔が開口部外へ切れたため、`laneX` 係数調整と左枠時 `ctx.scale(-1, 1)` 反転で両側とも内側を覗く構図へ修正・再確認済み。
- **残したこと**:
  - iPhone Safari 実機での `1階ずつ` テンポ・新SE（`playBlinkStatic` / カサカサ音）の音量バランス確認。
- **つまずいた点**:
  - `side_peek` の `lane` を `1.18` に置いたため既存の `lane ∈ [-1, 1]` テストに落ちた → `engine` 側を `±0.98` に収め、`renderer` 側で覗き込み位置を計算するよう分離。
  - `peeker` 原画が左傾斜だったため、左ドア枠出現時に頭が開口部クリップ外に切れた → 左枠時は水平反転＋内側傾きにして解消。

## 2026-12-24 — v1.1.1 歩行軸ずらし＋赤い吹き出しサイン廃止
- **やったこと**:
  - `elevator-50f/js/engine.js` に各エンティティの横位置 `lane`（`[-1, 1]`）を追加。単独時は中央付近でわずかにゆらぎ（`-0.35〜0.35`）、複数人シナリオ（`pair_humans` / `chased_human` / `human_then_mimic`）では左右反対側に分離配置（`|lane0 - lane1| >= 0.96`）。
  - `elevator-50f/js/renderer.js` で `lane` を遠近スケールに連動させて横オフセットし、扉直前（`z → 0`）で自然に中央へ寄るよう調整。
  - 赤い警告吹き出し・揺れ・セリフ切替・変身時の赤フラッシュを廃止し、全員を同じ落ち着いた中立吹き出し＋通常のセリフに統一。擬態変身時は蛍光灯が一瞬瞬く暗転＋横グリッチにして、あくまで見た目で見極めるホラー体験へ改善。
  - `elevator-50f/sw-assets.js` を `v3` / `1.1.1` に更新し、`index.js` の内部 `?v=` を `?v=3` に更新。
  - `elevator-50f/tests/engine.test.mjs` にレーン分離テスト・中立セリフテストを追加。
- **なぜ**:
  - ユーザーからの「複数にいる時に歩いて来る軸が一緒なのでずらした方が自然」「セリフの赤い吹き出しはわかりやすいサインだからやめた方がいい」というフィードバックに応えるため。
- **検証結果**:
  - `node --test elevator-50f/tests/*.test.mjs`: 10/10 通過（約87ms。レーン分離・中立セリフ・両難易度×40シードのフェアネス不変条件含む）。
  - `node --check`: `engine.js` / `renderer.js` / `index.js` / `sw-assets.js` すべてエラーなし。
- **残したこと**:
  - なし（iPhone 実機で距離感・見極め難易度を再確認）。
- **つまずいた点**:
  - なし。

## 2026-12-23 — v1.1.0 実写ホラー品質刷新＋異変10種化
- **やったこと**:
  - 実写ホラー風アセット17点（WebP 計 287.2 KB）を `elevator-50f/assets/` に追加：廊下背景3種（通常・非常赤・廃墟）、人間4種（会社員・OL・警備員・学生）、異変10種（AI編集2種＋実写写真ベースの精密ホラー変形8種）。
  - `elevator-50f/js/engine.js` を更新：`HUMAN_TYPES`（4種）、`ANOMALY_CATALOG`（10種）、`hallwayTheme`、`blackout_approach`（停電アプローチ）、`encounteredAnomalies` 追跡、ゲームオーバー理由への異変名表示。
  - `elevator-50f/js/renderer.js` を全面刷新：実写開口部クリッピング、ヘアライン金属扉、距離による暗がりからの出現減衰、擬態変身の横スライスグリッチ＋RGB残像、怪物締め出し後の扉スマッジ／爪痕、ジャンプスケア突進、フィルムグレイン＆走査線。
  - `elevator-50f/js/sfx.js` に停電音 `playBlackout()` を追加。
  - `elevator-50f/js/index.js`・`elevator.css` を更新：17 WebP の並列プリロード、ジャンプスケア後のモーダル遅延表示（`620ms`）、`遭遇した異変 X / 10種` 保存・表示。
  - `elevator-50f/sw-assets.js` を `v2` / `1.1.0` に更新し、17 WebP を登録。
  - `elevator-50f/tests/engine.test.mjs` を更新（4人間・10異変・3背景・停電・フェアネス不変条件を両難易度×40シード検証）。
- **なぜ**:
  - ユーザーから「絵のクオリティを上げないと怖くない。本家近いクオリティとそれを超えるバリエーションが欲しい」とのフィードバックを受けたため。
- **検証結果**:
  - `node --test elevator-50f/tests/*.test.mjs`: 8/8 通過（約88ms。両難易度×40シードで4人間・10異変・3背景・停電・フェアネス不変条件を全件検証）。
  - `node --check`: `elevator-50f/js/*.js` / `sw-assets.js` すべてエラーなし。
  - `elevator_contact_sheet.png` 目視確認: クロマキーの緑フリンジ0、顔位置・恐怖度・3背景とも良好（全17ファイル計 287.2 KB）。
- **残したこと**:
  - 必要なら今後、画像生成クォータ回復後に医師・老婦人の2ペアと完全別造形の蜘蛛型モンスターを追加可能。
- **つまずいた点**:
  - 画像生成ツールの大量並列実行で HTTP 429 クォータ制限に到達したため、生成済みの高品質実写9枚（背景3・人間4・AI擬態2）をベースに、Pillow + NumPy での精密な写真変形（渦巻き顔・裂け口・のっぺら・複眼・肩乗り双頭・長身歪み・赤い追跡者・逆さ首）を組み合わせて10種を完成させ、コンタクトシートで全件の切り抜き・恐怖度を検証した。

## 2026-12-23 — v1.0.0 新規作成
- **やったこと**:
  - `elevator-50f/js/engine.js`（純粋シミュレーション・フェアネス保証付きシナリオ生成・ランク評価）を新規作成。
  - `elevator-50f/js/renderer.js`（暗い廊下遠近法・蛍光灯チラつき・人間/化け物/擬態・金属扉・衝撃演出の一人称 Canvas2D レンダラー）を新規作成。
  - `elevator-50f/js/sfx.js`（Web Audio プロシージャル効果音・共通ミュート連動）を新規作成。
  - `elevator-50f/css/elevator.css`・`elevator-50f/js/index.js`（`100dvh` ステンレス質感・LED階数表示・ゼロ遅延 `pointerdown` 大型「閉」ボタン・モーダル・記録保存）を新規作成。
  - `elevator-50f/sw-assets.js` を作成し、`common/js/games-registry.js` / `sw.js` / `common/js/app.js` / `index.html` に登録（`SHELL_VERSION`: `v238` → `v239`）。
  - `elevator-50f/tests/engine.test.mjs` とドキュメントを作成。
- **なぜ**:
  - ユーザーの「人間だけ乗せて化け物は乗せないエレベーターゲームをスマホで遊びたい」という要望に応え、1ボタン・短時間・高緊張のシンプル作を追加するため。
- **検証結果**:
  - `node --test elevator-50f/tests/*.test.mjs`: 8/8 通過（約91ms。normal/hard 各32シードでフェアネス不変条件・全パターン・クリア／ゲームオーバー・ランク評価を検証）。
  - `node --check`: `elevator-50f/js/*.js`, `sw-assets.js`, `common/js/app.js`, `common/js/games-registry.js`, `sw.js` すべてエラーなし。
- **残したこと**:
  - iPhone 実機プレイでの恐怖演出・反応速度の感想をもとに調整。
- **つまずいた点**:
  - なし。
