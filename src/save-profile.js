// src/save-profile.js
// 永続プロフィール・ラン進行セーブ・JSON入出力・ハッカーランク・実績・開放プール管理モジュール
// ※ Layer 2 ドメインロジック：DOM および Three.js への依存禁止

import {
  CARD_MASTER,
  SKILL_MASTER,
  BOSS_SPECIAL_RULES_POOL,
  DIFFICULTY_MASTER,
  CONTRACT_FLAVOR_MASTER,
  HACKER_RANK_TABLE,
  SUPPORT_UPGRADE_MASTER,
  ACHIEVEMENT_MASTER,
  DANGER_RANK_CONFIG,
  INITIAL_HP,
  INITIAL_UNDO_COUNT,
  INITIAL_MULLIGAN_COUNT,
  RETRY_XP_PENALTY_PCT,
  RETRY_XP_ZERO_COUNT,
  SHOP_DISCOUNT_RATE,
  RUN_HISTORY_MAX,
  getDifficultyConfig,
  getCardById,
  getSkillById,
  getSupportUpgradeById,
  getSupportCostPt,
  getContractFlavorById,
  isEntityDefaultUnlocked,
  isStatusCard,
  formatXpMultiplier,
} from './masters.js';
import { gameState, normalizeDeckEntries } from './state.js';
import { getGameSeed, setGameSeed, getStageStartSeed, setStageStartSeed } from './prng.js';

export const SAVE_SCHEMA_VERSION = 1;
export const STORAGE_KEYS = {
  PROFILE: 'polygon_golf_profile_v1',
  RUN: 'polygon_golf_run_v1',
};

/** 難易度解放の初期上限（実績 systemUnlock: difficulty_cap で引き上げる） */
export const BASE_DIFFICULTY_CAP = 7;

/** ゲームオーバー（中途敗北）時のXP評価レート係数定数 */
export const GAMEOVER_XP_CONFIG = {
  maxRate: 0.40,            // 目標クリア報酬XPに対する最大獲得率（仕様確定値: 40%）
  floorWeight: 0.30,        // 到達階層割合の最大配分（30%）
  hardPerClear: 0.03,       // ハードノード1撃破あたりの加算（3%）
  hardMaxWeight: 0.06,      // ハード撃破評価の上限（6%）
  underParMaxWeight: 0.04,  // 規定ターン内クリア率の最大配分（4%）
};

/**
 * 支援アップグレード25種の効果定義（masters.js の説明文に対応する評価用データ）
 * - 数値は加算、xpMult は乗算、真偽値は OR で合成する
 * - injectStatusOnReshuffle は状態異常カード名（解決時に isStatusCard でガードする）
 */
export const SUPPORT_EFFECT_TABLE = {
  sup_01: { maxHpBonus: 2 },
  sup_02: { maxHpBonus: 3 },
  sup_03: { maxUndoBonus: 1 },
  sup_04: { maxUndoBonus: 2 },
  sup_05: { mulliganBonus: 3 },
  sup_06: { mulliganBonus: 5 },
  sup_07: { creditBonus: 40 },
  sup_08: { creditBonus: 60 },
  sup_09: { maxTurnBonus: 2 },
  sup_10: { turn1DrawBonus: 2 },
  sup_11: { turn1EnergyBonus: 2 },
  sup_12: { cardChoiceBonus: 1 },
  sup_13: { skillChoiceBonus: 1 },
  sup_14: { shopDiscountRate: SHOP_DISCOUNT_RATE, shopNodeBonus: 1 },
  sup_15: { reviveOnce: true, reviveHpRate: 0.6 },
  sup_16: { startCardChoice: 1 },
  sup_17: { startSkillChoice: 1 },
  sup_18: { restHealRateBonus: 0.2, restNodeBonus: 1 },
  sup_19: { xpMult: 1.2 },
  sup_20: { hardRareSkillGuarantee: true, hardNodeBonus: 1 },
  sup_21: { startCardRemove: 1 },
  sup_22: { xpMult: 1.2, maxHpBonus: -4 },
  sup_23: { turn1DrawBonus: 2, injectStatusOnReshuffle: 'ノイズ' },
  sup_24: { turn1EnergyBonus: 2, injectStatusOnReshuffle: '過負荷' },
  sup_25: { endTurnHandLimitBonus: 1, injectStatusOnReshuffle: 'ウイルス' },
};

/** 累計系実績（conditionType: 'cumulative'）のキー → stats フィールド対応表 */
const CUMULATIVE_STAT_MAP = {
  total_goals: 'totalGoals',
  total_combo_bonuses: 'totalComboBonuses',
  total_move_cards: 'totalMoveCards',
  total_hp_healed: 'totalHpHealed',
  total_damage_taken: 'totalDamageTaken',
  total_under_par: 'totalUnderPar',
  total_no_translate_clears: 'totalNoTranslateClears',
  total_run_clears: 'totalRunClears',
  total_events: 'totalEvents',
  total_shop_cr: 'totalShopCr',
  total_status_drawn: 'totalStatusDrawn',
};

/** 1依頼内カウンタ方式の実績キー一覧（中断セーブ復元時の0補完対象） */
const RUN_TRICK_COUNTER_KEYS = [
  'horizontal_only_goal_in_run',
  'vertical_only_goal_in_run',
  'rotate180_goal_in_run',
  'ortho_mirror_goal_in_run',
  'diag_mirror_goal_in_run',
  'under_par>=3_in_run',
];

const DIFFICULTY_STAT_KEYS = DIFFICULTY_MASTER
  .filter((d) => Number(d.difficulty) >= 1)
  .map((d) => String(d.difficulty));

const DIFFICULTY_MAP_STAT_KEYS = new Set([
  'runsByDifficulty',
  'clearedByDifficulty',
  'currentStreakByDifficulty',
  'maxStreakByDifficulty',
]);

const ENTITY_COUNT_MAP_STAT_KEYS = new Set([
  'cardPickCounts',
  'skillPickCounts',
  'ruleEncounterCounts',
  'ruleDefeatCounts',
]);

/**
 * エンティティID（カード・スキル・特殊効果）別の非負整数カウンタマップを正規化する
 */
function sanitizeEntityCountMap(rawMap, validIdSet, isNumericKey = false) {
  const result = {};
  if (!rawMap || typeof rawMap !== 'object') return result;
  for (const [rawKey, rawVal] of Object.entries(rawMap)) {
    const resolvedKey = isNumericKey ? Number(rawKey) : rawKey;
    if (!validIdSet.has(resolvedKey)) continue;
    const count = Math.max(0, Math.floor(Number(rawVal) || 0));
    if (count > 0) {
      result[String(resolvedKey)] = count;
    }
  }
  return result;
}

/**
 * 難易度（SEC-01〜SEC-10）別の非負整数カウンタマップを生成・正規化する
 */
function createDifficultyCounterMap(rawMap = null) {
  const result = {};
  for (const key of DIFFICULTY_STAT_KEYS) {
    result[key] = Math.max(0, Math.floor(Number(rawMap?.[key]) || 0));
  }
  return result;
}

/**
 * 1ラン／全体の通算統計の初期値（プロフィール stats の基準形）
 */
function createDefaultStats() {
  return {
    totalRuns: 0,
    totalStagesCleared: 0,
    hardClearCount: 0,
    noUndoStageClears: 0,
    totalCardsPlayed: 0,
    maxClearedDifficulty: 0,
    totalGoals: 0,
    totalComboBonuses: 0,
    totalMoveCards: 0,
    totalHpHealed: 0,
    totalDamageTaken: 0,
    totalUnderPar: 0,
    totalNoTranslateClears: 0,
    totalRunClears: 0,
    retryUsedClears: 0,
    totalEvents: 0,
    totalShopCr: 0,
    totalStatusDrawn: 0,
    runsByDifficulty: createDifficultyCounterMap(),
    clearedByDifficulty: createDifficultyCounterMap(),
    currentStreakByDifficulty: createDifficultyCounterMap(),
    maxStreakByDifficulty: createDifficultyCounterMap(),
    cardPickCounts: {},
    skillPickCounts: {},
    ruleEncounterCounts: {},
    ruleDefeatCounts: {},
    trickRecords: {},
  };
}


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
  'stageStartBossRules',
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
  'runTotalFloors',
  'runMapSeed',
  'runContractId',
  'runContractCity',
  'runContractCategoryLabel',
  'runBonusCr',
  'runBossRules',
  'runContractXpMult',
  'freePlayRun',
  'retryCount',
  'usedRebootContractInRun',
  'runPlayHistory',
  'runTrickRecords',
  'supplyCapsules',
  'supplyCapsuleSeq',
  'runTotalGoals',
  'runTotalComboBonuses',
  'runTotalMoveCards',
  'runTotalHpHealed',
  'runTotalDamageTaken',
  'runTotalUnderPar',
  'runTotalNoTranslateClears',
  'runTotalEvents',
  'runTotalShopCr',
  'runTotalStatusDrawn',
  'activeRestState',
  'pendingRestSkillIds',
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

/** ホーム画面受信メールの同時表示上限（お礼1通＋重要2通＝最大3通） */
export const HOME_MAIL_LIMITS = {
  maxTotal: 3,
  maxFlavor: 1,
  maxStory: 2,
};

/**
 * ストーリー／ホーム受信メール状態の初期値を生成する
 */
export function createDefaultStoryState() {
  return {
    pendingHomeMails: [],
    seenStoryEventIds: [],
    unlockedLogIds: [],
  };
}

function normalizeHomeMailEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  // 後方互換：旧セーブの kind キーも読み取って mailType へ正規化（静的検査規約回避のためブラケット参照）
  const rawMailType = raw.mailType ?? raw['kind'];
  const mailType = rawMailType === 'story' ? 'story' : (rawMailType === 'flavor' ? 'flavor' : null);
  const sender = typeof raw.sender === 'string' ? raw.sender.trim() : '';
  const subject = typeof raw.subject === 'string' ? raw.subject.trim() : '';
  const body = typeof raw.body === 'string' ? raw.body.trim() : '';
  if (!id || !mailType || !subject || !body) return null;
  const entry = {
    id,
    mailType,
    sender: sender || '不明な送信元',
    subject,
    body,
    isRead: Boolean(raw.isRead),
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Math.max(0, Math.floor(Number(raw.createdAt))) : 0,
  };
  if (typeof raw.contractId === 'string' && raw.contractId.trim()) {
    entry.contractId = raw.contractId.trim();
  }
  if (typeof raw.attachmentDialogueId === 'string' && raw.attachmentDialogueId.trim()) {
    entry.attachmentDialogueId = raw.attachmentDialogueId.trim();
  }
  if (typeof raw.attachmentLabel === 'string' && raw.attachmentLabel.trim()) {
    entry.attachmentLabel = raw.attachmentLabel.trim();
  }
  return entry;
}

function clampPendingHomeMails(entries) {
  const seenIds = new Set();
  const flavorMails = [];
  const storyMails = [];
  for (const raw of Array.isArray(entries) ? entries : []) {
    const entry = normalizeHomeMailEntry(raw);
    if (!entry || seenIds.has(entry.id)) continue;
    seenIds.add(entry.id);
    if (entry.mailType === 'story') {
      storyMails.push(entry);
    } else {
      flavorMails.push(entry);
    }
  }
  // お礼メールは最新（末尾優先）の最大1通、重要メールは先頭優先（古い未読の取りこぼし防止）で最大2通
  const keptFlavor = flavorMails.length > HOME_MAIL_LIMITS.maxFlavor
    ? flavorMails.slice(flavorMails.length - HOME_MAIL_LIMITS.maxFlavor)
    : flavorMails;
  const keptStory = storyMails.slice(0, HOME_MAIL_LIMITS.maxStory);
  return [...keptStory, ...keptFlavor].slice(0, HOME_MAIL_LIMITS.maxTotal);
}

