import fs from 'node:fs';
import path from 'node:path';

const patches = [
  {
    file: 'src/ui-overlays.js',
    edits: [
      {
        label: 'KEYWORD_MASTER インポート',
        old: `import {
  CARD_MASTER,
  SKILL_MASTER,
} from './masters.js';`,
        new: `import {
  CARD_MASTER,
  SKILL_MASTER,
  KEYWORD_MASTER,
} from './masters.js';`
      },
      {
        label: 'getRarityLabel ヘルパー追加',
        old: `export function bindUiOverlayHooks(hooks) {
  Object.assign(overlayHooks, hooks);
}`,
        new: `export function bindUiOverlayHooks(hooks) {
  Object.assign(overlayHooks, hooks);
}

export function getRarityLabel(rar) {
  const r = (rar || 'common').toLowerCase();
  if (r === 'strange') return 'UNCOMMON';
  if (r === 'status') return 'STATUS';
  return r.toUpperCase();
}`
      },
      {
        label: 'showSkillTooltip のレアリティ表記統一',
        old: `export function showSkillTooltip(sk, anchorX, anchorY, placeBelowDefault = true) {
  const rarLabel = (sk['レアリティ'] || 'common').toUpperCase();
  kwTitleEl.innerText = \`\${sk['スキル名']} [\${rarLabel}]\`;`,
        new: `export function showSkillTooltip(sk, anchorX, anchorY, placeBelowDefault = true) {
  const rarLabel = getRarityLabel(sk['レアリティ']);
  kwTitleEl.innerText = \`\${sk['スキル名']} [\${rarLabel}]\`;`
      },
      {
        label: 'parseCardAttributes の hasRampage / isUnplayable 対応',
        old: `export function parseCardAttributes(base) {
  const parsed = { ...base };
  const kind = parsed['種類'],
  name = parsed['カード名'] || '',
  eff = parsed['効果'] || '',
  costStr = parsed['コスト'] || '0';
  parsed.hasPierce = eff.includes('【貫通】');
  parsed.hasHeal = eff.includes('【回復】');
  parsed.hasDraw = eff.includes('【補充】');
  parsed.hasLink = eff.includes('【連携】');
  parsed.hasDestroy = /(?:【破壊】)+$/.test(eff.trim()) || Boolean(parsed.hasDestroy);
  parsed.isAllEnergy = costStr === '全エナジー';
  parsed.baseCost = parsed.isAllEnergy ? null : parseInt(costStr, 10) || 0;`,
        new: `export function parseCardAttributes(base) {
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
  parsed.baseCost = (parsed.isAllEnergy || parsed.isUnplayable) ? null : (parseInt(costStr, 10) || 0);`
      },
      {
        label: 'isZeroCostSkillActiveFor / getPreZeroCost / getEffectiveCost のコスト "-" ガード',
        old: `export function isZeroCostSkillActiveFor(cardData) {
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return false;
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
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return gameState.currentEnergy;
  const turnNum = gameState.currentTurn;
  const kind = cardData['種類'];
  const base = cardData.baseCost !== undefined ? cardData.baseCost : (parseInt(cardData['コスト'], 10) || 0);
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
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return gameState.currentEnergy;`,
        new: `export function isZeroCostSkillActiveFor(cardData) {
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
  if (cardData.isAllEnergy || cardData['コスト'] === '全エナジー') return gameState.currentEnergy;`
      },
      {
        label: 'KEYWORD_DEFS / KEYWORD_META_MAP の正本統一',
        old: `export const KEYWORD_DEFS = {
  '【貫通】': '移動の途中で他の図形をすり抜けて移動できる（移動先で重なることはできない）',
  '【回復】': 'このカードで図形を穴（ゴール）に入れると、HPを5回復する',
  '【補充】': 'このカードの使用後、山札からカードを1枚引く',
  '【連携】': 'このターン中、手札の移動カード（特殊・状態異常以外）ランダム1枚のコストを1減らす',
  '【破壊】': '使用後、捨て札に送られずこのステージ中ゲームから除外される'
};`,
        new: `export const KEYWORD_META_MAP = Object.fromEntries(
  KEYWORD_MASTER.map(k => [\`【\${k['キーワード名']}】\`, k])
);

export const KEYWORD_DEFS = Object.fromEntries(
  KEYWORD_MASTER.map(k => [\`【\${k['キーワード名']}】\`, k['説明']])
);`
      },
      {
        label: 'formatEffectHtml のキーワード色反映',
        old: `export function formatEffectHtml(text) {
  return (text || '').replace(/(【[^】]+】)/g, kw => KEYWORD_DEFS[kw] ? \`<span class="kw-badge pile-kw" data-kw="\${kw}">\${kw}</span>\` : \`<span class="pile-kw">\${kw}</span>\`);
}`,
        new: `export function formatEffectHtml(text) {
  return (text || '').replace(/(【[^】]+】)/g, kw => {
    const meta = KEYWORD_META_MAP[kw];
    if (!meta) return \`<span class="pile-kw">\${kw}</span>\`;
    const colorStyle = meta['配色'] ? \` style="color:\${meta['配色']}"\` : '';
    return \`<span class="kw-badge pile-kw" data-kw="\${kw}"\${colorStyle}>\${kw}</span>\`;
  });
}`
      },
      {
        label: 'createChoiceCardElement のレアリティ表記統一',
        old: `                            <span class="pile-card-rar" style="color:\${rarColor}">\${rightLabel || rarity.toUpperCase()}</span>`,
        new: `                            <span class="pile-card-rar" style="color:\${rarColor}">\${rightLabel || getRarityLabel(rarity)}</span>`
      },
      {
        label: 'openSkillReplaceModal / openSkillRemoveModal のスキル名括弧『』統一',
        old: `export function openSkillReplaceModal(newSkill, onDone = null) {
  hideKwTooltip();
  closeSystemMenu();
  skillSelectTitle.innerText = \`🔄 スキル入れ替え（最大\${MAX_SKILLS}個まで）\`;
  skillSelectSub.innerText = \`新規獲得「\${newSkill['スキル名']}」と入れ替えて破棄するスキルを選んでください\`;
  skillSelectGrid.innerHTML = '';
  skillSelectSkip.style.display = 'inline-block';
  skillSelectSkip.innerText = \`「\${newSkill['スキル名']}」を諦める\`;
  gameState.skillSelectSkipHandler = () => {
    closeSkillSelectModal();
    onDone?.(false, null);
  };
  gameState.ownedSkills.forEach((oldSk, idx) => {
    skillSelectGrid.appendChild(createSkillCardElement(oldSk, \`スロット \${idx + 1}（破棄）\`, () => {
      closeSkillSelectModal();
      gameState.ownedSkills.splice(idx, 1);
      overlayHooks.revertSkillOnLoss(oldSk);
      gameState.ownedSkills.push({ ...newSkill });
      overlayHooks.applySkillImmediateOnGain(newSkill);
      flashSkillHUD(newSkill.id);
      overlayHooks.showMessage(\`スキル「\${oldSk['スキル名']}」を「\${newSkill['スキル名']}」に入れ替えました\`);
      onDone?.(true, newSkill);
    }));
  });
  skillSelectModal.style.display = 'flex';
}

export function openSkillRemoveModal(onDone = null) {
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
  skillSelectSkip.style.display = 'inline-block';
  skillSelectSkip.innerText = 'キャンセル';
  gameState.skillSelectSkipHandler = () => {
    closeSkillSelectModal();
    onDone?.(null);
  };
  gameState.ownedSkills.forEach((sk, idx) => {
    skillSelectGrid.appendChild(createSkillCardElement(sk, \`スロット \${idx + 1}\`, () => {
      closeSkillSelectModal();
      gameState.ownedSkills.splice(idx, 1);
      overlayHooks.revertSkillOnLoss(sk);
      overlayHooks.showMessage(\`スキル「\${sk['スキル名']}」を削除しました\`);`,
        new: `export function openSkillReplaceModal(newSkill, onDone = null) {
  hideKwTooltip();
  closeSystemMenu();
  skillSelectTitle.innerText = \`🔄 スキル入れ替え（最大\${MAX_SKILLS}個まで）\`;
  skillSelectSub.innerText = \`新規獲得『\${newSkill['スキル名']}』と入れ替えて破棄するスキルを選んでください\`;
  skillSelectGrid.innerHTML = '';
  skillSelectSkip.style.display = 'inline-block';
  skillSelectSkip.innerText = \`『\${newSkill['スキル名']}』を諦める\`;
  gameState.skillSelectSkipHandler = () => {
    closeSkillSelectModal();
    onDone?.(false, null);
  };
  gameState.ownedSkills.forEach((oldSk, idx) => {
    skillSelectGrid.appendChild(createSkillCardElement(oldSk, \`スロット \${idx + 1}（破棄）\`, () => {
      closeSkillSelectModal();
      gameState.ownedSkills.splice(idx, 1);
      overlayHooks.revertSkillOnLoss(oldSk);
      gameState.ownedSkills.push({ ...newSkill });
      overlayHooks.applySkillImmediateOnGain(newSkill);
      flashSkillHUD(newSkill.id);
      overlayHooks.showMessage(\`スキル『\${oldSk['スキル名']}』を『\${newSkill['スキル名']}』に入れ替えました\`);
      onDone?.(true, newSkill);
    }));
  });
  skillSelectModal.style.display = 'flex';
}

export function openSkillRemoveModal(onDone = null) {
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
  skillSelectSkip.style.display = 'inline-block';
  skillSelectSkip.innerText = 'キャンセル';
  gameState.skillSelectSkipHandler = () => {
    closeSkillSelectModal();
    onDone?.(null);
  };
  gameState.ownedSkills.forEach((sk, idx) => {
    skillSelectGrid.appendChild(createSkillCardElement(sk, \`スロット \${idx + 1}\`, () => {
      closeSkillSelectModal();
      gameState.ownedSkills.splice(idx, 1);
      overlayHooks.revertSkillOnLoss(sk);
      overlayHooks.showMessage(\`スキル『\${sk['スキル名']}』を削除しました\`);`
      },
      {
        label: 'createModalCardElement のコスト "-" ガード・レアリティ表記統一',
        old: `export function createModalCardElement(card, selectable = false, onSelect = null, useEffectiveCost = false) {
  const rar = card['レアリティ'] || 'common';
  const isStatus = card['種類'] === '状態異常' || rar === 'status';
  const { themeColor, rarColor, symbol } = getCardThemeStyle(card);
  const baseCostVal = card.baseCost !== undefined ? card.baseCost : (parseInt(card['コスト'], 10) || 0);
  const costLabel = (card.isAllEnergy || card['コスト'] === '全エナジー') ? 'X' : String(useEffectiveCost ? getEffectiveCost(card) : baseCostVal);
  const el = document.createElement('div');
  el.className = \`pile-card grid-card-bg rar-\${rar}\` + (selectable ? ' selectable' : '') + (isStatus ? ' is-status' : '');
  el.style.setProperty('--kind-color', themeColor);
  el.innerHTML = \`
                \${buildCardDecoSvg(rar, themeColor, false)}
                <div class="pile-card-inner">
                    <div>
                        <div class="pile-card-top">
                            <span class="pile-card-rar" style="color:\${rarColor}">\${isStatus ? 'STATUS' : rar.toUpperCase()}</span>`,
        new: `export function createModalCardElement(card, selectable = false, onSelect = null, useEffectiveCost = false) {
  const rar = card['レアリティ'] || 'common';
  const isStatus = card['種類'] === '状態異常' || rar === 'status';
  const isUnplayable = Boolean(card.isUnplayable) || card['コスト'] === '-';
  const isAllEnergy = Boolean(card.isAllEnergy) || card['コスト'] === '全エナジー';
  const { themeColor, rarColor, symbol } = getCardThemeStyle(card);
  const baseCostVal = (isAllEnergy || isUnplayable) ? null : (card.baseCost !== undefined && card.baseCost !== null ? card.baseCost : (parseInt(card['コスト'], 10) || 0));
  const costLabel = isUnplayable ? '-' : isAllEnergy ? 'X' : String(useEffectiveCost ? getEffectiveCost(card) : baseCostVal);
  const el = document.createElement('div');
  el.className = \`pile-card grid-card-bg rar-\${rar}\` + (selectable ? ' selectable' : '') + (isStatus ? ' is-status' : '');
  el.style.setProperty('--kind-color', themeColor);
  el.innerHTML = \`
                \${buildCardDecoSvg(rar, themeColor, false)}
                <div class="pile-card-inner">
                    <div>
                        <div class="pile-card-top">
                            <span class="pile-card-rar" style="color:\${rarColor}">\${getRarityLabel(isStatus ? 'status' : rar)}</span>`
      },
      {
        label: 'openClearSkillDraftDirect の報酬文言調整',
        old: `  skillSelectTitle.innerText = '✨ ステージクリア報酬 - スキル選択';
  skillSelectSub.innerText = '獲得するスキルを1つ選んでください（スキップでリストへ戻ります）';`,
        new: `  skillSelectTitle.innerText = '✨ ステージクリア報酬 - スキル報酬選択';
  skillSelectSub.innerText = 'スキル報酬選択から獲得するスキルを1つ選んでください（スキップでリストへ戻ります）';`
      }
    ]
  },
  {
    file: 'src/battle-view.js',
    edits: [
      {
        label: 'getRarityLabel / KEYWORD_META_MAP インポート追加',
        old: `import {
  getEffectiveCost,
  hideKwTooltip,
  show3dKwTooltip,
  update3dKwTooltipPosition,
  KEYWORD_DEFS,
  getCardThemeStyle,
} from './ui-overlays.js';`,
        new: `import {
  getEffectiveCost,
  getRarityLabel,
  hideKwTooltip,
  show3dKwTooltip,
  update3dKwTooltipPosition,
  KEYWORD_DEFS,
  KEYWORD_META_MAP,
  getCardThemeStyle,
} from './ui-overlays.js';`
      },
      {
        label: 'createCyberCardTexture のレアリティ統一・コスト "-" ガード・キーワード色反映',
        old: `  const baseCost = card.baseCost !== undefined ? card.baseCost : (parseInt(card['コスト'], 10) || 0);
  const effCost = useEffectiveCost ? getEffectiveCost(card) : baseCost;
  const isDiscounted = !card.isAllEnergy && effCost < baseCost;
  const isIncreased = !card.isAllEnergy && effCost > baseCost;
  const bgGrad = ctx.createLinearGradient(0, 0, 0, 600);
  bgGrad.addColorStop(0, bgTop);
  bgGrad.addColorStop(0.5, bgMid);
  bgGrad.addColorStop(1, bgBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 400, 600);
  ctx.strokeStyle = isStatus ? 'rgba(255, 107, 129, 0.18)' : 'rgba(148, 197, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 400; i += 20) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 600);
  }
  for (let i = 0; i <= 600; i += 20) {
    ctx.moveTo(0, i);
    ctx.lineTo(400, i);
  }
  ctx.stroke();
  drawConfirmedCardFrame3D(ctx, isStatus ? 'status' : rar, themeColor);
  ctx.fillStyle = rarityColor;
  ctx.font = '900 17px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(isStatus ? 'STATUS' : (rar || '').toUpperCase(), 38, 48);
  ctx.fillStyle = themeColor;
  ctx.font = 'bold 17px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(\`◆ \${card['種類'] || ''} ◆\`, 200, 48);
  const costRingColor = isDiscounted ? '#00ff88' : isIncreased ? '#ff4757' : themeColor;
  ctx.fillStyle = '#091428';
  ctx.strokeStyle = costRingColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(348, 48, 28, 0, PI * 2);
  ctx.fill();
  ctx.shadowColor = costRingColor;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;
  const dispCost = card.isAllEnergy || card['コスト'] === '全エナジー' ? 'X' : String(effCost);`,
        new: `  const isUnplayable = Boolean(card.isUnplayable) || card['コスト'] === '-';
  const isAllEnergy = Boolean(card.isAllEnergy) || card['コスト'] === '全エナジー';
  const baseCost = (isAllEnergy || isUnplayable) ? null : (card.baseCost !== undefined && card.baseCost !== null ? card.baseCost : (parseInt(card['コスト'], 10) || 0));
  const effCost = (isAllEnergy || isUnplayable) ? null : (useEffectiveCost ? getEffectiveCost(card) : baseCost);
  const isDiscounted = !isAllEnergy && !isUnplayable && effCost !== null && baseCost !== null && effCost < baseCost;
  const isIncreased = !isAllEnergy && !isUnplayable && effCost !== null && baseCost !== null && effCost > baseCost;
  const bgGrad = ctx.createLinearGradient(0, 0, 0, 600);
  bgGrad.addColorStop(0, bgTop);
  bgGrad.addColorStop(0.5, bgMid);
  bgGrad.addColorStop(1, bgBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 400, 600);
  ctx.strokeStyle = isStatus ? 'rgba(255, 107, 129, 0.18)' : 'rgba(148, 197, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 400; i += 20) {
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 600);
  }
  for (let i = 0; i <= 600; i += 20) {
    ctx.moveTo(0, i);
    ctx.lineTo(400, i);
  }
  ctx.stroke();
  drawConfirmedCardFrame3D(ctx, isStatus ? 'status' : rar, themeColor);
  ctx.fillStyle = rarityColor;
  ctx.font = '900 17px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(getRarityLabel(isStatus ? 'status' : rar), 38, 48);
  ctx.fillStyle = themeColor;
  ctx.font = 'bold 17px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(\`◆ \${card['種類'] || ''} ◆\`, 200, 48);
  const costRingColor = isDiscounted ? '#00ff88' : isIncreased ? '#ff4757' : themeColor;
  ctx.fillStyle = '#091428';
  ctx.strokeStyle = costRingColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(348, 48, 28, 0, PI * 2);
  ctx.fill();
  ctx.shadowColor = costRingColor;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;
  const dispCost = isUnplayable ? '-' : isAllEnergy ? 'X' : String(effCost);`
      },
      {
        label: '3Dカード効果テキスト内のキーワード色反映',
        old: `      ctx.fillStyle = part.isKw ? '#00ffff' : '#ffffff';`,
        new: `      ctx.fillStyle = part.isKw ? (KEYWORD_META_MAP[part.text]?.['配色'] || '#00ffff') : '#ffffff';`
      }
    ]
  },
  {
    file: 'src/main.js',
    edits: [
      {
        label: 'acquireSkill 重複メッセージのスキル名括弧『』統一',
        old: `function acquireSkill(skill, onDone = null) {
  if (hasSkill(skill.id)) {
    showMessage(\`スキル「\${skill['スキル名']}」は既に所持しています（重複不可）\`, true);`,
        new: `function acquireSkill(skill, onDone = null) {
  if (hasSkill(skill.id)) {
    showMessage(\`スキル『\${skill['スキル名']}』は既に所持しています（重複不可）\`, true);`
      },
      {
        label: 'extractCardData への hasRampage / isUnplayable / discardGuard 保持追加',
        old: `    hasDraw: u.hasDraw,
    hasLink: u.hasLink,
    hasDestroy: u.hasDestroy,
    angle: u.angle,`,
        new: `    hasDraw: u.hasDraw,
    hasLink: u.hasLink,
    hasDestroy: u.hasDestroy,
    hasRampage: u.hasRampage,
    isUnplayable: u.isUnplayable,
    discardGuard: u.discardGuard ? { ...u.discardGuard } : undefined,
    angle: u.angle,`
      },
      {
        label: 'dbg-add-skill-btn / dbg-skill-draft-btn メッセージのスキル名括弧『』統一',
        old: `$('dbg-add-skill-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) {
    showMessage('ゲーム開始後にスキルを追加できます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  const skillId = parseInt($('dbg-skill-select').value, 10);
  const skill = SKILL_MASTER.find(s => s.id === skillId);
  if (!skill) return;
  playSelectSound();
  acquireSkill(skill, acquired => {
    if (acquired) {
      refreshAllHandCardVisuals();
      syncShopIfOpen();
      showMessage(\`【DEBUG】スキル「\${skill['スキル名']}」を取得しました\`);
    }
  });
};
$('dbg-skill-draft-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) {
    showMessage('ゲーム開始後にテストできます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  playSelectSound();
  openSkillDraftModal({
    title: '🎲 【DEBUG】スキル3択テスト',
    sub: '獲得するスキルを1つ選んでください（スキップ可）',
    onComplete: sk => {
      if (sk) {
        refreshAllHandCardVisuals();
        syncShopIfOpen();
        showMessage(\`【DEBUG】スキル「\${sk['スキル名']}」を取得しました\`);
      }
    }
  });
};`,
        new: `$('dbg-add-skill-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) {
    showMessage('ゲーム開始後にスキルを追加できます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  const skillId = parseInt($('dbg-skill-select').value, 10);
  const skill = SKILL_MASTER.find(s => s.id === skillId);
  if (!skill) return;
  playSelectSound();
  acquireSkill(skill, acquired => {
    if (acquired) {
      refreshAllHandCardVisuals();
      syncShopIfOpen();
      showMessage(\`【DEBUG】スキル『\${skill['スキル名']}』を取得しました\`);
    }
  });
};
$('dbg-skill-draft-btn').onclick = () => {
  if (gameState.currentPhase === PHASE.TITLE) {
    showMessage('ゲーム開始後にテストできます', true);
    return;
  }
  if ([PHASE.ANIMATING, PHASE.CLEARED].includes(gameState.currentPhase)) return;
  playSelectSound();
  openSkillDraftModal({
    title: '🎲 【DEBUG】スキル3択テスト',
    sub: '獲得するスキルを1つ選んでください（スキップ可）',
    onComplete: sk => {
      if (sk) {
        refreshAllHandCardVisuals();
        syncShopIfOpen();
        showMessage(\`【DEBUG】スキル『\${sk['スキル名']}』を取得しました\`);
      }
    }
  });
};`
      },
      {
        label: 'handleCardClick の「凍結」正本参照化と使用不可カードガード追加',
        old: `  if (gameState.currentPhase === PHASE.DISCARD) {
    if (clicked.userData.id === 103) {
      const freezeCount = gameState.handCards.filter(c => c.userData.id === 103).length;
      if (freezeCount < 4) {
        playErrorSound();
        showMessage(\`【凍結】手札に凍結が4枚以上あるときだけ捨てられます（現在\${freezeCount}枚）\`, true);
        return;
      }
    }`,
        new: `  if (gameState.currentPhase === PHASE.DISCARD) {
    const minFrozen = clicked.userData.discardGuard?.minFrozenInHand
      ?? CARD_MASTER.find(c => c.id === clicked.userData.id)?.discardGuard?.minFrozenInHand;
    if (typeof minFrozen === 'number') {
      const freezeCount = gameState.handCards.filter(c => c.userData.id === clicked.userData.id).length;
      if (freezeCount < minFrozen) {
        playErrorSound();
        showMessage(\`【\${clicked.userData['カード名']}】手札に「\${clicked.userData['カード名']}」が\${minFrozen}枚以上あるときだけ捨てられます（現在\${freezeCount}枚）\`, true);
        return;
      }
    }`
      },
      {
        label: 'handleCardClick の使用不可（コスト "-"）カードガード',
        old: `  if (gameState.isTutorialMode && ((gameState.tutorialStep === 1 && clicked.userData.type !== 'translate') || (gameState.tutorialStep === 2 && clicked.userData.type !== 'rotate') || (gameState.tutorialStep === 3 && clicked.userData.type !== 'reflect'))) return;
  if (clicked.userData.isAllEnergy && !gameState.isTutorialMode && !debugState.infiniteEnergy && gameState.currentEnergy <= 0) {`,
        new: `  if (gameState.isTutorialMode && ((gameState.tutorialStep === 1 && clicked.userData.type !== 'translate') || (gameState.tutorialStep === 2 && clicked.userData.type !== 'rotate') || (gameState.tutorialStep === 3 && clicked.userData.type !== 'reflect'))) return;
  if (clicked.userData.isUnplayable || clicked.userData['コスト'] === '-') {
    playErrorSound();
    showMessage(\`「\${clicked.userData['カード名']}」は使用不可のカードです！\`, true);
    return;
  }
  if (clicked.userData.isAllEnergy && !gameState.isTutorialMode && !debugState.infiniteEnergy && gameState.currentEnergy <= 0) {`
      }
    ]
  }
];

