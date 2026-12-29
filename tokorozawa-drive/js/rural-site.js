// 下富・広域計画 0570-007 / 017。ゲーム内の演出用モデルであり、現地の作物を示す地図ではない。
// 地元座標は s が進行方向、t が車の右。地形・道路の元データには書き戻さない。
export const SITE = {
  x: 2985.25, z: -238.75, yaw: Math.atan2(454.5, 609.7),
  first: -155, last: 158, seed: 223054,
  // 中心線を city-roads/c2_-1, c3_-1 の5m道路から採取。歩道なし、左右に路肩を確保。
  axis: [[-195.5,-.10],[-172.9,-.10],[-127.5,-.54],[-69.4,-.70],[-23.8,-.60],
    [36.93,-.60],[55.41,-.29],[83.85,-.79],[159.89,-.74],[212.21,-.65]],
  rails: [[-136,18,1],[44,132,-1]],
  // [始点, 終点, 道路の側, 畝を振る向き]
  tea: [[-154, -60, 1, .26], [-57, 33, 1, -.28], [37, 150, -1, .27]],
  // [始点, 終点, 道路の側, 奥行き終端]
  rice: [[-151, -93, -1, 38], [-92, -26, -1, 32], [-25, 32, -1, 44],
    [37, 90, 1, 39], [91, 146, 1, 34]],
  groves: [[-73,-49],[-31,-45],[-10,-57],[27,-62],[89,55],[98,48],[143,-61],[-90,68]],
  trees: [[-129,-6.3,13,1],[-104,4.8,8,3],[-94,4.9,9,3],[-61,4.81,10,1],
    [-21,-4.1,9,3],[31,6,13,0],[32,12,10,1],[35,-5.5,9,1],[87,4.6,13,3],[93,5,11,3],
    [121,-4.84,12,1],[129,-4.9,10,1],[-58,-45,9,3],[-61,-47,10,3],[-17,-49,9,3]],
  farms: [[-26,-40,1.08,'#4d6470'],[-10,-51,1.25,'#9f4731'],[-84,-48,.94,'#5d6b74'],
    [68,49,1.1,'#465567'],[86,54,1.35,'#924330'],[99,49,.76,'#414651']],
  mill: [-44, -39],
};
export function world(s, t, site=SITE) {
  const dx = Math.sin(site.yaw), dz = Math.cos(site.yaw);
  return { x: site.x + s * dx - t * dz, z: site.z + s * dz + t * dx };
}

export function centre(s, {axis}=SITE) {
  for (let i = 1; i < axis.length; i++) {
    const [a, y] = axis[i - 1], [b, z] = axis[i];
    if (s <= b) return y + (z - y) * Math.max(0, (s - a) / (b - a));
  }
  return axis.at(-1)[1];
}

export const RURAL_START = { ...world(-112, -1.2), yaw: SITE.yaw };
export function localGround(ground, site=SITE) {
  return (s, t) => {
    const { x, z } = world(s, t, site);
    return ground(x, z);
  };
}

// Reflect the cluster in one gently tilted plane fitted to the grade, even when seen from a low car.
export function waterPlane(h, site=SITE) {
  const arm = Math.min(-site.first, site.last) - 13;
  const grade = (h(arm, 0) - h(-arm, 0)) / (arm * 2);
  const cross = (h(0, 36) - h(0, -36)) / 72;
  const base = h(0, 0) - .024;
  return { grade, cross, base, level: (s, t) => base + grade * s + cross * t };
}

export function randomStream(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
}
