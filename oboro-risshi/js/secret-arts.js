import { heroClassOf, peerClassOf } from './gear.js?v=6';

export const SECRET_ART_MATERIAL = 'secretSeal';
export const SECRET_ART_MATERIAL_NAME = '奥義の印';
const cost=1;

const art=(id,classId,branchId,name,description,trigger,effect)=>Object.freeze({
  id,classId,branchId,name,description,trigger,effect:Object.freeze(effect),
});

// Authored upgrade recipes keyed by the earned branch. These values are a
// contract for game-world consumers, not effects executed by the save layer.
export const SECRET_ARTS=Object.freeze({
  assault:art('crimsonSweep','soldier','assault','紅蓮一閃',
    '近接が当たると、周囲の別の敵を最大3体まとめて薙ぐ。紅蓮一閃の追撃は連鎖しない。',
    'melee-hit',{kind:'sweep',cooldown:8,radius:92,targets:3,damageRatio:.70}),
  guard:art('ironBastion','soldier','guard','不動の陣',
    '敵の近接を耐えると、自分と近くの味方最大3人が次の二撃に備える。',
    'survive-melee',{kind:'guard',cooldown:14,radius:105,targets:4,hits:2,damageReduction:.55,duration:5}),
  marksman:art('piercingMoon','archer','marksman','穿月',
    '次の矢は通常よりさらに2体を貫く。奥の敵にも届くが、貫くたびに威力は落ちる。',
    'arrow-release',{kind:'pierce',cooldown:11,bonusPierce:2,pierceDamageRatio:.72}),
  volley:art('craneFan','archer','volley','鶴翼五矢',
    '連射の三矢に外側二矢を足し、最大五矢の扇を放つ。追加の矢は一本ずつ軽い。',
    'arrow-release',{kind:'fan',cooldown:9,extraArrows:2,outerAngle:.26,extraDamageRatio:.65}),
  fury:art('demonCascade','caster','fury','連鎖破魔',
    '符で霊障を破ると破魔が広がり、周囲の別の妖の霊障を最大3体まで削る。人間や体力には及ばない。',
    'ward-break',{kind:'ward-burst',cooldown:10,radius:118,targets:3,wardDamage:26}),
  heal:art('returningSpring','caster','heal','春還り',
    '傷を実際に癒やすと、周囲の別の負傷者を最大3人追加で癒やす。救助や蘇生の代わりにはならない。',
    'ally-healed',{kind:'heal-pulse',cooldown:13,radius:118,targets:3,healRatio:.52,healCap:28}),
  ward:art('eightfoldAegis','caster','ward','八重の結界',
    '結界を張った直後、間合いの中にいる味方最大5人を護り、次の三撃を軽くする。',
    'barrier-placed',{kind:'guard',cooldown:16,radius:130,targets:5,hits:3,damageReduction:.42,duration:6}),
  trap:art('shadowMine','shinobi','trap','影陣',
    '影の札を踏まれると、周囲の別の敵を最大3体まで巻き込む。影陣は別の札を誘爆させない。',
    'shadow-seal-trigger',{kind:'trap-burst',cooldown:10,radius:74,targets:3,damageRatio:.67}),
  bind:art('stillMoon','shinobi','bind','月影縫い',
    '煙や道具で敵を妨害すると、周囲のまだ拘束されていない敵を最大3体まで短く足止めする。',
    'enemy-hindered',{kind:'bind-pulse',cooldown:11,radius:84,targets:3,duration:.95}),
});

function branchRecipe(record,classId) {
  const key=record?.specialization;
  if(typeof key!=='string'||!Object.hasOwn(SECRET_ARTS,key))return null;
  const recipe=SECRET_ARTS[key];
  return recipe.classId===classId?recipe:null;
}

export function activeSecretArt(record,classId) {
  const recipe=branchRecipe(record,classId);
  return recipe&&record.secretArt===recipe.id ? recipe : null;
}

// Merge this in current normalized records; older slots need no migration
// marker, and malformed or cross-branch IDs never become active abilities.
export function normalizeSecretArt(record,classId) {
  const active=activeSecretArt(record,classId);
  return active ? {secretArt:active.id} : {};
}

function targetRecord(save,target) {
  if(!save||typeof save!=='object'||Array.isArray(save))return null;
  if(target?.type==='hero')return {record:save,classId:heroClassOf(save),index:-1};
  const id=target?.peerId;
  if(target?.type!=='peer'||typeof id!=='string'||!id||!Array.isArray(save.roster))return null;
  const i=save.roster.findIndex(peer=>peer?.id===id);
  if(i<0||save.roster.findLastIndex(peer=>peer?.id===id)!==i)return null;
  const record=save.roster[i];
  if(record.isStoryNpc||record.isOfficer)return null;
  return {record,classId:peerClassOf(record),index:i};
}

function materialCount(save) {
  const count=save.materials?.[SECRET_ART_MATERIAL];
  return Number.isSafeInteger(count)&&count>0 ? count : 0;
}

export function secretArtOption(save,target={type:'hero'}) {
  const found=targetRecord(save,target);
  const recipe=found&&branchRecipe(found.record,found.classId);
  if(!recipe)return null;
  const count=materialCount(save),isMastered=found.record.secretArt===recipe.id;
  return {id:recipe.id,classId:recipe.classId,branchId:recipe.branchId,name:recipe.name,
    description:recipe.description,materialId:SECRET_ART_MATERIAL,materialName:SECRET_ART_MATERIAL_NAME,
    required:cost,count,eligible:!isMastered&&count>=cost,isMastered};
}

// A pure, single-save transaction. The caller must commit the returned save via
// the current slot's revision guard, not write materials and roster separately.
export function chooseSecretArt(save,target,id) {
  const found=targetRecord(save,target);
  if(!found)return {ok:false,save,reason:'invalid_target'};
  const option=secretArtOption(save,target);
  if(!option)return {ok:false,save,reason:'branch'};
  if(option.id!==id)return {ok:false,save,reason:'class'};
  if(option.isMastered)return {ok:false,save,reason:'locked'};
  if(!option.eligible)return {ok:false,save,reason:'material'};
  const materials={...save.materials,[SECRET_ART_MATERIAL]:option.count-cost};
  if(found.index<0)return {ok:true,save:{...save,materials,secretArt:id}};
  const roster=save.roster.slice();
  roster[found.index]={...found.record,secretArt:id};
  return {ok:true,save:{...save,materials,roster}};
}

// Pure runtime selector. World supplies the current simulation time and
// the actor-local ready-at time; spend the cooldown only after a real effect.
export function secretArtForTrigger(record,classId,trigger,time,readyAt=0) {
  const recipe=activeSecretArt(record,classId);
  return recipe?.trigger===trigger&&Number.isFinite(time)&&Number.isFinite(readyAt)&&time>=readyAt ? recipe : null;
}
