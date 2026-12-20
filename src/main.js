import * as THREE from 'three';
import {
  CARD_MASTER,
  SKILL_MASTER,
  SHAPE_KEYS,
  SHAPE_POLYGONS,
  DISTANCE_BANDS,
  STAGE_DATA,
  LAST_NODE_STAGE,
  DANGER_RANK_CONFIG,
  getShapeVertices,
  getDifficultyConfig,
  getContractFlavorById,
  formatXpMultiplier,
  formatDisplayNameHtml,
  compareCardsBySortOrder,
} from './masters.js';
import {
  getGameSeed,
  setGameSeed,
  getStageStartSeed,
  setStageStartSeed,
  sRnd,
  shuffleArray,
} from './prng.js';
import {
  playSE,
  playSonarSound,
  playSubmarinePingSound,
  playSelectSound,
  playClickSound,
  playHealSound,
  playDestroySound,
  playErrorSound,
  playStageClearFanfare,
  playGameOverSequenceSE,
  playHoleInSound,
  playComboHoleInSound,
  playBossImpactExplosionSound,
  playCreditCountUpSound,
  playSkillAcquireSound,
  startMoveBassSound,
  stopMoveBassSound,
  stopAllLoopSE,
  setBgmVolume,
  setSeVolume,
  playBgm,
  stopBgm,
  unlockAudio,
} from './audio.js';
import {
  bindUiOverlayHooks,
  updateTurnUI,
  updateCreditsUI,
  animateCreditsCountUp,
  spawnFloatingCreditText,
  flashSkillHUD,
  updateSkillHUD,
  updateDeckUI,
  updateHPUI,
  healHP,
  damageHP,
  showToast,
  drawRandomSkillChoices,
  drawRandomCardChoices,
  advanceRarityRate,
  HARD_NODE_TEMP_RARE_BONUS,
  closeSkillSelectModal,
  openSkillDraftModal,
  openSkillReplaceModal,
  openSkillRemoveModal,
  openCardRewardSequence,
  openDeckCardRemoveModal,
  openClearRewardHub,
  openClearSkillDraftDirect,
  canUndoNow,
  updateUndoUI,
  canExecuteMulligan,
  updateMulliganUI,
  updateEnergyUI,
  closeSystemMenu,
  closeAllOverlays,
  handleEscapeOverlayClose,
  playTurnWaveEffect,
  stopTurnWaveEffect,
  hideKwTooltip,
  formatEffectHtml,
  openPileModal,
  closeCardSelectModal,
  openCardSelectModal,
  showEuclidMessage,
  showEuclidDirectMessage,
  hideEuclidCommBox,
  setEuclidAvatarLiteMode,
  playCenterAcquireCardsEffect,
  playCenterDestroyCardEffect,
  playDataErosionEffect,
  dismissCenterAcquireOverlays,
  getIconSVG,
  syncHeaderMapPeekButton,
  triggerPlayGuideEvents,
  playCommDialogue,
  handleCommDialogueEscape,
} from './ui-overlays.js';
import {
  stopEventBackground,
  setEventBackgroundLiteMode,
} from './event-bg.js';
import {
  stopRestBackground,
  setRestBackgroundLiteMode,
} from './rest-bg.js';
import {
  bindMapScreenHooks,
  mapCore,
  initMapSystemIfNeeded,
  setBattleHudVisible,
  showMapScreen,
  completeCurrentMapNodeAndReturn,
  renderMapScreen,
  renderShopScreen,
  openRestScreen,
  scrollToMapActiveFloor,
  resetMapTransientState,
  restoreMapFromSerializedData,
  toggleMapPeekOverlay,
  closeMapPeekOverlay,
} from './map-screens.js';
import {
  loadProfileFromStorage,
  saveProfileToStorage,
  recordEncounteredInProfile,
  recordPicksInProfile,
  recordRuleStatsInProfile,
  loadRunFromStorage,
  saveRunToStorage,
  clearRunFromStorage,
  hasSavedRun,
  hasBrowserSaveData,
  resetAllSaveData,
  summarizeRunSave,
  getProfileRankInfo,
  createRunSaveSnapshot,
  applyRunSaveToGameState,
  applyRunConfigToGameState,
  applyRunResultToProfile,
  consumeHomeMailsOnLaunch,
  calculateRunClearXp,
  calculateRunXpBreakdown,
  getAvailableCardPool,
  getAvailableSkillPool,
} from './save-profile.js';
import {
  initHome,
  initBriefing,
  openHomeScreen,
  closeMetaScreens,
  isFreeplayModeActive,
  requestSaveImportWithConfirm,
  openMailModal,
  handleMailModalEscape,
  playStageEnterTransition,
} from './meta-home-briefing.js';
import {
  bindMetaArchiveResultHooks,
  initArchive,
  initResult,
  openCodexScreen,
  openArchiveScreen,
  openProfileScreen,
  openResultScreen,
} from './meta-archive-result.js';
import {
  hypot2D,
  getPanelVertices,
  areVertexSetsEqual,
  clampMeshToGrid,
  snapRotation,
  strictSnap,
  isSamePolygonPlacement,
  checkSweepCollision,
  checkFinalOverlap,
  checkReflectCollision,
  polygonsIntersect,
  overlapsAnyBoardPolygon,
  hasValidTeleportTransform,
  findValidRandomTeleportTransform,
  computeMirrorTransform,
  computeCardMoveTransform,
  solveStagePlacements,
  findObstacleWarpPlacement,
  findSpecialFloorPlacements,
  getPolygonOccupiedCells,
  doesPolygonOverlapCell,
  doesPolygonOverlapRect,
} from './geometry.js';
import {
  bindBattleRuleHooks,
  resetTurnSkillFlags,
  resetStageSkillFlags,
  applySkillImmediateOnGain,
  revertSkillOnLoss,
  getEffectiveTranslateLimit,
  isValidTranslateVector,
  canPlayAnyHandCard,
  buildInitialDeck,
  initDeck,
  getCurrentStageData,
  selectStageIdForNode,
  hasActiveStageRule,
  hasBossRule,
  getStageRuleProgressInfo,
  pickBossSpecialRules,
  assignStageSpecialRules,
  getTurnStartDrawCount,
  applyTurn1StockSkills,
  applyStageStartRuleAndSkillInjections,
  applyTurnStartStageRules,
  triggerRampageEffect,
  applyPostCardPlayStageRules,
  tickObstacleWarpTimers,
  onCardDestroyed,
  checkBackupPowerTrigger,
  triggerLinkEffect,
  applyCardPlayedSkillTriggers,
  processTurnStartStatusCards,
  evaluateSpecialFloorTurnEndPenalties,
  evaluateTurnEndRules,
  applyBossFullBoardSpawnPenalty,
  tryTriggerRebootContract,
  getDataErosionReplacementCandidates,
  getSpecialFloorConfigsForRules,
  calculateStageClearRewards,
  getSkillCount,
  getEffectiveMaxEnergy,
  getTurn1SupportEnergyBonus,
  getEffectiveMaxTurns,
  getEndTurnHandLimit,
  parseCardAttributes,
  createCardInstance,
  getInefficiencyCount,
  isZeroCostSkillActiveFor,
  getEffectiveCost,
  getCardPlayCostSnapshot,
  updateTrickRecord,
  calculateGoalEnemyDamage,
  recordMovedPanelForMultitask,
  checkMultitaskTrigger,
  triggerEnergyHarvestOnGoal,
  recordComboBonusInBattle,
  commitBattleComboBonusesToRun,
  recordGoalTrickAchievements,
  recordStageClearAchievements,
  canSpawnSupplyCapsuleOnGoal,
  spawnSupplyCapsuleFromHole,
  collectOverlappingSupplyCapsules,
  clearSupplyCapsules,
  resetTransientUndoCountToMax,
} from './battle-rules.js';
import {
  MAX_HAND_IN_TURN,
  MAX_SKILLS,
  PHASE,
  gameState,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
  cloneDeck,
  createDeckEntry,
  normalizeDeckEntries,
} from './state.js';
import {
  V3,
  TOP_DOWN_POLAR,
  CARD_WIDTH,
  CARD_HEIGHT,
  CARD_DEPTH,
  CARD_BRIGHTNESS,
  bindBattleViewHooks,
  getShapePoints,
  scene,
  camera,
  controls,
  boardGroup,
  enforceTopDownHorizontalBoard,
  uiScene,
  frustumSize,
  uiCamera,
  cardGeo,
  cardHighlightGeo,
  cardInnerGlowGeo,
  spawnParticles,
  clearAllTempEffects,
  animateShake,
  disposeCardResources,
  animateCardConsume,
  animateCardDestroy,
  animateDiscard,
  spawnFlyToDiscardEffect,
  spawnDrawFromDeckEffect,
  spawnRewardCardToDeckOrbEffect,
  spawnLinkParticles,
  spawnEnergyGainBurst,
  spawnEnergyRecoveryParticles,
  spawnTeleportRings,
  pivot,
  clearBoardMeshes,
  syncObstaclesFromSpecs,
  syncSpecialFloorsFromState,
  playSpecialFloorTriggerEffect,
  syncSupplyCapsulesFromState,
  spawnSupplyCapsuleVisualIfPresent,
  playSupplyCapsuleConsumeEffect,
  startSupplyCapsuleGuidePreview,
  stopSupplyCapsuleGuidePreview,
  sharedDotGeo,
  createPanelAndHole,
  createObstacleFieldMesh,
  updateObstacleFieldTurnVisual,
  titleDemoGroup,
  setupTitleBackdrop,
  playHoleInAnimation,
  markerMesh,
  updateVertexMarkers,
  updateReflectAxes,
  updateRotAxes,
  createCyberCardTexture,
  refreshCardVisual,
  highlightTargetPanel,
  highlightSelectablePanels,
  syncActionUiPosition,
  updateTranslateDistanceHUD,
  showCancelOnlyActionUI,
  showConfirmCardActionUI,
  resetTargetingUI,
  initBattlePointerListeners,
  applyRotateCenterSelectionUI,
  applyReflectCenterSelectionUI,
  playBoardShatterEffect,
  spawnBossComboEffect,
  spawnBossDamageBeamEffect,
  getBossComboTuning,
  setBossComboTuning,
  resetBossComboTuning,
  playBossSpawnEffect,
  waitForAllBossBeams,
  cancelAllBossDamageBeams,
  playBossClearPurifyWave,
  playBossCoreNormalizationEffect,
  renderBattleFrame,
  setRenderQuality,
  spawnGeometricMoveHighlight,
  clearGeometricMoveHighlight,
  updatePredictionGhost,
  prepareReward3dStage,
  leaveReward3dStage,
  playRewardBoxUnlockEffect,
  setTutorialGuideTarget,
  setTutorialGuideBubble,
  clearTutorialGuide,
  showTutorialHintRing,
  hideTutorialHintRing,
} from './battle-view.js';

const $ = id => document.getElementById(id);
const M = Math, PI = M.PI, rnd = M.random, round = M.round, abs = M.abs, min = M.min, max = M.max;
const V2 = (x, y) => new THREE.Vector2(x, y);
const setDisp = (id, val) => {
  const el = $(id);
  if (el) el.style.display = val;
};

let viewHooks = null;
let debugBridge = null;
let currentProfile = loadProfileFromStorage();
let pendingStageStartTempCards = [];
let pendingBattleTempCards = [];
let tempCardVisualBatchScheduled = false;
let tempCardVisualChain = Promise.resolve();
let bossDisplayHP = null;
let debugBossInvincible = false;

function getCurrentAvailableCardPool() {
  const effectiveProfile = (isFreeplayModeActive() || gameState.freePlayRun)
    ? { ...currentProfile, freePlayUnlockAll: true }
    : currentProfile;
  const pool = getAvailableCardPool(effectiveProfile);
  if (Array.isArray(pool) && pool.length > 0) {
    return pool.filter(c => c && c['種類'] !== '状態異常');
  }
  return CARD_MASTER.filter(c => c['種類'] !== '状態異常' && c.isDefault);
}

function pickCardFromAvailablePool({ kind = null, kinds = null, excludeId = null } = {}) {
  const available = getCurrentAvailableCardPool();
  const matchesKind = (c) => {
    if (kind) return c['種類'] === kind;
    if (Array.isArray(kinds)) return kinds.includes(c['種類']);
    return true;
  };
  let candidates = available.filter(c => matchesKind(c) && (excludeId === null || c.id !== excludeId));
  if (!candidates.length && excludeId !== null) {
    candidates = available.filter(matchesKind);
  }
  if (!candidates.length) {
    candidates = available;
  }
  if (!candidates.length) {
    const fallback = CARD_MASTER.find(c => c.id === 7) || CARD_MASTER.find(c => c['種類'] !== '状態異常');
    return fallback || CARD_MASTER[0];
  }
  return candidates[M.floor(sRnd() * candidates.length)];
}

function recordEncounter({ cardIds = [], skillIds = [], ruleIds = [] } = {}) {
  if (gameState.isTutorialMode) return;
  const { profile, changed } = recordEncounteredInProfile(currentProfile, { cardIds, skillIds, ruleIds });
  if (changed) {
    currentProfile = saveProfileToStorage(profile);
  }
}

function recordPick({ cardIds = [], skillIds = [] } = {}) {
  if (gameState.isTutorialMode || Number(gameState.runDifficulty ?? 1) === 0) return;
  const { profile, changed } = recordPicksInProfile(currentProfile, { cardIds, skillIds });
  if (changed) {
    currentProfile = saveProfileToStorage(profile);
  }
}

function recordRuleEncounterStats(ruleIds = []) {
  if (gameState.isTutorialMode || Number(gameState.runDifficulty ?? 1) === 0) return;
  const { profile, changed } = recordRuleStatsInProfile(currentProfile, { encounterRuleIds: ruleIds });
  if (changed) {
    currentProfile = saveProfileToStorage(profile);
  }
}

function persistCurrentRunSnapshot(locationOverride = null) {
  if (gameState.isTutorialMode || Number(gameState.runDifficulty) === 0) return;
  const resolvedLocation = locationOverride || (gameState.isMapMode ? 'map' : 'battle');
  const snapshot = createRunSaveSnapshot({
    mapCore,
    difficulty: String(gameState.runDifficulty ?? 1),
    activeUpgradeIds: gameState.activeUpgradeIds || [],
    usedStageIds: gameState.seenStageIds || [],
    location: resolvedLocation,
  });
  saveRunToStorage(snapshot);
}

/**
 * ラン終了時（ボス撃破＝勝利／ゲームオーバー＝敗北）に1回だけ呼び、獲得XP算出・プロフィール更新・ラン中断データ破棄を行う。
 * @param {boolean} isVictory
 * @returns {{ earnedXp: number, prevRank: number, newRank: number, rankedUp: boolean, newlyUnlocked: object[] } | null}
 */
function finalizeRunAndRecordResult(isVictory) {
  if (gameState.isTutorialMode) return null;
  commitBattleComboBonusesToRun();
  const difficulty = gameState.runDifficulty ?? 1;
  const totalFloors = gameState.runTotalFloors || mapCore.totalFloors || 12;
  const history = Array.isArray(gameState.runPlayHistory) ? gameState.runPlayHistory : [];
  const hardClearedRules = history
    .filter(st => st.nodeType === 'hard')
    .flatMap(st => st.ruleRanks || []);
  const contractObj = gameState.runContractId ? getContractFlavorById(gameState.runContractId) : null;
  const reachedBoss = Boolean(gameState.isBossStage || gameState.currentMapNodeType === 'boss');
  const disclosedBossRules = (Array.isArray(gameState.runBossRules) && gameState.runBossRules.length > 0)
    ? gameState.runBossRules
    : gameState.bossActiveRules;
  const bossRuleIds = (isVictory || reachedBoss)
    ? (disclosedBossRules || []).map(r => (typeof r === 'string' ? r : r?.id)).filter(Boolean)
    : [];
  const battleHistory = history.filter(st => st.nodeType === 'normal' || st.nodeType === 'hard');
  const clearedBattleCount = battleHistory.length;
  const clearedHardCount = battleHistory.filter(st => st.nodeType === 'hard').length;
  const underParBattleCount = battleHistory.filter(
    st => (Number(st.turnsUsed) || 1) <= (Number(st.maxTurns) || 1)
  ).length;
  const mapClearedFloors = mapCore?.completedNodeIds ? mapCore.completedNodeIds.size : 0;
  const clearedFloors = mapClearedFloors > 0
    ? Math.min(Math.max(0, totalFloors - 1), mapClearedFloors)
    : Math.max(0, Math.min(totalFloors - 1, (gameState.currentMapFloor || 1) - 1));

  const xpBreakdown = calculateRunXpBreakdown({
    isVictory,
    difficulty,
    bossRules: isVictory ? gameState.bossActiveRules : (reachedBoss ? disclosedBossRules : []),
    bossRuleIds,
    reachedBoss,
    hardClearedRules,
    activeUpgradeIds: gameState.activeUpgradeIds,
    contractXpMult: gameState.runContractXpMult ?? 1,
    contractId: gameState.runContractId,
    contractTitle: contractObj?.title || '',
    retryCount: gameState.retryCount ?? 0,
    profile: currentProfile,
    totalFloors,
    clearedFloors,
    clearedHardCount,
    clearedBattleCount,
    underParBattleCount,
  });
  const earnedXp = xpBreakdown.totalXp;

  let cardsPlayedDelta = 0;
  let noUndoClearsDelta = 0;
  let hardClearsInRun = 0;
  let bossWinNoUndo = false;
  for (const st of history) {
    if (!st.usedUndo) noUndoClearsDelta += 1;
    if (st.nodeType === 'hard') hardClearsInRun += 1;
    if (st.nodeType === 'boss' && isVictory && !st.usedUndo) bossWinNoUndo = true;
    for (const _c of st.cards || []) {
      cardsPlayedDelta += 1;
    }
  }

  const { profile, resultSummary } = applyRunResultToProfile(currentProfile, {
    isVictory,
    earnedXp,
    difficulty,
    reachedFloor: gameState.currentMapFloor || 1,
    totalFloors,
    contractId: gameState.runContractId || null,
    contractTitle: contractObj?.title || '',
    stagesClearedDelta: history.length,
    noUndoClearsDelta,
    cardsPlayedDelta,
    retryCount: gameState.retryCount ?? 0,
    ownedSkillIds: (gameState.ownedSkills || []).map((s) => s.id),
    deckCardIds: (gameState.persistentDeck || []).map((e) => (e !== null && typeof e === 'object' ? e.cardId : e)),
    activeUpgradeIds: Array.isArray(gameState.activeUpgradeIds) ? [...gameState.activeUpgradeIds] : [],
    defeatRuleIds: (!isVictory && !gameState.isMapMode && (gameState.isBossStage || gameState.currentMapNodeType === 'hard'))
      ? (gameState.bossActiveRules || []).map((r) => r?.id).filter(Boolean)
      : [],
    cumulative: {
      totalGoals: gameState.runTotalGoals || 0,
      totalComboBonuses: gameState.runTotalComboBonuses || 0,
      totalMoveCards: gameState.runTotalMoveCards || 0,
      totalHpHealed: gameState.runTotalHpHealed || 0,
      totalDamageTaken: gameState.runTotalDamageTaken || 0,
      totalUnderPar: gameState.runTotalUnderPar || 0,
      totalNoTranslateClears: gameState.runTotalNoTranslateClears || 0,
      totalEvents: gameState.runTotalEvents || 0,
      totalShopCr: gameState.runTotalShopCr || 0,
      totalStatusDrawn: gameState.runTotalStatusDrawn || 0,
    },
    tricks: {
      ...(gameState.runTrickRecords || {}),
      ...(isVictory ? {
        clear_skills: (gameState.ownedSkills || []).length,
        hard_clears_in_run: hardClearsInRun,
        ...(bossWinNoUndo ? { boss_win_no_undo: true } : {}),
      } : {})
    },
  });
  if (difficulty !== 0) {
    currentProfile = profile;
    saveProfileToStorage(currentProfile);
  }
  clearRunFromStorage();
  return { earnedXp, xpBreakdown, ...resultSummary };
}

function resumeSavedRun() {
  const saved = loadRunFromStorage();
  if (!saved) return false;
  clearStageTimers();
  const restoredMeta = applyRunSaveToGameState(saved);
  resetMapTransientState();
  initMapSystemIfNeeded();
  restoreMapFromSerializedData(saved.map);
  if (typeof saved.seeds?.gameSeed === 'number') setGameSeed(saved.seeds.gameSeed);
  if (typeof saved.seeds?.stageStartSeed === 'number') setStageStartSeed(saved.seeds.stageStartSeed);
  startGame();
  recordEncounter({
    cardIds: (gameState.persistentDeck || []).map(e => e.cardId),
    skillIds: (gameState.ownedSkills || []).map(s => s.id),
  });
  if (restoredMeta.location === 'battle' && gameState.currentMapNodeId) {
    loadStage(gameState.currentStageIdx, true, { preserveSupplyCapsules: true });
  } else if (restoredMeta.location === 'rest') {
    const restNode = (gameState.currentMapNodeId && mapCore.nodeMap.get(gameState.currentMapNodeId)) || {
      id: gameState.currentMapNodeId || null,
      floor: gameState.currentMapFloor || 1,
      type: 'rest',
    };
    openRestScreen(restNode, { resumeSkillIds: gameState.pendingRestSkillIds });
  } else {
    showMapScreen(true);
    renderMapScreen();
    scrollToMapActiveFloor(true);
  }
  return true;
}

function acquireSkill(skill, onDone = null, options = null) {
  if (getSkillCount(skill.id)) {
    showMessage(`スキル『${skill['スキル名']}』は既に所持しています（重複不可）`, true);
    onDone?.(false, null);
    return;
  }
  const skCopy = { ...skill };
  if (gameState.ownedSkills.length < MAX_SKILLS) {
    gameState.ownedSkills.push(skCopy);
    recordEncounter({ skillIds: [skCopy.id] });
    applySkillImmediateOnGain(skCopy);
    options?.onCommitted?.(skCopy);
    flashSkillHUD(skCopy.id);
    playSkillAcquireSound();
    onDone?.(true, skCopy);
  } else {
    recordEncounter({ skillIds: [skCopy.id] });
    openSkillReplaceModal(skCopy, onDone, { onCommitted: options?.onCommitted });
    triggerPlayGuideEvents('on_skill_full');
  }
}

function extractCardData(u) {
  return {
    id: u.id,
    cardId: u.cardId ?? u.id,
    uid: u.uid,
    temporary: Boolean(u.temporary),
    tempKeywords: Array.isArray(u.tempKeywords) ? [...u.tempKeywords] : [],
    isStageStartInjection: Boolean(u.isStageStartInjection),
    'カード名': u['カード名'],
    '効果': u['効果'],
    'コスト': u['コスト'],
    '種類': u['種類'],
    'レアリティ': u['レアリティ'],
    type: u.type,
    dirMode: u.dirMode,
    distMode: u.distMode,
    limit: u.limit,
    isAllEnergy: u.isAllEnergy,
    baseCost: u.baseCost,
    costDiscount: u.costDiscount || 0,
    hasPierce: u.hasPierce,
    hasHeal: u.hasHeal,
    hasDraw: u.hasDraw,
    hasLink: u.hasLink,
    hasDestroy: u.hasDestroy,
    hasRampage: u.hasRampage,
    isUnplayable: u.isUnplayable,
    discardGuard: u.discardGuard ? { ...u.discardGuard } : undefined,
    angle: u.angle,
    axisType: u.axisType,
    specialType: u.specialType,
    isTempGenerated: Boolean(u.isTempGenerated)
  };
}

function refreshAllHandCardVisuals() {
  gameState.handCards.forEach(c => {
    const u = c.userData;
    const effCost = getEffectiveCost(u);
    const prevCost = u._lastRenderedEffCost;
    if (effCost !== prevCost) {
      u._lastRenderedEffCost = effCost;
      refreshCardVisual(c);
    }
  });
}

function createCardMesh(rawData) {
  const data = parseCardAttributes(rawData);
  const { tex, themeColor, keywordRects } = createCyberCardTexture(data);
  const cardMat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setScalar(CARD_BRIGHTNESS) });
  const mesh = new THREE.Mesh(cardGeo, cardMat);
  mesh.position.set(0, -frustumSize / 2 + 2.35, 0);
  mesh.rotation.set(0, 0, 0);
  const highlight = new THREE.Mesh(cardHighlightGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  highlight.position.z = -CARD_DEPTH / 2 - 0.01;
  mesh.add(highlight);
  const innerGlow = new THREE.Mesh(cardInnerGlowGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  innerGlow.position.z = CARD_DEPTH / 2 + 0.01;
  mesh.add(innerGlow);
  const initEffCost = getEffectiveCost(data);
  mesh.userData = {
    ...data,
    uid: data.uid || `card_${Date.now()}_${rnd()}`,
    basePos: V3(0, 0, 0),
    highlight,
    innerGlow,
    cardMat,
    themeColor,
    keywordRects,
    _lastRenderedEffCost: initEffCost,
    isDrawing: false
  };
  uiScene.add(mesh);
  gameState.handCards.push(mesh);
  if (data.id === 102) refreshAllHandCardVisuals();
  return mesh;
}

function updateCardPositions() {
  const layoutCards = gameState.handCards.filter(c => !c.userData?.isErosionPending);
  const count = layoutCards.length;
  if (!count) return;
  const availableWidth = max(CARD_WIDTH, frustumSize * (window.innerWidth / window.innerHeight) - 12.6);
  const idealSpacing = CARD_WIDTH + 0.38;
  const spacing = count > 1 && (count - 1) * idealSpacing + CARD_WIDTH > availableWidth ? max(2.0, (availableWidth - CARD_WIDTH) / (count - 1)) : idealSpacing;
  const startX = - ((count - 1) * spacing) / 2;
  layoutCards.forEach((c, i) => {
    const zOrder = count - 1 - i;
    c.userData.basePos.set(startX + i * spacing, -frustumSize / 2 + 2.35, zOrder * 0.35);
    c.userData.baseRenderOrder = zOrder * 10;
    c.renderOrder = c.userData.baseRenderOrder;
  });
}

function drawCard(logs = null) {
  if (gameState.drawPile.length === 0) {
    if (gameState.discardPile.length > 0) {
      const n = gameState.discardPile.length;
      gameState.drawPile = shuffleArray([...gameState.discardPile]);
      gameState.discardPile = [];
      
      // ▼ 追加: 捨て札から山札へ光を飛ばし、連続でSEを鳴らす
      const flyCount = Math.max(1, Math.floor(n / 3));
      for (let i = 0; i < flyCount; i++) {
        scheduleStageTimer(() => {
          const startEl = $('discard-view-btn');
          const endEl = $('deck-view-btn');
          if (startEl && endEl) {
            const h = window.innerHeight || 720;
            // 軌道にバラツキを持たせる（左右に振る）
            const xOffset = (Math.random() - 0.5) * 300;
            // 画面の上端へはみ出さないように、下方向に大きく曲げる（画面高さの20%程度までの膨らみ）
            const yOffset = h * (0.2 + Math.random() * 0.3);
            
            spawnRewardCardToDeckOrbEffect({
              sourceEl: startEl,
              targetEl: endEl,
              themeColor: '#38bdf8',
              playSfx: false,
              flashClass: 'deck-draw-flash',
              ctrlOffsetXOverride: xOffset,
              ctrlOffsetYOverride: yOffset,
            });
          }
          playSound(); // card_whoosh
        }, i * 120);
      }
    } else {
      updateDeckUI();
      return null;
    }
  }
  const cardData = gameState.drawPile.pop();
  recordEncounter({ cardIds: [cardData.id] });
  if (cardData['種類'] === '状態異常') {
    gameState.statusDrawnInBattle = (gameState.statusDrawnInBattle || 0) + 1;
    triggerPlayGuideEvents('on_first_status_card');
    if (!gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) >= 1) {
      gameState.runTotalStatusDrawn = (gameState.runTotalStatusDrawn || 0) + 1;
    }
  }
  cardData.costDiscount = 0;
  if (getSkillCount(49) && cardData['種類'] === '状態異常' && sRnd() < 0.5) {
    flashSkillHUD(49);
    const destroyLogs = onCardDestroyed(cardData);
    if (logs) {
      logs.push(`【ファイアウォール】「${cardData['カード名']}」を破壊`);
      logs.push(...destroyLogs);
    }
    updateDeckUI();
    const destroyedCardData = extractCardData(cardData);
    void playCenterDestroyCardEffect(destroyedCardData, {
      title: `${getIconSVG('remove')}ファイアウォール（破壊）`,
      holdMs: 320,
      durationMs: 680,
    });
    return null;
  }
  if (cardData.id === 105) {
    const moveTargets = gameState.handCards.filter(c => ['平行移動', '回転移動', '対称移動'].includes(c.userData['種類']));
    let erodeMsg = '【データ侵食】手札に移動カードがないため不発（データ侵食を破壊）';
    let targetMesh = null;
    let oldCardData = null;
    let newCardData = null;
    if (moveTargets.length > 0) {
      targetMesh = moveTargets[M.floor(sRnd() * moveTargets.length)];
      const oldName = targetMesh.userData['カード名'];
      const oldId = targetMesh.userData.id;
      const activeMovePool = getDataErosionReplacementCandidates(oldId);
      if (activeMovePool.length > 0) {
        oldCardData = extractCardData(targetMesh.userData);
        const picked = activeMovePool[M.floor(sRnd() * activeMovePool.length)];
        const entry = createDeckEntry(picked.id, true);
        const newInst = createCardInstance(picked.id, 'erode', entry);
        newCardData = extractCardData(newInst);
        recordEncounter({ cardIds: [newInst.id] });
        const nextErodeSeq = (targetMesh.userData.erodeSeq || 0) + 1;
        targetMesh.userData = {
          ...newInst,
          basePos: targetMesh.userData.basePos,
          baseRenderOrder: targetMesh.userData.baseRenderOrder,
          highlight: targetMesh.userData.highlight,
          innerGlow: targetMesh.userData.innerGlow,
          cardMat: targetMesh.userData.cardMat,
          isDrawing: true,
          isErosionPending: true,
          erodeSeq: nextErodeSeq,
          _lastRenderedEffCost: null,
          isTempGenerated: true,
        };
        refreshCardVisual(targetMesh);
        // 変化後のカードは手札の右端へ移動し、演出完了時に右からスライドインさせる
        const tIdx = gameState.handCards.indexOf(targetMesh);
        if (tIdx >= 0 && tIdx < gameState.handCards.length - 1) {
          gameState.handCards.splice(tIdx, 1);
          gameState.handCards.push(targetMesh);
        }
        targetMesh.visible = false;
        refreshAllHandCardVisuals();
        updateCardPositions();
        erodeMsg = `【データ侵食】「${oldName}」が「${newInst['カード名']}」に変化（データ侵食を破壊）`;
      } else {
        targetMesh = null;
        erodeMsg = '【データ侵食】変化先候補がないため不発（データ侵食を破壊）';
      }
    }
    const destroyLogs = onCardDestroyed(cardData);
    if (logs) {
      logs.push(erodeMsg, ...destroyLogs);
    }
    updateDeckUI();

    const erodeGen = gameState.stageGeneration;
    const erodeUndoEpoch = undoEpoch;
    const myErodeSeq = targetMesh?.userData?.erodeSeq || 0;
    const finishTransformTarget = (wasCanceled = false) => {
      if (erodeGen !== gameState.stageGeneration || erodeUndoEpoch !== undoEpoch) return;
      if (!targetMesh || !gameState.handCards.includes(targetMesh)) return;
      if (targetMesh.userData.erodeSeq !== myErodeSeq) return;
      targetMesh.userData.isErosionPending = false;
      targetMesh.userData.isDrawing = false;
      targetMesh.visible = true;
      targetMesh.scale.set(1, 1, 1);
      // 追加ドロー（リサイクル等）で位置がずれていた場合は右端へ揃えて隙間なく再配置
      const curIdx = gameState.handCards.indexOf(targetMesh);
      if (curIdx >= 0 && curIdx < gameState.handCards.length - 1) {
        gameState.handCards.splice(curIdx, 1);
        gameState.handCards.push(targetMesh);
      }
      updateCardPositions();
      const bp = targetMesh.userData.basePos;
      if (bp) {
        if (wasCanceled) {
          targetMesh.position.copy(bp);
          targetMesh.rotation.set(0, 0, 0);
        } else {
          targetMesh.position.set(bp.x + 8.5, bp.y + 0.3, bp.z);
          targetMesh.rotation.set(0.08, -0.22, -0.06);
        }
      }
      targetMesh.userData._lastVisualMode = null;
      if (!wasCanceled) playSound();
    };
    const erodeDisplayData = extractCardData(cardData);
    void playDataErosionEffect({
      erodeCard: erodeDisplayData,
      oldCard: oldCardData,
      newCard: newCardData,
      onDone: () => finishTransformTarget(false),
      onCancel: () => finishTransformTarget(true),
    });
    return null;
  }
  if (cardData.id === 106) {
    if (!gameState.isTutorialMode) {
      gameState.currentEnergy = max(0, gameState.currentEnergy - 1);
      updateEnergyUI();
    }
    if (logs) logs.push('【過負荷】ドロー時効果：エナジー-1');
  }
  if (gameState.handCards.length >= MAX_HAND_IN_TURN) {
    gameState.discardPile.push(cardData);
    updateDeckUI();
    spawnFlyToDiscardEffect();
    return null;
  }
  const mesh = createCardMesh(cardData);
  refreshAllHandCardVisuals();
  updateDeckUI();
  const now = performance.now();
  if (now - gameState.lastDrawTimestamp < 120) {
    gameState.drawBurstIndex++;
  } else {
    gameState.drawBurstIndex = 0;
  }
  gameState.lastDrawTimestamp = now;
  spawnDrawFromDeckEffect(mesh, gameState.drawBurstIndex * 5);
  return mesh;
}

