// ホーム（シングルモード拠点）画面・4択依頼選択・作戦ブリーフィング・ホログラム地球儀背景モジュール
// 依存先：./masters.js, ./map-core.js, ./save-profile.js, ./audio.js, ./ui-overlays.js のみ（DAG遵守）

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  CARD_MASTER,
  SKILL_MASTER,
  DIFFICULTY_MASTER,
  SUPPORT_UPGRADE_MASTER,
  ACHIEVEMENT_MASTER,
  BOSS_SPECIAL_RULES_POOL,
  DANGER_RANK_CONFIG,
  UI_THEME_MASTER,
  CONTRACT_FLAVOR_MASTER,
  HACKER_RANK_TABLE,
  getDifficultyConfig,
  getSupportCostPt,
  getUiThemeById,
  isEntityDefaultUnlocked,
  formatXpMultiplier,
} from './masters.js';
import { MapCore } from './map-core.js';
import {
  BASE_DIFFICULTY_CAP,
  getProfileRankInfo,
  getMissionDifficultyCap,
  evaluateSupportLoadout,
  isEntityUnlocked,
  calculateRunClearXp,
  loadProfileFromStorage,
  saveProfileToStorage,
  loadRunFromStorage,
  summarizeRunSave,
  exportSaveToJsonString,
  parseAndValidateSaveJson,
  importValidatedSaveBundle,
  markHomeMailAsRead,
  hasUnreadStoryHomeMail,
  getUnreadStoryHomeMails,
} from './save-profile.js';
import { playSelectSound, playClickSound, playErrorSound, playBgm, unlockAudio, setBgmVolume, setSeVolume, playStageEnterTransitionSE, playSupportUpgradeToggleSound } from './audio.js';
import { showToast, hideKwTooltip, showEuclidMessage, showEuclidDirectMessage, setEuclidAvatarLiteMode, openPlayGuideModal, triggerPlayGuideEvents, syncPlayGuideControlsUI, resetAllSeenPlayGuides, renderBossRuleChipsHtml, getDifficultyStarsHtml, renderContractDetailHtml, playCommDialogue } from './ui-overlays.js';

const $ = (id) => document.getElementById(id);

const NODE_COLOR_MAP = {
  normal: '#00f0ff',
  hard: '#ff2a7a',
  event: '#b455ff',
  rest: '#00e68a',
  shop: '#ffbe2e',
  boss: '#ff8800',
};

const NODE_JP_MAP = {
  normal: '通常',
  hard: 'ハード',
  event: 'イベント',
  rest: 'セーフゾーン',
  shop: 'ショップ',
  boss: 'ラスト',
};

// 大陸ポリゴン・ネットワーク軌道・実在都市圏プール（03_hologram_globe.html ベース）
const WORLD_POLYGONS = [
  [[-168,66],[-162,70],[-140,70],[-125,70],[-110,68],[-94,68],[-82,63],[-78,53],[-64,60],[-55,52],[-66,44],[-71,41],[-76,35],[-81,30],[-81,25],[-84,30],[-90,29],[-97,26],[-96,19],[-87,21],[-88,16],[-83,10],[-78,8],[-82,8],[-87,13],[-93,15],[-105,20],[-110,24],[-114,31],[-117,33],[-122,37],[-124,42],[-124,48],[-131,54],[-140,60],[-152,60],[-162,55],[-166,60]],
  [[-52,60],[-42,60],[-34,68],[-20,74],[-18,81],[-36,83],[-54,81],[-68,76],[-56,70],[-52,65]],
  [[-78,9],[-72,12],[-62,10],[-50,2],[-35,-6],[-38,-14],[-41,-22],[-48,-28],[-54,-34],[-62,-39],[-66,-46],[-68,-54],[-73,-54],[-75,-46],[-72,-36],[-71,-24],[-75,-15],[-81,-5],[-79,2]],
  [[-9,37],[-9,43],[-2,43],[-4,48],[2,51],[8,54],[9,57],[5,61],[12,66],[20,70],[30,70],[42,67],[55,69],[68,72],[86,74],[105,77],[125,73],[145,71],[170,68],[178,65],[165,60],[160,52],[150,59],[140,54],[135,44],[129,35],[126,38],[122,40],[120,35],[122,31],[118,24],[109,20],[109,12],[103,10],[100,14],[104,2],[99,6],[96,16],[89,22],[80,14],[77,8],[72,20],[67,25],[58,25],[50,29],[56,22],[52,16],[44,13],[38,22],[33,30],[36,36],[27,37],[26,41],[23,37],[19,41],[14,45],[16,40],[12,42],[8,44],[3,42],[-2,36],[-6,36]],
  [[-6,50],[2,51],[0,54],[-2,58],[-6,58],[-8,54],[-10,52]],
  [[130,31],[133,33],[136,34],[140,35],[142,39],[145,43],[142,45],[140,42],[138,38],[134,36],[130,34]],
  [[-17,15],[-13,28],[-6,35],[10,37],[12,33],[22,32],[32,31],[38,21],[43,12],[51,11],[45,2],[40,-6],[40,-15],[35,-24],[28,-33],[18,-34],[14,-22],[12,-12],[9,-1],[9,4],[2,6],[-8,5],[-16,11]],
  [[44,-25],[47,-25],[50,-14],[48,-12],[44,-18]],
  [[114,-22],[122,-17],[131,-12],[136,-12],[142,-11],[146,-18],[153,-27],[150,-37],[140,-38],[132,-32],[122,-34],[115,-34],[113,-26]],
  [[167,-46],[171,-44],[178,-37],[174,-35],[171,-41],[166,-45]],
  [[96,5],[105,-6],[116,-8],[114,-6],[104,-1],[98,2]],
  [[109,2],[118,5],[117,-3],[111,-3]],
  [[131,-2],[141,-3],[150,-9],[146,-10],[136,-6]],
  [[120,18],[124,15],[126,7],[122,7],[120,14]],
  [[-180,-72],[-150,-76],[-110,-74],[-70,-68],[-58,-64],[-40,-72],[-10,-70],[20,-70],[50,-67],[80,-68],[110,-66],[140,-67],[170,-72],[180,-72],[180,-85],[-180,-85]],
];

const NET_NODES = [
  { id: 'TYO', lon: 139.7, lat: 35.7, label: 'TOKYO' },
  { id: 'SFO', lon: -122.4, lat: 37.8, label: 'SAN FRANCISCO' },
  { id: 'NYC', lon: -74.0, lat: 40.7, label: 'NEW YORK' },
  { id: 'LON', lon: -0.1, lat: 51.5, label: 'LONDON' },
  { id: 'ZRH', lon: 8.5, lat: 47.4, label: 'ZURICH' },
  { id: 'ARC', lon: 15.5, lat: 72.0, label: 'SVALBARD' },
  { id: 'SIN', lon: 103.8, lat: 1.3, label: 'SINGAPORE' },
  { id: 'SYD', lon: 151.2, lat: -33.9, label: 'SYDNEY' },
  { id: 'SAO', lon: -46.6, lat: -23.5, label: 'SAO PAULO' },
  { id: 'CPT', lon: 18.4, lat: -33.9, label: 'CAPE TOWN' },
  { id: 'DXB', lon: 55.3, lat: 25.2, label: 'DUBAI' },
  { id: 'ANC', lon: -149.9, lat: 61.2, label: 'ANCHORAGE' },
];
const NET_LINKS = [
  [0,1],[0,6],[0,7],[0,11],[1,2],[1,11],[1,8],[2,3],[2,8],[2,5],
  [3,4],[3,5],[3,9],[4,5],[4,10],[4,9],[6,7],[6,10],[9,10],[8,9],
];

const WORLD_CITY_POOL = [
  { city: 'TOKYO', lon: 139.7, lat: 35.7 },
  { city: 'OSAKA', lon: 135.5, lat: 34.7 },
  { city: 'SEOUL', lon: 127.0, lat: 37.6 },
  { city: 'SINGAPORE', lon: 103.8, lat: 1.3 },
  { city: 'SYDNEY', lon: 151.2, lat: -33.9 },
  { city: 'DUBAI', lon: 55.3, lat: 25.2 },
  { city: 'MUMBAI', lon: 72.9, lat: 19.1 },
  { city: 'CAIRO', lon: 31.2, lat: 30.0 },
  { city: 'CAPE TOWN', lon: 18.4, lat: -33.9 },
  { city: 'ZURICH', lon: 8.5, lat: 47.4 },
  { city: 'LONDON', lon: -0.1, lat: 51.5 },
  { city: 'PARIS', lon: 2.4, lat: 48.9 },
  { city: 'BERLIN', lon: 13.4, lat: 52.5 },
  { city: 'STOCKHOLM', lon: 18.1, lat: 59.3 },
  { city: 'SVALBARD', lon: 15.5, lat: 72.0 },
  { city: 'REYKJAVIK', lon: -21.9, lat: 64.1 },
  { city: 'NEW YORK', lon: -74.0, lat: 40.7 },
  { city: 'TORONTO', lon: -79.4, lat: 43.7 },
  { city: 'SAN FRANCISCO', lon: -122.4, lat: 37.8 },
  { city: 'SAO PAULO', lon: -46.6, lat: -23.5 },
  { city: 'ANCHORAGE', lon: -149.9, lat: 61.2 },
];

const ROLE_COLOR_MAP = {
  SAFE: '#38BDF8',
  STANDARD: '#34D399',
  HIGH_RISK: '#FB7185',
};

let metaHooks = {
  getProfile: () => loadProfileFromStorage(),
  setProfile: () => {},
  onLaunchRun: () => {},
  onResumeRun: () => {},
  onOpenCodex: () => {},
  onOpenArchive: () => {},
  onOpenProfile: () => {},
  onBackToTitle: () => {},
  setRenderQuality: () => {},
};

let selectedUpgradeIds = [];
let contractCandidates = [];
let selectedContractIdx = 0;
let lastGeneratedMissionCap = null;
let pendingImportContext = null;
let globeShowPins = false;

