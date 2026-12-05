// src/save-profile.js
// 永続プロフィール・ラン進行セーブ・JSON入出力・ハッカーランク・実績・開放プール管理モジュール
// ※ Layer 2 ドメインロジック：DOM および Three.js への依存禁止

import { CARD_MASTER, SKILL_MASTER } from './masters.js';
import { gameState, normalizeDeckEntries } from './state.js';
import { getGameSeed, setGameSeed, getStageStartSeed, setStageStartSeed } from './prng.js';

export const SAVE_SCHEMA_VERSION = 1;
export const STORAGE_KEYS = {
  PROFILE: 'polygon_golf_profile_v1',
  RUN: 'polygon_golf_run_v1',
};

/**
 * ハッカーランク定義テーブル（暫定デフォルト：masters.js 側で本定義確定時に置換可能）
 * ランク5までは標準難易度1クリアごとに昇格するペースを基準とする
 */
export const DEFAULT_HACKER_RANK_TABLE = [
  { rank: 1, minXp: 0, resourceCap: 3, title: 'スクリプトキディ' },
  { rank: 2, minXp: 100, resourceCap: 4, title: 'パケットウォーカー' },
  { rank: 3, minXp: 220, resourceCap: 5, title: 'グリッドブレイカー' },
  { rank: 4, minXp: 360, resourceCap: 6, title: 'ベクトルオペレーター' },
  { rank: 5, minXp: 520, resourceCap: 7, title: '空間解析官' },
  { rank: 6, minXp: 750, resourceCap: 8, title: '深層潜航士' },
  { rank: 7, minXp: 1050, resourceCap: 9, title: '量子ハッカー' },
  { rank: 8, minXp: 1450, resourceCap: 10, title: '特異点制圧者' },
];

/**
 * 支援アップグレード定義（ブリーフィング画面のコスト割り振り制）
 */
export const DEFAULT_SUPPORT_UPGRADE_MASTER = [
  {
    id: 'sup_hp_boost',
    name: '接続安定化パッチ',
    desc: '初期最大HP+2（現在HP+2）',
    cost: 2,
    unlockedByDefault: true,
    effect: { maxHpBonus: 2 },
  },
  {
    id: 'sup_credit_grant',
    name: 'シード資金提供',
    desc: '初期クレジット+30 CR',
    cost: 2,
    unlockedByDefault: true,
    effect: { creditBonus: 30 },
  },
  {
    id: 'sup_undo_module',
    name: 'ロールバックバッファ',
    desc: '最大UNDO回数+1',
    cost: 3,
    unlockedByDefault: true,
    effect: { maxUndoBonus: 1 },
  },
  {
    id: 'sup_mulligan_module',
    name: 'キャッシュ再構築機',
    desc: '初期引き直し回数+1',
    cost: 2,
    unlockedByDefault: false,
    effect: { mulliganBonus: 1 },
  },
  {
    id: 'sup_rare_boost',
    name: '高純度スキャナ',
    desc: '開始時のカード・スキルRARE出現率+10%',
    cost: 3,
    unlockedByDefault: false,
    effect: { rareRateBonus: 10 },
  },
];

/**
 * 実績定義マスター（暫定デフォルト）
 */
export const DEFAULT_ACHIEVEMENT_MASTER = [
  {
    id: 'ach_first_clear',
    name: '特異点鎮圧',
    desc: '初めて最深部の暴走AI中枢コアを停止させる',
    condition: { type: 'clearCount', target: 1 },
    unlocks: {
      difficulties: ['hard'],
      cardIds: [1, 2, 3, 4, 5, 6],
      skillIds: [34, 40],
      upgradeIds: ['sup_mulligan_module'],
    },
  },
  {
    id: 'ach_floor_10',
    name: '深層ネットワーク到達',
    desc: '10階層以上に到達する',
    condition: { type: 'bestFloor', target: 10 },
    unlocks: {
      difficulties: [],
      cardIds: [23, 24, 31, 32],
      skillIds: [47, 54],
      upgradeIds: [],
    },
  },
  {
    id: 'ach_hard_clear',
    name: '高セキュリティ突破',
    desc: 'ハード難易度でゲームをクリアする',
    condition: { type: 'hardClearCount', target: 1 },
    unlocks: {
      difficulties: ['nightmare'],
      cardIds: [40, 41, 42, 43, 55, 60, 62, 64],
      skillIds: [55, 57, 60],
      upgradeIds: ['sup_rare_boost'],
    },
  },
  {
    id: 'ach_no_undo_clear',
    name: '完全演算',
    desc: '1度もUNDOを使用せずにステージをクリアする',
    condition: { type: 'noUndoStageClears', target: 1 },
    unlocks: {
      difficulties: [],
      cardIds: [25, 26, 33, 34, 56],
      skillIds: [28, 38],
      upgradeIds: [],
    },
  },
];

