// tests/cost-and-combo.test.mjs
// コスト増減の視覚判定（getCardCostDisplayState）およびコンボSE関数（playComboHoleInSound）検証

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

const { defaultState, gameState } = await import('../src/state.js');
const { createCardInstance } = await import('../src/ui-overlays.js');
const { getCardCostDisplayState } = await import('../src/battle-rules.js');
const { playComboHoleInSound, playBossSpawnSound } = await import('../src/audio.js');

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error('NG:', msg);
  }
}

function resetState() {
  const fresh = structuredClone(defaultState);
  for (const key of Object.keys(fresh)) {
    gameState[key] = fresh[key];
  }
  gameState.currentTurn = 1;
  gameState.currentEnergy = 3;
}

// 1. 通常時（ベースコストと等しい）
resetState();
{
  const card7 = createCardInstance(7, 'c7'); // 平行移動1 (コスト1)
  const st = getCardCostDisplayState(card7, true);
  assert(
    st.state === 'normal' && st.baseCost === 1 && st.effectiveCost === 1 && st.fontColor === '#e0ffff' && st.ringColor === null,
    `通常時は state=normal であること (got ${JSON.stringify(st)})`
  );
}

// 2. コスト軽減時（【連携】 / スイングバイ / マスタリー / パルスエンジン / クワイエットスタート）
resetState();
{
  const card7 = createCardInstance(7, 'link_disc');
  card7.costDiscount = 1;
  const st = getCardCostDisplayState(card7, true);
  assert(
    st.state === 'discounted' && st.effectiveCost === 0 && st.fontColor === '#00ff66' && st.ringColor === '#00ff66',
    '【連携】で軽減時は state=discounted（緑色 #00ff66）になること'
  );
}

resetState();
{
  gameState.swingByCharges = 1;
  const card36 = createCardInstance(36, 'swing_disc'); // 対称移動（―） コスト2
  const st = getCardCostDisplayState(card36, true);
  assert(
    st.state === 'discounted' && st.baseCost === 2 && st.effectiveCost === 1 && st.fontColor === '#00ff66',
    '『スイングバイ』で軽減時は state=discounted（緑色）になること'
  );
}

resetState();
{
  gameState.ownedSkills = [{ id: 42 }]; // 1T目 最初の平行移動コスト0
  const card7 = createCardInstance(7, 'mast42');
  const st = getCardCostDisplayState(card7, true);
  assert(
    st.state === 'discounted' && st.effectiveCost === 0 && st.fontColor === '#00ff66',
    '『スライドマスタリー』有効時は state=discounted（緑色）になること'
  );
}

resetState();
{
  gameState.ownedSkills = [{ id: 34 }]; // 毎ターン3枚目(cardsPlayedThisTurn===3)コスト0
  gameState.cardsPlayedThisTurn = 3;
  const card28 = createCardInstance(28, 'pulse');
  const st = getCardCostDisplayState(card28, true);
  assert(
    st.state === 'discounted' && st.effectiveCost === 0 && st.fontColor === '#00ff66',
    '『パルスエンジン』有効時は state=discounted（緑色）になること'
  );
}

resetState();
{
  gameState.ownedSkills = [{ id: 33 }]; // 1T目 特殊カードコスト-1
  const card51 = createCardInstance(51, 'quiet'); // 緊急補充 コスト1
  const st = getCardCostDisplayState(card51, true);
  assert(
    st.state === 'discounted' && st.effectiveCost === 0 && st.fontColor === '#00ff66',
    '『クワイエットスタート』有効時は state=discounted（緑色）になること'
  );
}

// 3. コスト増加時（「ボトルネック」ID 102 が手札にある場合）
resetState();
{
  const bottle = createCardInstance(102, 'b1');
  gameState.handCards = [{ userData: bottle }];
  const card7 = createCardInstance(7, 'inc');
  const st = getCardCostDisplayState(card7, true);
  assert(
    st.state === 'increased' && st.baseCost === 1 && st.effectiveCost === 2 && st.fontColor === '#ff3b3b' && st.ringColor === '#ff3b3b',
    'ボトルネック所持によりコスト増加時は state=increased（赤色 #ff3b3b）になること'
  );
  // ボトルネック自身は +1 対象外なので normal
  const bottleSt = getCardCostDisplayState(bottle, true);
  assert(
    bottleSt.state === 'normal' && bottleSt.effectiveCost === 2,
    'ボトルネック自身は増加対象外のため state=normal であること'
  );
}

// 4. 軽減と増加の相殺判定（実効 === ベース -> normal、実効 > ベース -> increased）
resetState();
{
  const bottle1 = createCardInstance(102, 'b1');
  const bottle2 = createCardInstance(102, 'b2');
  gameState.handCards = [{ userData: bottle1 }];
  const card7 = createCardInstance(7, 'cancel_out');
  card7.costDiscount = 1; // 1 - 1 + 1 = 1 (相殺)
  assert(getCardCostDisplayState(card7, true).state === 'normal', '軽減と増加が相殺してベースコストと同じなら normal になること');

  gameState.handCards.push({ userData: bottle2 }); // 1 - 1 + 2 = 2 > 1
  assert(getCardCostDisplayState(card7, true).state === 'increased', '相殺後もベースコストより重ければ increased になること');
}

// 5. 全エナジー（ID 23）や使用不可（105/108）、および useEffectiveCost=false の扱い
resetState();
{
  gameState.handCards = [{ userData: createCardInstance(102, 'b1') }];
  assert(getCardCostDisplayState(createCardInstance(23, 'x'), true).state === 'normal', '全エナジーカードは常に normal であること');
  assert(getCardCostDisplayState(createCardInstance(105, 'u105'), true).state === 'normal', '使用不可カード(105)は常に normal であること');
  assert(getCardCostDisplayState(createCardInstance(108, 'u108'), true).state === 'normal', '使用不可カード(108)は常に normal であること');

  const card7 = createCardInstance(7, 'no_eff');
  assert(getCardCostDisplayState(card7, false).state === 'normal', 'useEffectiveCost=false 指定時は変動なし扱いになること');
}

// 6. playComboHoleInSound / playBossSpawnSound / renderQuality 初期値検証
assert(defaultState.renderQuality === 'high', 'defaultState.renderQuality の初期値が "high" であること');
assert(typeof playComboHoleInSound === 'function', 'playComboHoleInSound が関数としてエクスポートされていること');
assert(typeof playBossSpawnSound === 'function', 'playBossSpawnSound が関数としてエクスポートされていること');
playComboHoleInSound(2);
playComboHoleInSound(3);
playBossSpawnSound();

if (failures > 0) {
  console.error(`❌ cost-and-combo.test.mjs 失敗: ${failures}件`);
  process.exit(1);
}
console.log('✅ cost-and-combo.test.mjs 全件合格');
