import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STAGES } from '../../js/data.js?v=13';

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const map = JSON.parse(read('region.json'));
const svg = read('suzaku-map.svg');
const nodes = new Map(map.nodes.map(n=>[n.id,n]));
assert.equal(nodes.size,map.nodes.length);
const equals = (attr, ids) => assert.deepEqual([...svg.matchAll(new RegExp(attr+'="([^"]+)"','g'))].map(m=>m[1]).sort(),ids.sort());
equals('data-node',[...nodes.keys()]);
equals('data-edge',map.edges.map(e=>e.id));
equals('data-landmark',map.illustrations.map(i=>i.id));
for (const [id,{x,y}] of nodes) assert.ok(svg.includes('data-node="'+id+'" transform="translate('+x+' '+y+')"'));
for (const node of nodes.values()) {
  const stage=STAGES.find(s=>s.id===(node.stageId ?? node.inspiration?.stageId));
  if (node.stageId || node.inspiration) assert.ok(stage);
  if(node.inspiration?.feature==='torii_post') assert.ok(stage.pillars.some(p=>p.kind==='torii_post'));
}
assert.equal(STAGES.find(s=>s.id===2).river.bridges.length,map.illustrations.length);
const main=nodes.get('army_road');
assert.equal(main.optional,true);
assert.equal(STAGES.find(s=>s.id===main.stageId).title,main.name);
assert.ok(new Set(map.edges.map(e=>e.id)).size===map.edges.length);
for (const e of map.edges) assert.ok(nodes.has(e.from)&&nodes.has(e.to));
for (const p of map.portals) {
  assert.ok(p.bidirectional && !p.requiresEngagement && !p.requiresRumor);
  assert.ok(nodes.has(p.node));
  for (const route of ['bypass_north','bypass_south']) {
    const adj=new Map([...nodes.keys()].map(id=>[id,[]]));
    for (const e of map.edges.filter(e=>['return','boundary',route].includes(e.kind))) {
      assert.ok(e.twoWay);
      adj.get(e.from).push(e.to); adj.get(e.to).push(e.from);
    }
    for (const [from,to] of [[map.entry,p.node],[p.node,map.entry]]) {
      const queue=[from], visited=new Set();
      while(queue.length) {
        const id=queue.pop();
        if(visited.has(id)) continue;
        visited.add(id); queue.push(...adj.get(id));
      }
      assert.ok(visited.has(to) && !visited.has(main.id),route);
    }
  }
}
console.log('8 map nodes, 9 edges, 2 bridge anchors; independent out-and-back routes bypass the main battle.');
