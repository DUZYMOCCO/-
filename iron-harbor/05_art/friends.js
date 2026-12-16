import {P,PI,TAU,clamp} from './foundry.js';
// Small mesh actors, no simulation. Relative root translation and heading always belong to the game.
export function buildInsect(K,material,coil=false){
  const {Batch,group,xaxis}=K;
  const model=group(coil?'籠電 / ground -Z':'錆掘り / ground -Z');
  const pod=group('息節',model,[0,.77,0]),core=new Batch();
  const mantle=coil?P.hull:P.shell,band=coil?P.steel:P.iron,lamp=coil?P.glow:P.amber;
  core.oval(P.creature,[0,.058,.071],[.487,.46,.83],[-.14,0,0],11,6);
  core.oval(P.dark,[0,.018,-.595],[.39,.34,.338],[.27,0,0],10,6);
  for(let j=0;j<4;j++){
    const z=-.368+j*.3,y=.258+Math.sin(.64+j*.72)*.071;
    core.shell(j===1?band:mantle,[[0,y-.166,z+.211,.474,.208],[0,y+.053,z+.048,.562-.036*j,.235],[0,y+.252,z+.054,.295,.174],[0,y+.302,z+.172,.101,.053]],8,1,.55);
    if(!coil)core.arc(P.edge,[[0,y+.21,z+.03,.099],[0,y+.4,z+.12,.059],[0,y+.51,z+.26,.006]],6);
  }
  core.shell(mantle,[[0,.04,-.895,.193,.139],[0,.23,-.686,.449,.289],[0,.39,-.554,.219,.238]],7,1,.65);
  for(const d of [-1,1]){
    core.oval(P.mesh,[d*.204,.049,-.841],[.172,.135,.11],[0,-d*.39,0],8,4);
    core.oval(lamp,[d*.207,.051,-.932],[.066,.052,.049],[0,-d*.21,d*.32],12,7);
    core.oval(lamp,[d*.343,.083,-.776],[.039,.043,.038],null,6,4);
    core.arc(P.brass,[[d*.305,-.044,-.768,.078],[d*.35,-.181,-.924,.062],[d*.306,-.254,-.985,.049],[d*.232,-.309,-1.042,.033],[d*.146,-.352,-1.116,.005]],7);
    core.arc(P.edge,[[d*.081,.096,-.962,.053],[d*.213,.167,-.896,.079],[d*.309,.19,-.822,.067],[d*.426,.204,-.638,.018]],6);
    core.arc(P.oxide,[[d*.074,.106,-.939,.021],[d*.036,.245,-.799,.027],[d*.084,.337,-.671,.016]],5);
    for(let j=0;j<3;j++){
      const z=-.34+.298*j;
      core.arc(P.edge,[[d*.326,.222,z+.119,.046],[d*.48,.377,z+.05,.057],[d*.301,.525,z+.076,.037],[d*.12,.56,z+.086,.011]],6);
    }
    for(let j=0;j<3;j++)core.arc(P.fang,[[d*(.041+.05*j),-.1,-.906+j*.013,.027],[d*(.043+.042*j),-.179-j*.011,-.938+j*.014,.002]],5);
    core.pipe(P.iron,[d*.1,-.106,-.913],[d*.08,-.172,-.943],.032,.004,5);
    core.arc(P.edge,[[d*.27,.252,-.625,.061],[d*.441,.449,-.529,.049],[d*.501,.585,-.407,.004]],6);
  }
  if(coil){
    const rows=[[0,.522,.327,.047]];
    for(let j=0;j<=21;j++){
      const a=j*.6;rows.push([.104*Math.cos(a),.613+j*.019,.32+.104*Math.sin(a),.021]);
    }
    core.arc(P.brass,rows,5);
    core.oval(P.glow,[.1,1.047,.32],[.069,.088,.069],null,7,5);
    for(const side of [-1,1])core.arc(P.steel,[[side*.29,.249,.386,.129],[side*.571,.5,.569,.123],[side*.649,.599,.965,.008]],6);
  }else{
    core.arc(P.iron,[[0,.04,.563,.127],[0,.169,.995,.105],[.14,.343,1.19,.084],[.267,.553,1.316,.073],[.369,.798,1.297,.013]],7);
    core.arc(P.oxide,[[.144,.382,1.182,.112],[.233,.523,1.287,.092],[.299,.643,1.339,.093]],6);
  }
  core.finish(material,'眼と甲殻',pod);
  const legSets=[];
  for(const phase of [-1,1]){
    const leg=new Batch();
    for(let j=-1;j<=1;j++){
      const d=phase*(j===0?-1:1),z=j*.539,x=coil&&j===1?.95:.79;
      const edge=[d*(x+.192),.1,z*1.38],knee=[d*x,.605+((coil&&j===1)?.4:0),z*1.18];
      const at=[d*.306,.769,z*.732];
      leg.pipe(P.iron,at,knee,.083,.092,8);
      leg.pipe(P.brass,at,[d*(x-.159),knee[1]+.037,z*1.088],.101,.095,8);
      leg.cyl(P.steel,[knee[0]+d*.078,knee[1],knee[2]],.072,.076,xaxis,9);
      leg.cyl(P.nickel,[knee[0]+d*.12,knee[1],knee[2]],.032,.025,xaxis,6);
      leg.cyl(P.brass,knee,.108,.159,xaxis,8);
      leg.arc(band,[[...knee,.105],[d*(x+.088),knee[1]-.169,z*1.25,.118],[...edge,.037]],6);
      leg.arc(P.dark,[[...edge,.061],[d*(x+.259),.034,z*1.419,.035],[d*(x+.263),.009,z*1.477-.125,.007]],6);
      leg.pipe(P.nickel,[d*(x-.052),knee[1]-.084,z*1.16],[edge[0]-.069*d,.235,z*1.29],.028,.017,5);
    }
    legSets.push([phase,leg.finish(material,'三脚 '+phase,model)]);
  }
  function update({time}){
    const u=time*(coil?3.7:2.98)+Number(coil),a=Math.sin(u);
    pod.position.y=.784+.035*a;pod.rotation.z=.031*Math.cos(u);pod.rotation.x=.033*Math.sin(u*1.4);
    for(const [phase,legs] of legSets){
      const v=Math.max(0,phase*Math.sin(2*u));legs.position.y=.047*v;legs.position.z=.055*phase*Math.cos(2*u);
    }
  }
  return {model,update};
}

