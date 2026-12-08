import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { getShapeVertices } from './masters.js';
import {
  playSE,
  playSound,
  playSelectSound,
  playClickSound,
  playDestroySound,
  playErrorSound,
  playHoleInSound,
  playComboHoleInSound,
  playBossSpawnSound,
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
};

export function bindBattleViewHooks(hooks = {}) {
  Object.assign(viewHooks, hooks);
  return {
    playBoardShatterEffect,
    spawnBossComboEffect,
    playBossSpawnEffect,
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
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ReinhardToneMapping;
renderer.toneMappingExposure = 1.2;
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
  startTime: 0,
  durationMs: 5000,
  zoomOutMs: 3000,
  resolve: null,
};

function smoothstep01(edge0, edge1, x) {
  const t = max(0, min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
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
  bossBhShaderMat.uniforms.uNormalize.value = 0;
  bossBhShaderMat.uniforms.uZoomOut.value = 0;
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
}

export function updateAnimations() {
  for (let i = gameState.animations.length - 1; i >= 0; i--) {
    const a = gameState.animations[i];
    const p = min(++a.age / a.duration, 1.0);
    a.update(p);
    if (p >= 1.0) {
      a.onComplete?.();
      gameState.animations.splice(i, 1);
    }
  }
}

export function registerTempEffect(obj, parentScene, disposeFn = null) {
  const entry = { obj, parentScene, disposeFn };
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

export function clearAllTempEffects() {
  clearPredictionGhost();
  clearGeometricMoveHighlight();
  while (gameState.tempEffectObjects.length > 0) {
    const entry = gameState.tempEffectObjects.pop();
    entry.parentScene?.remove(entry.obj);
    entry.disposeFn?.();
  }
  if (typeof gameState.activeParticles !== 'undefined') {
    while (gameState.activeParticles.length > 0) {
      const p = gameState.activeParticles.pop();
      p.targetScene?.remove(p.mesh);
      p.mesh?.geometry?.dispose();
      p.mesh?.material?.dispose();
    }
  }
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
  const ctrlOffsetX = (dx >= 0 ? 1 : -1) * min(160, max(64, abs(dx) * 0.25));
  const ctrlOffsetY = -min(100, max(40, (window.innerHeight || 720) * 0.08));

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

export function spawnLinkParticles(cardMesh) {
  if (!cardMesh) return;
  const pos = V3(cardMesh.position.x, cardMesh.position.y, cardMesh.position.z + 1.0);
  spawnParticles(pos, 0x00ff88, 32, 0.18, 0.14, uiScene, 0.95, 42);
  spawnParticles(pos, 0x00ffff, 20, 0.14, 0.10, uiScene, 0.9, 34);
  if (cardMesh.userData?.innerGlow) {
    cardMesh.userData.innerGlow.material.color.setHex(0x00ff88);
    cardMesh.userData.innerGlow.material.opacity = 0.85;
  }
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

// 共有ジオメトリ（sharedDotGeo）は全ホール枠で使い回すため、誤って dispose しない [P2-21]
function disposeBoardObject(obj) {
  scene.remove(obj);
  obj.traverse(c => {
    if (c.geometry && c.geometry !== sharedDotGeo) c.geometry.dispose();
    if (c.material) {
      if (Array.isArray(c.material)) c.material.forEach(m => m.dispose());
      else c.material.dispose();
    }
  });
}

export function clearBoardMeshes() {
  resetBossCoreNormalizationEffect();
  clearGeometricMoveHighlight();
  boardGroup.visible = true;
  gameState.panelMeshes.forEach(disposeBoardObject);
  gameState.holeMeshes.forEach(disposeBoardObject);
  (gameState.obstacleMeshes || []).forEach(disposeBoardObject);
  gameState.panelMeshes = [];
  gameState.holeMeshes = [];
  gameState.obstacleMeshes = [];
}

/**
 * UNDO 復元時などに保存済み仕様配列から妨害フィールドを再構築・同期する
 */
export function syncObstaclesFromSpecs(specs = []) {
  (gameState.obstacleMeshes || []).forEach(disposeBoardObject);
  gameState.obstacleMeshes = [];
  (specs || []).forEach(spec => {
    if (!spec) return;
    createObstacleFieldMesh(spec.w, spec.h, spec.x, spec.z);
  });
}

/**
 * 妨害フィールド（1×1 / 1×4 / 3×3 等の進入・重複禁止ゾーン）を盤面に生成する
 */
export function createObstacleFieldMesh(width, height, x, z) {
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
  mesh.add(edgeLines, rim);
  mesh.userData = {
    isObstacle: true,
    width,
    height,
    localPoints: pts,
    edgeLines,
    rimRibbon: rim,
  };
  strictSnap(mesh);
  scene.add(mesh);
  if (!Array.isArray(gameState.obstacleMeshes)) gameState.obstacleMeshes = [];
  gameState.obstacleMeshes.push(mesh);
  return mesh;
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
  const innerPoints = points.map(p => V2(cx + (p.x - cx) * 0.84, cy + (p.y - cy) * 0.84));
  const innerRibbon = createNeonFrameRibbon(innerPoints, 0.045, 0.015, 0x00d2d3, 0.55);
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

/**
 * ボス戦にて同ターン2枚目以降のゴール発生時に 3D コンボポップアップとリング演出を表示する
 * @param {{x:number, y?:number, z:number}} worldPos ゴール中心付近のワールド座標
 * @param {number} comboCount 同ターン内の累計ゴール数（2以上）
 * @param {number} [comboDamage=0] 当該ゴールで与えたボスダメージ
 */
export function spawnBossComboEffect(worldPos, comboCount = 2, comboDamage = 0) {
  if (comboCount < 2) return;
  const cx = THREE.MathUtils.clamp(worldPos?.x ?? 0, -7.2, 7.2);
  const cz = THREE.MathUtils.clamp(worldPos?.z ?? 0, -7.2, 7.2);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const isMega = comboCount >= 3;
  const mainColor = isMega ? '#ff6bff' : '#ffd166';
  const strokeGlow = isMega ? '#00ffff' : '#ff6b35';

  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const title = `Combo x${comboCount}!`;
    ctx.font = 'italic 900 72px "Orbitron", "Noto Sans JP", sans-serif';
    ctx.lineJoin = 'round';
    ctx.shadowColor = strokeGlow;
    ctx.shadowBlur = 22;
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#071022';
    ctx.strokeText(title, 256, comboDamage > 0 ? 104 : 128);

    const grad = ctx.createLinearGradient(96, 56, 416, 152);
    if (isMega) {
      grad.addColorStop(0, '#00ffff');
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(1, '#ff6bff');
    } else {
      grad.addColorStop(0, '#fff7ae');
      grad.addColorStop(0.5, '#ffd166');
      grad.addColorStop(1, '#ff9f43');
    }
    ctx.fillStyle = grad;
    ctx.fillText(title, 256, comboDamage > 0 ? 104 : 128);

    if (comboDamage > 0) {
      const sub = `BOSS DAMAGE +${comboDamage}!`;
      ctx.font = '900 30px "Orbitron", "Noto Sans JP", sans-serif';
      ctx.shadowColor = mainColor;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#071022';
      ctx.strokeText(sub, 256, 174);
      ctx.fillStyle = '#e0ffff';
      ctx.fillText(sub, 256, 174);
    }
    ctx.shadowBlur = 0;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;

  const comboGroup = new THREE.Group();
  comboGroup.position.set(cx, 0.25, cz);
  scene.add(comboGroup);

  const spriteMat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.position.set(0, 1.35, 0);
  sprite.scale.set(6.8, 3.4, 1);
  sprite.renderOrder = 120;
  comboGroup.add(sprite);

  const ringGeo1 = new THREE.RingGeometry(0.55, 0.92, 40);
  const ringMat1 = new THREE.MeshBasicMaterial({
    color: isMega ? 0xff6bff : 0xffd166,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const ring1 = new THREE.Mesh(ringGeo1, ringMat1);
  ring1.rotation.x = -PI / 2;
  ring1.renderOrder = 115;

  const ringGeo2 = new THREE.RingGeometry(0.35, 0.62, 40);
  const ringMat2 = new THREE.MeshBasicMaterial({
    color: 0x00ffff,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const ring2 = new THREE.Mesh(ringGeo2, ringMat2);
  ring2.rotation.x = -PI / 2;
  ring2.renderOrder = 116;

  comboGroup.add(ring1, ring2);

  spawnParticles(V3(cx, 0.5, cz), isMega ? 0xff6bff : 0xffd166, 65, 0.28, 0.34);
  spawnParticles(V3(cx, 0.5, cz), 0x00ffff, 45, 0.22, 0.28);

  registerTempEffect(comboGroup, scene, () => {
    tex.dispose();
    spriteMat.dispose();
    ringGeo1.dispose();
    ringMat1.dispose();
    ringGeo2.dispose();
    ringMat2.dispose();
  });

  gameState.animations.push({
    age: 0,
    duration: 68,
    update: p => {
      const pop = p < 0.24
        ? 0.25 + (1.28 - 0.25) * (1 - M.pow(1 - p / 0.24, 3))
        : (p < 0.42 ? 1.28 - 0.22 * ((p - 0.24) / 0.18) : 1.06 + (p - 0.42) * 0.15);
      const fade = p < 0.68 ? 1.0 : max(0, 1 - (p - 0.68) / 0.32);

      sprite.scale.set(6.8 * pop, 3.4 * pop, 1);
      sprite.position.set(0, 1.35 + p * 2.8, -p * 1.15);
      spriteMat.opacity = min(1, p / 0.1) * fade;

      const r1Scale = 0.4 + p * 5.8;
      ring1.scale.setScalar(r1Scale);
      ringMat1.opacity = max(0, 0.92 * (1 - p));

      const r2Scale = 0.2 + p * 7.6;
      ring2.scale.setScalar(r2Scale);
      ringMat2.opacity = max(0, 0.85 * (1 - p * 1.15));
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

    for (const pt of points) {
      const isHole = pt.role === 'hole';
      const primaryColor = isHole ? 0x00ffaa : 0x00ffff;
      const accentColor = isHole ? 0xffd166 : 0xff4757;

      if (isLite) {
        spawnParticles(V3(pt.x, 0.35, pt.z), primaryColor, 10, 0.22, 0.24, scene, 0.85, 32);
      } else {
        spawnParticles(V3(pt.x, 0.35, pt.z), primaryColor, 24, 0.24, 0.28, scene, 0.95, 42);
        spawnParticles(V3(pt.x, 0.4, pt.z), accentColor, 14, 0.18, 0.22, scene, 0.85, 38);
      }

      const geo1 = new THREE.RingGeometry(0.35, 0.72, isLite ? 24 : 36);
      const mat1 = new THREE.MeshBasicMaterial({
        color: primaryColor,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
      });
      const r1 = new THREE.Mesh(geo1, mat1);
      r1.rotation.x = -PI / 2;
      r1.position.set(pt.x, 0.08, pt.z);
      r1.renderOrder = 112;
      spawnGroup.add(r1);
      disposables.push(geo1, mat1);
      rings.push({ mesh: r1, mat: mat1, startScale: 0.28, endScale: isLite ? 3.8 : 4.8 });

      if (!isLite) {
        const geo2 = new THREE.RingGeometry(0.2, 0.44, 32);
        const mat2 = new THREE.MeshBasicMaterial({
          color: accentColor,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
        });
        const r2 = new THREE.Mesh(geo2, mat2);
        r2.rotation.x = -PI / 2;
        r2.position.set(pt.x, 0.09, pt.z);
        r2.renderOrder = 113;
        spawnGroup.add(r2);
        disposables.push(geo2, mat2);
        rings.push({ mesh: r2, mat: mat2, startScale: 0.18, endScale: 6.2 });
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
          ring.mat.opacity = max(0, 0.9 * (1 - p));
        }
      },
      onComplete: () => {
        cleanupTempEffect(spawnGroup);
        finishOnce();
      }
    });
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
  if (comboCount >= 2) {
    const cx = worldVerts.reduce((s, v) => s + v.x, 0) / Math.max(1, worldVerts.length);
    const cz = worldVerts.reduce((s, v) => s + v.z, 0) / Math.max(1, worldVerts.length);
    playComboHoleInSound(comboCount);
    spawnBossComboEffect(V3(cx, 0.3, cz), comboCount, comboDamage);
  } else {
    playHoleInSound();
  }
  spawnEdgeParticles(worldVerts, 0x00ffaa, 28, 0.11, 0.26, 48, 0.055);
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
      spawnEdgeParticles(worldVerts, 0xffffff, 20, 0.14, 0.22, 42, 0.075);
      const basePanelScale = dPanel.scale.clone();
      const baseHoleScale = dHole.scale.clone();
      const baseY = dPanel.position.y;
      gameState.animations.push({
        age: 0,
        duration: 48,
        update: p => {
          const flashIn = min(1, p / 0.32);
          const fadeOut = p < 0.28 ? 1.0 : 1.0 - M.pow((p - 0.28) / 0.72, 1.5);
          const intensity = (1.0 + M.sin(flashIn * PI * 0.5) * 5.2) * fadeOut;
          const pureWhiteGlow = new THREE.Color(0xffffff).multiplyScalar(max(0.01, intensity));
          dPanel.material.color.lerpColors(new THREE.Color(0x00d2d3), new THREE.Color(0xffffff), flashIn);
          dPanel.material.emissive.setHex(0xffffff);
          dPanel.material.emissiveIntensity = 0.65 + flashIn * (5.2 * 0.65);
          dPanel.material.opacity = fadeOut;
          dRim.material.color.copy(pureWhiteGlow);
          dRim.material.opacity = fadeOut;
          dEdge.material.color.copy(pureWhiteGlow);
          dEdge.material.opacity = fadeOut;
          dOuter.material.color.copy(pureWhiteGlow);
          dOuter.material.opacity = fadeOut;
          dInner.material.color.copy(pureWhiteGlow);
          dInner.material.opacity = fadeOut * 0.85;
          dDots.forEach(d => {
            d.material.color.copy(pureWhiteGlow);
            d.material.opacity = fadeOut;
          });
          const scaleFactor = 1.0 - 0.08 * M.pow(p, 1.6);
          dPanel.scale.set(basePanelScale.x * scaleFactor, basePanelScale.y * scaleFactor, basePanelScale.z * scaleFactor);
          dPanel.position.y = baseY + p * 0.25;
          dHole.scale.set(baseHoleScale.x * scaleFactor, baseHoleScale.y * scaleFactor, baseHoleScale.z);
        },
        onComplete: () => {
          cleanupTempEffect(dPanel);
          cleanupTempEffect(dHole);
          onComplete?.();
        }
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
  const iconMap = {
    card: '🃏',
    skill: '✨',
    support: '🛡️',
    system: '🔓',
    credit: '🪙',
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

    ctx.beginPath();
    ctx.arc(w / 2, 232, 74, 0, PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.font = '76px "Noto Sans JP", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(iconMap[boxType] || '🎁', w / 2, 234);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 28px "Noto Sans JP", sans-serif';
    const rawTitle = String(title || 'UNLOCKED');
    const line1 = rawTitle.slice(0, 11);
    const line2 = rawTitle.slice(11, 22);
    ctx.fillText(line1, w / 2, 368);
    if (line2) ctx.fillText(line2, w / 2, 404);

    if (subLabel) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 20px "Noto Sans JP", sans-serif';
      ctx.fillText(String(subLabel).slice(0, 20), w / 2, 464);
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

    playSE('sonar_start');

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
          spawnParticles(V3(0, 0.8, 0), accentHex, liteActive ? 24 : 70, 0.34, 0.36, scene, 0.95, 48);
          spawnParticles(V3(0, 0.8, 0), primaryHex, liteActive ? 20 : 55, 0.28, 0.28, scene, 0.9, 44);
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
      color: 0xe0ffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const waveMat = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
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

    const waveGeo = new THREE.RingGeometry(0.45, 1.0, 48);
    const waveMesh = new THREE.Mesh(waveGeo, waveMat);
    waveMesh.rotation.x = -PI / 2;
    waveMesh.position.y = 0.08;
    waveMesh.scale.setScalar(0.2);
    waveMesh.renderOrder = 31;
    shatterGroup.add(waveMesh);
    disposables.push(waveGeo);

    registerTempEffect(shatterGroup, scene, () => {
      document.body.classList.remove('shake');
      disposables.forEach(g => g.dispose());
      gridTex.dispose();
      shardMat.dispose();
      edgeMat.dispose();
      crackMat.dispose();
      waveMat.dispose();
      finishOnce();
    });

    playSE('sonar_start');
    let shattered = false;
    const CHARGE_END = 0.16;

    gameState.animations.push({
      age: 0,
      duration: 82,
      update: p => {
        if (p <= CHARGE_END) {
          const cp = p / CHARGE_END;
          const easeOut = 1 - M.pow(1 - cp, 2);
          crackMat.opacity = easeOut;
          waveMat.opacity = 0.85 * easeOut;
          waveMesh.scale.setScalar(0.25 + easeOut * 5.2);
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
          playDestroySound();
          document.body.classList.add('shake');
          spawnParticles(V3(0, 0.4, 0), 0x00ffff, 140, 0.34, 0.45);
          spawnParticles(V3(0, 0.4, 0), 0x7dd3fc, 90, 0.26, 0.32);
        }

        const bp = (p - CHARGE_END) / (1 - CHARGE_END);
        crackLines.visible = bp < 0.22;
        crackMat.opacity = max(0, 1 - bp / 0.22);
        waveMesh.scale.setScalar(5.45 + bp * 16);
        waveMat.opacity = max(0, 0.75 * (1 - bp / 0.45));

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

export function clearPredictionGhost() {
  while (predictionGhostGroup.children.length > 0) {
    predictionGhostGroup.remove(predictionGhostGroup.children[0]);
  }
  while (predictionGhostDisposables.length > 0) {
    predictionGhostDisposables.pop().dispose();
  }
}

export function updatePredictionGhost() {
  clearPredictionGhost();
  if (gameState.currentPhase !== PHASE.TARGETING || !gameState.selectedCard || !gameState.selectedPanel) {
    return;
  }
  const u = gameState.selectedCard.userData;
  if (!isPredictionActiveForMoveCard(u)) return;

  if (u.type === 'translate') {
    if (!gameState.pendingVec || !isValidTranslateVector(u, gameState.pendingVec)) return;
  } else if (u.type === 'rotate') {
    if (!gameState.rotCenter || !gameState.selectedRotDir) return;
  } else if (u.type === 'reflect') {
    if (!gameState.rotCenter) return;
  } else {
    return;
  }

  const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
  const moveRes = computeCardMoveTransform(gameState.selectedPanel, u, {
    pendingVec: gameState.pendingVec,
    rotCenter: gameState.rotCenter,
    selectedRotDir: gameState.selectedRotDir,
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

  const ghostHex = !moveRes.isValid
    ? 0xff4757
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
    opacity: 0.24,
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
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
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
    opacity: 0.85,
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
  const layoutEffectLines = (fontSize) => {
    const lh = Math.round(fontSize * 1.32);
    ctx.font = `bold ${fontSize}px "Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", Meiryo, sans-serif`;
    const out = [];
    let curLine = [], curWidth = 0;
    const pushPart = (text, isKw) => {
      const w = ctx.measureText(text).width;
      if (curWidth > 0 && curWidth + w > maxLineWidth) {
        out.push({ parts: curLine, width: curWidth });
        curLine = [];
        curWidth = 0;
      }
      if (!isKw && curLine.length && !curLine[curLine.length - 1].isKw) {
        curLine[curLine.length - 1].text += text;
      } else {
        curLine.push({ text, isKw });
      }
      curWidth += w;
    };
    for (const tok of tokens) {
      if (tok.isKw && ctx.measureText(tok.text).width <= maxLineWidth) {
        pushPart(tok.text, true);
      } else {
        for (const ch of tok.text) pushPart(ch, tok.isKw);
      }
    }
    if (curLine.length) out.push({ parts: curLine, width: curWidth });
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
  const { tex, keywordRects } = createCyberCardTexture(cardMesh.userData);
  cardMesh.userData.keywordRects = keywordRects;
  cardMesh.userData._lastRenderedEffCost = getEffectiveCost(cardMesh.userData);
  if (cardMesh.userData.cardMat?.map) cardMesh.userData.cardMat.map.dispose();
  cardMesh.userData.cardMat.map = tex;
  cardMesh.userData.cardMat.needsUpdate = true;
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
  hud.innerHTML = `<span class="tdist-label" id="tdist-mode-label">${modeLabel}</span><div class="tdist-numbers"><span id="tdist-current">${dist}</span><span class="tdist-sep">/</span><span id="tdist-max">${limit}</span><span class="tdist-unit">${unitText}</span></div>`;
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
      }
    } else if (u.type === 'rotate' && !gameState.rotCenter) {
      const cur = getMouseGrid(e, true);
      if (cur && abs(cur.x) <= 10 && abs(cur.z) <= 10) {
        markerMesh.position.set(cur.x, 0.45, cur.z);
        markerMesh.visible = true;
        updateRotAxes(cur.x, cur.z, false);
      }
    } else if (u.type === 'reflect' && !gameState.rotCenter) {
      const cur = getMouseGrid(e, true);
      if (cur && abs(cur.x) <= 10 && abs(cur.z) <= 10) {
        markerMesh.position.set(cur.x, 0.45, cur.z);
        markerMesh.visible = true;
        updateReflectAxes(cur.x, cur.z, u.axisType);
      }
    }
  });

  window.addEventListener('pointerdown', e => {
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
      } else {
        playErrorSound();
        clearPredictionGhost();
        arrowHelper.visible = markerMesh.visible = false;
        gameState.pendingVec = null;
        showCancelOnlyActionUI();
        updateTranslateDistanceHUD(u, null);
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
    }
    if (gameState.pointerDownInfo && e.pointerId === gameState.pointerDownInfo.pointerId) {
      gameState.pointerDownInfo = null;
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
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
    clearPredictionGhost();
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
  } else if (!liteActive) {
    const pulse = 0.78 + M.sin(gameState.clock * 2.25) * 0.2;
    gameState.holeMeshes.forEach((h, i) => {
      if (h.visible && h.userData?.outerRibbon) {
        h.userData.outerRibbon.material.opacity = pulse;
        h.userData.innerRibbon.material.opacity = 0.4 + M.sin(gameState.clock * 2.25 + 1.0 + i) * 0.18;
      }
    });
    if (vertexMarkersGroup.visible) {
      const s = 1.0 + M.sin(gameState.clock * 8) * 0.25;
      vertexMarkersGroup.children.forEach(m => m.scale.set(s, s, 1));
    }
  }
  if (gameState.currentPhase !== PHASE.CLEARED || gameState.isTutorialMode) {
    const isHandSelectPhase = gameState.currentPhase === PHASE.DISCARD || gameState.currentPhase === PHASE.SELECT_HAND_CARD;
    const playableStamp = `${gameState.currentPhase}|${gameState.currentEnergy}|${gameState.currentTurn}|${gameState.cardsPlayedThisTurn}|${gameState.swingByCharges}|${gameState.handCards.length}|${gameState.ownedSkills.length}|${gameState.isTutorialMode}|${gameState.selectedCard?.uuid || ''}`;
    const recalcPlayable = playableStamp !== lastPlayableStamp;
    if (recalcPlayable) lastPlayableStamp = playableStamp;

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
        const isDuplicate = isHandTarget && gameState.selectedHandAction?.mode === 'clone';
        const hoverMode = isHandTarget ? (isDuplicate ? 'hover_dup' : 'hover_kill') : (isDisc ? 'hover_disc' : 'hover');

        c.scale.lerp(isSelectLike ? SC_112 : SC_125, 0.2);
        c.position.y = THREE.MathUtils.lerp(c.position.y, bp.y + (isSelectLike ? 3.0 : 3.55), 0.2);
        c.position.z = THREE.MathUtils.lerp(c.position.z, max(bp.z + 2.2, 3.2), 0.2);
        c.rotation.x = THREE.MathUtils.lerp(c.rotation.x, isSelectLike ? -0.12 : -0.18, 0.2);
        if (abs(c.material.color.r - CARD_BRIGHTNESS) > 0.002) {
          c.material.color.setScalar(c.material.color.r + (CARD_BRIGHTNESS - c.material.color.r) * 0.2);
        }
        if (u._lastVisualMode !== hoverMode) {
          u._lastVisualMode = hoverMode;
          c.renderOrder = 999;
          u.highlight.scale.copy(SC_10);
          u.highlight.material.opacity = 0.95;
          if (isHandTarget) {
            u.highlight.material.color.setHex(isDuplicate ? 0x2ee59d : 0xff3333);
            u.innerGlow.material.color.setHex(isDuplicate ? 0x2ee59d : 0xff0000);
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
        const targetB = playable ? CARD_BRIGHTNESS : 0.45;
        if (abs(c.scale.x - 1) > 0.001) c.scale.lerp(SC_10, 0.2);
        if (abs(c.position.y - bp.y) > 0.001) c.position.y = THREE.MathUtils.lerp(c.position.y, bp.y, 0.2);
        if (abs(c.position.z - bp.z) > 0.001) c.position.z = THREE.MathUtils.lerp(c.position.z, bp.z, 0.2);
        if (abs(c.rotation.x) > 0.001) c.rotation.x = THREE.MathUtils.lerp(c.rotation.x, 0, 0.2);
        if (abs(c.material.color.r - targetB) > 0.002) {
          c.material.color.setScalar(c.material.color.r + (targetB - c.material.color.r) * 0.2);
        }
        if (u._lastVisualMode !== 'idle') {
          u._lastVisualMode = 'idle';
          c.renderOrder = u.baseRenderOrder ?? 0;
          u.highlight.material.opacity = u.innerGlow.material.opacity = 0.0;
        }
      }
    });
  }
  if (gameState.active3dKw) update3dKwTooltipPosition();
  renderer.clear();
  if (liteActive) {
    renderer.render(scene, camera);
  } else {
    composer.render();
  }
  renderer.clearDepth();
  if (!isTitle) renderer.render(uiScene, uiCamera);
}
