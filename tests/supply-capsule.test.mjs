// tests/supply-capsule.test.mjs
// 新ギミック「補給カプセル」の単体・統合ロジックテスト

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  MAX_HAND_IN_TURN,
  defaultState,
  gameState,
  captureGameStateSnapshot,
  restoreGameStateSnapshot,
} from '../src/state.js';
import {
  getPolygonOccupiedCells,
  doesPolygonOverlapCell,
  solveStagePlacements,
  findObstacleWarpPlacement,
} from '../src/geometry.js';
import { getShapeVertices, PLAY_GUIDE_ARTICLES, GUIDE_SVGS } from '../src/masters.js';
import { setGameSeed, sRnd } from '../src/prng.js';
import {
  SUPPLY_CAPSULE_TYPES,
  SUPPLY_CAPSULE_UNDO_MAX,
  bindBattleRuleHooks,
  canSpawnSupplyCapsuleOnGoal,
  spawnSupplyCapsuleFromHole,
  collectOverlappingSupplyCapsules,
  clearSupplyCapsules,
  resetTransientUndoCountToMax,
  createCardInstance,
} from '../src/battle-rules.js';
import {
  createRunSaveSnapshot,
  applyRunSaveToGameState,
  createDefaultProfileSave,
  saveProfileToStorage,
  loadProfileFromStorage,
} from '../src/save-profile.js';
const dummyElMap = new Map();
const makeDummyEl = () => ({
  style: { setProperty: () => {}, display: 'none' },
  classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
  dataset: {},
  setAttribute: () => {},
  addEventListener: () => {},
  querySelectorAll: () => [],
  appendChild: () => {},
  getContext: () => null,
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
  innerText: '',
  innerHTML: '',
  value: '',
  checked: false,
  disabled: false,
  scrollTop: 0,
  onclick: null,
});
if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    getElementById: (id) => {
      if (!dummyElMap.has(id)) dummyElMap.set(id, makeDummyEl());
      return dummyElMap.get(id);
    },
    querySelectorAll: () => [],
    createElement: () => makeDummyEl(),
    addEventListener: () => {},
    body: makeDummyEl(),
  };
}
if (typeof globalThis.window === 'undefined') {
  globalThis.window = { innerWidth: 1280, innerHeight: 720 };
}
const memStorageMap = new Map();
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = {
    getItem: (k) => (memStorageMap.has(k) ? memStorageMap.get(k) : null),
    setItem: (k, v) => memStorageMap.set(k, String(v)),
    removeItem: (k) => memStorageMap.delete(k),
    clear: () => memStorageMap.clear(),
  };
}

const {
  bindUiOverlayHooks,
  triggerPlayGuideEvents,
  closePlayGuideModal,
  isPlayGuideArticleSeen,
  resetAllSeenPlayGuides,
} = await import('../src/ui-overlays.js');
import { MapCore } from '../src/map-core.js';

function resetTestGameState() {
  const fresh = structuredClone(defaultState);
  for (const key of Object.keys(fresh)) {
    gameState[key] = fresh[key];
  }
  gameState.isTutorialMode = false;
  gameState.isBossStage = false;
  gameState.runDifficulty = 1;
  gameState.currentTurn = 1;
  gameState.currentEnergy = 3;
  gameState.maxHP = 10;
  gameState.currentHP = 10;
  gameState.maxUndoCount = 3;
  gameState.totalUndoCount = 3;
  gameState.supplyCapsules = [];
  gameState.supplyCapsuleSeq = 0;
  gameState.handCards = [];
  gameState.drawPile = [];
  gameState.discardPile = [];
  gameState.ownedSkills = [];
  setGameSeed(123456);
}

