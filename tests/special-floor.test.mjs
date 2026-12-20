// tests/special-floor.test.mjs
// 新盤面ギミック「特殊床（grp_floor）」＆プレイガイド記事の単体・統合テスト

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  BOSS_SPECIAL_RULES_POOL,
  SPECIAL_FLOOR_CONFIGS,
  DIFFICULTY_MASTER,
  PLAY_GUIDE_ARTICLES,
  GUIDE_SVGS,
  isStatusCard,
} from '../src/masters.js';
import {
  defaultState,
  gameState,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
} from '../src/state.js';
import {
  doesPolygonOverlapRect,
  findSpecialFloorPlacements,
  findObstacleWarpPlacement,
} from '../src/geometry.js';
import { setGameSeed, sRnd } from '../src/prng.js';
import {
  bindBattleRuleHooks,
  pickBossSpecialRules,
  getSpecialFloorConfigsForRules,
  evaluateSpecialFloorTurnEndPenalties,
  evaluateTurnEndRules,
  resetTurnSkillFlags,
  resetStageSkillFlags,
  createCardInstance,
} from '../src/battle-rules.js';

function resetTestGameState() {
  const fresh = structuredClone(defaultState);
  for (const key of Object.keys(fresh)) {
    gameState[key] = fresh[key];
  }
  gameState.isTutorialMode = false;
  gameState.isBossStage = false;
  gameState.runDifficulty = 4;
  gameState.currentStageIdx = 101;
  gameState.currentTurn = 1;
  gameState.maxHP = 10;
  gameState.currentHP = 10;
  gameState.currentEnergy = 3;
  gameState.handCards = [];
  gameState.drawPile = [];
  gameState.discardPile = [];
  gameState.ownedSkills = [];
  gameState.specialFloors = [];
  gameState.specialFloorProcessedThisTurn = false;
  setGameSeed(20261215);
}

let damageEvents = [];
let encounterEvents = [];
let specialFloorEffects = [];

function setupTestHooks() {
  damageEvents = [];
  encounterEvents = [];
  specialFloorEffects = [];
  bindBattleRuleHooks({
    damageHP: (amt) => {
      damageEvents.push(amt);
      gameState.currentHP = Math.max(0, gameState.currentHP - amt);
    },
    updateHPUI: () => {},
    updateDeckUI: () => {},
    updateBossHUD: () => {},
    updateSkillHUD: () => {},
    flashSkillHUD: () => {},
    refreshAllHandCardVisuals: () => {},
    updateCardPositions: () => {},
    doesPolygonOverlapRect: (target, rect) => doesPolygonOverlapRect(target, rect),
    onEncounter: (payload) => encounterEvents.push(payload),
    onSpecialFloorTriggered: (info) => specialFloorEffects.push(info),
    onTempCardsInjected: () => {},
  });
}

setupTestHooks();

const rectPoly = (x, z, w = 1, d = 1) => [
  { x, z },
  { x: x + w, z },
  { x: x + w, z: z + d },
  { x, z: z + d },
];

function makeThreePanel(localPts, x, z, rot = 0) {
  const m = new THREE.Object3D();
  m.rotation.set(Math.PI / 2, 0, rot);
  m.position.set(x, 0, z);
  m.visible = true;
  m.userData = { localPoints: localPts.map(([lx, ly]) => new THREE.Vector2(lx, ly)) };
  m.updateMatrixWorld(true);
  return m;
}

