// tests/phase1-p3.test.mjs
// Phase 1 [優先度 3] ラストノード特殊条件32種・UNDO状態・暴走・スイングバイ・使用不可カード・スキル検証

const makeDummyEl = () => ({
  style: { setProperty: () => {} },
  classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
  setAttribute: () => {},
  addEventListener: () => {},
  querySelectorAll: () => [],
  appendChild: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
  innerText: '',
  innerHTML: '',
  onclick: null,
});
const els = new Map();
globalThis.document = {
  getElementById: (id) => {
    if (!els.has(id)) els.set(id, makeDummyEl());
    return els.get(id);
  },
  querySelectorAll: () => [],
  createElement: () => makeDummyEl(),
  addEventListener: () => {},
  body: makeDummyEl(),
};
globalThis.window = { innerWidth: 1280, innerHeight: 720 };

const { STAGE_DATA } = await import('../src/masters.js');
const {
  MAX_HAND_IN_TURN,
  defaultState,
  gameState,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
} = await import('../src/state.js');
const { setGameSeed } = await import('../src/prng.js');
const {
  createCardInstance,
  getEffectiveMaxEnergy,
  getEffectiveMaxTurns,
  getEndTurnHandLimit,
  bindBattleRuleHooks,
  resetStageSkillFlags,
  canPlayCardNow,
  hasActiveStageRule,
  getCurrentStageData,
  applyStageStartRuleAndSkillInjections,
  applyTurnStartStageRules,
  applyCardPlayedSkillTriggers,
  triggerRampageEffect,
  applyPostCardPlayStageRules,
  evaluateTurnEndRules,
} = await import('../src/battle-rules.js');

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error('NG:', msg);
  }
}

function resetTestGameState() {
  const fresh = structuredClone(defaultState);
  for (const key of Object.keys(fresh)) {
    gameState[key] = fresh[key];
  }
  gameState.isTutorialMode = false;
  gameState.runDifficulty = 7;
  gameState.currentStageIdx = STAGE_DATA.find((s) => s.nodeType === 'normal')?.id ?? 101;
  gameState.currentTurn = 1;
  gameState.currentEnergy = 3;
  gameState.currentHP = 10;
  gameState.maxHP = 10;
  gameState.playerCredits = 50;
  setGameSeed(123456);
}

let mockDamageTaken = 0;
bindBattleRuleHooks({
  damageHP: (amt) => {
    mockDamageTaken += amt;
    gameState.currentHP = Math.max(0, gameState.currentHP - amt);
  },
  updateCreditsUI: () => {},
  updateDeckUI: () => {},
  updateBossHUD: () => {},
  updateSkillHUD: () => {},
  flashSkillHUD: () => {},
  refreshAllHandCardVisuals: () => {},
  updateCardPositions: () => {},
});

// 1. UNDO スナップショット対象キー（[P1-9], UNDO対応）
resetTestGameState();
gameState.stageCardsPlayedCount = 5;
gameState.bossNoGoalStreak = 2;
gameState.stageTempCardSeq = 7;
gameState.activeObstacleSpecs = [{ w: 3, h: 3, x: -2, z: 1 }];
const snap = captureGameStateSnapshot();
gameState.stageCardsPlayedCount = 9;
gameState.bossNoGoalStreak = 0;
gameState.stageTempCardSeq = 20;
gameState.activeObstacleSpecs.push({ w: 1, h: 1, x: 4, z: 4 });
restoreGameStateSnapshot(snap);
assert(gameState.stageCardsPlayedCount === 5, 'UNDO で stageCardsPlayedCount が巻き戻ること');
assert(gameState.bossNoGoalStreak === 2, 'UNDO で bossNoGoalStreak が巻き戻ること');
assert(gameState.stageTempCardSeq === 7, 'UNDO で stageTempCardSeq が巻き戻ること');
assert(
  gameState.activeObstacleSpecs.length === 1 && gameState.activeObstacleSpecs[0].w === 3,
  'UNDO で activeObstacleSpecs がディープコピー復元されること'
);

