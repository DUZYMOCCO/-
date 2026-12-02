# 第13弾 作業報告（SOL_TASKS_13）

版：`v49` / **2.8.0**　テスト：**306/306 パス**

## 体制と実施分担
- **Hermes（Sol 6.2 high）**：タスク1（屋内ライティング検証・設計メモ）＋タスク3（女山賊の顔かばいポーズ＆横たわり接地補正）
- **並行実装（DeepSeek 予定分）**：タスク4（ダウン追い打ち＆土煙）＋タスク2（横たわり接地影＆survivor高さ検証）＋タスク5（屋内草除去）＋タスク6（至近距離の野草シール感軽減）

## 実装内容と検証値

### タスク1：廃墟ビルの屋内ライティング（追加ドロー +2）
- `js/interior_light.mjs`（新規）：`indoorFactor` / `ruinLampSources` / `bakeInteriorAttributes` を実装。入口直内側 0.452（≤0.5）、各棟最奥 1.000（≥0.9）、屋上 0、屋外 0、決定論。
- `js/environment_surfaces.mjs`：廃墟の箱 6 メッシュ・3,816 屋内頂点に `aIndoor` / `aBounce` をベイク（オフィス2F天井ベイク輝度 0.389、目標 0.16〜0.45）。光の筋 8 本・光だまり 40 箇所を 2 つの `InstancedMesh` で描画（追加ドロー +2）。
- `js/actor_scene.mjs`：屋内にいる人物の直接光倍率を `onBeforeRender` で平滑化適用（共有マテリアル複製なし）。

### タスク2：倒れた体の接地（影と高さ）
- `js/render_profile.mjs`：`computeContactShadowTransform()` を追加。`painState` / `deathAnim` の `lie`（0〜1）に応じて影を `0.95×2.05m`・`enemy.yaw` 向き・頭方向へ 0.45m オフセット、`instanceColor` で濃さを切り替え（追加ドロー 0）。
- `tests/survivor_gltf.test.mjs`：`PainHold` / `Knockdown` 終端の `Pelvis`（0.176〜0.195m ≤ 0.30m）と `Ankle` 接地高さをテストで保証。
- `js/actor_scene.mjs`：`groundLyingGirl()` を追加（`girl_bandit.glb` の Hips ローカル Z 軸を実測補正し、横たわり Hips ≈0.26m・最下点 ≈0.06m）。

### タスク3：女山賊の被弾ポーズ（`girl_pose.mjs`）
- `hurt_light` / `hurt_heavy` を顔をかばうポーズへ修正（手首—頭距離 ≈0.22m、肘の高さ・横張り出しを `girl_bandit.glb` 実骨格テストで検証）。

### タスク4：ダウン中の追い打ち＆ハメ防止（`hit_reaction.mjs`, `combat.mjs`）
- ダウン中のダウン級ヒットでの巻き戻しを禁止し、`pain` 中のみ `extendPain(+0.25s)`（1回のダウンで最大 +0.75s、`getup` 中は延長なし）。
- `knockdown` 後半（≥50%）〜`pain` 中のダメージ **×1.4**（`downedDamageMultiplier`）。
- 起き上がり完了後 **1.2s** のダウン無敵（`HurtHeavy` へ格下げ）。
- `knockdown` 80% 地点で既存 `fx.burst` による着地土煙を 1 回発火（追加ドロー 0）。

### タスク5・6：屋内の草除去＆野草のシール感改善（`scenery_flora.mjs`, `scenery.mjs`, `env_overgrown.mjs`）
- 廃墟4棟（+0.5m マージン）と家の予約矩形内から地上草花・ツタを完全除外（`tests/scenery_ruin_clear.test.mjs`）。
- `meadow()` の平たい苔マット半径を圧縮し、立体的な草束 `tuft` の密度を増やして至近距離のシール感を軽減（追加ドロー 0）。

## テスト結果
```
node --test zombie-rogue/tests/*.test.mjs
ℹ tests 306  ℹ pass 306  ℹ fail 0
```

## 残したこと
- ブラウザ実機での `docs/previews/sol13/*.png` / `sol11/*.png` 撮影と、最終シェーダの描画輝度・`renderer.info` の画面実測は次ステップ（ブラウザ確認）で実施。