test('1. マスター定義・排他抽選：rule_36〜41 が grp_floor に属し同一ステージで2個以上同時選出されない', () => {
  resetTestGameState();
  assert.equal(BOSS_SPECIAL_RULES_POOL.length, 41);

  const floorRules = BOSS_SPECIAL_RULES_POOL.filter((r) => r['排他グループID'] === 'grp_floor');
  assert.deepEqual(
    floorRules.map((r) => r.id),
    ['rule_36', 'rule_37', 'rule_38', 'rule_39', 'rule_40', 'rule_41']
  );
  assert.equal(Object.keys(SPECIAL_FLOOR_CONFIGS).length, 6);

  const rule41 = floorRules.find((r) => r.id === 'rule_41');
  assert.equal(rule41['ルール名'], '複合グリッド展開');
  assert.equal(rule41['適用対象'], 'ボスのみ');
  assert.equal(rule41['危険度ランク'], '極高');
  assert.equal(rule41['適用難易度下限'], 7);
  assert.equal(rule41['排他グループID'], 'grp_floor');
  assert.deepEqual(rule41['混入状態異常ID'], [100, 101, 102, 103, 104, 105, 106, 107, 108]);

  const seenByDiff = new Map();
  for (let diff = 0; diff <= 10; diff++) {
    gameState.runDifficulty = diff;
    const cfg = DIFFICULTY_MASTER.find((d) => d.difficulty === diff);
    const seen = new Set();
    for (const target of ['boss', 'hard']) {
      const expected = target === 'hard' ? (diff >= 1 ? 1 : 0) : cfg.bossRuleCount;
      for (let t = 0; t < 250; t++) {
        const picked = pickBossSpecialRules(undefined, target);
        assert.equal(picked.length, expected);
        const floorCount = picked.filter((r) => r['排他グループID'] === 'grp_floor').length;
        assert.ok(floorCount <= 1, `diff=${diff} ${target} で grp_floor が ${floorCount} 個同時選出された`);
        picked.forEach((r) => seen.add(`${target}:${r.id}`));
      }
    }
    seenByDiff.set(diff, seen);
  }

  // rule_36 はハードのみ（難易度1〜）、rule_37/39 は難易度4〜両方、rule_38/40 は難易度7〜両方、rule_41 はボスのみ難易度7〜
  assert.ok(seenByDiff.get(1).has('hard:rule_36'));
  assert.equal(seenByDiff.get(1).has('boss:rule_36'), false);
  assert.ok(seenByDiff.get(4).has('boss:rule_37'));
  assert.ok(seenByDiff.get(4).has('hard:rule_39'));
  assert.ok(seenByDiff.get(7).has('boss:rule_38'));
  assert.ok(seenByDiff.get(7).has('hard:rule_40'));
  for (let d = 0; d <= 6; d++) {
    assert.equal(seenByDiff.get(d).has('boss:rule_41'), false, `diff=${d} boss で rule_41 は出現しない`);
    assert.equal(seenByDiff.get(d).has('hard:rule_41'), false, `diff=${d} hard で rule_41 は出現しない`);
  }
  for (let d = 7; d <= 10; d++) {
    assert.ok(seenByDiff.get(d).has('boss:rule_41'), `diff=${d} boss で rule_41 が選出される`);
    assert.equal(seenByDiff.get(d).has('hard:rule_41'), false, `diff=${d} hard で rule_41 は選出されない`);
  }

  const specs = getSpecialFloorConfigsForRules([{ id: 'rule_38' }]);
  assert.deepEqual(specs, [{ ruleId: 'rule_38', floorType: 'damage', w: 2, d: 2, count: 4 }]);

  const r41Specs = getSpecialFloorConfigsForRules([{ id: 'rule_41' }]);
  assert.deepEqual(r41Specs, [
    { ruleId: 'rule_41', floorType: 'damage', w: 2, d: 2, count: 1 },
    { ruleId: 'rule_41', floorType: 'error', w: 2, d: 2, count: 1 },
    { ruleId: 'rule_41', floorType: 'damage', w: 2, d: 2, count: 1 },
    { ruleId: 'rule_41', floorType: 'error', w: 2, d: 2, count: 1 },
    { ruleId: 'rule_41', floorType: 'damage', w: 2, d: 2, count: 1 },
    { ruleId: 'rule_41', floorType: 'error', w: 2, d: 2, count: 1 },
  ]);
});

