"""Build layered locomotion parts from Oboro Risshiden's existing painted sprites.

No new artwork is drawn here: every visible pixel of every part is copied from the
owned source sprite.  Pixels that the source painting hides behind another layer
(tunic hem over the thighs, bow over the lead leg, trouser cuff over the greave)
are filled by extending the part's own nearest painted pixel so that a rotated
limb never exposes a hole.

Outputs (--only sword spear rebakes just the melee assets):
  atlas.json                      part rectangles, pivots and rest joints (atlas px)
  ../../assets/sprites/gait-hero.webp
  ../../assets/sprites/gait-archer11.webp
Run with --preview <dir> to also write QA contact sheets (not shipped).
"""
from pathlib import Path
from collections import deque
import json
import sys
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
SPRITES = HERE.parents[1] / 'assets' / 'sprites'

# ---------------------------------------------------------------- sources ---

def load_hero():
    return Image.open(SPRITES / 'hero.webp').convert('RGBA')

def load_archer11():
    src = Image.open(SPRITES / 'ally-archer-face-11.webp').convert('RGBA')
    # Cell 3 is the rest pose that the renderer already shows between shots.
    return src.crop((3 * 360, 0, 4 * 360, 240))

# ------------------------------------------------------------- geometry ---

def piecewise(points):
    pts = sorted(points)
    def f(x):
        if x <= pts[0][0]:
            return pts[0][1]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            if x <= x1:
                t = (x - x0) / max(1e-9, x1 - x0)
                return y0 + (y1 - y0) * t
        return pts[-1][1]
    return f

# All coordinates are pixels of the source canvas (before any scaling).
# Draw order of parts (back to front): farFoot, farShin, farThigh, nearFoot,
# nearShin, nearThigh, torso.
HERO = {
    'id': 'hero',
    'origin': (104.0, 241.3),      # sprite anchor (world x,y) in atlas px
    'scale': 94.0 / 252.0,          # draw px per atlas px (same as sprites.js drawH)
    'hem': piecewise([(0, 161.5), (36, 161.5), (42, 163), (50, 165), (58, 168),
                      (64, 169.5), (74, 170.5), (82, 169.5), (86, 168.5),
                      (96, 168.5), (101, 166), (107, 160), (114, 156.5),
                      (124, 155.5), (136, 155), (141, 152), (208, 150)]),
    'split': lambda x, y: 'far' if x < 90.5 else 'near',
    'knee': {'far': piecewise([(0, 194.0), (208, 194.0)]),
             'near': piecewise([(0, 193.0), (208, 193.0)])},
    'footCut': {'far': 233.0, 'near': 231.0},
    'xr': {'far': (0, 92), 'near': (89, 208)},
    'pip': None,
    'fillUp': 18.0, 'fillDown': 7.0, 'jointOverlap': 5.0,
    'joints': {  # atlas px
        'pelvis': (86.5, 157.0),
        'nearHip': (101.0, 157.0), 'farHip': (72.0, 157.0),
        'nearKnee': (137.0, 190.0), 'farKnee': (41.0, 190.0),
        'nearAnkle': (146.0, 229.5), 'farAnkle': (25.0, 231.0),
        'nearSole': (154.0, 242.5), 'farSole': (19.5, 245.5),
    },
}

