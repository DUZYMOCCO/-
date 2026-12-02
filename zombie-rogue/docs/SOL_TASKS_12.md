# 作業指示書 第12弾（DeepSeek / Sol 共通）：被弾・痛がり・頭抱え・ダウン・起き上がりモーションの実装

> **最上位ゴール**：
> `D:\MuscleDetective` にある豊富な痛がり・被弾・ノックダウン・起き上がりモーション資産を活用し、**殴った／撃った瞬間の「のけぞり・痛がり・吹き飛びダウン・頭を抱えて苦しむ・起き上がり」の手応え** を、主人公・男性人間敵・ゾンビ・女山賊の全員へ実装する。

---

## 0. 利用するモーション素材（読み取り専用・`D:\MuscleDetective`）

以下の実在ファイルを Blender 4.5 で参照・リターゲット／サンプリングして使用する（元ファイルは編集禁止）：

1. **強被弾のけぞり（ヒットリアクション）**
   - `D:\MuscleDetective\opencode_npc_female\data\motion\Manny_MM_HitReact_Front_Hvy_01.fbx`
   - `D:\MuscleDetective\opencode_kids_girl\data\anim\girl_anim.blend` 内 `GIRL_hurt`
2. **頭を抱えて痛がる・苦しむモーション**
   - `D:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain\HeadHoldPain_Supine.glb`（仰向け）
   - `D:\MuscleDetective\runs\piledriver_sol\parts\head_hold_pain\HeadHoldPain_Prone.glb`（うつ伏せ）
3. **ノックダウン／ダウン死亡**
   - `D:\MuscleDetective\opencode_npc_female\data\motion\Manny_MM_Death_Front_01.fbx`
   - `D:\MuscleDetective\opencode_npc_female\data\motion\Free_kd_B_quat_Death01.fbx`
   - `D:\MuscleDetective\opencode_kids_girl\data\anim\girl_anim.blend` 内 `GIRL_knockdown_v4`
4. **ダウンからの起き上がり**
   - `D:\MuscleDetective\opencode_npc_female\data\motion\Free_getup_C_quat_LayToIdle.fbx`
   - `D:\MuscleDetective\opencode_kids_girl\data\motion\Free_getup_A_cmu140_08_back.fbx`
   - `D:\MuscleDetective\opencode_kids_girl\data\anim\girl_anim.blend` 内 `GIRL_getup_v4`

### 絶対に守る制約（`AGENTS.md`）
- **編集範囲は `zombie-rogue/` フォルダ内のみ**（`zombie-tps/`・`D:\MuscleDetective`・ルート共有ファイルは編集禁止）。
- 既存テスト（`node --test zombie-rogue/tests/*.test.mjs`）と既存クリップ（`Idle`, `Walk`, `Run`, `Crouch`, `Prone`, `Melee_*` 等）を壊さないこと。
- iPhone 17 60fps・PWA容量予算（`survivor.glb` は **1.8MB 以内**、シーン全体 100ドローコール以下）を厳守。
- `git add -A` / `git add .` 禁止。

---

## タスク1：`survivor.glb` へ痛がり・ダウン・起き上がり5クリップを追加（`tools/build_survivor.py`）

`build_survivor.py` を拡張し、既存の23クリップを壊さずに以下の5クリップを追加して `assets/models/survivor.glb` を再生成する：
- **`HurtLight`**（~0.35s）：通常被弾の軽いのけぞり（胸・頭が後ろへ弾かれ、片腕が反射的に上がる）。
- **`HurtHeavy`**（~0.55s）：強打・ヘッドショット・ショットガン被弾の大きなのけぞり（`Manny_MM_HitReact_Front_Hvy_01.fbx` 準拠の体幹反り＋よろめき）。
- **`Knockdown`**（~0.75s）：吹き飛ばされて仰向け／うつ伏せへ崩れ落ちる（`Manny_MM_Death_Front_01.fbx` / `Free_kd_B_quat_Death01.fbx` 準拠）。
- **`PainHold`**（~1.2s ループ可）：倒れたまま両手で頭／腹を抱えて痛がる・もがく（`HeadHoldPain_Supine.glb` / `HeadHoldPain_Prone.glb` 準拠）。
- **`Getup`**（~0.75s）：地面に手をついて立ち上がる（`Free_getup_C_quat_LayToIdle.fbx` 準拠）。

