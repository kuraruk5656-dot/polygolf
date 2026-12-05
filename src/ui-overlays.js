import * as THREE from 'three';
import {
  CARD_MASTER,
  SKILL_MASTER,
  KEYWORD_MASTER,
  STAGE_DATA,
  getDifficultyConfig,
} from './masters.js';
import {
  sRnd,
} from './prng.js';
import {
  playSelectSound,
  playHealSound,
  playDamageSound,
} from './audio.js';
import {
  MAX_HAND_IN_TURN,
  MAX_SKILLS,
  PHASE,
  debugState,
  gameState,
  createDeckEntry,
  normalizeDeckEntries,
} from './state.js';

const $ = id => document.getElementById(id), M = Math, PI = M.PI, round = M.round, abs = M.abs, min = M.min, max = M.max;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const setDisp = (id, val) => {
  const el = $(id);
  if (el) el.style.display = val;
};

const overlayHooks = {
  getCurrentStageData: () => ({ maxTurns: 10 }),
  showMessage: () => {},
  acquireSkill: () => {},
  revertSkillOnLoss: () => {},
  applySkillImmediateOnGain: () => {},
  updateDebugDropRateUI: () => {},
  getCardPool: () => CARD_MASTER.filter(c => c['種類'] !== '状態異常'),
  getSkillPool: () => SKILL_MASTER,
  createCyberCardTexture: null,
  getCardDimensions: () => ({ width: 4.32, height: 6.48, depth: 0.18 }),
  getUiCamera: () => null,
  spawnHpHealParticles: null,
  spawnEnergyGainParticles: null,
};

export function bindUiOverlayHooks(hooks) {
  Object.assign(overlayHooks, hooks);
}

export function getRarityLabel(rar) {
  const r = (rar || 'common').toLowerCase();
  if (r === 'strange') return 'UNCOMMON';
  if (r === 'status') return 'STATUS';
  return r.toUpperCase();
}

export const hasSkill = id => gameState.ownedSkills.some(s => s.id === id);
export const countSkill = id => gameState.ownedSkills.filter(s => s.id === id).length;

export function getEffectiveMaxEnergy() {
  const bonus = countSkill(17) + countSkill(18) + countSkill(19) + countSkill(20) + countSkill(21) + countSkill(22);
  return 3 + bonus;
}

export function getEffectiveMaxTurns(baseMaxTurns) {
  const stageData = overlayHooks.getCurrentStageData?.();
  const resolvedBase = Number.isFinite(Number(baseMaxTurns))
    ? Number(baseMaxTurns)
    : Number(stageData?.maxTurns ?? STAGE_DATA[0]?.maxTurns ?? 5);
  const diffMod = Number(getDifficultyConfig(gameState.runDifficulty ?? 1)?.turnLimitMod || 0);
  const supMod = Array.isArray(gameState.activeUpgradeIds) && gameState.activeUpgradeIds.includes('sup_09') ? 1 : 0;
  const ruleMod = Array.isArray(gameState.bossActiveRules) && gameState.bossActiveRules.some(r => r.id === 'rule_16') ? -1 : 0;
  const skillDelta = countSkill(30) * 1 + countSkill(31) * 2 - countSkill(17) * 2;
  return max(1, resolvedBase + diffMod + supMod + ruleMod + skillDelta);
}

export function updateTurnUI() {
  const turnEl = $('turn-count');
  if (turnEl) turnEl.innerText = gameState.currentTurn;
  const maxTurnEl = $('max-turn');
  const turnDispEl = $('turn-display');
  if (gameState.isTutorialMode) {
    if (maxTurnEl) maxTurnEl.innerText = '∞';
    if (turnDispEl) turnDispEl.classList.remove('turn-overtime');
    return;
  }
  const effectiveMax = getEffectiveMaxTurns(overlayHooks.getCurrentStageData().maxTurns);
  if (maxTurnEl) maxTurnEl.innerText = effectiveMax;
  if (turnDispEl) turnDispEl.classList.toggle('turn-overtime', gameState.currentTurn > effectiveMax);
}

export function getEndTurnHandLimit() {
  const supBonus = Array.isArray(gameState.activeUpgradeIds) && gameState.activeUpgradeIds.includes('sup_25') ? 1 : 0;
  return min(MAX_HAND_IN_TURN, max(1, 5 - countSkill(21) + countSkill(52) + supBonus));
}

export function updateCreditsUI() {
  const disp = debugState.infiniteCredits ? '∞' : gameState.playerCredits;
  const el = $('credit-count');
  if (el) el.innerText = disp;
  const walletEl = $('shop-wallet-credits');
  if (walletEl) walletEl.innerText = disp;
}

export function flashSkillHUD(skillId) {
  const pills = document.querySelectorAll(`.skill-slot-pill[data-skill-id="${skillId}"]`);
  pills.forEach(pill => {
    pill.classList.remove('skill-trigger-flash');
    void pill.offsetWidth;
    pill.classList.add('skill-trigger-flash');
  });
}

export function updateSkillHUD() {
  const container = $('skill-hud');
  if (!container) return;
  container.innerHTML = '<span class="skill-hud-label">SKILL:</span>';
  for (let i = 0; i < MAX_SKILLS; i++) {
    const sk = gameState.ownedSkills[i];
    const pill = document.createElement('div');
    if (sk) {
      const rar = sk['レアリティ'] || 'common';
      let dispName = sk['スキル名'];
      if (sk.id === 4) dispName += ` (${gameState.destroyCounter % 3}/3)`;
      else if (sk.id === 34) dispName += gameState.cardsPlayedThisTurn === 3 ? ' (0コスト!)' : gameState.cardsPlayedThisTurn >= 4 ? ' (済)' : ` (${gameState.cardsPlayedThisTurn}/3)`;
      else if (sk.id === 36 && gameState.swingByCharges > 0) dispName += ` (-${gameState.swingByCharges})`;
      else if (sk.id === 37) dispName += gameState.usedMirrorDrawThisTurn ? ' (済)' : ' (0/1)';
      else if (sk.id === 38) {
        const triCnt = [gameState.usedTranslateThisTurn, gameState.usedRotateThisTurn, gameState.usedReflectThisTurn].filter(Boolean).length;
        dispName += gameState.usedTrinityThisTurn ? ' (済)' : ` (${triCnt}/3)`;
      } else if (sk.id === 41) dispName += gameState.usedBackupPowerInStage ? ' (済)' : ' (1/1)';
      pill.className = `skill-slot-pill rar-${rar}`;
      pill.dataset.skillId = String(sk.id);
      pill.innerHTML = `<span class="skill-slot-dot"></span><span>${dispName}</span>`;
      pill.addEventListener('pointerenter', e => {
        if (e.pointerType !== 'mouse') return;
        const r = pill.getBoundingClientRect();
        showSkillTooltip(sk, r.left + r.width / 2, r.bottom + 8, true);
      });
      pill.addEventListener('pointerleave', e => {
        if (e.pointerType !== 'mouse') return;
        hideKwTooltip();
      });
      pill.addEventListener('pointerdown', e => {
        if (e.pointerType === 'touch') {
          e.stopPropagation();
          playSelectSound();
          const r = pill.getBoundingClientRect();
          showSkillTooltip(sk, r.left + r.width / 2, r.bottom + 8, true);
          gameState.htmlKwPinned = true;
        }
      });
    } else {
      pill.className = 'skill-slot-pill empty';
      pill.innerText = 'EMPTY';
    }
    container.appendChild(pill);
  }
}

export function showSkillTooltip(sk, anchorX, anchorY, placeBelowDefault = true) {
  const rarLabel = getRarityLabel(sk['レアリティ']);
  kwTitleEl.innerText = `${sk['スキル名']} [${rarLabel}]`;
  kwDescEl.innerText = sk['スキル効果'];
  positionKwTooltip(anchorX, anchorY, { offsetY: placeBelowDefault ? 0 : 14, preferBelow: placeBelowDefault, flipOffsetY: 38 });
}

export function showToast(text, onClose = null) {
  $('toast-text').innerText = text;
  gameState.toastCallback = onClose;
  setDisp('toast-notice', 'flex');
}

$('toast-close-btn').onclick = () => {
  playSelectSound();
  setDisp('toast-notice', 'none');
  if (gameState.toastCallback) {
    const cb = gameState.toastCallback;
    gameState.toastCallback = null;
    cb();
  }
};

export function parseJpNumber(str, fallback = 3) {
  const match = (str || '').match(/[０-９0-9]+/);
  if (!match) return fallback;
  return parseInt(match[0].replace(/[０-９]/g, s => String.fromCharCode(s.charCodeAt(0) - 0xFEE0)), 10);
}

