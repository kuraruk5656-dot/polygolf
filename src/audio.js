// ============================================================================
// audio.js - Web Audio API サウンド合成・再生制御モジュール
// 依存先: ./masters.js (SE_MASTER) のみ（DOM / Three.js 非依存）
// ============================================================================

import { SE_MASTER, CUSTOM_SE_FUNCTIONS } from './masters.js';

const AudioCtxClass = typeof window !== 'undefined'
  ? (window.AudioContext || window.webkitAudioContext)
  : null;

export let audioCtx = null;
export let masterGainNode = null;
export let bgmGainNode = null;
let masterCompressorNode = null;
let audioInitFailed = false;
let activeBgmManager = null;

let currentSeVolume = 1.0;
let currentBgmVolume = 0.8;

/**
 * AudioContext と共通マスターノード（音割れ防止用 DynamicsCompressorNode を経由）を遅延生成する。
 * モジュール読込時のトップレベル生成を避け、ブラウザの Autoplay Policy 制限を回避する。
 * @returns {AudioContext|null}
 */
export function ensureAudioContext() {
  if (audioCtx && masterGainNode && bgmGainNode) return audioCtx;
  if (audioInitFailed || !AudioCtxClass) return null;
  try {
    const ctx = new AudioCtxClass();
    const seGain = ctx.createGain();
    const bgmGain = ctx.createGain();
    seGain.gain.value = currentSeVolume;
    bgmGain.gain.value = currentBgmVolume;

    let outputDest = ctx.destination;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 12;
      comp.ratio.value = 8;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      comp.connect(ctx.destination);
      masterCompressorNode = comp;
      outputDest = comp;
    }

    seGain.connect(outputDest);
    bgmGain.connect(outputDest);

    audioCtx = ctx;
    masterGainNode = seGain;
    bgmGainNode = bgmGain;
    activeBgmManager?.attachAudioContext(ctx, bgmGain);
    return audioCtx;
  } catch {
    audioInitFailed = true;
    return null;
  }
}

/**
 * SE（マスター効果音）ボリュームを 0.0〜1.0 でリアルタイム設定する
 * @param {number} volume
 */
export function setSeVolume(volume) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(Number(volume)) ? Number(volume) : 1.0));
  currentSeVolume = clamped;
  if (masterGainNode && audioCtx) {
    masterGainNode.gain.setValueAtTime(clamped, audioCtx.currentTime);
  }
  return currentSeVolume;
}

/**
 * BGM ボリュームを 0.0〜1.0 でリアルタイム設定する
 * @param {number} volume
 */
export function setBgmVolume(volume) {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(Number(volume)) ? Number(volume) : 0.8));
  currentBgmVolume = clamped;
  if (bgmGainNode && audioCtx) {
    bgmGainNode.gain.setValueAtTime(clamped, audioCtx.currentTime);
  }
  bgmManager?.setVolume(clamped);
  return currentBgmVolume;
}

export const getSeVolume = () => currentSeVolume;
export const getBgmVolume = () => currentBgmVolume;

export const resumeAudio = () => {
  const ctx = ensureAudioContext();
  if (ctx && (ctx.state === 'suspended' || ctx.state === 'interrupted')) {
    return ctx.resume().catch(() => {});
  }
  return Promise.resolve();
};

function prepareAudioPlayback() {
  const ctx = ensureAudioContext();
  if (!ctx || !masterGainNode) return false;
  resumeAudio();
  return true;
}

// ============================================================================
// BGM パス定義・再生管理 (BgmManager)
// ============================================================================

const BGM_BASE_URL = (() => {
  try {
    const base = import.meta?.env?.BASE_URL;
    if (typeof base === 'string' && base.length > 0 && base !== '/') {
      return base.endsWith('/') ? base : `${base}/`;
    }
  } catch {
    // Node.js 等の非Vite環境では相対パスへフォールバック
  }
  return './';
})();

export const BGM_PATHS = {
  title: {
    src: `${BGM_BASE_URL}assets/bgm/title.ogg`,
  },
  home: {
    src: `${BGM_BASE_URL}assets/bgm/home.ogg`,
    loopStart: 19.07,
  },
  map: {
    src: `${BGM_BASE_URL}assets/bgm/map.ogg`,
    bpm: 100,
    beatsPerBar: 4,
  },
  battle_normal: {
    src: `${BGM_BASE_URL}assets/bgm/battle_normal.ogg`,
    bpm: 100,
    beatsPerBar: 4,
  },
  battle_hard: {
    src: `${BGM_BASE_URL}assets/bgm/battle_hard.ogg`,
  },
  battle_boss: {
    src: `${BGM_BASE_URL}assets/bgm/battle_boss.ogg`,
    loopStart: 11.11,
  },
  battle_final: {
    src: `${BGM_BASE_URL}assets/bgm/battle_final.ogg`,
    loopStart: 19.4,
  },
  battle_cult: {
    src: `${BGM_BASE_URL}assets/bgm/battle_cult.ogg`,
    loopStart: 32.0,
  },
  battle_g2c2: {
    src: `${BGM_BASE_URL}assets/bgm/battle_g2c2.ogg`,
    loopStart: 27.45,
  },
  result: {
    src: `${BGM_BASE_URL}assets/bgm/result.ogg`,
    loopStart: 27.98,
  },
};

const FADE_TICK_MS = 25;

/**
 * 外部 BGM ファイルを Web Audio API (fetch + decodeAudioData + AudioBufferSourceNode) で
 * シームレスループ・イントロ付きループ (loopStart/loopEnd)・クロスフェード・フェードアウト・
 * ダッキング・Autoplay復旧管理するクラス
 */
export class BgmManager {
  constructor({
    paths = BGM_PATHS,
    initialVolume = currentBgmVolume,
    audioContext = audioCtx,
    masterGainNode: externalMasterGain = bgmGainNode,
    fetcher = null,
  } = {}) {
    this.paths = { ...paths };
    this.masterVolume = this._clamp01(Number.isFinite(Number(initialVolume)) ? Number(initialVolume) : 0.8);
    this.audioContext = audioContext || null;
    this.fetcher = fetcher || (typeof fetch === 'function' ? (...args) => fetch(...args) : null);

    // 音量制御ノード階層: entry.gainNode (fadeGain) -> duckGainNode (duckGain) -> masterGainNode (masterVolume) -> destination
    this.masterGainNode = externalMasterGain || (this.audioContext ? this.audioContext.createGain() : null);
    if (!externalMasterGain && this.masterGainNode && this.audioContext) {
      this.masterGainNode.gain.value = this.masterVolume;
      this.masterGainNode.connect(this.audioContext.destination);
    }

    this.duckGainNode = this.audioContext ? this.audioContext.createGain() : null;
    if (this.duckGainNode && this.masterGainNode) {
      this.duckGainNode.gain.value = 1.0;
      this.duckGainNode.connect(this.masterGainNode);
    }

    this.entries = new Map();
    this.currentKey = null;
    this.pendingKey = null;
    this.duckGain = 1.0;
    this._duckFadeTimer = null;
    this._duckHoldTimer = null;
    this._warnedLoadKeys = new Set();
  }

