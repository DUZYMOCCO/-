import * as T from '../vendor/r188/three.module.min.js';

export function interiorWindowMode(search=''){
  return new URLSearchParams(search).get('windows')==='depth' ? 'depth' : 'flat';
}

export function cityInteriorEnabled(search=''){
  return new URLSearchParams(search).get('windows')!=='flat';
}

const vertexShader = `
attribute vec3 roomRight;
attribute vec3 roomUp;
attribute vec3 roomIn;
attribute vec4 roomSpec;
varying vec2 paneUV;
varying vec4 spec;
varying vec3 ray;
varying float rangeToPane;
void main(){
  vec4 viewPos = modelViewMatrix * vec4(position,1.);
  paneUV=uv;
  spec=roomSpec;
  vec3 direction=viewPos.xyz;
  ray=vec3(dot(direction,normalize(normalMatrix*roomRight)),
    dot(direction,normalize(normalMatrix*roomUp)),
    dot(direction,normalize(normalMatrix*roomIn)));
  rangeToPane=-viewPos.z;
  gl_Position=projectionMatrix*viewPos;
}`;

const fragmentShader = `
uniform float windowLight;
varying vec2 paneUV;
varying vec4 spec;
varying vec3 ray;
varying float rangeToPane;
float rect(vec2 p,vec2 a,vec2 b){
  vec2 aa=max(fwidth(p)*1.3,vec2(.003));
  vec2 m=smoothstep(a-aa,a+aa,p)*(1.-smoothstep(b-aa,b+aa,p));
  return m.x*m.y;
}
void main(){
  vec3 d=normalize(ray);
  vec2 halfRoom=spec.xy*.5+vec2(.13,.10);
  vec3 col=vec3(.051,.083,.089);
  if(d.z>0.035 && rangeToPane<105.){
    vec3 entry=vec3((paneUV-.5)*spec.xy,0.);
    vec2 edge=mix(-halfRoom,halfRoom,step(vec2(0.),d.xy));
    vec2 crossAt=abs((edge-entry.xy)/max(abs(d.xy),vec2(.0005)));
    float back=spec.z/d.z;
    float t=min(back,min(crossAt.x,crossAt.y));
    vec3 hit=entry+t*d;
    float z=clamp(hit.z/spec.z,0.,1.);
    if(back<=crossAt.x && back<=crossAt.y){
      vec2 p=hit.xy/(2.*halfRoom)+.5;
      vec3 plaster=mix(vec3(.31,.22,.145),vec3(.52,.44,.31),p.y);
      float offset=(spec.w-.5)*.13;
      float shelf=rect(p,vec2(.11+offset,.19),vec2(.48+offset,.72));
      plaster=mix(plaster,vec3(.11,.056,.028),shelf);
      float shelves=1.-smoothstep(.024,.047,abs(fract(p.y*6.6)-.13));
      plaster=mix(plaster,vec3(.41,.25,.115),shelf*shelves);
      float basket=rect(p,vec2(.59,.48),vec2(.87,.78));
      float frame=rect(p,vec2(.62,.51),vec2(.84,.75));
      plaster=mix(plaster,vec3(.17,.09,.032),basket);
      plaster=mix(plaster,mix(vec3(.33,.46,.36),vec3(.66,.57,.361),p.y),frame);
      col=plaster*(.83+.24*(1.-length((p-vec2(.58,.7))*vec2(.8,1.))));
    }else if(crossAt.y<=crossAt.x){
      if(d.y<0.){
        float planks=.90+.1*sin(hit.x*27.);
        col=vec3(.25,.158,.073)*planks*(.77+.23*z);
      }else{
        vec2 p=vec2(hit.x/(2.*halfRoom.x)+.5,z);
        float lamp=rect(p,vec2(.43,.49),vec2(.57,.69));
        col=mix(vec3(.31,.265,.199),vec3(1.,.75,.34),lamp*windowLight);
      }
    }else{
      float panels=.91+.09*cos(z*30.);
      col=vec3(.34,.268,.19)*panels*(.71+.29*z);
    }
    float shade=mix(.54,.98,windowLight);
    col*=shade;
    col=mix(col,vec3(.69,.55,.34)*col,windowLight*.30);
    float glass=.12+.27*pow(1.-d.z,2.);
    col=mix(col,vec3(.075,.142,.187)*(0.8+0.4*paneUV.y),glass);
    col=mix(col,vec3(.07,.102,.11),smoothstep(75.,105.,rangeToPane));
  }
  float bar=rect(paneUV,vec2(.485,0.),vec2(.515,1.));
  float rail=rect(paneUV,vec2(0.,.19),vec2(1.,.218));
  float trim=1.-rect(paneUV,vec2(.022,.023),vec2(.978,.977));
  col=mix(col,vec3(.062,.036,.024),max(max(bar,rail),trim));
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

// One opaque batch. Planes remain on the facade; the virtual room never casts shadows or collides.
export function createInteriorWindowBatch(parent){
  const pos=[],uv=[],right=[],up=[],inside=[],params=[],index=[];
  function add(point,x,y,z,width,height,depth,seed=0){
    const a=new T.Vector3(...point(x-width/2,y,z));
    const b=new T.Vector3(...point(x+width/2,y,z));
    const c=new T.Vector3(...point(x+width/2,y+height,z));
    const e=new T.Vector3(...point(x-width/2,y+height,z));
    const rv=b.clone().sub(a).normalize();
    const seedUp=e.clone().sub(a).normalize();
    const inward=new T.Vector3(...point(x,y,z+.1)).sub(new T.Vector3(...point(x,y,z))).normalize();
    const iv=inward.clone().addScaledVector(rv,-inward.dot(rv)).normalize();
    const tv=seedUp.clone().addScaledVector(rv,-seedUp.dot(rv)).addScaledVector(iv,-seedUp.dot(iv)).normalize();
    const at=pos.length/3;
    for(const [j,p] of [a,b,c,e].entries()){
      pos.push(...p);uv.push(j===1||j===2?1:0,j>=2?1:0);
      right.push(...rv);up.push(...tv);inside.push(...iv);params.push(width,height,depth,seed);
    }
    index.push(at,at+1,at+2,at,at+2,at+3);
  }
  function build(){
    if(!index.length)return null;
    const g=new T.BufferGeometry();
    for(const [name,data,size] of [['position',pos,3],['uv',uv,2],['roomRight',right,3],
      ['roomUp',up,3],['roomIn',inside,3],['roomSpec',params,4]]){
      g.setAttribute(name,new T.Float32BufferAttribute(data,size));
    }
    g.setIndex(index);
    g.computeBoundingSphere();
    const material=new T.ShaderMaterial({vertexShader,fragmentShader,side:T.DoubleSide,
      toneMapped:false,depthWrite:true,transparent:false,uniforms:{windowLight:{value:.55}}});
    const mesh=new T.Mesh(g,material);
    mesh.name='facade-interior-windows';
    parent.add(mesh);
    return mesh;
  }
  return {add,build};
}
