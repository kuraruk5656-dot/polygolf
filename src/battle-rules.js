import {
  CARD_MASTER,
  INITIAL_DECK_RECIPE,
  STAGE_DATA,
  LAST_NODE_STAGE,
  BOSS_SPECIAL_RULES_POOL,
  DANGER_RANK_CONFIG,
  getStageById,
  getDifficultyConfig,
} from './masters.js';
import { sRnd, shuffleArray } from './prng.js';
import {
  hasSkill,
  countSkill,
  getEffectiveMaxEnergy,
  getEffectiveMaxTurns,
  parseCardAttributes,
  createCardInstance,
  getInefficiencyCount,
  isZeroCostSkillActiveFor,
  getPreZeroCost,
  getEffectiveCost,
} from './ui-overlays.js';
import {
  MAX_SKILLS,
  PHASE,
  debugState,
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
};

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
  20: { hp: -4, energy: 1 },
  21: { energy: 1 },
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
}

export const applySkillImmediateOnGain = (skill) => syncSkillStatSideEffects(skill.id, true);
export const revertSkillOnLoss = (skill) => syncSkillStatSideEffects(skill.id, false);

export function getEffectiveTranslateLimit(cardData) {
  if (cardData.isAllEnergy || cardData.distMode === 'x_max') {
    if (debugState.infiniteEnergy || gameState.isTutorialMode) return getEffectiveMaxEnergy() * 3;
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
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') {
    if (gameState.isTutorialMode || debugState.infiniteEnergy) return true;
    return gameState.currentEnergy >= 1;
  }
  if (gameState.isTutorialMode || debugState.infiniteEnergy) return true;
  return gameState.currentEnergy >= getEffectiveCost(cardData);
}

export function canPlayAnyHandCard() {
  return gameState.handCards.some((c) => canPlayCardNow(c.userData));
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

const BOSS_RULE_ALIAS_MAP = {
  rule_shield_regen: ['rule_01', 'rule_02'],
  rule_heavy_overtime: ['rule_14', 'rule_15'],
  rule_rapid_spawn: ['rule_18', 'rule_19'],
  rule_status_jam: ['rule_04', 'rule_06', 'rule_30'],
};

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
    const hpBonus = (hasBossRule('rule_31') ? 2 : 0) + (hasBossRule('rule_32') ? 4 : 0);
    const spawnIntervalTurns = hasBossRule('rule_19')
      ? 1
      : (hasBossRule('rule_18') || hasBossRule('rule_rapid_spawn'))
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

export const hasBossRule = (id) => {
  const rules = gameState.bossActiveRules;
  if (!Array.isArray(rules) || rules.length === 0) return false;
  const aliases = BOSS_RULE_ALIAS_MAP[id];
  return rules.some((r) => r.id === id || (aliases && aliases.includes(r.id)));
};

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
  if (turnNum === 1 && hasSkill(1)) {
    count += 2 * countSkill(1);
    ruleHooks.flashSkillHUD(1);
  }
  if (turnNum >= 1 && turnNum <= 5 && hasSkill(2)) {
    count += 1 * countSkill(2);
    ruleHooks.flashSkillHUD(2);
  }
  if (turnNum > effectiveMaxTurns && hasSkill(3)) {
    count += 2 * countSkill(3);
    ruleHooks.flashSkillHUD(3);
  }
  if (hasSkill(50) && gameState.handCards.some((c) => c.userData['種類'] === '状態異常')) {
    count += 1 * countSkill(50);
    ruleHooks.flashSkillHUD(50);
    logs.push('【アンチウイルス】ドロー+1');
  }
  if (hasSkill(54)) {
    const emptySlots = max(0, MAX_SKILLS - gameState.ownedSkills.length);
    if (emptySlots > 0) {
      count += emptySlots * countSkill(54);
      ruleHooks.flashSkillHUD(54);
    }
  }
  if (hasSkill(60) && gameState.currentHP === 1) {
    count += 2 * countSkill(60);
    ruleHooks.flashSkillHUD(60);
  }
  return count;
}

