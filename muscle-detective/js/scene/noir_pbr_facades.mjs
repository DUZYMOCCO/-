// muscle-detective/js/scene/noir_pbr_facades.mjs
// Nano Banana 生成アルベド＋法線マップ（手描きスタイライズド・ノワール PBR）を
// パンプアップ・シティ第1街区の主要ファサード＆路面へ軽量適用するモジュール。
//
// 設計:
// - 既存 city_architecture.mjs / town_district.mjs の当たり判定・ドア開口・テスト契約を一切壊さない。
// - 1 建物あたり 1 枚の軽量 PlaneGeometry（2 三角形）＋法線マップで、
//   iPhone Safari 60fps のまま朝・昼・夕陽・月夜のリアルタイム陰影を立体的に描画する。
// - 探偵事務所は 1F ドア開口（y < 3.4m）を塞がないよう 2F 正面（y: 3.4..6.8m）のみへ上部 UV をマップ。

export const NOIR_PBR_TEXTURES = Object.freeze([
  'assets/textures/noir_pbr/office_albedo.jpg',
  'assets/textures/noir_pbr/office_normal.jpg',
  'assets/textures/noir_pbr/city_hall_albedo.jpg',
  'assets/textures/noir_pbr/city_hall_normal.jpg',
  'assets/textures/noir_pbr/grocery_albedo.jpg',
  'assets/textures/noir_pbr/grocery_normal.jpg',
  'assets/textures/noir_pbr/asphalt_albedo.jpg',
  'assets/textures/noir_pbr/asphalt_normal.jpg',
  'assets/textures/noir_pbr/shutter_albedo.jpg',
  'assets/textures/noir_pbr/shutter_normal.jpg',
]);

export const NOIR_FACADE_SPECS = Object.freeze([
  // 探偵事務所 2F 正面（1F ドア開口 y=0.16..3.4 は完全に開けたままにする）
  {
    id: 'office_2f',
    tex: 'office',
    w: 8.4,
    h: 3.45,
    x: 2.2,
    y: 5.12,
    z: -5.94,
    rotY: 0,
    uvUMin: 0.0,
    uvUMax: 1.0,
    uvVMin: 0.47,
    uvVMax: 1.0,
    normalScale: 1.35,
  },
  // 探偵事務所 1F 左壁（ドア開口 x=1.0..3.4 を完全に避ける・office_sunset 外壁面 z=-5.88 の手前へ）
  {
    id: 'office_1f_left',
    tex: 'office',
    w: 3.0,
    h: 3.24,
    x: -0.5,
    y: 1.78,
    z: -5.82,
    rotY: 0,
    uvUMin: 0.0,
    uvUMax: 0.37,
    uvVMin: 0.0,
    uvVMax: 0.47,
    normalScale: 1.3,
  },
  // 探偵事務所 1F 右壁（ドア開口 x=1.0..3.4 を完全に避ける・office_sunset 外壁面 z=-5.88 の手前へ）
  {
    id: 'office_1f_right',
    tex: 'office',
    w: 3.0,
    h: 3.24,
    x: 4.9,
    y: 1.78,
    z: -5.82,
    rotY: 0,
    uvUMin: 0.63,
    uvUMax: 1.0,
    uvVMin: 0.0,
    uvVMax: 0.47,
    normalScale: 1.3,
  },
  // 青果店＆レンガ商店街 正面
  {
    id: 'greengrocer_front',
    tex: 'grocery',
    w: 6.8,
    h: 6.6,
    x: -9.6,
    y: 3.46,
    z: -5.94,
    rotY: 0,
    uvVMin: 0.0,
    uvVMax: 1.0,
    normalScale: 1.25,
  },
  // 向かいの商店街ビル 正面（-Z 向き）
  {
    id: 'south_shops_front',
    tex: 'grocery',
    w: 9.0,
    h: 6.2,
    x: -10.0,
    y: 3.26,
    z: 11.34,
    rotY: Math.PI,
    uvVMin: 0.0,
    uvVMax: 1.0,
    normalScale: 1.25,
  },
  // パンプアップ市役所 正面（-Z 向き、柱列の奥壁面に石造り＋アーチ窓＋CITY HALL を配置）
  {
    id: 'city_hall_front',
    tex: 'city_hall',
    w: 14.0,
    h: 10.0,
    x: 3.5,
    y: 5.16,
    z: 11.34,
    rotY: Math.PI,
    uvVMin: 0.0,
    uvVMax: 1.0,
    normalScale: 1.4,
  },
  // シャッター店舗 正面（1F 波板シャッター＋鉄扉＋2F 工業窓）
  {
    id: 'shutter_front',
    tex: 'shutter',
    w: 5.2,
    h: 6.2,
    x: 11.4,
    y: 3.26,
    z: -6.64,
    rotY: 0,
    uvVMin: 0.0,
    uvVMax: 1.0,
    normalScale: 1.35,
  },
]);

