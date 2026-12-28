"""Continuous input from default spectate spawn to the neighboring block."""
import json,base64
def check(p,out):
 p.evaluate("""async()=>{
  g.startSpectate();g.setTimeOfDay('noon');
  const {streetZ}=await import('/konbini-3d/js/avenue.js?v=23');
  window.walkLeg=async(tx,tz)=>{
    let maxDY=0,steps=0;
    const q=g.player;
    while(Math.hypot(q.x-tx,q.z-tz)>.29 && steps<1300){
      const x=q.x,z=q.z;
      g.turnPlayer(Math.atan2(tx-x,tz-z)-q.yaw,-q.pitch);
      g.movePlayer(1,0,.05);g.step(.05);steps++;
      const dy=Math.abs(t.getGroundY(x,z)-t.getGroundY(q.x,q.z));
      maxDY=Math.max(maxDY,dy);
      if(Math.hypot(x-q.x,z-q.z)<.01)throw Error('stuck '+x+' '+z);
      if(steps%3===0){draw(.05);await tick()}
    }
    if(steps>=1300)throw Error('timeout');
    return {x:q.x,z:q.z,steps,maxDY,stream:t.getStreamStats()};
  };
 }""")
 evidence=[p.evaluate("({x:g.player.x,z:g.player.z})")]
 for x,z in [(0,24.25),(59,24.74),(77,25.62),(184,25.14),(224,25.53),(304,23.95),(378,22.85)]:
  evidence.append(p.evaluate('walkLeg('+str(x)+','+str(z)+')'))
  if x in [59,77,224]:
   name,yaw,pitch={59:('school',1.32,.16),77:('leaves',2.04,.65),224:('east',1.89,.065)}[x]
   p.evaluate('([yaw,pitch])=>g.turnPlayer(yaw-g.player.yaw,pitch-g.player.pitch)',[yaw,pitch])
   (out/f'walk-{name}.jpg').write_bytes(base64.b64decode(p.evaluate('shot()')))
 print([(r['x'],r['z'],r.get('maxDY')) for r in evidence])
 assert evidence[-1]['x']>377 and not evidence[-1]['stream']['failed']
 (out/'walk.json').write_text(json.dumps(evidence,indent=2),'utf8')
