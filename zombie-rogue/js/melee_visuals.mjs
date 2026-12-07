import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { applyHeightFog } from './render_profile.mjs?v=113';

// The centre of the wrapped handle is the origin. Every weapon extends down -Z.
export function buildMeleeVisuals(THREE) {
  const material = applyHeightFog(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .67, metalness: .11 }));
  const vertices = [];
  const base = new THREE.Color(), varied = new THREE.Color();

  function add(geometry, color, grain = .07) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    part.deleteAttribute('uv');
    const pos = part.attributes.position;
    const rgb = new Float32Array(pos.count * 3);
    base.setHex(color);
    for (let i = 0; i < pos.count; i++) {
      const shade = 1 + grain * Math.sin(187 * pos.getX(i) + 431 * pos.getY(i) + 21 * pos.getZ(i))
        + grain * .7 * Math.sin(88 * pos.getZ(i) - 135 * pos.getY(i));
      varied.copy(base).multiplyScalar(shade).toArray(rgb, 3 * i);
    }
    part.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    vertices.push(part);
  }

  function lathe(profile, color, grain, sides = 10) {
    const points = profile.map(([along, radius]) => new THREE.Vector2(radius, along));
    add(new THREE.LatheGeometry(points, sides).rotateX(-Math.PI / 2), color, grain);
  }

  function finish(id) {
    const geometry = mergeGeometries(vertices);
    for (const source of vertices) source.dispose();
    vertices.length = 0;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Melee weapon ${id}`;
    mesh.visible = false;
    return mesh;
  }

  function wrappedGrip(length, radius, tone, spiralTone) {
    lathe([[-length / 2, 0], [-length / 2, radius], [length / 2, radius], [length / 2, 0]], tone, .17);
    for (let z = -length * .4; z < length * .46; z += .022) {
      const band = new THREE.TorusGeometry(radius, .0013, 3, 10).rotateY(.13).translate(0, 0, z);
      add(band, spiralTone, .1);
    }
  }

  lathe([[-.12, 0], [-.12, .022], [.08, .021], [.24, .028], [.42, .023], [.57, .035], [.72, .029], [.74, 0]], 0x775138, .23, 8);
  add(new THREE.CylinderGeometry(.008, .014, .09, 6).rotateZ(-.7).translate(0.021, .034, -.49), 0x674532, .18);
  wrappedGrip(.18, .024, 0x53503f, 0x685d4d);
  const stick = finish('stick');

  lathe([[-.145, 0], [-.145, .029], [-.12, .029], [-.106, .017], [.13, .018], [.42, .034], [.68, .046], [.77, .048], [.79, .039], [.79, 0]], 0x8c5f3e, .17);
  wrappedGrip(.225, .023, 0x3b3939, 0x53514c);
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4, z = -.48 - i * .039;
    const nail = new THREE.CylinderGeometry(.004, .006, .104, 5).rotateZ(Math.PI / 2).rotateY(a).translate(0, 0, z);
    add(nail, i % 2 ? 0x777874 : 0x9b9c94);
  }
  const bat = finish('bat');

  lathe([[-.12, 0], [-.12, .024], [.20, .022], [.62, .021], [.83, .017], [.9, 0]], 0x7c5841, .17);
  wrappedGrip(.24, .028, 0x464b45, 0x616055);
  add(new THREE.CylinderGeometry(.076, .079, .23, 8).translate(0, 0, -.83), 0x575e61, .18);
  for (const sign of [-1, 1]) {
    add(new THREE.CylinderGeometry(.085, .085, .028, 8).translate(0, sign * .115, -.83), 0x767b7b);
  }
  const hammer = finish('hammer');

  lathe([[-.16, 0], [-.16, .023], [.141, .025], [.141, 0]], 0x52453e, .1);
  wrappedGrip(.26, .026, 0x403536, 0x67534e);
  add(new THREE.CylinderGeometry(.062, .058, .017, 14).rotateX(Math.PI / 2).translate(0, 0, -.138), 0x866b43);
  const blade = new THREE.Shape();
  blade.moveTo(-.026, .147);
  blade.lineTo(.023, .147);
  blade.quadraticCurveTo(.021, .64, .083, 1.02);
  blade.lineTo(.061, 1.08);
  blade.quadraticCurveTo(-.026, .72, -.026, .147);
  add(new THREE.ExtrudeGeometry(blade, { depth: .008, bevelEnabled: true, bevelSize: .003, bevelThickness: .0016, bevelSegments: 1, curveSegments: 6 })
    .rotateX(-Math.PI / 2).translate(0, -.004, 0), 0xa9b0b0);
  const katana = finish('katana');

  const meshes = { stick, bat, hammer, katana };
  return {
    meshes,
    dispose() {
      for (const mesh of Object.values(meshes)) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
      material.dispose();
    },
  };
}

// A short strip follows the actual weapon, using fading samples of its tip and lower blade.
export function createMeleeTrail(THREE, scene) {
  const length = 8;
  const history = Array.from({ length }, () => ({ near: new THREE.Vector3(), end: new THREE.Vector3(), age: 0 }));
  const position = new THREE.BufferAttribute(new Float32Array(length * 6), 3).setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.BufferAttribute(new Float32Array(length * 8), 4).setUsage(THREE.DynamicDrawUsage);
  const indices = [];
  for (let i = 0; i < length - 1; i++) {
    const j = i * 2;
    indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Right-hand weapon trail';
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  let head = -1, count = 0, lastStep = -1, lastProgress = 0, previousWeapon = null;

  function reset() { head = -1; count = 0; mesh.visible = false; }

  return {
    update(dt, weapon, combo) {
      if (!weapon || !combo?.swinging || combo.progress < (combo.trailFrom ?? .3) || combo.progress > .79) { reset(); return; }
      if (weapon !== previousWeapon || combo.step !== lastStep || combo.progress < lastProgress) reset();
      previousWeapon = weapon;
      lastStep = combo.step;
      lastProgress = combo.progress;
      for (const sample of history) sample.age += dt;

      weapon.updateWorldMatrix(true, false);
      if (!weapon.geometry.boundingBox) weapon.geometry.computeBoundingBox();
      const reach = weapon.geometry.boundingBox.min.z;
      const sample = history[head = (head + 1) % length];
      sample.end.set(0, 0, reach).applyMatrix4(weapon.matrixWorld);
      sample.near.set(0, 0, reach * .74).applyMatrix4(weapon.matrixWorld);
      sample.age = 0;
      count = Math.min(count + 1, length);

      for (let i = 0; i < count; i++) {
        const p = history[(head - i + length) % length];
        const alpha = Math.max(0, 1 - p.age / .086) * Math.sin(Math.PI * (i + .5) / length);
        position.setXYZ(i * 2, p.near.x, p.near.y, p.near.z);
        position.setXYZ(i * 2 + 1, p.end.x, p.end.y, p.end.z);
        color.setXYZW(i * 2, .86, .59, .36, 0);
        color.setXYZW(i * 2 + 1, 1, .83, .6, alpha * .36);
      }
      geometry.setDrawRange(0, (count - 1) * 6);
      position.needsUpdate = color.needsUpdate = true;
      mesh.visible = count > 1;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
