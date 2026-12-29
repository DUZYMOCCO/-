import * as T from '../vendor/r188/three.module.min.js';

// One small mirror for all flooded fields. Only the sky and a few landscape batches are drawn.
// The main city, avatar, drive effects and all shadow passes stay out of this render.
export function paddyMirror(scene, root, sources, plane) {
  const target = new T.WebGLRenderTarget(512, 288, { depthBuffer: true });
  const mirror = new T.PerspectiveCamera(), reflected = new T.Scene();
  const normal = new T.Vector3(-plane.grade,1,-plane.cross).normalize().applyQuaternion(root.quaternion);
  const origin = root.position.clone();
  origin.y = plane.base;
  const view = new T.Matrix4(), temp = new T.Vector3(), look = new T.Vector3();
  const fog = scene.fog;
  reflected.fog = fog;
  const copies = [];
  // Reuse the live dome material (time, sun, moon and clouds). No allocation of a second sky.
  let dome;
  scene.traverse(obj => {
    if (obj.isMesh && obj.material?.uniforms?.uZenith && obj.material.uniforms.uSunDir) dome = obj;
  });
  for (const source of dome ? [dome, ...sources] : sources) {
    const copy = new T.Mesh(source.geometry, source.material);
    copy.frustumCulled = source.frustumCulled;
    copy.matrixAutoUpdate = false;
    reflected.add(copy);
    copies.push([source, copy]);
  }

  const material = new T.ShaderMaterial({
    side:T.DoubleSide, toneMapped:false,
    uniforms:{
      image:{value:target.texture}, reflectedVP:{value:view}, time:{value:0},
      surface:{value:new T.Color()}, sunlight:{value:new T.Color()}, power:{value:1},
    },
    vertexShader:`
      uniform mat4 reflectedVP;
      varying vec4 projection;
      varying vec3 eye;
      varying vec2 field;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        projection=reflectedVP*p;
        field=position.xz;
        eye=cameraPosition-p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }
    `,
    fragmentShader:`
      uniform sampler2D image;
      uniform vec3 surface,sunlight;
      uniform float time,power;
      varying vec4 projection;
      varying vec3 eye;
      varying vec2 field;
      void main(){
        vec2 uv=projection.xy/projection.w*.5+.5;
        float x=field.x, y=field.y;
        float breeze=sin(y*12.3+x*1.4+time*2.3)+.6*sin(x*5.1-y*22.+time*3.4);
        float wave=sin(25.*x+2.*y+time*4.2+1.1*breeze);
        float clarity=1.-smoothstep(16.,95.,length(eye));
        uv+=vec2(wave*.0015,(breeze+wave*.25)*.0037)*(.32+.68*clarity);
        vec3 sky=texture2D(image,clamp(uv,.003,.997)).rgb;
        float grazing=1.-clamp(abs(normalize(eye).y),0.,1.);
        vec3 color=mix(surface,sky*vec3(.76,.94,1.04),.46+.43*grazing);
        color+=power*vec3(.012,.042,.049);
        float flash=smoothstep(2.18,2.54,breeze+wave)*smoothstep(.15,.85,sin(x*1.57+y*.58-time*.69));
        color+=sunlight*(.88*flash+.012*breeze)*clarity;
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const frustum = new T.Frustum();
  const vp = new T.Matrix4();
  const lights = {
    morning:['#539f9c','#ffe8aa',.92], noon:['#0c8294','#fff8df',1],
    evening:['#68395e','#ffab58',.34], night:['#08233c','#637ba9',.08],
  };
  return {
    material,
    draw(renderer,camera,water,tod,time) {
      camera.updateMatrixWorld();
      root.updateMatrixWorld(true);
      frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      if (!frustum.intersectsObject(water)) return;
      const [base,sun,power]=lights[tod] || lights.noon;
      material.uniforms.time.value=time;
      material.uniforms.surface.value.set(base);
      material.uniforms.sunlight.value.set(sun);
      material.uniforms.power.value=power;
      const shortEdge = 320;
      const aspect = Math.max(.46, Math.min(2.15, camera.aspect));
      const w = Math.round(shortEdge * Math.max(1,aspect)), h = Math.round(shortEdge / Math.min(1,aspect));
      if (target.width!==w || target.height!==h) target.setSize(w,h);
      mirror.position.copy(camera.position);
      const dist=temp.subVectors(camera.position,origin).dot(normal);
      mirror.position.addScaledVector(normal,-2*dist);
      mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal);
      camera.getWorldDirection(look).reflect(normal).add(mirror.position);
      mirror.lookAt(look);
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      mirror.updateMatrixWorld();
      view.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      for(const [src,dst] of copies){
        if(src===dome)src.updateWorldMatrix(true,false);
        dst.visible=src.visible;
        dst.matrix.copy(src.matrixWorld);
        dst.matrixWorldNeedsUpdate=true;
      }
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(reflected,mirror);
      } finally { renderer.setRenderTarget(previous); }
    },
    dispose(){ reflected.clear(); target.dispose(); }
  };
}
