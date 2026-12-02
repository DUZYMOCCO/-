# 第12弾 設計書：被弾・痛がり・ダウン・起き上がり

## 1. クリップ構成（`tools/build_survivor.py` → `survivor.glb`）

| クリップ | 長さ | 用途 |
|---|---|---|
| `HurtLight` | 0.35s | 通常被弾（体幹 -0.30rad、右腕を顔へ、左足を半歩引く） |
| `HurtHeavy` | 0.55s | 強打・ヘッドショット（体幹 -0.57rad、両腕が跳ね上がり、後ろ足へ重心） |
| `Knockdown` | 0.75s | 立位→仰向け（`HurtHeavy` の最大姿勢から `supine()` へ補間、腰が浮く弧付き） |
| `PainHold` | 1.2s | 仰向けで両手を頭へ当ててもがく（ループ） |
| `Getup` | 0.75s | 仰向け→上体起こし（0.62）→立ち上がり（0.95）→Idle |

- 元モーションは `D:\MuscleDetective` の FBX／GLB を read-only 参照し、**関節の目標位置と回転だけを設計の参考**にした。ボーン構造が違うため直接リターゲットはせず、既存の `apply_pose()`（IK で手・足の目標位置を解く）へポーズを焼き込む方式にした。Tポーズや破綻が出ない。
- `supine()` は既存 `Prone`（うつ伏せ、root X = -1.49）の鏡像。符号を +1.49 にし、頭・脚・手の目標を反転して仰向けにした。
- 出力サイズ 1.12MB（予算 1.8MB 以内）、クリップ 28 本（既存 23＋新規 5）。既存クリップ名・長さは不変。

## 2. 女山賊の手続きポーズ（`girl_pose.mjs`）

GLB 同梱クリップが使えないため、`base × delta` 方式のまま 5 状態を追加：

- `hurt_light` / `hurt_heavy`：Spine を負方向（のけぞり）へ、UpperArm を YXZ 順で顔の高さへ。`p` は 0..1 の経過。
- `knockdown`：Hips を X −1.42rad・Y −0.70m へ。脚を +1.3rad にして仰向けの水平姿勢へ。
- `pain`：Hips 固定で両腕を頭へ（UpperArm Y ±0.95、肘 −1.7）、脚を軽く曲げて `sin(πp)` でもがく（ループ）。
- `getup`：`knockdown` の逆再生＋上体起こし、終端は Idle と完全一致（テストで検証）。

## 3. 状態遷移（`hit_reaction.mjs`）

```
classifyHit(dmg,maxHp,head,knock,finisher,blast)
   ├─ hard = head|heavy|finisher|blast|dmg>=22%HP
   ├─ hard && (knock>=1.5 | blast | finisher) → 'knockdown'
   └─ hard → 'heavy' / それ以外 → 'light'

painState = { phase: knockdown(0.65s) → pain(0.9s) → getup(0.65s), t, x, z }
```

- ダウン中は `actor_scene.updateEnemies` が毎フレーム位置を `painState.x/z` に固定（`zombie-tps` を触らずに移動・攻撃を停止）。
- 主人公は `playerHurtT`（0.24／大ダメージ 0.36）を立て、非スイング時のみ `HurtLight` / `HurtHeavy` を再生。入力ロックなし。
- 女山賊は被弾時に `chatter.mjs` の `hurt` プールから低確率で「イテェなコラ！」等を吹き出す。
- クリップ名は survivor と女山賊で共通（`HurtLight` 等）。`anime_girl.mjs` が名前を見て手続き状態へ振り分ける。

## 4. テスト

`hit_reaction.test.mjs`（7）＋ `girl_pose.test.mjs` 追加 3 件。分類しきい値・フェーズ進行・終端・進行度の単調性・非有限値の排除を検証。全 287 件パス。