// 2. スキル22『オーバーロード』＆ スキル52『メモリエクスパンション』＋ sup_25
resetTestGameState();
assert(getEffectiveMaxEnergy() === 3, '初期最大エナジーは 3 であること');
assert(getEndTurnHandLimit() === 5, '初期ターン終了時手札上限は 5 であること');
gameState.ownedSkills = [{ id: 22 }];
assert(getEffectiveMaxEnergy() === 4, 'スキル22『オーバーロード』で最大エナジーが +1 されること');
gameState.ownedSkills = [{ id: 22 }, { id: 52 }, { id: 21 }];
gameState.activeUpgradeIds = ['sup_25'];
assert(getEffectiveMaxEnergy() === 5, 'スキル21+22 で最大エナジーが +2 されること');
assert(getEndTurnHandLimit() === 6, '5 - スキル21(1) + スキル52(1) + sup_25(1) = 6 になること');
gameState.ownedSkills = Array.from({ length: 8 }, () => ({ id: 52 }));
assert(
  getEndTurnHandLimit() === MAX_HAND_IN_TURN,
  '手札保持上限の最大値は MAX_HAND_IN_TURN でクランプされること'
);

// ステージ開始時のスキル22 過負荷×2 混入＆Q1構造検証
resetTestGameState();
gameState.ownedSkills = [{ id: 22 }];
applyStageStartRuleAndSkillInjections([]);
assert(gameState.drawPile.length === 2, 'スキル22 によりステージ開始時に過負荷が2枚混入されること');
assert(
  gameState.drawPile.every((c) => c.cardId === 106 && c.temporary === true && Array.isArray(c.tempKeywords) && c.isStageStartInjection === true),
  '混入された過負荷が Q1 一時カード構造・ステージ開始タグを持つこと'
);

// 3. ステージ開始時特殊条件 (rule_03..13, 29..30) & 共通判定 hasActiveStageRule
const startRuleExpectations = [
  ['rule_03', 3, 108],
  ['rule_04', 1, 108],
  ['rule_05', 5, 107],
  ['rule_06', 2, 107],
  ['rule_07', 2, 104],
  ['rule_09', 1, 103],
  ['rule_10', 3, 102],
  ['rule_13', 4, null],
  ['rule_29', 2, 105],
  ['rule_30', 3, 105],
];
for (const [ruleId, expectedCount, expectedCardId] of startRuleExpectations) {
  resetTestGameState();
  gameState.bossActiveRules = [{ id: ruleId }];
  assert(hasActiveStageRule(ruleId), `${ruleId} が hasActiveStageRule で検出されること`);
  applyStageStartRuleAndSkillInjections([]);
  assert(
    gameState.drawPile.length === expectedCount,
    `${ruleId} で山札に ${expectedCount} 枚混入されること (actual=${gameState.drawPile.length})`
  );
  if (expectedCardId !== null) {
    assert(
      gameState.drawPile.every((c) => c.cardId === expectedCardId && c.temporary === true),
      `${ruleId} の混入カードが ID ${expectedCardId} の Q1 一時カードであること`
    );
  }
}

// 4. ターン開始時特殊条件 (rule_04, 06, 09, 11, 30, 16, 17)
resetTestGameState();
gameState.bossActiveRules = [{ id: 'rule_04' }, { id: 'rule_11' }];
applyTurnStartStageRules(4, []);
const turn4Ids = gameState.drawPile.map((c) => c.cardId);
assert(turn4Ids.filter((id) => id === 108).length === 1, 'rule_04 4T開始時にノイズ(108)が1枚混入されること');
assert(turn4Ids.filter((id) => id === 101).length === 2, 'rule_11 4T開始時にウイルス(101)が2枚混入されること');

resetTestGameState();
gameState.bossActiveRules = [{ id: 'rule_06' }, { id: 'rule_09' }, { id: 'rule_30' }];
applyTurnStartStageRules(3, []);
const turn3Ids = gameState.drawPile.map((c) => c.cardId);
assert(turn3Ids.filter((id) => id === 107).length === 2, 'rule_06 3T開始時にジャンク(107)が2枚混入');
assert(turn3Ids.filter((id) => id === 103).length === 1, 'rule_09 3T開始時に凍結(103)が1枚混入');
assert(turn3Ids.filter((id) => id === 105).length === 1, 'rule_30 3T開始時にデータ侵食(105)が1枚混入');

// rule_16 (ハードノード規定ターン-1 & 超過後 -10CR) & rule_17 (超過後 ジャンク+1)
resetTestGameState();
gameState.currentStageIdx = 101;
const baseNormalTurns = getEffectiveMaxTurns();
gameState.bossActiveRules = [{ id: 'rule_16' }, { id: 'rule_17' }];
const reducedMaxTurns = getEffectiveMaxTurns();
assert(reducedMaxTurns === Math.max(1, baseNormalTurns - 1), 'rule_16 で規定ターンが -1 されること');
gameState.playerCredits = 25;
applyTurnStartStageRules(reducedMaxTurns + 1, []);
assert(gameState.playerCredits === 15, 'rule_16 規定ターン超過後のターン開始時に 10CR 減少すること');
assert(gameState.drawPile.some((c) => c.cardId === 107), 'rule_17 規定ターン超過後のターン開始時に 107 が混入されること');

