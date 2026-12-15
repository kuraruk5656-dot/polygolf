// src/debug-tools.js
// 拡張デバッグパネル＆開発用検証ツール（[P2-25] 本番ロジックからの分離・外部注入方式）
// ※ Phase 3 配布ビルド時は、main.js の initDebugTools 呼び出しを外すだけで完全に除外可能

import {
  CARD_MASTER,
  SKILL_MASTER,
  DIFFICULTY_MASTER,
  SUPPORT_UPGRADE_MASTER,
  ACHIEVEMENT_MASTER,
  HACKER_RANK_TABLE,
  getDifficultyConfig,
  getSupportUpgradeById,
  getSupportCostPt,
  isStatusCard,
} from './masters.js';
import { getGameSeed, setGameSeed, setStageStartSeed, sRnd } from './prng.js';
import { playSelectSound, playHealSound, playErrorSound } from './audio.js';
import { MAX_HAND_IN_TURN, PHASE, gameState, createDeckEntry } from './state.js';
import {
  getEffectiveMaxEnergy,
  createCardInstance,
  pickBossSpecialRules,
} from './battle-rules.js';
import {
  SUPPORT_EFFECT_TABLE,
  getProfileRankInfo,
  createDefaultProfileSave,
  applyRunResultToProfile,
  buildUnlockedRewardItems,
  calculateRunXpBreakdown,
  evaluateAndUnlockAchievements,
  saveProfileToStorage,
  clearRunFromStorage,
} from './save-profile.js';
import {
  updateEnergyUI,
  updateUndoUI,
  updateMulliganUI,
  updateCreditsUI,
  updateHPUI,
  updateTurnUI,
  updateDeckUI,
  updateSkillHUD,
  openSkillDraftModal,
  openSkillRemoveModal,
  showToast,
} from './ui-overlays.js';
import { mapCore, renderMapScreen, renderShopScreen } from './map-screens.js';
import { refreshActiveMetaScreen } from './meta-home-briefing.js';

const $ = (id) => document.getElementById(id);

function populateGroupedSelect(sel, items, groups, getGroupKey, getGroupLabel, getOptionText) {
  if (!sel) return;
  sel.innerHTML = '';
  groups.forEach((g) => {
    const group = document.createElement('optgroup');
    group.label = `── ${getGroupLabel(g)} ──`;
    items.filter((it) => getGroupKey(it) === g).forEach((it) => {
      const opt = document.createElement('option');
      opt.value = String(it.id);
      opt.textContent = getOptionText(it);
      group.appendChild(opt);
    });
    sel.appendChild(group);
  });
}

