// tests/trick-achievements.test.mjs
// 実績アンロック曲線（v3確定版）の判定ロジック・境界値・UNDO・セーブ復元互換を自動検証する回帰テスト

import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENT_MASTER, SKILL_MASTER, STAGE_DATA } from '../src/masters.js';
import { areVertexSetsEqual } from '../src/geometry.js';
import {
  gameState,
  PHASE,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
} from '../src/state.js';
import {
  bindBattleRuleHooks,
  resetStageSkillFlags,
  resetTurnSkillFlags,
  updateTrickRecord,
  countStatusCardsInBattle,
  recordGoalTrickAchievements,
  recordStageClearAchievements,
  calculateGoalEnemyDamage,
  recordMovedPanelForMultitask,
  checkMultitaskTrigger,
  triggerEnergyHarvestOnGoal,
  recordComboBonusInBattle,
  commitBattleComboBonusesToRun,
  applyCardPlayedSkillTriggers,
  createCardInstance,
} from '../src/battle-rules.js';
import {
  applyRunResultToProfile,
  createDefaultProfileSave,
  normalizeProfileSave,
  isAchievementSatisfied,
  evaluateAndUnlockAchievements,
  getAchievementProgress,
  createRunSaveSnapshot,
  applyRunSaveToGameState,
} from '../src/save-profile.js';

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
  gameState.isTutorialMode = false;
  gameState.runTrickRecords = {};
  gameState.runTotalNoTranslateClears = 0;
  gameState.runTotalUnderPar = 0;
  gameState.currentTurn = turn;
  gameState.isBossStage = isBoss;
  gameState.currentMapNodeType = isBoss ? 'boss' : 'normal';
  gameState.runDifficulty = diff;
  gameState.currentPhase = PHASE.MAIN;
  gameState.drawPile = [];
  gameState.handCards = [];
  gameState.discardPile = [];
  gameState.currentHP = 10;
  gameState.maxHP = 10;
  gameState.playerCredits = 0;
  gameState.ownedSkills = [];
  gameState.persistentDeck = [];
  gameState.stageStartDeck = [];
  gameState.currentStagePlayLog = [];
  gameState.currentStageIdx = STAGE_DATA[0].id;
  resetStageSkillFlags();
}

function getAch(id) {
  const ach = ACHIEVEMENT_MASTER.find((a) => a.id === id);
  assert.ok(ach, `${id} が ACHIEVEMENT_MASTER に存在する`);
  return ach;
}

test('[Test 1] minDiff ゲート: ach_22 (minDiff=3) と ach_28 (minDiff=4)、ach_15 難易度1達成、および runContext なし評価', () => {
  const ach15 = getAch('ach_15');
  const ach22 = getAch('ach_22');
  const ach28 = getAch('ach_28');
  const baseProfile = createDefaultProfileSave();

  // ach_15: 難易度制限なし（難易度1で達成）
  assert.equal(ach15.minDiff, undefined, 'ach_15 には minDiff が設定されていないこと');
  const res15Diff1 = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { long_translate_goal: 7 },
  });
  assert.equal(res15Diff1.profile.unlockedAchievements.includes('ach_15'), true, 'ach_15: 難易度1で達成すれば解除される');

  // ach_22: 難易度2では未達成、難易度3で達成
  const resDiff2 = applyRunResultToProfile(baseProfile, {
    difficulty: 2,
    isVictory: true,
    tricks: { distinct_mirror_axes_in_turn: 2 },
  });
  assert.equal(resDiff2.profile.unlockedAchievements.includes('ach_22'), false, 'ach_22: 難易度2では解除されない');

  // 難易度2で記録された trickRecords があっても、難易度3の別ランで未達成なら誤解除されない
  const resDiff3NoTrick = applyRunResultToProfile(resDiff2.profile, {
    difficulty: 3,
    isVictory: true,
    tricks: {},
  });
  assert.equal(resDiff3NoTrick.profile.unlockedAchievements.includes('ach_22'), false, 'ach_22: 別ランの過去記録で誤解除されない');

  const resDiff3 = applyRunResultToProfile(baseProfile, {
    difficulty: 3,
    isVictory: true,
    tricks: { distinct_mirror_axes_in_turn: 2 },
  });
  assert.equal(resDiff3.profile.unlockedAchievements.includes('ach_22'), true, 'ach_22: 難易度3で達成すれば解除される');

  // ach_28: 難易度3では未達成、難易度4で達成
  const res28Diff3 = applyRunResultToProfile(baseProfile, {
    difficulty: 3,
    isVictory: true,
    tricks: { boss_win_no_undo: true },
  });
  assert.equal(res28Diff3.profile.unlockedAchievements.includes('ach_28'), false, 'ach_28: 難易度3では解除されない');

  const res28Diff4 = applyRunResultToProfile(baseProfile, {
    difficulty: 4,
    isVictory: true,
    tricks: { boss_win_no_undo: true },
  });
  assert.equal(res28Diff4.profile.unlockedAchievements.includes('ach_28'), true, 'ach_28: 難易度4で解除される');

  // runContext 無し（プロフィールロード時の冪等再評価等）では battle_trick / run_trick は未達成扱い
  assert.equal(isAchievementSatisfied(ach22, resDiff2.profile), false);
  assert.equal(isAchievementSatisfied(ach28, res28Diff3.profile), false);
});

