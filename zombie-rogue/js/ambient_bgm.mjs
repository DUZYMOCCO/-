// ポストアポカリプス向けの落ち着いたアンビエントBGMプレイヤー（m4a プレイリスト再生）
// zombie-tps の BgmPlayer と完全互換のインターフェースを持つ。

export const AMBIENT_TRACKS = Object.freeze([
  '../assets/music/track05_ruins.m4a',
  '../assets/music/track01_solitude.m4a',
  '../assets/music/track04_oasis.m4a',
  '../assets/music/track07_wind_wanderer.m4a',
  '../assets/music/track10_camp_fire.m4a',
]);

export class AmbientBgmPlayer {
  constructor(sfx, opts = {}) {
    this.sfx = sfx || null;
    this.tracks = opts.tracks || AMBIENT_TRACKS;
    this.volume = opts.volume ?? 0.36;
    this.enabled = true;
    this.playing = false;
    this.paused = false;
    this.index = 0;
    this.audio = null;
    this._onEnded = () => this._next();
  }

  _url(i) {
    const rel = this.tracks[((i % this.tracks.length) + this.tracks.length) % this.tracks.length];
    return new URL(rel, import.meta.url).href;
  }

  _ensureAudio() {
    if (this.audio || typeof Audio === 'undefined') return this.audio;
    const a = new Audio();
    a.preload = 'auto';
    a.loop = false;
    a.volume = this.volume;
    a.addEventListener('ended', this._onEnded);
    a.src = this._url(this.index);
    this.audio = a;
    return a;
  }

  _shouldSound() {
    return Boolean(this.enabled && !this.sfx?.muted && this.playing && !this.paused);
  }

  _syncPlayback() {
    const a = this._ensureAudio();
    if (!a) return;
    a.volume = this.volume;
    if (this._shouldSound()) {
      if (a.paused) a.play?.()?.catch?.(() => {});
    } else if (!a.paused) {
      a.pause?.();
    }
  }

  _next() {
    if (!this.tracks.length) return;
    this.index = (this.index + 1) % this.tracks.length;
    if (this.audio) {
      this.audio.src = this._url(this.index);
      if (this._shouldSound()) this.audio.play?.()?.catch?.(() => {});
    }
  }

  start() {
    this.playing = true;
    this.paused = false;
    this._syncPlayback();
  }

  setTrack(kind) {
    // 状況に応じた選曲ヒント（強制リセットせず、未再生時やタイトル切替時に反映）
    if (kind === 'title' && !this.playing) this.index = 0;
    else if (kind === 'camp' && !this.playing) this.index = 4;
    this._syncPlayback();
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    this._syncPlayback();
  }

  pause() {
    this.paused = true;
    this._syncPlayback();
  }

  resume() {
    this.playing = true;
    this.paused = false;
    this._syncPlayback();
  }

  stop(immediate = false) {
    this.playing = false;
    this.paused = false;
    if (this.audio) {
      this.audio.pause?.();
      if (immediate) {
        try { this.audio.currentTime = 0; } catch {}
      }
    }
  }

  tick() {
    this._syncPlayback();
  }
}
