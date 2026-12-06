import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createField, treatHuman, joinCompanion, hurtCompanion, stepCompanions,
  companionDamage, companionGunDamage, gainCompanionXp, createClanFavor,
  spawnWeaponDrop, meleeWeaponPower,
  KO_SECONDS, CLAN_FAVOR_PER_TREAT, CLAN_FRIENDLY_AT, COMPANION_JOIN_CHANCE,
} from '../js/field.mjs';
import { findStealthTarget } from '../js/stealth.mjs';
import { connectCombat } from '../js/combat.mjs';
import { createChatterState, stepChatter } from '../js/chatter.mjs';

const makeHuman = (over = {}) => ({
  x: 0, z: 0, y: 0, yaw: 0, alive: true, hp: 100, maxHp: 100,
  faction: 'human', clan: 'iron_fang', variant: 'bandit', alerted: true, aware: 1,
  ...over,
});
const makeField = () => {
  const f = createField({ half: 320, playerStart: { x: 0, z: 0 }, boxes: [], spawns: [], lamps: [] });
  f.stock.meds = 3;
  return f;
};

test('treating a knocked-out human wakes them, costs one med and raises clan favor', () => {
  const f = makeField();
  const g = { zombies: [] };
  const z = makeHuman({ ko: KO_SECONDS, koHp: 20, hp: 0 });
  const res = treatHuman(f, g, z, () => 0.9);
  assert.equal(res.ok, true);
  assert.equal(res.joined, false);
  assert.equal(f.stock.meds, 2, 'one med consumed');
  assert.equal(z.ko, 0);
  assert.equal(z.hp, 35, 'wakes at 35% hp');
  assert.equal(z.alerted, false);
  assert.equal(f.clanFavor.iron_fang, CLAN_FAVOR_PER_TREAT);
});

test('treat requires a med and changes nothing without one', () => {
  const f = makeField();
  f.stock.meds = 0;
  const z = makeHuman({ ko: 10, hp: 0 });
  const before = { ...f.stock };
  const res = treatHuman(f, { zombies: [z] }, z, () => 0);
  assert.equal(res.ok, false);
  assert.deepEqual(f.stock, before);
  assert.equal(z.ko, 10);
  assert.equal(z.hp, 0);
});

test('treating a non-KO human is a no-op', () => {
  const f = makeField();
  const z = makeHuman({ hp: 50 });
  const res = treatHuman(f, { zombies: [z] }, z, () => 0);
  assert.equal(res.ok, false);
  assert.equal(f.stock.meds, 3);
});

test('favor crossing the friendly threshold is reported once', () => {
  const f = makeField();
  f.clanFavor.iron_fang = CLAN_FRIENDLY_AT - CLAN_FAVOR_PER_TREAT;
  const z = makeHuman({ ko: 5, hp: 0 });
  const res = treatHuman(f, { zombies: [z] }, z, () => 0.9);
  assert.equal(res.favorNow, CLAN_FRIENDLY_AT);
  assert.equal(res.favorCrossed, true);
  assert.equal(res.clanName, '鉄牙団');
});

test('a very lucky roll makes them a companion; unlucky does not', () => {
  const f = makeField();
  const z1 = makeHuman({ ko: 5, hp: 0 });
  const lucky = treatHuman(f, { zombies: [z1] }, z1, () => COMPANION_JOIN_CHANCE / 2);
  assert.equal(lucky.joined, true);
  assert.ok(z1.companion, 'companion data present');
  assert.equal(z1.companion.level, 1);
  assert.equal(z1.faction, 'ally');

  const z2 = makeHuman({ ko: 5, hp: 0, x: 9 });
  const unlucky = treatHuman(f, { zombies: [z1, z2] }, z2, () => 0.99);
  assert.equal(unlucky.joined, false);
  assert.equal(z2.companion, undefined);
});

