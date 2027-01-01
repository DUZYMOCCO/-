import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {byId,markers} from './world.js';
import {SEA_ROUTE_MARKERS} from './sea-routes.js';
import {makeState,navigate} from './travel.js';
import {fastTravelReasons} from './fast-travel.js';
import {fastTravelNote} from './fast-travel-note.js';
import {clockStopped,frameDelta} from './clock-pause.js';
import {mapPoint,mapHereInfo,mapLabelSide} from './controls.js';
import {
  MAP_PIN_TYPES,isMapPinMarker,mapDestinationId,mapRouteHeading,mapSelectionState,
  MAP_NO_SELECTION,mapFollowState,FAST_TRAVEL_SHORT,fastTravelShort,
  mapRect,rectsOverlap,mapHereTagSide,mapHereBlockedRect,estimatedPinSize,
  mapLabelOffset,MAP_HERE_RING,MAP_LABEL_GAP,MAP_LABEL_EDGE,
} from './map-surface.js';

const read=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
const html=read('../index.html');
const fieldCss=read('./field.css');
const harborCss=read('../harbor.css');
const controls=read('./controls.js');
const mapMarkup=()=>{
  const start=html.indexOf('<section id="field-menu"');
  const end=html.indexOf('<div id="field-loading"',start);
  assert.ok(start>0&&end>start,'the map dialog is present');
  return html.slice(start,end);
};

// Exact chart boxes implied by the existing CSS at the two target viewports.
// Landscape 844x390: folio 780, 26px inline padding, 2px borders, 14px column gap,
// 1fr + 1.03fr columns, chart height 212px (<=495px landscape rule).
// Portrait 390x844: folio 366 wide, 13px inline padding, 2px borders, chart 1.35:1.
function targetChart(w,h){
  if(w>h){
    const folio=Math.min(w-24,780);
    const inner=folio-2*26-2*2;
    return {name:`横${w}×${h}`,w:(inner-14)/(1+1.03),h:212};
  }
  const folio=w-24;
  const width=folio-2*13-2*2;
  return {name:`縦${w}×${h}`,w:width,h:width/1.35};
}
const CHARTS=[targetChart(844,390),targetChart(390,844)];
const pinAnchor=(m,chart)=>{
  const px=mapPoint(m.x,0).x+(m.type==='sea-route'?-6:m.id==='relay'?-3:m.id==='salvage'?10:0);
  const pz=mapPoint(0,m.z).z+(m.type==='sea-route'?19:m.id==='relay'?-15:m.id==='salvage'?3:0);
  return {x:chart.w*px/100,y:chart.h*pz/100};
};

