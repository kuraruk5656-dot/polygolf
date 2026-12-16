import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CARD_MASTER,
  SKILL_MASTER,
  DIFFICULTY_MASTER,
  BOSS_SPECIAL_RULES_POOL,
  SUPPORT_UPGRADE_MASTER,
  ACHIEVEMENT_MASTER,
  getCardById,
  getSkillById,
  getDifficultyConfig,
  getSupportUpgradeById,
  getSupportCostPt,
  isStatusCard,
} from '../src/masters.js';
import { setGameSeed } from '../src/prng.js';
import { MapCore } from '../src/map-core.js';
import { gameState, UNDO_SNAPSHOT_KEYS, MAX_HAND_IN_TURN } from '../src/state.js';
import { computeCardMoveTransform } from '../src/geometry.js';
import {
  bindBattleRuleHooks,
  createCardInstance,
  canPlayCardNow,
  getEffectiveCost,
  buildInitialDeck,
  resetStageSkillFlags,
  resetTurnSkillFlags,
  checkBackupPowerTrigger,
  triggerLinkEffect,
  applyCardPlayedSkillTriggers,
  applyStageStartRuleAndSkillInjections,
  applyTurnStartStageRules,
  getEffectiveMaxTurns,
  getTurnStartDrawCount,
  getTurn1SupportEnergyBonus,
  getEndTurnHandLimit,
  pickBossSpecialRules,
  getCurrentStageData,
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
  assert.equal(CARD_MASTER.length, 85);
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
  assert.equal(rule35['適用難易度下限'], 10);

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

test('③ rule_13「ダークパッケージ」開始4枚＋4T周期1枚混入、および rule_35 難易度10限定', () => {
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

  // rule_35 は難易度 7〜9 では出現せず、難易度 10 のみ出現可能
  let seenAt7to9 = false;
  let seenAt10 = false;
  for (const diff of [7, 8, 9]) {
    gameState.runDifficulty = diff;
    for (let i = 0; i < 200; i++) {
      if (pickBossSpecialRules(undefined, 'boss').some((r) => r.id === 'rule_35')) {
        seenAt7to9 = true;
      }
    }
  }
  gameState.runDifficulty = 10;
  for (let i = 0; i < 300; i++) {
    if (pickBossSpecialRules(undefined, 'boss').some((r) => r.id === 'rule_35')) {
      seenAt10 = true;
      break;
    }
  }
  assert.equal(seenAt7to9, false);
  assert.equal(seenAt10, true);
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
  for (const d of [7, 8, 9]) {
    assert.equal(seenRuleIdsByDiff.get(d).has('boss:rule_35'), false, `diff=${d} boss で rule_35 は出現しない`);
  }
  assert.ok(seenRuleIdsByDiff.get(10).has('boss:rule_35'), 'diff=10 boss で rule_35 が出現可能');
  assert.equal(seenRuleIdsByDiff.get(10).has('hard:rule_35'), false, 'rule_35 はハードに出現しない');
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