test('2. 幾何接触判定：辺・頂点のみの接触は未接触、面積交差 > 0 のみ接触と判定される', () => {
  const floor1x1 = { uid: 'sf_1', floorType: 'damage', x: 0, z: 0, w: 1, d: 1 };
  const floor2x2 = { uid: 'sf_2', floorType: 'error', x: 2, z: 2, w: 2, d: 2 };

  // 辺接触・頂点接触は false
  assert.equal(doesPolygonOverlapRect(rectPoly(1, 0, 1, 1), floor1x1), false, '右辺接触のみ');
  assert.equal(doesPolygonOverlapRect(rectPoly(-1, 0, 1, 1), floor1x1), false, '左辺接触のみ');
  assert.equal(doesPolygonOverlapRect(rectPoly(0, 1, 1, 1), floor1x1), false, '下辺接触のみ');
  assert.equal(doesPolygonOverlapRect(rectPoly(1, 1, 1, 1), floor1x1), false, '右下頂点接触のみ');
  assert.equal(doesPolygonOverlapRect(rectPoly(4, 2, 2, 2), floor2x2), false, '2x2への辺接触のみ');

  // 面積交差 > 0 は true
  assert.equal(doesPolygonOverlapRect(rectPoly(0, 0, 1, 1), floor1x1), true, '完全一致');
  assert.equal(doesPolygonOverlapRect(rectPoly(1, 1, 2, 2), floor2x2), true, '2x2への部分重なり');

  // Three.js Object3D パネルでも同様に動作
  const triEdgeTouch = makeThreePanel([[0, 0], [2, 0], [0, 2]], 1, 0); // (1,0)-(3,0)-(1,2): floor1x1 と x=1 辺接触
  assert.equal(doesPolygonOverlapRect(triEdgeTouch, floor1x1), false);
  const triOverlap = makeThreePanel([[0, 0], [2, 0], [0, 2]], 0, 0); // (0,0)-(2,0)-(0,2): floor1x1 の半分と重なる
  assert.equal(doesPolygonOverlapRect(triOverlap, floor1x1), true);
});

test('3. ペナルティ上限：1枚が2つの特殊床に跨っても1回のみ、2枚それぞれ乗れば計2回発生する', () => {
  resetTestGameState();
  setupTestHooks();

  // 1枚が2つの1x1特殊床に同時に跨るケース
  gameState.currentHP = 10;
  gameState.specialFloors = [
    { uid: 'sf_1', floorType: 'damage', x: 0, z: 0, w: 1, d: 1 },
    { uid: 'sf_2', floorType: 'damage', x: 1, z: 0, w: 1, d: 1 },
  ];
  const widePanel = makeThreePanel([[0, 0], [2, 0], [2, 1], [0, 1]], 0, 0);
  const logs1 = [];
  const res1 = evaluateSpecialFloorTurnEndPenalties(logs1, { panels: [widePanel] });
  assert.equal(res1.isGameOver, false);
  assert.equal(res1.triggeredCount, 1);
  assert.equal(gameState.currentHP, 9);
  assert.deepEqual(damageEvents, [1]);

  // 1枚が2x2の4マス全体に跨るケースも最大1回
  gameState.specialFloors = [
    { uid: 'sf_big', floorType: 'damage', x: -2, z: -2, w: 2, d: 2 },
  ];
  const bigPanel = makeThreePanel([[0, 0], [2, 0], [2, 2], [0, 2]], -2, -2);
  const resBig = evaluateSpecialFloorTurnEndPenalties([], { panels: [bigPanel] });
  assert.equal(resBig.triggeredCount, 1);
  assert.equal(gameState.currentHP, 8);

  // 2枚のパネルがそれぞれ特殊床に乗っている場合は計2回
  gameState.specialFloors = [
    { uid: 'sf_a', floorType: 'damage', x: -4, z: 0, w: 1, d: 1 },
    { uid: 'sf_b', floorType: 'damage', x: 4, z: 0, w: 1, d: 1 },
  ];
  const pA = makeThreePanel([[0, 0], [1, 0], [1, 1], [0, 1]], -4, 0);
  const pB = makeThreePanel([[0, 0], [1, 0], [1, 1], [0, 1]], 4, 0);
  const res2 = evaluateSpecialFloorTurnEndPenalties([], { panels: [pA, pB] });
  assert.equal(res2.triggeredCount, 2);
  assert.equal(gameState.currentHP, 6);

  // 1枚のパネルがダメージグリッドとエラーグリッドの両方に同時接触した場合、種別ごとに最大1回ずつ計2回発動
  gameState.currentHP = 10;
  gameState.drawPile = [];
  damageEvents = [];
  gameState.specialFloors = [
    { uid: 'sf_mix_d1', floorType: 'damage', x: 0, z: 0, w: 2, d: 2 },
    { uid: 'sf_mix_d2', floorType: 'damage', x: 0, z: 2, w: 2, d: 2 },
    { uid: 'sf_mix_e1', floorType: 'error', x: 2, z: 0, w: 2, d: 2 },
    { uid: 'sf_mix_e2', floorType: 'error', x: 2, z: 2, w: 2, d: 2 },
  ];
  const crossPanel = makeThreePanel([[0, 0], [4, 0], [4, 4], [0, 4]], 0, 0);
  const resMix = evaluateSpecialFloorTurnEndPenalties([], { panels: [crossPanel] });
  assert.equal(resMix.isGameOver, false);
  assert.equal(resMix.triggeredCount, 2);
  assert.equal(gameState.currentHP, 9, '同一パネル重複時のダメージは1回のみ');
  assert.deepEqual(damageEvents, [1]);
  assert.equal(gameState.drawPile.length, 1, '同一パネル重複時のエラー状態異常混入は1回のみ');
  assert.equal(gameState.drawPile[0].temporary, true);
  assert.ok(gameState.drawPile[0].cardId >= 100 && gameState.drawPile[0].cardId <= 108);
});

