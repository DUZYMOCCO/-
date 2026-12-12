// Static geometry only, baked into tight spatial cells using one shared material.
// Existing west block owns all navigation and collider definitions.
import { mergeGeometries } from '../../vendor/BufferGeometryUtils.js';

export const ROAD_CLEAR = Object.freeze({ x0:-59.1,x1:-38.6,z0:-3.72,z1:-1.05 });
export const SHOP_SHAPES = Object.freeze([
  {id:'Tarnish',x0:-59,x1:-48.6,doorX:-56.67,awning:-53.15,gable:false, cloth:0x714437,
   pier:0x665049,metal:0x38322a,trim:0x9e846c},
  {id:'Miller',x0:-45.9,x1:-38.5,doorX:-42.2,awning:-42.68,gable:true,cloth:0x344f40,
   pier:0x534e3d,metal:0x293c32,trim:0x959578},
]);
const FRONT=-6;
const tierClamp=(n)=>Math.min(2,Math.max(0,Math.trunc(Number(n)||0)));
export function createWestDensity(T,scene){
 const root=new T.Group();root.name='West density candidate';scene.add(root);
 const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:.035});
 // Mild baked bounce in the shaded storefronts; no new light and no extra draw pass.
 function bounce(m,n){
   m.onBeforeCompile=sh=>{
     sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>',
       '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * '+n.toFixed(2)+';');
   };
   m.customProgramCacheKey=()=> 'storefront-indirect-'+n.toFixed(2);
 }
 bounce(mat,.22);
 let details=0; let active=null;
 const batches=[];
 function colorize(g,c,matrix){
   if(matrix)g.applyMatrix4(matrix);
   if(g.index){const prev=g;g=g.toNonIndexed();prev.dispose();}
   g.deleteAttribute('uv');const position=g.getAttribute('position');
   const color=new T.Color(c), colors=new Float32Array(position.count*3);
   for(let n=0;n<position.count;n++){colors[3*n]=color.r;colors[3*n+1]=color.g;colors[3*n+2]=color.b;}
   g.setAttribute('color',new T.BufferAttribute(colors,3));active.push(g);return g;
 }
 function meshMatrix(x,y,z,ry=0,rx=0,rz=0){
   return new T.Matrix4().compose(new T.Vector3(x,y,z),
      new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)),new T.Vector3(1,1,1));
 }
 function box(w,h,d,x,y,z,c,ry=0,rx=0,rz=0){
   return colorize(new T.BoxGeometry(w,h,d),c,meshMatrix(x,y,z,ry,rx,rz));
 }
 function cylinder(r1,r2,h,x,y,z,c,rx=0,rz=0,n=8){
   return colorize(new T.CylinderGeometry(r1,r2,h,n,1,false),c,meshMatrix(x,y,z,0,rx,rz));
 }
 function strut(a,b,r,c,n=6){
   const va=new T.Vector3(...a),vb=new T.Vector3(...b),d=vb.clone().sub(va);
   const m=new T.Matrix4().compose(va.addScaledVector(d,.5),
    new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),d.clone().normalize()),new T.Vector3(1,1,1));
   return colorize(new T.CylinderGeometry(r,r,d.length(),n,1,false),c,m);
 }
 function prop(){details++;}
 function awning(s){
   const c=s.cloth,z=FRONT+.55,x=s.awning,w=s.gable?5.5:5.9;
   const H=s.gable?2.91:2.89,depth=1.06,dy=.30;
   for(let i=0;i<12;i++){
     const shade=new T.Color(c).multiplyScalar(i%3===0?.86:i%3===1?1:1.10);
     const xx=x-w*.5+w*(i+.5)/12;
     box(w/12+.003,.054,Math.hypot(depth,dy),xx,H+.17,z,shade,0,Math.atan2(dy,depth));
     box(w/12-.012,.12-(i%2)*.021,.053,xx,H-.033,z+.52,shade);
   }
   // Under-valance line and visibly diagonal iron rods meet the wall above the windows.
   strut([x-w*.5,H+.029,z+.51],[x+w*.5,H+.029,z+.51],.021,s.metal);
   for(const xx of [x-w*.475,x+w*.475]){
     strut([xx,H-.34,FRONT+.10],[xx,H-.045,z+.51],.026,s.metal);
     box(.096,.23,.032,xx,H-.25,FRONT+.081,s.metal);
   }
   // Wall register and door surround, limited to edges clear of the existing opening.
   box(w+.09,.072,.093,x,H+.32,-5.9,s.trim);
   const dx=s.doorX;
   for(const side of [-1,1]){
     box(.076,1.92,.21,dx+side*.82,1.21,-5.871,s.pier);
     box(.18,.21,.26,dx+side*.82,.265,-5.844,s.trim);
   }
   box(1.79,.09,.25,dx,2.19,-5.88,s.trim);
   for(const xx of [s.x0+.34,s.x1-.34]){
     box(.057,.19,.065,xx,3.26,-5.895,s.metal);
     cylinder(.041,.041,2.87,xx,1.7,-5.801,s.metal,0,0,7);
     strut([xx,.28,-5.80],[xx,.192,-5.59],.042,s.metal);
     for(const yy of [.55,1.78,2.74])cylinder(.049,.049,.035,xx,yy,-5.801,s.trim,0,0,8);
   }
   prop();
 }
 function crate(x,z,w,d,h,tone,theta=0,base=.17){
   box(w,h,d,x,base+h/2,z,tone,theta);
   for(const s of [-1,1]){
     box(w+.018,.043,d+.018,x,base+h*(.5+.34*s),z,new T.Color(tone).multiplyScalar(.67),theta);
   }
   box(w*.77,.012,d*.79,x,base+h+.006,z,new T.Color(tone).multiplyScalar(1.21),theta);
   prop();
 }
 function barrel(x,z,color,base=.17){
   const h=.64; cylinder(.235,.204,h,x,base+h/2,z,color,0,0,10);
   for(const q of [.16,.49,.631])cylinder(.241,.241,.034,x,base+q,z,0x4f4942,0,0,10);
   cylinder(.211,.211,.012,x,base+.655,z,0x654338,0,0,10);prop();
 }
 function planter(x,z,seed){
   box(.94,.35,.46,x,.342,z,0x62574b);box(.985,.055,.52,x,.516,z,0x7b6956);
   box(.83,.016,.39,x,.548,z,0x322c21);
   for(let i=0;i<15;i++){
     const a=(i*2.399+seed),xx=x+Math.cos(a)*.33*((i%5)/4),zz=z+Math.sin(a)*.16;
     const len=.13+(i%4)*.056,y=.56+len*.4;
     box(.052,len,.027,xx,y,zz,[0x626842,0x79824e,0x565f39][i%3],a,.3+Math.sin(a)*.62,Math.cos(a)*.63);
   }
   prop();
 }
 function bench(x,z,paint){
   for(let i=0;i<4;i++)box(1.39,.047,.082,x,.62,z-.155+i*.094,paint);
   for(let i=0;i<3;i++)box(1.39,.064,.038,x,.80+i*.085,z-.193,paint);
   for(const dx of [-.55,.55]){
     box(.074,.35,.384,x+dx,.432,z,0x443d33);
     box(.049,.37,.062,x+dx,.818,z-.217,0x443d33,0,-.14);
   }
   prop();
 }
 function grate(x,z){
   box(.67,.007,.277,x,.172,z,0x554c41);
   for(let i=0;i<8;i++)box(.014,.004,.212,x+(i-3.5)*.077,.178,z,0x242421);
 }
 function patches(cx,cz,seed,n){
   for(let j=0;j<n;j++){
     const a=(j*2.399+seed),r=(j*.615+seed)%2.0,w=.035+((j*13)%41)*.01;
     const x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r*.49;
     box(w,.003,.022+(j%5)*.025,x,.166+(j%2)*.001,z,
      [0x777164,0x7c7160,0x8c8070,0x9e8b73,0x938473][j%5],a);
   }
 }
 function makeBatch(cell,level,builder){
   active=[];const old=details;builder();
   const g=mergeGeometries(active,false);
   for(const a of active)a.dispose();
   if(!g)throw new Error('density batch could not be merged');
   g.computeBoundingSphere();const mesh=new T.Mesh(g,mat);
   mesh.name='Density '+cell+' '+level;mesh.castShadow=false;mesh.receiveShadow=true;
   root.add(mesh);batches.push({cell,level,mesh,n:details-old,tri:g.attributes.position.count/3});
 }
 makeBatch('Tarnish',1,()=>{
   awning(SHOP_SHAPES[0]); crate(-50.27,-5.38,.73,.54,.49,0x604336,.08);
   crate(-49.65,-5.37,.51,.44,.39,0x725234,-.08);barrel(-58.22,-5.41,0x514738);
   grate(-53.82,-4.71);patches(-53.5,-4.77,3,24);
   planter(-56.03,-5.45,4);
 });
 makeBatch('Miller',1,()=>{
   awning(SHOP_SHAPES[1]);bench(-44.54,-5.42,0x564334);
   planter(-39.45,-5.38,2);grate(-44.25,-4.65);patches(-42.25,-4.73,2,24);
 });
 makeBatch('Tarnish',2,()=>{
   crate(-50.22,-5.43,.48,.36,.31,0x806044,-.125,.67);
   for(let i=0;i<3;i++)barrel(-57.88-i*.273,-5.12+(i%2)*.08,0x574c38);
   for(let i=0;i<12;i++){
     const x=-59.52+.43*i;
     box(.321,.092,.033,x,.26,-6.03,[0x6a5144,0x746052,0x776856][i%3]);
   }
   grate(-49.15,-4.3);patches(-55.6,-4.45,9,40);
   for(let i=0;i<8;i++){
     box(.20,.29,.16,-58.6+i*.235,.55,-6.035,0x564737);
   }
 });
 makeBatch('Miller_and_alley',2,()=>{
   const xx=-47.35,zz=-9.1;
   for(let i=0;i<14;i++){
     // Thin wall markers mounted flush to the existing west alley facade.
     box(.026,.096,.38,-48.575,.27+i*.096,zz,[0x6c5546,0x715d48,0x7b634c][i%3]);
   }
   for(const [x,z]of [[-45.50,-5.49],[-40.57,-5.37]]){
     crate(x,z,.43,.40,.35,0x79553b,-.14);planter(x+.42,z,3);
   }
   bench(-41,-5.55,0x5a4f38);grate(-39.6,-4.61);patches(-43.02,-4.27,19,35);
 });
 let tier=0;let pump=null;
 const apply=()=>{
   for(const a of batches)a.mesh.visible=a.level<=tier;
   if(pump)pump.visible=tier>=1;
 };
 apply();
 return {setTier(n){tier=tierClamp(n);apply();return tier;}, getTier:()=>tier,
   attachPump(object){
      pump=object; pump.name='West public hand pump';
      pump.position.set(-40.09,.164,-5.52);pump.rotation.y=-.15;
      pump.traverse(o=>{if(o.isMesh){
        o.castShadow=false;o.receiveShadow=true;
        for(const m of Array.isArray(o.material)?o.material:[o.material])bounce(m,.17);
      }});
      root.add(pump);apply();
   },
   info(){return {details,batches:batches.map(a=>({cell:a.cell,tier:a.level,tri:a.tri,props:a.n})),pump:!!pump};}
 };
}
