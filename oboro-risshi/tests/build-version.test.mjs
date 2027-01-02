import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { OBORO_BUILD_VERSION } from '../js/build-version.js';

test('loaded Oboro version matches publication manifest and is in the offline list', async () => {
  const context = { self:{} };
  vm.runInNewContext(await readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'), context);
  const meta = context.self.GAME_ASSETS['oboro-risshi'];
  assert.equal(OBORO_BUILD_VERSION, meta.gameVersion);
  assert.ok(meta.files.includes('js/build-version.js'));
});
