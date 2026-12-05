import {createBase,buildBase,beginDefense,advanceDefense,reliefHp} from './base.mjs';
import {createSurvival,craft,scavenge} from './survival.mjs';
import {createTrapState,placeTrap} from './traps.mjs?v=4';
import {createVehicleState,craftVehicle} from './vehicles.mjs?v=4';
import {createArsenal,craftMelee,craftGun,unlockTech,canCraftTrap,canCraftVehicle,upgradeWeapon,GUN_RECIPES} from './arsenal.mjs?v=24';
import {createEncounterState} from './encounters.mjs?v=7';
import {createGadgetState,craftGadget} from './gadgets.mjs?v=7';
import {createKnifeState,craftThrowable,selectThrowable} from './throwing_knife.mjs?v=1';
import {createRefineryState,refineMaterial} from './refinery.mjs?v=10';
import {createMeleeArtsState,craftArrows,selectArrow,sharpenWeapon} from './melee_arts.mjs?v=10';
import {createBlueprintState,rollBlueprintDrop} from './blueprints.mjs?v=77';
import {createGrowthState} from './growth.mjs?v=13';
import {createArmorState,craftArmor,unequipArmor,ARMOR_DEFS,ARMOR_SLOTS} from './armor.mjs?v=14';
import {createShelterState,upgradeShelter,restAtShelter,stepShelter,isOfficialBase} from './shelter.mjs?v=17';
import {createStructureState,placeStructure,useLivingStation,hasNearbyStructure} from './structures.mjs?v=19';
import {createChatterState} from './chatter.mjs?v=21';
import {createHousesState,executeTrade} from './houses.mjs?v=40';
import {createMeleeComboState} from './melee_combos.mjs?v=33';
import {planMapSites} from './world_scale.mjs?v=34';
import {CLAN_IDS,CLAN_DEFS} from './factions.mjs?v=7';
import {EXTENDED_CLANS} from './clan_looks.mjs?v=13';
import {pickHumanWeapon} from './humans.mjs?v=57';
import {collideCircle,meleeStats,WEAPONS} from '../../zombie-tps/js/rules.js?v=86';
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function createField(map,savedGrowth=null){
 // 屋内物資は廃墟4棟＋路傍ランドマーク（待合所・詰所）で同じルールを使う。
 const ruins=(Array.isArray(map?.ruins)?map.ruins:[]).map(r=>({...r,loot:r.loot.map((p,i)=>({
  ...p, taken:false, ready:0, treasure:i===r.loot.length-1,
 }))}));
 const roadsideLoot=(map?.roadsideLandmarks??[]).map(b=>({...b,loot:b.loot.map(p=>({...p}))}));
 return {
  sites:sites(map),
  stock:{...createSurvival(),parts:0,fuel:0,smokes:0,knives:0,shurikens:0,kunais:0,gunpowder:0,steel:0,spring:0,explosive:0,food:2,hunger:100},
  arsenal:createArsenal(),
  armor:createArmorState(),
  growth:createGrowthState(savedGrowth),
  growthDirty:false,
  refinery:createRefineryState(),
  meleeArts:createMeleeArtsState(),
  meleeCombo:createMeleeComboState(),
  blueprints:createBlueprintState(),
  shelter:createShelterState(),
  structures:createStructureState(),
  chatter:createChatterState(),
  houses:createHousesState(map),
  // 中に入って探索できる廃墟ビルの屋内物資（frontier のみ）
  ruins,
  roadsideLandmarks:roadsideLoot,
  lootBuildings:ruins.concat(roadsideLoot),
  nearbyHouse:null,
  mealSpeedMul:1,
  hungerSpeedMul:1,
  nearWarmth:false,
  base:createBase(),
  baseBuilt:false,
  traps:createTrapState(),
  vehicles:createVehicleState(),
  clanFavor:createClanFavor(),
  weaponDrops:[],
  encounters:createEncounterState(),
  gadgets:createGadgetState(),
  knives:createKnifeState(),
  skirmishCount:0,
  inSmoke:false,
  stance:'stand',
  sneaking:false,
  stealthTarget:null,
  stealthKills:0,
  alertedCount:0,
  defending:false,
  held:0,
  kills:0,
  time:0,
  reason:'',
  message:'手にあるのは木の棒だけ。スニークや探索で物資を集め、1から武装しよう。'
 };
}
export function act(f,g,id,bonus=null){
 if(f.reason)return false;
 if(id.startsWith('tech:')){return unlockTech(f.arsenal,f.stock,id.slice(5));}
 if(id.startsWith('armor:')){return craftArmor(f.armor,f.stock,id.slice(6),f.arsenal.unlockedTech);}
 if(id.startsWith('unequip:')){return unequipArmor(f.armor,id.slice(8));}
 if(id.startsWith('melee:')){return craftMelee(f.arsenal,f.stock,id.slice(6));}
 if(id.startsWith('gun:')){return craftGun(f.arsenal,f.stock,id.slice(4));}
 if(id.startsWith('upgrade:')){return upgradeWeapon(f.arsenal,f.stock,id.slice(8),bonus);}
 if(id.startsWith('throw_craft:')){
  const kind=id.slice(12);
  return craftThrowable(f.stock,kind)&&selectThrowable(f.knives,kind);
 }
 if(id.startsWith('throw_sel:'))return selectThrowable(f.knives,id.slice(10));
 if(id.startsWith('gadget:')){return craftGadget(f.gadgets,f.stock,id.slice(7));}
 if(id.startsWith('refine:')){
  const rid=id.slice(7), ok=refineMaterial(f.refinery,f.stock,rid,1);
  if(ok&&bonus?.yieldBonus>0)f.stock[rid]=(f.stock[rid]||0)+bonus.yieldBonus;
  return ok;
 }
 if(id.startsWith('arrow_craft:')){return craftArrows(f.meleeArts,f.stock,id.slice(12));}
 if(id.startsWith('arrow_sel:')){return selectArrow(f.meleeArts,id.slice(10));}
 if(id==='sharpen'){
  if(hasNearbyStructure(f.structures,g.pos,'workbench',5)){
   f.meleeArts.durability=100;f.meleeArts.sharpenT=35;return true;
  }
  return sharpenWeapon(f.meleeArts,f.stock);
 }
 if(id.startsWith('struct:')){
  const yaw=g.yaw||0;
  const x=g.pos.x-Math.sin(yaw)*2.8, z=g.pos.z-Math.cos(yaw)*2.8;
  return Boolean(placeStructure(f.structures,f.stock,id.slice(7),x,z,yaw));
 }
 if(id.startsWith('trade:')){return Boolean(executeTrade(f.stock,id.slice(6)));}
 if(id.startsWith('living:')){
  const res=useLivingStation(f.structures,f.stock,g.pos,id.slice(7));
  if(!res.ok){if(res.message)f.message=res.message;return false;}
  g.hp=Math.min(g.maxHp,g.hp+(res.heal||0));
  f.stock.infection=Math.max(0,f.stock.infection-(res.infectReduce||0));
  if(res.hungerRestore>0)f.stock.hunger=Math.min(100,(f.stock.hunger??100)+res.hungerRestore);
  f.message=res.message;
  return true;
 }
 if(id.startsWith('trap:')){
  const trapId=id.slice(5);
  if(!canCraftTrap(f.arsenal,trapId))return false;
  const yaw=g.yaw||0;
  const x=g.pos.x-Math.sin(yaw)*2.2, z=g.pos.z-Math.cos(yaw)*2.2;
  return Boolean(placeTrap(f.traps,f.stock,trapId,x,z));
 }
 if(id.startsWith('vehicle:')){
  const vehId=id.slice(8);
  if(!canCraftVehicle(f.arsenal,vehId))return false;
  const yaw=g.yaw||0;
  const x=g.pos.x-Math.sin(yaw)*3.6, z=g.pos.z-Math.cos(yaw)*3.6;
  return Boolean(craftVehicle(f.vehicles,f.stock,vehId,x,z));
 }
 if(id==='shelter_upgrade'){
  if(f.shelter.level>0 && distance(f.shelter,g.pos)>5)return false;
  const res=upgradeShelter(f.shelter,f.stock,g.pos.x,g.pos.z);
  if(!res)return false;
  f.sites[0]={id:'home',name:res.name,x:f.shelter.x,z:f.shelter.z};
  f.baseBuilt=isOfficialBase(f.shelter);
  if(res.baseHpBonus>0){f.base.maxHp=100+res.baseHpBonus;f.base.hp=Math.min(f.base.maxHp,f.base.hp+res.baseHpBonus);}
  return true;
 }
 if(id==='shelter_rest'){
  if(f.shelter.level<=0 || distance(f.shelter,g.pos)>4.5)return false;
  const r=restAtShelter(f.shelter);
  if(!r.rested)return false;
  g.hp=Math.min(g.maxHp,g.hp+r.heal);
  f.stock.infection=Math.max(0,f.stock.infection-r.infectReduce);
  f.stock.hunger=Math.min(100,(f.stock.hunger??100)+15);
  return true;
 }
 if(id==='use_meds'){
  if((f.stock.meds||0)<1)return false;
  if(!(f.stock.infection>0 || g.hp<g.maxHp))return false;
  f.stock.meds-=1;
  f.stock.infection=Math.max(0,(f.stock.infection||0)-40);
  g.hp=Math.min(g.maxHp,g.hp+10);
  f.message='薬を飲んだ（感染-40%・HP+10）';
  return true;
 }
 if(id==='eat_food'){
  if((f.stock.food||0)<1)return false;
  if(!((f.stock.hunger??100)<100 || g.hp<g.maxHp))return false;
  f.stock.food-=1;
  f.stock.hunger=Math.min(100,(f.stock.hunger??100)+45);
  g.hp=Math.min(g.maxHp,g.hp+12);
  f.message='非常食を食べた（満腹+45%・HP+12）';
  return true;
 }
 if(['wall','infirmary','raid'].includes(id)){
  if(distance(f.sites[0],g.pos)>4 || f.defending)return false;
  if(id==='raid'){beginDefense(f.base,f.held+1);f.defending=true;return true;}
  const ok=buildBase(f.base,f.stock,id);
  if(ok)f.baseBuilt=true;
  return ok;
 }
 if(id==='medkit' && g.hp>=g.maxHp && !((f.stock.infection||0)>0))return false;
 if(!craft(f.stock,id))return false;
 if(id==='medkit'){
  g.hp=Math.min(g.maxHp,g.hp+35);
  f.stock.infection=Math.max(0,(f.stock.infection||0)-15);
 }
 return true;
}