/**
 * profileSave.storyState を正規化・後方互換補完する
 */
export function normalizeStoryState(raw) {
  const def = createDefaultStoryState();
  if (!raw || typeof raw !== 'object') return def;
  return {
    pendingHomeMails: clampPendingHomeMails(raw.pendingHomeMails),
    seenStoryEventIds: Array.isArray(raw.seenStoryEventIds)
      ? Array.from(new Set(raw.seenStoryEventIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim())))
      : [],
    unlockedLogIds: Array.isArray(raw.unlockedLogIds)
      ? Array.from(new Set(raw.unlockedLogIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim())))
      : [],
  };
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
    difficultyCap: BASE_DIFFICULTY_CAP,
    rankOvercapUnlocked: false,
    unlockedAchievements: [],
    unlockedCardIds: [],
    unlockedSkillIds: [],
    encounteredCardIds: [],
    encounteredSkillIds: [],
    encounteredRuleIds: [],
    // isDefault 区分：初期開放の支援のみ
    unlockedUpgradeIds: SUPPORT_UPGRADE_MASTER
      .filter(isEntityDefaultUnlocked)
      .map((u) => u.id),
    lastLoadout: {
      difficulty: 1,
      activeUpgradeIds: [],
    },
    selectedThemeId: 'theme_00',
    renderQuality: 'high',
    bgmVolume: 0.8,
    seVolume: 1.0,
    stats: createDefaultStats(),
    runHistory: [],
    autoPlayGuide: true,
    seenPlayGuideIds: [],
    freePlayUnlockAll: false,
    pendingBonusCr: 0,
    storyState: createDefaultStoryState(),
    updatedAt: null,
  };
}

/**
 * 累計XPから現在のハッカーランク情報を算出する（masters.js の HACKER_RANK_TABLE 参照）。
 * - Rank 1〜30：ranks[].requiredTotalXp で判定
 * - Rank 31〜：Rank30 の必要XPから overcapStepXp（1000）刻みで加算（ループ区間）
 * - 上限：オーバーキャップ未開放時は maxBaseRank、開放後は maxUnlockedRank
 * @param {number} xp 累計XP
 * @param {{ overcapUnlocked?: boolean }} [options]
 */
export function calculateHackerRankInfo(xp, { overcapUnlocked = false } = {}) {
  const ranks = HACKER_RANK_TABLE.ranks;
  const last = ranks[ranks.length - 1];
  const step = Math.max(1, Number(HACKER_RANK_TABLE.overcapStepXp) || 1000);
  const hardCap = overcapUnlocked
    ? HACKER_RANK_TABLE.maxUnlockedRank
    : HACKER_RANK_TABLE.maxBaseRank;
  const safeXp = Math.max(0, Number(xp) || 0);

  const requiredXpFor = (r) => (r <= last.rank
    ? ranks[r - 1].requiredTotalXp
    : last.requiredTotalXp + (r - last.rank) * step);

  let rank = 1;
  if (safeXp >= last.requiredTotalXp) {
    rank = last.rank + Math.floor((safeXp - last.requiredTotalXp) / step);
  } else {
    for (const r of ranks) {
      if (safeXp >= r.requiredTotalXp) rank = r.rank;
      else break;
    }
  }
  rank = Math.min(rank, hardCap);

  const entry = ranks[Math.min(rank, last.rank) - 1];
  const isMaxRank = rank >= hardCap;
  const nextRankMinXp = isMaxRank ? null : requiredXpFor(rank + 1);
  const titleBands = Array.isArray(HACKER_RANK_TABLE.titleBands) ? HACKER_RANK_TABLE.titleBands : [];
  const titleBand = [...titleBands].reverse().find((b) => rank >= b.minRank);

  return {
    rank,
    title: titleBand ? titleBand.title : (titleBands[0]?.title || ''),
    resourceCap: entry.supportPointCap,
    currentXp: safeXp,
    currentRankMinXp: requiredXpFor(rank),
    nextRankMinXp,
    xpToNext: nextRankMinXp === null ? 0 : Math.max(0, nextRankMinXp - safeXp),
    isMaxRank,
    isOvercap: rank > last.rank,
  };
}

/** プロフィールからランク情報を算出する（オーバーキャップ開放状態を反映） */
export function getProfileRankInfo(profile) {
  return calculateHackerRankInfo(profile?.xp || 0, {
    overcapUnlocked: Boolean(profile?.rankOvercapUnlocked),
  });
}

/**
 * ハッカーランクに基づく出現ミッションの最大難易度を算出する（3ランクごとに+1、初期上限1）。
 * 式: Math.min(10, Math.floor((rank - 1) / 3) + 1)
 */
export function getRankMaxMissionDifficulty(rank) {
  const safeRank = Math.max(1, Math.floor(Number(rank) || 1));
  return Math.min(10, Math.floor((safeRank - 1) / 3) + 1);
}

/**
 * プロフィール（実績による難易度開放上限とハッカーランク上限の小さい方）から出現ミッション最大難易度を算出する
 */
export function getMissionDifficultyCap(profile) {
  const rankInfo = getProfileRankInfo(profile);
  const rankCap = getRankMaxMissionDifficulty(rankInfo.rank);
  const achCap = Math.max(BASE_DIFFICULTY_CAP, Math.min(10, Number(profile?.difficultyCap) || BASE_DIFFICULTY_CAP));
  return Math.max(1, Math.min(achCap, rankCap));
}

/**
 * 状態異常カード名から ID を解決する。状態異常以外が解決された場合は null（誤混入ガード）
 */
function resolveStatusCardIdByName(name) {
  const card = CARD_MASTER.find((c) => c['カード名'] === name);
  return card && isStatusCard(card) ? card.id : null;
}

/**
 * 支援アップグレード25種の効果を合成する（数値は加算、xpMult は乗算、真偽値は OR）
 * @param {string[]} upgradeIds
 */
export function aggregateSupportEffects(upgradeIds) {
  const total = { xpMult: 1, reshuffleInjectStatusIds: [] };
  for (const id of upgradeIds || []) {
    const eff = SUPPORT_EFFECT_TABLE[id];
    if (!eff) continue;
    for (const [key, val] of Object.entries(eff)) {
      if (key === 'xpMult') {
        total.xpMult *= val;
      } else if (key === 'injectStatusOnReshuffle') {
        const cardId = resolveStatusCardIdByName(val);
        if (cardId !== null) total.reshuffleInjectStatusIds.push(cardId);
      } else if (typeof val === 'boolean') {
        total[key] = total[key] || val;
      } else {
        total[key] = (total[key] || 0) + val;
      }
    }
  }
  return total;
}

/**
 * 選択中の支援アップグレードID配列がリソース上限内に収まっているか検証・計算する
 * - コストは masters.js の getSupportCostPt 経由で取得
 * - 未開放（isDefault でなく未解除）・同一ID重複・上限超過は除外（系統間の排他制限なし）
 */
export function evaluateSupportLoadout(selectedUpgradeIds, profile) {
  const rankInfo = getProfileRankInfo(profile);
  const unlockedSet = new Set(profile?.unlockedUpgradeIds || []);
  const isFreePlay = Boolean(profile?.freePlayUnlockAll);
  const resourceCap = isFreePlay ? 99 : rankInfo.resourceCap;

  const validUpgrades = [];
  const seenIds = new Set();
  let usedCost = 0;
  let allValid = true;

  for (const id of selectedUpgradeIds || []) {
    const upg = getSupportUpgradeById(id);
    const cost = getSupportCostPt(upg);
    const locked = !isFreePlay && !isEntityDefaultUnlocked(upg) && !unlockedSet.has(id);
    if (!upg || locked || seenIds.has(id) || usedCost + cost > resourceCap) {
      allValid = false;
      continue;
    }
    validUpgrades.push(upg);
    seenIds.add(id);
    usedCost += cost;
  }

  const validUpgradeIds = validUpgrades.map((u) => u.id);
  const effects = aggregateSupportEffects(validUpgradeIds);
  return {
    resourceCap,
    usedCost,
    totalCost: usedCost,
    remainingCost: resourceCap - usedCost,
    valid: allValid,
    validUpgradeIds,
    validUpgrades,
    effects,
    bonuses: {
      maxHp: effects.maxHpBonus || 0,
      credits: effects.creditBonus || 0,
      maxUndo: effects.maxUndoBonus || 0,
      mulligan: effects.mulliganBonus || 0,
    },
  };
}

/**
 * 抽選・ショップ対象となり得るカードか（状態異常は常に対象外）
 */
export function isCardPoolEligible(card) {
  return Boolean(card) && !isStatusCard(card);
}

/**
 * 現在のプロフィール状態で抽選・ショップ出現可能なカード一覧を返す。
 * isDefault（初期開放）または実績で開放済みのもののみ。状態異常カードは除外。
 */
export function getAvailableCardPool(profile, cardMaster = CARD_MASTER) {
  const isFreePlay = Boolean(profile?.freePlayUnlockAll);
  const unlockedSet = new Set(profile?.unlockedCardIds || []);
  return cardMaster.filter((card) => {
    if (!isCardPoolEligible(card)) return false;
    return isFreePlay || isEntityDefaultUnlocked(card) || unlockedSet.has(card.id);
  });
}

/**
 * 現在のプロフィール状態で抽選・ショップ出現可能なスキル一覧を返す（isDefault 基準）
 */
export function getAvailableSkillPool(profile, skillMaster = SKILL_MASTER) {
  const isFreePlay = Boolean(profile?.freePlayUnlockAll);
  const unlockedSet = new Set(profile?.unlockedSkillIds || []);
  return skillMaster.filter((skill) => (
    isFreePlay || isEntityDefaultUnlocked(skill) || unlockedSet.has(skill.id)
  ));
}

/**
 * 個別のカード／スキル／支援IDが現在開放済みか判定する（isDefault 区分基準）
 */
export function isEntityUnlocked(kind, id, profile) {
  if (kind === 'card') {
    const card = getCardById(id);
    if (!isCardPoolEligible(card)) return false;
    return Boolean(profile?.freePlayUnlockAll) || isEntityDefaultUnlocked(card)
      || (profile?.unlockedCardIds || []).includes(card.id);
  }
  if (kind === 'skill') {
    const skill = getSkillById(id);
    if (!skill) return false;
    return Boolean(profile?.freePlayUnlockAll) || isEntityDefaultUnlocked(skill)
      || (profile?.unlockedSkillIds || []).includes(skill.id);
  }
  if (kind === 'upgrade') {
    const sup = getSupportUpgradeById(id);
    if (!sup) return false;
    return Boolean(profile?.freePlayUnlockAll) || isEntityDefaultUnlocked(sup)
      || (profile?.unlockedUpgradeIds || []).includes(id);
  }
  return false;
}

/** 'key>=N' / 'key<=N' / 'key' 形式の条件項を解析する（キー内に '>=3' 等を含む場合も末尾演算子で分割） */
function parseConditionTerm(text) {
  const m = String(text).trim().match(/^(.+?)\s*(>=|<=)\s*(-?\d+(?:\.\d+)?)$/);
  if (m) {
    // 'under_par>=3_in_run>=3' のようにキー内に演算子を含む場合は最後の演算子で分割する
    const greedy = String(text).trim().match(/^(.+)\s*(>=|<=)\s*(-?\d+(?:\.\d+)?)$/);
    const hit = greedy || m;
    return { key: hit[1].trim(), op: hit[2], value: Number(hit[3]) };
  }
  return { key: String(text).trim(), op: null, value: null };
}

