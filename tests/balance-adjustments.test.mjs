import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {
  CARD_MASTER,
  SKILL_MASTER,
  DIFFICULTY_MASTER,
  BOSS_SPECIAL_RULES_POOL,
  DANGER_RANK_CONFIG,
  SPECIAL_FLOOR_CONFIGS,
  SUPPORT_UPGRADE_MASTER,
  ACHIEVEMENT_MASTER,
  getCardById,
  getSkillById,
  getDifficultyConfig,
  getSupportUpgradeById,
  getSupportCostPt,
  isStatusCard,
} from '../src/masters.js';
import { setGameSeed, sRnd } from '../src/prng.js';
import { MapCore } from '../src/map-core.js';
import {
  gameState,
  UNDO_SNAPSHOT_KEYS,
  MAX_HAND_IN_TURN,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
} from '../src/state.js';
import {
  computeCardMoveTransform,
  findObstacleWarpPlacement,
  findSpecialFloorPlacements,
} from '../src/geometry.js';
import {
  bindBattleRuleHooks,
  parseCardAttributes,
  createCardInstance,
  canPlayCardNow,
  getEffectiveCost,
  getCardPlayCostSnapshot,
  buildInitialDeck,
  resetStageSkillFlags,
  resetTurnSkillFlags,
  checkBackupPowerTrigger,
  triggerLinkEffect,
  applyCardPlayedSkillTriggers,
  applyStageStartRuleAndSkillInjections,
  applyTurnStartStageRules,
  evaluateTurnEndRules,
  applyBossFullBoardSpawnPenalty,
  getDataErosionReplacementCandidates,
  getEffectiveMaxTurns,
  getTurnStartDrawCount,
  getTurn1SupportEnergyBonus,
  getEndTurnHandLimit,
  pickBossSpecialRules,
  getCurrentStageData,
  getStageRuleProgressInfo,
} from '../src/battle-rules.js';
import {
  createDefaultProfileSave,
  normalizeProfileSave,
  countDiscoveredStatusCards,
  isAchievementSatisfied,
  evaluateAndUnlockAchievements,
  evaluateSupportLoadout,
  getAvailableCardPool,
  getAchievementProgress,
  applyRunResultToProfile,
  buildUnlockedRewardItems,
  applyRunConfigToGameState,
  applyRunSaveToGameState,
  calculateRunXpBreakdown,
  SUPPORT_EFFECT_TABLE,
} from '../src/save-profile.js';

function resetTestBattleState() {
  gameState.isTutorialMode = false;
  gameState.runDifficulty = 1;
  gameState.currentStageIdx = 101;
  gameState.currentTurn = 1;
  gameState.currentHP = 10;
  gameState.maxHP = 10;
  gameState.currentEnergy = 3;
  gameState.ownedSkills = [];
  gameState.activeUpgradeIds = [];
  gameState.bossActiveRules = [];
  gameState.drawPile = [];
  gameState.discardPile = [];
  gameState.handCards = [];
  gameState.runTrickRecords = {};
  resetStageSkillFlags();
}

test('マスターデータ整合性および保護対象の確認', () => {
  assert.equal(CARD_MASTER.length, 86);
  assert.equal(getCardById(34)['レアリティ'], 'strange');
  assert.equal(getCardById(44)['レアリティ'], 'strange');
  assert.equal(getCardById(45)['レアリティ'], 'strange');

  const c76 = getCardById(76);
  const c77 = getCardById(77);
  assert.equal(c76['カード名'], '連携対称移動（―）');
  assert.equal(c76['コスト'], '2');
  assert.equal(c76['種類'], '対称移動');
  assert.equal(c76['レアリティ'], 'strange');
  assert.equal(c76.isDefault, false);
  assert.equal(c76['効果'], '選んだ点を通る水平な直線について対称移動させる【貫通】【連携】');

  assert.equal(c77['カード名'], '連携対称移動（｜）');
  assert.equal(c77['コスト'], '2');
  assert.equal(c77['種類'], '対称移動');
  assert.equal(c77['レアリティ'], 'strange');
  assert.equal(c77.isDefault, false);
  assert.equal(c77['効果'], '選んだ点を通る垂直な直線について対称移動させる【貫通】【連携】');

  assert.equal(getSkillById(36)['レアリティ'], 'rare');
  assert.equal(getSkillById(41)['レアリティ'], 'rare');
  assert.match(getSkillById(41)['スキル効果'], /1ターン1回/);
  assert.equal(getSkillById(47)['レアリティ'], 'strange');

  const rule06 = BOSS_SPECIAL_RULES_POOL.find((r) => r.id === 'rule_06');
  assert.equal(rule06['危険度ランク'], '高');
  assert.match(rule06['説明文'], /ジャンクデータ.*2枚/);

  const rule13 = BOSS_SPECIAL_RULES_POOL.find((r) => r.id === 'rule_13');
  assert.equal(
    rule13['説明文'],
    'ステージ開始時に、山札にランダムな状態異常カードを4枚混入する / 4ターンごとに、山札にランダムな状態異常カードを1枚混入する'
  );
  const rule35 = BOSS_SPECIAL_RULES_POOL.find((r) => r.id === 'rule_35');
  assert.equal(rule35['適用難易度下限'], 7);
  assert.equal(rule35['説明文'], '盤面のランダムな位置に3×3サイズを1個と1×1サイズを6個の妨害フィールドを設置する');

  const ach22 = ACHIEVEMENT_MASTER.find((a) => a.id === 'ach_22');
  assert.deepEqual(
    ach22.rewards.map((r) => r.id).sort((a, b) => a - b),
    [48, 49, 76, 77]
  );
});

test('① ID 76/77 の対称軸・貫通・連携・カタリスト・ach_20/ach_22 判定および既存セーブ互換', () => {
  resetTestBattleState();
  setGameSeed(20261214);

  const c76 = createCardInstance(76, 't1');
  const c77 = createCardInstance(77, 't2');
  assert.equal(c76.type, 'reflect');
  assert.equal(c76.axisType, '-');
  assert.equal(c76.hasPierce, true);
  assert.equal(c76.hasLink, true);

  assert.equal(c77.type, 'reflect');
  assert.equal(c77.axisType, '|');
  assert.equal(c77.hasPierce, true);
  assert.equal(c77.hasLink, true);

  // 座標変換（水平軸 z=0 / 垂直軸 x=0 での対称移動＋貫通）
  const pMesh = new THREE.Object3D();
  pMesh.position.set(2, 0, 3);
  pMesh.userData = { localPoints: [[0, 0], [1, 0], [0, 1]] };
  const m76 = computeCardMoveTransform(pMesh, c76, { rotCenter: new THREE.Vector3(0, 0, 0), blockers: [pMesh] });
  const m77 = computeCardMoveTransform(pMesh, c77, { rotCenter: new THREE.Vector3(0, 0, 0), blockers: [pMesh] });
  assert.equal(m76.isValid, true);
  assert.equal(Math.round(m76.endPos.x), 2);
  assert.equal(Math.round(m76.endPos.z), -3);
  assert.equal(m77.isValid, true);
  assert.equal(Math.round(m77.endPos.x), -2);
  assert.equal(Math.round(m77.endPos.z), 3);

  // 【連携】およびスキル47『カタリスト』発動
  let catalystDraws = 0;
  bindBattleRuleHooks({
    drawCard: () => {
      catalystDraws += 1;
      return true;
    },
    refreshCardVisual: () => {},
    spawnLinkParticles: () => {},
    playLinkSound: () => {},
    flashSkillHUD: () => {},
    updateSkillHUD: () => {},
  });
  gameState.ownedSkills = [{ id: 47 }];
  const targetMove = createCardInstance(7, 'move1');
  gameState.handCards = [{ userData: targetMove }];
  const linkLogs = [];
  const linkRes = triggerLinkEffect(linkLogs);
  assert.equal(linkRes.reduced, true);
  assert.equal(targetMove.costDiscount, 1);
  assert.equal(catalystDraws, 1);

  // ach_22: 同一ターンに 76 (―) と 77 (｜) を使用すると 2 軸記録される
  applyCardPlayedSkillTriggers(c76);
  applyCardPlayedSkillTriggers(c77);
  assert.deepEqual(gameState.distinctMirrorAxesThisTurn, ['-', '|']);
  assert.equal(gameState.runTrickRecords.distinct_mirror_axes_in_turn, 2);

  // 既存セーブ互換: ach_22 解除済みだが unlockedCardIds に 76/77 がない古いセーブを正規化
  const legacyProfile = createDefaultProfileSave();
  legacyProfile.unlockedAchievements = ['ach_22'];
  legacyProfile.unlockedCardIds = [48, 49];
  const normalized = normalizeProfileSave(legacyProfile);
  assert.ok(normalized.unlockedCardIds.includes(76), '既存セーブに ID 76 が自動補完される');
  assert.ok(normalized.unlockedCardIds.includes(77), '既存セーブに ID 77 が自動補完される');
  const pool = getAvailableCardPool(normalized);
  assert.ok(pool.some((c) => c.id === 76));
  assert.ok(pool.some((c) => c.id === 77));
});

test('② スキル41『バックアップパワー』のターン毎リセットおよび UNDO 復元', () => {
  resetTestBattleState();
  gameState.ownedSkills = [{ id: 41 }];
  gameState.currentEnergy = 0;

  let drawCalls = 0;
  bindBattleRuleHooks({
    drawCard: () => {
      drawCalls += 1;
      gameState.handCards.push({ userData: createCardInstance(7, `bp_${drawCalls}`) });
      return true;
    },
    updateEnergyUI: () => {},
    refreshAllHandCardVisuals: () => {},
    updateCardPositions: () => {},
    flashSkillHUD: () => {},
    updateSkillHUD: () => {},
  });

  // 1ターン目1回目: 発動する
  const logs1 = [];
  assert.equal(checkBackupPowerTrigger(logs1), true);
  assert.equal(gameState.usedBackupPowerInStage, true);
  assert.equal(drawCalls, 2);
  assert.equal(gameState.currentEnergy, 2);

  // 同一ターン中に再度手札0枚になっても2回目は発動しない
  gameState.handCards = [];
  assert.equal(checkBackupPowerTrigger([]), false);
  assert.equal(drawCalls, 2);

  // ターン遷移（resetTurnSkillFlags）でリセットされ、次ターンに再発動する
  resetTurnSkillFlags();
  assert.equal(gameState.usedBackupPowerInStage, false);
  assert.equal(checkBackupPowerTrigger([]), true);
  assert.equal(drawCalls, 4);
  assert.equal(gameState.currentEnergy, 4);

  // UNDO スナップショットに usedBackupPowerInStage が含まれること
  assert.ok(UNDO_SNAPSHOT_KEYS.includes('usedBackupPowerInStage'));
  resetTurnSkillFlags();
  gameState.handCards = [];
  const snap = { usedBackupPowerInStage: gameState.usedBackupPowerInStage };
  assert.equal(checkBackupPowerTrigger([]), true);
  assert.equal(gameState.usedBackupPowerInStage, true);
  // UNDO 復元シミュレーション
  gameState.usedBackupPowerInStage = snap.usedBackupPowerInStage;
  assert.equal(gameState.usedBackupPowerInStage, false);
});