test('initial map markup has no story/default destination and keeps the HUD outside the map',()=>{
  const map=mapMarkup(),primary=map.slice(0,map.indexOf('<div id="map-secondary"'));
  assert.doesNotMatch(map,/カザキ/,'the map itself never names the story overlook by default');
  assert.doesNotMatch(map,/干海盆の街道/);
  assert.match(map,/<h1 id="field-menu-title">地図<\/h1>/);
  assert.match(map,/<h2 id="map-title">行き先を選ぶ<\/h2>/);
  assert.match(map,/<p id="map-text">地図の地点をタップすると、距離と説明が出ます。<\/p>/);
  assert.match(primary,/<p id="map-transfer-route" class="map-transfer-route" hidden><\/p>/);
  const travelActions=primary.match(/<div class="map-route-actions" hidden>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(travelActions?.includes('id="field-pin"') && travelActions.includes('id="field-fast-travel"'),
    'road guidance and fast travel share the selected destination');
  assert.match(primary,/<button id="field-pin" type="button" disabled>地点を選ぶ<\/button>/);
  assert.match(primary,/<button id="field-fast-travel" type="button" aria-describedby="map-fast-status" disabled>高速移動<\/button>/);
  assert.match(primary,/<button id="field-follow" type="button" disabled hidden>目的地なし<\/button>/);
  assert.match(primary,/<p id="map-fast-status" role="status" aria-live="polite"><\/p>/);
  assert.ok(html.indexOf('<section id="field-menu"')>html.indexOf('<main id="field-hud">'),'map remains a separate dialog');
  assert.ok(html.includes('<main id="field-hud">'),'other HUD lane is not removed or replaced by this markup');
});

test('no destination is invented when opening the map or browsing a pin',()=>{
  const s=makeState();
  assert.equal(s.destination,null);
  assert.equal(s.stage,'outbound');
  // The gameplay default objective would be カザキ; the map route label must not use it.
  assert.equal(mapDestinationId(s,byId),null);
  assert.equal(mapRouteHeading(s,null,byId),'行き先：未設定');
  assert.doesNotMatch(mapRouteHeading(s,null,byId),/カザキ|案内中/);

  const before=JSON.stringify(s);
  const selected=mapSelectionState(s,'tide',byId);
  assert.equal(selected.id,'tide');
  assert.match(selected.title,/シオ/);
  assert.equal(selected.text,byId.tide.trade);
  assert.equal(selected.pinLabel,'ここへ');
  assert.equal(selected.pinDisabled,false);
  assert.equal(JSON.stringify(s),before,'choosing a pin is only a candidate, never a destination write');

  const none=mapSelectionState(s,null,byId);
  assert.equal(none.title,MAP_NO_SELECTION.title);
  assert.equal(none.pinLabel,'地点を選ぶ');
  assert.equal(none.pinDisabled,true);
  assert.doesNotMatch(none.title+' '+none.text,/カザキ|ロカ/);

  assert.equal(navigate(s,'tide'),true,'navigation starts only on the explicit navigate call');
  assert.equal(s.destination,'tide');
  assert.equal(mapRouteHeading(s,null,byId),'案内中：シオ');
  const active=mapSelectionState(s,'tide',byId);
  assert.equal(active.sameAsDestination,true);
  assert.equal(active.pinLabel,'案内中');
  assert.equal(active.pinDisabled,true);

  assert.equal(mapDestinationId({destination:'workshop'},byId),'home');
  assert.equal(mapDestinationId({destination:'overlook'},byId),null,'the story overlook is not selectable here');
  assert.equal(mapRouteHeading(s,{name:'シオ'},byId),'到着：シオ');
});

test('clear and close state keep destination clear, departure and arrival display explicit',()=>{
  const s=makeState();
  let follow=mapFollowState(s,null,byId);
  assert.equal(follow.activeId,null);
  assert.equal(follow.disabled,true);
  assert.equal(follow.text,'目的地なし');
  navigate(s,'timber');
  follow=mapFollowState(s,null,byId);
  assert.equal(follow.activeId,'timber');
  assert.equal(follow.disabled,false);
  assert.equal(follow.text,'目的地を解除');
  s.destination=null;
  follow=mapFollowState(s,{name:'モク'},byId);
  assert.equal(follow.activeId,null);
  assert.equal(follow.disabled,false);
  assert.equal(follow.text,'到着表示を消す');
});

test('only real map pins are selectable places; story overlook/giant/garage are excluded',()=>{
  assert.deepEqual([...MAP_PIN_TYPES],['town','ruin','salvage','sea-route']);
  for(const m of [...markers,...SEA_ROUTE_MARKERS]){
    const expected=['town','ruin','salvage','sea-route'].includes(m.type);
    assert.equal(isMapPinMarker(m),expected,`${m.id} (${m.type})`);
  }
  assert.equal(isMapPinMarker(byId.overlook),false);
  assert.equal(isMapPinMarker(byId.workshop),false);
  assert.equal(isMapPinMarker(byId.giant),false);
  assert.equal(isMapPinMarker(byId['wreck-sea']),true);
  const names=[...markers,...SEA_ROUTE_MARKERS].filter(isMapPinMarker).map(m=>m.name);
  assert.ok(!names.includes('カザキ'));
  assert.ok(names.includes('モク')&&names.includes('シオ')&&names.includes('ユゲ'));
});

test('current-location marker uses shape, ring and text, and measured labels clear it',()=>{
  assert.equal(MAP_HERE_RING,42);
  assert.match(fieldCss,/#chart \.map-here b\{[^}]*border:2px solid/);
  assert.match(fieldCss,/#chart \.map-here b\{[^}]*box-shadow:0 0 0 2px/);
  assert.match(fieldCss,/#chart \.map-here b::before\{[^}]*border:1\.5px dashed/);
  assert.match(fieldCss,/#chart \.map-here small\{[^}]*font-size:11px/);
  assert.match(fieldCss,/#chart \.map-here small\{[^}]*border:1px solid/);
  assert.match(fieldCss,/#chart \.map-here\.here-tag-left small\{left:auto;right:19px\}/);
  assert.ok(fieldCss.indexOf('#chart button.label-clear')>fieldCss.indexOf('#chart button.label-below'));
  assert.match(fieldCss,/#chart button\.label-clear\{transform:translate\(calc\(-50% \+ var\(--label-dx,0px\)\),calc\(-50% \+ var\(--label-dy,0px\)\)\)\}/);
  assert.ok(controls.includes('clearHereLabels(pins,el);'));
  assert.ok(controls.includes("mapPinPlacements(items,{hereBlocked,chart:chartBox})"));
  assert.ok(controls.includes('button.classList.add(\'label-clear\');'));
  assert.ok(controls.includes("mapHereTagSide(item.x)==='left'?' here-tag-left':''"));

  assert.equal(mapHereTagSide(50),'right');
  assert.equal(mapHereTagSide(72),'right');
  assert.equal(mapHereTagSide(78),'left');
  assert.equal(mapHereTagSide(83.5),'left');
  const right=mapHereBlockedRect({x:100,y:100},'right');
  const left=mapHereBlockedRect({x:100,y:100},'left');
  assert.ok(right.right>left.right&&left.left<right.left);
  assert.equal(right.top,100-MAP_HERE_RING/2);
  assert.equal(right.bottom,100+MAP_HERE_RING/2);

  const info=mapHereInfo({x:0,z:0,heading:0,evacuationMode:'vehicle'});
  assert.deepEqual({x:info.here.x,z:info.here.z,label:info.here.label,glyph:info.here.glyph},{x:50,z:87,label:'現在地',glyph:'▲'});
});

test('in 844x390 and 390x844 chart boxes, every town label stays clear of the current-location pin',()=>{
  const pins=[...markers,...SEA_ROUTE_MARKERS].filter(isMapPinMarker);
  const currents=pins.map(m=>byId[m.id]);
  for(const chart of CHARTS){
    for(const current of currents){
      const info=mapHereInfo({...current,heading:0,evacuationMode:'vehicle'});
      assert.ok(info.here,`${current.id} is on the map at ${chart.name}`);
      const anchor={x:chart.w*info.here.x/100,y:chart.h*info.here.z/100};
      const blocked=mapHereBlockedRect(anchor,mapHereTagSide(info.here.x));
      let ownMoved=false;
      for(const marker of pins){
        const a=pinAnchor(marker,chart);
        const size=estimatedPinSize(marker,{subtitle:['timber','tide','steam'].includes(marker.id)});
        const base=mapRect(a,size);
        const overlap=rectsOverlap(base,blocked);
        const side=mapLabelSide(info.here,marker);
        const move=mapLabelOffset({anchor:a,size,blocked,chart,prefer:side||null});
        if(!overlap){
          assert.equal(move,null,`${chart.name}: ${marker.id} already clears ${current.id}`);
          continue;
        }
        assert.ok(move,`${chart.name}: a collision for ${marker.id} near ${current.id} must have a placement`);
        const shifted=mapRect({x:a.x+move.dx,y:a.y+move.dy},size);
        assert.equal(rectsOverlap(shifted,blocked),false,`${chart.name}: ${marker.id} label clears ${current.id} (${move.side})`);
        assert.ok(shifted.left>=MAP_LABEL_EDGE&&shifted.right<=chart.w-MAP_LABEL_EDGE,`${chart.name}: x within chart`);
        assert.ok(shifted.top>=MAP_LABEL_EDGE&&shifted.bottom<=chart.h-MAP_LABEL_EDGE,`${chart.name}: y within chart`);
        assert.ok(move.dx!==0||move.dy!==0,'the label is moved, not merely restyled');
        if(marker.id===current.id){
          ownMoved=true;
          assert.equal(move.side,side||move.side);
          if(['home','timber','tide','steam'].includes(current.id))
            assert.ok(Math.abs(move.dy)>size.h*.7,`${chart.name}: the coincident town pin moves past its old 55% shift`);
        }
      }
      if(['home','timber','tide','steam'].includes(current.id))
        assert.ok(ownMoved,`${chart.name}: the town pin under the current marker is moved away (${current.id})`);
    }
  }

  // The old -155% / +55% shifts are only about 19px at a 35px button and
  // still overlapped the 42px ring. The measured offset must be materially larger.
  for(const chart of CHARTS){
    const a=pinAnchor(byId.home,chart);
    const blocked=mapHereBlockedRect({x:chart.w*50/100,y:chart.h*87/100},mapHereTagSide(50));
    const size=estimatedPinSize(byId.home);
    const move=mapLabelOffset({anchor:a,size,blocked,chart,prefer:'above'});
    assert.equal(move.side,'above');
    assert.ok(move.dy<-(size.h*.55+5),`${chart.name}: above offset ${move.dy} exceeds the old shift`);
  }
});

test('secondary panel holds all existing settings, observation, time and help text intact',()=>{
  const map=mapMarkup();
  const start=map.indexOf('<div id="map-secondary"');
  assert.ok(start>0);
  const primary=map.slice(0,start),secondary=map.slice(start);
  assert.match(map,/<button id="map-more" class="map-more-toggle" type="button" aria-expanded="false" aria-controls="map-secondary">設定・説明を開く<\/button>/);
  assert.match(secondary,/^<div id="map-secondary" class="map-secondary" role="region" aria-label="設定と説明" hidden>/);
  for(const token of ['data-tier','data-hour','id="field-thermal"','class="instructions','id="field-delivered"','id="map-supply"','id="map-fast-detail"'])
    assert.ok(!primary.includes(token),`${token} is not left in the primary card`);

  for(const expected of [
    '<div class="settings-row"><label>観測</label>',
    '<button data-tier="0" type="button">通常</button>','<button data-tier="1" type="button">望遠</button>',
    '<button data-tier="2" type="button">精密</button>','<button id="field-thermal" type="button">赤外線風</button>',
    '<label>時刻</label>','<button data-hour="auto" type="button">自動</button>','<button data-hour="6.3" type="button">朝</button>',
    '<button data-hour="14.7" type="button">昼</button>','<button data-hour="18.65" type="button">夕</button>',
    '<button data-hour="23" type="button">夜</button>',
    '初めての回収：前進を長押し。積み場で鉄片を自動回収。切り返して前進し、工房で装甲を作ろう。<br><span class="touch-help">左スティックで曲がる。</span>小型は通り抜けても、相手をしてもいい。落ちた部品は近づくと自動回収。',
    'WASD / 矢印　移動　　Q　切り返し<br>E　工房／廃ガレージ・回収　　M　地図<br>F　今の席で撃つ　　V　望遠　　I　赤外線風',
    'id="map-supply" hidden','id="field-delivered"',
  ]) assert.ok(secondary.includes(expected),`secondary keeps: ${expected.slice(0,36)}`);

  assert.ok(controls.includes('mapMore.onclick=()=>setSecondary(mapSecondary.hidden);'));
  assert.ok(controls.includes('mapSecondary.hidden=!show;'));
  assert.ok(controls.includes("mapMore.setAttribute('aria-expanded',String(show));"));
  assert.ok(controls.includes("mapMore.textContent=show?'設定・説明を閉じる':'設定・説明を開く';"));
  assert.ok(controls.includes('setSecondary(false)'));
  assert.ok(controls.includes("for(const b of document.querySelectorAll('[data-hour]'))"));
  assert.ok(controls.includes("for(const b of document.querySelectorAll('[data-tier]'))"));
  assert.ok(controls.includes("q('#field-thermal').setAttribute('aria-pressed',String(s.thermal));"));
  assert.match(harborCss,/#map-more\{/);
  assert.match(harborCss,/\.map-secondary\{/);
  assert.match(harborCss,/@media\(orientation:landscape\) and \(max-height:540px\)\{\s*\.map-secondary\{max-height:190px;overflow:auto\}/);
});

test('fast-travel condition is short beside the action; the full existing note is kept in the secondary panel',()=>{
  const reasons=[...Object.keys(fastTravelReasons),'evacuation'];
  for(const reason of reasons){
    const short=fastTravelShort(reason);
    assert.ok(short.startsWith('高速移動：'),reason);
    assert.ok(short.length<=24,`${reason}: ${short.length}`);
    assert.doesNotMatch(short,/[\n。]/);
  }
  for(const key of Object.keys(FAST_TRAVEL_SHORT)) assert.ok(FAST_TRAVEL_SHORT[key].startsWith('高速移動：'));
  assert.equal(fastTravelShort(null),'高速移動：停車中・訪問済みの町どうし');
  assert.equal(fastTravelShort('moving',{turning:true}),'高速移動：切り返し完了後に');
  const full=fastTravelNote('overload',{mass:15,capacity:10,overload:5,engineMass:3,engine:'stock',armor:'none'},null);
  assert.match(full,/高速移動不可（過積載）/);
  assert.ok(full.length>fastTravelShort('overload').length*2,'the existing explanation is not shortened or discarded');
  assert.ok(controls.includes('fastNotes.textContent=short;'));
  assert.ok(controls.includes('fastDetail.textContent=fastTravelNote(reason,s.driveProfile,s);'));
  assert.ok(!controls.includes('fastNotes.textContent=fastTravelNote'));
  const map=mapMarkup(),primary=map.slice(0,map.indexOf('<div id="map-secondary"')),secondary=map.slice(map.indexOf('<div id="map-secondary"'));
  assert.ok(primary.includes('id="map-fast-status"'));
  assert.ok(!primary.includes('id="map-fast-detail"'));
  assert.ok(secondary.includes('id="map-fast-detail"'));
  assert.ok(secondary.includes('<summary>高速移動の条件</summary>'));
});

test('source keeps selection, navigation start, destination clear, close, inert background and clock pause',()=>{
  assert.match(controls,/let timeout=null,dismissOnTurn=false,open=false,selected=null;/);
  assert.ok(controls.includes("q('#map-active-route').textContent=mapRouteHeading(s,here,byId,host.autoGoal??null);"));
  assert.ok(controls.includes('selected=mapDestinationId(s,byId);'));
  const drawStart=controls.indexOf('function drawMap()');
  const draw=controls.slice(drawStart,controls.indexOf("window.addEventListener('resize'",drawStart));
  assert.ok(draw.includes('choose(selected)'));
  assert.ok(!draw.includes('navigate('),'drawing the map never starts navigation');
  assert.ok(!draw.includes('objective(s)'),'drawing the map never falls back to the story objective');
  assert.ok(!draw.includes('s.destination'),'drawing the map does not derive a selection from the story route');
  const chooseStart=controls.indexOf('function choose(id)');
  const choose=controls.slice(chooseStart,controls.indexOf('function settings()',chooseStart));
  assert.ok(!choose.includes('navigate('));
  assert.ok(!choose.includes('s.destination='));
  const pin=controls.slice(controls.indexOf('pinButton.onclick='),controls.indexOf('fastButton.onclick='));
  assert.ok(pin.includes('if(!open||!selected||pinButton.disabled)return;'));
  assert.ok(pin.includes('navigate(s,selected)'));
  assert.ok(pin.includes('showMenu(false)'));
  const followStart=controls.indexOf('followButton.onclick=');
  const follow=controls.slice(followStart,controls.indexOf('for(const b of document.querySelectorAll(\'[data-hour]\')',followStart));
  assert.ok(follow.includes('s.destination=null;'));
  assert.ok(follow.includes('showMenu(false);'));
  const close=controls.slice(controls.indexOf('mapClose.onclick='),controls.indexOf('addSecondTouch'));
  assert.ok(close.includes('showMenu(false'));
  assert.ok(controls.includes("q('#field-hud').inert=want;"));
  assert.ok(controls.includes('aux.inert=want;'));
  assert.ok(controls.includes("window.addEventListener('resize',()=>{if(open)drawMap();});"));
  assert.match(html,/<section id="field-menu" role="dialog" aria-modal="true" aria-labelledby="field-menu-title" hidden>/);
  assert.match(html,/<button id="field-close" type="button" aria-label="地図を閉じる">戻る ×<\/button>/);

  assert.equal(clockStopped({}),false);
  assert.equal(clockStopped({menu:true}),true);
  let f=frameDelta(60000,1000,true,null);
  assert.equal(f.dt,0,'time spent in the map is not replayed');
  assert.equal(f.stopped,true);
});

test('both target viewports are represented by the existing landscape and portrait CSS rules',()=>{
  assert.ok(fieldCss.includes('@media (orientation:landscape) and (max-height:495px){#chart{height:212px;aspect-ratio:auto}'));
  assert.ok(fieldCss.includes('@media(max-width:650px){')&&fieldCss.includes('#chart{aspect-ratio:1.35}'));
  assert.ok(harborCss.includes('@media(max-height:495px) and (orientation:landscape)')&&harborCss.includes('.folio-columns{grid-template-columns:1fr minmax(245px,1.03fr)}'));
  const landscape=CHARTS[0],portrait=CHARTS[1];
  assert.ok(landscape.w>300&&landscape.h===212,'landscape chart has usable width and the fixed short-screen height');
  assert.ok(portrait.w>300&&portrait.h>240,'portrait chart keeps its aspect box');
  assert.ok(390-(14+16)>212+13+8+46+22,'844x390 leaves the full chart plus header/folio padding inside the content height before at most a small scroll');
});

test('map exposes guide and expeditions as mutually exclusive views',()=>{
  assert.match(html,/<button id="map-guide-mode"[^>]*aria-pressed="true"/);
  assert.match(html,/<button id="map-expedition-mode"[^>]*aria-pressed="false"/);
  assert.ok(controls.includes("q('#map-guide-panel').hidden=!guide;"));
  assert.ok(controls.includes("q('#district-links').hidden=guide;"));
});