test('[Test 2] ach_14（非並進アプローチ）: translateUses===0 の勝利で累計加算・5回で達成・平行1枚やSIM-00は除外', () => {
  initTestState(1, false, 1);

  // 平行移動 0 枚使用で勝利 → +1
  gameState.translateUsesInBattle = 0;
  gameState.rotateUsesInBattle = 2;
  recordStageClearAchievements({ stageMaxTurns: 5 });
  assert.equal(gameState.runTotalNoTranslateClears, 1);
  assert.notEqual(gameState.runTrickRecords['only_translate_clear'], true);

  // 平行移動 1 枚使用で勝利 → 加算されない
  gameState.translateUsesInBattle = 1;
  gameState.rotateUsesInBattle = 0;
  recordStageClearAchievements({ stageMaxTurns: 5 });
  assert.equal(gameState.runTotalNoTranslateClears, 1);
  assert.equal(gameState.runTrickRecords['only_translate_clear'], true, 'ach_11: 平行のみ使用時は true');

  // SIM-00 (difficulty=0) では加算されない
  gameState.runDifficulty = 0;
  gameState.translateUsesInBattle = 0;
  recordStageClearAchievements({ stageMaxTurns: 5 });
  assert.equal(gameState.runTotalNoTranslateClears, 1);

  // プロフィール累計反映：4回では未達成、5回で達成
  let profile = createDefaultProfileSave();
  profile = applyRunResultToProfile(profile, {
    difficulty: 1,
    isVictory: true,
    cumulative: { totalNoTranslateClears: 4 },
  }).profile;
  assert.equal(profile.stats.totalNoTranslateClears, 4);
  assert.deepEqual(getAchievementProgress('ach_14', profile), { current: 4, target: 5 });
  assert.equal(profile.unlockedAchievements.includes('ach_14'), false);

  // SIM-00 のラン結果では加算・解除されない
  const afterSim = applyRunResultToProfile(profile, {
    difficulty: 0,
    isVictory: true,
    cumulative: { totalNoTranslateClears: 5 },
  }).profile;
  assert.equal(afterSim.stats.totalNoTranslateClears, 4);
  assert.equal(afterSim.unlockedAchievements.includes('ach_14'), false);

  // 5回目で解除
  const after5 = applyRunResultToProfile(profile, {
    difficulty: 1,
    isVictory: true,
    cumulative: { totalNoTranslateClears: 1 },
  }).profile;
  assert.equal(after5.stats.totalNoTranslateClears, 5);
  assert.deepEqual(getAchievementProgress('ach_14', after5), { current: 5, target: 5 });
  assert.equal(after5.unlockedAchievements.includes('ach_14'), true);
});

test('[Test 3] ach_12, 13, 17, 20, 21, 26: 1依頼内カウンタ化・閾値境界・UNDO巻き戻し・中断セーブ互換', () => {
  initTestState(1, false, 1);

  // 閾値未満のカウントを記録
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 2, z: 0 } });
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 3, z: 0 } });
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 0, z: 2 } });
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 0, z: 1 } });
  recordGoalTrickAchievements({ type: 'rotate', angle: 180 });
  for (let i = 0; i < 4; i++) {
    recordGoalTrickAchievements({ type: 'reflect', axisType: i % 2 === 0 ? '-' : '|' });
  }
  recordGoalTrickAchievements({ type: 'reflect', axisType: '/' });

  // ach_26: 規定ターン-3以上クリアを2回（閾値3未満）
  gameState.currentTurn = 2;
  recordStageClearAchievements({ stageMaxTurns: 5 });
  recordStageClearAchievements({ stageMaxTurns: 5 });

  const baseProfile = createDefaultProfileSave();
  const belowRes = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  for (const id of ['ach_12', 'ach_13', 'ach_17', 'ach_20', 'ach_21', 'ach_26']) {
    assert.equal(belowRes.profile.unlockedAchievements.includes(id), false, `${id}: 閾値未満では未達成`);
  }

  // UNDO スナップショットを取得して追加カウント → UNDO で正確に巻き戻ること
  const snap = captureGameStateSnapshot();
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 0 } });
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 0, z: 1 } });
  recordGoalTrickAchievements({ type: 'rotate', angle: 180 });
  recordGoalTrickAchievements({ type: 'reflect', axisType: '-' });
  recordGoalTrickAchievements({ type: 'reflect', axisType: '\\' });
  assert.equal(gameState.runTrickRecords['horizontal_only_goal_in_run'], 3);
  assert.equal(gameState.runTrickRecords['vertical_only_goal_in_run'], 3);
  assert.equal(gameState.runTrickRecords['rotate180_goal_in_run'], 2);
  assert.equal(gameState.runTrickRecords['ortho_mirror_goal_in_run'], 5);
  assert.equal(gameState.runTrickRecords['diag_mirror_goal_in_run'], 2);

  restoreGameStateSnapshot(snap);
  assert.equal(gameState.runTrickRecords['horizontal_only_goal_in_run'], 2, 'UNDO で horizontal_only_goal_in_run が巻き戻る');
  assert.equal(gameState.runTrickRecords['vertical_only_goal_in_run'], 2, 'UNDO で vertical_only_goal_in_run が巻き戻る');
  assert.equal(gameState.runTrickRecords['rotate180_goal_in_run'], 1, 'UNDO で rotate180_goal_in_run が巻き戻る');
  assert.equal(gameState.runTrickRecords['ortho_mirror_goal_in_run'], 4, 'UNDO で ortho_mirror_goal_in_run が巻き戻る');
  assert.equal(gameState.runTrickRecords['diag_mirror_goal_in_run'], 1, 'UNDO で diag_mirror_goal_in_run が巻き戻る');

  // 再度閾値に到達させて全6件が解除されることを確認
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 0 } });
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 0, z: 1 } });
  recordGoalTrickAchievements({ type: 'rotate', angle: 180 });
  recordGoalTrickAchievements({ type: 'reflect', axisType: '|' });
  recordGoalTrickAchievements({ type: 'reflect', axisType: '\\' });
  recordStageClearAchievements({ stageMaxTurns: 5 }); // 3回目

  const reachedRes = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  for (const id of ['ach_12', 'ach_13', 'ach_17', 'ach_20', 'ach_21', 'ach_26']) {
    assert.equal(reachedRes.profile.unlockedAchievements.includes(id), true, `${id}: 閾値到達で解除される`);
  }

  // 中断セーブ往復および旧中断セーブ（未定義項目）の0補完確認
  const runSave = createRunSaveSnapshot({ location: 'map', difficulty: 'normal' });
  gameState.runTrickRecords = {};
  gameState.runTotalNoTranslateClears = 0;
  applyRunSaveToGameState(runSave);
  assert.equal(gameState.runTrickRecords['horizontal_only_goal_in_run'], 3);
  assert.equal(gameState.runTrickRecords['under_par>=3_in_run'], 3);

  const legacyRunSave = createRunSaveSnapshot({ location: 'map', difficulty: 'normal' });
  legacyRunSave.state.runTrickRecords = { horizontal_only_goal: true };
  delete legacyRunSave.state.runTotalNoTranslateClears;
  applyRunSaveToGameState(legacyRunSave);
  assert.equal(gameState.runTrickRecords['horizontal_only_goal_in_run'], 0);
  assert.equal(gameState.runTrickRecords['under_par>=3_in_run'], 0);
  assert.equal(gameState.runTotalNoTranslateClears, 0);
});