test('③ rule_13「ダークパッケージ」開始4枚＋4T周期1枚混入、および rule_35 難易度7以上限定', () => {
  resetTestBattleState();
  setGameSeed(20261214);
  bindBattleRuleHooks({
    updateDeckUI: () => {},
    onTempCardsInjectedToDrawPile: () => {},
  });

  gameState.bossActiveRules = [BOSS_SPECIAL_RULES_POOL.find((r) => r.id === 'rule_13')];
  gameState.drawPile = [createCardInstance(7, 'base1'), createCardInstance(8, 'base2')];

  const startLogs = [];
  applyStageStartRuleAndSkillInjections(startLogs);
  const startInjected = gameState.drawPile.filter((c) => c.isStageStartInjection);
  assert.equal(startInjected.length, 4);
  assert.ok(startInjected.every((c) => c.temporary === true && isStatusCard(c)));

  // 2T・3Tでは増えない
  applyTurnStartStageRules(2, []);
  applyTurnStartStageRules(3, []);
  assert.equal(gameState.drawPile.length, 6);

  // 4Tで1枚混入
  const t4Logs = [];
  applyTurnStartStageRules(4, t4Logs);
  assert.equal(gameState.drawPile.length, 7);
  assert.ok(t4Logs.some((l) => l.includes('ダークパッケージ')));

  // 8Tでも1枚混入
  const t8Logs = [];
  applyTurnStartStageRules(8, t8Logs);
  assert.equal(gameState.drawPile.length, 8);
  const injectedAll = gameState.drawPile.filter((c) => c.temporary === true);
  assert.equal(injectedAll.length, 6);
  assert.ok(injectedAll.every((c) => c.id >= 100 && c.id <= 108));

  // rule_35 は難易度 4〜6 では出現せず、難易度 7 以上で出現可能
  let seenAt4to6 = false;
  let seenAt7 = false;
  for (const diff of [4, 5, 6]) {
    gameState.runDifficulty = diff;
    for (let i = 0; i < 200; i++) {
      if (pickBossSpecialRules(undefined, 'boss').some((r) => r.id === 'rule_35')) {
        seenAt4to6 = true;
      }
    }
  }
  gameState.runDifficulty = 7;
  for (let i = 0; i < 300; i++) {
    if (pickBossSpecialRules(undefined, 'boss').some((r) => r.id === 'rule_35')) {
      seenAt7 = true;
      break;
    }
  }
  assert.equal(seenAt4to6, false);
  assert.equal(seenAt7, true);
});

test('④ 支援アップグレード6種（sup_09/10/11/23/24/25）のコスト・効果集計・バトル反映・上限超過安全処理', () => {
  assert.equal(getSupportCostPt(getSupportUpgradeById('sup_09')), 3);
  assert.equal(getSupportCostPt(getSupportUpgradeById('sup_10')), 3);
  assert.equal(getSupportCostPt(getSupportUpgradeById('sup_11')), 3);
  assert.equal(getSupportCostPt(getSupportUpgradeById('sup_23')), 2);
  assert.equal(getSupportCostPt(getSupportUpgradeById('sup_24')), 2);
  assert.equal(getSupportCostPt(getSupportUpgradeById('sup_25')), 4);

  assert.equal(SUPPORT_EFFECT_TABLE.sup_09.maxTurnBonus, 2);
  assert.equal(SUPPORT_EFFECT_TABLE.sup_10.turn1DrawBonus, 2);
  assert.equal(SUPPORT_EFFECT_TABLE.sup_11.turn1EnergyBonus, 2);
  assert.equal(SUPPORT_EFFECT_TABLE.sup_23.turn1DrawBonus, 2);
  assert.equal(SUPPORT_EFFECT_TABLE.sup_24.turn1EnergyBonus, 2);
  assert.equal(SUPPORT_EFFECT_TABLE.sup_25.endTurnHandLimitBonus, 1);

  // 全開放プロフィールでの効果集計
  const fullProf = createDefaultProfileSave();
  fullProf.freePlayUnlockAll = true;
  const evalAll = evaluateSupportLoadout(['sup_09', 'sup_10', 'sup_11', 'sup_23', 'sup_24', 'sup_25'], fullProf);
  assert.equal(evalAll.valid, true);
  assert.equal(evalAll.usedCost, 17);
  assert.equal(evalAll.effects.maxTurnBonus, 2);
  assert.equal(evalAll.effects.turn1DrawBonus, 4);
  assert.equal(evalAll.effects.turn1EnergyBonus, 4);
  assert.equal(evalAll.effects.endTurnHandLimitBonus, 1);
  assert.deepEqual(evalAll.effects.reshuffleInjectStatusIds, [108, 106, 101]);

  // バトル計算反映
  resetTestBattleState();
  const baseTurns = getEffectiveMaxTurns(5);
  gameState.activeUpgradeIds = ['sup_09', 'sup_10', 'sup_11', 'sup_23', 'sup_24', 'sup_25'];
  assert.equal(getEffectiveMaxTurns(5), baseTurns + 2);
  assert.equal(getTurnStartDrawCount(1, []), 9); // 基本5 + sup_10(2) + sup_23(2)
  assert.equal(getTurnStartDrawCount(2, []), 1); // 2T目は加算なし
  assert.equal(getTurn1SupportEnergyBonus(), 4); // sup_11(2) + sup_24(2)
  assert.equal(getEndTurnHandLimit(), 6); // 基本5 + sup_25(1)

  // sup_10 + sup_23 + ドローブースト(ID 1: +2) の同時発動でも手札上限10枚チェックが破綻しない
  gameState.ownedSkills = [{ id: 1 }];
  const t1DrawWithSkill = getTurnStartDrawCount(1, []);
  assert.equal(t1DrawWithSkill, 11);
  assert.ok(t1DrawWithSkill > MAX_HAND_IN_TURN);

  // コスト変更による既存セーブの上限超過（Rank 10 = 5pt に対し sup_25(4) + sup_23(2) = 6pt）でも安全にクランプ
  const rank10Prof = createDefaultProfileSave();
  rank10Prof.xp = 920; // Rank 10 (resourceCap = 5pt)
  rank10Prof.unlockedUpgradeIds = [...rank10Prof.unlockedUpgradeIds, 'sup_25', 'sup_23'];
  const evalOver = evaluateSupportLoadout(['sup_25', 'sup_23'], rank10Prof);
  assert.equal(evalOver.valid, false);
  assert.equal(evalOver.resourceCap, 5);
  assert.ok(evalOver.usedCost <= evalOver.resourceCap);
  assert.deepEqual(evalOver.validUpgradeIds, ['sup_25']);
});

// ============================================================================
// Step 2 統合検証テスト（旧 scripts/test-balance-step2.mjs より統合）
// ============================================================================

const ALL_STATUS_IDS = CARD_MASTER.filter(isStatusCard).map((c) => c.id);

test('ach_51: 未発見(0/9)および8/9では未達成・カード75はプール未開放', () => {
  assert.equal(ALL_STATUS_IDS.length, 9, '状態異常カードは9種であること');

  const prof = createDefaultProfileSave();
  prof.encounteredCardIds = [7, 8, ...ALL_STATUS_IDS.slice(0, 8), 100]; // 重複・通常カード混在
  assert.equal(countDiscoveredStatusCards(prof), 8);

  const ach51 = ACHIEVEMENT_MASTER.find((a) => a.id === 'ach_51');
  assert.ok(ach51, 'ach_51 が ACHIEVEMENT_MASTER に存在する');
  assert.equal(isAchievementSatisfied(ach51, prof), false);

  const prog = getAchievementProgress('ach_51', prof);
  assert.deepEqual(prog, { current: 8, target: 9 });

  const pool = getAvailableCardPool(prof);
  assert.equal(pool.some((c) => c.id === 75), false);
});

test('ach_51: 全9種発見(9/9)で達成・カード75「緊急修復」が開放され3D報酬ボックス生成・冪等性あり', () => {
  const prof = createDefaultProfileSave();
  prof.encounteredCardIds = [...ALL_STATUS_IDS];
  assert.equal(countDiscoveredStatusCards(prof), 9);

  const prog = getAchievementProgress('ach_51', prof);
  assert.deepEqual(prog, { current: 9, target: 9 });

  const { profile: updated, newlyUnlocked } = evaluateAndUnlockAchievements(prof);
  assert.ok(newlyUnlocked.some((a) => a.id === 'ach_51'), 'ach_51 が新規解除される');
  assert.ok(updated.unlockedAchievements.includes('ach_51'));
  assert.ok(updated.unlockedCardIds.includes(75), 'カード75が unlockedCardIds に追加される');

  const pool = getAvailableCardPool(updated);
  assert.equal(pool.some((c) => c.id === 75), true, 'カード75がカードプールに含まれる');

  const boxes = buildUnlockedRewardItems({ newlyUnlocked, isCleared: false, difficulty: 1 });
  assert.ok(
    boxes.some((b) => b.boxType === 'card' && b.id === 75 && b.title === '緊急修復'),
    'カード75の報酬ボックスが生成される'
  );

  // 冪等再評価
  const second = evaluateAndUnlockAchievements(updated);
  assert.equal(second.newlyUnlocked.length, 0);
});

test('ach_51: 難易度0 (SIM-00) では applyRunResultToProfile で解除されない', () => {
  const prof = createDefaultProfileSave();
  prof.encounteredCardIds = [...ALL_STATUS_IDS];
  const res = applyRunResultToProfile(prof, {
    earnedXp: 0,
    reachedFloor: 10,
    cleared: true,
    difficulty: 0,
  });
  assert.equal(res.newlyUnlocked.length, 0);
  assert.equal(res.profile.unlockedAchievements.includes('ach_51'), false);
});

test('カード75「緊急修復」の属性解析・コスト計算・手札0枚時使用可否', () => {
  resetTestBattleState();
  bindBattleRuleHooks({ flashSkillHUD: () => {}, updateSkillHUD: () => {} });

  const inst = createCardInstance(75, 'test');
  assert.equal(inst['カード名'], '緊急修復');
  assert.equal(inst.type, 'special');
  assert.equal(inst.baseCost, 3);
  assert.equal(inst.hasDestroy, true);
  assert.equal(inst.isUnplayable, false);

  // 他手札0枚（自分のみ）でもエナジー3以上なら使用可能
  gameState.handCards = [{ userData: inst }];
  gameState.currentEnergy = 3;
  assert.equal(getEffectiveCost(inst), 3);
  assert.equal(canPlayCardNow(inst), true);

  gameState.currentEnergy = 2;
  assert.equal(canPlayCardNow(inst), false);

  // 1T目『プリプロセッサ』(ID 33) でコスト 3 -> 2
  gameState.ownedSkills = [{ id: 33 }];
  assert.equal(getEffectiveCost(inst), 2);
  assert.equal(canPlayCardNow(inst), true);

  // 「ボトルネック」(ID 102) が手札にあると +1 (2 -> 3)
  gameState.handCards = [{ userData: inst }, { userData: createCardInstance(102, 'bn') }];
  assert.equal(getEffectiveCost(inst), 3);
});

