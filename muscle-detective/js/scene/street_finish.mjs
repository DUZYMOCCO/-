
import { STREET_REFLECT_GLSL } from './street_reflection.mjs?v=32';
/* Clear reflectance over body color, with separate bands for windows, paint
   and chrome. This is one coating lobe in the existing material, not a second mesh. */
export const CITY_STREET_DETAIL = Object.freeze({
  label:'street-detail',paint:.385,dust:.19,grain:.065,glass:.48,north:1.65,south:1.95,rocker:.16,lens:.34,
  facade:{columns:3,height:1.72,width:.95,jamb:.12,tint:.3,trim:'cream'}
});
export function applyVehicleFinish(scene,pack,uniforms,cfg=CITY_STREET_DETAIL,streetEnv=null) {
  if(!cfg)return;
  const seen=new Set();
  scene.traverse(obj=>{
    const g=obj.geometry,m=obj.material;
    if(!m||seen.has(m))return;
    const paint=g===pack.paintGeo, glass=g===pack.glassGeo, combined=g===pack.detailGeo;
    const lens=g===pack.lightsGeo&&cfg.lens;
    if(!(paint||glass||combined||lens))return;
    seen.add(m);
    const previous=m.onBeforeCompile, key=m.customProgramCacheKey();
    if(lens){
      m.onBeforeCompile=(prog,renderer)=>{
        previous.call(m,prog,renderer);
        prog.vertexShader=prog.vertexShader
          .replace('#include <common>','#include <common>\nvarying vec3 mLensP;')
          .replace('#include <begin_vertex>','#include <begin_vertex>\nmLensP=position;');
        prog.fragmentShader=prog.fragmentShader
          .replace('#include <common>','#include <common>\nvarying vec3 mLensP;')
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n'+
            `
            float lx=abs(mLensP.z), front=step(0.0,mLensP.x);
            vec2 l=vec2((lx-mix(.633,.697,front))/mix(.171,.160,front),
                        (mLensP.y-mix(.848,.580,front))/mix(.087,.072,front));
            float dEdge=length(vec2(l.x*.75,l.y*.93));
            float bevel=smoothstep(.54,.82,dEdge)*(1.0-smoothstep(.90,1.07,dEdge));
            float lensTop=.639+.070*(lx-.72)-.42*max(0.0,.695-lx)-.35*max(0.0,lx-.795);
            float lensBottom=.511+.75*max(0.0,lx-.825);
            float frontMargin=min(min(mLensP.y-lensBottom,lensTop-mLensP.y),min(lx-.542,.869-lx));
            float trim=front*(1.0-smoothstep(.003,.017+fwidth(frontMargin),frontMargin));
            float cavity=max(smoothstep(.73,1.02,dEdge),.93*trim);
            bevel=max(bevel,front*(1.0-smoothstep(.004,.014,abs(frontMargin-.022))));
            float dCell=(lx-.579)*24.0;
            float fine=1.0-smoothstep(.22,.68,fwidth(dCell));
            float prism=pow(1.0-abs(fract(dCell)-.5)*2.0,3.0)*fine;
            float ribbon=exp(-abs(l.y-.43-.22*l.x)*9.5)*(1.0-smoothstep(.69,.96,dEdge));
            float junction=(1.0-smoothstep(.021,.110,abs(l.x-.32)))*front;
            gl_FragColor.rgb*=.83-.55*cavity-.15*junction+prism*.10;
            gl_FragColor.rgb+=gl_FragColor.rgb*(.32*ribbon+.11*bevel);
            gl_FragColor.rgb*=mix(vec3(1.0),vec3(.99,.76,.42),front*smoothstep(.25,.66,l.x)*.62);
            `);
      };
      m.customProgramCacheKey=()=>key+'|lens-optics-v1';
      m.needsUpdate=true;
      return;
    }
    if(paint){m.roughness=cfg.paint;m.metalness=.16;}
    if(glass){m.roughness=.31;m.metalness=.11;}
    const V='varying vec3 mdCarLocal;\nvarying float mdMaterialClass;\nvarying vec3 mdCarForward;\n';
    const decl=combined?'attribute float aStreetFinish;\n':'';
    const which=combined?'aStreetFinish':glass?'1.0':'0.0';
    const D=V+'uniform sampler2D mdFacadeTexture;\nuniform float mdFacadeReady,mdCloudReady;\nuniform sampler2D mdVehicleCloud;\nuniform vec3 mdStreetWeather;\n'+STREET_REFLECT_GLSL+
      'float mdPaintSeed(vec3 p){ p=fract(p*.1031); p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z); }\n';
    m.onBeforeCompile=(s,renderer)=>{
      previous.call(m,s,renderer);
      s.uniforms.mdFacadeTexture=streetEnv?.atlas??{value:null};
      s.uniforms.mdFacadeReady=streetEnv?.ready??{value:0};
      s.uniforms.mdVehicleCloud=streetEnv?.cloud??{value:null};
      s.uniforms.mdCloudReady=streetEnv?.cloudReady??{value:0};
      s.uniforms.mdStreetWeather=streetEnv?.weather??{value:{x:0,y:0,z:0}};
      s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\n'+V+decl)
        .replace('#include <begin_vertex>','#include <begin_vertex>\nmdCarLocal=position;mdMaterialClass='+which+';\n'+`
        #ifdef USE_INSTANCING
          mdCarForward=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*vec3(1.0,0.0,0.0));
        #else
          mdCarForward=normalize(mat3(modelMatrix)*vec3(1.0,0.0,0.0));
        #endif
        `);
      s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\n'+(paint?'#define MD_PAINT_PANEL\n':'')+D);
      if(paint){
        s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n' + `
      float zSide=smoothstep(.64,.92,abs(mdCarLocal.z));
      float h=mdCarLocal.y;
      float grain=mdPaintSeed(floor(mdCarLocal*235.0))*2.0-1.0;
      float grainAA=1.0-smoothstep(.16,1.35,length(fwidth(mdCarLocal))*235.0);
      float grainBroad=sin(mdCarLocal.x*9.5+mdCarLocal.y*18.4)*(.55+.45*sin(mdCarLocal.x*5.8+mdCarLocal.z*13.3));
      float roadDirt=(1.0-smoothstep(.25,.70,h+.062*grainBroad))*zSide;
      float doorRange=smoothstep(.37,.50,h)*(1.0-smoothstep(.92,1.035,h))*zSide;
      float nearestSeam=min(abs(mdCarLocal.x+.73),min(abs(mdCarLocal.x-.66),abs(mdCarLocal.x+.03)));
      float seam=1.0-smoothstep(.006,.017,nearestSeam);
      float sill=(1.0-smoothstep(.010,.045,abs(h-.43)))*zSide*(1.0-smoothstep(.82,1.63,abs(mdCarLocal.x)));
      float handleRow=1.0-smoothstep(.009,.025,abs(h-.94));
      float handlePoint=1.0-smoothstep(.051,.10,min(abs(mdCarLocal.x+.58),abs(mdCarLocal.x-.26)));
      float handle=handleRow*handlePoint*zSide;
      diffuseColor.rgb*=1.+(grain*.016*grainAA+grainBroad*.013)*.82;
      diffuseColor.rgb*=1.-.34*seam*doorRange-.16*sill-.23*handle;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.092,.067,.054),roadDirt*.16);
      diffuseColor.rgb+=vec3(.037,.046,.052)*handle;
      float hoodZone=smoothstep(1.02,1.19,mdCarLocal.x)*(1.0-smoothstep(2.19,2.38,mdCarLocal.x))
        *smoothstep(.78,.91,h)*(1.0-smoothstep(1.095,1.15,h));
      float fold=abs(mdCarLocal.z)-(.67-.069*(mdCarLocal.x-1.32));
      float panelAA=max(.006,fwidth(fold));
      float crease=(1.0-smoothstep(.012,.031+panelAA,abs(fold+.020)))*hoodZone;
      diffuseColor.rgb*=1.0-.18*crease;
      float hoodFrontGap=abs(mdCarLocal.x-(2.23+.060*(1.0-abs(mdCarLocal.z))));
      diffuseColor.rgb*=1.0-.23*(1.0-smoothstep(.009,.017+fwidth(hoodFrontGap),hoodFrontGap))*hoodZone;
      roughnessFactor=clamp(roughnessFactor+roadDirt*.19+grain*.009*grainAA-mdStreetWeather.z*.020,.19,.56);
`);
      }else if(combined||glass){
        s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n'+
          'float windowRole=step(.5,mdMaterialClass)*(1.0-step(1.5,mdMaterialClass));\n'+
          'float chromeRole=step(1.5,mdMaterialClass);\n'+
          'roughnessFactor=mix(roughnessFactor,.32,windowRole);roughnessFactor=mix(roughnessFactor,.36,chromeRole);\n'+
          'diffuseColor.rgb*=1.0-windowRole*.17;');
      }
      // The base sun's specular and the separate glaze should not add the same
      // highlight twice: that washes a dark car to white at ordinary distance.
      s.fragmentShader=s.fragmentShader.replace(
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        paint?'vec3 outgoingLight = totalDiffuse + totalSpecular*.55 + totalEmissiveRadiance;':
          'vec3 outgoingLight = totalDiffuse + totalSpecular*mix(1.0,.57,step(.5,mdMaterialClass)*(1.0-step(1.5,mdMaterialClass))) + totalEmissiveRadiance;');
      s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>','#include <opaque_fragment>\n'+`
      {
        vec3 Ncar=normalize(vV2WNrm);
        vec3 Vcar=normalize(cameraPosition-vV2WPos);
        float win=step(.5,mdMaterialClass)*(1.0-step(1.5,mdMaterialClass));
        float chrome=step(1.5,mdMaterialClass);
        vec3 longAxis=normalize(mdCarForward);
        vec3 sideAxis=normalize(cross(longAxis,vec3(0.0,1.0,0.0)));
        // The real windshield is one curved pane; a single smooth direction
        // field avoids the low-poly triangles reflecting separate sky patches.
        float bodyX=mdCarLocal.x,bodyZ=mdCarLocal.z;
        float centerGlass=1.0-smoothstep(.57,.81,abs(bodyZ));
        float frontGlass=smoothstep(.16,.53,bodyX);
        float rearGlass=1.0-smoothstep(-1.12,-.82,bodyX);
        vec3 intactGlass=normalize(vec3(0.0,.88,0.0)
          +longAxis*(.48*frontGlass-.43*rearGlass)+sideAxis*(.27*bodyZ));
        vec3 coatNormal=normalize(mix(Ncar,intactGlass,win*centerGlass*.92
          *clamp(frontGlass+rearGlass,0.0,1.0)));
        #ifdef MD_PAINT_PANEL
          // Opposite slopes of the pressed crease catch the same existing sun
          // differently; clearcoat amount and base body silhouette do not change.
          float hoodShoulder=fold*20.0;
          float ridgeAA=1.0-smoothstep(.22,1.4,fwidth(hoodShoulder));
          float ridgeSlope=hoodShoulder*exp(-hoodShoulder*hoodShoulder*1.6);
          coatNormal=normalize(coatNormal+sideAxis*sign(bodyZ)*ridgeSlope*hoodZone*.24*ridgeAA);
        #endif
        vec3 Rcar=reflect(-Vcar,coatNormal);
        float fr=pow(1.0-clamp(dot(coatNormal,Vcar),0.0,1.0),3.1);
        vec3 paleSky=mix(vec3(.60,.65,.715),vec3(.39,.56,.77),smoothstep(.02,.63,Rcar.y));
        paleSky=mix(paleSky,vec3(.76,.63,.52),mdStreetWeather.y*.52);
        paleSky=mix(paleSky,vec3(.55,.59,.65),mdStreetWeather.z*.62);
        paleSky=mix(paleSky,vec3(.12,.17,.245),mdStreetWeather.x*.82);
        if(mdCloudReady>.5&&Rcar.y>.035&&mdStreetWeather.x<.5){
          float azimuth=atan(Rcar.x,-Rcar.z)/6.2831853;
          float su=.065+.87*abs(2.0*fract(azimuth+.76)-1.0);
          float sv=1.0-clamp(.595-Rcar.y*1.23+.018*sin(18.0*azimuth+.45),0.0,1.0);
          vec4 pCloud=texture2D(mdVehicleCloud,vec2(su,sv));
          vec3 cloudy=mix(vec3(.61,.70,.81),vec3(.88,.886,.898),dot(pCloud.rgb,vec3(.25,.58,.17)));
          paleSky=mix(paleSky,cloudy,pCloud.a*(.19+.47*win)*(1.0-mdStreetWeather.z*.53));
        }
        float ground=smoothstep(-.18,.24,Rcar.y);
        vec3 envSky=mix(vec3(.21,.225,.245),paleSky,ground);
        vec4 envFacade=mdFacadeMirror(vV2WPos,Rcar,mdFacadeTexture,mdFacadeReady);
        vec3 reflected=mix(envSky,max(vec3(.16),envFacade.rgb*.82),envFacade.a*(.70+win*.24));
        vec3 linearRef=mdSRGBToLinear(reflected*mix(1.0,.80+fr*.19,win));
        float broad=pow(max(0.0,dot(Rcar,normalize(uV2SunDir))),14.0);
        float tight=pow(max(0.0,dot(Rcar,normalize(uV2SunDir))),70.0);
        float sunGone=(1.0-mdStreetWeather.x*.88)*(1.0-mdStreetWeather.z*.72);
        float c=${paint?'(0.10+fr*.29)':'(win*(.16+fr*.63)+chrome*(.30+fr*.39))'};
        gl_FragColor.rgb=mix(gl_FragColor.rgb,linearRef,c)
           +uV2SunCol*(broad*.042+tight*.052)*(1.0+win*.42)*sunGone*${paint?'1.0':'(.14+.86*win+.70*chrome)'};
      }
`);
    };
    m.customProgramCacheKey=()=>key+'|street-cohesion-formed-highlights-v1|'+(paint?'paint':glass?'glass':'detail');
    m.needsUpdate=true;
  });
}
