import {RELAY} from './linebox.js';
import {mapPlaceName} from './map-surface.js';
// Route notes and workshop deliveries, shared by the field menu and adventure.
export const SURVEY_KEY='iron-harbor:survey:v1';
export const ROUTES=Object.freeze({
  timber:Object.freeze({name:'モク', good:'防水樹脂', terrain:'林道', note:'西の林道。製材所の端材を持ち帰り、継ぎ板の装甲に。', material:'scrap', amount:2}),
  tide:Object.freeze({name:'シオ', good:'結晶塩', terrain:'干潟', note:'東の干潟。工房が塩の荷と一緒に採った鉄殻を分けてくれる。浅瀬は渡り車が得意。', material:'shell', amount:1}),
  steam:Object.freeze({name:'ユゲ', good:'耐熱管', terrain:'雪道', note:'北西の雪道。蒸気井で取り外した古い管から、導線束を取り分ける。', material:'coil', amount:1}),
});
const entries=Object.entries(ROUTES);
export const SURVEY_STATUS=Object.freeze(['未訪問','訪問済み','納品済み']);
// Map pins distinguish survey states by glyph and text, not colour alone.
export function surveyMarkerInfo(marker,stamp=0){
  const rank=[0,1,2].includes(stamp)?stamp:0;
  const known=Object.hasOwn(ROUTES,marker.id);
  const glyph=rank===2?'✓ ':rank===1?'◎ ':marker.type==='ruin'?'◇ ':marker.type==='town'?'● ':'';
  const name=mapPlaceName(marker);
  return {
    label:glyph+name,
    status:SURVEY_STATUS[rank],
    subtitle:known?ROUTES[marker.id].terrain+' · '+SURVEY_STATUS[rank]:'',
    ariaLabel:known?marker.name+'、'+ROUTES[marker.id].terrain+'、'+SURVEY_STATUS[rank]:marker.name,
  };
}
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
