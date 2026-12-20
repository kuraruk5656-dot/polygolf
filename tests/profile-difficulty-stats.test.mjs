import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRunResultToProfile,
  createDefaultProfileSave,
  normalizeProfileSave,
  recordPicksInProfile,
  recordRuleStatsInProfile,
  exportSaveToJsonString,
  parseAndValidateSaveJson,
} from '../src/save-profile.js';
import {
  gameState,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
} from '../src/state.js';

test('初期プロフィールに難易度1〜10のクリア数・連続クリア数と被ダメージ累計が0で初期化される', () => {
  const profile = createDefaultProfileSave();
  assert.equal(profile.stats.totalDamageTaken, 0);
  for (let d = 1; d <= 10; d++) {
    const key = String(d);
    assert.equal(profile.stats.runsByDifficulty[key], 0);
    assert.equal(profile.stats.clearedByDifficulty[key], 0);
    assert.equal(profile.stats.currentStreakByDifficulty[key], 0);
    assert.equal(profile.stats.maxStreakByDifficulty[key], 0);
  }
  assert.equal(profile.stats.runsByDifficulty['0'], undefined);
  assert.equal(profile.stats.clearedByDifficulty['0'], undefined);
});

test('難易度別のクリア数と連続クリア回数（現在・最高）が独立して集計される', () => {
  let profile = createDefaultProfileSave();

  // SEC-01 を3連勝
  for (let i = 0; i < 3; i++) {
    profile = applyRunResultToProfile(profile, {
      isVictory: true,
      difficulty: 1,
      earnedXp: 100,
    }).profile;
  }
  assert.equal(profile.stats.clearedByDifficulty['1'], 3);
  assert.equal(profile.stats.currentStreakByDifficulty['1'], 3);
  assert.equal(profile.stats.maxStreakByDifficulty['1'], 3);

  // SEC-03 で2連勝後に敗北しても SEC-01 の連勝は途切れない
  for (let i = 0; i < 2; i++) {
    profile = applyRunResultToProfile(profile, {
      isVictory: true,
      difficulty: 3,
      earnedXp: 170,
    }).profile;
  }
  profile = applyRunResultToProfile(profile, {
    isVictory: false,
    difficulty: 3,
    earnedXp: 40,
  }).profile;

  assert.equal(profile.stats.clearedByDifficulty['1'], 3);
  assert.equal(profile.stats.currentStreakByDifficulty['1'], 3);
  assert.equal(profile.stats.maxStreakByDifficulty['1'], 3);

  assert.equal(profile.stats.clearedByDifficulty['3'], 2);
  assert.equal(profile.stats.currentStreakByDifficulty['3'], 0);
  assert.equal(profile.stats.maxStreakByDifficulty['3'], 2);

  // SEC-01 で敗北すると現在連勝のみリセットされ、最高連勝は維持される
  profile = applyRunResultToProfile(profile, {
    isVictory: false,
    difficulty: 1,
    earnedXp: 20,
  }).profile;
  assert.equal(profile.stats.clearedByDifficulty['1'], 3);
  assert.equal(profile.stats.currentStreakByDifficulty['1'], 0);
  assert.equal(profile.stats.maxStreakByDifficulty['1'], 3);

  // 再び SEC-01 をクリアすると現在連勝は 1、最高連勝は 3
  profile = applyRunResultToProfile(profile, {
    isVictory: true,
    difficulty: 1,
    earnedXp: 100,
  }).profile;
  assert.equal(profile.stats.runsByDifficulty['1'], 5);
  assert.equal(profile.stats.clearedByDifficulty['1'], 4);
  assert.equal(profile.stats.currentStreakByDifficulty['1'], 1);
  assert.equal(profile.stats.maxStreakByDifficulty['1'], 3);
  assert.equal(profile.stats.runsByDifficulty['3'], 3);
  assert.equal(profile.stats.clearedByDifficulty['3'], 2);
});

test('旧セーブ互換: runsByDifficulty 未定義またはクリア数未満でも clearedByDifficulty 以上に補正される', () => {
  const legacy = createDefaultProfileSave();
  delete legacy.stats.runsByDifficulty;
  legacy.stats.clearedByDifficulty['4'] = 3;
  const normalized = normalizeProfileSave(legacy);
  assert.equal(normalized.stats.runsByDifficulty['4'], 3);
  assert.equal(normalized.stats.clearedByDifficulty['4'], 3);
  assert.equal(normalized.stats.runsByDifficulty['1'], 0);

  const smallerRuns = createDefaultProfileSave();
  smallerRuns.stats.runsByDifficulty['2'] = 1;
  smallerRuns.stats.clearedByDifficulty['2'] = 5;
  const normalized2 = normalizeProfileSave(smallerRuns);
  assert.equal(normalized2.stats.runsByDifficulty['2'], 5);
});

