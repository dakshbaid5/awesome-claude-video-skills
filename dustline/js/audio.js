// WebAudio mixer: RPM-crossfaded engine loops plus surface, wind, crowd and one-shots.
import { A, clamp, lerp } from './shared.js';
const ON = ['engine_idle', 'engine_low', 'engine_mid', 'engine_midhigh', 'engine_high', 'engine_top'], OFF = ['engine_idle', 'engine_coast_low', 'engine_coast_mid', 'engine_midhigh', 'engine_high', 'engine_top'];
export class Audio {
  constructor() { this.ready = false; this.vol = 0.8; this.last = {}; }
  async start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.master = C.createGain(); this.master.gain.value = this.vol;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; this.master.connect(comp).connect(C.destination);
    this.world = C.createGain(); this.world.connect(this.master); this.lp = C.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 18000; this.eng = C.createGain(); this.eng.connect(this.lp).connect(this.world);
    // canyon slap-back
    const d = C.createDelay(1), g = C.createGain(), f = C.createBiquadFilter(), fb = C.createGain(); d.delayTime.value = 0.31; g.gain.value = 0.10; fb.gain.value = 0.3; f.type = 'lowpass'; f.frequency.value = 1500; this.world.connect(d); d.connect(f); f.connect(fb).connect(d); f.connect(g).connect(this.master);
    try {
      const m = this.man = await (await fetch(A + 'snd/manifest.json')).json(); this.buf = {};
      await Promise.all(Object.entries(m).map(async ([n, e]) => { const b = await (await fetch(A + 'snd/' + e.file)).arrayBuffer(); this.buf[n] = await C.decodeAudioData(b); }));
      this.loops = {}; for (const n in m) if (m[n].loop) this.loops[n] = this.mkLoop(n, /^engine/.test(n) ? this.eng : this.world);
      this.ready = true; this.loops.ambience_loop && this.set('ambience_loop', 0.5);
    } catch (e) { console.warn('audio unavailable', e); }
  }
  mkLoop(n, out) { const e = this.man[n], s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[n]; s.loop = true; if (e.loopEnd) { s.loopStart = e.loopStart; s.loopEnd = e.loopEnd; } g.gain.value = 0; s.connect(g).connect(out); s.start(0, e.loopStart || 0); return { s, g, e }; }
  set(n, v, rate) { const l = this.loops && this.loops[n]; if (!l) return; const t = this.ctx.currentTime; l.g.gain.setTargetAtTime(v * (l.e.gain ?? 1), t, 0.035); if (rate) l.s.playbackRate.setTargetAtTime(clamp(rate, 0.3, 3), t, 0.03); }
  play(n, v = 1, rate = 1, gap = 0.08) { if (!this.ready || !this.buf[n]) return; const t = this.ctx.currentTime; if (t - (this.last[n] || -9) < gap) return; this.last[n] = t; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[n]; s.playbackRate.value = rate; g.gain.value = v * (this.man[n].gain ?? 1); s.connect(g).connect(this.world); s.start(); }
  /** A rival's engine, heard from the camera: i = which bike, g = loudness, rpm, pan -1..1. */
  rival(i, g, rpm, pan = 0) {
    if (!this.ready || !this.buf.engine_mid) return; const R = this.riv ||= []; if (!R[i]) { if (g < 0.01) return; const p = this.ctx.createStereoPanner(); p.connect(this.world); R[i] = { p, l: this.mkLoop('engine_mid', p) }; }
    const t = this.ctx.currentTime, { p, l } = R[i]; p.pan.setTargetAtTime(clamp(pan, -0.85, 0.85), t, 0.06); l.g.gain.setTargetAtTime(g * (l.e.gain ?? 1), t, 0.06); l.s.playbackRate.setTargetAtTime(clamp(rpm / l.e.rpm, 0.4, 2.4), t, 0.05);
  }
  volume(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  /** s: {rpm, thr, limiter, speed, slip, ground, surf, air, crowd, slow, dist, alive} */
  update(s) {
    if (!this.ready) return; const want = {}, r = s.rpm, mix = clamp(s.thr * 1.4, 0, 1);
    for (const [set, w] of [[ON, mix], [OFF, 1 - mix]]) { const L = set.filter((n) => this.loops[n]); let i = 0; while (i < L.length - 1 && this.man[L[i + 1]].rpm < r) i++; const a = L[i], b = L[Math.min(i + 1, L.length - 1)], ra = this.man[a].rpm, rb = this.man[b].rpm, t = a === b ? 0 : clamp((r - ra) / (rb - ra), 0, 1); want[a] = (want[a] || 0) + Math.cos(t * Math.PI / 2) ** 2 * w; if (a !== b) want[b] = (want[b] || 0) + Math.sin(t * Math.PI / 2) ** 2 * w; }
    const lvl = s.alive ? lerp(0.42, 1, mix) * (s.dist ? clamp(9 / (s.dist + 5), 0.12, 1.15) : 1) : 0;
    for (const n in this.loops) if (/^engine/.test(n)) { const lim = n === 'engine_limiter'; let g = lim ? (s.limiter && s.thr > 0.4 ? 0.9 : 0) : Math.sqrt(want[n] || 0) * (s.limiter && s.thr > 0.4 ? 0.25 : 1); this.set(n, g * lvl, (r / this.man[n].rpm) * (s.slow || 1)); }
    this.lp.frequency.setTargetAtTime(lerp(3200, 17000, mix) * (s.slow < 0.8 ? 0.35 : 1), this.ctx.currentTime, 0.05);
    this.set('gravel_roll_loop', s.ground ? clamp(s.speed / 26, 0, 1) * (s.surf >= 2 ? 0.2 : 0.75) : 0, 0.75 + s.speed / 45); this.set('skid_loop', s.ground ? clamp((Math.abs(s.slip) - 1.2) / 9, 0, 0.9) : 0, 0.85 + clamp(Math.abs(s.slip) / 30, 0, 0.5));
    this.set('wind_rush_loop', clamp((s.speed - 6) / 28, 0, 1) ** 1.4 * (s.air ? 1 : 0.7), 0.8 + s.speed / 60); this.set('crowd_loop', clamp(s.crowd || 0, 0, 0.6));
  }
}
