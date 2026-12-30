import test from 'node:test';
import assert from 'node:assert/strict';
import { createStreamScanGate } from '../js/stream-scan.js';

const player = (x = 0, z = 0, yaw = 0, travelMode = 'drive') => ({ x, z, yaw, travelMode });

test('stationary and sub-threshold frames do not rescan; movement, warp and mode change do', () => {
  const gate = createStreamScanGate();
  assert.equal(gate.shouldScan(player(), 0), true);
  for (let i = 1; i <= 120; i++) assert.equal(gate.shouldScan(player(8, 8), i * 17), false);
  assert.equal(gate.shouldScan(player(12), 2200), true);
  assert.equal(gate.shouldScan(player(7000), 2201), true);
  assert.equal(gate.shouldScan(player(7000, 0, 0, 'fly'), 2202), true);
});

test('settled loads re-open slots and failures retry at their earliest deadline', () => {
  const gate = createStreamScanGate();
  gate.shouldScan(player(), 0);
  gate.invalidate();
  assert.equal(gate.shouldScan(player(), 1), true);
  gate.retryAt(9000);
  gate.retryAt(8000);
  assert.equal(gate.shouldScan(player(), 7999), false);
  assert.equal(gate.shouldScan(player(), 8000), true);
  gate.retryAt(9000);
  assert.equal(gate.shouldScan(player(), 8999), false);
  assert.equal(gate.shouldScan(player(), 9000), true);
});

test('terrain reprioritizes on meaningful heading changes without a false turn at +/- pi', () => {
  const gate = createStreamScanGate({ trackHeading: true });
  gate.shouldScan(player(0, 0, Math.PI - .05), 0);
  assert.equal(gate.shouldScan(player(0, 0, -Math.PI + .05), 1), false);
  assert.equal(gate.shouldScan(player(0, 0, -Math.PI + .5), 2), true);
});
