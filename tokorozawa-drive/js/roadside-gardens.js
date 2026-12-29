// All garden designs and positions are fictional. Only the streets and the
// exclusion polygons come from the existing GSI bake. No address or owner data.
const lanes=[
  ['back',true,-106,13.3,395.9],
  ['west',false,13,-105,-10],
  ['middle',false,205,-105,-10],
  ['east',false,395.7,-105,-10],
];

// Sample the actual tangent rather than placing a straight fence across a bend.
function laneSamples(roads,horizontal,axis){
  const segments=[];
  for(const {points,width} of roads){
    if(width<4 || width>5.5)continue;
    for(let i=1;i<points.length;i++){
      let [x,z]=points[i-1],[ex,ez]=points[i];
      if((horizontal?x>ex:z>ez))[x,z,ex,ez]=[ex,ez,x,z];
      const dx=ex-x,dz=ez-z,len=Math.hypot(dx,dz);
      if(len<.1 || Math.abs(horizontal?dz:dx)>.09*len)continue;
      if(Math.abs((horizontal?z:x)-axis)>2)continue;
      segments.push({x,z,dx,dz,width,ux:dx/len,uz:dz/len});
    }
  }
  return at=>{
    for(const s of segments){
      const t=horizontal?(at-s.x)/s.dx:(at-s.z)/s.dz;
      if(t>=0 && t<=1)return {...s,x:s.x+t*s.dx,z:s.z+t*s.dz};
    }
  };
}

export function planRoadsideGardens(network,colliders=[]){
  const plan=[];
  if(!network?.roads?.length || !network.covers || !network.branch)return plan;
  const solids=colliders.map(b=>[b.minX??b.x-b.w,b.maxX??b.x+b.w,b.minZ??b.z-b.l,b.maxZ??b.z+b.l])
    .filter(([x0,x1,z0,z1])=>x1>2 && x0<407 && z1>-119 && z0<0);
  for(const [name,horizontal,axis,start,end] of lanes){
    const sample=laneSamples(network.roads,horizontal,axis);
    const n=Math.floor((end-start)/8.4),stride=(end-start)/n;
    for(const sign of [-1,1])for(let i=0;i<n;i++){
      const key=(i*13+(sign+1)*3+Math.round(axis))>>>0;
      // Keep the last west-side planting beyond the side alley at z=-16.9.
      const at=name==='west' && sign===1 && i===n-1 ? end-1.54 :
        start+(i+.5)*stride+.66*Math.sin(i*5+sign);
      if(name==='back' && sign>0 && at>339 && at<394)continue; // apartment court and drop-off
      const a=sample(at);
      if(!a)continue;
      const {ux,uz}=a,nx=-uz,nz=ux;
      // Different lengths leave openings for a driveway or a gate. Try a
      // smaller footprint before giving up a slot; never move into the lane.
      const primary=['hedge','wall','pots','hedge','wall','hedge','wall'][key%7];
      for(const [type,length] of [[primary,4.7+.82*Math.cos(key%17)],[primary,3.15],['pots',1.32]]){
        const w=(type==='pots'?Math.min(length,2.9):length)/2;
        const l=type==='wall' ? .145 : type==='hedge' ? .39 : .245;
        const d=sign*(a.width/2+l+.68+(type==='pots'?0:.28*(1+Math.cos(i*6.9+sign))));
        const x=a.x+nx*d,z=a.z+nz*d;
        const bx=Math.abs(ux)*w+Math.abs(nx)*l+.17,bz=Math.abs(uz)*w+Math.abs(nz)*l+.17;
        if(solids.some(b=>x+bx>b[0] && x-bx<b[1] && z+bz>b[2] && z-bz<b[3]))continue;
        let clear=true;
        for(const off of [-w,0,w]){
          const px=x+ux*off,pz=z+uz*off;
          if(network.covers(px,pz,l+.53) || network.branch(px,pz,ux,uz,3.6)){clear=false;break;}
        }
        if(!clear)continue;
        const height=type==='wall' ? .816 : type==='hedge' ? 1.02+.115*Math.sin(i*2.1) : .58;
        // A small paved or soil apron grades the edge of the aerial texture.
        const front=Math.abs(d)-a.width/2-.51;
        let back=l+.08;
        for(const extra of [.45,.9,1.35]){
          const px=x+sign*nx*extra,pz=z+sign*nz*extra;
          if(Math.abs(d)+extra+l>a.width/2+3.45 ||
            solids.some(b=>px+bx>b[0] && px-bx<b[1] && pz+bz>b[2] && pz-bz<b[3]) ||
            [-w,0,w].some(t=>network.covers(px+ux*t,pz+uz*t,l+.53)))break;
          back=l+extra;
        }
        plan.push({id:'garden_'+name+'_'+sign+'_'+i,kind:'garden',type,low:true,
          source:'創作',x,z,w,l,front,back,height,yaw:-Math.atan2(uz,ux),ux,uz,sign,key,
          page:name+'_'+(horizontal ? Math.floor((at-start)/82) : 0)});
        break;
      }
    }
  }
  return plan;
}

