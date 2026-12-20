import {
  sRnd,
} from './prng.js';
import {
  playSE,
  playSelectSound,
  playErrorSound,
  playBgm,
  preloadBgm,
  playCreditCountUpSound,
  playSkillAcquireSound,
} from './audio.js';
import { MapCore } from './map-core.js';
import {
  loadProfileFromStorage,
  getAvailableCardPool,
  getAvailableSkillPool,
  aggregateSupportEffects,
} from './save-profile.js';
import {
  MAX_SKILLS,
  PHASE,
  gameState,
  createDeckEntry,
  normalizeDeckEntries,
} from './state.js';
import {
  EVENT_MASTER,
  CARD_MASTER,
  SKILL_MASTER,
  DANGER_RANK_CONFIG,
  BOSS_SPECIAL_RULES_POOL,
  SHOP_CARD_PRICE,
  SHOP_SKILL_PRICE,
  SHOP_REMOVE_PRICE,
  REST_BASE_HEAL_RATE,
  getCardById,
  isStatusCard,
  formatXpMultiplier,
  compareCardsBySortOrder,
} from './masters.js';
import {
  selectStageIdForNode,
  getSkillCount,
  createCardInstance,
} from './battle-rules.js';
import {
  updateCreditsUI,
  animateCreditsCountUp,
  flashSkillHUD,
  updateSkillHUD,
  updateDeckUI,
  updateHPUI,
  drawShopLineup,
  buildCardDecoSvg,
  buildRingEmblemSvg,
  drawRandomSkillChoices,
  openSkillDraftModal,
  openSkillReplaceModal,
  openSkillRemoveModal,
  openDeckCardRemoveModal,
  executeRestRestore,
  formatEffectHtml,
  getRarityLabel,
  createModalCardElement,
  healHP,
  damageHP,
  openCardRewardSequence,
  openCardSelectModal,
  drawRandomCardChoices,
  showEuclidMessage,
  hideEuclidCommBox,
  playCenterAcquireCardsEffect,
  playCenterAcquireSkillEffect,
  triggerCardAcquireOrb,
  triggerSkillAcquireOrb,
  getIconSVG,
  isAnySelectModalOpen,
  isClearRewardModalFlowOpen,
  syncHeaderMapPeekButton,
  hideKwTooltip,
  suspendEuclidForMapPeek,
  restoreEuclidAfterMapPeek,
  triggerPlayGuideEvents,
} from './ui-overlays.js';
import {
  startEventBackground,
  stopEventBackground,
} from './event-bg.js';
import {
  startRestBackground,
  stopRestBackground,
} from './rest-bg.js';

const $ = id => document.getElementById(id), M = Math, max = M.max;
const setDisp = (id, val) => {
  const el = $(id);
  if (el) el.style.display = val;
};

const mapHooks = {
  clearBoardMeshes: () => {},
  clearHandCards: () => {},
  resetTargetingUI: () => {},
  scheduleStageTimer: (fn, delay) => setTimeout(fn, delay),
  loadStage: () => {},
  startLastNodeBattle: () => {},
  applySkillImmediateOnGain: () => {},
  onMapNodeCompleted: () => {},
  persistCurrentRunSnapshot: () => {},
  onEncounter: () => {},
  onPick: () => {},
};

export function bindMapScreenHooks(hooks) {
  Object.assign(mapHooks, hooks);
}

