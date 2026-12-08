import {
  CARD_MASTER,
  INITIAL_DECK_RECIPE,
  STAGE_DATA,
  LAST_NODE_STAGE,
  BOSS_SPECIAL_RULES_POOL,
  DANGER_RANK_CONFIG,
  getCardById,
  getStageById,
  getDifficultyConfig,
} from './masters.js';
import { sRnd, shuffleArray } from './prng.js';
import {
  MAX_SKILLS,
  MAX_HAND_IN_TURN,
  PHASE,
  gameState,
  createDeckEntry,
  normalizeDeckEntries,
} from './state.js';

const M = Math;
const round = M.round;
const abs = M.abs;
const min = M.min;
const max = M.max;

let ruleHooks = {
  flashSkillHUD: () => {},
  updateSkillHUD: () => {},
  updateHPUI: () => {},
  updateMulliganUI: () => {},
  updateUndoUI: () => {},
  updateEnergyUI: () => {},
  updateTurnUI: () => {},
  updateDeckUI: () => {},
  updateCreditsUI: () => {},
  updateBossHUD: () => {},
  healHP: () => 0,
  damageHP: () => {},
  drawCard: () => null,
  addCardToHandWithCap: () => false,
  refreshAllHandCardVisuals: () => {},
  updateCardPositions: () => {},
  spawnLinkParticles: () => {},
  playLinkSound: () => {},
  playDestroySound: () => {},
  animateCardDestroy: () => {},
  extractCardData: (u) => ({ ...u }),
  onEncounter: () => {},
  onTempCardsInjected: () => {},
};

/**
 * 所持スキルの個数を返す（0 のとき偽）。真偽判定にもスタック数の算出にもそのまま使える。
 * 旧 hasSkill / countSkill は本関数（getSkillCount）へ統合済み。
 */
export const getSkillCount = (id) => gameState.ownedSkills.filter((s) => s.id === id).length;

/**
 * スキル5『プレディクション』が対象移動カードに対して有効か判定する
 * （ターン最初に使用する移動カード＝そのターンにまだ平行・回転・対称移動を使用していない場合のみ有効）
 */
export function isPredictionActiveForMoveCard(cardData) {
  if (!cardData || getSkillCount(5) <= 0) return false;
  const isMoveKind = ['平行移動', '回転移動', '対称移動'].includes(cardData['種類'])
    || ['translate', 'rotate', 'reflect'].includes(cardData.type);
  if (!isMoveKind) return false;
  return !gameState.usedTranslateThisTurn
    && !gameState.usedRotateThisTurn
    && !gameState.usedReflectThisTurn;
}

export function getEffectiveMaxEnergy() {
  const bonus = getSkillCount(17) + getSkillCount(18) + getSkillCount(19) + getSkillCount(20) + getSkillCount(21) + getSkillCount(22);
  return 3 + bonus;
}

export function getEffectiveMaxTurns(baseMaxTurns) {
  const stageData = getCurrentStageData();
  const resolvedBase = Number.isFinite(Number(baseMaxTurns))
    ? Number(baseMaxTurns)
    : Number(stageData?.maxTurns ?? STAGE_DATA[0]?.maxTurns ?? 5);
  const diffMod = Number(getDifficultyConfig(gameState.runDifficulty ?? 1)?.turnLimitMod || 0);
  const supMod = Array.isArray(gameState.activeUpgradeIds) && gameState.activeUpgradeIds.includes('sup_09') ? 1 : 0;
  const ruleMod = Array.isArray(gameState.bossActiveRules) && gameState.bossActiveRules.some(r => r.id === 'rule_16') ? -1 : 0;
  const skillDelta = getSkillCount(30) * 1 + getSkillCount(31) * 2 - getSkillCount(17) * 2;
  return max(1, resolvedBase + diffMod + supMod + ruleMod + skillDelta);
}

export function getEndTurnHandLimit() {
  const supBonus = Array.isArray(gameState.activeUpgradeIds) && gameState.activeUpgradeIds.includes('sup_25') ? 1 : 0;
  return min(MAX_HAND_IN_TURN, max(1, 5 - getSkillCount(21) + getSkillCount(52) + supBonus));
}

export function parseJpNumber(str, fallback = 3) {
  const match = (str || '').match(/[０-９0-9]+/);
  if (!match) return fallback;
  return parseInt(match[0].replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0)), 10);
}
export function parseCardAttributes(base) {
  const parsed = { ...base };
  if (base?.discardGuard) {
    parsed.discardGuard = { ...base.discardGuard };
  }
  const kind = parsed['種類'],
  name = parsed['カード名'] || '',
  eff = parsed['効果'] || '',
  costStr = parsed['コスト'] || '0';
  parsed.hasPierce = eff.includes('【貫通】');
  parsed.hasHeal = eff.includes('【回復】');
  parsed.hasDraw = eff.includes('【補充】');
  parsed.hasLink = eff.includes('【連携】');
  parsed.hasDestroy = /(?:【破壊】)+$/.test(eff.trim()) || Boolean(parsed.hasDestroy);
  parsed.hasRampage = eff.includes('【暴走】');
  parsed.isAllEnergy = costStr === '全エナジー';
  parsed.isUnplayable = Boolean(parsed.unplayable) || costStr === '-';
  parsed.baseCost = (parsed.isAllEnergy || parsed.isUnplayable) ? null : (parseInt(costStr, 10) || 0);
  parsed.costDiscount = parsed.costDiscount || 0;
  if (kind === '平行移動') {
    parsed.type = 'translate';
    if (!parsed.dirMode) {
      if (name.includes('←→')) parsed.dirMode = 'horizontal';
      else if (name.includes('↑↓') || name.includes('↓↑')) parsed.dirMode = 'vertical';
      else parsed.dirMode = 'any';
    }
    if (parsed.id === 23 || name.includes('≦X') || name.includes('<=X')) {
      parsed.distMode = 'x_max';
      parsed.limit = null;
    } else if (name.includes('≦') || name.includes('<=')) {
      parsed.distMode = parsed.distMode || 'lte';
      parsed.limit = parsed.limit ?? parseJpNumber(name, 3);
    } else {
      parsed.distMode = parsed.distMode || 'exact';
      parsed.limit = parsed.limit ?? parseJpNumber(name, 3);
    }
  } else if (kind === '回転移動') {
    parsed.type = 'rotate';
    parsed.angle = parsed.angle ?? ((name.includes('180') || name.includes('１８０')) ? 180 : 90);
  } else if (kind === '対称移動') {
    parsed.type = 'reflect';
    if (!parsed.axisType) {
      if (/[―ー－-]/.test(name)) parsed.axisType = '-';
      else if (/[｜|]/.test(name)) parsed.axisType = '|';
      else if (/[／/]/.test(name)) parsed.axisType = '/';
      else if (/[＼\\]/.test(name)) parsed.axisType = '\\';
      else parsed.axisType = '|';
    }
  } else if (kind === '状態異常') {
    parsed.type = 'status';
  } else {
    parsed.type = 'special';
    parsed.specialType = parsed.id === 60 ? 'teleport' : 'other';
  }
  return parsed;
}