function setupBattleRuleHooksForTest() {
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
    updateObstacleTurnVisuals: () => {},
    refreshAllHandCardVisuals: () => {},
    updateCardPositions: () => {},
    getPolygonOccupiedCells: (target) => getPolygonOccupiedCells(target),
    doesPolygonOverlapCell: (target, x, z) => doesPolygonOverlapCell(target, x, z),
    getHandCount: () => gameState.handCards.length,
    drawCard: () => {
      if (gameState.drawPile.length === 0 && gameState.discardPile.length > 0) {
        gameState.drawPile = [...gameState.discardPile];
        gameState.discardPile = [];
      }
      if (gameState.drawPile.length === 0) return null;
      const card = gameState.drawPile.pop();
      if (gameState.handCards.length >= MAX_HAND_IN_TURN) {
        gameState.discardPile.push(card);
        return null;
      }
      gameState.handCards.push({ userData: card });
      return card;
    },
  });
}

setupBattleRuleHooksForTest();

test('1. 出現条件：1枚パネルでは出現せず、2枚以上ステージの最後以外のゴールで占有マス内に出現する', () => {
  resetTestGameState();

  // 1枚ステージ（最後の1枚を入れてクリア）：出現しない
  assert.equal(canSpawnSupplyCapsuleOnGoal({ allCleared: true, remainingCount: 0, isFinishingBlow: false }), false);

  // 2枚以上ステージで最後以外のゴール：出現する
  assert.equal(canSpawnSupplyCapsuleOnGoal({ allCleared: false, remainingCount: 1, isFinishingBlow: false }), true);

  // 凹L字多角形：[(0,0), (2,0), (2,1), (1,1), (1,2), (0,2)] -> 占有マスは (0,0),(1,0),(0,1) の3マスのみ。(1,1)の凹み外マスは含まれない
  const lPoly = [
    { x: 0, z: 0 },
    { x: 2, z: 0 },
    { x: 2, z: 1 },
    { x: 1, z: 1 },
    { x: 1, z: 2 },
    { x: 0, z: 2 },
  ];
  const occupied = getPolygonOccupiedCells(lPoly);
  assert.equal(occupied.length, 3);
  const occupiedKeys = new Set(occupied.map(c => `${c.x},${c.z}`));
  assert.ok(occupiedKeys.has('0,0') && occupiedKeys.has('1,0') && occupiedKeys.has('0,1'));
  assert.ok(!occupiedKeys.has('1,1'), '凹部の空きマスは占有マスに含まれないこと');

  // 20回抽選しても常にL字占有マス内＆有効4種のいずれかであること
  for (let i = 0; i < 20; i++) {
    const cap = spawnSupplyCapsuleFromHole(lPoly, { rng: sRnd });
    assert.ok(cap);
    assert.ok(occupiedKeys.has(`${cap.x},${cap.z}`), `出現マス (${cap.x},${cap.z}) が占有マス内であること`);
    assert.ok(SUPPLY_CAPSULE_TYPES.includes(cap.type));
  }
});

test('2. ボス戦：とどめ以外のゴールで出現し、とどめゴールでは出現しない', () => {
  resetTestGameState();
  gameState.isBossStage = true;

  assert.equal(canSpawnSupplyCapsuleOnGoal({ allCleared: false, remainingCount: 0, isFinishingBlow: false }), true);
  assert.equal(canSpawnSupplyCapsuleOnGoal({ allCleared: true, remainingCount: 0, isFinishingBlow: true }), false);
});

test('3. チュートリアルでは出現・取得されず、SIM-00（難易度0）では出現する', () => {
  resetTestGameState();
  const rect = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];

  // チュートリアル：除外
  gameState.isTutorialMode = true;
  assert.equal(canSpawnSupplyCapsuleOnGoal({ allCleared: false, remainingCount: 1 }), false);
  assert.equal(spawnSupplyCapsuleFromHole(rect), null);

  // SIM-00：出現する
  gameState.isTutorialMode = false;
  gameState.runDifficulty = 0;
  assert.equal(canSpawnSupplyCapsuleOnGoal({ allCleared: false, remainingCount: 1 }), true);
  const cap = spawnSupplyCapsuleFromHole(rect);
  assert.ok(cap);
  assert.equal(cap.x, 0);
  assert.equal(cap.z, 0);
});

