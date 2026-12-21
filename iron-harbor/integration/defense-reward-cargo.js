// North Gate awards stay on the vehicle until the player deposits or spends
// them. The award ordinal and its cargo share one workshop save.
const materials=['scrap','shell'];
const MAX_RAID=9999;
const whole=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const empty={raid:0,batch:0,scrap:0,shell:0};
function read(profile){
  const row=profile?.defenseCargo;
  return row&&whole(row.raid,MAX_RAID)&&whole(row.batch,row.raid)&&
    whole(row.scrap,2*MAX_RAID)&&whole(row.shell,MAX_RAID)&&
    (row.batch===0?(row.scrap===0&&row.shell===0):(row.scrap>0||row.shell>0))?row:empty;
}
function spending(kit,row){
  const spent=kit?.defenseCargoSpent;
  return row.batch>0&&spent?.batch===row.batch&&materials.every(k=>whole(spent[k],row[k]))?spent:null;
}
export function remainingDefenseCargo(profile,kit){
  const row=read(profile),spent=spending(kit,row);
  return {scrap:row.scrap-(spent?.scrap??0),shell:row.shell-(spent?.shell??0)};
}
export function rememberDefenseCargo(profile,{raid,materials:award}){
  const row=read(profile);
  if(!whole(raid,MAX_RAID)||!raid)return null;
  if(raid<=row.raid)return profile;
  if(!whole(award?.scrap,2)||!whole(award?.shell,1)||(!award.scrap&&!award.shell))return null;
  return {...profile,revision:profile.revision+1,defenseCargo:{raid,batch:row.batch||raid,
    scrap:row.scrap+award.scrap,shell:row.shell+award.shell}};
}
export function depositDefenseCargo(profile){
  const row=read(profile);
  return row.batch?{...profile,defenseCargo:{...empty,raid:row.raid}}:profile;
}
export function spendDefenseCargo(nextKit,kit,profile,carried,used){
  const row=read(profile),left=remainingDefenseCargo(profile,kit),spent=spending(kit,row);
  // Take fleeting ordinary drops before the saved defence reward. The
  // finished field part and deduction are written together in the kit save.
  const delta=k=>Math.min(left[k],Math.max(0,used[k]-Math.max(0,carried[k]-left[k])));
  const scrap=delta('scrap'),shell=delta('shell');
  if(!scrap&&!shell)return nextKit;
  return {...nextKit,defenseCargoSpent:{batch:row.batch,scrap:(spent?.scrap??0)+scrap,shell:(spent?.shell??0)+shell}};
}
