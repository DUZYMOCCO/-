import {paint} from './shop-mesh.js?v=67';

// Original neighbourhood businesses. All slots share one texture and sampler.
const signs=[
  ['麺','中華そば  夕凪','YUNAGI   •   RAMEN'],
  ['茶','狭山茶  千草園','CHIGUSA   /   TEA HOUSE'],
  ['本','美原書房','MIHARA BOOKS'],
  ['麦','焼きたてパン  木の葉','KONOHA  BAKERY'],
  ['珈','喫茶  こもれび','COFFEE  &  TOAST'],
  ['写','青空写真館','AOZORA  PHOTO STUDIO'],
  ['菜','丸八青果','FRUIT  &  VEGETABLES'],
  ['花','花のアトリエ  蓮','REN  /  FLORIST'],
  ['髪','理容  ナガセ','NAGASE  BARBER'],
  ['寿','鮨処  やよい','SUSHI  YAYOI'],
  ['薬','みどり薬局','MIDORI  PHARMACY'],
  ['肉','お肉の  山岡','YAMAOKA  BUTCHER'],
  ['染','あさひクリーニング','ASAHI  CLEANING'],
  ['器','暮らしの道具  翠','SUI  /  LIVING'],
  ['米','おにぎり  結','MUSUBI  KITCHEN']
];

export function shopAtlas(T){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=2048;
  const g=canvas.getContext('2d');
  const rect=(color,...args)=>{g.fillStyle=color;g.fillRect(...args);};
  const label=(text,x,y,font,color,width)=>{
    g.font=font;g.textAlign='center';g.textBaseline='middle';g.fillStyle=color;
    g.fillText(text,x,y,width);
  };
  const cream='#fff2d4',ink='#2e3435',gold='#efc577';
  rect('#ffffff',0,0,2048,2048);
  for(const [i,[logo,name,roman]] of signs.entries()){
    g.save();
    const x=i%4*512,y=Math.floor(i/4)*512;
    g.translate(x,y);
    const c=paint[i],light=i%3===2,bg=light?cream:c,fg=light?c:cream;
    rect(bg,0,0,512,100);
    rect(gold,4,4,504,3);rect(gold,4,92,504,3);
    g.fillStyle=fg;g.beginPath();g.arc(57,49,36,0,Math.PI*2);g.fill();
    label(logo,57,51,'bold 46px "Yu Mincho",serif',bg,62);
    label(name,294,41,i%2?'900 46px "Yu Gothic",sans-serif':'bold 48px "Yu Mincho",serif',fg,380);
    label(roman,294,78,'bold 15px Georgia,serif',light?ink:gold,370);
    rect(c,0,100,512,61);
    for(let j=0;j<16;j++){
      if(i%3!==1 && j%2)rect(i%3?cream:'#ffffff33',32*j,100,32,61);
      rect('#00000024',32*j,100,2,61);
    }
    rect('#00000037',0,101,512,7);
    rect(gold,0,151,512,3);
    const stucco=['#d4c8b2','#c4cace','#dfd3be','#c2a997'][i%4];
    rect(stucco,0,161,512,155);
    for(let j=0;j<155;j+=9)rect('#00000012',0,161+j,512,1);
    const n=2+i%3;
    for(let j=0;j<n;j++){
      const a=30+j*460/n,b=460/n-15;
      rect('#00000030',a-5,183,b+10,105);
      rect(ink,a,185,b,98);
      rect('#60717c',a+4,190,b-8,87);
      rect('#3d4c58',a+4,190,b-8,21);
      for(const k of [0,1]){
        const len=b*(.12+.045*((j+i+k)%5));
        rect('#e6dfc999',k?a+b-len-4:a+4,192,len,84);
      }
      rect(ink,a+b/2,188,4,90);
      rect('#efead8',a-5,281,b+10,5);
    }
    rect('#353d41',0,316,512,196);
    g.drawImage(canvas,x,y,512,98,0,319,512,48);
    g.drawImage(canvas,x,y+102,512,57,0,369,512,28);
    for(let j=0;j<3;j++){
      rect('#435563',11+169*j,400,153,100);
      rect('#687674',16+169*j,446,143,44);
      rect('#edc78c',23+169*j,410,125,4);
      rect(ink,86+169*j,397,4,104);
      rect(stucco,169*j,395,10,117);
    }
    g.restore();
  }
  rect('#85705b',1536,1612,512,310);
  for(let j=0;j<5;j++){
    const y=1630+j*55;
    rect('#382d28',1544,y,496,53);
    for(let i=0;i<23;i++){
      const h=22+((i*7+j*11)%21);
      rect([cream,gold,'#bc6753','#779b91','#8a8b82'][(i*3+j)%5],1550+i*21,y+48-h,18,h);
      rect('#ffffff66',1550+i*21,y+39,18,4);
    }
    rect('#ba9b76',1544,y+48,496,6);
  }
  rect('#bdb4a2',1536,1922,512,126);
  for(let i=0;i<16;i++)rect('#766c6133',1536+32*i,1922,1,126);
  for(let i=0;i<10;i++)rect('#766c6133',1536,1922+13*i,512,1);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}
