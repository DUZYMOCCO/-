import { GATE_ROOMS, startGatePuzzle, openGateDoor } from './gate-puzzle.js?v=1';

export function showGatePuzzle(host, onClear) {
  let state = startGatePuzzle();
  const panel = document.createElement('section');
  panel.className = 'ob-gate';
  panel.innerHTML = `
    <div class="ob-gate-top"><h3 class="ob-gate-room" tabindex="-1"></h3><span class="ob-gate-count"></span></div>
    <p class="ob-gate-hint"></p>
    <div class="ob-gate-doors"></div>
    <p class="ob-gate-feedback" role="status" aria-atomic="true"></p>`;
  host.replaceChildren(panel);
  const title = panel.querySelector('.ob-gate-room');
  const doors = panel.querySelector('.ob-gate-doors');
  const feedback = panel.querySelector('.ob-gate-feedback');
  const draw = (focusId) => {
    const room = GATE_ROOMS[state.room];
    title.textContent = room.title;
    panel.querySelector('.ob-gate-count').textContent = `${state.room + 1} / ${GATE_ROOMS.length}`;
    panel.querySelector('.ob-gate-hint').textContent = room.hint;
    doors.replaceChildren();
    for (const door of room.doors) {
      const button = document.createElement('button');
      const isOpened = (door.id === 'bell' && state.distracted) || (door.id === 'orders' && state.orders);
      const isGuarded = door.icon === '⚑' && !(door.id === 'passage' && state.distracted);
      button.type = 'button';
      button.className = 'ob-gate-door';
      button.dataset.gateDoor = door.id;
      button.classList.toggle('opened', isOpened);
      button.classList.toggle('guarded', isGuarded);
      const add = (cls, text) => {
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = text;
        button.appendChild(span);
      };
      add('ob-gate-icon', isOpened ? '✓' : (door.id === 'passage' && state.distracted) ? '➜' : door.icon);
      button.firstElementChild.setAttribute('aria-hidden', 'true');
      add('ob-gate-label', door.label);
      add('ob-gate-detail', isOpened ? '開放済み' : door.id === 'passage' && state.distracted ? '番兵が離れた' : door.hint);
      button.addEventListener('click', () => {
        if (state.cleared) return;
        const previous = state;
        state = openGateDoor(state, door.id);
        if (state.cleared) {
          doors.querySelectorAll('button').forEach(b => { b.disabled = true; });
          feedback.textContent = state.outcome;
          onClear();
        } else draw(previous.room === state.room ? door.id : null);
      });
      doors.appendChild(button);
    }
    feedback.textContent = state.outcome || '戸をひとつ選ぶ。';
    const focused = Array.from(doors.children).find(b => b.dataset.gateDoor === focusId);
    (focused || title).focus({ preventScroll: true });
  };
  draw(null);
}