test('[Test 4] ach_18（1T回転4回）・ach_19（回転→対称ゴール）・ach_25（1T3ゴール）の境界検証', () => {
  initTestState(1, false, 1);
  const baseProfile = createDefaultProfileSave();

  // ach_18: 回転3回では未達成、4回で達成
  const rotCard = createCardInstance(28, 'rot_test');
  for (let i = 0; i < 3; i++) {
    applyCardPlayedSkillTriggers(rotCard, 1);
  }
  assert.equal(gameState.runTrickRecords['rotate_uses_in_turn'], 3);
  const rot3Res = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(rot3Res.profile.unlockedAchievements.includes('ach_18'), false, 'ach_18: 回転3回では未達成');

  applyCardPlayedSkillTriggers(rotCard, 1);
  assert.equal(gameState.runTrickRecords['rotate_uses_in_turn'], 4);
  const rot4Res = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(rot4Res.profile.unlockedAchievements.includes('ach_18'), true, 'ach_18: 回転4回で達成');

  // ach_19: 回転→平行ゴールは未達成、回転→対称ゴールで達成
  initTestState(1, false, 1);
  gameState.usedRotateThisTurn = true;
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 2, z: 0 } });
  assert.equal(gameState.runTrickRecords['rotate_then_mirror_goal'], undefined, 'ach_19: 回転→平行では記録されない');

  recordGoalTrickAchievements({ type: 'reflect', axisType: '-' });
  assert.equal(gameState.runTrickRecords['rotate_then_mirror_goal'], true, 'ach_19: 回転→対称ゴールで記録される');
  const ach19Res = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(ach19Res.profile.unlockedAchievements.includes('ach_19'), true);

  // ach_25: 1T2枚ゴールでは未達成、3枚ゴールで達成
  initTestState(1, false, 1);
  gameState.goalsThisTurn = 2;
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 1 } });
  const g2Res = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(g2Res.profile.unlockedAchievements.includes('ach_25'), false, 'ach_25: 2ゴールでは未達成');

  gameState.goalsThisTurn = 3;
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 1 } });
  const g3Res = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(g3Res.profile.unlockedAchievements.includes('ach_25'), true, 'ach_25: 3ゴールで達成');
});

