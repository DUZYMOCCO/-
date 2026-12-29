import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoadMap} from '../js/road-map.js';

// Record 2D drawing commands without starting a browser or requiring a canvas package.
function mount(width=960,height=540) {
  const win=new EventTarget(), canvases=[];
  win.devicePixelRatio=3;
  const doc={defaultView:win,createElement(tag){
    const node=Object.assign(new EventTarget(),{
      style:{},append(child){this.child=child;},remove(){this.removed=true;},
      setAttribute(key,value){this[key]=value;},blur(){},
    });
    if(tag==='canvas'){
      const log=[];
      const ctx=new Proxy({},{get(target,name){
        return (...args)=>log.push({name,args,lineWidth:target.lineWidth,color:target.strokeStyle});
      }});
      node.getContext=()=>ctx;
      node.calls=name=>log.filter(c=>c.name===name);
      canvases.push(node);
    }
    return node;
  }};
  const root=Object.assign(doc.createElement('div'),{ownerDocument:doc,clientWidth:width,clientHeight:height});
  const map=createRoadMap(root);
  return {map,win,root,button:root.child,screen:canvases[0],layer:canvases[1]};
}

const data={
  roads:[3,6,11].map(width=>({width,points:[[-120,width],[120,width]]})),
  loops:[[[0,0],[350,0],[350,210],[0,210],[0,0]]],
  school:[109,83.4],
};
const car={x:0,z:12,carYaw:Math.PI/2};
const tap=button=>button.dispatchEvent(new Event('click'));

test('Road map projects game +X six degrees east of north and aligns the car with its road',()=>{
  const {map,layer,screen}=mount();
  map.update(car,data);
  const [a,b,c,d]=layer.calls('setTransform')[0].args;
  assert.ok(a>0 && b<0 && c>0 && d>0);
  assert.ok(Math.abs(Math.atan2(a,-b)-Math.PI/30)<1e-8);
  assert.ok(Math.abs(screen.calls('rotate')[0].args[0]-Math.atan2(a,-b))<1e-8);
  map.update({...car,carYaw:0},data);
  assert.ok(Math.abs(screen.calls('rotate').at(-1).args[0]-Math.atan2(c,-d))<1e-8);
  const [minor,medium,major]=layer.calls('stroke').map(c=>c.lineWidth);
  assert.ok(minor<medium && medium<major);
  assert.equal(layer.calls('stroke').length,5);
  assert.deepEqual(screen.calls('fillText').slice(0,3).map(c=>c.args[0]),['店','学','N']);
  map.dispose();
});

test('Movement reuses the cached road layer and a new road revision invalidates it',()=>{
  const {map,screen,layer,button}=mount();
  map.update(car,null); map.update(null,data);
  assert.equal(screen.calls('drawImage').length,0);
  map.update(car,data);
  assert.equal(button.style.display,'block');
  map.update(car,data);
  assert.equal(screen.calls('drawImage').length,1);
  map.update({...car,x:2},data);
  assert.equal(screen.calls('drawImage').length,2);
  assert.equal(layer.calls('setTransform').length,1);
  map.update({...car,x:140},data);
  assert.equal(layer.calls('setTransform').length,2);
  map.update({...car,x:140},{...data});
  assert.equal(layer.calls('setTransform').length,3);
  map.update(null,data);
  assert.equal(button.style.display,'none');
  map.dispose();
  assert.equal(button.removed,true);
  assert.equal(layer.width,0);
  assert.equal(screen.width,0);
});

test('Overview fits every loop point, collapses to a button and reflows after rotation',()=>{
  const {map,root,screen,layer,button,win}=mount(390,844);
  map.update(car,data);
  const compact=screen.width;
  tap(button); map.update(car,data);
  assert.ok(screen.width>compact && screen.width<=390);
  const [a,b,c,d,x0,y0]=layer.calls('setTransform').at(-1).args;
  for(const [x,z] of data.loops[0]){
    assert.ok(a*x+c*z+x0>0 && a*x+c*z+x0<layer.width);
    assert.ok(b*x+d*z+y0>0 && b*x+d*z+y0<layer.height);
  }
  tap(button); map.update(car,data);
  assert.equal(screen.style.width,'40px');
  assert.equal(screen.calls('drawImage').length,2);
  tap(button); map.update(car,data);
  assert.equal(screen.width,compact);
  root.clientWidth=844;root.clientHeight=390;win.dispatchEvent(new Event('resize'));
  map.update(car,data);
  assert.ok(screen.width<compact);
  map.dispose();
});

test('the school markers distinguish elementary and high school on the return route',()=>{
  const {map,screen}=mount();
  map.update(car,{...data,home:[355,-101],kita:[329.1,80]});
  assert.deepEqual(screen.calls('fillText').slice(0,4).map(c=>c.args[0]),['店','家','小','高']);
  map.dispose();
});
