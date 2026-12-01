import test from 'node:test';
import assert from 'node:assert/strict';
import { ARMOR_DEFS, ARMOR_IDS, ARMOR_SLOTS } from '../js/armor.mjs';
import { EXPRESSION_TYPES } from '../js/human_rig_parts.mjs';
import {
  PLAYER_HEAD_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_PART_BUDGET,
  buildPlayerPartBlueprint,
} from '../js/player_rig_parts.mjs';

const SLOT_IDS = Object.freeze(Object.fromEntries(
  ARMOR_SLOTS.map((slot) => [slot, ARMOR_IDS.filter((id) => ARMOR_DEFS[id].slot === slot)]),
));
const OPTIONS = Object.freeze(Object.fromEntries(ARMOR_SLOTS.map((slot) => [slot, [null, ...SLOT_IDS[slot]]])));

const COMBOS = [];
for (const head of OPTIONS.head) for (const body of OPTIONS.body) {
  for (const cloak of OPTIONS.cloak) for (const legs of OPTIONS.legs) COMBOS.push({ head, body, cloak, legs });
}

const build = (armor = {}, opts = {}) => buildPlayerPartBlueprint(armor, opts);
const allParts = (rig) => [...rig.head, ...rig.body, ...rig.arms.left, ...rig.arms.right, ...rig.legs.left, ...rig.legs.right];
const geom = (parts) => JSON.stringify(parts.map(({ w, h, d, x, y, z, rx, ry, rz }) => [w, h, d, x, y, z, rx, ry, rz]));
const channels = (color) => [color >> 16, (color >> 8) & 0xff, color & 0xff];
const frontEdge = (p) => p.z - p.d / 2;
const mirrored = (v) => (v === 0 ? 0 : -v);
const overlap = (a, b, axis, size) => Math.min(a[axis] + a[size] / 2, b[axis] + b[size] / 2)
  - Math.max(a[axis] - a[size] / 2, b[axis] - b[size] / 2);
const slotGroup = { head: (rig) => rig.head, body: (rig) => rig.body, cloak: (rig) => rig.body, legs: (rig) => [...rig.legs.left, ...rig.legs.right] };
const WEAR_TAG = /(rivet|strap|stitch|patch|wrap|lac|clasp|cord|bolt|buckle|ring|seam|knot|hole|dent)/;

function assertValid(rig, label = '') {
  const { head, body, arms, legs, stats, expression, facingZ } = rig;
  const limbGroups = [arms.left, arms.right, legs.left, legs.right];
  const limbCount = limbGroups.reduce((sum, parts) => sum + parts.length, 0);
  assert.deepEqual(stats, {
    headCount: head.length,
    bodyCount: body.length,
    limbCount,
    totalCount: head.length + body.length + limbCount,
  }, label);
  assert.ok(head.length > 0 && head.length <= PLAYER_PART_BUDGET.maxHeadParts, `${label} head=${head.length}`);
  assert.ok(body.length > 0 && body.length <= PLAYER_PART_BUDGET.maxBodyParts, `${label} body=${body.length}`);
  assert.ok(limbGroups.every((parts) => parts.length > 0), label);
  assert.ok(limbCount <= PLAYER_PART_BUDGET.maxLimbParts, `${label} limbs=${limbCount}`);
  assert.ok(EXPRESSION_TYPES.includes(expression), `${label} expression=${expression}`);
  assert.ok(facingZ === -1 || facingZ === 1, `${label} facingZ=${facingZ}`);

  for (const part of allParts(rig)) {
    for (const key of ['w', 'h', 'd', 'x', 'y', 'z', 'rx', 'ry', 'rz']) {
      assert.ok(Number.isFinite(part[key]), `${label} ${part.tag}.${key}`);
    }
    assert.ok(part.w > 0 && part.h > 0 && part.d > 0, `${label} ${part.tag}`);
    assert.ok(typeof part.tag === 'string' && part.tag.length > 0, label);
    assert.ok(Number.isInteger(part.color) && part.color >= 0 && part.color <= 0xffffff, `${label} ${part.tag}.color`);
    if ('emissive' in part) {
      assert.ok(Number.isInteger(part.emissive) && part.emissive >= 0 && part.emissive <= 0xffffff, `${label} ${part.tag}.emissive`);
    }
    assert.ok(part.y - part.h / 2 >= -1e-9, `${label} ${part.tag} below ground`);
  }

  const headBox = head.find((part) => part.tag === 'head');
  assert.ok(headBox, `${label} head box`);
  assert.ok(Math.abs(headBox.y + headBox.h / 2 - PLAYER_HEIGHT) < 1e-9, `${label} height`);
  assert.ok(Math.abs(headBox.h - PLAYER_HEAD_HEIGHT) < 1e-9, `${label} head height`);
  const headRatio = PLAYER_HEIGHT / headBox.h;
  assert.ok(headRatio >= 5.6 && headRatio <= 5.9, `${label} ratio=${headRatio}`);
  return rig;
}

