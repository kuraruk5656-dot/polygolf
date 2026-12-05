import * as THREE from 'three';
import {
  CARD_MASTER,
  SKILL_MASTER,
  SHAPE_KEYS,
  SHAPE_POLYGONS,
  DISTANCE_BANDS,
  STAGE_DATA,
  LAST_NODE_STAGE,
  getShapeVertices,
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
  playGameOverSound,
  startMoveBassSound,
  stopMoveBassSound,
} from './audio.js';
import {
  bindUiOverlayHooks,
  hasSkill,
  countSkill,
  getEffectiveMaxEnergy,
  getEffectiveMaxTurns,
  updateTurnUI,
  getEndTurnHandLimit,
  updateCreditsUI,
  flashSkillHUD,
  updateSkillHUD,
  parseCardAttributes,
  createCardInstance,
  getInefficiencyCount,
  isZeroCostSkillActiveFor,
  getEffectiveCost,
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
  hideKwTooltip,
  formatEffectHtml,
  openPileModal,
  closeCardSelectModal,
  openCardSelectModal,
} from './ui-overlays.js';
import {
  bindMapScreenHooks,
  mapCore,
  initMapSystemIfNeeded,
  setBattleHudVisible,
  showMapScreen,
  completeCurrentMapNodeAndReturn,
  renderMapScreen,
  renderShopScreen,
  scrollToMapActiveFloor,
  resetMapTransientState,
} from './map-screens.js';
import {
  loadProfileFromStorage,
  saveProfileToStorage,
  loadRunFromStorage,
  saveRunToStorage,
  clearRunFromStorage,
  createRunSaveSnapshot,
  applyRunSaveToGameState,
  applyRunResultToProfile,
} from './save-profile.js';
import {
  hypot2D,
  getPanelVertices,
  clampMeshToGrid,
  snapRotation,
  strictSnap,
  isSamePolygonPlacement,
  checkSweepCollision,
  checkFinalOverlap,
  checkReflectCollision,
  polygonsIntersect,
  overlapsAnyBoardPolygon,
  findValidRandomTeleportTransform,
  computeMirrorTransform,
  solveStagePlacements,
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
  pickBossSpecialRules,
  getTurnStartDrawCount,
  applyTurn1StockSkills,
  applyStageStartRuleAndSkillInjections,
  applyTurnStartStageRules,
  triggerRampageEffect,
  applyPostCardPlayStageRules,
  onCardDestroyed,
  checkBackupPowerTrigger,
  triggerLinkEffect,
  applyCardPlayedSkillTriggers,
  processTurnStartStatusCards,
  evaluateTurnEndRules,
  calculateStageClearRewards,
} from './battle-rules.js';
import {
  MAX_HAND_IN_TURN,
  MAX_SKILLS,
  PHASE,
  debugState,
  gameState,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
  cloneDeck,
  createDeckEntry,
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
  spawnLinkParticles,
  pivot,
  clearBoardMeshes,
  syncObstaclesFromSpecs,
  sharedDotGeo,
  createPanelAndHole,
  createObstacleFieldMesh,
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
  playBossSpawnEffect,
  renderBattleFrame,
} from './battle-view.js';

const $ = id => document.getElementById(id);
const M = Math, PI = M.PI, rnd = M.random, round = M.round, abs = M.abs, min = M.min, max = M.max;
const V2 = (x, y) => new THREE.Vector2(x, y);
const setDisp = (id, val) => {
  const el = $(id);
  if (el) el.style.display = val;
};

let viewHooks = null;
let currentProfile = loadProfileFromStorage();

function persistCurrentRunSnapshot() {
  if (gameState.isTutorialMode || !gameState.isMapMode) return;
  const snapshot = createRunSaveSnapshot({
    gameState,
    mapCore,
    gameSeed: getGameSeed(),
    stageStartSeed: getStageStartSeed(),
  });
  saveRunToStorage(snapshot);
}

function finalizeRunAndRecordResult(isVictory) {
  if (gameState.isTutorialMode) return null;
  const { profile, resultSummary } = applyRunResultToProfile(currentProfile, {
    isVictory,
    reachedFloor: gameState.currentMapFloor || 1,
    earnedCredits: gameState.playerCredits || 0,
    ownedSkills: gameState.ownedSkills,
    persistentDeck: gameState.persistentDeck,
  });
  currentProfile = profile;
  saveProfileToStorage(currentProfile);
  clearRunFromStorage();
  return resultSummary;
}

function resumeSavedRun() {
  const saved = loadRunFromStorage();
  if (!saved) return false;
  clearStageTimers();
  applyRunSaveToGameState(saved);
  resetMapTransientState();
  initMapSystemIfNeeded();
  if (saved.mapCore && typeof mapCore.restoreFromSerialized === 'function') {
    mapCore.restoreFromSerialized(saved.mapCore);
  }
  if (typeof saved.gameSeed === 'number') setGameSeed(saved.gameSeed);
  if (typeof saved.stageStartSeed === 'number') setStageStartSeed(saved.stageStartSeed);
  startGame();
  showMapScreen(true);
  renderMapScreen();
  scrollToMapActiveFloor(true);
  return true;
}

function acquireSkill(skill, onDone = null) {
  if (hasSkill(skill.id)) {
    showMessage(`スキル『${skill['スキル名']}』は既に所持しています（重複不可）`, true);
    onDone?.(false, null);
    return;
  }
  const skCopy = { ...skill };
  if (gameState.ownedSkills.length < MAX_SKILLS) {
    gameState.ownedSkills.push(skCopy);
    applySkillImmediateOnGain(skCopy);
    flashSkillHUD(skCopy.id);
    onDone?.(true, skCopy);
  } else {
    openSkillReplaceModal(skCopy, onDone);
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
  const count = gameState.handCards.length;
  if (!count) return;
  const availableWidth = max(CARD_WIDTH, frustumSize * (window.innerWidth / window.innerHeight) - 12.6);
  const idealSpacing = CARD_WIDTH + 0.38;
  const spacing = count > 1 && (count - 1) * idealSpacing + CARD_WIDTH > availableWidth ? max(2.0, (availableWidth - CARD_WIDTH) / (count - 1)) : idealSpacing;
  const startX = - ((count - 1) * spacing) / 2;
  gameState.handCards.forEach((c, i) => {
    const zOrder = count - 1 - i;
    c.userData.basePos.set(startX + i * spacing, -frustumSize / 2 + 2.35, zOrder * 0.35);
    c.userData.baseRenderOrder = zOrder * 10;
    c.renderOrder = c.userData.baseRenderOrder;
  });
}

function drawCard(logs = null) {
  if (gameState.drawPile.length === 0) {
    if (gameState.discardPile.length > 0) {
      gameState.drawPile = shuffleArray([...gameState.discardPile]);
      gameState.discardPile = [];
    } else {
      updateDeckUI();
      return null;
    }
  }
  const cardData = gameState.drawPile.pop();
  cardData.costDiscount = 0;
  if (hasSkill(49) && cardData['種類'] === '状態異常' && sRnd() < 0.5) {
    playDestroySound();
    flashSkillHUD(49);
    const destroyLogs = onCardDestroyed(cardData);
    if (logs) {
      logs.push(`【ファイアウォール】「${cardData['カード名']}」を破壊`);
      logs.push(...destroyLogs);
    }
    updateDeckUI();
    return null;
  }
  if (cardData.id === 105) {
    const moveTargets = gameState.handCards.filter(c => ['平行移動', '回転移動', '対称移動'].includes(c.userData['種類']));
    let erodeMsg = '🦠 【データ侵食】手札に移動カードがないため不発（データ侵食を破壊）';
    if (moveTargets.length > 0) {
      const targetMesh = moveTargets[M.floor(sRnd() * moveTargets.length)];
      const oldName = targetMesh.userData['カード名'];
      const oldId = targetMesh.userData.id;
      const movePool = CARD_MASTER.filter(m => ['平行移動', '回転移動', '対称移動'].includes(m['種類']) && m.id !== oldId);
      if (movePool.length > 0) {
        const picked = movePool[M.floor(sRnd() * movePool.length)];
        const entry = createDeckEntry(picked.id, true);
        const newInst = createCardInstance(picked.id, 'erode', entry);
        targetMesh.userData = {
          ...newInst,
          basePos: targetMesh.userData.basePos,
          baseRenderOrder: targetMesh.userData.baseRenderOrder,
          highlight: targetMesh.userData.highlight,
          innerGlow: targetMesh.userData.innerGlow,
          cardMat: targetMesh.userData.cardMat,
          isDrawing: targetMesh.userData.isDrawing,
          _lastRenderedEffCost: null,
          isTempGenerated: true,
        };
        refreshCardVisual(targetMesh);
        refreshAllHandCardVisuals();
        erodeMsg = `🦠 【データ侵食】「${oldName}」が「${newInst['カード名']}」に変化（データ侵食を破壊）`;
      }
    }
    playDestroySound();
    const destroyLogs = onCardDestroyed(cardData);
    if (logs) {
      logs.push(erodeMsg, ...destroyLogs);
    }
    updateDeckUI();
    return null;
  }
  if (cardData.id === 106) {
    if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
      gameState.currentEnergy = max(0, gameState.currentEnergy - 1);
      updateEnergyUI();
    }
    if (logs) logs.push('⚡ 【過負荷】ドロー時効果：エナジー-1');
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
  const el = $('turn-announcement');
  el.innerText = turnNum > maxTurns ? `Overtime ${turnNum}` : `Turn ${turnNum}`;
  el.classList.toggle('turn-warning', maxTurns - turnNum + 1 <= 3);
  $('turn-display').classList.toggle('turn-overtime', turnNum > maxTurns);
  el.classList.remove('hide');
  el.classList.add('show');
  scheduleStageTimer(() => {
    el.classList.remove('show');
    el.classList.add('hide');
  }, 1200);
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

function clearStageTimers() {
  gameState.stageGeneration++;
  clearAutoEndTurnTimer();
  gameState.stageTransitionTimers.forEach(id => clearTimeout(id));
  gameState.stageTransitionTimers = [];
  if (gameState.tutorialDrawTimer !== null) {
    clearInterval(gameState.tutorialDrawTimer);
    gameState.tutorialDrawTimer = null;
  }
  if (typeof gameState.animations !== 'undefined') gameState.animations.length = 0;
  clearAllTempEffects();
  if (typeof stopMoveBassSound === 'function') stopMoveBassSound();
  $('turn-announcement')?.classList.remove('show', 'hide');
  $('clear-text')?.classList.remove('show');
  $('gameover-text')?.classList.remove('show');
  document.body.classList.remove('shake', 'boss-spawn-shake', 'lite');
  $('overlay')?.classList.remove('boss-spawn-flash', 'lite');
  document.querySelector('#boss-hud .boss-spawn-card')?.classList.remove('boss-spawn-pulse');
  boardGroup.position.set(0, 0, 0);
  setDisp('clear-screen', 'none');
  setDisp('gameover-screen', 'none');
}

function checkAutoEndOrUrgentPass(baseMsg = '') {
  clearAutoEndTurnTimer();
  const passBtn = $('pass-btn');
  const isUrgentCondition = !gameState.isTutorialMode && gameState.currentPhase === PHASE.MAIN && !debugState.infiniteEnergy && gameState.currentEnergy <= 0 && !canPlayAnyHandCard();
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
      if (!gameState.isTutorialMode && gameState.currentPhase === PHASE.MAIN && !debugState.infiniteEnergy && gameState.currentEnergy <= 0 && !canPlayAnyHandCard() && !canUndoNow()) {
        triggerTurnEnd(true);
      }
    }, 700);
  }
  return true;
}