test('初期デッキレシピが19枚（ID 51「緊急補充」2枚）になっている', () => {
  const deck = buildInitialDeck();
  assert.equal(deck.length, 19);
  assert.equal(deck.filter((e) => e.cardId === 51).length, 2);
});

test('pickBossSpecialRules: 全難易度(0〜10)・ボス/ハードで件数・排他・難易度下限・重み0ランク除外を満たす', () => {
  resetTestBattleState();
  setGameSeed(20261213);
  const seenRuleIdsByDiff = new Map();

  for (let diff = 0; diff <= 10; diff++) {
    gameState.runDifficulty = diff;
    const cfg = DIFFICULTY_MASTER.find((d) => d.difficulty === diff);
    const seen = new Set();

    for (const target of ['boss', 'hard']) {
      const expectedCount = target === 'hard' ? (diff >= 1 ? 1 : 0) : cfg.bossRuleCount;
      const allowedTargets = target === 'hard' ? ['ハードのみ', '両方'] : ['ボスのみ', '両方'];

      for (let t = 0; t < 250; t++) {
        const picked = pickBossSpecialRules(undefined, target);
        assert.equal(picked.length, expectedCount, `diff=${diff} ${target} count`);
        const groups = new Set();
        for (const r of picked) {
          assert.ok(allowedTargets.includes(r['適用対象']), `${r.id} target mismatch for ${target}`);
          assert.ok((r['適用難易度下限'] ?? 1) <= Math.max(1, diff), `${r.id} minDiff violation at diff=${diff}`);
          assert.equal(groups.has(r['排他グループID']), false, `duplicate group ${r['排他グループID']}`);
          groups.add(r['排他グループID']);
          if (diff >= 9) {
            assert.notEqual(r['危険度ランク'], '低', `diff=${diff} ${target} で重み0の「低」ルール ${r.id} が混入`);
          }
          seen.add(`${target}:${r.id}`);
        }
      }
    }
    seenRuleIdsByDiff.set(diff, seen);
  }

  // 新規・変更ルールの出現確認
  assert.ok(seenRuleIdsByDiff.get(4).has('boss:rule_26'), 'diff=4 boss で rule_26 が出現可能');
  assert.ok(seenRuleIdsByDiff.get(7).has('boss:rule_28'), 'diff=7 boss で rule_28 が出現可能');
  assert.ok(seenRuleIdsByDiff.get(7).has('hard:rule_28'), 'diff=7 hard で rule_28 が出現可能');
  assert.ok(seenRuleIdsByDiff.get(7).has('boss:rule_33'), 'diff=7 boss で rule_33 が出現可能');
  assert.ok(seenRuleIdsByDiff.get(7).has('hard:rule_33'), 'diff=7 hard で rule_33 が出現可能');
  assert.ok(seenRuleIdsByDiff.get(7).has('boss:rule_34'), 'diff=7 boss で rule_34 が出現可能');
  assert.ok(seenRuleIdsByDiff.get(7).has('hard:rule_34'), 'diff=7 hard で rule_34 が出現可能');
  for (const d of [4, 5, 6]) {
    assert.equal(seenRuleIdsByDiff.get(d).has('boss:rule_35'), false, `diff=${d} boss で rule_35 は出現しない`);
  }
  for (const d of [7, 8, 9, 10]) {
    assert.ok(seenRuleIdsByDiff.get(d).has('boss:rule_35'), `diff=${d} boss で rule_35 が出現可能`);
    assert.equal(seenRuleIdsByDiff.get(d).has('hard:rule_35'), false, `diff=${d} rule_35 はハードに出現しない`);
  }
});

test('SIM-00（接続テスト）バランス設定: 10F・ボスHP5・相対階層マップ生成およびSEC-01〜10の非変更', () => {
  const simCfg = getDifficultyConfig(0);
  assert.equal(simCfg.code, 'SIM-00');
  assert.equal(simCfg.totalFloors, 10);
  assert.equal(simCfg.bossBaseHp, 5);

  // SEC-01〜SEC-10 の totalFloors / bossBaseHp が調整後の期待値と一致すること
  const expectedSec = [
    [1, 12, 5], [2, 12, 6], [3, 14, 6], [4, 14, 7], [5, 15, 7],
    [6, 15, 8], [7, 16, 8], [8, 16, 9], [9, 17, 9], [10, 18, 10],
  ];
  for (const [diff, floors, hp] of expectedSec) {
    const cfg = getDifficultyConfig(diff);
    assert.equal(cfg.totalFloors, floors, `SEC-${String(diff).padStart(2, '0')} totalFloors`);
    assert.equal(cfg.bossBaseHp, hp, `SEC-${String(diff).padStart(2, '0')} bossBaseHp`);
  }

  // マップ生成（10F）: 1F=normal, 8F=shop, 9F=rest, 10F=boss
  const mc = new MapCore({
    totalFloors: simCfg.totalFloors,
    hardRateBonus: simCfg.hardRateBonus,
    diffHardCapBonus: simCfg.diffHardCapBonus,
  });
  const floors = mc.generate(123456);
  assert.equal(floors.length, 10);
  assert.ok(floors[0].every((n) => n.type === 'normal'), '1F はすべて normal');
  assert.ok(floors[7].every((n) => n.type === 'shop'), '8F はすべて shop');
  assert.ok(floors[8].every((n) => n.type === 'rest'), '9F はすべて rest');
  assert.ok(floors[9].every((n) => n.type === 'boss'), '10F はすべて boss');

  // SIM-00 ラン設定反映およびボスステージデータ取得
  const prevIsBoss = gameState.isBossStage;
  const prevRunDiff = gameState.runDifficulty;
  const prevRunTotalFloors = gameState.runTotalFloors;
  const prevStageIdx = gameState.currentStageIdx;
  try {
    resetTestBattleState();
    applyRunConfigToGameState({ difficulty: 0, mapSeed: 123456 }, createDefaultProfileSave());
    assert.equal(gameState.runDifficulty, 0);
    assert.equal(gameState.runTotalFloors, 10);

    gameState.isBossStage = true;
    gameState.currentStageIdx = 900;
    const bossData = getCurrentStageData();
    assert.equal(bossData.bossBaseHp, 5);
    assert.equal(bossData.bossMaxHP, 5);
  } finally {
    gameState.isBossStage = prevIsBoss;
    gameState.runDifficulty = prevRunDiff;
    gameState.runTotalFloors = prevRunTotalFloors;
    gameState.currentStageIdx = prevStageIdx;
  }
});

test('バランス調整回帰: rule_11 / rule_27 抽選枠および4の倍数ターン混入', () => {
  const r11 = BOSS_SPECIAL_RULES_POOL.find((r) => r.id === 'rule_11');
  assert.equal(r11['危険度ランク'], '極高');
  assert.equal(r11['適用難易度下限'], 7);

  const r27 = BOSS_SPECIAL_RULES_POOL.find((r) => r.id === 'rule_27');
  assert.equal(r27['危険度ランク'], '中');

  setGameSeed(20261220);
  const seenByDiff = new Map();
  for (const diff of [4, 5, 6, 7, 10]) {
    gameState.runDifficulty = diff;
    const seen = new Set();
    for (const target of ['boss', 'hard']) {
      for (let i = 0; i < 300; i++) {
        for (const r of pickBossSpecialRules(undefined, target)) {
          seen.add(`${target}:${r.id}`);
        }
      }
    }
    seenByDiff.set(diff, seen);
  }
  for (const d of [4, 5, 6]) {
    assert.equal(seenByDiff.get(d).has('boss:rule_11'), false, `diff=${d} boss に rule_11 が出現しない`);
    assert.ok(seenByDiff.get(d).has('boss:rule_27'), `diff=${d} boss に rule_27 が出現可能`);
    assert.ok(seenByDiff.get(d).has('hard:rule_27'), `diff=${d} hard に rule_27 が出現可能`);
  }
  assert.ok(seenByDiff.get(7).has('boss:rule_11'), 'diff=7 boss に rule_11 が出現可能');
  assert.ok(seenByDiff.get(10).has('boss:rule_11'), 'diff=10 boss に rule_11 が出現可能');

  // 1〜3T・5〜7T は混入なし、4T・8T・12T で各2枚「ウイルス」(ID 101) 混入
  resetTestBattleState();
  gameState.bossActiveRules = [{ id: 'rule_11' }];
  for (const t of [1, 2, 3, 5, 6, 7, 9, 10, 11]) {
    const before = gameState.drawPile.length;
    applyTurnStartStageRules(t, []);
    assert.equal(gameState.drawPile.length, before, `rule_11: ${t}T では混入しない`);
  }
  for (const t of [4, 8, 12]) {
    const before = gameState.drawPile.length;
    applyTurnStartStageRules(t, []);
    assert.equal(gameState.drawPile.length, before + 2, `rule_11: ${t}T で2枚混入`);
  }
  assert.ok(gameState.drawPile.every((c) => c.cardId === 101 && c.temporary === true));
});