test('public API exposes the grounded 5.7-head budget', () => {
  assert.deepEqual({ ...PLAYER_PART_BUDGET }, { maxHeadParts: 28, maxBodyParts: 26, maxLimbParts: 16 });
  assert.ok(Object.isFrozen(PLAYER_PART_BUDGET));
  assert.equal(PLAYER_HEIGHT, 1.72);
  assert.equal(PLAYER_HEAD_HEIGHT, 0.3);
});

test('armor.mjs supplies 4 head, 5 body, 3 cloak and 3 leg ids', () => {
  assert.deepEqual(ARMOR_SLOTS, ['head', 'body', 'cloak', 'legs']);
  assert.equal(ARMOR_IDS.length, 15);
  assert.deepEqual(
    Object.fromEntries(ARMOR_SLOTS.map((slot) => [slot, SLOT_IDS[slot].length])),
    { head: 4, body: 5, cloak: 3, legs: 3 },
  );
  assert.equal(COMBOS.length, 480);
});

test('every real armor id equips in its own slot and keeps every budget', () => {
  for (const id of ARMOR_IDS) {
    const slot = ARMOR_DEFS[id].slot;
    const rig = assertValid(build({ [slot]: id }), id);
    assert.equal(rig.armor[slot], id);
    for (const other of ARMOR_SLOTS) if (other !== slot) assert.equal(rig.armor[other], null, `${id}/${other}`);
    const armorParts = allParts(rig).filter((part) => part.tag.startsWith('armor-'));
    assert.ok(armorParts.length >= 4, `${id} has too little geometry`);
    assert.ok(armorParts.every((part) => part.tag.startsWith(`armor-${id}-`)), id);
  }
});

test('each slot has distinct geometry built from layered, worn material', () => {
  for (const slot of ARMOR_SLOTS) {
    const signatures = new Set();
    for (const id of SLOT_IDS[slot]) {
      const rig = build({ [slot]: id });
      signatures.add(geom(slotGroup[slot](rig)));
      const parts = allParts(rig).filter((part) => part.tag.startsWith(`armor-${id}-`));
      assert.ok(new Set(parts.map((part) => part.color)).size >= 2, `${id} is a palette swap`);
      assert.ok(parts.some((part) => Math.max(part.w, part.h, part.d) <= 0.07 || WEAR_TAG.test(part.tag)), `${id} lacks wear detail`);
    }
    assert.equal(signatures.size, SLOT_IDS[slot].length, `${slot} silhouettes collide`);
    assert.ok(!signatures.has(geom(slotGroup[slot](build({})))), `${slot} armor is invisible`);
  }
});

test('all 480 armor combinations stay valid and deterministic', () => {
  for (const combo of COMBOS) {
    const rig = assertValid(build(combo), JSON.stringify(combo));
    assert.deepEqual(build(combo), rig);
  }
});

test('opposite facing mirrors every part for every combination', () => {
  for (const combo of COMBOS) {
    const front = build(combo);
    const back = build(combo, { facingZ: 1 });
    assert.equal(back.facingZ, 1);
    assert.equal(front.facingZ, -1);
    assert.deepEqual(back.stats, front.stats);
    assert.deepEqual(allParts(back), allParts(front).map((part) => ({
      ...part,
      z: mirrored(part.z),
      rx: mirrored(part.rx),
      ry: mirrored(part.ry),
    })), JSON.stringify(combo));
  }
  assert.ok(build({}).head.find((part) => part.tag === 'nose').z < 0);
});

