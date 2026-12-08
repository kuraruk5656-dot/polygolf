import * as THREE from 'three';
import {
  CARD_MASTER,
  SKILL_MASTER,
  KEYWORD_MASTER,
  STAGE_DATA,
  EUCLID_DIALOGUE_MASTER,
  getDifficultyConfig,
} from './masters.js';
import {
  loadProfileFromStorage,
  getProfileRankInfo,
} from './save-profile.js';
import {
  EuclidMeridianAvatar,
  EXPRESSIONS,
} from './euclid-avatar.js';
import {
  sRnd,
} from './prng.js';
import {
  playSE,
  playSound,
  playSelectSound,
  playHealSound,
  playDamageSound,
  playDestroySound,
  playRewardModalOpenSound,
} from './audio.js';
import {
  getSkillCount,
  getEffectiveMaxEnergy,
  getEffectiveMaxTurns,
  getEndTurnHandLimit,
  parseCardAttributes,
  createCardInstance,
  getEffectiveCost,
  getCurrentStageData,
} from './battle-rules.js';
import {
  MAX_HAND_IN_TURN,
  MAX_SKILLS,
  PHASE,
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
  onHudSync: () => {},
  canOverrideMulliganRule: null,
  getCardPool: () => CARD_MASTER.filter(c => c['種類'] !== '状態異常'),
  getSkillPool: () => SKILL_MASTER,
  createCyberCardTexture: null,
  getCardDimensions: () => ({ width: 4.32, height: 6.48, depth: 0.18 }),
  getUiCamera: () => null,
  spawnHpHealParticles: null,
  spawnEnergyGainParticles: null,
  spawnRewardCardToDeckOrb: null,
  onEncounter: () => {},
};

let hudSyncDepth = 0;
function notifyHudSync(channel) {
  if (hudSyncDepth > 0) return;
  hudSyncDepth++;
  try {
    overlayHooks.onHudSync?.(channel);
  } finally {
    hudSyncDepth--;
  }
}

export function bindUiOverlayHooks(hooks) {
  Object.assign(overlayHooks, hooks);
}

export function getRarityLabel(rar) {
  const r = (rar || 'common').toLowerCase();
  if (r === 'strange') return 'UNCOMMON';
  if (r === 'status') return 'STATUS';
  return r.toUpperCase();
}

export function isBattleTurnOvertime() {
  if (gameState.isTutorialMode || gameState.isMapMode || gameState.currentPhase === PHASE.CLEARED) return false;
  const stageData = overlayHooks.getCurrentStageData?.();
  if (!stageData || stageData.maxTurns === undefined || stageData.maxTurns === null) return false;
  const effectiveMax = getEffectiveMaxTurns(stageData.maxTurns);
  return Number.isFinite(effectiveMax) && gameState.currentTurn > effectiveMax;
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
  const isOvertime = gameState.currentTurn > effectiveMax;
  if (turnDispEl) turnDispEl.classList.toggle('turn-overtime', isOvertime);
  const commBox = $('euclid-comm-box');
  if (isOvertime && commBox && commBox.classList.contains('layout-battle') && commBox.style.display !== 'none') {
    applyEuclidBoxExpression('FEAR');
  }
}

let creditCountAnimId = null;

function stopCreditCountAnim() {
  if (creditCountAnimId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(creditCountAnimId);
  }
  creditCountAnimId = null;
}

export function updateCreditsUI() {
  stopCreditCountAnim();
  notifyHudSync('credits');
  const disp = gameState.playerCredits;
  const el = $('credit-count');
  if (el) el.innerText = disp;
  const walletEl = $('shop-wallet-credits');
  if (walletEl) walletEl.innerText = disp;
}

/**
 * クレジット数値をカウントアップアニメーションで表示更新する
 * @param {number} fromVal
 * @param {number} toVal
 * @param {number} [durationMs=1000]
 */
export function animateCreditsCountUp(fromVal, toVal, durationMs = 1000) {
  stopCreditCountAnim();
  notifyHudSync('credits');
  const walletEl = $('shop-wallet-credits');
  if (walletEl) walletEl.innerText = toVal;
  const el = $('credit-count');
  if (!el || typeof requestAnimationFrame !== 'function' || durationMs <= 0 || fromVal === toVal) {
    if (el) el.innerText = toVal;
    return;
  }
  const startTime = performance.now();
  const tick = (now) => {
    const p = min(1, (now - startTime) / durationMs);
    const eased = 1 - M.pow(1 - p, 2.2);
    el.innerText = round(fromVal + (toVal - fromVal) * eased);
    if (p < 1) {
      creditCountAnimId = requestAnimationFrame(tick);
    } else {
      el.innerText = toVal;
      creditCountAnimId = null;
    }
  };
  el.innerText = fromVal;
  creditCountAnimId = requestAnimationFrame(tick);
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
      else if (sk.id === 5) dispName += (gameState.usedTranslateThisTurn || gameState.usedRotateThisTurn || gameState.usedReflectThisTurn) ? ' (済)' : ' (1/1)';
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
          playSE('normal_10');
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
  playSE('normal_10');
  setDisp('toast-notice', 'none');
  if (gameState.toastCallback) {
    const cb = gameState.toastCallback;
    gameState.toastCallback = null;
    cb();
  }
};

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
  const boost = getSkillCount(12);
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

export const canUndoNow = () => gameState.totalUndoCount > 0 && gameState.undoStack.length > 0;
export const updateUndoUI = () => {
  notifyHudSync('undo');
  const btn = $('undo-btn'),
  badge = $('undo-badge');
  if (!btn || !badge) return;
  badge.innerText = `${gameState.totalUndoCount}回`;
  btn.disabled = !canUndoNow();
};

export function canExecuteMulligan() {
  if (gameState.isTutorialMode) return false;
  if ([PHASE.DISCARD, PHASE.ANIMATING, PHASE.CLEARED, PHASE.TITLE].includes(gameState.currentPhase)) return false;
  if (overlayHooks.canOverrideMulliganRule?.()) return gameState.totalMulliganCount > 0;
  const turnNum = gameState.currentTurn;
  return gameState.totalMulliganCount > 0 && turnNum === 1 && !gameState.hasUsedUndoInStage && !gameState.hasUsedCardInStage;
}

export const updateMulliganUI = () => {
  notifyHudSync('mulligan');
  const btn = $('mulligan-btn'),
  badge = $('mulligan-badge');
  if (!btn || !badge) return;
  badge.innerText = `${gameState.totalMulliganCount}回`;
  btn.disabled = !canExecuteMulligan();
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
  notifyHudSync('energy');
  const isInf = gameState.isTutorialMode;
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
    notifyHudSync('dropRate');
    return gameState.skillRareDropRate;
  }
  if (type === 'card') {
    gameState.cardRareDropRate = getNextRareDropRate(gameState.cardRareDropRate || 0, choices, rarKey);
    notifyHudSync('dropRate');
    return gameState.cardRareDropRate;
  }
  return null;
}

export function drawRandomSkillChoices(count = 3, maxRare = 1, options = {}) {
  const sourcePool = overlayHooks.getSkillPool().filter(s => !getSkillCount(s.id));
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
  const skillPool = overlayHooks.getSkillPool().filter(s => !getSkillCount(s.id));
  return {
    cards: pickWithMaxRare(cardPool, 8, 1).map(c => parseCardAttributes(c)),
    skills: pickWithMaxRare(skillPool, 8, 1)
  };
}

