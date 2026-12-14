// Build a standalone desktop preview. Local file saves are separate from the hub.
import {readFileSync,writeFileSync} from 'node:fs'
const path=f=>new URL('../'+f,import.meta.url)
const read=f=>readFileSync(path(f),'utf8')
const data=f=>readFileSync(path(f)).toString('base64')
const imports={}
for(const name of ['vendor/three.module.min.js','js/purpose.mjs','js/memorial.mjs','js/name-pools.mjs','js/names.mjs','js/storybook.js','js/guild.mjs','js/farm.js','js/village-ui.js','js/village.mjs','js/company.mjs','js/wanderers.mjs','js/caravan.mjs','js/equipment-tiers.mjs','js/panels.js','js/sky.js','js/world.js','js/travel.mjs','js/nature_audio.mjs','js/view.js','js/index.js']){
 let source=read(name)
 .replace("import {loadCss} from '../../common/js/load-css.js'","const loadCss=()=>{}")
 .replace("new URL('../style.css?v=6',import.meta.url).href","''")
 .replace('new URL("../lofty-bank.webp",import.meta.url).href',JSON.stringify('data:image/webp;base64,'+data('lofty-bank.webp')))
 .replace(/from '([.][.][/]|[.][/])([^']+)'/g,(_,prefix,mod)=>"from '"+(prefix==='./'?'js/':'')+mod.split('?')[0]+"'")
 imports[name]='data:text/javascript;base64,'+Buffer.from(source).toString('base64')
}
const html=read('index.html').replace('<script type="module">','<style>'+read('style.css')+'</style><script type="importmap">'+JSON.stringify({imports})+'</script><script type="module">')
 .replace("'./js/index.js?v=6'","'js/index.js'").replace("()=>location.assign('../')","()=>location.reload()")
writeFileSync(path('docs/IRON-SQUAD-3D.html'),html+'\n<!-- Three.js\n'+read('vendor/three-LICENSE.txt')+'\n-->')
