import {
  CARD_MASTER,
  INITIAL_DECK_RECIPE,
  STAGE_DATA,
  LAST_NODE_STAGE,
  BOSS_SPECIAL_RULES_POOL,
  DANGER_RANK_CONFIG,
  SPECIAL_FLOOR_CONFIGS,
  INITIAL_ENERGY,
  BASE_DRAW_COUNT,
  BASE_END_TURN_HAND_LIMIT,
  SUPPLY_CAPSULE_TYPES,
  SUPPLY_CAPSULE_UNDO_MAX,
  OBSTACLE_WARP_INTERVAL_TURNS,
  getCardById,
  getStageById,
  getDifficultyConfig,
  isStatusCard,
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

const CARD_ID_TELEPORT = 60;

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
  updateObstacleTurnVisuals: () => {},
  healHP: () => 0,
  damageHP: () => {},
  drawCard: () => null,
  addCardToHandWithCap: () => false,
  refreshAllHandCardVisuals: () => {},
  updateCardPositions: () => {},
  spawnLinkParticles: () => {},
  spawnEnergyRecoveryParticles: () => {},
  playLinkSound: () => {},
  playDestroySound: () => {},
  animateCardDestroy: () => {},
  extractCardData: (u) => ({ ...u }),
  getCardPool: null,
  hasValidTeleportTarget: null,
  getPolygonOccupiedCells: null,
  doesPolygonOverlapCell: null,
  doesPolygonOverlapRect: null,
  getActiveBoardPanels: null,
  onSpecialFloorTriggered: () => {},
  getHandCount: null,
  onEncounter: () => {},
  onTempCardsInjected: () => {},
};

export { SUPPLY_CAPSULE_TYPES, SUPPLY_CAPSULE_UNDO_MAX };

/**
 * 所持スキルの個数を返す（0 のとき偽）。真偽判定にもスタック数の算出にもそのまま使える。
 * 旧 hasSkill / countSkill は本関数（getSkillCount）へ統合済み。
 */
export const getSkillCount = (id) => gameState.ownedSkills.filter((s) => s.id === id).length;

/**
 * バトル・ラン中の技巧実績（トリック）を記録・更新する。
 * @param {string} key 実績のキー
 * @param {number|boolean} value 記録する値
 * @param {boolean} [isMin=false] 最小値を更新する場合にtrue
 */
export function updateTrickRecord(key, value, isMin = false) {
  if (!gameState.runTrickRecords) gameState.runTrickRecords = {};
  const current = gameState.runTrickRecords[key];
  if (typeof value === 'boolean') {
    gameState.runTrickRecords[key] = current || value;
  } else if (typeof value === 'number') {
    if (current === undefined) {
      gameState.runTrickRecords[key] = value;
    } else {
      gameState.runTrickRecords[key] = isMin ? Math.min(current, value) : Math.max(current, value);
    }
  }
}

/**
 * バトル・ラン中の1依頼内カウンタ実績を加算する（UNDO スナップショットで巻き戻る）。
 * @param {string} key 実績のキー
 * @param {number} [delta=1] 加算量
 */
export function incrementTrickRecord(key, delta = 1) {
  if (!gameState.runTrickRecords) gameState.runTrickRecords = {};
  const current = Number(gameState.runTrickRecords[key]) || 0;
  gameState.runTrickRecords[key] = current + delta;
  return gameState.runTrickRecords[key];
}

/**
 * 現在のバトル中（山札・手札・捨て札）に存在する全状態異常カード（永続＋一時）の合計枚数を返す。
 * 【破壊】済みカードは各パイルから除去済みのため対象外。
 */
export function countStatusCardsInBattle() {
  const isBattleStatusCard = (entry) => {
    const card = entry?.userData || entry;
    if (!card || typeof card !== 'object') return false;
    if (isStatusCard(card)) return true;
    if (card['種類'] === '状態異常' || card['レアリティ'] === 'status' || card.type === 'status') return true;
    const id = Number(card.id ?? card.cardId);
    return Number.isFinite(id) && id >= 100 && id <= 108;
  };
  let count = 0;
  for (const pile of [gameState.drawPile, gameState.handCards, gameState.discardPile]) {
    if (!Array.isArray(pile)) continue;
    for (const entry of pile) {
      if (isBattleStatusCard(entry)) count += 1;
    }
  }
  return count;
}

/**
 * HPを持つ敵に対するゴール時のダメージを算出する（ボス戦・将来のHP持ち敵共通）。
 * - 基礎ダメージ: 1
 * - 同ターン連続ゴールコンボ補正: goalsCount >= 2 のとき (goalsCount - 1) × comboDamageBonus
 * - スキル24『チェインサージ』補正: goalsCount >= 2 かつ所持時 +1（重複不可・上限+1）
 * @param {number} goalsCount このゴールを含めた同ターンのゴール回数（1始まり）
 * @param {{ comboDamageBonus?: number }} [options]
 * @returns {{ damage: number, baseDamage: number, comboBonus: number, chainSurgeBonus: number }}
 */
export function calculateGoalEnemyDamage(goalsCount, { comboDamageBonus = LAST_NODE_STAGE.comboDamageBonus } = {}) {
  const safeGoals = max(1, M.floor(Number(goalsCount) || 1));
  const safeComboUnit = max(0, Number(comboDamageBonus) || 0);
  const baseDamage = 1;
  const comboBonus = safeGoals >= 2 ? (safeGoals - 1) * safeComboUnit : 0;
  const chainSurgeBonus = safeGoals >= 2 && getSkillCount(24) > 0 ? 1 : 0;
  return {
    damage: baseDamage + comboBonus + chainSurgeBonus,
    baseDamage,
    comboBonus,
    chainSurgeBonus,
  };
}

/**
 * スキル61『マルチタスク』用に、移動したパネル固有ID（配列）を記録する。
 * - 転送（ID 60 / type:'teleport'）による移動は除外する。
 * - 頂点集合に変化がない移動（0マス移動・対称不変移動）は除外する。
 * @param {string|number|null|undefined} panelUid 盤面上のパネル固有ID（pairId 等）
 * @param {object|null} moveCardData 使用したカードデータ
 * @param {{ vertexSetChanged?: boolean }} [options]
 * @returns {boolean} 新規に追加された場合 true
 */
export function recordMovedPanelForMultitask(panelUid, moveCardData, { vertexSetChanged = true } = {}) {
  if (panelUid === undefined || panelUid === null || panelUid === '') return false;
  if (!vertexSetChanged) return false;
  if (moveCardData?.id === CARD_ID_TELEPORT || moveCardData?.type === 'teleport') return false;
  if (!Array.isArray(gameState.movedPanelUidsThisTurn)) {
    gameState.movedPanelUidsThisTurn = [];
  }
  const uidStr = String(panelUid);
  if (gameState.movedPanelUidsThisTurn.includes(uidStr)) return false;
  gameState.movedPanelUidsThisTurn.push(uidStr);
  return true;
}

/**
 * スキル61『マルチタスク』の発動判定・効果適用（1ターンに1回）。
 * クリア確定時は ach_31（「手札ゼロからの逆転」）判定を汚染しないよう skipTrigger=true でスキップする。
 * @param {string[]} [logs=[]]
 * @param {{ skipTrigger?: boolean }} [options]
 * @returns {boolean} 発動した場合 true
 */
export function checkMultitaskTrigger(logs = [], { skipTrigger = false } = {}) {
  if (gameState.isTutorialMode || skipTrigger) return false;
  if (gameState.multitaskTriggeredThisTurn) return false;
  if (getSkillCount(61) <= 0) return false;
  const movedList = Array.isArray(gameState.movedPanelUidsThisTurn)
    ? gameState.movedPanelUidsThisTurn
    : [];
  if (movedList.length < 3) return false;

  gameState.multitaskTriggeredThisTurn = true;
  const drawn = ruleHooks.drawCard(logs);
  gameState.currentEnergy += 1;
  ruleHooks.updateEnergyUI();
  ruleHooks.refreshAllHandCardVisuals();
  ruleHooks.updateCardPositions();
  ruleHooks.flashSkillHUD(61);
  ruleHooks.spawnEnergyRecoveryParticles({ skillId: 61, amount: 1 });
  logs.push(drawn ? '【マルチタスク】ドロー1・エナジー+1' : '【マルチタスク】ドロー0(山札切れ/手札上限)・エナジー+1');
  return true;
}

