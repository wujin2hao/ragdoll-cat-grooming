/* 游戏核心：输入 -> 刷毛判定 / 左手 / 耐心 / 胜负。不依赖 DOM，可在 node 里直接跑。 */
(function (RG) {
  'use strict';
  const U = RG.U, C = RG.CFG, DIR = RG.DIR, S = RG.Spring;
  const NOOP_AUDIO = new Proxy({}, { get: () => () => {} });

  RG.Game = class {
    constructor(audio) {
      this.audio = audio || NOOP_AUDIO;
      this.cat = new RG.Cat();
      this.fx = new RG.FX();
      this.mode = 'full';      // full | feel
      this.input = { x: 900, y: 330, down: false, dirs: [] }; // dirs：按下顺序，最后按的生效
      this.hand = { x: new S(300, 230, 17), y: new S(240, 230, 17), mode: 'scratch', swap: 1, dir: null };
      this.reset('menu');
    }

    reset(state) {
      this.state = state || 'play';
      this.stateT = 0;
      this.cat.reset();
      this.cat.manual = this.mode === 'feel';
      this.fx.clear();
      this.comb = { x: this.input.x, y: this.input.y, down: false, onFur: false, tilt: 0, lift: new S(0, 420, 20), jit: 0, load: 0, gone: null };
      this.stroke = null;
      this.rev = 0; this.revFlag = 0;
      this.kind = 'none'; this.speed = 0;
      this.basket = { fur: 0, r: new S(16, 320, 13), hidden: false };
      this.furMax = this.cat.zones.right.tufts.length * 2 + this.cat.zones.ruff.tufts.length +
        this.cat.zones.belly.tufts.length * C.brush.bellyBonus * C.brush.bellyBonus;
      this.chain = 0; this.chainT = 0;
      this.stats = { time: 0, slips: 0, pops: 0, clean: 0 };
      this.winPending = false; this.remess = null; this.heartT = 0; this.flags = {};
      this.hand.mode = 'scratch';
      this.hatS = null; this.cat.swipe = 0;
      this.result = null;
    }

    start() { this.reset('play'); }
    setMode(m) { this.mode = m; this.reset('play'); }

    // ── 输入 ──────────────────────────────────────
    pointer(x, y) { this.input.x = x; this.input.y = y; }

    press() {
      if (this.state !== 'play' || this.comb.down || this.comb.gone) return;
      const c = this.comb;
      c.x = this.input.x; c.y = this.input.y;
      c.down = true; c.lift.to = -1;
      this.stroke = { dist: 0, gained: 0, dx: 0, dy: 0, zone: null };
      this.cat.beginStroke();
      c.onFur = this.cat.sample(c.x, c.y).dist < C.brush.touch;
      if (c.onFur) { this.audio.press(); this.cat.sq.v -= 0.7; }
    }

    release() {
      const c = this.comb, s = this.stroke;
      if (!c.down) return;
      // 甩得很快就抬手时，阻尼还没追上鼠标：把剩下的一小段补算，不吞玩家的操作
      if (this.kind !== 'reverse') this.slide(this.input.x - c.x, this.input.y - c.y);
      c.down = false; c.onFur = false; c.lift.to = 0; c.lift.v = 13;
      this.stroke = null; this.kind = 'none';
      this.finishStroke(s);
    }

    key(k, on) {
      const d = this.input.dirs, i = d.indexOf(k);
      if (i >= 0) d.splice(i, 1);
      if (on) { d.push(k); if (this.state === 'play' && this.mode === 'full') this.audio.boing(); }
    }

    toggleHand() {
      if (this.state !== 'play' || this.mode !== 'full') return;
      this.hand.mode = this.hand.mode === 'scratch' ? 'treat' : 'scratch';
      this.hand.swap = 0;
      this.audio.toggle(this.hand.mode === 'treat');
    }

    releaseAll() { this.release(); this.input.dirs.length = 0; }
    turnCat() { if (this.mode === 'feel' && this.state === 'play') this.cat.askTurn(); }
    messAll() {
      if (this.mode !== 'feel' || this.state !== 'play') return;
      this.cat.messUp('left'); this.cat.messUp('right');
      this.remess = null; this.audio.whoosh();
    }

    // ── 刷毛：沿梳子实际走过的路径逐段判定 ──────────
    slide(mx, my) {
      const d = Math.hypot(mx, my);
      if (d < 0.01) return;
      const n = Math.ceil(d / 9), sx = mx / n, sy = my / n;
      for (let i = 0; i < n; i++) this.slideStep(sx, sy, d / n);
    }

    slideStep(dx, dy, d) {
      const c = this.comb, s = this.stroke, cat = this.cat, F = C.flow;
      c.x += dx; c.y += dy;
      // 笔画方向取最近十几像素的平滑值，手抖不会误判
      const k = 1 - Math.exp(-d / 13);
      s.dx = U.lerp(s.dx, dx / d, k); s.dy = U.lerp(s.dy, dy / d, k);
      const m = cat.sample(c.x, c.y);
      c.onFur = m.dist < C.brush.touch;
      if (!c.onFur || cat.turning) { this.kind = 'none'; return; }

      const len = Math.hypot(s.dx, s.dy) || 1, dot = (s.dx * m.fx + s.dy * m.fy) / len;
      if (dot > F.dot) {
        this.kind = 'smooth';
        const got = cat.groom(c.x, c.y, d, m.zone);
        s.dist += d; s.gained += got; s.zone = m.zone;
        this.rev = Math.max(0, this.rev - d * 1.2);
        if (Math.random() < Math.min(got * 1.6, 0.3)) this.fx.hair(c.x, c.y, dx / d, dy / d);
      } else if (dot < -F.dot) {
        this.kind = 'reverse';
        cat.ruffle(c.x, c.y, d);
        this.rev = Math.min(F.grace + F.ramp * 1.3, this.rev + d);
        cat.anger = Math.max(cat.anger, U.clamp01(0.2 + this.rev / F.hiss * 0.8));
        c.jit = 1; this.chain = 0;
        if (this.rev > F.grace && this.mode === 'full' && !this.winPending) {
          const r = U.lerp(F.rateMin, F.rateMax, U.clamp01((this.rev - F.grace) / F.ramp));
          cat.patience = Math.max(0, cat.patience - r * d);
        }
        this.reactReverse();
      } else this.kind = 'side';
    }

    reactReverse() {
      const hx = this.cat.x + this.cat.hx.x, hy = this.cat.y + this.cat.hy.x - 130, F = C.flow;
      if (this.revFlag < 1 && this.rev > 16) { this.revFlag = 1; this.audio.growl(); this.fx.text('唔…', hx, hy, '#8A5A44', 30); }
      if (this.revFlag < 2 && this.rev > F.grace) { this.revFlag = 2; this.stats.slips++; }
      if (this.revFlag < 3 && this.rev > F.hiss) {
        this.revFlag = 3; this.audio.hiss(); this.fx.texts.length = 0; this.fx.text('嘶——！', hx, hy - 8, '#D8432F', 44);
        this.fx.shake = Math.max(this.fx.shake, 0.35);
      }
    }

    finishStroke(s) {
      if (this.state !== 'play') return;
      const c = this.comb, done = this.cat.settleZones();
      if (s.gained >= C.brush.minPop || done.length) this.pop(c.x, c.y - 14, s.gained);
      else if (s.dist > 40) this.audio.tick(); // 已经很顺的毛：只有轻轻一声，提示这里不用再刷
      for (const id of done) {
        this.audio.zone();
        const [zx, zy] = this.zoneCenter(id);
        this.fx.spark(zx, zy, 18, 420);
        this.cat.sq.v += 2.5;
        if (this.mode === 'feel') this.remess = { id, t: 1.5 };
      }
      if (this.mode === 'full' && RG.ZONES.every(id => this.cat.zones[id].done)) this.winPending = true;
      c.load = 0;
    }

    zoneCenter(id) {
      const p = id === 'belly' ? [24, -98] : id === 'ruff' ? [-196, -140] : [60, -140];
      return [this.cat.x + p[0] * -this.cat.facing, this.cat.y + p[1]];
    }

    pop(x, y, gained) {
      const size = U.clamp01(gained / 11);
      this.stats.pops++;
      this.audio.pop(this.chain, size);
      this.chain++; this.chainT = 1.2;
      this.fx.popBurst(x, y, size);
      this.cat.sq.v += 1 + size * 1.6;
      const B = C.basket;
      this.fx.throwBall(x, y, B.x + U.rand(-14, 14), B.y - 62, 0.35 + size * 0.65, () => {
        this.basket.fur += gained;
        this.basket.r.to = this.ballR();
        this.basket.r.v += 90 + size * 120;
        this.audio.land(size);
        if (this.winPending && this.state === 'play' && !this.fx.balls.length) this.win();
      });
    }
    // 总进度：HUD 与结算共用，四个区各占一份
    total() {
      const ids = this.mode === 'full' ? RG.ZONES : ['right', 'left'];
      return ids.reduce((s, id) => s + Math.min(1, RG.zoneClean(this.cat.zones[id]) / C.brush.zoneSnap), 0) / ids.length;
    }
    ballR() { return 16 + 62 * Math.sqrt(U.clamp01(this.basket.fur / this.furMax)); }

    // ── 主循环 ────────────────────────────────────
    update(dt) {
      this.stateT += dt;
      const cat = this.cat, c = this.comb, play = this.state === 'play', full = this.mode === 'full';
      const dir = play && full ? this.input.dirs[this.input.dirs.length - 1] || null : null;
      const treat = this.hand.mode === 'treat';
      this.hand.dir = dir;

      this.updateComb(dt);
      const treatDir = treat ? dir : null, scratchDir = treat ? null : dir;
      cat.update(dt, {
        treatDir, scratchDir, mode: this.hand.mode, comb: c,
        hand: { x: this.hand.x.x, y: this.hand.y.x },
        calm: this.state === 'menu' || !full, scripted: this.state === 'win' || this.state === 'lose', won: this.state === 'win'
      });
      this.updateHand(dt, dir, treat);
      this.handleCatEvents();

      if (play) {
        this.stats.time += dt;
        if (full && !this.winPending) this.updatePatience(dt, treatDir);
        if (this.remess && (this.remess.t -= dt) <= 0) { cat.messUp(this.remess.id); this.audio.whoosh(); this.remess = null; }
      } else if (this.state === 'win') this.updateWin(dt);
      else if (this.state === 'lose') this.updateLose(dt);

      this.chainT -= dt; if (this.chainT <= 0) this.chain = 0;
      if (this.kind !== 'reverse') this.rev = Math.max(0, this.rev - dt * 130);
      if (this.rev < 8 && this.revFlag) this.revFlag = 0;
      this.basket.r.step(dt);
      this.fx.update(dt);
      this.audio.purr(play && cat.bliss > 0.3 ? cat.bliss : this.state === 'win' && this.stateT > 0.9 ? 0.6 : 0);
    }

    updateComb(dt) {
      const c = this.comb, B = C.brush;
      c.jit = Math.max(0, c.jit - dt * 7);
      c.lift.step(dt);
      if (c.gone) {
        const g = c.gone; g.vy += 900 * dt; c.x += g.vx * dt; c.y += g.vy * dt; c.tilt += g.vr * dt;
        return;
      }
      if (this.state === 'lose') return; // 由 updateLose 接管
      const follow = !c.down || !c.onFur ? B.followAir : this.kind === 'reverse' ? B.followReverse : B.followFur;
      const k = 1 - Math.exp(-follow * dt), mx = (this.input.x - c.x) * k, my = (this.input.y - c.y) * k;
      const px = c.x, py = c.y;
      if (c.down) {
        if (Math.hypot(mx, my) > 0.05) this.slide(mx, my); else this.kind = c.onFur ? 'side' : 'none';
        c.load = U.damp(c.load, U.clamp01(this.stroke.gained / 11), 14, dt);
      } else { c.x += mx; c.y += my; }
      const sp = Math.hypot(c.x - px, c.y - py) / dt;
      this.speed = U.damp(this.speed, sp, 22, dt);
      c.tilt = U.damp(c.tilt, U.clamp((c.x - px) / dt / 2600, -0.35, 0.35), 16, dt);
      this.audio.brush(c.down ? this.kind : 'none', this.speed, this.stroke ? this.stroke.dist : 0);
    }

    updateHand(dt, dir, treat) {
      const h = this.hand, cat = this.cat, hx = cat.x + cat.hx.x, hy = cat.y + cat.hy.x;
      const f = cat.turn < 0 ? -1 : 1;
      let x = hx + f * 176, y = hy - 74;
      if (dir && !treat) {
        const d = DIR[dir];
        x = hx + d[0] * 142; y = hy + (d[1] < 0 ? -128 : d[1] * 112) + (d[0] ? 14 : 0);
      } else if (dir) {
        if (dir === 'A' || dir === 'D') { x = cat.x + DIR[dir][0] * 420; y = cat.y - 262; }
        else if (dir === 'W') { x = cat.x + f * 345; y = cat.y - 468; }
        else { x = cat.x + f * 445; y = cat.y - 62; }
      } else y += Math.sin(cat.time * 2.1) * 6;
      h.x.to = U.clamp(x, 70, C.stage.w - 70); h.y.to = U.clamp(y, 92, 650);
      h.x.step(dt); h.y.step(dt);
      h.swap = Math.min(1, h.swap + dt * 5.5);
    }

    handleCatEvents() {
      for (const e of this.cat.events) {
        if (this.state !== 'play') continue;
        if (e.type === 'telegraph' && e.turn) this.audio.chirp();
        if (e.type === 'move') this.audio.whoosh();
        if (e.type === 'flop') {
          this.audio.flop(); this.fx.shake = Math.max(this.fx.shake, 0.3);
          for (let i = 0; i < 12; i++) this.fx.hair(this.cat.x + U.rand(-180, 180), this.cat.y - 20, U.rand(-2, 2), -1);
        }
      }
      this.cat.events.length = 0;
    }

    updatePatience(dt, treatDir) {
      const P = C.patience, cat = this.cat;
      let r = -P.idle;
      if (treatDir) r = -P.treat;
      else if (cat.scratched && cat.lean > 0.35) {
        r = P.scratch;
        if ((this.heartT -= dt) <= 0) { this.heartT = 0.42; this.fx.heart(this.hand.x.x, this.hand.y.x - 40); }
      }
      cat.patience = U.clamp(cat.patience + r * dt, 0, P.max);
      if (cat.patience <= 0) this.lose();
    }

    // ── 赢：蓬成云朵 -> 毛球飞起 -> 变成毛线小帽 ───
    win() {
      this.release();
      this.state = 'win'; this.stateT = 0;
      const cat = this.cat;
      cat.tr = null; cat.patience = C.patience.max;
      this.cloud = new S(0, 150, 9); this.cloud.to = 1;
      this.audio.poof(); this.audio.win();
      this.fx.flash = 0.8; this.fx.shake = 0.5;
      this.fx.spark(cat.x, cat.y - 190, 46, 900);
      for (let i = 0; i < 26; i++) this.fx.popBurst(cat.x + U.rand(-160, 160), cat.y - U.rand(60, 300), 0.1);
      this.result = { win: true, time: this.stats.time, slips: this.stats.slips, pops: this.stats.pops };
    }

    updateWin(dt) {
      const cat = this.cat, T = this.stateT;
      this.relax(dt);
      cat.cloud = this.cloud.step(dt);
      cat.anger = 0;
      if (T > 0.75 && !this.flags.fly) {
        this.flags.fly = true; this.basket.hidden = true;
        this.fx.throwBall(C.basket.x, C.basket.y - 60, cat.x, cat.y - 372, 1.9, () => {
          this.hatS = new S(0, 260, 11); this.hatS.to = 1;
          this.audio.pop(5, 0.2); this.audio.zone();
          this.fx.spark(cat.x, cat.y - 380, 22, 460);
        });
      }
      if (this.hatS && this.flags.fly) cat.hat = this.hatS.step(dt);
      if (T > 1.4 && (this.heartT -= dt) <= 0) { this.heartT = 0.5; this.fx.heart(cat.x + U.rand(-150, 150), cat.y - 300); }
    }

    // ── 输：拍飞梳子 -> 顶着真实的半成品发型走掉 ───
    lose() {
      this.release();
      this.state = 'lose'; this.stateT = 0;
      this.cat.tr = null; this.cat.anger = 1;
      this.result = {
        win: false, time: this.stats.time, slips: this.stats.slips, pops: this.stats.pops,
        progress: this.total(), zones: RG.ZONES.map(id => RG.zoneClean(this.cat.zones[id]))
      };
      this.audio.brush('none', 0, 0); this.audio.growl();
    }

    updateLose(dt) {
      const cat = this.cat, T = this.stateT, c = this.comb;
      this.relax(dt);
      cat.anger = T < 0.9 ? 1 : Math.max(0, 1 - (T - 0.9) * 3);
      cat.swipe = T < 0.24 ? -T / 0.24 : T < 0.36 ? U.lerp(-1, 1, (T - 0.24) / 0.12) : Math.max(0, 1 - (T - 0.36) / 0.4);
      if (T < 0.3) { // 梳子被“吸”到爪子前，保证这一巴掌一定拍中
        const k = 1 - Math.exp(-16 * dt);
        c.x += (cat.x + cat.facing * 330 - c.x) * k; c.y += (cat.y - 170 - c.y) * k;
      } else if (!c.gone) {
        c.gone = { vx: cat.facing * 1500, vy: -780, vr: cat.facing * 26 };
        this.audio.slap(); this.fx.shake = 1; this.fx.flash = 0.35;
        this.fx.text('啪！', cat.x + cat.facing * 320, cat.y - 240, '#D8432F', 76);
        this.fx.spark(c.x, c.y, 16, 700);
      }
      if (T > 1.0) {
        if (!this.flags.sad) { this.flags.sad = true; this.audio.lose(); }
        cat.stand = U.damp(cat.stand, 1, 9, dt);
        const v = U.clamp01((T - 1.2) / 0.35) * 340, w0 = cat.walk;
        cat.x += cat.facing * v * dt; cat.walk += v * dt / 40;
        if (Math.floor(w0 / Math.PI) !== Math.floor(cat.walk / Math.PI) && cat.x > -200 && cat.x < 1480) this.audio.step();
      }
    }

    relax(dt) {
      const cat = this.cat;
      cat.pose = 'side'; cat.turn = U.damp(cat.turn, cat.facing, 14, dt);
      cat.up = U.damp(cat.up, 0, 12, dt); cat.crouch = U.damp(cat.crouch, 0, 12, dt); cat.bellyT = U.damp(cat.bellyT, 0, 12, dt);
    }

    get resultReady() { return (this.state === 'win' && this.stateT > 2.3) || (this.state === 'lose' && this.stateT > 3.7); }
  };
})(globalThis.RG = globalThis.RG || {});
