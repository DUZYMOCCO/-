// Leader-line checks adapted from the .19 map anchor prototype and extended
// to both illustrated landmarks (炉ノ窪 and 積み場).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {byId,markers} from './world.js';
import {SEA_ROUTE_MARKERS} from './sea-routes.js';
import {ROUTES} from './survey.js';
import {mapPoint,mapLabelSide} from './controls.js';
import {
  MAP_PIN_ART,mapPinArt,mapAnchorGuide,mapFreeOffset,mapLabelOffset,mapHereTagSide,
  mapHereBlockedRect,estimatedPinSize,mapRect,rectsOverlap,isMapPinMarker,
} from './map-surface.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
const fieldCss=read('./field.css');
const controls=read('./controls.js');
const html=read('../index.html');
const sw=JSON.parse(read('../sw-assets.js').match(/self\.GAME_ASSETS\['iron-harbor'\]=(.*);/s)[1]);

const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,`${a} ≈ ${b}`);

// Measured PC layout (D:/ih-astra62-1224-mapicon-qa/mapicon-report.json):
// 844x390 chart 349.75x191.09375 and 640x360 chart 281.765625x185. In both the
// picture button is 38x38 and is pushed 44.13px straight left from its true
// map point (50%, 87% of the chart).
const MEASURED=[
  {name:'横844×390',w:349.75,h:191.09375},
  {name:'横640×360',w:281.765625,h:185},
];
for(const chart of MEASURED){
  test(`measured ${chart.name}: guide joins the true map point to the 44.13px-retreated picture`,()=>{
    const anchor={x:chart.w*0.50,y:chart.h*0.87};
    const size={w:38,h:38};
    const guide=mapAnchorGuide({anchor,size,dx:-44.13,dy:0});
    assert.ok(guide,`${chart.name}: a displaced picture gets a guide`);
    close(guide.from.x,anchor.x);
    close(guide.from.y,anchor.y);
    close(guide.to.x,anchor.x-44.13);
    close(guide.to.y,anchor.y);
    // The leader ends on the near (right) edge of the moved 38px picture.
    close(guide.end.x,guide.to.x+19);
    close(guide.end.y,anchor.y);
    close(guide.length,44.13-19);
    assert.ok(guide.length>0&&guide.length<44.13);
    assert.ok(guide.end.x<guide.from.x,'leader stays on the left side between anchor and picture');
  });
}

test('mapAnchorGuide returns null when the picture is not displaced or still covers its anchor',()=>{
  const anchor={x:175,y:184},size={w:36,h:36};
  assert.equal(mapAnchorGuide({anchor,size,dx:0,dy:0}),null);
  assert.equal(mapAnchorGuide({anchor,size}),null);
  assert.equal(mapAnchorGuide({anchor,size,dx:-18,dy:0}),null,'touching the anchor draws nothing');
  assert.equal(mapAnchorGuide({anchor,size,dx:-10,dy:0}),null,'overlapping anchor draws nothing');
  assert.equal(mapAnchorGuide({anchor:null,size,dx:-44,dy:0}),null);
});