※ボーン構造が異なる場合は、Blender スクリプト内で元モーションの主要関節（Pelvis / Spine / Chest / Head / UpperArm / LowerArm / Thigh / Calf）のワールド回転・高さをサンプリングして `survivor.glb` の19ジョイントへ安全に焼き込むこと（Tポーズや破綻を起こさないこと）。

---

## タスク2：女山賊（`js/girl_pose.mjs` / `js/anime_girl.mjs`）へ痛がり・ダウン・頭抱え・起き上がりを追加

女山賊は `js/girl_pose.mjs` のバインド差分回転方式（`base × delta`）で駆動しているため、同モジュールへ以下を追加する：
- **`HurtLight` / `HurtHeavy`**：のけぞって顔をかばう・痛がるモーション（`GIRL_hurt` 相当）。
- **`Knockdown`**：後ろへ倒れ込む（`GIRL_knockdown_v4` 相当）。
- **`PainHold`**：倒れた姿勢で両手を頭／顔へ当てて痛がりもがく（`HeadHoldPain_Supine` 相当）。
- **`Getup`**：手をついて起き上がる（`GIRL_getup_v4` 相当）。
- 女山賊が被弾したときは専用の乱暴な痛がり吹き出し（例：「イテェなコラ！」「ちくしょう、やりやがったな！」「あ痛っ…覚えてろよ！」）を低確率で出すとさらに楽しい（`chatter.mjs` 拡張）。

---

## タスク3：戦闘ヒットリアクション連携（`combat.mjs`, `actor_scene.mjs`, `index.js`）

### 敵のリアクション遷移
- `combat.mjs` の `hitZombie` でヒットの重さに応じて敵にリアクションタイマーを付与：
  - **通常ヒット（生存）**：`enemy.hurtT = 0.30`, `enemy.hurtKind = 'HurtLight'`
  - **強ヒット（ヘッドショット・近接フィニッシュ・ハンマー・爆発・パリィ反撃）**：
    - `enemy.hurtT = 0.52`, `enemy.hurtKind = 'HurtHeavy'`
    - ノックバックが大きい場合は **ダウン遷移**：`enemy.painState = { phase: 'knockdown' | 'pain' | 'getup', t: 0 }`（`Knockdown` 0.65s → 地面で頭を抱えて痛がる `PainHold` 0.9s → `Getup` 0.65s）。ダウン中は移動・攻撃を停止し、追い打ちできる気持ちいい戦闘テンポにする！
  - **撃破時（`!enemy.alive`）**：既存の吹き飛びラグドール（`zrRagdoll`）に加えて、近接通常死や出血死の一部で `Knockdown` → `PainHold`（倒れて苦しみながら消える）演出を混ぜてバリエーションを豊かにする。
- **主人公の被弾リアクション**：
  - `damagePlayer` でダメージを受けた際に `playerHurtT = 0.24`（大ダメージで `0.36`）を立て、非スイング中に `HurtLight` / `HurtHeavy` を短く再生（移動入力はロックせず操作感を損なわない）。

---

## 進め方と成果物

1. **設計書（`zombie-rogue/docs/SOL_TASKS_12_ARCH.md`）**：
   - 5クリップのリターゲット／サンプリング方式、女山賊 `girl_pose.mjs` の差分設計、敵・主人公のリアクション状態遷移をまとめる。
2. **実装＆テスト**：
   - `tools/build_survivor.py` → `assets/models/survivor.glb` 再生成、`js/girl_pose.mjs`, `js/anime_girl.mjs`, `js/actor_scene.mjs`, `js/combat.mjs`, `js/chatter.mjs`, `js/index.js`, `sw-assets.js`（バージョン上げ）。
   - 新規テスト（5クリップ存在＆姿勢変化、`girl_pose` の痛がり・ダウン・起き上がり有限値検証、敵ヒット時の `hurtT` / `painState` 遷移）＋`node --test zombie-rogue/tests/*.test.mjs` **全件パス**。
3. **プレビュー撮影＆目視確認（必須）**：
   - `zombie-rogue/docs/previews/sol12/` に以下を撮影して目視確認：
     1. 敵が強被弾でのけぞっているショット（`HurtHeavy`）
     2. 敵がダウンして頭を抱えて痛がっているショット（`PainHold`）
     3. 女山賊が被弾して痛がっているショット
   - 結果を `zombie-rogue/docs/SOL_TASKS_12_REPORT.md`、`WORK_REPORT.md`、`CURRENT_WORK.md` に記録する。
