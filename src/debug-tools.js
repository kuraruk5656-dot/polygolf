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
import {
  BGM_PATHS,
  bgmManager,
  playBgm,
  stopBgm,
  playSE,
  stopAllLoopSE,
  playSound,
  playSonarSound,
  playSubmarinePingSound,
  playSelectSound,
  playClickSound,
  playHealSound,
  playDamageSound,
  playLinkSound,
  playDestroySound,
  playErrorSound,
  playHoleInSound,
  playStageClearFanfare,
  playGameOverSound,
  startMoveBassSound,
  playComboHoleInSound,
  playBossSpawnSound,
  playBossImpactExplosionSound,
  playRankUpSound,
  playRewardBoxOpenSound,
  playCreditCountUpSound,
  playRewardModalOpenSound,
  playStageEnterTransitionSE,
  playBoardShatterSound,
  playSupportUpgradeToggleSound,
  playGameOverSequenceSE,
  playSupplyCapsulePickupSound,
  playSupplyCapsuleMissSound,
  playSkillAcquireSound,
} from './audio.js';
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

const DBG_BGM_USAGE_LABELS = {
  title: 'タイトル画面',
  home: 'ホーム／ブリーフィング',
  map: 'ノードマップ画面',
  battle_normal: '通常バトル',
  battle_hard: 'ハードバトル',
  battle_boss: 'ボスバトル',
  battle_final: 'ストーリー最終戦（未実装）',
  battle_cult: 'カルトバトル（未実装）',
  battle_g2c2: 'G2C2バトル（未実装）',
  result: 'リザルト画面',
};

const DBG_SE_GROUPS = [
  { key: 'ui', label: '基本UI・操作' },
  { key: 'battle', label: 'バトル・盤面アクション' },
  { key: 'node', label: 'マップ・拠点・報酬' },
  { key: 'boss', label: 'ボス・演出・ジングル' },
];