function addCardToHandWithCap(cardData) {
  recordEncounter({ cardIds: [cardData.id] });
  if (gameState.handCards.length >= MAX_HAND_IN_TURN) {
    const d = extractCardData(parseCardAttributes(cardData));
    d.costDiscount = 0;
    gameState.discardPile.push(d);
    updateDeckUI();
    spawnFlyToDiscardEffect();
    return false;
  }
  const mesh = createCardMesh(cardData);
  refreshAllHandCardVisuals();
  updateCardPositions();
  return mesh;
}

function clearHandCards() {
  hideKwTooltip();
  gameState.handCards.forEach(c => {
    uiScene.remove(c);
    disposeCardResources(c);
  });
  gameState.handCards = [];
}

function announceTurn(turnNum) {
  if (gameState.isTutorialMode) return;
  playSubmarinePingSound();
  const maxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  const isOvertime = turnNum > maxTurns;
  const isWarning = maxTurns - turnNum + 1 <= 3;
  const el = $('turn-announcement');
  el.innerText = isOvertime ? `Overtime ${turnNum}` : `Turn ${turnNum}`;
  el.classList.toggle('turn-warning', isWarning);
  $('turn-display').classList.toggle('turn-overtime', isOvertime);
  el.classList.remove('hide');
  el.classList.add('show');
  playTurnWaveEffect({ isWarning, isOvertime, isLite: gameState.renderQuality === 'lite' });
  scheduleStageTimer(() => {
    el.classList.remove('show');
    el.classList.add('hide');
  }, 1200);
}

function triggerHardNodeEntryFlash() {
  const overlayEl = $('overlay');
  if (!overlayEl) return;
  const isLite = gameState.renderQuality === 'lite';
  overlayEl.classList.remove('hard-entry-flash', 'boss-entry-flash', 'boss-spawn-flash', 'lite');
  void overlayEl.offsetWidth;
  overlayEl.classList.add('hard-entry-flash');
  if (isLite) overlayEl.classList.add('lite');
  scheduleStageTimer(() => {
    overlayEl.classList.remove('hard-entry-flash', 'lite');
  }, isLite ? 450 : 660);
}

function triggerBossWarningTelop() {
  stopBgm(300);
  scheduleStageTimer(() => {
    playBgm('battle_boss', { fadeMs: 0 });
  }, 2000);
  playSE('boss_06');
  scheduleStageTimer(() => playSE('boss_06'), 1300);
  const overlayEl = $('overlay');
  const bannerEl = $('boss-warning-banner');
  const isLite = gameState.renderQuality === 'lite';
  if (overlayEl) {
    overlayEl.classList.remove('hard-entry-flash', 'boss-entry-flash', 'boss-spawn-flash', 'lite');
    void overlayEl.offsetWidth;
    overlayEl.classList.add('boss-entry-flash');
    if (isLite) overlayEl.classList.add('lite');
    scheduleStageTimer(() => {
      overlayEl.classList.remove('boss-entry-flash', 'lite');
    }, isLite ? 1100 : 1500);
  }
  if (bannerEl) {
    bannerEl.classList.remove('show', 'hide', 'lite');
    if (isLite) bannerEl.classList.add('lite');
    void bannerEl.offsetWidth;
    bannerEl.classList.add('show');
    scheduleStageTimer(() => {
      bannerEl.classList.remove('show');
      bannerEl.classList.add('hide');
    }, isLite ? 1650 : 2100);
  }
}

function scheduleStageTimer(fn, delay) {
  const gen = gameState.stageGeneration;
  const id = setTimeout(() => {
    gameState.stageTransitionTimers = gameState.stageTransitionTimers.filter(t => t !== id);
    if (gen !== gameState.stageGeneration) return;
    fn();
  }, delay);
  gameState.stageTransitionTimers.push(id);
  return id;
}

function clearAutoEndTurnTimer() {
  if (gameState.autoEndTurnTimer !== null) {
    clearTimeout(gameState.autoEndTurnTimer);
    gameState.autoEndTurnTimer = null;
  }
  $('pass-btn')?.classList.remove('pass-urgent-glow');
}

let activeClearSkipHandler = null;
let activeClearDecodeRafId = null;
$('clear-screen')?.addEventListener('click', e => {
  e.stopPropagation();
  activeClearSkipHandler?.(e);
});

let tutorialWaitAdvanceFn = null;
let tutorialStep4TourTimer = null;
let tutorialSeenBoardGuides = {};

function clearTutorialStep4TourTimer() {
  if (tutorialStep4TourTimer !== null) {
    clearInterval(tutorialStep4TourTimer);
    tutorialStep4TourTimer = null;
  }
}

function clearStageTimers(options = {}) {
  const preserveClearEffects = Boolean(options?.preserveClearEffects);
  gameState.stageGeneration++;
  gameState.isGameOverTransitioning = false;
  tutorialWaitAdvanceFn = null;
  clearTutorialStep4TourTimer();
  setTutorialInputLocked(false);
  if (!preserveClearEffects) clearTutorialGuide();
  activeClearSkipHandler = null;
  clearAutoEndTurnTimer();
  gameState.stageTransitionTimers.forEach(id => clearTimeout(id));
  gameState.stageTransitionTimers = [];
  pendingStageStartTempCards = [];
  pendingBattleTempCards = [];
  tempCardVisualBatchScheduled = false;
  dismissCenterAcquireOverlays();
  if (gameState.tutorialDrawTimer !== null) {
    clearInterval(gameState.tutorialDrawTimer);
    gameState.tutorialDrawTimer = null;
  }
  if (typeof gameState.animations !== 'undefined') {
    if (preserveClearEffects) {
      gameState.animations = gameState.animations.filter(a => Boolean(a?.isClearEffect));
    } else {
      gameState.animations.length = 0;
      const stalledDrawCards = (gameState.handCards || []).filter(c => {
        const u = c?.userData;
        return Boolean(u && u.isDrawing && !u.isErosionPending);
      });
      if (stalledDrawCards.length > 0) {
        updateCardPositions();
        stalledDrawCards.forEach(c => {
          const u = c.userData;
          u.isDrawing = false;
          c.visible = true;
          c.scale.set(1, 1, 1);
          if (u.basePos) c.position.copy(u.basePos);
          c.rotation.set(0, 0, 0);
        });
      }
    }
  }
  clearAllTempEffects({ preserveClearEffects });
  stopAllLoopSE();
  stopTurnWaveEffect();
  $('turn-announcement')?.classList.remove('show', 'hide');
  $('boss-warning-banner')?.classList.remove('show', 'hide', 'lite');
  if (activeClearDecodeRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(activeClearDecodeRafId);
    activeClearDecodeRafId = null;
  }
  const clearTextEl = $('clear-text');
  if (clearTextEl) {
    clearTextEl.classList.remove('show', 'is-boss-clear', 'decoded-flash');
    clearTextEl.textContent = 'STAGE CLEAR';
  }
  $('clear-screen')?.classList.remove('is-skippable', 'telop-active', 'telop-exiting', 'is-boss-mode');
  stopGameOverOverlayEffect();
  document.body.classList.remove('shake', 'boss-spawn-shake', 'lite');
  $('overlay')?.classList.remove('boss-spawn-flash', 'hard-entry-flash', 'boss-entry-flash', 'lite');
  document.querySelector('#boss-hud .boss-spawn-card')?.classList.remove('boss-spawn-pulse');
  if (!preserveClearEffects) {
    $('boss-hud')?.classList.remove('boss-hud-fadeout');
  }
  boardGroup.position.set(0, 0, 0);
  setDisp('clear-screen', 'none');
}

function checkAutoEndOrUrgentPass(baseMsg = '') {
  clearAutoEndTurnTimer();
  const passBtn = $('pass-btn');
  const isUrgentCondition = !gameState.isTutorialMode && gameState.currentPhase === PHASE.MAIN && gameState.currentEnergy <= 0 && !canPlayAnyHandCard();
  if (!isUrgentCondition) {
    if (baseMsg) showMessage(baseMsg);
    return false;
  }
  if (passBtn) passBtn.classList.add('pass-urgent-glow');
  const urgentMsg = 'プレー可能なカードがありません（ターン終了 または UNDO）';
  showMessage(baseMsg ? `${baseMsg} / ${urgentMsg}` : urgentMsg);
  if (!canUndoNow()) {
    gameState.autoEndTurnTimer = setTimeout(() => {
      gameState.autoEndTurnTimer = null;
      if (!gameState.isTutorialMode && gameState.currentPhase === PHASE.MAIN && gameState.currentEnergy <= 0 && !canPlayAnyHandCard() && !canUndoNow()) {
        triggerTurnEnd(true);
      }
    }, 700);
  }
  return true;
}

async function runStageClearSequence() {
  const gen = gameState.stageGeneration;
  clearGeometricMoveHighlight();
  clearSupplyCapsules();
  syncSupplyCapsulesFromState([]);
  if (gameState.isBossStage) {
    clearBoardMeshes();
    $('boss-hud')?.classList.add('boss-hud-fadeout');
  }
  gameState.currentPhase = PHASE.ANIMATING;
  if ($('pass-btn')) $('pass-btn').disabled = true;
  updateMulliganUI();
  updateUndoUI();
  if (!gameState.isTutorialMode) {
    if (gameState.isBossStage) {
      stopBgm(1000);
      playBgm('result', { fadeMs: 0 });
    }
    showEuclidDirectMessage(
      gameState.isBossStage ? '暴走AI中枢コアを破壊！' : '防壁突破！セキュリティ座標平面を破壊！',
      { expression: 'JOY', isGood: true, layout: 'battle' }
    );
    const playShatter = viewHooks?.playBoardShatterEffect || playBoardShatterEffect;
    await playShatter();
    if (gen !== gameState.stageGeneration) return;
  }
  showStageClear();
}

function showStageClear() {
  clearStageTimers({ preserveClearEffects: true });
  const gen = gameState.stageGeneration;
  closeAllOverlays();
  gameState.currentPhase = PHASE.CLEARED;
  updateMulliganUI();
  showEuclidMessage('battle_clear', 'JOY', {}, { layout: 'battle', duration: 0 });
  if (!gameState.isTutorialMode && !gameState.isBossStage) {
    // 非ボスステージクリア時は停止せず map.ogg へ 2400ms でクロスフェード
    playBgm('map', { fadeMs: 2400 });
  }
  if (!gameState.isBossStage) {
    playStageClearFanfare();
  } else {
    playBgm('result', { fadeMs: 0 });
  }
  const { earnedCredits, clearHealData, bonusLogs, isHardNode } = calculateStageClearRewards();
  if (!gameState.isTutorialMode) {
    commitBattleComboBonusesToRun();
    const stageData = getCurrentStageData();
    const stageMaxTurns = getEffectiveMaxTurns(stageData?.maxTurns);
    // 一時状態異常カード除去前・クリア後回復前に勝利確定実績を一括記録
    recordStageClearAchievements({ stageMaxTurns });
    if (!Array.isArray(gameState.runPlayHistory)) gameState.runPlayHistory = [];
    gameState.runPlayHistory.push({
      floor: gameState.currentMapFloor || (gameState.isBossStage ? mapCore.totalFloors : 1),
      nodeType: gameState.isBossStage ? 'boss' : (gameState.currentMapNodeType || 'normal'),
      stageName: stageData?.stageName || stageData?.['ステージ名'] || formatStageHeaderLabel(stageData),
      turnsUsed: gameState.currentTurn || 1,
      maxTurns: stageMaxTurns,
      usedUndo: Boolean(gameState.hasUsedUndoInStage),
      ruleRanks: (gameState.bossActiveRules || []).map(r => r['危険度ランク']).filter(Boolean),
      cards: Array.isArray(gameState.currentStagePlayLog) ? [...gameState.currentStagePlayLog] : [],
    });
  }
  if (!gameState.isTutorialMode && !gameState.isBossStage && gameState.currentMapNodeId) {
    resetTargetingUI();
    clearHandCards();
    gameState.discardPile = [];
    gameState.drawPile = normalizeDeckEntries(gameState.persistentDeck).map((entry, idx) =>
      createCardInstance(entry.cardId, idx + 1, entry)
    );
    updateDeckUI();
  }
  const clearScreenEl = $('clear-screen');
  const clearTextEl = $('clear-text');
  const targetClearLabel = gameState.isBossStage ? 'MISSION COMPLETED' : 'STAGE CLEAR';
  setDisp('clear-screen', 'flex');
  if (clearScreenEl) {
    clearScreenEl.classList.remove('telop-active', 'telop-exiting');
    clearScreenEl.classList.toggle('is-boss-mode', Boolean(gameState.isBossStage));
    void clearScreenEl.offsetWidth;
    clearScreenEl.classList.add('telop-active');
  }
  if (clearTextEl) {
    clearTextEl.classList.remove('decoded-flash');
    clearTextEl.classList.toggle('is-boss-clear', Boolean(gameState.isBossStage));
    clearTextEl.textContent = targetClearLabel.replace(/[^ ]/g, '#');
    clearTextEl.classList.add('show');

    const DECODE_POOL = '0123456789ABCDEF#$%/?*';
    const decodeStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const DECODE_DUR_MS = 280;
    const stepDecode = (now) => {
      if (gen !== gameState.stageGeneration || gameState.currentPhase !== PHASE.CLEARED) {
        activeClearDecodeRafId = null;
        return;
      }
      const curNow = typeof now === 'number' ? now : Date.now();
      const u = min(1, max(0, (curNow - decodeStart) / DECODE_DUR_MS));
      const lockedCount = M.floor(u * targetClearLabel.length);
      let out = '';
      for (let i = 0; i < targetClearLabel.length; i++) {
        if (targetClearLabel[i] === ' ') out += ' ';
        else if (i < lockedCount) out += targetClearLabel[i];
        else out += DECODE_POOL[M.floor(rnd() * DECODE_POOL.length)];
      }
      clearTextEl.textContent = out;
      if (u < 1) {
        activeClearDecodeRafId = requestAnimationFrame(stepDecode);
      } else {
        clearTextEl.textContent = targetClearLabel;
        clearTextEl.classList.add('decoded-flash');
        activeClearDecodeRafId = null;
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      activeClearDecodeRafId = requestAnimationFrame(stepDecode);
    } else {
      clearTextEl.textContent = targetClearLabel;
      clearTextEl.classList.add('decoded-flash');
    }
  }

  const STAGE_CLEAR_TEXT_WAIT_MS = 1650;
  const STAGE_CLEAR_FADE_WAIT_MS = 260;
  // デコード完了直後（約360ms経過以降）からクリックスキップ可能にする
  const STAGE_CLEAR_SKIP_WAIT_MS = 360;
  let clearCompleted = false;
  let canSkipClear = false;
  let skipClearRequested = false;

  const completeStageClear = () => {
    if (clearCompleted || gameState.currentPhase !== PHASE.CLEARED || gen !== gameState.stageGeneration) return;
    clearCompleted = true;
    activeClearSkipHandler = null;
    if (activeClearDecodeRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(activeClearDecodeRafId);
      activeClearDecodeRafId = null;
    }
    $('clear-screen')?.classList.remove('is-skippable', 'telop-active', 'telop-exiting', 'is-boss-mode');
    $('clear-text')?.classList.remove('show', 'decoded-flash');
    setDisp('clear-screen', 'none');
    clearSupplyCapsules();
    syncSupplyCapsulesFromState([]);
    if (gameState.isTutorialMode) {
      gameState.tutorialStep++;
      gameState.tutorialStepFailCount = 0;
      setupTutorialStep();
    } else if (gameState.isBossStage) {
      if (isSimPracticeRun()) {
        clearHandCards();
        resetTargetingUI();
        gameState.currentStageIdx = 0;
        returnToHomeMenu({ bgmOptions: { fadeOutMs: 1200, fadeInMs: 800 } });
        return;
      }
      playBgm('result', { fadeMs: 0 });
      const runResult = finalizeRunAndRecordResult(true);
      const reachedFloor = gameState.currentMapFloor || mapCore.totalFloors || 12;
      const recapHistory = Array.isArray(gameState.runPlayHistory) ? [...gameState.runPlayHistory] : [];
      const ownedSkillsSnap = gameState.ownedSkills.map(s => ({ ...s }));
      const finalHp = gameState.currentHP;
      const maxHp = gameState.maxHP;
      const credits = gameState.playerCredits;
      const difficulty = gameState.runDifficulty ?? 1;
      const totalFloors = gameState.runTotalFloors || mapCore.totalFloors || 12;
      clearHandCards();
      resetTargetingUI();
      gameState.currentStageIdx = 0;
      openResultScreen({
        runResult,
        xpBreakdown: runResult?.xpBreakdown || null,
        difficulty,
        totalFloors,
        reachedFloor,
        finalHp,
        maxHp,
        credits,
        playHistory: recapHistory,
        ownedSkills: ownedSkillsSnap,
        crossfadeMs: 2000,
        onCrossfadeDone: () => {
          if (gameState.currentPhase !== PHASE.CLEARED) return;
          gameState.isBossStage = false;
          updateBossHUD();
          clearBoardMeshes();
        },
      });
    } else if (!gameState.isTutorialMode && gameState.currentMapNodeId) {
      const rewards = [];
      if (clearHealData) {
        const { remTurns, baseHeal } = clearHealData;
        const getCurrentPlannedHeal = () => baseHeal + getSkillCount(12);
        rewards.push({
          iconType: 'heal',
          getLabel: () => `HP回復 +${getCurrentPlannedHeal()}`,
          getDesc: () => getSkillCount(58) ? `残り${remTurns}ターンボーナスでHP回復（最大HP超過分×20のクレジット獲得）` : `残り${remTurns}ターンボーナスでHPを回復する`,
          color: '#00ff88',
          claimed: false,
          action: (markClaimed, rowEl) => {
            const currentTotalHeal = getCurrentPlannedHeal();
            const missingHP = max(0, gameState.maxHP - gameState.currentHP);
            const overflowHeal = max(0, currentTotalHeal - missingHP);
            healHP(baseHeal, false);
            if (getSkillCount(58) && overflowHeal > 0) {
              const bonusCredit = overflowHeal * 20 * getSkillCount(58);
              const startCredits = gameState.playerCredits;
              gameState.playerCredits += bonusCredit;
              playCreditCountUpSound();
              animateCreditsCountUp(startCredits, gameState.playerCredits, 1000);
              spawnFloatingCreditText(bonusCredit, rowEl);
              flashSkillHUD(58);
            }
            markClaimed();
          }
        });
      }
      if (earnedCredits > 0) {
        rewards.push({
          iconType: 'credit',
          label: `クレジット +${earnedCredits}`,
          desc: 'クリックしてクレジットを受け取る',
          color: '#ffd166',
          claimed: false,
          action: (markClaimed, rowEl) => {
            const startCredits = gameState.playerCredits;
            gameState.playerCredits += earnedCredits;
            playCreditCountUpSound();
            animateCreditsCountUp(startCredits, gameState.playerCredits, 1000);
            spawnFloatingCreditText(earnedCredits, rowEl);
            markClaimed();
          }
        });
      }
      const tempRareBonus = isHardNode ? HARD_NODE_TEMP_RARE_BONUS : 0;
      if (!gameState.currentMapNodeId || isHardNode) {
        const preRolledSkills = drawRandomSkillChoices(3, 1, { tempRareBonus, advanceRate: false });
        if (preRolledSkills.length > 0) {
          let skillRateCommitted = false;
          const commitSkillRate = () => {
            if (skillRateCommitted) return;
            skillRateCommitted = true;
            advanceRarityRate('skill', preRolledSkills, 'レアリティ');
          };
          rewards.push({
            iconType: 'skill',
            label: 'スキル報酬',
            desc: '別画面を開いて入手するスキルを選択',
            color: '#f1c40f',
            claimed: false,
            commitRarityRate: commitSkillRate,
            action: markClaimed => {
              openClearSkillDraftDirect(preRolledSkills, chosen => {
                if (!chosen) return;
                commitSkillRate();
                markClaimed();
              });
            }
          });
        }
      }
      const cardRewardCount = getSkillCount(57) ? 2 : 1;
      if (getSkillCount(57)) flashSkillHUD(57);
      for (let i = 0; i < cardRewardCount; i++) {
        const suffix = cardRewardCount > 1 ? ` (${i + 1}回目)` : '';
        const preRolledCards = drawRandomCardChoices(3, 1, { tempRareBonus, advanceRate: false });
        let cardRateCommitted = false;
        const commitCardRate = () => {
          if (cardRateCommitted) return;
          cardRateCommitted = true;
          advanceRarityRate('card', preRolledCards, 'レアリティ');
        };
        // [P1-16] ダブルチャンス(57)等で次の抽選枠が連続する場合、2回目抽選前に1回目のRAREリセット等を確定させる
        if (i < cardRewardCount - 1) {
          commitCardRate();
        }
        rewards.push({
          iconType: 'card',
          label: 'カード報酬',
          desc: '別画面を開いてデッキに加えるカードを選択',
          color: '#38bdf8',
          claimed: false,
          commitRarityRate: commitCardRate,
          action: markClaimed => {
            openCardSelectModal({
              title: `${getIconSVG('card')}カード報酬${suffix} - デッキに1枚追加`,
              sub: 'デッキに加えるカードを1枚選んでください（スキップでリストへ戻ります）',
              items: preRolledCards.map((c, idx) => ({ cardData: c, ref: idx })),
              isRewardMode: true,
              onCancel: () => {},
              onSelect: (_, chosenCard) => {
                gameState.persistentDeck.push(createDeckEntry(chosenCard.id, false));
                updateDeckUI();
                commitCardRate();
                markClaimed();
              }
            });
          }
        });
      }
      if (getSkillCount(55) && gameState.persistentDeck.length > 0) {
        flashSkillHUD(55);
        rewards.push({
          iconType: 'remove',
          label: '【メモリリリース】カード1枚削除',
          desc: '別画面を開いてデッキから不要なカードを1枚削除',
          color: '#c084fc',
          claimed: false,
          action: markClaimed => {
            let removeClaimed = false;
            const markRemovedOnce = () => {
              if (removeClaimed) return;
              removeClaimed = true;
              markClaimed();
            };
            openDeckCardRemoveModal({
              title: `${getIconSVG('remove')}メモリリリース - デッキからカードを1枚削除`,
              sub: 'デッキから永続的に削除するカードを1枚選んでください（キャンセルでリストへ戻ります）',
              onCommitted: () => {
                markRemovedOnce();
              },
              onRemoved: cardData => {
                showMessage(`【メモリリリース】「${cardData['カード名']}」をデッキから削除しました`);
                markRemovedOnce();
              }
            });
          }
        });
      }
      openClearRewardHub({
        rewards,
        bonusLogs,
        onProceed: () => {
          completeCurrentMapNodeAndReturn();
        }
      });
      playBgm('map', { fadeMs: 2400 });
    } else {
      const nonBossStages = STAGE_DATA.filter(s => s.nodeType === 'normal' || s.nodeType === 'hard');
      const curPos = nonBossStages.findIndex(s => s.id === gameState.currentStageIdx);
      if (curPos !== -1 && curPos + 1 < nonBossStages.length) {
        gameState.currentStageIdx = nonBossStages[curPos + 1].id;
        loadStage(gameState.currentStageIdx, false);
      } else {
        showToast('全ステージクリアです！おめでとうございます！', () => {
          returnToTitle();
          gameState.currentStageIdx = STAGE_DATA[0]?.id ?? 101;
        });
      }
    }
  };

  activeClearSkipHandler = () => {
    if (clearCompleted || gameState.currentPhase !== PHASE.CLEARED || gen !== gameState.stageGeneration) return;
    if (canSkipClear) {
      playClickSound();
      completeStageClear();
    } else if (!skipClearRequested) {
      playClickSound();
      skipClearRequested = true;
    }
  };

  scheduleStageTimer(() => {
    if (clearCompleted || gameState.currentPhase !== PHASE.CLEARED || gen !== gameState.stageGeneration) return;
    canSkipClear = true;
    $('clear-screen')?.classList.add('is-skippable');
    if (skipClearRequested) {
      completeStageClear();
    }
  }, STAGE_CLEAR_SKIP_WAIT_MS);

  if (gameState.isBossStage) {
    const playCoreNorm = viewHooks?.playBossCoreNormalizationEffect || playBossCoreNormalizationEffect;
    scheduleStageTimer(() => {
      if (clearCompleted || gameState.currentPhase !== PHASE.CLEARED || gen !== gameState.stageGeneration) return;
      $('clear-screen')?.classList.add('telop-exiting');
      scheduleStageTimer(() => {
        if (clearCompleted || gameState.currentPhase !== PHASE.CLEARED || gen !== gameState.stageGeneration) return;
        $('clear-text')?.classList.remove('show', 'decoded-flash');
        setDisp('clear-screen', 'none');
      }, STAGE_CLEAR_FADE_WAIT_MS);
    }, 2300);
    void playCoreNorm(5000, 3000).then(() => {
      if (clearCompleted || gameState.currentPhase !== PHASE.CLEARED || gen !== gameState.stageGeneration) return;
      completeStageClear();
    });
  } else {
    scheduleStageTimer(() => {
      if (clearCompleted || gameState.currentPhase !== PHASE.CLEARED || gen !== gameState.stageGeneration) return;
      $('clear-screen')?.classList.add('telop-exiting');
      scheduleStageTimer(() => {
        completeStageClear();
      }, STAGE_CLEAR_FADE_WAIT_MS);
    }, STAGE_CLEAR_TEXT_WAIT_MS);
  }
}

/**
 * 敗北確定時にラン結果を保存し、リザルト画面表示用のスナップショットを生成する。
 */
function buildDefeatResultContext() {
  const runResult = finalizeRunAndRecordResult(false);
  return {
    runResult,
    xpBreakdown: runResult?.xpBreakdown || null,
    isVictory: false,
    difficulty: gameState.runDifficulty ?? 1,
    totalFloors: gameState.runTotalFloors || mapCore.totalFloors || 12,
    reachedFloor: gameState.currentMapFloor || 1,
    finalHp: gameState.currentHP,
    maxHp: gameState.maxHP,
    credits: gameState.playerCredits,
    playHistory: Array.isArray(gameState.runPlayHistory) ? [...gameState.runPlayHistory] : [],
    ownedSkills: gameState.ownedSkills.map(s => ({ ...s })),
  };
}

let activeGameOverSeHandle = null;
let activeGameOverRafId = null;
let activeGameOverCleanupListeners = null;

function stopGameOverOverlayEffect() {
  if (activeGameOverRafId !== null) {
    cancelAnimationFrame(activeGameOverRafId);
    activeGameOverRafId = null;
  }
  if (activeGameOverSeHandle) {
    try {
      activeGameOverSeHandle.stop();
    } catch {
      // ignore stop errors
    }
    activeGameOverSeHandle = null;
  }
  if (activeGameOverCleanupListeners) {
    activeGameOverCleanupListeners();
    activeGameOverCleanupListeners = null;
  }
  const goOverlay = $('cyber-gameover-overlay');
  if (goOverlay) {
    goOverlay.className = 'is-hidden';
    goOverlay.style.display = 'none';
  }
  const goTl = $('go-hud-tl');
  if (goTl) goTl.innerHTML = 'NAVIGATOR // EUCLID<br>PROTOCOL: FORCE-SEVER';
}

let activeRebootPurgeCleanup = null;

function stopRebootPurgeEffect() {
  if (activeRebootPurgeCleanup) {
    activeRebootPurgeCleanup();
    activeRebootPurgeCleanup = null;
  }
  const el = $('reboot-purge-overlay');
  if (el) el.remove();
  $('deck-view-btn')?.classList.remove('reboot-pile-pulse');
  $('discard-view-btn')?.classList.remove('reboot-pile-pulse');
}

function isStatusCardEntryForReboot(c) {
  return Boolean(c && (c['種類'] === '状態異常' || c['レアリティ'] === 'status' || c.type === 'status'));
}

/**
 * 再起動契約（sup_15）で消去される状態異常カードを、除去実行直前にスナップショット収集する
 */
function captureRebootPurgeCards() {
  const hasReboot = !gameState.isTutorialMode
    && Number(gameState.runDifficulty ?? 1) !== 0
    && Array.isArray(gameState.activeUpgradeIds)
    && gameState.activeUpgradeIds.includes('sup_15')
    && !gameState.usedRebootContractInRun;
  if (!hasReboot) return [];

  const entries = [];
  const readInfo = (raw) => {
    const name = raw?.['カード名'] || raw?.name || '状態異常';
    const rawCost = raw?.['コスト'];
    const costText = (rawCost !== null && rawCost !== undefined && rawCost !== '' && Number.isFinite(Number(rawCost)))
      ? String(Number(rawCost))
      : '—';
    const cardData = raw && typeof raw === 'object' ? { ...raw } : null;
    return { name, costText, cardData };
  };

  (gameState.drawPile || []).forEach((c) => {
    if (isStatusCardEntryForReboot(c)) entries.push({ source: 'deck', ...readInfo(c) });
  });
  (gameState.discardPile || []).forEach((c) => {
    if (isStatusCardEntryForReboot(c)) entries.push({ source: 'discard', ...readInfo(c) });
  });
  (gameState.handCards || []).forEach((mesh) => {
    const u = mesh?.userData;
    if (!isStatusCardEntryForReboot(u)) return;
    let startX = window.innerWidth * 0.5;
    let startY = window.innerHeight * 0.84;
    if (mesh?.position && uiCamera) {
      const p = mesh.position.clone().project(uiCamera);
      startX = (p.x * 0.5 + 0.5) * window.innerWidth;
      startY = (-p.y * 0.5 + 0.5) * window.innerHeight;
    }
    entries.push({ source: 'hand', startX, startY, ...readInfo(u) });
  });
  return entries;
}

/**
 * 接続確立演出の終了直後に、山札・捨て札から状態異常カードを飛び出させ、
 * 手札のものも含めて中央で一斉にグリッチ破壊する演出を再生する。
 */
function playRebootStatusPurgeEffect(purgeCards, onComplete = null) {
  stopRebootPurgeEffect();
  if (!Array.isArray(purgeCards) || purgeCards.length === 0) {
    onComplete?.();
    return;
  }

  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const isCompact = vw <= 600;
  const maxShown = isCompact ? 8 : 14;
  const shown = purgeCards.slice(0, maxShown);
  const overflowCount = purgeCards.length - shown.length;

  const getBtnCenter = (id, fallbackX, fallbackY) => {
    const btn = $(id);
    if (!btn) return { x: fallbackX, y: fallbackY };
    const r = btn.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return { x: fallbackX, y: fallbackY };
    return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
  };
  const deckOrigin = getBtnCenter('deck-view-btn', 120, 44);
  const discardOrigin = getBtnCenter('discard-view-btn', 210, 44);

  if (shown.some((c) => c.source === 'deck')) {
    const deckBtn = $('deck-view-btn');
    if (deckBtn) {
      deckBtn.classList.remove('reboot-pile-pulse');
      void deckBtn.offsetWidth;
      deckBtn.classList.add('reboot-pile-pulse');
    }
  }
  if (shown.some((c) => c.source === 'discard')) {
    const discardBtn = $('discard-view-btn');
    if (discardBtn) {
      discardBtn.classList.remove('reboot-pile-pulse');
      void discardBtn.offsetWidth;
      discardBtn.classList.add('reboot-pile-pulse');
    }
  }

  const overlay = document.createElement('div');
  overlay.id = 'reboot-purge-overlay';
  overlay.setAttribute('aria-hidden', 'true');

  const banner = document.createElement('div');
  banner.className = 'reboot-purge-banner';
  banner.textContent = `PURGING STATUS // ${purgeCards.length} CARD${purgeCards.length > 1 ? 'S' : ''}`;
  overlay.appendChild(banner);

  const cardW = isCompact ? 132 : 184;
  const cardH = Math.round(cardW * 1.5);
  const maxCols = isCompact ? 5 : 7;
  const rows = Math.ceil(shown.length / maxCols);
  // 重なりを許容しつつ、画面内に全カードが収まるステップ幅を算出
  const maxRowWidth = Math.max(cardW, vw - (isCompact ? 32 : 84));
  const preferredGapX = isCompact ? -18 : -16;
  const preferredGapY = isCompact ? -28 : -24;
  const rowStepY = rows <= 1
    ? 0
    : Math.min(cardH + preferredGapY, Math.max(48, (vh * 0.56 - cardH) / (rows - 1)));
  const destroyStaggerMs = shown.length <= 1
    ? 0
    : Math.min(85, Math.max(42, Math.round(520 / (shown.length - 1))));
  const createdTextures = [];

  const cardItems = shown.map((info, idx) => {
    const row = Math.floor(idx / maxCols);
    const colsInRow = row === rows - 1 ? shown.length - row * maxCols : maxCols;
    const col = idx - row * maxCols;
    const maxStepX = colsInRow <= 1 ? 0 : (maxRowWidth - cardW) / (colsInRow - 1);
    const stepX = colsInRow <= 1 ? 0 : Math.min(cardW + preferredGapX, maxStepX);
    const targetX = vw * 0.5 + (col - (colsInRow - 1) * 0.5) * stepX;
    const centerY = vh * 0.46;
    const targetY = centerY + (row - (rows - 1) * 0.5) * rowStepY;

    let originX = deckOrigin.x;
    let originY = deckOrigin.y;
    let sourceLabel = '山札';
    if (info.source === 'discard') {
      originX = discardOrigin.x;
      originY = discardOrigin.y;
      sourceLabel = '捨て札';
    } else if (info.source === 'hand') {
      originX = info.startX ?? vw * 0.5;
      originY = info.startY ?? vh * 0.84;
      sourceLabel = '手札';
    }

    const el = document.createElement('div');
    el.style.setProperty('--rp-w', `${cardW}px`);
    el.style.setProperty('--rp-h', `${cardH}px`);
    el.style.zIndex = String(10 + idx);

    let fullRendered = false;
    if (info.cardData && typeof createCyberCardTexture === 'function') {
      try {
        const { tex } = createCyberCardTexture(info.cardData, { useEffectiveCost: false });
        if (tex?.image) {
          createdTextures.push(tex);
          el.className = 'reboot-purge-card is-full-card';
          el.appendChild(tex.image);
          const srcBadge = document.createElement('div');
          srcBadge.className = 'reboot-purge-card-source';
          srcBadge.textContent = sourceLabel;
          el.appendChild(srcBadge);
          fullRendered = true;
        }
      } catch {
        fullRendered = false;
      }
    }

    if (!fullRendered) {
      el.className = 'reboot-purge-card';
      el.innerHTML = `
        <div class="reboot-purge-card-head">
          <span class="reboot-purge-card-err">ERROR</span>
          <span class="reboot-purge-card-cost"></span>
        </div>
        <div class="reboot-purge-card-name"></div>
        <div class="reboot-purge-card-source"></div>
      `;
      const costEl = el.querySelector('.reboot-purge-card-cost');
      const nameEl = el.querySelector('.reboot-purge-card-name');
      const srcEl = el.querySelector('.reboot-purge-card-source');
      if (costEl) costEl.textContent = info.costText;
      if (nameEl) nameEl.innerHTML = formatDisplayNameHtml(info.name);
      if (srcEl) srcEl.textContent = sourceLabel;
    }

    el.style.transform = `translate(${originX}px, ${originY}px) scale(0.28) rotate(${(idx % 2 === 0 ? -1 : 1) * 18}deg)`;
    el.style.opacity = '0';
    overlay.appendChild(el);

    return {
      el,
      originX,
      originY,
      targetX,
      targetY,
      startDelay: Math.min(240, idx * 32),
      rotOffset: (col - (colsInRow - 1) * 0.5) * 3.5 + ((idx % 2 === 0 ? -1 : 1) * 1.4),
      arcLift: info.source === 'hand' ? 42 : -36,
      destroyOffsetMs: idx * destroyStaggerMs,
      destroyed: false,
    };
  });

  let overflowTimer = null;
  if (overflowCount > 0) {
    const ov = document.createElement('div');
    ov.className = 'reboot-purge-overflow';
    ov.textContent = `+${overflowCount} MORE STATUS CARDS PURGED`;
    overlay.appendChild(ov);
    overflowTimer = setTimeout(() => {
      overflowTimer = null;
      ov.classList.add('is-visible');
    }, 220);
  }

  document.body.appendChild(overlay);
  requestAnimationFrame(() => banner.classList.add('is-visible'));

  const gen = gameState.stageGeneration;
  const startTime = performance.now();
  const flyDurationMs = 380;
  const lockAtMs = flyDurationMs + Math.min(240, (shown.length - 1) * 32) + 30;
  const baseDestroyAtMs = lockAtMs + 260;
  const lastDestroyAtMs = baseDestroyAtMs + Math.max(0, (shown.length - 1) * destroyStaggerMs);
  const shardLifeMs = 480;
  const endAtMs = lastDestroyAtMs + shardLifeMs;

  let rafId = null;
  let locked = false;
  let bannerHidden = false;
  let lastDestroySoundAt = -Infinity;
  let finished = false;
  const shards = [];
  const shardColors = ['#ff2a85', '#ff77aa', '#00f3ff', '#ffffff', '#b565ff'];

  const cleanup = () => {
    finished = true;
    if (overflowTimer) {
      clearTimeout(overflowTimer);
      overflowTimer = null;
    }
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    createdTextures.forEach((tex) => {
      try { tex?.dispose?.(); } catch { /* ignore */ }
    });
    createdTextures.length = 0;
    overlay.remove();
    $('deck-view-btn')?.classList.remove('reboot-pile-pulse');
    $('discard-view-btn')?.classList.remove('reboot-pile-pulse');
  };
  activeRebootPurgeCleanup = cleanup;

  const spawnShards = (cx, cy, bornAtMs) => {
    const count = isCompact ? 10 : 14;
    for (let i = 0; i < count; i++) {
      const s = document.createElement('div');
      s.className = 'reboot-purge-shard';
      const sz = 5 + Math.random() * 9;
      s.style.width = `${sz}px`;
      s.style.height = `${sz * (0.45 + Math.random() * 0.9)}px`;
      s.style.background = shardColors[i % shardColors.length];
      s.style.boxShadow = `0 0 8px ${shardColors[i % shardColors.length]}`;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = 150 + Math.random() * 230;
      overlay.appendChild(s);
      shards.push({
        el: s,
        bornAtMs,
        x: cx + (Math.random() - 0.5) * (cardW * 0.45),
        y: cy + (Math.random() - 0.5) * (cardH * 0.45),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 720,
      });
    }
  };

  const tick = (now) => {
    if (finished || gen !== gameState.stageGeneration) {
      if (!finished) {
        cleanup();
        activeRebootPurgeCleanup = null;
      }
      return;
    }
    const elapsed = Math.max(0, now - startTime);

    cardItems.forEach((item) => {
      if (item.destroyed) return;
      const localT = Math.max(0, Math.min(1, (elapsed - item.startDelay) / flyDurationMs));
      if (localT > 0) {
        const ease = 1 - Math.pow(1 - localT, 3);
        const x = item.originX + (item.targetX - item.originX) * ease;
        const linearY = item.originY + (item.targetY - item.originY) * ease;
        const y = linearY - Math.sin(localT * Math.PI) * item.arcLift;
        const scale = 0.28 + 0.72 * ease;
        const rot = item.rotOffset * ease + (1 - ease) * 16;
        item.el.style.opacity = `${Math.min(1, localT * 2.6)}`;
        item.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(1)}deg)`;
      }
      if (elapsed >= baseDestroyAtMs + item.destroyOffsetMs) {
        item.destroyed = true;
        if (!bannerHidden && elapsed >= lastDestroyAtMs) {
          bannerHidden = true;
          banner.classList.remove('is-visible');
        }
        if (elapsed - lastDestroySoundAt >= 85) {
          lastDestroySoundAt = elapsed;
          playDestroySound();
        }
        item.el.classList.remove('is-locking');
        item.el.classList.add('is-destroying');
        item.el.style.transform = `translate(${item.targetX.toFixed(1)}px, ${item.targetY.toFixed(1)}px) scale(1.06) rotate(${item.rotOffset.toFixed(1)}deg)`;
        spawnShards(item.targetX, item.targetY, elapsed);
      }
    });

    if (!locked && elapsed >= lockAtMs) {
      locked = true;
      cardItems.forEach((item) => {
        if (!item.destroyed) item.el.classList.add('is-locking');
      });
    }

    if (shards.length > 0) {
      shards.forEach((sh) => {
        const age = Math.max(0, elapsed - sh.bornAtMs);
        const dRatio = Math.max(0, Math.min(1, age / shardLifeMs));
        const sec = age / 1000;
        const px = sh.x + sh.vx * sec;
        const py = sh.y + sh.vy * sec + 260 * sec * sec;
        const rot = sh.rot + sh.vRot * sec;
        sh.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(${(1 - dRatio * 0.7).toFixed(2)})`;
        sh.el.style.opacity = `${Math.max(0, 1 - dRatio * 1.15).toFixed(2)}`;
      });
    }

    if (elapsed >= endAtMs) {
      cleanup();
      activeRebootPurgeCleanup = null;
      onComplete?.();
      return;
    }

    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);
}

