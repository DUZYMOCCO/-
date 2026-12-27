// 非公開・独立試作「シオ道路→塩湖入口B：約57mの見える支道」の路面メッシュ。
// 既存の Batch（03_field/geometry.js）と、既存の構造物用 paint マテリアルだけを
// 使う。新しいマテリアル・シェーダ・テクスチャ・画像は作らない。
// 既定では無効で、enabled:true を明示したときだけ host.scene に 1 メッシュを足す。
// 既存の地形・道路・シェーダ・塩湖シーンには一切触れない（このモジュールは
// どの既存ページからも import されていない）。
import {Batch} from '../../03_field/geometry.js';
import {APPROACH_DESIGN, POLICY, buildVisibleRibbon, inspectApproach} from './approach-model.js';

const VERTEX = vertex => [vertex.x, vertex.y, vertex.z];

// モデルの路面データ（rows / strips / triangles）を、既存 Batch の頂点属性
// （position / normal / pigment / surface）へ写す。高さ・向きはモデルが
// 既存 heightAt から求めたものをそのまま使う。
export function buildApproachRibbonMesh(ribbon, paint) {
  if (!ribbon?.ok || !paint || !Array.isArray(ribbon.strips)) return null;
  const batch = new Batch();
  for (const strip of ribbon.strips) {
    for (const triangle of strip.triangles) {
      batch.face(strip.pigment, strip.surface, ...triangle.map(VERTEX));
    }
  }
  const mesh = batch.mesh(paint, '塩湖入口Bへの見える支道（隔離候補）');
  mesh.userData = Object.freeze({
    candidateId: APPROACH_DESIGN.id,
    enabledByDefault: false,
    length: ribbon.length,
    width: ribbon.width,
    lift: ribbon.lift,
    rowCount: ribbon.rowCount,
    columns: ribbon.columns,
    vertexCount: ribbon.vertexCount,
    triangleCount: ribbon.triangleCount,
    minTerrainMargin: ribbon.minTerrainMargin,
    source: '既存 heightAt + lift / 既存 Batch と既存 paint（新規美術なし）',
  });
  return mesh;
}

// 既定では何も足さない（null）。enabled:true の明示時だけ、既存構造物と同じ
// paint マテリアルを探して 1 メッシュを追加する。含められない場合は null。
export function installApproachRibbon(host, {enabled = false, ribbon = null, paint = null} = {}) {
  if (enabled !== true) return null;
  if (!host || !host.scene || typeof host.scene.add !== 'function') return null;
  const data = ribbon ?? (() => {
    const inspection = inspectApproach();
    if (!inspection.connected) return null;
    return buildVisibleRibbon(inspection.route, APPROACH_DESIGN.ribbon);
  })();
  const material = paint ?? host.scene.children?.find?.(object =>
    typeof object?.name === 'string' && object.name.startsWith('集落・廃構 '))?.material ?? null;
  const mesh = buildApproachRibbonMesh(data, material);
  if (!mesh) return null;
  host.scene.add(mesh);
  let installed = true;
  return Object.freeze({
    mesh,
    get installed() { return installed; },
    remove() {
      if (!installed) return;
      installed = false;
      if (typeof host.scene.remove === 'function') host.scene.remove(mesh);
    },
  });
}

export const RIBBON_POLICY = Object.freeze({
  enabledByDefault: POLICY.enabledByDefault,
  usesExistingBatch: true,
  usesExistingPaintMaterial: true,
  createsNewMaterial: false,
  createsNewTexture: false,
  createsNewImage: false,
});
