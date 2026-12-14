// tests/trick-achievements.test.mjs
// 技巧系実績（ach_11〜ach_35）の判定ロジック境界値・セーブ復元を自動検証する回帰テスト
// （旧 scripts/test-trick-achievements.mjs より移設）

import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGE_DATA } from '../src/masters.js';
import { gameState, PHASE } from '../src/state.js';
import {
  bindBattleRuleHooks,
  resetStageSkillFlags,
  updateTrickRecord,
  getEffectiveMaxTurns,
} from '../src/battle-rules.js';
import { applyRunResultToProfile } from '../src/save-profile.js';

function bindStubHooks() {
  bindBattleRuleHooks({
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
    refreshAllHandCardVisuals: () => {},
  });
}

function initTestState(turn = 1, isBoss = false, diff = 1) {
  bindStubHooks();
  gameState.runTrickRecords = {};
  gameState.currentTurn = turn;
  gameState.isBossStage = isBoss;
  gameState.runDifficulty = diff;
  gameState.currentPhase = PHASE.MAIN;
  gameState.handCards = [];
  gameState.currentHP = 10;
  gameState.maxHP = 10;
  gameState.playerCredits = 0;
  gameState.ownedSkills = [];
  gameState.currentStagePlayLog = [];
  gameState.currentStageIdx = STAGE_DATA[0].id;
  resetStageSkillFlags();
}

function simulateGoalsInTurn(
  goals,
  translateOnly = false,
  horizontalOnly = false,
  longTranslate = 0,
  rotate180 = false,
  rotateThenTranslate = false
) {
  updateTrickRecord('goals_in_turn', goals);
  if (translateOnly) {
    if (horizontalOnly) updateTrickRecord('horizontal_only_goal', true);
    if (longTranslate >= 7) updateTrickRecord('long_translate_goal', longTranslate);
  }
  if (rotate180) updateTrickRecord('rotate180_goal', true);
  if (rotateThenTranslate) updateTrickRecord('rotate_then_translate_goal', true);
}

function simulateShowStageClear(emptyHand = false) {
  const translateUses = gameState.translateUsesInBattle || 0;
  const rotateUses = gameState.rotateUsesInBattle || 0;
  const reflectUses = gameState.reflectUsesInBattle || 0;
  const otherUses = gameState.otherUsesInBattle || 0;

  if (translateUses > 0 && rotateUses === 0 && reflectUses === 0 && otherUses === 0) {
    updateTrickRecord('only_translate_clear', true);
  }
  if (translateUses === 1) {
    updateTrickRecord('single_card_translate_clear', true);
  }
  if (rotateUses > 0) {
    updateTrickRecord('rotate_uses_in_battle', rotateUses);
  }
  if ((gameState.destroyInBattle || 0) > 0) {
    updateTrickRecord('destroy_in_battle', gameState.destroyInBattle);
  }
  if ((gameState.statusDrawnInBattle || 0) > 0) {
    updateTrickRecord('draw_status_in_battle', gameState.statusDrawnInBattle);
  }
  const stageData = STAGE_DATA.find((s) => s.id === gameState.currentStageIdx);
  const stageMaxTurns = getEffectiveMaxTurns(stageData?.maxTurns);
  if (gameState.currentTurn < stageMaxTurns) {
    updateTrickRecord('under_par', stageMaxTurns - gameState.currentTurn);
  }
  if (gameState.clearedWithEmptyHandInStage || emptyHand || gameState.handCards.length === 0) {
    updateTrickRecord('clear_with_empty_hand', true);
  }
  if (gameState.isBossStage || gameState.currentMapNodeType === 'hard') {
    updateTrickRecord('win_hard_or_boss_hp', gameState.currentHP, true);
  }
}

test('[Test 1] ach_11 & ach_14: 平行移動のみ・1枚のみクリア', () => {
  initTestState();
  gameState.translateUsesInBattle = 1;
  simulateShowStageClear();
  assert.equal(gameState.runTrickRecords['only_translate_clear'], true, 'ach_11: 平行のみ使用時に true になること');
  assert.equal(gameState.runTrickRecords['single_card_translate_clear'], true, 'ach_14: ちょうど1枚使用時に true になること');
});