test('mapAnchorGuide handles diagonal and vertical retreats with the same straight leader',()=>{
  const anchor={x:100,y:100},size={w:36,h:36};
  const up=mapAnchorGuide({anchor,size,dx:0,dy:-60});
  assert.ok(up);
  close(up.end.x,100);
  close(up.end.y,100-60+18);
  close(up.length,42);
  const diag=mapAnchorGuide({anchor,size,dx:-30,dy:-40});
  assert.ok(diag);
  close(diag.length,Math.hypot(-30,-40)-22.5);
  close(diag.end.x,anchor.x-30+0.6*22.5);
  close(diag.end.y,anchor.y-40+0.8*22.5);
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
const pinAnchor=(m,chart)=>{
  const px=mapPoint(m.x,0).x+(m.type==='sea-route'?-6:m.id==='relay'?-3:m.id==='salvage'?10:0);
  const pz=mapPoint(0,m.z).z+(m.type==='sea-route'?19:m.id==='relay'?-15:m.id==='salvage'?3:0);
  return {x:chart.w*px/100,y:chart.h*pz/100};
};
const hereBlockedAt=(herePct,chart)=>{
  const raw=mapHereBlockedRect({x:chart.w*herePct.x/100,y:chart.h*herePct.z/100},mapHereTagSide(herePct.x));
  const pad=8;
  return {left:raw.left-pad,right:raw.right+pad,top:raw.top-pad,bottom:raw.bottom+pad};
};
const pins=[...markers,...SEA_ROUTE_MARKERS].filter(isMapPinMarker);

// The same placement order as the map: illustrated pins first, then text pins.
function layoutAt(chart,herePct){
  const hereBlocked=hereBlockedAt(herePct,chart);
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
    const prefer=mapLabelSide(herePct,item.marker)||null;
    let move=mapLabelOffset({anchor:item.anchor,size:item.size,blocked,chart,prefer,nearest:true});
    if(!move&&art)move=mapFreeOffset({anchor:item.anchor,size:item.size,blocked,chart});
    if(!move)continue;
    item.move=move;
    item.rect=mapRect({x:item.anchor.x+move.dx,y:item.anchor.y+move.dy},item.size);
  }
  return {hereBlocked,boxes};
}

for(const [w,h] of [[844,390],[640,360],[390,844],[360,640],[320,568]]){
  test(`current map layout ${w}×${h}: both illustrated pins get a leader from their real anchor when displaced`,()=>{
    const chart=targetChart(w,h);
    for(const id of ['home','salvage']){
      const marker=byId[id];
      const here=mapPoint(marker.x,marker.z);
      const {hereBlocked,boxes}=layoutAt(chart,here);
      const item=boxes.find(box=>box.marker.id===id);
      assert.ok(item.move,`${chart.name} ${id}: the pin under the marker retreats`);
      const guide=mapAnchorGuide({anchor:item.anchor,size:item.size,dx:item.move.dx,dy:item.move.dy});
      assert.ok(guide,`${chart.name} ${id}: a leader is drawn`);
      close(guide.from.x,item.anchor.x);
      close(guide.from.y,item.anchor.y);
      close(guide.to.x,item.anchor.x+item.move.dx);
      close(guide.to.y,item.anchor.y+item.move.dy);
      assert.ok(guide.length>0);
      assert.ok(guide.end.x>=Math.min(guide.from.x,guide.to.x)&&guide.end.x<=Math.max(guide.from.x,guide.to.x));
      // Both picture buttons keep their own click area and clear the ▲ marker.
      assert.equal(rectsOverlap(item.rect,hereBlocked),false);
      for(const other of boxes) if(other!==item)
        assert.equal(rectsOverlap(item.rect,other.rect),false,`${chart.name} ${id}: separate from ${other.marker.id}`);
    }
    // Far from all seven landmarks, no picture moves and therefore no leader exists.
    const far=mapPoint(-450,60);
    const farLayout=layoutAt(chart,far);
    for(const item of farLayout.boxes.filter(box=>mapPinArt(box.marker))){
      assert.equal(item.move,null,`${chart.name} ${item.marker.id}: far marker leaves the picture in place`);
      assert.equal(mapAnchorGuide({anchor:item.anchor,size:item.size,dx:0,dy:0}),null);
    }
  });
}

test('guide markup is decorative: no pointer input, no focus target, under pins and ▲, both illustrated pins',()=>{
  const start=controls.indexOf('function placePinGuide(');
  const end=controls.indexOf('function clearHereLabels(',start);
  assert.ok(start>0&&end>start,'placePinGuide is present');
  const place=controls.slice(start,end);
  assert.match(place,/wrap\.className='map-pin-guide'/);
  assert.match(place,/wrap\.dataset\.id=id/);
  assert.match(place,/wrap\.setAttribute\('aria-hidden','true'\)/);
  assert.ok(!/tabindex|tabIndex|contentEditable/i.test(place),'guide never takes keyboard focus');
  const created=[...place.matchAll(/document\.createElement\('([^']+)'\)/g)].map(m=>m[1]);
  assert.deepEqual(created,['div','i','i'],'only non-focusable decorative elements (the dot helper adds the second i)');
  assert.match(place,/chart\.insertBefore\(wrap,chart\.querySelector\('button'\)/,
    'guide is placed before pin buttons in DOM order');
  assert.match(place,/const guide=mapAnchorGuide\(\{anchor,size,dx:move\.dx,dy:move\.dy\}\);/);

  assert.match(fieldCss,/#chart \.map-pin-guide\{position:absolute;z-index:0;inset:0;pointer-events:none\}/);
  assert.match(fieldCss,/#chart \.map-pin-guide \*\{pointer-events:none\}/);
  assert.match(fieldCss,/#chart \.map-pin-guide-line\{[^}]*height:0;border-top:1px solid #[0-9a-f]{6}[0-9a-f]{2};transform-origin:0 0\}/);
  assert.match(fieldCss,/#chart \.map-pin-guide-dot\{[^}]*border-radius:50%/);
  const hereRule=fieldCss.match(/#chart \.map-here\{[^}]*z-index:(\d+)/);
  const guideRule=fieldCss.match(/#chart \.map-pin-guide\{[^}]*z-index:(\d+)/);
  assert.ok(hereRule&&guideRule&&Number(guideRule[1])<Number(hereRule[1]),
    'guide z-index stays below the current-location ▲');

  assert.match(controls,/const art=mapPinArt\(item\.marker\);\s*\n?\s*const blocked=art/, 'guide eligibility comes from the art table');
  assert.match(controls,/if\(art\) placePinGuide\(chart,/);
  assert.equal((controls.match(/placePinGuide\(/g)||[]).length,2,'one helper plus one call site');
  assert.equal((controls.match(/map-pin-guide/g)||[]).length,4,
    'only the removal selector, wrapper, line and dot classes mention the guide');
  assert.ok(!controls.includes('map-home-guide'),'the guide is generic for both landmarks');
});

test('guide is rebuilt from live offsets on resize and reopen, and hidden without a move',()=>{
  assert.match(controls,/chart\.querySelectorAll\('\.map-pin-guide'\)\.forEach\(el=>el\.remove\(\)\);/);
  assert.match(controls,/if\(!move\)continue;/);
  const moveCheck=controls.indexOf('if(!move)continue;');
  const guideCall=controls.indexOf('if(art) placePinGuide(chart,{x:item.button.offsetLeft,y:item.button.offsetTop},item.size,move,item.marker.id)');
  assert.ok(moveCheck>0&&guideCall>moveCheck,'guide call only runs after a real offset is found');
  assert.match(controls,/el\.innerHTML='<svg viewBox="0 0 100 100"/,'map redraw recreates pins and their offsets');
  assert.match(controls,/window\.addEventListener\('resize',\(\)=>\{if\(open\)drawMap\(\);\}\);/);
  assert.match(controls,/if\(want\)\{drawMap\(\);settings\(\);q\('#field-close'\)\.focus/);
  assert.ok(!/44\.13|44\.3/.test(controls),'no measured offset is hardcoded; geometry uses the live move');
});

test('map coordinates, route data, illustration sizes and hit handling stay unchanged',()=>{
  assert.deepEqual(mapPoint(0,0),{x:50,z:87});
  assert.deepEqual(mapPoint(0,-222),{x:50,z:60.582});
  assert.deepEqual({x:byId.home.x,z:byId.home.z},{x:0,z:0});
  assert.deepEqual({x:byId.salvage.x,z:byId.salvage.z},{x:0,z:-222});
  assert.deepEqual(Object.keys(ROUTES).sort(),['steam','tide','timber']);
  assert.deepEqual(Object.keys(MAP_PIN_ART).sort(),['home','relay','salvage','steam','tide','timber','tower']);
  for(const art of Object.values(MAP_PIN_ART)){
    assert.equal(art.size,30);
    assert.equal(art.button,36);
  }

  const drawStart=controls.indexOf('function drawMap()');
  const draw=controls.slice(drawStart,controls.indexOf("window.addEventListener('resize'",drawStart));
  assert.ok(draw.includes("button.style.left=px(m.x)+(m.type==='sea-route'?-6:m.id==='relay'?-3:m.id==='salvage'?10:0)+'%';"));
  assert.ok(draw.includes("button.style.top=pz(m.z)+(m.type==='sea-route'?19:m.id==='relay'?-15:m.id==='salvage'?3:0)+'%';"));
  assert.ok(draw.includes('button.onclick=()=>choose(m.id);'));
  assert.ok(draw.includes('icon.width=art.size;icon.height=art.size;'));
  assert.ok(draw.includes('clearHereLabels(pins,el);'));
  assert.ok(draw.includes('button.textContent=info.label;'),'non-illustrated pins keep the existing text');
  assert.match(fieldCss,/#chart button\.label-clear\{transform:translate\(calc\(-50% \+ var\(--label-dx,0px\)\),calc\(-50% \+ var\(--label-dy,0px\)\)\)\}/);
  assert.match(fieldCss,/#chart \.map-pin-art img\{[^}]*pointer-events:none\}/);
});

test('distribution, version and preserved integration lanes stay coherent',()=>{
  const build=html.match(/<meta name="iron-harbor-build" content="([^"]+)">/)[1];
  assert.equal(build,'20261224.12');
  assert.equal(sw.version,'v20261224_12_hearth_public');
  assert.ok(sw.version.startsWith('v'+build.replace('.','_')+'_'));
  for(const rel of ['03_field/controls.js','03_field/map-surface.js','03_field/field.css',
    '03_field/assets/furonokubo.svg','03_field/assets/stockyard.svg',
    '03_field/assets/relay.svg','03_field/assets/timber.svg','03_field/assets/tide.svg',
    '03_field/assets/steam.svg','03_field/assets/tower.svg',
    'integration/salvage-panel.js','02_workshop/workbench.js']){
    assert.ok(sw.files.includes(rel),`${rel} is precached`);
  }
  assert.deepEqual(sw.files,[...sw.files].sort(),'cache list stays sorted');
  assert.equal(new Set(sw.files).size,sw.files.length,'cache list has no duplicates');
  const links=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m=>m[1]);
  assert.equal(links.length,3);
  for(const href of links) assert.match(href,/^\.[^?]+\?v=20261224-12-hearth$/);
  assert.equal(html.match(/<script type="module" src="([^"]+)"><\/script>/)[1],'./startup.js?v=20261224-12-hearth');

  // Earlier release names must remain listed as possible device caches so
  // this release never reuses a conflicting version.
  const releaseTest=read('../release-update-check.test.mjs');
  for(const old of ['v20261224_03_integration_salvage_exit','v20261224_03_map_anchor','v20261224_04_map_landmarks','v20261224_05_map_all_landmarks','v20261224_07_return_camera','v20261224_08_arrival_badge','v20261224_08_seat_hud','v20261224_10_secondary_note']){
    assert.ok(releaseTest.includes(`'${old}'`),`${old} stays in PREVIOUS_RELEASES`);
    assert.notEqual(sw.version,old);
    assert.ok(sw.version>old,`${sw.version} sorts after ${old}`);
  }
  const contentHash=rel=>createHash('sha256')
    .update(read('../'+rel).replace(/\r\n/g,'\n'),'utf8').digest('hex').slice(0,12);
  const importMap=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  assert.equal(importMap['./03_field/controls.js'],'./03_field/controls.js?v='+contentHash('03_field/controls.js'));
  assert.equal(importMap['./03_field/map-surface.js'],'./03_field/map-surface.js?v='+contentHash('03_field/map-surface.js'));
  assert.equal(importMap['./integration/salvage-panel.js'],'./integration/salvage-panel.js?v='+contentHash('integration/salvage-panel.js'));
  assert.equal(importMap['./02_workshop/workbench.js'],'./02_workshop/workbench.js?v='+contentHash('02_workshop/workbench.js'));

  // The salvage receipt panel and workshop exit labels from the integration
  // candidate stay in place (only their unchanged files are referenced here).
  assert.match(read('../integration/salvage-panel.js'),/export function createSalvagePanel\(/);
  assert.match(read('../02_workshop/workbench.js'),/export function workshopExitLabel\(/);
  assert.match(read('../02_workshop/workbench.js'),/export function workshopInlineExitLabel\(/);
});
