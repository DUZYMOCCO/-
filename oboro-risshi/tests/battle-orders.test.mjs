import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES } from '../js/data.js';
import { buildStageForTime } from '../js/rules.js?v=85';
import { battleIntroForRole, battleMeritAdvice } from '../js/story.js?v=85';

const standingOrder = 'いきなり勝てると思うな。戦果を拾ったら逃げろ。';

test('Toudou gives distinct role orders while preserving the survival message and story tone', () => {
  for (const stage of [STAGES[0], buildStageForTime(STAGES[0],'day'), buildStageForTime(STAGES[0],'night')]) {
    for (const [role, expected] of [
      ['soldier', /撤退命令.*隊が崩壊/], ['archer', /射落とせ.*駆けつける/],
      ['caster', /結界.*癒やせ/], ['shinobi', /手裏剣.*煙.*退き道/],
    ]) {
      const dialogue=battleIntroForRole(stage,role);
      assert.equal(dialogue[0].text,standingOrder);
      assert.equal(dialogue[1].speaker,'藤堂 厳');
      assert.match(dialogue[1].text,expected);
      assert.doesNotMatch(dialogue[1].text,/ボタン|チュートリアル|従来/);
    }
  }
});
test('later battles are unchanged and the shared first battle lines are not mutated', () => {
  const prior=JSON.stringify(STAGES[0].introLines);
  assert.equal(battleIntroForRole(STAGES[1],'archer'),STAGES[1].introLines);
  assert.equal(battleIntroForRole(STAGES[0],'unknown'),STAGES[0].introLines);
  assert.equal(battleIntroForRole(STAGES[0],'soldier').length,STAGES[0].introLines.length);
  assert.equal(JSON.stringify(STAGES[0].introLines),prior);
});

test('Toudou advises survivors who earned zero personal merit, not soldiers who fell or contributed', () => {
  for (const outcome of ['victory','retreat']) {
    const line=battleMeritAdvice({outcome,earnedMerit:0});
    assert.equal(line.speaker,'藤堂 厳');
    assert.match(line.text,/武功はない.*死に急げとは言わない.*精進しろ/);
    assert.equal(battleMeritAdvice({outcome,earnedMerit:7}),null);
  }
  assert.equal(battleMeritAdvice({outcome:'defeat',earnedMerit:0}),null);
});