// ---- ノックアウトした人間の治療・仲間化 ----
// ゾンビ以外の人間は致命傷でも即死しない（ステルス／爆発／炎／車両のみ即死）。
// 倒れると KO 状態になり、KO_SECONDS 秒で消滅する。その間に治療すると起き上がり、
// クランの友好度が上がる。ごく低確率で仲間になる。
export const KO_SECONDS = 15;
export const KO_HP_FRACTION = 0.3;
export const TREAT_COST_MEDS = 1;
export const TREAT_WAKE_HP_FRACTION = 0.35;
export const CLAN_FAVOR_PER_TREAT = 10;
export const CLAN_FRIENDLY_AT = 50;
export const COMPANION_JOIN_CHANCE = 0.03;
export const COMPANION_MAX = 3;

export function createClanFavor() {
  return Object.fromEntries(CLAN_IDS.map((id) => [id, 0]));
}

export function companionsOf(g) {
  return (g?.zombies || []).filter((z) => z.companion && z.alive !== false);
}

function companionSeed(z) {
  let h = 0;
  for (const ch of String(z?.id || '')) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return Math.abs(h) || 1;
}

/** 仲間の所持品・装備。主人公と同じ形（素材在庫＋武器袋＋装備スロット）を持つ。 */
export function createCompanionData(z) {
  const weapon = z.weaponId || pickHumanWeapon(z.variant, companionSeed(z));
  return {
    level: 1, xp: 0, infection: 0, atkCd: 0, healCd: 0,
    baseMaxHp: z.maxHp || 100,
    inv: { meds: 2, food: 1, scrap: 0, cloth: 0, parts: 0, fuel: 0, gunpowder: 0, steel: 0, spring: 0, explosive: 0 },
    bag: [weapon],
    equip: { melee: weapon, gun: null, armor: { head: null, body: null, cloak: null, legs: null } },
  };
}