function escapeHtmlSimple(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getDifficultyCategory(diff) {
  if (diff >= 8) return { label: '高難度', color: '#FB7185' };
  if (diff >= 4) return { label: '標準', color: '#34D399' };
  return { label: '安全', color: '#38BDF8' };
}

/** グローバル PRNG を汚さないローカルシード付き乱数生成器 */
function createLocalRng(seed) {
  let state = (Math.abs(Math.floor(seed)) % 2147483647) || 123456789;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function setScreenDisplay(id, val) {
  const el = $(id);
  if (el) el.style.display = val;
}

function getEffectiveProfile() {
  return metaHooks.getProfile() || loadProfileFromStorage();
}

function getDifficultyCap(profile) {
  return getMissionDifficultyCap(profile);
}

// ============================================================================
// ホログラム地球儀（疑似3D正射影球体）背景エンジン
// ============================================================================

const DEG = Math.PI / 180;
const globeRuntime = {
  initialized: false,
  running: false,
  rafId: null,
  canvas: null,
  ctx: null,
  width: 1280,
  height: 720,
  dpr: 1,
  lowQuality: false,
  accent: '#38BDF8',
  sub: '#0284C7',
  alt: '#F472B6',
  bg1: '#030812',
  bg2: '#0A172B',
  rotLon: 120 * DEG,
  rotLat: 24 * DEG,
  tRotLon: null,
  tRotLat: 24 * DEG,
  zoom: 1.0,
  tZoom: 1.0,
  panels: [],
  ripples: [],
  packets: [],
  lastTime: 0,
  autoRippleTimer: 0,
};

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi + 1e-9) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

function isLand(lon, lat) {
  for (let i = 0; i < WORLD_POLYGONS.length; i++) {
    if (pointInPoly(lon, lat, WORLD_POLYGONS[i])) return true;
  }
  return false;
}

function hexToRgb(hex) {
  const raw = String(hex || '#38BDF8').trim();
  if (raw.toLowerCase().startsWith('rgb')) {
    const openIdx = raw.indexOf('(');
    const closeIdx = raw.lastIndexOf(')');
    if (openIdx !== -1 && closeIdx > openIdx) {
      const parts = raw.slice(openIdx + 1, closeIdx).split(',').map((v) => Number(v.trim()));
      if (parts.length >= 3 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && Number.isFinite(parts[2])) {
        return [parts[0], parts[1], parts[2]];
      }
    }
  }
  const clean = raw.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return [56, 189, 248];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

function clampNum(v, minVal, maxVal) {
  return v < minVal ? minVal : (v > maxVal ? maxVal : v);
}

function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function sphToScreen(lonDeg, latDeg, altMult = 1.0) {
  const phi = latDeg * DEG;
  const lam = lonDeg * DEG - globeRuntime.rotLon;
  const cp = Math.cos(phi), sp = Math.sin(phi);
  const x1 = cp * Math.sin(lam);
  const y1 = sp;
  const z1 = cp * Math.cos(lam);

  const cl = Math.cos(globeRuntime.rotLat), sl = Math.sin(globeRuntime.rotLat);
  const y2 = y1 * cl - z1 * sl;
  const z2 = y1 * sl + z1 * cl;

  const R = Math.min(globeRuntime.width, globeRuntime.height) * 0.36 * globeRuntime.zoom;
  return [
    globeRuntime.width * 0.5 + x1 * R * altMult,
    globeRuntime.height * 0.51 - y2 * R * altMult,
    z2,
    R,
  ];
}

function spawnGlobeRipple(lon, lat, color = null) {
  globeRuntime.ripples.push({ lon, lat, r: 0, maxR: 72, speed: 34, color });
}

function resizeGlobeCanvas() {
  const canvas = globeRuntime.canvas;
  if (!canvas || !globeRuntime.ctx) return;
  globeRuntime.width = window.innerWidth || 1280;
  globeRuntime.height = window.innerHeight || 720;
  globeRuntime.dpr = globeRuntime.lowQuality ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(globeRuntime.width * globeRuntime.dpr);
  canvas.height = Math.floor(globeRuntime.height * globeRuntime.dpr);
  globeRuntime.ctx.setTransform(globeRuntime.dpr, 0, 0, globeRuntime.dpr, 0, 0);
}

function initGlobeEngineOnce() {
  if (globeRuntime.initialized) return;
  const canvas = $('meta-globe-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  globeRuntime.initialized = true;
  globeRuntime.canvas = canvas;
  globeRuntime.ctx = ctx;

  for (let lat = -76; lat <= 78; lat += 6) {
    const cosLat = Math.max(0.22, Math.cos(lat * DEG));
    const stepLon = 6 / cosLat;
    for (let lon = -180; lon < 180; lon += stepLon) {
      if (isLand(lon, lat)) {
        const phi = lat * DEG, lam = lon * DEG;
        globeRuntime.panels.push({
          lon,
          lat,
          phi,
          lam,
          x0: Math.cos(phi) * Math.sin(lam),
          y0: Math.sin(phi),
          z0: Math.cos(phi) * Math.cos(lam),
          glow: 0,
          timer: Math.random() * 8,
        });
      }
    }
  }

  for (let i = 0; i < 22; i++) {
    globeRuntime.packets.push({
      linkIdx: i % NET_LINKS.length,
      t: Math.random(),
      speed: 0.16 + Math.random() * 0.16,
    });
  }

  window.addEventListener('resize', resizeGlobeCanvas);
  resizeGlobeCanvas();
}

function focusGlobeOnMission(cand, triggerRipple = true) {
  if (!cand) {
    globeRuntime.tRotLon = null;
    globeRuntime.tRotLat = 24 * DEG;
    globeRuntime.tZoom = 1.0;
    return;
  }
  globeRuntime.tRotLon = cand.lon * DEG;
  globeRuntime.tRotLat = clampNum(cand.lat * DEG, -1.15, 1.15);
  globeRuntime.tZoom = 1.62;
  if (triggerRipple) {
    spawnGlobeRipple(cand.lon, cand.lat, cand.pinColor || globeRuntime.accent);
  }
}

function drawGlobeFrame(now) {
  if (!globeRuntime.running || !globeRuntime.ctx) return;
  const ctx = globeRuntime.ctx;
  const dt = Math.min(0.05, Math.max(0.001, (now - (globeRuntime.lastTime || now)) / 1000));
  globeRuntime.lastTime = now;

  if (globeRuntime.tRotLon !== null) {
    globeRuntime.rotLon += angleDiff(globeRuntime.rotLon, globeRuntime.tRotLon) * Math.min(1, dt * 4.5);
  } else {
    globeRuntime.rotLon += dt * 0.14;
  }
  globeRuntime.rotLat = lerpNum(globeRuntime.rotLat, globeRuntime.tRotLat, dt * 4.0);
  globeRuntime.zoom = lerpNum(globeRuntime.zoom, globeRuntime.tZoom, dt * 4.0);

  globeRuntime.autoRippleTimer += dt;
  if (globeRuntime.autoRippleTimer > 2.3) {
    globeRuntime.autoRippleTimer = 0;
    const panels = globeRuntime.panels;
    if (panels.length) {
      const p = panels[Math.floor(Math.random() * panels.length)];
      if (p) spawnGlobeRipple(p.lon, p.lat, null);
    }
  }

  const W = globeRuntime.width;
  const H = globeRuntime.height;
  const cx = W * 0.5;
  const cy = H * 0.51;
  const R = Math.min(W, H) * 0.36 * globeRuntime.zoom;

  ctx.fillStyle = globeRuntime.bg1;
  ctx.fillRect(0, 0, W, H);

  // 球体大気グロー
  const halo = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R * 1.24);
  halo.addColorStop(0, rgba(globeRuntime.sub, 0.18));
  halo.addColorStop(0.75, rgba(globeRuntime.accent, 0.08));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.24, 0, Math.PI * 2);
  ctx.fill();

  // 球体ベース
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = rgba(globeRuntime.bg2, 0.72);
  ctx.fill();
  ctx.strokeStyle = rgba(globeRuntime.accent, 0.45);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 球面緯線・経線
  ctx.save();
  for (let lat = -60; lat <= 60; lat += 20) {
    ctx.beginPath();
    let started = false;
    for (let lon = -180; lon <= 180; lon += 10) {
      const [sx, sy, z] = sphToScreen(lon, lat, 1.0);
      if (z > 0) {
        if (!started) { ctx.moveTo(sx, sy); started = true; }
        else ctx.lineTo(sx, sy);
      } else {
        started = false;
      }
    }
    ctx.strokeStyle = lat === 0 ? rgba(globeRuntime.accent, 0.30) : rgba(globeRuntime.accent, 0.12);
    ctx.lineWidth = lat === 0 ? 1.2 : 0.75;
    ctx.stroke();
  }
  for (let lon = -180; lon < 180; lon += 20) {
    ctx.beginPath();
    let started = false;
    for (let lat = -80; lat <= 80; lat += 10) {
      const [sx, sy, z] = sphToScreen(lon, lat, 1.0);
      if (z > 0) {
        if (!started) { ctx.moveTo(sx, sy); started = true; }
        else ctx.lineTo(sx, sy);
      } else {
        started = false;
      }
    }
    ctx.strokeStyle = rgba(globeRuntime.accent, 0.11);
    ctx.lineWidth = 0.75;
    ctx.stroke();
  }
  ctx.restore();

  for (let i = globeRuntime.ripples.length - 1; i >= 0; i--) {
    globeRuntime.ripples[i].r += globeRuntime.ripples[i].speed * dt;
    if (globeRuntime.ripples[i].r > globeRuntime.ripples[i].maxR) globeRuntime.ripples.splice(i, 1);
  }

  const tSec = now * 0.001;
  const sel = globeShowPins ? (contractCandidates[selectedContractIdx] || null) : null;
  const cl = Math.cos(globeRuntime.rotLat), sl = Math.sin(globeRuntime.rotLat);

  // 球面パネル描画
  for (let i = 0; i < globeRuntime.panels.length; i++) {
    const p = globeRuntime.panels[i];
    p.timer -= dt;
    if (p.timer <= 0) {
      p.timer = 2.0 + Math.random() * 8.0;
      p.glow = 0.85;
    }
    p.glow = Math.max(0, p.glow - dt * 0.85);

    const lam = p.lam - globeRuntime.rotLon;
    const cp = Math.cos(p.phi);
    const x1 = cp * Math.sin(lam);
    const y1 = p.y0;
    const z1 = cp * Math.cos(lam);
    const y2 = y1 * cl - z1 * sl;
    const z2 = y1 * sl + z1 * cl;

    if (z2 < -0.15) continue;
    const isBackHemi = z2 < 0;

    let wave = 0;
    let wCol = globeRuntime.accent;
    for (let j = 0; j < globeRuntime.ripples.length; j++) {
      const rp = globeRuntime.ripples[j];
      const dLon = Math.min(Math.abs(p.lon - rp.lon), 360 - Math.abs(p.lon - rp.lon));
      const d = Math.hypot(dLon * Math.cos(p.phi), p.lat - rp.lat);
      const b = Math.abs(d - rp.r);
      if (b < 9) {
        const s = (1 - b / 9) * (1 - rp.r / rp.maxR);
        if (s > wave) {
          wave = s;
          if (rp.color) wCol = rp.color;
        }
      }
    }

    let tBoost = 0;
    if (sel) {
      const dLon = Math.min(Math.abs(p.lon - sel.lon), 360 - Math.abs(p.lon - sel.lon));
      const ds = Math.hypot(dLon * Math.cos(p.phi), p.lat - sel.lat);
      if (ds < 22) tBoost = 1 - ds / 22;
    }

    const sx = cx + x1 * R;
    const sy = cy - y2 * R;
    const flipCos = wave > 0.02 ? Math.cos(wave * Math.PI) : 1;
    const isFlipped = flipCos < 0;
    const sz = R * 0.036 * (0.45 + 0.55 * Math.max(0, z2));
    const col = tBoost > 0.2 ? sel.pinColor : (isFlipped ? globeRuntime.alt : wCol);
    const hemiMult = isBackHemi ? 0.14 : (0.35 + 0.65 * z2);
    const alpha = clampNum((0.24 + p.glow * 0.6 + wave * 0.72 + tBoost * 0.65) * hemiMult, 0.06, 0.96);

    ctx.fillStyle = rgba(col, alpha * 0.55);
    ctx.strokeStyle = rgba(col, alpha);
    ctx.lineWidth = (wave > 0.2 || tBoost > 0.25) ? 1.2 : 0.65;
    ctx.beginPath();
    ctx.rect(
      sx - sz * Math.max(0.15, Math.abs(flipCos)),
      sy - sz,
      sz * 2 * Math.max(0.15, Math.abs(flipCos)),
      sz * 2
    );
    ctx.fill();
    if (!isBackHemi) ctx.stroke();
  }

  // 衛星軌道アークネットワーク
  for (let i = 0; i < NET_LINKS.length; i++) {
    const a = NET_NODES[NET_LINKS[i][0]];
    const b = NET_NODES[NET_LINKS[i][1]];
    ctx.beginPath();
    let drawing = false;
    const segs = globeRuntime.lowQuality ? 12 : 20;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const lon = lerpNum(a.lon, b.lon, t);
      const lat = lerpNum(a.lat, b.lat, t);
      const alt = 1.0 + 0.14 * Math.sin(t * Math.PI);
      const [px, py, z] = sphToScreen(lon, lat, alt);
      if (z > -0.05) {
        if (!drawing) { ctx.moveTo(px, py); drawing = true; }
        else ctx.lineTo(px, py);
      } else {
        drawing = false;
      }
    }
    ctx.strokeStyle = rgba(globeRuntime.accent, 0.32);
    ctx.lineWidth = 1.05;
    ctx.stroke();
  }

  // 軌道パケット
  const pCount = globeRuntime.lowQuality ? 12 : globeRuntime.packets.length;
  for (let i = 0; i < pCount; i++) {
    const pk = globeRuntime.packets[i];
    pk.t += pk.speed * dt;
    if (pk.t > 1) {
      pk.t = 0;
      pk.linkIdx = Math.floor(Math.random() * NET_LINKS.length);
    }
    const a = NET_NODES[NET_LINKS[pk.linkIdx][0]];
    const b = NET_NODES[NET_LINKS[pk.linkIdx][1]];
    const lon = lerpNum(a.lon, b.lon, pk.t);
    const lat = lerpNum(a.lat, b.lat, pk.t);
    const alt = 1.0 + 0.14 * Math.sin(pk.t * Math.PI);
    const [px, py, z] = sphToScreen(lon, lat, alt);
    if (z > 0) {
      ctx.beginPath();
      ctx.arc(px, py, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      if (!globeRuntime.lowQuality) {
        ctx.shadowColor = globeRuntime.accent;
        ctx.shadowBlur = 10;
      }
      ctx.fill();
    }
  }
  ctx.shadowBlur = 0;

  // 外周軌道リング演出
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tSec * 0.18);
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.09, 0, Math.PI * 0.65);
  ctx.strokeStyle = rgba(globeRuntime.accent, 0.35);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.09, Math.PI, Math.PI * 1.55);
  ctx.stroke();
  ctx.restore();

  // ミッションピン（依頼選択・ブリーフィング中）
  if (globeShowPins && contractCandidates.length > 0) {
    contractCandidates.forEach((cand, idx) => {
      const [mx, my, z] = sphToScreen(cand.lon, cand.lat, 1.02);
      if (z < 0) return;
      const isSel = idx === selectedContractIdx;
      const rRing = isSel ? 24 + Math.sin(tSec * 5) * 4 : 9;
      ctx.beginPath();
      ctx.arc(mx, my, rRing, 0, Math.PI * 2);
      ctx.strokeStyle = cand.pinColor;
      ctx.lineWidth = isSel ? 2.2 : 1.1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, isSel ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.font = isSel ? '700 12px monospace' : '10px monospace';
      ctx.fillStyle = cand.pinColor;
      ctx.fillText(`${cand.diffCfg?.code || `SEC-${cand.difficulty}`} (${cand.city})`, mx + rRing + 6, my + 4);
    });
  }

  globeRuntime.rafId = requestAnimationFrame(drawGlobeFrame);
}

/**
 * メタ拠点共通のホログラム地球儀背景を表示・アニメーション制御する
 */
export function setMetaHubBgVisible(visible, { showPins = false, focusSelected = false } = {}) {
  const bg = $('meta-hub-bg');
  if (!visible) {
    globeRuntime.running = false;
    globeShowPins = false;
    if (globeRuntime.rafId !== null) {
      cancelAnimationFrame(globeRuntime.rafId);
      globeRuntime.rafId = null;
    }
    if (bg) bg.style.display = 'none';
    return;
  }

  initGlobeEngineOnce();
  if (bg) bg.style.display = 'block';
  globeShowPins = Boolean(showPins);
  if (focusSelected && contractCandidates[selectedContractIdx]) {
    focusGlobeOnMission(contractCandidates[selectedContractIdx], false);
  } else {
    focusGlobeOnMission(null, false);
  }

  if (!globeRuntime.running) {
    globeRuntime.running = true;
    globeRuntime.lastTime = performance.now();
    resizeGlobeCanvas();
    globeRuntime.rafId = requestAnimationFrame(drawGlobeFrame);
  }
}

const DYNAMIC_THEME_VAR_KEYS = [
  '--ui-accent',
  '--ui-accent-sub',
  '--ui-border',
  '--ui-panel-tint',
  '--ui-glow',
  '--euclid-core-color',
];

const infinityThemeCycleRuntime = {
  active: false,
  rafId: null,
  startTime: 0,
  lastApplyTime: 0,
  stepDurationMs: 2800, // 1テーマあたり2.8秒かけて次のテーマへ滑らかに遷移（10テーマで約28秒1周）
};

function parseCssColorRgba(str) {
  const s = String(str || '').trim();
  if (s.toLowerCase().startsWith('rgb')) {
    const openIdx = s.indexOf('(');
    const closeIdx = s.lastIndexOf(')');
    if (openIdx !== -1 && closeIdx > openIdx) {
      const parts = s.slice(openIdx + 1, closeIdx).split(',').map((v) => Number(v.trim()));
      if (parts.length >= 3 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && Number.isFinite(parts[2])) {
        const alpha = (parts.length >= 4 && Number.isFinite(parts[3])) ? parts[3] : 1;
        return [parts[0], parts[1], parts[2], alpha];
      }
    }
  }
  const [r, g, b] = hexToRgb(s);
  return [r, g, b, 1];
}

