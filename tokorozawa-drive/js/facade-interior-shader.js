/**
 * 所沢ドライブシミュレータ 3D — 全域5km圏 疑似室内シェーダー（facade-interior-mapping）
 * 既存建物（mihara-town 2,225棟・総合病院・外周暫定住宅1,100棟）の壁マテリアルへ
 * onBeforeCompile で注入し、追加ドローコール 0 / 追加三角形 0 / 追加テクスチャ 0 で
 * 全窓に視差つきの奥行き・カーテン・家具・黒板・陳列棚・昼夜の生活灯りを描画する。
 *
 * 進入可能な施設（コンビニ・セブン・オハナ704・北高校・湯楽の里内等）には一切適用しない。
 * DOM / WebGL コンテキスト非依存で単体テスト可能。
 */

export const FACADE_ARCHETYPES = {
  residential: 0,
  apartment: 1,
  commercial: 2,
  school: 3,
  gym: 4,
  hospital: 5,
};

export const FACADE_TIME_PRESETS = {
  morning: { light: 0.24, sky: '#f2cfa8' },
  noon: { light: 0.08, sky: '#88bfe9' },
  evening: { light: 0.74, sky: '#d4906c' },
  night: { light: 1.0, sky: '#182844' },
};

export function createFacadeInteriorUniforms(THREE, enabled = true) {
  return {
    uInteriorLight: { value: FACADE_TIME_PRESETS.evening.light },
    uInteriorEnabled: { value: enabled ? 1.0 : 0.0 },
    uSkyTint: { value: new THREE.Color(FACADE_TIME_PRESETS.evening.sky) },
  };
}

export function setFacadeInteriorTime(uniforms, presetId) {
  if (!uniforms) return;
  const p = FACADE_TIME_PRESETS[presetId] || FACADE_TIME_PRESETS.evening;
  uniforms.uInteriorLight.value = p.light;
  if (uniforms.uSkyTint?.value?.set) uniforms.uSkyTint.value.set(p.sky);
}

const VERT_PARS = `
#ifdef SHOP_PANE
attribute vec4 paneOrigin;
varying vec4 vPaneOrigin;
#endif
varying vec3 vFiWorldPos;
varying vec3 vFiWorldNor;
`;

const VERT_MAIN = `
#ifdef SHOP_PANE
vPaneOrigin = paneOrigin;
#endif
vec4 fiWp = vec4( transformed, 1.0 );
vec3 fiWn = objectNormal;
#ifdef USE_INSTANCING
  fiWp = instanceMatrix * fiWp;
  fiWn = mat3( instanceMatrix ) * fiWn;
#endif
vFiWorldPos = ( modelMatrix * fiWp ).xyz;
vFiWorldNor = normalize( mat3( modelMatrix ) * fiWn );
`;

