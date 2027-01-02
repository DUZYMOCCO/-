import { acceptsAttack, canUseSacredArrow, peerAptitude } from './damage-affinity.js?v=1';
import { createLastStand, lastStandHit, updateLastStand } from './last-stand.js?v=66';
import { SECRET_SEAL_ID, SECRET_SEAL_LABEL, shouldDropSecretSeal } from './rare-boss-loot.js?v=66';
import { creditSpecialization, earnedSpecializations, specializationOf, specializedPrimary } from './specialization.js?v=66';
import { specializationRuntime, mitigateSpecializationHit, recordSpecializationControl, onClassUpBarrier, onSpecializationContact, pushClassUpArrow } from './specialization-combat.js?v=66';
import { normalizeSecretArt, secretArtForTrigger } from './secret-arts.js?v=66';
import { isNightParade, nightParadeGroups, PARADE_ENEMIES, PARADE_ATTACKS } from './yokai-night.js?v=1';
import { aimVisibleFrom, ninjaLineClear, ninjaThrowHand } from './ninja-player.js?v=1';
import { bowLaunchFor } from './bow-visual.js?v=65';
import { dressFormation } from './branch-pose.js?v=71';
import { recruitPortrait } from './recruit-portrait.js?v=19';
/**
 * 朧京立志伝 — 戦場シミュレーション（v0.2.0 ハードコア立身・大軍激突・同僚パーマデス）
 */
import { MAP_WIDTH, MAP_HEIGHT, ENEMY_TYPES, STORY_NPCS } from './data.js?v=87';
import { computePlayerStats, computeDamage, computeHarmony, computeStageReward, canDeflectProjectile, storyNpcStatsFor, allySkillProfile, peerCombatStats, peerPhysicalHit, peerToughnessCredit, retreatLooksLikely, RETREAT_SECONDS, combatMagnitude, formatCombatNumber, SOLDIER_WEAPONS, normalizeSoldierWeapon, peerSoldierSpecialty, creditIncomingToughness, autoGuardDamageMult, GUARD_MASTERY_PER_BATTLE, recoveryInterval, RECOVERY_MASTERY_PER_BATTLE } from './rules.js?v=87';
import { heroClassOf, heroClassDef, peerClassOf } from './gear.js?v=6';
import { heroReleasePoint } from './hero-kit.js?v=65';
import { SLASH_DURATION, SLASH_CONTACT, advanceSlashTiming, slashCanEnhanceNext, slashTimingGrade, slashStrikeProfile } from './slash-timing.js?v=9';
import { sfx } from './audio.js?v=8';
import { placeUdonStall, udonHealAmount, UDON_REACH } from './udon-stall.js?v=1';
import { placeCivilianRescue, rollCivilianReward, CIVILIAN_RESCUE_REACH, RESCUE_GUARD_OFFSETS, placeCapturedWarrior, PRISONER_NOTICE_REACH, PRISONER_OPEN_REACH } from './civilian-rescue.js?v=1';

import { ALLY_MOTIONS, allyMotionKey, allyMotionCell, throwReleaseOffset } from './ally-motion.js?v=12';
import { createGait, stepGaitWorld, gaitActorFor, enemyGaitActor } from './gait.js?v=65';
import {
  isShinobiWeapon, NINJA_WEAPONS, NINJA_TOOLS, ALLY_HEAL,
  isHealerWeapon, healCooldownFor, healAmountFor, pickHealTarget,
  creditMastery, normalizeMastery, emptyMasteryEarned,
  enemySlowFactorFrom, trapDurationFor,
} from './shinobi.js?v=1';

// First entry of this projectile's center into the smoke circle, normalized to its full step.
function smokeEntryFraction(x, y, dx, dy, cloud, maxT) {
  const ox = x - cloud.x, oy = y - cloud.y;
  const c = ox * ox + oy * oy - cloud.radius ** 2;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a === 0 || maxT <= 0) return Infinity;
  const b = ox * dx + oy * dy;
  const d = b * b - a * c;
  if (b >= 0 || d < 0) return Infinity;
  const t = c / (-b + Math.sqrt(d));
  return t <= maxT ? t : Infinity;
}

const PLAYER_REACTION_TICK_KEYS = [
  'slashCooldown', 'smokeStepCooldown', 'ninjaMeleeCooldown', 'talismanCooldown', 'barrierCooldown', 'dashCooldown',
];
const ALLIED_MELEE = {
  axe: { range:29, halfArc:.65, duration:.45, contact:.21, cooldown:1.56, damageMult:1.70, knock:93 },
  hammer: { range:34, halfArc:.54, duration:.69, contact:.34, cooldown:2.10, damageMult:2.43, knock:116 },
  spear: { range:49, halfArc:.31, duration:.32, contact:.12, cooldown:1.20, damageMult:1.0, knock:62 },
};
function alliedSpecialtyKit(actor) {
  // Existing spear carriers keep their familiar animation/cadence.
  if (!actor.isPeer || actor.isStoryNpc || (actor.weapon === 'spear' && actor.soldierWeapon === 'spear')) return null;
  return ALLIED_MELEE[actor.soldierWeapon] || null;
}

// Shared by simulation spawning and the recruit comparison.
export function peerBasicAttackProfile(peer) {
  const weapon = peer.weapon;
  const soldierWeapon = peerSoldierSpecialty(peer);
  const specialty = alliedSpecialtyKit({ weapon, soldierWeapon, isPeer: true });
  const ninja = NINJA_WEAPONS[weapon];
  if (specialty) return { range: specialty.range, cooldown: specialty.cooldown };
  if (weapon === 'bow') {
    const style=specializationOf(peer,'archer');
    if(style==='marksman') return {range:345,cooldown:1.90};
    if(style==='volley') return {range:185,cooldown:1.15};
    return { range: 235, cooldown: 1.55 };
  }
  if (ninja) return { range: ninja.range, cooldown: ninja.cooldown };
  return weapon === 'spear' && soldierWeapon !== 'sword' ? { range: 44, cooldown: 1 } : { range: 34, cooldown: 1.08 };
}

const MAX_ACTIVE_ENEMIES = 130;
const MAX_PARTICLES = 180;
const MAX_POPUPS = 60;
const MAX_DECALS = 160;
const HASH_CELL = 96;
const LOOT_DROP_EVERY = 5;
const LOOT_PICKUP_RADIUS = 38;
const MAX_LOOT_ON_GROUND = 12;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function buildSpatialGrid(units) {
  const grid = new Map();
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (!u.alive) continue;
    const cx = Math.floor(u.x / HASH_CELL);
    const cy = Math.floor(u.y / HASH_CELL);
    const key = (cx << 16) ^ (cy & 0xffff);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(u);
  }
  return grid;
}

function separationFromGrid(u, grid, sepRadius, strength) {
  const cx = Math.floor(u.x / HASH_CELL);
  const cy = Math.floor(u.y / HASH_CELL);
  let sx = 0;
  let sy = 0;
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const bucket = grid.get(((cx + ox) << 16) ^ ((cy + oy) & 0xffff));
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const other = bucket[i];
        if (other === u || !other.alive) continue;
        const dx = u.x - other.x;
        const dy = u.y - other.y;
        const d = Math.hypot(dx, dy);
        const minSep = sepRadius + (other.radius || 14);
        if (d > 0.1 && d < minSep) {
          const push = ((minSep - d) / minSep) * strength;
          sx += (dx / d) * push;
          sy += (dy / d) * push;
        }
      }
    }
  }
  return { sx, sy };
}

export class BattleWorld {
  constructor(stage, save, callbacks = {}) {
    this.stage = stage;
    this.save = save;
    this.stats = computePlayerStats(save);
    this.heroClassDef = heroClassDef(heroClassOf(save));
    this.heroClass = this.heroClassDef.id;
    this.callbacks = callbacks;
    this.meta = callbacks.meta || null;

    this.time = 0;
    this.specializationTime = 0;
    if (isNightParade(stage)) this.paradeTime = 0;
    this.state = 'intro'; // 'intro' | 'playing' | 'paused' | 'victory' | 'defeat'
    this.hitstop = 0;
    this.shake = 0;
    this.waveBanner = null;
    this.midEventDone = false;
    this.chatter = null;
    this.chatterQueue = [];
    this.deathChatterCooldown = 0;

    this.kills = 0;
    this.yokaiKills = 0;
    this.battleMerit = 0;
    this.battleMeritBySource = {};
    this.classMeritCredit = {healed: 0, smoke: new Set(), landed: new Set(), endured: new Set(), supportHits: new Set()};
    this.rescued = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.deadPeerCount = 0;
    // Retreat: the offer latches on once loss looks likely; the timer only runs during active play.
    this.retreatAvailable = false;
    this.retreatTimer = null;
    this.visible = true;
    // Battlefield loot (forge scrap): only items physically picked up reach the ledger.
    this.loot = [];
    this.pickedLoot = {};
    this.lootKillCounter = 0;

    this.waveIndex = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0.2;
    this.waveClearDelay = 0;
    this.nextUnitId = 1;
    this.result = null;

    this.input = { mx: 0, my: 0, viewHalfW: Infinity, viewHalfH: Infinity };

    this.player = {
      id: 'player',
      heroClass: this.heroClass,
      ...specializationRuntime(save, this.heroClass),
      ...normalizeSecretArt(save, this.heroClass),
      weapon: this.heroClassDef.weapon,
      soldierWeapon: this.heroClass === 'soldier' ? normalizeSoldierWeapon(save?.soldierWeapon) : 'sword',
      meleeWeaponTime: 0,
      meleeWeaponDuration: 0,
      meleeWeaponContact: 0,
      meleeWeaponAngle: 0,
      equipment: save?.equipment || null,
      x: 420,
      y: MAP_HEIGHT * 0.5,
      vx: 0,
      vy: 0,
      radius: 17,
      hp: this.stats.maxHp,
      maxHp: this.stats.maxHp,
      trainingBaseHp: this.heroClass === 'soldier' ? this.heroClassDef.baseHp : 0,
      toughnessDamage: 0,
      guardMastery: save?.guardMastery,
      recoveryMastery: save?.recoveryMastery,
      spirit: Math.round(this.stats.maxSpirit * 0.4),
      maxSpirit: this.stats.maxSpirit,
      facingAngle: 0,
      facingX: 1,
      walkPhase: 0,
      gait: createGait(this.heroClass === 'shinobi' ? 'shinobi' : 'hero'),
      moving: false,
      comboStep: 0,
      comboResetTimer: 0,
      slashCooldown: 0,
      slashAnim: 0,
      pendingSlash: null,
      slashAngle: 0,
      slashStep: 0,
      slashEnhanced: null,
      slashTimingConsumed: false,
      slashTimingGrade: null,
      bufferedSlash: null,
      actionAnim: 0,
      actionDuration: 0,
      pendingRelease: null,
      bowAimAngle: 0,
      releasePose: false,
      ninjaAim: null,
      ninjaMeleeAnim: 0,
      ninjaMeleeCooldown: 0,
      pendingNinjaMelee: null,
      smokeStepCooldown: 0,
      smokeStepTimer: 0,
      smokeStepVx: 0,
      smokeStepVy: 0,
      talismanCooldown: 0,
      barrierCooldown: 0,
      dashCooldown: 0,
      dashTimer: 0,
      dashVx: 0,
      dashVy: 0,
      invuln: 0,
      hurtFlash: 0,
      mistTick: 0,
    };

    this.camX = this.player.x;
    this.camY = this.player.y;

    this.allies = [];
    this.enemies = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.slashes = [];
    this.thrusts = [];
    this.barriers = [];
    this.afterimages = [];
    this.particles = [];
    this.popups = [];
    this.pendingDecals = [];
    this.ambient = [];
    this.downedPeers = null;
    this.peerHelper = null;
    this.dyingUnits = [];
    this.shockwaves = [];
    this.smokeClouds = [];
    this.caltrops = [];
    this.dustTimer = 0;

    this.rifts = (stage.miasmaRifts || []).map((r, i) => ({
      id: `rift_${i}`,
      humanRelay: stage.timeOfDay === 'day',
      x: r.x,
      y: r.y,
      radius: r.radius || 34,
      hp: combatMagnitude(r.hp || 200, 1, 200),
      maxHp: combatMagnitude(r.hp || 200, 1, 200),
      alive: true,
      spawnTimer: 6.5 + i * 2.0,
      hurtFlash: 0,
    }));

    this.pillars = (stage.pillars || []).map(p => ({ ...p }));

    this.spawnInitialAllies();
    dressFormation(this);
    this.initialAllyCount = this.allies.length;
    this.initAmbient();
    this.prepareWave(0);
    this.showWaveBanner(`${stage.code}  ${stage.title}`, stage.subtitle, 2.5);
    this.udonStall = placeUdonStall(stage);
    this.civilianRescue = placeCivilianRescue(stage, this.udonStall);
    this.capturedWarrior = placeCapturedWarrior(stage, this.udonStall, this.civilianRescue);
  }

  portraitIdForSpeaker(speaker) {
    if (!speaker) return null;
    if (speaker.includes('源太')) return 'genta';
    if (speaker.includes('小夜')) return 'sayo';
    if (speaker.includes('藤堂')) return 'toudou';
    if (speaker.includes('白川') || speaker.includes('澪')) return 'mio';
    return null;
  }

  spawnInitialAllies() {
    this.allies = [];
    const storyProgress = Math.max(this.save.bestStage || 0, this.stage.id - 1);

    // 1. 物語の主要キャラ4名（別枠NPC・戦死せず気絶扱い・ストーリー進行で自動成長）
    const npcOffsets = [
      { x: 48, y: -74 },
      { x: -34, y: 78 },
      { x: 82, y: -32 },
      { x: -26, y: -42 },
    ];
    STORY_NPCS.forEach((c, idx) => {
      const off = npcOffsets[idx] || { x: -40, y: 0 };
      const st = storyNpcStatsFor(c, storyProgress);
      this.allies.push({
        id: c.id,
        peerId: null,
        name: c.name,
        displayName: c.name,
        role: c.role,
        weapon: c.weapon,
        x: clamp(this.player.x + off.x, 120, MAP_WIDTH - 120),
        y: clamp(MAP_HEIGHT * 0.5 + off.y, 140, MAP_HEIGHT - 140),
        vx: 0,
        vy: 0,
        radius: c.isOfficer ? 17 : 15,
        hp: st.maxHp,
        maxHp: st.maxHp,
        atk: st.atk,
        speed: c.speed,
        range: c.range,
        cooldown: c.cooldown,
        atkTimer: Math.random() * 0.5,
        color: c.color,
        trim: c.trim,
        isStoryNpc: true,
        isOfficer: c.isOfficer,
        isPeer: false,
        isRecruit: false,
        fainted: false,
        facingX: 1,
        facingAngle: 0,
        walkPhase: Math.random() * Math.PI * 2,
        swingAnim: 0,
        hurtFlash: 0,
        fearTimer: 0,
        inspiredTimer: 0,
        battleKills: 0,
        skillTimer: randRange(2.8, 5.2),
        healCooldown: randRange(2.0, 4.5),
        smokeCooldown: 0, powderCooldown: 0, caltrapCooldown: 0, smokeTimer: 0,
        mastery: normalizeMastery(null), masteryEarned: emptyMasteryEarned(),
        alive: true,
        needsRescue: false,
        rescueNotified: false,
      });
    });

    // 2. 同僚名簿12名（一般新兵のみ・前衛/後衛の整然とした陣形）
    const roster = this.save.roster || [];
    const rMelee = roster.filter(p => !['bow', 'kunai', 'shuriken'].includes(p.weapon));
    const rBow = roster.filter(p => p.weapon === 'bow');
    const rNinja = roster.filter(p => isShinobiWeapon(p.weapon));
    const placeAllyGroup = (list, lineX, colStep, isPeerFlag, isRecruitFlag) => {
      const perCol = Math.max(4, Math.min(8, Math.ceil(list.length / 2)));
      list.forEach((item, idx) => {
        const col = Math.floor(idx / perCol);
        const row = idx % perCol;
        const rowsInCol = Math.min(perCol, list.length - col * perCol);
        const yOff = (row - (rowsInCol - 1) * 0.5) * 92;
        const x = clamp(lineX - col * colStep + randRange(-14, 14), 110, 860);
        const y = clamp(MAP_HEIGHT * 0.5 + yOff + randRange(-18, 18), 140, MAP_HEIGHT - 140);
        if (isPeerFlag) {
          const stats = peerCombatStats(item);
          const aptitude = peerAptitude(item);
          const allyHarmony = computeHarmony(aptitude.bu, aptitude.hou);
          const label = `${item.epithet || ''}${item.name}`;
          const ninjaDef = NINJA_WEAPONS[item.weapon] || null;
          const roleLabel = item.weapon === 'bow' ? '弓' : ninjaDef ? ninjaDef.role : item.weapon === 'spear' ? '槍' : '太刀';
          this.allies.push({
            id: item.id, peerId: item.id, name: item.name, displayName: label,
            appearance: item.appearance, gender: item.gender,
            ...specializationRuntime(item, peerClassOf(item)),
            ...normalizeSecretArt(item, peerClassOf(item)), equipment: item.equipment,
            epithet: item.epithet || '', survived: item.survived || 0,
            role: roleLabel,
            weapon: item.weapon, soldierWeapon: peerSoldierSpecialty(item), x, y, vx: 0, vy: 0, radius: ninjaDef ? ninjaDef.radius : 15,
            hp: stats.effectiveHp, maxHp: stats.effectiveHp,
            atk: stats.effectiveAtk,
            sacredBow: canUseSacredArrow(peerClassOf(item), { harmony: allyHarmony }),
            toughnessGuard: stats.toughnessGuard, gearGuard: stats.gearGuard, soldierMeleeGuard: stats.soldierMeleeGuard,
            trainingBaseHp: combatMagnitude(item.maxHp, 1), toughnessDamage: 0,
            guardMastery: item.guardMastery,
            recoveryMastery: item.recoveryMastery,
            mastery: normalizeMastery(item.mastery), masteryEarned: emptyMasteryEarned(),
            speed: (ninjaDef ? randRange(100, 114) : randRange(92, 108)) + stats.moveSpeed,
            ...peerBasicAttackProfile(item),
            atkTimer: Math.random() * 0.7,
            color: item.color || '#2b4c7e', trim: item.trim || '#e2e8f0',
            isStoryNpc: false, isOfficer: false, isPeer: true, isRecruit: false,
            fainted: false, facingX: 1, facingAngle: 0,
            walkPhase: Math.random() * Math.PI * 2, swingAnim: 0, hurtFlash: 0,
            fearTimer: 0, inspiredTimer: 0, battleKills: 0,
            healCooldown: randRange(1.5, 4.0), smokeCooldown: 0, powderCooldown: randRange(2.5, 5.5),
            caltrapCooldown: randRange(3.5, 6.5), smokeTimer: 0,
            targetId: null, retargetTimer: Math.random() * 0.25,
            skillTimer: randRange(3.5, 6.5),
            alive: true, needsRescue: false, rescueNotified: false,
          });
        } else {
          const stats = peerCombatStats({ weapon: item.weapon, maxHp: item.weapon === 'bow' ? 68 : 84 });
          this.allies.push({
            id: `extra_${this.nextUnitId++}`, peerId: null, name: '味方兵', displayName: '味方兵',
            role: item.weapon === 'bow' ? '弓' : item.weapon === 'spear' ? '槍' : '太刀',
            weapon: item.weapon, x, y, vx: 0, vy: 0, radius: 14,
            hp: stats.effectiveHp, maxHp: stats.effectiveHp, soldierMeleeGuard: stats.soldierMeleeGuard,
            atk: item.weapon === 'bow' ? 7 : 8,
            speed: randRange(90, 102),
            range: item.weapon === 'bow' ? 225 : item.weapon === 'spear' ? 40 : 32,
            cooldown: item.weapon === 'bow' ? 1.7 : 1.15,
            atkTimer: Math.random() * 0.8,
            color: '#2c415e', trim: '#cbd5e1',
            isStoryNpc: false, isOfficer: false, isPeer: false, isRecruit: isRecruitFlag,
            fainted: false, facingX: 1, facingAngle: 0,
            walkPhase: Math.random() * Math.PI * 2, swingAnim: 0, hurtFlash: 0,
            fearTimer: 0, inspiredTimer: 0, battleKills: 0,
            mastery: normalizeMastery(null), masteryEarned: emptyMasteryEarned(),
            healCooldown: randRange(2.0, 5.0), smokeCooldown: 0, powderCooldown: 0,
            caltrapCooldown: 0, smokeTimer: 0,
            targetId: null, retargetTimer: Math.random() * 0.25,
            alive: true, needsRescue: false, rescueNotified: false,
          });
        }
      });
    };
    placeAllyGroup(rMelee, 560, 56, true, false);
    placeAllyGroup(rNinja, 430, 46, true, false);
    placeAllyGroup(rBow, 320, 48, true, false);

    // 3. 有限の一般味方兵（前衛・後衛の横隊・補充なし）
    const extraCount = this.stage.alliesExtra || 12;
    const eMelee = [];
    const eBow = [];
    for (let i = 0; i < extraCount; i++) {
      const roll = i % 4;
      const weapon = roll === 0 ? 'bow' : roll % 2 === 0 ? 'spear' : 'katana';
      if (weapon === 'bow') eBow.push({ weapon });
      else eMelee.push({ weapon });
    }
    placeAllyGroup(eMelee, 480, 62, false, true);
    placeAllyGroup(eBow, 240, 54, false, true);
  }

