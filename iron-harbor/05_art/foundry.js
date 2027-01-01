// 砂鉄 | Low-cost vertex-batched bevels, shell sweeps, oxidised paint.
// Three r170, y-up. All dimensions below are scene units. No external textures.
export const PI=Math.PI, TAU=2*PI;
export const clamp=(x,l=0,h=1)=>Math.min(h,Math.max(l,x));
export const mix=(a,b,k)=>a+(b-a)*k;
export function seed32(x=1){return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296;};}
export function noiseAtlas(T,seed=803455,dim=256){
  const pixels=new Uint8Array(dim*dim*4), random=seed32(seed);
  const layer=(step)=>{
    const n=dim/step, t=new Float32Array(n*n);
    for(let i=0;i<t.length;i++) t[i]=random();
    const smooth=x=>x*x*(3-2*x);
    return (x,y)=>{
      x/=step;y/=step;
      const a=x|0,b=y|0,c=(a+1)%n,d=(b+1)%n,h=smooth(x-a),k=smooth(y-b);
      return mix(mix(t[b*n+a],t[b*n+c],h),mix(t[d*n+a],t[d*n+c],h),k);
    };
  };
  const l=[1,2,4,8,16,32,64].map(layer);
  for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){
    const k=4*(y*dim+x), a=l[0](x,y),b=l[1](x,y),c=l[2](x,y),d=l[3](x,y),e=l[4](x,y),f=l[5](x,y),g=l[6](x,y);
    const coarse=.35*g+.24*f+.17*e+.105*d+.07*c+.04*b+.025*a;
    const fine=.19*a+.18*b+.22*c+.25*d+.16*e;
    pixels[k]=clamp((coarse-.5)*1.6+.5)*255;           // dunes / smoke
    pixels[k+1]=clamp((fine-.5)*1.6+.5)*255;           // corrosion
    pixels[k+2]=a*255;                                  // aggregate
    pixels[k+3]=clamp(.38*b+.31*c+.21*e+.1*a)*255;    // pitting
  }
  const texture=new T.DataTexture(pixels,dim,dim,T.RGBAFormat,T.UnsignedByteType);
  texture.name='砂鉄噪音・RGBA';texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}