export function parseCardAttributes(base) {
  const parsed = { ...base };
  if (base?.discardGuard) {
    parsed.discardGuard = { ...base.discardGuard };
  }
  const kind = parsed['種類'],
  name = parsed['カード名'] || '',
  eff = parsed['効果'] || '',
  costStr = parsed['コスト'] || '0';
  parsed.hasPierce = eff.includes('【貫通】');
  parsed.hasHeal = eff.includes('【回復】');
  parsed.hasDraw = eff.includes('【補充】');
  parsed.hasLink = eff.includes('【連携】');
  parsed.hasDestroy = /(?:【破壊】)+$/.test(eff.trim()) || Boolean(parsed.hasDestroy);
  parsed.hasRampage = eff.includes('【暴走】');
  parsed.isAllEnergy = costStr === '全エナジー';
  parsed.isUnplayable = Boolean(parsed.unplayable) || costStr === '-';
  parsed.baseCost = (parsed.isAllEnergy || parsed.isUnplayable) ? null : (parseInt(costStr, 10) || 0);
  parsed.costDiscount = parsed.costDiscount || 0;
  if (kind === '平行移動') {
    parsed.type = 'translate';
    if (!parsed.dirMode) {
      if (name.includes('←→')) parsed.dirMode = 'horizontal';
      else if (name.includes('↑↓') || name.includes('↓↑')) parsed.dirMode = 'vertical';
      else parsed.dirMode = 'any';
    }
    if (parsed.id === 23 || name.includes('≦X') || name.includes('<=X')) {
      parsed.distMode = 'x_max';
      parsed.limit = null;
    } else if (name.includes('≦') || name.includes('<=')) {
      parsed.distMode = parsed.distMode || 'lte';
      parsed.limit = parsed.limit ?? parseJpNumber(name, 3);
    } else {
      parsed.distMode = parsed.distMode || 'exact';
      parsed.limit = parsed.limit ?? parseJpNumber(name, 3);
    }
  } else if (kind === '回転移動') {
    parsed.type = 'rotate';
    parsed.angle = parsed.angle ?? ((name.includes('180') || name.includes('１８０')) ? 180 : 90);
  } else if (kind === '対称移動') {
    parsed.type = 'reflect';
    if (!parsed.axisType) {
      if (/[―ー－-]/.test(name)) parsed.axisType = '-';
      else if (/[｜|]/.test(name)) parsed.axisType = '|';
      else if (/[／/]/.test(name)) parsed.axisType = '/';
      else if (/[＼\\]/.test(name)) parsed.axisType = '\\';
      else parsed.axisType = '|';
    }
  } else if (kind === '状態異常') {
    parsed.type = 'status';
  } else {
    parsed.type = 'special';
    parsed.specialType = parsed.id === 60 ? 'teleport' : 'other';
  }
  return parsed;
}

export const getCardMasterById = id => CARD_MASTER.find(c => c.id === id) || (console.warn('Unknown cardId:', id), CARD_MASTER[0]);

export { createDeckEntry };

export function createCardInstance(cardId, uidSuffix = '', entry = null) {
  const resolvedId = entry?.cardId ?? cardId;
  const base = getCardMasterById(resolvedId);
  const parsed = parseCardAttributes(base);
  parsed.cardId = resolvedId;
  parsed.uid = entry?.uid || `card_${resolvedId}_${uidSuffix}_${M.floor(sRnd() * 1e6)}`;
  parsed.temporary = Boolean(entry?.temporary);
  parsed.tempKeywords = Array.isArray(entry?.tempKeywords) ? [...entry.tempKeywords] : [];
  if (parsed.tempKeywords.includes('破壊') || parsed.tempKeywords.includes('【破壊】')) parsed.hasDestroy = true;
  if (parsed.tempKeywords.includes('暴走') || parsed.tempKeywords.includes('【暴走】')) parsed.hasRampage = true;
  parsed.costDiscount = 0;
  return parsed;
}

export function getInefficiencyCount() {
  return gameState.handCards.filter(c => c.userData.id === 102).length;
}

export function isZeroCostSkillActiveFor(cardData) {
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー' || cardData.isUnplayable || cardData['コスト'] === '-') return false;
  if (hasSkill(34) && gameState.cardsPlayedThisTurn === 3) return true;
  const turnNum = gameState.currentTurn;
  const kind = cardData['種類'];
  if (turnNum === 1) {
    if (hasSkill(42) && kind === '平行移動' && !gameState.usedTranslateTurn1) return true;
    if (hasSkill(43) && kind === '回転移動' && !gameState.usedRotateTurn1) return true;
    if (hasSkill(44) && kind === '対称移動' && !gameState.usedReflectTurn1) return true;
  }
  return false;
}

export function getPreZeroCost(cardData) {
  if (cardData.isUnplayable || cardData['コスト'] === '-') return null;
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return gameState.currentEnergy;
  const turnNum = gameState.currentTurn;
  const kind = cardData['種類'];
  const base = cardData.baseCost !== undefined && cardData.baseCost !== null ? cardData.baseCost : (parseInt(cardData['コスト'], 10) || 0);
  let discount = cardData.costDiscount || 0;
  if (turnNum === 1 && kind === '特殊' && !gameState.usedSpecialTurn1) {
    discount += countSkill(33);
  }
  if (gameState.swingByCharges > 0 && (kind === '平行移動' || kind === '対称移動')) {
    discount += gameState.swingByCharges;
  }
  const penalty = cardData.id !== 102 ? getInefficiencyCount() : 0;
  return max(0, base - discount + penalty);
}

export function getEffectiveCost(cardData) {
  if (cardData.isUnplayable || cardData['コスト'] === '-') return null;
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return gameState.currentEnergy;
  const afterAddSub = getPreZeroCost(cardData);
  if (isZeroCostSkillActiveFor(cardData)) return 0;
  return afterAddSub;
}

export function updateDeckUI() {
  if (gameState.isMapMode) {
    $('deck-count').innerText = gameState.persistentDeck.length;
    $('discard-count').innerText = 0;
    return;
  }
  $('deck-count').innerText = gameState.drawPile.length;
  $('discard-count').innerText = gameState.discardPile.length;
}

const triggerHpHealNeon = () => {
  const hpEl = $('hp-display');
  if (!hpEl) return;
  hpEl.classList.remove('hp-damage-flash', 'hp-heal-neon');
  void hpEl.offsetWidth;
  hpEl.classList.add('hp-heal-neon');
  clearTimeout(hpEl._neonTimer);
  hpEl._neonTimer = setTimeout(() => hpEl.classList.remove('hp-heal-neon'), 750);
  if (gameState.currentPhase !== PHASE.TITLE && overlayHooks.spawnHpHealParticles) {
    overlayHooks.spawnHpHealParticles(hpEl);
  }
};

export function updateHPUI(flashType = null) {
  const hpEl = $('hp-display');
  $('current-hp').innerText = gameState.currentHP;
  $('max-hp').innerText = gameState.maxHP;
  hpEl.classList.toggle('hp-low', gameState.currentHP <= 3 && !gameState.isTutorialMode);
  if (flashType === 'damage') {
    hpEl.classList.remove('hp-heal-neon');
    hpEl.classList.add('hp-damage-flash');
    setTimeout(() => hpEl.classList.remove('hp-damage-flash'), 450);
  } else if (flashType === 'heal' && gameState.currentPhase !== PHASE.TITLE) {
    triggerHpHealNeon();
  }
}

export function healHP(amount, silent = false) {
  if (amount <= 0) {
    updateHPUI();
    return 0;
  }
  const boost = countSkill(12);
  if (boost > 0) flashSkillHUD(12);
  const totalHeal = amount + boost;
  const prev = gameState.currentHP;
  gameState.currentHP = min(gameState.maxHP, gameState.currentHP + totalHeal);
  const actual = gameState.currentHP - prev;
  if (actual > 0) {
    updateHPUI('heal');
    if (!silent) playHealSound();
  } else {
    updateHPUI();
  }
  return actual;
}

export function damageHP(amount) {
  gameState.currentHP = max(0, gameState.currentHP - amount);
  updateHPUI('damage');
  playDamageSound();
  document.body.classList.add('shake');
  setTimeout(() => document.body.classList.remove('shake'), 500);
  return gameState.currentHP;
}

export const canUndoNow = () => (debugState.infiniteUndo || gameState.totalUndoCount > 0) && gameState.undoStack.length > 0;
export const updateUndoUI = () => {
  const btn = $('undo-btn'),
  badge = $('undo-badge');
  if (!btn || !badge) return;
  if (debugState.infiniteUndo) {
    badge.innerText = '∞';
    btn.disabled = gameState.undoStack.length === 0;
  } else {
    badge.innerText = `${gameState.totalUndoCount}回`;
    btn.disabled = !canUndoNow();
  }
};

