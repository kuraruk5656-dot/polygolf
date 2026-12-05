// タイトル画面セーブ連携・作戦ブリーフィング画面・実績アーカイブ画面モジュール
// 依存先: ./save-profile.js, ./audio.js, ./ui-overlays.js のみ（DAG遵守）

import {
  DEFAULT_SUPPORT_UPGRADE_MASTER,
  DEFAULT_ACHIEVEMENT_MASTER,
  calculateHackerRankInfo,
  evaluateSupportLoadout,
  loadProfileFromStorage,
  saveProfileToStorage,
  loadRunFromStorage,
  hasSavedRun,
  exportSaveToJsonString,
  parseAndValidateSaveJson,
  importValidatedSaveBundle,
} from './save-profile.js';
import { playSelectSound, playClickSound, playErrorSound } from './audio.js';
import { showToast } from './ui-overlays.js';

const $ = (id) => document.getElementById(id);

const DIFFICULTY_DEFS = [
  {
    id: 'normal',
    name: 'SEC-LV 1：標準防壁',
    desc: '基本セキュリティ構成（全12階層・予測補助あり）。初めて任務に挑むオペレーター向け。',
    floors: 12,
    xpMult: 1.0,
    unlockReq: null,
  },
  {
    id: 'hard',
    name: 'SEC-LV 2：高密度暗号',
    desc: '迎撃防壁（ICE）の出現率と階層数が増加（全15階層・獲得XP 1.3倍）。',
    floors: 15,
    xpMult: 1.3,
    unlockReq: 'first_clear',
  },
  {
    id: 'nightmare',
    name: 'SEC-LV 3：深淵プロトコル',
    desc: '最深部18階層・暴走AIの特殊干渉が強化される最高難度（獲得XP 1.7倍）。',
    floors: 18,
    xpMult: 1.7,
    unlockReq: 'hard_clear',
  },
];

let metaHooks = {
  onStartNewRun: null,   // ({ difficulty, selectedUpgrades, freeplay }) => void
  onResumeRun: null,     // (runSave) => void
  onFreeplayChanged: null, // (isFreeplay) => void
};

let currentProfile = loadProfileFromStorage();
let isFreeplayMode = false;
let selectedDifficultyId = 'normal';
let selectedUpgradeIds = [];

export function bindMetaScreenHooks(hooks = {}) {
  metaHooks = { ...metaHooks, ...hooks };
}

export function getActiveProfileState() {
  return {
    profile: currentProfile,
    freeplay: isFreeplayMode,
  };
}

export function refreshTitleSaveUI() {
  currentProfile = loadProfileFromStorage();
  const rankInfo = calculateHackerRankInfo(currentProfile.totalXp || 0);

  const rankEl = $('title-hacker-rank');
  const titleEl = $('title-hacker-title');
  if (rankEl) rankEl.textContent = String(rankInfo.rank);
  if (titleEl) titleEl.textContent = rankInfo.title;

  const btnContinue = $('btn-continue');
  if (btnContinue) {
    btnContinue.classList.toggle('hidden', !hasSavedRun());
  }
}

export function openBriefingScreen() {
  currentProfile = loadProfileFromStorage();
  const savedLoadout = Array.isArray(currentProfile.lastLoadout) ? [...currentProfile.lastLoadout] : [];
  selectedUpgradeIds = savedLoadout;

  $('title-screen')?.classList.add('hidden');
  $('briefing-screen')?.classList.remove('hidden');
  renderBriefingScreen();
}