ARCHER = {
    'id': 'archer11',
    'origin': (180.0, 215.5),      # (cell 50%, sole line); renderer maps it to the 50%,90% foot anchor
    'scale': 1.0,                   # filled below (draw px per atlas px at the game's bow draw size)
    'hem': piecewise([(140, 149.0), (150, 149.5), (156, 151), (162, 152.5), (168, 155),
                      (176, 155.5), (182, 154), (188, 152.5), (194, 151),
                      (200, 149), (206, 148.5), (240, 148.5)]),
    'split': lambda x, y: 'far' if x < 180.5 else 'near',
    'knee': {'far': piecewise([(140, 181.5), (172, 185.5), (181, 186.0)]),
             'near': piecewise([(180, 185.2), (204, 181.8), (240, 181.8)])},
    'footCut': {'far': 204.0, 'near': 203.5},
    'xr': {'far': (140, 181), 'near': (180, 222)},
    # The bow (held in the lead hand) hangs in front of the lead leg and belongs to the torso layer.
    'pip': piecewise([(0, 201.3), (141, 201.3), (156, 202.1), (167, 203.5),
                      (184, 204.0), (192, 205.0), (199, 206.5), (200, 999)]),
    'fillUp': 14.0, 'fillDown': 6.0, 'jointOverlap': 4.0,
    'joints': {  # atlas px (cell space)
        'pelvis': (177.0, 157.0),
        'nearHip': (188.0, 158.0), 'farHip': (166.0, 158.0),
        'nearKnee': (193.0, 184.0), 'farKnee': (161.0, 183.0),
        'nearAnkle': (200.5, 204.5), 'farAnkle': (159.0, 205.0),
        'nearSole': (206.0, 215.5), 'farSole': (153.5, 214.5),
    },
}

# Bow's bodyRatio used by ALLY_MOTIONS.bow in ally-motion.js: the strip cell is
# drawn at h = 88 * (183/235) / 0.66 draw px, so one atlas px is h/240 draw px.
ARCHER['scale'] = (88.0 * (183.0 / 235.0) / 0.66) / 240.0
ARCHER['origin_cell_anchor'] = (180.0, 216.0)   # legacy foot anchor inside the 360x240 cell

def carry_cell(file):
    return Image.open(SPRITES / file).convert('RGBA').crop((1080, 0, 1440, 240))


# Masks follow the existing individual rest paintings. Bow and grip remain one
# torso layer; no reassignment of another variant's face or animation.
BOW_CARRY = dict(ARCHER, id='archer', origin=(180.,216.),
    hem=piecewise([(140,150),(153,151),(166,148),(175,150),(184,152),(195,150),(206,145),(228,145)]),
    split=lambda x,y: 'far' if x < 180 else 'near',
    knee={'far':piecewise([(140,177),(164,176),(181,173)]),
          'near':piecewise([(180,179),(202,178),(223,176)])},
    footCut={'far':201.,'near':202.}, xr={'far':(138,181),'near':(179,226)},
    pip=piecewise([(0,217),(130,217),(145,215),(155,212),(164,209),(167,999)]),
    joints={'pelvis':(178.,151.),'nearHip':(193.,155.),'farHip':(168.,155.),
      'nearKnee':(204.,177.),'farKnee':(160.,176.),'nearAnkle':(205.,204.),
      'farAnkle':(151.,203.),'nearSole':(210.,215.5),'farSole':(146.,215.5)})

BOW_TEN = dict(ARCHER, id='archer10', origin=(180.,216.),
    hem=piecewise([(140,148),(155,149),(165,148),(174,151),(183,152),(195,148),(209,147),(227,147)]),
    split=lambda x,y: 'far' if x < 179 else 'near',
    knee={'far':piecewise([(140,180),(161,178),(181,175)]),
          'near':piecewise([(180,177),(200,181),(223,180)])},
    footCut={'far':200.,'near':200.}, xr={'far':(140,180),'near':(178,224)},
    pip=piecewise([(0,207),(139,209),(156,211),(171,211),(183,209),(193,206),(195,999)]),
    joints={'pelvis':(176.,150.),'nearHip':(190.,153.),'farHip':(165.,153.),
      'nearKnee':(197.,179.),'farKnee':(157.,178.),'nearAnkle':(202.,203.),
      'farAnkle':(153.,202.),'nearSole':(208.,215.),'farSole':(148.,214.)})