export function canExecuteMulligan() {
  if (gameState.isTutorialMode) return false;
  if ([PHASE.DISCARD, PHASE.ANIMATING, PHASE.CLEARED, PHASE.TITLE].includes(gameState.currentPhase)) return false;
  if (debugState.infiniteMulligan) return true;
  const turnNum = gameState.currentTurn;
  return gameState.totalMulliganCount > 0 && turnNum === 1 && !gameState.hasUsedUndoInStage && !gameState.hasUsedCardInStage;
}

export const updateMulliganUI = () => {
  const btn = $('mulligan-btn'),
  badge = $('mulligan-badge');
  if (!btn || !badge) return;
  if (debugState.infiniteMulligan) {
    badge.innerText = '∞';
    btn.disabled = [PHASE.DISCARD, PHASE.ANIMATING, PHASE.CLEARED, PHASE.TITLE].includes(gameState.currentPhase);
  } else {
    badge.innerText = `${gameState.totalMulliganCount}回`;
    btn.disabled = !canExecuteMulligan();
  }
};

const triggerEnergyGainNeon = () => {
  const hud = $('energy-hud');
  if (!hud) return;
  hud.classList.remove('energy-gain-neon');
  void hud.offsetWidth;
  hud.classList.add('energy-gain-neon');
  clearTimeout(hud._neonTimer);
  hud._neonTimer = setTimeout(() => hud.classList.remove('energy-gain-neon'), 750);
  if (gameState.currentPhase !== PHASE.TITLE && overlayHooks.spawnEnergyGainParticles) {
    overlayHooks.spawnEnergyGainParticles(hud);
  }
};

export const updateEnergyUI = (forceNeon = false) => {
  const isInf = debugState.infiniteEnergy || gameState.isTutorialMode;
  const curEl = $('current-energy');
  curEl.innerText = isInf ? '∞' : gameState.currentEnergy;
  $('max-energy').innerText = getEffectiveMaxEnergy();
  const hud = $('energy-hud');
  if (hud) hud.classList.toggle('energy-low', !isInf && gameState.currentEnergy <= 0);
  const gained = !isInf && gameState.lastRenderedEnergy !== null && gameState.currentEnergy > gameState.lastRenderedEnergy;
  if (!isInf) gameState.lastRenderedEnergy = gameState.currentEnergy;
  else gameState.lastRenderedEnergy = null;
  if ((gained || forceNeon) && !isInf && gameState.currentPhase !== PHASE.TITLE) {
    triggerEnergyGainNeon();
  }
};

export const HARD_NODE_TEMP_RARE_BONUS = 15;

/**
 * ハードノード等のバトル報酬抽選にのみ乗る一時レア補正率を返す（ショップ・休憩・イベントでは 0）
 */
export function getActiveTempRareBonus() {
  return (
    gameState.currentMapNodeType === 'hard' &&
    !gameState.activeShopState &&
    !gameState.activeRestState &&
    !gameState.activeEventState
  )
    ? HARD_NODE_TEMP_RARE_BONUS
    : 0;
}

export function rollRarityByRate(currentRareRate, excludeRare = false) {
  if (excludeRare) {
    return (sRnd() * 100) < 70 ? 'common' : 'strange';
  }
  const rate = min(100, max(0, currentRareRate));
  const r = sRnd() * 100;
  const commonThresh = max(0, 70 - rate);
  const strangeThresh = min(100, commonThresh + 30);
  if (r < commonThresh) return 'common';
  if (r < strangeThresh) return 'strange';
  return 'rare';
}

export function getNextRareDropRate(currentRareRate, choices, rarKey = 'レアリティ') {
  const hasRare = choices.some(item => item[rarKey] === 'rare');
  return hasRare ? 0 : min(70, currentRareRate + 10);
}

/**
 * 提示された報酬候補に基づき、レアリティ出現率（RARE当選時は0%リセット、非当選時は+10%）を更新する（[P1-16]）
 */
export function advanceRarityRate(type, choices, rarKey = 'レアリティ') {
  if (!Array.isArray(choices) || choices.length === 0) return null;
  if (type === 'skill') {
    gameState.skillRareDropRate = getNextRareDropRate(gameState.skillRareDropRate || 0, choices, rarKey);
    overlayHooks.updateDebugDropRateUI();
    return gameState.skillRareDropRate;
  }
  if (type === 'card') {
    gameState.cardRareDropRate = getNextRareDropRate(gameState.cardRareDropRate || 0, choices, rarKey);
    overlayHooks.updateDebugDropRateUI();
    return gameState.cardRareDropRate;
  }
  return null;
}

export function drawRandomSkillChoices(count = 3, maxRare = 1, options = {}) {
  const sourcePool = overlayHooks.getSkillPool().filter(s => !hasSkill(s.id));
  const upgrades = Array.isArray(gameState.activeUpgradeIds) ? gameState.activeUpgradeIds : [];
  const resolvedCount = (count === 3 && upgrades.includes('sup_13')) ? 4 : count;
  const tempRareBonus = options.tempRareBonus !== undefined ? Number(options.tempRareBonus) : getActiveTempRareBonus();
  const advanceRate = options.advanceRate !== undefined ? Boolean(options.advanceRate) : true;
  const picked = [];
  const usedIds = new Set();
  const baseRate = gameState.skillRareDropRate || 0;
  const effectiveRate = min(70, max(0, baseRate + tempRareBonus));
  let rareCount = 0;
  for (let i = 0; i < resolvedCount && usedIds.size < sourcePool.length; i++) {
    const targetRar = rollRarityByRate(effectiveRate, rareCount >= maxRare);
    let rarPool = sourcePool.filter(s => s['レアリティ'] === targetRar && !usedIds.has(s.id));
    if (!rarPool.length) {
      const nonRarePool = sourcePool.filter(s => s['レアリティ'] !== 'rare' && !usedIds.has(s.id));
      rarPool = (rareCount >= maxRare && nonRarePool.length) ? nonRarePool : sourcePool.filter(s => !usedIds.has(s.id));
    }
    const choice = rarPool[M.floor(sRnd() * rarPool.length)];
    if (choice['レアリティ'] === 'rare') rareCount++;
    usedIds.add(choice.id);
    picked.push(choice);
  }
  if (advanceRate) {
    advanceRarityRate('skill', picked, 'レアリティ');
  }
  return picked;
}

export function drawRandomCardChoices(count = 3, maxRare = 1, options = {}) {
  const nonStatus = overlayHooks.getCardPool();
  const upgrades = Array.isArray(gameState.activeUpgradeIds) ? gameState.activeUpgradeIds : [];
  const resolvedCount = (count === 3 && upgrades.includes('sup_12')) ? 4 : count;
  const tempRareBonus = options.tempRareBonus !== undefined ? Number(options.tempRareBonus) : getActiveTempRareBonus();
  const advanceRate = options.advanceRate !== undefined ? Boolean(options.advanceRate) : true;
  const picked = [];
  const usedIds = new Set();
  const baseRate = gameState.cardRareDropRate || 0;
  const effectiveRate = min(70, max(0, baseRate + tempRareBonus));
  let rareCount = 0;
  for (let i = 0; i < resolvedCount && usedIds.size < nonStatus.length; i++) {
    const targetRar = rollRarityByRate(effectiveRate, rareCount >= maxRare);
    let rarPool = nonStatus.filter(c => c['レアリティ'] === targetRar && !usedIds.has(c.id));
    if (!rarPool.length) {
      const nonRarePool = nonStatus.filter(c => c['レアリティ'] !== 'rare' && !usedIds.has(c.id));
      rarPool = (rareCount >= maxRare && nonRarePool.length) ? nonRarePool : nonStatus.filter(c => !usedIds.has(c.id));
    }
    const weighted = rarPool.map(c => ({ card: c, weight: c['種類'] === '平行移動' ? 0.45 : 1.0 }));
    const totalW = weighted.reduce((acc, x) => acc + x.weight, 0);
    let roll = sRnd() * totalW;
    let selected = weighted[0].card;
    for (const item of weighted) {
      roll -= item.weight;
      if (roll <= 0) {
        selected = item.card;
        break;
      }
    }
    if (selected['レアリティ'] === 'rare') rareCount++;
    usedIds.add(selected.id);
    picked.push(parseCardAttributes(selected));
  }
  if (advanceRate) {
    advanceRarityRate('card', picked, 'レアリティ');
  }
  return picked;
}

