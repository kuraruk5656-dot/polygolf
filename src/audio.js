// ============================================================================
// audio.js - Web Audio API サウンド合成・再生制御モジュール
// 依存先: ./masters.js (SE_MASTER) のみ（DOM / Three.js 非依存）
// ============================================================================

import { SE_MASTER } from './masters.js';

const AudioCtxClass = typeof window !== 'undefined'
  ? (window.AudioContext || window.webkitAudioContext)
  : null;

export const audioCtx = AudioCtxClass ? new AudioCtxClass() : null;
export const masterGainNode = audioCtx ? audioCtx.createGain() : null;

if (masterGainNode && audioCtx) {
  masterGainNode.gain.value = 1.0;
  masterGainNode.connect(audioCtx.destination);
}

export const resumeAudio = () => {
  if (audioCtx && audioCtx.state === 'suspended') {
    return audioCtx.resume();
  }
  return Promise.resolve();
};

const SE_MAP = Object.fromEntries(SE_MASTER.map(s => [s.id, s]));
const activeLoopSE = {};

function createTone({
  type = 'sine',
  freqStart,
  freqEnd,
  startTime,
  duration,
  volStart = 0.3,
  volEnd = 0.001,
}) {
  if (!audioCtx || !masterGainNode) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, startTime);
  if (freqEnd) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), startTime + duration);
  }
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(volStart, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volEnd), startTime + duration);
  osc.connect(gain);
  gain.connect(masterGainNode);
  osc.start(startTime);
  osc.stop(startTime + duration);
}

