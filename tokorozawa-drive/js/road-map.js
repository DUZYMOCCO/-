// The map bake rotates local +X to 6° east of north. Map Y increases southward.
import { YURA_SPEC } from './yura-site.js?v=67';
const theta = 6 * Math.PI / 180;
const sin = Math.sin(theta), cos = Math.cos(theta);
const east = (x,z) => sin*x + cos*z;
const south = (x,z) => -cos*x + sin*z;
const clamp = (v,min,max) => Math.min(max,Math.max(min,v));
const directions = ['周回コース全体を表示', '地図をたたむ', '周辺地図を表示'];

function prepare(data) {
  const streets = [[],[],[]], loops = data.loops || [];
  // Store the world coordinates once. Repaint only when panning beyond the cache margin.
  for (const road of data.roads) {
    const points = road.points;
    if (points.length < 2) continue;
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
    for (const [x,z] of points) {
      x0=Math.min(x0,x); z0=Math.min(z0,z);
      x1=Math.max(x1,x); z1=Math.max(z1,z);
    }
    streets[road.width>=9 ? 2 : road.width>=5.5 ? 1 : 0].push({points,x0,z0,x1,z1});
  }
  const landmarks = [[0,0,'店','#ffc77e']];
  if (data.seven) landmarks.push([...data.seven,'7','#34d399']);
  if (data.home) landmarks.push([...data.home,'家','#f5aaaa']);
  if (data.school) landmarks.push([...data.school,data.kita?'小':'学','#a2dcff']);
  if (data.kita) landmarks.push([...data.kita,'高','#b0ebc2']);
  let left=0,right=0,top=0,bottom=0;
  for (const line of [landmarks,...loops]) for (const [x,z] of line) {
    const e=east(x,z), s=south(x,z);
    left=Math.min(left,e); right=Math.max(right,e);
    top=Math.min(top,s); bottom=Math.max(bottom,s);
  }
  landmarks.push(...(data.shops || []));
  return {streets,loops,landmarks,left,right,top,bottom};
}

function polyline(ctx,points) {
  if (points.length<2) return;
  ctx.moveTo(points[0][0],points[0][1]);
  for (let i=1;i<points.length;i++) ctx.lineTo(points[i][0],points[i][1]);
}

function paintRoads(layer,plan,box) {
  const {e,s,scale,w,h,dpr}=box, k=scale*dpr;
  layer.width=Math.ceil(w*dpr); layer.height=Math.ceil(h*dpr);
  const ctx=layer.getContext('2d');
  ctx.setTransform(sin*k,-cos*k,cos*k,sin*k,(w/2-e*scale)*dpr,(h/2-s*scale)*dpr);
  ctx.lineCap='round'; ctx.lineJoin='round';
  const x=sin*e-cos*s,z=cos*e+sin*s,r=Math.hypot(w,h)/scale/2+10;
  for(let i=0;i<3;i++){
    ctx.beginPath();
    for (const road of plan.streets[i]) {
      if(road.x1<x-r || road.x0>x+r || road.z1<z-r || road.z0>z+r)continue;
      polyline(ctx,road.points);
    }
    ctx.lineWidth=Math.max([.85,1.4,2.2][i]/scale,[2.4,4.8,7.2][i]);
    ctx.strokeStyle=['#44586c','#758898','#aebdcc'][i];
    ctx.stroke();
  }
  for(const loop of plan.loops){
    ctx.beginPath(); polyline(ctx,loop);
    ctx.lineWidth=4.3/scale; ctx.strokeStyle='#0b494c'; ctx.stroke();
    ctx.lineWidth=2.4/scale; ctx.strokeStyle='#68ead1'; ctx.stroke();
  }
}

function dot(ctx,x,y,r,color) {
  ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI); ctx.fillStyle=color; ctx.fill();
}