/**
 * スキル62『エナジーハーベスト』の発動処理（ゴールごと回数制限なし、重複乗算なし上限+1）。
 * 「転送」（ID 60）による偶然ゴールでも発動する。
 * @param {string[]} [logs=[]]
 * @returns {number} 加算エナジー量（0 または 1）
 */
export function triggerEnergyHarvestOnGoal(logs = [], worldPos = null) {
  if (gameState.isTutorialMode || getSkillCount(62) <= 0) return 0;
  gameState.currentEnergy += 1;
  ruleHooks.updateEnergyUI();
  ruleHooks.flashSkillHUD(62);
  ruleHooks.spawnEnergyRecoveryParticles({ worldPos, amount: 1 });
  logs.push('【エナジーハーベスト】エナジー+1');
  return 1;
}

/**
 * 実績 ach_53「コンボマスター」用に、敵HPを持つ戦闘でのコンボボーナス発生をステージ内一時カウンターへ記録する。
 * 通常ノード・ハードノードおよび SIM-00（難易度0）は対象外。
 * @param {{ isEnemyHpBattle?: boolean, goalsCount?: number }} [params]
 * @returns {number} 加算件数（0 または 1）
 */
export function recordComboBonusInBattle({ isEnemyHpBattle = false, goalsCount = 0 } = {}) {
  if (gameState.isTutorialMode) return 0;
  if (Number(gameState.runDifficulty ?? 1) < 1) return 0;
  if (!isEnemyHpBattle) return 0;
  if (Number(goalsCount) < 2) return 0;
  gameState.comboBonusesInBattle = (gameState.comboBonusesInBattle || 0) + 1;
  return 1;
}

/**
 * ステージ終了確定時に comboBonusesInBattle を runTotalComboBonuses へ1回だけ転記しリセットする（二重加算防止）。
 * @returns {number} 転記した件数
 */
export function commitBattleComboBonusesToRun() {
  const delta = Math.max(0, Math.floor(Number(gameState.comboBonusesInBattle) || 0));
  gameState.comboBonusesInBattle = 0;
  if (delta <= 0 || gameState.isTutorialMode || Number(gameState.runDifficulty ?? 1) < 1) {
    return 0;
  }
  gameState.runTotalComboBonuses = (gameState.runTotalComboBonuses || 0) + delta;
  return delta;
}

/**
 * パネルがゴールした瞬間の技巧・1依頼内カウンタ実績を記録する。
 * @param {object|null} moveData 使用した移動カードデータ
 * @param {{ x?: number, z?: number }|null} [fallbackVec=null] pendingVec 等のフォールバック移動ベクトル
 */
export function recordGoalTrickAchievements(moveData, fallbackVec = null) {
  updateTrickRecord('goals_in_turn', gameState.goalsThisTurn || 0);
  if (!moveData) return;
  if (moveData.type === 'translate') {
    const execVec = moveData.executedVec || fallbackVec;
    const dx = Math.abs(Math.round(execVec?.x || 0));
    const dz = Math.abs(Math.round(execVec?.z || 0));
    if (dx > 0 && dz === 0) incrementTrickRecord('horizontal_only_goal_in_run', 1);
    if (dx === 0 && dz > 0) incrementTrickRecord('vertical_only_goal_in_run', 1);
    updateTrickRecord('long_translate_goal', dx + dz);
  } else if (moveData.type === 'rotate' && moveData.angle === 180) {
    incrementTrickRecord('rotate180_goal_in_run', 1);
  } else if (moveData.type === 'reflect') {
    if (moveData.axisType === '-' || moveData.axisType === '|') {
      incrementTrickRecord('ortho_mirror_goal_in_run', 1);
    }
    if (moveData.axisType === '/' || moveData.axisType === '\\') {
      incrementTrickRecord('diag_mirror_goal_in_run', 1);
    }
    if (gameState.usedRotateThisTurn) {
      updateTrickRecord('rotate_then_mirror_goal', true);
    }
  }
}

/**
 * ステージ勝利確定時（showStageClear 冒頭・一時カード除去前）の実績・ラン統計を記録する。
 * @param {{ stageMaxTurns?: number, emptyHand?: boolean }} [options]
 */
export function recordStageClearAchievements({ stageMaxTurns, emptyHand = false } = {}) {
  if (gameState.isTutorialMode) return;

  const translateUses = gameState.translateUsesInBattle || 0;
  const rotateUses = gameState.rotateUsesInBattle || 0;
  const reflectUses = gameState.reflectUsesInBattle || 0;
  const otherUses = gameState.otherUsesInBattle || 0;
  const isRankedRun = Number(gameState.runDifficulty ?? 1) >= 1;

  if (translateUses > 0 && rotateUses === 0 && reflectUses === 0 && otherUses === 0) {
    updateTrickRecord('only_translate_clear', true);
  }
  if (translateUses === 0 && isRankedRun) {
    gameState.runTotalNoTranslateClears = (gameState.runTotalNoTranslateClears || 0) + 1;
  }
  if (rotateUses > 0) {
    updateTrickRecord('rotate_uses_in_battle', rotateUses);
  }
  if ((gameState.destroyInBattle || 0) > 0) {
    updateTrickRecord('destroy_in_battle', gameState.destroyInBattle);
  }
  if (gameState.isBossStage) {
    const statusCount = countStatusCardsInBattle();
    if (statusCount > 0) {
      updateTrickRecord('boss_win_status_count', statusCount);
    }
  }
  const resolvedMaxTurns = Number.isFinite(Number(stageMaxTurns))
    ? Number(stageMaxTurns)
    : getEffectiveMaxTurns();
  if (gameState.currentTurn < resolvedMaxTurns) {
    const parDiff = resolvedMaxTurns - gameState.currentTurn;
    if (parDiff >= 3) {
      incrementTrickRecord('under_par>=3_in_run', 1);
    }
    if (isRankedRun) {
      gameState.runTotalUnderPar = (gameState.runTotalUnderPar || 0) + 1;
    }
  }
  if (gameState.clearedWithEmptyHandInStage || emptyHand || (gameState.handCards?.length || 0) === 0) {
    updateTrickRecord('clear_with_empty_hand', true);
  }
  if (gameState.isBossStage || gameState.currentMapNodeType === 'hard') {
    updateTrickRecord('win_hard_or_boss_hp', gameState.currentHP, true); // true = isMin
  }
}

/**
 * スキル5『プレディクション』が対象移動カードに対して有効か判定する
 * （ターン最初に使用する移動カード＝そのターンにまだ平行・回転・対称移動を使用していない場合のみ有効）
 */
export function isPredictionActiveForMoveCard(cardData) {
  if (!cardData) return false;
  if (!gameState.isTutorialMode && getSkillCount(5) <= 0) return false;
  const isMoveKind = ['平行移動', '回転移動', '対称移動'].includes(cardData['種類'])
    || ['translate', 'rotate', 'reflect'].includes(cardData.type);
  if (!isMoveKind) return false;
  if (gameState.isTutorialMode) return true;
  return !gameState.usedTranslateThisTurn
    && !gameState.usedRotateThisTurn
    && !gameState.usedReflectThisTurn;
}

export function getEffectiveMaxEnergy() {
  const bonus = getSkillCount(17) + getSkillCount(18) + getSkillCount(19) + getSkillCount(20) + getSkillCount(21) + getSkillCount(22);
  return INITIAL_ENERGY + bonus;
}

export function getTurn1SupportEnergyBonus() {
  if (gameState.isTutorialMode || !Array.isArray(gameState.activeUpgradeIds)) return 0;
  let bonus = 0;
  if (gameState.activeUpgradeIds.includes('sup_11')) bonus += 2;
  if (gameState.activeUpgradeIds.includes('sup_24')) bonus += 2;
  return bonus;
}