const FRAG_PARS = `
#ifdef SHOP_PANE
varying vec4 vPaneOrigin;
#endif
uniform float uInteriorLight;
uniform float uInteriorEnabled;
uniform vec3 uSkyTint;
varying vec3 vFiWorldPos;
varying vec3 vFiWorldNor;

float fiHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float fiBox(vec2 p, vec2 a, vec2 b) {
  vec2 aa = vec2(0.012);
  vec2 m = smoothstep(a - aa, a + aa, p) * (1.0 - smoothstep(b - aa, b + aa, p));
  return m.x * m.y;
}

bool fiPaneRect(vec2 uvt, int arch, out vec2 paneUV, out float paneId) {
  float px = uvt.x * 512.0;
  float py = (1.0 - uvt.y) * 512.0;
  vec4 r = vec4(-1.0);
  paneId = 0.0;

  if (arch == 0) {
    // residentialWindowsTex (512x512): exact inner glass right up to sash stroke (zero legacy emissive ring leak!)
    if (py >= 78.5 && py <= 149.5) {
      if (px >= 46.5 && px <= 137.5) { r = vec4(46.5, 78.5, 137.5, 149.5); paneId = 1.0; }
      else if (px >= 212.5 && px <= 285.5 && py >= 84.5 && py <= 145.5) { r = vec4(212.5, 84.5, 285.5, 145.5); paneId = 2.0; }
      else if (px >= 374.5 && px <= 465.5) { r = vec4(374.5, 78.5, 465.5, 149.5); paneId = 3.0; }
    } else if (py >= 298.5 && py <= 377.5) {
      if (px >= 46.5 && px <= 141.5) { r = vec4(46.5, 298.5, 141.5, 377.5); paneId = 4.0; }
      else if (px >= 210.5 && px <= 303.5) { r = vec4(210.5, 298.5, 303.5, 377.5); paneId = 5.0; }
      else if (px >= 374.5 && px <= 445.5 && py >= 304.5 && py <= 371.5) { r = vec4(374.5, 304.5, 445.5, 371.5); paneId = 6.0; }
    }
  } else if (arch == 1 || arch == 2) {
    // buildingWindowsTex (512x512): 6x6 grid (x = 16 + c*82, w = 54; y = r*84 + 14, h = 46)
    float cf = floor((px - 16.0) / 82.0);
    float rf = floor(py / 84.0);
    if (cf >= 0.0 && cf <= 5.0 && rf >= 0.0 && rf <= 5.0) {
      float x0 = 16.0 + cf * 82.0 + 0.5;
      float y0 = rf * 84.0 + 14.0 + 0.5;
      float x1 = x0 + 53.0;
      float y1 = y0 + 45.0;
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) {
        r = vec4(x0, y0, x1, y1);
        paneId = rf * 6.0 + cf + 1.0;
      }
    }
  } else if (arch == 3) {
    // schoolWindowsTex (512x512): 3x6 classrooms (fh = 160, x = 12+c*83 w=70, y = f*160+38 h=76)
    float cf = floor((px - 12.0) / 83.0);
    float rf = floor(py / 160.0);
    if (cf >= 0.0 && cf <= 5.0 && rf >= 0.0 && rf <= 2.0) {
      float x0 = 12.0 + cf * 83.0 + 0.5;
      float y0 = rf * 160.0 + 38.0 + 0.5;
      float x1 = x0 + 69.0;
      float y1 = y0 + 75.0;
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) {
        r = vec4(x0, y0, x1, y1);
        paneId = rf * 6.0 + cf + 1.0;
      }
    }
  } else if (arch == 4) {
    // gymWindowsTex (256x256 -> scale *0.5): 4 clerestory windows (x = 8+c*62 w=50, y = 40 h=48)
    float gx = px * 0.5;
    float gy = py * 0.5;
    if (gy >= 40.5 && gy <= 87.5) {
      float cf = floor((gx - 8.0) / 62.0);
      if (cf >= 0.0 && cf <= 3.0) {
        float x0 = 8.0 + cf * 62.0 + 0.5;
        float x1 = x0 + 49.0;
        if (gx >= x0 && gx <= x1) {
          r = vec4(x0 * 2.0, 81.0, x1 * 2.0, 175.0);
          paneId = cf + 1.0;
        }
      }
    }
  } else if (arch == 5) {
    // hospitalFacadeTex (512x512): 8x8 wards (fh = 60.75, x = 6+c*63 w=54, y = f*60.75+24 h=30.75)
    float cf = floor((px - 6.0) / 63.0);
    float rf = floor(py / 60.75);
    if (cf >= 0.0 && cf <= 7.0 && rf >= 0.0 && rf <= 7.0) {
      float x0 = 6.0 + cf * 63.0 + 0.5;
      float y0 = rf * 60.75 + 24.0 + 0.5;
      float x1 = x0 + 53.0;
      float y1 = y0 + 29.75;
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) {
        r = vec4(x0, y0, x1, y1);
        paneId = rf * 8.0 + cf + 1.0;
      }
    }
  }

  if (r.x < 0.0) {
    paneUV = vec2(0.0);
    return false;
  }
  paneUV = vec2(
    (px - r.x) / max(1.0, r.z - r.x),
    (r.w - py) / max(1.0, r.w - r.y)
  );
  return true;
}

void fiEvalWindow(vec2 paneUV, float paneId, int arch, out vec3 outLin, out float outEmit) {
  vec3 flatN = vec3(vFiWorldNor.x, 0.0, vFiWorldNor.z);
  float nLen = length(flatN);
  vec3 N = nLen > 0.001 ? flatN / nLen : vec3(0.0, 0.0, 1.0);
  vec3 roomIn = -N;
  vec3 roomRight = normalize(cross(roomIn, vec3(0.0, 1.0, 0.0)));
  vec3 toFrag = vFiWorldPos - cameraPosition;
  float dist = length(toFrag);
  vec3 viewDir = dist > 0.001 ? toFrag / dist : roomIn;
  vec3 d = vec3(dot(viewDir, roomRight), viewDir.y, dot(viewDir, roomIn));

  // Deterministic per-room hash combining world position and texture pane index
  #ifdef SHOP_PANE
  vec3 cellKey = floor(vPaneOrigin.xyz * 2.0);
  #else
  vec3 cellKey = floor(vFiWorldPos / vec3(3.8, 3.0, 3.8) + N * 0.15) + vec3(paneId * 1.73, paneId * 0.41, float(arch) * 3.1);
  #endif
  float h1 = fiHash(cellKey);
  float h2 = fiHash(cellKey + 17.3);
  float h3 = fiHash(cellKey + 41.7);
  float h4 = fiHash(cellKey + 73.1);

  // Per-archetype room depth and night-time occupancy ratio
  float depthRatio = arch == 0 ? 1.55 : (arch == 1 ? 1.65 : (arch == 2 ? 1.95 : (arch == 3 ? 2.15 : (arch == 4 ? 2.5 : 1.75))));
  float litChance = arch == 0 ? 0.43 : (arch == 1 ? 0.46 : (arch == 2 ? 0.56 : (arch == 3 ? 0.22 : (arch == 4 ? 0.26 : 0.58))));
  #ifdef SHOP_PANE
  depthRatio = 1.12;
  litChance = 0.86;
  #endif
  float isLit = step(1.0 - litChance, h1);

  // 3 authentic Japanese indoor lighting temperatures (warm amber / warm-white LED / cool TV or office fluorescent)
  vec3 lampTint;
  if (arch == 3 || arch == 5) {
    lampTint = mix(vec3(0.95, 0.98, 1.0), vec3(1.0, 0.94, 0.84), step(0.45, h2));
  } else if (arch == 2) {
    lampTint = h2 < 0.42 ? vec3(1.0, 0.86, 0.62) : (h2 < 0.78 ? vec3(0.98, 0.95, 0.88) : vec3(0.84, 0.94, 1.0));
  } else {
    lampTint = h2 < 0.56 ? vec3(1.0, 0.79, 0.47) : (h2 < 0.86 ? vec3(1.0, 0.91, 0.75) : vec3(0.76, 0.89, 1.0));
  }

  // Fallback color for far distances / extreme grazing angles
  float dayAmt = 1.0 - smoothstep(0.15, 0.75, uInteriorLight);
  vec3 darkRoom = mix(vec3(0.06, 0.085, 0.125), vec3(0.22, 0.30, 0.38), dayAmt);
  vec3 litRoom = lampTint * mix(0.68, 0.96, h3);
  vec3 col = mix(darkRoom, litRoom, isLit * uInteriorLight);

  if (d.z > 0.04 && dist < 145.0) {
    vec2 halfR = vec2(0.62, 0.58);
    vec3 entry = vec3(paneUV - 0.5, 0.0);
    vec2 edge = mix(-halfR, halfR, step(vec2(0.0), d.xy));
    vec2 tXY = abs((edge - entry.xy) / max(abs(d.xy), vec2(0.0005)));
    float tBack = depthRatio / d.z;
    float tHit = min(tBack, min(tXY.x, tXY.y));
    vec3 hit = entry + tHit * d;
    float z = clamp(hit.z / depthRatio, 0.0, 1.0);

    vec3 innerCol = vec3(0.0);
    float wallAO = 1.0 - 0.34 * z;
    float lampGlow = 0.0;

    if (tBack <= tXY.x && tBack <= tXY.y) {
      // Back wall with archetype-specific living/functional storytelling
      vec2 bp = hit.xy / (2.0 * halfR) + 0.5;
      float cornerAO = smoothstep(0.0, 0.16, bp.x) * smoothstep(0.0, 0.16, 1.0 - bp.x)
                     * smoothstep(0.0, 0.16, bp.y) * smoothstep(0.0, 0.18, 1.0 - bp.y);
      wallAO *= mix(0.62, 1.0, cornerAO);

      if (arch == 0 || arch == 1) {
        // Residential / apartment: warm plaster or sage accent wall + shelf/TV/art + doorway
        vec3 baseWall = h3 < 0.5 ? vec3(0.84, 0.79, 0.71) : (h3 < 0.8 ? vec3(0.79, 0.81, 0.77) : vec3(0.87, 0.82, 0.75));
        innerCol = baseWall * (0.76 + 0.24 * bp.y);
        // Wainscot / baseboard trim
        innerCol = mix(innerCol, vec3(0.42, 0.30, 0.20), 1.0 - smoothstep(0.0, 0.08, bp.y));
        if (h4 < 0.48) {
          // Wooden bookshelf with colorful book spines
          float sh = fiBox(bp, vec2(0.10, 0.08), vec2(0.42, 0.72));
          float rowL = smoothstep(0.12, 0.18, fract(bp.y * 5.2));
          vec3 bookCol = mix(vec3(0.55, 0.28, 0.20), vec3(0.24, 0.40, 0.52), step(0.5, fract(bp.x * 13.0 + bp.y * 7.0)));
          vec3 shelfFill = mix(vec3(0.20, 0.13, 0.08), mix(vec3(0.32, 0.22, 0.14), bookCol, 0.55), rowL);
          innerCol = mix(innerCol, shelfFill, sh);
          // Framed painting on opposite side
          float fr = fiBox(bp, vec2(0.56, 0.46), vec2(0.84, 0.76));
          float art = fiBox(bp, vec2(0.60, 0.50), vec2(0.80, 0.72));
          innerCol = mix(innerCol, vec3(0.26, 0.19, 0.13), fr);
          innerCol = mix(innerCol, mix(vec3(0.44, 0.56, 0.50), vec3(0.82, 0.68, 0.48), bp.y), art);
        } else {
          // Low TV stand + occasional glowing TV + hallway door
          float door = fiBox(bp, vec2(0.66, 0.02), vec2(0.90, 0.80));
          innerCol = mix(innerCol, vec3(0.40, 0.29, 0.20), door);
          float tvCab = fiBox(bp, vec2(0.12, 0.04), vec2(0.54, 0.26));
          float tvScr = fiBox(bp, vec2(0.18, 0.28), vec2(0.48, 0.52));
          innerCol = mix(innerCol, vec3(0.28, 0.20, 0.13), tvCab);
          vec3 tvCol = vec3(0.08, 0.10, 0.14);
          if (h2 > 0.76 && isLit > 0.5 && uInteriorLight > 0.4) {
            tvCol = vec3(0.62, 0.82, 1.0);
            lampGlow = max(lampGlow, tvScr * 0.6);
          }
          innerCol = mix(innerCol, tvCol, tvScr);
        }
      } else if (arch == 2) {
        // Commercial storefront: display shelves, warm counter & noren, partition column
        vec3 shopWall = mix(vec3(0.82, 0.78, 0.71), vec3(0.76, 0.80, 0.83), step(0.55, h3));
        innerCol = shopWall;
        float shelf = fiBox(bp, vec2(0.08, 0.16), vec2(0.52, 0.76));
        float rowL = smoothstep(0.10, 0.16, fract(bp.y * 6.0));
        vec3 goods = mix(vec3(0.78, 0.46, 0.24), vec3(0.32, 0.56, 0.66), step(0.45, fract(bp.x * 11.0 + h4 * 3.0)));
        innerCol = mix(innerCol, mix(vec3(0.24, 0.19, 0.14), goods, rowL), shelf);
        float counter = fiBox(bp, vec2(0.48, 0.02), vec2(0.92, 0.34));
        float noren = fiBox(bp, vec2(0.56, 0.62), vec2(0.90, 0.80));
        innerCol = mix(innerCol, vec3(0.44, 0.32, 0.21), counter);
        innerCol = mix(innerCol, h3 > 0.5 ? vec3(0.70, 0.26, 0.20) : vec3(0.20, 0.34, 0.50), noren);
        float pillar = fiBox(bp, vec2(0.52, 0.0), vec2(0.57, 1.0));
        innerCol = mix(innerCol, vec3(0.50, 0.47, 0.43), pillar);
      } else if (arch == 3) {
        // School classroom: cream walls, green blackboard, wooden chalk rail, notice board
        innerCol = vec3(0.86, 0.83, 0.75);
        innerCol = mix(innerCol, vec3(0.58, 0.44, 0.30), 1.0 - smoothstep(0.0, 0.14, bp.y));
        float bb = fiBox(bp, vec2(0.12, 0.30), vec2(0.78, 0.76));
        float bbEdge = fiBox(bp, vec2(0.10, 0.27), vec2(0.80, 0.78));
        innerCol = mix(innerCol, vec3(0.44, 0.30, 0.17), bbEdge);
        innerCol = mix(innerCol, vec3(0.14, 0.29, 0.22), bb);
        float board = fiBox(bp, vec2(0.83, 0.36), vec2(0.95, 0.72));
        innerCol = mix(innerCol, vec3(0.74, 0.60, 0.40), board);
      } else if (arch == 4) {
        // Gymnasium: timber wall slats + warm high-ceiling depth
        float slats = 0.90 + 0.10 * sin(bp.x * 38.0);
        innerCol = vec3(0.66, 0.54, 0.40) * slats * (0.78 + 0.22 * bp.y);
      } else {
        // Hospital ward: calm bright plaster + pastel privacy curtain
        innerCol = vec3(0.88, 0.90, 0.89);
        float curtain = fiBox(bp, vec2(0.05, 0.12), vec2(0.46, 0.86));
        innerCol = mix(innerCol, vec3(0.68, 0.82, 0.78) * (0.90 + 0.10 * sin(bp.x * 46.0)), curtain);
        float chart = fiBox(bp, vec2(0.58, 0.42), vec2(0.86, 0.72));
        innerCol = mix(innerCol, vec3(0.76, 0.84, 0.88), chart);
      }
    } else if (tXY.y <= tXY.x) {
      if (d.y < 0.0) {
        // Floor: tatami green weave in some residential rooms, warm wood planks otherwise
        if (arch == 0 && h3 > 0.66) {
          float matGrid = 0.88 + 0.12 * smoothstep(0.03, 0.08, min(abs(fract(hit.x * 2.2) - 0.5), abs(fract(z * 2.0) - 0.5)));
          innerCol = vec3(0.56, 0.60, 0.36) * matGrid;
        } else if (arch == 2 || arch == 5) {
          float tile = 0.92 + 0.08 * step(0.5, fract(hit.x * 3.0)) * step(0.5, fract(z * 3.0));
          innerCol = vec3(0.66, 0.63, 0.58) * tile;
        } else {
          float planks = 0.88 + 0.12 * sin(hit.x * 30.0);
          innerCol = vec3(0.52, 0.37, 0.23) * planks;
        }
      } else {
        // Ceiling with glowing pendant or linear fluorescent fixtures
        vec2 cp = vec2(hit.x / (2.0 * halfR.x) + 0.5, z);
        vec3 ceilCol = (arch == 3 || arch == 5) ? vec3(0.85, 0.86, 0.84) : vec3(0.80, 0.76, 0.70);
        float lamp = 0.0;
        if (arch == 2 || arch == 3 || arch == 5) {
          lamp = max(fiBox(cp, vec2(0.18, 0.28), vec2(0.82, 0.38)), fiBox(cp, vec2(0.18, 0.64), vec2(0.82, 0.74)));
        } else if (arch == 4) {
          lamp = max(fiBox(cp, vec2(0.24, 0.32), vec2(0.36, 0.48)), fiBox(cp, vec2(0.64, 0.32), vec2(0.76, 0.48)));
        } else {
          lamp = fiBox(cp, vec2(0.34, 0.36), vec2(0.66, 0.62));
        }
        innerCol = mix(ceilCol, lampTint * 1.15, lamp * isLit * smoothstep(0.05, 0.5, uInteriorLight));
        lampGlow = lamp * isLit;
      }
    } else {
      // Side walls
      float panel = 0.92 + 0.08 * cos(z * 16.0);
      vec3 sideTone = (arch == 3 || arch == 5) ? vec3(0.84, 0.84, 0.80) : vec3(0.76, 0.71, 0.64);
      innerCol = sideTone * panel;
      #ifdef SHOP_PANE
      // The ray sees the side display first when travelling parallel to the street.
      vec2 rack = vec2(z, hit.y / (2.0 * halfR.y) + 0.5);
      float edgeShade = smoothstep(0.0, 0.12, z);
      float display = fiBox(rack,vec2(0.08,0.10),vec2(0.96,0.79));
      vec2 goodsUV = rack * vec2(18.0,6.0);
      float hue = fiHash(vec3(floor(goodsUV),h1));
      vec3 pack = mix(vec3(0.29,0.57,0.58),vec3(0.88,0.42,0.18),hue);
      pack = mix(pack,vec3(0.95,0.82,0.52),step(0.74,hue));
      float product = fiBox(fract(goodsUV),vec2(0.06,0.14),vec2(0.97,0.68+hue*0.26));
      vec3 shelf = mix(vec3(0.21,0.17,0.13),pack,product);
      shelf = mix(shelf,vec3(0.78,0.63,0.43),1.0-smoothstep(0.11,0.15,fract(goodsUV.y)));
      float decor = mod(vPaneOrigin.w, 3.0);
      if (decor < 0.5) {
        // Timber dado and framed menu cards in food shops.
        float board = step(0.94,fract(z*19.0));
        vec3 dado = vec3(0.46,0.25,0.14)*(1.0-0.42*board);
        vec2 card = vec2(fract(6.0*rack.x),rack.y);
        vec3 paper = mix(vec3(0.92,0.83,0.65),vec3(0.28,0.14,0.09),
          fiBox(card,vec2(0.42,0.51),vec2(0.58,0.74))*step(0.27,fract(card.y*28.0)));
        shelf = mix(rack.y<0.4?dado:vec3(0.69,0.53,0.38),paper,
          fiBox(card,vec2(0.16,0.48),vec2(0.84,0.76)));
      } else if (decor > 1.5) {
        vec2 mirror = vec2(fract(z*3.0),rack.y);
        shelf = mix(vec3(0.32,0.24,0.18),vec3(0.45,0.59,0.65)+0.16*mirror.y,
          fiBox(mirror,vec2(0.08,0.31),vec2(0.92,0.73)));
      }
      innerCol = mix(innerCol,shelf,display) * (0.67+0.33*edgeShade);
      #endif
    }

    // Lighting blend: rich legible daylight interiors vs warm glowing living night interiors
    if (isLit > 0.5) {
      vec3 litShade = mix(vec3(0.84), lampTint * 1.18, uInteriorLight);
      col = innerCol * wallAO * litShade * mix(0.68, 1.06, uInteriorLight);
      col += lampTint * lampGlow * uInteriorLight * 0.52;
    } else {
      col = innerCol * wallAO * mix(vec3(0.09, 0.12, 0.19), vec3(0.46, 0.52, 0.58), dayAmt);
    }

    #ifdef SHOP_PANE
    col += innerCol * (0.23 * dayAmt);
    #endif
    // Residential / apartment curtains & blinds right inside the glass pane
    if (arch == 0 || arch == 1) {
      vec3 curtCol = h4 < 0.35 ? vec3(0.95, 0.91, 0.83) : (h4 < 0.65 ? vec3(0.76, 0.84, 0.74) : (h4 < 0.85 ? vec3(0.84, 0.70, 0.58) : vec3(0.66, 0.74, 0.82)));
      float folds = 0.80 + 0.20 * sin(paneUV.x * 46.0 + h1 * 6.0);
      float cWidth = 0.21 + 0.16 * h3;
      float curtain = 0.0;
      if (h2 < 0.80) {
        float cL = 1.0 - smoothstep(cWidth - 0.03, cWidth + 0.01, paneUV.x);
        float cR = smoothstep(1.0 - cWidth - 0.01, 1.0 - cWidth + 0.03, paneUV.x);
        curtain = max(cL, cR) * 0.94;
        if (arch == 0 && h3 > 0.55) curtain = max(curtain, 0.15 * dayAmt);
      } else if (arch == 1 && isLit < 0.5) {
        curtain = (0.72 + 0.14 * sin(paneUV.y * 58.0)) * 0.88;
      }
      vec3 dayCurt = mix(vec3(0.14, 0.18, 0.25), vec3(0.86, 0.88, 0.90), dayAmt);
      vec3 litCurt = curtCol * folds * mix(dayCurt, lampTint * 1.12, isLit * uInteriorLight);
      col = mix(col, litCurt, curtain);
    }

    // Upper window lintel / balcony soffit recess shadow (makes every window pop with real 3D depth)
    col *= mix(0.56, 1.0, smoothstep(0.0, 0.16, 1.0 - paneUV.y));
    // Subtle crisp vertical sliding-sash center mullion + clean inner dark frame (masks legacy edge bleed)
    float mullion = smoothstep(0.028, 0.010, abs(paneUV.x - 0.5));
    float frame = 1.0 - fiBox(paneUV, vec2(0.035, 0.045), vec2(0.965, 0.955));
    vec3 sashCol = mix(vec3(0.10, 0.12, 0.16), vec3(0.42, 0.46, 0.52), dayAmt);
    col = mix(col, sashCol, max(mullion * 0.78, frame * 0.92));

    // Restrained Fresnel sky glass reflection so daytime rooms stay crisp and readable
    float fresnel = mix(0.04, 0.24, pow(1.0 - clamp(d.z, 0.0, 1.0), 2.5));
    vec3 refl = uSkyTint * mix(0.28, 0.62, dayAmt) * (0.80 + 0.30 * paneUV.y);
    col = mix(col, refl, fresnel * (1.0 - isLit * uInteriorLight * 0.65) * (1.0 - frame * 0.8));

    // Smooth distance fade into cheap fallback at 105m..145m
    vec3 farCol = mix(darkRoom, litRoom, isLit * uInteriorLight);
    col = mix(col, farCol, smoothstep(105.0, 145.0, dist));
  }

  col = clamp(col, 0.0, 1.35);
  outLin = pow(col, vec3(2.2));
  // Emissive strength: zero stray night glow on unlit windows, warm living glow on lit windows
  outEmit = isLit > 0.5 ? (uInteriorLight * 1.12) : 0.0;
}
`;