test('retryUsedClears: リトライありクリア時のみ加算され、リトライなし・敗北・SIM-00では加算されない', () => {
  let profile = createDefaultProfileSave();
  assert.equal(profile.stats.retryUsedClears, 0);

  // リトライなしクリア → 加算なし
  profile = applyRunResultToProfile(profile, { isVictory: true, difficulty: 1, retryCount: 0 }).profile;
  assert.equal(profile.stats.retryUsedClears, 0);

  // リトライありクリア → +1
  profile = applyRunResultToProfile(profile, { isVictory: true, difficulty: 1, retryCount: 2 }).profile;
  assert.equal(profile.stats.retryUsedClears, 1);

  // リトライあり敗北 → 加算なし
  profile = applyRunResultToProfile(profile, { isVictory: false, difficulty: 1, retryCount: 1 }).profile;
  assert.equal(profile.stats.retryUsedClears, 1);

  // SIM-00 リトライありクリア → 加算なし
  profile = applyRunResultToProfile(profile, { isVictory: true, difficulty: 0, retryCount: 3 }).profile;
  assert.equal(profile.stats.retryUsedClears, 1);

  // 旧セーブ互換（未定義 → 0）
  const legacy = createDefaultProfileSave();
  delete legacy.stats.retryUsedClears;
  assert.equal(normalizeProfileSave(legacy).stats.retryUsedClears, 0);
});

test('SIM-00 (difficulty=0) のクリア・敗北および difficulty 未指定デバッグ加算では難易度別連続クリアは変動しない', () => {
  let profile = createDefaultProfileSave();
  profile = applyRunResultToProfile(profile, {
    isVictory: true,
    difficulty: 2,
    earnedXp: 130,
  }).profile;

  const afterSimWin = applyRunResultToProfile(profile, {
    isVictory: true,
    difficulty: 0,
    earnedXp: 0,
  }).profile;
  assert.equal(afterSimWin.stats.clearedByDifficulty['2'], 1);
  assert.equal(afterSimWin.stats.currentStreakByDifficulty['2'], 1);

  const afterDebugXp = applyRunResultToProfile(afterSimWin, {
    isVictory: false,
    earnedXp: 500,
  }).profile;
  assert.equal(afterDebugXp.stats.currentStreakByDifficulty['2'], 1);
});

test('被ダメージ累計と runHistory の装備詳細（スキル・デッキ・支援）が保存・正規化・互換維持される', () => {
  let profile = createDefaultProfileSave();
  profile = applyRunResultToProfile(profile, {
    isVictory: false,
    difficulty: 4,
    reachedFloor: 9,
    totalFloors: 14,
    earnedXp: 80,
    contractTitle: '東京ノード潜入',
    ownedSkillIds: [1, 5, 1, 999999],
    deckCardIds: [{ cardId: 1 }, 1, 2, 106, -1],
    activeUpgradeIds: ['sup_01', 'sup_16', 'sup_01', 'invalid_sup'],
    cumulative: { totalDamageTaken: 7, totalGoals: 12 },
  }).profile;

  assert.equal(profile.stats.totalDamageTaken, 7);
  assert.equal(profile.stats.totalGoals, 12);
  const rec = profile.runHistory[0];
  assert.deepEqual(rec.ownedSkillIds, [1, 5, 1]);
  assert.deepEqual(rec.deckCardIds, [1, 1, 2, 106]);
  assert.deepEqual(rec.activeUpgradeIds, ['sup_01', 'sup_16']);

  // 旧履歴互換：詳細フィールドが未記録のレコードは null のまま保持される
  const legacyProfile = normalizeProfileSave({
    version: 1,
    xp: 300,
    clearCount: 2,
    stats: {
      totalDamageTaken: 15.9,
      clearedByDifficulty: { '5': 4.8, '0': 9, '-1': 3 },
      currentStreakByDifficulty: { '5': 3 },
      maxStreakByDifficulty: { '5': 1 },
    },
    runHistory: [
      {
        timestamp: '2026-01-01T00:00:00.000Z',
        difficulty: 2,
        isCleared: true,
        reachedFloor: 12,
        totalFloors: 12,
        earnedXp: 130,
        contractTitle: '旧履歴テスト',
      },
      rec,
    ],
  });

  assert.equal(legacyProfile.stats.totalDamageTaken, 15);
  assert.equal(legacyProfile.stats.clearedByDifficulty['5'], 4);
  assert.equal(legacyProfile.stats.clearedByDifficulty['0'], undefined);
  assert.equal(legacyProfile.stats.currentStreakByDifficulty['5'], 3);
  assert.equal(legacyProfile.stats.maxStreakByDifficulty['5'], 3);
  assert.equal(legacyProfile.runHistory[0].ownedSkillIds, null);
  assert.equal(legacyProfile.runHistory[0].deckCardIds, null);
  assert.equal(legacyProfile.runHistory[0].activeUpgradeIds, null);
  assert.deepEqual(legacyProfile.runHistory[1].ownedSkillIds, [1, 5, 1]);

  const jsonText = exportSaveToJsonString({ profile: legacyProfile, runSave: null });
  const parsed = parseAndValidateSaveJson(jsonText);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.data.profile.stats.totalDamageTaken, 15);
  assert.equal(parsed.data.profile.stats.clearedByDifficulty['5'], 4);
  assert.equal(parsed.data.profile.runHistory[0].ownedSkillIds, null);
  assert.deepEqual(parsed.data.profile.runHistory[1].deckCardIds, [1, 1, 2, 106]);
});

