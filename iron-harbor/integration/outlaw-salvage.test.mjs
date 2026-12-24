import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WRECK_TYPE_NAME,wreckLabel,claimId,inspectWreck} from './outlaw-salvage.js';

// The salvage panel replaced the raw wreck id with a player-facing name.
test('wreck label never exposes the internal wreck id',()=>{
  for(const id of ['outlaw-north-01','outlaw-north-02']){
    for(const condition of ['disabled','totaled']){
      const label=wreckLabel({id,condition});
      assert.equal(label,WRECK_TYPE_NAME);
      assert.ok(label.length>0);
      assert.ok(!label.includes(id));
      assert.ok(!/outlaw-north/.test(label));
    }
  }
});

// A wreck that already carries a display name keeps it instead of the fallback.
test('wreck label prefers an existing display name',()=>{
  assert.equal(wreckLabel({id:'outlaw-north-01',name:'北の道の遺棄車体'}),'北の道の遺棄車体');
  assert.equal(wreckLabel({id:'outlaw-north-02',label:'関所跡の残骸'}),'関所跡の残骸');
  assert.equal(wreckLabel({id:'outlaw-north-01',name:'  北の道の遺棄車体  '}),'北の道の遺棄車体');
  assert.equal(wreckLabel({id:'outlaw-north-01',name:'',label:'  '}),WRECK_TYPE_NAME);
  assert.equal(wreckLabel(null),WRECK_TYPE_NAME);
  assert.equal(wreckLabel(undefined),WRECK_TYPE_NAME);
});

// Internal ids and the recovery rules themselves stay untouched.
test('claim id and inspect still use the internal wreck id',()=>{
  const wreck={id:'outlaw-north-01',condition:'disabled',cargo:{scrap:2,shell:0,coil:1}};
  assert.equal(claimId(wreck.id),'outlaw:outlaw-north-01');
  const preview=inspectWreck(wreck);
  assert.equal(preview.ok,true);
  assert.equal(preview.id,'outlaw:outlaw-north-01');
  assert.equal(preview.wreck,'outlaw-north-01');
});

// The salvage panel must render the helper's label, not the raw id.
test('salvage panel no longer interpolates the raw wreck id',()=>{
  const source=readFileSync(new URL('./adventure.js',import.meta.url),'utf8');
  assert.ok(source.includes('const name=wreckLabel(wreckNear);'));
  assert.ok(!source.includes("'+preview.wreck+'"));
});
