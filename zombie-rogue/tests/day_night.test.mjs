import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_CYCLE_SEC, evaluateDayNight, nightFogRange, nightStealthMul } from '../js/day_night.mjs';

test('open-world clock starts at 08:00 and cycles through all four phases every six minutes', () => {
  assert.equal(DAY_CYCLE_SEC, 360);
  assert.equal(evaluateDayNight(0).hour, 8);
  const samples = [
    [0, '08:00', 'day', '昼', '☀', 0],
    [3.75, '08:15', 'day', '昼', '☀', 0],
    [134.75, '16:59', 'day', '昼', '☀', 0],
    [135, '17:00', 'sunset', '夕', '🌇', 0],
    [172.5, '19:30', 'night', '夜', '🌙', 1],
    [217.5, '22:30', 'night', '夜', '🌙', 1],
    [240, '00:00', 'night', '夜', '🌙', 1],
    [307.25, '04:29', 'night', '夜', '🌙', 1],
    [307.5, '04:30', 'dawn', '朝', '🌅', 1],
    [337.5, '06:30', 'day', '昼', '☀', 0],
    [360, '08:00', 'day', '昼', '☀', 0],
  ];
  for (const [t, clockText, phase, phaseLabel, icon, night] of samples) {
    const dn = evaluateDayNight(t);
    assert.deepEqual([dn.clockText, dn.phase, dn.phaseLabel, dn.icon, dn.night], [clockText, phase, phaseLabel, icon, night]);
    assert.deepEqual(evaluateDayNight(t + DAY_CYCLE_SEC), dn);
  }
});

test('twilight fades smoothly, with a warm peak between the daytime and nighttime palettes', () => {
  for (const [a, b, start] of [[135, 172.5, 0], [307.5, 337.5, 1]]) {
    let prev = start;
    for (let i = 1; i <= 100; i++) {
      const { night, sunset } = evaluateDayNight(a + (b - a) * i / 100);
      assert.ok(night >= 0 && night <= 1 && sunset >= 0 && sunset <= 1);
      assert.ok(start === 0 ? night > prev : night < prev);
      assert.ok(Math.abs(night - prev) < 0.02);
      prev = night;
    }
    const midpoint = evaluateDayNight((a + b) / 2);
    assert.equal(midpoint.night, 0.5);
    assert.equal(midpoint.sunset, 1);
    assert.equal(midpoint.todPeriod.fog, 0xd98758);
  }
  const day = evaluateDayNight(0).todPeriod;
  const night = evaluateDayNight(240).todPeriod;
  assert.deepEqual([day.sunI, day.hemiI, day.env], [2.25, 0.82, 0.57]);
  assert.deepEqual([night.sunI, night.hemiI, night.env, night.fog], [0.24, 0.16, 0.05, 0x0b111c]);
});

test('night fog quarters open-world visibility and a flashlight extends the range', () => {
  const day = nightFogRange(true, true, 0, false);
  assert.deepEqual(day, { near: 65, far: 240 });
  assert.deepEqual(nightFogRange(false, true, 0, true), { near: 38, far: 140 });
  assert.deepEqual(nightFogRange(false, false, 0, false), { near: 23, far: 76 });
  for (const [open, wide] of [[true, true], [false, true], [false, false]]) {
    assert.deepEqual(nightFogRange(open, wide, 1, false), { near: 6, far: 30 });
    assert.deepEqual(nightFogRange(open, wide, 1, true), { near: 12, far: 54 });
  }
  assert.ok(nightFogRange(true, true, 1, false).far <= day.far / 4);
  assert.ok(nightFogRange(true, true, 1, true).far > nightFogRange(true, true, 1, false).far);
  assert.deepEqual(nightFogRange(true, true, 0.5, false), { near: 35.5, far: 135 });
});

test('darkness reduces enemy vision distance unless the flashlight is on', () => {
  assert.equal(nightStealthMul(0, false), 1);
  assert.equal(nightStealthMul(0, true), 1);
  assert.equal(nightStealthMul(1, false), 0.65);
  assert.equal(nightStealthMul(1, true), 1.38);
  assert.ok(nightStealthMul(0.5, false) < 1 && nightStealthMul(0.5, true) > 1);
});