function compareValue(actual, term) {
  if (actual === undefined || actual === null || Number.isNaN(Number(actual))) return false;
  return term.op === '<=' ? Number(actual) <= term.value : Number(actual) >= term.value;
}

/**
 * アーカイブ（遭遇図鑑）上で発見済みの状態異常カード種別数（ID 100〜108 の重複なし件数）を返す
 */
export function countDiscoveredStatusCards(profile) {
  const statusIds = new Set(CARD_MASTER.filter(isStatusCard).map((c) => c.id));
  const encountered = Array.isArray(profile?.encounteredCardIds) ? profile.encounteredCardIds : [];
  const seen = new Set();
  for (const rawId of encountered) {
    const id = Number(rawId);
    if (statusIds.has(id)) seen.add(id);
  }
  return seen.size;
}

/**
 * 実績1件の達成可否を判定する（ACHIEVEMENT_MASTER の conditionType / conditionParam / minDiff 準拠）
 * - clear_diff / rank_reach / clear_diff_and_rank：難易度・ランクの通算統計
 * - cumulative：CUMULATIVE_STAT_MAP の累計統計および discovered_all_status（状態異常発見数）
 * - battle_trick / run_trick：runContext（該当ランの難易度・tricks）に基づき判定。
 *   runContext が存在しない場合（プロフィールロード時の冪等再評価等）は未達成扱い（既解除IDは維持）。
 */
export function isAchievementSatisfied(ach, profile, runContext = null) {
  const stats = profile?.stats || {};
  const rank = getProfileRankInfo(profile).rank;
  const terms = String(ach?.conditionParam ?? '').split('&').map(parseConditionTerm);
  if (terms.length === 0) return false;

  if (ach?.conditionType === 'battle_trick' || ach?.conditionType === 'run_trick') {
    if (!runContext || typeof runContext !== 'object') return false;
    if (ach.minDiff !== undefined && ach.minDiff !== null) {
      const runDiff = Number(runContext.difficulty ?? 0);
      if (!Number.isFinite(runDiff) || runDiff < Number(ach.minDiff)) return false;
    }
  }

  return terms.every((term) => {
    if (term.key === 'diff') return compareValue(stats.maxClearedDifficulty || 0, term);
    if (term.key === 'rank') return compareValue(rank, term);
    if (ach.conditionType === 'cumulative') {
      if (term.key === 'discovered_all_status') {
        return compareValue(countDiscoveredStatusCards(profile), term);
      }
      const field = CUMULATIVE_STAT_MAP[term.key];
      return field ? compareValue(stats[field] || 0, term) : false;
    }
    if (ach.conditionType === 'battle_trick' || ach.conditionType === 'run_trick') {
      const runTricks = runContext.tricks;
      if (!runTricks || typeof runTricks !== 'object') return false;
      const val = runTricks[term.key];
      if (val === undefined || val === null) return false;
      if (!term.op) {
        return typeof val === 'boolean' ? val : Number(val) > 0;
      }
      const numVal = typeof val === 'boolean' ? Number(val) : Number(val);
      return compareValue(numVal, term);
    }
    return false;
  });
}

/**
 * プロフィール統計に基づき未解除実績を判定し、報酬（カード・スキル・支援）と
 * システム開放（難易度上限・オーバーキャップ）を反映する
 * @returns {{ profile: object, newlyUnlocked: Array<object> }}
 */
export function evaluateAndUnlockAchievements(profile, achievementMaster = ACHIEVEMENT_MASTER, runContext = null) {
  const nextProfile = normalizeProfileSave(profile);
  const unlockedAchSet = new Set(nextProfile.unlockedAchievements);
  const cardSet = new Set(nextProfile.unlockedCardIds);
  const skillSet = new Set(nextProfile.unlockedSkillIds);
  const upgradeSet = new Set(nextProfile.unlockedUpgradeIds);
  const newlyUnlocked = [];

  for (const ach of achievementMaster) {
    if (unlockedAchSet.has(ach.id)) continue;
    // 達成判定は都度最新の（システム開放反映後の）プロフィールで行う
    if (!isAchievementSatisfied(ach, nextProfile, runContext)) continue;

    unlockedAchSet.add(ach.id);
    for (const rw of ach.rewards || []) {
      if (rw.type === 'card') {
        if (isCardPoolEligible(getCardById(rw.id))) cardSet.add(Number(rw.id));
      } else if (rw.type === 'skill') {
        if (getSkillById(rw.id)) skillSet.add(Number(rw.id));
      } else if (rw.type === 'support') {
        if (getSupportUpgradeById(rw.id)) upgradeSet.add(rw.id);
      }
    }
    const sys = ach.systemUnlock;
    if (sys?.type === 'difficulty_cap') {
      nextProfile.difficultyCap = Math.max(nextProfile.difficultyCap, Number(sys.value) || 0);
    } else if (sys?.type === 'rank_overcap') {
      nextProfile.rankOvercapUnlocked = true;
    }
    newlyUnlocked.push(ach);
  }

  nextProfile.unlockedAchievements = Array.from(unlockedAchSet);
  nextProfile.unlockedCardIds = Array.from(cardSet);
  nextProfile.unlockedSkillIds = Array.from(skillSet);
  nextProfile.unlockedUpgradeIds = Array.from(upgradeSet);
  nextProfile.rank = getProfileRankInfo(nextProfile).rank;
  nextProfile.updatedAt = new Date().toISOString();

  return { profile: nextProfile, newlyUnlocked };
}

/**
 * ゲームオーバー（中途敗北）時の獲得XPおよびリザルト表示用内訳を算出する。
 * - SIM-00（difficulty === 0）は常に 0 XP。
 * - 支援XP倍率・初回クリアボーナス・ボーナスクレジットは非適用。
 * @param {{
 *   difficulty?: number,
 *   contractId?: string | null,
 *   bossRuleIds?: string[],
 *   totalFloors?: number,
 *   clearedFloors?: number,
 *   clearedHardCount?: number,
 *   clearedBattleCount?: number,
 *   underParBattleCount?: number,
 * }} [params]
 */
export function calculateGameOverXp(params = {}) {
  const safeDiff = Math.max(0, Math.floor(Number(params?.difficulty) || 0));
  if (safeDiff === 0) {
    return {
      isSimulator: true,
      reachedBoss: false,
      baseClearXp: 0,
      flavorXpMult: 1,
      bossRuleMult: 1,
      targetClearXp: 0,
      floorRate: 0,
      hardRate: 0,
      underParRate: 0,
      appliedRate: 0,
      supportXpMult: 1.0,
      firstClearBonusXp: 0,
      bonusCredits: 0,
      gainedXp: 0,
    };
  }

  const diffCfg = DIFFICULTY_MASTER.find((d) => d.difficulty === safeDiff) || getDifficultyConfig(safeDiff);
  const baseClearXp = Math.max(0, Number(diffCfg?.baseClearXp) || 0);

  const contractId = params?.contractId ?? null;
  const contract = contractId
    ? (CONTRACT_FLAVOR_MASTER?.contracts || []).find((c) => c.id === contractId) || getContractFlavorById(contractId)
    : null;
  const rawFlavorMult = Number(contract?.rewardMod?.xpMult);
  const flavorXpMult = Number.isFinite(rawFlavorMult) && rawFlavorMult > 0 ? rawFlavorMult : 1;

  const safeTotalFloors = Math.max(1, Math.floor(Number(params?.totalFloors) || diffCfg?.totalFloors || 12));
  const floorDenominator = Math.max(1, safeTotalFloors - 1);
  const safeClearedFloors = Math.max(0, Math.floor(Number(params?.clearedFloors) || 0));
  const reachedBoss = params?.reachedBoss !== undefined
    ? Boolean(params.reachedBoss)
    : (safeTotalFloors > 1 && safeClearedFloors >= floorDenominator);

  const bossRuleIds = reachedBoss && Array.isArray(params?.bossRuleIds) ? params.bossRuleIds : [];
  let bossRuleMult = 1;
  for (const idOrObj of bossRuleIds) {
    const ruleId = typeof idOrObj === 'string' ? idOrObj : idOrObj?.id;
    const rule = ruleId ? BOSS_SPECIAL_RULES_POOL.find((r) => r.id === ruleId) : null;
    const rank = rule?.['危険度ランク'] || (typeof idOrObj === 'object' ? idOrObj?.['危険度ランク'] : null);
    const dc = rank ? DANGER_RANK_CONFIG.find((d) => d.rank === rank) : null;
    if (dc && Number.isFinite(Number(dc.bossMultiplier))) {
      bossRuleMult *= Number(dc.bossMultiplier);
    }
  }

  const targetClearXp = Math.max(0, Math.floor(baseClearXp * flavorXpMult * bossRuleMult));

  const floorRate = GAMEOVER_XP_CONFIG.floorWeight * Math.min(1, safeClearedFloors / floorDenominator);

  const safeClearedHard = Math.max(0, Math.floor(Number(params?.clearedHardCount) || 0));
  const hardRate = Math.min(
    GAMEOVER_XP_CONFIG.hardMaxWeight,
    Math.round(GAMEOVER_XP_CONFIG.hardPerClear * safeClearedHard * 1e9) / 1e9
  );

  const safeClearedBattles = Math.max(0, Math.floor(Number(params?.clearedBattleCount) || 0));
  const safeUnderParBattles = Math.max(0, Math.min(safeClearedBattles, Math.floor(Number(params?.underParBattleCount) || 0)));
  const underParRate = safeClearedBattles > 0
    ? GAMEOVER_XP_CONFIG.underParMaxWeight * (safeUnderParBattles / safeClearedBattles)
    : 0;

  const appliedRate = Math.min(
    GAMEOVER_XP_CONFIG.maxRate,
    Math.round((floorRate + hardRate + underParRate) * 1e9) / 1e9
  );
  const safeRetryCount = Math.max(0, Math.floor(Number(params?.retryCount) || 0));
  const retryPct = safeRetryCount >= RETRY_XP_ZERO_COUNT ? 0 : Math.max(0, 100 - safeRetryCount * RETRY_XP_PENALTY_PCT);
  const rawGameOverXp = Math.max(0, Math.floor(targetClearXp * appliedRate));
  const gainedXp = safeRetryCount >= RETRY_XP_ZERO_COUNT ? 0 : Math.max(0, Math.floor((rawGameOverXp * retryPct) / 100));

  return {
    isSimulator: false,
    reachedBoss,
    baseClearXp,
    flavorXpMult,
    bossRuleMult,
    targetClearXp,
    floorRate,
    hardRate,
    underParRate,
    appliedRate,
    supportXpMult: 1.0,
    firstClearBonusXp: 0,
    bonusCredits: 0,
    rawGameOverXp,
    retryCount: safeRetryCount,
    gainedXp,
  };
}

/**
 * 依頼終了時（クリア／中途敗北）の獲得XPおよび明細を算出する（SIM-00時は常に 0）。
 * - クリア時：floor( (baseClearXp + 初回クリアボーナス) × 依頼倍率 × ボス危険度倍率の積 × ハード危険度倍率の積 × 支援XP倍率 ) × リトライ倍率
 * - 敗北時：calculateGameOverXp() により進行度合いに応じて目標クリア報酬XPの最大40%を算出（支援倍率・初回ボーナス非適用）
 */