export function drawShopLineup() {
  const pickWithMaxRare = (pool, totalCount, maxRare = 1) => {
    const picked = [];
    const usedIds = new Set();
    let rareCount = 0;
    const targets = [
      'common',
      'common',
      'common',
      'common',
      'strange',
      'strange',
      'strange',
      'rare'
    ].slice(0, totalCount);
    for (const rawRar of targets) {
      const targetRar = (rawRar === 'rare' && rareCount >= maxRare) ? 'strange' : rawRar;
      let rarPool = pool.filter(it => it['レアリティ'] === targetRar && !usedIds.has(it.id));
      if (!rarPool.length) {
        const nonRare = pool.filter(it => it['レアリティ'] !== 'rare' && !usedIds.has(it.id));
        rarPool = (rareCount >= maxRare && nonRare.length) ? nonRare : pool.filter(it => !usedIds.has(it.id));
      }
      if (!rarPool.length) break;
      const chosen = rarPool[M.floor(sRnd() * rarPool.length)];
      if (chosen['レアリティ'] === 'rare') rareCount++;
      usedIds.add(chosen.id);
      picked.push(chosen);
    }
    return picked;
  };
  const cardPool = overlayHooks.getCardPool();
  const skillPool = overlayHooks.getSkillPool().filter(s => !hasSkill(s.id));
  return {
    cards: pickWithMaxRare(cardPool, 8, 1).map(c => parseCardAttributes(c)),
    skills: pickWithMaxRare(skillPool, 8, 1)
  };
}

const menuToggleBtn = $('menu-toggle-btn'), systemMenuDropdown = $('system-menu-dropdown');
export function closeSystemMenu() {
  systemMenuDropdown.classList.remove('open');
  menuToggleBtn.classList.remove('open');
  menuToggleBtn.setAttribute('aria-expanded', 'false');
}

export function closeAllOverlays() {
  hideKwTooltip();
  closeSystemMenu();
  closeClearRewardModal();
  closeCardSelectModal();
  closeSkillSelectModal();
  setDisp('pile-modal', 'none');
  setDisp('confirm-quit-modal', 'none');
}

menuToggleBtn.onclick = e => {
  e.stopPropagation();
  playSelectSound();
  const willOpen = !systemMenuDropdown.classList.contains('open');
  if (willOpen) {
    systemMenuDropdown.classList.add('open');
    menuToggleBtn.classList.add('open');
    menuToggleBtn.setAttribute('aria-expanded', 'true');
  } else {
    closeSystemMenu();
  }
};
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#system-menu-wrapper')) closeSystemMenu();
});

export const KEYWORD_META_MAP = Object.fromEntries(
  KEYWORD_MASTER.map(k => [`【${k['キーワード名']}】`, k])
);

export const KEYWORD_DEFS = Object.fromEntries(
  KEYWORD_MASTER.map(k => [`【${k['キーワード名']}】`, k['説明']])
);
const kwTooltipEl = $('kw-tooltip'), kwTitleEl = $('kw-tooltip-title'), kwDescEl = $('kw-tooltip-desc');

export function positionKwTooltip(anchorX, anchorY, opts = 14) {
  const { offsetY = 14, preferBelow = false, flipOffsetY = null } = typeof opts === 'number' ? { offsetY: opts } : opts;
  kwTooltipEl.style.display = 'block';
  const tipRect = kwTooltipEl.getBoundingClientRect();
  const margin = 12;
  const left = max(margin, min(window.innerWidth - tipRect.width - margin, anchorX - tipRect.width / 2));
  let top = preferBelow ? anchorY + offsetY : anchorY - tipRect.height - offsetY;
  let placeBelow = preferBelow;
  if (preferBelow && top + tipRect.height > window.innerHeight - margin) {
    top = anchorY - tipRect.height - (flipOffsetY ?? offsetY);
    placeBelow = false;
  } else if (!preferBelow && top < margin) {
    top = anchorY + offsetY;
    placeBelow = true;
  }
  kwTooltipEl.classList.toggle('below', placeBelow);
  kwTooltipEl.style.left = `${left}px`;
  kwTooltipEl.style.top = `${top}px`;
  const arrowX = max(16, min(tipRect.width - 16, anchorX - left));
  kwTooltipEl.style.setProperty('--arrow-x', `${arrowX}px`);
}

export function showKwTooltipAt(kw, anchorX, anchorY, offsetY = 14) {
  const desc = KEYWORD_DEFS[kw];
  if (!desc) return;
  kwTitleEl.innerText = kw;
  kwDescEl.innerText = desc;
  positionKwTooltip(anchorX, anchorY, offsetY);
}

export function hideKwTooltip() {
  kwTooltipEl.style.display = 'none';
  gameState.active3dKw = null;
  gameState.htmlKwPinned = false;
}

export function update3dKwTooltipPosition() {
  if (!gameState.active3dKw) return;
  const uiCamera = overlayHooks.getUiCamera();
  if (!uiCamera) return;
  const { width: CARD_WIDTH, height: CARD_HEIGHT, depth: CARD_DEPTH } = overlayHooks.getCardDimensions();
  const { mesh, rect } = gameState.active3dKw;
  if (!gameState.handCards.includes(mesh)) {
    hideKwTooltip();
    return;
  }
  mesh.updateMatrixWorld();
  const cx = rect.x + rect.w * 0.5;
  const cy = rect.y + rect.h * 0.5;
  const worldPt = V3((cx / 400 - 0.5) * CARD_WIDTH, (0.5 - cy / 600) * CARD_HEIGHT, CARD_DEPTH / 2 + 0.02).applyMatrix4(mesh.matrixWorld).project(uiCamera);
  const sx = (worldPt.x + 1) * 0.5 * window.innerWidth;
  const sy = (1 - worldPt.y) * 0.5 * window.innerHeight;
  positionKwTooltip(sx, sy, 16);
}

export function show3dKwTooltip(mesh, rect, isTouchPinned = false) {
  const desc = KEYWORD_DEFS[rect.kw];
  if (!desc) return;
  gameState.active3dKw = { mesh, rect, isTouchPinned };
  gameState.htmlKwPinned = false;
  kwTitleEl.innerText = rect.kw;
  kwDescEl.innerText = desc;
  update3dKwTooltipPosition();
}

document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  const badge = e.target.closest('.kw-badge[data-kw]');
  if (!badge) return;
  const r = badge.getBoundingClientRect();
  showKwTooltipAt(badge.dataset.kw, r.left + r.width / 2, r.top, 10);
});
document.addEventListener('pointerout', e => {
  if (e.pointerType !== 'mouse') return;
  const badge = e.target.closest('.kw-badge[data-kw]');
  if (badge && !badge.contains(e.relatedTarget)) hideKwTooltip();
});
document.querySelectorAll('#header [data-tip-title]').forEach(el => {
  el.addEventListener('pointerenter', e => {
    if (e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    kwTitleEl.innerText = el.dataset.tipTitle;
    kwDescEl.innerText = el.dataset.tipDesc;
    positionKwTooltip(r.left + r.width / 2, r.bottom, { offsetY: 10, preferBelow: true });
  });
  el.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse' && !gameState.active3dKw && !gameState.htmlKwPinned) hideKwTooltip();
  });
});
document.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  const badge = e.target.closest('.kw-badge[data-kw]');
  if (!badge) return;
  clearTimeout(gameState.kwLongPressTimer);
  gameState.htmlPressStart = { x: e.clientX, y: e.clientY };
  gameState.kwLongPressTimer = setTimeout(() => {
    playSelectSound();
    const r = badge.getBoundingClientRect();
    showKwTooltipAt(badge.dataset.kw, r.left + r.width / 2, r.top, 12);
    gameState.htmlKwPinned = true;
  }, 400);
}, true);
document.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' && gameState.htmlPressStart && Math.hypot(e.clientX - gameState.htmlPressStart.x, e.clientY - gameState.htmlPressStart.y) > 10) {
    clearTimeout(gameState.kwLongPressTimer);
    gameState.htmlPressStart = null;
  }
}, true);
document.addEventListener('pointerup', () => {
  clearTimeout(gameState.kwLongPressTimer);
  gameState.htmlPressStart = null;
}, true);
document.addEventListener('pointercancel', () => {
  clearTimeout(gameState.kwLongPressTimer);
  gameState.htmlPressStart = null;
}, true);

export const KIND_SYMBOLS = {
  '平行移動': '⇄',
  '回転移動': '↻',
  '対称移動': '⧎',
  '状態異常': '⚠',
  '特殊': '✦'
};

export function getCardThemeStyle(card) {
  const kind = card['種類'],
  rar = card['レアリティ'] || 'common';
  const symbol = KIND_SYMBOLS[kind] || '✦';
  if (kind === '状態異常' || rar === 'status') {
    return {
      themeColor: '#ff4757',
      rarColor: '#ff6b81',
      bgTop: '#3d101c',
      bgMid: '#290a14',
      bgBot: '#1c060d',
      symbol
    };
  }
  const themeColor = { '回転移動': '#ff6bb5', '対称移動': '#ffe066', '特殊': '#2ee59d' }[kind] || '#38bdf8';
  const rarColor = rar === 'rare' ? '#00ffff' : rar === 'strange' ? '#c4b5fd' : '#e2e8f0';
  return {
    themeColor,
    rarColor,
    bgTop: '#1a2f52',
    bgMid: '#132442',
    bgBot: '#0e1b33',
    symbol
  };
}