const menuToggleBtn = $('menu-toggle-btn'), systemMenuDropdown = $('system-menu-dropdown');
export function closeSystemMenu() {
  systemMenuDropdown?.classList.remove('open');
  menuToggleBtn?.classList.remove('open');
  menuToggleBtn?.setAttribute('aria-expanded', 'false');
}

export function closeAllOverlays() {
  dismissCenterAcquireOverlays();
  hideKwTooltip();
  closeSystemMenu();
  closeClearRewardModal();
  closeCardSelectModal();
  closeSkillSelectModal();
  setDisp('pile-modal', 'none');
  setDisp('confirm-quit-modal', 'none');
  setDisp('confirm-retire-modal', 'none');
  setDisp('confirm-retry-modal', 'none');
  setDisp('title-single-modal', 'none');
  setDisp('system-screen', 'none');
  setDisp('confirm-reset-modal', 'none');
  setDisp('confirm-home-title-modal', 'none');
  setDisp('result-analytics-modal', 'none');
}

if (menuToggleBtn && systemMenuDropdown) {
  menuToggleBtn.addEventListener('pointerdown', e => {
    e.stopPropagation();
  });
  menuToggleBtn.addEventListener('click', e => {
    e.stopPropagation();
    playSE('normal_10');
    const willOpen = !systemMenuDropdown.classList.contains('open');
    if (willOpen) {
      const suspendBtn = $('btn-sys-suspend');
      if (suspendBtn) {
        suspendBtn.style.display = gameState.isTutorialMode ? 'none' : 'flex';
      }
      const retireBtn = $('btn-sys-retire');
      if (retireBtn) {
        retireBtn.textContent = gameState.isTutorialMode ? 'タイトルに戻る' : '🏳️ リタイアしてホームに戻る';
      }
      const retryBtn = $('btn-sys-retry');
      if (retryBtn) {
        const canShowRetry = !gameState.isMapMode;
        retryBtn.style.display = canShowRetry ? 'flex' : 'none';
        if (gameState.isTutorialMode) {
          retryBtn.textContent = '🔄 リトライ';
        } else {
          const rc = Number(gameState.retryCount) || 0;
          retryBtn.textContent = rc >= 4 ? '🔄 リトライ（XP報酬 0）' : '🔄 リトライ（XP -30%）';
        }
      }
      systemMenuDropdown.classList.add('open');
      menuToggleBtn.classList.add('open');
      menuToggleBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeSystemMenu();
    }
  });
}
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

let activePinnedTipEl = null;

function showGenericDataTip(el, preferBelow = false) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  kwTitleEl.innerText = el.dataset.tipTitle || '';
  kwDescEl.innerText = el.dataset.tipDesc || '';
  positionKwTooltip(
    r.left + r.width / 2,
    preferBelow ? r.bottom : r.top,
    preferBelow ? { offsetY: 10, preferBelow: true } : { offsetY: 10, preferBelow: false }
  );
}

document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  const badge = e.target.closest('.kw-badge[data-kw]');
  if (badge) {
    const r = badge.getBoundingClientRect();
    showKwTooltipAt(badge.dataset.kw, r.left + r.width / 2, r.top, 10);
    return;
  }
  const tipEl = e.target.closest('[data-tip-title]');
  if (tipEl && tipEl.dataset.tipDesc) {
    const preferBelow = Boolean(tipEl.closest('#header') || tipEl.closest('#hard-rules-hud') || tipEl.closest('#boss-hud') || tipEl.closest('#map-boss-rule-badges'));
    showGenericDataTip(tipEl, preferBelow);
  }
});
document.addEventListener('pointerout', e => {
  if (e.pointerType !== 'mouse') return;
  const badge = e.target.closest('.kw-badge[data-kw]');
  if (badge && !badge.contains(e.relatedTarget)) {
    hideKwTooltip();
    return;
  }
  const tipEl = e.target.closest('[data-tip-title]');
  if (tipEl && !tipEl.contains(e.relatedTarget) && !gameState.active3dKw && !gameState.htmlKwPinned) {
    hideKwTooltip();
  }
});
document.addEventListener('focusin', e => {
  const tipEl = e.target.closest('.boss-rule-chip[data-tip-title], [data-tip-title][tabindex]');
  if (tipEl && tipEl.dataset.tipDesc) {
    const preferBelow = Boolean(tipEl.closest('#header') || tipEl.closest('#hard-rules-hud') || tipEl.closest('#boss-hud') || tipEl.closest('#map-boss-rule-badges'));
    showGenericDataTip(tipEl, preferBelow);
  }
});
document.addEventListener('focusout', e => {
  const tipEl = e.target.closest('.boss-rule-chip[data-tip-title], [data-tip-title][tabindex]');
  if (tipEl && !tipEl.contains(e.relatedTarget) && !gameState.active3dKw && !gameState.htmlKwPinned) {
    hideKwTooltip();
  }
});
document.addEventListener('click', e => {
  const chip = e.target.closest('.boss-rule-chip[data-tip-title]');
  if (chip && chip.dataset.tipDesc) {
    e.stopPropagation();
    if (activePinnedTipEl === chip && kwTooltipEl.style.display === 'block') {
      activePinnedTipEl = null;
      hideKwTooltip();
      return;
    }
    playSE('normal_10');
    activePinnedTipEl = chip;
    const preferBelow = Boolean(chip.closest('#header') || chip.closest('#hard-rules-hud') || chip.closest('#boss-hud') || chip.closest('#map-boss-rule-badges'));
    showGenericDataTip(chip, preferBelow);
    gameState.htmlKwPinned = true;
    return;
  }
  if (!e.target.closest('[data-tip-title], .kw-badge[data-kw], #kw-tooltip')) {
    activePinnedTipEl = null;
    if (gameState.htmlKwPinned) hideKwTooltip();
  }
});
document.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  const badge = e.target.closest('.kw-badge[data-kw]');
  if (!badge) {
    if (!e.target.closest('.boss-rule-chip[data-tip-title], #kw-tooltip') && gameState.htmlKwPinned) {
      activePinnedTipEl = null;
      hideKwTooltip();
    }
    return;
  }
  clearTimeout(gameState.kwLongPressTimer);
  gameState.htmlPressStart = { x: e.clientX, y: e.clientY };
  gameState.kwLongPressTimer = setTimeout(() => {
    playSE('normal_10');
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
  playAcquireAnim = false,
  orbFlyTargetEl = null,
  orbFlySkillId = null,
}) {
  const rarColor = rarity === 'rare' ? '#f1c40f' : rarity === 'strange' ? '#c084fc' : '#74b9ff';
  const el = document.createElement('div');
  el.className = `skill-card grid-card-bg rar-${rarity}`;
  el.style.setProperty('--card-glow', `${rarColor}aa`);
  el.style.setProperty('--burst-color', rarColor);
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
    if (locked || (playAcquireAnim && isSkillOrbFlying)) return;
    playSE('normal_10');
    if (playAcquireAnim) {
      locked = true;
      isSkillOrbFlying = true;
      skillSelectGrid.classList?.add('is-orb-locked');
      if (skillSelectSkip) skillSelectSkip.disabled = true;
      el.classList?.add('reward-card-to-orb');
      triggerSkillAcquireOrb(
        el,
        { id: orbFlySkillId, 'レアリティ': rarity },
        () => {
          isSkillOrbFlying = false;
          onClick?.();
        },
        { targetEl: orbFlyTargetEl }
      );
    } else {
      onClick?.();
    }
  };
  return el;
}

