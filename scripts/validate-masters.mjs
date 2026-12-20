// ビルド前マスターデータ＆下流コード整合性バリデーター
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KEYWORD_MASTER,
  CARD_MASTER,
  SKILL_MASTER,
  SE_MASTER,
  INITIAL_DECK_RECIPE,
  SHAPE_KEYS,
  SHAPE_POLYGONS,
  DISTANCE_BANDS,
  STAGE_DATA,
  LAST_NODE_STAGE,
  DANGER_RANK_CONFIG,
  BOSS_SPECIAL_RULES_POOL,
  DIFFICULTY_MASTER,
  EVENT_BG_PATTERNS,
  EVENT_MASTER,
  HACKER_RANK_TABLE,
  SUPPORT_UPGRADE_MASTER,
  ACHIEVEMENT_MASTER,
  UI_THEME_MASTER,
  CONTRACT_FLAVOR_MASTER,
  HOME_MAIL_MASTER,
  ARCHIVE_LOG_MASTER,
  AVATAR_MASTER,
  DIALOGUE_MASTER,
  PLAY_GUIDE_CATEGORIES,
  PLAY_GUIDE_ARTICLES,
  GUIDE_SVGS,
  isStatusCard,
  SORT_ORDER_FALLBACK,
  CARD_SORT_ORDER,
  SKILL_SORT_ORDER,
  ACHIEVEMENT_SORT_ORDER,
  BOSS_RULE_SORT_ORDER,
} from '../src/masters.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const STRICT_LEGACY = process.argv.includes('--strict-legacy');

const errors = [];
const warnings = [];

const err = msg => errors.push(msg);
const warn = msg => warnings.push(msg);

function assertUniqueIds(list, label, idKey = 'id') {
  const seen = new Set();
  for (const item of list) {
    const id = item[idKey];
    if (id === undefined || id === null) {
      err(`[${label}] id が未定義の要素があります`);
      continue;
    }
    if (seen.has(id)) {
      err(`[${label}] id "${id}" が重複しています`);
    }
    seen.add(id);
  }
  return seen;
}

// 1. KEYWORD_MASTER 検証
if (KEYWORD_MASTER.length !== 6) {
  err(`[KEYWORD_MASTER] 件数不一致: 期待=6, 実際=${KEYWORD_MASTER.length}`);
}
assertUniqueIds(KEYWORD_MASTER, 'KEYWORD_MASTER');

// 2. CARD_MASTER 検証
if (CARD_MASTER.length !== 86) {
  err(`[CARD_MASTER] 件数不一致: 期待=86, 実際=${CARD_MASTER.length}`);
}
const cardIds = assertUniqueIds(CARD_MASTER, 'CARD_MASTER');
const expectedMissingCardIds = [16, 50, ...Array.from({ length: 20 }, (_, i) => 80 + i)];
for (const mid of expectedMissingCardIds) {
  if (cardIds.has(mid)) {
    err(`[CARD_MASTER] 欠番想定の ID=${mid} が存在しています`);
  }
}
let normalDefaultCount = 0;
let normalUnlockCount = 0;
let statusCount = 0;
for (const c of CARD_MASTER) {
  if (typeof c.isDefault !== 'boolean') {
    err(`[CARD_MASTER] ID=${c.id} の isDefault が boolean ではありません`);
  }
  if (isStatusCard(c)) {
    statusCount++;
    if (c.isDefault !== false) {
      err(`[CARD_MASTER] 状態異常 ID=${c.id} の isDefault は false である必要があります`);
    }
  } else if (c.isDefault) {
    normalDefaultCount++;
  } else {
    normalUnlockCount++;
  }
}
if (normalDefaultCount !== 32 || normalUnlockCount !== 45 || statusCount !== 9) {
  err(`[CARD_MASTER] 内訳不一致: 初期=${normalDefaultCount}(期待32), 実績=${normalUnlockCount}(期待45), 状態異常=${statusCount}(期待9)`);
}
const freezeCard = CARD_MASTER.find(c => c.id === 103);
if (!freezeCard?.discardGuard || freezeCard.discardGuard.minFrozenInHand !== 3 || freezeCard.discardGuard.immuneToRefresh !== true) {
  err('[CARD_MASTER] ID=103「凍結」の discardGuard 設定が正本と一致しません');
}
for (const unplayableId of [105, 108]) {
  const uc = CARD_MASTER.find(c => c.id === unplayableId);
  if (!uc?.unplayable || uc['コスト'] !== '-') {
    err(`[CARD_MASTER] ID=${unplayableId} の unplayable / コスト'-' 設定が不正です`);
  }
}

