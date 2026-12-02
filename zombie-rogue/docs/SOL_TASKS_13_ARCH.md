# 第13弾 設計メモ（Sol 担当：屋内ライティング／女山賊の被弾ポーズ）

対象：タスク1（廃墟ビルの屋内ライティング）とタスク3（女山賊の被弾ポーズ・横たわり高さ）。
リアルタイム PointLight・シャドウマップは使わず、ビルド時ベイク＋シェーダで屋内を表現する。

## 1. 屋内度 `indoorFactor`（`js/interior_light.mjs`、Three.js 非依存）

`ruin_buildings.buildRuin` が各棟に付ける情報を使う。

- `interior`：内壁面の矩形（`x0,x1,z0,z1`）
- `floors`：屋内の床高（例 office `[0, 3.75]`）
- `top`：最上階スラブ天端（これ以上は屋上）
- `openings`：開口の線分 `{ax,az,bx,bz,y0,y1}`（入口・ショーウィンドウ・窓帯）
- `lamps`：天井灯の中心 `{x,y,z}`（`lampCenters()` が `ceilingLamps()` と同じ引数で列挙）

```
屋内 = interior を壁厚の半分（0.2m）だけ外へ広げた矩形の内側 かつ y < top - 0.02
c     = 最も近い開口までの 3D 距離（開口の線分＋高さ帯への距離）
t     = clamp(c / 4, 0, 1)
f     = 0.35 + 0.65 * smoothstep(t)
屋外・屋上・地中 = 0
```

- 矩形を 0.2m 広げるのは、壁の**内側の面の頂点**（内壁面）を屋内に入れるため。
  外壁の外面は 0 のままなので屋外外装は暗くならない。
- 開口直内側（1m）で ≈0.45、最奥で 1.0。棟が重ならない前提で全棟の最大値を返す
  （`indoorFactor`）。順序に依存しない。

## 2. 頂点ベイク（追加ドロー 0）

### 2-1. 細分化してから焼く

map の箱は 1 面あたり 2 三角形しかないため、そのまま頂点に焼くと屋内度が角から角へ
直線補間され、床一面がほぼ同じ明るさになってしまう（実測でも差が出なかった）。
`environment_surfaces.subdivideRuinGeometry` が**廃墟の矩形に触れる三角形だけ**を
最長辺 2.0m まで二分分割し（深さ上限 7、メッシュあたり 32,000 三角形上限）、
新しい頂点へ `bakeInteriorAttributes` で `aIndoor`(float) / `aBounce`(vec3) を焼く。
屋外の三角形は 1 枚も増やさない。追加三角形は世界全体で約 +12,000。

### 2-2. 照り返し `aBounce`

- 灯具ごとに `max(0, dot(N,L)) / (1 + d²·0.35)` を暖色 `0xffd7a2` で合算（上限 0.62）。
- 床からの照り返し `0x8c7f6a` を `0.10 + 0.36 * down`（down = 下向き面の度合い）で加算。
  天井が焦げ茶一色にならないための主成分。
- 壁と床・天井の入隅 0.6m 以内は 0.65 倍（簡易 AO）。壁面の頂点は壁からの距離が常に 0 に
  なるため、AO は「床・天井までの距離」で評価し、水平面のときだけ壁距離も見る。

### 2-3. シェーダ差分（`useAtlas` の `onBeforeCompile`）

```
attribute float aIndoor; attribute vec3 aBounce;
varying float zrIndoor; varying vec3 zrBounce;      // vertex → fragment

reflectedLight.directDiffuse   *= mix(1.0, 0.03, zrIndoor);
reflectedLight.directSpecular  *= mix(1.0, 0.12, zrIndoor);
reflectedLight.indirectDiffuse *= mix(1.0, 0.07, zrIndoor);
reflectedLight.indirectSpecular*= mix(1.0, 0.10, zrIndoor);
reflectedLight.indirectDiffuse += zrBounce * zrIndoor * diffuseColor.rgb;
```

`indirectSpecular` を落とすのが重要だった。このマテリアルは環境マップの反射が強く、
それだけで屋内の床が 0.4 前後まで明るくなっていた。`customProgramCacheKey` は
`zr-environment-atlas-1:zr-indoor-v1:zr-height-fog-v1`。`aIndoor = 0` では全項が従来と
同値（屋外外装・地形・家4種は不変）。追加ドローは 0。

## 3. 光の筋・光だまり（追加ドロー +2）

`ruinLightCards` が全棟ぶんを 2 つの `InstancedMesh` にまとめる。