export const getCardMasterById = id => CARD_MASTER.find(c => c.id === id) || (console.warn('Unknown cardId:', id), CARD_MASTER[0]);

export function createCardInstance(cardId, uidSuffix = '', entry = null) {
  const resolvedId = entry?.cardId ?? cardId;
  const base = getCardMasterById(resolvedId);
  const parsed = parseCardAttributes(base);
  parsed.cardId = resolvedId;
  parsed.uid = entry?.uid || `card_${resolvedId}_${uidSuffix}_${M.floor(sRnd() * 1e6)}`;
  parsed.temporary = Boolean(entry?.temporary);
  parsed.tempKeywords = Array.isArray(entry?.tempKeywords) ? [...entry.tempKeywords] : [];
  if (parsed.tempKeywords.includes('破壊') || parsed.tempKeywords.includes('【破壊】')) parsed.hasDestroy = true;
  if (parsed.tempKeywords.includes('暴走') || parsed.tempKeywords.includes('【暴走】')) parsed.hasRampage = true;
  parsed.costDiscount = 0;
  return parsed;
}

export function getInefficiencyCount() {
  return gameState.handCards.filter(c => c.userData.id === 102).length;
}

export function isZeroCostSkillActiveFor(cardData) {
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー' || cardData.isUnplayable || cardData['コスト'] === '-') return false;
  if (getSkillCount(34) && gameState.cardsPlayedThisTurn === 3) return true;
  const turnNum = gameState.currentTurn;
  const kind = cardData['種類'];
  if (turnNum === 1) {
    if (getSkillCount(42) && kind === '平行移動' && !gameState.usedTranslateTurn1) return true;
    if (getSkillCount(43) && kind === '回転移動' && !gameState.usedRotateTurn1) return true;
    if (getSkillCount(44) && kind === '対称移動' && !gameState.usedReflectTurn1) return true;
  }
  return false;
}

export function getPreZeroCost(cardData) {
  if (cardData.isUnplayable || cardData['コスト'] === '-') return null;
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return gameState.currentEnergy;
  const turnNum = gameState.currentTurn;
  const kind = cardData['種類'];
  const base = cardData.baseCost !== undefined && cardData.baseCost !== null ? cardData.baseCost : (parseInt(cardData['コスト'], 10) || 0);
  let discount = cardData.costDiscount || 0;
  if (turnNum === 1 && kind === '特殊' && !gameState.usedSpecialTurn1) {
    discount += getSkillCount(33);
  }
  if (gameState.swingByCharges > 0 && (kind === '平行移動' || kind === '対称移動')) {
    discount += gameState.swingByCharges;
  }
  const penalty = cardData.id !== 102 ? getInefficiencyCount() : 0;
  return max(0, base - discount + penalty);
}

export function getEffectiveCost(cardData) {
  if (cardData.isUnplayable || cardData['コスト'] === '-') return null;
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return gameState.currentEnergy;
  const afterAddSub = getPreZeroCost(cardData);
  if (isZeroCostSkillActiveFor(cardData)) return 0;
  return afterAddSub;
}

export function bindBattleRuleHooks(hooks) {
  Object.assign(ruleHooks, hooks);
}

export const SKILL_STAT_MODS = {
  13: { hp: 1 },
  14: { hp: 3 },
  15: { hp: 5 },
  17: { energy: 1, turn: true },
  18: { energy: 1 },
  19: { energy: 1 },
  20: { hp: -3, energy: 1 },
  21: { energy: 1 },
  22: { energy: 1 },
  25: { mulligan: 3 },
  27: { undo: 1 },
  28: { undo: 2 },
  30: { turn: true },
  31: { turn: true },
};

export function resetTurnSkillFlags() {
  gameState.cardsPlayedThisTurn = 0;
  gameState.energyUsedThisTurn = false;
  gameState.usedTranslateThisTurn = false;
  gameState.usedRotateThisTurn = false;
  gameState.usedReflectThisTurn = false;
  gameState.usedMirrorDrawThisTurn = false;
  gameState.usedTrinityThisTurn = false;
  ruleHooks.updateSkillHUD();
}

export function resetStageSkillFlags() {
  resetTurnSkillFlags();
  gameState.usedSpecialTurn1 = false;
  gameState.usedTranslateTurn1 = false;
  gameState.usedRotateTurn1 = false;
  gameState.usedReflectTurn1 = false;
  gameState.swingByCharges = 0;
  gameState.usedBackupPowerInStage = false;
  gameState.stageCardsPlayedCount = 0;
  gameState.bossNoGoalStreak = 0;
  gameState.stageTempCardSeq = 0;
  gameState.activeObstacleSpecs = [];
}

export function syncSkillStatSideEffects(id, isGain) {
  const mod = SKILL_STAT_MODS[id];
  if (mod) {
    if (mod.hp) {
      const d = isGain ? mod.hp : -mod.hp;
      gameState.maxHP = max(1, gameState.maxHP + d);
      gameState.currentHP =
        d > 0 && isGain ? gameState.currentHP + d : min(gameState.currentHP, gameState.maxHP);
      ruleHooks.updateHPUI(d > 0 && isGain ? 'heal' : undefined);
    }
    if (mod.mulligan && isGain) {
      gameState.totalMulliganCount += mod.mulligan;
      ruleHooks.updateMulliganUI();
    }
    if (mod.undo) {
      const d = isGain ? mod.undo : -mod.undo;
      gameState.maxUndoCount = max(1, gameState.maxUndoCount + d);
      gameState.totalUndoCount = isGain
        ? gameState.totalUndoCount + d
        : min(gameState.totalUndoCount, gameState.maxUndoCount);
      ruleHooks.updateUndoUI();
    }
    if (mod.energy) {
      gameState.currentEnergy = isGain
        ? gameState.currentEnergy + mod.energy
        : min(gameState.currentEnergy, getEffectiveMaxEnergy());
      ruleHooks.updateEnergyUI();
    }
    if (mod.turn && gameState.currentPhase !== PHASE.TITLE && !gameState.isTutorialMode) {
      ruleHooks.updateTurnUI();
    }
  }
  ruleHooks.updateSkillHUD();
  ruleHooks.refreshAllHandCardVisuals();
}

