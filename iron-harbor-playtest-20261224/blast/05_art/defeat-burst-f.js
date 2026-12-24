import {createEDefeat, E_SMOKE_FRAGMENT, E_VERTEX_SHADER, E_EXAMPLE} from './defeat-burst-e.js';

// Screen-plane centres and visible envelopes, in fractions of the cracked actor's width/height.
// Overlap thickens the mass locally, while the uneven shoulders separate its silhouette.
export const F_LOBES = Object.freeze([
  [ .02,-.03,1.08,1.18], [-.34, .13,.68,.67], [ .30, .23,.67,.69],
  [-.13, .39,.70,.67], [ .15,-.39,.76,.63], [-.33,-.30,.59,.60],
  [ .37,-.15,.61,.69], [ .04, .29,.80,.66],
].map(Object.freeze));
export const F_REVEAL = Object.freeze({from:.015, complete:.135, shiftAfter:.50});

const F_VERTEX = E_VERTEX_SHADER
  .replace('uniform float uSize;', 'uniform float uSize;\nuniform vec2 uWrap;')
  .replace('position.xy * (2.0 * uSize)', 'position.xy * (2.0 * uWrap)');
const F_FRAGMENT = E_SMOKE_FRAGMENT
  .replace('uniform float uSoot;', 'uniform float uSoot;\nuniform float uCover;\nuniform float uLayer;\nuniform vec2 uBodyY;')
  .replace('float r = length(p) * 1.5;', 'float r = length(p) * 1.22;')
  .replace('float mask = 1.0 - smoothstep(lumps * 0.72, lumps * 1.02, r);','float mask = 1.0 - smoothstep(lumps * 0.77, lumps * 1.05, r);')
  .replace('mask *= smoothstep(0.0, 0.07, t);','mask *= uCover;')
  .replace('float alpha = mask * mix(0.86, 0.93, toSoot);','REPLACE');

// The fill and overlapping shoulders can fully hide the old shell, without a global flash.
const SMOKE = F_FRAGMENT.replace('REPLACE', `
  float bodyY = uBodyY.x + p.y * uBodyY.y;
  float tail = 1.0 - smoothstep(0.51 + 0.055 * n2, 0.76, -bodyY);
  float ceiling = 1.0 - smoothstep(0.53 + 0.075 * n, 0.77, bodyY);
  float alpha = mask * tail * ceiling;
  float scorch = (0.40 + 0.60 * smoothstep(0.24, 0.64, n2 + 0.17 * side)) * (1.0-uSoot);
  col = mix(col, mix(sootCol, col, 0.57), scorch);
  float edgeShade = smoothstep(0.55, 1.10, rr);
  float dim = mix(0.85, 1.04, uLayer) - edgeShade * 0.15;
  col *= dim;
`);

export function projectedBodyBounds(T, object, camera) {
  if (!object || !camera) return null;
  object.updateWorldMatrix(true,true);
  camera.updateMatrixWorld(true);
  const v=new T.Vector3(), projected=new T.Vector3();
  let minX=Infinity, minY=Infinity, maxX=-Infinity, maxY=-Infinity;
  object.traverseVisible(m=>{
    const pos=m.isMesh && m.geometry?.getAttribute('position');
    if(!pos) return;
    for(let i=0;i<pos.count;i++){
      v.fromBufferAttribute(pos,i);
      projected.copy(v).applyMatrix4(m.matrixWorld).project(camera);
      if(projected.z < -1 || projected.z > 1) continue;
      minX=Math.min(minX,projected.x); minY=Math.min(minY,projected.y);
      maxX=Math.max(maxX,projected.x); maxY=Math.max(maxY,projected.y);
    }
  });
  return maxX>minX && maxY>minY ? {x:(minX+maxX)/2,y:(minY+maxY)/2,width:maxX-minX,height:maxY-minY} : null;
}
function smooth(lo,hi,x){
  const t=Math.min(1,Math.max(0,(x-lo)/(hi-lo)));return t*t*(3-2*t);
}

