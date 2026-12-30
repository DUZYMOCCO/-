import test from 'node:test';
import assert from 'node:assert/strict';
import { DriveAudio, driveMix } from '../js/drive-audio.js';

test('road texture rises with speed and the engine has load and gear changes', () => {
  assert.equal(driveMix(0,0,false).rolling,0);
  assert.ok(driveMix(24,0,false).rolling > driveMix(4,0,false).rolling);
  assert.ok(driveMix(6,1,false).rpm > driveMix(6,1,true).rpm);
  assert.ok(driveMix(7.69,1,false).rpm > driveMix(7.71,1,false).rpm);
  assert.equal(driveMix(-5,0,false).rolling,driveMix(5,0,false).rolling);
});

function fakeAudio() {
  const param = () => ({value:0,setValueAtTime(){},linearRampToValueAtTime(){},
    cancelScheduledValues(){},setTargetAtTime(){}});
  const node = () => ({
    frequency:param(), gain:param(), Q:param(), connect(n){return n;},
    disconnect(){}, start(){this.started=true;}, stop(){this.stopped=true;},
    setPeriodicWave(){},
  });
  return {
    state:'running',currentTime:0,sampleRate:8,
    createBuffer:(_c,len)=>({getChannelData:()=>new Float32Array(len)}),
    createGain:node,createOscillator:node,createBiquadFilter:node,createBufferSource:node,
    createPeriodicWave(){},decodeAudioData:async()=>({duration:48}),
  };
}

test('leaving while the loop downloads starts no stray music; re-entry reuses the asset', async () => {
  const ctx=fakeAudio();
  let resolve, requests=0;
  const drive=new DriveAudio(ctx,{},()=>{requests++;return new Promise(r=>{resolve=r;});});
  drive.update(true,true);
  const motor=drive.motor;
  drive.update(true,true,22,1);
  assert.equal(drive.motor,motor);
  assert.equal(requests,1);
  drive.stop();
  assert.equal(motor.osc.stopped,true);
  assert.equal(motor.tires.stopped,true);
  resolve(new ArrayBuffer(1));
  await drive.loading;
  assert.deepEqual(drive.state,{motor:false,music:false,ready:true,failed:false,duration:48});
  drive.update(true,true);
  assert.equal(drive.state.music,true);
  drive.update(true,false);
  assert.equal(drive.state.music,false);
  assert.equal(drive.state.motor,true);
  ctx.state='suspended';
  drive.update(true,true);
  assert.equal(drive.state.motor,false);
  assert.equal(requests,1);
});