test('バランス調整回帰: rule_12（過電流）開始時不発・実消費4以上1T1回・UNDO・HP0スキップ', () => {
  assert.ok(UNDO_SNAPSHOT_KEYS.includes('energySpentThisTurn'));
  assert.ok(UNDO_SNAPSHOT_KEYS.includes('rule12TriggeredThisTurn'));

  resetTestBattleState();
  gameState.isBossStage = true;
  gameState.bossActiveRules = [{ id: 'rule_12' }];
  gameState.currentEnergy = 10;

  // ステージ開始時は混入されない
  applyStageStartRuleAndSkillInjections([]);
  assert.equal(gameState.drawPile.length, 0);

  // 消費3では不発
  gameState.energySpentThisTurn = 3;
  evaluateTurnEndRules();
  assert.equal(gameState.drawPile.length, 0);
  assert.equal(gameState.rule12TriggeredThisTurn, false);

  // 消費4（実消費量）でターン終了時に「ショート」3枚混入
  const snapBefore4 = captureGameStateSnapshot();
  applyCardPlayedSkillTriggers(createCardInstance(7, 't7'), 1, []);
  assert.equal(gameState.energySpentThisTurn, 4);
  evaluateTurnEndRules();
  assert.equal(gameState.drawPile.length, 3);
  assert.ok(gameState.drawPile.every((c) => c.cardId === 100 && c.temporary === true));
  assert.equal(gameState.rule12TriggeredThisTurn, true);

  // 同一ターン内に再度 evaluateTurnEndRules が呼ばれても1T1回のみ（8消費相当でも3枚）
  gameState.energySpentThisTurn = 8;
  evaluateTurnEndRules();
  assert.equal(gameState.drawPile.length, 3);

  // UNDO で消費3以下へ戻せば不発（実プレイの UNDO と同様に山札も復元する）
  gameState.drawPile = [];
  restoreGameStateSnapshot(snapBefore4);
  assert.equal(gameState.energySpentThisTurn, 3);
  assert.equal(gameState.rule12TriggeredThisTurn, false);
  evaluateTurnEndRules();
  assert.equal(gameState.drawPile.length, 0);

  // 全エナジー消費カード（ID 23）が実消費量基準で4以上に届く場合
  resetTurnSkillFlags();
  gameState.drawPile = [];
  gameState.currentEnergy = 4;
  const allEnergyCard = createCardInstance(23, 'all_e');
  assert.equal(allEnergyCard.isAllEnergy, true);
  assert.equal(getEffectiveCost(allEnergyCard), 4);
  applyCardPlayedSkillTriggers(allEnergyCard, Math.min(gameState.currentEnergy, getEffectiveCost(allEnergyCard)), []);
  assert.equal(gameState.energySpentThisTurn, 4);
  evaluateTurnEndRules();
  assert.equal(gameState.drawPile.length, 3);

  // 軽減後コスト（costDiscount）が実消費量基準で3に留まる場合は不発
  resetTurnSkillFlags();
  gameState.drawPile = [];
  gameState.currentEnergy = 10;
  const discountedCard = createCardInstance(7, 'disc');
  discountedCard.baseCost = 4;
  discountedCard.costDiscount = 1;
  assert.equal(getEffectiveCost(discountedCard), 3);
  applyCardPlayedSkillTriggers(discountedCard, Math.min(gameState.currentEnergy, getEffectiveCost(discountedCard)), []);
  assert.equal(gameState.energySpentThisTurn, 3);
  evaluateTurnEndRules();
  assert.equal(gameState.drawPile.length, 0);

  // getCardPlayCostSnapshot: 全エナジー・使用不可・軽減・スイングバイ・減算後の非依存性
  resetTestBattleState();
  gameState.currentEnergy = 4;
  const allSnap = getCardPlayCostSnapshot(createCardInstance(23, 'all_s'), 4);
  assert.equal(allSnap.isAllEnergy, true);
  assert.equal(allSnap.isPlayable, true);
  assert.equal(allSnap.effCost, 4);
  assert.equal(allSnap.actualSpent, 4);
  gameState.currentEnergy = 0; // 減算後も取得済みスナップショットは不変
  assert.equal(allSnap.actualSpent, 4);

  const unplayableSnap = getCardPlayCostSnapshot(createCardInstance(105, 'unp'), 4);
  assert.equal(unplayableSnap.isPlayable, false);
  assert.equal(unplayableSnap.effCost, null);
  assert.equal(unplayableSnap.actualSpent, 0);

  // 軽減（costDiscount）・スキル33（1T特殊軽減）・スイングバイ差分の整合
  resetTestBattleState();
  gameState.currentTurn = 1;
  gameState.currentEnergy = 5;
  gameState.ownedSkills = [{ id: 33 }];
  const spCard = createCardInstance(51, 'sp_33');
  spCard.baseCost = 2;
  const spSnap = getCardPlayCostSnapshot(spCard, 5);
  assert.equal(spSnap.effCost, 1);
  assert.equal(spSnap.effCostWithoutSwing, 1);
  assert.equal(spSnap.actualSpent, 1);

  gameState.swingByCharges = 1;
  const mvCard = createCardInstance(7, 'mv_sw');
  mvCard.baseCost = 2;
  const mvSnap = getCardPlayCostSnapshot(mvCard, 5);
  assert.equal(mvSnap.effCostWithoutSwing, 2);
  assert.equal(mvSnap.effCost, 1);
  assert.equal(mvSnap.actualSpent, 1);

  // チュートリアル時は actualSpent = 0
  gameState.isTutorialMode = true;
  assert.equal(getCardPlayCostSnapshot(createCardInstance(23, 'tut_all'), 4).actualSpent, 0);

  // 敗北確定（hp <= 0）時はスキップ
  resetTestBattleState();
  gameState.isBossStage = true;
  gameState.bossActiveRules = [{ id: 'rule_12' }];
  gameState.energySpentThisTurn = 5;
  gameState.currentHP = 0;
  evaluateTurnEndRules();
  assert.equal(gameState.drawPile.length, 0);
  assert.equal(gameState.rule12TriggeredThisTurn, false);
});

test('バランス調整回帰: rule_30（開始3枚 / 3Tごと1枚）', () => {
  resetTestBattleState();
  gameState.bossActiveRules = [{ id: 'rule_30' }];
  applyStageStartRuleAndSkillInjections([]);
  assert.equal(gameState.drawPile.length, 3);
  assert.ok(gameState.drawPile.every((c) => c.cardId === 105 && c.temporary === true));

  for (const t of [1, 2, 4, 5, 7, 8]) {
    const before = gameState.drawPile.length;
    applyTurnStartStageRules(t, []);
    assert.equal(gameState.drawPile.length, before, `rule_30: ${t}T は定期混入なし`);
  }
  for (const t of [3, 6, 9]) {
    const before = gameState.drawPile.length;
    applyTurnStartStageRules(t, []);
    assert.equal(gameState.drawPile.length, before + 1, `rule_30: ${t}T で1枚混入`);
  }
  assert.equal(gameState.drawPile.length, 6);
});

test('バランス調整回帰: rule_22/23/24/33 妨害数・rule_36/37/39 特殊床数・過密盤面配置', () => {
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(mainSrc, /case 'rule_22': specs\.push\(\[1, 1\], \[1, 1\]\); break;/);
  assert.match(mainSrc, /case 'rule_23': specs\.push\(\.\.\.Array\.from\(\{ length: 4 \}, \(\) => \[1, 1\]\)\); break;/);
  assert.match(mainSrc, /case 'rule_24': specs\.push\(\.\.\.Array\.from\(\{ length: 8 \}, \(\) => \[1, 1\]\)\); break;/);
  assert.match(mainSrc, /case 'rule_33': specs\.push\(\.\.\.Array\.from\(\{ length: 12 \}, \(\) => \[1, 1\]\)\); break;/);

  const ruleText = (id) => BOSS_SPECIAL_RULES_POOL.find((r) => r.id === id)['説明文'];
  assert.match(ruleText('rule_22'), /2個設置/);
  assert.match(ruleText('rule_23'), /4個設置/);
  assert.match(ruleText('rule_24'), /8個設置/);
  assert.match(ruleText('rule_33'), /12個設置/);

  assert.equal(SPECIAL_FLOOR_CONFIGS.rule_36.count, 8);
  assert.equal(SPECIAL_FLOOR_CONFIGS.rule_37.count, 12);
  assert.equal(SPECIAL_FLOOR_CONFIGS.rule_39.count, 12);
  assert.match(ruleText('rule_36'), /8個設置/);
  assert.match(ruleText('rule_37'), /12個設置/);
  assert.match(ruleText('rule_39'), /12個設置/);

  // 過密盤面：rule_33（1×1×12）＋ rule_37/rule_39（1×1×12）同時配置
  const panelRect = (x, z, w, h) => [
    new THREE.Vector2(x, z),
    new THREE.Vector2(x + w, z),
    new THREE.Vector2(x + w, z + h),
    new THREE.Vector2(x, z + h),
  ];
  const panels = [panelRect(-2, -2, 3, 2), panelRect(3, 1, 2, 3)];
  const holes = [panelRect(-6, 4, 2, 2), panelRect(5, -6, 2, 2)];

  for (const floorRuleId of ['rule_37', 'rule_39']) {
    setGameSeed(20261220);
    const placedObs = [];
    for (let i = 0; i < 12; i++) {
      const pos = findObstacleWarpPlacement({
        width: 1,
        height: 1,
        activePanels: panels,
        activeHoles: holes,
        otherObstacles: placedObs,
        rng: sRnd,
      });
      if (pos) placedObs.push({ x: pos.x, z: pos.z, width: 1, height: 1 });
    }
    const placedFloors = findSpecialFloorPlacements({
      specs: [SPECIAL_FLOOR_CONFIGS[floorRuleId]],
      activePanels: panels,
      activeHoles: holes,
      defenseFields: placedObs,
      rng: sRnd,
    });
    assert.equal(placedObs.length, 12, `rule_33 妨害12個配置完了 (${floorRuleId})`);
    assert.equal(placedFloors.length, 12, `${floorRuleId} 特殊床12個配置完了`);
    console.log(`[過密盤面実測] rule_33+${floorRuleId}: obs=${placedObs.length}/12, floors=${placedFloors.length}/12`);
  }
});

test('バランス調整回帰: ID 105「データ侵食」変化先はアンロック済みCOMMON移動カードのみ（同一ID除外・0件安全）', () => {
  const moveKinds = new Set(['平行移動', '回転移動', '対称移動']);
  const defaultCommonMoveIds = CARD_MASTER
    .filter((c) => c.isDefault && c['レアリティ'] === 'common' && moveKinds.has(c['種類']))
    .map((c) => c.id)
    .sort((a, b) => a - b);
  assert.deepEqual(defaultCommonMoveIds, [7, 8, 9, 10, 11, 12, 28, 36, 37]);

  // 1. フック未注入時は isDefault の COMMON 移動カードへ安全フォールバック
  bindBattleRuleHooks({ getCardPool: null });
  const fallbackFrom7 = getDataErosionReplacementCandidates(7).map((c) => c.id).sort((a, b) => a - b);
  assert.deepEqual(fallbackFrom7, [8, 9, 10, 11, 12, 28, 36, 37]);
  const fallbackFrom18 = getDataErosionReplacementCandidates(18).map((c) => c.id).sort((a, b) => a - b);
  assert.deepEqual(fallbackFrom18, defaultCommonMoveIds);

  // 2. 実フック経由（初期プロフィール）
  const baseProf = createDefaultProfileSave();
  bindBattleRuleHooks({ getCardPool: () => getAvailableCardPool(baseProf) });
  const initFrom7 = getDataErosionReplacementCandidates(7).map((c) => c.id).sort((a, b) => a - b);
  assert.deepEqual(initFrom7, [8, 9, 10, 11, 12, 28, 36, 37]);
  const initFrom18 = getDataErosionReplacementCandidates(18).map((c) => c.id).sort((a, b) => a - b);
  assert.deepEqual(initFrom18, defaultCommonMoveIds);

  // 3. ach_11 解放済みプロフィールなら ID 1, 4 も候補に含まれ、UNCOMMON/RARE/特殊/状態異常/未アンロックは含まれない
  const ach11Prof = createDefaultProfileSave();
  ach11Prof.unlockedAchievements = ['ach_11'];
  ach11Prof.unlockedCardIds = [1, 4];
  bindBattleRuleHooks({ getCardPool: () => getAvailableCardPool(ach11Prof) });
  const ach11Cands = getDataErosionReplacementCandidates(1);
  assert.ok(ach11Cands.some((c) => c.id === 4));
  assert.equal(ach11Cands.some((c) => c.id === 1), false);
  assert.ok(ach11Cands.every((c) => moveKinds.has(c['種類']) && c['レアリティ'] === 'common'));
  assert.equal(ach11Cands.some((c) => c.id === 2 || c.id === 3 || c.id === 5 || c.id === 6), false);

  // 4. 変化先候補0件時の安全ガード（空配列）
  bindBattleRuleHooks({ getCardPool: () => [getCardById(7)] });
  assert.deepEqual(getDataErosionReplacementCandidates(7), []);

  // 後始末
  bindBattleRuleHooks({ getCardPool: null });
});

