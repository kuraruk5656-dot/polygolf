import {
  sRnd,
} from './prng.js';
import {
  playSE,
  playSelectSound,
  playErrorSound,
} from './audio.js';
import { MapCore } from './map-core.js';
import {
  MAX_SKILLS,
  PHASE,
  debugState,
  gameState,
  createDeckEntry,
} from './state.js';
import {
  hasSkill,
  countSkill,
  updateCreditsUI,
  flashSkillHUD,
  updateSkillHUD,
  updateDeckUI,
  updateHPUI,
  drawShopLineup,
  buildCardDecoSvg,
  buildRingEmblemSvg,
  openSkillDraftModal,
  openSkillReplaceModal,
  openSkillRemoveModal,
  openDeckCardRemoveModal,
  executeRestRestore,
  formatEffectHtml,
  createModalCardElement,
  healHP,
  damageHP,
  openCardRewardSequence,
} from './ui-overlays.js';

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
      if (gameState.isMapMode) this.updateAndDraw();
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
      if (gameState.isMapMode) this.render();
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
    color: '#00f0ff',
    bg: '#092238'
  },
  hard: {
    label: 'HARD',
    jp: 'ハード',
    icon: '⬟',
    color: '#ff2a7a',
    bg: '#330c22'
  },
  event: {
    label: 'EVENT',
    jp: 'イベント',
    icon: '？',
    color: '#b455ff',
    bg: '#22103b'
  },
  rest: {
    label: 'REST',
    jp: '休憩所',
    icon: '✚',
    color: '#00e68a',
    bg: '#092e22'
  },
  shop: {
    label: 'SHOP',
    jp: 'ショップ',
    icon: '◈',
    color: '#ffbe2e',
    bg: '#332508'
  },
  boss: {
    label: 'LAST',
    jp: 'ラスト',
    icon: '★',
    color: '#ff8800',
    bg: '#3b1906'
  }
};
export const MAP_LAYOUT = {
  floorHeight: 196,
  laneSpacing: 210,
  hexRadius: 46,
  paddingLeft: 180,
  paddingRight: 180,
  paddingTop: 220,
  paddingBottom: 150
};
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
  mapCore.completedNodeIds = new Set(completedIds);
  mapCore.visitedNodeIds = new Set(completedIds);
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
  setDisp('turn-display', visible ? 'block' : 'none');
  setDisp('discard-view-btn', visible ? 'inline-flex' : 'none');
  setDisp('retry-btn', visible ? 'flex' : 'none');
  setDisp('message', visible ? 'block' : 'none');
  setDisp('side-buttons', visible ? 'flex' : 'none');
  setDisp('energy-hud', visible ? 'flex' : 'none');
  setDisp('pass-btn', visible ? 'flex' : 'none');
  if (!visible) {
    setDisp('action-ui', 'none');
    setDisp('translate-dist-hud', 'none');
    setDisp('boss-hud', 'none');
  }
  updateDeckUI();
}

export function showMapScreen(instantScroll = false) {
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.activeShopState = null;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('title-screen', 'none');
  setDisp('clear-screen', 'none');
  setDisp('shop-screen', 'none');
  setDisp('rest-screen', 'none');
  setDisp('event-screen', 'none');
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
  setTimeout(() => scrollToMapActiveFloor(instantScroll), 30);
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
    showMapScreen(false);
    if (typeof mapHooks.onMapNodeCompleted === 'function') {
      mapHooks.onMapNodeCompleted();
    }
  } finally {
    gameState.isReturningToMap = false;
  }
}

