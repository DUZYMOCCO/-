import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSalvagePanel} from './salvage-panel.js';

// 最小のDOM代替。実ブラウザは開かず、キー伝播はテスト側で順に呼ぶ。
function makeEnv(){
  const docListeners=new Map();
  const doc={
    activeElement:null,body:null,documentElement:null,
    addEventListener(type,fn,capture=false){const key=type+(capture?'#c':'');if(!docListeners.has(key))docListeners.set(key,new Set());docListeners.get(key).add(fn);},
    removeEventListener(type,fn,capture=false){docListeners.get(type+(capture?'#c':''))?.delete(fn);},
    listenerCount(type,capture=false){return docListeners.get(type+(capture?'#c':''))?.size??0;},
    fire(type,event,capture=false){for(const fn of [...(docListeners.get(type+(capture?'#c':''))??[])])fn(event);}
  };
  const el=(tag,parent)=>{
    const e={
      tag,parent,children:[],hidden:false,disabled:false,isConnected:true,focusCalls:[],
      _listeners:new Map(),
      addEventListener(type,fn){const key=type;if(!this._listeners.has(key))this._listeners.set(key,new Set());this._listeners.get(key).add(fn);},
      removeEventListener(type,fn){this._listeners.get(type)?.delete(fn);},
      listenerCount(type){return this._listeners.get(type)?.size??0;},
      contains(node){for(let p=node;p;p=p.parent)if(p===this)return true;return false;},
      focus(opts){this.focusCalls.push(opts);doc.activeElement=this;},
      querySelectorAll(sel){
        const out=[];
        const walk=n=>{for(const c of n.children){if(sel==='button'&&c.tag==='button')out.push(c);walk(c);}};
        walk(this);return out;
      },
      fire(type,event){event.target??=this;for(const fn of [...(this._listeners.get(type)??[])])fn(event);}
    };
    if(parent)parent.children.push(e);
    return e;
  };
  const body=el('body',null);
  const opener=el('button',body);
  const fallback=el('canvas',body);
  const panel=el('aside',body);panel.hidden=true;
  const dialog=el('div',panel);dialog.tabIndex=-1;
  const closeButton=el('button',dialog);
  const claimButton=el('button',dialog);
  doc.body=body;doc.activeElement=body;
  const winListeners=new Map();
  const win={
    addEventListener(type,fn,capture=false){const key=type+(capture?'#c':'');if(!winListeners.has(key))winListeners.set(key,new Set());winListeners.get(key).add(fn);},
    removeEventListener(type,fn,capture=false){winListeners.get(type+(capture?'#c':''))?.delete(fn);},
    listenerCount(type,capture=false){return winListeners.get(type+(capture?'#c':''))?.size??0;},
    fire(type,event,capture=false){for(const fn of [...(winListeners.get(type+(capture?'#c':''))??[])])fn(event);}
  };
  const events=[];
  const panelCtl=createSalvagePanel({doc,win,panel,dialog,closeButton,fallbackFocus:fallback,
    onDismiss(){events.push('dismiss');}});
  return {doc,body,opener,fallback,panel,dialog,closeButton,claimButton,win,panelCtl,events};
}
function keyEvent(key,{target,repeat=false,shiftKey=false,code=key}={}){
  const calls={preventDefault:0,stopPropagation:0,stopImmediatePropagation:0};
  return {key,code,repeat,shiftKey,target,
    calls,
    preventDefault(){calls.preventDefault++;},
    stopPropagation(){calls.stopPropagation++;},
    stopImmediatePropagation(){calls.stopImmediatePropagation++;}};
}

test('開くと閉じるボタンを含むパネルが見え、ダイアログへフォーカスが移る',()=>{
  const env=makeEnv();
  env.doc.activeElement=env.opener;
  env.panelCtl.show();
  assert.equal(env.panel.hidden,false);
  assert.equal(env.panelCtl.isOpen(),true);
  assert.equal(env.doc.activeElement,env.dialog);
  assert.equal(env.panel.querySelectorAll('button').length,2);
  // 何度再描画しても開いたままならフォーカス取得元を上書きしない。
  env.doc.activeElement=env.dialog;
  env.panelCtl.show();
  assert.equal(env.panel.hidden,false);
});

