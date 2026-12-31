import breaks from '../assets/models/shop-breaks.js?v=67';

// UV rectangles in a single atlas. Each 512px tile has a fascia, cloth,
// upper windows and a precomposited ground floor for long views.
export const tiles={logo:[12,5,102,93],sign:[2,2,510,96],cloth:[2,104,510,157],upper:[2,165,510,312],
  distant:[2,322,510,510],white:[1552,1552,1584,1584],shelves:[1540,1620,2044,1916],
  floor:[1540,1926,2044,2046]};
export const paint=['#913936','#22564e','#375576','#ad5925','#613d35','#305974','#6d6331',
  '#963c5b','#34586b','#694538','#49684c','#823237','#3e4773','#436d65','#98471e'];

export function shopBatch(){
  const bucket=()=>({positions:[],uv:[],colors:[],glow:[],indices:[],origin:[]});
  return {solid:bucket(),glass:bucket()};
}

export function appendShop(T,batch,lot,y,mask,far){
  const {w,n,style,variant}=lot;
  const dx=Math.cos(lot.yaw),dz=Math.sin(lot.yaw);
  const wall=['#eadfc8','#c6b7a2','#bcc5c9','#e7d7c4'][variant%4];
  const trim=paint[style], dark='#343b40',sand='#b7a892';
  const high=variant%3!==0, top=high?6.18+.28*(variant%5):4.45;
  const rgba=new T.Color();
  const coord=([u,h,v])=>[lot.x+u*dx+v*dz,y+h,lot.z-u*dz+v*dx];
  function face(points,color,region='white'){
    const glass=region==='glass', b=glass?batch.glass:batch.solid, start=b.positions.length/3;
    const rect=tiles[region];
    const custom=glass||rect[0]>1500;
    const tx=custom?0:style%4*512,ty=custom?0:Math.floor(style/4)*512;
    const [l,t,r,d]=glass?[16.6,14.6,69.4,59.4]:rect;
    const scale=glass?512:2048;
    rgba.set(color);
    for(let i=0;i<4;i++){
      b.positions.push(...coord(points[i]));
      const shade=region==='floor'? (i<2?1:.46) : 1;
      b.colors.push(rgba.r*shade,rgba.g*shade,rgba.b*shade);
      b.glow.push(region==='sign'||region==='logo'?1:region==='shelves'?.28:0);
      b.uv.push((tx+(i===0||i===3?l:r))/scale,1-(ty+(i<2?d:t))/scale);
    }
    if(glass){
      const center=coord(points[0].map((a,i)=>(a+points[2][i])/2));
      for(let i=0;i<4;i++)b.origin.push(...center,style);
    }
    b.indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  function front(u,v,b,h,width,c,region){
    const a=u-width/2,e=u+width/2;
    face([[a,b,v],[e,b,v],[e,b+h,v],[a,b+h,v]],c,region);
  }
  function box(u,v,b,h,width,depth,c,region){
    const a=u-width/2,e=u+width/2,f=v+depth/2,k=v-depth/2;
    const p=[[a,b,f],[e,b,f],[e,b,k],[a,b,k]],q=p.map(([x,,z])=>[x,b+h,z]);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face([p[i],p[j],q[j],q[i]],i===0&&region?'#ffffff':c,i===0?region:undefined);
    }
    face(q,c);face(p.reverse(),c);
  }
  function wreck(p){
    const wall=p.kind==='wall', b=batch.solid;
    for(const [k,[vertices,faces]] of breaks[wall?'wall':'post'].entries()){
      for(let j=0;j<faces.length;j+=3){
        const start=b.positions.length/3;
        rgba.set(k?'#6f4933':j%9===0?'#73695f':'#958c81');
        for(let i=0;i<3;i++){
          let [x,h,z]=vertices[faces[j+i]].map(t=>t/1000);
          if(wall)x*=p.span/2.8;
          if(p.side)[x,z]=p.u<0?[z,-x]:[-z,x];
          b.positions.push(...coord([p.u+x,h+.04,p.v+z]));
          b.colors.push(rgba.r,rgba.g,rgba.b);
          b.uv.push(.765,.235);b.glow.push(0);
        }
        b.indices.push(start,start+1,start+2);
      }
    }
  }
  // A damaged shop never gets an intact impostor, even on a distant page.
  if(far&&!mask){
    box(0,-2.9,-.65,top+.65,w,6,wall);
    front(0,.12,0,4.25,w,'#ffffff','distant');
    if(high)front(0,.12,4.25,top-4.35,w,'#ffffff','upper');
    return;
  }
  // Raised paving closes the terrain skirt and supports the canopy legs.
  box(0,1.05,-.91,.945,w+.16,2.00,'#817e76');
  face([[-w/2,.04,2.01],[w/2,.04,2.01],[w/2,.04,.13],[-w/2,.04,.13]],'#aba9a4','floor');
  box(0,2.03,-.45,.5,w+.18,.12,'#93918a');
  box(0,-2.92,-.9,.94,w,6.08,'#8b8580');
  face([[-w/2,.045,.12],[w/2,.045,.12],[w/2,.045,-5.82],[-w/2,.045,-5.82]],'#d1bca7','floor');
  box(0,-2.89,3,top-3,w,6.14,wall);
  box(0,-2.89,top,.14,w+.18,6.32,dark);
  if(high){
    front(0,.19,4.28,top-4.38,w,'#ffffff','upper');
    box(0,.25,4.54,.1,w-.12,.28,sand);
  }
  box(0,.29,3.23,.96,w-.12,.36,dark,'sign');
  box(0,.38,4.19,.08,w,.34,trim);
  if(variant%3!==2){
    const x=(variant%2?-1:1)*(w/2-.33);
    box(x,.98,3.66,.95,.16,.96,dark);
    for(const side of [-1,1]){
      const a=x+side*.084,l=.54,r=1.42;
      const quad=[[a,3.7,r],[a,3.7,l],[a,4.57,l],[a,4.57,r]];
      face(side>0?quad:[quad[1],quad[0],quad[3],quad[2]],'#ffffff','logo');
    }
    box(x,.43,4.39,.082,.08,.6,dark);
  }
  box(0,-.09,2.77,.23,w-.09,.25,dark);
  for(const p of lot.parts){
    const {u,v,span,depth,kind,side}=p;
    if(mask&p.bit){
      if(kind==='wall'||kind==='post')wreck(p);
      continue;
    }
    if(kind==='glass'){
      front(u,v,.11,2.65,span,'#ffffff','glass');
      box(u,v,.04,.08,span,.09,dark);
      // Door handles, branded kick strip and store seal leave with this pane.
      box(u,v+.045,.38,.085,span-.14,.02,trim);
      box(u,v+.045,.48,.028,span-.14,.02,'#f7e5bc');
      if(p.bit===(variant%2?2:1)){
        for(const s of [-1,1])box(u+.14*s,v+.08,.86,.52,.046,.055,'#e0c999');
        front(u+span*.28,v+.055,1.34,.39,.39,'#ffffff','logo');
      }
      for(const sign of [-1,1])box(u+sign*(span/2-.04),v,.12,2.65,.08,.1,dark);
    }else if(kind==='post'){
      box(u,v,0,3,span,depth,wall);
      box(u,-.236,0,3,span-.015,.118,sand);
      box(u,.19,.08,2.69,.14,.035,trim);
      box(u,.2,.04,.32,.28,.06,dark);
    }else if(kind==='wall'){
      box(u,v,0,3,side?depth:span,side?span:depth,wall);
      if(!side)front(u,v+.1,.18,2.52,span-.18,'#85766a','shelves');
      if(side){
        const x=u-Math.sign(u)*.095;
        const inside=[[x,.12,v+1.4],[x,.12,v-1.4],[x,2.94,v-1.4],[x,2.94,v+1.4]];
        face(u<0?inside:[inside[1],inside[0],inside[3],inside[2]],'#847865');
        box(u,v,.045,.26,.21,span,'#615245');
      }
    }else{
      const a=span/2;
      for(const sign of [-1,1])box(sign*a,v,.03,2.7,.09,.1,dark);
      face([[-a,2.68,1.24],[a,2.68,1.24],[a,3.22,.14],[-a,3.22,.14]],'#ffffff','cloth');
      face([[-a,3.21,.14],[a,3.21,.14],[a,2.67,1.24],[-a,2.67,1.24]],trim);
      box(0,1.21,2.47,.22,span,.08,trim,'cloth');
      for(const x of [-a,a]){
        const q=[[x,2.68,1.24],[x,3.22,.14],[x,2.68,.14],[x,2.68,1.24]];
        face(x>0?q:q.reverse(),trim);
      }
    }
  }
  // Shade and a row of ceiling lights remain behind the broken glass.
  box(0,-3,2.94,.05,w-.34,5.48,'#736655');
  for(const s of [-1,1])box(0,-3+s*1.44,2.91,.04,w*.7,.14,'#fff1cb');
}
