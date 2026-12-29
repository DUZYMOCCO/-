# ランドマーク＆暫定オブジェクト差し替え規格（v1）

暫定住宅（`placeholder-houses-near.json`）や1kmコア内のGSI建物を、後から本物のランドマーク（コンビニ・病院・駅・学校など）へ **1ファイルの追加＋1行の登録だけ** で安全に差し替えるための規格です。

検証・判定ロジックは [js/landmark-spec.js](../js/landmark-spec.js) に集約されています。

## 1. ランドマーク記述オブジェクト（`SPEC`）

```js
export const MY_LANDMARK_SPEC = {
  schema: 1,
  id: 'seven_mihara',                          // 一意の snake_case ID
  name: 'セブン-イレブン 所沢市民体育館前店',     // 表示名
  category: 'konbini',                         // konbini | house | school | hospital | station | commercial | park
  status: 'custom',                            // 'placeholder' | 'custom'
  center: [227.0, -9.3],                       // ローカル座標 [x, z] (m)
  yaw: 0,                                      // 正面向き（rad, 0 = +Z）
  footprint: {                                 // 占有区画（この範囲の暫定住宅は自動で消える）
    minX: 214.5,
    maxX: 243.5,
    minZ: -15.5,
    maxZ: 14.0,
  },
  replaces: {
    gsiLots: [1639, 1646],                     // 1kmコア内 mihara_1km.json の置換対象GSI番号
    planBlocks: [],                            // 置換対象の計画街区キー（例: '39-012'）
    houseIds: [],                              // 置換対象の暫定住宅ID（例: 'ph_39-012_03'）
  },
  apron: { cx: 228.5, cz: 4.8, halfX: 14.2, halfZ: 9.2 },        // 任意: 並木・園芸を自動で避ける
  driveway: { xMin: 222.5, xMax: 241.5, zMin: 8.5, zMax: 16.4 }, // 任意: 通り沿いの縁石・植樹帯を自動カット
  destructible: false,                                            // 任意: 破壊対象フラグ
  mapPin: { label: '7', color: '#34d399', skyLabel: '🏪 セブンイレブン' }, // 任意
};
```

## 2. モジュール実装インターフェース

各ランドマークモジュールは次の形式でエクスポートします（参照実装：[js/seven-eleven.js](../js/seven-eleven.js)）。

- `export const <NAME>_SPEC` — 上記 `SPEC` オブジェクト
- `export function <name>Bounds()` — 衝突AABB配列 `[{ id, kind: 'solid', minX, maxX, minZ, maxZ }, ...]`
- `export function build<Name>(ctx)` — `ctx = { THREE, parent, pbr, atlases, registry, ground }` を受け取り以下を返す
  - `{ spec, bounds(), update?(dt, elapsed, px, pz), time?(preset), reset?(), dispose?() }`

## 3. 暫定住宅のID規則

`scripts/bake_placeholder_houses.py` が生成する暫定住宅には次の安定IDが付与されます。

- 街区キー `blockKey`: `"<町丁インデックス>-<連番3桁>"`（例: `39-012`）
- 建物ID `id`: `"ph_<blockKey>_<区画内連番2桁>"`（例: `ph_39-012_03`）

`replaces.houseIds` / `replaces.planBlocks` / `footprint` の **いずれか1つでも一致** すれば、`filterActivePlaceholders()` によりインスタンス・コライダー・破壊登録の全経路から自動で除外されます。

## 4. 差し替え手順（3ステップ）

1. `js/<name>.js` を作成し、`<NAME>_SPEC`・`<name>Bounds()`・`build<Name>(ctx)` を実装する。
2. [js/mihara-town.js](../js/mihara-town.js) の `CUSTOM_LANDMARK_SPECS` 配列へ `<NAME>_SPEC` を追加し、`build<Name>` と `.bounds()` / `.time()` / `.update()` / `.dispose()` を接続する。
3. 必要なら `tests/landmark-spec.test.mjs` に `validateLandmarkSpec(<NAME>_SPEC)` と駐車場／開口部テストを追加し、`node --test --test-concurrency=1 tests/*.test.mjs` を通す。
