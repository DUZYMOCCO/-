// A short, turn-based infiltration. Only the final room can settle a story action.
const door = (id, label, icon, hint, effect) => Object.freeze({ id, label, icon, hint, effect });
export const GATE_ROOMS = Object.freeze([
  { title: '関の入口', hint: '番兵のいない戸を抜ける。', doors: [
    door('front', '表戸', '⚑', '槍を持った番兵', 'caught'),
    door('store', '納屋の戸', '◇', '荷俵が積まれている', 'next'),
    door('stall', '馬屋の戸', '♧', '行き止まり', 'blocked'),
  ] },
  { title: '見張りの中庭', hint: '鐘で番兵を引きつけてから通る。', doors: [
    door('bell', '鐘楼の戸', '🔔', '開くと呼び鈴が鳴る', 'distract'),
    door('passage', '渡り廊下の戸', '⚑', '番兵が道を塞いでいる', 'guarded'),
  ] },
  { title: '詰所の裏口', hint: '命令書を見つけて、裏門から抜ける。', doors: [
    door('exit', '裏門', '➜', '外へ続いている', 'exit'),
    door('orders', '文箱の小部屋', '▤', '机に巻物が置かれている', 'read'),
    door('quarters', '番所の戸', '⚑', '番兵が休んでいる', 'caught'),
  ] },
].map(room => Object.freeze({ ...room, doors: Object.freeze(room.doors) })));

export function startGatePuzzle(room = 0) {
  return { room, distracted: false, orders: false, cleared: false, outcome: '' };
}

export function openGateDoor(state, id) {
  const choice = GATE_ROOMS[state?.room]?.doors.find(d => d.id === id);
  if (!choice || state.cleared) return state;
  const say = outcome => ({ ...state, outcome });
  switch (choice.effect) {
    case 'caught': return { ...startGatePuzzle(state.room), outcome: '番兵に見つかった。物陰に戻った。' };
    case 'blocked': return say('馬屋に抜け道はない。');
    case 'next': return startGatePuzzle(state.room + 1);
    case 'distract': return { ...state, distracted: true, outcome: '鐘が鳴り、番兵が鐘楼へ向かった。' };
    case 'guarded': return state.distracted ? startGatePuzzle(state.room + 1)
      : { ...startGatePuzzle(state.room), outcome: '番兵に見つかった。物陰に戻った。' };
    case 'read': return { ...state, orders: true, outcome: '命令書を懐に入れた。裏門から抜けよう。' };
    case 'exit': return state.orders ? { ...state, cleared: true, outcome: '関を抜けた。' }
      : say('命令書を探してから出よう。');
    default: return state;
  }
}