// 3. SKILL_MASTER 検証
if (SKILL_MASTER.length !== 55) {
  err(`[SKILL_MASTER] 件数不一致: 期待=55, 実際=${SKILL_MASTER.length}`);
}
const skillIds = assertUniqueIds(SKILL_MASTER, 'SKILL_MASTER');
const skillDefaultCount = SKILL_MASTER.filter(s => s.isDefault === true).length;
const skillUnlockCount = SKILL_MASTER.filter(s => s.isDefault === false).length;
if (skillDefaultCount !== 29 || skillUnlockCount !== 26) {
  err(`[SKILL_MASTER] 内訳不一致: 初期=${skillDefaultCount}(期待29), 実績=${skillUnlockCount}(期待26)`);
}
for (const s of SKILL_MASTER) {
  if (typeof s.isDefault !== 'boolean') {
    err(`[SKILL_MASTER] ID=${s.id} の isDefault が boolean ではありません`);
  }
}

// 4. INITIAL_DECK_RECIPE & SE_MASTER 検証
assertUniqueIds(SE_MASTER, 'SE_MASTER');
for (const entry of INITIAL_DECK_RECIPE) {
  if (!cardIds.has(entry.cardId)) {
    err(`[INITIAL_DECK_RECIPE] 存在しない cardId=${entry.cardId} を参照しています`);
  }
}

// 5. SHAPE_KEYS / SHAPE_POLYGONS / DISTANCE_BANDS 検証
if (SHAPE_KEYS.length !== 8) {
  err(`[SHAPE_KEYS] 件数不一致: 期待=8, 実際=${SHAPE_KEYS.length}`);
}
for (const sk of SHAPE_KEYS) {
  const poly = SHAPE_POLYGONS[sk];
  if (!poly || !Array.isArray(poly.vertices) || poly.vertices.length < 3) {
    err(`[SHAPE_POLYGONS] "${sk}" の頂点定義が不正です`);
  }
}
for (const dk of ['near', 'mid', 'far']) {
  if (!DISTANCE_BANDS[dk]) {
    err(`[DISTANCE_BANDS] "${dk}" が未定義です`);
  }
}