const DBG_SE_CATALOG = [
  // 基本UI・操作
  { id: 'select', group: 'ui', name: 'select', usage: '選択・ボタン決定（ホーム/メニュー/報酬受取等）', play: () => playSelectSound() },
  { id: 'click', group: 'ui', name: 'click', usage: 'クリック・キャンセル・トグル（ガイド/閉じる等）', play: () => playClickSound() },
  { id: 'normal_10', group: 'ui', name: 'normal_10', usage: '共通UI操作・確認・ショップ/モーダル/マップ操作', play: () => playSE('normal_10') },
  { id: 'normal_08', group: 'ui', name: 'normal_08', usage: 'UI高音チャイム（カスタムSE・予備）', play: () => playSE('normal_08') },
  { id: 'error', group: 'ui', name: 'error', usage: 'エラー・操作不可・クレジット/エナジー不足', play: () => playErrorSound() },
  { id: 'support_toggle', group: 'ui', name: 'support_toggle', usage: 'ブリーフィング：支援アップグレード ON/OFF', play: () => playSupportUpgradeToggleSound() },

  // バトル・盤面アクション
  { id: 'card_whoosh', group: 'battle', name: 'card_whoosh', usage: 'カードドロー・使用・移動・回転・反転', play: () => playSound() },
  { id: 'move_bass', group: 'battle', name: 'move_bass (ループ)', usage: '図形移動中のループ低音（⏹ SE停止で停止）', play: () => startMoveBassSound() },
  { id: 'sonar_start', group: 'battle', name: 'sonar_start', usage: 'ステージ突入・スキャン演出（ソナー開始）', play: () => playSonarSound() },
  { id: 'turn_ping', group: 'battle', name: 'turn_ping', usage: 'ターン開始・敵行動・ボス警告ソナー音', play: () => playSubmarinePingSound() },
  { id: 'link', group: 'battle', name: 'link', usage: 'カード効果発動・連携・エナジー回復・スキル発動', play: () => playLinkSound() },
  { id: 'heal', group: 'battle', name: 'heal', usage: 'HP回復（リペア系カード・セーフゾーン回復）', play: () => playHealSound() },
  { id: 'damage', group: 'battle', name: 'damage', usage: '被ダメージ（ターン超過・特殊床・敵攻撃）', play: () => playDamageSound() },
  { id: 'destroy', group: 'battle', name: 'destroy', usage: 'カード破壊・破棄・ボスパーツ破壊・消滅', play: () => playDestroySound() },
  { id: 'hole_in', group: 'battle', name: 'hole_in', usage: 'ゴール到達（単発・1枚目）', play: () => playHoleInSound() },
  { id: 'combo_hole_in_2', group: 'battle', name: 'combo_hole_in x2', usage: 'ボス戦コンボゴール x2（ピッチアップ）', play: () => playComboHoleInSound(2) },
  { id: 'combo_hole_in_3', group: 'battle', name: 'combo_hole_in x3', usage: 'ボス戦コンボゴール x3', play: () => playComboHoleInSound(3) },
  { id: 'combo_hole_in_4', group: 'battle', name: 'combo_hole_in x4', usage: 'ボス戦コンボゴール x4', play: () => playComboHoleInSound(4) },
  { id: 'combo_hole_in_5', group: 'battle', name: 'combo_hole_in x5', usage: 'ボス戦コンボゴール x5', play: () => playComboHoleInSound(5) },
  { id: 'supply_pickup', group: 'battle', name: 'supply_pickup', usage: '補給カプセル取得（回復・エナジー・ドロー等）', play: () => playSupplyCapsulePickupSound() },
  { id: 'supply_miss', group: 'battle', name: 'supply_miss', usage: '補給カプセル満タン空振り消滅', play: () => playSupplyCapsuleMissSound() },
  { id: 'board_shatter', group: 'battle', name: 'board_shatter', usage: 'ステージ敗北・盤面崩壊ガラス破砕', play: () => playBoardShatterSound() },

  // マップ・拠点・報酬
  { id: 'node_normal', group: 'node', name: 'node_normal', usage: 'マップ：通常バトルノード選択', play: () => playSE('node_normal') },
  { id: 'node_hard', group: 'node', name: 'node_hard', usage: 'マップ：ハードノード選択', play: () => playSE('node_hard') },
  { id: 'node_rest', group: 'node', name: 'node_rest', usage: 'マップ：セーフゾーンノード選択', play: () => playSE('node_rest') },
  { id: 'rest_select', group: 'node', name: 'rest_select', usage: 'セーフゾーン：機能選択（回復/強化/削除）', play: () => playSE('rest_select') },
  { id: 'node_event', group: 'node', name: 'node_event', usage: 'マップ：イベントノード選択', play: () => playSE('node_event') },
  { id: 'node_shop', group: 'node', name: 'node_shop', usage: 'マップ：ショップノード選択', play: () => playSE('node_shop') },
  { id: 'credit_count', group: 'node', name: 'credit_count', usage: 'ショップ購入・報酬クレジット増減カウント', play: () => playCreditCountUpSound() },
  { id: 'skill_acquire', group: 'node', name: 'skill_acquire', usage: 'スキル取得（ドロップ・ショップ・イベント）', play: () => playSkillAcquireSound() },
  { id: 'reward_modal', group: 'node', name: 'reward_modal', usage: '報酬モーダル表示（ステージクリア報酬画面）', play: () => playRewardModalOpenSound() },

  // ボス・演出・ジングル
  { id: 'boss_09', group: 'boss', name: 'boss_09', usage: 'マップ：ボスノード選択（警報スイープ）', play: () => playSE('boss_09') },
  { id: 'boss_10', group: 'boss', name: 'boss_10', usage: 'マップ：ボスノード選択（重低音インパクト）', play: () => playSE('boss_10') },
  { id: 'boss_06', group: 'boss', name: 'boss_06', usage: 'ボス戦：WARNING演出・新規パーツ出現（心拍）', play: () => playBossSpawnSound() },
  { id: 'boss_impact_t1', group: 'boss', name: 'boss_impact Tier1', usage: 'ボス光弾着弾爆発 Tier1（1〜2連）', play: () => playBossImpactExplosionSound(1) },
  { id: 'boss_impact_t2', group: 'boss', name: 'boss_impact Tier2', usage: 'ボス光弾着弾爆発 Tier2（3〜4連）', play: () => playBossImpactExplosionSound(2) },
  { id: 'boss_impact_t3', group: 'boss', name: 'boss_impact Tier3', usage: 'ボス光弾着弾爆発 Tier3（5連以上）', play: () => playBossImpactExplosionSound(3) },
  { id: 'stage_enter', group: 'boss', name: 'stage_enter (1.5s)', usage: '出撃トランジション（ブリーフィング→ラン開始）', play: () => playStageEnterTransitionSE(1.5) },
  { id: 'stage_clear', group: 'boss', name: 'stage_clear', usage: 'ステージクリア・ファンファーレ', play: () => playStageClearFanfare() },
  { id: 'last_node_clear', group: 'boss', name: 'last_node_clear', usage: '最終ノード（ボス）撃破ジングル', play: () => playSE('last_node_clear') },
  { id: 'game_over', group: 'boss', name: 'game_over', usage: 'ゲームオーバー基本ジングル', play: () => playGameOverSound() },
  { id: 'game_over_seq', group: 'boss', name: 'game_over_seq (3.0s)', usage: 'ゲームオーバー演出シーケンス（3秒）', play: () => playGameOverSequenceSE(3.0) },
  { id: 'rank_up', group: 'boss', name: 'rank_up', usage: 'リザルト：ハッカーランクアップ', play: () => playRankUpSound() },
  { id: 'reward_box', group: 'boss', name: 'reward_box', usage: 'リザルト：報酬ボックス破壊・開封', play: () => playRewardBoxOpenSound(false) },
];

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
        <summary class="debug-sub-title"><span>🔥 ボス戦コンボ演出デバッグ</span><span>▾</span></summary>
        <div class="debug-sub-body">
          <div class="dbg-status-line" id="dbg-boss-combo-status">ボス戦外（ボタンでボス戦開始可）</div>
          <div class="dbg-row">
            <button class="dbg-action-btn dbg-boss-btn" id="dbg-combo-start-boss-btn" style="flex:1">👹 ボス戦開始</button>
            <button class="dbg-action-btn dbg-heal-btn" id="dbg-combo-restore-hp-btn" style="flex:1">❤️ ボスHP全快</button>
          </div>

          <div class="dbg-row">
            <span class="dbg-field-label">コンボ数</span>
            <input type="number" class="dbg-input" id="dbg-combo-count" value="2" min="1" max="20" style="max-width:60px">
            <span class="dbg-field-label">DMG</span>
            <input type="number" class="dbg-input" id="dbg-combo-dmg" value="2" min="0" max="99" style="max-width:60px">
            <label class="debug-item" style="padding:3px 6px;gap:4px;font-size:.73rem" title="コンボ数変更時にDMGを自動連動">
              <span>連動</span>
              <input type="checkbox" id="dbg-combo-auto-dmg" checked style="width:14px;height:14px">
            </label>
          </div>

          <div class="dbg-preset-row">
            <button type="button" class="dbg-preset-btn" data-dbg-combo-preset="1">x1</button>
            <button type="button" class="dbg-preset-btn active" data-dbg-combo-preset="2">x2</button>
            <button type="button" class="dbg-preset-btn" data-dbg-combo-preset="3">x3</button>
            <button type="button" class="dbg-preset-btn" data-dbg-combo-preset="4">x4</button>
            <button type="button" class="dbg-preset-btn" data-dbg-combo-preset="5">x5</button>
          </div>

          <div class="dbg-row">
            <span class="dbg-field-label">発生位置</span>
            <select class="dbg-select" id="dbg-combo-pos-mode" style="flex:1">
              <option value="hole">盤面ホール位置（なければ中央）</option>
              <option value="center">盤面中央 (0, 0)</option>
              <option value="random">盤面ランダム座標</option>
            </select>
          </div>

          <div class="dbg-row">
            <button class="dbg-action-btn dbg-skill-btn" id="dbg-combo-play-full" style="flex:1">🎬 フル演出再生</button>
            <button class="dbg-action-btn" id="dbg-combo-play-seq" style="flex:1">▶ x1→xN 連続</button>
          </div>
          <div class="dbg-row">
            <button class="dbg-action-btn" id="dbg-combo-play-3d" style="flex:1">✨ 3D文字/リング</button>
            <button class="dbg-action-btn" id="dbg-combo-play-beam" style="flex:1">⚡ 光弾/着弾</button>
          </div>

          <div class="dbg-row">
            <label class="debug-item" style="flex:1;padding:4px 7px">
              <span>🔄 自動ループ</span>
              <input type="checkbox" id="dbg-combo-loop">
            </label>
            <select class="dbg-select" id="dbg-combo-loop-mode" style="width:86px;padding:5px">
              <option value="full">フル</option>
              <option value="3d">3Dのみ</option>
              <option value="beam">光弾のみ</option>
              <option value="seq">x1→xN</option>
            </select>
            <input type="number" class="dbg-input" id="dbg-combo-loop-ms" value="1800" min="400" max="10000" step="100" title="ループ間隔(ms)" style="max-width:68px">
          </div>
          <button class="dbg-action-btn off" id="dbg-combo-stop-btn">⏹ 演出・ループ停止</button>

          <label class="debug-item">
            <span>🛡️ ボスHP保護（1未満にしない）</span>
            <input type="checkbox" id="dbg-boss-invincible">
          </label>
          <div class="dbg-row">
            <span class="dbg-field-label">ターンコンボ</span>
            <input type="number" class="dbg-input" id="dbg-boss-turn-goals" value="0" min="0" max="20" style="max-width:62px">
            <button class="dbg-action-btn" id="dbg-set-turn-goals-btn" style="flex:1">適用</button>
          </div>
          <div class="dbg-row">
            <button class="dbg-action-btn dbg-heal-btn" id="dbg-real-goal-1-btn" style="flex:1">🎯 1枚即ゴール</button>
            <button class="dbg-action-btn dbg-clear-btn" id="dbg-real-goal-2-btn" style="flex:1">🎯 2枚同時ゴール</button>
          </div>

          <details class="debug-sub-box dbg-tuning-nested">
            <summary class="debug-sub-title"><span>🎛️ エフェクト調整パラメータ</span><span>▾</span></summary>
            <div class="debug-sub-body" id="dbg-combo-tuning-body">
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>再生速度 (Time Scale)</span><span class="dbg-slider-val" id="dbg-val-timeScale">1.00x</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-timeScale" min="0.2" max="2.0" step="0.05" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>3D文字サイズ倍率</span><span class="dbg-slider-val" id="dbg-val-textScale">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-textScale" min="0.4" max="2.0" step="0.05" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>3D表示フレーム</span><span class="dbg-slider-val" id="dbg-val-durationFrames">72</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-durationFrames" min="24" max="150" step="2" value="72">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>3D上昇量 Y</span><span class="dbg-slider-val" id="dbg-val-riseY">2.80</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-riseY" min="0.0" max="6.0" step="0.1" value="2.8">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>3Dリング拡大倍率</span><span class="dbg-slider-val" id="dbg-val-ringScaleMult">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-ringScaleMult" min="0.4" max="2.5" step="0.05" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>3D粒子数倍率</span><span class="dbg-slider-val" id="dbg-val-particleMult">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-particleMult" min="0.0" max="3.0" step="0.1" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>光弾飛翔時間倍率</span><span class="dbg-slider-val" id="dbg-val-beamDurationMult">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-beamDurationMult" min="0.3" max="2.5" step="0.05" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>光弾サイズ倍率</span><span class="dbg-slider-val" id="dbg-val-orbRadiusMult">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-orbRadiusMult" min="0.4" max="2.5" step="0.05" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>光弾ウェーブ倍率</span><span class="dbg-slider-val" id="dbg-val-waveAmpMult">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-waveAmpMult" min="0.0" max="3.0" step="0.1" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>着弾火花数倍率</span><span class="dbg-slider-val" id="dbg-val-explosionSparkMult">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-explosionSparkMult" min="0.0" max="3.0" step="0.1" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>衝撃波サイズ倍率</span><span class="dbg-slider-val" id="dbg-val-shockwaveMult">1.00</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-shockwaveMult" min="0.4" max="2.5" step="0.05" value="1.0">
              </div>
              <div class="dbg-slider-row">
                <div class="dbg-slider-head"><span>ヒットストップ (ms)</span><span class="dbg-slider-val" id="dbg-val-hitStopMs">34</span></div>
                <input type="range" class="dbg-slider" id="dbg-tune-hitStopMs" min="0" max="120" step="2" value="34">
              </div>
              <label class="debug-item">
                <span>Tier3+ 画面シェイク</span>
                <input type="checkbox" id="dbg-tune-shakeEnabled" checked>
              </label>
              <div class="dbg-row">
                <button class="dbg-action-btn off" id="dbg-tuning-reset-btn" style="flex:1">↺ リセット</button>
                <button class="dbg-action-btn" id="dbg-tuning-copy-btn" style="flex:1">📋 JSONコピー</button>
              </div>
            </div>
          </details>
        </div>
      </details>

      <details class="debug-sub-box" open>
        <summary class="debug-sub-title"><span>🔊 サウンドテスト</span><span>▾</span></summary>
        <div class="debug-sub-body">
          <div class="dbg-status-line" id="dbg-bgm-status">BGM: 停止中</div>
          <select class="dbg-select" id="dbg-bgm-select"></select>
          <div class="dbg-row">
            <button class="dbg-action-btn dbg-skill-btn" id="dbg-bgm-play-btn" style="flex:1">▶ BGM再生</button>
            <button class="dbg-action-btn off" id="dbg-bgm-stop-btn" style="flex:1">⏹ BGM停止</button>
          </div>
          <select class="dbg-select" id="dbg-se-select"></select>
          <div class="dbg-status-line" id="dbg-se-status">場面: -</div>
          <div class="dbg-row">
            <button class="dbg-action-btn" id="dbg-se-play-btn" style="flex:1">▶ SE再生</button>
            <button class="dbg-action-btn off" id="dbg-se-stop-btn" style="flex:1">⏹ SE停止</button>
          </div>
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
  let comboSeqTimers = [];
  let comboLoopTimer = null;
  let comboSeqCursor = 0;

  const toggleBtn = $('debug-toggle-btn');
  const panel = $('debug-panel');
  const badge = $('debug-status-badge');
  const chkEnergy = $('dbg-energy');
  const chkUndo = $('dbg-undo');
  const chkMulligan = $('dbg-mulligan');
  const chkCredits = $('dbg-credits');
  const chkLite = $('dbg-lite-mode');
  const chkBossInvincible = $('dbg-boss-invincible');
  const chkComboLoop = $('dbg-combo-loop');

  const updateDebugBadgeState = () => {
    const tuning = hooks.getBossComboTuning?.() || {};
    const hasCustomTime = typeof tuning.timeScale === 'number' && Math.abs(tuning.timeScale - 1.0) > 0.001;
    const anyOn =
      flags.infiniteEnergy ||
      flags.infiniteUndo ||
      flags.infiniteMulligan ||
      flags.infiniteCredits ||
      Boolean(hooks.isBossInvincible?.()) ||
      comboLoopTimer !== null ||
      hasCustomTime ||
      gameState.renderQuality === 'lite';
    toggleBtn?.classList.toggle('active', anyOn);
    if (badge) badge.textContent = anyOn ? 'ON' : 'OFF';
  };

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
    const bossComboEl = $('dbg-boss-combo-status');
    if (bossComboEl) {
      if (gameState.isBossStage && !gameState.isMapMode && gameState.currentPhase !== PHASE.TITLE) {
        bossComboEl.textContent = `ボス戦中：HP ${gameState.bossCurrentHP}/${gameState.bossMaxHP} ｜ ターン内コンボ ${gameState.bossGoalsThisTurn || 0}`;
      } else if (gameState.isMapMode) {
        bossComboEl.textContent = 'マップ/拠点表示中（「👹 ボス戦開始」で盤面へ移動可）';
      } else {
        bossComboEl.textContent = 'ボス戦外（「👹 ボス戦開始」でボス戦HUD付き検証可）';
      }
    }
    const turnGoalsEl = $('dbg-boss-turn-goals');
    if (turnGoalsEl && document.activeElement !== turnGoalsEl) {
      turnGoalsEl.value = String(gameState.bossGoalsThisTurn || 0);
    }
    if (chkBossInvincible) {
      chkBossInvincible.checked = Boolean(hooks.isBossInvincible?.());
    }
    const bgmStatusEl = $('dbg-bgm-status');
    if (bgmStatusEl) {
      const curKey = bgmManager.getCurrentTrackKey();
      if (curKey) {
        const label = DBG_BGM_USAGE_LABELS[curKey] || curKey;
        const loopInfo = Number.isFinite(BGM_PATHS[curKey]?.loopStart) ? ` / loop:${BGM_PATHS[curKey].loopStart}s` : '';
        bgmStatusEl.textContent = `BGM: ${curKey}（${label}${loopInfo}）`;
      } else {
        bgmStatusEl.textContent = 'BGM: 停止中';
      }
    }
    updateDebugBadgeState();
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
    updateDebugBadgeState();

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

  // --- ボス戦コンボ演出デバッグ ---
  const comboCountInput = $('dbg-combo-count');
  const comboDmgInput = $('dbg-combo-dmg');
  const comboAutoDmgChk = $('dbg-combo-auto-dmg');
  const comboPosSelect = $('dbg-combo-pos-mode');
  const comboLoopModeSelect = $('dbg-combo-loop-mode');
  const comboLoopMsInput = $('dbg-combo-loop-ms');
  const presetBtns = Array.from(document.querySelectorAll('[data-dbg-combo-preset]'));

  const getSelectedComboCount = () => Math.max(1, Math.min(20, Math.floor(Number(comboCountInput?.value) || 2)));
  const getSelectedComboDmg = (comboCount) => {
    if (comboAutoDmgChk?.checked) return comboCount;
    return Math.max(0, Math.min(99, Math.floor(Number(comboDmgInput?.value) || 0)));
  };

  const syncComboPresetUI = (comboCount) => {
    if (comboCountInput) comboCountInput.value = String(comboCount);
    if (comboAutoDmgChk?.checked && comboDmgInput) {
      comboDmgInput.value = String(comboCount);
    }
    presetBtns.forEach((btn) => {
      const val = Number(btn.getAttribute('data-dbg-combo-preset'));
      btn.classList.toggle('active', val === comboCount);
    });
  };

  const resolveComboWorldPos = (offsetIdx = 0) => {
    const mode = comboPosSelect?.value || 'hole';
    if (mode === 'center') {
      return { x: 0, y: 0.3, z: 0 };
    }
    if (mode === 'random') {
      return {
        x: Math.round((Math.random() * 10 - 5) * 10) / 10,
        y: 0.3,
        z: Math.round((Math.random() * 10 - 5) * 10) / 10,
      };
    }
    return hooks.getVisibleHoleWorldPos?.(offsetIdx) || { x: 0, y: 0.3, z: 0 };
  };

  const clearComboSequenceTimers = () => {
    while (comboSeqTimers.length > 0) {
      clearTimeout(comboSeqTimers.pop());
    }
  };

  const stopComboAutoLoop = () => {
    if (comboLoopTimer !== null) {
      clearInterval(comboLoopTimer);
      comboLoopTimer = null;
    }
    if (chkComboLoop) chkComboLoop.checked = false;
    updateDebugBadgeState();
  };

  const playBossComboPreview = (overrideCombo = null, mode = 'full', posOffset = 0) => {
    const comboCount = overrideCombo !== null ? Math.max(1, Math.floor(Number(overrideCombo) || 1)) : getSelectedComboCount();
    const damage = getSelectedComboDmg(comboCount);
    const pos = resolveComboWorldPos(posOffset);

    if (gameState.isMapMode) {
      hooks.showMessage?.('【DEBUG】現在マップ画面表示中です（効果は背後盤面で再生されます。「👹 ボス戦開始」で盤面へ切替可）');
    }

    if (mode === '3d') {
      const textCombo = Math.max(2, comboCount);
      hooks.playComboHoleInSound?.(textCombo);
      hooks.spawnBossComboEffect?.(pos, textCombo, damage);
      return;
    }

    if (mode === 'beam') {
      hooks.spawnBossDamageBeamEffect?.({
        worldPos: pos,
        comboCount,
        damage: Math.max(1, damage || comboCount),
      });
      return;
    }

    // full: 実戦と同じ組み合わせ（1枚目は通常SE+光弾、2枚目以降はコンボSE+3Dコンボ+光弾）
    if (comboCount >= 2) {
      hooks.playComboHoleInSound?.(comboCount);
      hooks.spawnBossComboEffect?.(pos, comboCount, damage);
    } else {
      hooks.playHoleInSound?.();
    }
    hooks.spawnBossDamageBeamEffect?.({
      worldPos: pos,
      comboCount,
      damage: Math.max(1, damage || comboCount),
    });
  };

  const playBossComboSequence = (maxCombo = getSelectedComboCount()) => {
    clearComboSequenceTimers();
    const targetMax = Math.max(1, Math.min(10, Math.floor(Number(maxCombo) || 3)));
    const tuning = hooks.getBossComboTuning?.() || {};
    const stepMs = Math.max(180, Math.round(480 / (tuning.timeScale || 1)));
    for (let i = 1; i <= targetMax; i++) {
      const tid = setTimeout(() => {
        playBossComboPreview(i, 'full', i - 1);
      }, (i - 1) * stepMs);
      comboSeqTimers.push(tid);
    }
  };

  comboCountInput?.addEventListener('input', () => {
    syncComboPresetUI(getSelectedComboCount());
  });
  comboAutoDmgChk?.addEventListener('change', () => {
    syncComboPresetUI(getSelectedComboCount());
  });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = Math.max(1, Math.floor(Number(btn.getAttribute('data-dbg-combo-preset')) || 2));
      syncComboPresetUI(val);
      playBossComboPreview(val, 'full');
    });
  });

  $('dbg-combo-start-boss-btn')?.addEventListener('click', () => {
    playSelectSound();
    hooks.startLastNodeBattle?.();
    setTimeout(refreshStatusDisplays, 80);
  });

  $('dbg-combo-restore-hp-btn')?.addEventListener('click', () => {
    if (!hooks.restoreBossHp?.()) {
      hooks.showMessage?.('ボス戦中にボスHPを回復できます', true);
      return;
    }
    playHealSound();
    refreshStatusDisplays();
    hooks.showMessage?.(`【DEBUG】ボスHPを全回復しました (${gameState.bossCurrentHP}/${gameState.bossMaxHP})`);
  });

  $('dbg-combo-play-full')?.addEventListener('click', () => {
    comboSeqCursor = 0;
    playBossComboPreview(null, 'full', 0);
  });

  $('dbg-combo-play-3d')?.addEventListener('click', () => {
    playBossComboPreview(null, '3d', 0);
  });

  $('dbg-combo-play-beam')?.addEventListener('click', () => {
    playBossComboPreview(null, 'beam', 0);
  });

  $('dbg-combo-play-seq')?.addEventListener('click', () => {
    playBossComboSequence(getSelectedComboCount());
  });

  $('dbg-combo-stop-btn')?.addEventListener('click', () => {
    playSelectSound();
    clearComboSequenceTimers();
    stopComboAutoLoop();
    hooks.cancelAllBossDamageBeams?.();
  });

  const startComboAutoLoop = () => {
    if (comboLoopTimer !== null) {
      clearInterval(comboLoopTimer);
      comboLoopTimer = null;
    }
    const intervalMs = Math.max(400, Math.min(10000, Math.floor(Number(comboLoopMsInput?.value) || 1800)));
    const runOneLoopTick = () => {
      const mode = comboLoopModeSelect?.value || 'full';
      if (mode === 'seq') {
        const maxC = getSelectedComboCount();
        comboSeqCursor = (comboSeqCursor % maxC) + 1;
        playBossComboPreview(comboSeqCursor, 'full', comboSeqCursor - 1);
      } else {
        playBossComboPreview(null, mode, comboSeqCursor++);
      }
    };
    runOneLoopTick();
    comboLoopTimer = setInterval(runOneLoopTick, intervalMs);
    updateDebugBadgeState();
  };

  chkComboLoop?.addEventListener('change', () => {
    playSelectSound();
    if (chkComboLoop.checked) {
      startComboAutoLoop();
    } else {
      stopComboAutoLoop();
    }
  });

  comboLoopMsInput?.addEventListener('change', () => {
    if (chkComboLoop?.checked) startComboAutoLoop();
  });
  comboLoopModeSelect?.addEventListener('change', () => {
    comboSeqCursor = 0;
    if (chkComboLoop?.checked) startComboAutoLoop();
  });

  chkBossInvincible?.addEventListener('change', () => {
    playSelectSound();
    hooks.setBossInvincible?.(chkBossInvincible.checked);
    updateDebugBadgeState();
    hooks.showMessage?.(
      chkBossInvincible.checked
        ? '【DEBUG】ボスHP保護 ON（HPが1未満になりません）'
        : '【DEBUG】ボスHP保護 OFF'
    );
  });

  $('dbg-set-turn-goals-btn')?.addEventListener('click', () => {
    const val = Math.max(0, Math.min(20, Math.floor(Number($('dbg-boss-turn-goals')?.value) || 0)));
    if (!hooks.setBossGoalsThisTurn?.(val)) {
      hooks.showMessage?.('ボス戦中に設定できます', true);
      return;
    }
    playSelectSound();
    refreshStatusDisplays();
    hooks.showMessage?.(`【DEBUG】ターン内コンボ数を ${val} に設定しました（次のゴールは x${val + 1}）`);
  });

  $('dbg-real-goal-1-btn')?.addEventListener('click', () => {
    playSelectSound();
    hooks.triggerRealBossGoal?.(1);
    setTimeout(refreshStatusDisplays, 60);
  });

  $('dbg-real-goal-2-btn')?.addEventListener('click', () => {
    playSelectSound();
    hooks.triggerRealBossGoal?.(2);
    setTimeout(refreshStatusDisplays, 60);
  });

  // --- エフェクト調整スライダー群 ---
  const tuningSliderSpecs = [
    { key: 'timeScale', fmt: (v) => `${Number(v).toFixed(2)}x` },
    { key: 'textScale', fmt: (v) => Number(v).toFixed(2) },
    { key: 'durationFrames', fmt: (v) => String(Math.round(Number(v))) },
    { key: 'riseY', fmt: (v) => Number(v).toFixed(2) },
    { key: 'ringScaleMult', fmt: (v) => Number(v).toFixed(2) },
    { key: 'particleMult', fmt: (v) => Number(v).toFixed(2) },
    { key: 'beamDurationMult', fmt: (v) => Number(v).toFixed(2) },
    { key: 'orbRadiusMult', fmt: (v) => Number(v).toFixed(2) },
    { key: 'waveAmpMult', fmt: (v) => Number(v).toFixed(2) },
    { key: 'explosionSparkMult', fmt: (v) => Number(v).toFixed(2) },
    { key: 'shockwaveMult', fmt: (v) => Number(v).toFixed(2) },
    { key: 'hitStopMs', fmt: (v) => String(Math.round(Number(v))) },
  ];

  const syncTuningControlsFromEngine = () => {
    const cur = hooks.getBossComboTuning?.() || {};
    tuningSliderSpecs.forEach(({ key, fmt }) => {
      const inp = $(`dbg-tune-${key}`);
      const valEl = $(`dbg-val-${key}`);
      if (cur[key] !== undefined) {
        if (inp) inp.value = String(cur[key]);
        if (valEl) valEl.textContent = fmt(cur[key]);
      }
    });
    const shakeChk = $('dbg-tune-shakeEnabled');
    if (shakeChk && cur.shakeEnabled !== undefined) {
      shakeChk.checked = Boolean(cur.shakeEnabled);
    }
    updateDebugBadgeState();
  };

  tuningSliderSpecs.forEach(({ key, fmt }) => {
    const inp = $(`dbg-tune-${key}`);
    const valEl = $(`dbg-val-${key}`);
    inp?.addEventListener('input', () => {
      const num = Number(inp.value);
      const updated = hooks.setBossComboTuning?.({ [key]: num }) || { [key]: num };
      if (valEl) valEl.textContent = fmt(updated[key] ?? num);
      updateDebugBadgeState();
    });
  });

  $('dbg-tune-shakeEnabled')?.addEventListener('change', (e) => {
    playSelectSound();
    hooks.setBossComboTuning?.({ shakeEnabled: Boolean(e.target.checked) });
  });

  $('dbg-tuning-reset-btn')?.addEventListener('click', () => {
    playSelectSound();
    hooks.resetBossComboTuning?.();
    syncTuningControlsFromEngine();
    hooks.showMessage?.('【DEBUG】コンボエフェクト調整パラメータをデフォルトに戻しました');
  });

  $('dbg-tuning-copy-btn')?.addEventListener('click', async () => {
    playSelectSound();
    const json = JSON.stringify(hooks.getBossComboTuning?.() || {}, null, 2);
    try {
      await navigator.clipboard?.writeText?.(json);
      hooks.showMessage?.('【DEBUG】コンボ調整パラメータ(JSON)をクリップボードにコピーしました');
    } catch {
      console.log('[BOSS COMBO TUNING]', json);
      hooks.showMessage?.('【DEBUG】コンソールへパラメータJSONを出力しました');
    }
  });

  syncTuningControlsFromEngine();

  // --- 描画テスト（Liteモード・Chromebook解像度プレビュー） ---
  chkLite?.addEventListener('change', (e) => {
    playSelectSound();
    const mode = e.target.checked ? 'lite' : 'high';
    hooks.setRenderQuality?.(mode);
    const anyOn =
      flags.infiniteEnergy ||
      flags.infiniteUndo ||
      flags.infiniteMulligan ||
      flags.infiniteCredits ||
      Boolean(hooks.isBossInvincible?.()) ||
      comboLoopTimer !== null ||
      mode === 'lite';
    toggleBtn?.classList.toggle('active', anyOn);
    if (badge) badge.textContent = anyOn ? 'ON' : 'OFF';
    updateDebugBadgeState();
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

  // --- サウンドテスト初期化 ---
  {
    const bgmSel = $('dbg-bgm-select');
    const bgmPlayBtn = $('dbg-bgm-play-btn');
    const bgmStopBtn = $('dbg-bgm-stop-btn');
    const seSel = $('dbg-se-select');
    const seStatusEl = $('dbg-se-status');
    const sePlayBtn = $('dbg-se-play-btn');
    const seStopBtn = $('dbg-se-stop-btn');
    let activeDebugSeHandle = null;

    if (bgmSel) {
      bgmSel.innerHTML = '';
      Object.entries(BGM_PATHS).forEach(([key, def]) => {
        const opt = document.createElement('option');
        opt.value = key;
        const label = DBG_BGM_USAGE_LABELS[key] || key;
        const loopTag = Number.isFinite(def?.loopStart) ? ` [loop:${def.loopStart}s]` : '';
        opt.textContent = `${key}｜${label}${loopTag}`;
        bgmSel.appendChild(opt);
      });
      const currentBgm = bgmManager.getCurrentTrackKey();
      if (currentBgm && BGM_PATHS[currentBgm]) {
        bgmSel.value = currentBgm;
      }
    }

    const syncSeStatusText = (extra = '') => {
      if (!seStatusEl || !seSel) return;
      const item = DBG_SE_CATALOG.find((s) => s.id === seSel.value);
      const base = item ? `場面: ${item.usage}` : '場面: -';
      seStatusEl.textContent = extra ? `${base}（${extra}）` : base;
    };

    if (seSel) {
      populateGroupedSelect(
        seSel,
        DBG_SE_CATALOG,
        DBG_SE_GROUPS.map((g) => g.key),
        (it) => it.group,
        (gKey) => DBG_SE_GROUPS.find((g) => g.key === gKey)?.label || gKey,
        (it) => `[${it.name}] ${it.usage}`,
      );
      seSel.addEventListener('change', () => syncSeStatusText());
      syncSeStatusText();
    }

    bgmPlayBtn?.addEventListener('click', () => {
      const key = bgmSel?.value;
      if (!key || !BGM_PATHS[key]) return;
      playBgm(key, { fadeMs: 250, restart: true, syncBar: false });
      refreshStatusDisplays();
    });

    bgmStopBtn?.addEventListener('click', () => {
      stopBgm(250);
      const bgmStatusEl = $('dbg-bgm-status');
      if (bgmStatusEl) bgmStatusEl.textContent = 'BGM: 停止中';
    });

    sePlayBtn?.addEventListener('click', () => {
      const item = DBG_SE_CATALOG.find((s) => s.id === seSel?.value);
      if (!item) return;
      if (activeDebugSeHandle && typeof activeDebugSeHandle.stop === 'function') {
        activeDebugSeHandle.stop();
        activeDebugSeHandle = null;
      }
      if (item.id === 'move_bass') {
        stopAllLoopSE();
      }
      const res = item.play();
      if (res && typeof res.stop === 'function') {
        activeDebugSeHandle = res;
      }
      syncSeStatusText(item.id === 'move_bass' ? 'ループ再生中' : '再生');
    });

    seStopBtn?.addEventListener('click', () => {
      stopAllLoopSE();
      if (activeDebugSeHandle && typeof activeDebugSeHandle.stop === 'function') {
        activeDebugSeHandle.stop();
        activeDebugSeHandle = null;
      }
      syncSeStatusText('停止');
    });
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
    playBossComboPreview,
    playBossComboSequence,
    stopBossComboLoop: () => {
      clearComboSequenceTimers();
      stopComboAutoLoop();
    },
    getBossComboTuning: () => hooks.getBossComboTuning?.(),
    setBossComboTuning: (patch) => {
      const res = hooks.setBossComboTuning?.(patch);
      syncTuningControlsFromEngine();
      return res;
    },
    resetBossComboTuning: () => {
      const res = hooks.resetBossComboTuning?.();
      syncTuningControlsFromEngine();
      return res;
    },
  };
}
