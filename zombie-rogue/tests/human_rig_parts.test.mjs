import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCESSORIES, BEARD_STYLES, CAPE_STYLES, EXTENDED_CLAN_IDS, HAIR_STYLES, OUTFIT_STYLES, SKIN_TONES, rollHumanLook } from '../js/clan_looks.mjs';
import { EXPRESSION_TYPES, HUMAN_PART_BUDGET, buildHumanPartBlueprint, pickExpression } from '../js/human_rig_parts.mjs';

const roles = ['bandit', 'thief', 'robber'];
const hairStyles = [...HAIR_STYLES, 'short', 'bob', 'hat'];
const outfits = [...OUTFIT_STYLES, 'civilian', 'trader'];
const build = (look, opts) => buildHumanPartBlueprint(look, { expression: 'calm', ...opts });
const allParts = (rig) => [...rig.head, ...rig.body, ...rig.arms.left, ...rig.arms.right, ...rig.legs.left, ...rig.legs.right];
const tags = (parts) => parts.map((p) => p.tag);
const frontEdge = (p) => p.z - p.d / 2;
const lcg = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

function assertValid(rig) {
  const { head, body, arms, legs, stats } = rig;
  const limbs = [arms.left, arms.right, legs.left, legs.right];
  const limbCount = limbs.reduce((sum, parts) => sum + parts.length, 0);
  assert.deepEqual(stats, { headCount: head.length, bodyCount: body.length, limbCount, totalCount: head.length + body.length + limbCount });
  assert.ok(head.length > 0 && head.length <= HUMAN_PART_BUDGET.maxHeadParts);
  assert.ok(body.length > 0 && body.length <= HUMAN_PART_BUDGET.maxBodyParts);
  assert.ok(limbs.every((parts) => parts.length > 0) && limbCount <= HUMAN_PART_BUDGET.maxLimbParts);
  for (const part of allParts(rig)) {
    for (const key of ['w', 'h', 'd', 'x', 'y', 'z', 'rx', 'ry', 'rz', 'color']) {
      assert.ok(Number.isFinite(part[key]), `${part.tag}.${key}`);
    }
    assert.ok(part.w > 0 && part.h > 0 && part.d > 0, part.tag);
    assert.ok(typeof part.tag === 'string' && part.tag.length > 0);
    for (const key of ['color', 'emissive']) {
      if (key in part) assert.ok(Number.isInteger(part[key]) && part[key] >= 0 && part[key] <= 0xffffff, `${part.tag}.${key}`);
    }
  }
}

test('public constants preserve the expression list and box budget', () => {
  assert.deepEqual(EXPRESSION_TYPES, ['calm', 'fierce', 'smirk', 'tired', 'stoic']);
  assert.deepEqual(HUMAN_PART_BUDGET, { maxHeadParts: 26, maxBodyParts: 20, maxLimbParts: 12 });
  assert.ok(Object.isFrozen(EXPRESSION_TYPES) && Object.isFrozen(HUMAN_PART_BUDGET));
});

test('all eight clans and enemy roles generate valid rigs', () => {
  assert.equal(EXTENDED_CLAN_IDS.length, 8);
  for (const [i, clan] of EXTENDED_CLAN_IDS.entries()) {
    for (const role of roles) {
      const rng = lcg(i + 1);
      for (let n = 0; n < 64; n++) {
        assertValid(buildHumanPartBlueprint(rollHumanLook(clan, role, rng), { role, rng, facingZ: n % 2 ? 1 : -1 }));
      }
    }
  }
});

test('every hairstyle, outfit, accessory, beard and cape combination stays in budget', () => {
  for (const hairStyle of hairStyles) for (const outfit of outfits) for (const accessory of ACCESSORIES) {
    for (const beard of BEARD_STYLES) for (const cape of CAPE_STYLES) {
      assertValid(build({ hairStyle, outfit, accessory, beard, cape, armorVisual: true }));
    }
  }
});

test('an uncovered face has paired features and protrudes from the head', () => {
  const rig = build({ hairStyle: 'short', accessory: 'none' });
  const face = rig.head.find((p) => p.tag === 'head');
  for (const tag of ['eye', 'pupil', 'brow', 'cheek', 'ear']) {
    const pair = rig.head.filter((p) => p.tag === tag);
    assert.equal(pair.length, 2, tag);
    assert.equal(pair[0].x, -pair[1].x, tag);
  }
  for (const tag of ['eye', 'pupil', 'brow', 'nose', 'mouth', 'cheek']) {
    assert.ok(rig.head.some((p) => p.tag === tag && frontEdge(p) < frontEdge(face)), tag);
  }
  assert.ok(Math.abs(face.y + face.h / 2 - 1.72) < 0.01);
  assert.ok(rig.legs.left.some((p) => p.tag === 'boot' && Math.abs(p.y - p.h / 2) < 1e-9));
});

