/**
 * シンプル数独（Sudoku）純粋ロジックエンジン（DOM非依存）
 * 盤面は 0..80 の長さ81配列（0 = 空マス, 1..9 = 数字）。
 * メモは長さ81配列で、各要素はビットマスク（bit d-1 が数字 d）。
 */

export const DIFFICULTIES = [
  { id: 'easy', label: 'やさしい', stars: 1, minClues: 38, maxClues: 44 },
  { id: 'normal', label: 'ふつう', stars: 2, minClues: 31, maxClues: 36 },
  { id: 'hard', label: 'むずかしい', stars: 3, minClues: 26, maxClues: 31 },
  { id: 'expert', label: 'エキスパート', stars: 4, minClues: 22, maxClues: 27 },
];

const ALL_DIGITS_MASK = 0x1ff; // bits 0..8 => digits 1..9

// ---- ユニット・ピア事前計算 ----
export const ROWS = Array.from({ length: 9 }, (_, r) =>
  Array.from({ length: 9 }, (_, c) => r * 9 + c)
);

export const COLS = Array.from({ length: 9 }, (_, c) =>
  Array.from({ length: 9 }, (_, r) => r * 9 + c)
);

export const BOXES = Array.from({ length: 9 }, (_, b) => {
  const br = Math.floor(b / 3) * 3;
  const bc = (b % 3) * 3;
  const cells = [];
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) {
      cells.push((br + dr) * 9 + (bc + dc));
    }
  }
  return cells;
});

export const UNITS = [...ROWS, ...COLS, ...BOXES];

const ROW_OF = new Uint8Array(81);
const COL_OF = new Uint8Array(81);
const BOX_OF = new Uint8Array(81);
for (let i = 0; i < 81; i++) {
  const r = Math.floor(i / 9);
  const c = i % 9;
  ROW_OF[i] = r;
  COL_OF[i] = c;
  BOX_OF[i] = Math.floor(r / 3) * 3 + Math.floor(c / 3);
}

export const PEERS = Array.from({ length: 81 }, (_, i) => {
  const set = new Set();
  for (const idx of ROWS[ROW_OF[i]]) if (idx !== i) set.add(idx);
  for (const idx of COLS[COL_OF[i]]) if (idx !== i) set.add(idx);
  for (const idx of BOXES[BOX_OF[i]]) if (idx !== i) set.add(idx);
  return Array.from(set);
});

// ---- 乱数・ユーティリティ ----
export function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function popcount9(mask) {
  let m = mask & ALL_DIGITS_MASK;
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
}

function maskToDigits(mask) {
  const out = [];
  for (let d = 1; d <= 9; d++) {
    if (mask & (1 << (d - 1))) out.push(d);
  }
  return out;
}

function initBitmasks(board) {
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);
  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (v === 0) continue;
    if (v < 1 || v > 9) return null;
    const bit = 1 << (v - 1);
    const r = ROW_OF[i];
    const c = COL_OF[i];
    const b = BOX_OF[i];
    if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) {
      return null;
    }
    rowMask[r] |= bit;
    colMask[c] |= bit;
    boxMask[b] |= bit;
  }
  return { rowMask, colMask, boxMask };
}

// ---- ソルバー・解数カウント ----
export function countSolutions(board, limit = 2) {
  if (!board || board.length !== 81) return 0;
  const masks = initBitmasks(board);
  if (!masks) return 0;

  const grid = Uint8Array.from(board);
  const { rowMask, colMask, boxMask } = masks;
  let count = 0;

  function dfs() {
    if (count >= limit) return;

    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const used = rowMask[ROW_OF[i]] | colMask[COL_OF[i]] | boxMask[BOX_OF[i]];
      const cand = ALL_DIGITS_MASK & ~used;
      const cc = popcount9(cand);
      if (cc === 0) return;
      if (cc < bestCount) {
        bestCount = cc;
        bestIdx = i;
        bestMask = cand;
        if (cc === 1) break;
      }
    }

    if (bestIdx === -1) {
      count++;
      return;
    }

    const r = ROW_OF[bestIdx];
    const c = COL_OF[bestIdx];
    const b = BOX_OF[bestIdx];
    let m = bestMask;
    while (m && count < limit) {
      const bit = m & -m;
      m -= bit;
      const d = Math.clz32(bit) ^ 31; // bit position 0..8
      grid[bestIdx] = d + 1;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      dfs();
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
      grid[bestIdx] = 0;
    }
  }

  dfs();
  return count;
}

