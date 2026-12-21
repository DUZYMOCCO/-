import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTIES,
  PEERS,
  createRng,
  countSolutions,
  solveBoard,
  generateSolution,
  gradePuzzle,
  generatePuzzle,
  findConflicts,
  isSolved,
  getCompletedUnits,
  countDigits,
  clearPeerMemos,
  pickHintCell,
} from '../js/engine.js';

function assertValidSolution(grid) {
  assert.equal(grid.length, 81);
  assert.equal(isSolved(grid), true);
  assert.equal(findConflicts(grid).size, 0);
}

test('createRng is deterministic', () => {
  const a = createRng(12345);
  const b = createRng(12345);
  const seqA = Array.from({ length: 10 }, () => a());
  const seqB = Array.from({ length: 10 }, () => b());
  assert.deepEqual(seqA, seqB);
  assert.ok(seqA.every((v) => v >= 0 && v < 1));
});

test('generateSolution produces valid complete boards deterministically', () => {
  const s1 = generateSolution(createRng(42));
  const s2 = generateSolution(createRng(42));
  const s3 = generateSolution(createRng(99));
  assertValidSolution(s1);
  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1, s3);
});

test('countSolutions handles 0, 1, and >=2 solutions and invalid boards', () => {
  // 競合がある盤面 => 0
  const invalid = new Array(81).fill(0);
  invalid[0] = 5;
  invalid[1] = 5;
  assert.equal(countSolutions(invalid, 2), 0);

  // 空盤面 => 複数解 (limit で停止)
  const empty = new Array(81).fill(0);
  assert.equal(countSolutions(empty, 2), 2);

  // 1マスだけ欠けた盤面 => 一意解
  const full = generateSolution(createRng(7));
  const oneHole = full.slice();
  oneHole[40] = 0;
  assert.equal(countSolutions(oneHole, 2), 1);

  // 解答不能な盤面（ある空きマスに全9数字がブロックされている） => 0
  const unsolvable = full.slice();
  // 0行の0..8に1..9がある状態で、box0にも配置済みのまま矛盾を作る
  unsolvable[0] = 0;
  const targetDigit = full[0];
  // 1つ別のマスを壊すのではなく、row0/col0/box0で既出の数字だけ残すため既存盤面から矛盾を作る
  // full[0] と同じ行の full[1] を消して 0 に、さらに col1 の同じブロック外に full[0] があるケースでなく
  // 単純に solveBoard が null を返す有名パターン
  const bad = [
    1, 2, 3, 4, 5, 6, 7, 8, 0,
    4, 5, 6, 0, 0, 0, 0, 0, 0,
    7, 8, 9, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 9,
    0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0,
  ];
  assert.equal(countSolutions(bad, 2), 0);
  assert.equal(solveBoard(bad), null);
  assert.ok(targetDigit >= 1 && targetDigit <= 9);
});

test('generatePuzzle produces unique, solvable puzzles across all 4 difficulties quickly', () => {
  const seeds = [101, 202, 303];
  const avgScores = {};
  const avgClues = {};

  for (const diff of DIFFICULTIES) {
    let scoreSum = 0;
    let clueSum = 0;
    for (const seed of seeds) {
      const t0 = performance.now();
      const res = generatePuzzle(diff.id, createRng(seed));
      const elapsed = performance.now() - t0;

      assert.equal(res.difficulty, diff.id);
      assert.equal(res.puzzle.length, 81);
      assert.equal(res.solution.length, 81);
      assertValidSolution(res.solution);

      // 一意解検証
      assert.equal(countSolutions(res.puzzle, 2), 1, `${diff.id} seed=${seed} must have unique solution`);
      const solved = solveBoard(res.puzzle);
      assert.deepEqual(solved, res.solution, `${diff.id} seed=${seed} solution mismatch`);

      // ヒント数が概ね想定レンジ近傍にあること
      const actualClues = res.puzzle.filter((v) => v !== 0).length;
      assert.equal(actualClues, res.clues);
      assert.ok(
        actualClues >= diff.minClues - 2 && actualClues <= diff.maxClues + 4,
        `${diff.id} seed=${seed} clues=${actualClues} outside loose range [${diff.minClues - 2}, ${diff.maxClues + 4}]`
      );

      // 採点整合性
      const grade = gradePuzzle(res.puzzle);
      assert.deepEqual(grade, res.grade);
      scoreSum += grade.score;
      clueSum += actualClues;

      // 極端に遅くないこと（安全上限 1500ms / 1問）
      assert.ok(elapsed < 1500, `${diff.id} seed=${seed} took ${elapsed.toFixed(1)}ms`);
    }
    avgScores[diff.id] = scoreSum / seeds.length;
    avgClues[diff.id] = clueSum / seeds.length;
  }

  // 難易度 progression チェック（ヒント数は単調減少、平均スコアは上昇傾向）
  assert.ok(avgClues.easy > avgClues.normal, `clues easy(${avgClues.easy}) > normal(${avgClues.normal})`);
  assert.ok(avgClues.normal > avgClues.hard, `clues normal(${avgClues.normal}) > hard(${avgClues.hard})`);
  assert.ok(avgClues.hard >= avgClues.expert, `clues hard(${avgClues.hard}) >= expert(${avgClues.expert})`);
  assert.ok(avgScores.easy < avgScores.hard, `scores easy(${avgScores.easy}) < hard(${avgScores.hard})`);
  assert.ok(avgScores.normal < avgScores.expert, `scores normal(${avgScores.normal}) < expert(${avgScores.expert})`);
});

