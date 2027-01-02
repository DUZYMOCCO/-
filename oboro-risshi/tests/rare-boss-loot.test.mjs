import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldDropSecretSeal, SECRET_SEAL_DROP_CHANCES } from '../js/rare-boss-loot.js';
test('rare loot rolls only on bosses from the third battlefield onwards', () => {
  const boss = {isBoss:true};
  const non = {isBoss:false};
  const mustNotRoll = () => { throw new Error('must not touch RNG'); };
  for (const id of [1,2]) assert.equal(shouldDropSecretSeal(id,boss,mustNotRoll),false);
  for (const id of [3,4,5]) {
    assert.equal(shouldDropSecretSeal(id,non,mustNotRoll),false);
    const chance = SECRET_SEAL_DROP_CHANCES[id];
    assert.equal(shouldDropSecretSeal(id,boss,()=>chance-.000001),true);
    assert.equal(shouldDropSecretSeal(id,boss,()=>chance),false);
  }
});