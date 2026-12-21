import {SALT_CACHE} from './salt-cache.js';
import {heightAt} from './world.js';

// Packed into one vertex-colour mesh per state so only one draw is ever visible.
function pile(T,open){
  const unit=new T.BoxGeometry(1,1,1).toNonIndexed();
  const vertices=unit.getAttribute('position'), normals=unit.getAttribute('normal');
  const p=[],n=[],c=[];
  const v=new T.Vector3(), normal=new T.Vector3(), euler=new T.Euler(), col=new T.Color();
  const box=(x,y,z,w,h,d,color,tilt=0,yaw=0,bank=0)=>{
    euler.set(tilt,yaw,bank,'YXZ');col.set(color);
    for(let i=0;i<vertices.count;i++){
      v.fromBufferAttribute(vertices,i).multiply({x:w,y:h,z:d}).applyEuler(euler);
      normal.fromBufferAttribute(normals,i).applyEuler(euler);
      p.push(v.x+x,v.y+y,v.z+z);n.push(normal.x,normal.y,normal.z);c.push(col.r,col.g,col.b);
    }
  };
  // A chipped case body and raised lid, not a level hatch set in the ground.
  const corner=[[-.84,-.54],[.82,-.54],[.82,.28],[.61,.54],[-.84,.54]];
  function face(tint,points){
    col.set(tint);
    const a=new T.Vector3(),b=new T.Vector3();
    for(let i=1;i<points.length-1;i++){
      a.fromArray(points[i]).sub(v.fromArray(points[0]));
      b.fromArray(points[i+1]).sub(v.fromArray(points[0]));
      normal.crossVectors(a,b).normalize();
      for(const point of [points[0],points[i],points[i+1]]){
        p.push(...point);n.push(normal.x,normal.y,normal.z);c.push(col.r,col.g,col.b);
      }
    }
  }
  function chippedPrism(low,high,tints){
    const down=corner.map(([x,z])=>[x,low(x,z),z]);
    const up=corner.map(([x,z])=>[x,high(x,z),z]);
    face(tints[0],down);face(tints[1],[...up].reverse());
    for(let j=0;j<corner.length;j++){
      const k=(j+1)%corner.length;
      face(j===2?tints[3]:tints[2],[down[j],up[j],up[k],down[k]]);
    }
  }
  chippedPrism(()=>-.09,()=>.325,[0x353b39,0x525a51,0x404845,0x997857]);
  box(.02,.35,.55,.22,.12,.052,0xa18d69,.08,0,-.12); // single worn front latch
  box(-.69,.185,.53,.12,.24,.097,0x645a47,0,0,.10);
  // The side handle has an open center visible at a drive-by angle.
  for(const z of [-.31,.14])box(.927,.317,z,.286,.080,.074,0x6b6353,0,0,.14);
  box(1.044,.338,-.084,.083,.089,.52,0x9f8665,0,.045,.14);
  box(.12,.025,.78,1.6,.08,.51,0xb29670,.018);
  box(-.82,.035,-.37,.47,.10,.82,0xa98961,.10,-.28);
  box(.82,.023,.14,.45,.08,1.00,0xa78963,.04,.16);
  box(-.67,.61,-1.09,.069,1.32,.079,0x613d27,.09,0,-.10);
  box(-.48,1.15,-1.05,.407,.23,.044,0xc98139,.12,-.22,-.10);
  if(open){
    box(-.04,.38,-.018,1.37,.034,.86,0x574b37); // shallow floor, no black shaft
    box(-.04,.692,-.39,1.40,.11,.83,0x515c52,-1.05,-.08,.066);
    box(.49,.94,-.24,.22,.073,.24,0x77634d,-1.05,-.08,.066);
  }else{
    const base=(x,z)=>.383+.064*x+.21*z;
    chippedPrism(base,(x,z)=>base(x,z)+.095,[0x343b36,0x566056,0x535b51,0xb18b63]);
    box(-.46,.515,.27,.43,.031,.22,0x8f7760,-.17,-.06,.06);
  }
  unit.dispose();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geometry.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(c,3));
  geometry.computeBoundingSphere();
  return geometry;
}

export function putSaltCache(T,scene){
  const g=new T.Group(),mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:.08});
  const hiddenCase=new T.Mesh(pile(T,false),mat),openedCase=new T.Mesh(pile(T,true),mat);
  g.name='塩溜の浅掘り・整備箱';hiddenCase.name='半分埋まった整備箱';openedCase.name='掘り出した整備箱';
  g.position.set(SALT_CACHE.x,heightAt(SALT_CACHE.x,SALT_CACHE.z)+.037,SALT_CACHE.z);
  g.rotation.y=-.32;g.add(hiddenCase,openedCase);scene.add(g);
  return {
    update(s){
      g.visible=Math.hypot(s.x-SALT_CACHE.x,s.z-SALT_CACHE.z)<74;
      hiddenCase.visible=!s.saltCacheCollected;openedCase.visible=!!s.saltCacheCollected;
    },
    dispose(){scene.remove(g);hiddenCase.geometry.dispose();openedCase.geometry.dispose();mat.dispose();},
  };
}