test('[Test 5] ach_34（汚染領域からの生還）: ボス勝利時に山札・手札・捨て札の状態異常合計5枚未達成・6枚達成・通常戦は未達成', () => {
  const baseProfile = createDefaultProfileSave();
  const mkStatus = (id, temporary = false) => ({ id, '種類': '状態異常', temporary });

  // 通常ステージ勝利では6枚あっても記録されない
  initTestState(1, false, 1);
  gameState.drawPile = [mkStatus(100, false), mkStatus(101, true)];
  gameState.handCards = [{ userData: mkStatus(102, false) }, { userData: mkStatus(103, true) }];
  gameState.discardPile = [mkStatus(104, false), mkStatus(106, true)];
  assert.equal(countStatusCardsInBattle(), 6);
  recordStageClearAchievements({ stageMaxTurns: 5 });
  assert.equal(gameState.runTrickRecords['boss_win_status_count'], undefined, 'ach_34: 通常ステージでは記録されない');

  // ボス勝利時に5枚（永続＋一時合算）→ 未達成
  initTestState(1, true, 1);
  gameState.drawPile = [mkStatus(100, false), mkStatus(101, true)];
  gameState.handCards = [{ userData: mkStatus(102, false) }];
  gameState.discardPile = [mkStatus(104, false), mkStatus(106, true)];
  recordStageClearAchievements({ stageMaxTurns: 10 });
  assert.equal(gameState.runTrickRecords['boss_win_status_count'], 5);
  const res5 = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(res5.profile.unlockedAchievements.includes('ach_34'), false, 'ach_34: 5枚では未達成');

  // ボス勝利時に6枚（永続＋一時合算）→ 達成
  gameState.discardPile.push(mkStatus(108, true));
  recordStageClearAchievements({ stageMaxTurns: 10 });
  assert.equal(gameState.runTrickRecords['boss_win_status_count'], 6);
  const res6 = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(res6.profile.unlockedAchievements.includes('ach_34'), true, 'ach_34: 6枚で達成');
});

test('[Test 6] ach_35（迎撃防壁の連続突破）: ハード3回未達成・4回達成、および累計系8件の新閾値進捗確認', () => {
  const baseProfile = createDefaultProfileSave();

  const res3 = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { hard_clears_in_run: 3 },
  });
  assert.equal(res3.profile.unlockedAchievements.includes('ach_35'), false, 'ach_35: ハード3回では未達成');

  const res4 = applyRunResultToProfile(baseProfile, {
    difficulty: 1,
    isVictory: true,
    tricks: { hard_clears_in_run: 4 },
  });
  assert.equal(res4.profile.unlockedAchievements.includes('ach_35'), true, 'ach_35: ハード4回で達成');

  // 累計系8件 + ach_14 の進捗目標値確認
  const expectedTargets = {
    ach_14: 5,
    ach_36: 50,
    ach_37: 250,
    ach_38: 400,
    ach_39: 80,
    ach_40: 40,
    ach_42: 30,
    ach_43: 1500,
    ach_44: 30,
  };
  for (const [id, target] of Object.entries(expectedTargets)) {
    const prog = getAchievementProgress(id, baseProfile);
    assert.deepEqual(prog, { current: 0, target }, `${id} の目標値が ${target} であること`);
  }
});