# The faces, banners, hands and full weapons stay in the painted torso, even
# where the spear shaft passes in front of the left waist. Soldier greaves and
# spearman cloth have separate cut contours and anatomy.
SWORD = {
    'id': 'sword', 'origin': (78., 242.*(1-4/92)), 'scale': 92./242.,
    'hem': piecewise([(0,160),(34,162),(43,165),(51,164),(62,165),
                       (76,165),(79,162),(91,160),(105,158),(156,158)]),
    'split': lambda x,y: 'far' if x < 65.5 else 'near',
    'knee': {'far': piecewise([(0,189),(64,189)]),
             'near':piecewise([(65,184),(156,184)])},
    'footCut': {'far': 220.,'near':217.}, 'xr': {'far':(0,66),'near':(65,156)},
    'pip': None, 'fillUp': 19., 'fillDown': 4., 'jointOverlap': 7.,
    'joints': {'pelvis':(62.,153.),'nearHip':(76.,153.),'farHip':(48.,153.),
       'nearKnee':(91.,180.),'farKnee':(28.,185.),'nearAnkle':(88.,215.),
       'farAnkle':(17.,220.),'nearSole':(96.,225.),'farSole':(13.,235.)}
}

SPEAR = {
    'id':'spear', 'origin':(130.,247.*(1-4/96)), 'scale':96./247.,
    'hem':piecewise([(0,168),(46,168),(63,167),(75,162),(81,170),
                     (102,170),(111,165),(121,159),(136,158),(260,158)]),
    'split':lambda x,y: 'far' if x < 91 else 'near',
    'knee':{'far':piecewise([(0,198),(58,197),(91,188)]),
            'near':piecewise([(90,182),(111,191),(160,197)])},
    'footCut':{'far':224.,'near':222.}, 'xr':{'far':(0,92),'near':(91,260)},
    'pip':None,'fillUp':20.,'fillDown':5.,'jointOverlap':7.,
    'joints':{'pelvis':(91.,155.),'nearHip':(106.,156.),'farHip':(77.,156.),
       'nearKnee':(127.,189.),'farKnee':(54.,193.),'nearAnkle':(128.,222.),
       'farAnkle':(37.,225.),'nearSole':(136.,234.),'farSole':(33.,239.)}
}

# The red troops have exactly the same source alpha geometry as their allied
# counterparts. Reuse cut coordinates, never the allied painting or a runtime tint.
ENEMY_SWORD = dict(SWORD, id='enemySword', maskId='sword', file='gait-enemy-sword.webp')
ENEMY_SPEAR = dict(SPEAR, id='enemySpear', maskId='spear', file='gait-enemy-spear.webp')

def load_melee(name):
    return Image.open(SPRITES / ('ally_' + name + '.webp')).convert('RGBA')


# Named story portraits keep their own painted equipment and bodies. Toudou's
# sword crosses the legs; Mio's legs are hidden by one continuous hakama.
TOUDOU = {
    'id':'toudou','origin':(78.5,287.*(1-4/112)),'scale':112./287.,
    'hem':piecewise([(0,212),(27,212),(35,218),(50,219),(62,216),
                     (85,212),(103,209),(117,207),(157,205)]),
    'split':lambda x,y: 'far' if x < 81 else 'near',
    'knee':{'far':piecewise([(0,225),(80,229)]),
            'near':piecewise([(80,226),(157,222)])},
    'footCut':{'far':263.,'near':261.5}, 'xr':{'far':(0,81),'near':(81,157)},
    'pip':None,'fillUp':21.,'fillDown':5.,'jointOverlap':8.,
    'joints':{'pelvis':(75.,196.),'nearHip':(91.,196.),'farHip':(57.,196.),
       'nearKnee':(113.,222.),'farKnee':(39.,230.),'nearAnkle':(111.,260.),
       'farAnkle':(25.,265.),'nearSole':(118.,273.),'farSole':(19.,279.),
       'action':(34.,174.)},
}
MIO = {
    'id':'mio','origin':(74.,262.*(1-4/100)),'scale':100./262.,
    'hem':piecewise([(0,176),(27,176),(46,170),(61,182),(104,184),(148,184)]),
    'split':lambda x,y: 'near' if x < 64 else 'far',
    'knee':{},'footCut':{},'xr':{'far':(63,104),'near':(40,65)},
    'pip':None,'fillUp':0.,'fillDown':0.,'jointOverlap':0.,
    'joints':{'pelvis':(66.,171.),'nearHip':(55.,174.),'farHip':(75.,172.),
       'nearKnee':(51.,209.),'farKnee':(74.,207.),'nearAnkle':(54.,243.),
       'farAnkle':(73.,238.),'nearSole':(57.,253.),'farSole':(79.,246.5),
       'hem':(66.,171.),'action':(93.,95.)},
}