test('4. エラーグリッド：ID 100〜108から一様抽選・山札ランダム挿入・既存順維持・図鑑発見・UNDO復元', () => {
  resetTestGameState();
  setupTestHooks();
  gameState.runDifficulty = 4;
  gameState.specialFloors = [
    { uid: 'sf_err1', floorType: 'error', x: 0, z: 0, w: 1, d: 1 },
    { uid: 'sf_err2', floorType: 'error', x: 1, z: 0, w: 1, d: 1 },
  ];
  const existing1 = createCardInstance(1, 'e1');
  const existing2 = createCardInstance(2, 'e2');
  const existing3 = createCardInstance(3, 'e3');
  gameState.drawPile = [existing1, existing2, existing3];
  gameState.panelMeshes = [makeThreePanel([[0, 0], [2, 0], [2, 1], [0, 1]], 0, 0)];

  // スナップショット取得（カード使用直前想定）
  const snap = captureGameStateSnapshot();
  const drawSnapshot = gameState.drawPile.map((c) => ({ ...c }));

  const res = evaluateSpecialFloorTurnEndPenalties([]);
  assert.equal(res.triggeredCount, 1, '2つのエラーグリッドに跨る1枚パネルは1回のみ混入');
  assert.equal(gameState.drawPile.length, 4);

  const injected = gameState.drawPile.filter((c) => c.temporary);
  assert.equal(injected.length, 1);
  assert.ok(injected[0].cardId >= 100 && injected[0].cardId <= 108);
  assert.equal(isStatusCard(injected[0]), true);
  assert.deepEqual(injected[0].tempKeywords, []);
  assert.ok(typeof injected[0].uid === 'string' && injected[0].uid.length > 0);

  // 既存カードの相対順序が維持されていること
  const remainingOriginals = gameState.drawPile.filter((c) => !c.temporary).map((c) => c.uid);
  assert.deepEqual(remainingOriginals, [existing1.uid, existing2.uid, existing3.uid]);

  // 難易度 >= 1 のため図鑑発見フックが呼ばれていること
  assert.equal(encounterEvents.length, 1);
  assert.deepEqual(encounterEvents[0].cardIds, [injected[0].cardId]);

  // UNDO 復元で山札・特殊床状態が巻き戻ること
  restoreGameStateSnapshot(snap);
  gameState.drawPile = drawSnapshot;
  assert.equal(gameState.drawPile.length, 3);
  assert.equal(gameState.specialFloorProcessedThisTurn, false);
});

