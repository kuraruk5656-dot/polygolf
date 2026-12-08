// ============================================================================
// イベントノード用 Canvas 2D 背景レンダラ
// 5タイプ（1-B / 2-C / 3-E / 4-D / 5-A）の背景アニメーションを描画・管理する
// ============================================================================

import { EVENT_BG_PATTERNS } from './masters.js';

const DEFAULT_BG_TYPE = '1-B';

const runtime = {
  rafId: null,
  renderer: null,
  canvas: null,
  patternId: DEFAULT_BG_TYPE,
  isLite: false,
  resizeBound: false,
};

/**
 * パターンIDに対応する Canvas 2D レンダラを生成する
 * @param {string} patternId - '1-B' | '2-C' | '3-E' | '4-D' | '5-A'
 * @param {HTMLCanvasElement} canvas
 * @param {boolean} isLite
 */
function createEventBgRenderer(patternId, canvas, isLite) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const resolvedId = EVENT_BG_PATTERNS[patternId] ? patternId : DEFAULT_BG_TYPE;
  let W = 0;
  let H = 0;
  let dpr = 1;
  const scaleFactor = isLite ? 0.35 : 1.0;

  // 決定論的疑似乱数ヘルパー
  let seed = resolvedId.charCodeAt(0) * 137 + resolvedId.charCodeAt(2) * 31;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const state = {};

  function initState() {
    seed = resolvedId.charCodeAt(0) * 137 + resolvedId.charCodeAt(2) * 31;
    if (resolvedId === '1-B') {
      const count = Math.max(14, Math.floor(42 * scaleFactor));
      state.nodes = Array.from({ length: count }, () => ({
        x: rand() * W,
        y: rand() * H,
        vx: (rand() - 0.5) * 18,
        vy: (rand() - 0.5) * 14,
        size: 4 + rand() * 10,
        hex: Math.floor(rand() * 0xFFF).toString(16).toUpperCase().padStart(3, '0'),
        isHex: rand() > 0.45,
      }));
    } else if (resolvedId === '2-C') {
      state.cubes = Array.from({ length: Math.max(10, Math.floor(26 * scaleFactor)) }, () => ({
        x: (rand() - 0.5) * W * 0.8,
        y: rand() * H,
        s: 6 + rand() * 14,
        vy: 25 + rand() * 45,
      }));
    } else if (resolvedId === '3-E') {
      const count = Math.max(10, Math.floor(20 * scaleFactor));
      state.nodes = Array.from({ length: count }, () => ({
        x: W * (0.08 + rand() * 0.84),
        y: H * (0.12 + rand() * 0.76),
      }));
      state.edges = [];
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const d = Math.hypot(state.nodes[i].x - state.nodes[j].x, state.nodes[i].y - state.nodes[j].y);
          if (d < Math.min(W, H) * 0.34) state.edges.push([i, j]);
        }
      }
    } else if (resolvedId === '4-D') {
      const colCount = Math.max(8, Math.floor(14 * scaleFactor));
      state.cols = Array.from({ length: colCount }, (_, i) => ({
        x: (i + 0.5) * (W / colCount),
        w: 14 + rand() * 24,
        phase: rand() * Math.PI * 2,
      }));
      state.particles = Array.from({ length: Math.max(14, Math.floor(38 * scaleFactor)) }, () => ({
        x: rand() * W,
        y: rand() * H,
        vy: 14 + rand() * 28,
        size: 3 + rand() * 4,
        plus: rand() > 0.5,
      }));
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = isLite ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.floor(rect.width));
    H = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initState();
  }

  function draw(t) {
    const cx = W * 0.5;
    const cy = H * 0.5;

    if (resolvedId === '1-B') {
      ctx.fillStyle = '#050a14';
      ctx.fillRect(0, 0, W, H);
      const dt = isLite ? 0.05 : 0.016;
      for (const n of state.nodes) {
        n.x = (n.x + n.vx * dt + W) % W;
        n.y = (n.y + n.vy * dt + H) % H;
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1;
      for (let i = 0; i < state.nodes.length; i++) {
        for (let j = i + 1; j < state.nodes.length; j++) {
          const d = Math.hypot(state.nodes[i].x - state.nodes[j].x, state.nodes[i].y - state.nodes[j].y);
          if (d < 130) {
            ctx.globalAlpha = (1 - d / 130) * 0.35;
            ctx.beginPath();
            ctx.moveTo(state.nodes[i].x, state.nodes[i].y);
            ctx.lineTo(state.nodes[j].x, state.nodes[j].y);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
      ctx.font = '10px monospace';
      for (const n of state.nodes) {
        if (n.isHex) {
          ctx.fillStyle = 'rgba(100, 116, 139, 0.65)';
          ctx.fillText('0x' + n.hex, n.x, n.y);
        } else {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.strokeRect(n.x - n.size * 0.5, n.y - n.size * 0.5, n.size, n.size);
        }
      }
    } else if (resolvedId === '2-C') {
      ctx.fillStyle = '#080518';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.22)';
      ctx.lineWidth = 1;
      for (const top of [true, false]) {
        const yEdge = top ? 0 : H;
        const yHor = top ? H * 0.36 : H * 0.64;
        for (let i = -9; i <= 9; i++) {
          ctx.beginPath();
          ctx.moveTo(cx + i * 28, yHor);
          ctx.lineTo(cx + i * W * 0.16, yEdge);
          ctx.stroke();
        }
        for (let r = 1; r <= 6; r++) {
          const p = ((r / 6) + (t * 0.22)) % 1;
          const y = yHor + (yEdge - yHor) * (p * p);
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
      }
      const dt = isLite ? 0.05 : 0.016;
      for (const c of state.cubes) {
        c.y -= c.vy * dt;
        if (c.y < -20) c.y = H + 20;
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
        ctx.fillStyle = 'rgba(76, 29, 149, 0.35)';
        ctx.fillRect(cx + c.x, c.y, c.s, c.s);
        ctx.strokeRect(cx + c.x, c.y, c.s, c.s);
      }
    } else if (resolvedId === '3-E') {
      ctx.fillStyle = '#100a03';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
      ctx.lineWidth = 1;
      for (const [i, j] of state.edges) {
        const a = state.nodes[i];
        const b = state.nodes[j];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      for (let k = 0; k < state.edges.length; k += 3) {
        const [i, j] = state.edges[k];
        const a = state.nodes[i];
        const b = state.nodes[j];
        const p = (t * 0.55 + k * 0.21) % 1;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const n of state.nodes) {
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(n.x, n.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (resolvedId === '4-D') {
      ctx.fillStyle = '#031214';
      ctx.fillRect(0, 0, W, H);
      for (const c of state.cols) {
        const op = 0.06 + 0.05 * Math.sin(t + c.phase);
        ctx.fillStyle = `rgba(6, 182, 212, ${op})`;
        ctx.fillRect(c.x - c.w * 0.5, 0, c.w, H);
      }
      const dt = isLite ? 0.05 : 0.016;
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
      ctx.lineWidth = 1.4;
      for (const p of state.particles) {
        p.y -= p.vy * dt;
        if (p.y < -15) p.y = H + 15;
        if (p.plus) {
          ctx.beginPath();
          ctx.moveTo(p.x - p.size, p.y);
          ctx.lineTo(p.x + p.size, p.y);
          ctx.moveTo(p.x, p.y - p.size);
          ctx.lineTo(p.x, p.y + p.size);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - p.size);
          ctx.lineTo(p.x + p.size, p.y);
          ctx.lineTo(p.x, p.y + p.size);
          ctx.lineTo(p.x - p.size, p.y);
          ctx.closePath();
          ctx.stroke();
        }
      }
    } else if (resolvedId === '5-A') {
      ctx.fillStyle = '#140406';
      ctx.fillRect(0, 0, W, H);
      const rad = Math.min(W, H) * 0.4;
      const pulse = 1 + 0.08 * Math.sin(t * 2.4);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + t * 0.08;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
        ctx.lineTo(cx + Math.cos(a) * Math.max(W, H), cy + Math.sin(a) * Math.max(W, H));
        ctx.stroke();
      }
      for (let i = 1; i <= 4; i++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * (i % 2 ? 0.35 : -0.25));
        ctx.strokeStyle = i === 1 ? 'rgba(239, 68, 68, 0.7)' : 'rgba(249, 115, 22, 0.32)';
        ctx.lineWidth = i === 1 ? 3 : 1.5;
        ctx.setLineDash([24, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, rad * (i / 4) * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.setLineDash([]);
    }
  }

  resize();
  return { resize, draw };
}

function ensureResizeListener() {
  if (runtime.resizeBound || typeof window === 'undefined') return;
  runtime.resizeBound = true;
  window.addEventListener('resize', () => {
    if (runtime.rafId !== null && runtime.renderer) {
      runtime.renderer.resize();
    }
  });
}

/**
 * イベント画面の背景アニメーションを停止する
 */
export function stopEventBackground() {
  if (runtime.rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(runtime.rafId);
  }
  runtime.rafId = null;
  runtime.renderer = null;
}

/**
 * イベント画面の背景アニメーションを開始する
 * @param {string} patternId
 * @param {HTMLCanvasElement|null} canvas
 * @param {boolean} isLite
 */
export function startEventBackground(patternId, canvas, isLite = false) {
  stopEventBackground();
  if (!canvas || typeof requestAnimationFrame !== 'function') return;

  ensureResizeListener();
  const resolvedId = EVENT_BG_PATTERNS[patternId] ? patternId : DEFAULT_BG_TYPE;
  runtime.canvas = canvas;
  runtime.patternId = resolvedId;
  runtime.isLite = Boolean(isLite);

  const renderer = createEventBgRenderer(resolvedId, canvas, runtime.isLite);
  if (!renderer) return;
  runtime.renderer = renderer;

  // 背景コンテナの下地色もパターンに合わせる
  const screenEl = canvas.parentElement;
  if (screenEl && EVENT_BG_PATTERNS[resolvedId]) {
    screenEl.style.background = EVENT_BG_PATTERNS[resolvedId].bg;
  }

  let lastFrame = 0;
  const startTime = performance.now();

  const loop = (now) => {
    // 画面が非表示になった場合は自動停止
    if (screenEl && screenEl.style.display === 'none') {
      stopEventBackground();
      return;
    }
    const minDelta = runtime.isLite ? 66 : 0;
    if (now - lastFrame >= minDelta) {
      lastFrame = now;
      renderer.draw((now - startTime) * 0.001);
    }
    runtime.rafId = requestAnimationFrame(loop);
  };

  renderer.draw(0);
  runtime.rafId = requestAnimationFrame(loop);
}

/**
 * 描画品質（Liteモード）切り替え時にイベント背景がアクティブなら再始動する
 * @param {boolean} isLite
 */
export function setEventBackgroundLiteMode(isLite) {
  const nextLite = Boolean(isLite);
  if (runtime.isLite === nextLite) return;
  runtime.isLite = nextLite;
  if (runtime.rafId !== null && runtime.canvas) {
    startEventBackground(runtime.patternId, runtime.canvas, runtime.isLite);
  }
}
