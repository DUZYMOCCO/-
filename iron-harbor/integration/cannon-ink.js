// Gun sight and shot photography. Only the barrel is 3D. The translucent
// layers share a single HUD canvas and three small, reusable cloud textures.
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)), TAU=Math.PI*2;
const lerp=(x,y,t)=>x+(y-x)*t;
const unit=t=>clamp(t,0,1);
const grain=(seed,i)=>(Math.sin((seed+.17)*431.9+i*317.1)*12358.18%1+1)%1;
function cloud(palette){
  const c=document.createElement('canvas'),size=128;
  c.width=c.height=size;
  const g=c.getContext('2d'),pixels=g.createImageData(size,size);
  const noise=Float32Array.from({length:4096},(_,i)=>grain(.72,i)-.5);
  function sample(x,y){
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j;
    const at=(a,b)=>noise[(a&63)+((b&63)<<6)];
    return lerp(lerp(at(i,j),at(i+1,j),u),lerp(at(i,j+1),at(i+1,j+1),u),v);
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/64-1,v=y/64-1;
    let n=0;
    for(let f=3;f<=48;f*=2)n+=sample(u*f,v*f)*1.45/f;
    const d=Math.hypot(u,v),a=unit((.79-d+n)*5)*unit((1-d)*9);
    const heat=unit(.85-d*.86+n*1.65-v*.19)*(palette.length-1);
    const i=Math.min(palette.length-2,Math.floor(heat)),k=4*(y*size+x);
    for(let j=0;j<3;j++)pixels.data[k+j]=lerp(palette[i][j],palette[i+1][j],heat-i);
    pixels.data[k+3]=255*a;
  }
  g.putImageData(pixels,0,0);
  return c;
}

