// ============================================================================
// prng.js - シード付き擬似乱数生成器（PRNG）＆配列シャッフル（無依存モジュール）
// ============================================================================

function normalizeSeed(seed) {
  return (Math.floor(seed) >>> 0) || 0x9e3779b9;
}

let gameSeed = normalizeSeed(Date.now());
let stageStartSeed = gameSeed;

/**
 * 現在の乱数シード値を取得する
 * @returns {number}
 */
export function getGameSeed() {
  return gameSeed;
}

/**
 * 乱数シード値を設定する（UNDO復元・ステージ開始時など）
 * @param {number} seed
 */
export function setGameSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    gameSeed = normalizeSeed(seed);
  }
}

/**
 * ステージ開始時の乱数シード値を取得する
 * @returns {number}
 */
export function getStageStartSeed() {
  return stageStartSeed;
}

/**
 * ステージ開始時の乱数シード値を更新し、必要に応じて現在のシードにも反映する
 * @param {number} seed
 * @param {boolean} [syncCurrent=true]
 */
export function setStageStartSeed(seed, syncCurrent = true) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const normalized = normalizeSeed(seed);
    stageStartSeed = normalized;
    if (syncCurrent) {
      gameSeed = normalized;
    }
  }
}

/**
 * シード付き擬似乱数 [0, 1) を1つ生成する（線形合同法）
 * @returns {number}
 */
export function sRnd() {
  gameSeed = (gameSeed * 9301 + 49297) % 233280;
  return gameSeed / 233280;
}

/**
 * Fisher-Yates アルゴリズムで配列をインプレースシャッフルする
 * @template T
 * @param {T[]} arr
 * @param {() => number} [rng=sRnd]
 * @returns {T[]}
 */
export function shuffleArray(arr, rng = sRnd) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