export function createSkillCardElement(skill, badgeText, onClick, playAcquireAnim = false, options = {}) {
  return createChoiceCardElement({
    rarity: skill['レアリティ'] || 'common',
    badgeText,
    icon: '✦',
    title: skill['スキル名'],
    descHtml: formatEffectHtml(skill['スキル効果']),
    onClick: () => onClick(skill),
    playAcquireAnim,
    orbFlyTargetEl: options.targetEl || null,
    orbFlySkillId: skill?.id ?? null,
  });
}

const skillSelectModal = $('skill-select-modal'), skillSelectTitle = $('skill-select-title'), skillSelectSub = $('skill-select-sub'), skillSelectGrid = $('skill-select-grid'), skillSelectSkip = $('skill-select-skip');
let isSkillOrbFlying = false;

export function getSkillTargetBadgeEl(skillId = null) {
  const hud = $('skill-hud');
  if (!hud || typeof hud.querySelector !== 'function') return hud || null;
  if (skillId !== null && skillId !== undefined) {
    const existing = hud.querySelector(`.skill-slot-pill[data-skill-id="${skillId}"]`);
    if (existing) return existing;
  }
  const emptyPill = hud.querySelector('.skill-slot-pill.empty');
  if (emptyPill) return emptyPill;
  return hud;
}

export function triggerSkillAcquireOrb(sourceEl, skill, onArrive = null, options = {}) {
  const rar = skill?.['レアリティ'] || 'common';
  const rarColor = rar === 'rare' ? '#f1c40f' : rar === 'strange' ? '#c084fc' : '#74b9ff';
  const targetEl = options.targetEl || getSkillTargetBadgeEl(skill?.id ?? null);
  if (overlayHooks.spawnRewardCardToDeckOrb) {
    overlayHooks.spawnRewardCardToDeckOrb({
      sourceEl,
      targetEl,
      themeColor: rarColor,
      playSfx: false,
      flashClass: 'skill-trigger-flash',
      onArrive,
    });
  } else {
    onArrive?.();
  }
}

export function triggerCardAcquireOrb(sourceEl, card, onArrive = null, options = {}) {
  const { themeColor } = getCardThemeStyle(card || {});
  const targetEl = options.targetEl || $('deck-view-btn');
  if (overlayHooks.spawnRewardCardToDeckOrb) {
    overlayHooks.spawnRewardCardToDeckOrb({
      sourceEl,
      targetEl,
      themeColor: themeColor || '#38bdf8',
      playSfx: Boolean(options.playSfx),
      flashClass: 'deck-draw-flash',
      onArrive,
    });
  } else {
    onArrive?.();
  }
}

export function closeSkillSelectModal() {
  hideKwTooltip();
  isSkillOrbFlying = false;
  skillSelectGrid?.classList?.remove('is-orb-locked');
  if (skillSelectSkip) skillSelectSkip.disabled = false;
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
  if (choices.length > 0) {
    overlayHooks.onEncounter?.({ skillIds: choices.map(s => s.id) });
  }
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
      overlayHooks.showMessage(`スキル『${oldSk['スキル名']}』を『${newSkill['スキル名']}』に入れ替えました`);
      playCenterDestroySkillEffect(oldSk, {
        title: '🗑️ スキル破棄',
        holdMs: 280,
        durationMs: 650,
        onDone: () => {
          void playCenterAcquireSkillEffect(newSkill, {
            title: '✨ スキル獲得',
            holdMs: 620,
            onDone: () => {
              flashSkillHUD(newSkill.id);
              onDone?.(true, newSkill);
            },
          });
        },
      });
    }, false));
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
      playCenterDestroySkillEffect(sk, {
        onDone: () => onDone?.(sk),
      });
    }));
  });
  skillSelectModal.style.display = 'flex';
}

skillSelectSkip.onclick = () => {
  if (isSkillOrbFlying) return;
  playSE('normal_10');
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
      playSE('normal_10');
      onSelect();
    };
  }
  return el;
}

const pileModal = $('pile-modal'), pileModalTitle = $('pile-modal-title'), pileModalSub = $('pile-modal-sub'), pileModalGrid = $('pile-modal-grid');

export function openPileModal(type) {
  playSE('normal_10');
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
  playSE('normal_10');
  hideKwTooltip();
  pileModal.style.display = 'none';
};
pileModal.onclick = e => {
  if (e.target === pileModal) {
    playSE('normal_10');
    hideKwTooltip();
    pileModal.style.display = 'none';
  }
};

const cardSelectModal = $('card-select-modal'), cardSelectTitle = $('card-select-title'), cardSelectSub = $('card-select-sub'), cardSelectGrid = $('card-select-grid');
let isRewardCardOrbFlying = false;

export function closeCardSelectModal() {
  hideKwTooltip();
  isRewardCardOrbFlying = false;
  cardSelectGrid.classList?.remove('is-orb-locked');
  const cancelBtn = $('card-select-cancel');
  if (cancelBtn) {
    cancelBtn.style.display = '';
    cancelBtn.disabled = false;
  }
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
      playSE('normal_10');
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
  wrapper.onclick = () => {
    if (triggeredLongPress || isRewardCardOrbFlying) return;
    isRewardCardOrbFlying = true;
    cardSelectGrid.classList?.add('is-orb-locked');
    const cancelBtn = $('card-select-cancel');
    if (cancelBtn) cancelBtn.disabled = true;
    wrapper.classList?.add('reward-card-to-orb');
    if (overlayHooks.spawnRewardCardToDeckOrb) {
      overlayHooks.spawnRewardCardToDeckOrb({
        sourceEl: wrapper,
        themeColor,
        onArrive: () => {
          onSelect?.();
        },
      });
    } else {
      playSound();
      onSelect?.();
    }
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
  if (isRewardMode && Array.isArray(items) && items.length > 0) {
    overlayHooks.onEncounter?.({ cardIds: items.map(it => it.cardData?.id).filter(id => id !== undefined && id !== null) });
  }
  cardSelectModal.style.display = 'flex';
  cardSelectModal.scrollTop = 0;
}

$('card-select-cancel').onclick = () => {
  if (isRewardCardOrbFlying) return;
  playSE('normal_10');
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
  const isDouble = getSkillCount(57);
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
      updateDeckUI();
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
        playCenterDestroyCardEffect(cardData, {
          onDone: () => finishOnce(cardData),
        });
      } else {
        finishOnce(null);
      }
    }
  });
}