/**
 * 初期ロック対象のID設定（ここに含まれないカード・スキルは初期状態で開放済み扱い）
 * カード・スキル総数が増減してもID基準で安全に動作する
 */
export const DEFAULT_UNLOCK_POOL_CONFIG = {
  lockedCardIds: [
    1, 2, 3, 4, 5, 6,
    23, 24, 25, 26,
    31, 32, 33, 34,
    40, 41, 42, 43,
    55, 56, 60, 62, 64,
  ],
  lockedSkillIds: [
    28, 34, 38, 40, 47, 54, 55, 57, 60,
  ],
};

/**
 * 1ランのセーブ対象となる gameState キー一覧
 */
export const RUN_SAVE_STATE_KEYS = [
  'gameMode',
  'currentStageIdx',
  'currentTurn',
  'currentMapNodeId',
  'currentMapFloor',
  'currentMapNodeType',
  'lastNormalStageIdx',
  'lastHardStageIdx',
  'maxHP',
  'currentHP',
  'stageStartHP',
  'playerCredits',
  'stageStartCredits',
  'persistentDeck',
  'stageStartDeck',
  'ownedSkills',
  'stageStartSkills',
  'skillRareDropRate',
  'cardRareDropRate',
  'destroyCounter',
  'stageStartDestroyCounter',
  'maxUndoCount',
  'totalUndoCount',
  'totalMulliganCount',
  'stageStartMaxUndoCount',
  'stageStartUndoCount',
  'stageStartMulliganCount',
  'seenEventIds',
  'seenStageIds',
  'runDifficulty',
  'activeUpgradeIds',
];

