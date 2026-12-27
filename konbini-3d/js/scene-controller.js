/**
 * 僕、アルバイトォォ！3D — Three.js レンダリング・キャラクター・エフェクト・マーカー投影コントローラ
 */
import * as THREE from '../vendor/three.module.min.js';
import { buildKonbiniScene } from './store-builder.js?v=3';

function makeFaceTexture(isNuisance, nuisanceType = null) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = isNuisance ? '#f2ceb0' : '#f4d3b8';
  ctx.fillRect(0, 0, 128, 128);

  if (isNuisance) {
    // 迷惑客はグラサン・怒り眉・ニヤリ口などコミカルに悪役っぽく
    if (nuisanceType === 'fridge' || nuisanceType === 'shoplifter') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(20, 42, 36, 20);
      ctx.fillRect(72, 42, 36, 20);
      ctx.fillRect(56, 48, 16, 6);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(42, 54, 7, 0, Math.PI * 2);
      ctx.arc(86, 54, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(24, 34); ctx.lineTo(54, 46);
      ctx.moveTo(104, 34); ctx.lineTo(74, 46);
      ctx.stroke();
    }
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 78, 24, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(46, 84, 36, 10);
  } else {
    // 普通のお客さんは穏やかな顔
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(42, 54, 5.5, 0, Math.PI * 2);
    ctx.arc(86, 54, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9a5b4a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(64, 82, 12, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCustomerMesh(cust) {
  const root = new THREE.Group();
  const isNuisance = cust.kind === 'nuisance';
  const skinMat = new THREE.MeshStandardMaterial({ color: '#f4d3b8', roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: cust.shirt || '#3b82f6', roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: cust.pants || '#334155', roughness: 0.82 });
  const hairMat = new THREE.MeshStandardMaterial({
    color: isNuisance && cust.nuisanceType === 'graffiti' ? '#eab308' : '#1e293b',
    roughness: 0.85,
  });

  // 接地影
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.38, 16),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.34, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.position.y = 0.015;
  root.add(shadow);

  const body = new THREE.Group();
  root.add(body);

  // 脚
  const legGeo = new THREE.BoxGeometry(0.18, 0.68, 0.2);
  const legL = new THREE.Mesh(legGeo, pantsMat);
  legL.position.set(-0.12, 0.34, 0);
  const legR = new THREE.Mesh(legGeo, pantsMat);
  legR.position.set(0.12, 0.34, 0);
  body.add(legL, legR);

  // 胴体
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.64, 0.28), shirtMat);
  torso.position.y = 1.0;
  body.add(torso);

  // 腕
  const armGeo = new THREE.BoxGeometry(0.14, 0.54, 0.14);
  const armL = new THREE.Mesh(armGeo, shirtMat);
  armL.position.set(-0.34, 1.02, 0);
  const armR = new THREE.Mesh(armGeo, shirtMat);
  armR.position.set(0.34, 1.02, 0);
  body.add(armL, armR);

  // 頭（前面に表情テクスチャ）
  const faceTex = makeFaceTexture(isNuisance, cust.nuisanceType);
  const headMats = [
    skinMat,
    skinMat,
    hairMat,
    skinMat,
    new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.68 }), // +Z 正面
    hairMat,
  ];
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.34), headMats);
  head.position.y = 1.52;
  body.add(head);

  // 髪・リーゼント・キャップ
  if (isNuisance && cust.nuisanceType === 'graffiti') {
    const pomp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.42), hairMat);
    pomp.position.set(0, 1.72, 0.08);
    body.add(pomp);
  } else {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.12, 0.37), hairMat);
    cap.position.set(0, 1.68, 0);
    body.add(cap);
  }

  // 小道具（買い物かご / タバコ / スプレー缶 / 盗んだ弁当）
  if (cust.kind === 'normal') {
    const basket = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.2, 0.24),
      new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.5 })
    );
    basket.position.set(0.32, 0.72, 0.24);
    body.add(basket);
  } else if (cust.nuisanceType === 'smoker') {
    const cig = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6),
      new THREE.MeshBasicMaterial({ color: '#f8fafc' })
    );
    cig.rotation.x = Math.PI * 0.5;
    cig.position.set(0.06, 1.43, 0.24);
    body.add(cig);
  } else if (cust.nuisanceType === 'graffiti') {
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.2, 8),
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.3, metalness: 0.5 })
    );
    can.position.set(0.38, 0.96, 0.22);
    body.add(can);
  } else if (cust.nuisanceType === 'shoplifter') {
    const stolen = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.12, 0.24),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.5 })
    );
    stolen.position.set(-0.28, 0.94, 0.24);
    body.add(stolen);
  }

  // 迷惑客の頭上レッド警告リング
  let alertRing = null;
  if (isNuisance) {
    alertRing = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.52, 20),
      new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
    );
    alertRing.rotation.x = -Math.PI * 0.5;
    alertRing.position.y = 0.04;
    root.add(alertRing);
  }

  return { root, body, legL, legR, armL, armR, alertRing, shadow, faceTex };
}

