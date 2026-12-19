import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
const TAU=Math.PI*2;
function skin(batch,material,name){const o=batch.mesh(material,name);o.geometry.setAttribute('color',o.geometry.getAttribute('pigment'));return o;}
// One small seamless four-channel map: stone grain, mineral veins, damp patches, dust.
function mineralMap(){
 const n=256,data=new Uint8Array(n*n*4);
 const hash=(x,y)=>{let v=(Math.imul(x,1597334677)^Math.imul(y,3812015801))>>>0;v=Math.imul(v^(v>>>16),2246822519);return ((v^(v>>>13))>>>0)/4294967295;};
 function noise(x,y,cells){x=x*cells/n;y=y*cells/n;const i=Math.floor(x),j=Math.floor(y);
 let u=x-i,v=y-j;u=u*u*(3-2*u);v=v*v*(3-2*v);
 const s=(a,b)=>hash((a+cells)%cells,(b+cells)%cells);return ((1-u)*s(i,j)+u*s(i+1,j))*(1-v)+((1-u)*s(i,j+1)+u*s(i+1,j+1))*v;}
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const a=noise(x,y,8),b=noise(x,y,32),c=noise(x,y,72),d=hash(x,y),i=(y*n+x)*4;
  const fleck=Math.min(1,Math.abs(b*.7+a*.3-.5)*14);
  data[i]=Math.round(255*(.36*a+.26*b+.20*c+.18*d));
  data[i+1]=Math.round(255*fleck);data[i+2]=Math.round(255*noise(x,y,5));data[i+3]=255;
 }
 const tx=new T.DataTexture(data,n,n,T.RGBAFormat);tx.wrapS=tx.wrapT=T.RepeatWrapping;tx.generateMipmaps=true;
 tx.magFilter=T.LinearFilter;tx.minFilter=T.LinearMipmapLinearFilter;tx.needsUpdate=true;return tx;
}
export function makeGardenVault(scene,water){
 const mason=new Batch(),details=new Batch(),light=new Batch(),warmGlass=new Batch(),dark=new Batch();
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const detailMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const emiss=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const tex=mineralMap(); const uTime={value:0};
 mat.onBeforeCompile=sh=>{
  sh.uniforms.mineralTex={value:tex};sh.uniforms.vaultTime=uTime;
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vaultPos; varying vec3 vaultNorm;')
  .replace('#include <begin_vertex>','#include <begin_vertex>\nvaultPos=(modelMatrix*vec4(position,1.)).xyz;vaultNorm=normalize(mat3(modelMatrix)*normal);');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vaultPos;varying vec3 vaultNorm;uniform sampler2D mineralTex; uniform float vaultTime;')
  .replace('#include <color_fragment>',`#include <color_fragment>
    vec3 p=vaultPos;vec3 n=abs(normalize(vaultNorm));vec2 uv=n.y>n.x&&n.y>n.z?p.xz:n.x>n.z?p.zy:p.xy;
    vec3 mineral=texture2D(mineralTex,uv*.215).rgb;
    float cavity=pow(mineral.r,1.4);float fleck=texture2D(mineralTex,uv*.76).r;
    float strata=texture2D(mineralTex,vec2(uv.x*1.84,uv.y*.29)+mineral.rg*.21).r;
    diffuseColor.rgb*=.25+.57*cavity+.52*fleck+.21*mineral.g+.24*strata;
    float seam=pow(1.-mineral.g,4.)*smoothstep(.43,.69,mineral.r);
    diffuseColor.rgb*=1.-.36*seam;
    float moss=(1.-smoothstep(.12,1.5,p.y))*smoothstep(.53,.78,mineral.b);
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.50,.85,.42),moss*.78);
  `).replace('#include <opaque_fragment>',`
    // Baked, spatially bounded lamp pools retain luminous greens and dark
    // structural ribs instead of flooding every metre with the same ambient.
    vec3 ap=vaultPos;
    float az=abs(mod(ap.z-2.1+1.565,3.13)-1.565);
    float lampRow=min(abs(ap.x-1.03),abs(ap.x-5.45));
    float pool=exp(-.17*(lampRow*lampRow+az*az));
    float wallShade=mix(.56,.88,pool);
    outgoingLight*=mix(vec3(.70,.76,.79),vec3(1.,.95,.81),pool)*wallShade;
    if(ap.y>2.3)outgoingLight*=.78+.08*sin(ap.z*1.37);
    if(vaultPos.y<1.7 && vaultNorm.y>.55){
      float wet=smoothstep(.41,.7,texture2D(mineralTex,vaultPos.xz*.19).b);
      float stripe=pow(max(0.,sin(vaultPos.z*.94+sin(vaultPos.x*1.7))),13.);
      float puddle=smoothstep(.41,.68,texture2D(mineralTex,vaultPos.xz*vec2(.43,.14)).r);
      outgoingLight*=mix(vec3(1.),vec3(.60,.68,.69),puddle*.56);
      outgoingLight+=puddle*wet*(vec3(.009,.019,.025)+vec3(.54,.29,.09)*stripe);
    }
    #include <opaque_fragment>`);
  water?.shadeMasonry?.(sh,'vaultPos');
 };
 const neutral=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 let seed=1218;function r(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
 const palette=[0x908677,0x847c70,0x8a806f,0x9b8e7e,0x797770,0x958b7d,0x81796f,0x898276,0x958e82],stone=()=>palette[Math.floor(r()*palette.length)];
 const si=(...a)=>mason.box(...a),box=(...a)=>details.box(...a),pipe=(c,a,b,d=.048)=>details.beam(c,a,b,d,d,1,10);
 const iron=0x414241,bronze=0x957550,rust=0x965e40,aged=0x71867a,brass=0xb39862,wood=0x795d41;
 function wallBlocks(x,z1,z2,width,height){
  const rows=Math.ceil(height/.4);
  for(let j=0;j<rows;j++){let z=z1;while(z<z2-.02){const w=Math.min(z2-z,.51+r()*.85+((j%2)&&z===z1?.30:0));si(stone(),x,.195+j*.4,z+w/2,width+(r()-.5)*.034,.392,w-.012);z+=w;}}
 }
 const pr=(a,d,z,shift=0)=>[(8.3+d)*Math.cos(a),2.6+(4.6+d)*Math.sin(a),z+shift];
 function vaultBrick(a,b,z,e,depth,tint){
  const ps=[pr(a,depth,z),pr(b,depth,z),pr(b,depth,e),pr(a,depth,e)];
  // Each face includes a small bevel that catches light on mortar edges.
  const aa=a+.0038,bb=b-.0038;
  const v=[pr(aa,depth-.026,z+.025),pr(bb,depth-.026,z+.025),pr(bb,depth-.026,e-.025),pr(aa,depth-.026,e-.025)];
  mason.face(tint,1,...v);
  for(let k=0;k<4;k++)mason.face(tint,1,ps[k],ps[(k+1)%4],v[(k+1)%4],v[k]);
 }
 // Broad imperfect ring-stone vault, staggered with raised voussoir ribs.
 const step=Math.PI/32;
 for(let j=0;j<32;j++){
  let z=-23.45;
  while(z<8.29){const w=Math.min(8.3-z,.72+r()*.79);
   vaultBrick(j*step,(j+1)*step,z,z+w,.03+(r()-.5)*.037,stone());z+=w;}
 }
 for(let iz=0;iz<7;iz++){const z=6.85-4.58*iz;
  for(let j=0;j<30;j++)vaultBrick(j*Math.PI/30,(j+1)*Math.PI/30,z-.18,z+.18,-.19,stone());
  for(const s of [-1,1]){si(stone(),s*8.04,1.21,z,.60,2.55,.59);si(0xaa9780,s*8.01,2.51,z,.77,.19,.79);}
 }
 wallBlocks(8.29,-23.5,8.3,.39,2.75);wallBlocks(-8.28,-23.5,8.3,.36,2.75);
 // A dark mortar backing as well as a full stone end wall; no camera-visible void.
 si(0x4b4b46,0,3.17,-23.74,17.0,8.10,.61);
 for(let j=0;j<16;j++){let x=-8.25;while(x<8.26){let w=Math.min(8.27-x,.72+r()*1.1);si(stone(),x+w/2,.12+j*.43,-23.38,w-.018,.420,.19);x+=w;}}
 // Rough stone aisle curves marginally into the bed row.
 si(0x48504a,-4.42,-.17,-7.44,7.45,.55,32.78);
 for(let j=0;j<29;j++){let x=-8.1;while(x<-.80){const w=Math.min(-.78-x,.62+r()*.74);
    si(stone(),x+w/2,.056+r()*.006,7.9-j*1.09,w-.016,.137,1.066,0,(r()-.5)*.010);x+=w;}}
 for(let j=0;j<25;j++)si(stone(),-.80,.073,7.7-j*1.29,.22,.22,1.269);
 // Entrance steps and tactile signs of salvage: chipped nosings, old rail, anchor plates.
 for(let j=0;j<10;j++){const h=.13+(j+1)*.145,z=3.05+(j+.5)*.43;
   si(stone(),-2.82,h/2,z,2.57,h,.434);
   si(0x998e78,-2.82,h-.038,z-.183,2.59,.070,.073);}
 for(const x of [-4.16,-1.48]){pipe(iron,[x,1.18,3.08],[x,2.64,7.36],.044);
  for(let j=0;j<4;j++){const z=3.1+j*1.42,h=.16+j*.49;pipe(iron,[x,h,z],[x,1.17+j*.48,z],.035);box(bronze,x,h+.03,z,.17,.06,.17);}}
 // A narrow inherited service gallery on the far left, small warm pieces of life.
 const archDisk=(b,c,x,y,z,rad,h,which='z')=>{
  const pt=(u,v)=>which==='z'?[x+u,y+v,z]:[x,y+v,z+u];
  b.face(c,1,pt(-rad,-h),pt(rad,-h),pt(rad,0),pt(-rad,0));
  for(let k=0;k<20;k++)b.face(c,1,pt(0,0),pt(rad*Math.cos(k*Math.PI/20),rad*Math.sin(k*Math.PI/20)),pt(rad*Math.cos((k+1)*Math.PI/20),rad*Math.sin((k+1)*Math.PI/20)));
 };
 function stonePortal(x,y,z,rad,which='z'){
  const pt=(u,v)=>which==='z'?[x+u,y+v,z]:[x,y+v,z+u];
  for(let j=0;j<17;j++){const a=j*Math.PI/17+.005,b=(j+1)*Math.PI/17-.005,o=rad+.27;
   mason.face(stone(),1,pt(rad*Math.cos(a),rad*Math.sin(a)),pt(o*Math.cos(a),o*Math.sin(a)),pt(o*Math.cos(b),o*Math.sin(b)),pt(rad*Math.cos(b),rad*Math.sin(b)));}
  for(const s of [-1,1])for(let j=0;j<Math.ceil(y/.35);j++){
    const p=pt(s*(rad+.137),-y+.16+j*.35);si(stone(),...p,which==='z'?.27:.15,.34,which==='z'?.15:.27);}
 }
 for(const z of [4.1,-2,-8,-14,-20]){
  archDisk(dark,0x28251f,-8.00,2.0,z,1.62,2.06,'x');stonePortal(-7.95,2,z,1.62,'x');
  si(0x887661,-7.80,2.2,z,.44,.19,3.6);
  box(wood,-7.77,2.94,z,.09,.07,2.98);
  for(let j=0;j<8;j++){let zz=z-1.40+j*.40;pipe(iron,[-7.72,2.3,zz],[-7.72,2.92,zz],.024);}
  for(const dx of [-.7,.0,.65])box(0xc09b61,-7.90,2.62,z+dx,.06,.52,.41,0,0,.04*(r()-.5));
 }
 // Upstream water portal: the actual spring is farther beyond, not another district here.
 archDisk(dark,0x172523,5.16,1.12,-23.23,1.48,1.23);stonePortal(5.16,1.12,-23.10,1.48);
 for(let k=0;k<6;k++)pipe(0x3e4946,[3.98+k*.47,-.16,-23.01],[3.98+k*.47,1.36,-23.01],.031);
 // Reclaimed pipe run from the water passage to the foreground. Ring flanges, bent elbow.
 const way=[[5.18,1.60,-23],[6.97,1.66,-22.5],[7.65,1.76,-21.65],[7.65,1.76,2.2],[7.57,1.76,2.42],[7.37,1.76,2.50],[7.11,1.76,2.50],[7.02,1.69,2.48],[7,1.42,2.4]];
 for(let i=1;i<way.length;i++)pipe(i%3?rust:aged,way[i-1],way[i],.146);
 for(let z=1.0;z> -22;z-=2.72){pipe(iron,[7.65,1.76,z],[7.65,1.76,z+.12],.192);
  si(0x8c7763,7.93,1.22,z,.51,.53,.28);pipe(bronze,[7.65,1.51,z],[7.91,1.39,z],.044);}
 function wheel(x,y,z,rad,col){const tor=new T.TorusGeometry(rad,rad*.075,6,28);details.primitive(tor,col,x,y,z,1,1,1);tor.dispose();
  for(let i=0;i<6;i++){const a=i*TAU/6;pipe(col,[x,y,z],[x+rad*Math.cos(a),y+rad*Math.sin(a),z],rad*.04);}details.cyl(brass,x,y,z,rad*.15,rad*.29,9,Math.PI*.5);}
 wheel(5.2,3.0,-23.0,.76,0x88865c);
 // A remnant of the earlier aqueduct. The end elevation is a second
 // storey, rather than the blank end of an underground box.
 for(const ax of [-6.4,-3.35,-.30,2.75,5.8]){
   archDisk(dark,0x232d29,ax,3.55,-23.15,.97,.73);stonePortal(ax,3.55,-23.01,.97);
   si(0x807c66,ax,2.80,-22.98,2.40,.16,.53);
   for(let jj=0;jj<5;jj++){const xx=ax-.86+jj*.43;pipe(iron,[xx,2.93,-22.69],[xx,3.51,-22.69],.022);}
   pipe(aged,[ax-1.02,3.50,-22.69],[ax+1.02,3.50,-22.69],.032);
 }
 // Upper left galleries stacked above the bricked lower arches. The light
 // inside stays indirect; the painted stonework only catches the spill.
 for(const az of [2,-4,-10,-16,-21]){
   const gx=-7.28;archDisk(dark,0x373029,gx,3.64,az,1.14,.73,'x');stonePortal(gx+.04,3.64,az,1.14,'x');
   si(0x78786c,gx+.15,2.94,az,.56,.15,2.52);
   for(const zz of [-.73,-.49,.33,.62]){box(iron,gx+.10,3.63,az+zz,.08,.93,.039);}
   box(wood,gx+.17,3.87,az,.12,.09,1.70);
   box(0x987345,gx+.06,3.67,az-.27,.065,.70,.62);
 }
 // Repurposed cast-iron gravity-feed pipe close to the first landing.
 // The fractured elbow and bolted flanges frame the plants behind it.
 const feed=[[2.8,6.68,3.20],[2.8,2.72,3.20],[2.83,2.52,3.20],[2.93,2.34,3.20],
    [3.13,2.25,3.20],[3.60,2.25,3.20],[3.77,2.21,3.20],[3.91,2.04,3.20],[3.94,1.80,3.20],[3.94,.36,3.20]];
 for(let j=1;j<feed.length;j++)pipe(0x81593c,feed[j-1],feed[j],.124);
 for(const y of [4.81,3.69,2.9]){details.cyl(iron,2.8,y,3.20,.167,.07,14);
  for(let j=0;j<6;j++){const a=j*TAU/6;details.cyl(bronze,2.8+.142*Math.cos(a),y+.045,3.2+.142*Math.sin(a),.015,.039,6);}}
 // Battered masonry pier framing the landing, with a broken stone heel.
 for(let j=0;j<13;j++){const y=.22+j*.38;
   si(stone(),-4.88,y,1.88,.91+r()*.13,.369,.80+r()*.10);
   if(j===0||j===8)si(0x827a68,-4.88,y-.17,1.88,1.20,.15,1.11);
 }
 for(let q=0;q<10;q++){const dx=r()*.58,dz=r()*.61;
   si(stone(),-4.56-dx,.15+r()*.12,2.11+dz,.13+r()*.19,.12+r()*.14,.19,(r()-.5)*.4,r());}
 // Sagging insulated lines break the silhouette of the perfectly straight
 // load-bearing rails; their supports remain part of the same batch.
 for(const x of [-3.9,4.7])for(let j=0;j<4;j++){const a=3.9-j*6.3;
    let prev=[x,4.72,a];for(let k=1;k<=9;k++){const u=k/9,pt=[x+.11*Math.sin(u*Math.PI),4.72-.43*Math.sin(u*Math.PI),a-u*6.3];
      pipe(0x363a37,prev,pt,.018);prev=pt;}}
 // Raised water service gantry; hand built harvest lamps on suspended elbow arms.
 const tubeY=3.24,lightX=[1.03,5.45];
 for(const x of lightX){pipe(iron,[x,tubeY,-21.7],[x,tubeY,3.45],.036);
  for(const zz of [-19.22,-12.72,-5.70,1.2]){
    const side=x===lightX[0]?-1:1,px=x+side*1.30;
    pipe(iron,[px,.06,zz],[px,3.15,zz],.051);pipe(bronze,[px,3.12,zz],[px-side*.06,3.24,zz],.045);
    pipe(iron,[px-side*.06,3.24,zz],[x,3.24,zz],.043);pipe(brass,[px,2.72,zz],[px-side*.49,3.22,zz],.026);
  }
 }
 function shade(x,y,z,rad){
  pipe(iron,[x,y+.13,z],[x,tubeY,z],.027);
  details.cyl(iron,x,y+.30,z,.10,.16,12);details.cyl(brass,x,y+.22,z,.145,.13,12);
  const pts=[[.085,.21],[rad*.52,.135],[rad*.88,.005],[rad,-.045],[rad,-.075],[rad*.76,-.062],[rad*.25,.057],[.084,.07]];
  const lathe=new T.LatheGeometry(pts.map(([a,b])=>new T.Vector2(a,b)),20);details.primitive(lathe,0x7c7658,x,y,z,1,1,1);lathe.dispose();
  const cone=new T.ConeGeometry(rad*.89,.13,20,1,true);light.primitive(cone,0xffdd8d,x,y-.029,z,1,1,1);cone.dispose();
  const globe=new T.SphereGeometry(1,14,8);light.primitive(globe,0xfff4c7,x,y-.09,z,.087,.113,.087);globe.dispose();
  warmGlass.cyl(0xffdd91,x,y-.08,z,rad*.65,.016,14);
 }
 for(const x of lightX){for(let j=0;j<8;j++){const z=2.1-j*3.13;shade(x,2.73+(j%3)*.05,z,j%2?.33:.395);}}
 // Soft pools of light along the central left aisle and foliage. No shadow passes.
 scene.add(new T.HemisphereLight(0xdde0e2,0x696943,.85));
 const dir=new T.DirectionalLight(0xffe2a5,1.02);dir.position.set(-4,6,3);scene.add(dir);
 for(const [x,z,c,intensity] of [[1.05,.2,0xffcc79,34],[1.05,-7.4,0xffdd84,37],[3.56,-15.65,0xffd58c,43],[-7.3,-7,0xffac67,26]]){
  const l=new T.PointLight(c,intensity,12.0,1.8);l.position.set(x,3.05,z);scene.add(l);}
 const fill=new T.DirectionalLight(0x8fa9ad,.47);fill.position.set(7,1,-11);scene.add(fill);
 // Lamp halos rendered tiny and local, no bloom render-target or lens flare.
 const nc=64,haloData=new Uint8Array(nc*nc*4);
 for(let j=0;j<nc;j++)for(let i=0;i<nc;i++){const dx=(i+.5)/nc*2-1,dy=(j+.5)/nc*2-1,dist=dx*dx+dy*dy;
   const k=(j*nc+i)*4;haloData[k]=255;haloData[k+1]=205;haloData[k+2]=112;haloData[k+3]=Math.round(255*.34*Math.pow(Math.max(0,1-dist),4));}
 const haloTx=new T.DataTexture(haloData,nc,nc);haloTx.needsUpdate=true;haloTx.magFilter=T.LinearFilter;haloTx.minFilter=T.LinearFilter;
 const hgeo=new T.BufferGeometry(),hp=[];for(const x of lightX)for(let j=0;j<8;j++)hp.push(x,2.65+(j%3)*.05,2.1-3.13*j);
 hgeo.setAttribute('position',new T.Float32BufferAttribute(hp,3));const hmat=new T.PointsMaterial({size:1.05,map:haloTx,transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.38});
 scene.add(skin(mason,mat,'旧水路／石組とヴォールト'),skin(details,detailMat,'継ぎ足された送水管と栽培灯'),skin(light,emiss,'電球と反射傘'),
  skin(dark,neutral,'旧水路の暗部'),skin(warmGlass,emiss,'反射板'),new T.Points(hgeo,hmat));
 return {update(seconds){uTime.value=seconds;},dispose(){tex.dispose();haloTx.dispose();}};
}