export const applySkillImmediateOnGain = (skill) => syncSkillStatSideEffects(skill.id, true);
export const revertSkillOnLoss = (skill) => syncSkillStatSideEffects(skill.id, false);

export function getEffectiveTranslateLimit(cardData) {
  if (cardData.isAllEnergy || cardData.distMode === 'x_max') {
    if (gameState.isTutorialMode) return getEffectiveMaxEnergy() * 3;
    return gameState.currentEnergy * 3;
  }
  return cardData.limit || 0;
}

export function isValidTranslateVector(cardData, vec) {
  if (!vec) return false;
  const dx = round(vec.x);
  const dz = round(vec.z);
  const dist = abs(dx) + abs(dz);
  const limit = getEffectiveTranslateLimit(cardData);
  if (cardData.isAllEnergy && limit <= 0) return false;
  if (cardData.dirMode === 'horizontal') return dz === 0 && abs(dx) === limit;
  if (cardData.dirMode === 'vertical') return dx === 0 && abs(dz) === limit;
  if (cardData.distMode === 'lte' || cardData.distMode === 'x_max') return dist >= 1 && dist <= limit;
  return dist === limit;
}

export function canPlayCardNow(cardData) {
  if (!cardData || cardData.isUnplayable || cardData.unplayable || cardData['コスト'] === '-') {
    return false;
  }
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') {
    if (gameState.isTutorialMode) return true;
    return gameState.currentEnergy >= 1;
  }
  if (gameState.isTutorialMode) return true;
  return gameState.currentEnergy >= getEffectiveCost(cardData);
}

export function canPlayAnyHandCard() {
  return gameState.handCards.some((c) => canPlayCardNow(c.userData));
}

/**
 * マスター基準のベースコストと現在の有効コストを比較し、カード描画時のコスト状態と配色を返す
 */
export function getCardCostDisplayState(cardData, useEffectiveCost = true) {
  if (!cardData) {
    return { baseCost: null, effectiveCost: null, state: 'normal', fontColor: '#e0ffff', ringColor: null };
  }
  const isUnplayable = Boolean(cardData.isUnplayable || cardData.unplayable) || cardData['コスト'] === '-';
  const isAllEnergy = Boolean(cardData.isAllEnergy) || cardData['コスト'] === '全エナジー';
  if (isUnplayable || isAllEnergy) {
    return { baseCost: null, effectiveCost: null, state: 'normal', fontColor: '#e0ffff', ringColor: null };
  }
  const master = getCardById(cardData.cardId ?? cardData.id);
  const rawBaseCost = master && master['コスト'] !== undefined
    ? master['コスト']
    : (cardData.baseCost !== undefined && cardData.baseCost !== null ? cardData.baseCost : cardData['コスト']);
  const baseCost = Number.isFinite(Number(rawBaseCost)) ? Number(rawBaseCost) : (parseInt(rawBaseCost, 10) || 0);
  const effectiveCost = useEffectiveCost ? getEffectiveCost(cardData) : baseCost;
  if (effectiveCost !== null && effectiveCost < baseCost) {
    return { baseCost, effectiveCost, state: 'discounted', fontColor: '#00ff66', ringColor: '#00ff66' };
  }
  if (effectiveCost !== null && effectiveCost > baseCost) {
    return { baseCost, effectiveCost, state: 'increased', fontColor: '#ff3b3b', ringColor: '#ff3b3b' };
  }
  return { baseCost, effectiveCost, state: 'normal', fontColor: '#e0ffff', ringColor: null };
}

export function buildInitialDeckIds() {
  const ids = [];
  INITIAL_DECK_RECIPE.forEach(({ cardId, count }) => {
    for (let i = 0; i < count; i++) ids.push(cardId);
  });
  return ids;
}

/** 初期デッキを Q1 インスタンス配列（{ uid, cardId, temporary, tempKeywords }）として生成する */
export function buildInitialDeck() {
  return buildInitialDeckIds().map((id) => createDeckEntry(id, false));
}

export function initDeck() {
  gameState.drawPile = [];
  gameState.discardPile = [];
  if (!gameState.persistentDeck.length) {
    gameState.persistentDeck = buildInitialDeck();
  }
  // 旧形式（カードID単体）が混在していても Q1 インスタンスへ正規化する
  gameState.persistentDeck = normalizeDeckEntries(gameState.persistentDeck);
  // STAGE_LOCAL_DEEP_COPY：バトル用インスタンスは永続エントリと参照を共有しない
  let seq = 0;
  gameState.persistentDeck.forEach((entry) => {
    gameState.drawPile.push(createCardInstance(entry.cardId, ++seq, entry));
  });
  shuffleArray(gameState.drawPile);
  ruleHooks.updateDeckUI();
}

/**
 * ステージ開始時の特殊条件を一元的に割り当てる（ラストノード＝ボス／ハード／ノーマル共通）。
 * - ボス（ラストノード）: 難易度の bossRuleCount 個を抽選（難易度0は0個）
 * - ハード: 1個を抽選
 * - その他: 特殊条件なし
 * リトライ時は既存の抽選結果を維持する（ボスのみ、未抽選の場合は抽選する）。
 * @param {{ isBoss: boolean, nodeType?: string, isRetry?: boolean }} opts
 * @returns {Array} 適用された特殊条件
 */
export function assignStageSpecialRules({ isBoss, nodeType, isRetry = false }) {
  const current = Array.isArray(gameState.bossActiveRules) ? gameState.bossActiveRules : [];
  if (isBoss) {
    if ((gameState.runDifficulty ?? 1) === 0) {
      gameState.bossActiveRules = [];
      return gameState.bossActiveRules;
    }
    if (isRetry && current.length > 0) return current;
    if (Array.isArray(gameState.runBossRules) && gameState.runBossRules.length > 0) {
      gameState.bossActiveRules = gameState.runBossRules.map((r) => ({ ...r }));
      return gameState.bossActiveRules;
    }
    gameState.bossActiveRules = pickBossSpecialRules(undefined, 'boss');
  } else if (nodeType === 'hard') {
    if ((gameState.runDifficulty ?? 1) === 0) {
      gameState.bossActiveRules = [];
      return gameState.bossActiveRules;
    }
    if (!isRetry) gameState.bossActiveRules = pickBossSpecialRules(undefined, 'hard');
  } else if (!isRetry) {
    gameState.bossActiveRules = [];
  }
  return gameState.bossActiveRules;
}