export function buildCardDecoSvg(rar, color, isSkill = false) {
  if (rar === 'common' || rar === 'status') return '';
  const [w, h, cls] = isSkill ? [260, 242, 'skill-deco-svg'] : [240, 224, 'pile-deco-svg'];
  const c = isSkill ? 28 : 24;
  const m = isSkill ? 9 : 8;
  const pts = [
    [3, isSkill ? 96 : 86],
    [13, isSkill ? 106 : 95],
    [13, isSkill ? 126 : 110]
  ];
  if (rar === 'strange') {
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
                    ${isSkill ? `<rect x="6" y="6" width="${w - 12}" height="${h - 12}" rx="12" fill="none" stroke="${color}" stroke-width="1.3" stroke-opacity="0.8"/>` : ''}
                    <path d="M${m},${m + c} L${m},${m} L${m + c},${m} M${w - m - c},${m} L${w - m},${m} L${w - m},${m + c} M${m},${h - m - c} L${m},${h - m} L${m + c},${h - m} M${w - m - c},${h - m} L${w - m},${h - m} L${w - m},${h - m - c}" fill="none" stroke="${color}" stroke-width="2.6"/>
                    <path d="M${pts[0][0]},${pts[0][1]} L${pts[1][0]},${pts[1][1]} L${pts[2][0]},${pts[2][1]} M${w - pts[0][0]},${pts[0][1]} L${w - pts[1][0]},${pts[1][1]} L${w - pts[2][0]},${pts[2][1]}" fill="none" stroke="${color}" stroke-width="1.6"/>
                    <circle cx="${pts[2][0]}" cy="${pts[2][1]}" r="2.6" fill="${color}"/><circle cx="${w - pts[2][0]}" cy="${pts[2][1]}" r="2.6" fill="${color}"/>
                </svg>`;
  }
  const m2 = isSkill ? 8 : 7,
  c2 = isSkill ? 28 : 21;
  const y1 = isSkill ? 86 : 78,
  y2 = isSkill ? 98 : 88,
  y3 = isSkill ? 134 : 118,
  ix = isSkill ? 15 : 13,
  cr = isSkill ? 16 : 14;
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
                <rect x="6" y="6" width="${w - 12}" height="${h - 12}" rx="${isSkill ? 12 : 10}" fill="none" stroke="${color}" stroke-width="${isSkill ? 1.6 : 1.4}" stroke-dasharray="${isSkill ? '26 8 6 8' : '22 8 6 8'}"/>
                ${isSkill ? `<rect x="11" y="11" width="${w - 22}" height="${h - 22}" rx="9" fill="none" stroke="${color}" stroke-width="1.1" stroke-opacity="0.7"/>` : ''}
                <path d="M${m2},${m2 + c2} L${m2},${m2} L${m2 + c2},${m2} M${w - m2 - c2},${m2} L${w - m2},${m2} L${w - m2},${m2 + c2} M${m2},${h - m2 - c2} L${m2},${h - m2} L${m2 + c2},${h - m2} M${w - m2 - c2},${h - m2} L${w - m2},${h - m2} L${w - m2},${h - m2 - c2}" fill="none" stroke="${color}" stroke-width="${isSkill ? 3.2 : 3}"/>
                <path d="M3,${y1} L${ix},${y2} L${ix},${y3} M${w - 3},${y1} L${w - ix},${y2} L${w - ix},${y3}" fill="none" stroke="${color}" stroke-width="1.8"/>
                <circle cx="${ix}" cy="${y3}" r="3.1" fill="${color}"/><circle cx="${w - ix}" cy="${y3}" r="3.1" fill="${color}"/>
                <circle cx="${cr}" cy="${cr}" r="3.2" fill="${color}"/><circle cx="${w - cr}" cy="${cr}" r="3.2" fill="${color}"/>
                <circle cx="${cr}" cy="${h - cr}" r="3.2" fill="${color}"/><circle cx="${w - cr}" cy="${h - cr}" r="3.2" fill="${color}"/>
            </svg>`;
}

export function buildRingEmblemSvg(rar, color, isSkill = false) {
  if (isSkill && rar === 'common') return '';
  const [sz, half, clsAttr] = isSkill ? [66, 33, ' class="skill-icon-ring-svg"'] : [50, 25, ''];
  const rOuter = isSkill ? 30 : 22;
  const dots = (pts, rDot) => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${rDot}" fill="${color}"/>`).join('');
  if (rar === 'strange') {
    const rad = isSkill ? 30 : 21;
    const hex = Array.from({ length: 6 }, (_, i) => {
      const a = (i * 60 - 90) * PI / 180;
      return [+ (half + rad * M.cos(a)).toFixed(1), + (half + rad * M.sin(a)).toFixed(1)];
    });
    const poly = hex.map(p => p.join(',')).join(' ');
    return `<svg${clsAttr} viewBox="0 0 ${sz} ${sz}">
                    <circle cx="${half}" cy="${half}" r="${isSkill ? 30 : 15}" fill="none" stroke="${color}" stroke-width="${isSkill ? 1.2 : 1.8}"${isSkill ? ' stroke-dasharray="6 5"' : ''}/>
                    <polygon points="${poly}" fill="none" stroke="${color}" stroke-width="1.7"/>
                    ${dots(hex, isSkill ? 2.2 : 2)}
                </svg>`;
  }
  if (rar === 'rare') {
    const rad = isSkill ? 31 : 22;
    const oct = Array.from({ length: 8 }, (_, i) => {
      const a = (i * 45 - 90) * PI / 180;
      return [+ (half + rad * M.cos(a)).toFixed(1), + (half + rad * M.sin(a)).toFixed(1)];
    });
    const poly8 = oct.map(p => p.join(',')).join(' ');
    const sq1 = [
      oct[0],
      oct[2],
      oct[4],
      oct[6]
    ].map(p => p.join(',')).join(' ');
    const sq2 = [
      oct[1],
      oct[3],
      oct[5],
      oct[7]
    ].map(p => p.join(',')).join(' ');
    return `<svg${clsAttr} viewBox="0 0 ${sz} ${sz}">
                    <circle cx="${half}" cy="${half}" r="${isSkill ? 31 : 14}" fill="none" stroke="${color}" stroke-width="${isSkill ? 1.4 : 2}"${isSkill ? ' stroke-dasharray="12 5 4 5"' : ''}/>
                    <polygon points="${poly8}" fill="none" stroke="${color}" stroke-width="${isSkill ? 1.9 : 1.7}"/>
                    <polygon points="${sq1}" fill="none" stroke="${color}" stroke-width="1.2"/>
                    <polygon points="${sq2}" fill="none" stroke="${color}" stroke-width="1.2"/>
                    ${dots(isSkill ? oct : [
      oct[0],
      oct[2],
      oct[4],
      oct[6]
    ], isSkill ? 2.6 : 2.2)}
                </svg>`;
  }
  return `<svg viewBox="0 0 50 50">
                <circle cx="25" cy="25" r="16" fill="none" stroke="${color}" stroke-width="1.8"/>
                <circle cx="25" cy="25" r="${rOuter}" fill="none" stroke="${color}" stroke-width="1.2" stroke-dasharray="4 4"/>
            </svg>`;
}

export function playAcquireNeonEffect(targetEl, rar = 'common', burstColor = '#00ffff', onDone = null) {
  if (!targetEl) {
    onDone?.();
    return;
  }
  const normRar = (rar === 'rare' || rar === 'strange') ? rar : 'common';
  const animClass = `acquire-anim-${normRar}`;
  targetEl.style.setProperty('--burst-color', burstColor);
  targetEl.classList.remove('acquire-anim-common', 'acquire-anim-strange', 'acquire-anim-rare');
  void targetEl.offsetWidth;
  targetEl.classList.add(animClass);
  const duration = normRar === 'rare' ? 1250 : normRar === 'strange' ? 1150 : 1050;
  clearTimeout(targetEl._neonTimer);
  targetEl._neonTimer = setTimeout(() => {
    targetEl.classList.remove(animClass);
    onDone?.();
  }, duration);
}

export function formatEffectHtml(text) {
  return (text || '').replace(/(【[^】]+】)/g, kw => {
    const meta = KEYWORD_META_MAP[kw];
    if (!meta) return `<span class="pile-kw">${kw}</span>`;
    const colorStyle = meta['配色'] ? ` style="color:${meta['配色']}"` : '';
    return `<span class="kw-badge pile-kw" data-kw="${kw}"${colorStyle}>${kw}</span>`;
  });
}

export function createChoiceCardElement({
  rarity = 'common',
  badgeText = '',
  rightLabel = '',
  icon = '✦',
  title = '',
  descHtml = '',
  onClick,
  playAcquireAnim = false
}) {
  const rarColor = rarity === 'rare' ? '#f1c40f' : rarity === 'strange' ? '#c084fc' : '#74b9ff';
  const el = document.createElement('div');
  el.className = `skill-card grid-card-bg rar-${rarity}`;
  el.innerHTML = `
                ${buildCardDecoSvg(rarity, rarColor, true)}
                <div class="skill-card-content">
                    <div>
                        <div class="skill-card-head">
                            <span class="skill-card-no">${badgeText}</span>
                            <span class="pile-card-rar" style="color:${rarColor}">${rightLabel || getRarityLabel(rarity)}</span>
                        </div>
                        <div class="skill-card-icon-wrap">
                            ${buildRingEmblemSvg(rarity, rarColor, true)}
                            <div class="skill-card-icon" style="color:${rarColor}">${icon}</div>
                        </div>
                        <div class="skill-card-title">${title}</div>
                    </div>
                    <div class="skill-card-desc"><div>${descHtml}</div></div>
                </div>
                <div class="neon-scan-flash"></div>
                <div class="neon-burst-ring primary"></div>
                <div class="neon-burst-ring secondary"></div>
            `;
  let locked = false;
  el.onclick = () => {
    if (locked) return;
    playSelectSound();
    if (playAcquireAnim) {
      locked = true;
      playAcquireNeonEffect(el, rarity, rarColor, () => onClick?.());
    } else {
      onClick?.();
    }
  };
  return el;
}

export function createSkillCardElement(skill, badgeText, onClick, playAcquireAnim = false) {
  return createChoiceCardElement({
    rarity: skill['レアリティ'] || 'common',
    badgeText,
    icon: '✦',
    title: skill['スキル名'],
    descHtml: formatEffectHtml(skill['スキル効果']),
    onClick: () => onClick(skill),
    playAcquireAnim
  });
}

const skillSelectModal = $('skill-select-modal'), skillSelectTitle = $('skill-select-title'), skillSelectSub = $('skill-select-sub'), skillSelectGrid = $('skill-select-grid'), skillSelectSkip = $('skill-select-skip');

export function closeSkillSelectModal() {
  hideKwTooltip();
  skillSelectModal.style.display = 'none';
  skillSelectGrid.innerHTML = '';
  gameState.skillSelectSkipHandler = null;
}

export function openSkillDraftModal({
  title = '✨ スキルを選択',
  sub = '獲得するスキルを1つ選んでください（スキップ可）',
  onComplete = null,
  choices: presetChoices = null,
  isSkippable = true,
  tempRareBonus = undefined,
  advanceRate = true,
}) {
  hideKwTooltip();
  closeSystemMenu();
  const choices = presetChoices || drawRandomSkillChoices(3, 1, { tempRareBonus, advanceRate: false });
  if (!choices.length && !isSkippable) {
    onComplete?.(null);
    return;
  }
  let rateCommitted = false;
  const commitRateOnce = () => {
    if (rateCommitted || !advanceRate || presetChoices) return;
    rateCommitted = true;
    advanceRarityRate('skill', choices, 'レアリティ');
  };
  skillSelectTitle.innerText = title;
  skillSelectSub.innerText = sub;
  skillSelectGrid.innerHTML = '';
  skillSelectSkip.style.display = isSkippable ? 'inline-block' : 'none';
  skillSelectSkip.innerText = 'スキップ';
  gameState.skillSelectSkipHandler = () => {
    commitRateOnce();
    closeSkillSelectModal();
    onComplete?.(null);
  };
  choices.forEach(sk => {
    skillSelectGrid.appendChild(createSkillCardElement(sk, '', chosen => {
      commitRateOnce();
      closeSkillSelectModal();
      overlayHooks.acquireSkill(chosen, (gained, got) => onComplete?.(gained ? (got || chosen) : null));
    }, true));
  });
  skillSelectModal.style.display = 'flex';
}

export function openSkillReplaceModal(newSkill, onDone = null) {
  hideKwTooltip();
  closeSystemMenu();
  skillSelectTitle.innerText = `🔄 スキル入れ替え（最大${MAX_SKILLS}個まで）`;
  skillSelectSub.innerText = `新規獲得『${newSkill['スキル名']}』と入れ替えて破棄するスキルを選んでください`;
  skillSelectGrid.innerHTML = '';
  skillSelectSkip.style.display = 'inline-block';
  skillSelectSkip.innerText = `『${newSkill['スキル名']}』を諦める`;
  gameState.skillSelectSkipHandler = () => {
    closeSkillSelectModal();
    onDone?.(false, null);
  };
  gameState.ownedSkills.forEach((oldSk, idx) => {
    skillSelectGrid.appendChild(createSkillCardElement(oldSk, `スロット ${idx + 1}（破棄）`, () => {
      closeSkillSelectModal();
      gameState.ownedSkills.splice(idx, 1);
      overlayHooks.revertSkillOnLoss(oldSk);
      gameState.ownedSkills.push({ ...newSkill });
      overlayHooks.applySkillImmediateOnGain(newSkill);
      flashSkillHUD(newSkill.id);
      overlayHooks.showMessage(`スキル『${oldSk['スキル名']}』を『${newSkill['スキル名']}』に入れ替えました`);
      onDone?.(true, newSkill);
    }));
  });
  skillSelectModal.style.display = 'flex';
}

export function openSkillRemoveModal(onDone = null, isCancellable = true) {
  if (!gameState.ownedSkills.length) {
    overlayHooks.showMessage('削除できる所持スキルがありません', true);
    onDone?.(null);
    return;
  }
  hideKwTooltip();
  closeSystemMenu();
  skillSelectTitle.innerText = '🗑️ スキルを1つ削除';
  skillSelectSub.innerText = '破棄するスキルを選択してください';
  skillSelectGrid.innerHTML = '';
  skillSelectSkip.style.display = isCancellable ? 'inline-block' : 'none';
  skillSelectSkip.innerText = 'キャンセル';
  gameState.skillSelectSkipHandler = () => {
    closeSkillSelectModal();
    onDone?.(null);
  };
  gameState.ownedSkills.forEach((sk, idx) => {
    skillSelectGrid.appendChild(createSkillCardElement(sk, `スロット ${idx + 1}`, () => {
      closeSkillSelectModal();
      gameState.ownedSkills.splice(idx, 1);
      overlayHooks.revertSkillOnLoss(sk);
      overlayHooks.showMessage(`スキル『${sk['スキル名']}』を削除しました`);
      onDone?.(sk);
    }));
  });
  skillSelectModal.style.display = 'flex';
}

skillSelectSkip.onclick = () => {
  playSelectSound();
  const fn = gameState.skillSelectSkipHandler;
  closeSkillSelectModal();
  fn?.();
};

export function createModalCardElement(card, selectable = false, onSelect = null, useEffectiveCost = false) {
  const rar = card['レアリティ'] || 'common';
  const isStatus = card['種類'] === '状態異常' || rar === 'status';
  const isUnplayable = Boolean(card.isUnplayable) || card['コスト'] === '-';
  const isAllEnergy = Boolean(card.isAllEnergy) || card['コスト'] === '全エナジー';
  const { themeColor, rarColor, symbol } = getCardThemeStyle(card);
  const baseCostVal = (isAllEnergy || isUnplayable) ? null : (card.baseCost !== undefined && card.baseCost !== null ? card.baseCost : (parseInt(card['コスト'], 10) || 0));
  const costLabel = isUnplayable ? '-' : isAllEnergy ? 'X' : String(useEffectiveCost ? getEffectiveCost(card) : baseCostVal);
  const el = document.createElement('div');
  el.className = `pile-card grid-card-bg rar-${rar}` + (selectable ? ' selectable' : '') + (isStatus ? ' is-status' : '');
  el.style.setProperty('--kind-color', themeColor);
  el.innerHTML = `
                ${buildCardDecoSvg(rar, themeColor, false)}
                <div class="pile-card-inner">
                    <div>
                        <div class="pile-card-top">
                            <span class="pile-card-rar" style="color:${rarColor}">${getRarityLabel(isStatus ? 'status' : rar)}</span>
                            <span class="pile-card-cost">${costLabel}</span>
                        </div>
                        <div class="pile-card-header-band">
                            <div class="pile-card-name">${card['カード名']}${card.temporary ? '<span class="temp-badge">(一時)</span>' : ''}</div>
                        </div>
                        <div class="pile-card-emblem">
                            ${buildRingEmblemSvg(rar, themeColor, false)}
                            <span style="position:relative;z-index:2;">${symbol}</span>
                        </div>
                    </div>
                    <div class="pile-card-eff"><div>${formatEffectHtml(card['効果'])}</div></div>
                </div>
            `;
  if (selectable && onSelect) {
    el.onclick = () => {
      playSelectSound();
      onSelect();
    };
  }
  return el;
}

const pileModal = $('pile-modal'), pileModalTitle = $('pile-modal-title'), pileModalSub = $('pile-modal-sub'), pileModalGrid = $('pile-modal-grid');

export function openPileModal(type) {
  playSelectSound();
  hideKwTooltip();
  closeSystemMenu();
  pileModalGrid.innerHTML = '';
  const isDraw = type === 'draw';
  const list = isDraw ? (gameState.isMapMode ? normalizeDeckEntries(gameState.persistentDeck).map((entry, idx) => createCardInstance(entry.cardId, idx + 1, entry)).sort((a, b) => a.id - b.id) : [...gameState.drawPile].sort((a, b) => a.id - b.id || (a.uid || '').localeCompare(b.uid || ''))) : [...gameState.discardPile].reverse();
  pileModalTitle.innerText = isDraw ? (gameState.isMapMode ? `📚 現在のデッキ一覧（全 ${gameState.persistentDeck.length}枚）` : `📚 山札の内容（残り ${gameState.drawPile.length}枚）`) : `🗑️ 捨て札の内容（${gameState.discardPile.length}枚）`;
  pileModalTitle.style.color = isDraw ? '#00ffff' : '#ff9ff3';
  pileModalSub.innerText = isDraw ? (gameState.isMapMode ? '※現在の所持デッキをカードNo順で表示しています' : '※ドロー順が分からないようカードNo順で表示しています（実際の山札はシャッフルされています）') : '※最近捨てられたカードから順に表示しています（山札が尽きるとシャッフルして山札に戻ります）';
  if (list.length === 0) {
    pileModalGrid.innerHTML = `<div class="pile-empty">${isDraw ? '山札にカードがありません' : '捨て札にカードがありません'}</div>`;
  } else {
    list.forEach(card => {
      pileModalGrid.appendChild(createModalCardElement(card, false));
    });
  }
  pileModal.style.display = 'flex';
}

$('deck-view-btn').onclick = () => openPileModal('draw');
$('discard-view-btn').onclick = () => openPileModal('discard');
$('pile-modal-close').onclick = () => {
  playSelectSound();
  hideKwTooltip();
  pileModal.style.display = 'none';
};
pileModal.onclick = e => {
  if (e.target === pileModal) {
    playSelectSound();
    hideKwTooltip();
    pileModal.style.display = 'none';
  }
};

const cardSelectModal = $('card-select-modal'), cardSelectTitle = $('card-select-title'), cardSelectSub = $('card-select-sub'), cardSelectGrid = $('card-select-grid');

export function closeCardSelectModal() {
  hideKwTooltip();
  $('card-select-cancel').style.display = '';
  cardSelectModal.style.display = 'none';
  cardSelectGrid.innerHTML = '';
  gameState.cardSelectCancelHandler = null;
}

export function createRewardCanvasCardElement(card, onSelect) {
  const { tex, themeColor, keywordRects } = overlayHooks.createCyberCardTexture(card, { useEffectiveCost: false });
  const canvasEl = tex.image;
  const wrapper = document.createElement('div');
  wrapper.className = 'reward-canvas-card';
  wrapper.style.setProperty('--card-glow', `${themeColor}aa`);
  wrapper.appendChild(canvasEl);
  wrapper.insertAdjacentHTML('beforeend', '<div class="neon-scan-flash"></div><div class="neon-burst-ring primary"></div><div class="neon-burst-ring secondary"></div>');
  const findKwAtPointer = e => {
    if (!keywordRects?.length) return null;
    const r = wrapper.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const cx = ((e.clientX - r.left) / r.width) * 400;
    const cy = ((e.clientY - r.top) / r.height) * 600;
    return keywordRects.find(k => cx >= k.x && cx <= k.x + k.w && cy >= k.y && cy <= k.y + k.h) || null;
  };
  const getKwAnchorScreenPos = kwRect => {
    const r = wrapper.getBoundingClientRect();
    return {
      x: r.left + ((kwRect.x + kwRect.w * 0.5) / 400) * r.width,
      y: r.top + (kwRect.y / 600) * r.height
    };
  };
  let activeHoverKw = null;
  let pressTimer = null;
  let pressStart = null;
  let triggeredLongPress = false;
  wrapper.addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') {
      const kw = findKwAtPointer(e);
      if (kw) {
        wrapper.style.cursor = 'help';
        if (activeHoverKw !== kw) {
          activeHoverKw = kw;
          const pos = getKwAnchorScreenPos(kw);
          showKwTooltipAt(kw.kw, pos.x, pos.y, 12);
        }
      } else {
        wrapper.style.cursor = 'pointer';
        if (activeHoverKw) {
          activeHoverKw = null;
          hideKwTooltip();
        }
      }
    } else if (e.pointerType === 'touch' && pressStart) {
      if (Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10) {
        clearTimeout(pressTimer);
        pressStart = null;
      }
    }
  });
  wrapper.addEventListener('pointerleave', e => {
    if (e.pointerType === 'mouse' && activeHoverKw) {
      activeHoverKw = null;
      hideKwTooltip();
    }
  });
  wrapper.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    const kw = findKwAtPointer(e);
    triggeredLongPress = false;
    if (!kw) return;
    clearTimeout(pressTimer);
    pressStart = { x: e.clientX, y: e.clientY };
    pressTimer = setTimeout(() => {
      triggeredLongPress = true;
      playSelectSound();
      const pos = getKwAnchorScreenPos(kw);
      showKwTooltipAt(kw.kw, pos.x, pos.y, 14);
      gameState.htmlKwPinned = true;
    }, 400);
  });
  wrapper.addEventListener('pointerup', e => {
    if (e.pointerType === 'touch') {
      clearTimeout(pressTimer);
      pressStart = null;
      if (triggeredLongPress) {
        triggeredLongPress = false;
        e.stopPropagation();
      }
    }
  });
  wrapper.addEventListener('pointercancel', () => {
    clearTimeout(pressTimer);
    pressStart = null;
    triggeredLongPress = false;
  });
  let rewardLocked = false;
  wrapper.onclick = () => {
    if (triggeredLongPress || rewardLocked) return;
    rewardLocked = true;
    playSelectSound();
    playAcquireNeonEffect(wrapper, card['レアリティ'] || 'common', themeColor, () => {
      onSelect?.();
    });
  };
  return wrapper;
}