// 6. STAGE_DATA & LAST_NODE_STAGE 検証
if (STAGE_DATA.length !== 150) {
  err(`[STAGE_DATA] 件数不一致: 期待=150, 実際=${STAGE_DATA.length}`);
}
const stageIds = assertUniqueIds(STAGE_DATA, 'STAGE_DATA');
const stageMap = new Map(STAGE_DATA.map(st => [st.id, st]));
const nodeCounts = { normal: 0, hard: 0, boss_part: 0, boss: 0 };
for (const st of STAGE_DATA) {
  if (!(st.nodeType in nodeCounts)) {
    err(`[STAGE_DATA] ID=${st.id} の nodeType "${st.nodeType}" が不正です`);
    continue;
  }
  nodeCounts[st.nodeType]++;
  if (st.nodeType === 'boss') {
    if (!Array.isArray(st.initialStageIds) || !Array.isArray(st.spawnPoolStageIds)) {
      err(`[STAGE_DATA] boss ID=${st.id} の initialStageIds / spawnPoolStageIds が配列ではありません`);
      continue;
    }
    const poolSet = new Set(st.spawnPoolStageIds);
    if (poolSet.size !== st.spawnPoolStageIds.length) {
      err(`[STAGE_DATA] boss ID=${st.id} の spawnPoolStageIds に重複IDがあります`);
    }
    let nonMirrorRequiredCount = 0;
    let symmetricShapeCount = 0;
    for (const partId of [...st.initialStageIds, ...st.spawnPoolStageIds]) {
      const part = stageMap.get(partId);
      if (!part || part.nodeType !== 'boss_part') {
        err(`[STAGE_DATA] boss ID=${st.id} が不正な boss_part ID=${partId} を参照しています`);
      }
    }
    for (const partId of st.spawnPoolStageIds) {
      const part = stageMap.get(partId);
      if (!part?.shapes?.[0]) continue;
      const sh = part.shapes[0];
      const poly = SHAPE_POLYGONS[sh.shapeKey];
      if (!sh.holeMirror || !poly?.requiresMirrorWhenFlipped) nonMirrorRequiredCount++;
      if (poly && !poly.requiresMirrorWhenFlipped) symmetricShapeCount++;
    }
    if (nonMirrorRequiredCount < 2) {
      err(`[STAGE_DATA] boss ID=${st.id} の裏返し不要パーツが2件未満です (${nonMirrorRequiredCount}件)`);
    }
    if ((st.tier === 'tier_3' || st.tier === 'tier_4') && symmetricShapeCount < 1) {
      err(`[STAGE_DATA] boss ID=${st.id} (${st.tier}) に rule_21 対策の線対称図形パーツが含まれていません`);
    }
  } else {
    if (!Array.isArray(st.shapes) || st.shapes.length === 0) {
      err(`[STAGE_DATA] ID=${st.id} の shapes が空です`);
      continue;
    }
    if (st.nodeType === 'boss_part' && st.shapes.length !== 1) {
      err(`[STAGE_DATA] boss_part ID=${st.id} の shapes.length が 1 ではありません`);
    }
    for (const sh of st.shapes) {
      if (!SHAPE_POLYGONS[sh.shapeKey]) {
        err(`[STAGE_DATA] ID=${st.id} が未定義 shapeKey "${sh.shapeKey}" を参照しています`);
      }
      if (!DISTANCE_BANDS[sh.distanceBand]) {
        err(`[STAGE_DATA] ID=${st.id} が未定義 distanceBand "${sh.distanceBand}" を参照しています`);
      }
    }
  }
}
if (nodeCounts.normal !== 96 || nodeCounts.hard !== 22 || nodeCounts.boss_part !== 24 || nodeCounts.boss !== 8) {
  err(`[STAGE_DATA] 種別内訳不一致: ${JSON.stringify(nodeCounts)}`);
}
if (LAST_NODE_STAGE.maxSpawnPairs !== 3 || LAST_NODE_STAGE.spawnIntervalTurns !== 3 || LAST_NODE_STAGE.comboDamageBonus !== 1) {
  err('[LAST_NODE_STAGE] コアパラメータが正本と一致しません');
}

// 7. DANGER_RANK_CONFIG / BOSS_SPECIAL_RULES_POOL / DIFFICULTY_MASTER 検証
if (DANGER_RANK_CONFIG.length !== 4) {
  err(`[DANGER_RANK_CONFIG] 件数不一致: 期待=4, 実際=${DANGER_RANK_CONFIG.length}`);
}
if (BOSS_SPECIAL_RULES_POOL.length !== 41) {
  err(`[BOSS_SPECIAL_RULES_POOL] 件数不一致: 期待=41, 実際=${BOSS_SPECIAL_RULES_POOL.length}`);
}
assertUniqueIds(BOSS_SPECIAL_RULES_POOL, 'BOSS_SPECIAL_RULES_POOL');
for (const r of BOSS_SPECIAL_RULES_POOL) {
  for (const sid of r['混入状態異常ID'] || []) {
    const sc = CARD_MASTER.find(c => c.id === sid);
    if (!sc || !isStatusCard(sc)) {
      err(`[BOSS_SPECIAL_RULES_POOL] ${r.id} が不正な状態異常カード ID=${sid} を参照しています`);
    }
  }
}
if (DIFFICULTY_MASTER.length !== 11) {
  err(`[DIFFICULTY_MASTER] 件数不一致: 期待=11, 実際=${DIFFICULTY_MASTER.length}`);
}
for (const d of DIFFICULTY_MASTER) {
  for (const skId of d.initialSkillIds || []) {
    if (!skillIds.has(skId)) {
      err(`[DIFFICULTY_MASTER] difficulty=${d.difficulty} が存在しない skillId=${skId} を参照しています`);
    }
  }
}