// 5. rule_08 (カード6枚使用ごとに熱暴走104混入)
resetTestGameState();
gameState.bossActiveRules = [{ id: 'rule_08' }];
const dummyMove = createCardInstance(1, 'r8');
for (let i = 1; i <= 6; i++) {
  applyCardPlayedSkillTriggers(dummyMove, 0, []);
  applyPostCardPlayStageRules([]);
}
assert(gameState.stageCardsPlayedCount === 6, 'カード6枚使用で stageCardsPlayedCount が 6 になること');
assert(gameState.drawPile.length === 1 && gameState.drawPile[0].cardId === 104, 'rule_08 により6枚目解決後に熱暴走(104)が1枚混入されること');

// 6. rule_01 / rule_02 連続未ゴールボス回復 & rule_14 / rule_15 超過ダメージ & rule_31 / 32 HP増加 & rule_18 / 19 出現間隔
resetTestGameState();
gameState.isBossStage = true;
gameState.currentStageIdx = 901;
gameState.bossActiveRules = [{ id: 'rule_02' }, { id: 'rule_32' }, { id: 'rule_19' }, { id: 'rule_15' }];
const bossData = getCurrentStageData();
assert(bossData.bossMaxHP === bossData.bossBaseHp + 4, 'rule_32 でボス最大HPが基準値+4されること');
assert(bossData.spawnIntervalTurns === 2, 'rule_19 でボス補充間隔が2ターンに短縮されること');
gameState.bossMaxHP = 10;
gameState.bossCurrentHP = 5;
gameState.bossGoalsThisTurn = 0;
evaluateTurnEndRules();
assert(gameState.bossNoGoalStreak === 1 && gameState.bossCurrentHP === 5, '1T連続未ゴールでは rule_02 はまだ回復しないこと');
evaluateTurnEndRules();
assert(gameState.bossNoGoalStreak === 2 && gameState.bossCurrentHP === 5, '2T連続未ゴールでは rule_02 はまだ回復しないこと');
evaluateTurnEndRules();
assert(gameState.bossNoGoalStreak === 3 && gameState.bossCurrentHP === 5, '3T連続未ゴールでは rule_02 はまだ回復しないこと');
evaluateTurnEndRules();
assert(gameState.bossNoGoalStreak === 4 && gameState.bossCurrentHP === 6, '4T連続未ゴールで rule_02 によりボスHPが+1されること');
gameState.bossGoalsThisTurn = 1;
evaluateTurnEndRules();
assert(gameState.bossNoGoalStreak === 0, 'ゴール達成ターン終了時は bossNoGoalStreak が 0 にリセットされること');

gameState.bossActiveRules = [{ id: 'rule_01' }];
gameState.bossCurrentHP = 5;
gameState.bossNoGoalStreak = 0;
gameState.bossGoalsThisTurn = 0;
evaluateTurnEndRules();
evaluateTurnEndRules();
evaluateTurnEndRules();
evaluateTurnEndRules();
assert(gameState.bossNoGoalStreak === 4 && gameState.bossCurrentHP === 5, '4T連続未ゴールでは rule_01 はまだ回復しないこと');
evaluateTurnEndRules();
assert(gameState.bossNoGoalStreak === 5 && gameState.bossCurrentHP === 6, '5T連続未ゴールで rule_01 によりボスHPが+1されること');

// 超過ダメージ rule_14 (+1) & rule_15 (+2)
resetTestGameState();
gameState.currentStageIdx = 101;
gameState.currentTurn = getEffectiveMaxTurns();
gameState.bossActiveRules = [{ id: 'rule_14' }];
mockDamageTaken = 0;
evaluateTurnEndRules();
assert(mockDamageTaken === 2, 'rule_14 適用時の超過ダメージが 1+1=2 であること');

resetTestGameState();
gameState.currentStageIdx = 101;
gameState.currentTurn = getEffectiveMaxTurns();
gameState.bossActiveRules = [{ id: 'rule_15' }];
mockDamageTaken = 0;
evaluateTurnEndRules();
assert(mockDamageTaken === 3, 'rule_15 適用時の超過ダメージが 1+2=3 であること');

