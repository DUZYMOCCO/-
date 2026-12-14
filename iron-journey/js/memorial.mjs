export const monument={id:-2,x:2.5,z:-6.65}

export function heirlooms(s,person){
 const entries=[]
 const add=(item,holder)=>{
  if(item&&(item.from===person.i||item.lineage?.includes(person.i)))entries.push({item,holder})
 }
 for(const item of s.legacy)add(item,null)
 for(const holder of [...s.party,...s.reserve])for(const item of holder.gear)add(item,holder)
 return entries
}
export function remembrance(s,p,btn){
 const items=heirlooms(s,p)
 const links=items.map(({item,holder})=>{
  const label=(item.type?'防具':'武器')+' T'+item.tier
  return holder?btn('member-'+holder.i,'形見の持ち主',null,label+'　'+holder.name):'<p>'+label+'　形見として保管中</p>'
 }).join('')
 return '<p>'+p.joined+'日目に入隊。'+p.day+'日目、'+p.place+'にて戦死。</p>'+
  (links?'<h3>形見の行方</h3>'+links:'')+
  '<div>'+btn('dead','追悼録',null,'追悼録へ')+btn('v-see:-2','追悼碑',null,'追悼碑を訪ねる')+'</div>'
}
export function drawMonument(put,t){
 const {x,z}=monument
 const stone=0x96887b,edge=0xe2cda7,gold=0xffc44f
 const block=(c,y,w,h,d,front=0)=>put('box',c,x,y,z+front,w,h,d)
 block(stone,.14,3,.27,1.9)
 block(edge,.35,2.58,.16,1.58)
 block(stone,.57,2.36,.3,1.38)
 block(0x60656a,1.86,1.8,2.36,.78)
 block(edge,1.87,1.55,2.04,.06,.41)
 block(0x384956,1.87,1.4,1.9,.05,.46)
 block(edge,3.08,2.06,.19,1.02)
 put('cone',stone,x,3.43,z,1.93,.62,1.12,0,Math.PI/4)
 put('gem',gold,x,3.82,z,.42,.71,.42)
 put('gem',gold,x,2.45,z+.54,.37,.55,.12)
 for(const side of [-1,1]){
  for(let j=0;j<4;j++)put('gem',gold,x+side*(.19+j*.09),2.31+j*.05,z+.54,.2,.092,.09,0,0,.58*side)
  put('log',stone,x+side*1.13,.91,z+.22,.46,.63,.46)
  put('log',gold,x+side*1.13,1.24,z+.22,.58,.1,.58)
  put('gem',0xff9529,x+side*1.13,1.51,z+.22,.33,.59+.1*Math.sin(t*7+side),.33)
 }

 for(let i=0;i<24;i++){
  const a=i*2.4
  put('stone',0x547637,x+1.62*Math.cos(a),.26,z+.99*Math.sin(a),.54,.49,.44)
  put('gem',i%3?0xffefdd:0xff9342,x+1.63*Math.cos(a),.54,z+Math.sin(a),.23,.32,.23)
 }
}