function deepClone(value) {
  if (value === null || typeof value !== 'object') return value;
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

function getSafeStorage(storageOverride = null) {
  if (storageOverride) return storageOverride;
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * デフォルトの永続プロフィールオブジェクトを生成する
 */
export function createDefaultProfileSave() {
  return {
    version: SAVE_SCHEMA_VERSION,
    xp: 0,
    rank: 1,
    clearCount: 0,
    bestFloor: 1,
    unlockedDifficulties: ['normal'],
    unlockedAchievements: [],
    unlockedCardIds: [],
    unlockedSkillIds: [],
    unlockedUpgradeIds: DEFAULT_SUPPORT_UPGRADE_MASTER
      .filter((u) => u.unlockedByDefault)
      .map((u) => u.id),
    lastLoadout: {
      difficulty: 'normal',
      activeUpgradeIds: [],
    },
    stats: {
      totalRuns: 0,
      totalStagesCleared: 0,
      hardClearCount: 0,
      noUndoStageClears: 0,
      totalCardsPlayed: 0,
    },
    freePlayUnlockAll: false,
    updatedAt: null,
  };
}

/**
 * 累計XPから現在のハッカーランク情報を算出する
 */
export function calculateHackerRankInfo(xp, rankTable = DEFAULT_HACKER_RANK_TABLE) {
  const safeXp = Math.max(0, Number(xp) || 0);
  let current = rankTable[0];
  let next = null;

  for (let i = 0; i < rankTable.length; i++) {
    if (safeXp >= rankTable[i].minXp) {
      current = rankTable[i];
      next = rankTable[i + 1] || null;
    } else {
      break;
    }
  }

  return {
    rank: current.rank,
    title: current.title,
    resourceCap: current.resourceCap,
    currentXp: safeXp,
    currentRankMinXp: current.minXp,
    nextRankMinXp: next ? next.minXp : null,
    xpToNext: next ? Math.max(0, next.minXp - safeXp) : 0,
    isMaxRank: !next,
  };
}

/**
 * 選択中の支援アップグレードID配列がリソース上限内に収まっているか検証・計算する
 */
export function evaluateSupportLoadout(
  selectedUpgradeIds,
  profile,
  upgradeMaster = DEFAULT_SUPPORT_UPGRADE_MASTER,
  rankTable = DEFAULT_HACKER_RANK_TABLE
) {
  const rankInfo = calculateHackerRankInfo(profile?.xp || 0, rankTable);
  const unlockedSet = new Set(profile?.unlockedUpgradeIds || []);
  const isFreePlay = Boolean(profile?.freePlayUnlockAll);

  const validUpgrades = [];
  let usedCost = 0;

  for (const id of selectedUpgradeIds || []) {
    const upg = upgradeMaster.find((item) => item.id === id);
    if (!upg) continue;
    if (!isFreePlay && !upg.unlockedByDefault && !unlockedSet.has(id)) continue;
    if (usedCost + upg.cost > rankInfo.resourceCap) continue;
    validUpgrades.push(upg);
    usedCost += upg.cost;
  }

  return {
    resourceCap: rankInfo.resourceCap,
    usedCost,
    remainingCost: rankInfo.resourceCap - usedCost,
    validUpgradeIds: validUpgrades.map((u) => u.id),
    validUpgrades,
  };
}

/**
 * 現在のプロフィール状態で抽選・ショップ出現可能なカード一覧を動的に返す
 * （状態異常カード rarity === 'status' は除外）
 */
export function getAvailableCardPool(
  profile,
  cardMaster = CARD_MASTER,
  unlockConfig = DEFAULT_UNLOCK_POOL_CONFIG
) {
  const isFreePlay = Boolean(profile?.freePlayUnlockAll);
  const lockedSet = new Set(unlockConfig.lockedCardIds || []);
  const unlockedSet = new Set(profile?.unlockedCardIds || []);

  return cardMaster.filter((card) => {
    if (card['レアリティ'] === 'status') return false;
    if (isFreePlay) return true;
    if (!lockedSet.has(card.id)) return true;
    return unlockedSet.has(card.id);
  });
}

/**
 * 現在のプロフィール状態で抽選・ショップ出現可能なスキル一覧を動的に返す
 */
export function getAvailableSkillPool(
  profile,
  skillMaster = SKILL_MASTER,
  unlockConfig = DEFAULT_UNLOCK_POOL_CONFIG
) {
  const isFreePlay = Boolean(profile?.freePlayUnlockAll);
  const lockedSet = new Set(unlockConfig.lockedSkillIds || []);
  const unlockedSet = new Set(profile?.unlockedSkillIds || []);

  return skillMaster.filter((skill) => {
    if (isFreePlay) return true;
    if (!lockedSet.has(skill.id)) return true;
    return unlockedSet.has(skill.id);
  });
}

/**
 * 個別のカードIDまたはスキルIDが現在開放済みか判定する
 */
export function isEntityUnlocked(
  kind,
  id,
  profile,
  unlockConfig = DEFAULT_UNLOCK_POOL_CONFIG
) {
  if (profile?.freePlayUnlockAll) return true;
  if (kind === 'card') {
    const lockedSet = new Set(unlockConfig.lockedCardIds || []);
    return !lockedSet.has(id) || (profile?.unlockedCardIds || []).includes(id);
  }
  if (kind === 'skill') {
    const lockedSet = new Set(unlockConfig.lockedSkillIds || []);
    return !lockedSet.has(id) || (profile?.unlockedSkillIds || []).includes(id);
  }
  if (kind === 'upgrade') {
    const def = DEFAULT_SUPPORT_UPGRADE_MASTER.find((u) => u.id === id);
    return Boolean(def?.unlockedByDefault) || (profile?.unlockedUpgradeIds || []).includes(id);
  }
  return false;
}

/**
 * プロフィール統計・達成状況に基づき未解除実績を判定し、開放要素を反映する
 * @returns {{ profile: object, newlyUnlocked: Array<object> }}
 */
export function evaluateAndUnlockAchievements(
  profile,
  achievementMaster = DEFAULT_ACHIEVEMENT_MASTER
) {
  const nextProfile = normalizeProfileSave(profile);
  const unlockedAchSet = new Set(nextProfile.unlockedAchievements);
  const diffSet = new Set(nextProfile.unlockedDifficulties);
  const cardSet = new Set(nextProfile.unlockedCardIds);
  const skillSet = new Set(nextProfile.unlockedSkillIds);
  const upgradeSet = new Set(nextProfile.unlockedUpgradeIds);
  const newlyUnlocked = [];

  for (const ach of achievementMaster) {
    if (unlockedAchSet.has(ach.id)) continue;

    let achieved = false;
    const cond = ach.condition || {};
    if (cond.type === 'clearCount') {
      achieved = nextProfile.clearCount >= cond.target;
    } else if (cond.type === 'bestFloor') {
      achieved = nextProfile.bestFloor >= cond.target;
    } else if (cond.type === 'hardClearCount') {
      achieved = (nextProfile.stats?.hardClearCount || 0) >= cond.target;
    } else if (cond.type === 'noUndoStageClears') {
      achieved = (nextProfile.stats?.noUndoStageClears || 0) >= cond.target;
    } else if (cond.type === 'totalStagesCleared') {
      achieved = (nextProfile.stats?.totalStagesCleared || 0) >= cond.target;
    }

    if (achieved) {
      unlockedAchSet.add(ach.id);
      for (const d of ach.unlocks?.difficulties || []) diffSet.add(d);
      for (const cid of ach.unlocks?.cardIds || []) cardSet.add(cid);
      for (const sid of ach.unlocks?.skillIds || []) skillSet.add(sid);
      for (const uid of ach.unlocks?.upgradeIds || []) upgradeSet.add(uid);
      newlyUnlocked.push(ach);
    }
  }

  nextProfile.unlockedAchievements = Array.from(unlockedAchSet);
  nextProfile.unlockedDifficulties = Array.from(diffSet);
  nextProfile.unlockedCardIds = Array.from(cardSet);
  nextProfile.unlockedSkillIds = Array.from(skillSet);
  nextProfile.unlockedUpgradeIds = Array.from(upgradeSet);
  nextProfile.rank = calculateHackerRankInfo(nextProfile.xp).rank;
  nextProfile.updatedAt = new Date().toISOString();

  return { profile: nextProfile, newlyUnlocked };
}

/**
 * XP加算およびラン結果の反映を行い、ランク・実績を再計算する
 */
export function applyRunResultToProfile(
  profile,
  {
    earnedXp = 0,
    reachedFloor = 1,
    cleared = false,
    difficulty = 'normal',
    stagesClearedDelta = 0,
    noUndoClearsDelta = 0,
    cardsPlayedDelta = 0,
  } = {}
) {
  const base = normalizeProfileSave(profile);
  const prevRank = calculateHackerRankInfo(base.xp).rank;

  base.xp = Math.max(0, base.xp + Math.max(0, Math.floor(earnedXp)));
  base.bestFloor = Math.max(base.bestFloor, Math.max(1, Math.floor(reachedFloor)));
  base.stats.totalRuns += 1;
  base.stats.totalStagesCleared += Math.max(0, stagesClearedDelta);
  base.stats.noUndoStageClears += Math.max(0, noUndoClearsDelta);
  base.stats.totalCardsPlayed += Math.max(0, cardsPlayedDelta);

  if (cleared) {
    base.clearCount += 1;
    if (difficulty === 'hard' || difficulty === 'nightmare') {
      base.stats.hardClearCount += 1;
    }
  }

  const { profile: updatedProfile, newlyUnlocked } = evaluateAndUnlockAchievements(base);
  const newRankInfo = calculateHackerRankInfo(updatedProfile.xp);

  return {
    profile: updatedProfile,
    prevRank,
    newRank: newRankInfo.rank,
    rankedUp: newRankInfo.rank > prevRank,
    newlyUnlocked,
  };
}

/**
 * profileSave オブジェクトを正規化・サニタイズする
 */
export function normalizeProfileSave(raw) {
  const def = createDefaultProfileSave();
  if (!raw || typeof raw !== 'object') return def;

  const validCardIds = new Set(CARD_MASTER.map((c) => c.id));
  const validSkillIds = new Set(SKILL_MASTER.map((s) => s.id));
  const validUpgradeIds = new Set(DEFAULT_SUPPORT_UPGRADE_MASTER.map((u) => u.id));

  const xp = Math.max(0, Number(raw.xp) || 0);
  const rankInfo = calculateHackerRankInfo(xp);

  const normalized = {
    version: SAVE_SCHEMA_VERSION,
    xp,
    rank: rankInfo.rank,
    clearCount: Math.max(0, Math.floor(Number(raw.clearCount) || 0)),
    bestFloor: Math.max(1, Math.floor(Number(raw.bestFloor) || 1)),
    unlockedDifficulties: Array.isArray(raw.unlockedDifficulties) && raw.unlockedDifficulties.length > 0
      ? Array.from(new Set(['normal', ...raw.unlockedDifficulties.filter((d) => typeof d === 'string')]))
      : ['normal'],
    unlockedAchievements: Array.isArray(raw.unlockedAchievements)
      ? Array.from(new Set(raw.unlockedAchievements.filter((id) => typeof id === 'string')))
      : [],
    unlockedCardIds: Array.isArray(raw.unlockedCardIds)
      ? Array.from(new Set(raw.unlockedCardIds.filter((id) => validCardIds.has(id))))
      : [],
    unlockedSkillIds: Array.isArray(raw.unlockedSkillIds)
      ? Array.from(new Set(raw.unlockedSkillIds.filter((id) => validSkillIds.has(id))))
      : [],
    unlockedUpgradeIds: Array.isArray(raw.unlockedUpgradeIds)
      ? Array.from(new Set([
        ...def.unlockedUpgradeIds,
        ...raw.unlockedUpgradeIds.filter((id) => validUpgradeIds.has(id)),
      ]))
      : def.unlockedUpgradeIds,
    lastLoadout: {
      difficulty: typeof raw.lastLoadout?.difficulty === 'string' ? raw.lastLoadout.difficulty : 'normal',
      activeUpgradeIds: Array.isArray(raw.lastLoadout?.activeUpgradeIds)
        ? raw.lastLoadout.activeUpgradeIds.filter((id) => validUpgradeIds.has(id))
        : [],
    },
    stats: {
      totalRuns: Math.max(0, Math.floor(Number(raw.stats?.totalRuns) || 0)),
      totalStagesCleared: Math.max(0, Math.floor(Number(raw.stats?.totalStagesCleared) || 0)),
      hardClearCount: Math.max(0, Math.floor(Number(raw.stats?.hardClearCount) || 0)),
      noUndoStageClears: Math.max(0, Math.floor(Number(raw.stats?.noUndoStageClears) || 0)),
      totalCardsPlayed: Math.max(0, Math.floor(Number(raw.stats?.totalCardsPlayed) || 0)),
    },
    freePlayUnlockAll: Boolean(raw.freePlayUnlockAll),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };

  return normalized;
}

/**
 * MapCore インスタンスのシリアライズ用ヘルパー
 */
export function serializeMapCore(mapCore) {
  if (!mapCore || typeof mapCore !== 'object') return null;
  return deepClone({
    seed: mapCore.seed ?? null,
    totalFloors: mapCore.totalFloors ?? 18,
    currentFloor: mapCore.currentFloor ?? 1,
    currentNodeId: mapCore.currentNodeId ?? null,
    completedNodeIds: Array.isArray(mapCore.completedNodeIds) ? mapCore.completedNodeIds : [],
    floors: Array.isArray(mapCore.floors) ? mapCore.floors : [],
  });
}

/**
 * 現在のラン進行データ（runSave）スナップショットを生成する
 */
export function createRunSaveSnapshot({
  mapCore = null,
  difficulty = 'normal',
  activeUpgradeIds = [],
  usedStageIds = [],
  location = 'map', // 'map' | 'battle' | 'shop' | 'rest' | 'event'
} = {}) {
  const statePayload = {};
  for (const key of RUN_SAVE_STATE_KEYS) {
    statePayload[key] = deepClone(gameState[key]);
  }

  return {
    version: SAVE_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
    location,
    difficulty,
    activeUpgradeIds: Array.isArray(activeUpgradeIds) ? [...activeUpgradeIds] : [],
    usedStageIds: Array.isArray(usedStageIds) ? [...usedStageIds] : [],
    seeds: {
      gameSeed: getGameSeed(),
      stageStartSeed: getStageStartSeed(),
    },
    state: statePayload,
    map: serializeMapCore(mapCore),
  };
}

/**
 * runSave オブジェクトの整合性を検証する
 */
export function validateRunSave(raw) {
  if (!raw || typeof raw !== 'object') return { valid: false, reason: 'データが空または不正です' };
  if (!raw.state || typeof raw.state !== 'object') return { valid: false, reason: 'ゲーム状態データ（state）が欠落しています' };
  if (!Array.isArray(raw.state.persistentDeck)) return { valid: false, reason: 'デッキデータが不正です' };
  if (!Array.isArray(raw.state.ownedSkills)) return { valid: false, reason: 'スキルデータが不正です' };
  if (typeof raw.state.currentHP !== 'number' || typeof raw.state.maxHP !== 'number') {
    return { valid: false, reason: 'HPデータが不正です' };
  }
  if (!raw.seeds || typeof raw.seeds.gameSeed !== 'number') {
    return { valid: false, reason: '乱数シードデータが欠落しています' };
  }
  return { valid: true, reason: null };
}

/**
 * 検証済みの runSave を gameState および prng.js へ復元する
 */
export function applyRunSaveToGameState(runSave) {
  const check = validateRunSave(runSave);
  if (!check.valid) {
    throw new Error(`Invalid runSave: ${check.reason}`);
  }

  for (const key of RUN_SAVE_STATE_KEYS) {
    if (key in runSave.state) {
      gameState[key] = deepClone(runSave.state[key]);
    }
  }
  // 旧セーブ互換：カードID単体を Q1 インスタンスへ正規化／seenEventIds 欠落時は空配列
  gameState.persistentDeck = normalizeDeckEntries(gameState.persistentDeck);
  gameState.stageStartDeck = normalizeDeckEntries(gameState.stageStartDeck);
  if (!Array.isArray(gameState.seenEventIds)) gameState.seenEventIds = [];
  if (!Array.isArray(gameState.seenStageIds)) gameState.seenStageIds = [];
  if (typeof gameState.runDifficulty !== 'number') gameState.runDifficulty = 1;
  if (!Array.isArray(gameState.activeUpgradeIds)) gameState.activeUpgradeIds = [];
  gameState.activeEventState = null;

  setStageStartSeed(runSave.seeds.stageStartSeed ?? runSave.seeds.gameSeed, false);
  setGameSeed(runSave.seeds.gameSeed);

  return {
    location: runSave.location || 'map',
    difficulty: runSave.difficulty || 'normal',
    activeUpgradeIds: Array.isArray(runSave.activeUpgradeIds) ? [...runSave.activeUpgradeIds] : [],
    usedStageIds: Array.isArray(runSave.usedStageIds) ? [...runSave.usedStageIds] : [],
    map: deepClone(runSave.map),
  };
}

/**
 * localStorage へのプロフィール保存・読み込み
 */
export function loadProfileFromStorage(storageOverride = null) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return createDefaultProfileSave();
  try {
    const raw = storage.getItem(STORAGE_KEYS.PROFILE);
    if (!raw) return createDefaultProfileSave();
    return normalizeProfileSave(JSON.parse(raw));
  } catch {
    return createDefaultProfileSave();
  }
}

export function saveProfileToStorage(profile, storageOverride = null) {
  const normalized = normalizeProfileSave(profile);
  normalized.updatedAt = new Date().toISOString();
  const storage = getSafeStorage(storageOverride);
  if (storage) {
    try {
      storage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(normalized));
    } catch {
      // 容量制限等の環境エラー時はメモリ上の正規化オブジェクトのみ返す
    }
  }
  return normalized;
}

