import test from 'node:test';
import assert from 'node:assert/strict';
import {BattleWorld} from '../js/world.js';
import {OboroApp} from '../js/ui.js';

function model() {
  const w=Object.assign(Object.create(BattleWorld.prototype), {
    state:'paused',retreatAvailable:false,retreatTimer:null,allies:[{alive:true}],initialAllyCount:1,
    player:{hp:100,maxHp:100}, clearSlashTiming(){},
  });
  const els=new Map();
  const focused=[];
  const app=Object.assign(Object.create(OboroApp.prototype), {
    world:w, el:{modalPause:{classList:{add(){}}}},
    container:{querySelector(key){
      if(!els.has(key)) els.set(key,{classList:{toggle(){}},focus(){focused.push(key);}});
      return els.get(key);
    }},
    resetAllInputs(){},updateRetreatControl(){},leaveBattleToCamp(confirmed){app.didAbandon=confirmed;},
  });
  return {w,app,els,focused};
}
test('pause explains the gate, starts exactly ten active seconds once, and resumes without resetting',()=>{
 const {w,app,els}=model();
 app.renderPauseMenu();
 assert.equal(els.get('#ob-pause-retreat').disabled,true);
 assert.match(els.get('#ob-pause-retreat-help').textContent,/35%/);
 assert.equal(app.onPauseRetreatClick(),false);
 assert.equal(w.state,'paused');
 w.player.hp=35;
 app.renderPauseMenu();
 assert.equal(els.get('#ob-pause-retreat').disabled,false);
 assert.match(els.get('#ob-pause-retreat-help').textContent,/クリア報酬はありません/);
 assert.equal(app.onPauseRetreatClick(),true);
 assert.equal(w.state,'playing');
 assert.equal(w.retreatTimer,10);
 assert.equal(app.onPauseRetreatClick(),false);
 w.retreatTimer=7.5; w.state='paused';
 app.renderPauseMenu();
 assert.equal(els.get('#ob-pause-retreat').textContent,'撤退を続ける');
 assert.equal(app.onPauseRetreatClick(),true);
 assert.equal(w.retreatTimer,7.5);
});
test('abandon requires a second decision, first focus is cancel, and pending result blocks exit',()=>{
 const {w,app,focused}=model();
 assert.equal(app.confirmAbandon(),false);
 app.showAbandonConfirm('camp');
 assert.equal(focused.at(-1),'#ob-pause-abandon-cancel');
 assert.equal(app.didAbandon,undefined);
 app.cancelAbandonConfirm();
 assert.equal(focused.at(-1),'#ob-pause-camp');
 assert.equal(w.state,'paused');
 app.showAbandonConfirm('camp');
 app.pendingBattleResult={};
 assert.equal(app.confirmAbandon(),false);
 app.pendingBattleResult=null;
 assert.equal(app.confirmAbandon(),true);
 assert.equal(app.didAbandon,true);
});
