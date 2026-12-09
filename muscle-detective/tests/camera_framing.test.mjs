import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_OCCLUDERS,
  OFFICE_SIGN_AABB,
  firstOcclusion,
  resolveCameraOcclusion,
} from '../js/scene/camera_spring_arm.mjs';
import {
  CINEMA_CAMERA_MIN_HEIGHT,
  CINEMA_ANGLES,
  computeCinemaCameraPose,
  pairSamplePoints,
  projectToNDC,
  ropeCrossingPoint,
} from '../js/combat/cinema_camera.mjs';

test('camera_spring_arm: 事務所側へカメラを回した際の看板・まぐさ遮蔽を回避しクリア位置を返す', () => {
  const headLook = { x: 2.2, y: 0.16 + 1.85, z: -4.2 };
  const desiredBehindWall = { x: 2.2, y: 3.36, z: -9.25 };
  const hit = firstOcclusion(headLook, desiredBehindWall, CAMERA_OCCLUDERS);
  assert.ok(hit, '理想カメラ位置は建物・まぐさによって遮蔽されるはず');
  const res = resolveCameraOcclusion(headLook, desiredBehindWall, CAMERA_OCCLUDERS);
  assert.equal(res.mode, 'yaw');
  assert.equal(firstOcclusion(headLook, res.pos, CAMERA_OCCLUDERS), null, '回避後は遮蔽なし');
  // preferYawDeg キャッシュも正しく動作する
  const cached = resolveCameraOcclusion(headLook, desiredBehindWall, CAMERA_OCCLUDERS, {
    preferYawDeg: res.yawOffsetDeg,
  });
  assert.equal(cached.mode, 'yaw');
  assert.equal(cached.yawOffsetDeg, res.yawOffsetDeg);
});

test('camera_spring_arm: 遮蔽が無い通常アングルはそのまま clear を返す', () => {
  const headLook = { x: 0, y: 1.9, z: 3.5 };
  const desired = { x: 0, y: 3.3, z: 8.5 };
  const res = resolveCameraOcclusion(headLook, desired, CAMERA_OCCLUDERS);
  assert.equal(res.mode, 'clear');
  assert.equal(res.yawOffsetDeg, 0);
  assert.ok(OFFICE_SIGN_AABB.maxY > OFFICE_SIGN_AABB.minY);
});

test('camera_spring_arm: 市役所ファサードへのめり込みも遮蔽回避する', () => {
  const headLook = { x: 3.5, y: 2.0, z: 9.0 };
  const desiredInsideCityHall = { x: 3.5, y: 3.5, z: 14.0 };
  const res = resolveCameraOcclusion(headLook, desiredInsideCityHall, CAMERA_OCCLUDERS);
  assert.notEqual(res.mode, 'clear');
  assert.equal(firstOcclusion(headLook, res.pos, CAMERA_OCCLUDERS), null);
});

test('cinema_camera: 開始地点の投げ（PowerbombSlam）でリングロープを跨がず横/縦とも全9点画面内へ収める', () => {
  const origin = { x: 1.4, y: 0.16, z: -2.4 };
  const pairYaw = Math.atan2(-0.8, 1.8);
  const grapple = {
    active: true,
    playerFree: false,
    move: { cameraAngle: 'side_high', playerFreeAt: 3.2 },
    pairOrigin: origin,
    pairYaw,
    elapsed: 1.6,
  };

  for (const [label, opts] of [
    ['landscape 1280x720', { viewportW: 1280, viewportH: 720 }],
    ['portrait 390x844', { viewportW: 390, viewportH: 844 }],
  ]) {
    const pose = computeCinemaCameraPose(grapple, opts);
    assert.ok(pose, `${label}: pose must exist`);
    assert.ok(pose.pos.y >= origin.y + CINEMA_CAMERA_MIN_HEIGHT - 1e-6, `${label}: min height`);
    // ロープ面を横切らない
    const crossLook = ropeCrossingPoint(pose.pos, pose.look);
    assert.equal(crossLook, null, `${label}: camera->look should not cross rope`);
    // 全9点が画面内 (|NDC| <= 1.0)
    const samples = pairSamplePoints(origin, pairYaw);
    const aspect = opts.viewportW / opts.viewportH;
    for (const pt of samples) {
      const ndc = projectToNDC(pt, pose.pos, pose.look, 54, aspect);
      assert.equal(ndc.behind, false, `${label}: sample behind camera`);
      assert.ok(Math.abs(ndc.x) <= 1.0 && Math.abs(ndc.y) <= 1.0, `${label}: out of frame (${ndc.x}, ${ndc.y})`);
    }
  }
});

test('cinema_camera: 全6アングルで minHeight 維持・playerFree で即 null 復帰', () => {
  for (const key of Object.keys(CINEMA_ANGLES)) {
    const pose = computeCinemaCameraPose({
      active: true,
      playerFree: false,
      move: { cameraAngle: key, playerFreeAt: 2.0 },
      pairOrigin: { x: 0, y: 0.16, z: -3.0 },
      pairYaw: 0,
      elapsed: 1.0,
    });
    assert.ok(pose && pose.pos.y >= 0.16 + CINEMA_CAMERA_MIN_HEIGHT - 1e-6, key);
  }
  assert.equal(
    computeCinemaCameraPose({
      active: true,
      playerFree: true,
      move: { cameraAngle: 'side_high', playerFreeAt: 2.0 },
      pairOrigin: { x: 0, y: 0, z: 0 },
      pairYaw: 0,
      elapsed: 2.0,
    }),
    null,
  );
});