test('companion cap prevents unlimited joins', () => {
  const f = makeField();
  const g = { zombies: [] };
  for (let i = 0; i < 3; i++) {
    const z = makeHuman({ ko: 5, hp: 0, x: i * 3 });
    g.zombies.push(z);
    joinCompanion(z);
  }
  const extra = makeHuman({ ko: 5, hp: 0, x: 99 });
  g.zombies.push(extra);
  const res = treatHuman(f, g, extra, () => 0);
  assert.equal(res.ok, true);
  assert.equal(res.joined, false, 'cap reached');
  assert.equal(extra.companion, undefined);
});

test('companion takes infection on zombie hits and is lost at 100 or on hp death', () => {
  const f = makeField();
  const z = makeHuman({ hp: 100 });
  joinCompanion(z);
  hurtCompanion(f, z, 10);
  assert.equal(z.companion.infection, 6);
  assert.equal(z.hp, 90);
  for (let i = 0; i < 20 && z.alive; i++) hurtCompanion(f, z, 1);
  assert.equal(z.alive, false, 'lost to infection');
  assert.match(f.message, /感染で倒れた/);

  const z2 = makeHuman({ hp: 10 });
  joinCompanion(z2);
  hurtCompanion(f, z2, 99);
  assert.equal(z2.alive, false, 'lost to hp');
  assert.match(f.message, /仲間を失った/);
});

test('companion xp levels up hp and damage', () => {
  const z = makeHuman({ hp: 100, maxHp: 100 });
  joinCompanion(z);
  const before = companionDamage(z);
  assert.equal(gainCompanionXp(z, 100), true);
  assert.equal(z.companion.level, 2);
  assert.ok(z.maxHp > 100, 'maxHp grows');
  assert.ok(companionDamage(z) > before, 'damage grows');
});

test('stepCompanions follows the player and attacks the nearest zombie', () => {
  const f = makeField();
  const hits = [];
  const z = makeHuman({ x: 0, z: 0, hp: 100 });
  joinCompanion(z);
  const zombie = { x: 1, z: 0, y: 0, alive: true, hp: 50, faction: 'zombie' };
  const g = {
    zombies: [z, zombie],
    pos: { x: 6, z: 0, y: 0 },
    zCol: [],
    hitZombie: (target, dmg) => { hits.push([target, dmg]); target.hp -= dmg; return target.hp <= 0; },
  };
  stepCompanions(f, g, 0.5);
  assert.equal(z.state, 'attack', 'attacks when zombie is adjacent');
  assert.equal(hits.length, 1);
  // farther away: follows instead of attacking
  zombie.x = 30;
  stepCompanions(f, g, 0.5);
  assert.equal(z.state, 'walk');
  assert.ok(z.x > 0 && z.x < 6, 'moved toward player');
});

test('sneaking player keeps the companion at a greater distance', () => {
  const f = makeField();
  f.sneaking = true;
  const z = makeHuman({ x: 8, z: 0, hp: 100 });
  joinCompanion(z);
  const g = { zombies: [z], pos: { x: 0, z: 0, y: 0 }, zCol: [], hitZombie: () => false };
  stepCompanions(f, g, 0.5);
  const d = Math.hypot(z.x - 0, z.z - 0);
  assert.ok(d >= 3.0, `keeps sneak distance (dist ${d.toFixed(2)})`);
});

test('knocked-out humans and companions are not stealth-kill targets', () => {
  const ko = makeHuman({ ko: 10, hp: 0, alerted: false, x: 0, z: 1 });
  const comp = makeHuman({ x: 0, z: 1, alerted: false });
  joinCompanion(comp);
  const target = findStealthTarget([ko, comp], { x: 0, z: 2, sneaking: true });
  assert.equal(target, null);
});

test('createClanFavor seeds every base clan at zero', () => {
  const fav = createClanFavor();
  assert.deepEqual(Object.keys(fav).sort(), ['iron_fang', 'night_crow', 'scrap_dogs']);
  assert.ok(Object.values(fav).every((v) => v === 0));
});

