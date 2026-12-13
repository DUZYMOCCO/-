// Shared park-water coordinates. Kept dependency-free so the control loop,
// terrain geometry and tests can use the same shoreline.
export const LAKE_CFG = Object.freeze({
  x: 56.2, z: -3.35, rx: 14.2, rz: 10.25, waterY: -0.36, bankY: 0.04,
  west: 38.2, east: 77.6, north: -24, south: 19, landLimit: 75.3,
  bankSlope: 0.088, samples: 96,
});

export function lakeShoreRadius(theta) {
  return 1 + .051 * Math.cos(3 * theta + .28)
    + .039 * Math.sin(5 * theta - .32) + .018 * Math.cos(8 * theta + 1.2);
}

export function isInParkLake(x, z) {
  const {x:cx,z:cz,rx,rz}=LAKE_CFG;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const dx=x-cx, dz=z-cz;
  if (Math.abs(dx)>rx*1.11 || Math.abs(dz)>rz*1.11) return false;
  const xx=dx/rx, zz=dz/rz;
  return Math.hypot(xx,zz) <= lakeShoreRadius(Math.atan2(zz,xx))+1e-10;
}

export function resolveParkLakeCollision(x, z, radius = 0) {
  const {x:cx,z:cz,rx,rz,bankSlope}=LAKE_CFG;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return {x,z};
  const margin=bankSlope+Math.max(0,radius)/Math.min(rx,rz);
  if (Math.abs(x-cx)>rx*(1.11+margin) || Math.abs(z-cz)>rz*(1.11+margin)) return {x,z};
  const xx=(x-cx)/rx, zz=(z-cz)/rz, len=Math.hypot(xx,zz);
  const a=len<1e-8?Math.PI:Math.atan2(zz,xx), ring=lakeShoreRadius(a)+margin;
  if (len>=ring) return {x,z};
  return {x:cx+rx*Math.cos(a)*ring,z:cz+rz*Math.sin(a)*ring};
}

export function lakePoint(theta, margin=0, y=LAKE_CFG.waterY) {
  const rr=lakeShoreRadius(theta)+margin;
  return [LAKE_CFG.x+LAKE_CFG.rx*rr*Math.cos(theta),y,LAKE_CFG.z+LAKE_CFG.rz*rr*Math.sin(theta)];
}
