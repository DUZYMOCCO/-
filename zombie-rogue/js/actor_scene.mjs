import { loadSurvivorVisuals, meleeClipName } from './survivor_visuals.mjs?v=41';
import { reactionClip, playerReactionClip } from './hit_reaction.mjs?v=1';
import { buildMeleeVisuals, createMeleeTrail } from './melee_visuals.mjs?v=37';
import { loadBanditGirlLibrary } from './anime_girl.mjs?v=40';

const BADGE_COLORS = {
  bomber: 0xa04d40, juggernaut: 0x617583, stalker: 0x5c4d65, spitter: 0x657e46, runner: 0x78674d,
};

export function playerClip(stance, armed, combo, moveAmount) {
  if (stance === 'prone') return 'Prone';
  if (combo?.swinging) return meleeClipName(combo.weaponId, combo.step);
  if (stance === 'crouch') return 'Crouch';
  if (armed) return 'GunAim';
  if (moveAmount > .72) return 'Run';
  return moveAmount > .1 ? 'Walk' : 'Idle';
}

// The host still owns positioning, damage, cooldowns, weapons and pooled model lifetimes.
export function installActors(THREE, game, fallback) {
  let library, banditGirls, player, armor, melee, trail, gunRig;
  let alive = true;
  const enemies = new Map();
  const oldTrails = Object.values(game.mTrail);
  let meleeId = null;
  const releaseZombie = game.releaseZombie;
  const origCrowdUpdate = game.crowd?.update;
  if (game.crowd) {
    // 原作の遠距離マイクラ風ブロック群衆LODを無効化し、遠距離もsurvivor.glbの軽量SurvivorFarで統一する
    game.crowd.update = () => {};
    if (game.crowd.group) game.crowd.group.visible = false;
    if (game.crowd.inst) game.crowd.inst.visible = false;
  }

  loadBanditGirlLibrary(THREE).then((loaded) => {
    if (!loaded) return;
    if (!alive) { loaded.dispose(); return; }
    banditGirls = loaded;
  });

  function hide(objects) {
    const saved = objects.map((object) => [object, object.visible]);
    for (const [object] of saved) object.visible = false;
    return saved;
  }

  function restore(entry) {
    if (!entry.hidden) return;
    for (const [object, visible] of entry.hidden) object.visible = visible;
    entry.hidden = null;
  }

  function dropEnemy(enemy) {
    const record = enemies.get(enemy);
    if (!record) return;
    restore(record);
    record.actor.dispose();
    enemies.delete(enemy);
  }

  game.releaseZombie = function (enemy) {
    dropEnemy(enemy);
    return releaseZombie.call(this, enemy);
  };

  const ready = loadSurvivorVisuals(THREE).then((loaded) => {
    if (!loaded) return false;
    if (!alive) { loaded.dispose(); return false; }
    player = loaded.create({ role: 'player' });
    if (!player) { loaded.dispose(); return false; }
    library = loaded;
    fallback.clearAttached(game.p);
    for (const mesh of game.p.roleMeshes) mesh.visible = false;
    game.p.root.add(player.root);
    melee = buildMeleeVisuals(THREE);
    trail = createMeleeTrail(THREE, game.scene);
    player.meleeSocket.add(...Object.values(melee.meshes));
    gunRig = new THREE.Group();
    gunRig.name = 'Ranged weapon rig';
    player.gunSocket.add(gunRig);
    for (const { group } of Object.values(game.weapons)) gunRig.add(group);
    if (armor) player.setArmor(armor);
    return true;
  });

  function updatePlayer(dt, { stance = 'stand', armed = false, combo = null, meleeId: nextMelee = 'stick' } = {}) {
    if (!player) return;
    const react = combo?.swinging ? null : playerReactionClip(game, dt);
    const clip = react ? react.clip : playerClip(stance, armed, combo, game.moveAmt);
    const moving = game.moveAmt > .12;
    const progress = react ? react.progress : clip.startsWith('Melee_') ? combo.progress
      : !moving && (stance === 'prone' || stance === 'crouch') ? 0 : undefined;
    const moveSpeed = clip === 'Run' ? .88 + game.moveAmt * .32
      : clip === 'Walk' ? .72 + game.moveAmt * .55
        : clip === 'GunAimMove' ? .85 + game.moveAmt * .3 : 1;
    player.root.position.y = game.pos.y - game.p.root.position.y;
    player.update(dt, { clip, progress, speed: moveSpeed, pitch: game.handgunPose?.t > 0 ? game.handgunPose.pitch : game.pitch, moving });

    const held = (!armed || combo?.swinging) && game.state === 'play' ? nextMelee : null;
    if (held !== meleeId) {
      if (melee.meshes[meleeId]) melee.meshes[meleeId].visible = false;
      if (melee.meshes[held]) melee.meshes[held].visible = true;
      meleeId = held;
    }
    game.mHold.visible = false;
    for (const oldTrail of oldTrails) oldTrail.visible = false;
    trail.update(dt, melee.meshes[held], clip.startsWith('Melee_') ? combo : null);
    gunRig.visible = Boolean(armed && !combo?.swinging);
    // Keep the animated parts of the gun (magazine, bolt, barrels and muzzle) on the original object.
    gunRig.position.set(0, 0, game.kick * .055);
    gunRig.rotation.copy(game.p.holder.rotation);
  }

  function canSkin(enemy, distance, showing) {
    // 死亡ラグドール中（zrRagdoll / deadT）も新スキンを維持し、旧ブロックゾンビへ絶対に戻さない
    if (!enemy.alive) {
      return Boolean(showing) && !enemy.shattered && enemy.vis !== false && distance < 120;
    }
    return enemy.vis !== false && distance < 120
      && !enemy.climb && !enemy.fly && !enemy.shattered
      && !enemy.fuse && !enemy.slam && !enemy.chargeWind && !enemy.scream
      && enemy.kind !== 'boss' && enemy.kind !== 'fish';
  }

  function updateEnemies(dt) {
    if (!library) return;
    const compact = game.size?.[0] <= 1000 && game.size?.[1] <= 850;
    let closest, second;
    if (compact && game.zombies.length > 2) {
      let nearest = Infinity, nextNearest = Infinity;
      for (const enemy of game.zombies) {
        const distance = Math.hypot(enemy.x - game.pos.x, enemy.z - game.pos.z);
        if (!canSkin(enemy, distance, enemies.get(enemy)?.hidden)) continue;
        if (distance < nearest) {
          second = closest; nextNearest = nearest;
          closest = enemy; nearest = distance;
        } else if (distance < nextNearest) {
          second = enemy; nextNearest = distance;
        }
      }
    }
    for (const enemy of game.zombies) {
      const old = enemy.model;
      let record = enemies.get(enemy);
      const distance = Math.hypot(enemy.x - game.pos.x, enemy.z - game.pos.z);
      if (!canSkin(enemy, distance, record?.hidden)) {
        if (record) { record.actor.root.visible = false; restore(record); }
        continue;
      }
      const human = enemy.faction === 'human';
      const femaleBandit = Boolean(human && enemy.isFemaleBandit && banditGirls);
      if (!record) {
        const look = human ? enemy.look : { primaryColor: BADGE_COLORS[enemy.variant] };
        const seedNum = typeof enemy.id === 'string' ? Number(enemy.id.replace(/\D/g, '')) || 1 : (enemies.size + 1);
        const actor = femaleBandit
          ? banditGirls.create()
          : library.create({ role: human ? 'human' : 'zombie', look, seed: seedNum });
        if (!actor) continue;
        old.inner.add(actor.root);
        record = { actor, hidden: null, femaleBandit };
        enemies.set(enemy, record);
      }
      if (!record.hidden) record.hidden = hide([...old.meshes, ...(old.zrCosmetics || []), old.eyes]);
      enemy.lodOn = false;
      const actor = record.actor;
      actor.root.visible = true;
      const useFarSkin = Boolean(second && enemy !== closest && enemy !== second);
      actor.setDistance(useFarSkin ? Infinity : distance);
      actor.setHitFlash(enemy.flashOn);
      if (!enemy.alive) continue;
      // 被弾のけぞり・ダウン中の痛がりを優先する
      const react = reactionClip(enemy, dt);
      if (enemy.painState) {
        // ダウン中はその場に留めて攻撃させない（追い打ちのテンポを作る）
        enemy.state = 'idle';
        if (Number.isFinite(enemy.painState.x)) { enemy.x = enemy.painState.x; enemy.z = enemy.painState.z; }
      }
      const clip = react ? react.clip : record.femaleBandit
        ? (enemy.state === 'attack' ? 'Attack' : enemy.state === 'walk' ? (enemy.kind === 'runner' ? 'Run' : 'Walk') : 'Idle')
        : enemy.kind === 'crawler' ? 'Prone'
          : enemy.state === 'attack' ? (human ? 'HumanAttack' : 'ZombieAttack')
            : human ? (enemy.state === 'walk' ? (enemy.kind === 'runner' ? 'Run' : 'Walk') : 'Idle') : 'ZombieWalk';
      actor.update(dt, { clip, moving: enemy.state === 'walk' && !react, progress: react?.progress });
    }
  }

  return {
    ready,
    get player() { return player; },
    createResident(look) { return library?.create({ role: 'resident', look }); },
    updatePlayer,
    updateEnemies,
    setPlayerArmor(equipped) {
      armor = equipped;
      if (player) player.setArmor(equipped);
      else fallback.applyPlayerRig(game.p, equipped);
    },
    dispose() {
      alive = false;
      game.releaseZombie = releaseZombie;
      if (game.crowd && origCrowdUpdate) {
        game.crowd.update = origCrowdUpdate;
        if (game.crowd.group) game.crowd.group.visible = true;
        if (game.crowd.inst) game.crowd.inst.visible = true;
      }
      for (const enemy of enemies.keys()) dropEnemy(enemy);
      banditGirls?.dispose();
      if (!library) return;
      for (const { group } of Object.values(game.weapons)) game.p.holder.add(group);
      melee.dispose();
      trail.dispose();
      player.dispose();
      library.dispose();
    },
  };
}
