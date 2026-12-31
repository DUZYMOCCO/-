import * as T from '../vendor/r188/three.module.min.js';
import { randomStream } from './rural-site.js?v=67';

function canvasMap(el,repeat=false) {
  const t=new T.CanvasTexture(el);
  t.colorSpace=T.SRGBColorSpace;
  t.anisotropy=4;
  if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;
  return t;
}

// Broad, tapered brush strokes. Both signs and the curtain use the same steam-bath mark.
function yu(c,x,y,w,h) {
  c.save();c.translate(x,y);c.scale(w/100,h/100);
  c.fillStyle='#fffcf4';
  const strokes=[
    'M 7 26 Q 4 24 3 31 C -2 46 4 69 16 75 L 25 74 L 20 59 C 29 30 59 21 75 36 C 95 57 59 78 32 58 Q 40 79 66 78 C 92 79 111 48 89 28 C 68 7 34 22 16 47 C 14 28 15 25 7 26 Z',
    'M 40 5 Q 46 -1 56 4 C 68 11 75 65 49 91 Q 39 100 25 98 C 43 85 57 43 40 5 Z'
  ];
  for(const d of strokes)c.fill(new Path2D(d));
  c.restore();
}

export function lettering() {
  const el=document.createElement('canvas');el.width=2048;el.height=1024;
  const c=el.getContext('2d'),rand=randomStream(604);
  const uv={};
  function tile(name,x,y,w,h,paint){
    c.save();c.translate(x,y);c.beginPath();c.rect(0,0,w,h);c.clip();
    c.textAlign='center';c.textBaseline='middle';paint(w,h);c.restore();
    uv[name]=[(x+2)/2048,1-(y+h-2)/1024,(x+w-2)/2048,1-(y+2)/1024];
  }
  function text(s,x,y,size,color,width,plain=false) {
    c.fillStyle=color;
    c.font='900 '+size+'px '+(plain?'"Yu Gothic",sans-serif':'"HGS行書体","Yu Mincho","Noto Serif CJK JP",serif');
    c.strokeStyle=color;c.lineJoin='round';c.lineWidth=size*(plain ? .019 : .035);
    c.strokeText(s,x,y,width);c.fillText(s,x,y,width);
  }
  function name(x,y,size,ink) {
    for(const [glyph,dx,dy,scale,angle] of [['湯',-1.34,0,1,-.05],['楽',-.41,-.04,1.06,.08],
      ['の',.41,.04,.69,-.22],['里',1.17,-.05,1.02,-.055]]){
      c.save();c.translate(x+dx*size,y+dy*size);c.rotate(angle);
      text(glyph,0,0,scale*size,ink,size);c.restore();
    }
  }
  tile('noren',0,0,880,760,(w,h)=>{
    c.fillStyle='#26355a';c.fillRect(0,0,w,h);
    for(let i=0;i<w;i++){
      const a=.13*Math.sin(i*.043)+.085*Math.cos(i*.068)+rand()*.105;
      c.fillStyle=a<0?'rgba(7,14,34,'+(-a)+')':'rgba(142,163,199,'+a+')';
      c.fillRect(i,0,1,h);
    }
    for(let i=0;i<h;i+=3){c.fillStyle='#a3bbda0e';c.fillRect(0,i,w,1);}
    yu(c,195,73,423,557);
    text('所 沢 温 泉',709,571,31,'#fff9ec',205);
    name(713,637,70,'#fff9ed');
    text('ゆ ら の さ と',770,690,18,'#fffaf4',126);
    c.fillStyle='#172341';c.fillRect(0,36,w,3);c.fillRect(0,h-16,w,3);
  });
  tile('cedar',885,0,940,248,(w,h)=>{
    c.fillStyle='#e5a059';c.fillRect(0,0,w,h);
    for(let k=0;k<400;k++){
      const yy=rand()*h;c.lineWidth=rand()*2;
      c.strokeStyle=rand()<.5?'#3e21141b':'#ffe2a61f';
      c.beginPath();c.moveTo(0,yy);c.bezierCurveTo(340,yy+17,490,yy-21,w,yy+3);c.stroke();
    }
    const ink='#281915';
    name(466,117,167,ink);text('ゆ ら の さ と',607,208,30,ink,241);
  });
  for(let i=0;i<2;i++)tile(i?'left':'right',886+i*365,520,356,500,(w,h)=>{
    c.fillStyle='#fbf2db';c.fillRect(0,0,w,h);
    c.fillStyle='#b21920';c.fillRect(0,0,w,204);yu(c,81,11,192,180);
    c.fillStyle='#eabc55';c.fillRect(13,211,165,44);
    text('所沢温泉',95,235,35,'#89221d',154,true);
    text('ゆらのさと',264,237,23,'#b31b16',138,true);
    name(186,313,85,'#201a17');
    c.fillStyle='#a52328';c.beginPath();c.ellipse(257,373,89,19,0,0,Math.PI*2);c.fill();
    text('源泉かけ流し',257,374,21,'#fff5e6',158,true);
    text('P',i?92:260,447,105,'#157eaa',110,true);
    text(i?'←':'→',i?239:114,435,111,'#c02121',149,true);
  });
  tile('bath',1835,0,208,749,(w,h)=>{
    c.fillStyle='#453673';c.fillRect(0,0,w,h);
    yu(c,38,32,134,124);
    for(let i=0;i<3;i++)text('岩盤浴'[i],108,260+i*181,149,'#fff',182,true);
  });
  tile('notice',1617,528,207,245,(w,h)=>{
    c.fillStyle='#ad2a2a';c.fillRect(0,0,w,h);text('お願い',102,32,31,'white',180,true);
    c.fillStyle='#fff0d7';for(let i=0;i<11;i++)c.fillRect(16,63+i*15,142+rand()*39,4);
  });
  tile('cycle',0,775,875,240,(w,h)=>{
    c.fillStyle='#326343';c.fillRect(0,0,w,h);text('←　駐輪場',432,123,148,'#fff',799,true);
  });
  tile('window',1835,760,208,260,(w,h)=>{
    const g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#1b221f');g.addColorStop(.54,'#476268');g.addColorStop(1,'#25302f');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    for(let i=0;i<22;i++){
      c.fillStyle=rand()<.5?'#7384594d':'#182b1d88';
      c.beginPath();c.arc(rand()*w,95+rand()*120,8+rand()*36,0,Math.PI*2);c.fill();
    }
    for(const x of [23,99,163]){
      c.fillStyle='#121e1b7a';c.fillRect(x,0,7,h);
      c.fillStyle='#ffdf9b53';c.fillRect(x+9,16,37,64);
    }
    c.fillStyle='#dfebc83e';c.fillRect(0,206,w,4);
    c.fillStyle='#1b1a17';c.fillRect(0,237,w,23);
  });
  return {map:canvasMap(el),uv};
}

