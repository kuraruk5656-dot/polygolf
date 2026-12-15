// tests/bonus-credit.test.mjs
// 次回出撃限定ボーナスクレジット（pendingBonusCr）の付与・正規化・初期CR反映検証
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDifficultyConfig } from '../src/masters.js';
import {
  createDefaultProfileSave,
  normalizeProfileSave,
  applyRunResultToProfile,
  applyRunConfigToGameState,
} from '../src/save-profile.js';
import { gameState } from '../src/state.js';

test('難易度 1〜10 クリアで nextRunBonusCr が profile.pendingBonusCr に保存される', () => {
  const base = createDefaultProfileSave();
  assert.equal(base.pendingBonusCr, 0);

  const res1 = applyRunResultToProfile(base, {
    isVictory: true,
    earnedXp: 100,
    difficulty: 1,
    reachedFloor: 12,
    totalFloors: 12,
  });
  assert.equal(res1.profile.pendingBonusCr, getDifficultyConfig(1).nextRunBonusCr);
  assert.equal(res1.profile.pendingBonusCr, 35);

  const res10 = applyRunResultToProfile(createDefaultProfileSave(), {
    isVictory: true,
    earnedXp: 1100,
    difficulty: 10,
    reachedFloor: 18,
    totalFloors: 18,
  });
  assert.equal(res10.profile.pendingBonusCr, getDifficultyConfig(10).nextRunBonusCr);
  assert.equal(res10.profile.pendingBonusCr, 80);
});

test('SIM-00（難易度 0）のクリア／敗北および通常難易度の敗北では pendingBonusCr は増減しない', () => {
  const base = normalizeProfileSave({ ...createDefaultProfileSave(), pendingBonusCr: 45 });

  const simRes = applyRunResultToProfile(base, {
    isVictory: true,
    earnedXp: 0,
    difficulty: 0,
    reachedFloor: 10,
    totalFloors: 10,
  });
  assert.equal(simRes.profile.pendingBonusCr, 45);

  const defeatRes = applyRunResultToProfile(base, {
    isVictory: false,
    earnedXp: 20,
    difficulty: 3,
    reachedFloor: 5,
    totalFloors: 14,
  });
  assert.equal(defeatRes.profile.pendingBonusCr, 45);
});

test('applyRunConfigToGameState で pendingBonusCr が初期CRへ合算される（SIM-00 は 0）', () => {
  const profile = normalizeProfileSave({ ...createDefaultProfileSave(), pendingBonusCr: 55 });

  const res = applyRunConfigToGameState(
    {
      difficulty: 2,
      activeUpgradeIds: [],
      bonusCr: 10,
      totalFloors: 12,
      mapSeed: 12345,
    },
    profile
  );
  assert.equal(res.carryoverBonusCr, 55);
  assert.equal(gameState.runBonusCr, 10);
  assert.equal(gameState.playerCredits, 50 + 10 + 55);
  assert.equal(gameState.stageStartCredits, 50 + 10 + 55);

  const simRes = applyRunConfigToGameState(
    {
      difficulty: 0,
      activeUpgradeIds: [],
      bonusCr: 10,
      totalFloors: 10,
      mapSeed: 12345,
    },
    profile
  );
  assert.equal(simRes.carryoverBonusCr, 0);
  assert.equal(gameState.playerCredits, 0);
});
