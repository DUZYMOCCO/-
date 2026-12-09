/* Stylized street and vehicle finish. Meshes, collision, lights and draw batches are unchanged. */
export const CITY_STREET_DETAIL = Object.freeze({"label": "street-detail", "paint": 0.36, "dust": 0.17, "grain": 0.06, "glass": 0.25, "north": 1.65, "south": 1.95, "rocker": 0.1, "lens": 0.34, "facade": {"columns": 3, "height": 1.72, "width": 0.95, "jamb": 0.12, "tint": 0.3, "trim": "cream"}});
export function applyVehicleFinish(scene, pack, uniforms, cfg=CITY_STREET_DETAIL) {
  if (!cfg) return;
  const seen = new Set();
  scene.traverse(obj => {
    let isPaint = obj.geometry === pack.paintGeo;
    let isGlass = obj.geometry === pack.glassGeo;
    const isLens = obj.geometry === pack.lightsGeo && cfg.lens;
    if (isLens && obj.material && !seen.has(obj.material)) {
      const m=obj.material, prior=m.onBeforeCompile, key=m.customProgramCacheKey();
      seen.add(m);
      m.onBeforeCompile=(prog, renderer)=>{
        prior.call(m,prog,renderer);
        prog.vertexShader=prog.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 ngLensPoint;')
          .replace('#include <begin_vertex>','#include <begin_vertex>\nngLensPoint=position;');
        prog.fragmentShader=prog.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 ngLensPoint;')
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' +
           'float ngLensRib = smoothstep(0.13,0.64,abs(fract(ngLensPoint.y*43.0)-0.5)*2.0);\n' +
           'float ngAA = 1.0 - smoothstep(0.12,0.36,fwidth(ngLensPoint.y*43.0));\n' +
           'gl_FragColor.rgb *= 1.0 - ngLensRib * ngAA * '+ cfg.lens.toFixed(4) +' * 0.55;');
      };
      m.customProgramCacheKey=()=>key+'|lens:'+cfg.lens;
      m.needsUpdate=true;
    }

    if (!isPaint && !isGlass) return;
    const mat = obj.material;
    if (!mat || seen.has(mat)) return;
    seen.add(mat);
    const prev = mat.onBeforeCompile;
    const cache = mat.customProgramCacheKey.bind(mat);
    const key = cache();
    if (isPaint) mat.roughness = cfg.paint;
    mat.onBeforeCompile = (s, renderer) => {
      prev.call(mat,s,renderer);
      s.uniforms.ngNight = uniforms.uNight;
      s.uniforms.ngSky = uniforms.uShadowTint;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 ngLocal;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nngLocal = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 ngLocal;\nuniform float ngNight;\nuniform vec3 ngSky;\nfloat ngHash(vec3 p){return fract(sin(dot(p,vec3(12.989,78.233,38.547)))*43758.5453);}\nfloat ngNoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(mix(ngHash(i),ngHash(i+vec3(1,0,0)),f.x),mix(ngHash(i+vec3(0,1,0)),ngHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(ngHash(i+vec3(0,0,1)),ngHash(i+vec3(1,0,1)),f.x),mix(ngHash(i+vec3(0,1,1)),ngHash(i+vec3(1,1,1)),f.x),f.y),f.z);}\n');
      if (isPaint){
        s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n' +
          'float ngPatch = ngNoise(ngLocal * vec3(4.3,9.1,6.7));\n' +
          'float ngLow = 1.0-smoothstep(0.24,0.79,ngLocal.y + 0.12*ngPatch);\n' +
          'diffuseColor.rgb *= 1.0 + (ngPatch-0.5)*'+(cfg.grain*1.8).toFixed(4)+';\n' +
          'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.145,0.093,0.061), ngLow*'+cfg.dust.toFixed(4)+'*(0.48+0.52*ngPatch));\n' +
          'float ngRocker = smoothstep(0.21,0.33,ngLocal.y)*(1.0-smoothstep(0.40,0.58,ngLocal.y));\n' +
          'diffuseColor.rgb *= 1.0 - ngRocker * '+(cfg.rocker||0).toFixed(4)+';\n' +
          'roughnessFactor = clamp(roughnessFactor + 0.16*ngLow + (ngPatch-.5)*0.085,0.18,0.66);');
      }
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' +
        'vec3 ngRay = reflect(-normalize(cameraPosition - vV2WPos),normalize(vV2WNrm));\n' +
        'float ngBand = smoothstep(-0.18,0.25,ngRay.y)*(1.0-0.35*smoothstep(0.47,0.91,ngRay.y));\n' +
        'float ngF = pow(1.0-clamp(dot(normalize(cameraPosition-vV2WPos),normalize(vV2WNrm)),0.0,1.0),2.1);\n' +
        'gl_FragColor.rgb += mix(vec3(0.21,0.29,0.39), max(vec3(0.06),ngSky)*0.48, clamp(ngNight,0.0,1.0))*ngBand*(0.38+0.62*ngF)*' + (isGlass ? cfg.glass : cfg.glass*0.52).toFixed(4)+';');
    };
    mat.customProgramCacheKey = () => key+'|night-material-v1|'+(isPaint?'paint':'glass')+'|'+JSON.stringify(cfg);
    mat.needsUpdate = true;
  });
}
