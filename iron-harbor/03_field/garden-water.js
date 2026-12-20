import * as T from './vendor/three.module.min.js';
import {GARDEN_BEDS} from './garden-crops.js';

const LEVEL=.04;
const OUTLETS=[[7,1.4,2.4],...GARDEN_BEDS.map(({spout:[x,y,z]})=>[x,y,z+.026])];
const waveGLSL=`
  // Three periods drifting against each other. No animation texture, noise loop, or scene capture.
  vec2 wash(vec2 p,float t){
    float a=sin(p.y*2.30+p.x*.86+t*1.24);
    float b=sin(p.x*3.66-p.y*1.30+t*.91);
    float c=sin(p.y*4.95-p.x*1.57-t*1.56);
    return vec2(a*.36+b*.51-c*.18,a*.61-b*.23+c*.41);
  }
  float web(vec2 p,float t){
    vec2 q=p+wash(p,t)*.72;
    float a=sin(dot(q,vec2(2.84,2.24))+t*.46);
    float b=sin(dot(q,vec2(-2.12,3.58))-t*.53);
    float c=sin(dot(q,vec2(5.20,-.83))+t*.61);
    float v=a*.44+b*.37+c*.19;
    return (1.-smoothstep(.022,.092,abs(v)))*(.46+.54*smoothstep(-.35,.52,b));
  }
`;
function coordHash(x,z){
  let h=Math.imul(x+53,0x4512c85)^Math.imul(z-21,0x558c917);
  h=Math.imul(h^(h>>>13),0x93984e9);
  return (h>>>0)/4294967296;
}