test('no armor leaks into another slot and tags stay namespaced', () => {
  const plain = build({});
  for (const id of ARMOR_IDS) {
    const slot = ARMOR_DEFS[id].slot;
    const rig = build({ [slot]: id });
    if (slot === 'head') {
      assert.deepEqual(rig.body, plain.body, id);
      assert.deepEqual(rig.legs, plain.legs, id);
      assert.notDeepEqual(rig.head, plain.head, id);
    } else if (slot === 'legs') {
      assert.deepEqual(rig.head, plain.head, id);
      assert.deepEqual(rig.body, plain.body, id);
      assert.notDeepEqual(rig.legs, plain.legs, id);
    } else {
      assert.deepEqual(rig.head, plain.head, id);
      assert.deepEqual(rig.legs, plain.legs, id);
      assert.notDeepEqual(rig.body, plain.body, id);
    }
    for (const part of allParts(rig).filter((p) => p.tag.startsWith('armor-'))) {
      const parsed = /^armor-([a-z0-9_]+)-/.exec(part.tag);
      assert.ok(parsed, `${id} tag ${part.tag}`);
      assert.equal(parsed[1], id, part.tag);
      assert.equal(ARMOR_DEFS[parsed[1]].slot, slot, part.tag);
    }
  }
  assert.ok(!allParts(plain).some((part) => part.tag.startsWith('armor-')));
});

test('survivor stubble is a subdued chin plane, not a dark second mouth', () => {
  const { head } = build({});
  const skin = head.find((p) => p.tag === 'head');
  const beard = head.find((p) => p.tag === 'beard');
  const mouth = head.find((p) => p.tag === 'mouth');
  assert.ok(beard.y + beard.h / 2 < mouth.y - mouth.h / 2);
  assert.ok(beard.w < 0.72 * skin.w);
  assert.ok(channels(beard.color).every((c, i) => channels(skin.color)[i] - c <= 56));
});

test('open helmets keep facial catchlights and sealed helmets hide them', () => {
  for (const head of [null, 'cloth_hood', 'scrap_helm']) {
    const parts = build({ head }).head;
    const glints = parts.filter((p) => p.tag === 'eye-highlight');
    const pupils = parts.filter((p) => p.tag === 'pupil');
    assert.equal(glints.length, 2, head);
    for (const pupil of pupils) {
      const glint = glints.find((p) => Math.sign(p.x) === Math.sign(pupil.x));
      assert.ok(glint && frontEdge(glint) < frontEdge(pupil));
      assert.ok(Math.abs(glint.x - pupil.x) + glint.w / 2 < pupil.w / 2);
    }
  }
  for (const head of ['gasmask_helm', 'knight_helm']) {
    assert.ok(!build({ head }).head.some((p) => p.tag === 'eye-highlight'));
  }
});

test('respirator lenses project clearly beyond the mask shell', () => {
  const parts = build({ head: 'gasmask_helm' }).head;
  const shell = parts.find((p) => p.tag === 'armor-gasmask_helm-mask');
  const lenses = parts.filter((p) => p.tag === 'armor-gasmask_helm-lens');
  assert.equal(lenses.length, 2);
  for (const lens of lenses) assert.ok(frontEdge(shell) - frontEdge(lens) >= 0.01);
});

test('unknown or wrong-slot armor is ignored without throwing', () => {
  const plain = build({});
  const inputs = [null, {}, { head: 'iron_greaves' }, { body: 'knight_helm', legs: 'nope', cloak: 42 }, { head: undefined }];
  for (const input of inputs) {
    const rig = build(input);
    assert.deepEqual(rig.armor, { head: null, body: null, cloak: null, legs: null });
    assert.deepEqual(rig.head, plain.head);
    assert.deepEqual(rig.body, plain.body);
    assert.deepEqual(rig.legs, plain.legs);
  }
  assert.deepEqual(build(undefined), plain);
});

