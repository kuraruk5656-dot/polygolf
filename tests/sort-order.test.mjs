import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SORT_ORDER_FALLBACK,
  CARD_SORT_ORDER,
  SKILL_SORT_ORDER,
  ACHIEVEMENT_SORT_ORDER,
  BOSS_RULE_SORT_ORDER,
  CARD_MASTER,
  SKILL_MASTER,
  ACHIEVEMENT_MASTER,
  BOSS_SPECIAL_RULES_POOL,
  PLAY_GUIDE_ARTICLES,
  isStatusCard,
  getCardSortOrder,
  compareCardsBySortOrder,
  getSkillSortOrder,
  compareSkillsBySortOrder,
  getAchievementSortOrder,
  compareAchievementsBySortOrder,
  getBossRuleSortOrder,
  compareBossRulesBySortOrder,
} from '../src/masters.js';
import { normalizeDeckEntries } from '../src/state.js';
import { createCardInstance } from '../src/battle-rules.js';
import { getGameSeed, setGameSeed } from '../src/prng.js';

function assertSortOrderContract(master, sortOrderMap, expectedCount, label) {
  assert.equal(master.length, expectedCount, `${label} の件数`);
  const seenSortOrders = new Set();
  const masterIdKeys = new Set(master.map((item) => String(item.id)));
  const mapKeys = new Set(Object.keys(sortOrderMap));

  assert.deepEqual(
    [...mapKeys].sort(),
    [...masterIdKeys].sort(),
    `${label} の sortOrder マップキー集合とマスター id 集合が一致する`
  );

  for (const item of master) {
    const so = item.sortOrder;
    assert.equal(Number.isFinite(so), true, `${label} id=${item.id} の sortOrder が有限数値`);
    assert.notEqual(so, SORT_ORDER_FALLBACK, `${label} id=${item.id} がフォールバック値を使用していない`);
    assert.equal(seenSortOrders.has(so), false, `${label} sortOrder=${so} が重複していない`);
    seenSortOrders.add(so);
    assert.equal(so, sortOrderMap[item.id], `${label} id=${item.id} の sortOrder がマップ定義と一致`);
  }
}

test('1. マスター sortOrder 契約（4マスター全件：欠損・重複・フォールバック未使用・キー一致）', () => {
  assertSortOrderContract(CARD_MASTER, CARD_SORT_ORDER, 86, 'CARD_MASTER');
  assertSortOrderContract(SKILL_MASTER, SKILL_SORT_ORDER, 55, 'SKILL_MASTER');
  assertSortOrderContract(ACHIEVEMENT_MASTER, ACHIEVEMENT_SORT_ORDER, 52, 'ACHIEVEMENT_MASTER');
  assertSortOrderContract(BOSS_SPECIAL_RULES_POOL, BOSS_RULE_SORT_ORDER, 41, 'BOSS_SPECIAL_RULES_POOL');
});

