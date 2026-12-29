// No splash or boot menu. A failed load must never leave the player stuck.
const cover=document.querySelector('#field-loading');
function problem(message) {
  const card=document.createElement('div');
  const note=document.createElement('p');note.textContent=message;
  const button=document.createElement('button');button.className='press';button.textContent='もう一度開く';
  button.addEventListener('click',()=>location.reload());
  card.append(note,button);cover.replaceChildren(card);cover.hidden=false;
}
try {
  // この統合候補だけのまとめて有効化。?muse=1 の完全一致で三入口と塩湖の広域反射を開く。
  // 個別フラグ（三入口と塩湖の広域・水平線の各 opt-in）と
  // 既定無効はそのまま。保存・設定・既存の入口座標は変えない。
  const musePreflight=new URLSearchParams(location.search).get('muse')==='1';
  const [{startField},{installAdventure},{installUndergroundGallery}]=await Promise.all([
    import('./03_field/field.js'),import('./integration/adventure.js'),import('./03_field/underground-gallery.js')
  ]);
  const basinLink=new URLSearchParams(location.search).get('basin-link')==='1'
    ?(await import('./03_field/open-basin-link.js')).installOpenBasinLink:null;
  const dryRuin=new URLSearchParams(location.search).get('ruin-find')==='1'
    ?(await import('./03_field/dry-ruin-art.js')).installDryRuinPreview:null;
  // The ordinary drive-in connector opens the proven wide basin; the old opt-ins remain comparison paths.
  const params=new URLSearchParams(location.search);
  const saltLegacy=params.get('salt-branch')==='1'||musePreflight;
  const saltBranchModule=await import('./docs/salt-shio-approach/field-bridge.js');
  const saltBranch=saltBranchModule.createSaltEntrancePlugin({enabled:true,doc:document,
    ...(!saltLegacy?{driveThrough:true,wide:true,horizon:true}:musePreflight?{wide:true,horizon:true}:{})});
  if(saltBranch){
    const saltBranchStyle=document.createElement('link');
    saltBranchStyle.rel='stylesheet';
    saltBranchStyle.href='./docs/salt-shio-approach/field-optin.css';
    document.head.append(saltBranchStyle);
  }
  const {installRubbleRoadEntry}=await import('./03_field/rubble-road-entry.js');
  const rubbleRoad=params.get('rubble-road')==='1'||musePreflight
    ?installRubbleRoadEntry:(h=>installRubbleRoadEntry(h,{driveThrough:true}));
  // 葉の海ルート候補も既定無効。狭いローカル統合として ?leaf-route=1 の時だけ読み込む。
  const leafRouteOptIn=new URLSearchParams(location.search).get('leaf-route')==='1'||musePreflight;
  const {installIntroRide}=await import('./03_field/ponco-intro.js');
  const host=startField({standIns:false,plugins:[...(dryRuin?[dryRuin]:[]),installAdventure,installUndergroundGallery,...(basinLink?[basinLink]:[]),...(saltBranch?[saltBranch]:[]),...(rubbleRoad?[rubbleRoad]:[])]});
  const {installDistricts}=await import('./integration/districts.js');
  host.install(installDistricts);
  const active=host.adventure;
  if(active){
    host.install(h=>installIntroRide(h,active.getProfile()));
    const {installFirstDriveCue}=await import('./03_field/first-drive-cue.js');
    host.install(h=>installFirstDriveCue(h,active.getProfile()));
  }
  {
    const {installLeafRoute}=await import('./docs/leaf-route-20261227/leaf-route-plugin.js');
    const style=document.createElement('link');
    style.rel='stylesheet';style.href=new URL('./docs/leaf-route-20261227/leaf-route-ui.css',import.meta.url).href;
    style.setAttribute('data-leaf-route-style','');
    document.head.append(style);
    const leafRoute=host.install(leafRouteOptIn
      ? (musePreflight?(h=>installLeafRoute(h,{drive:true})):installLeafRoute)
      : (h=>installLeafRoute(h,{drive:true,wilderness:true})));
    globalThis.__leafRouteCandidate=leafRoute;
  }
  host.ready.then(({missing})=>{
    if(missing.length)host.toast('背景の一部を読み込めませんでした。再読込で戻ります。',5500);
  });
} catch(error) {
  console.error('メタルタンク：起動できませんでした',error);
  problem(/webgl|context/i.test(String(error))?
    '描画の準備ができません。ほかのタブを閉じてから、もう一度お試しください。':
    '必要なデータを読み込めません。通信を確認して、もう一度お試しください。');
}