// 8. メタ系6定数 検証
if (EVENT_MASTER.length !== 25) {
  err(`[EVENT_MASTER] 件数不一致: 期待=25, 実際=${EVENT_MASTER.length}`);
}
assertUniqueIds(EVENT_MASTER, 'EVENT_MASTER');
for (const ev of EVENT_MASTER) {
  if (!ev.bgType || !EVENT_BG_PATTERNS[ev.bgType]) {
    err(`[EVENT_MASTER] ${ev.id} の bgType "${ev.bgType}" が EVENT_BG_PATTERNS に存在しません`);
  }
  for (const ch of ev.choices || []) {
    for (const ef of ch.effects || []) {
      if (ef.type === 'add_status_card') {
        const cid = Number(String(ef.param).split(':')[0]);
        const sc = CARD_MASTER.find(c => c.id === cid);
        if (!sc || !isStatusCard(sc)) {
          err(`[EVENT_MASTER] ${ev.id} が不正な状態異常 ID=${cid} を参照しています`);
        }
      }
    }
  }
}

if (HACKER_RANK_TABLE.ranks.length !== 30 || HACKER_RANK_TABLE.overcapStepXp !== 1000) {
  err('[HACKER_RANK_TABLE] ランク数(30)または overcapStepXp(1000) が不正です');
}
if (HACKER_RANK_TABLE.ranks[29]?.requiredTotalXp !== 25090) {
  err(`[HACKER_RANK_TABLE] Rank 30 累計XPが 25090 ではありません: ${HACKER_RANK_TABLE.ranks[29]?.requiredTotalXp}`);
}
if (!Array.isArray(HACKER_RANK_TABLE.titleBands) || HACKER_RANK_TABLE.titleBands.length === 0) {
  err('[HACKER_RANK_TABLE] titleBands が未定義または空です');
} else {
  let prevMinRank = 0;
  for (let i = 0; i < HACKER_RANK_TABLE.titleBands.length; i++) {
    const band = HACKER_RANK_TABLE.titleBands[i];
    const validRank = Number.isInteger(band?.minRank)
      && band.minRank >= 1
      && band.minRank <= HACKER_RANK_TABLE.maxUnlockedRank;
    if (!validRank || band.minRank <= prevMinRank) {
      err(`[HACKER_RANK_TABLE] titleBands[${i}] の minRank が不正または非昇順です: ${band?.minRank}`);
    }
    if (i === 0 && band?.minRank !== 1) {
      err(`[HACKER_RANK_TABLE] titleBands[0].minRank は 1 である必要があります: ${band?.minRank}`);
    }
    if (typeof band?.title !== 'string' || band.title.trim().length === 0) {
      err(`[HACKER_RANK_TABLE] titleBands[${i}] の title が不正です`);
    }
    prevMinRank = Number(band?.minRank) || prevMinRank;
  }
}

if (SUPPORT_UPGRADE_MASTER.length !== 25) {
  err(`[SUPPORT_UPGRADE_MASTER] 件数不一致: 期待=25, 実際=${SUPPORT_UPGRADE_MASTER.length}`);
}
const supportIds = assertUniqueIds(SUPPORT_UPGRADE_MASTER, 'SUPPORT_UPGRADE_MASTER');
for (const sup of SUPPORT_UPGRADE_MASTER) {
  if (typeof sup.isDefault !== 'boolean' || typeof sup['コストpt'] !== 'number') {
    err(`[SUPPORT_UPGRADE_MASTER] ${sup.id} の isDefault または コストpt 型が不正です`);
  }
}