test('UNDOスナップショットで runTotalDamageTaken が正しく保存・復元される', () => {
  const prev = gameState.runTotalDamageTaken;
  try {
    gameState.runTotalDamageTaken = 3;
    const snap = captureGameStateSnapshot();
    gameState.runTotalDamageTaken = 8;
    restoreGameStateSnapshot(snap);
    assert.equal(gameState.runTotalDamageTaken, 3);
  } finally {
    gameState.runTotalDamageTaken = prev;
  }
});

test('アーカイブ用ピック数（カード・スキル）と特殊効果（遭遇数・敗北数）が記録・正規化・JSON往復される', () => {
  let profile = createDefaultProfileSave();
  assert.deepEqual(profile.stats.cardPickCounts, {});
  assert.deepEqual(profile.stats.skillPickCounts, {});
  assert.deepEqual(profile.stats.ruleEncounterCounts, {});
  assert.deepEqual(profile.stats.ruleDefeatCounts, {});

  // カード・スキルピック加算（重複は件数分加算、不正IDは無視）
  const pick1 = recordPicksInProfile(profile, {
    cardIds: [1, 1, 999999],
    skillIds: [5, -1],
  });
  assert.equal(pick1.changed, true);
  profile = pick1.profile;

  const pick2 = recordPicksInProfile(profile, {
    cardIds: [1, 2],
    skillIds: [5],
  });
  profile = pick2.profile;
  assert.equal(profile.stats.cardPickCounts['1'], 3);
  assert.equal(profile.stats.cardPickCounts['2'], 1);
  assert.equal(profile.stats.skillPickCounts['5'], 2);
  assert.equal(profile.encounteredCardIds.includes(1), true);
  assert.equal(profile.encounteredSkillIds.includes(5), true);

  // 特殊効果遭遇（1ステージ内での重複IDは1回扱い）
  const ruleEnc = recordRuleStatsInProfile(profile, {
    encounterRuleIds: ['rule_01', 'rule_02', 'rule_01', 'unknown_rule'],
  });
  assert.equal(ruleEnc.changed, true);
  profile = ruleEnc.profile;
  profile = recordRuleStatsInProfile(profile, {
    encounterRuleIds: ['rule_01'],
  }).profile;
  assert.equal(profile.stats.ruleEncounterCounts['rule_01'], 2);
  assert.equal(profile.stats.ruleEncounterCounts['rule_02'], 1);

  // 敗北時：applyRunResultToProfile で defeatRuleIds が加算され、SIM-00 では加算されない
  profile = applyRunResultToProfile(profile, {
    isVictory: false,
    difficulty: 3,
    earnedXp: 50,
    defeatRuleIds: ['rule_01', 'rule_01', 'invalid_rule'],
  }).profile;
  assert.equal(profile.stats.ruleDefeatCounts['rule_01'], 1);
  assert.equal(profile.stats.ruleDefeatCounts['rule_02'], undefined);

  const simFail = applyRunResultToProfile(profile, {
    isVictory: false,
    difficulty: 0,
    defeatRuleIds: ['rule_02'],
  }).profile;
  assert.equal(simFail.stats.ruleDefeatCounts['rule_02'], undefined);

  // normalizeProfileSave と JSON 往復で不正キーが除去され正常値が保持される
  const normalized = normalizeProfileSave({
    ...profile,
    stats: {
      ...profile.stats,
      cardPickCounts: { ...profile.stats.cardPickCounts, '999999': 5, '2': -3 },
      ruleDefeatCounts: { ...profile.stats.ruleDefeatCounts, fake: 2 },
    },
  });
  assert.equal(normalized.stats.cardPickCounts['999999'], undefined);
  assert.equal(normalized.stats.cardPickCounts['2'], undefined);
  assert.equal(normalized.stats.ruleDefeatCounts.fake, undefined);
  assert.equal(normalized.stats.cardPickCounts['1'], 3);
  assert.equal(normalized.stats.skillPickCounts['5'], 2);
  assert.equal(normalized.stats.ruleEncounterCounts['rule_01'], 2);
  assert.equal(normalized.stats.ruleDefeatCounts['rule_01'], 1);

  const jsonText = exportSaveToJsonString({ profile: normalized, runSave: null });
  const parsed = parseAndValidateSaveJson(jsonText);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.data.profile.stats.cardPickCounts['1'], 3);
  assert.equal(parsed.data.profile.stats.skillPickCounts['5'], 2);
  assert.equal(parsed.data.profile.stats.ruleEncounterCounts['rule_01'], 2);
  assert.equal(parsed.data.profile.stats.ruleDefeatCounts['rule_01'], 1);
});
