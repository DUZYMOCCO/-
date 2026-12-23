// Preview entry for the isolated 3D tide-walk prototype (非公開・本編未接続).
// The 3D HTML page and node tests import this module; startup, the service
// worker, saved game modules and the published build never do.
import {createTidewalkScene, SCENE_GRID, terrainColorAt} from './tidewalk-3d-scene.js';

export * from './tidewalk-preview.js';
export {createTidewalkScene, SCENE_GRID, terrainColorAt};