export function playSE(id) {
  if (!audioCtx || !masterGainNode) return;
  const def = SE_MAP[id];
  if (!def) return;
  resumeAudio();
  const now = audioCtx.currentTime;

  if (def.engine === 'tone') {
    createTone({
      type: def.type || 'sine',
      freqStart: def.freqStart,
      freqEnd: def.freqEnd,
      startTime: now,
      duration: def.duration,
      volStart: def.volume ?? 0.3,
    });
  } else if (def.engine === 'seq_tone') {
    (def.notes || []).forEach(n => {
      createTone({
        type: n.type || def.type || 'sine',
        freqStart: n.freqStart,
        freqEnd: n.freqEnd,
        startTime: now + (n.delay || 0),
        duration: n.duration,
        volStart: n.volume ?? def.volume ?? 0.3,
      });
    });
  } else if (def.engine === 'echo_ping') {
    (def.notes || []).forEach(({ delay, freq, peak, duration }) => {
      const t0 = now + delay;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t0 + duration);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(masterGainNode);
      osc.start(t0);
      osc.stop(t0 + duration);
    });
  } else if (def.engine === 'noise' || def.engine === 'grain_noise') {
    const dur = def.duration || 0.15;
    const sz = Math.floor(audioCtx.sampleRate * dur);
    const buf = audioCtx.createBuffer(1, sz, audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    const isGrain = def.engine === 'grain_noise';
    for (let i = 0; i < sz; i++) {
      const scale = isGrain ? (Math.random() > 0.35 ? 1 : 0.2) : 0.4;
      d[i] = (Math.random() * 2 - 1) * scale;
    }

    const noise = audioCtx.createBufferSource();
    noise.buffer = buf;
    const filter = audioCtx.createBiquadFilter();
    filter.type = def.filterType || 'bandpass';
    filter.frequency.setValueAtTime(def.freqStart || 1000, now);
    if (def.freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(def.freqEnd, now + dur);
    }
    filter.Q.value = def.q ?? 1.0;

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(isGrain ? 0.01 : 0, now);
    gain.gain.linearRampToValueAtTime(def.volume ?? 0.5, now + (def.attack ?? 0.02));
    gain.gain.exponentialRampToValueAtTime(isGrain ? 0.001 : 0.01, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(masterGainNode);
    noise.start(now);
    noise.stop(now + dur);
  }
}

export function startSE(id) {
  if (!audioCtx || !masterGainNode) return;
  const def = SE_MAP[id];
  if (!def || def.engine !== 'loop_bass' || activeLoopSE[id]) return;
  resumeAudio();
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();

  osc.type = def.type || 'sawtooth';
  osc.frequency.setValueAtTime(def.freqStart || 55, now);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(def.filterFreq || 180, now);
  gain.gain.setValueAtTime(0.01, now);
  gain.gain.linearRampToValueAtTime(def.volume ?? 0.25, now + (def.attack ?? 0.1));

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(masterGainNode);
  osc.start(now);
  activeLoopSE[id] = { osc, gain, release: def.release ?? 0.08 };
}

export function stopSE(id) {
  if (!audioCtx) return;
  const entry = activeLoopSE[id];
  if (!entry) return;
  const now = audioCtx.currentTime;
  entry.gain.gain.linearRampToValueAtTime(0.001, now + entry.release);
  entry.osc.stop(now + entry.release);
  delete activeLoopSE[id];
}

export const [
  playSound,
  playSonarSound,
  playSubmarinePingSound,
  playSelectSound,
  playClickSound,
  playHealSound,
  playDamageSound,
  playLinkSound,
  playDestroySound,
  playErrorSound,
  playHoleInSound,
  playStageClearFanfare,
  playGameOverSound,
] = [
  'card_whoosh',
  'sonar_start',
  'turn_ping',
  'select',
  'click',
  'heal',
  'damage',
  'link',
  'destroy',
  'error',
  'hole_in',
  'stage_clear',
  'game_over',
].map(id => () => playSE(id));

export const startMoveBassSound = () => startSE('move_bass');
export const stopMoveBassSound = () => stopSE('move_bass');

/**
 * ボス戦コンボ（2枚目以降のゴール）用のピッチアップ＆倍音レイヤー付きSEを再生する
 * @param {number} [comboCount=2] 同ターン内の累計ゴール数
 */
export function playComboHoleInSound(comboCount = 2) {
  if (!audioCtx || !masterGainNode) return;
  const def = SE_MAP.hole_in;
  if (!def) {
    playHoleInSound();
    return;
  }
  resumeAudio();
  const now = audioCtx.currentTime;
  const semitones = Math.min(14, 4 + Math.max(0, comboCount - 2) * 3);
  const pitchRatio = Math.pow(2, semitones / 12);

  (def.notes || []).forEach(n => {
    const baseFreq = (n.freqStart || 523.25) * pitchRatio;
    createTone({
      type: n.type || def.type || 'sine',
      freqStart: baseFreq,
      freqEnd: n.freqEnd ? n.freqEnd * pitchRatio : undefined,
      startTime: now + (n.delay || 0),
      duration: (n.duration || 0.5) * 1.1,
      volStart: Math.min(0.32, (n.volume ?? 0.2) * 1.15),
    });
    createTone({
      type: 'triangle',
      freqStart: baseFreq * 2,
      startTime: now + (n.delay || 0) + 0.015,
      duration: (n.duration || 0.45) * 0.8,
      volStart: Math.min(0.18, (n.volume ?? 0.2) * 0.48),
    });
  });

  // コンボ締めの高輝度和音ファンファーレ
  [1046.5, 1318.51, 1567.98].forEach((freq, idx) => {
    createTone({
      type: idx === 2 ? 'triangle' : 'sine',
      freqStart: freq * pitchRatio,
      startTime: now + 0.16 + idx * 0.025,
      duration: 0.48,
      volStart: 0.15,
    });
  });
}

/**
 * ボス戦での新規パネル・穴ペア出現時に警報スイープ＋出現チャイムSEを再生する
 */
export function playBossSpawnSound() {
  if (!audioCtx || !masterGainNode) return;
  resumeAudio();
  const now = audioCtx.currentTime;

  // 低域出現インパクトスイープ
  createTone({
    type: 'sawtooth',
    freqStart: 130,
    freqEnd: 420,
    startTime: now,
    duration: 0.24,
    volStart: 0.18,
  });

  // 高域サイバー警報チャイム
  [587.33, 880, 1174.66].forEach((freq, idx) => {
    createTone({
      type: idx === 2 ? 'triangle' : 'sine',
      freqStart: freq,
      freqEnd: freq * 1.03,
      startTime: now + idx * 0.055,
      duration: 0.28,
      volStart: 0.17,
    });
  });
}