export function openCardSelectModal({
  title,
  sub,
  items,
  onSelect,
  onCancel,
  isRewardMode = false,
  selectable = true,
  isCancellable = true
}) {
  hideKwTooltip();
  closeSystemMenu();
  // キャンセル不可の場合はキャンセルボタンを隠す（選択不能で詰まないよう、selectable=false 時は常に表示）
  $('card-select-cancel').style.display = (isCancellable || !selectable) ? '' : 'none';
  cardSelectTitle.innerText = title;
  cardSelectSub.innerText = sub;
  cardSelectGrid.innerHTML = '';
  cardSelectGrid.className = isRewardMode ? 'reward-choice-grid' : 'pile-grid';
  gameState.cardSelectCancelHandler = onCancel;
  items.forEach(({ cardData, ref }) => {
    const handleChoose = () => {
      const cb = onSelect;
      closeCardSelectModal();
      cb(ref, cardData);
    };
    cardSelectGrid.appendChild(isRewardMode ? createRewardCanvasCardElement(cardData, handleChoose) : createModalCardElement(cardData, selectable, handleChoose));
  });
  cardSelectModal.style.display = 'flex';
  cardSelectModal.scrollTop = 0;
}

$('card-select-cancel').onclick = () => {
  playSelectSound();
  const cancelCb = gameState.cardSelectCancelHandler;
  closeCardSelectModal();
  cancelCb?.();
};