if (ACHIEVEMENT_MASTER.length !== 52) {
  err(`[ACHIEVEMENT_MASTER] 件数不一致: 期待=52, 実際=${ACHIEVEMENT_MASTER.length}`);
}
const achIds = assertUniqueIds(ACHIEVEMENT_MASTER, 'ACHIEVEMENT_MASTER');
const rewardedCards = new Set();
const rewardedSkills = new Set();
const rewardedSupports = new Set();
const validAchCategories = new Set([
  '進行・難易度達成',
  'バトル技巧・学習達成',
  '累計・プレイ統計',
  'ハッカーランク到達',
]);
const validAchConditionTypes = new Set([
  'clear_diff',
  'clear_diff_and_rank',
  'battle_trick',
  'run_trick',
  'cumulative',
  'rank_reach',
]);
const expectedMinDiffById = {
  ach_22: 3,
  ach_24: 3,
  ach_28: 4,
  ach_29: 4,
  ach_32: 4,
  ach_33: 4,
  ach_52: 4,
};
for (const ach of ACHIEVEMENT_MASTER) {
  if (!validAchCategories.has(ach.category)) {
    err(`[ACHIEVEMENT_MASTER] ${ach.id} の category "${ach.category}" が不正です`);
  }
  if (!validAchConditionTypes.has(ach.conditionType)) {
    err(`[ACHIEVEMENT_MASTER] ${ach.id} の conditionType "${ach.conditionType}" が不正です`);
  }
  if (typeof ach.conditionParam !== 'string' || !ach.conditionParam.trim()) {
    err(`[ACHIEVEMENT_MASTER] ${ach.id} の conditionParam が空または不正です`);
  }
  if (ach.minDiff !== undefined) {
    if (!Number.isInteger(ach.minDiff) || ach.minDiff < 1 || ach.minDiff > 10) {
      err(`[ACHIEVEMENT_MASTER] ${ach.id} の minDiff=${ach.minDiff} が不正です`);
    }
  }
  if (ach.id in expectedMinDiffById && ach.minDiff !== expectedMinDiffById[ach.id]) {
    err(`[ACHIEVEMENT_MASTER] ${ach.id} の minDiff が期待値(${expectedMinDiffById[ach.id]})と一致しません: ${ach.minDiff}`);
  }
  for (const rw of ach.rewards || []) {
    if (rw.type === 'card') {
      if (!cardIds.has(rw.id)) err(`[ACHIEVEMENT_MASTER] ${ach.id} が存在しない card ID=${rw.id} を参照`);
      rewardedCards.add(rw.id);
    } else if (rw.type === 'skill') {
      if (!skillIds.has(rw.id)) err(`[ACHIEVEMENT_MASTER] ${ach.id} が存在しない skill ID=${rw.id} を参照`);
      rewardedSkills.add(rw.id);
    } else if (rw.type === 'support') {
      if (!supportIds.has(rw.id)) err(`[ACHIEVEMENT_MASTER] ${ach.id} が存在しない support ID=${rw.id} を参照`);
      rewardedSupports.add(rw.id);
    }
  }
}
const ach14 = ACHIEVEMENT_MASTER.find(a => a.id === 'ach_14');
if (
  !ach14 ||
  ach14.category !== '累計・プレイ統計' ||
  ach14.conditionType !== 'cumulative' ||
  ach14.conditionParam !== 'total_no_translate_clears>=5'
) {
  err(`[ACHIEVEMENT_MASTER] ach_14 の定義が v3 仕様と一致しません: ${JSON.stringify(ach14)}`);
}
if (rewardedCards.size !== 45 || rewardedSkills.size !== 26 || rewardedSupports.size !== 19) {
  err(`[ACHIEVEMENT_MASTER] 解放要素数不一致: card=${rewardedCards.size}(期待45), skill=${rewardedSkills.size}(期待26), support=${rewardedSupports.size}(期待19)`);
}
const ach22 = ACHIEVEMENT_MASTER.find(a => a.id === 'ach_22');
const ach22CardIds = (ach22?.rewards || []).filter(r => r.type === 'card').map(r => r.id).sort((a, b) => a - b);
if (JSON.stringify(ach22CardIds) !== JSON.stringify([48, 49, 76, 77])) {
  err(`[ACHIEVEMENT_MASTER] ach_22 の報酬カードIDが [48,49,76,77] ではありません: ${JSON.stringify(ach22CardIds)}`);
}

