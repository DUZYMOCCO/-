// Isolated art review; not imported by the game.
import {createGait, gaitDrawOps, gaitPose, rigOf, stepGaitWorld} from '../../js/gait.js';
import {PLATE, PATH, ENTRY, FOREGROUND} from './layout.mjs';

const HERO = '../../assets/sprites/gait-hero.webp';
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const W = PLATE.width, H = PLATE.height, GROUND_SQUASH = 0.6;
const px = (u) => u * W, py = (v) => v * H;
const speed = 115;
const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d', {alpha:false});
const loading = document.querySelector('#loading'), board = canvas.parentElement;
const look = document.querySelector('#look'), hint = document.querySelector('#hint');
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const directions = new Map([['ArrowLeft',[-1,0]],['a',[-1,0]],['ArrowRight',[1,0]],['d',[1,0]],['ArrowUp',[0,-1]],['w',[0,-1]],['ArrowDown',[0,1]],['s',[0,1]]]);
const held = new Set(), pointers = new Map();
const hero = {x:px(ENTRY[0]), y:py(ENTRY[1]), dir:1, gait:createGait('hero')};
const camera = {x:hero.x, y:hero.y};
const rig = rigOf('hero'), fixed = createGait('hero'), pose = {}, ops = [];
const point = new Path2D();
point.ellipse(0,0,20,20 * GROUND_SQUASH,0,0,Math.PI * 2);
let plate, eave, heroImage, pausedForView = false, ready = false, cssW=0,cssH=0,unit=1,last=0,request=0;