function resumeCurrentBattleBgm() {
  if (gameState.isBossStage) {
    playBgm('battle_boss', { fadeMs: 400 });
  } else if (gameState.currentMapNodeType === 'hard') {
    playBgm('battle_hard', { fadeMs: 400 });
  } else {
    playBgm('battle_normal', { fadeMs: 400 });
  }
}

/**
 * 再起動契約（sup_15）発動演出：
 * ゲームオーバー演出へ入り、途中70%でサイバーパンク風 REBOOT テロップを割り込ませ、
 * ラン開始時の接続演出（playStageEnterTransition）経由でバトル画面へ復帰する。
 * 接続確立演出の終了直後に、山札・捨て札・手札の状態異常カード飛び出し＆破壊演出を再生する。
 */
function playRebootContractSequence({ logs = [], purgeCards = [], onComplete = null, showLogMessage = true } = {}) {
  const finishWithPurgeOrImmediate = () => {
    const finalize = () => {
      gameState.isGameOverTransitioning = false;
      playHealSound();
      if (showLogMessage && logs.length > 0) showMessage(logs.join(' / '));
      onComplete?.();
    };
    if (purgeCards.length > 0) {
      playRebootStatusPurgeEffect(purgeCards, finalize);
      return;
    }
    finalize();
  };

  if (gameState.isGameOverTransitioning) {
    onComplete?.();
    return;
  }

  const overlayEl = $('cyber-gameover-overlay');
  if (!overlayEl) {
    finishWithPurgeOrImmediate();
    return;
  }

  clearStageTimers();
  closeAllOverlays();
  stopAllLoopSE();
  gameState.isGameOverTransitioning = true;
  if ($('pass-btn')) $('pass-btn').disabled = true;
  stopBgm(400);

  const seDurationSec = 3.0;
  const seBaseMs = seDurationSec * 1000;
  const rebootAtMs = seBaseMs * 0.70; // 2.10s: 演出70%地点で REBOOT 割り込み
  const rebootHoldMs = 1450;          // REBOOT テロップ表示時間
  activeGameOverSeHandle = playGameOverSequenceSE(seDurationSec);

  const tlEl = $('go-hud-tl');
  const trEl = $('go-hud-tr');
  const blEl = $('go-hud-bl');
  const brEl = $('go-hud-br');
  const scrambleEl = $('go-p1-scramble');
  const pillEl = $('go-dc-pill');
  const mainEl = $('go-dc-main');
  const subEl = $('go-dc-sub');
  const barEl = $('go-dc-bar');
  const rebootSubEl = $('go-reboot-sub');

  const diffCfg = getDifficultyConfig(gameState.runDifficulty ?? 1);
  const sectorCode = diffCfg?.code || 'SEC-01';
  const floorLabel = `${String(gameState.currentMapFloor || 1).padStart(2, '0')}F`;

  overlayEl.className = '';
  overlayEl.style.display = 'flex';
  if (tlEl) tlEl.innerHTML = 'NAVIGATOR // EUCLID<br>PROTOCOL: FORCE-SEVER';
  if (trEl) trEl.innerHTML = `${sectorCode}<br>FLOOR: ${floorLabel}`;
  if (blEl) blEl.textContent = 'LINK STABILITY: 100.0%';
  if (brEl) brEl.innerHTML = 'AUTH BARRIER: BREACHED<br>STATUS: TERMINATING';
  if (pillEl) pillEl.textContent = 'COUNTDOWN DECAY // SYNC LOST';
  if (mainEl) mainEl.textContent = '同期クロック減速中...';
  if (subEl) subEl.textContent = `REVOKING ${sectorCode} ACCESS KEY`;
  if (barEl) barEl.style.width = '100%';
  if (scrambleEl) scrambleEl.textContent = 'AUTH-KEY: #EUCLID-VERIFIED-OK';
  if (rebootSubEl) {
    const rebootLog = logs.find((l) => l.includes('【再起動契約】')) || '';
    const statusMatch = rebootLog.match(/状態異常(\d+)枚/);
    const statusPart = statusMatch ? ` // PURGED ${statusMatch[1]} STATUS` : '';
    rebootSubEl.textContent = `SYSTEM RECOVERY INITIATED — HP ${gameState.currentHP} RESTORED${statusPart}`;
  }

  const triggerShake = () => {
    overlayEl.classList.remove('fx-shake');
    void overlayEl.offsetWidth;
    overlayEl.classList.add('fx-shake');
  };

  let slammed = false;
  let rebooting = false;
  let rebootShownAt = null;
  let transitionStarted = false;
  const gen = gameState.stageGeneration;
  const startTime = performance.now();
  const hexChars = '0123456789ABCDEF#X!?';

  const applySlamPhase = () => {
    if (slammed) return;
    slammed = true;
    overlayEl.classList.add('p1-slammed');
    if (pillEl) pillEl.textContent = 'LINK SEVERED // LOCKDOWN';
    if (mainEl) mainEl.textContent = '接続強制切断完了';
    triggerShake();
  };

  const applyRebootPhase = (nowMs = performance.now()) => {
    if (rebooting) return;
    rebooting = true;
    rebootShownAt = nowMs;
    if (activeGameOverSeHandle) {
      try {
        activeGameOverSeHandle.stop();
      } catch {
        // ignore stop errors
      }
      activeGameOverSeHandle = null;
    }
    playSkillAcquireSound();
    overlayEl.classList.add('is-dimmed', 'p1-slammed', 'is-rebooting');
    if (tlEl) tlEl.innerHTML = 'OVERRIDE // SUP-15<br>PROTOCOL: REBOOT-SYNC';
    if (blEl) blEl.textContent = 'LINK STABILITY: RECOVERING...';
    if (brEl) brEl.innerHTML = 'CONTRACT: ACTIVE<br>STATUS: REBOOTING';
    triggerShake();
  };

  const beginReconnectTransition = () => {
    if (transitionStarted || gen !== gameState.stageGeneration) return;
    transitionStarted = true;
    if (activeGameOverRafId !== null) {
      cancelAnimationFrame(activeGameOverRafId);
      activeGameOverRafId = null;
    }
    playStageEnterTransition(
      { difficulty: gameState.runDifficulty ?? 1 },
      {
        mode: 'reboot',
        floorLabel,
        onCovered: () => {
          stopGameOverOverlayEffect();
        },
        onComplete: () => {
          if (gen !== gameState.stageGeneration) return;
          resumeCurrentBattleBgm();
          finishWithPurgeOrImmediate();
        },
      }
    );
  };

  const tick = (now) => {
    if (transitionStarted || gen !== gameState.stageGeneration) {
      activeGameOverRafId = null;
      return;
    }
    const elapsed = Math.max(0, now - startTime);
    const ratio = Math.min(1, elapsed / seBaseMs);
    const stability = Math.max(0, (1 - Math.min(1, ratio / 0.72)) * 100);

    if (!rebooting) {
      if (barEl) barEl.style.width = `${stability.toFixed(1)}%`;
      if (blEl) blEl.textContent = `LINK STABILITY: ${stability.toFixed(1)}%`;
      if (ratio > 0.1) overlayEl.classList.add('is-dimmed');

      if (scrambleEl) {
        if (ratio < 0.52) {
          let code = 'AUTH-KEY: ';
          for (let i = 0; i < 14; i++) {
            code += (i === 4 || i === 9) ? '-' : hexChars[Math.floor(Math.random() * hexChars.length)];
          }
          scrambleEl.textContent = code;
        } else {
          scrambleEl.textContent = 'AUTH-KEY: #REVOKED-FORCE-CUT';
        }
      }

      if (ratio >= 0.38 && ratio < 0.52 && !slammed) {
        if (pillEl) pillEl.textContent = 'CLOCK STALL // CRITICAL';
        if (mainEl) mainEl.textContent = '量子防壁 緊急閉鎖中...';
      }

      if (ratio >= 0.52 && !slammed) {
        applySlamPhase();
      }

      if (elapsed >= rebootAtMs) {
        applyRebootPhase(now);
      }
    } else if (rebootShownAt !== null && (now - rebootShownAt) >= rebootHoldMs) {
      activeGameOverRafId = null;
      beginReconnectTransition();
      return;
    }

    activeGameOverRafId = requestAnimationFrame(tick);
  };

  activeGameOverRafId = requestAnimationFrame(tick);
}

/**
 * 盤面・マップ状態を破棄して敗北リザルト画面へ遷移する。
 */
function transitionToDefeatResultScreen(defeatContext, defeatReason, transitionOpts = {}) {
  clearStageTimers();
  closeAllOverlays();
  setDisp('ui-layer', 'none');
  setDisp('shop-screen', 'none');
  setDisp('rest-screen', 'none');
  stopRestBackground();
  setDisp('event-screen', 'none');
  stopEventBackground();
  setDisp('map-screen', 'none');
  gameState.activeShopState = null;
  gameState.activeRestState = null;
  gameState.activeEventState = null;
  gameState.mapPendingNodeId = null;
  gameState.isMapMode = false;
  gameState.isBossStage = false;
  updateBossHUD();
  clearBoardMeshes();
  clearHandCards();
  resetTargetingUI();
  gameState.currentPhase = PHASE.CLEARED;
  gameState.currentStageIdx = 0;
  openResultScreen({
    ...defeatContext,
    defeatReason: defeatReason || 'HP 0（作戦失敗）',
    ...transitionOpts,
  });
}

function showGameOver(options = {}) {
  const { reason = '', isRetire = false, openResult = false } = options || {};
  if (gameState.isGameOverTransitioning) return;
  const abortedByPlayer = Boolean(isRetire || openResult || String(reason).includes('リタイア'));

  if (!abortedByPlayer && !gameState.isTutorialMode && gameState.currentHP <= 0) {
    const rebootLogs = [];
    const purgeCards = captureRebootPurgeCards();
    if (tryTriggerRebootContract(rebootLogs)) {
      playRebootContractSequence({
        logs: rebootLogs,
        purgeCards,
        onComplete: () => {
          checkDeckOutDefeat();
        },
      });
      return;
    }
  }

  const isSimMode = isSimPracticeRun();
  const shouldOpenResult = !gameState.isTutorialMode && !isSimMode;
  const defeatContext = shouldOpenResult ? buildDefeatResultContext() : null;
  const resolvedReason = reason || (abortedByPlayer ? '作戦放棄（リタイア）' : 'HP 0（作戦失敗）');

  clearStageTimers();
  closeAllOverlays();
  stopAllLoopSE();
  gameState.isGameOverTransitioning = true;
  gameState.currentPhase = PHASE.CLEARED;
  if ($('pass-btn')) $('pass-btn').disabled = true;
  updateMulliganUI();
  stopBgm(400);

  const seDurationSec = 3.0;
  const seBaseMs = seDurationSec * 1000;
  const failedAtMs = seBaseMs * 0.72; // 2.16s: JNG-06 と同期して MISSION FAILED 点灯
  const postFailedWaitMs = 5000;      // MISSION FAILED 表示後の5.0秒ウエイト
  activeGameOverSeHandle = playGameOverSequenceSE(seDurationSec);

  const overlayEl = $('cyber-gameover-overlay');
  const tlEl = $('go-hud-tl');
  const trEl = $('go-hud-tr');
  const blEl = $('go-hud-bl');
  const brEl = $('go-hud-br');
  const scrambleEl = $('go-p1-scramble');
  const pillEl = $('go-dc-pill');
  const mainEl = $('go-dc-main');
  const subEl = $('go-dc-sub');
  const barEl = $('go-dc-bar');
  const mfTagEl = $('go-mf-tag');
  const mfSubEl = $('go-mf-sub');

  const diffCfg = getDifficultyConfig(gameState.runDifficulty ?? 1);
  const sectorCode = diffCfg?.code || 'SEC-01';
  const floorLabel = `${String(gameState.currentMapFloor || 1).padStart(2, '0')}F`;

  if (!overlayEl) {
    gameState.isGameOverTransitioning = false;
    if (shouldOpenResult) {
      transitionToDefeatResultScreen(defeatContext, resolvedReason);
    } else if (isSimMode) {
      returnToHomeMenu();
    } else {
      showMessage('HPが0になりました。左上のメニューからリトライしてください', true);
    }
    return;
  }

  overlayEl.className = '';
  overlayEl.style.display = 'flex';
  if (tlEl) tlEl.innerHTML = 'NAVIGATOR // EUCLID<br>PROTOCOL: FORCE-SEVER';
  if (trEl) trEl.innerHTML = `${sectorCode}<br>FLOOR: ${floorLabel}`;
  if (blEl) blEl.textContent = 'LINK STABILITY: 100.0%';
  if (brEl) {
    brEl.innerHTML = abortedByPlayer
      ? 'AUTH BARRIER: SEVERED<br>STATUS: ABORTING'
      : 'AUTH BARRIER: BREACHED<br>STATUS: TERMINATING';
  }
  if (pillEl) {
    pillEl.textContent = abortedByPlayer
      ? 'OPERATOR ABORT // LINK CUT'
      : 'COUNTDOWN DECAY // SYNC LOST';
  }
  if (mainEl) {
    mainEl.textContent = abortedByPlayer ? '作戦強制中断中...' : '同期クロック減速中...';
  }
  if (subEl) {
    subEl.textContent = abortedByPlayer
      ? `TERMINATING ${sectorCode} SESSION`
      : `REVOKING ${sectorCode} ACCESS KEY`;
  }
  if (barEl) barEl.style.width = '100%';
  if (scrambleEl) scrambleEl.textContent = 'AUTH-KEY: #EUCLID-VERIFIED-OK';
  if (mfTagEl) {
    mfTagEl.textContent = abortedByPlayer
      ? 'ABORT CONFIRMED // CONNECTION SEVERED'
      : 'PROTOCOL SEVERED // SYSTEM LOCKDOWN';
  }
  if (mfSubEl) {
    mfSubEl.textContent = abortedByPlayer
      ? `MISSION ABORTED BY OPERATOR — REACHED FLOOR ${floorLabel} // ${sectorCode}`
      : `SPATIAL LINK TERMINATED — REACHED FLOOR ${floorLabel} // ${sectorCode}`;
  }

  const triggerShake = () => {
    overlayEl.classList.remove('fx-shake');
    void overlayEl.offsetWidth;
    overlayEl.classList.add('fx-shake');
  };

  let slammed = false;
  let failed = false;
  let failedShownAt = null;
  let blackoutStarted = false;
  const gen = gameState.stageGeneration;
  const startTime = performance.now();
  const hexChars = '0123456789ABCDEF#X!?';

  const applySlamPhase = () => {
    if (slammed) return;
    slammed = true;
    overlayEl.classList.add('p1-slammed');
    if (pillEl) pillEl.textContent = 'LINK SEVERED // LOCKDOWN';
    if (mainEl) mainEl.textContent = '接続強制切断完了';
    triggerShake();
  };

  const applyFailedPhase = (nowMs = performance.now()) => {
    if (failed) return;
    failed = true;
    failedShownAt = nowMs;
    overlayEl.classList.add('is-dimmed', 'p1-slammed', 'is-failed');
    if (barEl) barEl.style.width = '0.0%';
    if (scrambleEl) scrambleEl.textContent = 'AUTH-KEY: #REVOKED-FORCE-CUT';
    if (blEl) blEl.textContent = 'LINK STABILITY: 0.0% [SEVERED]';
    if (brEl) brEl.innerHTML = 'AUTH BARRIER: LOCKED<br>STATUS: MISSION FAILED';
    triggerShake();
  };

  const beginBlackoutAndTransition = (isInstantSkip = false) => {
    if (blackoutStarted || gen !== gameState.stageGeneration) return;
    blackoutStarted = true;
    if (activeGameOverRafId !== null) {
      cancelAnimationFrame(activeGameOverRafId);
      activeGameOverRafId = null;
    }
    if (activeGameOverSeHandle) {
      try {
        activeGameOverSeHandle.stop();
      } catch {
        // ignore stop errors
      }
      activeGameOverSeHandle = null;
    }
    if (activeGameOverCleanupListeners) {
      activeGameOverCleanupListeners();
      activeGameOverCleanupListeners = null;
    }
    const blackoutWaitMs = isInstantSkip ? 140 : 440;
    const resultFadeMs = isInstantSkip ? 160 : 360;
    if (isInstantSkip) {
      overlayEl.style.setProperty('--go-blackout-ms', `${blackoutWaitMs}ms`);
    }
    overlayEl.classList.add('is-blackout');

    scheduleStageTimer(() => {
      if (gen !== gameState.stageGeneration) return;
      if (shouldOpenResult) {
        transitionToDefeatResultScreen(defeatContext, resolvedReason, {
          crossfadeMs: resultFadeMs,
          onCrossfadeDone: () => {
            stopGameOverOverlayEffect();
          },
        });
      } else if (isSimMode) {
        gameState.isGameOverTransitioning = false;
        returnToHomeMenu();
        stopGameOverOverlayEffect();
      } else {
        stopGameOverOverlayEffect();
        gameState.isGameOverTransitioning = false;
        showMessage('HPが0になりました。左上のメニューからリトライしてください', true);
      }
    }, blackoutWaitMs);
  };

  const handleTapSkip = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (blackoutStarted || gen !== gameState.stageGeneration) return;
    playClickSound();
    if (!failed) {
      // 1タップ目: 即座にドア閉鎖＆MISSION FAILEDロゴ点灯へ進行（ここから5秒ウエイトまたは次タップで即遷移）
      applySlamPhase();
      applyFailedPhase(performance.now());
      return;
    }
    // MISSION FAILED 表示中のタップ: 5秒ウエイトをスキップして即暗転→リザルト画面へ遷移
    beginBlackoutAndTransition(true);
  };

  const handleKeySkip = (e) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
      handleTapSkip(e);
    }
  };

  overlayEl.addEventListener('pointerdown', handleTapSkip);
  window.addEventListener('keydown', handleKeySkip, true);
  activeGameOverCleanupListeners = () => {
    overlayEl.removeEventListener('pointerdown', handleTapSkip);
    window.removeEventListener('keydown', handleKeySkip, true);
  };

  const tick = (now) => {
    if (blackoutStarted || gen !== gameState.stageGeneration) {
      activeGameOverRafId = null;
      return;
    }
    const elapsed = Math.max(0, now - startTime);
    const ratio = Math.min(1, elapsed / seBaseMs);
    const stability = Math.max(0, (1 - Math.min(1, ratio / 0.72)) * 100);

    if (!failed) {
      if (barEl) barEl.style.width = `${stability.toFixed(1)}%`;
      if (blEl) blEl.textContent = `LINK STABILITY: ${stability.toFixed(1)}%`;
      if (ratio > 0.1) overlayEl.classList.add('is-dimmed');

      if (scrambleEl) {
        if (ratio < 0.52) {
          let code = 'AUTH-KEY: ';
          for (let i = 0; i < 14; i++) {
            code += (i === 4 || i === 9) ? '-' : hexChars[Math.floor(Math.random() * hexChars.length)];
          }
          scrambleEl.textContent = code;
        } else {
          scrambleEl.textContent = 'AUTH-KEY: #REVOKED-FORCE-CUT';
        }
      }

      if (ratio >= 0.38 && ratio < 0.52 && !slammed) {
        if (pillEl) pillEl.textContent = 'CLOCK STALL // CRITICAL';
        if (mainEl) mainEl.textContent = abortedByPlayer ? '作戦セッション 強制遮断中...' : '量子防壁 緊急閉鎖中...';
      }

      // 52% (1.56s): DSC-10 と同期して左右ブラストドア閉鎖
      if (ratio >= 0.52 && !slammed) {
        applySlamPhase();
      }

      // 72% (2.16s): JNG-06 と同期して MISSION FAILED ロゴ点灯
      if (elapsed >= failedAtMs) {
        applyFailedPhase(now);
      }
    } else if (failedShownAt !== null && (now - failedShownAt) >= postFailedWaitMs) {
      // MISSION FAILED 表示から 5.0 秒経過後に暗転してリザルト画面へ遷移
      activeGameOverRafId = null;
      beginBlackoutAndTransition(false);
      return;
    }

    activeGameOverRafId = requestAnimationFrame(tick);
  };

  activeGameOverRafId = requestAnimationFrame(tick);
}

