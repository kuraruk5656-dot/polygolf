import * as THREE from 'three';
import {
  CARD_MASTER,
  SKILL_MASTER,
  KEYWORD_MASTER,
  STAGE_DATA,
  EUCLID_DIALOGUE_MASTER,
  PLAY_GUIDE_CATEGORIES,
  PLAY_GUIDE_ARTICLES,
  GUIDE_SVGS,
  SHOP_LINEUP_TARGETS,
  DANGER_RANK_CONFIG,
  getDifficultyConfig,
  getContractFlavorById,
  getSupportUpgradeById,
  getSupportCostPt,
  formatXpMultiplier,
  formatDisplayNameHtml,
  wrapCanvasNameLines,
  getAvatarMeta,
  getAvatarSvg,
  getDialogueById,
  compareCardsBySortOrder,
} from './masters.js';
import {
  loadProfileFromStorage,
  saveProfileToStorage,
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
  playSkillAcquireSound,
  playClickSound,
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
  startSupplyCapsuleGuidePreview: null,
  stopSupplyCapsuleGuidePreview: null,
  getCardDimensions: () => ({ width: 4.32, height: 6.48, depth: 0.18 }),
  getUiCamera: () => null,
  spawnHpHealParticles: null,
  spawnEnergyGainParticles: null,
  spawnRewardCardToDeckOrb: null,
  onEncounter: () => {},
  onPick: () => {},
  onToggleMapPeek: null,
  onCloseMapPeek: null,
  getProfile: null,
  setProfile: null,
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

export function getIconSVG(type, wrapperClass = 'modal-title-icon') {
  const inlineStyle = wrapperClass === 'modal-title-icon'
    ? ''
    : ' style="display:inline-flex;align-items:center;justify-content:center;width:1.05em;height:1.05em;vertical-align:-0.16em;margin-right:5px;flex-shrink:0"';
  const svgAttrs = 'width="18" height="18" style="width:100%;height:100%;display:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  const svgs = {
    heal: `<svg ${svgAttrs}><path d="M12 21s-6.8-4.35-9.2-8.4C.9 9.4 2.2 5.2 5.9 4.3A5.2 5.2 0 0 1 12 6.7a5.2 5.2 0 0 1 6.1-2.4c3.7.9 5 5.1 3.1 8.3C18.8 16.65 12 21 12 21Z"/><path d="M12 9.5v5M9.5 12h5"/></svg>`,
    credit: `<svg ${svgAttrs}><circle cx="12" cy="12" r="9"/><path d="M14.5 9a3.5 3.5 0 0 0-5 0c-1 1-.5 2.5 1.5 3s2.5 2 1.5 3a3.5 3.5 0 0 1-5 0"/><line x1="12" y1="6" x2="12" y2="18"/></svg>`,
    skill: `<svg ${svgAttrs}><path d="M12 2.5l2.35 6.15L20.5 11l-6.15 2.35L12 19.5l-2.35-6.15L3.5 11l6.15-2.35L12 2.5Z"/><path d="M19 3v3M17.5 4.5h3"/><path d="M5 17.5v2.5M3.75 18.75h2.5"/></svg>`,
    card: `<svg ${svgAttrs}><rect x="7" y="4" width="12" height="16" rx="2"/><path d="M7 7H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-1"/><path d="M13 9.5l1.5 2.5-1.5 2.5-1.5-2.5 1.5-2.5Z"/></svg>`,
    remove: `<svg ${svgAttrs}><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>`,
    replace: `<svg ${svgAttrs}><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`,
    retry: `<svg ${svgAttrs}><path d="M3 12a9 9 0 1 0 2.64-6.36"/><polyline points="3 3 3 9 9 9"/></svg>`,
    retire: `<svg ${svgAttrs}><path d="M4 21V4"/><path d="M4 4h12l-2 4 2 4H4"/></svg>`,
    save: `<svg ${svgAttrs}><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`,
    warning: `<svg ${svgAttrs}><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    turn: `<svg ${svgAttrs}><path d="M6 2h12"/><path d="M6 22h12"/><path d="M8 2v4.5a4 4 0 0 0 1.17 2.83L12 12l2.83-2.67A4 4 0 0 0 16 6.5V2"/><path d="M8 22v-4.5a4 4 0 0 1 1.17-2.83L12 12l2.83 2.67A4 4 0 0 1 16 17.5V22"/></svg>`,
    tutorial: `<svg ${svgAttrs}><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M9 7h6M9 11h4"/></svg>`,
    deck: `<svg ${svgAttrs}><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>`,
    search: `<svg ${svgAttrs}><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
    duplicate: `<svg ${svgAttrs}><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  };
  return svgs[type] ? `<span class="${wrapperClass}" aria-hidden="true"${inlineStyle}>${svgs[type]}</span>` : '';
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
  const creditDisplayEl = $('credit-display');
  if (toVal > fromVal && creditDisplayEl) {
    creditDisplayEl.classList.remove('credit-gain-glow');
    void creditDisplayEl.offsetWidth;
    creditDisplayEl.classList.add('credit-gain-glow');
    clearTimeout(creditDisplayEl._glowTimer);
    creditDisplayEl._glowTimer = setTimeout(() => {
      creditDisplayEl.classList.remove('credit-gain-glow');
    }, max(1400, durationMs + 450));
  }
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

/**
 * 指定要素（未指定時は画面中央付近）から「+XX C」のフローティング表示を出す
 * @param {number} amount
 * @param {Element|null} [anchorEl=null]
 */
export function spawnFloatingCreditText(amount, anchorEl = null) {
  const num = Math.floor(Number(amount) || 0);
  if (num <= 0 || typeof document === 'undefined' || !document.body) return;
  const el = document.createElement('div');
  el.className = 'floating-credit-text';
  el.textContent = `+${num} C`;
  let x = (typeof window !== 'undefined' ? window.innerWidth : 1280) * 0.5;
  let y = (typeof window !== 'undefined' ? window.innerHeight : 720) * 0.42;
  const rect = typeof anchorEl?.getBoundingClientRect === 'function'
    ? anchorEl.getBoundingClientRect()
    : null;
  if (rect && rect.width > 0 && rect.height > 0) {
    x = rect.left + rect.width * 0.72;
    y = rect.top + rect.height * 0.45;
  }
  const maxW = (typeof window !== 'undefined' ? window.innerWidth : 1280) - 56;
  const clampedX = Math.max(56, Math.min(maxW, x));
  const clampedY = Math.max(36, y);
  el.style.left = `${clampedX}px`;
  el.style.top = `${clampedY}px`;
  document.body.appendChild(el);
  let removed = false;
  const cleanup = () => {
    if (removed) return;
    removed = true;
    el.remove();
  };
  el.addEventListener('animationend', cleanup, { once: true });
  setTimeout(cleanup, 1200);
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
  kwTitleEl.innerHTML = formatDisplayNameHtml(`${sk['スキル名']} [${rarLabel}]`);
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
  const showOwnedDeck = gameState.isMapMode || $('clear-reward-modal')?.style.display === 'flex';
  if (showOwnedDeck) {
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

export function healHP(amount, silent = false, options = {}) {
  const allowZeroWithBoost = Boolean(options?.applyBoostOnZero);
  const boost = getSkillCount(12);
  const totalHeal = (amount > 0 || (allowZeroWithBoost && amount === 0 && boost > 0))
    ? (max(0, amount) + boost)
    : 0;
  if (totalHeal <= 0) {
    updateHPUI();
    return 0;
  }
  if (boost > 0) flashSkillHUD(12);
  const prev = gameState.currentHP;
  gameState.currentHP = min(gameState.maxHP, gameState.currentHP + totalHeal);
  const actual = gameState.currentHP - prev;
  if (actual > 0) {
    if (!gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) >= 1) {
      gameState.runTotalHpHealed = (gameState.runTotalHpHealed || 0) + actual;
    }
    updateHPUI('heal');
    if (!silent) playHealSound();
  } else {
    updateHPUI();
  }
  return actual;
}

export function damageHP(amount) {
  const prevHp = gameState.currentHP;
  gameState.currentHP = max(0, prevHp - amount);
  const actualDamage = max(0, prevHp - gameState.currentHP);
  if (actualDamage > 0 && !gameState.isTutorialMode && Number(gameState.runDifficulty ?? 1) >= 1) {
    gameState.runTotalDamageTaken = (gameState.runTotalDamageTaken || 0) + actualDamage;
  }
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
    const targets = SHOP_LINEUP_TARGETS.slice(0, totalCount);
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

/**
 * ステージクリア報酬選択モーダル（またはそこから開いたカード／スキル選択モーダル）が展開中か判定する
 */
export function isAnySelectModalOpen() {
  return (
    $('clear-reward-modal')?.style.display === 'flex' ||
    $('card-select-modal')?.style.display === 'flex' ||
    $('skill-select-modal')?.style.display === 'flex'
  );
}

export function isClearRewardModalFlowOpen() {
  if (gameState.isBossStage) return false;
  return isAnySelectModalOpen();
}

export function canShowHeaderMapPeek() {
  if (gameState.isTutorialMode) return false;
  if (gameState.currentPhase === PHASE.TITLE) return false;
  if (gameState.currentPhase === PHASE.CLEARED && !isClearRewardModalFlowOpen()) return false;
  const isNormalMapScreen =
    Boolean(gameState.isMapMode) &&
    !gameState.activeShopState &&
    !gameState.activeRestState &&
    !gameState.activeEventState &&
    !isAnySelectModalOpen();
  return !isNormalMapScreen;
}

export function getDifficultyAccentColor(diff) {
  const lv = Math.max(1, Math.min(10, Math.floor(Number(diff) || 1)));
  if (lv <= 2) return '#38bdf8';
  if (lv <= 4) return '#22d3ee';
  if (lv <= 6) return '#fbbf24';
  if (lv <= 8) return '#fb923c';
  return '#f43f5e';
}

export function getDifficultyStarsHtml(diff, color) {
  const count = Math.max(1, Math.min(10, Math.floor(Number(diff) || 1)));
  const resolvedColor = color || getDifficultyAccentColor(count);
  const filled = '★'.repeat(count);
  const empty = '☆'.repeat(10 - count);
  return `<span style="color:${resolvedColor};letter-spacing:-2px;margin-right:4px;">${filled}</span><span style="color:rgba(255,255,255,0.22);letter-spacing:-2px;margin-right:5px;">${empty}</span>`;
}

export function renderBossRuleChipsHtml(bossRules) {
  if (!bossRules || bossRules.length === 0) {
    return '<span class="briefing-mini-badge">ボス特殊条件なし</span>';
  }
  return bossRules.map((r) => {
    const rankStr = r['危険度ランク'] || '低';
    const dc = DANGER_RANK_CONFIG.find((d) => d.rank === rankStr);
    const hex = dc?.badgeHex || '#fbbf24';
    const multText = dc ? `XP倍率 ×${formatXpMultiplier(dc.bossMultiplier)}` : '';
    const ruleName = r['ルール名'] || r.name || r.id || '特殊条件';
    const ruleDesc = r['説明文'] || r.desc || '';
    const tipTitle = `${ruleName}（危険度：${rankStr}）`;
    const tipDesc = `${ruleDesc}${multText ? `\n[${multText}]` : ''}`;
    return `<span class="briefing-mini-badge boss-rule-chip" tabindex="0" data-tip-title="${tipTitle.replace(/"/g, '&quot;')}" data-tip-desc="${tipDesc.replace(/"/g, '&quot;')}" style="border-color:${hex};color:${hex}">${ruleName} (${rankStr})</span>`;
  }).join('');
}

/**
 * 依頼詳細パネルの共通HTMLを生成する（ブリーフィング Step 1 右パネル / ラン中ヘッダーポップアップ共用）
 * @param {object} data
 * @param {{ mode?: 'briefing' | 'in_run' }} [options]
 */
export function renderContractDetailHtml(data, { mode = 'briefing' } = {}) {
  const isInRun = mode === 'in_run';
  const diff = Math.max(1, Math.min(10, Math.floor(Number(data?.difficulty) || 1)));
  const diffCfg = data?.diffCfg || getDifficultyConfig(diff);
  const code = diffCfg?.code || `SEC-${String(diff).padStart(2, '0')}`;
  const pinColor = data?.pinColor || getDifficultyAccentColor(diff);
  const categoryLabel = data?.categoryLabel || '';
  const contract = data?.contract || null;
  const title = contract?.title || diffCfg?.envRuleName || `標準依頼 (${code})`;
  const client = contract?.client || '総合セキュリティ管制局';
  const city = data?.city || '';
  const desc = contract?.desc || diffCfg?.envRuleDesc || '';
  const totalFloors = Math.max(1, Math.floor(Number(data?.totalFloors || diffCfg?.totalFloors) || 12));
  const currentFloor = Math.max(1, Math.floor(Number(data?.currentFloor) || 1));
  const bossBaseHp = Math.max(1, Math.floor(Number(diffCfg?.bossBaseHp) || 7));
  const bossRules = Array.isArray(data?.bossRules) ? data.bossRules : [];
  const bonusCr = Math.max(0, Math.floor(Number(data?.bonusCr) || 0));
  const contractXpMult = Number.isFinite(Number(data?.contractXpMult)) && Number(data?.contractXpMult) > 0
    ? Number(data.contractXpMult)
    : 1;
  const baseClearXp = Math.max(0, Math.floor(Number(diffCfg?.baseClearXp) || 0));

  if (!isInRun) {
    const expectedXp = Math.max(0, Math.floor(Number(data?.expectedXp) || 0));
    const nextBonusCr = diff === 0 ? 0 : Math.max(0, Math.floor(Number(diffCfg?.nextRunBonusCr) || 0));
    const lat = Number(data?.lat);
    const lon = Number(data?.lon);
    const hasCoord = Number.isFinite(lat) && Number.isFinite(lon);
    const coordText = hasCoord
      ? `SECTOR: ${city || 'UNKNOWN'} (${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'})`
      : '';
    return `
      <div class="contract-target-tag" id="contract-target-tag" style="color:${pinColor}">TARGET LOCKED // ${code}${categoryLabel ? ` (${categoryLabel})` : ''}</div>
      <h3 class="contract-target-title" id="contract-target-title">${title}</h3>
      <div class="contract-target-meta" id="contract-target-meta">
        <div class="t-line"><strong>依頼主:</strong> ${client}${city ? ` // ${city}` : ''}</div>
        ${desc ? `<div class="t-desc">${desc}</div>` : ''}
        ${coordText ? `<div class="contract-target-coord" id="contract-target-coord">${coordText}</div>` : ''}
        <div class="contract-target-rules" id="contract-target-rules">
          <div class="t-rules-label">ボス特殊条件（タップ／ホバーで詳細表示）</div>
          <div class="briefing-badge-row">${renderBossRuleChipsHtml(bossRules)}</div>
        </div>
        <div class="t-line t-line-spec"><strong>環境ルール:</strong> <span style="color:#fde047">${totalFloors}</span>F / ボスHP <span style="color:#fde047">${bossBaseHp}</span>${bonusCr > 0 ? ` / 契約資金 <span style="color:#fde047">+${bonusCr} CR</span>` : ''}</div>
        <div class="t-line"><strong>想定報酬:</strong> <span style="color:#fde047">+${expectedXp} XP</span>${nextBonusCr > 0 ? ` / <span style="color:#67e8f9">次回ボーナスクレジット +${nextBonusCr} CR</span>` : ''}</div>
      </div>
    `;
  }

  const activeUpgradeIds = Array.isArray(data?.activeUpgradeIds) ? data.activeUpgradeIds : [];
  const equippedUpgrades = activeUpgradeIds
    .map((id) => getSupportUpgradeById(id))
    .filter(Boolean);
  const supportHtml = equippedUpgrades.length > 0
    ? `
      <div class="contract-peek-section">
        <div class="t-rules-label">装備中の支援アップグレード（${equippedUpgrades.length}件）</div>
        <div class="contract-peek-support-list">
          ${equippedUpgrades.map((up) => {
            const pt = getSupportCostPt(up);
            const tipTitle = `${up['アップグレード名']}（${pt} pt）`;
            const tipDesc = up['説明文'] || '';
            return `<span class="briefing-mini-badge contract-peek-support-chip" tabindex="0" data-tip-title="${tipTitle.replace(/"/g, '&quot;')}" data-tip-desc="${tipDesc.replace(/"/g, '&quot;')}">${up['アップグレード名']} <small>(${pt}pt)</small></span>`;
          }).join('')}
        </div>
      </div>
    `
    : '';

  const envSummary = diffCfg?.envRuleName ? `（${diffCfg.envRuleName}）` : '';
  const rewardLine = [
    `基礎XP <span style="color:#fde047">+${baseClearXp}</span>`,
    `依頼倍率 <span style="color:#7ef9ff">×${formatXpMultiplier(contractXpMult)}</span>`,
    ...(bonusCr > 0 ? [`契約資金 <span style="color:#fde047">+${bonusCr} CR</span>`] : []),
  ].join(' / ');

  return `
    <div class="contract-target-tag" style="color:${pinColor}">ACTIVE CONTRACT // ${code}${categoryLabel ? ` (${categoryLabel})` : ''}</div>
    <div class="contract-peek-stars">${getDifficultyStarsHtml(diff, pinColor)}<span style="color:${pinColor};font-weight:800">LV.${diff}</span></div>
    <h3 class="contract-target-title">${title}</h3>
    <div class="contract-target-meta">
      <div class="t-line"><strong>依頼主:</strong> ${client}${city ? ` // ${city}` : ''}</div>
      <div class="t-line"><strong>環境:</strong> <span style="color:#fde047">${currentFloor} / ${totalFloors}F</span> ・ ボスHP <span style="color:#fde047">${bossBaseHp}</span>${envSummary}</div>
      <div class="t-line"><strong>報酬設定:</strong> ${rewardLine}</div>
      ${desc ? `<div class="t-desc">${desc}</div>` : ''}
    </div>
    <div class="contract-target-rules">
      <div class="t-rules-label">適用中のボス特殊条件（ホバー／タップで詳細）</div>
      <div class="briefing-badge-row">${renderBossRuleChipsHtml(bossRules)}</div>
    </div>
    ${supportHtml}
  `;
}

/**
 * 現在の gameState からラン中ポップアップ用の依頼詳細データを構築する（旧セーブ互換フォールバック込み）
 */
export function buildActiveRunContractDetailData() {
  const diff = Math.max(1, Math.min(10, Math.floor(Number(gameState.runDifficulty) || 1)));
  const diffCfg = getDifficultyConfig(diff);
  const contract = gameState.runContractId ? getContractFlavorById(gameState.runContractId) : null;
  const bossRules = (Array.isArray(gameState.runBossRules) && gameState.runBossRules.length > 0)
    ? gameState.runBossRules
    : ((Array.isArray(gameState.stageStartBossRules) && gameState.stageStartBossRules.length > 0)
      ? gameState.stageStartBossRules
      : (Array.isArray(gameState.bossActiveRules) ? gameState.bossActiveRules : []));
  const rawBonusCr = Number(gameState.runBonusCr);
  const bonusCr = Number.isFinite(rawBonusCr) && rawBonusCr >= 0
    ? Math.floor(rawBonusCr)
    : Math.max(0, Math.floor(Number(contract?.rewardMod?.bonusCr) || 0));
  const rawXpMult = Number(gameState.runContractXpMult);
  const contractXpMult = Number.isFinite(rawXpMult) && rawXpMult > 0
    ? rawXpMult
    : (Number(contract?.rewardMod?.xpMult) || 1);

  return {
    difficulty: diff,
    diffCfg,
    pinColor: getDifficultyAccentColor(diff),
    categoryLabel: gameState.runContractCategoryLabel || '',
    contract,
    city: gameState.runContractCity || '',
    totalFloors: Math.max(1, Math.floor(Number(gameState.runTotalFloors || diffCfg?.totalFloors) || 12)),
    currentFloor: Math.max(1, Math.floor(Number(gameState.currentMapFloor) || 1)),
    bossRules,
    bonusCr,
    contractXpMult,
    activeUpgradeIds: Array.isArray(gameState.activeUpgradeIds) ? [...gameState.activeUpgradeIds] : [],
  };
}

export function canShowHeaderContractPeek() {
  if (gameState.isTutorialMode) return false;
  if (gameState.currentPhase === PHASE.TITLE) return false;
  if (gameState.currentPhase === PHASE.CLEARED && !isClearRewardModalFlowOpen()) return false;
  if (Number(gameState.runDifficulty ?? 1) === 0) return false;
  return true;
}

let contractPeekCloseTimer = null;
let contractPeekPinned = false;

function clearContractPeekCloseTimer() {
  if (contractPeekCloseTimer !== null) {
    clearTimeout(contractPeekCloseTimer);
    contractPeekCloseTimer = null;
  }
}

function scheduleContractPeekClose(delayMs = 180) {
  clearContractPeekCloseTimer();
  if (contractPeekPinned) return;
  contractPeekCloseTimer = setTimeout(() => {
    contractPeekCloseTimer = null;
    closeContractPeekPopover();
  }, delayMs);
}

export function closeContractPeekPopover() {
  clearContractPeekCloseTimer();
  contractPeekPinned = false;
  const pop = $('contract-peek-popover');
  const btn = $('btn-header-contract-peek');
  if (pop) {
    pop.classList.remove('is-open');
    pop.setAttribute('aria-hidden', 'true');
  }
  if (btn) {
    btn.classList.remove('is-active');
    btn.setAttribute('aria-expanded', 'false');
  }
}

export function openContractPeekPopover({ pin = false } = {}) {
  if (!canShowHeaderContractPeek()) {
    closeContractPeekPopover();
    return false;
  }
  clearContractPeekCloseTimer();
  if (pin) contractPeekPinned = true;
  const pop = $('contract-peek-popover');
  const btn = $('btn-header-contract-peek');
  if (!pop || !btn) return false;
  const data = buildActiveRunContractDetailData();
  pop.style.borderColor = data.pinColor;
  pop.innerHTML = renderContractDetailHtml(data, { mode: 'in_run' });
  pop.classList.add('is-open');
  pop.setAttribute('aria-hidden', 'false');
  btn.classList.add('is-active');
  btn.setAttribute('aria-expanded', 'true');
  return true;
}

export function syncHeaderContractPeekButton() {
  const btn = $('btn-header-contract-peek');
  if (!btn) return;
  const visible = canShowHeaderContractPeek();
  btn.style.display = visible ? 'inline-flex' : 'none';
  if (!visible) {
    closeContractPeekPopover();
  }
}

export function syncHeaderMapPeekButton() {
  const btn = $('btn-header-map-peek');
  if (btn) {
    const visible = canShowHeaderMapPeek();
    btn.style.display = visible ? 'inline-flex' : 'none';
    const isActive = visible && Boolean(gameState.isMapPeekOpen);
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    if (isActive) {
      closeContractPeekPopover();
    }
  }
  syncHeaderContractPeekButton();
}

const headerMapPeekBtn = $('btn-header-map-peek');
if (headerMapPeekBtn && headerMapPeekBtn.dataset && !headerMapPeekBtn.dataset.peekBound) {
  headerMapPeekBtn.dataset.peekBound = '1';
  headerMapPeekBtn.addEventListener('pointerdown', e => {
    e.stopPropagation();
  });
  headerMapPeekBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (!canShowHeaderMapPeek()) return;
    playSE('normal_10');
    closeSystemMenu();
    closeContractPeekPopover();
    hideKwTooltip();
    overlayHooks.onToggleMapPeek?.();
  });
}

const headerContractPeekBtn = $('btn-header-contract-peek');
const contractPeekPopover = $('contract-peek-popover');
if (headerContractPeekBtn && headerContractPeekBtn.dataset && !headerContractPeekBtn.dataset.contractPeekBound) {
  headerContractPeekBtn.dataset.contractPeekBound = '1';
  headerContractPeekBtn.addEventListener('pointerdown', e => {
    e.stopPropagation();
  });
  headerContractPeekBtn.addEventListener('mouseenter', () => {
    if (!canShowHeaderContractPeek()) return;
    closeSystemMenu();
    openContractPeekPopover({ pin: false });
  });
  headerContractPeekBtn.addEventListener('mouseleave', () => {
    scheduleContractPeekClose(180);
  });
  headerContractPeekBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (!canShowHeaderContractPeek()) return;
    playSE('normal_10');
    closeSystemMenu();
    hideKwTooltip();
    const isOpen = Boolean(contractPeekPopover?.classList.contains('is-open'));
    if (isOpen && contractPeekPinned) {
      closeContractPeekPopover();
    } else {
      openContractPeekPopover({ pin: true });
    }
  });
}
if (contractPeekPopover && contractPeekPopover.dataset && !contractPeekPopover.dataset.contractPeekBound) {
  contractPeekPopover.dataset.contractPeekBound = '1';
  contractPeekPopover.addEventListener('pointerdown', e => {
    e.stopPropagation();
  });
  contractPeekPopover.addEventListener('mouseenter', () => {
    clearContractPeekCloseTimer();
  });
  contractPeekPopover.addEventListener('mouseleave', () => {
    scheduleContractPeekClose(180);
  });
}
if (typeof document !== 'undefined' && !document.documentElement?.dataset?.contractPeekDocBound) {
  if (document.documentElement?.dataset) {
    document.documentElement.dataset.contractPeekDocBound = '1';
  }
  document.addEventListener('pointerdown', e => {
    const pop = $('contract-peek-popover');
    if (!pop || !pop.classList.contains('is-open')) return;
    const target = e.target;
    if (target?.closest?.('#contract-peek-popover') || target?.closest?.('#btn-header-contract-peek') || target?.closest?.('#kw-tooltip')) {
      return;
    }
    closeContractPeekPopover();
  });
}

export function closeAllOverlays() {
  overlayHooks.onCloseMapPeek?.({ silent: true });
  closeContractPeekPopover();
  dismissCenterAcquireOverlays();
  hideKwTooltip();
  closeSystemMenu();
  closeClearRewardModal();
  closeCardSelectModal();
  closeSkillSelectModal();
  setDisp('pile-modal', 'none');
  setDisp('play-guide-modal', 'none');
  setDisp('confirm-guide-reset-modal', 'none');
  setDisp('confirm-quit-modal', 'none');
  setDisp('confirm-retire-modal', 'none');
  setDisp('confirm-sim-start-modal', 'none');
  setDisp('confirm-sim-abort-modal', 'none');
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
      closeContractPeekPopover();
      const isSimMode = !gameState.isTutorialMode && Number(gameState.runDifficulty) === 0;
      const suspendBtn = $('btn-sys-suspend');
      if (suspendBtn) {
        suspendBtn.style.display = (gameState.isTutorialMode || isSimMode) ? 'none' : 'flex';
      }
      const retireBtn = $('btn-sys-retire');
      if (retireBtn) {
        retireBtn.innerHTML = gameState.isTutorialMode
          ? `${getIconSVG('retire', 'inline-ui-icon')}タイトルに戻る`
          : (isSimMode ? `${getIconSVG('retire', 'inline-ui-icon')}テスト中断` : `${getIconSVG('retire', 'inline-ui-icon')}リタイアしてホームに戻る`);
      }
      const retryBtn = $('btn-sys-retry');
      if (retryBtn) {
        const canShowRetry = !gameState.isMapMode;
        retryBtn.style.display = canShowRetry ? 'flex' : 'none';
        if (gameState.isTutorialMode || isSimMode) {
          retryBtn.innerHTML = `${getIconSVG('retry', 'inline-ui-icon')}リトライ`;
        } else {
          const rc = Number(gameState.retryCount) || 0;
          retryBtn.innerHTML = rc >= 4
            ? `${getIconSVG('retry', 'inline-ui-icon')}リトライ（XP報酬 0）`
            : `${getIconSVG('retry', 'inline-ui-icon')}リトライ（XP -30%）`;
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
  kwTitleEl.innerHTML = formatDisplayNameHtml(el.dataset.tipTitle || '');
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
  '状態異常': '!',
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

export function formatEffectHtml(text, { breakTrailingKeywords = false } = {}) {
  const src = String(text || '');
  const renderKw = (kw) => {
    const meta = KEYWORD_META_MAP[kw];
    if (!meta) return `<span class="pile-kw">${kw}</span>`;
    const colorStyle = meta['配色'] ? ` style="color:${meta['配色']}"` : '';
    return `<span class="kw-badge pile-kw" data-kw="${kw}"${colorStyle}>${kw}</span>`;
  };
  if (breakTrailingKeywords) {
    const m = src.match(/^(.*?\S)\s*((?:【[^】]+】)+)$/);
    if (m) {
      const body = m[1].replace(/(【[^】]+】)/g, renderKw);
      const trailing = m[2].replace(/(【[^】]+】)/g, renderKw);
      return `${body}<br>${trailing}`;
    }
  }
  return src.replace(/(【[^】]+】)/g, renderKw);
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

function syncSelectModalHeaderState() {
  const isClearRewardOpen = clearRewardModal?.style.display === 'flex';
  const isOpen =
    isClearRewardOpen ||
    skillSelectModal?.style.display === 'flex' ||
    cardSelectModal?.style.display === 'flex';
  if (typeof document === 'undefined' || !document.body) return;
  document.body.classList.toggle('select-modal-open', isOpen);
  document.body.classList.toggle('clear-reward-open', isClearRewardOpen);
  if (isOpen) {
    const headerEl = $('header');
    const h = typeof headerEl?.getBoundingClientRect === 'function'
      ? Math.ceil(headerEl.getBoundingClientRect().height)
      : 0;
    document.documentElement?.style?.setProperty?.('--select-modal-header-offset', `${h > 0 ? h : 57}px`);
  }
  syncHeaderMapPeekButton();
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !window.__selectModalHeaderResizeBound) {
  window.__selectModalHeaderResizeBound = true;
  window.addEventListener('resize', () => {
    if (document.body?.classList.contains('select-modal-open')) {
      syncSelectModalHeaderState();
    }
  });
}

export function closeSkillSelectModal() {
  hideKwTooltip();
  isSkillOrbFlying = false;
  skillSelectGrid?.classList?.remove('is-orb-locked');
  if (skillSelectSkip) skillSelectSkip.disabled = false;
  skillSelectModal.style.display = 'none';
  skillSelectGrid.innerHTML = '';
  gameState.skillSelectSkipHandler = null;
  syncSelectModalHeaderState();
}

export function openSkillDraftModal({
  title = null,
  sub = '獲得するスキルを1つ選んでください（スキップ可）',
  onComplete = null,
  choices: presetChoices = null,
  isSkippable = true,
  tempRareBonus = undefined,
  advanceRate = true,
  recordPick = true,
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
  const actualTitle = title || `${getIconSVG('skill')}スキルを選択`;
  skillSelectTitle.innerHTML = actualTitle;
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
      overlayHooks.acquireSkill(chosen, (gained, got) => {
        if (gained && recordPick) {
          const acquired = got || chosen;
          if (acquired?.id !== undefined && acquired?.id !== null) {
            overlayHooks.onPick?.({ skillIds: [acquired.id] });
          }
        }
        onComplete?.(gained ? (got || chosen) : null);
      });
    }, true));
  });
  skillSelectModal.style.display = 'flex';
  syncSelectModalHeaderState();
}

export function openSkillReplaceModal(newSkill, onDone = null, options = {}) {
  hideKwTooltip();
  closeSystemMenu();
  skillSelectTitle.innerHTML = `${getIconSVG('replace')}スキル入れ替え（最大${MAX_SKILLS}個まで）`;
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
      options?.onCommitted?.(newSkill);
      overlayHooks.showMessage(`スキル『${oldSk['スキル名']}』を『${newSkill['スキル名']}』に入れ替えました`);
      let doneNotified = false;
      const notifyDoneOnce = () => {
        if (doneNotified) return;
        doneNotified = true;
        onDone?.(true, newSkill);
      };
      playCenterDestroySkillEffect(oldSk, {
        title: `${getIconSVG('remove')}スキル破棄`,
        holdMs: 280,
        durationMs: 650,
        onDone: () => {
          void playCenterAcquireSkillEffect(newSkill, {
            title: `${getIconSVG('skill')}スキル獲得`,
            holdMs: 620,
            onDone: () => {
              flashSkillHUD(newSkill.id);
              playSkillAcquireSound();
              notifyDoneOnce();
            },
          });
        },
        onCancel: () => {
          flashSkillHUD(newSkill.id);
          notifyDoneOnce();
        },
      });
    }, false));
  });
  skillSelectModal.style.display = 'flex';
  syncSelectModalHeaderState();
}

export function openSkillRemoveModal(onDone = null, isCancellable = true, options = null) {
  if (!gameState.ownedSkills.length) {
    overlayHooks.showMessage('削除できる所持スキルがありません', true);
    onDone?.(null);
    return;
  }
  hideKwTooltip();
  closeSystemMenu();
  skillSelectTitle.innerHTML = `${getIconSVG('remove')}スキルを1つ削除`;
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
      options?.onCommitted?.(sk);
      overlayHooks.showMessage(`スキル『${sk['スキル名']}』を削除しました`);
      let doneNotified = false;
      const notifyDoneOnce = () => {
        if (doneNotified) return;
        doneNotified = true;
        onDone?.(sk);
      };
      playCenterDestroySkillEffect(sk, {
        onDone: notifyDoneOnce,
        onCancel: notifyDoneOnce,
      });
    }));
  });
  skillSelectModal.style.display = 'flex';
  syncSelectModalHeaderState();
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
                            <span style="position:relative;z-index:2;display:inline-flex;align-items:center;justify-content:center;">${isStatus ? '<svg width="20" height="20" style="width:1.1em;height:1.1em;display:block" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>' : symbol}</span>
                        </div>
                    </div>
                    <div class="pile-card-eff"><div>${formatEffectHtml(card['効果'], { breakTrailingKeywords: true })}</div></div>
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
const cmpUid = (a, b) => {
  const ua = String(a?.uid ?? '');
  const ub = String(b?.uid ?? '');
  return ua < ub ? -1 : ua > ub ? 1 : 0;
};

export function openPileModal(type) {
  if (type === 'discard' && clearRewardModal?.style.display === 'flex') return;
  overlayHooks.onCloseMapPeek?.({ silent: true });
  playSE('normal_10');
  hideKwTooltip();
  closeSystemMenu();
  pileModalGrid.innerHTML = '';
  const isDraw = type === 'draw';
  const showOwnedDeck = gameState.isMapMode || clearRewardModal?.style.display === 'flex';
  const list = isDraw ? (showOwnedDeck ? normalizeDeckEntries(gameState.persistentDeck).map((entry, idx) => createCardInstance(entry.cardId, idx + 1, entry)).sort(compareCardsBySortOrder) : [...gameState.drawPile].sort((a, b) => compareCardsBySortOrder(a, b) || cmpUid(a, b))) : [...gameState.discardPile].reverse();
  pileModalTitle.innerHTML = isDraw ? (showOwnedDeck ? `${getIconSVG('deck')} 現在のデッキ一覧（全 ${gameState.persistentDeck.length}枚）` : `${getIconSVG('deck')} 山札の内容（残り ${gameState.drawPile.length}枚）`) : `${getIconSVG('remove')} 捨て札の内容（${gameState.discardPile.length}枚）`;
  pileModalTitle.style.color = isDraw ? '#00ffff' : '#ff9ff3';
  pileModalSub.innerText = isDraw ? (showOwnedDeck ? '※現在の所持デッキを種類・系統順で表示しています' : '※ドロー順が分からないよう種類・系統順で表示しています（実際の山札はシャッフルされています）') : '※最近捨てられたカードから順に表示しています（山札が尽きるとシャッフルして山札に戻ります）';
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

function ensureCardSelectConfirmBtn() {
  let btn = $('card-select-confirm');
  if (btn) return btn;
  const cancelBtn = $('card-select-cancel');
  if (!cancelBtn || !cancelBtn.parentElement) return null;
  btn = document.createElement('button');
  btn.id = 'card-select-confirm';
  btn.type = 'button';
  btn.className = cancelBtn.className || 'btn';
  Object.assign(btn.style, {
    display: 'none',
    marginRight: '10px',
    background: 'linear-gradient(135deg, rgba(14, 165, 233, 0.92), rgba(6, 182, 212, 0.92))',
    borderColor: '#38bdf8',
    color: '#ffffff',
    fontWeight: '900',
    boxShadow: '0 0 14px rgba(56, 189, 248, 0.45)',
  });
  cancelBtn.parentElement.insertBefore(btn, cancelBtn);
  return btn;
}

export function closeCardSelectModal() {
  hideKwTooltip();
  isRewardCardOrbFlying = false;
  cardSelectGrid.classList?.remove('is-orb-locked');
  const confirmBtn = $('card-select-confirm');
  if (confirmBtn) {
    confirmBtn.style.display = 'none';
    confirmBtn.disabled = true;
    confirmBtn.onclick = null;
  }
  const cancelBtn = $('card-select-cancel');
  if (cancelBtn) {
    cancelBtn.style.display = '';
    cancelBtn.disabled = false;
  }
  cardSelectModal.style.display = 'none';
  cardSelectGrid.innerHTML = '';
  gameState.cardSelectCancelHandler = null;
  syncSelectModalHeaderState();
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
  onMultiSelect = null,
  onCancel,
  selectCount = 1,
  isRewardMode = false,
  selectable = true,
  isCancellable = true
}) {
  hideKwTooltip();
  closeSystemMenu();
  const targetCount = max(1, Math.floor(Number(selectCount) || 1));
  const isMultiMode = !isRewardMode && selectable && targetCount > 1 && typeof onMultiSelect === 'function';
  const confirmBtn = ensureCardSelectConfirmBtn();
  if (confirmBtn) {
    confirmBtn.style.display = isMultiMode ? '' : 'none';
    confirmBtn.disabled = true;
    confirmBtn.onclick = null;
  }
  // キャンセル不可の場合はキャンセルボタンを隠す（選択不能で詰まないよう、selectable=false 時は常に表示）
  $('card-select-cancel').style.display = (isCancellable || !selectable) ? '' : 'none';
  cardSelectTitle.innerHTML = title;
  cardSelectSub.innerText = sub;
  cardSelectGrid.innerHTML = '';
  cardSelectGrid.className = isRewardMode ? 'reward-choice-grid' : 'pile-grid';
  gameState.cardSelectCancelHandler = onCancel;

  if (isMultiMode) {
    const selectedEntries = [];
    const syncMultiSelectUI = () => {
      selectedEntries.forEach((entry, orderIdx) => {
        entry.el.style.position = 'relative';
        entry.el.style.outline = '3px solid #38bdf8';
        entry.el.style.boxShadow = '0 0 0 2px rgba(56, 189, 248, 0.9), 0 0 22px rgba(56, 189, 248, 0.7)';
        entry.el.style.transform = 'translateY(-6px)';
        let badge = entry.el.querySelector('.multi-select-order-badge');
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'multi-select-order-badge';
          Object.assign(badge.style, {
            position: 'absolute',
            top: '-10px',
            left: '-10px',
            width: '28px',
            height: '28px',
            borderRadius: '999px',
            background: '#0ea5e9',
            border: '2px solid #e0f2fe',
            color: '#ffffff',
            fontWeight: '900',
            fontSize: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 12px rgba(56, 189, 248, 0.9)',
            pointerEvents: 'none',
            zIndex: '20',
          });
          entry.el.appendChild(badge);
        }
        badge.textContent = String(orderIdx + 1);
      });
      if (confirmBtn) {
        const ready = selectedEntries.length === targetCount;
        confirmBtn.disabled = !ready;
        confirmBtn.style.opacity = ready ? '1' : '0.45';
        confirmBtn.style.cursor = ready ? 'pointer' : 'not-allowed';
        confirmBtn.textContent = `選択確定 (${selectedEntries.length} / ${targetCount})`;
      }
    };
    const clearEntryStyle = (el) => {
      el.style.outline = '';
      el.style.boxShadow = '';
      el.style.transform = '';
      el.querySelector('.multi-select-order-badge')?.remove();
    };

    items.forEach(({ cardData, ref }) => {
      const cardEl = createModalCardElement(cardData, true, null);
      cardEl.onclick = () => {
        const existingIdx = selectedEntries.findIndex(e => e.el === cardEl);
        if (existingIdx >= 0) {
          playClickSound();
          selectedEntries.splice(existingIdx, 1);
          clearEntryStyle(cardEl);
          syncMultiSelectUI();
          return;
        }
        if (selectedEntries.length >= targetCount) {
          playSE('error');
          return;
        }
        playSelectSound();
        selectedEntries.push({ ref, cardData, el: cardEl });
        syncMultiSelectUI();
      };
      cardSelectGrid.appendChild(cardEl);
    });

    if (confirmBtn) {
      confirmBtn.onclick = () => {
        if (selectedEntries.length !== targetCount) return;
        playSelectSound();
        const refs = selectedEntries.map(e => e.ref);
        const datas = selectedEntries.map(e => e.cardData);
        const cb = onMultiSelect;
        closeCardSelectModal();
        cb(refs, datas);
      };
    }
    syncMultiSelectUI();
  } else {
    items.forEach(({ cardData, ref }) => {
      const handleChoose = () => {
        const cb = onSelect;
        closeCardSelectModal();
        if (isRewardMode && cardData?.id !== undefined && cardData?.id !== null) {
          overlayHooks.onPick?.({ cardIds: [cardData.id] });
        }
        cb(ref, cardData);
      };
      cardSelectGrid.appendChild(isRewardMode ? createRewardCanvasCardElement(cardData, handleChoose) : createModalCardElement(cardData, selectable, handleChoose));
    });
  }
  if (isRewardMode && Array.isArray(items) && items.length > 0) {
    overlayHooks.onEncounter?.({ cardIds: items.map(it => it.cardData?.id).filter(id => id !== undefined && id !== null) });
  }
  cardSelectModal.style.display = 'flex';
  cardSelectModal.scrollTop = 0;
  syncSelectModalHeaderState();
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
    title: isDouble ? `${getIconSVG('card')}カード報酬（残り${remainingRewards}回）` : `${getIconSVG('card')}カード報酬 - デッキに1枚追加`,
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
  title = null,
  sub = 'デッキから永続的に削除するカードを1枚選んでください（スキップ可）',
  onCommitted = null,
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
  })).sort((a, b) => compareCardsBySortOrder(a.cardData, b.cardData));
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
  const actualTitle = title || `${getIconSVG('remove')}メモリリリース - デッキからカードを1枚削除`;
  openCardSelectModal({
    title: actualTitle,
    sub: canRemove ? sub : '【注意】デッキが1枚以下のため、カードを削除できません（規約R6）',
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
        onCommitted?.(cardData);
        playCenterDestroyCardEffect(cardData, {
          onDone: () => finishOnce(cardData),
          onCancel: () => finishOnce(cardData),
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
    overlayHooks.showMessage(`セーフゾーンでHPを${actual}回復しました`);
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

function renderRewardVectorIcon(iconOrType) {
  if (iconOrType && REWARD_VECTOR_SVGS[iconOrType]) {
    return REWARD_VECTOR_SVGS[iconOrType];
  }
  return `<span>${iconOrType || ''}</span>`;
}

function formatRewardBonusLogHtml(text) {
  const raw = String(text ?? '');
  if (raw.includes('引き直し')) {
    return `<div class="reward-bonus-line"><span class="reward-bonus-icon" aria-hidden="true">${REWARD_VECTOR_SVGS.reload}</span><span>${raw}</span></div>`;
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
  closeContractPeekPopover();
  overlayHooks.onCloseMapPeek?.({ silent: true });
  if (clearRewardModal) {
    clearRewardModal.classList?.remove('is-open');
    clearRewardModal.style.display = 'none';
  }
  if (clearRewardList) clearRewardList.innerHTML = '';
  gameState.clearRewardOnProceed = null;
  syncSelectModalHeaderState();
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
          }, row);
        };
      }
      clearRewardList.appendChild(row);
    });
    const hasUnclaimed = rewards.some(r => !r.claimed);
    clearRewardProceedBtn.innerText = gameState.currentMapNodeId ? (hasUnclaimed ? '残りを取得せずマップへ戻る ➔' : 'マップへ戻る ➔') : (hasUnclaimed ? '残りを取得せず次へ進む ➔' : '次のステージへ進む ➔');
  };
  renderList();
  clearRewardModal.style.display = 'flex';
  syncSelectModalHeaderState();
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
  skillSelectTitle.innerHTML = `${getIconSVG('skill')}ステージクリア報酬 - スキル報酬選択`;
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
      let claimedNotified = false;
      const notifyClaimedOnce = got => {
        if (claimedNotified) return;
        claimedNotified = true;
        const acquired = got || chosen;
        if (acquired?.id !== undefined && acquired?.id !== null) {
          overlayHooks.onPick?.({ skillIds: [acquired.id] });
        }
        onChosen?.(acquired);
      };
      overlayHooks.acquireSkill(
        chosen,
        (gained, got) => {
          if (gained) notifyClaimedOnce(got);
        },
        { onCommitted: got => notifyClaimedOnce(got) }
      );
    }, true));
  });
  skillSelectModal.style.display = 'flex';
  syncSelectModalHeaderState();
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
  const confirmSimAbortEl = $('confirm-sim-abort-modal');
  if (confirmSimAbortEl && confirmSimAbortEl.style.display === 'flex') {
    playSE('normal_10');
    confirmSimAbortEl.style.display = 'none';
    return true;
  }
  const confirmSimStartEl = $('confirm-sim-start-modal');
  if (confirmSimStartEl && confirmSimStartEl.style.display === 'flex') {
    playSE('normal_10');
    confirmSimStartEl.style.display = 'none';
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
  if (pileModal.style.display === 'flex') {
    playSE('normal_10');
    hideKwTooltip();
    pileModal.style.display = 'none';
    return true;
  }
  if (gameState.isMapPeekOpen) {
    playSE('normal_10');
    overlayHooks.onCloseMapPeek?.();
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
  const confirmGuideResetEl = $('confirm-guide-reset-modal');
  if (confirmGuideResetEl && confirmGuideResetEl.style.display === 'flex') {
    playSE('normal_10');
    confirmGuideResetEl.style.display = 'none';
    return true;
  }
  const playGuideEl = $('play-guide-modal');
  if (playGuideEl && playGuideEl.style.display === 'flex') {
    playSE('normal_10');
    closePlayGuideModal();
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
    if (box.classList.contains('is-visible')) {
      box.classList.add('is-meta-ghost');
    }
  });

  document.addEventListener('pointermove', (e) => {
    if (!box.classList.contains('is-meta-ghost')) return;
    if (!box.classList.contains('is-visible') || box.style.display === 'none') {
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
  if (!euclidResizeBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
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

  const isPeekHidden = Boolean(gameState.isMapPeekOpen);
  if (isPeekHidden) {
    gameState.mapPeekSavedEuclidVisible = true;
    box.style.display = 'none';
    box.classList.remove('is-visible');
  } else {
    box.style.display = 'flex';
    void box.offsetWidth;
    box.classList.add('is-visible');
  }

  const forceFear = layout === 'battle' && gameState.currentPhase !== PHASE.CLEARED && isBattleTurnOvertime();
  if (!isPeekHidden) {
    startEuclidAvatarLoop();
  }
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
  gameState.mapPeekSavedEuclidVisible = false;
  clearEuclidTimers();
  stopEuclidAvatarLoop();
  const box = $('euclid-comm-box');
  if (!box) return;
  box.classList.remove('is-visible', 'is-fading-out', 'is-meta-ghost');
  box.style.display = 'none';
}

export function suspendEuclidForMapPeek() {
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.add('is-map-peek-open');
  }
  const box = $('euclid-comm-box');
  if (!box) return;
  const wasVisible = box.style.display !== 'none' && box.style.display !== '';
  if (wasVisible) {
    gameState.mapPeekSavedEuclidVisible = true;
  }
  clearEuclidTimers();
  stopEuclidAvatarLoop();
  box.classList.remove('is-visible', 'is-fading-out', 'is-meta-ghost');
  box.style.display = 'none';
}

export function restoreEuclidAfterMapPeek() {
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.remove('is-map-peek-open');
  }
  const shouldRestore = Boolean(gameState.mapPeekSavedEuclidVisible);
  gameState.mapPeekSavedEuclidVisible = false;
  if (!shouldRestore) return;
  if (gameState.currentPhase === PHASE.TITLE || gameState.currentPhase === PHASE.CLEARED) return;

  const box = $('euclid-comm-box');
  if (!box) return;
  box.classList.remove('is-fading-out', 'is-meta-ghost');
  box.style.display = 'flex';
  void box.offsetWidth;
  box.classList.add('is-visible');
  if (box.classList.contains('layout-battle') && isBattleTurnOvertime()) {
    applyEuclidBoxExpression('FEAR');
  }
  startEuclidAvatarLoop();
}

/**
 * ユークリッドアバターの Lite 描画モードを切り替える
 * @param {boolean} isLite
 */
export function setEuclidAvatarLiteMode(isLite) {
  euclidAvatarLiteMode = Boolean(isLite);
  const commOverlay = $('comm-dialogue-overlay');
  if (commOverlay) commOverlay.classList.toggle('is-lite', euclidAvatarLiteMode);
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
const centerDestroyQueue = [];
let activeCenterDestroyDrainToken = 0;
let centerDestroyQueueGen = 0;

async function drainCenterDestroyQueue() {
  if (activeCenterDestroyDrainToken !== 0) return;
  const myToken = centerDestroyQueueGen + 1;
  activeCenterDestroyDrainToken = myToken;
  try {
    while (centerDestroyQueue.length > 0 && activeCenterDestroyDrainToken === myToken) {
      const item = centerDestroyQueue.shift();
      try {
        await item.run();
      } catch {
        // 1件のエラーで後続キューを止めない
      } finally {
        item.resolve();
      }
    }
  } finally {
    if (activeCenterDestroyDrainToken === myToken) {
      activeCenterDestroyDrainToken = 0;
      if (centerDestroyQueue.length > 0) {
        void drainCenterDestroyQueue();
      }
    }
  }
}

function enqueueCenterDestroyEffect(runFn, onCancel = null) {
  const myGen = centerDestroyQueueGen;
  return new Promise(resolve => {
    centerDestroyQueue.push({
      gen: myGen,
      run: () => {
        if (myGen !== centerDestroyQueueGen) {
          onCancel?.();
          return Promise.resolve();
        }
        return Promise.resolve(runFn());
      },
      onCancel,
      resolve,
    });
    void drainCenterDestroyQueue();
  });
}

export function dismissCenterAcquireOverlays() {
  centerDestroyQueueGen += 1;
  activeCenterDestroyDrainToken = 0;
  const pending = centerDestroyQueue.splice(0, centerDestroyQueue.length);
  for (const item of pending) {
    try {
      item.onCancel?.();
    } catch {
      // ignore cancel errors
    }
    item.resolve();
  }
  for (const cleanup of Array.from(activeCenterAcquireCleanups)) {
    try {
      cleanup(true);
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
  title = `${getIconSVG('card')}カード獲得`,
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
    titleEl.innerHTML = title;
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
  title = `${getIconSVG('skill')}スキル獲得`,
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
    titleEl.innerHTML = title;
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
  const titleLines = wrapCanvasNameLines(ctx, skill?.['スキル名'] || '', w - 28, 2);
  const titleTopY = titleLines.length === 1 ? 154 : 144;
  titleLines.forEach((line, i) => {
    ctx.fillText(line, cx, titleTopY + i * 21);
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
  title = `${getIconSVG('remove')}カード削除`,
  glowColor = 'rgba(248, 113, 113, 0.7)',
  holdMs = 320,
  durationMs = 700,
  onDone = null,
  onCancel = null,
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
    titleEl.innerHTML = title;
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
    const cleanup = (isCanceled = false) => {
      if (finished) return;
      finished = true;
      if (rafId != null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      timers.forEach(t => clearTimeout(t));
      activeCenterAcquireCleanups.delete(cleanup);
      overlay.classList.remove('is-visible');
      if (!isCanceled) {
        try {
          onDone?.();
        } catch (err) {
          console.error('[playCenterDestroyCanvasEffect] onDone failed:', err);
        } finally {
          setTimeout(() => {
            try {
              overlay.remove();
            } finally {
              resolve();
            }
          }, 180);
        }
      } else {
        try {
          onCancel?.();
        } catch (err) {
          console.error('[playCenterDestroyCanvasEffect] onCancel failed:', err);
        } finally {
          try {
            overlay.remove();
          } finally {
            resolve();
          }
        }
      }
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
 * 状態異常カード「データ侵食」（ID 105）ドロー時の演出を画面中央で再生する。
 * - 変化対象がある場合：データ侵食と変化対象カードを中央に並べて表示 → データ侵食を侵食破壊 → 変化対象カードが赤く光って変化後のカードに変化 → 右方向へ飛び出して手札右端へ入る
 * - 変化対象がない場合（不発時）：データ侵食のみ中央に表示して侵食破壊
 * @param {{ erodeCard: object|number, oldCard?: object|number|null, newCard?: object|number|null, onDone?: () => void }} params
 * @returns {Promise<void>}
 */
export function playDataErosionEffect({
  erodeCard,
  oldCard = null,
  newCard = null,
  onDone = null,
  onCancel = null,
} = {}) {
  const erodeNorm = normalizeDisplayCard(erodeCard);
  const oldNorm = oldCard ? normalizeDisplayCard(oldCard) : null;
  const newNorm = newCard ? normalizeDisplayCard(newCard) : null;

  if (!erodeNorm || typeof document === 'undefined' || !document.body) {
    onDone?.();
    return Promise.resolve();
  }

  if (!oldNorm || !newNorm) {
    return playCenterDestroyCardEffect(erodeNorm, {
      title: `${getIconSVG('warning')}データ侵食（不発・破壊）`,
      holdMs: 320,
      durationMs: 680,
      onDone,
      onCancel,
    });
  }

  return enqueueCenterDestroyEffect(() => new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'center-destroy-overlay data-erosion-overlay';

    const panel = document.createElement('div');
    panel.className = 'center-destroy-panel';

    const titleEl = document.createElement('div');
    titleEl.className = 'center-destroy-title';
    titleEl.innerHTML = `${getIconSVG('warning')}データ侵食`;

    const stage = document.createElement('div');
    stage.className = 'data-erosion-stage';

    const cardWidthCss = 'clamp(160px, 21vw, 240px)';
    const erodeW = 180;
    const erodeH = 270;

    const createdTextures = [];
    const makeCardCanvas = (card) => {
      if (typeof overlayHooks.createCyberCardTexture === 'function') {
        const { tex } = overlayHooks.createCyberCardTexture(card, { useEffectiveCost: false });
        if (tex) createdTextures.push(tex);
        return tex?.image || null;
      }
      return null;
    };

    const erodeSrcCanvas = makeCardCanvas(erodeNorm);
    const oldSrcCanvas = makeCardCanvas(oldNorm);
    const newSrcCanvas = makeCardCanvas(newNorm);

    // 左：データ侵食カード（侵食破壊対象）
    const erodeSlot = document.createElement('div');
    erodeSlot.className = 'data-erosion-slot is-erode-source';
    erodeSlot.style.width = cardWidthCss;
    const erodeCanvas = document.createElement('canvas');
    erodeCanvas.className = 'center-destroy-canvas';
    erodeCanvas.width = erodeW;
    erodeCanvas.height = erodeH;
    erodeCanvas.style.width = '100%';
    erodeCanvas.style.aspectRatio = '2 / 3';
    erodeCanvas.style.setProperty('--destroy-glow', 'rgba(255, 42, 133, 0.8)');
    const eCtx = erodeCanvas.getContext('2d', { willReadFrequently: true });
    if (eCtx) {
      if (erodeSrcCanvas) {
        eCtx.drawImage(erodeSrcCanvas, 0, 0, erodeW, erodeH);
      } else {
        eCtx.fillStyle = '#fb7185';
        eCtx.fillRect(0, 0, erodeW, erodeH);
      }
    }
    erodeSlot.appendChild(erodeCanvas);

    // 中央矢印
    const arrowEl = document.createElement('div');
    arrowEl.className = 'data-erosion-arrow';
    arrowEl.textContent = '▶';

    // 右：変化対象カード（赤く光って変化後カードに切り替わり右へスライドアウト）
    const targetSlot = document.createElement('div');
    targetSlot.className = 'data-erosion-slot is-transform-target';
    targetSlot.style.width = cardWidthCss;
    const targetCardWrap = document.createElement('div');
    targetCardWrap.className = 'data-erosion-target-card';
    const targetCanvas = document.createElement('canvas');
    targetCanvas.className = 'data-erosion-target-canvas';
    targetCanvas.width = 400;
    targetCanvas.height = 600;
    const tCtx = targetCanvas.getContext('2d');
    const drawTarget = (src) => {
      if (!tCtx) return;
      tCtx.clearRect(0, 0, 400, 600);
      if (src) {
        tCtx.drawImage(src, 0, 0, 400, 600);
      } else {
        tCtx.fillStyle = '#38bdf8';
        tCtx.fillRect(0, 0, 400, 600);
      }
    };
    drawTarget(oldSrcCanvas);
    const flashEl = document.createElement('div');
    flashEl.className = 'data-erosion-red-flash';
    targetCardWrap.appendChild(targetCanvas);
    targetCardWrap.appendChild(flashEl);
    targetSlot.appendChild(targetCardWrap);

    stage.appendChild(erodeSlot);
    stage.appendChild(arrowEl);
    stage.appendChild(targetSlot);
    panel.appendChild(titleEl);
    panel.appendChild(stage);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    const particleCanvas = document.createElement('canvas');
    particleCanvas.className = 'center-destroy-particles';
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    particleCanvas.width = Math.round(vw * dpr);
    particleCanvas.height = Math.round(vh * dpr);
    const pCtx = particleCanvas.getContext('2d');
    if (pCtx) pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    overlay.appendChild(particleCanvas);

    let finished = false;
    let rafId = null;
    const timers = [];

    const cleanup = (isCanceled = false) => {
      if (finished) return;
      finished = true;
      timers.forEach(id => clearTimeout(id));
      timers.length = 0;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
      try {
        createdTextures.forEach((tex) => {
          try { tex?.dispose?.(); } catch { /* ignore */ }
        });
        createdTextures.length = 0;
        overlay.remove();
        activeCenterAcquireCleanups.delete(cleanup);
        if (!isCanceled) onDone?.();
        else onCancel?.();
      } catch (err) {
        console.error('[playDataErosionEffect] cleanup failed:', err);
      } finally {
        resolve();
      }
    };
    activeCenterAcquireCleanups.add(cleanup);

    requestAnimationFrame(() => {
      if (!finished) overlay.classList.add('is-visible');
    });

    const destroyStartMs = 340;
    const destroyDurMs = 640;
    const glowStartMs = destroyStartMs + destroyDurMs; // 980ms
    const swapAtMs = glowStartMs + 300;                // 1280ms
    const exitStartMs = glowStartMs + 660;             // 1640ms
    const exitDurMs = 360;                             // 2000ms

    // Phase 2: データ侵食カードの侵食ディゾルブ＋パーティクル
    timers.push(setTimeout(() => {
      if (finished) return;
      playDestroySound();
      if (!eCtx) return;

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

      const rect = erodeCanvas.getBoundingClientRect();
      const cols = 18;
      const rows = 26;
      const particles = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const u = (c + 0.5) / cols;
          const v = (r + 0.5) / rows;
          const px = Math.floor(u * (erodeW - 1));
          const py = Math.floor(v * (erodeH - 1));
          const pIdx = (py * erodeW + px) * 4;
          const cr = Math.min(255, Math.round(pixels[pIdx] * 0.7 + 90));
          const cg = Math.min(255, Math.round(pixels[pIdx + 1] * 0.55 + 32));
          const cb = Math.min(255, Math.round(pixels[pIdx + 2] * 0.65 + 48));
          particles.push({
            x: rect.left + u * rect.width,
            y: rect.top + v * rect.height,
            vx: (Math.random() - 0.45) * 78,
            vy: -36 - Math.random() * 88,
            delay: thresholds[py * erodeW + px] * 0.65,
            size: 3 + Math.random() * 3.2,
            color: `rgb(${cr},${cg},${cb})`,
            phase: (r * cols + c) * 0.7,
          });
        }
      }

      targetSlot.classList.add('is-danger-pulse');
      const dStart = performance.now();
      const stepDestroy = (now) => {
        if (finished) return;
        const p = Math.min(1, (now - dStart) / destroyDurMs);
        const erodeProgress = p * 1.35;
        for (let i = 0; i < erodeW * erodeH; i++) {
          const delta = erodeProgress - thresholds[i];
          if (delta > 0) {
            const fade = Math.max(0, 1 - delta * 5.2);
            pixels[i * 4 + 3] = Math.round(origAlpha[i] * fade);
          }
        }
        eCtx.putImageData(imgData, 0, 0);
        const jitterX = p < 0.78 ? Math.sin(p * 64) * 2.8 * (1 - p) : 0;
        const driftY = -p * 12;
        erodeCanvas.style.transform = `translate(${jitterX.toFixed(1)}px, ${driftY.toFixed(1)}px)`;
        erodeCanvas.style.boxShadow = p < 0.75
          ? `0 16px 46px rgba(0,0,0,${(0.8 * (1 - p)).toFixed(2)}), 0 0 ${(34 * (1 - p)).toFixed(1)}px rgba(255,42,133,0.75)`
          : 'none';

        if (pCtx) {
          pCtx.clearRect(0, 0, vw, vh);
          particles.forEach(pt => {
            if (p < pt.delay) return;
            const localT = (p - pt.delay) / Math.max(0.08, 1 - pt.delay);
            if (localT >= 1) return;
            const curX = pt.x + pt.vx * localT + Math.sin(localT * 10 + pt.phase) * 7;
            const curY = pt.y + pt.vy * localT + 14 * localT * localT;
            pCtx.globalAlpha = Math.max(0, 1 - localT * 1.15);
            pCtx.fillStyle = pt.color;
            pCtx.fillRect(curX, curY, pt.size, pt.size);
          });
          pCtx.globalAlpha = 1;
        }

        if (p < 1) {
          rafId = requestAnimationFrame(stepDestroy);
        } else {
          rafId = null;
          if (pCtx) pCtx.clearRect(0, 0, vw, vh);
        }
      };
      rafId = requestAnimationFrame(stepDestroy);
    }, destroyStartMs));

    // Phase 3a: データ侵食消滅後、変化対象カードが中央へ寄りつつ赤く発光
    timers.push(setTimeout(() => {
      if (finished) return;
      erodeSlot.classList.add('is-gone');
      arrowEl.classList.add('is-gone');
      targetSlot.classList.remove('is-danger-pulse');
      targetSlot.classList.add('is-red-glowing');
      stage.classList.add('is-focused-target');
    }, glowStartMs));

    // Phase 3b: 赤発光のピークで変化後のカードへ差し替え
    timers.push(setTimeout(() => {
      if (finished) return;
      drawTarget(newSrcCanvas);
      targetSlot.classList.add('is-transformed');
      playSelectSound();
    }, swapAtMs));

    // Phase 4: 右へ飛び出して手札右端スライドインへバトンタッチ
    timers.push(setTimeout(() => {
      if (finished) return;
      targetSlot.classList.add('is-exiting-right');
      overlay.classList.add('is-fading');
    }, exitStartMs));

    timers.push(setTimeout(() => cleanup(false), exitStartMs + exitDurMs));
    timers.push(setTimeout(() => cleanup(false), exitStartMs + exitDurMs + 500));
  }), onCancel);
}

/**
 * 削除したカードを画面中央に大きく表示し、【破壊】と同様の侵食＆粒子消滅演出を再生する
 * @param {object|number} cardOrId
 * @param {{ title?: string, holdMs?: number, durationMs?: number, onDone?: () => void }} [options]
 * @returns {Promise<void>}
 */
export function playCenterDestroyCardEffect(cardOrId, {
  title = `${getIconSVG('remove')}カード削除`,
  holdMs = 320,
  durationMs = 700,
  onDone = null,
  onCancel = null,
} = {}) {
  const card = normalizeDisplayCard(cardOrId);
  if (!card || typeof document === 'undefined' || !document.body) {
    onDone?.();
    return Promise.resolve();
  }
  return enqueueCenterDestroyEffect(() => {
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
      onCancel,
    });
  }, onCancel);
}

/**
 * 削除したスキルを画面中央に大きく表示し、【破壊】と同様の侵食＆粒子消滅演出を再生する
 * @param {object} skill
 * @param {{ title?: string, holdMs?: number, durationMs?: number, onDone?: () => void }} [options]
 * @returns {Promise<void>}
 */
export function playCenterDestroySkillEffect(skill, {
  title = `${getIconSVG('remove')}スキル削除`,
  holdMs = 320,
  durationMs = 700,
  onDone = null,
  onCancel = null,
} = {}) {
  if (!skill || typeof document === 'undefined' || !document.body) {
    onDone?.();
    return Promise.resolve();
  }
  return enqueueCenterDestroyEffect(() => {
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
      onCancel,
    });
  }, onCancel);
}

// ============================================================================
// プレイガイドモーダル（#play-guide-modal）＆ 初回自動トリガー制御
// ============================================================================

const guideCardDataUrlCache = new Map();

function getGuideProfile() {
  try {
    return overlayHooks.getProfile?.() || loadProfileFromStorage();
  } catch {
    return loadProfileFromStorage();
  }
}

function updateGuideProfile(patch) {
  const cur = getGuideProfile();
  const next = saveProfileToStorage({ ...cur, ...patch });
  try {
    overlayHooks.setProfile?.(next);
  } catch {
    // ignore hook errors
  }
  syncPlayGuideControlsUI();
  return next;
}

export function getAutoGuideArticles() {
  return PLAY_GUIDE_ARTICLES.filter(a => Boolean(a.triggerId));
}

export function isPlayGuideArticleSeen(articleId, profile = null) {
  const prof = profile || getGuideProfile();
  return Array.isArray(prof?.seenPlayGuideIds) && prof.seenPlayGuideIds.includes(articleId);
}

export function markPlayGuideArticleSeen(articleId) {
  if (!articleId) return false;
  const prof = getGuideProfile();
  const seen = Array.isArray(prof?.seenPlayGuideIds) ? [...prof.seenPlayGuideIds] : [];
  if (seen.includes(articleId)) return false;
  seen.push(articleId);
  updateGuideProfile({ seenPlayGuideIds: seen });
  return true;
}

export function resetAllSeenPlayGuides() {
  updateGuideProfile({ seenPlayGuideIds: [] });
}

export function syncPlayGuideControlsUI() {
  try {
    const prof = getGuideProfile();
    const isAuto = prof?.autoPlayGuide !== false;
    const homeChk = $('chk-home-auto-guide');
    if (homeChk) homeChk.checked = isAuto;
    const footerChk = $('guide-footer-auto-toggle');
    if (footerChk) footerChk.checked = isAuto;
  } catch (err) {
    console.warn('[PlayGuide] syncPlayGuideControlsUI error:', err);
  }
}

function getRealCardSampleHtml(articleId) {
  if (typeof overlayHooks.createCyberCardTexture !== 'function') return '';
  const sampleIdsByArticle = {
    guide_card_rarity: [9, 28, 36, 51, 106],
    guide_status_cards: [100, 101, 102, 106],
  };
  const ids = sampleIdsByArticle[articleId];
  if (!ids) return '';
  const items = ids.map(id => {
    const raw = CARD_MASTER.find(c => c.id === id);
    if (!raw) return '';
    let url = guideCardDataUrlCache.get(id);
    if (!url) {
      try {
        const rendered = overlayHooks.createCyberCardTexture(parseCardAttributes(raw), { useEffectiveCost: false });
        url = rendered?.tex?.image?.toDataURL?.() || '';
        if (url) guideCardDataUrlCache.set(id, url);
        rendered?.tex?.dispose?.();
      } catch {
        url = '';
      }
    }
    if (!url) return '';
    return `<div class="guide-real-card-item"><img src="${url}" alt="${raw['カード名']}" /><span class="guide-real-card-caption">${raw['種類']}</span></div>`;
  }).filter(Boolean);
  if (!items.length) return '';
  return `<div class="guide-real-card-strip" aria-label="実際のカード見本">${items.join('')}</div>`;
}

function getRealModelSampleHtml(articleId) {
  if (articleId !== 'guide_supply_capsule') return '';
  if (typeof overlayHooks.startSupplyCapsuleGuidePreview !== 'function') return '';
  return `
    <div class="guide-capsule-model-strip" aria-label="ゲーム中の補給カプセル3Dモデル一覧">
      <div class="guide-capsule-strip-head">IN-GAME 3D MODELS // ゲーム中の補給カプセル</div>
      <div class="guide-capsule-canvas-wrap">
        <canvas id="guide-supply-capsule-canvas" class="guide-capsule-canvas" width="600" height="92"></canvas>
      </div>
      <div class="guide-capsule-caption-grid">
        <div class="guide-capsule-caption-item" style="border-top-color:#10b981">
          <span class="guide-capsule-caption-title" style="color:#6ee7b7">HP回復</span>
          <span class="guide-capsule-caption-sub">+1 HP</span>
        </div>
        <div class="guide-capsule-caption-item" style="border-top-color:#f59e0b">
          <span class="guide-capsule-caption-title" style="color:#fde047">エナジー</span>
          <span class="guide-capsule-caption-sub">+2 EN</span>
        </div>
        <div class="guide-capsule-caption-item" style="border-top-color:#38bdf8">
          <span class="guide-capsule-caption-title" style="color:#7dd3fc">ドロー</span>
          <span class="guide-capsule-caption-sub">2枚ドロー</span>
        </div>
        <div class="guide-capsule-caption-item" style="border-top-color:#d946ef">
          <span class="guide-capsule-caption-title" style="color:#f0abfc">UNDO</span>
          <span class="guide-capsule-caption-sub">+1 UNDO</span>
        </div>
      </div>
    </div>
  `;
}

let guideEuclidAvatar = null;
let guideEuclidRafId = null;
let guideEuclidLastTime = 0;

function stopGuideEuclidAvatarLoop() {
  if (guideEuclidRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(guideEuclidRafId);
    guideEuclidRafId = null;
  }
}

function startGuideEuclidAvatarLoop() {
  stopGuideEuclidAvatarLoop();
  const canvas = $('guide-euclid-avatar-canvas');
  if (!canvas) return;
  try {
    guideEuclidAvatar = new EuclidMeridianAvatar(canvas, 84, 'NORMAL');
    guideEuclidAvatar.resize?.();
    guideEuclidAvatar.triggerFlash?.();
  } catch (err) {
    console.warn('[PlayGuide] EuclidMeridianAvatar init error:', err);
    return;
  }
  if (typeof requestAnimationFrame !== 'function') return;
  guideEuclidLastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const step = (now) => {
    const modal = $('play-guide-modal');
    const activeCanvas = $('guide-euclid-avatar-canvas');
    if (!modal || modal.style.display === 'none' || !activeCanvas || activeCanvas !== canvas) {
      guideEuclidRafId = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - guideEuclidLastTime) / 1000));
    guideEuclidLastTime = now;
    guideEuclidAvatar?.update?.(dt, now / 1000);
    guideEuclidAvatar?.render?.(now / 1000, Boolean(euclidAvatarLiteMode));
    guideEuclidRafId = requestAnimationFrame(step);
  };
  guideEuclidRafId = requestAnimationFrame(step);
}

function getFilteredPlayGuideArticles() {
  const q = String(gameState.guideSearchQuery || '').trim().toLowerCase();
  if (!q) return PLAY_GUIDE_ARTICLES;
  return PLAY_GUIDE_ARTICLES.filter(art => {
    const pool = [
      art.title, art.lead, art.euclidTip || '',
      ...(art.keywords || []),
      ...(art.sections || []).flatMap(s => [
        s.heading || '',
        ...(s.paragraphs || []),
        ...(s.bullets || []),
        ...(s.badges || []).map(b => `${b.title} ${b.body}`),
        ...(s.table ? s.table.rows.flat() : [])
      ])
    ].join(' ').toLowerCase();
    return pool.includes(q);
  });
}

function navigatePlayGuideTo(articleId) {
  const target = PLAY_GUIDE_ARTICLES.find(a => a.id === articleId);
  if (!target) return;
  gameState.currentGuideArticleId = target.id;
  renderPlayGuideNav();
  renderPlayGuideArticle(target.id);
}

function stepPlayGuideArticle(delta) {
  const idx = PLAY_GUIDE_ARTICLES.findIndex(a => a.id === gameState.currentGuideArticleId);
  const nextIdx = idx + delta;
  if (idx >= 0 && nextIdx >= 0 && nextIdx < PLAY_GUIDE_ARTICLES.length) {
    playClickSound();
    navigatePlayGuideTo(PLAY_GUIDE_ARTICLES[nextIdx].id);
  }
}

function renderPlayGuideNav() {
  try {
    const navEl = $('guide-nav-list');
    const mobileSel = $('guide-mobile-select');
    if (!navEl || !mobileSel) return;
    const filtered = getFilteredPlayGuideArticles();
    const prof = getGuideProfile();
    navEl.innerHTML = '';
    mobileSel.innerHTML = '';

    PLAY_GUIDE_CATEGORIES.forEach(cat => {
      const items = filtered.filter(a => a.categoryId === cat.id);
      if (!items.length) return;

      const block = document.createElement('div');
      block.className = 'guide-cat-block';
      const head = document.createElement('div');
      head.className = 'guide-cat-heading';
      head.innerHTML = `<span>${cat.label}</span><span style="opacity:.65;font-size:.62rem">${cat.sub}</span>`;
      block.appendChild(head);

      const optgroup = document.createElement('optgroup');
      optgroup.label = cat.label;

      items.forEach(art => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'guide-nav-btn' + (art.id === gameState.currentGuideArticleId ? ' active' : '');
        btn.dataset.guideId = art.id;
        btn.innerHTML = `<span>${art.title}</span>`;
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          playClickSound();
          navigatePlayGuideTo(art.id);
        });
        block.appendChild(btn);

        const opt = document.createElement('option');
        opt.value = art.id;
        opt.textContent = art.title;
        opt.selected = art.id === gameState.currentGuideArticleId;
        optgroup.appendChild(opt);
      });

      navEl.appendChild(block);
      mobileSel.appendChild(optgroup);
    });

    if (!filtered.length) {
      navEl.innerHTML = '<div style="padding:16px;font-size:.8rem;color:#94a3b8;text-align:center">一致する記事が見つかりませんでした</div>';
    }
  } catch (err) {
    console.warn('[PlayGuide] renderPlayGuideNav error:', err);
  }
}

function renderPlayGuideArticle(articleId) {
  const pane = $('guide-article-pane');
  if (!pane) return;
  try {
    const art = PLAY_GUIDE_ARTICLES.find(a => a.id === articleId) || PLAY_GUIDE_ARTICLES[0];
    if (!art) return;
    const cat = PLAY_GUIDE_CATEGORIES.find(c => c.id === art.categoryId);
    const svgHtml = GUIDE_SVGS[art.id] ? `<div class="guide-visual-card">${GUIDE_SVGS[art.id]}</div>` : '';
    const realCardHtml = getRealCardSampleHtml(art.id);
    const realModelHtml = getRealModelSampleHtml(art.id);
    const warnSvg = getIconSVG('warning', 'inline-ui-icon');

    let html = `
      <div class="guide-article-meta">
        <span class="guide-cat-pill">${cat ? cat.label : ''}</span>
      </div>
      <h2 class="guide-article-title">${art.title}</h2>
      <p class="guide-article-lead">${art.lead}</p>
      ${svgHtml}
      ${realCardHtml}
      ${realModelHtml}
    `;

    (art.sections || []).forEach(sec => {
      html += `<section class="guide-article-section">`;
      if (sec.heading) html += `<h3>${sec.heading}</h3>`;
      (sec.paragraphs || []).forEach(p => { html += `<p>${p}</p>`; });
      if (sec.bullets && sec.bullets.length) {
        html += `<ul class="guide-article-list">` + sec.bullets.map(b => `<li>${b}</li>`).join('') + `</ul>`;
      }
      if (sec.badges && sec.badges.length) {
        html += `<div class="guide-badge-grid">` + sec.badges.map(b => `
          <div class="guide-info-badge-card" style="border-left-color:${b.color}">
            <div class="guide-info-badge-head" style="color:${b.color}">
              <span>${b.title}</span>
              ${b.sub ? `<span class="guide-info-badge-sub">${b.sub}</span>` : ''}
            </div>
            <div class="guide-info-badge-body">${b.body}</div>
          </div>
        `).join('') + `</div>`;
      }
      if (sec.table) {
        html += `<div class="guide-table-wrap"><table class="guide-table"><thead><tr>` +
          sec.table.headers.map(h => `<th>${h}</th>`).join('') +
          `</tr></thead><tbody>` +
          sec.table.rows.map(r => `<tr>` + r.map(c => `<td>${c}</td>`).join('') + `</tr>`).join('') +
          `</tbody></table></div>`;
      }
      html += `</section>`;
    });

    if (art.euclidTip) {
      html += `
        <div class="guide-euclid-tip">
        <div class="guide-euclid-avatar-wrap" aria-hidden="true">
          <canvas id="guide-euclid-avatar-canvas" class="guide-euclid-avatar-canvas" width="84" height="84"></canvas>
        </div>
        <div>
          <div class="guide-euclid-speaker">NAVIGATOR // EUCLID</div>
          <p class="guide-euclid-text">${art.euclidTip}</p>
        </div>
      </div>
      `;
    }

    overlayHooks.stopSupplyCapsuleGuidePreview?.();
    pane.innerHTML = html;
    pane.scrollTop = 0;
    if (realModelHtml) {
      const capsuleCanvas = $('guide-supply-capsule-canvas');
      if (capsuleCanvas) overlayHooks.startSupplyCapsuleGuidePreview?.(capsuleCanvas);
    }
    if (art.euclidTip) {
      startGuideEuclidAvatarLoop();
    } else {
      stopGuideEuclidAvatarLoop();
    }

    const idx = PLAY_GUIDE_ARTICLES.findIndex(a => a.id === art.id);
    const prevBtn = $('guide-prev-btn');
    const nextBtn = $('guide-next-btn');
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx < 0 || idx >= PLAY_GUIDE_ARTICLES.length - 1;
  } catch (err) {
    console.warn('[PlayGuide] renderPlayGuideArticle error:', err);
  }
}

export function openPlayGuideModal(articleId = null, options = {}) {
  const { isAutoTriggered = false } = options;
  const target = PLAY_GUIDE_ARTICLES.find(a => a.id === articleId)
    || PLAY_GUIDE_ARTICLES.find(a => a.id === gameState.currentGuideArticleId)
    || PLAY_GUIDE_ARTICLES[0];
  gameState.currentGuideArticleId = target.id;
  gameState.pendingAutoGuideArticleId = isAutoTriggered ? target.id : null;

  hideKwTooltip();
  closeSystemMenu();

  const modal = $('play-guide-modal');
  if (modal) {
    modal.style.display = 'flex';
  } else {
    setDisp('play-guide-modal', 'flex');
  }
  renderPlayGuideNav();
  renderPlayGuideArticle(target.id);
  syncPlayGuideControlsUI();
}

export function closePlayGuideModal() {
  const modal = $('play-guide-modal');
  if (!modal) return;
  stopGuideEuclidAvatarLoop();
  overlayHooks.stopSupplyCapsuleGuidePreview?.();
  hideKwTooltip();
  modal.style.display = 'none';
  if (gameState.pendingAutoGuideArticleId) {
    markPlayGuideArticleSeen(gameState.pendingAutoGuideArticleId);
    gameState.pendingAutoGuideArticleId = null;
  }
  syncPlayGuideControlsUI();
}

export function triggerPlayGuideEvents(triggerIds) {
  if (gameState.isTutorialMode) return false;
  const ids = Array.isArray(triggerIds) ? triggerIds : [triggerIds];
  const prof = getGuideProfile();
  const unseen = ids
    .map(tid => PLAY_GUIDE_ARTICLES.find(a => a.triggerId === tid))
    .filter(a => a && !isPlayGuideArticleSeen(a.id, prof))
    .sort((a, b) => a.priority - b.priority);

  if (unseen.length === 0) return false;

  if (prof?.autoPlayGuide === false) {
    unseen.forEach(a => markPlayGuideArticleSeen(a.id));
    return false;
  }

  openPlayGuideModal(unseen[0].id, { isAutoTriggered: true });
  return true;
}

let playGuideListenersBound = false;
function bindPlayGuideModalListeners() {
  if (playGuideListenersBound) return;
  const modal = $('play-guide-modal');
  if (!modal) return;
  playGuideListenersBound = true;

  $('btn-sys-play-guide')?.addEventListener('click', (e) => {
    e.stopPropagation();
    playSelectSound();
    openPlayGuideModal();
  });
  $('play-guide-close-top')?.addEventListener('click', (e) => {
    e.stopPropagation();
    playClickSound();
    closePlayGuideModal();
  });
  $('play-guide-close-bottom')?.addEventListener('click', (e) => {
    e.stopPropagation();
    playClickSound();
    closePlayGuideModal();
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      e.stopPropagation();
      playClickSound();
      closePlayGuideModal();
    }
    const navBtn = e.target.closest?.('.guide-nav-btn[data-guide-id]');
    if (navBtn) {
      e.stopPropagation();
      playClickSound();
      navigatePlayGuideTo(navBtn.dataset.guideId);
    }
  });
  $('guide-prev-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepPlayGuideArticle(-1);
  });
  $('guide-next-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    stepPlayGuideArticle(1);
  });
  $('guide-search-input')?.addEventListener('input', (e) => {
    gameState.guideSearchQuery = e.target.value;
    renderPlayGuideNav();
  });
  $('guide-mobile-select')?.addEventListener('change', (e) => {
    playClickSound();
    navigatePlayGuideTo(e.target.value);
  });
  $('guide-footer-auto-toggle')?.addEventListener('change', (e) => {
    playClickSound();
    updateGuideProfile({ autoPlayGuide: Boolean(e.target.checked) });
  });
}

bindPlayGuideModalListeners();
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', bindPlayGuideModalListeners, { once: true });
}

// ============================================================================
// ターン開始時 背面ネオンサインカーブエフェクト
// ============================================================================

let activeTurnWaveRafId = null;

/**
 * ターン開始時の極細ネオンサインカーブエフェクトを停止・消去する
 */
export function stopTurnWaveEffect() {
  if (activeTurnWaveRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(activeTurnWaveRafId);
    activeTurnWaveRafId = null;
  }
  const canvas = $('turn-wave-canvas');
  if (!canvas) return;
  canvas.style.opacity = '0';
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

/**
 * ターン開始時にフォント背面に極細ネオンのサインカーブを描画する
 * うねる -> まっすぐになる -> 左右へ引っ張られて消える
 * @param {{ isWarning?: boolean, isOvertime?: boolean, isLite?: boolean }} [options]
 */
export function playTurnWaveEffect({ isWarning = false, isOvertime = false, isLite = false } = {}) {
  const canvas = $('turn-wave-canvas');
  if (!canvas || typeof requestAnimationFrame !== 'function') return;
  stopTurnWaveEffect();

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = isLite ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.max(320, canvas.clientWidth || window.innerWidth || 1280);
  const cssH = Math.max(120, canvas.clientHeight || 220);
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.opacity = '1';

  const coreColor = isWarning ? '#ffccd2' : '#e6ffff';
  const mainColor = isWarning ? '#ff4757' : '#00d2d3';
  const glowColor = isWarning ? '#c0392b' : '#0984e3';

  const totalMs = 1350;
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const drawWaveSegment = (xStart, xEnd, amp, freq, phase, lineWidth, alpha, strokeStyle, blurPx) => {
    if (xEnd <= xStart || alpha <= 0.005) return;
    const step = isLite ? 6 : 3;
    const midY = cssH * 0.5;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (!isLite && blurPx > 0) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = blurPx;
    }
    ctx.beginPath();
    for (let x = xStart; x <= xEnd; x += step) {
      const nx = x / cssW;
      const edgeEnv = Math.sin(Math.PI * Math.max(0, Math.min(1, nx)));
      const y = midY + Math.sin(nx * freq * Math.PI * 2 + phase) * amp * Math.pow(edgeEnv, 0.45);
      if (x === xStart) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const endNx = xEnd / cssW;
    const endEnv = Math.sin(Math.PI * Math.max(0, Math.min(1, endNx)));
    const endY = midY + Math.sin(endNx * freq * Math.PI * 2 + phase) * amp * Math.pow(endEnv, 0.45);
    ctx.lineTo(xEnd, endY);
    ctx.stroke();
    ctx.restore();
  };

  // 通常時 / 警告時（残り3T以下）/ オーバータイム後 で波高・波長を切り替え
  const baseMainAmp = isOvertime ? 96 : (isWarning ? 64 : 42);
  const baseSubAmp = isOvertime ? 57 : (isWarning ? 38 : 24);
  const mainFreq = isOvertime ? 9.2 : (isWarning ? 4.6 : 2.4);
  const subFreq = isOvertime ? 12.4 : (isWarning ? 6.2 : 3.2);

  const tick = (now) => {
    const elapsed = Math.max(0, now - startMs);
    const p = Math.min(1, elapsed / totalMs);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // 1. 展開（0.00 -> 0.16）: 中央から左右へ広がる
    const expandP = Math.min(1, p / 0.16);
    const expandEase = 1 - Math.pow(1 - expandP, 3);

    // 2. うねり -> まっすぐ（0.00 -> 0.63）: 0.30以降で振幅が0へ収束（約850msで直線化）
    let ampRatio = 1;
    if (p > 0.30) {
      const straightP = Math.min(1, (p - 0.30) / 0.33);
      ampRatio = Math.pow(1 - straightP, 2.3);
    }
    const mainAmp = baseMainAmp * ampRatio * (0.35 + 0.65 * expandEase);
    const subAmp = baseSubAmp * ampRatio * (0.35 + 0.65 * expandEase);

    // 3. 左右へ引っ張られて消える（0.63 -> 1.00、約850msから開始）
    let splitGap = 0;
    let fadeAlpha = 1;
    let pullStretch = 1;
    if (p > 0.63) {
      const pullP = (p - 0.63) / 0.37;
      const pullEase = Math.pow(pullP, 1.85);
      splitGap = (cssW * 0.54) * pullEase;
      pullStretch = 1 - pullEase * 0.55;
      fadeAlpha = Math.max(0, 1 - Math.pow(pullP, 1.35));
    } else if (p < 0.08) {
      fadeAlpha = p / 0.08;
    }

    const halfW = (cssW * 0.5) * expandEase;
    const leftStart = cssW * 0.5 - halfW;
    const rightEnd = cssW * 0.5 + halfW;
    const phase = (elapsed / 1000) * 9.5;

    ctx.globalCompositeOperation = 'lighter';

    if (splitGap <= 1) {
      // 1本の連続した極細ネオンサインカーブ（収束時は1本の直線になる）
      if (!isLite && ampRatio > 0.02) {
        drawWaveSegment(leftStart, rightEnd, subAmp, subFreq, -phase * 1.15 + 1.1, 0.75, 0.34 * fadeAlpha * ampRatio, glowColor, 8);
      }
      drawWaveSegment(leftStart, rightEnd, mainAmp, mainFreq, phase, 2.0 * pullStretch, 0.38 * fadeAlpha, mainColor, 14);
      drawWaveSegment(leftStart, rightEnd, mainAmp, mainFreq, phase, 1.05 * pullStretch, 0.78 * fadeAlpha, coreColor, 6);
    } else {
      // 中央から左右両端へ引っ張られて消える左右セグメント
      const leftEnd = Math.max(0, cssW * 0.5 - splitGap);
      const rightStart = Math.min(cssW, cssW * 0.5 + splitGap);
      const lineWMain = Math.max(0.45, 2.0 * pullStretch);
      const lineWCore = Math.max(0.35, 1.05 * pullStretch);

      drawWaveSegment(0, leftEnd, 0, 2.4, phase, lineWMain, 0.38 * fadeAlpha, mainColor, 14);
      drawWaveSegment(0, leftEnd, 0, 2.4, phase, lineWCore, 0.78 * fadeAlpha, coreColor, 6);
      drawWaveSegment(rightStart, cssW, 0, 2.4, phase, lineWMain, 0.38 * fadeAlpha, mainColor, 14);
      drawWaveSegment(rightStart, cssW, 0, 2.4, phase, lineWCore, 0.78 * fadeAlpha, coreColor, 6);
    }

    ctx.globalCompositeOperation = 'source-over';

    if (p < 1) {
      activeTurnWaveRafId = requestAnimationFrame(tick);
    } else {
      stopTurnWaveEffect();
    }
  };

  activeTurnWaveRafId = requestAnimationFrame(tick);
}

// ============================================================================
// マルチウィンドウ通信演出再生エンジン（#comm-dialogue-overlay）
// ============================================================================
const COMM_TYPE_INTERVAL_MS = 28;
const COMM_TYPE_SE_MIN_GAP_MS = 60;
const COMM_MAX_WINDOWS = 3;

const commRuntime = {
  isOpen: false,
  listenersBound: false,
  dialogue: null,
  stepIndex: -1,
  windows: new Map(), // windowId -> { el, slot, speakerId, speakerName, expression, order }
  windowSeq: 0,
  activeWindowId: null,
  lastSpeakerId: null,
  typingTimer: null,
  isTyping: false,
  currentFullText: '',
  currentCharIndex: 0,
  lastTypeSeAt: 0,
  waitingChoice: false,
  onChoice: null,
  onComplete: null,
  templateData: {},
};

function resolveCommTemplateText(rawText) {
  const str = String(rawText ?? '');
  if (!str.includes('{{')) return str;
  const profile = loadProfileFromStorage();
  const rankInfo = getProfileRankInfo(profile);
  const merged = {
    playerName: profile?.playerName || 'エージェント',
    rank: rankInfo.rank,
    rankTitle: rankInfo.title,
    clearCount: profile?.clearCount || 0,
    bestFloor: profile?.bestFloor || 1,
    ...(commRuntime.templateData || {}),
  };
  return str.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    const val = merged[key];
    return val !== undefined && val !== null ? String(val) : match;
  });
}

function clearCommTypingTimer() {
  if (commRuntime.typingTimer) {
    clearTimeout(commRuntime.typingTimer);
    commRuntime.typingTimer = null;
  }
  commRuntime.isTyping = false;
}

function updateCommWindowFocusClasses() {
  for (const [winId, winState] of commRuntime.windows.entries()) {
    const isActive = winId === commRuntime.activeWindowId;
    winState.el.classList.toggle('is-active', isActive);
    winState.el.classList.toggle('is-dimmed', !isActive);
    if (!isActive) {
      winState.el.classList.remove('is-waiting-next');
      const choicesEl = winState.el.querySelector('.comm-choices');
      if (choicesEl) choicesEl.remove();
    }
  }
}

function closeCommWindowById(windowId) {
  const existing = commRuntime.windows.get(windowId);
  if (!existing) return;
  existing.el.remove();
  commRuntime.windows.delete(windowId);
  if (commRuntime.activeWindowId === windowId) {
    commRuntime.activeWindowId = null;
  }
}

function ensureCommWindow(step, stageEl) {
  const winId = step.windowId || `win_${step.slot || 'center'}`;
  const slot = ['left', 'center', 'right'].includes(step.slot) ? step.slot : 'center';
  const speakerMeta = getAvatarMeta(step.speakerId);
  const expression = String(step.expression || 'NORMAL').toUpperCase();
  const speakerName = step.speakerName || speakerMeta?.name || step.speakerId;
  const accentColor = speakerMeta?.color || '#38e8ff';
  const callsign = speakerMeta?.callsign || 'LINK ACTIVE';

  let winState = commRuntime.windows.get(winId);
  let isNewWindow = false;
  if (!winState) {
    if (commRuntime.windows.size >= COMM_MAX_WINDOWS) {
      let oldestId = null;
      let oldestSeq = Infinity;
      for (const [id, st] of commRuntime.windows.entries()) {
        if (id === commRuntime.activeWindowId) continue;
        if (st.order < oldestSeq) {
          oldestSeq = st.order;
          oldestId = id;
        }
      }
      if (oldestId) closeCommWindowById(oldestId);
    }
    isNewWindow = true;
    const el = document.createElement('section');
    el.className = 'comm-window';
    el.dataset.windowId = winId;
    el.dataset.slot = slot;
    el.innerHTML = `
      <div class="comm-window-header">
        <span class="comm-speaker-name"></span>
        <span class="comm-line-status"></span>
      </div>
      <div class="comm-window-main">
        <div class="comm-avatar-box"></div>
        <div class="comm-text-body"></div>
      </div>
      <div class="comm-window-footer">
        <span class="comm-next-indicator">NEXT ▾</span>
      </div>
    `;
    stageEl.appendChild(el);
    winState = {
      el,
      slot,
      speakerId: null,
      speakerName: '',
      expression: 'NORMAL',
      order: ++commRuntime.windowSeq,
    };
    commRuntime.windows.set(winId, winState);
  } else {
    winState.slot = slot;
    winState.el.dataset.slot = slot;
    winState.order = ++commRuntime.windowSeq;
  }

  winState.el.style.setProperty('--comm-accent', accentColor);
  const nameEl = winState.el.querySelector('.comm-speaker-name');
  if (nameEl) nameEl.textContent = speakerName;
  const statusEl = winState.el.querySelector('.comm-line-status');
  if (statusEl) statusEl.textContent = callsign;
  const avatarBox = winState.el.querySelector('.comm-avatar-box');
  if (avatarBox && (isNewWindow || winState.speakerId !== step.speakerId || winState.expression !== expression)) {
    avatarBox.innerHTML = getAvatarSvg(step.speakerId, expression);
  }
  const existingChoices = winState.el.querySelector('.comm-choices');
  if (existingChoices) existingChoices.remove();

  winState.speakerId = step.speakerId;
  winState.speakerName = speakerName;
  winState.expression = expression;
  return { winId, winState, isNewWindow };
}

function updateCommHintText() {
  const hintEl = $('comm-dialogue-hint');
  if (!hintEl) return;
  if (commRuntime.waitingChoice) {
    hintEl.textContent = '選択肢を選んでください';
  } else if (commRuntime.isTyping) {
    hintEl.textContent = 'クリック／タップで全文表示';
  } else {
    hintEl.textContent = 'クリック／タップで次へ';
  }
}

function renderCommChoices(winState, step) {
  const choices = Array.isArray(step?.choices) ? step.choices : [];
  if (choices.length === 0) {
    commRuntime.waitingChoice = false;
    winState.el.classList.add('is-waiting-next');
    updateCommHintText();
    return;
  }
  commRuntime.waitingChoice = true;
  winState.el.classList.remove('is-waiting-next');
  const existing = winState.el.querySelector('.comm-choices');
  if (existing) existing.remove();
  const wrap = document.createElement('div');
  wrap.className = 'comm-choices';
  choices.forEach((choice) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'comm-choice-btn';
    btn.textContent = choice?.label || '選択';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      playSelectSound();
      commRuntime.waitingChoice = false;
      wrap.remove();
      try {
        commRuntime.onChoice?.(choice, step);
      } catch (_err) {
        // コールバック例外は再生状態破綻を防ぐため抑止
      }
      if (choice?.actionType === 'end') {
        finishCommDialogue();
        return;
      }
      if (choice?.nextStepId && commRuntime.dialogue?.steps) {
        const targetIdx = commRuntime.dialogue.steps.findIndex((s) => s.stepId === choice.nextStepId);
        if (targetIdx >= 0) {
          showCommStepAt(targetIdx);
          return;
        }
      }
      advanceCommDialogueStep();
    });
    wrap.appendChild(btn);
  });
  winState.el.appendChild(wrap);
  updateCommHintText();
}

function finishCurrentCommTyping() {
  if (!commRuntime.isTyping) return false;
  clearCommTypingTimer();
  const winState = commRuntime.windows.get(commRuntime.activeWindowId);
  if (winState) {
    const textEl = winState.el.querySelector('.comm-text-body');
    if (textEl) textEl.textContent = commRuntime.currentFullText;
    const step = commRuntime.dialogue?.steps?.[commRuntime.stepIndex];
    renderCommChoices(winState, step);
  }
  return true;
}

function showCommStepAt(index) {
  const dlg = commRuntime.dialogue;
  const stageEl = $('comm-window-stage');
  if (!dlg || !stageEl || !Array.isArray(dlg.steps)) {
    finishCommDialogue();
    return;
  }
  clearCommTypingTimer();
  commRuntime.waitingChoice = false;

  let idx = index;
  while (idx < dlg.steps.length) {
    const st = dlg.steps[idx];
    if (!st) {
      idx++;
      continue;
    }
    if (st.action === 'close') {
      closeCommWindowById(st.windowId);
      updateCommWindowFocusClasses();
      idx++;
      continue;
    }
    break;
  }
  if (idx >= dlg.steps.length) {
    finishCommDialogue();
    return;
  }

  commRuntime.stepIndex = idx;
  const step = dlg.steps[idx];
  const { winId, winState, isNewWindow } = ensureCommWindow(step, stageEl);
  const speakerChanged = commRuntime.lastSpeakerId !== step.speakerId;
  commRuntime.activeWindowId = winId;
  commRuntime.lastSpeakerId = step.speakerId;
  updateCommWindowFocusClasses();

  if (step.se) {
    playSE(step.se);
  } else if (isNewWindow || speakerChanged) {
    playSE('link');
  }

  const textEl = winState.el.querySelector('.comm-text-body');
  if (textEl) textEl.textContent = '';
  winState.el.classList.remove('is-waiting-next');

  commRuntime.currentFullText = resolveCommTemplateText(step.text);
  commRuntime.currentCharIndex = 0;
  commRuntime.lastTypeSeAt = 0;

  if (!commRuntime.currentFullText) {
    renderCommChoices(winState, step);
    return;
  }

  commRuntime.isTyping = true;
  updateCommHintText();
  const typeNext = () => {
    if (!commRuntime.isOpen || !commRuntime.isTyping) return;
    commRuntime.currentCharIndex += 1;
    if (textEl) {
      textEl.textContent = commRuntime.currentFullText.slice(0, commRuntime.currentCharIndex);
    }
    const now = performance.now();
    if (now - commRuntime.lastTypeSeAt >= COMM_TYPE_SE_MIN_GAP_MS) {
      const ch = commRuntime.currentFullText[commRuntime.currentCharIndex - 1];
      if (ch && ch.trim()) {
        playSE('click');
        commRuntime.lastTypeSeAt = now;
      }
    }
    if (commRuntime.currentCharIndex >= commRuntime.currentFullText.length) {
      clearCommTypingTimer();
      renderCommChoices(winState, step);
      return;
    }
    commRuntime.typingTimer = setTimeout(typeNext, COMM_TYPE_INTERVAL_MS);
  };
  commRuntime.typingTimer = setTimeout(typeNext, COMM_TYPE_INTERVAL_MS);
}

function advanceCommDialogueStep() {
  if (!commRuntime.isOpen || !commRuntime.dialogue) return;
  showCommStepAt(commRuntime.stepIndex + 1);
}

function skipCommDialogue() {
  if (!commRuntime.isOpen || !commRuntime.dialogue) return;
  const dlg = commRuntime.dialogue;
  const stageEl = $('comm-window-stage');
  if (!stageEl || !Array.isArray(dlg.steps)) {
    finishCommDialogue();
    return;
  }
  clearCommTypingTimer();

  // 現在表示中のステップが既に選択肢待ちならそれ以上スキップしない
  const currentStep = dlg.steps[commRuntime.stepIndex];
  if (currentStep && Array.isArray(currentStep.choices) && currentStep.choices.length > 0) {
    finishCurrentCommTyping();
    const curWin = commRuntime.windows.get(commRuntime.activeWindowId);
    if (curWin) {
      const textEl = curWin.el.querySelector('.comm-text-body');
      if (textEl) textEl.textContent = commRuntime.currentFullText;
      renderCommChoices(curWin, currentStep);
    }
    return;
  }

  let idx = commRuntime.stepIndex + 1;
  while (idx < dlg.steps.length) {
    const st = dlg.steps[idx];
    if (!st) {
      idx++;
      continue;
    }
    if (Array.isArray(st.choices) && st.choices.length > 0) {
      // 直前の状態まで反映した状態で、選択肢ステップを表示（全文表示）
      showCommStepAt(idx);
      finishCurrentCommTyping();
      return;
    }
    if (st.action === 'close') {
      closeCommWindowById(st.windowId);
    } else {
      const { winId, winState } = ensureCommWindow(st, stageEl);
      commRuntime.activeWindowId = winId;
      commRuntime.lastSpeakerId = st.speakerId;
      const textEl = winState.el.querySelector('.comm-text-body');
      if (textEl) textEl.textContent = resolveCommTemplateText(st.text);
      updateCommWindowFocusClasses();
    }
    idx++;
  }
  finishCommDialogue();
}

function finishCommDialogue() {
  clearCommTypingTimer();
  const overlay = $('comm-dialogue-overlay');
  const stageEl = $('comm-window-stage');
  if (overlay) overlay.style.display = 'none';
  if (stageEl) stageEl.innerHTML = '';
  document.body.classList.remove('comm-dialogue-open');
  const doneCb = commRuntime.onComplete;
  commRuntime.isOpen = false;
  commRuntime.dialogue = null;
  commRuntime.stepIndex = -1;
  commRuntime.windows.clear();
  commRuntime.activeWindowId = null;
  commRuntime.lastSpeakerId = null;
  commRuntime.waitingChoice = false;
  commRuntime.currentFullText = '';
  commRuntime.currentCharIndex = 0;
  commRuntime.onChoice = null;
  commRuntime.onComplete = null;
  commRuntime.templateData = {};
  if (typeof doneCb === 'function') {
    doneCb();
  }
}

function ensureCommDialogueListeners() {
  if (commRuntime.listenersBound) return;
  const overlay = $('comm-dialogue-overlay');
  if (!overlay) return;
  commRuntime.listenersBound = true;

  overlay.addEventListener('click', (e) => {
    if (!commRuntime.isOpen) return;
    if (e.target.closest('#btn-comm-skip') || e.target.closest('.comm-choice-btn')) return;
    if (commRuntime.isTyping) {
      finishCurrentCommTyping();
      return;
    }
    if (commRuntime.waitingChoice) return;
    playClickSound();
    advanceCommDialogueStep();
  });

  const skipBtn = $('btn-comm-skip');
  if (skipBtn) {
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      playClickSound();
      skipCommDialogue();
    });
  }
}

/**
 * マルチウィンドウ通信演出オーバーレイが開いているかを返す
 */
export function isCommDialogueOpen() {
  return Boolean(commRuntime.isOpen);
}

/**
 * Escapeキー押下時、通信演出オーバーレイが表示中なら背面モーダル閉鎖をガードする
 */
export function handleCommDialogueEscape() {
  if (!commRuntime.isOpen) return false;
  if (commRuntime.isTyping) {
    finishCurrentCommTyping();
  }
  return true;
}

/**
 * マルチウィンドウ通信演出を再生する
 * @param {string} dialogueId DIALOGUE_MASTER のキー
 * @param {{ onChoice?: Function, onComplete?: Function, templateData?: object }} [options]
 */
export function playCommDialogue(dialogueId, options = {}) {
  const dlg = getDialogueById(dialogueId);
  const overlay = $('comm-dialogue-overlay');
  const stageEl = $('comm-window-stage');
  if (!dlg || !overlay || !stageEl) {
    options?.onComplete?.();
    return false;
  }
  ensureCommDialogueListeners();
  clearCommTypingTimer();

  commRuntime.isOpen = true;
  commRuntime.dialogue = dlg;
  commRuntime.stepIndex = -1;
  commRuntime.windows.clear();
  commRuntime.windowSeq = 0;
  commRuntime.activeWindowId = null;
  commRuntime.lastSpeakerId = null;
  commRuntime.waitingChoice = false;
  commRuntime.onChoice = typeof options?.onChoice === 'function' ? options.onChoice : null;
  commRuntime.onComplete = typeof options?.onComplete === 'function' ? options.onComplete : null;
  commRuntime.templateData = options?.templateData && typeof options.templateData === 'object' ? options.templateData : {};

  stageEl.innerHTML = '';
  const titleEl = $('comm-dialogue-title');
  if (titleEl) titleEl.textContent = dlg.title || 'INCOMING TRANSMISSION';
  overlay.classList.toggle('is-lite', Boolean(euclidAvatarLiteMode));
  overlay.style.display = 'flex';
  document.body.classList.add('comm-dialogue-open');

  showCommStepAt(0);
  return true;
}