  getCurrentTrackKey() {
    return this.currentKey;
  }

  getPendingTrackKey() {
    return this.pendingKey;
  }

  attachAudioContext(audioContext, externalMasterGain = null) {
    if (!audioContext || this.audioContext === audioContext) return;
    this.audioContext = audioContext;
    this.masterGainNode = externalMasterGain || this.audioContext.createGain();
    if (!externalMasterGain && this.masterGainNode) {
      this.masterGainNode.gain.value = this.masterVolume;
      this.masterGainNode.connect(this.audioContext.destination);
    }
    this.duckGainNode = this.audioContext.createGain();
    if (this.duckGainNode && this.masterGainNode) {
      this.duckGainNode.gain.value = this.duckGain;
      this.duckGainNode.connect(this.masterGainNode);
    }
    const dest = this.duckGainNode || this.masterGainNode || this.audioContext.destination;
    for (const entry of this.entries.values()) {
      if (!entry.gainNode) {
        entry.gainNode = this.audioContext.createGain();
        entry.gainNode.gain.value = entry.fadeGain ?? 0;
        if (dest) entry.gainNode.connect(dest);
      }
    }
  }

  _clamp01(v) {
    return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
  }

  _normalizeTrackDef(def) {
    if (!def) return null;
    if (typeof def === 'string') {
      return {
        src: def,
        loopStart: undefined,
        loopEnd: undefined,
        bpm: undefined,
        beatsPerBar: 4,
        barDuration: undefined,
      };
    }
    if (typeof def === 'object' && typeof def.src === 'string') {
      const bpm = Number.isFinite(def.bpm) && def.bpm > 0 ? def.bpm : undefined;
      const beatsPerBar = Number.isFinite(def.beatsPerBar) && def.beatsPerBar > 0 ? def.beatsPerBar : 4;
      const barDuration = Number.isFinite(def.barDuration) && def.barDuration > 0
        ? def.barDuration
        : (bpm ? (60 / bpm) * beatsPerBar : undefined);
      return {
        src: def.src,
        loopStart: def.loopStart,
        loopEnd: def.loopEnd,
        bpm,
        beatsPerBar,
        barDuration,
      };
    }
    return null;
  }

  _setGainValue(gainNode, value) {
    if (!gainNode) return;
    const clamped = this._clamp01(value);
    if (gainNode.gain && typeof gainNode.gain.setValueAtTime === 'function' && this.audioContext) {
      try {
        gainNode.gain.setValueAtTime(clamped, this.audioContext.currentTime);
        return;
      } catch {
        // fallback to direct assignment
      }
    }
    if (gainNode.gain) {
      gainNode.gain.value = clamped;
    }
  }

  _applyEntryVolume(entry) {
    if (!entry?.gainNode) return;
    this._setGainValue(entry.gainNode, entry.fadeGain);
  }

  _applyDuckVolume() {
    this._setGainValue(this.duckGainNode, this.duckGain);
  }

  _updateAllVolumes() {
    this._setGainValue(this.masterGainNode, this.masterVolume);
    this._applyDuckVolume();
    for (const entry of this.entries.values()) {
      this._applyEntryVolume(entry);
    }
  }

  _clearEntryFadeTimer(entry) {
    if (entry?.fadeTimer != null) {
      clearInterval(entry.fadeTimer);
      entry.fadeTimer = null;
    }
  }

  _getOrCreateEntry(key) {
    if (this.entries.has(key)) return this.entries.get(key);
    const def = this._normalizeTrackDef(this.paths[key]);
    if (!def) return null;

    const gainNode = this.audioContext ? this.audioContext.createGain() : null;
    if (gainNode) {
      const dest = this.duckGainNode || this.masterGainNode || this.audioContext.destination;
      gainNode.gain.value = 0;
      if (dest) gainNode.connect(dest);
    }

    const entry = {
      key,
      src: def.src,
      loopStart: def.loopStart,
      loopEnd: def.loopEnd,
      bpm: def.bpm,
      beatsPerBar: def.beatsPerBar,
      barDuration: def.barDuration,
      buffer: null,
      loadPromise: null,
      loadFailed: false,
      source: null,
      gainNode,
      fadeGain: 0,
      fadeTarget: 0,
      fadeTimer: null,
      isPlaying: false,
      startTime: null,
      startOffset: 0,
    };
    this.entries.set(key, entry);
    return entry;
  }

  _warnLoadSkipped(entry, reason = '') {
    if (!this._warnedLoadKeys.has(entry.key)) {
      this._warnedLoadKeys.add(entry.key);
      const detail = reason ? ` (${reason})` : '';
      console.warn(`[BgmManager] BGMファイルの読み込みをスキップしました: ${entry.src}${detail}`);
    }
  }

  _ensureBuffer(entry) {
    if (!entry) return Promise.resolve(null);
    if (entry.buffer) return Promise.resolve(entry.buffer);
    if (entry.loadFailed) return Promise.resolve(null);
    if (entry.loadPromise) return entry.loadPromise;
    if (!this.audioContext || !this.fetcher || !entry.src) {
      return Promise.resolve(null);
    }

    entry.loadPromise = Promise.resolve()
      .then(() => this.fetcher(entry.src))
      .then((res) => {
        if (!res || (typeof res.ok === 'boolean' && !res.ok)) {
          throw new Error(`HTTP ${res?.status ?? 'error'}`);
        }
        return res.arrayBuffer();
      })
      .then((arrayBuffer) => this.audioContext.decodeAudioData(arrayBuffer))
      .then((decodedBuffer) => {
        entry.buffer = decodedBuffer;
        entry.loadPromise = null;
        return decodedBuffer;
      })
      .catch((err) => {
        entry.loadFailed = true;
        entry.loadPromise = null;
        this._warnLoadSkipped(entry, err?.message || '');
        return null;
      });

    return entry.loadPromise;
  }

  _stopSourceNode(entry) {
    if (!entry) return;
    entry.startTime = null;
    entry.startOffset = 0;
    if (!entry.source) return;
    try {
      entry.source.onended = null;
      entry.source.stop();
    } catch {
      // 既に停止済み等の例外は無視
    }
    try {
      entry.source.disconnect();
    } catch {
      // ignore
    }
    entry.source = null;
  }

  _getEntryPlaybackPosition(entry, atTime = this.audioContext?.currentTime) {
    if (!entry || !entry.isPlaying || !entry.buffer) return null;
    if (!Number.isFinite(entry.startTime) || !Number.isFinite(atTime)) return null;
    const duration = entry.buffer.duration;
    if (!Number.isFinite(duration) || duration <= 0) return null;

    const elapsed = Math.max(0, atTime - entry.startTime);
    const rawPos = (Number.isFinite(entry.startOffset) ? entry.startOffset : 0) + elapsed;
    const loopEnd = (Number.isFinite(entry.loopEnd) && entry.loopEnd > 0)
      ? Math.min(entry.loopEnd, duration)
      : duration;
    const loopStart = (Number.isFinite(entry.loopStart) && entry.loopStart >= 0 && entry.loopStart < loopEnd)
      ? entry.loopStart
      : 0;

    if (rawPos < loopEnd) return rawPos;
    const loopLen = loopEnd - loopStart;
    if (loopLen <= 0) return rawPos % duration;
    return loopStart + ((rawPos - loopStart) % loopLen);
  }

