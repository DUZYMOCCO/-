import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_NODES, getLocationScene } from '../js/story.js';
import { STORY_PORTRAIT_FILES, showStorySpeaker, storyPortraitUrl } from '../js/story-portrait.js';

function visual() {
  const pending = new Map();
  const fakeElement = () => {
    const classes = new Set();
    return { classList: { add:x=>classes.add(x), remove:x=>classes.delete(x), contains:x=>classes.has(x) } };
  };
  const seal=fakeElement();
  const img=Object.assign(fakeElement(),{
    complete:false, naturalWidth:0,
    removeAttribute(key){delete this[key];},
    decode(){return new Promise((ok,fail)=>pending.set(this.src,{ok,fail}));},
  });
  return {img,seal,pending};
}
const hidden = element => element.classList.contains('oboro-hidden');
const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('all five new portraits name existing story speakers, not incidental mentions or mystery figures',()=>{
  const actual=new Set();
  for(const node of MAP_NODES)for(const tod of ['day','night']){
    const scene=getLocationScene(node.id,tod,{story:{flags:{furnacePurified:true,mioConfessed:true}}});
    for(const line of [...scene.lines,...scene.actions.flatMap(a=>a.resultLines||[])])actual.add(line.speaker);
  }
  const labels=Object.keys(STORY_PORTRAIT_FILES);
  assert.equal(labels.length,5);
  for(const name of labels){
    assert.ok(actual.has(name),name);
    assert.equal(storyPortraitUrl(name), './oboro-risshi/assets/portraits/'+STORY_PORTRAIT_FILES[name]);
  }
  assert.equal(new Set(labels.map(storyPortraitUrl)).size,5);
  for(const s of ['影','主人公','源太','白川 澪','町人の影','__proto__','constructor',null])
    assert.equal(storyPortraitUrl(s),null);
});

test('dialogue uses the current name and seal, even when old decodes settle out of order',async()=>{
  const {img,seal,pending}=visual();
  const a = storyPortraitUrl('町の古老'), b = storyPortraitUrl('町人');
  showStorySpeaker(img,seal,{url:a,glyph:'老'});
  assert.ok(hidden(img));assert.ok(!hidden(seal)); assert.equal(seal.textContent,'老');
  showStorySpeaker(img,seal,{url:b,glyph:'民'});
  pending.get(a).ok(); await turn();
  assert.ok(hidden(img));assert.ok(!hidden(seal));assert.equal(seal.textContent,'民');
  pending.get(b).ok(); await turn();
  assert.ok(!hidden(img));assert.ok(hidden(seal));assert.equal(img.src,b);
});

test('missing image or unknown identity shows only the current seal',async()=>{
  const {img,seal,pending}=visual();
  const url=storyPortraitUrl('古参鍛冶');
  showStorySpeaker(img,seal,{url,glyph:'鉄'});
  pending.get(url).fail();await turn();
  assert.ok(hidden(img));assert.ok(!hidden(seal));assert.equal(seal.textContent,'鉄');
  showStorySpeaker(img,seal,{url,glyph:'鉄'});
  showStorySpeaker(img,seal,{url:null,glyph:'影'});
  pending.get(url).ok();await turn();
  assert.ok(hidden(img));assert.ok(!hidden(seal));assert.equal(seal.textContent,'影');assert.equal(img.src,undefined);
});

test('an already loaded authoritative portrait shows immediately',()=>{
  const {img,seal}=visual();
  img.complete=true;img.naturalWidth=256;
  showStorySpeaker(img,seal,{url:'./portrait-toudou.jpg',glyph:'人'});
  assert.ok(!hidden(img));assert.ok(hidden(seal));
});
