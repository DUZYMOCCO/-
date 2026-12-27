// 非公開・独立試作「塩原・停まって空を見上げる」の DOM / WebGL 非依存コア。
// このファイルは描画もイベント購読もしない。走行の純粋な状態遷移、停止判定、
// 見上げの進み、カメラ姿勢、画面幅ごとの小ボタン配置、要求時だけ動くフレーム
// ポンプだけを持つ。Three.js も world.js も読み込まないので Node でそのまま検証できる。
//
// 車は既存の浅い水鏡の内側（すべて既存 shallow の領域）だけを走る。新しい地形・
// 道・目的地・ナビは持たない。見上げは停止中だけ受け付け、走行入力・戻る入力で
// 即座に解除する。解除してもアクセルは踏まれないので自動発車は起きない。

export const SALT_LOOKOUT = Object.freeze({
  id: 'salt-lookout',
  entry: 'docs/salt-lookout.html',
  start: Object.freeze({x: 515, z: -250, heading: Math.PI / 2}), // 既存の浅水帯の内側、東向き
  area: Object.freeze({x0: 460, x1: 680, z0: -320, z1: -190}),
  drive: Object.freeze({maxSpeed: 9, maxReverse: 3.2, accel: 6.5, brake: 12, coast: 3.2, turnRate: 1.2, turnSpeed: 2.2}),
  stopSpeed: 0.04,
  look: Object.freeze({
    drivePitch: -0.174, enterPitch: 0.44, upRate: 7.5, downRate: 15, settle: 0.0015,
    fov: 52, narrowFov: 62, narrowAspect: 0.83,
  }),
  camera: Object.freeze({distance: 10.5, speedStretch: 0.7, stretchSpeed: 15, height: 4.8, far: 1600}),
  render: Object.freeze({pixelRatioCap: 1.45, maxPixels: 1710000}),
  viewports: Object.freeze([
    Object.freeze({label: '横568', width: 568, height: 320}),
    Object.freeze({label: '横844', width: 844, height: 390}),
  ]),
  button: Object.freeze({
    size: 52, compactSize: 48, compactWidth: 640, maxSize: 56,
    margin: 14, compactMargin: 12, dot: 18, dotGap: 6, skyCount: 5,
  }),
  maxStep: 0.05,
});

const num = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = v => clamp(v, 0, 1);

function groundValue(groundY, x, z, fallback) {
  if (typeof groundY === 'function') {
    const y = Number(groundY(x, z));
    if (Number.isFinite(y)) return y;
  }
  return Number.isFinite(fallback) ? fallback : 0;
}

export function createDriveState(options = {}) {
  const {x, z, heading, groundY = null} = options;
  const px = num(x), pz = num(z), ph = num(heading);
  return {x: px, z: pz, y: groundValue(groundY, px, pz, num(options.y)), heading: ph, speed: 0, steer: 0, odometer: 0};
}

// 車は止まっているか。見上げの小ボタンはこの条件のときだけ出す。
export function canLook(drive) {
  return !!drive && Math.abs(num(drive.speed)) <= SALT_LOOKOUT.stopSpeed;
}

export function driveInputActive(input) {
  if (!input) return false;
  return Math.abs(num(input.throttle)) > 1e-3 || Math.abs(num(input.steer)) > 1e-3;
}

// 走行の1ステップ。入力がなければ惰性で減速して 0 で止まる（自動発車はしない）。
// 面積の外へは出ない。境界に当たったステップはその場で停止する。目的地は持たない。
// area は省略時に既存の SALT_LOOKOUT.area。広域 opt-in だけが 4500m 四方を渡す。
export function stepDrive(state, input = {}, dt = 0, groundY = null, area = SALT_LOOKOUT.area) {
  const D = SALT_LOOKOUT.drive, A = area ?? SALT_LOOKOUT.area;
  const step = Math.max(0, num(dt));
  const throttle = clamp(num(input?.throttle), -1, 1);
  const steer = clamp(num(input?.steer), -1, 1);
  let {x, z, heading, speed, odometer} = state;
  let nextSpeed = num(speed);
  if (step > 0) {
    if (throttle > 0) {
      nextSpeed = nextSpeed < -0.02
        ? Math.min(0, nextSpeed + D.brake * throttle * step)
        : Math.min(D.maxSpeed, nextSpeed + D.accel * throttle * step);
    } else if (throttle < 0) {
      nextSpeed = nextSpeed > 0.02
        ? Math.max(0, nextSpeed + D.brake * throttle * step)
        : Math.max(-D.maxReverse, nextSpeed + D.accel * throttle * step);
    } else {
      const drop = D.coast * step;
      nextSpeed = Math.abs(nextSpeed) <= drop ? 0 : nextSpeed - Math.sign(nextSpeed) * drop;
    }
    if (throttle === 0 && Math.abs(nextSpeed) < 0.0015) nextSpeed = 0;
    if (steer !== 0 && Math.abs(nextSpeed) > 0.02) {
      const grip = Math.min(1, Math.abs(nextSpeed) / D.turnSpeed);
      heading += steer * D.turnRate * grip * Math.sign(nextSpeed) * step;
    }
    heading = Math.atan2(Math.sin(heading), Math.cos(heading));
    if (nextSpeed !== 0) {
      const fx = Math.sin(heading), fz = -Math.cos(heading);
      const nx = x + fx * nextSpeed * step, nz = z + fz * nextSpeed * step;
      const cx = clamp(nx, A.x0, A.x1), cz = clamp(nz, A.z0, A.z1);
      if (cx !== nx || cz !== nz) {
        x = cx; z = cz; nextSpeed = 0;
      } else {
        x = cx; z = cz;
        odometer += nextSpeed * step;
      }
    }
  }
  const y = groundValue(groundY, x, z, num(state.y));
  return {...state, x, z, y, heading, speed: nextSpeed, steer, odometer};
}