  _canSyncBar(prevEntry, nextEntry) {
    if (!prevEntry?.barDuration || !nextEntry?.barDuration) return false;
    if (prevEntry.bpm && nextEntry.bpm) {
      return Math.abs(prevEntry.bpm - nextEntry.bpm) < 0.01 &&
        Math.abs(prevEntry.barDuration - nextEntry.barDuration) < 0.001;
    }
    return Math.abs(prevEntry.barDuration - nextEntry.barDuration) < 0.001;
  }

  _computeBarSyncOffset(prevEntry, nextEntry, atTime) {
    if (!this._canSyncBar(prevEntry, nextEntry)) return 0;
    const prevPos = this._getEntryPlaybackPosition(prevEntry, atTime);
    if (!Number.isFinite(prevPos) || prevPos < 0) return 0;
    return prevPos % nextEntry.barDuration;
  }

  _startEntrySource(entry, fadeMs, restart, startOffset = 0) {
    if (!this.audioContext || !entry?.buffer) return false;

    if (!restart && entry.isPlaying && entry.source) {
      this._clearEntryFadeTimer(entry);
      if (entry.fadeGain < 1) {
        this._animateEntryFade(entry, 1, fadeMs);
      }
      return true;
    }

    this._clearEntryFadeTimer(entry);
    this._stopSourceNode(entry);

    const source = this.audioContext.createBufferSource();
    source.buffer = entry.buffer;
    source.loop = true;

    // イントロ付きループ設定（秒）が定義されていれば適用する
    if (Number.isFinite(entry.loopStart) && entry.loopStart >= 0) {
      source.loopStart = entry.loopStart;
    }
    if (Number.isFinite(entry.loopEnd) && entry.loopEnd > 0) {
      source.loopEnd = entry.loopEnd;
    }

    if (entry.gainNode) {
      source.connect(entry.gainNode);
    } else if (this.duckGainNode || this.masterGainNode) {
      source.connect(this.duckGainNode || this.masterGainNode);
    }

    entry.fadeGain = fadeMs > 0 ? 0 : 1;
    this._applyEntryVolume(entry);

    source.onended = () => {
      if (entry.source === source) {
        entry.source = null;
        entry.isPlaying = false;
        entry.startTime = null;
        entry.startOffset = 0;
      }
    };

    const now = Number.isFinite(this.audioContext.currentTime) ? this.audioContext.currentTime : 0;
    const duration = Number.isFinite(entry.buffer.duration) ? entry.buffer.duration : 0;
    const safeOffset = (Number.isFinite(startOffset) && startOffset > 0 && duration > 0)
      ? (startOffset % duration)
      : 0;

    try {
      if (safeOffset > 0) {
        source.start(now, safeOffset);
      } else {
        source.start(now);
      }
    } catch {
      entry.source = null;
      entry.isPlaying = false;
      entry.startTime = null;
      entry.startOffset = 0;
      return false;
    }

    entry.source = source;
    entry.isPlaying = true;
    entry.startTime = now;
    entry.startOffset = safeOffset;
    if (fadeMs > 0) {
      this._animateEntryFade(entry, 1, fadeMs);
    }
    return true;
  }

  _animateEntryFade(entry, targetGain, durationMs, onComplete = null) {
    this._clearEntryFadeTimer(entry);
    const target = this._clamp01(targetGain);
    entry.fadeTarget = target;
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      entry.fadeGain = target;
      this._applyEntryVolume(entry);
      onComplete?.();
      return;
    }

    const startGain = entry.fadeGain;
    const startTime = Date.now();

