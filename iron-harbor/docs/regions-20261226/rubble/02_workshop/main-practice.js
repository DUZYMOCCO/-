const MILESTONES=Object.freeze([0,6,15,30,55,90]);
export const MAX_MAIN_PRACTICE=MILESTONES.at(-1);
export const validMainPractice=n=>n===undefined||Number.isInteger(n)&&n>=0&&n<=MAX_MAIN_PRACTICE;
export function mainPractice(n){
  const hits=validMainPractice(n)?n??0:0;
  const rank=MILESTONES.findLastIndex(x=>x<=hits);
  return {hits,rank,next:MILESTONES[rank+1]??null,bonus:rank*3,multiplier:1+rank*.03};
}
export function addMainPractice(state,hits){
  const before=mainPractice(state.mainPractice).hits;
  if(!Number.isInteger(hits)||hits<=0||before>=MAX_MAIN_PRACTICE||state.revision>=Number.MAX_SAFE_INTEGER)return state;
  return {...state,mainPractice:Math.min(MAX_MAIN_PRACTICE,before+hits),revision:state.revision+1};
}
