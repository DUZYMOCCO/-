import * as T from './vendor/three.module.min.js';
import {Batch} from './geometry.js';
import {PROFILES,STANCE,verifyOccupants} from './hearth-citizen-roster.js';
const leather=0x403936,metal=0x878171,stitch=0xbdad86,boot=0x3c3b36;
const mix=(color,target,amt)=>new T.Color(color).lerp(new T.Color(target),amt).getHex();
export const BUDGET_PER_CITIZEN=3600;
const sphere=new T.SphereGeometry(1,9,5),detail=new T.SphereGeometry(1,7,4);
function loft(g,rings,tint,radial=12){
 // A small elliptical garment pattern; every ring has its own width and curvature.
 const pos=[],faces=[];
 for(const [y,w,d,cz] of rings)for(let j=0;j<radial;j++){
  const a=2*Math.PI*j/radial;pos.push(w*Math.cos(a),y,(cz||0)+d*Math.sin(a));
 }
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<radial;j++){
  const a=i*radial+j,b=i*radial+(j+1)%radial,c=b+radial,d=a+radial;faces.push(a,d,b,b,d,c);
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setIndex(faces);geo.computeVertexNormals();
 g.primitive(geo,tint,0,0,0,1,1,1);geo.dispose();
}
export function renderCitizen(b,p,gait=null){
 const {face,hair,pose,skin,coat,under,pants,w,trim}=p, hc=p.hairColor, a=STANCE[pose];
 const hx=face==='round'?.108:face==='square'?.106:face==='narrow'?.087:.096;
 const jaw={heart:.74,square:.88,narrow:.78,round:.86,long:.73,oval:.79}[face];
 const eyeY=face==='long'?1.549:1.557,headScale=face==='long'?1.055:face==='round'?.955:1;
 const headTop=1.75*headScale+(1-headScale)*1.55;
 const collar=mix(coat,0x292c29,.25),seam=mix(coat,0x252923,.35),silk=mix(trim,0xeeeecc,.26);
 const egg=(c,x,y,z,rx,ry,rz,ax=0,ay=0,az=0,small=false)=>b.primitive(small?detail:sphere,c,x,y,z,rx,ry,rz,ax,ay,az);
 const line=(c,p,q,r=.008,n=7)=>b.beam(c,p,q,r,r,1,n);
 const rect=(...a)=>b.box(...a);
 function tube(c,p,q,r1,r2){line(c,p,q,(r1+r2)*.50);egg(c,...p,r1,r1*.89,r1,0,0,0,true);egg(c,...q,r2,r2*.88,r2,0,0,0,true);}
 for(const s of [-1,1]){
  const x=s*.109*w,kx=x+s*.009;
  const foot=gait?.[s===-1?0:1];
  const z=foot?.z??(s<0?a[0]:a[1]),lift=foot?.lift??0,kz=z*.57+.017;
  const bend=gait?kz:z+.02;
  tube(pants,[s*.09*w,.863,.024],[kx,.500+lift*.32,bend],.104*w,.077*w);
  tube(mix(pants,0x252926,.12),[kx,.501+lift*.32,bend-.001],[x,.156+lift,z],.078*w,.058*w);
  egg(boot,x,.074+lift,z+.033,.064*w,.074,.115,0,s*.072,0);
  rect(mix(boot,0x191c19,.35),x,.023+lift,z+.032,.124*w,.035,.183,0,s*.072);
  line(mix(pants,0x141d20,.28),[x+s*.065,.185+lift,z+.015],[kx+s*.077,.506+lift*.32,bend+.036],.006,0);
 }
 loft(b,[[.79,.133*w,.101,.014],[.826,.180*w,.125,.006],[.967,.174*w,.129,.001],[1.08,.181*w,.135,0],[1.235,.205*w,.122,0],[1.323,.205*w,.103,0],[1.384,.125*w,.075,0],[1.403,.069,.064,0]],coat);
 egg(skin,0,1.413,.006,.065,.096,.065);
 const tie=pose==='sack'||pose==='rest';
 for(const s of [-1,1]){
  line(collar,[s*.079,1.383,.078],[s*.014,1.293,.117],.022);
  line(seam,[s*.176*w,.919,.054],[s*.128*w,.984,.113],.007,0);
  line(mix(silk,coat,.65),[s*.128*w,.985,.116],[s*.056*w,.987,.130],.005,0);
 }
 if(tie){egg(trim,0,1.336,.045,.115,.043,.098,0,0,.16);rect(trim,-.061,1.270,.111,.111,.139,.031,0,.18,-.26);}
 else {line(seam,[0,1.291,.121],[0,.854,.131],.008,0);for(const y of [1.231,1.153,1.055,.949])egg(metal,0,y,.132,.010,.010,.006,0,0,0,true);}
 if(pose==='ledger'||pose==='bowl'){loft(b,[[.75,.115*w,.037,.112],[.793,.152*w,.058,.118],[1.037,.146*w,.053,.126],[1.233,.099*w,.046,.112]],under,10);
  for(const s of [-1,1])line(under,[s*.067,1.211,.147],[s*.095,1.362,.062],.019,0);
  rect(mix(under,0x35382b,.18),.032,.917,.160,.132,.104,.023,0,.10,.045);
  line(stitch,[-.022,.975,.176],[.095,.979,.174],.007,0);
 }else if(pose==='rag'){
  rect(trim,-.10*w,.882,.129,.119,.158,.024,0,.15,.12);line(leather,[-.194*w,.966,.047],[.18*w,.976,.051],.026,0);
  for(const s of [-1,1])line(under,[s*.148,1.255,.080],[s*.157,.985,.115],.018,0);
 }else if(pose==='clipboard')rect(stitch,.107,1.211,.108,.070,.039,.014,0,.16,.12);
 const armPose=({
  rest:[[-.285,1.107,.018,-.292,.858,.041],[.289,1.085,.009,.26,.862,.018]],
  ledger:[[-.277,1.080,.099,-.10,1.064,.274],[.247,1.131,.104,.105,1.181,.243]],
  rag:[[-.277,1.088,.040,-.287,.876,.095],[.278,1.109,.106,.191,1.080,.267]],
  clipboard:[[-.28,1.10,.076,-.117,1.074,.244],[.265,1.142,.103,.095,1.200,.228]],
  bowl:[[-.295,1.146,.093,-.169,1.077,.245],[.295,1.142,.093,.160,1.073,.251]],
  sack:[[-.28,1.151,.069,-.085,1.122,.285],[.27,1.15,.065,.095,1.117,.276]]
 })[pose];
 for(let i=0;i<2;i++){
  const s=2*i-1, ap=armPose[i],el=ap.slice(0,3),hand=ap.slice(3);
  el[0]*=w;hand[0]*=w;
  tube(coat,[s*.19*w,1.285,.009],el,.087,.064);
  const cuff=el.map((v,k)=>v*.27+hand[k]*.73);tube(pose==='rest'?coat:mix(coat,collar,.2),el,cuff,.066,.054);
  line(under,cuff,cuff.map((v,k)=>v*.87+hand[k]*.13),.048);
  line(skin,cuff,hand,.040);egg(skin,...hand,.045,.057,.035,-.17,0,s*.27,true);
 }
 if(pose==='ledger'||pose==='clipboard'){
  const z=pose==='ledger'?.27:.24;rect(leather,0,1.129,z,.211,.235,.017,-.29,0,-.13);
  rect(0xb5aa83,-.001,1.143,z+.012,.175,.196,.010,-.29,0,-.13);
  for(let i=0;i<3;i++)rect(0x7b7d61,-.016,1.12+.033*i,z+.026-.010*i,.100,.005,.007,0,0,-.13);
  line(metal,[-.055,1.222,z-.019],[.036,1.21,z-.019],.011,0);
 }else if(pose==='bowl'){
  egg(0x826a55,0,1.092,.271,.174,.042,.120);
  egg(0x504c3a,0,1.113,.271,.143,.016,.090);
  for(let i=0;i<3;i++)rect(i%2?0x928057:0xa3a072,-.071+.068*i,1.124,.273,.043,.025,.05,.17,i*.70,i*.17);
 }else if(pose==='sack'){
  egg(under,0,1.010,.248,.196,.213,.123,-.17,0,.18);
  line(leather,[-.109,1.143,.35],[.113,1.146,.364],.012,0);
 }else if(pose==='rag')rect(0xa68564,.201,1.019,.264,.125,.167,.024,-.32,.13,-.28);
 else if(pose==='rest'){egg(under,-.205,.783,.071,.082,.154,.073,0,0,-.3);line(under,[-.20,.91,.101],[-.12,1.36,.065],.021,0);}
 loft(b,[[1.444,.025,.025,.027],[1.469,hx*.65,.061,.022],[1.515,hx*jaw,.079,.014],[1.568,hx,.090,.010],[1.616,hx*.99,.091,.006],[1.672,hx*.85,.078,-.002],[1.711,hx*.52,.051,-.009],[1.725,.011,.012,-.009]],skin,16);
 for(const s of [-1,1]){
  egg(skin,s*hx*.98,1.558,-.007,.022,.040,.023,0,-s*.22,s*.13,true);
  egg(mix(skin,0x915d46,.31),s*hx*.96,1.555,.010,.012,.027,.012,0,0,s*.12,true);
  const ex=s*(hx*.43),le=eyeY+(face==='heart'?s*.004:0);
  egg(mix(skin,0x392d28,.55),ex,le,.0915,.024,.0105,.008,0,s*.23,s*.03,true);
  egg(mix(skin,0xdfd1b7,.52),ex,le-.001,.095,.017,.005,.006,0,s*.23,0,true);
  egg(0x342e27,ex+.001,le-.001,.100,.006,.006,.005,0,0,0,true);
  line(mix(hc,0x746459,.30),[ex-s*.018,le+.024,.096],[ex+s*.019,le+.024+s*.003,.091],.007,0);
  egg(mix(skin,0x9f5041,.11),s*hx*.70,1.524,.076,.020,.019,.011,0,s*.36,0,true);
 }
 const nose=face==='square'?.041:face==='long'?.041:.032;
 egg(skin,0,eyeY-.026,.098,.023,nose,.025,.16,0,0,true);
 egg(mix(skin,0x815541,.12),0,eyeY-.047,.114,.027,.015,.014,0,0,0,true);
 line(mix(skin,0x602f26,.49),[-.024,1.485,.091],[.023,1.484,.093],.005,0);
 egg(mix(skin,0x713f37,.21),0,1.48,.087,.024,.008,.008,0,0,0,true);
 if(hair==='bob'||hair==='waves'||hair==='knot'){
  egg(hc,0,1.631,-.043,hx+.019,hair==='bob'?.127:.101,.085,0,0,0);
  for(const s of [-1,1])egg(hc,s*(hx+.004),hair==='bob'?1.563:1.599,-.008,.025,hair==='bob'?.102:.059,.061,0,0,s*.06);
  if(hair==='knot')egg(mix(hc,0xa08470,.12),.016,1.640,-.124,.071,.072,.063);
  if(hair==='waves')for(let k=0;k<4;k++){const x=-.076+.05*k;egg(mix(hc,0xa79d8c,(k%3)*.125),x,1.675+.024*Math.sin(k),.026,.048,.059,.080,-.035,.16,.18,true);}
 }
 egg(hc,0,1.659,-.03,hx+.010,.074,.108,0,0,.053);
 if(hair==='slick'||hair==='bob')for(let k=0;k<4;k++){
  const x=-.065+k*.041;egg(mix(hc,0x9b7c60,.11+(k%3)*.07),x,1.693-(k*.003),.009,.036,.035,.089,.08,-.08,-.22,true);
 }
 if(hair==='kerchief'||hair==='cap'){
  const cap=hair==='kerchief'?trim:0x625c4e;
  egg(cap,.001,1.685,-.009,hx+.021,.065,.105,0,0,-.06);
  if(hair==='cap'){egg(cap,.006,1.661,.082,.111,.014,.073,.04,0,-.06);rect(silk,.004,1.693,.090,.049,.027,.010,-.04,0,-.05);}
  else {egg(cap,.055,1.603,-.104,.060,.047,.048);line(cap,[.068,1.592,-.107],[.097,1.48,-.099],.032,0);line(silk,[-.092,1.650,.049],[.101,1.644,.050],.014,0);}
 }else if(hair==='slick'){rect(trim,.129,1.573,-.011,.031,.063,.057,0,-.06,.12);line(leather,[.142,1.57,.007],[.144,1.526,.062],.010,0);}
 if(hair==='waves')egg(hc,-.062,headTop-.055,-.027,.057,.043,.072,0,0,-.10,true);
}
export function makeCitizenGroup(scene,list,{quiet=false}={}){
 const solid=new Batch(),shade=new Batch(),counts=[],errors=[],accepted=[];
 for(const a of list){
  const slotErrors=verifyOccupants([...accepted,a]);
  if(slotErrors.length){errors.push(...slotErrors);continue;}
  const p=PROFILES[a.id],s=p.h/1.75,ip=solid.i.length,start=solid.p.length;
  const save=Object.fromEntries(['p','n','c','k','i'].map(k=>[k,solid[k].length]));
  // +Z actor front is rotated into the matching local work task.
  solid.at(a.x,a.y,a.z,a.yaw,s);renderCitizen(solid,p);
  let low=Infinity,high=-Infinity;for(let i=start+1;i<solid.p.length;i+=3){low=Math.min(low,solid.p[i]);high=Math.max(high,solid.p[i]);}
  const tris=(solid.i.length-ip)/3;
  if(tris>BUDGET_PER_CITIZEN||tris<1||!Number.isFinite(high)||low<a.y-.035||low>a.y+.017||high-low<1.48||high-low>1.94){
   errors.push('mesh-validation:'+a.id);
   for(const [k,length] of Object.entries(save))solid[k].length=length;continue;
  }
  counts.push({id:a.id,tris,minY:low,maxY:high,floor:a.y});accepted.push(a);
  const contactY=a.y+.007;
  for(let i=0;i<14;i++){
   const ring=(j,r)=>[a.x+.38*Math.cos(j*Math.PI/7)*r,contactY,a.z+.21*Math.sin(j*Math.PI/7)*r];
   shade.face(0x302b22,.19,[a.x,contactY,a.z],ring(i+1,.62),ring(i,.62));
   const k=shade.k.length;shade.face(0x302b22,0,ring(i,.62),ring(i+1,.62),ring(i+1,1),ring(i,1));shade.k[k]=shade.k[k+1]=.19;
  }
 }
 if(errors.length&&!quiet)console.warn('hearth citizen rejected',...errors);
 if(!counts.length)return {errors,counts,draws:0,dispose(){}};
 const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 const actor=solid.mesh(material,'Hearth • local residents');actor.geometry.setAttribute('color',actor.geometry.getAttribute('pigment'));actor.geometry.deleteAttribute('pigment');actor.geometry.deleteAttribute('surface');
 const shadow=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
   vertexShader:'attribute float surface;attribute vec3 pigment;varying vec3 tint;varying float alpha;void main(){tint=pigment;alpha=surface;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec3 tint;varying float alpha;void main(){gl_FragColor=vec4(tint,alpha);\n#include <colorspace_fragment>\n}'});
 const mat=shade.mesh(shadow,'Hearth • residents contact');
 scene.add(actor,mat);
 return {errors,counts,draws:2,dispose(){for(const m of [actor,mat]){scene.remove(m);m.geometry.dispose();m.material.dispose();}}};
}
