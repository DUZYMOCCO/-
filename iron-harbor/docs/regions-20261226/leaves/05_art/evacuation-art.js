// Temporary field-scale playable avatar. Not a replacement for the authored boy rig.
export function makeEvacuationArt(T,host,art){
  const hero=new T.Group(),wreck=new T.Group(),{scene,carRoot}=host;
  const body=new T.Group();hero.add(body);scene.add(hero,wreck);
  hero.name='少年・撤退時の仮モデル';wreck.name='置いてきた車体';
  const geos=new Set(),materials=new Set();
  const mat=(color)=>{const m=new T.MeshLambertMaterial({color});materials.add(m);return m;};
  const shirt=mat(0x26374c),boots=mat(0x28252a),skin=mat(0xb97c52),scarf=mat(0xcf6636),pack=mat(0x594e41);
  const box=(x,y,z,w,h,d,m,root=body)=>{
    const g=new T.BoxGeometry(w,h,d);geos.add(g);
    const mesh=new T.Mesh(g,m);mesh.position.set(x,y,z);root.add(mesh);return mesh;
  };
  box(0,1.12,0,.44,.55,.25,shirt);
  box(0,1.54,-.015,.26,.28,.23,skin);
  box(0,1.69,0,.285,.11,.24,boots);
  box(0,1.385,-.08,.3,.11,.295,scarf);
  box(0,1.18,.19,.33,.35,.14,pack);
  const legs=[],arms=[];
  for(const side of [-1,1]){
    const leg=new T.Group();body.add(leg);leg.position.set(.13*side,.85,0);legs.push(leg);
    box(0,-.36,0,.17,.68,.17,shirt,leg);box(0,-.76,-.035,.185,.16,.27,boots,leg);
    const arm=new T.Group();body.add(arm);arm.position.set(.29*side,1.33,0);arms.push(arm);
    box(0,-.24,0,.135,.45,.155,shirt,arm);box(0,-.485,0,.13,.15,.135,skin,arm);
  }
  hero.visible=false;
  const seat=art.companion?.parent??null;
  let lastRobot='seated';
  function update(s,p){
    const foot=s.mode!=='vehicle';
    hero.visible=foot;
    if(foot){
      hero.position.set(p.x,p.y,p.z);hero.rotation.set(0,-p.heading,0);
      const phase=p.distance*4.3,amount=Math.min(1,Math.abs(p.speed)/3.7);
      body.rotation.x=s.mode==='down'?Math.PI*.48:0;
      body.position.y=s.mode==='down'?0:Math.abs(Math.cos(phase))*.035*amount;
      for(let i=0;i<2;i++){
        legs[i].rotation.x=(i?-1:1)*Math.sin(phase)*amount*.55;
        arms[i].rotation.x=legs[i].rotation.x*-.66;
      }
    }
    if(art.car&&carRoot){
      if(foot&&s.wreck){
        if(art.car.parent!==wreck){
          wreck.position.set(s.wreck.x,host.heightAt(s.wreck.x,s.wreck.z)+.046,s.wreck.z);
          wreck.rotation.copy(carRoot.rotation);
          wreck.rotation.z+=.12;
          wreck.add(art.car);
        }
      }else if(art.car.parent!==carRoot)carRoot.add(art.car);
    }
    const robot=art.companion,r=s.robot;
    if(!robot)return;
    if(r.status!==lastRobot||r.status==='seated'&&seat&&robot.parent!==seat){
      if(r.status==='seated'&&seat){
        seat.add(robot);robot.position.set(0,0,0);robot.rotation.set(0,0,0);robot.scale.setScalar(.58);
      }else if(r.status==='carried'){
        const parent=foot?body:carRoot;
        parent?.add(robot);robot.position.set(0,foot?1.19:1.29,foot?.28:1.48);
        robot.rotation.set(.35,Math.PI,.25);robot.scale.setScalar(.56);
      }else{
        scene.add(robot);robot.scale.setScalar(.88);
      }
      lastRobot=r.status;
    }
    if(r.status==='following'||r.status==='stranded'){
      robot.position.set(r.x,host.heightAt(r.x,r.z)+(r.status==='stranded'?.24:0),r.z);
      robot.rotation.set(r.status==='stranded'?.76:0,-p.heading,r.status==='stranded'?.48:0);
    }
  }
  function dispose(){
    hero.removeFromParent();wreck.removeFromParent();
    for(const g of geos)g.dispose();for(const m of materials)m.dispose();
  }
  return {update,dispose};
}