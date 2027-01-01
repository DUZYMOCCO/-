"""Build compact shinobi/kunoichi art from the two approved source concepts.

Only transforms of the two original transparent paintings are baked here:
  assets/sprites/gait-shinobi.webp / gait-kunoichi.webp     layered locomotion parts
  assets/sprites/shinobi-throw.webp / kunoichi-throw.webp   4-cell throw strip (arm rotated)
  assets/sprites/shinobi-shuriken.webp                      original shuriken crop
  assets/sprites/ally_shinobi.webp / ally_kunoichi.webp     rest canvas (fallback/reduced motion)
  assets/portraits/recruits-shinobi.webp / -kunoichi.webp   face chip sheet (4x3, eyes kept)
  art/gait/atlas.json, art/shinobi/atlas.json, js/shinobi-art.js
"""
from pathlib import Path
from collections import deque
import argparse
import json, math
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
GAME = HERE.parents[1]
SPRITES = GAME / 'assets' / 'sprites'
PORTRAITS = GAME / 'assets' / 'portraits'
OUT_META = HERE / 'atlas.json'
GAIT_JSON = GAME / 'art' / 'gait' / 'atlas.json'
WORK_H = 360

def work_source(source, name):
    im = Image.open(source / name).convert('RGBA')
    w = round(im.width * WORK_H / im.height)
    return im.resize((w, WORK_H), Image.LANCZOS)

def piecewise(points):
    pts = sorted(points)
    def f(x):
        if x <= pts[0][0]: return pts[0][1]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x <= x1:
                t = (x - x0) / max(1e-9, x1 - x0)
                return y0 + (y1 - y0) * t
        return pts[-1][1]
    return f

SHINOBI = {
    'id': 'shinobi', 'src': 'oboro-shinobi-concept.png', 'gender': 'male', 'role': 'shinobi',
    'figure_h': 96.0, 'origin': (118.0, 344.0),
    'hem': piecewise([(0, 212), (45, 212), (60, 208), (90, 207), (112, 211), (118, 214),
                      (126, 211), (150, 208), (185, 209), (233, 213)]),
    'split': lambda x, y: 'far' if x < 118 else 'near',
    'knee': {'far': piecewise([(0, 256), (233, 256)]),
             'near': piecewise([(0, 256), (233, 256)])},
    'footCut': {'far': 322.0, 'near': 322.0},
    'xr': {'far': (0, 118), 'near': (118, 233)},
    'fillUp': 26.0, 'fillDown': 8.0, 'jointOverlap': 9.0,
    'joints': {'pelvis': (118.0, 202.0), 'nearHip': (140.0, 205.0), 'farHip': (96.0, 205.0),
               'nearKnee': (160.0, 258.0), 'farKnee': (75.0, 256.0),
               'nearAnkle': (166.0, 320.0), 'farAnkle': (55.0, 318.0),
               'nearSole': (188.0, 344.0), 'farSole': (48.0, 343.0)},
    # whole lowered (viewer-right) arm: the throwing arm swings from back/down to forward
    'arm_poly': [(160,84),(178,83),(186,105),(193,128),(199,145),(208,162),(220,176),
                 (234,184),(236,205),(226,224),(196,226),(180,216),(182,196),
                 (179,180),(169,165),(160,150),(156,130),(158,105)],
    # original shuriken in the chest hand is separated out (metal pixels only)
    'star_poly': [(134,88),(143,80),(151,86),(158,94),(153,101),(149,107),(138,104),(132,96)],
    'arm_pivot': (163.0, 93.0),
    'arm_hand': (203.0, 198.0),
    # PIL counter-clockwise degrees from the painted rest arm (rest points down-right)
    'throw_angles': [-131, 69, 20, 0],
    'fill_poly': [(78,70),(168,70),(172,192),(92,196),(62,198),(56,150),(60,96)],
    'rest_hand': (128.0, 104.0),
    'face_crop': (106, 18, 172, 84),
    'sole_outline': {'near': [[-3.0, 6.9], [4.5, 6.9], [11.0, 5.8]],
                     'far': [[3.0, 7.1], [-4.0, 7.1], [-10.0, 6.2]]},
}

