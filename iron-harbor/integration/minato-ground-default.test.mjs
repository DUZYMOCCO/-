import test from 'node:test';
import assert from 'node:assert/strict';
import {groundCandidateRequestedInFrame as ground, GROUND_QUERY_KEYS}
  from '../docs/regions-20261226/docs/minato-loop/06_prototype/tidewalk-ground-switch.js';

test('Minato default preserves explicit child and parent ground choices',()=>{
  assert.equal(ground('?groundDefault=b','?v=1'),true);
  assert.equal(ground('?groundDefault=unknown','?v=1'),false);
  assert.equal(ground('','?v=1'),false);
  for(const key of GROUND_QUERY_KEYS){
    assert.equal(ground('?groundDefault=b','?'+key+'=off'),false);
    assert.equal(ground('','?'+key+'=alt'),true);
    assert.equal(ground('?groundDefault=b&'+key+'=off','?'+key+'=alt'),false);
    assert.equal(ground('?'+key+'=alt','?'+key+'=off'),true);
  }
});
