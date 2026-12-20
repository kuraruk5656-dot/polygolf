import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getShapeVertices, wrapCanvasNameLines } from './masters.js';
import {
  playSE,
  playSound,
  playSelectSound,
  playClickSound,
  playDestroySound,
  playBoardShatterSound,
  playErrorSound,
  playHoleInSound,
  playComboHoleInSound,
  playBossSpawnSound,
  playSupplyCapsulePickupSound,
  playSupplyCapsuleMissSound,
  stopMoveBassSound,
  bgmManager,
  playBgm,
} from './audio.js';
import {
  getRarityLabel,
  hideKwTooltip,
  show3dKwTooltip,
  update3dKwTooltipPosition,
  KEYWORD_DEFS,
  KEYWORD_META_MAP,
  getCardThemeStyle,
} from './ui-overlays.js';
import {
  hypot2D,
  getPanelVertices,
  clampMeshToGrid,
  strictSnap,
  syncPanelSurfaceHeight,
  isPointStrictlyInsidePolygon,
  distToSegment2D,
  isNearPanel,
  checkRotateDirectionValid,
  computeCardMoveTransform,
} from './geometry.js';
import {
  getEffectiveTranslateLimit,
  isValidTranslateVector,
  canPlayCardNow,
  getCardCostDisplayState,
  getEffectiveCost,
  isPredictionActiveForMoveCard,
} from './battle-rules.js';
import {
  PHASE,
  gameState,
} from './state.js';

const $ = id => document.getElementById(id);
const M = Math, PI = M.PI, rnd = M.random, round = M.round, abs = M.abs, min = M.min, max = M.max;
const V2 = (x, y) => new THREE.Vector2(x, y);
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

const setDisp = (id, val) => {
  const el = $(id);
  if (el) el.style.display = val;
};

const SC_10 = V3(1, 1, 1);
const SC_105 = V3(1.05, 1.05, 1.05);
const SC_112 = V3(1.12, 1.12, 1.12);
const SC_125 = V3(1.25, 1.25, 1.25);

export const TOP_DOWN_POLAR = 0.0001;
export const CARD_SCALE_BASE = 1.2;
export const CARD_WIDTH = 3.6 * CARD_SCALE_BASE;
export const CARD_HEIGHT = 5.4 * CARD_SCALE_BASE;
export const CARD_DEPTH = 0.15 * CARD_SCALE_BASE;
export const CARD_BRIGHTNESS = 1.0;

const viewHooks = {
  showMessage: () => {},
  handleCardClick: () => {},
  confirmGridCenterSelection: () => {},
  cancelCardSelection: () => {},
  updateCardPositions: () => {},
  refreshAllHandCardVisuals: () => {},
  playBossImpactSound: null,
  onBossBeamImpact: null,
  findValidRandomTeleportTransform: null,
  onTutorialDragFailed: null,
  onTutorialDragStateChange: null,
  onTutorialWaitSkip: null,
};

export const BOSS_COMBO_TUNING_DEFAULTS = Object.freeze({
  timeScale: 1.0,
  textScale: 1.0,
  durationFrames: 72,
  riseY: 2.8,
  riseZ: 1.15,
  ringScaleMult: 1.0,
  particleMult: 1.0,
  beamDurationMult: 1.0,
  orbRadiusMult: 1.0,
  waveAmpMult: 1.0,
  explosionSparkMult: 1.0,
  shockwaveMult: 1.0,
  shakeEnabled: true,
  hitStopMs: 34,
});

const bossComboTuning = { ...BOSS_COMBO_TUNING_DEFAULTS };

function clampFinite(val, minVal, maxVal, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return min(maxVal, max(minVal, n));
}

export function getBossComboTuning() {
  return { ...bossComboTuning };
}

export function setBossComboTuning(patch = {}) {
  if (!patch || typeof patch !== 'object') return getBossComboTuning();
  if ('timeScale' in patch) bossComboTuning.timeScale = clampFinite(patch.timeScale, 0.1, 3.0, BOSS_COMBO_TUNING_DEFAULTS.timeScale);
  if ('textScale' in patch) bossComboTuning.textScale = clampFinite(patch.textScale, 0.3, 2.5, BOSS_COMBO_TUNING_DEFAULTS.textScale);
  if ('durationFrames' in patch) bossComboTuning.durationFrames = round(clampFinite(patch.durationFrames, 12, 240, BOSS_COMBO_TUNING_DEFAULTS.durationFrames));
  if ('riseY' in patch) bossComboTuning.riseY = clampFinite(patch.riseY, 0, 8.0, BOSS_COMBO_TUNING_DEFAULTS.riseY);
  if ('riseZ' in patch) bossComboTuning.riseZ = clampFinite(patch.riseZ, -4.0, 6.0, BOSS_COMBO_TUNING_DEFAULTS.riseZ);
  if ('ringScaleMult' in patch) bossComboTuning.ringScaleMult = clampFinite(patch.ringScaleMult, 0.2, 3.0, BOSS_COMBO_TUNING_DEFAULTS.ringScaleMult);
  if ('particleMult' in patch) bossComboTuning.particleMult = clampFinite(patch.particleMult, 0, 3.5, BOSS_COMBO_TUNING_DEFAULTS.particleMult);
  if ('beamDurationMult' in patch) bossComboTuning.beamDurationMult = clampFinite(patch.beamDurationMult, 0.2, 3.0, BOSS_COMBO_TUNING_DEFAULTS.beamDurationMult);
  if ('orbRadiusMult' in patch) bossComboTuning.orbRadiusMult = clampFinite(patch.orbRadiusMult, 0.3, 3.0, BOSS_COMBO_TUNING_DEFAULTS.orbRadiusMult);
  if ('waveAmpMult' in patch) bossComboTuning.waveAmpMult = clampFinite(patch.waveAmpMult, 0, 3.5, BOSS_COMBO_TUNING_DEFAULTS.waveAmpMult);
  if ('explosionSparkMult' in patch) bossComboTuning.explosionSparkMult = clampFinite(patch.explosionSparkMult, 0, 3.5, BOSS_COMBO_TUNING_DEFAULTS.explosionSparkMult);
  if ('shockwaveMult' in patch) bossComboTuning.shockwaveMult = clampFinite(patch.shockwaveMult, 0.2, 3.0, BOSS_COMBO_TUNING_DEFAULTS.shockwaveMult);
  if ('shakeEnabled' in patch) bossComboTuning.shakeEnabled = Boolean(patch.shakeEnabled);
  if ('hitStopMs' in patch) bossComboTuning.hitStopMs = round(clampFinite(patch.hitStopMs, 0, 200, BOSS_COMBO_TUNING_DEFAULTS.hitStopMs));
  return getBossComboTuning();
}

export function resetBossComboTuning() {
  Object.assign(bossComboTuning, BOSS_COMBO_TUNING_DEFAULTS);
  return getBossComboTuning();
}

export function bindBattleViewHooks(hooks = {}) {
  Object.assign(viewHooks, hooks);
  return {
    playBoardShatterEffect,
    spawnBossComboEffect,
    spawnBossDamageBeamEffect,
    waitForAllBossBeams,
    cancelAllBossDamageBeams,
    getBossComboTuning,
    setBossComboTuning,
    resetBossComboTuning,
    playBossSpawnEffect,
    playBossClearPurifyWave,
    prepareReward3dStage,
    leaveReward3dStage,
    playRewardBoxUnlockEffect,
  };
}

const LEGACY_SHAPE_KEY_MAP = { P_ISO: 'TRI_ISO', P_CON: 'QUAD_CONCAVE' };
export const getShapePoints = key => getShapeVertices(LEGACY_SHAPE_KEY_MAP[key] || key).map(([x, y]) => V2(x, y));

export const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x050510, 0.015);

export const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.up.set(0, 1, 0);
camera.position.set(0, 36, 3.601);
camera.lookAt(0, 0, 3.6);

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.autoClear = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ReinhardToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.localClippingEnabled = true;
$('canvas-container').appendChild(renderer.domElement);

const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.8, 0.2, 0.85);
bloomPass.threshold = 0.4;
bloomPass.strength = 0.6;
bloomPass.radius = 0.15;

export const composer = new EffectComposer(renderer);
composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/**
 * 現在軽量描画モード（Liteモード）が有効か判定する
 */
export function isLiteRenderActive() {
  return gameState.renderQuality === 'lite' || Boolean(document.body?.classList?.contains('lite-render-mode'));
}

/**
 * 描画品質モード（'high' | 'lite'）を切り替える正規API
 */
export function setRenderQuality(mode = 'high') {
  const isLite = mode === 'lite';
  gameState.renderQuality = isLite ? 'lite' : 'high';
  bloomPass.enabled = !isLite;
  renderer.shadowMap.enabled = !isLite;
  const pr = isLite ? 1 : Math.min(window.devicePixelRatio, 2);
  renderer.setPixelRatio(pr);
  composer.setPixelRatio(pr);
  if (isLite) {
    pointLight1.position.set(-10, 5, -10);
    pointLight2.position.set(10, 5, 10);
  }
  document.body?.classList?.toggle('lite-render-mode', isLite);
  return gameState.renderQuality;
}

export const controls = new OrbitControls(camera, renderer.domElement);
Object.assign(controls, {
  enableRotate: false,
  minAzimuthAngle: 0,
  maxAzimuthAngle: 0,
  minPolarAngle: TOP_DOWN_POLAR,
  maxPolarAngle: TOP_DOWN_POLAR,
  enablePan: true,
  enableZoom: true,
  screenSpacePanning: true,
  minDistance: 10,
  maxDistance: 70
});
controls.target.set(0, 0, 3.6);

export const boardGroup = new THREE.Group();
scene.add(boardGroup);

let isRewardStageActive = false;

export function enforceTopDownHorizontalBoard() {
  if (gameState.isLockingCamera || gameState.currentPhase === PHASE.TITLE || isRewardStageActive) return;
  gameState.isLockingCamera = true;
  try {
    boardGroup.rotation.set(0, 0, 0);
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -12, 12);
    controls.target.y = 0;
    controls.target.z = THREE.MathUtils.clamp(controls.target.z, -10, 16);
    const dist = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target), controls.minDistance, controls.maxDistance);
    camera.up.set(0, 1, 0);
    camera.position.set(controls.target.x, dist * M.cos(TOP_DOWN_POLAR), controls.target.z + dist * M.sin(TOP_DOWN_POLAR));
    camera.lookAt(controls.target);
  } finally {
    gameState.isLockingCamera = false;
  }
}

controls.addEventListener('change', enforceTopDownHorizontalBoard);
controls.update();

const starsCount = 2500;
const bgStarsGeo = new THREE.BufferGeometry();
const bgPositions = new Float32Array(starsCount * 3);
const bgSizes = new Float32Array(starsCount);
for (let i = 0; i < starsCount; i++) {
  bgPositions[i * 3] = (rnd() - 0.5) * 200;
  bgPositions[i * 3 + 1] = (rnd() - 0.5) * 150;
  bgPositions[i * 3 + 2] = (rnd() - 0.5) * 200;
  bgSizes[i] = rnd() * 1.5 + 0.5;
}
bgStarsGeo.setAttribute('position', new THREE.BufferAttribute(bgPositions, 3));
bgStarsGeo.setAttribute('size', new THREE.BufferAttribute(bgSizes, 1));
export const bgStars = new THREE.Points(bgStarsGeo, new THREE.PointsMaterial({
  color: 0xffffff,
  size: 0.2,
  transparent: true,
  opacity: 0.6,
  blending: THREE.AdditiveBlending,
  sizeAttenuation: true
}));
scene.add(bgStars);

// --- ボス戦専用背景：真横（エッジオン）視点のブラックホール＆高速な光の奔流 ---
const bossBlackHoleGroup = new THREE.Group();
bossBlackHoleGroup.visible = false;
scene.add(bossBlackHoleGroup);

const bossBhShaderMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTime: { value: 0 },
    uIntensity: { value: 0.85 },
    uNormalize: { value: 0 },
    uZoomOut: { value: 0 },
    uDamageFlash: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec2 vUv;
    uniform float uTime;
    uniform float uIntensity;
    uniform float uNormalize;
    uniform float uZoomOut;
    uniform float uDamageFlash;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    float fbmStream(vec2 p) {
      float v = 0.0;
      float a = 0.55;
      for (int i = 0; i < 4; i++) {
        v += a * noise(p);
        p = vec2(p.x * 2.15 + 1.7, p.y * 1.9 - 0.8);
        a *= 0.5;
      }
      return v;
    }

    void main() {
      // アスペクト補正済み中心座標（横長ワイド）
      vec2 p = (vUv - 0.5) * vec2(2.6, 1.6);
      float r = length(p);
      float coreR = 0.34;

      // 事象の地平面（中央の深い漆黒シルエット）
      float norm = clamp(uNormalize, 0.0, 1.0);
      float horizonMask = mix(smoothstep(coreR - 0.014, coreR + 0.018, r), 1.0, smoothstep(0.28, 0.92, norm));

      // 極細フォトンリング（暗闇との対比が際立つ鋭い光輪）
      float photonRing = exp(-abs(r - (coreR + 0.01)) * 64.0) * 0.62;

      // 真横（エッジオン）から見た水平降着円盤：細く鋭い高速の光の奔流
      float diskThickness = mix(0.036, 0.095, smoothstep(0.0, 1.15, abs(p.x)));
      float diskProfile = exp(-pow(abs(p.y) / diskThickness, 1.85));
      float outerFade = smoothstep(1.34, 0.28, abs(p.x));

      // 高コントラストな2層ストリーミングノイズ（暗い筋と鋭い光の奔流の対比を強調）
      float flow1 = fbmStream(vec2(p.x * 4.2 - uTime * 4.1, p.y * 34.0));
      float flow2 = fbmStream(vec2(p.x * 8.4 - uTime * 6.8, p.y * 62.0 + 3.1));
      float streak = smoothstep(0.46, 0.92, flow1 * 0.58 + flow2 * 0.56);
      streak = pow(streak, 1.45);

      // 相対論的ドップラービーミング（左右の明暗差をはっきり付ける）
      float doppler = mix(1.22, 0.55, smoothstep(-0.9, 0.9, p.x));
      float diskBand = diskProfile * outerFade * (0.14 + 1.15 * streak) * doppler;

      // 上下に湾曲する重力レンズ弧（細く引き締めて暗部を広く残す）
      float lensRadius = coreR + 0.068 + 0.036 * sin(p.x * 2.4);
      float lensArcDist = abs(r - lensRadius);
      float lensArcEnv = exp(-lensArcDist * 30.0) * smoothstep(0.06, 0.25, abs(p.y)) * smoothstep(0.78, 0.16, abs(p.x));
      float ang = atan(p.y, p.x);
      float lensFlow = fbmStream(vec2(ang * 4.8 - uTime * 3.4 * sign(p.y + 0.0001), r * 20.0));
      float lensStreak = pow(smoothstep(0.38, 0.9, lensFlow), 1.35);
      float lensArc = lensArcEnv * (0.16 + 0.95 * lensStreak) * mix(1.15, 0.62, smoothstep(-0.6, 0.6, p.x));

      // 水平の淡い残光（最小限に抑えて暗部を確保）
      float haloStream = exp(-abs(p.y) * 7.2) * smoothstep(1.32, 0.22, abs(p.x)) * (0.18 + 0.82 * streak) * 0.14;

      // 漆黒ベース＋高コントラスト配色（深紅〜アンバーゴールド）
      vec3 colDeep = vec3(0.004, 0.004, 0.012);
      vec3 colCrimson = vec3(0.52, 0.07, 0.12);
      vec3 colAmber = vec3(0.86, 0.39, 0.09);
      vec3 colGold = vec3(1.0, 0.78, 0.38);
      vec3 colViolet = vec3(0.16, 0.05, 0.26);
      vec3 colTeal = vec3(0.06, 0.96, 0.82);
      vec3 colCyan = vec3(0.10, 0.74, 0.98);
      float normTone = smoothstep(0.05, 0.72, norm);
      float chaosKeep = 1.0 - smoothstep(0.22, 0.94, norm);

      float coreHot = exp(-abs(p.y) * 52.0) * outerFade * (0.28 + 0.85 * pow(flow2, 1.5));
      vec3 diskCol = mix(colCrimson, colAmber, smoothstep(0.18, 0.82, streak));
      diskCol = mix(diskCol, colGold, clamp(coreHot * 0.72, 0.0, 0.78));
      diskCol = mix(diskCol, mix(colCyan, colTeal, smoothstep(0.2, 0.85, streak)), normTone);

      vec3 lensCol = mix(colViolet, colAmber, smoothstep(0.22, 0.82, lensStreak));
      lensCol = mix(lensCol, colCyan, normTone);
      vec3 ringCol = mix(mix(colAmber, colGold, 0.65), colTeal, normTone);

      // 手前を通過する細い降着円盤ライン
      float frontDisk = exp(-pow(abs(p.y) / 0.026, 2.0)) * smoothstep(coreR + 0.32, 0.0, abs(p.x)) * (0.25 + 0.95 * streak) * doppler;

      vec3 finalCol = colDeep;
      finalCol += lensCol * lensArc * 0.68 * horizonMask;
      finalCol += ringCol * photonRing;
      finalCol += mix(mix(colViolet, colCrimson, 0.65), colCyan, normTone) * haloStream * horizonMask;
      finalCol += diskCol * diskBand * 0.82 * mix(0.12, 1.0, horizonMask);
      finalCol += mix(mix(colAmber, colGold, 0.55), colTeal, normTone) * frontDisk * 0.52;

      // S字トーンカーブで暗部をより深く沈め、明部のみシャープに残す
      finalCol = pow(max(finalCol, vec3(0.0)), vec3(1.18)) * 1.08;

      // コア正常化時の青緑ネオン残光（ブラックホールの暴走が鎮静化した後の柔らかな発光）
      float auraTighten = mix(2.5, 4.4, clamp(uZoomOut, 0.0, 1.0));
      vec3 normAura = mix(colCyan, colTeal, 0.65) * exp(-r * auraTighten) * norm * mix(0.42, 0.28, clamp(uZoomOut, 0.0, 1.0));
      finalCol = finalCol * chaosKeep + normAura;

      // 盤面直下（中央エリア）をしっかり暗く落として図形・グリッドの視認性を最優先に確保
      float boardSafeDim = mix(mix(0.32, 0.78, norm), 0.94, smoothstep(0.24, 0.86, r));
      finalCol *= boardSafeDim * uIntensity;

      // ボス被ダメージ時の緑ネオン発光（縁ほど明るく、中央部はほとんど発光しない）
      float dmgFlash = clamp(uDamageFlash, 0.0, 1.5);
      if (dmgFlash > 0.001) {
        float radialNorm = clamp(r / coreR, 0.0, 1.0);
        float innerMask = 1.0 - smoothstep(coreR - 0.008, coreR + 0.012, r);
        float innerRim = pow(radialNorm, 5.0) * innerMask;
        float edgeNeon = exp(-abs(r - coreR) * 44.0);
        float outerNeon = exp(-max(0.0, r - coreR) * 16.0) * smoothstep(coreR - 0.02, coreR + 0.02, r) * 0.55;
        vec3 dmgGreenCore = vec3(0.04, 0.92, 0.36);
        vec3 dmgGreenHot = vec3(0.60, 1.0, 0.74);
        vec3 dmgNeonGlow = dmgGreenCore * (innerRim * 0.95 + outerNeon) + dmgGreenHot * (edgeNeon * 1.15);
        finalCol += dmgNeonGlow * dmgFlash * (1.0 - smoothstep(0.45, 0.95, norm)) * uIntensity;
      }

      // 外周は漆黒の宇宙空間へ自然に溶け込ませる
      float edgeAlpha = smoothstep(1.36, 0.58, length(p * vec2(0.76, 1.05)));
      gl_FragColor = vec4(finalCol, clamp(edgeAlpha * 0.96, 0.0, 0.96));
    }
  `,
});

const bossBhPlaneGeo = new THREE.PlaneGeometry(132, 82);
bossBhPlaneGeo.rotateX(-PI / 2);
const bossBhPlaneMesh = new THREE.Mesh(bossBhPlaneGeo, bossBhShaderMat);
bossBhPlaneMesh.renderOrder = -20;
bossBlackHoleGroup.add(bossBhPlaneMesh);

// 高速で水平に駆け抜ける光の奔流ストリーク（LineSegments）
const BH_STREAK_COUNT = 150;
const bhStreakData = [];
const bhStreakPositions = new Float32Array(BH_STREAK_COUNT * 6);
const bhStreakColors = new Float32Array(BH_STREAK_COUNT * 6);
const _bhColHead = new THREE.Color();
const _bhColTail = new THREE.Color();

function resetBhStreak(idx, randomX = false) {
  const band = rnd();
  // 大半を赤道面（真横の降着円盤帯）に集中させ、一部を上下の重力レンズ帯へ配置
  const zOffset = band < 0.78
    ? (rnd() - 0.5) * 14.0 * M.pow(rnd(), 1.3)
    : (rnd() < 0.5 ? 1 : -1) * (6.5 + rnd() * 14.0);
  const xStart = randomX ? (rnd() - 0.5) * 116 : -58 - rnd() * 22;
  const speed = 0.75 + rnd() * 1.45 + (abs(zOffset) < 4.5 ? 0.55 : 0);
  const len = 3.2 + speed * 3.8;
  const isWarm = abs(zOffset) < 5.5 && rnd() < 0.75;
  bhStreakData[idx] = { x: xStart, z: zOffset, speed, len, isWarm };
}

for (let i = 0; i < BH_STREAK_COUNT; i++) {
  resetBhStreak(i, true);
}

const bhStreakGeo = new THREE.BufferGeometry();
bhStreakGeo.setAttribute('position', new THREE.BufferAttribute(bhStreakPositions, 3));
bhStreakGeo.setAttribute('color', new THREE.BufferAttribute(bhStreakColors, 3));
const bhStreakMat = new THREE.LineBasicMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0.28,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});
const bossBhStreaks = new THREE.LineSegments(bhStreakGeo, bhStreakMat);
bossBhStreaks.position.y = 0.6;
bossBhStreaks.renderOrder = -19;
bossBlackHoleGroup.add(bossBhStreaks);

// --- ボス撃破後コア正常化演出：青緑色のネオン・ワイヤーフレーム球体 ---
const bossCoreGroup = new THREE.Group();
bossCoreGroup.position.set(0, 2.2, 0);
bossCoreGroup.visible = false;
bossBlackHoleGroup.add(bossCoreGroup);

const bossCoreOuterWireGeo = new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(12.2, 2));
const bossCoreOuterWireMat = new THREE.LineBasicMaterial({
  color: 0x1affd5,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});
const bossCoreOuterWire = new THREE.LineSegments(bossCoreOuterWireGeo, bossCoreOuterWireMat);
bossCoreOuterWire.renderOrder = -18;
bossCoreGroup.add(bossCoreOuterWire);

const bossCoreInnerWireGeo = new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(8.8, 1));
const bossCoreInnerWireMat = new THREE.LineBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});
const bossCoreInnerWire = new THREE.LineSegments(bossCoreInnerWireGeo, bossCoreInnerWireMat);
bossCoreInnerWire.renderOrder = -18;
bossCoreGroup.add(bossCoreInnerWire);

const bossCoreGlowGeo = new THREE.SphereGeometry(12.1, 32, 24);
const bossCoreGlowMat = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  fog: false,
  uniforms: {
    uOpacity: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: `
    varying vec3 vNormalDir;
    varying vec3 vViewDir;
    void main() {
      vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
      vNormalDir = normalize(normalMatrix * normal);
      vViewDir = normalize(-mvPos.xyz);
      gl_Position = projectionMatrix * mvPos;
    }
  `,
  fragmentShader: `
    varying vec3 vNormalDir;
    varying vec3 vViewDir;
    uniform float uOpacity;
    uniform float uTime;
    void main() {
      float ndotv = abs(dot(normalize(vNormalDir), normalize(vViewDir)));
      float fresnel = pow(1.0 - ndotv, 2.3);
      float pulse = 0.86 + 0.14 * sin(uTime * 3.8);
      vec3 neonCol = mix(vec3(0.05, 0.78, 0.96), vec3(0.10, 1.0, 0.84), fresnel);
      float alpha = clamp((fresnel * 0.85 + 0.12) * uOpacity * pulse, 0.0, 0.95);
      gl_FragColor = vec4(neonCol * (0.75 + fresnel * 1.15), alpha);
    }
  `,
});
const bossCoreGlowMesh = new THREE.Mesh(bossCoreGlowGeo, bossCoreGlowMat);
bossCoreGlowMesh.renderOrder = -18;
bossCoreGroup.add(bossCoreGlowMesh);

const bossCoreRing1Geo = new THREE.TorusGeometry(14.8, 0.09, 8, 72);
const bossCoreRing1Mat = new THREE.MeshBasicMaterial({
  color: 0x2dd4bf,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});
const bossCoreRing1 = new THREE.Mesh(bossCoreRing1Geo, bossCoreRing1Mat);
bossCoreRing1.rotation.set(PI * 0.34, 0.28, 0);
bossCoreRing1.renderOrder = -18;
bossCoreGroup.add(bossCoreRing1);

const bossCoreRing2Geo = new THREE.TorusGeometry(16.2, 0.06, 8, 72);
const bossCoreRing2Mat = new THREE.MeshBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  fog: false,
});
const bossCoreRing2 = new THREE.Mesh(bossCoreRing2Geo, bossCoreRing2Mat);
bossCoreRing2.rotation.set(-PI * 0.28, -0.45, 0);
bossCoreRing2.renderOrder = -18;
bossCoreGroup.add(bossCoreRing2);

const bossCoreNormState = {
  active: false,
  progress: 0,
  zoomOutProgress: 0,
  completionPulseFired: false,
  startTime: 0,
  durationMs: 5000,
  zoomOutMs: 3000,
  resolve: null,
};

function smoothstep01(edge0, edge1, x) {
  const t = max(0, min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * ボスクリア時の浄化パーティクル演出（光の輪なし・緑系ネオン粒子がゆっくり飛んでチカチカ明滅して消える）
 */
export function playBossClearPurifyWave() {
  const liteActive = isLiteRenderActive();
  const count = liteActive ? 68 : 190;
  const cx = controls.target.x;
  const cz = controls.target.z - 1.2;

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const freqs = new Float32Array(count);
  const baseScales = new Float32Array(count);
  const velocities = [];
  const palette = [
    new THREE.Color(0x10b981),
    new THREE.Color(0x00e68a),
    new THREE.Color(0x1affd5),
    new THREE.Color(0x6ee7b7),
  ];

  for (let i = 0; i < count; i++) {
    const angle = rnd() * PI * 2;
    const radius = 0.6 + rnd() * 6.5;
    positions[i * 3] = cx + M.cos(angle) * radius;
    positions[i * 3 + 1] = 0.2 + rnd() * 2.2;
    positions[i * 3 + 2] = cz + M.sin(angle) * radius;

    const outSpd = 0.018 + rnd() * 0.052;
    const upSpd = 0.012 + rnd() * 0.036;
    velocities.push({
      vx: M.cos(angle) * outSpd + (rnd() - 0.5) * 0.015,
      vy: upSpd,
      vz: M.sin(angle) * outSpd + (rnd() - 0.5) * 0.015,
      driftPhase: rnd() * PI * 2,
    });

    const baseCol = palette[i % palette.length];
    colors[i * 3] = baseCol.r;
    colors[i * 3 + 1] = baseCol.g;
    colors[i * 3 + 2] = baseCol.b;

    phases[i] = rnd() * PI * 2;
    freqs[i] = 16 + rnd() * 28;
    baseScales[i] = 0.55 + rnd() * 0.75;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aFreq', new THREE.BufferAttribute(freqs, 1));
  geo.setAttribute('aScale', new THREE.BufferAttribute(baseScales, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uFade: { value: 1.0 },
      uBaseSize: { value: liteActive ? 22.0 : 28.0 },
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aFreq;
      attribute float aScale;
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uTime;
      uniform float uBaseSize;

      void main() {
        vColor = color;
        float s1 = sin(uTime * aFreq + aPhase);
        float s2 = sin(uTime * (aFreq * 1.73) + aPhase * 2.1);
        float raw = s1 * 0.65 + s2 * 0.35;
        // ネオンの鋭いチカチカ明滅カーブ
        vTwinkle = clamp(smoothstep(-0.35, 0.78, raw), 0.04, 1.0);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uBaseSize * aScale * (0.55 + 0.65 * vTwinkle) * (24.0 / max(1.0, -mvPosition.z));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uFade;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 7.5);
        float halo = pow(max(0.0, 1.0 - d), 2.2) * 0.75;
        float intensity = (core * 1.6 + halo) * vTwinkle * uFade;
        vec3 neonCol = mix(vColor, vec3(0.92, 1.0, 0.96), core * vTwinkle * 0.65);
        gl_FragColor = vec4(neonCol * (1.2 + vTwinkle * 1.4), clamp(intensity, 0.0, 1.0));
      }
    `,
  });

  const pointsMesh = new THREE.Points(geo, mat);
  pointsMesh.renderOrder = 140;
  scene.add(pointsMesh);

  registerTempEffect(pointsMesh, scene, () => {
    geo.dispose();
    mat.dispose();
  });

  const duration = liteActive ? 150 : 210;
  gameState.animations.push({
    age: 0,
    duration,
    update: (p) => {
      mat.uniforms.uTime.value += 0.025;
      const fadeIn = min(1, p / 0.12);
      const fadeOut = p < 0.55 ? 1.0 : M.pow(max(0, 1 - (p - 0.55) / 0.45), 1.6);
      mat.uniforms.uFade.value = fadeIn * fadeOut;

      const posArr = geo.attributes.position.array;
      const tNow = mat.uniforms.uTime.value;
      for (let i = 0; i < count; i++) {
        const v = velocities[i];
        const swayX = M.sin(tNow * 2.4 + v.driftPhase) * 0.008;
        const swayZ = M.cos(tNow * 2.1 + v.driftPhase) * 0.008;
        posArr[i * 3] += v.vx + swayX;
        posArr[i * 3 + 1] += v.vy;
        posArr[i * 3 + 2] += v.vz + swayZ;
        v.vx *= 0.992;
        v.vy *= 0.994;
        v.vz *= 0.992;
      }
      geo.attributes.position.needsUpdate = true;
    },
    onComplete: () => {
      cleanupTempEffect(pointsMesh);
    },
  });
}

/**
 * 正常化完了パーティクル拡散（5秒地点・ズームアウト移行直前にコア周囲から明滅する緑ネオン粒子が
 * ゆっくり外側へ拡散しながら、縮小中間付近までに少しずつ消えていく）
 */
function spawnBossCoreNormCompletePulse(liteActive = isLiteRenderActive()) {
  const pulseGroup = new THREE.Group();
  // bossCoreGroup の実際のワールド中心位置（bossBlackHoleGroup.position + bossCoreGroup.position）に一致させる
  const syncPulseCenterToCore = () => {
    const zoomOut = bossCoreNormState.zoomOutProgress || 0;
    const zoomEase = 0.5 - 0.5 * M.cos(PI * zoomOut);
    const coreY = -22 + (2.2 - 6.5 * zoomEase);
    const coreZ = (controls.target.z - 1.2) + (-3.5 * zoomEase);
    pulseGroup.position.set(controls.target.x, coreY, coreZ);
  };
  syncPulseCenterToCore();
  scene.add(pulseGroup);

  const ptCount = liteActive ? 46 : 120;
  const ptPositions = new Float32Array(ptCount * 3);
  const ptColors = new Float32Array(ptCount * 3);
  const ptPhases = new Float32Array(ptCount);
  const ptFreqs = new Float32Array(ptCount);
  const ptScales = new Float32Array(ptCount);
  const ptLifeSpans = new Float32Array(ptCount);
  const ptTracks = [];

  const palette = [
    new THREE.Color(0x1affd5),
    new THREE.Color(0x10b981),
    new THREE.Color(0x38bdf8),
    new THREE.Color(0x6ee7b7),
    new THREE.Color(0x34d399),
  ];

  for (let i = 0; i < ptCount; i++) {
    const ang = (i / ptCount) * PI * 2 + (rnd() - 0.5) * 0.28;
    // コア境界付近（半径10.2〜13.0）から発生し、ゆっくり外側（+5.5〜+13.5）へ放射状に拡散する
    const rStart = 10.2 + rnd() * 2.8;
    const rEnd = rStart + 5.5 + rnd() * 8.0;
    const yStart = (rnd() - 0.5) * 0.9;
    const yEnd = yStart + (0.3 + rnd() * 1.1);

    ptPositions[i * 3] = M.cos(ang) * rStart;
    ptPositions[i * 3 + 1] = yStart;
    ptPositions[i * 3 + 2] = M.sin(ang) * rStart;

    ptTracks.push({
      ang,
      rStart,
      rEnd,
      yStart,
      yEnd,
      swirl: (rnd() - 0.5) * 0.24,
      lag: rnd() * 0.14,
    });

    const col = palette[i % palette.length];
    ptColors[i * 3] = col.r;
    ptColors[i * 3 + 1] = col.g;
    ptColors[i * 3 + 2] = col.b;

    ptPhases[i] = rnd() * PI * 2;
    ptFreqs[i] = 20 + rnd() * 26;
    ptScales[i] = 0.52 + rnd() * 0.72;
    // 粒子ごとに寿命を分散させ、拡散しながら少しずつ数を減らして消える
    ptLifeSpans[i] = 0.48 + (i / ptCount) * 0.42 + rnd() * 0.10;
  }

  const ptGeo = new THREE.BufferGeometry();
  ptGeo.setAttribute('position', new THREE.BufferAttribute(ptPositions, 3));
  ptGeo.setAttribute('color', new THREE.BufferAttribute(ptColors, 3));
  ptGeo.setAttribute('aPhase', new THREE.BufferAttribute(ptPhases, 1));
  ptGeo.setAttribute('aFreq', new THREE.BufferAttribute(ptFreqs, 1));
  ptGeo.setAttribute('aScale', new THREE.BufferAttribute(ptScales, 1));
  ptGeo.setAttribute('aLifeSpan', new THREE.BufferAttribute(ptLifeSpans, 1));

  const ptMat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uBaseSize: { value: liteActive ? 21.0 : 27.0 },
    },
    vertexShader: [
      'attribute float aPhase;',
      'attribute float aFreq;',
      'attribute float aScale;',
      'attribute float aLifeSpan;',
      'varying vec3 vColor;',
      'varying float vTwinkle;',
      'varying float vLifeAlpha;',
      'uniform float uTime;',
      'uniform float uProgress;',
      'uniform float uBaseSize;',
      'void main() {',
      '  vColor = color;',
      '  float localP = uProgress / max(0.05, aLifeSpan);',
      '  if (localP >= 1.0) {',
      '    vTwinkle = 0.0;',
      '    vLifeAlpha = 0.0;',
      '    gl_PointSize = 0.0;',
      '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
      '    return;',
      '  }',
      '  float fadeIn = clamp(localP / 0.10, 0.0, 1.0);',
      '  float fadeOut = localP < 0.56 ? 1.0 : pow(max(0.0, 1.0 - (localP - 0.56) / 0.44), 1.5);',
      '  vLifeAlpha = fadeIn * fadeOut;',
      '  float s1 = sin(uTime * aFreq + aPhase);',
      '  float s2 = sin(uTime * (aFreq * 1.73) + aPhase * 2.1);',
      '  float raw = s1 * 0.65 + s2 * 0.35;',
      '  vTwinkle = clamp(smoothstep(-0.35, 0.78, raw), 0.04, 1.0);',
      '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
      '  gl_PointSize = uBaseSize * aScale * (0.55 + 0.65 * vTwinkle) * (0.45 + 0.55 * vLifeAlpha) * (26.0 / max(1.0, -mvPosition.z));',
      '  gl_Position = projectionMatrix * mvPosition;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'varying vec3 vColor;',
      'varying float vTwinkle;',
      'varying float vLifeAlpha;',
      'void main() {',
      '  if (vLifeAlpha <= 0.001) discard;',
      '  vec2 uv = gl_PointCoord - vec2(0.5);',
      '  float d = length(uv) * 2.0;',
      '  if (d > 1.0) discard;',
      '  float core = exp(-d * d * 7.5);',
      '  float halo = pow(max(0.0, 1.0 - d), 2.2) * 0.75;',
      '  float intensity = (core * 1.6 + halo) * vTwinkle * vLifeAlpha;',
      '  vec3 neonCol = mix(vColor, vec3(0.92, 1.0, 0.96), core * vTwinkle * 0.65);',
      '  gl_FragColor = vec4(neonCol * (1.2 + vTwinkle * 1.4), clamp(intensity, 0.0, 1.0));',
      '}',
    ].join('\n'),
  });

  const ptMesh = new THREE.Points(ptGeo, ptMat);
  ptMesh.renderOrder = -14;
  pulseGroup.add(ptMesh);

  registerTempEffect(pulseGroup, scene, () => {
    ptGeo.dispose();
    ptMat.dispose();
  });

  // ズームアウトの中間付近（約48%）までにゆっくり外側へ拡散しながら消滅
  const zoomOutFrames = max(48, round(((bossCoreNormState.zoomOutMs || 3000) / 1000) * 60));
  const duration = liteActive ? max(44, round(zoomOutFrames * 0.44)) : max(58, round(zoomOutFrames * 0.50));
  gameState.animations.push({
    age: 0,
    duration,
    update: (p) => {
      syncPulseCenterToCore();
      ptMat.uniforms.uTime.value += 0.028;
      ptMat.uniforms.uProgress.value = p;

      const arr = ptGeo.attributes.position.array;
      for (let i = 0; i < ptCount; i++) {
        const tr = ptTracks[i];
        const lp = max(0, min(1, (p - tr.lag) / (1 - tr.lag)));
        // ゆっくり外側へ拡散していくイージング
        const expandEase = 1 - M.pow(1 - lp, 1.75);
        const rNow = tr.rStart + (tr.rEnd - tr.rStart) * expandEase;
        const angNow = tr.ang + tr.swirl * expandEase;
        arr[i * 3] = M.cos(angNow) * rNow;
        arr[i * 3 + 1] = tr.yStart + (tr.yEnd - tr.yStart) * expandEase;
        arr[i * 3 + 2] = M.sin(angNow) * rNow;
      }
      ptGeo.attributes.position.needsUpdate = true;
    },
    onComplete: () => {
      cleanupTempEffect(pulseGroup);
    },
  });
}

const bossCoreDamageFlashState = {
  intensity: 0,
  lastUpdateMs: 0,
};

export function triggerBossCoreDamageGlow(tier = 1) {
  const clampedTier = max(1, min(4, Number(tier) || 1));
  const boost = 0.92 + (clampedTier - 1) * 0.16;
  bossCoreDamageFlashState.intensity = min(1.45, max(bossCoreDamageFlashState.intensity, boost) + (bossCoreDamageFlashState.intensity > 0.1 ? 0.14 : 0));
  bossCoreDamageFlashState.lastUpdateMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function resetBossCoreNormalizationEffect() {
  if (bossCoreNormState.resolve) {
    const fn = bossCoreNormState.resolve;
    bossCoreNormState.resolve = null;
    fn();
  }
  bossCoreNormState.active = false;
  bossCoreNormState.progress = 0;
  bossCoreNormState.zoomOutProgress = 0;
  bossCoreNormState.completionPulseFired = false;
  bossBhShaderMat.uniforms.uNormalize.value = 0;
  bossBhShaderMat.uniforms.uZoomOut.value = 0;
  bossBhShaderMat.uniforms.uDamageFlash.value = 0;
  bossCoreDamageFlashState.intensity = 0;
  bossCoreDamageFlashState.lastUpdateMs = 0;
  bossCoreGroup.visible = false;
  bossCoreGroup.position.set(0, 2.2, 0);
  bossCoreGroup.scale.setScalar(1);
  bossCoreOuterWireMat.opacity = 0;
  bossCoreInnerWireMat.opacity = 0;
  bossCoreGlowMat.uniforms.uOpacity.value = 0;
  bossCoreRing1Mat.opacity = 0;
  bossCoreRing2Mat.opacity = 0;
  bhStreakMat.opacity = 0.28;
}

/**
 * ボス撃破後に背景ブラックホールが青緑色のネオン・ワイヤーフレーム球体（正常化コア）へ変化し、
 * その後ズームアウトする演出
 * @param {number} [durationMs=5000]
 * @param {number} [zoomOutMs=3000]
 * @returns {Promise<void>}
 */
export function playBossCoreNormalizationEffect(durationMs = 5000, zoomOutMs = 3000) {
  if (bossCoreNormState.resolve) {
    const prevResolve = bossCoreNormState.resolve;
    bossCoreNormState.resolve = null;
    prevResolve();
  }
  return new Promise(resolve => {
    bossCoreNormState.active = true;
    bossCoreNormState.progress = 0;
    bossCoreNormState.zoomOutProgress = 0;
    bossCoreNormState.completionPulseFired = false;
    bossCoreNormState.startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    bossCoreNormState.durationMs = max(100, Number(durationMs) || 5000);
    bossCoreNormState.zoomOutMs = max(0, Number(zoomOutMs) || 0);
    bossCoreNormState.resolve = resolve;
  });
}

function updateBossBlackHoleBackdrop(liteActive) {
  const shouldShow = Boolean(gameState.isBossStage && gameState.currentPhase !== PHASE.TITLE && !isRewardStageActive);
  bossBlackHoleGroup.visible = shouldShow;
  if (!shouldShow) {
    if (bossCoreNormState.active || bossCoreNormState.progress > 0 || bossCoreNormState.zoomOutProgress > 0) {
      resetBossCoreNormalizationEffect();
    }
    return;
  }

  if (bossCoreNormState.active) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const elapsed = max(0, now - bossCoreNormState.startTime);
    const normP = max(0, min(1, elapsed / bossCoreNormState.durationMs));
    const zoomP = bossCoreNormState.zoomOutMs > 0
      ? max(0, min(1, (elapsed - bossCoreNormState.durationMs) / bossCoreNormState.zoomOutMs))
      : 1;
    bossCoreNormState.progress = normP;
    bossCoreNormState.zoomOutProgress = zoomP;
    if (normP >= 1 && !bossCoreNormState.completionPulseFired) {
      bossCoreNormState.completionPulseFired = true;
      spawnBossCoreNormCompletePulse(liteActive);
    }
    if (normP >= 1 && zoomP >= 1) {
      bossCoreNormState.active = false;
      const fn = bossCoreNormState.resolve;
      bossCoreNormState.resolve = null;
      fn?.();
    }
  }

  const norm = bossCoreNormState.progress;
  const zoomOut = bossCoreNormState.zoomOutProgress;
  bossBlackHoleGroup.position.set(controls.target.x, -22, controls.target.z - 1.2);
  bossBhShaderMat.uniforms.uTime.value = gameState.clock * (1.25 - norm * 0.75);
  bossBhShaderMat.uniforms.uIntensity.value = liteActive ? 0.72 : 0.84;
  bossBhShaderMat.uniforms.uNormalize.value = norm;
  bossBhShaderMat.uniforms.uZoomOut.value = zoomOut;
  if (bossCoreDamageFlashState.intensity > 0.001) {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtSec = bossCoreDamageFlashState.lastUpdateMs > 0
      ? max(0, min(0.1, (nowMs - bossCoreDamageFlashState.lastUpdateMs) / 1000))
      : 1 / 60;
    bossCoreDamageFlashState.lastUpdateMs = nowMs;
    bossCoreDamageFlashState.intensity *= M.exp(-dtSec * 3.6);
    if (bossCoreDamageFlashState.intensity < 0.002) {
      bossCoreDamageFlashState.intensity = 0;
    }
  }
  bossBhShaderMat.uniforms.uDamageFlash.value = bossCoreDamageFlashState.intensity;

  const coreAppear = smoothstep01(0.14, 0.80, norm);
  if (coreAppear > 0.005) {
    const easeOut = 1 - M.pow(1 - coreAppear, 3);
    const zoomEase = 0.5 - 0.5 * M.cos(PI * zoomOut);
    const baseScale = 0.2 + 0.8 * easeOut;
    const zoomScale = 1.0 - 0.48 * zoomEase;
    const pulse = 0.88 + 0.12 * M.sin(gameState.clock * 4.2);
    bossCoreGroup.visible = true;
    bossCoreGroup.position.set(0, 2.2 - 6.5 * zoomEase, -3.5 * zoomEase);
    bossCoreGroup.scale.setScalar(baseScale * zoomScale);
    bossCoreOuterWire.rotation.y += 0.0055;
    bossCoreOuterWire.rotation.x = 0.22 + M.sin(gameState.clock * 0.7) * 0.08;
    bossCoreInnerWire.rotation.y -= 0.0085;
    bossCoreInnerWire.rotation.z += 0.003;
    bossCoreRing1.rotation.z += 0.008;
    bossCoreRing2.rotation.z -= 0.006;

    bossCoreOuterWireMat.opacity = coreAppear * 0.92 * pulse;
    bossCoreInnerWireMat.opacity = coreAppear * 0.56 * pulse;
    bossCoreGlowMat.uniforms.uOpacity.value = coreAppear * 0.85;
    bossCoreGlowMat.uniforms.uTime.value = gameState.clock;
    bossCoreRing1Mat.opacity = smoothstep01(0.32, 0.9, norm) * 0.68 * pulse;
    bossCoreRing2Mat.opacity = smoothstep01(0.42, 0.96, norm) * 0.48 * pulse;
  } else {
    bossCoreGroup.visible = false;
  }

  const streakFade = 1 - smoothstep01(0.24, 0.88, norm);
  bhStreakMat.opacity = 0.28 * streakFade;
  bossBhStreaks.visible = !liteActive && streakFade > 0.01;
  if (!bossBhStreaks.visible) return;

  const posArr = bhStreakGeo.attributes.position.array;
  const colArr = bhStreakGeo.attributes.color.array;
  for (let i = 0; i < BH_STREAK_COUNT; i++) {
    const s = bhStreakData[i];
    s.x += s.speed;
    if (s.x - s.len > 62) {
      resetBhStreak(i, false);
    }
    const xHead = s.x;
    const xTail = s.x - s.len;
    // ブラックホール中央付近を通過する際に重力レンズ風にわずかに上下へ湾曲させる
    const warp = (xVal, zBase) => {
      const distX = abs(xVal);
      if (distX > 18 || abs(zBase) > 16) return zBase;
      const pull = M.exp(-(distX * distX) / 95) * (zBase >= 0 ? 1 : -1) * 2.1 * M.exp(-abs(zBase) / 10);
      return zBase + pull;
    };
    const zHead = warp(xHead, s.z);
    const zTail = warp(xTail, s.z);

    const pIdx = i * 6;
    posArr[pIdx] = xTail;
    posArr[pIdx + 1] = 0;
    posArr[pIdx + 2] = zTail;
    posArr[pIdx + 3] = xHead;
    posArr[pIdx + 4] = 0;
    posArr[pIdx + 5] = zHead;

    const fadeEdge = max(0, min(1, 1 - abs(xHead) / 60));
    // 盤面直下（中央付近）は暗く抑えて視認性を確保
    const distFromCenter = hypot2D(xHead, zHead);
    const centerDim = distFromCenter < 20 ? 0.28 + 0.72 * (distFromCenter / 20) : 1.0;
    const vis = fadeEdge * centerDim;
    if (norm > 0.05) {
      const tealMix = smoothstep01(0.05, 0.7, norm);
      if (s.isWarm) {
        _bhColHead.setHex(0xf6ad55).lerp(new THREE.Color(0x1affd5), tealMix).multiplyScalar(0.76 * vis);
        _bhColTail.setHex(0x63171b).lerp(new THREE.Color(0x064e3b), tealMix).multiplyScalar(0.08 * vis);
      } else {
        _bhColHead.setHex(0x9f7aea).lerp(new THREE.Color(0x38bdf8), tealMix).multiplyScalar(0.46 * vis);
        _bhColTail.setHex(0x1a1033).lerp(new THREE.Color(0x0c4a6e), tealMix).multiplyScalar(0.06 * vis);
      }
    } else if (s.isWarm) {
      _bhColHead.setHex(0xf6ad55).multiplyScalar(0.76 * vis);
      _bhColTail.setHex(0x63171b).multiplyScalar(0.08 * vis);
    } else {
      _bhColHead.setHex(0x9f7aea).multiplyScalar(0.46 * vis);
      _bhColTail.setHex(0x1a1033).multiplyScalar(0.06 * vis);
    }
    colArr[pIdx] = _bhColTail.r;
    colArr[pIdx + 1] = _bhColTail.g;
    colArr[pIdx + 2] = _bhColTail.b;
    colArr[pIdx + 3] = _bhColHead.r;
    colArr[pIdx + 4] = _bhColHead.g;
    colArr[pIdx + 5] = _bhColHead.b;
  }
  bhStreakGeo.attributes.position.needsUpdate = true;
  bhStreakGeo.attributes.color.needsUpdate = true;
}

export const uiScene = new THREE.Scene();
export const frustumSize = 20;
const aspect = window.innerWidth / window.innerHeight;
export const uiCamera = new THREE.OrthographicCamera(
  frustumSize * aspect / -2,
  frustumSize * aspect / 2,
  frustumSize / 2,
  frustumSize / -2,
  0.1,
  100
);
uiCamera.position.z = 15;
uiScene.add(new THREE.AmbientLight(0xffffff, 1.5));

export const cardGeo = new THREE.BoxGeometry(CARD_WIDTH, CARD_HEIGHT, CARD_DEPTH);
export const cardHighlightGeo = new THREE.PlaneGeometry(3.9 * CARD_SCALE_BASE, 5.7 * CARD_SCALE_BASE);
export const cardInnerGlowGeo = new THREE.PlaneGeometry(3.7 * CARD_SCALE_BASE, 5.5 * CARD_SCALE_BASE);

export function spawnParticles(pos, colorHex, count, size, speed, targetScene = scene, maxOpacity = 1.0, maxAgeBase = 80) {
  const actualCount = gameState.renderQuality === 'lite' ? Math.max(4, Math.ceil(count * 0.35)) : count;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(actualCount * 3);
  const velocities = [];
  const lifetimes = new Float32Array(actualCount);
  const spread = targetScene === scene ? 1.5 : 1.8;
  for (let i = 0; i < actualCount; i++) {
    positions[i * 3] = pos.x + (rnd() - 0.5) * spread;
    positions[i * 3 + 1] = pos.y + (rnd() - 0.5) * spread;
    positions[i * 3 + 2] = pos.z + (rnd() - 0.5) * 0.5;
    velocities.push(V3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(rnd() * speed + speed * 0.2));
    lifetimes[i] = 1.0;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aLife', new THREE.BufferAttribute(lifetimes, 1));
  const c = new THREE.Color(colorHex);
  if (targetScene === scene) c.multiplyScalar(2.5);
  const mesh = new THREE.Points(geo, new THREE.PointsMaterial({
    color: c,
    size: size * 1.5,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: maxOpacity,
    depthWrite: false
  }));
  mesh.renderOrder = 999;
  targetScene.add(mesh);
  gameState.activeParticles.push({
    mesh,
    velocities,
    age: 0,
    maxAge: maxAgeBase + rnd() * (maxAgeBase * 0.5),
    targetScene,
    maxOpacity
  });
}

export function updateParticles() {
  for (let i = gameState.activeParticles.length - 1; i >= 0; i--) {
    const p = gameState.activeParticles[i];
    const pos = p.mesh.geometry.attributes.position.array;
    const lift = p.targetScene === scene ? 0.005 : 0.003;
    p.age++;
    for (let j = 0; j < p.velocities.length; j++) {
      const v = p.velocities[j];
      pos[j * 3] += v.x;
      pos[j * 3 + 1] += v.y;
      pos[j * 3 + 2] += v.z;
      v.multiplyScalar(0.96);
      v.y += lift;
    }
    p.mesh.geometry.attributes.position.needsUpdate = true;
    p.mesh.material.opacity = p.maxOpacity * (1 - p.age / p.maxAge);
    if (p.age >= p.maxAge) {
      p.targetScene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
      gameState.activeParticles.splice(i, 1);
    }
  }
  updateTwinkleParticles();
}

const activeTwinkleParticles = [];

function spawnTwinkleParticlesFromSamples(samples, colorHex, size, opts = {}) {
  if (!samples || samples.length === 0) return;
  const actualCount = samples.length;
  const lite = isLiteRenderActive();
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(actualCount * 3);
  const seeds = new Float32Array(actualCount);
  const sizes = new Float32Array(actualCount);
  const velocities = [];

  for (let i = 0; i < actualCount; i++) {
    const s = samples[i];
    positions[i * 3] = s.x;
    positions[i * 3 + 1] = s.y;
    positions[i * 3 + 2] = s.z;
    seeds[i] = rnd();
    sizes[i] = 0.65 + rnd() * 0.7;
    velocities.push(V3(s.vx, s.vy, s.vz));
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const dpr = typeof window !== 'undefined' ? min(window.devicePixelRatio || 1, 2) : 1;
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uProgress: { value: 0.0 },
      uTime: { value: gameState.clock || 0.0 },
      uBaseSize: { value: size * (lite ? 2450.0 : 2150.0) * dpr },
      uDpr: { value: dpr },
      uMaxOpacity: { value: opts.maxOpacity ?? 0.98 },
      uBrightness: { value: opts.brightness ?? 1.85 },
    },
    vertexShader: `
      attribute float aSeed;
      attribute float aSize;
      varying float vSeed;
      uniform float uTime;
      uniform float uBaseSize;
      uniform float uDpr;
      uniform float uProgress;
      void main() {
        vSeed = aSeed;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float pulse = 0.62 + 0.72 * pow(0.5 + 0.5 * sin(uTime * 19.0 + aSeed * 43.0), 3.0);
        float shrink = mix(1.0, 0.34, uProgress);
        gl_PointSize = clamp(uBaseSize * aSize * pulse * shrink / max(1.0, -mvPosition.z), 2.2 * uDpr, 15.0 * uDpr);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying float vSeed;
      uniform vec3 uColor;
      uniform float uProgress;
      uniform float uTime;
      uniform float uMaxOpacity;
      uniform float uBrightness;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = exp(-d * 11.5);
        float crossRay = (exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 7.5))
                       + (exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 7.5));
        float shape = clamp(core * 1.2 + crossRay * 0.72, 0.0, 1.0);
        float twinkleWave = pow(0.5 + 0.5 * sin(uTime * (16.0 + vSeed * 15.0) + vSeed * 62.83), 2.6);
        float twinkle = mix(0.16, 1.2, twinkleWave);
        float fadeIn = smoothstep(0.0, 0.08, uProgress);
        float fadeOut = smoothstep(1.0, 0.30, uProgress);
        float alpha = shape * twinkle * fadeIn * fadeOut * uMaxOpacity;
        vec3 col = mix(uColor, vec3(1.0), core * 0.62) * uBrightness;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }
    `,
  });

  const mesh = new THREE.Points(geo, mat);
  mesh.renderOrder = opts.renderOrder ?? 110;
  scene.add(mesh);

  const entry = {
    mesh,
    velocities,
    age: 0,
    maxAge: opts.maxAge ?? 50,
    gravity: opts.gravity ?? -0.002,
    drag: opts.drag ?? 0.95,
  };
  activeTwinkleParticles.push(entry);
  registerTempEffect(mesh, scene, () => {
    const idx = activeTwinkleParticles.indexOf(entry);
    if (idx !== -1) activeTwinkleParticles.splice(idx, 1);
    geo.dispose();
    mat.dispose();
  });
}

function spawnSupplyTwinkleParticles(pos, colorHex, count, size, speed, opts = {}) {
  const lite = isLiteRenderActive();
  const actualCount = lite ? max(5, M.ceil(count * 0.45)) : count;
  const spread = opts.spread ?? 0.4;
  const radialOut = opts.radialOut ?? 0;
  const minRadius = opts.minRadius ?? 0;
  const samples = [];

  for (let i = 0; i < actualCount; i++) {
    const ang = rnd() * PI * 2;
    const rad = minRadius + rnd() * spread;
    const dx = M.cos(ang);
    const dz = M.sin(ang);
    const px = pos.x + (minRadius > 0 || radialOut > 0 ? dx * rad : (rnd() - 0.5) * spread);
    const py = pos.y + (rnd() - 0.5) * 0.25;
    const pz = pos.z + (minRadius > 0 || radialOut > 0 ? dz * rad : (rnd() - 0.5) * spread);
    const vx = (radialOut > 0 ? dx * speed * radialOut * (0.65 + rnd() * 0.7) : 0) + (rnd() - 0.5) * speed * 1.15;
    const vy = (opts.upwardBias ?? 0.045) + rnd() * speed * (opts.vyScale ?? 1.35);
    const vz = (radialOut > 0 ? dz * speed * radialOut * (0.65 + rnd() * 0.7) : 0) + (rnd() - 0.5) * speed * 1.15;
    samples.push({ x: px, y: py, z: pz, vx, vy, vz });
  }
  spawnTwinkleParticlesFromSamples(samples, colorHex, size, opts);
}

function spawnEdgeTwinkleParticles(worldVertices, colorHex, countPerEdge, size, speed, opts = {}) {
  if (!worldVertices || worldVertices.length < 2) return;
  const lite = isLiteRenderActive();
  const actualPerEdge = lite ? max(3, M.ceil(countPerEdge * 0.45)) : countPerEdge;
  const cx = worldVertices.reduce((s, v) => s + v.x, 0) / worldVertices.length;
  const cz = worldVertices.reduce((s, v) => s + v.z, 0) / worldVertices.length;
  const samples = [];

  for (let e = 0; e < worldVertices.length; e++) {
    const v0 = worldVertices[e];
    const v1 = worldVertices[(e + 1) % worldVertices.length];
    const ex = v1.x - v0.x;
    const ez = v1.z - v0.z;
    const len = hypot2D(ex, ez) || 1;
    let nx = -ez / len;
    let nz = ex / len;
    const mx = (v0.x + v1.x) * 0.5;
    const mz = (v0.z + v1.z) * 0.5;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    for (let k = 0; k < actualPerEdge; k++) {
      const t = rnd();
      const px = v0.x + ex * t + (rnd() - 0.5) * 0.10;
      const py = 0.12 + rnd() * 0.16;
      const pz = v0.z + ez * t + (rnd() - 0.5) * 0.10;
      const outSpd = (0.35 + rnd() * 0.85) * speed;
      const vx = nx * outSpd + (rnd() - 0.5) * speed * 0.45;
      const vy = (opts.upwardBias ?? 0.025) + rnd() * speed * (opts.vyScale ?? 0.85);
      const vz = nz * outSpd + (rnd() - 0.5) * speed * 0.45;
      samples.push({ x: px, y: py, z: pz, vx, vy, vz });
    }
  }
  spawnTwinkleParticlesFromSamples(samples, colorHex, size, opts);
}

function updateTwinkleParticles() {
  const ts = bossComboTuning.timeScale;
  for (let i = activeTwinkleParticles.length - 1; i >= 0; i--) {
    const pt = activeTwinkleParticles[i];
    const pos = pt.mesh.geometry.attributes.position.array;
    pt.age += ts;
    const dragFactor = ts === 1 ? pt.drag : M.pow(pt.drag, ts);
    const gravStep = pt.gravity * ts;
    for (let j = 0; j < pt.velocities.length; j++) {
      const v = pt.velocities[j];
      pos[j * 3] += v.x * ts;
      pos[j * 3 + 1] += v.y * ts;
      pos[j * 3 + 2] += v.z * ts;
      v.multiplyScalar(dragFactor);
      v.y += gravStep;
    }
    pt.mesh.geometry.attributes.position.needsUpdate = true;
    pt.mesh.material.uniforms.uProgress.value = min(1, pt.age / pt.maxAge);
    pt.mesh.material.uniforms.uTime.value = gameState.clock || 0;
    if (pt.age >= pt.maxAge) {
      cleanupTempEffect(pt.mesh);
    }
  }
}

let lastAnimTime = 0;

export function updateAnimations() {
  const now = performance.now();
  const dt = lastAnimTime ? min((now - lastAnimTime) / 1000, 0.05) : (1 / 60);
  const ts = bossComboTuning.timeScale;
  lastAnimTime = now;
  for (let i = gameState.animations.length - 1; i >= 0; i--) {
    const a = gameState.animations[i];
    let p;
    if (a.useRealTime) {
      const scaledDt = dt * ts;
      a.elapsed = (a.elapsed || 0) + scaledDt;
      p = min(a.elapsed / a.durationSec, 1.0);
      a.update(p, a.elapsed, scaledDt);
    } else {
      a.age += ts;
      p = min(a.age / a.duration, 1.0);
      a.update(p);
    }
    if (p >= 1.0) {
      a.onComplete?.();
      gameState.animations.splice(i, 1);
    }
  }
}

export function registerTempEffect(obj, parentScene, disposeFn = null, meta = null) {
  const entry = { obj, parentScene, disposeFn, isClearEffect: Boolean(meta?.isClearEffect) };
  gameState.tempEffectObjects.push(entry);
  return entry;
}

export function cleanupTempEffect(obj) {
  const idx = gameState.tempEffectObjects.findIndex(e => e.obj === obj);
  if (idx === -1) return;
  const [entry] = gameState.tempEffectObjects.splice(idx, 1);
  entry.parentScene?.remove(entry.obj);
  entry.disposeFn?.();
}

export function clearAllTempEffects(options = {}) {
  const preserveClearEffects = Boolean(options?.preserveClearEffects);
  clearPredictionGhost();
  clearGeometricMoveHighlight();
  if (!preserveClearEffects) clearTutorialGuide();
  const keptTempEntries = [];
  while (gameState.tempEffectObjects.length > 0) {
    const entry = gameState.tempEffectObjects.pop();
    if (preserveClearEffects && entry.isClearEffect) {
      keptTempEntries.push(entry);
      continue;
    }
    entry.parentScene?.remove(entry.obj);
    entry.disposeFn?.();
  }
  if (keptTempEntries.length > 0) {
    gameState.tempEffectObjects.push(...keptTempEntries.reverse());
  }
  if (typeof gameState.activeParticles !== 'undefined') {
    while (gameState.activeParticles.length > 0) {
      const p = gameState.activeParticles.pop();
      p.targetScene?.remove(p.mesh);
      p.mesh?.geometry?.dispose();
      p.mesh?.material?.dispose();
    }
  }
  activeTwinkleParticles.length = 0;
  activeRewardOrbs.length = 0;
  activeRewardOrbParticles.length = 0;
  activeRewardOrbRings.length = 0;
  if (rewardOrbCanvas) {
    const ctx = rewardOrbCanvas.getContext('2d');
    ctx?.setTransform(1, 0, 0, 1, 0, 0);
    ctx?.clearRect(0, 0, rewardOrbCanvas.width, rewardOrbCanvas.height);
    rewardOrbCanvas.style.display = 'none';
  }
  if (rewardOrbRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rewardOrbRafId);
  }
  rewardOrbRafId = null;
  rewardOrbLastTime = 0;
  cancelAllBossDamageBeams();
}

export function animateShake(mesh, onComplete) {
  const orig = mesh.position.clone();
  gameState.animations.push({
    age: 0,
    duration: 15,
    update: p => {
      const d = 1 - p;
      mesh.position.x = orig.x + (rnd() - 0.5) * 0.4 * d;
      mesh.position.z = orig.z + (rnd() - 0.5) * 0.4 * d;
    },
    onComplete: () => {
      mesh.position.copy(orig);
      onComplete?.();
    }
  });
}

export function disposeCardResources(cardMesh) {
  cardMesh.userData.cardMat?.map?.dispose();
  cardMesh.userData.cardMat?.dispose();
  cardMesh.userData.highlight?.material?.dispose();
  cardMesh.userData.innerGlow?.material?.dispose();
}

export function animateCardConsume(cardMesh, onComplete) {
  playSound();
  if (gameState.active3dKw?.mesh === cardMesh) hideKwTooltip();
  cardMesh.userData.highlight.material.color.setHex(0xffffff);
  cardMesh.userData.highlight.material.opacity = 1.0;
  cardMesh.material.transparent = true;
  cardMesh.renderOrder = 500;
  registerTempEffect(cardMesh, uiScene, () => disposeCardResources(cardMesh));
  const startPos = cardMesh.position.clone();
  const endPos = V3(0, 0, 5);
  spawnParticles(startPos, 0xffffff, 28, 0.16, 0.11, uiScene, 0.55, 45);
  let midParticleSpawned = false;
  gameState.animations.push({
    age: 0,
    duration: 26,
    update: p => {
      const ease = 1 - M.pow(1 - p, 3);
      const fade = 1 - M.pow(p, 1.5);
      cardMesh.position.lerpVectors(startPos, endPos, ease);
      cardMesh.rotation.x += 0.2;
      cardMesh.rotation.y += 0.3;
      cardMesh.rotation.z += 0.1;
      cardMesh.material.color.setScalar(CARD_BRIGHTNESS + p * 2.5);
      cardMesh.material.opacity = fade;
      cardMesh.userData.highlight.material.opacity = fade * 0.9;
      cardMesh.userData.innerGlow.material.opacity = fade * 0.4;
      if (!midParticleSpawned && p >= 0.35) {
        midParticleSpawned = true;
        spawnParticles(cardMesh.position, 0xffffff, 14, 0.12, 0.08, uiScene, 0.4, 35);
      }
    },
    onComplete: () => {
      cleanupTempEffect(cardMesh);
      onComplete?.();
    }
  });
}

export function animateCardDestroy(cardMesh, onComplete = null) {
  playDestroySound();
  uiScene.remove(cardMesh);
  if (gameState.active3dKw?.mesh === cardMesh) hideKwTooltip();
  const pos = cardMesh.position.clone();
  const rot = cardMesh.rotation.clone();
  const scl = cardMesh.scale.clone();
  const srcCanvas = cardMesh.userData.cardMat?.map?.image;
  const w = 160, h = 240;
  const erodeCanvas = document.createElement('canvas');
  erodeCanvas.width = w;
  erodeCanvas.height = h;
  const eCtx = erodeCanvas.getContext('2d', { willReadFrequently: true });
  if (srcCanvas) {
    eCtx.drawImage(srcCanvas, 0, 0, w, h);
  } else {
    eCtx.fillStyle = '#38bdf8';
    eCtx.fillRect(0, 0, w, h);
  }
  const imgData = eCtx.getImageData(0, 0, w, h);
  const pixels = imgData.data;
  const thresholds = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = Math.abs(x / w - 0.5) * 2;
      thresholds[y * w + x] = ny * 0.65 + (1 - nx) * 0.1 + Math.random() * 0.25;
    }
  }
  const erodeTex = new THREE.CanvasTexture(erodeCanvas);
  erodeTex.colorSpace = THREE.SRGBColorSpace;
  const dummyMat = new THREE.MeshBasicMaterial({ map: erodeTex, transparent: true, depthWrite: false });
  const dummy = new THREE.Mesh(cardGeo, dummyMat);
  dummy.position.copy(pos);
  dummy.rotation.copy(rot);
  dummy.scale.copy(scl);
  dummy.renderOrder = 600;
  uiScene.add(dummy);
  const cols = 18, rows = 27;
  const pCount = cols * rows;
  const pPos = new Float32Array(pCount * 3);
  const pCol = new Float32Array(pCount * 3);
  const pVel = [];
  const pDelay = new Float32Array(pCount);
  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const u = (c + 0.5) / cols;
      const v = (r + 0.5) / rows;
      const px = Math.floor(u * (w - 1));
      const py = Math.floor(v * (h - 1));
      const pIdx = (py * w + px) * 4;
      const cr = pixels[pIdx] / 255;
      const cg = pixels[pIdx + 1] / 255;
      const cb = pixels[pIdx + 2] / 255;
      pCol[idx * 3] = cr * 0.75 + 0.25;
      pCol[idx * 3 + 1] = cg * 0.75 + 0.22;
      pCol[idx * 3 + 2] = cb * 0.75 + 0.25;
      const localPt = V3((u - 0.5) * CARD_WIDTH * scl.x, (0.5 - v) * CARD_HEIGHT * scl.y, 0.05).applyEuler(rot).add(pos);
      pPos[idx * 3] = localPt.x;
      pPos[idx * 3 + 1] = localPt.y;
      pPos[idx * 3 + 2] = localPt.z;
      pVel.push(V3(0.025 + Math.random() * 0.055, 0.015 + Math.random() * 0.045, (Math.random() - 0.5) * 0.02));
      pDelay[idx] = thresholds[py * w + px] * 0.65;
      idx++;
    }
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.22,
    vertexColors: true,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const dustPoints = new THREE.Points(pGeo, pMat);
  dustPoints.renderOrder = 601;
  uiScene.add(dustPoints);
  registerTempEffect(dummy, uiScene, () => {
    dummy.material.dispose();
    erodeTex.dispose();
  });
  registerTempEffect(dustPoints, uiScene, () => {
    pGeo.dispose();
    pMat.dispose();
  });
  disposeCardResources(cardMesh);
  const totalDuration = 32;
  gameState.animations.push({
    age: 0,
    duration: totalDuration,
    update: p => {
      const erodeProgress = p * 1.35;
      for (let i = 0; i < w * h; i++) {
        if (thresholds[i] < erodeProgress) {
          const alphaIdx = i * 4 + 3;
          pixels[alphaIdx] = Math.max(0, pixels[alphaIdx] - 48);
        }
      }
      eCtx.putImageData(imgData, 0, 0);
      erodeTex.needsUpdate = true;
      dummy.position.x = pos.x + (Math.random() - 0.5) * 0.05 * (1 - p);
      dummy.position.y = pos.y + p * 0.35;
      const posArr = pGeo.attributes.position.array;
      for (let i = 0; i < pCount; i++) {
        if (p >= pDelay[i]) {
          const v = pVel[i];
          const swirl = Math.sin(p * 14 + i * 0.7) * 0.012;
          posArr[i * 3] += v.x;
          posArr[i * 3 + 1] += v.y + swirl;
          posArr[i * 3 + 2] += v.z;
          v.x *= 1.015;
        }
      }
      pGeo.attributes.position.needsUpdate = true;
      pMat.opacity = p < 0.55 ? 0.95 : Math.max(0, 1 - (p - 0.55) / 0.45);
    },
    onComplete: () => {
      cleanupTempEffect(dummy);
      cleanupTempEffect(dustPoints);
      onComplete?.();
    }
  });
}

export function animateDiscard(cardMesh) {
  playSound();
  spawnFlyToDiscardEffect(cardMesh.position);
  uiScene.remove(cardMesh);
  if (gameState.active3dKw?.mesh === cardMesh) hideKwTooltip();
  const dummy = cardMesh.clone();
  dummy.material = cardMesh.material.clone();
  dummy.material.transparent = true;
  uiScene.add(dummy);
  registerTempEffect(dummy, uiScene, () => {
    dummy.material.dispose();
    disposeCardResources(cardMesh);
  });
  gameState.animations.push({
    age: 0,
    duration: 30,
    update: p => {
      dummy.position.y -= 0.8 * p;
      dummy.rotation.z += 0.2;
      dummy.rotation.x += 0.15;
      dummy.material.opacity = 1 - p;
    },
    onComplete: () => {
      cleanupTempEffect(dummy);
    }
  });
}

export function getElementUiWorldPos(el, z = 8) {
  const rect = el.getBoundingClientRect();
  const ndcX = ((rect.left + rect.width * 0.5) / window.innerWidth) * 2 - 1;
  const ndcY = - ((rect.top + rect.height * 0.5) / window.innerHeight) * 2 + 1;
  return V3(ndcX * (uiCamera.right - uiCamera.left) * 0.5, ndcY * (uiCamera.top - uiCamera.bottom) * 0.5, z);
}

export function triggerPillFlash(btn, className) {
  btn.classList.remove(className);
  void btn.offsetWidth;
  btn.classList.add(className);
}

function isElementVisibleForUiEffect(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function uiWorldPosToScreenPx(pos) {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const ndcX = pos.x / ((uiCamera.right - uiCamera.left) * 0.5);
  const ndcY = pos.y / ((uiCamera.top - uiCamera.bottom) * 0.5);
  return {
    x: (ndcX + 1) * 0.5 * vw,
    y: (1 - ndcY) * 0.5 * vh,
  };
}

function boardWorldPosToScreenPx(worldPos) {
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const proj = worldPos.clone().project(camera);
  return {
    x: (proj.x + 1) * 0.5 * vw,
    y: (1 - proj.y) * 0.5 * vh,
  };
}

/**
 * エナジー表示パネル（#energy-hud）周囲に明るい白いネオン粒子バーストを発生させる
 * （状態異常混入演出と同じ 2D 加算オーバーレイキャンバスを使用）
 * @param {Element|null} [hudEl=null]
 */
export function spawnEnergyGainBurst(hudEl = null) {
  if (gameState.isTutorialMode || gameState.currentPhase === PHASE.TITLE) return;
  const hud = hudEl || $('energy-hud');
  if (!isElementVisibleForUiEffect(hud)) return;
  if (typeof requestAnimationFrame !== 'function' || !ensureRewardOrbOverlayCanvas()) return;
  const rect = hud.getBoundingClientRect();
  const cx = rect.left + rect.width * 0.5;
  const cy = rect.top + rect.height * 0.5;
  const isLite = isLiteRenderActive();
  pushRewardOrbParticles(cx, cy, '255, 255, 255', isLite ? 10 : 18, 3.0, 5.8, 380);
  activeRewardOrbRings.push({ x: cx, y: cy, rgb: '255, 255, 255', ageMs: 0, maxAgeMs: 260 });
  if (rewardOrbRafId === null) {
    rewardOrbLastTime = 0;
    rewardOrbRafId = requestAnimationFrame(tickRewardOrbOverlay);
  }
}

/**
 * エナジー回復時に、発生源（カード位置／スキル枠／3D盤面座標）から
 * 状態異常混入エフェクトと同等の明るく存在感のある白いネオン光球・粒子が
 * エナジー表示パネル（#energy-hud）へ飛ぶ演出を再生する
 * @param {{
 *   startPos?: THREE.Vector3|null,
 *   worldPos?: THREE.Vector3|null,
 *   sourceEl?: Element|null,
 *   skillId?: number|null,
 *   amount?: number,
 * }} [options]
 */
export function spawnEnergyRecoveryParticles({
  startPos = null,
  worldPos = null,
  sourceEl = null,
  skillId = null,
  amount = 1,
} = {}) {
  if (gameState.isTutorialMode || gameState.currentPhase === PHASE.TITLE) return;
  const hud = $('energy-hud');
  if (!isElementVisibleForUiEffect(hud)) return;
  if (typeof requestAnimationFrame !== 'function' || !ensureRewardOrbOverlayCanvas()) {
    triggerPillFlash(hud, 'energy-gain-neon');
    return;
  }

  let startPx = null;
  if (startPos && typeof startPos.x === 'number') {
    startPx = uiWorldPosToScreenPx(startPos);
  } else if (isElementVisibleForUiEffect(sourceEl)) {
    const sr = sourceEl.getBoundingClientRect();
    startPx = { x: sr.left + sr.width * 0.5, y: sr.top + sr.height * 0.5 };
  } else if (skillId !== null && skillId !== undefined && typeof document !== 'undefined') {
    const pill = document.querySelector(`.skill-slot-pill[data-skill-id="${skillId}"]`);
    if (isElementVisibleForUiEffect(pill)) {
      const pr = pill.getBoundingClientRect();
      startPx = { x: pr.left + pr.width * 0.5, y: pr.top + pr.height * 0.5 };
    }
  }
  if (!startPx && worldPos && typeof worldPos.x === 'number') {
    startPx = boardWorldPosToScreenPx(worldPos);
  }
  if (!startPx) {
    startPx = {
      x: (window.innerWidth || 1280) * 0.5,
      y: (window.innerHeight || 720) * 0.54,
    };
  }

  const endRect = hud.getBoundingClientRect();
  const endX = endRect.left + endRect.width * 0.5;
  const endY = endRect.top + endRect.height * 0.5;
  const isLite = isLiteRenderActive();
  const orbCount = max(1, min(3, Math.round(Number(amount) || 1)));
  const dx = endX - startPx.x;
  const baseTime = performance.now();

  const launchOrb = (idx) => {
    const spreadX = (idx - (orbCount - 1) * 0.5) * 48;
    const ctrlOffsetX = (dx >= 0 ? 1 : -1) * min(140, max(52, abs(dx) * 0.24)) + spreadX;
    const ctrlOffsetY = -min(95, max(36, (window.innerHeight || 720) * 0.08)) + (rnd() - 0.5) * 32;
    pushRewardOrbParticles(startPx.x, startPx.y, '255, 255, 255', isLite ? 8 : 16, 2.6, 5.5, 360);
    activeRewardOrbs.push({
      startX: startPx.x,
      startY: startPx.y,
      fallbackEndX: endX,
      fallbackEndY: endY,
      ctrlOffsetX,
      ctrlOffsetY,
      targetBtn: hud,
      flashClass: 'energy-gain-neon',
      rgb: '255, 255, 255',
      startTime: baseTime + idx * 75,
      lastTrailAt: 0,
      durationMs: 460,
      startScale: 0.92,
      scaleDelta: -0.32,
      trailCount: isLite ? 2 : 4,
      onArrive: null,
    });
  };

  for (let i = 0; i < orbCount; i++) {
    launchOrb(i);
  }
  if (rewardOrbRafId === null) {
    rewardOrbLastTime = 0;
    rewardOrbRafId = requestAnimationFrame(tickRewardOrbOverlay);
  }
}

export function launchBezierOrbEffect({
  startPos,
  getEndPos,
  ctrlOffsetX = 0,
  ctrlOffsetY = 1.0,
  colorHex = 0x00ffff,
  duration = 28,
  startScale = 1.0,
  scaleDelta = -0.45,
  trailCount = 4,
  trailSize = 0.11,
  trailSpeed = 0.03,
  shouldAbort = null,
  onArrive = null
}) {
  const orbMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), orbMat);
  orb.position.copy(startPos);
  orb.renderOrder = 700;
  uiScene.add(orb);
  registerTempEffect(orb, uiScene, () => {
    orb.geometry.dispose();
    orbMat.dispose();
  });
  let trailTick = 0;
  gameState.animations.push({
    age: 0,
    duration,
    update: p => {
      if (shouldAbort?.()) return;
      const endPos = getEndPos();
      const ctrlX = (startPos.x + endPos.x) * 0.5 + ctrlOffsetX;
      const ctrlY = (startPos.y + endPos.y) * 0.5 + ctrlOffsetY;
      const t = p * p * (3 - 2 * p);
      const inv = 1 - t;
      orb.position.set(
        inv * inv * startPos.x + 2 * inv * t * ctrlX + t * t * endPos.x,
        inv * inv * startPos.y + 2 * inv * t * ctrlY + t * t * endPos.y,
        8
      );
      orb.scale.setScalar(startScale + p * scaleDelta);
      if (++trailTick % 2 === 0) {
        spawnParticles(orb.position, colorHex, trailCount, trailSize, trailSpeed, uiScene, 0.78, 22);
      }
    },
    onComplete: () => {
      cleanupTempEffect(orb);
      if (!shouldAbort?.()) onArrive?.();
    }
  });
}

export function spawnFlyToDiscardEffect(startUiPos = null, colorHex = 0xff9ff3) {
  const btn = $('discard-view-btn');
  if (!btn || gameState.currentPhase === PHASE.TITLE) return;
  const endPos = getElementUiWorldPos(btn, 8);
  const startPos = startUiPos ? startUiPos.clone().setZ(8) : V3(0, -frustumSize * 0.15, 8);
  launchBezierOrbEffect({
    startPos,
    getEndPos: () => endPos,
    ctrlOffsetX: endPos.x >= startPos.x ? 2.2 : -2.2,
    ctrlOffsetY: 1.0,
    colorHex,
    duration: 32,
    startScale: 1.0,
    scaleDelta: -0.45,
    trailCount: 4,
    trailSize: 0.11,
    trailSpeed: 0.03,
    onArrive: () => {
      spawnParticles(endPos, 0xffffff, 14, 0.14, 0.07, uiScene, 0.9, 26);
      triggerPillFlash(btn, 'discard-receive-flash');
    }
  });
}

export function spawnDrawFromDeckEffect(cardMesh, delayFrames = 0) {
  const btn = $('deck-view-btn');
  if (!btn || gameState.currentPhase === PHASE.TITLE) {
    cardMesh.userData.isDrawing = false;
    cardMesh.visible = true;
    return;
  }
  cardMesh.userData.isDrawing = true;
  cardMesh.visible = false;
  cardMesh.scale.set(0.05, 0.05, 0.05);
  const startPos = getElementUiWorldPos(btn, 8);
  const themeHex = new THREE.Color(cardMesh.userData.themeColor || '#00ffff').getHex();
  const launchOrb = () => {
    if (!gameState.handCards.includes(cardMesh)) return;
    triggerPillFlash(btn, 'deck-draw-flash');
    spawnParticles(startPos, 0x00ffff, 10, 0.13, 0.06, uiScene, 0.85, 22);
    launchBezierOrbEffect({
      startPos,
      getEndPos: () => V3(cardMesh.userData.basePos.x, cardMesh.userData.basePos.y, 8),
      ctrlOffsetX: (rnd() - 0.5) * 4.5,
      ctrlOffsetY: 1.8,
      colorHex: themeHex,
      duration: 24,
      startScale: 1.1,
      scaleDelta: -0.3,
      trailCount: 5,
      trailSize: 0.12,
      trailSpeed: 0.035,
      shouldAbort: () => !gameState.handCards.includes(cardMesh),
      onArrive: () => {
        const bp = cardMesh.userData.basePos;
        const landPos = V3(bp.x, bp.y, bp.z + 0.5);
        spawnParticles(landPos, themeHex, 26, 0.16, 0.11, uiScene, 0.9, 32);
        spawnParticles(landPos, 0xffffff, 12, 0.12, 0.08, uiScene, 0.85, 24);
        playSound();
        cardMesh.position.set(bp.x, bp.y - 0.6, bp.z);
        cardMesh.rotation.set(0.25, 0.35, 0);
        cardMesh.visible = true;
        cardMesh.userData.isDrawing = false;
        cardMesh.userData.innerGlow.material.color.setHex(themeHex);
        cardMesh.userData.innerGlow.material.opacity = 0.85;
      }
    });
  };
  if (delayFrames <= 0) launchOrb();
  else gameState.animations.push({
    age: 0,
    duration: delayFrames,
    update: () => {},
    onComplete: launchOrb
  });
}

let rewardOrbCanvas = null;
let rewardOrbRafId = null;
let rewardOrbLastTime = 0;
const activeRewardOrbs = [];
const activeRewardOrbParticles = [];
const activeRewardOrbRings = [];

function ensureRewardOrbOverlayCanvas() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  if (!rewardOrbCanvas || !rewardOrbCanvas.isConnected) {
    rewardOrbCanvas = document.getElementById('reward-orb-overlay-canvas');
    if (!rewardOrbCanvas) {
      rewardOrbCanvas = document.createElement('canvas');
      rewardOrbCanvas.id = 'reward-orb-overlay-canvas';
      Object.assign(rewardOrbCanvas.style, {
        position: 'fixed',
        inset: '0',
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: '495',
        display: 'none',
      });
      document.body?.appendChild(rewardOrbCanvas);
    }
  }
  const dpr = isLiteRenderActive() ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(window.innerWidth * dpr));
  const h = Math.max(1, Math.floor(window.innerHeight * dpr));
  if (rewardOrbCanvas.width !== w || rewardOrbCanvas.height !== h) {
    rewardOrbCanvas.width = w;
    rewardOrbCanvas.height = h;
  }
  rewardOrbCanvas.style.display = 'block';
  return { canvas: rewardOrbCanvas, dpr };
}

function pushRewardOrbParticles(x, y, rgbStr, count, speedPx, sizePx, maxAgeMs = 360) {
  for (let i = 0; i < count; i++) {
    const angle = rnd() * PI * 2;
    const spd = (0.35 + rnd() * 0.85) * speedPx;
    activeRewardOrbParticles.push({
      x: x + (rnd() - 0.5) * 10,
      y: y + (rnd() - 0.5) * 10,
      vx: M.cos(angle) * spd,
      vy: M.sin(angle) * spd - 0.15,
      size: sizePx * (0.7 + rnd() * 0.65),
      rgb: rgbStr,
      ageMs: 0,
      maxAgeMs: maxAgeMs * (0.8 + rnd() * 0.45),
    });
  }
}

function tickRewardOrbOverlay(now) {
  const overlay = ensureRewardOrbOverlayCanvas();
  if (!overlay) {
    rewardOrbRafId = null;
    return;
  }
  const { canvas, dpr } = overlay;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    rewardOrbRafId = null;
    return;
  }
  const dtMs = rewardOrbLastTime ? min(48, max(1, now - rewardOrbLastTime)) : 16.67;
  rewardOrbLastTime = now;
  const dtFrames = dtMs / 16.67;
  const damp = M.pow(0.96, dtFrames);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(dpr, dpr);
  ctx.globalCompositeOperation = 'lighter';

  for (let i = activeRewardOrbs.length - 1; i >= 0; i--) {
    const orb = activeRewardOrbs[i];
    if (now < orb.startTime) continue;
    const p = min(1, (now - orb.startTime) / orb.durationMs);
    const t = p * p * (3 - 2 * p);
    const inv = 1 - t;
    const rect = orb.targetBtn?.getBoundingClientRect?.();
    const endX = (rect && rect.width > 0) ? (rect.left + rect.width * 0.5) : orb.fallbackEndX;
    const endY = (rect && rect.height > 0) ? (rect.top + rect.height * 0.5) : orb.fallbackEndY;
    const ctrlX = (orb.startX + endX) * 0.5 + orb.ctrlOffsetX;
    const ctrlY = (orb.startY + endY) * 0.5 + orb.ctrlOffsetY;
    const x = inv * inv * orb.startX + 2 * inv * t * ctrlX + t * t * endX;
    const y = inv * inv * orb.startY + 2 * inv * t * ctrlY + t * t * endY;
    const scale = orb.startScale + p * orb.scaleDelta;

    if (now - orb.lastTrailAt >= 32) {
      orb.lastTrailAt = now;
      pushRewardOrbParticles(x, y, orb.rgb, orb.trailCount, 1.4, 5.5 * scale, 360);
    }

    const outerR = 38 * scale;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, outerR);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.24, `rgba(${orb.rgb}, 0.92)`);
    grad.addColorStop(0.58, `rgba(${orb.rgb}, 0.34)`);
    grad.addColorStop(1, `rgba(${orb.rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, outerR, 0, PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(x, y, 6.5 * scale, 0, PI * 2);
    ctx.fill();

    if (p >= 1) {
      activeRewardOrbs.splice(i, 1);
      pushRewardOrbParticles(endX, endY, '255, 255, 255', 14, 2.8, 6.2, 420);
      pushRewardOrbParticles(endX, endY, orb.rgb, 12, 2.4, 6.8, 440);
      activeRewardOrbRings.push({ x: endX, y: endY, rgb: orb.rgb, ageMs: 0, maxAgeMs: 280 });
      if (orb.targetBtn) triggerPillFlash(orb.targetBtn, orb.flashClass || 'deck-draw-flash');
      orb.onArrive?.();
    }
  }

  for (let i = activeRewardOrbParticles.length - 1; i >= 0; i--) {
    const pt = activeRewardOrbParticles[i];
    pt.ageMs += dtMs;
    if (pt.ageMs >= pt.maxAgeMs) {
      activeRewardOrbParticles.splice(i, 1);
      continue;
    }
    pt.x += pt.vx * dtFrames;
    pt.y += pt.vy * dtFrames;
    pt.vx *= damp;
    pt.vy = pt.vy * damp - 0.04 * dtFrames;
    const alpha = max(0, 1 - pt.ageMs / pt.maxAgeMs) * 0.85;
    const r = pt.size * (0.55 + 0.45 * (1 - pt.ageMs / pt.maxAgeMs));
    const pGrad = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r * 2);
    pGrad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    pGrad.addColorStop(0.45, `rgba(${pt.rgb}, ${alpha * 0.9})`);
    pGrad.addColorStop(1, `rgba(${pt.rgb}, 0)`);
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r * 2, 0, PI * 2);
    ctx.fill();
  }

  for (let i = activeRewardOrbRings.length - 1; i >= 0; i--) {
    const ring = activeRewardOrbRings[i];
    ring.ageMs += dtMs;
    if (ring.ageMs >= ring.maxAgeMs) {
      activeRewardOrbRings.splice(i, 1);
      continue;
    }
    const rp = ring.ageMs / ring.maxAgeMs;
    const radius = 10 + rp * 36;
    const alpha = (1 - rp) * 0.9;
    ctx.strokeStyle = `rgba(${ring.rgb}, ${alpha})`;
    ctx.lineWidth = 3 * (1 - rp * 0.6);
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, radius, 0, PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  if (activeRewardOrbs.length > 0 || activeRewardOrbParticles.length > 0 || activeRewardOrbRings.length > 0) {
    rewardOrbRafId = requestAnimationFrame(tickRewardOrbOverlay);
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.display = 'none';
    rewardOrbRafId = null;
    rewardOrbLastTime = 0;
  }
}

/**
 * カード報酬選択時にカード使用SE（card_whoosh）とともに光の玉となって山札（#deck-view-btn）へ飛び込む演出を再生する
 */
export function spawnRewardCardToDeckOrbEffect({
  sourceEl,
  targetEl = null,
  themeColor = '#00ffff',
  playSfx = true,
  flashClass = 'deck-draw-flash',
  ctrlOffsetXOverride = null,
  ctrlOffsetYOverride = null,
  onArrive = null,
} = {}) {
  if (playSfx) playSound();
  const targetBtn = targetEl || $('deck-view-btn');
  const startRect = sourceEl?.getBoundingClientRect?.();
  const endRect = targetBtn?.getBoundingClientRect?.();
  if (
    !startRect || !endRect ||
    startRect.width <= 0 || endRect.width <= 0 ||
    typeof requestAnimationFrame !== 'function' ||
    !ensureRewardOrbOverlayCanvas()
  ) {
    if (targetBtn) triggerPillFlash(targetBtn, flashClass || 'deck-draw-flash');
    onArrive?.();
    return;
  }

  const c = new THREE.Color(themeColor || '#00ffff');
  const rgb = `${round(c.r * 255)}, ${round(c.g * 255)}, ${round(c.b * 255)}`;
  const startX = startRect.left + startRect.width * 0.5;
  const startY = startRect.top + startRect.height * 0.5;
  const endX = endRect.left + endRect.width * 0.5;
  const endY = endRect.top + endRect.height * 0.5;
  const dx = endX - startX;
  const ctrlOffsetX = ctrlOffsetXOverride !== null ? ctrlOffsetXOverride : (dx >= 0 ? 1 : -1) * min(160, max(64, abs(dx) * 0.25));
  const ctrlOffsetY = ctrlOffsetYOverride !== null ? ctrlOffsetYOverride : -min(100, max(40, (window.innerHeight || 720) * 0.08));

  pushRewardOrbParticles(startX, startY, '255, 255, 255', 14, 2.5, 5.5, 340);
  pushRewardOrbParticles(startX, startY, rgb, 16, 2.8, 6.5, 380);

  activeRewardOrbs.push({
    startX,
    startY,
    fallbackEndX: endX,
    fallbackEndY: endY,
    ctrlOffsetX,
    ctrlOffsetY,
    targetBtn,
    flashClass,
    rgb,
    startTime: performance.now(),
    lastTrailAt: 0,
    durationMs: 480,
    startScale: 1.05,
    scaleDelta: -0.45,
    trailCount: isLiteRenderActive() ? 2 : 4,
    onArrive,
  });

  if (rewardOrbRafId === null) {
    rewardOrbLastTime = 0;
    rewardOrbRafId = requestAnimationFrame(tickRewardOrbOverlay);
  }
}

const CARD_COST_GLOW_FADE_MS = 2000;

function triggerCardInnerGlowFade(cardMesh, colorHex = 0x00ff88, durationMs = CARD_COST_GLOW_FADE_MS, peakOpacity = 0.85) {
  const u = cardMesh?.userData;
  if (!u?.innerGlow) return;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  u.innerGlow.material.color.setHex(colorHex);
  u.innerGlow.material.opacity = peakOpacity;
  u.innerGlowFade = {
    startMs: nowMs,
    durationMs,
    peakOpacity,
    colorHex,
  };
}

export function spawnLinkParticles(cardMesh) {
  if (!cardMesh) return;
  const pos = V3(cardMesh.position.x, cardMesh.position.y, cardMesh.position.z + 1.0);
  spawnParticles(pos, 0x00ff88, 32, 0.18, 0.14, uiScene, 0.95, 42);
  spawnParticles(pos, 0x00ffff, 20, 0.14, 0.10, uiScene, 0.9, 34);
  triggerCardInnerGlowFade(cardMesh, 0x00ff88, CARD_COST_GLOW_FADE_MS, 0.85);
}

/**
 * 転送時の極細ネオンリングエフェクトを描画する。
 * 半径変化しても線幅が太くならないよう、フラグメントシェーダーで一定幅のリングを描く。
 * @param {THREE.Vector3} pos 中心座標
 * @param {number} [colorHex=0x2ee59d] ネオンカラー
 * @param {'depart'|'arrive'} [variant='arrive'] 出発時（収束）または到着時（拡散）
 */
export function spawnTeleportRings(pos, colorHex = 0x2ee59d, variant = 'arrive') {
  if (!pos) return;
  const isLite = isLiteRenderActive();
  const isDepart = variant === 'depart';
  const rings = isDepart
    ? [
        { delay: 0, duration: 22, startR: 0.72, endR: 0.12, halfWidth: 0.011, glowWidth: 0.045, maxOpacity: 0.95, y: 0.12, coreMix: 0.52 },
        ...(isLite ? [] : [{ delay: 5, duration: 20, startR: 0.9, endR: 0.22, halfWidth: 0.0085, glowWidth: 0.036, maxOpacity: 0.78, y: 0.14, coreMix: 0.35 }]),
      ]
    : [
        { delay: 0, duration: 28, startR: 0.1, endR: 0.86, halfWidth: 0.0115, glowWidth: 0.048, maxOpacity: 0.98, y: 0.12, coreMix: 0.58 },
        { delay: 6, duration: 30, startR: 0.12, endR: 0.98, halfWidth: 0.0085, glowWidth: 0.038, maxOpacity: 0.78, y: 0.14, coreMix: 0.3 },
        ...(isLite ? [] : [{ delay: 11, duration: 26, startR: 0.1, endR: 0.68, halfWidth: 0.007, glowWidth: 0.028, maxOpacity: 0.66, y: 0.16, coreMix: 0.72 }]),
      ];

  const baseColor = new THREE.Color(colorHex);
  const coreColor = baseColor.clone().lerp(new THREE.Color(0xffffff), 0.78);
  const planeSize = isDepart ? 4.4 : 4.8;

  const launchRing = (cfg) => {
    const geo = new THREE.PlaneGeometry(planeSize, planeSize);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uRadius: { value: cfg.startR },
        uHalfWidth: { value: cfg.halfWidth },
        uGlowWidth: { value: cfg.glowWidth },
        uOpacity: { value: 0 },
        uColor: { value: baseColor.clone() },
        uCoreColor: { value: coreColor.clone() },
        uCoreMix: { value: cfg.coreMix },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uRadius;
        uniform float uHalfWidth;
        uniform float uGlowWidth;
        uniform float uOpacity;
        uniform vec3 uColor;
        uniform vec3 uCoreColor;
        uniform float uCoreMix;
        varying vec2 vUv;
        void main() {
          float r = length(vUv);
          float d = abs(r - uRadius);
          float core = 1.0 - smoothstep(0.0, uHalfWidth, d);
          float halo = exp(-pow(d / max(0.001, uGlowWidth), 1.65)) * 0.58;
          float alpha = clamp((core + halo) * uOpacity, 0.0, 1.0);
          if (alpha < 0.003) discard;
          vec3 col = mix(uColor, uCoreColor, clamp(core * uCoreMix, 0.0, 1.0));
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -PI / 2;
    mesh.position.set(pos.x, cfg.y, pos.z);
    mesh.renderOrder = 106;
    scene.add(mesh);

    registerTempEffect(mesh, scene, () => {
      geo.dispose();
      mat.dispose();
    });

    gameState.animations.push({
      age: 0,
      duration: cfg.duration,
      update: p => {
        if (!mesh.parent) return;
        const ease = isDepart ? (p * p * (3 - 2 * p)) : (1 - M.pow(1 - p, 2.4));
        mat.uniforms.uRadius.value = cfg.startR + (cfg.endR - cfg.startR) * ease;
        const fadeIn = isDepart ? min(1, p / 0.14) : min(1, p / 0.1);
        const fadeOut = isDepart ? M.pow(max(0, 1 - p), 1.35) : M.pow(max(0, 1 - p), 1.6);
        mat.uniforms.uOpacity.value = cfg.maxOpacity * fadeIn * fadeOut;
      },
      onComplete: () => {
        cleanupTempEffect(mesh);
      },
    });
  };

  rings.forEach(cfg => {
    if (cfg.delay <= 0) {
      launchRing(cfg);
    } else {
      gameState.animations.push({
        age: 0,
        duration: cfg.delay,
        update: () => {},
        onComplete: () => launchRing(cfg),
      });
    }
  });
}

export function spawnEdgeParticles(worldVertices, colorHex, countPerEdge, speed, size, maxAgeBase = 52, upwardBias = 0.06) {
  const totalCount = worldVertices.length * countPerEdge;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(totalCount * 3);
  const velocities = [];
  const cx = worldVertices.reduce((s, v) => s + v.x, 0) / worldVertices.length;
  const cz = worldVertices.reduce((s, v) => s + v.z, 0) / worldVertices.length;
  let idx = 0;
  for (let e = 0; e < worldVertices.length; e++) {
    const v0 = worldVertices[e];
    const v1 = worldVertices[(e + 1) % worldVertices.length];
    const ex = v1.x - v0.x;
    const ez = v1.z - v0.z;
    const len = hypot2D(ex, ez) || 1;
    let nx = -ez / len;
    let nz = ex / len;
    const mx = (v0.x + v1.x) * 0.5;
    const mz = (v0.z + v1.z) * 0.5;
    if (nx * (mx - cx) + nz * (mz - cz) < 0) {
      nx = -nx;
      nz = -nz;
    }
    for (let k = 0; k < countPerEdge; k++) {
      const t = rnd();
      positions[idx * 3] = v0.x + ex * t + (rnd() - 0.5) * 0.12;
      positions[idx * 3 + 1] = 0.12 + rnd() * 0.25;
      positions[idx * 3 + 2] = v0.z + ez * t + (rnd() - 0.5) * 0.12;
      const outSpd = (0.3 + rnd() * 0.9) * speed;
      const upSpd = upwardBias + rnd() * speed * 1.1;
      velocities.push(V3(nx * outSpd + (rnd() - 0.5) * 0.03, upSpd, nz * outSpd + (rnd() - 0.5) * 0.03));
      idx++;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const c = new THREE.Color(colorHex).multiplyScalar(2.6);
  const mat = new THREE.PointsMaterial({
    color: c,
    size,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 1.0,
    depthWrite: false
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.renderOrder = 999;
  scene.add(mesh);
  gameState.activeParticles.push({
    mesh,
    velocities,
    age: 0,
    maxAge: maxAgeBase + rnd() * 18,
    targetScene: scene,
    maxOpacity: 1.0
  });
}

// --- 盤面ライト・グリッド・座標ラベル ---
scene.add(new THREE.AmbientLight(0x222233, 1.5));
const dirLight = new THREE.DirectionalLight(0xffffff, 2.5);
dirLight.position.set(10, 25, 10);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.near = 0.5;
dirLight.shadow.camera.far = 50;
Object.assign(dirLight.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15 });
scene.add(dirLight);

export const pointLight1 = new THREE.PointLight(0x00d2d3, 50, 50);
pointLight1.position.set(-10, 5, -10);
scene.add(pointLight1);

export const pointLight2 = new THREE.PointLight(0xe84393, 50, 50);
pointLight2.position.set(10, 5, 10);
scene.add(pointLight2);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.ShadowMaterial({ opacity: 0.5 }));
floor.rotation.x = -PI / 2;
floor.position.y = -0.01;
floor.receiveShadow = true;
scene.add(floor);

const gridHelper = new THREE.GridHelper(20, 20, 0x00d2d3, 0x334455);
gridHelper.material.opacity = 0.3;
gridHelper.material.transparent = true;
boardGroup.add(gridHelper);

const majorLineMat = new THREE.LineBasicMaterial({ color: 0x00d2d3, transparent: true, opacity: 0.42 });
[-10, -5, 5, 10].forEach(v => {
  boardGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(-10, 0.004, v), V3(10, 0.004, v)]), majorLineMat));
  boardGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(v, 0.004, -10), V3(v, 0.004, 10)]), majorLineMat));
});

const axisMeshMat = new THREE.MeshBasicMaterial({
  color: 0x38bdf8,
  transparent: true,
  opacity: 0.72,
  side: THREE.DoubleSide,
  depthWrite: false
});
const xAxisBar = new THREE.Mesh(new THREE.PlaneGeometry(20, 0.08), axisMeshMat);
xAxisBar.rotation.x = -PI / 2;
xAxisBar.position.y = 0.008;
boardGroup.add(xAxisBar);

const zAxisBar = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 20), axisMeshMat);
zAxisBar.rotation.x = -PI / 2;
zAxisBar.position.y = 0.008;
boardGroup.add(zAxisBar);

const originRing = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 32), new THREE.MeshBasicMaterial({
  color: 0x00ffff,
  transparent: true,
  opacity: 0.85,
  side: THREE.DoubleSide,
  depthWrite: false
}));
originRing.rotation.x = -PI / 2;
originRing.position.y = 0.012;
boardGroup.add(originRing);

const latticePositions = [];
for (let gx = -10; gx <= 10; gx++) {
  for (let gz = -10; gz <= 10; gz++) {
    latticePositions.push(gx, 0.01, gz);
  }
}
const latticeGeo = new THREE.BufferGeometry();
latticeGeo.setAttribute('position', new THREE.Float32BufferAttribute(latticePositions, 3));
boardGroup.add(new THREE.Points(latticeGeo, new THREE.PointsMaterial({
  color: 0x7dd3fc,
  size: 0.14,
  transparent: true,
  opacity: 0.55,
  depthWrite: false
})));

function addBoardCoordLabel(text, x, z) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = '900 34px "Orbitron", monospace, sans-serif';
  ctx.fillStyle = '#7dd3fc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.65), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.82, depthWrite: false }));
  mesh.rotation.x = -PI / 2;
  mesh.position.set(x, 0.015, z);
  boardGroup.add(mesh);
}

[-10, -5, 5, 10].forEach(v => {
  addBoardCoordLabel(String(v), v, 10.65);
  addBoardCoordLabel(String(-v), -10.75, v);
});

export const pivot = new THREE.Group();
scene.add(pivot);

export const extrudeSettings = {
  depth: 0.3,
  bevelEnabled: true,
  bevelThickness: 0.08,
  bevelSize: 0.08,
  bevelSegments: 4
};

export function createNeonFrameRibbon(points2D, halfWidth, yHeight, colorHex, opacity = 0.95) {
  const n = points2D.length;
  const cx = points2D.reduce((s, p) => s + p.x, 0) / n;
  const cy = points2D.reduce((s, p) => s + p.y, 0) / n;
  const edgeNormals = [];
  for (let i = 0; i < n; i++) {
    const p0 = points2D[i];
    const p1 = points2D[(i + 1) % n];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = hypot2D(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    const mx = (p0.x + p1.x) * 0.5;
    const my = (p0.y + p1.y) * 0.5;
    if (nx * (mx - cx) + ny * (my - cy) < 0) {
      nx = -nx;
      ny = -ny;
    }
    edgeNormals.push({ x: nx, y: ny });
  }
  const outerPts = [];
  const innerPts = [];
  for (let i = 0; i < n; i++) {
    const p = points2D[i];
    const nPrev = edgeNormals[(i - 1 + n) % n];
    const nCurr = edgeNormals[i];
    let bx = nPrev.x + nCurr.x;
    let by = nPrev.y + nCurr.y;
    const bLen = hypot2D(bx, by) || 1;
    bx /= bLen;
    by /= bLen;
    const dot = max(0.35, bx * nCurr.x + by * nCurr.y);
    const miter = halfWidth / dot;
    outerPts.push(V2(p.x + bx * miter, p.y + by * miter));
    innerPts.push(V2(p.x - bx * miter * 0.45, p.y - by * miter * 0.45));
  }
  const positions = [];
  const indices = [];
  for (let i = 0; i < n; i++) {
    positions.push(outerPts[i].x, outerPts[i].y, 0);
    positions.push(innerPts[i].x, innerPts[i].y, 0);
  }
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    const a = i * 2, b = i * 2 + 1, c = next * 2, d = next * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.z = -yHeight;
  return mesh;
}

const obstacleTurnTexCache = new Map();

function getObstacleTurnTexture(turns = 5) {
  const val = max(1, round(Number(turns) || 5));
  if (obstacleTurnTexCache.has(val)) return obstacleTurnTexCache.get(val);
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const isUrgent = val === 1;
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 46, 0, PI * 2);
    ctx.fillStyle = isUrgent ? 'rgba(69, 10, 10, 0.86)' : 'rgba(10, 14, 28, 0.80)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = isUrgent ? '#fde047' : '#ff9f43';
    ctx.stroke();

    ctx.font = '900 72px "Orbitron", "Noto Sans JP", monospace, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#050814';
    ctx.strokeText(String(val), size / 2, size / 2 + 3);
    ctx.fillStyle = isUrgent ? '#fde047' : '#ffffff';
    ctx.fillText(String(val), size / 2, size / 2 + 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.userData = { isSharedTurnTex: true };
  obstacleTurnTexCache.set(val, tex);
  return tex;
}

// 共有ジオメトリ（sharedDotGeo）や共有テクスチャは全要素で使い回すため、誤って dispose しない [P2-21]
function disposeBoardObject(obj) {
  scene.remove(obj);
  const disposeMat = m => {
    if (!m) return;
    if (m.map && !m.map.userData?.isSharedTurnTex) m.map.dispose();
    m.dispose();
  };
  obj.traverse(c => {
    if (c.geometry && c.geometry !== sharedDotGeo) c.geometry.dispose();
    if (c.material) {
      if (Array.isArray(c.material)) c.material.forEach(disposeMat);
      else disposeMat(c.material);
    }
  });
}

export function clearBoardMeshes() {
  resetBossCoreNormalizationEffect();
  clearGeometricMoveHighlight();
  clearSpecialFloorOverlapVisuals();
  boardGroup.visible = true;
  gameState.panelMeshes.forEach(disposeBoardObject);
  gameState.holeMeshes.forEach(disposeBoardObject);
  (gameState.obstacleMeshes || []).forEach(disposeBoardObject);
  (gameState.specialFloorMeshes || []).forEach(disposeBoardObject);
  (gameState.supplyCapsuleMeshes || []).forEach(disposeBoardObject);
  gameState.panelMeshes = [];
  gameState.holeMeshes = [];
  gameState.obstacleMeshes = [];
  gameState.specialFloorMeshes = [];
  gameState.supplyCapsuleMeshes = [];
}

/**
 * UNDO 復元時などに保存済み仕様配列から妨害フィールドを再構築・同期する
 */
export function syncObstaclesFromSpecs(specs = []) {
  (gameState.obstacleMeshes || []).forEach(disposeBoardObject);
  gameState.obstacleMeshes = [];
  (specs || []).forEach(spec => {
    if (!spec) return;
    createObstacleFieldMesh(spec.w, spec.h, spec.x, spec.z, spec.remainingTurns ?? 5);
  });
}

/**
 * 妨害フィールド中央の残りターン表示を最新値へ更新する
 */
export function updateObstacleFieldTurnVisual(mesh, remainingTurns = 5) {
  const badge = mesh?.userData?.turnBadge;
  if (!badge?.material) return;
  const val = max(1, round(Number(remainingTurns) || 5));
  if (mesh.userData.remainingTurns === val) return;
  mesh.userData.remainingTurns = val;
  badge.material.map = getObstacleTurnTexture(val);
  badge.material.needsUpdate = true;
}

/**
 * 妨害フィールド（1×1 / 1×4 / 3×3 等の進入・重複禁止ゾーン）を盤面に生成する
 */
export function createObstacleFieldMesh(width, height, x, z, remainingTurns = 5) {
  const pts = [V2(0, 0), V2(width, 0), V2(width, height), V2(0, height)];
  const shape = new THREE.Shape(pts);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false });
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xff4757,
    emissive: 0xff3b30,
    emissiveIntensity: 0.45,
    metalness: 0.35,
    roughness: 0.25,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.set(PI / 2, 0, 0);
  mesh.position.set(x, 0, z);
  const edgeLines = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color: 0xff9f43, transparent: true, opacity: 0.9 })
  );
  const rim = createNeonFrameRibbon(pts, 0.08, 0.2, 0xff4757, 0.75);
  rim.userData.surfaceHeight = 0.2;

  const badgeSize = min(width, height) * 0.82;
  const badgeGeo = new THREE.PlaneGeometry(badgeSize, badgeSize);
  const badgeMat = new THREE.MeshBasicMaterial({
    map: getObstacleTurnTexture(remainingTurns),
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const turnBadge = new THREE.Mesh(badgeGeo, badgeMat);
  turnBadge.rotation.x = PI;
  turnBadge.position.set(width * 0.5, height * 0.5, -0.22);
  turnBadge.renderOrder = 10;

  mesh.add(edgeLines, rim, turnBadge);
  mesh.userData = {
    isObstacle: true,
    width,
    height,
    remainingTurns: max(1, round(Number(remainingTurns) || 5)),
    localPoints: pts,
    edgeLines,
    rimRibbon: rim,
    turnBadge,
  };
  strictSnap(mesh);
  scene.add(mesh);
  if (!Array.isArray(gameState.obstacleMeshes)) gameState.obstacleMeshes = [];
  gameState.obstacleMeshes.push(mesh);
  return mesh;
}

// ============================================================================
// 特殊床（ダメージグリッド・エラーグリッド）3Dビジュアル＆発動エフェクト
// ============================================================================

function createSpecialFloorTexture(floorType, w = 1, d = 1) {
  const unitPx = 128;
  const cw = max(128, min(256, round(w * unitPx)));
  const ch = max(128, min(256, round(d * unitPx)));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, cw, ch);
    if (floorType === 'damage') {
      // クリムゾン〜アンバー系（ベース #dc2626 半透明 ＋ 枠線 #f97316 ＋ 斜めハッチング／警告マーク）
      ctx.fillStyle = 'rgba(220, 38, 38, 0.34)';
      ctx.fillRect(0, 0, cw, ch);

      ctx.save();
      ctx.beginPath();
      ctx.rect(4, 4, cw - 8, ch - 8);
      ctx.clip();
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.42)';
      ctx.lineWidth = 4;
      const step = 22;
      for (let x = -ch; x < cw + ch; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + ch, ch);
        ctx.stroke();
      }
      ctx.restore();

      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, cw - 6, ch - 6);

      // 中央の幾何学警告マーク（三角形＋感嘆符）
      const cx = cw * 0.5;
      const cy = ch * 0.5;
      const r = min(cw, ch) * 0.22;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r * 0.92, cy + r * 0.78);
      ctx.lineTo(cx - r * 0.92, cy + r * 0.78);
      ctx.closePath();
      ctx.fillStyle = 'rgba(127, 29, 29, 0.72)';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#fb923c';
      ctx.stroke();

      ctx.fillStyle = '#fed7aa';
      ctx.fillRect(cx - 2.5, cy - r * 0.36, 5, r * 0.62);
      ctx.fillRect(cx - 2.5, cy + r * 0.38, 5, 5);
    } else {
      // バイオレット〜マゼンタ系（ベース #9333ea 半透明 ＋ 枠線 #e879f9 ＋ デジタルノイズ／グリッチグリッド模様）
      ctx.fillStyle = 'rgba(147, 51, 234, 0.34)';
      ctx.fillRect(0, 0, cw, ch);

      const cell = 16;
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.24)';
      ctx.lineWidth = 1.5;
      for (let gx = cell; gx < cw; gx += cell) {
        ctx.beginPath();
        ctx.moveTo(gx, 4);
        ctx.lineTo(gx, ch - 4);
        ctx.stroke();
      }
      for (let gz = cell; gz < ch; gz += cell) {
        ctx.beginPath();
        ctx.moveTo(4, gz);
        ctx.lineTo(cw - 4, gz);
        ctx.stroke();
      }

      // 決定論的デジタルグリッチブロック
      const glitchBlocks = [
        [0.14, 0.18, 0.24, 0.08],
        [0.58, 0.22, 0.26, 0.07],
        [0.18, 0.72, 0.3, 0.07],
        [0.62, 0.66, 0.2, 0.09],
        [0.36, 0.45, 0.28, 0.06],
      ];
      glitchBlocks.forEach(([bx, by, bw, bh], i) => {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(232, 121, 249, 0.36)' : 'rgba(192, 132, 252, 0.28)';
        ctx.fillRect(cw * bx, ch * by, cw * bw, ch * bh);
      });

      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, cw - 6, ch - 6);

      // 中央の幾何学グリッチフレーム（菱形＋クロス）
      const cx = cw * 0.5;
      const cy = ch * 0.5;
      const r = min(cw, ch) * 0.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(59, 7, 100, 0.72)';
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#f0abfc';
      ctx.stroke();

      ctx.strokeStyle = '#fae8ff';
      ctx.lineWidth = 3;
      const cr = r * 0.42;
      ctx.beginPath();
      ctx.moveTo(cx - cr, cy - cr);
      ctx.lineTo(cx + cr, cy + cr);
      ctx.moveTo(cx + cr, cy - cr);
      ctx.lineTo(cx - cr, cy + cr);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

export function createSpecialFloorMesh(floorSpec) {
  if (!floorSpec) return null;
  const uid = floorSpec.uid || 'sf';
  const floorType = floorSpec.floorType === 'error' ? 'error' : 'damage';
  const x = Number(floorSpec.x) || 0;
  const z = Number(floorSpec.z) || 0;
  const w = max(1, Number(floorSpec.w ?? floorSpec.width ?? 1));
  const d = max(1, Number(floorSpec.d ?? floorSpec.depth ?? 1));

  const root = new THREE.Group();
  root.position.set(x + w * 0.5, 0, z + d * 0.5);

  const pw = w - 0.05;
  const pd = d - 0.05;
  const tex = createSpecialFloorTexture(floorType, w, d);
  const plateGeo = new THREE.PlaneGeometry(pw, pd);
  const plateMat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const plate = new THREE.Mesh(plateGeo, plateMat);
  plate.rotation.x = -PI / 2;
  plate.position.y = 0.015;
  plate.renderOrder = 2;

  const hw = pw * 0.5;
  const hd = pd * 0.5;
  const borderPts = [
    V3(-hw, 0.017, -hd),
    V3(hw, 0.017, -hd),
    V3(hw, 0.017, hd),
    V3(-hw, 0.017, hd),
  ];
  const edgeGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
  const edgeMat = new THREE.LineBasicMaterial({
    color: floorType === 'damage' ? 0xf97316 : 0xe879f9,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const edgeLoop = new THREE.LineLoop(edgeGeo, edgeMat);
  edgeLoop.renderOrder = 3;

  root.add(plate, edgeLoop);
  root.userData = {
    isSpecialFloor: true,
    uid,
    floorType,
    x,
    z,
    w,
    d,
    phaseOffset: (x + z) * 0.35,
    plateMat,
    edgeMat,
  };

  scene.add(root);
  if (!Array.isArray(gameState.specialFloorMeshes)) gameState.specialFloorMeshes = [];
  gameState.specialFloorMeshes.push(root);
  return root;
}

export function syncSpecialFloorsFromState(floors = gameState.specialFloors) {
  (gameState.specialFloorMeshes || []).forEach(disposeBoardObject);
  gameState.specialFloorMeshes = [];
  clearSpecialFloorOverlapVisuals();
  (floors || []).forEach(spec => {
    if (!spec) return;
    createSpecialFloorMesh(spec);
  });
}

// ============================================================================
// 特殊床 × パネル 重なり領域の半透明ネオン発光・発動時強発光エフェクト
// ============================================================================

const SF_OVERLAP_COLORS = {
  damage: {
    fill: 0xf97316,
    glow: 0xff7a18,
    edge: 0xffba66,
    flashCore: 0xffe9cc,
    flashGlow: 0xff6a00,
  },
  error: {
    fill: 0xa855f7,
    glow: 0xc084fc,
    edge: 0xf0abfc,
    flashCore: 0xf5e8ff,
    flashGlow: 0x9333ea,
  },
};

const specialFloorOverlapState = {
  group: null,
  lastSig: '',
  entries: [],
};

function clearSpecialFloorOverlapVisuals() {
  if (specialFloorOverlapState.group) {
    disposeBoardObject(specialFloorOverlapState.group);
    specialFloorOverlapState.group = null;
  }
  specialFloorOverlapState.lastSig = '';
  specialFloorOverlapState.entries = [];
  (gameState.panelMeshes || []).forEach(p => {
    if (p?.material && p.material.opacity !== 1.0) {
      p.material.opacity = 1.0;
    }
  });
}

function polygonSignedArea2D(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

/**
 * 凸ポリゴンを軸平行矩形の片側半平面でクリップする（Sutherland–Hodgman 法）
 */
function clipPolygonHalfPlane(pts, isInside, intersect) {
  const out = [];
  const n = pts.length;
  if (n === 0) return out;
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const prev = pts[(i + n - 1) % n];
    const curIn = isInside(cur);
    const prevIn = isInside(prev);
    if (curIn) {
      if (!prevIn) out.push(intersect(prev, cur));
      out.push(cur);
    } else if (prevIn) {
      out.push(intersect(prev, cur));
    }
  }
  return out;
}

function clipConvexPolyToRect(poly, minX, minZ, maxX, maxZ) {
  let pts = poly;
  const lerpPt = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  pts = clipPolygonHalfPlane(pts, p => p.x >= minX, (a, b) => lerpPt(a, b, (minX - a.x) / ((b.x - a.x) || 1e-12)));
  pts = clipPolygonHalfPlane(pts, p => p.x <= maxX, (a, b) => lerpPt(a, b, (maxX - a.x) / ((b.x - a.x) || 1e-12)));
  pts = clipPolygonHalfPlane(pts, p => p.y >= minZ, (a, b) => lerpPt(a, b, (minZ - a.y) / ((b.y - a.y) || 1e-12)));
  pts = clipPolygonHalfPlane(pts, p => p.y <= maxZ, (a, b) => lerpPt(a, b, (maxZ - a.y) / ((b.y - a.y) || 1e-12)));
  return pts;
}

/**
 * パネルポリゴン（凸・凹どちらも対応）と特殊床矩形の正確な交差領域を
 * 三角形配列と外周境界エッジ配列（内部共有辺を相殺）で返す。
 */
function computePanelFloorOverlapGeometryData(panelPolyXZ, floorSpec) {
  if (!panelPolyXZ || panelPolyXZ.length < 3 || !floorSpec) return null;
  const fx = Number(floorSpec.x);
  const fz = Number(floorSpec.z);
  const fw = max(0, Number(floorSpec.w ?? floorSpec.width ?? 1));
  const fd = max(0, Number(floorSpec.d ?? floorSpec.depth ?? 1));
  if (!Number.isFinite(fx) || !Number.isFinite(fz) || fw <= 0 || fd <= 0) return null;

  let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
  for (const v of panelPolyXZ) {
    if (v.x < pMinX) pMinX = v.x;
    if (v.x > pMaxX) pMaxX = v.x;
    if (v.y < pMinZ) pMinZ = v.y;
    if (v.y > pMaxZ) pMaxZ = v.y;
  }
  const fMaxX = fx + fw;
  const fMaxZ = fz + fd;
  if (pMaxX <= fx + 1e-5 || fMaxX <= pMinX + 1e-5 || pMaxZ <= fz + 1e-5 || fMaxZ <= pMinZ + 1e-5) {
    return null;
  }

  const triIndices = THREE.ShapeUtils.triangulateShape(panelPolyXZ, []);
  if (!triIndices || triIndices.length === 0) return null;

  const triVerts = [];
  const edgeMap = new Map();
  const ptKey = (p) => `${round(p.x * 1000)},${round(p.y * 1000)}`;
  let totalArea = 0;

  for (const [ia, ib, ic] of triIndices) {
    const tri = [panelPolyXZ[ia], panelPolyXZ[ib], panelPolyXZ[ic]];
    const clipped = clipConvexPolyToRect(tri, fx, fz, fMaxX, fMaxZ);
    if (clipped.length < 3) continue;
    const area = polygonSignedArea2D(clipped);
    if (abs(area) <= 1e-5) continue;
    totalArea += abs(area);
    const ordered = area < 0 ? [...clipped].reverse() : clipped;

    // ファン分割で三角形頂点を収集
    for (let i = 1; i < ordered.length - 1; i++) {
      const a = ordered[0];
      const b = ordered[i];
      const c = ordered[i + 1];
      triVerts.push(a.x, 0, a.y, c.x, 0, c.y, b.x, 0, b.y);
    }

    // 逆向き共有辺を相殺し、真の外周ボーダーだけを残す
    for (let i = 0; i < ordered.length; i++) {
      const a = ordered[i];
      const b = ordered[(i + 1) % ordered.length];
      const ka = ptKey(a);
      const kb = ptKey(b);
      if (ka === kb) continue;
      const revKey = `${kb}->${ka}`;
      if (edgeMap.has(revKey)) {
        edgeMap.delete(revKey);
      } else {
        edgeMap.set(`${ka}->${kb}`, [a, b]);
      }
    }
  }

  if (totalArea <= 1e-5 || triVerts.length < 9) return null;
  const borderVerts = [];
  edgeMap.forEach(([a, b]) => {
    borderVerts.push(a.x, 0, a.y, b.x, 0, b.y);
  });
  return { triVerts, borderVerts };
}

function getPanelTopY(panel) {
  return max(0, Number(panel?.position?.y || 0)) + 0.092;
}

function buildOverlapNeonMeshGroup(overlapData, floorType, yPos, options = {}) {
  const palette = SF_OVERLAP_COLORS[floorType] || SF_OVERLAP_COLORS.damage;
  const {
    fillColor = palette.fill,
    glowColor = palette.glow,
    edgeColor = palette.edge,
    fillOpacity = 0.24,
    glowOpacity = 0.42,
    edgeOpacity = 0.92,
    renderOrderBase = 24,
  } = options;

  const grp = new THREE.Group();
  grp.position.y = yPos;

  const fillGeo = new THREE.BufferGeometry();
  fillGeo.setAttribute('position', new THREE.Float32BufferAttribute(overlapData.triVerts, 3));
  const fillMat = new THREE.MeshBasicMaterial({
    color: fillColor,
    transparent: true,
    opacity: fillOpacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.renderOrder = renderOrderBase;

  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(overlapData.triVerts, 3));
  const glowMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: glowOpacity,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowMesh = new THREE.Mesh(glowGeo, glowMat);
  glowMesh.position.y = 0.002;
  glowMesh.renderOrder = renderOrderBase + 1;

  grp.add(fillMesh, glowMesh);

  let edgeMat = null;
  if (overlapData.borderVerts.length >= 6) {
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(overlapData.borderVerts, 3));
    edgeMat = new THREE.LineBasicMaterial({
      color: edgeColor,
      transparent: true,
      opacity: edgeOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
    edgeLines.position.y = 0.005;
    edgeLines.renderOrder = renderOrderBase + 2;
    grp.add(edgeLines);
  }

  return { group: grp, fillMat, glowMat, edgeMat };
}

function updateSpecialFloorPanelOverlaps(liteActive = false) {
  const floors = gameState.specialFloors || [];
  const panels = (gameState.panelMeshes || []).filter(p => p && p.visible);
  if (floors.length === 0 || panels.length === 0) {
    if (specialFloorOverlapState.group) {
      clearSpecialFloorOverlapVisuals();
    }
    return;
  }

  // 変化時のみメッシュを再構築し、通常フレームはパルスのみ更新する
  const sigParts = [String(floors.length)];
  for (const f of floors) {
    if (!f) continue;
    sigParts.push(`${f.floorType}:${f.x},${f.z},${f.w ?? f.width ?? 1},${f.d ?? f.depth ?? 1}`);
  }
  for (const p of panels) {
    sigParts.push(`${p.uuid}:${p.position.x.toFixed(3)},${p.position.y.toFixed(2)},${p.position.z.toFixed(3)},${p.rotation.z.toFixed(3)},${p.scale.x.toFixed(2)},${p.scale.y.toFixed(2)},${p.scale.z.toFixed(2)}`);
  }
  const sig = sigParts.join('|');

  if (sig !== specialFloorOverlapState.lastSig) {
    if (specialFloorOverlapState.group) {
      disposeBoardObject(specialFloorOverlapState.group);
      specialFloorOverlapState.group = null;
    }
    specialFloorOverlapState.entries = [];
    specialFloorOverlapState.lastSig = sig;

    const overlappingPanels = new Set();
    const root = new THREE.Group();

    for (const p of panels) {
      const verts3D = getPanelVertices(p);
      if (!verts3D || verts3D.length < 3) continue;
      const polyXZ = verts3D.map(v => V2(v.x, v.z));
      const baseTopY = getPanelTopY(p);

      for (const f of floors) {
        if (!f) continue;
        const floorType = f.floorType === 'error' ? 'error' : 'damage';
        const data = computePanelFloorOverlapGeometryData(polyXZ, f);
        if (!data) continue;
        overlappingPanels.add(p);
        const yOffset = floorType === 'error' ? 0.004 : 0;
        const built = buildOverlapNeonMeshGroup(data, floorType, baseTopY + yOffset, {
          fillOpacity: 0.24,
          glowOpacity: 0.42,
          edgeOpacity: 0.9,
          renderOrderBase: floorType === 'error' ? 27 : 24,
        });
        built.phaseOffset = (Number(f.x) + Number(f.z)) * 0.4;
        root.add(built.group);
        specialFloorOverlapState.entries.push(built);
      }
    }

    (gameState.panelMeshes || []).forEach(p => {
      if (!p?.material) return;
      p.material.opacity = overlappingPanels.has(p) ? 0.72 : 1.0;
    });

    if (specialFloorOverlapState.entries.length > 0) {
      scene.add(root);
      specialFloorOverlapState.group = root;
    } else {
      disposeBoardObject(root);
    }
  }

  // パルスアニメーション（軽量モード時は控えめに固定）
  if (specialFloorOverlapState.entries.length > 0) {
    for (const entry of specialFloorOverlapState.entries) {
      if (liteActive) {
        entry.fillMat.opacity = 0.26;
        entry.glowMat.opacity = 0.42;
        if (entry.edgeMat) entry.edgeMat.opacity = 0.92;
      } else {
        const pulse = 0.5 + 0.5 * M.sin(gameState.clock * 4.2 + (entry.phaseOffset || 0));
        entry.fillMat.opacity = 0.2 + pulse * 0.14;
        entry.glowMat.opacity = 0.34 + pulse * 0.26;
        if (entry.edgeMat) entry.edgeMat.opacity = 0.76 + pulse * 0.24;
      }
    }
  }
}

function spawnSpecialFloorOverlapFlash(panel, floorType, fallbackFloor = null) {
  if (!panel) return;
  const palette = SF_OVERLAP_COLORS[floorType] || SF_OVERLAP_COLORS.damage;
  const verts3D = getPanelVertices(panel);
  if (!verts3D || verts3D.length < 3) return;
  const polyXZ = verts3D.map(v => V2(v.x, v.z));
  const baseTopY = getPanelTopY(panel) + 0.026 + (floorType === 'error' ? 0.008 : 0);

  const floors = (gameState.specialFloors || []).filter(f => f && f.floorType === floorType);
  if (fallbackFloor && !floors.includes(fallbackFloor)) {
    floors.push(fallbackFloor);
  }

  const builtList = [];
  for (const f of floors) {
    const data = computePanelFloorOverlapGeometryData(polyXZ, f);
    if (!data) continue;
    builtList.push(buildOverlapNeonMeshGroup(data, floorType, baseTopY, {
      fillColor: palette.flashGlow,
      glowColor: palette.flashCore,
      edgeColor: palette.edge,
      fillOpacity: 0.72,
      glowOpacity: 0.95,
      edgeOpacity: 1.0,
      renderOrderBase: floorType === 'error' ? 35 : 32,
    }));
  }
  if (builtList.length === 0) return;

  const flashRoot = new THREE.Group();
  builtList.forEach(b => flashRoot.add(b.group));
  scene.add(flashRoot);
  registerTempEffect(flashRoot, scene, () => disposeBoardObject(flashRoot));

  gameState.animations.push({
    age: 0,
    duration: 46,
    update: (p) => {
      // 急点灯 → 2回の鋭いパルス → 減衰フェードアウト
      const wave = 0.72 + 0.28 * M.cos(p * PI * 4);
      const env = p < 0.14 ? (p / 0.14) : M.pow(max(0, 1 - (p - 0.14) / 0.86), 1.35);
      const intensity = env * wave;
      const liftY = p * 0.045;
      for (const b of builtList) {
        b.group.position.y = baseTopY + liftY;
        b.fillMat.opacity = 0.76 * intensity;
        b.glowMat.opacity = 0.98 * intensity;
        if (b.edgeMat) b.edgeMat.opacity = 1.0 * min(1, env * 1.15);
      }
    },
    onComplete: () => cleanupTempEffect(flashRoot),
  });
}

export function playSpecialFloorTriggerEffect({ panel, floor, floorType = 'damage' } = {}) {
  let cx = 0;
  let cz = 0;
  if (floor && Number.isFinite(Number(floor.x)) && Number.isFinite(Number(floor.z))) {
    const fw = Number(floor.w ?? floor.width ?? 1);
    const fd = Number(floor.d ?? floor.depth ?? 1);
    cx = Number(floor.x) + fw * 0.5;
    cz = Number(floor.z) + fd * 0.5;
  } else if (panel?.position) {
    cx = panel.position.x;
    cz = panel.position.z;
  }

  const isDamage = floorType === 'damage';
  const colorHex = isDamage ? 0xf97316 : 0xe879f9;
  const text = isDamage ? '-1 HP' : 'ERROR';
  const mainCss = isDamage ? '#fb923c' : '#f0abfc';
  const glowCss = isDamage ? '#dc2626' : '#9333ea';

  if (!isDamage) {
    playErrorSound();
  }
  spawnSpecialFloorOverlapFlash(panel, isDamage ? 'damage' : 'error', floor);
  const pos = V3(cx, 0.25, cz);
  spawnSupplyShockwaveRing(V3(cx, 0.04, cz), colorHex, {
    innerR: 0.24,
    outerR: 0.28,
    maxScale: 2.6,
    duration: 24,
    opacity: 0.85,
  });
  spawnParticles(pos, colorHex, 16, 0.14, 0.07, scene, 0.85, 36);
  spawnSupplyFloatingText(V3(cx, 0.65, cz), text, mainCss, glowCss, {
    duration: 46,
    riseY: 1.15,
    driftZ: 0.35,
    fontSize: 48,
  });
}

// ============================================================================
// 補給カプセル 3Dビジュアル（ホログラム浮遊型）・取得／空振り消滅エフェクト
// ============================================================================

const SUPPLY_CAPSULE_VISUAL_DEFS = {
  hp: {
    colorHex: 0x10b981,
    emissiveHex: 0x00ff88,
    accentHex: 0xa7f3d0,
    glowCss: '#00ff88',
  },
  energy: {
    colorHex: 0xf59e0b,
    emissiveHex: 0xffd000,
    accentHex: 0xfef08a,
    glowCss: '#ffd000',
  },
  draw: {
    colorHex: 0x0284c7,
    emissiveHex: 0x38bdf8,
    accentHex: 0xe0f2fe,
    glowCss: '#38bdf8',
  },
  undo: {
    colorHex: 0x9333ea,
    emissiveHex: 0xe879f9,
    accentHex: 0xf5d0fe,
    glowCss: '#e879f9',
  },
};

function createSupplyCapsuleIconMesh(type) {
  const def = SUPPLY_CAPSULE_VISUAL_DEFS[type] || SUPPLY_CAPSULE_VISUAL_DEFS.hp;
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: def.colorHex,
    emissive: def.emissiveHex,
    emissiveIntensity: 0.95,
    metalness: 0.25,
    roughness: 0.2,
    side: THREE.DoubleSide,
  });
  const accentMat = new THREE.MeshBasicMaterial({
    color: def.accentHex,
    transparent: true,
    opacity: 0.95,
  });

  if (type === 'hp') {
    const w = 0.085;
    const L = 0.25;
    const s = new THREE.Shape();
    s.moveTo(-w, -L); s.lineTo(w, -L);
    s.lineTo(w, -w); s.lineTo(L, -w);
    s.lineTo(L, w); s.lineTo(w, w);
    s.lineTo(w, L); s.lineTo(-w, L);
    s.lineTo(-w, w); s.lineTo(-L, w);
    s.lineTo(-L, -w); s.lineTo(-w, -w);
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    geo.center();
    const cross = new THREE.Mesh(geo, baseMat);
    cross.rotation.x = -PI / 2;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.105, 0), accentMat);
    core.position.y = 0.04;
    group.add(cross, core);
  } else if (type === 'energy') {
    const s = new THREE.Shape();
    s.moveTo(0.06, 0.28);
    s.lineTo(-0.18, 0.01);
    s.lineTo(-0.02, 0.01);
    s.lineTo(-0.09, -0.28);
    s.lineTo(0.19, -0.01);
    s.lineTo(0.02, -0.01);
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    geo.center();
    const bolt = new THREE.Mesh(geo, baseMat);
    bolt.rotation.x = -PI / 2;

    const rimMat = accentMat.clone();
    rimMat.side = THREE.DoubleSide;
    rimMat.opacity = 0.55;
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.275, 24), rimMat);
    rim.rotation.x = -PI / 2;
    group.add(bolt, rim);
  } else if (type === 'draw') {
    const cardGeo = new THREE.BoxGeometry(0.26, 0.04, 0.35);
    const backCardMat = baseMat.clone();
    backCardMat.color.setHex(0x0369a1);
    backCardMat.emissiveIntensity = 0.6;
    const backCard = new THREE.Mesh(cardGeo, backCardMat);
    backCard.position.set(-0.07, -0.025, 0.03);
    backCard.rotation.y = 0.26;

    const frontCard = new THREE.Mesh(cardGeo.clone(), baseMat);
    frontCard.position.set(0.06, 0.025, -0.02);
    frontCard.rotation.y = -0.14;

    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.11);
    arrowShape.lineTo(0.095, 0.01);
    arrowShape.lineTo(0.04, 0.01);
    arrowShape.lineTo(0.04, -0.09);
    arrowShape.lineTo(-0.04, -0.09);
    arrowShape.lineTo(-0.04, 0.01);
    arrowShape.lineTo(-0.095, 0.01);
    arrowShape.closePath();
    const arrowMat = accentMat.clone();
    arrowMat.side = THREE.DoubleSide;
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), arrowMat);
    arrow.rotation.x = -PI / 2;
    arrow.position.set(0, 0.028, 0);

    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(frontCard.geometry),
      new THREE.LineBasicMaterial({ color: def.accentHex, transparent: true, opacity: 0.9 })
    );
    frontCard.add(arrow, frame);
    group.add(backCard, frontCard);
  } else {
    const arcSpan = PI * 1.48;
    const arcGeo = new THREE.TorusGeometry(0.19, 0.044, 10, 28, arcSpan);
    arcGeo.rotateX(PI / 2);
    const arc = new THREE.Mesh(arcGeo, baseMat);

    const headShape = new THREE.Shape();
    headShape.moveTo(0, 0.12);
    headShape.lineTo(-0.088, -0.06);
    headShape.lineTo(0.088, -0.06);
    headShape.closePath();
    const headGeo = new THREE.ExtrudeGeometry(headShape, {
      depth: 0.075,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    headGeo.center();
    headGeo.rotateX(-PI / 2);
    const headMat = accentMat.clone();
    headMat.side = THREE.DoubleSide;
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(M.cos(arcSpan) * 0.19, 0, M.sin(arcSpan) * 0.19);
    head.rotation.y = PI - arcSpan;

    const arrowGroup = new THREE.Group();
    arrowGroup.add(arc, head);
    arrowGroup.rotation.y = 0.45;

    const centerDot = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), accentMat);
    group.add(arrowGroup, centerDot);
  }

  return group;
}

export function createSupplyCapsuleMesh(capsuleSpec, options = {}) {
  if (!capsuleSpec) return null;
  const root = buildSupplyCapsuleModelGroup(capsuleSpec);
  if (!root) return null;

  scene.add(root);
  if (!Array.isArray(gameState.supplyCapsuleMeshes)) gameState.supplyCapsuleMeshes = [];
  gameState.supplyCapsuleMeshes.push(root);

  if (options?.animatePopIn) {
    root.scale.setScalar(0.01);
    gameState.animations.push({
      age: 0,
      duration: 18,
      update: p => {
        if (!root.parent) return;
        const ease = 1 - M.pow(1 - p, 3);
        root.scale.setScalar(0.01 + 0.99 * ease);
      },
      onComplete: () => {
        if (root.parent) root.scale.setScalar(1);
      },
    });
  }

  return root;
}

function buildSupplyCapsuleModelGroup(capsuleSpec) {
  if (!capsuleSpec) return null;
  const { uid, type = 'hp', x = 0, z = 0 } = capsuleSpec;
  const def = SUPPLY_CAPSULE_VISUAL_DEFS[type] || SUPPLY_CAPSULE_VISUAL_DEFS.hp;
  const cx = x + 0.5;
  const cz = z + 0.5;

  const root = new THREE.Group();
  root.position.set(cx, 0, cz);
  const animatedMaterials = [];

  const floorDisk = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 32),
    new THREE.MeshBasicMaterial({
      color: def.emissiveHex,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  floorDisk.rotation.x = -PI / 2;
  floorDisk.position.y = 0.022;
  animatedMaterials.push({ mat: floorDisk.material, baseOpacity: 0.2 });

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.41, 32),
    new THREE.MeshBasicMaterial({
      color: def.emissiveHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  outerRing.rotation.x = -PI / 2;
  outerRing.position.y = 0.026;
  animatedMaterials.push({ mat: outerRing.material, baseOpacity: 0.9 });

  const outerRingGroup = new THREE.Group();
  outerRingGroup.position.y = 0.03;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Mesh(
      new THREE.RingGeometry(0.26, 0.305, 10, 1, i * (PI / 2) + 0.14, PI / 2 - 0.28),
      new THREE.MeshBasicMaterial({
        color: def.accentHex,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    seg.rotation.x = -PI / 2;
    outerRingGroup.add(seg);
    animatedMaterials.push({ mat: seg.material, baseOpacity: 0.78 });
  }

  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.36, 0.34, 24, 1, true),
    new THREE.MeshBasicMaterial({
      color: def.emissiveHex,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  cone.position.y = 0.19;
  animatedMaterials.push({ mat: cone.material, baseOpacity: 0.13 });

  const coreGroup = createSupplyCapsuleIconMesh(type);
  coreGroup.position.y = 0.36;
  coreGroup.traverse(c => {
    if (c.material) {
      animatedMaterials.push({
        mat: c.material,
        baseOpacity: c.material.opacity ?? 1,
        baseEmissive: c.material.emissiveIntensity ?? 0,
      });
    }
  });

  const satelliteGroup = new THREE.Group();
  satelliteGroup.position.y = 0.36;
  for (let i = 0; i < 2; i++) {
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.045, 0),
      new THREE.MeshBasicMaterial({
        color: def.accentHex,
        transparent: true,
        opacity: 0.92,
      })
    );
    const ang = i * PI;
    orb.position.set(M.cos(ang) * 0.34, 0, M.sin(ang) * 0.34);
    satelliteGroup.add(orb);
    animatedMaterials.push({ mat: orb.material, baseOpacity: 0.92 });
  }

  root.add(floorDisk, outerRing, outerRingGroup, cone, coreGroup, satelliteGroup);
  root.userData = {
    isSupplyCapsule: true,
    uid,
    type,
    x,
    z,
    baseX: cx,
    baseZ: cz,
    phaseOffset: (x + z) * 0.45,
    coreGroup,
    outerRingGroup,
    satelliteGroup,
    animatedMaterials,
  };
  return root;
}

function updateSupplyCapsuleIdleAnimation(cap, clockTime) {
  const u = cap?.userData;
  if (!cap?.visible || !u || u.isConsuming) return;
  const t = clockTime + (u.phaseOffset || 0);
  const bobY = 0.36 + M.sin(t * 2.2) * 0.055;
  if (u.coreGroup) {
    u.coreGroup.position.y = bobY;
    u.coreGroup.rotation.y = t * 1.15;
    u.coreGroup.rotation.x = M.sin(t * 1.4) * 0.22;
  }
  if (u.outerRingGroup) {
    u.outerRingGroup.rotation.y = -t * 0.9;
  }
  if (u.satelliteGroup) {
    u.satelliteGroup.position.y = bobY;
    u.satelliteGroup.rotation.y = t * 2.4;
  }
}

let guideCapsulePreviewState = null;

export function stopSupplyCapsuleGuidePreview() {
  const st = guideCapsulePreviewState;
  if (!st) return;
  guideCapsulePreviewState = null;
  if (st.rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(st.rafId);
  }
  if (st.scene) {
    st.scene.traverse(obj => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
      }
    });
  }
  st.renderer?.dispose?.();
}

export function startSupplyCapsuleGuidePreview(canvas) {
  stopSupplyCapsuleGuidePreview();
  if (!canvas || typeof THREE.WebGLRenderer !== 'function') return;

  try {
    const liteActive = isLiteRenderActive();
    const previewRenderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !liteActive,
      alpha: true,
      powerPreference: 'high-performance',
    });
    previewRenderer.setClearColor(0x000000, 0);
    previewRenderer.setPixelRatio(liteActive ? 1 : min(window.devicePixelRatio || 1, 2));
    previewRenderer.toneMapping = THREE.ReinhardToneMapping;
    previewRenderer.toneMappingExposure = 1.25;

    const previewScene = new THREE.Scene();
    previewScene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight.position.set(4, 10, 6);
    previewScene.add(dirLight);
    const fillLight = new THREE.PointLight(0x38bdf8, 0.9, 30);
    fillLight.position.set(6, 3.5, 2.5);
    previewScene.add(fillLight);

    const previewCamera = new THREE.PerspectiveCamera(38, 1, 0.1, 30);
    const types = ['hp', 'energy', 'draw', 'undo'];
    const spacing = 5.0;
    const capsules = [];

    types.forEach((type, idx) => {
      const centerX = idx * spacing;
      // 3×3盤面グリッド見本（中央の1×1マスに実寸比で配置）
      const tileGeo = new THREE.PlaneGeometry(3.0, 3.0);
      const tileMat = new THREE.MeshBasicMaterial({
        color: 0x071226,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      const tile = new THREE.Mesh(tileGeo, tileMat);
      tile.rotation.x = -PI / 2;
      tile.position.set(centerX, 0, 0);
      previewScene.add(tile);

      const gridPts = [];
      for (let g = -1.5; g <= 1.501; g += 1.0) {
        gridPts.push(V3(centerX + g, 0.004, -1.5), V3(centerX + g, 0.004, 1.5));
        gridPts.push(V3(centerX - 1.5, 0.004, g), V3(centerX + 1.5, 0.004, g));
      }
      const gridGeo = new THREE.BufferGeometry().setFromPoints(gridPts);
      const gridLines = new THREE.LineSegments(
        gridGeo,
        new THREE.LineBasicMaterial({ color: 0x1e4976, transparent: true, opacity: 0.55 })
      );
      previewScene.add(gridLines);

      const cellGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(1.0, 1.0));
      const cellBorder = new THREE.LineSegments(
        cellGeo,
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
      );
      cellBorder.rotation.x = -PI / 2;
      cellBorder.position.set(centerX, 0.006, 0);
      previewScene.add(cellBorder);

      const cap = buildSupplyCapsuleModelGroup({
        uid: `guide_${type}`,
        type,
        x: centerX - 0.5,
        z: -0.5,
      });
      if (cap) {
        cap.userData.phaseOffset = idx * 0.75;
        previewScene.add(cap);
        capsules.push({ cap, centerX });
      }
    });

    const st = {
      canvas,
      renderer: previewRenderer,
      scene: previewScene,
      camera: previewCamera,
      capsules,
      rafId: null,
      lastW: 0,
      lastH: 0,
      startMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
    guideCapsulePreviewState = st;

    const renderFrame = (clockTime) => {
      if (guideCapsulePreviewState !== st) return;
      const modal = $('play-guide-modal');
      const liveCanvas = $('guide-supply-capsule-canvas');
      if (!modal || modal.style.display === 'none' || !liveCanvas || liveCanvas !== canvas) {
        stopSupplyCapsuleGuidePreview();
        return;
      }

      const w = max(240, round(canvas.clientWidth || canvas.width || 600));
      const h = max(72, round(canvas.clientHeight || canvas.height || 92));
      if (w !== st.lastW || h !== st.lastH) {
        st.lastW = w;
        st.lastH = h;
        previewRenderer.setSize(w, h, false);
      }

      capsules.forEach(({ cap }) => updateSupplyCapsuleIdleAnimation(cap, clockTime));

      const cellW = w / capsules.length;
      previewRenderer.setScissorTest(true);
      previewRenderer.setViewport(0, 0, w, h);
      previewRenderer.setScissor(0, 0, w, h);
      previewRenderer.clear();

      capsules.forEach(({ centerX }, idx) => {
        const vx = Math.floor(idx * cellW);
        const vw = idx === capsules.length - 1 ? w - vx : Math.floor(cellW);
        previewCamera.aspect = max(0.4, vw / max(1, h));
        previewCamera.position.set(centerX, 2.85, 1.35);
        previewCamera.lookAt(centerX, 0.16, 0);
        previewCamera.updateProjectionMatrix();
        previewRenderer.setViewport(vx, 0, vw, h);
        previewRenderer.setScissor(vx, 0, vw, h);
        previewRenderer.render(previewScene, previewCamera);
      });
      previewRenderer.setScissorTest(false);
    };

    if (liteActive || typeof requestAnimationFrame !== 'function') {
      renderFrame(0.6);
      return;
    }

    const tick = (now) => {
      if (guideCapsulePreviewState !== st) return;
      const t = ((typeof now === 'number' ? now : Date.now()) - st.startMs) / 1000;
      renderFrame(t);
      if (guideCapsulePreviewState === st) {
        st.rafId = requestAnimationFrame(tick);
      }
    };
    renderFrame(0.35);
    st.rafId = requestAnimationFrame(tick);
  } catch (err) {
    console.warn('[PlayGuide] startSupplyCapsuleGuidePreview error:', err);
    stopSupplyCapsuleGuidePreview();
  }
}

/**
 * UNDO 復元・再開時などに gameState.supplyCapsules から 3D カプセルを再構築・同期する
 */
export function syncSupplyCapsulesFromState(capsules = gameState.supplyCapsules) {
  (gameState.supplyCapsuleMeshes || []).forEach(disposeBoardObject);
  gameState.supplyCapsuleMeshes = [];
  (capsules || []).forEach(spec => {
    if (!spec) return;
    createSupplyCapsuleMesh(spec);
  });
}

/**
 * ゴール消滅アニメ完了後、対象カプセルがまだ未回収として存在すれば出現ポップ表示する
 */
export function spawnSupplyCapsuleVisualIfPresent(capsuleSpec) {
  if (!capsuleSpec) return null;
  const stillExists = (gameState.supplyCapsules || []).some(c => c && c.uid === capsuleSpec.uid);
  if (!stillExists) return null;
  const alreadyMesh = (gameState.supplyCapsuleMeshes || []).some(m => m?.userData?.uid === capsuleSpec.uid);
  if (alreadyMesh) return null;
  return createSupplyCapsuleMesh(capsuleSpec, { animatePopIn: true });
}

function createNeon3DTextVisual({
  canvasWidth = 512,
  canvasHeight = 208,
  width = 2.8,
  height = 1.14,
  lines = [],
  muted = false,
  glowOpacityFactor = null,
  glowColorScalar = null,
  baseColorScalar = null,
  coreOpacityFactor = null,
  coreColorScalar = null,
} = {}) {
  const mkCanvas = () => {
    const c = document.createElement('canvas');
    c.width = canvasWidth;
    c.height = canvasHeight;
    return c;
  };
  const glowCanvas = mkCanvas();
  const baseCanvas = mkCanvas();
  const coreCanvas = mkCanvas();

  const drawLines = (canvas, mode) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.miterLimit = 2;
    const cx = canvasWidth * 0.5;

    for (const line of lines) {
      const y = line.y ?? canvasHeight * 0.5;
      ctx.font = line.font;
      if ('letterSpacing' in ctx) {
        ctx.letterSpacing = line.letterSpacing || '0px';
      }
      if (mode === 'glow') {
        const gStrokeW = line.glowStrokeWidth ?? 6;
        ctx.shadowColor = line.glowColor;
        ctx.shadowBlur = line.glowBlur ?? (muted ? 8 : 20);
        ctx.fillStyle = line.glowColor;
        if (gStrokeW > 0) {
          ctx.lineWidth = gStrokeW;
          ctx.strokeStyle = line.glowColor;
          ctx.strokeText(line.text, cx, y);
        }
        ctx.fillText(line.text, cx, y);
        ctx.shadowBlur = 0;
      } else if (mode === 'base') {
        // 広域の暗いシャドウハローで背後の盤面・光粒子・リングを遮蔽し白飛びを防ぐ
        if (line.backdropShadowBlur || line.darkHaloWidth) {
          ctx.save();
          ctx.shadowColor = line.dropShadowColor ?? 'rgba(1, 4, 14, 0.98)';
          ctx.shadowBlur = line.backdropShadowBlur ?? 22;
          ctx.shadowOffsetX = line.dropShadowOffsetX ?? 0;
          ctx.shadowOffsetY = line.dropShadowOffsetY ?? 5;
          ctx.lineWidth = line.darkHaloWidth ?? ((line.outerStrokeWidth ?? 16) + 8);
          ctx.strokeStyle = 'rgba(2, 6, 20, 0.94)';
          ctx.strokeText(line.text, cx, y);
          ctx.fillStyle = 'rgba(2, 6, 20, 0.9)';
          ctx.fillText(line.text, cx, y);
          ctx.restore();
        }

        // 暗色アウトラインで文字輪郭をくっきり縁取る
        ctx.shadowColor = line.dropShadowColor ?? 'rgba(2, 6, 23, 0.95)';
        ctx.shadowBlur = line.dropShadowBlur ?? 10;
        ctx.shadowOffsetX = line.dropShadowOffsetX ?? 0;
        ctx.shadowOffsetY = line.dropShadowOffsetY ?? (line.backdropShadowBlur ? 2 : 0);
        ctx.lineWidth = line.outerStrokeWidth ?? 16;
        ctx.strokeStyle = line.outerStrokeColor ?? '#030816';
        ctx.strokeText(line.text, cx, y);
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;

        if (line.neonStrokeColor && (line.innerStrokeWidth ?? 6) > 0) {
          ctx.lineWidth = line.innerStrokeWidth ?? 6;
          ctx.strokeStyle = line.neonStrokeColor;
          ctx.strokeText(line.text, cx, y);
        }

        if (Array.isArray(line.gradColors) && line.gradColors.length >= 2) {
          const halfH = (line.fontSize ?? 52) * 0.55;
          const grad = ctx.createLinearGradient(cx, y - halfH, cx, y + halfH);
          line.gradColors.forEach((col, idx) => {
            grad.addColorStop(idx / (line.gradColors.length - 1), col);
          });
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = line.fillColor || '#ffffff';
        }
        ctx.fillText(line.text, cx, y);
      } else if (mode === 'core') {
        // 前面ネオン管コア層：滲みを抑え、文字芯だけを控えめに加算発光させる
        ctx.shadowColor = line.glowColor;
        ctx.shadowBlur = muted ? 2 : (line.coreBlur ?? 5);
        ctx.fillStyle = line.coreColor || '#ffffff';
        ctx.fillText(line.text, cx, y);
        ctx.shadowBlur = 0;
      }
      if ('letterSpacing' in ctx) {
        ctx.letterSpacing = '0px';
      }
    }
  };

  drawLines(glowCanvas, 'glow');
  drawLines(baseCanvas, 'base');
  drawLines(coreCanvas, 'core');

  const mkTex = canvas => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  };
  const glowTex = mkTex(glowCanvas);
  const baseTex = mkTex(baseCanvas);
  const coreTex = mkTex(coreCanvas);

  const resolvedGlowOp = glowOpacityFactor ?? (muted ? 0.25 : 0.45);
  const resolvedGlowCol = glowColorScalar ?? (muted ? 0.45 : 0.88);
  const resolvedBaseCol = baseColorScalar ?? (muted ? 0.85 : 0.92);
  const resolvedCoreOp = coreOpacityFactor ?? (muted ? 0.18 : 0.34);
  const resolvedCoreCol = coreColorScalar ?? (muted ? 0.25 : 0.68);

  const planeGeo = new THREE.PlaneGeometry(width, height);
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: new THREE.Color(0xffffff).multiplyScalar(resolvedGlowCol),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const baseMat = new THREE.MeshBasicMaterial({
    map: baseTex,
    color: new THREE.Color(0xffffff).multiplyScalar(resolvedBaseCol),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    map: coreTex,
    color: new THREE.Color(0xffffff).multiplyScalar(resolvedCoreCol),
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const group = new THREE.Group();
  // 真上見下ろしカメラに対して少し起き上がった角度＋Z層差で3D立体ネオンサイン感を演出
  group.rotation.x = -PI / 2 + 0.14;

  const glowMesh = new THREE.Mesh(planeGeo, glowMat);
  glowMesh.position.z = -0.08;
  glowMesh.scale.set(1.04, 1.04, 1);
  glowMesh.renderOrder = 145;

  const baseMesh = new THREE.Mesh(planeGeo, baseMat);
  baseMesh.position.z = 0;
  baseMesh.renderOrder = 146;

  const coreMesh = new THREE.Mesh(planeGeo, coreMat);
  coreMesh.position.z = 0.06;
  coreMesh.renderOrder = 147;

  group.add(glowMesh, baseMesh, coreMesh);

  return {
    group,
    setVisual: (opacity, spike = 1.0) => {
      glowMat.opacity = opacity * resolvedGlowOp;
      glowMat.color.setScalar(resolvedGlowCol * spike);
      baseMat.opacity = opacity;
      baseMat.color.setScalar(muted ? resolvedBaseCol : (resolvedBaseCol + (spike - 1.0) * 0.08));
      coreMat.opacity = opacity * resolvedCoreOp;
      coreMat.color.setScalar(resolvedCoreCol * spike);
    },
    dispose: () => {
      planeGeo.dispose();
      glowTex.dispose();
      baseTex.dispose();
      coreTex.dispose();
      glowMat.dispose();
      baseMat.dispose();
      coreMat.dispose();
    },
  };
}

function spawnSupplyFloatingText(pos, mainText, mainColor, strokeGlow, opts = {}) {
  const muted = Boolean(opts.muted);
  const fontSize = opts.fontSize ?? 64;
  const textVisual = createNeon3DTextVisual({
    canvasWidth: 512,
    canvasHeight: 208,
    width: opts.width ?? 2.9,
    height: opts.height ?? 1.18,
    muted,
    lines: [
      {
        text: mainText,
        font: `900 ${fontSize}px "Orbitron", "Noto Sans JP", monospace, sans-serif`,
        fontSize,
        y: 104,
        glowColor: strokeGlow,
        glowBlur: muted ? 8 : 20,
        outerStrokeWidth: 16,
        neonStrokeColor: mainColor,
        innerStrokeWidth: 5,
        gradColors: muted ? ['#e2e8f0', '#cbd5e1'] : ['#f0fdfa', mainColor],
        coreColor: muted ? '#cbd5e1' : mainColor,
      },
    ],
  });

  const textGroup = textVisual.group;
  textGroup.position.set(pos.x, pos.y, pos.z);
  scene.add(textGroup);

  registerTempEffect(textGroup, scene, () => {
    textVisual.dispose();
  });

  const startY = pos.y;
  const startZ = pos.z;

  gameState.animations.push({
    age: 0,
    duration: opts.duration ?? 58,
    update: p => {
      if (!textGroup.parent) return;
      const pop = p < 0.22
        ? 0.42 + 0.76 * (1 - M.pow(1 - p / 0.22, 3))
        : (p < 0.4 ? 1.18 - 0.18 * ((p - 0.22) / 0.18) : 1.0);
      const fade = p < 0.65 ? 1.0 : max(0, 1 - (p - 0.65) / 0.35);
      const opacity = min(1, p / 0.10) * fade;
      const spike = (!muted && p < 0.18) ? 1.0 + 0.22 * M.sin((p / 0.18) * PI) : 1.0;

      textGroup.scale.setScalar(pop);
      textGroup.position.set(pos.x, startY + p * (opts.riseY ?? 1.55), startZ - p * (opts.driftZ ?? 0.55));
      textVisual.setVisual(opacity, spike);
    },
    onComplete: () => {
      cleanupTempEffect(textGroup);
    },
  });
}

function spawnSupplyShockwaveRing(pos, colorHex, opts = {}) {
  const geo = new THREE.RingGeometry(opts.innerR ?? 0.255, opts.outerR ?? 0.28, 48);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: opts.opacity ?? 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: false,
    blending: opts.muted ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(geo, mat);
  ring.rotation.x = -PI / 2;
  ring.position.set(pos.x, opts.y ?? 0.05, pos.z);
  ring.renderOrder = 105;
  scene.add(ring);

  registerTempEffect(ring, scene, () => {
    geo.dispose();
    mat.dispose();
  });

  gameState.animations.push({
    age: 0,
    duration: opts.duration ?? 30,
    update: p => {
      if (!ring.parent) return;
      ring.scale.setScalar(0.6 + p * (opts.maxScale ?? 3.1));
      mat.opacity = (opts.opacity ?? 0.92) * max(0, 1 - p);
    },
    onComplete: () => {
      cleanupTempEffect(ring);
    },
  });
}

function spawnSupplyLightPillar(pos, colorHex) {
  const geo = new THREE.CylinderGeometry(0.22, 0.36, 1.8, 18, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pillar = new THREE.Mesh(geo, mat);
  pillar.position.set(pos.x, 0.9, pos.z);
  pillar.renderOrder = 102;
  scene.add(pillar);

  registerTempEffect(pillar, scene, () => {
    geo.dispose();
    mat.dispose();
  });

  gameState.animations.push({
    age: 0,
    duration: 28,
    update: p => {
      if (!pillar.parent) return;
      const w = 1 - p * 0.72;
      pillar.scale.set(w, 0.4 + p * 1.2, w);
      pillar.position.y = 0.45 + p * 0.85;
      mat.opacity = 0.72 * max(0, 1 - p);
    },
    onComplete: () => {
      cleanupTempEffect(pillar);
    },
  });
}

/**
 * 補給カプセルの取得／空振り消滅エフェクトを再生し、完了後に3Dリソースを完全破棄する
 */
export function playSupplyCapsuleConsumeEffect(result) {
  if (!result) return;
  const def = SUPPLY_CAPSULE_VISUAL_DEFS[result.type] || SUPPLY_CAPSULE_VISUAL_DEFS.hp;
  const meshes = gameState.supplyCapsuleMeshes || [];
  const idx = meshes.findIndex(m => m?.userData?.uid === result.uid);
  const mesh = idx !== -1 ? meshes.splice(idx, 1)[0] : null;
  const baseX = (result.x ?? 0) + 0.5;
  const baseZ = (result.z ?? 0) + 0.5;
  const pos = V3(baseX, 0.35, baseZ);

  if (mesh) {
    mesh.userData.isConsuming = true;
    registerTempEffect(mesh, scene, () => disposeBoardObject(mesh));
  }

  if (result.triggered) {
    const runBurst = () => {
      if (mesh) mesh.visible = false;
      playSupplyCapsulePickupSound();
      spawnSupplyShockwaveRing(pos, def.emissiveHex, { innerR: 0.255, outerR: 0.28, maxScale: 3.1, duration: 30 });
      spawnSupplyShockwaveRing(pos, def.accentHex, { innerR: 0.215, outerR: 0.235, maxScale: 2.2, duration: 22, opacity: 0.72 });
      spawnSupplyLightPillar(pos, def.emissiveHex);
      spawnSupplyTwinkleParticles(pos, def.emissiveHex, 34, 0.09, 0.11, { spread: 0.42, upwardBias: 0.045, vyScale: 1.35, maxAge: 52 });
      spawnSupplyTwinkleParticles(pos, 0xffffff, 18, 0.075, 0.095, { spread: 0.38, upwardBias: 0.06, vyScale: 1.5, maxAge: 46 });
      spawnSupplyFloatingText(
        V3(baseX, 0.75, baseZ),
        result.floatText || '+1',
        def.glowCss,
        def.glowCss
      );
      if (result.type === 'energy') {
        spawnEnergyRecoveryParticles({ worldPos: pos, amount: 2 });
      }
      if (mesh) cleanupTempEffect(mesh);
    };

    if (mesh) {
      gameState.animations.push({
        age: 0,
        duration: 14,
        update: p => {
          if (!mesh.parent) return;
          const sc = p < 0.35 ? 1 + (p / 0.35) * 0.35 : max(0.01, 1.35 * (1 - (p - 0.35) / 0.65));
          mesh.scale.setScalar(sc);
          mesh.position.y = p * 0.25;
        },
        onComplete: runBurst,
      });
    } else {
      runBurst();
    }
  } else {
    const runMiss = () => {
      if (mesh) mesh.visible = false;
      playSupplyCapsuleMissSound();
      spawnSupplyShockwaveRing(pos, 0x94a3b8, { innerR: 0.23, outerR: 0.255, maxScale: 2.0, duration: 24, opacity: 0.45, muted: true });
      spawnSupplyTwinkleParticles(pos, 0x94a3b8, 18, 0.065, 0.06, { spread: 0.35, upwardBias: 0.025, vyScale: 0.9, maxAge: 44, maxOpacity: 0.55, brightness: 1.0 });
      spawnSupplyFloatingText(
        V3(baseX, 0.65, baseZ),
        result.floatText || 'FULL',
        '#cbd5e1',
        '#475569',
        { muted: true, riseY: 0.95, driftZ: 0.3, fontSize: 48 }
      );
      if (mesh) cleanupTempEffect(mesh);
    };

    if (mesh) {
      const animatedMaterials = mesh.userData?.animatedMaterials || [];
      animatedMaterials.forEach(item => {
        if (!item.origColor && item.mat.color) item.origColor = item.mat.color.clone();
        if (!item.origEmissive && item.mat.emissive) item.origEmissive = item.mat.emissive.clone();
      });
      const mutedCol = new THREE.Color(0x64748b);
      const darkCol = new THREE.Color(0x1e293b);
      gameState.animations.push({
        age: 0,
        duration: 24,
        update: p => {
          if (!mesh.parent) return;
          const jitter = M.sin(p * PI * 18) * 0.06 * (1 - p);
          mesh.position.set(baseX + jitter, p * 0.12, baseZ);
          mesh.scale.setScalar(max(0.05, 1 - p * 0.75));
          animatedMaterials.forEach(item => {
            if (item.origColor && item.mat.color) {
              item.mat.color.copy(item.origColor).lerp(mutedCol, min(1, p * 1.5));
            }
            if (item.origEmissive && item.mat.emissive) {
              item.mat.emissive.copy(item.origEmissive).lerp(darkCol, min(1, p * 1.6));
            }
            if ('emissiveIntensity' in item.mat && item.baseEmissive !== undefined) {
              item.mat.emissiveIntensity = item.baseEmissive * max(0, 1 - p * 1.4);
            }
            if (item.mat.transparent) {
              item.mat.opacity = item.baseOpacity * max(0, 1 - p);
            }
          });
        },
        onComplete: runMiss,
      });
    } else {
      runMiss();
    }
  }
}
export const sharedDotGeo = new THREE.RingGeometry(0.08, 0.17, 20);

export function createGoalFrameGroup(points, x, z, rot, isFlipped) {
  const group = new THREE.Group();
  group.rotation.set(PI / 2, 0, rot);
  if (isFlipped) group.scale.x = -1;
  group.position.set(x, 0.02, z);
  const cx = points.reduce((s, v) => s + v.x, 0) / points.length;
  const cy = points.reduce((s, v) => s + v.y, 0) / points.length;
  const outerRibbon = createNeonFrameRibbon(points, 0.11, 0.02, 0x00ffaa, 0.9);
  outerRibbon.renderOrder = 6;
  const innerPoints = points.map(p => V2(cx + (p.x - cx) * 0.84, cy + (p.y - cy) * 0.84));
  const innerRibbon = createNeonFrameRibbon(innerPoints, 0.045, 0.015, 0x00d2d3, 0.55);
  innerRibbon.renderOrder = 5;
  const cornerDots = points.map(p => {
    const dot = new THREE.Mesh(sharedDotGeo, new THREE.MeshBasicMaterial({
      color: 0x00ffaa,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    dot.position.set(p.x, p.y, -0.025);
    dot.renderOrder = 7;
    group.add(dot);
    return dot;
  });
  group.add(outerRibbon, innerRibbon);
  group.userData = { localPoints: points, outerRibbon, innerRibbon, cornerDots };
  return group;
}

export function createPanelAndHole(points, initPos, rotP, holePos, rotH, isFlipped, id) {
  const hMesh = createGoalFrameGroup(points, holePos.x, holePos.z, rotH, isFlipped);
  hMesh.userData.pairId = id;
  clampMeshToGrid(hMesh);
  scene.add(hMesh);
  gameState.holeMeshes.push(hMesh);
  const shape = new THREE.Shape(points);
  const pMat = new THREE.MeshPhysicalMaterial({
    color: 0x00d2d3,
    metalness: 0.6,
    roughness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    side: THREE.DoubleSide,
    emissive: 0x00d2d3,
    emissiveIntensity: 0.2,
    transparent: true,
    opacity: 1.0
  });
  const pGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  pGeo.computeBoundingBox();
  pGeo.computeBoundingSphere();
  const pMesh = new THREE.Mesh(pGeo, pMat);
  pMesh.castShadow = pMesh.receiveShadow = true;
  pMesh.rotation.set(PI / 2, 0, rotP);
  pMesh.position.set(initPos.x, 0, initPos.z);
  const pEdgeLines = new THREE.LineSegments(new THREE.EdgesGeometry(pMesh.geometry), new THREE.LineBasicMaterial({ color: 0xffa500, linewidth: 2, transparent: true, opacity: 0 }));
  const rimRibbon = createNeonFrameRibbon(points, 0.12, 0.34, 0x00ffff, 0.0);
  rimRibbon.userData.surfaceHeight = 0.34; // 床上（上面 y=0）からのリボン高さ。姿勢に応じて syncPanelSurfaceHeight が補正する
  pMesh.add(pEdgeLines, rimRibbon);
  pMesh.userData = {
    id,
    pairId: id,
    localPoints: points,
    initialMatColor: 0x00d2d3,
    edgeLines: pEdgeLines,
    rimRibbon
  };
  clampMeshToGrid(pMesh);
  strictSnap(pMesh);
  scene.add(pMesh);
  gameState.panelMeshes.push(pMesh);
  return { pMesh, hMesh };
}

export const titleDemoGroup = new THREE.Group();
boardGroup.add(titleDemoGroup);
[
  { key: 'TRI_ISO', x: -6, z: 5, rot: 0, isFlipped: false, isPanel: true },
  { key: 'TRI_ISO', x: 2, z: -2, rot: PI / 2, isFlipped: false, isPanel: false },
  { key: 'QUAD_CONCAVE', x: 6, z: 5, rot: PI, isFlipped: false, isPanel: true },
  { key: 'QUAD_CONCAVE', x: -2, z: -3, rot: 0, isFlipped: true, isPanel: false }
].forEach(item => {
  const pts = getShapePoints(item.key);
  if (item.isPanel) {
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(pts), extrudeSettings), new THREE.MeshPhysicalMaterial({
      color: 0x00d2d3,
      metalness: 0.6,
      roughness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      side: THREE.DoubleSide,
      emissive: 0x00d2d3,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.9
    }));
    mesh.rotation.set(PI / 2, 0, item.rot);
    if (item.isFlipped) mesh.scale.x = -1;
    mesh.position.set(item.x, 0, item.z);
    mesh.add(createNeonFrameRibbon(pts, 0.11, 0.34, 0x00ffff, 0.75));
    titleDemoGroup.add(mesh);
  } else {
    titleDemoGroup.add(createGoalFrameGroup(pts, item.x, item.z, item.rot, item.isFlipped));
  }
});

export function setupTitleBackdrop() {
  isRewardStageActive = false;
  boardGroup.visible = true;
  boardGroup.rotation.set(0, 0, 0);
  titleDemoGroup.visible = true;
  controls.enabled = false;
  camera.up.set(0, 1, 0);
  camera.position.set(0, 21, 23);
  controls.target.set(0, 0, 0);
  camera.lookAt(0, 0, 0);
}

setupTitleBackdrop();

/**
 * 報酬開封画面（#run-reward-screen）向けに既存 WebGLRenderer / scene のカメラと背景を整える
 * （WebGLコンテキストの新規生成・多重生成を行わず既存の #canvas-container を再利用する）
 */
export function prepareReward3dStage() {
  isRewardStageActive = true;
  clearAllTempEffects();
  boardGroup.visible = false;
  titleDemoGroup.visible = false;
  controls.enabled = false;
  camera.up.set(0, 1, 0);
  controls.target.set(0, 0.6, 0);
  camera.position.set(0, 5.2, 14.8);
  camera.lookAt(0, 0.6, 0);
}

/**
 * 報酬開封画面の3Dステージを終了し、盤面表示状態を復帰する
 */
export function leaveReward3dStage() {
  isRewardStageActive = false;
  clearAllTempEffects();
  boardGroup.visible = true;
}

// --- ボス戦：パネルゴール時の緑の光弾飛翔 → 火花爆発 → ボスHP被弾演出（コンボ段階強化） ---
let bossBeamCanvas = null;
let bossBeamRafId = null;
let bossBeamLastTime = 0;
let bossBeamHitStopUntil = 0;
const activeBossBeams = [];
const activeBossSparks = [];
const activeBossShockwaves = [];
const activeBossFlashes = [];
const bossBeamIdleResolvers = [];

function notifyBossBeamsIdleIfEmpty() {
  if (
    activeBossBeams.length === 0 &&
    activeBossSparks.length === 0 &&
    activeBossShockwaves.length === 0 &&
    activeBossFlashes.length === 0
  ) {
    while (bossBeamIdleResolvers.length > 0) {
      const fn = bossBeamIdleResolvers.shift();
      try {
        fn();
      } catch {
        // ignore resolver error
      }
    }
  }
}

/**
 * 飛翔中のボスダメージ光弾がすべて着弾し、主要爆発が収束するまで待機する
 * @returns {Promise<void>}
 */
export function waitForAllBossBeams() {
  if (activeBossBeams.length === 0) return Promise.resolve();
  return new Promise(resolve => {
    bossBeamIdleResolvers.push(resolve);
  });
}

/**
 * UNDO・リトライ・ステージ終了時に再生中のボスダメージ光弾演出を即座に破棄する
 */
export function cancelAllBossDamageBeams() {
  activeBossBeams.length = 0;
  activeBossSparks.length = 0;
  activeBossShockwaves.length = 0;
  activeBossFlashes.length = 0;
  bossBeamHitStopUntil = 0;
  if (bossBeamCanvas) {
    const ctx = bossBeamCanvas.getContext('2d');
    ctx?.setTransform(1, 0, 0, 1, 0, 0);
    ctx?.clearRect(0, 0, bossBeamCanvas.width, bossBeamCanvas.height);
    bossBeamCanvas.style.display = 'none';
  }
  if (bossBeamRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(bossBeamRafId);
  }
  bossBeamRafId = null;
  bossBeamLastTime = 0;
  while (bossBeamIdleResolvers.length > 0) {
    const fn = bossBeamIdleResolvers.shift();
    try {
      fn();
    } catch {
      // ignore
    }
  }
}

/**
 * I15: 大型爆発・爆風 [爆発・大]
 * コンボ段階（tier 1〜4）に応じてローパス周波数・余韻・サブベースゲインを段階強化する
 */
function playBossImpactExplosionSE(tier = 1) {
  if (typeof viewHooks.playBossImpactSound === 'function') {
    viewHooks.playBossImpactSound(tier);
    return;
  }
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  const ctx = window.__sfxCtx || (window.__sfxCtx = new AudioCtx());
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume();

  const t = ctx.currentTime;
  const scaleByTier = [0, 0.58, 0.76, 0.92, 1.08];
  const power = scaleByTier[min(4, max(1, tier))] || 0.76;
  const durSec = tier >= 4 ? 1.32 : (tier === 3 ? 1.2 : (tier === 2 ? 0.92 : 0.68));
  const startCutoff = tier >= 4 ? 1850 : (tier === 3 ? 1400 : (tier === 2 ? 1150 : 920));

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  comp.connect(ctx.destination);

  const len = Math.floor(ctx.sampleRate * durSec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
  }
  const ns = ctx.createBufferSource();
  ns.buffer = buf;

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(startCutoff, t);
  lp.frequency.exponentialRampToValueAtTime(90, t + durSec * 0.92);

  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(256);
  const drive = 3.6 + tier * 0.6;
  for (let i = 0; i < 256; i++) {
    const x = (i * 2) / 256 - 1;
    curve[i] = Math.tanh(x * drive);
  }
  shaper.curve = curve;

  const ng = ctx.createGain();
  ng.gain.value = 0.56 * power;
  ns.connect(lp).connect(shaper).connect(ng).connect(comp);
  ns.start(t);
  ns.onended = () => {
    try {
      ns.disconnect();
      lp.disconnect();
      shaper.disconnect();
      ng.disconnect();
    } catch {
      // ignore
    }
  };

  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.setValueAtTime(88 + tier * 5, t);
  o.frequency.exponentialRampToValueAtTime(20, t + min(0.75, durSec * 0.65));
  g.gain.setValueAtTime(0.66 * power, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + min(0.92, durSec * 0.78));
  o.connect(g).connect(comp);
  o.start(t);
  o.stop(t + min(0.96, durSec * 0.82));
  o.onended = () => {
    try {
      o.disconnect();
      g.disconnect();
      comp.disconnect();
    } catch {
      // ignore
    }
  };
}

function ensureBossBeamOverlayCanvas() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  if (!bossBeamCanvas || !bossBeamCanvas.isConnected) {
    bossBeamCanvas = document.getElementById('boss-beam-overlay-canvas');
    if (!bossBeamCanvas) {
      bossBeamCanvas = document.createElement('canvas');
      bossBeamCanvas.id = 'boss-beam-overlay-canvas';
      Object.assign(bossBeamCanvas.style, {
        position: 'fixed',
        inset: '0',
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: '496',
        display: 'none',
      });
      document.body?.appendChild(bossBeamCanvas);
    }
  }
  const dpr = isLiteRenderActive() ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.floor(window.innerWidth * dpr));
  const h = Math.max(1, Math.floor(window.innerHeight * dpr));
  if (bossBeamCanvas.width !== w || bossBeamCanvas.height !== h) {
    bossBeamCanvas.width = w;
    bossBeamCanvas.height = h;
  }
  bossBeamCanvas.style.display = 'block';
  return { canvas: bossBeamCanvas, dpr };
}

function getBossHpTargetScreenPos() {
  const targetEl =
    document.querySelector('#boss-hud .boss-hp-card') ||
    $('boss-current-hp') ||
    $('boss-hud');
  const rect = targetEl?.getBoundingClientRect?.();
  if (rect && rect.width > 0 && rect.height > 0) {
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
      el: targetEl,
    };
  }
  return {
    x: (typeof window !== 'undefined' ? window.innerWidth : 1280) - 110,
    y: 112,
    el: null,
  };
}

function triggerBossHpCardImpactVisual(targetEl, tier = 1) {
  const card = targetEl?.closest?.('.boss-hp-card') || document.querySelector('#boss-hud .boss-hp-card');
  if (!card) return;
  card.classList.remove('boss-hp-hit', 'hit-tier-1', 'hit-tier-2', 'hit-tier-3', 'hit-tier-4');
  void card.offsetWidth;
  card.classList.add('boss-hp-hit', 'hit-tier-' + min(4, max(1, tier)));
  clearTimeout(card._bossHitTimer);
  card._bossHitTimer = setTimeout(() => {
    card.classList.remove('boss-hp-hit', 'hit-tier-1', 'hit-tier-2', 'hit-tier-3', 'hit-tier-4');
  }, 560);
}

function spawnBossImpactExplosion2D(x, y, tier = 1) {
  const lite = isLiteRenderActive();
  const baseCount = tier >= 4 ? 84 : (tier === 3 ? 56 : (tier === 2 ? 34 : 18));
  const scaledBase = round(baseCount * bossComboTuning.explosionSparkMult);
  const count = scaledBase <= 0 ? 0 : (lite ? max(6, Math.ceil(scaledBase * 0.4)) : scaledBase);
  const speedScale = 1 + (tier - 1) * 0.26;

  // 放射状火花ストリーク（緑〜エメラルド〜白熱コア）
  const palettes = [
    ['16, 185, 129', '110, 231, 183', '236, 253, 245'],
    ['0, 255, 136', '52, 211, 153', '255, 255, 255'],
    ['0, 255, 170', '56, 189, 248', '255, 255, 255'],
    ['52, 211, 153', '254, 240, 138', '255, 255, 255'],
  ];
  const pal = palettes[min(3, max(0, tier - 1))];

  for (let i = 0; i < count; i++) {
    const angle = rnd() * PI * 2;
    const spd = (2.4 + rnd() * 7.8) * speedScale;
    const rgb = pal[i % pal.length];
    activeBossSparks.push({
      x: x + (rnd() - 0.5) * (8 + tier * 3),
      y: y + (rnd() - 0.5) * (8 + tier * 3),
      prevX: x,
      prevY: y,
      vx: M.cos(angle) * spd,
      vy: M.sin(angle) * spd - (0.6 + rnd() * 1.2),
      gravity: 0.14 + rnd() * 0.08,
      drag: 0.93 + rnd() * 0.03,
      width: (1.5 + rnd() * 2.2) * (1 + (tier - 1) * 0.16),
      rgb,
      ageMs: 0,
      maxAgeMs: (320 + rnd() * 280) * (1 + (tier - 1) * 0.12),
    });
  }

  // 多重衝撃波リング
  const ringTotal = lite ? min(2, tier) : (tier >= 4 ? 3 : (tier >= 2 ? 2 : 1));
  for (let r = 0; r < ringTotal; r++) {
    activeBossShockwaves.push({
      x,
      y,
      delayMs: r * 55,
      ageMs: 0,
      maxAgeMs: 280 + tier * 45 + r * 50,
      startR: 8 + r * 4,
      endR: (48 + tier * 24) * (1 + r * 0.28) * bossComboTuning.shockwaveMult,
      lineWidth: (3.2 + tier * 0.7) * (1 - r * 0.2),
      rgb: r === 0 ? '220, 255, 240' : '16, 255, 160',
    });
  }

  // 着弾閃光フラッシュ
  activeBossFlashes.push({
    x,
    y,
    ageMs: 0,
    maxAgeMs: 110 + tier * 25,
    radius: 42 + tier * 22,
    rgb: tier >= 4 ? '236, 253, 245' : '52, 211, 153',
  });

  // 高コンボ時は軽微カメラシェイク＋短時間ヒットストップ
  if (tier >= 3 && !lite && bossComboTuning.shakeEnabled) {
    document.body.classList.remove('boss-spawn-shake');
    void document.body.offsetWidth;
    document.body.classList.add('boss-spawn-shake');
    clearTimeout(document.body._bossBeamShakeTimer);
    document.body._bossBeamShakeTimer = setTimeout(() => {
      document.body.classList.remove('boss-spawn-shake');
    }, 420);
  }
  if (tier >= 4 && !lite && bossComboTuning.hitStopMs > 0 && typeof performance !== 'undefined') {
    bossBeamHitStopUntil = performance.now() + bossComboTuning.hitStopMs;
  }
}

function drawLightningArc2D(ctx, x0, y0, x1, y1, jaggedness, rgb, alpha, lineWidth = 1.6) {
  const segs = 6;
  ctx.save();
  ctx.strokeStyle = 'rgba(' + rgb + ', ' + alpha + ')';
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = hypot2D(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    const off = (rnd() - 0.5) * 2 * jaggedness;
    ctx.lineTo(x0 + dx * t + nx * off, y0 + dy * t + ny * off);
  }
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}

function tickBossBeamOverlay(now) {
  const overlay = ensureBossBeamOverlayCanvas();
  if (!overlay) {
    bossBeamRafId = null;
    notifyBossBeamsIdleIfEmpty();
    return;
  }
  const { canvas, dpr } = overlay;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bossBeamRafId = null;
    notifyBossBeamsIdleIfEmpty();
    return;
  }

  const rawDtMs = bossBeamLastTime ? min(48, max(1, now - bossBeamLastTime)) : 16.67;
  bossBeamLastTime = now;
  const isHitStopped = now < bossBeamHitStopUntil;
  const dtMs = (isHitStopped ? rawDtMs * 0.15 : rawDtMs) * bossComboTuning.timeScale;
  const dtFrames = dtMs / 16.67;
  const lite = isLiteRenderActive();

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.scale(dpr, dpr);
  ctx.globalCompositeOperation = 'lighter';

  // 1. 飛翔中の緑エネルギー光弾＆軌跡
  for (let i = activeBossBeams.length - 1; i >= 0; i--) {
    const b = activeBossBeams[i];
    b.elapsedMs += dtMs;
    const rawP = min(1, max(0, b.elapsedMs / b.durationMs));
    // 加速イージング（初速から目標へ一気に収束する）
    const p = rawP * rawP * (2.2 - 1.2 * rawP);
    const inv = 1 - p;

    const target = getBossHpTargetScreenPos();
    const endX = target.x;
    const endY = target.y;
    const ctrlX = (b.startX + endX) * 0.5 + b.ctrlOffsetX;
    const ctrlY = (b.startY + endY) * 0.5 + b.ctrlOffsetY;

    const baseX = inv * inv * b.startX + 2 * inv * p * ctrlX + p * p * endX;
    const baseY = inv * inv * b.startY + 2 * inv * p * ctrlY + p * p * endY;
    const tx = 2 * inv * (ctrlX - b.startX) + 2 * p * (endX - ctrlX);
    const ty = 2 * inv * (ctrlY - b.startY) + 2 * p * (endY - ctrlY);
    const tLen = hypot2D(tx, ty) || 1;
    const nx = -ty / tLen;
    const ny = tx / tLen;

    const waveAmp = b.tier >= 2 ? (8 + b.tier * 4) * (b.waveAmpMult ?? 1) * M.sin(p * PI) : 0;
    const wave = waveAmp * M.sin(p * PI * (2 + b.tier * 0.7) + b.phase);
    const x = baseX + nx * wave;
    const y = baseY + ny * wave;

    b.trail.push({ x, y });
    const maxTrail = lite ? 8 : (12 + b.tier * 4);
    if (b.trail.length > maxTrail) b.trail.shift();

    // メイントレイル（緑の光の尾）
    if (b.trail.length >= 2) {
      for (let k = 1; k < b.trail.length; k++) {
        const ratio = k / b.trail.length;
        const p0 = b.trail[k - 1];
        const p1 = b.trail[k];
        ctx.strokeStyle = 'rgba(16, 255, 148, ' + (ratio * (0.45 + b.tier * 0.1)) + ')';
        ctx.lineWidth = b.orbRadius * 1.15 * ratio;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        if (b.tier >= 2) {
          ctx.strokeStyle = 'rgba(220, 255, 240, ' + (ratio * 0.65) + ')';
          ctx.lineWidth = b.orbRadius * 0.42 * ratio;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
    }

    // Tier 3以上：螺旋衛星オーブ
    if (b.tier >= 3 && !lite) {
      const satCount = b.tier >= 4 ? 2 : 1;
      for (let s = 0; s < satCount; s++) {
        const theta = p * PI * 10 + s * PI + b.phase;
        const orbitR = (14 + b.tier * 4) * M.sin(p * PI);
        const sx = x + nx * M.cos(theta) * orbitR;
        const sy = y + ny * M.cos(theta) * orbitR;
        const sGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, 12);
        sGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        sGrad.addColorStop(0.45, 'rgba(0, 255, 170, 0.85)');
        sGrad.addColorStop(1, 'rgba(0, 255, 170, 0)');
        ctx.fillStyle = sGrad;
        ctx.beginPath();
        ctx.arc(sx, sy, 12, 0, PI * 2);
        ctx.fill();
      }
    }

    // Tier 4以上：電撃アーク放電
    if (b.tier >= 4 && !lite && rnd() < 0.72) {
      const arcAng = rnd() * PI * 2;
      const arcDist = 26 + rnd() * 28;
      drawLightningArc2D(
        ctx,
        x,
        y,
        x + M.cos(arcAng) * arcDist,
        y + M.sin(arcAng) * arcDist,
        9,
        '167, 243, 208',
        0.85,
        1.7
      );
    }

    // 飛翔中の微細緑パーティクル放出
    if (!lite && rnd() < 0.45 + b.tier * 0.12) {
      activeBossSparks.push({
        x: x + (rnd() - 0.5) * 8,
        y: y + (rnd() - 0.5) * 8,
        prevX: x,
        prevY: y,
        vx: (rnd() - 0.5) * 1.8 - (tx / tLen) * 1.2,
        vy: (rnd() - 0.5) * 1.8 - (ty / tLen) * 1.2,
        gravity: 0.03,
        drag: 0.94,
        width: 1.5 + b.tier * 0.3,
        rgb: '52, 211, 153',
        ageMs: 0,
        maxAgeMs: 220 + rnd() * 140,
      });
    }

    // 光弾本体（外周ネオングリーンハロー＋白熱コア）
    const haloR = b.orbRadius * (2.4 + b.tier * 0.25);
    const grad = ctx.createRadialGradient(x, y, 0, x, y, haloR);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.24, 'rgba(110, 255, 180, 0.95)');
    grad.addColorStop(0.58, 'rgba(16, 185, 129, 0.45)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.beginPath();
    ctx.arc(x, y, b.orbRadius * 0.48, 0, PI * 2);
    ctx.fill();

    // 着弾判定
    if (rawP >= 1) {
      activeBossBeams.splice(i, 1);
      playBossImpactExplosionSE(b.tier);
      spawnBossImpactExplosion2D(endX, endY, b.tier);
      triggerBossHpCardImpactVisual(target.el, b.tier);
      triggerBossCoreDamageGlow(b.tier);
      b.onImpact?.({
        comboCount: b.comboCount,
        damage: b.damage,
        tier: b.tier,
      });
      viewHooks.onBossBeamImpact?.({
        comboCount: b.comboCount,
        damage: b.damage,
        tier: b.tier,
      });
      if (activeBossBeams.length === 0) {
        notifyBossBeamsIdleIfEmpty();
      }
    }
  }

  // 2. 着弾閃光フラッシュ
  for (let i = activeBossFlashes.length - 1; i >= 0; i--) {
    const fl = activeBossFlashes[i];
    fl.ageMs += dtMs;
    if (fl.ageMs >= fl.maxAgeMs) {
      activeBossFlashes.splice(i, 1);
      continue;
    }
    const p = fl.ageMs / fl.maxAgeMs;
    const alpha = (1 - p) * 0.95;
    const r = fl.radius * (0.4 + p * 0.85);
    const fGrad = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, r);
    fGrad.addColorStop(0, 'rgba(255, 255, 255, ' + alpha + ')');
    fGrad.addColorStop(0.35, 'rgba(' + fl.rgb + ', ' + (alpha * 0.85) + ')');
    fGrad.addColorStop(1, 'rgba(' + fl.rgb + ', 0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(fl.x, fl.y, r, 0, PI * 2);
    ctx.fill();
  }

  // 3. 衝撃波リング
  for (let i = activeBossShockwaves.length - 1; i >= 0; i--) {
    const sw = activeBossShockwaves[i];
    if (sw.delayMs > 0) {
      sw.delayMs -= dtMs;
      continue;
    }
    sw.ageMs += dtMs;
    if (sw.ageMs >= sw.maxAgeMs) {
      activeBossShockwaves.splice(i, 1);
      continue;
    }
    const p = sw.ageMs / sw.maxAgeMs;
    const ease = 1 - M.pow(1 - p, 2.4);
    const r = sw.startR + (sw.endR - sw.startR) * ease;
    const alpha = (1 - p) * 0.92;
    ctx.strokeStyle = 'rgba(' + sw.rgb + ', ' + alpha + ')';
    ctx.lineWidth = max(0.8, sw.lineWidth * (1 - p * 0.65));
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, r, 0, PI * 2);
    ctx.stroke();
  }

  // 4. 火花パーティクル（速度方向ストリーク＋先端コア）
  for (let i = activeBossSparks.length - 1; i >= 0; i--) {
    const sp = activeBossSparks[i];
    sp.ageMs += dtMs;
    if (sp.ageMs >= sp.maxAgeMs) {
      activeBossSparks.splice(i, 1);
      continue;
    }
    sp.prevX = sp.x;
    sp.prevY = sp.y;
    const dragFactor = M.pow(sp.drag, dtFrames);
    sp.vx *= dragFactor;
    sp.vy = sp.vy * dragFactor + sp.gravity * dtFrames;
    sp.x += sp.vx * dtFrames;
    sp.y += sp.vy * dtFrames;

    const life = 1 - sp.ageMs / sp.maxAgeMs;
    const alpha = min(1, life * 1.25);
    ctx.strokeStyle = 'rgba(' + sp.rgb + ', ' + alpha + ')';
    ctx.lineWidth = sp.width * (0.45 + 0.55 * life);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sp.prevX - sp.vx * 0.65, sp.prevY - sp.vy * 0.65);
    ctx.lineTo(sp.x, sp.y);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, ' + (alpha * 0.9) + ')';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.width * 0.55 * life, 0, PI * 2);
    ctx.fill();
  }

  ctx.restore();

  if (
    activeBossBeams.length > 0 ||
    activeBossSparks.length > 0 ||
    activeBossShockwaves.length > 0 ||
    activeBossFlashes.length > 0
  ) {
    bossBeamRafId = requestAnimationFrame(tickBossBeamOverlay);
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.display = 'none';
    bossBeamRafId = null;
    bossBeamLastTime = 0;
    notifyBossBeamsIdleIfEmpty();
  }
}

/**
 * ボス戦でパネルをゴールした際、パネル位置から緑の光弾を飛ばしてボスHPへ着弾・火花爆発させる
 * @param {{ worldPos?: {x:number, y?:number, z:number}, comboCount?: number, damage?: number, onImpact?: Function }} [options]
 */
export function spawnBossDamageBeamEffect(options = {}) {
  const comboCount = max(1, Math.floor(Number(options?.comboCount) || 1));
  const tier = min(4, comboCount);
  const damage = max(1, Math.floor(Number(options?.damage) || comboCount));
  const onImpact = typeof options?.onImpact === 'function' ? options.onImpact : null;
  const target = getBossHpTargetScreenPos();

  if (typeof requestAnimationFrame !== 'function' || !ensureBossBeamOverlayCanvas()) {
    playBossImpactExplosionSE(tier);
    triggerBossHpCardImpactVisual(target.el, tier);
    triggerBossCoreDamageGlow(tier);
    onImpact?.({ comboCount, damage, tier });
    viewHooks.onBossBeamImpact?.({ comboCount, damage, tier });
    return;
  }

  let startX = (typeof window !== 'undefined' ? window.innerWidth : 1280) * 0.5;
  let startY = (typeof window !== 'undefined' ? window.innerHeight : 720) * 0.52;
  const wp = options?.worldPos;
  if (wp && typeof wp.x === 'number' && typeof wp.z === 'number' && camera) {
    camera.updateMatrixWorld();
    const proj = V3(wp.x, wp.y ?? 0.35, wp.z).project(camera);
    startX = (proj.x + 1) * 0.5 * window.innerWidth;
    startY = (1 - proj.y) * 0.5 * window.innerHeight;
  }

  const orbRadiusByTier = [0, 12, 16, 21, 26];
  const durationByTier = [0, 390, 370, 350, 330];
  const sign = comboCount % 2 === 0 ? -1 : 1;
  const ctrlOffsetX = sign * (42 + tier * 18);
  const ctrlOffsetY = -(55 + tier * 20);

  // 発射地点（パネル位置）の初期バースト火花
  const launchSparks = isLiteRenderActive() ? 6 : (10 + tier * 4);
  for (let i = 0; i < launchSparks; i++) {
    const ang = rnd() * PI * 2;
    const spd = 1.6 + rnd() * (2.6 + tier * 0.6);
    activeBossSparks.push({
      x: startX,
      y: startY,
      prevX: startX,
      prevY: startY,
      vx: M.cos(ang) * spd,
      vy: M.sin(ang) * spd,
      gravity: 0.04,
      drag: 0.92,
      width: 1.8 + tier * 0.25,
      rgb: '110, 231, 183',
      ageMs: 0,
      maxAgeMs: 240 + rnd() * 140,
    });
  }

  activeBossBeams.push({
    startX,
    startY,
    ctrlOffsetX,
    ctrlOffsetY,
    elapsedMs: 0,
    durationMs: max(60, round(durationByTier[tier] * bossComboTuning.beamDurationMult)),
    orbRadius: max(2, orbRadiusByTier[tier] * bossComboTuning.orbRadiusMult),
    waveAmpMult: bossComboTuning.waveAmpMult,
    tier,
    comboCount,
    damage,
    phase: rnd() * PI * 2,
    trail: [],
    onImpact,
  });

  if (bossBeamRafId === null) {
    bossBeamLastTime = 0;
    bossBeamRafId = requestAnimationFrame(tickBossBeamOverlay);
  }
}

/**
 * ボス戦にて同ターン2枚目以降のゴール発生時に 3D コンボポップアップとリング演出を表示する
 * @param {{x:number, y?:number, z:number}} worldPos ゴール中心付近のワールド座標
 * @param {number} comboCount 同ターン内の累計ゴール数（2以上）
 * @param {number} [comboDamage=0] 当該ゴールで与えたボスダメージ
 */
function createCircleLineGeometry(segments = 84) {
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const ang = (i / segments) * PI * 2;
    pts.push(V3(M.cos(ang), 0, M.sin(ang)));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function createThinNeonRingItem({
  baseGeo,
  colorHex,
  intensity = 2.8,
  y = 0.08,
  renderOrder = 112,
  startScale = 0.25,
  endScale = 3.2,
  maxOpacity = 0.96,
  fadeRate = 1.0,
  dashed = false,
  dashSize = 0.34,
  gapSize = 0.20,
}) {
  const col = new THREE.Color(colorHex).multiplyScalar(intensity);
  const mat = dashed
    ? new THREE.LineDashedMaterial({
        color: col,
        dashSize,
        gapSize,
        transparent: true,
        opacity: maxOpacity,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
      })
    : new THREE.LineBasicMaterial({
        color: col,
        transparent: true,
        opacity: maxOpacity,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        fog: false,
      });
  const line = new THREE.Line(baseGeo, mat);
  if (dashed) line.computeLineDistances();
  line.position.y = y;
  line.scale.setScalar(startScale);
  line.renderOrder = renderOrder;
  return { mesh: line, mat, startScale, endScale, maxOpacity, fadeRate };
}

function lerpHexColorCss(hexA, hexB, t) {
  const c = new THREE.Color(hexA).lerp(new THREE.Color(hexB), t);
  return `#${c.getHexString()}`;
}

function lerpHexColorInt(hexA, hexB, t) {
  return new THREE.Color(hexA).lerp(new THREE.Color(hexB), t).getHex();
}

function getBossComboVisualTheme(comboCount) {
  const t = THREE.MathUtils.clamp((comboCount - 2) / 3, 0, 1);
  return {
    fillColor: lerpHexColorCss('#fbbf24', '#f8fafc', t),
    glowColor: lerpHexColorCss('#f59e0b', '#e2e8f0', t),
    neonStrokeColor: lerpHexColorCss('#fcd34d', '#ffffff', t),
    coreColor: lerpHexColorCss('#fde68a', '#ffffff', t),
    primaryHex: lerpHexColorInt(0xffd166, 0xffffff, t),
    secondaryHex: lerpHexColorInt(0x00ffff, 0xe2e8f0, t),
    dashedHex: lerpHexColorInt(0xe0ffff, 0xffffff, t),
  };
}

export function spawnBossComboEffect(worldPos, comboCount = 2, comboDamage = 0) {
  if (comboCount < 2) return;
  const tuning = { ...bossComboTuning };
  const cx = THREE.MathUtils.clamp(worldPos?.x ?? 0, -7.2, 7.2);
  const cz = THREE.MathUtils.clamp(worldPos?.z ?? 0, -7.2, 7.2);

  const isLite = isLiteRenderActive();
  const theme = getBossComboVisualTheme(comboCount);
  // 盤面横の軸ラベル（addBoardCoordLabel）やHUDと統一した等幅フォント
  const comboFontFamily = '"Orbitron", "Consolas", ui-monospace, monospace, "Noto Sans JP", sans-serif';
  const axisLabelFontFamily = '"Orbitron", monospace, sans-serif';

  const comboLines = [
    {
      text: `COMBO x${comboCount}`,
      font: `500 78px ${comboFontFamily}`,
      fontSize: 78,
      letterSpacing: '2px',
      y: comboDamage > 0 ? 156 : 192,
      glowColor: theme.glowColor,
      glowBlur: 22,
      glowStrokeWidth: 5,
      backdropShadowBlur: 20,
      dropShadowBlur: 9,
      dropShadowOffsetY: 5,
      dropShadowColor: 'rgba(1, 4, 14, 0.98)',
      darkHaloWidth: 21,
      outerStrokeWidth: 13,
      outerStrokeColor: '#020612',
      neonStrokeColor: theme.neonStrokeColor,
      innerStrokeWidth: 1.0,
      fillColor: theme.fillColor,
      coreColor: theme.coreColor,
      coreBlur: 4,
    },
  ];
  if (comboDamage > 0) {
    comboLines.push({
      text: `BOSS DAMAGE +${comboDamage}`,
      font: `400 28px ${axisLabelFontFamily}`,
      fontSize: 28,
      letterSpacing: '2.5px',
      y: 218,
      glowColor: '#00f0ff',
      glowBlur: 20,
      glowStrokeWidth: 2,
      backdropShadowBlur: 14,
      dropShadowBlur: 6,
      dropShadowOffsetY: 3,
      dropShadowColor: 'rgba(1, 4, 14, 0.98)',
      darkHaloWidth: 14,
      outerStrokeWidth: 8,
      outerStrokeColor: '#020612',
      innerStrokeWidth: 0,
      fillColor: '#67e8f9',
      coreColor: '#a5f3fc',
      coreBlur: 5,
    });
  }

  const textVisual = createNeon3DTextVisual({
    canvasWidth: 768,
    canvasHeight: 384,
    width: 7.4,
    height: 3.7,
    lines: comboLines,
    glowOpacityFactor: 0.30,
    glowColorScalar: 0.78,
    baseColorScalar: 0.84,
    coreOpacityFactor: 0.12,
    coreColorScalar: 0.50,
  });

  const comboGroup = new THREE.Group();
  comboGroup.position.set(cx, 0.25, cz);
  scene.add(comboGroup);

  const textGroup = textVisual.group;
  textGroup.position.set(0, 1.45, 0);
  comboGroup.add(textGroup);

  // テキストの視認性を妨げない極細ネオン発光衝撃波リング
  const ringSegs = isLite ? 48 : 84;
  const baseRingGeo = createCircleLineGeometry(ringSegs);
  const comboRings = [
    createThinNeonRingItem({
      baseGeo: baseRingGeo,
      colorHex: theme.primaryHex,
      intensity: 2.8,
      y: 0.02,
      renderOrder: 105,
      startScale: 0.28 * tuning.ringScaleMult,
      endScale: 3.4 * tuning.ringScaleMult,
      maxOpacity: 0.96,
      fadeRate: 1.0,
    }),
    createThinNeonRingItem({
      baseGeo: baseRingGeo,
      colorHex: theme.secondaryHex,
      intensity: 3.0,
      y: 0.04,
      renderOrder: 106,
      startScale: 0.18 * tuning.ringScaleMult,
      endScale: 4.3 * tuning.ringScaleMult,
      maxOpacity: 0.92,
      fadeRate: 1.12,
    }),
  ];
  if (!isLite) {
    comboRings.push(
      createThinNeonRingItem({
        baseGeo: baseRingGeo,
        colorHex: theme.dashedHex,
        intensity: 2.6,
        y: 0.06,
        renderOrder: 107,
        startScale: 0.22 * tuning.ringScaleMult,
        endScale: 2.7 * tuning.ringScaleMult,
        maxOpacity: 0.88,
        fadeRate: 1.32,
        dashed: true,
        dashSize: 0.32,
        gapSize: 0.20,
      })
    );
  }
  comboRings.forEach(rg => comboGroup.add(rg.mesh));

  // 文字中心を避けて外周へ放つ細かい明るく瞬くパーティクル
  const pCountPrimary = round(38 * tuning.particleMult);
  const pCountSecondary = round(26 * tuning.particleMult);
  if (pCountPrimary > 0) {
    spawnSupplyTwinkleParticles(V3(cx, 0.32, cz), theme.primaryHex, pCountPrimary, 0.080, 0.13, {
      minRadius: 0.72,
      spread: 0.95,
      radialOut: 1.45,
      upwardBias: 0.025,
      vyScale: 0.7,
      maxAge: 62,
      drag: 0.948,
      gravity: -0.0005,
      brightness: 2.0,
      renderOrder: 110,
    });
  }
  if (pCountSecondary > 0) {
    spawnSupplyTwinkleParticles(V3(cx, 0.35, cz), theme.secondaryHex, pCountSecondary, 0.068, 0.11, {
      minRadius: 0.58,
      spread: 0.85,
      radialOut: 1.30,
      upwardBias: 0.03,
      vyScale: 0.75,
      maxAge: 56,
      drag: 0.948,
      gravity: -0.0005,
      brightness: 2.0,
      renderOrder: 110,
    });
  }

  registerTempEffect(comboGroup, scene, () => {
    textVisual.dispose();
    baseRingGeo.dispose();
    comboRings.forEach(rg => rg.mat.dispose());
  });

  gameState.animations.push({
    age: 0,
    duration: max(12, round(tuning.durationFrames)),
    update: p => {
      if (!comboGroup.parent) return;
      const pop = p < 0.22
        ? 0.28 + (1.26 - 0.28) * (1 - M.pow(1 - p / 0.22, 3))
        : (p < 0.40 ? 1.26 - 0.20 * ((p - 0.22) / 0.18) : 1.06 + (p - 0.40) * 0.14);
      const fade = p < 0.68 ? 1.0 : max(0, 1 - (p - 0.68) / 0.32);
      const opacity = min(1, p / 0.09) * fade;
      const spike = p < 0.18 ? 1.0 + 0.08 * M.sin((p / 0.18) * PI) : 1.0;

      textGroup.scale.setScalar(pop * tuning.textScale);
      textGroup.position.set(0, 1.45 + p * tuning.riseY, -p * tuning.riseZ);
      textVisual.setVisual(opacity, spike);

      const easeOut = 1 - M.pow(1 - p, 2.2);
      for (const rg of comboRings) {
        rg.mesh.scale.setScalar(rg.startScale + (rg.endScale - rg.startScale) * easeOut);
        rg.mat.opacity = max(0, rg.maxOpacity * (1 - p * rg.fadeRate));
      }
    },
    onComplete: () => {
      cleanupTempEffect(comboGroup);
    }
  });
}

/**
 * ボス戦での新規パネル・穴ペア出現時にフラッシュ・振動・SE・出現パーティクル演出を再生する
 * @param {Array<{x:number, z:number, role?:'panel'|'hole'}>|{panelPos?:{x:number,z:number}, holePos?:{x:number,z:number}}} [spawnedPositions=[]]
 * @param {{renderQuality?:'high'|'lite'}} [options={}]
 * @returns {Promise<void>} 演出完了時に resolve する
 */
export function playBossSpawnEffect(spawnedPositions = [], options = {}) {
  return new Promise(resolve => {
    let resolved = false;
    const finishOnce = () => {
      if (resolved) return;
      resolved = true;
      resolve();
    };

    const isLite = (options?.renderQuality || gameState.renderQuality) === 'lite';
    const points = [];
    if (Array.isArray(spawnedPositions)) {
      for (const item of spawnedPositions) {
        if (item && typeof item.x === 'number' && typeof item.z === 'number') {
          points.push({ x: item.x, z: item.z, role: item.role === 'hole' ? 'hole' : 'panel' });
        }
      }
    } else if (spawnedPositions && typeof spawnedPositions === 'object') {
      if (spawnedPositions.panelPos) {
        points.push({ x: spawnedPositions.panelPos.x, z: spawnedPositions.panelPos.z, role: 'panel' });
      }
      if (spawnedPositions.holePos) {
        points.push({ x: spawnedPositions.holePos.x, z: spawnedPositions.holePos.z, role: 'hole' });
      }
    }

    const overlayEl = $('overlay');
    const spawnCardEl = document.querySelector('#boss-hud .boss-spawn-card');
    const clearDomClasses = () => {
      overlayEl?.classList.remove('boss-spawn-flash', 'lite');
      document.body.classList.remove('boss-spawn-shake', 'lite');
      spawnCardEl?.classList.remove('boss-spawn-pulse');
    };

    clearDomClasses();
    void overlayEl?.offsetWidth;
    if (overlayEl) {
      overlayEl.classList.add('boss-spawn-flash');
      if (isLite) overlayEl.classList.add('lite');
    }
    document.body.classList.add('boss-spawn-shake');
    if (isLite) document.body.classList.add('lite');
    spawnCardEl?.classList.add('boss-spawn-pulse');

    playBossSpawnSound();
    if (gameState.isBossStage && bgmManager.getCurrentTrackKey() !== 'battle_boss') {
      playBgm('battle_boss', { fadeMs: 0 });
    }

    const spawnGroup = new THREE.Group();
    scene.add(spawnGroup);
    const rings = [];
    const disposables = [];
    const baseRingGeo = createCircleLineGeometry(isLite ? 48 : 84);
    disposables.push(baseRingGeo);

    for (const pt of points) {
      const isHole = pt.role === 'hole';
      const primaryColor = isHole ? 0x00ffaa : 0x00ffff;
      const accentColor = isHole ? 0xffd166 : 0xff4757;

      if (isLite) {
        spawnSupplyTwinkleParticles(V3(pt.x, 0.35, pt.z), primaryColor, 22, 0.082, 0.095, {
          spread: 0.75,
          radialOut: 0.85,
          upwardBias: 0.035,
          vyScale: 1.1,
          maxAge: 54,
          drag: 0.955,
          gravity: -0.0008,
          brightness: 1.9,
        });
      } else {
        spawnSupplyTwinkleParticles(V3(pt.x, 0.35, pt.z), primaryColor, 34, 0.085, 0.11, {
          spread: 0.85,
          radialOut: 0.9,
          upwardBias: 0.035,
          vyScale: 1.15,
          maxAge: 68,
          drag: 0.955,
          gravity: -0.0008,
          brightness: 1.9,
        });
        spawnSupplyTwinkleParticles(V3(pt.x, 0.40, pt.z), accentColor, 20, 0.072, 0.095, {
          spread: 0.70,
          radialOut: 0.8,
          upwardBias: 0.045,
          vyScale: 1.25,
          maxAge: 60,
          drag: 0.955,
          gravity: -0.0008,
          brightness: 1.95,
        });
      }

      const ptRings = [
        createThinNeonRingItem({
          baseGeo: baseRingGeo,
          colorHex: primaryColor,
          intensity: 2.8,
          y: 0.08,
          renderOrder: 112,
          startScale: 0.16,
          endScale: isLite ? 2.4 : 2.85,
          maxOpacity: 1.0,
          fadeRate: 1.0,
        }),
        createThinNeonRingItem({
          baseGeo: baseRingGeo,
          colorHex: new THREE.Color(primaryColor).lerp(new THREE.Color(0xffffff), 0.72),
          intensity: 3.2,
          y: 0.095,
          renderOrder: 113,
          startScale: 0.12,
          endScale: isLite ? 1.9 : 2.25,
          maxOpacity: 0.95,
          fadeRate: 1.24,
        }),
      ];
      if (!isLite) {
        ptRings.push(
          createThinNeonRingItem({
            baseGeo: baseRingGeo,
            colorHex: accentColor,
            intensity: 2.6,
            y: 0.105,
            renderOrder: 114,
            startScale: 0.10,
            endScale: 3.4,
            maxOpacity: 0.90,
            fadeRate: 1.08,
            dashed: true,
            dashSize: 0.34,
            gapSize: 0.22,
          }),
          createThinNeonRingItem({
            baseGeo: baseRingGeo,
            colorHex: accentColor,
            intensity: 2.4,
            y: 0.11,
            renderOrder: 115,
            startScale: 0.14,
            endScale: 2.5,
            maxOpacity: 0.86,
            fadeRate: 1.15,
          })
        );
      }
      for (const rg of ptRings) {
        rg.mesh.position.set(pt.x, rg.mesh.position.y, pt.z);
        spawnGroup.add(rg.mesh);
        disposables.push(rg.mat);
        rings.push(rg);
      }
    }

    registerTempEffect(spawnGroup, scene, () => {
      boardGroup.position.set(0, 0, 0);
      clearDomClasses();
      disposables.forEach(d => d.dispose());
      finishOnce();
    });

    const duration = isLite ? 24 : 32;
    const maxShake = isLite ? 0.08 : 0.18;

    gameState.animations.push({
      age: 0,
      duration,
      update: p => {
        if (p < 0.75) {
          const amp = maxShake * (1 - p / 0.75);
          boardGroup.position.set((rnd() - 0.5) * 2 * amp, 0, (rnd() - 0.5) * 2 * amp);
        } else {
          boardGroup.position.set(0, 0, 0);
        }

        const easeOut = 1 - M.pow(1 - p, 2.2);
        for (const ring of rings) {
          const sc = ring.startScale + (ring.endScale - ring.startScale) * easeOut;
          ring.mesh.scale.setScalar(sc);
          ring.mat.opacity = max(0, (ring.maxOpacity ?? 0.9) * (1 - p * (ring.fadeRate ?? 1.0)));
        }
      },
      onComplete: () => {
        cleanupTempEffect(spawnGroup);
        finishOnce();
      }
    });
  });
}

// --- パネル消失エフェクト（01. Standard Baseline: Vertex-to-Edge + Scan & Twinkle）設定・ヘルパー ---
const HOLE_VANISH_CONFIG = {
  colorHex: 0x00f0ff,
  brightHex: 0xb8fbff,
  subHex: 0x6366f1,
  scanBarHex: 0xe0f2fe,
  phaseADur: 0.28,
  overlapStart: 0.14,
  phaseBDur: 0.82,
  particleBrightness: 2.10,
  particleSizeScale: 1.50,
};

let sharedVanishDotTexture = null;
function getVanishDotTexture() {
  if (sharedVanishDotTexture) return sharedVanishDotTexture;
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');
  if (ctx) {
    const h = s / 2;
    const g = ctx.createRadialGradient(h, h, 0, h, h, h);
    g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    g.addColorStop(0.24, 'rgba(255,255,255,0.86)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.22)');
    g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  sharedVanishDotTexture = new THREE.CanvasTexture(c);
  sharedVanishDotTexture.needsUpdate = true;
  return sharedVanishDotTexture;
}

function getVanishPolygonBounds(pts) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

function getVanishPolygonCentroid(pts) {
  let cx = 0, cz = 0;
  for (const [x, z] of pts) {
    cx += x;
    cz += z;
  }
  const n = max(1, pts.length);
  return [cx / n, cz / n];
}

function isPointInVanishPolygon(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], zi = pts[i][1];
    const xj = pts[j][0], zj = pts[j][1];
    const hit = ((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / ((zj - zi) || 1e-9) + xi);
    if (hit) inside = !inside;
  }
  return inside;
}

function samplePointsInVanishPolygon(pts, count) {
  const b = getVanishPolygonBounds(pts);
  const res = [];
  let guard = 0;
  while (res.length < count && guard < count * 24) {
    guard++;
    const x = b.minX + rnd() * (b.maxX - b.minX);
    const z = b.minZ + rnd() * (b.maxZ - b.minZ);
    if (isPointInVanishPolygon(x, z, pts)) res.push([x, z]);
  }
  return res;
}

function samplePointsOnVanishPerimeter(pts, count) {
  const edges = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = hypot2D(b[0] - a[0], b[1] - a[1]);
    // 外向き法線を判定（鏡像反転で頂点順序が逆になっても必ず外側を向くように補正）
    const inv = 1 / (len || 1);
    let nx = (b[1] - a[1]) * inv;
    let nz = -(b[0] - a[0]) * inv;
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    if (isPointInVanishPolygon(mx + nx * 0.02, mz + nz * 0.02, pts)) {
      nx = -nx;
      nz = -nz;
    }
    edges.push({ a, b, len, nx, nz });
    total += len;
  }
  const res = [];
  for (let i = 0; i < count; i++) {
    let r = rnd() * total;
    for (const e of edges) {
      if (r <= e.len || e === edges[edges.length - 1]) {
        const t = r / (e.len || 1);
        const x = e.a[0] + (e.b[0] - e.a[0]) * t;
        const z = e.a[1] + (e.b[1] - e.a[1]) * t;
        res.push({ x, z, nx: e.nx, nz: e.nz });
        break;
      }
      r -= e.len;
    }
  }
  return res;
}

function createVanishFaceGeometry(pts) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(PI / 2);
  return geo;
}

function createVanishEdgeRibbonGeometry(pts, width = 0.15, y = 0.115) {
  const positions = [];
  const uvs = [];
  const halfW = width * 0.5;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = hypot2D(dx, dz);
    const inv = 1 / (len || 1);
    const nx = -dz * inv;
    const nz = dx * inv;
    const ex = dx * inv * (halfW * 0.42);
    const ez = dz * inv * (halfW * 0.42);

    const ax = a[0] - ex, az = a[1] - ez;
    const bx = b[0] + ex, bz = b[1] + ez;

    const p0 = [ax + nx * halfW, y, az + nz * halfW];
    const p1 = [ax - nx * halfW, y, az - nz * halfW];
    const p2 = [bx + nx * halfW, y, bz + nz * halfW];
    const p3 = [bx - nx * halfW, y, bz - nz * halfW];

    positions.push(...p0, ...p1, ...p2, ...p2, ...p1, ...p3);
    uvs.push(0, 0,  0, 1,  1, 0,  1, 0,  0, 1,  1, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

function createVertexToEdgeMaterial(colorHex, coreSharpness = 0.55) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 1.0 },
      uWhiteHot: { value: 0.65 },
      uProgress: { value: 0.0 },
      uCoreSharpness: { value: coreSharpness },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uWhiteHot;
      uniform float uProgress;
      uniform float uCoreSharpness;
      varying vec2 vUv;
      void main() {
        float dist = abs(vUv.y - 0.5) * 2.0;
        float core = smoothstep(uCoreSharpness, 0.0, dist);
        float halo = pow(max(1.0 - dist, 0.0), 2.1);
        float edgeDist = min(vUv.x, 1.0 - vUv.x) * 2.0;
        float mask = smoothstep(uProgress + 0.05, uProgress - 0.05, edgeDist);
        float alpha = (halo * 0.85 + core * 0.58) * uOpacity * mask;
        if (alpha <= 0.005) discard;
        vec3 col = mix(uColor, vec3(1.0, 1.0, 1.0), core * (0.42 + uWhiteHot * 0.58));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
}

function createScanVanishFaceMaterial(colorHex, initScanVal, center) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uScanVal: { value: initScanVal },
      uOpacity: { value: 0.36 },
      uCenter: { value: new THREE.Vector2(center[0], center[1]) },
    },
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uScanVal;
      uniform float uOpacity;
      uniform vec2 uCenter;
      varying vec3 vLocalPos;
      void main() {
        vec2 worldPos = vLocalPos.xz + uCenter;
        float coord = worldPos.x;
        if (coord < uScanVal) discard;
        float dist = coord - uScanVal;
        float edgeGlow = smoothstep(0.45, 0.0, dist);
        float gx = abs(fract(vLocalPos.x * 2.0 + 0.5) - 0.5);
        float gz = abs(fract(vLocalPos.z * 2.0 + 0.5) - 0.5);
        float grid = smoothstep(0.06, 0.0, min(gx, gz)) * 0.35;
        vec3 col = mix(uColor, vec3(0.95, 1.0, 1.0), edgeGlow * 0.85 + grid * 0.4);
        float alpha = uOpacity + grid * 0.25 + edgeGlow * 0.55;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
}

function createScanTwinklePointsMaterial(texture, liteActive) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTexture: { value: texture },
      uPixelRatio: { value: liteActive ? 1 : min(window.devicePixelRatio || 1, 2) },
      uBoost: { value: liteActive ? 1.35 : 1.05 },
      uSizeScale: { value: HOLE_VANISH_CONFIG.particleSizeScale },
      uBrightness: { value: HOLE_VANISH_CONFIG.particleBrightness },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      uniform float uPixelRatio;
      uniform float uSizeScale;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * uSizeScale * uPixelRatio * (18.5 / max(-mvPosition.z, 1.0)), 2.0 * uPixelRatio, 13.0 * uPixelRatio);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTexture;
      uniform float uBoost;
      uniform float uBrightness;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.002) discard;
        vec4 tex = texture2D(uTexture, gl_PointCoord);
        vec2 uv = gl_PointCoord - 0.5;
        float crossRay = (exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 8.0))
                       + (exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 8.0));
        float shape = clamp(tex.a * 1.05 + crossRay * 0.65, 0.0, 1.0);
        float alpha = clamp(shape * vAlpha * uBrightness, 0.0, 1.0);
        if (alpha <= 0.002) discard;
        float lumBoost = uBoost * max(1.0, uBrightness);
        vec3 col = mix(vColor, vec3(1.0), tex.a * 0.45);
        gl_FragColor = vec4(col * lumBoost, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
}

export function playHoleInAnimation(pMesh, hMesh, onComplete = null, options = {}) {
  pMesh.visible = false;
  hMesh.visible = false;
  const worldVerts = getPanelVertices(pMesh);
  const comboCount = Number(options?.comboCount || 0);
  const comboDamage = Number(options?.comboDamage || 0);
  const dPanel = new THREE.Mesh(pMesh.geometry, pMesh.material.clone());
  dPanel.position.copy(pMesh.position);
  dPanel.quaternion.copy(pMesh.quaternion);
  dPanel.scale.copy(pMesh.scale);
  dPanel.material.transparent = true;
  dPanel.material.opacity = 1.0;
  const dEdge = new THREE.LineSegments(new THREE.EdgesGeometry(pMesh.geometry), new THREE.LineBasicMaterial({
    color: 0x00ffff,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending
  }));
  const dRim = createNeonFrameRibbon(pMesh.userData.localPoints, 0.12, 0.34, 0x00ffff, 0.0);
  dPanel.add(dEdge, dRim);
  dRim.userData.surfaceHeight = 0.34;
  dPanel.userData = { rimRibbon: dRim };
  syncPanelSurfaceHeight(dPanel); // 鏡像姿勢のクローンでも縁リボンを床上に保つ [P1-24]
  scene.add(dPanel);
  const dHole = new THREE.Group();
  dHole.position.copy(hMesh.position);
  dHole.quaternion.copy(hMesh.quaternion);
  dHole.scale.copy(hMesh.scale);
  const hPts = hMesh.userData.localPoints;
  const dOuter = createNeonFrameRibbon(hPts, 0.11, 0.02, 0x00ffaa, 0.9);
  const cx = hPts.reduce((s, v) => s + v.x, 0) / hPts.length;
  const cy = hPts.reduce((s, v) => s + v.y, 0) / hPts.length;
  const dInner = createNeonFrameRibbon(hPts.map(p => V2(cx + (p.x - cx) * 0.84, cy + (p.y - cy) * 0.84)), 0.045, 0.015, 0x00d2d3, 0.55);
  const dotGeo = new THREE.RingGeometry(0.08, 0.17, 20);
  const dDots = hPts.map(p => {
    const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({
      color: 0x00ffaa,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    }));
    dot.position.set(p.x, p.y, -0.025);
    dHole.add(dot);
    return dot;
  });
  dHole.add(dOuter, dInner);
  scene.add(dHole);
  registerTempEffect(dPanel, scene, () => {
    dPanel.material.dispose();
    dRim.geometry.dispose();
    dRim.material.dispose();
    dEdge.geometry.dispose();
    dEdge.material.dispose();
  });
  registerTempEffect(dHole, scene, () => {
    dotGeo.dispose();
    dDots.forEach(d => d.material.dispose());
    dOuter.geometry.dispose();
    dOuter.material.dispose();
    dInner.geometry.dispose();
    dInner.material.dispose();
  });
  const holeCenterX = worldVerts.reduce((s, v) => s + v.x, 0) / Math.max(1, worldVerts.length);
  const holeCenterZ = worldVerts.reduce((s, v) => s + v.z, 0) / Math.max(1, worldVerts.length);
  if (comboCount >= 2) {
    playComboHoleInSound(comboCount);
    spawnBossComboEffect(V3(holeCenterX, 0.3, holeCenterZ), comboCount, comboDamage);
  } else {
    playHoleInSound();
  }
  if (gameState.isBossStage && !options?.skipBossBeam) {
    const resolvedCombo = max(1, comboCount || 1);
    const resolvedDamage = comboDamage > 0 ? comboDamage : resolvedCombo;
    spawnBossDamageBeamEffect({
      worldPos: V3(holeCenterX, 0.35, holeCenterZ),
      comboCount: resolvedCombo,
      damage: resolvedDamage,
      onImpact: typeof options?.onBossBeamImpact === 'function' ? options.onBossBeamImpact : null,
    });
  }
  spawnEdgeTwinkleParticles(worldVerts, 0x00ffaa, 14, 0.072, 0.055, {
    maxAge: 112,
    drag: 0.975,
    gravity: -0.0002,
    upwardBias: 0.02,
    vyScale: 0.7,
    brightness: 1.95,
  });
  gameState.animations.push({
    age: 0,
    duration: 33,
    update: p => {
      const easeOut = 1 - M.pow(1 - p, 3);
      const holeGlowCol = new THREE.Color(0x00ffaa).lerp(new THREE.Color(0x88ffff), easeOut).multiplyScalar(1.0 + easeOut * 3.4);
      dOuter.material.color.copy(holeGlowCol);
      dOuter.material.opacity = 1.0;
      dInner.material.color.copy(holeGlowCol);
      dInner.material.opacity = 0.75 + easeOut * 0.25;
      dDots.forEach(d => {
        d.material.color.copy(holeGlowCol);
        d.scale.setScalar(1.0 + easeOut * 0.45);
      });
      const rimCol = new THREE.Color(0x00ffff).multiplyScalar(1.2 + easeOut * 3.4);
      dRim.material.color.copy(rimCol);
      dRim.material.opacity = easeOut;
      dEdge.material.color.copy(rimCol);
      dEdge.material.opacity = 0.4 + easeOut * 0.6;
      dPanel.material.emissiveIntensity = 0.22 + easeOut * 0.45;
    },
    onComplete: () => {
      if (!dPanel.parent || !dHole.parent) return;
      playSE('sonar_start');

      // 前半のはめ込み発光（dHole・パネル縁線）をクリーンに引き継ぎ、消失エフェクト（01: Standard Baseline）へ移行
      cleanupTempEffect(dHole);
      dRim.visible = false;
      dEdge.visible = false;

      const pts = worldVerts.map(v => [v.x, v.z]);
      const cfg = HOLE_VANISH_CONFIG;
      const liteActive = isLiteRenderActive();
      const pScale = liteActive ? 0.5 : 1.0;

      const b = getVanishPolygonBounds(pts);
      const [cx, cz] = getVanishPolygonCentroid(pts);
      const spanX = max(b.maxX - b.minX, 0.1);
      const initScanVal = b.minX - 0.2;

      const vanishRoot = new THREE.Group();
      scene.add(vanishRoot);
      const disposables = { geometries: [], materials: [] };

      // 立体パネル本体もスキャンラインの位置に合わせて左から右へクリッピング消去する
      const scanClipPlane = new THREE.Plane(V3(1, 0, 0), -initScanVal);
      dPanel.material.clippingPlanes = [scanClipPlane];
      dPanel.material.needsUpdate = true;

      // Phase A: 頂点リング点灯 → 辺中央へネオンライン連結（03: Vertex-to-Edge Ignition）
      const phaseAGroup = new THREE.Group();
      vanishRoot.add(phaseAGroup);

      const edgeGeo = createVanishEdgeRibbonGeometry(pts, 0.15, 0.115);
      const edgeMat = createVertexToEdgeMaterial(cfg.colorHex, 0.55);
      const edgeMesh = new THREE.Mesh(edgeGeo, edgeMat);
      edgeMesh.renderOrder = 14;
      phaseAGroup.add(edgeMesh);
      disposables.geometries.push(edgeGeo);
      disposables.materials.push(edgeMat);

      const ringGeo = new THREE.RingGeometry(0.11, 0.17, 20);
      ringGeo.rotateX(-PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: cfg.brightHex,
        transparent: true,
        opacity: 1.0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      disposables.geometries.push(ringGeo);
      disposables.materials.push(ringMat);
      const vertexRings = pts.map(([vx, vz]) => {
        const rm = new THREE.Mesh(ringGeo, ringMat);
        rm.position.set(vx, 0.125, vz);
        rm.renderOrder = 15;
        phaseAGroup.add(rm);
        return rm;
      });

      // Phase B: 水平スキャン消去＆微細パーティクル（06: Scan & Twinkle）
      const phaseBGroup = new THREE.Group();
      phaseBGroup.visible = false;
      vanishRoot.add(phaseBGroup);

      const facePivot = new THREE.Group();
      facePivot.position.set(cx, 0, cz);
      phaseBGroup.add(facePivot);

      const localFacePts = pts.map(([vx, vz]) => [vx - cx, vz - cz]);
      const faceGeo = createVanishFaceGeometry(localFacePts);
      const scanFaceMat = createScanVanishFaceMaterial(cfg.colorHex, initScanVal, [cx, cz]);
      const faceMesh = new THREE.Mesh(faceGeo, scanFaceMat);
      faceMesh.position.y = 0.095;
      faceMesh.renderOrder = 12;
      facePivot.add(faceMesh);
      disposables.geometries.push(faceGeo);
      disposables.materials.push(scanFaceMat);

      const barLen = max(b.maxX - b.minX, b.maxZ - b.minZ) * 1.45 + 0.6;
      const barGeo = new THREE.PlaneGeometry(0.06, barLen);
      barGeo.rotateX(-PI / 2);
      const scanBarMat = new THREE.MeshBasicMaterial({
        color: cfg.scanBarHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const scanBarMesh = new THREE.Mesh(barGeo, scanBarMat);
      scanBarMesh.position.set(cx, 0.125, cz);
      scanBarMesh.renderOrder = 15;
      phaseBGroup.add(scanBarMesh);
      disposables.geometries.push(barGeo);
      disposables.materials.push(scanBarMat);

      const cMain = new THREE.Color(cfg.colorHex);
      const cBright = new THREE.Color(cfg.brightHex);
      const cSub = new THREE.Color(cfg.subHex);
      const sweepRatio = 0.48;

      const edgeCount = max(20, round(70 * pScale));
      const innerCount = max(20, round(80 * pScale));
      const edgePts = samplePointsOnVanishPerimeter(pts, edgeCount).map(e => ({ x: e.x, z: e.z, nx: e.nx, nz: e.nz, isEdge: true }));
      const innerPts = samplePointsInVanishPolygon(pts, innerCount).map(([vx, vz]) => ({ x: vx, z: vz, nx: 0, nz: 0, isEdge: false }));
      const allBPts = [...edgePts, ...innerPts];

      let maxPtEnd = 0;
      const bParticles = allBPts.map(pt => {
        const normPos = (pt.x - b.minX) / spanX;
        const triggerRatio = max(0, min(1, normPos)) * sweepRatio;
        let col = cMain.clone().lerp(cBright, rnd() * 0.75);
        if (rnd() > 0.78) col = cSub.clone();

        const vx = (pt.isEdge ? pt.nx * 0.14 : (pt.x - cx) * 0.07) + (rnd() - 0.5) * 0.16;
        const vy = 0.12 + rnd() * 0.22;
        const vz = (pt.isEdge ? pt.nz * 0.14 : (pt.z - cz) * 0.07) + (rnd() - 0.5) * 0.16;
        const baseSize = 1.15 + rnd() * 1.45;
        const delay = triggerRatio * cfg.phaseBDur;
        const life = 1.45 + rnd() * 0.90;
        if (delay + life > maxPtEnd) maxPtEnd = delay + life;

        return {
          x: pt.x,
          y: 0.105 + rnd() * 0.035,
          z: pt.z,
          vx,
          vy,
          vz,
          dragPow: 0.48,
          baseSize,
          size: baseSize,
          phase: rnd() * PI * 2,
          freq: 18 + rnd() * 26,
          delay,
          life,
          r: col.r,
          g: col.g,
          b: col.b,
        };
      });

      const ptCount = bParticles.length;
      const ptPositions = new Float32Array(ptCount * 3);
      const ptSizes = new Float32Array(ptCount);
      const ptAlphas = new Float32Array(ptCount);
      const ptColors = new Float32Array(ptCount * 3);
      for (let i = 0; i < ptCount; i++) {
        const bp = bParticles[i];
        ptPositions[i * 3] = bp.x;
        ptPositions[i * 3 + 1] = bp.y;
        ptPositions[i * 3 + 2] = bp.z;
        ptSizes[i] = bp.size;
        ptAlphas[i] = 0;
        ptColors[i * 3] = bp.r;
        ptColors[i * 3 + 1] = bp.g;
        ptColors[i * 3 + 2] = bp.b;
      }

      const ptGeo = new THREE.BufferGeometry();
      ptGeo.setAttribute('position', new THREE.BufferAttribute(ptPositions, 3));
      ptGeo.setAttribute('aSize', new THREE.BufferAttribute(ptSizes, 1));
      ptGeo.setAttribute('aAlpha', new THREE.BufferAttribute(ptAlphas, 1));
      ptGeo.setAttribute('aColor', new THREE.BufferAttribute(ptColors, 3));

      const ptMat = createScanTwinklePointsMaterial(getVanishDotTexture(), liteActive);
      const ptMesh = new THREE.Points(ptGeo, ptMat);
      ptMesh.renderOrder = 110;
      ptMesh.visible = false;
      scene.add(ptMesh);

      registerTempEffect(ptMesh, scene, () => {
        ptGeo.dispose();
        ptMat.dispose();
      });

      registerTempEffect(vanishRoot, scene, () => {
        for (const g of disposables.geometries) g.dispose();
        for (const m of disposables.materials) m.dispose();
      });

      const phaseADur = cfg.phaseADur;
      const overlapStart = min(cfg.overlapStart, phaseADur);
      const phaseBDur = cfg.phaseBDur;
      const totalDur = max(phaseADur, overlapStart + phaseBDur);
      const ptTotalDur = overlapStart + maxPtEnd + 0.05;

      // スキャン消滅本体アニメーション（完了後すぐにゲーム進行・操作受付へ繋ぐ）
      gameState.animations.push({
        useRealTime: true,
        elapsed: 0,
        durationSec: totalDur,
        update: (_p, te) => {
          if (!vanishRoot.parent) return;

          if (te <= phaseADur) {
            const u = min(te / phaseADur, 1.0);
            phaseAGroup.visible = true;
            edgeMat.uniforms.uProgress.value = min(max((u - 0.08) / 0.55, 0), 1);
            edgeMat.uniforms.uWhiteHot.value = 0.72 * (1.0 - u);
            edgeMat.uniforms.uOpacity.value = u < 0.65 ? 1.0 : M.pow(1.0 - (u - 0.65) / 0.35, 1.3);
            const rs = 0.6 + min(u / 0.35, 1.0) * 1.3;
            for (const rm of vertexRings) rm.scale.set(rs, 1, rs);
            ringMat.opacity = M.pow(1.0 - u, 1.4);
          } else {
            phaseAGroup.visible = false;
          }

          const tb = te - overlapStart;
          if (tb >= 0 && tb <= phaseBDur) {
            phaseBGroup.visible = true;
            const sweepDur = phaseBDur * sweepRatio;
            const sweepU = min(tb / sweepDur, 1.0);
            const scanX = b.minX - 0.12 + (spanX + 0.24) * sweepU;

            scanFaceMat.uniforms.uScanVal.value = scanX;
            scanBarMesh.position.set(scanX, 0.125, (b.minZ + b.maxZ) * 0.5);
            scanBarMat.opacity = sweepU < 1.0 ? 0.95 * M.sin(sweepU * PI) : 0;

            // 立体パネル本体もスキャンラインに同期して切り取り・フェードさせる
            scanClipPlane.constant = -scanX;
            if (dPanel.parent) {
              dPanel.visible = sweepU < 0.98;
              dPanel.material.opacity = max(0, 1.0 - sweepU * 1.15);
            }
          } else {
            phaseBGroup.visible = false;
          }
        },
        onComplete: () => {
          cleanupTempEffect(dPanel);
          cleanupTempEffect(vanishRoot);
          onComplete?.();
        },
      });

      // 残存パーティクル用アニメーション（操作受付を妨げず独立してゆっくり拡散・明滅消滅）
      gameState.animations.push({
        useRealTime: true,
        elapsed: 0,
        durationSec: ptTotalDur,
        update: (_p, te, dt) => {
          if (!ptMesh.parent) return;
          const tb = te - overlapStart;
          if (tb < 0) {
            ptMesh.visible = false;
            return;
          }
          ptMesh.visible = true;
          for (let i = 0; i < ptCount; i++) {
            const bp = bParticles[i];
            const lt = (tb - bp.delay) / bp.life;
            if (lt <= 0 || lt >= 1) {
              ptAlphas[i] = 0;
              continue;
            }
            const drag = M.pow(bp.dragPow, dt);
            bp.x += bp.vx * dt;
            bp.y += bp.vy * dt;
            bp.z += bp.vz * dt;
            bp.vx *= drag;
            bp.vz *= drag;
            ptPositions[i * 3] = bp.x;
            ptPositions[i * 3 + 1] = bp.y;
            ptPositions[i * 3 + 2] = bp.z;

            const env = min(lt / 0.08, 1.0) * M.pow(1.0 - lt, 1.45);
            const twinkle = 0.22 + 0.78 * M.pow(0.5 + 0.5 * M.sin(tb * bp.freq + bp.phase), 1.5);
            ptAlphas[i] = env * twinkle;
            ptSizes[i] = bp.baseSize * (1.0 - lt * 0.45);
          }
          ptGeo.attributes.position.needsUpdate = true;
          ptGeo.attributes.aAlpha.needsUpdate = true;
          ptGeo.attributes.aSize.needsUpdate = true;
        },
        onComplete: () => {
          cleanupTempEffect(ptMesh);
        },
      });
    }
  });
}

function createRewardHoloCardTexture({ boxType = 'card', title = '', subLabel = '', itemRar = 'common' }) {
  const w = 384;
  const h = 540;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const accent = itemRar === 'rare' ? '#facc15' : (itemRar === 'strange' ? '#c084fc' : '#38bdf8');
  const tagMap = {
    card: 'CARD UNLOCK',
    skill: 'SKILL UNLOCK',
    support: 'SUPPORT CONTRACT',
    system: 'SYSTEM UNLOCK',
    credit: 'CLEAR REWARD',
  };
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.55, '#071329');
    grad.addColorStop(1, '#020617');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(28, 28, w - 56, h - 56);

    ctx.fillStyle = accent;
    ctx.font = '900 24px "Orbitron", "Noto Sans JP", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(tagMap[boxType] || 'REWARD UNLOCK', w / 2, 86);

    const icx = w / 2;
    const icy = 232;
    ctx.beginPath();
    ctx.arc(icx, icy, 74, 0, PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.save();
    ctx.translate(icx, icy);
    ctx.strokeStyle = accent;
    ctx.fillStyle = accent;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (boxType === 'skill') {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 4 - PI / 2;
        const r = i % 2 === 0 ? 42 : 15;
        const px = M.cos(a) * r;
        const py = M.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    } else if (boxType === 'support') {
      ctx.beginPath();
      ctx.moveTo(0, -38);
      ctx.lineTo(32, -24);
      ctx.lineTo(26, 12);
      ctx.quadraticCurveTo(16, 32, 0, 40);
      ctx.quadraticCurveTo(-16, 32, -26, 12);
      ctx.lineTo(-32, -24);
      ctx.closePath();
      ctx.stroke();
    } else if (boxType === 'system') {
      ctx.beginPath();
      ctx.arc(0, -8, 18, PI, 0, false);
      ctx.stroke();
      ctx.strokeRect(-24, -8, 48, 36);
    } else if (boxType === 'credit') {
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -20);
      ctx.lineTo(0, 20);
      ctx.stroke();
    } else {
      ctx.strokeRect(-22, -32, 44, 64);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(14, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-14, 0);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px "Noto Sans JP", sans-serif';
    const rawTitle = String(title || 'UNLOCKED');
    const titleLines = wrapCanvasNameLines(ctx, rawTitle, w - 64, 2);
    if (titleLines.length === 1) {
      ctx.fillText(titleLines[0], w / 2, 386);
    } else {
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, w / 2, 368 + idx * 36);
      });
    }

    if (subLabel) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 20px "Noto Sans JP", sans-serif';
      const subLines = wrapCanvasNameLines(ctx, String(subLabel), w - 64, 2);
      if (subLines.length === 1) {
        ctx.fillText(subLines[0], w / 2, 464);
      } else {
        subLines.forEach((line, idx) => {
          ctx.fillText(line, w / 2, 452 + idx * 26);
        });
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 報酬獲得画面（「個別開封」または「すべて一括開封」）で再生する 3Dサプライボックス破壊＆報酬出現演出。
 * 既存の WebGLRenderer / scene / camera を再利用し、専用ジオメトリ・マテリアルのみを破棄する。
 * @param {{ boxType?: string, title?: string, subLabel?: string, itemRar?: string, isBatch?: boolean, batchCount?: number, onBurstPeak?: Function }} [options]
 * @returns {Promise<void>}
 */
export function playRewardBoxUnlockEffect(options = {}) {
  const liteActive = isLiteRenderActive();
  const boxType = options?.boxType || 'card';
  const itemRar = options?.itemRar || 'common';
  const isBatch = Boolean(options?.isBatch);
  const batchCount = Math.max(1, Number(options?.batchCount) || 1);
  const onBurstPeak = typeof options?.onBurstPeak === 'function' ? options.onBurstPeak : null;

  return new Promise((resolve) => {
    let resolved = false;
    const finishOnce = () => {
      if (resolved) return;
      resolved = true;
      resolve();
    };

    const rewardGroup = new THREE.Group();
    rewardGroup.position.set(0, 0.7, 0);
    rewardGroup.rotation.order = 'YXZ';
    scene.add(rewardGroup);

    const disposables = [];
    const primaryHex = itemRar === 'rare' ? 0xfacc15 : (itemRar === 'strange' ? 0xc084fc : 0x38bdf8);
    const accentHex = isBatch ? 0xfde047 : 0x00ffff;

    const shardMat = new THREE.MeshPhysicalMaterial({
      color: 0x050811,
      emissive: primaryHex,
      emissiveIntensity: 0.16,
      metalness: 0.7,
      roughness: 0.22,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(shardMat, edgeMat);

    // 厚みのある三角柱シャード24個（6面 × 4分割）で3Dボックスを構成
    const shards = [];
    const half = isBatch ? 1.55 : 1.3;
    const faceConfigs = [
      { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
      { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
      { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
      { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
      { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
      { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
    ];
    const mkFacePt = (fc, su, sv, depthScale = 1) => V3(
      fc.n[0] * half * depthScale + fc.u[0] * su * half + fc.v[0] * sv * half,
      fc.n[1] * half * depthScale + fc.u[1] * su * half + fc.v[1] * sv * half,
      fc.n[2] * half * depthScale + fc.u[2] * su * half + fc.v[2] * sv * half
    );
    const buildPrismShard = (p0, p1, p2, normalVec) => {
      const innerScale = 0.88;
      const cx = (p0.x + p1.x + p2.x) / 3;
      const cy = (p0.y + p1.y + p2.y) / 3;
      const cz = (p0.z + p1.z + p2.z) / 3;
      const q0 = p0.clone().multiplyScalar(innerScale);
      const q1 = p1.clone().multiplyScalar(innerScale);
      const q2 = p2.clone().multiplyScalar(innerScale);
      const toLocal = (v) => [v.x - cx, v.y - cy, v.z - cz];
      const oA = toLocal(p0), oB = toLocal(p1), oC = toLocal(p2);
      const iA = toLocal(q0), iB = toLocal(q1), iC = toLocal(q2);
      const posArr = new Float32Array([
        ...oA, ...oB, ...oC,
        ...iA, ...iC, ...iB,
        ...oA, ...iA, ...iB,  ...oA, ...iB, ...oB,
        ...oB, ...iB, ...iC,  ...oB, ...iC, ...oC,
        ...oC, ...iC, ...iA,  ...oC, ...iA, ...oA,
      ]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      geo.computeVertexNormals();
      const rimGeo = new THREE.BufferGeometry();
      rimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...oA, ...oB, ...oC]), 3));

      const mesh = new THREE.Mesh(geo, shardMat);
      mesh.position.set(cx, cy, cz);
      mesh.add(new THREE.LineLoop(rimGeo, edgeMat));
      rewardGroup.add(mesh);
      disposables.push(geo, rimGeo);

      shards.push({
        mesh,
        base: V3(cx, cy, cz),
        vel: V3(
          normalVec[0] * 5.2 + (rnd() - 0.5) * 4.2,
          normalVec[1] * 4.8 + 1.8 + rnd() * 2.8,
          normalVec[2] * 5.2 + (rnd() - 0.5) * 4.2
        ),
        rotVel: V3((rnd() - 0.5) * 9, (rnd() - 0.5) * 9, (rnd() - 0.5) * 9),
      });
    };

    for (const fc of faceConfigs) {
      const c00 = mkFacePt(fc, -1, -1);
      const c10 = mkFacePt(fc, 1, -1);
      const c11 = mkFacePt(fc, 1, 1);
      const c01 = mkFacePt(fc, -1, 1);
      const mid = mkFacePt(fc, (rnd() - 0.5) * 0.16, (rnd() - 0.5) * 0.16);
      buildPrismShard(c00, c10, mid, fc.n);
      buildPrismShard(c10, c11, mid, fc.n);
      buildPrismShard(c11, c01, mid, fc.n);
      buildPrismShard(c01, c00, mid, fc.n);
    }

    // 内部コア発光結晶
    const coreGeo = new THREE.OctahedronGeometry(0.62, 0);
    const coreMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    rewardGroup.add(coreMesh);
    disposables.push(coreGeo, coreMat);

    // 衝撃波リング
    const waveGeo = new THREE.RingGeometry(0.45, 0.95, liteActive ? 22 : 40);
    const waveMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const waveMesh = new THREE.Mesh(waveGeo, waveMat);
    waveMesh.rotation.x = -PI / 2;
    rewardGroup.add(waveMesh);
    disposables.push(waveGeo, waveMat);

    // 出現するホログラム報酬カード（一括時は最大3枚ファン展開）
    const holoCards = [];
    const plateGeo = new THREE.BoxGeometry(2.55, 3.6, 0.1);
    const cardTex = createRewardHoloCardTexture({
      boxType,
      title: isBatch ? `一括報酬 ${batchCount}件` : (options?.title || 'UNLOCKED'),
      subLabel: isBatch ? 'ALL UNLOCKED' : (options?.subLabel || ''),
      itemRar,
    });
    const plateMat = new THREE.MeshBasicMaterial({
      map: cardTex,
      transparent: true,
      opacity: 0,
    });
    disposables.push(plateGeo, cardTex, plateMat);

    const showHoloCards = options?.showHoloCards !== false;
    const cardSpreadCount = showHoloCards ? (isBatch ? min(3, batchCount) : 1) : 0;
    for (let i = 0; i < cardSpreadCount; i++) {
      const m = new THREE.Mesh(plateGeo, plateMat);
      m.visible = false;
      const offsetIdx = i - (cardSpreadCount - 1) / 2;
      rewardGroup.add(m);
      holoCards.push({ mesh: m, offsetX: offsetIdx * 2.15, tiltZ: -offsetIdx * 0.14 });
    }

    registerTempEffect(rewardGroup, scene, () => {
      while (disposables.length > 0) {
        disposables.pop().dispose();
      }
      finishOnce();
    });

    const BURST_AT = 0.34;
    const totalDuration = liteActive ? 58 : 88;
    let burstTriggered = false;

    // playRewardBoxUnlockEffect: sonar_start removed

    gameState.animations.push({
      age: 0,
      duration: totalDuration,
      update: (p) => {
        if (p < BURST_AT) {
          const cp = p / BURST_AT;
          const easeIn = cp * cp;
          rewardGroup.rotation.set(M.atan(M.SQRT1_2), cp * PI * 2.2, PI / 4);
          const shake = easeIn * 0.16;
          rewardGroup.position.set((rnd() - 0.5) * shake, 0.7 + M.sin(cp * PI) * 0.35 + (rnd() - 0.5) * shake, 0);
          rewardGroup.scale.setScalar(0.55 + easeIn * 0.58);
          shardMat.emissiveIntensity = 0.16 + easeIn * 2.4;
          coreMesh.scale.setScalar(0.6 + easeIn * 1.1);
          coreMesh.rotation.y = -cp * PI * 4;
          return;
        }

        if (!burstTriggered) {
          burstTriggered = true;
          rewardGroup.position.set(0, 0.7, 0);
          rewardGroup.rotation.order = 'XYZ';
          rewardGroup.rotation.set(0, 0, 0);
          rewardGroup.scale.setScalar(1.0);
          playDestroySound();

          // クリア時と同様の「空間を緩やかに漂いながらチカチカ明滅し、少しずつ数を減らして消える細かなネオンパーティクル」
          const pCount = liteActive ? 48 : 135;
          const pPositions = new Float32Array(pCount * 3);
          const pColors = new Float32Array(pCount * 3);
          const pPhases = new Float32Array(pCount);
          const pFreqs = new Float32Array(pCount);
          const pScales = new Float32Array(pCount);
          const pLifeSpans = new Float32Array(pCount);
          const pVelocities = [];

          const cAccent = new THREE.Color(accentHex);
          const cPrimary = new THREE.Color(primaryHex);
          const cWhiteMint = new THREE.Color(0xe0fff8);
          const palette = [cAccent, cPrimary, cWhiteMint];

          for (let i = 0; i < pCount; i++) {
            const theta = rnd() * PI * 2;
            const phi = M.acos(2 * rnd() - 1);
            const initR = 0.25 + rnd() * 0.95;
            const dx = M.sin(phi) * M.cos(theta);
            const dy = M.cos(phi) * 0.75 + 0.25;
            const dz = M.sin(phi) * M.sin(theta);

            pPositions[i * 3] = dx * initR;
            pPositions[i * 3 + 1] = 0.75 + dy * initR;
            pPositions[i * 3 + 2] = dz * initR;

            const outSpd = 0.022 + rnd() * 0.055;
            pVelocities.push({
              vx: dx * outSpd + (rnd() - 0.5) * 0.012,
              vy: dy * outSpd + 0.008 + rnd() * 0.016,
              vz: dz * outSpd + (rnd() - 0.5) * 0.012,
              swayPhase: rnd() * PI * 2,
            });

            const col = palette[i % palette.length];
            pColors[i * 3] = col.r;
            pColors[i * 3 + 1] = col.g;
            pColors[i * 3 + 2] = col.b;

            pPhases[i] = rnd() * PI * 2;
            pFreqs[i] = 18 + rnd() * 28;
            // 細かな光粒子サイズ
            pScales[i] = 0.34 + rnd() * 0.52;
            // 粒子ごとの個別寿命で少しずつ数を減らしながら消える
            pLifeSpans[i] = 0.44 + (i / pCount) * 0.46 + rnd() * 0.10;
          }

          const twinkleGeo = new THREE.BufferGeometry();
          twinkleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
          twinkleGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
          twinkleGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhases, 1));
          twinkleGeo.setAttribute('aFreq', new THREE.BufferAttribute(pFreqs, 1));
          twinkleGeo.setAttribute('aScale', new THREE.BufferAttribute(pScales, 1));
          twinkleGeo.setAttribute('aLifeSpan', new THREE.BufferAttribute(pLifeSpans, 1));

          const twinkleMat = new THREE.ShaderMaterial({
            transparent: true,
            depthTest: false,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            vertexColors: true,
            fog: false,
            uniforms: {
              uTime: { value: 0 },
              uProgress: { value: 0 },
              uBaseSize: { value: liteActive ? 14.0 : 18.0 },
            },
            vertexShader: [
              'attribute float aPhase;',
              'attribute float aFreq;',
              'attribute float aScale;',
              'attribute float aLifeSpan;',
              'varying vec3 vColor;',
              'varying float vTwinkle;',
              'varying float vLifeAlpha;',
              'uniform float uTime;',
              'uniform float uProgress;',
              'uniform float uBaseSize;',
              'void main() {',
              '  vColor = color;',
              '  float localP = uProgress / max(0.05, aLifeSpan);',
              '  if (localP >= 1.0) {',
              '    vTwinkle = 0.0;',
              '    vLifeAlpha = 0.0;',
              '    gl_PointSize = 0.0;',
              '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
              '    return;',
              '  }',
              '  float fadeIn = clamp(localP / 0.08, 0.0, 1.0);',
              '  float fadeOut = localP < 0.58 ? 1.0 : pow(max(0.0, 1.0 - (localP - 0.58) / 0.42), 1.5);',
              '  vLifeAlpha = fadeIn * fadeOut;',
              '  float s1 = sin(uTime * aFreq + aPhase);',
              '  float s2 = sin(uTime * (aFreq * 1.73) + aPhase * 2.1);',
              '  float raw = s1 * 0.65 + s2 * 0.35;',
              '  vTwinkle = clamp(smoothstep(-0.35, 0.78, raw), 0.04, 1.0);',
              '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
              '  gl_PointSize = uBaseSize * aScale * (0.55 + 0.65 * vTwinkle) * (0.45 + 0.55 * vLifeAlpha) * (16.0 / max(1.0, -mvPosition.z));',
              '  gl_Position = projectionMatrix * mvPosition;',
              '}',
            ].join('\n'),
            fragmentShader: [
              'varying vec3 vColor;',
              'varying float vTwinkle;',
              'varying float vLifeAlpha;',
              'void main() {',
              '  if (vLifeAlpha <= 0.001) discard;',
              '  vec2 uv = gl_PointCoord - vec2(0.5);',
              '  float d = length(uv) * 2.0;',
              '  if (d > 1.0) discard;',
              '  float core = exp(-d * d * 7.5);',
              '  float halo = pow(max(0.0, 1.0 - d), 2.2) * 0.75;',
              '  float intensity = (core * 1.6 + halo) * vTwinkle * vLifeAlpha;',
              '  vec3 neonCol = mix(vColor, vec3(0.95, 1.0, 0.98), core * vTwinkle * 0.65);',
              '  gl_FragColor = vec4(neonCol * (1.2 + vTwinkle * 1.4), clamp(intensity, 0.0, 1.0));',
              '}',
            ].join('\n'),
          });

          const twinklePoints = new THREE.Points(twinkleGeo, twinkleMat);
          twinklePoints.renderOrder = 140;
          scene.add(twinklePoints);

          registerTempEffect(twinklePoints, scene, () => {
            twinkleGeo.dispose();
            twinkleMat.dispose();
          });

          const particleDuration = liteActive ? 155 : 225;
          gameState.animations.push({
            age: 0,
            duration: particleDuration,
            update: (pp) => {
              twinkleMat.uniforms.uTime.value += 0.026;
              twinkleMat.uniforms.uProgress.value = pp;

              const arr = twinkleGeo.attributes.position.array;
              const tNow = twinkleMat.uniforms.uTime.value;
              for (let i = 0; i < pCount; i++) {
                const v = pVelocities[i];
                const swayX = M.sin(tNow * 2.2 + v.swayPhase) * 0.006;
                const swayZ = M.cos(tNow * 1.9 + v.swayPhase) * 0.006;
                arr[i * 3] += v.vx + swayX;
                arr[i * 3 + 1] += v.vy;
                arr[i * 3 + 2] += v.vz + swayZ;
                v.vx *= 0.982;
                v.vy *= 0.985;
                v.vz *= 0.982;
              }
              twinkleGeo.attributes.position.needsUpdate = true;
            },
            onComplete: () => {
              cleanupTempEffect(twinklePoints);
            },
          });

          holoCards.forEach((hc) => { hc.mesh.visible = true; });
          onBurstPeak?.();
        }

        const bp = (p - BURST_AT) / (1 - BURST_AT);
        const shardFade = max(0, 1 - bp / 0.65);
        shardMat.opacity = 0.96 * shardFade;
        edgeMat.opacity = 0.95 * shardFade;

        const outEase = 1 - M.pow(1 - min(1, bp * 1.45), 2.2);
        shards.forEach((s) => {
          s.mesh.position.set(
            s.base.x + s.vel.x * outEase,
            s.base.y + s.vel.y * outEase - bp * bp * 2.2,
            s.base.z + s.vel.z * outEase
          );
          s.mesh.rotation.set(s.rotVel.x * bp, s.rotVel.y * bp, s.rotVel.z * bp);
        });

        coreMat.opacity = max(0, 0.95 * (1 - bp / 0.35));
        coreMesh.scale.setScalar(1.7 + bp * 4.5);

        waveMat.opacity = max(0, 0.9 * (1 - bp / 0.48));
        waveMesh.scale.setScalar(0.5 + bp * 11.5);

        const cardPop = 1 - M.pow(1 - min(1, bp * 2.1), 2.8);
        const cardFade = bp > 0.78 ? max(0, 1 - (bp - 0.78) / 0.22) : min(1, bp * 5.0);
        plateMat.opacity = cardFade;
        holoCards.forEach((hc, idx) => {
          hc.mesh.position.set(hc.offsetX * cardPop, 0.55 + cardPop * 1.15, idx * 0.08 + cardPop * 1.5);
          hc.mesh.rotation.set(-0.18, M.sin(bp * PI) * 0.26, hc.tiltZ * cardPop);
          hc.mesh.scale.setScalar(0.35 + cardPop * 0.75);
        });
      },
      onComplete: () => {
        cleanupTempEffect(rewardGroup);
        finishOnce();
      },
    });
  });
}

function createShatterGridTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(6, 14, 34, 0.92)';
    ctx.fillRect(0, 0, size, size);

    const toPx = v => ((v + 10.5) / 21) * size;
    // 1マス細線
    ctx.strokeStyle = 'rgba(51, 88, 128, 0.55)';
    ctx.lineWidth = 1;
    for (let i = -10; i <= 10; i++) {
      const p = toPx(i);
      ctx.beginPath();
      ctx.moveTo(p, toPx(-10));
      ctx.lineTo(p, toPx(10));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(toPx(-10), p);
      ctx.lineTo(toPx(10), p);
      ctx.stroke();
    }
    // 5マス太線
    ctx.strokeStyle = 'rgba(0, 210, 211, 0.72)';
    ctx.lineWidth = 2.2;
    [-10, -5, 5, 10].forEach(i => {
      const p = toPx(i);
      ctx.beginPath();
      ctx.moveTo(p, toPx(-10));
      ctx.lineTo(p, toPx(10));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(toPx(-10), p);
      ctx.lineTo(toPx(10), p);
      ctx.stroke();
    });
    // X/Z 軸と原点リング
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.95)';
    ctx.lineWidth = 3.2;
    const mid = toPx(0);
    ctx.beginPath();
    ctx.moveTo(toPx(-10), mid);
    ctx.lineTo(toPx(10), mid);
    ctx.moveTo(mid, toPx(-10));
    ctx.lineTo(mid, toPx(10));
    ctx.stroke();

    ctx.strokeStyle = '#00ffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(mid, mid, (0.28 / 21) * size, 0, PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * ノーマル・ハードステージクリア時の「防壁突破」3D演出。
 * 座標平面（床グリッド）を亀裂入りポリゴン破片へ動的分割し、
 * カメラ方向へ拡大・回転しながら吹き飛ばすアニメーションを再生する。
 * 乱数は描画専用の rnd() のみを使用し、ゲーム側のシード乱数(sRnd)は消費しない。
 * @returns {Promise<void>} 演出アニメーション完了時に resolve する
 */
export function playBoardShatterEffect() {
  return new Promise(resolve => {
    let resolved = false;
    const finishOnce = () => {
      if (resolved) return;
      resolved = true;
      resolve();
    };

    const shatterGroup = new THREE.Group();
    scene.add(shatterGroup);

    const gridTex = createShatterGridTexture();
    const shardMat = new THREE.MeshBasicMaterial({
      map: gridTex,
      color: 0xb8f3ff,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x00ffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const crackMat = new THREE.LineBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });

    const disposables = [];
    const HALF = 10.5;
    const N = 8;
    const verts = [];
    for (let iz = 0; iz <= N; iz++) {
      const row = [];
      for (let ix = 0; ix <= N; ix++) {
        let x = -HALF + (ix / N) * (HALF * 2);
        let z = -HALF + (iz / N) * (HALF * 2);
        if (ix > 0 && ix < N) x += (rnd() - 0.5) * 1.15;
        if (iz > 0 && iz < N) z += (rnd() - 0.5) * 1.15;
        row.push({ x, z });
      }
      verts.push(row);
    }

    const crackPositions = [];
    const addTriangleShard = (a, b, c) => {
      crackPositions.push(a.x, 0.04, a.z, b.x, 0.04, b.z);
      crackPositions.push(b.x, 0.04, b.z, c.x, 0.04, c.z);
      crackPositions.push(c.x, 0.04, c.z, a.x, 0.04, a.z);

      const cx = (a.x + b.x + c.x) / 3;
      const cz = (a.z + b.z + c.z) / 3;
      const la = { x: a.x - cx, z: a.z - cz };
      const lb = { x: b.x - cx, z: b.z - cz };
      const lc = { x: c.x - cx, z: c.z - cz };
      const topY = 0.07;
      const botY = -0.07;

      // 三角柱破片ジオメトリ（上面・下面・側面3枚の8三角形）
      const posArr = new Float32Array([
        // 上面
        la.x, topY, la.z,  lb.x, topY, lb.z,  lc.x, topY, lc.z,
        // 下面
        la.x, botY, la.z,  lc.x, botY, lc.z,  lb.x, botY, lb.z,
        // 側面 A-B
        la.x, topY, la.z,  la.x, botY, la.z,  lb.x, botY, lb.z,
        la.x, topY, la.z,  lb.x, botY, lb.z,  lb.x, topY, lb.z,
        // 側面 B-C
        lb.x, topY, lb.z,  lb.x, botY, lb.z,  lc.x, botY, lc.z,
        lb.x, topY, lb.z,  lc.x, botY, lc.z,  lc.x, topY, lc.z,
        // 側面 C-A
        lc.x, topY, lc.z,  lc.x, botY, lc.z,  la.x, botY, la.z,
        lc.x, topY, lc.z,  la.x, botY, la.z,  la.x, topY, la.z,
      ]);
      const toU = v => (v.x + HALF) / (HALF * 2);
      const toV = v => 1 - (v.z + HALF) / (HALF * 2);
      const ua = toU(a), va = toV(a);
      const ub = toU(b), vb = toV(b);
      const uc = toU(c), vc = toV(c);
      const uvArr = new Float32Array([
        ua, va,  ub, vb,  uc, vc,
        ua, va,  uc, vc,  ub, vb,
        ua, va,  ua, va,  ub, vb,
        ua, va,  ub, vb,  ub, vb,
        ub, vb,  ub, vb,  uc, vc,
        ub, vb,  uc, vc,  uc, vc,
        uc, vc,  uc, vc,  ua, va,
        uc, vc,  ua, va,  ua, va,
      ]);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      geo.computeVertexNormals();

      const rimGeo = new THREE.BufferGeometry();
      rimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
        la.x, topY + 0.006, la.z,
        lb.x, topY + 0.006, lb.z,
        lc.x, topY + 0.006, lc.z,
      ]), 3));

      const shardMesh = new THREE.Mesh(geo, shardMat);
      shardMesh.position.set(cx, 0.02, cz);
      const rimLine = new THREE.LineLoop(rimGeo, edgeMat);
      shardMesh.add(rimLine);
      shatterGroup.add(shardMesh);
      disposables.push(geo, rimGeo);

      const dist = hypot2D(cx, cz) || 0.25;
      const outDirX = cx / dist;
      const outDirZ = cz / dist;
      const maxDist = hypot2D(HALF, HALF);
      const normDist = min(1, dist / maxDist);

      shards.push({
        mesh: shardMesh,
        baseX: cx,
        baseY: 0.02,
        baseZ: cz,
        delay: normDist * 0.14 + rnd() * 0.04,
        velX: outDirX * (5.5 + normDist * 10.5) + (rnd() - 0.5) * 3.8,
        velZ: outDirZ * (5.5 + normDist * 10.5) + (rnd() - 0.5) * 3.8,
        flyY: (camera.position.y || 36) * (0.68 + rnd() * 0.28),
        scaleBoost: 1.05 + rnd() * 0.95,
        rotVelX: (rnd() - 0.5) * PI * 3.4,
        rotVelY: (rnd() - 0.5) * PI * 2.6,
        rotVelZ: (rnd() - 0.5) * PI * 3.4,
      });
    };

    const shards = [];
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const p00 = verts[iz][ix];
        const p10 = verts[iz][ix + 1];
        const p01 = verts[iz + 1][ix];
        const p11 = verts[iz + 1][ix + 1];
        if (rnd() < 0.5) {
          addTriangleShard(p00, p10, p11);
          addTriangleShard(p00, p11, p01);
        } else {
          addTriangleShard(p00, p10, p01);
          addTriangleShard(p10, p11, p01);
        }
      }
    }

    const crackGeo = new THREE.BufferGeometry();
    crackGeo.setAttribute('position', new THREE.Float32BufferAttribute(crackPositions, 3));
    const crackLines = new THREE.LineSegments(crackGeo, crackMat);
    crackLines.renderOrder = 30;
    shatterGroup.add(crackLines);
    disposables.push(crackGeo);

    const liteActive = isLiteRenderActive();
    // 細いネオン発光リング衝撃波（帯状リングを廃止し、線幅の細い多重リング＋破線リングへ）
    const ringSegs = liteActive ? 56 : 96;
    const baseCirclePts = [];
    for (let i = 0; i <= ringSegs; i++) {
      const ang = (i / ringSegs) * PI * 2;
      baseCirclePts.push(V3(M.cos(ang), 0, M.sin(ang)));
    }
    const baseRingGeo = new THREE.BufferGeometry().setFromPoints(baseCirclePts);
    disposables.push(baseRingGeo);

    const ringSpecs = liteActive
      ? [
          { color: 0x1affd5, maxR: 20.5, maxOp: 0.95, delay: 0.0, dur: 0.84, dashed: false },
          { color: 0x38bdf8, maxR: 16.5, maxOp: 0.82, delay: 0.07, dur: 0.86, dashed: false },
        ]
      : [
          { color: 0x1affd5, maxR: 21.0, maxOp: 0.96, delay: 0.0, dur: 0.84, dashed: false },
          { color: 0x38bdf8, maxR: 17.6, maxOp: 0.86, delay: 0.06, dur: 0.86, dashed: false },
          { color: 0x34d399, maxR: 14.5, maxOp: 0.80, delay: 0.12, dur: 0.86, dashed: true },
          { color: 0xe0fff5, maxR: 23.0, maxOp: 0.72, delay: 0.18, dur: 0.82, dashed: false },
        ];

    const thinRings = ringSpecs.map((sp, idx) => {
      const mat = sp.dashed
        ? new THREE.LineDashedMaterial({
            color: new THREE.Color(sp.color).multiplyScalar(1.8),
            dashSize: 0.12,
            gapSize: 0.07,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
            fog: false,
          })
        : new THREE.LineBasicMaterial({
            color: new THREE.Color(sp.color).multiplyScalar(1.8),
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthTest: false,
            depthWrite: false,
            fog: false,
          });
      const line = new THREE.Line(baseRingGeo, mat);
      if (sp.dashed) line.computeLineDistances();
      line.position.y = 0.12 + idx * 0.03;
      line.scale.setScalar(0.15);
      line.visible = false;
      line.renderOrder = 32 + idx;
      shatterGroup.add(line);
      disposables.push(mat);
      return { line, mat, ...sp };
    });

    // ゆっくり空間を漂いながらチカチカネオン発光し、粒子数が少しずつ減りながら消える緑系パーティクル（normal・boss 共通）
    const pCount = liteActive ? 54 : 150;
    const pPositions = new Float32Array(pCount * 3);
    const pColors = new Float32Array(pCount * 3);
    const pPhases = new Float32Array(pCount);
    const pFreqs = new Float32Array(pCount);
    const pScales = new Float32Array(pCount);
    const pLifeSpans = new Float32Array(pCount);
    const pVelocities = [];
    const neonGreenPalette = [
      new THREE.Color(0x10b981),
      new THREE.Color(0x00e68a),
      new THREE.Color(0x1affd5),
      new THREE.Color(0x6ee7b7),
      new THREE.Color(0x34d399),
    ];

    for (let i = 0; i < pCount; i++) {
      const ang = rnd() * PI * 2;
      const rad = 0.4 + rnd() * 7.8;
      pPositions[i * 3] = M.cos(ang) * rad;
      pPositions[i * 3 + 1] = 0.25 + rnd() * 2.4;
      pPositions[i * 3 + 2] = M.sin(ang) * rad;

      const driftSpd = 0.011 + rnd() * 0.028;
      const liftSpd = 0.008 + rnd() * 0.022;
      pVelocities.push({
        vx: M.cos(ang) * driftSpd + (rnd() - 0.5) * 0.010,
        vy: liftSpd,
        vz: M.sin(ang) * driftSpd + (rnd() - 0.5) * 0.010,
        swayPhase: rnd() * PI * 2,
      });

      const col = neonGreenPalette[i % neonGreenPalette.length];
      pColors[i * 3] = col.r;
      pColors[i * 3 + 1] = col.g;
      pColors[i * 3 + 2] = col.b;

      pPhases[i] = rnd() * PI * 2;
      pFreqs[i] = 18 + rnd() * 28;
      pScales[i] = 0.55 + rnd() * 0.78;
      // 粒子ごとに寿命を0.42〜1.00に分散させ、時間経過とともに個数が少しずつ減っていくようにする
      pLifeSpans[i] = 0.42 + (i / pCount) * 0.46 + rnd() * 0.12;
    }

    const twinkleGeo = new THREE.BufferGeometry();
    twinkleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    twinkleGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
    twinkleGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhases, 1));
    twinkleGeo.setAttribute('aFreq', new THREE.BufferAttribute(pFreqs, 1));
    twinkleGeo.setAttribute('aScale', new THREE.BufferAttribute(pScales, 1));
    twinkleGeo.setAttribute('aLifeSpan', new THREE.BufferAttribute(pLifeSpans, 1));

    const twinkleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uBaseSize: { value: liteActive ? 21.0 : 27.0 },
      },
      vertexShader: [
        'attribute float aPhase;',
        'attribute float aFreq;',
        'attribute float aScale;',
        'attribute float aLifeSpan;',
        'varying vec3 vColor;',
        'varying float vTwinkle;',
        'varying float vLifeAlpha;',
        'uniform float uTime;',
        'uniform float uProgress;',
        'uniform float uBaseSize;',
        'void main() {',
        '  vColor = color;',
        '  float localP = uProgress / max(0.05, aLifeSpan);',
        '  if (localP >= 1.0) {',
        '    vTwinkle = 0.0;',
        '    vLifeAlpha = 0.0;',
        '    gl_PointSize = 0.0;',
        '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
        '    return;',
        '  }',
        '  float fadeIn = clamp(localP / 0.08, 0.0, 1.0);',
        '  float fadeOut = localP < 0.62 ? 1.0 : pow(max(0.0, 1.0 - (localP - 0.62) / 0.38), 1.5);',
        '  vLifeAlpha = fadeIn * fadeOut;',
        '  float s1 = sin(uTime * aFreq + aPhase);',
        '  float s2 = sin(uTime * (aFreq * 1.73) + aPhase * 2.1);',
        '  float raw = s1 * 0.65 + s2 * 0.35;',
        '  vTwinkle = clamp(smoothstep(-0.35, 0.78, raw), 0.04, 1.0);',
        '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
        '  gl_PointSize = uBaseSize * aScale * (0.55 + 0.65 * vTwinkle) * (0.45 + 0.55 * vLifeAlpha) * (24.0 / max(1.0, -mvPosition.z));',
        '  gl_Position = projectionMatrix * mvPosition;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vColor;',
        'varying float vTwinkle;',
        'varying float vLifeAlpha;',
        'void main() {',
        '  if (vLifeAlpha <= 0.001) discard;',
        '  vec2 uv = gl_PointCoord - vec2(0.5);',
        '  float d = length(uv) * 2.0;',
        '  if (d > 1.0) discard;',
        '  float core = exp(-d * d * 7.5);',
        '  float halo = pow(max(0.0, 1.0 - d), 2.2) * 0.75;',
        '  float intensity = (core * 1.6 + halo) * vTwinkle * vLifeAlpha;',
        '  vec3 neonCol = mix(vColor, vec3(0.92, 1.0, 0.96), core * vTwinkle * 0.65);',
        '  gl_FragColor = vec4(neonCol * (1.2 + vTwinkle * 1.4), clamp(intensity, 0.0, 1.0));',
        '}',
      ].join('\n'),
    });

    const twinklePoints = new THREE.Points(twinkleGeo, twinkleMat);
    twinklePoints.visible = false;
    twinklePoints.renderOrder = 135;
    scene.add(twinklePoints);

    registerTempEffect(twinklePoints, scene, () => {
      twinkleGeo.dispose();
      twinkleMat.dispose();
    }, { isClearEffect: true });

    registerTempEffect(shatterGroup, scene, () => {
      document.body.classList.remove('shake');
      disposables.forEach(g => g.dispose());
      gridTex.dispose();
      shardMat.dispose();
      edgeMat.dispose();
      crackMat.dispose();
      finishOnce();
    });

    let shattered = false;
    const CHARGE_END = 0.14;

    gameState.animations.push({
      age: 0,
      duration: 84,
      update: p => {
        if (p <= CHARGE_END) {
          const cp = p / CHARGE_END;
          const easeOut = 1 - M.pow(1 - cp, 2);
          crackMat.opacity = easeOut;
          shatterGroup.position.set(
            (rnd() - 0.5) * 0.14 * cp,
            0.03 * easeOut,
            (rnd() - 0.5) * 0.14 * cp
          );
          return;
        }

        if (!shattered) {
          shattered = true;
          shatterGroup.position.set(0, 0, 0);
          boardGroup.visible = false;
          (gameState.obstacleMeshes || []).forEach(m => {
            m.visible = false;
          });
          (gameState.specialFloorMeshes || []).forEach(m => {
            m.visible = false;
          });
          (gameState.supplyCapsuleMeshes || []).forEach(m => {
            m.visible = false;
          });
          playBoardShatterSound();
          document.body.classList.add('shake');

          // 長めに空間を漂いチカチカ明滅しながら少しずつ数を減らして消える緑ネオン粒子
          twinklePoints.visible = true;
          const particleDuration = liteActive ? 220 : 320;
          gameState.animations.push({
            isClearEffect: true,
            age: 0,
            duration: particleDuration,
            update: pp => {
              twinkleMat.uniforms.uTime.value += 0.025;
              twinkleMat.uniforms.uProgress.value = pp;

              const arr = twinkleGeo.attributes.position.array;
              const tNow = twinkleMat.uniforms.uTime.value;
              for (let i = 0; i < pCount; i++) {
                const v = pVelocities[i];
                const swayX = M.sin(tNow * 2.1 + v.swayPhase) * 0.006;
                const swayZ = M.cos(tNow * 1.85 + v.swayPhase) * 0.006;
                arr[i * 3] += v.vx + swayX;
                arr[i * 3 + 1] += v.vy;
                arr[i * 3 + 2] += v.vz + swayZ;
                v.vx *= 0.995;
                v.vy *= 0.996;
                v.vz *= 0.995;
              }
              twinkleGeo.attributes.position.needsUpdate = true;
            },
            onComplete: () => {
              cleanupTempEffect(twinklePoints);
            },
          });
        }

        const bp = (p - CHARGE_END) / (1 - CHARGE_END);
        crackLines.visible = bp < 0.22;
        crackMat.opacity = max(0, 1 - bp / 0.22);

        // 細い多重ネオン衝撃波リングの展開
        for (let i = 0; i < thinRings.length; i++) {
          const rg = thinRings[i];
          if (bp < rg.delay || bp > rg.delay + rg.dur) {
            rg.line.visible = false;
            continue;
          }
          rg.line.visible = true;
          const rp = (bp - rg.delay) / rg.dur;
          const easeOut = 1 - M.pow(1 - rp, 2.5);
          const fIn = min(1, rp / 0.08);
          const fOut = M.pow(1 - rp, 1.35);
          rg.line.scale.setScalar(0.35 + easeOut * rg.maxR);
          rg.mat.opacity = rg.maxOp * fIn * fOut;
        }

        const fade = bp < 0.62 ? 1.0 : max(0, 1 - (bp - 0.62) / 0.38);
        shardMat.opacity = 0.94 * fade;
        edgeMat.opacity = 0.9 * fade;

        for (let i = 0; i < shards.length; i++) {
          const s = shards[i];
          const t = max(0, min(1, (bp - s.delay) / (1 - s.delay)));
          const eOut = 1 - M.pow(1 - t, 2.1);
          const eLift = M.pow(t, 1.32);
          s.mesh.position.set(
            s.baseX + s.velX * eOut,
            s.baseY + s.flyY * eLift,
            s.baseZ + s.velZ * eOut
          );
          s.mesh.rotation.set(s.rotVelX * t, s.rotVelY * t, s.rotVelZ * t);
          s.mesh.scale.setScalar(1 + s.scaleBoost * eLift);
        }
      },
      onComplete: () => {
        cleanupTempEffect(shatterGroup);
        finishOnce();
      }
    });
  });
}

// --- 盤面視覚補助（矢印・マーカー・対称軸・回転軸・同心円） ---
export const arrowHelper = new THREE.ArrowHelper(V3(1, 0, 0), V3(0, 0, 0), 0, 0x00ffff, 0.4, 0.3);
arrowHelper.visible = false;
scene.add(arrowHelper);

export const markerMesh = new THREE.Mesh(new THREE.CircleGeometry(0.4, 32), new THREE.MeshBasicMaterial({
  color: 0xff4757,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.8,
  depthTest: false,
  depthWrite: false
}));
markerMesh.rotation.x = -PI / 2;
markerMesh.position.y = 0.45;
markerMesh.renderOrder = 20;
markerMesh.visible = false;
scene.add(markerMesh);

export const centerMarkerMesh = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.6, 32), new THREE.MeshBasicMaterial({
  color: 0xff64c8,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.9,
  depthTest: false,
  depthWrite: false
}));
centerMarkerMesh.rotation.x = -PI / 2;
centerMarkerMesh.position.y = 0.45;
centerMarkerMesh.renderOrder = 20;
centerMarkerMesh.visible = false;
scene.add(centerMarkerMesh);

export const vertexMarkersGroup = new THREE.Group();
scene.add(vertexMarkersGroup);
const vMarkerGeo = new THREE.CircleGeometry(0.3, 16);
const vMarkerMat = new THREE.MeshBasicMaterial({ color: 0x00ffff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });

export function updateVertexMarkers(mesh) {
  vertexMarkersGroup.clear();
  if (!mesh) return;
  getPanelVertices(mesh).forEach(v => {
    const m = new THREE.Mesh(vMarkerGeo, vMarkerMat);
    m.rotation.x = -PI / 2;
    m.position.set(v.x, 0.06, v.z);
    vertexMarkersGroup.add(m);
  });
  vertexMarkersGroup.visible = true;
}

const axisHighlightGeo = new THREE.PlaneGeometry(40, 0.10);
axisHighlightGeo.rotateX(-PI / 2);
const axisHighlight = new THREE.Mesh(axisHighlightGeo, new THREE.MeshBasicMaterial({
  color: 0xffe066,
  transparent: true,
  opacity: 0.95,
  side: THREE.DoubleSide,
  depthTest: false,
  depthWrite: false
}));
axisHighlight.renderOrder = 15;
axisHighlight.visible = false;
axisHighlight.position.y = 0.25;
scene.add(axisHighlight);

const axisPerpGeo = new THREE.BufferGeometry().setFromPoints([V3(-20, 0, 0), V3(20, 0, 0)]);
const axisPerpHighlight = new THREE.Line(axisPerpGeo, new THREE.LineDashedMaterial({
  color: 0xffe066,
  dashSize: 0.3,
  gapSize: 0.22,
  transparent: true,
  opacity: 0.8,
  depthTest: false,
  depthWrite: false
}));
axisPerpHighlight.computeLineDistances();
axisPerpHighlight.renderOrder = 16;
axisPerpHighlight.visible = false;
axisPerpHighlight.position.y = 0.42;
scene.add(axisPerpHighlight);

const perpTickPositions = [];
for (let i = -7; i <= 7; i++) {
  if (i !== 0) perpTickPositions.push(i, 0, 0);
}
const perpTickGeo = new THREE.BufferGeometry();
perpTickGeo.setAttribute('position', new THREE.Float32BufferAttribute(perpTickPositions, 3));
const axisPerpTicks = new THREE.Points(perpTickGeo, new THREE.PointsMaterial({
  color: 0xfff3a8,
  size: 0.3,
  transparent: true,
  opacity: 0.95,
  depthTest: false,
  depthWrite: false
}));
axisPerpTicks.renderOrder = 17;
axisPerpTicks.visible = false;
axisPerpTicks.position.y = 0.43;
scene.add(axisPerpTicks);

export function updateReflectAxes(x, z, axisType, isConfirmed = false) {
const isDiag = axisType === '/' || axisType === '\\';
  const rotY = axisType === '-' ? 0 : axisType === '|' ? PI / 2 : axisType === '/' ? PI / 4 : -PI / 4;
  axisHighlight.position.set(x, 0.42, z);
  axisHighlight.rotation.y = rotY;
  axisHighlight.visible = true;
  axisPerpHighlight.position.set(x, 0.42, z);
  axisPerpHighlight.rotation.y = rotY + PI / 2;
  axisPerpHighlight.visible = true;
  axisPerpTicks.position.set(x, 0.43, z);
  axisPerpTicks.rotation.y = rotY + PI / 2;
  axisPerpTicks.scale.set(isDiag ? M.SQRT2 : 1, 1, 1);
  axisPerpTicks.visible = isConfirmed;
}

const rotAxesGroup = new THREE.Group();
rotAxesGroup.position.y = 0.25;
rotAxesGroup.visible = false;
scene.add(rotAxesGroup);

const rotAxisMeshSolidMat = new THREE.MeshBasicMaterial({
  color: 0xff64c8,
  transparent: true,
  opacity: 0.92,
  side: THREE.DoubleSide,
  depthTest: false,
  depthWrite: false
});
const rotAxisMeshPreviewMat = new THREE.MeshBasicMaterial({
  color: 0xff64c8,
  transparent: true,
  opacity: 0.55,
  side: THREE.DoubleSide,
  depthTest: false,
  depthWrite: false
});
const rotAxisXGeo = new THREE.PlaneGeometry(14, 0.06);
rotAxisXGeo.rotateX(-PI / 2);
const rotAxisZGeo = new THREE.PlaneGeometry(0.06, 14);
rotAxisZGeo.rotateX(-PI / 2);
const rotAxisXLine = new THREE.Mesh(rotAxisXGeo, rotAxisMeshPreviewMat);
const rotAxisZLine = new THREE.Mesh(rotAxisZGeo, rotAxisMeshPreviewMat);
rotAxisXLine.renderOrder = rotAxisZLine.renderOrder = 15;
rotAxesGroup.add(rotAxisXLine, rotAxisZLine);

const rotTickPositions = [];
for (let i = -7; i <= 7; i++) {
  if (i !== 0) rotTickPositions.push(i, 0, 0, 0, 0, i);
}
const rotTickGeo = new THREE.BufferGeometry();
rotTickGeo.setAttribute('position', new THREE.Float32BufferAttribute(rotTickPositions, 3));
const rotTickMat = new THREE.PointsMaterial({
  color: 0xffa8e2,
  size: 0.26,
  transparent: true,
  opacity: 0.9,
  depthTest: false,
  depthWrite: false
});
const rotTickPoints = new THREE.Points(rotTickGeo, rotTickMat);
rotTickPoints.renderOrder = 16;
rotAxesGroup.add(rotTickPoints);

export function updateRotAxes(x, z, isConfirmed) {
  rotAxesGroup.position.set(x, 0.25, z);
  rotAxisXLine.material = rotAxisZLine.material = isConfirmed ? rotAxisMeshSolidMat : rotAxisMeshPreviewMat;
  rotTickPoints.visible = isConfirmed;
  rotAxesGroup.visible = true;
}

const rotConcentricGroup = new THREE.Group();
rotConcentricGroup.position.y = 0.24;
rotConcentricGroup.visible = false;
scene.add(rotConcentricGroup);
const rotCircles = [];
[1, 2, 3, 4, 5, 6].forEach(radius => {
  const pts = [];
  for (let i = 0; i <= 64; i++) {
    const theta = (i / 64) * PI * 2;
    pts.push(V3(M.cos(theta) * radius, 0, M.sin(theta) * radius));
  }
  const mat = new THREE.LineBasicMaterial({
    color: 0xff64c8,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false
  });
  const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), mat);
  line.renderOrder = 14;
  rotConcentricGroup.add(line);
  rotCircles.push({ line, mat, baseRadius: radius });
});

export function triggerRotConcentricCircles(x, z) {
  rotConcentricGroup.position.set(x, 0.24, z);
  rotConcentricGroup.visible = true;
  rotCircles.forEach((c, idx) => {
    c.line.scale.setScalar(0.01);
    c.mat.opacity = 0;
    const delay = idx * 3;
    gameState.animations.push({
      age: -delay,
      duration: 24,
      update: p => {
        if (p <= 0 || !rotConcentricGroup.visible) return;
        const ease = 1 - M.pow(1 - p, 3);
        c.line.scale.setScalar(max(0.01, ease));
        c.mat.opacity = ease * 0.42;
      },
      onComplete: () => {
        if (!rotConcentricGroup.visible) return;
        c.line.scale.setScalar(1);
        c.mat.opacity = 0.42;
      }
    });
  });
}

// --- スキル5『プレディクション』移動先ゴースト表示（確定前プレビュー） ---
export const predictionGhostGroup = new THREE.Group();
predictionGhostGroup.renderOrder = 22;
scene.add(predictionGhostGroup);
let predictionGhostDisposables = [];
let tutorialMatchedHole = null;
let lastTutorialSnapMatch = false;

export function clearPredictionGhost() {
  tutorialMatchedHole = null;
  lastTutorialSnapMatch = false;
  while (predictionGhostGroup.children.length > 0) {
    predictionGhostGroup.remove(predictionGhostGroup.children[0]);
  }
  while (predictionGhostDisposables.length > 0) {
    predictionGhostDisposables.pop().dispose();
  }
}

function findMatchingVisibleHoleForVerts(endVerts) {
  if (!Array.isArray(endVerts) || endVerts.length < 3) return null;
  return (gameState.holeMeshes || []).find(hMesh => {
    if (!hMesh || !hMesh.visible) return false;
    const hVerts = getPanelVertices(hMesh);
    return endVerts.length === hVerts.length && endVerts.every(pv => hVerts.some(hv => hypot2D(pv.x - hv.x, pv.z - hv.z) < 0.1));
  }) || null;
}

export function updatePredictionGhost(hoverGridOverride = null) {
  while (predictionGhostGroup.children.length > 0) {
    predictionGhostGroup.remove(predictionGhostGroup.children[0]);
  }
  while (predictionGhostDisposables.length > 0) {
    predictionGhostDisposables.pop().dispose();
  }
  if (gameState.currentPhase !== PHASE.TARGETING || !gameState.selectedCard || !gameState.selectedPanel) {
    tutorialMatchedHole = null;
    lastTutorialSnapMatch = false;
    return;
  }
  const u = gameState.selectedCard.userData;
  if (!isPredictionActiveForMoveCard(u)) {
    tutorialMatchedHole = null;
    lastTutorialSnapMatch = false;
    return;
  }

  const isTut = Boolean(gameState.isTutorialMode);
  const rotCenterResolved = gameState.rotCenter || (isTut ? hoverGridOverride : null);
  const rotDirResolved = gameState.selectedRotDir || (isTut ? 'cw' : null);

  let translateValid = true;
  if (u.type === 'translate') {
    const dist = gameState.pendingVec ? (abs(round(gameState.pendingVec.x)) + abs(round(gameState.pendingVec.z))) : 0;
    translateValid = Boolean(gameState.pendingVec && isValidTranslateVector(u, gameState.pendingVec));
    if (!gameState.pendingVec || (!isTut && !translateValid) || (isTut && dist <= 0)) {
      tutorialMatchedHole = null;
      lastTutorialSnapMatch = false;
      return;
    }
  } else if (u.type === 'rotate') {
    if (!rotCenterResolved || !rotDirResolved) {
      tutorialMatchedHole = null;
      lastTutorialSnapMatch = false;
      return;
    }
  } else if (u.type === 'reflect') {
    if (!rotCenterResolved) {
      tutorialMatchedHole = null;
      lastTutorialSnapMatch = false;
      return;
    }
  } else {
    tutorialMatchedHole = null;
    lastTutorialSnapMatch = false;
    return;
  }

  const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
  const moveRes = computeCardMoveTransform(gameState.selectedPanel, u, {
    pendingVec: gameState.pendingVec,
    rotCenter: rotCenterResolved,
    selectedRotDir: rotDirResolved,
    blockers,
  });

  const localPoints = gameState.selectedPanel.userData?.localPoints;
  if (!Array.isArray(localPoints) || localPoints.length < 3) return;
  const endVerts = computeTransformedWorldVerts(
    localPoints,
    moveRes.endPos,
    moveRes.endQuat,
    moveRes.endScale || gameState.selectedPanel.scale
  );
  if (endVerts.length < 3) return;

  const isOverallValid = moveRes.isValid && (u.type !== 'translate' || translateValid);
  const matchedHole = (isTut && isOverallValid) ? findMatchingVisibleHoleForVerts(endVerts) : null;
  if (isTut) {
    tutorialMatchedHole = matchedHole;
    const nowMatched = Boolean(matchedHole);
    if (nowMatched && !lastTutorialSnapMatch) {
      playClickSound();
    }
    lastTutorialSnapMatch = nowMatched;
  } else {
    tutorialMatchedHole = null;
    lastTutorialSnapMatch = false;
  }

  const ghostHex = !isOverallValid
    ? 0xff4757
    : matchedHole
      ? 0x2ee59d
      : u.type === 'rotate'
        ? 0xf472b6
        : u.type === 'reflect'
          ? 0xffe066
          : 0x00ffff;

  const shape = new THREE.Shape(endVerts.map((v) => V2(v.x, -v.z)));
  const fillGeo = new THREE.ShapeGeometry(shape);
  fillGeo.rotateX(-PI / 2);
  const fillMat = new THREE.MeshBasicMaterial({
    color: ghostHex,
    transparent: true,
    opacity: matchedHole ? 0.36 : 0.24,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.position.y = 0.08;
  fillMesh.renderOrder = 22;
  predictionGhostGroup.add(fillMesh);
  predictionGhostDisposables.push(fillGeo, fillMat);

  const loopPts = endVerts.map((v) => V3(v.x, 0.095, v.z));
  const lineGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
  const lineMat = new THREE.LineBasicMaterial({
    color: matchedHole ? 0xb7ffdd : 0xffffff,
    transparent: true,
    opacity: matchedHole ? 0.98 : 0.92,
    depthTest: false,
    depthWrite: false,
  });
  const loop = new THREE.LineLoop(lineGeo, lineMat);
  loop.renderOrder = 23;
  predictionGhostGroup.add(loop);
  predictionGhostDisposables.push(lineGeo, lineMat);

  // 視認性補助：ゴースト枠の内側にもテーマ色の線を表示
  const innerLineMat = new THREE.LineBasicMaterial({
    color: ghostHex,
    transparent: true,
    opacity: matchedHole ? 0.95 : 0.85,
    depthTest: false,
    depthWrite: false,
  });
  const innerLoop = new THREE.LineLoop(lineGeo, innerLineMat);
  innerLoop.position.y = 0.005;
  innerLoop.renderOrder = 23;
  predictionGhostGroup.add(innerLoop);
  predictionGhostDisposables.push(innerLineMat);
}

// --- 移動確定後の幾何学ハイライト描画（盤面ブロックとは独立管理・共有ジオメトリ非破壊） ---
export const geoHighlightGroup = new THREE.Group();
geoHighlightGroup.renderOrder = 18;
scene.add(geoHighlightGroup);
let geoHighlightDisposables = [];
let geoHighlightEntries = [];
let geoHighlightSeq = 0;

/**
 * 幾何学ハイライト群の専用リソースを安全に破棄・クリアする（sharedDotGeo 等には一切触れない）
 */
export function clearGeometricMoveHighlight() {
  geoHighlightSeq += 1;
  while (geoHighlightGroup.children.length > 0) {
    geoHighlightGroup.remove(geoHighlightGroup.children[0]);
  }
  while (geoHighlightDisposables.length > 0) {
    geoHighlightDisposables.pop().dispose();
  }
  geoHighlightEntries = [];
}

function computeTransformedWorldVerts(localPoints, pos, quat, scale) {
  const sc = scale || SC_10;
  return (localPoints || []).map((pt) => {
    const v = V3(pt.x * sc.x, pt.y * sc.y, 0);
    v.applyQuaternion(quat);
    v.add(pos);
    return { x: v.x, z: v.z };
  });
}

function addPolyGhostToHighlight(verts, fillColor, lineColor, fillBaseOpacity, lineBaseOpacity, yPos) {
  if (!verts || verts.length < 3) return;
  const shape = new THREE.Shape(verts.map((v) => V2(v.x, -v.z)));
  const fillGeo = new THREE.ShapeGeometry(shape);
  fillGeo.rotateX(-PI / 2);
  const fillMat = new THREE.MeshBasicMaterial({
    color: fillColor,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.position.y = yPos;
  fillMesh.renderOrder = 18;
  geoHighlightGroup.add(fillMesh);
  geoHighlightDisposables.push(fillGeo, fillMat);
  geoHighlightEntries.push({ mat: fillMat, baseOpacity: fillBaseOpacity });

  const loopPts = verts.map((v) => V3(v.x, yPos + 0.01, v.z));
  const lineGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
  const lineMat = new THREE.LineBasicMaterial({
    color: lineColor,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const loop = new THREE.LineLoop(lineGeo, lineMat);
  loop.renderOrder = 19;
  geoHighlightGroup.add(loop);
  geoHighlightDisposables.push(lineGeo, lineMat);
  geoHighlightEntries.push({ mat: lineMat, baseOpacity: lineBaseOpacity });
}

function addLineToHighlight(pts, colorHex, baseOpacity, dashed = false) {
  if (!pts || pts.length < 2) return;
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = dashed
    ? new THREE.LineDashedMaterial({
        color: colorHex,
        dashSize: 0.28,
        gapSize: 0.18,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      })
    : new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      });
  const line = new THREE.Line(geo, mat);
  if (dashed) line.computeLineDistances();
  line.renderOrder = 20;
  geoHighlightGroup.add(line);
  geoHighlightDisposables.push(geo, mat);
  geoHighlightEntries.push({ mat, baseOpacity });
}

/**
 * カードによる図形移動の確定直後に、変換種別に応じた幾何学ハイライト（軌跡・補助線・扇形面・対称軸直交線）を描画する
 */
export function spawnGeometricMoveHighlight({
  moveType,
  localPoints,
  startPos,
  startQuat,
  startScale,
  endPos,
  endQuat,
  endScale,
  rotCenter = null,
  rotAngle = 0,
  axisType = '|',
}) {
  if (!Array.isArray(localPoints) || localPoints.length < 3 || !startPos || !endPos) return;
  clearGeometricMoveHighlight();
  const mySeq = geoHighlightSeq;
  const isLite = isLiteRenderActive();

  const startVerts = computeTransformedWorldVerts(localPoints, startPos, startQuat, startScale);
  const endVerts = computeTransformedWorldVerts(localPoints, endPos, endQuat, endScale || startScale);
  const avg = (vs) => ({
    x: vs.reduce((s, v) => s + v.x, 0) / vs.length,
    z: vs.reduce((s, v) => s + v.z, 0) / vs.length,
  });
  const cStart = avg(startVerts);
  const cEnd = avg(endVerts);

  const themeHex = moveType === 'rotate'
    ? 0xf472b6
    : moveType === 'reflect'
      ? 0xffe066
      : moveType === 'teleport'
        ? 0x2ee59d
        : 0x38bdf8;

  // 移動前の半透明ゴースト面＋移動後の着地輪郭
  addPolyGhostToHighlight(startVerts, themeHex, themeHex, 0.14, 0.55, 0.05);
  addPolyGhostToHighlight(endVerts, themeHex, 0xffffff, 0.08, 0.65, 0.06);

  if (moveType === 'translate') {
    const stride = isLite ? 2 : 1;
    for (let i = 0; i < startVerts.length; i += stride) {
      addLineToHighlight(
        [V3(startVerts[i].x, 0.09, startVerts[i].z), V3(endVerts[i].x, 0.09, endVerts[i].z)],
        0x7dd3fc,
        0.58,
        true
      );
    }
    addLineToHighlight([V3(cStart.x, 0.11, cStart.z), V3(cEnd.x, 0.11, cEnd.z)], 0x00ffff, 0.9, false);
  } else if (moveType === 'rotate' && rotCenter) {
    const ringGeo = new THREE.RingGeometry(0.18, 0.34, isLite ? 18 : 28);
    ringGeo.rotateX(-PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff64c8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(rotCenter.x, 0.12, rotCenter.z);
    ring.renderOrder = 21;
    geoHighlightGroup.add(ring);
    geoHighlightDisposables.push(ringGeo, ringMat);
    geoHighlightEntries.push({ mat: ringMat, baseOpacity: 0.9 });

    // 回転中心から重心への2半径線と扇形面
    const rdx = cStart.x - rotCenter.x;
    const rdz = cStart.z - rotCenter.z;
    const radius = hypot2D(rdx, rdz);
    if (radius > 0.15) {
      addLineToHighlight([V3(rotCenter.x, 0.1, rotCenter.z), V3(cStart.x, 0.1, cStart.z)], 0xf9a8d4, 0.72, false);
      addLineToHighlight([V3(rotCenter.x, 0.1, rotCenter.z), V3(cEnd.x, 0.1, cEnd.z)], 0xf472b6, 0.85, false);
      const segs = isLite ? 14 : 26;
      const startAng = M.atan2(rdz, rdx);
      // Y軸正回転では z' = -x sin θ + z cos θ となるため、角度の符号をThree.js右手系に合わせる
      const sectorVerts = [0, 0, 0];
      for (let s = 0; s <= segs; s++) {
        const a = -rotAngle * (s / segs);
        const vx = rdx * M.cos(a) - rdz * M.sin(a);
        const vz = rdx * M.sin(a) + rdz * M.cos(a);
        sectorVerts.push(vx, 0, vz);
      }
      const sectorIndices = [];
      for (let s = 1; s <= segs; s++) {
        sectorIndices.push(0, s, s + 1);
      }
      const sectorGeo = new THREE.BufferGeometry();
      sectorGeo.setAttribute('position', new THREE.Float32BufferAttribute(sectorVerts, 3));
      sectorGeo.setIndex(sectorIndices);
      const sectorMat = new THREE.MeshBasicMaterial({
        color: 0xf472b6,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
      });
      const sectorMesh = new THREE.Mesh(sectorGeo, sectorMat);
      sectorMesh.position.set(rotCenter.x, 0.055, rotCenter.z);
      sectorMesh.renderOrder = 17;
      geoHighlightGroup.add(sectorMesh);
      geoHighlightDisposables.push(sectorGeo, sectorMat);
      geoHighlightEntries.push({ mat: sectorMat, baseOpacity: 0.16 });
      void startAng;
    }

    // 頂点ごとの回転円弧軌跡
    const arcCount = isLite ? 1 : startVerts.length;
    const arcSegs = isLite ? 16 : 24;
    for (let i = 0; i < arcCount; i++) {
      const vx0 = startVerts[i].x - rotCenter.x;
      const vz0 = startVerts[i].z - rotCenter.z;
      if (hypot2D(vx0, vz0) < 0.1) continue;
      const arcPts = [];
      for (let s = 0; s <= arcSegs; s++) {
        const a = -rotAngle * (s / arcSegs);
        arcPts.push(V3(rotCenter.x + vx0 * M.cos(a) - vz0 * M.sin(a), 0.1, rotCenter.z + vx0 * M.sin(a) + vz0 * M.cos(a)));
      }
      addLineToHighlight(arcPts, 0xfbcfe8, 0.55, true);
    }
  } else if (moveType === 'reflect' && rotCenter) {
    // 対称軸ライン
    const dir = axisType === '-'
      ? { x: 1, z: 0 }
      : axisType === '|'
        ? { x: 0, z: 1 }
        : axisType === '/'
          ? { x: M.SQRT1_2, z: -M.SQRT1_2 }
          : { x: M.SQRT1_2, z: M.SQRT1_2 };
    addLineToHighlight(
      [
        V3(rotCenter.x - dir.x * 14, 0.11, rotCenter.z - dir.z * 14),
        V3(rotCenter.x + dir.x * 14, 0.11, rotCenter.z + dir.z * 14),
      ],
      0xffe066,
      0.85,
      false
    );
    // 対応頂点を結ぶ対称軸と直交する補助線分＋中点（軸交点）マーカー
    const midPositions = [];
    const stride = isLite ? 2 : 1;
    for (let i = 0; i < startVerts.length; i += stride) {
      const sv = startVerts[i];
      const ev = endVerts[i];
      addLineToHighlight([V3(sv.x, 0.095, sv.z), V3(ev.x, 0.095, ev.z)], 0xfef08a, 0.62, true);
      midPositions.push((sv.x + ev.x) * 0.5, 0.12, (sv.z + ev.z) * 0.5);
    }
    if (midPositions.length > 0) {
      const ptsGeo = new THREE.BufferGeometry();
      ptsGeo.setAttribute('position', new THREE.Float32BufferAttribute(midPositions, 3));
      const ptsMat = new THREE.PointsMaterial({
        color: 0xffffff,
        size: 0.28,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      });
      const pts = new THREE.Points(ptsGeo, ptsMat);
      pts.renderOrder = 22;
      geoHighlightGroup.add(pts);
      geoHighlightDisposables.push(ptsGeo, ptsMat);
      geoHighlightEntries.push({ mat: ptsMat, baseOpacity: 0.9 });
    }
  } else {
    addLineToHighlight([V3(cStart.x, 0.11, cStart.z), V3(cEnd.x, 0.11, cEnd.z)], 0x2ee59d, 0.78, true);
  }

  const totalDuration = isLite ? 58 : 88;
  gameState.animations.push({
    age: 0,
    duration: totalDuration,
    update: (p) => {
      if (geoHighlightSeq !== mySeq) return;
      const env = p < 0.15 ? p / 0.15 : (p > 0.65 ? max(0, 1 - (p - 0.65) / 0.35) : 1);
      for (const item of geoHighlightEntries) {
        item.mat.opacity = item.baseOpacity * env;
      }
    },
    onComplete: () => {
      if (geoHighlightSeq === mySeq) {
        clearGeometricMoveHighlight();
      }
    },
  });
}

// --- 動的カードテクスチャ生成 ---
function drawPolygonPath3D(ctx, cx, cy, r, sides, startAngle = 0) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i * PI * 2) / sides;
    const x = cx + M.cos(a) * r;
    const y = cy + M.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawPolygonVertices3D(ctx, cx, cy, r, sides, startAngle, dotR, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i * PI * 2) / sides;
    ctx.beginPath();
    ctx.arc(cx + M.cos(a) * r, cy + M.sin(a) * r, dotR, 0, PI * 2);
    ctx.fill();
  }
}

function drawCornerBrackets3D(ctx, x, y, w, h, len) {
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
}

function hexToRgba3D(hex, alpha) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return `rgba(${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}, ${alpha})`;
}

function drawConfirmedCardFrame3D(ctx, rar, themeColor) {
  ctx.save();
  if (rar === 'common' || rar === 'status') {
    ctx.strokeStyle = themeColor;
    ctx.lineWidth = rar === 'status' ? 6 : 4;
    ctx.shadowColor = themeColor;
    ctx.shadowBlur = rar === 'status' ? 14 : 6;
    ctx.beginPath();
    ctx.roundRect(12, 12, 376, 576, 20);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = themeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(22, 22, 356, 556, 14);
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (rar === 'strange') {
    ctx.strokeStyle = themeColor;
    ctx.lineWidth = 5;
    ctx.shadowColor = themeColor;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(11, 11, 378, 578, 20);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = themeColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(20, 20, 360, 560, 14);
    ctx.stroke();
    ctx.lineWidth = 3.2;
    drawCornerBrackets3D(ctx, 15, 15, 370, 570, 26);
    ctx.fillStyle = themeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(11, 184);
    ctx.lineTo(25, 198);
    ctx.lineTo(25, 224);
    ctx.moveTo(11, 288);
    ctx.lineTo(25, 274);
    ctx.lineTo(25, 248);
    ctx.moveTo(389, 184);
    ctx.lineTo(375, 198);
    ctx.lineTo(375, 224);
    ctx.moveTo(389, 288);
    ctx.lineTo(375, 274);
    ctx.lineTo(375, 248);
    ctx.stroke();
    [
      [25, 224],
      [25, 248],
      [375, 224],
      [375, 248]
    ].forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, PI * 2);
      ctx.fill();
    });
    ctx.restore();
    return;
  }
  ctx.strokeStyle = themeColor;
  ctx.lineWidth = 6.5;
  ctx.shadowColor = themeColor;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(10, 10, 380, 580, 22);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = themeColor;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([34, 10, 8, 10]);
  ctx.beginPath();
  ctx.roundRect(18, 18, 364, 564, 17);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = themeColor;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(24, 24, 352, 552, 13);
  ctx.stroke();
  ctx.lineWidth = 3.6;
  drawCornerBrackets3D(ctx, 14, 14, 372, 572, 32);
  ctx.fillStyle = themeColor;
  [
    [21, 21],
    [379, 21],
    [21, 579],
    [379, 579]
  ].forEach(([nx, ny]) => {
    ctx.beginPath();
    ctx.arc(nx, ny, 4.2, 0, PI * 2);
    ctx.fill();
  });
  ctx.lineWidth = 2;
  ctx.shadowColor = themeColor;
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.moveTo(10, 168);
  ctx.lineTo(24, 182);
  ctx.lineTo(24, 214);
  ctx.lineTo(34, 224);
  ctx.moveTo(10, 304);
  ctx.lineTo(24, 290);
  ctx.lineTo(24, 258);
  ctx.lineTo(34, 248);
  ctx.moveTo(390, 168);
  ctx.lineTo(376, 182);
  ctx.lineTo(376, 214);
  ctx.lineTo(366, 224);
  ctx.moveTo(390, 304);
  ctx.lineTo(376, 290);
  ctx.lineTo(376, 258);
  ctx.lineTo(366, 248);
  ctx.moveTo(116, 10);
  ctx.lineTo(128, 22);
  ctx.lineTo(152, 22);
  ctx.moveTo(284, 10);
  ctx.lineTo(272, 22);
  ctx.lineTo(248, 22);
  ctx.moveTo(116, 590);
  ctx.lineTo(128, 578);
  ctx.lineTo(164, 578);
  ctx.moveTo(284, 590);
  ctx.lineTo(272, 578);
  ctx.lineTo(236, 578);
  ctx.stroke();
  [
    [34, 224],
    [34, 248],
    [366, 224],
    [366, 248],
    [152, 22],
    [248, 22],
    [164, 578],
    [236, 578],
    [24, 182],
    [24, 290],
    [376, 182],
    [376, 290]
  ].forEach(([x, y]) => {
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, PI * 2);
    ctx.fill();
  });
  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawConfirmedCardCenterCircle3D(ctx, rar, themeColor, symbol) {
  const cx = 200, cy = 236;
  ctx.save();
  if (rar === 'common' || rar === 'status') {
    ctx.strokeStyle = themeColor;
    ctx.shadowColor = themeColor;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 2.5;
    [
      [44, []],
      [58, [6, 10]],
      [72, [22, 14, 6, 14]]
    ].forEach(([r, dash]) => {
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, PI * 2);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
  } else if (rar === 'strange') {
    ctx.strokeStyle = themeColor;
    ctx.shadowColor = themeColor;
    ctx.shadowBlur = 12;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.2;
    ctx.setLineDash([24, 12, 6, 12]);
    ctx.beginPath();
    ctx.arc(cx, cy, 72, 0, PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2.2;
    drawPolygonPath3D(ctx, cx, cy, 58, 6, 0);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.65;
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3;
      ctx.beginPath();
      ctx.moveTo(cx + M.cos(a) * 42, cy + M.sin(a) * 42);
      ctx.lineTo(cx + M.cos(a) * 72, cy + M.sin(a) * 72);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    drawPolygonVertices3D(ctx, cx, cy, 58, 6, 0, 3.6, themeColor);
    ctx.shadowBlur = 0;
  } else {
    const haloGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 78);
    haloGrad.addColorStop(0, hexToRgba3D(themeColor, 0.24));
    haloGrad.addColorStop(0.65, hexToRgba3D(themeColor, 0.08));
    haloGrad.addColorStop(1, hexToRgba3D(themeColor, 0));
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 78, 0, PI * 2);
    ctx.fill();
    ctx.strokeStyle = themeColor;
    ctx.shadowColor = themeColor;
    ctx.shadowBlur = 16;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.4;
    drawPolygonPath3D(ctx, cx, cy, 64, 8, PI / 8);
    ctx.stroke();
    ctx.lineWidth = 1.6;
    drawPolygonPath3D(ctx, cx, cy, 64, 4, 0);
    ctx.stroke();
    drawPolygonPath3D(ctx, cx, cy, 64, 4, PI / 4);
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.globalAlpha = 0.7;
    for (let i = 0; i < 8; i++) {
      const a = PI / 8 + (i * PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + M.cos(a) * 40, cy + M.sin(a) * 40);
      ctx.lineTo(cx + M.cos(a) * 77, cy + M.sin(a) * 77);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([28, 8, 6, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, 77, 0, PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.arc(cx, cy, 83, 0, PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    drawPolygonVertices3D(ctx, cx, cy, 64, 8, PI / 8, 4.2, themeColor);
    ctx.shadowBlur = 0;
  }
  ctx.fillStyle = themeColor;
  ctx.font = '900 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(symbol, cx, cy + 1);
  ctx.restore();
}

export function createCyberCardTexture(card, options = {}) {
  const { useEffectiveCost = true } = options;
  const canvas = document.createElement('canvas');
  const texScale = 2;
  canvas.width = 400 * texScale;
  canvas.height = 600 * texScale;
  const ctx = canvas.getContext('2d');
  ctx.scale(texScale, texScale);
  const rar = card['レアリティ'];
  const isStatus = card['種類'] === '状態異常' || rar === 'status';
  const {
    themeColor,
    rarColor: rarityColor,
    bgTop,
    bgMid,
    bgBot,
    symbol: centerSymbol
  } = getCardThemeStyle(card);
  const isUnplayable = Boolean(card.isUnplayable || card.unplayable) || card['コスト'] === '-';
  const isAllEnergy = Boolean(card.isAllEnergy) || card['コスト'] === '全エナジー';
  const costDisplay = getCardCostDisplayState(card, useEffectiveCost);
  const effCost = costDisplay.effectiveCost;
  const bgGrad = ctx.createLinearGradient(0, 0, 0, 600);
  bgGrad.addColorStop(0, bgTop);
  bgGrad.addColorStop(0.5, bgMid);
  bgGrad.addColorStop(1, bgBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 400, 600);
  ctx.strokeStyle = isStatus ? 'rgba(255, 107, 129, 0.18)' : 'rgba(148, 197, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 400; i += 20) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 600);
  }
  for (let i = 0; i <= 600; i += 20) {
    ctx.moveTo(0, i);
    ctx.lineTo(400, i);
  }
  ctx.stroke();
  drawConfirmedCardFrame3D(ctx, isStatus ? 'status' : rar, themeColor);
  ctx.fillStyle = rarityColor;
  ctx.font = '900 17px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(getRarityLabel(isStatus ? 'status' : rar), 38, 48);
  ctx.fillStyle = themeColor;
  ctx.font = 'bold 17px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`◆ ${card['種類'] || ''} ◆`, 200, 48);
  const costRingColor = costDisplay.ringColor || themeColor;
  ctx.fillStyle = '#091428';
  ctx.strokeStyle = costRingColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(348, 48, 28, 0, PI * 2);
  ctx.fill();
  ctx.shadowColor = costRingColor;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;
  const dispCost = isUnplayable ? '-' : isAllEnergy ? 'X' : String(effCost);
  ctx.fillStyle = costDisplay.fontColor;
  if (costDisplay.state !== 'normal') {
    ctx.shadowColor = costDisplay.fontColor;
    ctx.shadowBlur = 10;
  }
  ctx.font = '900 32px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(dispCost, 348, 50);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(7, 15, 30, 0.92)';
  ctx.beginPath();
  ctx.roundRect(20, 84, 360, 58, 12);
  ctx.fill();
  ctx.strokeStyle = themeColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const cardName = card['カード名'] || 'UNKNOWN';
  let titleFontSize = 34.65;
  ctx.font = `900 ${titleFontSize}px "Noto Sans JP", sans-serif`;
  while (ctx.measureText(cardName).width > 344 && titleFontSize > 18) {
    titleFontSize -= 1;
    ctx.font = `900 ${titleFontSize}px "Noto Sans JP", sans-serif`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 4;
  ctx.fillText(cardName, 200, 113);
  ctx.shadowBlur = 0;
  drawConfirmedCardCenterCircle3D(ctx, isStatus ? 'status' : rar, themeColor, centerSymbol);
  ctx.fillStyle = 'rgba(8, 16, 32, 0.94)';
  ctx.beginPath();
  ctx.roundRect(15, 326, 370, 244, 14);
  ctx.fill();
  ctx.strokeStyle = themeColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = themeColor;
  ctx.beginPath();
  ctx.roundRect(140, 323, 120, 6, 3);
  ctx.fill();
  const effText = card['効果'] || '';
  const maxLineWidth = 352;
  const maxBoxTextHeight = 228;
  let effFontSize = effText.length > 56 ? 24.75 : effText.length > 38 ? 27 : effText.length > 22 ? 29.25 : 31.5;
  const tokens = effText.split(/(【[^】]+】)/g).filter(Boolean).map(text => ({ text, isKw: /^【[^】]+】$/.test(text) }));
  // 末尾に連続するキーワード効果タグ（例: 【破壊】 / 【貫通】【回復】）は本文と同じ行にせず改行する（文中参照は維持）
  let trailingKwStartIdx = tokens.length;
  while (trailingKwStartIdx > 0 && tokens[trailingKwStartIdx - 1].isKw) {
    trailingKwStartIdx -= 1;
  }
  const shouldBreakTrailingKw = trailingKwStartIdx > 0 && trailingKwStartIdx < tokens.length;
  const layoutEffectLines = (fontSize) => {
    const lh = Math.round(fontSize * 1.32);
    ctx.font = `bold ${fontSize}px "Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif`;
    const out = [];
    let curLine = [], curWidth = 0;
    const flushLine = () => {
      if (curLine.length) {
        out.push({ parts: curLine, width: curWidth });
        curLine = [];
        curWidth = 0;
      }
    };
    const pushPart = (text, isKw) => {
      const w = ctx.measureText(text).width;
      if (curWidth > 0 && curWidth + w > maxLineWidth) {
        flushLine();
      }
      if (!isKw && curLine.length && !curLine[curLine.length - 1].isKw) {
        curLine[curLine.length - 1].text += text;
      } else {
        curLine.push({ text, isKw });
      }
      curWidth += w;
    };
    for (let ti = 0; ti < tokens.length; ti++) {
      if (shouldBreakTrailingKw && ti === trailingKwStartIdx) {
        flushLine();
      }
      const tok = tokens[ti];
      if (tok.isKw && ctx.measureText(tok.text).width <= maxLineWidth) {
        pushPart(tok.text, true);
      } else {
        for (const ch of tok.text) pushPart(ch, tok.isKw);
      }
    }
    flushLine();
    return { lines: out, lineHeight: lh, totalHeight: out.length * lh };
  };
  let laidOut = layoutEffectLines(effFontSize);
  while (laidOut.totalHeight > maxBoxTextHeight && effFontSize > 16) {
    effFontSize -= 1;
    laidOut = layoutEffectLines(effFontSize);
  }
  const { lines, lineHeight, totalHeight: totalTextHeight } = laidOut;
  let startY = 326 + (244 - totalTextHeight) / 2 + lineHeight * 0.5;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const keywordRects = [];
  lines.forEach((ln, idx) => {
    const y = startY + idx * lineHeight;
    let drawX = 200 - ln.width / 2;
    ln.parts.forEach(part => {
      const w = ctx.measureText(part.text).width;
      if (part.isKw && KEYWORD_DEFS[part.text]) {
        keywordRects.push({
          kw: part.text,
          x: drawX - 6,
          y: y - lineHeight * 0.5,
          w: w + 12,
          h: lineHeight
        });
      }
      ctx.fillStyle = part.isKw ? (KEYWORD_META_MAP[part.text]?.['配色'] || '#00ffff') : '#ffffff';
      ctx.fillText(part.text, drawX, y);
      drawX += w;
    });
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return { tex, themeColor, keywordRects };
}

export function refreshCardVisual(cardMesh) {
  const prevEffCost = cardMesh.userData._lastRenderedEffCost;
  const nextEffCost = getEffectiveCost(cardMesh.userData);
  const { tex, themeColor, keywordRects } = createCyberCardTexture(cardMesh.userData);
  cardMesh.userData.themeColor = themeColor;
  cardMesh.userData.themeColorObj = themeColor ? new THREE.Color(themeColor) : null;
  cardMesh.userData.keywordRects = keywordRects;
  cardMesh.userData._lastRenderedEffCost = nextEffCost;
  cardMesh.userData._cachedPlayable = undefined;
  if (cardMesh.userData.cardMat?.map) cardMesh.userData.cardMat.map.dispose();
  cardMesh.userData.cardMat.map = tex;
  cardMesh.userData.cardMat.needsUpdate = true;
  if (
    !cardMesh.userData.isAllEnergy &&
    cardMesh.userData['コスト'] !== '全エナジー' &&
    typeof prevEffCost === 'number' &&
    Number.isFinite(prevEffCost) &&
    typeof nextEffCost === 'number' &&
    Number.isFinite(nextEffCost) &&
    nextEffCost < prevEffCost
  ) {
    triggerCardInnerGlowFade(cardMesh, 0x00ff88, CARD_COST_GLOW_FADE_MS, 0.85);
  }
}

// --- パネル強調・UIリセット ---
export function highlightTargetPanel(mesh) {
  gameState.panelMeshes.forEach(p => {
    if (p.visible) {
      p.material.emissiveIntensity = 0.2;
      p.userData.edgeLines.material.opacity = 0;
      if (p.userData.rimRibbon) p.userData.rimRibbon.material.opacity = 0;
    }
  });
  if (mesh?.visible) {
    mesh.material.emissiveIntensity = 0.8;
    mesh.userData.edgeLines.material.opacity = 1.0;
    if (mesh.userData.rimRibbon) mesh.userData.rimRibbon.material.opacity = 0.15;
  }
}

export function highlightSelectablePanels(panels) {
  panels.forEach(p => {
    if (p.visible) {
      p.material.emissiveIntensity = 0.35;
      p.userData.edgeLines.material.opacity = 0.35;
    }
  });
}

export function syncActionUiPosition() {
  const actUi = $('action-ui');
  if (!actUi) return;
  const baseBottom = 240;
  actUi.style.top = 'auto';
  actUi.style.bottom = `${baseBottom}px`;
  const hud = $('translate-dist-hud');
  if (hud && hud.style.display !== 'none') {
    const actVisible = actUi.style.display !== 'none';
    const actHeight = actVisible ? (actUi.offsetHeight || Math.round(actUi.getBoundingClientRect().height) || 96) : 0;
    hud.style.top = 'auto';
    hud.style.bottom = `${actVisible ? baseBottom + actHeight + 10 : baseBottom}px`;
  }
}

export function updateTranslateDistanceHUD(cardData, vec) {
  const hud = $('translate-dist-hud');
  if (!hud) return;
  if (!cardData || cardData.type !== 'translate') {
    hud.style.display = 'none';
    return;
  }
  const limit = getEffectiveTranslateLimit(cardData);
  const dx = vec ? round(vec.x) : 0;
  const dz = vec ? round(vec.z) : 0;
  const dist = abs(dx) + abs(dz);
  const modeLabel = cardData.dirMode === 'horizontal'
    ? '移動距離（横）'
    : cardData.dirMode === 'vertical'
      ? '移動距離（縦）'
      : '移動距離（縦＋横）';
  const unitText = (cardData.distMode === 'lte' || cardData.distMode === 'x_max') ? 'マス以下' : 'マス';
  const valid = Boolean(vec && isValidTranslateVector(cardData, vec));
  const okBadge = (gameState.isTutorialMode && valid) ? '<span class="tdist-ok-badge">OK!</span>' : '';
  hud.innerHTML = `<span class="tdist-label" id="tdist-mode-label">${modeLabel}</span><div class="tdist-numbers"><span id="tdist-current">${dist}</span><span class="tdist-sep">/</span><span id="tdist-max">${limit}</span><span class="tdist-unit">${unitText}</span>${okBadge}</div>`;
  hud.classList.toggle('valid', valid);
  hud.classList.toggle('invalid', !valid && dist > 0);
  hud.style.display = 'flex';
  syncActionUiPosition();
}

export function showCancelOnlyActionUI() {
  setDisp('action-ui', 'flex');
  setDisp('rotate-buttons', 'none');
  setDisp('confirm-btn', 'none');
  syncActionUiPosition();
}

export function showConfirmCardActionUI(label = 'このカードを使用する') {
  setDisp('action-ui', 'flex');
  setDisp('rotate-buttons', 'none');
  $('confirm-btn').innerText = label;
  setDisp('confirm-btn', 'inline-block');
  syncActionUiPosition();
}

export function resetTargetingUI() {
  clearPredictionGhost();
  arrowHelper.visible =
  markerMesh.visible =
  centerMarkerMesh.visible =
  axisHighlight.visible =
  axisPerpHighlight.visible =
  axisPerpTicks.visible =
  rotAxesGroup.visible =
  rotConcentricGroup.visible =
  vertexMarkersGroup.visible = false;
  setDisp('action-ui', 'none');
  setDisp('rotate-buttons', 'none');
  setDisp('translate-dist-hud', 'none');
  setDisp('confirm-btn', 'inline-block');
  $('confirm-btn').innerText = 'この移動で確定する';
  $('cw-btn').classList.remove('selected');
  $('ccw-btn').classList.remove('selected');
  $('cw-btn').querySelector('span').innerText = '-90°';
  $('ccw-btn').querySelector('span').innerText = '90°';
  gameState.selectedCard =
  gameState.selectedPanel =
  gameState.rotCenter =
  gameState.selectedRotDir =
  gameState.pendingVec =
  gameState.selectedHandAction =
  gameState.pendingSpecialExec =
  gameState.pendingGridSelect = null;
  gameState.isDraggingPanel = false;
  gameState.activeDragPointerId = null;
  gameState.dragStartGrid = null;
  controls.enabled = true;
  highlightTargetPanel(null);
  gameState.handCards.forEach(c => {
    c.userData.highlight.material.opacity = 0;
    c.userData.innerGlow.material.opacity = 0;
  });
}

// --- Raycaster & ポインター入力制御 ---
const raycaster = new THREE.Raycaster();
const mouse = V2(0, 0);
const groundPlane = new THREE.Plane(V3(0, 1, 0), 0);

export function getMouseGrid(e, snap = true) {
  mouse.set((e.clientX / window.innerWidth) * 2 - 1, - (e.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(mouse, camera);
  const pt = V3(0, 0, 0);
  return raycaster.ray.intersectPlane(groundPlane, pt) ? (snap ? V3(round(pt.x), 0, round(pt.z)) : pt) : null;
}

export function findPanelAtPointer(e) {
  const visiblePanels = gameState.panelMeshes.filter(p => p.visible);
  if (!visiblePanels.length) return null;
  mouse.set((e.clientX / window.innerWidth) * 2 - 1, - (e.clientY / window.innerHeight) * 2 + 1);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(mouse, camera);
  const hits = raycaster.intersectObjects(visiblePanels, true);
  if (hits.length > 0) {
    let obj = hits[0].object;
    while (obj) {
      if (visiblePanels.includes(obj)) return obj;
      obj = obj.parent;
    }
  }
  const rawPt = getMouseGrid(e, false);
  if (rawPt) {
    const nearHit = visiblePanels.find(p => isNearPanel(rawPt, p, 0.65));
    if (nearHit) return nearHit;
  }
  const px = e.clientX, py = e.clientY;
  for (const p of visiblePanels) {
    const screenVerts = getPanelVertices(p).map(v => {
      const proj = v.clone().project(camera);
      return V2((proj.x + 1) * 0.5 * window.innerWidth, (1 - proj.y) * 0.5 * window.innerHeight);
    });
    if (isPointStrictlyInsidePolygon(V2(px, py), screenVerts)) return p;
    const hitEdge = screenVerts.some((sv, i) => {
      const nv = screenVerts[(i + 1) % screenVerts.length];
      return distToSegment2D({ x: px, z: py }, { x: sv.x, z: sv.y }, { x: nv.x, z: nv.y }) <= 26;
    });
    if (hitEdge) return p;
  }
  return null;
}

function getHoveredCardKeyword(cardMesh, uv) {
  if (!uv || !cardMesh?.userData?.keywordRects?.length) return null;
  const cx = uv.x * 400;
  const cy = (1 - uv.y) * 600;
  return cardMesh.userData.keywordRects.find(r => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) || null;
}

export function initBattlePointerListeners() {
  window.addEventListener('contextmenu', e => {
    if (gameState.currentPhase !== PHASE.TITLE) e.preventDefault();
  });

  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' && gameState.pendingTouchCard && e.pointerId === gameState.pendingTouchCard.pointerId && Math.hypot(e.clientX - gameState.pendingTouchCard.startX, e.clientY - gameState.pendingTouchCard.startY) > 10) {
      clearTimeout(gameState.pendingTouchCard.timer);
      gameState.pendingTouchCard = null;
    }
    if (gameState.isTutorialMode && gameState.tutorialInputLocked) {
      if (gameState.hoveredCard?.userData?.innerGlow) gameState.hoveredCard.userData.innerGlow.material.opacity = 0;
      gameState.hoveredCard = null;
      gameState.hoveredPanel = null;
      return;
    }
    if (gameState.currentPhase === PHASE.TITLE || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
    if ($('pile-modal')?.style.display === 'flex' || $('card-select-modal')?.style.display === 'flex' || $('skill-select-modal')?.style.display === 'flex') return;
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, - (e.clientY / window.innerHeight) * 2 + 1);
    uiCamera.updateMatrixWorld();
    raycaster.setFromCamera(mouse, uiCamera);
    const cardHits = raycaster.intersectObjects(gameState.handCards, false);
    if (cardHits.length > 0) {
      const hit = cardHits[0];
      const topCard = hit.object;
      if (gameState.hoveredCard !== topCard) {
        if (gameState.hoveredCard?.userData?.innerGlow) gameState.hoveredCard.userData.innerGlow.material.opacity = 0;
        gameState.hoveredCard = topCard;
        if (gameState.hoveredCard?.userData?.innerGlow) gameState.hoveredCard.userData.innerGlow.material.opacity = 0.25;
      }
      if (e.pointerType === 'mouse') {
        const kwRect = getHoveredCardKeyword(topCard, hit.uv);
        if (kwRect) {
          if (!gameState.active3dKw || gameState.active3dKw.mesh !== topCard || gameState.active3dKw.rect !== kwRect) {
            show3dKwTooltip(topCard, kwRect, false);
          }
        } else if (gameState.active3dKw && !gameState.active3dKw.isTouchPinned) {
          hideKwTooltip();
        }
      }
    } else {
      if (gameState.hoveredCard?.userData?.innerGlow) {
        gameState.hoveredCard.userData.innerGlow.material.opacity = 0;
      }
      gameState.hoveredCard = null;
      if (e.pointerType === 'mouse' && gameState.active3dKw && !gameState.active3dKw.isTouchPinned) {
        hideKwTooltip();
      }
    }
    if (gameState.currentPhase === PHASE.SELECT_PANEL) {
      const newHover = findPanelAtPointer(e);
      if (gameState.hoveredPanel !== newHover) {
        if (gameState.hoveredPanel) {
          gameState.hoveredPanel.material.emissiveIntensity = 0.35;
          gameState.hoveredPanel.userData.edgeLines.material.opacity = 0.35;
        }
        gameState.hoveredPanel = newHover;
        if (gameState.hoveredPanel) {
          gameState.hoveredPanel.material.emissiveIntensity = 1.1;
          gameState.hoveredPanel.userData.edgeLines.material.opacity = 1.0;
        }
      }
    } else if (gameState.hoveredPanel) {
      gameState.hoveredPanel = null;
    }
    if (gameState.pendingGridSelect && e.pointerId === gameState.pendingGridSelect.pointerId && Math.hypot(e.clientX - gameState.pendingGridSelect.startX, e.clientY - gameState.pendingGridSelect.startY) > 8) {
      gameState.pendingGridSelect = null;
    }
    if (gameState.currentPhase !== PHASE.TARGETING || !gameState.selectedCard || !gameState.selectedPanel) return;
    const u = gameState.selectedCard.userData;
    if (u.type === 'translate' && gameState.isDraggingPanel && gameState.dragStartGrid && e.pointerId === gameState.activeDragPointerId) {
      const cur = getMouseGrid(e, true);
      if (cur) {
        let dx = cur.x - gameState.dragStartGrid.x;
        let dz = cur.z - gameState.dragStartGrid.z;
        if (u.dirMode === 'horizontal') dz = 0;
        else if (u.dirMode === 'vertical') dx = 0;
        const vec = V3(dx, 0, dz);
        const len = hypot2D(vec.x, vec.z);
        if (len > 0) {
          arrowHelper.position.copy(gameState.dragStartGrid);
          arrowHelper.setDirection(vec.clone().normalize());
          arrowHelper.setLength(len, min(0.5, len * 0.3), min(0.35, len * 0.2));
          arrowHelper.visible = true;
          arrowHelper.setColor(new THREE.Color(isValidTranslateVector(u, vec) ? 0x00ffff : 0xff4757));
        } else arrowHelper.visible = false;
        gameState.pendingVec = vec;
        updateTranslateDistanceHUD(u, vec);
        if (gameState.isTutorialMode) {
          updatePredictionGhost();
        }
      }
    } else if (u.type === 'rotate' && !gameState.rotCenter) {
      const cur = getMouseGrid(e, true);
      if (cur && abs(cur.x) <= 10 && abs(cur.z) <= 10) {
        markerMesh.position.set(cur.x, 0.45, cur.z);
        markerMesh.visible = true;
        updateRotAxes(cur.x, cur.z, false);
        if (gameState.isTutorialMode) {
          updatePredictionGhost(cur);
        }
      }
    } else if (u.type === 'reflect' && !gameState.rotCenter) {
      const cur = getMouseGrid(e, true);
      if (cur && abs(cur.x) <= 10 && abs(cur.z) <= 10) {
        markerMesh.position.set(cur.x, 0.45, cur.z);
        markerMesh.visible = true;
        updateReflectAxes(cur.x, cur.z, u.axisType);
        if (gameState.isTutorialMode) {
          updatePredictionGhost(cur);
        }
      }
    }
  });

  window.addEventListener('pointerdown', e => {
    if (gameState.isTutorialMode && gameState.tutorialInputLocked) {
      if (!e.target.closest('#tut-retry-btn') && !e.target.closest('#tut-quit-btn') && !e.target.closest('#system-menu-wrapper')) {
        viewHooks.onTutorialWaitSkip?.();
      }
      return;
    }
    if (e.target.closest('button') || e.target.closest('#action-ui') || e.target.closest('#tutorial-dialog') || e.target.closest('#debug-container') || e.target.closest('#pile-modal') || e.target.closest('#card-select-modal') || e.target.closest('#skill-select-modal') || e.target.closest('#system-menu-wrapper') || e.target.closest('#skill-hud') || gameState.currentPhase === PHASE.TITLE || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
    if (e.isPrimary) {
      gameState.pointerDownInfo = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        button: e.button,
        pointerType: e.pointerType,
        handledAction: false
      };
    }
    if (gameState.active3dKw?.isTouchPinned || gameState.htmlKwPinned) {
      hideKwTooltip();
    }
    if (e.pointerType === 'mouse' && e.button === 2) return;
    mouse.set((e.clientX / window.innerWidth) * 2 - 1, - (e.clientY / window.innerHeight) * 2 + 1);
    uiCamera.updateMatrixWorld();
    raycaster.setFromCamera(mouse, uiCamera);
    const cardHits = raycaster.intersectObjects(gameState.handCards, false);
    if (cardHits.length > 0) {
      e.stopPropagation();
      e.preventDefault();
      const hit = cardHits[0];
      const clicked = hit.object;
      if (e.pointerType === 'touch') {
        const kwRect = getHoveredCardKeyword(clicked, hit.uv);
        if (kwRect) {
          clearTimeout(gameState.kwLongPressTimer);
          gameState.pendingTouchCard = {
            pointerId: e.pointerId,
            card: clicked,
            startX: e.clientX,
            startY: e.clientY,
            triggeredLongPress: false,
            timer: setTimeout(() => {
              if (gameState.pendingTouchCard) gameState.pendingTouchCard.triggeredLongPress = true;
              playSelectSound();
              show3dKwTooltip(clicked, kwRect, true);
            }, 400)
          };
          return;
        }
      }
      if (gameState.pointerDownInfo) gameState.pointerDownInfo.handledAction = true;
      viewHooks.handleCardClick(clicked);
      return;
    }
    if (gameState.currentPhase === PHASE.SELECT_PANEL) {
      const targetPanel = findPanelAtPointer(e);
      if (targetPanel) {
        e.stopPropagation();
        e.preventDefault();
        if (gameState.pointerDownInfo) gameState.pointerDownInfo.handledAction = true;
        playSelectSound();
        gameState.selectedPanel = targetPanel;
        gameState.panelMeshes.forEach(p => {
          if (p !== gameState.selectedPanel) {
            p.material.emissiveIntensity = 0.2;
            p.userData.edgeLines.material.opacity = 0;
          }
        });
        gameState.hoveredPanel = null;
        highlightTargetPanel(gameState.selectedPanel);
        if (gameState.selectedCard?.userData?.id === 60) {
          const dest = viewHooks.findValidRandomTeleportTransform?.(gameState.selectedPanel);
          if (!dest) {
            playErrorSound();
            resetTargetingUI();
            gameState.currentPhase = PHASE.MAIN;
            viewHooks.showMessage('有効な転送先が見つからないため使用できません', true);
            return;
          }
          // [P1-25] プレビュー時に算出した転送先をキャッシュし、確定時はそれを使い回す（乱数の二重消費を防ぐ）
          gameState.pendingSpecialExec = { card: gameState.selectedCard, targetPanel: gameState.selectedPanel, teleportDest: dest };
          gameState.currentPhase = PHASE.CONFIRM_CARD;
          showConfirmCardActionUI('この図形を転送する（確定）');
          viewHooks.showMessage('転送対象の図形を選択しました。確定ボタンを押してください');
          return;
        }
        gameState.currentPhase = PHASE.TARGETING;
        showCancelOnlyActionUI();
        if (gameState.selectedCard.userData.type === 'translate') {
          updateVertexMarkers(gameState.selectedPanel);
          updateTranslateDistanceHUD(gameState.selectedCard.userData, null);
          viewHooks.showMessage('図形の頂点（光る点）をドラッグして移動距離と方向を決めてください');
        } else {
          const u = gameState.selectedCard.userData;
          const px = round(gameState.selectedPanel.position.x);
          const pz = round(gameState.selectedPanel.position.z);
          if (u.type === 'rotate') {
            markerMesh.position.set(px, 0.45, pz);
            markerMesh.visible = true;
            updateRotAxes(px, pz, false);
          } else if (u.type === 'reflect') {
            markerMesh.position.set(px, 0.45, pz);
            markerMesh.visible = true;
            updateReflectAxes(px, pz, u.axisType);
          }
          viewHooks.showMessage('盤面の格子点（線の交点）をクリックして基準点を決めてください');
        }
      }
      return;
    }
    if (gameState.currentPhase === PHASE.TARGETING && gameState.selectedCard && gameState.selectedPanel) {
      if ((e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary) return;
      const u = gameState.selectedCard.userData;
      if (u.type === 'translate') {
        const rawPt = getMouseGrid(e, false);
        if (rawPt) {
          const closestV = getPanelVertices(gameState.selectedPanel).reduce((best, v) => {
            const d = hypot2D(rawPt.x - v.x, rawPt.z - v.z);
            return d < best.d ? { v, d } : best;
          }, { v: null, d: Infinity });
          if (closestV.v && closestV.d <= 0.6) {
            playClickSound();
            clearPredictionGhost();
            gameState.isDraggingPanel = true;
            gameState.activeDragPointerId = e.pointerId;
            gameState.dragStartGrid = V3(round(closestV.v.x), 0, round(closestV.v.z));
            controls.enabled = false;
            showCancelOnlyActionUI();
            gameState.pendingVec = null;
            updateTranslateDistanceHUD(u, null);
            markerMesh.position.copy(gameState.dragStartGrid);
            markerMesh.position.y = 0.45;
            markerMesh.visible = true;
            if (gameState.isTutorialMode && gameState.tutorialStep === 1) {
              viewHooks.onTutorialDragStateChange?.('start');
            }
          }
        }
      } else if (u.type === 'rotate' || u.type === 'reflect') {
        const cur = getMouseGrid(e, true);
        if (cur && abs(cur.x) <= 10 && abs(cur.z) <= 10) {
          gameState.pendingGridSelect = { pointerId: e.pointerId, x: cur.x, z: cur.z, startX: e.clientX, startY: e.clientY };
        }
      }
    }
  }, true);

  window.addEventListener('pointerup', e => {
    if (gameState.isTutorialMode && gameState.tutorialInputLocked) {
      if (gameState.pendingTouchCard) {
        clearTimeout(gameState.pendingTouchCard.timer);
        gameState.pendingTouchCard = null;
      }
      gameState.pendingGridSelect = null;
      gameState.pointerDownInfo = null;
      return;
    }
    if (e.pointerType === 'touch' && gameState.pendingTouchCard && e.pointerId === gameState.pendingTouchCard.pointerId) {
      clearTimeout(gameState.pendingTouchCard.timer);
      const { card, triggeredLongPress } = gameState.pendingTouchCard;
      gameState.pendingTouchCard = null;
      if (!triggeredLongPress) {
        viewHooks.handleCardClick(card);
      }
      gameState.pointerDownInfo = null;
      return;
    }
    if (gameState.isDraggingPanel && e.pointerId === gameState.activeDragPointerId) {
      gameState.isDraggingPanel = false;
      gameState.activeDragPointerId = null;
      controls.enabled = true;
      gameState.pointerDownInfo = null;
      const u = gameState.selectedCard?.userData;
      if (u && gameState.pendingVec && isValidTranslateVector(u, gameState.pendingVec)) {
        playSelectSound();
        setDisp('action-ui', 'flex');
        $('confirm-btn').innerText = 'この移動で確定する';
        setDisp('confirm-btn', 'inline-block');
        setDisp('rotate-buttons', 'none');
        syncActionUiPosition();
        updatePredictionGhost();
        viewHooks.showMessage('移動先を確定してください');
        if (gameState.isTutorialMode && gameState.tutorialStep === 1) {
          viewHooks.onTutorialDragStateChange?.('valid');
        }
      } else {
        const attemptedDist = gameState.pendingVec ? (abs(round(gameState.pendingVec.x)) + abs(round(gameState.pendingVec.z))) : 0;
        playErrorSound();
        clearPredictionGhost();
        arrowHelper.visible = markerMesh.visible = false;
        gameState.pendingVec = null;
        showCancelOnlyActionUI();
        updateTranslateDistanceHUD(u, null);
        if (gameState.isTutorialMode && gameState.tutorialStep === 1) {
          if (attemptedDist === 0) {
            viewHooks.showMessage('頂点を押したまま、ワクに向かってドラッグしてください', true);
          } else {
            viewHooks.onTutorialDragFailed?.(u, attemptedDist);
          }
          return;
        }
        if (u?.isAllEnergy) viewHooks.showMessage(`条件不一致：縦横合計${getEffectiveTranslateLimit(u)}マス以下になるようにドラッグしてください`, true);
        else if (u?.dirMode === 'horizontal') viewHooks.showMessage(`条件不一致：横${u.limit}マスちょうどドラッグしてください`, true);
        else if (u?.dirMode === 'vertical') viewHooks.showMessage(`条件不一致：縦${u.limit}マスちょうどドラッグしてください`, true);
        else if (u?.distMode === 'lte') viewHooks.showMessage(`条件不一致：縦横合計${u.limit}マス以下になるようにドラッグしてください`, true);
        else viewHooks.showMessage(`条件不一致：縦横合計${u?.limit || 3}マスちょうどドラッグしてください`, true);
      }
      return;
    }
    if (gameState.pendingGridSelect && e.pointerId === gameState.pendingGridSelect.pointerId) {
      const gridSel = gameState.pendingGridSelect;
      gameState.pendingGridSelect = null;
      const movedDist = Math.hypot(e.clientX - gridSel.startX, e.clientY - gridSel.startY);
      if (movedDist <= 8 && (e.pointerType === 'touch' || e.button === 0)) {
        viewHooks.confirmGridCenterSelection(gridSel.x, gridSel.z);
        gameState.pointerDownInfo = null;
        return;
      }
    }
    if (gameState.pointerDownInfo && !gameState.pointerDownInfo.handledAction && e.pointerId === gameState.pointerDownInfo.pointerId) {
      const movedDist = Math.hypot(e.clientX - gameState.pointerDownInfo.x, e.clientY - gameState.pointerDownInfo.y);
      const isRightClick = gameState.pointerDownInfo.pointerType === 'mouse' && gameState.pointerDownInfo.button === 2;
      const isTapOrClick = movedDist <= 8;
      const canCancelState = [PHASE.SELECT_PANEL, PHASE.TARGETING, PHASE.SELECT_HAND_CARD, PHASE.CONFIRM_CARD].includes(gameState.currentPhase) || gameState.selectedCard !== null;
      if (canCancelState && isTapOrClick) {
        if (isRightClick) {
          viewHooks.cancelCardSelection();
        } else if (gameState.pointerDownInfo.button === 0 || gameState.pointerDownInfo.pointerType === 'touch') {
          mouse.set((e.clientX / window.innerWidth) * 2 - 1, - (e.clientY / window.innerHeight) * 2 + 1);
          uiCamera.updateMatrixWorld();
          raycaster.setFromCamera(mouse, uiCamera);
          const onCard = raycaster.intersectObjects(gameState.handCards, false).length > 0;
          const rawPt = getMouseGrid(e, false);
          const isOutsideBoard = !rawPt || abs(rawPt.x) > 10.5 || abs(rawPt.z) > 10.5;
          const onPanel = !!findPanelAtPointer(e);
          if (!onCard && !onPanel && (isOutsideBoard || ![PHASE.SELECT_PANEL, PHASE.TARGETING].includes(gameState.currentPhase))) {
            viewHooks.cancelCardSelection();
          }
        }
      }
      gameState.pointerDownInfo = null;
    }
  });

  window.addEventListener('pointercancel', e => {
    if (gameState.pendingGridSelect && e.pointerId === gameState.pendingGridSelect.pointerId) {
      gameState.pendingGridSelect = null;
    }
    if (gameState.pendingTouchCard && e.pointerId === gameState.pendingTouchCard.pointerId) {
      clearTimeout(gameState.pendingTouchCard.timer);
      gameState.pendingTouchCard = null;
    }
    if (gameState.isDraggingPanel && e.pointerId === gameState.activeDragPointerId) {
      gameState.isDraggingPanel = false;
      gameState.activeDragPointerId = null;
      controls.enabled = true;
      clearPredictionGhost();
      arrowHelper.visible = markerMesh.visible = false;
      gameState.pendingVec = null;
      if (gameState.currentPhase === PHASE.TARGETING && gameState.selectedCard?.userData?.type === 'translate') {
        showCancelOnlyActionUI();
        updateTranslateDistanceHUD(gameState.selectedCard.userData, null);
        if (gameState.isTutorialMode && gameState.tutorialStep === 1) {
          viewHooks.onTutorialDragStateChange?.('cancel');
        }
      }
    }
    if (gameState.pointerDownInfo && e.pointerId === gameState.pointerDownInfo.pointerId) {
      gameState.pointerDownInfo = null;
    }
  });

  window.addEventListener('resize', () => {
  // 画面破棄時・非表示時などのエラー・零除算防止ガード
  if (!camera || !renderer) return;

  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
  const a = w / h;
  
  camera.aspect = a;
  camera.updateProjectionMatrix();
  uiCamera.left = frustumSize * a / -2;
  uiCamera.right = frustumSize * a / 2;
  uiCamera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  
  viewHooks.updateCardPositions();
  syncActionUiPosition();
  if (gameState.active3dKw) update3dKwTooltipPosition();
  updateTutorialBubblePosition();
});
}

export function applyRotateCenterSelectionUI(cur, u) {
  playSelectSound();
  gameState.rotCenter = cur;
  gameState.selectedRotDir = 'cw';
  centerMarkerMesh.position.set(cur.x, 0.45, cur.z);
  centerMarkerMesh.visible = true;
  markerMesh.visible = false;
  updateRotAxes(cur.x, cur.z, true);
  triggerRotConcentricCircles(cur.x, cur.z);
  setDisp('action-ui', 'flex');
  syncActionUiPosition();
  $('confirm-btn').innerText = 'この移動で確定する';
  const is180 = u.angle === 180;
  const deg = is180 ? 180 : 90;
  const rad = is180 ? PI : PI / 2;
  $('cw-btn').querySelector('span').innerText = `-${deg}°`;
  $('ccw-btn').querySelector('span').innerText = `${deg}°`;
  const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
  const cwValid = checkRotateDirectionValid(gameState.selectedPanel, cur, -rad, u.hasPierce, blockers);
  const ccwValid = checkRotateDirectionValid(gameState.selectedPanel, cur, rad, u.hasPierce, blockers);
  if (cwValid && !ccwValid) {
    gameState.selectedRotDir = 'cw';
    $('cw-btn').classList.add('selected');
    $('ccw-btn').classList.remove('selected');
    setDisp('rotate-buttons', 'none');
    setDisp('confirm-btn', 'inline-block');
    updatePredictionGhost();
    viewHooks.showMessage(`時計回り(-${deg}°)のみ経路が有効です。確定してください`);
  } else if (!cwValid && ccwValid) {
    gameState.selectedRotDir = 'ccw';
    $('ccw-btn').classList.add('selected');
    $('cw-btn').classList.remove('selected');
    setDisp('rotate-buttons', 'none');
    setDisp('confirm-btn', 'inline-block');
    updatePredictionGhost();
    viewHooks.showMessage(`反時計回り(${deg}°)のみ経路が有効です。確定してください`);
  } else if (!cwValid && !ccwValid) {
    gameState.selectedRotDir = 'cw';
    $('cw-btn').classList.add('selected');
    $('ccw-btn').classList.remove('selected');
    setDisp('rotate-buttons', 'none');
    setDisp('confirm-btn', 'none');
    clearPredictionGhost();
    viewHooks.showMessage('両方向とも盤面外または他の図形とぶつかるため移動できません（別の基準点を選んでください）', true);
  } else {
    gameState.selectedRotDir = 'cw';
    $('cw-btn').classList.add('selected');
    $('ccw-btn').classList.remove('selected');
    setDisp('rotate-buttons', 'flex');
    setDisp('confirm-btn', 'inline-block');
    if (gameState.isTutorialMode) {
      updatePredictionGhost();
    } else {
      clearPredictionGhost();
    }
    viewHooks.showMessage('回転方向（初期値：時計回り）を選択し、確定してください');
  }
}

export function applyReflectCenterSelectionUI(cur, u) {
  playSelectSound();
  gameState.rotCenter = cur;
  markerMesh.position.set(cur.x, 0.45, cur.z);
  markerMesh.visible = true;
  updateReflectAxes(cur.x, cur.z, u.axisType, true);
  setDisp('action-ui', 'flex');
  $('confirm-btn').innerText = 'この移動で確定する';
  setDisp('confirm-btn', 'inline-block');
  setDisp('rotate-buttons', 'none');
  syncActionUiPosition();
  updatePredictionGhost();
  viewHooks.showMessage('対称軸の基準点を確定してください');
}

// --- チュートリアル専用：赤いネオン枠エフェクト＆吹き出しガイド制御 ---
const tutorialCardNeonGroup = new THREE.Group();
tutorialCardNeonGroup.visible = false;
tutorialCardNeonGroup.renderOrder = 1005;
uiScene.add(tutorialCardNeonGroup);

const tutorialBoardNeonGroup = new THREE.Group();
tutorialBoardNeonGroup.visible = false;
tutorialBoardNeonGroup.renderOrder = 30;
scene.add(tutorialBoardNeonGroup);

const tutorialHintRingGroup = new THREE.Group();
tutorialHintRingGroup.visible = false;
tutorialHintRingGroup.renderOrder = 36;
scene.add(tutorialHintRingGroup);
(() => {
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.44, 32), ringMat);
  innerRing.rotation.x = -PI / 2;
  const outerRingMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.70, 32), outerRingMat);
  outerRing.rotation.x = -PI / 2;
  tutorialHintRingGroup.add(innerRing, outerRing);
  tutorialHintRingGroup.userData = { innerRing, outerRing, ringMat, outerRingMat };
})();

export function showTutorialHintRing(x, z) {
  tutorialHintRingGroup.position.set(x, 0.12, z);
  tutorialHintRingGroup.visible = true;
}

export function hideTutorialHintRing() {
  tutorialHintRingGroup.visible = false;
}

let tutorialCardNeonRefs = null;
let tutorialBoardNeonDisposables = [];
let tutorialBoardNeonRefs = null;
let tutorialHandNeonBounds = null;

const tutorialGuideState = {
  type: null, // 'card' | 'panel' | 'hole' | 'dom' | 'hand' | null
  mesh: null,
  domElements: [],
  preferBelow: false,
  bubbleVisible: false,
  activatedAtMs: 0,
};

function ensureTutorialCardNeonRefs() {
  if (tutorialCardNeonRefs) return tutorialCardNeonRefs;
  const hw = CARD_WIDTH * 0.5 + 0.08;
  const hh = CARD_HEIGHT * 0.5 + 0.08;
  const rectPts = [V2(-hw, -hh), V2(hw, -hh), V2(hw, hh), V2(-hw, hh)];
  const outerRibbon = createNeonFrameRibbon(rectPts, 0.28, 0, 0xff1744, 0.62);
  const innerRibbon = createNeonFrameRibbon(rectPts, 0.085, 0, 0xff2e55, 0.98);
  const echoRibbon = createNeonFrameRibbon(rectPts, 0.095, 0, 0xff5c7c, 0.0);
  const loopPts = [V3(-hw, -hh, 0.02), V3(hw, -hh, 0.02), V3(hw, hh, 0.02), V3(-hw, hh, 0.02)];
  const coreGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
  const coreMat = new THREE.LineBasicMaterial({
    color: 0xffe0e6,
    transparent: true,
    opacity: 0.96,
    depthTest: false,
    depthWrite: false,
  });
  const coreLoop = new THREE.LineLoop(coreGeo, coreMat);
  outerRibbon.renderOrder = 1005;
  innerRibbon.renderOrder = 1006;
  echoRibbon.renderOrder = 1004;
  coreLoop.renderOrder = 1007;
  outerRibbon.material.depthTest = false;
  innerRibbon.material.depthTest = false;
  echoRibbon.material.depthTest = false;
  tutorialCardNeonGroup.add(echoRibbon, outerRibbon, innerRibbon, coreLoop);
  tutorialCardNeonRefs = { outerRibbon, innerRibbon, echoRibbon, coreLoop };
  return tutorialCardNeonRefs;
}

function disposeTutorialBoardNeon() {
  while (tutorialBoardNeonGroup.children.length > 0) {
    tutorialBoardNeonGroup.remove(tutorialBoardNeonGroup.children[0]);
  }
  while (tutorialBoardNeonDisposables.length > 0) {
    tutorialBoardNeonDisposables.pop().dispose();
  }
  tutorialBoardNeonRefs = null;
  tutorialBoardNeonGroup.visible = false;
  tutorialBoardNeonGroup.scale.set(1, 1, 1);
}

function buildTutorialBoardNeonForMesh(mesh, targetType) {
  disposeTutorialBoardNeon();
  if (!mesh || !mesh.visible) return false;
  const worldVerts = getPanelVertices(mesh);
  if (!worldVerts || worldVerts.length < 3) return false;

  const cx = worldVerts.reduce((s, v) => s + v.x, 0) / worldVerts.length;
  const cz = worldVerts.reduce((s, v) => s + v.z, 0) / worldVerts.length;
  const pts2D = worldVerts.map(v => V2(v.x - cx, v.z - cz));
  const yElev = targetType === 'panel' ? 0.41 : 0.075;

  tutorialBoardNeonGroup.position.set(cx, 0, cz);
  const ribbonHolder = new THREE.Group();
  ribbonHolder.rotation.x = PI / 2;

  const outerRibbon = createNeonFrameRibbon(pts2D, 0.26, yElev - 0.01, 0xff1744, 0.60);
  const innerRibbon = createNeonFrameRibbon(pts2D, 0.095, yElev, 0xff2e55, 0.98);
  const echoRibbon = createNeonFrameRibbon(pts2D, 0.085, yElev + 0.005, 0xff6b81, 0.0);
  [outerRibbon, innerRibbon, echoRibbon].forEach((r, idx) => {
    r.material.depthTest = false;
    r.renderOrder = 30 + idx;
    tutorialBoardNeonDisposables.push(r.geometry, r.material);
  });
  ribbonHolder.add(echoRibbon, outerRibbon, innerRibbon);

  const loopPts = worldVerts.map(v => V3(v.x - cx, yElev + 0.015, v.z - cz));
  const coreGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
  const coreMat = new THREE.LineBasicMaterial({
    color: 0xffe4e9,
    transparent: true,
    opacity: 0.96,
    depthTest: false,
    depthWrite: false,
  });
  const coreLoop = new THREE.LineLoop(coreGeo, coreMat);
  coreLoop.renderOrder = 34;
  tutorialBoardNeonDisposables.push(coreGeo, coreMat);

  const cornerMat = new THREE.MeshBasicMaterial({
    color: 0xff4d6d,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  tutorialBoardNeonDisposables.push(cornerMat);

  const cornerDots = worldVerts.map(v => {
    const dot = new THREE.Mesh(sharedDotGeo, cornerMat);
    dot.rotation.x = -PI / 2;
    dot.position.set(v.x - cx, yElev + 0.02, v.z - cz);
    dot.scale.setScalar(1.35);
    dot.renderOrder = 35;
    tutorialBoardNeonGroup.add(dot);
    return dot;
  });

  tutorialBoardNeonGroup.add(ribbonHolder, coreLoop);
  tutorialBoardNeonGroup.visible = true;
  tutorialBoardNeonRefs = { outerRibbon, innerRibbon, echoRibbon, coreLoop, cornerDots, cornerMat, worldVerts };
  return true;
}

export function setTutorialGuideBubble({
  text = null,
  badge = null,
  isLocked = null,
  lockLabel = null,
  lockDurationMs = null,
  isError = null,
  visible = null,
} = {}) {
  const bubbleEl = $('tutorial-guide-bubble');
  if (!bubbleEl) return;
  const textEl = $('tgb-text');
  const badgeEl = $('tgb-badge');
  const lockPillEl = $('tgb-lock-pill');
  const progressBarEl = $('tgb-progress-bar');
  if (typeof text === 'string' && textEl) textEl.textContent = text;
  if (typeof badge === 'string' && badgeEl) badgeEl.textContent = badge;
  if (typeof lockLabel === 'string' && lockPillEl) lockPillEl.textContent = lockLabel;
  if (typeof isLocked === 'boolean') {
    bubbleEl.classList.toggle('is-locked', isLocked);
    if (!isLocked && progressBarEl) {
      progressBarEl.style.transition = 'none';
      progressBarEl.style.width = '0%';
    }
  }
  if (progressBarEl && Number.isFinite(lockDurationMs) && lockDurationMs > 0) {
    progressBarEl.style.transition = 'none';
    progressBarEl.style.width = '0%';
    void progressBarEl.offsetWidth;
    progressBarEl.style.transition = `width ${Math.round(lockDurationMs)}ms linear`;
    progressBarEl.style.width = '100%';
  }
  if (typeof isError === 'boolean') bubbleEl.classList.toggle('is-error', isError);
  if (typeof visible === 'boolean') {
    tutorialGuideState.bubbleVisible = visible;
    if (visible) {
      bubbleEl.classList.remove('is-visible');
      void bubbleEl.offsetWidth;
      bubbleEl.classList.add('is-visible');
      bubbleEl.setAttribute('aria-hidden', 'false');
      updateTutorialBubblePosition();
    } else {
      bubbleEl.classList.remove('is-visible');
      bubbleEl.setAttribute('aria-hidden', 'true');
    }
  } else if (tutorialGuideState.bubbleVisible) {
    updateTutorialBubblePosition();
  }
}

export function setTutorialGuideTarget({
  type,
  mesh = null,
  element = null,
  elements = null,
  preferBelow = false,
  text = '',
  badge = 'STEP 1',
  isLocked = false,
  lockLabel = '説明中（クリックでスキップ）',
  lockDurationMs = null,
  isError = false,
  spawnBurst = true,
  showBubble = true,
} = {}) {
  tutorialCardNeonGroup.visible = false;
  tutorialHandNeonBounds = null;
  disposeTutorialBoardNeon();
  tutorialGuideState.domElements.forEach(el => el?.classList.remove('tutorial-neon-highlight'));

  const resolvedDomEls = Array.isArray(elements)
    ? elements.filter(Boolean)
    : (element ? [element] : []);

  tutorialGuideState.type = type || null;
  tutorialGuideState.mesh = mesh || null;
  tutorialGuideState.domElements = resolvedDomEls;
  tutorialGuideState.preferBelow = Boolean(preferBelow);
  tutorialGuideState.activatedAtMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (type === 'card' && mesh && gameState.handCards.includes(mesh)) {
    ensureTutorialCardNeonRefs();
    tutorialCardNeonGroup.visible = true;
    if (spawnBurst) {
      const p = V3(mesh.position.x, mesh.position.y, mesh.position.z + 0.6);
      spawnParticles(p, 0xff2e55, 34, 0.20, 0.16, uiScene, 0.96, 42);
      spawnParticles(p, 0xffb3c1, 16, 0.14, 0.12, uiScene, 0.9, 32);
    }
  } else if (type === 'hand' && gameState.handCards.length > 0) {
    ensureTutorialCardNeonRefs();
    tutorialCardNeonGroup.visible = true;
    if (spawnBurst) {
      const midCard = gameState.handCards[Math.floor(gameState.handCards.length / 2)];
      if (midCard) {
        const p = V3(midCard.position.x, midCard.position.y, midCard.position.z + 0.6);
        spawnParticles(p, 0xff2e55, 36, 0.22, 0.18, uiScene, 0.96, 42);
      }
    }
  } else if ((type === 'panel' || type === 'hole') && mesh) {
    const built = buildTutorialBoardNeonForMesh(mesh, type);
    if (built && spawnBurst && tutorialBoardNeonRefs?.worldVerts) {
      spawnEdgeParticles(tutorialBoardNeonRefs.worldVerts, 0xff2e55, 11, 0.095, 0.24, 44, 0.06);
      spawnEdgeParticles(tutorialBoardNeonRefs.worldVerts, 0xffb3c1, 5, 0.06, 0.16, 32, 0.05);
    }
  } else if (type === 'dom' && resolvedDomEls.length > 0) {
    resolvedDomEls.forEach(el => {
      el.classList.add('tutorial-neon-highlight');
      if (spawnBurst) {
        const p = getElementUiWorldPos(el, 6);
        spawnParticles(p, 0xff2e55, 24, 0.18, 0.15, uiScene, 0.96, 40);
      }
    });
  }

  setTutorialGuideBubble({
    text,
    badge,
    isLocked,
    lockLabel,
    lockDurationMs,
    isError,
    visible: Boolean(showBubble && text),
  });
}

export function clearTutorialGuide() {
  tutorialCardNeonGroup.visible = false;
  tutorialHandNeonBounds = null;
  disposeTutorialBoardNeon();
  hideTutorialHintRing();
  tutorialGuideState.domElements.forEach(el => el?.classList.remove('tutorial-neon-highlight'));
  tutorialGuideState.type = null;
  tutorialGuideState.mesh = null;
  tutorialGuideState.domElements = [];
  tutorialGuideState.preferBelow = false;
  tutorialGuideState.bubbleVisible = false;
  const bubbleEl = $('tutorial-guide-bubble');
  if (bubbleEl) {
    bubbleEl.classList.remove('is-visible', 'is-locked', 'is-error', 'is-below');
    bubbleEl.setAttribute('aria-hidden', 'true');
  }
  const progressBarEl = $('tgb-progress-bar');
  if (progressBarEl) {
    progressBarEl.style.transition = 'none';
    progressBarEl.style.width = '0%';
  }
}

export function updateTutorialBubblePosition() {
  const bubbleEl = $('tutorial-guide-bubble');
  if (!bubbleEl || !tutorialGuideState.bubbleVisible) return;
  if (!tutorialGuideState.mesh && tutorialGuideState.domElements.length === 0 && tutorialGuideState.type !== 'hand') return;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;

  if (tutorialGuideState.type === 'card') {
    const card = tutorialGuideState.mesh;
    if (!card || !gameState.handCards.includes(card)) return;
    card.updateMatrixWorld();
    const hw = CARD_WIDTH * 0.5;
    const hh = CARD_HEIGHT * 0.5;
    const zf = CARD_DEPTH * 0.5 + 0.02;
    [V3(-hw, -hh, zf), V3(hw, -hh, zf), V3(hw, hh, zf), V3(-hw, hh, zf)].forEach(lp => {
      const p = lp.applyMatrix4(card.matrixWorld).project(uiCamera);
      const sx = (p.x + 1) * 0.5 * w;
      const sy = (1 - p.y) * 0.5 * h;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    });
  } else if (tutorialGuideState.type === 'hand') {
    if (!gameState.handCards.length) return;
    const hw = CARD_WIDTH * 0.5;
    const hh = CARD_HEIGHT * 0.5;
    const zf = CARD_DEPTH * 0.5 + 0.02;
    gameState.handCards.forEach(card => {
      card.updateMatrixWorld();
      [V3(-hw, -hh, zf), V3(hw, -hh, zf), V3(hw, hh, zf), V3(-hw, hh, zf)].forEach(lp => {
        const p = lp.applyMatrix4(card.matrixWorld).project(uiCamera);
        const sx = (p.x + 1) * 0.5 * w;
        const sy = (1 - p.y) * 0.5 * h;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      });
    });
  } else if (tutorialGuideState.type === 'panel' || tutorialGuideState.type === 'hole') {
    if (!tutorialGuideState.mesh?.visible) return;
    camera.updateMatrixWorld();
    const verts = getPanelVertices(tutorialGuideState.mesh);
    if (!verts.length) return;
    verts.forEach(v => {
      const p = v.clone().project(camera);
      const sx = (p.x + 1) * 0.5 * w;
      const sy = (1 - p.y) * 0.5 * h;
      if (sx < minX) minX = sx;
      if (sx > maxX) maxX = sx;
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    });
  } else if (tutorialGuideState.type === 'dom') {
    const visibleEls = tutorialGuideState.domElements.filter(el => el && el.style.display !== 'none');
    if (visibleEls.length === 0) return;
    visibleEls.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      if (r.left < minX) minX = r.left;
      if (r.right > maxX) maxX = r.right;
      if (r.top < minY) minY = r.top;
      if (r.bottom > maxY) maxY = r.bottom;
    });
  } else {
    return;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return;

  const anchorX = (minX + maxX) * 0.5;
  const br = bubbleEl.getBoundingClientRect();
  const bw = br.width || 240;
  const bh = br.height || 74;

  const canFitAbove = (minY - bh - 18) >= 74;
  const canFitBelow = (maxY + 18 + bh) <= (h - 14);
  const placeBelow = tutorialGuideState.preferBelow
    ? (canFitBelow || !canFitAbove)
    : !canFitAbove;
  bubbleEl.classList.toggle('is-below', placeBelow);
  const topY = placeBelow
    ? min(h - bh - 14, maxY + 18)
    : max(74, minY - bh - 16);

  let maxRight = w - 12;
  const dialogEl = $('tutorial-dialog');
  if (dialogEl && dialogEl.style.display !== 'none') {
    const dr = dialogEl.getBoundingClientRect();
    const overlapsVert = topY < dr.bottom && (topY + bh) > dr.top;
    if (overlapsVert && dr.left > bw + 36) {
      maxRight = min(maxRight, dr.left - 12);
    }
  }

  const idealLeft = anchorX - bw * 0.5;
  const clampedLeft = max(12, min(maxRight - bw, idealLeft));
  const maxArrowShift = max(0, bw * 0.5 - 22);
  const arrowOffset = max(-maxArrowShift, min(maxArrowShift, anchorX - (clampedLeft + bw * 0.5)));

  bubbleEl.style.left = `${round(clampedLeft)}px`;
  bubbleEl.style.top = `${round(topY)}px`;
  bubbleEl.style.setProperty('--arrow-offset', `${round(arrowOffset)}px`);
}

function updateTutorialGuideFrame(liteActive) {
  if (tutorialHintRingGroup.visible && tutorialHintRingGroup.userData) {
    const { innerRing, outerRing, ringMat, outerRingMat } = tutorialHintRingGroup.userData;
    const p = 0.5 + 0.5 * M.sin(gameState.clock * 6.0);
    innerRing.scale.setScalar(0.95 + 0.16 * p);
    outerRing.scale.setScalar(1.0 + 0.28 * (1 - p));
    ringMat.opacity = 0.65 + 0.35 * p;
    outerRingMat.opacity = 0.45 + 0.40 * (1 - p);
  }
  if (!tutorialGuideState.type || (!tutorialGuideState.mesh && tutorialGuideState.domElements.length === 0 && tutorialGuideState.type !== 'hand')) return;
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsed = max(0, nowMs - tutorialGuideState.activatedAtMs);
  const lockInT = min(1, elapsed / 260);
  const lockInScale = 1 + 0.32 * M.pow(1 - lockInT, 3);
  const pulse = 0.5 + 0.5 * M.sin(gameState.clock * 5.2);
  const echoT = (elapsed % 1100) / 1100;
  const echoEase = 1 - M.pow(1 - echoT, 2.2);

  if (tutorialGuideState.type === 'card') {
    const card = tutorialGuideState.mesh;
    if (!gameState.handCards.includes(card) || !tutorialCardNeonRefs) {
      tutorialCardNeonGroup.visible = false;
      return;
    }
    tutorialCardNeonGroup.visible = true;
    tutorialCardNeonGroup.position.copy(card.position);
    tutorialCardNeonGroup.rotation.copy(card.rotation);
    tutorialCardNeonGroup.translateZ(CARD_DEPTH * 0.5 + 0.09);
    const pulseScale = lockInScale * (1 + (liteActive ? 0.01 : 0.018 * pulse));
    tutorialCardNeonGroup.scale.set(
      card.scale.x * pulseScale,
      card.scale.y * pulseScale,
      card.scale.z
    );
    tutorialCardNeonRefs.outerRibbon.material.opacity = 0.45 + 0.42 * pulse;
    tutorialCardNeonRefs.innerRibbon.material.opacity = 0.78 + 0.22 * pulse;
    tutorialCardNeonRefs.echoRibbon.scale.setScalar(1 + echoEase * 0.14);
    tutorialCardNeonRefs.echoRibbon.material.opacity = (1 - echoT) * 0.65;
  } else if (tutorialGuideState.type === 'hand') {
    if (!gameState.handCards.length || !tutorialCardNeonRefs) {
      tutorialCardNeonGroup.visible = false;
      return;
    }
    let minCx = Infinity, maxCx = -Infinity, minCy = Infinity, maxCy = -Infinity, maxCz = -Infinity;
    const nowCardGlowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    gameState.handCards.forEach(c => {
      const hw = (CARD_WIDTH * c.scale.x) * 0.5;
      const hh = (CARD_HEIGHT * c.scale.y) * 0.5;
      if (c.position.x - hw < minCx) minCx = c.position.x - hw;
      if (c.position.x + hw > maxCx) maxCx = c.position.x + hw;
      if (c.position.y - hh < minCy) minCy = c.position.y - hh;
      if (c.position.y + hh > maxCy) maxCy = c.position.y + hh;
      if (c.position.z > maxCz) maxCz = c.position.z;
    });
    const spanW = max(CARD_WIDTH, maxCx - minCx + 0.4);
    const spanH = max(CARD_HEIGHT, maxCy - minCy + 0.3);
    tutorialCardNeonGroup.visible = true;
    tutorialCardNeonGroup.position.set((minCx + maxCx) * 0.5, (minCy + maxCy) * 0.5, maxCz + CARD_DEPTH * 0.5 + 0.15);
    tutorialCardNeonGroup.rotation.set(0, 0, 0);
    const pulseScale = lockInScale * (1 + (liteActive ? 0.008 : 0.014 * pulse));
    tutorialCardNeonGroup.scale.set(
      (spanW / (CARD_WIDTH + 0.16)) * pulseScale,
      (spanH / (CARD_HEIGHT + 0.16)) * pulseScale,
      1
    );
    tutorialCardNeonRefs.outerRibbon.material.opacity = 0.45 + 0.42 * pulse;
    tutorialCardNeonRefs.innerRibbon.material.opacity = 0.78 + 0.22 * pulse;
    tutorialCardNeonRefs.echoRibbon.scale.setScalar(1 + echoEase * 0.08);
    tutorialCardNeonRefs.echoRibbon.material.opacity = (1 - echoT) * 0.55;
  } else if (tutorialGuideState.type === 'panel' || tutorialGuideState.type === 'hole') {
    const mesh = tutorialGuideState.mesh;
    if (!mesh.visible || !tutorialBoardNeonRefs) {
      tutorialBoardNeonGroup.visible = false;
      return;
    }
    tutorialBoardNeonGroup.visible = true;
    const pulseScale = lockInScale * (1 + (liteActive ? 0.01 : 0.02 * pulse));
    tutorialBoardNeonGroup.scale.set(pulseScale, 1, pulseScale);
    tutorialBoardNeonRefs.outerRibbon.material.opacity = 0.45 + 0.40 * pulse;
    tutorialBoardNeonRefs.innerRibbon.material.opacity = 0.78 + 0.22 * pulse;
    tutorialBoardNeonRefs.echoRibbon.scale.setScalar(1 + echoEase * 0.18);
    tutorialBoardNeonRefs.echoRibbon.material.opacity = (1 - echoT) * 0.62;
    tutorialBoardNeonRefs.cornerMat.opacity = 0.72 + 0.28 * pulse;
  }
  if (tutorialGuideState.bubbleVisible) {
    updateTutorialBubblePosition();
  }
}

let prevIsTitleFrame = null;
let lastPlayableStamp = '';

export function renderBattleFrame() {
  const liteActive = isLiteRenderActive();
  gameState.clock += 0.02;
  updateParticles();
  updateAnimations();
  const isTitle = gameState.currentPhase === PHASE.TITLE;
  const titleChanged = prevIsTitleFrame !== isTitle;
  prevIsTitleFrame = isTitle;

  if (titleChanged) {
    bgStars.visible = true;
    gameState.starsInGame = !isTitle;
    if (!isTitle) enforceTopDownHorizontalBoard();
  }
  bgStars.rotation.y += isTitle ? 0.0009 : 0.0005;
  bgStars.rotation.x += isTitle ? 0.00035 : 0.0002;
  updateBossBlackHoleBackdrop(liteActive);
  if (!liteActive) {
    const spd = isTitle ? 0.65 : 1.0;
    pointLight1.position.set(M.cos(gameState.clock * spd) * 12, 5, M.sin(gameState.clock * spd) * 12);
    pointLight2.position.set(M.cos(gameState.clock * spd + PI) * 12, 5, M.sin(gameState.clock * spd + PI) * 12);
  }
  if (isTitle) {
    boardGroup.rotation.y += 0.0022;
  } else {
    if (!liteActive) {
      (gameState.specialFloorMeshes || []).forEach(sf => {
        const u = sf?.userData;
        if (!sf?.visible || !u) return;
        const pulse = M.sin(gameState.clock * 2.8 + (u.phaseOffset || 0));
        if (u.plateMat) u.plateMat.opacity = 0.78 + pulse * 0.14;
        if (u.edgeMat) u.edgeMat.opacity = 0.76 + pulse * 0.2;
      });
    }
    updateSpecialFloorPanelOverlaps(liteActive);
    (gameState.supplyCapsuleMeshes || []).forEach(cap => {
      updateSupplyCapsuleIdleAnimation(cap, gameState.clock);
    });
    const holePulse = 0.78 + M.sin(gameState.clock * 2.25) * 0.2;
    gameState.holeMeshes.forEach((h, i) => {
      if (h.visible && h.userData?.outerRibbon) {
        const isSnapped = Boolean(gameState.isTutorialMode && h === tutorialMatchedHole);
        if (isSnapped) {
          const snapPulse = 0.5 + 0.5 * M.sin(gameState.clock * 10);
          h.userData.outerRibbon.material.color.setHex(0xb7ffdd);
          h.userData.innerRibbon.material.color.setHex(0xffffff);
          h.userData.outerRibbon.material.opacity = 0.9 + 0.1 * snapPulse;
          h.userData.innerRibbon.material.opacity = 0.75 + 0.25 * snapPulse;
        } else {
          h.userData.outerRibbon.material.color.setHex(0x00ffaa);
          h.userData.innerRibbon.material.color.setHex(0x00d2d3);
          if (!liteActive) {
            h.userData.outerRibbon.material.opacity = holePulse;
            h.userData.innerRibbon.material.opacity = 0.4 + M.sin(gameState.clock * 2.25 + 1.0 + i) * 0.18;
          }
        }
      }
    });
    if (!liteActive) {
      if (vertexMarkersGroup.visible) {
        const s = 1.0 + M.sin(gameState.clock * 8) * 0.25;
        vertexMarkersGroup.children.forEach(m => m.scale.set(s, s, 1));
      }
    }
  }
  if (gameState.currentPhase !== PHASE.CLEARED || gameState.isTutorialMode) {
    const isHandSelectPhase = gameState.currentPhase === PHASE.DISCARD || gameState.currentPhase === PHASE.SELECT_HAND_CARD;
    const visiblePanelCount = gameState.panelMeshes ? gameState.panelMeshes.filter(p => p && p.visible).length : 0;
    const playableStamp = `${gameState.currentPhase}|${gameState.currentEnergy}|${gameState.currentTurn}|${gameState.cardsPlayedThisTurn}|${gameState.swingByCharges}|${gameState.handCards.length}|${gameState.ownedSkills.length}|${gameState.isTutorialMode}|${gameState.selectedCard?.uuid || ''}|${visiblePanelCount}|${gameState.stageCardsPlayedCount || 0}`;
    const recalcPlayable = playableStamp !== lastPlayableStamp;
    if (recalcPlayable) lastPlayableStamp = playableStamp;

    const nowCardGlowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    gameState.handCards.forEach(c => {
      const u = c.userData, bp = u.basePos;
      if (u.isDrawing) return;
      if (!u.themeColorObj && u.themeColor) {
        u.themeColorObj = new THREE.Color(u.themeColor);
      }
      if (c !== gameState.selectedCard && abs(c.position.x - bp.x) > 0.001) {
        c.position.x = THREE.MathUtils.lerp(c.position.x, bp.x, 0.12);
      }
      if (abs(c.rotation.y) > 0.001) c.rotation.y = THREE.MathUtils.lerp(c.rotation.y, 0, 0.12);
      if (abs(c.rotation.z) > 0.001) c.rotation.z = THREE.MathUtils.lerp(c.rotation.z, 0, 0.12);

      const playable = (recalcPlayable || u._cachedPlayable === undefined)
        ? (u._cachedPlayable = canPlayCardNow(u) || isHandSelectPhase || (gameState.currentPhase === PHASE.CONFIRM_CARD && c === gameState.selectedCard))
        : u._cachedPlayable;

      if (c === gameState.selectedCard) {
        const leftDockX = uiCamera.left + (CARD_WIDTH * 1.05) * 0.5 + 0.9;
        const leftDockY = -frustumSize / 2 + (CARD_HEIGHT * 1.05) * 0.5 + 6.0;
        c.scale.lerp(SC_105, 0.2);
        c.position.x = THREE.MathUtils.lerp(c.position.x, leftDockX, 0.2);
        c.position.y = THREE.MathUtils.lerp(c.position.y, leftDockY, 0.2);
        c.position.z = THREE.MathUtils.lerp(c.position.z, max(bp.z + 2.5, 4.0), 0.2);
        c.rotation.x = THREE.MathUtils.lerp(c.rotation.x, 0, 0.2);
        if (abs(c.material.color.r - CARD_BRIGHTNESS) > 0.002) {
          c.material.color.setScalar(c.material.color.r + (CARD_BRIGHTNESS - c.material.color.r) * 0.2);
        }
        if (u._lastVisualMode !== 'selected') {
          u._lastVisualMode = 'selected';
          u.innerGlowFade = null;
          c.renderOrder = 950;
          if (u.themeColorObj) {
            u.highlight.material.color.copy(u.themeColorObj);
            u.innerGlow.material.color.copy(u.themeColorObj);
          }
          u.highlight.material.opacity = 0.95;
          u.highlight.scale.copy(SC_10);
        }
        u.innerGlow.material.opacity = liteActive ? 0.45 : ((M.sin(gameState.clock * 3) * 0.5 + 0.5) * 0.5 + 0.3);
      } else if (c === gameState.hoveredCard) {
        const isDisc = gameState.currentPhase === PHASE.DISCARD;
        const isHandTarget = gameState.currentPhase === PHASE.SELECT_HAND_CARD || (gameState.currentPhase === PHASE.CONFIRM_CARD && gameState.selectedHandAction);
        const isSelectLike = isDisc || isHandTarget;
        
        let hoverMode = isDisc ? 'hover_disc' : 'hover';
        let glowHex = 0xffffff;
        let innerHex = 0xffffff;

        if (isHandTarget && gameState.selectedHandAction) {
          const { sourceCard, mode } = gameState.selectedHandAction;
          if (c === sourceCard) {
            hoverMode = 'hover_kill_self';
            glowHex = 0xff3333;
            innerHex = 0xff0000;
          } else if (mode === 'clone') {
            const tKind = c.userData['種類'];
            const tType = c.userData.type;
            const isValid = ['平行移動', '回転移動', '対称移動'].includes(tKind)
              || ['translate', 'rotate', 'reflect'].includes(tType);
            if (isValid) {
              hoverMode = 'hover_dup';
              glowHex = 0x2ee59d;
              innerHex = 0x2ee59d;
            } else {
              hoverMode = 'hover_dup_invalid';
              glowHex = 0xff3333;
              innerHex = 0xff0000;
            }
          } else if (mode === 'replace') {
            const srcU = sourceCard.userData;
            const tKind = c.userData['種類'];
            const tType = c.userData.type;
            let isValid = true;
            if (tKind === '状態異常' || tKind === '特殊' || tType === 'status' || tType === 'special') isValid = false;
            if (srcU.id === 69 && (tKind === '平行移動' || tType === 'translate')) isValid = false;
            if (srcU.id === 70 && (tKind === '回転移動' || tType === 'rotate')) isValid = false;
            if (srcU.id === 71 && (tKind === '対称移動' || tType === 'reflect')) isValid = false;
            
            if (isValid) {
              hoverMode = 'hover_replace_valid';
              glowHex = 0x38bdf8;
              innerHex = 0x0ea5e9;
            } else {
              hoverMode = 'hover_replace_invalid';
              glowHex = 0xff3333;
              innerHex = 0xff0000;
            }
          } else {
            hoverMode = 'hover_kill';
            glowHex = 0xff3333;
            innerHex = 0xff0000;
          }
        }

        c.scale.lerp(isSelectLike ? SC_112 : SC_125, 0.2);
        c.position.y = THREE.MathUtils.lerp(c.position.y, bp.y + (isSelectLike ? 3.0 : 3.55), 0.2);
        c.position.z = THREE.MathUtils.lerp(c.position.z, max(bp.z + 2.2, 3.2), 0.2);
        c.rotation.x = THREE.MathUtils.lerp(c.rotation.x, isSelectLike ? -0.12 : -0.18, 0.2);
        if (abs(c.material.color.r - CARD_BRIGHTNESS) > 0.002) {
          c.material.color.setScalar(c.material.color.r + (CARD_BRIGHTNESS - c.material.color.r) * 0.2);
        }
        if (u._lastVisualMode !== hoverMode) {
          u._lastVisualMode = hoverMode;
          u.innerGlowFade = null;
          c.renderOrder = 999;
          u.highlight.scale.copy(SC_10);
          u.highlight.material.opacity = 0.95;
          if (isHandTarget) {
            u.highlight.material.color.setHex(glowHex);
            u.innerGlow.material.color.setHex(innerHex);
            u.innerGlow.material.opacity = 0.55;
          } else if (isDisc) {
            u.highlight.material.color.setHex(0xff3333);
            u.innerGlow.material.color.setHex(0xff0000);
            u.innerGlow.material.opacity = 0.55;
          } else {
            u.highlight.material.color.setHex(0xffffff);
            u.innerGlow.material.opacity = 0.0;
          }
        }
      } else {
        const isDiscardPhase = gameState.currentPhase === PHASE.DISCARD;
        let canDiscardCard = isDiscardPhase;
        if (isDiscardPhase) {
          const minFrozen = u.discardGuard?.minFrozenInHand;
          if (typeof minFrozen === 'number') {
            const freezeCount = gameState.handCards.filter(hc => hc.userData?.id === u.id).length;
            if (freezeCount < minFrozen) canDiscardCard = false;
          }
        }
        const targetB = isDiscardPhase ? (canDiscardCard ? CARD_BRIGHTNESS : 0.45) : (playable ? CARD_BRIGHTNESS : 0.45);
        if (abs(c.scale.x - 1) > 0.001) c.scale.lerp(SC_10, 0.2);
        if (abs(c.position.y - bp.y) > 0.001) c.position.y = THREE.MathUtils.lerp(c.position.y, bp.y, 0.2);
        if (abs(c.position.z - bp.z) > 0.001) c.position.z = THREE.MathUtils.lerp(c.position.z, bp.z, 0.2);
        if (abs(c.rotation.x) > 0.001) c.rotation.x = THREE.MathUtils.lerp(c.rotation.x, 0, 0.2);
        if (abs(c.material.color.r - targetB) > 0.002) {
          c.material.color.setScalar(c.material.color.r + (targetB - c.material.color.r) * 0.2);
        }
        if (canDiscardCard) {
          if (u._lastVisualMode !== 'discard_wait') {
            u._lastVisualMode = 'discard_wait';
            u.innerGlowFade = null;
            c.renderOrder = u.baseRenderOrder ?? 0;
            u.highlight.material.color.setHex(0xff2a55);
            u.innerGlow.material.color.setHex(0xff1e42);
          }
          const pulse = 0.5 + 0.5 * M.sin(gameState.clock * 4.5);
          const pulseEase = pulse * pulse * (3 - 2 * pulse);
          const rimScale = 1.0 + pulseEase * 0.032;
          u.highlight.scale.set(rimScale, rimScale, 1);
          u.highlight.material.opacity = 0.34 + pulseEase * 0.64;
          u.innerGlow.material.opacity = 0.05 + pulseEase * 0.19;
        } else {
          if (u._lastVisualMode !== 'idle') {
            u._lastVisualMode = 'idle';
            c.renderOrder = u.baseRenderOrder ?? 0;
            u.highlight.scale.copy(SC_10);
            u.highlight.material.opacity = 0.0;
            if (!u.innerGlowFade) {
              u.innerGlow.material.opacity = 0.0;
            }
          }
          if (u.innerGlowFade && u.innerGlow?.material) {
            const fade = u.innerGlowFade;
            const t = max(0, nowCardGlowMs - fade.startMs) / max(1, fade.durationMs);
            if (t >= 1) {
              u.innerGlowFade = null;
              u.innerGlow.material.opacity = 0.0;
            } else {
              u.innerGlow.material.color.setHex(fade.colorHex);
              u.innerGlow.material.opacity = fade.peakOpacity * M.pow(1 - t, 1.6);
            }
          }
        }
      }
    });
  }
  if (gameState.active3dKw) update3dKwTooltipPosition();
  updateTutorialGuideFrame(liteActive);
  renderer.clear();
  if (liteActive) {
    renderer.render(scene, camera);
  } else {
    composer.render();
  }
  renderer.clearDepth();
  if (!isTitle) renderer.render(uiScene, uiCamera);
}
