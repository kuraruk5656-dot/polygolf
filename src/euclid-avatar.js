// ユークリッド アバター描画エンジン（MERIDIAN GLOBE 5-EXPRESSION SPEC）
// ※ ユーザー作成済みの既存アバター描画ロジックをそのままモジュール化（改変禁止）

/* --------------------------------------------------------------------
 * 1. EXPRESSION SPECIFICATIONS (5 EMOTIONS)
 * -------------------------------------------------------------------- */
export const EXPRESSION_KEYS = ['NORMAL', 'JOY', 'SADNESS', 'ALERT', 'FEAR'];

export const EXPRESSIONS = {
  NORMAL: {
    key: 'NORMAL',
    nameJa: '通常',
    nameEn: 'NORMAL',
    context: '通常ガイド / 待機 / チュートリアル',
    summary: '丸みのある縦長カプセル目＋穏やかな首かしげ',
    primaryHex: '#38e8ff',
    secondaryHex: '#008cff',
    coreHex: '#e6fdff',
    primaryRgb: [56, 232, 255],
    secondaryRgb: [0, 140, 255],
    coreRgb: [230, 253, 255],
    spinSpeed: 0.36,
    basePitchDeg: 0,
    bobAmpRatio: 0.018,
    bobFreq: 2.0,
    dialogue: '空間座標変換プロトコル待機中です。次の移動カードを選択してください。'
  },
  JOY: {
    key: 'JOY',
    nameJa: '喜び',
    nameEn: 'JOY',
    context: 'ノードクリア / ランクアップ / 報酬解放',
    summary: '上向きアーチ目 (^ ^)＋目尻スパークル＋弾む動き',
    primaryHex: '#2ef2c8',
    secondaryHex: '#60ff9e',
    coreHex: '#fff5cc',
    primaryRgb: [46, 242, 200],
    secondaryRgb: [96, 255, 158],
    coreRgb: [255, 245, 204],
    sparkleRgb: [255, 233, 153],
    spinSpeed: 0.56,
    basePitchDeg: -5,
    bobAmpRatio: 0.032,
    bobFreq: 3.1,
    dialogue: 'ノード突破を確認しました！ 素晴らしい解析精度です、ランク評価が上昇しています。'
  },
  SADNESS: {
    key: 'SADNESS',
    nameJa: '悲しみ',
    nameEn: 'SADNESS',
    context: 'ゲームオーバー / 不利イベント / ペナルティ',
    summary: 'U字アーチ目 (∪ ∪)＋涙の溜まり＆球面を伝う涙粒＋伏し目',
    primaryHex: '#60a5fa',
    secondaryHex: '#4f46e5',
    coreHex: '#e0f2fe',
    primaryRgb: [96, 165, 250],
    secondaryRgb: [79, 70, 229],
    coreRgb: [224, 242, 254],
    spinSpeed: 0.16,
    basePitchDeg: 11,
    bobAmpRatio: 0.011,
    bobFreq: 1.25,
    dialogue: '接続安定度が限界値に達しました……強制ログアウトを実行します。'
  },
  ALERT: {
    key: 'ALERT',
    nameJa: '警戒',
    nameEn: 'ALERT',
    context: 'ハードノード(ICE)突入 / 残ターン≦3 / ボス戦',
    summary: '鋭い内傾上瞼 (\\ /)＋集中瞳＋きびきびした索敵首振り',
    primaryHex: '#ffb020',
    secondaryHex: '#ff5e1a',
    coreHex: '#fff2cc',
    primaryRgb: [255, 176, 32],
    secondaryRgb: [255, 94, 26],
    coreRgb: [255, 242, 204],
    spinSpeed: 0.48,
    basePitchDeg: 4,
    bobAmpRatio: 0.014,
    bobFreq: 2.6,
    dialogue: '高密度迎撃防壁（ICE）を検知しました。残り規定ターンに十分注意してください。'
  },
  FEAR: {
    key: 'FEAR',
    nameJa: '恐怖',
    nameEn: 'FEAR',
    context: '規定ターン超過ダメージ / HP危機 / 状態異常累積',
    summary: '見開いた震える目＋収縮瞳リング＋微振動＆グリッチ',
    primaryHex: '#ff2e63',
    secondaryHex: '#c832ff',
    coreHex: '#ffe0eb',
    primaryRgb: [255, 46, 99],
    secondaryRgb: [200, 50, 255],
    coreRgb: [255, 224, 235],
    spinSpeed: 0.64,
    basePitchDeg: -2,
    bobAmpRatio: 0.016,
    bobFreq: 3.6,
    dialogue: '警告！ 規定ターン超過による空間崩壊ダメージが発生しています……リンク維持が困難です！'
  }
};

/* --------------------------------------------------------------------
 * 2. MATH & COLOR UTILITIES
 * -------------------------------------------------------------------- */
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function mixRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
}