// --- 画面遷移・タイトル・メニューボタン ---
/**
 * ブリーフィングで確定した内容（難易度・支援ID・ボス特殊条件・マップシード・階層数）でシングルモードの新規ランを開始する。
 * meta-home-briefing.js の onLaunch フックから呼ばれる（旧：タイトルの btn-single による直接初期化）。
 * @param {{ difficulty: number, activeUpgradeIds: string[], bossRules: object[], mapSeed: number, totalFloors: number, freeplay?: boolean }} config
 */
function startNewRunFromBriefing(config) {
  if (!config?.skipSonar) playSonarSound();
  clearStageTimers();
  gameState.gameMode = 'single';
  gameState.isTutorialMode = false;
  gameState.currentMapNodeId = null;
  gameState.currentMapFloor = 1;
  gameState.currentMapNodeType = 'normal';
  gameState.lastNormalStageIdx = -1;
  gameState.lastHardStageIdx = -1;
  gameState.stageStartBossRules = [];
  gameState.bossActiveRules = [];
  gameState.currentStageIdx = STAGE_DATA[0]?.id ?? 101;
  // 新規ラン開始：イベント・ステージ履歴・解法履歴の状態をリセット
  gameState.seenEventIds = [];
  gameState.seenStageIds = [];
  gameState.activeEventState = null;
  gameState.runPlayHistory = [];
  gameState.currentStagePlayLog = [];
  // 技巧実績トラッカー（ラン単位で保持）
  gameState.runTrickRecords = {};
  // 累計系実績トラッカー（ラン単位で保持し、終了時に profileSave へ一括転記）
  gameState.runTotalGoals = 0;
  gameState.runTotalComboBonuses = 0;
  gameState.runTotalMoveCards = 0;
  gameState.runTotalHpHealed = 0;
  gameState.runTotalDamageTaken = 0;
  gameState.runTotalUnderPar = 0;
  gameState.runTotalNoTranslateClears = 0;
  gameState.runTotalEvents = 0;
  gameState.runTotalShopCr = 0;
  gameState.runTotalStatusDrawn = 0;
  gameState.skillRareDropRate = 0;
  gameState.cardRareDropRate = 0;
  debugBridge?.notifyHudSync?.('dropRate');
  gameState.destroyCounter = 0;
  gameState.stageStartDestroyCounter = 0;
  gameState.retryCount = 0;
  gameState.usedRebootContractInRun = false;
  gameState.rebootDamageImmuneUntilNextTurn = false;

  // 確定情報を現在のラン状態へ保存（HP・クレジット・UNDO・引き直し・初期スキル・ボス特殊条件・シード）
  const { validUpgradeIds, effects } = applyRunConfigToGameState(config, currentProfile);
  const mailConsumedProfile = consumeHomeMailsOnLaunch(currentProfile);
  const didConsumeMails = (mailConsumedProfile.storyState?.pendingHomeMails?.length ?? 0)
    !== (currentProfile.storyState?.pendingHomeMails?.length ?? 0);
  if (!config.freeplay && config.difficulty >= 1) {
    currentProfile = saveProfileToStorage({
      ...mailConsumedProfile,
      pendingBonusCr: 0,
      lastLoadout: {
        difficulty: config.difficulty,
        activeUpgradeIds: [...validUpgradeIds],
      },
    });
  } else if (didConsumeMails) {
    currentProfile = saveProfileToStorage(mailConsumedProfile);
  }
  setGameSeed(config.mapSeed);
  setStageStartSeed(config.mapSeed);

  gameState.persistentDeck = buildInitialDeck();
  gameState.stageStartDeck = cloneDeck(gameState.persistentDeck);
  recordEncounter({
    cardIds: gameState.persistentDeck.map(e => e.cardId),
    skillIds: (gameState.ownedSkills || []).map(s => s.id),
  });
  gameState.undoStack = [];
  gameState.hasUsedUndoInStage = false;
  gameState.hasUsedCardInStage = false;
  gameState.currentStagePlayLog = [];
  resetStageSkillFlags({ preserveSupplyCapsules: false });
  clearBoardMeshes();
  clearHandCards();
  resetTargetingUI();
  initDeck();
  $('stage-display').innerText = formatStageHeaderLabel(getCurrentStageData());
  gameState.currentTurn = 1;
  updateTurnUI();
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  setDisp('skill-hud', 'flex');
  setDisp('tutorial-dialog', 'none');
  gameState.currentEnergy = getEffectiveMaxEnergy() + getTurn1SupportEnergyBonus();
  gameState.lastRenderedEnergy = null;
  updateEnergyUI();
  updateHPUI();
  updateCreditsUI();
  updateSkillHUD();
  updateUndoUI();
  updateMulliganUI();
  startGame();

  // マップ初期化（生成と描画）：階層数・シード・難易度＆支援ノード補正はブリーフィング確定値を使用
  initMapSystemIfNeeded();
  const diffCfg = getDifficultyConfig(config.difficulty);
  const isPractice = config.difficulty === 0;
  mapCore.setGenerationOptions({
    totalFloors: config.totalFloors,
    hardRateBonus: isPractice ? 0 : (diffCfg?.hardRateBonus || 0),
    diffHardCapBonus: isPractice ? 0 : (diffCfg?.diffHardCapBonus || 0),
    extraShopNodes: isPractice ? 0 : (effects.shopNodeBonus || 0),
    extraRestNodes: isPractice ? 0 : (effects.restNodeBonus || 0),
    extraHardNodes: isPractice ? 0 : (effects.hardNodeBonus || 0),
  });
  mapCore.generate(config.mapSeed);
  showMapScreen(true);
  renderMapScreen();
  // 確定した初期ラン状態をセーブへ保存
  persistCurrentRunSnapshot();

  const finishStartSelection = () => {
    gameState.stageStartDeck = cloneDeck(gameState.persistentDeck);
    gameState.stageStartSkills = gameState.ownedSkills.map(s => ({ ...s }));
    gameState.stageStartMaxUndoCount = gameState.maxUndoCount;
    gameState.stageStartUndoCount = gameState.totalUndoCount;
    gameState.stageStartMulliganCount = gameState.totalMulliganCount;
    gameState.stageStartHP = gameState.currentHP;
    updateSkillHUD();
    updateDeckUI();
    persistCurrentRunSnapshot();
    renderMapScreen();
    scrollToMapActiveFloor(true);
  };
  const runRemoveStep = () => {
    if (effects.startCardRemove > 0 && gameState.persistentDeck.length > 1) {
      openDeckCardRemoveModal({
        title: `${getIconSVG('remove')}初期カード削除契約`,
        sub: '依頼開始時：デッキからカードを1枚選択して永続削除できます（スキップ可）',
        isCancellable: true,
        onRemoved: finishStartSelection,
        onCancel: finishStartSelection,
      });
    } else {
      finishStartSelection();
    }
  };
  const runSkillStep = () => {
    if (effects.startSkillChoice > 0) {
      openSkillDraftModal({
        title: `${getIconSVG('skill')}初期スキル選択`,
        sub: '初期スキル支給契約：ランダムな3つのスキルから1つ選んで取得できます（スキップ可）',
        tempRareBonus: 0,
        advanceRate: false,
        onComplete: runRemoveStep,
      });
    } else {
      runRemoveStep();
    }
  };
  // 開始時選択の競合時は「カード入手(sup_16) → スキル入手(sup_17) → 削除(sup_21)」の順で処理
  const runInitialSelections = () => {
    if (effects.startCardChoice > 0) {
      openCardRewardSequence(1, runSkillStep, { tempRareBonus: 0, advanceRate: false });
    } else {
      runSkillStep();
    }
  };
  if (config?.deferStartSelection) {
    return runInitialSelections;
  }
  runInitialSelections();
}

/** チュートリアル開始（タイトル画面メニューから呼ばれる） */
function startTutorialMode() {
  playSonarSound();
  gameState.gameMode = 'tutorial';
  gameState.isTutorialMode = true;
  gameState.isMapMode = false;
  gameState.currentMapNodeId = null;
  startGame();
  startTutorial();
}

function openTitleSingleModal() {
  const savedRun = loadRunFromStorage();
  const runSummary = summarizeRunSave(savedRun);
  const canResume = Boolean(runSummary);
  const hasSaveData = hasBrowserSaveData();
  const resumeBtn = $('btn-single-resume');
  const resumeSub = $('single-resume-sub');
  const continueMain = $('single-continue-main') || $('btn-single-continue')?.querySelector('.home-cmd-main');
  const continueSub = $('single-continue-sub');

  if (resumeBtn) {
    resumeBtn.disabled = !canResume;
  }
  if (resumeSub) {
    if (canResume) {
      resumeSub.textContent = `${runSummary.label} から作戦を再開します`;
    } else {
      resumeSub.textContent = '現在中断中の作戦データはありません';
    }
  }
  if (continueMain) {
    continueMain.textContent = hasSaveData ? 'つづきから' : 'はじめから';
  }
  if (continueSub) {
    if (hasSaveData) {
      const prof = loadProfileFromStorage();
      const rankInfo = getProfileRankInfo(prof);
      continueSub.textContent = `RANK ${rankInfo.rank}（${rankInfo.title}）でホームメニューへ進みます`;
    } else {
      continueSub.textContent = '新しいプロフィールでホームメニューへ進みます';
    }
  }
  setDisp('title-single-modal', 'flex');
}

function openTitleSystemModal() {
  const prof = currentProfile || loadProfileFromStorage();
  const bgmPct = Math.round((prof.bgmVolume ?? 0.8) * 100);
  const sePct = Math.round((prof.seVolume ?? 1.0) * 100);
  const bgmSlider = $('sys-bgm-volume');
  const bgmVal = $('sys-bgm-volume-val');
  const seSlider = $('sys-se-volume');
  const seVal = $('sys-se-volume-val');
  const qualityToggle = $('sys-render-quality');

  if (bgmSlider) bgmSlider.value = String(bgmPct);
  if (bgmVal) bgmVal.textContent = `${bgmPct}%`;
  if (seSlider) seSlider.value = String(sePct);
  if (seVal) seVal.textContent = `${sePct}%`;
  if (qualityToggle) qualityToggle.checked = prof.renderQuality === 'lite';

  setDisp('system-screen', 'flex');
}

$('btn-single')?.addEventListener('click', () => {
  unlockAudio();
  playSelectSound();
  openTitleSingleModal();
});
$('btn-single-close')?.addEventListener('click', () => {
  playClickSound();
  setDisp('title-single-modal', 'none');
});
$('title-single-modal')?.addEventListener('click', (e) => {
  if (e.target === $('title-single-modal')) {
    playClickSound();
    setDisp('title-single-modal', 'none');
  }
});
$('btn-single-resume')?.addEventListener('click', () => {
  if (!hasSavedRun()) return;
  playSelectSound();
  setDisp('title-single-modal', 'none');
  if (!resumeSavedRun()) {
    showToast('再開可能な中断データが見つかりませんでした。');
    openHomeScreen();
  }
});
$('btn-single-continue')?.addEventListener('click', () => {
  playSelectSound();
  setDisp('title-single-modal', 'none');
  currentProfile = loadProfileFromStorage();
  setBgmVolume(currentProfile.bgmVolume ?? 0.8);
  setSeVolume(currentProfile.seVolume ?? 1.0);
  syncRenderQuality(currentProfile.renderQuality || 'high');
  openHomeScreen();
});

const singleLoadInput = $('single-load-file-input');
$('btn-single-load')?.addEventListener('click', () => {
  playSelectSound();
  if (singleLoadInput) {
    singleLoadInput.value = '';
    singleLoadInput.click();
  }
});
singleLoadInput?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  requestSaveImportWithConfirm(text, {
    source: 'title',
    onImported: (imported) => {
      currentProfile = imported.profile;
      setBgmVolume(currentProfile.bgmVolume ?? 0.8);
      setSeVolume(currentProfile.seVolume ?? 1.0);
      syncRenderQuality(currentProfile.renderQuality || 'high');
      setDisp('title-single-modal', 'none');
      openHomeScreen();
    },
  });
});

$('btn-title-system')?.addEventListener('click', () => {
  unlockAudio();
  playSelectSound();
  openTitleSystemModal();
});
$('btn-system-back')?.addEventListener('click', () => {
  playClickSound();
  setDisp('system-screen', 'none');
});
$('system-screen')?.addEventListener('click', (e) => {
  if (e.target === $('system-screen')) {
    playClickSound();
    setDisp('system-screen', 'none');
  }
});
$('sys-bgm-volume')?.addEventListener('input', (e) => {
  const pct = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
  const vol = pct / 100;
  setBgmVolume(vol);
  const valEl = $('sys-bgm-volume-val');
  if (valEl) valEl.textContent = `${pct}%`;
  const homeSlider = $('home-bgm-volume');
  const homeVal = $('home-bgm-volume-val');
  if (homeSlider) homeSlider.value = String(pct);
  if (homeVal) homeVal.textContent = `${pct}%`;
  currentProfile = saveProfileToStorage({ ...currentProfile, bgmVolume: vol });
});
$('sys-se-volume')?.addEventListener('input', (e) => {
  const pct = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
  const vol = pct / 100;
  setSeVolume(vol);
  const valEl = $('sys-se-volume-val');
  if (valEl) valEl.textContent = `${pct}%`;
  const homeSlider = $('home-se-volume');
  const homeVal = $('home-se-volume-val');
  if (homeSlider) homeSlider.value = String(pct);
  if (homeVal) homeVal.textContent = `${pct}%`;
  currentProfile = saveProfileToStorage({ ...currentProfile, seVolume: vol });
});
$('sys-se-volume')?.addEventListener('change', (e) => {
  if ((Number(e.target.value) || 0) > 0) {
    playClickSound();
  }
});
$('sys-render-quality')?.addEventListener('change', (e) => {
  const mode = e.target.checked ? 'lite' : 'high';
  playClickSound();
  syncRenderQuality(mode);
  currentProfile = saveProfileToStorage({ ...currentProfile, renderQuality: mode });
  const homeLiteChk = $('chk-home-lite-mode');
  if (homeLiteChk) homeLiteChk.checked = mode === 'lite';
});
$('btn-sys-reset-profile')?.addEventListener('click', () => {
  playSelectSound();
  setDisp('confirm-reset-modal', 'flex');
});
$('confirm-reset-cancel')?.addEventListener('click', () => {
  playClickSound();
  setDisp('confirm-reset-modal', 'none');
});
$('confirm-reset-modal')?.addEventListener('click', (e) => {
  if (e.target === $('confirm-reset-modal')) {
    playClickSound();
    setDisp('confirm-reset-modal', 'none');
  }
});
$('confirm-reset-ok')?.addEventListener('click', () => {
  playSelectSound();
  resetAllSaveData();
  window.location.reload();
});
$('btn-tutorial')?.addEventListener('click', () => {
  unlockAudio();
  startTutorialMode();
});
$('btn-vs')?.addEventListener('click', () => {
  unlockAudio();
  playSelectSound();
  showToast('対戦モードは現在工事中です！今後のアップデートをお待ちください。');
});

const confirmQuitModal = $('confirm-quit-modal');
$('btn-sys-suspend')?.addEventListener('click', () => {
  if (gameState.isGameOverTransitioning) return;
  playSelectSound();
  closeSystemMenu();
  if (!gameState.isTutorialMode && Number(gameState.runDifficulty) !== 0) {
    persistCurrentRunSnapshot(gameState.isMapMode ? 'map' : 'battle');
  }
  returnToTitle();
});
$('btn-sys-retire')?.addEventListener('click', () => {
  if (gameState.isGameOverTransitioning) return;
  playSelectSound();
  closeSystemMenu();
  if (gameState.isTutorialMode) {
    returnToTitle();
    return;
  }
  if (isSimPracticeRun()) {
    setDisp('confirm-sim-abort-modal', 'flex');
    return;
  }
  setDisp('confirm-retire-modal', 'flex');
});
$('confirm-sim-abort-cancel')?.addEventListener('click', () => {
  playClickSound();
  setDisp('confirm-sim-abort-modal', 'none');
});
$('confirm-sim-abort-modal')?.addEventListener('click', (e) => {
  if (e.target === $('confirm-sim-abort-modal')) {
    playClickSound();
    setDisp('confirm-sim-abort-modal', 'none');
  }
});
$('confirm-sim-abort-ok')?.addEventListener('click', () => {
  playSelectSound();
  setDisp('confirm-sim-abort-modal', 'none');
  returnToHomeMenu();
});
$('confirm-retire-cancel')?.addEventListener('click', () => {
  playClickSound();
  setDisp('confirm-retire-modal', 'none');
});
$('confirm-retire-modal')?.addEventListener('click', (e) => {
  if (e.target === $('confirm-retire-modal')) {
    playClickSound();
    setDisp('confirm-retire-modal', 'none');
  }
});
$('confirm-retire-ok')?.addEventListener('click', () => {
  playSelectSound();
  setDisp('confirm-retire-modal', 'none');
  showGameOver({ reason: '作戦放棄（リタイア）', isRetire: true });
});
$('btn-sys-retry')?.addEventListener('click', () => {
  if (gameState.isGameOverTransitioning) return;
  playSelectSound();
  closeSystemMenu();
  if (gameState.isTutorialMode) {
    startTutorial();
    return;
  }
  const descEl = $('confirm-retry-desc');
  const curRetry = Number(gameState.retryCount) || 0;
  if (descEl) {
    if (curRetry >= 4) {
      descEl.innerHTML = 'このステージを最初からやり直しますか？<br><span class="retry-penalty-warn">※これ以上XP報酬は獲得できません</span>';
    } else if (curRetry === 3) {
      descEl.innerHTML = 'このステージを最初からやり直しますか？<br><span class="retry-penalty-warn">※クリア時のXP報酬が30%減少し、今回のリトライでXP報酬は 0 になります</span>';
    } else {
      descEl.innerHTML = `このステージを最初からやり直しますか？<br><span class="retry-penalty-warn">※クリア時のXP報酬が30%減少します（現在: -${curRetry * 30}% → リトライ後: -${(curRetry + 1) * 30}%）</span>`;
    }
  }
  setDisp('confirm-retry-modal', 'flex');
});
$('confirm-retry-cancel')?.addEventListener('click', () => {
  playClickSound();
  setDisp('confirm-retry-modal', 'none');
});
$('confirm-retry-modal')?.addEventListener('click', (e) => {
  if (e.target === $('confirm-retry-modal')) {
    playClickSound();
    setDisp('confirm-retry-modal', 'none');
  }
});
$('confirm-retry-ok')?.addEventListener('click', () => {
  playSelectSound();
  setDisp('confirm-retry-modal', 'none');
  if (gameState.isTutorialMode) {
    startTutorial();
  } else {
    gameState.retryCount = (Number(gameState.retryCount) || 0) + 1;
    loadStage(gameState.currentStageIdx, true);
  }
});
$('confirm-quit-cancel')?.addEventListener('click', () => {
  playSelectSound();
  confirmQuitModal.style.display = 'none';
});
$('confirm-quit-ok')?.addEventListener('click', () => {
  playSelectSound();
  confirmQuitModal.style.display = 'none';
  if (!gameState.isTutorialMode && (gameState.isMapMode || gameState.currentMapNodeId)) {
    clearRunFromStorage();
  }
  returnToTitle();
});
$('tut-quit-btn').onclick = () => {
  playSelectSound();
  closeSystemMenu();
  returnToTitle();
};
$('tut-retry-btn').onclick = () => {
  playSelectSound();
  if (gameState.isTutorialMode) setupTutorialStep();
};
$('mulligan-btn').onclick = () => {
  if (!canExecuteMulligan()) return;
  if ([PHASE.MAIN, PHASE.SELECT_PANEL, PHASE.TARGETING, PHASE.SELECT_HAND_CARD, PHASE.CONFIRM_CARD].includes(gameState.currentPhase)) {
    const prevHandCount = gameState.handCards.filter(c => !c.userData.isTempGenerated).length;
    if (prevHandCount === 0 && gameState.drawPile.length === 0 && gameState.discardPile.length === 0) {
      playErrorSound();
      showMessage('引き直すカードがありません', true);
      return;
    }
    playSelectSound();
    resetTargetingUI();
    gameState.totalMulliganCount--;
    gameState.handCards.forEach(c => {
      if (c.userData.isTempGenerated) return;
      const d = extractCardData(c.userData);
      d.costDiscount = 0;
      gameState.drawPile.push(d);
    });
    const turnNum = gameState.currentTurn;
    let heldStageStartInjected = [];
    if (turnNum === 1) {
      heldStageStartInjected = gameState.drawPile.filter(c => c.isStageStartInjection);
      if (heldStageStartInjected.length > 0) {
        gameState.drawPile = gameState.drawPile.filter(c => !c.isStageStartInjection);
      }
    }
    clearHandCards();
    shuffleArray(gameState.drawPile);
    gameState.currentEnergy = getEffectiveMaxEnergy() + (turnNum === 1 ? getTurn1SupportEnergyBonus() : 0);
    gameState.energySpentThisTurn = 0;
    gameState.rule12TriggeredThisTurn = false;
    if (getSkillCount(60) && gameState.currentHP === 1) {
      const gain = 2 * getSkillCount(60);
      gameState.currentEnergy += gain;
      spawnEnergyRecoveryParticles({ skillId: 60, amount: gain });
    }
    updateEnergyUI();
    const startLogs = [];
    const drawTargetCount = turnNum === 1 ? getTurnStartDrawCount(1, startLogs) : max(1, prevHandCount);
    for (let i = 0; i < drawTargetCount; i++) drawCard(startLogs);
    if (turnNum === 1) applyTurn1StockSkills(startLogs);
    if (heldStageStartInjected.length > 0) {
      heldStageStartInjected.forEach(card => {
        const pos = M.floor(sRnd() * (gameState.drawPile.length + 1));
        gameState.drawPile.splice(pos, 0, card);
      });
    }
    refreshAllHandCardVisuals();
    updateCardPositions();
    updateDeckUI();
    checkBackupPowerTrigger(startLogs);
    $('pass-btn').disabled = false;
    gameState.currentPhase = PHASE.MAIN;
    updateMulliganUI();
    checkAutoEndOrUrgentPass(startLogs.length ? `手札を引き直しました（${startLogs.join(' / ')}）` : '手札を引き直しました');
  }
};

function startGame() {
  clearStageTimers();
  gameState.starsInGame = false;
  boardGroup.rotation.set(0, 0, 0);
  titleDemoGroup.visible = false;
  closeSystemMenu();
  closeCardSelectModal();
  closeSkillSelectModal();
  setDisp('title-screen', 'none');
  setDisp('ui-layer', 'flex');
  camera.up.set(0, 1, 0);
  controls.target.set(0, 0, 3.6);
  camera.position.set(0, 36 * M.cos(TOP_DOWN_POLAR), 3.6 + 36 * M.sin(TOP_DOWN_POLAR));
  Object.assign(controls, {
    enableRotate: false,
    minAzimuthAngle: 0,
    maxAzimuthAngle: 0,
    minPolarAngle: TOP_DOWN_POLAR,
    maxPolarAngle: TOP_DOWN_POLAR,
    enablePan: true,
    enableZoom: true,
    screenSpacePanning: true
  });
  controls.enabled = true;
  controls.update();
  enforceTopDownHorizontalBoard();
}

function returnToTitle(options = {}) {
  const { skipBgm = false } = options || {};
  closeMapPeekOverlay({ silent: true });
  gameState.isTutorialMode = false;
  gameState.tutorialStepFailCount = 0;
  tutorialSeenBoardGuides = {};
  gameState.isBossStage = false;
  gameState.isMapMode = false;
  gameState.currentMapNodeId = null;
  gameState.mapPendingNodeId = null;
  gameState.isReturningToMap = false;
  gameState.currentMapNodeType = 'normal';
  gameState.lastNormalStageIdx = -1;
  gameState.lastHardStageIdx = -1;
  gameState.stageStartBossRules = [];
  gameState.specialFloors = [];
  gameState.supplyCapsules = [];
  gameState.supplyCapsuleSeq = 0;
  gameState.activeShopState = null;
  gameState.activeRestState = null;
  setDisp('shop-screen', 'none');
  setDisp('rest-screen', 'none');
  stopRestBackground();
  setDisp('event-screen', 'none');
  stopEventBackground();
  setDisp('map-screen', 'none');
  closeMetaScreens();
  updateBossHUD();
  clearStageTimers();
  stopGameOverOverlayEffect();
  gameState.isGameOverTransitioning = false;
  stopAllLoopSE();
  clearBoardMeshes();
  clearHandCards();
  closeAllOverlays();
  setTutorialInputLocked(false);
  clearTutorialGuide();
  resetTargetingUI();
  hideEuclidCommBox();
  gameState.currentPhase = PHASE.TITLE;
  updateMulliganUI();
  setDisp('ui-layer', 'none');
  setDisp('title-screen', 'flex');
  setDisp('tutorial-dialog', 'none');
  setupTitleBackdrop();
  if (!skipBgm) playBgm('title');
}

function isSimPracticeRun() {
  return !gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) === 0;
}

function returnToHomeMenu(options = {}) {
  returnToTitle({ skipBgm: true });
  openHomeScreen(options);
}

function formatStageHeaderLabel(stage) {
  if (gameState.isTutorialMode) return 'チュートリアル';
  const floor = gameState.currentMapFloor || 1;
  const rawType = (gameState.isBossStage || stage?.nodeType === 'boss')
    ? 'boss'
    : (gameState.currentMapNodeType || stage?.nodeType || 'normal');
  return `${floor}F - ${String(rawType).toUpperCase()}`;
}

function spawnBossObstacles(rules = []) {
  gameState.activeObstacleSpecs = [];
  const specs = [];
  for (const r of rules || []) {
    switch (r.id) {
      case 'rule_22': specs.push([1, 1], [1, 1]); break;
      case 'rule_23': specs.push(...Array.from({ length: 4 }, () => [1, 1])); break;
      case 'rule_24': specs.push(...Array.from({ length: 8 }, () => [1, 1])); break;
      case 'rule_25': specs.push(sRnd() < 0.5 ? [1, 4] : [4, 1]); break;
      case 'rule_26': specs.push(sRnd() < 0.5 ? [1, 4] : [4, 1], sRnd() < 0.5 ? [1, 4] : [4, 1]); break;
      case 'rule_27': specs.push([3, 3]); break;
      case 'rule_28': specs.push([3, 3], sRnd() < 0.5 ? [1, 4] : [4, 1]); break;
      case 'rule_33': specs.push(...Array.from({ length: 12 }, () => [1, 1])); break;
      case 'rule_34': specs.push(sRnd() < 0.5 ? [1, 4] : [4, 1], sRnd() < 0.5 ? [1, 4] : [4, 1], sRnd() < 0.5 ? [1, 4] : [4, 1]); break;
      case 'rule_35': specs.push([3, 3], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1]); break;
      default: break;
    }
  }
  specs.sort((a, b) => (b[0] * b[1]) - (a[0] * a[1]));
  const placedRects = [];
  for (const [w, h] of specs) {
    const pos = findObstacleWarpPlacement({
      width: w,
      height: h,
      activePanels: gameState.panelMeshes,
      activeHoles: gameState.holeMeshes,
      otherObstacles: placedRects,
      supplyCapsules: gameState.supplyCapsules,
      rng: sRnd,
    });
    if (pos) {
      placedRects.push({ x: pos.x, z: pos.z, width: w, height: h });
      gameState.activeObstacleSpecs.push({ w, h, x: pos.x, z: pos.z, remainingTurns: 5 });
      createObstacleFieldMesh(w, h, pos.x, pos.z, 5);
    } else {
      console.warn('妨害フィールドの配置領域を確保できませんでした:', w, h);
    }
  }
}

function spawnStageSpecialFloors(rules = []) {
  gameState.specialFloors = [];
  const specs = getSpecialFloorConfigsForRules(rules);
  if (!specs.length) {
    syncSpecialFloorsFromState([]);
    return;
  }
  gameState.specialFloors = findSpecialFloorPlacements({
    specs,
    activePanels: gameState.panelMeshes,
    activeHoles: gameState.holeMeshes,
    defenseFields: gameState.activeObstacleSpecs,
    rng: sRnd,
  });
  syncSpecialFloorsFromState(gameState.specialFloors);
}

function processObstacleWarpOnTurnEnd(turnEndLogs = []) {
  const warpingIndices = tickObstacleWarpTimers();
  if (!warpingIndices.length) return;
  const specs = gameState.activeObstacleSpecs;
  const warpSet = new Set(warpingIndices);
  const fixedOthers = specs
    .filter((sp, i) => sp && !warpSet.has(i))
    .map(sp => ({ x: sp.x, z: sp.z, width: sp.w, height: sp.h }));

  const orderedIndices = [...warpingIndices].sort((a, b) => {
    const sa = specs[a];
    const sb = specs[b];
    return ((sb?.w || 0) * (sb?.h || 0)) - ((sa?.w || 0) * (sa?.h || 0));
  });

  const warpPositions = [];
  let warpedCount = 0;

  for (const idx of orderedIndices) {
    const sp = specs[idx];
    if (!sp) continue;
    const dest = findObstacleWarpPlacement({
      width: sp.w,
      height: sp.h,
      prevX: sp.x,
      prevZ: sp.z,
      activePanels: gameState.panelMeshes,
      activeHoles: gameState.holeMeshes,
      otherObstacles: fixedOthers,
      supplyCapsules: gameState.supplyCapsules,
      specialFloors: gameState.specialFloors,
      rng: sRnd,
    });
    if (dest) {
      warpPositions.push(
        { x: sp.x + sp.w * 0.5, z: sp.z + sp.h * 0.5, role: 'hole' },
        { x: dest.x + sp.w * 0.5, z: dest.z + sp.h * 0.5, role: 'panel' }
      );
      sp.x = dest.x;
      sp.z = dest.z;
      warpedCount++;
    }
    sp.remainingTurns = 5;
    fixedOthers.push({ x: sp.x, z: sp.z, width: sp.w, height: sp.h });
  }

  syncObstaclesFromSpecs(specs);
  if (warpedCount > 0) {
    (viewHooks?.playBossSpawnEffect || playBossSpawnEffect)(warpPositions);
    turnEndLogs.push('妨害フィールドがワープした！');
  }
}