/**
 * ハード・ボス戦に適用されている特殊条件IDの有無を共通判定する
 */
export function hasActiveStageRule(id) {
  const rules = gameState.bossActiveRules;
  return Array.isArray(rules) && rules.some((r) => r && r.id === id);
}

export const hasBossRule = hasActiveStageRule;

/**
 * 現在のステージID（gameState.currentStageIdx）を STAGE_DATA から ID 検索で取得する（[P1-10]）。
 * ボス戦時は LAST_NODE_STAGE・DIFFICULTY_MASTER・初期/補充ステージパーツをマージして返す。
 */
export function getCurrentStageData() {
  const stageId = gameState.currentStageIdx;
  const diffCfg = getDifficultyConfig(gameState.runDifficulty ?? 1);
  let entry = stageId === LAST_NODE_STAGE.id ? null : getStageById(stageId);
  if (!entry && typeof stageId === 'number' && stageId >= 0 && stageId < STAGE_DATA.length) {
    entry = STAGE_DATA[stageId];
  }
  if (!entry) entry = STAGE_DATA[0];

  const isBoss = gameState.isBossStage || stageId === LAST_NODE_STAGE.id || entry?.nodeType === 'boss';
  if (isBoss) {
    let bossEntry = entry?.nodeType === 'boss'
      ? entry
      : STAGE_DATA.find((s) => s.nodeType === 'boss' && s.tier === diffCfg.stagePoolTier);
    if (!bossEntry) {
      bossEntry = getStageById(901) || STAGE_DATA.find((s) => s.nodeType === 'boss') || {};
    }
    const initialShapes = (bossEntry.initialStageIds || []).flatMap((pid) => getStageById(pid)?.shapes || []);
    const spawnPoolShapes = (bossEntry.spawnPoolStageIds || []).flatMap((pid) => getStageById(pid)?.shapes || []);
    const hpBonus = (hasActiveStageRule('rule_31') ? 2 : 0) + (hasActiveStageRule('rule_32') ? 4 : 0);
    const spawnIntervalTurns = hasActiveStageRule('rule_19')
      ? 1
      : hasActiveStageRule('rule_18')
        ? 2
        : (LAST_NODE_STAGE.spawnIntervalTurns ?? 3);
    const bossBaseHp = diffCfg.bossBaseHp ?? 7;
    return {
      ...LAST_NODE_STAGE,
      ...bossEntry,
      isBoss: true,
      bossRuleCount: diffCfg.bossRuleCount ?? 1,
      bossBaseHp,
      bossMaxHP: bossBaseHp + hpBonus,
      spawnIntervalTurns,
      initialShapes,
      spawnPoolShapes,
    };
  }
  return entry;
}

export function pickBossSpecialRules(count, targetType = 'boss') {
  const diff = gameState.runDifficulty ?? 1;
  const diffCfg = getDifficultyConfig(diff);
  const resolvedCount = count !== undefined
    ? count
    : (targetType === 'hard' ? (diff >= 1 ? 1 : 0) : (diffCfg.bossRuleCount ?? 1));
  if (resolvedCount <= 0) return [];

  const allowedTargets = targetType === 'hard' ? ['ハードのみ', '両方'] : ['ボスのみ', '両方'];
  const minDiff = max(1, diff);
  const eligible = BOSS_SPECIAL_RULES_POOL.filter(
    (r) => allowedTargets.includes(r['適用対象']) && (r['適用難易度下限'] ?? 1) <= minDiff
  );
  const weights = diffCfg.dangerWeights || {};
  const pool = [...eligible];
  const picked = [];
  const usedGroups = new Set();

  while (picked.length < resolvedCount && pool.length > 0) {
    const candidates = pool.filter((r) => !r['排他グループID'] || !usedGroups.has(r['排他グループID']));
    if (!candidates.length) break;
    const weighted = candidates.map((r) => ({
      rule: r,
      w: Math.max(1, Number(weights[r['危険度ランク']] ?? 10)),
    }));
    const totalW = weighted.reduce((acc, x) => acc + x.w, 0);
    let roll = sRnd() * totalW;
    let chosen = weighted[weighted.length - 1].rule;
    for (const item of weighted) {
      roll -= item.w;
      if (roll <= 0) {
        chosen = item.rule;
        break;
      }
    }
    if (chosen['排他グループID']) usedGroups.add(chosen['排他グループID']);
    const idxInPool = pool.indexOf(chosen);
    if (idxInPool >= 0) pool.splice(idxInPool, 1);
    picked.push({
      ...chosen,
      name: chosen['ルール名'] || chosen.name,
      desc: chosen['説明文'] || chosen.desc,
    });
  }
  return picked;
}

/**
 * マップノードの階層・種別・難易度に応じたステージIDを STAGE_DATA から抽選し、seenStageIds に記録する
 */
export function selectStageIdForNode(node, totalFloors = 18) {
  const nodeType = node?.type || 'normal';
  const floor = node?.floor || 1;
  const ratio = floor / max(1, totalFloors);
  const band = ratio <= 1 / 3 ? 'early' : ratio <= 2 / 3 ? 'mid' : 'late';
  const diffCfg = getDifficultyConfig(gameState.runDifficulty ?? 1);
  const tier = diffCfg?.stagePoolTier || (ratio <= 0.25 ? 'tier_1' : ratio <= 0.5 ? 'tier_2' : ratio <= 0.75 ? 'tier_3' : 'tier_4');
  const tierRank = { tier_1: 1, tier_2: 2, tier_3: 3, tier_4: 4 };
  const targetRank = tierRank[tier] || 1;
  const seen = new Set(gameState.seenStageIds || []);

  const typePool = STAGE_DATA.filter((s) => s.nodeType === nodeType);
  const firstFloorAllowedBands = floor === 1 && nodeType === 'normal' && Array.isArray(diffCfg?.firstFloorDistanceBands)
    ? new Set(diffCfg.firstFloorDistanceBands)
    : null;
  const bandFilter = (s) => !firstFloorAllowedBands || (s.shapes || []).every((sh) => firstFloorAllowedBands.has(sh.distanceBand));

  const stageGroups = [
    ...(floor === 1 && nodeType === 'normal'
      ? [typePool.filter((s) => !seen.has(s.id) && s.tier === tier && s.progressBand === 'early' && s.shapes?.length === 1 && bandFilter(s))]
      : []),
    typePool.filter((s) => !seen.has(s.id) && s.tier === tier && (s.progressBand === band || s.progressBand === 'all') && bandFilter(s)),
    typePool.filter((s) => !seen.has(s.id) && s.tier === tier),
    typePool.filter((s) => !seen.has(s.id) && (tierRank[s.tier] || 1) <= targetRank),
    typePool.filter((s) => !seen.has(s.id)),
    typePool.filter((s) => s.tier === tier && (s.progressBand === band || s.progressBand === 'all')),
    typePool.filter((s) => s.tier === tier),
    typePool,
  ];
  const candidates = stageGroups.find((g) => g.length > 0) || [STAGE_DATA[0]];
  const chosen = candidates[min(candidates.length - 1, M.floor(sRnd() * candidates.length))];

  if (!Array.isArray(gameState.seenStageIds)) gameState.seenStageIds = [];
  if (!gameState.seenStageIds.includes(chosen.id)) {
    gameState.seenStageIds.push(chosen.id);
  }
  gameState.currentStageIdx = chosen.id;
  return chosen.id;
}