/**
 * 既存 MeshStandardMaterial に疑似室内シェーダーを注入する。
 * 同一アーキタイプは customProgramCacheKey で WebGLProgram を完全共有する。
 */
export function attachFacadeInterior(material, archetypeName, sharedUniforms, shopPane = false) {
  if (!material || !sharedUniforms) return material;
  const archId = FACADE_ARCHETYPES[archetypeName] ?? 0;
  if (shopPane) material.defines = { ...material.defines, SHOP_PANE: 1 };
  material.customProgramCacheKey = () => `facade-interior-v1-${archId}${shopPane ? '-pane' : ''}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uInteriorLight = sharedUniforms.uInteriorLight;
    shader.uniforms.uInteriorEnabled = sharedUniforms.uInteriorEnabled;
    shader.uniforms.uSkyTint = sharedUniforms.uSkyTint;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_MAIN}`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\n${FRAG_PARS}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        bool fiHit = false;
        vec3 fiLin = vec3(0.0);
        float fiEmit = 0.0;
        #ifdef USE_MAP
        if (uInteriorEnabled > 0.5) {
          vec2 fiPaneUV;
          float fiPaneId;
          if (fiPaneRect(fract(vMapUv), ${archId}, fiPaneUV, fiPaneId)) {
            fiEvalWindow(fiPaneUV, fiPaneId, ${archId}, fiLin, fiEmit);
            diffuseColor.rgb = fiLin * (1.0 - fiEmit * 0.45);
            fiHit = true;
          }
        }
        #endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (fiHit) {
          totalEmissiveRadiance = fiLin * fiEmit;
        }`
      );
  };
  material.needsUpdate = true;
  return material;
}