export function rgbStr(rgb, alpha = 1) {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha})`;
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Apply 3D body orientation (Yaw -> Pitch -> Roll) to a 3D point [x, y, z].
 * Coordinate system: +X right, +Y up, +Z toward viewer.
 */
export function applyPose3D(p, yaw, pitch, roll) {
  let [x, y, z] = p;
  // 1. Yaw (rotate around Y axis)
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  let x1 = x * cy + z * sy;
  let z1 = -x * sy + z * cy;
  // 2. Pitch (rotate around X axis: positive pitch looks downward)
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  let y2 = y * cp - z1 * sp;
  let z2 = y * sp + z1 * cp;
  // 3. Roll (rotate around Z axis: head tilt)
  const cr = Math.cos(roll), sr = Math.sin(roll);
  let x3 = x1 * cr - y2 * sr;
  let y3 = x1 * sr + y2 * cr;
  return [x3, y3, z2];
}

export function project3D(p, cx, cy, radius) {
  const camDist = 3.85;
  const factor = (camDist / (camDist - p[2])) * radius;
  return {
    x: cx + p[0] * factor,
    y: cy - p[1] * factor,
    z: p[2]
  };
}

/**
 * Map a local 2D eye coordinate (u, v) centered at spherical angles (eyeLon, eyeLat)
 * onto the front surface of a sphere of radius `surfR`.
 */
export function eyeLocalToSphere(u, v, eyeLon, eyeLat, surfR = 1.035) {
  const lon = eyeLon + u;
  const lat = eyeLat + v;
  const cl = Math.cos(lat);
  return [
    Math.sin(lon) * cl * surfR,
    Math.sin(lat) * surfR,
    Math.cos(lon) * cl * surfR
  ];
}

/* --------------------------------------------------------------------
 * 3. PORTABLE CLASS: EuclidMeridianAvatar
 *    Designed for direct integration into Polygon Golf HUD overlays.
 * -------------------------------------------------------------------- */
export class EuclidMeridianAvatar {
  constructor(canvas, logicalSize, initialExpression = 'NORMAL') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.logicalSize = logicalSize;
    this.expression = initialExpression;

    const spec = EXPRESSIONS[initialExpression] || EXPRESSIONS.NORMAL;
    this.currentPrimary = [...spec.primaryRgb];
    this.currentSecondary = [...spec.secondaryRgb];
    this.currentCore = [...spec.coreRgb];

    // Continuous spin & organic phase
    this.phase = Math.random() * Math.PI * 2;
    this.spinAngle = Math.random() * Math.PI * 2;

    // Speech neon flash (1 -> 0 over ~420ms)
    this.flash = 0;

    // Blinking state
    this.blinkTimer = 2.0 + Math.random() * 2.8;
    this.blinkProgress = -1;
    this.blinkScale = 1.0;

    // Occasional 3D Body Angle Shift state (Yaw, Pitch, Roll in radians)
    this.autoTiltEnabled = true;
    this.pose = { yaw: 0, pitch: spec.basePitchDeg * DEG2RAD, roll: 0 };
    this.poseStart = { ...this.pose };
    this.poseTarget = { ...this.pose };
    this.poseTransition = 1; // 1 = settled
    this.poseDuration = 0.7;
    this.tiltState = 'IDLE'; // 'IDLE' | 'HOLDING'
    this.tiltTimer = 2.4 + Math.random() * 2.5;

    // Precomputed latitude angles & meridian count
    this.latAnglesDeg = [-60, -30, 0, 30, 60];
    this.numMeridians = 8;
    this.ringSegs = 32;
    this.meridianSegs = 22;

    // Live tuning parameters for SADNESS (U-shape depth & tear intensity)
    this.sadUDepth = 1.0;
    this.sadTearIntensity = 1.0;

    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.logicalSize * dpr);
    this.canvas.height = Math.round(this.logicalSize * dpr);
  }

  setExpression(exprKey) {
    if (!EXPRESSIONS[exprKey]) return;
    this.expression = exprKey;
    // Smoothly re-center pitch baseline for the new emotion
    const spec = EXPRESSIONS[exprKey];
    this.poseStart = { ...this.pose };
    this.poseTarget = {
      yaw: this.poseTarget.yaw * 0.4,
      pitch: spec.basePitchDeg * DEG2RAD,
      roll: this.poseTarget.roll * 0.4
    };
    this.poseTransition = 0;
    this.poseDuration = 0.48;
  }

  triggerFlash() {
    this.flash = 1.0;
  }

  triggerBlink() {
    this.blinkProgress = 0;
  }

  /**
   * Trigger an immediate 3D body angle shift tailored to the current expression.
   */
  triggerTilt(forceNewAngle = true) {
    const spec = EXPRESSIONS[this.expression];
    const basePitch = spec.basePitchDeg * DEG2RAD;
    const randSign = () => (Math.random() < 0.5 ? -1 : 1);

    let targetYaw = 0;
    let targetPitch = basePitch;
    let targetRoll = 0;
    let duration = 0.72;

    if (forceNewAngle || this.tiltState === 'IDLE') {
      if (this.expression === 'NORMAL') {
        targetYaw = randSign() * (6 + Math.random() * 10) * DEG2RAD;
        targetPitch = basePitch + (Math.random() * 10 - 5) * DEG2RAD;
        targetRoll = randSign() * (9 + Math.random() * 6) * DEG2RAD;
        duration = 0.75;
      } else if (this.expression === 'JOY') {
        targetYaw = randSign() * (5 + Math.random() * 10) * DEG2RAD;
        targetPitch = basePitch - (3 + Math.random() * 6) * DEG2RAD;
        targetRoll = randSign() * (10 + Math.random() * 7) * DEG2RAD;
        duration = 0.55;
      } else if (this.expression === 'SADNESS') {
        // Slow, slightly downward melancholic head tilt
        targetYaw = randSign() * (4 + Math.random() * 7) * DEG2RAD;
        targetPitch = basePitch + (3 + Math.random() * 6) * DEG2RAD;
        targetRoll = randSign() * (6 + Math.random() * 6) * DEG2RAD;
        duration = 1.05;
      } else if (this.expression === 'ALERT') {
        // Crisp left/right scanning shift
        targetYaw = randSign() * (11 + Math.random() * 9) * DEG2RAD;
        targetPitch = basePitch + (Math.random() * 5 - 1.5) * DEG2RAD;
        targetRoll = randSign() * (3 + Math.random() * 4) * DEG2RAD;
        duration = 0.36;
      } else if (this.expression === 'FEAR') {
        // Nervous erratic small angle shifts
        targetYaw = randSign() * (6 + Math.random() * 11) * DEG2RAD;
        targetPitch = basePitch + (Math.random() * 12 - 6) * DEG2RAD;
        targetRoll = randSign() * (7 + Math.random() * 8) * DEG2RAD;
        duration = 0.28;
      }

      this.tiltState = 'HOLDING';
      this.tiltTimer = 1.5 + Math.random() * 1.0; // hold 1.5 - 2.5s
    } else {
      // Return smoothly to neutral expression baseline
      targetYaw = 0;
      targetPitch = basePitch;
      targetRoll = 0;
      duration = this.expression === 'SADNESS' ? 0.95 : 0.68;
      this.tiltState = 'IDLE';
      this.tiltTimer = 3.0 + Math.random() * 2.5; // wait 3.0 - 5.5s
    }

    this.poseStart = { ...this.pose };
    this.poseTarget = { yaw: targetYaw, pitch: targetPitch, roll: targetRoll };
    this.poseTransition = 0;
    this.poseDuration = duration;
  }

  getPoseDegrees() {
    return {
      yaw: this.pose.yaw * RAD2DEG,
      pitch: this.pose.pitch * RAD2DEG,
      roll: this.pose.roll * RAD2DEG,
      isTilted: this.tiltState === 'HOLDING' || this.poseTransition < 1
    };
  }

  update(dt, t) {
    const spec = EXPRESSIONS[this.expression];

    // Smooth color interpolation
    const cLerp = Math.min(1, dt * 9);
    for (let i = 0; i < 3; i++) {
      this.currentPrimary[i] = lerp(this.currentPrimary[i], spec.primaryRgb[i], cLerp);
      this.currentSecondary[i] = lerp(this.currentSecondary[i], spec.secondaryRgb[i], cLerp);
      this.currentCore[i] = lerp(this.currentCore[i], spec.coreRgb[i], cLerp);
    }

    // Flash decay (~400ms)
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt / 0.4);
    }

    // Continuous meridian rotation around vertical axis (+ speech flash boost)
    const flashBoost = this.flash * this.flash * 2.4;
    this.spinAngle += (spec.spinSpeed + flashBoost) * dt;

    // Natural blinking (slightly less frequent in FEAR)
    if (this.blinkProgress < 0) {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkProgress = 0;
        this.blinkTimer = (this.expression === 'FEAR' ? 4.2 : 3.2) + Math.random() * 2.3;
      }
      this.blinkScale = 1.0;
    } else {
      this.blinkProgress += dt / 0.16;
      if (this.blinkProgress >= 1) {
        this.blinkProgress = -1;
        this.blinkScale = 1.0;
      } else {
        this.blinkScale = Math.max(0.06, 1 - Math.sin(this.blinkProgress * Math.PI) * 0.96);
      }
    }

    // Occasional 3D Body Angle Shift progression
    if (this.poseTransition < 1) {
      this.poseTransition = Math.min(1, this.poseTransition + dt / this.poseDuration);
      const e = easeInOutCubic(this.poseTransition);
      this.pose.yaw = lerp(this.poseStart.yaw, this.poseTarget.yaw, e);
      this.pose.pitch = lerp(this.poseStart.pitch, this.poseTarget.pitch, e);
      this.pose.roll = lerp(this.poseStart.roll, this.poseTarget.roll, e);
    } else if (this.autoTiltEnabled) {
      this.tiltTimer -= dt;
      if (this.tiltTimer <= 0) {
        // From HOLDING, either return to neutral (65%) or shift to another slight angle (35%)
        const forceNew = this.tiltState === 'IDLE' || Math.random() < 0.35;
        this.triggerTilt(forceNew);
      }
    }
  }

  render(t, liteMode) {
    const ctx = this.ctx;
    const size = this.logicalSize;
    const spec = EXPRESSIONS[this.expression];
    const isSmall = size <= 72;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    // FEAR occasional flicker & continuous micro-tremor
    let tremorX = 0, tremorY = 0;
    let fearFlicker = 1.0;
    let glitchRow = -999;
    let glitchShift = 0;
    if (this.expression === 'FEAR') {
      tremorX = Math.sin(t * 58 + this.phase) * (isSmall ? 0.65 : 1.35);
      tremorY = Math.cos(t * 67 + this.phase) * (isSmall ? 0.55 : 1.15);
      if (Math.sin(t * 23) * Math.sin(t * 9.7) > 0.78) {
        fearFlicker = 0.72;
        glitchRow = Math.floor(((t * 17) % 1) * this.latAnglesDeg.length);
        glitchShift = (Math.sin(t * 91) > 0 ? 1 : -1) * (isSmall ? 2.2 : 5.5);
      }
    }

    // Vertical bobbing & breathing pulse (+ JOY elastic bounce, SADNESS lowered stance)
    let bobY = Math.sin(t * spec.bobFreq + this.phase) * size * spec.bobAmpRatio;
    if (this.expression === 'JOY') {
      bobY = -Math.abs(Math.sin(t * spec.bobFreq + this.phase)) * size * spec.bobAmpRatio * 1.15;
    } else if (this.expression === 'SADNESS') {
      bobY += size * 0.025;
    }
    const flashBounce = -Math.sin(this.flash * Math.PI) * size * 0.028;
    const breath = 1 + Math.sin(t * 1.7 + this.phase) * 0.02 + this.flash * 0.07;

    const cx = size * 0.5 + tremorX;
    const cy = size * 0.5 + bobY + flashBounce + tremorY;
    const radius = size * 0.325 * breath;

    // Combined active 3D orientation (Body pose + tiny organic idle sway)
    const yaw = this.pose.yaw + Math.sin(t * 0.85 + this.phase) * 0.035;
    const pitch = this.pose.pitch + Math.cos(t * 0.7 + this.phase) * 0.025;
    const roll = this.pose.roll + Math.sin(t * 0.6 + this.phase) * 0.02;

    const primary = this.currentPrimary;
    const secondary = this.currentSecondary;
    const core = this.currentCore;
    const flash = this.flash;
    const lwBase = isSmall ? 0.82 : (size > 200 ? 1.25 : 1.05);

    // 1. Translucent Radial Inner Core Glow
    const coreAlpha = (this.expression === 'SADNESS' ? 0.11 : 0.19) * fearFlicker + flash * 0.28;
    const auraR = radius * (1.36 + flash * 0.24);
    const aura = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, auraR);
    aura.addColorStop(0, rgbStr(mixRgb(primary, core, 0.35), coreAlpha));
    aura.addColorStop(0.58, rgbStr(secondary, coreAlpha * 0.45));
    aura.addColorStop(1, rgbStr(secondary, 0));
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, auraR, 0, Math.PI * 2);
    ctx.fill();

    // 2. Subtle Outer Silhouette Rim Glow (ensures crisp legibility at 56x56px HUD scale)
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.01, 0, Math.PI * 2);
    if (!liteMode) {
      ctx.shadowColor = rgbStr(primary, 0.75 * fearFlicker);
      ctx.shadowBlur = (isSmall ? 5 : 10) + flash * 12;
    }
    ctx.strokeStyle = rgbStr(mixRgb(primary, core, flash * 0.5), (0.38 + flash * 0.45) * fearFlicker);
    ctx.lineWidth = isSmall ? 1.15 : 1.35;
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 3. Collect Latitude & Longitude Wireframe Segments with Depth Sorting
    const backSegs = [];
    const frontSegs = [];

    const pushSegment = (p1, p2, isAccent = false, xShift = 0) => {
      const avgZ = (p1.z + p2.z) * 0.5;
      const seg = [p1.x + xShift, p1.y, p2.x + xShift, p2.y, avgZ, isAccent];
      if (avgZ < 0) backSegs.push(seg);
      else frontSegs.push(seg);
    };

    // Latitude Rings (Parallels)
    this.latAnglesDeg.forEach((deg, idx) => {
      const lat = deg * DEG2RAD;
      const y = Math.sin(lat);
      const r = Math.cos(lat);
      const isEquator = deg === 0;
      const xShift = idx === glitchRow ? glitchShift : 0;

      let prev = null;
      for (let i = 0; i <= this.ringSegs; i++) {
        const lon = (i / this.ringSegs) * Math.PI * 2 + this.spinAngle;
        const localPt = [Math.cos(lon) * r, y, Math.sin(lon) * r];
        const posed = applyPose3D(localPt, yaw, pitch, roll);
        const proj = project3D(posed, cx, cy, radius);
        if (prev) pushSegment(prev, proj, isEquator, xShift);
        prev = proj;
      }
    });

    // Longitude Arcs (Meridians)
    for (let m = 0; m < this.numMeridians; m++) {
      const lon = (m / this.numMeridians) * Math.PI * 2 + this.spinAngle;
      let prev = null;
      for (let i = 0; i <= this.meridianSegs; i++) {
        const lat = -Math.PI / 2 + (i / this.meridianSegs) * Math.PI;
        const y = Math.sin(lat);
        const r = Math.cos(lat);
        const localPt = [Math.cos(lon) * r, y, Math.sin(lon) * r];
        const posed = applyPose3D(localPt, yaw, pitch, roll);
        const proj = project3D(posed, cx, cy, radius);
        if (prev) pushSegment(prev, proj, false, 0);
        prev = proj;
      }
    }

    // Render Back Segments then Front Segments
    const drawSegments = (list, isFront) => {
      for (let i = 0; i < list.length; i++) {
        const [x1, y1, x2, y2, avgZ, isEquator] = list[i];
        const depth = Math.max(0, Math.min(1, (avgZ + 1.05) / 2.1));
        const baseCol = isEquator ? primary : mixRgb(secondary, primary, depth);
        const col = flash > 0.05 && isFront ? mixRgb(baseCol, [255, 255, 255], flash * 0.55) : baseCol;
        const alpha = Math.min(
          1,
          (lerp(0.11, isEquator ? 0.92 : 0.78, Math.pow(depth, 1.3)) + flash * (isFront ? 0.42 : 0.14)) * fearFlicker
        );
        const lw = lwBase * (isEquator ? 1.15 : 0.92) * lerp(0.55, 1.15, depth) * (1 + flash * 0.3);

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = rgbStr(col, alpha);
        ctx.lineWidth = lw;
        if (!liteMode && isFront && (flash > 0.08 || isEquator)) {
          ctx.shadowColor = rgbStr(primary, 0.8);
          ctx.shadowBlur = (isEquator ? 5 : 0) + flash * 10;
        } else {
          ctx.shadowBlur = 0;
        }
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    };

    drawSegments(backSegs, false);
    drawSegments(frontSegs, true);

    // 4. North & South Pole Indicator Dots (shares exact 3D pose)
    [[0, 1, 0], [0, -1, 0]].forEach(pole => {
      const posed = applyPose3D(pole, yaw, pitch, roll);
      const p = project3D(posed, cx, cy, radius);
      const depth = Math.max(0.2, Math.min(1, (p.z + 1.1) / 2.2));
      ctx.beginPath();
      ctx.arc(p.x, p.y, (isSmall ? 1.4 : 2.5) * (0.7 + depth * 0.4 + flash * 0.35), 0, Math.PI * 2);
      ctx.fillStyle = rgbStr(core, (0.45 + depth * 0.5) * fearFlicker);
      ctx.fill();
    });

    // 5. Subtle Equatorial Scan Ring (tilted slightly, pulsing in ALERT)
    const alertPulse = this.expression === 'ALERT' ? 0.5 + 0.5 * Math.sin(t * 6.5) : 0;
    const scanR = 1.19 + alertPulse * 0.035;
    const scanSegs = 36;
    let prevScan = null;
    for (let i = 0; i <= scanSegs; i++) {
      const a = (i / scanSegs) * Math.PI * 2 - this.spinAngle * 0.7;
      const localPt = [Math.cos(a) * scanR, Math.sin(a * 1) * 0.04, Math.sin(a) * scanR];
      const posed = applyPose3D(localPt, yaw, pitch, roll);
      const p = project3D(posed, cx, cy, radius);
      if (prevScan) {
        const depth = Math.max(0, Math.min(1, ((prevScan.z + p.z) * 0.5 + 1.2) / 2.4));
        const alpha = (lerp(0.12, 0.62, depth) + alertPulse * 0.25 + flash * 0.35) * fearFlicker;
        ctx.beginPath();
        ctx.moveTo(prevScan.x, prevScan.y);
        ctx.lineTo(p.x, p.y);
        ctx.strokeStyle = rgbStr(mixRgb(primary, core, alertPulse * 0.3 + flash * 0.45), Math.min(1, alpha));
        ctx.lineWidth = lwBase * (0.75 + alertPulse * 0.35) * lerp(0.7, 1.15, depth);
        ctx.stroke();

        // Tick marks every 6 segments
        if (i % 6 === 0) {
          const innerPt = applyPose3D([Math.cos(a) * (scanR - 0.07), Math.sin(a) * 0.04, Math.sin(a) * (scanR - 0.07)], yaw, pitch, roll);
          const pIn = project3D(innerPt, cx, cy, radius);
          ctx.beginPath();
          ctx.moveTo(pIn.x, pIn.y);
          ctx.lineTo(p.x, p.y);
          ctx.strokeStyle = rgbStr(core, Math.min(1, alpha * 1.1));
          ctx.lineWidth = lwBase * 0.9;
          ctx.stroke();
        }
      }
      prevScan = p;
    }

    // 6. Spherical Surface-Projected Expressive Eyes (Shares exact Yaw/Pitch/Roll)
    this._renderSphericalEyes(ctx, cx, cy, radius, yaw, pitch, roll, t, liteMode, fearFlicker);

    // 7. Speech-Trigger Expanding Neon Shockwave Ring
    if (flash > 0.01) {
      const prog = 1 - flash;
      const ringR = radius * (0.98 + prog * 0.62);
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      if (!liteMode) {
        ctx.shadowColor = rgbStr(primary, 0.95);
        ctx.shadowBlur = 14 * flash;
      }
      ctx.strokeStyle = rgbStr(mixRgb(primary, [255, 255, 255], flash * 0.65), flash * 0.88);
      ctx.lineWidth = (isSmall ? 1.5 : 2.6) * flash + 0.5;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  _renderSphericalEyes(ctx, cx, cy, radius, yaw, pitch, roll, t, liteMode, fearFlicker) {
    const isSmall = this.logicalSize <= 72;
    const primary = this.currentPrimary;
    const core = this.currentCore;
    const flash = this.flash;

    // Helper to project a local 2D eye point (u, v) on the front sphere surface
    const projEyePt = (side, u, v) => {
      const eyeLon = side * 0.34; // horizontal separation on sphere (~19.5 deg)
      const eyeLat = 0.03;        // slightly above equator
      const sp = eyeLocalToSphere(u, v, eyeLon, eyeLat, 1.035);
      const posed = applyPose3D(sp, yaw, pitch, roll);
      return project3D(posed, cx, cy, radius);
    };

    // Subtle dark backing behind eye region for high contrast over wireframe
    const centerFace = project3D(applyPose3D([0, 0.03, 1.02], yaw, pitch, roll), cx, cy, radius);
    const backR = radius * 0.62;
    const backGrad = ctx.createRadialGradient(centerFace.x, centerFace.y, radius * 0.08, centerFace.x, centerFace.y, backR);
    backGrad.addColorStop(0, 'rgba(6, 11, 22, 0.56)');
    backGrad.addColorStop(0.75, 'rgba(6, 11, 22, 0.22)');
    backGrad.addColorStop(1, 'rgba(6, 11, 22, 0)');
    ctx.fillStyle = backGrad;
    ctx.beginPath();
    ctx.arc(centerFace.x, centerFace.y, backR, 0, Math.PI * 2);
    ctx.fill();

    const applyEyeGlow = (mult = 1) => {
      if (!liteMode) {
        ctx.shadowColor = rgbStr(primary, 0.95 * fearFlicker);
        ctx.shadowBlur = (isSmall ? 5 : 12) * mult + flash * 12;
      } else {
        ctx.shadowBlur = 0;
      }
    };

    const drawPolyPts = (pts, close = true) => {
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      if (close) ctx.closePath();
    };

    const mainEyeCol = mixRgb(primary, [255, 255, 255], 0.28 + flash * 0.5);
    const hotCoreCol = mixRgb(core, [255, 255, 255], 0.5 + flash * 0.4);
    const blink = this.blinkScale;

    [-1, 1].forEach(side => {
      // Closed blink state
      if (blink < 0.14) {
        const pL = projEyePt(side, -0.17, 0);
        const pR = projEyePt(side, 0.17, 0);
        drawPolyPts([pL, pR], false);
        applyEyeGlow(0.8);
        ctx.strokeStyle = rgbStr(hotCoreCol, 0.96 * fearFlicker);
        ctx.lineWidth = isSmall ? 1.8 : 3.0;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.shadowBlur = 0;
        return;
      }

      if (this.expression === 'NORMAL') {
        // Large rounded vertical ovals / soft capsules + bright specular highlight
        const pts = [];
        const innerPts = [];
        const segs = 20;
        const rx = 0.145, ry = 0.245 * blink;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          // Superellipse (soft capsule feel)
          const ca = Math.cos(a), sa = Math.sin(a);
          const u = Math.sign(ca) * Math.pow(Math.abs(ca), 0.82) * rx;
          const v = Math.sign(sa) * Math.pow(Math.abs(sa), 0.82) * ry;
          pts.push(projEyePt(side, u, v));
          innerPts.push(projEyePt(side, u * 0.58, v * 0.62));
        }
        drawPolyPts(pts, true);
        applyEyeGlow(1.1);
        ctx.fillStyle = rgbStr(mainEyeCol, 0.94);
        ctx.fill();

        ctx.shadowBlur = 0;
        drawPolyPts(innerPts, true);
        ctx.fillStyle = rgbStr(hotCoreCol, 0.88);
        ctx.fill();

        // Crisp top-right specular catchlight
        const hl = projEyePt(side, 0.045, 0.085 * blink);
        ctx.beginPath();
        ctx.arc(hl.x, hl.y, isSmall ? 1.15 : (this.logicalSize > 200 ? 3.6 : 2.3), 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

      } else if (this.expression === 'JOY') {
        // Happy upward-curved thick neon arcs (^ ^) + pale-gold diamond glints
        const pts = [];
        const segs = 14;
        const rx = 0.175, ry = 0.155 * blink;
        for (let i = 0; i <= segs; i++) {
          const frac = i / segs;
          const u = lerp(-rx, rx, frac);
          const v = Math.sin(frac * Math.PI) * ry - ry * 0.22;
          pts.push(projEyePt(side, u, v));
        }
        drawPolyPts(pts, false);
        applyEyeGlow(1.2);
        ctx.strokeStyle = rgbStr(mainEyeCol, 0.96);
        ctx.lineWidth = isSmall ? 2.6 : (this.logicalSize > 200 ? 6.2 : 4.2);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = rgbStr(hotCoreCol, 0.96);
        ctx.lineWidth = isSmall ? 1.2 : (this.logicalSize > 200 ? 2.6 : 1.8);
        ctx.stroke();

        // Outer corner diamond sparkle glint
        const sparklePulse = 0.65 + 0.35 * Math.sin(t * 7.5 + side * 1.4);
        const spPt = projEyePt(side, side * 0.21, 0.12);
        const spSize = (isSmall ? 2.1 : (this.logicalSize > 200 ? 5.2 : 3.4)) * sparklePulse;
        ctx.beginPath();
        ctx.moveTo(spPt.x, spPt.y - spSize);
        ctx.lineTo(spPt.x + spSize * 0.72, spPt.y);
        ctx.lineTo(spPt.x, spPt.y + spSize);
        ctx.lineTo(spPt.x - spSize * 0.72, spPt.y);
        ctx.closePath();
        ctx.fillStyle = rgbStr(EXPRESSIONS.JOY.sparkleRgb, 0.95);
        ctx.fill();

      } else if (this.expression === 'SADNESS') {
        // Expressive U-shaped eyes (∪ ∪) tilted slightly outward + glowing tear pooling & animated teardrops
        const pts = [];
        const segs = 18;
        const rx = 0.165;
        const uDepth = 0.145 * this.sadUDepth * blink;
        const tiltOut = -side * 0.032; // slight melancholic outward tilt

        for (let i = 0; i <= segs; i++) {
          const frac = i / segs; // 0 (left) -> 1 (right)
          const u = lerp(-rx, rx, frac);
          // Downward-curving U-shape: high at edges, lowest at center
          const uCurve = -Math.sin(frac * Math.PI) * uDepth + uDepth * 0.42;
          const slant = (u / rx) * tiltOut;
          pts.push(projEyePt(side, u, uCurve + slant));
        }

        // Main thick rounded neon U-stroke
        drawPolyPts(pts, false);
        applyEyeGlow(0.95);
        ctx.strokeStyle = rgbStr(mainEyeCol, 0.94);
        ctx.lineWidth = isSmall ? 2.6 : (this.logicalSize > 200 ? 6.0 : 4.1);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Bright inner core along U-stroke for 56x56px crispness
        ctx.shadowBlur = 0;
        ctx.strokeStyle = rgbStr(hotCoreCol, 0.92);
        ctx.lineWidth = isSmall ? 1.15 : (this.logicalSize > 200 ? 2.4 : 1.65);
        ctx.stroke();

        // Tear pooling glow along the lower curve & outer corner of the U-eye
        const tearStrength = this.sadTearIntensity;
        if (tearStrength > 0.05) {
          const poolPts = [];
          for (let i = 4; i <= segs - 4; i++) {
            const frac = i / segs;
            const u = lerp(-rx, rx, frac);
            const uCurve = -Math.sin(frac * Math.PI) * uDepth + uDepth * 0.42 - 0.025;
            const slant = (u / rx) * tiltOut;
            poolPts.push(projEyePt(side, u, uCurve + slant));
          }
          const poolPulse = 0.72 + 0.28 * Math.sin(t * 2.6 + side * 1.1);
          drawPolyPts(poolPts, false);
          if (!liteMode) {
            ctx.shadowColor = 'rgba(186, 230, 253, 0.9)';
            ctx.shadowBlur = isSmall ? 4 : 8;
          }
          ctx.strokeStyle = rgbStr([186, 230, 253], Math.min(1, 0.58 * tearStrength * poolPulse));
          ctx.lineWidth = (isSmall ? 2.1 : (this.logicalSize > 200 ? 4.8 : 3.2)) * Math.min(1.25, 0.75 + tearStrength * 0.3);
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.shadowBlur = 0;

          // Animated teardrop particles gliding downward along the sphere's curvature
          const dropCount = isSmall ? 1 : 2;
          for (let d = 0; d < dropCount; d++) {
            // Left-right phase offset + staggered second drop
            const cycleSpeed = 0.42;
            const phaseOffset = (side === -1 ? 0.0 : 0.37) + d * 0.5;
            const prog = (t * cycleSpeed + phaseOffset) % 1; // 0 -> 1

            // Form at bottom/outer edge of U-eye, accelerate gently downward along sphere latitude
            const startU = side * 0.055;
            const startV = -uDepth * 0.65 - 0.02;
            const dropU = startU + side * prog * 0.035;
            const dropV = startV - Math.pow(prog, 1.35) * (0.28 + tearStrength * 0.08);

            // Fade in as it swells, fade out smoothly near bottom
            const alphaEnv = prog < 0.18
              ? prog / 0.18
              : (prog > 0.72 ? (1 - prog) / 0.28 : 1.0);
            const dropAlpha = Math.min(1, alphaEnv * 0.92 * Math.min(1.25, tearStrength));

            const pHead = projEyePt(side, dropU, dropV);
            const pTail = projEyePt(side, dropU, dropV + 0.045 * (0.6 + prog * 0.6));
            const dropR = (isSmall ? 1.55 : (this.logicalSize > 200 ? 3.8 : 2.5)) * (0.78 + tearStrength * 0.26) * (0.85 + Math.min(0.25, prog));

            if (dropAlpha > 0.02) {
              if (!liteMode) {
                ctx.shadowColor = 'rgba(224, 242, 254, 0.95)';
                ctx.shadowBlur = isSmall ? 4 : 7;
              }
              // Teardrop silhouette (pointed tail -> rounded head aligned to fall vector)
              const dx = pHead.x - pTail.x;
              const dy = pHead.y - pTail.y;
              const len = Math.hypot(dx, dy) || 1;
              const ux = dx / len;
              const uy = dy / len;
              const nx = -uy;
              const ny = ux;
              const tipX = pHead.x + ux * dropR * 0.35;
              const tipY = pHead.y + uy * dropR * 0.35;

              ctx.beginPath();
              ctx.moveTo(pTail.x, pTail.y);
              ctx.quadraticCurveTo(pHead.x + nx * dropR * 1.15, pHead.y + ny * dropR * 1.15, tipX, tipY);
              ctx.quadraticCurveTo(pHead.x - nx * dropR * 1.15, pHead.y - ny * dropR * 1.15, pTail.x, pTail.y);
              ctx.closePath();
              ctx.fillStyle = rgbStr([186, 230, 253], dropAlpha);
              ctx.fill();

              // Bright specular core inside teardrop
              ctx.shadowBlur = 0;
              ctx.beginPath();
              ctx.arc(pHead.x - ux * dropR * 0.08, pHead.y - uy * dropR * 0.08, dropR * 0.45, 0, Math.PI * 2);
              ctx.fillStyle = rgbStr([224, 242, 254], Math.min(1, dropAlpha * 1.1));
              ctx.fill();
            }
          }
        }

      } else if (this.expression === 'ALERT') {
        // Sharp narrowed eyes with inward-slanted upper lids (\ /) + focused bright pupils
        const w = 0.165;
        const h = 0.17 * blink;
        const topOuter = h * 0.95;
        const topInner = h * 0.05;
        const topL = side === -1 ? topOuter : topInner;
        const topR = side === -1 ? topInner : topOuter;

        const poly = [
          projEyePt(side, -w, topL),
          projEyePt(side, w, topR),
          projEyePt(side, w * 0.85, -h * 0.72),
          projEyePt(side, 0, -h * 0.92),
          projEyePt(side, -w * 0.85, -h * 0.72)
        ];
        drawPolyPts(poly, true);
        applyEyeGlow(1.15);
        ctx.fillStyle = rgbStr(mainEyeCol, 0.95);
        ctx.fill();

        // Crisp focused bright pupil
        ctx.shadowBlur = 0;
        const pupilCenter = projEyePt(side, -side * 0.02, -h * 0.16);
        ctx.beginPath();
        ctx.arc(pupilCenter.x, pupilCenter.y, isSmall ? 1.5 : (this.logicalSize > 200 ? 4.4 : 2.8), 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

      } else if (this.expression === 'FEAR') {
        // Wide-open trembling oval eyes with tiny contracted shivering pupil rings
        const pts = [];
        const segs = 22;
        const rx = 0.165, ry = 0.255 * blink;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const wobble = Math.sin(a * 5 + t * 28) * 0.008;
          pts.push(projEyePt(side, Math.cos(a) * (rx + wobble), Math.sin(a) * (ry + wobble)));
        }
        drawPolyPts(pts, true);
        applyEyeGlow(1.2);
        ctx.fillStyle = rgbStr(mainEyeCol, 0.92 * fearFlicker);
        ctx.fill();

        // Dark inner hollow so the contracted shivering pupil ring pops unmistakably
        ctx.shadowBlur = 0;
        const innerHollow = [];
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          innerHollow.push(projEyePt(side, Math.cos(a) * rx * 0.62, Math.sin(a) * ry * 0.62));
        }
        drawPolyPts(innerHollow, true);
        ctx.fillStyle = 'rgba(14, 6, 22, 0.78)';
        ctx.fill();

        // Tiny contracted shivering pupil ring
        const shivU = Math.sin(t * 74 + side * 2) * 0.014;
        const shivV = Math.cos(t * 63 + side) * 0.014;
        const pCenter = projEyePt(side, shivU, shivV);
        const pupilR = isSmall ? 1.7 : (this.logicalSize > 200 ? 5.2 : 3.2);
        ctx.beginPath();
        ctx.arc(pCenter.x, pCenter.y, pupilR, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = isSmall ? 1.2 : 2.1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pCenter.x, pCenter.y, pupilR * 0.35, 0, Math.PI * 2);
        ctx.fillStyle = rgbStr(hotCoreCol, 0.95);
        ctx.fill();
      }

      ctx.shadowBlur = 0;
    });
  }
}
