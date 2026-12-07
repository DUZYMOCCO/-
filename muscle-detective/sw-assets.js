// 筋肉探偵 (3D v0.3.0: world_v2 + Manny-25 polished + Inertialization + Foot IK) の Service Worker 用アセット一覧
self.GAME_ASSETS = self.GAME_ASSETS || {};
self.GAME_ASSETS['muscle-detective'] = {
  version: 'v12',
  gameVersion: '0.3.0',
  files: [
    'css/muscle-detective.css',
    'js/index.js',
    'play_v2.html',
    'vendor/GLTFLoader.js',
    'vendor/BufferGeometryUtils.js',
    'js/world_v2/palette.mjs',
    'js/world_v2/horizon_parallax.mjs',
    'js/world_v2/render_profile.mjs',
    'js/world_v2/surface_atlas.mjs',
    'js/scene/office_sunset.mjs',
    'js/scene/town_district.mjs',
    'js/scene/town_nav.mjs',
    'js/combat/wrestle_moves.mjs',
    'js/combat/cinema_camera.mjs',
    'js/combat/locomotion_blender.mjs',
    'js/combat/foot_ik.mjs',
    'js/combat/action_feel.mjs',
    'js/game/core_loop.mjs',
    'js/audio/wrestle_sfx.mjs',
    'assets/models/wrestler_m25_polished.glb',
  ],
};
