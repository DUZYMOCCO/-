// Bake the expensive procedural canvases once with bake_rural.py.
import { randomStream } from '../js/rural-site.js';

const {sin, cos, PI} = Math;
const tau = 2*PI;

function paper(w,h) {
  const canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  return [canvas.getContext('2d'),canvas];
}

// A tile of scattered, nicked tea leaves. Wrap strokes over the border for a seamless repeat.
export function teaGrain() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const c = canvas.getContext('2d'), rng = randomStream(4557);
  c.fillStyle = '#bcc3a1'; c.fillRect(0, 0, 384, 384);
  for (let i = 0; i < 12500; i++) {
    const size = (i < 1200 ? 8 : 2) + rng() * 6, dir = rng() * PI;
    const x = rng() * 384, y = rng() * 384;
    const g = Math.floor(85 + 170 * rng());
    c.fillStyle = 'rgba(' + g + ',' + Math.min(255, g + 9) + ',' + Math.floor(.83 * g) + ',.71)';
    function leaf(a, b) {
      c.beginPath(); c.ellipse(a, b, size, .34 * size, dir, 0, tau); c.fill();
    }
    leaf(x, y);
    if (x < 14 || x > 370) leaf(x < 14 ? x + 384 : x - 384, y);
    if (y < 14 || y > 370) leaf(x, y < 14 ? y + 384 : y - 384);
  }
  return canvas;
}

// Four layered tree silhouettes. Small leaf sprays soften the edges of each crown.
export function treeAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d'), rng = randomStream(88972);
  for (let type = 0; type < 4; type++) {
    c.save();
    c.translate(type % 2 * 512, Math.floor(type / 2) * 512);
    c.beginPath(); c.rect(2, 2, 508, 508); c.clip();
    const pine = type === 2, upright = type === 3;
    const base = pine ? 460 : 394;
    c.strokeStyle = '#564937'; c.lineCap = 'round';
    function twig(x, y, a, b, width) {
      c.lineWidth = width;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + .14 * (a - x), (y + b) / 2, a, b); c.stroke();
    }
    twig(256, 519, 254, 94, 12);
    const limbs = [];
    for (let i = 0; i < 52; i++) {
      const a = i / 52;
      const side = i % 2 ? -1 : 1;
      const radius = (pine ? 194 * (1 - a) : (upright ? 109 : 183) * Math.sqrt(1 - (a * 2 - 1) ** 2));
      const y = base - a * (base - 61), x = 256 + side * radius * (.45 + rng() * .64);
      twig(256, Math.min(439, y + 95), x, y, 2 + rng() * 4);
      limbs.push([x, y, pine ? 16 + 29 * (1 - a) : upright ? 42 : 47 + 15 * rng()]);
    }
    const hue = [88, 105, 132, 80][type];
    for (let i = 0; i < 120; i++) {
      let [x, y, r] = limbs[i % limbs.length];
      if (i >= 52) { x = 255 + (x - 255) * rng(); y -= 12 * rng(); }
      const light = 19 + rng() * 9 + (400 - y) * .047 - (x - 256) * .025 - (pine ? 8 : 0);
      for (let j = 0; j < 15; j++) {
        const ang = j * 2.4, rad = r * Math.sqrt(rng()) * .91;
        const px = x + cos(ang) * rad, py = y + sin(ang) * rad * .78;
        const tone = light + (y - py) / r * 14 + rng() * 7;
        c.fillStyle = 'hsl(' + hue + ',43%,' + Math.max(9, tone - 7) + '%)';
        c.beginPath(); c.ellipse(px, py, r * .42, r * .32, .2, 0, tau); c.fill();
        for (let k = 0; k < 26; k++) {
          const phi = k * 2.4, size = 1.2 + rng() * 3.8, len = r * .58 * Math.sqrt(rng());
          const l = tone + (rng() - .43) * 17 - 7 * sin(phi);
          c.fillStyle = 'hsl(' + (hue - 12 * rng()) + ',52%,' + Math.max(8, l) + '%)';
          c.beginPath(); c.ellipse(px + len * cos(phi), py + len * sin(phi) * .76, size, size * .64, phi, 0, tau); c.fill();
        }
      }
    }
    c.restore();
  }
  return canvas;
}