    entry.fadeTimer = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      entry.fadeGain = startGain + (target - startGain) * ratio;
      this._applyEntryVolume(entry);
      if (ratio >= 1) {
        this._clearEntryFadeTimer(entry);
        onComplete?.();
      }
    }, FADE_TICK_MS);
  }

  _stopEntryImmediate(entry) {
    if (!entry) return;
    this._clearEntryFadeTimer(entry);
    entry.fadeGain = 0;
    entry.isPlaying = false;
    this._applyEntryVolume(entry);
    this._stopSourceNode(entry);
  }

  _fadeOutEntry(entry, fadeMs) {
    if (!entry) return;
    if (fadeMs <= 0 || !entry.isPlaying) {
      this._stopEntryImmediate(entry);
      return;
    }
    this._animateEntryFade(entry, 0, fadeMs, () => {
      if (this.currentKey !== entry.key) {
        this._stopEntryImmediate(entry);
      }
    });
  }

  setVolume(volume) {
    this.masterVolume = this._clamp01(Number(volume));
    this._updateAllVolumes();
    return this.masterVolume;
  }

  /**
   * 指定キーのBGMファイルを事前にフェッチ＆デコードしておく
   * @param {'title'|'home'|'map'|'battle_normal'|'battle_hard'|'battle_boss'|'battle_final'|'battle_cult'|'battle_g2c2'|'result'} key
   * @returns {Promise<AudioBuffer|null>}
   */
  preload(key) {
    const entry = this._getOrCreateEntry(key);
    if (!entry || !this.audioContext) return Promise.resolve(null);
    return this._ensureBuffer(entry);
  }

  /**
   * 指定キーのBGMを再生する。同一BGMが既に再生中なら途切れさせず継続する。
   * 別のBGMが再生中の場合はクロスフェードで切り替える。
   * 両トラックに同一テンポの小節長が定義されている場合は小節内位置を同期して開始する。
   * @param {'title'|'home'|'map'|'battle_normal'|'battle_hard'|'battle_boss'|'battle_final'|'battle_cult'|'battle_g2c2'|'result'} key
   * @param {{ fadeMs?: number, fadeInMs?: number, fadeOutMs?: number, restart?: boolean, syncBar?: boolean }} [options]
   */
  play(key, { fadeMs = 450, fadeInMs = fadeMs, fadeOutMs = fadeMs, restart = false, syncBar = true } = {}) {
    if (!this._normalizeTrackDef(this.paths[key])) return;

    const resolvedFadeInMs = Number.isFinite(Number(fadeInMs)) ? Math.max(0, Number(fadeInMs)) : 450;
    const resolvedFadeOutMs = Number.isFinite(Number(fadeOutMs)) ? Math.max(0, Number(fadeOutMs)) : 450;

    const prevKey = this.currentKey;
    const existing = this.entries.get(key);

    // 同一BGMが既に再生中なら途切れさせずシームレスに継続
    if (!restart && prevKey === key && existing?.isPlaying) {
      if (existing.fadeGain < 1) {
        if (!(existing.fadeTimer && existing.fadeTarget === 1)) {
          this._animateEntryFade(existing, 1, resolvedFadeInMs);
        }
      } else {
        this._clearEntryFadeTimer(existing);
      }
      return;
    }

    const prevEntry = (prevKey && prevKey !== key) ? this.entries.get(prevKey) : null;

    this.currentKey = key;
    this.pendingKey = null;

    const nextEntry = this._getOrCreateEntry(key);
    if (!nextEntry || !this.audioContext) {
      if (prevEntry) this._fadeOutEntry(prevEntry, resolvedFadeOutMs);
      // AudioContext 未生成（初回ユーザー操作前）または非ブラウザ環境ではキーのみ保留する
      this.pendingKey = key;
      return;
    }

    // Autoplay Policy で suspended 中でもフェッチ＆デコードは先行実行しておく
    const bufferPromise = this._ensureBuffer(nextEntry);

    if (this.audioContext.state && this.audioContext.state !== 'running') {
      if (prevEntry) this._fadeOutEntry(prevEntry, resolvedFadeOutMs);
      this.pendingKey = key;
      return;
    }

    const startSyncedWithPrev = () => {
      const now = Number.isFinite(this.audioContext.currentTime) ? this.audioContext.currentTime : 0;
      const syncOffset = (syncBar && prevEntry?.isPlaying)
        ? this._computeBarSyncOffset(prevEntry, nextEntry, now)
        : 0;
      if (prevEntry) {
        this._fadeOutEntry(prevEntry, resolvedFadeOutMs);
      }
      this._startEntrySource(nextEntry, resolvedFadeInMs, restart, syncOffset);
    };

    if (nextEntry.buffer) {
      startSyncedWithPrev();
      return;
    }

    // 初回デコード待ちの間も小節同期クロスフェード時は前曲を鳴らし続け、完了と同時に切り替える
    const deferPrevFadeOut = Boolean(
      syncBar &&
      resolvedFadeOutMs > 0 &&
      resolvedFadeInMs > 0 &&
      prevEntry?.isPlaying &&
      this._canSyncBar(prevEntry, nextEntry)
    );
    if (!deferPrevFadeOut && prevEntry) {
      this._fadeOutEntry(prevEntry, resolvedFadeOutMs);
    }

    bufferPromise.then((buffer) => {
      if (!buffer) {
        if (deferPrevFadeOut && prevEntry && this.currentKey === key) {
          this._fadeOutEntry(prevEntry, resolvedFadeOutMs);
        }
        return;
      }
      if (this.currentKey !== key) return;
      if (this.audioContext.state && this.audioContext.state !== 'running') {
        if (deferPrevFadeOut && prevEntry) {
          this._fadeOutEntry(prevEntry, resolvedFadeOutMs);
        }
        this.pendingKey = key;
        return;
      }
      if (this.pendingKey === key) this.pendingKey = null;
      if (deferPrevFadeOut) {
        startSyncedWithPrev();
      } else {
        const now = Number.isFinite(this.audioContext.currentTime) ? this.audioContext.currentTime : 0;
        const syncOffset = (syncBar && prevEntry?.isPlaying)
          ? this._computeBarSyncOffset(prevEntry, nextEntry, now)
          : 0;
        this._startEntrySource(nextEntry, resolvedFadeInMs, restart, syncOffset);
      }
    });
  }

  /**
   * 現在のBGMをフェードアウト停止する
   * @param {number} [fadeMs=350]
   */
  stop(fadeMs = 350) {
    this.currentKey = null;
    this.pendingKey = null;
    for (const entry of this.entries.values()) {
      this._fadeOutEntry(entry, fadeMs);
    }
  }

  fadeOut(fadeMs = 400) {
    this.stop(fadeMs);
  }

  _clearDuckTimers() {
    if (this._duckFadeTimer != null) {
      clearInterval(this._duckFadeTimer);
      this._duckFadeTimer = null;
    }
    if (this._duckHoldTimer != null) {
      clearTimeout(this._duckHoldTimer);
      this._duckHoldTimer = null;
    }
  }

  _animateDuckTo(targetDuck, durationMs, onDone = null) {
    if (this._duckFadeTimer != null) {
      clearInterval(this._duckFadeTimer);
      this._duckFadeTimer = null;
    }
    const target = this._clamp01(targetDuck);
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      this.duckGain = target;
      this._applyDuckVolume();
      onDone?.();
      return;
    }
    const start = this.duckGain;
    const startTime = Date.now();
    this._duckFadeTimer = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      this.duckGain = start + (target - start) * ratio;
      this._applyDuckVolume();
      if (ratio >= 1) {
        clearInterval(this._duckFadeTimer);
        this._duckFadeTimer = null;
        onDone?.();
      }
    }, FADE_TICK_MS);
  }

  /**
   * ジングル再生中などに BGM 音量を一時的に下げ、その後滑らかに復帰させる（ダッキング）
   * @param {number} [targetFactor=0.2]
   * @param {number} [holdMs=1000]
   * @param {number} [releaseMs=450]
   */
  duck(targetFactor = 0.2, holdMs = 1000, releaseMs = 450) {
    this._clearDuckTimers();
    this._animateDuckTo(targetFactor, 60);
    this._duckHoldTimer = setTimeout(() => {
      this._duckHoldTimer = null;
      this._animateDuckTo(1.0, releaseMs);
    }, Math.max(0, holdMs));
  }

  /**
   * ユーザー操作（Autoplay Policy 解除）時に呼ばれ、保留中BGMの再生を再試行する
   */
  unlock() {
    if (this.audioContext && this.audioContext.state && this.audioContext.state !== 'running') {
      return;
    }
    const keyToResume = this.pendingKey || (
      this.currentKey && !this.entries.get(this.currentKey)?.isPlaying ? this.currentKey : null
    );
    if (keyToResume) {
      this.play(keyToResume, { fadeMs: 350, restart: false });
    }
  }
}

export const bgmManager = new BgmManager({
  paths: BGM_PATHS,
  initialVolume: currentBgmVolume,
  audioContext: audioCtx,
  masterGainNode: bgmGainNode,
});
activeBgmManager = bgmManager;

export function playBgm(key, options) {
  bgmManager.play(key, options);
}

export function preloadBgm(key) {
  return bgmManager.preload(key);
}

export function stopBgm(fadeMs = 350) {
  bgmManager.stop(fadeMs);
}

export function fadeOutBgm(fadeMs = 400) {
  bgmManager.fadeOut(fadeMs);
}

let autoplayUnlockBound = false;

/**
 * ブラウザの Autoplay Policy に対応するため、AudioContext の再開と保留中BGMのアンロックを行う
 */
export function unlockAudio() {
  const resumed = resumeAudio();
  if (resumed && typeof resumed.then === 'function') {
    resumed.then(() => {
      bgmManager.unlock();
    });
  } else {
    bgmManager.unlock();
  }
  return resumed;
}

function bindGlobalAutoplayUnlock() {
  if (autoplayUnlockBound || typeof window === 'undefined' || typeof document === 'undefined' || typeof window.addEventListener !== 'function') return;
  autoplayUnlockBound = true;

  const handleFirstInteraction = () => {
    unlockAudio();
    const ctxReady = !audioCtx || audioCtx.state === 'running';
    const bgmPending = Boolean(bgmManager.getPendingTrackKey());
    if (ctxReady && !bgmPending) {
      window.removeEventListener('pointerdown', handleFirstInteraction, true);
      window.removeEventListener('keydown', handleFirstInteraction, true);
      window.removeEventListener('click', handleFirstInteraction, true);
    }
  };

  window.addEventListener('pointerdown', handleFirstInteraction, { capture: true, passive: true });
  window.addEventListener('keydown', handleFirstInteraction, { capture: true, passive: true });
  window.addEventListener('click', handleFirstInteraction, { capture: true, passive: true });
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && audioCtx && (audioCtx.state === 'suspended' || audioCtx.state === 'interrupted')) {
        unlockAudio();
      }
    });
  }
}