function buildDebugPanelHtml() {
  return `
    <button id="debug-toggle-btn" title="デバッグメニューを開く/閉じる">🛠 DEBUG<span id="debug-status-badge">OFF</span></button>
    <div id="debug-panel">
      <div class="debug-panel-title">
        <span>🛠 デバッグパネル [IoC]</span>
        <small id="dbg-mode-tag" style="color:#94a3b8;font-size:.7rem">分離済</small>
      </div>

      <details class="debug-sub-box" open>
        <summary class="debug-sub-title"><span>⚡ リソース補充維持（外部注入）</span><span>▾</span></summary>
        <div class="debug-sub-body">
          <label class="debug-item"><span>エナジー補充維持 (99)</span><input type="checkbox" id="dbg-energy"></label>
          <label class="debug-item"><span>UNDO補充維持 (99)</span><input type="checkbox" id="dbg-undo"></label>
          <label class="debug-item"><span>引き直し無制限（任意ターン）</span><input type="checkbox" id="dbg-mulligan"></label>
          <label class="debug-item"><span>クレジット補充維持 (9999)</span><input type="checkbox" id="dbg-credits"></label>
          <div class="dbg-row">
            <button class="debug-all-btn" id="dbg-all-on">全てON</button>
            <button class="debug-all-btn off" id="dbg-all-off">全てOFF</button>
          </div>
        </div>
      </details>

      <details class="debug-sub-box">
        <summary class="debug-sub-title"><span>💾 セーブ・プロフィール管理</span><span>▾</span></summary>
        <div class="debug-sub-body">
          <div class="dbg-status-line" id="dbg-profile-status">RANK 1 / XP 0 / 実績 0</div>
          <div class="dbg-row">
            <input type="number" class="dbg-input" id="dbg-xp-input" value="500" min="0" step="100" title="付与するXP">
            <button class="dbg-action-btn" id="dbg-add-xp-btn">＋XP付与</button>
          </div>
          <div class="dbg-row">
            <input type="number" class="dbg-input" id="dbg-rank-input" value="10" min="1" max="999" title="変更先ランク (1〜999)">
            <button class="dbg-action-btn dbg-skill-btn" id="dbg-set-rank-btn">ランク変更</button>
          </div>
          <button class="dbg-action-btn dbg-skill-btn" id="dbg-unlock-all-ach-btn">🏆 全実績・全要素アンロック</button>
          <button class="dbg-action-btn dbg-clear-btn" id="dbg-test-result-btn">🎬 リザルト・箱開封演出テスト</button>
          <button class="dbg-action-btn dbg-danger-btn" id="dbg-wipe-save-btn">🗑️ セーブ完全初期化</button>
        </div>
      </details>

      <details class="debug-sub-box">
        <summary class="debug-sub-title"><span>🌐 ラン状態・環境操作</span><span>▾</span></summary>
        <div class="debug-sub-body">
          <select class="dbg-select" id="dbg-diff-select"></select>
          <div class="dbg-row">
            <button class="dbg-action-btn" id="dbg-apply-diff-btn" style="flex:1">現在ランへ適用</button>
            <button class="dbg-action-btn dbg-clear-btn" id="dbg-launch-run-btn" style="flex:1">⚡ この環境で出撃</button>
          </div>
          <div class="dbg-status-line" id="dbg-seed-status">PRNG SEED: -</div>
          <div class="dbg-row">
            <input type="number" class="dbg-input" id="dbg-seed-input" placeholder="任意の整数シード">
            <button class="dbg-action-btn" id="dbg-apply-seed-btn">🎲 シード注入</button>
          </div>
          <select class="dbg-select" id="dbg-support-select"></select>
          <div class="dbg-row">
            <button class="dbg-action-btn dbg-skill-btn" id="dbg-add-support-btn" style="flex:1">＋支援強制付与</button>
            <button class="dbg-action-btn off" id="dbg-clear-support-btn">全解除</button>
          </div>
          <div class="dbg-pill-list" id="dbg-forced-supports-list"></div>
        </div>
      </details>

      <details class="debug-sub-box" open>
        <summary class="debug-sub-title"><span>⚔️ バトル・マップ操作</span><span>▾</span></summary>
        <div class="debug-sub-body">
          <select class="dbg-select" id="dbg-card-select"></select>
          <div class="dbg-row">
            <button class="dbg-action-btn" id="dbg-add-card-btn" style="flex:1">＋手札</button>
            <button class="dbg-action-btn" id="dbg-inject-draw-btn" style="flex:1">＋山札混入</button>
            <button class="dbg-action-btn" id="dbg-add-deck-btn" style="flex:1">＋永続</button>
          </div>
          <select class="dbg-select" id="dbg-skill-select"></select>
          <button class="dbg-action-btn dbg-skill-btn" id="dbg-add-skill-btn">＋スキル取得（超過時入替）</button>
          <div class="dbg-row">
            <button class="dbg-action-btn" id="dbg-skill-draft-btn" style="flex:1">🎲 3択テスト</button>
            <button class="dbg-action-btn off" id="dbg-remove-skill-btn" style="flex:1;border-color:#ff7675;color:#ff9ff3">🗑 スキル削除</button>
          </div>
          <div class="dbg-status-line" id="dbg-drop-rate-box">
            <div>✨ スキルRARE：<strong id="dbg-skill-rare-rate" style="color:#f1c40f">0%</strong> <small id="dbg-skill-rate-detail">(C:70% / S:30%)</small></div>
            <div>🃏 カードRARE：<strong id="dbg-card-rare-rate" style="color:#00ffff">0%</strong> <small id="dbg-card-rate-detail">(C:70% / S:30%)</small></div>
          </div>
          <div class="dbg-row">
            <select class="dbg-select" id="dbg-next-node-type" style="flex:1">
              <option value="boss">★ ラスト (ボス)</option>
              <option value="shop">◈ ショップ</option>
              <option value="rest">✚ セーフゾーン</option>
              <option value="event">？ イベント</option>
              <option value="hard">⬟ ハード</option>
              <option value="normal">◆ ノーマル</option>
            </select>
            <button class="dbg-action-btn" id="dbg-rewrite-next-node-btn">🗺️ 次ノード書換</button>
          </div>
          <div class="dbg-row">
            <button class="dbg-action-btn dbg-heal-btn" id="dbg-heal-hp-btn" style="flex:1">❤️ HP全回復</button>
            <button class="dbg-action-btn dbg-clear-btn" id="dbg-force-clear-btn" style="flex:1">🏆 強制クリア</button>
          </div>
          <button class="dbg-action-btn dbg-boss-btn" id="dbg-last-node-btn">👹 ラストノード開始</button>
        </div>
      </details>

      <details class="debug-sub-box" open>
        <summary class="debug-sub-title"><span>🎨 描画テスト</span><span>▾</span></summary>
        <div class="debug-sub-body">
          <label class="debug-item">
            <span>軽量描画モード（Liteモード）</span>
            <input type="checkbox" id="dbg-lite-mode">
          </label>
          <button class="dbg-action-btn" id="dbg-chromebook-view-btn">💻 Chromebook解像度で表示 (1366×768)</button>
        </div>
      </details>
    </div>
  `;
}

/**
 * 拡張デバッグパネルを初期化し、本番側へ外部注入するフックオブジェクトを返す
 */
