// Private rubble entrance: visual-only route guidance from the existing east
// road entrance to the existing アサセ pin. It adds no collision, route, speed,
// destination, save or terrain rule. Shapes and materials are shared instances
// from the entrance sign and the existing rubble (no new art; final new art is
// left to Astra).
import {SEA_ROUTES} from './sea-routes.js';

const PORTAL=SEA_ROUTES['wreck-sea'].portal;
const STEP=.03370786516854;
const ROAD_END=Object.freeze({x:414,z:-312});
const ENTRY_X=352;
export const laneZ=x=>-315+(x-325)*STEP;

const unit=([x,z])=>{const l=Math.hypot(x,z)||1;return Object.freeze({x:x/l,z:z/l})};
export const MAIN_FORWARD=unit([1,STEP]);
export const BEND_FORWARD=unit([PORTAL.x-ROAD_END.x,PORTAL.z-ROAD_END.z]);
const MAIN_RIGHT=Object.freeze({x:-MAIN_FORWARD.z,z:MAIN_FORWARD.x});
const BEND_RIGHT=Object.freeze({x:-BEND_FORWARD.z,z:BEND_FORWARD.x});

// The same corridor already checked by sea-routes.test.mjs: the east road to
// its existing end, then the clear straight crossing to the existing pin.
export const SAFE_ROUTE=Object.freeze([
  Object.freeze({id:'entrance',x:ENTRY_X,z:laneZ(ENTRY_X)}),
  Object.freeze({id:'road-end',x:ROAD_END.x,z:ROAD_END.z}),
  Object.freeze({id:'asase',x:PORTAL.x,z:PORTAL.z}),
]);
export const GUIDE_ROUTE_METERS=Object.freeze(
  SAFE_ROUTE.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-SAFE_ROUTE[i].x,p.z-SAFE_ROUTE[i].z),0)
);
export const EDGE_HALF_WIDTH=Object.freeze({main:5.9,bend:4.0});
export const MAX_GUIDE_INSTANCES=Object.freeze({stones:18,boards:2,posts:4});
export const EDGE_TINTS=Object.freeze([0xa69b83,0xa79d8c]); // existing stone palette
// One Asase-side threshold only: the two terminal bend curbs at t=.88 and the
// arrival board's route-side end meet on the wet rim of the existing shallow.
// No instance is added. Only those existing terminal elements change
// colour/placement/embed depth. The stone colour comes from the shared rubble
// palette (steel 0x566e70); the board gets a cool reflection tint over the
// same blue-green entrance-board texture. Existing water/wet terrain is left
// untouched and is read through this single terminal line.
export const SHORE_TINTS=Object.freeze({stone:0x566e70,board:0xd3e4e4});
export const SHORE_EDGE=Object.freeze({
  id:'asase-shore-threshold',
  side:-1,
  curbId:'edge-bend-88-outer',
  innerCurbId:'edge-bend-88-inner',
  curbIds:Object.freeze(['edge-bend-88-inner','edge-bend-88-outer']),
  boardId:'arrival-sign',
  curbT:.88,curbOffset:5.0,innerCurbOffset:EDGE_HALF_WIDTH.bend,
  curbScale:Object.freeze([1.08,.76,.96]),curbSink:.095,
  boardT:.93,boardOffset:6.0,boardHalfWidth:.9,
});
export const SOURCE_NAMES=Object.freeze({
  stone:'乾いた塩とコンクリート片',
  board:'東道の案内・アサセ',
  posts:'案内板の古い角材',
});
export const GUIDE_GROUP_NAME='入口〜アサセの視覚案内（既存の縁と小さな目印）';

const mainShoulder=(x,side,offset=EDGE_HALF_WIDTH.main)=>Object.freeze({
  x:x+side*MAIN_RIGHT.x*offset,
  z:laneZ(x)+side*MAIN_RIGHT.z*offset,
});
const bendShoulder=(t,side,offset=EDGE_HALF_WIDTH.bend)=>{
  const x=ROAD_END.x+(PORTAL.x-ROAD_END.x)*t,z=ROAD_END.z+(PORTAL.z-ROAD_END.z)*t;
  return Object.freeze({x:x+side*BEND_RIGHT.x*offset,z:z+side*BEND_RIGHT.z*offset});
};
const marker=(id,side,kind,p,i)=>Object.freeze({
  id,side,kind,x:p.x,z:p.z,
  yaw:+(i*.67).toFixed(4),
  lean:+(-.045+.027*(i%4)).toFixed(4),
  bank:+(-.035+.035*(i%3)).toFixed(4),
  scale:Object.freeze([
    +(kind==='corner'?1.10:kind==='main'?.94+.05*(i%4):.88+.04*(i%3)).toFixed(3),
    +(kind==='corner'?1.05:kind==='main'?.86+.06*(i%3):.80+.05*(i%3)).toFixed(3),
    +(kind==='corner'?.98:kind==='main'?.88+.05*(i%3):.82+.04*(i%3)).toFixed(3),
  ]),
  tint:EDGE_TINTS[i%EDGE_TINTS.length],
});

