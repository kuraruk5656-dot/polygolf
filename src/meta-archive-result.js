// 実績アーカイブ画面・リザルト画面（XP明細・ランク進捗・解法リキャップ）・3D報酬開封画面モジュール
// 依存先：./save-profile.js, ./masters.js, ./audio.js, ./ui-overlays.js のみ（DAG遵守）

import {
  ACHIEVEMENT_MASTER,
  ARCHIVE_LOG_MASTER,
  BOSS_SPECIAL_RULES_POOL,
  CARD_MASTER,
  DANGER_RANK_CONFIG,
  DIFFICULTY_MASTER,
  HOME_MAIL_MASTER,
  SKILL_MASTER,
  getArchiveLogById,
  getCardById,
  getDifficultyConfig,
  getHomeMailById,
  getSkillById,
  getSupportCostPt,
  getSupportUpgradeById,
  compareAchievementsBySortOrder,
  compareBossRulesBySortOrder,
  compareCardsBySortOrder,
  compareSkillsBySortOrder,
} from './masters.js';
import {
  buildUnlockedRewardItems,
  calculateHackerRankInfo,
  calculateRunXpBreakdown,
  getProfileRankInfo,
  loadProfileFromStorage,
  getAchievementProgress,
} from './save-profile.js';
import {
  playClickSound,
  playRankUpSound,
  playRewardBoxOpenSound,
  playSelectSound,
} from './audio.js';
import {
  buildCardDecoSvg,
  buildRingEmblemSvg,
  createModalCardElement,
  formatEffectHtml,
  getRarityLabel,
  showEuclidDirectMessage,
  showEuclidMessage,
} from './ui-overlays.js';

const $ = (id) => document.getElementById(id);

let archiveHooks = {
  getProfile: () => loadProfileFromStorage(),
  onBackToHome: () => {},
  onBackToTitle: () => {},
  onOpenMailModal: () => {},
  prepareReward3dStage: () => {},
  leaveReward3dStage: () => {},
  playRewardBoxUnlockEffect: async () => {},
};

const CATEGORY_CLASS_MAP = {
  '平行移動': 'cat-translate',
  '回転移動': 'cat-rotate',
  '対称移動': 'cat-reflect',
  '特殊': 'cat-special',
  '状態異常': 'cat-status',
};

const CATEGORY_COLOR_MAP = {
  '平行移動': '#38bdf8',
  '回転移動': '#f472b6',
  '対称移動': '#facc15',
  '特殊': '#34d399',
  '状態異常': '#fb7185',
};

const NODE_LABEL_MAP = {
  normal: '通常',
  hard: 'ハード',
  boss: 'ラストボス',
};

const REWARD_BOX_SVG_SUPPORT_POINT = '<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="rgba(250,204,21,0.22)"/><path d="M12 7v6M9 10h6" stroke="#ffffff"/></svg>';

const BOX_TYPE_META = {
  card: { icon: '', label: '新規カード解放ボックス' },
  skill: { icon: '', label: '新規スキル解放ボックス' },
  support: { icon: '', label: '支援契約プログラム' },
  support_point: { icon: REWARD_BOX_SVG_SUPPORT_POINT, label: '支援ポイント拡張' },
  system: { icon: '', label: 'システム権限拡張' },
  credit: { icon: '', label: '資金提供' },
};

const ARCHIVE_SVG_STAR = '<svg class="archive-inline-svg is-star" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.2 17.9 20.9 12 17.7 6.1 20.9 7.3 14.2 2.4 9.5 9.1 8.6 12 2.5"/></svg>';
const ARCHIVE_SVG_SPARKLE = '<svg class="archive-inline-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" fill="currentColor" fill-opacity="0.22"/><path d="M19 3v3M17.5 4.5h3M5 17v3M3.5 18.5h3"/></svg>';
const ARCHIVE_SVG_CARDS = '<svg class="archive-inline-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="3" width="12" height="16" rx="2" fill="currentColor" fill-opacity="0.18"/><path d="M5 7v12a2 2 0 0 0 2 2h9"/><path d="M13 8l2.5 3-2.5 3-2.5-3z" fill="currentColor" fill-opacity="0.4"/></svg>';
const ARCHIVE_SVG_WARN = '<svg class="archive-inline-svg is-warn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" fill="currentColor" fill-opacity="0.18"/><path d="M12 9v4M12 17h.01"/></svg>';
const ARCHIVE_SVG_LOG = '<svg class="archive-inline-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2" fill="currentColor" fill-opacity="0.16"/><path d="M3.5 8l8.5 6 8.5-6"/></svg>';

function buildArchiveLogRowIconSvg(isStory = false) {
  const stroke = isStory ? '#ff7a92' : 'var(--ui-accent, #38bdf8)';
  const fillBody = isStory ? 'rgba(255, 59, 92, 0.14)' : 'rgba(56, 189, 248, 0.14)';
  return `<svg width="34" height="28" viewBox="0 0 40 32" fill="none" aria-hidden="true">
    <rect x="8" y="4" width="24" height="15" rx="1.5" fill="rgba(226, 232, 240, 0.16)" stroke="${stroke}" stroke-width="1.4"/>
    <line x1="12" y1="8.5" x2="28" y2="8.5" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/>
    <line x1="12" y1="12.5" x2="23" y2="12.5" stroke="${stroke}" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M4 13L20 2L36 13V27C36 28.1 35.1 29 34 29H6C4.9 29 4 28.1 4 27V13Z" fill="${fillBody}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M4 13L20 22L36 13" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>
  </svg>`;
}

function resolveUnlockedArchiveLogs(profile) {
  const unlockedIds = Array.isArray(profile?.storyState?.unlockedLogIds)
    ? profile.storyState.unlockedLogIds
    : [];
  const pendingMails = Array.isArray(profile?.storyState?.pendingHomeMails)
    ? profile.storyState.pendingHomeMails
    : [];
  const pendingById = new Map(pendingMails.map((m) => [m.id, m]));
  const result = [];
  const seen = new Set();
  for (const rawId of unlockedIds) {
    if (typeof rawId !== 'string' || !rawId.trim() || seen.has(rawId)) continue;
    seen.add(rawId);
    const logDef = getArchiveLogById(rawId);
    if (logDef) {
      const cat = logDef.category === 'story' ? 'story' : 'flavor';
      result.push({
        id: logDef.id,
        category: cat,
        sender: logDef.sender || '記録アーカイブ',
        subject: logDef.subject || logDef.title || rawId,
        body: logDef.body || '',
        badgeText: cat === 'story' ? '重要通信' : '発見した記録',
      });
      continue;
    }
    const mailDef = getHomeMailById(rawId) || pendingById.get(rawId);
    if (mailDef) {
      const cat = mailDef.mailType === 'story' ? 'story' : 'flavor';
      result.push({
        id: mailDef.id,
        category: cat,
        sender: mailDef.sender || '不明な送信元',
        subject: mailDef.subject || rawId,
        body: mailDef.body || '',
        badgeText: cat === 'story' ? '重要通信' : '発見した記録',
      });
    }
  }
  return result;
}

const ARCHIVE_TABS = [
  { id: 'all', label: 'すべて', category: null },
  { id: 'progress', label: '進行', category: '進行・難易度達成' },
  { id: 'trick', label: 'バトル技巧', category: 'バトル技巧・学習達成' },
  { id: 'cumulative', label: '累計', category: '累計・プレイ統計' },
  { id: 'rank', label: 'ランク', category: 'ハッカーランク到達' },
];

let listenersBound = false;
let activeArchiveTab = 'all';
let cachedArchiveProfile = null;
let activeCodexTab = 'skills';
let activeCodexFilter = 'all';
let cachedCodexProfile = null;
let isCodexPickOverlayVisible = false;
let activeAnimToken = 0;
let skipResultAnimRequested = false;
let lastResultPayload = null;
let rewardBoxStates = [];
let isRewardOpening = false;

const sleepMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function ensureArchiveRewardPopover() {
  let pop = $('archive-reward-popover');
  if (!pop) {
    pop = document.createElement('div');
    pop.id = 'archive-reward-popover';
    pop.className = 'archive-reward-popover';
    pop.setAttribute('role', 'tooltip');
    pop.setAttribute('aria-hidden', 'true');
    document.body.appendChild(pop);
  }
  return pop;
}

function hideArchiveRewardPopover() {
  const pop = $('archive-reward-popover');
  if (!pop) return;
  pop.classList.remove('is-visible');
  pop.style.display = 'none';
  pop.setAttribute('aria-hidden', 'true');
}

