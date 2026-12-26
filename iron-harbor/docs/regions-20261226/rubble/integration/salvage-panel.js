// 回収票パネル（遺棄車体の回収）の開閉だけを扱う小さなダイアログ制御。
// 進行・報酬・保存には触れない。閉じる操作は表示・フォーカス・待避状態だけを変える。
export function createSalvagePanel({doc,win,panel,dialog,closeButton,fallbackFocus=null,onDismiss=null}){
  let open=false,savedFocus=null;
  const focusTarget=dialog??panel;
  const inside=target=>target===panel||target===dialog||!!panel.contains?.(target);
  const hasFocus=()=>inside(doc.activeElement);
  function captureReturnFocus(){
    const active=doc.activeElement;
    if(active&&active!==doc.body&&active!==doc.documentElement&&!inside(active)&&typeof active.focus==='function')
      return active;
    return fallbackFocus;
  }
  function restoreFocus(){
    const target=savedFocus;savedFocus=null;
    if(target&&target.isConnected!==false&&typeof target.focus==='function')
      target.focus({preventScroll:true});
  }
  function attach(){
    win?.addEventListener?.('keydown',onKeyDown,true);
    panel.addEventListener?.('keydown',onPanelKeyDown);
    doc.addEventListener?.('focusin',onFocusIn,true);
    doc.addEventListener?.('pointerdown',onPointerDown,true);
  }
  function detach(){
    win?.removeEventListener?.('keydown',onKeyDown,true);
    panel.removeEventListener?.('keydown',onPanelKeyDown);
    doc.removeEventListener?.('focusin',onFocusIn,true);
    doc.removeEventListener?.('pointerdown',onPointerDown,true);
  }
  // 別のUI（地図など）へ操作が移ったら、そのUIのキー入力を妨げずに面板だけを閉じる。
  function onFocusIn(e){if(open&&!inside(e.target))dismiss();}
  function onPointerDown(e){if(open&&!inside(e.target))dismiss();}
  function onKeyDown(e){
    if(!open)return;
    if(e.key==='Escape'||e.code==='Escape'){
      e.preventDefault?.();e.stopPropagation?.();e.stopImmediatePropagation?.();
      if(!e.repeat)dismiss();
      return;
    }
    // フォーカスが外れていても、モーダル背面へキー入力と既定動作を渡さない。
    if(!inside(e.target)){
      e.preventDefault?.();e.stopPropagation?.();e.stopImmediatePropagation?.();
    }
  }
  function onPanelKeyDown(e){
    if(!open)return;
    e.stopPropagation?.();
    if(e.key==='Escape'||e.code==='Escape'){e.preventDefault?.();return;}
    if(e.key==='Enter'&&e.repeat){e.preventDefault?.();return;}
    if(e.key!=='Tab')return;
    const controls=[...panel.querySelectorAll('button')].filter(b=>!b.disabled);
    if(!controls.length){e.preventDefault?.();return;}
    const i=controls.indexOf(doc.activeElement);
    if(i===-1||(e.shiftKey?i===0:i===controls.length-1)){
      e.preventDefault?.();
      controls[e.shiftKey?controls.length-1:0]?.focus?.({preventScroll:true});
    }
  }
  function onCloseClick(){
    if(open)dismiss();
  }
  closeButton?.addEventListener?.('click',onCloseClick);
  function show(){
    if(open){panel.hidden=false;return;}
    open=true;
    panel.hidden=false;
    savedFocus=captureReturnFocus();
    attach();
    focusTarget.focus?.({preventScroll:true});
  }
  function close(){
    if(!open){panel.hidden=true;return;}
    const keepFocus=hasFocus();
    open=false;
    panel.hidden=true;
    detach();
    if(keepFocus)restoreFocus();else savedFocus=null;
  }
  // 閉じるボタン・Esc は利用者の明示的な待避。呼び出し元の再表示判定だけを任せる。
  function dismiss(){
    close();
    onDismiss?.();
  }
  panel.hidden=true;
  return {
    show,close,dismiss,
    isOpen:()=>open,
    dispose(){
      if(open)close();
      closeButton?.removeEventListener?.('click',onCloseClick);
    }
  };
}