export function executeRestRestore(onDone = null) {
  playSE('normal_10');
  const hasMastery = getSkillCount(59);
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

const REWARD_VECTOR_SVGS = {
  heal: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 21s-6.8-4.35-9.2-8.4C.9 9.4 2.2 5.2 5.9 4.3A5.2 5.2 0 0 1 12 6.7a5.2 5.2 0 0 1 6.1-2.4c3.7.9 5 5.1 3.1 8.3C18.8 16.65 12 21 12 21Z"/>
      <path d="M12 9.5v5M9.5 12h5"/>
    </svg>
  `,
  credit: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="9"/>
      <path d="M14.5 9a3.5 3.5 0 0 0-5 0c-1 1-.5 2.5 1.5 3s2.5 2 1.5 3a3.5 3.5 0 0 1-5 0"/>
      <line x1="12" y1="6" x2="12" y2="18"/>
    </svg>
  `,
  skill: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2.5l2.35 6.15L20.5 11l-6.15 2.35L12 19.5l-2.35-6.15L3.5 11l6.15-2.35L12 2.5Z"/>
      <path d="M19 3v3M17.5 4.5h3"/>
      <path d="M5 17.5v2.5M3.75 18.75h2.5"/>
    </svg>
  `,
  card: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="7" y="4" width="12" height="16" rx="2"/>
      <path d="M7 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-1"/>
      <path d="M13 9.5l1.5 2.5-1.5 2.5-1.5-2.5 1.5-2.5Z"/>
    </svg>
  `,
  remove: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 6h18"/>
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/>
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
      <path d="M10 11v6M14 11v6"/>
    </svg>
  `,
  reload: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 12a9 9 0 1 1-2.64-6.36"/>
      <polyline points="21 3 21 9 15 9"/>
    </svg>
  `,
};

const REWARD_EMOJI_TO_KEY = {
  '❤️': 'heal',
  '🪙': 'credit',
  '✨': 'skill',
  '🃏': 'card',
  '🧹': 'remove',
  '🔀': 'reload',
};

function renderRewardVectorIcon(iconOrType) {
  const key = REWARD_VECTOR_SVGS[iconOrType] ? iconOrType : REWARD_EMOJI_TO_KEY[iconOrType];
  if (key && REWARD_VECTOR_SVGS[key]) {
    return REWARD_VECTOR_SVGS[key];
  }
  return `<span>${iconOrType || ''}</span>`;
}

function formatRewardBonusLogHtml(text) {
  const raw = String(text ?? '');
  if (raw.startsWith('🔀')) {
    const rest = raw.replace(/^🔀\s*/, '');
    return `<div class="reward-bonus-line"><span class="reward-bonus-icon" aria-hidden="true">${REWARD_VECTOR_SVGS.reload}</span><span>${rest}</span></div>`;
  }
  return `<div>${raw}</div>`;
}

export function closeClearRewardModal() {
  const pendingItems = activeClearRewardItems;
  activeClearRewardItems = [];
  pendingItems.forEach(item => {
    item?.commitRarityRate?.();
  });
  hideKwTooltip();
  if (clearRewardModal) {
    clearRewardModal.classList?.remove('is-open');
    clearRewardModal.style.display = 'none';
  }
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
    clearRewardBonusBox.innerHTML = bonusLogs.map(formatRewardBonusLogHtml).join('');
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
                            <span class="reward-vector-icon" aria-hidden="true">${renderRewardVectorIcon(item.iconType || item.icon)}</span>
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
          playSE('normal_10');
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
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => clearRewardModal.classList?.add('is-open'));
  } else {
    clearRewardModal.classList?.add('is-open');
  }
  playRewardModalOpenSound();
  return { refresh: renderList };
}

clearRewardProceedBtn.onclick = () => {
  playSE('normal_10');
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
  if (preRolledSkills.length > 0) {
    overlayHooks.onEncounter?.({ skillIds: preRolledSkills.map(s => s.id) });
  }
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
  if (systemMenuDropdown?.classList.contains('open')) {
    playSE('normal_10');
    closeSystemMenu();
    return true;
  }
  closeSystemMenu();
  const confirmRetryEl = $('confirm-retry-modal');
  if (confirmRetryEl && confirmRetryEl.style.display === 'flex') {
    playSE('normal_10');
    confirmRetryEl.style.display = 'none';
    return true;
  }
  const confirmRetireEl = $('confirm-retire-modal');
  if (confirmRetireEl && confirmRetireEl.style.display === 'flex') {
    playSE('normal_10');
    confirmRetireEl.style.display = 'none';
    return true;
  }
  const confirmHomeTitleEl = $('confirm-home-title-modal');
  if (confirmHomeTitleEl && confirmHomeTitleEl.style.display === 'flex') {
    playSE('normal_10');
    confirmHomeTitleEl.style.display = 'none';
    return true;
  }
  const confirmResetEl = $('confirm-reset-modal');
  if (confirmResetEl && confirmResetEl.style.display === 'flex') {
    playSE('normal_10');
    confirmResetEl.style.display = 'none';
    return true;
  }
  const sysScreenEl = $('system-screen');
  if (sysScreenEl && sysScreenEl.style.display === 'flex') {
    playSE('normal_10');
    sysScreenEl.style.display = 'none';
    return true;
  }
  const singleModalEl = $('title-single-modal');
  if (singleModalEl && singleModalEl.style.display === 'flex') {
    playSE('normal_10');
    singleModalEl.style.display = 'none';
    return true;
  }
  if (skillSelectModal.style.display === 'flex') {
    if (isSkillOrbFlying) return true;
    playSE('normal_10');
    const fn = gameState.skillSelectSkipHandler;
    closeSkillSelectModal();
    fn?.();
    return true;
  }
  if (cardSelectModal.style.display === 'flex') {
    if (isRewardCardOrbFlying) return true;
    playSE('normal_10');
    const cancelCb = gameState.cardSelectCancelHandler;
    closeCardSelectModal();
    cancelCb?.();
    return true;
  }
  if (pileModal.style.display === 'flex') {
    playSE('normal_10');
    hideKwTooltip();
    pileModal.style.display = 'none';
    return true;
  }
  return false;
}

let euclidAvatarInstance = null;
let euclidAvatarLiteMode = false;
let euclidAnimRafId = null;
let euclidLastFrameTime = 0;
let euclidResizeBound = false;
let euclidTypewriterTimer = null;
let euclidHideTimer = null;
let euclidFadeTimer = null;
let euclidMetaGhostBound = false;

function ensureEuclidMetaGhostBehavior() {
  if (euclidMetaGhostBound || typeof document === 'undefined') return;
  const box = $('euclid-comm-box');
  if (!box) return;
  euclidMetaGhostBound = true;

  box.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch') return;
    if (box.classList.contains('layout-meta') && box.classList.contains('is-visible')) {
      box.classList.add('is-meta-ghost');
    }
  });

  document.addEventListener('pointermove', (e) => {
    if (!box.classList.contains('is-meta-ghost')) return;
    if (!box.classList.contains('layout-meta') || !box.classList.contains('is-visible') || box.style.display === 'none') {
      box.classList.remove('is-meta-ghost');
      return;
    }
    const r = box.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) {
      box.classList.remove('is-meta-ghost');
    }
  }, { passive: true });
}

function clearEuclidTimers() {
  if (euclidTypewriterTimer !== null) {
    clearInterval(euclidTypewriterTimer);
    euclidTypewriterTimer = null;
  }
  if (euclidHideTimer !== null) {
    clearTimeout(euclidHideTimer);
    euclidHideTimer = null;
  }
  if (euclidFadeTimer !== null) {
    clearTimeout(euclidFadeTimer);
    euclidFadeTimer = null;
  }
}