test('スキルバランス調整回帰: ID 26/59 strange化・ID 55 rare維持・ID 60『デッドライン』', () => {
  assert.equal(getSkillById(26)['レアリティ'], 'strange');
  assert.equal(getSkillById(59)['レアリティ'], 'strange');
  assert.equal(getSkillById(55)['レアリティ'], 'rare');
  assert.equal(getSkillById(60)['スキル効果'], 'HPが1のとき、ターン開始時のドロー枚数+2 / エナジー+2');

  const rarityCounts = { common: 0, strange: 0, rare: 0 };
  for (const s of SKILL_MASTER) {
    rarityCounts[s['レアリティ']] = (rarityCounts[s['レアリティ']] || 0) + 1;
  }
  assert.deepEqual(rarityCounts, { common: 19, strange: 14, rare: 22 });

  // ドロー枚数: HP=1 で +2（2スタックで +4）、HP>=2 で +0
  resetTestBattleState();
  gameState.ownedSkills = [{ id: 60 }];
  gameState.currentHP = 2;
  const baseDraw = getTurnStartDrawCount(2, []);
  gameState.currentHP = 1;
  assert.equal(getTurnStartDrawCount(2, []), baseDraw + 2);
  gameState.ownedSkills = [{ id: 60 }, { id: 60 }];
  assert.equal(getTurnStartDrawCount(2, []), baseDraw + 4);
  gameState.currentHP = 5;
  assert.equal(getTurnStartDrawCount(2, []), baseDraw);

  // src/main.js の ID 60 エナジー加算 3 箇所（引き直し / ステージ開始 / ターン開始）がすべて 2 * getSkillCount(60) になっていること
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const energyGainMatches = mainSrc.match(/gameState\.currentEnergy \+= 2 \* getSkillCount\(60\)|const gain = 2 \* getSkillCount\(60\)/g) || [];
  assert.equal(energyGainMatches.length, 3);
  assert.doesNotMatch(mainSrc, /【デッドライン】エナジー\+1/);
});

test('データ侵食 UNDO 回帰: 演出キャンセル・onDone抑止・状態スナップショット復元', () => {
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const uiSrc = fs.readFileSync(new URL('../src/ui-overlays.js', import.meta.url), 'utf8');

  // UNDO ボタン押下時に dismissCenterAcquireOverlays() と undoEpoch 加算が呼ばれる
  const undoMatch = mainSrc.match(/\$\('undo-btn'\)\.onclick\s*=\s*\(\)\s*=>\s*\{[\s\S]{0,400}/);
  assert.ok(undoMatch, 'undo-btn.onclick が存在する');
  assert.match(undoMatch[0], /undoEpoch\s*\+=\s*1;/);
  assert.match(undoMatch[0], /dismissCenterAcquireOverlays\(\);/);

  // finishTransformTarget が stageGeneration / undoEpoch / erodeSeq ガードを持ち、中断時に不可視カードを残さない
  const finishMatch = mainSrc.match(/const finishTransformTarget\s*=\s*\(wasCanceled\s*=\s*false\)\s*=>\s*\{[\s\S]{0,650}/);
  assert.ok(finishMatch, 'finishTransformTarget が存在する');
  assert.match(finishMatch[0], /erodeGen !== gameState\.stageGeneration \|\| erodeUndoEpoch !== undoEpoch/);
  assert.match(finishMatch[0], /targetMesh\.userData\.erodeSeq !== myErodeSeq/);
  assert.match(finishMatch[0], /targetMesh\.userData\.isErosionPending = false;/);
  assert.match(finishMatch[0], /targetMesh\.visible = true;/);

  // updateCardPositions が isErosionPending 中のカードをレイアウト間隔から除外する
  assert.match(mainSrc, /const layoutCards = gameState\.handCards\.filter\(c => !c\.userData\?\.isErosionPending\);/);

  // playDataErosionEffect がキャンセル時に onDone を呼ばず、onCancel を呼ぶ
  assert.match(uiSrc, /cleanup\(true\);/);
  assert.match(uiSrc, /if \(!isCanceled\) onDone\?\.\(\);/);
  assert.match(uiSrc, /else onCancel\?\.\(\);/);
  assert.match(uiSrc, /\}\), onCancel\);/);
  assert.doesNotMatch(uiSrc, /\}\), onDone\);/);

  // データ侵食で変化するカウンタ類が UNDO_SNAPSHOT_KEYS で巻き戻る
  for (const key of ['destroyCounter', 'destroyInBattle', 'statusDrawnInBattle', 'runTotalStatusDrawn', 'currentEnergy']) {
    assert.ok(UNDO_SNAPSHOT_KEYS.includes(key), `UNDO_SNAPSHOT_KEYS に ${key} が含まれる`);
  }
  resetTestBattleState();
  gameState.destroyCounter = 1;
  gameState.destroyInBattle = 1;
  gameState.statusDrawnInBattle = 0;
  gameState.runTotalStatusDrawn = 2;
  gameState.currentEnergy = 3;
  const snap = captureGameStateSnapshot();
  gameState.destroyCounter = 2;
  gameState.destroyInBattle = 2;
  gameState.statusDrawnInBattle = 1;
  gameState.runTotalStatusDrawn = 3;
  gameState.currentEnergy = 4;
  restoreGameStateSnapshot(snap);
  assert.equal(gameState.destroyCounter, 1);
  assert.equal(gameState.destroyInBattle, 1);
  assert.equal(gameState.statusDrawnInBattle, 0);
  assert.equal(gameState.runTotalStatusDrawn, 2);
  assert.equal(gameState.currentEnergy, 3);
});

test('カードバランス調整・削除・追加回帰: ID 26変更・ID 16削除・ID 78追加と既存セーブ／中断互換', () => {
  // 1. ID 26: 連携平行移動≦5（効果の距離5・その他プロパティ不変）
  const c26 = getCardById(26);
  assert.ok(c26);
  assert.equal(c26['カード名'], '連携平行移動≦5');
  assert.equal(c26['効果'], '縦横合計5マス以下になるように、パネルを平行移動させる【連携】');
  assert.equal(c26['コスト'], '2');
  assert.equal(c26['種類'], '平行移動');
  assert.equal(c26['レアリティ'], 'rare');
  assert.equal(c26.isDefault, false);
  const p26 = parseCardAttributes(c26);
  assert.equal(p26.type, 'translate');
  assert.equal(p26.distMode, 'lte');
  assert.equal(p26.limit, 5);
  assert.equal(p26.hasLink, true);

  // 2. ID 16: CARD_MASTER から完全削除
  assert.equal(getCardById(16), null);
  assert.equal(CARD_MASTER.some((c) => c.id === 16), false);

  // 3. ID 78: 連携回転移動180°（新規追加）
  const c78 = getCardById(78);
  assert.ok(c78);
  assert.equal(c78['カード名'], '連携回転移動180°');
  assert.equal(c78['効果'], '選んだ点を中心に、180°回転移動させる【連携】');
  assert.equal(c78['コスト'], '2');
  assert.equal(c78['種類'], '回転移動');
  assert.equal(c78['レアリティ'], 'rare');
  assert.equal(c78.isDefault, false);
  const p78 = parseCardAttributes(c78);
  assert.equal(p78.type, 'rotate');
  assert.equal(p78.angle, 180);
  assert.equal(p78.hasLink, true);

  // 4. ACHIEVEMENT_MASTER: ach_17 に ID 78 追加（ID 31 維持）・ach_24 の ID 26 名称更新
  const ach17 = ACHIEVEMENT_MASTER.find((a) => a.id === 'ach_17');
  assert.ok(ach17);
  assert.deepEqual(
    ach17.rewards.filter((r) => r.type === 'card').map((r) => ({ id: r.id, name: r.name })),
    [
      { id: 31, name: '補充回転移動180°' },
      { id: 78, name: '連携回転移動180°' },
    ]
  );
  const ach24 = ACHIEVEMENT_MASTER.find((a) => a.id === 'ach_24');
  assert.ok(ach24);
  const ach24Card26 = ach24.rewards.find((r) => r.type === 'card' && r.id === 26);
  assert.deepEqual(ach24Card26, { type: 'card', id: 26, name: '連携平行移動≦5' });

  // 5. 既取得 ach_17・ID 16 残存プロフィール互換（冪等アンロック＋ID 16 除外）
  const legacyProfile = {
    ...createDefaultProfileSave(),
    unlockedAchievements: ['ach_17'],
    unlockedCardIds: [16, 31],
    encounteredCardIds: [7, 16, 26, 31],
    stats: {
      ...createDefaultProfileSave().stats,
      cardPickCounts: { 7: 3, 16: 5, 26: 1 },
    },
    runHistory: [
      {
        timestamp: '2026-01-01T00:00:00.000Z',
        difficulty: 1,
        isCleared: true,
        reachedFloor: 12,
        totalFloors: 12,
        earnedXp: 100,
        contractTitle: '旧セーブ互換テスト',
        ownedSkillIds: [1],
        deckCardIds: [7, 16, 26],
        activeUpgradeIds: [],
      },
    ],
  };
  const normalized = normalizeProfileSave(legacyProfile);
  assert.equal(normalized.unlockedCardIds.includes(16), false);
  assert.ok(normalized.unlockedCardIds.includes(31));
  assert.ok(normalized.unlockedCardIds.includes(78));
  assert.equal(normalized.encounteredCardIds.includes(16), false);
  assert.deepEqual(normalized.encounteredCardIds.sort((a, b) => a - b), [7, 26, 31]);
  assert.equal('16' in normalized.stats.cardPickCounts, false);
  assert.equal(normalized.stats.cardPickCounts['7'], 3);
  assert.equal(normalized.stats.cardPickCounts['26'], 1);
  assert.deepEqual(normalized.runHistory[0].deckCardIds, [7, 26]);
  // 再正規化しても冪等
  assert.deepEqual(normalizeProfileSave(normalized).unlockedCardIds, normalized.unlockedCardIds);

  // アーカイブ集計ロジック（CARD_MASTER ベース）で ID 16 が残存しても件数破綻・エラーなし
  const rawEncSet = new Set([7, 16, 26]);
  const encCardsCount = CARD_MASTER.filter((c) => rawEncSet.has(c.id)).length;
  assert.equal(encCardsCount, 2);
  assert.equal(CARD_MASTER.length, 86);

  // 6. 中断データ互換: ID 16 のみ除外し他カード・進行状態を維持
  const prevDeck = gameState.persistentDeck;
  const prevStartDeck = gameState.stageStartDeck;
  const prevFloor = gameState.currentMapFloor;
  const prevHP = gameState.currentHP;
  const prevMaxHP = gameState.maxHP;
  try {
    const runSaveWithRemovedCard = {
      version: 1,
      location: 'map',
      difficulty: 1,
      seeds: { gameSeed: 12345, stageStartSeed: 12345 },
      state: {
        runDifficulty: 1,
        currentMapFloor: 4,
        currentHP: 8,
        maxHP: 10,
        ownedSkills: [{ id: 1 }],
        persistentDeck: [
          { uid: 'u1', cardId: 7, temporary: false, tempKeywords: [] },
          { uid: 'u2', cardId: 16, temporary: false, tempKeywords: [] },
          { uid: 'u3', cardId: 26, temporary: false, tempKeywords: [] },
          16,
          78,
        ],
        stageStartDeck: [
          { uid: 's1', cardId: 16, temporary: false, tempKeywords: [] },
          { uid: 's2', cardId: 28, temporary: false, tempKeywords: [] },
        ],
      },
      map: null,
    };
    applyRunSaveToGameState(runSaveWithRemovedCard);
    assert.deepEqual(gameState.persistentDeck.map((e) => e.cardId), [7, 26, 78]);
    assert.deepEqual(gameState.stageStartDeck.map((e) => e.cardId), [28]);
    assert.equal(gameState.currentMapFloor, 4);
    assert.equal(gameState.currentHP, 8);
    assert.equal(gameState.maxHP, 10);
  } finally {
    gameState.persistentDeck = prevDeck;
    gameState.stageStartDeck = prevStartDeck;
    gameState.currentMapFloor = prevFloor;
    gameState.currentHP = prevHP;
    gameState.maxHP = prevMaxHP;
  }
});

