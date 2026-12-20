// src/state.js
import {
  MAX_HAND_IN_TURN,
  MAX_SKILLS,
  INITIAL_HP,
  INITIAL_UNDO_COUNT,
  INITIAL_MULLIGAN_COUNT,
} from './masters.js';

export { MAX_HAND_IN_TURN, MAX_SKILLS };

export const PHASE = {
  TITLE: 'TITLE',
  MAIN: 'MAIN',
  SELECT_PANEL: 'SELECT_PANEL',
  TARGETING: 'TARGETING',
  SELECT_HAND_CARD: 'SELECT_HAND_CARD',
  CONFIRM_CARD: 'CONFIRM_CARD',
  ANIMATING: 'ANIMATING',
  DISCARD: 'DISCARD',
  CLEARED: 'CLEARED',
};

/**
 * gameState の初期状態テンプレート（新規ラン・テスト・リセット時の基準値）
 */
export const defaultState = {
  // 画面・モード・進行状態
  currentPhase: PHASE.TITLE,
  gameMode: 'single',
  renderQuality: 'high',
  isTutorialMode: false,
  tutorialStep: 0,
  tutorialInputLocked: false,
  tutorialStepFailCount: 0,
  isMapMode: false,
  isBossStage: false,
  currentStageIdx: 101,
  runDifficulty: 1,
  activeUpgradeIds: [],
  seenStageIds: [],
  runTotalFloors: 12,
  runMapSeed: 0,
  runContractId: null,
  runContractCity: '',
  runContractCategoryLabel: '',
  runBonusCr: 0,
  runBossRules: [],
  runContractXpMult: 1,
  freePlayRun: false,
  retryCount: 0,
  currentTurn: 1,
  currentMapNodeId: null,
  currentMapFloor: 1,
  currentMapNodeType: 'normal',
  lastNormalStageIdx: -1,
  lastHardStageIdx: -1,
  starsInGame: false,
  clock: 0,

  // プレイヤー・ランリソース
  maxHP: INITIAL_HP,
  currentHP: INITIAL_HP,
  stageStartHP: INITIAL_HP,
  playerCredits: 0,
  stageStartCredits: 0,
  persistentDeck: [],
  stageStartDeck: [],
  ownedSkills: [],
  stageStartSkills: [],
  skillRareDropRate: 0,
  cardRareDropRate: 0,
  destroyCounter: 0,
  stageStartDestroyCounter: 0,

  // UNDO・引き直し・履歴
  maxUndoCount: INITIAL_UNDO_COUNT,
  totalUndoCount: INITIAL_UNDO_COUNT,
  totalMulliganCount: INITIAL_MULLIGAN_COUNT,
  stageStartMaxUndoCount: INITIAL_UNDO_COUNT,
  stageStartUndoCount: INITIAL_UNDO_COUNT,
  stageStartMulliganCount: INITIAL_MULLIGAN_COUNT,
  undoStack: [],
  hasUsedUndoInStage: false,
  hasUsedCardInStage: false,

  // バトル・デッキ・スキルフラグ
  currentEnergy: 3,
  lastRenderedEnergy: null,
  drawPile: [],
  discardPile: [],
  cardsPlayedThisTurn: 0,
  energyUsedThisTurn: false,
  usedTranslateThisTurn: false,
  usedRotateThisTurn: false,
  usedReflectThisTurn: false,
  usedSpecialTurn1: false,
  usedTranslateTurn1: false,
  usedRotateTurn1: false,
  usedReflectTurn1: false,
  swingByCharges: 0,
  usedMirrorDrawThisTurn: false,
  usedTrinityThisTurn: false,
  usedBackupPowerInStage: false,
  isTriggeringBackupPower: false,
  movedPanelUidsThisTurn: [],
  multitaskTriggeredThisTurn: false,
  comboBonusesInBattle: 0,
  goalsThisTurn: 0,
  rotateUsesThisTurn: 0,
  reflectUsesThisTurn: 0,
  usedMirrorChargeThisTurn: false,
  distinctMirrorAxesThisTurn: [],
  energySpentThisTurn: 0,
  rule12TriggeredThisTurn: false,
  translateUsesInBattle: 0,
  rotateUsesInBattle: 0,
  reflectUsesInBattle: 0,
  otherUsesInBattle: 0,
  destroyInBattle: 0,
  statusDrawnInBattle: 0,
  clearedWithEmptyHandInStage: false,

  // ボス戦状態
  bossCurrentHP: 10,
  bossMaxHP: 10,
  bossSpawnCountdown: 3,
  bossGoalsThisTurn: 0,
  bossNoGoalStreak: 0,
  bossActiveRules: [],
  stageStartBossRules: [],
  bossPairSeq: 0,
  stageCardsPlayedCount: 0,
  stageTempCardSeq: 0,
  activeObstacleSpecs: [],
  specialFloors: [],
  specialFloorProcessedThisTurn: false,
  supplyCapsules: [],
  supplyCapsuleSeq: 0,

  // 盤面・手札・入力操作状態
  panelMeshes: [],
  holeMeshes: [],
  obstacleMeshes: [],
  specialFloorMeshes: [],
  supplyCapsuleMeshes: [],
  handCards: [],
  selectedCard: null,
  selectedPanel: null,
  hoveredCard: null,
  hoveredPanel: null,
  isDraggingPanel: false,
  activeDragPointerId: null,
  dragStartGrid: null,
  pendingVec: null,
  rotCenter: null,
  selectedRotDir: null,
  selectedHandAction: null,
  pendingSpecialExec: null,
  pendingGridSelect: null,
  pointerDownInfo: null,
  pendingTouchCard: null,

  // タイマー・演出・モーダル・サブスクリーン状態
  toastCallback: null,
  skillSelectSkipHandler: null,
  cardSelectCancelHandler: null,
  clearRewardOnProceed: null,
  stageTransitionTimers: [],
  tutorialDrawTimer: null,
  stageGeneration: 0,
  autoEndTurnTimer: null,
  tempEffectObjects: [],
  activeParticles: [],
  animations: [],
  isLockingCamera: false,
  active3dKw: null,
  htmlKwPinned: false,
  kwLongPressTimer: null,
  htmlPressStart: null,
  lastDrawTimestamp: 0,
  drawBurstIndex: 0,
  mapBgParticles: null,
  mapBlackHoleVortex: null,
  mapPendingNodeId: null,
  mapShockwaveNodeId: null,
  isReturningToMap: false,
  activeShopState: null,
  activeRestState: null,
  pendingRestSkillIds: null,

  // イベント（Phase 1 優先度1）
  seenEventIds: [],        // 同一依頼内でのイベント重複除外トラッキング用
  activeEventState: null,  // イベントモーダル展開中の一時状態（セーブ対象外）

  // 解法履歴・リキャップ用（リザルト画面）
  runPlayHistory: [],
  currentStagePlayLog: [],

  // 技巧実績トラッカー（ラン全体での実績判定用）
  runTrickRecords: {},

  // 累計系実績トラッカー（ラン終了時に profileSave.stats へ加算）
  runTotalGoals: 0,
  runTotalComboBonuses: 0,
  runTotalMoveCards: 0,
  runTotalHpHealed: 0,
  runTotalDamageTaken: 0,
  runTotalUnderPar: 0,
  runTotalNoTranslateClears: 0,
  runTotalEvents: 0,
  runTotalShopCr: 0,
  runTotalStatusDrawn: 0,

  // プレイガイドモーダル状態
  currentGuideArticleId: 'guide_goal',
  pendingAutoGuideArticleId: null,
  guideSearchQuery: '',

  // ゲームオーバー演出からリザルト画面への遷移中フラグ
  isGameOverTransitioning: false,
};