export function getEffectiveMaxTurns(baseMaxTurns) {
  const stageData = getCurrentStageData();
  const resolvedBase = Number.isFinite(Number(baseMaxTurns))
    ? Number(baseMaxTurns)
    : Number(stageData?.maxTurns ?? STAGE_DATA[0]?.maxTurns ?? 5);
  const diffMod = Number(getDifficultyConfig(gameState.runDifficulty ?? 1)?.turnLimitMod || 0);
  const supMod = Array.isArray(gameState.activeUpgradeIds) && gameState.activeUpgradeIds.includes('sup_09') ? 2 : 0;
  const ruleMod = Array.isArray(gameState.bossActiveRules) && gameState.bossActiveRules.some(r => r.id === 'rule_16') ? -1 : 0;
  const skillDelta = getSkillCount(30) * 1 + getSkillCount(31) * 2 - getSkillCount(17) * 2;
  return max(1, resolvedBase + diffMod + supMod + ruleMod + skillDelta);
}

export function getEndTurnHandLimit() {
  const supBonus = Array.isArray(gameState.activeUpgradeIds) && gameState.activeUpgradeIds.includes('sup_25') ? 1 : 0;
  return min(MAX_HAND_IN_TURN, max(1, BASE_END_TURN_HAND_LIMIT - getSkillCount(21) + getSkillCount(52) + supBonus));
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
    parsed.specialType = parsed.id === CARD_ID_TELEPORT ? 'teleport' : 'other';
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

/**
 * カード使用時の実消費エナジーとコスト内訳を、減算前に1回で確定する。
 * - 「全エナジー」カードは引数 currentEnergy（0以上）をそのまま消費量として確定するため、
 *   減算タイミングや後続処理からの再参照に依存しない。
 * - 使用不可カード（'-'）は effCost: null / actualSpent: 0 を安全に返す。
 * - スイングバイ判定用の effCostWithoutSwing も同一の割引・増加（スキル33・ボトルネック等）で算出する。
 */
export function getCardPlayCostSnapshot(cardData, currentEnergy = gameState.currentEnergy) {
  const safeEnergy = max(0, Number.isFinite(Number(currentEnergy)) ? Number(currentEnergy) : 0);
  if (!cardData || cardData.isUnplayable || cardData.unplayable || cardData['コスト'] === '-') {
    return {
      isPlayable: false,
      isAllEnergy: false,
      isZeroCost: false,
      baseCost: null,
      preZeroCost: null,
      effCost: null,
      effCostWithoutSwing: null,
      actualSpent: 0,
    };
  }
  const isAllEnergy = Boolean(cardData.isAllEnergy || cardData['コスト'] === '全エナジー');
  if (isAllEnergy) {
    return {
      isPlayable: gameState.isTutorialMode || safeEnergy >= 1,
      isAllEnergy: true,
      isZeroCost: false,
      baseCost: null,
      preZeroCost: safeEnergy,
      effCost: safeEnergy,
      effCostWithoutSwing: safeEnergy,
      actualSpent: gameState.isTutorialMode ? 0 : safeEnergy,
    };
  }
  const turnNum = gameState.currentTurn;
  const kind = cardData['種類'];
  const baseCost = cardData.baseCost !== undefined && cardData.baseCost !== null
    ? cardData.baseCost
    : (parseInt(cardData['コスト'], 10) || 0);
  const commonDiscount = (cardData.costDiscount || 0)
    + ((turnNum === 1 && kind === '特殊' && !gameState.usedSpecialTurn1) ? getSkillCount(33) : 0);
  const penalty = cardData.id !== 102 ? getInefficiencyCount() : 0;
  const swingDiscount = (gameState.swingByCharges > 0 && (kind === '平行移動' || kind === '対称移動'))
    ? gameState.swingByCharges
    : 0;
  const preZeroWithoutSwing = max(0, baseCost - commonDiscount + penalty);
  const preZeroCost = max(0, baseCost - (commonDiscount + swingDiscount) + penalty);
  const isZeroCost = isZeroCostSkillActiveFor(cardData);
  const effCost = isZeroCost ? 0 : preZeroCost;
  const effCostWithoutSwing = isZeroCost ? 0 : preZeroWithoutSwing;
  const actualSpent = gameState.isTutorialMode ? 0 : min(safeEnergy, effCost);
  return {
    isPlayable: true,
    isAllEnergy: false,
    isZeroCost,
    baseCost,
    preZeroCost,
    effCost,
    effCostWithoutSwing,
    actualSpent,
  };
}

export function getPreZeroCost(cardData) {
  return getCardPlayCostSnapshot(cardData).preZeroCost;
}

export function getEffectiveCost(cardData) {
  return getCardPlayCostSnapshot(cardData).effCost;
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
  gameState.rebootDamageImmuneUntilNextTurn = false;
  gameState.cardsPlayedThisTurn = 0;
  gameState.energyUsedThisTurn = false;
  gameState.usedTranslateThisTurn = false;
  gameState.usedRotateThisTurn = false;
  gameState.usedReflectThisTurn = false;
  gameState.usedMirrorDrawThisTurn = false;
  gameState.usedTrinityThisTurn = false;
  gameState.usedBackupPowerInStage = false;
  gameState.movedPanelUidsThisTurn = [];
  gameState.multitaskTriggeredThisTurn = false;
  gameState.goalsThisTurn = 0;
  gameState.rotateUsesThisTurn = 0;
  gameState.reflectUsesThisTurn = 0;
  gameState.usedMirrorChargeThisTurn = false;
  gameState.distinctMirrorAxesThisTurn = [];
  gameState.energySpentThisTurn = 0;
  gameState.rule12TriggeredThisTurn = false;
  gameState.specialFloorProcessedThisTurn = false;
  ruleHooks.updateSkillHUD();
  if (hasActiveStageRule('rule_12')) ruleHooks.updateBossHUD();
}

export function resetStageSkillFlags(options = {}) {
  const preserveSupplyCapsules = Boolean(options?.preserveSupplyCapsules);
  resetTurnSkillFlags();
  gameState.usedSpecialTurn1 = false;
  gameState.usedTranslateTurn1 = false;
  gameState.usedRotateTurn1 = false;
  gameState.usedReflectTurn1 = false;
  gameState.swingByCharges = 0;
  gameState.stageCardsPlayedCount = 0;
  gameState.bossNoGoalStreak = 0;
  gameState.stageTempCardSeq = 0;
  gameState.activeObstacleSpecs = [];
  gameState.specialFloors = [];
  if (!preserveSupplyCapsules) {
    clearSupplyCapsules();
  }
  gameState.translateUsesInBattle = 0;
  gameState.rotateUsesInBattle = 0;
  gameState.reflectUsesInBattle = 0;
  gameState.otherUsesInBattle = 0;
  gameState.destroyInBattle = 0;
  gameState.statusDrawnInBattle = 0;
  gameState.comboBonusesInBattle = 0;
  gameState.clearedWithEmptyHandInStage = false;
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
      if (isGain && mod.energy > 0 && gameState.currentPhase !== PHASE.TITLE && !gameState.isTutorialMode) {
        ruleHooks.spawnEnergyRecoveryParticles({ skillId: id, amount: mod.energy });
      }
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
  const cardId = cardData.cardId ?? cardData.id;
  const canAfford = (cardData.isAllEnergy || cardData['コスト'] === '全エナジー')
    ? (gameState.isTutorialMode || gameState.currentEnergy >= 1)
    : (gameState.isTutorialMode || gameState.currentEnergy >= getEffectiveCost(cardData));
  if (!canAfford) return false;
  if (cardId === CARD_ID_TELEPORT && typeof ruleHooks.hasValidTeleportTarget === 'function') {
    return Boolean(ruleHooks.hasValidTeleportTarget());
  }
  return true;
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

const OBSTACLE_WARP_RULE_IDS = new Set([
  'rule_22', 'rule_23', 'rule_24', 'rule_25', 'rule_26', 'rule_27', 'rule_28',
  'rule_33', 'rule_34', 'rule_35',
]);

/**
 * 戦闘中バッジ表示用：ターン経過を伴う特殊ルールの進捗ラベルを返す
 * 対象外ルールやチュートリアル中は null を返す
 * @param {string|{id?:string}} ruleOrId
 * @returns {{ text: string, isActive: boolean } | null}
 */
export function getStageRuleProgressInfo(ruleOrId) {
  if (gameState.isTutorialMode) return null;
  const id = typeof ruleOrId === 'string' ? ruleOrId : ruleOrId?.id;
  if (!id) return null;

  const turn = max(1, Number(gameState.currentTurn) || 1);

  if (id === 'rule_01' || id === 'rule_02') {
    const threshold = id === 'rule_02' ? 4 : 5;
    if ((gameState.bossGoalsThisTurn || 0) > 0) {
      return { text: `(0/${threshold})`, isActive: false };
    }
    const streak = max(0, Number(gameState.bossNoGoalStreak) || 0);
    if (streak >= threshold) {
      return { text: '(発動中!)', isActive: true };
    }
    return { text: `(${streak}/${threshold})`, isActive: streak === threshold - 1 };
  }

  if (id === 'rule_04' || id === 'rule_11' || id === 'rule_13') {
    const mod = turn % 4;
    return { text: `(${mod}/4)`, isActive: mod === 3 };
  }

  if (id === 'rule_06' || id === 'rule_09' || id === 'rule_30') {
    const mod = turn % 3;
    return { text: `(${mod}/3)`, isActive: mod === 2 };
  }

  if (id === 'rule_08') {
    const mod = max(0, Number(gameState.stageCardsPlayedCount) || 0) % 6;
    return { text: `(${mod}/6)`, isActive: mod === 5 };
  }

  if (id === 'rule_12') {
    if (gameState.rule12TriggeredThisTurn) {
      return { text: '(済)', isActive: false };
    }
    const spent = max(0, Number(gameState.energySpentThisTurn) || 0);
    if (spent >= 4) {
      return { text: '(発動中!)', isActive: true };
    }
    return { text: `(${spent}/4)`, isActive: spent === 3 };
  }

  if (id === 'rule_16' || id === 'rule_17') {
    const maxTurns = max(1, Number(getEffectiveMaxTurns(getCurrentStageData().maxTurns)) || 1);
    if (turn > maxTurns) {
      return { text: '(発動中!)', isActive: true };
    }
    return { text: `(${turn}/${maxTurns})`, isActive: turn === maxTurns };
  }

  if (id === 'rule_18' || id === 'rule_19') {
    const interval = 2;
    const rawCd = Number(gameState.bossSpawnCountdown);
    const cd = Number.isFinite(rawCd) ? max(0, rawCd) : interval;
    const elapsed = max(0, min(interval, interval - cd));
    return { text: `(${elapsed}/${interval})`, isActive: cd <= 1 };
  }

  if (OBSTACLE_WARP_RULE_IDS.has(id)) {
    const specs = Array.isArray(gameState.activeObstacleSpecs) ? gameState.activeObstacleSpecs : [];
    const remValues = specs
      .map(sp => Number(sp?.remainingTurns))
      .filter(v => Number.isFinite(v));
    const rem = remValues.length > 0 ? max(0, min(OBSTACLE_WARP_INTERVAL_TURNS, min(...remValues))) : OBSTACLE_WARP_INTERVAL_TURNS;
    const elapsed = max(0, min(OBSTACLE_WARP_INTERVAL_TURNS, OBSTACLE_WARP_INTERVAL_TURNS - rem));
    return { text: `(${elapsed}/${OBSTACLE_WARP_INTERVAL_TURNS})`, isActive: rem <= 1 };
  }

  return null;
}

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
    const spawnIntervalTurns = hasActiveStageRule('rule_19') || hasActiveStageRule('rule_18')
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

    const byRank = new Map();
    for (const r of candidates) {
      const rk = r['危険度ランク'];
      if (!byRank.has(rk)) byRank.set(rk, []);
      byRank.get(rk).push(r);
    }

    const rankEntries = Array.from(byRank.entries()).map(([rank, list]) => ({
      rank,
      list,
      w: Math.max(0, Number(weights[rank] ?? 0)),
    }));
    const positiveRanks = rankEntries.filter((e) => e.w > 0);
    const activeRanks = positiveRanks.length > 0
      ? positiveRanks
      : rankEntries.map((e) => ({ ...e, w: 1 }));

    const totalRankW = activeRanks.reduce((acc, e) => acc + e.w, 0);
    let roll = sRnd() * totalRankW;
    let chosenRankEntry = activeRanks[activeRanks.length - 1];
    for (const entry of activeRanks) {
      roll -= entry.w;
      if (roll <= 0) {
        chosenRankEntry = entry;
        break;
      }
    }

    const rankCandidates = chosenRankEntry.list;
    const chosen = rankCandidates[min(rankCandidates.length - 1, M.floor(sRnd() * rankCandidates.length))];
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
  let count = turnNum === 1 ? BASE_DRAW_COUNT : 1;
  if (turnNum === 1 && !gameState.isTutorialMode && Array.isArray(gameState.activeUpgradeIds)) {
    if (gameState.activeUpgradeIds.includes('sup_10')) count += 2;
    if (gameState.activeUpgradeIds.includes('sup_23')) count += 2;
  }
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
    const rawPool = typeof ruleHooks.getCardPool === 'function'
      ? ruleHooks.getCardPool()
      : CARD_MASTER.filter((c) => c['種類'] !== '状態異常' && c.isDefault);
    const basePool = Array.isArray(rawPool)
      ? rawPool.filter((c) => c && c['種類'] !== '状態異常')
      : [];
    const kindPool = basePool.filter((c) => c['種類'] === kind);
    const pool = kindPool.length > 0 ? kindPool : basePool;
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
  gameState.destroyInBattle = (gameState.destroyInBattle || 0) + 1;
  // destroy_in_battle はステージ勝利確定時（showStageClear）に記録する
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
      ruleHooks.spawnEnergyRecoveryParticles({ skillId: 51, amount: gain });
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
    ruleHooks.spawnEnergyRecoveryParticles({ skillId: 41, amount: 2 });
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
    // ▼ 追加: コスト割引を直ちにテクスチャへ反映させる
    if (typeof ruleHooks.refreshCardVisual === 'function') {
      ruleHooks.refreshCardVisual(chosen);
    }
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
    const resolvedCost = costContext ?? getCardPlayCostSnapshot(usedCardData);
    const isZeroCost = resolvedCost.isZeroCost;
    const effCost = resolvedCost.effCost;
    const effCostWithoutSwing = resolvedCost.effCostWithoutSwing;
    if (!isZeroCost && effCostWithoutSwing !== null && effCost !== null && effCostWithoutSwing > effCost) {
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
  if (kind === '平行移動') {
    gameState.usedTranslateThisTurn = true;
    gameState.translateUsesInBattle = (gameState.translateUsesInBattle || 0) + 1;
  }
  if (kind === '回転移動') {
    gameState.usedRotateThisTurn = true;
    gameState.rotateUsesInBattle = (gameState.rotateUsesInBattle || 0) + 1;
    gameState.rotateUsesThisTurn = (gameState.rotateUsesThisTurn || 0) + 1;
    updateTrickRecord('rotate_uses_in_turn', gameState.rotateUsesThisTurn);
    if (getSkillCount(36)) {
      gameState.swingByCharges += getSkillCount(36);
      ruleHooks.flashSkillHUD(36);
      extraLogs.push(`【スイングバイ】次の平行/対称コスト-${gameState.swingByCharges}`);
    }
  }
  if (kind === '対称移動') {
    gameState.usedReflectThisTurn = true;
    gameState.reflectUsesThisTurn = (gameState.reflectUsesThisTurn || 0) + 1;
    gameState.reflectUsesInBattle = (gameState.reflectUsesInBattle || 0) + 1;
    if (!Array.isArray(gameState.distinctMirrorAxesThisTurn)) {
      gameState.distinctMirrorAxesThisTurn = gameState.distinctMirrorAxesThisTurn instanceof Set
        ? Array.from(gameState.distinctMirrorAxesThisTurn)
        : [];
    }
    if (usedCardData.axisType && !gameState.distinctMirrorAxesThisTurn.includes(usedCardData.axisType)) {
      gameState.distinctMirrorAxesThisTurn.push(usedCardData.axisType);
    }
    updateTrickRecord('distinct_mirror_axes_in_turn', gameState.distinctMirrorAxesThisTurn.length);
    if (getSkillCount(37) && !gameState.usedMirrorDrawThisTurn) {
      gameState.usedMirrorDrawThisTurn = true;
      const drawn = ruleHooks.drawCard(extraLogs);
      ruleHooks.updateCardPositions();
      ruleHooks.flashSkillHUD(37);
      if (drawn) extraLogs.push('【ミラードロー】1枚ドロー');
    }
    if (getSkillCount(39) && gameState.reflectUsesThisTurn === 2 && !gameState.usedMirrorChargeThisTurn) {
      gameState.usedMirrorChargeThisTurn = true;
      const gain = getSkillCount(39);
      if (!gameState.isTutorialMode) {
        gameState.currentEnergy += gain;
        ruleHooks.updateEnergyUI();
        ruleHooks.spawnEnergyRecoveryParticles({ skillId: 39, amount: gain });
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
  
  if (kind !== '平行移動' && kind !== '回転移動' && kind !== '対称移動') {
    gameState.otherUsesInBattle = (gameState.otherUsesInBattle || 0) + 1;
  }
  gameState.energySpentThisTurn = (gameState.energySpentThisTurn || 0) + actualEnergySpent;
  updateTrickRecord('energy_spent_in_turn', gameState.energySpentThisTurn);
  updateTrickRecord('cards_in_turn', gameState.cardsPlayedThisTurn);
  if (gameState.usedTranslateThisTurn && gameState.usedRotateThisTurn && gameState.usedReflectThisTurn) {
    updateTrickRecord('three_types_in_turn', true);
  }

  ruleHooks.refreshAllHandCardVisuals();
  ruleHooks.updateSkillHUD();
  if (hasActiveStageRule('rule_08') || hasActiveStageRule('rule_12')) ruleHooks.updateBossHUD();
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
 * 状態異常カード「データ侵食」（ID 105）の変化先候補プールを返す。
 * - 移動系カード（平行移動・回転移動・対称移動）のみ
 * - レアリティ 'common'（COMMON）のみ
 * - アンロック済み（ruleHooks.getCardPool 経由。未注入時は isDefault === true にフォールバック）
 * - 変化元カードID（oldCardId）と同一IDは除外
 */
export function getDataErosionReplacementCandidates(oldCardId) {
  const rawPool = typeof ruleHooks.getCardPool === 'function'
    ? ruleHooks.getCardPool()
    : CARD_MASTER.filter((c) => c && c.isDefault);
  const safePool = Array.isArray(rawPool) ? rawPool : [];
  const moveKinds = ['平行移動', '回転移動', '対称移動'];
  return safePool.filter((m) => (
    m &&
    moveKinds.includes(m['種類']) &&
    m['レアリティ'] === 'common' &&
    m.id !== oldCardId
  ));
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
    if (!options.suppressEncounter) {
      ruleHooks.onEncounter?.({ cardIds: inserted.map((c) => c.id) });
    }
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
    logs.push(`【オーバーロード】山札に「過負荷」を${overloadStacks * 2}枚混入`);
  }

  const ruleChecks = [
    ['rule_03', [108, 108, 108], '【通信妨害α】山札に「ノイズ」を3枚混入'],
    ['rule_04', [108], '【通信妨害β】山札に「ノイズ」を1枚混入'],
    ['rule_05', [107, 107, 107, 107, 107], '【データインジェクションα】山札に「ジャンクデータ」を5枚混入'],
    ['rule_06', [107, 107], '【データインジェクションβ】山札に「ジャンクデータ」を2枚混入'],
    ['rule_07', [104, 104], '【ヒートコアα】山札に「熱暴走」を2枚混入'],
    ['rule_09', [103], '【フリーズ】山札に「凍結」を1枚混入'],
    ['rule_10', [102, 102, 102], '【データ細分化】山札に「ボトルネック」を3枚混入'],
    ['rule_29', [105, 105], '【データ侵食プロトコルα】山札に「データ侵食」を2枚混入'],
    ['rule_30', [105, 105, 105], '【データ侵食プロトコルβ】山札に「データ侵食」を3枚混入'],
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
    logs.push('【ダークパッケージ】山札にランダムな状態異常を4枚混入');
  }

  if (injectIds.length > 0) {
    injectTempCardsIntoDrawPile(injectIds, { isStageStartInjection: true });
  }
  return logs;
}

/**
 * ターン終了時に各妨害フィールドのワープ残りターンを1減算する（5 → 4 → 3 → 2 → 1 → 0）。
 * 0以下になったフィールドのインデックス配列を返す（呼び出し元でワープ座標を再抽選する）。
 */
export function tickObstacleWarpTimers() {
  if (gameState.isTutorialMode || !Array.isArray(gameState.activeObstacleSpecs) || gameState.activeObstacleSpecs.length === 0) {
    return [];
  }
  const warpingIndices = [];
  let updatedNonWarp = false;
  gameState.activeObstacleSpecs.forEach((spec, idx) => {
    if (!spec) return;
    const prev = Number.isFinite(Number(spec.remainingTurns)) ? Number(spec.remainingTurns) : OBSTACLE_WARP_INTERVAL_TURNS;
    const next = prev - 1;
    if (next <= 0) {
      spec.remainingTurns = 0;
      warpingIndices.push(idx);
    } else {
      spec.remainingTurns = next;
      updatedNonWarp = true;
    }
  });
  if (updatedNonWarp) {
    ruleHooks.updateObstacleTurnVisuals?.();
  }
  return warpingIndices;
}

/**
 * ターン開始時の特殊条件（定期混入・規定ターン超過後効果）を処理する
 */
export function applyTurnStartStageRules(newTurn, logs = []) {
  if (gameState.isTutorialMode) return logs;
  if (hasActiveStageRule('rule_04') && newTurn % 4 === 0) {
    injectTempCardsIntoDrawPile([108]);
    logs.push('【通信妨害β】山札に「ノイズ」を1枚混入');
  }
  if (hasActiveStageRule('rule_06') && newTurn % 3 === 0) {
    injectTempCardsIntoDrawPile([107, 107]);
    logs.push('【データインジェクションβ】山札に「ジャンクデータ」を2枚混入');
  }
  if (hasActiveStageRule('rule_09') && newTurn % 3 === 0) {
    injectTempCardsIntoDrawPile([103]);
    logs.push('【フリーズ】山札に「凍結」を1枚混入');
  }
  if (hasActiveStageRule('rule_11') && newTurn >= 4 && newTurn % 4 === 0) {
    injectTempCardsIntoDrawPile([101, 101]);
    logs.push('【トロイの木馬】山札に「ウイルス」を2枚混入');
  }
  if (hasActiveStageRule('rule_13') && newTurn % 4 === 0) {
    const allStatusIds = [100, 101, 102, 103, 104, 105, 106, 107, 108];
    const pickedId = allStatusIds[M.floor(sRnd() * allStatusIds.length)];
    injectTempCardsIntoDrawPile([pickedId]);
    logs.push('【ダークパッケージ】山札にランダムな状態異常を1枚混入');
  }
  if (hasActiveStageRule('rule_30') && newTurn >= 3 && newTurn % 3 === 0) {
    injectTempCardsIntoDrawPile([105]);
    logs.push('【データ侵食プロトコルβ】山札に「データ侵食」を1枚混入');
  }

  const maxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  if (newTurn > maxTurns) {
    if (hasActiveStageRule('rule_16')) {
      const lost = min(gameState.playerCredits || 0, 10);
      gameState.playerCredits = max(0, (gameState.playerCredits || 0) - 10);
      ruleHooks.updateCreditsUI();
      logs.push(`【クレジット搾取】規定ターン超過により -${lost}CR`);
    }
    if (hasActiveStageRule('rule_17')) {
      injectTempCardsIntoDrawPile([107]);
      logs.push('【データストーム】山札に「ジャンクデータ」を1枚混入');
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
  logs.push('【暴走】山札に「過負荷」を1枚混入');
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
    logs.push('【ヒートコアβ】カード6枚使用により山札に「熱暴走」を1枚混入');
  }
}

/**
 * 支援アップグレード「再起動契約（sup_15）」の発動判定・復活処理
 * - HPが0以下になったとき、依頼中1度だけ最大HPの60%（端数切捨・最低1）で復活
 * - 当該ステージのバトル山札・手札・捨て札内の状態異常カードを非破壊消去（永続デッキには残る）
 * - 消去後に山札・手札・捨て札がすべて0枚になった場合、または元々0枚だった場合は復活不可
 * - 復活後は次ターン開始移行完了までダメージ無効
 */
export function tryTriggerRebootContract(logs = []) {
  if (gameState.isTutorialMode) return false;
  if (Number(gameState.runDifficulty ?? 1) === 0) return false;
  if (gameState.currentHP > 0) return false;
  if (gameState.rebootDamageImmuneUntilNextTurn) {
    gameState.currentHP = max(1, gameState.currentHP);
    ruleHooks.updateHPUI();
    return true;
  }
  const hasReboot = Array.isArray(gameState.activeUpgradeIds) && gameState.activeUpgradeIds.includes('sup_15');
  if (!hasReboot || gameState.usedRebootContractInRun) return false;

  const isStatusEntry = (c) => Boolean(c && (c['種類'] === '状態異常' || c['レアリティ'] === 'status' || c.type === 'status'));
  const totalCardsBefore = (gameState.drawPile?.length || 0) + (gameState.handCards?.length || 0) + (gameState.discardPile?.length || 0);
  if (totalCardsBefore === 0) return false;

  let removedStatusCount = 0;
  if (Array.isArray(gameState.drawPile)) {
    const before = gameState.drawPile.length;
    gameState.drawPile = gameState.drawPile.filter((c) => !isStatusEntry(c));
    removedStatusCount += before - gameState.drawPile.length;
  }
  if (Array.isArray(gameState.discardPile)) {
    const before = gameState.discardPile.length;
    gameState.discardPile = gameState.discardPile.filter((c) => !isStatusEntry(c));
    removedStatusCount += before - gameState.discardPile.length;
  }
  if (Array.isArray(gameState.handCards)) {
    const keptHand = [];
    for (const mesh of gameState.handCards) {
      if (isStatusEntry(mesh?.userData)) {
        removedStatusCount += 1;
        if (typeof ruleHooks.removeHandCardSilently === 'function') {
          ruleHooks.removeHandCardSilently(mesh);
        }
      } else {
        keptHand.push(mesh);
      }
    }
    gameState.handCards = keptHand;
  }

  const totalCardsAfter = (gameState.drawPile?.length || 0) + (gameState.handCards?.length || 0) + (gameState.discardPile?.length || 0);
  if (totalCardsAfter === 0) {
    ruleHooks.updateDeckUI();
    ruleHooks.refreshAllHandCardVisuals();
    ruleHooks.updateCardPositions();
    return false;
  }

  gameState.usedRebootContractInRun = true;
  gameState.rebootDamageImmuneUntilNextTurn = true;
  const reviveHp = max(1, M.floor((Number(gameState.maxHP) || 1) * 0.6));
  gameState.currentHP = reviveHp;
  ruleHooks.updateHPUI('heal');
  ruleHooks.updateDeckUI();
  ruleHooks.refreshAllHandCardVisuals();
  ruleHooks.updateCardPositions();
  const statusNote = removedStatusCount > 0 ? `・状態異常${removedStatusCount}枚を消去` : '';
  logs.push(`【再起動契約】システム再起動！HP ${reviveHp} で復活${statusNote}（次ターン開始までダメージ無効）`);
  return true;
}

export const SPECIAL_FLOOR_STATUS_CARD_IDS = [100, 101, 102, 103, 104, 105, 106, 107, 108];

/**
 * 有効な特殊条件（grp_floor）から特殊床の配置スペック一覧を生成する
 */
export function getSpecialFloorConfigsForRules(rules = gameState.bossActiveRules) {
  const specs = [];
  for (const r of rules || []) {
    if (!r?.id) continue;
    const cfg = SPECIAL_FLOOR_CONFIGS[r.id];
    if (!cfg) continue;
    const items = Array.isArray(cfg) ? cfg : [cfg];
    for (const item of items) {
      if (!item) continue;
      specs.push({
        ruleId: r.id,
        floorType: item.floorType,
        w: item.width,
        d: item.depth,
        count: item.count,
      });
    }
  }
  return specs;
}

function checkPanelOverlapSpecialFloor(panel, floor) {
  if (typeof ruleHooks.doesPolygonOverlapRect === 'function') {
    return ruleHooks.doesPolygonOverlapRect(panel, floor);
  }
  return fallbackDoesPolyOverlapRect(
    toPlainPoly2D(panel),
    Number(floor.x),
    Number(floor.z),
    Number(floor.w ?? floor.width ?? 1),
    Number(floor.d ?? floor.depth ?? floor.height ?? 1)
  );
}

/**
 * ターン終了フェーズ開始時の特殊床ペナルティ判定・適用
 * - 盤面に残存する各パネルについて、交差面積 > 0 で重なる特殊床を種別ごとに最大1回のみ適用
 *   （同一パネルがダメージグリッドとエラーグリッドの両方に同時接触した場合、両方発動する）
 * - ダメージグリッド: HP -1（HP 0以下かつ再起動契約不可で即ゲームオーバー）
 * - エラーグリッド: ID 100〜108 から一様ランダム抽選し山札のランダム位置へ挿入
 */
export function evaluateSpecialFloorTurnEndPenalties(turnEndLogs = [], options = {}) {
  if (gameState.isTutorialMode || !Array.isArray(gameState.specialFloors) || gameState.specialFloors.length === 0) {
    return { isGameOver: false, triggeredCount: 0, results: [] };
  }
  const activePanels = options.panels
    ?? (typeof ruleHooks.getActiveBoardPanels === 'function'
      ? ruleHooks.getActiveBoardPanels()
      : (gameState.panelMeshes || []).filter((p) => p && (Array.isArray(p) || p.visible !== false)));
  if (!Array.isArray(activePanels) || activePanels.length === 0) {
    return { isGameOver: false, triggeredCount: 0, results: [] };
  }

  let triggeredCount = 0;
  const results = [];
  for (const panel of activePanels) {
    if (!panel || (!Array.isArray(panel) && panel.visible === false)) continue;
    const hitDamageFloor = gameState.specialFloors.find(
      (floor) => floor?.floorType === 'damage' && checkPanelOverlapSpecialFloor(panel, floor)
    );
    const hitErrorFloor = gameState.specialFloors.find(
      (floor) => floor?.floorType === 'error' && checkPanelOverlapSpecialFloor(panel, floor)
    );

    if (hitDamageFloor && !gameState.rebootDamageImmuneUntilNextTurn) {
      ruleHooks.damageHP(1);
      ruleHooks.onSpecialFloorTriggered?.({ panel, floor: hitDamageFloor, floorType: 'damage', damage: 1 });
      turnEndLogs.push('【ダメージグリッド】1ダメージ');
      triggeredCount += 1;
      results.push({ panel, floor: hitDamageFloor, floorType: 'damage', damage: 1 });
      if (gameState.currentHP <= 0 && !tryTriggerRebootContract(turnEndLogs)) {
        return {
          isGameOver: true,
          gameOverReason: 'HP 0（ダメージグリッド）',
          triggeredCount,
          results,
        };
      }
    }
    if (hitErrorFloor) {
      const pickedId = SPECIAL_FLOOR_STATUS_CARD_IDS[
        min(SPECIAL_FLOOR_STATUS_CARD_IDS.length - 1, M.floor(sRnd() * SPECIAL_FLOOR_STATUS_CARD_IDS.length))
      ];
      const isDiscoveredMode = Number(gameState.runDifficulty ?? 1) >= 1;
      const inserted = injectTempCardsIntoDrawPile([pickedId], { suppressEncounter: !isDiscoveredMode });
      const cardName = inserted[0]?.['カード名'] || getCardMasterById(pickedId)['カード名'] || '状態異常';
      ruleHooks.onSpecialFloorTriggered?.({
        panel,
        floor: hitErrorFloor,
        floorType: 'error',
        cardId: pickedId,
        cardName,
      });
      turnEndLogs.push(`【エラーグリッド】山札に「${cardName}」を1枚混入`);
      triggeredCount += 1;
      results.push({ panel, floor: hitErrorFloor, floorType: 'error', cardId: pickedId, cardName });
    }
  }
  return { isGameOver: false, triggeredCount, results };
}

export function evaluateTurnEndRules(options = {}) {
  const turnEndLogs = [];
  const currentTurn = gameState.currentTurn;
  const maxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);

  // 1. 特殊床ペナルティ判定・適用（未処理時のみ）
  if (!gameState.specialFloorProcessedThisTurn) {
    const sfRes = evaluateSpecialFloorTurnEndPenalties(turnEndLogs, options);
    if (sfRes.isGameOver) {
      return {
        isGameOver: true,
        gameOverReason: sfRes.gameOverReason || 'HP 0（ダメージグリッド）',
        turnEndLogs,
      };
    }
  }

  // 3. 手札内「ショート」（ID 100）のターン終了時1ダメージ処理
  if (!gameState.isTutorialMode && !gameState.rebootDamageImmuneUntilNextTurn) {
    const shortCount = gameState.handCards.filter((c) => c.userData.id === 100).length;
    if (shortCount > 0) {
      ruleHooks.damageHP(shortCount);
      turnEndLogs.push(`【ショート】${shortCount}ダメージ`);
      if (gameState.currentHP <= 0 && !tryTriggerRebootContract(turnEndLogs)) {
        return { isGameOver: true, gameOverReason: 'HP 0（ショート）', turnEndLogs };
      }
    }
  }
  if (!gameState.isTutorialMode && !gameState.rebootDamageImmuneUntilNextTurn && getSkillCount(18) && gameState.currentEnergy > 0) {
    const dmg = getSkillCount(18);
    ruleHooks.damageHP(dmg);
    ruleHooks.flashSkillHUD(18);
    turnEndLogs.push(`【クロックアップ】エナジー残ありで${dmg}ダメージ`);
    if (gameState.currentHP <= 0 && !tryTriggerRebootContract(turnEndLogs)) {
      return { isGameOver: true, gameOverReason: 'HP 0（作戦失敗）', turnEndLogs };
    }
  }

  // 4. 規定ターン超過ダメージ処理
  if (!gameState.isTutorialMode && !gameState.rebootDamageImmuneUntilNextTurn && currentTurn >= maxTurns) {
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
        turnEndLogs.push(`【軽量化モジュール】超過ダメージ+${extra}`);
      }
    }
    if (hasActiveStageRule('rule_15')) {
      overtimeDmg += 2;
    } else if (hasActiveStageRule('rule_14')) {
      overtimeDmg += 1;
    }
    ruleHooks.damageHP(overtimeDmg);
    turnEndLogs.push(`規定ターン（${maxTurns}T）終了超過（-${overtimeDmg} HP）`);
    if (gameState.currentHP <= 0 && !tryTriggerRebootContract(turnEndLogs)) {
      return { isGameOver: true, gameOverReason: 'HP 0（規定ターン超過）', turnEndLogs };
    }
  }

  // 5. ボス特殊条件のターン終了時効果（rule_01/02 自己修復プロトコル・rule_12 過電流）
  if (!gameState.isTutorialMode && gameState.isBossStage) {
    if (gameState.bossGoalsThisTurn > 0) {
      gameState.bossNoGoalStreak = 0;
    } else {
      gameState.bossNoGoalStreak = (gameState.bossNoGoalStreak || 0) + 1;
      const regenThreshold = hasActiveStageRule('rule_02')
        ? 4
        : hasActiveStageRule('rule_01')
          ? 5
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
          `【${ruleLabel}】${gameState.bossNoGoalStreak}T連続ゴールなし：ボスHP+1`
        );
      }
    }
  }
  if (
    !gameState.isTutorialMode &&
    hasActiveStageRule('rule_12') &&
    !gameState.rule12TriggeredThisTurn &&
    (gameState.energySpentThisTurn || 0) >= 4 &&
    gameState.currentHP > 0
  ) {
    gameState.rule12TriggeredThisTurn = true;
    injectTempCardsIntoDrawPile([100, 100, 100]);
    turnEndLogs.push('【過電流】山札に「ショート」を3枚混入');
  }
  return { isGameOver: false, turnEndLogs };
}

/**
 * 盤面満杯（3枚）かつ定期追加カウント0到達時の急速展開α（rule_18）/ β（rule_19）処理
 * - rule_19（急速展開β）：ダメージは与えず、「熱暴走」（ID 104）を temporary: true で山札のランダム位置へ1枚混入
 * - rule_18（急速展開α）：プレイヤーへ1ダメージ（再起動契約の無効中・チュートリアル中は除く）
 * - いずれも bossSpawnCountdown を定期追加間隔（2ターン）へリセットする
 */
export function applyBossFullBoardSpawnPenalty(turnEndLogs = []) {
  if (hasActiveStageRule('rule_19')) {
    const inserted = !gameState.isTutorialMode ? injectTempCardsIntoDrawPile([104]) : [];
    gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 2;
    if (!gameState.isTutorialMode) {
      turnEndLogs.push('【急速展開β】盤面満杯により山札に「熱暴走」を1枚混入');
    }
    return { handled: true, ruleId: 'rule_19', injectedCards: inserted, damaged: false };
  }
  if (hasActiveStageRule('rule_18')) {
    const damaged = !gameState.isTutorialMode && !gameState.rebootDamageImmuneUntilNextTurn;
    if (damaged) ruleHooks.damageHP(1);
    gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 2;
    turnEndLogs.push('【急速展開α】盤面満杯により1ダメージ！');
    return { handled: true, ruleId: 'rule_18', injectedCards: [], damaged };
  }
  return { handled: false, ruleId: null, injectedCards: [], damaged: false };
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
      bonusLogs.push(`オートリロードで引き直し +${reloadAdd}`);
    }
    gameState.totalUndoCount = gameState.maxUndoCount;
    ruleHooks.updateUndoUI();
  }
  return { earnedCredits, clearHealData, bonusLogs, isHardNode };
}