test('スキル調整回帰: 『クロックアップ』(ID 18) 残エナジーありでHP-1・エナジー0で不発', () => {
  const s18 = getSkillById(18);
  const s40 = getSkillById(40);
  assert.match(s18['スキル効果'], /HP-1/);
  assert.match(s18['備考'] || '', /HP-1/);
  assert.match(s40['備考'] || '', /HP-1/);
  assert.doesNotMatch(s18['スキル効果'], /HP-2/);
  assert.doesNotMatch(s18['備考'] || '', /HP-2/);
  assert.doesNotMatch(s40['備考'] || '', /HP-2/);

  resetTestBattleState();
  gameState.ownedSkills = [{ id: 18 }];
  gameState.maxHP = 10;
  gameState.currentHP = 10;
  gameState.rebootDamageImmuneUntilNextTurn = false;
  gameState.specialFloorProcessedThisTurn = true;
  bindBattleRuleHooks({
    damageHP: (amount) => { gameState.currentHP -= amount; },
    flashSkillHUD: () => {},
  });

  // 1. エナジー未使用・残あり（3）→ HP-1
  gameState.currentEnergy = 3;
  gameState.energyUsedThisTurn = false;
  const resUnused = evaluateTurnEndRules();
  assert.equal(gameState.currentHP, 9);
  assert.ok(resUnused.turnEndLogs.some((l) => l.includes('【クロックアップ】エナジー残ありで1ダメージ')));

  // 2. エナジー一部使用・残あり（1）→ HP-1
  gameState.currentEnergy = 1;
  gameState.energyUsedThisTurn = true;
  const resPartial = evaluateTurnEndRules();
  assert.equal(gameState.currentHP, 8);
  assert.ok(resPartial.turnEndLogs.some((l) => l.includes('【クロックアップ】エナジー残ありで1ダメージ')));

  // 3. エナジー 0（使い切り）→ HP減少なし
  gameState.currentEnergy = 0;
  gameState.energyUsedThisTurn = true;
  const resZero = evaluateTurnEndRules();
  assert.equal(gameState.currentHP, 8);
  assert.equal(resZero.turnEndLogs.some((l) => l.includes('クロックアップ')), false);
});

test('ボス特殊条件バランス調整回帰: rule_01 / rule_02 / rule_08 / rule_35', () => {
  const byId = (id) => BOSS_SPECIAL_RULES_POOL.find((r) => r.id === id);
  const r01 = byId('rule_01');
  const r02 = byId('rule_02');
  const r08 = byId('rule_08');
  const r35 = byId('rule_35');

  // マスター正本確認
  assert.equal(r01['説明文'], '5ターン続けてパネルをゴールさせなかった場合、ターン終了時、ボスHPが1回復する（以降、ゴールするまで毎ターンHPが1回復する）');
  assert.equal(r01['危険度ランク'], '高');
  assert.equal(r01['適用難易度下限'], 4);
  assert.equal(r02['説明文'], '4ターン続けてパネルをゴールさせなかった場合、ターン終了時、ボスHPが1回復する（以降、ゴールするまで毎ターンHPが1回復する）');
  assert.equal(r02['危険度ランク'], '極高');
  assert.equal(r02['適用難易度下限'], 10);
  assert.equal(r08['危険度ランク'], '極高');
  assert.equal(r08['適用難易度下限'], 7);
  assert.equal(r35['説明文'], '盤面のランダムな位置に3×3サイズを1個と1×1サイズを6個の妨害フィールドを設置する');
  assert.equal(r35['危険度ランク'], '極高');
  assert.equal(r35['適用難易度下限'], 7);

  // rule_01: 4T連続未ゴールでは回復せず、5T目終了時に回復
  resetTestBattleState();
  bindBattleRuleHooks({
    updateBossHUD: () => {},
    damageHP: () => {},
    updateHPUI: () => {},
    updateDeckUI: () => {},
    flashSkillHUD: () => {},
  });
  gameState.isBossStage = true;
  gameState.currentStageIdx = 901;
  gameState.bossActiveRules = [r01];
  gameState.bossMaxHP = 10;
  gameState.bossCurrentHP = 5;
  gameState.bossNoGoalStreak = 0;
  gameState.bossGoalsThisTurn = 0;
  gameState.specialFloorProcessedThisTurn = true;
  evaluateTurnEndRules();
  evaluateTurnEndRules();
  evaluateTurnEndRules();
  evaluateTurnEndRules();
  assert.equal(gameState.bossNoGoalStreak, 4);
  assert.equal(gameState.bossCurrentHP, 5, 'rule_01: 4T連続未ゴールでは回復しない');
  evaluateTurnEndRules();
  assert.equal(gameState.bossNoGoalStreak, 5);
  assert.equal(gameState.bossCurrentHP, 6, 'rule_01: 5T連続未ゴールでボスHP+1');

  // rule_02: 3T連続未ゴールでは回復せず、4T目終了時に回復
  gameState.bossActiveRules = [r02];
  gameState.bossCurrentHP = 5;
  gameState.bossNoGoalStreak = 0;
  evaluateTurnEndRules();
  evaluateTurnEndRules();
  evaluateTurnEndRules();
  assert.equal(gameState.bossNoGoalStreak, 3);
  assert.equal(gameState.bossCurrentHP, 5, 'rule_02: 3T連続未ゴールでは回復しない');
  evaluateTurnEndRules();
  assert.equal(gameState.bossNoGoalStreak, 4);
  assert.equal(gameState.bossCurrentHP, 6, 'rule_02: 4T連続未ゴールでボスHP+1');

  // rule_02 / rule_08 / rule_35 抽選難易度チェック
  setGameSeed(20261220);
  for (const diff of [7, 8, 9]) {
    gameState.runDifficulty = diff;
    let saw02 = false;
    let saw08 = false;
    let saw35 = false;
    for (let i = 0; i < 400; i++) {
      const picked = pickBossSpecialRules(undefined, 'boss');
      if (picked.some((r) => r.id === 'rule_02')) saw02 = true;
      if (picked.some((r) => r.id === 'rule_08')) saw08 = true;
      if (picked.some((r) => r.id === 'rule_35')) saw35 = true;
    }
    assert.equal(saw02, false, `diff=${diff} で rule_02 は抽選されない`);
    assert.equal(saw08, true, `diff=${diff} で rule_08 は抽選候補に入る`);
    assert.equal(saw35, true, `diff=${diff} で rule_35 は抽選候補に入る`);
  }
  gameState.runDifficulty = 10;
  let saw02Diff10 = false;
  let saw08Diff10 = false;
  for (let i = 0; i < 400; i++) {
    const picked = pickBossSpecialRules(undefined, 'boss');
    if (picked.some((r) => r.id === 'rule_02')) saw02Diff10 = true;
    if (picked.some((r) => r.id === 'rule_08')) saw08Diff10 = true;
  }
  assert.equal(saw02Diff10, true, 'diff=10 で rule_02 は抽選候補に入る');
  assert.equal(saw08Diff10, true, 'diff=10 で rule_08 は抽選候補に入る');

  // rule_08: 極高ランク・倍率 1.30 として扱われる
  const extremeCfg = DANGER_RANK_CONFIG.find((d) => d.rank === r08['危険度ランク']);
  assert.equal(extremeCfg.bossMultiplier, 1.30);
  const xpRes = calculateRunXpBreakdown({
    isVictory: true,
    difficulty: 7,
    bossRules: [r08],
  });
  assert.ok(Math.abs(xpRes.bossMult - 1.30) < 1e-9);

  // rule_35: src/main.js の妨害フィールド定義（3×3×1 + 1×1×6 = 計7個・15マス）および特殊床同時配置の非重複確認
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(
    mainSrc,
    /case 'rule_35': specs\.push\(\[3, 3\], \[1, 1\], \[1, 1\], \[1, 1\], \[1, 1\], \[1, 1\], \[1, 1\]\); break;/
  );
  const rectPoly = (x, z, w, h) => [
    new THREE.Vector2(x, z),
    new THREE.Vector2(x + w, z),
    new THREE.Vector2(x + w, z + h),
    new THREE.Vector2(x, z + h),
  ];
  const panels = [rectPoly(-2, -2, 3, 2), rectPoly(3, 1, 2, 3)];
  const holes = [rectPoly(-6, 4, 2, 2), rectPoly(5, -6, 2, 2)];
  const rectsOverlap = (a, b) =>
    a.x < b.x + b.width - 1e-6 &&
    a.x + a.width > b.x + 1e-6 &&
    a.z < b.z + b.height - 1e-6 &&
    a.z + a.height > b.z + 1e-6;
  const r35Specs = [[3, 3], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1], [1, 1]];
  setGameSeed(20261220);
  const placedObs = [];
  for (const [w, h] of r35Specs) {
    const pos = findObstacleWarpPlacement({
      width: w,
      height: h,
      activePanels: panels,
      activeHoles: holes,
      otherObstacles: placedObs,
      rng: sRnd,
    });
    assert.ok(pos, `rule_35 obstacle ${w}x${h} should be placed`);
    const rect = { x: pos.x, z: pos.z, width: w, height: h };
    for (const prev of placedObs) {
      assert.equal(rectsOverlap(rect, prev), false, 'rule_35 妨害フィールド同士は重複しない');
    }
    placedObs.push(rect);
  }
  assert.equal(placedObs.length, 7);
  const placedFloors = findSpecialFloorPlacements({
    specs: [SPECIAL_FLOOR_CONFIGS.rule_38],
    activePanels: panels,
    activeHoles: holes,
    defenseFields: placedObs,
    rng: sRnd,
  });
  assert.equal(placedFloors.length, 4, 'rule_35(7個) + rule_38(2x2x4) が破綻なく同時配置できる');
  for (const fl of placedFloors) {
    const flRect = { x: fl.x, z: fl.z, width: fl.w, height: fl.d };
    for (const ob of placedObs) {
      assert.equal(rectsOverlap(flRect, ob), false, '特殊床と妨害フィールドは重複しない');
    }
  }
});