export function createFDefeat(T, scene, options={}) {
  let bounds=null;
  const camera=options.camera, actor=options.body;
  const e=createEDefeat(T,scene,{...options,onShell(shell,state){
    options.onShell?.(shell,state);
    if(shell==='cracked') bounds=projectedBodyBounds(T,actor,camera);
    else if(shell==='intact') bounds=null;
  }});
  e.root.name='defeat-f';
  e.root.userData.defeatBurst='f';
  const pin=new T.Vector3(), right=new T.Vector3(), up=new T.Vector3(), screen=new T.Vector3(), centre=new T.Vector3();
  const scale=options.example?.artScale ?? E_EXAMPLE.artScale;
  for (let i=0;i<e.smokeMeshes.length;i++){
    const m=e.smokeMeshes[i], mat=m.material;
    mat.uniforms.uWrap={value:new T.Vector2(1e-3,1e-3)};
    mat.uniforms.uCover={value:0};
    mat.uniforms.uBodyY={value:new T.Vector2(0,1)};
    mat.uniforms.uLayer={value:i===0?0.18:0.48+((i*7)%11)/25};
    mat.vertexShader=F_VERTEX;mat.fragmentShader=SMOKE;
    mat.depthTest=false; // Same local draw order as E; feathered at the actor's foot and crown.
  }
  function wrap(s) {
    if(s.stage!=='burst' || !bounds || !camera) return s;
    camera.updateMatrixWorld(true);
    // All puffs stay beside the actor, as view-facing clouds at one local depth.
    // Placement is relative to the existing actor, never to the viewport size.
    e.root.updateWorldMatrix(true,false);
    e.coreMesh.getWorldPosition(pin).project(camera);
    const depth=pin.z, age=s.burstTime;
    const grow=smooth(F_REVEAL.from,F_REVEAL.complete,age);
    const expand=.28+.72*grow;
    const after=smooth(F_REVEAL.shiftAfter,.86,age);
    const lead=smooth(.015,.066,age);
    if(e.coreMesh.visible) e.coreMesh.material.uniforms.uSize.value *= .93;
    const visibleSlots=s.particles.filter(p=>p.kind==="smoke").map((p,k)=>p.visible?k:-1).filter(k=>k>=0);
    for (let i=0;i<e.smokeMeshes.length;i++) {
      const mesh=e.smokeMeshes[i], u=mesh.material.uniforms;
      // Slot visibility and total draw budget continue to be owned by E's pool.
      if(!mesh.visible) continue;
      const slot=visibleSlots[i];
      const [ox,oy,rx,ry]=F_LOBES[slot];
      const jitter=((slot*13)%9-4)*.009;
      const x=bounds.x+(ox*(.75+.25*grow)+after*jitter)*bounds.width;
      const y=bounds.y+(oy*(.70+.30*grow)+after*(.13+.06*(oy+.4)))*bounds.height;
      centre.set(x,y,depth).unproject(camera);
      right.set(x+bounds.width*rx*expand,y,depth).unproject(camera);
      up.set(x,y+bounds.height*ry*expand,depth).unproject(camera);
      u.uWrap.value.set(centre.distanceTo(right),centre.distanceTo(up));
      u.uCover.value=lead;
      u.uLayer.value=slot===0?0.18:0.48+((slot*7)%11)/25;
      u.uBodyY.value.set((y-bounds.y)/bounds.height,ry*expand);
      // Inward warmth fades as smoke turns to soot; no overlying new light.
      screen.set(-ox,-oy,0);
      if(screen.lengthSq() < .001) screen.set(0,-1,0); else screen.normalize();
      u.uInward.value.set(screen.x,screen.y);
      mesh.position.copy(e.root.worldToLocal(centre));
      mesh.renderOrder=10+i;
    }
    e.coreMesh.renderOrder=30;
    return s;
  }
  return {...e, update:(dt)=>wrap(e.update(dt)), getBounds:()=>bounds && {...bounds}};
}
