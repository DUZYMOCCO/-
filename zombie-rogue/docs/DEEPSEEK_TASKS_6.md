# DeepSeek 作業指示書 第6弾：緑に侵食された美しい廃墟環境（`env_overgrown.mjs`）

## 0. 必ず最初に読む美術基準
- [ART_DIRECTION.md](./ART_DIRECTION.md) を厳守すること。
- テーマ：**「ゾンビとモンスターで文明が滅びた後、緑と光に静かに侵食された美しい世界」**
- 禁止事項：
  - **Three.js をインポートしない**（純JSのみ。描画は別セッションが `scenery.mjs` の `InstancedMesh` に配線する）。
  - `index.js` / `scenery.mjs` / `props3d.mjs` / `sw-assets.js` / `zombie-tps/` は触らない。
  - `git add -A` / `git add .` 禁止。

---

## 1. 作成するファイル（この2つ＋報告書のみ）
1. `zombie-rogue/js/env_overgrown.mjs`（純JS・Three.js非依存の環境プロップ設計図ジェネレータ）
2. `zombie-rogue/tests/env_overgrown.test.mjs`（Node標準 `node:test` による厳密な検証テスト）
3. `zombie-rogue/docs/DEEPSEEK_TASKS_6_REPORT.md`（完了報告・統計値・APIサマリー）

---

## 2. 公式カラーパレット（厳守・この色以外を勝手に使わない）
`ENV_PALETTE` としてエクスポートすること：
```js
export const ENV_PALETTE = Object.freeze({
  moss:    [0x78a65a, 0x5a8448, 0x3b6144, 0x698f52], // 苔・草（新緑〜深緑）
  vine:    [0x4f7d46, 0x659054, 0x7da35c, 0x3f683c], // 壁の垂れツタ
  flower:  [0xf2e8b8, 0xd8c26b, 0xe89ca8, 0xf7f5e8], // 野生の花（白・黄・淡桃）
  canopy:  [0x78a65a, 0x659071, 0xa69b56, 0x568259], // 屋上・街路の若木
  trunk:   [0x6e5844, 0x5c4938],                     // 樹幹
  rust:    [0xa65236, 0x7d4432, 0x8f563e, 0x5a463c], // 錆鉄・廃車ボディ
  carBody: [0x6e858a, 0xa65236, 0xc7b388, 0x526b5c, 0x8a6d62], // 退色した廃車色
  steel:   [0x425456, 0x556668, 0x364345],           // 街灯・信号・支柱
  puddle:  [0x7ba8be, 0x8db8c8],                     // 空を映す水たまり
  spore:   [0xfff2b8, 0xdff5b0, 0xffe49e],           // 光の胞子・木漏れ日ダスト
});
```

---

## 3. 実装する公開API契約（`js/env_overgrown.mjs`）

### 3-1. `ENV_BUDGET`（モバイル描画予算上限・厳守）
```js
export const ENV_BUDGET = Object.freeze({
  maxTotalParts: 900,   // 全プロップのプリミティブ（box/leaf/peak/puddle）合計上限
  maxSpores: 140,       // 舞う光の胞子パーティクル上限
  safeStartRadius: 5.5, // playerStart 周囲の大型プロップ禁止半径（m）
});
```

### 3-2. `generateOvergrownCity(map, seed = 0x5e71a9)`
- 決定論的PRNG（同シードなら100%同一出力）で、以下の構造を返す：
```js
{
  // InstancedMesh へそのまま流せる統一プリミティブ配列
  // shape: 'box' | 'leaf' | 'peak' | 'tank'
  parts: [
    { shape: 'box', x, y, z, w, h, d, color, rx, ry, rz, layer },
    ...
  ],
  // 空中に舞う光の胞子（1ドローコール Points 用）
  spores: [
    { x, y, z, phase, speed, ampY, color },
    ...
  ],
  // 統計・デバッグ用
  stats: {
    totalParts,
    byLayer: { moss, flowers, vines, rooftopTrees, cars, relics, puddles },
    sporeCount,
  },
}
```