test('特殊ルールバッジのターン経過進捗表示: getStageRuleProgressInfo', () => {
  resetTestBattleState();
  gameState.isTutorialMode = false;
  gameState.currentStageIdx = 101;
  gameState.bossActiveRules = [];

  // rule_01 (5T連続未ゴール) / rule_02 (4T連続未ゴール)
  gameState.bossGoalsThisTurn = 0;
  gameState.bossNoGoalStreak = 0;
  assert.deepEqual(getStageRuleProgressInfo('rule_01'), { text: '(0/5)', isActive: false });
  assert.deepEqual(getStageRuleProgressInfo('rule_02'), { text: '(0/4)', isActive: false });
  gameState.bossNoGoalStreak = 3;
  assert.deepEqual(getStageRuleProgressInfo('rule_02'), { text: '(3/4)', isActive: true });
  gameState.bossNoGoalStreak = 4;
  assert.deepEqual(getStageRuleProgressInfo('rule_01'), { text: '(4/5)', isActive: true });
  assert.deepEqual(getStageRuleProgressInfo('rule_02'), { text: '(発動中!)', isActive: true });
  gameState.bossNoGoalStreak = 5;
  assert.deepEqual(getStageRuleProgressInfo('rule_01'), { text: '(発動中!)', isActive: true });
  gameState.bossGoalsThisTurn = 1;
  assert.deepEqual(getStageRuleProgressInfo('rule_01'), { text: '(0/5)', isActive: false });
  assert.deepEqual(getStageRuleProgressInfo('rule_02'), { text: '(0/4)', isActive: false });

  // 4T周期ルール (rule_04 / rule_11 / rule_13) & 3T周期ルール (rule_06 / rule_09 / rule_30)
  for (const id of ['rule_04', 'rule_11', 'rule_13']) {
    gameState.currentTurn = 1;
    assert.deepEqual(getStageRuleProgressInfo(id), { text: '(1/4)', isActive: false });
    gameState.currentTurn = 3;
    assert.deepEqual(getStageRuleProgressInfo(id), { text: '(3/4)', isActive: true });
    gameState.currentTurn = 4;
    assert.deepEqual(getStageRuleProgressInfo(id), { text: '(0/4)', isActive: false });
  }
  for (const id of ['rule_06', 'rule_09', 'rule_30']) {
    gameState.currentTurn = 1;
    assert.deepEqual(getStageRuleProgressInfo(id), { text: '(1/3)', isActive: false });
    gameState.currentTurn = 2;
    assert.deepEqual(getStageRuleProgressInfo(id), { text: '(2/3)', isActive: true });
    gameState.currentTurn = 3;
    assert.deepEqual(getStageRuleProgressInfo(id), { text: '(0/3)', isActive: false });
  }

  // 規定ターン超過後ルール (rule_16 / rule_17)
  const baseMax = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  gameState.currentTurn = 1;
  assert.deepEqual(getStageRuleProgressInfo('rule_17'), { text: `(1/${baseMax})`, isActive: false });
  gameState.currentTurn = baseMax;
  assert.deepEqual(getStageRuleProgressInfo('rule_17'), { text: `(${baseMax}/${baseMax})`, isActive: true });
  gameState.currentTurn = baseMax + 1;
  assert.deepEqual(getStageRuleProgressInfo('rule_17'), { text: '(発動中!)', isActive: true });

  gameState.bossActiveRules = [{ id: 'rule_16' }];
  const r16Max = getEffectiveMaxTurns(getCurrentStageData().maxTurns);
  assert.equal(r16Max, Math.max(1, baseMax - 1));
  gameState.currentTurn = r16Max;
  assert.deepEqual(getStageRuleProgressInfo('rule_16'), { text: `(${r16Max}/${r16Max})`, isActive: true });
  gameState.currentTurn = r16Max + 1;
  assert.deepEqual(getStageRuleProgressInfo('rule_16'), { text: '(発動中!)', isActive: true });

  // 急速展開α / β (rule_18 / rule_19)
  gameState.bossSpawnCountdown = 2;
  assert.deepEqual(getStageRuleProgressInfo('rule_18'), { text: '(0/2)', isActive: false });
  assert.deepEqual(getStageRuleProgressInfo('rule_19'), { text: '(0/2)', isActive: false });
  gameState.bossSpawnCountdown = 1;
  assert.deepEqual(getStageRuleProgressInfo('rule_18'), { text: '(1/2)', isActive: true });
  assert.deepEqual(getStageRuleProgressInfo('rule_19'), { text: '(1/2)', isActive: true });
  gameState.bossSpawnCountdown = 0;
  assert.deepEqual(getStageRuleProgressInfo('rule_19'), { text: '(2/2)', isActive: true });

  // 妨害フィールド (5Tワープ)
  gameState.activeObstacleSpecs = [{ w: 3, h: 3, x: 0, z: 0, remainingTurns: 5 }];
  assert.deepEqual(getStageRuleProgressInfo('rule_35'), { text: '(0/5)', isActive: false });
  gameState.activeObstacleSpecs = [{ w: 3, h: 3, x: 0, z: 0, remainingTurns: 1 }];
  assert.deepEqual(getStageRuleProgressInfo('rule_35'), { text: '(4/5)', isActive: true });

  // カード使用数 / ターン内消費エナジー (rule_08 / rule_12)
  gameState.stageCardsPlayedCount = 0;
  assert.deepEqual(getStageRuleProgressInfo('rule_08'), { text: '(0/6)', isActive: false });
  gameState.stageCardsPlayedCount = 5;
  assert.deepEqual(getStageRuleProgressInfo('rule_08'), { text: '(5/6)', isActive: true });
  gameState.stageCardsPlayedCount = 6;
  assert.deepEqual(getStageRuleProgressInfo('rule_08'), { text: '(0/6)', isActive: false });

  gameState.rule12TriggeredThisTurn = false;
  gameState.energySpentThisTurn = 0;
  assert.deepEqual(getStageRuleProgressInfo('rule_12'), { text: '(0/4)', isActive: false });
  gameState.energySpentThisTurn = 3;
  assert.deepEqual(getStageRuleProgressInfo('rule_12'), { text: '(3/4)', isActive: true });
  gameState.energySpentThisTurn = 4;
  assert.deepEqual(getStageRuleProgressInfo('rule_12'), { text: '(発動中!)', isActive: true });
  gameState.rule12TriggeredThisTurn = true;
  assert.deepEqual(getStageRuleProgressInfo('rule_12'), { text: '(済)', isActive: false });

  // 非対象ルール・チュートリアル中は null
  for (const id of ['rule_03', 'rule_05', 'rule_07', 'rule_10', 'rule_14', 'rule_15', 'rule_20', 'rule_21', 'rule_31', 'rule_32', 'rule_36']) {
    assert.equal(getStageRuleProgressInfo(id), null, `${id} はターン経過表示の対象外`);
  }
  gameState.isTutorialMode = true;
  assert.equal(getStageRuleProgressInfo('rule_04'), null);
});