test('gas mask replaces facial details and its visor is in front of the shell', () => {
  const rig = build({ accessory: 'gasmask', beard: 'full_beard' });
  for (const tag of ['eye', 'pupil', 'brow', 'nose', 'mouth', 'cheek', 'beard']) {
    assert.ok(!tags(rig.head).includes(tag), tag);
  }
  const mask = rig.head.find((p) => p.tag === 'gasmask');
  const lens = rig.head.find((p) => p.tag === 'lens');
  assert.ok(mask && lens && frontEdge(lens) < frontEdge(mask));
});

test('a helmet or hood hides both ears without covering the eyes with a solid box', () => {
  for (const hairStyle of ['helmet', 'hood']) {
    const { head } = build({ hairStyle, accessory: 'none' });
    assert.ok(!tags(head).includes('ear'), hairStyle);
    for (const eye of head.filter((p) => p.tag === 'pupil')) {
      assert.ok(!head.some((p) => p.tag.startsWith(hairStyle) && frontEdge(p) <= frontEdge(eye)
        && Math.abs(p.x - eye.x) < p.w / 2 && Math.abs(p.y - eye.y) < p.h / 2), hairStyle);
    }
  }
});

test('all five expressions change the pose of the brows or mouth', () => {
  const poses = new Set(EXPRESSION_TYPES.map((expression) => {
    const rig = build({}, { expression });
    assert.equal(rig.expression, expression);
    return JSON.stringify(rig.head.filter((p) => ['brow', 'mouth'].includes(p.tag)).map(({ x, y, rz }) => [x, y, rz]));
  }));
  assert.equal(poses.size, EXPRESSION_TYPES.length);
});

test('facingZ defaults to -Z and reflects the entire rig for +Z', () => {
  const look = { hairStyle: 'ponytail', outfit: 'trader', cape: 'fur_cape' };
  const front = build(look);
  const flipped = build(look, { facingZ: 1 });
  assert.equal(front.facingZ, -1);
  assert.equal(flipped.facingZ, 1);
  assert.ok(front.head.find((p) => p.tag === 'nose').z < 0);
  assert.ok(flipped.head.find((p) => p.tag === 'nose').z > 0);
  assert.deepEqual(flipped.stats, front.stats);
  const mirrored = (value) => value === 0 ? 0 : -value;
  assert.deepEqual(allParts(flipped), allParts(front).map((p) => ({ ...p, z: mirrored(p.z), rx: mirrored(p.rx), ry: mirrored(p.ry) })));
});

test('civilian expressions favor calm or smirk; robbers favor fierce or stoic', () => {
  const share = (role, favored) => {
    const rng = lcg(710);
    const size = 1024;
    return Array.from({ length: size }, () => pickExpression({}, role, rng)).filter((id) => favored.includes(id)).length / size;
  };
  const calm = ['calm', 'smirk'];
  const stern = ['fierce', 'stoic'];
  for (const role of ['ordinary', 'friendly']) {
    assert.ok(share(role, calm) > 0.6);
    assert.ok(share(role, calm) > share('robber', calm) + 0.35);
    assert.ok(share('robber', stern) > share(role, stern) + 0.35);
  }
});

test('unknown styles and non-finite palette values fall back to a complete human', () => {
  const fallback = build({});
  assertValid(fallback);
  assert.ok(tags(fallback.body).includes('torso'));
  assert.deepEqual(build({ hairStyle: 'unknown', outfit: 'unknown', skinTone: Infinity, hairColor: NaN }), fallback);
  assert.equal(pickExpression({}, 'constructor', () => 0), pickExpression({}, 'bandit', () => 0));
});

test('hair has distinct geometry, with front, side, crown and rear layers for short hair', () => {
  const silhouettes = hairStyles.map((hairStyle) => JSON.stringify(build({ hairStyle }).head
    .filter((p) => /^(hair|hat|helmet|hood)-/.test(p.tag)).map(({ w, h, d, x, y, z }) => [w, h, d, x, y, z])));
  assert.equal(new Set(silhouettes).size, hairStyles.length);
  const shortTags = tags(build({ hairStyle: 'short' }).head);
  for (const tag of ['hair-front', 'hair-side', 'hair-top', 'hair-back']) assert.ok(shortTags.includes(tag), tag);
});

test('every outfit has a distinct silhouette before clothing colors are applied', () => {
  const silhouettes = outfits.map((outfit) => JSON.stringify(build({ outfit }).body.map(({ w, h, d, x, y, z }) => [w, h, d, x, y, z])));
  assert.equal(new Set(silhouettes).size, outfits.length);
  assert.ok(tags(build({ outfit: 'trader' }).body).includes('backpack'));
});

