import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import {
  HORIZON_PARALLAX_LAYERS,
  createWorldV2HorizonParallax,
} from '../js/world_v2/horizon_parallax.mjs';

test('3-layer parallax horizon fits inside camera.far=160 and orders behind foreground & ahead of sky dome', () => {
  assert.equal(HORIZON_PARALLAX_LAYERS.length, 3);
  for (let i = 0; i < HORIZON_PARALLAX_LAYERS.length; i++) {
    const layer = HORIZON_PARALLAX_LAYERS[i];
    assert.ok(layer.radius < 158 && layer.radius > 120, `${layer.id} radius ${layer.radius}`);
    assert.ok(layer.renderOrder > -1000 && layer.renderOrder < 0, `${layer.id} renderOrder ${layer.renderOrder}`);
    if (i > 0) {
      const prev = HORIZON_PARALLAX_LAYERS[i - 1];
      assert.ok(layer.radius < prev.radius, 'nearer layer has smaller radius');
      assert.ok(layer.parallax > prev.parallax, 'nearer layer scrolls faster (parallax)');
      assert.ok(layer.renderOrder > prev.renderOrder, 'nearer layer renders after farther layer');
    }
  }
});

test('createWorldV2HorizonParallax mounts 3 draw calls, tracks player/time-of-day, and disposes cleanly', () => {
  const parent = new THREE.Group();
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0.7, 0.4, -0.5).normalize() },
    uFogColor: { value: new THREE.Color(0xe6dfd0) },
  };
  const vis = createWorldV2HorizonParallax(THREE, parent, uniforms);
  assert.ok(vis);
  assert.equal(vis.meshes.length, 3);
  assert.equal(parent.children.length, 1);

  for (const { mesh } of vis.meshes) {
    assert.equal(mesh.material.depthWrite, false);
    assert.equal(mesh.material.depthTest, true);
    assert.equal(mesh.material.transparent, true);
    assert.equal(mesh.material.fog, false);
    assert.equal(mesh.frustumCulled, false);
  }

  vis.update(0.016, { hour: 17.5, night: 0.1 }, { x: 42, y: 2, z: -18 }, { position: { x: 40, y: 4, z: -15 } });
  assert.equal(vis.group.position.x, 40);
  assert.equal(vis.group.position.z, -15);
  const u = vis.meshes[0].mesh.material.uniforms;
  assert.equal(u.uPlayerXZ.value.x, 42);
  assert.equal(u.uPlayerXZ.value.y, -18);
  assert.ok(u.uSunset.value > 0.7, 'sunset tone rises at 17:30');

  vis.dispose();
  assert.equal(parent.children.length, 0);
  // Double-dispose is safe
  vis.dispose();
});
