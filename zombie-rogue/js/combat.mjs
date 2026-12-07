import {hordeCap} from './survival.mjs';
import {MONSTER_DEFS, rollMonsterKind, rollLoot, chainExplosion} from './monsters.mjs?v=5';
import {HUMAN_DEFS, shouldSpawnHuman, rollHumanKind, rollHumanLoot, pickHumanWeapon} from './humans.mjs?v=57';
import {CLAN_DEFS, rollClan} from './factions.mjs?v=7';
import {EXTENDED_CLANS, rollExtendedClan, rollHumanLook} from './clan_looks.mjs?v=13';
import {armorTotals} from './armor.mjs?v=14';
import {resolveParry} from './melee_arts.mjs?v=10';
import {rollBlueprintDrop} from './blueprints.mjs?v=77';
import {tickSurvival} from './survival.mjs';
import {createDeathAnim, stepDeathAnim} from './death_anim.mjs?v=58';
import {gainXp, growthBonuses, weaponMasteryKey} from './growth.mjs?v=13';
import {activeRangedDef, currentTier} from './arsenal.mjs?v=24';
import {alertNoise, STEALTH_CFG} from './stealth.mjs?v=64';
import {WORLD_SCALE} from './world_scale.mjs?v=34';
import {applyHitReaction, downedDamageMultiplier, consumeLandingDust, stepKnockbackFriction} from './hit_reaction.mjs?v=86';
import {sayChatter, pickChatterLine} from './chatter.mjs?v=97';
import {createZoneSpawnState, pollZoneSpawns, nightActiveEnemyCap, zoneCenter, ZONE_SIZE, ZONE_HALF, MIN_PLAYER_DIST, LOAD_RADIUS as ZONE_LOAD_RADIUS} from './zone_spawn.mjs?v=106';
import {KO_SECONDS, KO_HP_FRACTION, hurtCompanion, spawnWeaponDrop} from './field.mjs?v=79';

const DESPAWN_DIST = 54;
// 生存敵のノックバック初速上限（m/s）。重みのある手応えにするため通常は 2.0、爆風のみ 3.4。
const MAX_ALIVE_KNOCK = Object.freeze({ normal: 2.0, blast: 3.4 });
// ゾーン読み込み連動スポーン：同時数上限と、上限で置けなかった予定の保持数。
const ZONE_MAX_ACTIVE = 8;
const ZONE_PENDING_LIMIT = 24;

export function pickRandomSpawn(game, anchor, minDist, maxDist, avoid = null, avoidDist = 0, rng = Math.random) {
  const half = (game.map?.half ?? game.half ?? 44) - 3;
  const cells = game.nav?.openCells?.(half);
  if (cells && cells.length) {
    for (let i = 0; i < 28; i++) {
      const cell = cells[Math.floor(rng() * cells.length)];
      const x = cell[0], z = cell[1], y = cell[2] || 0;
      const d = Math.hypot(x - anchor.x, z - anchor.z);
      if (d < minDist || d > maxDist) continue;
      if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < avoidDist) continue;
      return { x, z, y };
    }
  }
  for (let i = 0; i < 24; i++) {
    const a = rng() * Math.PI * 2;
    const d = minDist + rng() * Math.max(1, maxDist - minDist);
    const x = anchor.x + Math.cos(a) * d;
    const z = anchor.z + Math.sin(a) * d;
    if (Math.abs(x) > half || Math.abs(z) > half) continue;
    if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < avoidDist) continue;
    if (game.nav?.free && !game.nav.free(x, 0, z)) continue;
    return { x, z, y: 0 };
  }
  return game.pickSpawn ? game.pickSpawn() : { x: anchor.x + minDist, z: anchor.z, y: 0 };
}

// ゾーン抽選済みの座標を、通行可能な地点へ寄せる（ゾーン内座標を優先）。
// 安全が確認できない場合は null を返し、その敵は湧かせない（壁の中ポップ防止）。
export function pickZonePoint(game, spawn, rng = Math.random) {
  if (!spawn) return null;
  const limit = Math.max(0, (game.map?.half ?? game.half ?? 44) - 3);
  const px = game.pos?.x ?? 0;
  const pz = game.pos?.z ?? 0;
  const isFree = (x, z) => (typeof game.nav?.free === 'function' ? Boolean(game.nav.free(x, 0, z)) : true);
  const inMap = (x, z) => Math.abs(x) <= limit && Math.abs(z) <= limit;
  if (inMap(spawn.x, spawn.z) && isFree(spawn.x, spawn.z)) return { x: spawn.x, z: spawn.z, y: 0 };

  const [zx, zz] = String(spawn.zoneKey ?? '0,0').split(',').map(Number);
  const center = zoneCenter(Number.isFinite(zx) ? zx : 0, Number.isFinite(zz) ? zz : 0);
  for (let i = 0; i < 16; i++) {
    const x = center.x + (rng() * 2 - 1) * ZONE_HALF;
    const z = center.z + (rng() * 2 - 1) * ZONE_HALF;
    if (!inMap(x, z) || !isFree(x, z)) continue;
    if (Math.hypot(x - px, z - pz) < MIN_PLAYER_DIST) continue;
    return { x, z, y: 0 };
  }
  return null;
}