function stopEuclidAvatarLoop() {
  if (euclidAnimRafId !== null) {
    cancelAnimationFrame(euclidAnimRafId);
    euclidAnimRafId = null;
  }
}

function ensureEuclidAvatarInstance() {
  const canvas = $('euclid-avatar-canvas');
  if (!canvas) return null;
  if (!euclidAvatarInstance) {
    euclidAvatarInstance = new EuclidMeridianAvatar(canvas, 84, 'NORMAL');
  }
  if (!euclidResizeBound) {
    euclidResizeBound = true;
    window.addEventListener('resize', () => {
      euclidAvatarInstance?.resize();
    });
  }
  return euclidAvatarInstance;
}

function startEuclidAvatarLoop() {
  const avatar = ensureEuclidAvatarInstance();
  if (!avatar || euclidAnimRafId !== null) return;
  euclidLastFrameTime = performance.now();
  const tick = (now) => {
    const box = $('euclid-comm-box');
    if (!box || box.style.display === 'none' || !box.style.display) {
      euclidAnimRafId = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - euclidLastFrameTime) / 1000));
    euclidLastFrameTime = now;
    avatar.update(dt, now / 1000);
    avatar.render(now / 1000, euclidAvatarLiteMode);
    euclidAnimRafId = requestAnimationFrame(tick);
  };
  euclidAnimRafId = requestAnimationFrame(tick);
}

function applyEuclidBoxExpression(exprKey = 'NORMAL', { isError = false, isGood = false, statusTag = '' } = {}) {
  const box = $('euclid-comm-box');
  const tag = $('euclid-status-tag');
  const avatar = ensureEuclidAvatarInstance();

  let resolvedExpr = EXPRESSIONS[exprKey] ? exprKey : 'NORMAL';
  if (resolvedExpr === 'NORMAL') {
    if (isError) resolvedExpr = 'ALERT';
    else if (isGood) resolvedExpr = 'JOY';
  }

  const stateClassMap = {
    NORMAL: 'state-normal',
    JOY: 'state-good',
    SADNESS: 'state-sad',
    ALERT: 'state-warn',
    FEAR: 'state-fear',
  };
  const defaultTagMap = {
    NORMAL: 'ONLINE',
    JOY: 'OPTIMAL',
    SADNESS: 'STANDBY',
    ALERT: 'ALERT',
    FEAR: 'CRITICAL',
  };

  if (box) {
    box.classList.remove('state-normal', 'state-good', 'state-sad', 'state-warn', 'state-fear');
    box.classList.add(stateClassMap[resolvedExpr] || 'state-normal');
  }
  if (tag) {
    tag.textContent = statusTag || defaultTagMap[resolvedExpr] || 'ONLINE';
  }
  if (avatar) {
    avatar.setExpression(resolvedExpr);
    avatar.triggerFlash();
  }
}

function scheduleEuclidAutoHide(durationMs) {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return;
  euclidHideTimer = setTimeout(() => {
    const box = $('euclid-comm-box');
    if (!box) return;
    box.classList.remove('is-visible', 'is-meta-ghost');
    box.classList.add('is-fading-out');
    euclidFadeTimer = setTimeout(() => {
      box.style.display = 'none';
      box.classList.remove('is-fading-out', 'is-meta-ghost');
      stopEuclidAvatarLoop();
    }, 280);
  }, durationMs);
}

function renderEuclidMessageInternal(text, options = {}) {
  const box = $('euclid-comm-box');
  if (!box) return;
  const textTarget = $('message') || $('euclid-comm-text');
  if (!textTarget) return;
  ensureEuclidMetaGhostBehavior();

  const {
    expression = 'NORMAL',
    isError = false,
    isGood = false,
    statusTag = '',
    typewriter = true,
    charIntervalMs = 22,
    duration = 0,
    layout = 'meta',
  } = options;

  clearEuclidTimers();

  box.classList.remove('layout-battle', 'layout-meta', 'is-fading-out', 'is-meta-ghost');
  box.classList.add(layout === 'battle' ? 'layout-battle' : 'layout-meta');
  box.style.display = 'flex';
  void box.offsetWidth;
  box.classList.add('is-visible');

  const forceFear = layout === 'battle' && gameState.currentPhase !== PHASE.CLEARED && isBattleTurnOvertime();
  startEuclidAvatarLoop();
  applyEuclidBoxExpression(forceFear ? 'FEAR' : expression, {
    isError: forceFear ? false : isError,
    isGood: forceFear ? false : isGood,
    statusTag,
  });

  textTarget.classList.toggle('error-msg', Boolean(isError) && !forceFear);
  textTarget.style.display = '';

  const str = String(text ?? '');
  const durationMs = Number(duration) || 0;

  if (!typewriter || str.length === 0) {
    textTarget.textContent = str;
    if (durationMs > 0) scheduleEuclidAutoHide(durationMs);
    return;
  }

  const chars = Array.from(str);
  let idx = 0;
  textTarget.textContent = '';
  euclidTypewriterTimer = setInterval(() => {
    idx += 1;
    textTarget.textContent = chars.slice(0, idx).join('');
    if (idx >= chars.length) {
      clearInterval(euclidTypewriterTimer);
      euclidTypewriterTimer = null;
      if (durationMs > 0) scheduleEuclidAutoHide(durationMs);
    }
  }, max(10, Number(charIntervalMs) || 22));
}

/**
 * マスターデータ連動のユークリッド通信ウィンドウ表示関数
 * 既存呼び出し `(sceneKey, templateData, options)` と
 * 仕様シグネチャ `(sceneKey, emotionKey, templateData, options)` の両方に対応。
 * @param {string} sceneKey EUCLID_DIALOGUE_MASTER のシーンキー
 * @param {string|Record<string, unknown>} [emotionOrData] 感情キー（'NORMAL'|'JOY'|'SADNESS'|'ALERT'|'FEAR'）またはプレースホルダ置換用の値
 * @param {Record<string, unknown>} [dataOrOptions] プレースホルダ置換用の値、またはオプション
 * @param {{ duration?: number, typewriter?: boolean, layout?: 'meta'|'battle', expression?: string, statusTag?: string, isError?: boolean, isGood?: boolean }} [maybeOptions]
 */
