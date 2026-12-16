// tests/stage-solver.test.mjs
// ステージデータ本結線・ボスマージ・報酬計算・レアリティ確率更新・初期自動配置ソルバー検証

const makeDummyEl = () => ({
  style: { setProperty: () => {} },
  classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
  setAttribute: () => {},
  addEventListener: () => {},
  querySelectorAll: () => [],
  appendChild: () => {},
  getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
  innerText: '',
  innerHTML: '',
  onclick: null,
});
const els = new Map();
globalThis.document = {
  getElementById: (id) => {
    if (!els.has(id)) els.set(id, makeDummyEl());
    return els.get(id);
  },
  querySelectorAll: () => [],
  createElement: () => makeDummyEl(),
  addEventListener: () => {},
  body: makeDummyEl(),
};
globalThis.window = { innerWidth: 1280, innerHeight: 720 };

const { STAGE_DATA, DISTANCE_BANDS, LAST_NODE_STAGE, getShapeVertices } = await import('../src/masters.js');
const { gameState, defaultState } = await import('../src/state.js');
const { setGameSeed, sRnd } = await import('../src/prng.js');
const { polygonsIntersect, solveStagePlacements } = await import('../src/geometry.js');
const {
  getCurrentStageData,
  getEffectiveMaxTurns,
  selectStageIdForNode,
  pickBossSpecialRules,
  calculateStageClearRewards,
} = await import('../src/battle-rules.js');
const {
  advanceRarityRate,
  drawRandomCardChoices,
  getActiveTempRareBonus,
  HARD_NODE_TEMP_RARE_BONUS,
} = await import('../src/ui-overlays.js');

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error('NG:', msg);
  }
}

// 1. defaultState.seenStageIds & STAGE_DATA ID 検索 / ボスマージ / 規定ターン
assert(Array.isArray(defaultState.seenStageIds), 'defaultState.seenStageIds が配列であること');
for (const st of STAGE_DATA) {
  if (st.nodeType === 'normal' || st.nodeType === 'hard') {
    gameState.isBossStage = false;
    gameState.currentStageIdx = st.id;
    const resolved = getCurrentStageData();
    assert(resolved.id === st.id, `STAGE_DATA ID検索不一致: ${st.id}`);
    assert(resolved.maxTurns === st.maxTurns, `規定ターン不一致: ${st.id}`);
    gameState.runDifficulty = 1;
    gameState.activeUpgradeIds = [];
    gameState.bossActiveRules = [];
    gameState.ownedSkills = [];
    assert(getEffectiveMaxTurns(resolved.maxTurns) === st.maxTurns, `getEffectiveMaxTurns 不一致: ${st.id}`);
  } else if (st.nodeType === 'boss') {
    gameState.isBossStage = true;
    gameState.currentStageIdx = st.id;
    gameState.runDifficulty = 4;
    gameState.bossActiveRules = [];
    const boss = getCurrentStageData();
    assert(boss.id === st.id && boss.isBoss === true, `ボスステージ解決失敗: ${st.id}`);
    assert(boss.maxTurns === st.maxTurns, `ボス規定ターンがマスター値と一致: ${st.id}`);
    assert(boss.bossMaxHP === 7, `難易度4ボス基礎HP=7: got ${boss.bossMaxHP}`);
    assert(boss.initialShapes.length >= 2, `ボス初期図形マージ確認: ${st.id}`);
    assert(boss.spawnPoolShapes.length >= 4, `ボス補充図形プールマージ確認: ${st.id}`);
  }
}
console.log('OK: STAGE_DATA ID検索・ボスマージ・規定ターン参照');

// 2. selectStageIdForNode の重複除外確認
gameState.seenStageIds = [];
gameState.runDifficulty = 1;
const pickedIds = new Set();
for (let i = 0; i < 6; i++) {
  const sid = selectStageIdForNode({ type: 'normal', floor: i + 1 }, 12);
  pickedIds.add(sid);
}
assert(pickedIds.size === 6 && gameState.seenStageIds.length === 6, 'seenStageIds によるステージ重複除外');
console.log('OK: selectStageIdForNode 重複除外');