export class WhiteParticleBackground {
  constructor(canvas, viewport) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.viewport = viewport;
    this.particles = [];
    this.count = 95;
    this.lastScrollTop = 0;
    this.lastScrollLeft = 0;
    this.animId = null;
    this.resize();
    this.initParticles();
    window.addEventListener('resize', () => this.resize());
    this.start();
  }
  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = window.devicePixelRatio || 1;
    this.width = parent.clientWidth || window.innerWidth;
    this.height = parent.clientHeight || window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  initParticles() {
    this.particles = [];
    for (let i = 0; i < this.count; i++) {
      this.particles.push(this._createParticle(true));
    }
  }
  _createParticle(randomY = false) {
    const depth = 0.25 + Math.random() * 0.75;
    return {
      x: Math.random() * (this.width || 1200),
      y: randomY ? Math.random() * (this.height || 800) : (this.height || 800) + 12,
      radius: (0.9 + Math.random() * 2.2) * depth,
      vy: - (0.18 + Math.random() * 0.55) * depth,
      vxBase: (Math.random() - 0.5) * 0.25 * depth,
      swayAmp: (0.25 + Math.random() * 0.55) * depth,
      swaySpeed: 0.008 + Math.random() * 0.016,
      phase: Math.random() * Math.PI * 2,
      alphaBase: (0.22 + Math.random() * 0.58) * depth,
      twinkleSpeed: 0.015 + Math.random() * 0.03,
      twinklePhase: Math.random() * Math.PI * 2,
      depth
    };
  }
  start() {
    const tick = () => {
      if (gameState.isMapMode || gameState.isMapPeekOpen) this.updateAndDraw();
      this.animId = requestAnimationFrame(tick);
    };
    this.animId = requestAnimationFrame(tick);
  }
  updateAndDraw() {
    const ctx = this.ctx;
    if (!this.width || !this.height) this.resize();
    ctx.clearRect(0, 0, this.width, this.height);
    const curScrollTop = this.viewport ? this.viewport.scrollTop : 0;
    const curScrollLeft = this.viewport ? this.viewport.scrollLeft : 0;
    const dScrollY = curScrollTop - this.lastScrollTop;
    const dScrollX = curScrollLeft - this.lastScrollLeft;
    this.lastScrollTop = curScrollTop;
    this.lastScrollLeft = curScrollLeft;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.phase += p.swaySpeed;
      p.twinklePhase += p.twinkleSpeed;
      p.x += p.vxBase + Math.sin(p.phase) * p.swayAmp - dScrollX * 0.25 * p.depth;
      p.y += p.vy - dScrollY * 0.25 * p.depth;
      if (p.y < -16) {
        p.y = this.height + 12;
        p.x = Math.random() * this.width;
      } else if (p.y > this.height + 16) {
        p.y = -12;
        p.x = Math.random() * this.width;
      }
      if (p.x < -16) p.x = this.width + 12;
      else if (p.x > this.width + 16) p.x = -12;
      const alpha = Math.max(0.05, Math.min(0.95, p.alphaBase * (0.65 + 0.35 * Math.sin(p.twinklePhase))));
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * 3.2);
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(235, 248, 255, ${(alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha * 1.25).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

 export class BlackHoleVortexEffect {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cx = 0;
    this.cy = 0;
    this.tiltAngle = -0.14;
    this.perspectiveRatio = 0.36;
    this.fov = 520;
    this.maxRadius = 330;
    this.eventHorizonRadius = 56;
    this.particles = [];
    this.particleCount = 300;
    this.time = 0;
    this.animId = null;
    this._initParticles();
    this.start();
  }
  setTarget(cx, cy, canvasWidth, canvasHeight) {
    const dpr = window.devicePixelRatio || 1;
    this.cx = cx;
    this.cy = cy;
    this.canvasWidth = canvasWidth;
    this.canvasHeight = Math.min(canvasHeight, Math.max(520, cy + 320));
    this.canvas.style.width = `${this.canvasWidth}px`;
    this.canvas.style.height = `${this.canvasHeight}px`;
    this.canvas.width = Math.floor(this.canvasWidth * dpr);
    this.canvas.height = Math.floor(this.canvasHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  _initParticles() {
    this.particles = [];
    const palette = [
      { r: 255, g: 145, b: 10 },
      { r: 255, g: 205, b: 85 },
      { r: 185, g: 90, b: 255 },
      { r: 255, g: 55, b: 135 },
      { r: 255, g: 248, b: 230 }
    ];
    for (let i = 0; i < this.particleCount; i++) {
      const dist = this.eventHorizonRadius * 0.92 + Math.pow(Math.random(), 0.78) * (this.maxRadius - this.eventHorizonRadius);
      const color = palette[Math.floor(Math.random() * palette.length)];
      this.particles.push({
        angle: Math.random() * Math.PI * 2,
        radius: dist,
        yOffset: (Math.random() - 0.5) * 12,
        baseSize: 1.0 + Math.random() * 2.1,
        speedFactor: 0.8 + Math.random() * 0.55,
        inwardSpeed: 0.22 + Math.random() * 0.42,
        color,
        alpha: 0.4 + Math.random() * 0.6,
        trailLen: 0.16 + Math.random() * 0.25
      });
    }
  }
  _projectDiskPoint(r, angle, yOff = 0) {
    const lx = Math.cos(angle) * r;
    const lz = Math.sin(angle) * r;
    const depth = this.fov / (this.fov + lz * 0.58);
    const sx = lx * depth;
    const sy = (lz * this.perspectiveRatio + yOff) * depth;
    return { sx, sy, lz, depth };
  }
  start() {
    const loop = () => {
      if (gameState.isMapMode || gameState.isMapPeekOpen) this.render();
      this.animId = requestAnimationFrame(loop);
    };
    this.animId = requestAnimationFrame(loop);
  }
  render() {
    const ctx = this.ctx;
    if (!this.canvasWidth || !this.canvasHeight) return;
    this.time += 0.016;
    ctx.clearRect(0, 0, this.canvasWidth, this.canvasHeight);
    ctx.save();
    ctx.translate(this.cx, this.cy);
    ctx.rotate(this.tiltAngle);
    ctx.save();
    ctx.scale(1, this.perspectiveRatio * 1.15);
    const diskHalo = ctx.createRadialGradient(0, 0, this.eventHorizonRadius * 0.8, 0, 0, this.maxRadius * 1.12);
    diskHalo.addColorStop(0.0, 'rgba(0, 0, 0, 0.95)');
    diskHalo.addColorStop(0.24, 'rgba(40, 12, 65, 0.72)');
    diskHalo.addColorStop(0.48, 'rgba(255, 136, 0, 0.22)');
    diskHalo.addColorStop(0.75, 'rgba(180, 85, 255, 0.12)');
    diskHalo.addColorStop(1.0, 'rgba(6, 9, 19, 0)');
    ctx.fillStyle = diskHalo;
    ctx.beginPath();
    ctx.arc(0, 0, this.maxRadius * 1.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const backParticles = [];
    const frontParticles = [];
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const normalizedR = Math.max(0.18, p.radius / this.maxRadius);
      const angularVel = (0.015 / Math.pow(normalizedR, 1.12)) * p.speedFactor;
      p.angle += angularVel;
      p.radius -= p.inwardSpeed * (1.25 - normalizedR * 0.5);
      if (p.radius <= this.eventHorizonRadius * 0.9) {
        p.radius = this.maxRadius * (0.88 + Math.random() * 0.16);
        p.angle = Math.random() * Math.PI * 2;
      }
      const edgeFade = Math.min(1, (this.maxRadius - p.radius) / 60, (p.radius - this.eventHorizonRadius * 0.88) / 20);
      if (edgeFade <= 0.01) continue;
      const head = this._projectDiskPoint(p.radius, p.angle, p.yOffset);
      const tailAngle = p.angle - p.trailLen * (1.35 - normalizedR * 0.65);
      const tail = this._projectDiskPoint(p.radius + 2.2, tailAngle, p.yOffset);
      const beaming = 0.82 + 0.32 * Math.max(0, -Math.sin(p.angle));
      const item = {
        p,
        head,
        tail,
        normalizedR,
        alpha: Math.min(1, p.alpha * edgeFade * beaming)
      };
      if (head.lz < 0) backParticles.push(item);
      else frontParticles.push(item);
    }
    this._drawParticleBatch(ctx, backParticles);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const pulse = 1 + 0.025 * Math.sin(this.time * 3.0);
    const coreR = this.eventHorizonRadius * pulse;
    const bhGrad = ctx.createRadialGradient(0, 0, coreR * 0.62, 0, 0, coreR * 1.12);
    bhGrad.addColorStop(0.0, '#010206');
    bhGrad.addColorStop(0.84, '#03050c');
    bhGrad.addColorStop(0.95, 'rgba(255, 150, 30, 0.82)');
    bhGrad.addColorStop(1.0, 'rgba(255, 136, 0, 0)');
    ctx.fillStyle = bhGrad;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 1.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 195, 95, 0.72)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    this._drawParticleBatch(ctx, frontParticles);
    ctx.restore();
  }
  _drawParticleBatch(ctx, items) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < items.length; i++) {
      const {
        p,
        head,
        tail,
        normalizedR,
        alpha
      }
      = items[i];
      const size = p.baseSize * head.depth * (1.25 - normalizedR * 0.35);
      ctx.strokeStyle = `rgba(${p.color.r}, ${p.color.g}, ${p.color.b}, ${(alpha * 0.58).toFixed(3)})`;
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(tail.sx, tail.sy);
      ctx.lineTo(head.sx, head.sy);
      ctx.stroke();
      ctx.fillStyle = `rgba(${p.color.r}, ${p.color.g}, ${p.color.b}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(head.sx, head.sy, size * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

 export const MAP_NODE_META = {
  normal: {
    label: 'NORMAL',
    jp: 'ノーマル',
    icon: '◆',
    svgType: 'diamond',
    color: '#00f0ff',
    bg: '#092238'
  },
  hard: {
    label: 'HARD',
    jp: 'ハード',
    icon: '⬟',
    svgType: 'pentagon',
    color: '#ff2a7a',
    bg: '#330c22'
  },
  event: {
    label: 'EVENT',
    jp: 'イベント',
    icon: '？',
    svgType: 'question',
    color: '#b455ff',
    bg: '#22103b'
  },
  rest: {
    label: 'SAFE',
    jp: 'セーフゾーン',
    icon: '✚',
    svgType: 'cross',
    color: '#00e68a',
    bg: '#092e22'
  },
  shop: {
    label: 'SHOP',
    jp: 'ショップ',
    icon: '◈',
    svgType: 'shop',
    color: '#ffbe2e',
    bg: '#332508'
  },
  boss: {
    label: 'LAST',
    jp: 'ラスト',
    icon: '★',
    svgType: 'star',
    color: '#ff8800',
    bg: '#3b1906'
  }
};

function appendMapNodeVectorIcon(parentSvgGroup, cx, cy, svgType, fillColor, scale = 1) {
  const ns = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(ns, 'g');
  g.setAttribute('transform', `translate(${cx.toFixed(1)}, ${(cy - 6 * scale).toFixed(1)}) scale(${scale.toFixed(3)})`);
  g.setAttribute('pointer-events', 'none');

  const addEl = (tag, attrs) => {
    const el = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    g.appendChild(el);
    return el;
  };

  switch (svgType) {
    case 'diamond':
      addEl('polygon', { points: '0,-10 9,0 0,10 -9,0', fill: fillColor });
      break;
    case 'pentagon':
      addEl('polygon', { points: '0,-10 9.5,-3 6,8.5 -6,8.5 -9.5,-3', fill: fillColor });
      break;
    case 'question':
      addEl('path', {
        d: 'M-4,-5.5 A4.5,4.5 0 1,1 3.5,-2 C2,-0.5 0,0.5 0,3',
        fill: 'none',
        stroke: fillColor,
        'stroke-width': '2.6',
        'stroke-linecap': 'round',
      });
      addEl('circle', { cx: '0', cy: '7.5', r: '1.7', fill: fillColor });
      break;
    case 'cross':
      addEl('path', {
        d: 'M-2.6,-8.5 H2.6 V-2.6 H8.5 V2.6 H2.6 V8.5 H-2.6 V2.6 H-8.5 V-2.6 H-2.6 Z',
        fill: fillColor,
      });
      break;
    case 'shop':
      addEl('polygon', {
        points: '0,-10 9.5,0 0,10 -9.5,0',
        fill: 'none',
        stroke: fillColor,
        'stroke-width': '2.2',
      });
      addEl('polygon', { points: '0,-4.5 4.5,0 0,4.5 -4.5,0', fill: fillColor });
      break;
    case 'star':
      addEl('polygon', {
        points: '0,-11 3.1,-3.8 10.8,-3.2 4.9,1.8 6.7,9.4 0,5.3 -6.7,9.4 -4.9,1.8 -10.8,-3.2 -3.1,-3.8',
        fill: fillColor,
      });
      break;
    default:
      addEl('circle', { cx: '0', cy: '0', r: '6', fill: fillColor });
      break;
  }
  parentSvgGroup.appendChild(g);
}
export const MAP_LAYOUT = {
  floorHeight: 196,
  laneSpacing: 210,
  hexRadius: 46,
  paddingLeft: 180,
  paddingRight: 180,
  paddingTop: 220,
  paddingBottom: 150
};

/**
 * ビューポート幅（Chromebook 1366px や表示倍率拡大時を含む）に合わせて
 * 横スクロールが発生しないよう横幅・レーン間隔・左右余白を動的スケーリングする
 */
export function getDynamicMapLayout() {
  const maxLane = 5;
  const baseTotalWidth = maxLane * MAP_LAYOUT.laneSpacing + MAP_LAYOUT.paddingLeft + MAP_LAYOUT.paddingRight;
  const viewport = $('map-viewport');
  const rawViewportWidth = (viewport && viewport.clientWidth > 0)
    ? viewport.clientWidth
    : Math.max(320, (window.innerWidth || baseTotalWidth) - 12);

  if (rawViewportWidth >= baseTotalWidth) {
    return {
      ...MAP_LAYOUT,
      maxLane,
      scale: 1,
      totalWidth: baseTotalWidth
    };
  }

  const scale = rawViewportWidth / baseTotalWidth;
  const laneSpacing = MAP_LAYOUT.laneSpacing * scale;
  const paddingLeft = MAP_LAYOUT.paddingLeft * scale;
  const paddingRight = MAP_LAYOUT.paddingRight * scale;
  const hexRadius = Math.max(24, Math.min(MAP_LAYOUT.hexRadius, Math.floor(laneSpacing * 0.25)));

  return {
    floorHeight: MAP_LAYOUT.floorHeight,
    laneSpacing,
    hexRadius,
    paddingLeft,
    paddingRight,
    paddingTop: MAP_LAYOUT.paddingTop,
    paddingBottom: MAP_LAYOUT.paddingBottom,
    maxLane,
    scale,
    totalWidth: rawViewportWidth
  };
}

export const mapCore = new MapCore({
  totalFloors: 18,
  maxNodesPerFloor: 4,
  minHardFloor: 4,
  maxHardPerRoute: 4,
  maxFreeShopPerRoute: 2,
  maxFreeRestPerRoute: 3
});

export function restoreMapFromSerializedData(savedMap) {
  if (!savedMap || !Array.isArray(savedMap.floors) || savedMap.floors.length === 0) return false;
  if (typeof mapCore.restoreFromSerialized === 'function') {
    mapCore.restoreFromSerialized(savedMap);
    return true;
  }
  mapCore.seed = savedMap.seed ?? mapCore.seed;
  mapCore.totalFloors = savedMap.totalFloors ?? 18;
  mapCore.currentFloor = savedMap.currentFloor ?? 1;
  mapCore.currentNodeId = savedMap.currentNodeId ?? null;
  mapCore.floors = savedMap.floors;
  mapCore.nodeMap = new Map();
  for (const floorNodes of mapCore.floors) {
    for (const node of floorNodes) {
      mapCore.nodeMap.set(node.id, node);
    }
  }
  const completedIds = Array.isArray(savedMap.completedNodeIds) ? savedMap.completedNodeIds : [];
  const visitedIds = Array.isArray(savedMap.visitedNodeIds) ? savedMap.visitedNodeIds : completedIds;
  mapCore.completedNodeIds = new Set(completedIds);
  mapCore.visitedNodeIds = new Set(visitedIds);
  if (mapCore.currentNodeId) {
    mapCore.visitedNodeIds.add(mapCore.currentNodeId);
  }
  return true;
}
export function initMapSystemIfNeeded() {
  const bgCanvas = $('map-bg-particle-canvas');
  if (!gameState.mapBgParticles && bgCanvas) {
    gameState.mapBgParticles = new WhiteParticleBackground(bgCanvas, $('map-viewport'));
  } else if (!bgCanvas) {
    console.warn('map-bg-particle-canvas が見つかりません');
  }
  const bhCanvas = $('map-blackhole-canvas');
  if (!gameState.mapBlackHoleVortex && bhCanvas) {
    gameState.mapBlackHoleVortex = new BlackHoleVortexEffect(bhCanvas);
  } else if (!bhCanvas) {
    console.warn('map-blackhole-canvas が見つかりません');
  }
}

export function setBattleHudVisible(visible) {
  setDisp('system-menu-wrapper', 'flex');
  setDisp('turn-display', visible ? 'block' : 'none');
  setDisp('discard-view-btn', visible ? 'inline-flex' : 'none');
  setDisp('btn-sys-retry', visible ? 'flex' : 'none');
  setDisp('btn-sys-suspend', gameState.isTutorialMode ? 'none' : 'flex');
  setDisp('side-buttons', visible ? 'flex' : 'none');
  setDisp('energy-hud', visible ? 'flex' : 'none');
  setDisp('pass-btn', visible ? 'flex' : 'none');
  if (!visible) {
    hideEuclidCommBox();
    setDisp('action-ui', 'none');
    setDisp('translate-dist-hud', 'none');
    setDisp('boss-hud', 'none');
    setDisp('hard-rules-hud', 'none');
  }
  updateDeckUI();
  syncHeaderMapPeekButton();
}

export function showMapScreen(instantScroll = false) {
  playBgm('map');
  preloadBgm('battle_normal');
  preloadBgm('battle_hard');
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.activeShopState = null;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('title-screen', 'none');
  setDisp('clear-screen', 'none');
  setDisp('shop-screen', 'none');
  setDisp('rest-screen', 'none');
  stopRestBackground();
  setDisp('event-screen', 'none');
  stopEventBackground();
  gameState.mapPendingNodeId = null;
  setDisp('ui-layer', 'flex');
  mapHooks.clearBoardMeshes();
  mapHooks.clearHandCards();
  mapHooks.resetTargetingUI();
  setBattleHudVisible(false);
  setDisp('map-screen', 'flex');
  setDisp('skill-hud', 'flex');
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  updateSkillHUD();
  updateHPUI();
  updateCreditsUI();
  updateDeckUI();
  renderMapScreen();
  setTimeout(() => {
    renderMapScreen();
    scrollToMapActiveFloor(instantScroll);
  }, 30);
  syncHeaderMapPeekButton();
  triggerPlayGuideEvents('on_first_map');
  showEuclidMessage('map_navigate', {}, { duration: 5000, layout: 'meta' });
}

export function completeCurrentMapNodeAndReturn() {
  if (gameState.isReturningToMap) return;
  gameState.isReturningToMap = true;
  try {
    if (gameState.currentMapNodeId) {
      const completedId = gameState.currentMapNodeId;
      mapCore.selectAndCompleteNode(completedId);
      gameState.mapShockwaveNodeId = completedId;
      gameState.currentMapNodeId = null;
    }
    gameState.activeEventState = null;
    showMapScreen(false);
    if (typeof mapHooks.onMapNodeCompleted === 'function') {
      mapHooks.onMapNodeCompleted();
    }
  } finally {
    gameState.isReturningToMap = false;
  }
  // [P1-20] 中断セーブは「帰還処理中フラグ（isReturningToMap）を降ろした後」に行う。
  // 一時フラグを含んだ状態で保存・復元されて操作不能になる事態を避ける。
  try {
    mapHooks.persistCurrentRunSnapshot?.();
  } catch (err) {
    console.warn('中断セーブに失敗しました:', err);
  }
}

/**
 * マップ画面に紐づく一時フラグを初期化する（中断セーブ復元・タイトル復帰時に使用）。
 * タイマー破棄によって mapPendingNodeId 等が残留すると、ノード選択が永久に無効化されるため。
 */
export function resetMapTransientState() {
  closeMapPeekOverlay({ silent: true });
  gameState.isReturningToMap = false;
  gameState.mapPendingNodeId = null;
  gameState.mapShockwaveNodeId = null;
  gameState.activeShopState = null;
  gameState.activeRestState = null;
  gameState.pendingRestSkillIds = null;
  gameState.activeEventState = null;
}

export function getMapNodeCoords(node, layout = getDynamicMapLayout()) {
  const totalFloors = mapCore.totalFloors;
  const totalHeight = (totalFloors - 1) * layout.floorHeight + layout.paddingTop + layout.paddingBottom;
  const x = layout.paddingLeft + node.lane * layout.laneSpacing;
  const y = totalHeight - layout.paddingBottom - (node.floor - 1) * layout.floorHeight;
  return {
    x,
    y,
    totalWidth: layout.totalWidth,
    totalHeight
  };
}

export function createMapHexPoints(cx, cy, r) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 2;
    const px = cx + r * Math.cos(angle);
    const py = cy + r * Math.sin(angle);
    pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
  }
  return pts.join(' ');
}

export function triggerMapShockwaveAtNode(nodeId) {
  const svg = $('map-svg');
  const node = mapCore.nodeMap.get(nodeId);
  if (!svg || !node) return;
  const layout = getDynamicMapLayout();
  const { x, y } = getMapNodeCoords(node, layout);
  const meta = MAP_NODE_META[node.type];
  const wave = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
  wave.setAttribute('points', createMapHexPoints(x, y, layout.hexRadius));
  wave.setAttribute('class', 'select-shockwave');
  wave.setAttribute('stroke', meta.color);
  wave.setAttribute('style', `filter: drop-shadow(0 0 18px ${meta.color});`);
  svg.appendChild(wave);
  setTimeout(() => wave.remove(), 700);
}

export function renderMapScreen() {
  const svg = $('map-svg');
  const wrap = $('map-canvas-wrap');
  if (!svg || !wrap || !mapCore.floors.length) return;
  svg.innerHTML = '';
  const oldBossBadges = $('map-boss-rule-badges');
  if (oldBossBadges) oldBossBadges.remove();
  const layout = getDynamicMapLayout();
  const sampleCoord = getMapNodeCoords(mapCore.floors[0][0], layout);
  const width = sampleCoord.totalWidth;
  const height = sampleCoord.totalHeight;
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  wrap.style.width = `${width}px`;
  wrap.style.height = `${height}px`;
  wrap.style.setProperty('--map-node-scale', (layout.hexRadius / MAP_LAYOUT.hexRadius).toFixed(3));
  const bossNode = mapCore.floors[mapCore.totalFloors - 1][0];
  const bossCoord = getMapNodeCoords(bossNode, layout);
  if (gameState.mapBlackHoleVortex) {
    gameState.mapBlackHoleVortex.setTarget(bossCoord.x, bossCoord.y, width, height);
  }
  const availableIds = mapCore.getAvailableNodeIds();
  const currentNode = mapCore.currentNodeId ? mapCore.nodeMap.get(mapCore.currentNodeId) : null;
  const activeFloor = currentNode ? Math.min(mapCore.totalFloors, currentNode.floor + 1) : 1;
  const peekBtn = $('btn-map-peek-boss');
  if (peekBtn) peekBtn.innerText = `${mapCore.totalFloors}F ラスト確認`;
  if (!gameState.isMapPeekOpen) {
    $('stage-display').innerText = `${activeFloor}F`;
  }
  const reachableFutureIds = new Set(availableIds);
  const queue = [...availableIds];
  while (queue.length > 0) {
    const id = queue.shift();
    const n = mapCore.nodeMap.get(id);
    if (!n) continue;
    for (const nid of n.nextIds) {
      if (!reachableFutureIds.has(nid)) {
        reachableFutureIds.add(nid);
        queue.push(nid);
      }
    }
  }
  const bandMarginX = Math.max(12, Math.round(36 * layout.scale));
  const floorLabelX = Math.max(24, Math.round(76 * layout.scale));
  const bandGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  for (let f = 1; f <= mapCore.totalFloors; f++) {
    const y = height - layout.paddingBottom - (f - 1) * layout.floorHeight;
    const bandH = layout.floorHeight * 0.78;
    const isNextFloor = (f === activeFloor);
    const isCurrentFloor = (currentNode && f === currentNode.floor);
    const isBossFloor = (f === mapCore.totalFloors);
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', bandMarginX);
    rect.setAttribute('y', y - bandH / 2);
    rect.setAttribute('width', Math.max(120, width - bandMarginX * 2));
    rect.setAttribute('height', bandH);
    rect.setAttribute('rx', 16);
    rect.setAttribute('fill', isBossFloor ? 'rgba(255, 136, 0, 0.025)' : (isNextFloor ? 'rgba(0, 240, 255, 0.065)' : (isCurrentFloor ? 'rgba(180, 85, 255, 0.05)' : 'rgba(255,255,255,0.015)')));
    rect.setAttribute('stroke', isBossFloor ? 'rgba(255, 136, 0, 0.25)' : (isNextFloor ? 'rgba(0, 240, 255, 0.35)' : 'rgba(255,255,255,0.05)'));
    rect.setAttribute('stroke-width', (isNextFloor || isBossFloor) ? '2' : '1');
    bandGroup.appendChild(rect);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', floorLabelX);
    label.setAttribute('y', y + 6);
    label.setAttribute('class', `floor-label ${isNextFloor ? 'floor-label-active' : ''}`);
    if (isBossFloor) label.setAttribute('fill', '#ff9d2e');
    label.textContent = `${f}F`;
    bandGroup.appendChild(label);
  }
  svg.appendChild(bandGroup);

  const rawBossRules = Array.isArray(gameState.runBossRules) ? gameState.runBossRules : [];
  const resolvedBossRules = rawBossRules
    .map((r) => (typeof r === 'string' ? BOSS_SPECIAL_RULES_POOL.find((x) => x.id === r) : r))
    .filter(Boolean);
  if (resolvedBossRules.length > 0) {
    const bossFloorY = height - layout.paddingBottom - (mapCore.totalFloors - 1) * layout.floorHeight;
    const badgeLeft = Math.max(68, Math.round(132 * layout.scale));
    const maxBadgeAreaWidth = Math.max(140, bossCoord.x - badgeLeft - Math.round(84 * layout.scale));
    const badgeWrap = document.createElement('div');
    badgeWrap.id = 'map-boss-rule-badges';
    badgeWrap.style.top = `${bossFloorY}px`;
    badgeWrap.style.left = `${badgeLeft}px`;
    badgeWrap.style.maxWidth = `${maxBadgeAreaWidth}px`;
    for (const rule of resolvedBossRules) {
      const rankStr = rule['危険度ランク'] || '低';
      const dc = DANGER_RANK_CONFIG.find((d) => d.rank === rankStr);
      const hex = dc?.badgeHex || '#fbbf24';
      const multText = dc ? `XP倍率 ×${formatXpMultiplier(dc.bossMultiplier)}` : '';
      const tipTitle = `${rule['ルール名']}（危険度：${rankStr}）`;
      const tipDesc = `${rule['説明文']}${multText ? `\n[${multText}]` : ''}`;
      const chip = document.createElement('span');
      chip.className = 'map-boss-rule-badge boss-rule-chip';
      chip.tabIndex = 0;
      chip.dataset.tipTitle = tipTitle;
      chip.dataset.tipDesc = tipDesc;
      chip.style.borderColor = hex;
      chip.style.color = hex;
      chip.textContent = `${rule['ルール名']} (${rankStr})`;
      badgeWrap.appendChild(chip);
    }
    wrap.appendChild(badgeWrap);
  }
  const edgeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  for (const floorNodes of mapCore.floors) {
    for (const u of floorNodes) {
      const p1 = getMapNodeCoords(u, layout);
      for (const vid of u.nextIds) {
        const v = mapCore.nodeMap.get(vid);
        const p2 = getMapNodeCoords(v, layout);
        const dy = p1.y - p2.y;
        const pathData = `M ${p1.x} ${p1.y} C ${p1.x} ${p1.y - dy * 0.48}, ${p2.x} ${p2.y + dy * 0.48}, ${p2.x} ${p2.y}`;
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', pathData);
        const isVisitedEdge = mapCore.visitedNodeIds.has(u.id) && mapCore.visitedNodeIds.has(v.id);
        const isAvailableEdge = (currentNode && u.id === currentNode.id && availableIds.has(v.id));
        let cls = 'edge-line edge-future';
        if (isVisitedEdge) cls = 'edge-line edge-visited';
        else if (isAvailableEdge) cls = 'edge-line edge-available';
        path.setAttribute('class', cls);
        edgeGroup.appendChild(path);
      }
    }
  }
  svg.appendChild(edgeGroup);
  const nodeGroupLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const innerHexRadius = Math.max(12, layout.hexRadius - 8);
  const subLabelOffsetY = Math.round(24 * (layout.hexRadius / MAP_LAYOUT.hexRadius));
  for (const floorNodes of mapCore.floors) {
    for (const node of floorNodes) {
      const { x, y } = getMapNodeCoords(node, layout);
      const meta = MAP_NODE_META[node.type];
      const isAvailable = availableIds.has(node.id);
      const isVisited = mapCore.visitedNodeIds.has(node.id);
      const isCurrent = (mapCore.currentNodeId === node.id);
      const isPendingSelected = (gameState.mapPendingNodeId === node.id);
      const isReachable = reachableFutureIds.has(node.id);
      const isBoss = (node.type === 'boss');
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const classes = ['node-group'];
      if (isBoss) classes.push('boss-node');
      if (isAvailable) classes.push('available');
      else if (isVisited) classes.push('visited');
      else if (!isReachable && !isBoss) classes.push('unreachable');
      else if (!isBoss) classes.push('locked');
      if (isCurrent) classes.push('current-node');
      if (isPendingSelected) classes.push('selected-active');
      g.setAttribute('class', classes.join(' '));
      g.setAttribute('data-node-id', node.id);
      g.style.setProperty('--node-color', meta.color);
      if (isAvailable || isPendingSelected) {
        const pulse = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        pulse.setAttribute('points', createMapHexPoints(x, y, layout.hexRadius + 4));
        pulse.setAttribute('class', 'hex-pulse');
        pulse.setAttribute('stroke', isPendingSelected ? '#ffffff' : meta.color);
        g.appendChild(pulse);
      }
      const hex = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      hex.setAttribute('points', createMapHexPoints(x, y, layout.hexRadius));
      hex.setAttribute('class', 'hex-outer');
      hex.setAttribute('fill', (isVisited || isPendingSelected) ? meta.color : meta.bg);
      hex.setAttribute('stroke', (isCurrent || isPendingSelected) ? '#ffffff' : meta.color);
      hex.setAttribute('stroke-width', (isCurrent || isPendingSelected) ? '5.5' : (isAvailable || isBoss ? '4' : '2.5'));
      if (isBoss && !isVisited && !isPendingSelected) {
        hex.setAttribute('style', 'filter: drop-shadow(0 0 18px rgba(255, 136, 0, 0.85));');
      }
      g.appendChild(hex);
      const innerHex = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      innerHex.setAttribute('points', createMapHexPoints(x, y, innerHexRadius));
      innerHex.setAttribute('fill', 'none');
      innerHex.setAttribute('stroke', (isVisited || isPendingSelected) ? 'rgba(6,9,19,0.55)' : 'rgba(255,255,255,0.22)');
      innerHex.setAttribute('stroke-width', '1.8');
      g.appendChild(innerHex);
      const iconFill = (isVisited || isPendingSelected) ? '#060913' : meta.color;
      appendMapNodeVectorIcon(g, x, y, meta.svgType, iconFill, layout.hexRadius / MAP_LAYOUT.hexRadius);
      const subText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      subText.setAttribute('x', x);
      subText.setAttribute('y', y + subLabelOffsetY);
      subText.setAttribute('class', 'node-sublabel');
      subText.setAttribute('fill', (isVisited || isPendingSelected) ? '#060913' : '#d8e8ff');
      subText.textContent = meta.label;
      g.appendChild(subText);
      if (isAvailable && !gameState.isMapPeekOpen) {
        g.addEventListener('click', () => handleMapNodeEnter(node));
      }
      nodeGroupLayer.appendChild(g);
    }
  }
  svg.appendChild(nodeGroupLayer);
  if (gameState.mapShockwaveNodeId) {
    triggerMapShockwaveAtNode(gameState.mapShockwaveNodeId);
    gameState.mapShockwaveNodeId = null;
  }
}

export function scrollToMapFloor(floorNum, instant = false) {
  const viewport = $('map-viewport');
  if (!viewport || !mapCore.floors[floorNum - 1]) return;
  const targetNode = mapCore.floors[floorNum - 1][0];
  const { x, y } = getMapNodeCoords(targetNode);
  const top = Math.max(0, y - viewport.clientHeight * 0.5);
  const left = Math.max(0, x - viewport.clientWidth * 0.5);
  viewport.scrollTo({ top, left, behavior: instant ? 'auto' : 'smooth' });
}

export function scrollToMapActiveFloor(instant = false) {
  const viewport = $('map-viewport');
  if (!viewport || !mapCore.floors.length) return;
  const currentNode = mapCore.currentNodeId ? mapCore.nodeMap.get(mapCore.currentNodeId) : null;
  const targetFloor = currentNode ? Math.min(mapCore.totalFloors, currentNode.floor + 1) : 1;
  const targetNode = mapCore.floors[targetFloor - 1][0];
  const { x, y } = getMapNodeCoords(targetNode);
  const top = Math.max(0, y - viewport.clientHeight * 0.58);
  const left = Math.max(0, x - viewport.clientWidth * 0.5);
  viewport.scrollTo({ top, left, behavior: instant ? 'auto' : 'smooth' });
}

function applyShopDiscount(price) {
  const basePrice = Math.max(0, Number(price) || 0);
  if (gameState.isTutorialMode || !Array.isArray(gameState.activeUpgradeIds) || gameState.activeUpgradeIds.length === 0) {
    return basePrice;
  }
  const rate = Math.min(1, Math.max(0, Number(aggregateSupportEffects(gameState.activeUpgradeIds).shopDiscountRate) || 0));
  return rate > 0 ? Math.floor(basePrice * (1 - rate)) : basePrice;
}

const SHOP_COIN_SVG = `<svg class="shop-svg-icon is-btn-coin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="currentColor" fill-opacity="0.22"/><path d="M14.5 9.2a3.8 3.8 0 1 0 0 5.6"/></svg>`;
const SHOP_TRASH_SVG = `<svg class="shop-svg-icon is-service" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>`;
const SHOP_CARD_PURGE_SVG = `<svg class="shop-svg-icon is-service" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2" fill="currentColor" fill-opacity="0.16"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg>`;

function setShopStatusMessage(msg, isWarn = false) {
  const el = $('shop-status-msg');
  if (!el) return;
  el.innerText = msg;
  el.style.color = isWarn ? '#ff9ff3' : '#fde68a';
}

function recordShopCrSpent(amount) {
  const spent = Math.max(0, Math.floor(Number(amount) || 0));
  if (spent > 0 && !gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) >= 1) {
    gameState.runTotalShopCr = (gameState.runTotalShopCr || 0) + spent;
  }
}

export function renderShopScreen({ skipCredits = false, skipSkillHud = false } = {}) {
  if (!gameState.activeShopState) return;
  if (!skipCredits) updateCreditsUI();
  if (!skipSkillHud) updateSkillHUD();
  updateDeckUI();
  const cardGrid = $('shop-card-grid');
  if (cardGrid) {
    cardGrid.innerHTML = '';
    gameState.activeShopState.cards.forEach(item => {
      const card = item.card;
      const slot = document.createElement('div');
      const canBuy = !item.sold && gameState.playerCredits >= item.price;
      slot.className = 'shop-slot' + (item.sold ? ' sold-out' : (canBuy ? ' can-buy' : ' unaffordable'));
      const cardEl = createModalCardElement(card, false);
      slot.appendChild(cardEl);
      if (item.sold) {
        const soldTag = document.createElement('div');
        soldTag.className = 'shop-sold-badge';
        soldTag.innerText = 'SOLD OUT';
        slot.appendChild(soldTag);
      }
      const btn = document.createElement('button');
      btn.className = 'shop-price-btn' + (!item.sold && !canBuy ? ' unaffordable' : '');
      btn.disabled = item.sold;
      btn.innerHTML = item.sold ? '✓ SOLD OUT' : `${SHOP_COIN_SVG} ${item.price} C で購入`;
      const attemptBuyCard = () => {
        if (item.sold) return;
        if (gameState.playerCredits < item.price) {
          playErrorSound();
          setShopStatusMessage(`クレジットが不足しています（必要：${item.price} C / 所持：${gameState.playerCredits} C）`, true);
          return;
        }
        const prevCr = gameState.playerCredits;
        gameState.playerCredits -= item.price;
        recordShopCrSpent(item.price);
        gameState.persistentDeck.push(createDeckEntry(card.id, false));
        mapHooks.onPick?.({ cardIds: [card.id] });
        item.sold = true;
        setShopStatusMessage(`カード「${card['カード名']}」をデッキに加えました（-${item.price} C）`);
        triggerCardAcquireOrb(cardEl, card);
        renderShopScreen({ skipCredits: true });
        playCreditCountUpSound();
        animateCreditsCountUp(prevCr, gameState.playerCredits, 1000);
      };
      cardEl.onclick = attemptBuyCard;
      btn.onclick = attemptBuyCard;
      slot.appendChild(btn);
      cardGrid.appendChild(slot);
    });
  }
  const skillGrid = $('shop-skill-grid');
  if (skillGrid) {
    skillGrid.innerHTML = '';
    gameState.activeShopState.skills.forEach(item => {
      const sk = item.skill;
      const rar = sk['レアリティ'] || 'common';
      const rarColor = rar === 'rare' ? '#f1c40f' : rar === 'strange' ? '#c084fc' : '#74b9ff';
      const alreadyOwned = getSkillCount(sk.id);
      const isDisabled = item.sold || alreadyOwned;
      const canBuy = !isDisabled && gameState.playerCredits >= item.price;
      const slot = document.createElement('div');
      slot.className = 'shop-slot' + (isDisabled ? ' sold-out' : (canBuy ? ' can-buy' : ' unaffordable'));
      const cardEl = document.createElement('div');
      cardEl.className = `skill-card grid-card-bg rar-${rar}`;
      cardEl.innerHTML = `
                ${buildCardDecoSvg(rar, rarColor, true)}
                <div class="skill-card-content">
                    <div>
                        <div class="skill-card-head">
                            <span class="skill-card-no">SKILL</span>
                            <span class="pile-card-rar" style="color:${rarColor}">${getRarityLabel(rar)}</span>
                        </div>
                        <div class="skill-card-icon-wrap">
                            ${buildRingEmblemSvg(rar, rarColor, true)}
                            <div class="skill-card-icon" style="color:${rarColor}">✦</div>
                        </div>
                        <div class="skill-card-title">${sk['スキル名']}</div>
                    </div>
                    <div class="skill-card-desc"><div>${formatEffectHtml(sk['スキル効果'])}</div></div>
                </div>
            `;
      slot.appendChild(cardEl);
      if (isDisabled) {
        const soldTag = document.createElement('div');
        soldTag.className = 'shop-sold-badge';
        soldTag.innerText = item.sold ? 'SOLD OUT' : 'OWNED';
        slot.appendChild(soldTag);
      }
      const btn = document.createElement('button');
      btn.className = 'shop-price-btn' + (!isDisabled && !canBuy ? ' unaffordable' : '');
      btn.disabled = isDisabled;
      btn.innerHTML = item.sold ? '✓ SOLD OUT' : (alreadyOwned ? '✓ 所持済み' : `${SHOP_COIN_SVG} ${item.price} C で購入`);
      const attemptBuySkill = () => {
        if (isDisabled) return;
        if (gameState.playerCredits < item.price) {
          playErrorSound();
          setShopStatusMessage(`クレジットが不足しています（必要：${item.price} C / 所持：${gameState.playerCredits} C）`, true);
          return;
        }
        const skCopy = { ...sk };
        if (gameState.ownedSkills.length < MAX_SKILLS) {
          const prevCr = gameState.playerCredits;
          gameState.playerCredits -= item.price;
          recordShopCrSpent(item.price);
          gameState.ownedSkills.push(skCopy);
          mapHooks.onPick?.({ skillIds: [skCopy.id] });
          mapHooks.applySkillImmediateOnGain(skCopy, true);
          updateHPUI();
          item.sold = true;
          setShopStatusMessage(`スキル「${skCopy['スキル名']}」を獲得しました（-${item.price} C）`);
          triggerSkillAcquireOrb(cardEl, skCopy, () => {
            updateSkillHUD();
            flashSkillHUD(skCopy.id);
            playSkillAcquireSound();
          });
          renderShopScreen({ skipCredits: true, skipSkillHud: true });
          playCreditCountUpSound();
          animateCreditsCountUp(prevCr, gameState.playerCredits, 1000);
        } else {
          playSE('normal_10');
          openSkillReplaceModal(skCopy, (replaced) => {
            if (replaced) {
              const prevCr = gameState.playerCredits;
              gameState.playerCredits -= item.price;
              recordShopCrSpent(item.price);
              mapHooks.onPick?.({ skillIds: [skCopy.id] });
              item.sold = true;
              updateHPUI();
              setShopStatusMessage(`スキル「${skCopy['スキル名']}」に入れ替えました（-${item.price} C）`);
              renderShopScreen({ skipCredits: true });
              playCreditCountUpSound();
              animateCreditsCountUp(prevCr, gameState.playerCredits, 1000);
            } else {
              setShopStatusMessage(`スキル「${skCopy['スキル名']}」の購入をキャンセルしました`);
              renderShopScreen();
            }
          });
        }
      };
      cardEl.onclick = attemptBuySkill;
      btn.onclick = attemptBuySkill;
      slot.appendChild(btn);
      skillGrid.appendChild(slot);
    });
  }
  const serviceGrid = $('shop-service-grid');
  if (serviceGrid) {
    serviceGrid.innerHTML = '';
    const removePrice = applyShopDiscount(SHOP_REMOVE_PRICE);
    const canRemoveSkill = gameState.ownedSkills.length > 0 && gameState.playerCredits >= removePrice;
    const skService = document.createElement('div');
    skService.className = 'shop-service-card' + (canRemoveSkill ? ' can-buy' : '');
    skService.innerHTML = `
            <div>
                <div class="shop-service-top">
                    <div class="shop-service-title">${SHOP_TRASH_SVG} スキル削除</div>
                    <span class="shop-service-limit">回数無制限</span>
                </div>
                <p class="shop-service-desc">所持しているスキルを1つ選んで削除します（現在所持：${gameState.ownedSkills.length} / ${MAX_SKILLS} 個）。</p>
            </div>
        `;
    const skRemBtn = document.createElement('button');
    skRemBtn.className = 'shop-price-btn' + (!canRemoveSkill && gameState.ownedSkills.length > 0 ? ' unaffordable' : '');
    skRemBtn.disabled = gameState.ownedSkills.length === 0;
    skRemBtn.innerHTML = gameState.ownedSkills.length === 0 ? '削除できるスキルがありません' : `${SHOP_COIN_SVG} ${removePrice} C でスキル削除`;
    skRemBtn.onclick = () => {
      if (gameState.ownedSkills.length === 0) return;
      if (gameState.playerCredits < removePrice) {
        playErrorSound();
        setShopStatusMessage(`クレジットが不足しています（必要：${removePrice} C / 所持：${gameState.playerCredits} C）`, true);
        return;
      }
      playSE('normal_10');
      let skillRemoveCommitted = false;
      const commitSkillRemoveOnce = removedSk => {
        if (!removedSk || skillRemoveCommitted) return;
        skillRemoveCommitted = true;
        const prevCr = gameState.playerCredits;
        gameState.playerCredits -= removePrice;
        recordShopCrSpent(removePrice);
        setShopStatusMessage(`スキル「${removedSk['スキル名']}」を削除しました（-${removePrice} C）`);
        renderShopScreen({ skipCredits: true });
        playCreditCountUpSound();
        animateCreditsCountUp(prevCr, gameState.playerCredits, 1000);
      };
      openSkillRemoveModal(removedSk => {
        if (removedSk) {
          commitSkillRemoveOnce(removedSk);
        } else if (!skillRemoveCommitted) {
          setShopStatusMessage('スキル削除をキャンセルしました');
          renderShopScreen();
        }
      }, true, {
        onCommitted: commitSkillRemoveOnce,
      });
    };
    skService.appendChild(skRemBtn);
    serviceGrid.appendChild(skService);
    const cardRemoveSold = Boolean(gameState.activeShopState.cardRemoveSold);
    const canRemoveCard = !cardRemoveSold && gameState.persistentDeck.length > 1 && gameState.playerCredits >= removePrice;
    const cdService = document.createElement('div');
    cdService.className = 'shop-service-card' + (cardRemoveSold ? ' sold-out' : (canRemoveCard ? ' can-buy' : ''));
    cdService.innerHTML = `
            <div>
                <div class="shop-service-top">
                    <div class="shop-service-title">${SHOP_CARD_PURGE_SVG} カード削除</div>
                    <span class="shop-service-limit">1ショップ1回限定</span>
                </div>
                <p class="shop-service-desc">現在のデッキから不要なカードを1枚選んで永続的に削除します（現在デッキ：${gameState.persistentDeck.length} 枚）。</p>
            </div>
        `;
    if (cardRemoveSold) {
      const soldTag = document.createElement('div');
      soldTag.className = 'shop-sold-badge';
      soldTag.innerText = 'SOLD OUT';
      cdService.appendChild(soldTag);
    }
    const cdRemBtn = document.createElement('button');
    cdRemBtn.className = 'shop-price-btn' + (!cardRemoveSold && !canRemoveCard && gameState.persistentDeck.length > 1 ? ' unaffordable' : '');
    cdRemBtn.disabled = cardRemoveSold || gameState.persistentDeck.length <= 1;
    cdRemBtn.innerHTML = cardRemoveSold ? '✓ SOLD OUT' : (gameState.persistentDeck.length <= 1 ? 'デッキが1枚以下のため削除できません' : `${SHOP_COIN_SVG} ${removePrice} C でカード削除`);
    cdRemBtn.onclick = () => {
      if (cardRemoveSold || gameState.persistentDeck.length <= 1) return;
      if (gameState.playerCredits < removePrice) {
        playErrorSound();
        setShopStatusMessage(`クレジットが不足しています（必要：${removePrice} C / 所持：${gameState.playerCredits} C）`, true);
        return;
      }
      playSE('normal_10');
      let cardRemoveCommitted = false;
      const commitCardRemoveOnce = cardData => {
        if (!cardData || cardRemoveCommitted) return;
        cardRemoveCommitted = true;
        const prevCr = gameState.playerCredits;
        gameState.playerCredits -= removePrice;
        recordShopCrSpent(removePrice);
        gameState.activeShopState.cardRemoveSold = true;
        setShopStatusMessage(`カード「${cardData['カード名']}」をデッキから削除しました（-${removePrice} C）`);
        renderShopScreen({ skipCredits: true });
        playCreditCountUpSound();
        animateCreditsCountUp(prevCr, gameState.playerCredits, 1000);
      };
      openDeckCardRemoveModal({
        title: `カード削除（${removePrice} クレジット）`,
        sub: 'デッキから永続的に削除するカードを1枚選んでください（キャンセル可）',
        onCommitted: commitCardRemoveOnce,
        onCancel: () => {
          if (cardRemoveCommitted) return;
          setShopStatusMessage('カード削除をキャンセルしました');
          renderShopScreen();
        },
        onRemoved: commitCardRemoveOnce
      });
    };
    cdService.appendChild(cdRemBtn);
    serviceGrid.appendChild(cdService);
  }
}

export function openShopScreen(node) {
  playBgm('map');
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('map-screen', 'none');
  setDisp('rest-screen', 'none');
  stopRestBackground();
  setDisp('event-screen', 'none');
  stopEventBackground();
  setBattleHudVisible(false);
  setDisp('skill-hud', 'flex');
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  $('stage-display').innerText = `${node.floor}F - SHOP`;
  const lineup = drawShopLineup();
  mapHooks.onEncounter?.({
    cardIds: lineup.cards.map(c => c.id),
    skillIds: lineup.skills.map(s => s.id),
  });
  gameState.activeShopState = {
    floor: node.floor,
    cards: lineup.cards.map(card => ({
    card,
    price: applyShopDiscount(SHOP_CARD_PRICE[card['レアリティ']] || 30),
    sold: false })),
    skills: lineup.skills.map(skill => ({
    skill,
    price: applyShopDiscount(SHOP_SKILL_PRICE[skill['レアリティ']] || 50),
    sold: false })),
    cardRemoveSold: false
  };
  const titleEl = $('shop-screen-title-text') || $('shop-screen-title');
  if (titleEl) titleEl.innerText = `ショップ（${node.floor}F）`;
  const discountRate = !gameState.isTutorialMode && Array.isArray(gameState.activeUpgradeIds)
    ? Math.min(1, Math.max(0, Number(aggregateSupportEffects(gameState.activeUpgradeIds).shopDiscountRate) || 0))
    : 0;
  const discountNote = discountRate > 0 ? ` ／ 優待契約 ${Math.round(discountRate * 100)}% OFF 適用中` : '';
  setShopStatusMessage(`クレジットを消費してカード・スキルの購入や削除ができます（併用可）${discountNote}`);
  const scrollBody = $('shop-scroll-body');
  if (scrollBody) scrollBody.scrollTop = 0;
  renderShopScreen();
  setDisp('shop-screen', 'flex');
  syncHeaderMapPeekButton();
}

function setRestStatusMessage(msg, isWarn = false) {
  const el = $('rest-status-msg');
  if (!el) return;
  el.innerText = msg;
  el.style.color = isWarn ? '#ff9ff3' : '#a7f3d0';
}

function getRestOptionVectorIcon(optionId) {
  switch (optionId) {
    case 'restore':
      return `
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="rest-heal-grad" x1="4" y1="5" x2="28" y2="27" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#6ee7b7"/>
              <stop offset="100%" stop-color="#10b981"/>
            </linearGradient>
          </defs>
          <path d="M16 27.2S5.4 20.6 3.7 13.8C2.4 8.7 5.7 4.8 10.2 4.8c2.6 0 4.6 1.4 5.8 3.2 1.2-1.8 3.2-3.2 5.8-3.2 4.5 0 7.8 3.9 6.5 9-1.7 6.8-12.3 13.4-12.3 13.4Z" fill="url(#rest-heal-grad)" fill-opacity="0.22" stroke="url(#rest-heal-grad)" stroke-width="2" stroke-linejoin="round"/>
          <path d="M16 10.8v7.4M12.3 14.5h7.4" stroke="#a7f3d0" stroke-width="2.4" stroke-linecap="round"/>
          <circle cx="24.5" cy="7.5" r="1.3" fill="#6ee7b7"/>
        </svg>
      `;
    case 'skill_draft':
      return `
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="rest-skill-grad" x1="5" y1="4" x2="27" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#fef08a"/>
              <stop offset="100%" stop-color="#f59e0b"/>
            </linearGradient>
          </defs>
          <circle cx="16" cy="16" r="11.5" stroke="#fbbf24" stroke-opacity="0.32" stroke-width="1.4" stroke-dasharray="3 3"/>
          <path d="M16 4.5 18.8 13.2 27.5 16l-8.7 2.8L16 27.5l-2.8-8.7L4.5 16l8.7-2.8L16 4.5Z" fill="url(#rest-skill-grad)" fill-opacity="0.24" stroke="url(#rest-skill-grad)" stroke-width="2" stroke-linejoin="round"/>
          <path d="M25.2 5.2v3.6M23.4 7h3.6M6.8 22.8v2.8M5.4 24.2h2.8" stroke="#fde68a" stroke-width="1.8" stroke-linecap="round"/>
        </svg>
      `;
    case 'skill_remove':
      return `
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="rest-skrem-grad" x1="6" y1="6" x2="26" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#fda4af"/>
              <stop offset="100%" stop-color="#ef4444"/>
            </linearGradient>
          </defs>
          <path d="M7.5 10.5h17" stroke="url(#rest-skrem-grad)" stroke-width="2" stroke-linecap="round"/>
          <path d="M12.5 10.5V7.8a1.3 1.3 0 0 1 1.3-1.3h4.4a1.3 1.3 0 0 1 1.3 1.3v2.7" stroke="url(#rest-skrem-grad)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M9.5 10.5 10.6 25a2 2 0 0 0 2 1.8h6.8a2 2 0 0 0 2-1.8l1.1-14.5" fill="url(#rest-skrem-grad)" fill-opacity="0.18" stroke="url(#rest-skrem-grad)" stroke-width="2" stroke-linejoin="round"/>
          <path d="M16 14.5l1.1 2.7 2.8.9-2.8.9L16 21.8l-1.1-2.8-2.8-.9 2.8-.9 1.1-2.7Z" fill="#fecaca" fill-opacity="0.3" stroke="#fecaca" stroke-width="1.5" stroke-linejoin="round"/>
          <path d="M12 14.5l8 7.4" stroke="#fca5a5" stroke-width="1.9" stroke-linecap="round"/>
        </svg>
      `;
    case 'card_remove':
      return `
        <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="rest-cdrem-grad" x1="6" y1="4" x2="26" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#e9d5ff"/>
              <stop offset="100%" stop-color="#a855f7"/>
            </linearGradient>
          </defs>
          <rect x="8" y="4.8" width="14.5" height="20.4" rx="2.6" fill="url(#rest-cdrem-grad)" fill-opacity="0.18" stroke="url(#rest-cdrem-grad)" stroke-width="2"/>
          <path d="M12 10.5h6.5M12 14.5h4.5" stroke="#e9d5ff" stroke-width="1.7" stroke-linecap="round" stroke-opacity="0.7"/>
          <circle cx="22.2" cy="22.2" r="5.5" fill="#130f26" stroke="#c084fc" stroke-width="1.9"/>
          <path d="M20.2 20.2l4 4M24.2 20.2l-4 4" stroke="#f3e8ff" stroke-width="1.9" stroke-linecap="round"/>
        </svg>
      `;
    default:
      return '';
  }
}

export function renderRestScreen() {
  if (!gameState.activeRestState) return;
  updateHPUI();
  updateSkillHUD();
  updateDeckUI();
  const grid = $('rest-options-grid');
  if (!grid) return;
  grid.innerHTML = '';
  const used = gameState.activeRestState.used;
  const chosenId = gameState.activeRestState.chosenId;
  const hasMastery = getSkillCount(59);
  const ratio = hasMastery ? REST_BASE_HEAL_RATE + 0.2 : REST_BASE_HEAL_RATE;
  const basePct = Math.round(REST_BASE_HEAL_RATE * 100);
  const totalPct = Math.round(ratio * 100);
  const baseHeal = max(1, M.floor(gameState.maxHP * ratio));
  const totalHeal = baseHeal + (getSkillCount(12) ? getSkillCount(12) : 0);
  const options = [
    {
      id: 'restore',
      iconColor: '#2ed573',
      title: hasMastery ? `レストア（HP${totalPct}%回復＋カード3択）` : `レストア（最大HPの${basePct}%回復）`,
      desc: hasMastery
      ? `【レストアマスタリー発動中】HPを ${totalHeal} 回復し、さらにカード3択から1枚獲得します。`
      : `最大HPの${basePct}%（HP +${totalHeal}）を回復します。`,
      disabled: used,
      onChoose: () => {
        playSE('rest_select');
        gameState.activeRestState.used = true;
        gameState.activeRestState.chosenId = 'restore';
        renderRestScreen();
        executeRestRestore(() => {
          setRestStatusMessage('レストアを完了しました。「マップへ戻る」で次へ進めます');
          renderRestScreen();
        });
      }
    },
    {
      id: 'skill_draft',
      iconColor: '#fbbf24',
      title: 'スキル習得（ランダム3択）',
      desc: 'ランダムな3つのスキルから1つを選んで習得します。',
      disabled: used,
      onChoose: () => {
        if (gameState.activeRestState?.used) return;
        playSE('normal_10');
        gameState.activeRestState.used = true;
        gameState.activeRestState.chosenId = 'skill_draft';
        const choices = drawRandomSkillChoices(3, 1);
        gameState.pendingRestSkillIds = choices.length > 0 ? choices.map(s => s.id) : null;
        renderRestScreen();
        mapHooks.persistCurrentRunSnapshot?.('rest');
        openRestSkillDraftWithChoices(choices);
      }
    },
    {
      id: 'skill_remove',
      iconColor: '#f87171',
      title: 'スキルを1つ削除',
      desc: gameState.ownedSkills.length > 0
      ? `所持中のスキル（現在 ${gameState.ownedSkills.length} 個）から1つ選んで削除します。`
      : '削除できる所持スキルがありません。',
      disabled: used || gameState.ownedSkills.length === 0,
      onChoose: () => {
        if (!gameState.ownedSkills.length) {
          playErrorSound();
          setRestStatusMessage('削除できる所持スキルがありません', true);
          return;
        }
        playSE('normal_10');
        let skillRemoveCommitted = false;
        const commitSkillRemoveOnce = removedSk => {
          if (!removedSk || skillRemoveCommitted) return;
          skillRemoveCommitted = true;
          gameState.activeRestState.used = true;
          gameState.activeRestState.chosenId = 'skill_remove';
          setRestStatusMessage(`スキル「${removedSk['スキル名']}」を削除しました。「マップへ戻る」で次へ進めます`);
          renderRestScreen();
        };
        openSkillRemoveModal(removedSk => {
          if (removedSk) {
            commitSkillRemoveOnce(removedSk);
          } else if (!skillRemoveCommitted) {
            renderRestScreen();
          }
        }, true, {
          onCommitted: commitSkillRemoveOnce,
        });
      }
    },
    {
      id: 'card_remove',
      iconColor: '#c084fc',
      title: 'カードを1枚削除',
      desc: gameState.persistentDeck.length > 1
      ? `デッキ（現在 ${gameState.persistentDeck.length} 枚）から不要なカードを1枚永続削除します。`
      : 'デッキが1枚以下のため削除できません。',
      disabled: used || gameState.persistentDeck.length <= 1,
      onChoose: () => {
        if (gameState.persistentDeck.length <= 1) {
          playErrorSound();
          setRestStatusMessage('デッキが1枚以下のためカードを削除できません', true);
          return;
        }
        playSE('normal_10');
        let cardRemoveCommitted = false;
        const commitCardRemoveOnce = cardData => {
          if (!cardData || cardRemoveCommitted) return;
          cardRemoveCommitted = true;
          gameState.activeRestState.used = true;
          gameState.activeRestState.chosenId = 'card_remove';
          setRestStatusMessage(`カード「${cardData['カード名']}」をデッキから削除しました。「マップへ戻る」で次へ進めます`);
          renderRestScreen();
        };
        openDeckCardRemoveModal({
          title: `${getIconSVG('remove')}セーフゾーン - カードを1枚削除`,
          sub: 'デッキから永続的に削除するカードを1枚選んでください（キャンセル可）',
          onCommitted: commitCardRemoveOnce,
          onCancel: () => {
            if (cardRemoveCommitted) return;
            renderRestScreen();
          },
          onRemoved: commitCardRemoveOnce
        });
      }
    }
  ];
  options.forEach(opt => {
    const isChosen = chosenId === opt.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'rest-option-card' + (isChosen ? ' chosen' : (opt.disabled ? ' disabled' : ''));
    card.style.setProperty('--rest-icon-color', opt.iconColor);
    card.disabled = opt.disabled;
    card.innerHTML = `<div class="rest-opt-icon">${getRestOptionVectorIcon(opt.id)}</div><div class="rest-opt-title">${opt.title}</div><div class="rest-opt-desc">${opt.desc}</div>`;
    if (!opt.disabled) {
      card.onclick = opt.onChoose;
    }
    grid.appendChild(card);
  });
  const bottomBtn = $('rest-leave-bottom-btn');
  if (bottomBtn) bottomBtn.innerText = used ? '休憩を終えてマップへ戻る ➔' : '何もせずマップへ戻る ➔';
}

function openRestSkillDraftWithChoices(choices) {
  const finishRestSkillDraft = () => {
    gameState.pendingRestSkillIds = null;
    if (isLeavingRest || gameState.isReturningToMap) return;
    isLeavingRest = true;
    setDisp('rest-screen', 'none');
    stopRestBackground();
    gameState.activeRestState = null;
    completeCurrentMapNodeAndReturn();
  };

  if (!Array.isArray(choices) || choices.length === 0) {
    finishRestSkillDraft();
    return;
  }

  openSkillDraftModal({
    title: `${getIconSVG('skill')}セーフゾーン - スキル習得`,
    sub: '獲得するスキルを1つ選んでください（スキップでマップへ移動します）',
    choices,
    isSkippable: true,
    advanceRate: false,
    onComplete: () => {
      finishRestSkillDraft();
    }
  });
}

export function openRestScreen(node, options = {}) {
  const resumeSkillIds = Array.isArray(options?.resumeSkillIds) ? options.resumeSkillIds : null;
  playBgm('map');
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('map-screen', 'none');
  setDisp('shop-screen', 'none');
  setDisp('event-screen', 'none');
  stopEventBackground();
  setBattleHudVisible(false);
  setDisp('skill-hud', 'flex');
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  $('stage-display').innerText = `${node.floor}F - SAFE`;
  isLeavingRest = false;

  const restoredChoices = resumeSkillIds
    ? resumeSkillIds.map(id => SKILL_MASTER.find(s => s.id === Number(id))).filter(Boolean)
    : null;

  if (restoredChoices && restoredChoices.length > 0) {
    gameState.pendingRestSkillIds = restoredChoices.map(s => s.id);
    gameState.activeRestState = { floor: node.floor, used: true, chosenId: 'skill_draft' };
  } else {
    gameState.pendingRestSkillIds = null;
    gameState.activeRestState = { floor: node.floor, used: false, chosenId: null };
  }

  const titleEl = $('rest-screen-title');
  if (titleEl) titleEl.innerHTML = `${getIconSVG('heal', 'inline-ui-icon')}セーフゾーン（${node.floor}F）`;
  setRestStatusMessage(
    restoredChoices && restoredChoices.length > 0
      ? 'スキルを選択してください（スキップするとマップへ移動します）'
      : '以下の行動から1つだけ選択できます'
  );
  renderRestScreen();
  setDisp('rest-screen', 'flex');
  startRestBackground($('rest-bg-canvas'), gameState.renderQuality === 'lite');
  syncHeaderMapPeekButton();

  if (restoredChoices && restoredChoices.length > 0) {
    openRestSkillDraftWithChoices(restoredChoices);
  } else {
    mapHooks.persistCurrentRunSnapshot?.('rest');
    showEuclidMessage('rest_enter', {}, { duration: 5000, layout: 'meta' });
  }
}

// ============================================================================
// イベントノード（EVENT_MASTER 駆動：3択UI・条件評価・効果パイプライン）
// ============================================================================

const EVENT_TIER_RANK = { tier_1: 1, tier_2: 2, tier_3: 3, tier_4: 4 };
const EVENT_MOVE_KINDS = ['平行移動', '回転移動', '対称移動'];

const escHtml = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const deckCardId = e => (e !== null && typeof e === 'object' ? e.cardId : e);
const parseIdCount = param => {
  const [id, count] = String(param).split(':');
  return [Number(id), Math.max(1, Number(count) || 1)];
};
const countDeckMoveCards = () => gameState.persistentDeck.filter(e => EVENT_MOVE_KINDS.includes(getCardById(deckCardId(e))?.['種類'])).length;
const countDeckStatusCards = () => gameState.persistentDeck.filter(e => isStatusCard(deckCardId(e))).length;

/** イベントの文脈（Tier／進行度）を解決する。node.tier / node.progressBand があれば優先し、無ければ階層比率から導出する */
function resolveEventContext(node) {
  const total = mapCore.totalFloors || 18;
  const ratio = (node?.floor || 1) / total;
  const tier = node?.tier || (ratio <= 0.25 ? 'tier_1' : ratio <= 0.5 ? 'tier_2' : ratio <= 0.75 ? 'tier_3' : 'tier_4');
  const band = node?.progressBand || (ratio <= 1 / 3 ? 'early' : ratio <= 2 / 3 ? 'mid' : 'late');
  return { tier, band };
}

/** spawnCondition（出現条件）の評価 */
function evalEventSpawnCondition(sc) {
  if (!sc || sc.type === 'none') return true;
  const p = Number(sc.param);
  switch (sc.type) {
    case 'minCr': return gameState.playerCredits >= p;
    case 'minHp': return gameState.currentHP >= p;
    case 'maxHpPct': return gameState.currentHP / Math.max(1, gameState.maxHP) <= p;
    case 'minDeckSize': return gameState.persistentDeck.length >= p;
    case 'maxSkills': return gameState.ownedSkills.length <= p;
    case 'minSkills': return gameState.ownedSkills.length >= p;
    case 'hasStatusCard': return countDeckStatusCards() >= p;
    default:
      console.warn('未知の spawnCondition:', sc);
      return true;
  }
}

function pickWeighted(list) {
  const total = list.reduce((a, e) => a + (e.weight || 1), 0);
  let roll = sRnd() * total;
  for (const e of list) {
    roll -= (e.weight || 1);
    if (roll <= 0) return e;
  }
  return list[list.length - 1];
}

/**
 * イベント抽選（SEEN_IDS_DEDUP_WITH_TIER_FALLBACK）
 * 1) Tier・進行度・出現条件・未出現 → 2) 進行度を無視（Tier・未出現） → 3) 既出も許可（Tier内） → 4) 全イベント
 */
export function selectEventForNode(node) {
  const { tier, band } = resolveEventContext(node);
  const rank = EVENT_TIER_RANK[tier] || 1;
  const seen = new Set(gameState.seenEventIds || []);
  const tierOk = e => (EVENT_TIER_RANK[e.minTier] || 1) <= rank;
  const stages = [
    EVENT_MASTER.filter(e => tierOk(e) && !seen.has(e.id) && (e.progressBand === 'all' || e.progressBand === band) && evalEventSpawnCondition(e.spawnCondition)),
    EVENT_MASTER.filter(e => tierOk(e) && !seen.has(e.id) && evalEventSpawnCondition(e.spawnCondition)),
    EVENT_MASTER.filter(e => tierOk(e) && !seen.has(e.id)),
    EVENT_MASTER.filter(tierOk),
    EVENT_MASTER,
  ];
  const candidates = stages.find(list => list.length > 0);
  const ev = pickWeighted(candidates);
  if (!Array.isArray(gameState.seenEventIds)) gameState.seenEventIds = [];
  if (!gameState.seenEventIds.includes(ev.id)) gameState.seenEventIds.push(ev.id);
  return ev;
}

/** 選択肢 condition（例: "minCr:60" / "minHp:3&minDeckSize:5"）の評価 */
function evalEventCondition(cond) {
  if (!cond) return true;
  return String(cond).split('&').every(tok => {
    const [key, raw] = tok.split(':');
    const v = Number(raw);
    switch (key) {
      case 'minCr': return gameState.playerCredits >= v;
      case 'minHp': return gameState.currentHP >= v;
      case 'minMaxHp': return gameState.maxHP >= v;
      case 'minDeckSize': return gameState.persistentDeck.length >= v;
      case 'minMoveCards': return countDeckMoveCards() >= v;
      case 'minSkills': return gameState.ownedSkills.length >= v;
      default:
        console.warn('未知の choice condition:', tok);
        return true;
    }
  });
}

/** 効果から導かれる暗黙の実行可否（コスト不足・HP致死・規約R6のデッキ残数など） */
function evalEventEffectsFeasible(effects) {
  let deckRemoval = 0;
  for (const ef of effects || []) {
    const p = Number(ef.param);
    switch (ef.type) {
      case 'lose_cr': if (gameState.playerCredits < p) return false; break;
      case 'lose_hp': if (gameState.currentHP <= p) return false; break;
      case 'lose_max_hp': if (gameState.maxHP <= p) return false; break;
      case 'remove_card_select': deckRemoval += p; break;
      case 'duplicate_card_select': if (gameState.persistentDeck.length < 1) return false; break;
      case 'transform_card_select': if (countDeckMoveCards() < p) return false; break;
      case 'remove_skill_select': if (gameState.ownedSkills.length < p) return false; break;
      default: break;
    }
  }
  // 規約R6：カード削除後もデッキが1枚以上残ること
  return deckRemoval === 0 || gameState.persistentDeck.length > deckRemoval;
}

function pickRandomDistinct(pool, n) {
  const src = [...pool];
  const out = [];
  while (out.length < n && src.length) out.push(src.splice(M.floor(sRnd() * src.length), 1)[0]);
  return out;
}

function eventCardPool(rarity) {
  const profile = loadProfileFromStorage();
  const base = getAvailableCardPool(profile, CARD_MASTER).filter(c => c['種類'] !== '状態異常');
  if (rarity === 'rare') return base.filter(c => c['レアリティ'] === 'rare');
  if (rarity === 'strange') return base.filter(c => c['レアリティ'] === 'strange' || c['レアリティ'] === 'rare');
  if (rarity === 'common') return base.filter(c => c['レアリティ'] === 'common');
  return base;
}

function eventSkillPool(rarity) {
  const owned = new Set(gameState.ownedSkills.map(s => s.id));
  const profile = loadProfileFromStorage();
  const basePool = getAvailableSkillPool(profile, SKILL_MASTER).filter(s => !owned.has(s.id));
  
  if (!rarity || rarity === 'any') return basePool;
  
  let filtered = basePool.filter(s => s['レアリティ'] === rarity);
  
  // 規約R2: 候補枯渇時のフォールバック (rare -> strange -> common)
  if (filtered.length === 0) {
    if (rarity === 'rare') filtered = basePool.filter(s => s['レアリティ'] === 'strange');
    if (filtered.length === 0) filtered = basePool.filter(s => s['レアリティ'] === 'common');
  }
  return filtered;
}

function refreshEventHud({ skipCredits = false } = {}) {
  updateHPUI();
  if (!skipCredits) updateCreditsUI();
  updateSkillHUD();
  updateDeckUI();
}

/** 永続デッキから条件に合うエントリを1枚選ばせる（キャンセル不可） */
function openEventDeckPicker({ title, sub, filter = () => true, onPick }) {
  gameState.persistentDeck = normalizeDeckEntries(gameState.persistentDeck);
  const items = gameState.persistentDeck
    .filter(e => filter(e))
    .map(e => ({ cardData: createCardInstance(e.cardId, e.uid, e), ref: e.uid }))
    .sort((a, b) => compareCardsBySortOrder(a.cardData, b.cardData));
  if (!items.length) {
    onPick(null);
    return;
  }
  openCardSelectModal({
    title,
    sub,
    items,
    isRewardMode: false,
    isCancellable: false,
    onCancel: null,
    onSelect: uid => onPick(gameState.persistentDeck.find(e => e.uid === uid) || null)
  });
}

/** 1つの効果を適用する。サブモーダルを伴う効果は完了後に next() を呼ぶ */
function applyEventEffect(ef, log, next) {
  const p = ef.param;
  switch (ef.type) {
    case 'nothing':
      log.push('何も起こりませんでした。');
      return next();
    case 'gain_cr': {
      const prevCr = gameState.playerCredits;
      gameState.playerCredits += Number(p);
      log.push(`クレジット +${p} C`);
      refreshEventHud({ skipCredits: true });
      playCreditCountUpSound();
      animateCreditsCountUp(prevCr, gameState.playerCredits, 1000);
      return next();
    }
    case 'lose_cr': {
      const prevCr = gameState.playerCredits;
      gameState.playerCredits = max(0, gameState.playerCredits - Number(p));
      log.push(`クレジット -${p} C`);
      refreshEventHud({ skipCredits: true });
      playCreditCountUpSound();
      animateCreditsCountUp(prevCr, gameState.playerCredits, 1000);
      return next();
    }
    case 'heal_hp': {
      const healed = healHP(Number(p), false);
      log.push(`HP +${healed}`);
      refreshEventHud();
      return next();
    }
    case 'heal_hp_pct': {
      const healed = healHP(max(1, M.floor(gameState.maxHP * Number(p))), false);
      log.push(`HP +${healed}`);
      refreshEventHud();
      return next();
    }
    case 'lose_hp': {
      const dmg = M.min(Number(p), gameState.currentHP - 1);
      if (dmg > 0) damageHP(dmg);
      log.push(`HP -${dmg > 0 ? dmg : 0}`);
      refreshEventHud();
      return next();
    }
    case 'gain_max_hp': {
      gameState.maxHP += Number(p);
      gameState.currentHP += Number(p);
      log.push(`最大HP +${p}`);
      refreshEventHud();
      return next();
    }
    case 'lose_max_hp': {
      gameState.maxHP = max(1, gameState.maxHP - Number(p));
      gameState.currentHP = M.min(gameState.currentHP, gameState.maxHP);
      log.push(`最大HP -${p}`);
      refreshEventHud();
      return next();
    }
    case 'gain_mulligan': {
      gameState.totalMulliganCount += Number(p);
      log.push(`引き直し回数 +${p}`);
      return next();
    }
    case 'gain_undo': {
      gameState.maxUndoCount += Number(p);
      gameState.totalUndoCount += Number(p);
      log.push(`最大UNDO回数 +${p}`);
      return next();
    }
    case 'add_status_card': {
      // 規約R1：イベントで得る状態異常は永続（temporary: false）
      const [id, count] = parseIdCount(p);
      const addedCards = [];
      const baseCard = getCardById(id);
      for (let i = 0; i < count; i++) {
        gameState.persistentDeck.push(createDeckEntry(id, false));
        if (baseCard) addedCards.push(baseCard);
      }
      mapHooks.onEncounter?.({ cardIds: [id] });
      log.push(`「${baseCard?.['カード名'] ?? id}」×${count} をデッキに永続追加`);
      refreshEventHud({ skipCredits: true });
      playCenterAcquireCardsEffect(addedCards, {
        title: `${getIconSVG('warning')}状態異常カード追加`,
        onDone: () => next(),
      });
      return undefined;
    }
    case 'gain_card_id': {
      const [id, count] = parseIdCount(p);
      const addedCards = [];
      const baseCard = getCardById(id);
      for (let i = 0; i < count; i++) {
        gameState.persistentDeck.push(createDeckEntry(id, false));
        if (baseCard) addedCards.push(baseCard);
      }
      mapHooks.onEncounter?.({ cardIds: [id] });
      log.push(`「${baseCard?.['カード名'] ?? id}」×${count} を獲得`);
      refreshEventHud({ skipCredits: true });
      playCenterAcquireCardsEffect(addedCards, {
        title: `${getIconSVG('card')}カード獲得`,
        onDone: () => next(),
      });
      return undefined;
    }
    case 'gain_card_random': {
      const [rarity, countStr] = String(p).split(':');
      const picked = pickRandomDistinct(eventCardPool(rarity), max(1, Number(countStr) || 1));
      picked.forEach(c => gameState.persistentDeck.push(createDeckEntry(c.id, false)));
      if (picked.length > 0) mapHooks.onEncounter?.({ cardIds: picked.map(c => c.id) });
      log.push(picked.length ? `カード「${picked.map(c => c['カード名']).join('」「')}」を獲得` : '獲得できるカードがありませんでした。');
      refreshEventHud({ skipCredits: true });
      if (picked.length > 0) {
        playCenterAcquireCardsEffect(picked, {
          title: `${getIconSVG('card')}カード獲得`,
          onDone: () => next(),
        });
        return undefined;
      }
      return next();
    }
    case 'gain_card_choice': {
      const choices = (p === 'any' ? drawRandomCardChoices(3) : pickRandomDistinct(eventCardPool(p), 3))
        .map((c, i) => createCardInstance(c.id, `evt_${i}`));
      if (!choices.length) {
        log.push('獲得できるカードがありませんでした。');
        return next();
      }
      openCardSelectModal({
        title: `${getIconSVG('card')}イベント報酬 - カードを1枚獲得`,
        sub: '獲得するカードを1枚選んでください（スキップ不可）',
        items: choices.map((c, i) => ({ cardData: c, ref: i })),
        isRewardMode: true,
        isCancellable: false,
        onCancel: null,
        onSelect: (_, chosen) => {
          gameState.persistentDeck.push(createDeckEntry(chosen.id, false));
          updateDeckUI();
          log.push(`カード「${chosen['カード名']}」を獲得`);
          refreshEventHud();
          next();
        }
      });
      return undefined;
    }
    case 'gain_skill_random': {
      const [sk] = pickRandomDistinct(eventSkillPool(p), 1);
      if (!sk) {
        log.push('獲得できるスキルがありませんでした。');
        return next();
      }
      playCenterAcquireSkillEffect(sk, {
        title: `${getIconSVG('skill')}イベント報酬 - スキル獲得`,
        onDone: () => {
          mapHooks.acquireSkill(sk, (ok, got) => {
            log.push(ok ? `スキル「${(got || sk)['スキル名']}」を獲得` : `スキル「${sk['スキル名']}」の獲得を見送りました`);
            refreshEventHud({ skipCredits: true });
            next();
          });
        },
      });
      return undefined;
    }
    case 'gain_skill_choice': {
      const choices = p === 'any' ? null : pickRandomDistinct(eventSkillPool(p), 3);
      if (choices && !choices.length) {
        log.push('獲得できるスキルがありませんでした。');
        return next();
      }
      openSkillDraftModal({
        title: `${getIconSVG('skill')}イベント報酬 - スキルを1つ獲得`,
        sub: '獲得するスキルを1つ選んでください（スキップ不可）',
        choices,
        isSkippable: false,
        onComplete: chosen => {
          log.push(chosen ? `スキル「${chosen['スキル名']}」を獲得` : 'スキルの獲得を見送りました');
          refreshEventHud();
          next();
        }
      });
      return undefined;
    }
    case 'remove_skill_select': {
      let remain = Number(p) || 1;
      const step = () => {
        if (remain <= 0 || !gameState.ownedSkills.length) return next();
        remain--;
        openSkillRemoveModal(removedSk => {
          if (removedSk) log.push(`スキル「${removedSk['スキル名']}」を削除`);
          refreshEventHud();
          step();
        }, false);
        return undefined;
      };
      return step();
    }
    case 'remove_card_select': {
      let remain = Number(p) || 1;
      const step = () => {
        // 規約R6：デッキが1枚以下なら削除しない
        if (remain <= 0 || gameState.persistentDeck.length <= 1) return next();
        remain--;
        openDeckCardRemoveModal({
          title: `${getIconSVG('remove')}イベント - カードを削除`,
          sub: `デッキから削除するカードを選んでください（あと${remain + 1}枚・キャンセル不可）`,
          isCancellable: false,
          onRemoved: c => {
            log.push(`カード「${c['カード名']}」をデッキから削除`);
            refreshEventHud();
            step();
          },
          onCancel: () => step()
        });
        return undefined;
      };
      return step();
    }
    case 'duplicate_card_select': {
      let remain = Number(p) || 1;
      const step = () => {
        if (remain <= 0) return next();
        remain--;
        openEventDeckPicker({
          title: `${getIconSVG('duplicate')}イベント - カードを複製`,
          sub: '複製するカードを1枚選んでください（キャンセル不可）',
          onPick: entry => {
            if (entry) {
              const dupCard = getCardById(entry.cardId);
              gameState.persistentDeck.push(createDeckEntry(entry.cardId, false));
              log.push(`カード「${dupCard?.['カード名']}」を複製`);
              refreshEventHud({ skipCredits: true });
              if (dupCard) {
                playCenterAcquireCardsEffect([dupCard], {
                  title: `${getIconSVG('duplicate')}カード複製`,
                  onDone: () => step(),
                });
                return;
              }
            }
            step();
          }
        });
        return undefined;
      };
      return step();
    }
    case 'transform_card_select': {
      let remain = Number(p) || 1;
      const transformed = new Set();
      const step = () => {
        if (remain <= 0) return next();
        remain--;
        openEventDeckPicker({
          title: `${getIconSVG('replace')}イベント - 移動カードを変化`,
          sub: '別の移動カードへ変化させるカードを1枚選んでください（キャンセル不可）',
          filter: e => !transformed.has(e.uid) && EVENT_MOVE_KINDS.includes(getCardById(e.cardId)?.['種類']),
          onPick: entry => {
            if (entry) {
              const pool = eventCardPool('any').filter(c => EVENT_MOVE_KINDS.includes(c['種類']) && c.id !== entry.cardId);
              const [to] = pickRandomDistinct(pool, 1);
              const idx = gameState.persistentDeck.findIndex(e => e.uid === entry.uid);
              if (to && idx !== -1) {
                const replaced = createDeckEntry(to.id, false);
                gameState.persistentDeck[idx] = replaced;
                transformed.add(replaced.uid);
                mapHooks.onEncounter?.({ cardIds: [to.id] });
                log.push(`「${getCardById(entry.cardId)?.['カード名']}」→「${to['カード名']}」に変化`);
                refreshEventHud({ skipCredits: true });
                playCenterAcquireCardsEffect([to], {
                  title: `${getIconSVG('replace')}カード変化`,
                  onDone: () => step(),
                });
                return;
              }
            }
            step();
          }
        });
        return undefined;
      };
      return step();
    }
    default:
      console.warn('未知のイベント効果:', ef);
      return next();
  }
}

/** 選択肢の効果をすべて順次適用する汎用パイプライン。完了時に onDone(結果メッセージ) */
export function executeEventChoice(choice, onDone) {
  const log = [];
  const effects = Array.isArray(choice?.effects) ? choice.effects : [];
  let i = 0;
  const next = () => {
    if (i >= effects.length) {
      onDone(log.length ? log.join('\n') : '何も起こりませんでした。');
      return;
    }
    applyEventEffect(effects[i++], log, next);
  };
  next();
}

function classifyEventEffectSegment(seg) {
  const s = String(seg || '').trim();
  if (!s || s === '何も起こらない') return 'neu';
  if (
    /-\d+\s*C(R)?/i.test(s)
    || /HP\s*-/.test(s)
    || /最大HP\s*-/.test(s)
    || /永続追加/.test(s)
    || /「(過負荷|ショート|バグ|ノイズ|呪い)[^」]*」/.test(s)
    || /ダメージ/.test(s)
  ) {
    return 'neg';
  }
  if (
    /\+\d+\s*C(R)?/i.test(s)
    || /回復|獲得|削除|変化|複製|強化|最大HP\s*\+/.test(s)
  ) {
    return 'pos';
  }
  return 'neu';
}

function formatEventEffectHtml(effectText) {
  return String(effectText || '')
    .split('/')
    .map((part) => {
      const trimmed = part.trim();
      const cls = classifyEventEffectSegment(trimmed);
      return `<span class="fx-${cls}">${escHtml(trimmed)}</span>`;
    })
    .join('<span class="fx-sep">/</span>');
}

export function openEventScreen(node) {
  playBgm('map');
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('map-screen', 'none');
  setDisp('shop-screen', 'none');
  setDisp('rest-screen', 'none');
  stopRestBackground();
  setBattleHudVisible(false);
  setDisp('skill-hud', 'flex');
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  $('stage-display').innerText = `${node.floor}F - EVENT`;

  const ev = selectEventForNode(node);
  gameState.activeEventState = { eventId: ev.id, resolved: false };
  const badgeEl = $('event-floor-badge');
  const titleEl = $('event-main-title');
  const descEl = $('event-desc-text');
  const grid = $('event-choices-grid');
  const resultBox = $('event-result-box');
  const proceedBtn = $('event-proceed-btn');

  if (badgeEl) badgeEl.innerText = `EVENT NODE // ${node.floor}F - ${ev.category}`;
  if (titleEl) titleEl.innerText = ev.title;
  if (descEl) descEl.innerText = ev.desc;
  if (resultBox) {
    resultBox.style.display = 'none';
    resultBox.innerText = '';
    resultBox.style.whiteSpace = 'pre-line';
  }
  if (proceedBtn) proceedBtn.style.display = 'none';

  if (grid) {
    grid.innerHTML = '';
    const completeChoice = msg => {
      if (gameState.activeEventState && !gameState.activeEventState.resolved) {
        gameState.activeEventState.resolved = true;
        if (!gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) >= 1) {
          gameState.runTotalEvents = (gameState.runTotalEvents || 0) + 1;
        }
      }
      refreshEventHud({ skipCredits: true });
      if (resultBox) {
        resultBox.innerText = msg;
        resultBox.style.display = 'block';
      }
      if (proceedBtn) proceedBtn.style.display = 'inline-block';
    };
    let resolved = false;
    ev.choices.slice(0, 3).forEach(ch => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const selectable = evalEventCondition(ch.condition) && evalEventEffectsFeasible(ch.effects);
      btn.className = `t03-btn ${selectable ? '' : 'is-disabled'}`;
      btn.disabled = !selectable;
      const lockHTML = selectable ? '' : '<span class="lock-badge"><svg width="13" height="13" style="width:0.95em;height:0.95em;vertical-align:-0.14em;margin-right:3px;display:inline-block" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>条件未達</span>';
      btn.innerHTML = `
        <span class="circuit-wire"></span>
        <div class="t03-btn-inner">
          <div class="t03-label">
            <span class="hex-node" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" stroke="currentColor" stroke-width="2.2" fill="rgba(0,240,255,0.12)"/>
                <circle cx="12" cy="12" r="3" fill="currentColor"/>
              </svg>
            </span>
            <span>${escHtml(ch.label)}</span>
            ${lockHTML}
          </div>
          <div class="t03-plate">
            <div>${formatEventEffectHtml(ch.effectText)}</div>
          </div>
        </div>
      `;
      btn.onclick = () => {
        if (resolved || btn.disabled) return;
        resolved = true;
        playSE('normal_10');
        Array.from(grid.children).forEach(el => {
          el.disabled = true;
          if (el === btn) {
            el.classList.add('is-selected');
            el.insertAdjacentHTML('afterbegin', '<span class="confirm-burst-ring"></span>');
          } else if (!el.classList.contains('is-disabled')) {
            el.classList.add('is-unselected');
          }
        });
        executeEventChoice(ch, completeChoice);
      };
      grid.appendChild(btn);
    });
  } else if (proceedBtn) {
    proceedBtn.style.display = 'inline-block';
  }

  setDisp('event-screen', 'flex');
  syncHeaderMapPeekButton();
  triggerPlayGuideEvents('on_first_event');
  startEventBackground(ev.bgType, $('event-bg-canvas'), gameState.renderQuality === 'lite');
}

