import {P,forge,noiseAtlas,seed32} from './foundry.js';
import {buildLimpet as buildStock,moveLimpet} from './limpet.js';
import {buildLimpet as buildTint} from './limpet-study-shape.js';

// Art-only variant. Geometry for the intact animal inherits the shipped builder.
export const finish=Object.freeze({
  ...P,
  dark:[0x373b3d,.78,.12,.16], hull:[0x394f59,.70,.31,.95],
  steel:[0x7b827e,.54,.57,.71], edge:[0x918370,.58,.36,.84],
  blue:[0x46647c,.59,.33,.85], teal:[0x74877a,.63,.29,.82],
  iron:[0x594c3b,.72,.29,.73], oxide:[0xa7643e,.78,.24,.72],
  nickel:[0xb4a989,.54,.55,.52], brass:[0xa28155,.54,.46,.55],
  glow:[0x69a9a5,.31,.35,.12,.32], void:[0x1e282c,.93,.06,.1]
});
const cutMetal=[0xb3afa2,.5,.55,.27], deepMetal=[0x393833,.76,.39,.75];
function shoreMaterial(T,atlas,sheen=1){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1,side:T.FrontSide});
  mat.customProgramCacheKey=()=>'private-limpet-shore-glaze-v1';
  mat.onBeforeCompile=(s)=>{
    s.uniforms.uNoise={value:atlas}; s.uniforms.uNight={value:1-sheen};
    s.vertexShader='attribute vec4 finish; attribute float lip; varying vec4 mFinish; varying vec4 mLocal; varying vec3 mAxis;\n'+s.vertexShader
      .replace('#include <color_vertex>', '#include <color_vertex>\n mFinish=finish; mLocal=vec4(position,lip); mAxis=normal;');
    s.fragmentShader='uniform sampler2D uNoise; uniform float uNight; varying vec4 mFinish; varying vec4 mLocal; varying vec3 mAxis;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 a=abs(normalize(mAxis));a*=a;a/=max(dot(a,vec3(1.0)),0.0001);
        vec3 q=mLocal.xyz*vec3(.7,1.16,.72);
        vec4 g=texture2D(uNoise,q.zy+vec2(.72,.0))*a.x+
               texture2D(uNoise,q.xz+vec2(.0,.29))*a.y+
               texture2D(uNoise,q.xy+vec2(.87,.68))*a.z;
        float undercoat=smoothstep(.603,.685,g.a*.66+g.g*.34+mLocal.w*.14)*mFinish.z;
        float rust=smoothstep(.557,.69,g.r*.45+g.a*.33+g.g*.22+mLocal.w*.083)*mFinish.z;
        float salt=smoothstep(.55,.645,g.g*.52+g.b*.20+g.a*.28+mLocal.w*.055)*mFinish.z;
        float splashBand=1.-smoothstep(.09,.37,abs(mLocal.y-.065)+(g.r-.5)*.21); salt*=smoothstep(-.37,.56,mAxis.y)*(.29+.81*splashBand);
        diffuseColor.rgb*=.90+.23*g.r;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.175,.173),undercoat*.79);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.215,.095,.047),rust*.67);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.54,.51,.432),salt*.65);
      `)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(mFinish.x+.27*salt+.20*rust-.13*undercoat,.24,.97);`)
      .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
        metalnessFactor=clamp(mFinish.y-.19*salt-.18*rust+.20*undercoat,0.,.83);`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance+=mFinish.w*diffuseColor.rgb*(.32+.55*uNight);`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * (.077 - .045*uNight);
 #include <opaque_fragment>`);
  };
  return mat;
}
function anyBody(o){return o.children.find(c=>c.isMesh);}
function lidBody(o){return o.getObjectByName('limpet.lid').children.find(c=>c.isMesh);}
function chip(T,positions){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions.flat(),3));
  g.setAttribute('lip',new T.Float32BufferAttribute(positions.map((_,i)=>i%3===0?.93:.24),1));g.computeVertexNormals();return g;
}
function shards(T,kit,mat,mode){
  const o=kit.group('shore shell fragments'), b=new kit.Batch(), rnd=seed32(mode==='wreck'?109:811);
  function flake(pos,s,p){
    const t=s*.08, h=s*.38;
    const g=chip(T,[[0,t,0],[s*.86,t,-h],[s*1.14,t,h*.36],[0,t,0],[s*1.14,t,h*.36],[s*.5,t,h],
                    [0,t,0],[0,0,0],[s*.86,t,-h],[s*.86,t,-h],[0,0,0],[s*.86,0,-h],
                    [s*1.14,t,h*.36],[s*1.14,0,h*.36],[s*.5,t,h],[s*.5,t,h],[s*1.14,0,h*.36],[s*.5,0,h]]);
    // Separate specks of coating still look like chipped blue enamel, not identical grey blocks.
    b.geometry(g,p,pos,[1,1,1],[rnd()*.18,(rnd()-.5)*6.27,rnd()*.12]);g.dispose();
  }
  const limit=mode==='wreck'?27:8;
  for(let i=0;i<limit;i++){
    const r=(mode==='wreck'?.69:.42)+(mode==='wreck'?1.08:.71)*rnd();
    const a=mode==='wreck'?(rnd()-.5)*6.28:.25+rnd()*1.45;
    flake([r*Math.sin(a)+.28,.044+rnd()*.032,-r*Math.cos(a)-.17],.044+rnd()*.095,i%4===1?finish.edge:finish.blue);
  }
  if(mode==='wreck'){
    // The hinged cover has slumped into 3 laminate pieces. Rigid silhouettes, broken bevels.
    for(const [x,y,z,rx,ry,s,sz] of [[-.51,.105,-.44,.14,-.31,.72,.51],[.19,.073,-.75,.03,.81,.54,.44],[.56,.087,.10,.16,-.52,.50,.36]]){

      b.oval(deepMetal,[x,y-.02,z],[s*.79,.073,sz],[.12,ry,.12],9,5);
      b.shell(finish.blue,[[x,y+.021,z,s,sz,ry],[x+.016,y+.12,z,s*.84,sz*.78,ry],[x+.03,y+.21,z-.05,s*.43,sz*.54,ry],[x+.047,y+.25,z-.066,s*.08,sz*.10,ry]],9);
      b.arc(finish.teal,[[x-s*.3,y+.08,z-sz*.6,.022],[x-s*.22,y+.16,z-sz*.4,.032],[x-s*.05,y+.24,z-sz*.21,.024]],5);
    }
  } else {
    flake([1.06,.083,-.92],.34,finish.blue);
  }
  b.finish(mat,'殻の破片',o);
  return o;
}
function splitLid(T,kit,root,mat){
  const mesh=lidBody(root), lid=mesh.parent;
  const geom=mesh.geometry, idx=geom.index.array, p=geom.attributes.position;
  const kept=[];
  for(let i=0;i<idx.length;i+=3){
    const [a,b,c]=[idx[i],idx[i+1],idx[i+2]];
    const x=(p.getX(a)+p.getX(b)+p.getX(c))/3;
    const y=(p.getY(a)+p.getY(b)+p.getY(c))/3;
    const z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
    const from=.28+.12*Math.sin((z+.7)*8)+.085*Math.cos((y-.34)*14);
    if(x>from&&y>.045&&z<(-.30+.30*(x-.5)))continue;
    kept.push(a,b,c);
  }
  geom.setIndex(kept);
  const patch=new kit.Batch();
  patch.spar(cutMetal,[.34,.49,-.63],[.49,.35,-.97],.042,.027,.009);
  patch.spar(cutMetal,[.49,.35,-.97],[.69,.18,-1.23],.041,.021,.008);
  patch.spar(deepMetal,[.31,.24,-.62],[.63,.12,-1.10],.09,.045,.01);
  patch.spar(deepMetal,[.26,.38,-.56],[.65,.22,-.90],.074,.035,.008);
  patch.spar(finish.edge,[.65,.22,-.90],[.77,.18,-.96],.047,.021,.008);
  patch.finish(mat,'剥離の断面',lid);
}
function recoverable(kit,mat){
  const o=kit.group('recoverable shell unit pair');
  const b=new kit.Batch();
  for(const [x,z,dy,s,rot] of [[.18,-1.32,.097,.25,-.34],[.64,-1.29,.088,.21,.43]]){
    b.oval(finish.edge,[x,dy,z],[s,.066,.151],[.03,rot,0],12,5);
    b.oval(finish.blue,[x,dy+.038,z],[s*.92,.067,.139],[.03,rot,0],13,6);
    b.arc(finish.teal,[[x-s*.71,dy+.087,z-.062,.018],[x-s*.12,dy+.124,z-.075,.022],[x+s*.52,dy+.099,z-.058,.018]],5);
  }
  b.finish(mat,'鉄殻×2（既存ドロップの見た目）',o);
  return o;
}
export function readPhase(cache){
  if(!cache.onBranch||cache.phase!=='encounter')return 'hidden';
  const e=cache.battle?.enemies[0];
  if(e?.hp>0)return e.hp<e.maxHp?'damaged':'intact';
  const d=cache.battle?.drops.find(d=>d.enemyId==='east-cache-limpet');
  return d&&!cache.collected?'wreck':'hidden';
}
export function createLimpetStudy(T,{variant='new',night=false}={}){
  const kit=forge(T), atlas=variant==='new'?noiseAtlas(T):null;
  const mat=atlas?shoreMaterial(T,atlas,night ? 0 : 1):new T.MeshBasicMaterial({vertexColors:true});
  const root=kit.group('futayado study only');
  const intact=atlas?buildTint(kit,mat,finish):buildStock(kit,mat);root.add(intact);
  const damaged=atlas?buildTint(kit,mat,finish):null;
  const wreck=atlas?buildTint(kit,mat,finish):null;
  let drops=null;
  if(atlas){
    splitLid(T,kit,damaged,mat);damaged.add(shards(T,kit,mat,'damage'));root.add(damaged);
    const upper=wreck.getObjectByName('limpet.lid');wreck.remove(upper);upper.children.forEach(c=>c.geometry?.dispose());
    const bottom=anyBody(wreck);bottom.scale.set(1,.39,1);
    const patch=shards(T,kit,mat,'wreck');wreck.add(patch);
    drops=recoverable(kit,mat);wreck.add(drops);
    root.add(wreck);
  }
  kit.clear(); let active=null;
  function update(phase,frame,{settle=false,dropVisible=true}={}){
    intact.visible=phase==='intact'||(!atlas&&phase==='damaged');
    if(damaged)damaged.visible=phase==='damaged';
    if(wreck){wreck.visible=phase==='wreck';drops.visible=dropVisible;}
    const next=damaged?.visible?damaged:intact.visible?intact:null;
    if(next&&frame){
      if(active&&active!==next)next.getObjectByName('limpet.lid').rotation.x=active.getObjectByName('limpet.lid').rotation.x;
      moveLimpet(next,frame);
      if(settle)for(let i=0;i<75;i++)moveLimpet(next,frame);
    }
    if(next)active=next;
  }
  function dispose(){
    root.removeFromParent();
    root.traverse(o=>o.geometry?.dispose()); mat.dispose(); atlas?.dispose();
  }
  update('hidden');
  return {root,update,dispose,intact,damaged,wreck,drops};
}
