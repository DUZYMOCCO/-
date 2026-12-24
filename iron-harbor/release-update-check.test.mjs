// Release check for updates: the import map URLs, the service-worker cache
// list and the cache version must all move together, so a device that opens an
// updated build never mixes old and new modules. Read-only file checks only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// Cache versions that devices may still hold from earlier releases.
const PREVIOUS_RELEASES = ['v20261221_01_hearth_public', 'v20261222_01_hearth_public', 'v20261222_02_hearth_public', 'v20261222_03_hearth_public', 'v20261223_01_dialogue_integration', 'v20261224_01_map_night', 'v20261224_02_map_icon', 'v20261224_02_salvage_close', 'v20261224_02_refuge_exit_label', 'v20261224_03_integration_salvage_exit', 'v20261224_03_map_anchor', 'v20261224_04_map_landmarks', 'v20261224_05_map_all_landmarks', 'v20261224_06_ponco_arrival', 'v20261224_07_return_camera', 'v20261224_08_arrival_badge', 'v20261224_08_seat_hud', 'v20261224_09_arrival_seats', 'v20261224_10_secondary_note','v20261224_11_secondary_fire','v20261224_11_twilight_sun_low','v20261224_12_hearth_public'];
const PREVIEW_PAGES = ['garage-bays-preview.html', 'convoy-preview.html'];

const read = rel => readFileSync(path.join(ROOT, rel));
const text = rel => read(rel).toString('utf8');
const contentHash = rel => createHash('sha256')
  .update(text(rel).replace(/\r\n/g, '\n'), 'utf8').digest('hex').slice(0, 12);
const posix = p => path.posix.normalize(p);
const resolveFrom = (fromRel, spec) => posix(path.posix.join(path.posix.dirname(fromRel), spec));
const IMPORT_RE = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]|import\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g;
const importedSpecifiers = source => [...source.matchAll(IMPORT_RE)].map(m => m[1] ?? m[2]);
const importMapOf = html => {
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert.ok(m, 'import map is present');
  return JSON.parse(m[1]).imports;
};
const buildOf = html => {
  const m = html.match(/<meta name="iron-harbor-build" content="([^"]+)">/);
  assert.ok(m, 'build tag is present');
  assert.match(m[1], /^\d{8}\.\d{2}$/);
  return m[1];
};
const releaseTagOf = build => build.replace('.', '-') + '-hearth';

// Walk every static/dynamic relative import from an entry module.
function walkModules(entry, importMap) {
  const seen = new Set();
  const missing = [];
  const unversioned = [];
  const stack = [entry];
  while (stack.length) {
    const rel = stack.pop();
    if (seen.has(rel)) continue;
    seen.add(rel);
    for (const spec of importedSpecifiers(text(rel))) {
      if (spec.includes('?')) unversioned.push([rel, spec]);
      const target = resolveFrom(rel, spec.split('?')[0]);
      if (!target.endsWith('.js')) {
        missing.push([rel, spec, 'not a module']);
      } else {
        if (!importMap['./' + target]) missing.push([rel, spec, './' + target]);
        stack.push(target);
      }
    }
  }
  return {seen, missing, unversioned};
}

// Every module URL gets ?v=<sha256(LF-normalised content)[:12]>.
function assertHashedImportMap(importMap, skip) {
  for (const [key, value] of Object.entries(importMap)) {
    assert.match(key, /^\.\/.+\.js$/);
    if (skip.includes(key)) continue;
    const target = key.slice(2);
    assert.ok(statSync(path.join(ROOT, target)).isFile(), `${target} exists`);
    assert.equal(value, './' + target + '?v=' + contentHash(target), `${key} points at the current content`);
  }
}

