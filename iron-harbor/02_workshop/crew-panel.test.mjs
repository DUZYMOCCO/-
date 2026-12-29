import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {crewMenu} from './crew-menu.js';
import {CREW_SEAT_LABEL} from './crew.js';

const cssPath = fileURLToPath(new URL('./workbench.css', import.meta.url));
const menuPath = fileURLToPath(new URL('./crew-menu.js', import.meta.url));
const css = readFileSync(cssPath, 'utf8');

function mediaBlock(source, header) {
  const start = source.indexOf(header);
  assert.ok(start >= 0, 'missing ' + header);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error('unclosed media block ' + header);
}

function crewState() {
  return {
    garage: ['cart', 'skiff'],
    equipped: {chassis: 'skiff', armor: 'bare'},
    crew: {
      cart: {driver: 'ponco', main: null, support: null},
      skiff: {driver: null, main: 'flint', secondary: 'owl', special: 'rivet', support: null},
    },
    mainPractice: 0,
    revision: 0,
  };
}

function button(action, label, {id = '', cls = '', selected} = {}) {
  return `<button data-action="${action}"${id ? ` data-id="${id}"` : ''}${cls ? ` class="${cls}"` : ''}`
    + `${selected === undefined ? '' : ` aria-pressed="${selected}"`}>${label}</button>`;
}

test('crew panel keeps every Japanese seat label in its pin while previewing the skiff', () => {
  const html = crewMenu(crewState(), {
    chassis: 'skiff', seat: 'special', selected: null, button,
    chassisNames: {cart: '手製の初号車', skiff: '旧型の渡り車'}, armor: 'bare',
  });
  assert.match(html, /crew-chassis-picker/);
  assert.equal((html.match(/class="crew-pin"/g) || []).length, 5);
  for (const label of Object.values(CREW_SEAT_LABEL)) {
    assert.ok(html.includes(`<b>${label}</b>`), 'seat label missing: ' + label);
  }
});

test('short-landscape crew pins scale with the height-limited vehicle and fit the longest seat label', () => {
  const block = mediaBlock(css, '@media(orientation:landscape) and (max-height:470px){');
  const normal = block.match(/\.crew-vehicle\{width:min\(100%,max\((\d+)px,calc\(\(100dvh - (\d+)px\)\*([\d.]+)\)\)\)/);
  const picker = block.match(/\.crew-map-side:has\(\.crew-chassis-picker\) \.crew-vehicle\{width:min\(100%,max\((\d+)px,calc\(\(100dvh - (\d+)px\)\*([\d.]+)\)\)\)/);
  const pin = block.match(/button\.crew-pin\{([^}]+)\}/);
  assert.ok(normal, 'normal vehicle width rule');
  assert.ok(picker, 'chassis-picker vehicle width rule');
  assert.ok(pin, 'compact pin rule');

  const [floor, normalOffset, scale] = normal.slice(1).map(Number);
  const [pickerFloor, pickerOffset, pickerScale] = picker.slice(1).map(Number);
  assert.equal(floor, pickerFloor);
  const rules = pin[1];
  const maxPct = Number(rules.match(/max-width:([\d.]+)%/)[1]);
  const minPx = Number(rules.match(/min-width:([\d.]+)px/)[1]);
  const padding = rules.match(/padding:(\d+)px (\d+)px/);
  const gap = Number(rules.match(/column-gap:([\d.]+)px/)[1]);
  const clamp = rules.match(/font-size:clamp\(([\d.]+)px,([\d.]+)dvh,([\d.]+)px\)/);
  assert.ok(padding && clamp, 'pin padding and fluid font size');
  const padX = Number(padding[2]);
  const [fontMin, fontRate, fontMax] = clamp.slice(1).map(Number);
  const border = 2;
  const labels = Object.values(CREW_SEAT_LABEL);

  const pins = Object.fromEntries([...readFileSync(menuPath, 'utf8')
    .match(/const pins=\{([^}]+)\}/)[1]
    .matchAll(/(\w+):\[(\d+),(\d+)\]/g)]
    .map(m => [m[1], [Number(m[2]), Number(m[3])]]));
  assert.equal(Object.keys(pins).length, 5);

  for (const height of [320, 360, 375, 390, 470]) {
    // With both chassis registered, the picker row makes the vehicle smaller.
    const vehicle = Math.min(10000, Math.max(floor, (height - pickerOffset) * pickerScale));
    const vehicleNormal = Math.min(10000, Math.max(floor, (height - normalOffset) * scale));
    assert.ok(vehicle <= vehicleNormal);
    const vehicleHeight = vehicle / 1.5;
    const font = Math.min(fontMax, Math.max(fontMin, fontRate * height / 100));
    const maxWidth = vehicle * maxPct / 100;
    const box = {};
    for (const [seat, label] of Object.entries(CREW_SEAT_LABEL)) {
      // Symbol + gap + name; padding and border are border-box additions.
      const intrinsic = font + gap + [...label].length * font + 2 * padX + border;
      const width = Math.min(maxWidth, Math.max(minPx, intrinsic));
      const [x, y] = pins[seat];
      const cx = vehicle * x / 100, cy = vehicleHeight * y / 100;
      const left = cx - width / 2, right = cx + width / 2;
      assert.ok(left >= -0.01 && right <= vehicle + 0.01,
        `${seat} pin escapes vehicle at ${height}px: ${left.toFixed(1)}..${right.toFixed(1)} of ${vehicle}`);
      box[seat] = {left, right, w: width};
    }
    const longest = labels.sort((a, b) => b.length - a.length)[0];
    const longestIntrinsic = font + gap + [...longest].length * font + 2 * padX + border;
    assert.ok(longestIntrinsic <= maxWidth + 0.01,
      `longest label ${longest} needs ${longestIntrinsic.toFixed(1)}px > ${maxWidth.toFixed(1)}px at ${height}px`);
    // Top/bottom pin rows remain horizontally separate so labels do not collide.
    for (const row of [['special', 'main', 'secondary'], ['support', 'driver']]) {
      const sorted = row.map(s => box[s]).sort((a, b) => a.left - b.left);
      for (let i = 1; i < sorted.length; i++) {
        assert.ok(sorted[i].left > sorted[i - 1].right,
          `crowded pins in row ${row.join('/')} at ${height}px`);
      }
    }
    for (const seat of Object.keys(box)) {
      const [, y] = pins[seat];
      const cy = vehicleHeight * y / 100;
      assert.ok(cy - 22 >= 0 && cy + 22 <= vehicleHeight + 0.01,
        `${seat} pin vertical bounds at ${height}px`);
    }
  }
});