bindGlobalAutoplayUnlock();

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
  if (!prepareAudioPlayback()) return;
  if (CUSTOM_SE_FUNCTIONS && CUSTOM_SE_FUNCTIONS[id]) {
    CUSTOM_SE_FUNCTIONS[id](audioCtx, masterGainNode);
    return;
  }

  const def = SE_MAP[id];
  if (!def) return;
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
  const def = SE_MAP[id];
  if (!def || def.engine !== 'loop_bass' || activeLoopSE[id]) return;
  if (!prepareAudioPlayback()) return;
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
  const entry = activeLoopSE[id];
  if (!entry) return;
  delete activeLoopSE[id];
  if (!audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    entry.gain.gain.cancelScheduledValues(now);
    entry.gain.gain.setValueAtTime(entry.gain.gain.value, now);
    entry.gain.gain.linearRampToValueAtTime(0.0001, now + entry.release);
    entry.osc.stop(now + entry.release + 0.01);
  } catch {
    // 既に停止済みの場合は無視
  }
}

/**
 * 再生中のすべてのループSEを一括停止する
 */
export function stopAllLoopSE() {
  Object.keys(activeLoopSE).forEach((id) => stopSE(id));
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
  if (!prepareAudioPlayback()) return;
  const def = SE_MAP.hole_in;
  if (!def) {
    playHoleInSound();
    return;
  }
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
 * ボス戦での新規パネル・穴ペア出現時に boss_06（パルス・ハートビート）を再生する
 */
export function playBossSpawnSound() {
  playSE('boss_06');
}

/**
 * // ============================================================
 * // I15: 大型爆発・爆風 [爆発・大]
 * // 歪んだ超低域サブ＋ローパスフィルタがゆっくり閉じる1.2秒の爆風余韻。
 * // ============================================================
 * ボスHPへの緑エネルギー光弾着弾時に、コンボ段階（tier 1〜4）に応じて
 * ローパス周波数・余韻時間・サブベース音圧を段階強化して再生する。
 * @param {number} [tier=1] コンボ段階（1〜4）
 */
export function playBossImpactExplosionSound(tier = 1) {
  if (!prepareAudioPlayback()) return;

  const clampedTier = Math.max(1, Math.min(4, Math.floor(Number(tier) || 1)));
  const t = audioCtx.currentTime;

  // コンボ段階に応じたスケール（Tier 3 が原典 I15 の 1.2秒・1400Hz・drive 5 基準）
  const durByTier = [0, 0.72, 0.96, 1.2, 1.36];
  const cutoffByTier = [0, 960, 1180, 1400, 1780];
  const driveByTier = [0, 3.8, 4.4, 5.0, 5.6];
  const noiseGainByTier = [0, 0.36, 0.48, 0.60, 0.68];
  const subGainByTier = [0, 0.44, 0.58, 0.70, 0.78];

  const durSec = durByTier[clampedTier];
  const startCutoff = cutoffByTier[clampedTier];
  const drive = driveByTier[clampedTier];
  const noiseGainVal = noiseGainByTier[clampedTier];
  const subGainVal = subGainByTier[clampedTier];

  // クリッピング防止用マスターコンプレッサー（システム設定の SE 音量に連動）
  const comp = audioCtx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  comp.connect(masterGainNode);

  // ノイズ爆風＋ローパススイープ＋tanh ディストーション
  const len = Math.floor(audioCtx.sampleRate * durSec);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
  }
  const ns = audioCtx.createBufferSource();
  ns.buffer = buf;

  const lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(startCutoff, t);
  lp.frequency.exponentialRampToValueAtTime(90, t + durSec * (1.1 / 1.2));

  const shaper = audioCtx.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = (i * 2) / 256 - 1;
    curve[i] = Math.tanh(x * drive);
  }
  shaper.curve = curve;

  const ng = audioCtx.createGain();
  ng.gain.value = noiseGainVal;
  ns.connect(lp).connect(shaper).connect(ng).connect(comp);
  ns.start(t);
  ns.onended = () => {
    try {
      ns.disconnect();
      lp.disconnect();
      shaper.disconnect();
      ng.disconnect();
    } catch {
      // ignore cleanup errors
    }
  };

  // 超低域サブインパクト
  const subDur = Math.min(0.95, durSec * (0.85 / 1.2));
  const subDropDur = Math.min(0.80, durSec * (0.70 / 1.2));
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.frequency.setValueAtTime(95, t);
  o.frequency.exponentialRampToValueAtTime(20, t + subDropDur);
  g.gain.setValueAtTime(subGainVal, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + subDur);
  o.connect(g).connect(comp);
  o.start(t);
  o.stop(t + subDur + 0.05);
  o.onended = () => {
    try {
      o.disconnect();
      g.disconnect();
      comp.disconnect();
    } catch {
      // ignore cleanup errors
    }
  };
}

/**
 * ハッカーランクアップ時の上昇アルペジオ＋和音ファンファーレSEを再生する
 */
export function playRankUpSound() {
  if (!prepareAudioPlayback()) return;
  const now = audioCtx.currentTime;
  const arpNotes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
  arpNotes.forEach((freq, idx) => {
    createTone({
      type: idx === arpNotes.length - 1 ? 'triangle' : 'sine',
      freqStart: freq,
      freqEnd: freq * 1.015,
      startTime: now + idx * 0.065,
      duration: 0.36,
      volStart: 0.2,
    });
  });
  [1046.5, 1318.51, 1567.98, 2093.0].forEach((freq, idx) => {
    createTone({
      type: idx === 3 ? 'triangle' : 'sine',
      freqStart: freq,
      startTime: now + 0.34 + idx * 0.02,
      duration: 0.72,
      volStart: 0.16,
    });
  });
}

/**
 * 報酬ボックス破壊＆アイテム出現時のSEを再生する
 * // C06: レア・クリスタル獲得 [レア報酬]
 * リッチなMajor 7th和音＋ディレイシマー残響による豪華な獲得サウンド。
 * @param {boolean} [_isRare=false]
 */
export function playRewardBoxOpenSound(_isRare = false) {
  if (!prepareAudioPlayback()) return;

  // クリッピング防止用マスターコンプレッサー（SEマスターゲイン経由で音量設定に追従）
  const comp = audioCtx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  comp.connect(masterGainNode);

  const t = audioCtx.currentTime;
  const delay = audioCtx.createDelay();
  const fb = audioCtx.createGain();
  delay.delayTime.value = 0.13;
  fb.gain.value = 0.38;
  delay.connect(fb);
  fb.connect(delay);
  delay.connect(comp);

  const freqs = [523.25, 659.25, 783.99, 987.77, 1318.5, 1975.5];
  freqs.forEach((f, i) => {
    const st = t + i * 0.055;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = i % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(f, st);
    g.gain.setValueAtTime(0.001, st);
    g.gain.linearRampToValueAtTime(0.18, st + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.9);
    osc.connect(g);
    g.connect(comp);
    g.connect(delay);
    osc.start(st);
    osc.stop(st + 0.95);
  });

  // ディレイ残響の自然減衰後にフィードバックループとコンプレッサーを安全解放
  setTimeout(() => {
    try {
      fb.gain.setValueAtTime(0, audioCtx.currentTime);
      delay.disconnect();
      fb.disconnect();
      comp.disconnect();
    } catch {
      // ignore cleanup errors
    }
  }, 2800);
}