/**
 * localStorage へのラン進行データ保存・読み込み・削除
 */
export function loadRunFromStorage(storageOverride = null) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEYS.RUN);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const check = validateRunSave(parsed);
    return check.valid ? parsed : null;
  } catch {
    return null;
  }
}

export function saveRunToStorage(runSave, storageOverride = null) {
  const check = validateRunSave(runSave);
  if (!check.valid) return false;
  const storage = getSafeStorage(storageOverride);
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEYS.RUN, JSON.stringify(runSave));
    return true;
  } catch {
    return false;
  }
}

export function clearRunFromStorage(storageOverride = null) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEYS.RUN);
  } catch {
    // ignore
  }
}

export function hasSavedRun(storageOverride = null) {
  return loadRunFromStorage(storageOverride) !== null;
}

/**
 * JSONファイル書き出し（Googleドライブ保管・端末間引き継ぎ用）
 */
export function exportSaveToJsonString({
  profile = null,
  runSave = null,
  storageOverride = null,
} = {}) {
  const resolvedProfile = normalizeProfileSave(
    profile || loadProfileFromStorage(storageOverride)
  );
  const resolvedRun = runSave !== undefined
    ? runSave
    : loadRunFromStorage(storageOverride);

  const bundle = {
    app: 'polygon-golf',
    schemaVersion: SAVE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    profile: resolvedProfile,
    run: resolvedRun && validateRunSave(resolvedRun).valid ? resolvedRun : null,
  };

  return JSON.stringify(bundle, null, 2);
}

