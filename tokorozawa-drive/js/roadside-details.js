import {fixture,fixtureFall} from './drive.js?v=58';

// Street furniture for the driving circuit. Distances are in game metres.
// Labels use mihara_1km.json (GSI Anno). Directions follow the RdCL junctions.
// No sign, mirror or post position was surveyed. All hardware is original game art.
export const roadsideSource=Object.freeze({
  names:'国土地理院 optimal_bvmap-v1 Anno（加工）',
  directions:'道路中心線と地名・学校位置から推定',
  fixtures:'ゲーム用に創作。設置場所と標識の内容は現地未確認',
});

const guides=[
  [['↑','美原小学校','Mihara Elementary School']],
  [['←','美原町二丁目','Mihara-cho 2'],['→','並木五丁目','Namiki 5']],
  [['←','美原町三丁目','Mihara-cho 3']],
];
// ID, type, planted foot, front yaw (from +Z). A guide's face overhangs
// the near lane with >4.5 m headroom. The post stays outside the carriageway.
const sites=[
  ['school-west','guide',-38.9,8.55,-102,0],
  ['mihara-namiki','guide',193,13.32,-90,1],
  ['mihara-three','guide',386.3,10.92,-89,2],
  ['school-lane','mirror',105.1,13.92,-39],
  ['avenue-branch','mirror',203,13,-44],
  ['west-bend','mirror',16.72,-102.2,144],
  ['middle-bend','mirror',207.95,-103.68,-48],
  ['east-bend','mirror',399.35,-108.73,-42],
  ['branch-exit','stop',209.1,9.3,180],
  ['east-exit','stop',398.6,7.1,180],
  ['west-lane','stop',20.1,-102.54,90],
  ['middle-lane','stop',211.7,-104.17,90],
  ['gate-near','post',59.2,23.45,0],
  ['gate-far','post',69.7,23.52,0],
  ['west-reflector','post',10.16,-98,0],
  ['east-reflector','post',392.91,-98.3,0],
];
const sizes={guide:[.12,6.22],mirror:[.071,3.42],stop:[.055,3.03],post:[.077,.87]};

function roadGap(x,z,roads){
  let gap=Infinity;
  for(const {points,width} of roads){
    for(let i=1;i<points.length;i++){
      const [a,b]=points[i-1],[c,d]=points[i],u=c-a,v=d-b;
      const t=Math.min(1,Math.max(0,((x-a)*u+(z-b)*v)/(u*u+v*v||1)));
      gap=Math.min(gap,Math.hypot(x-a-u*t,z-b-v*t)-width*.5);
    }
  }
  return gap;
}

export function planRoadside(roadData,colliders=[]){
  const plan=[];
  if(!roadData?.roads?.length)return plan;
  for(const [id,type,x,z,degrees,face] of sites){
    const gap=roadGap(x,z,roadData.roads);
    if(gap<.39 || gap>1.8)continue;
    const buffer=type==='post' ? .3 : .82;
    if(colliders.some(b=>x>(b.minX??b.x-b.w)-buffer && x<(b.maxX??b.x+b.w)+buffer &&
                         z>(b.minZ??b.z-b.l)-buffer && z<(b.maxZ??b.z+b.l)+buffer))continue;
    const [w,height]=sizes[type];
    plan.push({id:'roadside_'+id,type,x,z,yaw:degrees*Math.PI/180,face,w,l:w,height,kind:'pole',gap,source:roadsideSource});
  }
  return plan;
}

