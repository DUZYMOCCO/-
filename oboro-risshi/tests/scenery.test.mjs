import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { STAGES } from '../js/data.js?v=13';

const read = file => readFileSync(new URL('../' + file, import.meta.url));

test('every battlefield and its shared layers ship in the offline asset list', () => {
  const self = {};
  runInNewContext(read('sw-assets.js').toString(), { self });
  const { files } = self.GAME_ASSETS['oboro-risshi'];
  assert.ok(files.includes('js/scenery.js'));
  const layers = new Set(['landmarks', 'branches']);
  for (const stage of STAGES) {
    layers.add(stage.theme);
    if (stage.river) {
      layers.add('stream');
      layers.add('bridge');
    }
  }
  for (const name of layers) {
    const file = 'assets/scenery/' + name + '.webp';
    assert.ok(files.includes(file), file);
    const data = read(file);
    assert.equal(data.toString('ascii', 8, 12), 'WEBP', file);
    assert.equal(data.readUInt32LE(4) + 8, data.length, file);
  }
});
