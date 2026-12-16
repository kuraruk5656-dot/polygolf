// tests/trick-achievements.test.mjs
// 実績アンロック曲線（v3確定版）の判定ロジック・境界値・UNDO・セーブ復元互換を自動検証する回帰テスト

import test from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENT_MASTER, STAGE_DATA } from '../src/masters.js';
import {
  gameState,
  PHASE,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
} from '../src/state.js';
import {
  bindBattleRuleHooks,
  resetStageSkillFlags,
  updateTrickRecord,
  countStatusCardsInBattle,
  recordGoalTrickAchievements,
  recordStageClearAchievements,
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
