// muscle-detective/js/scene/stylized_trees.mjs
// スタイライズド・ノワール街路樹＆公園樹（ブロッコリー／わたあめ解消版）。
//
// 技法（メジャーゲームの確立手法）:
// 1) 根張り＋しなるテーパー主幹＋5主枝＋小枝分岐の立体樹幹（1 InstancedMesh）。
// 2) 透過アルファカットアウト（alphaTest: 0.42）の手描き多葉 CanvasTexture（256x256）を
//    貼った交差リーフカードを枝先へ 39 枚配置し、木漏れ日の隙間とギザギザ葉シルエットを実現。
// 3) Radial Normal Transfer（樹冠中心からの放射法線転写）＋樹冠上下 AO 頂点カラーにより、
//    カード継ぎ目を消しつつ夕陽・昼・月夜で立体的に陰影が落ちる。
// 4) iPhone 60fps 厳守: 4本まとめて 2 draw calls（幹1＋葉1）、葉は castShadow = false。

import { applyWorldV2Painterly } from '../world_v2/palette.mjs?v=32';

export const TREE_PLACEMENTS = Object.freeze([
  Object.freeze({ id: 'tree_park_sw', x: 15.8, y: 0.10, z: -4.5, rotY: 0.3, scale: 1.04 }),
  Object.freeze({ id: 'tree_park_se', x: 22.4, y: 0.10, z: -4.2, rotY: 2.1, scale: 0.96 }),
  Object.freeze({ id: 'tree_park_n', x: 18.2, y: 0.10, z: -8.5, rotY: 4.2, scale: 1.12 }),
  Object.freeze({ id: 'tree_west_street', x: -15.5, y: 0.16, z: -3.5, rotY: 1.2, scale: 0.92 }),
]);

export const TREE_DRAW_CALLS = 2; // 幹 InstancedMesh 1 + 葉カード InstancedMesh 1

/** 決定論的 PRNG（木ごとの形状・葉カード配置を毎回同一に保つ）。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 枝先クラスタの配置仕様を返す純関数（幹の枝先と葉カード群が正確に一致する）。 */
export function buildTreeBranchSpecs() {
  return [
    { az: 0.15, tilt: 0.68, startY: 2.05, len: 1.45, r0: 0.11, r1: 0.045 },
    { az: 1.38, tilt: 0.72, startY: 2.18, len: 1.50, r0: 0.105, r1: 0.042 },
    { az: 2.62, tilt: 0.64, startY: 2.12, len: 1.40, r0: 0.11, r1: 0.045 },
    { az: 3.92, tilt: 0.74, startY: 2.24, len: 1.52, r0: 0.10, r1: 0.040 },
    { az: 5.15, tilt: 0.66, startY: 2.08, len: 1.38, r0: 0.105, r1: 0.042 },
  ];
}

