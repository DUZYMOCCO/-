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
  // A dry snap first, then a rough, falling bloom. Cache the two noise
  // buffers per unlocked context. Every voice obeys the existing mute gate.
  let shotNoise=null,contactNoise=null;
  function noiseVoice(impact,level){
    if(!enabled||ctx?.state!=='running'||active.size>=18)return;
    let buf=impact?contactNoise:shotNoise;
    if(!buf){
      const seconds=impact?.38:.44;
      buf=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*seconds),ctx.sampleRate);
      const a=buf.getChannelData(0);let seed=impact?36161:12037,slow=0;
      for(let i=0;i<a.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;const n=seed/2147483648-1,t=i/ctx.sampleRate;
        slow=.865*slow+.135*n;
        const pop=(t<.007?1-t/.007:0)*.8+.57*Math.exp(-t*(impact?35:61));
        const rumble=(1-Math.exp(-t*60))*Math.exp(-t*(impact?9.2:8))*(.77+.23*Math.sin(t*48));
        a[i]=n*pop+slow*2.4*rumble;
      }
      if(impact)contactNoise=buf;else shotNoise=buf;
    }
    const n=ctx.createBufferSource(),g=ctx.createGain();n.buffer=buf;g.gain.value=level;
    n.connect(g).connect(ctx.destination);active.add(n);
    n.onended=()=>{active.delete(n);n.disconnect();g.disconnect();};n.start();
  }
  let pendingResume=false;
  function fire(){
    if(!enabled||!ctx)return;
    if(ctx.state!=='running'){
      if(pendingResume||ctx.state==='closed')return;
      pendingResume=true;const pressed=performance.now();ctx.resume().then(()=>{
        pendingResume=false;if(enabled&&ctx?.state==='running'&&performance.now()-pressed<180)fire();
      },()=>{pendingResume=false;});return;
    }
    noiseVoice(false,.52);voice('sine',166,60,.23,.22);
    voice('triangle',245,96,.135,.085,.014);
  }
  function impact(enemy){
    noiseVoice(true,enemy?.33:.24);voice('sine',118,52,.20,enemy?.12:.08);
  }
  let crushNoise=null,lastCrush=-1;
  function crunch(kind='rail'){
    if(!enabled||ctx?.state!=='running'||ctx.currentTime-lastCrush<.085)return;
    lastCrush=ctx.currentTime;
    if(kind==='drum'){
      voice('sine',188,81,.22,.071);voice('triangle',340,176,.21,.028,.061);
      voice('sine',690,408,.19,.014,.115);
    }else if(kind==='wood')voice('triangle',175,66,.052,.045);
    else voice('triangle',127,42,.17,.076);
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
    source.buffer=crushNoise;band.type='bandpass';band.frequency.value=kind==='wood'?2450:kind==='drum'?710:1650;band.Q.value=kind==='drum'?1.1:.53;
    if(kind==='wood')source.playbackRate.value=1.68;
    g.gain.value=kind==='drum'?.11:.15;source.connect(band).connect(g).connect(ctx.destination);
    active.add(source);source.onended=()=>{active.delete(source);source.disconnect();band.disconnect();g.disconnect();};
    source.start();
  }
  return {unlock,clank,pull,beat,fire,impact,crunch,toggle(){enabled=!enabled;if(enabled)unlock();else for(const o of active)try{o.stop();}catch{};return enabled;},dispose(){if(ctx)ctx.close().catch(()=>{});}};
}