// Intermittent salt-bleached shoulder stones. Every one is outside the
// vehicle's centre lane and is visual-only (no collider is registered).
const edgeMarkers=[];
let index=0;
for(const x of [354,364,374,384,394,404])
  for(const side of [1,-1])
    edgeMarkers.push(marker(`edge-main-${x}-${side>0?'right':'left'}`,side,'main',mainShoulder(x,side),index++));
// Final left-shoulder stone at the existing road end. Nothing continues past
// this point along the old straight lane, so the edge guides turn with the
// clear crossing instead of leading into the collapsed road exit.
edgeMarkers.push(marker('edge-corner-left',-1,'corner',
  Object.freeze({x:ROAD_END.x-MAIN_RIGHT.x*EDGE_HALF_WIDTH.main,z:ROAD_END.z-MAIN_RIGHT.z*EDGE_HALF_WIDTH.main}),index++));
for(const t of [.5,.88])
  for(const side of [1,-1]){
    // Both Asase-side terminal curbs are the one threshold (below). The t=.5
    // pair keeps its dry salt colours and original offsets.
    if(t===SHORE_EDGE.curbT)continue;
    edgeMarkers.push(marker(`edge-bend-${Math.round(t*100)}-${side>0?'inner':'outer'}`,side,'bend',bendShoulder(t,side),index++));
  }
// Reuse the same two terminal chips, not new stones: flatten/embed them as a
// wet curb line and tint them from the existing rubble palette. The inner one
// keeps its accepted offset; the outer one moves 1m outward to meet the arrival
// board's route-side end. These are the only shore markers.
const shoreCurb=(id,side,offset)=>Object.freeze({
  ...marker(id,side,'bend',bendShoulder(SHORE_EDGE.curbT,side,offset),index++),
  kind:'shore',shore:true,tint:SHORE_TINTS.stone,scale:SHORE_EDGE.curbScale,sink:SHORE_EDGE.curbSink,
});
edgeMarkers.push(
  shoreCurb(SHORE_EDGE.innerCurbId,1,SHORE_EDGE.innerCurbOffset),
  shoreCurb(SHORE_EDGE.curbId,SHORE_EDGE.side,SHORE_EDGE.curbOffset),
);
export const EDGE_MARKERS=Object.freeze(edgeMarkers);

const turnYaw=Math.atan2(-MAIN_FORWARD.x,-MAIN_FORWARD.z);
const arrivalYaw=Math.atan2(-BEND_FORWARD.x,-BEND_FORWARD.z);
// Terminal arrival board: pulled back along the crossing from the pin end
// (t=1.00) to t=.93 on the same outer flank, still within the existing 7m
// Asase pin. Its width and facing are unchanged; its route-side end now meets
// the outer terminal curb on the wet rim.
const arrivalPoint=bendShoulder(SHORE_EDGE.boardT,SHORE_EDGE.side,SHORE_EDGE.boardOffset);
const sign=(id,role,name,x,z,yaw,scale,tint=0xffffff)=>Object.freeze({
  id,role,name,x,z,yaw:Math.round(yaw*1e6)/1e6,scale,tint,shore:id===SHORE_EDGE.boardId,
});
const turnAnchor=mainShoulder(410.5,1,EDGE_HALF_WIDTH.main);
const SMALL_SIGNS_BASE=[
  sign('turn-sign','turn','曲がり角の小さなアサセ案内',turnAnchor.x,turnAnchor.z,turnYaw,.56),
  sign('arrival-sign','arrival','アサセ浅瀬の小さな到着案内',arrivalPoint.x,arrivalPoint.z,arrivalYaw,.50,SHORE_TINTS.board),
];
// Board and post share the existing entrance-sign geometry. Posts sit at the
// same ±1.44 local-X stations as the original sign, scaled with the board.
const localPost=1.44;
export const SMALL_SIGNS=Object.freeze(SMALL_SIGNS_BASE.map(s=>Object.freeze({
  ...s,
  posts:Object.freeze([-1,1].map(k=>Object.freeze({
    x:+(s.x+Math.cos(s.yaw)*localPost*s.scale*k).toFixed(4),
    z:+(s.z-Math.sin(s.yaw)*localPost*s.scale*k).toFixed(4),
  }))),
})));
export const SIGN_POSTS=Object.freeze(SMALL_SIGNS.flatMap(s=>s.posts.map((p,i)=>Object.freeze({
  signId:s.id,side:i===0?'a':'b',x:p.x,z:p.z,yaw:s.yaw,scale:s.scale,
}))));
export const SIGN_BOARD_CENTER_Y=2.36; // existing sign height before scaling
export const SIGN_POST_CENTER_Y=1.18;  // existing post centre before scaling
export const EDGE_SINK=.06;