function pickStageIndexFromPool(pool, lastIdx) {
  const candidates = pool.length > 1 ? pool.filter(idx => idx !== lastIdx) : pool;
  return candidates[M.floor(sRnd() * candidates.length)];
}

export function handleMapNodeEnter(node) {
  if (gameState.mapPendingNodeId) return;
  gameState.mapPendingNodeId = node.id;
  gameState.mapShockwaveNodeId = node.id;
  gameState.currentMapNodeId = node.id;
  gameState.currentMapFloor = node.floor;
  gameState.currentMapNodeType = node.type;
  $('stage-display').innerText = `${node.floor}F - ${String(node.type || 'normal').toUpperCase()}`;
  
  // カスタムSEによる難易度別ノード突入音の分岐
  if (node.type === 'normal') {
    playSE('boss_10');
  } else if (node.type === 'hard') {
    playSE('boss_09');
  } else if (node.type === 'boss' || node.type === 'boss_part') {
    // ボス戦突入時の boss_06（2連続再生）は loadStage -> triggerBossWarningTelop 側でWARNING演出と同期再生する
    playSelectSound();
  } else {
    // shop, rest, event等その他のノード用
    const seMap = { shop: 'node_shop', rest: 'node_rest', event: 'node_event' };
    playSE(seMap[node.type] || 'select');
  }
  renderMapScreen();
  mapHooks.scheduleStageTimer(() => {
    gameState.mapPendingNodeId = null;
    if (!gameState.isMapMode || gameState.currentMapNodeId !== node.id) return;
    switch (node.type) {
      case 'normal': {
        const stageId = selectStageIdForNode(node, mapCore.totalFloors);
        gameState.lastNormalStageIdx = stageId;
        gameState.currentStageIdx = stageId;
        mapHooks.loadStage(stageId, false);
        break;
      }
      case 'hard': {
        const stageId = selectStageIdForNode(node, mapCore.totalFloors);
        gameState.lastHardStageIdx = stageId;
        gameState.currentStageIdx = stageId;
        mapHooks.loadStage(stageId, false);
        break;
      }
      case 'boss': {
        const stageId = selectStageIdForNode(node, mapCore.totalFloors);
        gameState.currentStageIdx = stageId;
        mapHooks.startLastNodeBattle();
        break;
      }
      case 'shop':
        openShopScreen(node);
        break;
      case 'rest':
        openRestScreen(node);
        break;
      case 'event':
        openEventScreen(node);
        break;
      default:
        console.warn('未知のマップノード種別を検知しました:', node.type, node);
        openEventScreen(node);
        break;
    }
  }, 240);
}

