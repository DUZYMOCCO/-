import test from 'node:test';
import assert from 'node:assert/strict';
import {peerPallorOverlay} from '../js/sprites.js';

test('pallor overlay only cools lit skin in the painted face and hand regions', () => {
  const width=720,height=150,src=new Uint8ClampedArray(width*height*4),dst=new Uint8ClampedArray(src.length);
  const at=(x,y)=>(y*width+x)*4;
  src.set([190,147,111,255],at(44,55)); // face skin
  src.set([90,85,90,255],at(45,55));    // neutral ink inside face mask
  src.set([190,147,111,255],at(140,90)); // warm cloth outside the mask
  peerPallorOverlay(src,dst,width,height);
  assert.deepEqual([...dst.slice(at(44,55),at(44,55)+4)],[177,150,122,255]);
  assert.equal(dst[at(45,55)+3],0);
  assert.equal(dst[at(140,90)+3],0);
  assert.deepEqual([...src.slice(at(44,55),at(44,55)+4)],[190,147,111,255]);
});