// --- ステージ読込・チュートリアル ---
function loadStage(stageIdx, isRetry = false, options = {}) {
  const preserveSupplyCapsules = Boolean(options?.preserveSupplyCapsules);
  if (stageIdx !== undefined && stageIdx !== null) {
    gameState.currentStageIdx = stageIdx;
  }
  gameState.isMapMode = false;
  setDisp('map-screen', 'none');
  setDisp('title-screen', 'none');
  setDisp('canvas-container', 'block');
  setBattleHudVisible(true);
  window.dispatchEvent(new Event('resize'));
  clearStageTimers();
  stopGameOverOverlayEffect();
  gameState.isGameOverTransitioning = false;
  stopAllLoopSE();
  clearBoardMeshes();
  resetTargetingUI();
  closeSystemMenu();
  closeCardSelectModal();
  closeSkillSelectModal();
  let stage = getCurrentStageData();
  gameState.currentTurn = 1;
  setDisp('hp-display', 'block');
  setDisp('credit-display', 'block');
  gameState.isBossStage = !!stage.isBoss;
  if (gameState.isBossStage) {
    // ※ ラン結果の確定はボス撃破時（showStageClear 内）で行う（開始時には呼ばない）
    assignStageSpecialRules({ isBoss: true, isRetry });
    stage = getCurrentStageData();
    gameState.bossMaxHP = stage.bossMaxHP || 10;
    gameState.bossCurrentHP = gameState.bossMaxHP;
    bossDisplayHP = gameState.bossMaxHP;
    gameState.bossSpawnCountdown = stage.spawnIntervalTurns || 3;
  } else {
    bossDisplayHP = null;
    assignStageSpecialRules({ isBoss: false, nodeType: gameState.currentMapNodeType, isRetry });
  }
  $('stage-display').innerText = formatStageHeaderLabel(stage);
  syncHeaderMapPeekButton();
  updateTurnUI();
  updateBossHUD();
  setDisp('skill-hud', 'flex');
  setDisp('tutorial-dialog', 'none');
  setDisp('side-buttons', 'flex');
  setDisp('pass-btn', 'flex');
  setDisp('undo-btn', 'flex');
  setDisp('mulligan-btn', 'flex');
  $('pass-btn').disabled = false;
  if (!isRetry) {
    resetTransientUndoCountToMax();
    gameState.stageStartMaxUndoCount = gameState.maxUndoCount;
    gameState.stageStartUndoCount = gameState.totalUndoCount;
    gameState.stageStartMulliganCount = gameState.totalMulliganCount;
    gameState.stageStartHP = gameState.currentHP;
    gameState.stageStartCredits = gameState.playerCredits;
    gameState.stageStartDeck = cloneDeck(gameState.persistentDeck);
    gameState.stageStartSkills = gameState.ownedSkills.map(s => ({ ...s }));
    gameState.stageStartDestroyCounter = gameState.destroyCounter;
    gameState.stageStartBossRules = (gameState.isBossStage || gameState.currentMapNodeType === 'hard')
      ? gameState.bossActiveRules.map(r => ({ ...r }))
      : [];
    setStageStartSeed(Date.now());
  } else {
    gameState.maxUndoCount = gameState.stageStartMaxUndoCount;
    gameState.totalUndoCount = gameState.stageStartUndoCount;
    gameState.totalMulliganCount = gameState.stageStartMulliganCount;
    gameState.currentHP = gameState.stageStartHP;
    gameState.playerCredits = gameState.stageStartCredits;
    gameState.persistentDeck = cloneDeck(gameState.stageStartDeck);
    gameState.ownedSkills = gameState.stageStartSkills.map(s => ({ ...s }));
    gameState.destroyCounter = gameState.stageStartDestroyCounter;
    if ((gameState.isBossStage || gameState.currentMapNodeType === 'hard') && gameState.stageStartBossRules.length > 0) {
      gameState.bossActiveRules = gameState.stageStartBossRules.map(r => ({ ...r }));
      if (gameState.isBossStage) {
        stage = getCurrentStageData();
        gameState.bossSpawnCountdown = stage.spawnIntervalTurns || 3;
      }
      updateBossHUD();
    }
    setGameSeed(getStageStartSeed());
  }
  gameState.hasUsedUndoInStage = false;
  gameState.hasUsedCardInStage = false;
  gameState.currentStagePlayLog = [];
  resetStageSkillFlags({ preserveSupplyCapsules });
  const startLogs = [];
  if (getSkillCount(11)) {
    const healed = healHP(getSkillCount(11), true);
    flashSkillHUD(11);
    if (healed > 0) startLogs.push(`【クイックリペア】HP+${healed}`);
  }
  updateTurnUI();
  updateHPUI();
  updateCreditsUI();
  updateSkillHUD();
  gameState.currentEnergy = getEffectiveMaxEnergy() + getTurn1SupportEnergyBonus();
  if (getSkillCount(60) && gameState.currentHP === 1) {
    const gain = 2 * getSkillCount(60);
    gameState.currentEnergy += gain;
    flashSkillHUD(60);
    startLogs.push(`【デッドライン】エナジー+${gain}`);
  }
  gameState.lastRenderedEnergy = null;
  updateEnergyUI();
  if (getSkillCount(60) && gameState.currentHP === 1) {
    spawnEnergyRecoveryParticles({ skillId: 60, amount: 2 * getSkillCount(60) });
  }
  gameState.undoStack = [];
  updateUndoUI();
  updateMulliganUI();

  // Step 1: 初期パネル・穴（ホール）の配置
  const activeShapeSpecs = gameState.isBossStage ? (stage.initialShapes || []) : (stage.shapes || []);
  if (activeShapeSpecs.length > 0) {
    const placements = solveStagePlacements(activeShapeSpecs, {
      rng: sRnd,
      existingPanels: gameState.panelMeshes,
      existingHoles: gameState.holeMeshes,
      obstacles: [],
      supplyCapsules: gameState.supplyCapsules,
      shapeVerticesResolver: getShapeVertices,
      distanceBands: DISTANCE_BANDS,
    });
    (placements || []).forEach((pl, i) => {
      const { pMesh } = createPanelAndHole(
        getShapePoints(pl.shapeKey),
        pl.initPos,
        pl.rotP,
        pl.holePos,
        pl.rotH,
        pl.isFlipped,
        `panel_${i}`
      );
      pMesh.userData.shapeKey = pl.shapeKey;
    });
  }
  if (gameState.isBossStage) {
    gameState.bossGoalsThisTurn = 0;
    gameState.bossPairSeq = 0;
    if (activeShapeSpecs.length === 0) {
      for (let i = 0; i < 2; i++) {
        spawnBossPanelAndHolePair();
      }
    }
  }

  // Step 2: 妨害フィールド（grp_defense）の配置
  if (gameState.bossActiveRules.length > 0) {
    spawnBossObstacles(gameState.bossActiveRules);
  }

  // Step 3: 特殊床（grp_floor）の配置
  if (gameState.bossActiveRules.length > 0) {
    spawnStageSpecialFloors(gameState.bossActiveRules);
  } else {
    syncSpecialFloorsFromState([]);
  }
  syncSupplyCapsulesFromState(gameState.supplyCapsules);
  initDeck();
  clearHandCards();
  gameState.currentPhase = PHASE.MAIN;
  const initialDrawCount = getTurnStartDrawCount(1, startLogs);
  for (let i = 0; i < initialDrawCount; i++) drawCard(startLogs);
  applyTurn1StockSkills(startLogs);
  if ((gameState.isBossStage || gameState.currentMapNodeType === 'hard') && gameState.bossActiveRules.length > 0) {
    const names = gameState.bossActiveRules.map(r => r['ルール名'] || r.name).join('・');
    startLogs.unshift(`特殊条件【${names}】発動`);
  }
  applyStageStartRuleAndSkillInjections(startLogs);
  flushStageStartTempCardVisual(gameState.isBossStage ? 1850 : 180);
  recordEncounter({
    ruleIds: (gameState.bossActiveRules || []).map(r => r.id),
    cardIds: [
      ...(gameState.drawPile || []).map(c => c.id),
      ...(gameState.handCards || []).map(m => m.userData?.id),
    ],
  });
  if (!isRetry && (gameState.isBossStage || gameState.currentMapNodeType === 'hard') && (gameState.bossActiveRules || []).length > 0) {
    recordRuleEncounterStats((gameState.bossActiveRules || []).map(r => r.id));
  }
  refreshAllHandCardVisuals();
  updateCardPositions();
  checkBackupPowerTrigger(startLogs);
  if (checkDeckOutDefeat()) return;
  updateMulliganUI();
  const hasMirrorHoleOnBoard = (gameState.holeMeshes || []).some(h => h.visible && h.scale.x < 0);
  if (gameState.isBossStage) {
    triggerBossWarningTelop();
    scheduleStageTimer(() => announceTurn(1), 1700);
    scheduleStageTimer(() => {
      const startTriggers = ['on_first_boss'];
      if (hasMirrorHoleOnBoard) startTriggers.push('on_first_mirror_hole');
      triggerPlayGuideEvents(startTriggers);
    }, 2150);
    showEuclidMessage('battle_boss_enter', 'ALERT', {}, { layout: 'battle', duration: 0 });
  } else {
    if (!gameState.isTutorialMode && gameState.currentMapNodeType === 'hard') {
      // ハードノード戦闘開始時は map.ogg をフェードアウトしつつ battle_hard.ogg をフェードなしで再生
      playBgm('battle_hard', { fadeOutMs: 500, fadeInMs: 0 });
    } else if (!gameState.isTutorialMode) {
      // ノーマルノード戦闘時はマップBGMから小節開始を合わせてクロスフェード切替
      playBgm('battle_normal', { fadeMs: 2400 });
    } else {
      // チュートリアル等はマップBGMを継続再生する
      playBgm('map');
    }
    if (gameState.currentMapNodeType === 'hard') {
      triggerHardNodeEntryFlash();
      scheduleStageTimer(() => {
        const startTriggers = ['on_first_hard'];
        if (hasMirrorHoleOnBoard) startTriggers.push('on_first_mirror_hole');
        triggerPlayGuideEvents(startTriggers);
      }, 680);
    } else if (hasMirrorHoleOnBoard) {
      scheduleStageTimer(() => {
        triggerPlayGuideEvents('on_first_mirror_hole');
      }, 280);
    }
    announceTurn(1);
    showMessage(startLogs.length ? `${startLogs.join(' / ')} / 移動カードを選択してください` : '移動カードを選択してください');
  }
}

function startTutorial() {
  playBgm('map');
  gameState.isMapMode = false;
  setDisp('map-screen', 'none');
  setBattleHudVisible(true);
  clearStageTimers();
  gameState.isTutorialMode = true;
  gameState.tutorialStep = 1;
  gameState.tutorialStepFailCount = 0;
  tutorialSeenBoardGuides = {};
  gameState.specialFloors = [];
  gameState.supplyCapsules = [];
  gameState.supplyCapsuleSeq = 0;
  gameState.currentEnergy = 99;
  gameState.lastRenderedEnergy = null;
  updateEnergyUI();
  gameState.hasUsedUndoInStage = false;
  gameState.hasUsedCardInStage = false;
  gameState.ownedSkills = [];
  syncHeaderMapPeekButton();
  $('stage-display').innerText = 'チュートリアル';
  gameState.currentTurn = 1;
  updateTurnUI();
  setDisp('hp-display', 'block');
  gameState.maxHP = 10;
  gameState.currentHP = 10;
  updateHPUI();
  setDisp('credit-display', 'none');
  gameState.isBossStage = false;
  updateBossHUD();
  setDisp('skill-hud', 'flex');
  updateSkillHUD();
  setDisp('side-buttons', 'none');
  setDisp('tutorial-dialog', 'flex');
  setDisp('pass-btn', 'none');
  setDisp('tut-retry-btn', 'block');
  setDisp('tut-quit-btn', 'none');
  $('pass-btn').disabled = false;
  gameState.persistentDeck = buildInitialDeck();
  initDeck();
  setupTutorialStep();
}

function generateTutorialStage(step) {
  clearBoardMeshes();
  const posP = step === 1 ? { x: -2, z: 2 } : step === 2 ? { x: -5, z: 2 } : { x: -6, z: -1 };
  const posH = step === 1 ? { x: 1, z: 4 } : posP;
  const { pMesh, hMesh } = createPanelAndHole(getShapePoints('TRI_ISO'), posP, 0, posH, 0, false, 'tutorial_panel');
  if (step === 2 || step === 3) {
    pivot.position.set(0, 0, 0);
    pivot.rotation.set(0, 0, 0);
    pivot.quaternion.identity();
    scene.attach(hMesh);
    pivot.attach(hMesh);
    if (step === 2) pivot.rotation.y = -PI / 2;
    else pivot.quaternion.setFromAxisAngle(V3(0, 0, 1), PI);
    scene.attach(hMesh);
    snapRotation(hMesh);
    hMesh.position.x = round(hMesh.position.x);
    hMesh.position.z = round(hMesh.position.z);
    clampMeshToGrid(pMesh);
    clampMeshToGrid(hMesh);
    strictSnap(pMesh);
    strictSnap(hMesh);
  }
}

function setTutorialInputLocked(locked) {
  const isLocked = Boolean(locked);
  gameState.tutorialInputLocked = isLocked;
  $('ui-layer')?.classList.toggle('tutorial-input-locked', isLocked);
  if (typeof controls !== 'undefined' && controls) {
    controls.enabled = !isLocked && !gameState.isDraggingPanel;
  }
  setTutorialGuideBubble({ isLocked });
}

const TUTORIAL_STEP_GUIDES = {
  1: {
    badge: 'STEP 1',
    cardText: 'カードを選択',
    cardMessage: '赤い枠のカードを選択してください',
    panelText: '頂点をドラッグして',
    panelMessage: '赤い枠の図形の頂点（光る点）をドラッグしてください',
    holeText: 'このワクにはまるように重ねてください',
    holeHintText: 'ヒント：右に3マス・下に2マス（合計5マス）動かして重ねよう',
    holeMessage: '赤い枠の穴にはまるように重ねてください',
    confirmText: '移動を確定させてください',
    confirmMessage: '赤い枠の確定パネルから「この移動で確定する」を押してください',
  },
  2: {
    badge: 'STEP 2',
    cardText: 'カードを選択',
    cardMessage: '赤い枠のカードを選択してください',
    panelText: '回転の中心となる格子点をクリック',
    panelMessage: '赤い枠の図形を回す中心（格子点）をクリックしてください',
    holeText: 'このワクにはまるように回転させてください',
    holeHintText: 'ヒント：中央の青い丸 (0, 0) をクリックして -90° で確定しよう',
    holeMessage: '赤い枠の穴にはまる回転中心を選んでください',
    hintGrid: [0, 0],
    confirmText: '回転方向を選んで移動を確定させてください',
    confirmSingleDirText: '移動を確定させてください',
    confirmMessage: '赤い枠の確定パネルから回転方向を選び「この移動で確定する」を押してください',
  },
  3: {
    badge: 'STEP 3',
    cardText: 'カードを選択',
    cardMessage: '赤い枠のカードを選択してください',
    panelText: '対称軸（縦線）を通る格子点をクリック',
    panelMessage: '赤い枠の図形を裏返す対称軸（格子点）をクリックしてください',
    holeText: 'このワクにはまるように裏返してください',
    holeHintText: 'ヒント：中央の青い縦線 (x = 0) 上の格子点をクリックしよう',
    holeMessage: '赤い枠の穴にはまる対称軸の位置を選んでください',
    hintGrid: [0, -1],
    confirmText: '移動を確定させてください',
    confirmMessage: '赤い枠の確定パネルから「この移動で確定する」を押してください',
  },
};

function getTutorialStepHoleGuideText(step) {
  const guide = TUTORIAL_STEP_GUIDES[step];
  if (!guide) return '';
  return (gameState.tutorialStepFailCount >= 2 && guide.holeHintText) ? guide.holeHintText : guide.holeText;
}

function applyTutorialStepHintRing(step) {
  const guide = TUTORIAL_STEP_GUIDES[step];
  if (gameState.tutorialStepFailCount >= 2 && Array.isArray(guide?.hintGrid)) {
    showTutorialHintRing(guide.hintGrid[0], guide.hintGrid[1]);
  } else {
    hideTutorialHintRing();
  }
}

function startTutorialCardGuide(step = gameState.tutorialStep, { skipWait = false } = {}) {
  const guide = TUTORIAL_STEP_GUIDES[step];
  if (!gameState.isTutorialMode || !guide || gameState.tutorialStep !== step) return;
  const cardMesh = gameState.handCards[0];
  if (!cardMesh) return;
  const gen = gameState.stageGeneration;
  const isRepeat = gameState.tutorialStepFailCount > 0 || Boolean(tutorialSeenBoardGuides[step]);
  if (skipWait) {
    tutorialWaitAdvanceFn = null;
    setTutorialInputLocked(false);
    setTutorialGuideTarget({
      type: 'card',
      mesh: cardMesh,
      text: guide.cardText,
      badge: guide.badge,
      isLocked: false,
      spawnBurst: true,
    });
    showMessage(guide.cardMessage);
    return;
  }
  const waitMs = isRepeat ? 320 : 900;
  let activeToken = 0;
  const unlock = () => {
    activeToken++;
    if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== step) return;
    tutorialWaitAdvanceFn = null;
    setTutorialInputLocked(false);
  };
  setTutorialInputLocked(true);
  playSubmarinePingSound();
  setTutorialGuideTarget({
    type: 'card',
    mesh: cardMesh,
    text: guide.cardText,
    badge: guide.badge,
    isLocked: true,
    lockDurationMs: waitMs,
    spawnBurst: true,
  });
  showMessage(guide.cardMessage);
  tutorialWaitAdvanceFn = unlock;
  const myToken = ++activeToken;
  scheduleStageTimer(() => {
    if (myToken !== activeToken) return;
    unlock();
  }, waitMs);
}

function startTutorialBoardGuide(step = gameState.tutorialStep) {
  const guide = TUTORIAL_STEP_GUIDES[step];
  if (!gameState.isTutorialMode || !guide || gameState.tutorialStep !== step) return;
  const pMesh = gameState.selectedPanel;
  const hMesh = gameState.holeMeshes.find(h => h && h.visible);
  if (!pMesh || !hMesh) return;
  const gen = gameState.stageGeneration;
  const isRepeat = gameState.tutorialStepFailCount > 0 || Boolean(tutorialSeenBoardGuides[step]);
  const panelWaitMs = isRepeat ? 550 : 1800;
  const holeWaitMs = isRepeat ? 550 : 1500;
  let activeToken = 0;

  clearTutorialGuide();
  setTutorialInputLocked(true);

  const finishGuide = () => {
    activeToken++;
    if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== step) return;
    tutorialWaitAdvanceFn = null;
    setTutorialInputLocked(false);
    applyTutorialStepHintRing(step);
  };

  const showHolePhase = () => {
    const token = ++activeToken;
    if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== step) return;
    tutorialSeenBoardGuides[step] = true;
    playSubmarinePingSound();
    setTutorialGuideTarget({
      type: 'hole',
      mesh: hMesh,
      text: getTutorialStepHoleGuideText(step),
      badge: gameState.tutorialStepFailCount >= 2 ? `${guide.badge} HINT` : guide.badge,
      isLocked: true,
      lockDurationMs: holeWaitMs,
      spawnBurst: true,
    });
    showMessage(guide.holeMessage);
    tutorialWaitAdvanceFn = finishGuide;
    scheduleStageTimer(() => {
      if (token !== activeToken) return;
      finishGuide();
    }, holeWaitMs);
  };

  const showPanelPhase = () => {
    const token = ++activeToken;
    if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== step) return;
    playSubmarinePingSound();
    setTutorialGuideTarget({
      type: 'panel',
      mesh: pMesh,
      text: guide.panelText,
      badge: guide.badge,
      isLocked: true,
      lockDurationMs: panelWaitMs,
      spawnBurst: true,
    });
    showMessage(guide.panelMessage);
    tutorialWaitAdvanceFn = showHolePhase;
    scheduleStageTimer(() => {
      if (token !== activeToken) return;
      showHolePhase();
    }, panelWaitMs);
  };

  const introToken = ++activeToken;
  tutorialWaitAdvanceFn = showPanelPhase;
  scheduleStageTimer(() => {
    if (introToken !== activeToken) return;
    showPanelPhase();
  }, isRepeat ? 140 : 240);
}

function startTutorialConfirmGuide(step = gameState.tutorialStep, { skipWait = false, customText = null } = {}) {
  const guide = TUTORIAL_STEP_GUIDES[step];
  if (!gameState.isTutorialMode || !guide || gameState.tutorialStep !== step) return;
  const actionUi = $('action-ui');
  if (!actionUi || actionUi.style.display === 'none') return;
  const text = customText || guide.confirmText;
  const gen = gameState.stageGeneration;
  const isRepeat = gameState.tutorialStepFailCount > 0;
  clearTutorialGuide();
  if (skipWait) {
    tutorialWaitAdvanceFn = null;
    setTutorialInputLocked(false);
    setTutorialGuideTarget({
      type: 'dom',
      element: actionUi,
      preferBelow: true,
      text,
      badge: guide.badge,
      isLocked: false,
      spawnBurst: true,
    });
    showMessage(guide.confirmMessage);
    return;
  }
  const waitMs = isRepeat ? 300 : 750;
  let activeToken = 0;
  const unlock = () => {
    activeToken++;
    if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== step) return;
    tutorialWaitAdvanceFn = null;
    setTutorialInputLocked(false);
  };
  setTutorialInputLocked(true);
  playSubmarinePingSound();
  setTutorialGuideTarget({
    type: 'dom',
    element: actionUi,
    preferBelow: true,
    text,
    badge: guide.badge,
    isLocked: true,
    lockDurationMs: waitMs,
    spawnBurst: true,
  });
  showMessage(guide.confirmMessage);
  tutorialWaitAdvanceFn = unlock;
  const myToken = ++activeToken;
  scheduleStageTimer(() => {
    if (myToken !== activeToken) return;
    unlock();
  }, waitMs);
}

function triggerTutorialAutoRetry({ mode = 'step', reason = '失敗しました！自動でやり直します…', targetMesh = null } = {}) {
  if (!gameState.isTutorialMode) return;
  const gen = gameState.stageGeneration;
  const step = gameState.tutorialStep;
  gameState.tutorialStepFailCount = (gameState.tutorialStepFailCount || 0) + 1;
  tutorialWaitAdvanceFn = null;
  setTutorialInputLocked(true);
  playErrorSound();
  showMessage(reason, true);
  if (targetMesh) animateShake(targetMesh);

  if (mode === 'drag' && step === 1) {
    const hMesh = gameState.holeMeshes.find(h => h && h.visible);
    if (hMesh) {
      setTutorialGuideTarget({
        type: 'hole',
        mesh: hMesh,
        text: '距離が違います！自動でやり直します…',
        badge: 'RETRY',
        isLocked: true,
        lockLabel: 'やり直し中...',
        lockDurationMs: 1150,
        isError: true,
        spawnBurst: false,
      });
    }
    scheduleStageTimer(() => {
      if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== step) return;
      setTutorialInputLocked(false);
      if (hMesh) {
        setTutorialGuideTarget({
          type: 'hole',
          mesh: hMesh,
          text: getTutorialStepHoleGuideText(step),
          badge: gameState.tutorialStepFailCount >= 2 ? 'STEP 1 HINT' : 'STEP 1',
          isLocked: false,
          isError: false,
          spawnBurst: true,
        });
      }
      showMessage('縦横合計5マスになるように頂点をドラッグしてください');
    }, 1150);
    return;
  }

  clearTutorialGuide();
  scheduleStageTimer(() => {
    if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== step) return;
    setupTutorialStep();
  }, 1250);
}

const STEP4_HUD_HIGHLIGHTS = [
  {
    key: 'hand',
    buildTarget: () => ({
      type: 'hand',
      text: '手札（最初5枚／毎ターン+1枚）',
      badge: 'STEP 4',
    }),
  },
  {
    key: 'energy',
    buildTarget: () => ({
      type: 'dom',
      element: $('energy-hud'),
      text: 'カード使用にエナジーを消費',
      badge: 'STEP 4',
    }),
  },
  {
    key: 'turn_hp',
    buildTarget: () => ({
      type: 'dom',
      elements: [$('turn-display'), $('hp-display')],
      preferBelow: true,
      text: '規定ターン超過でHP-1／HP 0で敗北',
      badge: 'STEP 4',
    }),
  },
];

function focusStep4HudHighlight(idx) {
  if (!gameState.isTutorialMode || gameState.tutorialStep !== 4) return;
  const spec = STEP4_HUD_HIGHLIGHTS[idx % STEP4_HUD_HIGHLIGHTS.length];
  if (!spec) return;
  document.querySelectorAll('.tut-step4-item').forEach(el => {
    el.classList.toggle('is-active', el.dataset.tutHud === spec.key);
  });
  setTutorialGuideTarget({
    ...spec.buildTarget(),
    isLocked: false,
    spawnBurst: true,
  });
}

function startStep4HudTour() {
  clearTutorialStep4TourTimer();
  const gen = gameState.stageGeneration;
  let idx = 0;
  focusStep4HudHighlight(idx);
  tutorialStep4TourTimer = setInterval(() => {
    if (gen !== gameState.stageGeneration || !gameState.isTutorialMode || gameState.tutorialStep !== 4) {
      clearTutorialStep4TourTimer();
      return;
    }
    idx = (idx + 1) % STEP4_HUD_HIGHLIGHTS.length;
    focusStep4HudHighlight(idx);
  }, 2600);
}

function setupTutorialStep() {
  clearStageTimers();
  clearHandCards();
  resetTargetingUI();
  setTutorialInputLocked(false);
  clearTutorialGuide();
  $('pass-btn').disabled = false;
  const titleEl = $('tutorial-title'), textEl = $('tutorial-text'), stepEl = $('tutorial-step-indicator');
  if (gameState.tutorialStep >= 1 && gameState.tutorialStep <= 3) {
    generateTutorialStage(gameState.tutorialStep);
    setDisp('action-ui', 'none');
  }
  const steps = {
    1: [
      `${getIconSVG('tutorial', 'inline-ui-icon')}STEP 1: 平行移動してみよう`,
      '<b>目標</b>：赤い枠の穴にぴったり重ねる<br><br><b>コツ</b>：<b>【平行移動(距離:5)】</b>を使い、頂点をドラッグして縦横の合計が<b>5マス</b>になる位置へ動かします。',
      parseCardAttributes({
        'カード名': '平行移動（チュートリアル）',
        '種類': '平行移動',
        '効果': '縦横合計5マス移動する',
        'コスト': '0',
        'レアリティ': 'common',
        limit: 5
      })
    ],
    2: [
      `${getIconSVG('tutorial', 'inline-ui-icon')}STEP 2: 回転移動してみよう`,
      '<b>目標</b>：90°回転して緑の枠に重ねる<br><br><b>コツ</b>：盤面の<b>格子点（線の交点）</b>をクリックして回転中心を決め、回転方向を選んで確定します。',
      parseCardAttributes({
        'カード名': '回転移動（チュートリアル）',
        '種類': '回転移動',
        '効果': '90度回転移動する',
        'コスト': '0',
        'レアリティ': 'common',
        angle: 90
      })
    ],
    3: [
      `${getIconSVG('tutorial', 'inline-ui-icon')}STEP 3: 対称移動してみよう`,
      '<b>目標</b>：縦の対称軸（|）で裏返して重ねる<br><br><b>コツ</b>：<b>対称軸が通る格子点</b>をクリックし、反対側へ鏡写しにして確定します。',
      parseCardAttributes({
        'カード名': '対称移動（チュートリアル）',
        '種類': '対称移動',
        '効果': '垂直な直線を軸に対称移動する',
        'コスト': '0',
        'レアリティ': 'common',
        axisType: '|'
      })
    ]
  };
  if (steps[gameState.tutorialStep]) {
    const [t, html, card] = steps[gameState.tutorialStep];
    const quitBtn = $('tut-quit-btn');
    setDisp('tut-retry-btn', 'block');
    setDisp('tut-quit-btn', 'block');
    if (quitBtn) {
      quitBtn.innerText = 'タイトルへ戻る';
      quitBtn.classList.add('is-sub');
      quitBtn.removeAttribute('style');
    }
    if (gameState.tutorialStep === 1) {
      card.distMode = 'exact';
      card.limit = 5;
      card.dirMode = 'any';
    }
    titleEl.innerHTML = t;
    textEl.innerHTML = html;
    stepEl.innerText = `Step ${gameState.tutorialStep} / 4`;
    createCardMesh(card);
    gameState.currentPhase = PHASE.MAIN;
    hideEuclidCommBox();
  } else if (gameState.tutorialStep === 4) {
    clearBoardMeshes();
    initDeck();
    titleEl.innerHTML = `${getIconSVG('tutorial', 'inline-ui-icon')}STEP 4: ゲームの基本ルール`;
    textEl.innerHTML = formatEffectHtml(`最後に、基本ルールの説明です。<br><br><ul class="tut-step4-list"><li class="tut-step4-item" data-tut-hud="hand">手札は最初に<b>5枚</b>配られ、ターン開始時に1枚引きます。</li><li class="tut-step4-item" data-tut-hud="energy">カード使用には左下の<b>エナジー</b>を消費します。</li><li class="tut-step4-item" data-tut-hud="turn_hp">${getIconSVG('turn', 'inline-ui-icon')}<b>規定ターン</b>を超えると${getIconSVG('heal', 'inline-ui-icon')}<b>HPが1減少</b>します。HPが0になるとゲームオーバーです。</li></ul><br>以上でチュートリアルは終了です！「チュートリアルを終了する」を押してタイトルへ戻りましょう。<br>スキルや特殊効果などの詳しいルールは、システムメニューの<b>プレイガイド</b>からいつでも確認できます。`);
    textEl.querySelectorAll('.tut-step4-item').forEach((itemEl) => {
      const idx = STEP4_HUD_HIGHLIGHTS.findIndex(s => s.key === itemEl.dataset.tutHud);
      if (idx >= 0) {
        itemEl.addEventListener('pointerenter', () => {
          clearTutorialStep4TourTimer();
          focusStep4HudHighlight(idx);
        });
        itemEl.addEventListener('click', () => {
          playClickSound();
          clearTutorialStep4TourTimer();
          focusStep4HudHighlight(idx);
        });
      }
    });
    stepEl.innerText = 'Step 4 / 4';
    setDisp('tut-retry-btn', 'none');
    setDisp('tut-quit-btn', 'block');
    const quitBtn = $('tut-quit-btn');
    if (quitBtn) {
      quitBtn.innerText = 'チュートリアルを終了する';
      quitBtn.classList.remove('is-sub');
      Object.assign(quitBtn.style, { background: 'linear-gradient(45deg, #00d2d3, #0984e3)', color: '#fff' });
    }
    gameState.currentPhase = PHASE.CLEARED;
    hideEuclidCommBox();
    const gen = gameState.stageGeneration;
    let drawCount = 0;
    gameState.tutorialDrawTimer = setInterval(() => {
      if (!gameState.isTutorialMode || gameState.currentPhase === PHASE.TITLE || gen !== gameState.stageGeneration) {
        clearInterval(gameState.tutorialDrawTimer);
        gameState.tutorialDrawTimer = null;
        return;
      }
      drawCard();
      updateCardPositions();
      if (++drawCount >= 5) {
        clearInterval(gameState.tutorialDrawTimer);
        gameState.tutorialDrawTimer = null;
        scheduleStageTimer(() => {
          if (gen === gameState.stageGeneration && gameState.isTutorialMode && gameState.tutorialStep === 4) {
            startStep4HudTour();
          }
        }, 280);
      }
    }, 250);
  }
  updateCardPositions();
  if (TUTORIAL_STEP_GUIDES[gameState.tutorialStep]) {
    startTutorialCardGuide(gameState.tutorialStep);
  }
}