export function solveBoard(board) {
  if (!board || board.length !== 81) return null;
  const masks = initBitmasks(board);
  if (!masks) return null;

  const grid = Array.from(board);
  const { rowMask, colMask, boxMask } = masks;

  function dfs() {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const used = rowMask[ROW_OF[i]] | colMask[COL_OF[i]] | boxMask[BOX_OF[i]];
      const cand = ALL_DIGITS_MASK & ~used;
      const cc = popcount9(cand);
      if (cc === 0) return false;
      if (cc < bestCount) {
        bestCount = cc;
        bestIdx = i;
        bestMask = cand;
        if (cc === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const r = ROW_OF[bestIdx];
    const c = COL_OF[bestIdx];
    const b = BOX_OF[bestIdx];
    let m = bestMask;
    while (m) {
      const bit = m & -m;
      m -= bit;
      const d = Math.clz32(bit) ^ 31;
      grid[bestIdx] = d + 1;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (dfs()) return true;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
      grid[bestIdx] = 0;
    }
    return false;
  }

  return dfs() ? grid : null;
}

// ---- 完成盤面生成 ----
export function generateSolution(rng = Math.random) {
  const grid = new Array(81).fill(0);
  const rowMask = new Uint16Array(9);
  const colMask = new Uint16Array(9);
  const boxMask = new Uint16Array(9);

  // 対角の3x3ボックス（互いに独立）を先にランダム配置
  for (let band = 0; band < 3; band++) {
    const digits = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    const box = BOXES[band * 4];
    for (let k = 0; k < 9; k++) {
      const idx = box[k];
      const d = digits[k];
      const bit = 1 << (d - 1);
      grid[idx] = d;
      rowMask[ROW_OF[idx]] |= bit;
      colMask[COL_OF[idx]] |= bit;
      boxMask[BOX_OF[idx]] |= bit;
    }
  }

  function dfs() {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const used = rowMask[ROW_OF[i]] | colMask[COL_OF[i]] | boxMask[BOX_OF[i]];
      const cand = ALL_DIGITS_MASK & ~used;
      const cc = popcount9(cand);
      if (cc === 0) return false;
      if (cc < bestCount) {
        bestCount = cc;
        bestIdx = i;
        bestMask = cand;
        if (cc === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const r = ROW_OF[bestIdx];
    const c = COL_OF[bestIdx];
    const b = BOX_OF[bestIdx];
    const digits = shuffleInPlace(maskToDigits(bestMask), rng);
    for (let k = 0; k < digits.length; k++) {
      const d = digits[k];
      const bit = 1 << (d - 1);
      grid[bestIdx] = d;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      boxMask[b] |= bit;
      if (dfs()) return true;
      rowMask[r] &= ~bit;
      colMask[c] &= ~bit;
      boxMask[b] &= ~bit;
      grid[bestIdx] = 0;
    }
    return false;
  }

  dfs();
  return grid;
}

// ---- 人間ロジックによる難易度評価 ----
export function gradePuzzle(puzzle) {
  const grid = Uint8Array.from(puzzle);
  const cands = new Uint16Array(81);
  const counts = {
    nakedSingle: 0,
    hiddenSingle: 0,
    locked: 0,
    nakedPair: 0,
    hiddenPair: 0,
  };
  let maxTier = 0;
  let score = 0;

  function recomputeCandidates() {
    const rowMask = new Uint16Array(9);
    const colMask = new Uint16Array(9);
    const boxMask = new Uint16Array(9);
    for (let i = 0; i < 81; i++) {
      const v = grid[i];
      if (v) {
        const bit = 1 << (v - 1);
        rowMask[ROW_OF[i]] |= bit;
        colMask[COL_OF[i]] |= bit;
        boxMask[BOX_OF[i]] |= bit;
      }
    }
    for (let i = 0; i < 81; i++) {
      if (grid[i]) {
        cands[i] = 0;
      } else {
        cands[i] = ALL_DIGITS_MASK & ~(rowMask[ROW_OF[i]] | colMask[COL_OF[i]] | boxMask[BOX_OF[i]]);
      }
    }
  }

  function place(idx, d) {
    const bit = 1 << (d - 1);
    grid[idx] = d;
    cands[idx] = 0;
    const peers = PEERS[idx];
    for (let k = 0; k < peers.length; k++) {
      cands[peers[k]] &= ~bit;
    }
  }

  function tryNakedSingle() {
    for (let i = 0; i < 81; i++) {
      if (grid[i] === 0 && popcount9(cands[i]) === 1) {
        const d = (Math.clz32(cands[i]) ^ 31) + 1;
        place(i, d);
        counts.nakedSingle++;
        if (maxTier < 1) maxTier = 1;
        score += 1;
        return true;
      }
    }
    return false;
  }

  function tryHiddenSingle() {
    for (let u = 0; u < UNITS.length; u++) {
      const unit = UNITS[u];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        let found = -1;
        let multi = false;
        let already = false;
        for (let k = 0; k < 9; k++) {
          const idx = unit[k];
          if (grid[idx] === d) {
            already = true;
            break;
          }
          if (grid[idx] === 0 && (cands[idx] & bit)) {
            if (found !== -1) {
              multi = true;
              break;
            }
            found = idx;
          }
        }
        if (!already && !multi && found !== -1) {
          place(found, d);
          counts.hiddenSingle++;
          if (maxTier < 2) maxTier = 2;
          score += 3;
          return true;
        }
      }
    }
    return false;
  }

  function tryLockedCandidates() {
    // 1) Pointing Pairs / Triples: box -> row / col
    for (let b = 0; b < 9; b++) {
      const box = BOXES[b];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        let rowHit = -1;
        let colHit = -1;
        let sameRow = true;
        let sameCol = true;
        let hitCount = 0;
        for (let k = 0; k < 9; k++) {
          const idx = box[k];
          if (grid[idx] === 0 && (cands[idx] & bit)) {
            const r = ROW_OF[idx];
            const c = COL_OF[idx];
            if (rowHit === -1) rowHit = r;
            else if (rowHit !== r) sameRow = false;
            if (colHit === -1) colHit = c;
            else if (colHit !== c) sameCol = false;
            hitCount++;
          }
        }
        if (hitCount < 2) continue;
        let eliminated = 0;
        if (sameRow) {
          const row = ROWS[rowHit];
          for (let k = 0; k < 9; k++) {
            const idx = row[k];
            if (BOX_OF[idx] !== b && (cands[idx] & bit)) {
              cands[idx] &= ~bit;
              eliminated++;
            }
          }
        }
        if (sameCol) {
          const col = COLS[colHit];
          for (let k = 0; k < 9; k++) {
            const idx = col[k];
            if (BOX_OF[idx] !== b && (cands[idx] & bit)) {
              cands[idx] &= ~bit;
              eliminated++;
            }
          }
        }
        if (eliminated > 0) {
          counts.locked++;
          if (maxTier < 3) maxTier = 3;
          score += 10;
          return true;
        }
      }
    }

    // 2) Box-Line Reduction: row / col -> box
    for (let li = 0; li < 18; li++) {
      const line = li < 9 ? ROWS[li] : COLS[li - 9];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        let boxHit = -1;
        let sameBox = true;
        let hitCount = 0;
        for (let k = 0; k < 9; k++) {
          const idx = line[k];
          if (grid[idx] === 0 && (cands[idx] & bit)) {
            const b = BOX_OF[idx];
            if (boxHit === -1) boxHit = b;
            else if (boxHit !== b) {
              sameBox = false;
              break;
            }
            hitCount++;
          }
        }
        if (!sameBox || hitCount < 2) continue;
        let eliminated = 0;
        const box = BOXES[boxHit];
        for (let k = 0; k < 9; k++) {
          const idx = box[k];
          const inLine = li < 9 ? ROW_OF[idx] === li : COL_OF[idx] === li - 9;
          if (!inLine && (cands[idx] & bit)) {
            cands[idx] &= ~bit;
            eliminated++;
          }
        }
        if (eliminated > 0) {
          counts.locked++;
          if (maxTier < 3) maxTier = 3;
          score += 10;
          return true;
        }
      }
    }
    return false;
  }

  function tryNakedPair() {
    for (let u = 0; u < UNITS.length; u++) {
      const unit = UNITS[u];
      const pairCells = [];
      for (let k = 0; k < 9; k++) {
        const idx = unit[k];
        if (grid[idx] === 0 && popcount9(cands[idx]) === 2) {
          pairCells.push(idx);
        }
      }
      for (let a = 0; a < pairCells.length; a++) {
        const i1 = pairCells[a];
        const m = cands[i1];
        for (let b = a + 1; b < pairCells.length; b++) {
          const i2 = pairCells[b];
          if (cands[i2] !== m) continue;
          let eliminated = 0;
          for (let k = 0; k < 9; k++) {
            const idx = unit[k];
            if (idx === i1 || idx === i2 || grid[idx] !== 0) continue;
            const before = cands[idx];
            const after = before & ~m;
            if (after !== before) {
              cands[idx] = after;
              eliminated++;
            }
          }
          if (eliminated > 0) {
            counts.nakedPair++;
            if (maxTier < 4) maxTier = 4;
            score += 18;
            return true;
          }
        }
      }
    }
    return false;
  }

  function tryHiddenPair() {
    for (let u = 0; u < UNITS.length; u++) {
      const unit = UNITS[u];
      const posMask = new Uint16Array(9);
      for (let k = 0; k < 9; k++) {
        const idx = unit[k];
        if (grid[idx] !== 0) continue;
        const m = cands[idx];
        for (let d = 0; d < 9; d++) {
          if (m & (1 << d)) posMask[d] |= 1 << k;
        }
      }
      const twoPos = [];
      for (let d = 0; d < 9; d++) {
        if (popcount9(posMask[d]) === 2) twoPos.push(d);
      }
      for (let a = 0; a < twoPos.length; a++) {
        const d1 = twoPos[a];
        for (let b = a + 1; b < twoPos.length; b++) {
          const d2 = twoPos[b];
          if (posMask[d1] !== posMask[d2]) continue;
          const keepMask = (1 << d1) | (1 << d2);
          let eliminated = 0;
          let pm = posMask[d1];
          for (let k = 0; k < 9; k++) {
            if (!(pm & (1 << k))) continue;
            const idx = unit[k];
            const before = cands[idx];
            const after = before & keepMask;
            if (after !== before) {
              cands[idx] = after;
              eliminated++;
            }
          }
          if (eliminated > 0) {
            counts.hiddenPair++;
            if (maxTier < 4) maxTier = 4;
            score += 22;
            return true;
          }
        }
      }
    }
    return false;
  }

  recomputeCandidates();

  // 無限ループ防止のための安全上限
  for (let step = 0; step < 500; step++) {
    if (tryNakedSingle()) continue;
    if (tryHiddenSingle()) continue;
    if (tryLockedCandidates()) continue;
    if (tryNakedPair()) continue;
    if (tryHiddenPair()) continue;
    break;
  }

  let solved = true;
  for (let i = 0; i < 81; i++) {
    if (grid[i] === 0) {
      solved = false;
      break;
    }
  }
  if (!solved) score += 60;

  return { solved, maxTier, score, counts };
}

// ---- 問題生成（難易度4段階・一意解保証） ----
function countClues(board) {
  let c = 0;
  for (let i = 0; i < 81; i++) if (board[i] !== 0) c++;
  return c;
}

function getDiffSpec(difficulty) {
  return DIFFICULTIES.find((d) => d.id === difficulty) || DIFFICULTIES[1];
}

function matchesDifficulty(diffId, clues, grade) {
  const { solved, maxTier, counts } = grade;
  if (diffId === 'easy') {
    return clues >= 38 && clues <= 44 && solved && maxTier <= 2 && counts.hiddenSingle <= 3;
  }
  if (diffId === 'normal') {
    return clues >= 31 && clues <= 36 && solved && maxTier === 2 && counts.hiddenSingle >= 5;
  }
  if (diffId === 'hard') {
    return clues >= 26 && clues <= 31 && solved && maxTier >= 3;
  }
  // expert
  const adv = counts.locked + counts.nakedPair + counts.hiddenPair;
  return clues >= 22 && clues <= 27 && (!solved || (maxTier >= 3 && adv >= 3));
}

function rankCandidate(diffId, clues, grade) {
  const spec = getDiffSpec(diffId);
  const { solved, maxTier, counts } = grade;
  const adv = counts.locked + counts.nakedPair + counts.hiddenPair;
  let penalty = 0;
  if (clues < spec.minClues) penalty += (spec.minClues - clues) * 10;
  if (clues > spec.maxClues) penalty += (clues - spec.maxClues) * 10;

  if (diffId === 'easy') {
    if (!solved) penalty += 200;
    if (maxTier > 2) penalty += 80;
    if (counts.hiddenSingle > 3) penalty += (counts.hiddenSingle - 3) * 12;
  } else if (diffId === 'normal') {
    if (!solved) penalty += 200;
    if (maxTier > 2) penalty += 40;
    if (maxTier < 2) penalty += 60;
    if (counts.hiddenSingle < 5) penalty += (5 - counts.hiddenSingle) * 12;
  } else if (diffId === 'hard') {
    if (!solved) penalty += 70;
    if (maxTier < 3) penalty += (3 - maxTier) * 50;
    if (adv === 0) penalty += 40;
  } else {
    // expert
    if (solved) {
      if (maxTier < 3) penalty += (3 - maxTier) * 50;
      if (adv < 3) penalty += (3 - adv) * 20;
    }
  }
  return penalty;
}

function carvePuzzle(solution, targetClues, rng) {
  const board = solution.slice();
  let clues = 81;

  // まずは180度点対称ペアで間引く
  const halfIndices = [];
  for (let i = 0; i < 40; i++) halfIndices.push(i);
  shuffleInPlace(halfIndices, rng);

  for (let k = 0; k < halfIndices.length && clues - 2 >= targetClues; k++) {
    const i1 = halfIndices[k];
    const i2 = 80 - i1;
    if (board[i1] === 0 && board[i2] === 0) continue;
    const v1 = board[i1];
    const v2 = board[i2];
    board[i1] = 0;
    board[i2] = 0;
    if (countSolutions(board, 2) === 1) {
      clues -= 2;
    } else {
      board[i1] = v1;
      board[i2] = v2;
    }
  }

  // 目標ヒント数に届かなければ1マスずつ試す（中央40も対象）
  if (clues > targetClues) {
    const remaining = [];
    for (let i = 0; i < 81; i++) {
      if (board[i] !== 0) remaining.push(i);
    }
    shuffleInPlace(remaining, rng);
    for (let k = 0; k < remaining.length && clues > targetClues; k++) {
      const idx = remaining[k];
      const v = board[idx];
      board[idx] = 0;
      if (countSolutions(board, 2) === 1) {
        clues--;
      } else {
        board[idx] = v;
      }
    }
  }

  return { puzzle: board, clues };
}

export function generatePuzzle(difficulty = 'normal', rng = Math.random) {
  const spec = getDiffSpec(difficulty);
  const diffId = spec.id;
  const maxAttempts = 40;
  let best = null;
  let bestPenalty = Infinity;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const solution = generateSolution(rng);
    const span = spec.maxClues - spec.minClues + 1;
    const targetClues = spec.minClues + Math.floor(rng() * span);
    const { puzzle, clues } = carvePuzzle(solution, targetClues, rng);
    const grade = gradePuzzle(puzzle);

    if (matchesDifficulty(diffId, clues, grade)) {
      return { puzzle, solution, difficulty: diffId, clues, grade };
    }

    const penalty = rankCandidate(diffId, clues, grade);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      best = { puzzle, solution, difficulty: diffId, clues, grade };
    }
  }

  return best;
}