test('4. 重なり判定：辺・頂点接触では未取得、面積交差 > 0 の停止時のみ取得され複数同時取得も可能', () => {
  resetTestGameState();
  gameState.currentHP = 5;
  gameState.supplyCapsules = [
    { uid: 'cap_edge', type: 'hp', x: 1, z: 0 },      // パネル (0,0)-(1,1) と辺接触のみ
    { uid: 'cap_vertex', type: 'energy', x: 1, z: 1 }, // パネル (0,0)-(1,1) と頂点接触のみ
    { uid: 'cap_hit1', type: 'hp', x: 3, z: 3 },      // 後で別パネルで同時取得
    { uid: 'cap_hit2', type: 'energy', x: 4, z: 3 },  // 後で別パネルで同時取得
  ];

  // (0,0)-(1,1) の1×1パネル：辺・頂点接触のカプセルは取得されない
  const panelTouch = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }];
  const resTouch = collectOverlappingSupplyCapsules(panelTouch);
  assert.equal(resTouch.length, 0);
  assert.equal(gameState.supplyCapsules.length, 4);
  assert.equal(gameState.currentHP, 5);
  assert.equal(gameState.currentEnergy, 3);

  // (3,3)-(5,4) の1×2パネル：cap_hit1 と cap_hit2 の2個を同時に取得
  const panelHit = [{ x: 3, z: 3 }, { x: 5, z: 3 }, { x: 5, z: 4 }, { x: 3, z: 4 }];
  const resHit = collectOverlappingSupplyCapsules(panelHit);
  assert.equal(resHit.length, 2);
  assert.equal(gameState.currentHP, 6);
  assert.equal(gameState.currentEnergy, 5);
  assert.equal(gameState.supplyCapsules.length, 2);
});

test('5. 4種の効果適用（リペアブースト除外・上限突破・手札上限パス・次階層UNDOリセット）と満タン空振り消滅', () => {
  resetTestGameState();
  const unitAt = (x, z) => [{ x, z }, { x: x + 1, z }, { x: x + 1, z: z + 1 }, { x, z: z + 1 }];

  // HP回復：リペアブースト(id:12)所持中でも固定+1
  gameState.ownedSkills = [{ id: 12 }];
  gameState.currentHP = 7;
  gameState.maxHP = 10;
  gameState.supplyCapsules = [{ uid: 'c_hp1', type: 'hp', x: 0, z: 0 }];
  let res = collectOverlappingSupplyCapsules(unitAt(0, 0));
  assert.equal(res[0].triggered, true);
  assert.equal(res[0].floatText, '+1 HP');
  assert.equal(gameState.currentHP, 8);

  // HP満タン時は空振り消滅
  gameState.currentHP = 10;
  gameState.supplyCapsules = [{ uid: 'c_hp2', type: 'hp', x: 0, z: 0 }];
  res = collectOverlappingSupplyCapsules(unitAt(0, 0));
  assert.equal(res[0].triggered, false);
  assert.equal(res[0].floatText, 'HP FULL');
  assert.equal(gameState.supplyCapsules.length, 0);

  // エナジー回復：最大値を超えて+2
  gameState.currentEnergy = 3;
  gameState.supplyCapsules = [{ uid: 'c_en', type: 'energy', x: 0, z: 0 }];
  res = collectOverlappingSupplyCapsules(unitAt(0, 0));
  assert.equal(res[0].triggered, true);
  assert.equal(res[0].floatText, '+2 EN');
  assert.equal(gameState.currentEnergy, 5);

  // ドロー2枚：手札9枚・山札2枚のとき1枚手札に入り、2枚目は上限超過で捨て札へ
  gameState.handCards = Array.from({ length: 9 }, (_, i) => ({ userData: createCardInstance(7, `h_${i}`) }));
  gameState.drawPile = [createCardInstance(7, 'd1'), createCardInstance(7, 'd2')];
  gameState.discardPile = [];
  gameState.supplyCapsules = [{ uid: 'c_dr1', type: 'draw', x: 0, z: 0 }];
  res = collectOverlappingSupplyCapsules(unitAt(0, 0));
  assert.equal(res[0].triggered, true);
  assert.equal(res[0].floatText, '+2 DRAW');
  assert.equal(gameState.handCards.length, MAX_HAND_IN_TURN);
  assert.equal(gameState.discardPile.length, 1);

  // 手札上限10枚到達時は空振り消滅
  gameState.supplyCapsules = [{ uid: 'c_dr2', type: 'draw', x: 0, z: 0 }];
  res = collectOverlappingSupplyCapsules(unitAt(0, 0));
  assert.equal(res[0].triggered, false);
  assert.equal(res[0].floatText, 'HAND FULL');
  assert.equal(gameState.supplyCapsules.length, 0);

  // UNDO回復：maxUndoCount=3 を超えて9まで増加でき、9以上なら空振り消滅
  gameState.maxUndoCount = 3;
  gameState.totalUndoCount = 8;
  gameState.supplyCapsules = [{ uid: 'c_un1', type: 'undo', x: 0, z: 0 }];
  res = collectOverlappingSupplyCapsules(unitAt(0, 0));
  assert.equal(res[0].triggered, true);
  assert.equal(res[0].floatText, '+1 UNDO');
  assert.equal(gameState.totalUndoCount, SUPPLY_CAPSULE_UNDO_MAX);

  gameState.supplyCapsules = [{ uid: 'c_un2', type: 'undo', x: 0, z: 0 }];
  res = collectOverlappingSupplyCapsules(unitAt(0, 0));
  assert.equal(res[0].triggered, false);
  assert.equal(res[0].floatText, 'UNDO MAX');
  assert.equal(gameState.totalUndoCount, SUPPLY_CAPSULE_UNDO_MAX);

  // 次階層遷移時は本来の maxUndoCount に戻る
  resetTransientUndoCountToMax();
  assert.equal(gameState.totalUndoCount, 3);
});

