import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSalvageSound,SOUND_VOICE_LIMIT} from './scavenge-sound.js';

// Minimal Web Audio stand-in: records every one-shot node created on the
// existing unlocked context. Sources only leave the active set via onended.
function fakeAudio(){
  const created=[],filters=[],gains=[],contexts=[];
  const param=value=>({
    value,events:[],
    setValueAtTime(v,t){this.value=v;this.events.push({type:'set',value:v,time:t});},
    exponentialRampToValueAtTime(v,t){this.events.push({type:'ramp',value:v,time:t});this.value=v;}
  });
  class FakeAudioContext{
    constructor(){
      this.state='running';this.currentTime=0;this.sampleRate=8000;this.destination={};contexts.push(this);
    }
    createOscillator(){
      const n={kind:'osc',type:'sine',frequency:param(440),onended:null,
        connect:t=>t,disconnect(){},start(t=0){this.startTime=t;},stop(t=0){this.stopTime=t;}};
      created.push(n);return n;
    }
    createGain(){
      const n={gain:param(1),connect:t=>t,disconnect(){}};
      gains.push(n);return n;
    }
    createBiquadFilter(){
      const n={type:'lowpass',frequency:param(350),Q:param(1),connect:t=>t,disconnect(){}};
      filters.push(n);return n;
    }
    createBuffer(channels,length){
      return {channels,length,sampleRate:this.sampleRate,getChannelData:()=>new Float32Array(length)};
    }
    createBufferSource(){
      const n={kind:'buffer',buffer:null,playbackRate:param(1),onended:null,
        connect:t=>t,disconnect(){},start(t=0){this.startTime=t;},stop(t=0){this.stopTime=t;}};
      created.push(n);return n;
    }
    resume(){this.state='running';return Promise.resolve();}
    close(){this.state='closed';return Promise.resolve();}
  }
  return {FakeAudioContext,created,filters,gains,contexts};
}

function withFakeAudio(run){
  const previous={AudioContext:globalThis.AudioContext,webkitAudioContext:globalThis.webkitAudioContext};
  const fake=fakeAudio();
  globalThis.AudioContext=fake.FakeAudioContext;
  delete globalThis.webkitAudioContext;
  try{return run(fake);}
  finally{
    for(const key of ['AudioContext','webkitAudioContext']){
      if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];
    }
  }
}

const sources=fake=>fake.created.filter(n=>n.kind==='osc'||n.kind==='buffer');
const describe=kind=>withFakeAudio(fake=>{
    const sound=createSalvageSound();
    sound.unlock();
    sound.breakProp(kind);
    const noiseSource=fake.created.find(n=>n.kind==='buffer');
    const oscillators=fake.created.filter(n=>n.kind==='osc');
    const tones=oscillators.map(n=>{
      const set=n.frequency.events.find(e=>e.type==='set');
      const ramp=n.frequency.events.find(e=>e.type==='ramp');
      return {type:n.type,hz:set.value,to:ramp.value,dur:+(ramp.time-set.time).toFixed(6)};
    }).sort((a,b)=>b.hz-a.hz);
    return {
      noise:{
        seconds:noiseSource.buffer.length/noiseSource.buffer.sampleRate,
        rate:noiseSource.playbackRate.value,
        band:fake.filters[0].frequency.value,
        q:fake.filters[0].Q.value,
        level:fake.gains[0].gain.value
      },
      tones,
      sources:sources(fake),
      filter:fake.filters[0]
    };
});

test('wood, metal and stone create distinct finite one-shot break recipes',()=>{
  const wood=describe('wood'),metal=describe('metal'),stone=describe('stone');
  const all={wood,metal,stone};
  for(const [kind,data] of Object.entries(all)){
    assert.equal(data.sources.filter(n=>n.kind==='buffer').length,1,kind+' has one noise layer');
    assert.ok(data.sources.filter(n=>n.kind==='osc').length>=3,kind+' has at least three tonal layers');
    assert.equal(data.noise.seconds>0&&data.noise.seconds<=.5,true,kind+' noise is finite');
    for(const tone of data.tones)assert.ok(tone.dur>0&&tone.dur<=.4,kind+' tone is a short one-shot');
    assert.equal(data.filter.type,'bandpass');
  }
  const signatures=['wood','metal','stone'].map(kind=>JSON.stringify(all[kind]));
  assert.equal(new Set(signatures).size,3,'all three material signatures differ');
  // Material character: dry short wood, long bright metal ring, low gritty stone.
  assert.ok(wood.tones.every(t=>t.dur<.15));
  assert.ok(metal.tones.some(t=>t.type==='square'));
  assert.ok(Math.max(...metal.tones.map(t=>t.dur))>=.3);
  assert.ok(wood.noise.seconds<metal.noise.seconds);
  assert.ok(stone.noise.band<700);
  assert.ok(stone.noise.band<wood.noise.band&&stone.noise.band<metal.noise.band);
  assert.ok(Math.min(...stone.tones.map(t=>t.hz))<100);
});

test('overlapping breaks share one bounded active-voice ceiling and recover',()=>{
  withFakeAudio(fake=>{
    const sound=createSalvageSound();
    sound.unlock();
    const kinds=['wood','metal','stone'];
    for(let i=0;i<40;i++)sound.breakProp(kinds[i%3]);
    const active=sources(fake);
    assert.ok(active.length<=SOUND_VOICE_LIMIT,'never exceeds the shared ceiling');
    assert.equal(active.length,SOUND_VOICE_LIMIT,'reaches but does not pass the ceiling');
    const before=fake.created.length;
    sound.breakProp('metal');
    assert.equal(fake.created.length,before,'a call at the ceiling creates no nodes');
    const finished=new Set();
    for(const node of active){node.onended?.();finished.add(node);}
    const live=()=>sources(fake).filter(n=>!finished.has(n));
    assert.equal(live().length,0,'finished voices release capacity');
    sound.breakProp('stone');
    assert.equal(fake.created.length,before+4);
    assert.equal(live().length,4);
  });
});

test('crunch shares the ceiling and mute or suspended audio stays silent',()=>{
  withFakeAudio(fake=>{
    const sound=createSalvageSound();
    sound.unlock();
    for(let i=0;i<4;i++)sound.breakProp('wood');
    assert.equal(sources(fake).length,16);
    sound.crunch('rail');
    assert.equal(sources(fake).length,SOUND_VOICE_LIMIT,'crunch cannot add a source past the ceiling');
    for(const node of sources(fake))node.onended?.();

    const mutedAt=fake.created.length;
    sound.toggle();
    sound.breakProp('wood');
    sound.crunch('rail');
    sound.impact(true);
    assert.equal(fake.created.length,mutedAt,'mute gate silences breaks and existing cues');
    sound.toggle();
    assert.equal(fake.created.length,mutedAt,'unmute alone creates no cue');

    const context=fake.contexts[0];
    context.state='suspended';
    const suspendedAt=fake.created.length;
    sound.breakProp('stone');
    sound.crunch('metal');
    assert.equal(fake.created.length,suspendedAt,'suspended context stays silent');
    context.state='running';
    sound.breakProp('wood');
    assert.equal(fake.created.length,suspendedAt+4,'running context resumes the same cue path');
    sound.dispose();
    assert.equal(context.state,'closed');
  });
});
