import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {byId,markers} from './world.js';
import {SEA_ROUTE_MARKERS} from './sea-routes.js';
import {ROUTES,surveyMarkerInfo} from './survey.js';
import {makeState,navigate} from './travel.js';
import {mapPoint,mapLabelSide} from './controls.js';
import {
  MAP_HOME_ICON,MAP_PIN_ART,MAP_NO_SELECTION,MAP_PIN_TYPES,mapPinArt,mapSelectionState,
  mapHereTagSide,mapHereBlockedRect,mapRect,rectsOverlap,estimatedPinSize,
  mapLabelOffset,mapFreeOffset,mapAnchorGuide,isMapPinMarker,
} from './map-surface.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
const html=read('../index.html');
const fieldCss=read('./field.css');
const controls=read('./controls.js');
const swText=read('../sw-assets.js');
const sw=JSON.parse(swText.match(/self\.GAME_ASSETS\['iron-harbor'\]=(.*);/s)[1]);
const stripGlyph=label=>label.replace(/^[^\p{L}\p{N}]+/u,'');

// The verified Astra assets are copied byte-for-byte (LF-normalised hash) and
// shipped in the service-worker distribution list. Only the small table of
// known ids uses an image; any other id keeps the existing text label.
test('verified Astra seven landmark SVGs are copied unchanged and listed in the art table',()=>{
  const assets={
    home:['furonokubo','a148b5b5429ef86e6edc902ba0c6895a271138e4e4b096dc5a79aa7e1f7d1c24'],
    salvage:['stockyard','0fd774e7eae5fb606303810a0bd2db79162b46f9018fc86a2cbb78f156d16823'],
    relay:['relay','627aacd0e8a9315b60c2ae52c1562c145a1e408643b4d9fc204b5c25b401639a'],
    timber:['timber','74abdd4aa5c4eedf89aac36e9346217502a21c6ea9abbb76c582c5d09ab7b9c9'],
    tide:['tide','0facb51c35812e80c341427d9075bf56435e2536155b9e7763affc27bd713a5c'],
    steam:['steam','7fc6c19c55e38298b117717f3df9636dd246b09289051467444d0b5d593262e0'],
    tower:['tower','11439679d21d6ae99f53675e631b2d3aea95a0bd6492a804a7cdebe6fcd8653c'],
  };
  const hash=buf=>createHash('sha256').update(buf.toString('utf8').replace(/\r\n/g,'\n'),'utf8').digest('hex');
  for(const [id,[file,expected]] of Object.entries(assets)){
    const svg=readFileSync(new URL(`./assets/${file}.svg`,import.meta.url));
    assert.equal(hash(svg),expected,`${file}.svg is the unchanged Astra asset`);
    assert.match(svg.toString('utf8'),/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="36" height="36" viewBox="0 0 36 36">|^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 36 36" width="36" height="36">/);
  }

  assert.deepEqual(Object.keys(MAP_PIN_ART).sort(),['home','relay','salvage','steam','tide','timber','tower']);
  for(const [id,[file]] of Object.entries(assets))
    assert.equal(MAP_PIN_ART[id].src,`./03_field/assets/${file}.svg`);
  for(const art of Object.values(MAP_PIN_ART)){
    assert.equal(art.size,30);
    assert.equal(art.button,36);
    assert.ok(Object.isFrozen(art));
  }
  assert.ok(Object.isFrozen(MAP_PIN_ART));
  assert.equal(MAP_HOME_ICON.id,'home');
  assert.equal(MAP_HOME_ICON.src,MAP_PIN_ART.home.src);
  assert.equal(MAP_HOME_ICON.size,30);
  assert.equal(MAP_HOME_ICON.button,36);
  for(const id of ['home','salvage','relay','timber','tide','steam','tower'])
    assert.equal(mapPinArt(byId[id]),MAP_PIN_ART[id]);
  assert.equal(mapPinArt('salvage'),MAP_PIN_ART.salvage);
  assert.equal(mapPinArt(byId['wreck-sea']),null,'the sea-route keeps its existing text pin');
  assert.equal(mapPinArt(byId.overlook),null);
  assert.equal(mapPinArt(null),null);

  for(const [file] of Object.values(assets)){
    const rel=`03_field/assets/${file}.svg`;
    assert.equal(sw.files.filter(item=>item===rel).length,1,`${rel} is listed once`);
  }
  assert.deepEqual(sw.files,[...sw.files].sort());
  assert.equal(new Set(sw.files).size,sw.files.length);
});

// Every illustrated pin uses the table; any other pin keeps its text.
// Accessible names stay the short place names, tapping only browses.
test('all seven landmark pins use 30px img buttons from the table and other pins fall back to text',()=>{
  const names={home:'ロカ',salvage:'積み場',relay:'クレーン',timber:'モク',tide:'シオ',steam:'ユゲ',tower:'ミズトウ'};
  for(const [id,short] of Object.entries(names)){
    for(const stamp of [0,1,2])
      assert.equal(stripGlyph(surveyMarkerInfo(byId[id],stamp).label),short,`${id} stamp ${stamp}`);
  }
  assert.equal(byId.home.name,'ロカ');
  assert.equal(byId.salvage.name,'サビバ');
  assert.equal(byId.salvage.type,'salvage');
  assert.equal(surveyMarkerInfo(byId.timber,0).ariaLabel,'モク、林道、未訪問');
  assert.equal(surveyMarkerInfo(byId.tide,1).ariaLabel,'シオ、干潟、訪問済み');
  assert.equal(surveyMarkerInfo(byId.steam,2).ariaLabel,'ユゲ、雪道、納品済み');

  const drawStart=controls.indexOf('function drawMap()');
  const draw=controls.slice(drawStart,controls.indexOf("window.addEventListener('resize'",drawStart));
  assert.ok(draw.includes('const art=mapPinArt(m);'));
  assert.ok(draw.includes('if(art){'));
  assert.ok(draw.includes("button.classList.add('map-pin-art');"));
  assert.ok(draw.includes("button.setAttribute('aria-label',info.label.replace(/^[^\\p{L}\\p{N}]+/u,''));"));
  assert.ok(draw.includes("const icon=document.createElement('img');"));
  assert.ok(draw.includes('icon.src=art.src;'));
  assert.ok(draw.includes('icon.width=art.size;icon.height=art.size;'));
  assert.ok(draw.includes("icon.alt='';icon.setAttribute('aria-hidden','true');"));
  assert.ok(draw.includes('button.textContent=info.label;'),'unknown ids keep the text label');
  assert.ok(draw.includes('if(!art){'),'route pins that already have an illustration do not add a text subtitle');
  assert.ok(draw.indexOf("if(!art){")<draw.indexOf("subtitle.className='route-marker-info';"));
  assert.ok(draw.includes("button.setAttribute('aria-label',info.ariaLabel);"),'route pins keep their readable survey label');
  assert.ok(draw.includes('button.onclick=()=>choose(m.id);'));
  assert.ok(!draw.includes('navigate('),'drawing or tapping an illustration never starts navigation');
  assert.equal((controls.match(/createElement\('img'\)/g)||[]).length,1,'one generic picture path serves the table');
  assert.ok(draw.includes("button.type='button';button.dataset.id=m.id;"));

  assert.match(fieldCss,/#chart svg\{position:absolute;inset:0;width:100%;height:100%\}/);
  assert.match(fieldCss,/#chart button\.map-pin-art\{[^}]*min-width:36px[^}]*padding:3px/);
  assert.match(fieldCss,/#chart \.map-pin-art img\{[^}]*pointer-events:none\}/);
  assert.ok(!fieldCss.includes('#chart svg img'),'the img is not styled by the terrain/svg rule');

  const pin=controls.slice(controls.indexOf('pinButton.onclick='),controls.indexOf('fastButton.onclick='));
  assert.ok(pin.includes('if(!open||!selected||pinButton.disabled)return;'));
  assert.ok(pin.includes('if(!isMapPinMarker(marker)||!navigate(s,selected))return;'));
  assert.doesNotMatch(pin, /toast\(/, 'the route HUD already shows the destination');
  assert.ok(controls.includes("if(open&&k==='Tab')"),'keyboard tab order stays inside the map');
  assert.match(controls,/menu\.querySelectorAll\('button:not\(:disabled\),a\[href\],input:not\(:disabled\),select:not\(:disabled\),\[tabindex\]'\)/);
  assert.ok(controls.includes("k==='Enter'&&e.target?.matches('button:focus-visible')"),'Enter activates the focused pin natively');
});

test('all seven landmarks keep short place name, distance, explicit confirmation and no extra idle copy',()=>{
  assert.deepEqual(MAP_NO_SELECTION,{
    title:'行き先を選ぶ',
    text:'地図の地点をタップすると、距離と説明が出ます。',
    pinLabel:'地点を選ぶ',
  });
  assert.match(html,/<p id="map-text">地図の地点をタップすると、距離と説明が出ます。<\/p>/);
  assert.match(html,/<button id="field-pin" type="button" disabled>地点を選ぶ<\/button>/);
  assert.deepEqual([...MAP_PIN_TYPES],['town','ruin','salvage','sea-route']);
  assert.deepEqual(Object.keys(ROUTES).sort(),['steam','tide','timber']);
  assert.deepEqual({x:byId.home.x,z:byId.home.z},{x:0,z:0});
  assert.deepEqual({x:byId.salvage.x,z:byId.salvage.z},{x:0,z:-222});
  assert.deepEqual(mapPoint(0,0),{x:50,z:87});
  assert.deepEqual(mapPoint(0,-222),{x:50,z:60.582});

  for(const id of ['home','salvage','relay','timber','tide','steam','tower']){
    const title=new RegExp('^'+byId[id].name+'　\\d+ m$');
    const s=makeState(),before=JSON.stringify(s);
    const view=mapSelectionState(s,id,byId);
    assert.equal(view.id,id);
    assert.match(view.title,title);
    assert.equal(view.text,byId[id].trade);
    assert.equal(view.pinLabel,'ここへ向かう');
    assert.equal(view.pinDisabled,false);
    assert.equal(JSON.stringify(s),before,`browsing ${id} is only a candidate`);
    assert.equal(s.destination,null);

    assert.equal(navigate(s,id),true,`only the explicit confirm starts guidance for ${id}`);
    assert.equal(s.destination,id);
    const active=mapSelectionState(s,id,byId);
    assert.equal(active.pinLabel,'案内中');
    assert.equal(active.pinDisabled,true);
  }
});

function targetChart(w,h){
  if(w>h){
    const folio=Math.min(w-24,780);
    const inner=folio-2*26-2*2;
    return {name:`横${w}×${h}`,w:(inner-14)/(1+1.03),h:212};
  }
  const folio=w-24;
  const width=folio-2*13-2*2;
  return {name:`縦${w}×${h}`,w:width,h:Math.max(185,width/1.35)};
}
const CHART_SHAPES=[[844,390],[640,360],[390,844],[360,640],[320,568],[280,500]];
const pinAnchor=(m,chart)=>{
  const px=mapPoint(m.x,0).x+(m.type==='sea-route'?-6:m.id==='relay'?-3:m.id==='salvage'?10:0);
  const pz=mapPoint(0,m.z).z+(m.type==='sea-route'?19:m.id==='relay'?-15:m.id==='salvage'?3:0);
  return {x:chart.w*px/100,y:chart.h*pz/100};
};
// Mirror the browser layout order (illustrated pins first, then text pins).
function layout({w,h},herePos){
  const chart=targetChart(w,h);
  const here=mapPoint(herePos.x,herePos.z);
  const raw=mapHereBlockedRect({x:chart.w*here.x/100,y:chart.h*here.z/100},mapHereTagSide(here.x));
  const pad=8;
  const hereBlocked={left:raw.left-pad,right:raw.right+pad,top:raw.top-pad,bottom:raw.bottom+pad};
  const pins=[...markers,...SEA_ROUTE_MARKERS].filter(isMapPinMarker);
  const boxes=pins.map(marker=>{
    const anchor=pinAnchor(marker,chart);
    const size=estimatedPinSize(marker,{subtitle:['timber','tide','steam'].includes(marker.id)});
    return {marker,anchor,size,rect:mapRect(anchor,size),move:null};
  });
  const ordered=[...boxes.filter(box=>mapPinArt(box.marker)),...boxes.filter(box=>!mapPinArt(box.marker))];
  for(const item of ordered){
    const art=mapPinArt(item.marker);
    const blocked=art
      ?[hereBlocked,...boxes.filter(other=>other!==item).map(other=>other.rect)]
      :[hereBlocked,...boxes.filter(other=>other!==item&&mapPinArt(other.marker)).map(other=>other.rect)];
    const prefer=mapLabelSide(here,item.marker)||null;
    let move=mapLabelOffset({anchor:item.anchor,size:item.size,blocked,chart,prefer,nearest:true});
    if(!move&&art)move=mapFreeOffset({anchor:item.anchor,size:item.size,blocked,chart});
    if(!move)continue;
    item.move=move;
    item.rect=mapRect({x:item.anchor.x+move.dx,y:item.anchor.y+move.dy},item.size);
  }
  return {chart,here,hereBlocked,boxes};
}

// All seven picture buttons keep separate click areas at every target shape.
// A leader is drawn only when the retreated picture no longer covers its true
// map point; a tiny retreat that still covers the point draws nothing.
test('all seven landmarks keep separate click areas and leaders only when displaced',()=>{
  for(const [w,h] of CHART_SHAPES){
    for(const [name,herePos,movingId] of [
      ['home',{x:0,z:0},'home'],
      ['salvage',{x:0,z:-222},'salvage'],
      ['far',{x:-450,z:60},null],
    ]){
      const state=layout({w,h},herePos);
      const arts=state.boxes.filter(box=>mapPinArt(box.marker));
      assert.equal(arts.length,7,'all seven land landmarks use the picture');
      for(const item of arts){
        const label=`${w}×${h} here=${name} ${item.marker.id}`;
        assert.ok(item.rect.left>=2&&item.rect.right<=state.chart.w-2,`${label}: x stays inside chart`);
        assert.ok(item.rect.top>=2&&item.rect.bottom<=state.chart.h-2,`${label}: y stays inside chart`);
        assert.equal(rectsOverlap(item.rect,state.hereBlocked),false,`${label}: clears the current-location marker`);
        for(const other of state.boxes) if(other!==item)
          assert.equal(rectsOverlap(item.rect,other.rect),false,`${label}: click area is separate from ${other.marker.id}`);
        const guide=item.move?mapAnchorGuide({anchor:item.anchor,size:item.size,dx:item.move.dx,dy:item.move.dy}):null;
        if(item.move){
          const shift=Math.hypot(item.move.dx,item.move.dy);
          if(guide){
            assert.ok(guide.length>0,`${label}: a displaced picture gets a leader`);
          }else{
            assert.ok(shift<=Math.hypot(item.size.w/2,item.size.h/2)+0.5,
              `${label}: without a leader the picture still covers its true point`);
          }
        }else{
          assert.equal(guide,null,`${label}: no displacement, no leader`);
        }
        if(item.marker.id===movingId) assert.ok(item.move,`${label}: the pin under the marker retreats`);
        if(!movingId) assert.equal(item.move,null,`${label}: far marker does not displace the picture`);
      }
    }
  }
});

// The helper still offers both vertical and horizontal escapes, so narrow
// charts are not limited to one fixed direction.
test('mapLabelOffset can retreat above, below, left or right around a blocker',()=>{
  const chart={w:220,h:185},size={w:36,h:36},gap=4;
  const anchor={x:110,y:90};
  const vertical=mapLabelOffset({anchor,size,chart,nearest:true,
    blocked:{left:0,right:220,top:60,bottom:120}});
  assert.ok(vertical&&['above','below'].includes(vertical.side));
  const horizontal=mapLabelOffset({anchor,size,chart,nearest:true,
    blocked:{left:80,right:140,top:0,bottom:185}});
  assert.ok(horizontal&&['left','right'].includes(horizontal.side));
  assert.ok(Math.abs(horizontal.dx)>=size.w/2+gap);
});

test('mapFreeOffset is only a last-resort escape when the pin box is actually blocked',()=>{
  const chart={w:226,h:185},anchor={x:135.6,y:117.66},size={w:36,h:36};
  assert.equal(mapFreeOffset({anchor,size,blocked:[],chart}),null);
  assert.equal(mapFreeOffset({anchor,size,blocked:{left:0,right:10,top:0,bottom:10},chart}),null,
    'a clear anchor is left alone even with distant blockers');
  const blocked={left:80,right:170,top:80,bottom:150};
  const move=mapFreeOffset({anchor,size,blocked:[blocked],chart});
  assert.ok(move,{});
  assert.ok(move.dx!==0||move.dy!==0);
  const shifted=mapRect({x:anchor.x+move.dx,y:anchor.y+move.dy},size);
  assert.equal(rectsOverlap(shifted,blocked),false);
  assert.ok(shifted.left>=2&&shifted.right<=chart.w-2&&shifted.top>=2&&shifted.bottom<=chart.h-2);
  assert.equal(mapFreeOffset({anchor:null,size,blocked:[blocked],chart}),null);
  assert.equal(mapFreeOffset({anchor,size,blocked:[blocked],chart:null}),null);
});