function formatInterpolatedColor(c0, c1, t, forceRgba = false) {
  const r = Math.round(c0[0] + (c1[0] - c0[0]) * t);
  const g = Math.round(c0[1] + (c1[1] - c0[1]) * t);
  const b = Math.round(c0[2] + (c1[2] - c0[2]) * t);
  const a = c0[3] + (c1[3] - c0[3]) * t;
  if (forceRgba || a < 0.999) {
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
  }
  const toHex2 = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex2(r)}${toHex2(g)}${toHex2(b)}`;
}

function applyInterpolatedInfinityTheme(nowMs) {
  const cycleThemes = (UI_THEME_MASTER.themes || []).filter((t) => !t.isDynamicCycle && t.id !== 'theme_10');
  const count = cycleThemes.length;
  if (count === 0) return;

  const elapsed = Math.max(0, nowMs - infinityThemeCycleRuntime.startTime);
  const pos = (elapsed / infinityThemeCycleRuntime.stepDurationMs) % count;
  const idx0 = Math.floor(pos) % count;
  const idx1 = (idx0 + 1) % count;
  const rawFrac = pos - Math.floor(pos);
  // 滑らかなサイン波イージング補間
  const ease = 0.5 - 0.5 * Math.cos(Math.PI * rawFrac);

  const vars0 = cycleThemes[idx0].cssVars || {};
  const vars1 = cycleThemes[idx1].cssVars || {};
  const rootStyle = document.documentElement?.style;

  let nextAccent = '#38BDF8';
  let nextSub = '#0284C7';

  for (const key of DYNAMIC_THEME_VAR_KEYS) {
    const raw0 = vars0[key] || '#38BDF8';
    const raw1 = vars1[key] || '#38BDF8';
    const c0 = parseCssColorRgba(raw0);
    const c1 = parseCssColorRgba(raw1);
    const forceRgba = raw0.startsWith('rgba') || raw1.startsWith('rgba');
    const blended = formatInterpolatedColor(c0, c1, ease, forceRgba);
    if (rootStyle) rootStyle.setProperty(key, blended);
    if (key === '--ui-accent') nextAccent = blended;
    if (key === '--ui-accent-sub') nextSub = blended;
  }

  globeRuntime.accent = nextAccent;
  globeRuntime.sub = nextSub;
}

function tickInfinityThemeCycle(now) {
  if (!infinityThemeCycleRuntime.active) {
    infinityThemeCycleRuntime.rafId = null;
    return;
  }
  const minInterval = globeRuntime.lowQuality ? 80 : 16;
  if (now - infinityThemeCycleRuntime.lastApplyTime >= minInterval) {
    infinityThemeCycleRuntime.lastApplyTime = now;
    applyInterpolatedInfinityTheme(now);
  }
  infinityThemeCycleRuntime.rafId = requestAnimationFrame(tickInfinityThemeCycle);
}

function stopInfinityThemeCycle() {
  infinityThemeCycleRuntime.active = false;
  if (infinityThemeCycleRuntime.rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(infinityThemeCycleRuntime.rafId);
  }
  infinityThemeCycleRuntime.rafId = null;
}

function startInfinityThemeCycle() {
  if (infinityThemeCycleRuntime.active) return;
  infinityThemeCycleRuntime.active = true;
  if (!infinityThemeCycleRuntime.startTime) {
    infinityThemeCycleRuntime.startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
  infinityThemeCycleRuntime.lastApplyTime = 0;
  applyInterpolatedInfinityTheme(typeof performance !== 'undefined' ? performance.now() : Date.now());
  if (typeof requestAnimationFrame === 'function') {
    infinityThemeCycleRuntime.rafId = requestAnimationFrame(tickInfinityThemeCycle);
  }
}

/**
 * 選択中の UI テーマを CSS 変数および地球儀背景配色へ適用する
 */
export function applyProfileUiTheme(profile = null) {
  const prof = profile || metaHooks.getProfile();
  const rankInfo = getProfileRankInfo(prof);
  const theme = getUiThemeById(prof?.selectedThemeId || 'theme_00');
  const canUse = !theme.requiresOvercap || (prof?.rankOvercapUnlocked && rankInfo.rank >= theme.requiredRank);
  const resolved = canUse ? theme : getUiThemeById('theme_00');
  const prevLow = globeRuntime.lowQuality;
  globeRuntime.lowQuality = prof?.renderQuality === 'lite';
  setEuclidAvatarLiteMode(globeRuntime.lowQuality);
  if (prevLow !== globeRuntime.lowQuality && globeRuntime.initialized) {
    resizeGlobeCanvas();
  }

  if (resolved?.isDynamicCycle || resolved?.id === 'theme_10') {
    startInfinityThemeCycle();
    return;
  }

  stopInfinityThemeCycle();
  const rootStyle = document.documentElement?.style;
  if (rootStyle && resolved?.cssVars) {
    for (const [varName, value] of Object.entries(resolved.cssVars)) {
      rootStyle.setProperty(varName, value);
    }
  }
  globeRuntime.accent = resolved?.cssVars?.['--ui-accent'] || '#38BDF8';
  globeRuntime.sub = resolved?.cssVars?.['--ui-accent-sub'] || '#0284C7';
}

export function isFreeplayModeActive() {
  return false;
}

/**
 * メタ画面（ホーム／依頼選択／ブリーフィング／アーカイブ／プロフィール／リザルト／報酬）と共通地球儀背景をすべて閉じる
 */
// ============================================================================
// ランク30以上エンドコンテンツ：クォンタム・マンダラ 3Dネオン勲章レンダラー
// ============================================================================

const MEDAL_GLOW_INTENSITY = 0.25;

const MEDAL_TIER_DEFS = [
  { key: 'm1',     index: 0, label: '1分',        rankLabel: 'rank1',   fullLabel: 'ランク1分勲章',   pts: 1,   accent: '#fbbf24', hex: 0xffa826, secHex: 0xffdf80 },
  { key: 'm10',    index: 1, label: '10分',       rankLabel: 'rank10',  fullLabel: 'ランク10分勲章',  pts: 10,  accent: '#e2e8f0', hex: 0xdceeff, secHex: 0x7dd3fc },
  { key: 'm50',    index: 2, label: '50分',       rankLabel: 'rank50',  fullLabel: 'ランク50分勲章',  pts: 50,  accent: '#34d399', hex: 0x10f5a0, secHex: 0xa7f3d0 },
  { key: 'm100',   index: 3, label: '100分',      rankLabel: 'rank100', fullLabel: 'ランク100分勲章', pts: 100, accent: '#38bdf8', hex: 0x26c6ff, secHex: 0x93c5fd },
  { key: 'm200',   index: 4, label: '200分',      rankLabel: 'rank200', fullLabel: 'ランク200分勲章', pts: 200, accent: '#c084fc', hex: 0xc46eff, secHex: 0xf0abfc },
  { key: 'm500',   index: 5, label: '500分',      rankLabel: 'rank500', fullLabel: 'ランク500分勲章', pts: 500, accent: '#facc15', hex: 0xffe026, secHex: 0xfb923c },
  { key: 'master', index: 6, label: 'MASTER 999', rankLabel: 'rank999', fullLabel: 'マスター勲章',    pts: 999, accent: '#f43f5e', hex: 0xff3b7f, secHex: 0x38bdf8 },
];

const MEDAL_TIER_BY_KEY = Object.fromEntries(MEDAL_TIER_DEFS.map((t) => [t.key, t]));
const MEDAL_DISPLAY_ORDER = ['master', 'm500', 'm200', 'm100', 'm50', 'm10', 'm1'];

function computeMedalGlowParams(intensity, bloomEnabled) {
  const t = Math.max(0, Math.min(3, intensity)) / 3.0;
  return {
    bloomStrength: bloomEnabled ? (t * 2.8) : 0.0,
    bloomRadius: 0.25 + t * 0.70,
    bloomThreshold: Math.max(0.04, 0.45 - t * 0.40),
    hdrScale: 1.0 + t * 2.8,
    haloOpacity: Math.min(1.0, t * 1.15),
    haloScaleMult: 0.75 + t * 0.65,
  };
}

function decomposeMedalRank(rank) {
  const r = Math.max(1, Math.floor(Number(rank) || 1));
  const pts = r;
  const counts = {
    master: r >= 999 ? 1 : 0,
    m500: 0,
    m200: 0,
    m100: 0,
    m50: 0,
    m10: 0,
    m1: 0,
  };

  // ランク999時は MASTER 999 勲章1個のみ表示
  if (r >= 999) {
    return { active: true, pts, counts, list: ['master'] };
  }

  let rem = pts;
  counts.m500 = Math.floor(rem / 500); rem %= 500;
  counts.m200 = Math.floor(rem / 200); rem %= 200;
  counts.m100 = Math.floor(rem / 100); rem %= 100;
  counts.m50  = Math.floor(rem / 50);  rem %= 50;
  counts.m10  = Math.floor(rem / 10);  rem %= 10;
  counts.m1   = rem;

  const list = [];
  MEDAL_DISPLAY_ORDER.forEach((key) => {
    for (let i = 0; i < counts[key]; i++) list.push(key);
  });
  return { active: true, pts, counts, list };
}

let sharedMedalHaloTexture = null;
function getMedalHaloTexture() {
  if (sharedMedalHaloTexture) return sharedMedalHaloTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(0.6, 'rgba(255, 255, 255, 0.18)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  sharedMedalHaloTexture = tex;
  return tex;
}

function buildQuantumMandalaMedal3D(tierKey, phaseOffset, glow) {
  const tier = MEDAL_TIER_BY_KEY[tierKey] || MEDAL_TIER_DEFS[0];
  const tIdx = tier.index;
  const c1 = tier.hex;
  const c2 = tier.secHex;
  const cWhite = 0xffffff;

  const root = new THREE.Group();
  root.userData = {
    tierKey,
    phaseOffset,
    subSpinners: [],
    spinY: 1.15 + tIdx * 0.12,
    wobbleX: 0.24,
    wobbleZ: 0.14,
    bobAmp: 0.055,
    bobFreq: 2.2,
  };

  const addHalo = (colorHex, baseScale, baseOpacity) => {
    const mat = new THREE.SpriteMaterial({
      map: getMedalHaloTexture(),
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: baseOpacity * glow.haloOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const s = baseScale * glow.haloScaleMult;
    sprite.scale.set(s, s, 1);
    sprite.position.z = -0.35;
    root.add(sprite);
  };

  addHalo(c1, 1.45 + tIdx * 0.14, 0.44 + tIdx * 0.05);
  if (tIdx === 6) {
    addHalo(c2, 2.35, 0.45);
  }

  const addPetalMesh = (parent, geometry, colorHex, fillOpacity = 0.26, edgeMult = 1.4, fillMult = 0.65) => {
    const holder = new THREE.Group();
    const fillMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(fillMult * glow.hdrScale),
      transparent: true,
      opacity: fillOpacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    holder.add(new THREE.Mesh(geometry, fillMat));

    const edges = new THREE.EdgesGeometry(geometry, 12);
    const lineMat = new THREE.LineBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(edgeMult * glow.hdrScale),
      transparent: true,
      opacity: 0.96,
    });
    holder.add(new THREE.LineSegments(edges, lineMat));
    parent.add(holder);
    return holder;
  };

  const body = new THREE.Group();
  root.add(body);

  // Pattern 10: クォンタム・マンダラ（多層回転幾何学花弁＋コア）
  const petals = [3, 6, 8, 6, 8, 12, 12][tIdx];
  const layers = Math.min(4, 1 + Math.floor(tIdx / 2));

  for (let l = 0; l < layers; l++) {
    const layerGroup = new THREE.Group();
    const r = 0.58 - l * 0.11;
    const pCount = Math.max(3, petals - l * 2);
    const col = l % 2 === 0 ? c1 : c2;

    for (let p = 0; p < pCount; p++) {
      const a = (p / pCount) * Math.PI * 2;
      const petal = addPetalMesh(layerGroup, new THREE.OctahedronGeometry(r * 0.42), col, 0.26, 1.4, 0.65);
      petal.scale.set(0.55, 1.15, 0.35);
      petal.position.set(Math.cos(a) * r, Math.sin(a) * r, (l - layers * 0.5) * 0.08);
      petal.rotation.z = a - Math.PI / 2;
    }
    body.add(layerGroup);
    root.userData.subSpinners.push({
      obj: layerGroup,
      rx: 0,
      ry: 0,
      rz: (l % 2 === 0 ? 1 : -1) * (1.2 + l * 0.55),
    });
  }

  const centerCore = addPetalMesh(
    body,
    new THREE.OctahedronGeometry(0.20),
    tIdx === 6 ? cWhite : c2,
    0.6,
    1.65,
    0.85
  );
  root.userData.subSpinners.push({ obj: centerCore, rx: 1.8, ry: 2.2, rz: 1.4 });

  return root;
}

const headerMedalRuntime = {
  initialized: false,
  running: false,
  rafId: null,
  canvas: null,
  scene: null,
  camera: null,
  renderer: null,
  composer: null,
  renderPass: null,
  bloomPass: null,
  outputPass: null,
  medals: [],
  signature: '',
  lastW: 0,
  lastH: 0,
  startTime: 0,
  prevTime: 0,
};

function initHeaderMedalViewport() {
  if (headerMedalRuntime.initialized) return true;
  const canvas = $('header-medal-canvas');
  if (!canvas) return false;

  const scene = new THREE.Scene();
  scene.background = null;

  const camera = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 30);
  camera.position.set(0, 0, 10);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const glow = computeMedalGlowParams(MEDAL_GLOW_INTENSITY, !globeRuntime.lowQuality);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  renderPass.clearAlpha = 0;
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)),
    glow.bloomStrength,
    glow.bloomRadius,
    glow.bloomThreshold
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  Object.assign(headerMedalRuntime, {
    initialized: true,
    canvas,
    scene,
    camera,
    renderer,
    composer,
    renderPass,
    bloomPass,
    outputPass,
  });
  return true;
}

function clearHeaderMedals() {
  if (!headerMedalRuntime.scene) return;
  headerMedalRuntime.medals.forEach((m) => {
    headerMedalRuntime.scene.remove(m);
    m.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
  });
  headerMedalRuntime.medals = [];
}

function layoutHeaderMedals() {
  const count = headerMedalRuntime.medals.length;
  if (count === 0 || !headerMedalRuntime.camera) return;

  const spacing = count > 14 ? 1.42 : count > 9 ? 1.56 : 1.72;
  const scale = count > 14 ? 0.74 : count > 9 ? 0.84 : 0.94;
  const totalSpan = (count - 1) * spacing;

  headerMedalRuntime.medals.forEach((m, i) => {
    m.position.set(-totalSpan * 0.5 + i * spacing, 0, 0);
    m.scale.setScalar(scale);
  });

  const halfH = 1.15;
  const aspect = Math.max(0.1, (headerMedalRuntime.lastW || 240) / Math.max(1, headerMedalRuntime.lastH || 50));
  const minHalfW = totalSpan * 0.5 + 1.15;
  const halfW = Math.max(halfH * aspect, minHalfW);

  headerMedalRuntime.camera.left = -halfW;
  headerMedalRuntime.camera.right = halfW;
  headerMedalRuntime.camera.top = halfH;
  headerMedalRuntime.camera.bottom = -halfH;
  headerMedalRuntime.camera.updateProjectionMatrix();
}

function resizeHeaderMedalIfNeeded() {
  const canvas = headerMedalRuntime.canvas;
  const parent = canvas?.parentElement;
  if (!parent || !headerMedalRuntime.renderer) return;
  const w = Math.max(1, Math.floor(parent.clientWidth));
  const h = Math.max(1, Math.floor(parent.clientHeight));
  if (w !== headerMedalRuntime.lastW || h !== headerMedalRuntime.lastH) {
    headerMedalRuntime.lastW = w;
    headerMedalRuntime.lastH = h;
    headerMedalRuntime.renderer.setSize(w, h, false);
    headerMedalRuntime.composer.setSize(w, h);
    headerMedalRuntime.bloomPass.setSize(w, h);
    layoutHeaderMedals();
  }
}

function renderHeaderMedalFrame(now) {
  if (!headerMedalRuntime.running) return;
  resizeHeaderMedalIfNeeded();

  const dt = Math.min(0.05, Math.max(0.001, (now - (headerMedalRuntime.prevTime || now)) / 1000));
  const elapsed = (now - headerMedalRuntime.startTime) / 1000;
  headerMedalRuntime.prevTime = now;

  headerMedalRuntime.medals.forEach((m) => {
    const ud = m.userData;
    const t = elapsed + ud.phaseOffset;
    const body = m.children[m.children.length - 1];
    if (body) {
      body.rotation.y += dt * ud.spinY;
      body.rotation.x = Math.sin(t * 1.4) * ud.wobbleX;
      body.rotation.z = Math.cos(t * 1.1) * ud.wobbleZ;
      body.position.y = Math.sin(t * ud.bobFreq) * ud.bobAmp;
    }
    ud.subSpinners.forEach((sub) => {
      sub.obj.rotation.x += dt * sub.rx;
      sub.obj.rotation.y += dt * sub.ry;
      sub.obj.rotation.z += dt * sub.rz;
    });
  });

  // 背景を完全透過にしてヘッダー上へ直接浮かせるため alpha 対応の直接描画を使用
  headerMedalRuntime.renderer.render(headerMedalRuntime.scene, headerMedalRuntime.camera);

  headerMedalRuntime.rafId = requestAnimationFrame(renderHeaderMedalFrame);
}

function stopHeaderMedalLoop() {
  headerMedalRuntime.running = false;
  if (headerMedalRuntime.rafId !== null) {
    cancelAnimationFrame(headerMedalRuntime.rafId);
    headerMedalRuntime.rafId = null;
  }
  const tip = $('medal-tooltip');
  if (tip) tip.classList.remove('visible');
}

function startHeaderMedalLoop() {
  if (headerMedalRuntime.running) return;
  headerMedalRuntime.running = true;
  headerMedalRuntime.startTime = performance.now();
  headerMedalRuntime.prevTime = headerMedalRuntime.startTime;
  headerMedalRuntime.rafId = requestAnimationFrame(renderHeaderMedalFrame);
}

function syncHeaderRankMedal(rank) {
  const trayEl = $('home-rank-medal');
  const tipEl = $('medal-tooltip');
  if (!trayEl) return;

  const info = decomposeMedalRank(rank);
  if (!info.active || info.list.length === 0) {
    trayEl.style.display = 'none';
    if (tipEl) tipEl.classList.remove('visible');
    stopHeaderMedalLoop();
    return;
  }

  trayEl.style.display = 'flex';
  const wrapEl = $('header-medal-canvas-wrap');
  if (wrapEl) {
    const targetW = info.list.length === 1
      ? 48
      : Math.min(780, Math.max(54, info.list.length * 34 + 12));
    wrapEl.style.width = targetW + 'px';
  }

  // 個別勲章ホバー判定用に現在の勲章キー配列を保持
  headerMedalRuntime.currentList = [...info.list];

  if (!initHeaderMedalViewport()) return;

  const bloomEnabled = !globeRuntime.lowQuality;
  const glow = computeMedalGlowParams(MEDAL_GLOW_INTENSITY, bloomEnabled);
  headerMedalRuntime.bloomPass.strength = glow.bloomStrength;
  headerMedalRuntime.bloomPass.radius = glow.bloomRadius;
  headerMedalRuntime.bloomPass.threshold = glow.bloomThreshold;

  const nextSig = rank + ':' + (bloomEnabled ? 'std' : 'lite') + ':' + info.list.join(',');
  if (headerMedalRuntime.signature !== nextSig) {
    headerMedalRuntime.signature = nextSig;
    clearHeaderMedals();
    info.list.forEach((key, idx) => {
      const mesh = buildQuantumMandalaMedal3D(key, idx * 0.65, glow);
      headerMedalRuntime.scene.add(mesh);
      headerMedalRuntime.medals.push(mesh);
    });
    headerMedalRuntime.lastW = 0;
    headerMedalRuntime.lastH = 0;
  }

  resizeHeaderMedalIfNeeded();
  startHeaderMedalLoop();
}

let activeMailModalType = null;
let activeMailAttachmentDialogueId = null;
let mailPulseResetTimer = null;
let mailPhaseTimer = null;
const MAIL_UNFOLD_DURATION_MS = 240;
const MAIL_LOAD_DURATION_MS = 500;
const MAIL_FOLD_DURATION_MS = 220;

function clearMailPhaseTimer() {
  if (mailPhaseTimer) {
    clearTimeout(mailPhaseTimer);
    mailPhaseTimer = null;
  }
}

function buildHomeMailEnvelopeSvg({ isStory = false, isRead = false } = {}) {
  const stroke = isRead
    ? '#94a3b8'
    : (isStory ? '#ff3b5c' : 'var(--ui-accent, #38bdf8)');
  const fillBody = isRead
    ? 'rgba(30, 41, 59, 0.55)'
    : (isStory ? 'rgba(255, 59, 92, 0.16)' : 'rgba(56, 189, 248, 0.16)');
  if (isRead) {
    // 開封済み封筒（フラップ開放・メッセージシートが覗く形状）
    return `<svg class="home-mail-svg is-read" viewBox="0 0 40 32" fill="none" aria-hidden="true">
      <rect x="8" y="4" width="24" height="15" rx="1.5" fill="rgba(226, 232, 240, 0.18)" stroke="${stroke}" stroke-width="1.4"/>
      <line x1="12" y1="8.5" x2="28" y2="8.5" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/>
      <line x1="12" y1="12.5" x2="23" y2="12.5" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M4 13L20 2L36 13V27C36 28.1 35.1 29 34 29H6C4.9 29 4 28.1 4 27V13Z" fill="${fillBody}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M4 13L20 22L36 13" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>
    </svg>`;
  }
  // 未読封筒（フラップ閉鎖）
  return `<svg class="home-mail-svg is-unread" viewBox="0 0 40 32" fill="none" aria-hidden="true">
    <rect x="4" y="7" width="32" height="21" rx="2.5" fill="${fillBody}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round"/>
    <path d="M5 8.5L20 19.5L35 8.5" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M5 26.5L14.5 16.5M35 26.5L25.5 16.5" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round" opacity="0.55"/>
  </svg>`;
}

/**
 * ホーム画面・アーカイブ共通のメール閲覧モーダルを開く
 */
export function openMailModal(mail, options = {}) {
  if (!mail) return;
  const modal = $('home-mail-modal');
  if (!modal) return;
  const mailType = mail.mailType === 'story' ? 'story' : 'flavor';
  const box = modal.querySelector('.home-mail-modal-box');
  if (box) box.dataset.mailKind = mailType;
  const badgeEl = $('home-mail-modal-badge');
  if (badgeEl) {
    badgeEl.textContent = options.badgeText || (mailType === 'story' ? '重要通信' : '依頼完了通信');
  }
  const senderEl = $('home-mail-modal-sender');
  if (senderEl) senderEl.textContent = mail.sender || '不明な送信元';
  const subjectEl = $('home-mail-modal-subject');
  if (subjectEl) subjectEl.textContent = mail.subject || '';
  const bodyEl = $('home-mail-modal-body');
  if (bodyEl) bodyEl.textContent = mail.body || '';
  const attachWrap = $('home-mail-attachment-wrap');
  const attachLabel = $('home-mail-attachment-label');
  const attachId = typeof mail.attachmentDialogueId === 'string' ? mail.attachmentDialogueId.trim() : '';
  activeMailAttachmentDialogueId = attachId || null;
  if (attachWrap) {
    attachWrap.style.display = activeMailAttachmentDialogueId ? 'flex' : 'none';
  }
  if (attachLabel) {
    attachLabel.textContent = (typeof mail.attachmentLabel === 'string' && mail.attachmentLabel.trim())
      ? mail.attachmentLabel.trim()
      : '添付ファイルを再生';
  }
  activeMailModalType = options.allowBackdropClose === true ? 'flavor' : mailType;
  const loadingEl = $('home-mail-modal-loading');
  clearMailPhaseTimer();
  if (box) {
    box.dataset.phase = 'closed';
    box.setAttribute('aria-busy', 'true');
    if (loadingEl) loadingEl.setAttribute('aria-hidden', 'true');
    void box.offsetWidth;
    box.dataset.phase = 'opening';
  }
  modal.style.display = 'flex';
  mailPhaseTimer = setTimeout(() => {
    mailPhaseTimer = null;
    if (box) box.dataset.phase = 'loading';
    if (loadingEl) loadingEl.setAttribute('aria-hidden', 'false');
    mailPhaseTimer = setTimeout(() => {
      mailPhaseTimer = null;
      if (box) {
        box.dataset.phase = 'ready';
        box.setAttribute('aria-busy', 'false');
      }
      if (loadingEl) loadingEl.setAttribute('aria-hidden', 'true');
    }, MAIL_LOAD_DURATION_MS);
  }, MAIL_UNFOLD_DURATION_MS);
}

/**
 * メール閲覧モーダルを閉じる
 */
export function closeMailModal({ force = false, immediate = false } = {}) {
  const modal = $('home-mail-modal');
  if (!modal || modal.style.display !== 'flex') return false;
  const box = modal.querySelector('.home-mail-modal-box');
  const loadingEl = $('home-mail-modal-loading');
  if (!force && activeMailModalType === 'story') return false;
  if (!immediate && box?.dataset.phase === 'closing') return false;

  clearMailPhaseTimer();
  if (loadingEl) loadingEl.setAttribute('aria-hidden', 'true');

  if (immediate || !box) {
    if (box) {
      box.dataset.phase = 'closed';
      box.setAttribute('aria-busy', 'false');
    }
    modal.style.display = 'none';
    activeMailModalType = null;
    activeMailAttachmentDialogueId = null;
    return true;
  }

  box.dataset.phase = 'closing';
  box.setAttribute('aria-busy', 'false');
  mailPhaseTimer = setTimeout(() => {
    mailPhaseTimer = null;
    box.dataset.phase = 'closed';
    modal.style.display = 'none';
    activeMailModalType = null;
    activeMailAttachmentDialogueId = null;
  }, MAIL_FOLD_DURATION_MS);
  return true;
}

/**
 * Escapeキー押下時のメール閲覧モーダル閉鎖ハンドラ
 * - flavor（またはログ再閲覧）は閉じて true
 * - story（未確認防止のため明示ボタン閉鎖が基本）は閉じずにイベント消費（true）
 */
export function handleMailModalEscape() {
  const modal = $('home-mail-modal');
  if (!modal || modal.style.display !== 'flex') return false;
  const box = modal.querySelector('.home-mail-modal-box');
  if (box?.dataset.phase === 'closing') return true;
  if (activeMailModalType === 'story') return true;
  playClickSound();
  closeMailModal({ force: true });
  return true;
}

function pulseUnreadStoryMailTiles(profile) {
  const trayEl = $('home-mail-tray');
  if (!trayEl) return;
  const unreadIds = new Set(getUnreadStoryHomeMails(profile).map((m) => m.id));
  if (unreadIds.size === 0) return;
  trayEl.querySelectorAll('.home-mail-tile').forEach((tile) => {
    if (!unreadIds.has(tile.dataset.mailId)) return;
    tile.classList.remove('mail-attention-pulse');
    void tile.offsetWidth;
    tile.classList.add('mail-attention-pulse');
  });
  if (mailPulseResetTimer) clearTimeout(mailPulseResetTimer);
  mailPulseResetTimer = setTimeout(() => {
    trayEl.querySelectorAll('.home-mail-tile.mail-attention-pulse').forEach((tile) => {
      tile.classList.remove('mail-attention-pulse');
    });
    mailPulseResetTimer = null;
  }, 2000);
}

function renderHomeMailTray(profile) {
  const sectionEl = $('home-mail-section');
  const trayEl = $('home-mail-tray');
  if (!trayEl) return;
  const mails = Array.isArray(profile?.storyState?.pendingHomeMails)
    ? profile.storyState.pendingHomeMails
    : [];
  if (mails.length === 0) {
    trayEl.innerHTML = '';
    trayEl.style.display = 'none';
    if (sectionEl) sectionEl.style.display = 'none';
    return;
  }
  trayEl.innerHTML = '';
  trayEl.style.display = 'flex';
  if (sectionEl) sectionEl.style.display = 'flex';
  mails.forEach((mail) => {
    const isStory = mail.mailType === 'story';
    const isRead = Boolean(mail.isRead);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `home-mail-tile ${isStory ? 'is-story' : 'is-flavor'} ${isRead ? 'is-read' : 'is-unread'}`;
    btn.dataset.mailId = mail.id;
    btn.setAttribute(
      'aria-label',
      `${isStory ? '重要通信' : '依頼完了通信'}${isRead ? '（既読）' : '（未読）'}: ${mail.subject}`
    );
    btn.innerHTML = `
      <span class="home-mail-icon-wrap">
        ${buildHomeMailEnvelopeSvg({ isStory, isRead })}
        ${isRead ? '' : '<span class="home-mail-unread-dot" aria-hidden="true"></span>'}
      </span>
      <span class="home-mail-subject"></span>
    `;
    const subjEl = btn.querySelector('.home-mail-subject');
    if (subjEl) subjEl.textContent = mail.subject || '';
    btn.addEventListener('click', () => {
      playSelectSound();
      const latestProf = metaHooks.getProfile() || loadProfileFromStorage();
      const updatedProf = markHomeMailAsRead(latestProf, mail.id);
      const savedProf = saveProfileToStorage(updatedProf);
      metaHooks.setProfile(savedProf);
      renderHomeMailTray(savedProf);
      const openedMail = savedProf.storyState.pendingHomeMails.find((m) => m.id === mail.id) || { ...mail, isRead: true };
      openMailModal(openedMail);
    });
    trayEl.appendChild(btn);
  });
}

export function closeMetaScreens() {
  hideKwTooltip();
  closeMailModal({ force: true, immediate: true });
  setScreenDisplay('home-screen', 'none');
  setScreenDisplay('home-system-modal', 'none');
  setScreenDisplay('confirm-sim-start-modal', 'none');
  setScreenDisplay('contract-select-screen', 'none');
  setScreenDisplay('briefing-screen', 'none');
  setScreenDisplay('codex-screen', 'none');
  setScreenDisplay('archive-screen', 'none');
  setScreenDisplay('profile-screen', 'none');
  setScreenDisplay('run-result-screen', 'none');
  setScreenDisplay('run-reward-screen', 'none');
  setMetaHubBgVisible(false);
  stopHeaderMedalLoop();
}

/**
 * 外部（デバッグツール等）からのプロフィール更新時に、現在表示中のメタ画面を再描画する
 */
export function refreshActiveMetaScreen() {
  applyProfileUiTheme();
  const isShown = (id) => {
    const el = $(id);
    return Boolean(el && el.style.display !== 'none' && el.style.display !== '');
  };
  if (isShown('home-screen')) renderHomeScreen();
  if (isShown('contract-select-screen')) renderContractSelectScreen();
  if (isShown('briefing-screen')) renderBriefingScreen();
}

/**
 * ホーム画面（シングルモード拠点）を開く（背面のホログラム地球儀を常時維持）
 */
export function openHomeScreen(options = {}) {
  hideKwTooltip();
  playBgm('home', options?.bgmOptions);
  setScreenDisplay('title-screen', 'none');
  setScreenDisplay('home-system-modal', 'none');
  closeMailModal({ force: true, immediate: true });
  setScreenDisplay('confirm-sim-start-modal', 'none');
  setScreenDisplay('contract-select-screen', 'none');
  setScreenDisplay('briefing-screen', 'none');
  setScreenDisplay('codex-screen', 'none');
  setScreenDisplay('archive-screen', 'none');
  setScreenDisplay('profile-screen', 'none');
  setScreenDisplay('run-result-screen', 'none');
  setScreenDisplay('run-reward-screen', 'none');
  renderHomeScreen();
  lastFocusedHomeCmdId = null;
  setMetaHubBgVisible(true, { showPins: false, focusSelected: false });
  setScreenDisplay('home-screen', 'flex');
  const homeProf = metaHooks.getProfile() || loadProfileFromStorage();
  const homeRankInfo = getProfileRankInfo(homeProf);
  showEuclidMessage('home_greeting', { rank: homeRankInfo.rank, rankTitle: homeRankInfo.title }, { duration: 5000, layout: 'meta' });
}

let lastFocusedHomeCmdId = null;
let homeFocusMessages = {};

function syncHomeAudioControls(profile) {
  const prof = profile || loadProfileFromStorage();
  const bgmPct = Math.round((prof?.bgmVolume ?? 0.8) * 100);
  const sePct = Math.round((prof?.seVolume ?? 1.0) * 100);
  const bgmSlider = $('home-bgm-volume');
  const bgmVal = $('home-bgm-volume-val');
  const seSlider = $('home-se-volume');
  const seVal = $('home-se-volume-val');
  if (bgmSlider) bgmSlider.value = String(bgmPct);
  if (bgmVal) bgmVal.textContent = `${bgmPct}%`;
  if (seSlider) seSlider.value = String(sePct);
  if (seVal) seVal.textContent = `${sePct}%`;
}

/**
 * 依頼選択（4択ミッション）画面を開く
 */
export function openContractSelectScreen({ regenerate = false } = {}) {
  hideKwTooltip();
  const profile = metaHooks.getProfile() || loadProfileFromStorage();
  const currentCap = getDifficultyCap(profile);
  if (regenerate || contractCandidates.length === 0 || lastGeneratedMissionCap !== currentCap) {
    generateContractCandidates();
    selectedUpgradeIds = Array.isArray(profile?.lastLoadout?.activeUpgradeIds)
      ? [...profile.lastLoadout.activeUpgradeIds]
      : [];
  }
  setScreenDisplay('home-screen', 'none');
  setScreenDisplay('briefing-screen', 'none');
  setScreenDisplay('codex-screen', 'none');
  setScreenDisplay('archive-screen', 'none');
  setScreenDisplay('profile-screen', 'none');
  renderContractSelectScreen();
  setMetaHubBgVisible(true, { showPins: true, focusSelected: true });
  setScreenDisplay('contract-select-screen', 'flex');
  if (contractCandidates[selectedContractIdx]) {
    focusGlobeOnMission(contractCandidates[selectedContractIdx], true);
  }
  showEuclidMessage('contract_select', {}, { duration: 5000, layout: 'meta' });
}

/**
 * 作戦ブリーフィング画面（支援アップグレード編成）を開く
 */
export function openBriefingScreen() {
  hideKwTooltip();
  if (contractCandidates.length === 0) {
    generateContractCandidates();
  }
  const profile = metaHooks.getProfile() || loadProfileFromStorage();
  if (!selectedUpgradeIds.length && Array.isArray(profile?.lastLoadout?.activeUpgradeIds)) {
    selectedUpgradeIds = [...profile.lastLoadout.activeUpgradeIds];
  }
  rebuildSelectedCandidateWithSupport();

  setScreenDisplay('home-screen', 'none');
  setScreenDisplay('contract-select-screen', 'none');
  setScreenDisplay('codex-screen', 'none');
  setScreenDisplay('archive-screen', 'none');
  setScreenDisplay('profile-screen', 'none');
  renderBriefingScreen();
  setMetaHubBgVisible(true, { showPins: true, focusSelected: true });
  setScreenDisplay('briefing-screen', 'flex');
  const activeCand = contractCandidates[selectedContractIdx] || contractCandidates[0];
  const briefRankInfo = getProfileRankInfo(profile);
  triggerPlayGuideEvents('on_first_support_briefing');
  showEuclidMessage(
    'briefing_support',
    {
      contractTitle: activeCand?.contract?.title || '作戦依頼',
      resourceCap: briefRankInfo.resourceCap,
    },
    { duration: 5000, layout: 'meta' }
  );
}

function renderHomeScreen() {
  const profile = metaHooks.getProfile() || loadProfileFromStorage();
  applyProfileUiTheme(profile);
  renderHomeMailTray(profile);
  const rankInfo = getProfileRankInfo(profile);

  const badgeEl = $('home-rank-badge');
  if (badgeEl) {
    badgeEl.textContent = `RANK ${rankInfo.rank}${rankInfo.isOvercap ? ' [OVERCAP]' : ''} // ${rankInfo.title}`;
  }
  const xpEl = $('home-xp-text');
  if (xpEl) {
    const nextText = rankInfo.isMaxRank
      ? `MAX（累計 ${rankInfo.currentXp} XP）`
      : `${rankInfo.currentXp} / ${rankInfo.nextRankMinXp} XP`;
    xpEl.textContent = `XP: ${nextText}`;
  }
  const xpFillEl = $('home-xp-fill');
  if (xpFillEl) {
    if (rankInfo.isMaxRank || rankInfo.nextRankMinXp === null) {
      xpFillEl.style.width = '100%';
    } else {
      const span = Math.max(1, rankInfo.nextRankMinXp - rankInfo.currentRankMinXp);
      const pct = Math.max(0, Math.min(100, Math.round(((rankInfo.currentXp - rankInfo.currentRankMinXp) / span) * 100)));
      xpFillEl.style.width = `${pct}%`;
    }
  }

  const savedRun = loadRunFromStorage();
  const runSummary = summarizeRunSave(savedRun);
  const btnContinue = $('btn-continue');
  const continuePill = $('home-continue-pill');
  let resumeDesc = '中断中の作戦データをただちに再開します。';
  if (btnContinue) {
    btnContinue.style.display = runSummary ? 'block' : 'none';
    if (runSummary) {
      if (continuePill) continuePill.textContent = runSummary.label;
      resumeDesc = `中断中の作戦データ（${runSummary.label}）を検出しました。クリックすると、ただちに作戦を再開します。`;
    }
  }

  const profilePill = $('home-profile-pill');
  if (profilePill) {
    profilePill.textContent = `RANK ${rankInfo.rank}`;
  }

  const encCnt = (profile.encounteredSkillIds || []).length
    + (profile.encounteredCardIds || []).length
    + (profile.encounteredRuleIds || []).length;
  const totalCnt = SKILL_MASTER.length + CARD_MASTER.length + BOSS_SPECIAL_RULES_POOL.length;
  const codexPill = $('home-codex-pill');
  if (codexPill) {
    codexPill.textContent = `${encCnt} / ${totalCnt}`;
  }

  const unlockedAchCnt = (profile.unlockedAchievements || []).length;
  const archivePill = $('home-archive-pill');
  if (archivePill) {
    archivePill.textContent = `${unlockedAchCnt} / ${ACHIEVEMENT_MASTER.length}`;
  }

  homeFocusMessages = {
    'btn-continue': {
      text: resumeDesc,
      expression: 'JOY',
      statusTag: 'RESUME',
    },
    'home-contracts-btn': {
      text: '地球儀マップ上の4択ミッションから、挑戦する依頼（難易度・特殊ルール・報酬）を選択して出撃します。',
      expression: 'NORMAL',
      statusTag: 'MISSION',
    },
    'home-sim-test-btn': {
      text: 'SIM-00 解析シミュレーターへ直接出撃します。XPや実績は記録されませんが、リスクや消費なしで変換操作を確認できます。',
      expression: 'NORMAL',
      statusTag: 'SIM-00',
    },
    'btn-profile': {
      text: `エージェント戦績・現在のハッカーランク（RANK ${rankInfo.rank}）・過去の依頼遂行履歴を確認します。`,
      expression: 'NORMAL',
      statusTag: 'PROFILE',
    },
    'btn-codex': {
      text: `これまでに遭遇したスキル・カード・ステージ特殊効果のデータベース（現在 ${encCnt} / ${totalCnt} 件記録）を閲覧します。`,
      expression: 'NORMAL',
      statusTag: 'CODEX',
    },
    'btn-archive': {
      text: `実績の達成状況（現在 ${unlockedAchCnt} / ${ACHIEVEMENT_MASTER.length} 件解除）と、システム機能の開放記録を確認します。`,
      expression: 'NORMAL',
      statusTag: 'ACHIEVEMENT',
    },
    'home-system-btn': {
      text: 'BGM・SE音量の調整、セーブデータ（プロフィール・中断データ）のJSON書き出し／読み込み、軽量描画（Lite）モードの設定を行います。',
      expression: 'NORMAL',
      statusTag: 'CONFIG',
    },
    'home-back-title-btn': {
      text: '現在の作戦拠点ターミナルを終了し、タイトル画面へ戻ります。',
      expression: 'NORMAL',
      statusTag: 'EXIT',
    },
  };

  syncHomeAudioControls(profile);

  const themeSel = $('home-theme-select');
  const themeCorner = themeSel?.closest?.('.home-theme-corner') || null;
  const showThemeSelector = rankInfo.rank >= 31;
  if (themeCorner) {
    themeCorner.style.display = showThemeSelector ? '' : 'none';
  }
  if (themeSel && showThemeSelector) {
    themeSel.innerHTML = '';
    const activeThemeId = profile.selectedThemeId || 'theme_00';
    UI_THEME_MASTER.themes.forEach((th) => {
      const unlocked = !th.requiresOvercap || (Boolean(profile.rankOvercapUnlocked) && rankInfo.rank >= th.requiredRank);
      const opt = document.createElement('option');
      opt.value = th.id;
      opt.disabled = !unlocked;
      opt.textContent = unlocked ? th.name : `${th.name} (Rank ${th.requiredRank})`;
      themeSel.appendChild(opt);
    });
    const canSelectActive = Array.from(themeSel.options).some((o) => o.value === activeThemeId && !o.disabled);
    themeSel.value = canSelectActive ? activeThemeId : 'theme_00';
  }

  const chkLite = $('chk-home-lite-mode');
  if (chkLite) chkLite.checked = profile.renderQuality === 'lite';
  syncPlayGuideControlsUI();
  syncHeaderRankMedal(rankInfo.rank);
}

