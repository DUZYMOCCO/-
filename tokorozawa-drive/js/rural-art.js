import * as T from '../vendor/r188/three.module.min.js';

const { sin, cos, PI } = Math;
const tau = PI * 2;

// Indexed strips share vertices along the tea hedges, leaves, and curved terraces.
export function batch() {
  const pos = [], rgb = [], uv = [], ids = [];
  const ink = new T.Color();
  function pt(p, color, gain = 1, u = 0, v = 0) {
    pos.push(...p);
    ink.set(color).multiplyScalar(gain);
    rgb.push(ink.r, ink.g, ink.b);
    uv.push(u, v);
    return pos.length / 3 - 1;
  }
  function face(i, j, k, l) { ids.push(i, j, k, i, k, l); }
  function quad(a, b, c, d, col, light = 1, end = light, tile = [0, 0, 1, 1]) {
    const [x, y, r, t] = tile;
    face(pt(a, col, light, x, y), pt(b, col, light, r, y),
      pt(c, col, end, r, t), pt(d, col, end, x, t));
  }
  function rod(a, b, radius, color, endR = radius, n = 5) {
    const dir = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a)).normalize();
    const u = new T.Vector3(0, 1, 0);
    if (Math.abs(dir.y) > .97) u.set(1, 0, 0);
    u.cross(dir).normalize();
    const v = new T.Vector3().crossVectors(dir, u);
    const start = pos.length / 3;
    for (let j = 0; j < n; j++) {
      const phi = tau * j / n;
      const norm = u.clone().multiplyScalar(cos(phi)).addScaledVector(v, sin(phi));
      const lum = .74 + .32 * norm.y - .23 * norm.z - .16 * norm.x;
      const offset = (p, r) => [p[0] + r * norm.x, p[1] + r * norm.y, p[2] + r * norm.z];
      const k = pt(offset(a, radius), color, lum);
      pt(offset(b, endR), color, lum * 1.07);
      const next = start + 2 * ((j + 1) % n);
      face(k, next, next + 1, k + 1);
      if (j > 0 && j < n - 1) ids.push(start, k, k + 2, start + 1, k + 3, k + 1);
    }
  }
  function mesh(material, name) {
    const geom = new T.BufferGeometry();
    geom.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geom.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    if (material.map) geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geom.setIndex(ids);
    const obj = new T.Mesh(geom, material);
    obj.name = name;
    return obj;
  }
  return { pt, face, quad, rod, mesh };
}

export function tree(b, s, y, t, size, type, tint, angle) {
  const l = type % 2 * .5, top = 1 - Math.floor(type / 2) * .5;
  const tile = [l + .003, top - .497, l + .497, top - .003];
  for (let i = 0; i < 3; i++) {
    const a = angle + i * PI / 3, x = cos(a) * size * .49, z = sin(a) * size * .49;
    b.quad([s - x, y, t - z], [s + x, y, t + z], [s + x, y + size, t + z],
      [s - x, y + size, t - z], tint, .54, 1.22, tile);
  }
}


// Slender plaster tower, tile cap, timber gallery, painted window reveals and four partly reefed sails.
export function windmill(material) {
  const tower = batch(), wheel = batch();
  const wood = '#67412e', trim = '#274543', ivory = '#fff3d0', roof = '#a83e25';
  const ringPoint = (a, y, r) => [sin(a) * r, y, cos(a) * r];
  function band(y, h, rb, rt, col) {
    for (let i = 0; i < 32; i++) {
      const a = i * tau / 32, b = a + tau / 32;
      const lum = .8 + .33 * cos(a - .85);
      tower.quad(ringPoint(a, y, rb), ringPoint(b, y, rb), ringPoint(b, y + h, rt),
        ringPoint(a, y + h, rt), col, lum * .91, lum);
    }
  }
  band(-.5, 2, 3.35, 3.13, '#998673');
  band(1.5, 11, 3.14, 1.94, '#fff1d2');
  for (const y of [1.45, 6.1, 11.95]) {
    const r = 3.37 - .109 * y;
    band(y, .18, r, r, trim);
  }
  band(12.5, .32, 2.62, 2.66, wood);
  band(12.82, .34, 2.64, 2.22, roof);
  for (let j = 0; j < 14; j++) {
    const r = 2.22 - j * .15;
    band(13.16 + j * .20, .20, r + .05, r - .15, j % 3 ? '#bf472d' : roof);
  }
  band(15.95, .85, .23, .025, '#c4893b');
  for (let i = 0; i < 24; i++) {
    const a = i * tau / 24, b = a + tau / 24;
    tower.rod(ringPoint(a, 3.95, 2.84), ringPoint(a, 5.52, 4.06), .09, wood);
    tower.rod(ringPoint(a, 5.48, 4.1), ringPoint(a, 6.65, 4.1), .052, ivory);
    for (const h of [5.6, 6.09, 6.59]) tower.rod(ringPoint(a, h, 4.1), ringPoint(b, h, 4.1), .042, ivory);
  }
  band(5.4, .26, 4.23, 4.23, wood);
  band(5.65, .04, 4.22, 2.45, '#b48450');
  for (let i = 0; i < 8; i++) {
    const a = i * PI / 4;
    function inset(x, y, w, h, r, col) {
      const p = (u, v) => [(r - v * .109) * sin(a) + cos(a) * u, v, (r - v * .109) * cos(a) - sin(a) * u];
      tower.quad(p(x-w/2,y),p(x+w/2,y),p(x+w/2,y+h),p(x-w/2,y+h),col);
    }
    for (const y of [i % 2 ? 2.25 : .04, 7.45, 10.5]) {
      const h = y < 1 ? 2.88 : 1.26;
      inset(0, y, 1.03, h, 3.39, trim);
      inset(0, y + .11, .77, h - .22, 3.43, y < 1 ? wood : '#8ac5d1');
      inset(0, y + .1, .054, h - .18, 3.45, ivory);
      inset(0, y + h * .56, .87, .06, 3.46, ivory);
      inset(0, y - .08, 1.18, .12, 3.48, wood);
      if (y > 1 && y < 10) for (const side of [-1,1]) inset(.73 * side, y, .32, h, 3.35, '#298482');
    }
  }
  const hubY = 11.55;
  tower.rod([0, hubY, 1.72], [0, hubY, 4.67], .29, wood, .29, 12);
  for (let j = 0; j < 4; j++) {
    const a = j * PI * .5;
    const p = (x, y, z=0) => [x*cos(a)-y*sin(a), y*cos(a)+x*sin(a), z];
    wheel.rod(p(0,0),p(0,9.28),.16,wood,.078,6);
    wheel.rod(p(-1.86,3),p(-1.86,9.18),.052,wood);
    wheel.rod(p(-.82,2.83),p(-.82,9.14),.046,wood);
    for (let i=0; i<=12; i++) {
      const y=3+i*.51;
      wheel.rod(p(-1.96,y),p(.27,y),.044,wood);
    }
    for(let i=0;i<9;i++) {
      const y=4.48+i*.51;
      wheel.quad(p(-1.74,y,.07),p(-.16,y,.07),p(-.16,y+.48,.07),p(-1.74,y+.48,.07),
        i===8 ? '#e95a39' : ivory, .94, 1.12);
    }
  }
  wheel.rod([0,0,-.25],[0,0,.37],.57,trim,.49,12);
  wheel.rod([0,0,.38],[0,0,.52],.35,'#e6ae4e',.3,12);
  const body = tower.mesh(material, 'shimotomi-mill');
  const sails = wheel.mesh(material, 'mill-sails');
  sails.position.set(0,hubY,4.74);
  body.add(sails);
  return {body, sails};
}