export function showEuclidMessage(sceneKey, emotionOrData = {}, dataOrOptions = {}, maybeOptions = {}) {
  let explicitEmotion = '';
  let templateData = {};
  let options = {};
  if (typeof emotionOrData === 'string') {
    explicitEmotion = emotionOrData;
    templateData = dataOrOptions && typeof dataOrOptions === 'object' ? dataOrOptions : {};
    options = maybeOptions && typeof maybeOptions === 'object' ? maybeOptions : {};
  } else {
    templateData = emotionOrData && typeof emotionOrData === 'object' ? emotionOrData : {};
    options = dataOrOptions && typeof dataOrOptions === 'object' ? dataOrOptions : {};
  }

  const pool = EUCLID_DIALOGUE_MASTER?.[sceneKey];
  if (!Array.isArray(pool) || pool.length === 0) {
    console.warn(`[EuclidComm] 未定義のシーンキーです: ${sceneKey}`);
    return;
  }

  const picked = pool[M.floor(M.random() * pool.length)];
  const rawText = typeof picked === 'string' ? picked : String(picked?.text ?? '');
  const pickedExpr = typeof picked === 'object' && picked !== null ? picked.expression : 'NORMAL';

  const profile = loadProfileFromStorage();
  const rankInfo = getProfileRankInfo(profile);
  const mergedData = {
    playerName: profile?.playerName || 'エージェント',
    rank: rankInfo.rank,
    rankTitle: rankInfo.title,
    clearCount: profile?.clearCount || 0,
    bestFloor: profile?.bestFloor || 1,
    ...templateData,
  };

  const resolvedText = rawText.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    const val = mergedData[key];
    return val !== undefined && val !== null ? String(val) : match;
  });

  const resolvedEmotion =
    options.expression
    || (explicitEmotion && EXPRESSIONS[explicitEmotion] ? explicitEmotion : '')
    || pickedExpr
    || 'NORMAL';

  renderEuclidMessageInternal(resolvedText, {
    expression: resolvedEmotion,
    typewriter: options.typewriter !== false,
    duration: options.duration ?? 0,
    layout: options.layout || 'meta',
    statusTag: options.statusTag || '',
    isError: Boolean(options.isError),
    isGood: Boolean(options.isGood),
  });
}

/**
 * バトル中の直接テキストメッセージ向け表示ヘルパー
 * @param {string} text
 * @param {{ isError?: boolean, isGood?: boolean, expression?: string, duration?: number, typewriter?: boolean, layout?: 'battle'|'meta' }} [options]
 */
export function showEuclidDirectMessage(text, options = {}) {
  renderEuclidMessageInternal(text, {
    typewriter: false,
    layout: 'battle',
    ...options,
  });
}

/**
 * ユークリッド通信ウィンドウを非表示にし、アニメーションを停止する
 */
export function hideEuclidCommBox() {
  clearEuclidTimers();
  stopEuclidAvatarLoop();
  const box = $('euclid-comm-box');
  if (!box) return;
  box.classList.remove('is-visible', 'is-fading-out', 'is-meta-ghost');
  box.style.display = 'none';
}

/**
 * ユークリッドアバターの Lite 描画モードを切り替える
 * @param {boolean} isLite
 */
export function setEuclidAvatarLiteMode(isLite) {
  euclidAvatarLiteMode = Boolean(isLite);
}

export function updateEuclidCommState(isError = false, isGood = false) {
  if (isBattleTurnOvertime()) {
    applyEuclidBoxExpression('FEAR');
    return;
  }
  applyEuclidBoxExpression(isError ? 'ALERT' : (isGood ? 'JOY' : 'NORMAL'), { isError, isGood });
}

// ============================================================================
// 中央獲得演出（カード群・スキル獲得 -> オーブ飛行）
// ============================================================================

const activeCenterAcquireCleanups = new Set();

export function dismissCenterAcquireOverlays() {
  for (const cleanup of Array.from(activeCenterAcquireCleanups)) {
    try {
      cleanup();
    } catch {
      // ignore cleanup errors
    }
  }
  activeCenterAcquireCleanups.clear();
}

function normalizeDisplayCard(cardOrId) {
  if (cardOrId && typeof cardOrId === 'object') {
    if (cardOrId['カード名']) return parseCardAttributes(cardOrId);
    const id = cardOrId.cardId ?? cardOrId.id;
    const base = CARD_MASTER.find(c => c.id === Number(id));
    return base ? parseCardAttributes({ ...base, ...cardOrId }) : null;
  }
  const base = CARD_MASTER.find(c => c.id === Number(cardOrId));
  return base ? parseCardAttributes(base) : null;
}

function buildDisplayAcquireCardElement(card) {
  if (typeof overlayHooks.createCyberCardTexture === 'function') {
    const { tex, themeColor } = overlayHooks.createCyberCardTexture(card, { useEffectiveCost: false });
    const wrapper = document.createElement('div');
    wrapper.className = 'reward-canvas-card';
    wrapper.style.setProperty('--card-glow', `${themeColor}aa`);
    if (tex?.image) wrapper.appendChild(tex.image);
    return { el: wrapper, themeColor };
  }
  const fallback = createModalCardElement(card, false);
  const { themeColor } = getCardThemeStyle(card);
  return { el: fallback, themeColor };
}

/**
 * 入手したカードを枚数分画面中央に表示し、カード報酬時と同様に山札（#deck-view-btn）へ光を飛ばす
 * @param {Array<object|number>} cards
 * @param {{ title?: string, holdMs?: number, staggerMs?: number, onDone?: () => void }} [options]
 * @returns {Promise<void>}
 */
export function playCenterAcquireCardsEffect(cards, {
  title = '🃏 カード獲得',
  holdMs = 520,
  staggerMs = 110,
  onDone = null,
} = {}) {
  const normalized = (Array.isArray(cards) ? cards : []).map(normalizeDisplayCard).filter(Boolean);
  if (normalized.length === 0 || typeof document === 'undefined' || !document.body) {
    onDone?.();
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'center-acquire-overlay';
    const panel = document.createElement('div');
    panel.className = 'center-acquire-panel';
    const titleEl = document.createElement('div');
    titleEl.className = 'center-acquire-title';
    titleEl.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'center-acquire-grid';

    const cardItems = normalized.map(card => {
      const built = buildDisplayAcquireCardElement(card);
      grid.appendChild(built.el);
      return built;
    });

    panel.appendChild(titleEl);
    panel.appendChild(grid);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    const timers = [];
    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      timers.forEach(t => clearTimeout(t));
      activeCenterAcquireCleanups.delete(cleanup);
      overlay.classList.remove('is-visible');
      setTimeout(() => {
        overlay.remove();
      }, 200);
      onDone?.();
      resolve();
    };
    activeCenterAcquireCleanups.add(cleanup);

    void overlay.offsetWidth;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => overlay.classList.add('is-visible'));
    } else {
      overlay.classList.add('is-visible');
    }

    let remaining = cardItems.length;
    const handleOneArrive = () => {
      remaining -= 1;
      if (remaining <= 0) {
        cleanup();
      }
    };

    cardItems.forEach((item, idx) => {
      const t = setTimeout(() => {
        if (finished) return;
        item.el.classList.add('reward-card-to-orb');
        if (overlayHooks.spawnRewardCardToDeckOrb) {
          overlayHooks.spawnRewardCardToDeckOrb({
            sourceEl: item.el,
            targetEl: $('deck-view-btn'),
            themeColor: item.themeColor,
            playSfx: true,
            onArrive: handleOneArrive,
          });
        } else {
          playSound();
          handleOneArrive();
        }
      }, holdMs + idx * staggerMs);
      timers.push(t);
    });

    const safetyTimeout = setTimeout(cleanup, holdMs + cardItems.length * staggerMs + 1600);
    timers.push(safetyTimeout);
  });
}

/**
 * 入手したスキルを画面中央に表示し、報酬時と同様の演出でスキルスロットへ光を飛ばす（SEは変更しない）
 * @param {object} skill
 * @param {{ title?: string, holdMs?: number, onDone?: () => void }} [options]
 * @returns {Promise<void>}
 */