test('findConflicts detects duplicates in row, column, and box', () => {
  const board = new Array(81).fill(0);
  // row conflict
  board[0] = 3;
  board[5] = 3;
  // col conflict
  board[9] = 7;
  board[27] = 7;
  // box conflict
  board[11] = 2;
  board[20] = 2;
  const conflicts = findConflicts(board);
  assert.deepEqual(
    Array.from(conflicts).sort((a, b) => a - b),
    [0, 5, 9, 11, 20, 27]
  );
});

test('getCompletedUnits returns completed row/col/box cell indices', () => {
  const full = generateSolution(createRng(11));
  const board = full.slice();
  board[0] = 0;
  assert.deepEqual(getCompletedUnits(board, 0), []);
  board[0] = full[0];
  const unitCells = getCompletedUnits(board, 0);
  // row 0 (9) + col 0 (9) + box 0 (9) => union size = 9+8+4 = 21
  assert.equal(unitCells.length, 21);
});

test('countDigits counts placed digits accurately', () => {
  const full = generateSolution(createRng(5));
  const counts = countDigits(full);
  for (let d = 1; d <= 9; d++) assert.equal(counts[d], 9);
  const partial = full.slice();
  partial[0] = 0;
  const partialCounts = countDigits(partial);
  assert.equal(partialCounts[full[0]], 8);
});

test('clearPeerMemos removes digit bit from all peers only', () => {
  const memos = new Array(81).fill(0x1ff); // 全候補 ON
  const updated = clearPeerMemos(memos, 0, 4);
  const bit4 = 1 << 3;
  assert.equal(updated[0] & bit4, bit4); // 自分自身は変更しない
  for (const p of PEERS[0]) {
    assert.equal(updated[p] & bit4, 0, `peer ${p} should have digit 4 cleared`);
  }
  // ピア外（例: セル80）は残る
  assert.equal(updated[80] & bit4, bit4);
  // 元の配列を破壊しない
  assert.equal(memos[1] & bit4, bit4);
});

test('pickHintCell prioritizes selected editable cell, then wrong cell, then MRV empty cell', () => {
  const gen = generatePuzzle('easy', createRng(77));
  const { puzzle, solution } = gen;
  const board = puzzle.slice();
  const emptyIndices = [];
  for (let i = 0; i < 81; i++) if (puzzle[i] === 0) emptyIndices.push(i);

  // 1) 選択中の空きマスが最優先
  assert.equal(pickHintCell(puzzle, board, solution, emptyIndices[2]), emptyIndices[2]);

  // 2) 固定マス選択時は別の空きマスへ
  const givenIdx = puzzle.findIndex((v) => v !== 0);
  const pickedFromGiven = pickHintCell(puzzle, board, solution, givenIdx);
  assert.equal(puzzle[pickedFromGiven], 0);

  // 3) 誤入力がある場合は誤入力マスを優先
  const wrongIdx = emptyIndices[5];
  board[wrongIdx] = (solution[wrongIdx] % 9) + 1;
  assert.equal(pickHintCell(puzzle, board, solution, givenIdx), wrongIdx);

  // 4) 全問正解時は -1
  assert.equal(pickHintCell(puzzle, solution.slice(), solution, 0), -1);
});
