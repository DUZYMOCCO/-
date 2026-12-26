import {DRY_RUIN} from './dry-ruin.js';

// A single short-range, nonblocking draw, stitched from stock Three geometries.
// Clay ribs and the oxydized wire are visibly separate; nothing is emissive.
export function installDryRuinPreview(host){
  const {THREE:T,scene,state}=host;
  state.dryRuinPreview=true;
  const pos=[],norm=[],pigment=[];
  const tint=new T.Color();
  function add(g,c,x,y,z,roll=0,yaw=0){
    g.rotateZ(roll);g.rotateY(yaw);g.translate(x,y,z);
    const a=g.index?g.toNonIndexed():g;
    const p=a.getAttribute('position'),n=a.getAttribute('normal');tint.set(c);
    for(let i=0;i<p.count;i++){
      pos.push(p.getX(i),p.getY(i),p.getZ(i));
      norm.push(n.getX(i),n.getY(i),n.getZ(i));
      pigment.push(tint.r,tint.g,tint.b);
    }
    if(a!==g)a.dispose();g.dispose();
  }
  const box=(c,x,y,z,w,h,d,j=0,yaw=0)=>add(new T.BoxGeometry(w,h,d),c,x,y,z,j,yaw);
  const clay=[0x8f9d92,0xa5af9f,0x929d8c,0x8f9489];
  // A chip of the corroded bracket and irregular sand half conceal the root.
  box(0x74675c,.01,.03,.02,.97,.13,.37,-.105,.19);
  box(0x776b59,.05,.085,-.067,.62,.096,.20,.035,.10);
  box(0xa0835e,-.32,.025,.15,.73,.12,.28,-.025,.17);
  add(new T.CylinderGeometry(.102,.092,.78,7),0x5c685b,.02,.145,-.04,Math.PI/2,-.11);
  for(let i=0;i<4;i++){
    const rad=[.171,.182,.169,.145][i];
    add(new T.CylinderGeometry(rad*.94,rad,.061,8),clay[i],
      -.25+i*.158,.153+i*.017,-.04,Math.PI/2+.10,-.11);
  }
  // A short visible coil terminates at the snapped wire, not functioning hardware.
  add(new T.TorusGeometry(.187,.026,4,18,Math.PI*1.76),0x7c4c31,.28,.137,.06,.06,0);
  add(new T.TorusGeometry(.216,.023,4,18,Math.PI*1.72),0xa2683e,.31,.136,.077,.06,.12);
  const geometry=new T.BufferGeometry();
  for(const [name,a] of [['position',pos],['normal',norm],['color',pigment]])
    geometry.setAttribute(name,new T.Float32BufferAttribute(a,3));
  geometry.computeBoundingSphere();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.94,metalness:.065});
  const o=new T.Mesh(geometry,material);
  const x=85.8,z=-353.6;
  o.position.set(x,host.heightAt(x,z)+.022,z);o.rotation.y=.48;
  o.name='砂に埋もれた碍子と銅線';o.visible=false;scene.add(o);
  const off=host.on('render',()=>{
    const near=Math.hypot(DRY_RUIN.x-state.x,DRY_RUIN.z-state.z)<22;
    o.visible=near&&!state.dryRuinPaid&&!Object.hasOwn(state.cargoGoods,DRY_RUIN.good);
  });
  return ()=>{off();scene.remove(o);geometry.dispose();material.dispose();};
}
