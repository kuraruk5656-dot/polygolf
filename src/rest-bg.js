// ============================================================================
// セーフゾーン（休憩ノード）用 Canvas 2D 背景レンダラ
// パターン02「バイタル・ウェーブ（Vital Sine Oscilloscope）」を描画・管理する
// ============================================================================

const runtime = {
  rafId: null,
  renderer: null,
  canvas: null,
  isLite: false,
  resizeBound: false,
};

/**
 * バイタル波形背景用 Canvas 2D レンダラを生成する
 * @param {HTMLCanvasElement} canvas
 * @param {boolean} isLite
 */
function createRestBgRenderer(canvas, isLite) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  let W = 0;
  let H = 0;
  let dpr = 1;
  let sparks = [];

  function initState() {
    const count = isLite ? 10 : 24;
    sparks = [];
    for (let i = 0; i < count; i++) {
      sparks.push({
        x: Math.random() * W,
        y: H * (0.45 + Math.random() * 0.45),
        vx: 6 + Math.random() * 14,
        r: 1 + Math.random() * 1.6,
        a: 0.15 + Math.random() * 0.35,
      });
    }
  }

  function resize() {
    const rect = canvas.parentElement?.getBoundingClientRect() || canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, isLite ? 1 : 1.5);
    W = Math.max(1, Math.floor(rect.width));
    H = Math.max(1, Math.floor(rect.height));
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initState();
  }

  function draw(t, dt) {
    ctx.clearRect(0, 0, W, H);

    // 基準ラインと微細な座標目盛り
    const midY = H * 0.66;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(W, midY);
    const step = Math.max(36, Math.floor(W / 24));
    for (let x = step; x < W; x += step) {
      ctx.moveTo(x, midY - 5);
      ctx.lineTo(x, midY + 5);
    }
    ctx.stroke();

    // 多層サイン波＋一定周期で走る穏やかな EKG 修復パルス
    const layers = isLite
      ? [{ amp: 16, freq: 0.006, speed: 0.8, color: 'rgba(52, 211, 153, 0.36)', lw: 1.5, ekg: true }]
      : [
          { amp: 24, freq: 0.0045, speed: 0.55, color: 'rgba(56, 189, 248, 0.18)', lw: 1.2, ekg: false },
          { amp: 18, freq: 0.0065, speed: 0.9, color: 'rgba(16, 185, 129, 0.25)', lw: 1.4, ekg: false },
          { amp: 12, freq: 0.008, speed: 1.15, color: 'rgba(52, 211, 153, 0.52)', lw: 1.8, ekg: true },
        ];

    const pulseX = ((t * 140) % (W + 260)) - 130;

    for (const layer of layers) {
      ctx.beginPath();
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.lw;
      const dx = isLite ? 8 : 4;
      for (let x = 0; x <= W; x += dx) {
        let y =
          midY +
          Math.sin(x * layer.freq + t * layer.speed) * layer.amp +
          Math.sin(x * layer.freq * 0.45 - t * 0.4) * (layer.amp * 0.4);
        if (layer.ekg) {
          const dist = x - pulseX;
          if (Math.abs(dist) < 42) {
            const n = dist / 42;
            const spike = Math.exp(-n * n * 16) * Math.sin(n * Math.PI * 2.5) * -32;
            y += spike;
          }
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // 右方向へ漂う微小粒子スパーク
    for (const s of sparks) {
      s.x += s.vx * dt;
      if (s.x > W + 10) s.x = -10;
      ctx.fillStyle = `rgba(52, 211, 153, ${s.a})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y + Math.sin(t * 1.2 + s.x * 0.01) * 4, s.r, 0, Math.PI * 2);
      ctx.fill();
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
 * セーフゾーン画面の背景アニメーションを停止する
 */
export function stopRestBackground() {
  if (runtime.rafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(runtime.rafId);
  }
  runtime.rafId = null;
  runtime.renderer = null;
}

/**
 * セーフゾーン画面の背景アニメーションを開始する
 * @param {HTMLCanvasElement|null} canvas
 * @param {boolean} isLite
 */
export function startRestBackground(canvas, isLite = false) {
  stopRestBackground();
  if (!canvas || typeof requestAnimationFrame !== 'function') return;

  ensureResizeListener();
  runtime.canvas = canvas;
  runtime.isLite = Boolean(isLite);

  const renderer = createRestBgRenderer(canvas, runtime.isLite);
  if (!renderer) return;
  runtime.renderer = renderer;

  const screenEl = canvas.parentElement;
  let lastFrame = performance.now();
  const startTime = lastFrame;

  const loop = (now) => {
    // 画面が非表示になった場合は自動停止
    if (screenEl && screenEl.style.display === 'none') {
      stopRestBackground();
      return;
    }
    const minDelta = runtime.isLite ? 66 : 0;
    const elapsedMs = now - lastFrame;
    if (elapsedMs >= minDelta) {
      const dt = Math.min(runtime.isLite ? 0.1 : 0.05, elapsedMs * 0.001);
      lastFrame = now;
      renderer.draw((now - startTime) * 0.001, dt);
    }
    runtime.rafId = requestAnimationFrame(loop);
  };

  renderer.draw(0, 0.016);
  runtime.rafId = requestAnimationFrame(loop);
}

/**
 * 描画品質（Liteモード）切り替え時にセーフゾーン背景がアクティブなら再始動する
 * @param {boolean} isLite
 */
export function setRestBackgroundLiteMode(isLite) {
  const nextLite = Boolean(isLite);
  if (runtime.isLite === nextLite) return;
  runtime.isLite = nextLite;
  if (runtime.rafId !== null && runtime.canvas) {
    startRestBackground(runtime.canvas, runtime.isLite);
  }
}
