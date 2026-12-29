import {WINGS,WEST,sitePoint,court,HOME,HOME_GATE,APRON_EDGE,APARTMENT_FLOOR,APARTMENT_BAY,APARTMENT_FLOOR_OFFSET} from './home-plan.js?v=38';
import {buildHomeApartment} from './home-apartment.js?v=38';

// Apartments are a street landmark. The facade is decorative, and the three
// envelopes and the garden walls are fixed terrain, independent of blast state.
export function residenceBounds(){
  const boxes=[];
  function solid(wing,u0,u1,d0,d1){
    const n=Math.ceil((u1-u0)/(wing===WEST?2.1:70));
    for(let i=0;i<n;i++){
      const u=u0+(u1-u0)*i/n, end=u0+(u1-u0)*(i+1)/n;
      const points=[sitePoint(wing,u,d0),sitePoint(wing,end,d0),sitePoint(wing,u,d1),sitePoint(wing,end,d1)];
      const x=points.map(p=>p[0]),z=points.map(p=>p[1]);
      boxes.push({kind:'solid',id:'residence_'+boxes.length,minX:Math.min(...x),maxX:Math.max(...x),minZ:Math.min(...z),maxZ:Math.max(...z)});
    }
  }
  for(const w of WINGS){
    solid(w,0,w.span,0,w.depth);
    if(w!==WEST){
      solid(w,0,w.span,-2.1,0);
    }else{
      for(const u of [7.6,13.4])solid(w,u-.27,u+.27,-4.1,0);
      for(const [lo,hi] of [[.4,7.2],[13.8,18.4],[28.8,41.5]])solid(w,lo,hi,-5.05,0);
      for(const u of [7.38,13.62])solid(w,u-.36,u+.36,-4.56,-3.9);
    }
  }
  solid(WINGS[0],-3.89,0,0,16.2);
  solid(WINGS[0],1.31,1.45,20.01,27.39);
  return boxes;
}

// The common entrance trees reuse the same BOB models, LOD and road clearance checks.
export function residenceTrees(){
  return [[1.3,-2.8,.77],[5.65,-4.15,1.04],[15.22,-4,.96],[17.25,-2,.72],[31,-3,.88],[37.5,-3,.75]]
    .map(([u,d,h])=>[...court(u,d),h,true]).concat([[326.8,8.35,.82,true],[338.6,8.3,.74,true]]);
}

function canvasMap(T,registry,width,height,paint){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  paint(canvas.getContext('2d'),width,height);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;registry.push(map);
  return map;
}
const variation=i=>{const q=Math.sin(i*78.233+8.81)*43758.545;return q-Math.floor(q);};
function porcelain(ctx,w,h){
  ctx.fillStyle='#b6b2ab';ctx.fillRect(0,0,w,h);
  for(let row=0;row<32;row++)for(let col=-1;col<16;col++){
    const x=col*32+16*(row%2),y=row*16;
    const c=Math.floor(220+variation(row*31+col)*35);
    ctx.fillStyle='rgb('+c+','+c+','+(c-2)+')';
    ctx.fillRect(x+1,y+1,31,15);
    ctx.fillStyle='rgba(255,255,255,.25)';ctx.fillRect(x+1,y+1,31,1);
  }
}
function nameplate(ctx,w,h){
  ctx.fillStyle='#352d26';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#eda052';
  for(let k=0;k<4;k++){ctx.save();ctx.translate(59,64);ctx.rotate(k*Math.PI/2);ctx.beginPath();ctx.ellipse(13,-13,11,16,.7,0,Math.PI*2);ctx.fill();ctx.restore();}
  ctx.fillStyle='#ffebc6';ctx.font='56px Georgia,serif';ctx.fillText('OHANA',116,83);
  ctx.font='39px Georgia,serif';ctx.fillText('SHIN-TOKOROZAWA',353,79);
}