// Project the same shallow arc for both the dashed sight line and the tracer.
export function cannonArc(a,b,lift,t){
  return {x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)-4*lift*t*(1-t)};
}
export function createCannonInk(T,host,car){
  const world=document.querySelector('#field-view'),c=document.createElement('canvas');
  c.id='arcade-cannon-ink';c.hidden=true;c.setAttribute('aria-hidden','true');
  Object.assign(c.style,{position:'fixed',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'1'});
  world.after(c);
  const g=c.getContext('2d',{alpha:true});
  const fire=cloud([[164,43,12],[244,72,9],[255,148,14],[255,222,85],[255,255,218]]);
  const smoke=cloud([[40,32,32],[63,54,53],[101,90,82],[157,143,122]]);
  const dust=cloud([[106,78,57],[175,139,101],[228,197,145],[255,229,189]]);
  const mount=car?.getObjectByName('arcade-cannon-mount');
  const sleeve=car?.getObjectByName('arcade-cannon-sleeve');
  const socket=sleeve?.getObjectByName('arcade-muzzle-socket');
  const gun=socket?sleeve.clone(false):null,camera=host.camera,v=new T.Vector3();
  if(gun){
    gun.name='主砲席・砲身';gun.castShadow=gun.receiveShadow=gun.visible=false;
    host.scene.add(gun);
  }
  const jobs=[],reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let w=0,h=0,serial=0,kick=1,shock=1,clock=0,lip=null;
  function project(point){
    v.set(point.x,point.y,point.z).project(camera);
    if(!Number.isFinite(v.x)||!Number.isFinite(v.y)||v.z>1||v.z<-1)return null;
    return {x:(v.x+1)*w/2,y:(1-v.y)*h/2};
  }
  function add(a){if(jobs.length>=16)jobs.shift();jobs.push({...a,age:0,seed:(++serial*.61803)%1});c.hidden=false;}
  function launch(from,to,flight,track){
    // Freeze the launch position in world space. Tracking a moving target
    // must not pull the tracer back to the muzzle when the player pans.
    const start=gun?.visible?v.copy(socket.position).applyMatrix4(gun.matrixWorld):from;
    add({kind:'shot',from:{x:start.x,y:start.y,z:start.z},to:{x:to.x,y:to.y,z:to.z},track,flight,life:Math.max(.48,flight)});
    kick=0;
  }
  function puffAt(at){
    if(!at||!Number.isFinite(at.x)||!Number.isFinite(at.y)||!Number.isFinite(at.z))return false;
    add({kind:'puff',at:{x:at.x,y:at.y,z:at.z},life:.34});return true;
  }
  function hit(at,enemy){
    add({kind:'impact',at:{x:at.x,y:at.y,z:at.z},enemy,life:1.02});
    shock=0;
  }
  // The field sets a fresh camera pose every frame. Apply recoil only after
  // picking, before projecting anything, without writing the player's aim.
  function poseGun(seat){
    const recoil=reduced.matches?0:Math.sin(Math.PI*.5*unit(kick/.047))*(1-unit(kick/.29))**2;
    if(seat&&!reduced.matches&&(kick<.29||shock<.19)){
      const rattle=Math.sin(shock*91)*(1-unit(shock/.19))**2;
      camera.rotateX(.022*recoil+.009*rattle);
      camera.rotateZ(-.006*recoil+.005*rattle);
      camera.updateMatrixWorld();
    }
    if(sleeve)sleeve.position.z=.42*recoil;
    if(mount)mount.visible=!host.state.tier&&(!seat&&host.state.crewView!=='secondary'||!!host.state.townSeat);
    lip=null;
    if(!gun)return;
    gun.visible=seat;
    if(!seat)return;
    // Reuse the cart mesh and weathered material, with a narrower framing
    // on portrait displays. The projected socket anchors the flash and sight.
    const framing=Math.tan(camera.fov*Math.PI/360)*2*clamp(camera.aspect*1.17,.56,1);
    gun.scale.set(.32*framing,.32*framing,.32);
    gun.position.set(.327*framing,-.346*framing,-.16+.15*recoil).applyMatrix4(camera.matrixWorld);
    gun.rotation.set(.064*framing,.062*framing,0);
    gun.quaternion.premultiply(camera.quaternion);
    gun.updateMatrixWorld();
    lip=project(v.copy(socket.position).applyMatrix4(gun.matrixWorld));
  }
  function stamp(img,x,y,r,alpha,angle=0){
    if(r<.25||alpha<=0)return;
    g.save();g.globalAlpha=clamp(alpha,0,1);g.translate(x,y);g.rotate(angle);g.drawImage(img,-r,-r,r*2,r*2);g.restore();
  }
  function streak(x,y,dx,dy,width,color,alpha=1){
    const l=Math.hypot(dx,dy);
    if(l<.1||alpha<=0)return;
    const u=dy/l*width,v=-dx/l*width;
    g.globalAlpha=unit(alpha);g.fillStyle=color;g.beginPath();
    g.moveTo(x-u,y-v);g.lineTo(x+dx,y+dy);g.lineTo(x+u,y+v);g.fill();g.globalAlpha=1;
  }
  function light(x,y,r,alpha){
    const q=g.createRadialGradient(x,y,0,x,y,r);
    q.addColorStop(0,'#fffbdc');q.addColorStop(.19,'#ffdf76df');
    q.addColorStop(.48,'#ff882580');q.addColorStop(1,'#ed4b0900');
    g.save();g.globalCompositeOperation='lighter';g.globalAlpha=unit(alpha);
    g.fillStyle=q;g.fillRect(x-r,y-r,2*r,2*r);g.restore();
  }
  function arc(a,b,base){
    const lift=Math.min(base*.58,Math.hypot(a.x-b.x,a.y-b.y)*.23);
    return t=>cannonArc(a,b,lift,t);
  }
  function sight(guide,base){
    const p=project(guide.end);
    if(!lip||!p)return;
    const locked=guide.locked,accent=locked?'#ffc963':'#8bf3e9';
    const r=locked?base*.69:base*.38;
    const path=arc(lip,p,base),len=Math.hypot(p.x-lip.x,p.y-lip.y);
    const end=unit(1-(r+5)/Math.max(1,len));
    g.save();
    g.globalAlpha=(.25+.71*unit(kick/.2))*unit((shock-.11)/.13);
    g.lineJoin='round';g.lineCap='round';
    function line(width,color){
      g.lineWidth=width;g.strokeStyle=color;g.stroke();
    }
    if(end>.13){
      g.beginPath();
      for(let i=0;i<=20;i++){
        const a=path(lerp(.07,end,i/20));
        i?g.lineTo(a.x,a.y):g.moveTo(a.x,a.y);
      }
      line(3.4,'#10273396');line(1,'#fff9d798');
      g.setLineDash([5,7]);g.lineDashOffset=reduced.matches?0:-clock*19;
      line(1.9,accent);g.setLineDash([]);
      for(const t of [.36,.68]){
        const a=path(end*t),b=path(end*t+.01);
        g.save();g.translate(a.x,a.y);g.rotate(Math.atan2(b.y-a.y,b.x-a.x));
        g.beginPath();g.moveTo(-3,-4);g.lineTo(1,0);g.lineTo(-3,4);
        line(3.8,'#142425bc');line(1.6,accent);g.restore();
      }
    }
    g.translate(p.x,p.y);g.beginPath();
    for(let i=0;i<4;i++){
      g.rotate(TAU/4);
      if(guide.landed){
        g.moveTo(r*.38,-r*.89);g.lineTo(r*.64,-r*.89);g.lineTo(r*.89,-r*.64);g.lineTo(r*.89,-r*.38);
      }
      g.moveTo(r*.78,0);g.lineTo(r+4,0);
    }
    line(4,'#172025d9');line(1.9,accent);
    g.beginPath();g.arc(0,0,2,0,TAU);line(2,'#152326');g.fillStyle='#fffbd6';g.fill();
    g.restore();
  }
  function shot(j,base,first){
    const b=project(j.track?.()??j.to);
    if(!b)return;
    const a=project(j.from);
    if(!a)return;
    const age=j.age,hot=first?1:unit(1-age/.132),path=arc(a,b,base);
    const random=i=>grain(j.seed,i);
    if(hot>0){
      const tip=path(.14),angle=Math.atan2(tip.y-a.y,tip.x-a.x);
      const r=base*(1.08+.42*(1-hot));
      g.save();g.translate(a.x,a.y);g.rotate(angle);
      for(const side of [-1,1]){
        stamp(fire,.24*r,.59*r*side,.49*r,hot*.86,j.seed*TAU);
        stamp(dust,.21*r,side*r*(1.42-.61*hot),.59*r,hot*.41,j.seed+side);
      }
      stamp(fire,.48*r,0,.74*r,hot,j.seed*TAU);
      for(let i=0;i<12;i++){
        const theta=i<4?(i%2?-1:1)*(1.27+random(i)*.4):(random(i)-.5)*1.15;
        const d=(.66+random(i+21)*1.17)*r;
        streak(0,0,d*Math.cos(theta),d*Math.sin(theta),r*.158,'#ffac24',hot);
        streak(0,0,d*.83*Math.cos(theta),d*.83*Math.sin(theta),r*.096,'#fffddb',hot);
      }
      light(.23*r,0,1.53*r,hot*(reduced.matches?.38:.87));g.restore();
    }
    for(let i=0;i<5;i++){
      const t=unit(age/.48),n=random(11+i),side=i%2?-1:1;
      stamp(dust,a.x+side*base*(.28+n)*Math.sqrt(t),a.y-base*t*(.64+n),
        base*(.17+.65*t),.46*(1-t),n*4+t);
    }
    if(age>=j.flight)return;
    const t=age/j.flight,head=1-(1-t)**1.42,tail=Math.max(0,head-.59);
    const p=path(head),prev=path(head-.03),r=base*(.124-.056*t);
    for(let i=0;i<7;i++){
      const s=lerp(tail,head,i/7),q=path(s);
      stamp(smoke,q.x,q.y,r*(2.1+random(i)),.19*i/7,i*2);
    }
    for(const [size,color] of [[2.7,'#d94213a0'],[1.47,'#ff9a17'],[.65,'#fff8b9']]){
      g.beginPath();
      for(const sign of [1,-1])for(let i=0;i<=12;i++){
        const f=sign===1?i/12:1-i/12,s=lerp(tail,head,f),q=path(s),b=path(s+.01);
        const d=Math.atan2(b.y-q.y,b.x-q.x),u=sign*size*r*f;
        g.lineTo(q.x-Math.sin(d)*u,q.y+Math.cos(d)*u);
      }
      g.fillStyle=color;g.fill();
    }
    light(p.x,p.y,r*6,.82);
    g.save();g.translate(p.x,p.y);g.rotate(Math.atan2(p.y-prev.y,p.x-prev.x));
    g.beginPath();g.ellipse(0,0,r*2.06,r*1.12,0,0,TAU);
    g.fillStyle='#ffffe4';g.fill();g.strokeStyle='#ffbf3e';g.lineWidth=1.4;g.stroke();
    g.restore();
  }  // Flatten the pressure front onto the ground. Dust follows its rim,
  // while the burning gas and fragments rise from the actual contact.
  function pressure(p,r,age,seed){
    const t=unit(age/.49),d=r*(.16+1.83*(1-(1-t)**3));
    if(t>=1)return;
    g.save();g.translate(p.x,p.y);g.scale(1,.23);
    g.globalAlpha=(1-t)**2;
    for(const [width,color] of [[r*.23,'#673e2799'],[r*.12,'#ffbc55'],[r*.039,'#fffacb']]){
      g.beginPath();g.arc(0,0,d,0,TAU);g.lineWidth=width;g.strokeStyle=color;g.stroke();
    }
    g.restore();
    for(let i=0;i<18;i++){
      const a=i*TAU/18,n=grain(seed,i);
      stamp(dust,p.x+Math.cos(a)*d*(.84+n*.19),p.y+d*.23*Math.sin(a)-t*r*n*.41,
        r*(.09+(.23+n*.47)*t),(1-t)*.77,a+t);
    }
  }
  function impact(j,base){
    const p=project(j.at);
    if(!p||p.x<-base*3||p.x>w+base*3||p.y<-base*3||p.y>h+base*4)return;
    const age=j.age,moving=!reduced.matches,n=i=>grain(j.seed,i);
    const dist=camera.position.distanceTo(j.at);
    const r=base*(j.enemy?1.54:1.22)*clamp(16/Math.max(1,dist),.78,1.35)*(moving?1:.76);
    const ground=project({x:j.at.x,y:host.heightAt(j.at.x,j.at.z)+.08,z:j.at.z});
    if(ground&&moving)pressure(ground,r,age,j.seed);
    const flash=unit(1-age/.15),burst=unit(1-age/.34);
    if(age<.234){
      const spike=(1-age/.234)**1.3,reach=r*(.48+Math.sqrt(1-spike)*1.61);
      for(let i=0;i<17;i++){
        const a=(i+n(i)*.72)*TAU/17,d=reach*(.52+n(i+25)*.71);
        const dx=d*Math.cos(a),dy=d*Math.sin(a)*.83-d*.21;
        streak(p.x,p.y,dx,dy,r*(.047+n(i)*.13),'#71311a',spike);
        streak(p.x,p.y,dx*.97,dy*.97,r*.099,'#ff8d17',spike);
        streak(p.x,p.y,dx*.79,dy*.79,r*.055,'#fff6a2',spike);
      }
    }
    // Offset each ignition. Dark smoke rolls out behind the white-hot core.
    for(let i=0;i<11;i++){
      const a=i*2.4+j.seed,k=n(i+20),t=age-.026*(i%4);
      if(t<0)continue;
      const expansion=1-Math.exp(-10*t),radial=r*(.29+.61*k)*expansion;
      const x=p.x+Math.cos(a)*radial+r*t*t*.32,y=p.y+Math.sin(a)*radial*.76-r*t*(.65+n(i));
      const size=r*(.22+.52*n(i+4)+t*.39)*(.56+expansion*.61);
      const fade=unit(1-t/.86);
      stamp(smoke,x,y,size,Math.min(1,t*16)*fade**1.85,a+t*.72);
      const flame=unit(1-t/(.24+.23*k));
      if(flame>0)stamp(fire,x,y,size*(.52+.47*flame),Math.sqrt(flame),a-t);
    }
    if(burst>0){
      stamp(fire,p.x,p.y-r*age*.65,r*(.59+burst*.23),Math.sqrt(burst),j.seed*4);
      light(p.x,p.y,r*(1.24+flash*.83),burst*(moving?1:.44));
    }
    if(flash>0&&moving){
      g.save();g.translate(p.x,p.y);g.scale(1,.065);
      light(0,0,r*3.15,flash);g.restore();
    }
    if(moving&&age>.025)for(let i=0;i<40;i++){
      const metal=i%4===0,a=(i+n(i))*TAU/40,life=.39+.49*n(i+40),t=age/life;
      if(t>=1)continue;
      const speed=1.43+2.32*n(i+12),dx=speed*Math.cos(a),dy=speed*Math.sin(a)*.81-1.43;
      const x=p.x+r*dx*t,y=p.y+r*(dy*t+2.42*t*t);
      if(ground&&y>ground.y+r*.28)continue;
      const fade=unit((1-t)*2.6)*unit((age-.025)*14);
      if(metal){
        g.save();g.translate(x,y);g.rotate(a+t*9);g.globalAlpha=fade;
        const scale=r*(.029+.039*n(i+77));
        g.scale(scale,scale);g.fillStyle='#392b26';
        g.beginPath();g.moveTo(-1,-.4);g.lineTo(.64,-.76);g.lineTo(1.3,.15);g.lineTo(-.33,.58);g.fill();
        g.fillStyle='#ffb139';
        g.beginPath();g.moveTo(-1,-.4);g.lineTo(.64,-.76);g.lineTo(.19,-.28);g.fill();g.restore();
      }else{
        const length=r*(.038+.124*(1-t));
        streak(x,y,-dx*length,-(dy+4.84*t)*length,2.2,'#ff7323',fade);
        streak(x,y,-dx*length*.84,-(dy+4.84*t)*length*.84,1.2,'#fff4ae',fade);
      }
    }
  }
  function puff(j,base){
    const p=project(j.at);if(!p||p.x<-base||p.x>w+base||p.y<-base||p.y>h+base)return;
    const t=j.age/j.life,fade=Math.min(1,(1-t)*2.4),r=base*(.16+.36*Math.sqrt(t));
    for(let i=0;i<3;i++){
      const a=(i/3+j.seed)*TAU;
      stamp(smoke,p.x+Math.cos(a)*r*.9,p.y+Math.sin(a)*r*.6-r*t*.6,base*(.14+.26*t),fade*.42,a+t);
    }
    if(t<.72)stamp(fire,p.x,p.y,r,fade*.9,j.seed);
    if(t<.28)light(p.x,p.y,r*1.6,fade);
  }
  function update(dt,guide){
    const state=host.state;
    const seat=(state.crewView==='main'||state.crewView==='turret')&&!state.tier&&
      (!state.disabled||state.townSeat)&&(!state.evacuationMode||state.evacuationMode==='vehicle');
    clock+=dt;kick=Math.min(1,kick+dt);shock=Math.min(1,shock+dt);
    poseGun(seat);
    if(!jobs.length&&(!seat||!guide)){if(!c.hidden)c.hidden=true;return;}
    w=world.clientWidth;h=world.clientHeight;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    if(c.width!==Math.round(w*ratio)||c.height!==Math.round(h*ratio)){
      c.width=Math.round(w*ratio);c.height=Math.round(h*ratio);
    }
    if(c.hidden)c.hidden=false;
    g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);
    const base=clamp(Math.min(w,h)*.091,29,62);
    for(const j of jobs){
      // Flight advances with shot-art. Impacts start at age zero on arrival.
      if(j.kind==='shot'){
        const first=j.age===0;
        j.age+=dt;shot(j,base,first);
      }else{
        j.kind==='puff'?puff(j,base):impact(j,base);
        j.age+=dt;
      }
    }
    if(seat&&guide&&shock>.11)sight(guide,base);
    for(let i=jobs.length-1;i>=0;i--)if(jobs[i].age>jobs[i].life)jobs.splice(i,1);
  }
  function dispose(){
    jobs.length=0;c.remove();gun?.removeFromParent();
    if(sleeve)sleeve.position.z=0;
    if(mount)mount.visible=true;
  }
  return {launch,hit,puff:puffAt,update,dispose};
}
