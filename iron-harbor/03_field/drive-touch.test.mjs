import test from 'node:test';
import assert from 'node:assert/strict';
import {bindDriveTouch,driveStickAxes} from './drive-touch.js';

test('shared joystick preserves dead zones, both steering signs and radial limit',()=>{
 assert.equal(driveStickAxes(.14,-.12).steer,0);
 assert.equal(driveStickAxes(.14,-.12).throttle,0);
 assert.equal(driveStickAxes(3,0).steer,1);
 assert.equal(driveStickAxes(-3,0).steer,-1);
 assert.equal(driveStickAxes(0,-3).throttle,-1);
 const angle=driveStickAxes(3,3);
 assert.ok(angle.steer>0&&angle.throttle>0&&Math.hypot(angle.x,angle.y)<=1);
});

test('shared pedals accept two fingers and never latch after cancel, blur or dispose',()=>{
 class Target extends EventTarget{
  style={};classList={toggle(){}};
  setPointerCapture(){}
  getBoundingClientRect(){return {left:0,top:0,width:100,height:100};}
  fire(type,id){this.dispatchEvent(Object.assign(new Event(type),{pointerId:id,pointerType:'touch',button:0,clientX:90,clientY:50}));}
 }
 const win=new Target(),doc=new Target();doc.defaultView=win;
 const nodes=new Map(['drive-pad','drive-stick','drive-forward','drive-back'].map(k=>[k,new Target()]));
 doc.getElementById=id=>nodes.get(id);
 const f=nodes.get('drive-forward'),b=nodes.get('drive-back'),p=nodes.get('drive-pad');
 let blocked=false;
 const input=bindDriveTouch(doc,{blocked:()=>blocked});
 f.fire('pointerdown',3); p.fire('pointerdown',4);
 assert.deepEqual(input.input(),{throttle:1,steer:1});
 b.fire('pointerdown',5);assert.equal(input.input().throttle,0);
 f.fire('pointercancel',3);assert.equal(input.input().throttle,-1);
 win.dispatchEvent(new Event('blur'));assert.deepEqual(input.input(),{throttle:0,steer:0});
 blocked=true;f.fire('pointerdown',6);assert.equal(input.input().throttle,0);
 blocked=false;f.fire('pointerdown',7);input.dispose();
 assert.equal(input.input().throttle,0);
 f.fire('pointerdown',8);assert.equal(input.input().throttle,0);
});