export function getTurnStartDrawCount(turnNum, logs = []) {
  let count = turnNum === 1 ? 5 : 1;
  const effectiveMaxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  if (turnNum === 1 && getSkillCount(1)) {
    count += 2 * getSkillCount(1);
    ruleHooks.flashSkillHUD(1);
  }
  if (turnNum >= 1 && turnNum <= 5 && getSkillCount(2)) {
    count += 1 * getSkillCount(2);
    ruleHooks.flashSkillHUD(2);
  }
  if (turnNum > effectiveMaxTurns && getSkillCount(3)) {
    count += 2 * getSkillCount(3);
    ruleHooks.flashSkillHUD(3);
  }
  if (getSkillCount(50) && gameState.handCards.some((c) => c.userData['種類'] === '状態異常')) {
    count += 1 * getSkillCount(50);
    ruleHooks.flashSkillHUD(50);
    logs.push('【アンチウイルス】ドロー+1');
  }
  if (getSkillCount(54)) {
    const emptySlots = max(0, MAX_SKILLS - gameState.ownedSkills.length);
    if (emptySlots > 0) {
      count += emptySlots * getSkillCount(54);
      ruleHooks.flashSkillHUD(54);
    }
  }
  if (getSkillCount(60) && gameState.currentHP === 1) {
    count += 2 * getSkillCount(60);
    ruleHooks.flashSkillHUD(60);
  }
  return count;
}

export function applyTurn1StockSkills(logs = []) {
  if (gameState.isTutorialMode) return;
  const spawnTempCard = (skillId, label, makeCardFn) => {
    const n = getSkillCount(skillId);
    if (!n) return;
    for (let i = 0; i < n; i++) {
      const inst = makeCardFn(i);
      if (!inst) return;
      inst.isTempGenerated = true;
      ruleHooks.addCardToHandWithCap(inst);
    }
    ruleHooks.flashSkillHUD(skillId);
    logs.push(label);
  };
  const fromKind = (kind) => (i) => {
    const pool = CARD_MASTER.filter((c) => c['種類'] === kind);
    return pool.length
      ? createCardInstance(pool[M.floor(sRnd() * pool.length)].id, `stock_${kind}_${i}`)
      : null;
  };
  spawnTempCard(6, '【スライドストック】平行移動生成', fromKind('平行移動'));
  spawnTempCard(7, '【スピンストック】回転移動生成', fromKind('回転移動'));
  spawnTempCard(8, '【ミラーストック】対称移動生成', fromKind('対称移動'));
  spawnTempCard(9, '【ガジェットストック】特殊カード生成', fromKind('特殊'));
  spawnTempCard(45, '【スモールコンポーネント】平行移動1(破壊)生成', (i) => {
    const base7 = CARD_MASTER.find((c) => c.id === 7);
    return Object.assign(
      parseCardAttributes({
        ...base7,
        カード名: '平行移動1',
        効果: `${base7['効果']}【破壊】`,
        hasDestroy: true,
      }),
      { uid: `card_7_sc_${i}_${M.floor(sRnd() * 1e6)}` }
    );
  });
}

export function onCardDestroyed(cardData) {
  const logs = [];
  gameState.destroyCounter++;
  ruleHooks.updateSkillHUD();
  if (getSkillCount(4) && gameState.destroyCounter % 3 === 0) {
    const drawCount = getSkillCount(4);
    let drawn = 0;
    for (let i = 0; i < drawCount; i++) {
      if (ruleHooks.drawCard()) drawn++;
    }
    if (drawn > 0) {
      ruleHooks.updateCardPositions();
      ruleHooks.flashSkillHUD(4);
      logs.push(`【リサイクル】${drawn}枚ドロー`);
    }
  }
  if (getSkillCount(51) && cardData && cardData['種類'] === '状態異常') {
    const gain = getSkillCount(51);
    if (!gameState.isTutorialMode) {
      gameState.currentEnergy += gain;
      ruleHooks.updateEnergyUI();
    }
    ruleHooks.flashSkillHUD(51);
    logs.push(`【サルベージ】エナジー+${gain}`);
  }
  return logs;
}

export function checkBackupPowerTrigger(logs = []) {
  if (gameState.isTutorialMode || gameState.isTriggeringBackupPower) return false;
  if (getSkillCount(41) && !gameState.usedBackupPowerInStage && gameState.handCards.length === 0) {
    gameState.isTriggeringBackupPower = true;
    gameState.usedBackupPowerInStage = true;
    let drawn = 0;
    for (let i = 0; i < 2; i++) {
      if (ruleHooks.drawCard(logs)) drawn++;
    }
    gameState.currentEnergy += 2;
    ruleHooks.updateEnergyUI();
    ruleHooks.refreshAllHandCardVisuals();
    ruleHooks.updateCardPositions();
    ruleHooks.flashSkillHUD(41);
    logs.push(`【バックアップパワー】${drawn}枚ドロー＆エナジー+2`);
    gameState.isTriggeringBackupPower = false;
    return true;
  }
  return false;
}