/** Single-pass water display. Roof caustics shade physical stone; they're not another geometry layer. */
export function makeGardenWater(scene){
  const timer={value:0};
  const surface=new T.ShaderMaterial({
    uniforms:{uWaterClock:timer},
    vertexShader:`
      varying vec3 vPool;
      void main(){
        vPool=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      uniform float uWaterClock;
      varying vec3 vPool;
      ${waveGLSL}
      float hashCell(vec2 p){return fract(sin(dot(p,vec2(124.7,318.1)))*437.7);}
      float ring(vec2 p,vec2 o,float delay,float amp){
        float life=fract(uWaterClock*1.43+delay);
        float d=distance(o,p);
        float a=1.-smoothstep(.026,.066,abs(d-life*.72));
        float b=(1.-smoothstep(.019,.048,abs(d-life*.48)))*.32;
        return (a+b)*(1.-life)*(1.-life)*amp;
      }
      float reflectedLamp(vec2 p,vec2 lamp,float height,vec2 wave){
        // Virtual lamp reflected below the plane: its contact point on the surface
        // follows the camera, unlike a decal stuck under the hanging fixture.
        float cameraH=max(cameraPosition.y-vPool.y,.2);
        vec2 center=mix(cameraPosition.xz,lamp,cameraH/(cameraH+height-vPool.y));
        vec2 sight=normalize(lamp-cameraPosition.xz+vec2(.001));
        vec2 q=p-center;
        vec2 axis=vec2(dot(q,vec2(sight.y,-sight.x)),dot(q,sight));
        axis.x+=wave.x*(.11+.055*abs(axis.y));
        float streakShape=exp(-6.6*axis.x*axis.x-1.15*axis.y*axis.y);
        float slices=.50+.50*sin(axis.y*32.+wave.y*4.2-uWaterClock*2.7);
        float leaps=.50+.50*sin(axis.y*13.5+axis.x*3.1+wave.x*3.+uWaterClock*.85);
        return streakShape*(.23+.77*pow(slices,2.)*leaps);
      }
      float band(float phase,float w){
        float d=abs(sin(phase));
        return 1.-smoothstep(w,w+.15,d);
      }
      void main(){
        vec2 p=vPool.xz;
        float t=uWaterClock;
        vec3 V=normalize(cameraPosition-vPool);
        vec2 wiggle=wash(p*1.43,t);
        vec2 fine=wash(p*3.24+vec2(4.3,1.2),-t*.5);
        float grazing=pow(1.-clamp(V.y,0.,1.),3.);
        // Drift pattern on the apparent submerged bed, compressed at lower view angles.
        float channelDepth=.37+.19*smoothstep(4.0,7.3,p.x);
        vec2 under=p-V.xz*channelDepth/max(.29,V.y+.23)+wiggle*.112+fine*.035;
        vec2 grid=under*vec2(1.39,1.23);
        grid.x+=floor(grid.y)*.5;
        vec2 cell=floor(grid), seam=min(fract(grid),1.-fract(grid));
        float joint=smoothstep(.008,.063,min(seam.x,seam.y));
        float var=hashCell(cell);
        vec3 pebble=mix(vec3(.023,.053,.060),vec3(.058,.102,.089),var);
        pebble*=.66+joint*.38;
        float clarity=1.-grazing;
        float ahead=smoothstep(-22.,-13.,p.y);
        float reef=web(under*2.1+vec2(.2,-.1),t*.82)*.046;
        vec3 color=mix(vec3(.014,.075,.084),pebble+reef*vec3(.48,.91,.70),clarity*.82);
        float fineFade=1.-smoothstep(.20,.60,length(fwidth(p))*3.24);
        float comb=band(dot(p,vec2(6.1,21.2))+wiggle.y*2.8+t*2.47,.19);
        float crossBand=band(dot(p,vec2(-9.8,12.1))+fine.x*.95-t*.85,.14);
        float broken=smoothstep(-.31,.48,wiggle.x+fine.y*.56)*smoothstep(-.49,.20,wiggle.y);
        color+=vec3(.032,.095,.13)*(comb*.63+crossBand*.30)*broken*(.21+.79*grazing)*fineFade;
        color*=.79+.21*ahead;
        // Match the lamp positions of the two hanging rows in garden-vault.
        // Give neighbours a continuous hand-off as the camera moves.
        float cameraH=max(cameraPosition.y-vPool.y,.2);
        float virtualZ=mix(cameraPosition.z,p.y,(cameraH+2.64-vPool.y)/cameraH);
        float slot=clamp((2.1-virtualZ)/3.13,0.,7.);
        float i0=floor(slot), i1=min(i0+1.,7.);
        float z0=2.1-i0*3.13, z1=2.1-i1*3.13;
        float h0=2.64+mod(i0,3.)*.05, h1=2.64+mod(i1,3.)*.05;
        float hand=fract(slot);
        float g0=1.-smoothstep(.64,1.,hand);
        float g1=smoothstep(0.,.36,hand);
        float core=g0*(reflectedLamp(p,vec2(1.03,z0),h0,wiggle)
                       +reflectedLamp(p,vec2(5.45,z0),h0,wiggle))
                  +g1*(reflectedLamp(p,vec2(1.03,z1),h1,wiggle)
                       +reflectedLamp(p,vec2(5.45,z1),h1,wiggle));
        color+=vec3(.99,.56,.213)*core*.67;
        color+=vec3(.53,.34,.15)*smoothstep(.37,.87,core)*.55;
        float greens=1.-smoothstep(.0,.74,abs(abs(p.x-3.30)-1.93));
        color+=vec3(.053,.155,.035)*greens*(.15+.33*max(wiggle.y,0.));
        float edge=min(min(p.x+.70,7.40-p.x),min(4.-p.y,p.y+23.));
        color=mix(vec3(.012,.033,.032),color,smoothstep(.0,.235,edge));
        float drops=0.;
        ${OUTLETS.map(([x,,z],i)=>{
          const phase=coordHash(i,5).toFixed(3);
          return `if(abs(p.y-(${z.toFixed(3)}))<.74&&abs(p.x-(${x.toFixed(3)}))<.74)
            drops+=ring(p,vec2(${x.toFixed(3)},${z.toFixed(3)}),${phase},${i===0?'1.':'0.56'});`;
        }).join('\n')}
        color+=vec3(.41,.74,.79)*drops;
        color*=mix(.50,1.,smoothstep(-23.,-17.,p.y));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const water=new T.Mesh(new T.PlaneGeometry(8.1,27),surface);
  water.rotation.x=-Math.PI*.5;
  water.position.set(3.35,LEVEL,-9.5);
  water.name='庭園・水路の流れ';
  scene.add(water);

  // All falling streams batched in one strip geometry. Slight sinuous displacement by age.
  const flowPos=[],flowUV=[],flowIndex=[];
  function stream(x,z,y,width,skew){
    const start=flowPos.length/3;
    for(let step=0;step<=12;step++){
      const age=step/12;
      const bend=.12*Math.sqrt(age)+skew*age;
      for(const side of [-1,1]){
        flowPos.push(x+side*width*(1.-age*.41), T.MathUtils.lerp(y,LEVEL+.008,age), z+bend);
        flowUV.push(side*.5+.5,age);
      }
      if(step){const i=start+step*2;flowIndex.push(i-2,i-1,i,i,i-1,i+1);}
    }
  }
  for(const [i,[x,y,z]] of OUTLETS.entries())stream(x,z,y,i===0?.072:.047,i===0?-.12:-.088);
  const fluidGeo=new T.BufferGeometry();
  fluidGeo.setAttribute('position',new T.Float32BufferAttribute(flowPos,3));
  fluidGeo.setAttribute('uv',new T.Float32BufferAttribute(flowUV,2));
  fluidGeo.setIndex(flowIndex);
  const flow=new T.Mesh(fluidGeo,new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,uniforms:{uWaterClock:timer},
    vertexShader:`uniform float uWaterClock; varying vec2 vFall;
      void main(){vFall=uv;vec3 p=position; p.x+=.015*uv.y*sin(uv.y*16.+uWaterClock*3.);
        p.z+=.019*uv.y*sin(uv.y*11.-uWaterClock*4.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:`uniform float uWaterClock; varying vec2 vFall;
      void main(){
        float r=.5+.5*sin(vFall.y*39.-uWaterClock*18.+sin(vFall.x*28.)*.68);
        float jet=smoothstep(.0,.24,min(vFall.x,1.-vFall.x))*(.24+.67*r*r);
        float strand=.36+.64*sin(vFall.x*16.+sin(vFall.y*13.))*.5+.32;
        gl_FragColor=vec4(mix(vec3(.12,.37,.43),vec3(.60,.89,.87),r),jet*strand*(.78+.20*(1.-vFall.y)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  flow.name='庭園・配管から落ちる水';
  scene.add(flow);

  const foamDots=new T.BufferGeometry();
  const dots=[],params=[];
  for(const [i,[x,,z]] of OUTLETS.entries()){
    for(let n=0;n<(i===0?26:12);n++){
      dots.push(x,LEVEL+.016,z);
      params.push(coordHash(i,n),coordHash(i+6,n),coordHash(i,n+17));
    }
  }
  foamDots.setAttribute('position',new T.Float32BufferAttribute(dots,3));
  foamDots.setAttribute('foamSeed',new T.Float32BufferAttribute(params,3));
  const foam=new T.Points(foamDots,new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{uWaterClock:timer},
    vertexShader:`uniform float uWaterClock; attribute vec3 foamSeed; varying float vFoam;
      void main(){
        float f=fract(uWaterClock*(1.1+foamSeed.z*.88)+foamSeed.x);
        float a=foamSeed.y*6.283;
        vec3 p=position+vec3(cos(a)*f*.24,4.*f*(1.-f)*foamSeed.z*.13,sin(a)*f*.24);
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;gl_PointSize=clamp(10./max(.45,-v.z),1.,7.);
        vFoam=(1.-f)*(.37+foamSeed.x*.57);
      }`,
    fragmentShader:`varying float vFoam;void main(){
      float a=1.-smoothstep(.13,.47,length(gl_PointCoord-.5));
      gl_FragColor=vec4(.48,.74,.76,vFoam*a);
      #include <colorspace_fragment>
    }`,
  }));
  foam.name='庭園・水の跳ね返り';
  scene.add(foam);

  return {
    update(seconds){timer.value=seconds%8000;},
    shadeMasonry(shader,worldPosition='vaultPos'){
      shader.uniforms.uWaterClock=timer;
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>',`#include <common>
          uniform float uWaterClock;
          ${waveGLSL}
        `)
        .replace('#include <opaque_fragment>',`
          vec3 gardenStone=${worldPosition};
          float roofRange=smoothstep(4.15,5.56,gardenStone.y)
            *smoothstep(-2.7,.75,gardenStone.x)
            *(1.-smoothstep(1.6,4.1,gardenStone.z))
            *smoothstep(-22.9,-19.7,gardenStone.z);
          // Keep the cool bounce low on the wet east bank and outside the aisle.
          float bank=smoothstep(6.9,7.75,gardenStone.x)
            *smoothstep(.04,.18,gardenStone.y)*(1.-smoothstep(.37,1.78,gardenStone.y))
            *smoothstep(-22.8,-20.9,gardenStone.z)*(1.-smoothstep(3.2,4.1,gardenStone.z));
          if(bank>.005){
            vec2 r=vec2(gardenStone.z*1.38,gardenStone.y*2.12+gardenStone.x*.25);
            float vein=web(r,uWaterClock*.83);
            float surge=.56+.44*sin(r.x*.78+uWaterClock*.62+sin(r.y*1.65));
            outgoingLight+=bank*(vec3(.014,.038,.046)*surge
              +vec3(.019,.100,.126)*vein*(.32+.68*surge));
          }
          if(roofRange>.005){
            vec2 r=vec2(gardenStone.x*.93+gardenStone.y*.44,gardenStone.z*1.04);
            float rippleTime=uWaterClock*.68;
            float sharp=web(r*1.2,rippleTime)*.76+web(r*1.92+vec2(7.1,-4.3),rippleTime*.89)*.36;
            float broad=.5+.5*sin(r.y*.64+1.35*sin(r.x*.57+uWaterClock*.43)+uWaterClock*.49);
            float shine=smoothstep(.24,.92,broad);
            float gold=(.5+.5*sin(r.y*1.11-.9+r.x*.41))*shine;
            vec3 glimmer=mix(vec3(.040,.155,.270),vec3(.21,.155,.066),gold*.56);
            outgoingLight+=roofRange*(glimmer*sharp*(.28+.78*shine)+vec3(.009,.024,.038)*broad);
          }
          #include <opaque_fragment>
        `);
    },
  };
}