// --- UNDO・デッキ切れ・ゴール判定 ---
function checkDeckOutDefeat() {
  if (gameState.isTutorialMode || gameState.currentPhase === PHASE.CLEARED || gameState.currentPhase === PHASE.TITLE) return false;
  const hasObjectiveRemaining = gameState.isBossStage ? gameState.bossCurrentHP > 0 : gameState.panelMeshes.some(p => p.visible);
  if (!hasObjectiveRemaining) return false;
  if (gameState.drawPile.length === 0 && gameState.handCards.length === 0 && gameState.discardPile.length === 0) {
    showMessage('山札・手札・捨て札がすべて0枚になり、行動不能になりました！', true);
    scheduleStageTimer(() => {
      if (gameState.currentPhase !== PHASE.CLEARED && gameState.currentPhase !== PHASE.TITLE) {
        showGameOver({ reason: 'カード枯渇（行動不能）' });
      }
    }, 400);
    return true;
  }
  return false;
}

function saveUndoState() {
  if (gameState.isTutorialMode) return;
  gameState.undoStack.push({
    panels: gameState.panelMeshes.map(p => ({
      pos: p.position.clone(),
      quat: p.quaternion.clone(),
      scale: p.scale.clone(),
      visible: p.visible
    })),
    holes: gameState.holeMeshes.map(h => ({ visible: h.visible })),
    hand: gameState.handCards.map(c => extractCardData(c.userData)),
    drawPile: gameState.drawPile.map(c => ({ ...c })),
    discardPile: gameState.discardPile.map(c => ({ ...c })),
    turn: gameState.currentTurn,
    seed: getGameSeed(),
    stateSnapshot: captureGameStateSnapshot()
  });
  updateUndoUI();
}

let undoEpoch = 0;

$('undo-btn').onclick = () => {
  if (gameState.totalUndoCount <= 0 || !gameState.undoStack.length || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  undoEpoch += 1;
  playSelectSound();
  dismissCenterAcquireOverlays();
  clearAllTempEffects();
  resetTargetingUI();
  closeCardSelectModal();
  closeSkillSelectModal();
  gameState.hasUsedUndoInStage = true;
  const s = gameState.undoStack.pop();
  s.panels.forEach((ps, i) => {
    const p = gameState.panelMeshes[i];
    p.position.copy(ps.pos);
    p.quaternion.copy(ps.quat);
    p.scale.copy(ps.scale);
    p.visible = ps.visible;
    p.material.color.setHex(0x00d2d3);
    p.material.emissive.setHex(0x00d2d3);
    p.material.emissiveIntensity = 0.2;
    p.material.opacity = 1.0;
    p.userData.edgeLines.material.opacity = 0;
    if (p.userData.rimRibbon) p.userData.rimRibbon.material.opacity = 0;
    strictSnap(p);
  });
  s.holes?.forEach((hs, i) => {
    if (gameState.holeMeshes[i]) gameState.holeMeshes[i].visible = hs.visible;
  });
  const disposeBoardObject = obj => {
    if (!obj) return;
    scene.remove(obj);
    obj.traverse(child => {
      if (child.geometry && child.geometry !== sharedDotGeo) {
        child.geometry.dispose();
      }
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else child.material.dispose();
      }
    });
  };
  while (gameState.panelMeshes.length > s.panels.length) {
    disposeBoardObject(gameState.panelMeshes.pop());
  }
  if (s.holes) {
    while (gameState.holeMeshes.length > s.holes.length) {
      disposeBoardObject(gameState.holeMeshes.pop());
    }
  }
  clearHandCards();
  s.hand.forEach(cd => createCardMesh(cd));
  gameState.drawPile = s.drawPile.map(c => ({ ...c }));
  gameState.discardPile = s.discardPile.map(c => ({ ...c }));
  if (s.seed !== undefined) setGameSeed(s.seed);
  restoreGameStateSnapshot(s.stateSnapshot);
  bossDisplayHP = gameState.isBossStage ? gameState.bossCurrentHP : null;
  syncObstaclesFromSpecs(gameState.activeObstacleSpecs);
  syncSpecialFloorsFromState(gameState.specialFloors);
  syncSupplyCapsulesFromState(gameState.supplyCapsules);
  if (s.turn !== undefined) gameState.currentTurn = s.turn;
  clearGeometricMoveHighlight();
  gameState.totalUndoCount--;
  updateTurnUI();
  refreshAllHandCardVisuals();
  gameState.lastRenderedEnergy = null;
  updateCardPositions();
  updateEnergyUI();
  updateHPUI();
  updateCreditsUI();
  updateSkillHUD();
  updateDeckUI();
  updateUndoUI();
  updateBossHUD();
  $('pass-btn').disabled = false;
  gameState.currentPhase = PHASE.MAIN;
  updateMulliganUI();
  checkAutoEndOrUrgentPass('１手前の状態に戻しました');
};

function processHoleIn(usedCardData = null, onAllVanished = null, goalLogs = null) {
  let newHoleIn = false,
  allCleared = true,
  remainingCount = 0,
  healedByCard = 0,
  bossDamageDealt = 0,
  bossChainSurgeBonus = 0;
  const matchedPairs = [];
  gameState.panelMeshes.forEach(pMesh => {
    if (!pMesh.visible) return;
    const pVerts = getPanelVertices(pMesh);
    const matchedHole = gameState.holeMeshes.find(hMesh => {
      if (!hMesh.visible) return false;
      const hVerts = getPanelVertices(hMesh);
      return pVerts.length === hVerts.length && pVerts.every(pv => hVerts.some(hv => hypot2D(pv.x - hv.x, pv.z - hv.z) < 0.1));
    });
    if (matchedHole) {
      newHoleIn = true;
      if (!gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) >= 1) {
        gameState.runTotalGoals = (gameState.runTotalGoals || 0) + 1;
      }
      gameState.goalsThisTurn = (gameState.goalsThisTurn || 0) + 1;
      const moveData = usedCardData || gameState.selectedCard?.userData;
      recordGoalTrickAchievements(moveData, gameState.pendingVec);
      if (usedCardData?.hasHeal || gameState.selectedCard?.userData?.hasHeal) {
        healedByCard += healHP(5, true);
      }
      if (gameState.isBossStage) {
        gameState.bossGoalsThisTurn++;
        gameState.bossNoGoalStreak = 0;
        const { damage: dmg, chainSurgeBonus } = calculateGoalEnemyDamage(
          gameState.bossGoalsThisTurn,
          { comboDamageBonus: getCurrentStageData()?.comboDamageBonus ?? LAST_NODE_STAGE.comboDamageBonus }
        );
        recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: gameState.bossGoalsThisTurn });
        if (chainSurgeBonus > 0) {
          bossChainSurgeBonus += chainSurgeBonus;
          flashSkillHUD(24);
        }
        const rawHpAfter = max(0, gameState.bossCurrentHP - dmg);
        gameState.bossCurrentHP = debugBossInvincible ? max(1, rawHpAfter) : rawHpAfter;
        bossDamageDealt += dmg;
        matchedPairs.push({
          pMesh,
          matchedHole,
          comboCount: gameState.bossGoalsThisTurn,
          comboDamage: dmg,
          isFinishingBlow: gameState.bossCurrentHP <= 0,
        });
      } else {
        matchedPairs.push({
          pMesh,
          matchedHole,
          comboCount: 0,
          comboDamage: 0,
          isFinishingBlow: false,
        });
      }
      const holeVerts = getPanelVertices(matchedHole);
      const goalCenterWorld = holeVerts.length > 0
        ? new THREE.Vector3(
            holeVerts.reduce((sum, v) => sum + v.x, 0) / holeVerts.length,
            0.35,
            holeVerts.reduce((sum, v) => sum + v.z, 0) / holeVerts.length
          )
        : (pMesh.position?.clone?.() || null);
      triggerEnergyHarvestOnGoal(goalLogs || [], goalCenterWorld);
    } else {
      allCleared = false;
      remainingCount++;
    }
  });
  const needImmediateRefill = gameState.isBossStage && gameState.bossCurrentHP > 0 && remainingCount === 0 && matchedPairs.length > 0;
  const needCountdownRefill = gameState.isBossStage && gameState.bossCurrentHP > 0 && remainingCount > 0 && remainingCount < 3 && gameState.bossSpawnCountdown <= 0 && matchedPairs.length > 0;
  if (gameState.isBossStage) {
    updateBossHUD();
    allCleared = gameState.bossCurrentHP <= 0;
  }
  if (allCleared && gameState.handCards.length === 0) {
    gameState.clearedWithEmptyHandInStage = true;
  }
  if (matchedPairs.length > 0) {
    let finishedCount = 0;
    let capsuleGuideTriggered = false;
    matchedPairs.forEach(({ pMesh, matchedHole, comboCount, comboDamage, isFinishingBlow }) => {
      const shouldSpawnCapsule = canSpawnSupplyCapsuleOnGoal({
        allCleared,
        remainingCount,
        isFinishingBlow,
      });
      const spawnedCapsule = shouldSpawnCapsule ? spawnSupplyCapsuleFromHole(matchedHole) : null;
      playHoleInAnimation(pMesh, matchedHole, () => {
        if (spawnedCapsule) {
          const capsuleVisual = spawnSupplyCapsuleVisualIfPresent(spawnedCapsule);
          if (capsuleVisual && !capsuleGuideTriggered && !gameState.isTutorialMode) {
            capsuleGuideTriggered = true;
            scheduleStageTimer(() => {
              if (gameState.currentPhase !== PHASE.TITLE && gameState.currentPhase !== PHASE.CLEARED) {
                triggerPlayGuideEvents('on_first_supply_capsule');
              }
            }, 280);
          }
        }
        if (++finishedCount >= matchedPairs.length) {
          const spawnedImm = needImmediateRefill ? spawnBossPanelAndHolePair() : null;
          if (spawnedImm) {
            if (gameState.bossSpawnCountdown <= 0) {
              gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 3;
            }
            updateBossHUD();
            (viewHooks?.playBossSpawnEffect || playBossSpawnEffect)(spawnedImm.positions);
            showMessage('全パネル消滅により新たなパネルとホールが補充されました！');
          } else {
            const spawnedCd = needCountdownRefill ? spawnBossPanelAndHolePair() : null;
            if (spawnedCd) {
              gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 3;
              updateBossHUD();
              (viewHooks?.playBossSpawnEffect || playBossSpawnEffect)(spawnedCd.positions);
              showMessage('盤面が空いたため待機中のパネルとホールが出現しました！');
            }
          }
          onAllVanished?.();
        }
      }, {
        comboCount,
        comboDamage,
        onBossBeamImpact: ({ damage }) => {
          if (typeof bossDisplayHP === 'number') {
            bossDisplayHP = max(gameState.bossCurrentHP, bossDisplayHP - damage);
          } else {
            bossDisplayHP = gameState.bossCurrentHP;
          }
          updateBossHUD();
        },
      });
    });
  } else {
    onAllVanished?.();
  }
  if (healedByCard > 0) playHealSound();
  return {
    newHoleIn,
    allCleared,
    remainingCount,
    healedByCard,
    bossDamageDealt,
    bossChainSurgeBonus
  };
}

// --- カード使用・対象選択・確定ロジック ---
function onCardActionCompleted(usedCardData = null, extraLogs = [], movedPanel = null, moveMeta = null) {
  const logs = [...extraLogs];
  if (movedPanel && !gameState.isTutorialMode && moveMeta) {
    // ゴール消滅・activePanels削除前に、移動したパネル固有IDを『マルチタスク』判定用に記録する
    recordMovedPanelForMultitask(moveMeta.panelUid, usedCardData, {
      vertexSetChanged: moveMeta.vertexSetChanged,
    });
  }
  if (movedPanel && !gameState.isTutorialMode) {
    const capsuleResults = collectOverlappingSupplyCapsules(movedPanel, logs);
    capsuleResults.forEach(cr => playSupplyCapsuleConsumeEffect(cr));
  }
  let holeAnimFinished = false;
  let clearScheduled = false;
  let res = null;
  const triggerClearWithWait = () => {
    if (clearScheduled) return;
    clearScheduled = true;
    if (gameState.isBossStage) {
      void waitForAllBossBeams().then(() => {
        bossDisplayHP = gameState.bossCurrentHP;
        updateBossHUD();
        scheduleStageTimer(() => {
          void runStageClearSequence();
        }, 380);
      });
      return;
    }
    const waitMs = !gameState.isTutorialMode ? 180 : 550;
    scheduleStageTimer(() => {
      void runStageClearSequence();
    }, waitMs);
  };
  res = processHoleIn(usedCardData, () => {
    holeAnimFinished = true;
    if (res?.allCleared) {
      if (gameState.isBossStage) {
        clearBoardMeshes();
      }
      triggerClearWithWait();
    }
  }, logs);
  if (res.healedByCard > 0) logs.push(`【回復】HP+${res.healedByCard}`);
  if (usedCardData?.hasLink) {
    const linkedRes = triggerLinkEffect(logs);
    if (linkedRes) logs.push(linkedRes.reduced ? `【連携】「${linkedRes.name}」コスト-1` : `【連携】「${linkedRes.name}」(コスト0)`);
  }
  if (usedCardData?.hasDraw) {
    const drawn = drawCard(logs);
    updateCardPositions();
    logs.push(drawn ? '【補充】1枚ドロー' : '【補充】山札切れ/手札上限');
  }
  if (!res.allCleared) {
    // クリア確定時は ach_31（「手札ゼロからの逆転」）判定を汚染しないため発動をスキップ
    checkMultitaskTrigger(logs, { skipTrigger: false });
    triggerRampageEffect(usedCardData, logs);
    applyPostCardPlayStageRules(logs);
  }
  checkBackupPowerTrigger(logs);
  if (res.allCleared) {
    if (gameState.isTutorialMode) {
      clearTutorialGuide();
      setTutorialInputLocked(false);
    }
    gameState.currentPhase = PHASE.ANIMATING;
    updateMulliganUI();
    if (holeAnimFinished) triggerClearWithWait();
    return;
  } else if (gameState.isTutorialMode && gameState.tutorialStep >= 1 && gameState.tutorialStep <= 3) {
    triggerTutorialAutoRetry({
      mode: 'step',
      reason: 'ワクにはまりませんでした！自動でやり直します…',
      targetMesh: movedPanel,
    });
    return;
  } else if (checkDeckOutDefeat()) {
    return;
  } else {
    let prefix = '';
    if (res.newHoleIn) {
      if (gameState.isBossStage && res.bossDamageDealt > 0) {
        const comboNote = gameState.bossGoalsThisTurn >= 2 ? `（同ターン${gameState.bossGoalsThisTurn}枚目コンボ！）` : '';
        const surgeNote = res.bossChainSurgeBonus > 0 ? `【チェインサージ+${res.bossChainSurgeBonus}】` : '';
        prefix = `ナイスイン！ボスに${res.bossDamageDealt}ダメージ！${comboNote}${surgeNote}`;
      } else {
        prefix = `ナイスイン！（残り${res.remainingCount}個）`;
      }
    }
    const logStr = logs.join(' / ');
    let msg = [prefix, logStr].filter(Boolean).join(' ');
    $('pass-btn').disabled = false;
    gameState.currentPhase = PHASE.MAIN;
    updateMulliganUI();
    if (!checkAutoEndOrUrgentPass(msg)) {
      showMessage(msg || '移動カードを選択してください');
    }
  }
}

function executeSpecialOrStatusCard(usedCard, targetPanel = null, ctxOverride = null) {
  const u = usedCard.userData;
  const id = u.id;
  if (id === 60) {
    // キャッシュ済み（プレビュー時算出）の転送先があれば再利用し、乱数を再消費しない [P1-25]
    const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
    const dest = (ctxOverride?.teleportDest && ctxOverride.targetPanel === targetPanel)
      ? ctxOverride.teleportDest
      : findValidRandomTeleportTransform(targetPanel, blockers, sRnd);
    if (!dest) {
      showMessage('有効な転送先が見つかりませんでした', true);
      playErrorSound();
      return;
    }
    finalizeSpecialOrStatusExecution(usedCard, u, { teleportTarget: targetPanel, teleportDest: dest });
    return;
  }
  const logs = [];
  const cardSnapshot = commitCardPlayState(usedCard, u, logs);
  let drawnCount = 0;
  if (id === 51) {
    for (let i = 0; i < 3; i++) if (drawCard(logs)) drawnCount++;
    logs.push(`カードを${drawnCount}枚引きました`);
  } else if (id === 53) {
    if (!gameState.isTutorialMode) {
      gameState.currentEnergy += 1;
      updateEnergyUI();
      spawnEnergyRecoveryParticles({ startPos: usedCard?.position, amount: 1 });
    }
    logs.push('エナジーを1増やしました');
  } else if (id === 56) {
    const prevUndo = gameState.totalUndoCount;
    gameState.totalUndoCount = max(prevUndo, min(9, prevUndo + 1));
    updateUndoUI();
    const drawn = drawCard(logs);
    updateCardPositions();
    const undoMsg = gameState.totalUndoCount > prevUndo ? 'UNDOを1回復' : 'UNDOは上限(9)のため維持';
    logs.push(drawn ? `${undoMsg}し、カードを1枚ドローしました` : `${undoMsg}しました（ドロー不可）`);
  } else if (id === 61) {
    const healed = healHP(3);
    logs.push(healed > 0 ? `HPを${healed}回復しました` : 'HPはすでに満タンです');
  } else if (id === 57 || id === 58 || id === 59 || id === 62) {
    const filterKind = id === 57 ? '平行移動' : id === 58 ? '回転移動' : id === 59 ? '対称移動' : null;
    const addedNames = [];
    for (let i = 0; i < 3; i++) {
      const pick = pickCardFromAvailablePool({ kind: filterKind });
      const inst = createCardInstance(pick.id, `box_${i}`);
      inst.isTempGenerated = true;
      addCardToHandWithCap(inst);
      addedNames.push(pick['カード名']);
    }
    logs.push(`${addedNames.join('・')} を手札に加えました`);
  } else if (id === 63) {
    if (ctxOverride?.noTargetFizzle || !gameState.discardPile.length) {
      logs.push('【キャッシュ回収】対象不在のため効果不発');
    } else if (ctxOverride?.pileIndex !== undefined) {
      const [picked] = gameState.discardPile.splice(ctxOverride.pileIndex, 1);
      picked.costDiscount = 0;
      const added = addCardToHandWithCap(picked);
      updateDeckUI();
      logs.push(added ? `捨て札から「${picked['カード名']}」を手札に加えました` : `手札上限のため「${picked['カード名']}」は捨て札へ送られました`);
    }
  } else if (id === 64) {
    const rawIndices = Array.isArray(ctxOverride?.pileIndices)
      ? ctxOverride.pileIndices
      : (ctxOverride?.pileIndex !== undefined ? [ctxOverride.pileIndex] : []);
    if (ctxOverride?.noTargetFizzle || !gameState.drawPile.length || rawIndices.length === 0) {
      logs.push('【検索】山札がないため効果不発');
    } else {
      const validIndices = rawIndices.filter((i, pos) => Number.isInteger(i) && i >= 0 && i < gameState.drawPile.length && rawIndices.indexOf(i) === pos);
      const selectedCards = validIndices.map(i => gameState.drawPile[i]).filter(Boolean);
      [...validIndices].sort((a, b) => b - a).forEach(i => gameState.drawPile.splice(i, 1));
      const addedNames = [];
      const overflowNames = [];
      selectedCards.forEach(picked => {
        picked.costDiscount = 0;
        const added = addCardToHandWithCap(picked);
        if (added) addedNames.push(`「${picked['カード名']}」`);
        else overflowNames.push(`「${picked['カード名']}」`);
      });
      updateDeckUI();
      if (addedNames.length > 0 && overflowNames.length > 0) {
        logs.push(`山札から${addedNames.join('・')}を手札に加え、手札上限のため${overflowNames.join('・')}は捨て札へ送られました`);
      } else if (addedNames.length > 0) {
        logs.push(`山札から${addedNames.join('・')}を手札に加えました`);
      } else if (overflowNames.length > 0) {
        logs.push(`手札上限のため${overflowNames.join('・')}は捨て札へ送られました`);
      }
    }
  } else if (id === 65) {
    if (!gameState.isTutorialMode) {
      gameState.currentEnergy += 2;
      updateEnergyUI();
      spawnEnergyRecoveryParticles({ startPos: usedCard?.position, amount: 2 });
    }
    logs.push('エナジーを2増やしました');
  } else if (id === 66) {
    const topCards = [];
    while (topCards.length < 3 && gameState.drawPile.length > 0) {
      topCards.push(gameState.drawPile.pop());
    }
    if (topCards.length < 3 && gameState.discardPile.length > 0) {
      const n = gameState.discardPile.length;
      gameState.drawPile = shuffleArray([...gameState.discardPile]);
      gameState.discardPile = [];
      const flyCount = Math.max(1, Math.floor(n / 3));
      for (let i = 0; i < flyCount; i++) {
        scheduleStageTimer(() => {
          const startEl = $('discard-view-btn');
          const endEl = $('deck-view-btn');
          if (startEl && endEl) {
            const h = window.innerHeight || 720;
            const xOffset = (Math.random() - 0.5) * 300;
            const yOffset = h * (0.2 + Math.random() * 0.3);
            spawnRewardCardToDeckOrbEffect({
              sourceEl: startEl,
              targetEl: endEl,
              themeColor: '#38bdf8',
              playSfx: false,
              flashClass: 'deck-draw-flash',
              ctrlOffsetXOverride: xOffset,
              ctrlOffsetYOverride: yOffset,
            });
          }
          playSound();
        }, i * 120);
      }
      while (topCards.length < 3 && gameState.drawPile.length > 0) {
        topCards.push(gameState.drawPile.pop());
      }
    }
    updateDeckUI();
    if (topCards.length === 0) {
      logs.push('【深層解析】山札がないため効果不発');
    } else {
      resetTargetingUI();
      gameState.currentPhase = PHASE.ANIMATING;
      updateMulliganUI();
      const cardSelectModalEl = $('card-select-modal');
      cardSelectModalEl?.classList.add('is-deep-analysis');
      const clearDeepAnalysisClass = () => cardSelectModalEl?.classList.remove('is-deep-analysis');
      openCardSelectModal({
        title: getIconSVG('search') + '深層解析 - 山札の上から1枚選択',
        sub: '手札に加えるカードを1枚選んでください（残りは捨て札に置かれます）',
        items: topCards.map((c, idx) => ({ cardData: c, ref: idx })),
        isRewardMode: false,
        selectable: true,
        isCancellable: false,
        onSelect: (selectedIdx) => {
          clearDeepAnalysisClass();
          const chosen = topCards[selectedIdx];
          const rest = topCards.filter((_, idx) => idx !== selectedIdx);
          rest.forEach(c => {
            c.costDiscount = 0;
            gameState.discardPile.push(c);
          });
          if (rest.length > 0) {
            spawnFlyToDiscardEffect(usedCard.position);
          }
          if (chosen) {
            gameState.drawPile.push(chosen);
            drawCard(logs);
            updateCardPositions();
          }
          updateDeckUI();
          const restNames = rest.map(c => '「' + c['カード名'] + '」').join('・');
          if (chosen) {
            logs.push(
              rest.length > 0
                ? '「' + chosen['カード名'] + '」を手札に加え、' + restNames + 'を捨て札に置きました'
                : '「' + chosen['カード名'] + '」を手札に加えました'
            );
          }
          finalizeSpecialOrStatusExecution(usedCard, u, { preLogs: logs, preCommittedSnapshot: cardSnapshot });
        },
      });
      return;
    }
  } else if (id === 67) {
    for (let i = 0; i < 5; i++) if (drawCard(logs)) drawnCount++;
    logs.push(`カードを${drawnCount}枚引きました`);
  } else if (id === 68) {
    // ▼ 追加: カードID 68「更新」の処理
    const toDiscard = [];
    const kept = [];
    gameState.handCards.forEach(c => {
       const minFrozen = c.userData.discardGuard?.minFrozenInHand;
       if (typeof minFrozen === 'number') {
          const freezeCount = gameState.handCards.filter(fc => fc.userData.id === c.userData.id).length;
          if (freezeCount < minFrozen) {
             kept.push(c);
             return;
          }
       }
       toDiscard.push(c);
    });
    
    gameState.handCards = kept;
    let actualDiscarded = 0;
    
    toDiscard.forEach(c => {
       const wasOverheat = c.userData.id === 104;
       const dData = extractCardData(c.userData);
       dData.costDiscount = 0;
       gameState.discardPile.push(dData);
       animateDiscard(c);
       actualDiscarded++;
       
       if (wasOverheat && !gameState.isTutorialMode && !gameState.rebootDamageImmuneUntilNextTurn) {
          damageHP(2);
          logs.push('【熱暴走】2ダメージを受けました');
       }
    });
    updateDeckUI();
    
    for (let i = 0; i < actualDiscarded; i++) {
       if (drawCard(logs)) drawnCount++;
    }
    logs.push(`手札を${actualDiscarded}枚捨て、${drawnCount}枚引きました`);
  } else if (id === 75) {
    const convertCount = gameState.handCards.length;
    if (convertCount > 0) {
      gameState.handCards.forEach((targetMesh, idx) => {
        const entry = createDeckEntry(107, true);
        const junkInst = createCardInstance(107, `emg_${idx}`, entry);
        targetMesh.userData = {
          ...junkInst,
          basePos: targetMesh.userData.basePos,
          baseRenderOrder: targetMesh.userData.baseRenderOrder,
          highlight: targetMesh.userData.highlight,
          innerGlow: targetMesh.userData.innerGlow,
          cardMat: targetMesh.userData.cardMat,
          isDrawing: targetMesh.userData.isDrawing,
          _lastRenderedEffCost: null,
          _cachedPlayable: undefined,
          isTempGenerated: true,
        };
        refreshCardVisual(targetMesh);
      });
      recordEncounter({ cardIds: [107] });
      refreshAllHandCardVisuals();
    }
    const healed = healHP(convertCount, false, { applyBoostOnZero: true });
    if (convertCount > 0) {
      logs.push(
        healed > 0
          ? `手札${convertCount}枚を「ジャンクデータ」に変化させ、HPを${healed}回復しました`
          : `手札${convertCount}枚を「ジャンクデータ」に変化させました（HP満タン）`
      );
    } else {
      logs.push(
        healed > 0
          ? `他の手札は0枚でしたが、HPを${healed}回復しました`
          : '他の手札が0枚のため変化・回復はありませんでした'
      );
    }
  } else if (id === 104) {
    if (!gameState.isTutorialMode && !gameState.rebootDamageImmuneUntilNextTurn) {
      damageHP(2);
      logs.push('【熱暴走】2ダメージを受けました');
    }
  } else if (u['種類'] === '状態異常') {
    logs.push(`状態異常「${u['カード名']}」を解除しました`);
  }
  finalizeSpecialOrStatusExecution(usedCard, u, { preLogs: logs, preCommittedSnapshot: cardSnapshot });
}

function commitCardPlayState(usedCard, u, logs, moveSummary = '') {
  saveUndoState();
  if (!gameState.isTutorialMode) {
    gameState.hasUsedCardInStage = true;
    updateMulliganUI();
    if (!Array.isArray(gameState.currentStagePlayLog)) gameState.currentStagePlayLog = [];
    gameState.currentStagePlayLog.push({
      cardId: u.id,
      label: u['カード名'],
      category: u['種類'],
      turn: gameState.currentTurn,
      summary: moveSummary,
    });
    if (Number(gameState.runDifficulty ?? 1) >= 1 && ['平行移動', '回転移動', '対称移動'].includes(u['種類'])) {
      gameState.runTotalMoveCards = (gameState.runTotalMoveCards || 0) + 1;
    }
  }
  const cardSnapshot = extractCardData(u);
  const costSnapshot = getCardPlayCostSnapshot(u, gameState.currentEnergy);
  const actualSpent = costSnapshot.actualSpent;
  if (!gameState.isTutorialMode && costSnapshot.effCost !== null) {
    gameState.currentEnergy = max(0, gameState.currentEnergy - costSnapshot.effCost);
  }
  updateEnergyUI();
  const idx = gameState.handCards.indexOf(usedCard);
  if (idx >= 0) gameState.handCards.splice(idx, 1);
  applyCardPlayedSkillTriggers(cardSnapshot, actualSpent, logs, costSnapshot);
  return cardSnapshot;
}

function finishCardDiscardAndRefresh(usedCard, cardSnapshot) {
  if (!cardSnapshot.hasDestroy) {
    cardSnapshot.costDiscount = 0;
    gameState.discardPile.push(cardSnapshot);
    spawnFlyToDiscardEffect(usedCard.position);
  }
  updateDeckUI();
  refreshAllHandCardVisuals();
  updateCardPositions();
  resetTargetingUI();
  gameState.currentPhase = PHASE.ANIMATING;
  updateMulliganUI();
}