### 3-3. 必ず含める7つの環境レイヤー（`ART_DIRECTION.md` 4層侵食ルール準拠）
1. **`moss`（路面の苔・草むらパッチ）**：
   - `y = 0.02〜0.18`（視界・歩行を妨げない低さ）。`box`（薄い苔マット）＋ `peak`（小さな草の穂）。
   - 建物の根元や路肩に沿ってクラスター状に配置（40〜80箇所）。
2. **`flowers`（野生の花の群生）**：
   - `moss` の一部に寄り添うように小さな花（`leaf` または `box`、サイズ `0.10〜0.18`、`y = 0.14〜0.26`）を2〜5輪ずつ散らす。
3. **`vines`（ビル壁面から滝のように垂れるツタ）**：
   - `map.boxes` のうち高さ `maxY >= 2.2` の建物（`mat === 'brick'` 等）の側面に、上から下へ連なるツタの束（`leaf` 3〜6個を縦に並べる）を配置。
4. **`rooftopTrees`（屋上や広場隅から生える若木）**：
   - 建物の屋上（`b.maxY` の上）やマップ外縁に、幹（`box`）＋3〜4個の葉塊（`leaf`）で構成された若木を10〜18本配置。
5. **`cars`（苔と花に半ば埋もれた廃車）**：
   - 歩行路を塞がないよう `playerStart` から `>= 5.5m` 離し、かつ既存の `map.boxes`（`collide: true`）と重ならない位置に **6〜10台** 配置。
   - 1台の廃車は **6〜9パーツ** でボクセル表現：車体下部（`box`）・キャビン（`box`）・タイヤ4輪（`box` 暗色）・少し傾いた角度（`ry` ランダム、`rz` ±0.06）＋ボンネットに載った苔（`leaf`）＆花1輪！
6. **`relics`（傾いた信号機・標識・壊れたベンチ）**：
   - 道路脇に傾いた支柱（`box`, `rz` ±0.12〜0.24）＋信号ボックスや標識板、朽ちた木製ベンチを 8〜14個配置。
7. **`puddles`（空を映す水たまり）**：
   - 路上に極薄の反射パッチ（`box`, `h = 0.015`, `y = 0.012`, `w/d = 1.4〜3.2`, 色 `ENV_PALETTE.puddle`）を 6〜10箇所。
8. **`spores`（光の胞子・木漏れ日ダスト）**：
   - マップ全体（`y = 0.6〜6.5`）に `80〜140` 個。`phase` (`0..2π`), `speed` (`0.25..0.7`), `ampY` (`0.2..0.6`), `color` (`ENV_PALETTE.spore`)。

### 3-4. ヘルパー関数もエクスポート
- `stepSpores(spores, time)`：現在時刻 `time` に応じた各胞子の `(x, y, z)` 配列または更新座標を計算する純関数（テストで滑らかな周期運動を検証）。
- `overlapsBox(x, z, r, boxes)`：2D円と `map.boxes`（`collide !== false`）の重なり判定。

---

## 4. 品質ゲート（`tests/env_overgrown.test.mjs` で必須検証）
最低 8 件以上のテストを書き、以下をすべてアサートすること：
1. **決定論性**：同じ `map` と `seed` で2回呼ぶと `deepStrictEqual` で完全一致、別シードで変化。
2. **モバイル描画予算厳守**：`parts.length <= ENV_BUDGET.maxTotalParts`、`spores.length <= ENV_BUDGET.maxSpores`。
3. **全7レイヤー存在**：`moss`, `flowers`, `vines`, `rooftopTrees`, `cars`, `relics`, `puddles` がすべて1件以上生成される（空の `map` や最小 `map` でもクラッシュしない）。
4. **パレット準拠**：すべての `part.color` と `spore.color` が `ENV_PALETTE` に含まれる公式色のみであること。
5. **衝突・安全距離**：`cars` と `relics` の全パーツが `playerStart` から `safeStartRadius` 以上離れており、既存の衝突ボックスにめり込まないこと。
6. **数値安全性**：全パーツ・全胞子の座標/サイズ/回転に `NaN` / `Infinity` が一切含まれず、`w, h, d > 0`。
7. **胞子アニメーション**：`stepSpores(spores, t)` が有限値を返し、`t = 0` と `t = 2` で滑らかにY座標が上下すること。
8. **既存テスト全パス**：`node --test zombie-rogue/tests/*.test.mjs` が全件グリーンであること。
