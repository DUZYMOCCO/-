import {guardPoint, UNDERPASS_BRIDGES} from './railway-grade.js?v=67';

// Sweep a closed section between successive stations. Offset points right,
// looking down local +Z. Use metres for the UVs even on a grade or haunch.
function sweep(quad,b,at,from,to,s,length){
  for(let i=0;i<from.length;i++){
    const j=(i+1)%from.length;
    const a=at(1,...to[i]),c=at(0,...from[i]),d=at(0,...from[j]),e=at(1,...to[j]);
    const u=c.map((v,k)=>v-a[k]),v=d.map((v,k)=>v-c[k]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...n)||1;
    quad(b,a,c,d,e,...n.map(t=>t/len),(s+length)*.4,0,s*.4,Math.hypot(...v)*.4);
  }
}
function rect(x,y,w,h){
  return [[x-w/2,y],[x+w/2,y],[x+w/2,y+h],[x-w/2,y+h]];
}

export function retainingWalls({quad,box,concrete,trim,dark,light,ground}){
  const yaw=UNDERPASS_BRIDGES[0].roadYaw;
  for(const side of [-1,1]){
    const station=s=>{
      const floor=ground(...guardPoint(s,0));
      const upper=[-6,0,6].reduce((sum,k)=>sum+ground(...guardPoint(s+k,side*9)),0)/3;
      const cap=Math.max(floor+.43,upper+.32);
      return {floor,cap};
    };
    let a=station(-156);
    for(let s=-156;s<148;s+=4){
      const b=station(s+4);
      const at=(t,x,y)=>{
        const [px,pz]=guardPoint(s+t*4,side*5.26-x);
        return [px,y,pz];
      };
      const band=(bucket,f)=>sweep(quad,bucket,at,f(a),f(b),s,4);
      band(concrete,p=>rect(0,p.floor-.28,.46,p.cap-p.floor+.28));
      band(trim,p=>rect(0,p.cap,.64,.15));
      band(dark,p=>rect(side*.23,p.floor,.1,.41));
      const post=(bucket,x,y,w,h,d)=>box(bucket,...at(0,x*side,y),w,h,d,yaw);
      post(trim,.239,(a.floor+a.cap)/2,.04,a.cap-a.floor,.066);
      post(light,.266,a.floor+.69,.055,.11,.19);
      if(Math.abs(s)>8){
        post(trim,0,a.cap+.57,.088,1.04,.088);
        for(const dh of [.57,1.04])band(trim,p=>rect(0,p.cap+dh,.073,.065));
      }
      if(s%20===0&&a.cap-a.floor>1.5){
        post(trim,.31,(a.floor+a.cap)/2,.135,a.cap-a.floor,.135);
        for(const h of [a.cap-.3,a.floor+.48])post(dark,.31,h,.17,.08,.18);
      }
      a=b;
    }
  }
}

// Through the road cut the deck bears on individual flanged girders.
// All dimensions are in the rail frame, independent of the crossing angle.
export function steelSpan({box,quad,concrete,steel,trim,dark,light,hazard},b){
  const yaw=b.railYaw,s=Math.sin(yaw),c=Math.cos(yaw);
  const at=(x,y,z)=>[b.x+c*x+s*z,y,b.z-s*x+c*z];
  const beam=(mat,x,y,z,w,h,d,angle=0)=>box(mat,...at(x,y,z),w,h,d,yaw+angle);
  const top=b.bridgeY+.16,low=b.bridgeY-b.girderDepth,L=b.spanHalf+.8;
  beam(concrete,0,top-.14,0,9.32,.25,2*L);
  const bays=Math.ceil(2*L/2.65),step=2*L/bays;
  for(const x of [-4.18,-2.12,0,2.12,4.18]){
    beam(steel,x,(top+low-.24)/2,0,.21,top-low-.24,2*L);
    beam(steel,x,low+.066,0,.69,.132,2*L);
    beam(steel,x,top-.32,0,.58,.13,2*L);
    for(const end of [-1,1]){
      beam(dark,x,low-.09,end*(L-.54),.81,.22,.74);
      beam(concrete,x,low-.38,end*(L-.54),1.05,.4,.97);
    }
  }
  for(let i=0;i<=bays;i++){
    const z=-L+i*step;
    beam(steel,0,low+.58,z,8.46,.56,.15);
    beam(trim,0,low+.28,z,8.46,.067,.32);
    if(i<bays){
      for(const sign of [-1,1])
        beam(steel,sign*1.06,low+.2,z+step/2,.118,.115,Math.hypot(step,2.12),Math.atan2(2.12*sign,step));
    }
    for(const side of [-1,1]){
      beam(steel,side*4.32,(low+top)/2,z,.42,top-low,.12);
      beam(trim,side*4.49,top+.51,z,.08,1.14,.08);
    }
  }
  for(const side of [-1,1]){
    beam(steel,side*4.42,top+.05,0,.57,.18,2*L);
    for(const h of [.56,1.08])beam(trim,side*4.49,top+h,0,.065,.067,2*L);
    beam(trim,side*4.47,low+.59,0,.16,.08,2*L);
    beam(steel,side*4.4,low+.04,0,.39,.116,2*L);
    const edge=side*4.56,half=b.spanHalf;
    const panel=(z,h)=>at(edge,low+h,z*side*half);
    quad(hazard,panel(1,.11),panel(-1,.11),panel(-1,.54),panel(1,.54),side*c,0,-side*s,0,0,half*.68,1);
    for(const z of [-3,3]){
      beam(dark,side*3.15,low+.15,z,.48,.19,1.62);
      beam(light,side*3.15,low+.048,z,.31,.04,1.4);
    }
    beam(trim,side*3.56,low+.22,0,.095,.095,L*2);
  }
}

