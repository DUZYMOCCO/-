// Isolated art review; not imported by the game.
import {createGait, gaitDrawOps, gaitPose, rigOf, stepGaitWorld} from '../../js/gait.js';
import {PLATE, PATH, ENTRY, FOREGROUND} from './layout.mjs';

const HERO = '../../assets/sprites/gait-hero.webp';
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const W = PLATE.width, H = PLATE.height, GROUND_SQUASH = 0.6;
const px = (u) => u * W, py = (v) => v * H;
const speed = 115;
const SCENIC_SPEED = 101;
// This courtyard plate has ground-level entrances around 185–210 world px.
// The painted body is around 82 from hat to planted sole at field size;
// at 1.65, it reads around 135 without sharing a camera scale with the walls.
const HERO_TOWN_SCALE = 1.65;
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
let plate, eave, heroImage, showHero = false, ready = false, cssW=0,cssH=0,unit=1,last=0,request=0;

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
function enter() {
  const left = Math.min(W/2, cssW/(2*unit));
  const right = Math.max(W/2, W-cssW/(2*unit));
  hero.x=clamp(px(ENTRY[0]),left,right);
  hero.y=py(ENTRY[1]);hero.dir=1;hero.gait=createGait('hero');
}
function resize() {
  const r=board.getBoundingClientRect(); cssW=Math.max(1,r.width);cssH=Math.max(1,r.height);
  // Same zoom rule as the main renderer; render pixel budget independent of the zoom.
  unit=Math.max(.62,Math.min(1.14,Math.min(cssW,cssH)/580));
  const dpr=Math.min(devicePixelRatio||1,1.65,1600/cssW,1000/cssH);
  canvas.width=Math.max(1,Math.round(cssW*dpr)); canvas.height=Math.max(1,Math.round(cssH*dpr));
  if(!initialized&&ready){enter();initialized=true;}
  updateCamera(true); redraw();
}
let initialized = false;
function paintHero() {
  ctx.save();ctx.translate(hero.x,hero.y);ctx.scale(HERO_TOWN_SCALE,HERO_TOWN_SCALE);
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
  ctx.scale(unit,unit);ctx.translate(-camera.x,-camera.y);
  ctx.drawImage(plate,0,0,W,H);
  if(showHero) {
    paintHero();
    // True transparent eave mask, locked to the source; at idle there is
    // no frame loop, and the few occlusion frames cost one extra blit.
    if(hero.x+71>FOREGROUND.x && hero.y+7>FOREGROUND.y)
      ctx.drawImage(eave,FOREGROUND.x,FOREGROUND.y,FOREGROUND.w,FOREGROUND.h);
  }
  ctx.restore();
}
function movement() {
  let x=0,y=0;
  for(const id of [...held,...pointers.values()]) {
    const [dx,dy]=directions.get(id);x+=dx;y+=dy;
  }
  if(!showHero)y=0;
  const length=Math.hypot(x,y)||1;
  return [x/length,y/length];
}
function tick(t) {
  request=0;
  if(!ready)return;
  const dt=clamp(last ? (t-last)/1000 : 1/60,0,.045);last=t;
  const [vx,vy]=movement(), x0=hero.x,y0=hero.y;
  if (vx||vy) {
    const pad=showHero?0:cssW/(2*unit);
    const minX=showHero?px(PATH[0][0]):Math.min(W/2,pad);
    const maxX=showHero?px(PATH.at(-1)[0]):Math.max(W/2,W-pad);
    const x=clamp(hero.x+vx*(showHero?speed:SCENIC_SPEED)*dt,minX,maxX);
    const [top,bottom]=strip(x);
    hero.x=x;
    if(showHero)hero.y=clamp(hero.y+vy*speed*GROUND_SQUASH*dt,top,bottom);
    if(vx)hero.dir=Math.sign(vx);
  }
  const dx=hero.x-x0,dy=hero.y-y0;
  // Foot pinning operates in the original rig's units. Convert map
  // coordinates and traveled distance, then draw the scale around its soles.
  if(showHero)stepGaitWorld(hero.gait,dt,hero.x/HERO_TOWN_SCALE,hero.y/HERO_TOWN_SCALE,
    dx/HERO_TOWN_SCALE,dy/HERO_TOWN_SCALE,{dirX:hero.dir,dash:false});
  const cameraPending=updateCamera();
  draw();
  const settling=showHero&&(hero.gait.mode!=='idle'||Math.abs(hero.gait.settleY)>.04||Math.abs(hero.gait.settleLean)>.015);
  if (cameraPending||settling||Math.abs(dx)+Math.abs(dy)>.005) redraw();
  else last=0;
}
function redraw(){if(ready&&!request)request=requestAnimationFrame(tick);}
function playerInput(e,down) {
  const key=e.key.length===1?e.key.toLowerCase():e.key;
  if(!directions.has(key)||e.metaKey||e.altKey||e.ctrlKey)return;
  if(e.repeat&&held.has(key)){e.preventDefault();return;}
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
look.onclick=()=>{
  showHero=!showHero;held.clear();pointers.clear();hero.gait=createGait('hero');
  look.setAttribute('aria-pressed',showHero);
  look.textContent=showHero?'人物を消す':'人物を出す';
  hint.textContent=showHero?'矢印を長押しして歩く':'左右で通りを眺める';
  for(const key of ['ArrowUp','ArrowDown'])
    document.querySelector('[data-key="'+key+'"]').hidden=!showHero;
  redraw();
};
document.querySelector('#reset').onclick=()=>{
  held.clear();pointers.clear();enter();updateCamera(true);redraw();
};
new ResizeObserver(resize).observe(board);
Promise.all([load(PLATE.url),load(HERO),load(FOREGROUND.url)]).then(([map,atlas,front])=>{
  plate=map;heroImage=atlas;eave=front;ready=true;
  loading.hidden=true;resize();
}).catch(()=>{loading.textContent='町並みを開けませんでした。画像とプレビューを同じ場所に置いて、再読み込みしてください。';});