// ============================================================================
// 補給カプセル ドメインロジック（Three.js / DOM 非依存）
// ============================================================================

function clipPolygonAgainstHalfPlane(poly, isInside, intersect) {
  if (!poly || poly.length === 0) return [];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = isInside(cur);
    const prevIn = isInside(prev);
    if (curIn) {
      if (!prevIn) out.push(intersect(prev, cur));
      out.push(cur);
    } else if (prevIn) {
      out.push(intersect(prev, cur));
    }
  }
  return out;
}

function calcPolygonArea2D(poly) {
  if (!poly || poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return abs(sum) * 0.5;
}

function toPlainPoly2D(target) {
  if (!Array.isArray(target)) return [];
  return target
    .map(p => ({ x: Number(p.x ?? p[0]), y: Number(p.y ?? p.z ?? p[1]) }))
    .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
}

function fallbackDoesPolyOverlapRect(poly, rx, rz, rw = 1, rd = 1) {
  if (!poly || poly.length < 3) return false;
  let clipped = poly;
  clipped = clipPolygonAgainstHalfPlane(
    clipped,
    p => p.x >= rx,
    (a, b) => {
      const t = (rx - a.x) / (b.x - a.x || 1e-12);
      return { x: rx, y: a.y + t * (b.y - a.y) };
    }
  );
  clipped = clipPolygonAgainstHalfPlane(
    clipped,
    p => p.x <= rx + rw,
    (a, b) => {
      const t = (rx + rw - a.x) / (b.x - a.x || 1e-12);
      return { x: rx + rw, y: a.y + t * (b.y - a.y) };
    }
  );
  clipped = clipPolygonAgainstHalfPlane(
    clipped,
    p => p.y >= rz,
    (a, b) => {
      const t = (rz - a.y) / (b.y - a.y || 1e-12);
      return { x: a.x + t * (b.x - a.x), y: rz };
    }
  );
  clipped = clipPolygonAgainstHalfPlane(
    clipped,
    p => p.y <= rz + rd,
    (a, b) => {
      const t = (rz + rd - a.y) / (b.y - a.y || 1e-12);
      return { x: a.x + t * (b.x - a.x), y: rz + rd };
    }
  );
  return calcPolygonArea2D(clipped) > 1e-6;
}

function fallbackDoesPolyOverlapCell(poly, cx, cz) {
  return fallbackDoesPolyOverlapRect(poly, cx, cz, 1, 1);
}

function fallbackGetOccupiedCells(target, gridLimit = 10) {
  const poly = toPlainPoly2D(target);
  if (poly.length < 3) return [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minZ) minZ = p.y;
    if (p.y > maxZ) maxZ = p.y;
  }
  const minCx = max(-gridLimit, M.floor(minX));
  const maxCx = min(gridLimit - 1, M.ceil(maxX) - 1);
  const minCz = max(-gridLimit, M.floor(minZ));
  const maxCz = min(gridLimit - 1, M.ceil(maxZ) - 1);
  const cells = [];
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      if (fallbackDoesPolyOverlapCell(poly, cx, cz)) {
        cells.push({ x: cx, z: cz });
      }
    }
  }
  return cells;
}