// 7. メカニカル・レジスター（全体で1.0秒完結版）
function playMechanicalTick(ctx, dest, progress = 0, time = ctx.currentTime) {
  const bufLen = Math.max(1, Math.floor(ctx.sampleRate * 0.05));
  const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const src = ctx.createBufferSource();
  src.buffer = buf;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2200 + progress * 800, time);
  filter.Q.setValueAtTime(3.5, time);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.45, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.025);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  src.start(time);
  src.stop(time + 0.03);
}

function playMechanicalFinish(ctx, dest, time = ctx.currentTime) {
  // ベルの余韻を 0.45秒 に短縮
  [
    { f: 2450, v: 0.2, d: 0.43 },
    { f: 4920, v: 0.1, d: 0.28 },
    { f: 6810, v: 0.06, d: 0.16 },
  ].forEach((p) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(p.f, time);
    gain.gain.setValueAtTime(p.v, time);
    gain.gain.exponentialRampToValueAtTime(0.0005, time + p.d);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + p.d + 0.02);
  });
}

/**
 * 1秒間のカウントアップ全体を再生する関数（メカニカル・レジスター）
 */
function playMechanicalRegister1Sec(ctx, dest = ctx.destination) {
  const now = ctx.currentTime;
  const tickPhase = 0.55; // カウント音の時間（秒）
  const tickCount = 12;   // カウント回数

  for (let i = 0; i < tickCount; i++) {
    const progress = i / (tickCount - 1);
    const t = now + progress * tickPhase;
    playMechanicalTick(ctx, dest, progress, t);
  }

  // 0.55秒時点でベルを鳴らし、0.45秒かけて1.00秒ちょうどに減衰
  playMechanicalFinish(ctx, dest, now + tickPhase);
}

/**
 * 報酬モーダルのクレジット獲得時のカウントアップ音（メカニカル・レジスター 1.0秒完結版）を再生する
 */
export function playCreditCountUpSound() {
  if (!prepareAudioPlayback()) return;
  playMechanicalRegister1Sec(audioCtx, masterGainNode);
}

// 3. クリスタル・神秘の覚醒（Mystic Chime）
function playSkillMysticChime(ctx, dest = ctx.destination, pitch = 1.0) {
  const now = ctx.currentTime;
  const chimeNotes = [698.46, 880.00, 1046.50, 1318.51, 1567.98];

  chimeNotes.forEach((baseFreq, idx) => {
    const f = baseFreq * pitch;
    const start = now + idx * 0.075;

    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const outGain = ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(f, start);
    mod.type = 'sine';
    mod.frequency.setValueAtTime(f * 3.5, start);
    modGain.gain.setValueAtTime(f * 0.9, start);
    modGain.gain.exponentialRampToValueAtTime(1, start + 0.25);

    outGain.gain.setValueAtTime(0.001, start);
    outGain.gain.linearRampToValueAtTime(0.16, start + 0.01);
    outGain.gain.exponentialRampToValueAtTime(0.0006, start + 0.72);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(outGain);
    outGain.connect(dest);
    carrier.start(start);
    mod.start(start);
    carrier.stop(start + 0.75);
    mod.stop(start + 0.75);

    [0.09, 0.19].forEach((echoDelay, eIdx) => {
      const eStart = start + echoDelay;
      const shimmer = ctx.createOscillator();
      const sGain = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(f * 2, eStart);
      shimmer.detune.setValueAtTime(eIdx === 0 ? -8 : 8, eStart);
      sGain.gain.setValueAtTime(0.0005, eStart);
      sGain.gain.linearRampToValueAtTime(eIdx === 0 ? 0.055 : 0.028, eStart + 0.02);
      sGain.gain.exponentialRampToValueAtTime(0.0004, eStart + 0.55);
      shimmer.connect(sGain);
      sGain.connect(dest);
      shimmer.start(eStart);
      shimmer.stop(eStart + 0.58);
    });
  });
}

/**
 * 報酬モーダル開始時のクリスタル・神秘の覚醒（Mystic Chime）SEを再生する
 * @param {number} [pitch=1.0]
 */
export function playRewardModalOpenSound(pitch = 1.0) {
  if (!prepareAudioPlayback()) return;
  playSkillMysticChime(audioCtx, masterGainNode, pitch);
}

/**
 * ラン開始時のジングル（※現在は一時無効化中・後日別ジングルに差し替え予定）
 */
export function playJingleRunStart() {
  // 一時無効化（既存 SE に戻し中）
}

/**
 * ステージクリア時のジングル（※現在は一時無効化中・後日別ジングルに差し替え予定）
 */
export function playJingleStageClear() {
  // 一時無効化（既存 SE に戻し中）
}

/**
 * ボス撃破時のジングル（※現在は一時無効化中・後日別ジングルに差し替え予定）
 */
export function playJingleBossDefeat() {
  // 一時無効化（既存 SE に戻し中）
}

/**
 * SE-08: TERMINAL COUNT — ターミナル・カウント（明快4ビート＋倍速8ビート → オクターブ重低音）
 * @param {AudioContext} ctx - ゲーム本体の AudioContext
 * @param {AudioNode} destination - マスター出力ノード (例: masterGainNode)
 * @param {number} durationSec - 目標再生時間 (標準: 3.0 / 実機高速: 1.5)
 * @returns {{ stop: () => void }} スキップ時の25ms安全フェードアウトハンドル
 */