test('index.html import map covers the whole module graph with current content hashes', () => {
  const html = text('index.html');
  const build = buildOf(html);
  const tag = releaseTagOf(build);
  const importMap = importMapOf(html);

  // Changed stylesheets must not keep an older query tag.
  const links = [...html.matchAll(/<link rel="stylesheet" href="(\.\/[^"]+)">/g)].map(m => m[1]);
  assert.ok(links.length >= 3, 'stylesheet links are found');
  for (const href of links) {
    assert.equal(href.split('?v=')[1], tag, `${href} uses the current release tag`);
  }
  const entry = html.match(/<script type="module" src="(\.\/[^"]+)"><\/script>/)?.[1];
  assert.equal(entry, './startup.js?v=' + tag);
  assert.equal(importMap['./startup.js'], './startup.js?v=' + tag);

  assertHashedImportMap(importMap, ['./startup.js']);
  const graph = walkModules('startup.js', importMap);
  assert.deepEqual(graph.missing, [], 'no reachable module is loaded without an import-map entry');
  assert.deepEqual(graph.unversioned, [], 'no module URL is written with its own query string');
  assert.deepEqual(Object.keys(importMap).map(k => k.slice(2)).sort(), [...graph.seen].sort(),
    'the import map lists exactly the modules the game loads');
});

test('preview pages pin every module they import through their own import map', () => {
  for (const page of PREVIEW_PAGES) {
    const html = text(page);
    const importMap = importMapOf(html);
    assertHashedImportMap(importMap, []);
    const inline = html.match(/<script type="module">([\s\S]*?)<\/script>/);
    assert.ok(inline, page + ' has its module script');
    const entries = importedSpecifiers(inline[1]);
    assert.ok(entries.length > 0);
    const seen = new Set();
    for (const spec of entries) {
      assert.ok(!spec.includes('?'), `${page} lets the import map add the version`);
      const target = spec.slice(2);
      assert.equal(importMap[spec], './' + target + '?v=' + contentHash(target));
      const graph = walkModules(target, importMap);
      assert.deepEqual(graph.missing, [], `${page}: ${spec} graph is fully mapped`);
      assert.deepEqual(graph.unversioned, []);
      for (const rel of graph.seen) seen.add(rel);
    }
    assert.deepEqual(Object.keys(importMap).map(k => k.slice(2)).sort(), [...seen].sort(),
      page + ' import map lists exactly its module graph');
  }
});

test('service worker cache version changes with the build and lists every distributed file', () => {
  const html = text('index.html');
  const build = buildOf(html);
  const sw = JSON.parse(text('sw-assets.js').match(/self\.GAME_ASSETS\['iron-harbor'\]=(\{[\s\S]*\});/)[1]);

  assert.match(sw.version, /^v\d{8}_\d{2}_[a-z0-9_]+$/);
  assert.ok(sw.version.startsWith('v' + build.replace('.', '_') + '_'),
    `cache version ${sw.version} carries build ${build}`);
  for (const old of PREVIOUS_RELEASES) {
    assert.notEqual(sw.version, old, `cache version is not reused from ${old}`);
    assert.ok(sw.version > old, `cache version ${sw.version} sorts after ${old}`);
  }
  assert.match(sw.gameVersion, /^\d+\.\d+\.\d+-[a-z]+$/);

  const files = sw.files;
  assert.deepEqual(files, [...files].sort(), 'file list is sorted');
  assert.equal(new Set(files).size, files.length, 'file list has no duplicates');
  for (const rel of files) assert.ok(statSync(path.join(ROOT, rel)).isFile(), `${rel} exists`);

  const shipped = [];
  (function walk(dir) {
    for (const name of readdirSync(path.join(ROOT, dir))) {
      const rel = dir ? dir + '/' + name : name;
      if (statSync(path.join(ROOT, rel)).isDirectory()) walk(rel);
      else shipped.push(rel);
    }
  })('');
  const distributed = shipped.filter(rel => !rel.endsWith('.test.mjs') && !rel.startsWith('docs/') && rel !== 'result_ja.md' && rel !== 'result_night.md');
  assert.deepEqual(distributed.filter(rel => !files.includes(rel)), [], 'every distributed file is precached');

  // Every module reachable from the pages is part of the cache list.
  const pageGraphs = [
    ['index.html', walkModules('startup.js', importMapOf(html)).seen],
    ...PREVIEW_PAGES.map(page => {
      const inline = text(page).match(/<script type="module">([\s\S]*?)<\/script>/)[1];
      const importMap = importMapOf(text(page));
      const seen = new Set();
      for (const spec of importedSpecifiers(inline)) for (const rel of walkModules(spec.slice(2), importMap).seen) seen.add(rel);
      return [page, seen];
    })
  ];
  for (const [page, seen] of pageGraphs) {
    assert.deepEqual([...seen].filter(rel => !files.includes(rel)), [], `${page} modules are precached`);
  }
});
