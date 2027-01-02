import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('battle cues are three distinct short mono PCM assets in the offline manifest', async () => {
  const context = { self: {} };
  vm.runInNewContext(await readFile(new URL('../sw-assets.js', import.meta.url), 'utf8'), context);
  const assets = context.self.GAME_ASSETS['oboro-risshi'].files;
  const waveData = await Promise.all(['blade-swing','blade-contact','guard'].map(async id => {
    const rel = 'assets/audio/field-' + id + '.wav';
    assert.ok(assets.includes(rel));
    return readFile(new URL('../'+rel, import.meta.url));
  }));
  for (const data of waveData) {
    assert.equal(data.toString('ascii',0,4),'RIFF');
    assert.equal(data.toString('ascii',8,12),'WAVE');
    assert.equal(data.readUInt16LE(20),1);
    assert.equal(data.readUInt16LE(22),1);
    assert.ok(data.length < 40000);
  }
  assert.equal(new Set(waveData.map(b=>b.toString('base64'))).size,3);
});
