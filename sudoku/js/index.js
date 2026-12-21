/**
 * シンプル数独 UI モジュール
 * iPhone 片手・電車オフライン・自動保存再開に対応。
 */
import { loadCss } from '../../common/js/load-css.js';
import { storage } from '../../common/js/storage.js';
import { sound } from '../../common/js/audio.js?v=151';
import {
  DIFFICULTIES,
  PEERS,
  generatePuzzle,
  findConflicts,
  isSolved,
  getCompletedUnits,
  countDigits,
  clearPeerMemos,
  pickHintCell,
} from './engine.js?v=1';

const STATE_KEY = 'sudoku_state_v1';
const STATS_KEY = 'sudoku_stats_v1';
const THEME_KEY = 'sudoku_theme_v1';
const MAX_UNDO = 100;

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function defaultStats() {
  const stats = {};
  for (const d of DIFFICULTIES) {
    stats[d.id] = { clears: 0, bestSec: null };
  }
  return stats;
}

function getDiffMeta(id) {
  return DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[1];
}

function isValidSavedState(sv) {
  if (!sv || typeof sv !== 'object') return false;
  if (!Array.isArray(sv.puzzle) || sv.puzzle.length !== 81) return false;
  if (!Array.isArray(sv.solution) || sv.solution.length !== 81) return false;
  if (!Array.isArray(sv.board) || sv.board.length !== 81) return false;
  if (!Array.isArray(sv.memos) || sv.memos.length !== 81) return false;
  if (sv.cleared) return false;
  return true;
}

