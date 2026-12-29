/* 程序化音效：全部由 Web Audio 实时合成，没有任何音频文件。
 * 未解锁 / 不支持时所有方法都是安全的空操作。 */
(function (RG) {
  'use strict';
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16]; // 连续“啵”沿五声音阶往上走

  RG.Audio = class {
    constructor() { this.ctx = null; this.muted = false; }

    // 必须由用户手势触发；重复调用安全
    unlock() {
      if (!this.ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return;
        try { this.ctx = new AC({ latencyHint: 'interactive' }); this.build(); }
        catch (e) { this.ctx = null; return; }
      }
      if (this.ctx.state !== 'running') { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    }

    setMuted(m) {
      this.muted = m;
      if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }

    sleep(on) {
      if (!this.ctx) return;
      const p = on ? this.ctx.suspend() : this.ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }

    build() {
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.16;
      this.master.connect(comp); comp.connect(c.destination);

      const len = c.sampleRate * 2;
      this.noise = c.createBuffer(1, len, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

      // 唰：两层带通白噪。低层是“毛”，高层是“丝滑的空气感”
      this.sh1 = this.filt('bandpass', 700, 0.9); this.sh2 = this.filt('bandpass', 1800, 1.6);
      this.shG = this.gain(0); this.shG2 = this.gain(0);
      this.loop().connect(this.sh1); this.sh1.connect(this.shG); this.shG.connect(this.master);
      this.loop().connect(this.sh2); this.sh2.connect(this.shG2); this.shG2.connect(this.master);

      // 逆毛：被方波切碎的粗糙刮擦
      const rf = this.filt('bandpass', 620, 2.2), chop = this.gain(0.5);
      this.raG = this.gain(0);
      this.loop().connect(rf); rf.connect(chop); chop.connect(this.raG); this.raG.connect(this.master);
      this.lfo('square', 27, 0.5, chop.gain);

      // 呼噜：低频锯齿 + 噪声，25Hz 抖动，再叠一层呼吸起伏
      const pf = this.filt('lowpass', 340, 0.7), trem = this.gain(0.5), breath = this.gain(0.7);
      this.puG = this.gain(0);
      for (const [f, v] of [[52, 0.55], [104, 0.4], [157, 0.16]]) {
        const o = c.createOscillator(), g = this.gain(v);
        o.type = 'sawtooth'; o.frequency.value = f; o.connect(g); g.connect(pf); o.start();
      }
      const pn = this.gain(0.5); this.loop().connect(pn); pn.connect(pf);
      pf.connect(trem); trem.connect(breath); breath.connect(this.puG); this.puG.connect(this.master);
      this.lfo('sine', 25, 0.5, trem.gain); this.lfo('sine', 0.55, 0.28, breath.gain);
    }

    gain(v) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
    filt(type, f, q) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
    loop() { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.start(0, Math.random() * 1.5); return s; }
    lfo(type, f, depth, param) {
      const o = this.ctx.createOscillator(), g = this.gain(depth);
      o.type = type; o.frequency.value = f; o.connect(g); g.connect(param); o.start();
    }
    get ready() { return !!this.ctx && this.ctx.state === 'running'; }

    /* 每帧调用。speed: px/s；dist: 本笔顺毛累计距离；kind: smooth | reverse | side | none */
    brush(kind, speed, dist) {
      if (!this.ready) return;
      const t = this.ctx.currentTime, v = Math.pow(Math.min(speed / 1000, 1), 0.7);
      const rise = 1 - Math.exp(-dist / 260); // 音调随滑动距离升高
      const f = 650 + 2500 * rise;
      const on = kind === 'smooth' ? 1 : kind === 'side' ? 0.35 : 0;
      this.sh1.frequency.setTargetAtTime(f, t, 0.03);
      this.sh2.frequency.setTargetAtTime(f * 2.3, t, 0.03);
      this.shG.gain.setTargetAtTime(on * v * 0.55, t, on ? 0.018 : 0.03);
      this.shG2.gain.setTargetAtTime(on * v * (0.12 + 0.22 * rise), t, on ? 0.018 : 0.03);
      this.raG.gain.setTargetAtTime(kind === 'reverse' ? 0.25 + v * 0.6 : 0, t, 0.02);
    }

    // 立刻掐断所有持续音（失去画面时用），不等下一帧
    hush() {
      if (!this.ctx) return;
      for (const g of [this.shG, this.shG2, this.raG, this.puG]) { g.gain.cancelScheduledValues(this.ctx.currentTime); g.gain.setValueAtTime(0, this.ctx.currentTime); }
    }

    purr(level) { if (this.ready) this.puG.gain.setTargetAtTime(level * 0.5, this.ctx.currentTime, 0.12); }

    // 一次性音：带滑音的振荡器
    tone(type, f0, f1, dur, vol, o) {
      if (!this.ready) return;
      o = o || {};
      const c = this.ctx, t = c.currentTime + (o.at || 0), osc = c.createOscillator(), g = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (o.glide || dur));
      if (o.end) osc.frequency.exponentialRampToValueAtTime(o.end, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (o.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      if (o.lp) { const f = this.filt('lowpass', o.lp, o.q || 1); g.connect(f); f.connect(this.master); }
      else g.connect(this.master);
      osc.start(t); osc.stop(t + dur + 0.03);
    }

    // 一次性音：滤波噪声
    burst(type, f0, f1, dur, vol, o) {
      if (!this.ready) return;
      o = o || {};
      const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createBufferSource(), g = c.createGain();
      const f = this.filt(type, f0, o.q || 1);
      s.buffer = this.noise;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + (o.attack || 0.004));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master);
      s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
    }

    press() { this.burst('lowpass', 900, 220, 0.09, 0.4); this.tone('sine', 170, 95, 0.08, 0.16); }

    // 啵！快速上滑的正弦 = 小气泡弹开；chain 是连续节奏数，size 0..1 是毛团大小
    pop(chain, size) {
      const k = Math.pow(2, PENTA[Math.min(chain, PENTA.length - 1)] / 12) * (1.12 - size * 0.24);
      this.tone('sine', 330 * k, 1050 * k, 0.13, 0.75, { glide: 0.055, attack: 0.002 });
      this.tone('triangle', 660 * k, 2000 * k, 0.07, 0.2, { glide: 0.05, attack: 0.002 });
      this.burst('bandpass', 2600, 1300, 0.03, 0.35, { attack: 0.001 });
    }
    tick() { this.tone('sine', 480, 620, 0.05, 0.12); }
    land(size) { this.burst('lowpass', 700, 180, 0.13, 0.3 + size * 0.2); this.tone('sine', 210 - size * 60, 90, 0.11, 0.22); }

    growl() { this.tone('sawtooth', 128, 88, 0.42, 0.4, { lp: 520, q: 3, attack: 0.05 }); this.tone('square', 64, 46, 0.42, 0.18, { lp: 300, attack: 0.05 }); }
    hiss() { this.burst('highpass', 2400, 4200, 0.55, 0.4, { attack: 0.03 }); this.burst('bandpass', 5200, 3600, 0.5, 0.35, { attack: 0.02, q: 2 }); }
    chirp() { this.tone('triangle', 520, 880, 0.17, 0.2, { glide: 0.12, attack: 0.02, lp: 2400 }); }
    meow(sad) {
      const k = sad ? 0.78 : 1;
      this.tone('sawtooth', 430 * k, 760 * k, 0.5, 0.2, { glide: 0.16, end: 360 * k, attack: 0.05, lp: 1500, q: 4 });
    }
    whoosh() { this.burst('bandpass', 420, 1500, 0.24, 0.3, { attack: 0.07 }); }
    boing() { this.tone('sine', 250, 420, 0.1, 0.09, { glide: 0.05 }); }
    toggle(treat) { this.tone('triangle', treat ? 520 : 780, treat ? 780 : 520, 0.09, 0.2); if (treat) this.burst('highpass', 3500, 6000, 0.09, 0.16, { at: 0.03 }); }
    flop() { this.tone('sine', 190, 52, 0.24, 0.7); this.burst('lowpass', 1500, 200, 0.2, 0.55); this.tone('triangle', 300, 520, 0.14, 0.15, { at: 0.14 }); }
    zone() { [0, 4, 7, 12].forEach((n, i) => this.tone('triangle', 660 * Math.pow(2, n / 12), 660 * Math.pow(2, n / 12), 0.28, 0.2, { at: 0.08 + i * 0.065 })); }
    slap() { this.burst('bandpass', 2600, 500, 0.12, 1, { attack: 0.001 }); this.tone('sine', 240, 48, 0.24, 0.9); this.burst('bandpass', 600, 2600, 0.45, 0.25, { at: 0.06, attack: 0.1 }); }
    step() { this.tone('sine', 150, 85, 0.06, 0.13); }
    poof() { this.burst('lowpass', 2600, 240, 0.5, 0.8, { attack: 0.012 }); this.tone('sine', 120, 420, 0.3, 0.4, { glide: 0.2 }); }
    win() {
      [[0, 0], [4, 0.11], [7, 0.22], [12, 0.33], [9, 0.5], [12, 0.61], [16, 0.74]].forEach(([n, at]) => {
        const f = 523 * Math.pow(2, n / 12);
        this.tone('triangle', f, f, 0.42, 0.26, { at }); this.tone('sine', f / 2, f / 2, 0.4, 0.14, { at });
      });
    }
    lose() { [[7, 0], [6, 0.2], [5, 0.4], [0, 0.62]].forEach(([n, at]) => { const f = 220 * Math.pow(2, n / 12); this.tone('sawtooth', f, f * 0.97, n ? 0.2 : 0.6, 0.2, { at, lp: 900 }); }); }
  };
})(globalThis.RG = globalThis.RG || {});