test('6. UNDO（一手戻し）スナップショットによる出現・取得・獲得リソースの完全巻き戻し', () => {
  resetTestGameState();
  gameState.currentHP = 6;
  gameState.currentEnergy = 2;
  gameState.totalUndoCount = 3;
  gameState.supplyCapsules = [{ uid: 'cap_1', type: 'hp', x: 2, z: 2 }];
  gameState.supplyCapsuleSeq = 1;

  // カード実行前スナップショット保存
  const snap = captureGameStateSnapshot();

  // 移動後にカプセル回収＋別ホールから新規出現
  collectOverlappingSupplyCapsules([{ x: 2, z: 2 }, { x: 3, z: 2 }, { x: 3, z: 3 }, { x: 2, z: 3 }]);
  assert.equal(gameState.currentHP, 7);
  assert.equal(gameState.supplyCapsules.length, 0);
  const spawned = spawnSupplyCapsuleFromHole([{ x: -2, z: -2 }, { x: -1, z: -2 }, { x: -1, z: -1 }, { x: -2, z: -1 }]);
  assert.ok(spawned);
  assert.equal(gameState.supplyCapsules.length, 1);

  // UNDO 復元
  restoreGameStateSnapshot(snap);
  assert.equal(gameState.currentHP, 6);
  assert.equal(gameState.currentEnergy, 2);
  assert.equal(gameState.totalUndoCount, 3);
  assert.equal(gameState.supplyCapsuleSeq, 1);
  assert.deepEqual(gameState.supplyCapsules, [{ uid: 'cap_1', type: 'hp', x: 2, z: 2 }]);
});