let isLeavingRest = false;
const leaveRestScreen = () => {
  if (isLeavingRest || gameState.isReturningToMap) return;
  isLeavingRest = true;
  if (gameState.activeRestState?.chosenId === 'restore') {
    playSE('normal_10');
  }
  setDisp('rest-screen', 'none');
  stopRestBackground();
  gameState.activeRestState = null;
  gameState.pendingRestSkillIds = null;
  completeCurrentMapNodeAndReturn();
};
if ($('rest-leave-bottom-btn')) $('rest-leave-bottom-btn').onclick = leaveRestScreen;

$('event-proceed-btn').onclick = () => {
  if (gameState.isReturningToMap) return;
  playSE('normal_10');
  setDisp('event-screen', 'none');
  stopEventBackground();
  completeCurrentMapNodeAndReturn();
};

const leaveShopScreen = () => {
  if (gameState.isReturningToMap) return;
  playSE('normal_10');
  setDisp('shop-screen', 'none');
  gameState.activeShopState = null;
  completeCurrentMapNodeAndReturn();
};
$('shop-leave-top-btn').onclick = leaveShopScreen;
$('shop-leave-bottom-btn').onclick = leaveShopScreen;
$('btn-map-peek-boss').onclick = () => {
  playSE('normal_10');
  scrollToMapFloor(mapCore.totalFloors, false);
};
$('btn-map-scroll-current').onclick = () => {
  playSE('normal_10');
  scrollToMapActiveFloor(false);
};

