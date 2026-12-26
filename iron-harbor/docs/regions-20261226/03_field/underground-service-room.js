// The cistern's short optional service spur. Coordinates are local to the
// underground scene; no field marker, cargo, or persistent flag is created.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const easing=t=>{const u=clamp(t,0,1);return u*u*(3-2*u)};
export const SERVICE_Z=-43.2, SERVICE_END=8.1;
const bankX=-1.12;
export const SERVICE_RANGE=Object.freeze([-45.9,-39.8]);
export const SERVICE_NOTE='古い導水図。余白に「水辺に、途中で切れた橋。まだ残っているだろうか。」';
export const serviceFork=z=>z>=SERVICE_RANGE[0]&&z<=SERVICE_RANGE[1];
export const canReadServiceMap=room=>!!room&&room.depth>=6.95;
export const serviceReveal=z=>easing((-z-33)/7)*(1-easing((-z-44)/5.6));

export function startServiceRoom(z){
  return serviceFork(z)?{junction:z,depth:0}:null;
}
export function walkServiceRoom(room,drive,dt){
  const next=clamp(room.depth-drive*3.55*dt,0,SERVICE_END);
  return next===0&&drive>0?null:{...room,depth:next};
}
export function serviceRoomPosition(room){
  return {x:bankX-room.depth,z:room.junction+(SERVICE_Z-room.junction)*easing(room.depth/4),
    blend:easing(room.depth/2.9)};
}

export function buildServiceRoom(b,floorAt){
  const z=SERVICE_Z,y=floorAt(z)+.015;
  const cement=0x5c5a4f,side=0x4b5044,edge=0x727a68,iron=0x3c4440,
    oxid=0x855239,amber=0xcba660,dark=0x343d35;
  const room=(col,x,h,d,w,t,l,...rot)=>b.box(col,x,y+h,z+d,w,t,l,...rot);
  // Connected walkway and real walls around a 2.16m opening.
  for(let i=0;i<6;i++)room(i%2?0x64665a:0x5b6055,-2-i*.64,.016,0,.635,.16,2.76);
  room(cement,-8.73,.015,0,7.12,.22,6.29);
  for(const d of [-3.04,3.04]){
    room(side,-8.75,1.52,d,7.05,3.25,.28);
    room(iron,-8.75,.17,d*.935,7.02,.31,.16);
  }
  room(0x5c5b4b,-12.19,1.57,0,.35,3.25,6.14);
  room(0x585b50,-8.7,3.195,0,7.32,.31,6.48);
  room(oxid,-5.28,2.84,0,.33,.28,6.19);
  for(const d of [-2.11,2.11]){
    room(cement,-5.37,1.56,d,.30,3.21,2.04);
    room(edge,-5.16,.12,d,.15,.24,2.0);
  }
  room(edge,-5.3,2.58,0,.41,.34,2.21);
  for(const d of [-1.12,1.12]){
    room(iron,-5.11,1.28,d,.45,2.52,.16);
    room(oxid,-4.9,.46,d,.07,.26,.13);
  }
  // Weathered brass bars and amber lamp identify this deliberate passage,
  // separately from the cold water-lit pipework on its right.
  room(iron,-4.99,2.20,0,.16,.21,.63);
  room(0xffd083,-4.894,2.15,0,.031,.11,.49);
  room(oxid,-4.94,2.64,.45,.07,.27,.25);
  for(let i=0;i<5;i++)room(amber,-4.87,2.653,.352+i*.046,.03,.045,.018);
  for(let i=0;i<4;i++)room(i%2?dark:amber,-4.72,.108,-.69+i*.46,.30,.045,.203);
  // Workbench, aging schematic and two clipped route markings on the paper.
  room(iron,-10.88,.70,0,.92,.083,2.24);
  room(oxid,-10.88,.76,0,1.02,.087,2.34);
  for(const d of [-.92,.92]){
    room(iron,-10.73,.355,d,.055,.68,.09);
    room(dark,-11.20,.355,d,.06,.68,.09);
  }
  room(0xe6c58c,-10.76,.811,.07,.625,.035,.87,0,.23,0);
  // A fragment from a waterworks drawing, not a runnable map or an arrow to a
  // location. Its only recognizable landmark is the interrupted bridge deck.
  const a=.23,c=Math.cos(a),s=Math.sin(a);
  const point=(x,z,h)=>[-10.76+x*c+z*s,y+h,SERVICE_Z+.07-x*s+z*c];
  const ink=(color,x1,z1,x2,z2,width,h=.839)=>{
    const d=Math.hypot(x2-x1,z2-z1);
    const sx=(z2-z1)*width/(2*d),sz=-(x2-x1)*width/(2*d);
    b.face(color,0,point(x1-sx,z1-sz,h),point(x1+sx,z1+sz,h),
      point(x2+sx,z2+sz,h),point(x2-sx,z2-sz,h));
  };
  // Blue-green wash and uneven ink banks. Deliberately cropped on both ends.
  const flow=[[-.30,-.074,.102],[-.235,-.102,.117],[-.14,-.075,.124],[-.046,.009,.107],
    [.058,.048,.113],[.174,.016,.120],[.297,.078,.104]];
  for(let i=1;i<flow.length;i++){
    const [x0,z0,w0]=flow[i-1],[x1,z1,w1]=flow[i];
    b.face(i%3===0?0x88a7a1:0x94afa6,0,point(x0,z0-w0,.833),point(x0,z0+w0,.833),
      point(x1,z1+w1,.833),point(x1,z1-w1,.833));
    for(const side of [-1,1]){
      ink(side===1?0x607c73:0x66877f,x0,z0+side*w0,x1,z1+side*w1,side===1?.011:.014);
    }
  }
  // Two spans of a bridge; the uninked gap remains as a visible break in
  // both deck lines. There is no destination pin or compass.
  for(const [lo,hi] of [[-.297,-.029],[.089,.302]]){
    for(const x of [-.014,.052])ink(0x765943,x,lo,x,hi,.019,.844);
    for(let j=0;j<4;j++){
      const z=lo+.023+(hi-lo-.046)*j/3;
      ink(0x87654b,-.036,z,.071,z+.004,.014,.846);
    }
  }
  // Dry pen scuffs and a wrinkled fold, subdued compared with the water and deck.
  for(const [x,z,t] of [[-.21,.208,1],[-.17,.214,.84],[-.135,.235,.53],[.182,-.275,.78],[.222,-.263,.56]]){
    ink(0xa2865b,x,z,x+.024*t,z+.089*t,.009,.840);
  }
  ink(0xc6b07a,-.29,.347,.286,.302,.007,.838);
  room(amber,-11.66,1.9,0,.12,.29,.37);
  room(0xefb870,-11.57,1.84,0,.046,.10,.29);
  // Dark crate and two fittings stay off the walkable strip.
  room(oxid,-10.92,.33,-2.25,.81,.58,.64);
  room(side,-10.91,.64,-2.25,.87,.10,.67);
  room(0x8f835f,-11.98,2.35,1.04,.14,.13,3.43);
  room(oxid,-7.13,2.39,-2.80,3.53,.109,.13);
  room(iron,-7.45,2.39,-2.80,.20,.203,.23);
}