export function createLookState() {
  return {on: false, progress: 0, target: 0};
}

// 停止中だけ見上げを切り替える。走行中は何も変えない。
// 動きを減らす設定では進みを即座に目標へ合わせる（遷移アニメーションなし）。
export function toggleLook(look, drive, {reduced = false} = {}) {
  if (!canLook(drive)) return cancelLook(look, {reduced});
  const on = !look.on, target = on ? 1 : 0;
  return {on, target, progress: reduced ? target : clamp01(num(look.progress))};
}

// 戻る入力。見上げを止め、動きを減らす設定なら即座に基準姿勢へ戻す。
export function cancelLook(look, {reduced = false} = {}) {
  return {on: false, target: 0, progress: reduced ? 0 : clamp01(num(look.progress))};
}

// 見上げの進み。指数の減衰で滑らかに目標へ寄せ、十分近づいたら目標に合わせて止める。
export function stepLook(look, drive, dt = 0, {reduced = false, cancel = false} = {}) {
  const L = SALT_LOOKOUT.look;
  const step = Math.max(0, num(dt));
  let on = !!look.on, progress = clamp01(num(look.progress));
  if (cancel || !canLook(drive)) on = false;
  const target = on ? 1 : 0;
  if (reduced) progress = target;
  else if (step > 0 && progress !== target) {
    const rate = on ? L.upRate : L.downRate;
    progress += (target - progress) * (1 - Math.exp(-rate * step));
    progress = clamp01(progress);
    if (Math.abs(target - progress) <= L.settle) progress = target;
  }
  return {on, target, progress};
}

const same = (a, b) => a === b || Math.abs(a - b) < 1e-12;

// 1フレーム分の状態遷移。run=false の間（変化なし）は次を要求しない根拠を busy で返す。
export function stepLookout(status, input = {}, dt = 0, {reduced = false, groundY = null, area = SALT_LOOKOUT.area} = {}) {
  const beforeDrive = status.drive, beforeLook = status.look;
  const drive = stepDrive(beforeDrive, input, dt, groundY, area);
  const look = stepLook(beforeLook, drive, dt, {reduced, cancel: driveInputActive(input)});
  const driveChanged = !same(drive.x, beforeDrive.x) || !same(drive.z, beforeDrive.z)
    || !same(drive.y, beforeDrive.y) || !same(drive.heading, beforeDrive.heading)
    || !same(drive.speed, beforeDrive.speed) || !same(drive.steer, beforeDrive.steer);
  const lookChanged = look.on !== beforeLook.on || !same(look.progress, beforeLook.progress)
    || look.target !== beforeLook.target;
  const busy = drive.speed !== 0 || look.progress !== look.target
    || (Math.max(0, num(dt)) === 0 && driveInputActive(input));
  return {drive, look, driveChanged, lookChanged, busy};
}

const hasCode = (codes, code) => {
  if (!codes) return false;
  if (typeof codes.has === 'function') return codes.has(code);
  if (typeof codes.includes === 'function') return codes.includes(code);
  if (typeof codes[Symbol.iterator] === 'function') {
    for (const value of codes) if (value === code) return true;
  }
  return false;
};