export function updateMapPeekSummaryBar() {
  const floorStatEl = $('map-peek-floor-stat');
  const safeStatEl = $('map-peek-safe-stat');
  const shopStatEl = $('map-peek-shop-stat');
  const bossRulesEl = $('map-peek-boss-rules');
  const totalFloors = mapCore.totalFloors || 18;
  const currentNode = mapCore.currentNodeId ? mapCore.nodeMap.get(mapCore.currentNodeId) : null;
  const currentFloor = currentNode ? currentNode.floor : (gameState.currentMapFloor || 1);
  if (floorStatEl) {
    floorStatEl.innerText = currentNode
      ? `現在地: ${currentFloor}F / ${totalFloors}F`
      : `現在地: 1F（出撃直後） / ${totalFloors}F`;
  }

  const availableIds = mapCore.getAvailableNodeIds();
  const reachableFutureIds = new Set(availableIds);
  const queue = [...availableIds];
  while (queue.length > 0) {
    const id = queue.shift();
    const n = mapCore.nodeMap.get(id);
    if (!n) continue;
    for (const nid of n.nextIds) {
      if (!reachableFutureIds.has(nid)) {
        reachableFutureIds.add(nid);
        queue.push(nid);
      }
    }
  }

  let remainingSafeCount = 0;
  let remainingShopCount = 0;
  for (const id of reachableFutureIds) {
    const n = mapCore.nodeMap.get(id);
    if (!n) continue;
    if (n.type === 'rest') remainingSafeCount++;
    else if (n.type === 'shop') remainingShopCount++;
  }
  if (safeStatEl) safeStatEl.innerText = `残りセーフゾーン: ${remainingSafeCount}`;
  if (shopStatEl) shopStatEl.innerText = `残りショップ: ${remainingShopCount}`;

  if (bossRulesEl) {
    bossRulesEl.innerHTML = '';
    const label = document.createElement('span');
    label.className = 'map-peek-boss-label';
    label.innerText = `${totalFloors}F ラスト:`;
    bossRulesEl.appendChild(label);

    const rawBossRules = Array.isArray(gameState.runBossRules) ? gameState.runBossRules : [];
    const resolvedBossRules = rawBossRules
      .map(r => (typeof r === 'string' ? BOSS_SPECIAL_RULES_POOL.find(x => x.id === r) : r))
      .filter(Boolean);

    if (resolvedBossRules.length === 0) {
      const noneChip = document.createElement('span');
      noneChip.className = 'map-peek-stat-pill';
      noneChip.innerText = '特殊条件なし';
      bossRulesEl.appendChild(noneChip);
    } else {
      for (const rule of resolvedBossRules) {
        const rankStr = rule['危険度ランク'] || '低';
        const dc = DANGER_RANK_CONFIG.find(d => d.rank === rankStr);
        const hex = dc?.badgeHex || '#fbbf24';
        const multText = dc ? `XP倍率 ×${formatXpMultiplier(dc.bossMultiplier)}` : '';
        const tipTitle = `${rule['ルール名']}（危険度：${rankStr}）`;
        const tipDesc = `${rule['説明文']}${multText ? `\n[${multText}]` : ''}`;
        const chip = document.createElement('span');
        chip.className = 'map-boss-rule-badge boss-rule-chip';
        chip.tabIndex = 0;
        chip.dataset.tipTitle = tipTitle;
        chip.dataset.tipDesc = tipDesc;
        chip.style.borderColor = hex;
        chip.style.color = hex;
        chip.textContent = `${rule['ルール名']} (${rankStr})`;
        bossRulesEl.appendChild(chip);
      }
    }
  }
}

