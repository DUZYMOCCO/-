// Architectural connections, not a second save domain.
export const ROOMS=Object.freeze({
 crossing:{name:'旧水路の辻',sub:'水耕庭園の外廊下',description:'水路を渡る鉄の渡り廊下',links:['homes','garage','lake','core','garden']},
 homes:{name:'段々長屋と共同食堂',sub:'住人の区画',description:'作業着を干す段々長屋',links:['crossing','annex','power']},
 annex:{name:'居住拡張区',sub:'受け入れ予定の旧坑道',links:['homes']},
 garage:{name:'共同ガレージ',sub:'旧地下貨物ヤード',links:['crossing','guild','bench','ramp']},
 guild:{name:'ハンターギルド',sub:'車庫を望む中二階',links:['garage']},
 ramp:{name:'旧搬入口',sub:'車両専用坂道',links:['garage']},
 power:{name:'動力区画',sub:'古い発電機室',links:['homes','core']},
 core:{name:'基幹区画',sub:'給水・換気・配電',description:'水門とポンプを監視する中枢',links:['power','crossing']},
 lake:{name:'地底湖の岸',sub:'水源の桟橋',links:['crossing','sea']},
 hall:{name:'灯の広間',external:true},
 garden:{name:'水耕庭園へ',external:true},
 bench:{name:'少年の工房',external:true},
 sea:{name:'水没洞',external:true}
});
export function annexStage(n=0){return Number.isFinite(n)&&n>=1?(n>=8?2:1):0}
export function passage(from,to,arrival={}){if(!ROOMS[from]?.links?.includes(to))return {ok:false,reason:'この区画から直接は行けない。'};
 if(to==='sea')return arrival.deepDive===true?{ok:false,reason:'水没洞の先は、まだこの試作の外。'}:{ok:false,reason:'この先は水没洞。遠方の地上で潜航技術を得る必要がある。'};
 return {ok:true,external:!!ROOMS[to].external,to};
}
