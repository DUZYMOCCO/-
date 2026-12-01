import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { AMBIENT_TRACKS, AmbientBgmPlayer } from '../js/ambient_bgm.mjs';

test('all five ambient post-apocalyptic BGM tracks exist on disk', () => {
  assert.equal(AMBIENT_TRACKS.length, 5);
  for (const rel of AMBIENT_TRACKS) {
    assert.ok(existsSync(new URL(rel, new URL('../js/ambient_bgm.mjs', import.meta.url))), `missing ${rel}`);
  }
});

test('AmbientBgmPlayer supports BgmPlayer lifecycle safely without browser Audio', () => {
  const sfx = { muted: false };
  const bgm = new AmbientBgmPlayer(sfx);
  bgm.setTrack('title', true);
  bgm.start('title');
  assert.equal(bgm.playing, true);
  bgm.pause();
  assert.equal(bgm.paused, true);
  bgm.resume();
  assert.equal(bgm.paused, false);
  bgm.setEnabled(false);
  assert.equal(bgm.enabled, false);
  bgm.tick();
  bgm.stop(true);
  assert.equal(bgm.playing, false);
});
