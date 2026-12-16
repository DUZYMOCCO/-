import {fastTravelReasons} from './fast-travel.js';
import {ENGINE_TYPES,RECIPES} from '../02_workshop/workshop.js';

export function fastTravelNote(reason,p){
  const standard=fastTravelReasons[reason]||'訪問済みの拠点間を移動。積荷と耐久はそのまま。';
  if(reason!=='overload'||!p||
    ![p.mass,p.capacity,p.overload,p.engineMass].every(Number.isSafeInteger)||
    p.overload<=0||p.engineMass<0||p.mass-p.capacity!==p.overload)return standard;

  // These are installed equipment weights, not cargo or the workshop's fitting cap.
  const head='高速移動不可（過積載）：装備 '+p.mass+'／走行目安 '+p.capacity+'。あと '+p.overload+' 軽くする。';
  const engine=ENGINE_TYPES[p.engine];
  if(engine&&p.engineMass-ENGINE_TYPES.stock.mass>=p.overload)
    return head+' 工房で'+engine.label+'を標準機に替えれば解除。';
  const armor=RECIPES[p.armor],lighter=Math.max(0,p.capacity-p.engineMass);
  if(armor&&p.capacity>=p.engineMass)
    return head+' 工房で'+armor.label+'を外すか、重さ '+lighter+' 以下に交換。';
  return head+' 工房で装備を軽くしてください。';
}