function getRankTableEntry(rankNum) {
  const list = HACKER_RANK_TABLE.ranks || [];
  return list[Math.min(Math.max(1, rankNum), list.length) - 1] || list[0];
}

function buildMapForCandidate(cand, effects) {
  const diffCfg = cand.diffCfg;
  const mc = new MapCore({
    totalFloors: cand.totalFloors,
    hardRateBonus: diffCfg?.hardRateBonus || 0,
    diffHardCapBonus: diffCfg?.diffHardCapBonus || 0,
    extraShopNodes: effects.shopNodeBonus || 0,
    extraRestNodes: effects.restNodeBonus || 0,
    extraHardNodes: effects.hardNodeBonus || 0,
  });
  mc.generate(cand.mapSeed);
  const nodeCounts = { normal: 0, hard: 0, event: 0, rest: 0, shop: 0, boss: 0 };
  for (const fl of mc.floors) {
    for (const nd of fl) {
      nodeCounts[nd.type] = (nodeCounts[nd.type] || 0) + 1;
    }
  }
  cand.floors = mc.floors;
  cand.nodeMap = mc.nodeMap;
  cand.nodeCounts = nodeCounts;
  cand.expectedXp = calculateRunClearXp({
    isVictory: true,
    difficulty: cand.difficulty,
    bossRules: cand.bossRules,
    activeUpgradeIds: selectedUpgradeIds,
    contractXpMult: cand.contractXpMult,
    profile: getEffectiveProfile(),
  });
}