# The black-armored captain has a larger, distinct source. His raised odachi,
# grip, helmet and crest stay on the torso, clear of the articulated greaves.
CAPTAIN = {
    'id':'enemyCaptain','file':'gait-enemy-captain.webp',
    'origin':(105.5,312.*(1-4/124)),'scale':124./312.,
    'hem':piecewise([(0,232),(19,232),(25,237),(39,242),(51,246),
                     (59,240),(82,238),(94,235),(111,235),(132,230),(211,228)]),
    'split':lambda x,y: 'far' if x < 75 else 'near',
    'knee':{'far':piecewise([(0,253),(53,250),(75,248)]),
            'near':piecewise([(75,245),(111,247),(135,244),(211,244)])},
    'footCut':{'far':289.,'near':281.}, 'xr':{'far':(0,75),'near':(75,211)},
    'pip':None,'fillUp':20.,'fillDown':4.,'jointOverlap':8.,
    'joints':{'pelvis':(78.,220.),'nearHip':(95.,220.),'farHip':(59.,221.),
       'nearKnee':(114.,246.),'farKnee':(39.,252.),'nearAnkle':(110.,282.),
       'farAnkle':(22.,289.),'nearSole':(124.,295.),'farSole':(16.,305.)},
}

TOUDOU_BLADE_UP = piecewise([(6,167),(15,171),(24,176),(31,175),(38,184),(43,192),(50,195),
                             (60,199),(70,204),(80,208),(90,213),(100,218),(110,222),
                             (120,226),(130,230),(140,233),(150,234)])
TOUDOU_BLADE_DOWN = piecewise([(6,174),(15,179),(24,184),(31,194),(38,197),(43,200),(50,204),
                               (60,209),(70,214),(80,219),(90,224),(100,228),(110,233),
                               (120,237),(130,240),(140,241),(150,237)])
MIO_SHOES = piecewise([(0,999),(43,999),(44,244),(56,241),(63,242),
                       (66,241),(73,239),(85,237),(89,241),(90,999)])
MIO_ARM = piecewise([(35,114),(60,111),(79,101),(96,93),(112,96),
                     (143,94),(155,95),(158,999)])

def named_part(spec, x, y):
    if spec['id'] == 'toudou':
        # Grip, forearm and whole unsheathed blade rotate about the elbow.
        if 4 <= x < 154 and (TOUDOU_BLADE_UP(x) - (2 if x >= 43 else 0) <= y <= TOUDOU_BLADE_DOWN(x) + (3 if x >= 84 else 1)):
            return 'action'
        if 24 <= x < 39 and 172 <= y <= 194:
            return 'action'
    elif spec['id'] == 'mio':
        if y >= MIO_SHOES(x):
            return spec['split'](x,y)+'Foot'
        if y >= 37 and x >= MIO_ARM(y):
            return 'action'
        if y >= spec['hem'](x):
            return 'hem'
        return 'torso'
    return None


# Reference-guided red enemy repaint. The visible grip and undrawn yumi
# are retained in the torso; neither the allied painting nor its face is used.
RED_ARCHER = dict(ARCHER, id='enemyArcher', file='gait-enemy-archer.webp',
    origin=(126.0,228.7), scale=0.33433,
    hem=piecewise([(78,148),(96,143),(106,145),(116,146),(127,142),
                   (136,147),(146,146),(157,143),(174,143)]),
    split=lambda x,y: 'far' if x < 125.5 else 'near',
    knee={'far':piecewise([(83,181),(103,184),(125,187)]),
          'near':piecewise([(125,183),(144,186),(161,184)])},
    footCut={'far':214.5,'near':215.}, xr={'far':(78,126),'near':(125,170)},
    pip=piecewise([(0,164),(160,164),(181,163),(194,160),(205,156),(213,154),(214,999)]),
    bowEnd=213,
    joints={'pelvis':(125.,146.),'nearHip':(139.,151.),'farHip':(112.,151.),
            'nearKnee':(143.,185.),'farKnee':(102.,184.),'nearAnkle':(146.,217.),
            'farAnkle':(94.,216.),'nearSole':(153.,232.5),'farSole':(90.,233.)})