// 7. スキル36『スイングバイ』の誤消費防止
resetTestGameState();
gameState.ownedSkills = [{ id: 36 }];
gameState.swingByCharges = 1;
// 元からコスト0の平行移動カード（例: 連携等で discount 済、または スライドマスタリー(42)）
gameState.ownedSkills = [{ id: 36 }, { id: 42 }];
const transCard = createCardInstance(1, 'sb0');
applyCardPlayedSkillTriggers(transCard, 0, [], {
  isZeroCost: true,
  effCost: 0,
  effCostWithoutSwing: 0,
});
assert(gameState.swingByCharges === 1, 'コスト0スキル有効時はスイングバイが誤消費されないこと');

// costDiscount で既にコスト0になっていた場合
gameState.ownedSkills = [{ id: 36 }];
const discountedTrans = createCardInstance(1, 'sb_disc');
discountedTrans.costDiscount = 99;
applyCardPlayedSkillTriggers(discountedTrans, 0, [], {
  isZeroCost: false,
  effCost: 0,
  effCostWithoutSwing: 0,
});
assert(gameState.swingByCharges === 1, '連携等で既にコスト0のカードではスイングバイが誤消費されないこと');

// 実コスト1以上の平行移動カードで正常消費
const paidTrans = createCardInstance(1, 'sb_paid');
applyCardPlayedSkillTriggers(paidTrans, 0, [], {
  isZeroCost: false,
  effCost: 0,
  effCostWithoutSwing: 1,
});
assert(gameState.swingByCharges === 0, '実効コスト1以上の平行移動使用時はスイングバイが消費されること');

// 8. 【暴走】効果 (カード65, 67, tempKeywords)
resetTestGameState();
const card65 = createCardInstance(65, 'ramp65');
const card67 = createCardInstance(67, 'ramp67');
const tempRampage = createCardInstance(1, 'ramp_tmp', { cardId: 1, temporary: false, tempKeywords: ['暴走'] });
assert(triggerRampageEffect(card65, []) === true, '高速演算(65)で暴走が発動すること');
assert(triggerRampageEffect(card67, []) === true, '強制ロード(67)で暴走が発動すること');
assert(triggerRampageEffect(tempRampage, []) === true, 'tempKeywords:["暴走"] でも暴走が発動すること');
assert(gameState.drawPile.length === 3, '暴走3回で山札に過負荷(106)が3枚混入されること');
assert(gameState.drawPile.every((c) => c.cardId === 106 && c.temporary === true), '暴走混入カードが Q1 一時 106 であること');

// 9. 使用不可状態異常 (105, 108) と使用可能状態異常 (100, 104, 106, 107) の canPlayCardNow 判定
resetTestGameState();
gameState.currentEnergy = 3;
assert(canPlayCardNow(createCardInstance(105, 'u105')) === false, 'データ侵食(105)は canPlayCardNow が false であること');
assert(canPlayCardNow(createCardInstance(108, 'u108')) === false, 'ノイズ(108)は canPlayCardNow が false であること');
assert(canPlayCardNow(createCardInstance(100, 'p100')) === true, 'ショート(100)はエナジー3のとき使用可能であること');
assert(canPlayCardNow(createCardInstance(104, 'p104')) === true, '熱暴走(104)はコスト0で使用可能であること');
assert(canPlayCardNow(createCardInstance(106, 'p106')) === true, '過負荷(106)はコスト0で使用可能であること');
assert(canPlayCardNow(createCardInstance(107, 'p107')) === true, 'ジャンクデータ(107)はコスト0で使用可能であること');

// 10. 念のため resetStageSkillFlags() で P3 追加フラグがすべて初期値へ戻ること
resetStageSkillFlags();
assert(gameState.stageCardsPlayedCount === 0, 'resetStageSkillFlags で stageCardsPlayedCount がリセットされること');
assert(gameState.bossNoGoalStreak === 0, 'resetStageSkillFlags で bossNoGoalStreak がリセットされること');
assert(gameState.stageTempCardSeq === 0, 'resetStageSkillFlags で stageTempCardSeq がリセットされること');
assert(Array.isArray(gameState.activeObstacleSpecs) && gameState.activeObstacleSpecs.length === 0, 'resetStageSkillFlags で activeObstacleSpecs がリセットされること');

if (failures > 0) {
  console.error(`❌ phase1-p3.test.mjs 失敗: ${failures}件`);
  process.exit(1);
}
console.log('✅ phase1-p3.test.mjs 全件合格');