export function openCardRewardSequence(remainingRewards, onAllDone, options = {}) {
  if (remainingRewards <= 0) {
    onAllDone?.();
    return;
  }
  const { tempRareBonus = undefined, advanceRate = true } = options;
  const choices = drawRandomCardChoices(3, 1, { tempRareBonus, advanceRate: false });
  let rateCommitted = false;
  const commitRateOnce = () => {
    if (rateCommitted || !advanceRate) return;
    rateCommitted = true;
    advanceRarityRate('card', choices, 'レアリティ');
  };
  const isDouble = hasSkill(57);
  openCardSelectModal({
    title: isDouble ? `🃏 カード報酬（残り${remainingRewards}回）` : '🃏 カード報酬 - デッキに1枚追加',
    sub: 'デッキに加えるカードを1枚選んでください（スキップ可）',
    items: choices.map((c, idx) => ({ cardData: c, ref: idx })),
    isRewardMode: true,
    onCancel: () => {
      commitRateOnce();
      openCardRewardSequence(remainingRewards - 1, onAllDone, options);
    },
    onSelect: (_, chosenCard) => {
      gameState.persistentDeck.push(createDeckEntry(chosenCard.id, false));
      commitRateOnce();
      openCardRewardSequence(remainingRewards - 1, onAllDone, options);
    }
  });
}

