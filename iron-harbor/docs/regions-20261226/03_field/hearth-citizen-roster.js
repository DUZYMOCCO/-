// All six looks are original game-native silhouettes; no imports of likeness or main-cast data.
const spec=(name,h,w,face,hair,pose,skin,hairColor,coat,under,pants,trim)=>Object.freeze({name,h,w,face,hair,pose,skin,hairColor,coat,under,pants,trim});
export const PROFILES=Object.freeze({
 grower:spec('栽培係',1.64,.93,'heart','kerchief','ledger',0xc79573,0x38302a,0x739081,0xa19b73,0x50564a,0x657f96),
 mechanic:spec('整備補助',1.81,1.10,'square','slick','rag',0xae7d59,0x433126,0x6a8490,0x676354,0x495e65,0xc59a68),
 clerk:spec('ギルド受付',1.71,.96,'narrow','knot','clipboard',0xd2a586,0x4e3a33,0x596974,0x89594d,0x5f5852,0x8a6a57),
 cook:spec('共同食堂の調理係',1.59,1.15,'round','waves','bowl',0xbe8a70,0x685d57,0x947961,0xc0a87b,0x5b5654,0x7a5860),
 carrier:spec('生活物資の運び手',1.77,1.02,'long','cap','sack',0x9c724f,0x3a342d,0x766d62,0x887d60,0x4b5756,0x8c986d),
 neighbor:spec('長屋の住人',1.65,.91,'oval','bob','rest',0xc29577,0x403431,0x69746b,0x81a18f,0x564c50,0x966d57)
});
const at=(id,x,z,yaw,y=0)=>Object.freeze({id,x,z,yaw,y});
const rosters=Object.freeze({
 garden:[at('grower',-4.15,-8.27,1.06,.13),at('carrier',3.34,1.1,-.81,.13)],
 garage:[at('mechanic',3.35,4.19,-.54,.018),at('carrier',-3.04,-3.4,1.22,.018)],
 guild:[at('clerk',2.38,-13.35,2.10,4.76)],
 homes:[at('cook',4.15,-2.86,-.83,.018),at('neighbor',-2.18,2.75,.50,.018)],
 annex:[at('neighbor',-2.15,-1.75,1.02,.018),at('carrier',2.35,-4.45,-.83,.018)],
 power:[at('mechanic',2.48,-3.5,-1.28,.018)],
 core:[at('clerk',2.35,-1.25,-1.13,.018)]
});
export function occupants(zone,stage=0){
 if(zone==='annex'&&!stage)return [];
 if(zone==='annex'&&stage===1)return rosters.annex.slice(0,1);
 return (rosters[zone]||[]).slice();
}
export const STANCE=Object.freeze({'rest':[-.02,.06,0,.02],ledger:[-.03,.02,0,-.03],rag:[-.08,.17,.038,.0],clipboard:[-.04,.11,0,.02],bowl:[.01,.04,.0,.04],sack:[-.11,.08,-.02,.04]});
export function verifyOccupants(list){
 const errors=[],variations=new Set();
 for(const a of list){
  const p=PROFILES[a.id];if(!p){errors.push('unknown:'+a.id);continue;}
  if(![a.x,a.y,a.z,a.yaw,p.h,p.w].every(Number.isFinite)||p.h<1.48||p.h>1.94||p.w<.78||p.w>1.22)errors.push('dimensions:'+a.id);
  const distinct=[p.face,p.hair,p.coat,p.under].join('/');
  if(variations.has(distinct))errors.push('duplicate-look:'+a.id);
  variations.add(distinct);
 }
 for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
  const a=list[i],b=list[j];if(Math.abs(a.y-b.y)<1 && Math.hypot(a.x-b.x,a.z-b.z)<.84)errors.push('overlap:'+a.id+'/'+b.id);
 }
 return errors;
}