export function buildFriend(K,material){
  const {Batch,group,xaxis}=K;
  const companion=group('ポンコ / ground -Z'),upper=group('胸部',companion,[0,.723,0]),head=group('頭部',upper,[0,.507,-.032]);
  const cap=new Batch(),face=new Batch(),torso=new Batch();
  cap.rounded(P.ivory,[0,.011,0],[.91,.684,.737],null,[.374,.283,.327],3);
  for(const d of [-1,1]){
    cap.arc(P.edge,[[d*.111,.356,.078,.004],[d*.128,.346,-.094,.005],[d*.163,.296,-.227,.005],[d*.201,.213,-.307,.005]],5);
    cap.arc(P.iron,[[d*.363,.109,-.255,.006],[d*.406,.081,-.199,.007],[d*.462,.058,-.047,.005]],5);
    cap.arc(P.edge,[[d*.355,-.101,-.234,.007],[d*.381,-.106,-.175,.007],[d*.419,-.062,-.133,.004]],5);
    cap.oval(P.iron,[d*.226,.215,-.282],[.021,.021,.016],null,6,4);
    cap.box(P.dark,[d*.154,.259,-.27],[.057,.026,.027],[.67,0,d*.16],.009);
    for(let j=0;j<4;j++){
      const a=j*PI*.5+.3775;
      cap.cyl(P.nickel,[d*.512,-.015+.097*Math.cos(a),.01+.097*Math.sin(a)],.012,.028,xaxis,6);
    }
  }
  cap.rounded(P.iron,[0,-.015,-.284],[.693,.322,.211],null,[.149,.139,.094],2);
  cap.rounded(P.orb,[0,-.019,-.312],[.656,.275,.186],null,[.127,.108,.073],2);
  cap.box(P.red,[0,.176,-.351],[.104,.042,.023],[.39,0,0],.007);
  cap.box(P.blue,[0,.331,.036],[.135,.045,.202],[.049,0,0],.018);
  cap.rounded(P.dark,[0,-.209,-.323],[.115,.025,.035],[-.427,0,0],[.011,.011,.011],1);
  for(const d of [-1,1]){
    face.rounded(P.glow,[.144*d,-.016,-.416],[.047,.146,.032],[0,0,.037*d],[.022,.023,.013],1);
    cap.cyl(P.iron,[.407*d,-.015,.01],.161,.14,xaxis,14);
    cap.cyl(P.blue,[.47*d,-.015,.01],.134,.078,xaxis,14);
    cap.cyl(P.brass,[.519*d,-.015,.01],.076,.035,xaxis,12);
    cap.cyl(P.dark,[.539*d,-.015,.01],.047,.021,xaxis,12);
    cap.box(P.blue,[.225*d,-.196,-.222],[.09,.051,.062],[-.43,d*-.39,0],.016);
    for(let j=0;j<3;j++)cap.cyl(P.iron,[.244*d,.214,.052+j*.048],.018,.138,null,6);
  }
  cap.pipe(P.dark,[-.421,.064,.08],[-.502,.515,.122],.027,.016,7);
  cap.pipe(P.oxide,[-.423,.063,.081],[-.464,.279,.102],.041,.031,7);
  cap.oval(P.amber,[-.503,.514,.121],[.027,.037,.027],null,7,4);
  cap.rounded(P.blue,[0,.201,.281],[.154,.079,.077],[.42,0,0],[.021,.021,.025],1);
  cap.box(P.iron,[0,-.033,.368],[.322,.104,.035],null,.015);
  for(let j=-1;j<=1;j++)cap.box(j===0?P.glow:P.steel,[j*.079,-.033,.388],[.045,.03,.017],null,0);
  for(const sign of [-1,1]){
    cap.arc(P.edge,[[sign*.119,.333,.135,.005],[sign*.159,.269,.228,.005],[sign*.211,.123,.304,.005],[sign*.224,-.055,.325,.005]],5);
    cap.cyl(P.iron,[sign*.218,-.037,.327],.019,.038,[PI/2,0,0],6);
    torso.box(P.iron,[sign*.181,-.016,.317],[.043,.319,.059],null,.012);
  }
  cap.finish(material,'丸耳・単アンテナ',head);
  const eyes=face.finish(material,'合図灯',head,false,false);
  torso.cyl(P.dark,[0,.2,0],.207,.194,null,12);
  torso.rounded(P.ivory,[0,-.026,0],[.631,.447,.439],null,[.114,.155,.12],2);
  torso.rounded(P.blue,[0,-.017,-.187],[.335,.358,.16],[.072,0,0],[.066,.083,.068],1);
  torso.box(P.red,[.212,.019,-.231],[.049,.121,.043],null,.012);
  torso.box(P.ivory,[0,.036,-.273],[.108,.035,.017],null,0);
  torso.box(P.ivory,[-.037,.007,-.277],[.035,.061,.017],null,0);
  torso.box(P.iron,[0,-.251,0],[.459,.133,.344],null,.045);
  torso.box(P.blue,[0,-.017,.227],[.452,.332,.171],null,.048);
  torso.box(P.ochre,[0,-.069,.321],[.28,.044,.042],null,.017);
  torso.box(P.iron,[0,.034,.314],[.278,.097,.041],null,.016);
  for(let j=-2;j<=2;j++)torso.box(P.nickel,[j*.045,.034,.341],[.019,.064,.017],[0,0,.18],0);
  torso.arc(P.oxide,[[-.183,-.072,.322,.018],[-.27,-.091,.286,.024],[-.285,-.211,.167,.019],[-.194,-.273,.113,.019]],6);
  for(const d of [-1,1])torso.cyl(P.iron,[d*.329,.023,0],.158,.12,xaxis,10);
  torso.finish(material,'白青の胴',upper);
  const limbs=[];
  for(const d of [-1,1]){
    const arm=group('腕軸',upper,[d*.405,.053,.031]),leg=group('脚軸',companion,[d*.179,.455,0]);
    const a=new Batch(),b=new Batch();
    a.oval(P.ivory,[d*.039,-.027,0],[.161,.164,.181],null,10,6);
    a.cyl(P.blue,[d*.176,-.026,0],.1,.057,xaxis,10);
    a.cyl(P.brass,[d*.216,-.026,0],.062,.034,xaxis,8);
    a.pipe(P.dark,[d*.053,-.116,0],[d*.079,-.283,-.044],.085);
    a.cyl(P.brass,[d*.087,-.221,-.019],.082,.198,xaxis,9);
    a.rounded(P.ivory,[d*.093,-.323,-.093],[.231,.235,.232],[.29,0,0],[.073,.059,.077],1);
    a.box(P.blue,[d*.146,-.319,-.177],[.107,.146,.098],[.29,0,0],.028);
    for(let j=-1;j<=1;j++)a.box(P.dark,[d*(.102+j*.059),-.465,-.161],[.055,.108,.098],[.22,0,0],.018);
    a.finish(material,'前腕・三指',arm);
    b.cyl(P.dark,[0,-.048,0],.119,.199,null,10);
    b.box(P.ivory,[0,-.151,-.022],[.243,.205,.241],null,.041);
    b.cyl(P.iron,[.073*d,-.188,0],.101,.177,xaxis,10);
    b.cyl(P.brass,[.164*d,-.188,0],.057,.036,xaxis,8);
    b.finish(material,'膝軸',leg);
    const sole=group('足首',leg,[0,-.239,0]),boot=new Batch();
    boot.box(P.dark,[0,-.162,-.041],[.305,.108,.46],null,.035);
    boot.box(P.ivory,[0,-.08,-.04],[.293,.179,.414],null,.069);
    boot.rounded(P.blue,[0,-.076,-.158],[.264,.151,.236],null,[.068,.059,.104],1);
    for(const z of [-.17,.081]){
      boot.cyl(P.iron,[0,-.159,z],.057,.318,xaxis,8);
      boot.cyl(P.brass,[.166*d,-.159,z],.036,.016,xaxis,7);
    }
    boot.finish(material,'大きな靴',sole);
    limbs.push({d,arm,leg,sole});
  }
  let previousTime=null,previousPath=0,pace=0,phase=.78;
  function update({time,speed,alert,companionTravel,companionSeated}){
    if(companionSeated){
      // A fixed seated pose: pelvis on the pad, feet supported. Idle movement is all in the head.
      upper.position.y=.629;upper.rotation.x=.02;
      head.rotation.y=.31+.20*Math.sin(time*1.34);
      head.rotation.z=.024*Math.sin(time*1.91);
      eyes.scale.y=1-.91*Math.pow(Math.max(0,Math.cos(.81+time*1.76)),164);
      for(const {d,arm,leg,sole} of limbs){
        arm.rotation.x=.37;arm.rotation.z=d*.045;
        leg.position.y=.390;leg.rotation.x=1.19;sole.rotation.x=-1.19;
      }
      return;
    }
    const dt=previousTime==null?0:clamp(time-previousTime,0,.12);
    const measured=Number.isFinite(companionTravel);
    const travel=measured?Math.max(0,companionTravel-previousPath):Math.abs(speed)*dt;
    if(dt>0){
      pace+=((travel/dt)-pace)*(1.-Math.exp(-dt*13.7));
      phase=(phase+TAU*Math.min(travel/.628,dt*2.77))%TAU;
    }
    previousTime=time;previousPath=measured?companionTravel:0;
    // Short keyed steps transition to a planted roller stance instead of flickering at road speed.
    const moving=clamp(pace/.8),roll=clamp((pace-1.6)/3.5);
    const stride=Math.cos(phase)*moving*(1.-.83*roll);
    head.rotation.y=alert?-.31:.23*Math.sin(time*1.3);
    head.rotation.z=alert?.14:.04*Math.sin(time*1.91);
    upper.position.y=.723+.009*Math.sin(time*2.4)+.021*Math.abs(stride)-.021*roll;
    upper.rotation.x=-.142*roll;
    eyes.scale.y=alert?1.16:1-.91*Math.pow(Math.max(0,Math.cos(.81+time*1.76)),164);
    for(const {d,arm,leg,sole} of limbs){
      arm.rotation.x=alert&&d===1?1.37+.16*Math.sin(time*5):.12-.29*d*stride;
      arm.rotation.z=d*(.04+(alert&&d===1?.47:0));
      const spin=Math.asin(.657*d*stride),lift=.071*Math.max(0,-d*Math.sin(phase))*moving*(1.-roll);
      leg.rotation.x=spin;sole.rotation.x=-spin;
      leg.position.y=.455-.239*(1.-Math.cos(spin))+lift;
    }
  }
  return {companion,update};
}