export function lampMap(){
  const el=document.createElement('canvas');el.width=el.height=96;
  const c=el.getContext('2d'),g=c.createRadialGradient(48,48,0,48,48,48);
  for(const [r,alpha] of [[0,.86],[.16,.49],[.38,.22],[.72,.063],[1,0]]){
    g.addColorStop(r,'rgba(255,247,206,'+alpha+')');
  }
  c.fillStyle=g;c.fillRect(0,0,96,96);
  return canvasMap(el);
}

// A repeatable row of half-round kawara, with overlapping lips and a narrow highlight.
export function tileMap(){
  const el=document.createElement('canvas');el.width=el.height=256;
  const c=el.getContext('2d'),rng=randomStream(611);
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const x=i*64,y=j*64;
    const g=c.createLinearGradient(x,0,x+64,0);
    for(const [t,col] of [[0,'#4c4a49'],[.08,'#d7d5d2'],[.19,'#8b8d91'],[.32,'#535456'],
      [.57,'#77777b'],[.94,'#a2a3a5'],[1,'#636468']])g.addColorStop(t,col);
    c.fillStyle=g;c.fillRect(x,y,64,64);
    c.fillStyle='rgba(0,0,0,'+rng()*.13+')';c.fillRect(x,y,64,64);
    c.fillStyle='#eeeeef7a';c.fillRect(x,y+57,64,2);
    c.fillStyle='#171716b0';c.fillRect(x,y+60,64,4);
  }
  return canvasMap(el,true);
}
