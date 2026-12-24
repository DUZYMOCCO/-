// Private twilight-water prototype checks. Read-only source checks plus pure
// gauge / sun-vector maths; no browser, no WebGL context, no extra packages.
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import * as T from './vendor/three.module.min.js';
import {twilightGauge,sunVectorAt,twilightSunVectorAt,lowerTwilightSun} from './material.js';
import {lightingAt} from './observation.js';

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const text=rel=>readFileSync(path.join(ROOT,rel),'utf8');
const src=text('material.js');
const count=(s,re)=>(s.match(re)||[]).length;
const shaderOf=name=>{
  const head='const '+name+'=common+`';
  const start=src.indexOf(head);assert.ok(start>=0,name+' template is present');
  const body=start+head.length,end=src.indexOf('\n`;',body);
  assert.ok(end>body,name+' template is closed');return src.slice(body,end);
};
function blockAfter(source,needle){
  const start=source.indexOf(needle);assert.ok(start>=0,'missing '+needle);
  const open=source.indexOf('{',start);let depth=0;
  for(let i=open;i<source.length;i++){
    if(source[i]==='{')depth++;
    else if(source[i]==='}'&&--depth===0)return {start:open,end:i,body:source.slice(open+1,i)};
  }
  assert.fail('unclosed '+needle);
}
const skyF=shaderOf('skyF'),terrainF=shaderOf('terrainF'),paintF=shaderOf('paintF');
const skyBlock=blockAfter(skyF,'if(tideDawn+tideDusk>.0001){');
const poolBlock=blockAfter(terrainF,'if(pool>.01){');
const waterBlock=blockAfter(poolBlock.body,'if(tideDawn+tideDusk>.0001){');
// The field's travel state owns fixedHour; other scenes' day records do not.
const field=(hour,extra={})=>({hour,time:0,thermal:false,fixedHour:hour,x:0,z:0,...extra});

test('full day 11-14, full night 22-03 and the thermal view stay on the baseline path',()=>{
  for(const h of [11,11.5,12,12.5,13,13.5,14]){
    const g=twilightGauge(field(h));
    assert.equal(g.dawn,0,`dawn at ${h}`);assert.equal(g.dusk,0,`dusk at ${h}`);
    assert.equal(lightingAt(h).day,1);assert.equal(lightingAt(h).twilight,0);
  }
  for(const h of [22,22.5,23,23.5,0,.5,1,1.5,2,2.5,3]){
    const g=twilightGauge(field(h));
    assert.equal(g.dawn,0,`dawn at ${h}`);assert.equal(g.dusk,0,`dusk at ${h}`);
    assert.equal(lightingAt(h).day,0);
  }
  for(const h of [6.3,18.65]){
    const g=twilightGauge(field(h,{thermal:true}));
    assert.equal(g.dawn,0);assert.equal(g.dusk,0);
  }
  // The open-basin runtime keeps its own day record without fixedHour.
  for(const h of [6.3,18.65]){
    const g=twilightGauge({hour:h,time:0,thermal:false,day:lightingAt(h).day});
    assert.equal(g.dawn,0);assert.equal(g.dusk,0);
  }
  for(const s of [undefined,null,{}]){
    assert.deepEqual(twilightGauge(s),{dawn:0,dusk:0});
  }
});

test('morning and evening share one curve, and the glow exists only before dark',()=>{
  const m=twilightGauge(field(6.3)),e=twilightGauge(field(18.65));
  assert.ok(m.dawn>.8&&m.dusk===0,'morning weight');
  assert.ok(e.dusk>.8&&e.dawn===0,'evening weight');
  assert.ok(Math.abs(m.dawn-e.dusk)<.02,'same peak curve');
  for(const h of [5.3,5.34,7.2,17.1,20.1,20.2])assert.deepEqual(twilightGauge(field(h)),{dawn:0,dusk:0},`edge ${h}`);
  // As the day fades below the fade-in floor the prototype is already gone.
  for(let h=19.8;h<=20.2;h+=.005){
    const g=twilightGauge(field(h));
    if(lightingAt(h).day<=.035)assert.equal(g.dusk,0,`late dusk ${h}`);
  }
  for(let h=5.3;h<=5.7;h+=.005){
    const g=twilightGauge(field(h));
    if(lightingAt(h).day<=.035)assert.equal(g.dawn,0,`early dawn ${h}`);
  }
});

