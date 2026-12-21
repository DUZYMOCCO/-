import {POST,CREW} from '../04_encounters/town-watch.js';
// Stylised stage props; each cluster is batched into a single coloured mesh.
export function watchArt(T,host){
 const {scene,heightAt}=host,root=new T.Group();root.name='炉ノ窪・北門番所';scene.add(root);
 const metal=0x334654,navy=0x26313d,steel=0x6c8990,copper=0xc58a4d,amber=0xf8b54b,ivory=0xe8d2a1;
 const diffuse=new T.MeshStandardMaterial({vertexColors:true,roughness:.8,metalness:.13}),disposed=[],others=[];
 const unit={box:new T.BoxGeometry(1,1,1),drum:new T.CylinderGeometry(.5,.5,1,12),taper:new T.CylinderGeometry(.35,.5,1,8),ball:new T.SphereGeometry(.5,9,6)};
 function clustered(parts){
  const pos=[],nor=[],col=[],c=new T.Color(),mat=new T.Matrix4(),quat=new T.Quaternion(),a=new T.Vector3(),b=new T.Vector3(),eu=new T.Euler();
  for(const [shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0] of parts){
   c.setHex(color);mat.compose(a.set(x,y,z),quat.setFromEuler(eu.set(rx,ry,rz)),b.set(w,h,d));
   const g=unit[shape].toNonIndexed().applyMatrix4(mat),p=g.getAttribute('position'),n=g.getAttribute('normal');
   for(let i=0;i<p.count;i++){pos.push(p.getX(i),p.getY(i),p.getZ(i));nor.push(n.getX(i),n.getY(i),n.getZ(i));col.push(c.r,c.g,c.b);}
   g.dispose();
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.computeBoundingSphere();disposed.push(g);
  return new T.Mesh(g,diffuse);
 }
 const stand=new T.Group();stand.name='北門・据置旋回席';stand.position.set(POST.x,heightAt(POST.x,POST.z),POST.z);root.add(stand);
 const ring=[['drum',metal,0,.22,0,2.8,.42,2.8],['taper',steel,0,.70,0,1.6,.67,1.6],['drum',copper,0,1.12,0,2.35,.18,2.35],
  ['drum',navy,0,1.32,0,2.5,.21,2.5],['box',0x48687a,0,1.64,.26,1.14,.28,1.09],['box',0x466176,0,2.06,.70,1.16,.85,.18,.13],
  ['box',metal,-.89,1.91,-.25,.45,1.03,1.16],['box',metal,.89,1.91,-.25,.45,1.03,1.16],
  ['drum',steel,0,2.10,-1.20,.58,1.44,.58,Math.PI/2],['drum',copper,0,2.1,-1.82,.60,.14,.60,Math.PI/2],
  ['drum',metal,-1.22,1.68,.66,.19,3.35,.19],['drum',copper,-1.22,3.37,.66,.50,.15,.5],
  ['ball',0x514e42,-1.22,3.63,.66,.43,.49,.43],['taper',metal,-1.22,3.91,.66,.56,.19,.56]];
 for(const s of [-1,1]){ring.push(['box',copper,s*.91,2.46,-.38,.37,.07,.63]);}
 for(let i=0;i<8;i++){const q=i*Math.PI/4;ring.push(['drum',copper,Math.sin(q)*1.11,1.47,Math.cos(q)*1.11,.12,.10,.12]);}
 for(let i=0;i<4;i++)ring.push(['box',i%2?steel:copper,-.45,.31+i*.33,1.44-i*.12,.92,.13,.33]);
 stand.add(clustered(ring));
 const lanternMat=new T.MeshBasicMaterial({color:0xffd67c}),bulb=new T.Mesh(unit.ball,lanternMat);bulb.position.set(-1.22,3.64,.66);bulb.scale.set(.5,.55,.5);stand.add(bulb);others.push(lanternMat);
 function figure(person,i){
  const hunter=person.role==='hunter',shirt=hunter?(i===1?0x3d777b:0x51664f):0xb66e3e,skin=i===2?0xb77d5e:0xd49b73;
  const g=new T.Group();root.add(g);g.name=hunter?'町付きハンター':'整備工・合図係';
  const torso=[['box',navy,0,.89,0,.47,.25,.31],['taper',shirt,0,1.23,0,.63,.63,.41],['box',0x6b4936,0,.96,0,.56,.09,.37],
   ['box',copper,.04,.97,-.19,.12,.075,.025],['drum',skin,0,1.55,0,.2,.16,.22],['ball',skin,0,1.75,-.01,.39,.43,.37],
   ['box',0x534637,0,1.81,-.17,.27,.054,.04],['box',hunter?0xd59145:0x477d80,0,1.52,0,.49,.14,.37],
   ['box',hunter?0xe1a15c:0x578991,-.15,1.38,-.19,.13,.25,.07,0,0,-.2],['box',0x6a4e3d,.20,1.10,.23,.31,.32,.18]];
  if(hunter){torso.push(['drum',0x624e3a,0,1.91,.02,.64,.07,.60],['taper',0x78604a,0,2.0,.04,.46,.19,.43],['drum',copper,0,1.95,.04,.44,.042,.43]);}
  else{torso.push(['ball',0x516670,0,1.91,.02,.45,.25,.41],['box',ivory,0,1.26,-.2,.37,.38,.045],
   ['box',0xb49b76,0,.91,-.18,.43,.26,.06],['box',steel,0,1.22,-.231,.22,.13,.03]);}
  g.add(clustered(torso));
  const arms=[],legs=[];
  for(const sign of [-1,1]){
   const arm=clustered([['taper',shirt,0,-.15,0,.19,.34,.20],['box',hunter?navy:skin,0,-.39,-.035,.145,.23,.15,-.1],
    ['ball',skin,0,-.53,-.055,.15,.17,.14],...(!hunter&&sign===1?[['box',amber,0,-.59,-.17,.15,.22,.15],['box',metal,0,-.72,-.17,.21,.05,.21]]:[])]);
   arm.position.set(.32*sign,1.45,0);g.add(arm);arms.push(arm);
   const leg=clustered([['taper',navy,0,-.33,0,.21,.66,.23],['box',0x584839,0,-.72,-.035,.24,.20,.31]]);
   leg.position.set(.15*sign,.84,0);g.add(leg);legs.push(leg);
  }
  return {g,arms,legs,home:{x:person.x+(i===1?-1.75:1.1),z:person.z+2.1},on:person,t:0,pulse:0,hunter};
 }
 const people=CREW.map(figure),palette=[0xffc359,0x8feef0,0xb3e5ff];
 const wisps=people.map((p,i)=>{const m=new T.MeshBasicMaterial({color:palette[i]}),o=new T.Mesh(unit.ball,m);o.visible=false;root.add(o);others.push(m);return {o,t:1,a:new T.Vector3(),b:new T.Vector3()};});
 let audio=null;
 const soundOff=()=>document.querySelector('#scavenge-sound')?.getAttribute('aria-pressed')==='false';
 function unlock(e){
  if(!e.isTrusted||soundOff())return;
  try{const A=window.AudioContext||window.webkitAudioContext;if(!A)return;audio??=new A();
   if(audio.state!=='running')audio.resume().catch(()=>{});
  }catch{}
 }
 document.addEventListener('pointerdown',unlock,{passive:true});document.addEventListener('pointerup',unlock,{passive:true});document.addEventListener('keydown',unlock);
 function bell(){
  if(soundOff()||!audio||audio.state!=='running')return;
  try{
   for(const t of [0,.34])for(const [f,g] of [[634,.043],[964,.022]]){const o=audio.createOscillator(),v=audio.createGain(),start=audio.currentTime+t;
    o.frequency.value=f;v.gain.setValueAtTime(.001,start);v.gain.exponentialRampToValueAtTime(g,start+.012);v.gain.exponentialRampToValueAtTime(.001,start+.6);o.connect(v);v.connect(audio.destination);o.start(start);o.stop(start+.65);}
  }catch{}
 }
 function event(e){
  if(e.type==='watch-warning'){bell();return;}
  if(e.type!=='watch-help')return;const i=CREW.findIndex(p=>p.id===e.actor);if(i<0)return;
  const p=people[i],f=wisps[i];p.pulse=1;f.t=0;f.a.copy(p.g.position);f.a.y+=1.4;
  f.b.set(e.x,heightAt(e.x,e.z)+.75+(e.lift??0),e.z);f.o.visible=true;
 }
 function update(dt,watch,state){
  root.visible=Math.hypot(state.x-POST.x,state.z-POST.z)<84;if(!root.visible)return;
  const active=watch.phase==='warning'||watch.phase==='raid';
  bulb.visible=active&&Math.sin(state.time*4)>.05;
  for(let i=0;i<people.length;i++){
   const p=people[i],k=active?1:0;p.t+=(k-p.t)*Math.min(1,dt*1.6);p.pulse=Math.max(0,p.pulse-2.1*dt);
   p.g.visible=active||p.t>.12;
   const x=p.home.x+(p.on.x-p.home.x)*p.t,z=p.home.z+(p.on.z-p.home.z)*p.t;
   const walk=Math.abs(k-p.t)>.04;
   p.g.position.set(x,heightAt(x,z)+.02+(walk?.045*Math.abs(Math.sin(state.time*9)):0),z);
   p.g.rotation.y=(i===1?-.50:.47)*(1-p.t)+(i===0?.14:i===1?-.33:.27)*p.t;
   p.g.scale.setScalar(i===0?1.04:1.10);
   const swing=walk?.52*Math.sin(state.time*9+i):.04*Math.sin(state.time*2+i);
   p.arms[0].rotation.x=.10+swing+(active&&p.hunter?.74:0)+.40*p.pulse;
   p.arms[1].rotation.x=.14-swing+(active?(p.hunter?.91:1.62+.44*Math.sin(state.time*3.6)):0)+.4*p.pulse;
   p.legs[0].rotation.x=-swing*.86;p.legs[1].rotation.x=swing*.86;
   const f=wisps[i];if(f.t<1){f.t=Math.min(1,f.t+dt*2.8);f.o.position.lerpVectors(f.a,f.b,f.t);f.o.position.y+=.65*Math.sin(f.t*Math.PI);
    const r=(i===0?.4:.27)*(1-.35*f.t);f.o.scale.set(r,r,r);f.o.visible=f.t<1;}
  }
 }
 return {event,update,dispose(){scene.remove(root);for(const g of [...disposed,...Object.values(unit)])g.dispose();
  diffuse.dispose();for(const m of others)m.dispose();document.removeEventListener('pointerdown',unlock);document.removeEventListener('pointerup',unlock);document.removeEventListener('keydown',unlock);audio?.close().catch(()=>{});}};
}