export function initDebugTools(hooks = {}) {
  const container = $('debug-container');
  if (!container) {
    return { notifyHudSync: () => {}, canOverrideMulliganRule: () => false };
  }

  container.innerHTML = buildDebugPanelHtml();

  const flags = {
    infiniteEnergy: false,
    infiniteUndo: false,
    infiniteMulligan: false,
    infiniteCredits: false,
  };
  let forcedUpgradeIds = [];
  let wipeConfirmTimer = null;
  let wipeArmed = false;

  const toggleBtn = $('debug-toggle-btn');
  const panel = $('debug-panel');
  const badge = $('debug-status-badge');
  const chkEnergy = $('dbg-energy');
  const chkUndo = $('dbg-undo');
  const chkMulligan = $('dbg-mulligan');
  const chkCredits = $('dbg-credits');
  const chkLite = $('dbg-lite-mode');

  // セレクト群の初期化
  populateGroupedSelect(
    $('dbg-card-select'),
    CARD_MASTER,
    ['平行移動', '回転移動', '対称移動', '特殊', '状態異常'],
    (c) => c['種類'],
    (k) => k,
    (c) => `No.${c.id} ${c['カード名']} (${c['コスト'] === '全エナジー' ? '全' : c['コスト']})`
  );
  populateGroupedSelect(
    $('dbg-skill-select'),
    SKILL_MASTER,
    ['common', 'strange', 'rare'],
    (s) => s['レアリティ'],
    (r) => (r === 'strange' ? 'UNCOMMON' : r.toUpperCase()),
    (s) => `No.${s.id} ${s['スキル名']}`
  );

  const diffSel = $('dbg-diff-select');
  if (diffSel) {
    diffSel.innerHTML = '';
    DIFFICULTY_MASTER.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = String(d.difficulty);
      opt.textContent = `${d.code}：${d.envRuleName} (${d.totalFloors}F)`;
      diffSel.appendChild(opt);
    });
    diffSel.value = String(gameState.runDifficulty ?? 1);
  }

  const supSel = $('dbg-support-select');
  if (supSel) {
    supSel.innerHTML = '';
    SUPPORT_UPGRADE_MASTER.forEach((u) => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = `${u.id} ${u['アップグレード名']} (${getSupportCostPt(u)}pt)`;
      supSel.appendChild(opt);
    });
  }

  const syncShopIfOpen = () => {
    if (gameState.activeShopState && $('shop-screen')?.style.display === 'flex') {
      renderShopScreen();
    }
  };

  const refreshForcedSupportPills = () => {
    const listEl = $('dbg-forced-supports-list');
    if (!listEl) return;
    const activeSet = new Set([...forcedUpgradeIds, ...(gameState.activeUpgradeIds || [])]);
    listEl.innerHTML = '';
    if (activeSet.size === 0) {
      listEl.innerHTML = '<small style="color:#64748b">強制支援なし</small>';
      return;
    }
    activeSet.forEach((id) => {
      const sup = getSupportUpgradeById(id);
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'dbg-pill';
      pill.title = 'クリックで解除';
      pill.textContent = `${sup?.['アップグレード名'] || id} ✕`;
      pill.onclick = () => {
        playSelectSound();
        forcedUpgradeIds = forcedUpgradeIds.filter((x) => x !== id);
        if (Array.isArray(gameState.activeUpgradeIds)) {
          gameState.activeUpgradeIds = gameState.activeUpgradeIds.filter((x) => x !== id);
        }
        updateTurnUI();
        refreshForcedSupportPills();
      };
      listEl.appendChild(pill);
    });
  };

  const refreshStatusDisplays = () => {
    const skEl = $('dbg-skill-rare-rate');
    const skDet = $('dbg-skill-rate-detail');
    const cdEl = $('dbg-card-rare-rate');
    const cdDet = $('dbg-card-rate-detail');
    if (skEl && cdEl) {
      const skCommon = Math.max(0, 70 - (gameState.skillRareDropRate || 0));
      const cdCommon = Math.max(0, 70 - (gameState.cardRareDropRate || 0));
      skEl.textContent = `${gameState.skillRareDropRate || 0}%`;
      skDet.textContent = `(C:${skCommon}% / S:30%)`;
      cdEl.textContent = `${gameState.cardRareDropRate || 0}%`;
      cdDet.textContent = `(C:${cdCommon}% / S:30%)`;
    }
    const profEl = $('dbg-profile-status');
    if (profEl) {
      const p = hooks.getProfile?.();
      const r = getProfileRankInfo(p);
      profEl.textContent = `RANK ${r.rank}${r.isOvercap ? '[OC]' : ''} (${r.title}) / XP ${r.currentXp} / 実績 ${(p?.unlockedAchievements || []).length}/${ACHIEVEMENT_MASTER.length}`;
    }
    const seedEl = $('dbg-seed-status');
    if (seedEl) {
      seedEl.textContent = `PRNG SEED: ${getGameSeed()}`;
    }
    if (chkLite) {
      chkLite.checked = gameState.renderQuality === 'lite';
    }
    refreshForcedSupportPills();
  };

  const enforceResourceChannel = (channel) => {
    if ((!channel || channel === 'energy') && flags.infiniteEnergy) {
      gameState.currentEnergy = 99;
    }
    if ((!channel || channel === 'undo') && flags.infiniteUndo) {
      gameState.totalUndoCount = 99;
    }
    if ((!channel || channel === 'mulligan') && flags.infiniteMulligan) {
      gameState.totalMulliganCount = 99;
    }
    if ((!channel || channel === 'credits') && flags.infiniteCredits) {
      gameState.playerCredits = 9999;
    }
  };

  const syncResourceFlags = () => {
    const prevEnergy = flags.infiniteEnergy;
    const prevUndo = flags.infiniteUndo;
    const prevMull = flags.infiniteMulligan;
    const prevCredits = flags.infiniteCredits;

    flags.infiniteEnergy = Boolean(chkEnergy?.checked);
    flags.infiniteUndo = Boolean(chkUndo?.checked);
    flags.infiniteMulligan = Boolean(chkMulligan?.checked);
    flags.infiniteCredits = Boolean(chkCredits?.checked);

    // OFF へ戻したときは 99/9999 状態から適正値へ戻す
    if (prevEnergy && !flags.infiniteEnergy) {
      gameState.currentEnergy = Math.min(gameState.currentEnergy, getEffectiveMaxEnergy());
    }
    if (prevUndo && !flags.infiniteUndo) {
      gameState.totalUndoCount = Math.min(gameState.totalUndoCount, gameState.maxUndoCount || 3);
    }
    if (prevMull && !flags.infiniteMulligan) {
      gameState.totalMulliganCount = Math.min(gameState.totalMulliganCount, 3);
    }
    if (prevCredits && !flags.infiniteCredits && gameState.playerCredits >= 9000) {
      gameState.playerCredits = 50;
    }

    enforceResourceChannel();

    const anyOn = flags.infiniteEnergy || flags.infiniteUndo || flags.infiniteMulligan || flags.infiniteCredits || (gameState.renderQuality === 'lite');
    toggleBtn?.classList.toggle('active', anyOn);
    if (badge) badge.textContent = anyOn ? 'ON' : 'OFF';

    updateEnergyUI();
    updateUndoUI();
    updateMulliganUI();
    updateCreditsUI();
    hooks.refreshAllHandCardVisuals?.();
    syncShopIfOpen();
    if (gameState.currentPhase === PHASE.MAIN && !gameState.isMapMode) {
      hooks.checkAutoEndOrUrgentPass?.('移動カードを選択してください');
    }
  };

  // パネル開閉
  toggleBtn?.addEventListener('click', () => {
    playSelectSound();
    panel?.classList.toggle('open');
    if (panel?.classList.contains('open')) refreshStatusDisplays();
  });

  [chkEnergy, chkUndo, chkMulligan, chkCredits].forEach((chk) => {
    chk?.addEventListener('change', () => {
      playSelectSound();
      syncResourceFlags();
    });
  });

  $('dbg-all-on')?.addEventListener('click', () => {
    playSelectSound();
    if (chkEnergy) chkEnergy.checked = true;
    if (chkUndo) chkUndo.checked = true;
    if (chkMulligan) chkMulligan.checked = true;
    if (chkCredits) chkCredits.checked = true;
    syncResourceFlags();
  });

  $('dbg-all-off')?.addEventListener('click', () => {
    playSelectSound();
    if (chkEnergy) chkEnergy.checked = false;
    if (chkUndo) chkUndo.checked = false;
    if (chkMulligan) chkMulligan.checked = false;
    if (chkCredits) chkCredits.checked = false;
    syncResourceFlags();
  });

  // --- セーブ・プロフィール管理 ---
  $('dbg-add-xp-btn')?.addEventListener('click', () => {
    const addXp = Math.max(0, Math.floor(Number($('dbg-xp-input')?.value) || 0));
    playSelectSound();
    const cur = hooks.getProfile?.();
    const { profile, prevRank, newRank } = applyRunResultToProfile(cur, {
      earnedXp: addXp,
      isVictory: false,
    });
    const saved = saveProfileToStorage(profile);
    hooks.setProfile?.(saved);
    refreshActiveMetaScreen();
    refreshStatusDisplays();
    hooks.showMessage?.(`【DEBUG】XP +${addXp}（RANK ${prevRank}→${newRank}）`);
  });

  $('dbg-set-rank-btn')?.addEventListener('click', () => {
    const rawRank = Math.floor(Number($('dbg-rank-input')?.value) || 1);
    const targetRank = Math.max(1, Math.min(HACKER_RANK_TABLE.maxUnlockedRank, rawRank));
    const ranks = HACKER_RANK_TABLE.ranks;
    const last = ranks[ranks.length - 1];
    const step = Number(HACKER_RANK_TABLE.overcapStepXp) || 1000;
    const neededXp = targetRank <= last.rank
      ? ranks[targetRank - 1].requiredTotalXp
      : last.requiredTotalXp + (targetRank - last.rank) * step;

    playSelectSound();
    const cur = hooks.getProfile?.();
    const nextRaw = {
      ...cur,
      xp: neededXp,
      rankOvercapUnlocked: Boolean(cur?.rankOvercapUnlocked) || targetRank > last.rank,
    };
    const { profile } = evaluateAndUnlockAchievements(nextRaw);
    const saved = saveProfileToStorage(profile);
    hooks.setProfile?.(saved);
    refreshActiveMetaScreen();
    refreshStatusDisplays();
    hooks.showMessage?.(`【DEBUG】ハッカーランクを RANK ${saved.rank}（XP ${saved.xp}）へ変更しました`);
  });

  $('dbg-unlock-all-ach-btn')?.addEventListener('click', () => {
    playSelectSound();
    const cur = hooks.getProfile?.();
    const saved = saveProfileToStorage({
      ...cur,
      difficultyCap: 10,
      rankOvercapUnlocked: true,
      unlockedAchievements: ACHIEVEMENT_MASTER.map((a) => a.id),
      unlockedCardIds: CARD_MASTER.filter((c) => !isStatusCard(c)).map((c) => c.id),
      unlockedSkillIds: SKILL_MASTER.map((s) => s.id),
      unlockedUpgradeIds: SUPPORT_UPGRADE_MASTER.map((u) => u.id),
    });
    hooks.setProfile?.(saved);
    refreshActiveMetaScreen();
    refreshStatusDisplays();
    showToast(`【DEBUG】全実績（${ACHIEVEMENT_MASTER.length}件）・全カード・全スキル・全支援をアンロックしました`);
  });

  $('dbg-test-result-btn')?.addEventListener('click', () => {
    playSelectSound();
    const mockAchievements = ACHIEVEMENT_MASTER.filter((a) => ['ach_01', 'ach_11', 'ach_45'].includes(a.id));
    const unlockedRewardItems = buildUnlockedRewardItems({
      newlyUnlocked: mockAchievements,
      isCleared: true,
      difficulty: 4,
    });
    const xpBreakdown = calculateRunXpBreakdown({
      isVictory: true,
      difficulty: 4,
      bossRules: [{ '危険度ランク': '中' }, { '危険度ランク': '高' }],
      hardClearedRules: ['中', '高'],
      activeUpgradeIds: ['sup_19'],
      contractXpMult: 1.06,
      contractTitle: '低温標本ライブラリ封鎖AIの無力化',
      profile: { stats: { maxClearedDifficulty: 2 } },
    });
    const mockPrevXp = 40;
    const mockNewXp = mockPrevXp + xpBreakdown.totalXp;
    hooks.openResultScreen?.({
      isPreviewOnly: true,
      difficulty: 4,
      totalFloors: 14,
      reachedFloor: 14,
      finalHp: 8,
      maxHp: 12,
      credits: 145,
      ownedSkills: SKILL_MASTER.slice(0, 3),
      xpBreakdown,
      runResult: {
        earnedXp: xpBreakdown.totalXp,
        xpBreakdown,
        prevXp: mockPrevXp,
        newXp: mockNewXp,
        prevOvercapUnlocked: false,
        newOvercapUnlocked: false,
        prevRank: 1,
        newRank: getProfileRankInfo({ xp: mockNewXp }).rank,
        rankedUp: true,
        newlyUnlocked: mockAchievements,
        unlockedRewardItems,
      },
      playHistory: [
        {
          floor: 1,
          nodeType: 'normal',
          stageName: '基礎座標グリッド',
          turnsUsed: 2,
          maxTurns: 4,
          usedUndo: false,
          cards: [
            { turn: 1, label: '平行移動≦3', category: '平行移動', summary: '(+2,+1)' },
            { turn: 2, label: '回転移動90°', category: '回転移動', summary: '(+90°)' },
          ],
        },
        {
          floor: 7,
          nodeType: 'hard',
          stageName: '高密度迎撃区間',
          turnsUsed: 3,
          maxTurns: 5,
          usedUndo: false,
          cards: [
            { turn: 1, label: '対称移動（／）', category: '対称移動', summary: '(軸／)' },
            { turn: 2, label: '平行移動≦4', category: '平行移動', summary: '(-3,+1)' },
          ],
        },
        {
          floor: 14,
          nodeType: 'boss',
          stageName: '深層中枢コア',
          turnsUsed: 4,
          maxTurns: 7,
          usedUndo: false,
          cards: [
            { turn: 1, label: '回転移動180°', category: '回転移動', summary: '(+180°)' },
            { turn: 3, label: '平行移動≦5', category: '平行移動', summary: '(+4,-1)' },
          ],
        },
      ],
    });
    hooks.showMessage?.('【DEBUG】リザルト・ランクアップ・3D箱開封演出プレビューを起動しました');
  });

  const wipeBtn = $('dbg-wipe-save-btn');
  wipeBtn?.addEventListener('click', () => {
    if (!wipeArmed) {
      playErrorSound();
      wipeArmed = true;
      wipeBtn.textContent = '⚠️ 再クリックで完全消去';
      clearTimeout(wipeConfirmTimer);
      wipeConfirmTimer = setTimeout(() => {
        wipeArmed = false;
        wipeBtn.textContent = '🗑️ セーブ完全初期化';
      }, 3500);
      return;
    }
    clearTimeout(wipeConfirmTimer);
    wipeArmed = false;
    wipeBtn.textContent = '🗑️ セーブ完全初期化';
    playSelectSound();
    clearRunFromStorage();
    const fresh = saveProfileToStorage(createDefaultProfileSave());
    hooks.setProfile?.(fresh);
    if (gameState.currentPhase !== PHASE.TITLE) {
      hooks.returnToTitle?.();
    }
    refreshActiveMetaScreen();
    refreshStatusDisplays();
    showToast('【DEBUG】プロフィールと中断セーブを完全初期化しました');
  });

  // --- ラン状態・環境操作 ---
  $('dbg-apply-diff-btn')?.addEventListener('click', () => {
    const diff = Math.max(0, Math.min(10, Math.floor(Number(diffSel?.value) || 1)));
    playSelectSound();
    gameState.runDifficulty = diff;
    updateTurnUI();
    const cfg = getDifficultyConfig(diff);
    hooks.showMessage?.(`【DEBUG】現在ランの難易度を ${cfg?.code || diff} に変更しました`);
    refreshStatusDisplays();
  });

  $('dbg-apply-seed-btn')?.addEventListener('click', () => {
    const raw = Number($('dbg-seed-input')?.value);
    const seed = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : Math.floor(Date.now() % 2147483646) || 123456;
    playSelectSound();
    setGameSeed(seed);
    setStageStartSeed(seed);
    if ($('dbg-seed-input')) $('dbg-seed-input').value = String(seed);
    refreshStatusDisplays();
    hooks.showMessage?.(`【DEBUG】PRNG シード値を ${seed} に設定しました`);
  });

  $('dbg-add-support-btn')?.addEventListener('click', () => {
    const supId = supSel?.value;
    if (!supId) return;
    const sup = getSupportUpgradeById(supId);
    if (!sup) return;
    playSelectSound();
    if (!forcedUpgradeIds.includes(supId)) forcedUpgradeIds.push(supId);

    // 進行中ランにも即座に適用
    if (gameState.currentPhase !== PHASE.TITLE) {
      if (!Array.isArray(gameState.activeUpgradeIds)) gameState.activeUpgradeIds = [];
      if (!gameState.activeUpgradeIds.includes(supId)) {
        gameState.activeUpgradeIds.push(supId);
        const eff = SUPPORT_EFFECT_TABLE[supId] || {};
        if (eff.maxHpBonus) {
          gameState.maxHP = Math.max(1, gameState.maxHP + eff.maxHpBonus);
          gameState.currentHP = Math.max(1, Math.min(gameState.maxHP, gameState.currentHP + eff.maxHpBonus));
          updateHPUI();
        }
        if (eff.creditBonus) {
          gameState.playerCredits = Math.max(0, gameState.playerCredits + eff.creditBonus);
          updateCreditsUI();
        }
        if (eff.maxUndoBonus) {
          gameState.maxUndoCount += eff.maxUndoBonus;
          gameState.totalUndoCount += eff.maxUndoBonus;
          updateUndoUI();
        }
        if (eff.mulliganBonus) {
          gameState.totalMulliganCount += eff.mulliganBonus;
          updateMulliganUI();
        }
        if (eff.maxTurnBonus) updateTurnUI();
      }
      syncShopIfOpen();
    }
    refreshStatusDisplays();
    hooks.showMessage?.(`【DEBUG】支援『${sup['アップグレード名']}』を強制付与しました`);
  });

  $('dbg-clear-support-btn')?.addEventListener('click', () => {
    playSelectSound();
    forcedUpgradeIds = [];
    if (gameState.currentPhase !== PHASE.TITLE) {
      gameState.activeUpgradeIds = [];
      updateTurnUI();
    }
    refreshStatusDisplays();
    hooks.showMessage?.('【DEBUG】強制支援リストを解除しました');
  });

  $('dbg-launch-run-btn')?.addEventListener('click', () => {
    const diff = Math.max(0, Math.min(10, Math.floor(Number(diffSel?.value) || 1)));
    const cfg = getDifficultyConfig(diff);
    const seedVal = Number($('dbg-seed-input')?.value);
    const mapSeed = Number.isFinite(seedVal) && seedVal > 0 ? Math.floor(seedVal) : Math.floor(Date.now() % 2147483646) || 777777;
    playSelectSound();
    setGameSeed(mapSeed);
    setStageStartSeed(mapSeed);
    const bossRules = diff === 0 ? [] : pickBossSpecialRules(cfg?.bossRuleCount ?? 1, 'boss');
    hooks.startNewRunFromBriefing?.({
      difficulty: diff,
      activeUpgradeIds: [...forcedUpgradeIds],
      totalFloors: cfg?.totalFloors ?? 12,
      mapSeed,
      bossRules,
      contractId: null,
      bonusCr: 0,
      contractXpMult: 1,
      freeplay: true,
      ignoreSupportCap: true,
    });
    refreshStatusDisplays();
  });

  // --- バトル・マップ操作 ---
  $('dbg-add-skill-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE) {
      hooks.showMessage?.('ゲーム開始後にスキルを追加できます', true);
      return;
    }
    if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
    const skillId = parseInt($('dbg-skill-select')?.value, 10);
    const skill = SKILL_MASTER.find((s) => s.id === skillId);
    if (!skill) return;
    playSelectSound();
    hooks.acquireSkill?.(skill, (acquired) => {
      if (acquired) {
        hooks.refreshAllHandCardVisuals?.();
        syncShopIfOpen();
        hooks.showMessage?.(`【DEBUG】スキル『${skill['スキル名']}』を取得しました`);
      }
    });
  });

  $('dbg-skill-draft-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) {
      hooks.showMessage?.('ゲーム開始後にテストできます', true);
      return;
    }
    playSelectSound();
    openSkillDraftModal({
      title: '🎲 【DEBUG】スキル3択テスト',
      sub: '獲得するスキルを1つ選んでください（スキップ可）',
      recordPick: false,
      onComplete: (sk) => {
        if (sk) {
          hooks.refreshAllHandCardVisuals?.();
          syncShopIfOpen();
          hooks.showMessage?.(`【DEBUG】スキル『${sk['スキル名']}』を取得しました`);
        }
      },
    });
  });

  $('dbg-remove-skill-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
    playSelectSound();
    openSkillRemoveModal(() => {
      hooks.refreshAllHandCardVisuals?.();
      syncShopIfOpen();
      updateSkillHUD();
    });
  });

  $('dbg-add-card-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE || [PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) {
      hooks.showMessage?.('バトル開始後に手札へ追加できます', true);
      return;
    }
    const cardId = parseInt($('dbg-card-select')?.value, 10);
    const cardData = createCardInstance(cardId, 'dbg');
    playSelectSound();
    const added = hooks.addCardToHandWithCap?.(cardData);
    hooks.showMessage?.(
      added
        ? `【DEBUG】手札に「${cardData['カード名']}」を追加しました`
        : `【DEBUG】手札上限(${MAX_HAND_IN_TURN}枚)のため「${cardData['カード名']}」は捨て札へ送られました`,
      !added
    );
  });

  $('dbg-inject-draw-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE || gameState.isMapMode) {
      hooks.showMessage?.('バトル中に山札へ混入できます', true);
      return;
    }
    const cardId = parseInt($('dbg-card-select')?.value, 10);
    const cardData = createCardInstance(cardId, 'dbg_draw');
    playSelectSound();
    const pos = Math.floor(sRnd() * (gameState.drawPile.length + 1));
    gameState.drawPile.splice(pos, 0, cardData);
    updateDeckUI();
    hooks.showMessage?.(`【DEBUG】山札に「${cardData['カード名']}」を混入しました`);
  });

  $('dbg-add-deck-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE) {
      hooks.showMessage?.('ラン開始後に永続デッキへ追加できます', true);
      return;
    }
    const cardId = parseInt($('dbg-card-select')?.value, 10);
    const card = CARD_MASTER.find((c) => c.id === cardId);
    if (!card) return;
    playSelectSound();
    gameState.persistentDeck.push(createDeckEntry(cardId, false));
    updateDeckUI();
    hooks.showMessage?.(`【DEBUG】永続デッキに「${card['カード名']}」を追加しました`);
  });

  $('dbg-rewrite-next-node-btn')?.addEventListener('click', () => {
    if (!mapCore.floors.length) {
      hooks.showMessage?.('マップ生成後に実行できます', true);
      return;
    }
    const nextType = $('dbg-next-node-type')?.value || 'boss';
    const avail = mapCore.getAvailableNodeIds();
    if (!avail.size) {
      hooks.showMessage?.('書き換え可能な次ノードがありません', true);
      return;
    }
    playSelectSound();
    avail.forEach((id) => {
      const nd = mapCore.nodeMap.get(id);
      if (nd) nd.type = nextType;
    });
    renderMapScreen();
    hooks.showMessage?.(`【DEBUG】次の移動候補ノード(${avail.size}個)を [${nextType.toUpperCase()}] に書き換えました`);
  });

  $('dbg-heal-hp-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE) return;
    gameState.currentHP = gameState.maxHP;
    updateHPUI('heal');
    playHealSound();
    hooks.showMessage?.(`【DEBUG】HPを全回復しました (${gameState.currentHP} / ${gameState.maxHP})`);
  });

  $('dbg-force-clear-btn')?.addEventListener('click', () => {
    if (gameState.currentPhase === PHASE.TITLE || gameState.isMapMode) {
      hooks.showMessage?.('バトル中に実行できます', true);
      return;
    }
    if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
    playSelectSound();
    hooks.forceStageClear?.();
  });

  $('dbg-last-node-btn')?.addEventListener('click', () => {
    playSelectSound();
    hooks.startLastNodeBattle?.();
  });

  // --- 描画テスト（Liteモード・Chromebook解像度プレビュー） ---
  chkLite?.addEventListener('change', (e) => {
    playSelectSound();
    const mode = e.target.checked ? 'lite' : 'high';
    hooks.setRenderQuality?.(mode);
    const anyOn = flags.infiniteEnergy || flags.infiniteUndo || flags.infiniteMulligan || flags.infiniteCredits || mode === 'lite';
    toggleBtn?.classList.toggle('active', anyOn);
    if (badge) badge.textContent = anyOn ? 'ON' : 'OFF';
    hooks.showMessage?.(`【DEBUG】描画品質を ${mode === 'lite' ? 'Lite（軽量）' : 'High（通常）'} に切り替えました`);
  });

  const chromebookBtn = $('dbg-chromebook-view-btn');
  const isInsideChromebookPreview = new URLSearchParams(window.location.search).get('dbgViewport') === 'chromebook';
  if (chromebookBtn) {
    if (isInsideChromebookPreview) {
      chromebookBtn.textContent = '💻 Chromebook解像度表示中 (1366×768)';
      chromebookBtn.disabled = true;
      chromebookBtn.style.opacity = '0.6';
    } else {
      let vpOverlay = null;
      let vpResizeHandler = null;
      let vpKeyHandler = null;

      const buildPreviewUrl = () => {
        const u = new URL(window.location.href);
        u.searchParams.set('dbgViewport', 'chromebook');
        return u.toString();
      };

      const closeChromebookPreview = () => {
        if (vpResizeHandler) {
          window.removeEventListener('resize', vpResizeHandler);
          vpResizeHandler = null;
        }
        if (vpKeyHandler) {
          window.removeEventListener('keydown', vpKeyHandler);
          vpKeyHandler = null;
        }
        if (vpOverlay) {
          vpOverlay.remove();
          vpOverlay = null;
        }
      };

      const openChromebookPreview = () => {
        closeChromebookPreview();
        panel?.classList.remove('open');

        vpOverlay = document.createElement('div');
        vpOverlay.id = 'dbg-viewport-overlay';
        vpOverlay.setAttribute('role', 'dialog');
        vpOverlay.setAttribute('aria-label', 'Chromebook解像度プレビュー');
        vpOverlay.innerHTML = `
          <div class="dbg-vp-bar">
            <div class="dbg-vp-info">
              <span>💻 Chromebook 解像度プレビュー (1366 × 768)</span>
              <span class="dbg-vp-scale" id="dbg-vp-scale-tag">100%</span>
            </div>
            <div class="dbg-vp-actions">
              <button type="button" class="dbg-vp-btn" id="dbg-vp-popout-btn">🪟 別ウィンドウで開く</button>
              <button type="button" class="dbg-vp-btn dbg-vp-close" id="dbg-vp-close-btn">✕ 閉じる</button>
            </div>
          </div>
          <div class="dbg-vp-stage" id="dbg-vp-stage">
            <div class="dbg-vp-frame-wrap" id="dbg-vp-frame-wrap">
              <iframe class="dbg-vp-iframe" id="dbg-vp-iframe" src="${buildPreviewUrl()}" title="Chromebook 1366x768 プレビュー"></iframe>
            </div>
          </div>
        `;
        document.body.appendChild(vpOverlay);

        const updateScale = () => {
          const stage = $('dbg-vp-stage');
          const wrap = $('dbg-vp-frame-wrap');
          const scaleTag = $('dbg-vp-scale-tag');
          if (!stage || !wrap) return;
          const availW = Math.max(320, stage.clientWidth - 24);
          const availH = Math.max(240, stage.clientHeight - 24);
          const scale = Math.min(1, availW / 1366, availH / 768);
          wrap.style.transform = `scale(${scale})`;
          if (scaleTag) scaleTag.textContent = `${Math.round(scale * 100)}%`;
        };

        vpResizeHandler = updateScale;
        window.addEventListener('resize', vpResizeHandler);
        updateScale();

        vpKeyHandler = (ev) => {
          if (ev.key === 'Escape') closeChromebookPreview();
        };
        window.addEventListener('keydown', vpKeyHandler);

        $('dbg-vp-close-btn')?.addEventListener('click', () => {
          playSelectSound();
          closeChromebookPreview();
        });
        $('dbg-vp-popout-btn')?.addEventListener('click', () => {
          playSelectSound();
          window.open(buildPreviewUrl(), 'polygolf_chromebook_1366x768', 'width=1366,height=768,resizable=yes');
        });
      };

      chromebookBtn.addEventListener('click', () => {
        playSelectSound();
        openChromebookPreview();
      });
    }
  }

  refreshStatusDisplays();

  return {
    notifyHudSync: (channel) => {
      if (channel === 'dropRate' || panel?.classList.contains('open')) {
        refreshStatusDisplays();
      }
      enforceResourceChannel(channel);
    },
    canOverrideMulliganRule: () => flags.infiniteMulligan,
    refreshPanelStatus: refreshStatusDisplays,
  };
}