test('the curve moves smoothly frame to frame at the unchanged clock speed',()=>{
  const dh=(1/60)*24/900;
  let previous=twilightGauge(field(0)),maxStep=0;
  for(let i=1;i<=24*900*60;i++){
    const g=twilightGauge(field((i*dh)%24));
    maxStep=Math.max(maxStep,Math.abs(g.dawn-previous.dawn),Math.abs(g.dusk-previous.dusk),
      Math.abs(g.dawn+g.dusk-(previous.dawn+previous.dusk)));
    previous=g;
  }
  assert.ok(maxStep<.004,`frame step ${maxStep}`);
  // The solar vector turns continuously through the full cycle.
  const a=new T.Vector3(),b=new T.Vector3();let minDot=1;
  sunVectorAt(0,a);
  for(let i=1;i<=24*900*60;i++){sunVectorAt((i*dh)%24,b);minDot=Math.min(minDot,a.dot(b));a.copy(b);}
  assert.ok(minDot>.9999,`solar turn ${minDot}`);
});

test('one sun vector is shared by sky and water, reversed between morning and evening',()=>{
  const dawn=sunVectorAt(6.3,new T.Vector3()),dusk=sunVectorAt(18.65,new T.Vector3()),noon=sunVectorAt(12,new T.Vector3());
  assert.ok(dawn.x>.85,'morning sun sits east (+X)');
  assert.ok(dusk.x<-.85,'evening sun sits west (-X)');
  assert.ok(Math.abs(dawn.x+dusk.x)<.15,'horizontal positions are reversed');
  assert.ok(Math.abs(noon.x)<1e-9,'noon sun has no horizontal side');
  assert.ok(Math.abs(dawn.length()-1)<1e-9&&Math.abs(dusk.length()-1)<1e-9);
  // Refactor regression: identical to the previous inline formula at every hour.
  for(let h=0;h<=24;h+=.137){
    const theta=(h-12)*Math.PI/12;
    const ref=new T.Vector3(-Math.sin(theta),.29+.59*Math.max(0,Math.cos(theta)),.26+.4*Math.cos(theta)).normalize();
    const got=sunVectorAt(h,new T.Vector3());
    assert.ok(ref.distanceTo(got)<1e-12,`sun vector at ${h}`);
  }
  assert.ok(skyBlock.body.includes('sunVector.x')&&skyBlock.body.includes('sunVector.z'));
  assert.ok(waterBlock.body.includes('sunVector.xz'));
  assert.equal(count(src,/uniform vec3 sunVector/g),1,'still one solar uniform');
  assert.ok(src.includes('sunVectorAt(hour,dir);'));
});