  initAmbient() {
    this.ambient = [];
    const theme = this.stage.theme;
    const count = theme === 'fog_river' ? 26 : 36;
    for (let i = 0; i < count; i++) {
      let kind = 'leaf';
      if (theme === 'fog_river') kind = i % 3 === 0 ? 'leaf' : 'mist';
      else if (theme === 'night_temple' || theme === 'crimson_pass' || theme === 'hyakki_gate') {
        kind = i % 3 === 0 ? 'hitodama' : 'ember';
      }
      this.ambient.push({
        kind,
        x: Math.random() * MAP_WIDTH,
        y: Math.random() * MAP_HEIGHT,
        vx: kind === 'mist' ? randRange(-26, -10) : kind === 'ember' ? randRange(-14, 14) : randRange(-24, -8),
        vy: kind === 'ember' ? randRange(-22, -6) : kind === 'mist' ? randRange(-4, 4) : randRange(12, 28),
        size: kind === 'mist' ? randRange(70, 140) : kind === 'hitodama' ? randRange(4, 7) : randRange(4, 8),
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  prepareWave(index) {
    this.waveIndex = index;
    const wave = this.stage.waves[index];
    this.spawnQueue = [];
    if (!wave) return;
    const normals = [];
    const bosses = [];
    for (const group of nightParadeGroups(this.stage, index, wave.spawns)) {
      for (let i = 0; i < group.count; i++) {
        if (ENEMY_TYPES[group.type]?.isBoss) bosses.push(group.type);
        else normals.push(group.type);
      }
    }
    for (let i = normals.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [normals[i], normals[j]] = [normals[j], normals[i]];
    }
    this.spawnQueue = [...normals, ...bosses];
    this.spawnTimer = 0.25;

    if (index + 1 === this.stage.midEvent?.triggerWave && !this.midEventDone) {
      this.midEventDone = true;
      for (const line of this.stage.midEvent.lines) {
        this.queueChatter(line.speaker, line.text, 3.6);
      }
    }
  }

  /**
   * 敵を1体ずつではなく大隊・中隊の横隊陣形で一斉に布陣させる
   */
  spawnFormationBatch(maxCount, baseX, spreadY, isOpening = false) {
    const batch = [];
    while (batch.length < maxCount && this.spawnQueue.length > 0 && this.enemies.length + batch.length < MAX_ACTIVE_ENEMIES) {
      batch.push(this.spawnQueue.shift());
    }
    if (!batch.length) return 0;

    // Split melee frontline & ranged backline
    const melee = [];
    const ranged = [];
    const bosses = [];
    for (const t of batch) {
      const def = ENEMY_TYPES[t] || PARADE_ENEMIES[t];
      if (def?.isBoss) bosses.push(t);
      else if (def?.weapon === 'bow' || def?.weapon === 'foxfire') ranged.push(t);
      else melee.push(t);
    }

    const placeLine = (list, lineX, colSpacing, rowSpacing) => {
      const perCol = Math.max(4, Math.min(10, Math.ceil(Math.sqrt(list.length * 1.9))));
      list.forEach((typeId, idx) => {
        const col = Math.floor(idx / perCol);
        const row = idx % perCol;
        const rowsInCol = Math.min(perCol, list.length - col * perCol);
        const yCenter = MAP_HEIGHT * 0.5;
        const yOff = (row - (rowsInCol - 1) * 0.5) * rowSpacing;
        const x = lineX + col * colSpacing + randRange(-14, 14);
        const y = clamp(yCenter + yOff + randRange(-18, 18), 140, MAP_HEIGHT - 140);
        this.spawnEnemy(typeId, x, y);
      });
    };

    const rowSpan = clamp(spreadY / 6.5, 52, 86);
    placeLine(melee, baseX, 46, rowSpan);
    placeLine(ranged, baseX + 125, 42, rowSpan + 8);
    if (bosses.length) {
      bosses.forEach((typeId, idx) => {
        this.spawnEnemy(typeId, isOpening ? baseX + 180 : MAP_WIDTH - 140, MAP_HEIGHT * 0.5 + (idx - (bosses.length - 1) * 0.5) * 140);
      });
    }
    return batch.length;
  }

  startPlaying() {
    if (this.state === 'intro') {
      this.state = 'playing';
      this.clearSlashTiming();
      this.spawnFormationBatch(this.spawnQueue.length, 1220, 920, true);
      const reserve = this.stage.waves[0]?.reserve;
      if (reserve) {
        for (const group of reserve.groups) {
          for (let i = 0; i < group.count; i++) this.spawnQueue.push(group.type);
        }
        this.spawnTimer = reserve.firstDelay;
      }
    }
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.clearSlashTiming();
    } else if (this.state === 'paused') {
      this.state = 'playing';
    }
    return this.state;
  }

  // ---- Retreat & battlefield loot ----
  updateRetreatAvailability() {
    if (this.retreatAvailable) return true; // once offered, it stays offered
    if (this.state !== 'playing' && this.state !== 'paused') return false;
    let standing = 0;
    for (const a of this.allies) if (a.alive && !a.downed && !a.needsRescue) standing++;
    this.retreatAvailable = retreatLooksLikely({
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      standingAllies: standing,
      initialAllies: this.initialAllyCount || 0,
    });
    return this.retreatAvailable;
  }

  requestRetreat() {
    if (this.state !== 'playing') return false;
    this.updateRetreatAvailability();
    if (!this.retreatAvailable || this.retreatTimer !== null) return false;
    this.clearSlashTiming();
    this.retreatTimer = RETREAT_SECONDS;
    for (const ally of this.downedPeers || []) this.queuePeerEvacuation(ally.downed);
    return true;
  }

  udonMealAvailable() {
    const p = this.player, stall = this.udonStall;
    return this.state === 'playing' && this.visible !== false && stall && !stall.served &&
      p.hp > 0 && p.hp < p.maxHp && Math.hypot(p.x - stall.x, p.y - stall.y) <= UDON_REACH;
  }

  eatUdon() {
    if (!this.udonMealAvailable()) return 0;
    const p = this.player, stall = this.udonStall;
    const restored = udonHealAmount(p);
    if (!(restored > 0)) return 0;
    stall.served = true;
    p.hp += restored;
    this.addPopup(p.x, p.y - 49, 'うどんで回復 +' + restored, '#a7e8a9', 15, 1.15);
    this.spawnBurst(p.x, p.y - 12, '#f0d19b', 5, 55, 2.6);
    return restored;
  }

  updateCivilianRescue(dt) {
    const scene = this.civilianRescue;
    if (!scene || this.state !== 'playing' || this.visible === false || this.player.hp <= 0) return;
    if (scene.phase === 'waiting') {
      if (Math.hypot(this.player.x - scene.x, this.player.y - scene.y) > CIVILIAN_RESCUE_REACH
          || this.enemies.length > MAX_ACTIVE_ENEMIES - RESCUE_GUARD_OFFSETS.length) return;
      const kind = this.stage.timeOfDay === 'night' || (!this.stage.timeOfDay && this.stage.id >= 3) ? 'gaki' : 'ashigaru';
      for (const [x, y] of RESCUE_GUARD_OFFSETS) {
        const guard = this.spawnEnemy(kind, scene.x + x, scene.y + y);
        guard.civilianGuard = true;
        scene.foesLeft++;
      }
      scene.phase = 'active';
      this.addPopup(scene.x, scene.y - 70, 'こっちだ、助けてくれ！', '#ffe1a6', 18, 2.5);
    } else if (scene.phase === 'active') {
      scene.remaining = Math.max(0, scene.remaining - dt);
      if (scene.remaining <= 1e-9) {
        scene.phase = 'expired';
        scene.labelTime = 4;
      }
    } else if (scene.labelTime > 0) {
      scene.labelTime = Math.max(0, scene.labelTime - dt);
    }
  }

  updateCapturedWarrior() {
    const cage = this.capturedWarrior;
    if (!cage || cage.phase !== 'waiting' || this.state !== 'playing' || this.visible === false ||
        this.player.hp <= 0 || this.enemies.length > MAX_ACTIVE_ENEMIES - RESCUE_GUARD_OFFSETS.length ||
        Math.hypot(this.player.x-cage.x,this.player.y-cage.y) > PRISONER_NOTICE_REACH) return;
    const kind = this.stage.timeOfDay === 'night' || (!this.stage.timeOfDay && this.stage.id >= 3) ? 'gaki' : 'ashigaru';
    for (const [x,y] of RESCUE_GUARD_OFFSETS) {
      const guard = this.spawnEnemy(kind,cage.x+x,cage.y+y);
      guard.prisonerGuard = true;
      cage.foesLeft++;
    }
    cage.phase = 'guarded';
    this.addPopup(cage.x,cage.y-66,'牢に戦士がいる！','#e5d5f5',18,2);
  }

  prisonerReleaseAvailable() {
    const cage = this.capturedWarrior;
    return cage?.phase === 'unlocked' && this.state === 'playing' && this.visible !== false && this.player.hp > 0 &&
      Math.hypot(this.player.x-cage.x,this.player.y-cage.y) <= PRISONER_OPEN_REACH;
  }

  releaseCapturedWarrior() {
    if (!this.prisonerReleaseAvailable()) return false;
    const cage = this.capturedWarrior;
    cage.phase = 'freed';
    this.addPopup(cage.x,cage.y-66,'戦士を解放　勝利で補充候補へ','#bcebc3',17,3);
    this.spawnBurst(cage.x,cage.y-15,'#dbc2f0',7,60,2.6);
    return true;
  }

  countCivilianGuardDefeat(enemy) {
    const scene = this.civilianRescue;
    if (!enemy.civilianGuard || scene?.phase !== 'active') return;
    enemy.civilianGuard = false;
    if (--scene.foesLeft > 0) return;
    scene.phase = 'saved';
    scene.labelTime = 5;
    scene.reward = rollCivilianReward();
    const { kind, amount, label } = scene.reward;
    if (kind === 'merit') this.addBattleMerit('civilianRescue', amount);
    else this.pickedLoot[kind] = (this.pickedLoot[kind] || 0) + amount;
    this.addPopup(scene.x, scene.y - 50, '救出成功　' + label, '#bcebc3', 18, 2);
    this.spawnBurst(scene.x, scene.y - 15, '#e4d89a', 7, 70, 2.6);
  }

  spawnLootDrop(x, y, kind = 'forgeScrap') {
    // Leave room for rare boss seals even when the field is full of scrap.
    if (this.loot.length >= MAX_LOOT_ON_GROUND + (kind === SECRET_SEAL_ID ? 3 : 0)) return null;
    const drop = {
      id: `loot_${this.nextUnitId++}`,
      kind,
      x: clamp(x, 70, MAP_WIDTH - 70),
      y: clamp(y, 100, MAP_HEIGHT - 90),
      phase: (this.nextUnitId * 1.7) % 6.28,
      life: 0, // stays on the ground until picked up (or left behind)
    };
    this.loot.push(drop);
    return drop;
  }

  updateLootPickups() {
    if (!this.loot.length) return;
    const p = this.player;
    if (!(p.hp > 0)) return;
    const kept = [];
    for (const drop of this.loot) {
      const dx = p.x - drop.x;
      const dy = p.y - drop.y;
      if (dx * dx + dy * dy <= LOOT_PICKUP_RADIUS * LOOT_PICKUP_RADIUS) {
        this.pickedLoot[drop.kind] = (this.pickedLoot[drop.kind] || 0) + 1;
        this.addPopup(drop.x, drop.y - 26, `${drop.kind === SECRET_SEAL_ID ? SECRET_SEAL_LABEL : drop.kind === 'forgeScrap' ? '鍛冶くず' : drop.kind} +1`, '#fde68a', 14, 0.95);
        this.spawnBurst(drop.x, drop.y - 8, '#fde68a', 6, 70, 3);
      } else {
        kept.push(drop);
      }
    }
    this.loot = kept;
  }

  queueChatter(speaker, text, timer = 3.2, unit = null) {
    const entry = { speaker, portraitId: this.portraitIdForSpeaker(speaker), recruitPortrait: recruitPortrait(unit), text, timer };
    if (!this.chatter) this.chatter = entry;
    else if (this.chatterQueue.length < 4) this.chatterQueue.push(entry);
  }

  showWaveBanner(text, sub = '', timer = 2.4) {
    this.waveBanner = { text, sub, timer, maxTimer: timer };
  }

  addPopup(x, y, text, color = '#fff', size = 15, life = 0.72) {
    if (this.popups.length >= MAX_POPUPS) this.popups.shift();
    this.popups.push({ x, y, text, color, size, life, maxLife: life, vy: -42 });
  }

  addParticle(p) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  addDecal(x, y, kind, color, size = 18, angle = 0, alpha = 0.45) {
    this.pendingDecals.push({ x, y, kind, color, size, angle, alpha });
    if (this.pendingDecals.length > MAX_DECALS) this.pendingDecals.shift();
  }

  spawnBurst(x, y, color, count = 8, speed = 130, size = 4) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.addParticle({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        z: randRange(8, 22),
        vz: randRange(30, 90),
        size: size * (0.7 + Math.random() * 0.7),
        color,
        life: randRange(0.24, 0.52),
        maxLife: 0.52,
      });
    }
  }

  // Brief accent for timed follow-ups. Perfect third strike is the visibly distinct special:
  // gold double-crescent slash (renderer) plus a few sparks bound to the player's arc.
  spawnSlashAccent(p, angle, tier, special, range) {
    const perfect = tier === 'perfect';
    const color = special ? (perfect ? '#fde047' : '#7dd3fc') : (perfect ? '#fef3c7' : '#bae6fd');
    const count = special ? (perfect ? 12 : 9) : (perfect ? 6 : 4);
    const spread = special ? 1.5 : 0.8;
    for (let i = 0; i < count; i++) {
      const f = count === 1 ? 0.5 : i / (count - 1);
      const a = angle + (f - 0.5) * spread;
      const dist = range * (0.42 + 0.42 * ((i * 0.37) % 1));
      const ox = Math.cos(a) * dist;
      const oy = Math.sin(a) * dist * 0.55 - 24;
      const life = randRange(0.22, special ? 0.42 : 0.32);
      this.addParticle({
        x: p.x + ox,
        y: p.y + oy,
        vx: 0,
        vy: 0,
        z: randRange(4, 16),
        vz: randRange(26, 70),
        size: (special ? (perfect ? 5.4 : 4.6) : 3.4) * (0.75 + ((i * 0.61) % 1) * 0.5),
        color,
        life,
        maxLife: life,
        bound: 'player',
        ox,
        oy,
      });
    }
  }

  spawnEnemy(typeId, x, y) {
    const def = ENEMY_TYPES[typeId] || (isNightParade(this.stage) && PARADE_ENEMIES[typeId]);
    if (!def) return null;
    const isBoss = def.isBoss;
    const name = isBoss && this.stage.bossName ? this.stage.bossName : def.name;
    const enemy = {
      id: `enemy_${this.nextUnitId++}`,
      typeId,
      name,
      isYokai: def.isYokai,
      damageAffinity: def.damageAffinity,
      isBoss,
      lastStand: createLastStand(this.stage, this.waveIndex, isBoss),
      weapon: def.weapon,
      x: clamp(x, 80, MAP_WIDTH - 80),
      y: clamp(y, 110, MAP_HEIGHT - 110),
      vx: 0,
      vy: 0,
      radius: def.radius,
      hp: combatMagnitude(def.hp, 1),
      maxHp: combatMagnitude(def.hp, 1),
      atk: combatMagnitude(def.atk, 1),
      speed: def.speed,
      atkRange: def.atkRange,
      atkCooldown: def.atkCooldown,
      atkTimer: randRange(0.35, 1.0),
      ward: combatMagnitude(def.maxWard),
      maxWard: combatMagnitude(def.maxWard),
      brokenTimer: 0,
      merit: def.merit,
      color: def.color,
      trim: def.trim,
      facingX: -1,
      facingAngle: Math.PI,
      walkPhase: Math.random() * Math.PI * 2,
      swingAnim: 0,
      hurtFlash: 0,
      kbX: 0,
      kbY: 0,
      slowTimer: 0,
      slowFactor: 1,
      disruptedTimer: 0,
      bossSkillTimer: isBoss ? 3.5 : 0,
      alive: true,
    };
    this.enemies.push(enemy);
    if (isBoss) {
      this.showWaveBanner(`強敵出現  ${name}`, enemy.lastStand ? '鍛え抜いた者で護りを崩せ！' : def.isYokai ? '霊障を破魔で砕け！' : '囲まれぬよう討ち取れ！', 2.5);
      this.shake = Math.max(this.shake, 9);
    }
    return enemy;
  }

  // Reactions are presentation plus a short, bounded action interruption.
  // HP-zero casualties still use the separate permanent/temporary rescue path.
  startImpactReaction(actor, damage, angle, impulse, useExistingPush = false) {
    if (!actor || actor.hp <= 0 || actor.alive === false || actor.downed ||
        !(damage > 0) || !Number.isFinite(damage) || !Number.isFinite(impulse) || actor.reactionPhase ||
        actor.reactionGrace > 0 || (actor.isBoss && impulse < 85)) return false;
    const magnitude = Math.max(0, Math.min(190, impulse));
    const strong = !actor.isBoss && (magnitude >= 100 ||
      (magnitude >= 55 && damage >= (actor.maxHp || 100) * .28));
    const duration = strong ? .32 : actor.isBoss ? .10 : .14;
    const dir = Number.isFinite(angle) ? angle : actor.facingX < 0 ? 0 : Math.PI;
    actor.reactionPhase = strong ? 'down' : 'stagger';
    actor.reactionTime = actor.reactionDuration = duration;
    actor.reactionDir = Math.abs(Math.cos(dir)) < .05 ? (actor.facingX < 0 ? 1 : -1) : (Math.cos(dir) < 0 ? -1 : 1);
    if (!useExistingPush) {
      actor.reactionVx = Math.cos(dir) * magnitude;
      actor.reactionVy = Math.sin(dir) * magnitude;
    }
    if (actor === this.player) {
      this.cancelSlash();
      actor.smokeStepTimer = 0;
      actor.moving = false;
    } else {
      actor.attackMotion = null;
      actor.meleeWeaponTime = 0;
      actor.meleeWeaponTarget = null;
      actor.swingAnim = 0;
    }
    return true;
  }

  clearImpactReaction(actor) {
    actor.reactionPhase = null;
    actor.reactionTime = actor.reactionDuration = 0;
    actor.reactionVx = actor.reactionVy = actor.reactionGrace = 0;
  }

  advanceImpactReaction(actor, dt) {
    if (!actor.reactionPhase) {
      if (actor.reactionGrace > 0) actor.reactionGrace = Math.max(0, actor.reactionGrace - dt);
      return false;
    }
    const vx = actor.reactionVx || 0, vy = actor.reactionVy || 0;
    if (Math.abs(vx) + Math.abs(vy) > 1) {
      actor.x += vx * dt;
      actor.y += vy * dt;
      this.resolveObstacles(actor);
      const decay = Math.pow(.002, dt);
      actor.reactionVx *= decay;
      actor.reactionVy *= decay;
    }
    actor.reactionTime -= dt;
    if (actor.reactionTime <= 1e-9) {
      if (actor.reactionPhase === 'down') {
        actor.reactionPhase = 'rise';
        actor.reactionDuration = .20;
        actor.reactionTime = Math.max(0, .20 + actor.reactionTime);
        actor.reactionVx = actor.reactionVy = 0;
      } else {
        this.clearImpactReaction(actor);
        actor.reactionGrace = .42;
      }
    }
    return true;
  }

  handleAllyDeath(ally) {
    if (!ally.alive || ally.downed) return;
    ally.hp = 0;
    ally.alive = false;
    this.clearImpactReaction(ally);
    ally.meleeWeaponTime = 0;
    ally.meleeWeaponTarget = null;

    if (ally.isStoryNpc) {
      // 主要キャラは戦死せず「気絶」扱い（その戦のみ離脱、ストーリーに支障を出さない）
      ally.fainted = true;
      this.dyingUnits.push({
        kind: 'human',
        unit: { id: ally.id, weapon: ally.weapon },
        fainted: true,
        x: ally.x,
        y: ally.y,
        vx: -ally.facingX * 28,
        vy: randRange(-12, 12),
        facingX: ally.facingX,
        rotDir: ally.facingX >= 0 ? -1 : 1,
        life: 0.72,
        maxLife: 0.72,
      });
      this.spawnBurst(ally.x, ally.y - 14, '#fde68a', 8, 70, 3.2);
      this.addPopup(ally.x, ally.y - 54, `${ally.name} 気絶…`, '#fcd34d', 16, 1.45);
      this.queueChatter(ally.name, 'くっ……意識が……すまん、あとは頼む……！', 2.8, ally);
      return;
    }

    const permanentPeer = !!ally.isPeer;
    const life = permanentPeer ? 4.2 : 0.56;
    const pending = permanentPeer && !ally.rescueUsed;
    const effect = {
      kind: 'human',
      unit: { id: ally.id, weapon: ally.weapon, isPeer: permanentPeer,
        appearance: ally.appearance, gender: ally.gender, fieldLook: ally.fieldLook,
        equipment: ally.equipment, soldierWeapon: ally.soldierWeapon },
      permanentPeer,
      pending,
      confirmedLife: permanentPeer && !pending ? life : null,
      fainted: false,
      x: ally.x,
      y: ally.y,
      vx: -ally.facingX * randRange(55, 115),
      vy: randRange(-35, 35),
      facingX: ally.facingX,
      rotDir: ally.facingX >= 0 ? -1 : 1,
      life,
      maxLife: life,
    };
    this.dyingUnits.push(effect);
    if (pending) {
      ally.attackMotion = null;
      ally.needsRescue = false;
      ally.downed = { effect, remaining: 4, checkIn: 0, playerWasOutside: dist(this.player.x, this.player.y, ally.x, ally.y) > 60 };
      if (Number.isFinite(this.retreatTimer)) this.queuePeerEvacuation(ally.downed);
      (this.downedPeers ||= new Set()).add(ally);
      return;
    }
    if (!permanentPeer) {
      this.spawnBurst(ally.x, ally.y - 16, '#7f1d1d', 7, 115, 4);
      this.addDecal(ally.x, ally.y, 'ink', 'rgba(110,16,20,0.44)', 18, Math.random() * Math.PI * 2, 0.5);
    }
    if (permanentPeer) this.confirmPeerDeath(ally);
  }

  queuePeerEvacuation(down) {
    if (!(down?.remaining > 0)) return;
    down.evacuationWaiting = true;
    down.effect.evacuationWaiting = true;
  }

  safePeerHelper(a) {
    if (a.weapon !== 'bow' || !a.alive || a.reactionPhase || a.hp < a.maxHp * .6 || a.fearTimer > 0 ||
        a.attackMotion || a.swingAnim > 0 || a.needsRescue) return false;
    return !this.enemies?.some(e => e.alive && dist(a.x, a.y, e.x, e.y) < 72);
  }

  resolveDownedPeers(dt, won, retreating = false) {
    if (!this.downedPeers?.size) return 0;
    let evacuated = 0;
    for (const ally of this.downedPeers) {
      const down = ally.downed;
      if (!down) continue;
      // The rescue radius and helper destination follow the visible fallen body.
      ally.x = down.effect.x;
      ally.y = down.effect.y;
      const remaining = down.remaining - dt;
      down.remaining = remaining > 1e-9 ? remaining : 0;
      down.effect.rescueRemaining = down.remaining;
      const dx = this.player.x - ally.x;
      const dy = this.player.y - ally.y;
      const nearby = this.player.hp > 0 && dx * dx + dy * dy <= 60 * 60;
      const canRescue = won === undefined && down.remaining > 0 && down.remaining <= 3.72;
      if (!nearby) down.playerWasOutside = true;
      const playerRescue = canRescue && nearby;
      down.checkIn -= dt;
      if (won === undefined && !playerRescue && down.remaining > 0 && down.checkIn <= 0) {
        down.checkIn = .24;
        if (down.helper && !this.safePeerHelper(down.helper)) {
          down.helper.helpDownedPeer = null;
          down.helper = null;
          this.peerHelper = null;
        }
        if (!down.helper && !this.peerHelper) {
          let nearest = 136;
          for (const a of this.allies) {
            const distance = dist(a.x, a.y, ally.x, ally.y);
            if (distance >= nearest || !this.safePeerHelper(a)) continue;
            nearest = distance;
            down.helper = a;
          }
          if (down.helper) {
            down.helper.helpDownedPeer = ally;
            this.peerHelper = down.helper;
          }
        }
      }
      const helper = down.helper;
      const allyRescue = canRescue && !playerRescue && helper &&
        dist(helper.x, helper.y, ally.x, ally.y) <= 30 && this.safePeerHelper(helper);
      const evacuation = retreating && (down.evacuationWaiting || down.remaining > 0);
      if (won === true || evacuation || playerRescue || allyRescue) {
        if (evacuation) evacuated++;
        ally.downed = null;
        down.effect.life = 0;
        ally.rescueUsed = true;
        ally.alive = true;
        ally.hp = Math.max(1, Math.ceil(ally.maxHp * 28 / 100));
        ally.atkTimer = Math.max(ally.atkTimer || 0, .6);
        ally.hurtFlash = 0;
        ally.vx = ally.vy = 0;
        ally.downedRescueHp = ally.hp;
        if (playerRescue && (down.playerWasOutside || this.player.moving)) {
          this.rescued++;
          this.addBattleMerit('rescue', 18);
        }
      } else if (won === false || (down.remaining <= 0 && !down.evacuationWaiting)) {
        ally.downed = null;
        down.effect.pending = false;
        down.effect.evacuationWaiting = false;
        down.effect.life = Math.min(down.effect.maxLife - .9, Math.max(1.6, down.effect.life));
        down.effect.confirmedLife = down.effect.life;
        this.confirmPeerDeath(ally);
      }
      if (!ally.downed) {
        this.downedPeers.delete(ally);
        if (helper) {
          helper.helpDownedPeer = null;
          this.peerHelper = null;
        }
      }
    }
    return evacuated;
  }

  confirmPeerDeath(ally) {
      this.deadPeerCount++;
      if (this.deathChatterCooldown <= 0) {
        this.deathChatterCooldown = 4.5;
        const survivor = this.allies.find(o => o.alive && (o.isStoryNpc || o.isPeer) && o !== ally);
        if (survivor) {
          this.queueChatter(survivor.name, `${ally.name}がやられた……！ 気を抜くな、押し返すぞ！`, 3.0, survivor);
        }
      }
  }

  // ---- Player Actions ----
  triggerSlash() {
    if (this.player.reactionPhase) return false;
    if (this.state !== 'playing') return false;
    const primary = specializedPrimary(this.heroClassDef?.kit?.primary || { type: 'slash' }, this.player.specialization);
    if (primary.type !== 'slash') {
      this.clearSlashTiming();
      return this.triggerHeroPrimary(primary);
    }
    const p = this.player;
    if (p.dashTimer > 0 || p.smokeStepTimer > 0) return false;
    if (p.soldierWeapon && p.soldierWeapon !== 'sword') return this.startAlternateMelee();
    if (p.slashCooldown > 0 || p.slashAnim > 0) {
      this.registerSlashTap();
      return false;
    }
    let enhanced = null;
    let lateTap = false;
    if (p.bufferedSlash) {
      enhanced = p.bufferedSlash.enhanced;
      p.bufferedSlash = null;
    } else {
      // A direct tap after the recovery window is late: ordinary first slash, chain reset.
      p.comboStep = 0;
      p.comboResetTimer = 0;
      lateTap = true;
    }
    this.startSoldierSlash(enhanced);
    if (lateTap) p.slashTimingGrade = 'late';
    return true;
  }

  startAlternateMelee() {
    const p = this.player;
    const kit = SOLDIER_WEAPONS[p.soldierWeapon];
    if (this.heroClass !== 'soldier' || !kit?.duration || p.reactionPhase ||
        this.state !== 'playing' || p.slashCooldown > 0 || p.meleeWeaponTime > 0 ||
        p.dashTimer > 0 || p.smokeStepTimer > 0) return false;
    this.clearSlashTiming();
    p.meleeWeaponAngle = p.facingAngle;
    p.meleeWeaponTime = p.meleeWeaponDuration = kit.duration;
    p.meleeWeaponContact = kit.contact;
    p.slashCooldown = kit.duration;
    return true;
  }

  startSoldierSlash(enhanced = null) {
    const p = this.player;
    const target = this.findNearestHostile(p.x, p.y, 175, 'physical');
    if (target) {
      p.facingAngle = Math.atan2(target.y - p.y, target.x - p.x);
      p.facingX = Math.cos(p.facingAngle) >= -0.05 ? 1 : -1;
    }
    const step = p.comboStep;
    p.slashStep = step;
    p.slashEnhanced = step > 0 && (enhanced === 'perfect' || enhanced === 'good') ? enhanced : null;
    p.slashCooldown = step === 2 ? 0.36 : SLASH_DURATION;
    p.slashAnim = SLASH_DURATION;
    p.slashAngle = p.facingAngle;
    p.pendingSlash = step;
    p.slashTimingConsumed = false;
    p.slashTimingGrade = null;
    p.bufferedSlash = null;
  }

  // Exactly one tap edge is judged per slash stage; extra/held presses never re-arm it.
  registerSlashTap() {
    const p = this.player;
    if (p.slashTimingConsumed) {
      // A second physical press before the next beat keeps the ordinary buffer,
      // but cannot keep a precision award. System autorepeat is filtered by UI.
      if (p.bufferedSlash?.enhanced) p.bufferedSlash.enhanced = null;
      return null;
    }
    p.slashTimingConsumed = true;
    const grade = slashTimingGrade(p.slashAnim);
    p.slashTimingGrade = grade;
    if (grade === 'perfect' || grade === 'good') {
      // Timed follow-up taps (2nd/3rd) upgrade the next strike; after step 2 the cycle restarts.
      p.bufferedSlash = { enhanced: slashCanEnhanceNext(p) ? grade : null };
      if (p.slashStep >= 2) {
        p.comboStep = 0;
        p.comboResetTimer = 0;
      }
    } else if (grade === 'late') {
      p.comboStep = 0;
      p.comboResetTimer = 0;
      p.bufferedSlash = { enhanced: null };
    } else {
      // Early tap: ignored for technique, but ordinary chain input can still be buffered.
      p.bufferedSlash = { enhanced: null };
    }
    return grade;
  }

  clearSlashTiming() {
    const p = this.player;
    if (!p) return;
    p.bufferedSlash = null;
    p.slashEnhanced = null;
    p.slashTimingConsumed = p.slashAnim > 0;
    p.slashTimingGrade = null;
  }

  // 職ごとの通常攻撃。実体のある矢・符・投げ道具を放ち、放出位置は描画と同じ足元基準。
  triggerHeroPrimary(primary) {
    if (this.player.reactionPhase) return false;
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.slashCooldown > 0 || p.dashTimer > 0 || p.smokeStepTimer > 0 || p.pendingRelease || p.ninjaMeleeAnim > 0) return false;
    this.clearSlashTiming();
    if (this.heroClass === 'shinobi' && primary.type === 'throw') return this.startNinjaThrow(primary);

    const travel = Math.hypot(this.input.mx, this.input.my);
    const aimAxis = travel > .15 ? Math.atan2(this.input.my, this.input.mx) : p.facingAngle;
    const ux = Math.cos(aimAxis), uy = Math.sin(aimAxis);
    let facingX = Math.abs(ux) > .12 ? (ux >= 0 ? 1 : -1) : p.facingX;
    // Small forward assist only; never spin the player or snap backwards to the nearest enemy.
    let target = null, best = primary.range;
    const scan = units => {
      for (const e of units) {
        if (!e.alive || !acceptsAttack(e, primary.sacred || primary.type === 'ofuda' ? 'spirit' : 'physical')) continue;
        const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
        if (d < 26 || d >= best || (dx*ux + dy*uy) / d < .80) continue;
        target = e;
        best = d;
      }
    };
    scan(this.enemies);
    if (!target) scan(this.rifts);
    if (target && Math.abs(target.x - p.x) > 6) facingX = target.x > p.x ? 1 : -1;
    const release = heroReleasePoint(this.heroClass, p.x, p.y, facingX);
    // Ground-coordinate simulation: the effect leaves the hand and reaches the ground
    // near the attack line. Elevated hands are not invisible projectile hitboxes.
    const tx = target ? target.x : p.x + ux * primary.range;
    const ty = target ? target.y : p.y + uy * primary.range;
    const aim = Math.atan2(ty - release.y, tx - release.x);

    p.facingX = facingX;
    p.facingAngle = aimAxis;
    p.slashAngle = aim;
    p.bowAimAngle = aim;
    p.releasePose = false;
    p.slashCooldown = primary.cooldown;
    p.slashAnim = 0;
    p.actionDuration = Math.max(0.08, (primary.windup || 0) + (primary.recovery || 0.16));
    p.actionAnim = p.actionDuration;
    p.pendingRelease = {
      type: primary.type,
      sacred: Boolean(primary.sacred),
      angle: aim,
      facingX,
      time: Math.max(0, primary.windup || 0),
      weapon: primary.weapon || null,
    };
    if (p.pendingRelease.time <= 0) {
      const rel = p.pendingRelease;
      p.pendingRelease = null;
      this.resolveHeroPrimaryRelease(rel);
    }
    return true;
  }

