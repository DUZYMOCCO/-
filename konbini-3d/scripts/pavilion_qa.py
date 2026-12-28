import base64,json
def check(p,out):
 p.evaluate("""async()=>{
   pose(99,18.7,Math.PI,.12);
   for(let i=0;i<26;i++){draw();await tick()}
   const {resolvePlayerCollision}=await import('/konbini-3d/js/store-layout.js?v=15');
   window.state=()=>({...t.getPavilion(),...t.getDestructionStats(),stream:t.getStreamStats(),
    hit:v.lastBlastPreview?.hit?.building?.id,blocks:t.getColliders().filter(c=>c.bldId?.startsWith('pavilion')),
    collision:resolvePlayerCollision(99,7.1,.42,false,480),sounds:t.drainImpacts()});
   window.advance=async n=>{for(let j=0;j<n;j++){g.step(.05);draw(.05);if(j%4===0)await tick()}};
 }""")
 results={}
 def sample(name):
  results[name]=p.evaluate('state()')
  print(name,results[name]['phase'],results[name]['collision'],results[name]['hit'] if 'hit' in results[name] else '',results[name]['stream']['resident'],flush=True)
  (out/f'lab-{name}.jpg').write_bytes(base64.b64decode(p.evaluate('shot()')))
 sample('before')
 assert results['before']['hit']=='pavilion'
 assert p.evaluate('v.triggerSpectateDestruction(g).collapsed.map(o=>o.id)')==['pavilion']
 for label,n in [('chips',5),('fall',20),('settled',95)]:
  p.evaluate('advance('+str(n)+')');sample(label)
 p.evaluate('pose(335,19,-Math.PI/2,-.07); advance(22)')
 sample('away')
 p.evaluate('pose(99,18.7,Math.PI,.12); advance(28)')
 sample('return')
 assert p.evaluate('v.restoreTown(g)')
 p.evaluate('advance(5)')
 sample('restored')
 (out/'lab.json').write_text(json.dumps(results,indent=2),'utf8')
 assert results['before']['collision']==results['restored']['collision']!=results['return']['collision']
 assert results['away']['proxyParts'] and 'a1' not in results['away']['stream']['resident']
 assert results['return']['phase']=='settled' and 'a1' in results['return']['stream']['resident']
 assert results['restored']['hit']=='pavilion' and results['restored']['blocks']==results['before']['blocks']
 assert not any(results['restored'][k] for k in ('dust','activeChunks','sleepingChunks','fallingParts','effects','glassShards','destroyedBuildings','proxyParts'))
 assert results['chips']['glassShards'] and results['chips']['sounds']==['glass']
 assert 'wall' in results['fall']['sounds']
 # Reset while the panels are still falling. Check that there are no delayed spawns.
 p.evaluate("""async()=>{await advance(45);if(!v.triggerSpectateDestruction(g))throw Error("blast");await advance(13);if(!v.restoreTown(g))throw Error("restore");await advance(55)}""")
 assert p.evaluate("state().phase==='whole' && !state().dust && !state().sleepingChunks && !state().glassShards")
 print('Pavilion pass')