// 運転は WASD / 矢印。見上げ（Space / L）と Escape は運転キーに含めない。
export const SALT_LOOKOUT_DRIVE_KEYS = Object.freeze([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);
export function lookoutInputFromKeys(codes) {
  const throttle = (hasCode(codes, 'KeyW') || hasCode(codes, 'ArrowUp') ? 1 : 0)
    - (hasCode(codes, 'KeyS') || hasCode(codes, 'ArrowDown') ? 1 : 0);
  const steer = (hasCode(codes, 'KeyD') || hasCode(codes, 'ArrowRight') ? 1 : 0)
    - (hasCode(codes, 'KeyA') || hasCode(codes, 'ArrowLeft') ? 1 : 0);
  return {throttle: clamp(throttle, -1, 1), steer: clamp(steer, -1, 1)};
}

// タッチ／ポインタの棒入力。上へ引く = 前進、下へ引く = ブレーキ・後退、左右 = 舵。
export function lookoutInputFromStick(dx, dy, radius = 48) {
  const r = Math.max(12, num(radius, 48)), dead = 6;
  const x = num(dx), y = num(dy);
  const steer = Math.abs(x) > dead ? clamp((x - Math.sign(x) * dead) / (r - dead), -1, 1) : 0;
  const throttle = Math.abs(y) > dead ? clamp((-y - Math.sign(y) * dead) / (r - dead), -1, 1) : 0;
  return {throttle, steer};
}

// 横568/844 を含む画面幅ごとの小ボタン・空の切替・画角。ボタンは 44px 以上 56px 以下の絵だけ。
export function lookoutLayout(width, height) {
  const B = SALT_LOOKOUT.button, L = SALT_LOOKOUT.look;
  const w = Math.max(1, Math.floor(num(width, 1))), h = Math.max(1, Math.floor(num(height, 1)));
  const compact = w <= B.compactWidth;
  const margin = compact ? B.compactMargin : B.margin;
  let size = Math.min(B.maxSize, compact ? B.compactSize : B.size);
  // 極端に低い画面でも収まるようにだけ縮める（通常の 320/390 の高さでは変わらない）。
  const room = Math.max(24, Math.min(w, h) - margin * 2);
  size = Math.min(size, room);
  const aspect = w / h;
  const narrow = aspect < L.narrowAspect;
  const dot = B.dot, gap = B.dotGap, navWidth = B.skyCount * dot + (B.skyCount - 1) * gap;
  const button = {left: w - margin - size, top: h - margin - size, right: margin, bottom: margin, size};
  const skyNav = {left: margin, top: h - margin - dot, width: navWidth, height: dot};
  return {
    width: w, height: h, aspect, narrow, fov: narrow ? L.narrowFov : L.fov, compact, margin, button, skyNav,
  };
}

// カメラは車の後方。見上げの進み p に応じて俯角から仰角へ同じ位置のまま向きだけを変える。
// 車の接地高さ（drive.y）は水鏡と同じ高さ基準から来るので、車体と鏡面は同じ面に載る。
export function lookoutCameraPose(drive, progress, aspect = 16 / 9) {
  const L = SALT_LOOKOUT.look, C = SALT_LOOKOUT.camera;
  const p = clamp01(num(progress));
  const speedK = clamp01(Math.abs(num(drive.speed)) / C.stretchSpeed);
  const distance = C.distance + C.speedStretch * speedK;
  const fx = Math.sin(drive.heading), fz = -Math.cos(drive.heading);
  const position = [drive.x - fx * distance, drive.y + C.height, drive.z - fz * distance];
  const pitch = L.drivePitch + (L.enterPitch - L.drivePitch) * p;
  const c = Math.cos(pitch);
  const direction = [fx * c, Math.sin(pitch), fz * c];
  const target = [position[0] + direction[0], position[1] + direction[1], position[2] + direction[2]];
  return {
    position, target, direction, pitch, distance, yaw: drive.heading,
    fov: num(aspect) < L.narrowAspect ? L.narrowFov : L.fov, lookingUp: p > 0,
  };
}

// 要求されたときだけ動くフレームポンプ。Idle の間は何も予約しない。
export function createFramePump({requestFrame, onFrame, cancelFrame = () => {}} = {}) {
  if (typeof requestFrame !== 'function' || typeof onFrame !== 'function') {
    throw new TypeError('requestFrame と onFrame が必要です');
  }
  let pending = false, disposed = false, frames = 0;
  function run(arg) {
    pending = false;
    if (disposed) return;
    frames++;
    if (onFrame(arg) && !disposed) request();
  }
  function request() {
    if (pending || disposed) return false;
    pending = true;
    requestFrame(run);
    return true;
  }
  function dispose() {
    disposed = true;
    if (pending) { cancelFrame(run); pending = false; }
  }
  return {request, dispose, get pending() { return pending; }, get frames() { return frames; }, get disposed() { return disposed; }};
}