// Coloured indexed faces share one material. The first index range holds
// silhouettes and the second holds near-only mortar joints, leaves and blooms.
function compilePage(T,rows,ground){
  const pos=[],rgb=[],indices=[],palette=new Map();
  function color(hex){
    if(!palette.has(hex))palette.set(hex,new T.Color(hex));
    return palette.get(hex);
  }
  function draw(f,detail){
    const {x,z,w,l,ux,uz,height,sign,key}=f;
    const h=height-(f.type==='wall' ? .036 : 0);
    const y0=ground(x-w*ux,z-w*uz),y1=ground(x+w*ux,z+w*uz);
    const y=(y0+y1)*.5,rise=(y1-y0)/(2*w);
    // Local +Z always points towards the road.
    function face(ink,...points){
      const first=pos.length/3,c=color(ink);
      for(const [a,b,d] of points){
        pos.push(x+a*ux+sign*uz*d,y+b+a*rise,z+a*uz-sign*ux*d);
        rgb.push(c.r,c.g,c.b);
      }
      for(let j=2;j<points.length;j++){
        if(sign<0)indices.push(first,first+j-1,first+j);
        else indices.push(first,first+j,first+j-1);
      }
    }
    const panel=(u,v,b,t,d,tone)=>face(tone,[u,b,d],[v,b,d],[v,t,d],[u,t,d]);
    function block(u,v,b,t,depth,front,top,side){
      panel(u,v,b,t,depth,front);
      panel(v,u,b,t,-depth,side);
      face(top,[u,t,depth],[v,t,depth],[v,t,-depth],[u,t,-depth]);
      for(const k of [-1,1]){
        const a=k<0?u:v,d=k*depth;
        face(side,[a,b,d],[a,b,-d],[a,t,-d],[a,t,d]);
      }
    }
    if(!detail){
      const tint=f.type==='hedge' ? 0x766b52 : [0x98938a,0x9ea09c,0xaaa89c][key%3];
      const strip=(a,b,ink)=>face(ink,[-w,.038,a],[w,.038,a],[w,.038,b],[-w,.038,b]);
      strip(f.front,l+.08,tint);
      strip(l+.08,-l-.04,0x595a4e);
      strip(-l-.04,-f.back,tint);
    }
    if(f.type==='wall'){
      if(!detail){
        block(-w,w,-.07,.16,.136,0x73766f,0x94938b,0x616763);
        block(-w,w,.16,h-.065,.105,[0xb3ae9e,0xacaea7,0xc3bcab][key%3],0xb6b5af,0x969990);
        block(-w,w,h-.065,h,l,0x868681,0xc7c7bf,0x757a76);
      }else{
        const n=Math.ceil(w*2/.42);
        for(let r=0;r<3;r++){
          const b=.16+r*.185;
          panel(-w,w,b,b+.014,.109,0x777971);
          for(let j=1;j<n;j++){
            const a=-w+j*2*w/n;
            panel(a-.006,a+.006,b+.014,b+.185,.109,0x797d77);
          }
        }
        for(const a of [-w,w-.2])block(a,a+.2,.14,h+.036,.143,0x96968d,0xbebfb7,0x818680);
      }
    }else if(f.type==='hedge'){
      const n=Math.ceil(w*2/.55);
      const shade=[0x3a6035,0x34603d,0x4c6e38,0x416633];
      const light=[0x759748,0x6e923d,0x85a451,0x84aa61];
      if(!detail)block(-w,w,-.065,.19,l,0x8e9089,0x63695a,0x74776b);
      let prev;
      for(let j=0;j<=n;j++){
        const a=-w+(w*2)*j/n,b=h-.046*(1+Math.sin(j*4+key)),d=l-.044+.016*Math.cos(j*7+key);
        const ring=[[a,.175,d*.8],[a,b-.21,d],[a,b,d*.69],[a,b,-d*.69],[a,b-.21,-d],[a,.175,-d*.8]];
        if(!detail){
          if(j===0)face(0x355837,...ring);
          if(j===n)face(0x355837,...ring.slice().reverse());
          if(prev)for(let k=0;k<5;k++){
            const ink=k===0?shade[(key+j)%4]:k===4?0x345037:light[(j+k+key)%4];
            face(ink,prev[k],ring[k],ring[k+1],prev[k+1]);
          }
        }else if(j>0){
          // Small protruding sprays break up the clipped top and front edge.
          for(let k=0;k<8;k++){
            const u=a-(k+.5)*w/(4*n),v=Math.sin((j*7+k)*43+key);
            const y=k%3===0?b-.05:.54+v*.22;
            const q=k%3===0?d*.77:d*.98;
            face(light[(k+j)%4],[u-.053,y,q-.044],[u+.052,y+.012,q-.026],[u+.043*v,y+.105,q+.029]);
          }
        }
        prev=ring;
      }
    }else{
      const n=w>1?3:2,step=2*w/n;
      for(let j=0;j<n;j++){
        const a=-w+(j+.5)*step,r=step*.44;
        if(!detail){
          const tone=(key+j)%3===0?0xb7a78d:0xac6043;
          block(a-r,a+r,-.024,.19,.194,tone,0x554c3b,0x964f37);
          block(a-r-.024,a+r+.024,.16,.218,.218,0xd49877,0x62563c,tone);
        }
        const count=detail?9:6;
        for(let k=0;k<count;k++){
          const u=a+Math.sin(k*35+j)*r*.78,v=.394+.101*Math.cos(k*1.8+j),d=Math.sin(k*7)*.123;
          const s=k%2?1:-1;
          if(!detail){
            face(k%2?0x507639:0x80a24c,[u-.082,.2,d],[u+.08,.2,d],[u+s*.086,v,d+.1]);
          }else{
            const ink=[0xf0d9be,0xe27366,0xf3bf54,0xe1a1b8][key%4];
            face(0x6a9040,[u-.035,.2,d],[u+.065,.22,d],[u,v,d+.045]);
            face(ink,[u-.045,v,d+.04],[u,v-.041,d+.057],[u+.045,v,d+.04],[u,v+.052,d+.045]);
          }
        }
      }
    }
  }
  for(const f of rows)draw(f,false);
  const far=indices.length;
  for(const f of rows)draw(f,true);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
  return {geo,far};
}