function showArchiveRewardPopover(triggerEl, item) {
  if (!triggerEl || !item) return;
  const pop = ensureArchiveRewardPopover();
  pop.innerHTML = '';
  pop.appendChild(buildOpenedRewardVisual(item));
  pop.style.display = 'block';
  pop.style.visibility = 'hidden';
  pop.setAttribute('aria-hidden', 'false');

  const rect = triggerEl.getBoundingClientRect();
  const popW = pop.offsetWidth || 294;
  const popH = pop.offsetHeight || 290;
  const pad = 12;

  let left = rect.left + (rect.width - popW) / 2;
  left = Math.max(pad, Math.min(window.innerWidth - popW - pad, left));

  let top = rect.top - popH - 10;
  if (top < pad) {
    top = Math.min(window.innerHeight - popH - pad, rect.bottom + 10);
  }

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(Math.max(pad, top))}px`;
  pop.style.visibility = 'visible';
  pop.classList.add('is-visible');
}

/**
 * メタ画面（アーカイブ／リザルト／報酬開封）用の外部フックを注入し、イベント結線を行う
 */
export function bindMetaArchiveResultHooks(hooks = {}) {
  Object.assign(archiveHooks, hooks);
  ensureMetaResultListeners();
}

function ensureMetaResultListeners() {
  if (listenersBound) return;
  listenersBound = true;

  const backBtn = $('archive-back-btn');
  if (backBtn) {
    backBtn.onclick = () => {
      playSelectSound();
      hideArchiveRewardPopover();
      const screen = $('archive-screen');
      if (screen) screen.style.display = 'none';
      archiveHooks.onBackToHome();
    };
  }

  const codexBackBtn = $('codex-back-btn');
  if (codexBackBtn) {
    codexBackBtn.onclick = () => {
      playSelectSound();
      const screen = $('codex-screen');
      if (screen) screen.style.display = 'none';
      archiveHooks.onBackToHome();
    };
  }

  const achListEl = $('archive-ach-list');
  if (achListEl) {
    achListEl.addEventListener('scroll', hideArchiveRewardPopover, { passive: true });
  }

  const profileBackBtn = $('profile-back-btn');
  if (profileBackBtn) {
    profileBackBtn.onclick = () => {
      playSelectSound();
      const detailModal = $('profile-history-detail-modal');
      if (detailModal) detailModal.style.display = 'none';
      const screen = $('profile-screen');
      if (screen) screen.style.display = 'none';
      archiveHooks.onBackToHome();
    };
  }

  const historyDetailModal = $('profile-history-detail-modal');
  $('profile-history-detail-close-btn')?.addEventListener('click', () => {
    playClickSound();
    if (historyDetailModal) historyDetailModal.style.display = 'none';
  });
  historyDetailModal?.addEventListener('click', (e) => {
    if (e.target === historyDetailModal) {
      playClickSound();
      historyDetailModal.style.display = 'none';
    }
  });

  const closeResultAndGoHome = () => {
    playSelectSound();
    activeAnimToken += 1;
    flushResultCrossfade();
    dismissActiveRewardReveal();
    archiveHooks.leaveReward3dStage?.();
    const resScreen = $('run-result-screen');
    if (resScreen) resScreen.style.display = 'none';
    const rewScreen = $('run-reward-screen');
    if (rewScreen) rewScreen.style.display = 'none';
    const analyticsModal = $('result-analytics-modal');
    if (analyticsModal) analyticsModal.style.display = 'none';
    archiveHooks.onBackToHome();
  };

  $('result-home-btn')?.addEventListener('click', closeResultAndGoHome);

  const analyticsModal = $('result-analytics-modal');
  $('result-open-analytics-btn')?.addEventListener('click', () => {
    playSelectSound();
    if (analyticsModal) analyticsModal.style.display = 'flex';
  });
  $('result-analytics-close-btn')?.addEventListener('click', () => {
    playClickSound();
    if (analyticsModal) analyticsModal.style.display = 'none';
  });
  analyticsModal?.addEventListener('click', (e) => {
    if (e.target === analyticsModal) {
      playClickSound();
      analyticsModal.style.display = 'none';
    }
  });

  $('result-to-reward-btn')?.addEventListener('click', () => {
    if (rewardBoxStates.length === 0) return;
    playSelectSound();
    activeAnimToken += 1;
    openRunRewardScreen();
  });

  $('reward-back-result-btn')?.addEventListener('click', () => {
    if (isRewardOpening) return;
    playSelectSound();
    dismissActiveRewardReveal();
    archiveHooks.leaveReward3dStage?.();
    const rewScreen = $('run-reward-screen');
    if (rewScreen) rewScreen.style.display = 'none';
    syncResultHomeButtonsVisibility();
    const resScreen = $('run-result-screen');
    if (resScreen) resScreen.style.display = 'flex';
  });

  $('reward-open-all-home-btn')?.addEventListener('click', () => {
    void handleOpenAllAndGoHome(closeResultAndGoHome);
  });
}

/**
 * 実績アーカイブ画面のイベント結線を行う
 */
export function initArchive(hooks = {}) {
  bindMetaArchiveResultHooks(hooks);
}

/**
 * アーカイブ（実績確認）画面を描画する（タブ切替＋左端ネオン点灯1列縦スクロールリスト）
 */
function renderArchiveContent(profile) {
  const rankInfo = getProfileRankInfo(profile);
  const unlockedSet = new Set(profile?.unlockedAchievements || []);
  const st = profile?.stats || {};

  const summaryBar = $('archive-summary-bar');
  if (summaryBar) {
    summaryBar.innerHTML = `
      <span>RANK <strong>${rankInfo.rank}</strong>（${rankInfo.title}）</span>
      <span>累計XP: <strong>${rankInfo.currentXp}</strong></span>
      <span>実績解除: <strong>${unlockedSet.size} / ${ACHIEVEMENT_MASTER.length}</strong></span>
      <span>クリア回数: <strong>${profile?.clearCount || 0}</strong></span>
      <span>最高到達階層: <strong>${profile?.bestFloor || 1} F</strong></span>
      <span>最高クリア難易度: <strong>${st.maxClearedDifficulty ? `SEC-${String(st.maxClearedDifficulty).padStart(2, '0')}` : '未達成'}</strong></span>
    `;
  }

  const tabsEl = $('archive-category-tabs');
  if (tabsEl) {
    tabsEl.innerHTML = '';
    ARCHIVE_TABS.forEach((tab) => {
      const subset = tab.category
        ? ACHIEVEMENT_MASTER.filter((a) => a.category === tab.category)
        : ACHIEVEMENT_MASTER;
      const doneCnt = subset.filter((a) => unlockedSet.has(a.id)).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.setAttribute('aria-selected', String(activeArchiveTab === tab.id));
      btn.className = `archive-tab-btn ${activeArchiveTab === tab.id ? 'active' : ''}`;
      btn.innerHTML = `<span>${tab.label}</span><span class="archive-tab-count">${doneCnt}/${subset.length}</span>`;
      btn.onclick = () => {
        playClickSound();
        hideArchiveRewardPopover();
        activeArchiveTab = tab.id;
        renderArchiveContent(profile);
      };
      tabsEl.appendChild(btn);
    });
  }

  const activeTabDef = ARCHIVE_TABS.find((t) => t.id === activeArchiveTab) || ARCHIVE_TABS[0];
  const filtered = (activeTabDef.category
    ? ACHIEVEMENT_MASTER.filter((a) => a.category === activeTabDef.category)
    : [...ACHIEVEMENT_MASTER]
  ).sort(compareAchievementsBySortOrder);

  const listEl = $('archive-ach-list');
  if (listEl) {
    hideArchiveRewardPopover();
    listEl.innerHTML = '';
    filtered.forEach((ach) => {
      const unlocked = unlockedSet.has(ach.id);
      const rewardItems = buildUnlockedRewardItems({ newlyUnlocked: [ach], isCleared: false });

      let progressHtml = '';
      if (ach.conditionType === 'cumulative') {
        const prog = getAchievementProgress(ach.id, profile);
        if (prog) {
          const pct = Math.min(100, Math.max(0, (prog.current / prog.target) * 100));
          progressHtml = `
            <div class="ach-progress-bar-wrap" style="margin-top: 8px;">
              <div style="display:flex; justify-content:space-between; font-size:0.75rem; color:#94a3b8; margin-bottom:4px; font-weight:700;">
                <span>進行状況</span>
                <span>${prog.current} / ${prog.target}</span>
              </div>
              <div style="height: 6px; background: rgba(15, 23, 42, 0.9); border-radius: 999px; border: 1px solid rgba(148,163,184,0.3); overflow: hidden;">
                <div style="height: 100%; width: ${pct}%; background: ${unlocked ? 'linear-gradient(90deg, #facc15, #38bdf8)' : '#38bdf8'}; transition: width 0.3s ease;"></div>
              </div>
            </div>
          `;
        }
      }

      const row = document.createElement('div');
      row.className = `archive-ach-row ${unlocked ? 'unlocked' : 'locked'}`;
      row.innerHTML = `
        <div class="ach-neon-indicator" aria-hidden="true">
          <span class="ach-status-dot"></span>
        </div>
        <div class="ach-row-content">
          <div class="ach-row-head">
            <span class="ach-row-title">${unlocked ? ARCHIVE_SVG_STAR : ''}${ach.name}</span>
            <div class="ach-row-tags">
              <span class="briefing-mini-badge">${ach.category}</span>
              <span class="briefing-mini-badge" style="color:${unlocked ? '#fde047' : '#94a3b8'};border-color:${unlocked ? '#facc15' : 'rgba(148,163,184,.35)'}">${unlocked ? 'UNLOCKED' : 'LOCKED'}</span>
            </div>
          </div>
          <div class="ach-row-desc">${ach.conditionText}</div>
          ${progressHtml}
          <div class="ach-row-reward"></div>
        </div>
      `;

      const rewardLine = row.querySelector('.ach-row-reward');
      if (rewardLine) {
        const label = document.createElement('span');
        label.textContent = '開放報酬: ';
        rewardLine.appendChild(label);

        if (rewardItems.length === 0) {
          const noneSpan = document.createElement('span');
          noneSpan.textContent = 'なし';
          rewardLine.appendChild(noneSpan);
        } else {
          rewardItems.forEach((item) => {
            const pill = document.createElement('span');
            pill.className = 'ach-reward-pill';
            pill.tabIndex = 0;
            pill.textContent = item.title;
            pill.addEventListener('mouseenter', () => showArchiveRewardPopover(pill, item));
            pill.addEventListener('focus', () => showArchiveRewardPopover(pill, item));
            pill.addEventListener('mouseleave', hideArchiveRewardPopover);
            pill.addEventListener('blur', hideArchiveRewardPopover);
            rewardLine.appendChild(pill);
          });
        }
      }

      listEl.appendChild(row);
    });
    listEl.scrollTop = 0;
  }
}

/**
 * アーカイブ（実績確認）画面を開く（背面ホログラム地球儀は透過維持）
 */
export function openArchiveScreen(profileOverride = null) {
  ensureMetaResultListeners();
  cachedArchiveProfile = profileOverride || archiveHooks.getProfile();
  renderArchiveContent(cachedArchiveProfile);

  const homeScreen = $('home-screen');
  if (homeScreen) homeScreen.style.display = 'none';
  const codexScreen = $('codex-screen');
  if (codexScreen) codexScreen.style.display = 'none';
  const profileScreen = $('profile-screen');
  if (profileScreen) profileScreen.style.display = 'none';
  const screen = $('archive-screen');
  if (screen) screen.style.display = 'flex';
}

const CODEX_TABS = [
  { id: 'skills', label: 'スキル', iconSvg: ARCHIVE_SVG_SPARKLE },
  { id: 'cards', label: 'カード', iconSvg: ARCHIVE_SVG_CARDS },
  { id: 'rules', label: 'ステージ特殊効果', iconSvg: ARCHIVE_SVG_WARN },
  { id: 'logs', label: 'ログ', iconSvg: ARCHIVE_SVG_LOG },
];

const CODEX_FILTER_DEFS = {
  skills: [
    { id: 'all', label: 'すべて' },
    { id: 'common', label: 'COMMON' },
    { id: 'strange', label: 'UNCOMMON' },
    { id: 'rare', label: 'RARE' },
    { id: 'encountered', label: '遭遇済みのみ' },
  ],
  cards: [
    { id: 'all', label: 'すべて' },
    { id: '平行移動', label: '平行移動' },
    { id: '回転移動', label: '回転移動' },
    { id: '対称移動', label: '対称移動' },
    { id: '特殊', label: '特殊' },
    { id: '状態異常', label: '状態異常' },
    { id: 'encountered', label: '遭遇済みのみ' },
  ],
  rules: [
    { id: 'all', label: 'すべて' },
    { id: 'hard', label: 'ハード対象' },
    { id: 'boss', label: 'ボス対象' },
    { id: '低', label: '危険度: 低' },
    { id: '中', label: '危険度: 中' },
    { id: '高', label: '危険度: 高' },
    { id: '極高', label: '危険度: 極高' },
    { id: 'encountered', label: '遭遇済みのみ' },
  ],
  logs: [
    { id: 'all', label: 'すべて' },
    { id: 'story', label: '重要通信' },
    { id: 'flavor', label: '発見した記録' },
  ],
};

function buildCodexSkillElement(sk) {
  const rar = sk['レアリティ'] || 'common';
  const rarColor = rar === 'rare' ? '#f1c40f' : (rar === 'strange' ? '#c084fc' : '#74b9ff');
  const el = document.createElement('div');
  el.className = `skill-card grid-card-bg rar-${rar}`;
  el.innerHTML = `
    ${buildCardDecoSvg(rar, rarColor, true)}
    <div class="skill-card-content">
      <div>
        <div class="skill-card-head">
          <span class="skill-card-no">NO.${String(sk.id).padStart(2, '0')}</span>
          <span class="pile-card-rar" style="color:${rarColor}">${getRarityLabel(rar)}</span>
        </div>
        <div class="skill-card-icon-wrap">
          ${buildRingEmblemSvg(rar, rarColor, true)}
          <div class="skill-card-icon" style="color:${rarColor}">✦</div>
        </div>
        <div class="skill-card-title">${sk['スキル名']}</div>
      </div>
      <div class="skill-card-desc"><div>${formatEffectHtml(sk['スキル効果'])}</div></div>
    </div>
  `;
  return el;
}

/**
 * 表示中の全スキル／カードパネルのピック数オーバーレイ表示状態を同期する
 */
function syncCodexPickOverlayState() {
  const wrap = $('codex-content-wrap');
  if (!wrap) return;
  wrap.querySelectorAll('.codex-pickable').forEach((cardEl) => {
    cardEl.classList.toggle('is-pick-open', isCodexPickOverlayVisible);
    cardEl.setAttribute('aria-pressed', String(isCodexPickOverlayVisible));
    const overlayEl = cardEl.querySelector('.codex-pick-overlay');
    if (overlayEl) {
      overlayEl.setAttribute('aria-hidden', String(!isCodexPickOverlayVisible));
    }
  });
}

/**
 * アーカイブのスキル／カードパネルに合計ピック数オーバーレイの全体トグルを付与する
 */
function attachCodexPickOverlay(el, pickCount) {
  const safeCount = Math.max(0, Math.floor(Number(pickCount) || 0));
  el.classList.add('codex-pickable');
  if (isCodexPickOverlayVisible) {
    el.classList.add('is-pick-open');
  }
  el.setAttribute('tabindex', '0');
  el.setAttribute('role', 'button');
  el.setAttribute('aria-pressed', String(isCodexPickOverlayVisible));

  const overlay = document.createElement('div');
  overlay.className = 'codex-pick-overlay';
  overlay.setAttribute('aria-hidden', String(!isCodexPickOverlayVisible));
  overlay.innerHTML = `
    <div class="codex-pick-overlay-label">合計ピック数</div>
    <div class="codex-pick-overlay-count">${safeCount}<span>回</span></div>
    <div class="codex-pick-overlay-sub">選択肢 ＋ ショップ購入</div>
  `;
  el.appendChild(overlay);

  const toggleAllOverlays = () => {
    playClickSound();
    isCodexPickOverlayVisible = !isCodexPickOverlayVisible;
    syncCodexPickOverlayState();
  };

  el.addEventListener('click', toggleAllOverlays);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleAllOverlays();
    }
  });
  return el;
}

function buildCodexLockedCardElement(noLabel, subText, tagText = 'LOCKED') {
  const el = document.createElement('div');
  el.className = 'codex-locked-card';
  el.innerHTML = `
    <div class="codex-locked-head">
      <span>${noLabel}</span>
      <span class="briefing-mini-badge">${tagText}</span>
    </div>
    <div class="codex-locked-emblem">?</div>
    <div>
      <div class="codex-locked-title">？？？</div>
      <div class="codex-locked-sub">${subText}</div>
    </div>
  `;
  return el;
}

function renderCodexContent(profile) {
  const prof = profile || loadProfileFromStorage();
  const encSkillSet = new Set((prof.encounteredSkillIds || []).map(Number));
  const encCardSet = new Set((prof.encounteredCardIds || []).map(Number));
  const encRuleSet = new Set(prof.encounteredRuleIds || []);
  const skillPickCounts = prof.stats?.skillPickCounts || {};
  const cardPickCounts = prof.stats?.cardPickCounts || {};
  const ruleEncounterCounts = prof.stats?.ruleEncounterCounts || {};
  const ruleDefeatCounts = prof.stats?.ruleDefeatCounts || {};

  const totalSkills = SKILL_MASTER.length;
  const totalCards = CARD_MASTER.length;
  const totalRules = BOSS_SPECIAL_RULES_POOL.length;
  const unlockedLogs = resolveUnlockedArchiveLogs(prof);
  const totalLogs = new Set([
    ...ARCHIVE_LOG_MASTER.map((l) => l.id),
    ...HOME_MAIL_MASTER.map((m) => m.id),
  ]).size;
  const encSkills = SKILL_MASTER.filter((s) => encSkillSet.has(s.id)).length;
  const encCards = CARD_MASTER.filter((c) => encCardSet.has(c.id)).length;
  const encRules = BOSS_SPECIAL_RULES_POOL.filter((r) => encRuleSet.has(r.id)).length;
  const totalAll = totalSkills + totalCards + totalRules;
  const encAll = encSkills + encCards + encRules;
  const totalPct = totalAll > 0 ? Math.round((encAll / totalAll) * 100) : 0;

  const summaryBar = $('codex-summary-bar');
  if (summaryBar) {
    summaryBar.innerHTML = `
      <span>スキル遭遇: <strong>${encSkills} / ${totalSkills}</strong></span>
      <span>カード遭遇: <strong>${encCards} / ${totalCards}</strong></span>
      <span>ステージ特殊効果: <strong>${encRules} / ${totalRules}</strong></span>
      <span>ログ記録: <strong>${unlockedLogs.length}${totalLogs > 0 ? ` / ${totalLogs}` : ''}</strong></span>
      <span>総合記録率: <strong style="color:#38bdf8">${encAll} / ${totalAll} (${totalPct}%)</strong></span>
    `;
  }

  const tabsEl = $('codex-main-tabs');
  if (tabsEl) {
    tabsEl.innerHTML = '';
    const counts = {
      skills: [encSkills, totalSkills],
      cards: [encCards, totalCards],
      rules: [encRules, totalRules],
      logs: [unlockedLogs.length, Math.max(totalLogs, unlockedLogs.length)],
    };
    CODEX_TABS.forEach((tab) => {
      const [doneCnt, allCnt] = counts[tab.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'tab';
      btn.dataset.tab = tab.id;
      btn.setAttribute('aria-selected', String(activeCodexTab === tab.id));
      btn.className = `archive-tab-btn ${activeCodexTab === tab.id ? 'active' : ''}`;
      btn.innerHTML = `${tab.iconSvg || ''}<span>${tab.label}</span><span class="archive-tab-count">${doneCnt}/${allCnt}</span>`;
      btn.onclick = () => {
        playClickSound();
        if (activeCodexTab !== tab.id) {
          activeCodexTab = tab.id;
          activeCodexFilter = 'all';
          renderCodexContent(prof);
        }
      };
      tabsEl.appendChild(btn);
    });
  }

  const filterBar = $('codex-filter-bar');
  if (filterBar) {
    filterBar.innerHTML = '';
    const filters = CODEX_FILTER_DEFS[activeCodexTab] || [];
    filters.forEach((flt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `codex-filter-btn ${activeCodexFilter === flt.id ? 'active' : ''}`;
      btn.textContent = flt.label;
      btn.onclick = () => {
        playClickSound();
        activeCodexFilter = flt.id;
        renderCodexContent(prof);
      };
      filterBar.appendChild(btn);
    });
  }

  const wrap = $('codex-content-wrap');
  if (!wrap) return;
  wrap.innerHTML = '';

  if (activeCodexTab === 'skills') {
    const grid = document.createElement('div');
    grid.className = 'codex-grid';
    const list = SKILL_MASTER.filter((sk) => {
      if (activeCodexFilter === 'encountered') return encSkillSet.has(sk.id);
      if (activeCodexFilter === 'all') return true;
      return (sk['レアリティ'] || 'common') === activeCodexFilter;
    }).sort(compareSkillsBySortOrder);
    if (list.length === 0) {
      wrap.innerHTML = '<div class="briefing-note" style="padding:24px;text-align:center">該当するスキル記録がありません。</div>';
    } else {
      list.forEach((sk) => {
        if (encSkillSet.has(sk.id)) {
          const skEl = buildCodexSkillElement(sk);
          attachCodexPickOverlay(skEl, skillPickCounts[String(sk.id)] || 0);
          grid.appendChild(skEl);
        } else {
          grid.appendChild(buildCodexLockedCardElement(
            `NO.${String(sk.id).padStart(2, '0')}`,
            '未遭遇のスキルデータ',
            getRarityLabel(sk['レアリティ'])
          ));
        }
      });
      wrap.appendChild(grid);
    }
  } else if (activeCodexTab === 'cards') {
    const grid = document.createElement('div');
    grid.className = 'codex-grid';
    const list = CARD_MASTER.filter((card) => {
      if (activeCodexFilter === 'encountered') return encCardSet.has(card.id);
      if (activeCodexFilter === 'all') return true;
      return card['種類'] === activeCodexFilter;
    }).sort(compareCardsBySortOrder);
    if (list.length === 0) {
      wrap.innerHTML = '<div class="briefing-note" style="padding:24px;text-align:center">該当するカード記録がありません。</div>';
    } else {
      list.forEach((card) => {
        if (encCardSet.has(card.id)) {
          const cardEl = createModalCardElement(card, false);
          attachCodexPickOverlay(cardEl, cardPickCounts[String(card.id)] || 0);
          grid.appendChild(cardEl);
        } else {
          const rar = getRarityLabel(card['レアリティ']);
          grid.appendChild(buildCodexLockedCardElement(
            `NO.${String(card.id).padStart(3, '0')}`,
            '未遭遇のカードデータ',
            rar
          ));
        }
      });
      wrap.appendChild(grid);
    }
  } else if (activeCodexTab === 'logs') {
    const listWrap = document.createElement('div');
    listWrap.id = 'archive-log-list';
    listWrap.className = 'archive-log-list';
    const filtered = unlockedLogs.filter((entry) => {
      if (activeCodexFilter === 'all') return true;
      return entry.category === activeCodexFilter;
    });
    if (unlockedLogs.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'archive-log-empty';
      emptyEl.textContent = '記録されたログはまだありません。重要通信や探索で発見した記録がここに保存されます。';
      listWrap.appendChild(emptyEl);
    } else if (filtered.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'archive-log-empty';
      emptyEl.textContent = '選択中のカテゴリに該当するログ記録はありません。';
      listWrap.appendChild(emptyEl);
    } else {
      filtered.forEach((entry) => {
        const isStory = entry.category === 'story';
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `archive-log-row ${isStory ? 'is-story' : 'is-flavor'}`;
        row.innerHTML = `
          <span class="archive-log-icon">${buildArchiveLogRowIconSvg(isStory)}</span>
          <span class="archive-log-body">
            <span class="archive-log-meta">
              <span class="briefing-mini-badge"${isStory ? ' style="border-color:#ff3b5c;color:#ff7a92"' : ''}>${entry.badgeText}</span>
              <span class="archive-log-sender"></span>
            </span>
            <span class="archive-log-title"></span>
          </span>
        `;
        const senderEl = row.querySelector('.archive-log-sender');
        if (senderEl) senderEl.textContent = entry.sender;
        const titleEl = row.querySelector('.archive-log-title');
        if (titleEl) titleEl.textContent = entry.subject;
        row.addEventListener('click', () => {
          playSelectSound();
          archiveHooks.onOpenMailModal(
            {
              id: entry.id,
              mailType: entry.category,
              sender: entry.sender,
              subject: entry.subject,
              body: entry.body,
            },
            {
              badgeText: entry.badgeText,
              allowBackdropClose: true,
            }
          );
        });
        listWrap.appendChild(row);
      });
    }
    wrap.appendChild(listWrap);
  } else {
    const listWrap = document.createElement('div');
    listWrap.className = 'codex-rule-list';
    const list = BOSS_SPECIAL_RULES_POOL.filter((r) => {
      if (activeCodexFilter === 'encountered') return encRuleSet.has(r.id);
      if (activeCodexFilter === 'hard') return r['適用対象'] === 'ハードのみ' || r['適用対象'] === '両方';
      if (activeCodexFilter === 'boss') return r['適用対象'] === 'ボスのみ' || r['適用対象'] === '両方';
      if (['低', '中', '高', '極高'].includes(activeCodexFilter)) return r['危険度ランク'] === activeCodexFilter;
      return true;
    }).sort(compareBossRulesBySortOrder);
    if (list.length === 0) {
      wrap.innerHTML = '<div class="briefing-note" style="padding:24px;text-align:center">該当するステージ特殊効果の記録がありません。</div>';
    } else {
      list.forEach((r) => {
        const encountered = encRuleSet.has(r.id);
        const rankStr = r['危険度ランク'] || '低';
        const dc = DANGER_RANK_CONFIG.find((d) => d.rank === rankStr);
        const hex = dc?.badgeHex || '#38bdf8';
        const minDiff = `SEC-${String(r['適用難易度下限'] || 1).padStart(2, '0')}〜`;
        const statusNames = (r['混入状態異常ID'] || [])
          .map((sid) => getCardById(sid)?.['カード名'])
          .filter(Boolean);
        const row = document.createElement('div');
        row.className = `codex-rule-row ${encountered ? 'is-encountered' : 'is-locked'}`;
        if (encountered) {
          const encCount = Math.max(0, Math.floor(Number(ruleEncounterCounts[r.id]) || 0));
          const defeatCount = Math.max(0, Math.floor(Number(ruleDefeatCounts[r.id]) || 0));
          const defeatRateText = encCount > 0
            ? `${Math.min(100, (defeatCount / encCount) * 100).toFixed(1)}%`
            : '0.0%';
          row.innerHTML = `
            <div class="codex-rule-accent" style="background:${hex};box-shadow:0 0 12px ${hex}"></div>
            <div class="codex-rule-body">
              <div class="codex-rule-head">
                <span class="codex-rule-title">${ARCHIVE_SVG_WARN}${r['ルール名']}</span>
                <div class="ach-row-tags">
                  <span class="briefing-mini-badge" style="border-color:${hex};color:${hex}">危険度: ${rankStr}</span>
                  <span class="briefing-mini-badge">${r['適用対象'] || '両方'}</span>
                  <span class="briefing-mini-badge">${minDiff}</span>
                </div>
              </div>
              <div class="codex-rule-desc">${r['説明文']}</div>
              ${statusNames.length ? `<div style="font-size:.76rem;color:#fda4af;margin-top:2px">混入状態異常: ${Array.from(new Set(statusNames)).join('・')}</div>` : ''}
              <div class="codex-rule-stats">
                <span class="codex-rule-stat-chip">敗北数: <strong style="color:#fda4af">${defeatCount}</strong></span>
                <span class="codex-rule-stat-chip">遭遇数: <strong>${encCount}</strong></span>
                <span class="codex-rule-stat-chip">敗北率: <strong style="color:#fde047">${defeatRateText}</strong></span>
              </div>
            </div>
          `;
        } else {
          row.innerHTML = `
            <div class="codex-rule-accent"></div>
            <div class="codex-rule-body">
              <div class="codex-rule-head">
                <span class="codex-rule-title">？？？ (${r.id.toUpperCase()})</span>
                <div class="ach-row-tags">
                  <span class="briefing-mini-badge">危険度: ${rankStr}</span>
                  <span class="briefing-mini-badge">${r['適用対象'] || '両方'}</span>
                  <span class="briefing-mini-badge">未遭遇</span>
                </div>
              </div>
              <div class="codex-rule-desc">未遭遇のステージ特殊効果です。該当難易度のハードノードまたはラストノードで遭遇すると記録されます。</div>
            </div>
          `;
        }
        listWrap.appendChild(row);
      });
      wrap.appendChild(listWrap);
    }
  }
  wrap.scrollTop = 0;
}

/**
 * アーカイブ（遭遇図鑑）画面を開く
 */
export function openCodexScreen(profileOverride = null) {
  ensureMetaResultListeners();
  isCodexPickOverlayVisible = false;
  cachedCodexProfile = profileOverride || archiveHooks.getProfile();
  renderCodexContent(cachedCodexProfile);

  const homeScreen = $('home-screen');
  if (homeScreen) homeScreen.style.display = 'none';
  const archiveScreen = $('archive-screen');
  if (archiveScreen) archiveScreen.style.display = 'none';
  const profileScreen = $('profile-screen');
  if (profileScreen) profileScreen.style.display = 'none';
  const screen = $('codex-screen');
  if (screen) screen.style.display = 'flex';
}

/**
 * 難易度別クリア数ヒストグラムと連続クリア回数のHTMLを生成する
 */
function buildProfileDifficultyPanelHtml(profile, diffCap) {
  const st = profile?.stats || {};
  const runsMap = st.runsByDifficulty || {};
  const clearedMap = st.clearedByDifficulty || {};
  const curStreakMap = st.currentStreakByDifficulty || {};
  const maxStreakMap = st.maxStreakByDifficulty || {};

  const rows = DIFFICULTY_MASTER
    .filter((d) => Number(d.difficulty) >= 1)
    .sort((a, b) => a.difficulty - b.difficulty)
    .map((cfg) => {
      const key = String(cfg.difficulty);
      const count = Math.max(0, Math.floor(Number(clearedMap[key]) || 0));
      const runs = Math.max(count, Math.floor(Number(runsMap[key]) || 0));
      const rateText = runs > 0
        ? `${Math.min(100, (count / runs) * 100).toFixed(1)}%`
        : '0.0%';
      const curStreak = Math.max(0, Math.floor(Number(curStreakMap[key]) || 0));
      const maxStreak = Math.max(curStreak, Math.floor(Number(maxStreakMap[key]) || 0));
      return {
        difficulty: cfg.difficulty,
        code: cfg.code || `SEC-${key.padStart(2, '0')}`,
        envRuleName: cfg.envRuleName || '',
        runs,
        count,
        rateText,
        curStreak,
        maxStreak,
        isLocked: cfg.difficulty > diffCap,
      };
    });

  const maxCount = Math.max(0, ...rows.map((r) => r.count));
  const totalTrackedClears = rows.reduce((sum, r) => sum + r.count, 0);
  const peakRows = maxCount > 0 ? rows.filter((r) => r.count === maxCount) : [];
  const peakLabel = peakRows.length > 0 ? peakRows.map((r) => r.code).join(' / ') : '未達成';
  const bestStreakAll = Math.max(0, ...rows.map((r) => r.maxStreak));
  const activeStreaks = rows.filter((r) => r.curStreak > 0);
  const activeStreakLabel = activeStreaks.length > 0
    ? activeStreaks.map((r) => `${r.code}(${r.curStreak})`).join(' / ')
    : 'なし';

  const colsHtml = rows.map((r) => {
    const heightPct = r.count === 0 ? 0 : Math.max(8, Math.round((r.count / maxCount) * 100));
    const isPeak = maxCount > 0 && r.count === maxCount;
    const colClasses = [
      'profile-diff-col',
      r.count > 0 ? 'is-cleared' : '',
      r.curStreak > 0 ? 'is-streaking' : '',
      r.isLocked ? 'is-locked' : '',
    ].filter(Boolean).join(' ');
    const barClasses = [
      'profile-diff-bar',
      r.count === 0 ? 'is-zero' : '',
      isPeak ? 'is-peak' : '',
    ].filter(Boolean).join(' ');
    const titleText = `${r.code}（${r.envRuleName}）: クリア ${r.count}/${r.runs}回 (${r.rateText}) / 連続 ${r.curStreak}回 / 最高連続 ${r.maxStreak}回`;
    return `
      <div class="${colClasses}" title="${titleText}">
        <div class="profile-diff-count ${r.count === 0 ? 'is-zero' : ''}">${r.count}</div>
        <div class="profile-diff-bar-track">
          <div class="${barClasses}" style="height:${heightPct}%"></div>
        </div>
        <div class="profile-diff-code">${r.code}</div>
        <div class="profile-diff-streaks">
          <div class="profile-diff-streak-row ${r.runs > 0 ? 'is-rate' : ''}">
            <span>クリア率</span><strong>${r.rateText}</strong>
          </div>
          <div class="profile-diff-streak-row ${r.curStreak > 0 ? 'is-active' : ''}">
            <span>連続</span><strong>${r.curStreak}</strong>
          </div>
          <div class="profile-diff-streak-row ${r.maxStreak > 0 ? 'is-best' : ''}">
            <span>最高</span><strong>${r.maxStreak}</strong>
          </div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="profile-diff-summary">
      <div class="home-stat-chip"><span class="profile-stat-label">難易度別クリア計:</span><strong>${totalTrackedClears}</strong></div>
      <div class="home-stat-chip"><span class="profile-stat-label">最多クリア帯:</span><strong>${peakLabel}</strong></div>
      <div class="home-stat-chip"><span class="profile-stat-label">最長連続クリア:</span><strong>${bestStreakAll} 回</strong></div>
      <div class="home-stat-chip"><span class="profile-stat-label">連続クリア継続中:</span><strong>${activeStreakLabel}</strong></div>
    </div>
    <div class="profile-diff-histogram" role="img" aria-label="難易度別クリア回数ヒストグラムと連続クリア回数">
      ${colsHtml}
    </div>
  `;
}

/**
 * ID配列を ID 別に集計して昇順配列 [[id, count], ...] を返す
 */
function groupIdsWithCount(ids) {
  const counts = new Map();
  for (const rawId of ids || []) {
    const id = Number(rawId);
    if (!Number.isFinite(id)) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => a[0] - b[0]);
}

/**
 * カード・スキル要素に必要時のみ複数枚バッジを付与するラッパーを作成する
 */
function wrapDetailCardWithCount(element, count) {
  const wrap = document.createElement('div');
  wrap.className = 'profile-detail-card-wrap';
  wrap.appendChild(element);
  if (count > 1) {
    const badge = document.createElement('span');
    badge.className = 'profile-detail-count-badge';
    badge.textContent = `×${count}`;
    wrap.appendChild(badge);
  }
  return wrap;
}

/**
 * 依頼遂行履歴1件の「詳細」モーダル（装備スキル・デッキ内容・支援アップグレード）を開く
 */
function openRunHistoryDetailModal(rec) {
  ensureMetaResultListeners();
  const modal = $('profile-history-detail-modal');
  const titleEl = $('profile-history-detail-title');
  const subEl = $('profile-history-detail-sub');
  const bodyEl = $('profile-history-detail-body');
  if (!modal || !bodyEl) return;

  const diffCfg = getDifficultyConfig(rec?.difficulty ?? 1);
  const diffCode = diffCfg?.code || `SEC-${rec?.difficulty ?? 1}`;
  const statusLabel = rec?.isCleared ? '制圧完了' : '作戦失敗';
  const contractLabel = rec?.contractTitle || (rec?.difficulty === 0 ? '解析シミュレーター演習' : '深層ネットワーク作戦');
  const dateStr = rec?.timestamp
    ? new Date(rec.timestamp).toLocaleString('ja-JP', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    : '--/-- --:--';

  if (titleEl) {
    titleEl.textContent = `[${statusLabel}] ${diffCode} // ${contractLabel}`;
    titleEl.style.color = rec?.isCleared ? '#34d399' : '#fb7185';
  }
  if (subEl) {
    subEl.textContent = `到達階層: ${rec?.reachedFloor || 1} / ${rec?.totalFloors || 12} F ・ 獲得XP: +${rec?.earnedXp || 0} XP ・ 日時: ${dateStr}`;
  }

  bodyEl.innerHTML = '';

  const hasSnapshot = Array.isArray(rec?.ownedSkillIds)
    || Array.isArray(rec?.deckCardIds)
    || Array.isArray(rec?.activeUpgradeIds);

  if (!hasSnapshot) {
    const legacyNote = document.createElement('div');
    legacyNote.className = 'briefing-note';
    legacyNote.textContent = 'この履歴は詳細データ記録機能追加前のセーブデータのため、装備スキル・デッキ内容・支援アップグレードの情報が保存されていません。';
    bodyEl.appendChild(legacyNote);
    modal.style.display = 'flex';
    return;
  }

  // 1. 支援アップグレード
  const upgradeIds = Array.isArray(rec.activeUpgradeIds) ? rec.activeUpgradeIds : [];
  const resolvedUpgrades = upgradeIds.map((id) => getSupportUpgradeById(id)).filter(Boolean);
  const totalUpgradeCost = resolvedUpgrades.reduce((sum, up) => sum + getSupportCostPt(up), 0);
  const upgradeSec = document.createElement('section');
  upgradeSec.className = 'briefing-panel';
  upgradeSec.innerHTML = `<h3 class="briefing-sec-title">支援アップグレード（${resolvedUpgrades.length}種 / 合計 ${totalUpgradeCost} pt）</h3>`;
  if (resolvedUpgrades.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'briefing-note';
    empty.textContent = '支援アップグレードは装備されていませんでした。';
    upgradeSec.appendChild(empty);
  } else {
    const upGrid = document.createElement('div');
    upGrid.className = 'profile-detail-upgrade-grid';
    resolvedUpgrades.forEach((up) => {
      const card = document.createElement('div');
      card.className = 'profile-detail-upgrade-card';
      card.innerHTML = `
        <div>
          <div class="profile-detail-upgrade-name">${up['アップグレード名']}</div>
          <div class="profile-detail-upgrade-desc">${up['説明文'] || ''}</div>
        </div>
        <span class="briefing-mini-badge" style="border-color:rgba(250,204,21,.5);color:#fde047;flex-shrink:0">${getSupportCostPt(up)} pt</span>
      `;
      upGrid.appendChild(card);
    });
    upgradeSec.appendChild(upGrid);
  }
  bodyEl.appendChild(upgradeSec);

  // 2. 装備スキル
  const skillIds = Array.isArray(rec.ownedSkillIds) ? rec.ownedSkillIds : [];
  const groupedSkills = groupIdsWithCount(skillIds)
    .map(([id, count]) => ({ skill: getSkillById(id), count }))
    .filter((entry) => Boolean(entry.skill));
  const totalSkillCount = groupedSkills.reduce((sum, e) => sum + e.count, 0);
  const skillSec = document.createElement('section');
  skillSec.className = 'briefing-panel';
  skillSec.innerHTML = `<h3 class="briefing-sec-title">装備スキル（計 ${totalSkillCount}個）</h3>`;
  if (groupedSkills.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'briefing-note';
    empty.textContent = '装備スキルはありませんでした。';
    skillSec.appendChild(empty);
  } else {
    const skillGrid = document.createElement('div');
    skillGrid.className = 'codex-grid';
    groupedSkills.forEach(({ skill, count }) => {
      skillGrid.appendChild(wrapDetailCardWithCount(buildCodexSkillElement(skill), count));
    });
    skillSec.appendChild(skillGrid);
  }
  bodyEl.appendChild(skillSec);

  // 3. デッキ内容
  const deckCardIds = Array.isArray(rec.deckCardIds) ? rec.deckCardIds : [];
  const groupedCards = groupIdsWithCount(deckCardIds)
    .map(([id, count]) => ({ card: getCardById(id), count }))
    .filter((entry) => Boolean(entry.card));
  const totalCardCount = groupedCards.reduce((sum, e) => sum + e.count, 0);
  const deckSec = document.createElement('section');
  deckSec.className = 'briefing-panel';
  deckSec.innerHTML = `<h3 class="briefing-sec-title">デッキ内容（全 ${totalCardCount}枚 / ${groupedCards.length}種）</h3>`;
  if (groupedCards.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'briefing-note';
    empty.textContent = 'デッキにカードがありませんでした。';
    deckSec.appendChild(empty);
  } else {
    const deckGrid = document.createElement('div');
    deckGrid.className = 'codex-grid';
    groupedCards.forEach(({ card, count }) => {
      deckGrid.appendChild(wrapDetailCardWithCount(createModalCardElement(card, false), count));
    });
    deckSec.appendChild(deckGrid);
  }
  bodyEl.appendChild(deckSec);

  bodyEl.scrollTop = 0;
  modal.style.display = 'flex';
}

