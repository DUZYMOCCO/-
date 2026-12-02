# 第12弾 作業報告（SOL_TASKS_12）

版：`v48` / **2.7.0**　テスト：**287/287 パス**　`survivor.glb`：1,117,836 bytes（28クリップ）

## タスク1：`survivor.glb` に5クリップ追加

`tools/build_survivor.py` の IK ポーズ系へ `hurt()` / `supine()` / `knockdown()` / `pain_hold()` / `getup()` を追加し、NLA トラックとして書き出した。

- **HurtLight 0.35s**：体幹を −0.30rad 反らせ、右腕が反射的に顔へ、左足が半歩引く。
- **HurtHeavy 0.55s**：−0.57rad の大きな反り＋両腕の跳ね上がり＋後ろ足への重心移動。
- **Knockdown 0.75s**：最大のけぞりから `supine()` へ補間。途中で腰が 10cm 浮く弧を入れ、バタンと落ちる。
- **PainHold 1.2s**：仰向けで両手を頭へ当て、胸・脚を細かくもがかせる（ループ可）。
- **Getup 0.75s**：上体起こし→膝を抱える→立ち上がり。終端は Idle と完全一致（ボーン単位で同値）。

`D:\MuscleDetective` の FBX/GLB は読み取りのみ。ボーン構造が違うため、元モーションの「主要関節の向き・高さ」を参考値として `apply_pose()` の手・足 IK 目標へ落とし込んだ。Tポーズ・破綻なし。既存23クリップと寸法は不変、サイズは 1.12MB（予算 1.8MB 以内）。

## タスク2：女山賊へ痛がり・ダウン・頭抱え・起き上がり

`girl_pose.mjs` に `hurt_light` / `hurt_heavy` / `knockdown` / `pain` / `getup` を追加（`GIRL_STATES` 9 状態）。Hips を X −1.42rad・Y −0.70m まで倒して仰向けにし、`pain` では両腕を頭へ寄せて `sin(πp)` でもがく。`getup` の終端は Idle と一致することをテストで保証。

`anime_girl.mjs` はクリップ名 → 手続き状態の対応表を持ち、`progress` をクリップ長で正規化して渡す。`Knockdown`→`PainHold`→`Getup` の連続再生で自然につながる。

被弾時の吹き出し：`chatter.mjs` に `female_bandit.hurt`（5種）と `sayChatter()` を追加。女山賊のみ、軽ヒット18%／強ヒット42% で「イテェなコラ！」等を出す。

## タスク3：戦闘連携

- 新規 `js/hit_reaction.mjs`：`classifyHit` / `startPainState` / `advancePainState` / `reactionClip` / `playerReactionClip`。
- `combat.mjs`：`hitZombie` の解決後に生存敵へ `hurtT`（0.35/0.55）または `painState` を付与。ダウンは「強い＋押し込み≥1.5」「爆発」「フィニッシュ」で発生。
- `actor_scene.mjs`：反応クリップを最優先で再生し、ダウン中は敵の座標を `painState` の位置へ毎フレーム固定（`zombie-tps` を編集せずに移動・攻撃を停止）。追い打ち可能。
- 主人公：`damagePlayer` で 0.24s／大ダメージ 0.36s の `playerHurtT` を立て、非スイング時のみ再生。移動入力はロックしない。

## 検証（実機）

- `node --test zombie-rogue/tests/*.test.mjs` → **287 pass / 0 fail**（新規 10 件：hit_reaction 7、girl_pose 3）。
- ブラウザ実機：
  - 山賊を強打→ダウン→`pain` フェーズで地面に仰向け（`docs/previews/sol12/enemy_painhold.png`）
  - 山賊の強被弾のけぞり（`enemy_hurtheavy.png`）
  - 女山賊が両腕を上げて顔をかばう被弾（`girl_hurt.png`）
  - survivor の5クリップ単体（`survivor_*.png`）

## 既知の制限

- 見た目はローポリのままなので、横たわった姿勢は影が無いと浮いて見えることがある（エンジン共通ライティング）。
- ダウン中は移動停止のみで、ラグドール物理や部位別の追加ダメージは無い。
- 女山賊のダウンは手続きポーズの近似で、髪や服の揺れは無い。
