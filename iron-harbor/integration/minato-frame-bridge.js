// 同一オリジンのミナト試遊 iframe と本編地図ダイアログの間だけをつなぐ細い橋。
// 親は window の message を一切受けず、開いた1つの iframe の contentWindow へ
// 引き渡した MessageChannel の port だけで受け取る。別画面・別インスタンス・
// 閉じた文脈からの入力はここで届かない/拒否する。正規台帳の入口は呼び出し側が持つ。
import {normaliseMinatoEvidence} from './minato-ledger.js';

export const MINATO_BRIDGE_OPEN='iron-harbor:minato-bridge:open:v1';
export const MINATO_BRIDGE_EVIDENCE='iron-harbor:minato-bridge:evidence:v1';
export const MINATO_BRIDGE_RESULT='iron-harbor:minato-bridge:result:v1';

const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exactKeys=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k));

// URL が同じオリジンに属するか。opaque な 'null' オリジンは許可しない。
export function isSameOrigin(url,origin){
  if(typeof origin!=='string'||!origin||origin==='null')return false;
  try{return new URL(url,origin).origin===origin;}catch{return false;}
}
// 子→親の証拠メッセージは「種類」と「検証ずみ証拠」の2キーだけを認める。
export function minatoEvidenceMessage(raw){
  if(!exactKeys(raw,['type','evidence'])||raw.type!==MINATO_BRIDGE_EVIDENCE)return null;
  return normaliseMinatoEvidence(raw.evidence);
}
export function minatoOpenMessage(raw){
  return exactKeys(raw,['type'])&&raw.type===MINATO_BRIDGE_OPEN;
}
export function minatoResultMessage(raw){
  if(!object(raw)||raw.type!==MINATO_BRIDGE_RESULT||typeof raw.ok!=='boolean')return null;
  if(Object.keys(raw).some(k=>!['type','ok','accepted','duplicate','paid'].includes(k)))return null;
  return Object.freeze({
    ok:raw.ok, accepted:raw.accepted===true, duplicate:raw.duplicate===true, paid:raw.paid===true,
  });
}

// 親側：1回の iframe 読み込みにつき1本だけ MessageChannel を作り、port2 を
// 「その iframe の contentWindow」へ、targetOrigin=同一オリジン でだけ渡す。
// isActive() はダイアログが開いていて対象 frame がまだ現在の1台であることを確認する。
export function createMinatoParentBridge({targetWindow,origin,isActive,onEvidence,Channel=globalThis.MessageChannel}={}){
  if(!targetWindow||typeof targetWindow.postMessage!=='function')return null;
  if(typeof origin!=='string'||!origin||origin==='null')return null;
  if(typeof isActive!=='function'||typeof onEvidence!=='function')return null;
  if(typeof Channel!=='function')return null;
  let channel;
  try{channel=new Channel();}catch{return null;}
  const port=channel.port1;
  let closed=false;
  port.onmessage=event=>{
    if(closed||!isActive())return;
    const evidence=minatoEvidenceMessage(event?.data);
    if(!evidence)return;
    let reply={ok:false,accepted:false,duplicate:false,paid:false};
    try{
      const result=onEvidence(evidence)??{};
      reply={ok:result.ok===true,accepted:result.accepted===true,duplicate:result.duplicate===true,paid:result.paid===true};
    }catch{}
    if(closed)return;
    try{port.postMessage({type:MINATO_BRIDGE_RESULT,...reply});}catch{}
  };
  const close=()=>{
    if(closed)return;closed=true;
    try{port.onmessage=null;}catch{}
    try{port.close?.();}catch{}
    try{channel.port2?.close?.();}catch{}
  };
  try{
    // 実際に作成した iframe の WindowProxy にだけ渡す。window 全体には流さない。
    targetWindow.postMessage({type:MINATO_BRIDGE_OPEN},origin,[channel.port2]);
  }catch{close();return null;}
  return {close};
}

// 子側：iframe の中でだけ使う。window.parent からの同一オリジンの OPEN を1回だけ
// 受け、引き渡された port だけで本編へ証拠を送る。親以外や別オリジンからの
// message は port を開けない。単独で開いた時は null を返し何もしない。
export function createMinatoChildBridge({win,origin,onResult,onOpen}={}){
  if(!win||typeof win.addEventListener!=='function'||win.parent===win)return null;
  if(typeof origin!=='string'||!origin||origin==='null')return null;
  const parentWindow=win.parent;
  if(!parentWindow)return null;
  let port=null,closed=false;
  function onMessage(event){
    if(closed||port)return;
    if(!event||event.source!==parentWindow||event.origin!==origin)return;
    if(!minatoOpenMessage(event.data))return;
    if(!Array.isArray(event.ports)||event.ports.length!==1||!event.ports[0])return;
    const acceptedPort=event.ports[0];
    if(typeof acceptedPort.postMessage!=='function')return;
    port=acceptedPort;
    port.onmessage=pe=>{
      if(closed)return;
      const result=minatoResultMessage(pe?.data);
      if(result)onResult?.(result);
    };
    try{port.start?.();}catch{}
    onOpen?.();
  }
  win.addEventListener('message',onMessage);
  return {
    get connected(){return !closed&&!!port;},
    send(rawEvidence){
      if(closed||!port)return false;
      const evidence=normaliseMinatoEvidence(rawEvidence);
      if(!evidence)return false;
      try{port.postMessage({type:MINATO_BRIDGE_EVIDENCE,evidence});return true;}catch{return false;}
    },
    close(){
      if(closed)return;closed=true;
      try{win.removeEventListener?.('message',onMessage);}catch{}
      try{port&&(port.onmessage=null);}catch{}
      try{port?.close?.();}catch{}
      port=null;
    },
  };
}