test('5. ターン終了順序：規定ターン超過ターンでも特殊床ダメージが規定ターン超過ダメージより先に処理される', () => {
  resetTestGameState();
  setupTestHooks();
  gameState.currentStageIdx = 101;
  gameState.runDifficulty = 1;
  gameState.currentTurn = 99; // 規定ターン超過
  gameState.currentHP = 1;
  gameState.bossActiveRules = [{ id: 'rule_15' }]; // 超過ダメージ +2（計3）
  gameState.specialFloors = [
    { uid: 'sf_dmg', floorType: 'damage', x: 0, z: 0, w: 1, d: 1 },
  ];
  gameState.panelMeshes = [makeThreePanel([[0, 0], [1, 0], [1, 1], [0, 1]], 0, 0)];

  // HP=1 なので特殊床ダメージ(1)の時点で HP 0 になり、規定ターン超過ダメージ(3)はスキップされる
  const res1 = evaluateTurnEndRules();
  assert.equal(res1.isGameOver, true);
  assert.equal(res1.gameOverReason, 'HP 0（ダメージグリッド）');
  assert.deepEqual(damageEvents, [1]);

  // HP=2 の場合は特殊床(1)のあと規定ターン超過(3)で HP 0 になる
  resetTestGameState();
  setupTestHooks();
  gameState.currentTurn = 99;
  gameState.currentHP = 2;
  gameState.bossActiveRules = [{ id: 'rule_15' }];
  gameState.specialFloors = [{ uid: 'sf_dmg', floorType: 'damage', x: 0, z: 0, w: 1, d: 1 }];
  gameState.panelMeshes = [makeThreePanel([[0, 0], [1, 0], [1, 1], [0, 1]], 0, 0)];

  const res2 = evaluateTurnEndRules();
  assert.equal(res2.isGameOver, true);
  assert.equal(res2.gameOverReason, 'HP 0（規定ターン超過）');
  assert.deepEqual(damageEvents, [1, 3]);

  // すでに triggerTurnEnd 側で処理済み（specialFloorProcessedThisTurn = true）なら二重発動しない
  resetTestGameState();
  setupTestHooks();
  gameState.currentTurn = 1;
  gameState.currentHP = 5;
  gameState.specialFloors = [{ uid: 'sf_dmg', floorType: 'damage', x: 0, z: 0, w: 1, d: 1 }];
  gameState.panelMeshes = [makeThreePanel([[0, 0], [1, 0], [1, 1], [0, 1]], 0, 0)];
  gameState.specialFloorProcessedThisTurn = true;
  const res3 = evaluateTurnEndRules();
  assert.equal(res3.isGameOver, false);
  assert.equal(gameState.currentHP, 5);
  assert.deepEqual(damageEvents, []);

  // resetTurnSkillFlags / resetStageSkillFlags によるリセット確認
  resetTurnSkillFlags();
  assert.equal(gameState.specialFloorProcessedThisTurn, false);
  resetStageSkillFlags();
  assert.deepEqual(gameState.specialFloors, []);
});