function finalizeSpecialOrStatusExecution(usedCard, u, ctx = {}) {
  const logs = [...(ctx.preLogs || [])];
  const cardSnapshot = ctx.preCommittedSnapshot || commitCardPlayState(usedCard, u, logs);
  if (ctx.chosenTargetCard) {
    const targetMesh = ctx.chosenTargetCard;
    if (u.id === 52 || u.id === 54) {
      const tIdx = gameState.handCards.indexOf(targetMesh);
      if (tIdx >= 0) gameState.handCards.splice(tIdx, 1);
      const destroyedData = extractCardData(targetMesh.userData);
      animateCardDestroy(targetMesh);
      logs.push(...onCardDestroyed(destroyedData));
      if (u.id === 52) {
        let dCnt = 0;
        for (let i = 0; i < 3; i++) if (drawCard(logs)) dCnt++;
        logs.push(`「${destroyedData['カード名']}」を破壊し、${dCnt}枚ドロー`);
      } else {
        if (!gameState.isTutorialMode) {
          gameState.currentEnergy += 2;
          updateEnergyUI();
          spawnEnergyRecoveryParticles({ startPos: usedCard?.position, amount: 2 });
        }
        logs.push(`「${destroyedData['カード名']}」を破壊し、エナジー+2`);
      }
    } else if (u.id === 55) {
      const targetKind = targetMesh.userData['種類'];
      const targetType = targetMesh.userData.type;
      const isMoveTarget = ['平行移動', '回転移動', '対称移動'].includes(targetKind)
        || ['translate', 'rotate', 'reflect'].includes(targetType);
      if (!isMoveTarget) {
        logs.push('【複製】対象が移動カードではないため効果不発');
      } else {
        const cloneData = createCardInstance(targetMesh.userData.id, 'clone');
        cloneData.isTempGenerated = true;
        cloneData.hasDestroy = true;
        cloneData.tempKeywords = Array.isArray(cloneData.tempKeywords)
          ? Array.from(new Set([...cloneData.tempKeywords, '破壊']))
          : ['破壊'];
        const baseEff = cloneData['効果'] || '';
        if (!baseEff.includes('【破壊】')) {
          cloneData['効果'] = `${baseEff}【破壊】`;
        }
        const added = addCardToHandWithCap(cloneData);
        logs.push(added ? `「${cloneData['カード名']}」に【破壊】を付与して1枚複製しました` : `手札上限のため複製カードは捨て札へ送られました`);
      }
    } else if (u.id >= 69 && u.id <= 71) {
      // ▼ 追加: 置換（平行置換/回転置換/対称置換）の処理
      const tIdx = gameState.handCards.indexOf(targetMesh);
      if (tIdx >= 0) gameState.handCards.splice(tIdx, 1);
      const replacedName = targetMesh.userData['カード名'];
      animateCardDestroy(targetMesh);
      
      const targetKind = u.id === 69 ? '平行移動' : (u.id === 70 ? '回転移動' : '対称移動');
      const pickedCard = pickCardFromAvailablePool({
        kind: targetKind,
        excludeId: targetMesh.userData.id,
      });
      const newCardId = pickedCard.id;
      
      const newEntry = createDeckEntry(newCardId, true);
      const newCardData = createCardInstance(newCardId, 'replace', newEntry);
      newCardData.isTempGenerated = true;
      const added = addCardToHandWithCap(newCardData);
      
      logs.push(added ? `「${replacedName}」を「${newCardData['カード名']}」に置換しました` : `手札上限のため置換先カードは捨て札へ送られました`);
    }
  }
  finishCardDiscardAndRefresh(usedCard, cardSnapshot);
  const finishCardAnim = () => {
    if (u.hasDestroy) {
      logs.push(...onCardDestroyed(cardSnapshot));
      animateCardDestroy(usedCard);
    } else {
      animateCardConsume(usedCard);
    }
    if (ctx.teleportTarget && ctx.teleportDest) {
      const tp = ctx.teleportTarget;
      const { pos: endPos, quat: endQuat, scale: endScale } = ctx.teleportDest;
      const startPos = tp.position.clone(), startQuat = tp.quaternion.clone(), startScale = tp.scale.clone();
      spawnGeometricMoveHighlight({
        moveType: 'teleport',
        localPoints: tp.userData?.localPoints,
        startPos,
        startQuat,
        startScale,
        endPos,
        endQuat,
        endScale: endScale || startScale,
      });
      spawnTeleportRings(startPos, 0x2ee59d, 'depart');
      startMoveBassSound();
      gameState.animations.push({
        age: 0,
        duration: 32,
        update: p => {
          const ease = p * p * (3 - 2 * p);
          tp.position.lerpVectors(startPos, endPos, ease);
          tp.quaternion.slerpQuaternions(startQuat, endQuat, ease);
          if (endScale) tp.scale.lerpVectors(startScale, endScale, ease);
        },
        onComplete: () => {
          stopMoveBassSound();
          playClickSound();
          tp.position.copy(endPos);
          tp.quaternion.copy(endQuat);
          if (endScale) tp.scale.copy(endScale);
          strictSnap(tp);
          spawnTeleportRings(endPos, 0x2ee59d, 'arrive');
          logs.push('図形をランダムに転送しました');
          animateShake(tp, () => onCardActionCompleted(cardSnapshot, logs, tp, {
            panelUid: tp.userData?.pairId ?? tp.userData?.id ?? tp.uuid,
            vertexSetChanged: true,
          }));
        }
      });
    } else {
      if (gameState.currentHP <= 0 && !gameState.isTutorialMode) {
        const purgeCards = captureRebootPurgeCards();
        if (tryTriggerRebootContract(logs)) {
          playRebootContractSequence({
            logs,
            purgeCards,
            onComplete: () => {
              if (!checkDeckOutDefeat()) {
                onCardActionCompleted(cardSnapshot, logs);
              }
            },
          });
          return;
        } else {
          showGameOver({ reason: 'HP 0（作戦失敗）' });
          return;
        }
      }
      scheduleStageTimer(() => onCardActionCompleted(cardSnapshot, logs), 220);
    }
  };
  finishCardAnim();
}

function handleCardClick(clicked) {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) return;
  if ((gameState.currentPhase === PHASE.SELECT_HAND_CARD || (gameState.currentPhase === PHASE.CONFIRM_CARD && gameState.selectedHandAction)) && gameState.selectedHandAction) {
    const { sourceCard, mode } = gameState.selectedHandAction;
    if (clicked === sourceCard) {
      playErrorSound();
      showMessage('このカード自身は選択できません。他の手札を選んでください', true);
      return;
    }
    // ▼ 複製カードの対象バリデーション（移動カードのみ選択可能）
    if (mode === 'clone') {
      const targetKind = clicked.userData['種類'];
      const targetType = clicked.userData.type;
      const isMoveTarget = ['平行移動', '回転移動', '対称移動'].includes(targetKind)
        || ['translate', 'rotate', 'reflect'].includes(targetType);
      if (!isMoveTarget) {
        playErrorSound();
        showMessage('複製できるのは移動カードのみです', true);
        return;
      }
    }
    // ▼ 置換系カードの対象バリデーション
    if (mode === 'replace') {
      const u = sourceCard.userData;
      const targetKind = clicked.userData['種類'];
      const targetType = clicked.userData.type;
      
      let isValid = true;
      if (targetKind === '状態異常' || targetKind === '特殊' || targetType === 'status' || targetType === 'special') isValid = false;
      if (u.id === 69 && (targetKind === '平行移動' || targetType === 'translate')) isValid = false;
      if (u.id === 70 && (targetKind === '回転移動' || targetType === 'rotate')) isValid = false;
      if (u.id === 71 && (targetKind === '対称移動' || targetType === 'reflect')) isValid = false;
      
      if (!isValid) {
        playErrorSound();
        return;
      }
    }

    playSelectSound();
    // ▼ 修正: '置換' ラベルを追加
    const actionLabel = mode === 'sacrifice' ? '犠牲' : mode === 'extract' ? '抽出' : mode === 'clone' ? '複製' : '置換';
    gameState.pendingSpecialExec = { card: sourceCard, chosenTargetCard: clicked, preLogs: [`【${actionLabel}】実行`] };
    gameState.currentPhase = PHASE.CONFIRM_CARD;
    showConfirmCardActionUI(`「${clicked.userData['カード名']}」を対象に確定`);
    showMessage(`対象「${clicked.userData['カード名']}」を選択中。確定ボタンを押してください`);
    return;
  }
  if (gameState.currentPhase === PHASE.DISCARD) {
    const minFrozen = clicked.userData.discardGuard?.minFrozenInHand
      ?? CARD_MASTER.find(c => c.id === clicked.userData.id)?.discardGuard?.minFrozenInHand;
    if (typeof minFrozen === 'number') {
      const freezeCount = gameState.handCards.filter(c => c.userData.id === clicked.userData.id).length;
      if (freezeCount < minFrozen) {
        playErrorSound();
        showMessage(`【${clicked.userData['カード名']}】手札に「${clicked.userData['カード名']}」が${minFrozen}枚以上あるときだけ捨てられます（現在${freezeCount}枚）`, true);
        return;
      }
    }
    const wasOverheat = clicked.userData.id === 104;
    const dData = extractCardData(clicked.userData);
    dData.costDiscount = 0;
    gameState.discardPile.push(dData);
    updateDeckUI();
    gameState.handCards.splice(gameState.handCards.indexOf(clicked), 1);
    animateDiscard(clicked);
    refreshAllHandCardVisuals();
    updateCardPositions();
    const continueAfterHeatDiscard = () => {
      if (gameState.handCards.length <= getEndTurnHandLimit()) {
        executeNextTurn();
      } else {
        const over = gameState.handCards.length - getEndTurnHandLimit();
        showMessage(`${wasOverheat ? '【熱暴走】2ダメージ！ ' : ''}あと${over}枚捨ててください`, wasOverheat);
      }
    };
    if (wasOverheat && !gameState.isTutorialMode && !gameState.rebootDamageImmuneUntilNextTurn) {
      damageHP(2);
      if (gameState.currentHP <= 0) {
        const rebootLogs = [];
        const purgeCards = captureRebootPurgeCards();
        if (tryTriggerRebootContract(rebootLogs)) {
          playRebootContractSequence({
            logs: rebootLogs,
            purgeCards,
            onComplete: () => {
              if (!checkDeckOutDefeat()) continueAfterHeatDiscard();
            },
          });
          return;
        } else {
          showGameOver({ reason: 'HP 0（熱暴走）' });
          return;
        }
      }
    }
    continueAfterHeatDiscard();
    return;
  }
  if (gameState.isTutorialMode && ((gameState.tutorialStep === 1 && clicked.userData.type !== 'translate') || (gameState.tutorialStep === 2 && clicked.userData.type !== 'rotate') || (gameState.tutorialStep === 3 && clicked.userData.type !== 'reflect'))) return;
  if (clicked.userData.isUnplayable || clicked.userData['コスト'] === '-') {
    playErrorSound();
    showMessage(`「${clicked.userData['カード名']}」は使用不可のカードです！`, true);
    return;
  }
  if (clicked.userData.isAllEnergy && !gameState.isTutorialMode && gameState.currentEnergy <= 0) {
    playErrorSound();
    showMessage('エナジーが足りません！', true);
    return;
  }
  if (!clicked.userData.isAllEnergy && !gameState.isTutorialMode && gameState.currentEnergy < getEffectiveCost(clicked.userData)) {
    playErrorSound();
    showMessage('エナジーが足りません！', true);
    return;
  }
  if (clicked === gameState.selectedCard && [PHASE.SELECT_PANEL, PHASE.TARGETING, PHASE.CONFIRM_CARD].includes(gameState.currentPhase)) {
    cancelCardSelection();
    return;
  }
  playSelectSound();
  resetTargetingUI();
  gameState.selectedCard = clicked;
  const u = clicked.userData;
  if (u.type === 'status' || u['種類'] === '状態異常') {
    gameState.selectedPanel = null;
    // 1ステップ確定：クリックで即時に解除（使用）処理を実行する
    gameState.pendingSpecialExec = null;
    executeSpecialOrStatusCard(clicked, null, { isStatusPlay: true });
    return;
  }
  if (u['種類'] === '特殊') {
    // ▼ 修正: ID 69, 70, 71 を対象選択特殊カードに含める
    if (u.id === 52 || u.id === 54 || u.id === 55 || (u.id >= 69 && u.id <= 71)) {
      const mode = u.id === 52 ? 'sacrifice' : u.id === 54 ? 'extract' : u.id === 55 ? 'clone' : 'replace';
      const others = gameState.handCards.filter(c => c !== clicked);
      const validTargets = mode === 'clone'
        ? others.filter(c => ['平行移動', '回転移動', '対称移動'].includes(c.userData['種類']) || ['translate', 'rotate', 'reflect'].includes(c.userData.type))
        : others;
      if (!validTargets.length) {
        gameState.pendingSpecialExec = { card: clicked, preLogs: [`【${u['カード名']}】対象不在のため効果不発`] };
        gameState.currentPhase = PHASE.CONFIRM_CARD;
        showConfirmCardActionUI('対象不在のまま確定（効果不発）');
        showMessage(mode === 'clone' ? '対象となる移動カードがありません。確定すると効果不発で処理されます' : '対象となる他の手札がありません。確定すると効果不発で処理されます');
        return;
      }
      gameState.selectedHandAction = { sourceCard: clicked, mode };
      gameState.currentPhase = PHASE.SELECT_HAND_CARD;
      showCancelOnlyActionUI();
      showMessage(mode === 'clone' ? '複製する移動カードを1枚クリックしてください' : mode === 'replace' ? '置換する手札を1枚クリックしてください' : '破壊する手札を1枚クリックしてください');
      return;
    }
    if (u.id === 63 || u.id === 64) {
      const isScavenge = u.id === 63;
      const pile = isScavenge ? gameState.discardPile : gameState.drawPile;
      const pileName = isScavenge ? '捨て札' : '山札';
      if (!pile.length) {
        gameState.pendingSpecialExec = { card: clicked, noTargetFizzle: true };
        gameState.currentPhase = PHASE.CONFIRM_CARD;
        showConfirmCardActionUI('対象不在のまま確定（効果不発）');
        showMessage(`${pileName}がありません。確定すると効果不発で【破壊】されます`);
        return;
      }
      const items = pile.map((c, idx) => ({ cardData: c, ref: idx }));
      isScavenge ? items.reverse() : items.sort((a, b) => compareCardsBySortOrder(a.cardData, b.cardData));
      if (isScavenge) {
        openCardSelectModal({
          title: `${getIconSVG('search')}キャッシュ回収 - 捨て札から1枚選択`,
          sub: '手札に加えるカードを1枚選んでください',
          items,
          onCancel: cancelCardSelection,
          onSelect: (origIdx, pickedCard) => {
            gameState.pendingSpecialExec = { card: clicked, pileIndex: origIdx, pickedCard };
            gameState.currentPhase = PHASE.CONFIRM_CARD;
            showConfirmCardActionUI(`「${pickedCard['カード名']}」を手札に加える（確定）`);
            showMessage(`捨て札から「${pickedCard['カード名']}」を選択中。確定ボタンを押してください`);
          }
        });
      } else {
        const targetCount = min(2, pile.length);
        const projectedHandCount = (gameState.handCards.length - 1) + targetCount;
        const willOverflow = projectedHandCount > MAX_HAND_IN_TURN;
        const subText = targetCount === 1
          ? '山札が残り1枚のため、1枚選んで手札に加えます'
          : (willOverflow
            ? '手札に加えるカードを2枚選んでください（選んだ順に追加され、手札上限を超える分は捨て札になります）'
            : '手札に加えるカードを2枚選んでください');
        openCardSelectModal({
          title: `${getIconSVG('search')}検索 - 山札から${targetCount}枚選択`,
          sub: subText,
          items,
          selectCount: targetCount,
          onCancel: cancelCardSelection,
          onSelect: (origIdx, pickedCard) => {
            gameState.pendingSpecialExec = { card: clicked, pileIndices: [origIdx], pickedCards: [pickedCard] };
            gameState.currentPhase = PHASE.CONFIRM_CARD;
            showConfirmCardActionUI(`「${pickedCard['カード名']}」を手札に加える（確定）`);
            showMessage(`山札から「${pickedCard['カード名']}」を選択中。確定ボタンを押してください`);
          },
          onMultiSelect: (origIndices, pickedCards) => {
            const labelNames = pickedCards.map(c => `「${c['カード名']}」`).join('・');
            gameState.pendingSpecialExec = { card: clicked, pileIndices: origIndices, pickedCards };
            gameState.currentPhase = PHASE.CONFIRM_CARD;
            showConfirmCardActionUI(`${labelNames}を手札に加える（確定）`);
            showMessage(
              willOverflow
                ? `山札から${labelNames}を選択中（手札上限超過分は捨て札へ送られます）。確定ボタンを押してください`
                : `山札から${labelNames}を選択中。確定ボタンを押してください`
            );
          }
        });
      }
      return;
    }
    if (u.id === 60) {
      const visiblePanels = gameState.panelMeshes.filter(p => p.visible);
      const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
      if (!visiblePanels.some(p => hasValidTeleportTransform(p, blockers))) {
        playErrorSound();
        resetTargetingUI();
        gameState.currentPhase = PHASE.MAIN;
        showMessage('有効な転送先が見つからないため使用できません', true);
        return;
      }
      if (visiblePanels.length === 1) {
        const dest = findValidRandomTeleportTransform(visiblePanels[0], blockers, sRnd);
        if (!dest) {
          playErrorSound();
          resetTargetingUI();
          gameState.currentPhase = PHASE.MAIN;
          showMessage('有効な転送先が見つからないため使用できません', true);
          return;
        }
        gameState.selectedPanel = visiblePanels[0];
        highlightTargetPanel(gameState.selectedPanel);
        // [P1-25] プレビュー時の転送先をキャッシュして確定時に再利用する
        gameState.pendingSpecialExec = { card: clicked, targetPanel: visiblePanels[0], teleportDest: dest };
        gameState.currentPhase = PHASE.CONFIRM_CARD;
        showConfirmCardActionUI('この図形を転送する（確定）');
        showMessage('転送を実行します。確定ボタンを押してください');
      } else {
        gameState.currentPhase = PHASE.SELECT_PANEL;
        highlightSelectablePanels(visiblePanels);
        showCancelOnlyActionUI();
        showMessage('転送させる図形（パネル）をクリックしてください');
      }
      return;
    }
    gameState.pendingSpecialExec = { card: clicked };
    gameState.currentPhase = PHASE.CONFIRM_CARD;
    showConfirmCardActionUI('このカードを使用する（確定）');
    showMessage(`「${u['カード名']}」を使用しますか？確定ボタンを押してください`);
    return;
  }
  const visiblePanels = gameState.panelMeshes.filter(p => p.visible);
  if (visiblePanels.length === 1) {
    gameState.selectedPanel = visiblePanels[0];
    highlightTargetPanel(gameState.selectedPanel);
    gameState.currentPhase = PHASE.TARGETING;
    showCancelOnlyActionUI();
    if (u.type === 'translate') {
      updateVertexMarkers(gameState.selectedPanel);
      updateTranslateDistanceHUD(u, null);
      if (gameState.isTutorialMode && TUTORIAL_STEP_GUIDES[gameState.tutorialStep]) {
        startTutorialBoardGuide(gameState.tutorialStep);
      } else {
        showMessage('図形の頂点（光る点）をドラッグして移動距離と方向を決めてください');
      }
    } else {
      const px = round(gameState.selectedPanel.position.x);
      const pz = round(gameState.selectedPanel.position.z);
      if (u.type === 'rotate') {
        markerMesh.position.set(px, 0.45, pz);
        markerMesh.visible = true;
        updateRotAxes(px, pz, false);
      } else if (u.type === 'reflect') {
        markerMesh.position.set(px, 0.45, pz);
        markerMesh.visible = true;
        updateReflectAxes(px, pz, u.axisType);
      }
      if (gameState.isTutorialMode && TUTORIAL_STEP_GUIDES[gameState.tutorialStep]) {
        startTutorialBoardGuide(gameState.tutorialStep);
      } else {
        showMessage('盤面の格子点（線の交点）をクリックして基準点を決めてください');
      }
    }
  } else {
    gameState.currentPhase = PHASE.SELECT_PANEL;
    highlightSelectablePanels(visiblePanels);
    showCancelOnlyActionUI();
    if (u.type === 'translate') updateTranslateDistanceHUD(u, null);
    showMessage('移動させる図形（パネル）をクリックしてください');
  }
}

function confirmGridCenterSelection(gx, gz) {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) return;
  if (gameState.currentPhase !== PHASE.TARGETING || !gameState.selectedCard || !gameState.selectedPanel) return;
  const hadRotCenter = Boolean(gameState.rotCenter);
  const u = gameState.selectedCard.userData;
  const cur = V3(gx, 0, gz);
  if (u.type === 'rotate') {
    applyRotateCenterSelectionUI(cur, u);
  } else if (u.type === 'reflect') {
    applyReflectCenterSelectionUI(cur, u);
  }
  if (gameState.isTutorialMode && (gameState.tutorialStep === 2 || gameState.tutorialStep === 3)) {
    const confirmVisible = $('confirm-btn') && $('confirm-btn').style.display !== 'none';
    if (!confirmVisible) {
      clearTutorialGuide();
      return;
    }
    const guide = TUTORIAL_STEP_GUIDES[gameState.tutorialStep];
    const rotateButtonsVisible = $('rotate-buttons') && $('rotate-buttons').style.display !== 'none';
    const customText = gameState.tutorialStep === 2 && !rotateButtonsVisible ? guide?.confirmSingleDirText : null;
    startTutorialConfirmGuide(gameState.tutorialStep, { skipWait: hadRotCenter, customText });
  }
}

function cancelCardSelection() {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) return;
  if (!gameState.selectedCard && gameState.currentPhase === PHASE.MAIN) return;
  playSelectSound();
  resetTargetingUI();
  $('pass-btn').disabled = false;
  gameState.currentPhase = PHASE.MAIN;
  if (gameState.isTutorialMode && TUTORIAL_STEP_GUIDES[gameState.tutorialStep]) {
    startTutorialCardGuide(gameState.tutorialStep, { skipWait: true });
  } else {
    showMessage('カードの選択を解除しました');
  }
}

$('cw-btn').onclick = () => {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) return;
  playSelectSound();
  gameState.selectedRotDir = 'cw';
  $('cw-btn').classList.add('selected');
  $('ccw-btn').classList.remove('selected');
  updatePredictionGhost();
};
$('ccw-btn').onclick = () => {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) return;
  playSelectSound();
  gameState.selectedRotDir = 'ccw';
  $('ccw-btn').classList.add('selected');
  $('cw-btn').classList.remove('selected');
  updatePredictionGhost();
};
$('cancel-action-btn').onclick = () => {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) return;
  cancelCardSelection();
};
$('confirm-btn').onclick = () => {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) return;
  if (gameState.currentPhase === PHASE.CONFIRM_CARD && gameState.pendingSpecialExec) {
    playSelectSound();
    const exec = gameState.pendingSpecialExec;
    gameState.pendingSpecialExec = null;
    if (exec.chosenTargetCard || exec.preLogs) {
      finalizeSpecialOrStatusExecution(exec.card, exec.card.userData, { chosenTargetCard: exec.chosenTargetCard || null, preLogs: exec.preLogs || [] });
    } else {
      executeSpecialOrStatusCard(exec.card, exec.targetPanel || null, exec);
    }
    return;
  }
  if (!gameState.selectedCard || !gameState.selectedPanel) return;
  const u = gameState.selectedCard.userData;
  if ((u.type === 'translate' && !gameState.pendingVec) || (u.type === 'rotate' && (!gameState.rotCenter || !gameState.selectedRotDir)) || (u.type === 'reflect' && !gameState.rotCenter)) {
    playErrorSound();
    showMessage('操作が完了していません', true);
    return;
  }
  if (u.type === 'translate' && !isValidTranslateVector(u, gameState.pendingVec)) {
    playErrorSound();
    showMessage('移動距離または方向の条件を満たしていません', true);
    return;
  }
  playSelectSound();
  const targetPanel = gameState.selectedPanel;
  const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
  const moveRes = computeCardMoveTransform(targetPanel, u, {
    pendingVec: gameState.pendingVec,
    rotCenter: gameState.rotCenter,
    selectedRotDir: gameState.selectedRotDir,
    blockers,
  });
  const {
    startPos,
    startQuat,
    endPos,
    endQuat,
    endScale,
    rotAngle,
    rotAxis,
    outOfBounds,
    isSamePlacement,
    hasCollision,
  } = moveRes;
  if (outOfBounds) {
    if (gameState.isTutorialMode) {
      triggerTutorialAutoRetry({ mode: 'step', reason: '盤面の外にはみ出すため失敗！自動でやり直します…', targetMesh: targetPanel });
      return;
    }
    playErrorSound();
    showMessage('盤面の外にはみ出すため移動できません！', true);
    animateShake(targetPanel);
    return;
  }
  if (isSamePlacement) {
    if (gameState.isTutorialMode) {
      triggerTutorialAutoRetry({ mode: 'step', reason: '位置が変わらないため失敗！自動でやり直します…', targetMesh: targetPanel });
      return;
    }
    playErrorSound();
    showMessage('図形の位置・向きが変化しないため移動できません（0マス移動不可）！', true);
    animateShake(targetPanel);
    return;
  }
  if (hasCollision) {
    if (gameState.isTutorialMode) {
      triggerTutorialAutoRetry({ mode: 'step', reason: '移動先が有効ではありません！自動でやり直します…', targetMesh: targetPanel });
      return;
    }
    playErrorSound();
    showMessage(u.hasPierce ? '移動先で他の図形と重なるため移動できません！' : '他の図形とぶつかるため移動できません！', true);
    animateShake(targetPanel);
    return;
  }
  if (gameState.isTutorialMode) {
    clearTutorialGuide();
    setTutorialInputLocked(true);
  }
  const usedCard = gameState.selectedCard;
  const skillLogs = [];
  const moveSummary = u.type === 'translate'
    ? `(${round(gameState.pendingVec.x) >= 0 ? '+' : ''}${round(gameState.pendingVec.x)},${round(gameState.pendingVec.z) >= 0 ? '+' : ''}${round(gameState.pendingVec.z)})`
    : u.type === 'rotate'
      ? `(${gameState.selectedRotDir === 'cw' ? '-' : '+'}${u.angle === 180 ? 180 : 90}°)`
      : u.type === 'reflect'
        ? `(軸${u.axisType})`
        : '';
  const usedCardSnapshot = commitCardPlayState(usedCard, u, skillLogs, moveSummary);
  if (u.type === 'translate' && gameState.pendingVec) {
    usedCardSnapshot.executedVec = {
      x: round(gameState.pendingVec.x),
      z: round(gameState.pendingVec.z),
    };
  }
  const animCenter = gameState.rotCenter ? gameState.rotCenter.clone() : null;
  const startScaleClone = targetPanel.scale.clone();
  const endScaleResolved = (typeof endScale !== 'undefined' && endScale) ? endScale.clone() : startScaleClone;
  spawnGeometricMoveHighlight({
    moveType: u.type,
    localPoints: targetPanel.userData?.localPoints,
    startPos,
    startQuat,
    startScale: startScaleClone,
    endPos,
    endQuat,
    endScale: endScaleResolved,
    rotCenter: animCenter,
    rotAngle,
    axisType: u.axisType,
  });
  finishCardDiscardAndRefresh(usedCard, usedCardSnapshot);
  const beforeMoveVerts = getPanelVertices(targetPanel).map(v => ({ x: v.x, z: v.z }));
  const startPanelMove = () => {
    startMoveBassSound();
    gameState.animations.push({
      age: 0,
      duration: 28,
      update: p => {
        const ease = p * p * (3 - 2 * p);
        if (u.type === 'translate') targetPanel.position.lerpVectors(startPos, endPos, ease);
        else if (u.type === 'rotate' || u.type === 'reflect') {
          targetPanel.position.copy(startPos).sub(animCenter).applyAxisAngle(rotAxis, rotAngle * ease).add(animCenter);
          targetPanel.quaternion.copy(startQuat).premultiply(new THREE.Quaternion().setFromAxisAngle(rotAxis, rotAngle * ease));
        }
      },
      onComplete: () => {
        stopMoveBassSound();
        playClickSound();
        targetPanel.position.copy(endPos);
        targetPanel.quaternion.copy(endQuat);
        if (typeof endScale !== 'undefined' && endScale) targetPanel.scale.copy(endScale);
        strictSnap(targetPanel);
        const afterMoveVerts = getPanelVertices(targetPanel).map(v => ({ x: v.x, z: v.z }));
        const moveMeta = {
          panelUid: targetPanel.userData?.pairId ?? targetPanel.userData?.id ?? targetPanel.uuid,
          vertexSetChanged: !areVertexSetsEqual(beforeMoveVerts, afterMoveVerts),
        };
        animateShake(targetPanel, () => onCardActionCompleted(usedCardSnapshot, skillLogs, targetPanel, moveMeta));
      }
    });
  };
  if (usedCardSnapshot.hasDestroy) {
    skillLogs.push(...onCardDestroyed(usedCardSnapshot));
    animateCardDestroy(usedCard, startPanelMove);
  } else {
    animateCardConsume(usedCard, startPanelMove);
  }
};

// --- ターン終了・進行 ---
function triggerTurnEnd(isAuto = false) {
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  if (gameState.isTutorialMode) {
    if (!isAuto) showMessage('チュートリアルではカードを使ってクリアを目指しましょう！', true);
    return;
  }
  clearAutoEndTurnTimer();
  if (!isAuto) playSelectSound();
  resetTargetingUI();

  // 1. 特殊床ペナルティ判定・適用（手札上限ディスカード・規定ターン超過ダメージより先に実行）
  const specialFloorLogs = [];
  const proceedAfterSpecialFloor = () => {
    // 2. 手札保持上限超過のディスカード処理
    const endHandLimit = getEndTurnHandLimit();
    if (gameState.handCards.length > endHandLimit) {
      gameState.currentPhase = PHASE.DISCARD;
      updateMulliganUI();
      const sfPrefix = specialFloorLogs.length > 0 ? `${specialFloorLogs.join(' / ')} / ` : '';
      showMessage(`${sfPrefix}手札が${endHandLimit}枚を超えています。捨てるカードを${gameState.handCards.length - endHandLimit}枚クリックしてください`, false);
      return;
    }
    executeNextTurn(specialFloorLogs);
  };
  if (!gameState.specialFloorProcessedThisTurn) {
    const sfPurgeCards = captureRebootPurgeCards();
    const sfRes = evaluateSpecialFloorTurnEndPenalties(specialFloorLogs);
    gameState.specialFloorProcessedThisTurn = true;
    if (sfRes.isGameOver) {
      if (specialFloorLogs.length > 0) showMessage(specialFloorLogs.join(' / '), true);
      showGameOver({ reason: sfRes.gameOverReason || 'HP 0（ダメージグリッド）' });
      return;
    }
    if (specialFloorLogs.some(l => l.includes('【再起動契約】'))) {
      playRebootContractSequence({
        logs: specialFloorLogs,
        purgeCards: sfPurgeCards,
        showLogMessage: false,
        onComplete: () => {
          if (!checkDeckOutDefeat()) proceedAfterSpecialFloor();
        },
      });
      return;
    }
  }
  proceedAfterSpecialFloor();
}

$('pass-btn').onclick = () => triggerTurnEnd(false);

