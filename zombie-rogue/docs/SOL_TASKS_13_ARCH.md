# 第13弾 設計メモ（Sol 担当：屋内ライティング／女山賊の被弾ポーズ）

対象：タスク1（廃墟ビルの屋内ライティング）とタスク3（女山賊の被弾ポーズ・横たわり高さ）。
リアルタイム PointLight・シャドウマップは使わず、ビルド時ベイク＋シェーダで屋内を表現する。

## 1. 屋内度 `indoorFactor`（`js/interior_light.mjs`、Three.js 非依存）

`ruin_buildings.buildRuin` が各棟に付ける情報を使う。

- `interior`：内壁面の矩形（`x0,x1,z0,z1`）
- `floors`：屋内の床高（例 office `[0, 3.75]`）
- `top`：最上階スラブ天端（これ以上は屋上）
- `openings`：開口の線分 `{ax,az,bx,bz,y0,y1}`（入口・ショーウィンドウ・窓帯）
- `lamps`：天井灯の中心 `{x,y,z}`

```
屋内 = interior の内側 かつ y < top - 0.02 のときのみ
c     = 最も近い開口までの 3D 距離（開口の線分＋高さ帯への距離）
t     = clamp(c / 4, 0, 1)
f     = 0.35 + 0.65 * smoothstep(t)
屋外・屋上・地中 = 0
```

- 開口直内側（1m）で 0.35〜0.5、最奥で 1.0。
- 棟が重ならない前提で全棟の最大値を返す（`indoorFactor`）。順序に依存しない。

## 2. 頂点ベイク（追加ドロー 0）

`environment_surfaces.hostAttributes` が廃墟を含むジオメトリへ `aIndoor`(float) と
`aBounce`(vec3) を焼く（`bakeInteriorAttributes`）。屋外頂点は 0 のまま。

- 灯具ごとに `max(0, dot(N,L)) / (1 + d²·0.35)` を暖色 `0xffd7a2` で合算（上限 0.62）。
- 下向き面（天井）には床照り返し `0x8c7f6a` を `0.07 + 0.12 * down` で加算。
  実測：オフィス2F天井の平均輝度 ≈ 0.389（目標 0.16〜0.45）。
- 壁と床・天井の入隅 0.6m 以内は 0.65 倍（簡易 AO、境界は smoothstep で連続）。

### シェーダ差分（`useAtlas` の `onBeforeCompile`）

```
attribute float aIndoor; attribute vec3 aBounce;
varying float zrIndoor; varying vec3 zrBounce;      // vertex → fragment

reflectedLight.directDiffuse  *= mix(1.0, 0.12, zrIndoor);
reflectedLight.directSpecular *= mix(1.0, 0.20, zrIndoor);
reflectedLight.indirectDiffuse *= mix(1.0, 0.30, zrIndoor);
reflectedLight.indirectDiffuse += zrBounce * zrIndoor * diffuseColor.rgb;
```

`customProgramCacheKey` に `zr-indoor-v1` を付与。`aIndoor = 0` では全項が従来と同値
（屋外外装・地形・家4種は不変）。追加ドローは 0。

## 3. 光の筋・光だまり（追加ドロー +2）

`ruinLightCards` が全棟ぶんを 2 つの `InstancedMesh` にまとめる。

1. 光の筋：太陽側の入口・地上窓から `DAY_SUN (-15,12,11)` の逆方向へ伸びる加算カード
   (`depthWrite:false`)。夜は `instanceColor` を 0 へ落とし、不透明度も下げる。
2. 光だまり：床の日だまり（太陽側開口の投影）＋天井灯直下の暖色円（半径 1.4m）。
   夜は日だまりだけ 0 にし、灯具の光だまりは残す。

`index.js` の毎フレームで `surfaces.update(g.todP)` を呼び、`period.night` でフェードする。

## 4. 屋内の人物（`actor_scene.mjs`）

- 足元の `indoorFactor(ruins, x, y+0.6, z)` を 0.35 秒で平滑化。
- マテリアルは複製せず、`onBeforeCompile` に `uniform float zrActorIndoor` を足し、
  `onBeforeRender` で値を差し替える。`directDiffuse/Specular *= mix(1.0, 0.30, indoor)`。
- プログラムは `:zr-actor-indoor-v1` を共有。ドロー数・プログラム数は増えない。

## 5. 女山賊の被弾ポーズ（`girl_pose.mjs`）

左右で肘の曲がる向きが逆（肩の基底クォータニオンが鏡像）なので、肘の符号を分ける。

- `hurt_light`：右前腕を顔の前へ。体幹 −0.24rad（約14°後ろ）、頭 +0.24rad（約14°反対側）。
  左手は胸の前で肘を曲げる。ピークは `progress=0.4`（0.18 まで立ち上がり、0.55 まで保持）。
- `hurt_heavy`：左右の前腕を顔の前で交差。体幹 −0.40rad（約23°）、片膝を折ってよろめく。
- 実測（身長1.56m正規化後）：手首—頭 0.22〜0.24m、肘は肩より 0.1m 未満、横張り出し <0.11m。

### 横たわり高さ

`girl_bandit` の Hips は親（root）が −90°回転しているため、`Hips.position.z` が世界の上下。
`girl_pose` は `hipsY` に「下げ量 −0.68m」を返し、`actor_scene` が実際の骨の最下点を測って
Hips の local z を下げる（`groundLyingGirl`）。仰向け終端で Hips ≈ 0.26m、最下点 ≈ 0.06m。
`anime_girl` が `hipsY` を local y に足しても、ダウン中は actor_scene が y を基準値へ戻すため
体が後ろへずれない。

## 6. ドロー予算

| 追加要素 | ドロー |
|---|---|
| 頂点ベイク（aIndoor/aBounce） | +0 |
| 屋内人物のユニフォーム | +0 |
| 光の筋 InstancedMesh | +1 |
| 光だまり InstancedMesh | +1 |
| 合計 | +2（指示どおり上限） |

## 7. 検証

- `node --test zombie-rogue/tests/*.test.mjs` → 306件すべてパス。
- 追加テスト：`tests/interior_light.test.mjs`（屋外0／入口≤0.5／最奥≥0.9／屋上0／決定論／
  天井の照り返し）、`tests/girl_pose.test.mjs`（実GLBの骨格で手首—頭距離・肘の高さ／
  knockdown・pain 終端の Hips ≤0.30m・最下点 −0.03〜+0.12m）。
