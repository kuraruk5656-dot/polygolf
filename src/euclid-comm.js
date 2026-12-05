// ユークリッド通信ウィンドウ（NAVIGATOR // EUCLID）制御モジュール
// 依存先: なし（DOM操作のみの独立UIヘルパー）

const $ = (id) => document.getElementById(id);

/**
 * ユークリッド通信ウィンドウへメッセージと感情/状況ステートを反映する
 * @param {string} text 表示メッセージ
 * @param {'normal'|'success'|'warn'|'danger'} tone ウィンドウの色調ステート
 * @param {string} [statusTag] 右上ステータス表記
 */
export function setEuclidMessage(text, tone = 'normal', statusTag = '') {
  const msgEl = $('message');
  const winEl = $('euclid-comm-window');
  const tagEl = $('euclid-status-tag');

  if (msgEl && typeof text === 'string') {
    msgEl.innerHTML = text;
  }
  if (winEl) {
    winEl.classList.remove('state-normal', 'state-success', 'state-warn', 'state-danger');
    winEl.classList.add(`state-${tone}`);
  }
  if (tagEl) {
    const defaultTags = {
      normal: 'ONLINE',
      success: 'VERIFIED',
      warn: 'CAUTION',
      danger: 'ALERT',
    };
    tagEl.textContent = statusTag || defaultTags[tone] || 'ONLINE';
  }
}

/**
 * ターン終了ボタンのUNDO強調発光を切り替える
 * @param {boolean} active
 */
export function setPassButtonUndoHighlight(active) {
  const passBtn = $('pass-btn');
  if (!passBtn) return;
  passBtn.classList.toggle('undo-available-pulse', Boolean(active));
}