// Bake static boxes to indexed material batches with metre-scaled UVs.
// +u runs along the balcony, +d goes inside; this keeps all three wings in one frame.
export function buildResidence(T,parent,registry,ground,pbr=null){
  const root=new T.Group();root.name='mihara_residence';parent.add(root);
  root.position.y=ground(HOME.x,HOME.z)+.13;
  const trim=new T.Group(),forecourt=new T.Group();
  trim.name='residence_detail';forecourt.name='residence_court';root.add(trim,forecourt);
  const brick=canvasMap(T,registry,512,512,porcelain);
  const plate=canvasMap(T,registry,1024,128,nameplate);
  const bucket=new Map(),rgb=new T.Color(),cube=new T.BoxGeometry(),rock=new T.IcosahedronGeometry(1,0);
  let wing=WEST;
  function emit(key,col,u,y,d,w,h,l,geo=cube,rot=0){
    if(!bucket.has(key))bucket.set(key,{p:[],n:[],t:[],c:[],i:[]});
    const b=bucket.get(key),base=b.p.length/3;
    const [x,z]=sitePoint(wing,u,d),a=wing.yaw+rot,c=Math.cos(a),s=Math.sin(a);
    const {position:p,normal:n}=geo.attributes;
    rgb.set(col);
    for(let i=0;i<p.count;i++){
      const dx=p.getX(i)*w,dy=p.getY(i)*h,dz=p.getZ(i)*l;
      b.p.push(x+dx*c+dz*s,y+dy,z-dx*s+dz*c);
      const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
      b.n.push(nx*c+nz*s,ny,-nx*s+nz*c);
      b.t.push(((Math.abs(nx)>.8?d+dz:u+dx))/3.65,(Math.abs(ny)>.8?d+dz:y+dy)/3.65);
      const shade=ny < -.8 ? .53 : 1;
      b.c.push(rgb.r*shade,rgb.g*shade,rgb.b*shade);
    }
    const count=geo.index?.count??p.count;
    for(let i=0;i<count;i++)b.i.push(base+(geo.index?geo.index.getX(i):i));
  }
  const wall=(...args)=>emit('tile',...args),block=(...args)=>emit('body',...args);
  const fine=(...args)=>emit('trim',...args),garden=(...args)=>emit('garden',...args);
  const lit=(...args)=>emit('lights',...args),lobby=(...args)=>emit('foyer',...args);
  const ivory='#f4eee2',sand='#d5c4ad',dark='#484641',pane='#41545b',gray='#938573';
  const story=3.08;
  for(wing of WINGS){
    const {span,depth,bays,floors,step,upper}=wing,bay=span/bays;
    const sections=step?[[0,step,floors],[step,bays,upper]]:[[0,bays,floors]];
    for(const [from,to,levels] of sections){
      const a=from*bay,b=to*bay,m=(a+b)*.5,L=b-a,H=levels*story;
      const courtWing=wing===WEST;
      const roomWing=wing.id==='south';
      // A recessed ground floor makes room for the glass lobby.
      // For the south wing, carve a genuine opening at 7F center bay (Room 704, f=6, j=3)
      // so the interior 3LDK and balcony view look cleanly out across Tokorozawa!
      if(roomWing && !step){
        const loH=APARTMENT_FLOOR*story;
        const hiY0=(APARTMENT_FLOOR+1)*story;
        const hiH=H-hiY0;
        const j0=APARTMENT_BAY*bay, j1=(APARTMENT_BAY+1)*bay;
        wall(sand,m,(loH-.95)/2,depth/2+.15,L,loH+.95,depth-4.1);
        wall(sand,m,hiY0+hiH/2,depth/2+.15,L,hiH,depth-4.1);
        wall(sand,j0/2,loH+story/2,depth/2+.15,j0,story,depth-4.1);
        wall(sand,(j1+L)/2,loH+story/2,depth/2+.15,L-j1,story,depth-4.1);
      }else{
        wall(sand,m,(H-.95)/2,depth/2+.15,L,H+.95,depth-4.1);
      }
      if(courtWing){
        wall(sand,m,1.52,4.1,L,4,4);
        wall('#706153',m,1.61,2.18,L,3.22,.1);
      }
      block(ivory,m,H+.06,depth*.5,L+.24,.25,depth+.95);
      wall(sand,m,H+.35,depth*.5,L-.2,.54,depth-.14);
      block('#a79e90',m,H+.64,depth*.5,L-.52,.05,depth-.45);
      wall('#c9b7a1',a+bay*.68,H+1.18,depth-4.7,4.6,1.8,3.7);
      block(ivory,a+bay*.68,H+2.1,depth-4.7,4.89,.18,3.95);
      for(let f=0;f<levels;f++){
        const y=f*story,top=f===levels-1;
        block(ivory,m,y+.04,1.06,L,.23,2.5);
        block('#f1e7d6',m,y+.04,depth-1,L,.22,2.3);
        const apron=f<Math.ceil(levels*.34);
        const rail=apron?wall:block;
        if(f>0){
          if(roomWing && f===APARTMENT_FLOOR){
            // Leave Bay 3 open for Unit 704's crystal-clear glass balcony railing
            const j0=APARTMENT_BAY*bay, j1=(APARTMENT_BAY+1)*bay;
            rail(apron?sand:'#b4d4d2',j0/2,y+.72,.02,j0,1.16,.125);
            rail(apron?sand:'#b4d4d2',(j1+L)/2,y+.72,.02,L-j1,1.16,.125);
            fine(apron?'#e6d9c6':dark,j0/2,y+1.31,.02,j0,.055,.15);
            fine(apron?'#e6d9c6':dark,(j1+L)/2,y+1.31,.02,L-j1,.055,.15);
          }else{
            rail(apron?sand:'#b4d4d2',m,y+.72,.02,L,1.16,.125);
            fine(apron?'#e6d9c6':dark,m,y+1.31,.02,L,.055,.15);
          }
        }
        block('#817c71',m,y+.69,depth-.1,L,1.12,.12);
        fine('#c8c2b7',m,y+1.26,depth-.09,L,.06,.16);
        for(let j=from;j<to;j++){
          const u=(j+.5)*bay;
          const litWindow=variation(j*101+f*49+wing.x)>.63;
          const isCarvedRoom=roomWing && f===APARTMENT_FLOOR && j===APARTMENT_BAY;
          if(!isCarvedRoom && (!courtWing || f || j!==1)){
            block(pane,u,y+1.31,2.17,4.65,2.23,.12);
            if(litWindow)emit('windows','#ffd59a',u+.02,y+1.31,2.09,4.5,2.1,.04);
            for(const k of [-1,0,1])fine('#5e6665',u+1.13*k,y+1.3,2.04,.063,2.23,.08);
          }
          if(!isCarvedRoom && f>0 && !apron)for(let k=-2;k<3;k++)fine('#889c9a',u+bay*k/5,y+.72,-.051,.024,1.12,.038);
          if(j>from)fine('#b4a795',u-bay*.5,y+1.3,1.1,.105,2.4,1.9);
          if(top || j%3===0)block(ivory,u-bay*.5+.11,y+1.54,.22,.27,3.06,.47);
          if(f===0 && j%3===0)wall(sand,u-bay*.5+.16,H*.5,.44,.36,H,1);
          block('#665f54',u,y+1.34,depth-1.84,1.19,2.35,.19);
          fine('#505761',u+1.85,y+1.8,depth-1.78,1.4,.84,.1);
          fine('#f2eadd',u-bay*.5+.1,y+1.6,depth-.36,.23,3.02,.44);
          lit('#ffde9d',u,y+2.935,depth-1.06,.43,.07,.32);
          if(top)for(let k=0;k<4;k++)fine('#ded9cb',u+(k-1.5)*1.2,H-.16,1,.095,.15,2.6);
        }
      }
      // Solid ends with paired slit windows and short transverse balconies.
      for(const side of [-1,1]){
        const at=side<0?a:b;
        if(side<0 && from>0)continue;
        wall(sand,at-side*.14,H*.5,depth*.5,.3,H,depth-.68);
        for(let f=0;f<levels;f++){
          const y=f*story;
          for(const v of [3.3,4.65,11.3,12.65]){
            block(pane,at+side*.025,y+1.51,v,.09,2.04,.5);
            fine(gray,at+side*.09,y+1.46,v,.06,.076,.54);
          }
          block(pane,at+side*.04,y+1.35,8,.1,2.26,2.7);
          block(ivory,at+side*.58,y+.08,8,1.22,.21,4.18);
          if(f){
            block('#a3c5c8',at+side*1.1,y+.76,8,.11,1.16,3.86);
            fine(dark,at+side*1.1,y+1.36,8,.13,.055,3.95);
            for(const k of [-1,1])fine('#a3c5c8',at+side*.55,y+.76,8+k*1.91,1.1,1.16,.09);
          }
        }
      }
    }
  }
  wing=WEST;
  const g=HOME_GATE;
  // Recessed entrance, board soffit, stone reveals and warm interior.
  // Slope the vehicle apron down to the kerb, without extending it into
  // the through lane. The wheels and camera use this same height function.
  function surface(x,z){
    const raw=ground(x,z),u=(x-WEST.x)*Math.cos(WEST.yaw)-(z-WEST.z)*Math.sin(WEST.yaw);
    if(u<0 || u>42 || z<APRON_EDGE || z>WEST.z-u*Math.sin(WEST.yaw))return raw;
    const t=Math.min(1,(z-APRON_EDGE)/(-102.15-APRON_EDGE));
    return (raw+.036)*(1-t)+(root.position.y+.046)*t;
  }
  for(let j=0;j<14;j++)for(let k=0;k<2;k++){
    const apron=bucket.get('garden'),start=apron?.p.length||0;
    garden(k?'#ae9f89':'#938575',0,-.18,0,2,.46,2);
    const {p}=bucket.get('garden');
    for(let i=start;i<p.length;i+=3){
      const u=3*(j+Number(p[i]>WEST.x));
      const z0=sitePoint(WEST,u,0)[1];
      const row=k+Number(p[i+2]>WEST.z);
      const z=row===2?z0:row===1?-102.15:APRON_EDGE;
      const x=WEST.x+(u+(z-WEST.z)*Math.sin(WEST.yaw))/Math.cos(WEST.yaw);
      p[i]=x;p[i+2]=z;
      p[i+1]=p[i+1]<0?-.8:row===0?ground(x,z)+.036-root.position.y:.046;
    }
  }
  garden('#d6c6ab',g,.065,-2.5,7.7,.09,10.9);
  for(let i=0;i<10;i++)garden(i%3?'#b6aa95':'#897e70',g,.118,-7.65+i*.98,7.67,.012,i%3 ? .017 : .29);
  for(let i=-3;i<=3;i++)garden('#bbac95',g+i*.97,.116,-2.4,.015,.01,10.81);
  block('#453a32',g,3.21,-2.28,8.65,.4,5.12);
  garden('#352d27',g,3.45,-2.28,8.86,.1,5.32);
  lobby('#81553a',g,3.002,-2.28,8.36,.048,5.06);
  for(let i=0;i<24;i++)lobby('#69442f',g,2.97,-4.69+i*.2,8.33,.012,.013);
  for(const side of [-1,1]){
    wall('#cbaf8d',g+side*3.1,1.51,-4.22,.78,3.02,.81);
    wall('#c1aa8f',g+side*3.12,1.5,-.99,.85,3,2.05);
    lobby('#b9ab94',g+side*2.74,1.52,-1.08,.15,3,6.22);
    lobby('#574536',g+side*2.63,1.52,.04,.04,3,.17);
    for(let i=0;i<6;i++)lobby('#7e7366',g+side*2.657,.1+i*.53,-1.08,.016,.013,6.22);
    for(let i=0;i<8;i++)lobby('#7e7366',g+side*2.655,1.54,-4.08+i*.86,.015,2.89,.014);
    for(const d of [-4,-2.35,-.48,1.3]){
      lobby('#43372e',g+side*1.92,2.956,d,.23,.025,.23);
      lit('#fff1c5',g+side*1.92,2.93,d,.146,.028,.146);
    }
    for(const u of [1.07,2.61])lobby('#3e3329',g+side*u,1.42,-.095,.056,2.63,.075);
    for(const y of [.18,2.55,2.82])lobby('#534537',g+side*1.31,y,-.098,2.62,.062,.074);
    lobby('#e4ceab',g+side*1.84,1.48,2.026,1.68,2.96,.11);
    lobby('#916141',g+side*.52,1.46,1.94,1.03,2.91,.13);
    for(let i=0;i<7;i++)lobby('#795134',g+side*.52,.2+i*.4,1.866,1.016,.01,.01);
    lobby('#fff1cd',g+side*1.44,1.53,1.923,.048,2.87,.09);
  }
  for(let i=0;i<5;i++)garden('#3c342b',g,2.69+.061*i,-1.45,5.34,.034,.44);
  lobby('#ffe0a9',g,2.85,.77,4.94,.09,.9);
  lobby('#e8d1ad',g,.143,.97,5.29,.04,2.21);
  for(let i=-2;i<=2;i++)lobby('#ab987c',g+i,.168,1,.012,.012,2.15);
  const sign=new T.Mesh(new T.PlaneGeometry(2.56,.32),new T.MeshBasicMaterial({map:plate,side:T.DoubleSide}));
  const [sx,sz]=court(g+2.627,-2.15);
  sign.name='residence_nameplate';sign.position.set(sx,1.48,sz);
  sign.rotation.y=WEST.yaw-Math.PI/2;forecourt.add(sign);
  // Inside the shared vestibule. All glazing and ornament is fictional.
  const veneer=canvasMap(T,registry,512,512,(ctx,w,h)=>{
    const grad=ctx.createLinearGradient(0,0,0,h);
    grad.addColorStop(0,'#5e3620');grad.addColorStop(.15,'#bb8153');
    grad.addColorStop(.53,'#9c5e35');grad.addColorStop(1,'#754128');
    ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
    for(let i=0;i<1900;i++){
      const x=variation(i)*w, y=variation(i+88)*h;
      ctx.fillStyle=i%2?'#5e321322':'#ffc9921a';
      ctx.fillRect(x,y,.5+variation(i+11)*2,variation(i+28)*200);
    }
    for(let y=40;y<512;y+=90){ctx.fillStyle='#502f22';ctx.fillRect(0,y,w,2);}
  });
  for(const side of [-1,1]){
    const doorFace=new T.Mesh(new T.PlaneGeometry(1.025,2.72),new T.MeshBasicMaterial({map:veneer}));
    const [x,z]=court(g+side*.52,1.845);
    doorFace.position.set(x,1.53,z);doorFace.rotation.y=WEST.yaw+Math.PI;
    forecourt.add(doorFace);
    lobby('#503623',g+side*1.079,1.5,1.889,.04,2.73,.06);
    lobby('#57504a',g+side*.156,1.36,1.797,.036,.4,.064);
    lobby('#d2b48c',g+side*.15,1.36,1.76,.025,.398,.02);
    for(let j=0;j<5;j++)lobby('#b4a68d',g+side*1.88,.31+j*.54,1.963,1.47,.014,.025);
    for(let j=0;j<6;j++){
      const u=g+side*(1.16+j*.25);
      lobby('#eee1cb',u,1.13,-.11,.047,.041,.017);
    }
    for(let i=0;i<3;i++){
      const x=g+side*(.19+i*.36);
      lobby('#ffe4bb',x,1.13,1.812,.045,.039,.01);
    }
    // Cast a soft warm pool on the stone wall and the matching paving.
    for(let j=0;j<3;j++){
      const d=-3.5+j*1.87;
      lobby('#e7c893',g+side*2.65,2.9,d,.018,.07,.5);
    }
  }
  const pool=canvasMap(T,registry,128,128,ctx=>{
    const grad=ctx.createRadialGradient(64,64,0,64,64,64);
    grad.addColorStop(0,'rgba(255,235,186,.85)');
    grad.addColorStop(.5,'rgba(255,201,123,.36)');
    grad.addColorStop(1,'rgba(255,187,92,0)');
    ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
  });
  const shine=new T.MeshBasicMaterial({map:pool,transparent:true,opacity:.46,depthWrite:false,
    blending:T.AdditiveBlending,side:T.DoubleSide});
  const lightPlanes=new T.InstancedMesh(new T.PlaneGeometry(),shine,10);
  const plane=new T.Object3D();
  lightPlanes.count=0;forecourt.add(lightPlanes);
  function halo(u,y,d,w,h,side){
    const [x,z]=court(u,d);
    plane.rotation.set(0,0,0);plane.scale.set(w,h,1);
    plane.rotation.y=WEST.yaw+(side?Math.PI*.5:0);
    if(!side)plane.rotateX(-Math.PI*.5);
    plane.position.set(x,y,z);plane.updateMatrix();lightPlanes.setMatrixAt(lightPlanes.count++,plane.matrix);
  }
  for(const side of [-1,1]){
    for(const d of [-3.24,-1.25,.94])halo(g+side*2.634,2.22,d,1.74,1.6,true);
    for(const d of [-4.16,-1.52])halo(g+side*1.72,.136,d,3.25,3.7,false);
  }
  // A ceramic planter and split stems on one side of the lobby.
  const [potX,potZ]=court(g+1.87,.85);
  const pot=new T.Mesh(new T.CylinderGeometry(.29,.22,.48,16),new T.MeshLambertMaterial({color:'#fff2db',emissive:'#a78364'}));
  pot.position.set(potX,.406,potZ);forecourt.add(pot);
  lobby('#483026',g+1.87,.65,.85,.38,.012,.36);
  for(let i=0;i<5;i++){
    const u=g+1.87+.14*Math.cos(i*4),d=.85+.15*Math.sin(i*4),h=.56+.53*variation(i);
    lobby('#67593b',u,.65+h*.5,d,.024,h,.023);
    for(let j=0;j<16;j++)emit('foyer',['#35603a','#5f8848','#476435'][j%3],
      u+Math.cos(j*3.7)*.16,.54+h+variation(j*7+i)*.39,d+Math.sin(j*3.7)*.17,.13,.05,.062,rock,i+j);
  }
  // Waiting bench on the far side of the public vestibule.
  for(const u of [g-2.31,g-1.38]){
    lobby('#504032',u,.36,1.36,.078,.4,.42);
    lobby('#504032',u,.68,1.55,.06,.8,.045);
  }
  for(let i=0;i<5;i++)lobby('#af764d',g-1.845,.59,1.16+.1*i,1.29,.065,.086);
  for(let i=0;i<3;i++)lobby('#986344',g-1.845,.8+.108*i,1.51,1.29,.09,.046);
  const doors=[];
  const glazing=new T.MeshStandardMaterial({color:'#89b5b3',metalness:.31,roughness:.16,transparent:true,opacity:.24,depthWrite:false});
  const bronze=new T.MeshBasicMaterial({color:'#45372b'});
  for(const side of [-1,1]){
    const door=new T.Group();door.rotation.y=WEST.yaw;forecourt.add(door);
    const panel=new T.Mesh(new T.BoxGeometry(1.065,2.36,.025),glazing);
    panel.position.y=1.36;door.add(panel);
    const edge=new T.Mesh(new T.BoxGeometry(.044,2.39,.053),bronze);
    edge.position.set(-side*.525,1.36,0);door.add(edge);
    doors.push({side,door});
    const transom=new T.Mesh(new T.BoxGeometry(1.49,2.36,.022),glazing);
    const [tx,tz]=court(g+side*1.85,-.082);
    transom.position.set(tx,1.36,tz);transom.rotation.y=WEST.yaw;forecourt.add(transom);
  }
  // Low stone walls, small trees, gravel, ground cover and the timber screen.
  for(const [a,b] of [[.4,7.05],[13.95,18.4],[28.8,41.5]]){
    const m=(a+b)/2;
    garden('#59503a',m,.125,-2.61,b-a,.23,4.74);
    for(let i=0;i<3;i++){
      const count=Math.ceil((b-a)/(.42+.075*i));
      for(let j=0;j<count;j++){
        const r=variation(i*35+j*78+a);
        garden(['#b4a48e','#c7b79e','#ddd2bc','#a99d90'][Math.floor(r*4)],a+(j+.5)*(b-a)/count,.12+i*.205,-5.02,(b-a)/count-.012,.197,.21+.07*r);
      }
    }
    garden('#d1c6b7',m,.675,-5,b-a,.105,.38);
    for(const u of [a,b])garden('#b9a78d',u,.32,-2.73,.22,.69,4.62);
    for(let i=0;i<(b-a)*7;i++){
      const u=a+.21+(b-a-.42)*variation(i+a),d=-4.78+4.3*variation(i*16+b),h=.35+variation(i+6)*.59;
      emit('garden',['#2e5429','#678340','#426437','#78924b'][i%4],u,.48+h*.45,d,.44,h*.65,.45,rock,i*.62);
      for(let j=0;j<6;j++){
        const v=variation(i*73+j);
        emit('garden',j%2?'#6b9037':'#92a34e',u+.36*Math.cos(j),.52+h*(.5+v*.58),d+.36*Math.sin(j),.12,.073,.18,rock,v*5);
      }
    }
    for(let u=a+.5;u<b;u+=2.45){
      garden('#453c30',u,.77,-4.57,.084,1.24,.084);
      lit('#ffdf9a',u,1.34,-4.57,.122,.18,.122);
      garden('#3a332b',u,1.45,-4.57,.176,.05,.176);
    }
  }
  for(let i=0;i<33;i++)garden('#74553b',.6+i*.173,1.28,-1.23,.086,2.51,.135);
  // Low planting, pale edging and warm path lights along the hospital boundary.
  for(const w of WINGS.slice(0,2)){
    wing=w;
    garden('#a69a82',w.span*.5,-.23,-1.54,w.span,.45,3.4);
    garden('#c8bbad',w.span*.5,.16,-2.02,w.span,.36,.17);
    for(let i=.37;i<w.span;i+=.69){
      emit('garden',i%3<1?'#486631':'#576d32',i,.43,-1.15,.54,.47+.21*variation(i),.74,rock,i);
    }
    for(let i=1;i<w.span;i+=6.8){
      garden('#5c5244',i,.46,-1.84,.12,.96,.12);
      lit('#ffe69a',i,.98,-1.84,.135,.21,.14);
    }
  }
  wing=WINGS[0];
  garden('#bfb6a5',-2.16,-.3,8.1,3.78,.52,16.2);
  garden('#ddd4c0',-3.81,.04,8.1,.17,.56,16.2);
  for(let j=0;j<38;j++)emit('garden',j%2?'#435d2a':'#5b7343',-3.05,.34,j*.415+.25,
    .56,.39+.26*variation(j),.48,rock,j);
  garden('#6d6c69',38,-.18,22,76,.45,11.1);
  for(let i=0;i<23;i++)garden('#e1daca',i*2.56,.055,24.61,.063,.025,5.13);
  // Short runs of horizontal screening alongside the parking court.
  for(let i=0;i<28;i++)fine('#796c5b',1.38,.48+i*.106,23.7,.14,.061,7.38);
  const materials=new Map();
  for(const [key,b] of bucket){
    const geo=new T.BufferGeometry();
    for(const [name,arr,size] of [['position',b.p,3],['color',b.c,3],['normal',b.n,3],['uv',b.t,2]])
      geo.setAttribute(name,new T.Float32BufferAttribute(arr,size));
    geo.setIndex(b.i);geo.computeBoundingSphere();
    const mat=['lights','windows','foyer'].includes(key)?new T.MeshBasicMaterial({vertexColors:true}):
      new T.MeshLambertMaterial({vertexColors:true,map:key==='tile'?brick:null});
    materials.set(key,mat);
    const mesh=new T.Mesh(geo,mat);mesh.name='residence_'+key;
    mesh.receiveShadow=true;mesh.castShadow=key==='tile'||key==='body';
    (key==='trim'?trim:key==='garden'||key==='foyer'?forecourt:root).add(mesh);
  }
  cube.dispose();rock.dispose();
  const apartment=buildHomeApartment(T,root,{pbr,registry,baseY:APARTMENT_FLOOR_OFFSET});
  function time(p){
    shine.opacity=p.isDay ? .19 : .46;
    materials.get('windows').color.set(p.isDay?'#374e75':'#ffdabb');
    materials.get('lights').color.set(p.isDay?'#c5b79e':'#fff5e5');
    materials.get('foyer').color.set(p.isDay?'#dcc8af':'#fff2da');
    for(const key of ['body','tile','garden','trim']){
      const mat=materials.get(key);
      mat.emissive.set(p.isDay?'#000000':'#403128');
      mat.emissiveIntensity=p.id==='night' ? .37 : .56;
    }
    apartment?.time(p);
  }
  function update(x,z,open=0,insideHome=false){
    const r=Math.hypot(x-344,z+49);
    trim.visible=r<230;
    forecourt.visible=r<163;
    for(const {side,door} of doors){
      const [dx,dz]=court(g+side*(.535+open*1.03),-.145);
      door.position.set(dx,0,dz);
    }
    apartment?.update(x,z,insideHome);
  }
  update(0,0,0,false);
  return {
    update,
    time,
    root,
    surface,
    apartment,
    getApartmentFloorY:()=>root.position.y+APARTMENT_FLOOR_OFFSET,
    setInteriorActive:(active)=>apartment?.setInteriorActive(active),
    dispose:()=>{apartment?.dispose();lightPlanes.dispose();},
  };
}
