import test from 'node:test';
import assert from 'node:assert/strict';
import {spriteBank} from '../js/sprites.js';

test('only the two visible peer portraits request art; failed/pending loads keep stock fallback', () => {
  const requested = [];
  globalThis.Image = class { set src(v) { requested.push([v,this]); } };
  const unit = {id:'peer1',isPeer:true,weapon:'bow',appearance:{role:'archer',tile:10,variant:0}};
  for(const patch of [{isPeer:false},{id:'sayo'},{isOfficer:true},{weapon:'spear'},{appearance:{role:'archer',tile:9}}]) {
    assert.equal(spriteBank.archerFaceFor({...unit,...patch}, false), null);
  }
  assert.equal(spriteBank.archerFaceFor(unit,true), null);
  assert.equal(requested.length,0);
  assert.equal(spriteBank.archerFaceFor(unit,false),null);
  assert.equal(spriteBank.archerFaceFor(unit,false),null);
  assert.equal(requested.length,1);
  const img=requested[0][1];
  Object.assign(img,{naturalWidth:1440,naturalHeight:240});
  img.onload();
  assert.equal(spriteBank.archerFaceFor(unit,false).cellW,360);
  assert.match(requested[0][0],/face-10\.webp\?v=\d+$/);
  const other={...unit,appearance:{...unit.appearance,tile:11}};
  spriteBank.archerFaceFor(other,false);
  assert.match(requested[1][0],/face-11\.webp\?v=\d+$/);
  requested[1][1].onload(); // invalid dimensions: preserve fallback
  assert.equal(spriteBank.archerFaceFor(other,false),null);
  assert.equal(requested.length,2);
  delete globalThis.Image;
});

test('hub preloads the exact sprite bank instance consumed by the renderer', async () => {
  const { readFile } = await import('node:fs/promises');
  const url = (f) => new URL('../js/' + f, import.meta.url);
  const [ui, renderer] = await Promise.all([readFile(url('ui.js'), 'utf8'), readFile(url('renderer.js'), 'utf8')]);
  const specifier = /from '(\.\/sprites\.js\?v=\d+)'/;
  assert.ok(ui.match(specifier));
  assert.equal(ui.match(specifier)?.[1], renderer.match(specifier)?.[1]);
});
