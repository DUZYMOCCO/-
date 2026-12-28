// Expansion checks for the remaining five land landmarks (クレーン, モク,
// シオ, ユゲ, ミズトウ). Geometry is shared with the browser layout helpers in
// map-surface.js; these are Node-only checks and do not open a browser.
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
  MAP_PIN_ART,mapPinArt,mapAnchorGuide,mapFreeOffset,mapLabelOffset,mapHereTagSide,
  mapHereBlockedRect,estimatedPinSize,mapRect,rectsOverlap,isMapPinMarker,mapSelectionState,MAP_NO_SELECTION,
} from './map-surface.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
const html=read('../index.html');
const fieldCss=read('./field.css');
const controls=read('./controls.js');
const sw=JSON.parse(read('../sw-assets.js').match(/self\.GAME_ASSETS\['iron-harbor'\]=(.*);/s)[1]);
const LANDMARKS=['home','salvage','relay','timber','tide','steam','tower'];
const ASTRA={
  relay:['relay','627aacd0e8a9315b60c2ae52c1562c145a1e408643b4d9fc204b5c25b401639a'],
  timber:['timber','74abdd4aa5c4eedf89aac36e9346217502a21c6ea9abbb76c582c5d09ab7b9c9'],
  tide:['tide','0facb51c35812e80c341427d9075bf56435e2536155b9e7763affc27bd713a5c'],
  steam:['steam','7fc6c19c55e38298b117717f3df9636dd246b09289051467444d0b5d593262e0'],
  tower:['tower','11439679d21d6ae99f53675e631b2d3aea95a0bd6492a804a7cdebe6fcd8653c'],
};
const SHORT={home:'ロカ',salvage:'積み場',relay:'クレーン',timber:'モク',tide:'シオ',steam:'ユゲ',tower:'ミズトウ'};
const hashed=buf=>createHash('sha256').update(buf.toString('utf8').replace(/\r\n/g,'\n'),'utf8').digest('hex');

function drawSource(){
  const start=controls.indexOf('function drawMap()');
  return controls.slice(start,controls.indexOf("window.addEventListener('resize'",start));
}

test('the five remaining land landmarks use their verified Astra SVGs unchanged on 30px pictures and 36px buttons',()=>{
  assert.deepEqual(Object.keys(ASTRA),['relay','timber','tide','steam','tower']);
  for(const [id,[file,expected]] of Object.entries(ASTRA)){
    const rel=`03_field/assets/${file}.svg`;
    assert.equal(sw.files.filter(item=>item===rel).length,1,`${rel} is precached once`);
    const svg=readFileSync(new URL(`./assets/${file}.svg`,import.meta.url));
    assert.equal(hashed(svg),expected,`${file}.svg is the verified Astra asset, byte for byte`);
    assert.match(svg.toString('utf8'),/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="36" height="36" viewBox="0 0 36 36">/);
    assert.equal(MAP_PIN_ART[id].src,`./03_field/assets/${file}.svg`);
    assert.equal(MAP_PIN_ART[id].size,30);
    assert.equal(MAP_PIN_ART[id].button,36);
    assert.equal(mapPinArt(byId[id]),MAP_PIN_ART[id]);
    assert.deepEqual(estimatedPinSize(byId[id],{subtitle:true}),{w:36,h:36},`${id} keeps the 36px hit box with or without a survey route`);
    assert.equal(surveyMarkerInfo(byId[id],0).label.replace(/^[^\p{L}\p{N}]+/u,''),SHORT[id]);
  }
  assert.deepEqual(Object.keys(MAP_PIN_ART).sort(),[...LANDMARKS].sort());
  for(const art of Object.values(MAP_PIN_ART)){
    assert.equal(art.size,30);
    assert.equal(art.button,36);
  }
  assert.equal(mapPinArt(byId['wreck-sea']),null,'wreck-sea keeps the existing text pin and is not part of this art table');
  assert.equal(mapPinArt(byId.overlook),null);
  assert.equal(mapPinArt(byId.workshop),null);
  assert.equal(mapPinArt(byId.giant),null);
  assert.equal(mapPinArt(byId.fieldGarage),null);
  assert.equal(byId['wreck-sea'].name,'アサセ');
  assert.deepEqual(sw.files,[...sw.files].sort());
  assert.equal(new Set(sw.files).size,sw.files.length);
});