test('回収票ボタンが無効でも、見える閉じるボタンで閉じて呼び出し位置へ戻る',()=>{
  const env=makeEnv();
  env.doc.activeElement=env.opener;
  env.panelCtl.show();
  env.claimButton.disabled=true;
  env.closeButton.fire('click',keyEvent('Enter',{target:env.closeButton}));
  assert.equal(env.panel.hidden,true);
  assert.equal(env.panelCtl.isOpen(),false);
  assert.equal(env.doc.activeElement,env.opener);
  assert.deepEqual(env.events,['dismiss']);
  assert.equal(env.closeButton.listenerCount('click'),1);
});

test('Escで閉じて背面へ渡さず、呼び出し位置へフォーカスを戻す',()=>{
  const env=makeEnv();
  env.doc.activeElement=env.opener;
  env.panelCtl.show();
  // フォーカスが外れた背面（body）からのEscでも閉じ、既定動作も止める。
  const esc=keyEvent('Escape',{target:env.body});
  env.win.fire('keydown',esc,true);
  assert.equal(esc.calls.preventDefault,1);
  assert.equal(esc.calls.stopPropagation,1);
  assert.equal(esc.calls.stopImmediatePropagation,1);
  assert.equal(env.panel.hidden,true);
  assert.equal(env.panelCtl.isOpen(),false);
  assert.equal(env.doc.activeElement,env.opener);
  // 閉じた後は背面のキーを止めない。
  const after=keyEvent('KeyF',{target:env.body});
  env.win.fire('keydown',after,true);
  assert.deepEqual(after.calls,{preventDefault:0,stopPropagation:0,stopImmediatePropagation:0});
});

test('Escの長押し繰り返しでは一度だけ閉じる',()=>{
  const env=makeEnv();
  env.panelCtl.show();
  const first=keyEvent('Escape',{target:env.body});
  env.win.fire('keydown',first,true);
  assert.equal(env.panelCtl.isOpen(),false);
  assert.equal(env.events.length,1);
  // 二回目は既に閉じているので何もしない。
  const second=keyEvent('Escape',{target:env.body});
  env.win.fire('keydown',second,true);
  assert.equal(second.calls.preventDefault,0);
  assert.equal(env.events.length,1);
  // repeat のEscは閉じず、既定動作だけ止める。
  env.panelCtl.show();
  const repeat=keyEvent('Escape',{target:env.body,repeat:true});
  env.win.fire('keydown',repeat,true);
  assert.equal(env.panelCtl.isOpen(),true);
  assert.equal(repeat.calls.preventDefault,1);
});

test('直前のフォーカスが無いときは走行画面（呼び出し位置）へ戻る',()=>{
  const env=makeEnv();
  env.doc.activeElement=env.body;
  env.panelCtl.show();
  assert.equal(env.doc.activeElement,env.dialog);
  env.panelCtl.close();
  assert.equal(env.doc.activeElement,env.fallback);
  // 非ユーザー操作の非表示は待避通知を出さない。
  assert.deepEqual(env.events,[]);
});

test('開いている間は背面の誤キー入力を止め、パネル内のキーだけ通す',()=>{
  const env=makeEnv();
  env.panelCtl.show();
  const back=keyEvent('KeyF',{target:env.body});
  env.win.fire('keydown',back,true);
  assert.equal(back.calls.preventDefault,1);
  assert.equal(back.calls.stopImmediatePropagation,1);
  assert.equal(env.panelCtl.isOpen(),true);
  // パネル内のキーは window capture で止めず、パネル側で背面へ伝播させない。
  const inside=keyEvent('Tab',{target:env.closeButton});
  env.win.fire('keydown',inside,true);
  assert.equal(inside.calls.stopPropagation,0);
  env.panel.fire('keydown',inside);
  assert.equal(inside.calls.stopPropagation,1);
  // 閉じると背面キーを止めるリスナーは残らない。
  env.panelCtl.close();
  assert.equal(env.win.listenerCount('keydown',true),0);
  assert.equal(env.panel.listenerCount('keydown'),0);
});