export function playTransitionSE_08(ctx, destination, durationSec = 3.0) {
  const scale = durationSec / 3.0;
  const seBus = ctx.createGain();
  seBus.gain.setValueAtTime(1.0, ctx.currentTime);
  seBus.connect(destination);

  function triggerSubBassDrop(audioContext, dest, t, opts = {}) {
    const {
      startFreq = 62,
      endFreq = 36,
      pitchDropTime = 0.22,
      decay = 0.85,
      subGain = 0.75,
      harmonicGain = 0.35,
      harmonicRatio = 2.02,
    } = opts;
    const subOsc = audioContext.createOscillator();
    const subEnv = audioContext.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(startFreq, t);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t + pitchDropTime);
    subEnv.gain.setValueAtTime(0.0001, t);
    subEnv.gain.linearRampToValueAtTime(subGain, t + 0.012);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    subOsc.connect(subEnv);
    subEnv.connect(dest);
    subOsc.start(t);
    subOsc.stop(t + decay + 0.03);

    const harmOsc = audioContext.createOscillator();
    const harmFilter = audioContext.createBiquadFilter();
    const harmEnv = audioContext.createGain();
    harmOsc.type = 'triangle';
    harmOsc.frequency.setValueAtTime(startFreq * harmonicRatio, t);
    harmOsc.frequency.exponentialRampToValueAtTime(endFreq * harmonicRatio, t + pitchDropTime);
    harmFilter.type = 'lowpass';
    harmFilter.frequency.setValueAtTime(340, t);
    harmFilter.frequency.exponentialRampToValueAtTime(130, t + decay * 0.8);
    harmEnv.gain.setValueAtTime(0.0001, t);
    harmEnv.gain.linearRampToValueAtTime(harmonicGain, t + 0.008);
    harmEnv.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.72);
    harmOsc.connect(harmFilter);
    harmFilter.connect(harmEnv);
    harmEnv.connect(dest);
    harmOsc.start(t);
    harmOsc.stop(t + decay + 0.03);
  }

  // --- SE Synthesis Sequence ---
  ((dest) => {
    const t0 = ctx.currentTime + 0.02;
    const dropAt = t0 + 2.10 * scale;

    // 前半: 4ビートカウント (0.0s - 1.2s)
    for (let i = 0; i < 4; i++) {
      const bt = t0 + i * (0.30 * scale);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, bt); // D5
      g.gain.setValueAtTime(0.001, bt);
      g.gain.linearRampToValueAtTime(0.20, bt + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, bt + 0.09 * scale);
      osc.connect(g);
      g.connect(dest);
      osc.start(bt);
      osc.stop(bt + 0.1 * scale);
    }

    // 後半: 倍速8ビート上昇 (1.2s - 2.05s)
    for (let j = 0; j < 8; j++) {
      const bt = t0 + (1.20 + j * 0.105) * scale;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(659.25 + j * 55, bt);
      g.gain.setValueAtTime(0.001, bt);
      g.gain.linearRampToValueAtTime(0.22, bt + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, bt + 0.07 * scale);
      osc.connect(g);
      g.connect(dest);
      osc.start(bt);
      osc.stop(bt + 0.08 * scale);
    }

    // オクターブ重低音着地
    triggerSubBassDrop(ctx, dest, dropAt, {
      startFreq: 73.42, // D2
      endFreq: 36.71,   // D1
      pitchDropTime: 0.18 * scale,
      decay: 0.90 * scale,
      subGain: 0.80,
      harmonicGain: 0.36,
    });

    // 確定高音チャイム (D6)
    const chime = ctx.createOscillator();
    const cg = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(1174.66, dropAt);
    cg.gain.setValueAtTime(0.001, dropAt);
    cg.gain.linearRampToValueAtTime(0.22, dropAt + 0.008);
    cg.gain.exponentialRampToValueAtTime(0.0001, dropAt + 0.68 * scale);
    chime.connect(cg);
    cg.connect(dest);
    chime.start(dropAt);
    chime.stop(dropAt + 0.72 * scale);
  })(seBus);

  return {
    stop() {
      const now = ctx.currentTime;
      seBus.gain.cancelScheduledValues(now);
      seBus.gain.setValueAtTime(seBus.gain.value, now);
      seBus.gain.linearRampToValueAtTime(0.0001, now + 0.025);
    },
  };
}

/**
 * ステージ突入トランジッション用 SE-08 を再生する
 * @param {number} [durationSec=1.5]
 * @returns {{ stop: () => void }}
 */
export function playStageEnterTransitionSE(durationSec = 1.5) {
  if (!prepareAudioPlayback()) return { stop: () => {} };
  return playTransitionSE_08(audioCtx, masterGainNode, durationSec);
}

/**
 * クリア時の盤面粉砕演出（playBoardShatterEffect）用SEを再生する
 * // C12: 浄化・ピュリファイ [浄化魔法]
 * 超高域の澄んだサインベルを微小デチューンで重層させた神聖な響き。
 */
export function playBoardShatterSound() {
  if (!prepareAudioPlayback()) return;

  // クリッピング防止用マスターコンプレッサー（SEマスターゲイン経由で音量設定に追従）
  const comp = audioCtx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  comp.connect(masterGainNode);

  const t = audioCtx.currentTime;
  [1568, 1574, 2349, 3136, 3144].forEach((f, i) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.13, t + 0.04 + i * 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.15);
    o.connect(g);
    g.connect(comp);
    o.start(t);
    o.stop(t + 1.2);
  });

  setTimeout(() => {
    try {
      comp.disconnect();
    } catch {
      // ignore cleanup errors
    }
  }, 1500);
}
/**
 * 支援アップグレードのトグル音を再生する
 * // C02: ガラス・クリック [UIホバー]
 * 極短インパルスノイズをハイパスフィルタに通し、超高域サインを添えた繊細なクリック。
 */
export function playSupportUpgradeToggleSound() {
  if (!prepareAudioPlayback()) return;

  // クリッピング防止用マスターコンプレッサー（SEマスターゲイン経由で音量設定に追従）
  const comp = audioCtx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  comp.connect(masterGainNode);

  const t = audioCtx.currentTime;
  const len = Math.floor(audioCtx.sampleRate * 0.025);
  const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.2));
  }
  const srcNode = audioCtx.createBufferSource();
  srcNode.buffer = buf;
  const hp = audioCtx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 4200;
  const ng = audioCtx.createGain();
  ng.gain.value = 0.25;
  srcNode.connect(hp);
  hp.connect(ng);
  ng.connect(comp);
  srcNode.start(t);

  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(3520, t);
  g.gain.setValueAtTime(0.22, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
  osc.connect(g);
  g.connect(comp);
  osc.start(t);
  osc.stop(t + 0.06);

  setTimeout(() => {
    try {
      srcNode.disconnect();
      hp.disconnect();
      ng.disconnect();
      comp.disconnect();
    } catch {
      // ignore cleanup errors
    }
  }, 200);
}

/**
 * GAME OVER SE: [CNT-07] FMメタリック・クロックダウン + [DSC-10] タイト・ソリッドロック + [JNG-06] 虚無のフラットライン＆低音
 * @param {AudioContext} ctx - ゲーム本体の AudioContext
 * @param {AudioNode} destination - マスター出力ノード (例: masterGainNode)
 * @param {number} [durationSec=3.0] - 目標再生時間 (標準: 3.0)
 * @returns {{ stop: () => void }} スキップ時の25ms安全フェードアウトハンドル
 */