function renderBriefingScreen() {
  const rankInfo = calculateHackerRankInfo(currentProfile.totalXp || 0);
  const effectiveCap = isFreeplayMode ? 99 : rankInfo.resourceCap;

  // 難易度リスト描画
  const diffGrid = $('brief-difficulty-grid');
  if (diffGrid) {
    diffGrid.innerHTML = '';
    DIFFICULTY_DEFS.forEach((diff) => {
      const unlocked =
        isFreeplayMode ||
        !diff.unlockReq ||
        (currentProfile.unlockedAchievements || []).includes(diff.unlockReq);
      const card = document.createElement('div');
      card.className = `brief-card ${selectedDifficultyId === diff.id ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
      card.innerHTML = `
        <div class="brief-card-head">
          <span>${diff.name}</span>
          <span>XP ×${diff.xpMult.toFixed(1)}</span>
        </div>
        <div class="brief-card-desc">${unlocked ? diff.desc : '【ロック中】下位セキュリティの突破で開放'}</div>
      `;
      if (unlocked) {
        card.onclick = () => {
          playClickSound();
          selectedDifficultyId = diff.id;
          renderBriefingScreen();
        };
      }
      diffGrid.appendChild(card);
    });
  }

  // 支援アップグレード一覧描画
  const upGrid = $('brief-upgrade-grid');
  const evalRes = evaluateSupportLoadout(
    selectedUpgradeIds,
    isFreeplayMode
      ? {
          ...currentProfile,
          totalXp: 99999,
          unlockedUpgrades: DEFAULT_SUPPORT_UPGRADE_MASTER.map((u) => u.id),
        }
      : currentProfile
  );

  // 上限超過時は末尾を自動調整
  if (!evalRes.valid && selectedUpgradeIds.length > 0) {
    selectedUpgradeIds.pop();
    return renderBriefingScreen();
  }

  if (upGrid) {
    upGrid.innerHTML = '';
    DEFAULT_SUPPORT_UPGRADE_MASTER.forEach((up) => {
      const isUnlocked =
        isFreeplayMode ||
        !up.unlockAchievement ||
        (currentProfile.unlockedUpgrades || []).includes(up.id) ||
        (currentProfile.unlockedAchievements || []).includes(up.unlockAchievement);
      const isSelected = selectedUpgradeIds.includes(up.id);
      const canAfford = isSelected || evalRes.totalCost + up.cost <= effectiveCap;

      const card = document.createElement('div');
      card.className = `brief-card ${isSelected ? 'selected' : ''} ${!isUnlocked || !canAfford ? 'locked' : ''}`;
      card.innerHTML = `
        <div class="brief-card-head">
          <span>${up.name}</span>
          <span>${up.cost} PT</span>
        </div>
        <div class="brief-card-desc">${isUnlocked ? up.desc : '【実績未解除】特定実績の達成で開放'}</div>
      `;
      if (isUnlocked && canAfford) {
        card.onclick = () => {
          playClickSound();
          if (isSelected) {
            selectedUpgradeIds = selectedUpgradeIds.filter((id) => id !== up.id);
          } else {
            selectedUpgradeIds.push(up.id);
          }
          renderBriefingScreen();
        };
      }
      upGrid.appendChild(card);
    });
  }

  // ヘッダー・プレビュー更新
  if ($('brief-rank-val')) $('brief-rank-val').textContent = String(rankInfo.rank);
  if ($('brief-rank-name')) $('brief-rank-name').textContent = rankInfo.title;
  if ($('brief-cost-used')) $('brief-cost-used').textContent = String(evalRes.totalCost);
  if ($('brief-cost-cap')) $('brief-cost-cap').textContent = isFreeplayMode ? '∞' : String(rankInfo.resourceCap);

  const previewEl = $('brief-stat-preview');
  if (previewEl) {
    const baseHp = 10 + (evalRes.bonuses.maxHp || 0);
    const baseCr = 50 + (evalRes.bonuses.credits || 0);
    const baseUndo = 3 + (evalRes.bonuses.maxUndo || 0);
    const baseMulligan = 3 + (evalRes.bonuses.mulligan || 0);
    previewEl.innerHTML = `
      <div class="stat-chip">初期HP: <strong>${baseHp}</strong></div>
      <div class="stat-chip">初期クレジット: <strong>${baseCr} CR</strong></div>
      <div class="stat-chip">最大UNDO: <strong>${baseUndo} 回</strong></div>
      <div class="stat-chip">引き直し: <strong>${baseMulligan} 回</strong></div>
    `;
  }
}

export function openArchiveScreen() {
  currentProfile = loadProfileFromStorage();
  $('title-screen')?.classList.add('hidden');
  $('archive-screen')?.classList.remove('hidden');

  const unlockedSet = new Set(currentProfile.unlockedAchievements || []);
  if ($('arch-total-xp')) $('arch-total-xp').textContent = String(currentProfile.totalXp || 0);
  if ($('arch-unlocked-count')) $('arch-unlocked-count').textContent = String(unlockedSet.size);
  if ($('arch-total-count')) $('arch-total-count').textContent = String(DEFAULT_ACHIEVEMENT_MASTER.length);

  const statsEl = $('arch-stats-grid');
  if (statsEl) {
    const st = currentProfile.stats || {};
    statsEl.innerHTML = `
      <div class="stat-chip">総クリア回数: <strong>${st.totalClears || 0}</strong></div>
      <div class="stat-chip">最高到達階層: <strong>${st.maxFloorReached || 0} F</strong></div>
      <div class="stat-chip">総パネル格納数: <strong>${st.totalGoals || 0}</strong></div>
    `;
  }

  const listEl = $('arch-list-grid');
  if (listEl) {
    listEl.innerHTML = '';
    DEFAULT_ACHIEVEMENT_MASTER.forEach((ach) => {
      const done = unlockedSet.has(ach.id);
      const card = document.createElement('div');
      card.className = `brief-card ${done ? 'selected' : 'locked'}`;
      card.innerHTML = `
        <div class="brief-card-head">
          <span>${done ? '★ ' : '🔒 '}${ach.name}</span>
          <span>${done ? 'UNLOCKED' : 'LOCKED'}</span>
        </div>
        <div class="brief-card-desc">${ach.desc}</div>
      `;
      listEl.appendChild(card);
    });
  }
}

export function initMetaScreenListeners() {
  // フリープレイ切替
  const chkFreeplay = $('chk-freeplay-mode');
  if (chkFreeplay) {
    chkFreeplay.onchange = () => {
      isFreeplayMode = chkFreeplay.checked;
      playClickSound();
      if (metaHooks.onFreeplayChanged) metaHooks.onFreeplayChanged(isFreeplayMode);
      showToast(isFreeplayMode ? 'フリープレイ / 検証モードを有効化しました（全要素一時開放）' : '通常モードに戻しました');
    };
  }

  // つづきから（中断セーブ再開）
  $('btn-continue')?.addEventListener('click', () => {
    const runSave = loadRunFromStorage();
    if (!runSave) {
      playErrorSound();
      showToast('再開可能な中断データが見つかりません。');
      refreshTitleSaveUI();
      return;
    }
    playSelectSound();
    $('title-screen')?.classList.add('hidden');
    if (metaHooks.onResumeRun) metaHooks.onResumeRun(runSave);
  });

  // ブリーフィング画面の起動・戻る・出撃
  $('btn-brief-back')?.addEventListener('click', () => {
    playClickSound();
    $('briefing-screen')?.classList.add('hidden');
    $('title-screen')?.classList.remove('hidden');
    refreshTitleSaveUI();
  });

  $('btn-brief-launch')?.addEventListener('click', () => {
    playSelectSound();
    if (!isFreeplayMode) {
      currentProfile.lastLoadout = [...selectedUpgradeIds];
      saveProfileToStorage(currentProfile);
    }
    const evalRes = evaluateSupportLoadout(selectedUpgradeIds, currentProfile);
    const diffObj = DIFFICULTY_DEFS.find((d) => d.id === selectedDifficultyId) || DIFFICULTY_DEFS[0];

    $('briefing-screen')?.classList.add('hidden');
    if (metaHooks.onStartNewRun) {
      metaHooks.onStartNewRun({
        difficulty: diffObj,
        selectedUpgradeIds: [...selectedUpgradeIds],
        bonuses: evalRes.bonuses,
        freeplay: isFreeplayMode,
      });
    }
  });

  // 実績アーカイブ画面
  $('btn-achievements')?.addEventListener('click', () => {
    playSelectSound();
    openArchiveScreen();
  });

  $('btn-archive-back')?.addEventListener('click', () => {
    playClickSound();
    $('archive-screen')?.classList.add('hidden');
    $('title-screen')?.classList.remove('hidden');
  });

  // JSON書き出し（タイトル＆歯車メニュー）
  const handleExportJson = () => {
    playClickSound();
    const jsonStr = exportSaveToJsonString({ includeRun: hasSavedRun() });
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url;
    a.download = `polygon-golf-save-${dateTag}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('セーブデータをJSONファイルとして書き出しました。');
  };

  $('btn-export-json')?.addEventListener('click', handleExportJson);
  $('menu-export-json-btn')?.addEventListener('click', handleExportJson);

  // JSON読み込み
  const fileInput = $('input-import-json');
  $('btn-import-json')?.addEventListener('click', () => {
    playClickSound();
    fileInput?.click();
  });

  if (fileInput) {
    fileInput.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = parseAndValidateSaveJson(text);
        if (!parsed.valid) {
          playErrorSound();
          showToast(`読み込み失敗: ${parsed.error || '不正なJSONフォーマットです'}`);
          return;
        }
        if (!window.confirm('現在のブラウザ内セーブデータを上書きして読み込みますか？')) {
          return;
        }
        importValidatedSaveBundle(parsed.bundle);
        refreshTitleSaveUI();
        playSelectSound();
        showToast('JSONセーブデータの読み込みが完了しました。');
      } catch (err) {
        playErrorSound();
        showToast('ファイルの読み込み中にエラーが発生しました。');
      } finally {
        fileInput.value = '';
      }
    };
  }

  refreshTitleSaveUI();
}