export function openDeckCardRemoveModal({
  title = '🧹 メモリリリース - デッキからカードを1枚削除',
  sub = 'デッキから永続的に削除するカードを1枚選んでください（スキップ可）',
  onRemoved = null,
  onCancel = null,
  isCancellable = true
} = {}) {
  if (!gameState.persistentDeck.length) {
    onCancel?.();
    return;
  }
  gameState.persistentDeck = normalizeDeckEntries(gameState.persistentDeck);
  const deckEntries = gameState.persistentDeck.map(entry => ({ uid: entry.uid, cardId: entry.cardId }));
  const deckItems = deckEntries.map(entry => ({
    cardData: parseCardAttributes(CARD_MASTER.find(c => c.id === entry.cardId) || CARD_MASTER[0]),
    ref: entry.uid
  })).sort((a, b) => a.cardData.id - b.cardData.id);
  // 規約R6：デッキが1枚以下の場合は削除不可（カード選択を無効化し警告を表示）
  const canRemove = gameState.persistentDeck.length > 1;
  let finished = false;
  const finishOnce = (removedCard = null) => {
    if (finished) return;
    finished = true;
    if (removedCard) {
      onRemoved?.(removedCard);
    } else {
      onCancel?.();
    }
  };
  openCardSelectModal({
    title,
    sub: canRemove ? sub : '⚠ デッキが1枚以下のため、カードを削除できません（規約R6）',
    items: deckItems,
    isRewardMode: false,
    selectable: canRemove,
    isCancellable,
    onCancel: () => finishOnce(null),
    onSelect: (targetUid, cardData) => {
      if (gameState.persistentDeck.length <= 1) return finishOnce(null);
      // Q1 インスタンスの uid で一意に特定して削除する
      const resolvedIdx = gameState.persistentDeck.findIndex(e => e.uid === targetUid);
      if (resolvedIdx !== -1) {
        gameState.persistentDeck.splice(resolvedIdx, 1);
        finishOnce(cardData);
      } else {
        finishOnce(null);
      }
    }
  });
}

export function executeRestRestore(onDone = null) {
  playSelectSound();
  const hasMastery = hasSkill(59);
  const ratio = hasMastery ? 0.5 : 0.3;
  const baseHeal = max(1, M.floor(gameState.maxHP * ratio));
  const actual = healHP(baseHeal, false);
  if (hasMastery) {
    flashSkillHUD(59);
    openCardRewardSequence(1, () => {
      overlayHooks.showMessage(`【レストアマスタリー】HP+${actual}回復＆カード報酬を獲得しました`);
      onDone?.();
    });
  } else {
    overlayHooks.showMessage(`休憩所でHPを${actual}回復しました`);
    onDone?.();
  }
}

const clearRewardModal = $('clear-reward-modal');
const clearRewardList = $('clear-reward-list');
const clearRewardBonusBox = $('clear-reward-bonus-box');
const clearRewardProceedBtn = $('clear-reward-proceed-btn');
let activeClearRewardItems = [];

export function closeClearRewardModal() {
  const pendingItems = activeClearRewardItems;
  activeClearRewardItems = [];
  pendingItems.forEach(item => {
    item?.commitRarityRate?.();
  });
  hideKwTooltip();
  if (clearRewardModal) clearRewardModal.style.display = 'none';
  if (clearRewardList) clearRewardList.innerHTML = '';
  gameState.clearRewardOnProceed = null;
}

export function openClearRewardHub({ rewards, bonusLogs = [], onProceed }) {
  hideKwTooltip();
  closeSystemMenu();
  activeClearRewardItems = Array.isArray(rewards) ? rewards : [];
  gameState.clearRewardOnProceed = onProceed;
  if (bonusLogs.length > 0) {
    clearRewardBonusBox.style.display = 'block';
    clearRewardBonusBox.innerHTML = bonusLogs.map(t => `<div>${t}</div>`).join('');
  } else {
    clearRewardBonusBox.style.display = 'none';
    clearRewardBonusBox.innerHTML = '';
  }
  const renderList = () => {
    clearRewardList.innerHTML = '';
    rewards.forEach(item => {
      const labelText = typeof item.getLabel === 'function' ? item.getLabel() : item.label;
      const descText = typeof item.getDesc === 'function' ? item.getDesc() : item.desc;
      const row = document.createElement('div');
      row.className = 'reward-list-item' + (item.claimed ? ' claimed' : '');
      row.style.setProperty('--rw-color', item.color || '#00d2d3');
      row.innerHTML = `
                        <div style="display:flex;align-items:center;gap:12px">
                            <span style="font-size:1.55rem;line-height:1">${item.icon}</span>
                            <div style="text-align:left">
                                <div style="font-weight:900;font-size:.96rem;color:${item.claimed ? '#94a3b8' : '#ffffff'}">${labelText}</div>
                                <div style="font-size:.8rem;color:#cbd5e1;margin-top:2px;line-height:1.38">${descText}</div>
                            </div>
                        </div>
                        <span class="reward-item-badge" style="color:${item.claimed ? '#64748b' : (item.color || '#00ffff')}">
                            ${item.claimed ? '✓ 受取済' : '選択する ▸'}
                        </span>
                    `;
      if (!item.claimed) {
        row.onclick = () => {
          if (item.claimed) return;
          playSelectSound();
          item.action(() => {
            item.claimed = true;
            renderList();
          });
        };
      }
      clearRewardList.appendChild(row);
    });
    const hasUnclaimed = rewards.some(r => !r.claimed);
    clearRewardProceedBtn.innerText = gameState.currentMapNodeId ? (hasUnclaimed ? '残りを取得せずマップへ戻る ➔' : 'マップへ戻る ➔') : (hasUnclaimed ? '残りを取得せず次へ進む ➔' : '次のステージへ進む ➔');
  };
  renderList();
  clearRewardModal.style.display = 'flex';
  return { refresh: renderList };
}

clearRewardProceedBtn.onclick = () => {
  playSelectSound();
  const fn = gameState.clearRewardOnProceed;
  closeClearRewardModal();
  fn?.();
};

export function openClearSkillDraftDirect(preRolledSkills, onChosen) {
  hideKwTooltip();
  closeSystemMenu();
  skillSelectTitle.innerText = '✨ ステージクリア報酬 - スキル報酬選択';
  skillSelectSub.innerText = 'スキル報酬選択から獲得するスキルを1つ選んでください（スキップでリストへ戻ります）';
  skillSelectGrid.innerHTML = '';
  skillSelectSkip.style.display = 'inline-block';
  skillSelectSkip.innerText = 'スキップ（リストへ戻る）';
  gameState.skillSelectSkipHandler = () => {
    closeSkillSelectModal();
  };
  preRolledSkills.forEach(sk => {
    skillSelectGrid.appendChild(createSkillCardElement(sk, '', chosen => {
      closeSkillSelectModal();
      overlayHooks.acquireSkill(chosen, (gained, got) => {
        if (gained) onChosen?.(got || chosen);
      });
    }, true));
  });
  skillSelectModal.style.display = 'flex';
}

export function handleEscapeOverlayClose() {
  closeSystemMenu();
  if (skillSelectModal.style.display === 'flex') {
    playSelectSound();
    const fn = gameState.skillSelectSkipHandler;
    closeSkillSelectModal();
    fn?.();
    return true;
  }
  if (cardSelectModal.style.display === 'flex') {
    playSelectSound();
    const cancelCb = gameState.cardSelectCancelHandler;
    closeCardSelectModal();
    cancelCb?.();
    return true;
  }
  if (pileModal.style.display === 'flex') {
    playSelectSound();
    hideKwTooltip();
    pileModal.style.display = 'none';
    return true;
  }
  return false;
}

export function updateEuclidCommState(isError = false, isGood = false) {
  const box = $('euclid-comm-box');
  const tag = $('euclid-status-tag');
  if (!box) return;
  box.classList.toggle('state-warn', Boolean(isError));
  box.classList.toggle('state-good', !isError && Boolean(isGood));
  if (tag) {
    tag.innerText = isError ? 'ALERT' : (isGood ? 'OPTIMAL' : 'ONLINE');
  }
}