  ninjaAimVisible(target, range) {
    const p=this.player, i=this.input;
    return aimVisibleFrom(p.x,p.y,target,this.pillars,this.camX,this.camY,i.viewHalfW ?? Infinity,i.viewHalfH ?? Infinity,range);
  }

  ninjaThrowTargetVisible(target, range) {
    return target && target.x >= 0 && target.x <= MAP_WIDTH &&
      target.y >= 0 && target.y <= MAP_HEIGHT && this.ninjaAimVisible(target, range);
  }

  pickNinjaTarget(range, heading, directional, forThrow = false) {
    const p=this.player, ux=Math.cos(heading),uy=Math.sin(heading);
    let best=null, nearest=range;
    const scan = units => {
      for (const e of units) {
        if (!acceptsAttack(e, 'physical')) continue;
        if (!(forThrow ? this.ninjaThrowTargetVisible(e, range) : this.ninjaAimVisible(e, range))) continue;
        const dx=e.x-p.x,dy=e.y-p.y,d=Math.hypot(dx,dy);
        if (d>nearest || (directional && (dx*ux+dy*uy)/d < .62)) continue;
        if (d===nearest && best && String(e.id)>=String(best.id)) continue;
        best=e;nearest=d;
      }
    };
    scan(this.enemies);
    if (!best) scan(this.rifts);
    return best;
  }

  ninjaAimAxis() {
    const {mx,my}=this.input;
    const directional=Math.hypot(mx,my)>.15;
    return { heading:directional?Math.atan2(my,mx):this.player.facingAngle, directional };
  }

  startNinjaThrow(primary) {
    const p=this.player, {heading}=this.ninjaAimAxis();
    p.facingAngle=heading; // Keep the walk/camera heading; facingX is the painted attack pose.
    const cosHeading=Math.cos(heading);
    const fallbackFacingX=Math.abs(cosHeading)>.08?(cosHeading>0?1:-1):p.facingX;
    p.slashCooldown=primary.cooldown;
    p.releasePose=false;
    p.actionDuration=primary.windup+primary.recovery;
    p.actionAnim=p.actionDuration;
    p.pendingRelease={
      type:'throw', weapon:'shuriken', time:primary.windup, heading, fallbackFacingX,
      target:null, range:primary.range,
    };
    this.updateNinjaThrowAim(p.pendingRelease);
    return true;
  }

  updateNinjaThrowAim(rel) {
    const p=this.player;
    if (!this.ninjaThrowTargetVisible(rel.target, rel.range)) {
      // Movement affects only the no-target fallback, never the lock-on scan.
      rel.target=this.pickNinjaTarget(rel.range, 0, false, true);
    }
    const target=rel.target;
    // The playfield is planar. Never subtract a screen-space hand height from the target vector.
    rel.angle=target?Math.atan2(target.y-p.y,target.x-p.x):rel.heading;
    const dx=Math.cos(rel.angle);
    rel.facingX=Math.abs(dx)>.08?(dx>0?1:-1):rel.fallbackFacingX;
    p.facingX=rel.facingX;
    p.ninjaAim=target?{x:target.x,y:target.y}:null;
  }

  resolveNinjaThrow(rel) {
    const p=this.player, primary=this.heroClassDef.kit.primary;
    const dx=Math.cos(rel.angle),dy=Math.sin(rel.angle),life=primary.range/primary.speed;
    const dir=rel.facingX;
    p.facingX=dir;p.releasePose=true;
    p.ninjaAim=null;
    const pr={
      team:'ally', kind:'shuriken', owner:'player',heroPrimary:'throw',life,
      x:p.x,y:p.y,vx:dx*primary.speed,vy:dy*primary.speed,speed:primary.speed,
      radius:primary.radius,dmg:Math.round(this.stats.slashDmg*primary.dmgMult),knock:primary.knock,
      ninjaLaunch:{x:p.x,y:p.y,dir,life},
    };
    this.projectiles.push(pr);
    const hand=ninjaThrowHand(p.x,p.y,dir);
    this.spawnBurst(hand.x,hand.y,'#e2edf4',3,46,2.2);
    sfx.slash(0);
    return pr;
  }

  triggerUtility() {
    if (this.player.reactionPhase) return false;
    if (this.heroClass === 'shinobi') return this.triggerNinjaMelee();
    return this.triggerBarrier();
  }

  triggerNinjaMelee() {
    if (this.player.reactionPhase) return false;
    const p=this.player, cfg=this.heroClassDef?.kit?.utility;
    if (this.state!=='playing' || !cfg || p.ninjaMeleeCooldown>0 || p.dashTimer>0 ||
        p.smokeStepTimer>0 || p.pendingRelease || p.actionAnim>0) return false;
    this.clearSlashTiming();
    const {heading,directional}=this.ninjaAimAxis();
    const target=this.pickNinjaTarget(cfg.range+12,heading,directional);
    const angle=target?Math.atan2(target.y-p.y,target.x-p.x):heading;
    if(Math.abs(Math.cos(angle))>.08)p.facingX=Math.cos(angle)>0?1:-1;
    p.ninjaMeleeCooldown=cfg.cooldown;p.ninjaMeleeAnim=cfg.windup+cfg.recovery;
    p.pendingNinjaMelee={angle,time:cfg.windup,dir:p.facingX};
    return true;
  }

  resolveNinjaMelee({angle,dir}) {
    const p=this.player,cfg=this.heroClassDef.kit.utility;
    p.facingX=dir;
    this.slashes.push({x:p.x,y:p.y,angle,range:cfg.range,arc:cfg.arc,step:0,ninja:true,life:.18,maxLife:.18});
    const candidates=[...this.enemies,...this.rifts];
    let nearest=null,best=Infinity;
    for (const e of candidates) {
      const d=dist(p.x,p.y,e.x,e.y);
      if(d>=best||!this.ninjaAimVisible(e,cfg.range+(e.radius||10))||
         Math.abs(angleDiff(Math.atan2(e.y-p.y,e.x-p.x),angle))>cfg.arc*.5) continue;
      nearest=e;best=d;
    }
    const dmg=this.stats.slashDmg*cfg.dmgMult;
    if (nearest && this.rifts.includes(nearest)) this.damageRift(nearest,Math.round(dmg*.7), true);
    else if (nearest) {
      const res=computeDamage({baseDamage:dmg,kind:'physical',targetIsYokai:nearest.isYokai,targetWard:nearest.ward,targetBroken:nearest.brokenTimer>0,harmony:this.stats.harmony});
      this.applyEnemyDamage(nearest,res,angle,cfg.knock,'player');
    }
    sfx.slash(0);
  }

  resolveHeroPrimaryRelease(rel) {
    if (this.heroClass === 'shinobi' && rel.type === 'throw') return this.resolveNinjaThrow(rel);
    const p = this.player;
    const primary = specializedPrimary(this.heroClassDef.kit.primary, p.specialization);
    const point = heroReleasePoint(this.heroClass, p.x, p.y, rel.facingX);
    const speed = primary.speed;
    p.facingX = rel.facingX;
    p.releasePose = true;

    const proj = {
      team: 'ally',
      kind: rel.type === 'arrow' ? 'arrow' : rel.type === 'ofuda' ? 'talisman' : (rel.weapon || 'shuriken'),
      owner: 'player',
      heroPrimary: rel.type,
      sacred: Boolean(rel.sacred),
      knock: primary.knock,
      focused: rel.type === 'ofuda',
      x: point.x,
      y: point.y,
      vx: Math.cos(rel.angle) * speed,
      vy: Math.sin(rel.angle) * speed,
      speed,
      dmg: Math.round(((rel.type === 'ofuda' || rel.sacred) ? this.stats.talismanDmg : this.stats.slashDmg) * (primary.dmgMult || 1)),
      targetId: null, // Focused normal ofuda travel straight. Only the spirit-cost skill homes.
      life: primary.range / speed,
      radius: primary.radius || 6,
    };
    if (rel.type === 'arrow') {
      proj.bowLaunch = bowLaunchFor(p, 'hero', rel.facingX, rel.angle, proj.life);
      if (rel.sacred) this.projectiles.push(proj);
      else {
        pushClassUpArrow(this,proj,p);
        this.useSecretArt(p, 'arrow-release', { projectile: proj });
      }
    } else this.projectiles.push(proj);
    this.spawnBurst(point.x, point.y, rel.type === 'ofuda' ? '#38bdf8' : '#f1f5f9', 4, 65, 2.6);
    if (rel.type === 'ofuda' || rel.sacred) sfx.talisman();
    else sfx.slash(0);
    return proj;
  }

  triggerSecondary() {
    if (this.player.reactionPhase) return false;
    if (this.state !== 'playing') return false;
    const secondary = this.heroClassDef?.kit?.secondary || { type: 'talisman' };
    if (secondary.type === 'smoke_step') return this.triggerSmokeStep(secondary);
    if (canUseSacredArrow(this.heroClass, this.stats)) {
      const p = this.player;
      if (p.talismanCooldown > 0) return false;
      if (p.spirit < this.stats.talismanCost) {
        this.addPopup(p.x, p.y - 48, '霊力不足', '#93c5fd', 13, .55);
        return false;
      }
      const primary = specializedPrimary(this.heroClassDef.kit.primary, p.specialization);
      if (!this.triggerHeroPrimary({ ...primary, sacred: true })) return false;
      p.spirit -= this.stats.talismanCost;
      p.talismanCooldown = .55;
      return true;
    }
    return this.triggerTalisman();
  }

