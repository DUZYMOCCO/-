import { HERO_CLASSES, heroClassDef, heroClassOf, peerClassOf } from './gear.js?v=6';
import { peerSoldierSpecialty, normalizeSoldierWeapon } from './rules.js?v=83';
import { BRANCHES, FRAMES, ROBES, earnedVisualBranch, fieldLook, dressPreview } from './branch-pose.js?v=67';
import { loadBranchArt, artReady, drawBranch } from './branch-art.js?v=67';

// The room owns a draft for each actor. Only confirmation copies these into
// the current camp; neither the save nor an in-progress replay is a dressing dummy.
export function openBranchRoom(parent,save,choices) {
  const hero=heroClassDef(heroClassOf(save));
  const actors=[{id:'player',name:'主人公',heroClass:hero.id,weapon:hero.weapon,
    soldierWeapon:normalizeSoldierWeapon(save.soldierWeapon),equipment:save.equipment,specialization:save.specialization},
    ...(save.roster||[]).map(peer=>({...peer,isPeer:true,soldierWeapon:peerSoldierSpecialty(peer)}))];
  const draft=new Map(choices);
  const previews=new Map();
  const dialog=document.createElement('dialog');
  dialog.setAttribute('aria-label','戦装束');
  dialog.className='ob-branch-room';
  dialog.innerHTML=`<form method="dialog">
    <header><strong>戦装束</strong><button value="cancel" aria-label="閉じる">×</button></header>
    <div class="ob-costume">
      <section><canvas width="640" height="500" aria-label="戦場の姿"></canvas>
        <div><button type="button" name="mirror">反転</button><button type="button" name="bare" aria-pressed="false">装備を外して見る</button></div>
      </section>
      <section class="ob-fitting">
        <label>人物<select name="person"></select></label>
        <label>見本<select name="branch"></select></label>
        <p class="ob-branch-room-status" data-branch-status role="status" style="margin:0;font-size:12px;color:#f2d3a3"></p>
        <label>装束<select name="robe"></select></label>
        <label>体格<select name="frame"></select></label>
        <label>顔<select name="face"></select></label>
        <label>髪<select name="hair"></select></label>
        <label>眼鏡<input name="glasses" type="checkbox"></label>
      </section>
    </div>
    <footer><span>身だしなみはタイトルに戻るまで有効。分岐の試着は保存しません</span><button value="apply">身だしなみを決める</button></footer>
  </form>`;
  parent.append(dialog);
  const form=dialog.querySelector('form'), inputs=form.elements;
  const options=(key,entries)=>inputs[key].replaceChildren(...entries.map(([id,label])=>new Option(label,id)));
  options('person',actors.map((u,i)=>[i,u.name+' ・ '+HERO_CLASSES[u.heroClass||peerClassOf(u)].label]));
  options('robe',Object.entries(ROBES));
  options('frame',FRAMES.map((f,i)=>[i,f.name]));
  options('face',['凛','涼','巌','匠','澄','陽','冴','翠'].map((label,i)=>[i,label]));
  const c=dialog.querySelector('canvas').getContext('2d');
  let dir=1,bare=false,unit,raf;
  function read() {
    const u=actors[+inputs.person.value];
    const branch=inputs.branch.value || null, earned=earnedVisualBranch(u);
    const selection={robe:inputs.robe.value,frame:+inputs.frame.value,
      hair:+inputs.hair.value,glasses:inputs.glasses.checked};
    if(!u.isPeer)selection.face=+inputs.face.value;
    draft.set(u.id,selection);
    previews.set(u.id,branch);
    const status=dialog.querySelector('[data-branch-status]');
    status.textContent=branch!==earned
      ? `試着中：${branch?BRANCHES[branch].title:'分岐する前'}。戦場には反映されません`
      : earned?`習得済み：${BRANCHES[earned].title}`:'まだ分岐していません';
    unit={...u,x:0,y:0};
    dressPreview(unit,selection,branch);
  }
  function select() {
    const u=actors[+inputs.person.value], job=u.heroClass||peerClassOf(u);
    const look=fieldLook(u,draft.get(u.id)), earned=earnedVisualBranch(u);
    const prev=previews.has(u.id)?previews.get(u.id):earned;
    options('branch',[['',earned?'分岐前（試着）':'分岐前（現在）'],
      ...Object.entries(BRANCHES).filter(([,b])=>b.job===job)
        .map(([k,v])=>[k,v.title+(k===earned?'（習得済み）':'（試着）')])]);
    inputs.branch.value=prev||'';
    options('hair',[[-1,u.isPeer?'名簿の髪':'素髪'],[0,'高結い'],[1,'垂髪'],[2,'花結い'],[3,'束髪']]);
    inputs.robe.parentElement.hidden=job!=='caster';
    inputs.face.parentElement.hidden=!!u.isPeer;
    for(const key of ['frame','robe','face','hair'])inputs[key].value=look[key];
    inputs.glasses.checked=look.glasses;
    read();
  }
  function draw(now) {
    if(!dialog.open||!dialog.isConnected)return;
    if(artReady()){
      c.clearRect(0,0,640,500);
      c.save();c.translate(dir>0?268:372,428);c.scale(3.6,3.6);
      c.fillStyle='#271a1873';c.beginPath();c.ellipse(0,0,33,3,0,0,Math.PI*2);c.fill();
      unit.facingX=dir;unit.fieldLook.bare=bare;
      drawBranch(c,unit,now/1000,matchMedia('(prefers-reduced-motion: reduce)').matches);
      c.restore();
    }
    raf=requestAnimationFrame(draw);
  }
  inputs.mirror.onclick=()=>{dir*=-1;};
  inputs.bare.onclick=()=>{
    bare=!bare;inputs.bare.setAttribute('aria-pressed',String(bare));
    inputs.bare.textContent=bare?'装備を戻す':'装備を外して見る';
  };
  form.onchange=e=>e.target===inputs.person?select():read();
  dialog.onclose=()=>{
    cancelAnimationFrame(raf);
    if(dialog.returnValue==='apply')for(const [id,look] of draft)choices.set(id,look);
    dialog.remove();
  };
  select();dialog.showModal();
  loadBranchArt().then(()=>draw(0)).catch(()=>{
    if(dialog.open)dialog.querySelector('footer span').textContent='装束を読み込めませんでした';
  });
}
