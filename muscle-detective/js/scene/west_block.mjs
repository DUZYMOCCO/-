
export const WEST_MIN_X=-60.5;
export const WEST_BLOCK_SPECS=[{"id":"brown_awning_shop","sign":"TARNISH","x0":-59,"x1":-48.6,"z0":-14,"z1":-6,"height":7.2,"roof":"parapet","wallTile":"brick_brown","floor2Bays":3,"accent":"brass","entrance":"西寄りの片側入口、幅1.45m。外開きの木製二重扉に磨りガラスの小窓、真鍮の把手と蹴込み板、切妻屋根の小庇を入口上に据える","note":"低い腰石と銅色の雨押えで、夕景に鈍く光る重い店構え","face":"north","baseY":0.16,"name":"TARNISH","kind":"shop","trimTile":"stone_trim","skin":"weathered","floors":2,"windows":[{"cx":-2.7368421052631575,"cy":4.45,"w":1.1,"h":1.68,"lit":true},{"cx":0.0,"cy":4.45,"w":1.1,"h":1.68,"lit":true},{"cx":2.7368421052631575,"cy":4.45,"w":1.1,"h":1.68,"lit":true}],"parts":{"cornice":{"height":0.32,"depth":0.48},"westFacade":"parapet"},"profileHeight":7.2},{"id":"green_gable_shop","sign":"MILLER","x0":-45.9,"x1":-38.5,"z0":-14,"z1":-6,"height":8.9,"roof":"gable","wallTile":"brick_ochre","floor2Bays":2,"accent":"painted_green","entrance":"中央入口、幅1.6m。古緑の框に白い欄間、左右対称の二段ガラスと真鍮の引手、正面切妻の妻面下に位置","note":"切妻の妻面を正面に向け、腐朽した緑の庇が暖色の窓を縁取る","face":"north","baseY":0.16,"name":"MILLER","kind":"shop","trimTile":"stone_trim","skin":"weathered","floors":3,"windows":[{"cx":-1.3214285714285712,"cy":4.45,"w":1.35,"h":1.68,"lit":true},{"cx":1.3214285714285712,"cy":4.45,"w":1.35,"h":1.68,"lit":true},{"cx":-1.3214285714285712,"cy":7.3,"w":1.35,"h":1.68,"lit":true},{"cx":1.3214285714285712,"cy":7.3,"w":1.35,"h":1.68,"lit":false}],"parts":{"cornice":{"height":0.32,"depth":0.48},"westFacade":"gable"},"profileHeight":10.4}];
export const WEST_COLLIDERS=WEST_BLOCK_SPECS.map(b=>({id:b.id,x0:b.x0,x1:b.x1,z0:b.z0,z1:b.z1,y0:.16,y1:.16+b.profileHeight+.38}));
export const WEST_CAMERA_BOXES=WEST_COLLIDERS.map(b=>({id:b.id,minX:b.x0,minY:b.y0,minZ:b.z0,maxX:b.x1,maxY:b.y1,maxZ:b.z1}));
export function sampleWestSurface(x,z) {
  if (x<WEST_MIN_X || x>=-22) return null;
  const branch=x>=-34.5&&x<=-25.5;
  const walk=!branch&&((z>=-17.3&&z<=-1.3)||(z>=7.7&&z<=11.15));
  return {id:walk?'west_walk':'west_road',y:walk ? .16 : .04,material:walk?'concrete':'asphalt',hardness:'hard'};
}
export function createWestStreets(T,scene,oldFacades) {
  const old=oldFacades.group.getObjectByName('NoirRoadAsphalt');
  const row=new T.Group();row.name='West Block Street';
  const lo=WEST_MIN_X;
  function plane(x0,x1,z0,z1,y,mat,phase=null){
    const g=new T.PlaneGeometry(x1-x0,z1-z0);g.rotateX(-Math.PI/2);
    if(phase)for(let i=0;i<g.attributes.uv.count;i++){
      const u=g.attributes.uv;u.setXY(i,phase[0]+phase[1]*u.getX(i),u.getY(i));
    }
    const m=new T.Mesh(g,mat);m.position.set((x0+x1)*.5,y,(z0+z1)*.5);m.receiveShadow=true;row.add(m);
  }
  plane(lo,-32,-1.25,7.65,.046,old.material,[(lo+32)/64,(-32-lo)/64]);
  plane(-34.5,-25.5,-17.3,-1.25,.043,old.material,[0,9/64]);
  plane(-34.5,-25.5,7.65,11.15,.043,old.material,[0,9/64]);
  const concrete=new T.MeshStandardMaterial({color:0xb6ac99,roughness:.9});
  const curb=new T.MeshStandardMaterial({color:0x8d8779,roughness:.9});
  for(const [a,b]of [[lo,-34.5],[-25.5,-24]]){
    plane(a,b,-17.3,-1.3,.16,concrete);plane(a,b,7.7,11.15,.16,concrete);
    for(const z of [-1.3,7.7]){
      const m=new T.Mesh(new T.BoxGeometry(b-a,.12,.11),curb);
      m.position.set((a+b)*.5,.10,z);row.add(m);
    }
  }
  const seam=new T.MeshStandardMaterial({color:0x62594c,roughness:.92});
  const seams=new T.InstancedMesh(new T.BoxGeometry(.021,.009,4.4),seam,20);
  const mx=new T.Matrix4();
  for(let i=0;i<20;i++)seams.setMatrixAt(i,mx.makeTranslation(-59.7+i*1.21,.164,-3.63));
  row.add(seams);
  const amber=new T.MeshStandardMaterial({color:0xd2a24a,roughness:.76});
  const marks=new T.InstancedMesh(new T.BoxGeometry(12.9,.002,.135),amber,4);
  for(let i=0;i<4;i++)marks.setMatrixAt(i,mx.makeTranslation(i<2?-53.96:-40.94,.051,i%2===0?3.06:3.34));
  row.add(marks);
  // Names belong to the two fictional shops only; no assets or new GPU light sources.
  for(const b of WEST_BLOCK_SPECS){
    const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
    const c=canvas.getContext('2d'), isGreen=b.accent==='painted_green';
    const grd=c.createLinearGradient(0,0,0,64);
    grd.addColorStop(0,isGreen?'#394b3f':'#554535');grd.addColorStop(1,isGreen?'#222d27':'#312821');
    c.fillStyle=grd;c.fillRect(0,0,256,64);c.strokeStyle='#9c8157';c.strokeRect(7,7,242,50);
    c.fillStyle='#dfc398';c.font='bold 33px Georgia';c.textAlign='center';c.textBaseline='middle';c.fillText(b.sign,128,35);
    const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
    const mat=new T.MeshStandardMaterial({map:tex,roughness:.83,color:0xe1dccf});
    const m=new T.Mesh(new T.PlaneGeometry(isGreen?3.35:3.65,.84),mat);
    m.position.set((b.x0+b.x1)*.5+(isGreen?0:.65),3.35,b.z1+.21);row.add(m);
  }

  const files=['albedo','normal'].map(k=>new T.TextureLoader().load('./assets/textures/noir_pbr/west_office_brick_'+k+'.jpg?v=24'));
  files[0].colorSpace=T.SRGBColorSpace;
  for(const tex of files){tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=4}
  for(const b of WEST_BLOCK_SPECS){
    const warm=b.wallTile==='brick_brown';
    const skin=new T.MeshStandardMaterial({map:files[0],normalMap:files[1],normalScale:new T.Vector2(.63,.63),
      color:warm?0xf2e8dc:0xe7d3ac,roughness:.91,metalness:0,emissive:warm?0xf9e3ce:0xf5e9d9,emissiveMap:files[0],emissiveIntensity:.42});
    function facade(w,h,x,y,z,r){
      const mg=new T.PlaneGeometry(w,h),uv=mg.attributes.uv;
      for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/1.55,uv.getY(i)*h/2.5);
      const m=new T.Mesh(mg,skin);m.position.set(x,y,z);m.rotation.y=r;m.receiveShadow=true;row.add(m);
    }
    const x=(b.x0+b.x1)*.5,y=.16+b.height*.5,z=(b.z0+b.z1)*.5;
    facade(b.x1-b.x0,b.height,x,y,b.z1+.009,0);
    facade(b.x1-b.x0,b.height,x,y,b.z0-.009,Math.PI);
    facade(b.z1-b.z0,b.height,b.x0-.009,y,z,-Math.PI/2);
    facade(b.z1-b.z0,b.height,b.x1+.009,y,z,Math.PI/2);
  }
  // Simple worn pavers and a drainage strip, within the alley and flush with the walk plane.
  const paverMat=new T.MeshStandardMaterial({roughness:.97,color:0xffffff});
  const pavers=new T.InstancedMesh(new T.BoxGeometry(.44,.011,.40),paverMat,80);
  for(let i=0;i<80;i++){
    const r=Math.floor(i/5),c=i%5;
    pavers.setMatrixAt(i,mx.makeTranslation(-48.36+c*.50+(r%2)*.08,.163,-6.27-r*.442));
    pavers.setColorAt(i,new T.Color([0x878071,0x928779,0x9c9081,0x837b70][(i*31+r)%4]));
  }
  row.add(pavers);
  const drain=new T.Mesh(new T.BoxGeometry(.09,.013,7.22),seam);
  drain.position.set(-47.18,.165,-9.65);row.add(drain);
  scene.add(row);return row;
}