// 3. calculateStageClearRewards の倍率計算確認
gameState.isBossStage = false;
gameState.isTutorialMode = false;
gameState.currentStageIdx = 401;
gameState.currentMapNodeId = 'n1';
gameState.currentMapNodeType = 'hard';
gameState.runDifficulty = 4; // creditMult = 0.90
gameState.bossActiveRules = [];
setGameSeed(12345);
const rwHard = calculateStageClearRewards();
assert(rwHard.isHardNode === true && rwHard.earnedCredits >= 22 && rwHard.earnedCredits <= 45, `ハードCR範囲確認: ${rwHard.earnedCredits}`);
console.log('OK: calculateStageClearRewards 難易度/ノード倍率');

// 4. 全ステージ + 妨害フィールド(3x3 + 1x4)での初期自動配置ソルバー検証
setGameSeed(777);
const heavyObstacles = [
  { x: -3, z: -2, width: 3, height: 3 },
  { x: 4, z: -4, width: 1, height: 4 },
];
const normalAndHard = STAGE_DATA.filter(s => s.nodeType === 'normal' || s.nodeType === 'hard');
for (const st of normalAndHard) {
  const placements = solveStagePlacements(st.shapes, {
    rng: sRnd,
    obstacles: heavyObstacles,
    shapeVerticesResolver: getShapeVertices,
    distanceBands: DISTANCE_BANDS,
  });
  assert(placements && placements.length === st.shapes.length, `配置失敗: stage ${st.id}`);
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    for (const v of [...p.pVerts, ...p.hVerts]) {
      assert(v.x >= -10 && v.x <= 10 && v.y >= -10 && v.y <= 10, `盤面外: stage ${st.id}`);
    }
    assert(!polygonsIntersect(p.pVerts, p.hVerts), `自ペア重複: stage ${st.id}`);
    for (const obs of heavyObstacles) {
      const obsPoly = [
        { x: obs.x, y: obs.z },
        { x: obs.x + obs.width, y: obs.z },
        { x: obs.x + obs.width, y: obs.z + obs.height },
        { x: obs.x, y: obs.z + obs.height },
      ];
      assert(!polygonsIntersect(p.pVerts, obsPoly), `パネルが妨害フィールドと重複: stage ${st.id}`);
      assert(!polygonsIntersect(p.hVerts, obsPoly), `穴が妨害フィールドと重複: stage ${st.id}`);
    }
    for (let j = i + 1; j < placements.length; j++) {
      assert(!polygonsIntersect(p.pVerts, placements[j].pVerts), `パネル同士が重複: stage ${st.id}`);
    }
  }
}
console.log(`OK: 全${normalAndHard.length}ステージ（4図形＋3x3＆1x4妨害フィールドあり）配置成功`);

// 5. [P1-16] ダブルチャンス時のRARE当選後リセット & 一時レア補正検証
gameState.currentMapNodeType = 'hard';
gameState.activeShopState = null;
gameState.activeRestState = null;
gameState.activeEventState = null;
assert(getActiveTempRareBonus() === HARD_NODE_TEMP_RARE_BONUS, 'ハードノード一時レア補正が有効であること');

gameState.cardRareDropRate = 40;
// 1回目に RARE が含まれるケースで 0% にリセットされること
advanceRarityRate('card', [{ id: 1, 'レアリティ': 'common' }, { id: 24, 'レアリティ': 'rare' }]);
assert(gameState.cardRareDropRate === 0, `1回目RARE当選後に0%リセットされること: got ${gameState.cardRareDropRate}`);
// RARE 非当選時は +10%
advanceRarityRate('card', [{ id: 7, 'レアリティ': 'common' }]);
assert(gameState.cardRareDropRate === 10, `RARE非当選時に+10%されること: got ${gameState.cardRareDropRate}`);
// 一時レア補正（advanceRate: false）で永続レートが汚染されないこと
setGameSeed(999);
const preview = drawRandomCardChoices(3, 1, { tempRareBonus: 15, advanceRate: false });
assert(preview.length === 3 && gameState.cardRareDropRate === 10, 'advanceRate: false のとき永続レートが変化しないこと');
console.log('OK: advanceRarityRate & ハード一時レア補正');

// 6. pickBossSpecialRules の出力構造確認
gameState.runDifficulty = 8;
const bossRules = pickBossSpecialRules(undefined, 'boss');
assert(bossRules.length === 3 && bossRules.every(r => r.name && r.desc), 'ボス特殊ルール3件選出確認');
console.log('OK: pickBossSpecialRules');

if (failures > 0) {
  console.error(`合計 ${failures} 件の失敗`);
  process.exit(1);
}
console.log('ALL TESTS PASSED');