/**
 * 盤上の補給カプセル状態をすべて消去・リセットする
 */
export function clearSupplyCapsules() {
  gameState.supplyCapsules = [];
  gameState.supplyCapsuleSeq = 0;
}

/**
 * ステージ遷移時に一時増分を含めた UNDO 回数を本来の maxUndoCount へ戻す
 */
export function resetTransientUndoCountToMax() {
  gameState.totalUndoCount = Number(gameState.maxUndoCount) || 3;
  ruleHooks.updateUndoUI();
}

/**
 * ゴール時に補給カプセルを出現させる条件を満たすか判定する
 * - チュートリアルでは出現しない（SIM-00含むシングルモードで出現）
 * - 通常/ハード：残りパネルが1枚以上（最後の1枚ではない）場合に出現
 * - ボス戦：とどめを刺したゴール以外で出現
 */
export function canSpawnSupplyCapsuleOnGoal({
  allCleared = false,
  remainingCount = 0,
  isFinishingBlow = false,
} = {}) {
  if (gameState.isTutorialMode) return false;
  if (gameState.isBossStage) {
    return !isFinishingBlow;
  }
  return !allCleared && remainingCount >= 1;
}

/**
 * 消滅したホール（直前パネル）の占有1×1格子マスから sRnd() でランダムに1マス選び、
 * 4種等確率で補給カプセルを生成して gameState.supplyCapsules に登録する
 */