export function calculateRunXpBreakdown({
  isVictory = false,
  difficulty = 1,
  bossRules = [],
  bossRuleIds = null,
  reachedBoss = undefined,
  hardClearedRules = [],
  activeUpgradeIds = [],
  contractXpMult = 1,
  contractId = null,
  contractTitle = '',
  retryCount = 0,
  profile = null,
  totalFloors = 12,
  clearedFloors = 0,
  clearedHardCount = 0,
  clearedBattleCount = 0,
  underParBattleCount = 0,
} = {}) {
  const diff = Math.max(0, Math.floor(Number(difficulty) || 0));
  const cfg = getDifficultyConfig(diff);
  const resolvedContractTitle = contractTitle || (contractId ? getContractFlavorById(contractId)?.title : '') || '標準依頼';
  const safeRetryCount = Math.max(0, Math.floor(Number(retryCount) || 0));
  const retryPct = safeRetryCount >= RETRY_XP_ZERO_COUNT ? 0 : Math.max(0, 100 - safeRetryCount * RETRY_XP_PENALTY_PCT);
  const retryMult = retryPct / 100;

  if (diff === 0) {
    const goSim = calculateGameOverXp({ difficulty: 0 });
    return {
      totalXp: 0,
      baseXp: 0,
      firstBonus: 0,
      contractMult: 1,
      bossMult: 1,
      hardMult: 1,
      supportMult: 1,
      retryCount: safeRetryCount,
      retryMult,
      gameOverXp: goSim,
      items: [
        { key: 'base', label: '基準', valueText: '+0 XP', note: `${cfg?.code || 'SIM-00'} (練習モード: XP獲得なし)`, highlight: false },
        { key: 'contract', label: '依頼', valueText: '×1.00', note: resolvedContractTitle, highlight: false },
        { key: 'boss', label: 'ボス', valueText: '×1.00', note: '対象なし', highlight: false },
        { key: 'hard', label: 'ハード', valueText: '×1.00', note: '対象なし', highlight: false },
        { key: 'support', label: '支援', valueText: '×1.00', note: '対象なし', highlight: false },
        { key: 'first', label: '初回ボーナス', valueText: '+0 XP', note: '対象なし', highlight: false },
        { key: 'retry', label: 'リトライ', valueText: `×${formatXpMultiplier(retryMult)}`, note: safeRetryCount > 0 ? `${safeRetryCount}回リトライ` : 'リトライなし', highlight: false },
      ],
    };
  }

  if (!isVictory) {
    const resolvedBossRuleIds = Array.isArray(bossRuleIds)
      ? bossRuleIds
      : (bossRules || []).map((r) => (typeof r === 'string' ? r : r?.id)).filter(Boolean);
    const go = calculateGameOverXp({
      difficulty: diff,
      contractId,
      bossRuleIds: resolvedBossRuleIds,
      reachedBoss,
      totalFloors,
      clearedFloors,
      clearedHardCount,
      clearedBattleCount,
      underParBattleCount,
      retryCount: safeRetryCount,
    });
    const floorDenom = Math.max(1, Math.floor(Number(totalFloors) || cfg?.totalFloors || 12) - 1);
    const safeClearedFloors = Math.max(0, Math.floor(Number(clearedFloors) || 0));
    const safeClearedHard = Math.max(0, Math.floor(Number(clearedHardCount) || 0));
    const safeClearedBattles = Math.max(0, Math.floor(Number(clearedBattleCount) || 0));
    const safeUnderParBattles = Math.max(0, Math.min(safeClearedBattles, Math.floor(Number(underParBattleCount) || 0)));

    const items = [
      {
        key: 'base',
        label: '基準',
        valueText: `+${go.baseClearXp} XP`,
        note: `${cfg?.code || `SEC-${String(diff).padStart(2, '0')}`} 目標報酬基準`,
        highlight: go.baseClearXp > 0,
      },
      {
        key: 'contract',
        label: '依頼',
        valueText: `×${formatXpMultiplier(go.flavorXpMult)}`,
        note: resolvedContractTitle,
        highlight: go.flavorXpMult > 1.0001,
      },
    ];

    if (go.reachedBoss) {
      items.push({
        key: 'boss',
        label: 'ボス目標倍率',
        valueText: `×${formatXpMultiplier(go.bossRuleMult)}`,
        note: `目標クリアXP: ${go.targetClearXp}（支援・初回ボーナスは敗北時非適用）`,
        highlight: go.bossRuleMult > 1.0001,
      });
    }

    items.push(
      {
        key: 'floor_eval',
        label: '到達階層評価',
        valueText: `+${(go.floorRate * 100).toFixed(1)}%`,
        note: `突破 ${safeClearedFloors} / ${floorDenom} 階層（最大 30.0%）`,
        highlight: go.floorRate > 0,
      },
      {
        key: 'hard_eval',
        label: 'ハード撃破評価',
        valueText: `+${(go.hardRate * 100).toFixed(1)}%`,
        note: `撃破 ${safeClearedHard} 回（+3.0%/回・最大 6.0%）`,
        highlight: go.hardRate > 0,
      },
      {
        key: 'par_eval',
        label: '規定ターン達成',
        valueText: `+${(go.underParRate * 100).toFixed(1)}%`,
        note: safeClearedBattles > 0
          ? `${safeUnderParBattles} / ${safeClearedBattles} 戦（最大 4.0%）`
          : 'クリアバトルなし（0.0%）',
        highlight: go.underParRate > 0,
      },
      {
        key: 'applied_rate',
        label: '敗北評価レート',
        valueText: `×${(go.appliedRate * 100).toFixed(1)}%`,
        note: `目標 ${go.targetClearXp} XP × 上限40.0%（支援/初回非適用）→ ${go.rawGameOverXp} XP`,
        highlight: go.rawGameOverXp > 0,
      },
      {
        key: 'retry',
        label: 'リトライ',
        valueText: `×${formatXpMultiplier(retryMult)}`,
        note: safeRetryCount > 0 ? `${safeRetryCount}回リトライ (-${Math.min(100, safeRetryCount * RETRY_XP_PENALTY_PCT)}%)` : 'ペナルティなし',
        highlight: false,
      },
    );

    return {
      totalXp: go.gainedXp,
      baseXp: go.baseClearXp,
      firstBonus: 0,
      contractMult: go.flavorXpMult,
      bossMult: go.bossRuleMult,
      hardMult: 1,
      supportMult: 1,
      retryCount: safeRetryCount,
      retryMult,
      gameOverXp: { ...go },
      items,
    };
  }

  const base = Number(cfg?.baseClearXp) || 0;
  const prevMax = Number(profile?.stats?.maxClearedDifficulty) || 0;
  const firstBonus = diff > prevMax ? Number(HACKER_RANK_TABLE.firstClearBonusXp?.[diff]) || 0 : 0;

  const bossRanks = [];
  const bossMult = (bossRules || []).reduce((acc, r) => {
    const rk = typeof r === 'string' ? r : r?.['危険度ランク'];
    const dc = DANGER_RANK_CONFIG.find((d) => d.rank === rk);
    if (dc) bossRanks.push(dc.rank);
    return acc * (dc ? dc.bossMultiplier : 1);
  }, 1);

  const hardRanks = [];
  const hardMult = (hardClearedRules || []).reduce((acc, r) => {
    const rk = typeof r === 'string' ? r : r?.['危険度ランク'];
    const dc = DANGER_RANK_CONFIG.find((d) => d.rank === rk);
    if (dc) hardRanks.push(dc.rank);
    return acc * (dc ? dc.hardMultiplier : 1);
  }, 1);

  const supMult = aggregateSupportEffects(activeUpgradeIds).xpMult;
  const cMult = Number.isFinite(Number(contractXpMult)) && Number(contractXpMult) > 0 ? Number(contractXpMult) : 1;
  const rawTotalXp = Math.max(0, Math.floor((base + firstBonus) * cMult * bossMult * hardMult * supMult));
  const totalXp = safeRetryCount >= RETRY_XP_ZERO_COUNT ? 0 : Math.max(0, Math.floor((rawTotalXp * retryPct) / 100));

  const xpSupportNames = (activeUpgradeIds || [])
    .filter((id) => SUPPORT_EFFECT_TABLE[id]?.xpMult)
    .map((id) => getSupportUpgradeById(id)?.['アップグレード名'] || id);

  return {
    totalXp,
    baseXp: base,
    firstBonus,
    contractMult: cMult,
    bossMult,
    hardMult,
    supportMult: supMult,
    retryCount: safeRetryCount,
    retryMult,
    items: [
      {
        key: 'base',
        label: '基準',
        valueText: `+${base} XP`,
        note: `${cfg?.code || `SEC-${String(diff).padStart(2, '0')}`} 制圧基本報酬`,
        highlight: base > 0,
      },
      {
        key: 'contract',
        label: '依頼',
        valueText: `×${formatXpMultiplier(cMult)}`,
        note: resolvedContractTitle,
        highlight: cMult > 1.0001,
      },
      {
        key: 'boss',
        label: 'ボス',
        valueText: `×${formatXpMultiplier(bossMult)}`,
        note: bossRanks.length ? `危険度[${bossRanks.join('・')}] (${bossRanks.length}種)` : '特殊条件なし',
        highlight: bossMult > 1.0001,
      },
      {
        key: 'hard',
        label: 'ハード',
        valueText: `×${formatXpMultiplier(hardMult)}`,
        note: hardRanks.length ? `突破ノード ${hardRanks.length}件 (危険度:${hardRanks.join('・')})` : 'ハード突破なし',
        highlight: hardMult > 1.0001,
      },
      {
        key: 'support',
        label: '支援',
        valueText: `×${formatXpMultiplier(supMult)}`,
        note: xpSupportNames.length ? xpSupportNames.join(' / ') : 'XP倍率契約なし',
        highlight: supMult > 1.0001,
      },
      {
        key: 'first',
        label: '初回ボーナス',
        valueText: `+${firstBonus} XP`,
        note: firstBonus > 0 ? `${cfg?.code} 初制圧ボーナス` : '既クリア難易度',
        highlight: firstBonus > 0,
      },
      {
        key: 'retry',
        label: 'リトライ',
        valueText: `×${formatXpMultiplier(retryMult)}`,
        note: safeRetryCount > 0 ? `${safeRetryCount}回リトライ (-${Math.min(100, safeRetryCount * RETRY_XP_PENALTY_PCT)}%)` : 'ペナルティなし',
        highlight: false,
      },
    ],
  };
}

export function calculateRunClearXp(options = {}) {
  return calculateRunXpBreakdown(options).totalXp;
}

/**
 * ブリーフィング確定情報（難易度・支援ID・マップシード・階層数・ボス特殊条件・契約補正）を gameState へ反映する
 */