function load(url) {
  return new Promise((resolve,reject) => {
    const img = new Image(); img.decoding = 'async'; img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(url)); img.src = url;
  });
}
function strip(x) {
  const at = clamp(x / W, PATH[0][0], PATH.at(-1)[0]);
  for (let i=1; i<PATH.length; i++) {
    if (at > PATH[i][0]) continue;
    const [left,topA,bottomA] = PATH[i-1], [right,topB,bottomB] = PATH[i], t = (at-left)/(right-left);
    return [py(topA+(topB-topA)*t),py(bottomA+(bottomB-bottomA)*t)];
  }
}
function updateCamera(snap = false) {
  const targetX=clamp(hero.x,Math.min(W/2,cssW/(2*unit)),Math.max(W/2,W-cssW/(2*unit)));
  const targetY=clamp(H*.55+(hero.y-py(ENTRY[1]))*.27,Math.min(H/2,cssH/(2*unit)),Math.max(H/2,H-cssH/(2*unit)));
  if (snap || quiet.matches) { camera.x=targetX; camera.y=targetY; return false; }
  const dx=targetX-camera.x,dy=targetY-camera.y;
  if (Math.hypot(dx,dy)<.12) {camera.x=targetX;camera.y=targetY;return false;}
  camera.x+=dx*.28; camera.y+=dy*.28; return true;
}
function resize() {
  const r=board.getBoundingClientRect(); cssW=Math.max(1,r.width);cssH=Math.max(1,r.height);
  // Same zoom rule as the main renderer; render pixel budget independent of the zoom.
  unit=Math.max(.62,Math.min(1.14,Math.min(cssW,cssH)/580));
  const dpr=Math.min(devicePixelRatio||1,1.65,1600/cssW,1000/cssH);
  canvas.width=Math.max(1,Math.round(cssW*dpr)); canvas.height=Math.max(1,Math.round(cssH*dpr));
  updateCamera(true); redraw();
}
function paintHero() {
  ctx.save();ctx.translate(hero.x,hero.y);
  ctx.fillStyle='rgba(27,20,15,.33)';ctx.fill(point);ctx.translate(0,rig.params.anchorY||0);
  ctx.scale(hero.dir,1);
  const p=gaitPose('hero',quiet.matches ? fixed : hero.gait,pose);
  for (const op of gaitDrawOps('hero',p,ops)) {
    const part=rig.parts[op.part];
    ctx.save();ctx.translate(op.x,op.y);ctx.rotate(op.rot||0);ctx.scale(1,op.scaleY||1);
    ctx.drawImage(heroImage,...part.rect,-part.pivotX,-part.pivotY,part.w,part.h);ctx.restore();
  }
  ctx.restore();
}
function draw() {
  if (!ready) return;
  ctx.setTransform(canvas.width / cssW,0,0,canvas.height / cssH,0,0);
  ctx.fillStyle='#29231c';ctx.fillRect(0,0,cssW,cssH);
  ctx.save();ctx.translate(cssW/2,cssH/2);
  if(pausedForView) {
    const fit=Math.min(cssW/W,cssH/H);
    ctx.scale(fit,fit);ctx.drawImage(plate,-W/2,-H/2,W,H);
  } else {
    ctx.scale(unit,unit);ctx.translate(-camera.x,-camera.y);
    ctx.drawImage(plate,0,0,W,H); paintHero();
    // True transparent eave mask, locked to the source; at idle there is
    // no frame loop, and the few occlusion frames cost one extra blit.
    if(hero.x+43>FOREGROUND.x && hero.y+5>FOREGROUND.y)
      ctx.drawImage(eave,FOREGROUND.x,FOREGROUND.y,FOREGROUND.w,FOREGROUND.h);
  }
  ctx.restore();
}
function movement() {
  let x=0,y=0;
  for(const id of [...held,...pointers.values()]) {
    const [dx,dy]=directions.get(id);x+=dx;y+=dy;
  }
  const length=Math.hypot(x,y)||1;
  return [x/length,y/length];
}
function tick(t) {
  request=0;
  if(!ready)return;
  const dt=clamp(last ? (t-last)/1000 : 1/60,0,.045);last=t;
  const [vx,vy]=movement(), x0=hero.x,y0=hero.y;
  if (!pausedForView && (vx||vy)) {
    const x=clamp(hero.x+vx*speed*dt,px(PATH[0][0]),px(PATH.at(-1)[0]));
    const [top,bottom]=strip(x);
    hero.x=x;hero.y=clamp(hero.y+vy*speed*GROUND_SQUASH*dt,top,bottom);
    if(vx)hero.dir=Math.sign(vx);
  }
  const dx=hero.x-x0,dy=hero.y-y0;
  stepGaitWorld(hero.gait,dt,hero.x,hero.y,dx,dy,{dirX:hero.dir,dash:false});
  const cameraPending=updateCamera();
  draw();
  if (!pausedForView && (vx||vy||cameraPending||hero.gait.mode!=="idle"||Math.abs(hero.gait.settleY)>.04||Math.abs(hero.gait.settleLean)>.015)) redraw();
  else last=0;
}
function redraw(){if(ready&&!request)request=requestAnimationFrame(tick);}
function playerInput(e,down) {
  const key=e.key.length===1?e.key.toLowerCase():e.key;
  if(!directions.has(key)||e.metaKey||e.altKey||e.ctrlKey)return;
  e.preventDefault();if(down)held.add(key);else held.delete(key);redraw();
}
addEventListener('keydown',e=>playerInput(e,true));addEventListener('keyup',e=>playerInput(e,false));
addEventListener('blur',()=>{held.clear();pointers.clear();redraw();});
for(const btn of document.querySelectorAll('[data-key]')) {
  btn.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;btn.setPointerCapture(e.pointerId);pointers.set(e.pointerId,btn.dataset.key);redraw();
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])btn.addEventListener(name,e=>{pointers.delete(e.pointerId);redraw();});
}
look.onclick=()=>{pausedForView=!pausedForView;held.clear();pointers.clear();look.setAttribute('aria-pressed',pausedForView);
  look.textContent=pausedForView?'歩く画面へ':'絵だけ見る';hint.textContent=pausedForView?'人物表示を消しています':'矢印を長押しして歩く';
  for(const btn of document.querySelectorAll('[data-key]'))btn.disabled=pausedForView;
  redraw();
};
document.querySelector('#reset').onclick=()=>{hero.x=px(ENTRY[0]);hero.y=py(ENTRY[1]);hero.dir=1;hero.gait=createGait('hero');
  held.clear();pointers.clear();updateCamera(true);redraw();
};
new ResizeObserver(resize).observe(board);
Promise.all([load(PLATE.url),load(HERO),load(FOREGROUND.url)]).then(([map,atlas,front])=>{
  plate=map;heroImage=atlas;eave=front;ready=true;
  loading.hidden=true;resize();
}).catch(()=>{loading.textContent='町並みを開けませんでした。画像とプレビューを同じ場所に置いて、再読み込みしてください。';});