test('[Test 7] ach_31・ach_32・既存セーブデータ互換（totalNoTranslateClears 未定義・旧実績解除済み維持）', () => {
  // ach_31: 手札ゼロクリア
  initTestState(1, false, 1);
  gameState.handCards = [{ userData: { id: 1 } }, { userData: { id: 2 } }];
  gameState.clearedWithEmptyHandInStage = true;
  recordStageClearAchievements({ stageMaxTurns: 5 });
  assert.equal(gameState.runTrickRecords['clear_with_empty_hand'], true);

  // ach_32: HP3以下でボス勝利（minDiff=4）
  initTestState(1, true, 4);
  gameState.currentHP = 3;
  recordStageClearAchievements({ stageMaxTurns: 10 });
  assert.equal(gameState.runTrickRecords['win_hard_or_boss_hp'], 3);
  const res32Diff3 = applyRunResultToProfile(createDefaultProfileSave(), {
    difficulty: 3,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(res32Diff3.profile.unlockedAchievements.includes('ach_32'), false, 'ach_32: 難易度3では未達成');
  const res32Diff4 = applyRunResultToProfile(createDefaultProfileSave(), {
    difficulty: 4,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(res32Diff4.profile.unlockedAchievements.includes('ach_32'), true, 'ach_32: 難易度4で達成');

  // 既存セーブデータ（totalNoTranslateClears 未定義・旧実績解除済み）の正規化＆再評価互換
  const legacyRaw = {
    version: 1,
    xp: 120,
    clearCount: 2,
    unlockedAchievements: ['ach_14', 'ach_15', 'ach_36'],
    stats: {
      totalGoals: 32, // 旧閾値30は満たすが新閾値50は未満
      trickRecords: {
        single_card_translate_clear: { max: 1, min: 1 },
        long_translate_goal: { max: 8, min: 8 },
      },
    },
  };
  const normalized = normalizeProfileSave(legacyRaw);
  assert.equal(normalized.stats.totalNoTranslateClears, 0, '未定義の totalNoTranslateClears が 0 補完される');
  assert.deepEqual(normalized.unlockedAchievements, ['ach_14', 'ach_15', 'ach_36'], '既解除実績IDが維持される');
  // 既解除実績の報酬（ach_14 -> カード15, ach_15 -> カード23, ach_36 -> カード19,20）も維持・補完される
  for (const cid of [15, 19, 20, 23]) {
    assert.ok(normalized.unlockedCardIds.includes(cid), `既解除実績の報酬カードID=${cid}が維持される`);
  }
  const reEvaluated = evaluateAndUnlockAchievements(normalized);
  assert.deepEqual(reEvaluated.profile.unlockedAchievements, ['ach_14', 'ach_15', 'ach_36']);
  assert.equal(reEvaluated.newlyUnlocked.length, 0);
});

test('[Test 8] スキル24『チェインサージ』: 未所持 vs 所持の1〜4ゴール単発/累計ダメージ（案A）と重複上限+1', () => {
  const skill24 = SKILL_MASTER.find((s) => s.id === 24);
  assert.ok(skill24, 'SKILL_MASTER に ID 24 が存在する');
  assert.equal(skill24['スキル名'], 'チェインサージ');
  assert.equal(skill24['レアリティ'], 'rare');
  assert.equal(skill24.isDefault, false);

  // 未所持: 単発 1/2/3/4, 累計 1/3/6/10
  initTestState(1, true, 4);
  gameState.ownedSkills = [];
  const noSkillDmg = [1, 2, 3, 4].map((g) => calculateGoalEnemyDamage(g));
  assert.deepEqual(noSkillDmg.map((r) => r.damage), [1, 2, 3, 4]);
  assert.deepEqual(noSkillDmg.map((r) => r.chainSurgeBonus), [0, 0, 0, 0]);
  assert.equal(noSkillDmg.reduce((s, r) => s + r.damage, 0), 10);

  // 所持(1個): 単発 1/3/4/5, 累計 1/4/8/13
  gameState.ownedSkills = [{ id: 24 }];
  const withSkillDmg = [1, 2, 3, 4].map((g) => calculateGoalEnemyDamage(g));
  assert.deepEqual(withSkillDmg.map((r) => r.damage), [1, 3, 4, 5]);
  assert.deepEqual(withSkillDmg.map((r) => r.chainSurgeBonus), [0, 1, 1, 1]);
  assert.equal(withSkillDmg.reduce((s, r) => s + r.damage, 0), 13);

  // 万一ID 24が複数混入していても加算上限は+1（乗算されない）
  gameState.ownedSkills = [{ id: 24 }, { id: 24 }, { id: 24 }];
  const dupSkillDmg = [1, 2, 3, 4].map((g) => calculateGoalEnemyDamage(g));
  assert.deepEqual(dupSkillDmg.map((r) => r.damage), [1, 3, 4, 5]);
  assert.deepEqual(dupSkillDmg.map((r) => r.chainSurgeBonus), [0, 1, 1, 1]);
  assert.equal(dupSkillDmg.reduce((s, r) => s + r.damage, 0), 13);
});

test('[Test 9] ach_52『クアッド・シンクロゴール』: 難易度ゲート・SIM-00除外・最終撃破ターン・UNDO巻き戻し', () => {
  const ach52 = getAch('ach_52');
  assert.equal(ach52.category, 'バトル技巧・学習達成');
  assert.equal(ach52.conditionType, 'battle_trick');
  assert.equal(ach52.conditionParam, 'goals_in_turn>=4');
  assert.equal(ach52.minDiff, 4);
  assert.deepEqual(ach52.rewards, [{ type: 'skill', id: 24, name: 'チェインサージ' }]);

  const baseProfile = createDefaultProfileSave();
  // 過去に難易度5をクリア済みでも、難易度3やSIM-00のランでは解除されない
  const clearedDiff5Profile = normalizeProfileSave({
    ...baseProfile,
    stats: { ...baseProfile.stats, maxClearedDifficulty: 5 },
  });

  // SIM-00 (difficulty=0) での4ゴール → 不発
  initTestState(1, true, 0);
  gameState.goalsThisTurn = 4;
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 0 } });
  const simRes = applyRunResultToProfile(clearedDiff5Profile, {
    difficulty: 0,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(simRes.profile.unlockedAchievements.includes('ach_52'), false, 'SIM-00では不発');
  assert.equal(simRes.profile.unlockedSkillIds.includes(24), false);

  // 難易度3での4ゴール → 不発
  initTestState(1, true, 3);
  gameState.goalsThisTurn = 4;
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 0 } });
  const diff3Res = applyRunResultToProfile(clearedDiff5Profile, {
    difficulty: 3,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(diff3Res.profile.unlockedAchievements.includes('ach_52'), false, '難易度3では不発');
  assert.equal(diff3Res.profile.unlockedSkillIds.includes(24), false);

  // 難易度4での3ゴール → 不発
  initTestState(1, true, 4);
  gameState.goalsThisTurn = 3;
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 0 } });
  const goal3Res = applyRunResultToProfile(baseProfile, {
    difficulty: 4,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(goal3Res.profile.unlockedAchievements.includes('ach_52'), false, '3ゴールでは不発');

  // UNDO巻き戻し: 3ゴール目でスナップショット → 4ゴール目(最終撃破) → UNDO復元で未達成に戻る
  const snapAt3 = captureGameStateSnapshot();
  gameState.bossCurrentHP = 5;
  gameState.goalsThisTurn = 4;
  gameState.bossGoalsThisTurn = 4;
  recordGoalTrickAchievements({ type: 'translate', executedVec: { x: 1, z: 0 } });
  const dmg4 = calculateGoalEnemyDamage(gameState.bossGoalsThisTurn).damage;
  gameState.bossCurrentHP = Math.max(0, gameState.bossCurrentHP - dmg4);
  assert.equal(gameState.runTrickRecords['goals_in_turn'], 4, '最終撃破ターンでもgoals_in_turn=4が記録される');

  // 最終撃破後の recordStageClearAchievements を挟んでも記録が失われない
  recordStageClearAchievements({ stageMaxTurns: 15 });
  assert.equal(gameState.runTrickRecords['goals_in_turn'], 4);
  const diff4Res = applyRunResultToProfile(baseProfile, {
    difficulty: 4,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(diff4Res.profile.unlockedAchievements.includes('ach_52'), true, '難易度4・1T4ゴールで達成');
  assert.equal(diff4Res.profile.unlockedSkillIds.includes(24), true, '報酬スキル24が開放される');

  // UNDO復元 → goalsThisTurn と runTrickRecords.goals_in_turn が3へ戻り未達成
  restoreGameStateSnapshot(snapAt3);
  assert.equal(gameState.goalsThisTurn, 3);
  assert.equal(gameState.runTrickRecords['goals_in_turn'], 3);
  const undoRes = applyRunResultToProfile(baseProfile, {
    difficulty: 4,
    isVictory: true,
    tricks: { ...gameState.runTrickRecords },
  });
  assert.equal(undoRes.profile.unlockedAchievements.includes('ach_52'), false, 'UNDO巻き戻し後は未達成');
});

test('[Test 10] スキル61『マルチタスク』: 識別・除外・1T1回・次Tリセット・ゴール消滅・UNDO・ach_31保護・重複上限', () => {
  const skill61 = SKILL_MASTER.find((s) => s.id === 61);
  assert.ok(skill61, 'SKILL_MASTER に ID 61 が存在する');
  assert.equal(skill61['スキル名'], 'マルチタスク');
  assert.equal(skill61['レアリティ'], 'strange');
  assert.equal(skill61.isDefault, false);
  assert.equal(skill61['スキル効果'], '1ターンに3つの異なるパネルを移動させると、カードを1枚ドローし、エナジー+1（1ターンに1回）');

  // areVertexSetsEqual の境界確認（順序不問・SNAP_EPS・対称不変 vs 座標変化）
  const rectBefore = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 0, z: 1 }];
  const rectRot180SameSet = [{ x: 2, z: 1 }, { x: 0, z: 1 }, { x: 0, z: 0 }, { x: 2, z: 0 }];
  const rectEpsJitter = [{ x: 2 + 1e-7, z: 1 - 1e-7 }, { x: 0, z: 1 }, { x: -1e-7, z: 0 }, { x: 2, z: 0 }];
  const rectTranslated = [{ x: 1, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 1 }, { x: 1, z: 1 }];
  const triIsoBefore = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 1, z: 2 }];
  const triIsoMirrorSame = [{ x: 2, z: 0 }, { x: 0, z: 0 }, { x: 1, z: 2 }];
  const triIsoRot90Changed = [{ x: 0, z: 0 }, { x: 0, z: 2 }, { x: -2, z: 1 }];
  assert.equal(areVertexSetsEqual(rectBefore, rectBefore), true, '平行移動(0,0)は頂点集合同一');
  assert.equal(areVertexSetsEqual(rectBefore, rectRot180SameSet), true, '点対称180°回転は頂点集合同一');
  assert.equal(areVertexSetsEqual(rectBefore, rectEpsJitter), true, 'SNAP_EPS以内の丸め誤差は同一扱い');
  assert.equal(areVertexSetsEqual(triIsoBefore, triIsoMirrorSame), true, '線対称反転は頂点集合同一');
  assert.equal(areVertexSetsEqual(rectBefore, rectTranslated), false, '平行移動ありは頂点集合変化');
  assert.equal(areVertexSetsEqual(triIsoBefore, triIsoRot90Changed), false, '頂点集合が変化する回転は別扱い');

  let drawCount = 0;
  let flashIds = [];
  initTestState(1, false, 4);
  bindBattleRuleHooks({
    drawCard: () => { drawCount += 1; gameState.handCards.push({ userData: createCardInstance(7, 'drawn') }); return true; },
    flashSkillHUD: (id) => { flashIds.push(id); },
    updateEnergyUI: () => {},
    refreshAllHandCardVisuals: () => {},
    updateCardPositions: () => {},
  });
  gameState.ownedSkills = [{ id: 61 }];
  gameState.currentEnergy = 2;

  // 同一パネルを1ターンに3回移動 → 不発
  const translateCard = { id: 7, type: 'translate' };
  recordMovedPanelForMultitask('panel_0', translateCard, { vertexSetChanged: true });
  recordMovedPanelForMultitask('panel_0', translateCard, { vertexSetChanged: true });
  recordMovedPanelForMultitask('panel_0', translateCard, { vertexSetChanged: true });
  assert.deepEqual(gameState.movedPanelUidsThisTurn, ['panel_0']);
  assert.equal(checkMultitaskTrigger([]), false);
  assert.equal(drawCount, 0);
  assert.equal(gameState.currentEnergy, 2);

  // 転送（ID 60）・0移動・対称不変移動は除外
  assert.equal(recordMovedPanelForMultitask('panel_1', { id: 60, type: 'special' }, { vertexSetChanged: true }), false);
  assert.equal(recordMovedPanelForMultitask('panel_1', translateCard, { vertexSetChanged: !areVertexSetsEqual(rectBefore, rectBefore) }), false);
  assert.equal(recordMovedPanelForMultitask('panel_1', { id: 29, type: 'rotate' }, { vertexSetChanged: !areVertexSetsEqual(rectBefore, rectRot180SameSet) }), false);
  assert.equal(recordMovedPanelForMultitask('panel_1', { id: 37, type: 'reflect' }, { vertexSetChanged: !areVertexSetsEqual(triIsoBefore, triIsoMirrorSame) }), false);
  assert.deepEqual(gameState.movedPanelUidsThisTurn, ['panel_0']);

  // 2枚目移動（頂点集合変化あり）→ まだ不発
  recordMovedPanelForMultitask('panel_1', { id: 28, type: 'rotate' }, { vertexSetChanged: !areVertexSetsEqual(triIsoBefore, triIsoRot90Changed) });
  assert.equal(checkMultitaskTrigger([]), false);
  assert.equal(drawCount, 0);

  // 2枚移動時点でUNDOスナップショット取得
  const snapAt2 = captureGameStateSnapshot();
  assert.equal(Array.isArray(snapAt2.movedPanelUidsThisTurn), true, 'Setではなく配列でスナップショット保存');

  // 3枚目移動（ゴール同時消滅するパネルでも削除前記録でカウント対象）→ 発動
  recordMovedPanelForMultitask('panel_2', translateCard, { vertexSetChanged: true });
  const logs = [];
  assert.equal(checkMultitaskTrigger(logs), true);
  assert.equal(gameState.multitaskTriggeredThisTurn, true);
  assert.equal(drawCount, 1);
  assert.equal(gameState.currentEnergy, 3);
  assert.deepEqual(flashIds, [61]);
  assert.ok(logs.some((l) => l.includes('マルチタスク')));

  // 4枚目移動では再発動しない（1ターン1回）
  recordMovedPanelForMultitask('panel_3', translateCard, { vertexSetChanged: true });
  assert.equal(checkMultitaskTrigger(logs), false);
  assert.equal(drawCount, 1);
  assert.equal(gameState.currentEnergy, 3);

  // UNDO巻き戻しで movedPanelUidsThisTurn と multitaskTriggeredThisTurn が復元される
  restoreGameStateSnapshot(snapAt2);
  assert.deepEqual(gameState.movedPanelUidsThisTurn, ['panel_0', 'panel_1']);
  assert.equal(gameState.multitaskTriggeredThisTurn, false);
  assert.equal(gameState.currentEnergy, 2);

  // 万一ID 61が重複しても発動は1回・ドロー1・エナジー+1
  drawCount = 0;
  gameState.ownedSkills = [{ id: 61 }, { id: 61 }];
  recordMovedPanelForMultitask('panel_2', translateCard, { vertexSetChanged: true });
  assert.equal(checkMultitaskTrigger([]), true);
  assert.equal(drawCount, 1);
  assert.equal(gameState.currentEnergy, 3);

  // 次ターン開始時にリセットされる
  resetTurnSkillFlags();
  assert.deepEqual(gameState.movedPanelUidsThisTurn, []);
  assert.equal(gameState.multitaskTriggeredThisTurn, false);

  // 最終ゴール（クリア確定）時はスキップされ、ach_31（「手札ゼロからの逆転」）を汚染しない
  drawCount = 0;
  gameState.handCards = [];
  gameState.clearedWithEmptyHandInStage = true;
  recordMovedPanelForMultitask('panel_0', translateCard, { vertexSetChanged: true });
  recordMovedPanelForMultitask('panel_1', translateCard, { vertexSetChanged: true });
  recordMovedPanelForMultitask('panel_2', translateCard, { vertexSetChanged: true });
  assert.equal(checkMultitaskTrigger([], { skipTrigger: true }), false);
  assert.equal(drawCount, 0);
  assert.equal(gameState.handCards.length, 0);
  assert.equal(gameState.clearedWithEmptyHandInStage, true);
});

