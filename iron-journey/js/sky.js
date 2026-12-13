import * as T from '../vendor/three.module.min.js'
export function atmosphere(scene){
 const bank=new T.TextureLoader().load(new URL("../lofty-bank.webp",import.meta.url).href)
 scene.userData.bank=bank
 const u={bank:{value:bank},sun:{value:new T.Vector3()},day:{value:1},tm:{value:0},dusk:{value:0},mist:{value:new T.Color()}}
 const noise=`
 uniform sampler2D bank;uniform vec3 sun,mist;
 uniform float day,tm,dusk;
 varying vec3 wp;
 float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 float n(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 `
 function plane(g,code){
 const m=new T.Mesh(g,new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,
 vertexShader:`varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
 fragmentShader:noise+'void main(){vec3 v=normalize(wp-cameraPosition);'+code+`
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
 }`}))
 scene.add(m);return m
 }
 const sky=plane(new T.SphereGeometry(360,32,20),`
 float h=max(v.y,0.),s=max(0.,dot(v,sun));
 vec3 zen=mix(vec3(.004,.01,.046),vec3(.026,.29,.66),day);
 vec3 c=mix(mist,zen,1.-exp(-h*4.3));
 vec2 p=v.xz/(h+.07)*1.45+tm*.008;
 float f=.54*n(p)+.27*n(p*2.3)+.14*n(p*5.)+.07*n(p*12.);
 vec3 cloud=mix(vec3(.045,.06,.12),vec3(1.,.99,.91),day);
 c=mix(c,cloud*(.7+.45*f)+dusk*vec3(.52,.18,.04),smoothstep(.48,.66,f)*smoothstep(.01,.22,h)*.93);
 vec4 puff=texture2D(bank,vec2(abs(2.*fract(atan(v.x,-v.z)/6.283+.76-tm*.0007)-1.)*.87+.065,clamp(.405+h*1.23,0.,1.)));
 c=mix(c,cloud*mix(.58,1.05,puff.g)+dusk*vec3(.43,.09,.01),puff.a*.94*smoothstep(.01,.12,h));
 c+=vec3(1.,.57,.23)*(pow(s,9.)*.43+pow(s,140.)*.83+pow(s,800.)*1.4)*day;
 c+=smoothstep(.99948,.99961,s)*vec3(1.,1.,.89);
 vec2 st=v.xz/(h+.2)*110.;
 c+=step(.993,hash(floor(st)))*(1.-smoothstep(.0,.14,length(fract(st)-.5)))*(1.-day)*smoothstep(.05,.35,h);
 `)
 const water=plane(new T.PlaneGeometry(540,540),`
 vec2 p=wp.xz*vec2(1.,5.);
 float w=n(p+tm*.8)+.45*n(2.3*p-tm);
 float s=max(0.,dot(reflect(v,normalize(vec3(.09*(n(p.yx)-.5),1.,(w-.7)*.19))),sun));
 vec3 c=mix(vec3(.006,.024,.06),vec3(.018,.32,.36)+w*.055,day);
 c=mix(c,mist,pow(1.-abs(v.y),4.)*.84);
 c+=vec3(1.,.8,.45)*(2.*pow(s,340.)+.35*pow(s,18.))*day;
 c=mix(c,mist,smoothstep(60.,195.,distance(cameraPosition,wp)));
 `)
 water.rotation.x=-Math.PI/2;water.position.set(0,-1.15,-65)
 scene.fog=new T.FogExp2(0xffe7c2,.011)
 const hemi=new T.HemisphereLight(0xfffaff,0xd8a876,1.5),light=new T.DirectionalLight(0xffdd97,2)
 scene.add(hemi,light,light.target)
 light.castShadow=true;light.shadow.mapSize.set(1536,1536)
 Object.assign(light.shadow.camera,{left:-27,right:27,top:27,bottom:-27,near:.5,far:145})
 light.shadow.normalBias=.035;light.shadow.bias=-.00028
 return (time,t,cam,center)=>{
 sky.position.copy(cam.position)
 const h=Math.sin((time+5)/92*Math.PI),d=T.MathUtils.smoothstep(h,-.18,.28),r=(1-T.MathUtils.smoothstep(h,.05,.65))*d
 u.day.value=d;u.dusk.value=r;u.tm.value=t
 u.sun.value.set(-.15+time*.005,Math.max(.08,h*.84),-.92).normalize()
 u.mist.value.set(0x334469).lerp(new T.Color(0xbde4ef),d).lerp(new T.Color(0xffce99),r)
 scene.fog.color.copy(u.mist.value)
 hemi.intensity=.55+d*1.17;hemi.color.set(0x849cfa).lerp(new T.Color(0xfff6ea),d)
 light.intensity=.38+2.3*d;light.color.set(0x88aaff).lerp(new T.Color(0xfff2d6),d).lerp(new T.Color(0xffbc68),r)
 light.target.position.copy(center);light.position.copy(center).addScaledVector(u.sun.value,70)
 return d
 }
}