test('[Test 2] ach_14: 回転移動を併用した場合はach_11は消え、ach_14は残るべき（バグ⑤の修正確認）', () => {
  initTestState();
  gameState.translateUsesInBattle = 1;
  gameState.rotateUsesInBattle = 1;
  simulateShowStageClear();
  assert.notEqual(gameState.runTrickRecords['only_translate_clear'], true, 'ach_11: 回転併用時は false/undefined になること');
  assert.equal(gameState.runTrickRecords['single_card_translate_clear'], true, 'ach_14: 回転併用時でも平行が1枚なら true になること');
});

test('[Test 3] ach_12 / ach_13 / ach_15 / ach_17 / ach_19: 即時記録実績の永続性（バグ①・③の修正確認）', () => {
  initTestState();
  simulateGoalsInTurn(1, true, true, 8, true, true);
  assert.equal(gameState.runTrickRecords['horizontal_only_goal'], true, 'ach_12: 水平のみゴールが記録されること');
  assert.equal(gameState.runTrickRecords['long_translate_goal'], 8, 'ach_15: 長距離（8）が記録されること');
  assert.equal(gameState.runTrickRecords['rotate_then_translate_goal'], true, 'ach_19: 回転後平行着地が記録されること');
});

test('[Test 4] ach_34: 状態異常ドロー実績の勝利限定化（バグ④の修正確認）', () => {
  initTestState();
  gameState.statusDrawnInBattle = 2;
  // 勝利（showStageClear）前に勝手に書き込まれていないことの確認
  assert.equal(gameState.runTrickRecords['draw_status_in_battle'], undefined, 'ach_34: 勝利前は記録されないこと');
  simulateShowStageClear();
  assert.equal(gameState.runTrickRecords['draw_status_in_battle'], 2, 'ach_34: 勝利確定時に記録されること');
});

test('[Test 5] ach_31: 手札ゼロクリア（バグ⑦の修正確認）', () => {
  initTestState();
  gameState.handCards = [{ id: 1 }, { id: 2 }]; // クリア後の補充直後をエミュレート
  gameState.clearedWithEmptyHandInStage = true; // 最後のゴール瞬間で取得したスナップショット
  simulateShowStageClear();
  assert.equal(gameState.runTrickRecords['clear_with_empty_hand'], true, 'ach_31: ゴール瞬間に手札0なら、その後にドローしても達成扱いになること');
});

test('[Test 6] ach_32: 臨界生還プロトコル', () => {
  initTestState(1, true); // ボス戦
  gameState.currentHP = 3;
  simulateShowStageClear();
  assert.equal(gameState.runTrickRecords['win_hard_or_boss_hp'], 3, 'ach_32: HP3以下でボス撃破時に記録されること');
});

test('[Test 7] applyRunResultToProfile への結合と難易度ガード', () => {
  const testProfile = {
    version: 1,
    xp: 0,
    clearCount: 0,
    unlockedAchievements: [],
    stats: { trickRecords: {} },
    unlockedDifficulties: ['normal'],
    difficultyCap: 7,
    rankOvercapUnlocked: false,
  };
  const tricksObj = {
    only_translate_clear: true,
    single_card_translate_clear: true,
    win_hard_or_boss_hp: 3,
  };

  // SIM-00 (diff=0) では更新されないことの確認
  const resultSim = applyRunResultToProfile(testProfile, {
    earnedXp: 100,
    difficulty: 0,
    tricks: tricksObj,
    isVictory: true,
  });
  assert.equal(resultSim.profile.stats.trickRecords['only_translate_clear'], undefined, 'SIM-00では実績が記録・解除されないこと');

  // 難易度 1 以上で更新されることの確認
  const resultNormal = applyRunResultToProfile(testProfile, {
    earnedXp: 100,
    difficulty: 1,
    tricks: tricksObj,
    isVictory: true,
  });
  assert.equal(resultNormal.profile.stats.trickRecords['only_translate_clear'].max, 1, '難易度1以上で trickRecords にマージされること');
  assert.equal(resultNormal.profile.stats.trickRecords['win_hard_or_boss_hp'].min, 3, '最小値を求める実績（HP）が正しくマージされること');
});
