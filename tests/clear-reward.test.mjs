// tests/clear-reward.test.mjs
// リザルト画面スキル報酬の二重入手バグ修正（claimed 状態遷移・4枠満杯入れ替え・ドラフトコールバック）検証

const makeDummyEl = (tag = 'div') => {
  const el = {
    tagName: tag.toUpperCase(),
    children: [],
    style: { setProperty: () => {} },
    classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
    setAttribute: () => {},
    addEventListener: () => {},
    querySelectorAll: () => [],
    appendChild: (child) => {
      el.children.push(child);
      return child;
    },
    _innerHTML: '',
    get innerHTML() {
      return el._innerHTML;
    },
    set innerHTML(val) {
      el._innerHTML = String(val ?? '');
      if (val === '') el.children = [];
    },
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }),
    innerText: '',
    offsetWidth: 100,
    onclick: null,
    getContext: () => null,
    remove: () => {},
  };
  return el;
};

const els = new Map();
globalThis.document = {
  getElementById: (id) => {
    if (!els.has(id)) els.set(id, makeDummyEl('div'));
    return els.get(id);
  },
  querySelectorAll: () => [],
  createElement: (tag) => makeDummyEl(tag),
  addEventListener: () => {},
  body: makeDummyEl('body'),
};
globalThis.window = { innerWidth: 1280, innerHeight: 720 };

// ネオン演出の setTimeout をテスト中のみ即時発火させる
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn) => {
  fn();
  return 1;
};

const { SKILL_MASTER } = await import('../src/masters.js');
const { MAX_SKILLS, defaultState, gameState } = await import('../src/state.js');
const { getSkillCount } = await import('../src/battle-rules.js');
const {
  bindUiOverlayHooks,
  openClearRewardHub,
  openClearSkillDraftDirect,
  openSkillDraftModal,
  openSkillReplaceModal,
} = await import('../src/ui-overlays.js');

let failures = 0;
function assert(cond, msg) {
  if (!cond) {
    failures++;
    console.error('NG:', msg);
  }
}

let acquireCallCount = 0;
let revertCount = 0;
let immediateGainCount = 0;

function testAcquireSkill(skill, onDone = null) {
  acquireCallCount++;
  if (getSkillCount(skill.id)) {
    onDone?.(false, null);
    return;
  }
  const skCopy = { ...skill };
  if (gameState.ownedSkills.length < MAX_SKILLS) {
    gameState.ownedSkills.push(skCopy);
    immediateGainCount++;
    onDone?.(true, skCopy);
  } else {
    openSkillReplaceModal(skCopy, onDone);
  }
}

bindUiOverlayHooks({
  acquireSkill: testAcquireSkill,
  revertSkillOnLoss: () => {
    revertCount++;
  },
  applySkillImmediateOnGain: () => {
    immediateGainCount++;
  },
  showMessage: () => {},
});

function resetState() {
  const fresh = structuredClone(defaultState);
  for (const key of Object.keys(fresh)) {
    gameState[key] = fresh[key];
  }
  gameState.currentMapNodeId = 'node_1_1';
  acquireCallCount = 0;
  revertCount = 0;
  immediateGainCount = 0;
}

const choices = SKILL_MASTER.slice(0, 3);
const skillSelectGrid = document.getElementById('skill-select-grid');
const skillSelectSkip = document.getElementById('skill-select-skip');
const clearRewardList = document.getElementById('clear-reward-list');