// One atlas shared by the lettering, convex mirror artwork and painted hardware.
const inks=['#abb8bb','#626d72','#e5ebed','#ee6123','#fcde52','#353d43','#dd3829'];
const tile=i=>[8,8+i*304,704,288];
const mirrorTile=[752,304,256,256],stopTile=[752,16,256,256];
function makeAtlas(T){
  const c=document.createElement('canvas');
  c.width=c.height=1024;
  const g=c.getContext('2d');
  const text=(s,x,y,sz,max)=>{g.font='700 '+sz+'px "Yu Gothic","Meiryo",sans-serif';g.fillText(s,x,y,max)};
  g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='#c8d2d5';g.fillRect(0,0,1024,1024);
  guides.forEach((rows,i)=>{
    const [x,y,w,h]=tile(i);
    g.save();g.translate(x,y);
    g.fillStyle='#104d98';g.fillRect(-6,-6,w+12,h+12);
    g.strokeStyle=g.fillStyle='#f7fdff';g.lineWidth=6;
    g.beginPath();g.roundRect(10,10,w-20,h-20,17);g.stroke();
    rows.forEach(([arrow,jp,en],j)=>{
      const cy=rows.length===1 ? h/2 : 78+j*132;
      const right=arrow==='→',tx=right ? 287 : 417;
      g.save();g.translate(right ? 615 : 89,cy);
      g.rotate(arrow==='↑'?0:right?Math.PI/2:-Math.PI/2);
      g.lineWidth=16;g.beginPath();g.moveTo(0,46);g.lineTo(0,-41);
      g.moveTo(-33,-9);g.lineTo(0,-42);g.lineTo(33,-9);g.stroke();g.restore();
      text(jp,tx,cy-20,rows.length===1?85:71,493);
      text(en,tx,cy+(rows.length===1?49:37),rows.length===1?33:28,495);
    });
    g.restore();
  });
  g.strokeStyle='#f7fdff';
  g.save();g.translate(...stopTile.slice(0,2));
  g.fillStyle='#cb3128';g.fillRect(-5,-5,266,266);
  g.lineJoin='round';g.lineWidth=9;g.beginPath();
  g.moveTo(21,13);g.lineTo(235,13);g.lineTo(128,228);g.closePath();g.stroke();
  g.fillStyle='white';text('止まれ',128,69,45,135);text('STOP',128,109,25,100);g.restore();
  // Baked-style illustration, deliberately no live cube map or extra render.
  g.save();g.translate(...mirrorTile.slice(0,2));
  const sky=g.createLinearGradient(0,0,0,256);
  sky.addColorStop(0,'#739ab5');sky.addColorStop(.48,'#d4e4f0');sky.addColorStop(.5,'#819386');sky.addColorStop(1,'#324a5e');
  g.fillStyle=sky;g.fillRect(0,0,256,256);
  g.fillStyle='#667884';
  for(let i=0;i<11;i++)g.fillRect(i*24,102+17*Math.sin(i*2),24,46);
  g.fillStyle='#495966';g.beginPath();g.moveTo(140,121);g.lineTo(235,256);g.lineTo(6,256);g.closePath();g.fill();
  g.lineWidth=3;g.beginPath();g.moveTo(17,256);g.lineTo(139,124);g.lineTo(228,256);g.stroke();
  g.fillStyle='#ffffff66';g.beginPath();g.ellipse(81,66,53,17,-.51,0,Math.PI*2);g.fill();g.restore();
  inks.forEach((ink,i)=>{g.fillStyle=ink;g.fillRect(i*120,930,105,88)});
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  return tex;
}

