// North-up, using the same +6° game frame and origin as road-map.js.
import {createPlanGround} from './plan-ground.js?v=30';

const angle=Math.PI/30,s=Math.sin(angle),c=Math.cos(angle);
export const northUp=(x,z)=>[s*x+c*z,-c*x+s*z];
export const localXZ=(e,d)=>[s*e-c*d,c*e+s*d];
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const colors=['#68e1c1','#ffbf57','#91b4e3'];
const phases=['建物あり','建築予定','広域計画'];
export const blockId=(town,serial)=>town.slice(5)+'-'+String(serial).padStart(3,'0');

function extent(){return {l:Infinity,r:-Infinity,t:Infinity,b:-Infinity};}
function include(box,x,y){
  box.l=Math.min(box.l,x);box.r=Math.max(box.r,x);
  box.t=Math.min(box.t,y);box.b=Math.max(box.b,y);
}
function path(rings,scale,box){
  const shape=new Path2D();
  for(const ring of rings){
    for(let i=0;i<ring.length;i+=2){
      const [x,y]=northUp(ring[i]/scale,ring[i+1]/scale);
      include(box,x,y);
      if(i)shape.lineTo(x,y);else shape.moveTo(x,y);
    }
    shape.closePath();
  }
  return shape;
}
function prepareCity(data){
  const all=extent();
  const towns=data.areas.map(([code,name,x,z,counts,parts],i)=>{
    const box=extent(),polygon=new Path2D();
    for(const rings of parts)polygon.addPath(path(rings,1,box));
    include(all,box.l,box.t);include(all,box.r,box.b);
    return {code,name,counts,i,box,polygon,anchor:northUp(x,z),size:(box.r-box.l)*(box.b-box.t)};
  });
  for(const t of towns){
    const namesakes=towns.filter(a=>a.name===t.name);
    t.display=namesakes.length>1?t.name+'（'+t.code.slice(5)+'）':t.name;
  }
  return {towns,all,ordered:[...towns].sort((a,b)=>b.size-a.size)};
}
function prepareBlocks(rows,scale){
  return rows.map(([ti,id,stage,...rings])=>{
    const box=extent();
    return {ti,id,stage,polygon:path(rings,scale,box),box};
  });
}
function square(r){return path([[-r,-r,r,-r,r,r,-r,r]],1,extent());}
const districtNames=['美原町','緑町','並木','小手指町','東所沢','松が丘','三ケ島','狭山ケ丘','北所沢町','中新井'];
const sum=values=>values.reduce((a,b)=>a+b,0);