// 1. 通常獲得時：スキルを1回選択すると claimed=true になり、受取済表示になって再取得されないこと
{
  resetState();
  let commitRateCount = 0;
  const rewardItem = {
    icon: '✨',
    label: 'スキル報酬（3択から1つ獲得）',
    desc: 'テスト用スキル報酬',
    color: '#f1c40f',
    claimed: false,
    action: (markClaimed) => {
      openClearSkillDraftDirect(choices, (chosen) => {
        if (!chosen) return;
        commitRateCount++;
        markClaimed();
      });
    },
  };
  openClearRewardHub({ rewards: [rewardItem], bonusLogs: [], onProceed: () => {} });
  assert(clearRewardList.children.length === 1, 'リザルト画面にスキル報酬行が1件表示されること');

  // 報酬行をクリックして3択を開く
  clearRewardList.children[0].onclick();
  assert(skillSelectGrid.children.length === 3, 'スキル3択モーダルに3候補が表示されること');

  // 1番目のスキルを選択
  skillSelectGrid.children[0].onclick();

  assert(acquireCallCount === 1, `acquireSkill が1回だけ呼ばれること (actual=${acquireCallCount})`);
  assert(gameState.ownedSkills.length === 1 && gameState.ownedSkills[0].id === choices[0].id, '選んだスキルが1個だけ獲得されること');
  assert(commitRateCount === 1, 'レアリティ確率更新が1回発火すること');
  assert(rewardItem.claimed === true, 'スキル選択後に報酬が claimed=true（選択済み）になること');
  assert(clearRewardList.children[0].innerHTML.includes('✓ 受取済'), 'リザルト一覧の表示が「✓ 受取済」に更新されること');
  assert(clearRewardList.children[0].onclick === null, '受取済みの報酬行に onclick が残らないこと');
}

// 2. スキル4枠満杯時：入れ替えを諦めた場合は未受取のまま残り、入れ替え成立時のみ受取済みになること
{
  resetState();
  gameState.ownedSkills = SKILL_MASTER.slice(10, 14).map((s) => ({ ...s }));
  assert(gameState.ownedSkills.length === MAX_SKILLS, '所持スキルが上限4個の状態で開始');

  let commitRateCount = 0;
  const rewardItem = {
    icon: '✨',
    label: 'スキル報酬（3択から1つ獲得）',
    desc: '満杯テスト',
    color: '#f1c40f',
    claimed: false,
    action: (markClaimed) => {
      openClearSkillDraftDirect(choices, (chosen) => {
        if (!chosen) return;
        commitRateCount++;
        markClaimed();
      });
    },
  };
  openClearRewardHub({ rewards: [rewardItem], bonusLogs: [], onProceed: () => {} });

  // 報酬を開く -> 候補1を選択 -> 入れ替えモーダルで諦める
  clearRewardList.children[0].onclick();
  skillSelectGrid.children[0].onclick();
  assert(skillSelectGrid.children.length === MAX_SKILLS, '満杯時は4スロットの入れ替えモーダルが開くこと');
  skillSelectSkip.onclick();

  assert(rewardItem.claimed === false, '入れ替えを諦めた場合は claimed=false のまま残ること');
  assert(commitRateCount === 0, '入れ替えを諦めた場合は確率コミットしないこと');
  assert(gameState.ownedSkills.every((s) => s.id !== choices[0].id), '諦めたスキルは所持一覧に入らないこと');

  // 再度開いて今度はスロット0と入れ替え確定
  clearRewardList.children[0].onclick();
  skillSelectGrid.children[1].onclick();
  skillSelectGrid.children[0].onclick();

  assert(rewardItem.claimed === true, '入れ替え成立時は claimed=true になること');
  assert(commitRateCount === 1, '入れ替え成立時は確率コミットが1回実行されること');
  assert(revertCount === 1 && immediateGainCount === 1, '古いスキル解除と新スキル即時効果が各1回実行されること');
  assert(Boolean(getSkillCount(choices[1].id)), '入れ替え後のスキルが所持状態になること');
  assert(clearRewardList.children[0].innerHTML.includes('✓ 受取済'), '入れ替え成立後に「✓ 受取済」表示へ更新されること');
}

// 3. openSkillDraftModal でも4枠満杯入れ替えを諦めたときに onComplete(null) になること
{
  resetState();
  gameState.ownedSkills = SKILL_MASTER.slice(10, 14).map((s) => ({ ...s }));
  let received = 'unset';
  openSkillDraftModal({
    choices,
    advanceRate: false,
    onComplete: (res) => {
      received = res;
    },
  });
  skillSelectGrid.children[0].onclick();
  skillSelectSkip.onclick();
  assert(received === null, `openSkillDraftModal で入れ替えキャンセル時は onComplete(null) になること (actual=${String(received)})`);
}

globalThis.setTimeout = realSetTimeout;

if (failures > 0) {
  console.error(`❌ clear-reward.test.mjs 失敗: ${failures}件`);
  process.exit(1);
}
console.log('✅ clear-reward.test.mjs 全件合格');