KUNOICHI = {
    'id': 'kunoichi', 'src': 'oboro-kunoichi-concept.png', 'gender': 'female', 'role': 'kunoichi',
    'figure_h': 92.0, 'origin': (82.0, 345.0),
    'hem': piecewise([(0, 200), (30, 202), (50, 198), (75, 204), (100, 201), (125, 198), (159, 202)]),
    'split': lambda x, y: 'far' if x < 75 else 'near',
    'knee': {'far': piecewise([(0, 255), (159, 255)]),
             'near': piecewise([(0, 252), (159, 252)])},
    'footCut': {'far': 322.0, 'near': 316.0},
    'xr': {'far': (0, 75), 'near': (75, 159)},
    'fillUp': 22.0, 'fillDown': 7.0, 'jointOverlap': 8.0,
    'joints': {'pelvis': (78.0, 200.0), 'nearHip': (95.0, 201.0), 'farHip': (60.0, 201.0),
               'nearKnee': (105.0, 253.0), 'farKnee': (55.0, 256.0),
               'nearAnkle': (116.0, 317.0), 'farAnkle': (45.0, 316.0),
               'nearSole': (124.0, 334.0), 'farSole': (40.0, 345.0)},
    # whole free (viewer-right) arm: sleeve from shoulder through hand
    'arm_poly': [(86,82),(106,78),(118,96),(122,118),(126,132),(136,148),(143,162),
                 (150,178),(153,190),(146,197),(134,193),(128,177),(118,163),
                 (110,150),(103,136),(92,126),(85,108)],
    'star_poly': None,
    'arm_pivot': (96.0, 84.0),
    'arm_hand': (139.0, 182.0),
    'throw_angles': [-135, 65, 15, 0],
    'fill_poly': [(82,76),(114,76),(114,112),(82,112)],
    'rest_hand': (139.0, 182.0),
    'face_crop': (48, 8, 116, 76),
    'sole_outline': {'near': [[-2.8, 5.6], [3.2, 5.6], [8.6, 4.8]],
                     'far': [[2.6, 6.0], [-3.2, 6.0], [-8.0, 5.2]]},
}

SRC_SPECS = [SHINOBI, KUNOICHI]

def mask_from_poly(size, pts):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m

def star_mask_for(im, poly):
    """Metal star pixels inside poly (warm skin and cloth are excluded)."""
    W, H = im.size
    poly_m = mask_from_poly(im.size, poly)
    px = im.load()
    out = Image.new('L', im.size, 0)
    op = out.load()
    for y in range(H):
        for x in range(W):
            if poly_m.getpixel((x, y)) == 0:
                continue
            r, g, b, a = px[x, y]
            if a <= 12:
                continue
            spread = max(r, g, b) - min(r, g, b)
            if spread <= 34 and 70 <= max(r, g, b) <= 232:
                op[x, y] = 255
    # drop isolated specks
    out = out.filter(ImageFilter.MedianFilter(3)) if False else out
    return out

