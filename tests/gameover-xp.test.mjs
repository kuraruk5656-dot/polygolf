import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAMEOVER_XP_CONFIG,
  calculateGameOverXp,
  calculateRunXpBreakdown,
  applyRunResultToProfile,
  createDefaultProfileSave,
  calculateHackerRankInfo,
  hasBrowserSaveData,
  saveProfileToStorage,
  resetAllSaveData,
  getRankMaxMissionDifficulty,
  getMissionDifficultyCap,
} from '../src/save-profile.js';
import { HACKER_RANK_TABLE } from '../src/masters.js';

test('検収1: 難易度 0（SIM-00）で敗北時は gainedXp === 0 かつ isSimulator === true、プロフィール無変更', () => {
  const res = calculateGameOverXp({
    difficulty: 0,
    contractId: 'ctr_01',
    bossRuleIds: ['rule_02'],
    totalFloors: 12,
    clearedFloors: 11,
    clearedHardCount: 2,
    clearedBattleCount: 8,
    underParBattleCount: 8,
  });

  assert.equal(res.isSimulator, true);
  assert.equal(res.gainedXp, 0);
  assert.equal(res.targetClearXp, 0);
  assert.equal(res.supportXpMult, 1.0);
  assert.equal(res.firstClearBonusXp, 0);
  assert.equal(res.bonusCredits, 0);

  const initial = createDefaultProfileSave();
  initial.xp = 250;
  initial.bestFloor = 5;
  initial.stats.totalRuns = 3;
  const applied = applyRunResultToProfile(initial, {
    isVictory: false,
    earnedXp: 999,
    difficulty: 0,
    reachedFloor: 12,
    totalFloors: 12,
    stagesClearedDelta: 10,
  });

  assert.equal(applied.profile.xp, 250);
  assert.equal(applied.profile.bestFloor, 5);
  assert.equal(applied.profile.stats.totalRuns, 3);
  assert.equal(applied.profile.runHistory.length, 0);
  assert.equal(applied.newlyUnlocked.length, 0);
});

test('検収2: 難易度 1 の 1F で敗北（clearedFloors = 0）時は gainedXp === 0', () => {
  const res = calculateGameOverXp({
    difficulty: 1,
    contractId: 'ctr_01',
    bossRuleIds: ['rule_05'],
    totalFloors: 12,
    clearedFloors: 0,
    clearedHardCount: 0,
    clearedBattleCount: 0,
    underParBattleCount: 0,
  });

  assert.equal(res.isSimulator, false);
  assert.equal(res.floorRate, 0);
  assert.equal(res.hardRate, 0);
  assert.equal(res.underParRate, 0);
  assert.equal(res.appliedRate, 0);
  assert.equal(res.gainedXp, 0);
});

test('検収3: 難易度 10 最終階層到達後敗北（ctr_23 + 極高/高/中ボス条件 + sup_19/sup_22無視）で gainedXp === 815', () => {
  // ctr_23: xpMult 1.08, rule_02(極高:1.30), rule_01(高:1.20), rule_04(中:1.10)
  // SEC-10 baseClearXp: 1100 -> targetClearXp = floor(1100 * 1.08 * 1.716) = 2038 -> floor(2038 * 0.40) = 815
  const goRes = calculateGameOverXp({
    difficulty: 10,
    contractId: 'ctr_23',
    bossRuleIds: ['rule_02', 'rule_01', 'rule_04'],
    totalFloors: 18,
    clearedFloors: 17,
    clearedHardCount: 3,
    clearedBattleCount: 12,
    underParBattleCount: 12,
  });

  assert.equal(goRes.isSimulator, false);
  assert.equal(goRes.baseClearXp, 1100);
  assert.equal(goRes.flavorXpMult, 1.08);
  assert.ok(Math.abs(goRes.bossRuleMult - 1.716) < 1e-9);
  assert.equal(goRes.targetClearXp, 2038);
  assert.equal(goRes.floorRate, GAMEOVER_XP_CONFIG.floorWeight);
  assert.equal(goRes.hardRate, GAMEOVER_XP_CONFIG.hardMaxWeight);
  assert.equal(goRes.underParRate, GAMEOVER_XP_CONFIG.underParMaxWeight);
  assert.equal(goRes.appliedRate, GAMEOVER_XP_CONFIG.maxRate);
  assert.equal(goRes.supportXpMult, 1.0);
  assert.equal(goRes.firstClearBonusXp, 0);
  assert.equal(goRes.bonusCredits, 0);
  assert.equal(goRes.gainedXp, 815);

  // calculateRunXpBreakdown 経由でも sup_19・sup_22 や初回ボーナスを無視して 815 XP となること
  const breakdown = calculateRunXpBreakdown({
    isVictory: false,
    difficulty: 10,
    contractId: 'ctr_23',
    bossRuleIds: ['rule_02', 'rule_01', 'rule_04'],
    activeUpgradeIds: ['sup_19', 'sup_22'],
    totalFloors: 18,
    clearedFloors: 17,
    clearedHardCount: 3,
    clearedBattleCount: 12,
    underParBattleCount: 12,
    profile: { stats: { maxClearedDifficulty: 0 } },
  });

  assert.equal(breakdown.totalXp, 815);
  assert.equal(breakdown.supportMult, 1);
  assert.equal(breakdown.firstBonus, 0);
  assert.equal(breakdown.gameOverXp.gainedXp, 815);
  assert.equal(breakdown.items.some((row) => row.key === 'boss'), true);
});