/**
 * パンプアップ・シティ第1街区に Nano Banana ノワール PBR ファサード＆路面を適用する。
 */
export function applyNoirPbrFacades(T, parent, opts = {}) {
  if (!T || !parent) return null;
  const basePath = opts.basePath || './assets/textures/noir_pbr';
  const ver = opts.version ? `?v=${opts.version}` : '';
  const group = new T.Group();
  group.name = 'NoirPBRFacades';

  const loader = new T.TextureLoader();
  const cache = new Map();
  const disposables = [];

  const loadPair = (name, repeatX = 1, repeatY = 1) => {
    const key = `${name}:${repeatX}x${repeatY}`;
    if (cache.has(key)) return cache.get(key);
    const map = loader.load(`${basePath}/${name}_albedo.jpg${ver}`);
    map.colorSpace = T.SRGBColorSpace;
    const normalMap = loader.load(`${basePath}/${name}_normal.jpg${ver}`);
    if (repeatX !== 1 || repeatY !== 1) {
      for (const tx of [map, normalMap]) {
        tx.wrapS = T.RepeatWrapping;
        tx.wrapT = T.RepeatWrapping;
        tx.repeat.set(repeatX, repeatY);
      }
    }
    disposables.push(map, normalMap);
    const pair = { map, normalMap };
    cache.set(key, pair);
    return pair;
  };

  for (const spec of NOIR_FACADE_SPECS) {
    const { map, normalMap } = loadPair(spec.tex);
    const geo = new T.PlaneGeometry(spec.w, spec.h);
    const uMin = spec.uvUMin ?? 0;
    const uMax = spec.uvUMax ?? 1;
    const vMin = spec.uvVMin ?? 0;
    const vMax = spec.uvVMax ?? 1;
    if (uMin > 0 || uMax < 1 || vMin > 0 || vMax < 1) {
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        uv.setXY(i, uMin + u * (uMax - uMin), vMin + v * (vMax - vMin));
      }
      uv.needsUpdate = true;
    }
    const mat = new T.MeshStandardMaterial({
      map,
      normalMap,
      normalScale: new T.Vector2(spec.normalScale, spec.normalScale),
      roughness: 0.78,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.rotation.y = spec.rotY;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = `NoirFacade_${spec.id}`;
    group.add(mesh);
    disposables.push(geo, mat);
  }

  // 東西大通り（車道）へシームレス・アスファルト PBR（カラー＋法線）を敷設
  const roadPair = loadPair('asphalt', 12, 2);
  const roadGeo = new T.PlaneGeometry(57.0, 8.9);
  const roadUV=roadGeo.getAttribute("uv");
  for(let i=0;i<roadUV.count;i++)roadUV.setX(i,roadUV.getX(i)*57/64);
  roadGeo.rotateX(-Math.PI / 2);
  const roadMat = new T.MeshStandardMaterial({
    color: 0xdce2ee,
    map: roadPair.map,
    normalMap: roadPair.normalMap,
    normalScale: new T.Vector2(1.15, 1.15),
    roughness: 0.66,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMesh = new T.Mesh(roadGeo, roadMat);
  roadMesh.position.set(-3.5, 0.046, 3.2);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'NoirRoadAsphalt';
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  // 中央ダブルイエローライン（1 draw call）
  const lineMat = new T.MeshStandardMaterial({ color: 0xe5b94c, roughness: 0.72, metalness: 0.04 });
  const lineGeo1 = new T.PlaneGeometry(57.0, 0.14);
  lineGeo1.rotateX(-Math.PI / 2);
  const line1 = new T.Mesh(lineGeo1, lineMat);
  line1.position.set(-3.5, 0.051, 3.06);
  line1.receiveShadow = true;
  const line2 = new T.Mesh(lineGeo1, lineMat);
  line2.position.set(-3.5, 0.051, 3.34);
  line2.receiveShadow = true;
  group.add(line1, line2);
  disposables.push(lineGeo1, lineMat);

  parent.add(group);
  return {
    group,
    drawCalls: NOIR_FACADE_SPECS.length + 3,
    dispose() {
      parent.remove(group);
      for (const d of disposables) {
        if (typeof d.dispose === 'function') d.dispose();
      }
    },
  };
}
