# 第13弾 DeepSeek 担当指示書：ダウン追い打ち・横たわり接地影・屋内草除去

あなたは第13弾（`zombie-rogue/docs/SOL_TASKS_13.md`）のうち、**実働タスク（タスク4・タスク2-1・タスク5）** を担当します。
タスク1・3は別エージェントが並行実装中なので、**ファイル衝突を防ぐため編集範囲を厳守**してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/js/hit_reaction.mjs`
  - `zombie-rogue/js/combat.mjs`
  - `zombie-rogue/tests/hit_reaction.test.mjs`
  - `zombie-rogue/js/render_profile.mjs`
  - `zombie-rogue/tests/contact_shadow.test.mjs`（新規）
  - `zombie-rogue/js/scenery.mjs`
  - `zombie-rogue/js/scenery_flora.mjs`
  - `zombie-rogue/js/env_overgrown.mjs`
  - `zombie-rogue/tests/scenery_ruin_clear.test.mjs`（新規）
- **絶対に触らないこと**：`zombie-tps/`、`D:\MuscleDetective`、ルート共有ファイル、`ruin_buildings.mjs`（読み取り・import はOK）、`environment_surfaces.mjs`、`actor_scene.mjs`、`girl_pose.mjs`、`index.js`、`sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`。
- **`git commit` / `git add` は実行しないこと**（統合後に親エージェントがまとめて実施します）。
- 実装完了後、`node --test zombie-rogue/tests/*.test.mjs` を実行して全件パスを確認し、変更ファイル一覧とテスト結果を簡潔に報告してください。

---

## タスク4：ダウン中の追い打ちを正しく・気持ちよく（`hit_reaction.mjs`, `combat.mjs`）

1. **ダウンの巻き戻し禁止**：
   - すでに `painState` がある敵にダウン級ヒットが入っても `startPainState` で作り直さない。
   - 代わりに `extendPain(state, 0.25)` を追加し、`pain` フェーズの残り時間を +0.25s 延長する。
   - 1回のダウンでの延長合計は **最大 0.75s** で頭打ち。
   - `getup` 中のヒットは延長せず `getup` を継続。
2. **追い打ち倍率**：
   - `knockdown` 後半（進行率 ≥ 0.5）〜`pain` 中の敵に当てた近接・射撃ダメージは **×1.4**（ヘルパ関数 `downedDamageMultiplier(entity)` 等を `hit_reaction.mjs` に定義して `combat.mjs` で適用）。
   - 追い打ちヒット時は既存のヒットストップ機構があれば 0.05s 加算（なければ無理に新規システムを増やさずコメント記載）。
3. **起き上がり後の保護（ハメ防止）**：
   - `getup` 完了から **1.2s** はダウンしない（ダウン級ヒットは `heavy`（`HurtHeavy`）に格下げ）。`entity.knockdownImmuneUntil` やタイマーで管理。
4. **倒れた瞬間の土煙**：
   - `knockdown` の着地（進行率 0.8 付近）で、既存のパーティクル／エフェクト系を使って足元に小さな土埃を1回出す（追加ドロー 0）。
5. **単体テスト（`tests/hit_reaction.test.mjs` に追加）**：
   - `pain` 中にダウン級ヒット → フェーズは `pain` のまま、残り時間 +0.25s、`knockdown` に戻らない。
   - 延長は合計 0.75s で頭打ち。
   - `getup` 完了 1.2s 以内のダウン級ヒット → `heavy` に格下げ。
   - 追い打ち倍率が `knockdown` 後半〜`pain` 中のみ 1.4、通常時 1.0。

---

## タスク2-1：横たわり用の接地影（`render_profile.mjs`）

- `buildContactShadows` を改修し、敵が `painState`（`knockdown`/`pain`/`getup`）中、または `deathAnim` で倒れている間は「横たわり度」`lie`（0〜1）を算出して影を変形・回転する（**追加ドロー 0**）：
  - 立ち：幅 0.93 × 長さ 1.38m、不透明度 0.55、従来向き `.54`。
  - 横たわり（`lie=1`）：幅 **0.95m × 長さ 2.05m**、不透明度 **0.70**、向きは **`enemy.yaw`**（または `enemy.ry ?? enemy.yaw ?? .54`）、中心を頭方向へ **0.45m** ずらす。
  - `knockdown` は進行率で 0→1、`pain` は 1、`getup` は 1→0。
  - `InstancedMesh` の `instanceColor` 等を利用して、追加ドローなしで不透明度（または濃さ）を切り替えられるようにする。
- 純粋計算ヘルパ（例：`computeContactShadowTransform(enemy)`）を `render_profile.mjs` から export し、`tests/contact_shadow.test.mjs` で立ち・`knockdown`・`pain`・`getup` 時の寸法・向き・オフセットを単体テストする。

---

## タスク5：屋内の草の除去（`scenery.mjs`, `scenery_flora.mjs`, `env_overgrown.mjs`）

- 廃墟4棟（`ruin_buildings.mjs` の `RUIN_SITES` と各棟の幅・奥行）の外壁内側（**+0.5m マージン**）および家4種の床内を「予約矩形（植生禁止ゾーン）」として定義する。
- `scenery.mjs` / `scenery_flora.mjs` / `env_overgrown.mjs` のインスタンス草・花・野草・ツル植物の配置時に予約矩形内をスキップするようにする。
- `tests/scenery_ruin_clear.test.mjs` を新規作成し、決定論シードで生成した全草花インスタンスの配置点が予約矩形の外にあることを検証する。