// Precast twin haunched concrete webs with a maintenance ledge, a drip line,
// panelled acoustic screen and steel coping. Sections meet at segment ends.
export function viaductSection({quad,box,concrete,steel,trim},start,end,yaw,s,length,joints){
  const c=Math.cos(yaw),u=Math.sin(yaw);
  const at=(t,x,y)=>{
    const [a,b,z]=t?end:start;
    const normal=joints?.get(a+','+z);
    if(!normal)return [a+x*c,b+y,z-x*u];
    const dot=normal[0]*c-normal[1]*u;
    if(Math.abs(dot)<.87)return [a+x*c,b+y,z-x*u];
    return [a+x*normal[0]/dot,b+y,z+x*normal[1]/dot];
  };
  function band(mat,shape){sweep(quad,mat,at,shape,shape,s,length)}
  band(concrete,[[-4.54,-.26],[-3.77,-.38],[-3.21,-1.3],[-1.18,-1.3],[-.83,-.48],
    [.83,-.48],[1.18,-1.3],[3.21,-1.3],[3.77,-.38],[4.54,-.26],[4.54,.16],[-4.54,.16]]);
  for(const side of [-1,1]){
    band(concrete,rect(side*4.34,.16,.25,1.55));
    band(steel,rect(side*4.53,-.23,.23,.16));
    band(trim,rect(side*4.34,1.71,.39,.105));
    band(trim,rect(side*4.47,.91,.055,.048));
    band(steel,rect(side*2.18,-1.36,1.81,.065));
    const count=Math.ceil(length/3.25);
    for(let i=0;i<count;i++){
      const p=at(0,side*4.48,.96),d=i*length/count;
      box(trim,p[0]+u*d,p[1]+(end[1]-start[1])*d/length,p[2]+c*d,.15,1.61,.105,yaw);
    }
  }
}

export function pier({quad,box,concrete,steel,trim,hazard},p){
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw),top=p.topY;
  const pt=(x,y,z)=>[p.x+c*x+s*z,y,p.z-s*x+c*z];
  const block=(mat,x,y,z,w,h,d)=>box(mat,...pt(x,y,z),w,h,d,p.yaw);
  const cap=top-.93,foot=p.botY+2.8;
  block(concrete,0,(cap+p.botY)/2,0,2.24,cap-p.botY,1.69);
  block(concrete,0,foot-.44,0,2.78,1.57,2.07);
  block(steel,0,foot+.46,0,2.27,.18,1.72);
  block(concrete,0,top-.58,0,8.32,.72,2.03);
  // Taper the cap back to the column. Include the front and back faces.
  for(const side of [-1,1]){
    const x=side*2.17;
    if(cap-foot>1.2){
      const stripe=(a,h)=>pt(a*side,foot+h,.851*side);
      quad(hazard,stripe(-1.12,.62),stripe(1.12,.62),stripe(1.12,.995),stripe(-1.12,.995),
        s*side,0,c*side,0,0,.87,1);
    }
    // Collector pipe and brackets under the cantilever, plus expansion plates.
    block(trim,side*3.75,top+.22,0,.19,.69,.22);
    block(steel,side*4.57,top+1.32,0,.105,.42,.18);
    block(trim,side*4.55,top+2.24,0,.12,1.59,.16);
    block(steel,x,top-.14,0,1.27,.25,1.27);
    block(trim,x,top-.24,0,1.52,.073,1.48);
    const a=pt(side*1.1,cap-1.02,-side*.85),b=pt(side*3.84,cap,-side*.85);
    const d=pt(side*1.1,cap-1.02,side*.85),e=pt(side*3.84,cap,side*.85);
    quad(concrete,a,b,e,d,side*c*.35,-.937,-side*s*.35,0,0,1.16,.68);
    const f=pt(side*1.1,cap,-side*.85),g=pt(side*1.1,cap,side*.85);
    quad(concrete,a,f,b,b,-side*s,0,-side*c,0,0,.41,1.1);
    quad(concrete,d,e,g,g,side*s,0,side*c,0,0,1.1,.41);
  }
  block(trim,1.22,(cap+foot)/2,.85,.16,cap-foot,.16);
  block(trim,2.54,cap-.08,.85,2.8,.16,.16);
  for(const y of [foot+.7,cap-.26])block(steel,1.22,y,.85,.22,.087,.22);
}

// Miter joints also where adjacent sections are separate GSI polylines.
export function viaductJoints(lines){
  const normals=new Map();
  for(const line of lines)for(let i=1;i<line.length;i++){
    const [x,z]=line[i-1],[u,v]=line[i];
    const l=Math.hypot(u-x,v-z);
    if(l<.01)continue;
    for(const key of [x+','+z,u+','+v]){
      const a=(v-z)/l,b=(x-u)/l,n=normals.get(key);
      if(!n){normals.set(key,[a,b]);continue}
      const dot=n[0]*a+n[1]*b;
      if(Math.abs(dot)<.87)continue;
      const dx=n[0]+Math.sign(dot)*a,dz=n[1]+Math.sign(dot)*b;
      const scale=Math.hypot(dx,dz);
      normals.set(key,[dx/scale,dz/scale]);
    }
  }
  return normals;
}