test('the water layer lives only inside the existing pool mask; land, rock and vehicle paths are untouched',()=>{
  assert.ok(poolBlock.body.includes('c=mix(c,water*occ,pool*.94);'));
  const inside=count(poolBlock.body,/tideDawn|tideDusk/g),all=count(terrainF,/tideDawn|tideDusk/g);
  assert.ok(inside>0);assert.equal(inside,all,'no prototype token outside the pool branch');
  assert.equal(count(paintF,/tideDawn|tideDusk/g),0,'paint shader (rocks, wrecks, vehicle) has no prototype');
  assert.ok(poolBlock.body.indexOf('if(tideDawn+tideDusk>.0001){')<poolBlock.body.indexOf('c=mix(c,water*occ,pool*.94);'));
  for(const keep of [
    'float silt=mask.y+.52*(mid.g-.5)+.18*(cut.r-.53);',
    'float wet=smoothstep(.26,.49,silt);',
    'float pool=clamp(max(wet,rut*road*.89),0.,1.);',
    'vec3 c=soil*illumination(n)*occ;',
    'float glint=pow(sat(dot(reflect(-eye,waterNormal),sunVector)),68.);',
    'water+=sunColor*glint*.92;water*=.93+.2*(wave-.45);',
    'if(thermal>.5)c=vec3(.134,.319,.327)*(.2+.65*dot(c,vec3(.315,.52,.165))+.09*micro+.052*road)*occ;',
    'gl_FragColor=vec4(haze(c,dist,wp.y),1.);',
  ])assert.ok(terrainF.includes(keep),keep);
  // Every new write to the water colour is weighted; the guard is uniform-only.
  const writes=waterBlock.body.split('\n').filter(l=>/^\s*(water\+=|water=mix\(water)/.test(l));
  assert.ok(writes.length>=5);
  for(const l of writes)assert.ok(/tideDawn|tideDusk/.test(l),l);
  assert.ok(!/(gl_FragColor|haze\(|soil\*|illumination\()/.test(waterBlock.body),'prototype never writes land colour');
});

test('the sky layer sits before the star / night-paint path and the baseline sky stays verbatim',()=>{
  const nightAt=skyF.indexOf('if(daylight<.36&&thermal<.5&&nightPaintReady>.5&&a>.012){');
  assert.ok(skyBlock.end<nightAt,'bands precede the painted night sky');
  const skyRegion=skyF.slice(0,skyBlock.end+1); // guard line + block body
  assert.equal(count(skyF,/tideDawn|tideDusk/g),count(skyRegion,/tideDawn|tideDusk/g));
  for(const keep of [
    'vec3 col=mix(skyLow,skyTop,pow(sat(a*2.96),.70));',
    'col+=sunColor*(pow(sun,7.)*.09+pow(sun,86.)*.35+pow(sun,940.)*.78)*(.94-.67*cover);',
    'float disk=smoothstep(.99974,.99987,sun);',
    'col=mix(col,vec3(1.2,1.1,.94),disk*(.87-.72*cover)*daylight);',
    'if(daylight<.36&&thermal<.5&&nightPaintReady>.5&&a>.012){',
    'vec3 paint=texture2D(nightPaint,vec2(domeUV.x,(1.-domeUV.y)*2.)).rgb;',
    'col+=paint*paint*night*(1.-cover*.62)*1.07;',
    'col+=step(.9977,star)*light*(1.-cover)*.26;',
  ])assert.ok(skyF.includes(keep),keep);
  const writes=skyBlock.body.split('\n').filter(l=>/^\s*col(\+=|=)/.test(l));
  assert.ok(writes.length>=6);
  for(const l of writes)assert.ok(/tideDawn|tideDusk/.test(l),l);
  assert.ok(!/(nightPaint|gl_FragColor|haze\()/.test(skyBlock.body));
});

test('no extra draw, light, target, asset, post-process or audio enters the field material',()=>{
  assert.equal(count(src,/new T\.Mesh\(/g),1,'only the existing sky dome mesh');
  assert.equal(count(src,/new T\.DirectionalLight\(/g),1);
  assert.equal(count(src,/new T\.HemisphereLight\(/g),1);
  assert.equal(count(src,/(PointLight|SpotLight|RectAreaLight|WebGLRenderTarget|EffectComposer|ShaderPass|AudioContext|AudioLoader|new Audio|createGain)/g),0);
  assert.equal(count(src,/new T\.TextureLoader\(\)/g),1,'only the existing local night sky asset');
  assert.equal(count(src,/painted-night-sky\.webp/g),1);
  assert.equal(count(src,/new T\.ShaderMaterial\(/g),1);
  assert.ok(src.includes('scene.add(hemi,sun);'));
  assert.ok(src.includes('sky.renderOrder=-500;scene.add(sky);'));
  assert.ok(src.includes('twilight:wrap(0),tideDawn:wrap(0),tideDusk:wrap(0)'));
});

test('gauge wiring, lightingAt bands and the existing clock/terrain modules are unchanged',()=>{
  assert.ok(src.includes('const tide=twilightGauge(s);'));
  assert.ok(src.includes('uniforms.tideDawn.value=tide.dawn;uniforms.tideDusk.value=tide.dusk;'));
  const obs=text('observation.js');
  assert.ok(obs.includes('const day=h<5.3||h>=20.2?0:h<7.2?smooth((h-5.3)/1.9):h<17.1?1:1-smooth((h-17.1)/3.1);'));
  const travel=text('travel.js');
  assert.ok(travel.includes('s.time+=dt;s.hour=s.fixedHour??((s.hour+dt*24/900)%24);s.day=lightingAt(s.hour).day;'));
  assert.ok(lightingAt(6.3).twilight>.99&&lightingAt(18.65).twilight>.99);
  // The prototype has no per-fragment discard / hard step that would pop.
  assert.ok(!/(discard|floor\(|fract\()/.test(skyBlock.body));
  assert.ok(!/(discard|floor\(|fract\()/.test(waterBlock.body));
});

const azimuthOf=v=>((Math.atan2(v.x,-v.z)*180/Math.PI)+360)%360;
const elevationOf=v=>Math.asin(v.y)*180/Math.PI;

test('candidate B keeps the horizontal sun direction and only lowers elevation',()=>{
  for(const [hour,lo,hi,az] of [[6.3,12.5,13,106.3],[18.65,10,11,259]]){
    const tide=twilightGauge(field(hour));
    const base=sunVectorAt(hour,new T.Vector3()),lowered=twilightSunVectorAt(hour,new T.Vector3(),tide);
    const elevation=elevationOf(lowered),heading=azimuthOf(lowered);
    assert.ok(elevation>=lo&&elevation<=hi,`${hour}: elevation ${elevation}`);
    assert.ok(heading>=az-.1&&heading<=az+.1,`${hour}: azimuth ${heading}`);
    assert.ok(Math.abs(heading-azimuthOf(base))<1e-9,`${hour}: azimuth is unchanged`);
    assert.ok(Math.abs(lowered.length()-1)<1e-9,`${hour}: unit vector`);
    assert.ok(lowered.y<base.y,`${hour}: elevation is lowered`);
    // Horizontal components keep the exact same direction (scale only).
    const h0=Math.hypot(base.x,base.z),h1=Math.hypot(lowered.x,lowered.z);
    assert.ok(Math.abs(base.x/h0-lowered.x/h1)<1e-9&&Math.abs(base.z/h0-lowered.z/h1)<1e-9);
  }
  // Peak weights reach the stated targets exactly.
  assert.ok(Math.abs(elevationOf(twilightSunVectorAt(6.25,new T.Vector3(),twilightGauge(field(6.25))))-12.55)<1e-9);
  assert.ok(Math.abs(elevationOf(twilightSunVectorAt(18.65,new T.Vector3(),twilightGauge(field(18.65))))-10.5)<1e-9);
  // Dawn and dusk still sit on opposite horizons.
  const dawn=twilightSunVectorAt(6.3,new T.Vector3(),twilightGauge(field(6.3)));
  const dusk=twilightSunVectorAt(18.65,new T.Vector3(),twilightGauge(field(18.65)));
  assert.ok(Math.abs(dawn.x+dusk.x)<.15&&dawn.x>.85&&dusk.x<-.85);
});

test('candidate B vector turns smoothly through the full clock cycle',()=>{
  const dh=(1/60)*24/900;
  let previous=twilightSunVectorAt(0,new T.Vector3(),twilightGauge(field(0))),minDot=1,maxDegStep=0;
  for(let i=1;i<=24*900*60;i++){
    const h=(i*dh)%24;
    const next=twilightSunVectorAt(h,new T.Vector3(),twilightGauge(field(h)));
    const dot=previous.dot(next);
    minDot=Math.min(minDot,dot);
    maxDegStep=Math.max(maxDegStep,Math.acos(Math.min(1,dot))*180/Math.PI);
    previous=next;
  }
  assert.ok(minDot>.999999,`candidate B frame turn ${minDot}`);
  assert.ok(maxDegStep<.05,`candidate B frame step ${maxDegStep} deg`);
});

test('candidate B returns the legacy vector for day, night, infrared and non-field scenes',()=>{
  const legacy=hour=>sunVectorAt(hour,new T.Vector3());
  const same=(hour,s)=>{const v=twilightSunVectorAt(hour,new T.Vector3(),twilightGauge(s));
    assert.ok(v.distanceTo(legacy(hour))<1e-12,`legacy vector at ${hour}`);};
  for(const h of [11,11.5,12,12.5,13,13.5,14,22,22.5,23,23.5,0,.5,1,1.5,2,2.5,3])same(h,field(h));
  for(const h of [6.3,18.65])same(h,field(h,{thermal:true}));
  for(const h of [6.3,18.65])same(h,{hour:h,time:0,thermal:false,day:lightingAt(h).day});
  for(const h of [6.3,18.65,12]){
    const out=sunVectorAt(h,new T.Vector3()),before=out.clone();
    assert.equal(lowerTwilightSun(out,{dawn:0,dusk:0}),out);
    assert.ok(out.distanceTo(before)<1e-12);
    assert.equal(lowerTwilightSun(out,undefined),out);
    assert.ok(out.distanceTo(before)<1e-12);
  }
});

test('candidate B feeds one updated vector to sky, water, shadows and the directional light',()=>{
  assert.ok(src.includes('sunVectorAt(hour,dir);lowerTwilightSun(dir,tide);'));
  assert.equal(count(src,/sunVectorAt\(hour,dir\)/g),1,'one update-site vector computation');
  assert.equal(count(src,/lowerTwilightSun\(dir,tide\)/g),1);
  assert.ok(src.includes('sun.position.copy(dir).multiplyScalar(66);'));
  const shadows=text('shadows.js');
  assert.ok(shadows.includes('const p=uniforms.sunVector.value'));
  assert.equal(count(src,/uniform vec3 sunVector/g),1,'single solar uniform');
  assert.ok(skyBlock.body.includes('sunVector.x')&&skyBlock.body.includes('sunVector.z'));
  assert.ok(waterBlock.body.includes('sunVector.xz'));
  assert.ok(poolBlock.body.includes('reflect(-eye,waterNormal),sunVector'));
  assert.ok(skyBlock.body.includes('flatSun=normalize(vec3(sunVector.x,1e-4,sunVector.z))'));
});

test('candidate B keeps the morning peach-gold core and the dusk copper, cooling only surroundings',()=>{
  const morning='vec3 paleGold=vec3(1.,.78,.42),coolBlue=vec3(.42,.47,.88);';
  assert.ok(skyBlock.body.includes(morning));
  assert.ok(waterBlock.body.includes(morning));
  // Peach-gold core lines from candidate A are unchanged.
  assert.ok(skyBlock.body.includes('col=mix(col,paleGold,sat(tideDawn*lowGold*(.52+.44*sunNear)*(1.-cover*.45)));'));
  assert.ok(skyBlock.body.includes('col+=paleGold*tideDawn*(.24*pow(sunUp,26.)+.20*pow(sunUp,140.))*(1.-cover*.55);'));
  assert.ok(waterBlock.body.includes('water+=paleGold*tideDawn*(spine*.60+thread*.30*strand)*thin*farShade*exp(-dist*.0032)*.88;'));
  // Candidate A's evening copper/amber/purple palette is untouched in both layers.
  const copper='vec3 copper=vec3(.62,.16,.055),amber=vec3(1.,.46,.12),purple=vec3(.30,.10,.45);';
  assert.equal(count(src,new RegExp(copper.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g')),2);
  assert.ok(skyBlock.body.includes(copper)&&waterBlock.body.includes(copper));
  // The cool blue-violet appears only in the morning blocks, never in dusk.
  const skyDusk=blockAfter(skyBlock.body,'if(tideDusk>.0001){');
  const waterDusk=blockAfter(waterBlock.body,'if(tideDusk>.0001){');
  assert.ok(!skyDusk.body.includes('coolBlue')&&!waterDusk.body.includes('coolBlue'));
  assert.equal(count(skyBlock.body,/coolBlue/g),2);
  assert.equal(count(waterBlock.body,/coolBlue/g),2);
  assert.ok(!src.includes('wisteria'));
});