async function runStageClearSequence() {
  const gen = gameState.stageGeneration;
  gameState.currentPhase = PHASE.ANIMATING;
  if ($('pass-btn')) $('pass-btn').disabled = true;
  updateMulliganUI();
  updateUndoUI();
  if (!gameState.isTutorialMode && !gameState.isBossStage) {
    showMessage('💥 防壁突破！セキュリティ座標平面を破壊！');
    const playShatter = viewHooks?.playBoardShatterEffect || playBoardShatterEffect;
    await playShatter();
    if (gen !== gameState.stageGeneration) return;
  }
  showStageClear();
}

function showStageClear() {
  clearStageTimers();
  closeAllOverlays();
  gameState.currentPhase = PHASE.CLEARED;
  updateMulliganUI();
  playStageClearFanfare();
  const { earnedCredits, clearHealData, bonusLogs, isHardNode } = calculateStageClearRewards();
  setDisp('clear-screen', 'flex');
  $('clear-text').classList.add('show');
  for (let i = 0; i < 3; i++) scheduleStageTimer(() => spawnParticles(V3((rnd() - 0.5) * 10, 5, (rnd() - 0.5) * 10), 0xf1c40f, 600, 1.2, 1.0), i * 300);
  scheduleStageTimer(() => {
    if (gameState.currentPhase !== PHASE.CLEARED) return;
    $('clear-text').classList.remove('show');
    scheduleStageTimer(() => {
      if (gameState.currentPhase !== PHASE.CLEARED) return;
      setDisp('clear-screen', 'none');
      if (gameState.isTutorialMode) {
        gameState.tutorialStep++;
        setupTutorialStep();
      } else if (gameState.isBossStage) {
        playSE('last_node_clear');
        showToast('ラストボス撃破！ゲームクリアおめでとうございます！', () => {
          gameState.isBossStage = false;
          updateBossHUD();
          returnToTitle();
          gameState.currentStageIdx = 0;
        });
      } else if (!gameState.isTutorialMode && gameState.currentMapNodeId) {
        const rewards = [];
        if (clearHealData) {
          const { remTurns, baseHeal } = clearHealData;
          const getCurrentPlannedHeal = () => baseHeal + countSkill(12);
          rewards.push({
            icon: '❤️',
            getLabel: () => `HP回復 +${getCurrentPlannedHeal()}`,
            getDesc: () => hasSkill(58) ? `残り${remTurns}ターンボーナスでHP回復（最大HP超過分×10のクレジット獲得）` : `残り${remTurns}ターンボーナスでHPを回復する`,
            color: '#00ff88',
            claimed: false,
            action: markClaimed => {
              const currentTotalHeal = getCurrentPlannedHeal();
              const missingHP = max(0, gameState.maxHP - gameState.currentHP);
              const overflowHeal = max(0, currentTotalHeal - missingHP);
              healHP(baseHeal, false);
              if (hasSkill(58) && overflowHeal > 0) {
                const bonusCredit = overflowHeal * 10 * countSkill(58);
                gameState.playerCredits += bonusCredit;
                updateCreditsUI();
                flashSkillHUD(58);
              }
              markClaimed();
            }
          });
        }
        if (earnedCredits > 0) {
          rewards.push({
            icon: '🪙',
            label: `クレジット +${earnedCredits}`,
            desc: 'クリックしてクレジットを受け取る',
            color: '#ffd166',
            claimed: false,
            action: markClaimed => {
              gameState.playerCredits += earnedCredits;
              updateCreditsUI();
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
              icon: '✨',
              label: 'スキル報酬（3択から1つ獲得）',
              desc: '別画面を開いてランダムな3つのスキルから選択',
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
        const cardRewardCount = hasSkill(57) ? 2 : 1;
        if (hasSkill(57)) flashSkillHUD(57);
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
            icon: '🃏',
            label: `カード報酬${suffix}（3択から1枚獲得）`,
            desc: '別画面を開いてデッキに加えるカードを選択',
            color: '#38bdf8',
            claimed: false,
            commitRarityRate: commitCardRate,
            action: markClaimed => {
              openCardSelectModal({
                title: `🃏 カード報酬${suffix} - デッキに1枚追加`,
                sub: 'デッキに加えるカードを1枚選んでください（スキップでリストへ戻ります）',
                items: preRolledCards.map((c, idx) => ({ cardData: c, ref: idx })),
                isRewardMode: true,
                onCancel: () => {},
                onSelect: (_, chosenCard) => {
                  gameState.persistentDeck.push(createDeckEntry(chosenCard.id, false));
                  commitCardRate();
                  markClaimed();
                }
              });
            }
          });
        }
        if (hasSkill(55) && gameState.persistentDeck.length > 0) {
          flashSkillHUD(55);
          rewards.push({
            icon: '🧹',
            label: '【メモリリリース】カード1枚削除',
            desc: '別画面を開いてデッキから不要なカードを1枚削除',
            color: '#c084fc',
            claimed: false,
            action: markClaimed => {
              openDeckCardRemoveModal({
                title: '🧹 メモリリリース - デッキからカードを1枚削除',
                sub: 'デッキから永続的に削除するカードを1枚選んでください（キャンセルでリストへ戻ります）',
                onRemoved: cardData => {
                  showMessage(`【メモリリリース】「${cardData['カード名']}」をデッキから削除しました`);
                  markClaimed();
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
    }, 800);
  }, 3000);
}

function showGameOver() {
  if (gameState.isMapMode && !gameState.isTutorialMode) finalizeRunAndRecordResult(false);
  clearStageTimers();
  closeAllOverlays();
  gameState.currentPhase = PHASE.CLEARED;
  updateMulliganUI();
  playGameOverSound();
  document.body.classList.add('shake');
  scheduleStageTimer(() => document.body.classList.remove('shake'), 600);
  setDisp('gameover-screen', 'flex');
  $('gameover-text').classList.add('show');
  for (let i = 0; i < 8; i++) scheduleStageTimer(() => spawnParticles(V3((rnd() - 0.5) * 25, 12, (rnd() - 0.5) * 15), 0xff4757, 150, 1.0, 0.6), i * 200);
  scheduleStageTimer(() => {
    $('gameover-text').classList.remove('show');
    scheduleStageTimer(() => {
      setDisp('gameover-screen', 'none');
      if (!gameState.isTutorialMode && gameState.currentMapNodeId) {
        showToast('HPが0になりました。タイトル画面へ戻ります。', () => {
          returnToTitle();
        });
      } else {
        showMessage('HPが0になりました。左上のメニューからリトライしてください', true);
      }
    }, 1000);
  }, 3500);
}

// --- デバッグパネル ---
const debugToggleBtn = $('debug-toggle-btn'), debugPanel = $('debug-panel'), debugBadge = $('debug-status-badge');
const dbgEnergyChk = $('dbg-energy'), dbgUndoChk = $('dbg-undo'), dbgMulliganChk = $('dbg-mulligan'), dbgCreditsChk = $('dbg-credits');
function populateGroupedSelect(sel, items, groups, getGroupKey, getGroupLabel, getOptionText) {
  sel.innerHTML = '';
  groups.forEach(g => {
    const group = document.createElement('optgroup');
    group.label = `── ${getGroupLabel(g)} ──`;
    items.filter(it => getGroupKey(it) === g).forEach(it => {
      const opt = document.createElement('option');
      opt.value = it.id;
      opt.textContent = getOptionText(it);
      group.appendChild(opt);
    });
    sel.appendChild(group);
  });
}

populateGroupedSelect($('dbg-card-select'), CARD_MASTER, ['平行移動', '回転移動', '対称移動', '特殊', '状態異常'], c => c['種類'], k => k, c => `No.${c.id} ${c['カード名']} (コスト:${c['コスト'] === '全エナジー' ? '全' : c['コスト']})`);
populateGroupedSelect($('dbg-skill-select'), SKILL_MASTER, ['common', 'strange', 'rare'], s => s['レアリティ'], r => r.toUpperCase(), s => `No.${s.id} ${s['スキル名']}`);

function syncDebugState() {
  debugState.infiniteEnergy = dbgEnergyChk.checked;
  debugState.infiniteUndo = dbgUndoChk.checked;
  debugState.infiniteMulligan = dbgMulliganChk.checked;
  debugState.infiniteCredits = dbgCreditsChk.checked;
  const anyOn = debugState.infiniteEnergy || debugState.infiniteUndo || debugState.infiniteMulligan || debugState.infiniteCredits;
  debugToggleBtn.classList.toggle('active', anyOn);
  debugBadge.innerText = anyOn ? 'ON' : 'OFF';
  updateEnergyUI();
  updateUndoUI();
  updateMulliganUI();
  updateCreditsUI();
  refreshAllHandCardVisuals();
  if (gameState.activeShopState && $('shop-screen')?.style.display === 'flex') renderShopScreen();
  if (gameState.currentPhase === PHASE.MAIN) {
    checkAutoEndOrUrgentPass('移動カードを選択してください');
  }
}

function updateDebugDropRateUI() {
  const skEl = $('dbg-skill-rare-rate'), skDet = $('dbg-skill-rate-detail');
  const cdEl = $('dbg-card-rare-rate'), cdDet = $('dbg-card-rate-detail');
  if (!skEl || !cdEl) return;
  const skCommon = Math.max(0, 70 - gameState.skillRareDropRate);
  const cdCommon = Math.max(0, 70 - gameState.cardRareDropRate);
  skEl.innerText = `${gameState.skillRareDropRate}%`;
  skDet.innerText = `(C:${skCommon}% / S:30%)`;
  cdEl.innerText = `${gameState.cardRareDropRate}%`;
  cdDet.innerText = `(C:${cdCommon}% / S:30%)`;
}

debugToggleBtn.onclick = () => {
  playSelectSound();
  debugPanel.classList.toggle('open');
  if (debugPanel.classList.contains('open')) updateDebugDropRateUI();
};
dbgEnergyChk.onchange = dbgUndoChk.onchange = dbgMulliganChk.onchange = dbgCreditsChk.onchange = () => {
  playSelectSound();
  syncDebugState();
};
$('dbg-all-on').onclick = () => {
  playSelectSound();
  dbgEnergyChk.checked = dbgUndoChk.checked = dbgMulliganChk.checked = dbgCreditsChk.checked = true;
  syncDebugState();
};
$('dbg-all-off').onclick = () => {
  playSelectSound();
  dbgEnergyChk.checked = dbgUndoChk.checked = dbgMulliganChk.checked = dbgCreditsChk.checked = false;
  syncDebugState();
};
const syncShopIfOpen = () => {
  if (gameState.activeShopState && $('shop-screen')?.style.display === 'flex') renderShopScreen();
};
$('dbg-add-skill-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) {
    showMessage('ゲーム開始後にスキルを追加できます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  const skillId = parseInt($('dbg-skill-select').value, 10);
  const skill = SKILL_MASTER.find(s => s.id === skillId);
  if (!skill) return;
  playSelectSound();
  acquireSkill(skill, acquired => {
    if (acquired) {
      refreshAllHandCardVisuals();
      syncShopIfOpen();
      showMessage(`【DEBUG】スキル『${skill['スキル名']}』を取得しました`);
    }
  });
};
$('dbg-skill-draft-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) {
    showMessage('ゲーム開始後にテストできます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  playSelectSound();
  openSkillDraftModal({
    title: '🎲 【DEBUG】スキル3択テスト',
    sub: '獲得するスキルを1つ選んでください（スキップ可）',
    onComplete: sk => {
      if (sk) {
        refreshAllHandCardVisuals();
        syncShopIfOpen();
        showMessage(`【DEBUG】スキル『${sk['スキル名']}』を取得しました`);
      }
    }
  });
};
$('dbg-remove-skill-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  playSelectSound();
  openSkillRemoveModal(() => {
    refreshAllHandCardVisuals();
    syncShopIfOpen();
  });
};
$('dbg-add-card-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) {
    showMessage('ゲーム開始後にカードを追加できます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  const cardId = parseInt($('dbg-card-select').value, 10);
  const cardData = createCardInstance(cardId, 'dbg');
  playSelectSound();
  const added = addCardToHandWithCap(cardData);
  if (added) {
    showMessage(`【DEBUG】手札に「${cardData['カード名']}」を追加しました`);
  } else {
    showMessage(`【DEBUG】手札上限(${MAX_HAND_IN_TURN}枚)のため「${cardData['カード名']}」は捨て札へ送られました`, true);
  }
};
$('dbg-heal-hp-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) return;
  gameState.currentHP = gameState.maxHP;
  updateHPUI('heal');
  playHealSound();
  showMessage(`【DEBUG】HPを全回復しました (${gameState.currentHP} / ${gameState.maxHP})`);
};
$('dbg-force-clear-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE || gameState.isMapMode) {
    showMessage('バトル中に実行できます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  playSelectSound();
  resetTargetingUI();
  gameState.panelMeshes.forEach(p => {
    p.visible = false;
  });
  gameState.holeMeshes.forEach(h => {
    h.visible = false;
  });
  showMessage('【DEBUG】ステージを強制クリアしました');
  void runStageClearSequence();
};
$('dbg-last-node-btn').onclick = () => {
  playSelectSound();
  startLastNodeBattle();
};

// --- 画面遷移・タイトル・メニューボタン ---
$('btn-single').onclick = () => {
  playSonarSound();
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
  // 新規ラン開始：イベント・ステージ履歴の状態をリセット
  gameState.seenEventIds = [];
  gameState.seenStageIds = [];
  gameState.activeEventState = null;
  setStageStartSeed(Date.now());
  gameState.maxUndoCount = 3;
  gameState.totalUndoCount = 3;
  gameState.stageStartMaxUndoCount = 3;
  gameState.stageStartUndoCount = 3;
  gameState.totalMulliganCount = 3;
  gameState.stageStartMulliganCount = 3;
  gameState.maxHP = 10;
  gameState.currentHP = 10;
  gameState.stageStartHP = 10;
  gameState.playerCredits = 50;
  gameState.stageStartCredits = 50;
  gameState.skillRareDropRate = 0;
  gameState.cardRareDropRate = 0;
  updateDebugDropRateUI();
  gameState.ownedSkills = [];
  gameState.stageStartSkills = [];
  gameState.destroyCounter = 0;
  gameState.stageStartDestroyCounter = 0;
  gameState.persistentDeck = buildInitialDeck();
  gameState.stageStartDeck = cloneDeck(gameState.persistentDeck);
  gameState.undoStack = [];
  gameState.hasUsedUndoInStage = false;
  gameState.hasUsedCardInStage = false;
  resetStageSkillFlags();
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
  gameState.currentEnergy = getEffectiveMaxEnergy();
  gameState.lastRenderedEnergy = null;
  updateEnergyUI();
  updateHPUI();
  updateCreditsUI();
  updateSkillHUD();
  updateUndoUI();
  updateMulliganUI();
  startGame();
  initMapSystemIfNeeded();
  mapCore.generate(getGameSeed());
  showMapScreen(true);
  renderMapScreen();
  openSkillDraftModal({
    title: '✨ 初期スキル選択',
    sub: '冒険の開始にあたり、ランダムな3つのスキルから1つ選んで取得できます（スキップ可）',
    tempRareBonus: 0,
    advanceRate: false,
    onComplete: () => {
      gameState.stageStartSkills = gameState.ownedSkills.map(s => ({ ...s }));
      gameState.stageStartMaxUndoCount = gameState.maxUndoCount;
      gameState.stageStartUndoCount = gameState.totalUndoCount;
      gameState.stageStartMulliganCount = gameState.totalMulliganCount;
      gameState.stageStartHP = gameState.currentHP;
      updateSkillHUD();
      openCardRewardSequence(1, () => {
        gameState.stageStartDeck = cloneDeck(gameState.persistentDeck);
        updateDeckUI();
        persistCurrentRunSnapshot();
        renderMapScreen();
        scrollToMapActiveFloor(true);
      }, { tempRareBonus: 0, advanceRate: false });
    }
  });
};
$('btn-tutorial').onclick = () => {
  playSonarSound();
  gameState.gameMode = 'tutorial';
  gameState.isTutorialMode = true;
  gameState.isMapMode = false;
  gameState.currentMapNodeId = null;
  startGame();
  startTutorial();
};
$('btn-vs').onclick = () => {
  playSelectSound();
  showToast('対戦モードは現在工事中です！今後のアップデートをお待ちください。');
};
const confirmQuitModal = $('confirm-quit-modal');
$('quit-btn').onclick = () => {
  playSelectSound();
  closeSystemMenu();
  confirmQuitModal.style.display = 'flex';
};
$('confirm-quit-cancel').onclick = () => {
  playSelectSound();
  confirmQuitModal.style.display = 'none';
};
$('confirm-quit-ok').onclick = () => {
  playSelectSound();
  confirmQuitModal.style.display = 'none';
  returnToTitle();
};
$('tut-quit-btn').onclick = () => {
  playSelectSound();
  closeSystemMenu();
  returnToTitle();
};
$('tut-retry-btn').onclick = () => {
  playSelectSound();
  if (gameState.isTutorialMode) setupTutorialStep();
};
$('retry-btn').onclick = () => {
  playSelectSound();
  closeSystemMenu();
  if (gameState.isTutorialMode) {
    startTutorial();
  } else {
    loadStage(gameState.currentStageIdx, true);
  }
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
    if (!debugState.infiniteMulligan) gameState.totalMulliganCount--;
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

function returnToTitle() {
  gameState.isBossStage = false;
  gameState.isMapMode = false;
  gameState.currentMapNodeId = null;
  gameState.mapPendingNodeId = null;
  gameState.isReturningToMap = false;
  gameState.currentMapNodeType = 'normal';
  gameState.lastNormalStageIdx = -1;
  gameState.lastHardStageIdx = -1;
  gameState.stageStartBossRules = [];
  gameState.activeShopState = null;
  gameState.activeRestState = null;
  setDisp('shop-screen', 'none');
  setDisp('rest-screen', 'none');
  setDisp('event-screen', 'none');
  setDisp('map-screen', 'none');
  updateBossHUD();
  clearStageTimers();
  clearBoardMeshes();
  clearHandCards();
  closeAllOverlays();
  resetTargetingUI();
  gameState.currentPhase = PHASE.TITLE;
  updateMulliganUI();
  setDisp('ui-layer', 'none');
  setDisp('title-screen', 'flex');
  setDisp('tutorial-dialog', 'none');
  setupTitleBackdrop();
}

function formatStageHeaderLabel(stage) {
  if (gameState.isTutorialMode) return '🔰 チュートリアル';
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
      case 'rule_22': specs.push([1, 1]); break;
      case 'rule_23': specs.push([1, 1], [1, 1]); break;
      case 'rule_24': specs.push([1, 1], [1, 1], [1, 1]); break;
      case 'rule_25': specs.push(sRnd() < 0.5 ? [1, 4] : [4, 1]); break;
      case 'rule_26': specs.push(sRnd() < 0.5 ? [1, 4] : [4, 1], sRnd() < 0.5 ? [1, 4] : [4, 1]); break;
      case 'rule_27': specs.push([3, 3]); break;
      case 'rule_28': specs.push([3, 3], sRnd() < 0.5 ? [1, 4] : [4, 1]); break;
      default: break;
    }
  }
  const placedPolys = [];
  for (const [w, h] of specs) {
    let placed = false;
    for (let attempt = 0; attempt < 80; attempt++) {
      const x = -8 + M.floor(sRnd() * (17 - w));
      const z = -8 + M.floor(sRnd() * (17 - h));
      const poly = [
        new THREE.Vector2(x, z),
        new THREE.Vector2(x + w, z),
        new THREE.Vector2(x + w, z + h),
        new THREE.Vector2(x, z + h),
      ];
      if (placedPolys.some(p => polygonsIntersect(poly, p))) continue;
      placedPolys.push(poly);
      gameState.activeObstacleSpecs.push({ w, h, x, z });
      createObstacleFieldMesh(w, h, x, z);
      placed = true;
      break;
    }
    if (!placed) {
      console.warn('妨害フィールドの配置領域を確保できませんでした:', w, h);
    }
  }
}

// --- ステージ読込・チュートリアル ---
function loadStage(stageIdx, isRetry = false) {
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
    finalizeRunAndRecordResult(true);
    if (!isRetry && (!Array.isArray(gameState.bossActiveRules) || gameState.bossActiveRules.length === 0)) {
      gameState.bossActiveRules = pickBossSpecialRules(undefined, 'boss');
    }
    stage = getCurrentStageData();
    gameState.bossMaxHP = stage.bossMaxHP || 10;
    gameState.bossCurrentHP = gameState.bossMaxHP;
    gameState.bossSpawnCountdown = stage.spawnIntervalTurns || 3;
  } else if (gameState.currentMapNodeType === 'hard') {
    if (!isRetry) {
      gameState.bossActiveRules = pickBossSpecialRules(undefined, 'hard');
    }
  } else if (!isRetry) {
    gameState.bossActiveRules = [];
  }
  $('stage-display').innerText = formatStageHeaderLabel(stage);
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
  resetStageSkillFlags();
  const startLogs = [];
  if (hasSkill(11)) {
    const healed = healHP(countSkill(11), true);
    flashSkillHUD(11);
    if (healed > 0) startLogs.push(`【クイックリペア】HP+${healed}`);
  }
  updateTurnUI();
  updateHPUI();
  updateCreditsUI();
  updateSkillHUD();
  gameState.currentEnergy = getEffectiveMaxEnergy();
  if (hasSkill(60) && gameState.currentHP === 1) {
    gameState.currentEnergy += countSkill(60);
    flashSkillHUD(60);
    startLogs.push('【デッドライン】エナジー+1');
  }
  gameState.lastRenderedEnergy = null;
  updateEnergyUI();
  gameState.undoStack = [];
  updateUndoUI();
  updateMulliganUI();

  if (gameState.bossActiveRules.length > 0) {
    spawnBossObstacles(gameState.bossActiveRules);
  }
  const activeShapeSpecs = gameState.isBossStage ? (stage.initialShapes || []) : (stage.shapes || []);
  if (activeShapeSpecs.length > 0) {
    const placements = solveStagePlacements(activeShapeSpecs, {
      rng: sRnd,
      existingPanels: gameState.panelMeshes,
      existingHoles: gameState.holeMeshes,
      obstacles: gameState.obstacleMeshes,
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
  initDeck();
  clearHandCards();
  gameState.currentPhase = PHASE.MAIN;
  const initialDrawCount = getTurnStartDrawCount(1, startLogs);
  for (let i = 0; i < initialDrawCount; i++) drawCard(startLogs);
  applyTurn1StockSkills(startLogs);
  if (!gameState.isBossStage && gameState.currentMapNodeType === 'hard' && gameState.bossActiveRules.length > 0) {
    const names = gameState.bossActiveRules.map(r => r['ルール名'] || r.name).join('・');
    startLogs.unshift(`⚠️ 特殊条件【${names}】発動`);
  }
  applyStageStartRuleAndSkillInjections(startLogs);
  refreshAllHandCardVisuals();
  updateCardPositions();
  checkBackupPowerTrigger(startLogs);
  if (checkDeckOutDefeat()) return;
  updateMulliganUI();
  announceTurn(1);
  showMessage(startLogs.length ? `${startLogs.join(' / ')} / 移動カードを選択してください` : '移動カードを選択してください');
}

function startTutorial() {
  gameState.isMapMode = false;
  setDisp('map-screen', 'none');
  setBattleHudVisible(true);
  clearStageTimers();
  gameState.isTutorialMode = true;
  gameState.tutorialStep = 1;
  gameState.currentEnergy = 99;
  gameState.lastRenderedEnergy = null;
  updateEnergyUI();
  gameState.hasUsedUndoInStage = false;
  gameState.hasUsedCardInStage = false;
  gameState.ownedSkills = [];
  $('stage-display').innerText = '🔰 チュートリアル';
  gameState.currentTurn = 1;
  updateTurnUI();
  setDisp('hp-display', 'none');
  setDisp('credit-display', 'none');
  gameState.isBossStage = false;
  updateBossHUD();
  setDisp('skill-hud', 'none');
  setDisp('side-buttons', 'none');
  setDisp('tutorial-dialog', 'flex');
  setDisp('pass-btn', 'flex');
  setDisp('tut-retry-btn', 'block');
  $('pass-btn').disabled = false;
  $('tut-quit-btn').innerText = 'タイトルへ戻る';
  Object.assign($('tut-quit-btn').style, { background: 'linear-gradient(45deg, #d63031, #e84393)', color: '#fff' });
  gameState.persistentDeck = buildInitialDeck();
  initDeck();
  setupTutorialStep();
}

function generateTutorialStage(step) {
  clearBoardMeshes();
  const posP = step === 1 ? { x: -2, z: 2 } : step === 2 ? { x: 0, z: -2 } : { x: -6, z: -1 };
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

function setupTutorialStep() {
  clearStageTimers();
  clearHandCards();
  resetTargetingUI();
  $('pass-btn').disabled = false;
  const titleEl = $('tutorial-title'), textEl = $('tutorial-text'), stepEl = $('tutorial-step-indicator');
  if (gameState.tutorialStep >= 1 && gameState.tutorialStep <= 3) {
    generateTutorialStage(gameState.tutorialStep);
    setDisp('action-ui', 'none');
  }
  const steps = {
    1: [
      '🔰 STEP 1: 平行移動してみよう',
      '手札の<b>【平行移動(距離:5)】</b>カードを使って図形を動かしてみましょう。<br><br>1. カードをクリックして選択<br>2. 図形の<b>頂点（光る点）</b>をドラッグ<br>3. マンハッタン距離（縦横の移動マスの合計）が「5」になるように緑の枠に重ねて確定します。',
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
      '🔰 STEP 2: 回転移動してみよう',
      '次は<b>【回転移動(90°)】</b>カードを使います。<br><br>1. カードを選択<br>2. 盤面の<b>格子点（線の交点）</b>をクリックして回転の中心を決めます。<br>3. 「時計回り」か「反時計回り」を選んで緑の枠に重ねます。',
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
      '🔰 STEP 3: 対称移動してみよう',
      '<b>【対称移動(|)】</b>カードを使います。<br>対称軸（縦線 | ）を基準に図形を裏返します。<br><br>1. カードを選択<br>2. 盤面の<b>格子点</b>をクリックし、対称軸が通る場所を決めます。<br>3. 確定ボタンを押して緑の枠に重ねましょう。',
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
    if (gameState.tutorialStep === 1) {
      card.distMode = 'exact';
      card.limit = 5;
      card.dirMode = 'any';
    }
    titleEl.innerText = t;
    textEl.innerHTML = html;
    stepEl.innerText = `Step ${gameState.tutorialStep} / 4`;
    createCardMesh(card);
    gameState.currentPhase = PHASE.MAIN;
    showMessage('カードを選択してください');
  } else if (gameState.tutorialStep === 4) {
    clearBoardMeshes();
    initDeck();
    titleEl.innerText = '🔰 STEP 4: ゲームの基本ルール';
    textEl.innerHTML = formatEffectHtml('最後に、基本ルールの説明です。<br><br><ul><li>道中で獲得できる<b>スキル（最大4個）</b>は画面左上に表示され、パッシブ効果を発揮します。</li><li>手札は最初に<b>5枚</b>配られ、ターン開始時に1枚引きます。</li><li>カード使用には左下の<b>エナジー</b>を消費します。</li><li>画面上部の<b>山札・捨て札アイコン</b>をクリックすると中身を確認できます。</li><li>特殊な効果として<b>【貫通】【回復】【補充】【連携】【破壊】</b>などを持つカードもあります。</li></ul><br>以上でチュートリアルは終了です！右上のボタンを押してタイトルへ戻りましょう。');
    stepEl.innerText = 'Step 4 / 4';
    setDisp('tut-retry-btn', 'none');
    $('tut-quit-btn').innerText = 'チュートリアルを終了する';
    Object.assign($('tut-quit-btn').style, { background: 'linear-gradient(45deg, #00d2d3, #0984e3)', color: '#fff' });
    gameState.currentPhase = PHASE.CLEARED;
    showMessage('ルールを確認したらチュートリアルを終了してください', false);
    let drawCount = 0;
    gameState.tutorialDrawTimer = setInterval(() => {
      if (!gameState.isTutorialMode || gameState.currentPhase === PHASE.TITLE) {
        clearInterval(gameState.tutorialDrawTimer);
        gameState.tutorialDrawTimer = null;
        return;
      }
      drawCard();
      updateCardPositions();
      if (++drawCount >= 5) {
        clearInterval(gameState.tutorialDrawTimer);
        gameState.tutorialDrawTimer = null;
      }
    }, 250);
  }
  updateCardPositions();
}

// --- UNDO・デッキ切れ・ゴール判定 ---
function checkDeckOutDefeat() {
  if (gameState.isTutorialMode || gameState.currentPhase === PHASE.CLEARED || gameState.currentPhase === PHASE.TITLE) return false;
  const hasObjectiveRemaining = gameState.isBossStage ? gameState.bossCurrentHP > 0 : gameState.panelMeshes.some(p => p.visible);
  if (!hasObjectiveRemaining) return false;
  if (gameState.drawPile.length === 0 && gameState.handCards.length === 0 && gameState.discardPile.length === 0) {
    showMessage('山札・手札・捨て札がすべて0枚になり、行動不能になりました！', true);
    scheduleStageTimer(() => {
      if (gameState.currentPhase !== PHASE.CLEARED && gameState.currentPhase !== PHASE.TITLE) showGameOver();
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

$('undo-btn').onclick = () => {
  if ((!debugState.infiniteUndo && gameState.totalUndoCount <= 0) || !gameState.undoStack.length || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  playSelectSound();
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
  syncObstaclesFromSpecs(gameState.activeObstacleSpecs);
  if (s.turn !== undefined) gameState.currentTurn = s.turn;
  if (!debugState.infiniteUndo) gameState.totalUndoCount--;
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

function processHoleIn(usedCardData = null, onAllVanished = null) {
  let newHoleIn = false,
  allCleared = true,
  remainingCount = 0,
  healedByCard = 0,
  bossDamageDealt = 0;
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
      if (usedCardData?.hasHeal || gameState.selectedCard?.userData?.hasHeal) {
        healedByCard += healHP(5, true);
      }
      if (gameState.isBossStage) {
        gameState.bossGoalsThisTurn++;
        gameState.bossNoGoalStreak = 0;
        const dmg = gameState.bossGoalsThisTurn === 1 ? 1 : gameState.bossGoalsThisTurn === 2 ? 3 : 2;
        gameState.bossCurrentHP = max(0, gameState.bossCurrentHP - dmg);
        bossDamageDealt += dmg;
        matchedPairs.push({ pMesh, matchedHole, comboCount: gameState.bossGoalsThisTurn, comboDamage: dmg });
      } else {
        matchedPairs.push({ pMesh, matchedHole, comboCount: 0, comboDamage: 0 });
      }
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
  if (matchedPairs.length > 0) {
    let finishedCount = 0;
    matchedPairs.forEach(({ pMesh, matchedHole, comboCount, comboDamage }) => {
      playHoleInAnimation(pMesh, matchedHole, () => {
        if (++finishedCount >= matchedPairs.length) {
          const spawnedImm = needImmediateRefill ? spawnBossPanelAndHolePair() : null;
          if (spawnedImm) {
            if (gameState.bossSpawnCountdown <= 0) {
              gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 3;
            }
            updateBossHUD();
            (viewHooks?.playBossSpawnEffect || playBossSpawnEffect)(spawnedImm.positions);
            showMessage('👹 全パネル消滅により新たなパネルとホールが補充されました！');
          } else {
            const spawnedCd = needCountdownRefill ? spawnBossPanelAndHolePair() : null;
            if (spawnedCd) {
              gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 3;
              updateBossHUD();
              (viewHooks?.playBossSpawnEffect || playBossSpawnEffect)(spawnedCd.positions);
              showMessage('👹 盤面が空いたため待機中のパネルとホールが出現しました！');
            }
          }
          onAllVanished?.();
        }
      }, { comboCount, comboDamage });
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
    bossDamageDealt
  };
}

// --- カード使用・対象選択・確定ロジック ---
function onCardActionCompleted(usedCardData = null, extraLogs = []) {
  let holeAnimFinished = false;
  let clearScheduled = false;
  let res = null;
  const triggerClearWithWait = () => {
    if (clearScheduled) return;
    clearScheduled = true;
    const waitMs = (!gameState.isTutorialMode && !gameState.isBossStage) ? 180 : 550;
    scheduleStageTimer(() => {
      void runStageClearSequence();
    }, waitMs);
  };
  res = processHoleIn(usedCardData, () => {
    holeAnimFinished = true;
    if (res?.allCleared) {
      triggerClearWithWait();
    }
  });
  const logs = [...extraLogs];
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
    triggerRampageEffect(usedCardData, logs);
    applyPostCardPlayStageRules(logs);
  }
  checkBackupPowerTrigger(logs);
  if (res.allCleared) {
    gameState.currentPhase = PHASE.ANIMATING;
    updateMulliganUI();
    if (holeAnimFinished) triggerClearWithWait();
    return;
  } else if (checkDeckOutDefeat()) {
    return;
  } else {
    let prefix = '';
    if (res.newHoleIn) {
      if (gameState.isBossStage && res.bossDamageDealt > 0) {
        const comboNote = gameState.bossGoalsThisTurn >= 2 ? `（同ターン${gameState.bossGoalsThisTurn}枚目コンボ！）` : '';
        prefix = `ナイスイン！ボスに${res.bossDamageDealt}ダメージ！${comboNote}`;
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
    if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
      gameState.currentEnergy += 1;
      updateEnergyUI();
    }
    logs.push('エナジーを1増やしました');
  } else if (id === 56) {
    gameState.totalUndoCount += 1;
    updateUndoUI();
    logs.push('UNDOを1回復しました');
  } else if (id === 61) {
    const healed = healHP(3);
    logs.push(healed > 0 ? `HPを${healed}回復しました` : 'HPはすでに満タンです');
  } else if (id === 57 || id === 58 || id === 59 || id === 62) {
    const filterKind = id === 57 ? '平行移動' : id === 58 ? '回転移動' : id === 59 ? '対称移動' : null;
    const pool = CARD_MASTER.filter(c => c['種類'] !== '状態異常' && (!filterKind || c['種類'] === filterKind));
    const addedNames = [];
    for (let i = 0; i < 3; i++) {
      const pick = pool[M.floor(sRnd() * pool.length)];
      const inst = createCardInstance(pick.id, `box_${i}`);
      inst.isTempGenerated = true;
      addCardToHandWithCap(inst);
      addedNames.push(pick['カード名']);
    }
    logs.push(`${addedNames.join('・')} を手札に加えました`);
  } else if (id === 63) {
    if (ctxOverride?.noTargetFizzle || !gameState.discardPile.length) {
      logs.push('【ゴミ漁り】対象不在のため効果不発');
    } else if (ctxOverride?.pileIndex !== undefined) {
      const [picked] = gameState.discardPile.splice(ctxOverride.pileIndex, 1);
      picked.costDiscount = 0;
      const added = addCardToHandWithCap(picked);
      updateDeckUI();
      logs.push(added ? `捨て札から「${picked['カード名']}」を手札に加えました` : `手札上限のため「${picked['カード名']}」は捨て札へ送られました`);
    }
  } else if (id === 64) {
    if (ctxOverride?.noTargetFizzle || !gameState.drawPile.length) {
      logs.push('【予言】対象不在のため効果不発');
    } else if (ctxOverride?.pileIndex !== undefined) {
      const [picked] = gameState.drawPile.splice(ctxOverride.pileIndex, 1);
      picked.costDiscount = 0;
      const added = addCardToHandWithCap(picked);
      updateDeckUI();
      logs.push(added ? `山札から「${picked['カード名']}」を手札に加えました` : `手札上限のため「${picked['カード名']}」は捨て札へ送られました`);
    }
  } else if (id === 65) {
    if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
      gameState.currentEnergy += 2;
      updateEnergyUI();
    }
    logs.push('エナジーを2増やしました');
  } else if (id === 67) {
    for (let i = 0; i < 4; i++) if (drawCard(logs)) drawnCount++;
    logs.push(`カードを${drawnCount}枚引きました`);
  } else if (id === 104) {
    if (!gameState.isTutorialMode) {
      damageHP(2);
      logs.push('【熱暴走】2ダメージを受けました');
    }
  } else if (u['種類'] === '状態異常') {
    logs.push(`状態異常「${u['カード名']}」を解除しました`);
  }
  finalizeSpecialOrStatusExecution(usedCard, u, { preLogs: logs, preCommittedSnapshot: cardSnapshot });
}

function commitCardPlayState(usedCard, u, logs) {
  saveUndoState();
  if (!gameState.isTutorialMode) {
    gameState.hasUsedCardInStage = true;
    updateMulliganUI();
  }
  const cardSnapshot = extractCardData(u);
  const isZeroCost = isZeroCostSkillActiveFor(u);
  const effCost = getEffectiveCost(u);
  const baseCost = u.baseCost !== undefined ? u.baseCost : (parseInt(u['コスト'], 10) || 0);
  const penalty = u.id !== 102 ? getInefficiencyCount() : 0;
  const effCostWithoutSwing = isZeroCost ? 0 : max(0, baseCost - (u.costDiscount || 0) + penalty);
  let actualSpent = 0;
  if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
    actualSpent = min(gameState.currentEnergy, effCost);
    gameState.currentEnergy = max(0, gameState.currentEnergy - effCost);
  }
  updateEnergyUI();
  const idx = gameState.handCards.indexOf(usedCard);
  if (idx >= 0) gameState.handCards.splice(idx, 1);
  applyCardPlayedSkillTriggers(cardSnapshot, actualSpent, logs, {
    isZeroCost,
    effCost,
    effCostWithoutSwing,
  });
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
        if (!gameState.isTutorialMode && !debugState.infiniteEnergy) {
          gameState.currentEnergy += 2;
          updateEnergyUI();
        }
        logs.push(`「${destroyedData['カード名']}」を破壊し、エナジー+2`);
      }
    } else if (u.id === 55) {
      const cloneData = createCardInstance(targetMesh.userData.id, 'clone');
      cloneData.isTempGenerated = true;
      const added = addCardToHandWithCap(cloneData);
      logs.push(added ? `「${cloneData['カード名']}」を1枚複製しました` : `手札上限のため複製カードは捨て札へ送られました`);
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
      spawnParticles(startPos, 0x2ee59d, 45, 0.25, 0.2);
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
          spawnParticles(endPos, 0x2ee59d, 55, 0.3, 0.25);
          logs.push('図形をランダムに転送しました');
          animateShake(tp, () => onCardActionCompleted(cardSnapshot, logs));
        }
      });
    } else {
      if (gameState.currentHP <= 0 && !gameState.isTutorialMode) {
        showGameOver();
        return;
      }
      scheduleStageTimer(() => onCardActionCompleted(cardSnapshot, logs), 220);
    }
  };
  finishCardAnim();
}

function handleCardClick(clicked) {
  if ((gameState.currentPhase === PHASE.SELECT_HAND_CARD || (gameState.currentPhase === PHASE.CONFIRM_CARD && gameState.selectedHandAction)) && gameState.selectedHandAction) {
    const { sourceCard, mode } = gameState.selectedHandAction;
    if (clicked === sourceCard) {
      playErrorSound();
      showMessage('このカード自身は選択できません。他の手札を選んでください', true);
      return;
    }
    playSelectSound();
    const actionLabel = mode === 'sacrifice' ? '犠牲' : mode === 'extract' ? '抽出' : '複製';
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
    if (wasOverheat && !gameState.isTutorialMode) {
      damageHP(2);
      if (gameState.currentHP <= 0) {
        showGameOver();
        return;
      }
    }
    if (gameState.handCards.length <= getEndTurnHandLimit()) {
      executeNextTurn();
    } else {
      const over = gameState.handCards.length - getEndTurnHandLimit();
      showMessage(`${wasOverheat ? '【熱暴走】2ダメージ！ ' : ''}あと${over}枚捨ててください`, true);
    }
    return;
  }
  if (gameState.isTutorialMode && ((gameState.tutorialStep === 1 && clicked.userData.type !== 'translate') || (gameState.tutorialStep === 2 && clicked.userData.type !== 'rotate') || (gameState.tutorialStep === 3 && clicked.userData.type !== 'reflect'))) return;
  if (clicked.userData.isUnplayable || clicked.userData['コスト'] === '-') {
    playErrorSound();
    showMessage(`「${clicked.userData['カード名']}」は使用不可のカードです！`, true);
    return;
  }
  if (clicked.userData.isAllEnergy && !gameState.isTutorialMode && !debugState.infiniteEnergy && gameState.currentEnergy <= 0) {
    playErrorSound();
    showMessage('エナジーが足りません！', true);
    return;
  }
  if (!clicked.userData.isAllEnergy && !gameState.isTutorialMode && !debugState.infiniteEnergy && gameState.currentEnergy < getEffectiveCost(clicked.userData)) {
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
    gameState.pendingSpecialExec = { card: clicked, isStatusPlay: true };
    gameState.currentPhase = PHASE.CONFIRM_CARD;
    showConfirmCardActionUI('状態異常を使用する（確定）');
    showMessage(`状態異常「${u['カード名']}」を使用しますか？確定ボタンを押してください`);
    return;
  }
  if (u['種類'] === '特殊') {
    if (u.id === 52 || u.id === 54 || u.id === 55) {
      const others = gameState.handCards.filter(c => c !== clicked);
      if (!others.length) {
        gameState.pendingSpecialExec = { card: clicked, preLogs: [`【${u['カード名']}】対象不在のため効果不発`] };
        gameState.currentPhase = PHASE.CONFIRM_CARD;
        showConfirmCardActionUI('対象不在のまま確定（効果不発）');
        showMessage('対象となる他の手札がありません。確定すると効果不発で処理されます');
        return;
      }
      const mode = u.id === 52 ? 'sacrifice' : u.id === 54 ? 'extract' : 'clone';
      gameState.selectedHandAction = { sourceCard: clicked, mode };
      gameState.currentPhase = PHASE.SELECT_HAND_CARD;
      showCancelOnlyActionUI();
      showMessage(mode === 'clone' ? '複製する手札を1枚クリックしてください' : '破壊する手札を1枚クリックしてください');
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
      isScavenge ? items.reverse() : items.sort((a, b) => a.cardData.id - b.cardData.id);
      openCardSelectModal({
        title: isScavenge ? '🗑️ ゴミ漁り - 捨て札から1枚選択' : '🔮 予言 - 山札から1枚選択',
        sub: '手札に加えるカードを1枚選んでください',
        items,
        onCancel: cancelCardSelection,
        onSelect: (origIdx, pickedCard) => {
          gameState.pendingSpecialExec = { card: clicked, pileIndex: origIdx, pickedCard };
          gameState.currentPhase = PHASE.CONFIRM_CARD;
          showConfirmCardActionUI(`「${pickedCard['カード名']}」を手札に加える（確定）`);
          showMessage(`${pileName}から「${pickedCard['カード名']}」を選択中。確定ボタンを押してください`);
        }
      });
      return;
    }
    if (u.id === 60) {
      const visiblePanels = gameState.panelMeshes.filter(p => p.visible);
      if (visiblePanels.length === 1) {
        const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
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
      showMessage('図形の頂点（光る点）をドラッグして移動距離と方向を決めてください');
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
      showMessage('盤面の格子点（線の交点）をクリックして基準点を決めてください');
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
  if (gameState.currentPhase !== PHASE.TARGETING || !gameState.selectedCard || !gameState.selectedPanel) return;
  const u = gameState.selectedCard.userData;
  const cur = V3(gx, 0, gz);
  if (u.type === 'rotate') {
    applyRotateCenterSelectionUI(cur, u);
  } else if (u.type === 'reflect') {
    applyReflectCenterSelectionUI(cur, u);
  }
}

function cancelCardSelection() {
  if (!gameState.selectedCard && gameState.currentPhase === PHASE.MAIN) return;
  playSelectSound();
  resetTargetingUI();
  $('pass-btn').disabled = false;
  gameState.currentPhase = PHASE.MAIN;
  showMessage('カードの選択を解除しました');
}

$('cw-btn').onclick = () => {
  playSelectSound();
  gameState.selectedRotDir = 'cw';
  $('cw-btn').classList.add('selected');
  $('ccw-btn').classList.remove('selected');
};
$('ccw-btn').onclick = () => {
  playSelectSound();
  gameState.selectedRotDir = 'ccw';
  $('ccw-btn').classList.add('selected');
  $('cw-btn').classList.remove('selected');
};
$('cancel-action-btn').onclick = () => {
  cancelCardSelection();
};
$('confirm-btn').onclick = () => {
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
  const startPos = targetPanel.position.clone();
  const startQuat = targetPanel.quaternion.clone();
  const endPos = startPos.clone();
  const endQuat = startQuat.clone();
  let rotAngle = 0, rotAxis = null;
  if (u.type === 'translate') endPos.add(gameState.pendingVec);
  else if (u.type === 'rotate') {
    rotAngle = u.angle === 180 ? (gameState.selectedRotDir === 'cw' ? -PI : PI) : (gameState.selectedRotDir === 'cw' ? -PI / 2 : PI / 2);
    rotAxis = V3(0, 1, 0);
    endPos.copy(startPos).sub(gameState.rotCenter).applyAxisAngle(rotAxis, rotAngle).add(gameState.rotCenter);
    endQuat.premultiply(new THREE.Quaternion().setFromAxisAngle(rotAxis, rotAngle));
  } else if (u.type === 'reflect') {
    rotAxis = u.axisType === '-' ? V3(1, 0, 0) : u.axisType === '|' ? V3(0, 0, 1) : u.axisType === '/' ? V3(1, 0, -1).normalize() : V3(1, 0, 1).normalize();
    rotAngle = PI;
    const qMirror = new THREE.Quaternion().setFromAxisAngle(rotAxis, rotAngle);
    endPos.copy(startPos).sub(gameState.rotCenter).applyQuaternion(qMirror).add(gameState.rotCenter);
    const mirrored = computeMirrorTransform(startQuat, targetPanel.scale, rotAxis);
    endQuat.copy(mirrored.endQuat);
    var endScale = mirrored.endScale;
  }
  const testPanel = targetPanel.clone();
  testPanel.position.copy(endPos);
  testPanel.quaternion.copy(endQuat);
  if (typeof endScale !== 'undefined' && endScale) testPanel.scale.copy(endScale);
  testPanel.updateMatrixWorld();
  const outOfBounds = getPanelVertices(testPanel).some(v => round(v.x) < -10 || round(v.x) > 10 || round(v.z) < -10 || round(v.z) > 10);
  if (outOfBounds) {
    playErrorSound();
    showMessage('盤面の外にはみ出すため移動できません！', true);
    animateShake(targetPanel);
    return;
  }
  if (isSamePolygonPlacement(targetPanel, endPos, endQuat, typeof endScale !== 'undefined' ? endScale : null)) {
    playErrorSound();
    showMessage('図形の位置・向きが変化しないため移動できません（0マス移動不可）！', true);
    animateShake(targetPanel);
    return;
  }
  let hasCollision = false;
  const blockers = [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])];
  if (u.hasPierce) {
    hasCollision = checkFinalOverlap(targetPanel, endPos, endQuat, blockers, false, typeof endScale !== 'undefined' ? endScale : null);
  } else {
    hasCollision = u.type === 'reflect' ? checkReflectCollision(targetPanel, gameState.rotCenter, u.axisType, blockers) : checkSweepCollision(targetPanel, startPos, endPos, startQuat, endQuat, blockers, gameState.rotCenter, rotAxis, rotAngle);
  }
  if (hasCollision) {
    playErrorSound();
    showMessage(u.hasPierce ? '移動先で他の図形と重なるため移動できません！' : '他の図形とぶつかるため移動できません！', true);
    animateShake(targetPanel);
    return;
  }
  const usedCard = gameState.selectedCard;
  const skillLogs = [];
  const usedCardSnapshot = commitCardPlayState(usedCard, u, skillLogs);
  const animCenter = gameState.rotCenter ? gameState.rotCenter.clone() : null;
  finishCardDiscardAndRefresh(usedCard, usedCardSnapshot);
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
        animateShake(targetPanel, () => onCardActionCompleted(usedCardSnapshot, skillLogs));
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
  const endHandLimit = getEndTurnHandLimit();
  if (gameState.handCards.length > endHandLimit) {
    gameState.currentPhase = PHASE.DISCARD;
    updateMulliganUI();
    showMessage(`手札が${endHandLimit}枚を超えています。捨てるカードを${gameState.handCards.length - endHandLimit}枚クリックしてください`, true);
    return;
  }
  executeNextTurn();
}

$('pass-btn').onclick = () => triggerTurnEnd(false);

function executeNextTurn() {
  const currentTurn = gameState.currentTurn;
  const { isGameOver, turnEndLogs } = evaluateTurnEndRules();
  if (isGameOver) {
    showGameOver();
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
  gameState.currentTurn = newTurn;
  updateTurnUI();
  updateMulliganUI();
  gameState.bossGoalsThisTurn = 0;
  if (gameState.isBossStage) {
    if (gameState.bossSpawnCountdown > 0) gameState.bossSpawnCountdown--;
    if (gameState.bossSpawnCountdown <= 0) {
      const visiblePairs = gameState.panelMeshes.filter(p => p.visible).length;
      const spawnedPeriodic = visiblePairs < 3 ? spawnBossPanelAndHolePair() : null;
      if (spawnedPeriodic) {
        gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || 3;
        (viewHooks?.playBossSpawnEffect || playBossSpawnEffect)(spawnedPeriodic.positions);
        turnEndLogs.push('👹 新たなパネルとホールが出現！');
      } else if (visiblePairs >= 3 && (hasActiveStageRule('rule_18') || hasActiveStageRule('rule_19'))) {
        if (!gameState.isTutorialMode) damageHP(1);
        gameState.bossSpawnCountdown = getCurrentStageData().spawnIntervalTurns || (hasActiveStageRule('rule_19') ? 1 : 2);
        const ruleName = hasActiveStageRule('rule_19') ? '急速展開+' : '急速展開';
        turnEndLogs.push(`👹 【${ruleName}】盤面満杯により1ダメージ！`);
        if (gameState.currentHP <= 0 && !gameState.isTutorialMode) {
          showGameOver();
          return;
        }
      } else {
        gameState.bossSpawnCountdown = 0;
      }
    }
    updateBossHUD();
  }
  applyTurnStartStageRules(newTurn, turnEndLogs);
  let carry = 0;
  if (!gameState.isTutorialMode && !debugState.infiniteEnergy && hasSkill(40) && gameState.currentEnergy > 0) {
    carry = min(3, gameState.currentEnergy);
    flashSkillHUD(40);
  }
  resetTurnSkillFlags();
  gameState.currentEnergy = getEffectiveMaxEnergy() + carry;
  if (carry > 0) turnEndLogs.push(`【バッテリーブースト】エナジー+${carry}持ち越し`);
  if (!gameState.isTutorialMode && hasSkill(23) && newTurn % 3 === 0) {
    const gain = countSkill(23);
    gameState.currentEnergy += gain;
    flashSkillHUD(23);
    turnEndLogs.push(`【リアクターブースト】エナジー+${gain}`);
  }
  if (!gameState.isTutorialMode && hasSkill(60) && gameState.currentHP === 1) {
    const gain = countSkill(60);
    gameState.currentEnergy += gain;
    flashSkillHUD(60);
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
  if (checkDeckOutDefeat()) return;
  $('pass-btn').disabled = false;
  gameState.currentPhase = PHASE.MAIN;
  updateMulliganUI();
  announceTurn(newTurn);
  const prefix = turnEndLogs.length ? `${turnEndLogs.join(' / ')} / ` : '';
  checkAutoEndOrUrgentPass(`${prefix}次のターンです`);
}

const showMessage = (text, isError = false) => {
  const el = $('message');
  el.innerText = text;
  el.classList.toggle('error-msg', isError);
};

// --- ボス戦HUD・生成 ---
function updateBossHUD() {
  const hud = $('boss-hud');
  if (!hud) return;
  if (!gameState.isBossStage) {
    hud.style.display = 'none';
    return;
  }
  hud.style.display = 'flex';
  const curEl = $('boss-current-hp');
  const maxEl = $('boss-max-hp');
  const barEl = $('boss-hp-bar-fill');
  const cdEl = $('boss-spawn-countdown');
  const ruleListEl = $('boss-rule-list');
  if (curEl) curEl.innerText = max(0, gameState.bossCurrentHP);
  if (maxEl) maxEl.innerText = gameState.bossMaxHP;
  if (barEl) barEl.style.width = `${min(100, max(0, (gameState.bossCurrentHP / max(1, gameState.bossMaxHP)) * 100))}%`;
  if (cdEl) cdEl.innerText = max(0, gameState.bossSpawnCountdown);
  if (ruleListEl) {
    ruleListEl.innerHTML = gameState.bossActiveRules.map(r => `<div class="boss-rule-item"><strong>${r['ルール名'] || r.name}</strong>：${r['説明文'] || r.desc}</div>`).join('');
  }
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
  gameState.bossActiveRules = pickBossSpecialRules(undefined, 'boss');
  loadStage(gameState.currentStageIdx, false);
  showMessage('👹 ラストノード（ボス戦）開始！ゴール達成でボスにダメージを与えよう！');
}

function playLinkSound() {
  playSE('link');
}

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (handleEscapeOverlayClose()) return;
    if ([PHASE.SELECT_PANEL, PHASE.TARGETING, PHASE.SELECT_HAND_CARD, PHASE.CONFIRM_CARD].includes(gameState.currentPhase) || gameState.selectedCard) {
      cancelCardSelection();
    }
  }
});

$('deck-view-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) return;
  openPileModal('draw');
};
$('discard-view-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) return;
  openPileModal('discard');
};

viewHooks = bindBattleViewHooks({
  showMessage,
  handleCardClick,
  confirmGridCenterSelection,
  cancelCardSelection,
  updateCardPositions,
  refreshAllHandCardVisuals,
  findValidRandomTeleportTransform: panel => findValidRandomTeleportTransform(panel, [...gameState.panelMeshes, ...(gameState.obstacleMeshes || [])], sRnd),
});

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
  updateBossHUD,
  healHP,
  damageHP,
  drawCard,
  addCardToHandWithCap,
  refreshAllHandCardVisuals,
  updateCardPositions,
  spawnLinkParticles,
  playLinkSound,
  playDestroySound,
  animateCardDestroy,
  extractCardData,
});

bindUiOverlayHooks({
  getCurrentStageData,
  showMessage,
  acquireSkill,
  revertSkillOnLoss,
  applySkillImmediateOnGain,
  updateDebugDropRateUI,
  createCyberCardTexture,
  getCardDimensions: () => ({ width: CARD_WIDTH, height: CARD_HEIGHT, depth: CARD_DEPTH }),
  getUiCamera: () => uiCamera,
});

bindMapScreenHooks({
  getCurrentStageData,
  acquireSkill,
  loadStage,
  startLastNodeBattle,
  showMessage,
  showGameOver,
  initDeck,
  updateDebugDropRateUI,
  refreshAllHandCardVisuals,
  resetTargetingUI,
  clearBoardMeshes,
  clearHandCards,
  persistCurrentRunSnapshot,
  applySkillImmediateOnGain,
});

initBattlePointerListeners();

function animate() {
  requestAnimationFrame(animate);
  renderBattleFrame();
}

animate();