// ---- ゲームプレイ補助 ----
export function findConflicts(board) {
  const conflicts = new Set();
  for (let u = 0; u < UNITS.length; u++) {
    const unit = UNITS[u];
    const seen = new Array(10).fill(-1);
    for (let k = 0; k < 9; k++) {
      const idx = unit[k];
      const v = board[idx];
      if (v < 1 || v > 9) continue;
      if (seen[v] !== -1) {
        conflicts.add(seen[v]);
        conflicts.add(idx);
      } else {
        seen[v] = idx;
      }
    }
  }
  return conflicts;
}

export function isSolved(board) {
  if (!board || board.length !== 81) return false;
  for (let i = 0; i < 81; i++) {
    if (board[i] < 1 || board[i] > 9) return false;
  }
  return findConflicts(board).size === 0;
}

export function getCompletedUnits(board, idx) {
  if (idx < 0 || idx > 80 || !board[idx]) return [];
  const candidateUnits = [ROWS[ROW_OF[idx]], COLS[COL_OF[idx]], BOXES[BOX_OF[idx]]];
  const completed = new Set();
  for (const unit of candidateUnits) {
    let mask = 0;
    let valid = true;
    for (let k = 0; k < 9; k++) {
      const v = board[unit[k]];
      if (v < 1 || v > 9) {
        valid = false;
        break;
      }
      const bit = 1 << (v - 1);
      if (mask & bit) {
        valid = false;
        break;
      }
      mask |= bit;
    }
    if (valid && mask === ALL_DIGITS_MASK) {
      for (let k = 0; k < 9; k++) completed.add(unit[k]);
    }
  }
  return Array.from(completed);
}