function drawSigns(ctx,plan,w,h,e,s,scale,px,py,angle) {
  const ink='#0c1b2b';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.font='bold 11px system-ui,sans-serif';
  let previous;
  // Nearby only, so the outlying bathhouse never changes the bounds of the town loop.
  const [bx,bz]=YURA_SPEC.center;
  const nearSpa=Math.hypot(east(bx,bz)-e,south(bx,bz)-s)<285;
  const pins=nearSpa ? [...plan.landmarks,[bx,bz,YURA_SPEC.mapPin.label,YURA_SPEC.mapPin.color]] : plan.landmarks;
  for (const [x,z,name,color] of pins) {
    const u=w/2+(east(x,z)-e)*scale,v=h/2+(south(x,z)-s)*scale;
    const dx=u-w/2,dy=v-h/2;
    const fit=Math.max(1,Math.abs(dx)/(w/2-12),Math.abs(dy)/(h/2-12));
    let a=w/2+dx/fit,b=h/2+dy/fit;
    if (a>w-32 && b<30) b=32;
    if (a<52 && b>h-25) b=h-26;
    // Offset labels near the car and keep a leader pointing to the actual landmark.
    if (Math.hypot(a-px,b-py)<22) a=px+(px<w/2 ? 23 : -23);
    if (previous && Math.hypot(a-previous[0],b-previous[1])<21)
      b=previous[1]+(previous[1]>h/2 ? -21 : 21);
    a=clamp(a,11,w-11); b=clamp(b,11,h-11);
    ctx.beginPath(); ctx.moveTo(a,b); ctx.lineTo(u,v);
    ctx.strokeStyle=color; ctx.lineWidth=1.6; ctx.stroke();
    dot(ctx,a,b,10,ink); dot(ctx,a,b,8.5,color);
    ctx.fillStyle=ink; ctx.fillText(name,a,b+.5);
    previous=[a,b];
  }
  ctx.fillStyle='#f3f8ff'; ctx.strokeStyle=ink; ctx.lineWidth=3;
  ctx.strokeText('N',w-13,14); ctx.fillText('N',w-13,14);
  const length=[500,200,100,50,20,10].find(m=>m*scale<=40) || 10;
  const scaleLabel=length+'m';
  ctx.font='bold 10px system-ui,sans-serif';
  ctx.strokeText(scaleLabel,23,h-14); ctx.fillText(scaleLabel,23,h-14);
  ctx.fillRect(23-length*scale/2,h-7,length*scale,1.5);
  ctx.save();
  ctx.translate(px,py); ctx.rotate(angle);
  ctx.beginPath(); ctx.moveTo(0,-11);ctx.lineTo(7.2,7);ctx.lineTo(0,4);ctx.lineTo(-7.2,7);ctx.closePath();
  ctx.lineJoin='round'; ctx.lineWidth=4.5; ctx.strokeStyle=ink; ctx.stroke();
  ctx.lineWidth=1.7; ctx.strokeStyle='#fff'; ctx.stroke();
  ctx.fillStyle='#ff7146'; ctx.fill();
  ctx.restore();
}