export function triggerLinkEffect(logs = []) {
  const eligible = gameState.handCards.filter(
    (c) =>
      c.userData['種類'] !== '特殊' &&
      c.userData['種類'] !== '状態異常' &&
      !c.userData.isAllEnergy
  );
  if (!eligible.length) return null;
  const costOneOrMore = eligible.filter((c) => getPreZeroCost(c.userData) >= 1);
  const pool = costOneOrMore.length > 0 ? costOneOrMore : eligible;
  const chosen = pool[M.floor(sRnd() * pool.length)];
  const u = chosen.userData;
  const curCost = getPreZeroCost(u);
  if (curCost >= 1) {
    u.costDiscount = (u.costDiscount || 0) + 1;
  }
  ruleHooks.spawnLinkParticles(chosen);
  ruleHooks.playLinkSound();
  if (getSkillCount(47)) {
    const cCount = getSkillCount(47);
    let drawn = 0;
    for (let i = 0; i < cCount; i++) {
      if (ruleHooks.drawCard(logs)) drawn++;
    }
    if (drawn > 0) {
      ruleHooks.updateCardPositions();
      ruleHooks.flashSkillHUD(47);
      logs.push(`【カタリスト】${drawn}枚ドロー`);
    }
  }
  return { name: u['カード名'], reduced: curCost >= 1 };
}

export function applyCardPlayedSkillTriggers(usedCardData, actualEnergySpent, extraLogs, costContext = null) {
  const kind = usedCardData['種類'];
  const turnNum = gameState.currentTurn;
  if (actualEnergySpent > 0) gameState.energyUsedThisTurn = true;
  if (
    gameState.swingByCharges > 0 &&
    (kind === '平行移動' || kind === '対称移動') &&
    !usedCardData.isAllEnergy
  ) {
    const isZeroCost = costContext?.isZeroCost ?? isZeroCostSkillActiveFor(usedCardData);
    const effCost = costContext?.effCost ?? getEffectiveCost(usedCardData);
    let effCostWithoutSwing = costContext?.effCostWithoutSwing;
    if (effCostWithoutSwing === undefined) {
      if (isZeroCost) {
        effCostWithoutSwing = 0;
      } else {
        const baseCost =
          usedCardData.baseCost !== undefined
            ? usedCardData.baseCost
            : parseInt(usedCardData['コスト'], 10) || 0;
        const preDiscount = usedCardData.costDiscount || 0;
        const penalty = usedCardData.id !== 102 ? getInefficiencyCount() : 0;
        effCostWithoutSwing = max(0, baseCost - preDiscount + penalty);
      }
    }
    if (!isZeroCost && effCostWithoutSwing > effCost) {
      gameState.swingByCharges = 0;
    }
  }
  if (turnNum === 1) {
    if (kind === '特殊' && !gameState.usedSpecialTurn1) {
      if (getSkillCount(33)) ruleHooks.flashSkillHUD(33);
      gameState.usedSpecialTurn1 = true;
    } else if (kind === '平行移動' && !gameState.usedTranslateTurn1) {
      if (getSkillCount(42)) ruleHooks.flashSkillHUD(42);
      gameState.usedTranslateTurn1 = true;
    } else if (kind === '回転移動' && !gameState.usedRotateTurn1) {
      if (getSkillCount(43)) ruleHooks.flashSkillHUD(43);
      gameState.usedRotateTurn1 = true;
    } else if (kind === '対称移動' && !gameState.usedReflectTurn1) {
      if (getSkillCount(44)) ruleHooks.flashSkillHUD(44);
      gameState.usedReflectTurn1 = true;
    }
  }
  if (getSkillCount(34) && gameState.cardsPlayedThisTurn === 3 && !usedCardData.isAllEnergy) {
    ruleHooks.flashSkillHUD(34);
  }
  if (isPredictionActiveForMoveCard(usedCardData)) {
    ruleHooks.flashSkillHUD(5);
  }
  gameState.cardsPlayedThisTurn++;
  gameState.stageCardsPlayedCount = (gameState.stageCardsPlayedCount || 0) + 1;
  if (kind === '平行移動') gameState.usedTranslateThisTurn = true;
  if (kind === '回転移動') {
    gameState.usedRotateThisTurn = true;
    if (getSkillCount(36)) {
      gameState.swingByCharges += getSkillCount(36);
      ruleHooks.flashSkillHUD(36);
      extraLogs.push(`【スイングバイ】次の平行/対称コスト-${gameState.swingByCharges}`);
    }
  }
  if (kind === '対称移動') {
    gameState.usedReflectThisTurn = true;
    if (getSkillCount(37) && !gameState.usedMirrorDrawThisTurn) {
      gameState.usedMirrorDrawThisTurn = true;
      const drawn = ruleHooks.drawCard(extraLogs);
      ruleHooks.updateCardPositions();
      ruleHooks.flashSkillHUD(37);
      if (drawn) extraLogs.push('【ミラードロー】1枚ドロー');
    }
    if (getSkillCount(39) && sRnd() < 0.5) {
      const gain = getSkillCount(39);
      if (!gameState.isTutorialMode) {
        gameState.currentEnergy += gain;
        ruleHooks.updateEnergyUI();
      }
      ruleHooks.flashSkillHUD(39);
      extraLogs.push(`【ミラーチャージ】エナジー+${gain}`);
    }
  }
  if (
    getSkillCount(38) &&
    !gameState.usedTrinityThisTurn &&
    gameState.usedTranslateThisTurn &&
    gameState.usedRotateThisTurn &&
    gameState.usedReflectThisTurn
  ) {
    gameState.usedTrinityThisTurn = true;
    const healed = ruleHooks.healHP(3 * getSkillCount(38));
    ruleHooks.flashSkillHUD(38);
    extraLogs.push(`【トリニティー】HP+${healed}`);
  }
  ruleHooks.refreshAllHandCardVisuals();
  ruleHooks.updateSkillHUD();
}

export function processTurnStartStatusCards() {
  const logs = [];
  const virusCount = gameState.handCards.filter((c) => c.userData.id === 101).length;
  if (virusCount > 0) {
    const destroyedNames = [];
    for (let k = 0; k < virusCount; k++) {
      const targets = gameState.handCards.filter((c) => c.userData.id !== 101);
      if (!targets.length) break;
      const chosenTarget = targets[M.floor(sRnd() * targets.length)];
      const rIdx = gameState.handCards.indexOf(chosenTarget);
      const victim = gameState.handCards.splice(rIdx, 1)[0];
      const victimData = ruleHooks.extractCardData(victim.userData);
      destroyedNames.push(victimData['カード名']);
      ruleHooks.animateCardDestroy(victim);
      logs.push(...onCardDestroyed(victimData));
    }
    if (destroyedNames.length > 0) {
      logs.push(`【ウイルス】「${destroyedNames.join('・')}」を破壊`);
    }
  }
  if (logs.length > 0) {
    ruleHooks.updateEnergyUI();
    ruleHooks.refreshAllHandCardVisuals();
    ruleHooks.updateCardPositions();
  }
  return logs;
}

/**
 * Q1 構造（{ uid, cardId, temporary: true, tempKeywords: [] }）からバトル用の一時カードを生成する
 */