test('an unarmored survivor is a grounded human with a warm, subtle face', () => {
  const rig = build({});
  const tags = allParts(rig).map((part) => part.tag);
  for (const tag of ['head', 'eye', 'pupil', 'brow', 'nose', 'mouth', 'cheek', 'ear', 'neck', 'jacket', 'belt', 'glove', 'boot', 'backpack']) {
    assert.ok(tags.includes(tag), tag);
  }
  const headBox = rig.head.find((part) => part.tag === 'head');
  const [r, g, b] = channels(headBox.color);
  const cheeks = rig.head.filter((part) => part.tag === 'cheek');
  assert.equal(cheeks.length, 2);
  for (const cheek of cheeks) {
    const [cr, cg, cb] = channels(cheek.color);
    assert.ok(frontEdge(headBox) - frontEdge(cheek) >= 0.008, 'cheek sits proud of the face plane');
    assert.ok(cheek.z + cheek.d / 2 > frontEdge(headBox), 'cheek stays attached');
    assert.ok(cr > r && cr - cg > r - g, 'cheek carries red warmth');
    assert.ok(Math.max(Math.abs(cr - r), Math.abs(cg - g), Math.abs(cb - b)) <= 24, 'cheek warmth stays subtle');
  }
  assert.ok(frontEdge(rig.head.find((part) => part.tag === 'nose')) < frontEdge(headBox));
  for (const parts of [rig.legs.left, rig.legs.right]) {
    const boot = parts.find((part) => part.tag === 'boot');
    assert.ok(Math.abs(boot.y - boot.h / 2) < 1e-9, 'boot rests on y=0');
  }
});

test('all five expressions reshape the survivor face', () => {
  const poses = new Set(EXPRESSION_TYPES.map((expression) => {
    const rig = build({}, { expression });
    assert.equal(rig.expression, expression);
    return JSON.stringify(rig.head.filter((part) => ['brow', 'mouth'].includes(part.tag)).map(({ x, y, rz }) => [x, y, rz]));
  }));
  assert.equal(poses.size, EXPRESSION_TYPES.length);
});

test('shoulders, hips, knees, elbows and ankles stay jointed across every combination', () => {
  for (const combo of COMBOS) {
    const label = JSON.stringify(combo);
    const rig = build(combo);
    const torso = rig.body.find((part) => part.tag === 'torso');
    assert.ok(torso, label);
    for (const parts of [rig.arms.left, rig.arms.right]) {
      const arm = parts.find((part) => part.tag === 'arm');
      assert.ok(overlap(torso, arm, 'x', 'w') >= 0.015, `${label} shoulder`);
      assert.ok(overlap(torso, arm, 'y', 'h') > 0 && overlap(torso, arm, 'z', 'd') > 0, `${label} shoulder depth`);
      const spans = parts.map((p) => [p.y - p.h / 2, p.y + p.h / 2]).sort((a, b) => a[0] - b[0]);
      let top = spans[0][1];
      for (let i = 1; i < spans.length; i++) {
        assert.ok(spans[i][0] <= top + 1e-9, `${label} elbow gap`);
        top = Math.max(top, spans[i][1]);
      }
    }
    for (const parts of [rig.legs.left, rig.legs.right]) {
      const leg = parts.find((part) => part.tag === 'leg');
      assert.ok(leg.y + leg.h / 2 - (torso.y - torso.h / 2) >= 0.06, `${label} hip`);
      assert.ok(Math.abs(leg.x) + leg.w / 2 < torso.w / 2 + 0.02, `${label} hip inside`);
      const spans = parts.map((p) => [p.y - p.h / 2, p.y + p.h / 2]).sort((a, b) => a[0] - b[0]);
      let top = spans[0][1];
      for (let i = 1; i < spans.length; i++) {
        assert.ok(spans[i][0] <= top + 1e-9, `${label} knee or ankle gap`);
        top = Math.max(top, spans[i][1]);
      }
      assert.ok(Math.abs(Math.min(...spans.map((span) => span[0]))) < 1e-9, `${label} sole at y=0`);
    }
  }
});

test('open-faced armor keeps the eyes clear while full masks hide the face', () => {
  for (const id of ['cloth_hood', 'scrap_helm']) {
    const rig = build({ head: id });
    for (const eye of rig.head.filter((part) => part.tag === 'pupil')) {
      const covering = rig.head.filter((part) => part.tag.startsWith(`armor-${id}-`)).some((part) => (
        overlap(part, eye, 'x', 'w') > 0
        && overlap(part, eye, 'y', 'h') > 0
        && frontEdge(part) <= frontEdge(eye) + 1e-9
      ));
      assert.ok(!covering, `${id} covers a pupil`);
    }
  }
  for (const id of ['gasmask_helm', 'knight_helm']) {
    const { head } = build({ head: id });
    for (const tag of ['eye', 'pupil', 'brow', 'nose', 'mouth', 'cheek', 'ear', 'beard', 'hair-top', 'hair-front']) {
      assert.ok(!head.some((part) => part.tag === tag), `${id}/${tag}`);
    }
    assert.equal(head.filter((part) => part.tag === 'head').length, 1);
  }
});