export function scrollToMapCurrentLocation(instant = true) {
  const viewport = $('map-viewport');
  if (!viewport || !mapCore.floors.length) return;
  const currentNode = mapCore.currentNodeId ? mapCore.nodeMap.get(mapCore.currentNodeId) : null;
  const targetNode = currentNode || mapCore.floors[0]?.[0];
  if (!targetNode) return;
  const { x, y } = getMapNodeCoords(targetNode);
  const top = Math.max(0, y - viewport.clientHeight * 0.55);
  const left = Math.max(0, x - viewport.clientWidth * 0.5);
  viewport.scrollTo({ top, left, behavior: instant ? 'auto' : 'smooth' });
}

export function openMapPeekOverlay() {
  if (gameState.isTutorialMode) return;
  if (gameState.currentPhase === PHASE.TITLE) return;
  if (gameState.currentPhase === PHASE.CLEARED && !isClearRewardModalFlowOpen()) return;
  const isNormalMapScreen =
    Boolean(gameState.isMapMode) &&
    !gameState.activeShopState &&
    !gameState.activeRestState &&
    !gameState.activeEventState &&
    !isAnySelectModalOpen();
  if (isNormalMapScreen || !mapCore.floors.length) return;

  const mapScreen = $('map-screen');
  if (!mapScreen) return;

  initMapSystemIfNeeded();
  gameState.isMapPeekOpen = true;
  suspendEuclidForMapPeek();
  const stageDispEl = $('stage-display');
  if (stageDispEl && gameState.mapPeekSavedStageLabel === null) {
    gameState.mapPeekSavedStageLabel = stageDispEl.innerText;
  }

  mapScreen.setAttribute('data-peek-mode', 'true');
  setDisp('map-peek-summary-bar', 'flex');
  setDisp('map-screen', 'flex');
  updateMapPeekSummaryBar();
  renderMapScreen();
  scrollToMapCurrentLocation(true);
  requestAnimationFrame(() => {
    if (!gameState.isMapPeekOpen) return;
    renderMapScreen();
    scrollToMapCurrentLocation(true);
  });
  syncHeaderMapPeekButton();
}