test('bandana sits above the eyes, brows and nose for all expressions', () => {
  const features = ['eye', 'pupil', 'brow', 'nose'];
  for (const facingZ of [-1, 1]) for (const expression of EXPRESSION_TYPES) {
    const { head } = build({ accessory: 'bandana' }, { facingZ, expression });
    const band = head.find((part) => part.tag === 'bandana');
    const knot = head.find((part) => part.tag === 'bandana-knot');
    const face = head.filter((part) => features.includes(part.tag));
    assert.equal(face.length, 7);
    for (const part of face) {
      const halfHeight = (Math.abs(Math.cos(part.rz)) * part.h + Math.abs(Math.sin(part.rz)) * part.w) / 2;
      assert.ok(band.y - band.h / 2 > part.y + halfHeight, `${expression}/${facingZ}/${part.tag}`);
    }
    assert.ok(knot.z * facingZ < 0, 'knot belongs on the back of the head');
  }
});

test('cheeks stand clear of the face and stay close to each skin tone with a warmer tint', () => {
  const channels = (color) => [color >> 16, (color >> 8) & 0xff, color & 0xff];
  for (const skinTone of SKIN_TONES) {
    const { head } = build({ skinTone });
    const face = head.find((part) => part.tag === 'head');
    const [r, g, b] = channels(face.color);
    const cheeks = head.filter((part) => part.tag === 'cheek');
    assert.equal(cheeks.length, 2);
    for (const cheek of cheeks) {
      const [cr, cg, cb] = channels(cheek.color);
      assert.ok(frontEdge(face) - frontEdge(cheek) >= 0.01);
      assert.ok(cheek.z + cheek.d / 2 > frontEdge(face), 'cheek remains attached');
      assert.ok(cr > r && cr - cg > r - g, 'subtle red warmth');
      assert.ok(Math.max(Math.abs(cr - r), Math.abs(cg - g), Math.abs(cb - b)) <= 24);
    }
  }
});

test('both shoulders have at least 1.5 cm of torso overlap', () => {
  const overlap = (a, b, axis, size) => Math.min(a[axis] + a[size] / 2, b[axis] + b[size] / 2)
    - Math.max(a[axis] - a[size] / 2, b[axis] - b[size] / 2);
  for (const outfit of outfits) {
    const { body, arms } = build({ outfit });
    const torso = body.find((part) => part.tag === 'torso');
    for (const parts of Object.values(arms)) {
      const arm = parts.find((part) => part.tag === 'arm');
      assert.ok(overlap(torso, arm, 'x', 'w') >= 0.015, outfit);
      assert.ok(overlap(torso, arm, 'y', 'h') > 0 && overlap(torso, arm, 'z', 'd') > 0, outfit);
    }
  }
});

test('both leg tops extend at least 6 cm into the lower torso', () => {
  for (const outfit of outfits) {
    const { body, legs } = build({ outfit });
    const torso = body.find((part) => part.tag === 'torso');
    for (const parts of Object.values(legs)) {
      const leg = parts.find((part) => part.tag === 'leg');
      assert.ok(leg.y + leg.h / 2 - (torso.y - torso.h / 2) >= 0.06, outfit);
      assert.ok(Math.abs(leg.x) + leg.w / 2 < torso.w / 2, outfit);
    }
  }
});

test('spiky and ponytail have matching sideburns on both sides', () => {
  for (const hairStyle of ['spiky', 'ponytail']) {
    const sides = build({ hairStyle }).head.filter((part) => part.tag === 'hair-side');
    assert.equal(sides.length, 2, hairStyle);
    assert.ok(sides[0].x < 0 && sides[1].x > 0, hairStyle);
    assert.deepEqual({ ...sides[0], x: -sides[0].x }, sides[1], hairStyle);
  }
});

test('the throat adds visible depth between the jaw and the collar', () => {
  const { head, body } = build({ outfit: 'civilian' });
  const jaw = head.find((part) => part.tag === 'head');
  const neck = body.find((part) => part.tag === 'neck');
  const collar = body.find((part) => part.tag === 'collar');
  const throat = body.find((part) => part.tag === 'throat');
  assert.ok(throat && throat.w < neck.w && frontEdge(throat) < frontEdge(neck));
  const visibleTop = Math.min(throat.y + throat.h / 2, jaw.y - jaw.h / 2);
  const visibleBottom = Math.max(throat.y - throat.h / 2, collar.y + collar.h / 2);
  assert.ok(visibleTop - visibleBottom >= 0.02);
  assert.notEqual(throat.color, neck.color);
});