export function spawnSupplyCapsuleFromHole(holeTarget, options = {}) {
  if (gameState.isTutorialMode || !holeTarget) return null;
  const rng = typeof options?.rng === 'function' ? options.rng : sRnd;
  const cells = typeof ruleHooks.getPolygonOccupiedCells === 'function'
    ? ruleHooks.getPolygonOccupiedCells(holeTarget)
    : fallbackGetOccupiedCells(holeTarget);
  if (!Array.isArray(cells) || cells.length === 0) return null;

  const cell = cells[min(cells.length - 1, M.floor(rng() * cells.length))];
  const type = SUPPLY_CAPSULE_TYPES[min(SUPPLY_CAPSULE_TYPES.length - 1, M.floor(rng() * SUPPLY_CAPSULE_TYPES.length))];
  gameState.supplyCapsuleSeq = (Number(gameState.supplyCapsuleSeq) || 0) + 1;
  const capsule = {
    uid: `cap_${gameState.supplyCapsuleSeq}`,
    type,
    x: cell.x,
    z: cell.z,
  };
  if (!Array.isArray(gameState.supplyCapsules)) gameState.supplyCapsules = [];
  gameState.supplyCapsules.push(capsule);
  return capsule;
}

/**
 * 補給カプセル1個分の効果適用（または満タン時空振り判定）を実行する
 */