/**
 * プロフィール・依頼遂行履歴画面を開いて描画する（背面ホログラム地球儀は透過維持）
 */
export function openProfileScreen(profileOverride = null) {
  ensureMetaResultListeners();
  const detailModal = $('profile-history-detail-modal');
  if (detailModal) detailModal.style.display = 'none';

  const profile = profileOverride || archiveHooks.getProfile() || loadProfileFromStorage();
  const rankInfo = getProfileRankInfo(profile);
  const st = profile?.stats || {};
  const diffCap = Math.max(7, Math.min(10, Number(profile?.difficultyCap) || 7));

  const totalRuns = Math.max(0, Number(st.totalRuns) || 0);
  const clearCount = Math.max(0, Number(profile?.clearCount) || 0);
  const retryUsedClears = Math.max(0, Number(st.retryUsedClears) || 0);
  const totalGoals = Math.max(0, Number(st.totalGoals) || 0);
  const totalStagesCleared = Math.max(0, Number(st.totalStagesCleared) || 0);
  const noUndoStageClears = Math.max(0, Number(st.noUndoStageClears) || 0);
  const totalUnderPar = Math.max(0, Number(st.totalUnderPar) || 0);
  const totalCardsPlayed = Math.max(0, Number(st.totalCardsPlayed) || 0);
  const totalDamageTaken = Math.max(0, Number(st.totalDamageTaken) || 0);

  const cardsPerGoalText = totalGoals > 0
    ? (totalCardsPlayed / totalGoals).toFixed(2)
    : '0.00';
  const clearRateText = totalRuns > 0
    ? `${Math.min(100, (clearCount / totalRuns) * 100).toFixed(1)}%`
    : '0.0%';
  const retryClearRateText = clearCount > 0
    ? `${Math.min(100, (retryUsedClears / clearCount) * 100).toFixed(1)}%`
    : '0.0%';
  const noUndoRateText = totalStagesCleared > 0
    ? `${Math.min(100, (noUndoStageClears / totalStagesCleared) * 100).toFixed(1)}%`
    : '0.0%';
  const underParRateText = totalStagesCleared > 0
    ? `${Math.min(100, (totalUnderPar / totalStagesCleared) * 100).toFixed(1)}%`
    : '0.0%';
  const avgDamagePerRunText = totalRuns > 0
    ? (totalDamageTaken / totalRuns).toFixed(1)
    : '0.0';

  const statsPanel = $('profile-stats-panel');
  if (statsPanel) {
    const nextText = rankInfo.isMaxRank
      ? '最大ランク到達'
      : `次ランクまで ${rankInfo.xpToNext} XP（目標 ${rankInfo.nextRankMinXp} XP）`;
    statsPanel.innerHTML = `
      <div class="profile-rank-hero">
        <div>
          <div class="rank-pill" style="font-size:1.08rem">RANK ${rankInfo.rank}${rankInfo.isOvercap ? ' [OVERCAP]' : ''} // ${rankInfo.title}</div>
          <div style="font-size:.82rem;color:#cbd5e1;margin-top:4px">累計XP: <strong>${rankInfo.currentXp}</strong> ・ ${nextText}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <span class="resource-meter-pill">支援枠上限: ${rankInfo.resourceCap} pt</span>
          <span class="resource-meter-pill">解放済み難易度: SEC-${String(diffCap).padStart(2, '0')}</span>
        </div>
      </div>
      <div class="profile-stats-grid">
        <div class="home-stat-chip"><span class="profile-stat-label">総出撃回数</span><strong>${totalRuns}</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">依頼クリア数</span><strong>${clearCount}</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">依頼クリア率（リトライ）</span><strong>${clearRateText}（${retryClearRateText}）</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">最高クリア難易度</span><strong>${st.maxClearedDifficulty ? `SEC-${String(st.maxClearedDifficulty).padStart(2, '0')}` : '未達成'}</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">最高到達階層</span><strong>${profile?.bestFloor || 1} F</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">総ステージ突破</span><strong>${totalStagesCleared}</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">ノーUNDO突破（率）</span><strong>${noUndoStageClears}（${noUndoRateText}）</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">累計ゴール数</span><strong>${totalGoals}</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">累計カード使用</span><strong>${totalCardsPlayed}</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">使用カード枚数/ゴール数</span><strong>${cardsPerGoalText}</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">規定未満クリア（率）</span><strong>${totalUnderPar}（${underParRateText}）</strong></div>
        <div class="home-stat-chip"><span class="profile-stat-label">平均被ダメージ（依頼毎）</span><strong>${avgDamagePerRunText}</strong></div>
      </div>
    `;
  }

  const diffPanel = $('profile-difficulty-panel');
  if (diffPanel) {
    diffPanel.innerHTML = buildProfileDifficultyPanelHtml(profile, diffCap);
  }

  const historyEl = $('profile-history-list');
  if (historyEl) {
    const history = Array.isArray(profile?.runHistory) ? profile.runHistory : [];
    historyEl.innerHTML = '';
    if (history.length === 0) {
      historyEl.innerHTML = '<div class="briefing-note">まだ依頼遂行履歴がありません。新規依頼または接続テストに出撃すると結果がここに記録されます。</div>';
    } else {
      history.forEach((rec) => {
        const diffCfg = getDifficultyConfig(rec.difficulty ?? 1);
        const dateStr = rec.timestamp
          ? new Date(rec.timestamp).toLocaleString('ja-JP', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
          : '--/-- --:--';
        const row = document.createElement('div');
        row.className = `profile-history-row ${rec.isCleared ? 'cleared' : 'failed'}`;
        row.innerHTML = `
          <div class="ph-left">
            <span class="briefing-mini-badge" style="border-color:${rec.isCleared ? '#34d399' : '#fb7185'};color:${rec.isCleared ? '#34d399' : '#fb7185'}">${rec.isCleared ? '制圧完了' : '作戦失敗'}</span>
            <span class="briefing-mini-badge">${diffCfg?.code || `SEC-${rec.difficulty}`}</span>
            <strong style="color:#fff;font-size:.9rem">${rec.contractTitle || (rec.difficulty === 0 ? '解析シミュレーター演習' : '深層ネットワーク作戦')}</strong>
          </div>
          <div class="ph-right">
            <span>踏破: <strong>${rec.reachedFloor || 1}/${rec.totalFloors || 12}F</strong></span>
            <span style="color:#fde047;font-weight:900">+${rec.earnedXp || 0} XP</span>
            <span style="color:#94a3b8;font-size:.76rem">${dateStr}</span>
            <button type="button" class="btn profile-history-detail-btn">詳細</button>
          </div>
        `;
        row.querySelector('.profile-history-detail-btn')?.addEventListener('click', () => {
          playSelectSound();
          openRunHistoryDetailModal(rec);
        });
        historyEl.appendChild(row);
      });
    }
  }

  const homeScreen = $('home-screen');
  if (homeScreen) homeScreen.style.display = 'none';
  const codexScreen = $('codex-screen');
  if (codexScreen) codexScreen.style.display = 'none';
  const archiveScreen = $('archive-screen');
  if (archiveScreen) archiveScreen.style.display = 'none';
  const screen = $('profile-screen');
  if (screen) screen.style.display = 'flex';
}

/**
 * リザルト画面（獲得XP・ランクアップ・解法リキャップ）のイベント結線を行う
 */
export function initResult(hooks = {}) {
  bindMetaArchiveResultHooks(hooks);
}

function animateNumberCountUp(fromVal, toVal, durationMs, token, onFrame) {
  return new Promise((resolve) => {
    if (skipResultAnimRequested || token !== activeAnimToken || durationMs <= 0 || fromVal === toVal) {
      onFrame(toVal);
      resolve();
      return;
    }
    const startTime = performance.now();
    const tick = (now) => {
      if (token !== activeAnimToken) {
        resolve();
        return;
      }
      if (skipResultAnimRequested) {
        onFrame(toVal);
        resolve();
        return;
      }
      const p = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - p, 2.2);
      onFrame(Math.round(fromVal + (toVal - fromVal) * eased));
      if (p >= 1) {
        resolve();
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });
}

function animateBarSegment(startPct, endPct, durationMs, token, onFrame) {
  return new Promise((resolve) => {
    if (skipResultAnimRequested || token !== activeAnimToken || durationMs <= 0 || Math.abs(endPct - startPct) < 0.01) {
      onFrame(endPct, 1);
      resolve();
      return;
    }
    const startTime = performance.now();
    const tick = (now) => {
      if (token !== activeAnimToken) {
        resolve();
        return;
      }
      if (skipResultAnimRequested) {
        onFrame(endPct, 1);
        resolve();
        return;
      }
      const p = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - p, 2.0);
      onFrame(startPct + (endPct - startPct) * eased, eased);
      if (p >= 1) {
        resolve();
      } else {
        requestAnimationFrame(tick);
      }
    };
    requestAnimationFrame(tick);
  });
}

function getRankProgressPct(xpVal, rankInfo) {
  if (rankInfo.isMaxRank || rankInfo.nextRankMinXp === null) return 100;
  const span = Math.max(1, rankInfo.nextRankMinXp - rankInfo.currentRankMinXp);
  return Math.max(0, Math.min(100, ((xpVal - rankInfo.currentRankMinXp) / span) * 100));
}

function renderRankPanelSnapshot(xpVal, overcapUnlocked, pctOverride = null) {
  const info = calculateHackerRankInfo(xpVal, { overcapUnlocked });
  const badgeEl = $('result-rank-badge');
  const xpEl = $('result-rank-xp-text');
  const barEl = $('result-rank-bar');

  if (badgeEl) badgeEl.textContent = `RANK ${info.rank}${info.isOvercap ? ' [OVERCAP]' : ''} // ${info.title}`;
  if (xpEl) {
    xpEl.textContent = info.isMaxRank
      ? `累計XP: ${Math.floor(xpVal)}（最大ランク到達）`
      : `累計XP: ${Math.floor(xpVal)} / ${info.nextRankMinXp}（次ランクまで残り ${Math.max(0, info.nextRankMinXp - Math.floor(xpVal))} XP）`;
  }
  if (barEl) {
    const pct = pctOverride !== null ? pctOverride : getRankProgressPct(xpVal, info);
    barEl.style.width = `${pct.toFixed(2)}%`;
  }
  return info;
}

async function runResultProgressionAnimations(token, {
  xpBreakdown,
  prevXp,
  newXp,
  prevOvercapUnlocked,
  newOvercapUnlocked,
}) {
  const breakdownBox = $('result-xp-breakdown');
  const totalEl = $('result-total-xp');
  const rankPanel = $('result-rank-panel');
  const rankBadge = $('result-rank-badge');
  const rankUpBanner = $('result-rank-up-banner');

  if (rankUpBanner) rankUpBanner.style.display = 'none';
  rankPanel?.classList.remove('rank-up-flash');
  rankBadge?.classList.remove('rank-up-pop');
  totalEl?.classList.remove('is-confirmed');
  if (totalEl) totalEl.textContent = '+0 XP';

  const rows = breakdownBox ? Array.from(breakdownBox.querySelectorAll('.xp-breakdown-row')) : [];
  rows.forEach((r) => r.classList.remove('is-visible'));
  renderRankPanelSnapshot(prevXp, prevOvercapUnlocked);

  // 1. XP明細の順番スライド＆フェードイン
  for (let i = 0; i < rows.length; i++) {
    if (token !== activeAnimToken) return;
    if (!skipResultAnimRequested) {
      await sleepMs(i === 0 ? 180 : 190);
    }
    if (token !== activeAnimToken) return;
    rows[i].classList.add('is-visible');
    if (!skipResultAnimRequested) playClickSound();
  }

  // 2. 合計XPカウントアップ確定
  const targetEarned = Math.max(0, Number(xpBreakdown?.totalXp) || 0);
  await animateNumberCountUp(0, targetEarned, 560, token, (val) => {
    if (totalEl) totalEl.textContent = `+${val} XP`;
  });
  if (token !== activeAnimToken) return;
  if (totalEl) {
    totalEl.textContent = `+${targetEarned} XP`;
    totalEl.classList.add('is-confirmed');
  }
  if (!skipResultAnimRequested && targetEarned > 0) playSelectSound();

  // 3. ハッカーランク進捗ゲージアニメーション（ランク境界ごとに100%停止→ランクアップ演出）
  let cursorXp = prevXp;
  let curInfo = calculateHackerRankInfo(cursorXp, { overcapUnlocked: prevOvercapUnlocked });
  let rankedUpCount = 0;

  while (cursorXp < newXp && !curInfo.isMaxRank) {
    if (token !== activeAnimToken) return;
    const useOvercap = newOvercapUnlocked && curInfo.rank >= 30 ? true : prevOvercapUnlocked;
    curInfo = calculateHackerRankInfo(cursorXp, { overcapUnlocked: useOvercap });
    if (curInfo.isMaxRank || curInfo.nextRankMinXp === null) break;

    const segEndXp = Math.min(newXp, curInfo.nextRankMinXp);
    const startPct = getRankProgressPct(cursorXp, curInfo);
    const endPct = segEndXp >= curInfo.nextRankMinXp ? 100 : getRankProgressPct(segEndXp, curInfo);
    const segDuration = Math.max(260, Math.min(720, Math.round((endPct - startPct) * 6.5)));

    await animateBarSegment(startPct, endPct, segDuration, token, (pct, eased) => {
      const dispXp = cursorXp + (segEndXp - cursorXp) * eased;
      renderRankPanelSnapshot(dispXp, useOvercap, pct);
    });
    if (token !== activeAnimToken) return;

    cursorXp = segEndXp;
    const reachedRankUp = segEndXp >= curInfo.nextRankMinXp && newXp >= curInfo.nextRankMinXp;
    if (reachedRankUp) {
      rankedUpCount += 1;
      const nextInfo = calculateHackerRankInfo(cursorXp, { overcapUnlocked: newOvercapUnlocked });
      renderRankPanelSnapshot(cursorXp, newOvercapUnlocked, 100);
      if (rankUpBanner) {
        rankUpBanner.style.display = 'inline-block';
        rankUpBanner.textContent = rankedUpCount > 1 ? `RANK UP ×${rankedUpCount}!` : 'RANK UP!';
      }
      rankPanel?.classList.add('rank-up-flash');
      rankBadge?.classList.add('rank-up-pop');
      if (!skipResultAnimRequested) {
        playRankUpSound();
        await sleepMs(680);
      }
      if (token !== activeAnimToken) return;
      rankPanel?.classList.remove('rank-up-flash');
      rankBadge?.classList.remove('rank-up-pop');
      if (cursorXp < newXp && !nextInfo.isMaxRank) {
        renderRankPanelSnapshot(cursorXp, newOvercapUnlocked, 0);
      } else {
        renderRankPanelSnapshot(newXp, newOvercapUnlocked);
      }
    } else {
      renderRankPanelSnapshot(newXp, newOvercapUnlocked);
    }
  }

  // 最終確定スナップショット
  const finalInfo = renderRankPanelSnapshot(newXp, newOvercapUnlocked);
  if (rankedUpCount > 0 || finalInfo.rank > calculateHackerRankInfo(prevXp, { overcapUnlocked: prevOvercapUnlocked }).rank) {
    if (rankUpBanner) rankUpBanner.style.display = 'inline-block';
  }
}

function syncResultHomeButtonsVisibility() {
  const hasUnopenedRewards = rewardBoxStates.some((b) => !b.opened);
  const disp = hasUnopenedRewards ? 'none' : '';
  const footBtn = $('result-home-btn');
  if (footBtn) footBtn.style.display = disp;
}

let activeResultCrossfadeTimer = null;
let activeResultCrossfadeDone = null;

function flushResultCrossfade() {
  if (activeResultCrossfadeTimer !== null) {
    clearTimeout(activeResultCrossfadeTimer);
    activeResultCrossfadeTimer = null;
  }
  const doneFn = activeResultCrossfadeDone;
  activeResultCrossfadeDone = null;
  const resultEl = $('run-result-screen');
  if (resultEl) {
    resultEl.style.transition = '';
    resultEl.style.opacity = '';
  }
  doneFn?.();
}

/**
 * ボス撃破後にリザルト（XP明細・ランクゲージ・解法リキャップ）画面を開いて演出を開始する
 */
export function openResultScreen(payload = {}) {
  flushResultCrossfade();
  ensureMetaResultListeners();
  activeAnimToken += 1;
  const myToken = activeAnimToken;
  skipResultAnimRequested = false;

  const {
    runResult = null,
    difficulty = 1,
    totalFloors = 12,
    reachedFloor = 12,
    finalHp = 10,
    maxHp = 10,
    credits = 0,
    playHistory = [],
    ownedSkills = [],
    xpBreakdown = null,
    isPreviewOnly = false,
    crossfadeMs = 0,
    onCrossfadeDone = null,
  } = payload;

  lastResultPayload = payload;
  const diffCfg = getDifficultyConfig(difficulty);
  const profile = archiveHooks.getProfile() || loadProfileFromStorage();
  const rankInfo = getProfileRankInfo(profile);

  const isVictory = Boolean(payload.isVictory ?? runResult?.isVictory ?? runResult?.cleared ?? true);
  const defeatReason = payload.defeatReason || '';
  const resolvedBreakdown = xpBreakdown || runResult?.xpBreakdown || calculateRunXpBreakdown({
    isVictory,
    difficulty,
    profile,
  });
  const earnedXp = Number(runResult?.earnedXp ?? resolvedBreakdown?.totalXp ?? 0);
  const prevXp = Number.isFinite(Number(runResult?.prevXp)) ? Number(runResult.prevXp) : Math.max(0, rankInfo.currentXp - earnedXp);
  const newXp = Number.isFinite(Number(runResult?.newXp)) ? Number(runResult.newXp) : rankInfo.currentXp;
  const prevOvercapUnlocked = Boolean(runResult?.prevOvercapUnlocked ?? profile?.rankOvercapUnlocked);
  const newOvercapUnlocked = Boolean(runResult?.newOvercapUnlocked ?? profile?.rankOvercapUnlocked);

  const rewardItems = Array.isArray(runResult?.unlockedRewardItems) ? runResult.unlockedRewardItems : [];
  rewardBoxStates = rewardItems.map((item, idx) => ({
    ...item,
    slotIndex: idx,
    opened: false,
  }));
  syncResultHomeButtonsVisibility();

  const kickerEl = document.querySelector('#run-result-screen .briefing-kicker');
  if (kickerEl) {
    kickerEl.textContent = isVictory
      ? 'OPERATION COMPLETE // 作戦完了・解析リザルト'
      : 'OPERATION TERMINATED // 作戦終了・解析リザルト';
  }
  const titleEl = $('result-main-title');
  if (titleEl) {
    if (!isVictory) {
      titleEl.textContent = `${diffCfg?.code || 'SEC-01'} ${defeatReason || '作戦失敗'}`;
    } else {
      titleEl.textContent = difficulty === 0
        ? 'シミュレーション演習完了'
        : `${diffCfg?.code || 'SEC-01'} 深層ネットワーク制圧完了${isPreviewOnly ? '（プレビュー）' : ''}`;
    }
  }

  const analyticsModal = $('result-analytics-modal');
  if (analyticsModal) analyticsModal.style.display = 'none';

  // XP明細6項目を描画（初期は非表示状態、非同期アニメーションで順次表示）
  const breakdownBox = $('result-xp-breakdown');
  if (breakdownBox) {
    const items = Array.isArray(resolvedBreakdown?.items) ? resolvedBreakdown.items : [];
    breakdownBox.innerHTML = items.map((row) => `
      <div class="xp-breakdown-row ${row.highlight ? 'is-highlight' : ''}">
        <div class="xp-bd-left">
          <span class="xp-bd-label">${row.label}</span>
          <span class="xp-bd-note">${row.note || ''}</span>
        </div>
        <span class="xp-bd-val">${row.valueText}</span>
      </div>
    `).join('');
  }

  const unlockBanner = $('result-unlock-banner');
  if (unlockBanner) {
    const newAchs = runResult?.newlyUnlocked || [];
    const spDelta = Math.max(0, Number(runResult?.supportPointDelta) || 0);
    const bannerParts = [];
    if (newAchs.length > 0) {
      bannerParts.push(`<strong>新規実績解除 (${newAchs.length}件):</strong> ${newAchs.map((a) => `『${a.name}』`).join(' / ')}`);
    }
    if (spDelta > 0) {
      const capText = (Number.isFinite(Number(runResult?.prevResourceCap)) && Number.isFinite(Number(runResult?.newResourceCap)))
        ? `（${runResult.prevResourceCap} → ${runResult.newResourceCap} pt）`
        : '';
      bannerParts.push(`<strong>支援リソース拡張:</strong> 支援ポイント +${spDelta} pt${capText}`);
    }
    if (bannerParts.length > 0) {
      unlockBanner.style.display = 'block';
      const boxHint = rewardBoxStates.length > 0 ? '（次の報酬画面でボックスを開封できます）' : '';
      unlockBanner.innerHTML = `${bannerParts.join(' ／ ')}${boxHint}`;
    } else {
      unlockBanner.style.display = 'none';
      unlockBanner.innerHTML = '';
    }
  }

  const toRewardBtn = $('result-to-reward-btn');
  if (toRewardBtn) {
    if (rewardBoxStates.length > 0) {
      toRewardBtn.style.display = '';
      toRewardBtn.textContent = `報酬・アンロック開封へ進む (${rewardBoxStates.length}件) ➔`;
    } else {
      toRewardBtn.style.display = 'none';
    }
  }

  // 幾何学変換アナリティクス集計
  const history = Array.isArray(playHistory) ? playHistory : [];
  const catCounts = { '平行移動': 0, '回転移動': 0, '対称移動': 0, '特殊': 0, '状態異常': 0 };
  const cardFreq = new Map();
  let totalCards = 0;
  let totalTurns = 0;
  let noUndoStages = 0;

  for (const st of history) {
    totalTurns += Number(st.turnsUsed) || 0;
    if (!st.usedUndo) noUndoStages += 1;
    for (const c of st.cards || []) {
      totalCards += 1;
      const cat = c.category in catCounts ? c.category : '特殊';
      catCounts[cat] += 1;
      const label = c.label || `Card#${c.cardId}`;
      cardFreq.set(label, (cardFreq.get(label) || 0) + 1);
    }
  }

  const analyticsBox = $('result-analytics-box');
  if (analyticsBox) {
    const segments = Object.entries(catCounts)
      .filter(([, cnt]) => cnt > 0)
      .map(([cat, cnt]) => {
        const pct = totalCards > 0 ? Math.round((cnt / totalCards) * 100) : 0;
        return `<div style="width:${pct}%;background:${CATEGORY_COLOR_MAP[cat]}" title="${cat}: ${cnt}回 (${pct}%)"></div>`;
      })
      .join('');
    const chips = Object.entries(catCounts)
      .filter(([, cnt]) => cnt > 0)
      .map(([cat, cnt]) => `<span class="result-step-pill ${CATEGORY_CLASS_MAP[cat]}">${cat}: ${cnt}回</span>`)
      .join('');
    const topCards = Array.from(cardFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, cnt]) => `「${name}」×${cnt}`)
      .join(' / ');

    analyticsBox.innerHTML = `
      <div style="font-size:.84rem;color:#e2e8f0">
        クリアステージ: <strong>${history.length}</strong>（ノーUNDO: <strong>${noUndoStages}</strong>） ／
        総経過ターン: <strong>${totalTurns}</strong> ／
        総カード使用: <strong>${totalCards} 枚</strong>
      </div>
      <div class="result-dist-bar">${segments || '<div style="width:100%;background:#334155"></div>'}</div>
      <div class="result-step-flow">${chips || '<span style="color:#94a3b8;font-size:.8rem">使用カード記録なし</span>'}</div>
      ${topCards ? `<div style="margin-top:8px;font-size:.78rem;color:#94a3b8">最多使用カード: ${topCards}</div>` : ''}
    `;
  }

  // ステージ別解法リキャップ描画
  const recapList = $('result-recap-list');
  if (recapList) {
    recapList.innerHTML = '';
    if (history.length === 0) {
      recapList.innerHTML = '<div class="briefing-note">解法履歴が記録されていません。</div>';
    } else {
      history.forEach((st, idx) => {
        const card = document.createElement('div');
        card.className = 'result-stage-card';
        const nodeLabel = NODE_LABEL_MAP[st.nodeType] || st.nodeType || '通常';
        const undoTag = st.usedUndo
          ? '<span class="briefing-mini-badge">UNDO使用</span>'
          : '<span class="briefing-mini-badge" style="border-color:#34d399;color:#34d399">NO UNDO</span>';
        const stepsHtml = (st.cards || []).length
          ? (st.cards || []).map((step, sIdx) => {
            const cls = CATEGORY_CLASS_MAP[step.category] || 'cat-special';
            const sum = step.summary ? ` <span style="opacity:.85">${step.summary}</span>` : '';
            const arrow = sIdx > 0 ? '<span class="result-step-arrow">➔</span>' : '';
            return `${arrow}<span class="result-step-pill ${cls}">T${step.turn || 1}: ${step.label}${sum}</span>`;
          }).join('')
          : '<span style="font-size:.78rem;color:#64748b">カード使用なし</span>';

        card.innerHTML = `
          <div class="result-stage-head">
            <div>
              <strong style="color:#fff">#${idx + 1} ${st.floor || '?'}F [${nodeLabel}]</strong>
              <span style="color:#94a3b8;font-size:.8rem;margin-left:6px">${st.stageName || ''}</span>
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              <span class="briefing-mini-badge">${st.turnsUsed || 1} / ${st.maxTurns || '-'} T</span>
              ${undoTag}
            </div>
          </div>
          <div class="result-step-flow">${stepsHtml}</div>
        `;
        recapList.appendChild(card);
      });
    }
  }

  const uiLayer = $('ui-layer');
  if (uiLayer) uiLayer.style.display = 'none';
  const rewScreen = $('run-reward-screen');
  if (rewScreen) rewScreen.style.display = 'none';
  const resultEl = $('run-result-screen');
  if (resultEl) {
    const fadeMs = Math.max(0, Number(crossfadeMs) || 0);
    if (fadeMs > 0) {
      activeResultCrossfadeDone = typeof onCrossfadeDone === 'function' ? onCrossfadeDone : null;
      resultEl.style.transition = 'none';
      resultEl.style.opacity = '0';
      resultEl.style.display = 'flex';
      void resultEl.offsetWidth;
      resultEl.style.transition = `opacity ${fadeMs}ms ease`;
      resultEl.style.opacity = '1';
      activeResultCrossfadeTimer = setTimeout(() => {
        if (activeAnimToken !== myToken) return;
        flushResultCrossfade();
      }, fadeMs);
    } else {
      resultEl.style.transition = '';
      resultEl.style.opacity = '1';
      resultEl.style.display = 'flex';
      if (typeof onCrossfadeDone === 'function') onCrossfadeDone();
    }
  }

  let euclidSceneKey = 'result_victory';
  if (isVictory) {
    euclidSceneKey = Number(difficulty) === 0 ? 'result_victory_sim' : 'result_victory';
  } else if (Number(difficulty) === 0) {
    euclidSceneKey = 'result_defeat_sim';
  } else if (rewardBoxStates.length > 0) {
    euclidSceneKey = 'result_defeat_rewards';
  } else if (defeatReason.includes('リタイア')) {
    euclidSceneKey = earnedXp > 0 ? 'result_defeat_retire_xp' : 'result_defeat_retire';
  } else if (defeatReason.includes('枯渇')) {
    euclidSceneKey = earnedXp > 0 ? 'result_defeat_deckout_xp' : 'result_defeat_deckout';
  } else {
    euclidSceneKey = earnedXp > 0 ? 'result_defeat_xp' : 'result_defeat';
  }

  showEuclidMessage(
    euclidSceneKey,
    {
      difficultyCode: diffCfg?.code || 'SEC-01',
      earnedXp,
      reachedFloor,
    },
    { duration: 5000, layout: 'meta' }
  );

  void runResultProgressionAnimations(myToken, {
    xpBreakdown: resolvedBreakdown,
    prevXp,
    newXp,
    prevOvercapUnlocked,
    newOvercapUnlocked,
  });
}

