import original from '../../zombie-tps/js/index.js?v=46';
import {Game} from '../../zombie-tps/js/game.js?v=46';
import {Input} from '../../zombie-tps/js/input.js?v=46';
import {normalizeSave} from '../../zombie-tps/js/rules.js?v=46';
import {Sfx} from '../../zombie-tps/js/sfx.js?v=46';
import {BgmPlayer} from '../../zombie-tps/js/bgm.js?v=46';
import * as THREE from '../../zombie-tps/vendor/three.module.min.js';
import {loadCss} from '../../common/js/load-css.js';
import {storage} from '../../common/js/storage.js';
import {attachScenery} from './scenery.mjs';
import {createField,stepField,act,distance} from './field.mjs?v=3';
import {connectCombat} from './combat.mjs?v=3';
import {baseCost} from './base.mjs';

// A pending browser autoplay request may reject when the player returns to the hub.
class FieldSfx extends Sfx {
 unlock(){
  if(!this.ctx)return super.unlock();
  if(this.ctx.state==='suspended'&&!this.pendingResume){
   this.pendingResume=this.ctx.resume().catch(()=>{}).finally(()=>{this.pendingResume=null;});
  }
  this.bgm?.tick();
 }
}
const title='ゾンビストライク：境界街';
const btn=(id,text,disabled=false)=>`<button data-field="${id}" ${disabled?'disabled':''}>${text}</button>`;
const settings=()=>({...normalizeSave(null),map:'city',autoFire:true});
const fmtTime=s=>{const t=Math.max(0,Math.floor(s||0));return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;};
function markers(game,sites){
 const group=new THREE.Group(),wall=new THREE.Group(),clinic=new THREE.Group();group.add(wall,clinic);
 function mesh(parent,geometry,color,x,y,z){const m=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color}));m.position.set(x,y,z);parent.add(m);return m;}
 for(const [i,s] of sites.entries()){
  const color=i?0xffb72c:0x26e9eb;
  const ring=mesh(group,new THREE.TorusGeometry(i?1.25:3,.095,5,28),color,s.x,.18,s.z);ring.rotation.x=Math.PI/2;
  mesh(group,new THREE.CylinderGeometry(.06,.12,i?3.3:5.4,5),color,s.x,i?1.65:2.7,s.z);
  mesh(group,new THREE.OctahedronGeometry(i?.5:.85),color,s.x,i?3.5:5.8,s.z);
 }
 const h=sites[0];for(const side of [-1,1])mesh(wall,new THREE.BoxGeometry(.3,.85,2.3),0x577781,h.x+side*2.8,.45,h.z);
 mesh(clinic,new THREE.BoxGeometry(1.3,.8,.8),0xe3f4e9,h.x+2,.4,h.z+2);mesh(clinic,new THREE.BoxGeometry(.25,.08,.68),0xdb4b55,h.x+2,.84,h.z+2);mesh(clinic,new THREE.BoxGeometry(.68,.08,.25),0xdb4b55,h.x+2,.85,h.z+2);
 game.scene.add(group);return {sync(base){wall.visible=base.wall>0;clinic.visible=base.infirmary>0;wall.scale.y=1+Math.min(4,base.wall)*.2;},dispose(){group.removeFromParent();group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});}};
}
function createApp(){return Object.assign(Object.create(original),{
 persist(){this.bankDirty=false;},updateTitle(){}, // Session-only: never read/write the original campaign save.
 mount(container,back){
  this.container=container;this.onBackToHub=back;this.save=settings();this.alive=true;this.buildDOM();this.updateMeleeBtn();this.root.classList.add('zr');
  this.el('.zt-title').innerHTML=`<section class="zr-panel zr-title"><small>境界街防衛無線　//　OPEN WORLD</small><h1>${title}</h1><p>ウェーブなしの開かれた街を歩き回り、物資を集めて青い無線塔の拠点を育てよう。敵は街のあちこちに現れる。</p><p>左指で移動、右指で視点（横持ち推奨）。敵に照準を合わせると自動射撃。製作・建設は手帳から。</p><div class="zr-actions">${btn('start','探索を始める')}${btn('hub','工房へ戻る')}</div><div class="zt-title-err" role="alert"></div></section><div class="zt-optpanel hidden"></div>`;
  // Desktop pointer capture is optional (embedded views and navigation can reject it).
  const lock=this.canvas.requestPointerLock?.bind(this.canvas);
  if(lock)this.canvas.requestPointerLock=(...args)=>lock(...args)?.catch(()=>{});
  this.el('.zt-pausescr').innerHTML='<section class="zr-panel zr-book"></section>';
  this.el('.zt-over [data-ui="title"]').outerHTML=btn('hub','工房へ戻る');
  this.el('.zt-retrybtn').outerHTML=btn('retry','再出撃');
  this.root.insertAdjacentHTML('beforeend','<div class="zr-strip" hidden><b></b><span></span><button data-field="book">手帳</button></div>');
  this.strip=this.el('.zr-strip');this.sfx=new FieldSfx(storage.getSoundMuted());this.bgm=new BgmPlayer(this.sfx);this.sfx.initBgm(this.bgm);
  try{
   const hud=this.makeHud();hud.over=()=>this.end();this.game=new Game(this.canvas,hud,this.sfx,this.save);this.input=new Input(this.touch,this.canvas);this.game.clearSuitInput=()=>this.input.clearSuit();this.applySens();this.onResize();
   this.field=createField(this.game.map);this.meanFrame=16.7;this.restore=connectCombat(this.game,()=>this.field,()=>this.meanFrame);
   this.landmarks=markers(this.game,this.field.sites);this.landmarks.sync(this.field.base);
   this.scenery=attachScenery(this.game.scene,THREE,{half:this.game.map.half,map:this.game.map});
  }catch(e){console.error(e);this.el('.zt-title-err').textContent='3D画面を起動できませんでした。WebGL対応ブラウザで開いてください。';this.el('[data-field="start"]').disabled=true;}
  this.bind();
  this.onViewportResize=()=>{this.onResize();clearTimeout(this.oriTimer);this.oriTimer=setTimeout(()=>this.alive&&this.onResize(),180);};
  window.addEventListener('orientationchange',this.onViewportResize);
  window.visualViewport?.addEventListener('resize',this.onViewportResize);
  this.click=e=>{const b=e.target.closest('[data-field]');if(!b||b.disabled)return;this.sfx.unlock();this.command(b.dataset.field);};this.root.addEventListener('click',this.click);
  this.last=performance.now();this.loop=this.loop.bind(this);this.raf=requestAnimationFrame(this.loop);
 },
 command(id){
  if(id==='hub'){this.back();return;}if(id==='start'||id==='retry'){this.restart();return;}
  if(id==='book'){this.pause();return;}if(id==='resume'){this.resume();return;}
  if(this.game.state!=='pause')return;
  if(act(this.field,this.game,id)){
   this.landmarks.sync(this.field.base);this.game.pushHud(true);
   this.field.message=({raid:'救援信号を送信。青い塔の近くで敵を迎撃！',medkit:'手当てした',wall:'バリケードを増設した',infirmary:'救護所を増設した',filter:'フィルターを交換した',plating:'防具を補強した'})[id];
   if(id==='raid'){this.resume();return;}
  }else this.field.message='物資が足りないか、今は使えません。';this.book();
 },
 restart(){
  this.save=settings();this.game.settings=this.save;this.field=createField(this.game.map);this.restore?.reset?.();this.landmarks.sync(this.field.base);this.runBank=0;this.input.reset();this.game.startGame();this.bgm.resume();this.last=performance.now();this.refresh();
 },
 show(which){original.show.call(this,which);if(this.strip)this.strip.hidden=which!=='play';if(which==='pause')this.book();},
 book(){const f=this.field,b=f.base,s=f.stock,home=distance(f.sites[0],this.game.pos)<=4,can=home&&!f.defending;
  const build=(id,label)=>{const c=baseCost(b,id);return btn(id,`${label} Lv.${b[id]} ＋　鉄${c.scrap} 布${c.cloth}`,!can||c.scrap>s.scrap||c.cloth>s.cloth);};
  this.el('.zr-book').innerHTML=`<div class="zr-book-head"><small>境界街 ／ 探索手帳　生存 ${fmtTime(f.time)}</small><h2>${home?'無線拠点':'野外装備'}</h2></div><div class="zr-book-cols"><div class="zr-col"><p class="zr-stat">鉄くず ${s.scrap}　布 ${s.cloth}　薬品 ${s.meds}　感染 ${Math.floor(s.infection)}%</p><div class="zr-grid">${btn('medkit','手当て HP+35 ／ 布1 薬1',!s.cloth||!s.meds||this.game.hp>=this.game.maxHp)}${btn('plating',`防具 Lv.${s.armor} ＋ ／ 鉄2`,s.scrap<2)}${btn('filter',`ろ過 Lv.${s.filters} ＋ ／ 鉄1 布1`,!s.scrap||!s.cloth)}</div></div><div class="zr-col"><h3>拠点耐久 ${Math.ceil(b.hp)} / ${b.maxHp}　防衛 ${f.held} 回</h3><p>${home?'建設・迎撃は任意。救護所は防衛成功時に回復。':'建設するには青い塔の4m以内に戻ろう。'}</p><div class="zr-grid">${build('wall','防壁')}${build('infirmary','救護所')}${btn('raid','救援信号 ／ 襲撃開始',!can)}</div></div></div><div class="zr-book-foot"><p>${f.message}</p><div class="zr-actions">${btn('resume','街に戻る')}${btn('hub','工房へ戻る')}</div></div>`;
 },
 end(){this.game.state='over';this.input.reset();if(document.pointerLockElement===this.canvas)document.exitPointerLock();this.bgm.stop(false);this.show('over');this.el('.zt-over h2').textContent=this.field.reason||'力尽きた';this.el('.zt-res').textContent=`生存 ${fmtTime(this.field.time)} ／ 撃破 ${this.game.kills} ／ 防衛 ${this.field.held} 回`;},
 refresh(){const f=this.field,g=this.game,h=f.sites[0],s=f.stock;
  const active=f.sites.slice(1).filter(p=>!(p.ready>f.time)).sort((a,b)=>distance(g.pos,a)-distance(g.pos,b));const p=active[0];
  this.strip.children[0].textContent=`${fmtTime(f.time)}　拠点${Math.round(distance(h,g.pos))}m・耐久${Math.ceil(f.base.hp)}　感染${Math.floor(s.infection)}%　鉄${s.scrap} 布${s.cloth} 薬${s.meds}`;
  this.strip.children[1].textContent=f.defending?`襲撃中　残り${Math.ceil(f.base.remaining)}秒 ／ 塔の近くで迎撃`:`${p?p.name+' '+Math.round(distance(g.pos,p))+'m':'採取地は補給待ち'} ｜ ${f.message}`;
 },
 loop(now){if(!this.alive)return;this.raf=requestAnimationFrame(this.loop);const elapsed=Math.max(0,now-this.last);this.last=now;const g=this.game;if(!g||!this.input||!this.scenery)return;const dt=Math.min(.05,elapsed/1000);
  if(g.state==='pause'||g.state==='over')return;
  this.meanFrame+=(Math.min(120,elapsed)-this.meanFrame)*.035;g.update(dt,this.input.read());this.tickGear(dt);
  if(g.state==='play'){
   stepField(this.field,g,dt);if(this.field.reason){this.end();return;}g.adaptQuality(elapsed);if(!(this.uiAt>now)){this.refresh();this.uiAt=now+180;}
  }
  this.scenery.update(dt);g.render();
 },
 destroy(){if(!this.alive)return;clearTimeout(this.oriTimer);window.removeEventListener('orientationchange',this.onViewportResize);window.visualViewport?.removeEventListener('resize',this.onViewportResize);this.root.removeEventListener('click',this.click);this.restore?.();this.scenery?.dispose();this.landmarks?.dispose();original.destroy.call(this);this.container.replaceChildren();if(active===this)active=null;}
});}
let active;
export default {prepare(){return Promise.all([original.prepare(),loadCss(new URL('../css/game.css?v=2',import.meta.url).href)]);},init(container,back){active?.destroy();active=createApp();active.mount(container,back);},destroy(){active?.destroy();active=null;}};