export function createRoadMap(parentElement) {
  const doc=parentElement.ownerDocument, win=doc.defaultView;
  const button=doc.createElement('button'),canvas=doc.createElement('canvas'),layer=doc.createElement('canvas');
  const ctx=canvas.getContext('2d');
  button.id='k3-road-map'; button.type='button';
  button.style.cssText='display:none;position:absolute;left:max(10px,env(safe-area-inset-left,0px));top:max(10px,env(safe-area-inset-top,0px));z-index:17;background:rgba(12,24,40,.91);border:1px solid #96b5d573;border-radius:12px;box-shadow:0 3px 10px #0004;overflow:hidden;cursor:pointer;padding:0;touch-action:manipulation;';
  canvas.style.cssText='display:block;pointer-events:none';
  button.append(canvas); parentElement.append(button);
  let data=null,plan=null,mode=0,dirty=true,visible=false,cache=null,last=null,disposed=false;
  let w,h,dpr;

  function resize() { dirty=true; }
  function cycle() { mode=(mode+1)%3; dirty=true; button.blur(); }
  button.addEventListener('click',cycle);
  win.addEventListener('resize',resize);

  function layout() {
    const width=parentElement.clientWidth,height=parentElement.clientHeight;
    w=mode===2 ? 40 : mode===1 ? Math.min(316,width*.48,height*.68) :
      clamp(Math.min(width*.35,height*.31),104,184);
    w=Math.round(w);
    h=mode===2 ? 40 : Math.round(Math.max(88,Math.min(w*(mode ? .95 : .82),height-105)));
    dpr=Math.min(2,win.devicePixelRatio || 1);
    canvas.width=Math.ceil(w*dpr); canvas.height=Math.ceil(h*dpr);
    canvas.style.width=w+'px'; canvas.style.height=h+'px';
    ctx.setTransform(dpr,0,0,dpr,0,0);
    button.title=directions[mode]; button.setAttribute('aria-label',button.title);
    dirty=false; last=null; cache=null;
    if(mode===2){
      ctx.beginPath(); polyline(ctx,[[10,27],[17,13],[24,25],[30,12]]);
      ctx.lineWidth=2.5; ctx.strokeStyle='#68ead1'; ctx.stroke();
      dot(ctx,10,27,3,'#fff'); dot(ctx,30,12,3,'#ffc77e');
    }
  }

  function update(player,readRoadData) {
    if(disposed)return;
    // No work for a hidden/closed map; when reopened this reads the latest list.
    const roadData=player && mode!==2 ? (typeof readRoadData==='function' ? readRoadData() : readRoadData) : null;
    const active=!!player && (mode===2 || !!roadData?.roads?.length);
    if(active!==visible){
      visible=active; button.style.display=visible ? 'block' : 'none';
    }
    if(!active)return;
    if(dirty)layout();
    if(mode===2)return;
    if(data!==roadData){
      data=roadData; plan=prepare(data); cache=null; last=null;
    }
    const pe=east(player.x,player.z),ps=south(player.x,player.z);
    const angle=Math.PI/2+theta-player.carYaw;
    const margin=mode===1 ? 0 : 42;
    if(!cache || Math.abs(pe-cache.e)*cache.scale>margin+(mode===1 ? w/2-12 : 0) ||
       Math.abs(ps-cache.s)*cache.scale>margin+(mode===1 ? h/2-12 : 0)){
      let e=pe,s=ps,scale=w/215;
      if(mode===1){
        const l=Math.min(plan.left,pe),r=Math.max(plan.right,pe);
        const t=Math.min(plan.top,ps),b=Math.max(plan.bottom,ps);
        e=(l+r)/2; s=(t+b)/2; scale=Math.min((w-46)/Math.max(160,r-l),(h-46)/Math.max(160,b-t));
      }
      cache={e,s,scale,w:w+margin*2,h:h+margin*2,dpr};
      paintRoads(layer,plan,cache);
      last=null;
    }
    const {scale}=cache;
    if(last && Math.abs(angle-last.angle)<.012 && Math.hypot(pe-last.e,ps-last.s)*scale<.3)return;
    last={e:pe,s:ps,angle};
    const e=mode ? cache.e : pe, s=mode ? cache.s : ps;
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(layer,(cache.e-e)*scale-margin,(cache.s-s)*scale-margin,cache.w,cache.h);
    drawSigns(ctx,plan,w,h,e,s,scale,w/2+(pe-e)*scale,h/2+(ps-s)*scale,angle);
  }

  function dispose() {
    disposed=true;
    button.removeEventListener('click',cycle); win.removeEventListener('resize',resize);
    button.remove(); layer.width=0; canvas.width=0;
    data=plan=cache=last=null;
  }
  return {update,dispose};
}