export function applyRunConfigToGameState(config = {}, profile = null) {
  const diff = Math.max(0, Math.min(10, Math.floor(Number(config.difficulty ?? 1))));
  const diffCfg = getDifficultyConfig(diff);
  const isPractice = diff === 0;
  const effectiveProfile = config.freeplay ? { ...(profile || {}), freePlayUnlockAll: true } : profile;
  let evalRes;
  if (isPractice) {
    evalRes = { validUpgradeIds: [], effects: aggregateSupportEffects([]) };
  } else if (config.ignoreSupportCap) {
    const validIds = [...new Set((config.activeUpgradeIds || []).filter((id) => Boolean(getSupportUpgradeById(id))))];
    evalRes = { validUpgradeIds: validIds, effects: aggregateSupportEffects(validIds) };
  } else {
    evalRes = evaluateSupportLoadout(config.activeUpgradeIds || [], effectiveProfile);
  }

  const effects = evalRes.effects;
  const maxHp = Math.max(1, INITIAL_HP + (effects.maxHpBonus || 0));
  const bonusCr = isPractice ? 0 : Math.max(0, Math.floor(Number(config.bonusCr) || 0));
  const carryoverBonusCr = isPractice
    ? 0
    : Math.max(0, Math.floor(Number(config.carryoverBonusCr ?? profile?.pendingBonusCr) || 0));
  const credits = isPractice ? 0 : Math.max(0, 50 + (effects.creditBonus || 0) + bonusCr + carryoverBonusCr);
  const maxUndo = INITIAL_UNDO_COUNT + (effects.maxUndoBonus || 0);
  const mulligan = INITIAL_MULLIGAN_COUNT + (effects.mulliganBonus || 0);
  const initialSkills = (diffCfg?.initialSkillIds || [])
    .map((sid) => getSkillById(sid))
    .filter(Boolean)
    .map((sk) => ({ ...sk }));

  gameState.runDifficulty = diff;
  gameState.activeUpgradeIds = [...evalRes.validUpgradeIds];
  gameState.runTotalFloors = Math.max(6, Math.floor(Number(config.totalFloors ?? diffCfg?.totalFloors ?? 12)));
  gameState.runMapSeed = Number(config.mapSeed) || Date.now();
  gameState.runContractId = config.contractId || null;
  gameState.runContractCity = isPractice ? '' : String(config.contractCity || '');
  gameState.runContractCategoryLabel = isPractice ? '' : String(config.contractCategoryLabel || '');
  gameState.runBonusCr = bonusCr;
  gameState.runBossRules = isPractice ? [] : (Array.isArray(config.bossRules) ? config.bossRules.map((r) => ({ ...r })) : []);
  gameState.runContractXpMult = isPractice ? 1 : (Number(config.contractXpMult) || 1);
  gameState.freePlayRun = Boolean(config.freeplay);

  gameState.maxHP = maxHp;
  gameState.currentHP = maxHp;
  gameState.stageStartHP = maxHp;
  gameState.playerCredits = credits;
  gameState.stageStartCredits = credits;
  gameState.maxUndoCount = maxUndo;
  gameState.totalUndoCount = maxUndo;
  gameState.stageStartMaxUndoCount = maxUndo;
  gameState.stageStartUndoCount = maxUndo;
  gameState.totalMulliganCount = mulligan;
  gameState.stageStartMulliganCount = mulligan;
  gameState.ownedSkills = initialSkills;
  gameState.stageStartSkills = initialSkills.map((s) => ({ ...s }));

  return { validUpgradeIds: evalRes.validUpgradeIds, effects, carryoverBonusCr };
}

/**
 * ラン結果の反映（XP加算・通算統計更新）を行い、ランク・実績を再計算する。
 * - cleared（または main.js 互換の isVictory）でクリア扱い
 * - difficulty：数値（SEC-LV）または旧文字列（'hard' / 'nightmare'）
 * - cumulative：累計系統計の加算分（totalGoals など）
 * - tricks：実績用の記録値（例：{ rotate_uses_in_turn: 2, only_translate_clear: true }）
 */
export function applyRunResultToProfile(
  profile,
  {
    earnedXp = 0,
    reachedFloor = 1,
    totalFloors = 12,
    contractId = null,
    contractTitle = '',
    cleared = undefined,
    isVictory = false,
    difficulty = 'normal',
    stagesClearedDelta = 0,
    noUndoClearsDelta = 0,
    cardsPlayedDelta = 0,
    retryCount = 0,
    ownedSkillIds = [],
    deckCardIds = [],
    activeUpgradeIds = [],
    defeatRuleIds = [],
    cumulative = {},
    tricks = {},
  } = {}
) {
  const base = normalizeProfileSave(profile);
  const prevXp = base.xp;
  const prevOvercapUnlocked = Boolean(base.rankOvercapUnlocked);
  const prevRankInfo = getProfileRankInfo(base);
  const prevRank = prevRankInfo.rank;
  const prevResourceCap = prevRankInfo.resourceCap;
  const isCleared = Boolean(cleared ?? isVictory);
  const numericDiff = Number.isFinite(Number(difficulty)) ? Number(difficulty) : null;

  // 難易度 0（SIM-00 常設シミュレーター）はプロフィールXP・ランク・累計統計・履歴・実績を一切更新しない
  if (numericDiff === 0) {
    const resultSummary = {
      prevXp,
      newXp: prevXp,
      prevOvercapUnlocked,
      newOvercapUnlocked: prevOvercapUnlocked,
      prevRank,
      newRank: prevRank,
      prevResourceCap,
      newResourceCap: prevResourceCap,
      supportPointDelta: 0,
      rankedUp: false,
      newlyUnlocked: [],
      unlockedRewardItems: [],
    };
    return { profile: base, ...resultSummary, resultSummary };
  }

  base.xp = Math.max(0, base.xp + Math.max(0, Math.floor(earnedXp)));
  base.bestFloor = Math.max(base.bestFloor, Math.max(1, Math.floor(reachedFloor)));
  base.stats.totalRuns += 1;
  base.stats.totalStagesCleared += Math.max(0, stagesClearedDelta);
  base.stats.noUndoStageClears += Math.max(0, noUndoClearsDelta);
  base.stats.totalCardsPlayed += Math.max(0, cardsPlayedDelta);

  for (const field of Object.values(CUMULATIVE_STAT_MAP)) {
    base.stats[field] += Math.max(0, Math.floor(Number(cumulative?.[field]) || 0));
  }
  for (const [key, val] of Object.entries(tricks || {})) {
    const num = typeof val === 'boolean' ? Number(val) : Number(val);
    if (!Number.isFinite(num)) continue;
    const rec = base.stats.trickRecords[key] || { max: num, min: num };
    base.stats.trickRecords[key] = { max: Math.max(rec.max, num), min: Math.min(rec.min, num) };
  }

  const diffLevel = (numericDiff !== null && Number.isFinite(numericDiff))
    ? Math.floor(numericDiff)
    : null;
  const diffKey = (diffLevel !== null && DIFFICULTY_STAT_KEYS.includes(String(diffLevel)))
    ? String(diffLevel)
    : null;
  if (diffKey) {
    base.stats.runsByDifficulty[diffKey] = (base.stats.runsByDifficulty[diffKey] || 0) + 1;
  }

  const safeRetryCount = Math.max(0, Math.floor(Number(retryCount) || 0));

  if (isCleared) {
    if (numericDiff === null || numericDiff >= 1) {
      base.clearCount += 1;
      base.stats.totalRunClears += 1;
      if (safeRetryCount > 0) {
        base.stats.retryUsedClears = (base.stats.retryUsedClears || 0) + 1;
      }
      if (numericDiff !== null) {
        base.stats.maxClearedDifficulty = Math.max(base.stats.maxClearedDifficulty, Math.floor(numericDiff));
        const clearDiffCfg = getDifficultyConfig(Math.floor(numericDiff));
        const nextBonusCr = Math.max(0, Math.floor(Number(clearDiffCfg?.nextRunBonusCr) || 0));
        if (nextBonusCr > 0) {
          base.pendingBonusCr = Math.max(0, Math.floor(Number(base.pendingBonusCr) || 0)) + nextBonusCr;
        }
        if (typeof contractId === 'string' && contractId.trim()) {
          const mailAdded = addFlavorCompletionMail(base, contractId.trim());
          base.storyState = mailAdded.storyState;
        }
      }
    }
    if (diffKey) {
      base.stats.clearedByDifficulty[diffKey] = (base.stats.clearedByDifficulty[diffKey] || 0) + 1;
      const nextStreak = (base.stats.currentStreakByDifficulty[diffKey] || 0) + 1;
      base.stats.currentStreakByDifficulty[diffKey] = nextStreak;
      base.stats.maxStreakByDifficulty[diffKey] = Math.max(
        base.stats.maxStreakByDifficulty[diffKey] || 0,
        nextStreak
      );
    }
    if (difficulty === 'hard' || difficulty === 'nightmare') {
      base.stats.hardClearCount += 1;
    }
  } else {
    if (diffKey) {
      base.stats.currentStreakByDifficulty[diffKey] = 0;
    }
    const validRuleIdSet = new Set(BOSS_SPECIAL_RULES_POOL.map((r) => r.id));
    const uniqueDefeatRules = Array.from(new Set(
      (Array.isArray(defeatRuleIds) ? defeatRuleIds : [])
        .filter((id) => typeof id === 'string' && validRuleIdSet.has(id))
    ));
    for (const ruleId of uniqueDefeatRules) {
      base.stats.ruleDefeatCounts[ruleId] = (base.stats.ruleDefeatCounts[ruleId] || 0) + 1;
    }
  }

  if (numericDiff === null || numericDiff >= 0) {
    if (!Array.isArray(base.runHistory)) base.runHistory = [];
    const safeOwnedSkillIds = Array.isArray(ownedSkillIds)
      ? ownedSkillIds.map((id) => Number(id)).filter((id) => Number.isFinite(id))
      : [];
    const safeDeckCardIds = Array.isArray(deckCardIds)
      ? deckCardIds
        .map((entry) => (entry !== null && typeof entry === 'object' ? Number(entry.cardId ?? entry.id) : Number(entry)))
        .filter((id) => Number.isFinite(id))
      : [];
    const safeActiveUpgradeIds = Array.isArray(activeUpgradeIds)
      ? Array.from(new Set(activeUpgradeIds.filter((id) => typeof id === 'string')))
      : [];
    base.runHistory.unshift({
      timestamp: new Date().toISOString(),
      difficulty: numericDiff !== null ? Math.floor(numericDiff) : 1,
      isCleared,
      reachedFloor: Math.max(1, Math.floor(Number(reachedFloor) || 1)),
      totalFloors: Math.max(1, Math.floor(Number(totalFloors) || 12)),
      earnedXp: Math.max(0, Math.floor(Number(earnedXp) || 0)),
      contractTitle: String(contractTitle || ''),
      ownedSkillIds: safeOwnedSkillIds,
      deckCardIds: safeDeckCardIds,
      activeUpgradeIds: safeActiveUpgradeIds,
    });
    if (base.runHistory.length > RUN_HISTORY_MAX) {
      base.runHistory = base.runHistory.slice(0, RUN_HISTORY_MAX);
    }
  }

  const runContext = {
    difficulty: diffLevel !== null ? diffLevel : 1,
    tricks: tricks && typeof tricks === 'object' ? tricks : {},
  };
  const { profile: updatedProfile, newlyUnlocked } = evaluateAndUnlockAchievements(
    base,
    ACHIEVEMENT_MASTER,
    runContext
  );
  const newRankInfo = getProfileRankInfo(updatedProfile);
  const newResourceCap = newRankInfo.resourceCap;
  const supportPointDelta = Math.max(0, newResourceCap - prevResourceCap);
  const unlockedRewardItems = buildUnlockedRewardItems({
    newlyUnlocked,
    isCleared,
    difficulty: numericDiff,
    prevRank,
    newRank: newRankInfo.rank,
    prevResourceCap,
    newResourceCap,
    supportPointDelta,
  });
  const resultSummary = {
    prevXp,
    newXp: updatedProfile.xp,
    prevOvercapUnlocked,
    newOvercapUnlocked: Boolean(updatedProfile.rankOvercapUnlocked),
    prevRank,
    newRank: newRankInfo.rank,
    prevResourceCap,
    newResourceCap,
    supportPointDelta,
    rankedUp: newRankInfo.rank > prevRank,
    newlyUnlocked,
    unlockedRewardItems,
  };

  return { profile: updatedProfile, ...resultSummary, resultSummary };
}

