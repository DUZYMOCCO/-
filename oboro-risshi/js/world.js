/**
 * 朧京立志伝 — 2.5D見下ろし戦場シミュレーション
 * 敵も味方もわらわら押し合う合戦、霊障/破魔ブレイク、武法合一、同期救援、号令を統合管理
 */
import { MAP_WIDTH, MAP_HEIGHT, ENEMY_TYPES, COMPANIONS, ORDER_MODES } from './data.js';
import { computePlayerStats, computeDamage, computeStageReward } from './rules.js';
import { sfx } from './audio.js';

const MAX_ACTIVE_ENEMIES = 40;
const MAX_PARTICLES = 150;
const MAX_POPUPS = 48;
const MAX_DECALS = 140;
const REINFORCE_INTERVAL = 6.2;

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

export class BattleWorld {
  constructor(stage, save, callbacks = {}) {
    this.stage = stage;
    this.save = save;
    this.stats = computePlayerStats(save);
    this.callbacks = callbacks;

    this.time = 0;
    this.state = 'intro'; // 'intro' | 'playing' | 'paused' | 'victory' | 'defeat'
    this.hitstop = 0;
    this.shake = 0;
    this.waveBanner = null; // { text, sub, timer }
    this.midEventDone = false;
    this.chatter = null; // { speaker, portraitId, text, timer }
    this.chatterQueue = [];

    this.kills = 0;
    this.yokaiKills = 0;
    this.battleMerit = 0;
    this.rescued = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.orderIndex = 2; // 'free' default for recruit, auto-switches cleanly
    this.orderUnlocked = this.stats.rank.canCommand || stage.id >= 3;
    this.orderMode = this.orderUnlocked ? 'assault' : 'free';
    this.orderIndex = ORDER_MODES.findIndex(o => o.id === this.orderMode);

    this.waveIndex = 0;
    this.spawnQueue = [];
    this.spawnTimer = 0.2;
    this.waveClearDelay = 0;
    this.reinforceTimer = 4.0;
    this.nextUnitId = 1;
    this.result = null;

    // Input state updated by UI controller
    this.input = { mx: 0, my: 0 };

    // Player
    this.player = {
      id: 'player',
      x: 420,
      y: MAP_HEIGHT * 0.5,
      vx: 0,
      vy: 0,
      radius: 17,
      hp: this.stats.maxHp,
      maxHp: this.stats.maxHp,
      spirit: Math.round(this.stats.maxSpirit * 0.55),
      maxSpirit: this.stats.maxSpirit,
      facingAngle: 0,
      facingX: 1,
      walkPhase: 0,
      moving: false,
      comboStep: 0,
      comboResetTimer: 0,
      slashCooldown: 0,
      slashAnim: 0,
      slashAngle: 0,
      talismanCooldown: 0,
      barrierCooldown: 0,
      dashCooldown: 0,
      dashTimer: 0,
      dashVx: 0,
      dashVy: 0,
      invuln: 0,
      hurtFlash: 0,
      mistTimer: 0,
      mistTick: 0,
    };

    // Camera
    this.camX = this.player.x;
    this.camY = this.player.y;

    // Entities
    this.allies = [];
    this.enemies = [];
    this.projectiles = [];
    this.telegraphs = [];
    this.slashes = [];
    this.barriers = [];
    this.afterimages = [];
    this.particles = [];
    this.popups = [];
    this.pendingDecals = [];
    this.ambient = [];

    this.rifts = (stage.miasmaRifts || []).map((r, i) => ({
      id: `rift_${i}`,
      x: r.x,
      y: r.y,
      radius: r.radius || 34,
      hp: r.hp || 180,
      maxHp: r.hp || 180,
      alive: true,
      spawnTimer: 7 + i * 2.2,
      hurtFlash: 0,
    }));

    this.pillars = (stage.pillars || []).map(p => ({ ...p }));

    this.spawnInitialAllies();
    this.initAmbient();
    this.prepareWave(0);
    this.showWaveBanner(`${stage.code}  ${stage.title}`, stage.subtitle, 2.6);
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
    const baseOffsets = [
      { x: 30, y: -78 },
      { x: -18, y: 82 },
      { x: 86, y: -32 },
      { x: 64, y: 52 },
    ];
    COMPANIONS.forEach((c, idx) => {
      const off = baseOffsets[idx] || { x: -40, y: -50 + idx * 35 };
      const bonus = this.stats.rank.level * 12;
      this.allies.push({
        id: c.id,
        name: c.name,
        role: c.role,
        weapon: c.weapon,
        x: clamp(this.player.x + off.x, 100, MAP_WIDTH - 100),
        y: clamp(this.player.y + off.y, 120, MAP_HEIGHT - 120),
        vx: 0,
        vy: 0,
        radius: c.isOfficer ? 17 : 15,
        hp: c.hp + bonus,
        maxHp: c.hp + bonus,
        atk: c.atk + Math.round(this.stats.rank.level * 2.2),
        speed: c.speed,
        range: c.range,
        cooldown: c.cooldown,
        atkTimer: Math.random() * 0.6,
        color: c.color,
        trim: c.trim,
        isDirectPeer: c.isDirectPeer,
        isOfficer: c.isOfficer,
        isRecruit: false,
        facingX: 1,
        facingAngle: 0,
        walkPhase: Math.random() * Math.PI * 2,
        swingAnim: 0,
        hurtFlash: 0,
        fearTimer: 0,
        inspiredTimer: 0,
        alive: true,
        needsRescue: false,
        rescueNotified: false,
        reviveCooldown: 0,
      });
    });

    // わらわら一般新兵
    const extraCount = this.stage.alliesExtra || 12;
    for (let i = 0; i < extraCount; i++) {
      this.spawnExtraRecruit(i, extraCount);
    }
  }