function applyVariant(z, variantId, charVisuals = null) {
  const def = MONSTER_DEFS[variantId] || MONSTER_DEFS.walker;
  charVisuals?.clearAttached?.(z.model);
  z.faction = 'zombie';
  z.clan = null;
  z.look = null;
  z.variant = def.id;
  z.displayName = def.name;
  z.visionMul = 1;
  z.alerted = false;
  z.aware = 0;
  z.unseenT = 0;
  z.hp = Math.max(1, Math.round((z.hp || 40) * def.hpMul));
  z.maxHp = z.hp;
  z.speed = (z.speed || 2.4) * def.speedMul;
  // 投げ技・組み手モーションの体格破綻を防ぐため、巨大スケールは上限 1.08 へ抑える
  z.scale = Math.min(1.08, (z.scale || 1) * def.scaleMul);
  z.model?.root?.scale?.setScalar?.(z.scale);
  if (z.model?.eyes) z.model.eyes.visible = true;

  if (z.model?.meshes) {
    for (const m of z.model.meshes) {
      if (!m.userData) continue;
      if (!m.userData.zrBaseMat) m.userData.zrBaseMat = m.userData.mat || m.material;
      if (def.id === 'walker' || !m.userData.zrBaseMat?.clone) {
        m.userData.mat = m.userData.zrBaseMat;
        m.material = m.userData.zrBaseMat;
      } else {
        const tinted = m.userData.zrBaseMat.clone();
        tinted.color?.setHex?.(def.tint);
        if (def.emissive && tinted.emissive) tinted.emissive.setHex(def.emissive);
        m.userData.mat = tinted;
        m.material = tinted;
      }
    }
  }
  return z;
}

function humanSeedOf(id) {
  let h = 0;
  for (const ch of String(id || '')) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return Math.abs(h) || 1;
}

function applyHuman(z, humanId, clanId, rng = Math.random, charVisuals = null) {
  const def = HUMAN_DEFS[humanId] || HUMAN_DEFS.bandit;
  const cid = clanId && (EXTENDED_CLANS[clanId] || CLAN_DEFS[clanId]) ? clanId : rollExtendedClan(rng);
  const clan = EXTENDED_CLANS[cid] || CLAN_DEFS[cid];
  const look = rollHumanLook(cid, def.id, rng);
  z.faction = 'human';
  z.clan = cid;
  z.look = look;
  z.variant = def.id;
  z.displayName = clan ? `${clan.name}・${def.name}` : def.name;
  z.visionMul = def.visionMul;
  z.alerted = false;
  z.aware = 0;
  z.unseenT = 0;
  z.hp = Math.max(1, Math.round((z.hp || 40) * def.hpMul));
  z.maxHp = z.hp;
  z.speed = (z.speed || 2.4) * def.speedMul * (clan?.speedMul ?? 1);
  // 投げ技・組み手モーションの体格破綻を防ぐため、人間敵スケールは上限 1.05 へ抑える
  z.scale = Math.min(1.05, (z.scale || 1) * def.scaleMul);
  z.model?.root?.scale?.setScalar?.(z.scale);
  if (z.model?.eyes) z.model.eyes.visible = false;

  if (z.model?.meshes) {
    const headSet = new Set();
    z.model.head?.traverse?.((o) => { if (o.isMesh) headSet.add(o); });
    let meshIdx = 0;
    for (const m of z.model.meshes) {
      if (!m.userData) continue;
      if (!m.userData.zrBaseMat) m.userData.zrBaseMat = m.userData.mat || m.material;
      if (!m.userData.zrBaseMat?.clone) continue;
      const mat = m.userData.zrBaseMat.clone();
      const col = headSet.has(m) ? look.skinTone : (meshIdx % 3 === 1 ? look.accentColor : look.primaryColor);
      mat.color?.setHex?.(col);
      if (mat.emissive) mat.emissive.setHex(0x000000);
      m.userData.mat = mat;
      m.material = mat;
      meshIdx++;
    }
  }
  if (charVisuals?.applyHumanRig) {
    charVisuals.applyHumanRig(z.model, look, def.id, rng);
  } else {
    charVisuals?.applyLook?.(z.model, look);
  }
  return z;
}

export function applyLootToStock(stock, loot) {
  if (!stock || !loot) return;
  stock.scrap = (stock.scrap || 0) + (loot.scrap || 0);
  stock.cloth = (stock.cloth || 0) + (loot.cloth || 0);
  stock.parts = (stock.parts || 0) + (loot.parts || 0);
  stock.fuel = (stock.fuel || 0) + (loot.fuel || 0);
  stock.meds = (stock.meds || 0) + (loot.meds || 0);
  if (loot.food) stock.food = (stock.food || 0) + loot.food;
}