export function createTemporaryBattleCard(cardId, entryExtras = null) {
  const seq = ++gameState.stageTempCardSeq;
  const entry = createDeckEntry(cardId, true, {
    uid: `tmp_${cardId}_${seq}_${M.floor(sRnd() * 1e6)}`,
    tempKeywords: [],
    ...(entryExtras || {}),
  });
  return createCardInstance(entry.cardId, `tmp_${seq}`, entry);
}

/**
 * 指定されたカードID群をバトル山札内のランダム位置へ一時カードとして混入する
 */
export function injectTempCardsIntoDrawPile(cardIds, options = {}) {
  const { isStageStartInjection = false } = options;
  const inserted = [];
  (cardIds || []).forEach((cardId) => {
    const inst = createTemporaryBattleCard(cardId);
    if (isStageStartInjection) inst.isStageStartInjection = true;
    const pos = M.floor(sRnd() * (gameState.drawPile.length + 1));
    gameState.drawPile.splice(pos, 0, inst);
    inserted.push(inst);
  });
  if (inserted.length > 0) {
    ruleHooks.updateDeckUI();
    ruleHooks.onEncounter?.({ cardIds: inserted.map((c) => c.id) });
    if (!options.suppressVisual) {
      ruleHooks.onTempCardsInjected?.(inserted, options);
    }
  }
  return inserted;
}

/**
 * ステージ開始時の特殊条件（rule_03〜30）・スキル（ID 22 オーバーロード）による山札混入を適用する
 */
export function applyStageStartRuleAndSkillInjections(logs = []) {
  if (gameState.isTutorialMode) return logs;
  const injectIds = [];

  const overloadStacks = getSkillCount(22);
  if (overloadStacks > 0) {
    for (let i = 0; i < overloadStacks; i++) {
      injectIds.push(106, 106);
    }
    ruleHooks.flashSkillHUD(22);
    logs.push(`⚡ 【オーバーロード】山札に「過負荷」を${overloadStacks * 2}枚混入`);
  }

  const ruleChecks = [
    ['rule_03', [108, 108, 108], '📡 【通信妨害α】山札に「ノイズ」を3枚混入'],
    ['rule_04', [108], '📡 【通信妨害β】山札に「ノイズ」を1枚混入'],
    ['rule_05', [107, 107, 107, 107, 107], '🗑️ 【データインジェクションα】山札に「ジャンクデータ」を5枚混入'],
    ['rule_06', [107, 107], '🗑️ 【データインジェクションβ】山札に「ジャンクデータ」を2枚混入'],
    ['rule_07', [104, 104], '🔥 【ヒートコアα】山札に「熱暴走」を2枚混入'],
    ['rule_09', [103], '❄️ 【フリーズ】山札に「凍結」を1枚混入'],
    ['rule_10', [102, 102, 102], '🧱 【データ細分化】山札に「ボトルネック」を3枚混入'],
    ['rule_12', [100, 100, 100], '⚡ 【過電流】山札に「ショート」を3枚混入'],
    ['rule_29', [105, 105], '🦠 【データ侵食プロトコルα】山札に「データ侵食」を2枚混入'],
    ['rule_30', [105, 105], '🦠 【データ侵食プロトコルβ】山札に「データ侵食」を2枚混入'],
  ];
  for (const [ruleId, ids, msg] of ruleChecks) {
    if (hasActiveStageRule(ruleId)) {
      injectIds.push(...ids);
      logs.push(msg);
    }
  }

  if (hasActiveStageRule('rule_13')) {
    const allStatusIds = [100, 101, 102, 103, 104, 105, 106, 107, 108];
    for (let i = 0; i < 4; i++) {
      injectIds.push(allStatusIds[M.floor(sRnd() * allStatusIds.length)]);
    }
    logs.push('📦 【ダークパッケージ】山札にランダムな状態異常を4枚混入');
  }

  if (injectIds.length > 0) {
    injectTempCardsIntoDrawPile(injectIds, { isStageStartInjection: true });
  }
  return logs;
}

/**
 * ターン開始時の特殊条件（定期混入・規定ターン超過後効果）を処理する
 */
export function applyTurnStartStageRules(newTurn, logs = []) {
  if (gameState.isTutorialMode) return logs;
  if (hasActiveStageRule('rule_04') && newTurn % 4 === 0) {
    injectTempCardsIntoDrawPile([108]);
    logs.push('👹 【通信妨害β】山札に「ノイズ」を1枚混入');
  }
  if (hasActiveStageRule('rule_06') && newTurn % 3 === 0) {
    injectTempCardsIntoDrawPile([107, 107]);
    logs.push('👹 【データインジェクションβ】山札に「ジャンクデータ」を2枚混入');
  }
  if (hasActiveStageRule('rule_09') && newTurn % 3 === 0) {
    injectTempCardsIntoDrawPile([103]);
    logs.push('👹 【フリーズ】山札に「凍結」を1枚混入');
  }
  if (hasActiveStageRule('rule_11') && newTurn === 4) {
    injectTempCardsIntoDrawPile([101, 101]);
    logs.push('👹 【トロイの木馬】山札に「ウイルス」を2枚混入');
  }
  if (hasActiveStageRule('rule_30') && newTurn % 3 === 0) {
    injectTempCardsIntoDrawPile([105, 105]);
    logs.push('👹 【データ侵食プロトコルβ】山札に「データ侵食」を2枚混入');
  }

  const maxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  if (newTurn > maxTurns) {
    if (hasActiveStageRule('rule_16')) {
      const lost = min(gameState.playerCredits || 0, 10);
      gameState.playerCredits = max(0, (gameState.playerCredits || 0) - 10);
      ruleHooks.updateCreditsUI();
      logs.push(`💸 【クレジット搾取】規定ターン超過により -${lost}CR`);
    }
    if (hasActiveStageRule('rule_17')) {
      injectTempCardsIntoDrawPile([107]);
      logs.push('⚠️ 【データストーム】山札に「ジャンクデータ」を1枚混入');
    }
  }
  return logs;
}

export function hasRampageKeyword(cardData) {
  return Boolean(
    cardData &&
      (cardData.hasRampage ||
        (cardData['効果'] || '').includes('【暴走】') ||
        (Array.isArray(cardData.tempKeywords) &&
          cardData.tempKeywords.some((k) => k === '暴走' || k === '【暴走】')))
  );
}

/**
 * 【暴走】効果解決後に山札のランダム位置へ Q1 一時「過負荷」(106) を1枚混入する
 */
