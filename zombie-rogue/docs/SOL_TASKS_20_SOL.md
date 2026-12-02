# 第20弾 Sol 6.2（Codex 枠）担当指示書：敵の痛がり・被弾・ダウン・起き上がりモーションの脱コミカル＆リアル化

ユーザーから「敵のノックバックや痛がり方を自然にしたい。ゾンビストライクの時のコミカル感は無くす」というフィードバックを受けました。
**`zombie-rogue/tools/build_survivor.py`（`survivor.glb`）** と **`zombie-rogue/js/girl_pose.mjs`** の被弾・ダウン・痛がり・起き上がりモーションを、マンガ的・コミカルな大げさ演出を排した **リアルで重みのある生々しいアクション（The Last of Us / Dying Light 的なリアリティ）** へ全面刷新してください。

ノックバック物理・死亡演出・フラッシュ抑制は並行セッション（DeepSeek 4.1 Flash）が担当するため、**編集範囲を厳守**してください。

## 厳守ルール
- 編集してよいファイル（これ以外は編集禁止）：
  - `zombie-rogue/tools/build_survivor.py`
  - `zombie-rogue/assets/models/survivor.glb`
  - `zombie-rogue/tests/survivor_gltf.test.mjs`
  - `zombie-rogue/js/girl_pose.mjs`
  - `zombie-rogue/tests/girl_pose.test.mjs`
  - `zombie-rogue/docs/previews/sol20/` 配下の確認用レンダリング画像（`hit_reaction_sheet.png` 等）
- **絶対に触らないこと**：`zombie-rogue/js/combat.mjs`、`actor_scene.mjs`、`death_anim.mjs`、`survivor_visuals.mjs`、`hit_reaction.mjs`、`sw-assets.js`、`WORK_REPORT.md`、`CURRENT_WORK.md`、`zombie-tps/`、ルート共有ファイル。
- **`git add` / `git commit` は実行しないこと**。

## Blender 実行コマンド
```powershell
& 'C:/Program Files/Blender Foundation/Blender 4.5/blender.exe' -b --factory-startup --python 'zombie-rogue/tools/build_survivor.py' -- 'D:/FRACTAL_BLUE/scratch/adult_male_manny_20261017/out/AdultMale_MannyRig18_metres.blend'
```

---

## 脱コミカル＆リアル化の設計要件

### 1. `survivor.glb` の被弾・ダウン・痛がり・起き上がり5クリップ全面刷新（`build_survivor.py`）
※ 既存の歩行・走り・待機・近接コンボ等の刷新済みモーションはそのまま維持し、以下の5クリップを重点的に磨き上げること。
- **`HurtLight`（0.35s）**：
  - コミカルなバンザイ・大げさな後ろ反りを廃止。
  - 衝撃を受けた瞬間に **肩と頭が鋭く後ろ・横へ弾かれ（慣性の遅れ）、顎を引いて半歩後ろ足で踏ん張り、片腕を胸〜顔の前に反射的に上げてガードしつつすぐ構えに戻る** リアルな怯み。
- **`HurtHeavy`（0.55s）**：
  - 腹や胸に重い打撃を受けたリアルな苦痛反応。
  - **衝撃直後に体幹が「ウッ」と折れ曲がりながら後ろへ大きくよろめき（片足が後ろへずれて重心を支える）、片手で腹〜脇腹をかばい、もう片手でバランスを取りながら歯を食いしばって立ち直る** 重みのあるモーション。
- **`Knockdown`（0.75s）**：
  - コミカルな空中バウンドや大の字ジャンプを廃止。
  - **①衝撃で腰と膝からガクッと崩れる → ②後ろへ尻もちをつき、片手が反射的に地面をかばおうとする → ③背中と肩が重く地面にドサッと落ちて頭と腕が脱力気味に横たわる**（地面に叩きつけられる重力を感じる減速・沈み込み。余計な跳ね返りなし）。
- **`PainHold`（1.2s ループ）**：
  - コミカルな「頭を抱えて手足をジタバタ」を廃止！
  - **地面に仰向け〜やや半身で横たわり、片手で腹・胸の傷を押さえ、もう片手は地面についたまま、荒く浅い呼吸で胸が上下し、痛みに耐えて片膝をわずかに引きずる／力が入らない** 生々しくリアルな苦悶ループ（既存テストの接地条件 `minY in [-0.03, 0.16]`, `Pelvis.y <= 0.30`、ループ連続性を厳守）。
- **`Getup`（0.75s）**：
  - コミカルなバネのような飛び起きを廃止。
  - **①横向き・半身になって片肘と手のひらを地面に押し付ける → ②重い腰を持ち上げて片膝を立て、もう片方の手で膝・地面を押す → ③頭を低く保ったままよろよろと重心を前足へ移して立ち上がり、`Idle` へ滑らかに収束する** リアルな起き上がり。
- **ファイルサイズ・GLB 契約**：1.5MB 以内、単一512アトラス、28クリップ、既存テスト全件パスを維持。

### 2. 女山賊（`girl_pose.mjs`）の被弾・ダウン・痛がり・起き上がりリアル化
- `hurt_light` / `hurt_heavy`：既存の顔かばいガード幾何テスト（`girl_pose.test.mjs`）をすべて満たしつつ、体幹のしなり・肩のすくめ・重心の落とし方にリアルな重みを加える。
- `knockdown` / `pain` / `getup`：
  - `knockdown` を単調な線形補間から「膝折れ→尻もち→背中接地」の重みある多段階カーブへ。
  - `pain` のジタバタ感を抑え、苦しそうに呼吸しながらうずくまる／耐える自然な動きへ（既存テストの `UpperArm_L.y > 0.5 && UpperArm_R.y < -0.5` と接地条件 `hips <= 0.30`, `min in [-0.03, 0.12]` を満たすこと）。
  - `getup` も手をついて膝を立てる重い立ち上がりへ洗練。

---

## 検証＆目視検品（必須）
1. `node --test zombie-rogue/tests/survivor_gltf.test.mjs zombie-rogue/tests/girl_pose.test.mjs` を実行し、全件パスすること。
2. Blender で 5 クリップ（`HurtLight` 3位相, `HurtHeavy` 3位相, `Knockdown` 4位相, `PainHold` 2位相, `Getup` 4位相）を **各セルごとに必ず全ボーンの `rotation_quaternion` と `location` をリセットしてから** レンダリングした確認シート **`zombie-rogue/docs/previews/sol20/hit_reaction_sheet.png`**（3/4 ビューとサイドビュー）を出力すること。
3. 完了したら、改善ポイント・ファイルサイズ・テスト結果を簡潔に報告してください。
