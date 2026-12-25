// Minato-loop prototype 3D adapter (非公開・本編未接続).
// Reuses the existing limpet model (05_art/limpet.js + foundry) and the
// existing port-branch crate/dashed-line layout from the read-only playtest
// prototype. Enemy-coloured STATIC debris and the COLLECTIBLE crate live in
// separate groups. Action/reaction transforms only move display children
// inside enemyRoot; enemyRoot's x/z stay on the encounter coordinates.
import * as T from '../../../03_field/vendor/three.module.min.js';
import {forge, P} from '../../../05_art/foundry.js';
import {buildLimpet} from '../../../05_art/limpet.js';
import {heightAt} from '../../../03_field/world.js';
import {CACHE_ROUTE, CACHE_SITE} from './minato-loop-flow.js';
import {CAMERA} from './minato-loop-view.js';
import {SHIO_RETURN} from './tidewalk-3d-scene.js';
import {
  SHELL_BRIDGE, SHELL_SILHOUETTE, planShellBridge,
} from './minato-shell-bridge.js';

// Enemy finish colours already used by the limpet model (no new palette).
export const DEBRIS_COLORS = Object.freeze([P.blue[0], P.teal[0], P.edge[0], P.steel[0]]);
export const DEBRIS_COUNT = 10;

// Shared geometry scale of the iron-shell silhouette (mirrored by the DOM
// clip-path via SHELL_SILHOUETTE; no new texture/asset).
export const SHELL_ART_SCALE = 0.55;

// Pickup readability cue (display only): a small brightness pulse on the
// collectible's own existing materials. No new geometry, light, arrow or text.
// It runs while the drop is available and stops (back to base colours) once
// it has been collected or is off-branch.
export const COLLECTIBLE_PULSE = Object.freeze({
  period: 1.5,
  min: 1,
  max: 1.5,
});