export default {
  prepare() {
    return loadCss(new URL('../css/sudoku.css?v=1', import.meta.url).href);
  },

  init(container, onBackToHub) {
    this.container = container;
    this.onBackToHub = onBackToHub;
    this.destroyed = false;
    this.timerId = null;
    this.flashTimers = [];
    this.selectedIdx = -1;
    this.memoMode = false;
    this.diffModalOpen = false;
    this.clearModalOpen = false;

    this.theme = storage.get(THEME_KEY, 'light') === 'dark' ? 'dark' : 'light';
    this.stats = { ...defaultStats(), ...(storage.get(STATS_KEY, {}) || {}) };

    this.buildDOM();
    this.applyTheme();

    const saved = storage.get(STATE_KEY);
    if (isValidSavedState(saved)) {
      this.difficulty = getDiffMeta(saved.difficulty).id;
      this.puzzle = saved.puzzle.slice();
      this.solution = saved.solution.slice();
      this.board = saved.board.slice();
      this.memos = saved.memos.slice();
      this.elapsedSec = Math.max(0, Math.floor(saved.elapsedSec || 0));
      this.hintsUsed = Math.max(0, Math.floor(saved.hintsUsed || 0));
      this.undoStack = Array.isArray(saved.undoStack) ? saved.undoStack.slice(-MAX_UNDO) : [];
      this.cleared = false;
      this.renderAll();
    } else {
      this.startNewGame('normal');
    }

    this.bindGlobalEvents();
    this.startTimer();
  },

  buildDOM() {
    this.container.innerHTML = `
      <div class="sudoku-root" id="sk-root" data-theme="${this.theme}">
        <header class="sk-header">
          <button type="button" class="sk-icon-btn sk-back-btn" id="sk-back" aria-label="工房にもどる">‹</button>
          <button type="button" class="sk-diff-btn" id="sk-diff-btn" aria-label="難易度を選ぶ">
            <span id="sk-diff-label">ふつう</span>
            <span class="sk-diff-caret">▾</span>
          </button>
          <div class="sk-timer" id="sk-timer">00:00</div>
          <button type="button" class="sk-icon-btn" id="sk-theme-btn" aria-label="テーマ切替">🌙</button>
        </header>

        <main class="sk-board-wrap">
          <div class="sk-board" id="sk-board" role="grid" aria-label="数独の盤面"></div>
        </main>

        <section class="sk-controls">
          <div class="sk-actions">
            <button type="button" class="sk-action-btn" id="sk-undo" aria-label="もどす">
              <span class="sk-action-icon">↺</span>
              <span class="sk-action-label">もどす</span>
            </button>
            <button type="button" class="sk-action-btn" id="sk-erase" aria-label="消す">
              <span class="sk-action-icon">⌫</span>
              <span class="sk-action-label">消す</span>
            </button>
            <button type="button" class="sk-action-btn" id="sk-memo" aria-pressed="false" aria-label="メモ切替">
              <span class="sk-memo-badge" id="sk-memo-badge">OFF</span>
              <span class="sk-action-icon">✎</span>
              <span class="sk-action-label">メモ</span>
            </button>
            <button type="button" class="sk-action-btn" id="sk-hint" aria-label="ヒント">
              <span class="sk-action-icon">💡</span>
              <span class="sk-action-label">ヒント</span>
            </button>
          </div>
          <div class="sk-keypad" id="sk-keypad"></div>
        </section>

        <div class="sk-modal hidden" id="sk-diff-modal" role="dialog" aria-modal="true" aria-label="難易度選択">
          <div class="sk-modal-card">
            <div class="sk-modal-title">難易度</div>
            <div class="sk-diff-list" id="sk-diff-list"></div>
            <div class="sk-modal-row">
              <button type="button" class="sk-btn" id="sk-reset-btn">やり直す</button>
              <button type="button" class="sk-btn primary" id="sk-diff-close">閉じる</button>
            </div>
          </div>
        </div>

        <div class="sk-modal hidden" id="sk-clear-modal" role="dialog" aria-modal="true" aria-label="クリア">
          <div class="sk-modal-card">
            <div class="sk-modal-title" id="sk-clear-title">クリア！</div>
            <div class="sk-clear-time" id="sk-clear-time">00:00</div>
            <div class="sk-new-best hidden" id="sk-new-best">自己ベスト</div>
            <div class="sk-clear-meta">
              <span id="sk-clear-diff">ふつう</span>
              <span id="sk-clear-hints">ヒント 0</span>
            </div>
            <div class="sk-modal-row">
              <button type="button" class="sk-btn" id="sk-clear-pick">難易度</button>
              <button type="button" class="sk-btn primary" id="sk-clear-next">もう一問</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const q = (sel) => this.container.querySelector(sel);
    this.rootEl = q('#sk-root');
    this.boardEl = q('#sk-board');
    this.keypadEl = q('#sk-keypad');
    this.diffLabelEl = q('#sk-diff-label');
    this.timerEl = q('#sk-timer');
    this.themeBtn = q('#sk-theme-btn');
    this.undoBtn = q('#sk-undo');
    this.eraseBtn = q('#sk-erase');
    this.memoBtn = q('#sk-memo');
    this.memoBadge = q('#sk-memo-badge');
    this.hintBtn = q('#sk-hint');
    this.diffModal = q('#sk-diff-modal');
    this.diffListEl = q('#sk-diff-list');
    this.clearModal = q('#sk-clear-modal');

    // 81マス生成（再利用）
    this.cellEls = [];
    for (let i = 0; i < 81; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sk-cell';
      btn.dataset.idx = String(i);
      btn.dataset.row = String(Math.floor(i / 9));
      btn.dataset.col = String(i % 9);
      btn.setAttribute('role', 'gridcell');
      btn.addEventListener('click', () => this.selectCell(i));
      this.boardEl.appendChild(btn);
      this.cellEls.push(btn);
    }

    // 1〜9 キーパッド生成
    this.keyEls = [];
    for (let d = 1; d <= 9; d++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sk-key';
      btn.dataset.digit = String(d);
      btn.innerHTML = `<span class="sk-key-num">${d}</span><span class="sk-key-rem">9</span>`;
      btn.addEventListener('click', () => this.inputDigit(d));
      this.keypadEl.appendChild(btn);
      this.keyEls.push(btn);
    }

    // イベント配線
    q('#sk-back').addEventListener('click', () => {
      this.saveState();
      this.destroy();
      this.onBackToHub();
    });
    q('#sk-diff-btn').addEventListener('click', () => this.openDiffModal());
    q('#sk-theme-btn').addEventListener('click', () => this.toggleTheme());
    this.undoBtn.addEventListener('click', () => this.undo());
    this.eraseBtn.addEventListener('click', () => this.erase());
    this.memoBtn.addEventListener('click', () => this.toggleMemo());
    this.hintBtn.addEventListener('click', () => this.giveHint());

    q('#sk-diff-close').addEventListener('click', () => this.closeDiffModal());
    q('#sk-reset-btn').addEventListener('click', () => {
      this.closeDiffModal();
      this.resetCurrentBoard();
    });
    this.diffModal.addEventListener('click', (e) => {
      if (e.target === this.diffModal) this.closeDiffModal();
    });

    q('#sk-clear-next').addEventListener('click', () => {
      this.closeClearModal();
      this.startNewGame(this.difficulty);
    });
    q('#sk-clear-pick').addEventListener('click', () => {
      this.closeClearModal();
      this.openDiffModal();
    });
  },

  bindGlobalEvents() {
    this.onVisibilityChange = () => {
      if (document.hidden) this.saveState();
    };
    this.onPageHide = () => this.saveState();
    this.onKeyDown = (e) => {
      if (this.destroyed || this.diffModalOpen || this.clearModalOpen) return;
      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault();
        this.inputDigit(Number(e.key));
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault();
        this.erase();
        return;
      }
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        this.toggleMemo();
        return;
      }
      if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        e.preventDefault();
        this.undo();
        return;
      }
      const moves = {
        ArrowUp: -9,
        ArrowDown: 9,
        ArrowLeft: -1,
        ArrowRight: 1,
      };
      if (e.key in moves) {
        e.preventDefault();
        if (this.selectedIdx < 0) {
          this.selectCell(0);
          return;
        }
        const r = Math.floor(this.selectedIdx / 9);
        const c = this.selectedIdx % 9;
        let nr = r;
        let nc = c;
        if (e.key === 'ArrowUp') nr = (r + 8) % 9;
        if (e.key === 'ArrowDown') nr = (r + 1) % 9;
        if (e.key === 'ArrowLeft') nc = (c + 8) % 9;
        if (e.key === 'ArrowRight') nc = (c + 1) % 9;
        this.selectCell(nr * 9 + nc);
      }
    };
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('keydown', this.onKeyDown);
  },

  startTimer() {
    if (this.timerId) clearInterval(this.timerId);
    this.timerId = setInterval(() => {
      if (this.destroyed || document.hidden || this.cleared || this.diffModalOpen || this.clearModalOpen) return;
      this.elapsedSec++;
      this.timerEl.textContent = formatTime(this.elapsedSec);
      if (this.elapsedSec % 10 === 0) this.saveState();
    }, 1000);
  },

  applyTheme() {
    this.rootEl.dataset.theme = this.theme;
    this.themeBtn.textContent = this.theme === 'dark' ? '☀️' : '🌙';
  },

  toggleTheme() {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
    storage.set(THEME_KEY, this.theme);
    this.applyTheme();
    sound.play('tap');
  },

  startNewGame(diffId) {
    const meta = getDiffMeta(diffId);
    const gen = generatePuzzle(meta.id);
    this.difficulty = meta.id;
    this.puzzle = gen.puzzle.slice();
    this.solution = gen.solution.slice();
    this.board = gen.puzzle.slice();
    this.memos = new Array(81).fill(0);
    this.elapsedSec = 0;
    this.hintsUsed = 0;
    this.undoStack = [];
    this.cleared = false;
    this.selectedIdx = -1;
    this.memoMode = false;
    this.saveState();
    this.renderAll();
  },

  resetCurrentBoard() {
    if (this.cleared) return;
    this.pushUndo();
    this.board = this.puzzle.slice();
    this.memos = new Array(81).fill(0);
    this.saveState();
    sound.play('tap');
    this.renderAll();
  },

  saveState() {
    if (!this.puzzle) return;
    storage.set(STATE_KEY, {
      difficulty: this.difficulty,
      puzzle: this.puzzle,
      solution: this.solution,
      board: this.board,
      memos: this.memos,
      elapsedSec: this.elapsedSec,
      hintsUsed: this.hintsUsed,
      undoStack: this.undoStack.slice(-MAX_UNDO),
      cleared: this.cleared,
    });
  },

  pushUndo() {
    this.undoStack.push({
      board: this.board.slice(),
      memos: this.memos.slice(),
    });
    if (this.undoStack.length > MAX_UNDO) {
      this.undoStack.shift();
    }
  },

  selectCell(idx) {
    if (idx < 0 || idx > 80) return;
    this.selectedIdx = idx;
    this.renderBoard();
    this.renderActions();
  },

  toggleMemo() {
    this.memoMode = !this.memoMode;
    sound.play('tap');
    this.renderActions();
    this.renderKeypad();
  },

  inputDigit(d) {
    if (this.cleared || this.selectedIdx < 0) return;
    const idx = this.selectedIdx;
    if (this.puzzle[idx] !== 0) return;

    if (this.memoMode) {
      if (this.board[idx] !== 0) return;
      this.pushUndo();
      const bit = 1 << (d - 1);
      this.memos[idx] ^= bit;
      sound.play('tap');
      this.saveState();
      this.renderBoard();
      this.renderActions();
      return;
    }

    if (this.board[idx] === d) {
      // 同じ数字の再タップで消去
      this.pushUndo();
      this.board[idx] = 0;
      sound.play('tap');
      this.saveState();
      this.renderAll();
      return;
    }

    this.pushUndo();
    this.board[idx] = d;
    this.memos[idx] = 0;
    this.memos = clearPeerMemos(this.memos, idx, d);

    const conflicts = findConflicts(this.board);
    if (conflicts.has(idx)) {
      sound.play('hit');
    } else {
      const doneUnits = getCompletedUnits(this.board, idx);
      if (doneUnits.length > 0 && !isSolved(this.board)) {
        sound.play('coin');
        this.flashCells(doneUnits, 'unit-flash', 550);
      } else {
        sound.play('tap');
      }
    }

    this.renderAll();
    if (isSolved(this.board)) {
      this.handleClear();
    } else {
      this.saveState();
    }
  },

  erase() {
    if (this.cleared || this.selectedIdx < 0) return;
    const idx = this.selectedIdx;
    if (this.puzzle[idx] !== 0) return;
    if (this.board[idx] === 0 && this.memos[idx] === 0) return;

    this.pushUndo();
    if (this.board[idx] !== 0) {
      this.board[idx] = 0;
    } else {
      this.memos[idx] = 0;
    }
    sound.play('tap');
    this.saveState();
    this.renderAll();
  },

  undo() {
    if (this.cleared || this.undoStack.length === 0) return;
    const prev = this.undoStack.pop();
    this.board = prev.board;
    this.memos = prev.memos;
    sound.play('tap');
    this.saveState();
    this.renderAll();
  },

  giveHint() {
    if (this.cleared) return;
    const target = pickHintCell(this.puzzle, this.board, this.solution, this.selectedIdx);
    if (target < 0) return;

    this.pushUndo();
    const d = this.solution[target];
    this.board[target] = d;
    this.memos[target] = 0;
    this.memos = clearPeerMemos(this.memos, target, d);
    this.selectedIdx = target;
    this.hintsUsed++;

    this.renderAll();
    this.flashCells([target], 'hint-flash', 900);

    if (isSolved(this.board)) {
      this.handleClear();
    } else {
      sound.play('coin');
      this.saveState();
    }
  },

  flashCells(indices, cls, ms) {
    for (const idx of indices) {
      const el = this.cellEls[idx];
      if (!el) continue;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
    }
    const id = setTimeout(() => {
      if (this.destroyed) return;
      for (const idx of indices) {
        this.cellEls[idx]?.classList.remove(cls);
      }
    }, ms);
    this.flashTimers.push(id);
  },

  handleClear() {
    this.cleared = true;
    sound.play('reward');

    const prev = this.stats[this.difficulty] || { clears: 0, bestSec: null };
    const isNewBest = prev.bestSec === null || this.elapsedSec < prev.bestSec;
    this.stats[this.difficulty] = {
      clears: (prev.clears || 0) + 1,
      bestSec: isNewBest ? this.elapsedSec : prev.bestSec,
    };
    storage.set(STATS_KEY, this.stats);

    const totalClears = Object.values(this.stats).reduce((sum, s) => sum + (s?.clears || 0), 0);
    storage.setHighScore('sudoku', totalClears);
    this.saveState();

    const q = (sel) => this.container.querySelector(sel);
    q('#sk-clear-time').textContent = formatTime(this.elapsedSec);
    q('#sk-clear-diff').textContent = getDiffMeta(this.difficulty).label;
    q('#sk-clear-hints').textContent = `ヒント ${this.hintsUsed}`;
    q('#sk-new-best').classList.toggle('hidden', !isNewBest);
    this.clearModalOpen = true;
    this.clearModal.classList.remove('hidden');
  },

  openDiffModal() {
    this.diffListEl.innerHTML = '';
    for (const d of DIFFICULTIES) {
      const st = this.stats[d.id] || { clears: 0, bestSec: null };
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sk-diff-option' + (d.id === this.difficulty ? ' current' : '');
      const stars = '★'.repeat(d.stars) + '☆'.repeat(4 - d.stars);
      const bestText = st.bestSec !== null ? formatTime(st.bestSec) : '--:--';
      btn.innerHTML = `
        <div class="sk-diff-opt-left">
          <span class="sk-diff-opt-name">${d.label}</span>
          <span class="sk-diff-opt-stars">${stars}</span>
        </div>
        <div class="sk-diff-opt-best">${st.clears}回<br>${bestText}</div>
      `;
      btn.addEventListener('click', () => {
        sound.play('tap');
        this.closeDiffModal();
        this.startNewGame(d.id);
      });
      this.diffListEl.appendChild(btn);
    }
    this.diffModalOpen = true;
    this.diffModal.classList.remove('hidden');
  },

  closeDiffModal() {
    this.diffModalOpen = false;
    this.diffModal.classList.add('hidden');
  },

  closeClearModal() {
    this.clearModalOpen = false;
    this.clearModal.classList.add('hidden');
  },

  renderAll() {
    this.diffLabelEl.textContent = getDiffMeta(this.difficulty).label;
    this.timerEl.textContent = formatTime(this.elapsedSec);
    this.renderBoard();
    this.renderActions();
    this.renderKeypad();
  },

  renderBoard() {
    const conflicts = findConflicts(this.board);
    const sel = this.selectedIdx;
    const selVal = sel >= 0 ? this.board[sel] : 0;
    const peerSet = sel >= 0 ? new Set(PEERS[sel]) : null;

    for (let i = 0; i < 81; i++) {
      const el = this.cellEls[i];
      const v = this.board[i];
      const isGiven = this.puzzle[i] !== 0;

      el.classList.toggle('given', isGiven);
      el.classList.toggle('selected', i === sel);
      el.classList.toggle('peer', i !== sel && !!(peerSet && peerSet.has(i)));
      el.classList.toggle('same-num', i !== sel && selVal > 0 && v === selVal);
      el.classList.toggle('conflict', conflicts.has(i));

      if (v > 0) {
        if (el.dataset.val !== String(v) || el.dataset.memo !== '0') {
          el.textContent = String(v);
          el.dataset.val = String(v);
          el.dataset.memo = '0';
        }
      } else {
        const mask = this.memos[i] || 0;
        const memoKey = `${mask}:${selVal}`;
        if (mask === 0) {
          if (el.dataset.val !== '0' || el.dataset.memo !== '0') {
            el.textContent = '';
            el.dataset.val = '0';
            el.dataset.memo = '0';
          }
        } else if (el.dataset.memo !== memoKey) {
          let html = '<span class="sk-memos">';
          for (let d = 1; d <= 9; d++) {
            const on = (mask & (1 << (d - 1))) !== 0;
            const match = on && selVal === d;
            html += `<span class="sk-memo-d${match ? ' match' : ''}">${on ? d : ''}</span>`;
          }
          html += '</span>';
          el.innerHTML = html;
          el.dataset.val = '0';
          el.dataset.memo = memoKey;
        }
      }
    }
  },

  renderActions() {
    this.undoBtn.disabled = this.undoStack.length === 0 || this.cleared;
    const canErase =
      !this.cleared &&
      this.selectedIdx >= 0 &&
      this.puzzle[this.selectedIdx] === 0 &&
      (this.board[this.selectedIdx] !== 0 || this.memos[this.selectedIdx] !== 0);
    this.eraseBtn.disabled = !canErase;
    this.memoBtn.classList.toggle('active', this.memoMode);
    this.memoBtn.setAttribute('aria-pressed', String(this.memoMode));
    this.memoBadge.textContent = this.memoMode ? 'ON' : 'OFF';
    this.hintBtn.disabled = this.cleared;
  },

  renderKeypad() {
    const counts = countDigits(this.board);
    const conflicts = findConflicts(this.board);
    const badDigits = new Set();
    for (const idx of conflicts) {
      if (this.board[idx] > 0) badDigits.add(this.board[idx]);
    }
    for (let d = 1; d <= 9; d++) {
      const btn = this.keyEls[d - 1];
      const rem = Math.max(0, 9 - counts[d]);
      const remEl = btn.querySelector('.sk-key-rem');
      if (remEl) remEl.textContent = rem > 0 ? String(rem) : '';
      btn.classList.toggle('done', counts[d] >= 9 && !badDigits.has(d));
      btn.classList.toggle('memo-mode', this.memoMode);
    }
  },

  destroy() {
    this.destroyed = true;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    for (const id of this.flashTimers) clearTimeout(id);
    this.flashTimers = [];
    if (this.onVisibilityChange) {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
      this.onVisibilityChange = null;
    }
    if (this.onPageHide) {
      window.removeEventListener('pagehide', this.onPageHide);
      this.onPageHide = null;
    }
    if (this.onKeyDown) {
      window.removeEventListener('keydown', this.onKeyDown);
      this.onKeyDown = null;
    }
  },
};