1. 光の筋：`DAY_SUN (-15,12,11)` は太陽の位置方向なので、**光はその逆**へ進む。
   地上の開口（`y0 < 1.2`）の上端から、太陽方向へ落ちた床の点までを結ぶ加算カード。
   `depthWrite:false`、`forceSinglePass:true`（透明 DoubleSide の 2 パス描画を 1 に抑える）。
2. 光だまり：床の日だまり（太陽側開口の投影）＋天井灯直下の暖色円（直径 2.9m）。
   床スラブ上面は y=0.06 なので、デカールは y=0.085〜0.09（床より上）に置く。
   以前 y=0.04 で床に隠れていた。

夜は `instanceColor` を操作して日だまり・光の筋だけ 0 へ落とし、灯具の光だまりは残す
（実測：night で sun [0,0,0] / lamp [0.357,0.277,0.189] のまま）。`index.js` の毎フレームで
`surfaces.update(g.todP)` を呼ぶ。

## 4. 屋内の人物（`actor_scene.mjs`）

- 足元の `indoorFactor(ruins, x, y+0.6, z)` を 0.35 秒で平滑化。
- マテリアルは複製せず、`onBeforeCompile` に `uniform float zrActorIndoor` を足し、
  `onBeforeRender` で値を差し替える。`directDiffuse/Specular *= mix(1.0, 0.30, indoor)`。
  対象は `MeshStandardMaterial`（survivor.glb）と `MeshLambertMaterial`（フォールバック体）。
- プログラムは `:zr-actor-indoor-v1` を共有。ドロー数・プログラム数は増えない。

## 5. 女山賊の被弾ポーズ（`girl_pose.mjs`）

左右で肘の曲がる向きが逆（肩の基底クォータニオンが鏡像）なので、肘の符号を分ける。

- `hurt_light`：右前腕を顔の前へ。体幹 −0.24rad（約14°後ろ）、頭 +0.24rad（約14°反対側）。
  左手は胸の前で肘を曲げる。ピークは `progress=0.4`（0.18 まで立ち上がり、0.55 まで保持）。
- `hurt_heavy`：左右の前腕を顔の前で交差。体幹 −0.40rad（約23°）、片膝を折ってよろめく。
- 実測（身長1.56m正規化後、実GLBの骨格）：手首—頭 0.22〜0.24m、肘は肩より 0.1m 未満、
  横張り出し <0.10m。ゲーム内（敵yaw込み）でも右腕 0.22m／左腕 0.22m／肘の上がり 0.04m。

### 横たわり高さ

`girl_bandit` の Hips は親（root）が −90°回転しているため **`Hips.position.y` は世界の奥行き**で、
`Hips.position.z` が世界の上下になる。二重に守っている：

1. `anime_girl.mjs`：`hipsY` を「世界で下向き」のローカル軸（親の世界クォータニオンの逆）へ
   `addScaledVector` する（以前は local y に足して体が横へずれるだけだった）。
2. `actor_scene.groundLyingGirl`：ダウン系クリップ中は骨の最下点を実測し、腰を下げて
   最下点 0.09m に合わせる（床への接地補正）。

実測：仰向け終端でゲーム内 Hips ≈ 0.34m（地面 0.08m を含む。モデルローカル 0.26m）、
最下点 ≈ 0.10m。`girl_pose` の `hipsY` は −0.68m。

## 6. ドロー予算

| 追加要素 | ドロー |
|---|---|
| 頂点ベイク（aIndoor/aBounce、細分化込み） | +0 |
| 屋内人物のユニフォーム | +0 |
| 光の筋 InstancedMesh | +1 |
| 光だまり InstancedMesh | +1 |
| 合計 | +2（指示どおり上限） |

実測：光の筋・光だまりを非表示にすると `renderer.info.render.calls` が 2 減る
（90 → 88、オフィス1F）。三角形は細分化込みで約 +12,000。

## 7. 検証（実測値）

- `node --test zombie-rogue/tests/*.test.mjs` → 306件すべてパス（並行実装中の
  `road_props_layout.test.mjs` を除く。これは別担当が同時に追加中のテスト）。
- オフィス1F（入口側から奥を望む）：天井の平均輝度 **0.18〜0.24**（目標 0.16〜0.45）、
  最奥の床 **0.379〜0.39**（≤0.40）、日だまり **0.63〜0.73**、比 **1.66〜1.9**（≥1.6）。
- 屋外広域ショットは変更前と同じ見た目（`aIndoor=0` で全項が恒等）。
- 追加テスト：`tests/interior_light.test.mjs`（屋外0／入口≤0.5／最奥≥0.9／屋上0／決定論／
  天井の照り返し／入隅 AO）、`tests/girl_pose.test.mjs`（実GLBの骨格で手首—頭距離・肘の高さ／
  knockdown・pain 終端の Hips ≤0.30m・最下点 −0.03〜+0.12m）。