// Small existing landmarks that already frame this route. Their coordinates
// are reference data only; nothing moves or modifies them.
export const EXISTING_LANDMARKS=Object.freeze([
  Object.freeze({id:'entrance-sign',name:'アサセ入口の既存道案内',x:350.8,z:-308.15,side:'right'}),
  Object.freeze({id:'stack-right',name:'積み上がる廃車（アサセ側）',x:402,z:-298.7,side:'right'}),
  Object.freeze({id:'stack-left',name:'積み上がる廃車（帰路側）',x:393,z:-324.85,side:'left'}),
  Object.freeze({id:'giant-remains',name:'古い巨獣の残骨',x:581,z:-306,side:'ahead'}),
]);
export const GUIDE_ROLES=Object.freeze({
  rightTurn:'道の終わりで縁印は右の浅瀬へ曲がる。直進する旧道の縁には続けない。',
  return:'同じ縁印を逆にたどる。行きの右側の廃車の山は、帰りには左の目印になる。',
  shore:'アサセ側の終端では、濡れた縁石と到着板の端が一続きになり、正面からその先の既存の浅瀬と濡れた地表を読む。',
});

function requireSource(source,key){
  if(!source?.geometry||!source?.material)throw new Error(`rubble route guide needs the existing ${key} geometry/material`);
}

// T, heightAt and three existing geometry/material sources are injected so the
// guide owns no geometry or material and can be checked without a DOM/WebGL.
export function buildRubbleRouteGuide(T,{heightAt,stone,board,post}={}){
  if(typeof T?.Group!=='function'||typeof T?.InstancedMesh!=='function'||typeof T?.Object3D!=='function')
    throw new Error('rubble route guide needs THREE');
  if(typeof heightAt!=='function')throw new Error('rubble route guide needs heightAt');
  requireSource(stone,'stone');requireSource(board,'board');requireSource(post,'post');
  const group=new T.Group();group.name=GUIDE_GROUP_NAME;
  const dummy=new T.Object3D(),color=new T.Color();

  const edges=new T.InstancedMesh(stone.geometry,stone.material,EDGE_MARKERS.length);
  edges.name='車道の縁・塩だれ瓦礫（既存瓦礫の再利用）';
  EDGE_MARKERS.forEach((m,i)=>{
    dummy.position.set(m.x,heightAt(m.x,m.z)-(m.sink??EDGE_SINK),m.z);
    dummy.rotation.set(m.lean,m.yaw,m.bank,'YXZ');
    dummy.scale.set(m.scale[0],m.scale[1],m.scale[2]);
    dummy.updateMatrix();edges.setMatrixAt(i,dummy.matrix);
    edges.setColorAt(i,color.setHex(m.tint));
  });
  edges.instanceMatrix.needsUpdate=true;if(edges.instanceColor)edges.instanceColor.needsUpdate=true;
  edges.computeBoundingSphere();edges.computeBoundingBox?.();

  const boards=new T.InstancedMesh(board.geometry,board.material,SMALL_SIGNS.length);
  boards.name='小さな案内板（既存入口板の再利用）';
  SMALL_SIGNS.forEach((s,i)=>{
    dummy.position.set(s.x,heightAt(s.x,s.z)+SIGN_BOARD_CENTER_Y*s.scale,s.z);
    dummy.rotation.set(0,s.yaw,0,'XYZ');dummy.scale.set(s.scale,s.scale,1);
    dummy.updateMatrix();boards.setMatrixAt(i,dummy.matrix);
    boards.setColorAt(i,color.setHex(s.tint));
  });
  boards.instanceMatrix.needsUpdate=true;if(boards.instanceColor)boards.instanceColor.needsUpdate=true;boards.computeBoundingSphere();

  const posts=new T.InstancedMesh(post.geometry,post.material,SIGN_POSTS.length);
  posts.name='小さな案内板の柱（既存角材の再利用）';
  SIGN_POSTS.forEach((p,i)=>{
    dummy.position.set(p.x,heightAt(p.x,p.z)+SIGN_POST_CENTER_Y*p.scale,p.z);
    dummy.rotation.set(0,p.yaw,0,'XYZ');dummy.scale.set(1,p.scale,1);
    dummy.updateMatrix();posts.setMatrixAt(i,dummy.matrix);
  });
  posts.instanceMatrix.needsUpdate=true;posts.computeBoundingSphere();

  group.add(edges,boards,posts);
  const own=[edges,boards,posts];
  const stats=Object.freeze({
    routeMeters:GUIDE_ROUTE_METERS,
    markers:EDGE_MARKERS.length,signs:SMALL_SIGNS.length,posts:SIGN_POSTS.length,
    totalInstances:EDGE_MARKERS.length+SMALL_SIGNS.length+SIGN_POSTS.length,
    shoreThresholds:1,
    shoreCurbs:EDGE_MARKERS.filter(m=>m.kind==='shore').length,
    shoreBoards:SMALL_SIGNS.filter(s=>s.shore).length,
    addedDraws:own.length,collidersAdded:0,newArt:false,sharedGeometry:true,sharedMaterial:true,
  });
  return {
    group,stats,edges,boards,posts,
    dispose(){
      group.removeFromParent();
      for(const mesh of own)mesh.dispose?.();
      group.clear();
    },
  };
}
