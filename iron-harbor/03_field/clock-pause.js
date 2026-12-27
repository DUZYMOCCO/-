// The game clock runs in ordinary driving and realtime captions. The map,
// blocking menus, a lost WebGL context and a hidden document stop it.
// Closing any of them never replays the wall time spent inside.
export const CLOCK_MAX_FRAME=.17;
export const CLOCK_DAY_SECONDS=900;
export const CLOCK_IDLE_SPEED=.055;
export function clockStopped({menu=false,paused=false,lost=false,hidden=false}={}){
 return !!(menu||paused||lost||hidden);
}
// The hour of day is separate from simulation time. It only moves while the
// vehicle is actually travelling or the driver is asking it to move; ordinary
// stops (a held brake, a completed hold, a turn on the spot) keep the current
// hour without stopping simulation timers or the renderer.
export function clockRunning(state={},input={}){
 if(state.evacuationMode==='down')return false;
 if(Math.abs(Number(state.speed)||0)>CLOCK_IDLE_SPEED)return true;
 if(state.hold||input.brake)return false;
 return Math.abs(Number(input.drive)||0)>CLOCK_IDLE_SPEED;
}
export function frameDelta(now,previous,stopped,wasStopped,max=CLOCK_MAX_FRAME){
 const prior=stopped!==wasStopped?0:previous;
 const dt=prior&&now>prior?Math.min((now-prior)/1000,max):0;
 return {dt,previous:now,stopped};
}