  spawnExtraRecruit(idx, total, fromCamp = false) {
    const roll = idx % 5;
    const weapon = roll === 0 ? 'bow' : roll % 2 === 0 ? 'spear' : 'katana';
    const x = fromCamp ? randRange(120, 210) : clamp(this.player.x - 160 + (idx % 4) * 78 + randRange(-18, 18), 110, 680);
    const y = fromCamp
      ? randRange(MAP_HEIGHT * 0.28, MAP_HEIGHT * 0.72)
      : clamp(MAP_HEIGHT * 0.24 + (idx / Math.max(1, total - 1)) * (MAP_HEIGHT * 0.52) + randRange(-26, 26), 140, MAP_HEIGHT - 140);
    this.allies.push({
      id: `recruit_${this.nextUnitId++}`,
      name: '味方兵',
      role: weapon === 'bow' ? '弓' : weapon === 'spear' ? '槍' : '太刀',
      weapon,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: 14,
      hp: weapon === 'bow' ? 88 : 112,
      maxHp: weapon === 'bow' ? 88 : 112,
      atk: weapon === 'bow' ? 9 : 11,
      speed: randRange(92, 108),
      range: weapon === 'bow' ? 235 : weapon === 'spear' ? 42 : 34,
      cooldown: weapon === 'bow' ? 1.55 : 1.05,
      atkTimer: Math.random() * 0.8,
      color: '#2b4c7e',
      trim: '#e2e8f0',
      isDirectPeer: idx < this.stats.rank.personalGuards,
      isOfficer: false,
      isRecruit: true,
      facingX: 1,
      facingAngle: 0,
      walkPhase: Math.random() * Math.PI * 2,
      swingAnim: 0,
      hurtFlash: 0,
      fearTimer: 0,
      inspiredTimer: 0,
      alive: true,
      needsRescue: false,
      rescueNotified: false,
      reviveCooldown: 0,
    });
  }

  initAmbient() {
    this.ambient = [];
    const theme = this.stage.theme;
    const count = theme === 'fog_river' ? 26 : 38;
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
    // Shuffle non-boss spawns slightly so enemies stream in varied squads
    const normals = [];
    const bosses = [];
    for (const group of wave.spawns) {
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
    this.spawnTimer = 0.15;

    // Trigger wave 2 story event
    if (index + 1 === this.stage.midEvent?.triggerWave && !this.midEventDone) {
      this.midEventDone = true;
      for (const line of this.stage.midEvent.lines) {
        this.queueChatter(line.speaker, line.text, 3.8);
      }
    }
  }

  startPlaying() {
    if (this.state === 'intro') {
      this.state = 'playing';
      // Pre-spawn an immediate skirmish front so frame 1 already looks lively!
      for (let i = 0; i < Math.min(14, this.spawnQueue.length); i++) {
        this.spawnNextFromQueue(true);
      }
    }
  }

  togglePause() {
    if (this.state === 'playing') this.state = 'paused';
    else if (this.state === 'paused') this.state = 'playing';
    return this.state;
  }

  queueChatter(speaker, text, timer = 3.2) {
    const entry = { speaker, portraitId: this.portraitIdForSpeaker(speaker), text, timer };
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

  spawnEnemy(typeId, x, y) {
    const def = ENEMY_TYPES[typeId];
    if (!def) return null;
    const isBoss = def.isBoss;
    const name = isBoss && this.stage.bossName ? this.stage.bossName : def.name;
    const enemy = {
      id: `enemy_${this.nextUnitId++}`,
      typeId,
      name,
      isYokai: def.isYokai,
      isBoss,
      weapon: def.weapon,
      x: clamp(x, 80, MAP_WIDTH - 80),
      y: clamp(y, 100, MAP_HEIGHT - 100),
      vx: 0,
      vy: 0,
      radius: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      atk: def.atk,
      speed: def.speed,
      atkRange: def.atkRange,
      atkCooldown: def.atkCooldown,
      atkTimer: randRange(0.35, 1.1),
      ward: def.maxWard,
      maxWard: def.maxWard,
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
      bossSkillTimer: isBoss ? 3.8 : 0,
      alive: true,
    };
    this.enemies.push(enemy);
    if (isBoss) {
      this.showWaveBanner(`強敵出現  ${name}`, def.isYokai ? '霊障を破魔で砕け！' : '一騎討ちで討ち取れ！', 2.6);
      this.shake = Math.max(this.shake, 9);
    }
    return enemy;
  }

  spawnNextFromQueue(initialFront = false) {
    if (!this.spawnQueue.length) return;
    if (this.enemies.length >= MAX_ACTIVE_ENEMIES) return;
    const typeId = this.spawnQueue.shift();
    const def = ENEMY_TYPES[typeId];
    let x, y;
    const liveRifts = this.rifts.filter(r => r.alive);
    if (!initialFront && def?.isYokai && liveRifts.length && Math.random() < 0.65) {
      const r = liveRifts[Math.floor(Math.random() * liveRifts.length)];
      x = r.x + randRange(-55, 55);
      y = r.y + randRange(-55, 55);
    } else if (initialFront) {
      x = randRange(1280, 1780);
      y = randRange(230, MAP_HEIGHT - 230);
    } else if (def?.isBoss) {
      x = 1890;
      y = MAP_HEIGHT * 0.5 + randRange(-120, 120);
    } else {
      const side = Math.random();
      if (side < 0.65) {
        x = randRange(MAP_WIDTH - 180, MAP_WIDTH - 90);
        y = randRange(160, MAP_HEIGHT - 160);
      } else if (side < 0.825) {
        x = randRange(1250, MAP_WIDTH - 120);
        y = randRange(110, 190);
      } else {
        x = randRange(1250, MAP_WIDTH - 120);
        y = randRange(MAP_HEIGHT - 190, MAP_HEIGHT - 110);
      }
    }
    this.spawnEnemy(typeId, x, y);
  }

  cycleOrder() {
    if (!this.orderUnlocked || this.state !== 'playing') return null;
    this.orderIndex = (this.orderIndex + 1) % ORDER_MODES.length;
    this.orderMode = ORDER_MODES[this.orderIndex].id;
    const current = ORDER_MODES[this.orderIndex];
    sfx.order();
    this.addPopup(this.player.x, this.player.y - 54, `号令：${current.label}`, '#fde68a', 17, 1.0);
    this.spawnBurst(this.player.x, this.player.y, '#fbbf24', 10, 110, 4);
    return current;
  }

  // ---- Player Actions ----
  triggerSlash() {
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.slashCooldown > 0) return false;

    // Subtle auto-aim toward closest enemy or rift in range
    const target = this.findNearestHostile(p.x, p.y, 195);
    if (target) {
      p.facingAngle = Math.atan2(target.y - p.y, target.x - p.x);
      p.facingX = Math.cos(p.facingAngle) >= -0.05 ? 1 : -1;
    }

    const step = p.comboStep;
    p.comboStep = (p.comboStep + 1) % 3;
    p.comboResetTimer = 0.78;
    p.slashCooldown = step === 2 ? 0.34 : 0.21;
    p.slashAnim = 0.22;
    p.slashAngle = p.facingAngle;

    // Lunge slightly forward
    p.x += Math.cos(p.facingAngle) * (step === 2 ? 16 : 9);
    p.y += Math.sin(p.facingAngle) * (step === 2 ? 16 : 9);
    this.resolveObstacles(p);

    const isFinisher = step === 2;
    const range = this.stats.slashRange * (isFinisher ? 1.24 : 1.0);
    const arc = this.stats.slashArc * (isFinisher ? 1.2 : 1.0);
    const dmgBase = this.stats.slashDmg * (isFinisher ? 1.38 : 1.0);

    sfx.slash(step);
    this.slashes.push({
      x: p.x,
      y: p.y,
      angle: p.facingAngle,
      range,
      arc,
      step,
      unified: this.stats.harmony.mode === 'unified',
      life: 0.22,
      maxLife: 0.22,
    });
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

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d > range + e.radius) continue;
      const ang = Math.atan2(e.y - p.y, e.x - p.x);
      if (Math.abs(angleDiff(ang, p.facingAngle)) > arc * 0.55) continue;

      hitAny = true;
      const res = computeDamage({
        baseDamage: dmgBase,
        kind: 'physical',
        targetIsYokai: e.isYokai,
        targetWard: e.ward,
        targetBroken: e.brokenTimer > 0,
        harmony: this.stats.harmony,
      });
      this.applyEnemyDamage(e, res, p.facingAngle, isFinisher ? 155 : 92, true);
      if (res.resisted) resistedAny = true;
      if (res.brokeWard) brokeAny = true;
    }

