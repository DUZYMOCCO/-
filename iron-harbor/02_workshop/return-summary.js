import {CHASSIS,MATERIALS} from './workshop.js'

const ids=Object.keys(MATERIALS)
const icons={
  cargo:'<path d="M3 7 12 3l9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10M7.5 5l9 4"/>',
  scrap:'<path d="m3 15 5-9 10-2 3 6-4 10H7zM4 15l7-2 6 7m-6-7 7-9"/>',
  shell:'<path d="M9 3h6v3l3 3v9H6V9l3-3zm-3 15v3h12v-3M8 10h8M9 14h6"/>',
  coil:'<ellipse cx="12" cy="11" rx="9" ry="7"/><ellipse cx="12" cy="11" rx="6" ry="4"/><ellipse cx="12" cy="11" rx="3" ry="1.7"/><path d="m20 14-4 6h5"/>',
  chassis:'<path d="M3 16V9h5l3-4h6l4 4v7H3Zm4-4h10m-3-7v4"/><circle cx="7" cy="17" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
}
const svg=id=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[id]+'</svg>'

// Only called for a new workshop write. The save's lastDelivery is the source
// of amounts, never field HUD totals or old receipts read on application boot.
export function confirmedReturnSummary(before,after,saved) {
  if(saved!==true||!before||!after||after.returns!==before.returns+1)return null
  const row=after.lastDelivery
  if(!row||typeof row.id!=='string'||!row.id||before.receipts?.includes(row.id)||after.receipts?.at(-1)!==row.id)return null
  const materials=[]
  for(const id of ids){
    const amount=row.materials?.[id], diff=after.inventory?.[id]-before.inventory?.[id]
    if(!Number.isSafeInteger(amount)||amount<0||amount!==diff)return null
    if(amount>0)materials.push({id,amount})
  }
  const id=row.chassis
  if(id&&(!Object.hasOwn(CHASSIS,id)||before.garage?.includes(id)||!after.garage?.includes(id)))return null
  if(!materials.length&&!id)return null
  return {id:row.id,number:after.returns,materials,chassis:id||null}
}

export function returnCelebration(value) {
  const total=value.materials.reduce((sum,row)=>sum+row.amount,0)
  return {total, haul:Boolean(value.chassis)||total>=8}
}

export function renderReturnSummary(doc,value,onClose) {
  const element=(tag,className)=>{const x=doc.createElement(tag);if(className)x.className=className;return x}
  const text=(tag,words,cls)=>{const x=element(tag,cls);x.textContent=words;return x}
  const glyph=id=>{const x=element('span','return-ledger-glyph');x.innerHTML=svg(id);return x}
  const {total,haul}=returnCelebration(value)
  const frame=element('section','return-ledger')
  frame.dataset.receiptId=value.id
  frame.classList.toggle('big-haul',haul)
  frame.setAttribute('role','dialog'); frame.setAttribute('aria-modal','true')
  frame.setAttribute('aria-labelledby','return-ledger-title')
  const sheet=element('div','return-ledger-sheet')
  const header=element('header','return-ledger-heading')
  const medal=element('div','return-ledger-medal');medal.setAttribute('aria-hidden','true');medal.append(glyph('cargo'))
  if(haul) for(let i=0;i<8;i++){
    const spark=element('i','return-ledger-spark')
    spark.style.setProperty('--i',i)
    medal.append(spark)
  }
  const title=text('h1','今回の成果','return-ledger-title');title.id='return-ledger-title'
  header.append(text('p','炉ノ窪 ガレージ　／　帰還報告 '+String(value.number).padStart(2,'0'),'return-ledger-kicker'),medal,title,
    text('p',haul?'大収穫！':'荷下ろし完了','return-ledger-stamp'))
  const body=element('div','return-ledger-body')
  body.append(text('h2','持ち帰ったもの','return-ledger-caption'))
  const actual=element('ul','return-ledger-items');actual.setAttribute('aria-label','今回の受取り内容')
  if(value.chassis){
    const row=element('li','return-ledger-item return-ledger-rare');row.dataset.chassis=value.chassis
    const labels=element('span','return-ledger-rare-text')
    labels.append(text('span','◆ レア　／　ガレージ登録','return-ledger-kicker'),text('strong',CHASSIS[value.chassis].label,'return-ledger-label'))
    row.append(glyph('chassis'),labels,text('strong','×1','return-ledger-amount'))
    actual.append(row)
  }
  for(const {id,amount} of value.materials){
    const row=element('li','return-ledger-item');row.dataset.material=id
    row.append(glyph(id),text('span',MATERIALS[id],'return-ledger-label'),text('strong','×'+amount,'return-ledger-amount'))
    actual.append(row)
  }
  body.append(actual)
  Array.from(actual.children).forEach((row,index)=>row.style.setProperty('--row-order',index))
  const foot=element('footer','return-ledger-footer')
  const close=text('button','工房へ進む','return-ledger-continue');close.type='button'
  const skip=text('button','一括表示','return-ledger-skip');skip.type='button'
  const reduced=doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)')
  skip.hidden=reduced.matches
  const actions=element('div','return-ledger-actions')
  function finishReveal(){
    frame.classList.add('return-ledger-revealed')
    skip.setAttribute('aria-disabled','true')
    skip.textContent='全件表示済み'
  }
  if(reduced.matches)finishReveal()
  else{
    skip.addEventListener('click',finishReveal)
    actual.addEventListener('animationend',e=>{
      if(e.animationName==='receipt-row-rise'&&e.target===actual.lastElementChild)finishReveal()
    })
    actual.addEventListener('animationcancel',e=>{
      if(e.animationName==='receipt-row-rise'&&reduced.matches)finishReveal()
    })
  }
  actions.append(skip,close)
  foot.append(text('p','素材 '+total+' 点' +(value.chassis?'　・　車台 1 台':''),'return-ledger-tally'),actions)
  close.addEventListener('click',onClose)
  frame.addEventListener('keydown',e=>{
    e.stopPropagation()
    if(e.key==='Escape'){e.preventDefault();if(!e.repeat)onClose()}
    if(e.key==='Tab'){e.preventDefault();const active=frame.getRootNode().activeElement;(skip.hidden||active===skip?close:skip).focus()}
    if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault()
  })
  sheet.append(header,body,foot)
  frame.append(sheet)
  return frame
}