def load_red_archer():
    return Image.open(HERE/'enemy-archer-carry.png').convert('RGBA')


PART_ORDER = ['farFoot', 'farShin', 'farThigh', 'nearFoot', 'nearShin', 'nearThigh', 'torso']

def inflate(poly_pts):
    return poly_pts

def locked_weapon(spec, x, y):
    return spec.get('maskId',spec['id']) == 'spear' and x < 64 and abs(y-(161.-x*.31)) < 5.


def part_order(spec):
    if spec['id'] == 'mio':
        return ['farFoot','nearFoot','hem','torso','action']
    return PART_ORDER + ['action'] if spec['id'] == 'toudou' else PART_ORDER


def build_parts(spec, im):
    parts_order = part_order(spec)
    W, H = im.size
    px = im.load()
    alpha = [[px[x, y][3] for x in range(W)] for y in range(H)]

    visible = {p: [[False] * W for _ in range(H)] for p in parts_order}
    owner = [[None] * W for _ in range(H)]
    hem, split, knee, footCut, xr, pip = spec['hem'], spec['split'], spec['knee'], spec['footCut'], spec['xr'], spec['pip']

    for y in range(H):
        for x in range(W):
            if alpha[y][x] == 0:
                continue
            part = named_part(spec, x, y)
            if part is not None:
                pass
            elif 140 <= y < (im.height if spec['id'] in ('toudou','enemyCaptain') else 250):
                part = 'torso'
                side = split(x, y)
                lo, hi = xr[side]
                if lo <= x < hi and y >= hem(x) and not locked_weapon(spec, x, y):
                    if pip is not None and x >= pip(y) and y <= spec.get('bowEnd',208):
                        part = 'torso'          # bow stays on the torso layer
                    elif y >= footCut[side]:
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
        # Fill region: visible pixels plus hidden overlap zones.  A part may only
        # grow into pixels owned by a part drawn LATER (an occluder in the source
        # painting), never into another part's exposed paint or empty space, so
        # recomposing all parts at rest reproduces the source pixel for pixel.
        F = [[False] * W for _ in range(H)]
        my = order[p]
        for y in range(H):
            for x in range(W):
                if not V[y][x]:
                    continue
                F[y][x] = True
                if p == 'action':
                    continue
                if p in ('torso','hem'):
                    if p == 'torso' and spec['id'] not in ('toudou','mio'):
                        continue
                    # Hide paint joins at the sleeve root, inside the existing
                    # silhouette only. Do not grow into empty background.
                    for yy in range(max(0,y-5),min(H,y+6)):
                        for xx in range(max(0,x-4),min(W,x+5)):
                            target = owner[yy][xx]
                            if target == 'action' and ((spec['id']=='toudou' and yy < 190 and xx < 47) or
                                                         (spec['id']=='mio' and 75 < yy < 158 and xx < 106)):
                                F[yy][xx] = True
                            if p == 'hem' and target == 'torso' and 170 <= yy < 189:
                                F[yy][xx] = True
                    continue
                side = 'far' if p.startswith('far') else 'near'
                lo, hi = xr[side]

                def claim(xx, yy):
                    if 0 <= xx < W and 0 <= yy < H:
                        o = owner[yy][xx]
                        # Occluded cloth may bridge a joint, but never grow a moving
                        # leg under the torso-owned bow: that fill becomes a stray sliver.
                        if pip is not None and o == 'torso' and 140 <= yy <= spec.get('bowEnd',208) and xx >= pip(yy):
                            return
                        if spec['id'] == 'toudou' and o == 'action' and not (39 <= xx <= 60 or 104 <= xx <= 119):
                            return
                        if locked_weapon(spec, xx, yy):
                            return
                        if spec.get('maskId',spec['id']) in ('sword', 'spear', 'toudou','mio','enemyCaptain') and abs(xx-x) > 3:
                            return
                        if o is not None and order[o] > my:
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
                else:  # foot
                    for yy in range(max(0, y - 6), y + 1):
                        for xx in range(lo, min(hi + 6, W)):
                            claim(xx, yy)

        # Nearest-visible-pixel propagation inside F (8-neighbour BFS).
        col = [[None] * W for _ in range(H)]
        dq = deque()
        for y in range(H):
            for x in range(W):
                if V[y][x]:
                    rr, gg, bb, aa = im.getpixel((x, y))
                    col[y][x] = (rr, gg, bb, aa)
                    dq.append((x, y))
        while dq:
            x, y = dq.popleft()
            c = col[y][x]
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)):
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
            raise SystemExit('empty part ' + p)
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        img = Image.new('RGBA', (x1 - x0 + 1, y1 - y0 + 1), (0, 0, 0, 0))
        ip = img.load()
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if V[y][x]:
                    ip[x - x0, y - y0] = im.getpixel((x, y))
                elif F[y][x] and col[y][x] is not None:
                    rr, gg, bb, aa = col[y][x]
                    ip[x - x0, y - y0] = (rr, gg, bb, min(255, aa))
        parts[p] = {'img': img, 'x': x0, 'y': y0, 'w': img.width, 'h': img.height,
                    'fill': sum(1 for yy in range(y0, y1 + 1) for xx in range(x0, x1 + 1)
                                if F[yy][xx] and not V[yy][xx] and col[yy][xx] is not None)}
    return parts