test('Tabは有効なボタン（閉じる・回収票）の間だけを循環し、無効ボタンを飛ばす',()=>{
  const env=makeEnv();
  env.panelCtl.show();
  // ダイアログ自身からTab → 先頭の閉じるボタン。
  const first=keyEvent('Tab',{target:env.dialog});
  env.panel.fire('keydown',first);
  assert.equal(first.calls.preventDefault,1);
  assert.equal(env.doc.activeElement,env.closeButton);
  // 末尾からTab → 先頭へ戻る。
  env.doc.activeElement=env.claimButton;
  const wrap=keyEvent('Tab',{target:env.claimButton});
  env.panel.fire('keydown',wrap);
  assert.equal(env.doc.activeElement,env.closeButton);
  // Shift+Tabで先頭から末尾へ。
  const back=keyEvent('Tab',{target:env.closeButton,shiftKey:true});
  env.panel.fire('keydown',back);
  assert.equal(env.doc.activeElement,env.claimButton);
  // 回収票ボタンが無効なら、閉じるボタンだけが残る。
  env.claimButton.disabled=true;
  env.doc.activeElement=env.closeButton;
  const only=keyEvent('Tab',{target:env.closeButton});
  env.panel.fire('keydown',only);
  assert.equal(only.calls.preventDefault,1);
  assert.equal(env.doc.activeElement,env.closeButton);
});

test('別UIへ操作が移ったらパネルだけ閉じ、そのフォーカスを奪わない',()=>{
  const env=makeEnv();
  env.doc.activeElement=env.opener;
  env.panelCtl.show();
  const outside=env.fallback;
  env.doc.activeElement=outside; // 例：地図ボタンへフォーカスが移った
  const focusin=keyEvent('focusin',{target:outside});
  env.doc.fire('focusin',focusin,true);
  assert.equal(env.panel.hidden,true);
  assert.equal(env.panelCtl.isOpen(),false);
  assert.equal(env.doc.activeElement,outside);
  assert.deepEqual(env.events,['dismiss']);
  // パネル内への pointerdown では閉じない。
  env.panelCtl.show();
  const inside=keyEvent('pointerdown',{target:env.closeButton});
  env.doc.fire('pointerdown',inside,true);
  assert.equal(env.panelCtl.isOpen(),true);
  // 外への pointerdown で待避し、背面のキー遮断リスナーも外れる。
  env.doc.fire('pointerdown',keyEvent('pointerdown',{target:env.body}),true);
  assert.equal(env.panelCtl.isOpen(),false);
  assert.equal(env.win.listenerCount('keydown',true),0);
  assert.equal(env.doc.listenerCount('pointerdown',true),0);
  assert.equal(env.doc.listenerCount('focusin',true),0);
});

test('別の場所へフォーカスが移った後に閉じても、そのフォーカスを奪わない',()=>{
  const env=makeEnv();
  env.doc.activeElement=env.opener;
  env.panelCtl.show();
  env.doc.activeElement=env.body; // 例：別ダイアログが開いた
  env.panelCtl.close();
  assert.equal(env.panel.hidden,true);
  assert.equal(env.doc.activeElement,env.body);
});

test('非表示のままのEsc・閉じるクリック・repeatでは何も起きず、保存にも触れない',()=>{
  const env=makeEnv();
  env.doc.activeElement=env.opener;
  env.closeButton.fire('click',keyEvent('Enter',{target:env.closeButton}));
  assert.equal(env.panel.hidden,true);
  assert.equal(env.panelCtl.isOpen(),false);
  assert.deepEqual(env.events,[]);
  assert.equal(env.doc.activeElement,env.opener);
  // 制御モジュールは保存領域を引数に取らず、進行・報酬の関数も持たない。
  const source=readFileSync(new URL('./salvage-panel.js',import.meta.url),'utf8');
  assert.ok(!/localStorage|storage|saveProfile|writeWreckClaim|openClaim/.test(source));
});

test('回収票パネル本体に閉じる操作・Esc・フォーカス復帰・背面入力遮断が配線されている',()=>{
  const src=readFileSync(new URL('./adventure.js',import.meta.url),'utf8');
  assert.ok(src.includes('data-outlaw-close'));
  assert.ok(src.includes('>閉じる</button>'));
  assert.ok(src.includes('aria-modal="true"'));
  assert.ok(src.includes('createSalvagePanel({doc:document,win:window,panel:salvageUI,dialog:salvageDialog,'));
  assert.ok(src.includes('salvagePanel.show();'));
  assert.ok(src.includes('salvagePanel.close();'));
  assert.ok(src.includes('!salvagePanel.isOpen()&&keyMap[e.code]'));
  assert.ok(src.includes('salvagePanel.dispose();'));
  // 回収票は工房の既存経路だけを使い、閉じる操作で書き込みを増やさない。
  assert.ok(src.includes("wreckButton.addEventListener('click',()=>{if(!bench&&!host.paused)writeWreckClaim();});"));
  // 他の工房ダイアログのEsc処理には触れていない。
  assert.ok(src.includes('const opened=openClaim(storage,'));
});