// Patch the instance only: open-world random spawning with zombie variants, human clans, faction fights, explosions, and combos.
export function connectCombat(game, getField, meanFrame, rng = Math.random, charVisuals = null) {
  const origWaves = game.updateWaves;
  const origDamage = game.damagePlayer;
  const origCap = game.aliveCap;
  const origRemaining = game.remaining;
  const origHit = game.hitZombie;
  const origUpdateFly = game.updateFly;
  const origUpdateZombies = game.updateZombies;
  const origSpawnPickup = game.spawnPickup;
  const origSpawnGear = game.spawnGear;
  const origUpdatePickups = game.updatePickups;
  const origUpdateGearDrops = game.updateGearDrops;
  const state = { seeded: false, spawnT: 0.6, exploding: false, nextId: 1 };
  // ゾーン（チャンク）読み込み状態と、同時数上限で置けなかった出現予定。
  let zoneState = createZoneSpawnState();
  const zonePending = [];

  // 原作の弾箱(+150自動回収スコア)＆自動換金ギアの生成・更新を完全無効化（境界街独自の素材ドロップへ一本化）
  if (origSpawnPickup) game.spawnPickup = () => {};
  if (origSpawnGear) game.spawnGear = () => {};
  if (origUpdatePickups) game.updatePickups = () => {};
  if (origUpdateGearDrops) game.updateGearDrops = () => {};

  const countAlive = () => {
    let n = 0;
    for (const z of game.zombies || []) if (z.alive && !z.demo) n++;
    return n;
  };

  // 巨大個体（ジャガーノート／武装強盗 brute 系）はペア投げ技の体格破綻を防ぐため封印し、
  // 等身大の通常個体へ置き換える（定義自体は残して将来再解禁可能に保つ）。
  const CENTRAL_SPITTER_BLOCK_RADIUS = 120;
  const gateHumanKind = (kind) => {
    if (kind === 'robber') return rng() < 0.35 ? 'thief' : 'bandit';
    return kind;
  };
  const gateZombieKind = (kind, x, z) => {
    if (kind === 'juggernaut') return rng() < 0.3 ? 'runner' : 'walker';
    if (kind !== 'spitter') return kind;
    const f = getField();
    const tier = Number(currentTier(f?.arsenal));
    const armedTier = Number.isFinite(tier) ? tier : 0;
    const central = Math.hypot(Number(x) || 0, Number(z) || 0) < CENTRAL_SPITTER_BLOCK_RADIUS;
    if (armedTier >= 2 && !central) return kind;
    return rng() < 0.3 ? 'runner' : 'walker';
  };

  const spawnCustom = (kind, faction, clan, x, z, yaw = 0, alerted = false) => {
    if (faction === 'human') {
      const def = HUMAN_DEFS[gateHumanKind(kind)] || HUMAN_DEFS.bandit;
      const obj = game.spawnZombie(def.baseKind, x, z, 1, 0);
      if (obj) {
        obj.id = obj.id ?? `e${state.nextId++}`;
        applyHuman(obj, def.id, clan, rng, charVisuals);
        if (rng() < 0.35) {
          obj.isFemaleBandit = true;
          obj.displayName = def.id === 'thief' ? '女盗賊' : def.id === 'robber' ? '女強盗' : '女山賊';
        }
        obj.yaw = yaw;
        if (alerted) { obj.alerted = true; obj.aware = 1; }
      }
      return obj;
    }
    const def = MONSTER_DEFS[gateZombieKind(kind, x, z)] || MONSTER_DEFS.walker;
    const obj = game.spawnZombie(def.baseKind, x, z, 1, 0);
    if (obj) {
      obj.id = obj.id ?? `e${state.nextId++}`;
      applyVariant(obj, def.id, charVisuals);
      obj.yaw = yaw;
      if (alerted) { obj.alerted = true; obj.aware = 1; }
    }
    return obj;
  };

  const spawnEnemy = (x, z, y = 0, alerted = false) => {
    if (shouldSpawnHuman(rng)) {
      return spawnCustom(rollHumanKind(rng), 'human', rollExtendedClan(rng), x, z, rng() * Math.PI * 2, alerted);
    }
    return spawnCustom(rollMonsterKind(rng), 'zombie', null, x, z, rng() * Math.PI * 2, alerted);
  };

  game.aliveCap = () => hordeCap(1, meanFrame());
  game.remaining = () => countAlive();

  // 死体は原作の「縮みながら消える」演出（poof + 0.55→0.75sの縮小）を止め、
  // ラグドールの静止後そのまま消す。縮小だけを単独で残すと人形が縮むように見える。
  if (origUpdateZombies) {
    game.updateZombies = function (dt) {
      // ノックアウト中の人間: タイマーを進め、倒れた姿勢を維持し、制限時間で消滅させる
      for (const z of this.zombies || []) {
        if (!(z.ko > 0)) continue;
        z.ko -= dt;
        z.stagger = Math.max(z.stagger || 0, 0.05);
        z.painState = { phase: 'knockdown', t: 0.55, x: z.x, z: z.z, y: z.y || 0, extraPain: 0, dustEmitted: true };
        z.alerted = false; z.aware = 0; z.smokeT = 0;
        if (z.ko <= 0) {
          z.ko = 0; z.painState = null; z.alive = false; z.deadT = -12; z.poofed = false;
          z.climb = null; z.slam = null; z.charge = null; z.leap = null; z.scream = 0;
          // 消滅する時に武器だけ落とす（仲間が拾える）
          const dropWeapon = z.companion ? (z.companion.equip?.melee || 'stick')
            : (z.weaponId || pickHumanWeapon(z.variant, humanSeedOf(z.id)));
          spawnWeaponDrop(getField(), dropWeapon, z.x, z.z, z.yaw);
        }
      }
      const before = new Set(this.zombies || []);
      origUpdateZombies.call(this, dt);
      // 原作は死後 0.55s から 0.18s かけて縮小する。死体は倒れた姿勢のまま消す
      // （このゲームの死体表示は 0.75s。消える瞬間は poof だけでよい）。
      for (const z of before) {
        const m = z.model;
        if (!m?.root) continue;
        if (m.root.scale.x !== (z.scale || 1) || m.root.scale.y !== (z.scale || 1)) m.root.scale.setScalar(z.scale || 1);
      }
    };
  }

  const CORPSE_LINGER_SEC = 12;
  const MAX_LINGER_CORPSES = 6;
  if (origUpdateFly) {
    game.updateFly = function (z, dt) {
      if (!z.fly?.zrRagdoll || !z.deathAnim) return origUpdateFly.call(this, z, dt);
      // 倒れきり後は約12秒間（同時最大6体まで）最終姿勢で残して余韻を楽しめるようにする
      if (z.corpseLinger > 0) {
        z.corpseLinger -= Math.max(0, Math.min(0.1, dt || 0));
        if (z.model?.root) z.model.root.scale.setScalar(z.scale || 1);
        if (z.corpseLinger > 0) return;
        const m = z.model;
        if (m) {
          m.inner.rotation.set(0, 0, 0);
          m.inner.position.set(0, 0, 0);
          if (m.head) m.head.rotation.set(0, 0, 0);
          if (m.body) m.body.rotation.set(0, 0, 0);
          if (m.arms?.[0]) m.arms[0].rotation.set(0, 0, 0);
          if (m.arms?.[1]) m.arms[1].rotation.set(0, 0, 0);
          if (m.legs?.[0]) m.legs[0].rotation.set(0, 0, 0);
          if (m.legs?.[1]) m.legs[1].rotation.set(0, 0, 0);
        }
        z.deathAnim = null;
        z.fly = null;
        z.corpseLinger = 0;
        z.deadT = 0.76;
        return;
      }
      const pose = stepDeathAnim(z.deathAnim, dt);
      const m = z.model;
      z.x = pose.pos.x;
      z.y = pose.pos.y;
      z.z = pose.pos.z;
      z.yaw = pose.yaw;
      if (m) {
        m.root.visible = true;
        m.root.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
        m.root.rotation.y = pose.yaw;
        m.root.scale.setScalar(z.scale || 1);
        m.inner.rotation.set(pose.innerRot.x, pose.innerRot.y, pose.innerRot.z);
        m.inner.position.set(0, pose.innerOffsetY, 0);
        const L = pose.limbs;
        if (m.head) m.head.rotation.set(L.head.x, L.head.y, L.head.z);
        if (m.body) m.body.rotation.set(L.body.x, L.body.y, L.body.z);
        if (m.arms?.[0]) m.arms[0].rotation.set(L.armL.x, L.armL.y, L.armL.z);
        if (m.arms?.[1]) m.arms[1].rotation.set(L.armR.x, L.armR.y, L.armR.z);
        if (m.legs?.[0]) m.legs[0].rotation.set(L.legL.x, L.legL.y, L.legL.z);
        if (m.legs?.[1]) m.legs[1].rotation.set(L.legR.x, L.legR.y, L.legR.z);
      }
      if (pose.done) {
        // 死体増えすぎによるモバイルGPU圧迫を防ぐ（最大6体、古い死体から先に片付ける）
        const lingering = (this.zombies || []).filter((o) => o !== z && o.corpseLinger > 0);
        if (lingering.length >= MAX_LINGER_CORPSES) {
          lingering.sort((a, b) => a.corpseLinger - b.corpseLinger);
          lingering[0].corpseLinger = 0.01;
        }
        z.corpseLinger = CORPSE_LINGER_SEC;
      }
    };
  }

  if (origHit) {
    game.hitZombie = function (z, dmg, head, dir, pos, opt = {}) {
      const f = getField();
      const nonPlayer = Boolean(opt.factionFight || opt.selfPop);
      const wasAlive = Boolean(z && z.alive !== false);
      let scaledDmg = dmg;
      let mKey = null;
      const isMeleeHit = Boolean(opt.melee || opt.cause === 'stealth' || opt.cause === 'melee');
      if (z && wasAlive && !nonPlayer && f?.growth) {
        if (isMeleeHit) {
          mKey = weaponMasteryKey(f.arsenal?.melee || 'stick', true);
          const gb = growthBonuses(f.growth, mKey);
          const sharp = (f.meleeArts?.sharpT || 0) > 0 ? 1.3 : 1;
          const comboMul = f.meleeCombo?.activeMove?.dmgMul ?? 1;
          scaledDmg = dmg * gb.meleeDmgMul * gb.weaponDmgMul * sharp * comboMul;
        } else {
          const wId = (opt.cause === 'vehicle' || opt.cause === 'blast' || opt.cause === 'trap')
            ? opt.cause
            : (activeRangedDef(f.arsenal)?.id || this.cur || 'pistol');
          mKey = weaponMasteryKey(wId, false);
          const gb = growthBonuses(f.growth, mKey);
          scaledDmg = dmg * gb.weaponDmgMul;
        }
      }
      const downedMul = (!nonPlayer && z && wasAlive) ? downedDamageMultiplier(z) : 1;
      if (downedMul > 1) {
        scaledDmg *= downedMul;
        // 既存のヒットストップ機構がある場合のみ 0.05s 加算
        if (typeof this.hitStop === 'number') this.hitStop = Math.max(this.hitStop, 0.05);
      }
      // ノックアウト中の追い打ち: 専用HPを削り、尽きたら致命傷として通常処理へ進む（再KOには絶対にしない）
      const wasKo = Boolean(z && (z.ko || 0) > 0);
      if (wasKo) {
        z.koHp = (z.koHp || 0) - scaledDmg;
        if (z.koHp > 0) {
          z.hp = z.koHp + 1;
          try { origHit.call(this, z, 0.01, head, dir, pos, opt); } finally { z.hp = 0; }
          return false;
        }
        z.ko = 0; z.koHp = 0; z.painState = null; z.hp = 1;
      }
      // 人間は致命傷でも倒れて終わりではなくノックアウトになる（ステルス・爆発・炎・車両・すでにKO中の追い打ちは即死）
      const koEligible = Boolean(z && wasAlive && !nonPlayer && !wasKo && !z.ko && !z.companionKOImmune
        && (z.faction === 'human' || z.companion)
        && opt.cause !== 'stealth' && !opt.blast && !opt.fire && opt.cause !== 'vehicle');
      const koSnap = koEligible
        ? { pickups: this.pickups?.length || 0, gear: this.gearDrops?.length || 0 }
        : null;
      const prevScore = this.score;
      const prevKills = this.kills;
      const prevHeads = this.heads;
      if (z && !opt.quiet && !nonPlayer) z.damagedAlert = true;
      let killed = false;
      if (nonPlayer) {
        // 非プレイヤー帰属（NPC抗争・自爆等）は +100通知・bank入金・箱ドロップを入口で完全遮断
        const savedKillHud = this.hud?.kill;
        const savedPushHud = this.pushHud;
        if (this.hud && savedKillHud) this.hud.kill = () => {};
        if (savedPushHud) this.pushHud = () => {};
        try {
          killed = origHit.call(this, z, scaledDmg, head, dir, pos, opt);
        } finally {
          if (this.hud && savedKillHud) this.hud.kill = savedKillHud;
          if (savedPushHud) this.pushHud = savedPushHud;
          this.score = prevScore;
          this.kills = prevKills;
          this.heads = prevHeads;
        }
      } else if (koEligible) {
        // ノックアウト対象: 撃破通知を抑えて通常の死亡処理を借り、蘇生させてKO状態へ移す。
        const savedKillHud = this.hud?.kill;
        if (this.hud) this.hud.kill = () => {};
        try {
          killed = origHit.call(this, z, scaledDmg, head, dir, pos, opt);
        } finally {
          if (this.hud && savedKillHud) this.hud.kill = savedKillHud;
        }
        if (killed) {
          this.score = prevScore; this.kills = prevKills; this.heads = prevHeads;
          while (this.pickups && this.pickups.length > koSnap.pickups) this.releasePickup?.(this.pickups.pop());
          while (this.gearDrops && this.gearDrops.length > koSnap.gear) this.releaseGear?.(this.gearDrops.pop());
          z.alive = true; z.hp = 0;
          z.ko = KO_SECONDS;
          z.koHp = Math.max(1, Math.ceil((z.maxHp || 100) * KO_HP_FRACTION));
          z.deadT = 0; z.fly = null; z.climb = null; z.slam = null; z.charge = null; z.leap = null; z.scream = 0;
          z.kvx = z.kvz = z.vy = 0;
          if (z.model?.deco) for (const d of Object.values(z.model.deco)) d.visible = true;
          if (z.model?.root) z.model.root.visible = true;
          killed = false;
        }
      } else {
        killed = origHit.call(this, z, scaledDmg, head, dir, pos, opt);
      }
      // 被弾リアクション：のけぞり／ダウン／追い打ち延長。生きている敵だけが対象。
      if (!nonPlayer && z && wasAlive && z.alive !== false) {
        // 生存時のノックバック上限：通常近接・銃は 2.0m/s、爆風は 3.4m/s。
        // バット9 / ハンマー15 等の過剰値でも目の前から吹っ飛んで消えない。
        const isBlast = Boolean(opt.blast || opt.cause === 'blast');
        const maxAliveKnock = opt.precisionImpact ? 4.6 : isBlast ? MAX_ALIVE_KNOCK.blast : MAX_ALIVE_KNOCK.normal;
        const kSpeed = Math.hypot(z.kvx || 0, z.kvz || 0);
        if (kSpeed > maxAliveKnock) {
          const s = maxAliveKnock / kSpeed;
          z.kvx *= s;
          z.kvz *= s;
        }
        // 原作 game.js は爆風で z.vy を立てるが、通常の近接・銃でも宙に浮くと
        // ブロック人形がピョンと跳ねてコミカルに見える。爆風以外は接地させる
        // （ジャンプ・よじ登り中の浮遊は正規の挙動なので触らない）。
        if (!isBlast && z.vy > 0 && !z.leap && !z.climb && (z.y || 0) <= 0.02) {
          z.vy = 0;
          z.y = 0;
        }
        const { kind } = applyHitReaction(z, {
          dmg: scaledDmg, maxHp: z.maxHp || 100, head: Boolean(head), knock: opt.knock || 0,
          finisher: Boolean(opt.finisher), blast: isBlast,
          heavy: Boolean(opt.heavy), precisionStyle: opt.precisionStyle || null,
        });
        if (z.painState) {
          // ダウンした瞬間に残った勢いを落とし、その場で崩れる
          z.kvx = (z.kvx || 0) * 0.4;
          z.kvz = (z.kvz || 0) * 0.4;
        } else if (kind === 'heavy' && !opt.precisionStyle) {
          // のけぞり中は踏ん張って止まる（滑り続けない）
          z.kvx = (z.kvx || 0) * 0.7;
          z.kvz = (z.kvz || 0) * 0.7;
        }
        if (z.isFemaleBandit && f?.chatter && Math.random() < (kind === 'light' ? 0.18 : 0.42)) {
          sayChatter(f.chatter, z, pickChatterLine(z, 'hurt'), 1.7);
        }
      }
      // 行動に応じた成長XP付与（生存対象へのプレイヤー帰属ヒットのみ）
      if (z && wasAlive && !nonPlayer && f?.growth) {
        const notify = (r) => {
          if (r.leveledUp) {
            f.growthDirty = true;
            this.hud?.kill?.(`${r.label}！`, true, { zr: true });
          }
        };
        if (isMeleeHit) {
          notify(gainXp(f.growth, 'stats', 'str', killed ? 26 : 12));
          if (mKey) notify(gainXp(f.growth, 'masteries', mKey, killed ? 28 : 14));
        } else if (mKey) {
          notify(gainXp(f.growth, 'masteries', mKey, killed ? 24 : 10));
        }
        if (opt.cause === 'stealth' && killed) {
          notify(gainXp(f.growth, 'stats', 'stealth', 42));
        }
        f.growthDirty = true;
      }
      if (killed && z) {
        // 16種類の多彩な倒れ方＆疑似ラグドール物理を起動
        if (opt.pairedFinish) {
          // The paired clip owns the body until the finisher hands it off.
          z.deathAnim = null;
          z.fly = null;
          z.shattered = false;
          z.deadT = -opt.pairedFinish;
          z.kvx = z.kvz = z.vy = 0;
        } else if (z.model && origUpdateFly) {
          const cause = opt.cause || (opt.melee ? 'melee' : opt.blast ? 'blast' : opt.fire ? 'fire' : 'gun');
          z.shattered = false;
          z.model.root.visible = true;
          z.deathAnim = createDeathAnim({
            x: z.x,
            y: z.y || 0,
            z: z.z,
            yaw: z.yaw || 0,
            dirX: dir?.x || 0,
            dirZ: dir?.z || 0,
            knock: opt.knock || 2,
            cause,
            head: Boolean(head),
            faction: z.faction || 'zombie',
            groundY: 0,
          }, rng);
          z.fly = { zrRagdoll: true };
        }
        const f2 = getField();
        // 派閥同士の喧嘩死ではプレイヤーコンボは増やさず、ドロップだけ静かに落とす
        // 仲間の死ではドロップも設計図も落とさない（ロストとして扱う）。
        if (!opt.factionFight && !z.companion) {
          const loot = z.faction === 'human'
            ? rollHumanLoot(z.variant, rng)
            : rollLoot(z.variant || z.kind || 'walker', rng);
          if (loot) {
            applyLootToStock(f2.stock, loot);
            f2.message = loot.label;
          }
          // 強敵（武装強盗・ジャガーノート）撃破時は設計図ドロップ抽選
          if (f2.blueprints && (z.variant === 'robber' || z.variant === 'juggernaut')) {
            const bp = rollBlueprintDrop(f2.blueprints, 'boss', rng);
            if (bp.duplicate) {
              f2.stock.parts = (f2.stock.parts || 0) + bp.bonusParts;
              f2.stock.scrap = (f2.stock.scrap || 0) + bp.bonusScrap;
            }
            if (bp.blueprint) {
              f2.message = bp.label;
              this.hud?.banner?.('設計図を発見！', bp.blueprint.name, { zr: true });
            }
          }
        }
        // 人間の武器は地面に落ちる（主人公は未所持なら解放・分解、仲間は拾って装備する）
        if (z.faction === 'human' && !z.companion) {
          spawnWeaponDrop(getField(), z.weaponId || pickHumanWeapon(z.variant, humanSeedOf(z.id)), z.x, z.z, z.yaw);
        } else if (z.companion) {
          spawnWeaponDrop(getField(), z.companion.equip?.melee || 'stick', z.x, z.z, z.yaw);
        }
        // 自爆ボマー撃破時の連鎖爆発！
        const def = z.faction === 'zombie' ? MONSTER_DEFS[z.variant] : null;
        if (def?.explodeRadius && !state.exploding) {
          state.exploding = true;
          try {
            const hits = chainExplosion(z, this.zombies, def.explodeRadius, def.explodeDamage);
            this.fx?.burst?.(this.tmp?.c?.set(z.x, (z.y || 0) + 0.9, z.z) || { x: z.x, y: 1, z: z.z }, 28, {
              color: 0xff6a3a, color2: 0xffe066, speed: 7, up: 4, size: 0.22, life: 0.65, gravity: 10,
            });
            this.hud?.boom?.(0.8);
            this.sfx?.boom?.(0.8);
            this.shake = Math.max(this.shake || 0, 0.55);
            alertNoise(this.zombies, z, STEALTH_CFG.explosionNoiseRadius);
            for (const h of hits) {
              if (h.zombie === z || !h.zombie.alive) continue;
              const dVec = { x: h.knockbackX, y: 0.5, z: h.knockbackZ };
              this.hitZombie(h.zombie, h.damage, false, dVec, { x: h.zombie.x, y: 1, z: h.zombie.z }, {
                blast: true,
                cause: 'blast',
                factionFight: Boolean(opt.factionFight),
                knock: Math.hypot(h.knockbackX, h.knockbackZ),
                launch: { vx: h.knockbackX * 1.1, vy: 5.5, vz: h.knockbackZ * 1.1 },
              });
            }
          } finally {
            state.exploding = false;
          }
        }
      }
      return killed;
    };
  }

  // 仲間化した人間をゾンビの標的候補に加え、被弾を仲間仕様（HP＋感染）へ振り分ける。
  const origAllyFor = typeof game.allyFor === 'function' ? game.allyFor : null;
  if (origAllyFor) {
    game.allyFor = function (z) {
      let best = origAllyFor.call(this, z);
      let bd = best ? Math.hypot(best.x - z.x, best.z - z.z) : Infinity;
      for (const c of this.zombies || []) {
        if (!c.companion || c.alive === false || (c.ko || 0) > 0) continue;
        const d = Math.hypot(c.x - z.x, c.z - z.z);
        if (d < bd) { bd = d; best = c; }
      }
      return best;
    };
  }
  const origHurtAlly = typeof game.hurtAlly === 'function' ? game.hurtAlly : null;
  if (origHurtAlly) {
    game.hurtAlly = function (a, d) {
      if (a?.companion) { hurtCompanion(getField(), a, d); return; }
      return origHurtAlly.call(this, a, d);
    };
  }

  // ゾーン抽選で溜まった出現予定を、同時数の上限内で実際に湧かせる。
  // 上限で置けなかった予定は捨てずに保持し、敵が減った枠から順に出す（再抽選はしない）。
  const spawnZoneEnemies = (target, maxActive) => {
    let alive = countAlive();
    while (zonePending.length && alive < target && alive < maxActive) {
      const spot = zonePending.shift();
      const pt = pickZonePoint(game, spot, rng);
      if (!pt) continue;
      const isHuman = spot.faction === 'human';
      const obj = spawnCustom(
        isHuman ? rollHumanKind(rng) : rollMonsterKind(rng),
        isHuman ? 'human' : 'zombie',
        isHuman ? rollExtendedClan(rng) : null,
        pt.x, pt.z, rng() * Math.PI * 2, false,
      );
      if (obj) alive++;
    }
  };

  game.updateWaves = function (dt) {
    const f = getField();
    this.interT = 0;
    if (this.queue) this.queue.length = 0;
    this.wave = 0;
    this.ojiPlan = null;

    if (this.zombies) {
      for (const z of this.zombies) {
        // のけぞり・ダウン中の生存敵は強い地面摩擦でノックバックを殺し、
        // ツルツル滑らず「一歩踏ん張って止まる」手応えにする。
        if (z.alive && (z.painState || z.hurtT > 0)) stepKnockbackFriction(z, dt);
        if (z.alive && consumeLandingDust(z)) {
          this.fx?.burst?.(this.tmp?.c?.set(z.x, (z.y || 0) + 0.12, z.z) || { x: z.x, y: (z.y || 0) + 0.12, z: z.z }, 8, {
            color: 0x9c8b70, speed: 2.2, life: 0.45, size: 0.14,
          });
        }
      }
    }
    const home = f.sites?.[0] || this.pos;
    // 広大マップ（frontier）では遠くから歩いてくる距離感と、低い同時数を守る。
    const wide = (this.map?.half ?? this.half ?? 44) >= 90;
    const spCfg = WORLD_SCALE.spawn;
    // 読み込み圏内（92m）の敵が歩いている途中で消えないよう、デスポーン距離を広げる。
    const despawn = wide ? Math.max(spCfg.despawnDist, 120) : DESPAWN_DIST;
    if (this.zombies && this.releaseZombie) {
      for (let i = this.zombies.length - 1; i >= 0; i--) {
        const z = this.zombies[i];
        if (!z.alive || z.demo || z.kind === 'boss') continue;
        const dp = Math.hypot(z.x - this.pos.x, z.z - this.pos.z);
        const dh = f.defending ? Math.hypot(z.x - home.x, z.z - home.z) : Infinity;
        if (dp > despawn && dh > despawn) {
          this.releaseZombie(z);
          this.zombies.splice(i, 1);
        }
      }
    }

    const cap = this.aliveCap();
    const alive = countAlive();
    const half = this.map?.half ?? this.half ?? 44;

    if (f.defending) {
      // 救援信号でプレイヤーが呼んだ襲撃だけは、従来通り外周から押し寄せる。
      const target = Math.min(cap, spCfg.defenseTargetAlive);
      if (alive >= target) return;
      state.spawnT -= dt;
      if (state.spawnT > 0) return;
      const minD = wide ? 30 : 14;
      const maxD = wide ? 70 : 28;
      const pt = pickRandomSpawn(this, home, minD, maxD, null, 0, rng);
      spawnEnemy(pt.x, pt.z, pt.y || 0, true);
      const baseGap = spCfg.defenseRespawnInterval;
      state.spawnT = baseGap * (0.75 + rng() * 0.5);
      return;
    }

    if (!wide) {
      // 狭い旧マップ（88m。frontier では使わない）は従来挙動を維持する。
      if (!state.seeded) {
        state.seeded = true;
        const initial = Math.min(cap, spCfg.initialCount);
        for (let i = 0; i < initial; i++) {
          const pt = pickRandomSpawn(this, this.pos, 18, 42, home, 12, rng);
          spawnEnemy(pt.x, pt.z, pt.y || 0, false);
        }
        state.spawnT = 1.4;
        return;
      }
      const target = Math.min(cap, spCfg.targetAlive);
      if (alive >= target) return;
      state.spawnT -= dt;
      if (state.spawnT > 0) return;
      const pt = pickRandomSpawn(this, this.pos, 20, 40, home, 12, rng);
      spawnEnemy(pt.x, pt.z, pt.y || 0, false);
      state.spawnT = spCfg.respawnInterval * (0.75 + rng() * 0.5);
      return;
    }

    // 通常探索：ゾーンが読み込み圏内に入った瞬間の抽選ぶんだけ湧く（亜空間タイマー湧きは廃止）。
    // 夜間はゾンビ・モンスターの活動数が増加する（ステルス耐性はそのまま）。
    const night = Number(getField?.()?.night) || 0;
    const fresh = pollZoneSpawns(zoneState, this.pos, half, dt, { rng, night });
    for (const spot of fresh) {
      if (zonePending.length >= ZONE_PENDING_LIMIT) break;
      zonePending.push(spot);
    }
    // プレイヤーが通り過ぎて遠ざかった予定は捨てる（背後の見えない場所に湧かせない）。
    const dropDist = ZONE_LOAD_RADIUS + ZONE_SIZE;
    for (let i = zonePending.length - 1; i >= 0; i--) {
      const spot = zonePending[i];
      if (Math.hypot(spot.x - this.pos.x, spot.z - this.pos.z) > dropDist) zonePending.splice(i, 1);
    }
    // 読み込み圏内の敵は cap と maxActive の範囲でまとめて配置する。
    const maxActive = nightActiveEnemyCap(ZONE_MAX_ACTIVE, night);
    spawnZoneEnemies(Math.min(cap, maxActive), maxActive);
  };

  game.damagePlayer = function (d, z) {
    const f = getField();
    const vs = f.vehicles;
    if (vs?.mountedId) {
      const v = vs.vehicles.find((item) => item.id === vs.mountedId);
      if (v) {
        if ((v.y || 0) > 1.2) return;
        v.hp = Math.max(0, v.hp - d);
        this.shake = Math.max(this.shake || 0, 0.25);
        if (v.hp <= 0) {
          vs.mountedId = null;
          vs.vehicles = vs.vehicles.filter((item) => item.id !== v.id);
          f.message = '乗り物が大破した！';
          this.hud?.boom?.(0.7);
          this.sfx?.boom?.(0.7);
        }
        return;
      }
    }
    // 徒歩時はパリィ／ガード受付判定
    if (f.meleeArts) {
      const pr = resolveParry(f.meleeArts, d);
      if (pr.parried) {
        if (z) z.stagger = Math.max(z.stagger || 0, pr.stun);
        if (f.growth) {
          const r = gainXp(f.growth, 'stats', 'tough', 24);
          f.growthDirty = true;
          if (r.leveledUp) {
            const addHp = (r.newLv - r.oldLv) * 3;
            this.maxHp = 100 + growthBonuses(f.growth).maxHpBonus;
            this.hp = Math.min(this.maxHp, this.hp + addHp);
            this.hud?.kill?.(`${r.label}！`, true, { zr: true });
          }
        }
        f.message = 'パリィ成功！ 反撃のチャンス！';
        this.hud?.kill?.('パリィ！', true, { zr: true });
        this.sfx?.clink?.(0.9);
        this.shake = Math.max(this.shake || 0, 0.18);
        return;
      }
    }
    // 殴られるほど頑丈さ（防御＆最大HP）が伸びる！
    let defMul = 1;
    if (f.growth) {
      defMul = growthBonuses(f.growth).defMul;
      const r = gainXp(f.growth, 'stats', 'tough', Math.max(12, Math.round(d * 1.4)));
      f.growthDirty = true;
      if (r.leveledUp) {
        const addHp = (r.newLv - r.oldLv) * 3;
        this.maxHp = 100 + growthBonuses(f.growth).maxHpBonus;
        this.hp = Math.min(this.maxHp, this.hp + addHp);
        this.hud?.kill?.(`${r.label}！`, true, { zr: true });
      }
    }
    const armorMul = f.armor ? armorTotals(f.armor).dmgMul : 1;
    const before = this.hp;
    origDamage.call(this, (d * defMul * armorMul) / (1 + 0.16 * f.stock.armor), z);
    const lost = before - Math.max(0, this.hp);
    // 感染はゾンビの攻撃で実際に HP を失ったときだけ。乗り物・パリィ・無敵は対象外。
    if (z?.faction === 'zombie' && lost > 0) {
      const resist = f.armor ? armorTotals(f.armor).infectResist : 0;
      tickSurvival(f.stock, lost * (1 - resist));
    }
    if (lost > 0.5 && this.state === 'play') {
      this.playerHurtT = lost >= 25 ? 0.36 : 0.24;
      this.playerHurtKind = lost >= 25 ? 'HurtHeavy' : 'HurtLight';
    }
  };

  const reset = () => {
    state.seeded = false;
    state.spawnT = 0.6;
    state.exploding = false;
    zoneState = createZoneSpawnState();
    zonePending.length = 0;
  };
  const restore = () => {
    game.aliveCap = origCap;
    game.updateWaves = origWaves;
    game.damagePlayer = origDamage;
    game.remaining = origRemaining;
    if (origHit) game.hitZombie = origHit;
    if (origUpdateFly) game.updateFly = origUpdateFly;
    if (origSpawnPickup) game.spawnPickup = origSpawnPickup;
    if (origSpawnGear) game.spawnGear = origSpawnGear;
    if (origUpdatePickups) game.updatePickups = origUpdatePickups;
    if (origUpdateGearDrops) game.updateGearDrops = origUpdateGearDrops;
  };
  restore.reset = reset;
  restore.spawnCustom = spawnCustom;
  return restore;
}