function rebuildSelectedCandidateWithSupport() {
  const active = contractCandidates[selectedContractIdx] || contractCandidates[0];
  if (!active) return;
  const evalRes = evaluateSupportLoadout(selectedUpgradeIds, getEffectiveProfile());
  selectedUpgradeIds = [...evalRes.validUpgradeIds];
  buildMapForCandidate(active, evalRes.effects);
}

/**
 * ハッカーランク帯に基づき4択依頼（難易度自動決定・実在都市圏座標・特殊条件・シード）を確定抽選する
 * （手動難易度選択およびリロールは行わない）
 */
function generateContractCandidates() {
  const effProfile = getEffectiveProfile();
  const rankInfo = getProfileRankInfo(effProfile);
  const rankEntry = getRankTableEntry(rankInfo.rank);
  const cap = getDifficultyCap(effProfile);
  lastGeneratedMissionCap = cap;
  const evalRes = evaluateSupportLoadout(selectedUpgradeIds, effProfile);
  selectedUpgradeIds = [...evalRes.validUpgradeIds];

  const baseSeed = (Date.now() ^ Math.floor(Math.random() * 1e9)) % 2147483646 || 100003;
  const localRng = createLocalRng(baseSeed);

  const slots = CONTRACT_FLAVOR_MASTER.slotDefinitions || [];
  const allContracts = CONTRACT_FLAVOR_MASTER.contracts || [];
  const usedContractIds = new Set();

  // 実在都市圏をシャッフルして4枠へ重複なく割り当て
  const cityPool = [...WORLD_CITY_POOL];
  for (let i = cityPool.length - 1; i > 0; i--) {
    const j = Math.floor(localRng() * (i + 1));
    [cityPool[i], cityPool[j]] = [cityPool[j], cityPool[i]];
  }

  contractCandidates = slots.map((slot, idx) => {
    const mapSeed = Math.max(1, Math.floor(localRng() * 2147483645));
    const slotRng = createLocalRng(mapSeed ^ (idx * 7919));

    let slotDiff = 1;
    if (slot.role === 'HIGH_RISK') {
      slotDiff = Math.max(1, cap);
    } else if (slot.role === 'STANDARD') {
      const minD = Math.max(1, cap - 5);
      const maxD = Math.max(1, cap - 1);
      slotDiff = minD + Math.floor(slotRng() * (Math.max(0, maxD - minD) + 1));
    } else {
      const maxD = Math.max(1, cap - 6);
      slotDiff = 1 + Math.floor(slotRng() * maxD);
    }

    const diffCfg = getDifficultyConfig(slotDiff);
    const cat = getDifficultyCategory(slotDiff);

    let pool = allContracts.filter((c) => !usedContractIds.has(c.id)
      && slotDiff >= c.minDiff && slotDiff <= c.maxDiff
      && Array.isArray(c.allowedRoles) && c.allowedRoles.includes(slot.role));
    if (!pool.length) {
      pool = allContracts.filter((c) => !usedContractIds.has(c.id) && slotDiff >= c.minDiff && slotDiff <= c.maxDiff);
    }
    if (!pool.length) {
      pool = [...allContracts].filter((c) => !usedContractIds.has(c.id)).sort((a, b) => {
        const da = Math.min(Math.abs(slotDiff - a.minDiff), Math.abs(slotDiff - a.maxDiff));
        const db = Math.min(Math.abs(slotDiff - b.minDiff), Math.abs(slotDiff - b.maxDiff));
        return da - db;
      });
    }
    const contract = pool.length ? pool[Math.floor(slotRng() * pool.length)] : allContracts[idx % allContracts.length];
    if (contract) usedContractIds.add(contract.id);

    const baseFloors = Number(diffCfg?.totalFloors) || 12;
    const floorJitter = slot.role === 'SAFE' ? 0 : (slotRng() < 0.45 ? (baseFloors >= 18 ? -1 : 1) : 0);
    const totalFloors = Math.max(12, Math.min(18, baseFloors + floorJitter));
    const bossRules = pickBossRulesDeterministic(diffCfg, slotRng);
    const contractXpMult = contract?.rewardMod?.xpMult ?? 1;
    const bonusCr = contract?.rewardMod?.bonusCr ?? 0;
    const cityObj = cityPool[idx % cityPool.length];

    const cand = {
      slot,
      difficulty: slotDiff,
      diffCfg,
      contract,
      city: cityObj.city,
      lon: cityObj.lon,
      lat: cityObj.lat,
      pinColor: cat.color,
      categoryLabel: cat.label,
      mapSeed,
      totalFloors,
      bossRules,
      floors: [],
      nodeMap: new Map(),
      nodeCounts: {},
      expectedXp: 0,
      bonusCr,
      contractXpMult,
    };
    buildMapForCandidate(cand, evalRes.effects);
    return cand;
  });
  contractCandidates.sort((a, b) => a.difficulty - b.difficulty);
  selectedContractIdx = 0;
}