export function applySupplyCapsuleEffect(capsule, logs = []) {
  const type = capsule?.type;
  const base = {
    uid: capsule?.uid || '',
    type,
    x: capsule?.x ?? 0,
    z: capsule?.z ?? 0,
    triggered: false,
    floatText: '',
    logText: '',
  };

  if (type === 'hp') {
    if ((Number(gameState.currentHP) || 0) >= (Number(gameState.maxHP) || 0)) {
      const logText = '【補給カプセル】HP満タンのため不発';
      if (Array.isArray(logs)) logs.push(logText);
      return { ...base, triggered: false, floatText: 'HP FULL', logText };
    }
    gameState.currentHP = min(gameState.maxHP, (Number(gameState.currentHP) || 0) + 1);
    if (!gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) >= 1) {
      gameState.runTotalHpHealed = (gameState.runTotalHpHealed || 0) + 1;
    }
    ruleHooks.updateHPUI('heal');
    const logText = '【補給カプセル】HP+1';
    if (Array.isArray(logs)) logs.push(logText);
    return { ...base, triggered: true, floatText: '+1 HP', logText };
  }

  if (type === 'energy') {
    gameState.currentEnergy = (Number(gameState.currentEnergy) || 0) + 2;
    ruleHooks.updateEnergyUI(true);
    ruleHooks.refreshAllHandCardVisuals();
    const logText = '【補給カプセル】エナジー+2';
    if (Array.isArray(logs)) logs.push(logText);
    return { ...base, triggered: true, floatText: '+2 EN', logText };
  }

  if (type === 'draw') {
    const handCount = typeof ruleHooks.getHandCount === 'function'
      ? ruleHooks.getHandCount()
      : (gameState.handCards?.length || 0);
    const totalAvailable = (gameState.drawPile?.length || 0) + (gameState.discardPile?.length || 0);
    if (handCount >= MAX_HAND_IN_TURN || totalAvailable === 0) {
      const logText = handCount >= MAX_HAND_IN_TURN
        ? '【補給カプセル】手札上限のためドロー不発'
        : '【補給カプセル】山札・捨て札がないためドロー不発';
      if (Array.isArray(logs)) logs.push(logText);
      return { ...base, triggered: false, floatText: 'HAND FULL', logText };
    }
    for (let i = 0; i < 2; i++) {
      ruleHooks.drawCard(logs);
    }
    ruleHooks.updateCardPositions();
    ruleHooks.refreshAllHandCardVisuals();
    const logText = '【補給カプセル】カードを2枚ドロー';
    if (Array.isArray(logs)) logs.push(logText);
    return { ...base, triggered: true, floatText: '+2 DRAW', logText };
  }

  if (type === 'undo') {
    const curUndo = Number(gameState.totalUndoCount) || 0;
    if (curUndo >= SUPPLY_CAPSULE_UNDO_MAX) {
      const logText = `【補給カプセル】UNDO上限(${SUPPLY_CAPSULE_UNDO_MAX})のため不発`;
      if (Array.isArray(logs)) logs.push(logText);
      return { ...base, triggered: false, floatText: 'UNDO MAX', logText };
    }
    gameState.totalUndoCount = min(SUPPLY_CAPSULE_UNDO_MAX, curUndo + 1);
    ruleHooks.updateUndoUI();
    const logText = '【補給カプセル】UNDO+1';
    if (Array.isArray(logs)) logs.push(logText);
    return { ...base, triggered: true, floatText: '+1 UNDO', logText };
  }

  return base;
}