test('スキル報酬クリアリスト残留バグ回帰テスト: 入れ替え確定時の即時コミットと破棄演出キャンセル時の onCancel 伝播', () => {
  const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const overlaysSrc = fs.readFileSync(new URL('../src/ui-overlays.js', import.meta.url), 'utf8');

  // acquireSkill が通常獲得時に onCommitted を即時呼び出し、入れ替え時も転送すること
  const acquireMatch = mainSrc.match(/function acquireSkill\(skill, onDone = null, options = null\) \{[\s\S]*?\n\}/);
  assert.ok(acquireMatch, 'acquireSkill が存在する');
  assert.match(acquireMatch[0], /options\?\.onCommitted\?\.\(skCopy\);/);
  assert.match(acquireMatch[0], /openSkillReplaceModal\(skCopy, onDone, \{ onCommitted: options\?\.onCommitted \}\);/);

  // openSkillReplaceModal が ownedSkills 更新直後に onCommitted を呼び、onCancel でも onDone を1回通知すること
  const replaceMatch = overlaysSrc.match(/export function openSkillReplaceModal\(newSkill, onDone = null, options = \{\}\) \{[\s\S]*?\n\}/);
  assert.ok(replaceMatch, 'openSkillReplaceModal が存在する');
  const commitIdx = replaceMatch[0].indexOf('options?.onCommitted?.(newSkill);');
  const applyIdx = replaceMatch[0].indexOf('overlayHooks.applySkillImmediateOnGain(newSkill);');
  const destroyIdx = replaceMatch[0].indexOf('playCenterDestroySkillEffect(oldSk,');
  assert.ok(applyIdx > 0 && commitIdx > applyIdx && destroyIdx > commitIdx, 'applySkillImmediateOnGain 直後かつ破壊演出前に onCommitted を呼び出す');
  assert.match(replaceMatch[0], /let doneNotified = false;/);
  assert.match(replaceMatch[0], /onCancel:\s*\(\) => \{[\s\S]*?notifyDoneOnce\(\);[\s\S]*?\}/);

  // openClearSkillDraftDirect が notifyClaimedOnce と onCommitted で二重通知・取りこぼしを防ぐこと
  const draftMatch = overlaysSrc.match(/export function openClearSkillDraftDirect\(preRolledSkills, onChosen\) \{[\s\S]*?\n\}/);
  assert.ok(draftMatch, 'openClearSkillDraftDirect が存在する');
  assert.match(draftMatch[0], /let claimedNotified = false;/);
  assert.match(draftMatch[0], /\{\s*onCommitted:\s*got => notifyClaimedOnce\(got\)\s*\}/);

  // playCenterDestroySkillEffect / playCenterDestroyCanvasEffect が onCancel を伝播すること
  const destroySkillMatch = overlaysSrc.match(/export function playCenterDestroySkillEffect\(skill, \{[\s\S]*?\n\}\s*\n\n/);
  assert.ok(destroySkillMatch, 'playCenterDestroySkillEffect が存在する');
  assert.match(destroySkillMatch[0], /onCancel = null/);
  assert.match(destroySkillMatch[0], /\}, onCancel\);/);

  const destroyCanvasMatch = overlaysSrc.match(/function playCenterDestroyCanvasEffect\(\{[\s\S]*?\n\}\s*\n\n/);
  assert.ok(destroyCanvasMatch, 'playCenterDestroyCanvasEffect が存在する');
  assert.match(destroyCanvasMatch[0], /onCancel = null/);
  assert.match(destroyCanvasMatch[0], /\} else \{\s*try \{\s*onCancel\?\.\(\);[\s\S]*?finally \{\s*try \{\s*overlay\.remove\(\);\s*\} finally \{\s*resolve\(\);\s*\}\s*\}/);

  // playCenterDestroyCardEffect / openDeckCardRemoveModal / openSkillRemoveModal も onCommitted / onCancel に対応すること
  const destroyCardMatch = overlaysSrc.match(/export function playCenterDestroyCardEffect\(cardOrId, \{[\s\S]*?\n\}\s*\n\n/);
  assert.ok(destroyCardMatch, 'playCenterDestroyCardEffect が存在する');
  assert.match(destroyCardMatch[0], /onCancel = null/);
  assert.match(destroyCardMatch[0], /\}, onCancel\);/);

  const deckRemoveMatch = overlaysSrc.match(/export function openDeckCardRemoveModal\(\{[\s\S]*?\n\}\s*\n\n/);
  assert.ok(deckRemoveMatch, 'openDeckCardRemoveModal が存在する');
  assert.match(deckRemoveMatch[0], /onCommitted = null/);
  assert.match(deckRemoveMatch[0], /onCommitted\?\.\(cardData\);/);
  assert.match(deckRemoveMatch[0], /onCancel:\s*\(\) => finishOnce\(cardData\)/);

  const skillRemoveMatch = overlaysSrc.match(/export function openSkillRemoveModal\(onDone = null, isCancellable = true, options = null\) \{[\s\S]*?\n\}\s*\n\n/);
  assert.ok(skillRemoveMatch, 'openSkillRemoveModal が存在する');
  assert.match(skillRemoveMatch[0], /options\?\.onCommitted\?\.\(sk\);/);
  assert.match(skillRemoveMatch[0], /let doneNotified = false;/);
  assert.match(skillRemoveMatch[0], /onCancel:\s*notifyDoneOnce/);

  // 中央破壊キューのデッドロック防止（トークン管理 + finally resolve）
  assert.match(overlaysSrc, /let activeCenterDestroyDrainToken = 0;/);
  assert.match(overlaysSrc, /export function dismissCenterAcquireOverlays\(\) \{[\s\S]*?activeCenterDestroyDrainToken = 0;/);
  assert.match(destroyCanvasMatch[0], /finally\s*\{\s*setTimeout\(\(\) => \{\s*try \{\s*overlay\.remove\(\);\s*\} finally \{\s*resolve\(\);\s*\}\s*\}, 180\);\s*\}/);
  const erosionMatch = overlaysSrc.match(/export function playDataErosionEffect\(\{[\s\S]*?\n\}\s*\n\n/);
  assert.ok(erosionMatch, 'playDataErosionEffect が存在する');
  assert.match(erosionMatch[0], /catch \(err\) \{[\s\S]*?\} finally \{\s*resolve\(\);\s*\}/);

  // ショップ／セーフゾーンの削除が onCommitted で即時確定すること
  const mapScreensSrc = fs.readFileSync(new URL('../src/map-screens.js', import.meta.url), 'utf8');
  assert.equal((mapScreensSrc.match(/onCommitted:\s*commitSkillRemoveOnce/g) || []).length, 2);
  assert.equal((mapScreensSrc.match(/onCommitted:\s*commitCardRemoveOnce/g) || []).length, 2);

  // クリア報酬の【メモリリリース】も onCommitted で即時受取済化すること
  assert.match(mainSrc, /let removeClaimed = false;[\s\S]*?openDeckCardRemoveModal\(\{[\s\S]*?onCommitted:\s*\(\) => \{[\s\S]*?markRemovedOnce\(\);/);
});

test('初期スキル・カード選択モーダル表示中のヘッダーマップ表示トグル有効化と通常マップ復元回帰テスト', () => {
  const overlaysSrc = fs.readFileSync(new URL('../src/ui-overlays.js', import.meta.url), 'utf8');
  const mapScreensSrc = fs.readFileSync(new URL('../src/map-screens.js', import.meta.url), 'utf8');

  assert.match(overlaysSrc, /export function isAnySelectModalOpen\(\)/);
  const canShowMatch = overlaysSrc.match(/export function canShowHeaderMapPeek\(\) \{[\s\S]*?\n\}/);
  assert.ok(canShowMatch, 'canShowHeaderMapPeek が存在する');
  assert.match(canShowMatch[0], /!isAnySelectModalOpen\(\)/);

  const openPeekMatch = mapScreensSrc.match(/export function openMapPeekOverlay\(\) \{[\s\S]*?\n\}/);
  assert.ok(openPeekMatch, 'openMapPeekOverlay が存在する');
  assert.match(openPeekMatch[0], /!isAnySelectModalOpen\(\)/);

  const closePeekMatch = mapScreensSrc.match(/export function closeMapPeekOverlay\([\s\S]*?\n\}/);
  assert.ok(closePeekMatch, 'closeMapPeekOverlay が存在する');
  assert.match(closePeekMatch[0], /shouldRestoreNormalMap/);
  assert.match(closePeekMatch[0], /setDisp\('map-screen', 'flex'\)/);
  assert.match(closePeekMatch[0], /if \(shouldRestoreNormalMap\) \{\s*renderMapScreen\(\);\s*\}/);
});

test('ボス特殊条件バランス調整回帰: rule_18 / rule_19（急速展開α / β）', () => {
  const byId = (id) => BOSS_SPECIAL_RULES_POOL.find((r) => r.id === id);
  const r18 = byId('rule_18');
  const r19 = byId('rule_19');

  // マスター正本確認
  assert.equal(r18['ルール名'], '急速展開α');
  assert.equal(r18['危険度ランク'], '高');
  assert.equal(r18['適用難易度下限'], 7);
  assert.deepEqual(r18['混入状態異常ID'], []);
  assert.equal(r19['ルール名'], '急速展開β');
  assert.equal(
    r19['説明文'],
    'パネル定期追加間隔が3ターンから2ターンに短縮される / 盤面にパネルが3枚ある状態で、パネル追加カウントが0になると、山札に「熱暴走」を1枚混入してカウントはリセットされる'
  );
  assert.equal(r19['危険度ランク'], '極高');
  assert.equal(r19['適用難易度下限'], 7);
  assert.deepEqual(r19['混入状態異常ID'], [104]);

  // 抽選難易度チェック: 難易度6以下では対象外、難易度7以上で抽選対象
  setGameSeed(20261221);
  for (const diff of [4, 5, 6]) {
    gameState.runDifficulty = diff;
    let saw19 = false;
    for (let i = 0; i < 400; i++) {
      if (pickBossSpecialRules(undefined, 'boss').some((r) => r.id === 'rule_19')) saw19 = true;
    }
    assert.equal(saw19, false, `diff=${diff} で rule_19 は抽選されない`);
  }
  for (const diff of [7, 8, 9, 10]) {
    gameState.runDifficulty = diff;
    let saw19 = false;
    for (let i = 0; i < 400; i++) {
      if (pickBossSpecialRules(undefined, 'boss').some((r) => r.id === 'rule_19')) saw19 = true;
    }
    assert.equal(saw19, true, `diff=${diff} で rule_19 は抽選対象に入る`);
  }

  // rule_19 盤面満杯時：ダメージなし・temporary: true の熱暴走(104)を山札へ1枚ランダム挿入・カウント2へリセット・UNDO巻き戻し
  resetTestBattleState();
  let damageTaken = 0;
  bindBattleRuleHooks({
    updateBossHUD: () => {},
    damageHP: (amt) => {
      damageTaken += amt;
      gameState.currentHP -= amt;
    },
    updateHPUI: () => {},
    updateDeckUI: () => {},
    flashSkillHUD: () => {},
  });
  gameState.isTutorialMode = false;
  gameState.isBossStage = true;
  gameState.currentStageIdx = 901;
  gameState.runDifficulty = 7;
  gameState.bossActiveRules = [r19];
  gameState.currentHP = 10;
  gameState.bossSpawnCountdown = 0;
  gameState.drawPile = [
    createCardInstance(7, 'base_1'),
    createCardInstance(8, 'base_2'),
    createCardInstance(28, 'base_3'),
  ];
  assert.equal(getCurrentStageData().spawnIntervalTurns, 2, 'rule_19 の定期追加間隔は2T');

  setGameSeed(20261221);
  const drawPileSnapshot = gameState.drawPile.map((c) => ({ ...c }));
  const stateSnapshot = captureGameStateSnapshot();
  const logs19 = [];
  const res19 = applyBossFullBoardSpawnPenalty(logs19);
  assert.equal(res19.handled, true);
  assert.equal(res19.ruleId, 'rule_19');
  assert.equal(res19.damaged, false);
  assert.equal(damageTaken, 0, 'rule_19 盤面満杯時はダメージが発生しない');
  assert.equal(gameState.currentHP, 10);
  assert.equal(gameState.bossSpawnCountdown, 2, 'rule_19 カウントは2へリセットされる');
  assert.equal(gameState.drawPile.length, 4);
  const injected104 = gameState.drawPile.filter((c) => c.cardId === 104);
  assert.equal(injected104.length, 1, '熱暴走(104)が1枚混入される');
  assert.equal(injected104[0].temporary, true, '混入された熱暴走は temporary: true');
  assert.ok(logs19.some((l) => l.includes('急速展開β') && l.includes('熱暴走')));

  // UNDO 巻き戻し確認
  gameState.drawPile = drawPileSnapshot.map((c) => ({ ...c }));
  restoreGameStateSnapshot(stateSnapshot);
  assert.equal(gameState.drawPile.length, 3, 'UNDO で山札枚数が元に戻る');
  assert.equal(gameState.drawPile.some((c) => c.cardId === 104), false, 'UNDO で混入された熱暴走が消える');
  assert.equal(gameState.bossSpawnCountdown, 0, 'UNDO でカウントが0へ戻る');

  // rule_18 盤面満杯時：従来通り1ダメージ・混入なし・カウント2へリセット
  damageTaken = 0;
  gameState.bossActiveRules = [r18];
  gameState.bossSpawnCountdown = 0;
  const logs18 = [];
  const res18 = applyBossFullBoardSpawnPenalty(logs18);
  assert.equal(res18.handled, true);
  assert.equal(res18.ruleId, 'rule_18');
  assert.equal(res18.damaged, true);
  assert.equal(damageTaken, 1, 'rule_18 盤面満杯時は1ダメージ');
  assert.equal(gameState.currentHP, 9);
  assert.equal(gameState.bossSpawnCountdown, 2);
  assert.equal(gameState.drawPile.length, 3);
  assert.ok(logs18.some((l) => l.includes('急速展開α') && l.includes('1ダメージ')));
});