export function playCenterAcquireSkillEffect(skill, {
  title = '✨ スキル獲得',
  holdMs = 550,
  onDone = null,
} = {}) {
  if (!skill || typeof document === 'undefined' || !document.body) {
    onDone?.();
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'center-acquire-overlay';
    const panel = document.createElement('div');
    panel.className = 'center-acquire-panel';
    const titleEl = document.createElement('div');
    titleEl.className = 'center-acquire-title';
    titleEl.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'center-acquire-grid';

    const cardEl = createSkillCardElement(skill, 'ACQUIRED', () => {}, false);
    const rar = skill?.['レアリティ'] || 'common';
    const rarColor = rar === 'rare' ? '#f1c40f' : rar === 'strange' ? '#c084fc' : '#74b9ff';
    grid.appendChild(cardEl);
    panel.appendChild(titleEl);
    panel.appendChild(grid);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    const timers = [];
    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      timers.forEach(t => clearTimeout(t));
      activeCenterAcquireCleanups.delete(cleanup);
      overlay.classList.remove('is-visible');
      setTimeout(() => {
        overlay.remove();
      }, 200);
      onDone?.();
      resolve();
    };
    activeCenterAcquireCleanups.add(cleanup);

    void overlay.offsetWidth;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        overlay.classList.add('is-visible');
        playAcquireNeonEffect(cardEl, rar, rarColor);
      });
    } else {
      overlay.classList.add('is-visible');
      playAcquireNeonEffect(cardEl, rar, rarColor);
    }

    const launchTimer = setTimeout(() => {
      if (finished) return;
      cardEl.classList.add('reward-card-to-orb');
      triggerSkillAcquireOrb(cardEl, skill, () => {
        flashSkillHUD(skill.id);
        cleanup();
      });
    }, holdMs);
    timers.push(launchTimer);

    const safetyTimeout = setTimeout(cleanup, holdMs + 1600);
    timers.push(safetyTimeout);
  });
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasTextLines(ctx, text, maxWidth, maxLines = 6) {
  const lines = [];
  const paragraphs = String(text || '').split('\n');
  for (const para of paragraphs) {
    let cur = '';
    for (const ch of para) {
      const test = cur + ch;
      if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
        lines.push(cur);
        cur = ch;
        if (lines.length >= maxLines) break;
      } else {
        cur = test;
      }
    }
    if (lines.length >= maxLines) break;
    if (cur) lines.push(cur);
    if (lines.length >= maxLines) break;
  }
  return lines.slice(0, maxLines);
}

function renderSkillCardToCanvas(skill, w = 240, h = 300) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rarity = skill?.['レアリティ'] || 'common';
  const rarColor = rarity === 'rare' ? '#f1c40f' : rarity === 'strange' ? '#c084fc' : '#74b9ff';
  const bgTop = rarity === 'rare' ? '#2c2310' : rarity === 'strange' ? '#231336' : '#0f1f38';
  const bgBottom = '#070d19';

  ctx.save();
  drawRoundedRectPath(ctx, 2, 2, w - 4, h - 4, 18);
  ctx.clip();

  // 背景グラデーション
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, bgTop);
  bgGrad.addColorStop(1, bgBottom);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // サイバーグリッド
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
  ctx.lineWidth = 1;
  for (let gx = 20; gx < w; gx += 20) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 20; gy < h; gy += 20) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  // 上部ヘッダー
  ctx.font = '900 12px "Segoe UI", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.fillText('SKILL', 16, 26);
  ctx.fillStyle = rarColor;
  ctx.textAlign = 'right';
  ctx.fillText(getRarityLabel(rarity), w - 16, 26);

  // 中央エンブレムリング + アイコン
  const cx = w / 2;
  const cy = 92;
  ctx.save();
  ctx.strokeStyle = rarColor;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.font = '900 36px "Segoe UI", sans-serif';
  ctx.fillStyle = rarColor;
  ctx.shadowColor = rarColor;
  ctx.shadowBlur = 16;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦', cx, cy + 1);
  ctx.restore();

  // スキル名
  ctx.font = '900 16px "Meiryo", "Yu Gothic", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const titleLines = wrapCanvasTextLines(ctx, skill?.['スキル名'] || '', w - 28, 2);
  titleLines.forEach((line, i) => {
    ctx.fillText(line, cx, 144 + i * 21);
  });

  // 効果テキストボックス
  const descTop = 192;
  const descH = h - descTop - 14;
  drawRoundedRectPath(ctx, 12, descTop, w - 24, descH, 10);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.fill();
  ctx.strokeStyle = `${rarColor}55`;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = '600 11.5px "Meiryo", "Yu Gothic", sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const descLines = wrapCanvasTextLines(ctx, skill?.['スキル効果'] || '', w - 40, 5);
  descLines.forEach((line, i) => {
    ctx.fillText(line, 20, descTop + 10 + i * 16);
  });
  ctx.restore();

  // ネオン外枠
  ctx.save();
  drawRoundedRectPath(ctx, 2, 2, w - 4, h - 4, 18);
  ctx.strokeStyle = rarColor;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  return canvas;
}