function pickBossRulesDeterministic(diffCfg, rng) {
  const count = Number(diffCfg?.bossRuleCount) || 0;
  if (count <= 0) return [];
  const diff = Math.max(1, Number(diffCfg?.difficulty) || 1);
  const weights = diffCfg?.dangerWeights || {};
  const pool = BOSS_SPECIAL_RULES_POOL.filter(
    (r) => (r['適用対象'] === 'ボスのみ' || r['適用対象'] === '両方') && (r['適用難易度下限'] ?? 1) <= diff
  );
  const picked = [];
  const usedGroups = new Set();

  while (picked.length < count && pool.length > 0) {
    const candidates = pool.filter((r) => !r['排他グループID'] || !usedGroups.has(r['排他グループID']));
    if (!candidates.length) break;
    const weighted = candidates.map((r) => ({
      rule: r,
      w: Math.max(1, Number(weights[r['危険度ランク']] ?? 10)),
    }));
    const totalW = weighted.reduce((sum, x) => sum + x.w, 0);
    let roll = rng() * totalW;
    let chosen = weighted[weighted.length - 1].rule;
    for (const item of weighted) {
      roll -= item.w;
      if (roll <= 0) {
        chosen = item.rule;
        break;
      }
    }
    if (chosen['排他グループID']) usedGroups.add(chosen['排他グループID']);
    const idx = pool.indexOf(chosen);
    if (idx >= 0) pool.splice(idx, 1);
    picked.push({
      ...chosen,
      name: chosen['ルール名'],
      desc: chosen['説明文'],
    });
  }
  return picked;
}

function renderContractSelectScreen() {
  if (!contractCandidates.length) generateContractCandidates();
  const dock = $('contract-mission-dock');
  if (dock) {
    dock.innerHTML = '';
    contractCandidates.forEach((cand, idx) => {
      const isSelected = idx === selectedContractIdx;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `contract-dock-card ${isSelected ? 'selected' : ''}`;
      btn.style.setProperty('--m-color', cand.pinColor);
      btn.innerHTML = `
        <div class="m-head">
          <span class="m-slot">${cand.categoryLabel}</span>
          <span class="m-diff">${getDifficultyStarsHtml(cand.difficulty, cand.pinColor)}<strong style="color:${cand.pinColor}">${cand.diffCfg?.code || `SEC-${cand.difficulty}`}</strong> / <span style="color:#fde047">${cand.totalFloors}F</span></span>
        </div>
        <div class="m-title">${cand.contract.title}</div>
        <div class="m-meta">
          <span>${cand.city}</span>
          <span><span style="color:#fde047">+${cand.expectedXp}</span> XP${cand.bonusCr > 0 ? ` / +${cand.bonusCr} CR` : ''}</span>
        </div>
      `;
      btn.onclick = () => {
        playClickSound();
        hideKwTooltip();
        selectedContractIdx = idx;
        renderContractSelectScreen();
        focusGlobeOnMission(cand, true);
      };
      dock.appendChild(btn);
    });
  }

  const active = contractCandidates[selectedContractIdx] || contractCandidates[0];
  const hud = $('contract-target-hud');
  if (active && hud) {
    hud.style.borderColor = active.pinColor;
    const detailBody = $('contract-target-detail-body');
    if (detailBody) {
      detailBody.innerHTML = renderContractDetailHtml(active, { mode: 'briefing' });
    }
  }
}

function buildMiniMapSvg(floors, nodeMap) {
  if (!Array.isArray(floors) || floors.length === 0) return '';
  const totalFloors = floors.length;
  const width = 340;
  const padX = 36;
  const padY = 18;
  const stepY = 24;
  const height = (totalFloors - 1) * stepY + padY * 2;
  const laneX = (lane) => padX + (lane / 5) * (width - padX * 2);
  const floorY = (floor) => height - padY - (floor - 1) * stepY;

  const lines = [];
  for (const fl of floors) {
    for (const u of fl) {
      const x1 = laneX(u.lane);
      const y1 = floorY(u.floor);
      for (const nid of u.nextIds) {
        const v = nodeMap.get(nid);
        if (!v) continue;
        lines.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${laneX(v.lane).toFixed(1)}" y2="${floorY(v.floor).toFixed(1)}" stroke="rgba(148,163,184,0.38)" stroke-width="1.4"/>`);
      }
    }
  }
  const labels = [];
  const dots = [];
  for (let f = 1; f <= totalFloors; f++) {
    const y = floorY(f);
    if (f === 1 || f === totalFloors || f % 3 === 0) {
      labels.push(`<text x="6" y="${(y + 3).toFixed(1)}" fill="#64748b" font-size="9" font-weight="bold">${f}F</text>`);
    }
    for (const n of floors[f - 1]) {
      const color = NODE_COLOR_MAP[n.type] || '#38bdf8';
      const r = n.type === 'boss' ? 7 : 4.6;
      dots.push(`<circle cx="${laneX(n.lane).toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${color}" stroke="#060913" stroke-width="1.2"/>`);
    }
  }
  return `<svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block">${labels.join('')}${lines.join('')}${dots.join('')}</svg>`;
}