def pack(spec, parts, out_path):
    pad = 2
    items = [(p, parts[p]) for p in part_order(spec)]
    W = 1 + sum(it[1]['w'] + pad for it in items) + 8
    # two rows: big torso row and legs row if it gets too wide
    total_w = sum(it[1]['w'] + pad for it in items) + pad
    max_h = max(it[1]['h'] for it in items)
    if total_w <= 520:
        rows = [items]
    else:
        rows = [items[:4], items[4:]]
    AW = max(sum(it[1]['w'] + pad for it in r) + pad for r in rows)
    AH = sum(max(it[1]['h'] for it in r) + pad for r in rows) + pad
    atlas = Image.new('RGBA', (AW, AH), (0, 0, 0, 0))
    meta = {}
    cy = pad
    for r in rows:
        cx = pad
        rh = max(it[1]['h'] for it in r)
        for name, pt in r:
            atlas.paste(pt['img'], (cx, cy))
            meta[name] = {'rect': [cx, cy, pt['w'], pt['h']],
                          'pivot': [spec['joints'][pivot_name(name, spec)] [0] - pt['x'],
                                    spec['joints'][pivot_name(name, spec)][1] - pt['y']]}
            cx += pt['w'] + pad
        cy += rh + pad
    atlas.save(out_path, format='WEBP', lossless=True, method=6)
    return meta, atlas

def pivot_name(part, spec):
    side = 'far' if part.startswith('far') else 'near'
    if part in ('hem', 'action'):
        return part
    if part == 'torso':
        return 'pelvis'
    if part.endswith('Thigh'):
        return side + 'Hip'
    if part.endswith('Shin'):
        return side + 'Knee'
    return side + 'Ankle'

def recompose(spec, parts, W, H):
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for p in part_order(spec):
        pt = parts[p]
        out.alpha_composite(pt['img'], (pt['x'], pt['y']))
    return out