// [sRGB, roughness, metallic, corrosion, luminous intensity]
export const P={
 iron:[0x554b42,.65,.45,.56],edge:[0x8f8170,.44,.53,.43],nickel:[0xc6ae8c,.39,.63,.34],
 dark:[0x302d30,.61,.32,.35],rubber:[0x302d2c,.9,.02,.05],tread:[0x4c4137,.87,.03,.16],
 void:[0x14161b,.8,.03,.03],steel:[0x637479,.46,.49,.6],mesh:[0x222224,.69,.31,.2],
 oxide:[0xa65332,.8,.2,.62],enamel:[0xc0a87a,.53,.31,.83],ochre:[0xd78d3e,.51,.32,.74],
 teal:[0x577e75,.54,.31,.81],red:[0xac3d24,.52,.28,.48],canvas:[0x71633f,.97,.01,.08],
 rope:[0xb0935b,.8,.05,.07],timber:[0x845638,.95,.04,.18],brass:[0xb3814e,.42,.55,.39],
 glass:[0x283640,.18,.5,.03],creature:[0x503a33,.68,.19,.36],shell:[0x756353,.41,.51,.79],
 fang:[0xe4ca95,.5,.27,.15],hull:[0x354955,.42,.44,.62],ivory:[0xe8dbba,.54,.27,.42],
 blue:[0x386491,.44,.38,.53],orb:[0x101e29,.19,.47,.0],glow:[0x56e6fc,.23,.1,0,2.8],
 amber:[0xff9d34,.29,.12,0,2.9],stop:[0xfb3f19,.35,.1,0,1.85],bulb:[0xffda9c,.32,.06,0,2.3]
};
export function surface(T,env,heat=0.5,uvScale=.59,sky=null){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1});
  if(sky)mat.defines.CART_COAT=1;
  mat.name='酸化鉄 / '+heat;
  mat.onBeforeCompile=s=>{
    if(sky)Object.assign(s.uniforms,{coatLow:sky.skyLow,coatTop:sky.skyTop,coatSun:sky.sunColor,coatDir:sky.sunVector,coatCart:sky.cartOnly});
    Object.assign(s.uniforms,env,{uHeat:{value:heat},uPatinaScale:{value:uvScale}});
    const coatV=sky?'varying float vBow;\n':'';
    s.vertexShader=coatV+'attribute vec4 finish; attribute float lip; varying vec4 vFinish; varying vec4 vSalt; varying vec3 vSlant;\n'+s.vertexShader
      .replace('#include <color_vertex>',`#include <color_vertex>
        vSalt=vec4(position,lip);
        vSlant=normal; vFinish=finish;
        #ifdef CART_COAT
          // Finite-distance sky approximation, relative to each rigid assembly.
          vBow=dot(mat3(modelMatrix)*position,vec3(.071,-.026,.003));
        #endif
        `);
    s.fragmentShader=`
    varying vec4 vFinish;
    varying vec4 vSalt;
    varying vec3 vSlant;
    uniform float uHeat,uPatinaScale,uDay,uThermal;
    uniform sampler2D uNoise;
    #ifdef CART_COAT
      varying float vBow;
      uniform float coatCart;
      uniform vec3 coatLow,coatTop,coatSun,coatDir;
    #endif
    `+s.fragmentShader
    .replace('#include <color_fragment>',`#include <color_fragment>
       vec3 q=vSalt.xyz*uPatinaScale;
       vec3 w=abs(vSlant); w*=w; w*=w; w/=max(dot(w,vec3(1.)),.0001);
       vec4 gr=texture2D(uNoise,q.zy)*w.x+texture2D(uNoise,q.xz)*w.y+texture2D(uNoise,q.xy)*w.z;
       float lip=vSalt.w;
       vec4 wash=texture2D(uNoise,vec2(q.x+q.z*.786,q.y*.38-q.z*.19)*.43+vec2(.391,.719));
       float p=(gr.g-.46)+.61*(gr.r-.56)+.26*(gr.b-.5)+.34*(wash.r-.51);
       float rust=smoothstep(.491,.578,p+vFinish.z*.363+lip*.118)*min(1.,vFinish.z*2.2);
       vec3 enamel=diffuseColor.rgb*(.66+.38*gr.r+.24*gr.a+.15*gr.b);
       vec3 under=mix(vec3(.072,.027,.014),vec3(.319,.116,.051),gr.r);
       enamel*=.818+.32*wash.r+.084*gr.b;
       float leach=smoothstep(.413,.684,p+vFinish.z*.383+lip*.09)*vFinish.z;
       enamel=mix(enamel,enamel*vec3(.51,.329,.243),leach);
       diffuseColor.rgb=mix(enamel,under,rust);
       float mud=0.;
       if(uHeat<.29 && uHeat>.21 && vFinish.w<.1){
          mud=(1.-smoothstep(.56,1.49,vSalt.y+.31*gr.r-.25*wash.a))*smoothstep(.47,.71,gr.g*.48+gr.r*.21+wash.r*.31);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.143,.083,.046)*(.57+.87*gr.g),mud*.62);
       }
       float chip=smoothstep(.60,.70,gr.g+lip*.28+.22*(gr.b-.5))*lip*min(1.,vFinish.z*1.94);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.44,.32),chip*.7);
       totalEmissiveRadiance+=enamel*max(0.,vFinish.w)*(.72-.341*uDay);`)
    .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
       roughnessFactor=clamp(vFinish.x+.27*rust+.14*(gr.a-.5)-.08*chip,.13,1.);
       metalnessFactor=clamp(vFinish.y-.32*rust+.14*chip,0.,.85);
       #ifdef CART_COAT
         float activePaint=coatCart*step(.5,-vFinish.w)*smoothstep(.055,.50,uDay)*(1.-uThermal);
         float intact=(1.-rust)*(1.-mud)*(1.-chip)*(1.-.74*leach);
         float clearFilm=activePaint*intact*intact;
         float grain=(gr.a-.5)*.14+(wash.r-.5)*.09;
         float rough=mix(.345+grain,.84,rust);
         rough=mix(rough,.97,mud);
         roughnessFactor=mix(roughnessFactor,mix(rough,roughnessFactor,chip),activePaint);
         metalnessFactor*=1.-activePaint*max(rust,mud);
       #endif`)
    .replace('#include <opaque_fragment>',`
       // Lower rim catches sand, upper rim catches the sky even where no HDRI is installed.
       vec3 V=normalize(vViewPosition);
       vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
       float f=pow(1.-abs(clamp(dot(normal,V),-1.,1.)),3.);
       vec3 sky=mix(vec3(.16,.085,.042),vec3(.42,.58,.77),smoothstep(-.18,.65,R.y));
       float shine=(1.-roughnessFactor);
       vec3 envLight=sky*(.16+.84*uDay)*shine*(.32+.93*f)*(.125+.83*metalnessFactor);
       #ifdef CART_COAT
         // Project the low sky and its sunlit rim in world space. The reflection
         // only moves with heading, view, normal and sun, never with a timer.
         float facing=dot(R,coatDir);
         // A broad break in the cloud layer, inclined toward the sun.
         float arc=dot(R,normalize(vec3(1.,-.39,.033)))+.10*facing+vBow;
         float aa=min(.065,.55*fwidth(arc));
         float spread=.022+.153*roughnessFactor;
         float d=abs(arc+.016*(wash.r-.5));
         float band=1.-smoothstep(.006,spread+aa,d);
         float halo=1.-smoothstep(.0,spread*2.6+aa,d);
         float hazeBand=1.-smoothstep(.0,spread*1.9+aa,abs(arc+.57));
         float upper=smoothstep(-.32,.34,R.y);
         vec3 tint=mix(coatLow,coatTop,smoothstep(.06,.68,R.y));
         vec3 rim=mix(mix(coatSun,coatLow,.54),mix(coatLow,coatTop,.38),upper);
         float grazing=1.-clamp(dot(normal,V),0.,1.);
         float fres=.045+.955*grazing*grazing*grazing*grazing*grazing;
         vec3 coat=tint*(.017+.081*fres)*upper
             +rim*(band*.31+halo*.108+hazeBand*.195)*(.56+.44*upper)*(.75+1.65*fres)*shine;
         envLight=envLight*(1.-activePaint)+coat*clearFilm;
       #endif
       outgoingLight+=envLight;
       if(vFinish.x<.23 && vFinish.y>.38){
         float gleam=smoothstep(-.53,.31,R.y+(wash.r-.5)*.14);
         float streak=fract(q.x*.97+q.y*1.39-q.z*.497);
         float stripe=smoothstep(.0,.034,streak)*(1.-smoothstep(.041,.126,streak));
         vec3 tint=mix(vec3(.036,.025,.022),vec3(.235,.34,.414),gleam);
         float edgeLight=smoothstep(.79,.91,gleam)*(1.-smoothstep(.92,1.,gleam));
         outgoingLight=outgoingLight*.43+tint*(.14+.86*uDay)*(.54+.46*f);
         outgoingLight+=vec3(.18,.279,.34)*(.13+.87*uDay)*(stripe*.39+.28*edgeLight);
         if(uHeat>.52 && uHeat<.65)outgoingLight*=.497;
       }
       if(vFinish.w>0.){
         float night=1.-uDay;
         vec3 glassGlow=diffuseColor.rgb*(.294+vFinish.w*(.298+.413*night));
         outgoingLight=mix(outgoingLight,glassGlow,.81);
       }
       outgoingLight+=vec3(.18,.12,.055)*lip*shine*gr.a*(.25+.75*uDay);
       float shape=saturate(dot(normal,normalize(vec3(.3,.56,.78)))*.4+.51);
       vec3 warm=mix(vec3(.095,.21,.19),vec3(1.62,.81,.21),uHeat);
       vec3 hot=warm*(.33+shape*.64+gr.a*.12)+vec3(.53,.58,.49)*clamp(vFinish.w,0.,1.);
       outgoingLight=mix(outgoingLight,hot,uThermal);
       #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey=()=> sky?'iron-cart-coat-1':'iron-shallows-r170-1';
  return mat;
}

export function forge(T){
  const palette=new Map();
  function tone(p){ if(!palette.has(p[0]))palette.set(p[0],new T.Color(p[0]));return palette.get(p[0]); }
  const vec=p=>new T.Vector3(...p),rot=r=>r?.isQuaternion?r:new T.Quaternion().setFromEuler(new T.Euler(...(r||[0,0,0])));
  const up=new T.Vector3(0,1,0),v=new T.Vector3(),n=new T.Vector3(),dir=new T.Vector3();
  const forms=new Map();
  // 24 independent bevel faces + planes. Shared template keys are local to this build.
  function bevel(w,h,d,amount){
    const a=Math.min(amount,w*.45,h*.45,d*.45);
    const geom=new T.BufferGeometry(),position=[],normal=[],edge=[],indices=[];
    const b=[w/2,h/2,d/2];
    const K=[1,-1];
    function polygon(points,lip){
      const first=position.length/3;
      const norm=vec(points[1]).sub(vec(points[0])).cross(vec(points[2]).sub(vec(points[0]))).normalize();
      const flip=norm.dot(vec(points[0]))<0;if(flip)norm.negate();
      for(const p of points){position.push(...p);normal.push(norm.x,norm.y,norm.z);edge.push(lip);}
      for(let i=2;i<points.length;i++)indices.push(first,first+(flip?i:i-1),first+(flip?i-1:i));
    }
    const at=(s,main)=>s.map((k,i)=>k*(b[i]-(main===i?0:a)));
    for(let u=0;u<3;u++)for(const k of K){
      const signs=[[1,1],[-1,1],[-1,-1],[1,-1]].map(([l,m])=>{const s=[];s[u]=k;s[(u+1)%3]=l;s[(u+2)%3]=m;return s;});
      polygon(signs.map(s=>at(s,u)),0);
      if(a>0)for(const l of K){
        const f=(u+1)%3,z=(u+2)%3,s=[];s[u]=k;s[f]=l;s[z]=1;
        const t=[...s];t[z]=-1;
        polygon([at(s,u),at(t,u),at(t,f),at(s,f)],1);
      }
    }
    if(a>0)for(const i of K)for(const j of K)for(const k of K)polygon([0,1,2].map(axis=>at([i,j,k],axis)),1);
    geom.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geom.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
    geom.setAttribute('lip',new T.Float32BufferAttribute(edge,1));
    geom.setIndex(indices);return geom;
  }
  function cached(key,f){if(!forms.has(key))forms.set(key,f());return forms.get(key);}
  // Rounded panels: face centres stay planar, face-to-corner normals roll smoothly.
  function rounded(size,radii,steps=2){
    const corners=[-1,1],pos=[],norm=[],lip=[],index=[];
    const d=size.map(v=>v*.5),r=d.map((v,i)=>Math.min(v*.99,radii[i]));
    const c=d.map((v,i)=>v-r[i]),n=steps*2+2;
    function coordinate(k,i){
      const j=k<=steps?k:n-1-k,sign=k<=steps?-1:1;
      return sign*(c[i]+r[i]*(1-j/steps));
    }
    for(let axis=0;axis<3;axis++)for(const sign of corners){
      const u=(axis+1)%3,v=(axis+2)%3;
      for(let i=0;i<n;i++)for(let j=0;j<n;j++){
        const raw=[];raw[axis]=sign*d[axis];raw[u]=coordinate(j,u);raw[v]=coordinate(i,v);
        const base=raw.map((val,k)=>clamp(val,-c[k],c[k]));
        const nn=raw.map((val,k)=>(val-base[k])/r[k]);
        const s=Math.hypot(...nn),nr=nn.map((val,k)=>val/r[k]),m=Math.hypot(...nr);
        const idx=pos.length/3;
        pos.push(...base.map((val,k)=>val+nn[k]/s*r[k]));
        norm.push(...nr.map(val=>val/m));lip.push(Math.min(1.,(s-1.)*1.57));
        if(i&&j){
          const a=idx-n-1,b=idx-n,c0=idx-1;
          if(sign>0)index.push(a,b,c0,b,idx,c0);else index.push(a,c0,b,b,c0,idx);
        }
      }
    }
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));geo.setAttribute('lip',new T.Float32BufferAttribute(lip,1));geo.setIndex(index);return geo;
  }
  const xaxis=[0,0,PI/2], zaxis=[PI/2,0,0];
  const scale1=[1,1,1];
  class Batch{
    constructor(){
      this.pos=[];this.nrm=[];this.col=[];this.fin=[];this.ed=[];this.idx=[];
    }
    geometry(g,p,at=[0,0,0],scale=scale1,r=null,shade=1){
      const {position,normal,lip}=g.attributes,c=tone(p),q=rot(r),offset=this.pos.length/3;
      for(let i=0;i<position.count;i++){
        v.fromBufferAttribute(position,i);v.x*=scale[0];v.y*=scale[1];v.z*=scale[2];v.applyQuaternion(q);
        n.fromBufferAttribute(normal,i);n.x/=scale[0];n.y/=scale[1];n.z/=scale[2];n.normalize().applyQuaternion(q);
        const ao=shade*(.9+.1*n.y);
        this.pos.push(v.x+at[0],v.y+at[1],v.z+at[2]);this.nrm.push(n.x,n.y,n.z);
        this.col.push(c.r*ao,c.g*ao,c.b*ao);this.fin.push(p[1],p[2],p[3],p[4]||0);
        this.ed.push(lip?lip.getX(i):0);
      }
      if(g.index){ for(const i of g.index.array)this.idx.push(offset+i); }
      else for(let i=0;i<position.count;i++)this.idx.push(i+offset);
      return this;
    }
    box(p,at,size,r=null,a=.03,shade=1){
      if(a===0)return this.geometry(cached('box',()=>new T.BoxGeometry()),p,at,size,r,shade);
      return this.geometry(cached('b'+size+'-'+a,()=>bevel(...size,a)),p,at,scale1,r,shade);
    }
    rounded(p,at,size,r=null,radii=[.05,.05,.05],steps=2,shade=1){
      return this.geometry(cached('round'+size+'-'+radii+'-'+steps,()=>rounded(size,radii,steps)),p,at,scale1,r,shade);
    }
    oval(p,at,radii,r=null,s=12,k=7,shade=1){
      return this.geometry(cached('sphere'+s+'-'+k,()=>new T.SphereGeometry(1,s,k)),p,at,radii,r,shade);
    }
    cyl(p,at,radius,length,r=null,seg=12,endRadius=radius,shade=1){
      const ratio=endRadius/radius;
      return this.geometry(cached('cyl'+seg+'-'+ratio,()=>new T.CylinderGeometry(ratio,1,1,seg)),p,at,[radius,length,radius],r,shade);
    }
    pipe(p,a,b,radius,endRadius=radius,seg=8,shade=1){
      const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
      dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]); const len=dir.length();
      if(len<=.0001)return this;
      const q=new T.Quaternion().setFromUnitVectors(up,dir.normalize());
      return this.cyl(p,mid,radius,len,q,seg,endRadius,shade);
    }
    spar(p,a,b,w,d,bevel=.01,roll=0){
      const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2];
      dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);const len=dir.length();
      if(len<=.0001)return this;
      const q=new T.Quaternion().setFromUnitVectors(up,dir.normalize());
      if(roll)q.multiply(new T.Quaternion().setFromAxisAngle(up,roll));
      return this.box(p,mid,[w,len,d],q,bevel);
    }
    ring(p,at,major,minor,r=null,k=18,j=5,shade=1){
      const ratio=minor/major;
      return this.geometry(cached('ring'+k+'-'+j+'-'+ratio,()=>new T.TorusGeometry(1,ratio,j,k)),p,at,[major,major,major],r,shade);
    }
    // Closed loft. Sequence [x,y,z, radiusX, radiusZ/radiusY, optional twist].
    // Direction is +y (axis=1), -z (axis=2) or +x (axis=0).
    shell(p,rows,seg=9,axis=1,sharp=0,shade=1){
      const points=[],idx=[],edge=[];
      const point=(a,b,c)=>{points.push(a,b,c);};
      for(let i=0;i<rows.length;i++){
        const [x,y,z,rx,rz=rx,twist=0]=rows[i];
        for(let j=0;j<seg;j++){
          const t=TAU*j/seg+twist,u=rx*Math.cos(t),f=rz*Math.sin(t);
          if(axis===1)point(x+u,y,z+f);else if(axis===2)point(x+u,y+f,z);else point(x,y+u,z-f);
          edge.push((i===0||i===rows.length-1)?sharp:0);
          if(i){
            const a=(i-1)*seg+j,b=(i-1)*seg+(j+1)%seg;
            idx.push(a,a+seg,b,b,a+seg,b+seg);
          }
        }
      }
      const last=(rows.length-1)*seg;
      for(let i=2;i<seg;i++){idx.push(0,i-1,i,last,last+i,last+i-1);}
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(idx);
      g.setAttribute('lip',new T.Float32BufferAttribute(edge,1));g.computeVertexNormals();this.geometry(g,p,[0,0,0],scale1,null,shade);g.dispose();return this;
    }
    // Circular cross section parallel transported along a curved horn or hose.
    arc(p,rows,seg=8,shade=1){
      const points=[],idx=[],edge=[];
      const anchors=rows.map(r=>new T.Vector3(...r.slice(0,3)));
      let a=null;
      for(let i=0;i<anchors.length;i++){
        const t=anchors[Math.min(i+1,anchors.length-1)].clone().sub(anchors[Math.max(i-1,0)]).normalize();
        if(!a)a=(Math.abs(t.y)>.8?new T.Vector3(1,0,0):up.clone()).cross(t).normalize();
        const b=t.clone().cross(a).normalize();a=b.clone().cross(t).normalize();
        for(let j=0;j<seg;j++){
          const q=TAU*j/seg,u=rows[i][3]*Math.cos(q),v=(rows[i][4]??rows[i][3])*Math.sin(q);
          const pt=anchors[i].clone().addScaledVector(a,u).addScaledVector(b,v);
          points.push(pt.x,pt.y,pt.z);edge.push(0);
          if(i){const y=(i-1)*seg+j,z=(i-1)*seg+(j+1)%seg;idx.push(y,z,y+seg,z,z+seg,y+seg);}
        }
      }
      const last=(rows.length-1)*seg;
      for(let i=2;i<seg;i++){idx.push(0,i,i-1,last,last+i-1,last+i);}
      const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(idx);
      g.setAttribute('lip',new T.Float32BufferAttribute(edge,1));g.computeVertexNormals();this.geometry(g,p,[0,0,0],scale1,null,shade);g.dispose();return this;
    }
    finish(material,name,parent,cast=true,receive=true){
      const g=new T.BufferGeometry();g.setIndex(this.idx);
      for(const [key,data,size] of [['position',this.pos,3],['normal',this.nrm,3],['color',this.col,3],['finish',this.fin,4],['lip',this.ed,1]]){
        g.setAttribute(key,new T.Float32BufferAttribute(data,size));
      }
      g.computeBoundingSphere();g.computeBoundingBox();g.name=name;
      const part=new T.Mesh(g,material);part.name=name;part.castShadow=cast;part.receiveShadow=receive;
      if(parent)parent.add(part);
      return part;
    }
  }
  function group(name,parent,at=[0,0,0]){
    const o=new T.Group();o.name=name;o.position.set(...at);if(parent)parent.add(o);return o;
  }
  // Only the field cart uses this subclass. Non-emissive paint reserves the negative
  // half of the emission channel as a tag, with no extra vertex attributes.
  class PaintBatch extends Batch {
    geometry(g,p,...args){
      const painted=p===P.enamel||p===P.teal||p===P.ochre||p===P.hull;
      return super.geometry(g,painted&&!p[4]?[p[0],p[1],p[2],p[3],-1]:p,...args);
    }
  }
  return {T,Batch,PaintBatch,group,xaxis,zaxis,clear:()=>{for(const g of forms.values())g.dispose();forms.clear();}};
}
