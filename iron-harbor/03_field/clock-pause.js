// The game clock runs in ordinary driving and realtime captions. The map,
// blocking menus, a lost WebGL context and a hidden document stop it.
// Closing any of them never replays the wall time spent inside.
export const CLOCK_MAX_FRAME=.17;
export function clockStopped({menu=false,paused=false,lost=false,hidden=false}={}){
 return !!(menu||paused||lost||hidden);
}
export function frameDelta(now,previous,stopped,wasStopped,max=CLOCK_MAX_FRAME){
 const prior=stopped!==wasStopped?0:previous;
 const dt=prior&&now>prior?Math.min((now-prior)/1000,max):0;
 return {dt,previous:now,stopped};
}