export function countDigits(board) {
  const counts = new Array(10).fill(0);
  for (let i = 0; i < 81; i++) {
    const v = board[i];
    if (v >= 1 && v <= 9) counts[v]++;
  }
  return counts;
}

export function clearPeerMemos(memos, idx, digit) {
  const next = memos.slice();
  if (digit < 1 || digit > 9 || idx < 0 || idx > 80) return next;
  const bit = 1 << (digit - 1);
  const peers = PEERS[idx];
  for (let k = 0; k < peers.length; k++) {
    next[peers[k]] &= ~bit;
  }
  return next;
}

export function pickHintCell(puzzle, board, solution, selectedIdx) {
  if (
    typeof selectedIdx === 'number' &&
    selectedIdx >= 0 &&
    selectedIdx < 81 &&
    puzzle[selectedIdx] === 0 &&
    board[selectedIdx] !== solution[selectedIdx]
  ) {
    return selectedIdx;
  }

  // 誤入力がある場合はそこを先に案内
  for (let i = 0; i < 81; i++) {
    if (puzzle[i] === 0 && board[i] !== 0 && board[i] !== solution[i]) {
      return i;
    }
  }

  // 候補数が最小の空マス（MRV）
  let bestIdx = -1;
  let bestCount = 10;
  for (let i = 0; i < 81; i++) {
    if (board[i] !== 0) continue;
    let used = 0;
    const peers = PEERS[i];
    for (let k = 0; k < peers.length; k++) {
      const v = board[peers[k]];
      if (v >= 1 && v <= 9) used |= 1 << (v - 1);
    }
    const candCount = popcount9(ALL_DIGITS_MASK & ~used);
    if (candCount < bestCount) {
      bestCount = candCount;
      bestIdx = i;
      if (candCount <= 1) break;
    }
  }
  return bestIdx;
}
