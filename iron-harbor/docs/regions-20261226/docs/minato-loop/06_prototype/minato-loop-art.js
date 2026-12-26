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
import {DEFEAT_BURST, createMinatoDefeatBurst, defeatDisplayAt} from './minato-defeat-burst.js';

// Enemy finish colours already used by the limpet model (no new palette).
export const DEBRIS_COLORS = Object.freeze([P.blue[0], P.teal[0], P.edge[0], P.steel[0]]);
export const DEBRIS_COUNT = 10;

// Display-only clusters of the 10 fragments, in camera axes (side / into,
// metres from the fixed drop spot). Three clearly separate clumps that appear
// at staggered times; the encounter position and pickup never use these.
export const DEBRIS_CLUSTERS = Object.freeze([
  Object.freeze({side: -1.55, into: 0.50}),
  Object.freeze({side: 1.55, into: 0.80}),
  Object.freeze({side: 0.15, into: -1.35}),
]);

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

export function createMinatoLoopArt(scene, {shellBridge = true, reducedMotion} = {}) {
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

  // Static enemy-coloured debris: same 10 thick existing-colour tetrahedra,
  // fixed rest transforms, never collectible. Display-only grouping: the 10
  // pieces sit in three clearly separate clusters that appear at staggered
  // times and settle to rest (no physics/collision/encounter values change).
  const debrisGroup = new T.Group();
  debrisGroup.name = 'フタヤドの破片（回収不可・群時差で着地）';
  group.add(debrisGroup);
  const chipGeom = new T.TetrahedronGeometry(0.5, 0);
  const mats = DEBRIS_COLORS.map(c => new T.MeshBasicMaterial({color: c}));
  const debrisPieces = [];
  const debrisMeta = [];
  let debrisMinThickness = Infinity;
  // Camera horizontal axes at the fixed combat view (same shared constants as
  // the view module; only used to lay out clusters and reject plate-like rest
  // angles — nothing is written back to the camera).
  const intoX = Math.sin(CAMERA.combat.az), intoZ = Math.cos(CAMERA.combat.az);
  const sideX = -intoZ, sideZ = intoX;
  const ce = Math.cos(CAMERA.combat.el);
  const camDir = {x: intoX * ce, y: Math.sin(CAMERA.combat.el), z: intoZ * ce};
  const _e = new T.Euler();
  const _m = new T.Matrix4();
  const _a = new T.Vector3();
  const axisDots = (rx, ry, rz) => {
    _e.set(rx, ry, rz);
    _m.makeRotationFromEuler(_e);
    _a.set(0, 1, 0).transformDirection(_m);
    return {
      view: Math.abs(_a.x * camDir.x + _a.y * camDir.y + _a.z * camDir.z),
      up: Math.abs(_a.y),
    };
  };
  const REST_LIMIT = {view: 0.78, up: 0.86};
  const START_LIMIT = {view: 0.86, up: 0.92};
  const rand = seeded(0x4d1a7);
  let pieceIndex = 0;
  for (let g = 0; g < DEFEAT_BURST.debris.groups; g++) {
    const center = DEBRIS_CLUSTERS[g];
    for (let k = 0; k < DEFEAT_BURST.debris.split[g]; k++, pieceIndex++) {
      const i = pieceIndex;
      const mesh = new T.Mesh(chipGeom, mats[i % mats.length]);
      // Cluster-local spread (each group reads as its own visible clump).
      const ls = center.side + (rand() * 2 - 1) * 0.40;
      const li = center.into + (rand() * 2 - 1) * 0.36;
      const x = CACHE_SITE.x + sideX * ls + intoX * li;
      const z = CACHE_SITE.z + sideZ * ls + intoZ * li;
      const s = 0.58 + rand() * 0.46;
      // Thick chunky fragments (same existing tetrahedron geometry/palette):
      // every scale axis stays close to the others, never the old thin plate.
      const sx = s * 1.12, sy = s * 0.84, sz = s * 0.98;
      const restY = heightAt(x, z) + 0.12 + s * 0.12;
      // Rest angle: three-axis tilt chosen away from the camera axis / up so
      // the smallest (y) axis never stares at the viewer as a broad plate.
      let rot = {x: 0.95, y: 1.05, z: 0.85};
      for (let t = 0; t < 60; t++) {
        const cand = {x: 0.48 + rand() * 0.52, y: rand() * Math.PI * 2, z: 0.40 + rand() * 0.48};
        const d = axisDots(cand.x, cand.y, cand.z);
        if (d.view <= REST_LIMIT.view && d.up <= REST_LIMIT.up) { rot = cand; break; }
      }
      // Start-of-settle tumble also stays clear of plate-like alignments.
      let tilt = {x: 0.55, y: 0.30, z: 0.45};
      for (let t = 0; t < 24; t++) {
        const cand = {
          x: (0.45 + rand() * 0.55) * (rand() < 0.5 ? -1 : 1),
          y: (0.25 + rand() * 0.55) * (rand() < 0.5 ? -1 : 1),
          z: (0.40 + rand() * 0.50) * (rand() < 0.5 ? -1 : 1),
        };
        const d = axisDots(rot.x + cand.x, rot.y + cand.y, rot.z + cand.z);
        if (d.view <= START_LIMIT.view && d.up <= START_LIMIT.up) { tilt = cand; break; }
      }
      mesh.position.set(x, restY, z);
      mesh.rotation.set(rot.x, rot.y, rot.z);
      mesh.scale.set(sx, sy, sz);
      debrisMinThickness = Math.min(debrisMinThickness, sy / sx);
      mesh.name = `フタヤド破片 ${i + 1}`;
      debrisGroup.add(mesh);
      debrisPieces.push(mesh);
      // Display clock only: group time + per-piece sub delay, then a single
      // short settle that stops exactly at rest (no loop, no bob afterwards).
      const first = k === 0;
      const delay = first ? 0 : 0.035 + rand() * (DEFEAT_BURST.debris.subDelayMax - 0.035);
      const dur = DEFEAT_BURST.debris.settleMin +
        rand() * (DEFEAT_BURST.debris.settleMax - DEFEAT_BURST.debris.settleMin);
      const lift = 0.55 + rand() * 0.60;
      const outS = (center.side >= 0 ? 1 : -1) * (0.10 + rand() * 0.20) + (rand() * 2 - 1) * 0.08;
      const outI = (center.into >= 0 ? 1 : -1) * (0.06 + rand() * 0.16);
      debrisMeta.push({
        group: g,
        first,
        startAt: DEFEAT_BURST.debris.groupRevealAt[g] + delay,
        dur, lift,
        dx: sideX * outS + intoX * outI,
        dz: sideZ * outS + intoZ * outI,
        tilt,
        rest: {x, y: restY, z, rx: rot.x, ry: rot.y, rz: rot.z, sx, sy, sz},
      });
    }
  }
  debrisGroup.visible = false;

  function restDebris(mesh, meta) {
    const r = meta.rest;
    mesh.position.set(r.x, r.y, r.z);
    mesh.rotation.set(r.rx, r.ry, r.rz);
    mesh.scale.set(r.sx, r.sy, r.sz);
  }

  // u = 0 at the piece's reveal (lifted, drifted, tumbled) -> u = 1 exactly at
  // its fixed rest transform. Ease-out only; the small final touch is zero at
  // both ends of its window, so the stop is clean and never repeats.
  function settleDebris(mesh, meta, u) {
    if (u >= 1) { restDebris(mesh, meta); return; }
    const r = meta.rest;
    const fall = 1 - Math.pow(1 - u, 3);
    const drift = 1 - Math.pow(1 - u, 2.2);
    const spin = 1 - Math.pow(1 - u, 2.6);
    const touch = u <= 0.78 ? 0 : Math.sin(((u - 0.78) / 0.22) * Math.PI) * 0.05;
    mesh.position.set(
      r.x + meta.dx * (1 - drift),
      r.y + meta.lift * (1 - fall) + meta.lift * touch,
      r.z + meta.dz * (1 - drift));
    mesh.rotation.set(
      r.rx + meta.tilt.x * (1 - spin),
      r.ry + meta.tilt.y * (1 - spin),
      r.rz + meta.tilt.z * (1 - spin));
    mesh.scale.set(r.sx, r.sy, r.sz);
  }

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

  // Fixed one-mesh defeat burst (existing Astra smoke). Top-level scene child
  // (not inside `group`) so the four/seven-child A/B scene graph counts stay
  // identical; with A/B off the old graph is restored exactly.
  let burst = null;
  if (shellBridge) {
    burst = createMinatoDefeatBurst(scene, {reducedMotion});
  }

  let last = null;
  let prevStage = 'off', flightStartAt = null, flightFrom = null, flightTo = null;
  let flightProgress = 0, lastGround = null;

  function update(snap, showCue) {
    const plan = planShellBridge(snap, {enabled: shellBridge});
    const stage = plan.stage;
    const t = Number.isFinite(snap.action?.time) ? snap.action.time : 0;
    const e = snap.enemy;
    const alive = Boolean(e && e.hp > 0);
    const inEncounter = snap.phase === 'encounter';

    // Display-only defeat burst (existing Astra smoke). It reads the existing
    // defeat snapshot/clock and never hides or moves the car, crate or shell.
    // It is updated FIRST so the ordered display layer below can read elapsed.
    const burstState = burst ? burst.update({
      t,
      onBranch: snap.onBranch,
      inEncounter,
      enemy: e,
      defeated: Boolean(e && e.hp <= 0),
      debrisSpawned: Boolean(snap.debris?.spawned),
    }) : null;
    const seq = burstState && burstState.active ? defeatDisplayAt(burstState.elapsed) : null;
    const revealReady = !seq || seq.revealed;

    // Pickup flight is local display state only, driven by snap.action.time.
    // It starts once on the ground -> cargo transition; a snapshot first seen
    // already collected (re-entry / fresh art) never starts a flight.
    if (!shellBridge || (!snap.collected && stage === 'off')) {
      flightStartAt = null; flightFrom = null; flightTo = null; lastGround = null;
    }
    // Early pickup on the very frame the burst starts: the ground display was
    // withheld by the smoke cover, so start the same flight from the drop spot
    // (never from a re-entry / fresh already-collected snapshot).
    const earlyCargo = Boolean(shellBridge && stage === 'cargo' && prevStage === 'off' &&
      seq && burstState && burstState.plays > 0);
    if (shellBridge && (prevStage === 'ground' || earlyCargo) && stage === 'cargo' && flightStartAt === null) {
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
    // Ordered display layer: the existing shell/body stays for a very short
    // hold while the dark core + fire covers it, then the visible body is
    // erased only inside that cover. Reduced motion / old A/B / re-entry have
    // no active sequence and therefore show the immediate legacy result.
    const holdBody = Boolean(seq && seq.shellHold && e && e.hp <= 0);
    enemyRoot.visible = snap.onBranch && inEncounter && (alive || holdBody);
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
    // Thick debris + iron shell + drop crate become readable on the floor only
    // after the cover has vented sideways-up (revealReady). The 10 fragments
    // are split into three visible clusters that appear at staggered display
    // times and each settle to a fixed rest pose (display clock only). Under
    // reduced motion / A/B off / after the sequence they are immediate at rest.
    const debrisOn = Boolean(snap.onBranch && snap.debris?.spawned && revealReady);
    debrisGroup.visible = debrisOn;
    const settleAt = seq ? seq.elapsed : null;
    let debrisVisibleCount = 0, debrisSettledCount = 0, debrisSettlingCount = 0;
    const debrisGroupsVisible = DEFEAT_BURST.debris.groupRevealAt.map(() => false);
    for (let i = 0; i < debrisPieces.length; i++) {
      const mesh = debrisPieces[i];
      const meta = debrisMeta[i];
      if (!debrisOn) { mesh.visible = false; continue; }
      if (settleAt === null) {
        restDebris(mesh, meta);
        mesh.visible = true;
        debrisGroupsVisible[meta.group] = true;
        debrisVisibleCount++;
        debrisSettledCount++;
        continue;
      }
      if (settleAt < meta.startAt - 1e-9) { mesh.visible = false; continue; }
      mesh.visible = true;
      debrisGroupsVisible[meta.group] = true;
      debrisVisibleCount++;
      const u = Math.max(0, Math.min(1, (settleAt - meta.startAt) / meta.dur));
      settleDebris(mesh, meta, u);
      if (u >= 1 - 1e-9) debrisSettledCount++; else debrisSettlingCount++;
    }
    const drop = snap.collectible;
    collectible.visible = Boolean(snap.onBranch && inEncounter && drop && drop.available && revealReady);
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
      const gvis = stage === 'ground' && revealReady;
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
      debrisThicknessRatio: +debrisMinThickness.toFixed(3),
      debrisSettle: {
        plan: {
          groups: DEFEAT_BURST.debris.groups,
          split: DEFEAT_BURST.debris.split.slice(),
          groupRevealAt: DEFEAT_BURST.debris.groupRevealAt.slice(),
          settleBy: DEFEAT_BURST.debris.settleBy,
        },
        elapsed: settleAt === null ? null : +settleAt.toFixed(4),
        visibleCount: debrisVisibleCount,
        settledCount: debrisSettledCount,
        settlingCount: debrisSettlingCount,
        groupsVisible: debrisGroupsVisible.slice(),
        allVisible: debrisVisibleCount === DEBRIS_COUNT,
        atRest: debrisVisibleCount > 0 && debrisSettledCount === debrisVisibleCount,
      },
      defeatOrder: {
        enabled: Boolean(burst),
        active: Boolean(seq),
        phase: seq
          ? (seq.revealed ? 'reveal' : seq.venting ? 'vent' : seq.bodyHidden ? 'cover' : 'hold')
          : 'immediate',
        shellHold: Boolean(seq && seq.shellHold),
        bodyHidden: Boolean(e && e.hp <= 0 && !enemyRoot.visible),
        cover: seq ? +seq.cover.toFixed(3) : 0,
        tearing: Boolean(seq && seq.tearing),
        soot: seq ? seq.soot : 0,
        revealed: revealReady,
        settled: seq ? seq.settled : true,
        timings: {
          coverFullAt: DEFEAT_BURST.sequence.coverFullAt,
          bodyHideAt: DEFEAT_BURST.sequence.bodyHideAt,
          ventAt: DEFEAT_BURST.sequence.ventAt,
          coverEnd: DEFEAT_BURST.sequence.coverEnd,
          revealAt: DEFEAT_BURST.sequence.revealAt,
        },
      },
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
      defeatBurst: burst ? burst.state() : {
        enabled: false, active: false, visible: false, phase: 'off',
        poolSize: 0, meshCount: 0, drawCalls: 0,
      },
      lineVisible: line.visible,
    };
    prevStage = stage;
  }

  function state() {
    return last ? JSON.parse(JSON.stringify(last)) : null;
  }

  function setCamera(camera) {
    if (burst) burst.setCamera(camera);
  }

  function setReducedMotion(value) {
    if (burst) burst.setReducedMotion(value);
  }

  function dispose() {
    scene.remove(group);
    chipGeom.dispose();
    if (shellGeo) shellGeo.dispose();
    for (const m of mats) m.dispose();
    if (shellGroundMat) shellGroundMat.dispose();
    if (shellFlightMat) shellFlightMat.dispose();
    if (shellHandoverMat) shellHandoverMat.dispose();
    if (burst) burst.dispose();
  }

  return {
    group, enemyRoot, bug, debrisGroup, debrisPieces, debrisMeta, collectible, line,
    shellGround, shellFlight, shellHandover,
    defeatBurst: burst,
    update, state, setCamera, setReducedMotion, dispose,
  };
}
