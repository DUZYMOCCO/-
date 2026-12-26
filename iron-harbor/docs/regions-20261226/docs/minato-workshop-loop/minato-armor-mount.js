// 非公開試作: 工房で確定した装甲を既存の実3D車体へ付けたままにするための
// 純粋な取り付け計画。形は 05_art/cart.js の既存 shellBatch（車体の子メッシュ
// '甲殻装甲'）をそのまま使い、新しい美術・テクスチャ・音・保存は持たない。
// No DOM, clock, random, storage, network. The only import is the pure model.
import {ARMOR_PART} from './minato-armor-model.js';

export const VEHICLE_MOUNT = Object.freeze({
  vehicle: 'cart',
  vehicleRoot: '鴎 / ground -Z',
  parent: '車枠',
  armorLayer: '甲殻装甲',
  armorSource: '05_art/cart.js: shellBatch',
  // Car-local frame (same as cart.js): front is -Z, up is +Y, right is +X.
  localAxis: Object.freeze({
    right: Object.freeze([1, 0, 0]),
    up: Object.freeze([0, 1, 0]),
    front: Object.freeze([0, 0, -1]),
  }),
  // Existing shell plate faces and their seam directions, all car-local.
  // They are children of the car body, so both follow the car every frame.
  plates: Object.freeze([
    Object.freeze({id: 'left-hull', face: Object.freeze([-1, 0, 0]), seam: Object.freeze([0, 0, 1])}),
    Object.freeze({id: 'right-hull', face: Object.freeze([1, 0, 0]), seam: Object.freeze([0, 0, 1])}),
    Object.freeze({id: 'rear', face: Object.freeze([0, 0, 1]), seam: Object.freeze([0, 1, 0])}),
    Object.freeze({id: 'roof', face: Object.freeze([0, 1, 0]), seam: Object.freeze([1, 0, 0])}),
  ]),
  groundOffset: 0.02,
});

// Reads only the existing trial snapshot. The 3D car starts bare; a tentative
// placement (仮置き) stays bare; only a confirmed, single armor (receipt
// consumed once) turns the existing 甲殻装甲 mesh on. Cancelling the tentative
// placement or closing the workshop view returns/stays bare.
export function vehicleArmorPlan(snapshot) {
  const s = snapshot || {};
  const confirmed = s.diagram?.confirmed === true &&
    s.armorCount === 1 &&
    s.armor?.part === ARMOR_PART.id &&
    s.receipt?.consumed === 1;
  const staged = s.staged === true;
  return {
    vehicle: VEHICLE_MOUNT.vehicle,
    vehicleVisible: true,
    armor: confirmed ? ARMOR_PART.id : 'bare',
    armorVisible: confirmed,
    layer: VEHICLE_MOUNT.armorLayer,
    parent: VEHICLE_MOUNT.parent,
    reason: confirmed ? 'confirmed' : staged ? 'staged-not-confirmed' : 'bare',
  };
}

// Display pose of the prototype car. cart.js front is -Z and the existing field
// car uses rotation.y = -heading, so the body and its armor plates turn together.
export function vehiclePose(position, groundY = 0) {
  const p = position || {};
  const heading = Number.isFinite(p.heading) ? p.heading : 0;
  return {
    x: Number.isFinite(p.x) ? p.x : 0,
    y: (Number.isFinite(groundY) ? groundY : 0) + VEHICLE_MOUNT.groundOffset,
    z: Number.isFinite(p.z) ? p.z : 0,
    heading,
    rotationY: -heading,
  };
}

// Rotate a car-local direction by the car's yaw (three.js Ry convention) so
// tests can compare the mounted seam/face directions against the car frame.
export function followYaw(vector, rotationY) {
  const [x = 0, y = 0, z = 0] = vector || [];
  const c = Math.cos(rotationY), s = Math.sin(rotationY);
  return [x * c + z * s, y, -x * s + z * c];
}
