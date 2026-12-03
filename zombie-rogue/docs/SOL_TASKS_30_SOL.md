# Round 30 (Sol 6.2): ジャーマンスープレックス（投げ手＋受け手）GLB 移植タスク

## 目的
`muscle-detective/assets/glbs/german_v4.glb`（**読み取り専用・絶対に変更しない**）に入っている 2 人分のジャーマンスープレックスアニメーション
- `Backdrop_A_V4H`（投げ手：`Powerbomb_A`）
- `Backdrop_B_V4H`（受け手：`Powerbomb_B`）

を `zombie-rogue/tools/build_survivor.py` の 19 ジョイントリグへリターゲット＆ゲーム向けにキレよくリタイミングし、`zombie-rogue/assets/models/survivor.glb` に **2 クリップ追加**する。

1. `StealthKill_German`（投げ手：プレイヤー）
2. `StealthVictim_German`（受け手：敵）

## 厳守事項
- **編集範囲は `zombie-rogue/` のみ**。`muscle-detective/` は読み取り専用。
- 既存の 34 クリップ（`Idle`〜`StealthKill_Iai`）のポーズ・時間・データは一切変えない（計 **36 クリップ** にする）。
- 19 ジョイント構造（`Root`, `Pelvis`, `Spine`, `Chest`, `Head`, `ArmR/L`, `ElbowR/L`, `HandR/L`, `HipR/L`, `KneeR/L`, `AnkleR/L`, `MeleeGrip`, `GunGrip`）は一切変えない。
- 既存の `build_survivor.py` 実行コマンドで再現性 100% でビルドできること：
  `& 'C:/Program Files/Blender Foundation/Blender 4.5/blender.exe' -b --factory-startup --python 'zombie-rogue/tools/build_survivor.py' -- 'D:/FRACTAL_BLUE/scratch/adult_male_manny_20261017/out/AdultMale_MannyRig18_metres.blend'`
  （スクリプト内部で相対パス `HERE.parent.parent / 'muscle-detective' / 'assets' / 'glbs' / 'german_v4.glb'` から読み込む。ファイルが無い場合でも安全に分かるエラーを出す）

## モーション設計・リターゲット仕様
1. **元データの分析**：
   - `german_v4.glb` を Blender でインポート（または内部データ解析）して、`Backdrop_A_V4H`（投げ手）と `Backdrop_B_V4H`（受け手）の実際のタイムラインを確認する（`muscle-detective` では `impactFrame: 79`、`endTime: 3.6s` が使われている）。
   - 投げ手と受け手の初期向き・初期位置を確認し、`build_survivor.py` の座標系（キャラクター正面 = `+Y`、上 = `+Z`、原点 `(0,0,0)` に投げ手が立ち、受け手は投げ手の少し前 `+Y` 側に同じ `+Y` 向き＝背中を向けた状態で立つ）へ綺麗にアラインすること。
2. **ゲーム向けリタイミング（テンポ重視）**：
   - 元の 3.6s〜6.0s はステルスアクションの暗殺演出としては長すぎるため、以下の流れを **約 1.65s（40 フレーム @24fps、厳密な秒数は `frames / 24.0` で確定）** に凝縮する：
     - `0.00 - 0.22`：背後から一気に踏み込み、腰へクラッチ（ホールド）
     - `0.22 - 0.50`：爆発的に持ち上げ、後方へ反り上がる美しいアーチ（ブリッジ頂点）
     - `0.50 - 0.64`：後頭部〜肩から地面へ叩きつけるインパクト！（**`hitAt` ≒ 0.60〜0.64**）
     - `0.64 - 1.00`：投げ手はブリッジの余韻から素早く腰を落として立ち上がり `Idle` へ自然復帰。受け手は叩きつけられた衝撃でバウンドし、投げ手の背後側で仰向けダウン姿勢のまま停止。
   - **重要**：投げ手（`StealthKill_German`）と受け手（`StealthVictim_German`）は **完全に同じ長さ（同じフレーム数）・同じ原点・同じ向き** で再生したときに、両腕が受け手の腰をしっかりホールドし、空中アーチと叩きつけ位置が 100% 噛み合うように `Pelvis` の移動・回転をシンクロさせること！
   - 投げ手は終了フレーム（1.00）で原点 `(0, 0, 0)` 付近の自然な立ち姿勢（`Idle` ハンドオフ）に戻り、受け手は投げ手の背後（`-Y` 側）の地面に接地したダウン姿勢で終わるようにする（地面へのめり込み・宙浮きなし）。
3. **ボーンリターゲット**：
   - `german_v4.glb` の UE Manny ボーン（`pelvis`, `spine_01..03`, `neck_01`, `Head`, `upperarm_l/r`, `lowerarm_l/r`, `hand_l/r`, `thigh_l/r`, `calf_l/r`, `foot_l/r`）のワールド空間ポーズを、各フレームで `build_survivor.py` の 19 ジョイント（`Pelvis`, `Spine`, `Chest`, `Head`, `ArmR/L`, `ElbowR/L`, `HandR/L`, `HipR/L`, `KneeR/L`, `AnkleR/L`）へ数学的に正しくリターゲットする。
   - `build_survivor.py` の既存のリグ構築・エクスポート方式（Quaternion / Euler / Pelvis translation 等）に完全に沿わせ、捻れやジンバルロックが起きないようにする。

## 検証・成果物
1. `zombie-rogue/assets/models/survivor.glb` を再ビルド（36 クリップ、サイズ予算内であることを確認。もしサイズ上限テストの閾値調整が必要なら実サイズを確認して妥当な範囲で更新）。
2. **2 人同時レンダリング確認シート**：
   `zombie-rogue/docs/previews/sol30/german_suplex_sheet.png` を Blender でレンダリングする。
   - 同じ原点・向きに「投げ手（`StealthKill_German`）」と「受け手（`StealthVictim_German`、見分けやすいよう少し色味を変えるか別マテリアル）」を同時配置し、
   - 5 フェーズ（クラッチ / リフト / アーチ頂点 / インパクト / フィニッシュ）× 2 視点（真横・斜め 45 度）の計 10 コマを 1 枚に並べて視覚確認できるシートを作成する。
   - レンダリング画像を自身でも目視確認し、腕のホールド・ブリッジの反り・受け手の空中回転・接地に破綻がないことを検証する。
3. `zombie-rogue/tests/survivor_gltf.test.mjs` を更新：
   - クリップ数 36 の検証
   - `StealthKill_German` と `StealthVictim_German` が存在し、同じ長さ・大きな垂直リフト（受け手の頭・腰が高く持ち上がり後方へ移動する）・接地・投げ手の Idle ハンドオフを持つことを検証するテストを追加。
   - `node --test zombie-rogue/tests/survivor_gltf.test.mjs` を全件 pass させる。
4. 最終レポートに以下を明記すること（次の DeepSeek 4.1 統合でそのまま使う）：
   - `StealthKill_German` / `StealthVictim_German` の正確な `duration`（秒）と `hitAt`（0..1 のインパクト比率）
   - 終了時の受け手の最終オフセット（投げ手から見てローカル後方何メートルか、`backOffset` の数値）
   - `survivor.glb` のファイルサイズとテスト結果