// Gabled farm buildings in the shelter of the field trees.
export function farm(b, s, y, t, k, roof, interior = null) {
  const p = (x,v,z) => [s + x*k, y + v*k, t + z*k];
  const frame = '#594330', cream = '#fae5c1';
  for(const side of [-1,1]) {
    b.quad(p(-6,-.4,3*side),p(6,-.4,3*side),p(6,3,3*side),p(-6,3,3*side),cream,.68,.96);
    b.quad(p(6*side,-.4,-3),p(6*side,-.4,3),p(6*side,3,3),p(6*side,3,-3),cream,.64,.95);
    b.quad(p(6*side,3,-3),p(6*side,3,3),p(6*side,5,.01),p(6*side,5,-.01),cream);
    const end=6.02*side;
    const gablePt=(u,v,d)=>p((6.02-d)*side,v,u);
    for(const [zi,z] of [-1.47,1.47].entries()){
      if(interior)interior(gablePt,z,.78,0,1.64,1.75,3.8,((s*0.13+t*0.17+side*0.3+zi*0.23)%1+1)%1);
      else b.quad(p(end,.78,z-.82),p(end,.78,z+.82),p(end,2.53,z+.82),p(end,2.53,z-.82),'#314652',.68,2.1);
      b.rod(p(end,.73,z),p(end,2.56,z),.061*k,frame);
      b.rod(p(end,.73,z-.99),p(end,.73,z+.99),.08*k,frame);
      b.rod(p(end,2.56,z-.99),p(end,2.56,z+.99),.08*k,frame);
      b.rod(p(end,3,2.1*z),p(end,5,0),.11*k,frame);
    }
    b.rod(p(end,3,-3),p(end,3,3),.11*k,frame);
    b.rod(p(end,3,0),p(end,5,0),.12*k,frame);
    for(let j=0;j<9;j++) {
      const at=(x,i)=>p(x,5.12-i*.25,side*i*.41);
      b.quad(at(-6.6,j),at(6.6,j),at(6.6,j+1),at(-6.6,j+1),roof,side===1 ? .79 : 1.12,.64);
    }
    for(let i=-6;i<=6;i+=2)b.rod(p(i,0,3*side),p(i,3.12,3*side),.087*k,frame);
    const sidePt=(u,v,d)=>p(u,v,(3.04-d)*side);
    for(let i=-5;i<=5;i+=2) {
      const z=3.04*side;
      if(interior)interior(sidePt,i,.79,0,1.48,1.85,3.4,((s*0.19+t*0.11+side*0.41+i*0.17)%1+1)%1);
      else b.quad(p(i-.74,.79,z),p(i+.74,.79,z),p(i+.74,2.64,z),p(i-.74,2.64,z),'#263944',.76,1.7);
      b.rod(p(i,.79,z),p(i,2.64,z),.055*k,frame);
    }
    b.rod(p(-6.55,2.87,3.68*side),p(6.55,2.87,3.68*side),.09*k,frame);
  }
  b.rod(p(-6.65,5.12,0),p(6.65,5.12,0),.14*k,roof);
}