test('7. 中断セーブ保存/復元およびボス補充・妨害フィールド配置ソルバーとの非重複保証', () => {
  resetTestGameState();
  gameState.persistentDeck = [{ uid: 'd1', cardId: 7, temporary: false, tempKeywords: [] }];
  gameState.supplyCapsules = [
    { uid: 'cap_1', type: 'draw', x: 0, z: 0 },
    { uid: 'cap_2', type: 'undo', x: -3, z: 2 },
  ];
  gameState.supplyCapsuleSeq = 2;

  const mapCore = new MapCore();
  mapCore.generate(424242);
  const runSave = createRunSaveSnapshot({
    mapCore,
    difficulty: 'normal',
    location: 'battle',
  });
  assert.equal(runSave.state.supplyCapsules.length, 2);

  // 状態初期化後に中断セーブから復元
  resetTestGameState();
  applyRunSaveToGameState(runSave);
  assert.deepEqual(gameState.supplyCapsules, [
    { uid: 'cap_1', type: 'draw', x: 0, z: 0 },
    { uid: 'cap_2', type: 'undo', x: -3, z: 2 },
  ]);
  assert.equal(gameState.supplyCapsuleSeq, 2);

  // テスト：盤面のほとんどが埋まり特定の1x1マスだけ空いている状況でも、カプセル占有マスへは配置されない
  const cap = { uid: 'cap_only', type: 'hp', x: 0, z: 0 };
  const placements = solveStagePlacements(
    [{ shapeKey: 'RECT_1X2', distanceBand: 'near', holeRotation: 0, holeMirror: false }],
    {
      rng: sRnd,
      supplyCapsules: [cap],
      shapeVerticesResolver: getShapeVertices,
    }
  );
  assert.ok(placements && placements.length === 1);
  assert.equal(doesPolygonOverlapCell(placements[0].pVerts, 0, 0), false);
  assert.equal(doesPolygonOverlapCell(placements[0].hVerts, 0, 0), false);

  // 妨害フィールドワープ：カプセル位置 (0,0) を必ず回避すること
  for (let i = 0; i < 30; i++) {
    const dest = findObstacleWarpPlacement({
      width: 3,
      height: 3,
      supplyCapsules: [cap],
      rng: sRnd,
    });
    assert.ok(dest);
    const obsPoly = [
      new THREE.Vector2(dest.x, dest.z),
      new THREE.Vector2(dest.x + 3, dest.z),
      new THREE.Vector2(dest.x + 3, dest.z + 3),
      new THREE.Vector2(dest.x, dest.z + 3),
    ];
    assert.equal(doesPolygonOverlapCell(obsPoly, 0, 0), false, '妨害フィールドワープ先がカプセルと重ならないこと');
  }
});

test('8. Three.js パネルメッシュ（localPoints + rotation）での出現マス抽選・停止位置回収統合', () => {
  resetTestGameState();
  gameState.currentHP = 4;

  // L字凹多角形メッシュを本番同様の姿勢（rotation.x = PI/2）で作成
  const localPoints = getShapeVertices('L_SHAPE').map(([x, y]) => new THREE.Vector2(x, y));
  const holeMesh = new THREE.Object3D();
  holeMesh.rotation.set(Math.PI / 2, 0, 0);
  holeMesh.position.set(2, 0, 2);
  holeMesh.userData = { localPoints };
  holeMesh.updateMatrixWorld(true);

  const spawned = spawnSupplyCapsuleFromHole(holeMesh, { rng: sRnd });
  assert.ok(spawned);
  // L_SHAPE 占有マスのいずれかに出現していること
  const occupied = getPolygonOccupiedCells(holeMesh);
  assert.ok(occupied.some(c => c.x === spawned.x && c.z === spawned.z));

  // 別メッシュをカプセル位置へ移動させて回収できること
  const movedPanel = new THREE.Object3D();
  movedPanel.rotation.set(Math.PI / 2, 0, 0);
  movedPanel.position.set(spawned.x, 0, spawned.z);
  movedPanel.visible = true;
  movedPanel.userData = {
    localPoints: [new THREE.Vector2(0, 0), new THREE.Vector2(1, 0), new THREE.Vector2(1, 1), new THREE.Vector2(0, 1)],
  };
  movedPanel.updateMatrixWorld(true);

  const collected = collectOverlappingSupplyCapsules(movedPanel);
  assert.equal(collected.length, 1);
  assert.equal(collected[0].uid, spawned.uid);
  assert.equal(gameState.supplyCapsules.length, 0);
});

