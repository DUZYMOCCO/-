# 第6弾 実装報告：緑に侵食された廃墟環境（`env_overgrown.mjs`）

作業指示書: `docs/DEEPSEEK_TASKS_6.md` / 美術基準: `docs/ART_DIRECTION.md`
状態: **純JS モジュールとテストのみ完成。`scenery.mjs` の InstancedMesh への配線は別セッション担当**
触っていないファイル: `index.js` / `scenery.mjs` / `props3d.mjs` / `sw-assets.js` / `zombie-tps/`（Three.js も import していません）

## 検証結果
`node --test zombie-rogue/tests/*.test.mjs` → **171/171 パス**（新規 `tests/env_overgrown.test.mjs` は12件）

実測値（`half: 44`・建物4棟・playerStart 中央のテストマップ、シード3種）：

| seed | parts 合計 | spores | moss | flowers | vines | rooftopTrees | cars | relics | puddles |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `0x5e71a9` | 456 | 91 | 180 | 92 | 28 | 56 | 64 | 27 | 9 |
| `7` | 361 | 132 | 114 | 50 | 27 | 56 | 72 | 34 | 8 |
| `2024` | 435 | 128 | 185 | 80 | 31 | 63 | 48 | 22 | 6 |
| 空 map | 424 | 91 | 179 | 60 | 15 | 63 | 72 | 29 | 6 |

いずれも予算 `maxTotalParts: 900` / `maxSpores: 140` の内側。

## 公開API

- `ENV_PALETTE` — 指示書の公式パレット（moss / vine / flower / canopy / trunk / rust / carBody / steel / puddle / spore）。生成物の色は**すべてこの中の公式色のみ**。
- `ENV_BUDGET` — `{ maxTotalParts: 900, maxSpores: 140, safeStartRadius: 5.5 }`
- `ENV_SHAPES` / `ENV_LAYERS` — `box|leaf|peak|tank` と 7レイヤー名
- `generateOvergrownCity(map = {}, seed = 0x5e71a9)` →
  `{ parts: [{ shape, x, y, z, w, h, d, color, rx, ry, rz, layer }], spores: [{ x, y, z, phase, speed, ampY, color }], stats: { totalParts, byLayer, sporeCount } }`
  - 決定論的PRNG（mulberry32）。同シード・同マップなら `deepStrictEqual` で完全一致
  - `map` は `{ half, playerStart, boxes }`。`boxes` は `{minX,maxX,minZ,maxZ,maxY,mat,collide}` 形式（`{x,z,w,d}` 形式も受理）。`{}` や最小マップでもクラッシュしない
- `stepSpores(spores, time)` → `[{ x, y, z }]`（純関数。`time` が NaN/Infinity でも有限値。Y は `speed`/`ampY` で滑らかに上下、X/Z は小さく漂う）
- `overlapsBox(x, z, r, boxes)` — 2D円 vs `collide !== false` の箱。半径0の点は箱内なら `true`、座標が NaN なら `false`
- `isPaletteColor(color)` — 公式色かどうかの判定（テスト・デバッグ用）

## 7レイヤーの実装

1. **moss**（44〜76クラスタ）：薄い苔マット `box`（h 0.03〜0.06, y 0.02〜0.08）＋草の穂 `peak` 1〜2個。建物がある時は6割を根元・路肩へ寄せる。歩行・視界を妨げない高さ（全パーツ y ≤ 0.26）
2. **flowers**：苔クラスタの半数に60%で2〜5輪の `leaf`（0.10〜0.18、y 0.14〜0.26、白・黄・淡桃）
3. **vines**：`maxY ≥ 2.2` の建物側面に3〜6枚の `leaf` を上から下へ。建物が無いマップでは外縁（±(half-2)）に垂らして植生層を保証
4. **rooftopTrees**（12〜16本）：幹 `box`（trunk色）＋葉塊3〜4個（canopy色）。建物の屋上（`maxY` の上）6割・マップ外縁4割
5. **cars**（6〜10台）：1台8パーツ＝車体・キャビン・タイヤ4輪・ボンネットの苔・花1輪。`ry` ランダム・`rz` ±0.06。開始地点から 7.3m 以上、`collide` ボックスとは 1.8m クリアランスで配置
6. **relics**（8〜14個）：傾いた信号機（支柱＋箱＋苔）／曲がった道路標識／朽ちた木製ベンチ。`rz` ±0.12〜0.24、箱・開始地点から離して配置
7. **puddles**（6〜10箇所）：`h 0.015` / `y 0.012` / `1.4〜3.2m` の極薄パッチ（puddle色）
8. **spores**（80〜140個）：`y 0.6〜6.5`、`phase` 0〜2π、`speed` 0.25〜0.7、`ampY` 0.2〜0.6

安全装置：開始地点周辺 `safeStartRadius` と衝突ボックスを避ける設置探索は最大60回＋輪状フォールバック。予算超過時は末尾を切る最終防衛線あり（設計上は発動しない）。

## 統合時の注意
1. `parts` は `scenery.mjs` の既存 `part(shape, x, y, z, w, h, d, tint, rz, ry)` と同じ順序・意味で流せます（`rx` だけ新しいので、必要な場合のみ回転を足す）。
2. `spores` は `stepSpores(spores, t)` の戻り値を `Points` の position 属性へ毎フレーム書き込む想定（1ドローコール）。
3. 既存 `scenery.mjs` の苔・ツタ実装と重複する場合、こちらのレイヤー単位で ON/OFF できるよう `layer` フィールドで選別してください。
4. 追加の環境セット（space / 精製素材など）は触っていません。`docs/CURRENT_WORK.md` / `WORK_REPORT.md` も未編集（既存ファイルのため）。

## 現在地への反映案（統合セッション向け）
- 仕様に「緑の侵食環境（苔・花・ツタ・屋上樹木・廃車・遺物・水たまり・光の胞子）＝7レイヤー／予算900パーツ・胞子140個」を追加
- ファイル構成に `env_overgrown.mjs` を追加
- テスト件数を 171 件へ更新