def main():
    args = sys.argv[1:]
    out_dir = HERE
    preview_dir = None
    if '--out' in args:
        out_dir = Path(args[args.index('--out') + 1])
    if '--preview' in args:
        preview_dir = Path(args[args.index('--preview') + 1])
        preview_dir.mkdir(parents=True, exist_ok=True)

    selected = set(args[args.index('--only')+1:]) if '--only' in args else None
    meta_all = json.loads((out_dir / 'atlas.json').read_text(encoding='utf-8')) if selected else {}
    for spec, loader in ((HERO, load_hero), (ARCHER, load_archer11),
          (BOW_CARRY, lambda: carry_cell('ally-bow-motion.webp')),
          (BOW_TEN, lambda: carry_cell('ally-archer-face-10.webp')),
          (SWORD, lambda: load_melee('sword')), (SPEAR, lambda: load_melee('spear')),
          (ENEMY_SWORD, lambda: Image.open(SPRITES/'enemy_ashigaru.webp').convert('RGBA')),
          (ENEMY_SPEAR, lambda: Image.open(SPRITES/'enemy_spearman.webp').convert('RGBA')),
          (TOUDOU, lambda: Image.open(SPRITES/'officer_toudou.webp').convert('RGBA')),
          (MIO, lambda: Image.open(SPRITES/'officer_mio.webp').convert('RGBA')),
          (CAPTAIN, lambda: Image.open(SPRITES/'enemy_captain.webp').convert('RGBA')),
          (RED_ARCHER, load_red_archer)):
        if selected and spec['id'] not in selected:
            continue
        im = loader()
        parts = build_parts(spec, im)
        atlas_name = spec.get('file', 'gait-%s.webp' % spec['id'])
        meta, atlas = pack(spec, parts, SPRITES / atlas_name)
        recomposed = recompose(spec, parts, im.width, im.height)
        # Pixel check: visible pixels of the recomposition must equal the source art.
        src_px = im.load(); rec_px = recomposed.load()
        mism = 0; total = 0
        for y in range(im.height):
            for x in range(im.width):
                a = src_px[x, y]; b = rec_px[x, y]
                if a[3] == 0 and b[3] == 0:
                    continue
                total += 1
                # Semi-transparent rim pixels blend over the hidden fill underneath,
                # which only changes sub-pixel edge blending; opaque paint must match.
                if a[3] == 255 and (b[3] != 255 or a[:3] != b[:3]):
                    mism += 1
                elif a[3] < 255 and b[3] < a[3]:
                    mism += 1
        joints_draw = {k: [round((v[0] - spec['origin'][0]) * spec['scale'], 4),
                           round((v[1] - spec['origin'][1]) * spec['scale'], 4)]
                       for k, v in spec['joints'].items()}
        meta_all[spec['id']] = {
            'image': atlas_name,
            'atlasSize': list(atlas.size),
            'origin': list(spec['origin']),
            'scale': spec['scale'],
            'parts': meta,
            'joints': {k: list(v) for k, v in spec['joints'].items()},
            'jointsDraw': joints_draw,
            'bytes': (SPRITES / atlas_name).stat().st_size,
        }
        print(spec['id'], 'atlas', atlas.size, 'bytes', meta_all[spec['id']]['bytes'],
              'recompose mismatch px', mism, '/', total,
              {p: parts[p]['fill'] for p in part_order(spec)})
        if preview_dir is not None:
            bg = Image.new('RGBA', im.size, (60, 62, 78, 255))
            bg.alpha_composite(recomposed)
            bg.resize((im.width * 2, im.height * 2), Image.LANCZOS).convert('RGB').save(
                preview_dir / ('rest_%s.png' % spec['id']))
            ab = Image.new('RGBA', atlas.size, (60, 62, 78, 255))
            ab.alpha_composite(atlas)
            ab.resize((atlas.width * 2, atlas.height * 2), Image.LANCZOS).convert('RGB').save(
                preview_dir / ('atlas_%s.png' % spec['id']))
            for p in part_order(spec):
                pt = parts[p]
                sheet = Image.new('RGBA', (pt['w'] + 8, pt['h'] + 8), (40, 110, 70, 255))
                sheet.alpha_composite(pt['img'], (4, 4))
                sheet.resize((sheet.width * 3, sheet.height * 3), Image.NEAREST).convert('RGB').save(
                    preview_dir / ('%s_%s.png' % (spec['id'], p)))

    (out_dir / 'atlas.json').write_text(json.dumps(meta_all, indent=1), encoding='utf-8')
    print('wrote', out_dir / 'atlas.json')

if __name__ == '__main__':
    main()