export function closeMapPeekOverlay({ silent = false } = {}) {
  const mapScreen = $('map-screen');
  const wasOpen = Boolean(gameState.isMapPeekOpen) || mapScreen?.getAttribute('data-peek-mode') === 'true';
  gameState.isMapPeekOpen = false;
  if (!wasOpen) {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('is-map-peek-open');
    }
    syncHeaderMapPeekButton();
    return;
  }
  if (!silent) hideKwTooltip();
  const shouldRestoreNormalMap =
    !silent &&
    Boolean(gameState.isMapMode) &&
    !gameState.activeShopState &&
    !gameState.activeRestState &&
    !gameState.activeEventState;
  if (mapScreen) {
    mapScreen.removeAttribute('data-peek-mode');
    if (shouldRestoreNormalMap) {
      setDisp('map-screen', 'flex');
    } else {
      setDisp('map-screen', 'none');
    }
  }
  setDisp('map-peek-summary-bar', 'none');
  const stageDispEl = $('stage-display');
  if (stageDispEl && typeof gameState.mapPeekSavedStageLabel === 'string') {
    stageDispEl.innerText = gameState.mapPeekSavedStageLabel;
  }
  gameState.mapPeekSavedStageLabel = null;
  if (shouldRestoreNormalMap) {
    renderMapScreen();
  }
  restoreEuclidAfterMapPeek();
  syncHeaderMapPeekButton();
}

