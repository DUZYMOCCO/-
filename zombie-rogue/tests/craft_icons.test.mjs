import test from 'node:test';
import assert from 'node:assert/strict';
import { ICON_PATTERNS, resolveIconKey, iconSvg } from '../js/craft_icons.mjs';
import { STRUCTURE_IDS } from '../js/structures.mjs';
import { TRAP_DEFS } from '../js/traps.mjs';
import { VEHICLE_DEFS } from '../js/vehicles.mjs';

test('all icon patterns are valid 8x8 pixel grids', () => {
  for (const [k, rows] of Object.entries(ICON_PATTERNS)) {
    assert.equal(rows.length, 8, `${k} height`);
    for (const r of rows) assert.equal(r.length, 8, `${k} row width`);
  }
});

test('iconSvg resolves structures, traps, vehicles, armor, guns and unknown fallbacks cleanly', () => {
  for (const id of STRUCTURE_IDS) {
    assert.ok(iconSvg(`struct:${id}`, 30).startsWith('<svg '));
  }
  for (const id of Object.keys(TRAP_DEFS)) {
    assert.ok(iconSvg(`trap:${id}`, 30).includes('<rect '));
  }
  for (const id of Object.keys(VEHICLE_DEFS)) {
    assert.ok(iconSvg(`vehicle:${id}`, 30).includes('<rect '));
  }
  assert.equal(resolveIconKey('gun:bow'), 'bow');
  assert.equal(resolveIconKey('armor:knight_helm'), 'head');
  assert.equal(resolveIconKey('armor:shadow_cloak'), 'cloak');
  assert.equal(resolveIconKey('unknown_item_xyz'), 'scrap');
});
