// Single player-car soundscape. No per-frame node allocation and no timer.
export function driveMix(speed, pedal, braking) {
  const v = Math.min(25, Math.abs(speed || 0));
  const load = braking ? 0 : Math.min(1, Math.abs(pedal || 0));
  const gear = v < 7.7 ? 0 : v < 15.6 ? 1 : 2;
  return {
    rpm: 880 + v * [210, 131, 101][gear] + 460 * load,
    engine: .026 + .018 * load + .018 * v / 25,
    rolling: .062 * (v / 25) ** 1.55,
    cutoff: 180 + v * 25,
  };
}

export class DriveAudio {
  constructor(ctx, bus, fetchLoop) {
    this.ctx = ctx;
    this.bus = bus;
    this.fetchLoop = fetchLoop;
    this.motor = null;
    this.music = null;
    this.buffer = null;
    this.loading = null;
    this.failed = false;
    this.nextUpdate = 0;
    this.wantsMusic = false;
    this.musicOffset = 0;
  }

  startMotor() {
    const c = this.ctx, now = c.currentTime;
    const osc = c.createOscillator(), engine = c.createGain(), low = c.createBiquadFilter();
    const tires = c.createBufferSource(), rolling = c.createGain(), road = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 245;
    osc.setPeriodicWave(c.createPeriodicWave(
      new Float32Array(7), new Float32Array([0, .92, .52, .28, .18, .07, .042])));
    osc.frequency.value = 29;
    engine.gain.value = rolling.gain.value = 0;
    road.type = 'bandpass'; road.Q.value = .72;
    road.frequency.value = 180;
    if (!this.noise) {
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const samples = this.noise.getChannelData(0);
      let seed = 6381, last = 0;
      for (let i = 0; i < samples.length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        last = last * .64 + (seed / 2147483648 - 1) * .36;
        samples[i] = last;
      }
    }
    tires.buffer = this.noise;
    tires.loop = true;
    osc.connect(low).connect(engine).connect(this.bus);
    tires.connect(road).connect(rolling).connect(this.bus);
    osc.onended = () => { osc.disconnect(); low.disconnect(); engine.disconnect(); };
    tires.onended = () => { tires.disconnect(); road.disconnect(); rolling.disconnect(); };
    osc.start(now);
    tires.start(now);
    this.motor = {osc, engine, tires, rolling, road, low};
    this.nextUpdate = now;
  }

  update(active, musicEnabled, speed = 0, pedal = 0, braking = false) {
    const c = this.ctx;
    if (!active || c.state !== 'running') {
      if (this.motor || this.music || this.wantsMusic) this.stop();
      return;
    }
    if (!this.motor) this.startMotor();
    const t = c.currentTime;
    if (t >= this.nextUpdate) {
      const m = this.motor, a = driveMix(speed, pedal, braking);
      m.osc.frequency.setTargetAtTime(a.rpm / 30, t, .085);
      m.low.frequency.setTargetAtTime(210 + (a.rpm - 880) * .18, t, .12);
      m.engine.gain.setTargetAtTime(a.engine, t, .11);
      m.rolling.gain.setTargetAtTime(a.rolling, t, .15);
      m.road.frequency.setTargetAtTime(a.cutoff, t, .14);
      this.nextUpdate = t + .05;
    }
    if (this.wantsMusic !== musicEnabled) {
      this.wantsMusic = musicEnabled;
      if (musicEnabled) this.startMusic();
      else this.stopMusic();
    }
  }

  startMusic() {
    const c = this.ctx;
    if (!this.wantsMusic || this.music || c.state !== 'running' || this.failed) return;
    if (!this.buffer) {
      if (!this.loading) {
        this.loading = this.fetchLoop().then(bytes => c.decodeAudioData(bytes)).then(buffer => {
          this.buffer = buffer;
          this.startMusic();
        }).catch(() => { this.failed = true; }).finally(() => { this.loading = null; });
      }
      return;
    }
    const source = c.createBufferSource(), gain = c.createGain(), t = c.currentTime;
    source.buffer = this.buffer;
    source.loop = true;
    source.connect(gain).connect(this.bus);
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(.62,t+.62);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start(t,this.musicOffset);
    this.music = {source,gain,t};
  }

  stopMusic() {
    if (!this.music) return;
    const {source,gain,t} = this.music;
    const now = this.ctx.currentTime;
    this.music = null;
    this.musicOffset = (this.musicOffset + now - t) % this.buffer.duration;
    this.fadeStop(source,gain,now,.12);
  }

  fadeStop(source, gain, now, span) {
    if (this.ctx.state !== 'running') {
      gain.disconnect();
      source.stop();
      return;
    }
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0,now,span/5);
    source.stop(now+span);
  }

  stop() {
    this.wantsMusic = false;
    this.stopMusic();
    if (!this.motor) return;
    const {osc, engine, tires, rolling} = this.motor;
    this.motor = null;
    const now = this.ctx.currentTime;
    this.fadeStop(osc,engine,now,.12);
    this.fadeStop(tires,rolling,now,.12);
  }

  get state() {
    return {motor:!!this.motor, music:!!this.music, ready:!!this.buffer, failed:this.failed,
      duration:this.buffer?.duration ?? 0};
  }
}