test('9. プレイガイド記事・図解SVG・on_first_supply_capsule 初回自動表示トリガー連動', () => {
  resetTestGameState();
  memStorageMap.clear();

  // 記事・SVG・トリガー定義の確認
  const catBattleArticles = PLAY_GUIDE_ARTICLES.filter(a => a.categoryId === 'cat_battle');
  assert.equal(catBattleArticles.length, 7);
  assert.equal(catBattleArticles[catBattleArticles.length - 1].id, 'guide_supply_capsule');
  const art = PLAY_GUIDE_ARTICLES.find(a => a.id === 'guide_supply_capsule');
  assert.ok(art);
  assert.equal(art.title, '補給カプセル');
  assert.equal(art.triggerId, 'on_first_supply_capsule');
  assert.equal(art.priority, 18);
  assert.ok(GUIDE_SVGS.guide_supply_capsule && GUIDE_SVGS.guide_supply_capsule.includes('<svg'));

  let profile = saveProfileToStorage(createDefaultProfileSave());
  let previewStartCalls = 0;
  let previewStopCalls = 0;
  bindUiOverlayHooks({
    getProfile: () => profile,
    setProfile: (next) => { profile = next; },
    startSupplyCapsuleGuidePreview: () => { previewStartCalls += 1; },
    stopSupplyCapsuleGuidePreview: () => { previewStopCalls += 1; },
  });

  // チュートリアル中はトリガー発火しない
  gameState.isTutorialMode = true;
  assert.equal(triggerPlayGuideEvents('on_first_supply_capsule'), false);
  assert.equal(isPlayGuideArticleSeen('guide_supply_capsule', profile), false);

  // 通常バトル時は初回のみモーダル表示し、閉じると既読保存される
  gameState.isTutorialMode = false;
  assert.equal(triggerPlayGuideEvents('on_first_supply_capsule'), true);
  assert.equal(gameState.currentGuideArticleId, 'guide_supply_capsule');
  assert.equal(gameState.pendingAutoGuideArticleId, 'guide_supply_capsule');
  const paneHtml = document.getElementById('guide-article-pane').innerHTML;
  assert.ok(paneHtml.includes('guide-capsule-model-strip'), '3Dモデル一覧ストリップが描画されること');
  assert.ok(paneHtml.includes('guide-supply-capsule-canvas'), '3Dモデル用canvasが含まれること');
  assert.equal(previewStartCalls, 1, '3Dモデルプレビュー開始フックが呼ばれること');
  closePlayGuideModal();
  assert.ok(previewStopCalls >= 1, 'モーダル閉鎖時に3Dモデルプレビュー停止フックが呼ばれること');
  assert.equal(isPlayGuideArticleSeen('guide_supply_capsule', loadProfileFromStorage()), true);

  // 2回目は既読のため自動表示されない
  assert.equal(triggerPlayGuideEvents('on_first_supply_capsule'), false);

  // 既読リセット後は再び自動表示対象になる（autoPlayGuide=false なら非表示で既読化）
  resetAllSeenPlayGuides();
  assert.equal(isPlayGuideArticleSeen('guide_supply_capsule', loadProfileFromStorage()), false);
  profile = saveProfileToStorage({ ...loadProfileFromStorage(), autoPlayGuide: false });
  assert.equal(triggerPlayGuideEvents('on_first_supply_capsule'), false);
  assert.equal(isPlayGuideArticleSeen('guide_supply_capsule', loadProfileFromStorage()), true);
});

test('10. ステージクリア時の補給カプセル状態消去（clearSupplyCapsules）', () => {
  resetTestGameState();
  gameState.supplyCapsules = [
    { uid: 'cap_1', type: 'hp', x: 1, z: 2 },
    { uid: 'cap_2', type: 'energy', x: -3, z: 0 },
  ];
  gameState.supplyCapsuleSeq = 2;

  clearSupplyCapsules();

  assert.deepEqual(gameState.supplyCapsules, []);
  assert.equal(gameState.supplyCapsuleSeq, 0);
});