export const gameState = structuredClone ? structuredClone(defaultState) : JSON.parse(JSON.stringify(defaultState));

/**
 * UNDO スナップショットで保存・復元する gameState プロパティ一覧
 * （※ hasUsedUndoInStage や Three.js メッシュ配列は意図的に除外）
 */
export const UNDO_SNAPSHOT_KEYS = [
  'currentTurn',
  'currentEnergy',
  'currentHP',
  'maxHP',
  'playerCredits',
  'totalUndoCount',
  'hasUsedCardInStage',
  'destroyCounter',
  'cardsPlayedThisTurn',
  'energyUsedThisTurn',
  'usedTranslateThisTurn',
  'usedRotateThisTurn',
  'usedReflectThisTurn',
  'usedSpecialTurn1',
  'usedTranslateTurn1',
  'usedRotateTurn1',
  'usedReflectTurn1',
  'swingByCharges',
  'usedMirrorDrawThisTurn',
  'usedTrinityThisTurn',
  'usedBackupPowerInStage',
  'movedPanelUidsThisTurn',
  'multitaskTriggeredThisTurn',
  'comboBonusesInBattle',
  'bossCurrentHP',
  'bossGoalsThisTurn',
  'bossNoGoalStreak',
  'bossSpawnCountdown',
  'stageCardsPlayedCount',
  'stageTempCardSeq',
  'activeObstacleSpecs',
  'specialFloors',
  'specialFloorProcessedThisTurn',
  'currentStagePlayLog',
  'goalsThisTurn',
  'rotateUsesThisTurn',
  'reflectUsesThisTurn',
  'usedMirrorChargeThisTurn',
  'reflectUsesThisTurn',
  'usedMirrorChargeThisTurn',
  'reflectUsesThisTurn',
  'usedMirrorChargeThisTurn',
  'distinctMirrorAxesThisTurn',
  'energySpentThisTurn',
  'rule12TriggeredThisTurn',
  'translateUsesInBattle',
  'rotateUsesInBattle',
  'reflectUsesInBattle',
  'otherUsesInBattle',
  'destroyInBattle',
  'statusDrawnInBattle',
  'clearedWithEmptyHandInStage',
  'runTrickRecords',
  'runTotalGoals',
  'runTotalComboBonuses',
  'runTotalMoveCards',
  'runTotalHpHealed',
  'runTotalDamageTaken',
  'runTotalStatusDrawn',
  'supplyCapsules',
  'supplyCapsuleSeq',
];