function renderBriefingScreen() {
  const active = contractCandidates[selectedContractIdx] || contractCandidates[0];
  if (!active) return;

  const effProfile = getEffectiveProfile();
  const evalRes = evaluateSupportLoadout(selectedUpgradeIds, effProfile);
  selectedUpgradeIds = [...evalRes.validUpgradeIds];
  buildMapForCandidate(active, evalRes.effects);

  const contractBox = $('briefing-selected-contract-box');
  if (contractBox) {
    contractBox.innerHTML = `
      <div class="briefing-contract-row1">
        <span class="briefing-contract-diff-title"><strong style="color:${active.pinColor}">${active.diffCfg?.code || 'SEC-01'}</strong><span style="color:#7dd3fc"> // ${active.contract.title}</span></span>
      </div>
      <div class="briefing-contract-row2">
        <span class="briefing-contract-label">最大深度</span>
        <strong style="color:#fde047">${active.totalFloors}F</strong>
      </div>
      <div class="briefing-contract-row3">
        <span class="briefing-contract-label">ラストノード特殊条件</span>
        <div class="briefing-badge-row">${renderBossRuleChipsHtml(active.bossRules)}</div>
      </div>
    `;
  }

  const meterEl = $('briefing-resource-meter');
  if (meterEl) {
    meterEl.textContent = `支援枠: ${evalRes.usedCost} / ${evalRes.resourceCap} pt`;
  }

  const upListEl = $('briefing-upgrade-list');
  if (upListEl) {
    upListEl.innerHTML = '';
    SUPPORT_UPGRADE_MASTER.forEach((up) => {
      const costPt = getSupportCostPt(up);
      const isUnlocked = isEntityDefaultUnlocked(up) || isEntityUnlocked('upgrade', up.id, effProfile);
      const isSelected = selectedUpgradeIds.includes(up.id);
      const canAfford = isSelected || (evalRes.usedCost + costPt <= evalRes.resourceCap);
      const disabled = !isUnlocked || !canAfford;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `briefing-choice-card ${isSelected ? 'selected' : ''} ${disabled ? 'locked' : ''} ${!isUnlocked ? 'is-unreleased' : ''}`;
      const titleColor = !isUnlocked ? '#475569' : (isSelected ? '#00f0ff' : '#fff');
      const badgeStyle = !isUnlocked
        ? 'color:#475569;border-color:rgba(51,65,85,.45);background:rgba(4,7,16,.75)'
        : `color:${isSelected ? '#00f0ff' : '#fde047'};border-color:${isSelected ? '#00f0ff' : 'rgba(250,204,21,.45)'}`;
      const lockBgSvg = !isUnlocked
        ? `<svg class="briefing-lock-bg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5" fill="currentColor" fill-opacity="0.18"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor"/><path d="M12 16.7v1.8"/></svg>`
        : '';
      card.innerHTML = `
        ${lockBgSvg}
        <div style="flex:1;position:relative;z-index:1">
          <div style="font-weight:900;color:${titleColor}">${up['アップグレード名']}</div>
          <div class="briefing-card-sub">${isUnlocked ? up['説明文'] : '【未開放】実績解除またはランク昇格で開放'}</div>
        </div>
        <span class="briefing-mini-badge" style="position:relative;z-index:1;${badgeStyle}">${costPt} pt</span>
      `;
      if (!disabled) {
        card.onclick = () => {
          playSupportUpgradeToggleSound();
          if (isSelected) {
            selectedUpgradeIds = selectedUpgradeIds.filter((id) => id !== up.id);
          } else {
            selectedUpgradeIds.push(up.id);
          }
          renderBriefingScreen();
        };
      }
      upListEl.appendChild(card);
    });
  }

  const previewEl = $('briefing-preview-box');
  if (previewEl) {
    const eff = evalRes.effects;
    const isPractice = Number(active.difficulty) === 0;
    const hp = Math.max(1, 10 + (eff.maxHpBonus || 0));
    const contractBonusCr = isPractice ? 0 : Math.max(0, Math.floor(Number(active.bonusCr) || 0));
    const pendingBonusCr = isPractice ? 0 : Math.max(0, Math.floor(Number(effProfile?.pendingBonusCr) || 0));
    const cr = isPractice ? 0 : Math.max(0, 50 + (eff.creditBonus || 0) + contractBonusCr + pendingBonusCr);
    const nextBonusCr = isPractice ? 0 : Math.max(0, Math.floor(Number(active.diffCfg?.nextRunBonusCr) || 0));
    const undo = 3 + (eff.maxUndoBonus || 0);
    const mull = 3 + (eff.mulliganBonus || 0);
    const notes = [];
    if (pendingBonusCr > 0) notes.push(`ボーナスクレジット +${pendingBonusCr} CR`);
    if (contractBonusCr > 0) notes.push(`契約資金 +${contractBonusCr} CR`);
    if (eff.maxTurnBonus) notes.push(`規定ターン +${eff.maxTurnBonus}`);
    if (eff.turn1DrawBonus) notes.push(`1Tドロー +${eff.turn1DrawBonus}`);
    if (eff.turn1EnergyBonus) notes.push(`1Tエナジー +${eff.turn1EnergyBonus}`);
    if (eff.startCardChoice) notes.push('開始時カード選択');
    if (eff.startSkillChoice) notes.push('開始時スキル選択');
    if (eff.startCardRemove) notes.push('開始時カード削除');
    if (eff.xpMult > 1) notes.push(`XP ×${formatXpMultiplier(eff.xpMult)}`);

    previewEl.innerHTML = `
      <div>初期HP: <strong>${hp}</strong> ／ 初期CR: <strong>${cr}</strong> ／ ↩ UNDO: <strong>${undo}</strong> ／ 引き直し: <strong>${mull}</strong></div>
      <div style="margin-top:4px;color:#fde047;font-size:.8rem">予想クリア報酬: <strong>+${active.expectedXp} XP</strong>${nextBonusCr > 0 ? ` <span style="color:#67e8f9">/ 次回ボーナスクレジット +${nextBonusCr} CR</span>` : ''}</div>
      <div style="margin-top:3px;color:#94a3b8;font-size:.78rem">有効補正: ${notes.length ? notes.join(' ・ ') : '標準設定'}</div>
    `;
  }

  const minimapEl = $('briefing-minimap-wrap');
  if (minimapEl) {
    const countPills = Object.entries(active.nodeCounts)
      .filter(([, cnt]) => cnt > 0)
      .map(([type, cnt]) => `<span class="briefing-mini-badge" style="border-color:${NODE_COLOR_MAP[type]};color:${NODE_COLOR_MAP[type]}">${NODE_JP_MAP[type]}: ${cnt}</span>`)
      .join('');
    minimapEl.innerHTML = `
      <div class="briefing-minimap-counts">${countPills}</div>
      ${buildMiniMapSvg(active.floors, active.nodeMap)}
    `;
  }
}

/**
 * JSONテキストを解析・検証し、確認モーダル（#confirm-import-modal）を表示する共通エントリーポイント
 */
export function requestSaveImportWithConfirm(rawText, { source = 'home', onImported = null } = {}) {
  const res = parseAndValidateSaveJson(rawText);
  if (!res.valid) {
    playErrorSound();
    showToast(`セーブ読み込み失敗: ${res.error}`);
    return false;
  }

  pendingImportContext = {
    bundleData: res.data,
    runWarning: res.runWarning || null,
    source,
    onImported,
  };

  const descEl = $('confirm-import-desc');
  if (descEl) {
    const rankInfo = getProfileRankInfo(res.data.profile);
    const importRunInfo = summarizeRunSave(res.data.run);
    const existingRunInfo = summarizeRunSave(loadRunFromStorage());
    const lines = [];

    if (importRunInfo) {
      lines.push(`読込データ: RANK ${rankInfo.rank}（XP ${rankInfo.currentXp}）＋ 中断データ（${importRunInfo.label}）`);
    } else {
      lines.push(`読込データ: RANK ${rankInfo.rank}（XP ${rankInfo.currentXp}）（中断データなし）`);
    }

    if (res.runWarning) {
      lines.push(`※同梱されていた中断データは非互換または破損のため除外し、プロフィールのみ復元します（${res.runWarning}）`);
    }

    if (existingRunInfo) {
      lines.push(`※現在ブラウザに保存されている中断データ（${existingRunInfo.label}）は上書きされます。`);
    } else {
      lines.push('現在のブラウザ内のセーブデータは読み込んだJSONデータで上書きされます。');
    }

    descEl.innerHTML = lines.map((l) => escapeHtmlSimple(l)).join('<br>');
  }

  setScreenDisplay('confirm-import-modal', 'flex');
  return true;
}

