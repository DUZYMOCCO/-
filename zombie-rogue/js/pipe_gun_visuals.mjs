import { GLTFLoader } from '../vendor/GLTFLoader.js';

const ASSET = new URL('../assets/models/pipe_guns.glb', import.meta.url);
const MODELS = {
  pipe_pistol: { name: 'PipeRevolver', marker: 'Muzzle_Revolver', engineId: 'pistol' },
  pipe_shotgun: { name: 'PipeRifle', marker: 'Muzzle_Rifle', engineId: 'shotgun' },
};

export function createPipeGunVisuals(scene) {
  const geometries = new Set();
  const materials = new Set();
  scene.traverse((obj) => {
    if (!obj.isMesh) return;
    geometries.add(obj.geometry);
    for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(mat);
  });
  const models = new Map();
  for (const [id, { name, marker, engineId }] of Object.entries(MODELS)) {
    const model = scene.getObjectByName(name);
    if (!model) continue;
    model.visible = false;
    const muzzle = model.getObjectByName(marker);
    if (!muzzle) continue;
    models.set(id, { model, muzzle, engineId });
  }
  let stock, active, muzzleRest;
  let disposed = false;

  function clear() {
    if (!active) return;
    active.model.visible = false;
    stock.muzzle.position.copy(muzzleRest);
    active = stock = muzzleRest = null;
  }

  return {
    root: scene,
    // The stock rig remains in the scene graph for its animation and FX anchors.
    // Only rendering is switched; firing and collision still belong to the host.
    sync(rangedId, engineId, weapon) {
      if (disposed) return false;
      const next = models.get(rangedId);
      if (next === active && weapon === stock && next?.engineId === engineId) return true;
      clear();
      if (!next || next.engineId !== engineId || !weapon?.muzzle) return false;
      active = next;
      stock = weapon;
      muzzleRest = stock.muzzle.position.clone();
      stock.muzzle.position.copy(next.muzzle.position);
      next.model.visible = true;
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clear();
      scene.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

// Seat the off-hand below the revolver grip or the rifle fore-end in GunAim
// while preserving the baked arm lengths, elbow bend plane and wrist rotation.
export function createPipeGunSupport(THREE, root) {
  const arm = root.getObjectByName('ArmL');
  const elbow = root.getObjectByName('ElbowL');
  const hand = root.getObjectByName('HandL');
  if (!arm || !elbow || !hand) return null;
  const revolverWrist = new THREE.Vector3(-.058, -.064, .012);
  const rifleWrist = new THREE.Vector3(-.048, -.044, -.175);
  const shoulder = new THREE.Vector3(), joint = new THREE.Vector3(), wrist = new THREE.Vector3();
  const target = new THREE.Vector3(), axis = new THREE.Vector3(), pole = new THREE.Vector3();
  const bend = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
  const handBasis = new THREE.Quaternion(), parentBasis = new THREE.Quaternion(), delta = new THREE.Quaternion();
  const turn = (bone, start, before, after) => {
    bone.parent.getWorldQuaternion(parentBasis);
    from.subVectors(before, start).normalize();
    to.subVectors(after, start).normalize();
    delta.setFromUnitVectors(from, to).multiply(parentBasis);
    bone.quaternion.premultiply(delta.premultiply(parentBasis.invert()));
  };
  return (rig, rangedId) => {
    arm.getWorldPosition(shoulder);
    elbow.getWorldPosition(joint);
    hand.getWorldPosition(wrist);
    hand.getWorldQuaternion(handBasis);
    rig.localToWorld(target.copy(rangedId === 'pipe_shotgun' ? rifleWrist : revolverWrist));
    const upper = shoulder.distanceTo(joint), lower = joint.distanceTo(wrist);
    const d = Math.max(Math.abs(upper - lower) + .001, Math.min(upper + lower - .001, target.distanceTo(shoulder)));
    axis.subVectors(target, shoulder).normalize();
    pole.subVectors(joint, shoulder).addScaledVector(axis, -pole.dot(axis));
    if (pole.lengthSq() < 1e-8 || axis.lengthSq() < .5) return;
    pole.normalize();
    const along = (upper * upper - lower * lower + d * d) / (2 * d);
    bend.copy(shoulder).addScaledVector(axis, along)
      .addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
    turn(arm, shoulder, joint, bend);
    elbow.getWorldPosition(joint);
    hand.getWorldPosition(wrist);
    target.copy(shoulder).addScaledVector(axis, d);
    turn(elbow, joint, wrist, target);
    elbow.getWorldQuaternion(parentBasis);
    hand.quaternion.copy(parentBasis).invert().multiply(handBasis);
  };
}

export async function loadPipeGunVisuals() {
  try {
    const { scene } = await new GLTFLoader().loadAsync(ASSET.href);
    return createPipeGunVisuals(scene);
  } catch (error) {
    console.warn('[zombie-rogue] Pipe gun GLB unavailable', error);
    return null;
  }
}