function cloneSnapshotValue(value) {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  return typeof structuredClone === 'function'
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

/**
 * gameState の UNDO 対象フィールドをスナップショットとして複製する
 */
export function captureGameStateSnapshot() {
  const snapshot = {};
  for (const key of UNDO_SNAPSHOT_KEYS) {
    snapshot[key] = cloneSnapshotValue(gameState[key]);
  }
  return snapshot;
}

/**
 * スナップショットを gameState へ一括復元する
 */
export function restoreGameStateSnapshot(snapshot) {
  if (!snapshot) return;
  for (const key of UNDO_SNAPSHOT_KEYS) {
    if (key in snapshot) {
      gameState[key] = cloneSnapshotValue(snapshot[key]);
    }
  }
}

/**
 * デッキ配列のディープコピー（battleTransformPersistence: STAGE_LOCAL_DEEP_COPY）
 * ID配列・インスタンス配列のどちらでも参照を共有しない複製を返す
 */
export function cloneDeck(deck) {
  return JSON.parse(JSON.stringify(deck || []));
}

let deckEntrySeq = 0;

/**
 * 永続デッキ用の統一インスタンス（Q1仕様）を生成する
 * 構造: { uid, cardId, temporary, tempKeywords }
 */
export function createDeckEntry(cardId, isTemp = false) {
  deckEntrySeq += 1;
  return {
    uid: `deck_${cardId}_${Date.now().toString(36)}_${deckEntrySeq}_${Math.floor(Math.random() * 1e6)}`,
    cardId,
    temporary: Boolean(isTemp),
    tempKeywords: [],
  };
}

/**
 * 旧形式（カードID単体・不完全なオブジェクト）を Q1 インスタンス配列へ正規化する（旧セーブ互換）
 */
export function normalizeDeckEntries(deck) {
  return (Array.isArray(deck) ? deck : []).map((e) => {
    if (e !== null && typeof e === 'object' && e.cardId !== undefined) {
      return {
        uid: e.uid || createDeckEntry(e.cardId).uid,
        cardId: e.cardId,
        temporary: Boolean(e.temporary),
        tempKeywords: Array.isArray(e.tempKeywords) ? [...e.tempKeywords] : [],
      };
    }
    return createDeckEntry(e !== null && typeof e === 'object' ? e.id : e, false);
  });
}