// Narrow curved rice blades and mixed wildflowers drawn once and reused in dense clumps.
export function botanicalAtlas() {
  const [c,map]=paper(1024,512), rng=randomStream(9704);
  for(let tile=0;tile<8;tile++){
    const rice=tile<2;
    c.save();
    c.translate(tile%4*256,Math.floor(tile/4)*256);
    c.beginPath();c.rect(2,2,252,252);c.clip();
    const leaves=rice?16:255;
    for(let j=0;j<leaves;j++){
      const x=128+(rng()-.5)*(rice?34:280);
      const h=rice?94+rng()*153:15+rng()**2*177;
      const dx=(rng()-.48)*(rice?180:108);
      const w=rice?4+rng()*7:1+rng()*6;
      const grad=c.createLinearGradient(x,256,x+dx,256-h);
      const hue=67+rng()*28;
      grad.addColorStop(0,'hsl('+hue+',52%,18%)');
      grad.addColorStop(.48,'hsl('+hue+',64%,37%)');
      grad.addColorStop(1,'hsl('+(hue-10)+',78%,'+(50+24*rng())+'%)');
      c.fillStyle=grad;
      c.beginPath();c.moveTo(x-w,256);
      c.quadraticCurveTo(x+dx*.25-w,256-h*.85,x+dx,256-h);
      c.quadraticCurveTo(x+dx*.25+w,256-h*.79,x+w,256);c.fill();
    }
    if(tile>=4)for(let j=0;j<15;j++){
      const x=38+180*rng(),dx=(rng()-.5)*55,y=28+133*rng();
      c.strokeStyle='#608226';c.lineWidth=1.8;
      c.beginPath();c.moveTo(x,256);c.quadraticCurveTo(x,128,x+dx,y);c.stroke();
      c.fillStyle=['#fff9d6','#ffc516','#ff892b','#fff099'][tile-4];
      const r=3+rng()*7;
      for(let i=0;i<6;i++){
        const phi=i*PI/3;
        c.beginPath();c.ellipse(x+dx+cos(phi)*r*.52,y+sin(phi)*r*.46,r*.64,r*.34,phi,0,2*PI);c.fill();
      }
      c.fillStyle=tile===4?'#ffbd0b':'#ed771b';
      c.beginPath();c.arc(x+dx,y,r*.38,0,PI*2);c.fill();
    }
    c.restore();
  }
  return map;
}
// Build a sunlit bank of cumulus. Gradients are baked into the texture, no noise passes at run time.
export function cloudTexture(){
  const [c,map]=paper(1024,384),rand=randomStream(2441);
  function puff(x,y,w,h,shade,opacity){
    c.save(); c.translate(x,y); c.scale(w,h);
    const g=c.createRadialGradient(-.14,-.27,.13,0,0,1);
    const tone=Math.floor(shade);
    const rgb=n=>'rgba('+n+','+Math.min(n+9,255)+','+Math.min(n+17,255)+',';
    g.addColorStop(0,rgb(tone)+opacity+')');
    g.addColorStop(.57,rgb(tone-6)+opacity*.83+')');
    g.addColorStop(.89,rgb(tone-17)+opacity*.38+')');
    g.addColorStop(1,rgb(tone-24)+'0)');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
  }
  for(let j=0;j<18;j++)puff(158+rand()*699,246+rand()*40,82+rand()*77,29+rand()*47,212,.56);
  for(let i=0;i<38;i++){
    const x=115+rand()*794, f=Math.sin((x-100)/824*PI);
    const r=24+rand()*67*f, y=260-rand()*110*f;
    puff(x,y,r*1.45,r,227,.9);
    for(let j=0;j<20;j++){
      const phi=j*2.4,dist=rand()*.87;
      puff(x+cos(phi)*dist*r,y+sin(phi)*dist*r,r*(.26+.25*rand()),r*(.24+.29*rand()),
        230-24*sin(phi),.76);
    }
  }
  for(let j=0;j<38;j++)puff(165+rand()*680,248+rand()*70,47+rand()*85,8+rand()*23,227,.37);
  return map;
}