test('ボス到達前敗北時はボス目標倍率を計算・リザルト内訳から除外する', () => {
  const preBoss = calculateGameOverXp({
    difficulty: 10,
    contractId: 'ctr_23',
    bossRuleIds: ['rule_02', 'rule_01', 'rule_04'],
    totalFloors: 18,
    clearedFloors: 8,
    clearedHardCount: 1,
    clearedBattleCount: 5,
    underParBattleCount: 5,
    reachedBoss: false,
  });

  assert.equal(preBoss.reachedBoss, false);
  assert.equal(preBoss.bossRuleMult, 1);
  assert.equal(preBoss.targetClearXp, 1188);

  const preBossBreakdown = calculateRunXpBreakdown({
    isVictory: false,
    difficulty: 10,
    contractId: 'ctr_23',
    bossRuleIds: ['rule_02', 'rule_01', 'rule_04'],
    reachedBoss: false,
    totalFloors: 18,
    clearedFloors: 8,
    clearedHardCount: 1,
    clearedBattleCount: 5,
    underParBattleCount: 5,
  });

  assert.equal(preBossBreakdown.bossMult, 1);
  assert.equal(preBossBreakdown.totalXp, preBoss.gainedXp);
  assert.equal(preBossBreakdown.items.some((row) => row.key === 'boss'), false);
});

test('ハッカーランク反映: ach_10 未達成時は Rank 30 上限、達成時は overcapStepXp 刻みで最大 999、降格なし', () => {
  const rank30BaseXp = HACKER_RANK_TABLE.ranks[HACKER_RANK_TABLE.ranks.length - 1].requiredTotalXp;
  const step = HACKER_RANK_TABLE.overcapStepXp;

  const baseProfile = createDefaultProfileSave();
  baseProfile.xp = rank30BaseXp + step * 2;
  baseProfile.rankOvercapUnlocked = false;

  const cappedResult = applyRunResultToProfile(baseProfile, {
    isVictory: false,
    earnedXp: 555,
    difficulty: 10,
    reachedFloor: 18,
    totalFloors: 18,
  });
  assert.equal(cappedResult.newRank, HACKER_RANK_TABLE.maxBaseRank);
  assert.equal(cappedResult.profile.xp, baseProfile.xp + 555);

  const overcapProfile = createDefaultProfileSave();
  overcapProfile.xp = rank30BaseXp + step - 100;
  overcapProfile.rankOvercapUnlocked = true;

  const overcapResult = applyRunResultToProfile(overcapProfile, {
    isVictory: false,
    earnedXp: 555,
    difficulty: 10,
    reachedFloor: 18,
    totalFloors: 18,
  });
  assert.equal(overcapResult.prevRank, 30);
  assert.equal(overcapResult.newRank, 31);
  assert.equal(overcapResult.rankedUp, true);

  const maxCapInfo = calculateHackerRankInfo(rank30BaseXp + step * 5000, { overcapUnlocked: true });
  assert.equal(maxCapInfo.rank, HACKER_RANK_TABLE.maxUnlockedRank);
});

test('hasBrowserSaveData: ストレージのセーブ有無およびリセット後の判定が正しいこと', () => {
  const map = new Map();
  const mockStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };

  assert.equal(hasBrowserSaveData(mockStorage), false);
  saveProfileToStorage(createDefaultProfileSave(), mockStorage);
  assert.equal(hasBrowserSaveData(mockStorage), true);
  resetAllSaveData(mockStorage);
  assert.equal(hasBrowserSaveData(mockStorage), false);
});

test('出現ミッション最大難易度は floor((ランク - 1) / 3) + 1（最大10）かつ実績開放上限でクランプされること', () => {
  assert.equal(getRankMaxMissionDifficulty(1), 1);
  assert.equal(getRankMaxMissionDifficulty(2), 1);
  assert.equal(getRankMaxMissionDifficulty(3), 1);
  assert.equal(getRankMaxMissionDifficulty(4), 2);
  assert.equal(getRankMaxMissionDifficulty(10), 4);
  assert.equal(getRankMaxMissionDifficulty(15), 5);
  assert.equal(getRankMaxMissionDifficulty(16), 6);
  assert.equal(getRankMaxMissionDifficulty(28), 10);
  assert.equal(getRankMaxMissionDifficulty(30), 10);

  const pRank1 = createDefaultProfileSave();
  pRank1.xp = 0; // Rank 1
  assert.equal(getMissionDifficultyCap(pRank1), 1);

  const pRank10 = createDefaultProfileSave();
  pRank10.xp = HACKER_RANK_TABLE.ranks[9].requiredTotalXp; // Rank 10 -> rankCap 4
  assert.equal(getMissionDifficultyCap(pRank10), 4);

  const pRank20NoUnlock = createDefaultProfileSave();
  pRank20NoUnlock.xp = HACKER_RANK_TABLE.ranks[19].requiredTotalXp; // Rank 20 -> rankCap 7, difficultyCap = 7
  assert.equal(getMissionDifficultyCap(pRank20NoUnlock), 7);

  const pRank20Unlocked = { ...pRank20NoUnlock, difficultyCap: 10 }; // Rank 20 -> rankCap 7 でクランプ
  assert.equal(getMissionDifficultyCap(pRank20Unlocked), 7);

  const pRank28Unlocked = {
    ...createDefaultProfileSave(),
    xp: HACKER_RANK_TABLE.ranks[27].requiredTotalXp, // Rank 28 -> rankCap 10
    difficultyCap: 10,
  };
  assert.equal(getMissionDifficultyCap(pRank28Unlocked), 10);
});
