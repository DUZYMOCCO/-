import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ANIME_GIRL_ASSETS, loadAnimeGirl } from '../js/anime_girl.mjs';

test('anime girl GLB model and textures exist on disk', () => {
  for (const rel of Object.values(ANIME_GIRL_ASSETS)) {
    assert.ok(existsSync(new URL(rel, new URL('../js/anime_girl.mjs', import.meta.url))), `missing ${rel}`);
  }
});

test('loadAnimeGirl resolves cleanly to null in headless Node environment', async () => {
  const res = await loadAnimeGirl({});
  assert.equal(res, null);
});
