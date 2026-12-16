import {RELAY} from './linebox.js';
// Route notes and workshop deliveries, shared by the field menu and adventure.
export const SURVEY_KEY='iron-harbor:survey:v1';
export const ROUTES=Object.freeze({
  timber:Object.freeze({name:'樹皮市', good:'防水樹脂', terrain:'林道', note:'西の林道。製材所の端材を持ち帰り、継ぎ板の装甲に。', material:'scrap', amount:2}),
  tide:Object.freeze({name:'潮敷', good:'結晶塩', terrain:'干潟', note:'東の干潟。工房が塩の荷と一緒に採った鉄殻を分けてくれる。浅瀬は渡り車が得意。', material:'shell', amount:1}),
  steam:Object.freeze({name:'湯煙峠', good:'耐熱管', terrain:'雪道', note:'北西の雪道。蒸気井で取り外した古い管から、導線束を取り分ける。', material:'coil', amount:1}),
});
const entries=Object.entries(ROUTES);
export function readSurvey(storage){
  try{
    const saved=JSON.parse(storage?.getItem(SURVEY_KEY)??'null');
    return Object.fromEntries(entries.map(([id])=>[id,
      saved?.version===1&&[1,2].includes(saved?.stamps?.[id])?saved.stamps[id]:0]));
  }catch{return Object.fromEntries(entries.map(([id])=>[id,0]));}
}
export function stampSurvey(stamps,id,rank,storage){
  if(!Object.hasOwn(ROUTES,id)||![1,2].includes(rank)||stamps[id]>=rank)return false;
  stamps[id]=rank;
  try{storage?.setItem(SURVEY_KEY,JSON.stringify({version:1,stamps}));}catch{}
  return true;
}
export function townSupplies(goods){
  const rows=entries.flatMap(([id,row])=>Object.hasOwn(goods??{},row.good)&&goods[row.good]>0
    ?[{id,material:row.material,amount:row.amount}]:[]);
  // A cache is cargo, NOT a fourth town; stampSurvey ignores non-route ids.
  if(Object.hasOwn(goods??{},RELAY.good)&&goods[RELAY.good]===1)
    rows.push({id:RELAY.id,material:'coil',amount:1});
  return rows;
}