if (UI_THEME_MASTER.themes.length !== 11 || !achIds.has(UI_THEME_MASTER.unlockRequirementAchievementId)) {
  err('[UI_THEME_MASTER] テーマ数(11)または unlockRequirementAchievementId が不正です');
}
assertUniqueIds(UI_THEME_MASTER.themes, 'UI_THEME_MASTER.themes');

if (CONTRACT_FLAVOR_MASTER.contracts.length !== 30 || CONTRACT_FLAVOR_MASTER.slotDefinitions.length !== 4) {
  err('[CONTRACT_FLAVOR_MASTER] contracts(30) または slotDefinitions(4) の件数が不正です');
}
assertUniqueIds(CONTRACT_FLAVOR_MASTER.contracts, 'CONTRACT_FLAVOR_MASTER.contracts');
for (const ctr of CONTRACT_FLAVOR_MASTER.contracts) {
  const cm = ctr.completionMail;
  if (!cm || typeof cm.subject !== 'string' || !cm.subject.trim()) {
    err(`[CONTRACT_FLAVOR_MASTER] ${ctr.id} の completionMail.subject が空または未定義です`);
  }
  if (!cm || typeof cm.body !== 'string' || !cm.body.trim()) {
    err(`[CONTRACT_FLAVOR_MASTER] ${ctr.id} の completionMail.body が空または未定義です`);
  }
}

if (!Array.isArray(HOME_MAIL_MASTER)) {
  err('[HOME_MAIL_MASTER] 配列である必要があります');
} else {
  assertUniqueIds(HOME_MAIL_MASTER, 'HOME_MAIL_MASTER');
}
if (!Array.isArray(ARCHIVE_LOG_MASTER)) {
  err('[ARCHIVE_LOG_MASTER] 配列である必要があります');
} else {
  assertUniqueIds(ARCHIVE_LOG_MASTER, 'ARCHIVE_LOG_MASTER');
}

// 8.4 AVATAR_MASTER / DIALOGUE_MASTER 検証
const requiredAvatarIds = ['euclid', 'alan_ecdsa', 'alan_private', 'g2c2', 'ecdsa_sys', 'cult'];
for (const avatarId of requiredAvatarIds) {
  const av = AVATAR_MASTER?.[avatarId];
  if (!av || av.id !== avatarId) {
    err(`[AVATAR_MASTER] 必須ID "${avatarId}" が未定義またはID不一致です`);
    continue;
  }
  const svgEntries = av.expressions ? Object.values(av.expressions) : [av.svg];
  if (!svgEntries.length || svgEntries.some(s => typeof s !== 'string' || !s.includes('<svg'))) {
    err(`[AVATAR_MASTER] "${avatarId}" のインラインSVG定義が不正です`);
  }
}
if (!AVATAR_MASTER?.euclid?.expressions || !['NORMAL', 'JOY', 'ALERT', 'FEAR', 'SADNESS'].every(k => AVATAR_MASTER.euclid.expressions[k])) {
  err('[AVATAR_MASTER] euclid の表情5種（NORMAL/JOY/ALERT/FEAR/SADNESS）が揃っていません');
}
const validSlots = new Set(['center', 'left', 'right']);
const validActions = new Set(['open', 'speak', 'close']);
for (const [dlgKey, dlg] of Object.entries(DIALOGUE_MASTER || {})) {
  if (!dlg || dlg.id !== dlgKey || !Array.isArray(dlg.steps) || dlg.steps.length === 0) {
    err(`[DIALOGUE_MASTER] "${dlgKey}" の定義が不正です`);
    continue;
  }
  const stepIdSet = new Set();
  for (const st of dlg.steps) {
    if (st.stepId) {
      if (stepIdSet.has(st.stepId)) err(`[DIALOGUE_MASTER] "${dlgKey}" で stepId "${st.stepId}" が重複しています`);
      stepIdSet.add(st.stepId);
    }
  }
  for (const st of dlg.steps) {
    if (!validSlots.has(st.slot)) err(`[DIALOGUE_MASTER] "${dlgKey}" の slot "${st.slot}" が不正です`);
    if (!validActions.has(st.action)) err(`[DIALOGUE_MASTER] "${dlgKey}" の action "${st.action}" が不正です`);
    if (!AVATAR_MASTER?.[st.speakerId]) err(`[DIALOGUE_MASTER] "${dlgKey}" が未定義 speakerId "${st.speakerId}" を参照しています`);
    for (const ch of st.choices || []) {
      if (ch.nextStepId && !stepIdSet.has(ch.nextStepId)) {
        err(`[DIALOGUE_MASTER] "${dlgKey}" の choice.nextStepId "${ch.nextStepId}" が存在しません`);
      }
    }
  }
}