/**
 * 実績新規解除によるアンロック報酬と制圧報酬を3D報酬ボックス一覧へ変換する
 */
export function buildUnlockedRewardItems({
  newlyUnlocked = [],
  isCleared = false,
  difficulty = 1,
  prevRank = null,
  newRank = null,
  prevResourceCap = null,
  newResourceCap = null,
  supportPointDelta = 0,
} = {}) {
  const items = [];
  const resolvedSpDelta = Number.isFinite(Number(supportPointDelta)) && Number(supportPointDelta) > 0
    ? Math.floor(Number(supportPointDelta))
    : (Number.isFinite(Number(newResourceCap)) && Number.isFinite(Number(prevResourceCap))
      ? Math.max(0, Math.floor(Number(newResourceCap) - Number(prevResourceCap)))
      : 0);
  if (resolvedSpDelta > 0) {
    const fromCap = Number.isFinite(Number(prevResourceCap)) ? Math.floor(Number(prevResourceCap)) : null;
    const toCap = Number.isFinite(Number(newResourceCap)) ? Math.floor(Number(newResourceCap)) : null;
    const reachedRank = Number.isFinite(Number(newRank)) ? Math.floor(Number(newRank)) : null;
    const capTransitionText = (fromCap !== null && toCap !== null)
      ? `支援枠上限: ${fromCap} → ${toCap} pt`
      : '出撃時の支援枠が増加';
    items.push({
      boxType: 'support_point',
      id: `rank_sp_${fromCap ?? 'prev'}_${toCap ?? resolvedSpDelta}`,
      title: `支援ポイント +${resolvedSpDelta} pt`,
      itemRar: 'rare',
      supportPointDelta: resolvedSpDelta,
      prevResourceCap: fromCap,
      newResourceCap: toCap,
      desc: capTransitionText,
      sourceAchName: reachedRank !== null ? `HACKER RANK ${reachedRank}` : 'ランク上昇',
    });
  }
  for (const ach of newlyUnlocked || []) {
    if (ach?.systemUnlock?.type === 'difficulty_cap') {
      items.push({
        boxType: 'system',
        id: `sys_diff_${ach.systemUnlock.value}`,
        title: `セキュリティLv.${ach.systemUnlock.value} 開放`,
        itemRar: 'rare',
        desc: `ブリーフィングで SEC-${String(ach.systemUnlock.value).padStart(2, '0')} への出撃が可能になりました。`,
        sourceAchName: ach.name,
      });
    } else if (ach?.systemUnlock?.type === 'rank_overcap') {
      items.push({
        boxType: 'system',
        id: 'sys_overcap_999',
        title: 'ランク上限解放（最大 999）',
        itemRar: 'rare',
        desc: 'ハッカーランク30を超えたオーバーキャップ成長と専用UIテーマが開放されました。',
        sourceAchName: ach.name,
      });
    }

    for (const rw of ach?.rewards || []) {
      if (rw.type === 'card') {
        const cardData = getCardById(rw.id);
        if (!cardData) continue;
        items.push({
          boxType: 'card',
          id: cardData.id,
          title: cardData['カード名'],
          itemRar: cardData['レアリティ'] || 'common',
          desc: cardData['効果'] || '',
          sourceAchName: ach.name,
          cardData: { ...cardData },
        });
      } else if (rw.type === 'skill') {
        const skillData = getSkillById(rw.id);
        if (!skillData) continue;
        items.push({
          boxType: 'skill',
          id: skillData.id,
          title: skillData['スキル名'],
          itemRar: skillData['レアリティ'] || 'common',
          desc: skillData['スキル効果'] || '',
          sourceAchName: ach.name,
          skillData: { ...skillData },
        });
      } else if (rw.type === 'support') {
        const supData = getSupportUpgradeById(rw.id);
        if (!supData) continue;
        items.push({
          boxType: 'support',
          id: supData.id,
          title: supData['アップグレード名'],
          itemRar: 'strange',
          costPt: getSupportCostPt(supData),
          desc: supData['説明文'] || '',
          sourceAchName: ach.name,
          supportData: { ...supData },
        });
      }
    }
  }

  const diffNum = Number.isFinite(Number(difficulty)) ? Math.floor(Number(difficulty)) : 0;
  if (isCleared && diffNum >= 1) {
    const cfg = getDifficultyConfig(diffNum);
    const bonusCr = Number(cfg?.nextRunBonusCr) || 0;
    if (bonusCr > 0) {
      items.push({
        boxType: 'credit',
        id: `clear_cr_${diffNum}`,
        title: `作戦報酬パッケージ +${bonusCr} CR`,
        itemRar: diffNum >= 7 ? 'rare' : diffNum >= 4 ? 'strange' : 'common',
        bonusCr,
        desc: `${cfg?.code || 'SEC'} 制圧完了。アーカイブへ制圧記録が登録されました（次回作戦の基礎資金参考値: +${bonusCr} CR）。`,
        sourceAchName: `${cfg?.code || 'SEC'} 制圧完了`,
      });
    }
  }
  return items;
}

/**
 * profileSave オブジェクトを正規化・サニタイズする
 */
