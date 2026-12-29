import * as T from '../03_field/vendor/three.module.min.js';

// Orthographic 16m square bake of Ginkgo.mid.glb. The lowest cutout pixel is 11px above the lower edge.
export function makeTreeProxy(texture,capacity=108){
  const size=16, bottomPad=11/512;
  const geometry=new T.PlaneGeometry(size,size);
  geometry.translate(0,size*(.5-bottomPad),0);
  // The lighting and texture colors are already baked. Do not light the card a second time.
  const material=new T.MeshBasicMaterial({map:texture,alphaTest:.45,side:T.DoubleSide,fog:true,depthWrite:true});
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name='Ginkgo mid foliage, orthographic cutout';
  mesh.count=0;mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const matrix=new T.Matrix4(),pos=new T.Vector3(),rot=new T.Quaternion(),scale=new T.Vector3(),color=new T.Color();
  return {
    mesh,
    setAt(index,x,z,s,shade){
      pos.set(x,0,z);scale.set(s,s,1);
      mesh.setMatrixAt(index,matrix.compose(pos,rot,scale));
      color.setRGB(shade,shade,shade);
      mesh.setColorAt(index,color);
    },
    commit(count){
      mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    },
    dispose(){mesh.removeFromParent();mesh.dispose();geometry.dispose();material.dispose();},
  };
}
