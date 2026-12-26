import * as T from './vendor/three.module.min.js';

// One camera-facing quad per nearby find: no lights, textures or particle objects.
// Depth-test against the real world so this is not a through-wall waypoint.
export function createRareAura(scene,{id,x,y,z,size=3.8}){
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const material=new T.ShaderMaterial({
    uniforms:{strength:{value:.82},burst:{value:0}},
    vertexShader:`
      varying vec2 vUv;
      void main(){
        vUv=uv;
        gl_Position=projectionMatrix*(modelViewMatrix*vec4(0.,0.,0.,1.)+vec4(position.xy,0.,0.));
      }`,
    fragmentShader:`
      varying vec2 vUv;
      uniform float strength;
      uniform float burst;
      void main(){
        vec2 p=(vUv-.5)*2.;
        float r=length(p*vec2(1.,1.46));
        float edge=1.-smoothstep(.76,.98,r);
        float cloud=exp(-4.5*r*r)*edge;
        float rim=exp(-pow((r-.57)*9.,2.))*edge;
        float front=exp(-pow((r-mix(.43,.94,1.-burst))*15.,2.))*edge*burst;
        vec2 star=p-vec2(.43,.22);
        float cross=exp(-abs(star.x)*35.-abs(star.y)*8.)
                   +exp(-abs(star.x)*9.-abs(star.y)*38.);
        float a=clamp((cloud*.21+rim*.22+front*.40+cross*.42)*strength,0.,.8);
        vec3 ink=mix(vec3(.19,.55,.93),vec3(.72,.90,1.),clamp(rim+cross,0.,1.));
        gl_FragColor=vec4(ink,a);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,toneMapped:false,
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(size,size),material);
  mesh.name='rare-aura:'+id;
  mesh.position.set(x,y,z);
  mesh.visible=false;
  scene.add(mesh);
  let revealedAt=null;
  return function updateRareAura(state,camera,collected){
    const dx=camera.position.x-x,dz=camera.position.z-z;
    mesh.visible=!collected&&!state.thermal&&dx*dx+dz*dz<30*30;
    if(!mesh.visible)return;
    if(revealedAt===null)revealedAt=state.time;
    const age=Math.max(0,state.time-revealedAt);
    material.uniforms.strength.value=reduced?.matches ? .97 : .91+.09*Math.sin(age*2.8);
    material.uniforms.burst.value=reduced?.matches ? 0 : Math.max(0,1-age/.85);
  };
}
