"""Export the game GIS bake as an offline vector sheet and a town index."""
from pathlib import Path
import csv, json, math, re
from html import escape

data=Path('assets/map/plan')
out=Path('docs/review/city')
out.mkdir(parents=True,exist_ok=True)
def read(name):
    return json.loads((data/(name+'.json')).read_text('utf8'))

city=read('city')
towns=city['areas']
colors=['#53debc','#ffbd52','#89b7e7']
fills=['#207f70','#946329','#284768']
names=['建物あり','建築予定','広域計画']
totals=[sum(t[4][i] for t in towns) for i in range(3)]
with (out/'areas.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.writer(f,lineterminator='\n')
    writer.writerow(['町丁・字等コード','町名',*names,'計'])
    for code,name,x,z,counts,parts in towns:
        writer.writerow([code,name,*counts,sum(counts)])
    writer.writerow(['','所沢市 合計',*totals,sum(totals)])

s,c=math.sin(math.pi/30),math.cos(math.pi/30)
def north(x,z):
    return s*x+c*z,-c*x+s*z
def rings(parts):
    for part in parts:
        yield from part
def points(parts):
    for ring in rings(parts):
        for i in range(0,len(ring),2):
            yield north(*ring[i:i+2])
def path(rows):
    return ''.join('M'+' '.join(map(str,r))+'Z' for r in rows)
xs,ys=zip(*(pt for t in towns for pt in points(t[5])))
w,h=4200,2970
k=min(4020/(max(xs)-min(xs)),2390/(max(ys)-min(ys)))
cx=w/2-k*(max(xs)+min(xs))/2
cy=1440-k*(max(ys)+min(ys))/2
def put(x,z):
    e,d=north(x,z)
    return round(cx+k*e),round(cy+k*d)
def transform(scale=1):
    return f'matrix({k*s/scale} {-k*c/scale} {k*c/scale} {k*s/scale} {cx} {cy})'

svg=[]
add=svg.append
add(f'''<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="1018" viewBox="0 0 {w} {h}" lang="ja">
<title>所沢市 街区計画図 ｜ 僕、アルバイトォォ！3D</title>
<desc>ゲーム制作向けの仮区画。町丁・字等の境界と道路・鉄道を基に作成。地籍や行政の建設事業を示すものではありません。</desc>
<defs>
  <pattern id="grid" width="{500*k}" height="{500*k}" x="{cx}" y="{cy}" patternUnits="userSpaceOnUse">
    <path d="M 0 {500*k} V 0 H {500*k}" fill="none" stroke="#294055" stroke-width="2"/>
  </pattern>
  <style>
    text {{font-family:"Yu Gothic","Meiryo",sans-serif;fill:#e9f2fc;font-weight:600}}
    .muted {{fill:#a3bbcf}}
    .tag {{fill:#fbc36c;letter-spacing:4px}}
    .area {{paint-order:stroke;stroke:#081825;stroke-width:9px;stroke-linejoin:round;text-anchor:middle}}
  </style>
</defs>
<rect width="{w}" height="{h}" fill="#091b2b"/>
<rect x="56" y="220" width="4088" height="2450" fill="url(#grid)" stroke="#577388" stroke-width="2"/>
<text x="70" y="80" class="tag" font-size="32">僕、アルバイトォォ！3D　／　街づくり資料　　01</text>
<text x="66" y="174" font-size="80" letter-spacing="8">所沢市 街区計画図</text>
<text x="4118" y="88" text-anchor="end" class="muted" font-size="31">ゲーム内の制作区画　　町境は令和2年国勢調査に準拠</text>
<text x="4118" y="172" text-anchor="end" font-size="60">{len(towns)} 町丁・字　　{sum(totals):,} 街区</text>
<g transform="{transform()}" fill="#10283c" fill-rule="evenodd">''')
for t in towns:
    add(f'<path d="{path(rings(t[5]))}"/>')
add('</g>')
for file,scale in [('outer',1),('local',city['scale'])]:
    add(f'<g transform="{transform(scale)}" fill-rule="evenodd" stroke-linejoin="round" stroke-width="{.95*scale/k}">')
    for i,serial,state,*part in read(file):
        code,name=towns[i][:2]
        label=f'{name}　{code[5:]}-{serial:03d}　{names[state]}'
        add(f'<path fill="{fills[state]}" stroke="{colors[state]}" d="{path(part)}"><title>{escape(label)}</title></path>')
    add('</g>')
add(f'<g transform="{transform()}" fill="none" stroke="#d2e1e9" stroke-width="{2.1/k}" stroke-linejoin="round" pointer-events="none">')
for t in towns:
    add(f'<path d="{path(rings(t[5]))}"/>')
for r,color in [(2000,colors[1]),(500,colors[0])]:
    edge=path([[-r,-r,r,-r,r,r,-r,r]])
    add(f'<path d="{edge}" stroke="#091b2b" stroke-width="{7/k}"/>')
    add(f'<path d="{edge}" stroke="{color}" stroke-width="{4/k}" stroke-dasharray="{22/k} {11/k}"/>')
add('</g>')
blocks=[(cx-26,cy-26,cx+26,cy+26)]
add(f'<circle cx="{cx}" cy="{cy}" r="16" fill="#fb654c" stroke="white" stroke-width="5"><title>店前</title></circle>')
add('<g class="area" pointer-events="none">')
def spans(t):
    u,v=zip(*points(t[5]))
    return (max(u)-min(u))*(max(v)-min(v))
seen=set()
for t in sorted(towns,key=spans,reverse=True):
    name=re.sub('^大字','',t[1])
    name=re.sub('([一二三四五六七八九十]+)丁目$',r'\1',name)
    if name in seen:continue
    x,y=put(t[2],t[3])
    size=33 if spans(t)>500000 else 26
    hw=(len(name)+.4)*size/2
    hh=size*.69
    if any(x+hw>a and x-hw<b and y+hh>u and y-hh<v for a,u,b,v in blocks):continue
    blocks.append((x-hw,y-hh,x+hw,y+hh));seen.add(name)
    add(f'<text x="{x}" y="{y+size*.33:.0f}" font-size="{size}">{escape(name)}</text>')
add(f'''</g>
<g transform="translate(198 322)">
<text text-anchor="middle" font-size="42">N</text>
<path d="M0 20 L31 132 L0 113 L-31 132Z" fill="white"/>
<path d="M0 25 L0 111 L27 125Z" fill="#78a6cc"/>
</g>
<g transform="translate(3440 2515)">
<text y="-37" class="muted" font-size="30">概算縮尺　／　格子 500 m</text>
<rect width="{2000*k}" height="15" fill="#f0f7fa"/>
<rect x="{1000*k}" width="{1000*k}" height="15" fill="#6894b2"/>
<text y="60" font-size="28">0</text><text x="{1000*k}" y="60" text-anchor="middle" font-size="28">1</text>
<text x="{2000*k}" y="60" text-anchor="end" font-size="28">2 km</text></g>''')
for i in range(3):
    x=82+i*605
    add(f'<rect x="{x}" y="2721" width="43" height="43" fill="{fills[i]}" stroke="{colors[i]}" stroke-width="4"/>')
    add(f'<text x="{x+68}" y="2758" font-size="43">{names[i]}　{totals[i]:,}</text>')
add('''<text x="4116" y="2756" font-size="35" text-anchor="end">朱点　店前　　　破線　詳細 1 km 四方 ／ 広域 4 km 四方　　　白線　町丁・字境界</text>
<text x="75" y="2838" font-size="32" class="muted">区画はゲーム用の推定。公園・緑地などを含みます。町名は一部省略。各区画の番号は図形にカーソルを合わせると表示されます。</text>
<text x="75" y="2911" font-size="27" class="muted">出典　国土地理院 最適化ベクトルタイルを加工　／　『国勢調査町丁・字等別境界データセット』（CODH作成）「令和2年国勢調査町丁・字等別境界データ」（e-Stat）を加工　doi:10.20676/00000450　CC BY 4.0　https://creativecommons.org/licenses/by/4.0/</text>
</svg>''')
(out/'city-plan.svg').write_text('\n'.join(svg)+'\n','utf8')
print('town labels',len(seen),'blocks',sum(totals))