test('illustrated route pins keep a readable label and keyboard focus but add no visible name or subtitle',()=>{
  const draw=drawSource();
  assert.ok(draw.includes('const art=mapPinArt(m);'));
  assert.ok(draw.includes("if(art){"));
  assert.ok(draw.includes("button.classList.add('map-pin-art');"));
  assert.ok(draw.includes("button.type='button'"));
  assert.ok(draw.includes(String.raw`button.setAttribute('aria-label',info.label.replace(/^[^\p{L}\p{N}]+/u,''));`));
  assert.ok(draw.includes("icon.src=art.src;"));
  assert.ok(draw.includes('icon.width=art.size;icon.height=art.size;'));
  assert.ok(draw.includes("icon.alt='';icon.setAttribute('aria-hidden','true');"));
  assert.equal((controls.match(/createElement\('img'\)/g)||[]).length,1,'one generic picture path for all seven');

  const artStart=draw.indexOf('if(art){');
  const elseAt=draw.indexOf('}else{',artStart);
  assert.ok(artStart>0&&elseAt>artStart);
  const artBranch=draw.slice(artStart,elseAt);
  assert.ok(!artBranch.includes('textContent'),'the picture branch writes no visible place name');
  assert.ok(!artBranch.includes('route-marker-info'),'the picture branch adds no visible survey subtitle');
  assert.ok(!artBranch.includes('navigate('),'tapping an illustration only chooses it');
  assert.ok(draw.includes('button.onclick=()=>choose(m.id);'));
  assert.ok(draw.includes('button.textContent=info.label;'),'only pins without art keep the text label');

  const routeGuard=draw.slice(draw.indexOf('if(knownRoute){'),draw.indexOf("button.style.left=",draw.indexOf('if(knownRoute){')));
  assert.match(routeGuard,/button\.setAttribute\('aria-label',info\.ariaLabel\);/,'route pins read out place name, terrain and survey state');
  assert.match(routeGuard,/if\(!art\)\{[\s\S]*?const subtitle=document\.createElement\('small'\);[\s\S]*?button\.append\(subtitle\);[\s\S]*?\}/,
    'the visible survey subtitle is limited to text pins');
  assert.ok(!/tabindex|tabIndex|contentEditable/i.test(draw),'pins stay natively focusable without custom focus targets');
  assert.ok(controls.includes("if(open&&k==='Tab')"),'keyboard tab order stays inside the map');
  assert.ok(controls.includes("k==='Enter'&&e.target?.matches('button:focus-visible')"),'Enter activates the focused pin natively');
  assert.match(fieldCss,/button:focus-visible\{outline:2px solid var\(--ember\);outline-offset:2px\}/);
  assert.match(fieldCss,/#chart button\.map-pin-art\{[^}]*min-width:36px[^}]*min-height:35px;[^}]*padding:3px/);
  assert.match(fieldCss,/#chart \.map-pin-art img\{display:block;pointer-events:none\}/);
  assert.ok(!fieldCss.includes('#chart svg img'),'the image is not caught by the terrain/road svg rule');
});

test('place name, distance and ここへ向かう appear only after selection; opening or touching a picture never starts a trip',()=>{
  const s=makeState();
  const before=JSON.stringify(s);
  const none=mapSelectionState(s,null,byId);
  assert.deepEqual(none,{id:null,activeId:null,...MAP_NO_SELECTION,pinDisabled:true,sameAsDestination:false});
  for(const name of Object.values(SHORT)) assert.ok(!(none.title+' '+none.text).includes(name),'no landmark name on the unselected map');
  assert.doesNotMatch(none.title+' '+none.text,/ここへ向かう|\d+ m/);
  assert.equal(JSON.stringify(s),before);

  for(const id of LANDMARKS){
    const view=mapSelectionState(s,id,byId);
    assert.equal(view.id,id);
    assert.equal(view.title,byId[id].name+'　'+Math.round(Math.hypot(byId[id].x-s.x,byId[id].z-s.z))+' m');
    assert.equal(view.text,byId[id].trade);
    assert.equal(view.pinLabel,'ここへ向かう');
    assert.equal(view.pinDisabled,false);
    assert.equal(JSON.stringify(s),before,`browsing ${id} is only a candidate`);
    assert.equal(s.destination,null);
    assert.equal(navigate(s,id),true,`only the explicit confirm starts guidance for ${id}`);
    assert.equal(s.destination,id);
    assert.equal(mapSelectionState(s,id,byId).pinLabel,'案内中');
    assert.equal(mapSelectionState(s,id,byId).pinDisabled,true);
    s.destination=null;
  }

  const draw=drawSource();
  assert.ok(!draw.includes('navigate('),'drawing the map never starts navigation');
  assert.ok(draw.includes('choose(selected)'));
  const choose=controls.slice(controls.indexOf('function choose(id)'),controls.indexOf('function settings()',controls.indexOf('function choose(id)')));
  assert.ok(!choose.includes('navigate('));
  assert.ok(!choose.includes('s.destination='));
  const show=controls.slice(controls.indexOf('function showMenu('),controls.indexOf('const mapToggle='));
  assert.ok(!show.includes('navigate('),'opening the map with M or the map button never starts a trip');
  const pin=controls.slice(controls.indexOf('pinButton.onclick='),controls.indexOf('fastButton.onclick='));
  assert.ok(pin.includes('if(!open||!selected||pinButton.disabled)return;'));
  assert.ok(pin.includes('if(!isMapPinMarker(marker)||!navigate(s,selected))return;'));
  assert.doesNotMatch(pin, /toast\(/, 'the route HUD already shows the destination');
  assert.ok(controls.includes('setSecondary(false)'));
  assert.match(html,/<button id="field-pin" type="button" disabled>地点を選ぶ<\/button>/);
  assert.ok(Object.keys(ROUTES).every(id=>LANDMARKS.includes(id)),'survey routes stay on the same three towns');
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
const ART_IDS=LANDMARKS;
const pins=[...markers,...SEA_ROUTE_MARKERS].filter(isMapPinMarker);

// Mirror the browser layout order (illustrated pins first, then text pins).
function layout(chart,herePct,artButton=36){
  const raw=mapHereBlockedRect({x:chart.w*herePct.x/100,y:chart.h*herePct.z/100},mapHereTagSide(herePct.x));
  const pad=8;
  const hereBlocked={left:raw.left-pad,right:raw.right+pad,top:raw.top-pad,bottom:raw.bottom+pad};
  const boxes=pins.map(marker=>{
    const anchor=pinAnchor(marker,chart);
    const size=mapPinArt(marker)?{w:artButton,h:artButton}:estimatedPinSize(marker,{subtitle:['timber','tide','steam'].includes(marker.id)});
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

test('every real landmark picture stays inside the chart and keeps a separate hit area from every neighbour at all target shapes',()=>{
  for(const [w,h] of CHART_SHAPES){
    const chart=targetChart(w,h);
    // The raw projected anchor already fits: even at the map edge the 36px hit box is not clipped.
    for(const marker of pins.filter(isMapPinMarker)){
      const art=mapPinArt(marker);
      if(!art)continue;
      const base=mapRect(pinAnchor(marker,chart),{w:art.button,h:art.button});
      const label=`${chart.name} ${marker.id} raw`;
      assert.ok(base.left>=2,`${label}: left ${base.left}`);
      assert.ok(base.right<=chart.w-2,`${label}: right ${base.right} <= ${chart.w-2}`);
      assert.ok(base.top>=2,`${label}: top ${base.top}`);
      assert.ok(base.bottom<=chart.h-2,`${label}: bottom ${base.bottom} <= ${chart.h-2}`);
    }
    for(const hereMarker of [...pins.filter(isMapPinMarker),{id:'far',x:-450,z:60}]){
      const here=mapPoint(hereMarker.x,hereMarker.z);
      const {hereBlocked,boxes}=layout(chart,here);
      assert.equal(boxes.filter(box=>mapPinArt(box.marker)).length,7);
      for(const item of boxes.filter(box=>mapPinArt(box.marker))){
        const label=`${chart.name} here=${hereMarker.id} ${item.marker.id}`;
        assert.ok(item.rect.left>=2&&item.rect.right<=chart.w-2,`${label}: hit box is not clipped horizontally`);
        assert.ok(item.rect.top>=2&&item.rect.bottom<=chart.h-2,`${label}: hit box is not clipped vertically`);
        assert.equal(rectsOverlap(item.rect,hereBlocked),false,`${label}: separate from the current-location marker`);
        for(const other of boxes) if(other!==item)
          assert.equal(rectsOverlap(item.rect,other.rect),false,`${label}: hit box overlaps ${other.marker.id}`);
        if(hereMarker.id===item.marker.id){
          assert.ok(item.move,`${label}: standing on the landmark moves its own picture`);
          const guide=mapAnchorGuide({anchor:item.anchor,size:item.size,dx:item.move.dx,dy:item.move.dy});
          if(guide){
            assert.equal(guide.from.x,item.anchor.x);
            assert.equal(guide.from.y,item.anchor.y);
            assert.equal(guide.to.x,item.anchor.x+item.move.dx);
            assert.equal(guide.to.y,item.anchor.y+item.move.dy);
          }else{
            const shift=Math.hypot(item.move.dx,item.move.dy);
            assert.ok(shift<=Math.hypot(item.size.w/2,item.size.h/2)+0.5,
              `${label}: without a leader the moved picture still covers its true anchor`);
          }
        }
      }
    }
  }
});

// The rendered CSS box is 30px image + 6px padding + 2px border = 38px, as
// measured in the earlier PC QA report. Repeat the requested neighbour and
// edge checks with that real box so a slightly larger button cannot silently
// share a click area or leave the chart.
test('measured 38px button boxes keep neighbour hit areas separate and stay unclipped at every target shape',()=>{
  const MEASURED=38;
  for(const [w,h] of CHART_SHAPES){
    const chart=targetChart(w,h);
    for(const hereMarker of [...pins.filter(isMapPinMarker),{id:'far',x:-450,z:60}]){
      const here=mapPoint(hereMarker.x,hereMarker.z);
      const {boxes}=layout(chart,here,MEASURED);
      const arts=boxes.filter(box=>mapPinArt(box.marker));
      assert.equal(arts.length,7);
      for(const item of arts){
        const label=`${chart.name} here=${hereMarker.id} ${item.marker.id} (38px)`;
        assert.equal(item.size.w,MEASURED);
        assert.ok(item.rect.left>=2&&item.rect.right<=chart.w-2,`${label}: hit box is not clipped horizontally`);
        assert.ok(item.rect.top>=2&&item.rect.bottom<=chart.h-2,`${label}: hit box is not clipped vertically`);
        for(const other of boxes) if(other!==item)
          assert.equal(rectsOverlap(item.rect,other.rect),false,`${label}: hit box overlaps ${other.marker.id}`);
      }
    }
  }
});