/** 透過アルファカットアウトの広葉樹リーフカードテクスチャ（256x256）。 */
export function createFoliageCardTexture(T) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  const rand = mulberry32(20261209);
  const cx = 128;
  const cy = 128;

  // 中心から細い小枝を数本描く
  ctx.strokeStyle = '#3d2f22';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const len = 55 + rand() * 35;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
    ctx.stroke();
  }

  // 48 枚の尖り葉っぱを明暗 4 階調でランダムに散らす（外周に隙間＝木漏れ日を残す）
  const palette = ['#2d562d', '#3a6c36', '#4a7f3e', '#5d9247', '#356032'];
  for (let i = 0; i < 52; i++) {
    const layer = i / 52;
    const a = rand() * Math.PI * 2;
    const dist = (0.12 + Math.pow(rand(), 0.72) * 0.74) * 108;
    const lx = cx + Math.cos(a) * dist;
    const ly = cy + Math.sin(a) * dist;
    const rx = 18 + rand() * 14;
    const ry = 9 + rand() * 7;
    const rot = a + (rand() - 0.5) * 0.9;

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = palette[Math.floor((layer * 0.6 + rand() * 0.4) * palette.length) % palette.length];
    ctx.beginPath();
    // 尖った広葉樹の葉シルエット
    ctx.moveTo(-rx, 0);
    ctx.quadraticCurveTo(0, -ry * 1.25, rx, 0);
    ctx.quadraticCurveTo(0, ry * 1.25, -rx, 0);
    ctx.closePath();
    ctx.fill();
    // 葉脈の微細なハイライト
    ctx.strokeStyle = 'rgba(185, 225, 130, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.7, 0);
    ctx.lineTo(rx * 0.75, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 複数パーツ（頂点カラー付き）を 1 つの BufferGeometry へマージする。 */
function mergeColorParts(T, parts) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const nVec = new T.Vector3();
  for (const { geo, color } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const uv = g.attributes.uv;
    const colAttr = g.attributes.color;
    const fallback = new T.Color(color ?? 0xffffff);
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      nVec.set(nor.getX(i), nor.getY(i), nor.getZ(i)).normalize();
      normals.push(nVec.x, nVec.y, nVec.z);
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
      if (colAttr) colors.push(colAttr.getX(i), colAttr.getY(i), colAttr.getZ(i));
      else colors.push(fallback.r, fallback.g, fallback.b);
    }
    g.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  out.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  out.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return out;
}

/** 始点 a から終点 b へテーパー付き円柱（枝・幹セグメント）を生成する。 */
function buildTaperedSegment(T, a, b, rBottom, rTop, segs = 7) {
  const dir = new T.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new T.CylinderGeometry(rTop, rBottom, len, segs, 1, false);
  const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
  const mid = new T.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const m = new T.Matrix4().compose(mid, q, new T.Vector3(1, 1, 1));
  geo.applyMatrix4(m);
  return geo;
}

/** 根張り・しなる主幹・5 主枝・10 小枝を統合した樹幹ジオメトリと枝先座標群を返す。 */
function buildTrunkAndTips(T) {
  const parts = [];
  const tips = [];

  // 根張り（4 方向へ地面に広がる太い根）
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    const p0 = new T.Vector3(Math.cos(a) * 0.10, 0.42, Math.sin(a) * 0.10);
    const p1 = new T.Vector3(Math.cos(a) * 0.44, -0.02, Math.sin(a) * 0.44);
    parts.push({ geo: buildTaperedSegment(T, p0, p1, 0.12, 0.055, 6), color: 0x3b2a1f });
  }

  // 主幹（3 セグメントでわずかに自然なしなりを作る）
  const trunkPts = [
    new T.Vector3(0.00, 0.00, 0.00),
    new T.Vector3(0.04, 0.90, -0.02),
    new T.Vector3(-0.02, 1.85, 0.03),
    new T.Vector3(0.01, 2.75, 0.00),
  ];
  const trunkRadii = [0.24, 0.19, 0.15, 0.095];
  const trunkCols = [0x3f2e22, 0x4c3728, 0x57402f];
  for (let i = 0; i < trunkPts.length - 1; i++) {
    parts.push({
      geo: buildTaperedSegment(T, trunkPts[i], trunkPts[i + 1], trunkRadii[i], trunkRadii[i + 1], 8),
      color: trunkCols[i],
    });
  }
  tips.push({ pos: new T.Vector3(0.0, 3.35, 0.0), scale: 1.55 });

  // 5 本の主枝 ＋ 各 2 本の小枝分岐
  const specs = buildTreeBranchSpecs();
  for (const sp of specs) {
    const pStart = new T.Vector3(0, sp.startY, 0);
    const dx = Math.cos(sp.az) * Math.sin(sp.tilt);
    const dy = Math.cos(sp.tilt);
    const dz = Math.sin(sp.az) * Math.sin(sp.tilt);
    const pMid = new T.Vector3(
      pStart.x + dx * sp.len * 0.62,
      pStart.y + dy * sp.len * 0.62,
      pStart.z + dz * sp.len * 0.62,
    );
    const pEnd = new T.Vector3(
      pStart.x + dx * sp.len,
      pStart.y + dy * sp.len,
      pStart.z + dz * sp.len,
    );
    parts.push({ geo: buildTaperedSegment(T, pStart, pEnd, sp.r0, sp.r1, 6), color: 0x563f2e });
    tips.push({ pos: pEnd.clone(), scale: 1.38 });

    // 左右に分かれる小枝 2 本
    for (const side of [-1, 1]) {
      const subAz = sp.az + side * 0.55;
      const subTilt = sp.tilt + (side > 0 ? 0.12 : -0.15);
      const subLen = sp.len * 0.58;
      const pSub = new T.Vector3(
        pMid.x + Math.cos(subAz) * Math.sin(subTilt) * subLen,
        pMid.y + Math.cos(subTilt) * subLen,
        pMid.z + Math.sin(subAz) * Math.sin(subTilt) * subLen,
      );
      parts.push({ geo: buildTaperedSegment(T, pMid, pSub, sp.r0 * 0.62, 0.025, 5), color: 0x624936 });
      tips.push({ pos: pSub, scale: 1.18 });
    }
  }

  const trunkGeo = mergeColorParts(T, parts);
  for (const p of parts) p.geo.dispose();
  return { trunkGeo, tips };
}

