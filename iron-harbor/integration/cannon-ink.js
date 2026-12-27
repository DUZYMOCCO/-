// Authored comic-book photography pass. Reads already-resolved gameplay positions,
// never a pick ray or a hitbox. A screen-size floor keeps a shot readable end-on
// and on a 320-pixel display. Flash stays local, below the fixed HUD.
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v)), TAU=Math.PI*2;
const lerp=(x,y,t)=>x+(y-x)*t;
function tile(fire){
  const c=document.createElement('canvas');c.width=c.height=96;const g=c.getContext('2d');
  const bulbs=[[0,0,25],[-15,4,17],[10,-13,18],[16,8,14],[-8,-16,14],[4,18,15]];
  for(const [x,y,r] of bulbs){
    const q=g.createRadialGradient(46+x-r*.22,45+y-r*.27,1,48+x,48+y,r);
    if(fire){q.addColorStop(0,'#fff9b5');q.addColorStop(.36,'#ffc459');q.addColorStop(.70,'#f06e2add');q.addColorStop(1,'#bd372500');}
    else{q.addColorStop(0,'#a49882d6');q.addColorStop(.45,'#7b746bd5');q.addColorStop(.82,'#464448bd');q.addColorStop(1,'#3d3c4300');}
    g.fillStyle=q;g.fillRect(47+x-r,47+y-r,2*r+2,2*r+2);
  }
  return c;
}
export function createCannonInk(T,host,car){
  const world=document.querySelector('#field-view'),c=document.createElement('canvas');
  c.id='arcade-cannon-ink';c.hidden=true;c.setAttribute('aria-hidden','true');
  Object.assign(c.style,{position:'fixed',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'1'});
  world.after(c);
  const g=c.getContext('2d',{alpha:true}),fire=tile(true),smoke=tile(false),v=new T.Vector3();
  const sleeve=car?.getObjectByName('arcade-cannon-sleeve'),jobs=[],reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let w=0,h=0,serial=0,kick=1,rest=false;
  function project(point){
    v.set(point.x,point.y,point.z).project(host.camera);
    if(!Number.isFinite(v.x)||!Number.isFinite(v.y)||v.z>1||v.z<-1)return null;
    return {x:(v.x+1)*w/2,y:(1-v.y)*h/2};
  }
  function add(a){if(jobs.length>=16)jobs.shift();jobs.push({...a,age:0,seed:(++serial*.61803)%1});c.hidden=false;}
  function launch(from,to,flight,track){add({kind:'shot',from:{...from},to:{x:to.x,y:to.y,z:to.z},track,flight,life:Math.max(.45,flight)});kick=0;}
  // Secondary shots are silent. They reuse the same fire/smoke tiles and the
  // bounded job pool, fade out, and are removed so nothing stays on screen.
  function puffAt(at){
    if(!at||!Number.isFinite(at.x)||!Number.isFinite(at.y)||!Number.isFinite(at.z))return false;
    add({kind:'puff',at:{x:at.x,y:at.y,z:at.z},life:.34});return true;
  }
  function hit(at,enemy){add({kind:'impact',at:{x:at.x,y:at.y,z:at.z},enemy,life:.80});}
  function stamp(img,x,y,r,alpha,angle=0){
    if(r<.25||alpha<=0)return;
    g.save();g.globalAlpha=clamp(alpha,0,1);g.translate(x,y);g.rotate(angle);g.drawImage(img,-r,-r,r*2,r*2);g.restore();
  }
  function star(x,y,r,rot){
    g.save();g.translate(x,y);g.rotate(rot);
    for(const [s,col] of [[1,'#b44822'],[.83,'#ffbb45'],[.53,'#fffbd3']]){
      g.beginPath();for(let i=0;i<16;i++){const a=i*TAU/16,n=s*r*(i%2?.29:(.74+Math.cos(i*1.7)*.26));const X=Math.cos(a)*n,Y=Math.sin(a)*n;i?g.lineTo(X,Y):g.moveTo(X,Y);}
      g.closePath();g.fillStyle=col;g.fill();
    }g.restore();
  }
  const between=(a,b,c,d,t)=>({x:lerp(a,c,t),y:lerp(b,d,t)});
  // Fixed first-person foreground prop. A short, worn toy-like iron sleeve shows
  // where the flash is coming from even on an empty horizon. Centre stays clear.
  function seatLip(base){
    const n=reduced.matches?0:Math.sin(Math.PI*Math.min(1,kick/.24)/2)*(1-kick)**1.7;
    const x=w*.645+n*base*.40,y=h*(w<h?.594:.635)+n*base*.68;
    const dx=.48,dy=.877,px=-dy,py=dx;
    const pt=(d,b)=>[x+dx*d+px*b,y+dy*d+py*b],L=Math.max(32,Math.min((w-x+16)/dx,(h-y+16)/dy));
    function face(d0,d1,b0,b1,col,edge){
      g.beginPath();for(const [i,[d,b]] of [[d0,-b0],[d1,-b1],[d1,b1],[d0,b0]].entries()){const v=pt(d,b);i?g.lineTo(...v):g.moveTo(...v);}
      g.closePath();g.fillStyle=col;g.fill();if(edge){g.strokeStyle=edge;g.lineWidth=1.35;g.stroke();}
    }
    const radius=base*.19;
    face(1,L,radius,radius*2.15,'#3d4b4c','#282a2a');face(1,L,radius*.39,radius*.86,'#73807a');
    for(const [k,wide,color] of [[.1,1.03,'#818980'],[.23,1.17,'#b19059'],[.59,1.55,'#5c6a66'],[.66,1.60,'#86704b']]){
      face(k*L,(k+.045)*L,radius*wide*1.18,radius*wide*1.18,color,'#453f35');}
    face(.78*L,1.11*L,radius*1.86,radius*2.40,'#5d685f','#333b37');
    const v=pt(-.6,0);g.save();g.translate(...v);g.rotate(-.5);
    g.fillStyle='#beae89';g.beginPath();g.ellipse(0,0,radius*1.12,radius*.53,0,0,TAU);g.fill();
    g.fillStyle='#252a2b';g.beginPath();g.ellipse(0,0,radius*.82,radius*.29,0,0,TAU);g.fill();g.restore();
  }
  function light(x,y,r,alpha){
    const wash=g.createRadialGradient(x,y,0,x,y,r);
    wash.addColorStop(0,'#fff3cf');
    wash.addColorStop(.17,'#ffe0a3b8');
    wash.addColorStop(.46,'#d66e346c');
    wash.addColorStop(1,'#bc4a1b00');
    g.save();g.globalAlpha=alpha;g.fillStyle=wash;g.fillRect(x-r,y-r,r*2,r*2);g.restore();
  }
  const grain=(seed,i)=>(Math.sin((seed+.17)*431.9+i*317.1)*12358.18%1+1)%1;
  function shot(j,base){
    const live=j.track?.(),b=project(live??j.to);if(!b)return;
    let a=project(j.from),seat=host.state.crewView!=='drive'&&!host.state.tier;
    // Barrel POV: actual origin can be on the optical axis or outside the
    // near plane. Show a separated near-lip cue instead of a flat blink at centre.
    if(seat||!a||a.x<0||a.x>w||a.y<0||a.y>h){a={x:w*.645,y:h*(w<h?.594:.635)};}
    const t=clamp(j.age/j.flight,0,1),tip=time=>{
      // Perspective makes the first metres cross more pixels than the last.
      const s=1-(1-time)**1.72;const p=between(a.x,a.y,b.x,b.y,s);
      p.y-=Math.sin(Math.PI*s)*Math.min(h*.035,13);return p;
    };
    const hot=clamp(1-j.age/.095,0,1);
    if(hot>0){
      const angle=Math.atan2(b.y-a.y,b.x-a.x),dx=Math.cos(angle),dy=Math.sin(angle);
      light(a.x,a.y,base*.84,hot*.9);
      g.save();g.translate(a.x,a.y);g.rotate(angle);g.scale(1,.56);
      stamp(fire,base*.26,0,base*(.43+.18*hot),hot*.9,j.seed*.4);
      g.restore();
      for(let i=0;i<4;i++){
        const spread=(grain(j.seed,i)-.5)*base*.65,reach=base*(.16+grain(j.seed,i+6)*.53)*(1.05-hot*.55);
        g.save();g.globalAlpha=hot*.83;g.strokeStyle=i%2?'#ffd88e':'#f89a55';g.lineWidth=i%2?1.3:.75;
        g.beginPath();g.moveTo(a.x+dx*reach-dy*spread,a.y+dy*reach+dx*spread);
        g.lineTo(a.x+dx*(reach+base*.16)-dy*spread,a.y+dy*(reach+base*.16)+dx*spread);g.stroke();g.restore();
      }
    }
    if(j.age>.025&&j.age<.45){
      const f=(j.age-.025)/.425;
      for(let i=0;i<3;i++){
        const n=grain(j.seed,i+9);
        stamp(smoke,a.x+(n-.46)*base*(.42+f*.87),a.y-base*(.11+n*.73)*f,base*(.22+n*.16+.40*f),.39*(1-f),n*3+f*.6);
      }
    }
    if(t<1){
      const head=tip(t),tail=tip(Math.max(0,t-.25)),r=Math.max(2.1,base*(.14-.065*t));
      let dx=head.x-tail.x,dy=head.y-tail.y,len=Math.hypot(dx,dy);
      if(len<.1){dx=b.x-a.x;dy=b.y-a.y;len=Math.max(1,Math.hypot(dx,dy));}
      dx/=len;dy/=len;
      // A two-value tapered, outlined ribbon remains visible against sky as well as rocks.
      g.lineCap='round';
      for(const [thick,col] of [[r*2.1,'#853e22'],[r*1.5,'#ffc05a'],[r*.62,'#fffedd']]){
        g.strokeStyle=col;g.lineWidth=thick;g.beginPath();g.moveTo(tail.x,tail.y);g.lineTo(head.x,head.y);g.stroke();}
      g.save();g.translate(head.x,head.y);g.rotate(Math.atan2(dy,dx));
      g.beginPath();g.ellipse(0,0,r*1.7,r*.87,0,0,TAU);g.fillStyle='#fff9c6';g.fill();g.strokeStyle='#895735';g.lineWidth=1.25;g.stroke();g.restore();
    }
  }
  function impact(j,base){
    const p=project(j.at);if(!p||p.x< -base*2||p.x>w+base*2||p.y< -base*2||p.y>h+base*2)return;
    const age=j.age,sz=base*(j.enemy?1.02:.88),moving=!reduced.matches;
    const flash=clamp(1-age/.135,0,1);
    if(flash>0){
      light(p.x,p.y,sz*.88,flash);
      stamp(fire,p.x,p.y,sz*.51,Math.sqrt(flash)*.98,j.seed*.9);
    }
    for(let i=0;i<5;i++){
      const delay=.034+grain(j.seed,i+12)*.104;
      if(age<=delay)continue;
      const t=clamp((age-delay)/(.69-delay),0,1),n=grain(j.seed,i),m=grain(j.seed,i+20),side=i%2?1:-1;
      const x=p.x+side*sz*(.15+n*.42+t*(.28+n*.62)),y=p.y-sz*(m*.23+t*(.13+m*.59));
      const alpha=(1-t)**1.4*(.33+m*.24),r=sz*(.24+.28*n+.53*t);
      stamp(smoke,moving?x:p.x+(x-p.x)*.55,moving?y:p.y+(y-p.y)*.55,r,moving?alpha:alpha*.56,n*4+t*.53);
      if(i<3&&age<.23)stamp(fire,x,y,r*.75,clamp((.23-age)*3.9,0,1),m*3);
    }
    if(moving&&age<.44)for(let i=0;i<8;i++){
      const a=grain(j.seed,i+3)*TAU,n=grain(j.seed,i+23),t=age/(.33+n*.12);
      if(t>=1)continue;
      const radial=sz*(.22+(.64+n*1.17)*t),x=p.x+Math.cos(a)*radial,y=p.y+Math.sin(a)*radial*.52+sz*.82*t*t;
      const r=sz*(.023+n*.037),dy=Math.sin(a)*2;
      g.save();g.globalAlpha=(1-t)*.95;g.fillStyle=i%3===0?'#4b3b36':t<.45?'#ffcc80':'#c0784b';
      g.beginPath();g.moveTo(x-r*1.9,y-dy);g.lineTo(x+r,y-r);g.lineTo(x+r*1.6,y+dy);g.lineTo(x-r*.58,y+r);g.closePath();g.fill();g.restore();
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
    if(t<.28)star(p.x,p.y,base*(.26+.16*Math.sin(t/.28*Math.PI)),j.seed*TAU);
  }
  function update(dt){
    kick=Math.min(1,kick+dt/.23);
    if(sleeve)sleeve.position.z=reduced.matches?0:.34*Math.sin(Math.PI*Math.min(1,kick/.33)/2)*(1-kick)**1.7;
    const seat=host.state.crewView==='main'&&!host.state.tier&&!host.state.disabled&&!host.paused;
    const nw=world.clientWidth,nh=world.clientHeight,changed=nw!==w||nh!==h;
    if(!jobs.length&&!seat){if(!c.hidden){g.clearRect(0,0,w,h);c.hidden=true;}rest=false;return;}
    if(rest&&!jobs.length&&seat&&!changed)return;
    if(changed){w=c.width=nw;h=c.height=nh;}
    c.hidden=false;g.clearRect(0,0,w,h);const base=clamp(Math.min(w,h)*.087,24,51);
    if(seat)seatLip(base);
    rest=!jobs.length&&seat;
    for(let i=0;i<jobs.length;i++){const j=jobs[i];j.kind==='shot'?shot(j,base):j.kind==='puff'?puff(j,base):impact(j,base);j.age+=dt;}
    for(let i=jobs.length-1;i>=0;i--)if(jobs[i].age>jobs[i].life)jobs.splice(i,1);
  }
  function dispose(){jobs.length=0;c.remove();if(sleeve)sleeve.position.z=0;}
  return {launch,hit,puff:puffAt,update,dispose};
}