test('2. コンパレータ挙動（異系統順・同値時 id 昇順・未登録/不正オブジェクトのフォールバック）と生配列非破壊', () => {
  const cardOrigIds = CARD_MASTER.map((c) => c.id);
  const skillOrigIds = SKILL_MASTER.map((s) => s.id);
  const achOrigIds = ACHIEVEMENT_MASTER.map((a) => a.id);
  const ruleOrigIds = BOSS_SPECIAL_RULES_POOL.map((r) => r.id);

  // 異系統順
  assert.ok(compareCardsBySortOrder(1, 28) < 0, '平行移動 < 回転移動');
  assert.ok(compareCardsBySortOrder(28, 36) < 0, '回転移動 < 対称移動');
  assert.ok(compareCardsBySortOrder(36, 51) < 0, '対称移動 < 特殊');
  assert.ok(compareCardsBySortOrder(51, 100) < 0, '特殊 < 状態異常');
  assert.ok(compareSkillsBySortOrder(1, 37) < 0, 'ドロー系 < 移動コンボ系');
  assert.ok(compareAchievementsBySortOrder('ach_01', 'ach_11') < 0, '進行系 < 技巧系');
  assert.ok(compareAchievementsBySortOrder('ach_14', 'ach_45') < 0, '累計系 < ランク系');
  assert.ok(compareBossRulesBySortOrder('rule_01', 'rule_03') < 0, 'grp_buff < grp_status');
  assert.ok(compareBossRulesBySortOrder('rule_22', 'rule_36') < 0, 'grp_defense < grp_floor');

  // 同値時の id 昇順タイブレーク
  assert.ok(compareCardsBySortOrder({ id: 20, sortOrder: 100 }, { id: 10, sortOrder: 100 }) > 0);
  assert.ok(compareSkillsBySortOrder({ id: 5, sortOrder: 100 }, { id: 12, sortOrder: 100 }) < 0);
  assert.ok(compareAchievementsBySortOrder({ id: 'ach_02', sortOrder: 100 }, { id: 'ach_01', sortOrder: 100 }) > 0);
  assert.ok(compareBossRulesBySortOrder({ id: 'rule_02', sortOrder: 100 }, { id: 'rule_01', sortOrder: 100 }) > 0);

  // 未登録 ID・不正オブジェクト時の SORT_ORDER_FALLBACK 扱い
  assert.equal(getCardSortOrder(9999), SORT_ORDER_FALLBACK);
  assert.equal(getCardSortOrder(null), SORT_ORDER_FALLBACK);
  assert.equal(getCardSortOrder({}), SORT_ORDER_FALLBACK);
  assert.equal(getSkillSortOrder(9999), SORT_ORDER_FALLBACK);
  assert.equal(getSkillSortOrder(undefined), SORT_ORDER_FALLBACK);
  assert.equal(getAchievementSortOrder('ach_unknown'), SORT_ORDER_FALLBACK);
  assert.equal(getBossRuleSortOrder('rule_unknown'), SORT_ORDER_FALLBACK);
  assert.ok(compareCardsBySortOrder(108, 9999) < 0, '正規カード < 未登録カード');
  assert.ok(compareBossRulesBySortOrder('rule_41', 'rule_unknown') < 0, '正規ルール < 未登録ルール');

  // コピー配列ソート後も生マスター配列の先頭・末尾・全順序が不変
  const sortedCards = [...CARD_MASTER].sort(compareCardsBySortOrder);
  const sortedSkills = [...SKILL_MASTER].sort(compareSkillsBySortOrder);
  const sortedAchs = [...ACHIEVEMENT_MASTER].sort(compareAchievementsBySortOrder);
  const sortedRules = [...BOSS_SPECIAL_RULES_POOL].sort(compareBossRulesBySortOrder);

  assert.equal(sortedCards.length, CARD_MASTER.length);
  assert.equal(sortedSkills.length, SKILL_MASTER.length);
  assert.equal(sortedAchs.length, ACHIEVEMENT_MASTER.length);
  assert.equal(sortedRules.length, BOSS_SPECIAL_RULES_POOL.length);

  assert.deepEqual(CARD_MASTER.map((c) => c.id), cardOrigIds);
  assert.deepEqual(SKILL_MASTER.map((s) => s.id), skillOrigIds);
  assert.deepEqual(ACHIEVEMENT_MASTER.map((a) => a.id), achOrigIds);
  assert.deepEqual(BOSS_SPECIAL_RULES_POOL.map((r) => r.id), ruleOrigIds);
});

test('3. プレイガイド guide_status_cards テーブル件数・並び順が sortOrder と一致', () => {
  const article = PLAY_GUIDE_ARTICLES.find((a) => a.id === 'guide_status_cards');
  assert.ok(article, 'guide_status_cards が存在する');
  const tableSection = (article.sections || []).find((s) => s.table && Array.isArray(s.table.rows));
  assert.ok(tableSection, '状態異常カード一覧テーブルが存在する');

  const expectedStatus = CARD_MASTER.filter(isStatusCard).sort(compareCardsBySortOrder);
  assert.equal(tableSection.table.rows.length, expectedStatus.length);
  assert.deepEqual(
    tableSection.table.rows.map((row) => row[0]),
    expectedStatus.map((c) => `「${c['カード名']}」`)
  );
});

test('4. normalizeDeckEntries の非空 uid 保証と createCardInstance での sRnd() 非消費', () => {
  const rawDeck = [
    7,
    { id: 8 },
    { cardId: 9, uid: '' },
    { cardId: 10, uid: 'existing_uid_10' },
  ];
  const normalized = normalizeDeckEntries(rawDeck);
  assert.equal(normalized.length, 4);
  for (const entry of normalized) {
    assert.equal(typeof entry.uid, 'string');
    assert.ok(entry.uid.length > 0, `uid が非空であること: ${JSON.stringify(entry)}`);
  }
  assert.equal(normalized[3].uid, 'existing_uid_10');

  // 非空 uid 付きエントリで createCardInstance を呼んでも sRnd() を消費しない（getGameSeed() 不変）
  setGameSeed(123456789);
  const seedBefore = getGameSeed();
  const instances = normalized.map((entry, idx) => createCardInstance(entry.cardId, idx + 1, entry));
  const seedAfter = getGameSeed();

  assert.equal(seedAfter, seedBefore, '非空 uid 付きエントリの生成で PRNG シードが進まないこと');
  assert.equal(instances.length, 4);
  assert.equal(instances[3].uid, 'existing_uid_10');

  // 元配列が非破壊であること（ソートはコピー配列上で行う）
  const beforeIds = rawDeck.map((e) => (typeof e === 'object' ? (e.cardId ?? e.id) : e));
  [...instances].sort(compareCardsBySortOrder);
  assert.deepEqual(beforeIds, [7, 8, 9, 10]);
});