/**
 * 枝先ごとに 3 枚の交差リーフカードを配置し、Radial Normal Transfer（放射法線転写）と
 * 樹冠上下 AO 頂点カラーを焼き込んだ 1 つの樹冠ジオメトリを生成する。
 */
function buildCanopyLeafCards(T, tips) {
  const rand = mulberry32(987654);
  const center = new T.Vector3(0, 3.15, 0);
  const parts = [];
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const s = new T.Vector3();
  const v = new T.Vector3();

  for (const tip of tips) {
    // 各枝先へ 3 枚の交差カード（水平寄り・斜め左右）を配置
    const cardAngles = [
      [0.35 + (rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.4],
      [-0.45 + (rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.4],
      [1.15 + (rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.4],
    ];
    for (const [rx, ry, rz] of cardAngles) {
      const card = new T.PlaneGeometry(tip.scale, tip.scale);
      e.set(rx, ry, rz);
      q.setFromEuler(e);
      const jitter = new T.Vector3(
        (rand() - 0.5) * 0.32,
        (rand() - 0.5) * 0.24,
        (rand() - 0.5) * 0.32,
      );
      s.set(1, 1, 1);
      m.compose(tip.pos.clone().add(jitter), q, s);
      card.applyMatrix4(m);

      // Radial Normal Transfer + 樹冠上下の AO 頂点カラー
      const pos = card.attributes.position;
      const nor = card.attributes.normal;
      const colArr = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        const radial = v.clone().sub(center).normalize();
        // 少し上向きにバイアスして夕陽・昼の空光を美しく受ける
        radial.y = Math.min(1, radial.y + 0.25);
        radial.normalize();
        nor.setXYZ(i, radial.x, radial.y, radial.z);

        // 下部は深い緑陰、上部は暖かみのある明るさ
        const hNorm = Math.max(0, Math.min(1, (v.y - 2.1) / 2.3));
        const shade = 0.62 + hNorm * 0.46;
        colArr[i * 3] = shade * 0.96;
        colArr[i * 3 + 1] = shade * 1.04;
        colArr[i * 3 + 2] = shade * 0.88;
      }
      card.setAttribute('color', new T.BufferAttribute(colArr, 3));
      parts.push({ geo: card });
    }
  }

  const canopyGeo = mergeColorParts(T, parts);
  for (const p of parts) p.geo.dispose();
  return canopyGeo;
}


// Adapt the original forest's translucent leaf approach to the city's existing
// sky + sun. Both faces share an ambient floor, so large cards do not flash
// from yellow to black at their normals, while the actual atlas stays visible.
function addTreeLightResponse(mat,uniforms,leaf){
  if(!uniforms)return;
  const old=mat.onBeforeCompile,key=mat.customProgramCacheKey();
  mat.onBeforeCompile=(prog,renderer)=>{
    old.call(mat,prog,renderer);
    const code=leaf ? `
      vec3 treeView=normalize(cameraPosition-vV2WPos);
      float treeThrough=smoothstep(.04,.94,dot(-treeView,normalize(uV2SunDir)));
      float treeDay=1.0-clamp(uV2Night,0.0,1.0)*.92;
      float treeGold=smoothstep(.15,.72,1.0-uV2SunCol.b);
      float leafLum=dot(diffuseColor.rgb,vec3(.26,.61,.13));
      vec3 treeFill=diffuseColor.rgb*vec3(.46,.68,.30)+vec3(.022,.034,.013)*sqrt(leafLum);
      vec3 leafWarm=mix(vec3(.42,.57,.24),vec3(.71,.48,.12),treeGold);
      vec3 treeTrans=sqrt(max(vec3(.001),diffuseColor.rgb))*leafWarm*uV2SunCol*.19
         *(.16+.84*treeThrough)*treeDay;
      gl_FragColor.rgb=mix(gl_FragColor.rgb,max(gl_FragColor.rgb,treeFill),treeDay*.83)+treeTrans;
    ` : `
      gl_FragColor.rgb+=diffuseColor.rgb*vec3(.20,.155,.106)*(1.0-uV2Night*.86);
    `;
    prog.fragmentShader=prog.fragmentShader.replace('#include <tonemapping_fragment>',code+'\n#include <tonemapping_fragment>');
  };
  mat.customProgramCacheKey=()=>key+(leaf?'|botanical-transmittance-v1':'|botanical-bark-fill-v1');
  mat.needsUpdate=true;
}

export const CITY_BOTANICAL_TREE_PACK = './assets/models/city_botanical_trees.glb?v=29';

export async function loadCityBotanicalTrees(T, Loader) {
  const gltf = await new Loader().loadAsync(CITY_BOTANICAL_TREE_PACK);
  const names = ['TreeBroadleaf_Trunk','TreeBroadleaf_Leaves','TreeBirch_Trunk','TreeBirch_Leaves'];
  const m = names.map(k => gltf.scene.getObjectByName(k));
  if (!m.every(o => o?.isMesh && o.geometry.index && o.geometry.attributes.uv && o.material.map)) {
    throw new Error('missing botanical tree channels; retaining existing trees');
  }
  return { broadleaf:m.slice(0,2), birch:m.slice(2,4) };
}

function chooseSpecies(tr) {
  return /north_b|east_b|south_b|park_n|west_street/.test(tr.id) ? 'birch' : 'broadleaf';
}

// Merge spatially by park/street district, not by species: two submissions
// per active grove and no duplication of the source sampler or texture.
function makeBotanicalBatch(T,list,pack,part) {
  const xyz=[],norm=[],uv=[],cl=[],indices=[];
  const m=new T.Matrix4(),nmat=new T.Matrix3();
  const off=new T.Vector3(),scale=new T.Vector3(),v=new T.Vector3(),n=new T.Vector3();
  const q=new T.Quaternion(),Y=new T.Vector3(0,1,0);
  for(const tr of list){
    const name=chooseSpecies(tr), broadleaf=name==='broadleaf';
    const source=pack[name][part].geometry;
    const a=source.attributes, rand=mulberry32([...tr.id].reduce((v,c)=>Math.imul(v,31)+c.charCodeAt(0),103));
    const sc=tr.scale??1;
    const street=!tr.id.startsWith('lake_');
    // Keep the trunk exactly where it was, with species/space-appropriate silhouettes.
    const w=(broadleaf?(street ? .301 : .356):.392)*sc;
    scale.set(w*(.91+.17*rand()),(broadleaf ? .553 : .450)*sc,w*(.91+.21*rand()));
    q.setFromAxisAngle(Y,tr.rotY??0);
    off.set(tr.x,tr.y??.10,tr.z);
    m.compose(off,q,scale);nmat.getNormalMatrix(m);
    const base=xyz.length/3, leaf=part===1;
    const tone=.85+.15*rand();
    for(let i=0;i<a.position.count;i++){
      v.fromBufferAttribute(a.position,i).applyMatrix4(m);
      n.fromBufferAttribute(a.normal,i).applyNormalMatrix(nmat);
      xyz.push(v.x,v.y,v.z);norm.push(n.x,n.y,n.z);uv.push(a.uv.getX(i),a.uv.getY(i));
      const r=a.color?.getX(i)??1,g=a.color?.getY(i)??1,b=a.color?.getZ(i)??1;
      const o=leaf ? .57 : .81;
      cl.push((o+(1-o)*r)*tone,(o+(1-o)*g)*tone,(o+(1-o)*b)*tone);
    }
    for(let i=0;i<source.index.count;i++)indices.push(base+source.index.getX(i));
  }
  const out=new T.BufferGeometry();
  out.setIndex(indices);
  for (const [k,a,n] of [['position',xyz,3],['normal',norm,3],['uv',uv,2],['color',cl,3]])
    out.setAttribute(k,new T.Float32BufferAttribute(a,n));
  out.computeBoundingSphere();
  return out;
}
/**
 * パンプアップ・シティ第1街区の街路樹＆公園樹を InstancedMesh 2 本（2 draw calls）で生成する。
 */
export function createStylizedTrees(T, parent, worldV2Uniforms, placements = TREE_PLACEMENTS) {
  if (!T || !parent) return null;
  const list = Array.isArray(placements) && placements.length ? placements : TREE_PLACEMENTS;
  const group = new T.Group();
  group.name = 'StylizedNoirTrees';
  const disposables = [];

  const { trunkGeo, tips } = buildTrunkAndTips(T);
  const canopyGeo = buildCanopyLeafCards(T, tips);
  const leafTex = createFoliageCardTexture(T);
  disposables.push(trunkGeo, canopyGeo);
  if (leafTex) disposables.push(leafTex);

  const trunkMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });
  const canopyMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: leafTex,
    alphaTest: 0.42,
    roughness: 0.86,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  if (worldV2Uniforms) {
    applyWorldV2Painterly(trunkMat, worldV2Uniforms, { tag: 'tree-trunk', rimScale: 0.6 });
    applyWorldV2Painterly(canopyMat, worldV2Uniforms, { tag: 'tree-canopy', rimScale: 0.8 });
  }
  disposables.push(trunkMat, canopyMat);

  const trunkMesh = new T.InstancedMesh(trunkGeo, trunkMat, list.length);
  const canopyMesh = new T.InstancedMesh(canopyGeo, canopyMat, list.length);
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const p = new T.Vector3();
  const s = new T.Vector3();

  list.forEach((tr, i) => {
    const sc = Number.isFinite(tr.scale) ? tr.scale : 1;
    e.set(0, tr.rotY || 0, 0);
    q.setFromEuler(e);
    p.set(tr.x, tr.y ?? 0.10, tr.z);
    s.set(sc, sc, sc);
    m.compose(p, q, s);
    trunkMesh.setMatrixAt(i, m);
    canopyMesh.setMatrixAt(i, m);
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;

  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  trunkMesh.frustumCulled = false;

  // iPhone 厳守ルール #3: 葉メッシュは castShadow = false
  canopyMesh.castShadow = false;
  canopyMesh.receiveShadow = true;
  canopyMesh.frustumCulled = false;

  group.add(trunkMesh, canopyMesh);
  parent.add(group);
  let disposed=false, upgrade=null;
  function upgradeFromForest(pack){
    if(disposed || upgrade || !pack?.broadleaf || !pack?.birch) return false;
    const trunk=makeBotanicalBatch(T,list,pack,0);
    const leaves=makeBotanicalBatch(T,list,pack,1);
    const bark=pack.broadleaf[0].material.clone();
    const leaf=pack.broadleaf[1].material.clone();
    bark.vertexColors=true;
    leaf.vertexColors=true;leaf.transparent=false;leaf.alphaTest=.385;leaf.side=T.DoubleSide;
    leaf.color.setHex(0xf7f3db);
    if(worldV2Uniforms){
      applyWorldV2Painterly(bark,worldV2Uniforms,{tag:'botanical-trunk',rimScale:.36,shadowLift:.72});
      applyWorldV2Painterly(leaf,worldV2Uniforms,{tag:'botanical-leaves',rimScale:.55,shadowLift:.68});
    }
    addTreeLightResponse(bark,worldV2Uniforms,false);
    addTreeLightResponse(leaf,worldV2Uniforms,true);
    const a=new T.Mesh(trunk,bark),b=new T.Mesh(leaves,leaf);
    a.name='Botanical trunks';a.castShadow=true;a.receiveShadow=true;
    b.name='Botanical clustered leaves';b.receiveShadow=true;b.castShadow=false;
    group.add(a,b);
    trunkMesh.visible=false;canopyMesh.visible=false;
    disposables.push(trunk,leaves,bark,leaf);
    upgrade={trees:list.length,triangles:(trunk.index.count+leaves.index.count)/3,draws:2};
    return true;
  }
  return {
    group,
    drawCalls: TREE_DRAW_CALLS,
    upgradeFromForest,
    get botanical(){return upgrade;},
    dispose() {
      if(disposed)return;
      disposed=true;
      group.removeFromParent();
      trunkMesh.dispose?.();
      canopyMesh.dispose?.();
      for (const d of disposables) d?.dispose?.();
    },
  };
}
