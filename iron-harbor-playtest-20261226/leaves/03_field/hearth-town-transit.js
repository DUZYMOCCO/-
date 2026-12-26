//町内の徒歩移動のみ。通常のフィールド移動や区画間の物理接続とは別。
import {ROOMS} from './hearth-town-routes.js';

const LANDINGS=Object.freeze([
 ['garden','水耕庭園','暮らし'],
 ['hall','灯の広間','暮らし'],
 ['crossing','旧水路の辻','暮らし'],
 ['homes','長屋・共同食堂','暮らし'],
 ['annex','居住拡張区','暮らし'],
 ['garage','共同ガレージ','ハンター'],
 ['guild','ハンターギルド','ハンター'],
 ['bench','少年の工房','ハンター'],
 ['ramp','旧搬入口','ハンター'],
 ['lake','地底湖の岸','水源・設備'],
 ['power','動力区画','水源・設備'],
 ['core','基幹区画','水源・設備'],
].map(([id,label,group])=>Object.freeze({id,label,group})));

export function townLandings(current){
 return LANDINGS.map(stop=>({...stop,current:stop.id===current}));
}

export function townTransit(from,to){
 if(!LANDINGS.some(stop=>stop.id===from))return {ok:false,reason:'町内でのみ利用できる。'};
 if(!LANDINGS.some(stop=>stop.id===to)||!Object.hasOwn(ROOMS,to))return {ok:false,reason:'町内の区画を選んでください。'};
 if(from===to)return {ok:false,reason:'ここが現在地。'};
 return {ok:true,external:!!ROOMS[to].external,to};
}