test('[Test 11] スキル62『エナジーハーベスト』: 通常/ハード/ボス全ゴール・転送ゴール・回数無制限・重複上限+1・UNDO', () => {
  const skill62 = SKILL_MASTER.find((s) => s.id === 62);
  assert.ok(skill62, 'SKILL_MASTER に ID 62 が存在する');
  assert.equal(skill62['スキル名'], 'エナジーハーベスト');
  assert.equal(skill62['レアリティ'], 'rare');
  assert.equal(skill62.isDefault, false);
  assert.equal(skill62['スキル効果'], 'パネルがゴールするたび、エナジー+1');

  let flashIds = [];
  initTestState(1, false, 4);
  bindBattleRuleHooks({
    flashSkillHUD: (id) => { flashIds.push(id); },
    updateEnergyUI: () => {},
  });
  gameState.ownedSkills = [{ id: 62 }];
  gameState.currentEnergy = 1;

  // 通常ノード・ハードノード・ボスノードの各ゴールで毎回+1（回数無制限）
  for (const nodeType of ['normal', 'hard', 'boss']) {
    gameState.currentMapNodeType = nodeType;
    gameState.isBossStage = nodeType === 'boss';
    const logs = [];
    assert.equal(triggerEnergyHarvestOnGoal(logs), 1, `${nodeType} で発動`);
    assert.ok(logs.some((l) => l.includes('エナジーハーベスト')));
  }
  assert.equal(gameState.currentEnergy, 4);

  // 同一ターン2回目・3回目も制限なく発動（転送ゴール相当も除外されない）
  const snapBeforeGoal = captureGameStateSnapshot();
  assert.equal(triggerEnergyHarvestOnGoal([]), 1);
  assert.equal(triggerEnergyHarvestOnGoal([]), 1);
  assert.equal(gameState.currentEnergy, 6);

  // UNDO巻き戻しでエナジー加算が復元される
  restoreGameStateSnapshot(snapBeforeGoal);
  assert.equal(gameState.currentEnergy, 4);

  // 万一ID 62が複数混入しても乗算せず+1固定
  gameState.ownedSkills = [{ id: 62 }, { id: 62 }, { id: 62 }];
  assert.equal(triggerEnergyHarvestOnGoal([]), 1);
  assert.equal(gameState.currentEnergy, 5);
  assert.ok(flashIds.includes(62));
});

