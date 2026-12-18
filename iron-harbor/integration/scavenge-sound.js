// Small procedural game cues: no asset downloads and no continuous sound.
export function createSalvageSound(){
  let ctx=null,last=-1;const active=new Set();let enabled=true;
  function unlock(){
    if(!enabled)return;
    if(!ctx){const C=globalThis.AudioContext??globalThis.webkitAudioContext;if(!C)return;try{ctx=new C();}catch{return;}}
    if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{});
  }
  function voice(type,hz,to,duration,level,offset=0){
    if(!enabled||ctx?.state!=='running'||active.size>=18)return;
    const t=ctx.currentTime+offset,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;
    o.frequency.setValueAtTime(hz,t);o.frequency.exponentialRampToValueAtTime(to,t+duration);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(level,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    o.connect(g).connect(ctx.destination);active.add(o);o.onended=()=>{active.delete(o);o.disconnect();g.disconnect();};
    o.start(t);o.stop(t+duration+.01);return o;
  }
  // Reuse the existing user-unlocked context and mute gate. Only the short
  // workshop cue is interrupted on blur or leave, never the field sounds.
  let ringing;
  function beat(type){
    if(ringing&&active.has(ringing))try{ringing.stop();}catch{}
    ringing=null;
    if(type==='stop'||!enabled||globalThis.document?.hidden)return;
    if(type==='start'){unlock();return;}
    if(type==='ready')ringing=voice('sine',740,640,.068,.017);
    if(type==='perfect')ringing=voice('triangle',986,1318,.137,.023);
    if(type==='strike')ringing=voice('triangle',305,167,.085,.019);
  }
  function clank(m){
    if(!ctx||ctx.currentTime-last<.068)return;
    last=ctx.currentTime;
    voice('triangle',128+80/m,69,.17,Math.min(.065,.023+m*.057));
    voice('sine',520+150/m,230,.12,.023);
  }
  function pull(){
    voice('triangle',112,372,.68,.021);voice('sine',215,710,.61,.017,.07);
    for(let i=0;i<4;i++)voice('triangle',330+i*115,117+i*20,.096,.033,.26+i*.11);
    voice('sine',720,335,.14,.034,.71);
  }
  function fire(){
    voice('triangle',173,48,.185,.066);voice('sawtooth',89,69,.047,.015);
  }
  let crushNoise=null,lastCrush=-1;
  function crunch(){
    if(!enabled||ctx?.state!=='running'||ctx.currentTime-lastCrush<.085)return;
    lastCrush=ctx.currentTime;
    voice('triangle',127,42,.17,.076);
    if(!crushNoise){
      crushNoise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.27),ctx.sampleRate);
      const a=crushNoise.getChannelData(0);
      let seed=78133;
      for(let i=0;i<a.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const u=i/a.length,crack=Math.exp(-u*33)+.54*Math.exp(-Math.abs(u-.28)*32)+.24*Math.exp(-Math.abs(u-.58)*30);
        a[i]=(seed/2147483648-1)*crack;
      }
    }
    const source=ctx.createBufferSource(),band=ctx.createBiquadFilter(),g=ctx.createGain();
    source.buffer=crushNoise;band.type='bandpass';band.frequency.value=1650;band.Q.value=.53;
    g.gain.value=.15;source.connect(band).connect(g).connect(ctx.destination);
    source.onended=()=>{source.disconnect();band.disconnect();g.disconnect();};
    source.start();
  }
  return {unlock,clank,pull,beat,fire,crunch,toggle(){enabled=!enabled;if(enabled)unlock();else for(const o of active)try{o.stop();}catch{};return enabled;},dispose(){if(ctx)ctx.close().catch(()=>{});}};
}