export function buildRoadsideGardens(T,parent,registry,ground,roadData,colliders=[]){
  const fixtures=planRoadsideGardens(roadData,colliders);
  const material=new T.MeshLambertMaterial({vertexColors:true});
  const groups=new Map(),pages=[];
  for(const f of fixtures){
    if(!groups.has(f.page))groups.set(f.page,[]);
    groups.get(f.page).push(f);
  }
  for(const [key,rows] of groups){
    const {geo,far}=compilePage(T,rows,ground);
    const mesh=new T.Mesh(geo,material);
    mesh.name='mihara_gardens_'+key;
    mesh.userData.ids=rows.map(f=>f.id);
    mesh.receiveShadow=true;
    parent.add(mesh);pages.push({mesh,geo,far});
  }
  function update(x,z){
    for(const {mesh,geo,far} of pages){
      const {center,radius}=geo.boundingSphere;
      const distance=Math.hypot(x-center.x,z-center.z)-radius;
      mesh.visible=distance<(mesh.visible?115:104);
      geo.setDrawRange(0,distance<45?geo.index.count:far);
    }
  }
  update(0,0);
  return {fixtures,update,dispose(){
    for(const {mesh,geo} of pages){mesh.removeFromParent();geo.dispose();}
    material.dispose();pages.length=0;fixtures.length=0;
  }};
}