function playCenterDestroyCanvasEffect({
  srcCanvas,
  erodeW = 180,
  erodeH = 270,
  displayCssWidth = 'clamp(200px, 24vw, 270px)',
  aspectRatio = '2 / 3',
  title = '🗑️ カード削除',
  glowColor = 'rgba(248, 113, 113, 0.7)',
  holdMs = 320,
  durationMs = 700,
  onDone = null,
}) {
  if (typeof document === 'undefined' || !document.body) {
    onDone?.();
    return Promise.resolve();
  }

  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'center-destroy-overlay';
    const panel = document.createElement('div');
    panel.className = 'center-destroy-panel';
    const titleEl = document.createElement('div');
    titleEl.className = 'center-destroy-title';
    titleEl.textContent = title;
    const stage = document.createElement('div');
    stage.className = 'center-destroy-stage';

    const erodeCanvas = document.createElement('canvas');
    erodeCanvas.className = 'center-destroy-canvas';
    erodeCanvas.width = erodeW;
    erodeCanvas.height = erodeH;
    erodeCanvas.style.width = displayCssWidth;
    erodeCanvas.style.aspectRatio = aspectRatio;
    erodeCanvas.style.setProperty('--destroy-glow', glowColor);

    const eCtx = erodeCanvas.getContext('2d', { willReadFrequently: true });
    if (eCtx) {
      if (srcCanvas) {
        eCtx.drawImage(srcCanvas, 0, 0, erodeW, erodeH);
      } else {
        eCtx.fillStyle = '#38bdf8';
        eCtx.fillRect(0, 0, erodeW, erodeH);
      }
    }

    const particleCanvas = document.createElement('canvas');
    particleCanvas.className = 'center-destroy-particles';

    stage.appendChild(erodeCanvas);
    panel.appendChild(titleEl);
    panel.appendChild(stage);
    overlay.appendChild(panel);
    overlay.appendChild(particleCanvas);
    document.body.appendChild(overlay);

    let rafId = null;
    const timers = [];
    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      if (rafId != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      timers.forEach(t => clearTimeout(t));
      activeCenterAcquireCleanups.delete(cleanup);
      overlay.classList.remove('is-visible');
      setTimeout(() => {
        overlay.remove();
      }, 180);
      onDone?.();
      resolve();
    };
    activeCenterAcquireCleanups.add(cleanup);

    void overlay.offsetWidth;
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => overlay.classList.add('is-visible'));
    } else {
      overlay.classList.add('is-visible');
    }

    const startDisintegrate = () => {
      if (finished) return;
      playDestroySound();

      if (!eCtx || typeof requestAnimationFrame !== 'function') {
        const t = setTimeout(cleanup, durationMs);
        timers.push(t);
        return;
      }

      const imgData = eCtx.getImageData(0, 0, erodeW, erodeH);
      const pixels = imgData.data;
      const origAlpha = new Uint8ClampedArray(erodeW * erodeH);
      const thresholds = new Float32Array(erodeW * erodeH);
      for (let y = 0; y < erodeH; y++) {
        const ny = y / erodeH;
        for (let x = 0; x < erodeW; x++) {
          const i = y * erodeW + x;
          const nx = Math.abs(x / erodeW - 0.5) * 2;
          thresholds[i] = ny * 0.65 + (1 - nx) * 0.1 + Math.random() * 0.25;
          origAlpha[i] = pixels[i * 4 + 3];
        }
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;
      particleCanvas.width = Math.floor(vw * dpr);
      particleCanvas.height = Math.floor(vh * dpr);
      const pCtx = particleCanvas.getContext('2d');
      if (pCtx) pCtx.scale(dpr, dpr);

      const rect = erodeCanvas.getBoundingClientRect();
      const cols = 20;
      const rows = 28;
      const particles = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          const v = (r + 0.5) / rows;
          const px = Math.floor(u * (erodeW - 1));
          const py = Math.floor(v * (erodeH - 1));
          const pIdx = (py * erodeW + px) * 4;
          const cr = Math.min(255, Math.round(pixels[pIdx] * 0.75 + 64));
          const cg = Math.min(255, Math.round(pixels[pIdx + 1] * 0.75 + 56));
          const cb = Math.min(255, Math.round(pixels[pIdx + 2] * 0.75 + 64));
          particles.push({
            x: rect.left + u * rect.width,
            y: rect.top + v * rect.height,
            vx: 1.5 + Math.random() * 3.4,
            vy: -(0.9 + Math.random() * 2.7),
            delay: thresholds[py * erodeW + px] * 0.65,
            size: 3 + Math.random() * 3.2,
            color: `rgb(${cr},${cg},${cb})`,
            phase: (r * cols + c) * 0.7,
          });
        }
      }

      const startTime = performance.now();
      let lastTime = startTime;

      const step = (now) => {
        if (finished) return;
        const elapsed = now - startTime;
        const dtScale = Math.min(2.2, Math.max(0.4, (now - lastTime) / 16.67));
        lastTime = now;
        const p = Math.min(1, elapsed / durationMs);

        // ピクセル侵食（バトル時の【破壊】と同じ分布・アルゴリズム）
        const erodeProgress = p * 1.35;
        for (let i = 0; i < erodeW * erodeH; i++) {
          const delta = erodeProgress - thresholds[i];
          if (delta > 0) {
            const fade = Math.max(0, 1 - delta * 5.2);
            pixels[i * 4 + 3] = Math.round(origAlpha[i] * fade);
          }
        }
        eCtx.putImageData(imgData, 0, 0);

        const jitterX = (Math.random() - 0.5) * 7 * (1 - p);
        const driftY = -p * 28;
        erodeCanvas.style.transform = `translate(${jitterX.toFixed(1)}px, ${driftY.toFixed(1)}px)`;
        erodeCanvas.style.boxShadow = p < 0.75
          ? `0 16px 46px rgba(0,0,0,${(0.8 * (1 - p)).toFixed(2)}), 0 0 ${(34 * (1 - p)).toFixed(1)}px ${glowColor}`
          : 'none';

        if (pCtx) {
          pCtx.clearRect(0, 0, vw, vh);
          pCtx.save();
          pCtx.globalCompositeOperation = 'lighter';
          const baseAlpha = p < 0.55 ? 0.95 : Math.max(0, 1 - (p - 0.55) / 0.45);
          for (let i = 0; i < particles.length; i++) {
            const pt = particles[i];
            if (p >= pt.delay) {
              const swirl = Math.sin(p * 14 + pt.phase) * 0.9;
              pt.x += pt.vx * dtScale;
              pt.y += (pt.vy + swirl) * dtScale;
              pt.vx *= Math.pow(1.015, dtScale);
              pCtx.globalAlpha = baseAlpha;
              pCtx.fillStyle = pt.color;
              pCtx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
            }
          }
          pCtx.restore();
        }

        if (p < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          cleanup();
        }
      };

      rafId = requestAnimationFrame(step);
    };

    const startTimer = setTimeout(startDisintegrate, holdMs);
    const safetyTimer = setTimeout(cleanup, holdMs + durationMs + 500);
    timers.push(startTimer, safetyTimer);
  });
}

/**
 * 削除したカードを画面中央に大きく表示し、【破壊】と同様の侵食＆粒子消滅演出を再生する
 * @param {object|number} cardOrId
 * @param {{ title?: string, holdMs?: number, durationMs?: number, onDone?: () => void }} [options]
 * @returns {Promise<void>}
 */
export function playCenterDestroyCardEffect(cardOrId, {
  title = '🗑️ カード削除',
  holdMs = 320,
  durationMs = 700,
  onDone = null,
} = {}) {
  const card = normalizeDisplayCard(cardOrId);
  if (!card) {
    onDone?.();
    return Promise.resolve();
  }
  let srcCanvas = null;
  let glowColor = 'rgba(248, 113, 113, 0.72)';
  if (typeof overlayHooks.createCyberCardTexture === 'function') {
    const { tex, themeColor } = overlayHooks.createCyberCardTexture(card, { useEffectiveCost: false });
    srcCanvas = tex?.image || null;
    if (themeColor) glowColor = `${themeColor}aa`;
  }
  return playCenterDestroyCanvasEffect({
    srcCanvas,
    erodeW: 180,
    erodeH: 270,
    displayCssWidth: 'clamp(205px, 24vw, 275px)',
    aspectRatio: '2 / 3',
    title,
    glowColor,
    holdMs,
    durationMs,
    onDone,
  });
}

/**
 * 削除したスキルを画面中央に大きく表示し、【破壊】と同様の侵食＆粒子消滅演出を再生する
 * @param {object} skill
 * @param {{ title?: string, holdMs?: number, durationMs?: number, onDone?: () => void }} [options]
 * @returns {Promise<void>}
 */
export function playCenterDestroySkillEffect(skill, {
  title = '🗑️ スキル削除',
  holdMs = 320,
  durationMs = 700,
  onDone = null,
} = {}) {
  if (!skill) {
    onDone?.();
    return Promise.resolve();
  }
  const rar = skill['レアリティ'] || 'common';
  const rarColor = rar === 'rare' ? '#f1c40f' : rar === 'strange' ? '#c084fc' : '#74b9ff';
  const srcCanvas = renderSkillCardToCanvas(skill, 240, 300);
  return playCenterDestroyCanvasEffect({
    srcCanvas,
    erodeW: 216,
    erodeH: 270,
    displayCssWidth: 'clamp(250px, 28vw, 325px)',
    aspectRatio: '4 / 5',
    title,
    glowColor: `${rarColor}aa`,
    holdMs,
    durationMs,
    onDone,
  });
}