// 8.5 プレイガイド検証（記事23件・トリガー10件・ID規約・絵文字禁止）
const guideCatIds = assertUniqueIds(PLAY_GUIDE_CATEGORIES, 'PLAY_GUIDE_CATEGORIES');
const guideIds = assertUniqueIds(PLAY_GUIDE_ARTICLES, 'PLAY_GUIDE_ARTICLES');
if (PLAY_GUIDE_ARTICLES.length !== 23) {
  err(`[PLAY_GUIDE_ARTICLES] 件数不一致: 期待=23, 実際=${PLAY_GUIDE_ARTICLES.length}`);
}
const guideTriggers = new Set();
for (const art of PLAY_GUIDE_ARTICLES) {
  if (!guideCatIds.has(art.categoryId)) {
    err(`[PLAY_GUIDE_ARTICLES] ${art.id} が未定義カテゴリ "${art.categoryId}" を参照しています`);
  }
  if (!/^guide_[a-z0-9_]+$/.test(art.id)) {
    err(`[PLAY_GUIDE_ARTICLES] 記事ID規約違反: ${art.id}`);
  }
  if (art.triggerId) {
    if (guideTriggers.has(art.triggerId)) {
      err(`[PLAY_GUIDE_ARTICLES] triggerId 重複: ${art.triggerId}`);
    }
    guideTriggers.add(art.triggerId);
  }
}
if (guideTriggers.size !== 10) {
  err(`[PLAY_GUIDE_ARTICLES] トリガー件数不一致: 期待=10, 実際=${guideTriggers.size}`);
}
if (!guideIds.has('guide_supply_capsule') || !GUIDE_SVGS.guide_supply_capsule) {
  err('[PLAY_GUIDE] guide_supply_capsule の記事または図解SVGが欠落しています');
}
if (!guideIds.has('guide_special_floor') || !GUIDE_SVGS.guide_special_floor) {
  err('[PLAY_GUIDE] guide_special_floor の記事または図解SVGが欠落しています');
}
const emojiRegex = /[\p{Emoji_Presentation}\u{1F000}-\u{1FAFF}\uFE0F]/u;
const guidePayloadText = JSON.stringify({ PLAY_GUIDE_CATEGORIES, PLAY_GUIDE_ARTICLES, GUIDE_SVGS });
if (emojiRegex.test(guidePayloadText)) {
  err('[PLAY_GUIDE] 絵文字の使用が検出されました（絵文字使用禁止規約違反）');
}

// 8.5 sortOrder 検証（欠損・重複・フォールバック値・マップキー整合性）
function assertUniqueSortOrders(list, mapObj, label) {
  const seen = new Map();
  const validIdKeys = new Set(list.map(item => String(item.id)));
  for (const item of list) {
    const so = item.sortOrder;
    if (!Number.isFinite(so) || so === SORT_ORDER_FALLBACK) {
      err(`[${label}] id=${item.id} の sortOrder が未定義または不正です (${so})`);
      continue;
    }
    if (seen.has(so)) {
      err(`[${label}] sortOrder=${so} が重複しています (id=${seen.get(so)} / id=${item.id})`);
    } else {
      seen.set(so, item.id);
    }
    if (!(String(item.id) in mapObj)) {
      err(`[${label}] sortOrder マップに id=${item.id} の定義が不足しています`);
    }
  }
  for (const key of Object.keys(mapObj)) {
    if (!validIdKeys.has(key)) {
      err(`[${label}] sortOrder マップに存在しない id=${key} の定義が残っています`);
    }
  }
}
assertUniqueSortOrders(CARD_MASTER, CARD_SORT_ORDER, 'CARD_MASTER');
assertUniqueSortOrders(SKILL_MASTER, SKILL_SORT_ORDER, 'SKILL_MASTER');
assertUniqueSortOrders(ACHIEVEMENT_MASTER, ACHIEVEMENT_SORT_ORDER, 'ACHIEVEMENT_MASTER');
assertUniqueSortOrders(BOSS_SPECIAL_RULES_POOL, BOSS_RULE_SORT_ORDER, 'BOSS_SPECIAL_RULES_POOL');