export function applyTurn1StockSkills(logs = []) {
  if (gameState.isTutorialMode) return;
  const spawnTempCard = (skillId, label, makeCardFn) => {
    const n = countSkill(skillId);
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
  if (hasSkill(4) && gameState.destroyCounter % 3 === 0) {
    const drawCount = countSkill(4);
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
  if (hasSkill(51) && cardData && cardData['種類'] === '状態異常') {
    const gain = countSkill(51);
    if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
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
  if (hasSkill(41) && !gameState.usedBackupPowerInStage && gameState.handCards.length === 0) {
    gameState.isTriggeringBackupPower = true;
    gameState.usedBackupPowerInStage = true;
    let drawn = 0;
    for (let i = 0; i < 2; i++) {
      if (ruleHooks.drawCard(logs)) drawn++;
    }
    if (!debugState.infiniteEnergy) {
      gameState.currentEnergy += 2;
      ruleHooks.updateEnergyUI();
    }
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
  if (hasSkill(47)) {
    const cCount = countSkill(47);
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

export function applyCardPlayedSkillTriggers(usedCardData, actualEnergySpent, extraLogs) {
  const kind = usedCardData['種類'];
  const turnNum = gameState.currentTurn;
  if (actualEnergySpent > 0) gameState.energyUsedThisTurn = true;
  if (
    gameState.swingByCharges > 0 &&
    (kind === '平行移動' || kind === '対称移動') &&
    !usedCardData.isAllEnergy
  ) {
    const baseCost =
      usedCardData.baseCost !== undefined
        ? usedCardData.baseCost
        : parseInt(usedCardData['コスト'], 10) || 0;
    const preDiscount = usedCardData.costDiscount || 0;
    const penalty = usedCardData.id !== 102 ? getInefficiencyCount() : 0;
    const costWithoutSwingBy = max(0, baseCost - preDiscount + penalty);
    const costWithSwingBy = max(
      0,
      baseCost - (preDiscount + gameState.swingByCharges) + penalty
    );
    if (
      baseCost >= 1 &&
      !isZeroCostSkillActiveFor(usedCardData) &&
      costWithoutSwingBy > costWithSwingBy
    ) {
      gameState.swingByCharges = 0;
    }
  }
  if (turnNum === 1) {
    if (kind === '特殊' && !gameState.usedSpecialTurn1) {
      if (hasSkill(33)) ruleHooks.flashSkillHUD(33);
      gameState.usedSpecialTurn1 = true;
    } else if (kind === '平行移動' && !gameState.usedTranslateTurn1) {
      if (hasSkill(42)) ruleHooks.flashSkillHUD(42);
      gameState.usedTranslateTurn1 = true;
    } else if (kind === '回転移動' && !gameState.usedRotateTurn1) {
      if (hasSkill(43)) ruleHooks.flashSkillHUD(43);
      gameState.usedRotateTurn1 = true;
    } else if (kind === '対称移動' && !gameState.usedReflectTurn1) {
      if (hasSkill(44)) ruleHooks.flashSkillHUD(44);
      gameState.usedReflectTurn1 = true;
    }
  }
  if (hasSkill(34) && gameState.cardsPlayedThisTurn === 3 && !usedCardData.isAllEnergy) {
    ruleHooks.flashSkillHUD(34);
  }
  gameState.cardsPlayedThisTurn++;
  if (kind === '平行移動') gameState.usedTranslateThisTurn = true;
  if (kind === '回転移動') {
    gameState.usedRotateThisTurn = true;
    if (hasSkill(36)) {
      gameState.swingByCharges += countSkill(36);
      ruleHooks.flashSkillHUD(36);
      extraLogs.push(`【スイングバイ】次の平行/対称コスト-${gameState.swingByCharges}`);
    }
  }
  if (kind === '対称移動') {
    gameState.usedReflectThisTurn = true;
    if (hasSkill(37) && !gameState.usedMirrorDrawThisTurn) {
      gameState.usedMirrorDrawThisTurn = true;
      const drawn = ruleHooks.drawCard(extraLogs);
      ruleHooks.updateCardPositions();
      ruleHooks.flashSkillHUD(37);
      if (drawn) extraLogs.push('【ミラードロー】1枚ドロー');
    }
    if (hasSkill(39) && sRnd() < 0.5) {
      const gain = countSkill(39);
      if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
        gameState.currentEnergy += gain;
        ruleHooks.updateEnergyUI();
      }
      ruleHooks.flashSkillHUD(39);
      extraLogs.push(`【ミラーチャージ】エナジー+${gain}`);
    }
  }
  if (
    hasSkill(38) &&
    !gameState.usedTrinityThisTurn &&
    gameState.usedTranslateThisTurn &&
    gameState.usedRotateThisTurn &&
    gameState.usedReflectThisTurn
  ) {
    gameState.usedTrinityThisTurn = true;
    const healed = ruleHooks.healHP(3 * countSkill(38));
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
  const malCards = gameState.handCards.filter((c) => c.userData.id === 105);
  if (malCards.length > 0) {
    malCards.forEach((c) => {
      const idx = gameState.handCards.indexOf(c);
      if (idx >= 0) gameState.handCards.splice(idx, 1);
      const cardSnapshot = ruleHooks.extractCardData(c.userData);
      if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
        const cost = 1;
        if (gameState.currentEnergy > 0) gameState.energyUsedThisTurn = true;
        gameState.currentEnergy = max(0, gameState.currentEnergy - cost);
      }
      ruleHooks.animateCardDestroy(c);
      logs.push(...onCardDestroyed(cardSnapshot));
    });
    logs.push(`【接触不良】強制発動・破壊×${malCards.length}`);
  }
  if (logs.length > 0) {
    ruleHooks.updateEnergyUI();
    ruleHooks.refreshAllHandCardVisuals();
    ruleHooks.updateCardPositions();
  }
  return logs;
}

export function evaluateTurnEndRules() {
  const turnEndLogs = [];
  const currentTurn = gameState.currentTurn;
  const maxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  if (
    !gameState.isTutorialMode &&
    hasBossRule('rule_shield_regen') &&
    gameState.bossGoalsThisTurn === 0 &&
    gameState.bossCurrentHP < gameState.bossMaxHP
  ) {
    gameState.bossCurrentHP = min(gameState.bossMaxHP, gameState.bossCurrentHP + 1);
    ruleHooks.updateBossHUD();
    turnEndLogs.push('👹 【再生装甲】ボスHP+1');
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
  if (!gameState.isTutorialMode && hasSkill(18) && !gameState.energyUsedThisTurn) {
    const dmg = 2 * countSkill(18);
    ruleHooks.damageHP(dmg);
    ruleHooks.flashSkillHUD(18);
    turnEndLogs.push(`【クロックアップ】エナジー未使用で${dmg}ダメージ`);
    if (gameState.currentHP <= 0) {
      return { isGameOver: true, turnEndLogs };
    }
  }
  if (!gameState.isTutorialMode && currentTurn >= maxTurns) {
    let overtimeDmg = 1;
    if (hasSkill(19)) {
      overtimeDmg += countSkill(19);
      ruleHooks.flashSkillHUD(19);
    }
    if (hasBossRule('rule_15')) {
      overtimeDmg += 2;
    } else if (hasBossRule('rule_heavy_overtime')) {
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
    if (hasSkill(56)) {
      earnedCredits = M.floor(earnedCredits * 1.5);
      ruleHooks.flashSkillHUD(56);
    }
    if (clearedTurn < effectiveMaxTurns) {
      const remTurns = effectiveMaxTurns - clearedTurn;
      let baseHeal = max(1, M.floor(remTurns * 0.3));
      if (hasSkill(53)) {
        baseHeal += countSkill(53);
        ruleHooks.flashSkillHUD(53);
      }
      clearHealData = { remTurns, baseHeal };
    }
    if (hasSkill(26)) {
      const reloadAdd = countSkill(26);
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