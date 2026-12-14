// A small illuminated landscape, designed at 360 × 65 CSS pixels.
export const frontispiece=`<svg class="ij-woodcut" aria-hidden="true" viewBox="0 0 360 65" preserveAspectRatio="none">
 <defs>
  <linearGradient id="ij-hill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#829858"/><stop offset="1" stop-color="#405740"/></linearGradient>
  <path id="ij-fir" d="M0 0l-4 9 2-1-5 8 3-1-5 8 8-1v5h2v-5l8 1-5-8 3 1-5-8 2 1z"/>
  <g id="ij-tower" stroke="#654d32" stroke-width=".8" stroke-linejoin="round">
   <path fill="#fbe7b3" d="M-5 1H5L6 22H-6Z"/><path fill="#c49663" stroke="none" d="M1 2H5L6 22H1Z"/>
   <path fill="#9a4739" d="M-7 2Q-2-3 0-13Q2-3 7 2Z"/>
   <path d="M0 6v4" stroke-width="2"/>
  </g>
 </defs>
 <circle cx="275" cy="29" r="20" fill="#e5ae4e" opacity=".82"/>
 <path fill="#9fa77e" opacity=".6" d="M4 50l50-24 17 9 29-17 39 23 54-19 14 8 31-16 29 20 36-11 53 20v21H4Z"/>
 <path fill="#f9ecd1" d="M81 29l19-11 16 10-10-3-4 3-4-5-6 5-2-2Z M217 25l21-11 17 13-12-6-2 4-6-7-4 6-3-3Z"/>
 <path d="M0 44Q58 23 126 44T259 38T360 41V64H0Z" fill="#7d9982"/>
 <path d="M58 53Q165 47 249 49L222 65H78" fill="#b5c5a0"/>
 <path fill="none" stroke="#f2e7b1" d="M130 53h36m-8 3h28m-75 2h40m47-6h12"/>
 <g transform="translate(238 26)"><use href="#ij-tower"/><use href="#ij-tower" transform="translate(-16 8) scale(.8)"/><use href="#ij-tower" transform="translate(13 4) scale(.88)"/>
 <path fill="#e5bf83" stroke="#725335" d="M-19 26V14h4v3h4v-3h4v3h4v-3h4v3h4v-3h4v3h4v-3h4v12Z"/>
 <path fill="#543e30" d="M-5 26v-4a3 3 0 0 1 6 0v4Z"/><path stroke="#725335" d="M0-12v-12"/><path fill="#9c3932" d="M0-24q6 4 13 1l-4 4 3 2-12-1Z"/></g>
 <path fill="url(#ij-hill)" d="M0 42Q58 39 104 59Q141 68 189 54T282 45T360 33V65H0Z"/>
 <path fill="#edd39a" d="M236 50q-28 3-8 7t4 8h-18q19-4 6-7t16-8"/>
 <g fill="#274c41"><use href="#ij-fir" transform="translate(20 19) scale(1.65)"/><use href="#ij-fir" x="39" y="32"/><use href="#ij-fir" x="61" y="36"/><use href="#ij-fir" x="307" y="29"/><use href="#ij-fir" transform="translate(329 14) scale(1.6)"/><use href="#ij-fir" transform="translate(349 7) scale(2)"/></g>
 <path d="M0 53Q46 44 91 64H0M265 65Q315 44 360 43v22" fill="#274b3c"/>
 <path d="M140 16q4-2 7 3 1-5 6-5m8-6q3 0 5 3 1-4 5-4m-45 17q3-1 5 3 2-4 5-4" stroke="#655337" fill="none"/>
 <path d="M11 59h61m218-1h57" stroke="#e8b74d" stroke-width="3" stroke-linecap="round" stroke-dasharray=".3 8"/>
</svg>`
export const sprig=`<svg class="ij-flourish" viewBox="0 0 134 16" aria-hidden="true">
 <path d="M1 10Q25 7 57 10M77 10Q108 7 133 10" fill="none" stroke="#aa813f"/>
 <path fill="#788342" d="M57 10Q42 10 39 2Q49 2 57 10M48 9Q37 16 30 13Q33 9 48 9M77 10Q92 10 95 2Q85 2 77 10M86 9Q97 16 104 13Q101 9 86 9"/>
 <path fill="#a24c34" d="M67 0Q68 7 74 8Q68 9 67 16Q66 9 60 8Q66 7 67 0"/>
</svg>`

const coats=['#ad392e','#f4e4bd','#375780','#407156','#b25635','#76528b']
export function portrait(p){
 const coat=coats[p.job]
 const hair=['#713e28','#b97739','#573321','#d39f49'][p.i%4]
 const hat=p.job===1||p.job===3?
  `<path fill="${coat}" d="M8 21Q11 10 24 5L34 9Q29 9 30 13L36 22Q20 18 8 21Z"/>
   <path fill="#e4b556" d="M9 19Q21 15 35 19L36 22Q22 19 8 22Z"/>`:
  `<path fill="${coat}" d="M20 12Q18 2 31 3L34 8Q24 5 23 14Z"/>
   <path fill="#90a4aa" d="M9 21C8 6 34 4 34 21L31 26 30 19 13 20 11 26Z"/>
   <path d="M21 11Q18 14 18 20" fill="none" stroke="#e2e4d4" stroke-width="2"/>
   <path fill="${p.rank?'#e8b54b':'#526371'}" d="M8 19Q22 15 35 19L36 22Q22 19 8 22Z"/>`
 return `<svg class="ij-portrait" viewBox="0 0 44 44" aria-hidden="true" stroke="#67442b" stroke-width="1" stroke-linejoin="round">
 <circle cx="22" cy="22" r="21" fill="#ebcf8e"/><circle cx="22" cy="22" r="18.8" fill="#f8e9bf" stroke="#c89649"/>
 <path fill="${coat}" d="M8 36Q22 24 36 36Q22 49 8 36Z"/>
 <path fill="${hair}" d="M12 16Q6 23 12 32L16 28 31 32Q37 25 31 15Z"/>
 <path fill="#ffd39c" d="M12 21Q14 15 24 16Q33 17 31 25C32 36 13 35 12 25Z"/>
 <path fill="${hair}" d="M11 24Q18 24 22 17L26 22 26 18 32 24 31 15H13Z"/>${hat}
 <path d="M18 24v2m9-2v2" stroke-width="2" stroke-linecap="round"/>
 <path d="M21 29q2 1.5 4 0" fill="none"/>
 <path d="M22 34l3 3-3 3-3-3Z" fill="${p.skill>=0?'#7dcfc7':'#f3c15d'}"/></svg>`
}