export function buildRoadsideDetails(T,parent,registry,ground,roadData,colliders=[]){
  const fixtures=planRoadside(roadData,colliders),pages=new Map();
  if(!fixtures.length)return {fixtures,update(){},dispose(){}};
  const map=makeAtlas(T);
  registry.push(map);
  const mat=new T.MeshLambertMaterial({map,emissiveMap:map,emissive:0x666666});
  const box=new T.BoxGeometry(),pole=new T.CylinderGeometry(1,1,1,8);
  const plate=new T.PlaneGeometry(),round=new T.CircleGeometry(1,24);
  const disc=new T.CylinderGeometry(1,1,1,24).rotateX(Math.PI/2);
  const triangle=new T.BufferGeometry();
  triangle.setAttribute('position',new T.Float32BufferAttribute([-.5,.5,0,0,-.5,0,.5,.5,0],3));
  triangle.setAttribute('uv',new T.Float32BufferAttribute([0,1,.5,0,1,1],2));
  triangle.setIndex([0,1,2]);
  const p=new T.Vector3(),axis=new T.Vector3(),rotation=new T.Quaternion(),active=new Set();
  for(const f of fixtures){
    const key=Math.floor((f.x+44)/160);
    if(!pages.has(key))pages.set(key,{pos:[],uv:[],index:[],parts:[]});
    const page=pages.get(key),{pos,uv,index}=page;
    const base=ground(f.x,f.z),c=Math.cos(f.yaw),s=Math.sin(f.yaw);
    const start=index.length,vertexStart=pos.length/3;
    function add(shape,x,y,z,w,h,d,ink){
      const a=shape.attributes,off=pos.length/3;
      for(let i=0;i<a.position.count;i++){
        p.fromBufferAttribute(a.position,i);
        const dx=x+p.x*w,dz=z+p.z*d;
        pos.push(f.x+dx*c+dz*s,base+y+p.y*h,f.z-dx*s+dz*c);
        if(typeof ink==='number')uv.push((ink*120+52)/1024,1-974/1024);
        else uv.push((ink[0]+a.uv.getX(i)*ink[2])/1024,1-(ink[1]+(1-a.uv.getY(i))*ink[3])/1024);
      }
      for(const j of shape.index.array)index.push(off+j);
    }
    const guide=f.type==='guide',mirror=f.type==='mirror',post=f.type==='post';
    const high=guide ? 6.18 : mirror ? 3 : post ? .85 : 2.92;
    const tube=(bottom,top,r,ink)=>add(pole,0,(bottom+top)/2,0,r,top-bottom,r,ink);
    tube(-.08,high,f.w,mirror?3:post?2:0);
    tube(.015,.24,f.w+.038,1);
    if(guide){
      for(const y of [4.93,5.89]){
        add(box,2.36,y,0,4.9,.11,.14,0);
        for(const x of [1.44,3.96])add(box,x,y,-.103,.1,.28,.08,1);
      }
      add(box,2.7,5.41,.14,3.92,1.62,.107,1);
      add(plate,2.7,5.41,.196,3.88,1.58,1,tile(f.face));
      for(const y of [.51,.77])tube(y,y+.13,.124,4);
    }else if(mirror){
      add(box,.21,2.89,0,.54,.11,.12,1);
      add(disc,.39,2.96,.16,.46,.46,.14,3);
      add(disc,.39,2.96,.238,.427,.427,.03,5);
      add(round,.39,2.96,.256,.40,.40,1,mirrorTile);
      for(const y of [.67,.9,1.13])tube(y,y+.12,.074,4);
    }else if(post){
      tube(.82,.87,.078,1);
      for(const y of [.47,.66])tube(y,y+.09,.079,3);
    }else{
      add(triangle,0,2.62,.073,.86,.81,1,stopTile);
      add(triangle,0,2.62,.065,-.86,.81,1,1);
      tube(.53,.68,.058,4);
    }
    page.parts.push({id:f.id,start,count:index.length-start,vertexStart,vertexEnd:pos.length/3,f,base});
  }
  for(const g of [box,pole,plate,round,disc,triangle])g.dispose();
  for(const [key,page] of pages){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(page.pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(page.uv,2));
    g.setIndex(page.index);g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,mat);
    mesh.name='mihara_roadside_'+key;mesh.userData.parts=page.parts;mesh.receiveShadow=true;
    const initial=Float32Array.from(page.pos), normals=g.attributes.normal.array.slice();
    for(const part of page.parts) {
      const {f,base,vertexStart,vertexEnd}=part;
      const move=(dx,dz,t)=>{
        const attr=g.attributes.position, normal=g.attributes.normal;
        const pose=t&&fixtureFall(t.at,performance.now(),t.distance,f.type==='guide'?1.40:1.55);
        rotation.setFromAxisAngle(axis.set(dz,0,-dx),pose?.tilt||0);
        const travel=pose?.travel||0, ox=f.x+travel*dx,oz=f.z+travel*dz;
        const dy=pose?ground(ox,oz)-base+pose.rise+.09*(pose.tilt/1.55):0;
        for(let i=vertexStart;i<vertexEnd;i++){
          const j=i*3;
          p.set(initial[j]-f.x,initial[j+1]-base,initial[j+2]-f.z).applyQuaternion(rotation);
          attr.setXYZ(i,p.x+ox,p.y+base+dy,p.z+oz);
          p.fromArray(normals,j).applyQuaternion(rotation);normal.setXYZ(i,p.x,p.y,p.z);
        }
        attr.addUpdateRange(vertexStart*3,(vertexEnd-vertexStart)*3);
        normal.addUpdateRange(vertexStart*3,(vertexEnd-vertexStart)*3);
        attr.needsUpdate=normal.needsUpdate=true;
        return pose?.done;
      };
      const body=fixture('pole',f.x,f.z,f.w,f.l,(dx,dz,hit)=>{
        if(!hit){active.delete(part);move(0,0,null);return;}
        const traj={at:performance.now(),distance:Math.min(3.4,.55+hit.speed*.135)};
        part.step=()=>move(dx,dz,traj);
        active.add(part);
      },{breakaway:true,id:f.id});
      Object.assign(f,body);
    }
    parent.add(mesh);pages.set(key,mesh);
  }
  return {fixtures,
    update(x,z){
      for(const part of active)if(part.step())active.delete(part);
      for(const mesh of pages.values()){
        const {center,radius}=mesh.geometry.boundingSphere;
        mesh.visible=Math.hypot(x-center.x,z-center.z)<radius+(mesh.visible?270:245);
      }
    },
    dispose(){
      for(const m of pages.values()){m.removeFromParent();m.geometry.dispose();}
      pages.clear();active.clear();mat.dispose();fixtures.length=0;
      // The store's texture registry releases the shared atlas once.
    }
  };
}