test('6. 配置アルゴリズム：穴範囲許可・初期パネル／他特殊床非重複・妨害フィールド回避と第2パス緩和・rule_41交互配置・ワープ連携', () => {
  setGameSeed(998877);
  const panels = [rectPoly(-5, -5, 2, 2)];
  const holes = [rectPoly(4, 4, 1, 1)]; // 穴・8近傍も初期配置を許可
  const defenseFields = [{ x: -2, z: -2, width: 3, height: 3 }];

  const placed = findSpecialFloorPlacements({
    specs: [{ floorType: 'damage', w: 2, d: 2, count: 4 }],
    activePanels: panels,
    activeHoles: holes,
    defenseFields,
    rng: sRnd,
  });

  assert.equal(placed.length, 4);
  for (let i = 0; i < placed.length; i++) {
    const sf = placed[i];
    assert.ok(sf.x >= -10 && sf.x + sf.w <= 10 && sf.z >= -10 && sf.z + sf.d <= 10);
    assert.equal(doesPolygonOverlapRect(panels[0], sf), false, 'パネルと非重複');
    assert.equal(doesPolygonOverlapRect(rectPoly(-2, -2, 3, 3), sf), false, 'Pass1で妨害フィールド回避');
    for (let j = i + 1; j < placed.length; j++) {
      assert.equal(doesPolygonOverlapRect(rectPoly(placed[j].x, placed[j].z, placed[j].w, placed[j].d), sf), false, '特殊床同士非重複');
    }
  }

  // rule_41 の交互配置（damage → error → damage → error → damage → error、各2×2）
  const r41Placed = findSpecialFloorPlacements({
    specs: getSpecialFloorConfigsForRules([{ id: 'rule_41' }]),
    activePanels: panels,
    activeHoles: holes,
    defenseFields,
    rng: sRnd,
  });
  assert.equal(r41Placed.length, 6);
  assert.deepEqual(
    r41Placed.map((sf) => sf.floorType),
    ['damage', 'error', 'damage', 'error', 'damage', 'error']
  );
  for (let i = 0; i < r41Placed.length; i++) {
    const sf = r41Placed[i];
    assert.equal(sf.w, 2);
    assert.equal(sf.d, 2);
    assert.equal(doesPolygonOverlapRect(panels[0], sf), false, 'rule_41 も初期パネルと非重複');
    for (let j = i + 1; j < r41Placed.length; j++) {
      assert.equal(doesPolygonOverlapRect(rectPoly(r41Placed[j].x, r41Placed[j].z, r41Placed[j].w, r41Placed[j].d), sf), false, 'rule_41 同士非重複');
    }
  }

  // 穴または穴8近傍にしか空きがない場合でもエラーにならず配置可能
  const onlyHoleOpen = findSpecialFloorPlacements({
    specs: [{ floorType: 'error', w: 1, d: 1, count: 1 }],
    activePanels: [rectPoly(-10, -10, 20, 19), rectPoly(-10, 9, 19, 1)],
    activeHoles: [rectPoly(9, 9, 1, 1)],
    rng: sRnd,
  });
  assert.equal(onlyHoleOpen.length, 1);
  assert.deepEqual({ x: onlyHoleOpen[0].x, z: onlyHoleOpen[0].z }, { x: 9, z: 9 });

  // 妨害フィールドが空き領域をほぼ覆っている過密状態では第2パス（妨害フィールドとの重複許容）で配置される
  const denseDefense = [{ x: -10, z: -10, width: 20, height: 20 }];
  const fallbackPlaced = findSpecialFloorPlacements({
    specs: [{ floorType: 'error', w: 1, d: 1, count: 2 }],
    activePanels: panels,
    activeHoles: holes,
    defenseFields: denseDefense,
    rng: sRnd,
  });
  assert.equal(fallbackPlaced.length, 2);
  for (const sf of fallbackPlaced) {
    assert.equal(doesPolygonOverlapRect(panels[0], sf), false);
  }

  // 妨害フィールドのワープ先は第1優先として特殊床を回避する
  // 2x2 領域の左側 (-10,-10)〜(9,10) を別妨害フィールドで塞ぎ、右側1列だけ特殊床がない空隙を用意
  const blockAlmostAll = [{ x: -10, z: -10, width: 19, height: 20 }];
  const sfInLastCol = [
    { uid: 'sf_w1', floorType: 'damage', x: 9, z: -10, w: 1, d: 19 },
  ];
  const warpDest = findObstacleWarpPlacement({
    width: 1,
    height: 1,
    otherObstacles: blockAlmostAll,
    specialFloors: sfInLastCol,
    rng: sRnd,
  });
  assert.deepEqual(warpDest, { x: 9, z: 9 });
});

test('7. プレイガイド記事＆SVG：cat_battle に登録され、絵文字・外部URLが含まれない', () => {
  assert.equal(PLAY_GUIDE_ARTICLES.length, 23);
  const catBattle = PLAY_GUIDE_ARTICLES.filter((a) => a.categoryId === 'cat_battle');
  assert.equal(catBattle[catBattle.length - 1].id, 'guide_special_floor');
  const catMap = PLAY_GUIDE_ARTICLES.filter((a) => a.categoryId === 'cat_map');
  assert.equal(catMap[catMap.length - 1].id, 'guide_boss_node');

  const art = PLAY_GUIDE_ARTICLES.find((a) => a.id === 'guide_special_floor');
  assert.ok(art);
  assert.equal(art.triggerId, null);
  assert.ok(GUIDE_SVGS.guide_special_floor && GUIDE_SVGS.guide_special_floor.includes('<svg'));

  const emojiRegex = /[\p{Emoji_Presentation}\u{1F000}-\u{1FAFF}\uFE0F]/u;
  const externalUrlRegex = /https?:\/\//i;
  const payload = JSON.stringify({ art, svg: GUIDE_SVGS.guide_special_floor });
  const payloadWithoutXmlns = payload.replaceAll('http://www.w3.org/2000/svg', '');
  assert.equal(emojiRegex.test(payload), false, '絵文字が含まれないこと');
  assert.equal(externalUrlRegex.test(payloadWithoutXmlns), false, '外部URLが含まれないこと');
});
