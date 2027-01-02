import { fittedPortraitGlasses, frameGeometry } from './recruit-glasses-fit.js?v=2';

const profiles = new Map();
function profileFor(p,mirrored) {
  if (!p) return null;
  const key=p.role+':'+p.tile+':'+mirrored;
  if (profiles.has(key)) return profiles.get(key);
  const fit=fittedPortraitGlasses({...p,variant:1});
  const geometry=fit ? frameGeometry(mirrored ? {...fit,left:fit.right,right:fit.left,gap:1} : {...fit,gap:1}) : null;
  if (geometry) profiles.set(key,geometry);
  return geometry;
}

// Use the locally anchored eyes of the battle sprite, never the portrait's
// own source pixel coordinates. Shapes follow the same face when mirrored.
export function drawPortraitFrame(ctx,left,right,portrait,mirrored=false) {
  const profile=profileFor(portrait,mirrored);
  const dx=right.x-left.x,dy=right.y-left.y,gap=Math.hypot(dx,dy);
  if (!profile || !(gap>0)) return false;
  const {ink,weight,paths}=profile;
  ctx.save();
  ctx.translate((left.x+right.x)/2,(left.y+right.y)/2);
  ctx.rotate(Math.atan2(dy,dx));
  ctx.scale(gap,gap);
  ctx.strokeStyle=ink;
  ctx.lineWidth=Math.max(.48/gap,weight);
  ctx.lineCap=ctx.lineJoin='round';
  for (let i=0;i<paths.length;i++) {
    ctx.beginPath();
    for (const op of paths[i]) {
      if (op[0]==='M') ctx.moveTo(op[1],op[2]);
      else if (op[0]==='L') ctx.lineTo(op[1],op[2]);
      else if (op[0]==='C') ctx.bezierCurveTo(op[1],op[2],op[3],op[4],op[5],op[6]);
      else if (op[0]==='Q') ctx.quadraticCurveTo(op[1],op[2],op[3],op[4]);
      else if (op[0]==='Z') ctx.closePath();
    }
    if (i===2 || i===3) { ctx.fillStyle='#ede6d00a'; ctx.fill(); }
    ctx.stroke();
  }
  ctx.restore();
  return true;
}
