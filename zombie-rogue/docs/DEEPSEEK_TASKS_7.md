# DeepSeek 作業指示書 第7弾：軽量ローポリ人型造形ビルダー（`human_rig_parts.mjs`）

## 0. 目的と方針
- 画面に10体以上並ぶ **人間敵（山賊・盗賊・強盗）＆一般住人** を、**モバイルでも超軽量なローポリ／ボクセル調のまま「ちゃんと魅力的な人間」** に引き上げる。
- リアルなハイポリではなく、**『マイクラ〜ローポリRPGキャラ』の清潔感・頭身バランス・豊かな表情と服装** を目指す。
- 禁止事項：
  - **Three.js をインポートしない**（純JSのパーツ設計図ジェネレータのみ。3Dへの適用は別セッションが `char_visuals.mjs` / `props3d.mjs` へ配線する）。
  - `index.js` / `char_visuals.mjs` / `props3d.mjs` / `sw-assets.js` / `zombie-tps/` は触らない。
  - `git add -A` / `git add .` 禁止。

---

## 1. 作成するファイル（この3つだけ）
1. `zombie-rogue/js/human_rig_parts.mjs`
2. `zombie-rogue/tests/human_rig_parts.test.mjs`
3. `zombie-rogue/docs/DEEPSEEK_TASKS_7_REPORT.md`

---

## 2. 人間造形の美術基準（ここを徹底的に磨くこと）

### 2-1. 頭身・シルエット基準（正面 = `-z` 方向、Y-up、総身長 ≈ 1.72m）
- 頭だけの「棒人間」や「ただの色付き箱」を卒業するため、**部位別プロポーション**を設計図で定義する：
  - **顔（`face`）**：表情タイプ `EXPRESSION_TYPES`（`calm` 穏やか / `fierce` 強面 / `smirk` ニヤリ / `tired` くたびれ / `stoic` 無表情）に応じて、白目・瞳・まぶた/眉（角度差）・立体鼻・口（幅と位置差）・頬のアクセント・両耳のパーツを精密配置。
  - **髪・被り物（`hair`）**：`clan_looks.mjs` の全7種（`bald`, `mohawk`, `spiky`, `long`, `ponytail`, `hood`, `helmet`）＋市民用の `short`, `bob`, `hat` を含め、**前髪・サイド（もみあげ）・後頭部・頭頂部** の立体レイヤーで構成し、どの角度（正面・横・背後）から見ても「人っぽい頭」にする。
  - **胴体衣装（`torso`）**：`clan_looks.mjs` の全6種（`rags`, `leather`, `scrap_plate`, `chainmail`, `tactical`, `knight_armor`）＋市民用 `civilian`, `trader` に、**首元の襟/スカーフ・前開きジャケット/ベスト・腰ベルト＆バックル・ポーチ/肩当て/背中の旅リュック** などのシルエット差を付ける。
  - **腕・脚のディテール（`limbs`）**：袖口のカフス・手甲/グローブ・膝当て・ブーツの折り返しなど、1〜2パーツで一気に人っぽくなる装飾を定義。

### 2-2. モバイル描画予算（厳守）
```js
export const HUMAN_PART_BUDGET = Object.freeze({
  maxHeadParts: 26,  // 顔・耳・髪・ヒゲ・アクセサリの合計ボックス数上限
  maxBodyParts: 20,  // 襟・ジャケット・ベルト・鎧・マント・リュックの合計上限
  maxLimbParts: 12,  // 手甲・ブーツ・膝当ての合計上限
});
```

---

## 3. 公開API契約（`js/human_rig_parts.mjs`）

1. `EXPRESSION_TYPES = Object.freeze(['calm', 'fierce', 'smirk', 'tired', 'stoic'])`
2. `HUMAN_PART_BUDGET`
3. `pickExpression(look, role = 'bandit', rng = Math.random)` → `EXPRESSION_TYPES` のいずれか
   - 市民（`ordinary`/`friendly`）は `calm`/`smirk` 寄り、強盗（`robber`）は `fierce`/`stoic` 寄りになること。
4. `buildHumanPartBlueprint(look, opts = {})`
   - `look`: `clan_looks.mjs` の `rollHumanLook()` 出力（または部分オブジェクト）
   - `opts`: `{ expression?, role?, facingZ?: -1 | 1 }`（デフォルト `facingZ: -1`。`+1` にすると住人NPCなど `+z` 正面モデル用へそのままZ反転できる！）
   - 戻り値：
     ```js
     {
       expression: 'fierce',
       facingZ: -1,
       head: [ { w, h, d, x, y, z, rx, ry, rz, color, emissive?, tag } ],
       body: [ { w, h, d, x, y, z, rx, ry, rz, color, emissive?, tag } ],
       arms: { left: [...], right: [...] },
       legs: { left: [...], right: [...] },
       stats: { headCount, bodyCount, limbCount, totalCount },
     }
     ```
   - ルール：
     - `look.accessory === 'gasmask'` のときは口・鼻・目のパーツを自動で省き、ガスマスクと干渉しないようにする。
     - `look.hairStyle === 'helmet' || look.hairStyle === 'hood'` のときは両耳を省き、めり込みを防ぐ。
     - すべての数値は有限（`NaN`/`Infinity` ゼロ）、`w, h, d > 0`。
     - `facingZ: 1` と `facingZ: -1` で、正面パーツの `z` 符号が綺麗に反転すること。

---

## 4. テスト要件（`tests/human_rig_parts.test.mjs`）
最低 8 件以上のテストで以下を検証すること：
1. `clan_looks.mjs` の全8クラン × 全役職の `rollHumanLook` 出力を `buildHumanPartBlueprint` へ通し、全件で予算（`HUMAN_PART_BUDGET`）以内・有限値・`w,h,d > 0`。
2. 通常顔（`accessory: 'none'`）には必ず `eye` / `pupil` / `brow` / `nose` / `mouth` / `ear` の各 `tag` が含まれる。
3. `gasmask` 時は顔パーツと干渉せず省略され、`helmet`/`hood` 時は `ear` が省略される。
4. `EXPRESSION_TYPES` 5種すべてで眉または口の座標/角度に明確な差が出る。
5. `facingZ: 1` と `facingZ: -1` で正面パーツの `z` 符号が反転する。
6. `pickExpression` で市民は穏やか寄り、強盗は強面寄りになる。
7. 空オブジェクト `{}` や未知の `hairStyle` / `outfit` でもクラッシュせずデフォルト人型を返す。
8. `node --test zombie-rogue/tests/*.test.mjs` 全件パス。