export class Konbini3DView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;

    this.camera = new THREE.PerspectiveCamera(66, 16 / 9, 0.1, 180);
    this.camera.rotation.order = 'YXZ';

    const built = buildKonbiniScene(THREE);
    this.scene = built.scene;
    this.store = built;
    this.scene.add(this.camera);

    // 一人称の持ち物（batGroup で一体成型・右下ローレディで視界とPOSを完全に開放）
    this.weaponPivot = new THREE.Group();
    this.weaponPivot.position.set(0.50, -0.46, -0.60);
    this.weaponPivot.rotation.set(0.10, -0.22, -0.18);
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.060, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.72 })
    );
    cuff.rotation.x = Math.PI * 0.5;
    cuff.position.set(0.02, -0.02, 0.11);
    const glove = new THREE.Mesh(
      new THREE.BoxGeometry(0.088, 0.082, 0.095),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.8 })
    );
    glove.position.set(0.0, 0.0, 0.01);
    const batGroup = new THREE.Group();
    batGroup.position.set(0.0, 0.0, 0.0);
    batGroup.rotation.set(0.28, 0, 0.16);
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.024, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9 })
    );
    grip.position.set(0, 0.03, 0);
    const bat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.021, 0.34, 12),
      new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.34, metalness: 0.52 })
    );
    bat.position.set(0, 0.27, 0);
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.030, 0.029, 0.055, 12),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.22, metalness: 0.88 })
    );
    tip.position.set(0, 0.455, 0);
    batGroup.add(grip, bat, tip);
    this.weaponPivot.add(cuff, glove, batGroup);
    this.camera.add(this.weaponPivot);

    this.customerMeshes = new Map();
    this.messMeshes = new Map();
    this.particles = [];
    this.smokePuffs = [];
    this.width = 640;
    this.height = 360;
    this.projVec = new THREE.Vector3();

    // ヒットパーティクル用共有リソース
    this.sparkGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: '#fde047' });
    this.smokeGeo = new THREE.SphereGeometry(0.12, 7, 7);
    this.smokeMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.52 });
  }

  resize(width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  spawnHitBurst(x, y, z, isGood = true) {
    const col = isGood ? '#fde047' : '#f87171';
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(
        this.sparkGeo,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? col : '#ffffff' })
      );
      m.position.set(x, y, z);
      const ang = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
      const spd = 2.8 + Math.random() * 4.5;
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(ang) * spd,
        vy: 1.5 + Math.random() * 4.0,
        vz: Math.sin(ang) * spd,
        life: 0.45 + Math.random() * 0.2,
      });
    }
  }

  render(game, dt = 0.016, moving = false) {
    if (this.store.update) this.store.update(dt, game.phaseTime);

    // タイトル画面では夕暮れの外観と店内をゆったり見渡す
    if (game.phase === 'title') {
      const t = game.phaseTime;
      this.camera.position.set(Math.sin(t * 0.20) * 2.4, 1.82, 0.8 + Math.cos(t * 0.15) * 1.4);
      this.camera.lookAt(0, 1.25, 8.2);
      this.weaponPivot.visible = false;
      this.store.setDoorOpen(0.5 + 0.5 * Math.sin(t * 0.65));
      this.store.setSensorActive(true);
      this.store.setFridgeOpen(0);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.weaponPivot.visible = true;

    // 店舗ドア・冷蔵庫更新
    this.store.setDoorOpen(game.doorOpen);
    this.store.setSensorActive(game.sensorActive);
    this.store.setFridgeOpen(game.fridgeOpen);

    // 落書きデカール表示
    const hasGraffiti = game.messes.some((m) => m.kind === 'graffiti')
      || game.customers.some((c) => c.nuisanceType === 'graffiti' && c.state === 'acting');
    this.store.graffitiMesh.visible = hasGraffiti;

    // 散らかったゴミ（棚荒らし）
    const activeMessIds = new Set();
    for (const ms of game.messes) {
      if (ms.kind === 'graffiti') continue;
      activeMessIds.add(ms.id);
      if (!this.messMeshes.has(ms.id)) {
        const g = new THREE.Group();
        const palette = ['#ef4444', '#facc15', '#3b82f6', '#22c55e'];
        for (let k = 0; k < 5; k++) {
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(0.2, 0.1, 0.24),
            new THREE.MeshStandardMaterial({ color: palette[k % palette.length], roughness: 0.6 })
          );
          box.position.set((k - 2) * 0.18 + Math.sin(k * 2) * 0.08, 0.06, Math.cos(k * 3) * 0.22);
          box.rotation.y = k * 0.9;
          g.add(box);
        }
        g.position.set(ms.x, 0, ms.z);
        this.scene.add(g);
        this.messMeshes.set(ms.id, g);
      }
    }
    for (const [id, mesh] of this.messMeshes.entries()) {
      if (!activeMessIds.has(id)) {
        this.scene.remove(mesh);
        this.messMeshes.delete(id);
      }
    }

    // 顧客メッシュ同期
    const activeIds = new Set();
    for (const c of game.customers) {
      activeIds.add(c.uid);
      let entry = this.customerMeshes.get(c.uid);
      if (!entry) {
        entry = createCustomerMesh(c);
        this.scene.add(entry.root);
        this.customerMeshes.set(c.uid, entry);
      }

      entry.root.position.set(c.x, c.y, c.z);
      entry.root.rotation.set(0, c.yaw, 0);

      if (c.state === 'launched') {
        entry.body.rotation.set(c.rotX, 0, c.rotZ);
        entry.shadow.visible = false;
        if (entry.alertRing) entry.alertRing.visible = false;
      } else {
        entry.body.rotation.set(0, 0, 0);
        entry.shadow.visible = true;
        const walking =
          c.state === 'entering' ||
          c.state === 'to_register' ||
          c.state === 'leaving' ||
          c.state === 'to_target' ||
          c.state === 'escaping';
        if (walking) {
          const swing = Math.sin(c.animTime * 9.5) * 0.52;
          entry.legL.rotation.x = swing;
          entry.legR.rotation.x = -swing;
          entry.armL.rotation.x = -swing * 0.7;
          entry.armR.rotation.x = swing * 0.7;
          entry.body.position.y = Math.abs(Math.sin(c.animTime * 9.5)) * 0.04;
        } else {
          entry.legL.rotation.x = 0;
          entry.legR.rotation.x = 0;
          entry.armL.rotation.x = c.state === 'acting' ? Math.sin(c.animTime * 11) * 0.6 : 0;
          entry.armR.rotation.x = c.state === 'acting' ? -Math.sin(c.animTime * 11) * 0.6 : 0;
          entry.body.position.y = 0;
        }

        if (entry.alertRing) {
          entry.alertRing.visible = true;
          const s = 0.92 + 0.16 * Math.sin(c.animTime * 10);
          entry.alertRing.scale.set(s, s, 1);
        }

        // 喫煙者の煙
        if (c.nuisanceType === 'smoker' && c.state === 'acting' && Math.random() < dt * 4.5) {
          const puff = new THREE.Mesh(this.smokeGeo, this.smokeMat.clone());
          puff.position.set(c.x + (Math.random() - 0.5) * 0.16, 1.55, c.z + (Math.random() - 0.5) * 0.16);
          this.scene.add(puff);
          this.smokePuffs.push({ mesh: puff, life: 1.1 });
        }
      }
    }

    for (const [uid, entry] of this.customerMeshes.entries()) {
      if (!activeIds.has(uid)) {
        this.scene.remove(entry.root);
        if (entry.faceTex) entry.faceTex.dispose();
        this.customerMeshes.delete(uid);
      }
    }

    // パーティクル更新
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 14 * dt;
      p.mesh.rotation.x += 12 * dt;
      p.mesh.rotation.y += 10 * dt;
      const s = Math.max(0.01, p.life * 2);
      p.mesh.scale.setScalar(s);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
      }
    }

    // 煙更新
    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const sf = this.smokePuffs[i];
      sf.life -= dt;
      sf.mesh.position.y += dt * 0.65;
      sf.mesh.scale.multiplyScalar(1 + dt * 0.8);
      sf.mesh.material.opacity = Math.max(0, sf.life * 0.45);
      if (sf.life <= 0) {
        this.scene.remove(sf.mesh);
        sf.mesh.material.dispose();
        this.smokePuffs.splice(i, 1);
      }
    }

    // カメラ位置＋シェイク＋歩行揺れ
    let shakeX = 0;
    let shakeY = 0;
    if (game.shakeTimer > 0) {
      const m = game.shakeTimer * 0.45;
      shakeX = (Math.random() - 0.5) * m;
      shakeY = (Math.random() - 0.5) * m;
    }
    const walkBob = moving ? Math.sin(game.phaseTime * 11) * 0.032 : 0;
    this.camera.position.set(game.player.x + shakeX, 1.56 + walkBob + shakeY, game.player.z);
    this.camera.rotation.y = game.player.yaw + Math.PI;
    this.camera.rotation.x = game.player.pitch;

    // 手元のバット振りモーション（ローレディ基準）
    if (game.player.swingTimer > 0) {
      const p = 1 - game.player.swingTimer / 0.28;
      const swing = Math.sin(p * Math.PI);
      this.weaponPivot.position.set(0.50 - swing * 0.56, -0.46 + swing * 0.24, -0.60 - swing * 0.12);
      this.weaponPivot.rotation.set(0.10 - swing * 1.05, -0.22 + swing * 1.35, -0.18 + swing * 0.85);
    } else {
      const idleBob = moving ? Math.sin(game.phaseTime * 11) * 0.015 : Math.sin(game.phaseTime * 2.4) * 0.005;
      this.weaponPivot.position.set(0.50, -0.46 + idleBob, -0.60);
      this.weaponPivot.rotation.set(0.10, -0.22, -0.18);
    }

    this.renderer.render(this.scene, this.camera);
  }

  getProjectedMarkers(game) {
    if (game.phase !== 'playing') return [];
    const out = [];
    for (const c of game.customers) {
      if (c.state === 'launched') continue;
      let label = null;
      let tone = 'good';
      if (c.kind === 'nuisance') {
        label = `${c.icon} ${c.label}`;
        tone = 'danger';
      } else if (c.kind === 'normal' && c.state === 'waiting') {
        label = '🟢 レジ待ち';
        tone = 'good';
      }
      if (!label) continue;

      this.projVec.set(c.x, 2.08, c.z);
      this.projVec.project(this.camera);
      const behind = this.projVec.z > 1;
      let nx = this.projVec.x;
      let ny = this.projVec.y;
      if (behind) {
        nx = -nx;
        ny = -Math.abs(ny);
      }
      const x = Math.max(46, Math.min(this.width - 46, (nx * 0.5 + 0.5) * this.width));
      const y = Math.max(54, Math.min(this.height - 86, (-ny * 0.5 + 0.5) * this.height));
      const offscreen = behind || Math.abs(this.projVec.x) > 0.95 || Math.abs(this.projVec.y) > 0.95;
      out.push({ uid: c.uid, label, tone, x, y, offscreen });
    }
    return out;
  }

  dispose() {
    if (this.store && this.store.dispose) this.store.dispose();
    this.scene.traverse((obj) => {
      if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.map && m.map.dispose) m.map.dispose();
          if (m.dispose) m.dispose();
        }
      }
    });
    this.renderer.dispose();
  }
}
