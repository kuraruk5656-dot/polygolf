import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_MASTER,
  SKILL_MASTER,
  splitDisplayNameTokens,
  formatDisplayNameHtml,
  wrapCanvasNameLines,
} from '../src/masters.js';

function createMockCtx(charWidth = 10) {
  return {
    measureText(str) {
      let w = 0;
      for (const ch of String(str || '')) {
        w += ch.charCodeAt(0) <= 0x7f ? charWidth * 0.55 : charWidth;
      }
      return { width: w };
    },
  };
}

test('splitDisplayNameTokens: 括弧・矢印・比較・数値単位・複合語境界を正しく保護・分割する', () => {
  assert.deepEqual(splitDisplayNameTokens('回復対称移動（―）'), ['回復', '対称移動', '（―）']);
  assert.deepEqual(splitDisplayNameTokens('対称移動（―）+'), ['対称移動', '（―）+']);
  assert.deepEqual(splitDisplayNameTokens('補充平行移動1'), ['補充', '平行移動', '1']);
  assert.deepEqual(splitDisplayNameTokens('連携回転移動180°'), ['連携', '回転移動', '180°']);
  assert.deepEqual(splitDisplayNameTokens('平行移動←→1'), ['平行移動', '←→1']);
  assert.deepEqual(splitDisplayNameTokens('暴走平行移動≦5'), ['暴走', '平行移動', '≦5']);
  assert.deepEqual(splitDisplayNameTokens('クロックアップ [UNCOMMON]'), ['クロックアップ', ' ', '[UNCOMMON]']);
  assert.deepEqual(splitDisplayNameTokens('特級ウィザード：Rank 25'), ['特級ウィザード：', 'Rank', ' ', '25']);
  assert.deepEqual(splitDisplayNameTokens('自己修復プロトコル+ (極高)'), ['自己修復プロトコル+', ' ', '(極高)']);
  assert.deepEqual(splitDisplayNameTokens('平行移動（チュートリアル）'), ['平行移動', '（チュートリアル）']);
});

test('splitDisplayNameTokens: 全カード・全スキル名でトークン結合結果が元文字列と完全一致する', () => {
  for (const c of CARD_MASTER) {
    const joined = splitDisplayNameTokens(c['カード名']).join('');
    assert.equal(joined, c['カード名'], `CARD ${c.id}: ${c['カード名']}`);
  }
  for (const s of SKILL_MASTER) {
    const joined = splitDisplayNameTokens(s['スキル名']).join('');
    assert.equal(joined, s['スキル名'], `SKILL ${s.id}: ${s['スキル名']}`);
  }
});

test('formatDisplayNameHtml: HTMLエスケープ・<wbr>・name-tok 付与が正しい', () => {
  assert.equal(
    formatDisplayNameHtml('回復対称移動（―）'),
    '回復<wbr>対称移動<wbr><span class="name-tok">（―）</span>'
  );
  assert.equal(
    formatDisplayNameHtml('クロックアップ [RARE]'),
    'クロックアップ <span class="name-tok">[RARE]</span>'
  );
  assert.equal(
    formatDisplayNameHtml('A<b> & (c)'),
    '<span class="name-tok">A</span><wbr>&lt;<wbr><span class="name-tok">b</span><wbr>&gt; &amp; <span class="name-tok">(c)</span>'
  );
});

test('wrapCanvasNameLines: 括弧途中・数値途中で切らず、自然な境界で折り返す', () => {
  const ctx = createMockCtx(10);

  // 幅70だと「回復対称移動（―）」（幅90）は 回復対称移動(60) / （―）(30) に折り返される
  assert.deepEqual(
    wrapCanvasNameLines(ctx, '回復対称移動（―）', 70, 2),
    ['回復対称移動', '（―）']
  );

  // 幅90なら1行のまま
  assert.deepEqual(
    wrapCanvasNameLines(ctx, '回復対称移動（―）', 90, 2),
    ['回復対称移動（―）']
  );

  // 報酬タイトル風: コロンの後や括弧の前で折り返される
  assert.deepEqual(
    wrapCanvasNameLines(ctx, '特級ウィザード：Rank 25', 100, 2),
    ['特級ウィザード：', 'Rank 25']
  );

  // 単一トークンが maxWidth を超える場合は文字単位でフォールバック（11文字 → 6文字 / 5文字）
  assert.deepEqual(
    wrapCanvasNameLines(ctx, 'スモールコンポーネント', 60, 2),
    ['スモールコン', 'ポーネント']
  );

  // 2行目を超えた場合は末尾に「…」を付与して収める
  const trunc = wrapCanvasNameLines(ctx, '回復 対称移動 （―） 追加テキスト', 55, 2);
  assert.equal(trunc.length, 2);
  assert.ok(trunc[1].endsWith('…'));
  assert.ok(ctx.measureText(trunc[1]).width <= 55);
});
