import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {workshopExitLabel,workshopInlineExitLabel} from './workbench.js';

test('workshop opened from the underground refuge names the hall it returns to',()=>{
  assert.equal(workshopExitLabel({returnToHall:true}),'灯の広間へ戻る');
  assert.equal(workshopExitLabel({returnToHall:true,shelfExit:true}),'装備せず灯の広間へ');
  assert.equal(workshopExitLabel({returnToHall:true,previewExit:true}),'変更せず灯の広間へ');
  for(const opts of [{returnToHall:true},{returnToHall:true,shelfExit:true},{returnToHall:true,previewExit:true}])
    assert.doesNotMatch(workshopExitLabel(opts),/広場/);
});

test('surface departure labels keep their existing wording',()=>{
  assert.equal(workshopExitLabel(),'出発　↗');
  assert.equal(workshopExitLabel({returnToHall:false}),'出発　↗');
  assert.equal(workshopExitLabel({shelfExit:true}),'装備せず出発');
  assert.equal(workshopExitLabel({previewExit:true}),'変更せず出発');
});

test('inline departure buttons return to the hall by name, not as surface departures',()=>{
  const surface='出発する　→';
  assert.equal(workshopInlineExitLabel(surface,true),'灯の広間へ戻る');
  assert.equal(workshopInlineExitLabel(surface,false),surface);
  for(const label of ['装備せず出発','変更せず出発','拾いに出る　→','探しに出る　→']){
    assert.equal(workshopInlineExitLabel(label,true),'灯の広間へ戻る');
    assert.equal(workshopInlineExitLabel(label,false),label);
  }

  const source=readFileSync(new URL('./workbench.js',import.meta.url),'utf8');
  const inlineLeaves=[...source.matchAll(/button\('leave',workshopInlineExitLabel\('([^']+)',returnToHall\)/g)].map(m=>m[1]);
  assert.deepEqual(inlineLeaves,['拾いに出る　→','出発する　→','探しに出る　→','出発する　→']);
  assert.doesNotMatch(source,/button\('leave','(?:出発する|拾いに出る|探しに出る)/);
});