test('[Test 12] ach_53『コンボマスター』: 敵HPあり限定・SIM-00除外・UNDO・二重加算防止・49/50境界・旧セーブ補完', () => {
  const ach53 = getAch('ach_53');
  assert.equal(ach53.category, '累計・プレイ統計');
  assert.equal(ach53.name, 'コンボマスター');
  assert.equal(ach53.conditionType, 'cumulative');
  assert.equal(ach53.conditionParam, 'total_combo_bonuses>=50');
  assert.equal(ach53.systemUnlock, null);
  assert.deepEqual(ach53.rewards, [
    { type: 'skill', id: 61, name: 'マルチタスク' },
    { type: 'skill', id: 62, name: 'エナジーハーベスト' },
  ]);

  // 通常ノード・ハードノードでは同ターン2ゴール以上でも +0
  initTestState(1, false, 4);
  gameState.currentMapNodeType = 'normal';
  gameState.runTotalComboBonuses = 0;
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: false, goalsCount: 2 }), 0);
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: false, goalsCount: 3 }), 0);
  assert.equal(gameState.comboBonusesInBattle, 0);
  gameState.currentMapNodeType = 'hard';
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: false, goalsCount: 4 }), 0);
  assert.equal(gameState.comboBonusesInBattle, 0);

  // SIM-00（難易度0）ではボス戦でも +0
  initTestState(1, true, 0);
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: 2 }), 0);
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: 4 }), 0);
  assert.equal(gameState.comboBonusesInBattle, 0);

  // ボス戦（敵HPあり）: 1G=+0, 2G=+1, 3G=+2, 4G=+3
  initTestState(1, true, 1);
  gameState.runTotalComboBonuses = 0;
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: 1 }), 0);
  assert.equal(gameState.comboBonusesInBattle, 0);
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: 2 }), 1);
  assert.equal(gameState.comboBonusesInBattle, 1);

  const snapAfter2 = captureGameStateSnapshot();
  assert.equal(recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: 3 }), 1);
  assert.equal(gameState.comboBonusesInBattle, 2);

  // UNDO巻き戻しで comboBonusesInBattle が復元される
  restoreGameStateSnapshot(snapAfter2);
  assert.equal(gameState.comboBonusesInBattle, 1);

  // 4ゴール目相当まで加算して合計3（2G:+1, 3G:+1, 4G:+1）
  recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: 3 });
  recordComboBonusInBattle({ isEnemyHpBattle: true, goalsCount: 4 });
  assert.equal(gameState.comboBonusesInBattle, 3);

  // ステージ終了時の転記で二重加算されない
  assert.equal(commitBattleComboBonusesToRun(), 3);
  assert.equal(gameState.runTotalComboBonuses, 3);
  assert.equal(gameState.comboBonusesInBattle, 0);
  assert.equal(commitBattleComboBonusesToRun(), 0);
  assert.equal(gameState.runTotalComboBonuses, 3);

  // 旧セーブ（totalComboBonuses 欠損）読込時に 0 補完される
  const legacyProfile = normalizeProfileSave({ version: 1, xp: 0, stats: {} });
  assert.equal(legacyProfile.stats.totalComboBonuses, 0);

  // 累計49では未解除、50で解除されスキル61/62が報酬取得対象になる
  const res49 = applyRunResultToProfile(legacyProfile, {
    difficulty: 1,
    isVictory: true,
    cumulative: { totalComboBonuses: 49 },
  });
  assert.equal(res49.profile.stats.totalComboBonuses, 49);
  assert.equal(res49.profile.unlockedAchievements.includes('ach_53'), false);
  assert.equal(res49.profile.unlockedSkillIds.includes(61), false);
  assert.equal(res49.profile.unlockedSkillIds.includes(62), false);

  const res50 = applyRunResultToProfile(res49.profile, {
    difficulty: 1,
    isVictory: true,
    cumulative: { totalComboBonuses: 1 },
  });
  assert.equal(res50.profile.stats.totalComboBonuses, 50);
  assert.equal(res50.profile.unlockedAchievements.includes('ach_53'), true);
  assert.equal(res50.profile.unlockedSkillIds.includes(61), true);
  assert.equal(res50.profile.unlockedSkillIds.includes(62), true);
});