export function triggerRampageEffect(cardData, logs = []) {
  if (gameState.isTutorialMode || !hasRampageKeyword(cardData)) return false;
  injectTempCardsIntoDrawPile([106]);
  logs.push('⚡ 【暴走】山札に「過負荷」を1枚混入');
  return true;
}

/**
 * カード使用効果解決後の特殊条件（rule_08: 6枚使用ごとの熱暴走混入）を処理する
 */
export function applyPostCardPlayStageRules(logs = []) {
  if (
    !gameState.isTutorialMode &&
    hasActiveStageRule('rule_08') &&
    gameState.stageCardsPlayedCount > 0 &&
    gameState.stageCardsPlayedCount % 6 === 0
  ) {
    injectTempCardsIntoDrawPile([104]);
    logs.push('🔥 【ヒートコアβ】カード6枚使用により山札に「熱暴走」を1枚混入');
  }
}

export function evaluateTurnEndRules() {
  const turnEndLogs = [];
  const currentTurn = gameState.currentTurn;
  const maxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  if (!gameState.isTutorialMode && gameState.isBossStage) {
    if (gameState.bossGoalsThisTurn > 0) {
      gameState.bossNoGoalStreak = 0;
    } else {
      gameState.bossNoGoalStreak = (gameState.bossNoGoalStreak || 0) + 1;
      const regenThreshold = hasActiveStageRule('rule_02')
        ? 2
        : hasActiveStageRule('rule_01')
          ? 3
          : 0;
      if (
        regenThreshold > 0 &&
        gameState.bossNoGoalStreak >= regenThreshold &&
        gameState.bossCurrentHP < gameState.bossMaxHP
      ) {
        gameState.bossCurrentHP = min(gameState.bossMaxHP, gameState.bossCurrentHP + 1);
        ruleHooks.updateBossHUD();
        const ruleLabel = hasActiveStageRule('rule_02')
          ? '自己修復プロトコル+'
          : '自己修復プロトコル';
        turnEndLogs.push(
          `👹 【${ruleLabel}】${gameState.bossNoGoalStreak}T連続ゴールなし：ボスHP+1`
        );
      }
    }
  }
  if (!gameState.isTutorialMode) {
    const shortCount = gameState.handCards.filter((c) => c.userData.id === 100).length;
    if (shortCount > 0) {
      ruleHooks.damageHP(shortCount);
      turnEndLogs.push(`【ショート】${shortCount}ダメージ`);
      if (gameState.currentHP <= 0) {
        return { isGameOver: true, turnEndLogs };
      }
    }
  }
  if (!gameState.isTutorialMode && getSkillCount(18) && !gameState.energyUsedThisTurn) {
    const dmg = 2 * getSkillCount(18);
    ruleHooks.damageHP(dmg);
    ruleHooks.flashSkillHUD(18);
    turnEndLogs.push(`【クロックアップ】エナジー未使用で${dmg}ダメージ`);
    if (gameState.currentHP <= 0) {
      return { isGameOver: true, turnEndLogs };
    }
  }
  if (!gameState.isTutorialMode && currentTurn >= maxTurns) {
    let overtimeDmg = 1;
    if (getSkillCount(19)) {
      const stacks = getSkillCount(19);
      let extra = 0;
      for (let i = 0; i < stacks; i++) {
        if (sRnd() < 0.5) extra++;
      }
      if (extra > 0) {
        overtimeDmg += extra;
        ruleHooks.flashSkillHUD(19);
        turnEndLogs.push(`⚠️ 【軽量化モジュール】超過ダメージ+${extra}`);
      }
    }
    if (hasActiveStageRule('rule_15')) {
      overtimeDmg += 2;
    } else if (hasActiveStageRule('rule_14')) {
      overtimeDmg += 1;
    }
    ruleHooks.damageHP(overtimeDmg);
    turnEndLogs.push(`⚠️ 規定ターン（${maxTurns}T）終了超過（-${overtimeDmg} HP）`);
    if (gameState.currentHP <= 0) {
      return { isGameOver: true, turnEndLogs };
    }
  }
  return { isGameOver: false, turnEndLogs };
}

export function calculateStageClearRewards() {
  let earnedCredits = 0;
  let clearHealData = null;
  const bonusLogs = [];
  const isHardNode = gameState.currentMapNodeType === 'hard';
  if (!gameState.isTutorialMode) {
    const clearedTurn = gameState.currentTurn;
    const stage = getCurrentStageData();
    const effectiveMaxTurns = getEffectiveMaxTurns(stage.maxTurns);
    const minCr = Number(stage?.rewardCr?.min ?? stage?.minCr ?? 10);
    const maxCr = Number(stage?.rewardCr?.max ?? stage?.maxCr ?? 20);
    const baseCr = minCr + M.floor(sRnd() * max(1, maxCr - minCr + 1));
    const diffCfg = getDifficultyConfig(gameState.runDifficulty ?? 1);
    const diffMult = Number(diffCfg?.creditMult ?? 1.0);
    const nodeMult = isHardNode ? 2.5 : (stage?.nodeType === 'boss' ? 3.0 : 1.0);
    const activeRule = isHardNode ? gameState.bossActiveRules?.[0] : null;
    const dangerCfg = activeRule ? DANGER_RANK_CONFIG.find((d) => d.rank === activeRule['危険度ランク']) : null;
    const dangerMult = dangerCfg ? Number(dangerCfg.hardMultiplier ?? 1.0) : 1.0;

    earnedCredits = max(1, M.floor(baseCr * diffMult * nodeMult * dangerMult));
    if (getSkillCount(56)) {
      earnedCredits = M.floor(earnedCredits * 1.5);
      ruleHooks.flashSkillHUD(56);
    }
    if (clearedTurn < effectiveMaxTurns) {
      const remTurns = effectiveMaxTurns - clearedTurn;
      let baseHeal = max(1, M.floor(remTurns * 0.3));
      if (getSkillCount(53)) {
        baseHeal += getSkillCount(53);
        ruleHooks.flashSkillHUD(53);
      }
      clearHealData = { remTurns, baseHeal };
    }
    if (getSkillCount(26)) {
      const reloadAdd = getSkillCount(26);
      gameState.totalMulliganCount += reloadAdd;
      ruleHooks.updateMulliganUI();
      ruleHooks.flashSkillHUD(26);
      bonusLogs.push(`🔀 オートリロードで引き直し +${reloadAdd}`);
    }
    gameState.totalUndoCount = gameState.maxUndoCount;
    ruleHooks.updateUndoUI();
  }
  return { earnedCredits, clearHealData, bonusLogs, isHardNode };
}