function executeNextTurn(initialLogs = []) {
  clearGeometricMoveHighlight();
  const currentTurn = gameState.currentTurn;
  const rulePurgeCards = captureRebootPurgeCards();
  const { isGameOver, gameOverReason, turnEndLogs: ruleLogs } = evaluateTurnEndRules();
  const turnEndLogs = [...(initialLogs || []), ...ruleLogs];
  if (isGameOver) {
    if (turnEndLogs.length > 0) showMessage(turnEndLogs.join(' / '), true);
    const turnOvertimeFailed = turnEndLogs.some(l => l.includes('規定ターン'));
    showGameOver({ reason: gameOverReason || (turnOvertimeFailed ? 'HP 0（規定ターン超過）' : 'HP 0（作戦失敗）') });
    return;
  }
  if (gameState.handCards.length > 0) {
    gameState.handCards.forEach(c => {
      c.userData.costDiscount = 0;
    });
    refreshAllHandCardVisuals();
  }
  gameState.swingByCharges = 0;
  gameState.undoStack = [];
  updateUndoUI();
  const newTurn = currentTurn + 1;
  const finalizeNextTurn = () => {
    if (checkDeckOutDefeat()) return;
    $('pass-btn').disabled = false;
    gameState.currentPhase = PHASE.MAIN;
    gameState.rebootDamageImmuneUntilNextTurn = false;
    updateMulliganUI();
    announceTurn(newTurn);
    const effMaxTurns = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
    if (newTurn > effMaxTurns) {
      triggerPlayGuideEvents('on_overtime_start');
    }
    const prefix = turnEndLogs.length ? `${turnEndLogs.join(' / ')} / ` : '';
    checkAutoEndOrUrgentPass(`${prefix}次のターンです`);
  };
  const continueFromTurnStart = () => {
    applyTurnStartStageRules(newTurn, turnEndLogs);
    updateBossHUD();
    let carry = 0;
    if (!gameState.isTutorialMode && getSkillCount(40) && gameState.currentEnergy > 0) {
      carry = min(3, gameState.currentEnergy);
      flashSkillHUD(40);
    }
    resetTurnSkillFlags();
    gameState.currentEnergy = getEffectiveMaxEnergy() + carry;
    if (carry > 0) {
      turnEndLogs.push(`【バッテリーブースト】エナジー+${carry}持ち越し`);
      spawnEnergyRecoveryParticles({ skillId: 40, amount: carry });
    }
    if (!gameState.isTutorialMode && getSkillCount(23) && newTurn % 3 === 0) {
      const gain = getSkillCount(23);
      gameState.currentEnergy += gain;
      flashSkillHUD(23);
      spawnEnergyRecoveryParticles({ skillId: 23, amount: gain });
      turnEndLogs.push(`【リアクターブースト】エナジー+${gain}`);
    }
    if (!gameState.isTutorialMode && getSkillCount(60) && gameState.currentHP === 1) {
      const gain = 2 * getSkillCount(60);
      gameState.currentEnergy += gain;
      flashSkillHUD(60);
      spawnEnergyRecoveryParticles({ skillId: 60, amount: gain });
      turnEndLogs.push(`【デッドライン】エナジー+${gain}`);
    }
    updateEnergyUI(true);
    const statusLogs = processTurnStartStatusCards();
    if (statusLogs.length > 0) turnEndLogs.push(...statusLogs);
    const drawCount = getTurnStartDrawCount(newTurn, turnEndLogs);
    for (let i = 0; i < drawCount; i++) {
      drawCard(turnEndLogs);
    }
    refreshAllHandCardVisuals();
    updateCardPositions();
    checkBackupPowerTrigger(turnEndLogs);
    finalizeNextTurn();
  };
  const continueFromBossSpawn = () => {
    gameState.currentTurn = newTurn;
    updateTurnUI();
    updateMulliganUI();
    gameState.bossGoalsThisTurn = 0;
    processObstacleWarpOnTurnEnd(turnEndLogs);
    if (gameState.isBossStage) {
      if (gameState.bossSpawnCountdown > 0) gameState.bossSpawnCountdown--;
      if (gameState.bossSpawnCountdown <= 0) {
        const visiblePairs = gameState.panelMeshes.filter(p => p.visible).length;
        const spawnedPeriodic = visiblePairs < 3 ? spawnBossPanelAndHolePair() : null;
        if (spawnedPeriodic) {
          gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 3;
          (viewHooks?.playBossSpawnEffect || playBossSpawnEffect)(spawnedPeriodic.positions);
          turnEndLogs.push('新たなパネルとホールが出現！');
        } else if (visiblePairs >= 3 && (hasActiveStageRule('rule_18') || hasActiveStageRule('rule_19'))) {
          const fullRes = applyBossFullBoardSpawnPenalty(turnEndLogs);
          if (fullRes.damaged && gameState.currentHP <= 0 && !gameState.isTutorialMode) {
            const candidatePurge = captureRebootPurgeCards();
            if (tryTriggerRebootContract(turnEndLogs)) {
              playRebootContractSequence({
                logs: turnEndLogs,
                purgeCards: candidatePurge,
                showLogMessage: false,
                onComplete: () => {
                  if (!checkDeckOutDefeat()) continueFromTurnStart();
                },
              });
              return;
            } else {
              if (turnEndLogs.length > 0) showMessage(turnEndLogs.join(' / '), true);
              showGameOver({ reason: 'HP 0（作戦失敗）' });
              return;
            }
          }
        } else {
          gameState.bossSpawnCountdown = 0;
        }
      }
    }
    continueFromTurnStart();
  };
  const ruleRebootTriggered = ruleLogs.some(l => l.includes('【再起動契約】'));
  if (ruleRebootTriggered) {
    playRebootContractSequence({
      logs: turnEndLogs,
      purgeCards: rulePurgeCards,
      showLogMessage: false,
      onComplete: () => {
        if (!checkDeckOutDefeat()) continueFromBossSpawn();
      },
    });
    return;
  }
  continueFromBossSpawn();
}

const showMessage = (text, isError = false) => {
  if (gameState.isTutorialMode && gameState.tutorialStep >= 1 && gameState.tutorialStep <= 4 && !isError) {
    hideEuclidCommBox();
    return;
  }
  showEuclidDirectMessage(text, { isError, layout: 'battle' });
};

// --- ボス戦HUD・生成 ---
function updateBossHUD() {
  const hud = $('boss-hud');
  const hardHud = $('hard-rules-hud');
  const hardListEl = $('hard-rule-badge-list');
  if (!hud) return;
  if (!gameState.isBossStage) {
    hud.classList.remove('boss-hud-fadeout');
    hud.style.display = 'none';
    if (hardHud && hardListEl) {
      const isHardWithRules =
        !gameState.isTutorialMode &&
        gameState.currentMapNodeType === 'hard' &&
        Array.isArray(gameState.bossActiveRules) &&
        gameState.bossActiveRules.length > 0;
      if (isHardWithRules) {
        hardHud.style.display = 'flex';
        hardListEl.innerHTML = gameState.bossActiveRules.map(r => {
          const ruleName = r['ルール名'] || r.name || '特殊ルール';
          const ruleDesc = r['説明文'] || r.desc || '';
          const rankStr = r['危険度ランク'] || '低';
          const dc = DANGER_RANK_CONFIG.find(d => d.rank === rankStr);
          const hex = dc?.badgeHex || '#fbbf24';
          const multText = dc ? `ハードXP倍率 ×${formatXpMultiplier(dc.hardMultiplier)}` : '';
          const prog = getStageRuleProgressInfo(r);
          const progHtml = prog
            ? ` <span class="hard-rule-progress${prog.isActive ? ' is-active' : ''}">${prog.text}</span>`
            : '';
          const tipTitle = `${ruleName}（危険度：${rankStr}）`;
          const tipDesc = `${ruleDesc}${prog ? `\n[経過状況: ${prog.text}]` : ''}${multText ? `\n[${multText}]` : ''}`;
          return `<button type="button" class="hard-rule-badge boss-rule-chip" data-tip-title="${tipTitle.replace(/"/g, '&quot;')}" data-tip-desc="${tipDesc.replace(/"/g, '&quot;')}" style="border-color:${hex};color:${hex}"><span class="hard-rule-dot" style="background:${hex}"></span><span>${ruleName} (${rankStr})${progHtml}</span></button>`;
        }).join('');
      } else {
        hardHud.style.display = 'none';
        hardListEl.innerHTML = '';
      }
    }
    debugBridge?.notifyHudSync?.('boss');
    return;
  }
  if (hardHud) {
    hardHud.style.display = 'none';
    if (hardListEl) hardListEl.innerHTML = '';
  }
  hud.style.display = 'flex';
  const curEl = $('boss-current-hp');
  const maxEl = $('boss-max-hp');
  const barEl = $('boss-hp-bar-fill');
  const cdEl = $('boss-spawn-countdown');
  const ruleWrapEl = $('boss-rules-wrap');
  const ruleListEl = $('boss-rule-list');
  const shownBossHP = (typeof bossDisplayHP === 'number')
    ? max(0, min(gameState.bossMaxHP, bossDisplayHP))
    : max(0, gameState.bossCurrentHP);
  if (curEl) curEl.innerText = shownBossHP;
  if (maxEl) maxEl.innerText = gameState.bossMaxHP;
  if (barEl) barEl.style.width = `${min(100, max(0, (shownBossHP / max(1, gameState.bossMaxHP)) * 100))}%`;
  if (cdEl) cdEl.innerText = max(0, gameState.bossSpawnCountdown);
  if (ruleListEl) {
    const activeRules = Array.isArray(gameState.bossActiveRules) ? gameState.bossActiveRules : [];
    if (ruleWrapEl) ruleWrapEl.style.display = activeRules.length > 0 ? 'flex' : 'none';
    ruleListEl.innerHTML = activeRules.map(r => {
      const ruleName = r['ルール名'] || r.name || '特殊ルール';
      const ruleDesc = r['説明文'] || r.desc || '';
      const rankStr = r['危険度ランク'] || '低';
      const dc = DANGER_RANK_CONFIG.find(d => d.rank === rankStr);
      const hex = dc?.badgeHex || '#c084fc';
      const multText = dc ? `XP倍率 ×${formatXpMultiplier(dc.bossMultiplier)}` : '';
      const prog = getStageRuleProgressInfo(r);
      const progHtml = prog
        ? ` <span class="hard-rule-progress${prog.isActive ? ' is-active' : ''}">${prog.text}</span>`
        : '';
      const tipTitle = `${ruleName}（危険度：${rankStr}）`;
      const tipDesc = `${ruleDesc}${prog ? `\n[経過状況: ${prog.text}]` : ''}${multText ? `\n[${multText}]` : ''}`;
      return `<button type="button" class="hard-rule-badge boss-rule-chip" data-tip-title="${tipTitle.replace(/"/g, '&quot;')}" data-tip-desc="${tipDesc.replace(/"/g, '&quot;')}" style="border-color:${hex};color:${hex}"><span class="hard-rule-dot" style="background:${hex}"></span><span>${ruleName} (${rankStr})${progHtml}</span></button>`;
    }).join('');
  }
  debugBridge?.notifyHudSync?.('boss');
}

function spawnBossPanelAndHolePair() {
  const stage = getCurrentStageData();
  const visiblePairs = gameState.panelMeshes.filter(p => p.visible).length;
  if (visiblePairs >= (stage.maxSpawnPairs || 3)) return false;
  const visPanels = gameState.panelMeshes.filter(p => p.visible);
  const unusedHoles = [...gameState.holeMeshes.filter(h => h.visible)];
  let mirrorRequiredCount = 0;
  for (const p of visPanels) {
    let hIdx = unusedHoles.findIndex(hole => hole.userData.pairId === p.userData.pairId);
    if (hIdx === -1) {
      const pLen = p.userData.localPoints?.length;
      hIdx = unusedHoles.findIndex(hole => hole.userData.localPoints?.length === pLen);
    }
    if (hIdx === -1 && unusedHoles.length > 0) hIdx = 0;
    if (hIdx !== -1) {
      const [h] = unusedHoles.splice(hIdx, 1);
      const polyMeta = SHAPE_POLYGONS[p.userData.shapeKey];
      const requiresMirror = polyMeta ? Boolean(polyMeta.requiresMirrorWhenFlipped) : true;
      if (requiresMirror && (p.scale.x < 0) !== (h.scale.x < 0)) mirrorRequiredCount++;
    }
  }
  const forbidMirrorRequired = mirrorRequiredCount >= 2;
  const pool = Array.isArray(stage.spawnPoolShapes) && stage.spawnPoolShapes.length > 0
    ? stage.spawnPoolShapes
    : SHAPE_KEYS.map(shapeKey => ({
      shapeKey,
      distanceBand: 'mid',
      holeRotation: [0, 90, 180, 270][M.floor(sRnd() * 4)],
      holeMirror: sRnd() < 0.5,
    }));

  const filteredPool = forbidMirrorRequired
    ? pool.filter(sp => !SHAPE_POLYGONS[sp.shapeKey]?.requiresMirrorWhenFlipped || !sp.holeMirror)
    : pool;
  const pickSource = filteredPool.length ? filteredPool : pool;
  const baseSpec = { ...pickSource[M.floor(sRnd() * pickSource.length)] };
  if (hasBossRule('rule_20') && (baseSpec.holeRotation || 0) === 0) {
    baseSpec.holeRotation = [90, 180, 270][M.floor(sRnd() * 3)];
  }
  if (hasBossRule('rule_21')) {
    if (forbidMirrorRequired) {
      const symSpec = pickSource.find(sp => !SHAPE_POLYGONS[sp.shapeKey]?.requiresMirrorWhenFlipped);
      if (symSpec) Object.assign(baseSpec, symSpec);
    }
    baseSpec.holeMirror = true;
  } else if (forbidMirrorRequired && SHAPE_POLYGONS[baseSpec.shapeKey]?.requiresMirrorWhenFlipped) {
    baseSpec.holeMirror = false;
  }

  const placements = solveStagePlacements([baseSpec], {
    rng: sRnd,
    existingPanels: gameState.panelMeshes,
    existingHoles: gameState.holeMeshes,
    obstacles: gameState.obstacleMeshes,
    supplyCapsules: gameState.supplyCapsules,
    shapeVerticesResolver: getShapeVertices,
    distanceBands: DISTANCE_BANDS,
  });
  const placement = placements?.[0];
  if (!placement) return false;
  const pairId = `boss_pair_${++gameState.bossPairSeq}`;
  const { pMesh, hMesh } = createPanelAndHole(
    getShapePoints(placement.shapeKey),
    placement.initPos,
    placement.rotP,
    placement.holePos,
    placement.rotH,
    placement.isFlipped,
    pairId
  );
  pMesh.userData.shapeKey = placement.shapeKey;
  const pVerts = getPanelVertices(pMesh);
  const hVerts = getPanelVertices(hMesh);
  const avgCenter = (verts) => ({
    x: verts.reduce((s, v) => s + v.x, 0) / Math.max(1, verts.length),
    z: verts.reduce((s, v) => s + v.z, 0) / Math.max(1, verts.length),
  });
  const pCenter = avgCenter(pVerts);
  const hCenter = avgCenter(hVerts);
  if (placement.isFlipped) {
    scheduleStageTimer(() => triggerPlayGuideEvents('on_first_mirror_hole'), 450);
  }
  return {
    pMesh,
    hMesh,
    positions: [
      { x: pCenter.x, z: pCenter.z, role: 'panel' },
      { x: hCenter.x, z: hCenter.z, role: 'hole' },
    ],
  };
}

function startLastNodeBattle() {
  if (gameState.currentPhase === PHASE.ANIMATING) return;
  clearStageTimers();
  closeAllOverlays();
  if (gameState.currentPhase === PHASE.TITLE || gameState.isTutorialMode) {
    gameState.isTutorialMode = false;
    setDisp('tutorial-dialog', 'none');
    gameState.maxHP = 10;
    gameState.currentHP = 10;
    gameState.playerCredits = 50;
    gameState.maxUndoCount = 3;
    gameState.totalUndoCount = 3;
    gameState.totalMulliganCount = 3;
    gameState.persistentDeck = buildInitialDeck();
    gameState.seenEventIds = [];
    gameState.seenStageIds = [];
    gameState.activeEventState = null;
    gameState.ownedSkills = [];
    gameState.destroyCounter = 0;
    gameState.runPlayHistory = [];
    gameState.currentStagePlayLog = [];
    if (!gameState.runTrickRecords) gameState.runTrickRecords = {};
    startGame();
  }
  if (gameState.isMapMode) {
    gameState.isMapMode = false;
    setDisp('map-screen', 'none');
    setBattleHudVisible(true);
  }
  gameState.isBossStage = true;
  const curStage = STAGE_DATA.find(s => s.id === gameState.currentStageIdx);
  if (!curStage || curStage.nodeType !== 'boss') {
    selectStageIdForNode({ type: 'boss', floor: gameState.currentMapFloor || 18 }, mapCore.totalFloors || 18);
  }
  // 特殊条件の抽選は loadStage 内の assignStageSpecialRules に一本化（二重抽選で乱数列がずれるのを防ぐ）
  gameState.bossActiveRules = [];
  loadStage(gameState.currentStageIdx, false);
}

function playLinkSound() {
  playSE('link');
}

window.addEventListener('keydown', e => {
  if (gameState.isTutorialMode && gameState.tutorialInputLocked) {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      tutorialWaitAdvanceFn?.();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (handleCommDialogueEscape()) return;
    if (handleMailModalEscape()) return;
    if (handleEscapeOverlayClose()) return;
    if ([PHASE.SELECT_PANEL, PHASE.TARGETING, PHASE.SELECT_HAND_CARD, PHASE.CONFIRM_CARD].includes(gameState.currentPhase) || gameState.selectedCard) {
      cancelCardSelection();
    }
  }
});

$('deck-view-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE || (gameState.isTutorialMode && gameState.tutorialInputLocked)) return;
  openPileModal('draw');
};
$('discard-view-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE || (gameState.isTutorialMode && gameState.tutorialInputLocked)) return;
  openPileModal('discard');
};

viewHooks = bindBattleViewHooks({
  showMessage,
  handleCardClick,
  confirmGridCenterSelection,
  cancelCardSelection,
  updateCardPositions,
  refreshAllHandCardVisuals,
  playBossImpactSound: playBossImpactExplosionSound,
  findValidRandomTeleportTransform: panel => findValidRandomTeleportTransform(panel, [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])], sRnd),
  onTutorialDragFailed: (_u, attemptedDist) => {
    if (!gameState.isTutorialMode || gameState.tutorialStep !== 1) return;
    triggerTutorialAutoRetry({
      mode: 'drag',
      reason: `移動距離が ${attemptedDist} マスです（必要: 5マス）。自動でやり直します…`,
      targetMesh: gameState.selectedPanel,
    });
  },
  onTutorialDragStateChange: (phase) => {
    if (!gameState.isTutorialMode || gameState.tutorialStep !== 1) return;
    if (phase === 'start') {
      setTutorialGuideBubble({ visible: false });
    } else if (phase === 'cancel') {
      setTutorialGuideBubble({ visible: true });
    } else if (phase === 'valid') {
      startTutorialConfirmGuide(1);
    }
  },
  onTutorialWaitSkip: () => {
    tutorialWaitAdvanceFn?.();
  },
});

function flushStageStartTempCardVisual(delayMs = 180) {
  if (pendingStageStartTempCards.length === 0) return;
  const batch = pendingStageStartTempCards.splice(0, pendingStageStartTempCards.length);
  const gen = gameState.stageGeneration;
  scheduleStageTimer(() => {
    if (gen !== gameState.stageGeneration || gameState.currentPhase === PHASE.TITLE || gameState.currentPhase === PHASE.CLEARED) return;
    tempCardVisualChain = tempCardVisualChain.then(() => {
      if (gen !== gameState.stageGeneration || gameState.currentPhase === PHASE.TITLE || gameState.currentPhase === PHASE.CLEARED) return;
      return playCenterAcquireCardsEffect(batch, {
        title: `${getIconSVG('warning')}特殊効果：山札にカード混入`,
      });
    });
  }, delayMs);
}

function handleTempCardsInjectedVisual(insertedCards = [], options = {}) {
  if (!Array.isArray(insertedCards) || insertedCards.length === 0) return;
  if (options?.isStageStartInjection) {
    pendingStageStartTempCards.push(...insertedCards);
    return;
  }
  const gen = gameState.stageGeneration;
  pendingBattleTempCards.push(...insertedCards);
  if (tempCardVisualBatchScheduled) return;
  tempCardVisualBatchScheduled = true;
  scheduleStageTimer(() => {
    tempCardVisualBatchScheduled = false;
    const batch = pendingBattleTempCards.splice(0, pendingBattleTempCards.length);
    if (batch.length === 0 || gen !== gameState.stageGeneration || gameState.currentPhase === PHASE.TITLE || gameState.currentPhase === PHASE.CLEARED) return;
    tempCardVisualChain = tempCardVisualChain.then(() => {
      if (gen !== gameState.stageGeneration || gameState.currentPhase === PHASE.TITLE || gameState.currentPhase === PHASE.CLEARED) return;
      return playCenterAcquireCardsEffect(batch, {
        title: `${getIconSVG('warning')}特殊効果：山札にカード混入`,
      });
    });
  }, 60);
}

bindBattleRuleHooks({
  flashSkillHUD,
  updateSkillHUD,
  updateHPUI,
  updateMulliganUI,
  updateUndoUI,
  updateEnergyUI,
  updateTurnUI,
  updateDeckUI,
  updateCreditsUI,
  updateBossHUD: () => {
    if (gameState.isBossStage) {
      bossDisplayHP = gameState.bossCurrentHP;
    }
    updateBossHUD();
  },
  updateObstacleTurnVisuals: () => {
    (gameState.activeObstacleSpecs || []).forEach((sp, i) => {
      const mesh = gameState.obstacleMeshes?.[i];
      if (sp && mesh) updateObstacleFieldTurnVisual(mesh, sp.remainingTurns ?? 5);
    });
  },
  healHP,
  damageHP,
  drawCard,
  addCardToHandWithCap,
  refreshAllHandCardVisuals,
  refreshCardVisual, // ▼ 追加: 連携の即時反映用フックを登録
  updateCardPositions,
  spawnLinkParticles,
  spawnEnergyRecoveryParticles,
  spawnTeleportRings,
  playLinkSound,
  playDestroySound,
  animateCardDestroy,
  removeHandCardSilently: (mesh) => {
    if (!mesh) return;
    uiScene.remove(mesh);
    disposeCardResources(mesh);
  },
  extractCardData,
  getCardPool: getCurrentAvailableCardPool,
  hasValidTeleportTarget: () => {
    const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
    const visiblePanels = gameState.panelMeshes.filter((p) => p && p.visible);
    return visiblePanels.some((panel) => hasValidTeleportTransform(panel, blockers));
  },
  getPolygonOccupiedCells: (target) => getPolygonOccupiedCells(target),
  doesPolygonOverlapCell: (target, x, z) => doesPolygonOverlapCell(target, x, z),
  doesPolygonOverlapRect: (target, rect) => doesPolygonOverlapRect(target, rect),
  getActiveBoardPanels: () => (gameState.panelMeshes || []).filter((p) => p && p.visible),
  onSpecialFloorTriggered: (info) => playSpecialFloorTriggerEffect(info),
  getHandCount: () => gameState.handCards.length,
  onEncounter: recordEncounter,
  onTempCardsInjected: handleTempCardsInjectedVisual,
});

bindUiOverlayHooks({
  getCurrentStageData,
  showMessage,
  acquireSkill,
  revertSkillOnLoss,
  applySkillImmediateOnGain,
  onEncounter: recordEncounter,
  onPick: recordPick,
  onHudSync: (channel) => debugBridge?.notifyHudSync?.(channel),
  canOverrideMulliganRule: () => Boolean(debugBridge?.canOverrideMulliganRule?.()),
  getCardPool: () => getAvailableCardPool(
    (isFreeplayModeActive() || gameState.freePlayRun) ? { ...currentProfile, freePlayUnlockAll: true } : currentProfile
  ),
  getSkillPool: () => getAvailableSkillPool(
    (isFreeplayModeActive() || gameState.freePlayRun) ? { ...currentProfile, freePlayUnlockAll: true } : currentProfile
  ),
  createCyberCardTexture,
  startSupplyCapsuleGuidePreview,
  stopSupplyCapsuleGuidePreview,
  getCardDimensions: () => ({ width: CARD_WIDTH, height: CARD_HEIGHT, depth: CARD_DEPTH }),
  getUiCamera: () => uiCamera,
  spawnRewardCardToDeckOrb: spawnRewardCardToDeckOrbEffect,
  spawnEnergyGainParticles: spawnEnergyGainBurst,
  onToggleMapPeek: () => toggleMapPeekOverlay(),
  onCloseMapPeek: (opts) => closeMapPeekOverlay(opts),
  getProfile: () => currentProfile,
  setProfile: (nextProfile) => { currentProfile = nextProfile; },
});

// メタ画面（ホーム／ブリーフィング／アーカイブ／リザルト）の初期化と本結線
const syncRenderQuality = (mode = 'high') => {
  const resolved = setRenderQuality(mode);
  setEuclidAvatarLiteMode(resolved === 'lite');
  setEventBackgroundLiteMode(resolved === 'lite');
  setRestBackgroundLiteMode(resolved === 'lite');
  const sysQualityToggle = $('sys-render-quality');
  if (sysQualityToggle) sysQualityToggle.checked = resolved === 'lite';
  return resolved;
};

const metaCommonHooks = {
  getProfile: () => currentProfile,
  setProfile: (nextProfile) => { currentProfile = nextProfile; },
  onLaunchRun: (runConfig) => startNewRunFromBriefing(runConfig),
  onResumeRun: () => {
    if (!resumeSavedRun()) {
      showToast('再開可能な中断データが見つかりませんでした。');
      openHomeScreen();
    }
  },
  onOpenCodex: () => openCodexScreen(currentProfile),
  onOpenArchive: () => openArchiveScreen(currentProfile),
  onOpenProfile: () => openProfileScreen(currentProfile),
  onBackToTitle: () => returnToTitle(),
  onBackToHome: () => returnToHomeMenu(),
  setRenderQuality: syncRenderQuality,
  prepareReward3dStage,
  leaveReward3dStage,
  playRewardBoxUnlockEffect,
};
setBgmVolume(currentProfile.bgmVolume ?? 0.8);
setSeVolume(currentProfile.seVolume ?? 1.0);
syncRenderQuality(currentProfile.renderQuality || 'high');
initHome(metaCommonHooks);
initBriefing(metaCommonHooks);
bindMetaArchiveResultHooks({
  ...metaCommonHooks,
  onOpenMailModal: (mail, options) => openMailModal(mail, options),
});

bindMapScreenHooks({
  getCurrentStageData,
  acquireSkill,
  loadStage,
  startLastNodeBattle,
  scheduleStageTimer,
  showMessage,
  showGameOver,
  initDeck,
  refreshAllHandCardVisuals,
  resetTargetingUI,
  clearBoardMeshes,
  clearHandCards,
  persistCurrentRunSnapshot,
  applySkillImmediateOnGain,
  onEncounter: recordEncounter,
  onPick: recordPick,
});

// 開発サーバー（npm run dev）時のみデバッグツールを読み込み、配布ビルド（npm run build）からは除外する
if (import.meta.env?.DEV) {
  import('./debug-tools.js').then(({ initDebugTools }) => {
    debugBridge = initDebugTools({
      getProfile: () => currentProfile,
      setProfile: (nextProfile) => { currentProfile = nextProfile; },
      showMessage,
      acquireSkill,
      addCardToHandWithCap,
      refreshAllHandCardVisuals,
      checkAutoEndOrUrgentPass,
      startNewRunFromBriefing,
      startLastNodeBattle,
      returnToTitle,
      setRenderQuality: syncRenderQuality,
      openResultScreen,
      playCommDialogue,
      openMailModal,
      spawnBossComboEffect: (pos, comboCount, comboDamage) => spawnBossComboEffect(pos, comboCount, comboDamage),
      spawnBossDamageBeamEffect: (opts) => spawnBossDamageBeamEffect(opts),
      playHoleInSound,
      playComboHoleInSound,
      playBossImpactExplosionSound,
      cancelAllBossDamageBeams,
      getBossComboTuning,
      setBossComboTuning,
      resetBossComboTuning,
      setBossInvincible: (enabled) => {
        debugBossInvincible = Boolean(enabled);
      },
      isBossInvincible: () => debugBossInvincible,
      restoreBossHp: () => {
        if (!gameState.isBossStage) return false;
        gameState.bossCurrentHP = gameState.bossMaxHP;
        bossDisplayHP = gameState.bossMaxHP;
        updateBossHUD();
        return true;
      },
      setBossGoalsThisTurn: (count) => {
        if (!gameState.isBossStage) return false;
        gameState.bossGoalsThisTurn = max(0, Math.floor(Number(count) || 0));
        return true;
      },
      getVisibleHoleWorldPos: (idx = 0) => {
        const visHoles = (gameState.holeMeshes || []).filter((h) => h && h.visible);
        if (visHoles.length === 0) return { x: 0, y: 0.3, z: 0 };
        const hMesh = visHoles[Math.abs(Math.floor(idx)) % visHoles.length];
        const verts = getPanelVertices(hMesh);
        if (!verts || verts.length === 0) return { x: 0, y: 0.3, z: 0 };
        const cx = verts.reduce((s, v) => s + v.x, 0) / verts.length;
        const cz = verts.reduce((s, v) => s + v.z, 0) / verts.length;
        return { x: cx, y: 0.3, z: cz };
      },
      triggerRealBossGoal: (targetCount = 1) => {
        if (!gameState.isBossStage || gameState.isMapMode || gameState.currentPhase === PHASE.TITLE) {
          showMessage('ボス戦中に実行できます', true);
          return 0;
        }
        if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return 0;
        resetTargetingUI();
        gameState.currentPhase = PHASE.MAIN;
        const visPanels = (gameState.panelMeshes || []).filter((p) => p && p.visible);
        const unusedHoles = (gameState.holeMeshes || []).filter((h) => h && h.visible);
        const goalLimit = max(1, Math.floor(Number(targetCount) || 1));
        let snapped = 0;
        for (const pMesh of visPanels) {
          if (snapped >= goalLimit || unusedHoles.length === 0) break;
          let hIdx = unusedHoles.findIndex((h) => h.userData.pairId && h.userData.pairId === pMesh.userData.pairId);
          if (hIdx === -1) {
            const pLen = pMesh.userData.localPoints?.length;
            hIdx = unusedHoles.findIndex((h) => h.userData.localPoints?.length === pLen);
          }
          if (hIdx === -1) continue;
          const [hMesh] = unusedHoles.splice(hIdx, 1);
          pMesh.position.copy(hMesh.position);
          pMesh.quaternion.copy(hMesh.quaternion);
          pMesh.scale.copy(hMesh.scale);
          strictSnap(pMesh);
          snapped++;
        }
        if (snapped === 0) {
          showMessage('一致するパネル・ホールペアが盤面にありません', true);
          return 0;
        }
        onCardActionCompleted(null, [`【DEBUG】即ゴール(${snapped}枚)`], null);
        return snapped;
      },
      forceStageClear: () => {
        resetTargetingUI();
        cancelAllBossDamageBeams();
        if (gameState.isBossStage) {
          gameState.bossCurrentHP = 0;
          bossDisplayHP = 0;
          updateBossHUD();
        }
        gameState.panelMeshes.forEach(p => { p.visible = false; });
        gameState.holeMeshes.forEach(h => { h.visible = false; });
        showMessage('【DEBUG】ステージを強制クリアしました');
        void runStageClearSequence();
      },
    });
    if (typeof window !== 'undefined') {
      window.__polygolfDebug = debugBridge;
    }
  });
}

initBattlePointerListeners();
playBgm('title');

function animate() {
  requestAnimationFrame(animate);
  renderBattleFrame();
}

animate();
