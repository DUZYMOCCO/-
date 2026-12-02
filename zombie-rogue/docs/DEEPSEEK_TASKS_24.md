# 第24弾 DeepSeek 4.1 Flash（CommandCode 枠）担当指示書：装備の隠密性ステータス＆防御力とのトレードオフ強化

ユーザーから「装備のステータスに隠密性を加える。防御力の高い装備ほど隠密性が低いトレードオフの関係」という要望を受けました。

現在 `armor.mjs` に内部値 `stealthMul` があるものの、重装のペナルティが甘く（`exo_armor` でも +12% 程度）、UI でも「隠密プラスの装備しか表示されない」ためトレードオフが全く見えていません。これを **明確な防御力 ↔ 隠密性トレードオフ** に強化し、UI でも全装備・合計ステータスに分かりやすく可視化してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/armor.mjs`
  - `zombie-rogue/js/index.js`
  - `zombie-rogue/css/game.css`
  - `zombie-rogue/tests/armor.test.mjs`
- **絶対に触らないこと**：`zombie-rogue/sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。
- **ブラウザ起動は不要**：`node --test zombie-rogue/tests/*.test.mjs` で全件パスを確認して即報告すること。

---

## 仕様

### 1. `zombie-rogue/js/armor.mjs`
- 全15防具の `stealthMul`（敵の視認距離倍率：低いほど隠密性が高く見つかりにくい、高いほど隠密性が低く見つかりやすい）を、**防御力が高い装備ほど明確に隠密性が下がるトレードオフ** へ再調整する：
  - **頭（head）**：
    - `cloth_hood`（防1）：`stealthMul: 0.85`（隠密 +15%）
    - `scrap_helm`（防5）：`stealthMul: 1.08`（隠密 -8%）
    - `gasmask_helm`（防6）：`stealthMul: 1.12`（隠密 -12%）
    - `knight_helm`（防14）：`stealthMul: 1.24`（隠密 -24%）
  - **胴（body）**：
    - `leather_vest`（防3）：`stealthMul: 0.94`（隠密 +6%）
    - `scrap_plate`（防9）：`stealthMul: 1.14`（隠密 -14%）
    - `chainmail`（防12）：`stealthMul: 1.22`（隠密 -22%）
    - `kevlar_vest`（防20）：`stealthMul: 1.28`（隠密 -28%）
    - `exo_armor`（防34）：`stealthMul: 1.48`（隠密 -48%）
  - **マント（cloak）**：
    - `rag_cloak`（防1）：`stealthMul: 0.80`（隠密 +20%）
    - `shadow_cloak`（防3）：`stealthMul: 0.62`（隠密 +38%、隠密特化）
    - `warlord_cape`（防7）：`stealthMul: 1.18`（隠密 -18%）
  - **脚（legs）**：
    - `cloth_wraps`（防1）：`stealthMul: 0.90`（隠密 +10%）
    - `iron_greaves`（防7）：`stealthMul: 1.15`（隠密 -15%）
    - `tac_boots`（防11）：`stealthMul: 1.22`（隠密 -22%）
- `LIMITS` に `stealthMax: 2.2` を追加し、`armorTotals(state)` で `stealthMul` を `[0.55, 2.2]` にクランプする。
- 分かりやすい表示用ヘルパーをエクスポート：
  - **`stealthRatingOf(stealthMul)`**：`Math.round((1 - stealthMul) * 100)`（例：`0.85 → +15`、`1.48 → -48`、`1.0 → 0`）。
  - **`formatStealthRating(stealthMul)`**：`+15%` / `-48%` / `±0%` の文字列を返す。
- `armorTotals(state)` の返り値に `stealthRating: stealthRatingOf(clampedStealthMul)` を追加する（例：未装備なら `stealthMul: 1, stealthRating: 0`）。

### 2. UI 表示（`zombie-rogue/js/index.js`, `zombie-rogue/css/game.css`）
- `armor.mjs` の import に `formatStealthRating` を追加（`?v=` も上げる）。
- **クラフト → `防具` タブ ＆ バッグ → `装備` タブ**：
  - すべての防具カードの説明欄に **必ず隠密性を表示** する（例：`胴 ｜ 防+34 HP+60 隠密 -48%`、`頭 ｜ 防+1 隠密 +15%`）。
  - プラス（隠密UP）は緑系クラス `.zr-st-good`、マイナス（隠密低下・重装ペナルティ）は赤橙系クラス `.zr-st-bad` で色分けして一目でトレードオフが分かるようにする。
  - 防具タブ・装備タブ上部の合計サマリーチップ（`.zr-inv`）にも、`防+XX` / `HP+XX` に並べて **`隠密 ${formatStealthRating(at.stealthMul)}`** チップを表示する。
- **バッグ → `ステータス` タブ**：
  - 見出しに装備＋成長込みの総合視認倍率／隠密性も併記する。

### 3. テスト（`zombie-rogue/tests/armor.test.mjs`）
- 既存テストを新数値＆`stealthRating` に整合させつつ、以下の新規テストを追加：
  - **防御力 ↔ 隠密性トレードオフ検証**：`head` / `body` / `legs` の各スロット内で、防御力が高い防具ほど `stealthMul` が厳密に高く（`stealthRating` が低く）なっていること。また重装フル装備（`knight_helm + exo_armor + warlord_cape + tac_boots`）が軽装隠密装備（`cloth_hood + leather_vest + shadow_cloak + cloth_wraps`）より遥かに高防御かつ遥かに低隠密であること。
  - `stealthMul` が下限 `0.55` 〜 上限 `2.2` にクランプされ、`formatStealthRating` が `+15%` / `-48%` / `±0%` を返すこと。
- `node --test zombie-rogue/tests/*.test.mjs` が **全件パス** することを確認して簡潔に報告してください。