// 9. 表記・文体規約チェック（マスター本体）
const mastersRaw = JSON.stringify({
  KEYWORD_MASTER,
  CARD_MASTER,
  SKILL_MASTER,
  STAGE_DATA,
  BOSS_SPECIAL_RULES_POOL,
  DIFFICULTY_MASTER,
  EVENT_BG_PATTERNS,
  EVENT_MASTER,
  SUPPORT_UPGRADE_MASTER,
  ACHIEVEMENT_MASTER,
  UI_THEME_MASTER,
  CONTRACT_FLAVOR_MASTER,
  HOME_MAIL_MASTER,
  ARCHIVE_LOG_MASTER,
  AVATAR_MASTER,
  DIALOGUE_MASTER,
  PLAY_GUIDE_CATEGORIES,
  PLAY_GUIDE_ARTICLES,
});
const mailPayloadText = JSON.stringify({
  completionMails: CONTRACT_FLAVOR_MASTER.contracts.map(c => c.completionMail),
  HOME_MAIL_MASTER,
  ARCHIVE_LOG_MASTER,
  AVATAR_MASTER,
  DIALOGUE_MASTER,
});
if (emojiRegex.test(mailPayloadText)) {
  err('[HOME_MAIL/ARCHIVE_LOG/DIALOGUE] 絵文字の使用が検出されました（絵文字使用禁止規約違反）');
}
for (const bannedWord of ['EXP', 'マリガン', '防御フィールド', 'スクウェア', 'STRANGE']) {
  if (mastersRaw.includes(bannedWord)) {
    err(`[表記規約違反] マスターデータ内に禁止表記 "${bannedWord}" が含まれています`);
  }
}

// 10. 下流ソースコード（src/*.js）静的検査
const srcDir = path.join(ROOT_DIR, 'src');
if (fs.existsSync(srcDir)) {
  const jsFiles = fs.readdirSync(srcDir).filter(f => f.endsWith('.js') && f !== 'masters.js');
  const legacyRulePattern = /\b(rule_rapid_spawn|rule_heavy_overtime|rule_status_jam|rule_shield_regen|overtime_double)\b/g;
  const wrongKeyPattern = /\.(kind|cost|rarity|skillName|cardName)\b/g;

  for (const file of jsFiles) {
    const content = fs.readFileSync(path.join(srcDir, file), 'utf8');
    const legacyMatches = [...content.matchAll(legacyRulePattern)].map(m => m[0]);
    if (legacyMatches.length > 0) {
      const msg = `[静的検査:旧特殊条件ID] src/${file} に旧IDが残存: ${[...new Set(legacyMatches)].join(', ')}`;
      if (STRICT_LEGACY) err(msg);
      else warn(msg);
    }
    const keyMatches = [...content.matchAll(wrongKeyPattern)].map(m => m[0]);
    if (keyMatches.length > 0) {
      warn(`[静的検査:非対称キー疑い] src/${file} に英語プロパティ参照疑い: ${[...new Set(keyMatches)].join(', ')}`);
    }
  }
}

// 結果出力
if (warnings.length > 0) {
  console.warn('⚠️ 警告一覧:');
  warnings.forEach(w => console.warn('  -', w));
}
if (errors.length > 0) {
  console.error('❌ バリデーション失敗:');
  errors.forEach(e => console.error('  -', e));
  process.exit(1);
} else {
  console.log('✅ 全マスターデータの整合性チェックに合格しました（エラー 0件）');
}