function bindHomeListeners() {
  const homeTitleModal = $('confirm-home-title-modal');
  $('home-back-title-btn')?.addEventListener('click', () => {
    playSelectSound();
    if (homeTitleModal) {
      homeTitleModal.style.display = 'flex';
    } else {
      closeMetaScreens();
      metaHooks.onBackToTitle();
    }
  });
  $('confirm-home-title-cancel')?.addEventListener('click', () => {
    playClickSound();
    if (homeTitleModal) homeTitleModal.style.display = 'none';
  });
  homeTitleModal?.addEventListener('click', (e) => {
    if (e.target === homeTitleModal) {
      playClickSound();
      homeTitleModal.style.display = 'none';
    }
  });
  $('confirm-home-title-ok')?.addEventListener('click', () => {
    playSelectSound();
    if (homeTitleModal) homeTitleModal.style.display = 'none';
    closeMetaScreens();
    metaHooks.onBackToTitle();
  });

  $('btn-continue')?.addEventListener('click', () => {
    playSelectSound();
    closeMetaScreens();
    metaHooks.onResumeRun();
  });

  $('home-contracts-btn')?.addEventListener('click', () => {
    const profile = metaHooks.getProfile() || loadProfileFromStorage();
    if (hasUnreadStoryHomeMail(profile)) {
      playErrorSound();
      showEuclidMessage('home_story_mail_block', {}, { duration: 5000, layout: 'meta' });
      pulseUnreadStoryMailTiles(profile);
      return;
    }
    playSelectSound();
    openContractSelectScreen({ regenerate: contractCandidates.length === 0 });
  });

  const homeMailModal = $('home-mail-modal');
  $('home-mail-attachment-btn')?.addEventListener('click', () => {
    if (!activeMailAttachmentDialogueId) return;
    playSelectSound();
    const targetDialogueId = activeMailAttachmentDialogueId;
    playCommDialogue(targetDialogueId, {
      onComplete: () => {
        // 元の #home-mail-modal は開いたまま維持してフォーカスを戻す
        $('home-mail-attachment-btn')?.focus?.();
      },
    });
  });
  $('home-mail-modal-close-footer-btn')?.addEventListener('click', () => {
    playClickSound();
    closeMailModal({ force: true });
  });
  homeMailModal?.addEventListener('click', (e) => {
    if (e.target === homeMailModal && closeMailModal({ force: false })) {
      playClickSound();
    }
  });

  const simStartModal = $('confirm-sim-start-modal');
  const launchSimTest = () => {
    unlockAudio();
    playSelectSound();
    const mapSeed = (Date.now() ^ Math.floor(Math.random() * 1e9)) % 2147483645 || 77777;
    closeMetaScreens();
    metaHooks.onLaunchRun({
      difficulty: 0,
      activeUpgradeIds: [],
      totalFloors: getDifficultyConfig(0)?.totalFloors ?? 10,
      mapSeed,
      bossRules: [],
      contractId: null,
      bonusCr: 0,
      contractXpMult: 1,
      freeplay: false,
    });
  };
  $('home-sim-test-btn')?.addEventListener('click', () => {
    playSelectSound();
    if (simStartModal) {
      simStartModal.style.display = 'flex';
    } else {
      launchSimTest();
    }
  });
  $('confirm-sim-start-cancel')?.addEventListener('click', () => {
    playClickSound();
    if (simStartModal) simStartModal.style.display = 'none';
  });
  simStartModal?.addEventListener('click', (e) => {
    if (e.target === simStartModal) {
      playClickSound();
      simStartModal.style.display = 'none';
    }
  });
  $('confirm-sim-start-ok')?.addEventListener('click', () => {
    if (simStartModal) simStartModal.style.display = 'none';
    launchSimTest();
  });

  $('btn-codex')?.addEventListener('click', () => {
    playSelectSound();
    setScreenDisplay('home-screen', 'none');
    metaHooks.onOpenCodex();
  });

  $('btn-archive')?.addEventListener('click', () => {
    playSelectSound();
    setScreenDisplay('home-screen', 'none');
    metaHooks.onOpenArchive();
  });

  $('btn-profile')?.addEventListener('click', () => {
    playSelectSound();
    setScreenDisplay('home-screen', 'none');
    metaHooks.onOpenProfile();
  });

  const homeCmdIds = [
    'btn-continue',
    'home-contracts-btn',
    'home-sim-test-btn',
    'btn-profile',
    'btn-codex',
    'btn-archive',
    'home-system-btn',
    'home-back-title-btn',
  ];
  homeCmdIds.forEach((cmdId) => {
    const btn = $(cmdId);
    if (!btn) return;
    const handleFocusHint = () => {
      if (lastFocusedHomeCmdId === cmdId) return;
      const info = homeFocusMessages[cmdId];
      if (!info) return;
      lastFocusedHomeCmdId = cmdId;
      showEuclidDirectMessage(info.text, {
        layout: 'meta',
        expression: info.expression || 'NORMAL',
        statusTag: info.statusTag || 'ONLINE',
        duration: 5000,
      });
    };
    btn.addEventListener('mouseenter', handleFocusHint);
    btn.addEventListener('focus', handleFocusHint);
  });

  $('home-system-btn')?.addEventListener('click', () => {
    playSelectSound();
    const cur = metaHooks.getProfile() || loadProfileFromStorage();
    const chkLite = $('chk-home-lite-mode');
    if (chkLite) chkLite.checked = cur.renderQuality === 'lite';
    syncHomeAudioControls(cur);
    syncPlayGuideControlsUI();
    setScreenDisplay('home-system-modal', 'flex');
  });

  $('btn-home-play-guide')?.addEventListener('click', () => {
    playSelectSound();
    setScreenDisplay('home-system-modal', 'none');
    openPlayGuideModal();
  });

  $('home-bgm-volume')?.addEventListener('input', (e) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
    const vol = pct / 100;
    setBgmVolume(vol);
    const valEl = $('home-bgm-volume-val');
    if (valEl) valEl.textContent = `${pct}%`;
    const sysSlider = $('sys-bgm-volume');
    const sysVal = $('sys-bgm-volume-val');
    if (sysSlider) sysSlider.value = String(pct);
    if (sysVal) sysVal.textContent = `${pct}%`;
    const cur = metaHooks.getProfile() || loadProfileFromStorage();
    const updated = saveProfileToStorage({ ...cur, bgmVolume: vol });
    metaHooks.setProfile(updated);
  });

  $('home-se-volume')?.addEventListener('input', (e) => {
    const pct = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
    const vol = pct / 100;
    setSeVolume(vol);
    const valEl = $('home-se-volume-val');
    if (valEl) valEl.textContent = `${pct}%`;
    const sysSlider = $('sys-se-volume');
    const sysVal = $('sys-se-volume-val');
    if (sysSlider) sysSlider.value = String(pct);
    if (sysVal) sysVal.textContent = `${pct}%`;
    const cur = metaHooks.getProfile() || loadProfileFromStorage();
    const updated = saveProfileToStorage({ ...cur, seVolume: vol });
    metaHooks.setProfile(updated);
  });

  $('home-se-volume')?.addEventListener('change', (e) => {
    if ((Number(e.target.value) || 0) > 0) {
      playClickSound();
    }
  });

  $('home-system-close-btn')?.addEventListener('click', () => {
    playClickSound();
    setScreenDisplay('home-system-modal', 'none');
  });

  $('home-system-modal')?.addEventListener('click', (e) => {
    if (e.target === $('home-system-modal')) {
      playClickSound();
      setScreenDisplay('home-system-modal', 'none');
    }
  });

  // ヘッダー外側下部右側 3Dネオン勲章の個別ホバー・タップツールチップ（rank1 / rank10 / ...）
  const medalTray = $('home-rank-medal');
  const medalWrap = $('header-medal-canvas-wrap');
  const medalTip = $('medal-tooltip');
  if (medalTray && medalTip) {
    const resolveHoveredMedalTier = (clientX) => {
      const list = headerMedalRuntime.currentList || [];
      if (!list.length || !medalWrap) return null;
      const rect = medalWrap.getBoundingClientRect();
      if (rect.width <= 0) return null;
      if (clientX < rect.left - 4 || clientX > rect.right + 4) return null;
      const relX = Math.max(0, Math.min(rect.width - 0.001, clientX - rect.left));
      const idx = Math.min(list.length - 1, Math.floor((relX / rect.width) * list.length));
      return MEDAL_TIER_BY_KEY[list[idx]] || null;
    };

    const showMedalRankTip = (tierDef, clientX, clientY) => {
      if (!tierDef) {
        medalTip.classList.remove('visible');
        return;
      }
      const ptBadge = $('medal-tooltip-pt-badge');
      const tipBody = $('medal-tooltip-body');
      if (ptBadge) {
        ptBadge.textContent = tierDef.rankLabel;
        ptBadge.style.color = tierDef.accent;
        ptBadge.style.borderColor = tierDef.accent;
      }
      if (tipBody) {
        tipBody.innerHTML = '';
      }
      const tipW = medalTip.offsetWidth || 104;
      const tipH = medalTip.offsetHeight || 36;
      const x = Math.min(window.innerWidth - tipW - 10, clientX + 12);
      const y = Math.min(window.innerHeight - tipH - 10, clientY + 16);
      medalTip.style.left = Math.max(10, x) + 'px';
      medalTip.style.top = Math.max(10, y) + 'px';
      medalTip.classList.add('visible');
    };

    medalTray.addEventListener('mousemove', (e) => {
      const tierDef = resolveHoveredMedalTier(e.clientX);
      showMedalRankTip(tierDef, e.clientX, e.clientY);
    });
    medalTray.addEventListener('mouseleave', () => medalTip.classList.remove('visible'));
    medalTray.addEventListener('click', (e) => {
      e.stopPropagation();
      const rect = medalWrap ? medalWrap.getBoundingClientRect() : medalTray.getBoundingClientRect();
      const tierDef = resolveHoveredMedalTier(e.clientX) || MEDAL_TIER_BY_KEY[(headerMedalRuntime.currentList || [])[0]] || null;
      if (!tierDef) return;
      if (medalTip.classList.contains('visible') && $('medal-tooltip-pt-badge')?.textContent === tierDef.rankLabel) {
        medalTip.classList.remove('visible');
      } else {
        showMedalRankTip(tierDef, e.clientX || (rect.left + rect.width * 0.5), rect.bottom);
      }
    });
    document.addEventListener('click', (e) => {
      if (!medalTray.contains(e.target)) {
        medalTip.classList.remove('visible');
      }
    });
  }

  $('home-theme-select')?.addEventListener('change', (e) => {
    const cur = metaHooks.getProfile() || loadProfileFromStorage();
    if (getProfileRankInfo(cur).rank < 31) return;
    const themeId = e.target.value;
    playClickSound();
    const updated = saveProfileToStorage({ ...cur, selectedThemeId: themeId });
    metaHooks.setProfile(updated);
    applyProfileUiTheme(updated);
    renderHomeScreen();
  });

  $('chk-home-lite-mode')?.addEventListener('change', (e) => {
    const mode = e.target.checked ? 'lite' : 'high';
    playClickSound();
    const cur = metaHooks.getProfile() || loadProfileFromStorage();
    const updated = saveProfileToStorage({ ...cur, renderQuality: mode });
    metaHooks.setProfile(updated);
    metaHooks.setRenderQuality(mode);
    applyProfileUiTheme(updated);
    syncHeaderRankMedal(getProfileRankInfo(updated).rank);
    showToast(mode === 'lite' ? '軽量描画モード（Lite）を有効化しました' : '通常描画モード（High）に切り替えました');
  });

  $('btn-export-json')?.addEventListener('click', () => {
    playSelectSound();
    const profile = metaHooks.getProfile() || loadProfileFromStorage();
    const currentRun = loadRunFromStorage();
    const runSummary = summarizeRunSave(currentRun);
    const jsonText = exportSaveToJsonString({ profile, runSave: currentRun });
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `polygolf-save-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (runSummary) {
      showToast(`セーブデータを書き出しました（中断データ: ${runSummary.label} を含む）`);
    } else {
      showToast('セーブデータを書き出しました（プロフィールのみ・中断データなし）');
    }
  });

  const fileInput = $('import-json-file-input');
  $('btn-import-json')?.addEventListener('click', () => {
    playSelectSound();
    if (fileInput) {
      fileInput.value = '';
      fileInput.click();
    }
  });

  fileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    requestSaveImportWithConfirm(text, { source: 'home' });
  });

  $('confirm-import-cancel')?.addEventListener('click', () => {
    playClickSound();
    pendingImportContext = null;
    setScreenDisplay('confirm-import-modal', 'none');
  });

  $('confirm-import-modal')?.addEventListener('click', (e) => {
    if (e.target === $('confirm-import-modal')) {
      playClickSound();
      pendingImportContext = null;
      setScreenDisplay('confirm-import-modal', 'none');
    }
  });

  $('confirm-import-ok')?.addEventListener('click', () => {
    playSelectSound();
    setScreenDisplay('confirm-import-modal', 'none');
    if (!pendingImportContext) return;
    const ctx = pendingImportContext;
    pendingImportContext = null;
    const imported = importValidatedSaveBundle(ctx.bundleData);
    contractCandidates = [];
    metaHooks.setProfile(imported.profile);
    applyProfileUiTheme(imported.profile);
    if (typeof ctx.onImported === 'function') {
      ctx.onImported(imported, ctx);
    } else {
      renderHomeScreen();
    }
    if (imported.runSummary) {
      showToast(`セーブデータを復元しました（中断データ: ${imported.runSummary.label} を読み込みました）`);
    } else if (ctx.runWarning) {
      showToast('プロフィールを復元しました（破損・非互換の中断データは除外されました）');
    } else {
      showToast('セーブデータを復元しました（中断データなし）');
    }
  });
}

let isStageTransitionRunning = false;

/**
 * ブリーフィングからマップへの画面切り替え演出（PTN-04: 量子暗号防壁ブレイク + SE-08）を再生する
 * @param {object} config
 * @param {{ onCovered?: () => void, onComplete?: () => void, mode?: 'launch' | 'reboot', floorLabel?: string }} callbacks
 */
export function playStageEnterTransition(config, { onCovered, onComplete, mode = 'launch', floorLabel = '' } = {}) {
  const overlayEl = $('cyber-transition-overlay');
  const mountEl = $('transition-dynamic-mount');
  const blTelemetryEl = $('hud-bl-telemetry');
  const trTelemetryEl = $('hud-tr-telemetry');

  if (!overlayEl || !mountEl) {
    onCovered?.();
    onComplete?.();
    return;
  }
  if (isStageTransitionRunning) {
    onCovered?.();
    onComplete?.();
    return;
  }
  isStageTransitionRunning = true;

  const isReboot = mode === 'reboot';
  const diffCfg = getDifficultyConfig(config?.difficulty);
  const secCode = diffCfg?.code || (config?.difficulty === 0 ? 'SIM-00' : `SEC-0${config?.difficulty ?? 1}`);
  const floorsStr = String(config?.totalFloors || 14).padStart(2, '0');
  const resolvedFloor = floorLabel || '01F';
  if (trTelemetryEl) {
    trTelemetryEl.innerHTML = isReboot
      ? `${secCode}<br>FLOOR: ${resolvedFloor} [REBOOT]`
      : `${secCode}<br>FLOOR: 01F → ${floorsStr}F`;
  }
  if (blTelemetryEl) {
    blTelemetryEl.textContent = 'LINK STABILITY: 0.0%';
  }

  mountEl.innerHTML = `
    <div class="p4-doors">
      <div class="p4-door-left"></div>
      <div class="p4-door-right"></div>
    </div>
    <div class="p4-cipher-box" id="p4-scramble">${isReboot ? 'AUTH-KEY: #REBOOT-CONTRACT-SYNC' : 'AUTH-KEY: #9F4A-7C2E-00X1'}</div>
    <div class="tx-status-box">
      <div class="tx-phase-pill state-warn" id="tx-pill">${isReboot ? 'CONTRACT OVERRIDE // REBOOTING' : 'AUTH BARRIER // DECRYPTING'}</div>
      <div class="tx-main-label" id="tx-main">${isReboot ? 'システム再接続中...' : '量子暗号防壁を解除中...'}</div>
      <div class="tx-sub-label" id="tx-sub">${isReboot ? 'RESTORING SECTOR SESSION' : 'BYPASSING SECTOR FIREWALL'}</div>
      <div class="tx-progress-track">
        <div class="tx-progress-fill" id="tx-bar"></div>
      </div>
    </div>
  `;

  overlayEl.classList.remove('is-complete', 'is-hidden', 'is-active');
  overlayEl.style.display = 'flex';
  void overlayEl.offsetWidth;
  overlayEl.classList.add('is-active');

  const durationMs = 1500;
  const seHandle = playStageEnterTransitionSE(durationMs / 1000);
  const startTime = performance.now();
  const hexChars = '0123456789ABCDEF#XYZ';

  let rafId = null;
  let coveredDone = false;
  let finished = false;

  const ensureCovered = () => {
    if (coveredDone) return;
    coveredDone = true;
    onCovered?.();
  };

  // フェードイン完了直後に背面のブリーフィング画面をマップ画面へ切り替える
  const coverTimer = setTimeout(ensureCovered, 260);

  const finish = (bySkip) => {
    if (finished) return;
    finished = true;
    clearTimeout(coverTimer);
    if (rafId) cancelAnimationFrame(rafId);
    overlayEl.removeEventListener('click', onSkipClick);
    ensureCovered();

    if (bySkip) {
      seHandle?.stop?.();
      overlayEl.classList.add('is-complete');
      const pillEl = $('tx-pill');
      const mainEl = $('tx-main');
      if (pillEl) {
        pillEl.classList.remove('state-warn');
        pillEl.classList.add('state-ok');
        pillEl.textContent = 'SKIPPED // FAST LINK';
      }
      if (mainEl) {
        mainEl.textContent = '接続完了';
        mainEl.style.color = 'var(--tx-emerald)';
      }
    }

    overlayEl.classList.remove('is-active');
    overlayEl.classList.add('is-hidden');

    setTimeout(() => {
      overlayEl.style.display = 'none';
      overlayEl.classList.remove('is-complete', 'is-active', 'is-hidden');
      mountEl.innerHTML = '';
      isStageTransitionRunning = false;
      onComplete?.();
    }, 380);
  };

  const onSkipClick = () => {
    finish(true);
  };
  overlayEl.addEventListener('click', onSkipClick);

  const tick = (now) => {
    if (finished) return;
    const elapsed = now - startTime;
    const ratio = Math.min(1, elapsed / durationMs);
    const pct = Math.floor(ratio * 100);

    const barEl = $('tx-bar');
    const pillEl = $('tx-pill');
    const mainEl = $('tx-main');
    const subEl = $('tx-sub');
    const scrambleEl = $('p4-scramble');

    if (barEl) barEl.style.width = `${pct}%`;
    if (blTelemetryEl) blTelemetryEl.textContent = `LINK STABILITY: ${(ratio * 99.9).toFixed(1)}%`;

    if (scrambleEl) {
      if (ratio < 0.72) {
        let code = 'AUTH-KEY: ';
        for (let i = 0; i < 14; i++) {
          code += (i === 4 || i === 9) ? '-' : hexChars[Math.floor(Math.random() * hexChars.length)];
        }
        scrambleEl.textContent = code;
      } else {
        scrambleEl.textContent = 'AUTH-KEY: #EUCLID-VERIFIED-OK';
      }
    }

    if (ratio < 0.35) {
      if (pillEl) pillEl.classList.add('state-warn');
    } else if (ratio < 0.72) {
      if (pillEl) {
        pillEl.classList.remove('state-warn');
        pillEl.textContent = 'SYNCHRONIZING // 68%';
      }
      if (mainEl) {
        mainEl.textContent = '空間データ同期中...';
      }
    } else {
      overlayEl.classList.add('is-complete');
      if (pillEl) {
        pillEl.classList.remove('state-warn');
        pillEl.classList.add('state-ok');
        pillEl.textContent = 'LINK ESTABLISHED // 100%';
      }
      if (mainEl) {
        mainEl.textContent = isReboot ? '再接続完了' : '接続完了';
        mainEl.style.color = 'var(--tx-emerald)';
      }
      if (subEl) {
        subEl.textContent = isReboot ? `REJOINING SECTOR // ${resolvedFloor}` : 'ENTERING STAGE MAP // 01F';
      }
    }

    if (ratio < 1) {
      rafId = requestAnimationFrame(tick);
    } else {
      finish(false);
    }
  };

  rafId = requestAnimationFrame(tick);
}

function bindContractAndBriefingListeners() {
  $('contract-back-home-btn')?.addEventListener('click', () => {
    playSelectSound();
    openHomeScreen();
  });

  $('contract-proceed-briefing-btn')?.addEventListener('click', () => {
    playSelectSound();
    openBriefingScreen();
  });

  const backToContracts = () => {
    playSelectSound();
    openContractSelectScreen({ regenerate: false });
  };
  $('briefing-back-btn')?.addEventListener('click', backToContracts);
  $('briefing-prev-step-btn')?.addEventListener('click', backToContracts);

  $('briefing-launch-btn')?.addEventListener('click', () => {
    if (isStageTransitionRunning) return;
    unlockAudio();
    playSelectSound();
    const active = contractCandidates[selectedContractIdx] || contractCandidates[0];
    if (!active) return;
    const launchConfig = {
      difficulty: active.difficulty,
      activeUpgradeIds: [...selectedUpgradeIds],
      totalFloors: active.totalFloors,
      mapSeed: active.mapSeed,
      bossRules: active.bossRules,
      contractId: active.contract?.id || null,
      contractCity: active.city || '',
      contractCategoryLabel: active.categoryLabel || '',
      bonusCr: active.bonusCr || 0,
      contractXpMult: active.contractXpMult || 1,
      freeplay: false,
    };
    contractCandidates = [];

    let pendingStartSelection = null;
    playStageEnterTransition(launchConfig, {
      onCovered: () => {
        closeMetaScreens();
        pendingStartSelection = metaHooks.onLaunchRun({
          ...launchConfig,
          skipSonar: true,
          deferStartSelection: true,
        });
      },
      onComplete: () => {
        if (typeof pendingStartSelection === 'function') {
          const fn = pendingStartSelection;
          pendingStartSelection = null;
          fn();
        }
      },
    });
  });
}

/**
 * ホーム画面（シングルモード拠点）を初期化する
 */
export function initHome(hooks = {}) {
  Object.assign(metaHooks, hooks);
  applyProfileUiTheme();
  bindHomeListeners();
}

/**
 * 依頼選択・作戦ブリーフィング画面を初期化する
 */
export function initBriefing(hooks = {}) {
  Object.assign(metaHooks, hooks);
  bindContractAndBriefingListeners();
}