function seeded(seed) {
  let h = seed >>> 0;
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

export function createMinatoLoopArt(scene, {shellBridge = true} = {}) {
  const group = new T.Group();
  group.name = 'ミナトの寄り道（試作）';
  scene.add(group);

  const kit = forge(T);
  const bug = buildLimpet(kit, new T.MeshBasicMaterial({vertexColors: true}));
  kit.clear();
  bug.scale.setScalar(1.25);
  const enemyRoot = new T.Group();
  enemyRoot.name = 'フタヤド（試作・1体）';
  enemyRoot.add(bug);
  group.add(enemyRoot);
  const lid = bug.getObjectByName('limpet.lid');

  // Static enemy-coloured debris: fixed transforms, no timer, not collectible.
  const debrisGroup = new T.Group();
  debrisGroup.name = 'フタヤドの破片（静止・回収不可）';
  group.add(debrisGroup);
  const chipGeom = new T.TetrahedronGeometry(0.5, 0);
  const mats = DEBRIS_COLORS.map(c => new T.MeshBasicMaterial({color: c}));
  const debrisPieces = [];
  const rand = seeded(0x4d1a7);
  for (let i = 0; i < DEBRIS_COUNT; i++) {
    const mesh = new T.Mesh(chipGeom, mats[i % mats.length]);
    const angle = (i / DEBRIS_COUNT) * Math.PI * 2 + rand() * 0.35;
    const radius = 1.2 + rand() * 1.5;
    const x = CACHE_SITE.x + Math.cos(angle) * radius;
    const z = CACHE_SITE.z + Math.sin(angle) * radius;
    const s = 0.62 + rand() * 0.5;
    mesh.position.set(x, heightAt(x, z) + 0.06 + s * 0.07, z);
    mesh.rotation.set(0.25 + rand() * 0.5, rand() * Math.PI * 2, 0.18 + rand() * 0.35);
    mesh.scale.set(s * 1.25, s * 0.34, s * 0.86);
    mesh.name = `フタヤド破片 ${i + 1}`;
    debrisGroup.add(mesh);
    debrisPieces.push(mesh);
  }
  debrisGroup.visible = false;

  // Collectible crate (existing prototype crate layout). Separate from debris.
  const collectible = new T.Group();
  collectible.name = '回収物（漂着箱）';
  const collectibleMats = [];
  function box(w, h, d, x, y, z, c) {
    const mat = new T.MeshBasicMaterial({color: c});
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    collectible.add(mesh);
    collectibleMats.push({mat, base: new T.Color(c)});
  }
  box(1.6, 0.95, 1.1, 0, 0.475, 0, 0xb48449);
  for (const x of [-0.51, 0.51]) {
    box(0.11, 0.12, 1.12, x, 0.94, 0, 0xcfc2a1);
    box(0.11, 0.95, 0.04, x, 0.47, 0.557, 0x665749);
  }
  collectible.visible = false;
  group.add(collectible);

  // Dashed branch line from the fork (same layout as the port prototype).
  const pts = CACHE_ROUTE.points.map(([x, z]) => new T.Vector3(x, heightAt(x, z) + 0.23, z));
  const line = new T.Line(new T.BufferGeometry().setFromPoints(pts),
    new T.LineDashedMaterial({color: 0xd9ab71, dashSize: 0.95, gapSize: 0.85}));
  line.computeLineDistances();
  group.add(line);

  // Iron-shell silhouette (display only, one material). Only built when the
  // A/B switch is on; with {shellBridge:false} the scene graph is the old one.
  let shellGeo = null, shellGround = null, shellFlight = null, shellHandover = null;
  let shellGroundMat = null, shellFlightMat = null, shellHandoverMat = null;
  let shellGroundBase = null, shellFlightBase = null, shellHandoverBase = null;
  if (shellBridge) {
    const shape = new T.Shape();
    SHELL_SILHOUETTE.forEach(([x, y], i) => (i
      ? shape.lineTo(x * SHELL_ART_SCALE, y * SHELL_ART_SCALE)
      : shape.moveTo(x * SHELL_ART_SCALE, y * SHELL_ART_SCALE)));
    shape.closePath();
    shellGeo = new T.ShapeGeometry(shape);
    const mk = (name, c) => {
      const mat = new T.MeshBasicMaterial({color: c, side: T.DoubleSide});
      const mesh = new T.Mesh(shellGeo, mat);
      mesh.name = name;
      mesh.visible = false;
      mesh.rotation.order = 'YXZ';
      group.add(mesh);
      return {mesh, mat, base: new T.Color(c)};
    };
    // Ground side (above the drop spot) and the short pickup flight share the
    // default combat camera facing. The handover icon faces the follow camera.
    const g = mk('鉄殻シルエット（地面側）', SHELL_BRIDGE.color);
    shellGround = g.mesh; shellGroundMat = g.mat; shellGroundBase = g.base;
    shellGround.rotation.set(-CAMERA.combat.el, CAMERA.combat.az, 0);
    const f = mk('鉄殻シルエット（回収移動）', SHELL_BRIDGE.color);
    shellFlight = f.mesh; shellFlightMat = f.mat; shellFlightBase = f.base;
    shellFlight.rotation.set(-CAMERA.combat.el, CAMERA.combat.az, 0);
    const h = mk('鉄殻シルエット（シオ受け渡し先）', SHELL_BRIDGE.color);
    shellHandover = h.mesh; shellHandoverMat = h.mat; shellHandoverBase = h.base;
    shellHandover.rotation.set(-CAMERA.follow.el, CAMERA.follow.az, 0);
    shellHandover.scale.setScalar(SHELL_BRIDGE.handoverScale);
  }

  let last = null;
  let prevStage = 'off', flightStartAt = null, flightFrom = null, flightTo = null;
  let flightProgress = 0, lastGround = null;

  function update(snap, showCue) {
    const plan = planShellBridge(snap, {enabled: shellBridge});
    const stage = plan.stage;
    const t = Number.isFinite(snap.action?.time) ? snap.action.time : 0;

    // Pickup flight is local display state only, driven by snap.action.time.
    // It starts once on the ground -> cargo transition; a snapshot first seen
    // already collected (re-entry / fresh art) never starts a flight.
    if (!shellBridge || (!snap.collected && stage === 'off')) {
      flightStartAt = null; flightFrom = null; flightTo = null; lastGround = null;
    }
    if (shellBridge && prevStage === 'ground' && stage === 'cargo' && flightStartAt === null) {
      const from = lastGround || {
        x: CACHE_SITE.x, y: heightAt(CACHE_SITE.x, CACHE_SITE.z) + SHELL_BRIDGE.groundLift, z: CACHE_SITE.z,
      };
      flightFrom = {...from};
      flightTo = {
        x: snap.position.x,
        y: heightAt(snap.position.x, snap.position.z) + SHELL_BRIDGE.groundLift - 0.35,
        z: snap.position.z,
      };
      flightStartAt = t;
    }
    const flying = Boolean(shellBridge && stage === 'cargo' && flightStartAt !== null &&
      t - flightStartAt < SHELL_BRIDGE.flightSeconds - 1e-9);
    flightProgress = !shellBridge || flightStartAt === null ? 0
      : Math.max(0, Math.min(1, (t - flightStartAt) / SHELL_BRIDGE.flightSeconds));
    if (shellBridge && flightStartAt !== null && !flying) {
      flightStartAt = null; flightFrom = null; flightTo = null; flightProgress = 0;
    }
    const cargoState = !plan.enabled ? 'off'
      : stage === 'handover' ? 'handover'
        : stage === 'cargo' ? (flying ? 'incoming' : 'held') : 'off';

    group.visible = Boolean(showCue) || snap.onBranch ||
      Boolean(shellBridge && stage === 'handover');
    const e = snap.enemy;
    const alive = Boolean(e && e.hp > 0);
    const inEncounter = snap.phase === 'encounter';
    enemyRoot.visible = snap.onBranch && inEncounter && alive;
    if (enemyRoot.visible) {
      // Placement is the encounter coordinate (never modified by the action).
      enemyRoot.position.set(e.x, heightAt(e.x, e.z) + 0.12, e.z);
      enemyRoot.rotation.y = e.heading + Math.PI; // model front (-Z) faces the player
      const a = snap.action;
      // Display-only child transforms: temporary stance, no collision change.
      bug.position.set(0, a.bodyLiftY, a.bodyLocalZ);
      bug.rotation.set(a.bodyPitch, 0, a.bodyRoll);
      bug.scale.setScalar(1.25);
      if (lid) lid.rotation.x = a.lid;
    }
    debrisGroup.visible = Boolean(snap.onBranch && snap.debris?.spawned);
    const drop = snap.collectible;
    collectible.visible = Boolean(snap.onBranch && inEncounter && drop && drop.available);
    if (collectible.visible) collectible.position.set(drop.x, heightAt(drop.x, drop.z), drop.z);
    // Pulse brightness hits only the collectible's own existing materials;
    // debris materials stay fixed. Collected/off-branch restores base colours.
    let pulseLevel = 0;
    if (collectible.visible) {
      const wave = 0.5 - 0.5 * Math.cos((t / COLLECTIBLE_PULSE.period) * Math.PI * 2);
      pulseLevel = COLLECTIBLE_PULSE.min + (COLLECTIBLE_PULSE.max - COLLECTIBLE_PULSE.min) * wave;
      for (const {mat, base} of collectibleMats) mat.color.copy(base).multiplyScalar(pulseLevel);
    } else {
      for (const {mat, base} of collectibleMats) mat.color.copy(base);
    }

    // Iron-shell silhouette: ground side -> pickup flight -> cargo slot (DOM)
    // -> town handover point. Same silhouette data at every step.
    if (shellBridge) {
      const gvis = stage === 'ground';
      shellGround.visible = gvis;
      if (gvis) {
        const c = snap.collectible;
        const y = heightAt(c.x, c.z) + SHELL_BRIDGE.groundLift;
        shellGround.position.set(c.x, y, c.z);
        lastGround = {x: c.x, y, z: c.z};
        // Same brightness pulse as the drop crate, on the shell's own material.
        shellGroundMat.color.copy(shellGroundBase).multiplyScalar(pulseLevel || 1);
      } else {
        shellGroundMat.color.copy(shellGroundBase);
      }

      shellFlight.visible = flying;
      if (flying && flightFrom && flightTo) {
        const u = flightProgress;
        const kiss = u * u * (3 - 2 * u);
        shellFlight.position.set(
          flightFrom.x + (flightTo.x - flightFrom.x) * kiss,
          flightFrom.y + (flightTo.y - flightFrom.y) * kiss + Math.sin(Math.PI * u) * SHELL_BRIDGE.flightLift,
          flightFrom.z + (flightTo.z - flightFrom.z) * kiss);
        shellFlight.scale.setScalar(1 + (SHELL_BRIDGE.flightScaleTo - 1) * kiss);
        shellFlightMat.color.copy(shellFlightBase)
          .multiplyScalar(1 + SHELL_BRIDGE.flightGain * (1 - u));
      } else {
        shellFlightMat.color.copy(shellFlightBase);
      }

      const hvis = stage === 'handover';
      shellHandover.visible = hvis;
      if (hvis) {
        const y = heightAt(SHIO_RETURN.x, SHIO_RETURN.z) + SHELL_BRIDGE.handoverLift;
        shellHandover.position.set(SHIO_RETURN.x, y, SHIO_RETURN.z);
        const wave = 0.5 - 0.5 * Math.cos((t / SHELL_BRIDGE.handoverPeriod) * Math.PI * 2);
        const level = SHELL_BRIDGE.handoverMin +
          (SHELL_BRIDGE.handoverMax - SHELL_BRIDGE.handoverMin) * wave;
        shellHandoverMat.color.copy(shellHandoverBase).multiplyScalar(level);
      } else {
        shellHandoverMat.color.copy(shellHandoverBase);
      }
    }

    last = {
      groupVisible: group.visible,
      enemyVisible: enemyRoot.visible,
      enemyRoot: {x: enemyRoot.position.x, y: enemyRoot.position.y, z: enemyRoot.position.z},
      enemyRotationY: enemyRoot.rotation.y,
      bugLocal: {x: bug.position.x, y: bug.position.y, z: bug.position.z},
      bugRotation: {x: bug.rotation.x, y: bug.rotation.y, z: bug.rotation.z},
      lidRotationX: lid ? lid.rotation.x : null,
      debrisVisible: debrisGroup.visible,
      debrisCount: debrisPieces.length,
      debrisColors: DEBRIS_COLORS.slice(),
      collectibleVisible: collectible.visible,
      collectiblePosition: collectible.visible ? {x: collectible.position.x, y: collectible.position.y, z: collectible.position.z} : null,
      pulse: {
        active: collectible.visible,
        level: +pulseLevel.toFixed(4),
        min: COLLECTIBLE_PULSE.min,
        max: COLLECTIBLE_PULSE.max,
        period: COLLECTIBLE_PULSE.period,
      },
      shellBridge: {
        enabled: Boolean(shellBridge),
        stage,
        icon: SHELL_BRIDGE.id,
        material: SHELL_BRIDGE.material,
        groundVisible: Boolean(shellGround && shellGround.visible),
        flightVisible: Boolean(shellFlight && shellFlight.visible),
        flightProgress: +flightProgress.toFixed(3),
        cargoVisible: Boolean(plan.cargoVisible),
        cargoState,
        handoverVisible: Boolean(shellHandover && shellHandover.visible),
        handoverPoint: shellHandover && shellHandover.visible
          ? {x: shellHandover.position.x, y: shellHandover.position.y, z: shellHandover.position.z} : null,
      },
      lineVisible: line.visible,
    };
    prevStage = stage;
  }

  function state() {
    return last ? JSON.parse(JSON.stringify(last)) : null;
  }

  function dispose() {
    scene.remove(group);
    chipGeom.dispose();
    if (shellGeo) shellGeo.dispose();
    for (const m of mats) m.dispose();
    if (shellGroundMat) shellGroundMat.dispose();
    if (shellFlightMat) shellFlightMat.dispose();
    if (shellHandoverMat) shellHandoverMat.dispose();
  }

  return {
    group, enemyRoot, bug, debrisGroup, debrisPieces, collectible, line,
    shellGround, shellFlight, shellHandover,
    update, state, dispose,
  };
}
