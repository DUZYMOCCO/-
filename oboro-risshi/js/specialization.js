import { heroClassOf, peerClassOf } from './gear.js?v=6';

// Class-up IDs are also the IDs of the authored branch poses. Field art never grants a class-up.
const branch = (id, classId, name, progressLabel, required, description) =>
  Object.freeze({ id, classId, name, progressLabel, required, description });

export const SPECIALIZATIONS = Object.freeze({
  assault: branch('assault', 'soldier', '攻撃型', '近接で傷を与えた敵', 12, '近接が当たると周囲に追撃の薙ぎ払い。正面の集団に切り込む型。'),
  guard: branch('guard', 'soldier', '防御型', '耐えた敵の近接攻撃', 8, '近接を当てると自分とそばの味方に、次の一撃を軽くする護りを張る。'),
  marksman: branch('marksman', 'archer', '狙撃型', '遠い間合いで矢を当てた敵', 10, '引き絞りは長いが、射程が伸びて矢が敵を貫く。縦に並んだ相手に強い。'),
  volley: branch('volley', 'archer', '中距離連射型', '中距離で矢を当てた敵', 12, '三本の矢を扇状に素早く放つ。一本ずつは軽く、射程も短い。'),
  fury: branch('fury', 'caster', '攻撃型', '符で霊障を削った敵', 10, '霊障を符で削ると、隣の妖へ破魔の光が伝う。人間には伝わらない。'),
  heal: branch('heal', 'caster', '回復型', '傷を癒やした・符で援護した味方', 8, '結界や符で負傷者を援護すると、近くの負傷者にも回復が伝う。満タンは対象外。'),
  ward: branch('ward', 'caster', '支援型', '結界で鼓舞した味方・霊障を破った敵', 8, '結界や破魔から味方へ護りが伝い、次の二撃を軽くする。'),
  trap: branch('trap', 'shinobi', '攻撃罠型', '煙や罠で止めた敵', 12, '煙歩やマキビシに影の札を仕込み、踏んだ敵を一度だけ傷つける。'),
  bind: branch('bind', 'shinobi', '足止め型', '煙や道具で妨害した敵', 12, '煙の間合いが広がり、投げ道具でも敵の足を止める。追撃は仲間に任せる型。'),
});
const byClass = Object.fromEntries(['soldier','archer','caster','shinobi'].map(id =>
  [id, Object.values(SPECIALIZATIONS).filter(def => def.classId === id)]));
export const MAX_CLASS_UP_CREDIT_PER_BATTLE = 6;

export function specializationOf(record, classId) {
  const key=record?.specialization;
  return typeof key==='string' && Object.hasOwn(SPECIALIZATIONS,key) && SPECIALIZATIONS[key].classId===classId ? key : null;
}

function bounded(value, max) {
  return typeof value==='number' && Number.isFinite(value) ? Math.min(max,Math.max(0,Math.floor(value))) : 0;
}

export function normalizeSpecializationProgress(raw, classId) {
  const result={};
  for (const def of byClass[classId] || []) {
    const n=bounded(raw?.[def.id],def.required);
    if(n) result[def.id]=n;
  }
  return result;
}

export function normalizeSpecialization(record, classId) {
  const specialization=specializationOf(record,classId);
  const specializationProgress=normalizeSpecializationProgress(record?.specializationProgress,classId);
  return {
    ...(specialization ? {specialization} : {}),
    ...(Object.keys(specializationProgress).length ? {specializationProgress} : {}),
  };
}

export function settleSpecializationProgress(record, classId, earned) {
  const specializationProgress=normalizeSpecializationProgress(record?.specializationProgress,classId);
  for(const def of byClass[classId] || []) {
    const n=bounded(earned?.[def.id],MAX_CLASS_UP_CREDIT_PER_BATTLE);
    if(n) specializationProgress[def.id]=Math.min(def.required,(specializationProgress[def.id] || 0)+n);
  }
  return Object.keys(specializationProgress).length ? {specializationProgress} : {};
}

function targetRecord(save, target) {
  if (!save || !target) return null;
  if(target.type==='hero')return {record:save,classId:heroClassOf(save)};
  if(target.type!=='peer'||typeof target.peerId!=='string'||!Array.isArray(save.roster))return null;
  const record=save.roster.find(peer=>peer?.id===target.peerId);
  return record ? {record,classId:peerClassOf(record)} : null;
}

export function specializationOptions(save, target={type:'hero'}) {
  const found=targetRecord(save,target);
  if(!found)return [];
  const {record,classId}=found, selected=specializationOf(record,classId);
  const progress=normalizeSpecializationProgress(record.specializationProgress,classId);
  return (byClass[classId] || []).map(def=>{
    const value=progress[def.id] || 0;
    return {...def, progress:value, selected:selected===def.id, locked:selected!==null && selected!==def.id,
      eligible:selected===null && value>=def.required};
  });
}

export function chooseSpecialization(save, target, branchId) {
  const found=targetRecord(save,target);
  if(!found)return {ok:false,save,reason:'invalid_target'};
  const option=specializationOptions(save,target).find(o=>o.id===branchId);
  if(!option)return {ok:false,save,reason:'class'};
  if(option.selected||option.locked)return {ok:false,save,reason:'locked'};
  if(!option.eligible)return {ok:false,save,reason:'ineligible'};
  const next={...found.record,specialization:branchId};
  return {ok:true,save:target.type==='hero'?next:{...save,roster:save.roster.map(peer=>peer===found.record?next:peer)}};
}

export function creditSpecialization(actor, id, eventId) {
  if(!actor?.specializationTraining||eventId==null||(actor.hp??0)<=0||
    SPECIALIZATIONS[id]?.classId!==actor.specializationClass) return false;
  const hits=(actor.specializationTraining[id] ??= new Set());
  if(hits.size>=MAX_CLASS_UP_CREDIT_PER_BATTLE||hits.has(eventId)) return false;
  hits.add(eventId);
  return true;
}

export function earnedSpecializations(actor) {
  return Object.fromEntries(Object.entries(actor?.specializationTraining || {}).map(([id,hits])=>[id,hits.size]));
}

export function specializedPrimary(primary, id) {
  if (primary?.type==='arrow'&&id==='marksman') return {...primary, range:primary.range*1.55,speed:primary.speed*1.18,windup:primary.windup+.15,cooldown:primary.cooldown+.29};
  if (primary?.type==='arrow'&&id==='volley') return {...primary,range:primary.range*.78,cooldown:primary.cooldown*.76};
  return primary;
}