  // 忍者の煙歩: 短い踏み込みと煙。無敵はなく、煙に入った敵の足と攻撃を僅かに鈍らせる。
  triggerSmokeStep(cfg) {
    if (this.player.reactionPhase) return false;
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.specialization==='bind') cfg={...cfg,radius:cfg.radius*1.35,smokeDuration:cfg.smokeDuration*1.35,slowFactor:.29,slowDuration:1.9,disrupt:.72};
    if (p.dashTimer > 0 || p.smokeStepTimer > 0 || p.smokeStepCooldown > 0) return false;
    const activePlayerSmoke = (this.smokeClouds || []).filter(c => c.playerControl && c.life > 0).length;
    if (activePlayerSmoke >= (cfg.maxActive || 2)) return false;

    let dx = this.input.mx;
    let dy = this.input.my;
    if (Math.hypot(dx, dy) < 0.1) {
      dx = Math.cos(p.facingAngle);
      dy = Math.sin(p.facingAngle);
    } else {
      const m = Math.hypot(dx, dy);
      dx /= m;
      dy /= m;
    }
    this.cancelSlash();
    p.smokeStepTimer = cfg.duration;
    p.smokeStepCooldown = cfg.cooldown;
    p.smokeStepVx = dx * cfg.speed;
    p.smokeStepVy = dy * cfg.speed;
    p.facingAngle = Math.atan2(dy, dx);
    p.facingX = dx >= -0.05 ? 1 : -1;
    this.smokeClouds.push({
      id: `smoke_player_${this.nextUnitId++}`,
      ownerId: 'player',
      playerControl: true,
      x: p.x,
      y: p.y,
      radius: cfg.radius,
      life: cfg.smokeDuration,
      maxLife: cfg.smokeDuration,
      slowFactor: cfg.slowFactor,
      slowDuration: cfg.slowDuration,
      disrupt: cfg.disrupt,
    });
    if(p.specialization==='trap') {
      this.placeCaltrops(p,p.x,p.y);
      p.specializationCue='trap'; p.specializationCueUntil=this.time+.65;
    }
    this.spawnBurst(p.x, p.y - 12, '#cbd5e1', 10, 72, 5.4);
    sfx.dash();
    return true;
  }

  resolveSlashContact(step, alternative = null) {
    const p = this.player;
    p.facingAngle = alternative ? p.meleeWeaponAngle : p.slashAngle;
    p.facingX = Math.cos(p.facingAngle) >= -0.05 ? 1 : -1;
    p.comboStep = alternative ? 0 : (step + 1) % 3;
    p.comboResetTimer = alternative ? 0 : .78;

    const lunge = alternative ? 0 : step === 2 ? 14 : 8;
    p.x += Math.cos(p.facingAngle) * lunge;
    p.y += Math.sin(p.facingAngle) * lunge;
    this.resolveObstacles(p);

    const profile = alternative || slashStrikeProfile(step, p.slashEnhanced);
    const range = this.stats.slashRange * profile.rangeMult;
    const arc = this.stats.slashArc * profile.arcMult;
    const dmgBase = this.stats.slashDmg * profile.damageMult;

    sfx.bladeSwing(step);
    this.slashes.push({
      x: p.x,
      y: p.y,
      angle: p.facingAngle,
      range,
      arc,
      step,
      enhanced: profile.enhanced,
      special: profile.special,
      meleeWeapon: alternative ? p.soldierWeapon : undefined,
      unified: this.stats.harmony.mode === 'unified',
      life: 0.22,
      maxLife: 0.22,
    });
    if (profile.enhanced) this.spawnSlashAccent(p, p.facingAngle, profile.enhanced, profile.special, range);
    this.addDecal(
      p.x + Math.cos(p.facingAngle) * range * 0.48,
      p.y + Math.sin(p.facingAngle) * range * 0.48,
      'slash',
      'rgba(20,16,18,0.22)',
      range * 0.42,
      p.facingAngle,
      0.32
    );

    let hitAny = false;
    let resistedAny = false;
    let brokeAny = false;
    this._slashSpiritGained = 0;
    this._slashSpiritCap = Math.round(this.stats.spiritGainPerHit * 2.6);

    let contacts = 0;
    for (const e of this.enemies) {
      if (alternative && contacts >= alternative.maxTargets) break;
      if (!e.alive) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d > range + e.radius) continue;
      const ang = Math.atan2(e.y - p.y, e.x - p.x);
      if (Math.abs(angleDiff(ang, p.facingAngle)) > arc * 0.55) continue;

      hitAny = true;
      contacts++;
      const res = computeDamage({
        baseDamage: dmgBase,
        kind: 'physical',
        targetIsYokai: e.isYokai,
        targetWard: e.ward,
        targetBroken: e.brokenTimer > 0,
        harmony: this.stats.harmony,
      });
      const hpBefore = e.hp;
      const wardBefore = e.ward;
      this.applyEnemyDamage(e, res, p.facingAngle, profile.knock, 'player', 'melee');
      const landed = this.classMeritCredit?.landed;
      // Team kill credit is separate from a soldier making real contact, including a finishing blow.
      if (this.heroClass === 'soldier' && (e.hp < hpBefore || e.ward < wardBefore) &&
          e.id != null && landed?.size < 20) landed.add(e.id);
      if (res.resisted) resistedAny = true;
      if (res.brokeWard) brokeAny = true;
    }

    for (const r of this.rifts) {
      if (!r.alive) continue;
      const d = dist(p.x, p.y, r.x, r.y);
      if (d > range + r.radius) continue;
      const ang = Math.atan2(r.y - p.y, r.x - p.x);
      if (Math.abs(angleDiff(ang, p.facingAngle)) > arc * 0.65) continue;
      hitAny = true;
      this.damageRift(r, Math.round(dmgBase * 0.85), true);
    }

    // 飛来する敵の矢を斬撃で叩き落とす（パリィ）
    let deflectedCount = 0;
    for (const pr of alternative ? [] : this.projectiles) {
      if (pr.life <= 0) continue;
      if (canDeflectProjectile({
        playerX: p.x,
        playerY: p.y,
        facingAngle: p.facingAngle,
        slashRange: range,
        slashArc: arc,
        projX: pr.x,
        projY: pr.y,
        projKind: pr.kind,
        projTeam: pr.team,
      })) {
        pr.life = 0;
        deflectedCount++;
        this.spawnBurst(pr.x, pr.y, '#fde047', 7, 125, 3.2);
        this.addPopup(pr.x, pr.y - 24, '弾!', '#fde047', 16, 0.62);
      }
    }
    if (deflectedCount > 0) {
      p.spirit = Math.min(p.maxSpirit, p.spirit + deflectedCount * 6);
      this.addBattleMerit('parries', deflectedCount * 3);
      this.combo += deflectedCount;
      this.comboTimer = 2.6;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.hitstop = Math.max(this.hitstop, 0.016);
      sfx.deflect();
    }

    if (hitAny) {
      this.hitstop = Math.max(this.hitstop, profile.special ? 0.055 : profile.enhanced ? 0.035 : 0.02);
      this.shake = Math.max(this.shake, brokeAny ? 8 : profile.special ? 5 : profile.enhanced ? 3.2 : 2.0);
      if (brokeAny) sfx.wardBreak();
      else if (resistedAny) sfx.resist();
      else sfx.hit();
    }
    return true;
  }

  triggerTalisman() {
    if (this.player.reactionPhase) return false;
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.talismanCooldown > 0) return false;
    if (p.spirit < this.stats.talismanCost) {
      this.addPopup(p.x, p.y - 48, '霊力不足', '#93c5fd', 13, 0.55);
      return false;
    }
    this.clearSlashTiming();
    p.spirit -= this.stats.talismanCost;
    p.talismanCooldown = 0.34;
    p.autoGuardPause = .24;

    const targets = this.pickTalismanTargets(this.stats.talismanCount);
    const usesHand = this.heroClass === 'caster';
    if (usesHand && !p.pendingRelease && !p.releasePose && targets[0]) {
      p.facingX = targets[0].x >= p.x ? 1 : -1;
    }
    const release = usesHand ? heroReleasePoint(this.heroClass, p.x, p.y, p.facingX) : null;
    sfx.talisman();
    for (let i = 0; i < this.stats.talismanCount; i++) {
      const target = targets[i % Math.max(1, targets.length)] || null;
      const baseAngle = target ? Math.atan2(target.y - (release?.y ?? p.y), target.x - (release?.x ?? p.x)) : p.facingAngle;
      const spread = this.stats.talismanCount > 1 ? (i - (this.stats.talismanCount - 1) / 2) * 0.2 : 0;
      const ang = baseAngle + spread;
      if (target && !usesHand && p.slashAnim <= 0 && !p.pendingRelease && !p.releasePose) p.facingX = Math.cos(baseAngle) >= -0.05 ? 1 : -1;
      this.projectiles.push({
        team: 'ally',
        kind: 'talisman',
        owner: 'player',
        x: release ? release.x : p.x + Math.cos(ang) * 16,
        y: release ? release.y : p.y + Math.sin(ang) * 16,
        vx: Math.cos(ang) * 400,
        vy: Math.sin(ang) * 400,
        speed: 420,
        dmg: this.stats.talismanDmg,
        targetId: target?.id || null,
        life: 1.05,
        radius: 10,
      });
    }
    this.spawnBurst(p.x, p.y - 12, '#38bdf8', 6, 85, 3.5);
    return true;
  }

  triggerBarrier() {
    if (this.player.reactionPhase) return false;
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.barrierCooldown > 0) return false;
    if (p.spirit < this.stats.barrierCost) {
      this.addPopup(p.x, p.y - 48, '霊力不足', '#93c5fd', 13, 0.55);
      return false;
    }
    this.clearSlashTiming();
    p.spirit -= this.stats.barrierCost;
    p.barrierCooldown = 2.1;
    p.autoGuardPause = .24;
    p.invuln = Math.max(p.invuln, 0.25);

    const rad = this.stats.barrierRadius;
    sfx.barrier();
    this.shake = Math.max(this.shake, 7);
    this.barriers.push({
      x: p.x,
      y: p.y,
      radius: rad,
      unified: this.stats.harmony.mode === 'unified',
      life: 0.72,
      maxLife: 0.72,
    });
    this.addDecal(p.x, p.y, 'scorch', 'rgba(56,189,248,0.18)', rad * 0.65, 0, 0.35);

    const healedSelf = Math.min(p.maxHp - p.hp, this.stats.barrierHeal);
    p.hp += healedSelf;
    if (healedSelf > 0) this.addPopup(p.x, p.y - 54, `+${Math.round(healedSelf)}`, '#5eead4', 14, 0.72);

    let ralliedCount = 0;
    let firstHealed = null;
    let pulseTarget = null, pulseAmount = 0;
    for (const a of this.allies) {
      if (!a.alive) continue;
      if (dist(p.x, p.y, a.x, a.y) <= rad * 1.15) {
        const before = a.hp;
        a.hp = Math.min(a.maxHp, a.hp + this.stats.barrierHeal * 1.3);
        if (this.heroClass === 'caster' && this.classMeritCredit && a.hp > before) {
          this.classMeritCredit.healed = Math.min(280, this.classMeritCredit.healed + a.hp - before);
          if (a.hp - before >= 4) { creditSpecialization(p, 'heal', a.id); firstHealed ??= a; }
        }
        if (!pulseTarget && a.hp > before) { pulseTarget = a; pulseAmount = a.hp - before; }
        if (a.fearTimer > 0) {
          a.fearTimer = 0;
          ralliedCount++;
          creditSpecialization(p,'ward','rally:'+a.id);
        }
        a.inspiredTimer = 5.5;
      }
    }
    onClassUpBarrier(this,p,firstHealed);
    this.useSecretArt(p, 'barrier-placed');
    if (pulseTarget) this.useSecretArt(p, 'ally-healed', { target: pulseTarget, amount: pulseAmount });
    if (ralliedCount > 0) {
      this.addBattleMerit('rally', ralliedCount * 8);
      this.addPopup(p.x, p.y - 72, '鼓舞!', '#fde68a', 17, 0.9);
    }

    let brokeAny = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (dist(p.x, p.y, e.x, e.y) <= rad + e.radius) {
        const res = computeDamage({
          baseDamage: this.stats.barrierDmg,
          kind: 'spirit',
          targetIsYokai: e.isYokai,
          targetWard: e.ward,
          targetBroken: e.brokenTimer > 0,
          harmony: this.stats.harmony,
        });
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        this.applyEnemyDamage(e, res, ang, e.isYokai ? 165 : 70, 'player', 'spirit');
        if (res.brokeWard) brokeAny = true;
      }
    }

    for (const r of this.rifts) {
      if (!r.alive) continue;
      if (dist(p.x, p.y, r.x, r.y) <= rad + r.radius) {
        this.damageRift(r, Math.round(this.stats.barrierDmg * 1.65), true);
      }
    }
    if (brokeAny) sfx.wardBreak();
    this.spawnBurst(p.x, p.y, '#7dd3fc', 14, 165, 4.2);
    return true;
  }

  cancelSlash() {
    this.clearSlashTiming();
    this.player.pendingSlash = null;
    this.player.meleeWeaponTime = 0;
    this.player.slashAnim = 0;
    this.player.pendingRelease = null;
    this.player.actionAnim = 0;
    this.player.releasePose = false;
    this.player.ninjaAim = null;
    this.player.pendingNinjaMelee = null;
    this.player.ninjaMeleeAnim = 0;
  }

  triggerDash() {
    if (this.player.reactionPhase) return false;
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.dashCooldown > 0 || p.dashTimer > 0) return false;
    this.cancelSlash();
    let dx = this.input.mx;
    let dy = this.input.my;
    if (Math.hypot(dx, dy) < 0.1) {
      dx = Math.cos(p.facingAngle);
      dy = Math.sin(p.facingAngle);
    } else {
      const m = Math.hypot(dx, dy);
      dx /= m;
      dy /= m;
    }
    p.dashTimer = 0.2;
    p.dashCooldown = this.stats.dashCooldown;
    p.invuln = Math.max(p.invuln, 0.3);
    p.dashVx = dx * 520;
    p.dashVy = dy * 520;
    p.facingAngle = Math.atan2(dy, dx);
    p.facingX = dx >= -0.05 ? 1 : -1;
    sfx.dash();
    this.spawnBurst(p.x, p.y, '#e2e8f0', 7, 90, 3.5);
    return true;
  }

  findNearestHostile(x, y, maxDist = Infinity, channel, exactAffinity) {
    let best = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (!e.alive || (exactAffinity && e.damageAffinity !== exactAffinity) || (channel && !acceptsAttack(e, channel))) continue;
      const d = dist(x, y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (!best && !exactAffinity) {
      for (const r of this.rifts) {
        if (!r.alive) continue;
        const d = dist(x, y, r.x, r.y);
        if (d < bestD) {
          bestD = d;
          best = r;
        }
      }
    }
    return best;
  }

  pickTalismanTargets(count) {
    const p = this.player;
    const candidates = this.enemies
      .filter(e => e.alive && acceptsAttack(e, 'spirit') && dist(p.x, p.y, e.x, e.y) <= 310)
      .sort((a, b) => {
        const scoreA = (a.isYokai ? -420 : 0) + (a.ward > 0 ? -360 : 0) + (a.isBoss ? -160 : 0) + dist(p.x, p.y, a.x, a.y);
        const scoreB = (b.isYokai ? -420 : 0) + (b.ward > 0 ? -360 : 0) + (b.isBoss ? -160 : 0) + dist(p.x, p.y, b.x, b.y);
        return scoreA - scoreB;
      });
    if (!candidates.length) {
      const rifts = this.rifts.filter(r => r.alive && dist(p.x, p.y, r.x, r.y) <= 310);
      return rifts.slice(0, count);
    }
    return candidates.slice(0, count);
  }

  secretArtFriends(actor) {
    return [this.player, ...this.allies].filter(a => a !== actor && a.alive !== false && a.hp > 0);
  }

  // The base class-up defense is never spent by a hit absorbed by a secret art.
  mitigateClassHit(target, amount) {
    if (amount > 0 && target.secretShieldUntil > this.specializationTime && target.secretShieldCharges > 0) {
      target.secretShieldCharges--;
      this.spawnBurst(target.x, target.y - 18, '#e2d4f4', 3, 62, 2.4);
      return Math.max(1, Math.round(amount * (1 - target.secretShieldReduction)));
    }
    return mitigateSpecializationHit(this, target, amount);
  }

  useSecretArt(actor, trigger, { target, center = target ?? actor, amount = 0, projectile } = {}) {
    if (this.state !== 'playing' || !actor?.secretArt || !(actor.hp > 0) || actor.alive === false) return false;
    const now = this.specializationTime;
    const recipe = secretArtForTrigger(actor, actor.specializationClass, trigger, now, actor.secretArtReadyAt ?? 0);
    if (!recipe) return false;
    const { effect } = recipe;
    const distance = unit => dist(center.x, center.y, unit.x, unit.y);
    const within = (units, filter) => units.filter(unit => filter(unit) && distance(unit) <= effect.radius)
      .sort((a,b) => distance(a) - distance(b)).slice(0, effect.targets);
    const foes = filter => within(this.enemies, e => e !== target && e.alive && e.hp > 0 && filter(e));
    const owner = actor === this.player ? 'player' : actor;
    let color = '#e6c1ff';
    switch (effect.kind) {
      case 'sweep':
      case 'trap-burst': {
        if (!(amount > 0)) return false;
        const hits = foes(() => true);
        if (!hits.length) return false;
        color = effect.kind === 'sweep' ? '#fda4af' : '#f1bc8c';
        for (const e of hits) {
          const result = computeDamage({ baseDamage: amount * effect.damageRatio, kind: 'physical',
            targetIsYokai: e.isYokai, targetWard: e.ward, targetBroken: e.brokenTimer > 0,
            harmony: actor === this.player ? this.stats.harmony : undefined });
          // No attackKind: a secret art cannot recursively generate class or secret arts.
          this.applyEnemyDamage(e, result, Math.atan2(e.y-center.y,e.x-center.x), 43, owner);
        }
        break;
      }
      case 'guard': {
        const recipients = trigger === 'survive-melee'
          ? [actor, ...within(this.secretArtFriends(actor), () => true).slice(0, effect.targets - 1)]
          : within([actor, ...this.secretArtFriends(actor)], () => true);
        for (const a of recipients) {
          a.secretShieldCharges = Math.max(a.secretShieldUntil > now ? a.secretShieldCharges : 0, effect.hits);
          a.secretShieldUntil = now + effect.duration;
          a.secretShieldReduction = effect.damageReduction;
        }
        break;
      }
      case 'pierce':
        if (!projectile?.classUpArrow) return false;
        projectile.classUpArrow.remaining += effect.bonusPierce;
        projectile.classUpArrow.damageRatio = effect.pierceDamageRatio;
        break;
      case 'fan': {
        if (projectile?.kind !== 'arrow' || effect.extraArrows !== 2) return false;
        const aim = Math.atan2(projectile.vy, projectile.vx);
        const speed = Math.hypot(projectile.vx, projectile.vy);
        // The base fan occupies ±.21; place one extra outside each edge, not over it.
        for (const turn of [-effect.outerAngle, effect.outerAngle]) {
          this.projectiles.push({ ...projectile, vx: Math.cos(aim + turn) * speed,
            vy: Math.sin(aim + turn) * speed, dmg: projectile.dmg * effect.extraDamageRatio });
        }
        break;
      }
      case 'ward-burst': {
        const hits = foes(e => e.isYokai && e.ward > 0);
        if (!hits.length) return false;
        color = '#96e5ff';
        for (const e of hits) {
          const wardDamage = Math.min(e.ward, effect.wardDamage);
          this.applyEnemyDamage(e, { wardDamage, totalHpDamage: 0, brokeWard: e.ward <= wardDamage,
            spiritIneffective: false, resisted: false, wardOnly: true }, 0, 0, owner);
        }
        break;
      }
      case 'heal-pulse': {
        if (!(amount > 0) || target === actor) return false;
        const people = within(this.secretArtFriends(actor), a => a !== target && a.hp < a.maxHp);
        if (!people.length) return false;
        color = '#a7f3d0';
        for (const a of people) {
          const healed = Math.min(a.maxHp - a.hp, amount * effect.healRatio, effect.healCap);
          a.hp += healed;
          this.addPopup(a.x, a.y - 48, '+' + Math.max(1, Math.round(healed)), color, 13, .65);
        }
        break;
      }
      case 'bind-pulse': {
        const hits = foes(e => !(e.slowTimer > 0) && !(e.disruptedTimer > 0));
        if (!hits.length) return false;
        color = '#b5c9ff';
        for (const e of hits) {
          e.slowTimer = effect.duration;
          e.slowFactor = .38;
          e.disruptedTimer = effect.duration;
        }
        break;
      }
      default: return false;
    }
    actor.secretArtReadyAt = now + effect.cooldown;
    actor.secretArtCue = recipe.id;
    actor.secretArtCueUntil = this.time + .75;
    this.shockwaves.push({ x: center.x, y: center.y, radius: effect.radius ?? 44, color, life: .46, maxLife: .46 });
    this.addPopup(center.x, center.y - 62, recipe.name, color, 16, .85);
    return true;
  }

  applyEnemyDamage(e, res, knockAngle, knockPower, killerActor, attackKind, origin, damageChannel) {
    if (!e.alive) return false;
    const channel = damageChannel ?? (attackKind === 'spirit' || res.wardOnly ? 'spirit' : 'physical');
    if (!acceptsAttack(e, channel)) {
      if (!(e.affinityCueUntil > this.time)) {
        e.affinityCueUntil = this.time + .72;
        const ghost = e.damageAffinity === 'spirit';
        this.addPopup(e.x, e.y - e.radius - 35, ghost ? 'すり抜けた' : '法力無効', ghost ? '#a6e9fd' : '#efbb96', 15, .7);
        this.spawnBurst(e.x, e.y - 20, ghost ? '#91e7fd' : '#edb37e', 4, 65, 3);
      }
      return false;
    }
    if (e.lastStand) {
      const source = killerActor === 'player' ? this.player : killerActor;
      const classUp = Boolean(source && typeof source === 'object' && source.specialization);
      const hit = lastStandHit(e.lastStand, res, classUp, e.hp);
      res = hit.result;
      if (hit.opened) {
        this.addPopup(e.x, e.y - e.radius - 46, '護りが崩れた！', '#ffdc98', 17, 1.2);
        this.shockwaves.push({ x: e.x, y: e.y, radius: e.radius * 3.7, color: '#ffd796', life: .35, maxLife: .35 });
      } else if (hit.muted && !e.lastStand.announced) {
        e.lastStand.announced = true;
        this.addPopup(e.x, e.y - e.radius - 45, '護りに阻まれた', '#e6c1ff', 15, 1.0);
      }
    }
    const wardBefore=e.ward || 0;
    if (res.wardDamage > 0 && e.ward > 0) {
      e.ward = Math.max(0, e.ward - res.wardDamage);
    }
    if (res.brokeWard) {
      e.brokenTimer = 4.2;
      this.shockwaves.push({ x: e.x, y: e.y, radius: e.radius * 3.4, color: '#67e8f9', life: 0.42, maxLife: 0.42 });
      this.addPopup(e.x, e.y - e.radius - 32, '破魔!', '#67e8f9', 20, 1.0);
      this.spawnBurst(e.x, e.y - 14, '#67e8f9', 16, 175, 4.5);
      this.addDecal(e.x, e.y, 'scorch', 'rgba(103,232,249,0.22)', e.radius * 1.9, 0, 0.38);
      if (killerActor === 'player') {
        this.player.spirit = Math.min(this.player.maxSpirit, this.player.spirit + 16);
        this.addBattleMerit('wardBreak', 10);
      }
    }

    const hpBefore = e.hp;
    e.hp = Math.max(0, e.hp - res.totalHpDamage);
    e.hurtFlash = 0.14;
    const kbFactor = e.isBoss ? 0.16 : res.spiritIneffective ? 0.2 : e.brokenTimer > 0 ? 1.15 : 0.65;
    e.kbX += Math.cos(knockAngle) * knockPower * kbFactor;
    e.kbY += Math.sin(knockAngle) * knockPower * kbFactor;
    // Existing knockback can accumulate in a crowd; cap the combined speed.
    const pushSquared = e.kbX * e.kbX + e.kbY * e.kbY;
    if (pushSquared > 230 * 230) {
      const scale = 230 / Math.sqrt(pushSquared);
      e.kbX *= scale;
      e.kbY *= scale;
    }
    this.startImpactReaction(e, hpBefore - e.hp, knockAngle, knockPower, true);

    const fromPlayer = killerActor === 'player';
    const supportHits = this.classMeritCredit?.supportHits;
    if (fromPlayer && this.heroClass !== 'soldier' && attackKind && e.id != null && supportHits?.size < 20 &&
        (hpBefore > e.hp || wardBefore > (e.ward || 0))) supportHits.add(e.id);
    if (attackKind && (hpBefore>e.hp || wardBefore>(e.ward||0))) {
      const actor=fromPlayer?this.player:killerActor;
      if (actor?.specializationTraining) {
        const healing = attackKind === 'spirit' && actor.secretArt === 'returningSpring'
          ? this.secretArtFriends(actor).filter(a => a.hp < a.maxHp).map(a => [a,a.hp]) : null;
        const beforeWardCue = actor.specializationReadyAt;
        const wasHindered = e.slowTimer > 0 || e.disruptedTimer > 0;
        onSpecializationContact(this, actor, e, attackKind, {
          hp: hpBefore - e.hp, ward: wardBefore - (e.ward || 0), broke: wardBefore > 0 && !(e.ward > 0),
          distance: dist(origin?.x ?? actor.x, origin?.y ?? actor.y, e.x, e.y),
        }, (secondary, kind, damage, knock) => {
          const follow = computeDamage({ baseDamage: damage, kind, targetIsYokai: secondary.isYokai,
            targetWard: secondary.ward, targetBroken: secondary.brokenTimer > 0, harmony: fromPlayer ? this.stats.harmony : undefined });
          this.applyEnemyDamage(secondary, follow, Math.atan2(secondary.y-actor.y,secondary.x-actor.x),knock,killerActor,undefined,undefined,kind);
        });
        if (attackKind === 'melee' && hpBefore > e.hp) {
          this.useSecretArt(actor, 'melee-hit', { target: e, amount: hpBefore - e.hp });
        }
        if (attackKind === 'spirit' && e.isYokai && wardBefore > 0 && !(e.ward > 0)) {
          this.useSecretArt(actor, 'ward-break', { target: e });
        }
        if (actor !== this.player && actor.specializationCue === 'ward' && actor.specializationReadyAt !== beforeWardCue) {
          this.useSecretArt(actor, 'barrier-placed');
        }
        const success = healing?.find(([a, hp]) => a.hp > hp);
        if (success) this.useSecretArt(actor, 'ally-healed', { target: success[0], amount: success[0].hp - success[1] });
        if (attackKind === 'throw' && e.hp > 0 && !wasHindered && (e.slowTimer > 0 || e.disruptedTimer > 0)) {
          this.useSecretArt(actor, 'enemy-hindered', { target: e });
        }
      }
    }
    if (fromPlayer && !res.wardOnly) {
      let spiritGain = res.spiritIneffective ? 0 : this.stats.spiritGainPerHit * (res.resisted ? 0.4 : 1);
      if (this._slashSpiritCap > 0) {
        const remain = Math.max(0, this._slashSpiritCap - (this._slashSpiritGained || 0));
        spiritGain = Math.min(spiritGain, remain);
        this._slashSpiritGained = (this._slashSpiritGained || 0) + spiritGain;
      }
      this.player.spirit = Math.min(this.player.maxSpirit, this.player.spirit + spiritGain);
      this.combo++;
      this.comboTimer = 2.6;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;

      let color = '#fff';
      let label = `${formatCombatNumber(res.totalHpDamage)}`;
      if (res.spiritIneffective) {
        color = '#94a3b8';
        label = `${formatCombatNumber(res.totalHpDamage)} 薄`;
      } else if (res.resisted) {
        color = '#cbd5e1';
        label = `${formatCombatNumber(res.totalHpDamage)} 抵`;
      } else if (res.flameDamage > 0) {
        color = '#7dd3fc';
      } else if (e.brokenTimer > 0) {
        color = '#fde047';
      }
      this.addPopup(e.x + randRange(-10, 10), e.y - e.radius - 18, label, color, res.spiritIneffective ? 12 : e.brokenTimer > 0 ? 17 : 14, 0.65);
    }

    if (e.hp <= 0) {
      e.alive = false;
      this.countCivilianGuardDefeat(e);
      const cage = this.capturedWarrior;
      if (e.prisonerGuard && cage?.phase === 'guarded' && --cage.foesLeft === 0) {
        cage.phase = 'unlocked';
        this.addPopup(cage.x,cage.y-63,'牢を開けられる','#e7d0f8',17,2);
      }
      this.clearImpactReaction(e);
      this.kills++;
      if (e.isYokai) this.yokaiKills++;
      if (fromPlayer) this.addBattleMerit('kills', e.merit);
      if (shouldDropSecretSeal(this.stage.id, e)) {
        const seal = this.spawnLootDrop(e.x, e.y, SECRET_SEAL_ID);
        if (seal) {
          this.addPopup(seal.x, seal.y - 39, SECRET_SEAL_LABEL, '#ffb568', 17, 1.5);
          this.spawnBurst(seal.x, seal.y - 14, '#ffb568', 7, 85, 3.3);
        }
      }
      this.lootKillCounter++;
      if (this.lootKillCounter >= LOOT_DROP_EVERY) {
        this.lootKillCounter = 0;
        this.spawnLootDrop(e.x, e.y, 'forgeScrap');
      }
      if (killerActor && typeof killerActor === 'object' && killerActor.isPeer) {
        killerActor.battleKills++;
      }
      this.dyingUnits.push({
        kind: 'enemy',
        unit: { typeId: e.typeId, isYokai: e.isYokai, isBoss: e.isBoss, color: e.color, radius: e.radius },
        x: e.x,
        y: e.y,
        vx: Math.cos(knockAngle) * (e.isBoss ? 70 : randRange(120, 210)),
        vy: Math.sin(knockAngle) * (e.isBoss ? 35 : randRange(45, 95)),
        facingX: e.facingX,
        rotDir: Math.cos(knockAngle) >= 0 ? 1 : -1,
        life: e.isBoss ? 0.92 : 0.48,
        maxLife: e.isBoss ? 0.92 : 0.48,
      });
      const burstColor = e.isYokai ? '#a855f7' : '#991b1b';
      this.spawnBurst(e.x, e.y - 18, burstColor, e.isBoss ? 28 : 10, e.isBoss ? 200 : 130, e.isBoss ? 5.2 : 3.8);
      if (e.isBoss) {
        this.shockwaves.push({ x: e.x, y: e.y, radius: 190, color: '#fbbf24', life: 0.58, maxLife: 0.58 });
      }
      this.addDecal(
        e.x,
        e.y,
        'ink',
        e.isYokai ? 'rgba(67,24,104,0.34)' : 'rgba(90,18,22,0.32)',
        e.radius * 1.4,
        Math.random() * Math.PI * 2,
        0.42
      );
      if (e.isBoss) {
        this.shake = Math.max(this.shake, 11);
        this.hitstop = Math.max(this.hitstop, 0.08);
        this.addPopup(e.x, e.y - 54, `${e.name} 討伐!`, '#fbbf24', 20, 1.3);
      }
    }
    return true;
  }

  damageRift(r, amount, fromPlayer = false) {
    if (!r.alive || !(amount > 0) || !Number.isFinite(amount)) return;
    r.hp = Math.max(0, r.hp - amount);
    r.hurtFlash = 0.14;
    this.addPopup(r.x, r.y - 42, formatCombatNumber(amount), '#e879f9', 15, 0.6);
    if (r.hp <= 0) {
      r.alive = false;
      if (fromPlayer) this.addBattleMerit('objective', 50);
      this.shake = Math.max(this.shake, 8);
      sfx.wardBreak();
      this.spawnBurst(r.x, r.y, r.humanRelay ? '#df9d69' : '#c084fc', 20, 160, 5);
      this.addDecal(r.x, r.y, 'scorch', r.humanRelay ? 'rgba(118,59,40,0.28)' : 'rgba(126,34,206,0.28)', 56, 0, 0.45);
      this.addPopup(r.x, r.y - 56, r.humanRelay ? '陣旗を倒した！' : '瘴気浄化!', r.humanRelay ? '#ffe0aa' : '#c4b5fd', 19, 1.1);
      this.queueChatter('白川 澪', r.humanRelay ? 'あの旗から新手は来ません。押し返せます！' : '瘴気の渦が消えました。押し返せます！', 2.8);
    }
  }

  // Recovery and movement are allowed; an active attack and being knocked down are not.
  autoGuards(actor) {
    return (actor === this.player ? this.heroClass === 'soldier'
      : actor.isPeer && actor.specializationClass === 'soldier') &&
      actor.alive !== false && actor.hp > 0 && !actor.downed &&
      actor.reactionPhase !== 'down' && actor.reactionPhase !== 'rise' &&
      !(actor.slashAnim > 0 || actor.meleeWeaponTime > 0 || actor.swingAnim > 0 ||
        actor.pendingSlash || actor.attackMotion || actor.pendingRelease ||
        actor.actionAnim > 0 || actor.autoGuardPause > 0);
  }

  showAutoGuard(actor) {
    if (actor.hp > 0) actor.guardMasteryEarned = Math.min(GUARD_MASTERY_PER_BATTLE, (actor.guardMasteryEarned || 0) + 1);
    if (actor.autoGuardShownUntil > this.specializationTime) return;
    actor.autoGuardShownUntil = this.specializationTime + .45;
    this.addPopup(actor.x, actor.y - 62, 'ガード', '#99e6f2', 14, .62);
    this.spawnBurst(actor.x, actor.y - 18, '#a5e8f5', 4, 74, 2.7);
  }

  updateNaturalRecovery(actor) {
    if (actor !== this.player && !actor.isPeer) return;
    const interval = recoveryInterval(actor.recoveryMastery);
    const due = actor.nextRecoveryAt ?? interval;
    if (this.specializationTime + 1e-7 < due) return;
    // Spend the tick even at full HP or while down. Never bank missed ticks.
    actor.nextRecoveryAt = due + (1 + Math.max(0, Math.floor((this.specializationTime - due) / interval))) * interval;
    if (actor.alive === false || actor.downed || actor.fainted || !(actor.hp > 0) || actor.hp >= actor.maxHp) return;
    const restored = Math.min(1, actor.maxHp - actor.hp);
    actor.hp += restored;
    actor.recoveryMasteryEarned = Math.min(RECOVERY_MASTERY_PER_BATTLE, (actor.recoveryMasteryEarned || 0) + restored);
    if (actor === this.player) this.addPopup(actor.x, actor.y - 40, '自然回復 +1', '#a7e8a9', 13, .7);
  }

  damagePlayer(amount, meleeEnemy = null, angle = null, impulse = 0, directProjectile = false) {
    const p = this.player;
    if (p.invuln > 0 || p.dashTimer > 0 || this.state !== 'playing' || !Number.isFinite(amount) || amount <= 0) return;
    const guard = Math.min(0.5, Math.max(0, Number(this.stats?.guard) || 0));
    const incoming=meleeEnemy || impulse>0 ? this.mitigateClassHit(p, amount) : amount;
    const blocked = (meleeEnemy || directProjectile) && this.autoGuards(p);
    const dmg = Math.max(1, Math.round(incoming * (1 - guard) * (blocked ? autoGuardDamageMult(p.guardMastery) : 1)));
    const before = p.hp;
    p.hp = Math.max(0, p.hp - dmg);
    if (meleeEnemy || directProjectile || impulse > 0) creditIncomingToughness(p, amount);
    if (blocked) this.showAutoGuard(p);
    const endured = this.classMeritCredit?.endured;
    if (this.heroClass === 'soldier' && p.hp > 0 && p.hp < before && meleeEnemy?.alive &&
        meleeEnemy.id != null && endured?.size < 15) endured.add(meleeEnemy.id);
    if (meleeEnemy?.alive && p.hp > 0 && p.hp < before) {
      creditSpecialization(p, 'guard', meleeEnemy.id);
      this.useSecretArt(p, 'survive-melee');
    }
    p.invuln = 0.28; // 囲まれると本当に死ぬ短い無敵時間
    p.hurtFlash = 0.22;
    this.shake = Math.max(this.shake, 6);
    if (blocked) sfx.guard();
    else sfx.hurt();
    this.addPopup(p.x, p.y - 44, `-${formatCombatNumber(dmg)}`, '#f87171', 16, 0.72);
    if (p.hp <= 0) {
      p.hp = 0;
      this.clearImpactReaction(p);
      this.finishBattle(false);
    } else if (meleeEnemy || impulse > 0) {
      const direction = meleeEnemy ? Math.atan2(p.y - meleeEnemy.y, p.x - meleeEnemy.x) : angle;
      this.startImpactReaction(p, before - p.hp, direction,
        (meleeEnemy ? (meleeEnemy.isBoss ? 110 : 70) : impulse) * (blocked ? .45 : 1));
    }
  }

  resolveObstacles(ent) {
    ent.x = clamp(ent.x, 56 + ent.radius, MAP_WIDTH - 56 - ent.radius);
    ent.y = clamp(ent.y, 92 + ent.radius, MAP_HEIGHT - 64 - ent.radius);

    const river = this.stage.river;
    if (river && ent.x > river.xMin - ent.radius && ent.x < river.xMax + ent.radius) {
      const onBridge = (river.bridges || []).some(b => ent.y >= b.yMin + 6 && ent.y <= b.yMax - 6);
      if (!onBridge) {
        const mid = (river.xMin + river.xMax) * 0.5;
        ent.x = ent.x < mid ? river.xMin - ent.radius : river.xMax + ent.radius;
      }
    }

    for (const pil of this.pillars) {
      const dx = ent.x - pil.x;
      const dy = ent.y - pil.y;
      const minD = ent.radius + pil.r * 0.78;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d < minD) {
        const push = minD - d;
        ent.x += (dx / d) * push;
        ent.y += (dy / d) * push;
      }
    }
  }

  addBattleMerit(source, amount) {
    if (!(amount > 0) || !Number.isFinite(amount)) return;
    this.battleMerit += amount;
    this.battleMeritBySource ??= {};
    this.battleMeritBySource[source] = (this.battleMeritBySource[source] || 0) + amount;
  }

  classMeritBreakdown() {
    const credit = this.classMeritCredit;
    const healing = Math.min(35, Math.floor((credit?.healed || 0) / 8));
    const smoke = Math.min(35, (credit?.smoke.size || 0) * 2);
    const landed = this.heroClass === 'soldier' ? Math.min(20, credit?.landed.size || 0) * 3 : 0;
    const endured = this.heroClass === 'soldier' ? Math.min(15, credit?.endured.size || 0) * 4 : 0;
    const support = Math.min(20, credit?.supportHits?.size || 0) * 2;
    return { healing, smoke, landed, endured, support, total: healing + smoke + landed + endured + support };
  }

  finishBattle(won) {
    if (this.state === 'victory' || this.state === 'defeat' || this.state === 'retreat') return;
    if (won === 'retreat' && (this.state !== 'playing' || !(this.player.hp > 0) ||
      !Number.isFinite(this.retreatTimer) || this.retreatTimer > 1e-9)) return;
    const outcome = won === 'retreat' ? 'retreat' : won ? 'victory' : 'defeat';
    const victory = outcome === 'victory';
    const retreated = outcome === 'retreat';
    this.cancelSlash();
    // Someone awaiting transport remains alive through the countdown, but a failed withdrawal saves no one.
    const transport = retreated ? [...(this.downedPeers || [])].filter(a =>
      a.downed?.evacuationWaiting || a.downed?.remaining > 0) : [];
    const retreatRecoveredPeers = this.resolveDownedPeers(0, victory, retreated);
    const retreatRecoveredNames = transport.filter(a => a.alive).map(a => a.displayName || a.name);
    for (const a of this.allies) { a.attackMotion = null; a.meleeWeaponTime = 0; a.meleeWeaponTarget = null; }
    this.state = outcome === 'retreat' ? 'retreat' : victory ? 'victory' : 'defeat';

    const peerOutcomes = {};
    for (const a of this.allies) {
      if (a.isPeer && a.peerId) {
        // Confirmed dead are excluded; evacuated peers were marked alive above.
        const withdraws = !!a.alive && !a.downed && !a.fainted;
        const alive = retreated ? withdraws : !!a.alive;
        peerOutcomes[a.peerId] = {
          alive,
          battleKills: alive ? (a.battleKills || 0) : 0,
          toughnessCredit: alive ? peerToughnessCredit(a) : 0,
          guardMasteryEarned: alive ? a.guardMasteryEarned || 0 : 0,
          recoveryMasteryEarned: alive ? a.recoveryMasteryEarned || 0 : 0,
          specializationEarned: alive ? earnedSpecializations(a) : {},
          masteryEarned: alive ? {
            heal: a.masteryEarned?.heal || 0,
            trap: a.masteryEarned?.trap || 0,
          } : { heal: 0, trap: 0 },
        };
      }
    }

    const event = this.civilianRescue;
    const civilianRescue = !event || event.phase === 'waiting' ? null : {
      group: event.group, saved: event.phase === 'saved',
      reward: outcome !== 'defeat' && event.phase === 'saved' ? event.reward?.label : null,
    };
    const pickedLoot = { ...this.pickedLoot };
    const classMerit = this.classMeritBreakdown();
    const reward = computeStageReward({
      save: this.save,
      stage: this.stage,
      won: victory,
      retreated,
      battleMerit: this.battleMerit + classMerit.total,
      battleMeritItems: { ...this.battleMeritBySource, ...classMerit },
      personalCredit: this.battleMerit + classMerit.total > 0 || this.rescued > 0,
      kills: this.kills,
      yokaiKills: this.yokaiKills,
      rescued: this.rescued,
      maxCombo: this.maxCombo,
      peerOutcomes,
      pickedLoot,
      freedWarrior: victory && this.capturedWarrior?.phase === 'freed',
      specializationEarned: earnedSpecializations(this.player),
      heroToughness: peerToughnessCredit(this.player),
      heroGuardMastery: this.player.guardMasteryEarned || 0,
      heroRecoveryMastery: this.player.recoveryMasteryEarned || 0,
    });
    this.result = {
      won: victory,
      outcome,
      ...reward,
      civilianRescue,
      retreatFailed: outcome === 'defeat' && this.retreatTimer !== null,
      classMerit,
      retreatRecoveredPeers,
      retreatRecoveredNames,
      kills: this.kills,
      yokaiKills: this.yokaiKills,
      rescued: this.rescued,
      maxCombo: this.maxCombo,
      outroLines: victory ? this.stage.outroLines || [] : [],
    };
    if (victory && reward.promoted) sfx.promote();
    if (this.callbacks.onFinish) this.callbacks.onFinish(this.result);
  }

  update(rawDt) {
    if (this.visible === false) {
      this.clearSlashTiming();
      return; // hidden tab: no active play time passes and pending rhythm input is dropped
    }
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;
    this.updateAmbient(dt);

    if (this.state !== 'playing') {
      this.camX += (this.player.x - this.camX) * Math.min(1, dt * 4);
      this.camY += (this.player.y - this.camY) * Math.min(1, dt * 4);
      return;
    }

    this.updateCivilianRescue(dt);
    this.updateCapturedWarrior();

    // Retreat countdown only advances during active play (not paused, not hidden, not after the end).
    if (this.retreatTimer !== null) this.retreatTimer = Math.max(0, this.retreatTimer - dt);

    if (this.deathChatterCooldown > 0) this.deathChatterCooldown -= dt;
    if (this.waveBanner) {
      this.waveBanner.timer -= dt;
      if (this.waveBanner.timer <= 0) this.waveBanner = null;
    }
    if (this.chatter) {
      this.chatter.timer -= dt;
      if (this.chatter.timer <= 0) {
        this.chatter = this.chatterQueue.shift() || null;
      }
    }

    this.shake = Math.max(0, this.shake - dt * 26);

    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.specializationTime += dt;
    if (this.paradeTime !== undefined) this.paradeTime += dt;
    this.updatePlayer(dt);
    if (this.state !== 'playing') return;
    this.updateLootPickups();
    if (this.state === 'playing') this.updateRetreatAvailability();

    // 霊力の自然回復は最小限（斬り合って稼ぐ）
    this.player.spirit = Math.min(this.player.maxSpirit, this.player.spirit + (0.8 + this.stats.houLevel * 0.14) * dt);

    // Night rifts and daytime signal posts call equal-sized groups.
    for (const r of this.rifts) {
      if (!r.alive) continue;
      if (r.hurtFlash > 0) r.hurtFlash -= dt;
      if (this.waveIndex >= 1) {
        r.spawnTimer -= dt;
        if (r.spawnTimer <= 0 && this.enemies.length < MAX_ACTIVE_ENEMIES - 2) {
          r.spawnTimer = 8.5;
          for (let k = 0; k < 2; k++) {
            this.spawnEnemy(r.humanRelay ? 'ashigaru' : 'gaki', r.x + randRange(-44, 44), r.y + randRange(-44, 44));
          }
        }
      }
    }

    if (this.spawnQueue.length > 0) {
      const reserve = this.waveIndex === 0 ? this.stage.waves[0]?.reserve : null;
      if (reserve) {
        this.spawnTimer -= dt;
        const batch = Math.min(reserve.batch, this.spawnQueue.length);
        if (this.spawnTimer <= 0 && this.enemies.length + batch <= reserve.activeCap) {
          this.spawnFormationBatch(batch, reserve.baseX, 400, false);
          this.spawnTimer = reserve.interval;
        }
      } else if (this.enemies.length < MAX_ACTIVE_ENEMIES - 12) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnFormationBatch(16, 2240, 1020, false);
          this.spawnTimer = 2.4;
        }
      }
    }

    this.resolveDownedPeers(dt);
    const allyGrid = buildSpatialGrid(this.allies);
    const enemyGrid = buildSpatialGrid(this.enemies);

    this.updateAllies(dt, allyGrid);
    if (this.state !== 'playing') return;
    // Preserve the fraction of this step during which each field still exists, without
    // changing the order of existing trap status, movement, or attack updates.
    const smokeAtStart = this.playerSmokeWindows();
    this.updateTraps(dt);
    this.updateEnemies(dt, enemyGrid);
    if (this.state !== 'playing') return;
    this.updateProjectiles(dt, smokeAtStart);
    if (this.state !== 'playing') return;
    this.updateTelegraphs(dt);
    if (this.state !== 'playing') return;
    this.updateNaturalRecovery(this.player);
    for (const ally of this.allies) this.updateNaturalRecovery(ally);
    this.updateEffects(dt);

    // Preserve order (and the same array) while dropping only fallen units.
    let liveEnemies = 0, waveHasEnemies = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      this.enemies[liveEnemies++] = e;
      if (!e.civilianGuard && !e.prisonerGuard) waveHasEnemies = true;
    }
    this.enemies.length = liveEnemies;

    const targetCamX = clamp(this.player.x + Math.cos(this.player.facingAngle) * 32, 220, MAP_WIDTH - 220);
    const targetCamY = clamp(this.player.y + Math.sin(this.player.facingAngle) * 18, 180, MAP_HEIGHT - 180);
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 6.5);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 6.5);

    if (this.spawnQueue.length === 0 && !waveHasEnemies) {
      this.waveClearDelay += dt;
      if (this.waveClearDelay >= 0.75) {
        this.waveClearDelay = 0;
        if (this.waveIndex + 1 < this.stage.waves.length) {
          this.prepareWave(this.waveIndex + 1);
          const nextNum = this.waveIndex + 1;
          this.showWaveBanner(`第${nextNum}陣 襲来！`, nextNum === this.stage.waves.length ? '敵主力が押し寄せる！' : '大軍が一斉に突撃してくる！', 2.4);
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.1));
          // Next wave arrives immediately as an overwhelming formation
          this.spawnFormationBatch(Math.min(this.spawnQueue.length, 56), 2160, 1040, false);
        } else {
          this.finishBattle(true);
        }
      }
    }

    // Departure at 10s: a true defeat or victory during this tick has already set state, so it wins.
    if (this.state === 'playing' && this.retreatTimer !== null && this.retreatTimer <= 1e-9) {
      this.finishBattle('retreat');
    }
  }

  updatePlayer(dt) {
    const p = this.player;
    if (this.advanceImpactReaction(p, dt)) {
      if (p.invuln > 0) p.invuln -= dt;
      if (p.hurtFlash > 0) p.hurtFlash -= dt;
      for (const key of PLAYER_REACTION_TICK_KEYS) if (p[key] > 0) p[key] -= dt;
      return;
    }
    if (p.slashCooldown > 0) p.slashCooldown -= dt;
    if (p.meleeWeaponTime > 0) {
      const before = p.meleeWeaponTime;
      p.meleeWeaponTime = Math.max(0, before - dt);
      const contact = p.meleeWeaponDuration - p.meleeWeaponContact;
      if (before > contact && p.meleeWeaponTime <= contact) {
        this.resolveSlashContact(0, SOLDIER_WEAPONS[p.soldierWeapon]);
        if (this.state !== 'playing') return;
      }
    }
    if (p.slashAnim > 0) {
      const remaining = p.slashAnim;
      p.slashAnim = advanceSlashTiming(remaining, dt, p.slashTimingConsumed || !slashCanEnhanceNext(p));
      // Preserve synchronous cooldown when a slow frame is held on the gold cue.
      if (p.slashAnim > Math.max(0, remaining - dt)) p.slashCooldown += p.slashAnim - (remaining - dt);
    }
    if (p.autoGuardPause > 0) p.autoGuardPause = Math.max(0, p.autoGuardPause - dt);
    if (p.actionAnim > 0) p.actionAnim = Math.max(0, p.actionAnim - dt);
    if (p.actionAnim === 0) p.releasePose = false;
    if (p.smokeStepCooldown > 0) p.smokeStepCooldown -= dt;
    if (p.ninjaMeleeCooldown > 0) p.ninjaMeleeCooldown -= dt;
    if (p.ninjaMeleeAnim > 0) p.ninjaMeleeAnim = Math.max(0,p.ninjaMeleeAnim-dt);
    if (p.pendingSlash !== null && p.slashAnim <= SLASH_CONTACT) {
      const step = p.pendingSlash;
      p.pendingSlash = null;
      this.resolveSlashContact(step);
      if (this.state !== 'playing') return;
    }
    if (p.bufferedSlash && p.slashCooldown <= 0 && p.dashTimer <= 0 && p.smokeStepTimer <= 0) {
      const buffered = p.bufferedSlash;
      p.bufferedSlash = null;
      this.startSoldierSlash(buffered.enhanced);
    }
    if (p.talismanCooldown > 0) p.talismanCooldown -= dt;
    if (p.barrierCooldown > 0) p.barrierCooldown -= dt;
    if (p.dashCooldown > 0) p.dashCooldown -= dt;
    if (p.invuln > 0) p.invuln -= dt;
    if (p.hurtFlash > 0) p.hurtFlash -= dt;
    if (p.comboResetTimer > 0) {
      p.comboResetTimer -= dt;
      if (p.comboResetTimer <= 0) p.comboStep = 0;
    }

    if (p.dashTimer > 0) {
      const gx0 = p.x, gy0 = p.y;
      p.dashTimer -= dt;
      p.x += p.dashVx * dt;
      p.y += p.dashVy * dt;
      this.afterimages.push({ x: p.x, y: p.y, facingX: p.facingX, life: 0.2, maxLife: 0.2 });
      this.resolveObstacles(p);
      stepGaitWorld(p.gait, dt, p.x, p.y, p.x-gx0, p.y-gy0, { dirX: p.facingX, dash: true });
      return;
    }
    if (p.smokeStepTimer > 0) {
      const sx0 = p.x, sy0 = p.y;
      p.smokeStepTimer = Math.max(0, p.smokeStepTimer - dt);
      p.x += p.smokeStepVx * dt;
      p.y += p.smokeStepVy * dt;
      this.resolveObstacles(p);
      stepGaitWorld(p.gait, dt, p.x, p.y, p.x - sx0, p.y - sy0, { dirX: p.facingX, dash: true });
      return;
    }
    const gaitX0 = p.x, gaitY0 = p.y;

    const mx = this.input.mx;
    const my = this.input.my;
    const mag = Math.hypot(mx, my);
    if (mag > 0.08) {
      const nx = mx / Math.max(1, mag);
      const ny = my / Math.max(1, mag);
      p.vx = nx * this.stats.moveSpeed;
      p.vy = ny * this.stats.moveSpeed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.slashAnim <= 0 && p.meleeWeaponTime <= 0 && !p.pendingRelease && !p.releasePose && !p.ninjaMeleeAnim) {
        p.facingAngle = Math.atan2(ny, nx);
        if (Math.abs(nx) > 0.1) p.facingX = nx > 0 ? 1 : -1;
      }
      p.moving = true;
      p.walkPhase += dt * 11.5;
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.095;
        this.addParticle({
          x: p.x + randRange(-8, 8),
          y: p.y + randRange(-2, 4),
          vx: -nx * randRange(12, 28) + randRange(-10, 10),
          vy: -ny * randRange(8, 18),
          z: 2,
          vz: randRange(14, 30),
          size: randRange(4.5, 8.5),
          color: this.stage.theme === 'daylight' ? 'rgba(215, 198, 168, 0.55)' : 'rgba(138, 128, 162, 0.35)',
          life: 0.36,
          maxLife: 0.36,
        });
      }
    } else {
      p.vx = 0;
      p.vy = 0;
      p.moving = false;
      p.walkPhase += dt * 2.2;
    }
    this.resolveObstacles(p);
    // Locomotion prototype: fold the real displacement of this frame into the player's gait.
    stepGaitWorld(p.gait, dt, p.x, p.y, p.x-gaitX0, p.y-gaitY0, { dirX: p.facingX, dash: false });

    if (p.pendingRelease) {
      if (this.heroClass === 'shinobi' && p.pendingRelease.type === 'throw') this.updateNinjaThrowAim(p.pendingRelease);
      p.pendingRelease.time -= dt;
      if (p.pendingRelease.time <= 0) {
        const rel = p.pendingRelease;
        p.pendingRelease = null;
        this.resolveHeroPrimaryRelease(rel);
        if (this.state !== 'playing') return;
      }
    }

    if (p.pendingNinjaMelee && (p.pendingNinjaMelee.time -= dt) <= 0) {
      const strike = p.pendingNinjaMelee;
      p.pendingNinjaMelee = null;
      this.resolveNinjaMelee(strike);
    }

    let nearRift = false;
    for (const r of this.rifts) {
      if (r.alive && dist(p.x, p.y, r.x, r.y) < 170) {
        nearRift = true;
        break;
      }
    }
    if (nearRift) {
      p.mistTick += dt;
      if (p.mistTick >= 1.25) {
        p.mistTick = 0;
        const drain = Math.max(1, Math.round(5 * (1 - this.stats.mistResist)));
        this.damagePlayer(drain);
      }
    } else {
      p.mistTick = 0;
    }
  }

  tryAllySkill(a, target, d) {
    const sk = allySkillProfile(a);
    if (!sk || (a.skillTimer || 0) > 0) return false;
    const p = this.player;
    const nearPlayer = dist(a.x, a.y, p.x, p.y) <= 460;
    const ang = Math.atan2(target.y - a.y, target.x - a.x);
    a.facingAngle = ang;
    if (Math.abs(Math.cos(ang)) > 0.05) a.facingX = Math.cos(ang) >= 0 ? 1 : -1;

    if (sk.id === 'mio_barrier') {
      const hasYokai = this.enemies.some(e => e.alive && e.isYokai && dist(a.x, a.y, e.x, e.y) <= sk.radius + 70);
      let needy = 0;
      for (const o of this.allies) {
        if (o.alive && dist(a.x, a.y, o.x, o.y) <= sk.radius + 50 && (o.hp < o.maxHp * 0.72 || o.fearTimer > 0)) needy++;
      }
      if (!hasYokai && needy < 2) {
        a.skillTimer = 1.6;
        return false;
      }
      a.skillTimer = sk.cooldown;
      a.swingAnim = 0.28;
      this.barriers.push({ x: a.x, y: a.y, radius: sk.radius, unified: false, small: true, life: 0.68, maxLife: 0.68 });
      // Heal & rally nearby allies + player
      if (dist(a.x, a.y, p.x, p.y) <= sk.radius * 1.1) {
        p.hp = Math.min(p.maxHp, p.hp + Math.round(sk.heal * 0.8));
      }
      for (const o of this.allies) {
        if (!o.alive) continue;
        if (dist(a.x, a.y, o.x, o.y) <= sk.radius * 1.15) {
          o.hp = Math.min(o.maxHp, o.hp + sk.heal);
          o.fearTimer = 0;
          o.inspiredTimer = Math.max(o.inspiredTimer || 0, 4.5);
        }
      }
      // Spirit damage (respects weak damage vs humans & strong ward break vs yokai!)
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (dist(a.x, a.y, e.x, e.y) <= sk.radius + e.radius) {
          const res = computeDamage({
            baseDamage: a.atk * sk.mult,
            kind: 'spirit',
            targetIsYokai: e.isYokai,
            targetWard: e.ward,
            targetBroken: e.brokenTimer > 0,
          });
          this.applyEnemyDamage(e, res, Math.atan2(e.y - a.y, e.x - a.x), e.isYokai ? 120 : 40, a, 'spirit');
        }
      }
      this.addPopup(a.x, a.y - 76, sk.label, '#7dd3fc', 15, 0.9);
      if (nearPlayer) sfx.barrier();
      return true;
    }

    if (sk.id === 'toudou_cleave' || sk.id === 'peer_cleave') {
      if (d > sk.range + (target.radius || 16)) return false;
      a.skillTimer = sk.cooldown;
      a.swingAnim = 0.28;
      this.slashes.push({
        x: a.x, y: a.y, angle: ang, range: sk.range, arc: sk.arc,
        step: sk.id === 'toudou_cleave' ? 2 : 1,
        theme: sk.id === 'toudou_cleave' ? 'crimson' : 'ally',
        unified: false, life: 0.24, maxLife: 0.24,
      });
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const ed = dist(a.x, a.y, e.x, e.y);
        if (ed > sk.range + e.radius) continue;
        if (Math.abs(angleDiff(Math.atan2(e.y - a.y, e.x - a.x), ang)) > sk.arc * 0.58) continue;
        const res = computeDamage({
          baseDamage: a.atk * sk.mult,
          kind: 'physical',
          targetIsYokai: e.isYokai,
          targetWard: e.ward,
          targetBroken: e.brokenTimer > 0,
        });
        this.applyEnemyDamage(e, res, ang, sk.id === 'toudou_cleave' ? 125 : 80, a, 'melee');
      }
      if (sk.rallyRadius) {
        for (const o of this.allies) {
          if (o.alive && dist(a.x, a.y, o.x, o.y) <= sk.rallyRadius) {
            o.fearTimer = 0;
            o.inspiredTimer = Math.max(o.inspiredTimer || 0, 5.0);
          }
        }
        this.addPopup(a.x, a.y - 82, sk.label, '#fde68a', 15, 0.9);
      } else {
        this.addPopup(a.x, a.y - 68, sk.label, '#e2e8f0', 12, 0.6);
      }
      if (nearPlayer) sfx.slash(sk.id === 'toudou_cleave' ? 2 : 1);
      return true;
    }

    if (sk.id === 'genta_thrust' || sk.id === 'peer_thrust') {
      if (d > sk.length + (target.radius || 16)) return false;
      a.skillTimer = sk.cooldown;
      a.swingAnim = 0.26;
      a.x += Math.cos(ang) * (sk.id === 'genta_thrust' ? 14 : 9);
      a.y += Math.sin(ang) * (sk.id === 'genta_thrust' ? 14 : 9);
      this.resolveObstacles(a);
      this.thrusts.push({
        x: a.x, y: a.y, angle: ang, length: sk.length, width: sk.width,
        color: sk.id === 'genta_thrust' ? '#7dd3fc' : '#cbd5e1',
        life: 0.22, maxLife: 0.22,
      });
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const rx = e.x - a.x;
        const ry = e.y - a.y;
        const proj = rx * ux + ry * uy;
        const perp = Math.abs(-rx * uy + ry * ux);
        if (proj >= -10 && proj <= sk.length + e.radius && perp <= sk.width * 0.62 + e.radius) {
          const res = computeDamage({
            baseDamage: a.atk * sk.mult,
            kind: 'physical',
            targetIsYokai: e.isYokai,
            targetWard: e.ward,
            targetBroken: e.brokenTimer > 0,
          });
          this.applyEnemyDamage(e, res, ang, sk.knock, a, 'melee');
        }
      }
      this.addPopup(a.x, a.y - 72, sk.label, sk.id === 'genta_thrust' ? '#bae6fd' : '#e2e8f0', sk.id === 'genta_thrust' ? 15 : 12, 0.72);
      if (nearPlayer) sfx.slash(0);
      return true;
    }

    if (sk.id === 'sayo_volley' || sk.id === 'peer_double') {
      if (!acceptsAttack(target, 'physical')) return false;
      if (d > sk.range + (target.radius || 16)) return false;
      a.skillTimer = sk.cooldown;
      a.swingAnim = 0.24;
      const dir = Math.cos(ang) >= 0 ? 1 : -1;
      // Existing skill hits/volley timing stays immediate; show release cell instead of carry.
      a.attackMotion = { key:'bow', dir, elapsed:ALLY_MOTIONS.bow.windup, target:null };
      const bowLaunch = bowLaunchFor(a, 'ally', dir, ang, 1.15);
      for (let i = 0; i < sk.arrows; i++) {
        const off = (i - (sk.arrows - 1) * 0.5) * sk.spread;
        const sa = ang + off;
        this.projectiles.push({
          team: 'ally', kind: 'arrow', owner: a, bowLaunch,
          x: a.x, y: a.y - 10,
          vx: Math.cos(sa) * 410, vy: Math.sin(sa) * 410,
          speed: 410, dmg: a.atk * sk.mult,
          targetId: null, life: 1.15, radius: 7,
        });
      }
      this.addPopup(a.x, a.y - 68, sk.label, sk.id === 'sayo_volley' ? '#5eead4' : '#e2e8f0', sk.id === 'sayo_volley' ? 14 : 12, 0.68);
      if (nearPlayer) sfx.talisman();
      return true;
    }
    return false;
  }

  resolveAllyBasicAttack(a, target, dmg, angle) {
    if (a.weapon === 'bow' || a.weapon === 'talisman') {
      const sacred = Boolean(a.sacredBow && target.damageAffinity === 'spirit');
      const specBow=a.weapon==='bow'?a.specialization:null;
      const life=specBow==='marksman'?1.44:specBow==='volley'?.63:1.15;
      const shotSpeed=a.weapon==='talisman'?350:specBow==='marksman'?448:390;
      const shot={
        sacred,
        team: 'ally',
        kind: a.weapon === 'talisman' ? 'talisman' : 'arrow',
        bowLaunch: a.weapon === 'bow' ? bowLaunchFor(a, 'ally', a.attackMotion?.dir ?? a.facingX, angle, life) : undefined,
        owner: a,
        x: a.x,
        y: a.y - 10,
        vx: Math.cos(angle) * shotSpeed,
        vy: Math.sin(angle) * shotSpeed,
        speed: 370,
        dmg,
        targetId: target.id,
        life,
        radius: 7,
      };
      if (a.weapon === 'bow' && !sacred) {
        pushClassUpArrow(this,shot,a);
        this.useSecretArt(a, 'arrow-release', { projectile: shot });
      } else this.projectiles.push(shot);
    } else if (isShinobiWeapon(a.weapon)) {
      // Weaker, shorter-range fictional thrown weapon released from the throw hand.
      const def = NINJA_WEAPONS[a.weapon];
      const off = throwReleaseOffset(a);
      // A drawn windup owns its facing through contact. Otherwise choose the
      // throw side from the target before using the asymmetrical hand offset.
      const side = a.attackMotion?.dir ?? (Math.abs(target.x - a.x) > 4 ? Math.sign(target.x - a.x) : a.facingX);
      a.facingX = side;
      const sx = a.x + side * off.x;
      const sy = a.y + off.y;
      const aim = Math.atan2(target.y - sy, target.x - sx);
      const speed = def.speed;
      a.facingAngle = aim;
      this.projectiles.push({
        team: 'ally',
        kind: a.weapon,
        owner: a,
        x: sx,
        y: sy,
        vx: Math.cos(aim) * speed,
        vy: Math.sin(aim) * speed,
        speed,
        dmg: dmg * def.dmgMult,
        targetId: null,
        life: def.range / speed,
        radius: 6,
      });
    } else if (target.typeId) {
      const res = computeDamage({
        baseDamage: dmg,
        kind: 'physical',
        targetIsYokai: target.isYokai,
        targetWard: target.ward,
        targetBroken: target.brokenTimer > 0,
      });
      this.applyEnemyDamage(target, res, angle, 44, a, 'melee');
    } else if (target.alive) {
      this.damageRift(target, Math.round(dmg * 0.7));
    }
  }

  // ---- Fictional shinobi/kunoichi support tools and single-target heal ----

  triggerSmokeEscape(a) {
    if (!a || (a.smokeTimer || 0) > 0 || (a.smokeCooldown || 0) > 0) return false;
    if (this.smokeClouds.length >= NINJA_TOOLS.smoke.maxActive) return false;
    const duration = NINJA_TOOLS.smoke.duration;
    this.smokeClouds.push({
      id: `smoke_${this.nextUnitId++}`, ownerId: a.id,
      x: a.x, y: a.y, radius: NINJA_TOOLS.smoke.radius,
      life: duration, maxLife: duration,
    });
    // Brief attention diversion only: no invulnerability, no damage immunity.
    a.smokeTimer = duration;
    a.smokeCooldown = NINJA_TOOLS.smoke.cooldown;
    this.spawnBurst(a.x, a.y - 12, '#cbd5e1', 12, 78, 6);
    return true;
  }

  throwPowderBall(a, target) {
    if (!a || !target?.alive) return null;
    const off = throwReleaseOffset(a);
    const side = Math.abs(target.x-a.x) > 4 ? Math.sign(target.x-a.x) : a.facingX;
    a.facingX = side;
    const sx = a.x + side * off.x;
    const sy = a.y + off.y;
    const ang = Math.atan2(target.y - sy, target.x - sx);
    a.facingAngle = ang;
    const speed = NINJA_TOOLS.powder.speed;
    const pr = {
      team: 'ally', kind: 'powder_ball', owner: a,
      x: sx, y: sy, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, speed,
      dmg: a.atk * NINJA_TOOLS.powder.dmgMult,
      targetId: target.id,
      life: NINJA_TOOLS.powder.range / speed + 0.4,
      radius: 8,
    };
    this.projectiles.push(pr);
    return pr;
  }

  interruptEnemy(e, owner) {
    if (!e || !e.alive) return false;
    const already = (e.disruptedTimer || 0) > 0;
    e.disruptedTimer = Math.max(e.disruptedTimer || 0, NINJA_TOOLS.powder.disrupt*(owner?.specialization==='bind'?1.65:1));
    e.atkTimer = Math.max(e.atkTimer || 0, (e.atkCooldown || 1) * NINJA_TOOLS.powder.delayScale);
    if (!already) {
      this.addPopup(e.x, e.y - (e.radius || 14) - 26, '封じ!', '#fef3c7', 14, 0.65);
      creditMastery(owner, 'trap', 1);
      recordSpecializationControl(owner,e);
      this.useSecretArt(owner, 'enemy-hindered', { target: e });
    }
    return true;
  }

  placeCaltrops(a, x, y) {
    if (!a || this.caltrops.length >= NINJA_TOOLS.caltrops.maxActive) return null;
    const duration = trapDurationFor(a);
    const trap = {
      id: `caltrops_${this.nextUnitId++}`, owner: a,
      x: clamp(x, 80, MAP_WIDTH - 80), y: clamp(y, 110, MAP_HEIGHT - 110),
      radius: NINJA_TOOLS.caltrops.radius,
      life: duration, maxLife: duration, credited: false,
      shadowSeal: a.specialization==='trap',
    };
    this.caltrops.push(trap);
    return trap;
  }

  tryAllySupport(a, dt) {
    if (!a.alive || a.attackMotion || this.state !== 'playing') return false;
    if (a.helpDownedPeer?.downed) return false;
    if (isShinobiWeapon(a.weapon)) {
      if ((a.smokeTimer || 0) <= 0 && (a.smokeCooldown || 0) <= 0) {
        const nearEnemy = this.enemies.some(e => e.alive && dist(a.x, a.y, e.x, e.y) <= NINJA_TOOLS.smoke.triggerRadius);
        const hurt = a.hp < a.maxHp * NINJA_TOOLS.smoke.hpRatio;
        if ((nearEnemy || hurt) && this.triggerSmokeEscape(a)) return true;
      }
      if (a.fearTimer <= 0) {
        const enemy = this.findNearestHostile(a.x, a.y, NINJA_TOOLS.powder.range);
        if (enemy && enemy.typeId && (a.powderCooldown || 0) <= 0) {
          const active = this.projectiles.filter(pr => pr.team === 'ally' && pr.kind === 'powder_ball').length;
          if (active < NINJA_TOOLS.powder.maxActiveProjectiles && (enemy.atkTimer <= 0.6 || enemy.isBoss)) {
            this.throwPowderBall(a, enemy);
            a.powderCooldown = NINJA_TOOLS.powder.cooldown;
            return true;
          }
        }
        const near = this.findNearestHostile(a.x, a.y, NINJA_TOOLS.caltrops.range);
        if (near && near.typeId && (a.caltrapCooldown || 0) <= 0 &&
            this.caltrops.length < NINJA_TOOLS.caltrops.maxActive) {
          this.placeCaltrops(a, near.x, near.y);
          a.caltrapCooldown = NINJA_TOOLS.caltrops.cooldown;
          a.swingAnim = Math.max(a.swingAnim || 0, 0.18);
          return true;
        }
      }
    }
    if (a.fearTimer <= 0 && isHealerWeapon(a.weapon) && (a.healCooldown || 0) <= 0) {
      const target = pickHealTarget(a, this.allies);
      if (target && dist(a.x, a.y, target.x, target.y) <= ALLY_HEAL.range) {
        const effective = Math.min(target.maxHp - target.hp, healAmountFor(a));
        if (effective > 0) {
          target.hp += effective;
          a.healCooldown = healCooldownFor(a.weapon);
          a.swingAnim = Math.max(a.swingAnim || 0, 0.22);
          const ang = Math.atan2(target.y - a.y, target.x - a.x);
          a.facingAngle = ang;
          if (Math.abs(Math.cos(ang)) > 0.05) a.facingX = Math.cos(ang) >= 0 ? 1 : -1;
          this.addPopup(target.x, target.y - 48, `+${Math.round(effective)}`, '#86efac', 13, 0.7);
          // Credit only for effective HP actually restored (no overheal farming).
          if (effective >= ALLY_HEAL.minCredit) creditMastery(a, 'heal', 1);
          return true;
        }
      }
    }
    return false;
  }

  updateTraps(dt) {
    for (const a of this.allies) {
      if ((a.smokeTimer || 0) > 0) {
        a.smokeTimer = Math.max(0, a.smokeTimer - dt);
      }
    }
    for (const c of this.smokeClouds) c.life -= dt;
    if (this.smokeClouds.some(c => c.life <= 0)) this.smokeClouds = this.smokeClouds.filter(c => c.life > 0);
    for (const c of this.caltrops) c.life = Math.max(0, c.life - dt);
    if (this.caltrops.some(c => c.life <= 0)) this.caltrops = this.caltrops.filter(c => c.life > 0);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const factor = acceptsAttack(e, 'physical') ? enemySlowFactorFrom(e, this.caltrops) : 1;
      if (factor < 1) {
        e.slowTimer = Math.max(e.slowTimer || 0, NINJA_TOOLS.caltrops.slowDuration);
        e.slowFactor = factor;
        for (const c of this.caltrops) {
          if (c.credited || !(c.life > 0)) continue;
          const dx = e.x - c.x;
          const dy = e.y - c.y;
          if (dx * dx + dy * dy <= (c.radius + (e.radius || 14) * 0.35) ** 2) {
            c.credited = true;
            creditMastery(c.owner, 'trap', 1);
            recordSpecializationControl(c.owner,e);
            if(c.shadowSeal) {
              this.shockwaves.push({x:c.x,y:c.y,radius:53,color:'#e9b28e',life:.39,maxLife:.39});
              const around=this.enemies.filter(t=>t.alive&&dist(c.x,c.y,t.x,t.y)<57).slice(0,3);
              const actor=c.owner===this.player?'player':c.owner;
              const amount = c.owner.atk ? c.owner.atk * 1.35 : this.stats.slashDmg * 1.27;
              for(const nearby of around) {
                const damage=computeDamage({baseDamage:amount,
                  kind:'physical',targetIsYokai:nearby.isYokai,targetWard:nearby.ward,targetBroken:nearby.brokenTimer>0});
                this.applyEnemyDamage(nearby,damage,Math.atan2(nearby.y-c.y,nearby.x-c.x),55,actor);
              }
              this.useSecretArt(c.owner, 'shadow-seal-trigger', { target: e, center: c, amount });
            }
            this.addPopup(e.x, e.y - (e.radius || 14) - 20, '鈍!', '#cbd5e1', 12, 0.55);
            break;
          }
        }
      }
      // The visible ring is the affected area. Mark only units actually inside it for renderer/replay.
      if (e.smokeAffectedTimer > 0) e.smokeAffectedTimer = Math.max(0,e.smokeAffectedTimer-dt);
      for (const c of this.smokeClouds) {
        if (!c.playerControl || !(c.life > 0)) continue;
        if (dist(e.x,e.y,c.x,c.y) > c.radius) continue;
        const slow = c.slowFactor || .62;
        const disruption = c.disrupt || .35;
        const smoke = this.classMeritCredit?.smoke;
        // Score new control, not refreshing a timer already imposed by equal control.
        const newlyAffected = (!(e.slowTimer > 0) || slow < (e.slowFactor || 1)) ||
          (disruption > 0 && !(e.disruptedTimer > 0));
        if (this.heroClass === 'shinobi' && e.alive && e.id != null && newlyAffected) {
          if(smoke?.size<18)smoke.add(e.id);
          recordSpecializationControl(this.player,e);
          this.useSecretArt(this.player, 'enemy-hindered', { target: e });
        }
        e.smokeAffectedTimer=.28;
        e.slowTimer = Math.max(e.slowTimer || 0, c.slowDuration || 0.7);
        e.slowFactor = Math.min(e.slowFactor || 1, c.slowFactor || 0.62);
        e.disruptedTimer = Math.max(e.disruptedTimer || 0, c.disrupt || 0.35);
        break;
      }
    }
  }

  // Returns true while the ally is planted in the anticipation phase.
  startAllySpecialtyAttack(a, target, dmg) {
    const kit = alliedSpecialtyKit(a);
    if (!kit || a.meleeWeaponTime > 0 || !target?.alive) return false;
    a.meleeWeaponTime = a.meleeWeaponDuration = kit.duration;
    a.meleeWeaponContact = kit.contact;
    a.meleeWeaponAngle = a.facingAngle;
    a.meleeWeaponTarget = target;
    a.meleeWeaponDamage = dmg * kit.damageMult;
    return true;
  }

  advanceAllySpecialtyAttack(a, dt) {
    const previous = a.meleeWeaponTime;
    if (!(previous > 0)) return false;
    if (!a.alive || a.fearTimer > 0 || a.reactionPhase || this.state !== 'playing') {
      a.meleeWeaponTime = 0;
      a.meleeWeaponTarget = null;
      return false;
    }
    a.meleeWeaponTime = Math.max(0, previous - dt);
    const threshold = a.meleeWeaponDuration - a.meleeWeaponContact;
    if (previous > threshold && a.meleeWeaponTime <= threshold) {
      const target = a.meleeWeaponTarget;
      a.meleeWeaponTarget = null;
      const kit = alliedSpecialtyKit(a);
      if (kit && target?.alive) {
        const dx = target.x - a.x, dy = target.y - a.y;
        if (Math.hypot(dx,dy) <= kit.range + (target.radius || 16) &&
            Math.abs(angleDiff(Math.atan2(dy,dx),a.meleeWeaponAngle)) <= kit.halfArc) {
          if (target.typeId) {
            const damage = computeDamage({baseDamage:a.meleeWeaponDamage, kind:'physical',
              targetIsYokai:target.isYokai,targetWard:target.ward,targetBroken:target.brokenTimer>0});
            this.applyEnemyDamage(target,damage,a.meleeWeaponAngle,kit.knock,a,'melee');
          } else this.damageRift(target,Math.round(a.meleeWeaponDamage*.7));
        }
      }
    }
    return true;
  }

  advanceAllyAttack(a, dt) {
    const m = a.attackMotion;
    if (!m) return false;
    if (!a.alive || this.state !== 'playing' || a.fearTimer > 0) {
      a.attackMotion = null;
      return false;
    }
    m.elapsed += dt;
    if (m.elapsed < ALLY_MOTIONS[m.key].windup) return true;
    if (m.target) {
      const target = m.target;
      m.target = null; // Spend this contact even when the target moved or died.
      a.swingAnim = 0.2; // Legacy static-sprite fallback for this contact.
      if (target.alive && dist(a.x, a.y, target.x, target.y) <= a.range + (target.radius || 16)) {
        const aim = Math.atan2(target.y - a.y, target.x - a.x);
        if (Math.abs(angleDiff(aim, m.angle)) <= Math.PI / 3) {
          this.resolveAllyBasicAttack(a, target, m.dmg, m.key === 'bow' ? aim : m.angle);
        }
      }
    }
    if (allyMotionCell(m) < 0) a.attackMotion = null;
    return false;
  }

  updateAllies(dt, allyGrid) {
    const p = this.player;
    for (const a of this.allies) {
      if (gaitActorFor(a, false)) { a._gx = a.x; a._gy = a.y; }
      if (!a.alive) {
        a.attackMotion = null;
        continue;
      }

      if (a.hurtFlash > 0) a.hurtFlash -= dt;
      if (a.swingAnim > 0) a.swingAnim -= dt;
      if (a.atkTimer > 0) a.atkTimer -= dt;
      if (a.skillTimer > 0) a.skillTimer -= dt;
      if (a.fearTimer > 0) a.fearTimer -= dt;
      if (a.inspiredTimer > 0) a.inspiredTimer -= dt;
      if (a.healCooldown > 0) a.healCooldown -= dt;
      if (a.smokeCooldown > 0) a.smokeCooldown -= dt;
      if (a.powderCooldown > 0) a.powderCooldown -= dt;
      if (a.caltrapCooldown > 0) a.caltrapCooldown -= dt;

      if (this.advanceImpactReaction(a, dt)) continue;

      if ((a.isPeer || a.isStoryNpc) && a.hp < a.maxHp * 0.4 && a.hp !== a.downedRescueHp) {
        a.needsRescue = true;
        if (!a.rescueNotified) {
          a.rescueNotified = true;
          this.queueChatter(a.name, 'まずい……死ぬぞ、誰か助けてくれ！', 2.4, a);
        }
        if (dist(p.x, p.y, a.x, a.y) < 88) {
          a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.38);
          a.needsRescue = false;
          a.rescueNotified = false;
          a.fearTimer = 0;
          a.inspiredTimer = 5.0;
          if (p.moving) {
            this.rescued++;
            this.addBattleMerit('rescue', 18);
          }
          this.addPopup(a.x, a.y - 46, '救援!', '#5eead4', 17, 0.9);
          this.spawnBurst(a.x, a.y - 12, '#5eead4', 9, 95, 4);
        }
      } else if (a.hp >= a.maxHp * 0.62) {
        a.needsRescue = false;
      }

      if ((a.isRecruit || a.isPeer) && a.inspiredTimer <= 0 && a.fearTimer <= 0) {
        const scary = this.enemies.find(e => e.alive && e.isYokai && e.ward > 0 && dist(a.x, a.y, e.x, e.y) < 120);
        if (scary && Math.random() < dt * 0.22) {
          a.fearTimer = 2.5;
        }
      }

      if (this.advanceAllySpecialtyAttack(a, dt) || this.advanceAllyAttack(a, dt)) continue;
      if (this.tryAllySupport(a, dt)) {
        a.atkTimer = Math.max(a.atkTimer, 0.3);
        continue;
      }

      let moveX = 0;
      let moveY = 0;

      if (a.fearTimer > 0) {
        const dx = p.x - a.x;
        const dy = p.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 52) {
          moveX = dx / d;
          moveY = dy / d;
        }
      } else if (a.helpDownedPeer?.downed && this.safePeerHelper(a)) {
        const dx = a.helpDownedPeer.x - a.x;
        const dy = a.helpDownedPeer.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 22) {
          moveX = dx / d;
          moveY = dy / d;
        }
      } else {
        // AI retarget throttle for smooth 160+ unit performance
        a.retargetTimer = (a.retargetTimer || 0) - dt;
        let target = null;
        if (a.targetId && a.retargetTimer > 0) {
          target = this.enemies.find(e => e.alive && e.id === a.targetId) || this.rifts.find(r => r.alive && r.id === a.targetId);
        }
        if (!target || a.retargetTimer <= 0) {
          if (a.sacredBow) {
            const spirit = this.findNearestHostile(a.x, a.y, 760, 'spirit', 'spirit');
            target = spirit || this.findNearestHostile(a.x, a.y, 760, 'physical');
          } else target = this.findNearestHostile(a.x, a.y, 760, a.weapon === 'talisman' ? 'spirit' : 'physical');
          a.targetId = target?.id || null;
          a.retargetTimer = 0.24 + Math.random() * 0.14;
        }
        if (target) {
          const dx = target.x - a.x;
          const dy = target.y - a.y;
          const d = Math.hypot(dx, dy);
          if (Math.abs(dx) > 4) a.facingX = dx > 0 ? 1 : -1;
          a.facingAngle = Math.atan2(dy, dx);

          if (!a.attackMotion && a.skillTimer <= 0 && this.tryAllySkill(a, target, d)) {
            a.atkTimer = Math.max(a.atkTimer, 0.6);
          } else if (d <= a.range + (target.radius || 16)) {
            if (!a.attackMotion && a.atkTimer <= 0) {
              a.atkTimer = a.cooldown * (a.inspiredTimer > 0 ? 0.8 : 1.0);
              const dmg = a.atk * (a.inspiredTimer > 0 ? 1.2 : 1.0);
              if (this.startAllySpecialtyAttack(a, target, dmg)) continue;
              const key = a.isPeer && a.soldierWeapon === 'sword' ? 'sword' : allyMotionKey(a);
              if (key) {
                a.attackMotion = { key, elapsed: 0, dir: a.facingX, angle: a.facingAngle, target, dmg };
              } else {
                a.swingAnim = 0.2;
                this.resolveAllyBasicAttack(a, target, dmg, a.facingAngle);
              }
            }
          } else {
            moveX = dx / d;
            moveY = dy / d;
          }
        } else {
          const dx = p.x + 80 - a.x;
          const dy = p.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 140) {
            moveX = dx / d;
            moveY = dy / d;
          }
        }
      }

      if (a.attackMotion?.target) continue;
      const sep = separationFromGrid(a, allyGrid, 28, 1.05);
      moveX += sep.sx;
      moveY += sep.sy;

      const mm = Math.hypot(moveX, moveY);
      if (mm > 0.05) {
        const sp = a.speed * (a.inspiredTimer > 0 ? 1.15 : 1.0);
        a.x += (moveX / Math.max(1, mm)) * sp * dt;
        a.y += (moveY / Math.max(1, mm)) * sp * dt;
        if (Math.abs(moveX) > 0.1) a.facingX = moveX > 0 ? 1 : -1;
        a.walkPhase += dt * 9.5;
      } else {
        a.walkPhase += dt * 2.0;
      }

      this.resolveObstacles(a);
    }
    // Each supported ally pose follows its actual ground movement, including formation nudges.
    for (const a of this.allies) {
      if (!a.alive) continue;
      const actor = gaitActorFor(a, false);
      if (!actor) continue;
      if (a.gait?.actor !== actor) a.gait = createGait(actor);
      const gx = a._gx ?? a.x, gy = a._gy ?? a.y;
      stepGaitWorld(a.gait, dt, a.x, a.y, a.alive ? a.x-gx : 0, a.alive ? a.y-gy : 0, { dirX: a.facingX });
    }
  }

  landParadeAttack(enemy, attack) {
    const target = attack.targetId === 'player' ? this.player : this.allies.find(a => a.id === attack.targetId && a.alive);
    // The marked spot is fixed; escaping it avoids the whole attack.
    enemy.swingAnim = .24;
    if (!target || target.hp <= 0 || dist(target.x, target.y, attack.x, attack.y) > attack.radius) return;
    if (target === this.player) {
      this.damagePlayer(enemy.atk, enemy);
      return;
    }
    const blocked = this.autoGuards(target);
    const taken = peerPhysicalHit(target, this.mitigateClassHit(target, enemy.atk) * (blocked ? autoGuardDamageMult(target.guardMastery) : 1), true, enemy.atk);
    if (blocked && taken > 0) this.showAutoGuard(target);
    if (taken > 0 && target.hp > 0) {
      creditSpecialization(target, 'guard', enemy.id);
      this.useSecretArt(target, 'survive-melee');
    }
    target.hurtFlash = .16;
    this.startImpactReaction(target, taken, Math.atan2(target.y - enemy.y, target.x - enemy.x), blocked ? 26 : 58);
    if (target.hp <= 0) this.handleAllyDeath(target);
  }

  holdsFrontline(unit) {
    return unit.alive !== false && unit.hp > 0 && !unit.downed && !unit.fainted &&
      unit.reactionPhase !== 'down' && unit.reactionPhase !== 'rise' && !(unit.fearTimer > 0);
  }

  frontlineSoldiers() {
    const soldiers = this.allies.filter(a => a.isPeer && a.specializationClass === 'soldier' && this.holdsFrontline(a));
    if (this.heroClass === 'soldier' && this.holdsFrontline(this.player)) soldiers.push(this.player);
    return soldiers;
  }

  frontlineBetween(soldiers, fromX, fromY, toX, toY, ignore = null) {
    const dx = toX - fromX, dy = toY - fromY;
    if (Math.abs(dx) < 1e-7) return null;
    let first = null, nearest = Infinity;
    for (const soldier of soldiers) {
      if (soldier === ignore || !this.holdsFrontline(soldier)) continue;
      const t = (soldier.x - fromX) / dx;
      if (t < 0 || t > 1 || t >= nearest || Math.abs(soldier.y - (fromY + dy * t)) > 48) continue;
      first = soldier;
      nearest = t;
    }
    return first;
  }

  updateEnemies(dt, enemyGrid) {
    const p = this.player;
    const frontline = this.frontlineSoldiers();
    let alliesById;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.lastStand) updateLastStand(e, dt);
      const gaitActor = enemyGaitActor(e), gx = e.x, gy = e.y;
      if (gaitActor && !e.gait) e.gait = createGait(gaitActor);
      if (e.hurtFlash > 0) e.hurtFlash -= dt;
      if (e.swingAnim > 0) e.swingAnim -= dt;
      if (e.atkTimer > 0) e.atkTimer -= dt;
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) { e.slowTimer = 0; e.slowFactor = 1; }
      }
      if (e.disruptedTimer > 0) e.disruptedTimer = Math.max(0, e.disruptedTimer - dt);
      if (e.brokenTimer > 0) {
        e.brokenTimer -= dt;
        if (e.brokenTimer <= 0 && e.maxWard > 0) {
          e.ward = Math.round(e.maxWard * 0.65);
        }
      }

      if (Math.abs(e.kbX) > 2 || Math.abs(e.kbY) > 2) {
        e.x += e.kbX * dt;
        e.y += e.kbY * dt;
        e.kbX *= Math.pow(0.03, dt);
        e.kbY *= Math.pow(0.03, dt);
        this.resolveObstacles(e);
      }

      if (this.advanceImpactReaction(e, dt) || e.brokenTimer > 0) {
        if (e.paradeAttack) e.paradeAttack = null;
        if (gaitActor) stepGaitWorld(e.gait, dt, e.x, e.y, 0, 0, {dirX:e.facingX});
        continue;
      }

      if (e.paradeAttack) {
        const attack = e.paradeAttack;
        if (e.disruptedTimer > 0) e.paradeAttack = null;
        else {
          attack.left -= dt;
          if (attack.left <= 0) {
            e.paradeAttack = null;
            this.landParadeAttack(e, attack);
            if (this.state !== 'playing') return;
          }
        }
        continue;
      }

      // The encircling squad holds the site until a combatant closes in.
      if (((e.civilianGuard && this.civilianRescue?.phase === 'active') ||
           (e.prisonerGuard && this.capturedWarrior?.phase === 'guarded')) &&
          dist(e.x, e.y, p.x, p.y) > 145 &&
          !this.allies.some(a => a.alive && dist(e.x, e.y, a.x, a.y) < 105)) {
        if (gaitActor) stepGaitWorld(e.gait, dt, e.x, e.y, 0, 0, {dirX:e.facingX});
        continue;
      }

      // Enemy AI retarget throttle for smooth 160+ unit performance
      e.retargetTimer = (e.retargetTimer || 0) - dt;
      let target = null;
      if (e.targetId && e.retargetTimer > 0) {
        if (e.targetId === 'player') target = p;
        else {
          alliesById ??= new Map(this.allies.map(a=>[a.id,a]));
          const cached = alliesById.get(e.targetId);
          if (cached?.alive) target = cached;
        }
        if (target && target !== p && target.smokeTimer > 0) {
          // Smoke only distracts attention briefly: the enemy looks for another target.
          target = null;
          e.retargetTimer = 0;
        }
      }
      if (!target || e.retargetTimer <= 0) {
        target = p;
        let bestD = dist(e.x, e.y, p.x, p.y) * (e.isBoss ? 0.85 : 1.0);
        for (const a of this.allies) {
          if (!a.alive || a.smokeTimer > 0) continue;
          const d = dist(e.x, e.y, a.x, a.y);
          if (d < bestD) {
            bestD = d;
            target = a;
          }
        }
        e.targetId = target.id;
        e.retargetTimer = 0.22 + Math.random() * 0.14;
      }

      // A melee enemy must deal with an enemy-facing soldier before reaching a backliner.
      // Keep the desired target in the normal AI; routing resumes as soon as this line falls.
      const ranged = e.weapon === 'bow' || e.weapon === 'foxfire';
      if (!ranged) {
        const blocker = this.frontlineBetween(frontline, e.x, e.y, target.x, target.y, target);
        if (blocker) target = blocker;
      }
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const d = Math.hypot(dx, dy);
      if (Math.abs(dx) > 4) e.facingX = dx > 0 ? 1 : -1;
      e.facingAngle = Math.atan2(dy, dx);

      if (e.isBoss) {
        e.bossSkillTimer -= dt;
        if (e.bossSkillTimer <= 0 && d < 320) {
          e.bossSkillTimer = e.typeId === 'boss_yokai' ? 4.0 : 4.8;
          this.telegraphs.push({
            x: target.x,
            y: target.y,
            radius: e.typeId === 'boss_yokai' ? 118 : 92,
            timer: 1.0,
            maxTimer: 1.0,
            dmg: Math.round(e.atk * 1.4),
            isYokai: e.isYokai,
          });
        }
      }

      if (d <= e.atkRange + (target.radius || 16)) {
        if (e.atkTimer <= 0 && !(e.disruptedTimer > 0)) {
          e.atkTimer = e.atkCooldown;
          const parade = isNightParade(this.stage) && PARADE_ATTACKS[e.typeId];
          if (parade) {
            e.paradeAttack = { targetId: target.id, x: target.x, y: target.y,
              left: parade.duration, duration: parade.duration, radius: parade.radius };
            e.atkTimer += parade.duration;
            continue;
          }
          e.swingAnim = 0.24;
          if (e.weapon === 'bow' || e.weapon === 'foxfire') {
            if (e.weapon === 'bow') e.bowShotDir = Math.cos(e.facingAngle) >= -.02 ? 1 : -1;
            this.projectiles.push({
              bowLaunch: e.weapon === 'bow' ? bowLaunchFor(e, 'enemy', e.bowShotDir, e.facingAngle, 1.65) : undefined,
              team: 'enemy',
              kind: e.weapon === 'foxfire' ? 'foxfire' : 'enemy_arrow',
              x: e.x,
              y: e.y - 12,
              vx: Math.cos(e.facingAngle) * (e.weapon === 'foxfire' ? 250 : 300),
              vy: Math.sin(e.facingAngle) * (e.weapon === 'foxfire' ? 250 : 300),
              speed: 270,
              dmg: e.atk,
              life: 1.65,
              radius: e.weapon === 'foxfire' ? 9 : 6,
            });
          } else {
            if (target === p) {
              this.damagePlayer(e.atk, e);
              if (this.state !== 'playing') return;
            } else {
              const blocked = this.autoGuards(target);
              const taken = peerPhysicalHit(target, this.mitigateClassHit(target, e.atk) * (blocked ? autoGuardDamageMult(target.guardMastery) : 1), true, e.atk);
              if (blocked && taken > 0) this.showAutoGuard(target);
              if (taken > 0 && target.hp > 0) {
                creditSpecialization(target, 'guard', e.id);
                this.useSecretArt(target, 'survive-melee');
              }
              target.hurtFlash = 0.16;
              this.startImpactReaction(target, taken, Math.atan2(target.y - e.y, target.x - e.x), (e.isBoss ? 110 : 70) * (blocked ? .45 : 1));
              if (target.hp <= 0) this.handleAllyDeath(target);
            }
          }
        }
      } else {
        let moveX = dx / Math.max(0.1, d);
        let moveY = dy / Math.max(0.1, d);
        const sep = separationFromGrid(e, enemyGrid, e.radius + 5, 0.95);
        moveX += sep.sx;
        moveY += sep.sy;
        const mm = Math.hypot(moveX, moveY);
        if (mm > 0.05) {
          const slowMult = e.slowTimer > 0 ? Math.max(0.2, Math.min(1, e.slowFactor || 1)) : 1;
          const nextX = e.x + (moveX / Math.max(1, mm)) * e.speed * slowMult * dt;
          const nextY = e.y + (moveY / Math.max(1, mm)) * e.speed * slowMult * dt;
          const wall = this.frontlineBetween(frontline, e.x, e.y, nextX, nextY);
          const dir = Math.sign(nextX - e.x);
          e.x = wall ? e.x + dir * Math.max(0, Math.abs(wall.x - e.x) - .8) : nextX;
          e.y = nextY;
          e.walkPhase += dt * (e.isBoss ? 5.6 : 9.2);
        }
      }

      this.resolveObstacles(e);
      if (gaitActor) stepGaitWorld(e.gait, dt, e.x, e.y, e.x-gx, e.y-gy, {dirX:e.facingX});
    }
  }

  playerSmokeWindows() {
    let windows = null;
    for (const c of this.smokeClouds || []) {
      if (c.playerControl && c.life > 0) (windows ??= []).push({ cloud: c, life: c.life });
    }
    return windows;
  }

  updateProjectiles(dt, smokeWindows = this.playerSmokeWindows()) {
    const p = this.player;
    let smokePuffs = 0;
    for (const pr of this.projectiles) {
      pr.life -= dt;
      if ((pr.kind === 'talisman' || pr.kind === 'powder_ball') && pr.targetId) {
        const target = this.enemies.find(e => e.alive && e.id === pr.targetId) || this.rifts.find(r => r.alive && r.id === pr.targetId);
        if (target) {
          const ang = Math.atan2(target.y - pr.y, target.x - pr.x);
          pr.vx += (Math.cos(ang) * pr.speed - pr.vx) * Math.min(1, dt * 11);
          pr.vy += (Math.sin(ang) * pr.speed - pr.vy) * Math.min(1, dt * 11);
        }
      }
      const stepDt=pr.ninjaLaunch?Math.min(dt,Math.max(0,pr.life+dt)):dt;
      if(pr.ninjaLaunch && !ninjaLineClear(pr.x,pr.y,pr.x+pr.vx*stepDt,pr.y+pr.vy*stepDt,this.pillars)){
        pr.life=0;continue;
      }
      const stepX = pr.vx * stepDt, stepY = pr.vy * stepDt;
      if (pr.team === 'enemy' && smokeWindows && pr.life + dt > 0) {
        let first = Infinity;
        for (const {cloud, life} of smokeWindows) {
          const active = stepDt > 0 ? Math.min(1, life / stepDt, (pr.life + dt) / stepDt) : 0;
          first = Math.min(first, smokeEntryFraction(pr.x, pr.y, stepX, stepY, cloud, active));
        }
        if (first !== Infinity) {
          pr.life = 0;
          if (smokePuffs++ < 4) this.spawnBurst(pr.x + stepX * first, pr.y + stepY * first - 8, '#dbeafe', 3, 28, 3.1);
          continue; // No actor/room hit can be applied by a projectile absorbed in transit.
        }
      }
      pr.x += stepX;
      pr.y += stepY;

      if (pr.team === 'ally') {
        let hit = false, consumed=false;
        for (const e of this.enemies) {
          if (!e.alive || pr.classUpArrow?.hits.has(e.id)) continue;
          if (dist(pr.x, pr.y, e.x, e.y) <= e.radius + pr.radius + 4) {
            const isSpirit = pr.kind === 'talisman' || pr.sacred === true;
            const isPowder = pr.kind === 'powder_ball';
            const res = computeDamage({
              baseDamage: pr.dmg,
              kind: isSpirit ? 'spirit' : 'physical',
              targetIsYokai: e.isYokai,
              targetWard: e.ward,
              targetBroken: e.brokenTimer > 0,
              harmony: this.stats.harmony,
            });
            const kind=isSpirit?'spirit':pr.kind==='arrow'?'arrow':isPowder?'powder':'throw';
            const origin=pr.specializationOriginX!==undefined?{x:pr.specializationOriginX,y:pr.specializationOriginY}:undefined;
            const landed = this.applyEnemyDamage(e, res, Math.atan2(pr.vy, pr.vx), pr.knock ?? (isSpirit ? 38 : isPowder ? 12 : 22), pr.owner || 'ally',kind,origin);
            if (landed === false && !isSpirit && e.damageAffinity === 'spirit') continue;
            if (landed !== false && isPowder && e.alive) this.interruptEnemy(e, pr.owner);
            if (landed !== false && isSpirit && res.brokeWard) sfx.wardBreak();
            else if (landed !== false && isSpirit && res.spiritIneffective) sfx.resist();
            this.spawnBurst(pr.x, pr.y, isPowder ? '#fef3c7' : res.spiritIneffective ? '#94a3b8' : isSpirit ? '#38bdf8' : '#e2e8f0', 4, 70, 3);
            hit = true;
            if(pr.classUpArrow?.remaining>0) {
              pr.classUpArrow.hits.add(e.id);
              pr.classUpArrow.remaining--;
              pr.dmg *= pr.classUpArrow.damageRatio ?? .76;
            } else consumed=true;
            break;
          }
        }
        if (!hit && (pr.kind === 'talisman' || pr.owner === 'player')) {
          for (const r of this.rifts) {
            if (!r.alive) continue;
            if (dist(pr.x, pr.y, r.x, r.y) <= r.radius + pr.radius) {
              const mult = (pr.kind === 'talisman' || pr.sacred) ? 1.45 : 0.7;
              this.damageRift(r, Math.round(pr.dmg * mult), pr.owner === 'player');
              hit = consumed = true;
              break;
            }
          }
        }
        if (consumed) pr.life = 0;
      } else {
        if (dist(pr.x, pr.y, p.x, p.y) <= p.radius + pr.radius) {
          this.damagePlayer(pr.dmg, null, Math.atan2(pr.vy, pr.vx), 38, true);
          if (this.state !== 'playing') return;
          pr.life = 0;
          continue;
        }
        for (const a of this.allies) {
          if (!a.alive) continue;
          if (dist(pr.x, pr.y, a.x, a.y) <= a.radius + pr.radius) {
            const before = a.hp;
            const blocked = this.autoGuards(a);
            const mitigated = this.mitigateClassHit(a, pr.dmg);
            const incoming = blocked ? Math.max(1, Math.round(mitigated * autoGuardDamageMult(a.guardMastery))) : mitigated;
            if (pr.kind === 'enemy_arrow' && pr.team === 'enemy') peerPhysicalHit(a, incoming, false, pr.dmg);
            else {
              a.hp = Math.max(0, a.hp - incoming);
              if (a.hp < before) creditIncomingToughness(a, pr.dmg);
            }
            a.hurtFlash = 0.15;
            if (blocked && a.hp < before) this.showAutoGuard(a);
            this.startImpactReaction(a, before - a.hp, Math.atan2(pr.vy, pr.vx), blocked ? 17 : 38);
            if (a.hp <= 0) this.handleAllyDeath(a);
            pr.life = 0;
            break;
          }
        }
      }
    }
    this.projectiles = this.projectiles.filter(pr => pr.life > 0);
  }

  updateTelegraphs(dt) {
    const p = this.player;
    for (const tg of this.telegraphs) {
      tg.timer -= dt;
      if (tg.timer <= 0) {
        this.shake = Math.max(this.shake, 9);
        this.spawnBurst(tg.x, tg.y, tg.isYokai ? '#a855f7' : '#ef4444', 16, 170, 5);
        this.addDecal(tg.x, tg.y, 'scorch', 'rgba(40,12,24,0.34)', tg.radius * 0.6, 0, 0.42);
        if (dist(p.x, p.y, tg.x, tg.y) <= tg.radius) {
          this.damagePlayer(tg.dmg, null, Math.atan2(p.y - tg.y, p.x - tg.x), 120);
          if (this.state !== 'playing') return;
        }
        for (const a of this.allies) {
          if (a.alive && dist(a.x, a.y, tg.x, tg.y) <= tg.radius) {
            const before = a.hp;
            a.hp = Math.max(0, a.hp - this.mitigateClassHit(a, Math.round(tg.dmg * 0.72)));
            if (a.hp < before) creditIncomingToughness(a, tg.dmg);
            a.hurtFlash = 0.2;
            this.startImpactReaction(a, before - a.hp, Math.atan2(a.y - tg.y, a.x - tg.x), 120);
            if (a.hp <= 0) this.handleAllyDeath(a);
          }
        }
      }
    }
    this.telegraphs = this.telegraphs.filter(tg => tg.timer > 0);
  }

  updateEffects(dt) {
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter(s => s.life > 0);
    for (const th of this.thrusts) th.life -= dt;
    this.thrusts = this.thrusts.filter(th => th.life > 0);
    for (const b of this.barriers) b.life -= dt;
    this.barriers = this.barriers.filter(b => b.life > 0);
    for (const af of this.afterimages) af.life -= dt;
    this.afterimages = this.afterimages.filter(af => af.life > 0);
    for (const pt of this.particles) {
      pt.life -= dt;
      if (pt.bound === 'player' && this.player) {
        pt.x = this.player.x + (pt.ox || 0);
        pt.y = this.player.y + (pt.oy || 0);
      } else {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }
      pt.z = Math.max(0, (pt.z || 0) + (pt.vz || 0) * dt);
      pt.vz = (pt.vz || 0) - 240 * dt;
    }
    this.particles = this.particles.filter(pt => pt.life > 0);
    for (const pop of this.popups) {
      pop.life -= dt;
      pop.y += pop.vy * dt;
      pop.vy *= Math.pow(0.18, dt);
    }
    this.popups = this.popups.filter(pop => pop.life > 0);
    for (const d of this.dyingUnits) {
      d.life = d.pending && d.evacuationWaiting && d.life > 0 ? Math.max(.4, d.life - dt) : d.life - dt;
      if (d.permanentPeer) continue; // Cinematic motion is render-only; anchor never drifts.
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vx *= Math.pow(0.08, dt);
      d.vy *= Math.pow(0.08, dt);
    }
    this.dyingUnits = this.dyingUnits.filter(d => d.life > 0);
    for (const sw of this.shockwaves) sw.life -= dt;
    this.shockwaves = this.shockwaves.filter(sw => sw.life > 0);
  }

  updateAmbient(dt) {
    for (const am of this.ambient) {
      am.phase += dt * 1.8;
      am.x += (am.vx + Math.sin(am.phase) * 9) * dt;
      am.y += (am.vy + Math.cos(am.phase * 0.7) * 5) * dt;
      if (am.x < -80) am.x = MAP_WIDTH + 60;
      if (am.x > MAP_WIDTH + 80) am.x = -60;
      if (am.y < -80) am.y = MAP_HEIGHT + 60;
      if (am.y > MAP_HEIGHT + 80) am.y = -60;
    }
  }

  consumeDecals() {
    if (!this.pendingDecals.length) return [];
    const out = this.pendingDecals;
    this.pendingDecals = [];
    return out;
  }

  getRemainingEnemies() {
    let count = this.spawnQueue.length;
    for (const e of this.enemies) if (e.alive && !e.civilianGuard && !e.prisonerGuard) count++;
    return count;
  }
}