export function joinCompanion(z) {
  if (!z || z.companion) return false;
  z.companion = createCompanionData(z);
  z.weaponId = z.companion.equip.melee;
  z.faction = 'ally';
  z.alerted = false; z.aware = 0; z.smokeT = 0;
  return true;
}

/** 落ちている武器（敵の武器ドロップ）。主人公と仲間が拾える。 */
export function spawnWeaponDrop(f, weapon, x, z, yaw = 0) {
  if (!f || !weapon || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const drop = { id: `wd${(f.dropSeq = (f.dropSeq || 0) + 1)}`, weapon, x, z, yaw: Number.isFinite(yaw) ? yaw : 0 };
  (f.weaponDrops = f.weaponDrops || []).push(drop);
  return drop;
}

export function companionArmorTotals(z) {
  const armor = z?.companion?.equip?.armor || {};
  let defense = 0, resist = 0, hpBonus = 0;
  for (const slot of ARMOR_SLOTS) {
    const def = armor[slot] ? ARMOR_DEFS[armor[slot]] : null;
    if (!def) continue;
    defense += def.defense || 0;
    resist += def.infectResist || 0;
    hpBonus += def.hpBonus || 0;
  }
  return { defense, resist: Math.max(0, Math.min(0.8, resist)), hpBonus };
}

/** 倒れた人間を治療する。薬×1を消費し（仲間は無料）、友好度を上げ、低確率で仲間化する。 */
export function treatHuman(f, g, z, rng = Math.random) {
  if (!f || !z || z.alive === false || !(z.ko > 0)) return { ok: false, message: '治療できる相手がいない' };
  const cost = z.companion ? 0 : TREAT_COST_MEDS;
  if (cost && (f.stock.meds || 0) < cost) return { ok: false, message: '薬が足りない' };
  if (cost) f.stock.meds -= cost;
  const clan = z.clan || null;
  let favorNow = null, favorCrossed = false;
  if (clan) {
    f.clanFavor = f.clanFavor || createClanFavor();
    const before = f.clanFavor[clan] || 0;
    favorNow = Math.min(100, before + CLAN_FAVOR_PER_TREAT);
    f.clanFavor[clan] = favorNow;
    favorCrossed = before < CLAN_FRIENDLY_AT && favorNow >= CLAN_FRIENDLY_AT;
  }
  z.ko = 0; z.koHp = 0; z.painState = null; z.down = 0; z.downT0 = 0; z.stagger = 0;
  z.hp = Math.max(1, Math.round((z.maxHp || 100) * TREAT_WAKE_HP_FRACTION));
  z.alerted = false; z.aware = 0; z.smokeT = 0.25;
  let joined = false;
  if (!z.companion) {
    let roll = Number(rng());
    if (!Number.isFinite(roll)) roll = 1;
    if (companionsOf(g).length < COMPANION_MAX && roll < COMPANION_JOIN_CHANCE) joined = joinCompanion(z);
  }
  return { ok: true, joined, clan, clanName: clan ? (CLAN_DEFS[clan]?.name || EXTENDED_CLANS[clan]?.name || null) : null, favorNow, favorCrossed };
}

export function companionDamage(z) {
  const c = z?.companion;
  if (!c) return 0;
  const base = meleeStats(c.equip?.melee || 'stick', 1).dmg || 8;
  return Math.round(base * (1 + 0.12 * ((c.level || 1) - 1)) * 10) / 10;
}

export function companionGunDamage(z) {
  const c = z?.companion;
  const gun = c?.equip?.gun;
  if (!gun) return 0;
  const def = GUN_RECIPES[gun];
  const w = def ? WEAPONS[def.engineId] : null;
  if (!w) return 0;
  return (w.dmg || 0) * (def.dmgScale ?? 1) * (1 + 0.1 * ((c.level || 1) - 1));
}

/** 近接武器の強さ比較用（Lv1基本値）。拾った武器を装備すべきか判定する。 */
export function meleeWeaponPower(id) {
  return meleeStats(id, 1).dmg || 0;
}

export function gainCompanionXp(z, amount) {
  const c = z?.companion;
  if (!c || !(amount > 0)) return false;
  c.xp = (c.xp || 0) + amount;
  let leveled = false;
  while (c.xp >= 100 * c.level) {
    c.xp -= 100 * c.level;
    c.level += 1;
    leveled = true;
    z.maxHp = Math.round((c.baseMaxHp || z.maxHp || 100) * (1 + 0.15 * (c.level - 1)));
    z.hp = Math.min(z.maxHp, (z.hp || 0) + Math.round(z.maxHp * 0.25));

  }
  return leveled;
}

/** ゾンビからの被弾（game.hurtAlly から呼ばれる）。HP切れか感染100で死亡する。 */
export function hurtCompanion(f, z, dmg) {
  if (!z?.companion || z.alive === false || (z.ko || 0) > 0) return false;
  const c = z.companion;
  const totals = companionArmorTotals(z);
  z.hp -= dmg * Math.max(0.35, 1 - totals.defense * 0.03);
  c.infection = Math.min(100, (c.infection || 0) + 6 * (1 - totals.resist));
  const diedByInfection = c.infection >= 100;
  if (z.hp <= 0 || diedByInfection) {
    z.alive = false; z.deadT = 0; z.poofed = false;
    if (f) spawnWeaponDrop(f, c.equip?.melee || 'stick', z.x, z.z, z.yaw);
    z.climb = null; z.slam = null; z.charge = null; z.leap = null; z.scream = 0;
    if (f) f.message = diedByInfection ? '仲間が感染で倒れた…' : '仲間を失った…';
    return true;
  }
  return false;
}

/** 仲間の自律行動: 主人公のように自分の所持品で自己治療し、落ちている武器を拾って装備し、
 *  銃装備なら距離を保って撃ち、素手側なら近寄って殴り、スニーク時は離れて静かに同行する。 */
export function stepCompanions(f, g, dt) {
  const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if (!step || !g?.zombies) return;
  const px = g.pos?.x, pz = g.pos?.z;
  if (!Number.isFinite(px) || !Number.isFinite(pz)) return;
  const sneaking = Boolean(f.sneaking);
  const lineClear = typeof g.nav?.lineClear === 'function'
    ? (ax, az, bx, bz) => g.nav.lineClear(ax, 0.6, az, bx, 0.6, bz) : () => true;

  const nearestHostile = (z, maxD) => {
    let best = null, bd = maxD;
    for (const o of g.zombies) {
      if (o === z || o.alive === false || o.companion || (o.ko || 0) > 0) continue;
      if (o.faction === 'human' || o.faction === 'ally') continue;
      const d = Math.hypot(o.x - z.x, o.z - z.z);
      if (d < bd) { bd = d; best = o; }
    }
    return { target: best, dist: bd };
  };

  const moveToward = (z, tx, tz, speed) => {
    const dx = tx - z.x, dz = tz - z.z, dist = Math.hypot(dx, dz);
    if (dist < 1e-4) return dist;
    const ux = dx / dist, uz = dz / dist;
    const mv = Math.min(speed * step, dist); // 目標点を通り過ぎない
    const col = collideCircle(z.x + ux * mv, z.z + uz * mv, 0.3, z.y || 0, g.zCol);
    z.x = col.x; z.z = col.z;
    z.yaw = Math.atan2(-ux, -uz);
    return dist;
  };

  for (const z of g.zombies) {
    if (!z.companion || z.alive === false || (z.ko || 0) > 0) continue;
    const c = z.companion;
    c.atkCd = Math.max(0, (c.atkCd || 0) - step);
    c.healCd = Math.max(0, (c.healCd || 0) - step);

    // 自己治療: 体力低下か感染が進んだら自分の薬を使う。薬が無ければ食料で応急。
    const hpFrac = (z.maxHp || 100) > 0 ? (z.hp || 0) / z.maxHp : 1;
    if (c.healCd <= 0 && ((c.inv?.meds || 0) > 0) && (hpFrac < 0.45 || (c.infection || 0) >= 30)) {
      c.inv.meds -= 1; c.healCd = 8;
      z.hp = Math.min(z.maxHp, (z.hp || 0) + Math.round(z.maxHp * 0.35));
      c.infection = Math.max(0, (c.infection || 0) - 40);
    } else if (c.healCd <= 0 && (c.inv?.food || 0) > 0 && hpFrac < 0.35) {
      c.inv.food -= 1; c.healCd = 8;
      z.hp = Math.min(z.maxHp, (z.hp || 0) + Math.round(z.maxHp * 0.18));
    }

    const gunDmg = c.equip?.gun ? companionGunDamage(z) : 0;
    const { target, dist: td } = nearestHostile(z, 16);

    // 銃装備: 射程内なら距離を保って撃つ（視線が通る時だけ）
    if (target && gunDmg > 0) {
      z.yaw = Math.atan2(-(target.x - z.x), -(target.z - z.z));
      const see = lineClear(z.x, z.z, target.x, target.z);
      if (see) {
        z.state = 'attack';
        if (td > 9) moveToward(z, target.x, target.z, 3.4);
        else if (td < 3.5) moveToward(z, z.x - (target.x - z.x), z.z - (target.z - z.z), 1.6);
        if (c.atkCd <= 0 && td < 13) {
          c.atkCd = 1.4;
          const killed = g.hitZombie(target, gunDmg, false,
            { x: target.x, y: (target.y || 0) + 0.9, z: target.z },
            { x: target.x - z.x, y: 0, z: target.z - z.z },
            { cause: 'gun', quiet: true, knock: 1 });
          if (killed) gainCompanionXp(z, 30);
        }
        continue;
      }
      // 見えなければ近づく（下の追随/接近へ落とす）
    }

    // 近接: 隣の敵を殴る
    if (target && td < 2.0) {
      z.state = 'attack';
      z.yaw = Math.atan2(-(target.x - z.x), -(target.z - z.z));
      if (c.atkCd <= 0) {
        c.atkCd = 1.0;
        const killed = g.hitZombie(target, companionDamage(z), false,
          { x: target.x, y: (target.y || 0) + 0.9, z: target.z },
          { x: target.x - z.x, y: 0, z: target.z - z.z },
          { cause: 'melee', melee: true, quiet: true, knock: 2 });
        if (killed) gainCompanionXp(z, 30);
      }
      continue;
    }

    // 落ちている武器: 今の装備より強ければ拾いに行く（隣に敵がいない時だけ）
    let pickup = null, pd = Infinity;
    for (const d of f.weaponDrops || []) {
      if (d.taken) continue;
      const dist = Math.hypot(d.x - z.x, d.z - z.z);
      if (dist < pd) { pd = dist; pickup = d; }
    }
    if (pickup && pd < 14 && meleeWeaponPower(pickup.weapon) > meleeWeaponPower(c.equip?.melee || 'stick')) {
      const takePickup = () => {
        pickup.taken = true;
        if (!c.bag.includes(pickup.weapon)) c.bag.push(pickup.weapon);
        c.equip.melee = pickup.weapon;
        z.weaponId = pickup.weapon;
        if (f) f.message = `${z.displayName || '仲間'}が${pickup.weapon}を拾って装備した`;
      };
      if (pd < 0.9) {
        takePickup();
      } else {
        moveToward(z, pickup.x, pickup.z, sneaking ? 2.4 : 4.2);
        z.state = 'walk';
        if (Math.hypot(pickup.x - z.x, pickup.z - z.z) < 0.9) takePickup();
      }
      continue;
    }

    // 追随（スニーク時は離れて静かに）
    const want = sneaking ? 3.2 : 2.0;
    const dx = px - z.x, dz = pz - z.z, dist = Math.hypot(dx, dz);
    if (dist <= want) { z.state = 'idle'; continue; }
    const speed = dist > 14 ? 9 : sneaking ? 2.4 : 4.6;
    moveToward(z, px, pz, speed);
    z.state = 'walk';
  }
  // 拾われた武器ドロップは除去する
  if (f.weaponDrops?.some((d) => d.taken)) f.weaponDrops = f.weaponDrops.filter((d) => !d.taken);
}

export function stepField(f,g,dt,rng=Math.random){
 if(f.reason)return; f.time+=dt;
 stepShelter(f.shelter,dt);
 if(f.stock.infection>=100){f.reason='感染が限界に達した';return;}
 // 満腹度：時間で減る。満たされていれば元気ボーナス、尽きると足が重くHPが削れる（急死はしない）
 const stepHunger=Math.max(0,dt);
 const hunger=Math.max(0,Math.min(100,(f.stock.hunger??100)-stepHunger*0.22));
 f.stock.hunger=hunger;
 f.hungerSpeedMul=hunger>=70?1.05:hunger<=0?0.85:1;
 if(hunger<=0 && Number.isFinite(g.hp)){
  const starveDps=g.hp<=5?0.4:1.2;
  g.hp=Math.max(1,g.hp-starveDps*stepHunger);
 }
 const kills=Math.max(0,g.kills-f.kills); f.kills=g.kills;
 if(!g.hitZombie){for(let n=0;n<kills;n++)f.message=scavenge(f.stock,rng);}
 for(const s of f.sites.slice(1)){
  const near=distance(s,g.pos)<3;
  if(near && !s.inside && !(s.ready>f.time)){
   s.ready=f.time+45;
   f.stock.parts=(f.stock.parts||0)+2;
   f.stock.fuel=(f.stock.fuel||0)+1;
   // 通常探索でも缶詰など非常食がまれに出る
   const foodGain=rng()<0.34?1+(rng()<0.3?1:0):0;
   if(foodGain)f.stock.food=(f.stock.food||0)+foodGain;
   const bp=rollBlueprintDrop(f.blueprints,'loot',rng);
   if(bp.duplicate){f.stock.parts+=bp.bonusParts;f.stock.scrap+=bp.bonusScrap;}
   f.message=s.name+'：'+scavenge(f.stock,rng)+(bp.blueprint?`＋${bp.label}`:'＋部品2・燃料1')+(foodGain?`＋食料${foodGain}`:'');
  }
  s.inside=near;
 }
 // 屋内探索ポイント。同じ高さにいるときだけ拾える（下の階からは届かない）
 for(const ruin of f.lootBuildings){
  for(const p of ruin.loot){
   if(!p||p.taken||p.ready>f.time)continue;
   if(Math.abs((g.pos.y||0)-p.y)>1.6)continue;
   if(distance(p,g.pos)>(p.radius??2.6))continue;
   // 路肩の建物は屋内矩形の内側でしか回収できない（外から壁越しに拾わせない）。
   if(p.indoorOnly){
    const {x0,x1,z0,z1}=ruin.interior;
    if(g.pos.x<x0||g.pos.x>x1||g.pos.z<z0||g.pos.z>z1)continue;
   }
   p.ready=f.time+150;
   if(p.treasure){
    p.taken=true;
    f.stock.parts+=5;
    f.stock.meds+=2;
    const bp=rollBlueprintDrop(f.blueprints,'ruinTreasure',rng);
    f.stock.parts+=bp.bonusParts;
    f.stock.scrap+=bp.bonusScrap;
    const reward=`${bp.blueprint?bp.blueprint.name:bp.label} ＋ 部品5・薬品2`;
    f.message=`${ruin.name}・隠し物資箱（${p.label}）：${reward}`;
    g.hud?.banner?.('隠し物資箱を発見！',reward,{zr:true});
    continue;
   }
   f.stock.parts=(f.stock.parts||0)+2;
   f.stock.scrap=(f.stock.scrap||0)+3;
   f.stock.meds=(f.stock.meds||0)+1;
   // 廃墟コンビニ（store）は非常食が豊富。それ以外も確率で食料が出る
   const isStore=/store|conven|コンビニ/i.test(`${ruin.kind||''} ${ruin.id||''} ${ruin.name||''}`);
   const foodGain=isStore?2:(rng()<0.4?1:0);
   if(foodGain)f.stock.food=(f.stock.food||0)+foodGain;
   const bp=rollBlueprintDrop(f.blueprints,'loot',rng);
   if(bp.duplicate){f.stock.parts+=bp.bonusParts;f.stock.scrap+=bp.bonusScrap;}
   f.message=`${ruin.name}の${p.label}：部品2・鉄くず3・薬品1${foodGain?`・食料${foodGain}`:''}${bp.blueprint?`＋${bp.label}`:''}`;
  }
 }
 if(!f.defending)return;
 const home=f.sites[0],threat=g.zombies.filter(z=>z.alive && distance(z,home)<15).length;
 const localKills=distance(g.pos,home)<15?kills:0;
 if(!threat && !localKills)return;
 const result=advanceDefense(f.base,dt,threat,localKills);
 if(result==='lost'||f.base.hp<=0){f.defending=false;f.reason='無線拠点が陥落した';}
 else if(result==='held'){f.defending=false;f.held++;g.hp=Math.min(g.maxHp,g.hp+reliefHp(f.base));f.message='襲撃をしのいだ！ 探索を続けよう。';}
}
export function sites(map){
 // 広いマップは世界の端々へ。狭い従来マップは今までどおりの近場リング。
 if((map?.half??44)>=90) return planMapSites(map);
 return [{id:'home',name:'無線拠点',x:map.playerStart.x,z:map.playerStart.z},
 {id:'north',name:'北通りの倉庫',x:0,z:-24}, {id:'west',name:'西の資材置場',x:-24,z:0},
 {id:'east',name:'東の配送所',x:24,z:24}];
}