function normalizeLF(str) {
  return str.replace(/\r\n/g, '\n');
}

function run() {
  const rootDir = process.cwd();
  const plan = [];

  for (const target of patches) {
    const absPath = path.resolve(rootDir, target.file);
    if (!fs.existsSync(absPath)) {
      console.error(`[ERROR] 対象ファイルが見つかりません: ${target.file}`);
      process.exit(1);
    }

    const raw = fs.readFileSync(absPath, 'utf8');
    const usesCRLF = raw.includes('\r\n');
    let content = normalizeLF(raw);
    let appliedCount = 0;
    let alreadyAppliedCount = 0;

    for (const edit of target.edits) {
      const oldNorm = normalizeLF(edit.old);
      const newNorm = normalizeLF(edit.new);

      if (content.includes(oldNorm)) {
        const occurrences = content.split(oldNorm).length - 1;
        if (occurrences > 1) {
          console.error(`[ERROR] ${target.file} (${edit.label}): 一致箇所が複数あります (${occurrences}件)`);
          process.exit(1);
        }
        content = content.replace(oldNorm, newNorm);
        appliedCount++;
      } else if (content.includes(newNorm)) {
        alreadyAppliedCount++;
      } else {
        console.error(`[ERROR] ${target.file} (${edit.label}): 置換対象ブロックが見つかりません`);
        process.exit(1);
      }
    }

    const finalContent = usesCRLF ? content.replace(/\n/g, '\r\n') : content;
    plan.push({
      file: target.file,
      absPath,
      finalContent,
      appliedCount,
      alreadyAppliedCount,
      changed: finalContent !== raw
    });
  }

  for (const item of plan) {
    if (item.changed) {
      fs.writeFileSync(item.absPath, item.finalContent, 'utf8');
      console.log(`[UPDATED] ${item.file} (新規適用: ${item.appliedCount}件 / 適用済スキップ: ${item.alreadyAppliedCount}件)`);
    } else {
      console.log(`[SKIPPED] ${item.file} (全${item.alreadyAppliedCount}件適用済み)`);
    }
  }
}

run();