function buildOpenedRewardVisual(item) {
  const wrap = document.createElement('div');
  wrap.className = 'reward-opened-visual';

  if (item.boxType === 'card' && item.cardData) {
    wrap.appendChild(createModalCardElement(item.cardData, false));
  } else if (item.boxType === 'skill' && item.skillData) {
    const sk = item.skillData;
    const rar = sk['レアリティ'] || 'common';
    const rarColor = rar === 'rare' ? '#f1c40f' : (rar === 'strange' ? '#c084fc' : '#74b9ff');
    const cardEl = document.createElement('div');
    cardEl.className = `skill-card grid-card-bg rar-${rar}`;
    cardEl.innerHTML = `
      ${buildCardDecoSvg(rar, rarColor, true)}
      <div class="skill-card-content">
        <div>
          <div class="skill-card-head">
            <span class="skill-card-no">SKILL UNLOCK</span>
            <span class="pile-card-rar" style="color:${rarColor}">${getRarityLabel(rar)}</span>
          </div>
          <div class="skill-card-icon-wrap">
            ${buildRingEmblemSvg(rar, rarColor, true)}
            <div class="skill-card-icon" style="color:${rarColor}">✦</div>
          </div>
          <div class="skill-card-title">${sk['スキル名']}</div>
        </div>
        <div class="skill-card-desc"><div>${formatEffectHtml(sk['スキル効果'])}</div></div>
      </div>
    `;
    wrap.appendChild(cardEl);
  } else {
    const meta = BOX_TYPE_META[item.boxType] || BOX_TYPE_META.system;
    const box = document.createElement('div');
    box.className = `reward-rich-card kind-${item.boxType || 'system'}`;
    const subTagHtml = item.boxType === 'support' && Number.isFinite(Number(item.costPt))
      ? `<span class="briefing-mini-badge">コスト ${item.costPt} pt</span>`
      : (item.boxType === 'support_point' && Number.isFinite(Number(item.newResourceCap))
        ? `<span class="briefing-mini-badge" style="border-color:#facc15;color:#fde047">上限 ${item.newResourceCap} pt</span>`
        : '');
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
        <span style="font-size:.72rem;font-weight:900;color:#7dd3fc">${meta.label}</span>
        ${subTagHtml}
      </div>
      <div style="text-align:center;margin:10px 0">
        <div style="font-size:2.3rem;line-height:1.1">${meta.icon}</div>
        <div style="font-weight:900;font-size:1rem;color:#fff;margin-top:8px">${item.title}</div>
      </div>
      <div style="font-size:.78rem;color:#cbd5e1;line-height:1.45">${item.desc || ''}</div>
    `;
    wrap.appendChild(box);
  }

  const src = document.createElement('div');
  src.className = 'reward-opened-source';
  src.textContent = `✓ 取得元: ${item.sourceAchName || '作戦報酬'}`;
  wrap.appendChild(src);
  return wrap;
}

function renderRewardBoxGrid() {
  const grid = $('reward-box-grid');
  const progressPill = $('reward-progress-pill');
  const openAllHomeBtn = $('reward-open-all-home-btn');
  const backResultBtn = $('reward-back-result-btn');

  const total = rewardBoxStates.length;
  const sealedCount = rewardBoxStates.filter((b) => !b.opened).length;
  const openedCount = total - sealedCount;

  if (progressPill) progressPill.textContent = `開封状況: ${openedCount} / ${total}`;
  if (openAllHomeBtn) {
    openAllHomeBtn.disabled = isRewardOpening;
    openAllHomeBtn.textContent = sealedCount > 0 ? 'すべて開封' : '← ホームへ戻る';
  }
  if (backResultBtn) backResultBtn.disabled = isRewardOpening;

  if (!grid) return;
  grid.innerHTML = '';
  if (total === 0) {
    grid.innerHTML = '<div class="briefing-note" style="grid-column:1/-1;text-align:center;padding:34px 16px">新規報酬ボックスはありません。下のボタンからホームへお戻りください。</div>';
    return;
  }

  rewardBoxStates.forEach((item) => {
    const slot = document.createElement('div');
    const rarCls = item.itemRar ? `rar-${item.itemRar}` : '';
    const kindCls = item.boxType ? `kind-${item.boxType}` : '';
    slot.className = `reward-box-slot ${rarCls} ${kindCls} ${item.opened ? 'is-opened' : 'is-sealed'}`;

    if (item.opened) {
      slot.appendChild(buildOpenedRewardVisual(item));
    } else {
      const meta = BOX_TYPE_META[item.boxType] || BOX_TYPE_META.card;
      slot.setAttribute('role', 'button');
      slot.tabIndex = isRewardOpening ? -1 : 0;
      slot.setAttribute('aria-label', `${meta.label}（${item.sourceAchName || '作戦制圧'}）を開封`);
      const cube = document.createElement('div');
      cube.className = 'reward-sealed-cube';
      cube.style.setProperty('--cube-pulse-delay', `${-((item.slotIndex * 1.4) % 6.5).toFixed(2)}s`);
      cube.innerHTML = `
        <div class="reward-cube-stage" aria-hidden="true">
          <div class="reward-cube-spin">
            <div class="reward-cube-tilt">
              <div class="reward-cube-face face-front"></div>
              <div class="reward-cube-face face-back"></div>
              <div class="reward-cube-face face-right"></div>
              <div class="reward-cube-face face-left"></div>
              <div class="reward-cube-face face-top"></div>
              <div class="reward-cube-face face-bottom"></div>
            </div>
          </div>
        </div>
        <div class="reward-sealed-type">${meta.label}</div>
        <div class="reward-sealed-source">解放元: ${item.sourceAchName || '作戦制圧'}</div>
      `;
      const openBox = () => {
        if (!isRewardOpening) {
          void handleOpenSingleRewardBox(item.slotIndex);
        }
      };
      slot.addEventListener('click', openBox);
      slot.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openBox();
        }
      });
      slot.appendChild(cube);
    }
    grid.appendChild(slot);
  });
}

function triggerRewardFlash(isRare) {
  const flashEl = $('reward-unbox-flash');
  if (!flashEl) return;
  flashEl.classList.remove('active');
  void flashEl.offsetWidth;
  flashEl.classList.add('active');
  setTimeout(() => {
    flashEl.classList.remove('active');
  }, isRare ? 520 : 380);
}

let activeRevealDismiss = null;
let activeRewardFlowToken = 0;

function dismissActiveRewardReveal() {
  activeRewardFlowToken += 1;
  if (typeof activeRevealDismiss === 'function') {
    const fn = activeRevealDismiss;
    activeRevealDismiss = null;
    fn();
  }
  const existing = $('reward-reveal-overlay');
  if (existing) existing.remove();
}

/**
 * 開封された報酬を画面中央へフェードイン表示し、クリックされるか
 * 完全表示（透明度0＝opacity:1）到達から3秒経過するまで待機する。
 */
function showCenteredRewardReveal(items) {
  const existing = $('reward-reveal-overlay');
  if (existing) existing.remove();
  if (typeof activeRevealDismiss === 'function') {
    const fn = activeRevealDismiss;
    activeRevealDismiss = null;
    fn();
  }
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return Promise.resolve();

  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.id = 'reward-reveal-overlay';
    overlay.className = 'reward-reveal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '開封報酬表示');

    const cardsWrap = document.createElement('div');
    cardsWrap.className = 'reward-reveal-cards';
    for (const item of list) {
      const slot = document.createElement('div');
      const rarCls = item.itemRar ? `rar-${item.itemRar}` : '';
      slot.className = `reward-reveal-card-item ${rarCls}`;
      slot.appendChild(buildOpenedRewardVisual(item));
      cardsWrap.appendChild(slot);
    }

    overlay.appendChild(cardsWrap);
    document.body.appendChild(overlay);

    let finished = false;
    let fadeFallbackTimer = null;
    let stayTimer = null;

    const cleanupAndResolve = () => {
      if (finished) return;
      finished = true;
      if (fadeFallbackTimer !== null) clearTimeout(fadeFallbackTimer);
      if (stayTimer !== null) clearTimeout(stayTimer);
      overlay.removeEventListener('click', onUserClick);
      overlay.removeEventListener('transitionend', onFadeTransitionEnd);
      if (activeRevealDismiss === cleanupAndResolve) {
        activeRevealDismiss = null;
      }
      overlay.remove();
      resolve();
    };

    const startStayTimer = () => {
      if (finished || stayTimer !== null) return;
      stayTimer = setTimeout(cleanupAndResolve, 3000);
    };

    const onFadeTransitionEnd = (e) => {
      if (e.target === overlay && e.propertyName === 'opacity') {
        if (fadeFallbackTimer !== null) {
          clearTimeout(fadeFallbackTimer);
          fadeFallbackTimer = null;
        }
        startStayTimer();
      }
    };

    const onUserClick = () => {
      playClickSound();
      cleanupAndResolve();
    };

    activeRevealDismiss = cleanupAndResolve;
    overlay.addEventListener('click', onUserClick);
    overlay.addEventListener('transitionend', onFadeTransitionEnd);

    // 初期 opacity: 0 を確定させてから次フレームでフェードイン開始
    void overlay.offsetWidth;
    requestAnimationFrame(() => {
      if (finished) return;
      overlay.classList.add('is-visible');
      fadeFallbackTimer = setTimeout(startStayTimer, 500);
    });
  });
}

async function handleOpenSingleRewardBox(slotIndex) {
  const item = rewardBoxStates[slotIndex];
  if (!item || item.opened || isRewardOpening) return;
  isRewardOpening = true;

  const screen = $('run-reward-screen');
  const captionEl = $('reward-unbox-caption');
  const openAllHomeBtn = $('reward-open-all-home-btn');
  const backResultBtn = $('reward-back-result-btn');
  if (openAllHomeBtn) openAllHomeBtn.disabled = true;
  if (backResultBtn) backResultBtn.disabled = true;
  screen?.classList.add('is-unboxing');
  if (captionEl) captionEl.textContent = `解析ボックス開封中：${item.sourceAchName || '報酬データ'}...`;

  const isRare = item.itemRar === 'rare' || item.boxType === 'system' || item.boxType === 'support_point';
  try {
    await archiveHooks.playRewardBoxUnlockEffect({
      boxType: item.boxType,
      title: item.title,
      subLabel: item.sourceAchName || '',
      itemRar: item.itemRar || 'common',
      isBatch: false,
      batchCount: 1,
      showHoloCards: false,
      onBurstPeak: () => {
        triggerRewardFlash(isRare);
        playRewardBoxOpenSound(isRare);
      },
    });
    item.opened = true;
    await showCenteredRewardReveal([item]);
  } finally {
    screen?.classList.remove('is-unboxing');
    isRewardOpening = false;
    renderRewardBoxGrid();
  }
}

async function handleOpenAllAndGoHome(onGoHome) {
  if (isRewardOpening) return;
  const targets = rewardBoxStates.filter((b) => !b.opened);
  if (targets.length === 0) {
    playSelectSound();
    onGoHome?.();
    return;
  }
  isRewardOpening = true;
  const myFlowToken = ++activeRewardFlowToken;

  const screen = $('run-reward-screen');
  const captionEl = $('reward-unbox-caption');
  const openAllHomeBtn = $('reward-open-all-home-btn');
  const backResultBtn = $('reward-back-result-btn');
  if (openAllHomeBtn) openAllHomeBtn.disabled = true;
  if (backResultBtn) backResultBtn.disabled = true;
  screen?.classList.add('is-unboxing');
  if (captionEl) captionEl.textContent = `全 ${targets.length} 個のサプライボックスを一括開封中...`;

  const hasRare = targets.some((t) => t.itemRar === 'rare' || t.boxType === 'system' || t.boxType === 'support_point');
  try {
    await archiveHooks.playRewardBoxUnlockEffect({
      boxType: targets[0].boxType,
      title: `一括報酬 ${targets.length}件`,
      subLabel: 'ALL REWARDS UNLOCKED',
      itemRar: hasRare ? 'rare' : 'strange',
      isBatch: targets.length > 1,
      batchCount: targets.length,
      showHoloCards: false,
      onBurstPeak: () => {
        triggerRewardFlash(true);
        playRewardBoxOpenSound(true);
      },
    });
    for (const item of targets) {
      if (myFlowToken !== activeRewardFlowToken) return;
      item.opened = true;
      renderRewardBoxGrid();
      await showCenteredRewardReveal([item]);
    }
    if (myFlowToken !== activeRewardFlowToken) return;
  } finally {
    screen?.classList.remove('is-unboxing');
    isRewardOpening = false;
    renderRewardBoxGrid();
  }
}

/**
 * リザルト画面から報酬・アンロック開封画面へ遷移し、既存 WebGLRenderer の3Dステージを準備する
 */
export function openRunRewardScreen() {
  ensureMetaResultListeners();
  dismissActiveRewardReveal();
  isRewardOpening = false;

  const resScreen = $('run-result-screen');
  if (resScreen) resScreen.style.display = 'none';
  const rewScreen = $('run-reward-screen');
  if (rewScreen) {
    rewScreen.classList.remove('is-unboxing');
    rewScreen.style.display = 'flex';
  }
  const titleEl = $('reward-main-title');
  if (titleEl && lastResultPayload) {
    const diffCfg = getDifficultyConfig(lastResultPayload.difficulty ?? 1);
    titleEl.textContent = `${diffCfg?.code || 'SEC-01'} 作戦報酬・新規アンロック`;
  }

  archiveHooks.prepareReward3dStage?.();
  renderRewardBoxGrid();
  const total = rewardBoxStates.length;
  const sealedCount = rewardBoxStates.filter((b) => !b.opened).length;
  if (sealedCount > 0) {
    showEuclidDirectMessage(
      `未開封のサプライボックスが ${sealedCount} 個あります。パネルをクリックして開封するか、「すべて開封」で一括開封できます！`,
      { layout: 'meta', expression: 'JOY', statusTag: 'REWARDS', typewriter: true, duration: 5000 }
    );
  } else if (total > 0) {
    showEuclidMessage('reward_unbox', 'JOY', {}, { duration: 5000, layout: 'meta' });
  } else {
    showEuclidDirectMessage(
      '今回の作戦では新規の報酬ボックスはありません。お疲れ様でした！',
      { layout: 'meta', expression: 'JOY', statusTag: 'REWARDS', typewriter: true, duration: 5000 }
    );
  }
}