export function playGameOverSE_07_10_06(ctx, destination, durationSec = 3.0) {
  const scale = durationSec / 3.0;
  const seBus = ctx.createGain();
  seBus.gain.setValueAtTime(1.0, ctx.currentTime);
  seBus.connect(destination);

  // ノイズバッファ生成
  const noiseLen = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
  const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
  const noiseData = noiseBuf.getChannelData(0);
  for (let i = 0; i < noiseLen; i++) noiseData[i] = Math.random() * 2 - 1;

  function triggerSubBassDrop(dest, t, opts = {}) {
    const {
      startFreq = 62,
      endFreq = 36,
      pitchDropTime = 0.22,
      decay = 0.85,
      subGain = 0.75,
      harmonicGain = 0.35,
      harmonicRatio = 2.02,
    } = opts;
    const subOsc = ctx.createOscillator();
    const subEnv = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(startFreq, t);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t + pitchDropTime);
    subEnv.gain.setValueAtTime(0.0001, t);
    subEnv.gain.linearRampToValueAtTime(subGain, t + 0.012);
    subEnv.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    subOsc.connect(subEnv);
    subEnv.connect(dest);
    subOsc.start(t);
    subOsc.stop(t + decay + 0.03);

    const harmOsc = ctx.createOscillator();
    const harmFilter = ctx.createBiquadFilter();
    const harmEnv = ctx.createGain();
    harmOsc.type = 'triangle';
    harmOsc.frequency.setValueAtTime(startFreq * harmonicRatio, t);
    harmOsc.frequency.exponentialRampToValueAtTime(endFreq * harmonicRatio, t + pitchDropTime);
    harmFilter.type = 'lowpass';
    harmFilter.frequency.setValueAtTime(340, t);
    harmFilter.frequency.exponentialRampToValueAtTime(130, t + decay * 0.8);
    harmEnv.gain.setValueAtTime(0.0001, t);
    harmEnv.gain.linearRampToValueAtTime(harmonicGain, t + 0.008);
    harmEnv.gain.exponentialRampToValueAtTime(0.0001, t + decay * 0.72);
    harmOsc.connect(harmFilter);
    harmFilter.connect(harmEnv);
    harmEnv.connect(dest);
    harmOsc.start(t);
    harmOsc.stop(t + decay + 0.03);
  }

  function tone({ type = 'sine', f0 = 440, f1 = null, t = 0, dur = 0.15, gain = 0.2, atk = 0.004, lpf = null }) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (lpf) {
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(lpf, t);
      osc.connect(flt);
      flt.connect(env);
    } else {
      osc.connect(env);
    }
    env.connect(seBus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise({ t = 0, dur = 0.2, gain = 0.25, fType = 'bandpass', f0 = 1000, f1 = null, q = 1.5, atk = 0.004 }) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const flt = ctx.createBiquadFilter();
    flt.type = fType;
    flt.frequency.setValueAtTime(Math.max(30, f0), t);
    if (f1 !== null) flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    flt.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(gain, t + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt);
    flt.connect(env);
    env.connect(seBus);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  const t0 = ctx.currentTime + 0.02;
  const spanSec = 1.50 * scale;
  const disconnectAt = t0 + 1.56 * scale; // 52%地点: GO-01ブラストドア激突閉鎖と完全同期
  const jingleAt = t0 + 2.16 * scale;     // 72%地点: MISSION FAILED ロゴ点灯と完全同期

  // --- Phase 1: CNT-07 (FMメタリック・クロックダウン) ---
  const decelTime = (p, power = 1.55) => t0 + (1 - Math.pow(1 - p, power)) * spanSec;
  const count = 11;
  for (let i = 0; i < count; i++) {
    const p = i / count;
    const tk = decelTime(p, 1.55);
    const f = 880 - i * 48;
    tone({ type: 'sine', f0: f, f1: f * 0.92, t: tk, dur: 0.09 * scale, gain: 0.16 });
    tone({ type: 'triangle', f0: f * 1.414, f1: f * 1.2, t: tk, dur: 0.07 * scale, gain: 0.11 });
  }

  // --- Phase 2: DSC-10 (タイト・ソリッドロック) ---
  triggerSubBassDrop(seBus, disconnectAt, {
    startFreq: 72,
    endFreq: 38,
    pitchDropTime: 0.12 * scale,
    decay: 0.42 * scale,
    subGain: 0.72,
    harmonicGain: 0.3,
  });
  noise({ t: disconnectAt, dur: 0.08 * scale, gain: 0.34, fType: 'bandpass', f0: 1500, f1: 600, q: 2.0 });

  // --- Phase 3: JNG-06 (虚無のフラットライン＆低音) ---
  tone({ type: 'sine', f0: 987.77, t: jingleAt, dur: 0.92 * scale, gain: 0.14, atk: 0.01 });
  tone({ type: 'sine', f0: 73.42, f1: 65.41, t: jingleAt, dur: 0.95 * scale, gain: 0.32, atk: 0.02 });

  return {
    stop() {
      const now = ctx.currentTime;
      seBus.gain.cancelScheduledValues(now);
      seBus.gain.setValueAtTime(seBus.gain.value, now);
      seBus.gain.linearRampToValueAtTime(0.0001, now + 0.025);
    },
  };
}

/**
 * ゲームオーバー演出（GO-01 ブラストドア強制閉鎖）用 SE シーケンスを再生する
 * CNT-07 -> DSC-10 -> JNG-06 (標準 3.0s)
 * @param {number} [durationSec=3.0]
 * @returns {{ stop: () => void }}
 */
export function playGameOverSequenceSE(durationSec = 3.0) {
  if (!prepareAudioPlayback()) return { stop: () => {} };
  return playGameOverSE_07_10_06(audioCtx, masterGainNode, durationSec);
}

/**
 * 補給カプセル取得時 SE（C21: ロック解除・クリスタル）
 */
export function playSupplyCapsulePickupSound() {
  if (!prepareAudioPlayback()) return;
  const t = audioCtx.currentTime;
  [0, 0.07].forEach((dt) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'square';
    o.frequency.value = 1800 + dt * 4000;
    g.gain.setValueAtTime(0.12, t + dt);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.025);
    o.connect(g).connect(masterGainNode);
    o.start(t + dt);
    o.stop(t + dt + 0.03);
  });
  [1318.5, 1975.5].forEach((f) => {
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.001, t + 0.15);
    g.gain.linearRampToValueAtTime(0.22, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(g).connect(masterGainNode);
    o.start(t + 0.15);
    o.stop(t + 0.72);
  });
}

/**
 * 補給カプセル空振り消滅時 SE（C28: クリスタル・エラー）
 */
export function playSupplyCapsuleMissSound() {
  if (!prepareAudioPlayback()) return;
  const t = audioCtx.currentTime;
  [0, 0.11].forEach((dt) => {
    [932.3, 987.8].forEach((f) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.16, t + dt);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.14);
      o.connect(g).connect(masterGainNode);
      o.start(t + dt);
      o.stop(t + dt + 0.16);
    });
  });
}

/**
 * スキル取得時 SE（C23: シークレット発見 [謎解き発見]）
 * リディアン（#4th）を含む神秘的な分散和音による発見ジングル。
 */
export function playSkillAcquireSound() {
  if (!prepareAudioPlayback()) return;

  // クリッピング防止用マスターコンプレッサー（SEマスターゲイン経由で音量設定に追従）
  const comp = audioCtx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 8;
  comp.connect(masterGainNode);

  const t = audioCtx.currentTime;
  [523.25, 659.25, 739.99, 987.77, 1479.98].forEach((f, i) => {
    const st = t + i * 0.095;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'triangle';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.001, st);
    g.gain.linearRampToValueAtTime(0.2, st + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, st + 0.75);
    o.connect(g).connect(comp);
    o.start(st);
    o.stop(st + 0.8);
  });

  setTimeout(() => {
    try {
      comp.disconnect();
    } catch {
      // ignore cleanup errors
    }
  }, 1400);
}