export function toggleMapPeekOverlay() {
  if (gameState.isMapPeekOpen) {
    closeMapPeekOverlay();
  } else {
    openMapPeekOverlay();
  }
}

const mapPeekCloseBtn = $('btn-map-peek-close');
if (mapPeekCloseBtn && !mapPeekCloseBtn.dataset.peekCloseBound) {
  mapPeekCloseBtn.dataset.peekCloseBound = '1';
  mapPeekCloseBtn.addEventListener('click', e => {
    e.stopPropagation();
    playSE('normal_10');
    closeMapPeekOverlay();
  });
}

const mapViewportEl = $('map-viewport');
if (mapViewportEl && !mapViewportEl.dataset.peekBgCloseBound) {
  mapViewportEl.dataset.peekBgCloseBound = '1';
  let peekBgDownPos = null;
  mapViewportEl.addEventListener('pointerdown', e => {
    if (!gameState.isMapPeekOpen) return;
    peekBgDownPos = { x: e.clientX, y: e.clientY };
  });
  mapViewportEl.addEventListener('pointerup', e => {
    if (!gameState.isMapPeekOpen || !peekBgDownPos) return;
    const dist = Math.hypot(e.clientX - peekBgDownPos.x, e.clientY - peekBgDownPos.y);
    peekBgDownPos = null;
    if (dist > 8) return;
    if (
      e.target.closest(
        '.node-group, .boss-rule-chip, #map-peek-summary-bar, #map-floating-controls, #map-legend-wrap'
      )
    ) {
      return;
    }
    playSE('normal_10');
    closeMapPeekOverlay();
  });
  mapViewportEl.addEventListener('pointercancel', () => {
    peekBgDownPos = null;
  });
}

let mapResizeTimer = null;
window.addEventListener('resize', () => {
  if (!gameState.isMapMode && !gameState.isMapPeekOpen) return;
  const mapScreen = $('map-screen');
  if (!mapScreen || mapScreen.style.display === 'none') return;
  clearTimeout(mapResizeTimer);
  mapResizeTimer = setTimeout(() => {
    if ((gameState.isMapMode || gameState.isMapPeekOpen) && mapScreen.style.display !== 'none') {
      renderMapScreen();
    }
  }, 80);
});
