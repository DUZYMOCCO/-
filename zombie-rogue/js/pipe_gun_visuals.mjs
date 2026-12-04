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

// Prop-local contacts in PipeRifle's glTF basis. Keep the neutral anchors
// paired with military_rifle_pose in the survivor baker.
export const PIPE_RIFLE_GRIP_OFFSET = Object.freeze([0, -.005, .005]);
const BUTTPLATE = [0, -.039, .341];
const FOREEND_WRIST = [-.018, -.037, -.230];

function createArmSupport(THREE, root, side) {
  const arm = root.getObjectByName(`Arm${side}`);
  const elbow = root.getObjectByName(`Elbow${side}`);
  const hand = root.getObjectByName(`Hand${side}`);
  if (!arm || !elbow || !hand) return null;
  const bones = [arm, elbow, hand];
  const baked = bones.map(() => new THREE.Quaternion());
  let solved = false;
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
  return {
    hand,
    reset() {
      if (!solved) return;
      bones.forEach((bone, i) => bone.quaternion.copy(baked[i]));
      solved = false;
    },
    solve(point, wristTilt) {
      arm.getWorldPosition(shoulder);
      elbow.getWorldPosition(joint);
      hand.getWorldPosition(wrist);
      hand.getWorldQuaternion(handBasis);
      if (wristTilt) handBasis.premultiply(wristTilt);
      const upper = shoulder.distanceTo(joint), lower = joint.distanceTo(wrist);
      const d = Math.max(Math.abs(upper - lower) + .001, Math.min(upper + lower - .001, point.distanceTo(shoulder)));
      axis.subVectors(point, shoulder).normalize();
      pole.subVectors(joint, shoulder).addScaledVector(axis, -pole.dot(axis));
      if (pole.lengthSq() < 1e-8 || axis.lengthSq() < .5) return;
      bones.forEach((bone, i) => baked[i].copy(bone.quaternion));
      solved = true;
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
    },
  };
}

export function createPipeGunSupport(THREE, root) {
  const chest = root.getObjectByName('Chest');
  const left = createArmSupport(THREE, root, 'L');
  const right = createArmSupport(THREE, root, 'R');
  if (!chest || !left || !right) return null;
  const revolverWrist = new THREE.Vector3(-.058, -.064, .012);
  const neutral = new THREE.Vector3(), pivot = new THREE.Vector3(), origin = new THREE.Vector3(), target = new THREE.Vector3();
  const aim = new THREE.Quaternion(), tilt = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  const base = new THREE.Quaternion(), leanQ = new THREE.Quaternion(), chestRest = new THREE.Quaternion();
  let leaning = false;
  return {
    reset() {
      left.reset();
      right.reset();
      if (leaning) chest.quaternion.copy(chestRest);
      leaning = false;
    },
    update(rig, rangedId, actorBasis) {
      if (rangedId !== 'pipe_shotgun') {
        left.solve(rig.localToWorld(target.copy(revolverWrist)));
        return;
      }
      // Pitch and recoil pivot at the baked buttplate. Re-seat the prop under
      // GunGrip after solving HandR so the choice of parent cannot move it.
      const socket = rig.parent;
      rig.getWorldQuaternion(aim);
      target.set(0, 0, -1).applyQuaternion(aim).applyQuaternion(inverse.copy(actorBasis).invert());
      const pitch = Math.atan2(target.y, Math.hypot(target.x, target.z));
      const lean = pitch - THREE.MathUtils.clamp(pitch, -.25, .55);
      base.copy(actorBasis);
      if (lean) {
        // At steep camera angles bring the upper body with the prop rather
        // than stretching the forward arm or losing the shoulder contact.
        target.set(1, 0, 0);
        base.multiply(leanQ.setFromAxisAngle(target, lean));
        chest.parent.getWorldQuaternion(inverse).invert();
        target.applyQuaternion(actorBasis).applyQuaternion(inverse);
        chestRest.copy(chest.quaternion);
        chest.quaternion.premultiply(leanQ.setFromAxisAngle(target, lean));
        leaning = true;
      }
      socket.getWorldPosition(neutral).add(target.fromArray(PIPE_RIFLE_GRIP_OFFSET).applyQuaternion(base));
      tilt.copy(aim).multiply(inverse.copy(base).invert());
      pivot.fromArray(BUTTPLATE).applyQuaternion(base).add(neutral);
      origin.fromArray(BUTTPLATE).applyQuaternion(aim).negate().add(pivot);
      right.hand.getWorldPosition(target).sub(pivot).applyQuaternion(tilt).add(pivot);
      right.solve(target, tilt);
      socket.getWorldQuaternion(inverse).invert();
      rig.quaternion.copy(inverse).multiply(aim);
      rig.position.copy(socket.worldToLocal(origin));
      left.solve(rig.localToWorld(target.fromArray(FOREEND_WRIST)), tilt);
    },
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