/**
 * JSONファイル読み込み・スキーマ検証（反映は呼び出し側確認後に実行可能）
 */
export function parseAndValidateSaveJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { valid: false, error: 'JSONテキストが空です。' };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch (e) {
    return { valid: false, error: `JSONの構文解析に失敗しました: ${e.message}` };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'セーブデータの形式が不正です。' };
  }

  if (parsed.app && parsed.app !== 'polygon-golf') {
    return { valid: false, error: '別アプリのセーブデータです。' };
  }

  if (!parsed.profile || typeof parsed.profile !== 'object') {
    return { valid: false, error: 'プロフィールデータ（profile）が含まれていません。' };
  }

  const normalizedProfile = normalizeProfileSave(parsed.profile);
  let validatedRun = null;

  if (parsed.run !== null && parsed.run !== undefined) {
    const runCheck = validateRunSave(parsed.run);
    if (!runCheck.valid) {
      return { valid: false, error: `進行データ（run）が破損しています: ${runCheck.reason}` };
    }
    validatedRun = parsed.run;
  }

  return {
    valid: true,
    error: null,
    data: {
      schemaVersion: parsed.schemaVersion || SAVE_SCHEMA_VERSION,
      exportedAt: parsed.exportedAt || null,
      profile: normalizedProfile,
      run: validatedRun,
    },
  };
}

/**
 * 検証済みJSONセーブデータを localStorage へ上書き適用する
 */
export function importValidatedSaveBundle(bundleData, storageOverride = null) {
  if (!bundleData || !bundleData.profile) {
    throw new Error('Invalid save bundle');
  }
  const savedProfile = saveProfileToStorage(bundleData.profile, storageOverride);
  if (bundleData.run) {
    saveRunToStorage(bundleData.run, storageOverride);
  } else {
    clearRunFromStorage(storageOverride);
  }
  return {
    profile: savedProfile,
    hasRun: Boolean(bundleData.run),
  };
}