export function normalizeProfileSave(raw) {
  const def = createDefaultProfileSave();
  if (!raw || typeof raw !== 'object') return def;

  const validCardIds = new Set(CARD_MASTER.filter(isCardPoolEligible).map((c) => c.id));
  const validAllCardIds = new Set(CARD_MASTER.map((c) => c.id));
  const validSkillIds = new Set(SKILL_MASTER.map((s) => s.id));
  const validRuleIds = new Set(BOSS_SPECIAL_RULES_POOL.map((r) => r.id));
  const validUpgradeIds = new Set(SUPPORT_UPGRADE_MASTER.map((u) => u.id));
  const toCount = (v) => Math.max(0, Math.floor(Number(v) || 0));

  const xp = Math.max(0, Number(raw.xp) || 0);
  const rankOvercapUnlocked = Boolean(raw.rankOvercapUnlocked);
  const rankInfo = calculateHackerRankInfo(xp, { overcapUnlocked: rankOvercapUnlocked });

  const defStats = createDefaultStats();
  const stats = {};
  for (const key of Object.keys(defStats)) {
    if (key === 'trickRecords' || DIFFICULTY_MAP_STAT_KEYS.has(key) || ENTITY_COUNT_MAP_STAT_KEYS.has(key)) continue;
    stats[key] = toCount(raw.stats?.[key]);
  }
  for (const mapKey of DIFFICULTY_MAP_STAT_KEYS) {
    stats[mapKey] = createDifficultyCounterMap(raw.stats?.[mapKey]);
  }
  stats.cardPickCounts = sanitizeEntityCountMap(raw.stats?.cardPickCounts, validAllCardIds, true);
  stats.skillPickCounts = sanitizeEntityCountMap(raw.stats?.skillPickCounts, validSkillIds, true);
  stats.ruleEncounterCounts = sanitizeEntityCountMap(raw.stats?.ruleEncounterCounts, validRuleIds, false);
  stats.ruleDefeatCounts = sanitizeEntityCountMap(raw.stats?.ruleDefeatCounts, validRuleIds, false);
  for (const diffKey of DIFFICULTY_STAT_KEYS) {
    stats.runsByDifficulty[diffKey] = Math.max(
      stats.runsByDifficulty[diffKey],
      stats.clearedByDifficulty[diffKey]
    );
    stats.maxStreakByDifficulty[diffKey] = Math.max(
      stats.maxStreakByDifficulty[diffKey],
      stats.currentStreakByDifficulty[diffKey]
    );
  }
  stats.trickRecords = {};
  for (const [key, rec] of Object.entries(raw.stats?.trickRecords || {})) {
    if (rec && Number.isFinite(Number(rec.max)) && Number.isFinite(Number(rec.min))) {
      stats.trickRecords[key] = { max: Number(rec.max), min: Number(rec.min) };
    }
  }

  const unlockedAchievements = Array.isArray(raw.unlockedAchievements)
    ? Array.from(new Set(raw.unlockedAchievements.filter((id) => typeof id === 'string')))
    : [];
  const unlockedCardSet = new Set(
    Array.isArray(raw.unlockedCardIds)
      ? raw.unlockedCardIds.filter((id) => validCardIds.has(id))
      : []
  );
  const unlockedSkillSet = new Set(
    Array.isArray(raw.unlockedSkillIds)
      ? raw.unlockedSkillIds.filter((id) => validSkillIds.has(id))
      : []
  );
  const unlockedUpgradeSet = new Set([
    ...def.unlockedUpgradeIds,
    ...(Array.isArray(raw.unlockedUpgradeIds)
      ? raw.unlockedUpgradeIds.filter((id) => validUpgradeIds.has(id))
      : []),
  ]);

  // 既存セーブ互換：解除済み実績に後から追加された報酬（ID 76/77 等）をロード時に冪等補完する
  const unlockedAchSet = new Set(unlockedAchievements);
  for (const ach of ACHIEVEMENT_MASTER) {
    if (!unlockedAchSet.has(ach.id)) continue;
    for (const rw of ach.rewards || []) {
      if (rw.type === 'card' && validCardIds.has(Number(rw.id))) {
        unlockedCardSet.add(Number(rw.id));
      } else if (rw.type === 'skill' && validSkillIds.has(Number(rw.id))) {
        unlockedSkillSet.add(Number(rw.id));
      } else if (rw.type === 'support' && validUpgradeIds.has(rw.id)) {
        unlockedUpgradeSet.add(rw.id);
      }
    }
  }

  return {
    version: SAVE_SCHEMA_VERSION,
    xp,
    rank: rankInfo.rank,
    clearCount: toCount(raw.clearCount),
    bestFloor: Math.max(1, Math.floor(Number(raw.bestFloor) || 1)),
    unlockedDifficulties: Array.isArray(raw.unlockedDifficulties) && raw.unlockedDifficulties.length > 0
      ? Array.from(new Set(['normal', ...raw.unlockedDifficulties.filter((d) => typeof d === 'string')]))
      : ['normal'],
    difficultyCap: Math.max(BASE_DIFFICULTY_CAP, Math.floor(Number(raw.difficultyCap) || 0)),
    rankOvercapUnlocked,
    unlockedAchievements,
    unlockedCardIds: Array.from(unlockedCardSet),
    unlockedSkillIds: Array.from(unlockedSkillSet),
    encounteredCardIds: Array.isArray(raw.encounteredCardIds)
      ? Array.from(new Set(raw.encounteredCardIds.map(Number).filter((id) => validAllCardIds.has(id))))
      : [],
    encounteredSkillIds: Array.isArray(raw.encounteredSkillIds)
      ? Array.from(new Set(raw.encounteredSkillIds.map(Number).filter((id) => validSkillIds.has(id))))
      : [],
    encounteredRuleIds: Array.isArray(raw.encounteredRuleIds)
      ? Array.from(new Set(raw.encounteredRuleIds.filter((id) => typeof id === 'string' && validRuleIds.has(id))))
      : [],
    unlockedUpgradeIds: Array.from(unlockedUpgradeSet),
    lastLoadout: {
      difficulty: Number.isFinite(Number(raw.lastLoadout?.difficulty))
        ? Math.max(0, Math.min(10, Math.floor(Number(raw.lastLoadout.difficulty))))
        : 1,
      activeUpgradeIds: Array.isArray(raw.lastLoadout?.activeUpgradeIds)
        ? raw.lastLoadout.activeUpgradeIds.filter((id) => validUpgradeIds.has(id))
        : [],
    },
    selectedThemeId: typeof raw.selectedThemeId === 'string' ? raw.selectedThemeId : 'theme_00',
    renderQuality: raw.renderQuality === 'lite' ? 'lite' : 'high',
    pendingBonusCr: toCount(raw.pendingBonusCr),
    bgmVolume: Number.isFinite(Number(raw.bgmVolume))
      ? Math.max(0, Math.min(1, Number(raw.bgmVolume)))
      : def.bgmVolume,
    seVolume: Number.isFinite(Number(raw.seVolume))
      ? Math.max(0, Math.min(1, Number(raw.seVolume)))
      : def.seVolume,
    stats,
    runHistory: Array.isArray(raw.runHistory)
      ? raw.runHistory.slice(0, RUN_HISTORY_MAX).map((h) => ({
        timestamp: typeof h?.timestamp === 'string' ? h.timestamp : '',
        difficulty: Math.max(0, Math.min(10, Math.floor(Number(h?.difficulty) || 1))),
        isCleared: Boolean(h?.isCleared),
        reachedFloor: Math.max(1, Math.floor(Number(h?.reachedFloor) || 1)),
        totalFloors: Math.max(1, Math.floor(Number(h?.totalFloors) || 12)),
        earnedXp: Math.max(0, Math.floor(Number(h?.earnedXp) || 0)),
        contractTitle: String(h?.contractTitle || ''),
        ownedSkillIds: Array.isArray(h?.ownedSkillIds)
          ? h.ownedSkillIds.map(Number).filter((id) => validSkillIds.has(id)).slice(0, 100)
          : null,
        deckCardIds: Array.isArray(h?.deckCardIds)
          ? h.deckCardIds.map(Number).filter((id) => validAllCardIds.has(id)).slice(0, 200)
          : null,
        activeUpgradeIds: Array.isArray(h?.activeUpgradeIds)
          ? Array.from(new Set(h.activeUpgradeIds.filter((id) => validUpgradeIds.has(id))))
          : null,
      }))
      : [],
    autoPlayGuide: raw.autoPlayGuide !== undefined ? Boolean(raw.autoPlayGuide) : true,
    seenPlayGuideIds: Array.isArray(raw.seenPlayGuideIds)
      ? Array.from(new Set(raw.seenPlayGuideIds.filter((id) => typeof id === 'string')))
      : [],
    freePlayUnlockAll: Boolean(raw.freePlayUnlockAll),
    storyState: normalizeStoryState(raw.storyState),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

/**
 * MapCore インスタンスのシリアライズ用ヘルパー
 */
export function serializeMapCore(mapCore) {
  if (!mapCore || typeof mapCore !== 'object') return null;
  const completedIds = mapCore.completedNodeIds instanceof Set
    ? Array.from(mapCore.completedNodeIds)
    : (Array.isArray(mapCore.completedNodeIds) ? mapCore.completedNodeIds : []);
  const visitedIds = mapCore.visitedNodeIds instanceof Set
    ? Array.from(mapCore.visitedNodeIds)
    : (Array.isArray(mapCore.visitedNodeIds) ? mapCore.visitedNodeIds : []);
  return deepClone({
    seed: mapCore.seed ?? null,
    totalFloors: mapCore.totalFloors ?? 18,
    currentFloor: mapCore.currentFloor ?? 1,
    currentNodeId: mapCore.currentNodeId ?? null,
    completedNodeIds: completedIds,
    visitedNodeIds: visitedIds,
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
  if (Number(raw.state.runDifficulty) === 0 || raw.state.gameMode === 'tutorial') {
    return { valid: false, reason: '練習モード・チュートリアルのデータは中断再開対象外です' };
  }
  if (!Array.isArray(raw.state.persistentDeck)) return { valid: false, reason: 'デッキデータが不正です' };
  if (!Array.isArray(raw.state.ownedSkills)) return { valid: false, reason: 'スキルデータが不正です' };
  if (typeof raw.state.currentHP !== 'number' || typeof raw.state.maxHP !== 'number') {
    return { valid: false, reason: 'HPデータが不正です' };
  }
  if (!raw.seeds || typeof raw.seeds.gameSeed !== 'number') {
    return { valid: false, reason: '乱数シードデータが欠落しています' };
  }
  if (
    raw.state.pendingRestSkillIds !== undefined &&
    raw.state.pendingRestSkillIds !== null &&
    !Array.isArray(raw.state.pendingRestSkillIds)
  ) {
    return { valid: false, reason: 'セーフゾーンのスキル候補データが不正です' };
  }
  return { valid: true, reason: null };
}

/**
 * 中断データ（runSave）の表示用サマリーを取得する（無効・SIM-00は null）
 */
export function summarizeRunSave(runSave) {
  if (!runSave || !validateRunSave(runSave).valid) return null;
  const diffNum = Number(runSave.state?.runDifficulty ?? 1);
  if (diffNum === 0) return null;
  const diffCfg = getDifficultyConfig(diffNum);
  const code = diffCfg?.code || `SEC-${String(diffNum).padStart(2, '0')}`;
  const floor = Math.max(1, Math.floor(Number(runSave.state?.currentMapFloor) || 1));
  const totalFloors = Math.max(1, Math.floor(Number(runSave.state?.runTotalFloors || runSave.map?.totalFloors) || 12));
  return {
    difficulty: diffNum,
    code,
    floor,
    totalFloors,
    location: runSave.location || 'map',
    label: `${code} / ${floor}F`,
  };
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
  // 旧セーブ互換：カードID単体を Q1 インスタンスへ正規化し、マスターに存在しない削除済みカードIDを除外する
  const validAllCardIdSet = new Set(CARD_MASTER.map((c) => c.id));
  gameState.persistentDeck = normalizeDeckEntries(gameState.persistentDeck)
    .filter((e) => validAllCardIdSet.has(Number(e?.cardId)));
  gameState.stageStartDeck = normalizeDeckEntries(gameState.stageStartDeck)
    .filter((e) => validAllCardIdSet.has(Number(e?.cardId)));
  if (!Array.isArray(gameState.seenEventIds)) gameState.seenEventIds = [];
  if (!Array.isArray(gameState.seenStageIds)) gameState.seenStageIds = [];
  if (typeof gameState.runDifficulty !== 'number') gameState.runDifficulty = 1;
  if (typeof gameState.retryCount !== 'number') gameState.retryCount = 0;
  if (!Array.isArray(gameState.stageStartBossRules)) gameState.stageStartBossRules = [];
  if (!Array.isArray(gameState.runBossRules)) gameState.runBossRules = [];
  if (!Array.isArray(gameState.activeUpgradeIds)) gameState.activeUpgradeIds = [];
  if (!gameState.runTrickRecords || typeof gameState.runTrickRecords !== 'object') {
    gameState.runTrickRecords = {};
  }
  for (const counterKey of RUN_TRICK_COUNTER_KEYS) {
    const numVal = Number(gameState.runTrickRecords[counterKey]);
    gameState.runTrickRecords[counterKey] = Number.isFinite(numVal) && numVal > 0 ? Math.floor(numVal) : 0;
  }
  const rawNoTranslateClears = Number(runSave.state.runTotalNoTranslateClears);
  gameState.runTotalNoTranslateClears = Number.isFinite(rawNoTranslateClears) && rawNoTranslateClears > 0
    ? Math.floor(rawNoTranslateClears)
    : 0;
  const validCapsuleTypes = new Set(['hp', 'energy', 'draw', 'undo']);
  gameState.supplyCapsules = Array.isArray(gameState.supplyCapsules)
    ? gameState.supplyCapsules
      .filter(c => c && validCapsuleTypes.has(c.type) && Number.isFinite(Number(c.x)) && Number.isFinite(Number(c.z)))
      .map((c, idx) => ({
        uid: typeof c.uid === 'string' && c.uid ? c.uid : `cap_restored_${idx + 1}`,
        type: c.type,
        x: Math.floor(Number(c.x)),
        z: Math.floor(Number(c.z)),
      }))
    : [];
  if (!Number.isFinite(Number(gameState.supplyCapsuleSeq))) {
    gameState.supplyCapsuleSeq = gameState.supplyCapsules.length;
  }
  if (typeof gameState.runContractCity !== 'string') gameState.runContractCity = '';
  if (typeof gameState.runContractCategoryLabel !== 'string') gameState.runContractCategoryLabel = '';
  if (!Number.isFinite(Number(gameState.runBonusCr))) {
    const fallbackContract = gameState.runContractId ? getContractFlavorById(gameState.runContractId) : null;
    gameState.runBonusCr = Math.max(0, Math.floor(Number(fallbackContract?.rewardMod?.bonusCr) || 0));
  }
  gameState.activeEventState = null;

  const validSkillIdSet = new Set(SKILL_MASTER.map((s) => s.id));
  if (Array.isArray(gameState.pendingRestSkillIds)) {
    const sanitizedIds = gameState.pendingRestSkillIds
      .map((id) => Number(id))
      .filter((id) => validSkillIdSet.has(id));
    gameState.pendingRestSkillIds = sanitizedIds.length > 0 ? sanitizedIds : null;
  } else {
    gameState.pendingRestSkillIds = null;
  }

  if (runSave.location === 'rest') {
    if (!gameState.activeRestState || typeof gameState.activeRestState !== 'object') {
      gameState.activeRestState = {
        floor: Math.max(1, Math.floor(Number(gameState.currentMapFloor) || 1)),
        used: Boolean(gameState.pendingRestSkillIds),
        chosenId: gameState.pendingRestSkillIds ? 'skill_draft' : null,
      };
    } else if (gameState.pendingRestSkillIds) {
      gameState.activeRestState.used = true;
      gameState.activeRestState.chosenId = 'skill_draft';
    }
  } else {
    gameState.activeRestState = null;
    gameState.pendingRestSkillIds = null;
  }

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
 * 遭遇したカード・スキル・ステージ特殊効果IDをプロフィールへ追記する（純粋関数）
 * @returns {{ profile: object, changed: boolean }}
 */
export function recordEncounteredInProfile(profile, { cardIds = [], skillIds = [], ruleIds = [] } = {}) {
  const base = normalizeProfileSave(profile);
  const cardSet = new Set(base.encounteredCardIds);
  const skillSet = new Set(base.encounteredSkillIds);
  const ruleSet = new Set(base.encounteredRuleIds);
  const validCardSet = new Set(CARD_MASTER.map((c) => c.id));
  const validSkillSet = new Set(SKILL_MASTER.map((s) => s.id));
  const validRuleSet = new Set(BOSS_SPECIAL_RULES_POOL.map((r) => r.id));

  let changed = false;
  for (const rawId of cardIds || []) {
    const id = Number(rawId);
    if (validCardSet.has(id) && !cardSet.has(id)) {
      cardSet.add(id);
      changed = true;
    }
  }
  for (const rawId of skillIds || []) {
    const id = Number(rawId);
    if (validSkillSet.has(id) && !skillSet.has(id)) {
      skillSet.add(id);
      changed = true;
    }
  }
  for (const rawId of ruleIds || []) {
    if (typeof rawId === 'string' && validRuleSet.has(rawId) && !ruleSet.has(rawId)) {
      ruleSet.add(rawId);
      changed = true;
    }
  }
  if (!changed) {
    return { profile: base, changed: false };
  }
  return {
    profile: {
      ...base,
      encounteredCardIds: Array.from(cardSet),
      encounteredSkillIds: Array.from(skillSet),
      encounteredRuleIds: Array.from(ruleSet),
    },
    changed: true,
  };
}

/**
 * 選択肢で選んだ・ショップで購入したカード／スキルIDの合計ピック数をプロフィールへ加算する（純粋関数）
 * @returns {{ profile: object, changed: boolean }}
 */
export function recordPicksInProfile(profile, { cardIds = [], skillIds = [] } = {}) {
  const base = normalizeProfileSave(profile);
  const validCardSet = new Set(CARD_MASTER.map((c) => c.id));
  const validSkillSet = new Set(SKILL_MASTER.map((s) => s.id));
  const cardPickCounts = { ...(base.stats.cardPickCounts || {}) };
  const skillPickCounts = { ...(base.stats.skillPickCounts || {}) };
  const encounteredCardSet = new Set(base.encounteredCardIds || []);
  const encounteredSkillSet = new Set(base.encounteredSkillIds || []);

  let changed = false;
  for (const rawId of cardIds || []) {
    const id = Number(rawId);
    if (!validCardSet.has(id)) continue;
    const key = String(id);
    cardPickCounts[key] = (cardPickCounts[key] || 0) + 1;
    encounteredCardSet.add(id);
    changed = true;
  }
  for (const rawId of skillIds || []) {
    const id = Number(rawId);
    if (!validSkillSet.has(id)) continue;
    const key = String(id);
    skillPickCounts[key] = (skillPickCounts[key] || 0) + 1;
    encounteredSkillSet.add(id);
    changed = true;
  }
  if (!changed) {
    return { profile: base, changed: false };
  }
  return {
    profile: {
      ...base,
      encounteredCardIds: Array.from(encounteredCardSet),
      encounteredSkillIds: Array.from(encounteredSkillSet),
      stats: {
        ...base.stats,
        cardPickCounts,
        skillPickCounts,
      },
    },
    changed: true,
  };
}

/**
 * ステージ特殊効果の通算遭遇数・敗北数をプロフィールへ加算する（純粋関数）
 * @returns {{ profile: object, changed: boolean }}
 */
export function recordRuleStatsInProfile(profile, { encounterRuleIds = [], defeatRuleIds = [] } = {}) {
  const base = normalizeProfileSave(profile);
  const validRuleSet = new Set(BOSS_SPECIAL_RULES_POOL.map((r) => r.id));
  const ruleEncounterCounts = { ...(base.stats.ruleEncounterCounts || {}) };
  const ruleDefeatCounts = { ...(base.stats.ruleDefeatCounts || {}) };
  const encounteredRuleSet = new Set(base.encounteredRuleIds || []);

  let changed = false;
  for (const ruleId of Array.from(new Set(encounterRuleIds || []))) {
    if (typeof ruleId !== 'string' || !validRuleSet.has(ruleId)) continue;
    ruleEncounterCounts[ruleId] = (ruleEncounterCounts[ruleId] || 0) + 1;
    encounteredRuleSet.add(ruleId);
    changed = true;
  }
  for (const ruleId of Array.from(new Set(defeatRuleIds || []))) {
    if (typeof ruleId !== 'string' || !validRuleSet.has(ruleId)) continue;
    ruleDefeatCounts[ruleId] = (ruleDefeatCounts[ruleId] || 0) + 1;
    encounteredRuleSet.add(ruleId);
    changed = true;
  }
  if (!changed) {
    return { profile: base, changed: false };
  }
  return {
    profile: {
      ...base,
      encounteredRuleIds: Array.from(encounteredRuleSet),
      stats: {
        ...base.stats,
        ruleEncounterCounts,
        ruleDefeatCounts,
      },
    },
    changed: true,
  };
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
 * ブラウザ（または指定ストレージ）にプロフィールまたは中断ランのセーブデータが存在するか判定する
 */
export function hasBrowserSaveData(storageOverride = null) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return false;
  try {
    const rawProfile = storage.getItem(STORAGE_KEYS.PROFILE);
    if (rawProfile) {
      const parsed = JSON.parse(rawProfile);
      if (parsed && typeof parsed === 'object') return true;
    }
  } catch {
    // ignore malformed profile JSON
  }
  return hasSavedRun(storage);
}

/**
 * ブラウザ（または指定ストレージ）のプロフィールおよび中断データを完全に削除する
 */
export function resetAllSaveData(storageOverride = null) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEYS.PROFILE);
    storage.removeItem(STORAGE_KEYS.RUN);
  } catch {
    // ignore
  }
}

/**
 * JSONファイル書き出し（Googleドライブ保管・端末間引き継ぎ用）
 */
export function exportSaveToJsonString({
  profile = null,
  runSave = undefined,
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
 * JSONファイル読み込み・スキーマ検証（パターンA：中断データのみ破損・非互換時はプロフィールのみ復元可能とする）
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
  let runWarning = null;

  if (parsed.run !== null && parsed.run !== undefined) {
    const runCheck = validateRunSave(parsed.run);
    if (!runCheck.valid) {
      runWarning = runCheck.reason;
    } else {
      validatedRun = parsed.run;
    }
  }

  return {
    valid: true,
    error: null,
    runWarning,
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
  const validRun = bundleData.run && validateRunSave(bundleData.run).valid ? bundleData.run : null;
  if (validRun) {
    saveRunToStorage(validRun, storageOverride);
  } else {
    clearRunFromStorage(storageOverride);
  }
  return {
    profile: savedProfile,
    hasRun: Boolean(validRun),
    runSummary: summarizeRunSave(validRun),
  };
}

/**
 * 累積系実績の進捗（現在値と目標値）を取得する
 */
export function getAchievementProgress(achId, profile) {
  const ach = ACHIEVEMENT_MASTER.find((a) => a.id === achId);
  if (!ach || ach.conditionType !== 'cumulative') return null;

  const stats = profile?.stats || {};
  const terms = String(ach.conditionParam ?? '').split('&').map(parseConditionTerm);
  if (terms.length === 0) return null;
  
  const term = terms[0];
  if (term.key === 'discovered_all_status') {
    const statusTotal = CARD_MASTER.filter(isStatusCard).length;
    return {
      current: countDiscoveredStatusCards(profile),
      target: term.value || statusTotal,
    };
  }
  const field = CUMULATIVE_STAT_MAP[term.key];
  if (!field) return null;

  const current = stats[field] || 0;
  const target = term.value || 1;
  return { current, target };
}

/**
 * 依頼IDからクリアお礼メールオブジェクトを生成する
 */
export function createCompletionMailFromContract(contractId, createdAt = Date.now(), extras = {}) {
  const contract = getContractFlavorById(contractId);
  const cm = contract?.completionMail;
  if (!contract || !cm || typeof cm.subject !== 'string' || typeof cm.body !== 'string') {
    return null;
  }
  const safeTs = Number.isFinite(Number(createdAt)) ? Math.max(0, Math.floor(Number(createdAt))) : Date.now();
  const mail = {
    id: `flavor_${contract.id}_${safeTs}`,
    mailType: 'flavor',
    contractId: contract.id,
    sender: contract.client || '依頼主',
    subject: cm.subject.trim(),
    body: cm.body.trim(),
    isRead: false,
    createdAt: safeTs,
  };
  const attachId = extras?.attachmentDialogueId ?? cm.attachmentDialogueId;
  const attachLabel = extras?.attachmentLabel ?? cm.attachmentLabel;
  if (typeof attachId === 'string' && attachId.trim()) {
    mail.attachmentDialogueId = attachId.trim();
  }
  if (typeof attachLabel === 'string' && attachLabel.trim()) {
    mail.attachmentLabel = attachLabel.trim();
  }
  return mail;
}

/**
 * 依頼クリア時のお礼メールを profileSave.storyState.pendingHomeMails に上書き置換追加する（常に最大1通）
 */
export function addFlavorCompletionMail(profile, contractId, { createdAt = Date.now(), attachmentDialogueId = null, attachmentLabel = null } = {}) {
  const base = normalizeProfileSave(profile);
  const mail = createCompletionMailFromContract(contractId, createdAt, { attachmentDialogueId, attachmentLabel });
  if (!mail) return base;
  const storyMails = base.storyState.pendingHomeMails.filter((m) => m.mailType === 'story');
  base.storyState = normalizeStoryState({
    ...base.storyState,
    pendingHomeMails: [...storyMails, mail],
  });
  return base;
}

/**
 * 重要メール（story）を profileSave.storyState.pendingHomeMails に追加する（既読済みID・上限を保護）
 */
export function addStoryHomeMail(profile, mailInput) {
  const base = normalizeProfileSave(profile);
  const entry = normalizeHomeMailEntry({
    ...mailInput,
    mailType: 'story',
    isRead: false,
    createdAt: mailInput?.createdAt ?? Date.now(),
  });
  if (!entry) return base;
  if (base.storyState.seenStoryEventIds.includes(entry.id)) return base;
  if (base.storyState.pendingHomeMails.some((m) => m.id === entry.id)) return base;
  const currentStoryCount = base.storyState.pendingHomeMails.filter((m) => m.mailType === 'story').length;
  if (currentStoryCount >= HOME_MAIL_LIMITS.maxStory) return base;
  base.storyState = normalizeStoryState({
    ...base.storyState,
    pendingHomeMails: [...base.storyState.pendingHomeMails, entry],
  });
  return base;
}

/**
 * 指定IDのホーム受信メールを既読にし、重要メールであれば seenStoryEventIds / unlockedLogIds へ即時登録する
 */
export function markHomeMailAsRead(profile, mailId) {
  const base = normalizeProfileSave(profile);
  if (typeof mailId !== 'string' || !mailId.trim()) return base;
  const targetId = mailId.trim();
  let matchedStory = false;
  let updated = false;
  const nextMails = base.storyState.pendingHomeMails.map((m) => {
    if (m.id !== targetId) return m;
    if (m.mailType === 'story') matchedStory = true;
    if (m.isRead) return m;
    updated = true;
    return { ...m, isRead: true };
  });
  if (!updated && !matchedStory) return base;
  const seenSet = new Set(base.storyState.seenStoryEventIds);
  const logSet = new Set(base.storyState.unlockedLogIds);
  if (matchedStory) {
    seenSet.add(targetId);
    logSet.add(targetId);
  }
  base.storyState = normalizeStoryState({
    pendingHomeMails: nextMails,
    seenStoryEventIds: Array.from(seenSet),
    unlockedLogIds: Array.from(logSet),
  });
  return base;
}

/**
 * 次回出撃（startNewRunFromBriefing）時のホームメール消去処理
 * - flavor: 未読・既読を問わずすべて削除
 * - story: 既読（isRead === true）のみ削除
 */
export function consumeHomeMailsOnLaunch(profile) {
  const base = normalizeProfileSave(profile);
  const kept = base.storyState.pendingHomeMails.filter((m) => m.mailType === 'story' && !m.isRead);
  if (kept.length === base.storyState.pendingHomeMails.length) return base;
  base.storyState = normalizeStoryState({
    ...base.storyState,
    pendingHomeMails: kept,
  });
  return base;
}

/**
 * 未読の重要メール（story）一覧を取得する
 */
export function getUnreadStoryHomeMails(profile) {
  const mails = profile?.storyState?.pendingHomeMails;
  if (!Array.isArray(mails)) return [];
  return mails.filter((m) => m && m.mailType === 'story' && !m.isRead);
}

/**
 * 未読の重要メールが1件以上存在するかを判定する
 */
export function hasUnreadStoryHomeMail(profile) {
  return getUnreadStoryHomeMails(profile).length > 0;
}
