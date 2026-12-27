// Original side elevations for the bench. Drawn in layers so the same chassis,
// armor, charm and companion survive both the fitting preview and the test lane.
// No external assets, document globals or Three.js dependencies.
let serial=0
function local(svg) {
  const p='dock'+(++serial)+'-'
  return svg.replaceAll('id="','id="'+p).replaceAll('href="#','href="#'+p).replaceAll('url(#','url(#'+p)
}
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const gradient=(id,colors,axis='x2="0" y2="1"')=>`<linearGradient id="${id}" ${axis}>${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`
const glow=(id,color)=>`<radialGradient id="${id}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`
const bolts=(pairs,color='#ecd4a2')=>`<g fill="${color}" stroke="#312827" stroke-width="2">${pairs.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.5"/>`).join('')}</g>`
function defs() {
  return `<defs>
  ${gradient('sky',['#355465','#bf9674','#ffba68','#f5d99e'])}
  ${gradient('shade',['#141f23','#243137','#171e21'])}
  ${gradient('floor',['#994f32','#49362d','#282525','#181d20'])}
  ${gradient('wood',['#70442d','#372b27','#222124'])}
  ${gradient('steel',['#dac498','#858573','#464e4d','#272d2d'])}
  ${gradient('bronze',['#f9c779','#a3663a','#76482f','#462e25'])}
  ${gradient('green',['#bcba94','#746e52','#665338','#3d372b'])}
  ${gradient('light',['#fff2b7','#e1b777','#9b754e'])}
  ${gradient('paint',['#df874a','#bc582f','#7c361e','#4a2d28'])}
  ${gradient('plate',['#d6d4aa','#809892','#46605e','#2a3d3e'])}
  ${gradient('glass',['#24353c','#344c55','#997654','#ffbd78'],'x1=".15" y1="0" x2=".92" y2=".85"')}
  ${gradient('rim',['#95855a','#655646','#372d26'])}
  ${gradient('rubber',['#49423b','#272728','#171a1d'])}
  ${glow('gold','#ffb04d') + glow('sun','#fff3ad')+glow('ink','#111617')+glow('signal','#72ebed')}
  <pattern id="rib" width="9" height="6" patternUnits="userSpaceOnUse"><path stroke="#ffe8bc" opacity=".15" d="M0 1h9"/><path stroke="#242525" opacity=".3" d="M0 4h9"/></pattern>
  <pattern id="rail" width="24" height="22" patternUnits="userSpaceOnUse"><path stroke="#ecac55" stroke-width="10" d="M-5 21 9 0M19 21 33 0"/></pattern>
  <pattern id="rust" width="82" height="49" patternUnits="userSpaceOnUse">
    <path fill="#311f1a" opacity=".47" d="m3 2 6 4 7-3-1 6-5 2L6 9zm34 29 15 2-4 3-8-2-9 7-1-5zm-21-7 4-2 5 1-2 3zm42-12 9 4-7-1z"/>
    <path fill="#f5c786" opacity=".6" d="m35 40 13-4-7 4zm20-21 13-1-1 1zm-52-7 12-2-2 2z"/>
  </pattern>
  <g id="wheel">
    <circle r="65" fill="url(#rubber)" stroke="#13181b" stroke-width="4"/>
    <circle r="63" stroke="#17191c" stroke-width="8" fill="none" stroke-dasharray="15 6"/>
    <path d="M-58-12 A59 59 0 0 1 58-12" stroke="#ffda8e" stroke-width="3" fill="none" opacity=".35"/>
    <g stroke="#1a1d1e" stroke-width="3" fill="none"><circle r="54"/><circle r="47" stroke-dasharray="3 7"/></g>
    <circle r="40" stroke="#533e2c" stroke-width="3" fill="url(#steel)"/>
    <circle r="33" fill="url(#rim)" stroke="#372923" stroke-width="4"/>
    ${repeat(8,i=>`<g transform="rotate(${i*45})"><path d="M-6-30H6L3-21h-6z" fill="#252729"/><circle cy="-17" r="2.7" fill="#d8bd8e"/></g>`)}
    <circle r="12" fill="url(#bronze)" stroke="#2c2422" stroke-width="3"/>
    <path d="M-7-2 -4-7 3-8 7-2 2 6-4 6z" fill="#695a4b"/><path d="M-7 0-4-7 4-7" fill="none" stroke="#ffdd91" stroke-width="2.4"/>
    <path d="M-52 30 Q-36 56-14 56l-7-5-8-4-3 2-8-9-5 1zM22 49l8-8 7-1 4-5 5-2-7 12z" fill="#8b5e38" opacity=".52"/>
  </g>
  <g id="crate" stroke="#372721" stroke-width="3"><path fill="url(#wood)" d="M0 0h104v69H0z"/><path stroke="#211c1d" d="M0 19h104M0 48h104"/><path fill="#835638" d="M7 59 88 3h12v8L18 67H7z"/>
    <path fill="url(#bronze)" d="M0 0h10v69H0zm94 0h10v69H94z"/><path stroke="#edb675" d="M2 0h99"/></g>
  </defs>`
}

function harbor() {
  return `<path fill="url(#shade)" d="M0 0h960v552H0z"/>
  <path fill="url(#sky)" d="M90 0H889V419H90z"/>
  <ellipse fill="url(#sun)" cx="719" cy="268" rx="260" ry="233"/>
  <path fill="#fff0b3" d="M682 224a43 43 0 1 0 86 0 43 43 0 1 0-86 0" opacity=".87"/>
  <path fill="#ffce8b" opacity=".61" d="m121 106 216-7-51 7 183 4-301 4zm375 65 146-7-26 6 145 4-235 4zm126 32 128-7 47 6-69 6zm-384-25 92-6 59 11-197 3z"/>
  <path fill="#ab7661" d="M74 297 193 152 234 194 284 163 325 190 344 191 389 236 480 200 563 247 595 241 642 268 820 196 936 225V426H70z"/>
  <path fill="#815f50" d="M65 173 194 233 241 218 293 254 308 245 365 286 417 267 497 309 527 291 590 322 645 292 668 300 786 266 884 220V422H71z"/>
  <path fill="#675246" d="M112 328v-37h243v29h51v-53h12v56h132v-32h36v17h85v-12h37v20h48v-38h85v-22h48v148H112z"/>
  <g fill="#433d38" stroke="#433d38"><path d="M250 195v-85h8v119l-4 21zm-27-66h62v4h-62zM230 144h47v3h-47zM430 275v-98h5v102zm-17-88h42v3h-42z"/>
  <path fill="none" stroke-width="2.5" d="M140 74 Q188 149 225 130 Q361 217 413 188Q519 239 595 184M260 143Q297 193 430 187M595 184Q772 261 887 48"/>
  <path d="M763 172h52v40l-24 19-28-19zm-7-5 33-16 32 16zm11 44h5l-4 83h-6zm37 0h6l6 78h-5z"/>
  <path stroke-width="3" fill="none" d="M768 232l43 36M767 267l42-35"/>
  <path d="M606 298v-55h9v56h10v-87h8v88h11v-12h30v41h-84v-31z"/>
  <path stroke="#c98c58" fill="none" stroke-width="3" d="M765 210v-36l41-1m-182 41h7m-25 30h8"/></g>
  <path fill="#403225" d="M142 350v-66l40-31 51 28v73h44v-73h59v68h44v-21h255v-34l54-35 41 34v55h11v-38h66v41h24v-93h37v146H140z"/>
  <path stroke="#372825" stroke-width="6" fill="none" d="m120 292 63-39 58 32m384 9 63-38 47 39"/>
  <path fill="#ffcd72" d="M164 295h11v14h-11zm20 0h13v14h-13zm465 4h17v14h-17zm26 1h10v13h-10zm76 21h30v7h-30z"/>
  <path fill="url(#floor)" d="M0 389h960v163H0z"/>
  <path fill="#f9b560" opacity=".27" d="M176 389h681l78 95-389 3-275-17-215 15z"/>
  <path stroke="#201c1c" opacity=".7" stroke-width="3" d="M0 492h960M0 536h960M164 459 60 552M623 437l66 115M770 438l141 114M427 435l-21 117"/>
  <path fill="#d38a45" opacity=".34" d="M210 449 70 544h38l126-95zm516 11 82 84h29l-96-84zM29 506l162-2-33 3zm710-5 94 5-13-5zm-370 28 127-6 75 4-112-1z"/>`
}

function structure() {
  return `<path fill="#172125" d="M0 0h960v77L625 61 314 91 0 119zM0 50l80 4 19 40 34 9v309H0zM840 0h120v413H833V94z"/>
  <path stroke="#493528" stroke-width="17" d="M103 77v338M844 65v348M43 164l235-99M858 184 719 55M62 93 879 44"/>
  <path fill="url(#wood)" d="M118 96h31v330h-31zm705-22h28v351h-28zM0 40 960 2v25L0 86z"/>
  <path stroke="#cd8551" stroke-width="3" d="M149 129v282M823 120v286M131 96 833 52M155 133l111-55m485-5 71 75"/>
  <path stroke="#192224" stroke-width="4" fill="none" d="M10 38Q352 205 571 31M528 14Q684 167 857 30M68 81Q96 305 141 92"/>
  <path stroke="#10181c" stroke-width="5" fill="none" stroke-dasharray="8 2" d="M194 90v129M205 90v132"/>
  <path fill="none" stroke="#3b322d" stroke-width="7" d="M191 218h19l-1 12-10 5q-13 7-3 16t15-6"/>
  <g stroke="#503d2e" stroke-width="6"><path d="M4 209h116M0 280h120M848 162h112m-113 83h113"/></g>
  ${repeat(6,i=>`<path fill="url(#steel)" opacity=".78" d="M${854+i*16} ${214-(i%3)*9}h12v${28+(i%3)*9}h-12z"/>`)}
  <path fill="url(#paint)" d="M22 200v-37h9v-14h17v14h9v37zm52 0v-42h16v42zm798 93h59v101h-59z"/>
  <path fill="url(#bronze)" d="M24 221h48v52H24zm838 101h77v8h-77zm0 43h77v7h-77z"/>
  <use href="#crate" transform="translate(26 330) rotate(-4)"/><use href="#crate" transform="translate(-14 380) scale(1.1)"/>
  <use href="#crate" transform="translate(865 383) rotate(3)"/>
  <path fill="url(#rail)" opacity=".78" d="M119 301h22v79h-22zm716 0h12v80h-12z"/>
  <ellipse cx="501" cy="127" rx="201" ry="135" fill="url(#gold)" opacity=".49"/>
  <path stroke="#291e1c" stroke-width="4" d="M500 0v85"/>
  <path fill="#493d30" stroke="#1b1f20" stroke-width="4" d="M484 72h32v19l32 17v9h-96v-9l32-17z"/>
  <path fill="#ffda83" d="M457 112h86v7h-86zm29 9h28c-1 18-27 18-28 0z"/>
  <ellipse cx="500" cy="119" fill="url(#sun)" rx="80" ry="28"/>
  <path fill="#ffd483" opacity=".105" d="M459 120h82l304 333H163z"/>
  ${repeat(28,i=>`<circle cx="${235+((i*239)%514)}" cy="${123+((i*127)%204)}" r="${(i*31)%3+.6}" fill="#ffe3a6" opacity=".6"/>`)}`
}

function armorSkin(kind) {
  if(kind==='patch') return `<g stroke="#352b25" stroke-width="4" stroke-linejoin="round">
    <path fill="url(#paint)" d="M207 323l144-12 5 61-153 13zM370 294l184 8-8 104-172-5zM572 310l142-12 40 15-31 40-155 16z"/>
    <path fill="url(#rust)" stroke="none" d="M207 323l144-12 5 61-153 13zM370 294l184 8-8 104-172-5zM572 310l142-12 40 15-31 40-155 16z"/>
    <path fill="url(#green)" d="M372 347l182-14-3 35-178 10zM238 312l72-8 3 23-74 10z"/>
    <path stroke="#f6bd77" stroke-width="3" d="M377 299l171 8m-176 43 177-13m30-22 120-11M206 328l31-3m76-7 33-3"/>
    <path stroke="#ecd49f" d="m645 314-23 34m32-35-23 34"/>
    ${bolts([[216,337],[212,373],[329,362],[338,322],[246,323],[301,315],[382,306],[539,315],[382,391],[531,395],[392,361],[537,349],[584,324],[584,354],[725,320]])}
  </g>`
  if(kind==='shell') return `<g stroke="#142526" stroke-width="4" stroke-linejoin="round">
    <path fill="url(#plate)" d="M174 337q46-76 177-39l32 55-56 22-128 15zM354 301q56-39 211-9l40 76-61 49-151-3-28-42zM555 294q119-57 206 20l-39 55-126 7z"/>
    <path stroke="#e2cca1" fill="none" stroke-width="3" d="M183 333q40-64 162-32m18 2q61-36 195-6m10-3q100-46 185 22"/>
    <path fill="#243839" stroke="none" opacity=".75" d="m388 380 156 7 33-12-30 29-143 1zm-172-21 97-10-6 14-97 10zm423-20 88-8-5 14-91 8z"/>
    ${[204,244,284,363,412,464,516,577,622,666].map((x,i)=>{
      const y=[312,294,292,300,286,282,285,290,281,287][i]
      const h=[54,67,63,92,115,117,108,62,57,49][i]
      return `<path fill="url(#plate)" d="M${x} ${y}l14 0 37 ${h-20}-11 15-16-14z"/>`
    }).join('')}
    ${bolts([[193,340],[256,307],[304,308],[380,315],[403,398],[548,393],[526,304],[573,313],[655,299],[724,319]])}
  </g>`
  return ''
}
// The workshop recognizes existing traits using three old industrial patterns.
// These are presentation only: don't add data to validated version-2 saves.
const patterns={
  KB:['窪戸重工','#ffad5a','M2 18V6l5-3v9l5-9h6l-7 10 10 8h-8l-6-6v6z'],
  SM:['潮目機器','#7fe4dd','M2 8Q6 2 12 6T22 4v5q-3 6-10 2T2 13zM2 16q4-6 10-2t10-2v5q-3 6-10 2T2 21z'],
  HW:['星渡電機','#e4c3ff','M12 1l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM18 2h4v4h-4z']
}
export function armorStamp(part){
  if(!part) return null
  const maker=part.coil?'HW':part.trait==='stubborn'?'KB':['driftwood','feather','corner'].includes(part.trait)?'SM':'KB'
  const [name,color,path]=patterns[maker]
  const model=maker+'-AR-'+(part.recipe==='shell'?'20':'10')
  const serial=String(part.serial).padStart(2,'0')
  const shape=part.recipe==='shell'?'青緑のリブ板':'赤錆の継ぎ板'
  const mark=`<path fill="${color}" d="${path}"/>`
  return {maker,name,model,serial,shape,color,mark}
}
function enamel(stamp,wide){
  const {maker,color,mark,serial}=stamp
  const y=wide?299:320
  return `<g data-enamel="${maker}" transform="translate(406 ${y}) rotate(-2 55 17)">
    <path fill="#1a2629" stroke="#efcd91" stroke-width="2" d="M0 4 4 0H105L109 4V32L105 36H4L0 32Z"/>
    <g transform="translate(9 4) scale(1.15)">${mark}</g>
    <path stroke="${color}" stroke-width="2" d="M43 5V31"/>
    <circle cx="4" cy="18" r="1.6" fill="#e2ce9e"/><circle cx="105" cy="18" r="1.6" fill="#e2ce9e"/>
    <text x="73" y="26" font-family="monospace" text-anchor="middle" font-weight="bold" fill="#fff1c8" font-size="${Math.min(25,Math.floor(74/serial.length))}">${serial}</text>
  </g>`
}
function car({chassis,armor,ribbon,coil},stamp,fitPreview) {
  const wide=chassis==='skiff'
  const wheels=wide?[260,477,683]:[294,666]
  return `<g class="vehicle">
  <ellipse cx="486" cy="463" rx="${wide?347:318}" ry="29" fill="url(#ink)" opacity=".93"/>
  <ellipse cx="486" cy="464" rx="305" ry="13" fill="#131416" opacity=".6"/>
  <g stroke-width="4" stroke-linejoin="round" stroke="#302623">
  <path fill="#252729" d="M218 338h492l8 86-475 5z"/>
  <path fill="url(#steel)" d="M220 383h494v32H220z"/>
  <path fill="url(#steel)" d="M188 374h576v22H188zM204 403l539-2v9l-540 7z"/>
  <path fill="url(#paint)" d="M179 361h57v34h-57z"/>
  <path fill="url(#green)" d="M218 285h151l20 126-50-31-144-10-5-68z"/>
  <path fill="url(#bronze)" d="M202 289h168v16H202zM214 302h22v64h-22z"/>
  <path fill="url(#rib)" d="M243 316h106v40H243z"/>
  <path fill="url(#rust)" stroke="none" d="M209 304h158v69H209z"/>
  <path stroke="#201e1d" stroke-width="8" d="M241 280l-10-86M234 224l-10-14m9 24 5-15"/>
  <path fill="url(#steel)" d="M221 193h21v60h-18zm15 59h13v38h-13z"/>
  <path fill="#202328" d="M218 190h27v9h-27z"/>
  <g transform="translate(261 239) scale(.8 .76)"><use href="#crate"/></g>
  <path fill="url(#green)" d="M236 283l10-18 24-1 21-19 39 6 17-20 31 13v46H239z"/>
  <path stroke="#44352c" d="M271 262l18 13m37-19-18 12"/>
  <path stroke="#d5a86e" d="m241 278 21-13h10m22-17 27 5m14-9 12-8"/>
  <path stroke="#302623" stroke-width="6" d="M271 235l15 56m43-61-14 60"/>
  <path fill="url(#green)" d="M360 398l6-181 15-30 128 3 38 26 44 80-30 119-183-2z"/>
  <path fill="url(#glass)" stroke="#322f2a" stroke-width="9" d="M383 216l106-2 11 67-122 1zm121-3 27 9 35 58-47 1z"/>
  <path fill="none" stroke="#f5bc6b" stroke-width="3" d="M386 222l97-3m23-2 20 8 35 50"/>
  <path stroke="none" fill="#ffe4ac" opacity=".23" d="m386 222 50-1-42 57h-12zm64-1h13l-43 55h-12zM521 229l8 5 16 40-9-2z"/>
  <path fill="url(#bronze)" d="M354 195l12-12 139 1 29 11-8 11-173 5z"/>
  <path stroke="#fde09f" stroke-width="3" d="M364 191l130-2 20 5"/>
  <path fill="url(#steel)" d="M368 179h142v9H368zm11-23h11v24h-11zm109 0h11v24h-11z"/>
  <path fill="url(#rim)" d="M396 157l14-10h52l17 9v22h-83z"/><path stroke="#292722" d="m414 149 3 28m39-28v28"/>
  <path stroke="#584331" stroke-width="3" d="M390 165h95"/>
  <path fill="url(#bronze)" d="M526 247l23-7 9 7-27 9z"/>
  <path fill="#373a39" d="M541 221h16v30h-16z"/>
  <path fill="url(#green)" d="M369 290h155l4 101-153 3z"/>
  <path fill="url(#rust)" stroke="none" d="M374 296h146v96H374z"/>
  <path stroke="#ebbd78" stroke-width="2" d="M375 295l140-2m-129 16h23"/>
  <path stroke-width="7" d="M388 314h24M388 381h34"/>
  <path fill="url(#bronze)" d="M559 287l133 6 50 24 8 53-99 5-90 18-22-46z"/>
  <path fill="url(#green)" d="M560 282l134 6 51 22-188-4-12-13z"/>
  <path fill="#352d27" d="M582 323h72v22h-72z"/>
  ${repeat(5,i=>`<path stroke="#9b8c66" stroke-width="6" d="M${588+i*14} 320l5 23"/>`)}
  <path stroke="#ffe09b" stroke-width="3" d="M558 288l126 5 37 12M206 291h148m17 119h168"/>
  <path fill="url(#rust)" stroke="none" d="M550 289l170 10 21 24v26H560z"/>
  <path fill="none" stroke="#262425" stroke-width="9" d="M727 377l26-8 13-35m-12 38 6-25"/>
  <path fill="url(#steel)" d="M724 380h57v22h-59zM171 386h54v15h-54z"/>
  <path fill="#d39b50" d="M190 344h18v21h-18z"/>
  <path fill="#61311f" d="M725 312h28l4 38h-32z"/>
  ${bolts([[249,315],[340,316],[250,352],[342,350],[383,304],[508,304],[386,379],[514,375],[568,317],[698,319],[186,391],[768,391]])}
  <g${fitPreview&&armor!=='bare'?' class="fitting-plate"':''}>${armorSkin(armor)}</g>
  ${stamp?`<g fill="${stamp.color}" stroke="#262626" stroke-width="2" opacity=".93">
    <path d="M233 310l50-6-16 32-49 6zM293 304l14-2-16 32-14 2z"/>
    <path d="M630 305l61-4-18 36-61 3zM701 301l14 1-16 34-15 1z"/>
    <path opacity=".72" stroke="none" fill="url(#rust)" d="M633 304h61v34h-76zM232 310h48v30h-57z"/>
  </g>`:''}
  ${wide?`<g stroke="#26302d">
    <path d="M191 300l-25-17h-11v31l19 45 19-10zM741 357l25-74h11v44l-18 30z" fill="url(#plate)"/>
    <path stroke-width="6" d="M185 290l-20-5m585 44 22-38"/>
    <path fill="url(#plate)" d="M193 346l-21-44-9 8 13 45-22 25h28l21-29zM755 362l16-69 11 14-7 35 22 20 7 25-36 1z"/>
    <path fill="#243639" d="M428 302h63l5 31-64 2z"/><path stroke="#ecc17e" stroke-width="2" d="M432 305h53m-47 27h54"/>
    <path stroke-width="2" stroke="#ecc17e" d="M179 337l-8-29m593 24 8-27"/>
    <path fill="url(#plate)" d="M198 286l-1-74-20-26 14-10 24 28 2 82z"/>
    <path stroke="#e7c480" stroke-width="3" d="M179 182l9-5 23 26M203 207v66"/>
  </g>`:''}
  ${coil?`<g fill="none" stroke-linejoin="round"><path stroke="#36231b" stroke-width="10" d="M360 310l-13-47-1-29 17-14 15-1"/><path stroke="#ba6834" stroke-width="6" d="M360 310l-13-47-1-29 17-14 15-1"/><path stroke="#fdbe6f" stroke-width="2" d="M359 308l-14-46-1-29 17-15 15-1"/></g>`:''}
  ${wide?`<path fill="url(#plate)" d="m153 372 44-34 145 4 37 36h184l47-35 118 1 67 31-26 43H178z"/>
    <path stroke="#1e2b2b" stroke-width="11" d="M201 403h546"/><path stroke="#e6ca8c" stroke-width="3" d="M161 373l39-30h139l39 39h192l41-34h110l61 25"/>
    <path fill="url(#rust)" stroke="none" d="M176 375h594v37H176z"/>`
    :`<path fill="url(#steel)" d="M366 402h192v21H366z"/><path fill="url(#rail)" stroke="none" d="M397 405h141v15H397z"/>`}
  ${wheels.map(x=>`<g transform="translate(${x} 408) scale(${wide?.93:1})">
    <use href="#wheel"/>
    <path stroke="#1a1f21" fill="${wide?'url(#plate)':'url(#green)'}" d="M-85-10l11-46 33-18 84-1 36 23 8 39-15 3-11-30-25-15-72 1-24 13-9 34z"/>
    <path stroke="#e2c686" fill="none" stroke-width="2.6" d="M-81-11l11-42 31-17 79-1 34 22"/>
    ${bolts([[-62,-46],[58,-48]])}
  </g>`).join('')}
  <path stroke="#312420" stroke-width="5" fill="url(#light)" d="M733 318h20l3 21h-23z"/>
  <ellipse cx="752" cy="330" fill="url(#gold)" stroke="none" rx="46" ry="35" opacity=".78"/>
  <path stroke="#ffe3a5" stroke-width="5" d="M739 322h13"/>
  ${ribbon?`<path stroke="#642c26" stroke-width="2" fill="#c2492b" d="m372 192-56-12-20 10 12 2-5 8 22-8 44 7zM366 191l-48 12-25 15 11-1-3 9 26-19 44-8z"/>`:''}
  </g>
  ${stamp?enamel(stamp,wide):`<g font-family="monospace" font-weight="bold" text-anchor="middle" fill="#f1d9a4" opacity=".85">
  <text x="${wide?462:458}" y="${wide?327:armor==='bare'?362:364}" font-size="${wide?24:armor==='bare'?38:27}" transform="rotate(-2 458 333)">${wide?'06':'01'}</text></g>`}
  </g>`
}

function friend(active) {
  return `<g transform="translate(840 437) rotate(${active?-5:4})" stroke="#172329" stroke-width="4" stroke-linejoin="round">
  <ellipse cx="0" cy="52" rx="75" ry="12" fill="url(#ink)" stroke="none"/>
  <g fill="#34474c"><path d="M-31 13l-7 28H-4l-1-22zM23 13l13 23-26 7-8-32z"/>
  <path fill="url(#plate)" d="M-35 4l-5 31-14 3v12h48V34L-16 7zm40 7 6 24-7 2v12h46V37l-14-5L31 2z"/>
  <path fill="#436170" d="M-35-15 23-14 35 14 8 34l-27-1-20-18z"/>
  <circle cx="-3" cy="13" r="11" fill="url(#bronze)"/>
  <path fill="url(#steel)" d="M-44-4q-19-26-5-48t40-20h18q25 0 35 20t-3 41Q0 7-44-4z"/>
  <path fill="#183139" d="M-40-22q-3-22 13-24l44-1q14 2 13 19t-16 18l-40-1q-12 0-14-11z"/>
  <path fill="url(#light)" d="M-50-36q-4-44 45-45t54 40l-7 9-9-11-61-4-12 5-4 13z"/>
  <path stroke="#b28448" fill="none" d="M-4-79v31m-28-11 7-11"/>
  <path stroke-width="5" d="M25-73l8-18"/><circle fill="#ef8840" cx="35" cy="-93" r="6"/>
  <path fill="url(#bronze)" d="M-56-35h12v23h-12zM39-36h13v22H39z"/>
  <g class="blink" stroke="none" fill="#8af7ee"><rect x="-22" y="-36" rx="4" width="9" height="${active?19:14}"/><rect x="3" y="-36" rx="4" width="9" height="${active?19:14}"/></g>
  <ellipse fill="url(#signal)" stroke="none" cx="-6" cy="-25" rx="40" ry="22" opacity=".35"/>
  <path fill="url(#plate)" d="M-39 4l-15 9-7-14-12 2 8 27 16 2 16-13zM32-2l18 9 1 22-14-2-1-10-8-3z"/>
  </g></g>`
}
export function garageArt(profile,opts={}) {
  return local(`<svg aria-hidden="true" focusable="false" viewBox="${opts.fitFocus?'106 166 748 309':'0 0 960 552'}" xmlns="http://www.w3.org/2000/svg">${defs()}${harbor()}${structure()}${car(profile,opts.stamp,opts.fitPreview)}${friend(opts.active)}
    <path fill="#171c1e" d="m0 477 54 6 20 17 41 4 27 48H0zm960-15-74 18-23 32-30 4-12 36h139z"/>
    <path stroke="#63503e" fill="none" stroke-width="6" d="M0 491q78 12 69 54M920 487q-43 11-48 66"/>
    <path fill="#efb45e" opacity=".36" d="m203 478 63-4-27 5zm163 11 62-3-51 5zm200-12 76-5-41 5zm-99 33 51-4-17 4zm192-23 41-3-9 5z"/>
    </svg>`)
}