test('companion heals itself with its own meds when hurt', () => {
  const f = makeField();
  const z = makeHuman({ hp: 25, maxHp: 100, weaponId: 'stick' });
  joinCompanion(z);
  assert.equal(z.companion.inv.meds, 2, 'starts with meds');
  const g = { zombies: [z], pos: { x: 1, z: 0, y: 0 }, zCol: [], hitZombie: () => false };
  stepCompanions(f, g, 0.1);
  assert.equal(z.companion.inv.meds, 1, 'used one med');
  assert.ok(z.hp > 25, `hp restored (${z.hp})`);
});

test('companion picks up a stronger dropped weapon and equips it', () => {
  const f = makeField();
  const z = makeHuman({ x: 0, z: 0, hp: 100, weaponId: 'stick' });
  joinCompanion(z);
  assert.equal(z.companion.equip.melee, 'stick');
  const stronger = ['bat', 'katana', 'hammer'].find((w) => meleeWeaponPower(w) > meleeWeaponPower('stick'));
  assert.ok(stronger, 'a stronger melee weapon exists');
  const drop = spawnWeaponDrop(f, stronger, 3, 0);
  const g = { zombies: [z], pos: { x: -2, z: 0, y: 0 }, zCol: [], hitZombie: () => false };
  stepCompanions(f, g, 1.0);
  assert.ok(f.weaponDrops.includes(drop) === false, 'drop consumed');
  assert.ok(z.companion.bag.includes(stronger), 'weapon in bag');
  assert.equal(z.companion.equip.melee, stronger, 'auto-equipped');
});

test('equipped armor reduces companion damage taken', () => {
  const f = makeField();
  const z = makeHuman({ hp: 100, weaponId: 'stick' });
  joinCompanion(z);
  hurtCompanion(f, z, 10);
  const unarmoredLoss = 100 - z.hp;
  const z2 = makeHuman({ hp: 100, weaponId: 'stick' });
  joinCompanion(z2);
  z2.companion.equip.armor.body = 'scrap_plate';
  hurtCompanion(f, z2, 10);
  const armoredLoss = 100 - z2.hp;
  assert.ok(armoredLoss < unarmoredLoss, `armor reduces damage (${armoredLoss} < ${unarmoredLoss})`);
});

test('equipped gun gives the companion ranged damage', () => {
  const z = makeHuman({ weaponId: 'stick' });
  joinCompanion(z);
  assert.equal(companionGunDamage(z), 0, 'no gun equipped yet');
  z.companion.equip.gun = 'bow';
  assert.ok(companionGunDamage(z) > 0, 'gun damage from weapon def');
});

test('finishing blows on a knocked-out human kill them instead of looping KO forever', () => {
  const f = makeField();
  const z = makeHuman({ hp: 100, maxHp: 100 });
  const game = {
    zombies: [z],
    score: 0,
    kills: 0,
    heads: 0,
    pickups: [],
    gearDrops: [],
    hud: { kill() {} },
    hitZombie(target, dmg) {
      target.hp -= dmg;
      if (target.hp <= 0) {
        target.hp = 0;
        target.alive = false;
        this.kills += 1;
        return true;
      }
      return false;
    },
  };
  connectCombat(game, () => f, () => 16, () => 0.5);

  // 1発目の致命傷でKOへ移行（生きているが ko > 0）
  const k1 = game.hitZombie(z, 120, false, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { melee: true });
  assert.equal(k1, false, 'first lethal blow knocks out human');
  assert.equal(z.alive, true);
  assert.ok(z.ko > 0, 'human entered KO state');

  // KO中の追い打ちで koHp を削り切ると、再KOせず確実に死亡する
  const k2 = game.hitZombie(z, 200, false, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, { melee: true });
  assert.equal(k2, true, 'finishing blow kills KO human');
  assert.equal(z.alive, false, 'human is dead after KO finishing blow');
  assert.equal(z.ko, 0, 'KO timer is cleared');
});

test('knocked-out humans do not speak idle chatter', () => {
  const ch = createChatterState();
  ch.cooldown = 0;
  const z = makeHuman({ ko: KO_SECONDS, hp: 0, x: 2, z: 0 });
  stepChatter(ch, [z], { x: 0, z: 0 }, 0.1, () => 0.2);
  assert.equal(ch.active.length, 0, 'KO human should not trigger chatter');
});