def fill_region(src, mask, allow_poly):
    """Nearest-visible-pixel fill inside mask ∩ allow_poly (keeps silhouette outside)."""
    W, H = src.size
    allow = mask_from_poly(src.size, allow_poly) if allow_poly else None
    im = src.copy()
    px = im.load()
    srcpx = src.load()
    fillable = [[False] * W for _ in range(H)]
    col = [[None] * W for _ in range(H)]
    dq = deque()
    for y in range(H):
        for x in range(W):
            inside = mask.getpixel((x, y)) > 0 and srcpx[x, y][3] > 12
            if not inside:
                if srcpx[x, y][3] > 12:
                    col[y][x] = srcpx[x, y]
                    dq.append((x, y))
            else:
                if allow is not None and allow.getpixel((x, y)) > 0:
                    fillable[y][x] = True
                px[x, y] = (0, 0, 0, 0)
    while dq:
        x, y = dq.popleft()
        c = col[y][x]
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,1),(1,-1),(-1,-1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < W and 0 <= ny < H and fillable[ny][nx] and col[ny][nx] is None:
                col[ny][nx] = c
                dq.append((nx, ny))
    for y in range(H):
        for x in range(W):
            if fillable[y][x] and col[y][x] is not None:
                px[x, y] = col[y][x]
    return im

def build_parts(spec, im):
    parts_order = ['farFoot', 'farShin', 'farThigh', 'nearFoot', 'nearShin', 'nearThigh', 'torso']
    W, H = im.size
    px = im.load()
    alpha = [[px[x, y][3] for x in range(W)] for y in range(H)]
    visible = {p: [[False] * W for _ in range(H)] for p in parts_order}
    owner = [[None] * W for _ in range(H)]
    hem, split, knee, footCut, xr = spec['hem'], spec['split'], spec['knee'], spec['footCut'], spec['xr']
    for y in range(H):
        for x in range(W):
            if alpha[y][x] <= 12:
                continue
            part = None
            if y >= 130:
                side = split(x, y)
                lo, hi = xr[side]
                if lo <= x < hi and y >= hem(x):
                    if y >= footCut[side]:
                        part = side + 'Foot'
                    elif y >= knee[side](x):
                        part = side + 'Shin'
                    else:
                        part = side + 'Thigh'
            part = part or 'torso'
            visible[part][y][x] = True
            owner[y][x] = part
    order = {name: i for i, name in enumerate(parts_order)}
    parts = {}
    for p in parts_order:
        V = visible[p]
        F = [[False] * W for _ in range(H)]
        my = order[p]
        for y in range(H):
            for x in range(W):
                if not V[y][x]:
                    continue
                F[y][x] = True
                if p == 'torso':
                    continue
                side = 'far' if p.startswith('far') else 'near'
                lo, hi = xr[side]
                def claim(xx, yy):
                    if 0 <= xx < W and 0 <= yy < H:
                        o = owner[yy][xx]
                        if o is not None and order[o] > my and abs(xx - x) <= 3:
                            F[yy][xx] = True
                if p.endswith('Thigh'):
                    yu, yd = spec['fillUp'], spec['fillDown']
                    for yy in range(int(y - yu), int(y + yd) + 1):
                        for xx in range(lo, hi):
                            claim(xx, yy)
                elif p.endswith('Shin'):
                    ov = spec['jointOverlap']
                    for yy in range(int(y - ov), int(y + ov) + 1):
                        for xx in range(lo, hi):
                            claim(xx, yy)
                else:
                    for yy in range(max(0, y - 6), y + 1):
                        for xx in range(lo, min(hi + 6, W)):
                            claim(xx, yy)
        col = [[None] * W for _ in range(H)]
        dq = deque()
        for y in range(H):
            for x in range(W):
                if V[y][x]:
                    col[y][x] = im.getpixel((x, y))
                    dq.append((x, y))
        while dq:
            x, y = dq.popleft()
            c = col[y][x]
            for dx, dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,1),(1,-1),(-1,-1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < W and 0 <= ny < H and F[ny][nx] and col[ny][nx] is None:
                    col[ny][nx] = c
                    dq.append((nx, ny))
        xs, ys = [], []
        for y in range(H):
            for x in range(W):
                if F[y][x] and col[y][x] is not None:
                    xs.append(x); ys.append(y)
        if not xs:
            raise SystemExit('empty part ' + p + ' ' + spec['id'])
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        img = Image.new('RGBA', (x1 - x0 + 1, y1 - y0 + 1), (0, 0, 0, 0))
        ip = img.load()
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if V[y][x]:
                    ip[x - x0, y - y0] = im.getpixel((x, y))
                elif F[y][x] and col[y][x] is not None:
                    ip[x - x0, y - y0] = col[y][x]
        parts[p] = {'img': img, 'x': x0, 'y': y0, 'w': img.width, 'h': img.height}
    return parts

def pivot_name(part):
    side = 'far' if part.startswith('far') else 'near'
    if part == 'torso': return 'pelvis'
    if part.endswith('Thigh'): return side + 'Hip'
    if part.endswith('Shin'): return side + 'Knee'
    return side + 'Ankle'

def pack_gait(spec, parts, out_path):
    pad = 2
    items = list(parts.items())
    total_w = sum(pt['w'] + pad for _, pt in items) + pad
    rows = [items] if total_w <= 520 else [items[:4], items[4:]]
    AW = max(sum(pt['w'] + pad for _, pt in r) + pad for r in rows)
    AH = sum(max(pt['h'] for _, pt in r) + pad for r in rows) + pad
    atlas = Image.new('RGBA', (AW, AH), (0, 0, 0, 0))
    meta = {}
    cy = pad
    for r in rows:
        cx = pad
        rh = max(pt['h'] for _, pt in r)
        for name, pt in r:
            atlas.paste(pt['img'], (cx, cy))
            j = spec['joints'][pivot_name(name)]
            meta[name] = {'rect': [cx, cy, pt['w'], pt['h']],
                          'pivot': [round(j[0] - pt['x'], 2), round(j[1] - pt['y'], 2)]}
            cx += pt['w'] + pad
        cy += rh + pad
    atlas.save(out_path, format='WEBP', lossless=True, method=6)
    return meta, atlas

def recompose(parts, im):
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    for p in ('farFoot','farShin','farThigh','nearFoot','nearShin','nearThigh','torso'):
        pt = parts[p]
        out.alpha_composite(pt['img'], (pt['x'], pt['y']))
    return out

def make_throw(spec, im):
    W, H = im.size
    alpha = im.getchannel('A').point(lambda v: 255 if v > 12 else 0)
    arm_mask = mask_from_poly(im.size, spec['arm_poly'])
    arm_mask = Image.composite(arm_mask, Image.new('L', im.size, 0), alpha)
    body = fill_region(im, arm_mask, spec.get('arm_fill_poly'))
    arm_full = Image.new('RGBA', im.size, (0, 0, 0, 0))
    arm_full.paste(im, (0, 0), arm_mask)
    pivot = spec['arm_pivot']
    PAD = 96
    arm_big = Image.new('RGBA', (W + PAD * 2, H + PAD * 2), (0, 0, 0, 0))
    arm_big.paste(arm_full, (PAD, PAD))
    rotated = [arm_big.rotate(ang, resample=Image.BICUBIC,
                              center=(pivot[0] + PAD, pivot[1] + PAD))
               for ang in spec['throw_angles']]
    # original canvas lives at (-PAD,-PAD) inside each rotated big canvas
    minx, maxx, miny, maxy = 0, W, 0, H
    for rot in rotated:
        bb = rot.getbbox()
        if bb:
            minx = min(minx, bb[0] - PAD); miny = min(miny, bb[1] - PAD)
            maxx = max(maxx, bb[2] - PAD); maxy = max(maxy, bb[3] - PAD)
    # trim to union of body and all arm poses, keeping a 2px margin
    padL = max(0, -minx); padR = max(0, maxx - W); padT = max(0, -miny); padB = max(0, maxy - H)
    cellW, cellH = W + padL + padR, H + padT + padB
    cells = []
    hand_positions = []
    for idx, rot in enumerate(rotated):
        cell = Image.new('RGBA', (cellW, cellH), (0, 0, 0, 0))
        cell.alpha_composite(body, (padL, padT))
        cell.alpha_composite(rot, (padL - PAD, padT - PAD))
        cells.append(cell)
        a = math.radians(spec['throw_angles'][idx])
        hx, hy = spec['arm_hand'][0] - pivot[0], spec['arm_hand'][1] - pivot[1]
        rx = hx * math.cos(a) + hy * math.sin(a)
        ry = -hx * math.sin(a) + hy * math.cos(a)
        hand_positions.append((pivot[0] + rx + padL, pivot[1] + ry + padT))
    strip = Image.new('RGBA', (cellW * 4, cellH), (0, 0, 0, 0))
    for i, cell in enumerate(cells):
        strip.paste(cell, (i * cellW, 0))
    return {
        'strip': strip, 'cellW': cellW, 'cellH': cellH, 'padL': padL, 'padT': padT,
        'hand': hand_positions,
    }

def make_portrait_sheet(spec, im):
    crop = im.crop(spec['face_crop']).resize((96, 96), Image.LANCZOS)
    sheet = Image.new('RGBA', (96 * 4, 96 * 3), (0, 0, 0, 0))
    for r in range(3):
        for c in range(4):
            sheet.paste(crop, (c * 96, r * 96))
    return sheet

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir',type=Path,required=True,help='Directory containing the two approved transparent concept PNGs')
    parser.add_argument('--preview',type=Path,help='Optional destination for debug sheets; no previews by default')
    options=parser.parse_args()
    if options.preview:
        options.preview.mkdir(parents=True,exist_ok=True)
    gait_meta_all = json.loads(GAIT_JSON.read_text(encoding='utf-8'))
    out_meta = {}
    for spec in SRC_SPECS:
        original = work_source(options.source_dir,spec['src'])
        W, H = original.size
        star_img = None
        star_meta = None
        im = original
        if spec['star_poly']:
            sm = star_mask_for(original, spec['star_poly'])
            bb = sm.getbbox()
            star_img = original.crop(bb)
            sa = sm.crop(bb)
            star_img.putalpha(sa)
            sp = SPRITES / 'shinobi-shuriken.webp'
            star_img.save(sp, format='WEBP', lossless=True, method=6)
            star_meta = {'w': star_img.width, 'h': star_img.height, 'bytes': sp.stat().st_size}
            im = fill_region(original, sm, spec['fill_poly'])
        scale = spec['figure_h'] / (spec['origin'][1] - 11.0)
        # ---- gait (from cleaned source; rest art identical except removed held star) ----
        parts = build_parts(spec, im)
        meta, atlas = pack_gait(spec, parts, SPRITES / f"gait-{spec['id']}.webp")
        rec = recompose(parts, im)
        gait_meta_all[spec['id']] = {
            'image': f"gait-{spec['id']}.webp",
            'atlasSize': list(atlas.size),
            'origin': list(spec['origin']),
            'scale': scale,
            'parts': meta,
            'joints': {k: list(v) for k, v in spec['joints'].items()},
            'jointsDraw': {k: [round((v[0] - spec['origin'][0]) * scale, 4),
                               round((v[1] - spec['origin'][1]) * scale, 4)]
                           for k, v in spec['joints'].items()},
            'bytes': (SPRITES / f"gait-{spec['id']}.webp").stat().st_size,
        }
        # ---- throw ----
        th = make_throw(spec, im)
        strip_path = SPRITES / f"{spec['id']}-throw.webp"
        th['strip'].save(strip_path, format='WEBP', lossless=True, method=6)
        im.save(SPRITES / f"ally_{spec['id']}.webp", format='WEBP', lossless=True, method=6)
        make_portrait_sheet(spec, original).save(PORTRAITS / f"recruits-{spec['role']}.webp",
                                                 format='WEBP', lossless=True, method=6)
        out_meta[spec['id']] = {
            'role': spec['role'], 'gender': spec['gender'],
            'origin': list(spec['origin']), 'scale': scale,
            'canvas': [W, H],
            'drawH': round(H * scale, 4),
            'footPad': round((H - spec['origin'][1]) * scale, 4),
            'throw': {
                'file': f"{spec['id']}-throw.webp",
                'cellW': th['cellW'], 'cellH': th['cellH'],
                'anchorPx': [round((spec['origin'][0] + th['padL']) * scale, 4),
                             round((spec['origin'][1] + th['padT']) * scale, 4)],
                'scale': scale,
                'handDraw': [[round((hx - th['padL'] - spec['origin'][0]) * scale, 3),
                              round((hy - th['padT'] - spec['origin'][1]) * scale, 3)]
                             for hx, hy in th['hand']],
                'stripBytes': strip_path.stat().st_size,
            },
            'restHandDraw': [round((spec['rest_hand'][0] - spec['origin'][0]) * scale, 3),
                             round((spec['rest_hand'][1] - spec['origin'][1]) * scale, 3)],
            'shuriken': star_meta,
        }
        if options.preview:
            bg = Image.new('RGBA', im.size, (55, 60, 72, 255)); bg.alpha_composite(rec)
            bg.resize((W * 2, H * 2), Image.LANCZOS).convert('RGB').save(options.preview / f'rest_{spec["id"]}.png')
            tb = Image.new('RGBA', th['strip'].size, (55, 60, 72, 255)); tb.alpha_composite(th['strip'])
            tb.convert('RGB').save(options.preview / f'throw_{spec["id"]}.png')
            ab = Image.new('RGBA', atlas.size, (55, 60, 72, 255)); ab.alpha_composite(atlas)
            ab.resize((atlas.width * 2, atlas.height * 2), Image.LANCZOS).convert('RGB').save(options.preview / f'gait_{spec["id"]}.png')
        print(spec['id'], 'gait', atlas.size, gait_meta_all[spec['id']]['bytes'],
              'throw', th['strip'].size, strip_path.stat().st_size,
              'static', (SPRITES / f"ally_{spec['id']}.webp").stat().st_size,
              'hand', out_meta[spec['id']]['throw']['handDraw'])
    GAIT_JSON.write_text(json.dumps(gait_meta_all, indent=1), encoding='utf-8')
    OUT_META.write_text(json.dumps(out_meta, indent=1), encoding='utf-8')
    gj = GAME / 'js' / 'gait.js'
    txt = gj.read_text(encoding='utf-8')
    b = txt.index('/* ATLAS_JSON_BEGIN */'); e = txt.index('/* ATLAS_JSON_END */')
    # Strip offline-only metrics, never drop another character's rig from the runtime.
    block = json.dumps({k:{a:b for a,b in entry.items() if a not in ('jointsDraw','bytes')}
                        for k,entry in gait_meta_all.items()}, separators=(',', ':'))
    txt = txt[:b] + '/* ATLAS_JSON_BEGIN */\nexport const GAIT_ATLAS = ' + block + ';\n' + txt[e:]
    gj.write_text(txt, encoding='utf-8')
    js = '// Generated by art/shinobi/build_shinobi_art.py from the two approved source paintings.\n'
    js += 'export const SHINOBI_ART = Object.freeze(' + json.dumps(out_meta, indent=2) + ');\n'
    (GAME / 'js' / 'shinobi-art.js').write_text(js, encoding='utf-8')
    print('wrote meta + gait.js block + js/shinobi-art.js')

if __name__ == '__main__':
    main()