/**
 * 移動停止位置のパネル（またはパネル群）と面積交差 > 0 で重なる未回収カプセルをすべて処理・消滅させる
 */
export function collectOverlappingSupplyCapsules(movedPanelsOrSingle, logs = []) {
  if (gameState.isTutorialMode) return [];
  if (!Array.isArray(gameState.supplyCapsules) || gameState.supplyCapsules.length === 0) return [];

  const isSinglePolyVertexArray = Array.isArray(movedPanelsOrSingle)
    && movedPanelsOrSingle.length > 0
    && movedPanelsOrSingle[0]
    && typeof movedPanelsOrSingle[0] === 'object'
    && !Array.isArray(movedPanelsOrSingle[0])
    && !('userData' in movedPanelsOrSingle[0])
    && !('visible' in movedPanelsOrSingle[0])
    && ('x' in movedPanelsOrSingle[0]);

  const rawTargets = isSinglePolyVertexArray
    ? [movedPanelsOrSingle]
    : (Array.isArray(movedPanelsOrSingle) ? movedPanelsOrSingle : [movedPanelsOrSingle]);

  const targets = rawTargets.filter(t => t && (Array.isArray(t) || t.visible !== false));
  if (targets.length === 0) return [];

  const checkOverlap = (target, cx, cz) => {
    if (typeof ruleHooks.doesPolygonOverlapCell === 'function') {
      return ruleHooks.doesPolygonOverlapCell(target, cx, cz);
    }
    return fallbackDoesPolyOverlapCell(toPlainPoly2D(target), cx, cz);
  };

  const remaining = [];
  const collected = [];
  for (const cap of gameState.supplyCapsules) {
    if (!cap) continue;
    const isHit = targets.some(t => checkOverlap(t, cap.x, cap.z));
    if (isHit) {
      collected.push(cap);
    } else {
      remaining.push(cap);
    }
  }
  if (collected.length === 0) return [];

  gameState.supplyCapsules = remaining;
  return collected.map(cap => applySupplyCapsuleEffect(cap, logs));
}