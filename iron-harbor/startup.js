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
  const [{startField},{installAdventure},{installUndergroundGallery}]=await Promise.all([
    import('./03_field/field.js'),import('./integration/adventure.js'),import('./03_field/underground-gallery.js')
  ]);
  const basinLink=new URLSearchParams(location.search).get('basin-link')==='1'
    ?(await import('./03_field/open-basin-link.js')).installOpenBasinLink:null;
  const dryRuin=new URLSearchParams(location.search).get('ruin-find')==='1'
    ?(await import('./03_field/dry-ruin-art.js')).installDryRuinPreview:null;
  const {installIntroRide}=await import('./03_field/ponco-intro.js');
  const host=startField({standIns:false,plugins:[...(dryRuin?[dryRuin]:[]),installAdventure,installUndergroundGallery,...(basinLink?[basinLink]:[])]});
  const {installDistricts}=await import('./integration/districts.js');
  host.install(installDistricts);
  const active=host.adventure;
  if(active)host.install(h=>installIntroRide(h,active.getProfile()));
  host.ready.then(({missing})=>{
    if(missing.length)host.toast('背景の一部を読み込めませんでした。再読込で戻ります。',5500);
  });
} catch(error) {
  console.error('メタルタンク：起動できませんでした',error);
  problem(/webgl|context/i.test(String(error))?
    '描画の準備ができません。ほかのタブを閉じてから、もう一度お試しください。':
    '必要なデータを読み込めません。通信を確認して、もう一度お試しください。');
}