export function getMapNodeCoords(node) {
  const totalFloors = mapCore.totalFloors;
  const maxLane = 5;
  const mapWidth = maxLane * MAP_LAYOUT.laneSpacing;
  const totalHeight = (totalFloors - 1) * MAP_LAYOUT.floorHeight + MAP_LAYOUT.paddingTop + MAP_LAYOUT.paddingBottom;
  const x = MAP_LAYOUT.paddingLeft + node.lane * MAP_LAYOUT.laneSpacing;
  const y = totalHeight - MAP_LAYOUT.paddingBottom - (node.floor - 1) * MAP_LAYOUT.floorHeight;
  return {
    x,
    y,
    totalWidth: mapWidth + MAP_LAYOUT.paddingLeft + MAP_LAYOUT.paddingRight,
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
  const { x, y } = getMapNodeCoords(node);
  const meta = MAP_NODE_META[node.type];
  const wave = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
  wave.setAttribute('points', createMapHexPoints(x, y, MAP_LAYOUT.hexRadius));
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
  const sampleCoord = getMapNodeCoords(mapCore.floors[0][0]);
  const width = sampleCoord.totalWidth;
  const height = sampleCoord.totalHeight;
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  wrap.style.width = `${width}px`;
  wrap.style.height = `${height}px`;
  const bossNode = mapCore.floors[mapCore.totalFloors - 1][0];
  const bossCoord = getMapNodeCoords(bossNode);
  if (gameState.mapBlackHoleVortex) {
    gameState.mapBlackHoleVortex.setTarget(bossCoord.x, bossCoord.y, width, height);
  }
  const availableIds = mapCore.getAvailableNodeIds();
  const currentNode = mapCore.currentNodeId ? mapCore.nodeMap.get(mapCore.currentNodeId) : null;
  const activeFloor = currentNode ? Math.min(18, currentNode.floor + 1) : 1;
  $('stage-display').innerText = `${activeFloor}F`;
  const guideBanner = $('map-guide-banner');
  if (guideBanner) {
    guideBanner.innerText = `${activeFloor}F のルートノードを選択してください`;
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
  const bandGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  for (let f = 1; f <= mapCore.totalFloors; f++) {
    const y = height - MAP_LAYOUT.paddingBottom - (f - 1) * MAP_LAYOUT.floorHeight;
    const bandH = MAP_LAYOUT.floorHeight * 0.78;
    const isNextFloor = (f === activeFloor);
    const isCurrentFloor = (currentNode && f === currentNode.floor);
    const isBossFloor = (f === mapCore.totalFloors);
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', 36);
    rect.setAttribute('y', y - bandH / 2);
    rect.setAttribute('width', width - 72);
    rect.setAttribute('height', bandH);
    rect.setAttribute('rx', 16);
    rect.setAttribute('fill', isBossFloor ? 'rgba(255, 136, 0, 0.025)' : (isNextFloor ? 'rgba(0, 240, 255, 0.065)' : (isCurrentFloor ? 'rgba(180, 85, 255, 0.05)' : 'rgba(255,255,255,0.015)')));
    rect.setAttribute('stroke', isBossFloor ? 'rgba(255, 136, 0, 0.25)' : (isNextFloor ? 'rgba(0, 240, 255, 0.35)' : 'rgba(255,255,255,0.05)'));
    rect.setAttribute('stroke-width', (isNextFloor || isBossFloor) ? '2' : '1');
    bandGroup.appendChild(rect);
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('x', 76);
    label.setAttribute('y', y + 6);
    label.setAttribute('class', `floor-label ${isNextFloor ? 'floor-label-active' : ''}`);
    if (isBossFloor) label.setAttribute('fill', '#ff9d2e');
    label.textContent = `${f}F`;
    bandGroup.appendChild(label);
  }
  svg.appendChild(bandGroup);
  const edgeGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  for (const floorNodes of mapCore.floors) {
    for (const u of floorNodes) {
      const p1 = getMapNodeCoords(u);
      for (const vid of u.nextIds) {
        const v = mapCore.nodeMap.get(vid);
        const p2 = getMapNodeCoords(v);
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
  for (const floorNodes of mapCore.floors) {
    for (const node of floorNodes) {
      const { x, y } = getMapNodeCoords(node);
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
        pulse.setAttribute('points', createMapHexPoints(x, y, MAP_LAYOUT.hexRadius + 4));
        pulse.setAttribute('class', 'hex-pulse');
        pulse.setAttribute('stroke', isPendingSelected ? '#ffffff' : meta.color);
        g.appendChild(pulse);
      }
      const hex = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      hex.setAttribute('points', createMapHexPoints(x, y, MAP_LAYOUT.hexRadius));
      hex.setAttribute('class', 'hex-outer');
      hex.setAttribute('fill', (isVisited || isPendingSelected) ? meta.color : meta.bg);
      hex.setAttribute('stroke', (isCurrent || isPendingSelected) ? '#ffffff' : meta.color);
      hex.setAttribute('stroke-width', (isCurrent || isPendingSelected) ? '5.5' : (isAvailable || isBoss ? '4' : '2.5'));
      if (isBoss && !isVisited && !isPendingSelected) {
        hex.setAttribute('style', 'filter: drop-shadow(0 0 18px rgba(255, 136, 0, 0.85));');
      }
      g.appendChild(hex);
      const innerHex = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      innerHex.setAttribute('points', createMapHexPoints(x, y, MAP_LAYOUT.hexRadius - 8));
      innerHex.setAttribute('fill', 'none');
      innerHex.setAttribute('stroke', (isVisited || isPendingSelected) ? 'rgba(6,9,19,0.55)' : 'rgba(255,255,255,0.22)');
      innerHex.setAttribute('stroke-width', '1.8');
      g.appendChild(innerHex);
      const iconText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      iconText.setAttribute('x', x);
      iconText.setAttribute('y', y - 4);
      iconText.setAttribute('class', 'node-icon');
      iconText.setAttribute('fill', (isVisited || isPendingSelected) ? '#060913' : meta.color);
      iconText.textContent = meta.icon;
      g.appendChild(iconText);
      const subText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      subText.setAttribute('x', x);
      subText.setAttribute('y', y + 24);
      subText.setAttribute('class', 'node-sublabel');
      subText.setAttribute('fill', (isVisited || isPendingSelected) ? '#060913' : '#d8e8ff');
      subText.textContent = meta.label;
      g.appendChild(subText);
      if (isAvailable) {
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
  const targetFloor = currentNode ? Math.min(18, currentNode.floor + 1) : 1;
  const targetNode = mapCore.floors[targetFloor - 1][0];
  const { x, y } = getMapNodeCoords(targetNode);
  const top = Math.max(0, y - viewport.clientHeight * 0.58);
  const left = Math.max(0, x - viewport.clientWidth * 0.5);
  viewport.scrollTo({ top, left, behavior: instant ? 'auto' : 'smooth' });
}

const SHOP_CARD_PRICE = { common: 30, strange: 50, rare: 80 };

const SHOP_SKILL_PRICE = { common: 50, strange: 75, rare: 110 };

const SHOP_REMOVE_PRICE = 50;

function setShopStatusMessage(msg, isWarn = false) {
  const el = $('shop-status-msg');
  if (!el) return;
  el.innerText = msg;
  el.style.color = isWarn ? '#ff9ff3' : '#fde68a';
}

export function renderShopScreen() {
  if (!gameState.activeShopState) return;
  updateCreditsUI();
  updateSkillHUD();
  updateDeckUI();
  const cardGrid = $('shop-card-grid');
  if (cardGrid) {
    cardGrid.innerHTML = '';
    gameState.activeShopState.cards.forEach(item => {
      const card = item.card;
      const slot = document.createElement('div');
      const canBuy = !item.sold && (debugState.infiniteCredits || gameState.playerCredits >= item.price);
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
      btn.innerHTML = item.sold ? '✓ SOLD OUT' : `🪙 ${item.price} C で購入`;
      const attemptBuyCard = () => {
        if (item.sold) return;
        if (!debugState.infiniteCredits && gameState.playerCredits < item.price) {
          playErrorSound();
          setShopStatusMessage(`クレジットが不足しています（必要：${item.price} C / 所持：${gameState.playerCredits} C）`, true);
          return;
        }
        playSelectSound();
        if (!debugState.infiniteCredits) gameState.playerCredits -= item.price;
        gameState.persistentDeck.push(createDeckEntry(card.id, false));
        item.sold = true;
        setShopStatusMessage(`カード「${card['カード名']}」をデッキに加えました（-${item.price} C）`);
        renderShopScreen();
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
      const alreadyOwned = hasSkill(sk.id);
      const isDisabled = item.sold || alreadyOwned;
      const canBuy = !isDisabled && (debugState.infiniteCredits || gameState.playerCredits >= item.price);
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
                            <span class="pile-card-rar" style="color:${rarColor}">${rar.toUpperCase()}</span>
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
      btn.innerHTML = item.sold ? '✓ SOLD OUT' : (alreadyOwned ? '✓ 所持済み' : `🪙 ${item.price} C で購入`);
      const attemptBuySkill = () => {
        if (isDisabled) return;
        if (!debugState.infiniteCredits && gameState.playerCredits < item.price) {
          playErrorSound();
          setShopStatusMessage(`クレジットが不足しています（必要：${item.price} C / 所持：${gameState.playerCredits} C）`, true);
          return;
        }
        playSelectSound();
        const skCopy = { ...sk };
        if (gameState.ownedSkills.length < MAX_SKILLS) {
          if (!debugState.infiniteCredits) gameState.playerCredits -= item.price;
          gameState.ownedSkills.push(skCopy);
          mapHooks.applySkillImmediateOnGain(skCopy, true);
          updateHPUI();
          flashSkillHUD(skCopy.id);
          item.sold = true;
          setShopStatusMessage(`スキル「${skCopy['スキル名']}」を獲得しました（-${item.price} C）`);
          renderShopScreen();
        } else {
          openSkillReplaceModal(skCopy, (replaced) => {
            if (replaced) {
              if (!debugState.infiniteCredits) gameState.playerCredits -= item.price;
              item.sold = true;
              updateHPUI();
              setShopStatusMessage(`スキル「${skCopy['スキル名']}」に入れ替えました（-${item.price} C）`);
            } else {
              setShopStatusMessage(`スキル「${skCopy['スキル名']}」の購入をキャンセルしました`);
            }
            renderShopScreen();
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
    const canRemoveSkill = gameState.ownedSkills.length > 0 && (debugState.infiniteCredits || gameState.playerCredits >= SHOP_REMOVE_PRICE);
    const skService = document.createElement('div');
    skService.className = 'shop-service-card' + (canRemoveSkill ? ' can-buy' : '');
    skService.innerHTML = `
            <div>
                <div class="shop-service-top">
                    <div class="shop-service-title">🗑️ スキル削除</div>
                    <span class="shop-service-limit">回数無制限</span>
                </div>
                <p class="shop-service-desc">所持しているスキルを1つ選んで削除します（現在所持：${gameState.ownedSkills.length} / ${MAX_SKILLS} 個）。</p>
            </div>
        `;
    const skRemBtn = document.createElement('button');
    skRemBtn.className = 'shop-price-btn' + (!canRemoveSkill && gameState.ownedSkills.length > 0 ? ' unaffordable' : '');
    skRemBtn.disabled = gameState.ownedSkills.length === 0;
    skRemBtn.innerHTML = gameState.ownedSkills.length === 0 ? '削除できるスキルがありません' : `🪙 ${SHOP_REMOVE_PRICE} C でスキル削除`;
    skRemBtn.onclick = () => {
      if (gameState.ownedSkills.length === 0) return;
      if (!debugState.infiniteCredits && gameState.playerCredits < SHOP_REMOVE_PRICE) {
        playErrorSound();
        setShopStatusMessage(`クレジットが不足しています（必要：${SHOP_REMOVE_PRICE} C / 所持：${gameState.playerCredits} C）`, true);
        return;
      }
      playSelectSound();
      openSkillRemoveModal(removedSk => {
        if (removedSk) {
          if (!debugState.infiniteCredits) gameState.playerCredits -= SHOP_REMOVE_PRICE;
          setShopStatusMessage(`スキル「${removedSk['スキル名']}」を削除しました（-${SHOP_REMOVE_PRICE} C）`);
        } else {
          setShopStatusMessage('スキル削除をキャンセルしました');
        }
        renderShopScreen();
      });
    };
    skService.appendChild(skRemBtn);
    serviceGrid.appendChild(skService);
    const cardRemoveSold = Boolean(gameState.activeShopState.cardRemoveSold);
    const canRemoveCard = !cardRemoveSold && gameState.persistentDeck.length > 1 && (debugState.infiniteCredits || gameState.playerCredits >= SHOP_REMOVE_PRICE);
    const cdService = document.createElement('div');
    cdService.className = 'shop-service-card' + (cardRemoveSold ? ' sold-out' : (canRemoveCard ? ' can-buy' : ''));
    cdService.innerHTML = `
            <div>
                <div class="shop-service-top">
                    <div class="shop-service-title">🧹 カード削除</div>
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
    cdRemBtn.innerHTML = cardRemoveSold ? '✓ SOLD OUT' : (gameState.persistentDeck.length <= 1 ? 'デッキが1枚以下のため削除できません' : `🪙 ${SHOP_REMOVE_PRICE} C でカード削除`);
    cdRemBtn.onclick = () => {
      if (cardRemoveSold || gameState.persistentDeck.length <= 1) return;
      if (!debugState.infiniteCredits && gameState.playerCredits < SHOP_REMOVE_PRICE) {
        playErrorSound();
        setShopStatusMessage(`クレジットが不足しています（必要：${SHOP_REMOVE_PRICE} C / 所持：${gameState.playerCredits} C）`, true);
        return;
      }
      playSelectSound();
      openDeckCardRemoveModal({
        title: `🧹 カード削除（${SHOP_REMOVE_PRICE} クレジット）`,
        sub: 'デッキから永続的に削除するカードを1枚選んでください（キャンセル可）',
        onCancel: () => {
          setShopStatusMessage('カード削除をキャンセルしました');
          renderShopScreen();
        },
        onRemoved: cardData => {
          if (!debugState.infiniteCredits) gameState.playerCredits -= SHOP_REMOVE_PRICE;
          gameState.activeShopState.cardRemoveSold = true;
          setShopStatusMessage(`カード「${cardData['カード名']}」をデッキから削除しました（-${SHOP_REMOVE_PRICE} C）`);
          renderShopScreen();
        }
      });
    };
    cdService.appendChild(cdRemBtn);
    serviceGrid.appendChild(cdService);
  }
}

export function openShopScreen(node) {
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('map-screen', 'none');
  setDisp('rest-screen', 'none');
  setDisp('event-screen', 'none');
  setBattleHudVisible(false);
  setDisp('skill-hud', 'flex');
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  $('stage-display').innerText = `${node.floor}F`;
  const lineup = drawShopLineup();
  gameState.activeShopState = {
    floor: node.floor,
    cards: lineup.cards.map(card => ({
    card,
    price: SHOP_CARD_PRICE[card['レアリティ']] || 30,
    sold: false })),
    skills: lineup.skills.map(skill => ({
    skill,
    price: SHOP_SKILL_PRICE[skill['レアリティ']] || 50,
    sold: false })),
    cardRemoveSold: false
  };
  const titleEl = $('shop-screen-title');
  if (titleEl) titleEl.innerText = `◈ ショップ（${node.floor}F）`;
  setShopStatusMessage('クレジットを消費してカード・スキルの購入や削除ができます（併用可）');
  const scrollBody = $('shop-scroll-body');
  if (scrollBody) scrollBody.scrollTop = 0;
  renderShopScreen();
  setDisp('shop-screen', 'flex');
}

function setRestStatusMessage(msg, isWarn = false) {
  const el = $('rest-status-msg');
  if (!el) return;
  el.innerText = msg;
  el.style.color = isWarn ? '#ff9ff3' : '#a7f3d0';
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
  const hasMastery = hasSkill(59);
  const ratio = hasMastery ? 0.5 : 0.3;
  const baseHeal = max(1, M.floor(gameState.maxHP * ratio));
  const totalHeal = baseHeal + (hasSkill(12) ? countSkill(12) : 0);
  const options = [
    {
      id: 'restore',
      icon: '💚',
      title: hasMastery ? 'レストア（HP50%回復＋カード3択）' : 'レストア（最大HPの30%回復）',
      desc: hasMastery
      ? `【レストアマスタリー発動中】HPを ${totalHeal} 回復し、さらにカード3択から1枚獲得します。`
      : `最大HPの30%（HP +${totalHeal}）を回復します。`,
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
      icon: '✨',
      title: 'スキル習得（ランダム3択）',
      desc: 'ランダムな3つのスキルから1つを選んで習得します。',
      disabled: used,
      onChoose: () => {
        playSelectSound();
        openSkillDraftModal({
          title: '✨ 休憩所 - スキル習得',
          sub: '獲得するスキルを1つ選んでください（スキップで休憩所へ戻ります）',
          onComplete: chosen => {
            if (chosen) {
              playSE('rest_select');
              gameState.activeRestState.used = true;
              gameState.activeRestState.chosenId = 'skill_draft';
              setRestStatusMessage(`スキル「${chosen['スキル名']}」を習得しました。「マップへ戻る」で次へ進めます`);
            }
            renderRestScreen();
          }
        });
      }
    },
    {
      id: 'skill_remove',
      icon: '🗑️',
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
        playSelectSound();
        openSkillRemoveModal(removedSk => {
          if (removedSk) {
            playSE('rest_select');
            gameState.activeRestState.used = true;
            gameState.activeRestState.chosenId = 'skill_remove';
            setRestStatusMessage(`スキル「${removedSk['スキル名']}」を削除しました。「マップへ戻る」で次へ進めます`);
          }
          renderRestScreen();
        });
      }
    },
    {
      id: 'card_remove',
      icon: '🧹',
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
        playSelectSound();
        openDeckCardRemoveModal({
          title: '🧹 休憩所 - カードを1枚削除',
          sub: 'デッキから永続的に削除するカードを1枚選んでください（キャンセル可）',
          onCancel: () => {
            renderRestScreen();
          },
          onRemoved: cardData => {
            playSE('rest_select');
            gameState.activeRestState.used = true;
            gameState.activeRestState.chosenId = 'card_remove';
            setRestStatusMessage(`カード「${cardData['カード名']}」をデッキから削除しました。「マップへ戻る」で次へ進めます`);
            renderRestScreen();
          }
        });
      }
    },
    {
      id: 'nothing',
      icon: '🌙',
      title: 'なにもしない',
      desc: '何も行わず静かに体力を整えて先へ進みます。',
      disabled: used,
      onChoose: () => {
        playSE('rest_select');
        gameState.activeRestState.used = true;
        gameState.activeRestState.chosenId = 'nothing';
        setRestStatusMessage('何もせず休憩を終えました。「マップへ戻る」で次へ進めます');
        renderRestScreen();
      }
    }
  ];
  options.forEach(opt => {
    const isChosen = chosenId === opt.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'rest-option-card' + (isChosen ? ' chosen' : (opt.disabled ? ' disabled' : ''));
    card.disabled = opt.disabled;
    card.innerHTML = `<div class="rest-opt-icon">${opt.icon}</div><div class="rest-opt-title">${opt.title}</div><div class="rest-opt-desc">${opt.desc}</div><span class="rest-opt-tag">${isChosen ? '✓ 選択済み' : (used ? '選択不可' : '選択する')}</span>`;
    if (!opt.disabled) {
      card.onclick = opt.onChoose;
    }
    grid.appendChild(card);
  });
  const topBtn = $('rest-leave-top-btn');
  const bottomBtn = $('rest-leave-bottom-btn');
  if (topBtn) topBtn.innerText = used ? 'マップへ戻る ➔' : '何もせずマップへ戻る ➔';
  if (bottomBtn) bottomBtn.innerText = used ? '休憩を終えてマップへ戻る ➔' : '何もせずマップへ戻る ➔';
}

export function openRestScreen(node) {
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('map-screen', 'none');
  setDisp('shop-screen', 'none');
  setDisp('event-screen', 'none');
  setBattleHudVisible(false);
  setDisp('skill-hud', 'flex');
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  $('stage-display').innerText = `${node.floor}F`;
  isLeavingRest = false;
  gameState.activeRestState = { floor: node.floor, used: false, chosenId: null };
  const titleEl = $('rest-screen-title');
  if (titleEl) titleEl.innerText = `✚ 休憩所（${node.floor}F）`;
  setRestStatusMessage('以下の行動から1つだけ選択できます');
  renderRestScreen();
  setDisp('rest-screen', 'flex');
}

const EVENT_SCENARIO_LIST = [
  {
    badge: 'UNKNOWN SIGNAL // NODE-A',
    title: '？ 遺棄された暗号キャッシュ',
    desc: '旧世代ハッカーが残した暗号化データ断片を発見した。解析プロトコルを1つ選択してください。',
    choices: [
      {
        title: '🪙 高速復号（データ回収）',
        desc: 'クレジット +45 C を安全に抽出します。',
        risk: 'リスクなし',
        execute: () => {
          gameState.playerCredits += 45;
          updateCreditsUI();
          return '暗号キャッシュから 45 C を抽出しました。';
        }
      },
      {
        title: '🃏 座標プロトコル抽出',
        desc: 'ランダムなカード3択から1枚を獲得します。',
        risk: 'リスクなし',
        execute: done => {
          openCardRewardSequence(1, () => done('新たな座標変換プロトコルをデッキへ組み込みました。'));
          return null;
        }
      },
      {
        title: '⚡ 過負荷フルスキャン',
        desc: 'HPを2消費して、ランダムなスキル3択から1つを獲得します。',
        risk: '代償: HP -2（現在HP 3以上で選択可）',
        canSelect: () => gameState.currentHP > 2,
        execute: done => {
          damageHP(2);
          openSkillDraftModal({
            title: '⚡ 過負荷スキャン - スキル獲得',
            sub: '抽出した常駐スキルを1つ選択してください',
            onComplete: sk => done(sk ? `スキル「${sk['スキル名']}」をインストールしました。` : 'スキル獲得を見送りました。')
          });
          return null;
        }
      }
    ]
  },
  {
    badge: 'UNKNOWN SIGNAL // NODE-B',
    title: '？ 量子共鳴フィールド',
    desc: '周囲のグリッド空間が安定波長で共鳴している。システム調整方針を1つ選択してください。',
    choices: [
      {
        title: '❤️ 接続安定度の修復',
        desc: 'HPを 4 回復します。',
        risk: 'リスクなし',
        execute: () => {
          const healed = healHP(4, false);
          return `共鳴波長と同調し、HPが ${healed} 回復しました。`;
        }
      },
      {
        title: '🧹 不要コードのパージ',
        desc: 'デッキから不要なカードを1枚永続的に削除します。',
        risk: 'デッキ圧縮（デッキ2枚以上で選択可）',
        canSelect: () => gameState.persistentDeck.length > 1,
        execute: done => {
          openDeckCardRemoveModal({
            title: '🧹 量子パージ - カード削除',
            sub: '削除するカードを1枚選択してください',
            onRemoved: c => done(`「${c['カード名']}」をデッキから完全にパージしました。`),
            onCancel: () => done('パージをキャンセルしました。')
          });
          return null;
        }
      },
      {
        title: '💎 最大容量の拡張',
        desc: '最大HP +2（現在HPも+2）を獲得します。',
        risk: '恒久強化',
        execute: () => {
          gameState.maxHP += 2;
          healHP(2, false);
          return 'システム容量を拡張し、最大HPが 2 上昇しました。';
        }
      }
    ]
  },
  {
    badge: 'UNKNOWN SIGNAL // NODE-C',
    title: '？ 対称軸の異常観測点',
    desc: '空間の対称軸が二重に干渉し、エネルギー残滓が結晶化している。どのように干渉しますか？',
    choices: [
      {
        title: '🎲 乱数テーブル再調整',
        desc: 'カード＆スキルのRARE出現率を +8% 上昇させます。',
        risk: 'ドロップ率強化',
        execute: () => {
          gameState.cardRareDropRate = (gameState.cardRareDropRate || 0) + 8;
          gameState.skillRareDropRate = (gameState.skillRareDropRate || 0) + 8;
          return '観測アルゴリズムを最適化し、カード・スキルのRARE出現率が +8% 上昇しました。';
        }
      },
      {
        title: '↩ バックアップバッファ回収',
        desc: '最大UNDO回数 +1 を獲得します。',
        risk: '操作支援強化',
        execute: () => {
          gameState.maxUndoCount += 1;
          gameState.totalUndoCount += 1;
          return '補助メモリを確保し、最大UNDO回数が +1 増加しました。';
        }
      },
      {
        title: '⏭️ 干渉せず通過する',
        desc: '安全に信号域を離脱し、クレジット +20 C を得ます。',
        risk: '安全離脱',
        execute: () => {
          gameState.playerCredits += 20;
          updateCreditsUI();
          return '異常領域を安全に通過し、観測データ報酬 20 C を得ました。';
        }
      }
    ]
  }
];

export function openEventScreen(node) {
  gameState.isMapMode = true;
  gameState.isBossStage = false;
  gameState.currentPhase = PHASE.MAIN;
  setDisp('map-screen', 'none');
  setDisp('shop-screen', 'none');
  setDisp('rest-screen', 'none');
  setBattleHudVisible(false);
  setDisp('skill-hud', 'flex');
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  $('stage-display').innerText = `${node.floor}F`;

  const ev = EVENT_SCENARIO_LIST[(node.floor + M.floor(sRnd() * EVENT_SCENARIO_LIST.length)) % EVENT_SCENARIO_LIST.length];
  const badgeEl = $('event-floor-badge');
  const titleEl = $('event-main-title');
  const descEl = $('event-desc-text');
  const grid = $('event-choices-grid');
  const resultBox = $('event-result-box');
  const proceedBtn = $('event-proceed-btn');

  if (badgeEl) badgeEl.innerText = `${node.floor}F / ${ev.badge}`;
  if (titleEl) titleEl.innerText = ev.title;
  if (descEl) descEl.innerText = ev.desc;
  if (resultBox) {
    resultBox.style.display = 'none';
    resultBox.innerText = '';
  }
  if (proceedBtn) proceedBtn.style.display = 'none';

  if (grid) {
    grid.innerHTML = '';
    let resolved = false;
    const completeChoice = msg => {
      if (resultBox) {
        resultBox.innerText = msg;
        resultBox.style.display = 'block';
      }
      if (proceedBtn) proceedBtn.style.display = 'inline-block';
    };

    ev.choices.forEach(ch => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'event-choice-btn';
      const selectable = typeof ch.canSelect === 'function' ? ch.canSelect() : true;
      btn.disabled = !selectable;
      btn.innerHTML = `
        <div style="font-weight:900;font-size:1.02rem;color:#f5d0fe">${ch.title}</div>
        <div style="font-size:.86rem;color:#e2e8f0;line-height:1.45">${ch.desc}</div>
        <div style="font-size:.76rem;font-weight:800;color:${selectable ? '#7dd3fc' : '#f87171'};margin-top:auto">${ch.risk}</div>
      `;
      btn.onclick = () => {
        if (resolved || btn.disabled) return;
        resolved = true;
        playSelectSound();
        Array.from(grid.children).forEach(el => { el.disabled = true; });
        btn.style.borderColor = '#00ffff';
        btn.style.boxShadow = '0 0 20px rgba(0, 255, 255, 0.45)';
        const syncMsg = ch.execute(asyncMsg => completeChoice(asyncMsg));
        if (typeof syncMsg === 'string') {
          completeChoice(syncMsg);
        }
      };
      grid.appendChild(btn);
    });
  } else if (proceedBtn) {
    proceedBtn.style.display = 'inline-block';
  }

  setDisp('event-screen', 'flex');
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
  $('stage-display').innerText = `${node.floor}F`;
  const seMap = {
    normal: 'node_normal',
    hard: 'node_hard',
    shop: 'node_shop',
    rest: 'node_rest',
    event: 'node_event',
    boss: 'sonar_start'
  };
  playSE(seMap[node.type] || 'select');
  renderMapScreen();
  mapHooks.scheduleStageTimer(() => {
    gameState.mapPendingNodeId = null;
    if (!gameState.isMapMode || gameState.currentMapNodeId !== node.id) return;
    switch (node.type) {
      case 'normal': {
        const idx = node.floor === 1 ? 0 : pickStageIndexFromPool([0, 1, 2], gameState.lastNormalStageIdx);
        gameState.lastNormalStageIdx = idx;
        gameState.currentStageIdx = idx;
        mapHooks.loadStage(idx, false);
        break;
      }
      case 'hard': {
        const idx = pickStageIndexFromPool([3, 4, 5], gameState.lastHardStageIdx);
        gameState.lastHardStageIdx = idx;
        gameState.currentStageIdx = idx;
        mapHooks.loadStage(idx, false);
        break;
      }
      case 'boss':
        mapHooks.startLastNodeBattle();
        break;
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
  playSelectSound();
  setDisp('rest-screen', 'none');
  gameState.activeRestState = null;
  completeCurrentMapNodeAndReturn();
};
$('rest-leave-top-btn').onclick = leaveRestScreen;
$('rest-leave-bottom-btn').onclick = leaveRestScreen;

$('event-proceed-btn').onclick = () => {
  if (gameState.isReturningToMap) return;
  playSelectSound();
  setDisp('event-screen', 'none');
  completeCurrentMapNodeAndReturn();
};

const leaveShopScreen = () => {
  if (gameState.isReturningToMap) return;
  playSelectSound();
  setDisp('shop-screen', 'none');
  gameState.activeShopState = null;
  completeCurrentMapNodeAndReturn();
};
$('shop-leave-top-btn').onclick = leaveShopScreen;
$('shop-leave-bottom-btn').onclick = leaveShopScreen;
$('btn-map-peek-boss').onclick = () => {
  playSelectSound();
  scrollToMapFloor(18, false);
};
$('btn-map-scroll-current').onclick = () => {
  playSelectSound();
  scrollToMapActiveFloor(false);
};