export function createCityPlan(root,view,game,resetInputs){
  const slot=root.querySelector('#k3-menu-plan-slot')||root.querySelector('.k3-hud-tr');
  const toggle=document.createElement('button');
  toggle.type='button';toggle.id='k3-plan-btn';toggle.hidden=true;
  toggle.title='所沢市の区画図（M）';toggle.textContent='🗺️ 区画図';
  slot.prepend(toggle);
  const panel=document.createElement('dialog');panel.className='k3-plan';panel.setAttribute('aria-label','所沢市の街区計画');
  panel.innerHTML=`
    <div class="kp-top">
      <strong>所沢市<span>区画図</span></strong>
      <select aria-label="町名から選ぶ"><option value="">町名から選ぶ</option></select>
      <button data-do="close" aria-label="区画図を閉じる">✕</button>
    </div>
    <div class="kp-sheet">
      <canvas aria-label="所沢市の町丁と街区。ドラッグで移動、タップで選択"></canvas>
      <div class="kp-tools">
        <button data-do="all">全市</button><button data-do="here">現在地</button>
        <button data-do="drive" title="表示中の地点の最寄り道路へ車で移動">車で行く</button>
        <button data-do="in" class="kp-zoom" aria-label="拡大">＋</button><button data-do="out" class="kp-zoom" aria-label="縮小">−</button>
      </div>
      <div class="kp-readout"><b></b><span></span></div>
      <output></output>
    </div>
    <div class="kp-foot">
      <div><span>建物あり</span><span>建築予定</span><span>広域計画</span></div>
      <label><input type="checkbox" checked>地面に予定線</label>
      <small>ゲーム内の制作計画　地図は国土地理院・CODH（国勢調査2020）の資料を加工</small>
    </div>`;
  root.appendChild(panel);
  const q=sel=>panel.querySelector(sel);
  const canvas=q('canvas'),ctx=canvas.getContext('2d'),select=q('select'),lines=q('input'),notice=q('output');
  const ground=createPlanGround(view.scene,view.store.miharaTown);
  const abort=new AbortController(),pending=new Map(),loaded={},retryAt={};
  const frame=square(2000),detail=square(500);
  const legend=panel.querySelectorAll('.kp-foot div span');
  const coverage=['詳細 1 km','広域 4 km','市域'];
  let w=0,h=0,dpr=1,k=1,min=1,e=0,d=0;
  let selected=null,block=null,city=null,local=null,outer=null,dead=false,manual=false,full=true,moved=false,raf=0;
  const pointers=new Map();
  function say(msg){notice.textContent=msg;notice.hidden=!msg;}
  function request(key){
    if(dead||loaded[key]||pending.has(key)||Date.now()<(retryAt[key]||0))return;
    const url=new URL('../assets/map/plan/'+key+'.json?v=30',import.meta.url);
    pending.set(key,fetch(url,{signal:abort.signal}).then(r=>{
      if(!r.ok)throw Error('HTTP '+r.status);
      return r.json();
    }).then(data=>{
      if(dead)return;
      if(key==='city'){
        city=prepareCity(data);
        for(const t of [...city.towns].sort((a,b)=>a.name.localeCompare(b.name,'ja')))
          select.add(new Option(t.display,String(t.i)));
        if(panel.open)fit(city.all,true);
      }else if(key==='outer')outer=prepareBlocks(data,1);
      loaded[key]=key==='local'?data:key==='city'?{scale:data.scale}:true;
      delete retryAt[key];
      if(panel.open){if(city&&!retryAt.local)say('');schedule();}
    }).catch(err=>{
      if(dead)return;
      retryAt[key]=Date.now()+5000;
      if(panel.open)say(key==='outer'?'広域の街区は未読込です。町境を表示中':'区画データを取得できません。再度開いてください');
      console.warn('[city-plan]',key,err.message);
    }).finally(()=>pending.delete(key)));
  }
  function scaleFor(area){
    const shrink=city&&area===city.all;
    return Math.min(Math.max(1,w-(shrink?44:28))/Math.max(area.r-area.l,1),
      Math.max(1,h-(shrink?64:32))/Math.max(area.b-area.t,1));
  }
  function fit(area,all=false){
    const pad=all?1:.79;
    e=(area.l+area.r)/2;d=(area.t+area.b)/2;k=clamp(scaleFor(area)*pad,min,4);
    full=all;schedule();
  }
  function resize(){
    if(!panel.open)return;
    const rect=canvas.getBoundingClientRect();
    w=Math.max(1,rect.width);h=Math.max(1,rect.height);
    dpr=Math.min(2,window.devicePixelRatio||1);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    if(city){
      min=scaleFor(city.all);
      if(full)fit(city.all,true);
      else k=clamp(k,min,4);
    }
    schedule();
  }
  function schedule(){
    if(!raf&&panel.open&&!dead)raf=requestAnimationFrame(()=>{raf=0;if(panel.open)draw();});
  }
  function project(x,y){return [(x-e)*k+w/2,(y-d)*k+h/2];}
  function playerPoint(){return northUp(game.player.x,game.player.z);}
  function setArea(t){
    selected=t;block=null;select.value=t?String(t.i):'';
  }
  function here(){
    if(!city)return;
    [e,d]=playerPoint();k=Math.min(1.35,Math.max(.35,Math.min(w,h)/545));
    setArea(city.towns.find(t=>ctx.isPointInPath(t.polygon,e,d,'evenodd')));
    full=false;schedule();
  }
  function overview(){
    if(!city)return;
    setArea(null);fit(city.all,true);
  }
  function zoom(f,x=w/2,y=h/2){
    if(!city)return;
    const next=clamp(k*f,min,4);
    if(next<=min+.00001){overview();return;}
    e+=(x-w/2)*(1/k-1/next);d+=(y-h/2)*(1/k-1/next);
    k=next;full=false;constrain();schedule();
  }
  function constrain(){
    const a=city.all;
    e=clamp(e,a.l,a.r);d=clamp(d,a.t,a.b);
  }
  function pick(x,y){
    if(!city)return;
    const u=e+(x-w/2)/k,v=d+(y-h/2)/k;
    const hit=obj=>u>=obj.box.l&&u<=obj.box.r&&v>=obj.box.t&&v<=obj.box.b&&ctx.isPointInPath(obj.polygon,u,v,'evenodd');
    const area=city.towns.find(hit),again=area&&area===selected;
    setArea(area);
    if(k>=.105){
      block=local?.find(hit)||outer?.find(hit)||null;
      if(block){selected=city.towns[block.ti];select.value=String(block.ti);}
    }else if(again)zoom(2,x,y);
    else if(area)fit(area.box);
    schedule();
  }
  function draw(){
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle='#0b1923';ctx.fillRect(0,0,w,h);
    if(!city){ctx.resetTransform();return;}
    if(loaded.local&&!local)local=prepareBlocks(loaded.local,loaded.city.scale);
    min=scaleFor(city.all);
    if(full){
      k=min;e=(city.all.l+city.all.r)/2;d=(city.all.t+city.all.b)/2;
      // Keep the south-west tip clear of the lower-left information panel.
      const tip=(city.all.r-city.all.l)*k/2;
      if(w/2-tip<192 && w>500)e-=Math.min(56,w/2-tip-12)/k;
    }
    const left=e-w/(2*k),top=d-h/(2*k),right=e+w/(2*k),bottom=d+h/(2*k);
    const visible=b=>b.r>=left&&b.l<=right&&b.b>=top&&b.t<=bottom;
    const close=k>=.105;
    const key=close?phases:coverage;
    legend.forEach((el,i)=>{if(el.textContent!==key[i])el.textContent=key[i];});
    // Town outlines are enough at city scale. Fetch outlying blocks only on zoom.
    const remote=close&&[left,right].some(x=>[top,bottom].some(y=>Math.max(...localXZ(x,y).map(Math.abs))>2000));
    if(remote&&!outer){
      request('outer');
      if(retryAt.outer)say('広域の街区は未読込です。町境を表示中');
    }else if(!retryAt.local)say('');
    const step=[5000,2000,1000,500,200,100,50,20,10].find(n=>k*n<=106)||10;
    ctx.setTransform(k*dpr,0,0,k*dpr,-left*k*dpr,-top*k*dpr);
    ctx.beginPath();
    for(let x=Math.ceil(left/step)*step;x<right;x+=step){ctx.moveTo(x,top);ctx.lineTo(x,bottom);}
    for(let y=Math.ceil(top/step)*step;y<bottom;y+=step){ctx.moveTo(left,y);ctx.lineTo(right,y);}
    ctx.strokeStyle='#284254';ctx.lineWidth=.52/k;ctx.stroke();
    ctx.lineJoin='round';
    for(const t of city.towns){
      if(!visible(t.box))continue;
      ctx.fillStyle=t===selected?'#275563':close?'#132638':'#1c354b';
      ctx.fill(t.polygon,'evenodd');
    }
    if(!close){
      ctx.fillStyle='#fcb94540';ctx.fill(frame);
      ctx.fillStyle='#52eab467';ctx.fill(detail);
    }else{
      for(const list of [local,outer])if(list)for(const b of list){
        if(!visible(b.box))continue;
        const color=colors[b.stage];
        ctx.fillStyle=color+(b===block?'b0':selected?.i===b.ti?'55':'29');
        ctx.fill(b.polygon,'evenodd');
        ctx.strokeStyle=b===block?'#fff':color;ctx.lineWidth=(b===block?2.7:k<.22 ? .65 : 1.25)/k;
        ctx.stroke(b.polygon);
      }
    }
    for(const t of city.towns){
      if(!visible(t.box))continue;
      ctx.lineWidth=(close?1.35:.96)/k;ctx.strokeStyle=close?'#abc8d1a8':'#80a2be';
      ctx.stroke(t.polygon);
    }
    if(selected){
      ctx.strokeStyle='#fff6d7';ctx.lineWidth=2.1/k;ctx.stroke(selected.polygon);
    }
    ctx.setLineDash([6/k,4/k]);ctx.lineWidth=1.6/k;ctx.strokeStyle='#f7cb78';ctx.stroke(frame);
    ctx.strokeStyle='#6edec9';ctx.stroke(detail);ctx.setLineDash([]);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const [px,py]=project(...playerPoint());
    const boxes=[[0,0,122,57],[w-86,0,w,h<340?196:232],[0,h-76,Math.min(295,w*.8),h],[px-13,py-13,px+13,py+13]];
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    function label(text,x,y,color,size){
      ctx.font='bold '+size+'px system-ui,sans-serif';
      const a=ctx.measureText(text).width/2+5,b=size*.74;
      if(x<a||x>w-a||y<b||y>h-b||boxes.some(([x0,y0,x1,y1])=>x+a>x0&&x-a<x1&&y+b>y0&&y-b<y1))return;
      boxes.push([x-a,y-b,x+a,y+b]);
      ctx.lineWidth=3.4;ctx.strokeStyle='#0b1923';ctx.strokeText(text,x,y);
      ctx.fillStyle=color;ctx.fillText(text,x,y);
    }
    if(close){
      for(const [x,z,name] of [
        [0,0,'店'],
        [-225,-439,'新所沢駅'],
        [-1059,505,'航空公園駅'],
        [-1077,-1993,'小手指駅'],
        [329,80,'所沢北高校'],
        [109,83,'美原小学校'],
        [-1093,1309,'航空記念公園'],
        [-2322,1151,'所沢駅'],
        [-601,4896,'東所沢駅'],
        [-2241,-471,'西所沢駅'],
        [-155,-4013,'狭山ヶ丘駅'],
        [980,-4498,'武蔵藤沢駅'],
        [-4553,-3249,'西武球場前駅'],
      ]){
        const [x0,y0]=project(...northUp(x,z));
        label(name,x0,y0-14,'#ffe5ae',12);
      }
    }
    const used=new Set();
    for(const t of city.ordered){
      if(!visible(t.box))continue;
      let name=t.name.replace(/^大字/,'');
      if(!close)name=name.replace(/[一二三四五六七八九十]+丁目$/,'');
      if(used.has(name))continue;
      if(!close&&t.size*k*k<Math.min(1050,400000*k*k)&&!districtNames.includes(name))continue;
      const count=boxes.length;
      label(name,...project(...t.anchor),t===selected?'#fff0bc':'#e7f0f7',close?13:11);
      if(boxes.length!==count)used.add(name);
    }
    if(k>.58)for(const list of [local,outer])if(list)for(const b of list){
      const box=b.box;
      if(!visible(box)||(box.r-box.l)*k<54||(box.b-box.t)*k<32)continue;
      const x=(box.l+box.r)/2,y=(box.t+box.b)/2;
      if(ctx.isPointInPath(b.polygon,x*dpr,y*dpr,'evenodd'))
        label(String(b.id).padStart(3,'0'),...project(x,y),colors[b.stage],10);
    }
    ctx.beginPath();ctx.arc(px,py,5.5,0,Math.PI*2);ctx.fillStyle='#ff7650';ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=2.4;ctx.stroke();
    ctx.fillStyle='#081928bc';ctx.fillRect(7,7,Math.max(step*k+14,58),51);
    ctx.fillStyle='#ccdee9';ctx.font='bold 11px system-ui';ctx.textAlign='left';
    ctx.fillText('↑ N',13,19);ctx.fillRect(14,37,step*k,1.5);
    ctx.fillText(step>=1000?step/1000+' km':step+' m',14,48);
    const total=city.towns.reduce((n,a)=>n+sum(a.counts),0);
    q('.kp-readout b').textContent=block?selected.name+'　'+blockId(selected.code,block.id):selected?.display||(full?'所沢市全域':'所沢市');
    q('.kp-readout span').textContent=block?phases[block.stage]+'　／　ゲーム内街区':
      selected?phases.map((p,i)=>p+' '+selected.counts[i]).filter((_,i)=>selected.counts[i]).join('　'):
      city.towns.length+'町丁・字　／　'+total.toLocaleString('ja-JP')+'街区';
    // Hit testing receives north-up metres, independent of backing-store DPR.
    ctx.resetTransform();
  }
  function open(){
    if(panel.open||game.phase!=='spectate')return;
    resetInputs();panel.showModal();manual=true;
    // Opening again is an explicit retry even when background fetches back off.
    for(const key of ['city','local','outer'])delete retryAt[key];
    say(city?'':'区画図を読み込み中…');
    request('city');request('local');
    resize();overview();
  }
  function close(){
    if(!panel.open)return;
    pointers.clear();panel.close();
    const focusTarget=root.querySelector('#k3-menu-btn')||toggle;
    focusTarget.focus({preventScroll:true});
  }
  function keydown(ev){
    if(game.phase!=='spectate')return false;
    const key=ev.key.toLowerCase();
    if(key==='m'&&!ev.altKey&&!ev.ctrlKey&&!ev.metaKey){
      if(!ev.repeat){if(panel.open)close();else open();}
      ev.preventDefault();return true;
    }
    if(!panel.open)return false;
    if(key==='escape'){ev.preventDefault();close();}
    else if(key==='+'||key==='=')zoom(1.6);
    else if(key==='-')zoom(1/1.6);
    return true;
  }
  function driveToView(){
    if(!city||game.phase!=='spectate')return;
    const [tx,tz]=localXZ(e,d);
    const town=view.store.miharaTown;
    const pose=town?.findNearestDrivePose?.(tx,tz);
    const rx=pose?pose.x:tx;
    const rz=pose?pose.z:tz;
    const yaw=pose?pose.yaw:0;
    const label=selected?selected.name:'選択地点';
    game.teleportDrive(rx,rz,yaw,label);
    close();
  }
  const actions={close,all:overview,here,drive:driveToView,in:()=>zoom(1.7),out:()=>zoom(1/1.7)};
  for(const b of panel.querySelectorAll('button'))b.onclick=actions[b.dataset.do];
  toggle.onclick=open;
  panel.oncancel=event=>{event.preventDefault();close();};
  select.onchange=()=>{
    if(!city||!select.value){overview();return;}
    const area=city.towns[Number(select.value)];
    setArea(area);fit(area.box);
  };
  const position=ev=>{
    const rect=canvas.getBoundingClientRect();
    return [ev.clientX-rect.left,ev.clientY-rect.top];
  };
  function center(){
    const [a,b]=pointers.values();
    if(!b)return [...a,0];
    return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.hypot(a[0]-b[0],a[1]-b[1])];
  }
  let initial;
  canvas.onpointerdown=ev=>{
    if(!city||pointers.size>=2)return;
    canvas.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId,position(ev));
    initial=center();moved=pointers.size>1;
  };
  canvas.onpointermove=ev=>{
    if(!pointers.has(ev.pointerId))return;
    const prev=center();
    pointers.set(ev.pointerId,position(ev));
    const [x,y,gap]=center();
    moved=moved||Math.hypot(x-initial[0],y-initial[1])>4;
    if(!moved)return;
    e-=(x-prev[0])/k;d-=(y-prev[1])/k;full=false;
    if(gap&&prev[2])zoom(gap/prev[2],x,y);
    constrain();schedule();
  };
  canvas.onpointerup=ev=>{
    if(!pointers.delete(ev.pointerId))return;
    if(!moved)pick(...position(ev));
  };
  canvas.onlostpointercapture=canvas.onpointercancel=ev=>pointers.delete(ev.pointerId);
  canvas.onwheel=ev=>{
    ev.preventDefault();zoom(ev.deltaY<0?1.25:.8,...position(ev));
  };
  function update(){
    const active=game.phase==='spectate';
    if(toggle.hidden===active)toggle.hidden=!active;
    if(!active){manual=false;if(panel.open)close();}
    const p=game.player;
    const visible=active&&lines.checked&&(manual||Math.max(Math.abs(p.x),Math.abs(p.z))>385||p.travelMode==='fly');
    if(visible&&!loaded.local)request('local');
    ground.update(visible?p:null,loaded.local,4);
  }
  function dispose(){
    dead=true;abort.abort();cancelAnimationFrame(raf);ground.dispose();
    if(panel.open)panel.close();
    panel.remove();toggle.remove();
  }
  return {update,dispose,resize,keydown,get open(){return panel.open;}};
}