    // Miasma rifts
    for (const r of this.rifts) {
      if (!r.alive) continue;
      const d = dist(p.x, p.y, r.x, r.y);
      if (d > range + r.radius) continue;
      const ang = Math.atan2(r.y - p.y, r.x - p.x);
      if (Math.abs(angleDiff(ang, p.facingAngle)) > arc * 0.65) continue;
      hitAny = true;
      this.damageRift(r, Math.round(dmgBase * 0.85));
    }

    if (hitAny) {
      this.hitstop = Math.max(this.hitstop, isFinisher ? 0.045 : 0.022);
      this.shake = Math.max(this.shake, brokeAny ? 8 : isFinisher ? 4.5 : 2.2);
      if (brokeAny) sfx.wardBreak();
      else if (resistedAny) sfx.resist();
      else sfx.hit();
    }
    return true;
  }

  triggerTalisman() {
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.talismanCooldown > 0) return false;
    if (p.spirit < this.stats.talismanCost) {
      this.addPopup(p.x, p.y - 48, '霊力不足', '#93c5fd', 13, 0.55);
      return false;
    }
    p.spirit -= this.stats.talismanCost;
    p.talismanCooldown = 0.28;

    const targets = this.pickTalismanTargets(this.stats.talismanCount);
    sfx.talisman();
    for (let i = 0; i < this.stats.talismanCount; i++) {
      const target = targets[i % Math.max(1, targets.length)] || null;
      const baseAngle = target ? Math.atan2(target.y - p.y, target.x - p.x) : p.facingAngle;
      const spread = this.stats.talismanCount > 1 ? (i - (this.stats.talismanCount - 1) / 2) * 0.2 : 0;
      const ang = baseAngle + spread;
      if (target) p.facingX = Math.cos(baseAngle) >= -0.05 ? 1 : -1;
      this.projectiles.push({
        team: 'ally',
        kind: 'talisman',
        x: p.x + Math.cos(ang) * 16,
        y: p.y + Math.sin(ang) * 16,
        vx: Math.cos(ang) * 420,
        vy: Math.sin(ang) * 420,
        speed: 440,
        dmg: this.stats.talismanDmg,
        targetId: target?.id || null,
        life: 1.55,
        radius: 10,
      });
    }
    this.spawnBurst(p.x, p.y - 12, '#38bdf8', 6, 85, 3.5);
    return true;
  }

  triggerBarrier() {
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.barrierCooldown > 0) return false;
    if (p.spirit < this.stats.barrierCost) {
      this.addPopup(p.x, p.y - 48, '霊力不足', '#93c5fd', 13, 0.55);
      return false;
    }
    p.spirit -= this.stats.barrierCost;
    p.barrierCooldown = 1.65;
    p.invuln = Math.max(p.invuln, 0.35);

    const rad = this.stats.barrierRadius;
    sfx.barrier();
    this.shake = Math.max(this.shake, 7.5);
    this.barriers.push({
      x: p.x,
      y: p.y,
      radius: rad,
      unified: this.stats.harmony.mode === 'unified',
      life: 0.72,
      maxLife: 0.72,
    });
    this.addDecal(p.x, p.y, 'scorch', 'rgba(56,189,248,0.18)', rad * 0.65, 0, 0.35);

    // Self & allies heal + remove fear + inspire
    const healedSelf = Math.min(p.maxHp - p.hp, this.stats.barrierHeal);
    p.hp += healedSelf;
    if (healedSelf > 0) this.addPopup(p.x, p.y - 54, `+${Math.round(healedSelf)}`, '#5eead4', 15, 0.75);

    let ralliedCount = 0;
    for (const a of this.allies) {
      if (!a.alive) continue;
      if (dist(p.x, p.y, a.x, a.y) <= rad * 1.15) {
        a.hp = Math.min(a.maxHp, a.hp + this.stats.barrierHeal * 1.4);
        if (a.fearTimer > 0) {
          a.fearTimer = 0;
          ralliedCount++;
        }
        a.inspiredTimer = 6.0;
      }
    }
    if (ralliedCount > 0) {
      this.battleMerit += ralliedCount * 8;
      this.addPopup(p.x, p.y - 72, '鼓舞!', '#fde68a', 17, 0.9);
    }

    // Damage enemies + massive ward break
    let brokeAny = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(p.x, p.y, e.x, e.y);
      if (d <= rad + e.radius) {
        const res = computeDamage({
          baseDamage: this.stats.barrierDmg,
          kind: 'spirit',
          targetIsYokai: e.isYokai,
          targetWard: e.ward,
          targetBroken: e.brokenTimer > 0,
          harmony: this.stats.harmony,
        });
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        this.applyEnemyDamage(e, res, ang, 175, true);
        if (res.brokeWard) brokeAny = true;
      }
    }

    for (const r of this.rifts) {
      if (!r.alive) continue;
      if (dist(p.x, p.y, r.x, r.y) <= rad + r.radius) {
        this.damageRift(r, Math.round(this.stats.barrierDmg * 1.65));
      }
    }
    if (brokeAny) sfx.wardBreak();
    this.spawnBurst(p.x, p.y, '#7dd3fc', 16, 170, 4.5);
    return true;
  }

  triggerDash() {
    if (this.state !== 'playing') return false;
    const p = this.player;
    if (p.dashCooldown > 0 || p.dashTimer > 0) return false;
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
    p.invuln = Math.max(p.invuln, 0.34);
    p.dashVx = dx * 520;
    p.dashVy = dy * 520;
    p.facingAngle = Math.atan2(dy, dx);
    p.facingX = dx >= -0.05 ? 1 : -1;
    sfx.dash();
    this.spawnBurst(p.x, p.y, '#e2e8f0', 7, 90, 3.5);
    return true;
  }

  findNearestHostile(x, y, maxDist = Infinity) {
    let best = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(x, y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (!best) {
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
      .filter(e => e.alive && dist(p.x, p.y, e.x, e.y) <= 460)
      .sort((a, b) => {
        const scoreA = (a.ward > 0 ? -500 : 0) + (a.isBoss ? -180 : 0) + dist(p.x, p.y, a.x, a.y);
        const scoreB = (b.ward > 0 ? -500 : 0) + (b.isBoss ? -180 : 0) + dist(p.x, p.y, b.x, b.y);
        return scoreA - scoreB;
      });
    if (!candidates.length) {
      const rifts = this.rifts.filter(r => r.alive && dist(p.x, p.y, r.x, r.y) <= 460);
      return rifts.slice(0, count);
    }
    return candidates.slice(0, count);
  }

  applyEnemyDamage(e, res, knockAngle, knockPower, fromPlayer) {
    if (!e.alive) return;
    if (res.wardDamage > 0 && e.ward > 0) {
      e.ward = Math.max(0, e.ward - res.wardDamage);
    }
    if (res.brokeWard) {
      e.brokenTimer = 4.5;
      this.addPopup(e.x, e.y - e.radius - 32, '破魔!', '#67e8f9', 19, 1.0);
      this.spawnBurst(e.x, e.y, '#67e8f9', 14, 155, 4.5);
      this.addDecal(e.x, e.y, 'scorch', 'rgba(103,232,249,0.22)', e.radius * 1.9, 0, 0.38);
      if (fromPlayer) {
        this.player.spirit = Math.min(this.player.maxSpirit, this.player.spirit + 16);
        this.battleMerit += 10;
      }
    }

    e.hp -= res.totalHpDamage;
    e.hurtFlash = 0.14;
    const kbFactor = e.isBoss ? 0.18 : e.brokenTimer > 0 ? 1.15 : 0.72;
    e.kbX += Math.cos(knockAngle) * knockPower * kbFactor;
    e.kbY += Math.sin(knockAngle) * knockPower * kbFactor;

    if (fromPlayer) {
      this.player.spirit = Math.min(this.player.maxSpirit, this.player.spirit + this.stats.spiritGainPerHit * (res.resisted ? 0.45 : 1));
      this.combo++;
      this.comboTimer = 2.6;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      const color = res.resisted ? '#cbd5e1' : res.flameDamage > 0 ? '#7dd3fc' : e.brokenTimer > 0 ? '#fde047' : '#fff';
      const label = res.resisted ? `${res.totalHpDamage} 抵` : `${res.totalHpDamage}`;
      this.addPopup(e.x + randRange(-10, 10), e.y - e.radius - 18, label, color, e.brokenTimer > 0 ? 17 : 14, 0.65);
    }

    if (e.hp <= 0) {
      e.alive = false;
      this.kills++;
      if (e.isYokai) this.yokaiKills++;
      this.battleMerit += e.merit;
      const burstColor = e.isYokai ? '#a855f7' : '#991b1b';
      this.spawnBurst(e.x, e.y - 10, burstColor, e.isBoss ? 26 : 9, e.isBoss ? 190 : 120, e.isBoss ? 5.5 : 3.8);
      this.addDecal(
        e.x,
        e.y,
        'ink',
        e.isYokai ? 'rgba(67,24,104,0.34)' : 'rgba(90,18,22,0.32)',
        e.radius * 1.45,
        Math.random() * Math.PI * 2,
        0.42
      );
      if (e.isBoss) {
        this.shake = Math.max(this.shake, 11);
        this.hitstop = Math.max(this.hitstop, 0.08);
        this.addPopup(e.x, e.y - 54, `${e.name} 討伐!`, '#fbbf24', 20, 1.3);
      }
    }
  }

  damageRift(r, amount) {
    if (!r.alive) return;
    r.hp -= amount;
    r.hurtFlash = 0.14;
    this.addPopup(r.x, r.y - 42, `${amount}`, '#e879f9', 15, 0.6);
    if (r.hp <= 0) {
      r.alive = false;
      this.battleMerit += 45;
      this.shake = Math.max(this.shake, 8);
      sfx.wardBreak();
      this.spawnBurst(r.x, r.y, '#c084fc', 20, 160, 5);
      this.addDecal(r.x, r.y, 'scorch', 'rgba(126,34,206,0.28)', 56, 0, 0.45);
      this.addPopup(r.x, r.y - 56, '瘴気浄化!', '#c4b5fd', 19, 1.1);
      this.queueChatter('白川 澪', '瘴気の渦が消えました。押し返せます！', 2.8);
    }
  }

  damagePlayer(amount) {
    const p = this.player;
    if (p.invuln > 0 || p.dashTimer > 0 || this.state !== 'playing') return;
    const dmg = Math.max(1, Math.round(amount));
    p.hp -= dmg;
    p.invuln = 0.5;
    p.hurtFlash = 0.24;
    this.shake = Math.max(this.shake, 6);
    sfx.hurt();
    this.addPopup(p.x, p.y - 44, `-${dmg}`, '#f87171', 16, 0.72);
    if (p.hp <= 0) {
      p.hp = 0;
      this.finishBattle(false);
    }
  }

  resolveObstacles(ent) {
    ent.x = clamp(ent.x, 56 + ent.radius, MAP_WIDTH - 56 - ent.radius);
    ent.y = clamp(ent.y, 92 + ent.radius, MAP_HEIGHT - 64 - ent.radius);

    // River collision except on bridges
    const river = this.stage.river;
    if (river && ent.x > river.xMin - ent.radius && ent.x < river.xMax + ent.radius) {
      const onBridge = (river.bridges || []).some(b => ent.y >= b.yMin + 6 && ent.y <= b.yMax - 6);
      if (!onBridge) {
        const mid = (river.xMin + river.xMax) * 0.5;
        ent.x = ent.x < mid ? river.xMin - ent.radius : river.xMax + ent.radius;
      }
    }

    // Solid pillars / trees / lanterns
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

  finishBattle(won) {
    if (this.state === 'victory' || this.state === 'defeat') return;
    this.state = won ? 'victory' : 'defeat';
    const reward = computeStageReward({
      save: this.save,
      stage: this.stage,
      won,
      battleMerit: this.battleMerit,
      kills: this.kills,
      yokaiKills: this.yokaiKills,
      rescued: this.rescued,
      maxCombo: this.maxCombo,
    });
    this.result = {
      won,
      ...reward,
      kills: this.kills,
      yokaiKills: this.yokaiKills,
      rescued: this.rescued,
      maxCombo: this.maxCombo,
      outroLines: won ? this.stage.outroLines || [] : [],
    };
    if (won && reward.promoted) sfx.promote();
    if (this.callbacks.onFinish) this.callbacks.onFinish(this.result);
  }

  update(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;
    this.updateAmbient(dt);

    if (this.state !== 'playing') {
      // Gently breathe camera in intro/result
      this.camX += (this.player.x - this.camX) * Math.min(1, dt * 4);
      this.camY += (this.player.y - this.camY) * Math.min(1, dt * 4);
      return;
    }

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

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Update player
    this.updatePlayer(dt);

    // Passive spirit regen
    this.player.spirit = Math.min(this.player.maxSpirit, this.player.spirit + (5.2 + this.stats.houLevel * 0.45) * dt);

    // Reinforce extra recruits slowly so battlefield always feels lively
    const aliveRecruits = this.allies.filter(a => a.alive && a.isRecruit).length;
    if (aliveRecruits < (this.stage.alliesExtra || 12)) {
      this.reinforceTimer -= dt;
      if (this.reinforceTimer <= 0) {
        this.reinforceTimer = REINFORCE_INTERVAL;
        this.spawnExtraRecruit(aliveRecruits, this.stage.alliesExtra || 12, true);
      }
    }

    // Rifts spawn occasional gaki
    for (const r of this.rifts) {
      if (!r.alive) continue;
      if (r.hurtFlash > 0) r.hurtFlash -= dt;
      if (this.waveIndex >= 1) {
        r.spawnTimer -= dt;
        if (r.spawnTimer <= 0 && this.enemies.length < MAX_ACTIVE_ENEMIES) {
          r.spawnTimer = 9.5;
          this.spawnEnemy('gaki', r.x + randRange(-36, 36), r.y + randRange(-36, 36));
        }
      }
    }

    // Wave spawning
    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.length < MAX_ACTIVE_ENEMIES) {
        this.spawnNextFromQueue(false);
        this.spawnTimer = randRange(0.45, 0.85);
      }
    }

    this.updateAllies(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateTelegraphs(dt);
    this.updateEffects(dt);

    // Remove dead non-named enemies promptly
    this.enemies = this.enemies.filter(e => e.alive);

    // Camera follow smoothly with subtle look-ahead
    const targetCamX = clamp(this.player.x + Math.cos(this.player.facingAngle) * 32, 220, MAP_WIDTH - 220);
    const targetCamY = clamp(this.player.y + Math.sin(this.player.facingAngle) * 18, 180, MAP_HEIGHT - 180);
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 6.5);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 6.5);

    // Wave advancement / victory check
    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveClearDelay += dt;
      if (this.waveClearDelay >= 0.8) {
        this.waveClearDelay = 0;
        if (this.waveIndex + 1 < this.stage.waves.length) {
          this.prepareWave(this.waveIndex + 1);
          const nextNum = this.waveIndex + 1;
          this.showWaveBanner(`第${nextNum}波 接近`, nextNum === this.stage.waves.length ? '敵将が出陣する！' : '戦線を押し上げよ', 2.4);
          // Light heal pulse between waves
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.14));
        } else {
          this.finishBattle(true);
        }
      }
    }
  }

  updatePlayer(dt) {
    const p = this.player;
    if (p.slashCooldown > 0) p.slashCooldown -= dt;
    if (p.slashAnim > 0) p.slashAnim -= dt;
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
      p.dashTimer -= dt;
      p.x += p.dashVx * dt;
      p.y += p.dashVy * dt;
      this.afterimages.push({
        x: p.x,
        y: p.y,
        facingX: p.facingX,
        life: 0.2,
        maxLife: 0.2,
      });
      this.resolveObstacles(p);
      return;
    }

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
      p.facingAngle = Math.atan2(ny, nx);
      if (Math.abs(nx) > 0.1) p.facingX = nx > 0 ? 1 : -1;
      p.moving = true;
      p.walkPhase += dt * 11.5;
    } else {
      p.vx = 0;
      p.vy = 0;
      p.moving = false;
      p.walkPhase += dt * 2.2;
    }

    this.resolveObstacles(p);

    // Subtle miasma drain near active rifts
    let nearRift = false;
    for (const r of this.rifts) {
      if (r.alive && dist(p.x, p.y, r.x, r.y) < 170) {
        nearRift = true;
        break;
      }
    }
    if (nearRift) {
      p.mistTick += dt;
      if (p.mistTick >= 1.4) {
        p.mistTick = 0;
        const drain = Math.max(1, Math.round(4 * (1 - this.stats.mistResist)));
        this.damagePlayer(drain);
      }
    } else {
      p.mistTick = 0;
    }
  }

  updateAllies(dt) {
    const p = this.player;
    for (const a of this.allies) {
      if (!a.alive) {
        if (!a.isRecruit) {
          a.reviveCooldown -= dt;
          if (a.reviveCooldown <= 0) {
            a.alive = true;
            a.hp = Math.round(a.maxHp * 0.55);
            a.x = clamp(p.x - 100 + randRange(-40, 40), 100, MAP_WIDTH - 100);
            a.y = clamp(p.y + randRange(-70, 70), 120, MAP_HEIGHT - 120);
            a.needsRescue = false;
            a.rescueNotified = false;
          }
        }
        continue;
      }

      if (a.hurtFlash > 0) a.hurtFlash -= dt;
      if (a.swingAnim > 0) a.swingAnim -= dt;
      if (a.atkTimer > 0) a.atkTimer -= dt;
      if (a.fearTimer > 0) a.fearTimer -= dt;
      if (a.inspiredTimer > 0) a.inspiredTimer -= dt;

      // Rescue trigger for named companions
      if (!a.isRecruit && a.hp < a.maxHp * 0.42) {
        a.needsRescue = true;
        if (!a.rescueNotified) {
          a.rescueNotified = true;
          this.queueChatter(a.name, 'くっ……すまない、手を貸してくれ！', 2.6);
        }
        if (dist(p.x, p.y, a.x, a.y) < 92) {
          a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.48);
          a.needsRescue = false;
          a.rescueNotified = false;
          a.fearTimer = 0;
          a.inspiredTimer = 6.0;
          this.rescued++;
          this.battleMerit += 25;
          this.addPopup(a.x, a.y - 46, '救援!', '#5eead4', 17, 0.95);
          this.spawnBurst(a.x, a.y - 12, '#5eead4', 10, 100, 4);
        }
      } else if (a.hp >= a.maxHp * 0.65) {
        a.needsRescue = false;
      }

      // Fear check for recruits near strong yokai
      if (a.isRecruit && a.inspiredTimer <= 0 && a.fearTimer <= 0) {
        const scary = this.enemies.find(e => e.alive && e.isYokai && e.ward > 0 && dist(a.x, a.y, e.x, e.y) < 120);
        if (scary && Math.random() < dt * 0.25) {
          a.fearTimer = 2.8;
        }
      }

      let moveX = 0;
      let moveY = 0;

      if (a.fearTimer > 0) {
        // Run slightly toward player
        const dx = p.x - a.x;
        const dy = p.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d > 48) {
          moveX = dx / d;
          moveY = dy / d;
        }
      } else {
        const useGuard = this.orderUnlocked && this.orderMode === 'guard' && (a.isDirectPeer || !a.isOfficer);
        const target = this.findNearestHostile(a.x, a.y, useGuard ? 240 : 620);

        if (useGuard && dist(a.x, a.y, p.x, p.y) > 155) {
          const dx = p.x - a.x;
          const dy = p.y - a.y;
          const d = Math.hypot(dx, dy);
          moveX = dx / d;
          moveY = dy / d;
        } else if (target) {
          const dx = target.x - a.x;
          const dy = target.y - a.y;
          const d = Math.hypot(dx, dy);
          if (Math.abs(dx) > 4) a.facingX = dx > 0 ? 1 : -1;
          a.facingAngle = Math.atan2(dy, dx);

          if (d <= a.range + (target.radius || 16)) {
            if (a.atkTimer <= 0) {
              a.atkTimer = a.cooldown * (a.inspiredTimer > 0 ? 0.78 : 1.0);
              a.swingAnim = 0.2;
              const dmg = a.atk * (a.inspiredTimer > 0 ? 1.25 : 1.0);
              if (a.weapon === 'bow' || a.weapon === 'talisman') {
                this.projectiles.push({
                  team: 'ally',
                  kind: a.weapon === 'talisman' ? 'talisman' : 'arrow',
                  x: a.x,
                  y: a.y - 10,
                  vx: Math.cos(a.facingAngle) * (a.weapon === 'talisman' ? 350 : 390),
                  vy: Math.sin(a.facingAngle) * (a.weapon === 'talisman' ? 350 : 390),
                  speed: 370,
                  dmg,
                  targetId: target.id,
                  life: 1.2,
                  radius: 7,
                });
              } else if (target.typeId) {
                const res = computeDamage({
                  baseDamage: dmg,
                  kind: 'physical',
                  targetIsYokai: target.isYokai,
                  targetWard: target.ward,
                  targetBroken: target.brokenTimer > 0,
                });
                this.applyEnemyDamage(target, res, a.facingAngle, 48, false);
              } else if (target.alive) {
                this.damageRift(target, Math.round(dmg * 0.75));
              }
            }
          } else {
            moveX = dx / d;
            moveY = dy / d;
          }
        } else {
          // Drift forward toward enemy front / player
          const tx = this.orderMode === 'assault' ? p.x + 240 : p.x + 60;
          const ty = p.y;
          const dx = tx - a.x;
          const dy = ty - a.y;
          const d = Math.hypot(dx, dy);
          if (d > 140) {
            moveX = dx / d;
            moveY = dy / d;
          }
        }
      }

      // Soft separation from other allies
      for (const other of this.allies) {
        if (other === a || !other.alive) continue;
        const dx = a.x - other.x;
        const dy = a.y - other.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.1 && d < 42) {
          moveX += (dx / d) * 0.9;
          moveY += (dy / d) * 0.9;
        }
      }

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
  }

  updateEnemies(dt) {
    const p = this.player;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.hurtFlash > 0) e.hurtFlash -= dt;
      if (e.swingAnim > 0) e.swingAnim -= dt;
      if (e.atkTimer > 0) e.atkTimer -= dt;
      if (e.brokenTimer > 0) {
        e.brokenTimer -= dt;
        if (e.brokenTimer <= 0 && e.maxWard > 0) {
          // Recover partial ward if left alive
          e.ward = Math.round(e.maxWard * 0.65);
        }
      }

      // Knockback decay
      if (Math.abs(e.kbX) > 2 || Math.abs(e.kbY) > 2) {
        e.x += e.kbX * dt;
        e.y += e.kbY * dt;
        e.kbX *= Math.pow(0.03, dt);
        e.kbY *= Math.pow(0.03, dt);
        this.resolveObstacles(e);
      }

      if (e.brokenTimer > 0) continue; // Stunned during 破魔ブレイク

      // Pick nearest target among player and living allies
      let target = p;
      let bestD = dist(e.x, e.y, p.x, p.y) * (e.isBoss ? 0.85 : 1.0);
      for (const a of this.allies) {
        if (!a.alive) continue;
        const d = dist(e.x, e.y, a.x, a.y);
        if (d < bestD) {
          bestD = d;
          target = a;
        }
      }

      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const d = Math.hypot(dx, dy);
      if (Math.abs(dx) > 4) e.facingX = dx > 0 ? 1 : -1;
      e.facingAngle = Math.atan2(dy, dx);

      // Boss red telegraph slam
      if (e.isBoss) {
        e.bossSkillTimer -= dt;
        if (e.bossSkillTimer <= 0 && d < 320) {
          e.bossSkillTimer = e.typeId === 'boss_yokai' ? 4.2 : 5.2;
          this.telegraphs.push({
            x: target.x,
            y: target.y,
            radius: e.typeId === 'boss_yokai' ? 118 : 92,
            timer: 1.05,
            maxTimer: 1.05,
            dmg: Math.round(e.atk * 1.45),
            isYokai: e.isYokai,
          });
        }
      }

      if (d <= e.atkRange + (target.radius || 16)) {
        if (e.atkTimer <= 0) {
          e.atkTimer = e.atkCooldown;
          e.swingAnim = 0.24;
          if (e.weapon === 'bow' || e.weapon === 'foxfire') {
            this.projectiles.push({
              team: 'enemy',
              kind: e.weapon === 'foxfire' ? 'foxfire' : 'enemy_arrow',
              x: e.x,
              y: e.y - 12,
              vx: Math.cos(e.facingAngle) * (e.weapon === 'foxfire' ? 245 : 290),
              vy: Math.sin(e.facingAngle) * (e.weapon === 'foxfire' ? 245 : 290),
              speed: 260,
              dmg: e.atk,
              life: 1.7,
              radius: e.weapon === 'foxfire' ? 9 : 6,
            });
          } else {
            if (target === p) {
              this.damagePlayer(e.atk);
            } else {
              target.hp -= e.atk;
              target.hurtFlash = 0.16;
              if (target.hp <= 0) {
                target.hp = 0;
                target.alive = false;
                target.reviveCooldown = 14;
                this.spawnBurst(target.x, target.y - 8, '#94a3b8', 6, 80, 3);
              }
            }
          }
        }
      } else {
        let moveX = dx / Math.max(0.1, d);
        let moveY = dy / Math.max(0.1, d);
        // Crowd separation so enemies swarm organically around player
        for (let i = 0; i < this.enemies.length; i++) {
          const other = this.enemies[i];
          if (other === e || !other.alive) continue;
          const ox = e.x - other.x;
          const oy = e.y - other.y;
          const od = Math.hypot(ox, oy);
          const minSep = e.radius + other.radius + 4;
          if (od > 0.1 && od < minSep) {
            moveX += (ox / od) * 0.8;
            moveY += (oy / od) * 0.8;
          }
        }
        const mm = Math.hypot(moveX, moveY);
        if (mm > 0.05) {
          e.x += (moveX / Math.max(1, mm)) * e.speed * dt;
          e.y += (moveY / Math.max(1, mm)) * e.speed * dt;
          e.walkPhase += dt * (e.isBoss ? 5.6 : 9.2);
        }
      }

      this.resolveObstacles(e);
    }
  }

  updateProjectiles(dt) {
    const p = this.player;
    for (const pr of this.projectiles) {
      pr.life -= dt;
      if (pr.kind === 'talisman' && pr.targetId) {
        const target = this.enemies.find(e => e.alive && e.id === pr.targetId) || this.rifts.find(r => r.alive && r.id === pr.targetId);
        if (target) {
          const ang = Math.atan2(target.y - pr.y, target.x - pr.x);
          pr.vx += (Math.cos(ang) * pr.speed - pr.vx) * Math.min(1, dt * 11);
          pr.vy += (Math.sin(ang) * pr.speed - pr.vy) * Math.min(1, dt * 11);
        }
      }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.team === 'ally') {
        let hit = false;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (dist(pr.x, pr.y, e.x, e.y) <= e.radius + pr.radius + 4) {
            const isSpirit = pr.kind === 'talisman';
            const res = computeDamage({
              baseDamage: pr.dmg,
              kind: isSpirit ? 'spirit' : 'physical',
              targetIsYokai: e.isYokai,
              targetWard: e.ward,
              targetBroken: e.brokenTimer > 0,
              harmony: this.stats.harmony,
            });
            this.applyEnemyDamage(e, res, Math.atan2(pr.vy, pr.vx), isSpirit ? 42 : 24, isSpirit);
            if (isSpirit && res.brokeWard) sfx.wardBreak();
            this.spawnBurst(pr.x, pr.y, isSpirit ? '#38bdf8' : '#e2e8f0', 4, 70, 3);
            hit = true;
            break;
          }
        }
        if (!hit && pr.kind === 'talisman') {
          for (const r of this.rifts) {
            if (!r.alive) continue;
            if (dist(pr.x, pr.y, r.x, r.y) <= r.radius + pr.radius) {
              this.damageRift(r, Math.round(pr.dmg * 1.45));
              hit = true;
              break;
            }
          }
        }
        if (hit) pr.life = 0;
      } else {
        // Enemy shot
        if (dist(pr.x, pr.y, p.x, p.y) <= p.radius + pr.radius) {
          this.damagePlayer(pr.dmg);
          pr.life = 0;
          continue;
        }
        for (const a of this.allies) {
          if (!a.alive) continue;
          if (dist(pr.x, pr.y, a.x, a.y) <= a.radius + pr.radius) {
            a.hp -= pr.dmg;
            a.hurtFlash = 0.15;
            if (a.hp <= 0) {
              a.hp = 0;
              a.alive = false;
              a.reviveCooldown = 14;
            }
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
        this.spawnBurst(tg.x, tg.y, tg.isYokai ? '#a855f7' : '#ef4444', 18, 175, 5);
        this.addDecal(tg.x, tg.y, 'scorch', 'rgba(40,12,24,0.34)', tg.radius * 0.6, 0, 0.42);
        if (dist(p.x, p.y, tg.x, tg.y) <= tg.radius) {
          this.damagePlayer(tg.dmg);
        }
        for (const a of this.allies) {
          if (a.alive && dist(a.x, a.y, tg.x, tg.y) <= tg.radius) {
            a.hp -= Math.round(tg.dmg * 0.65);
            a.hurtFlash = 0.2;
            if (a.hp <= 0) {
              a.hp = 0;
              a.alive = false;
              a.reviveCooldown = 14;
            }
          }
        }
      }
    }
    this.telegraphs = this.telegraphs.filter(tg => tg.timer > 0);
  }

  updateEffects(dt) {
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter(s => s.life > 0);

    for (const b of this.barriers) b.life -= dt;
    this.barriers = this.barriers.filter(b => b.life > 0);

    for (const af of this.afterimages) af.life -= dt;
    this.afterimages = this.afterimages.filter(af => af.life > 0);

    for (const pt of this.particles) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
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
    return this.spawnQueue.length + this.enemies.length;
  }
}
