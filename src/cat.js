/* 猫：姿态状态机（先转头、再转身）、情绪、表情参数。纯逻辑，不碰 DOM / Canvas。 */
(function (RG) {
  'use strict';
  const U = RG.U, C = RG.CFG, S = RG.Spring, V = RG.V, M = RG.M, R = RG.Rig;

  const DIR = RG.DIR = { W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0] };
  const HOME = { facing: -1, pose: 'side' }; // 默认：猫头朝左

  RG.Cat = class {
    constructor() { this.reset(); }

    reset() {
      this.zones = RG.makeZones();
      this.x = C.cat.x; this.y = C.cat.y;
      this.facing = -1;       // 逻辑朝向：-1 头在左，1 头在右。决定顺逆毛
      this.turn = -1;         // 视觉朝向 -1..1
      this.pose = 'side';     // side | up | crouch | belly
      this.tr = null;         // 进行中的姿态过渡 {to, phase, t, dur, auto}
      this.homeT = 0;
      this.up = 0; this.crouch = 0; this.bellyT = 0;
      this.stand = 0; this.walk = 0; this.cloud = 0; this.hat = 0;
      this.patience = C.patience.max;
      this.anger = 0;         // 逆毛引起的瞬时火气
      this.bliss = 0; this.disdain = 0; this.focus = 0;
      this.want = U.pick(['W', 'A', 'S', 'D']); this.wantT = 4; this.lean = 0;
      this.time = 0; this.blink = 2; this.earTwitch = 0; this.tailPhase = 0;
      this.ears = 0; this.puff = 0;
      this.sq = new S(0, 260, 13);          // 全身挤压回弹
      this.ox = new S(0, 170, 19); this.oy = new S(0, 170, 19); // 头在屏幕平面内的弹性偏移（设计像素）
      this.roll = new S(0, 140, 15); this.yaw = new S(-0.44, 150, 19); this.pitch = new S(0, 150, 19);
      this.face = { open: 1, happy: 0, angry: 0, lid: 0, pupil: 0.6, lx: 0, ly: 0, mouth: 'smile' };
      this.events = [];
      this.solve();
    }

    // 由当前状态解出各部件矩阵；拾取和渲染都只读它
    solve() { this.rig = R.solvePose(this); this.hs = R.project(this.rig.headPos); }

    emit(type, data) { this.events.push(Object.assign({ type }, data)); }
    get isHome() { return this.facing === HOME.facing && this.pose === 'side'; }
    get turning() { return !!this.tr && this.tr.phase === 'move'; }
    get telegraphing() { return !!this.tr && this.tr.phase === 'tele'; }

    // 直接要求转向（手感试玩模式的按钮用）
    askTurn() {
      if (!this.tr) this.startTransition({ facing: -this.facing, pose: 'side' }, false);
    }

    startTransition(to, auto) {
      const T = C.turn;
      let dur = T.upTelegraph;
      if (to.facing !== this.facing || auto) dur = T.telegraph;
      else if (to.pose === 'belly') dur = T.bellyTelegraph;
      this.tr = { to, auto, phase: 'tele', t: 0, dur, flipped: false };
      this.earTwitch = 1;
      this.emit('telegraph', { turn: to.facing !== this.facing, auto });
    }

    // 猫条 / 回正 -> 目标姿态
    updateIntent(dt, treatDir) {
      const T = C.turn, P = C.patience;
      if (this.tr && this.tr.phase === 'move') return this.advanceMove(dt);

      let goal = null, auto = false;
      if (treatDir) {
        this.homeT = U.rand(T.homeMin, T.homeMax);
        if (treatDir === 'A') goal = { facing: -1, pose: 'side' };
        else if (treatDir === 'D') goal = { facing: 1, pose: 'side' };
        else if (treatDir === 'W') goal = { facing: this.facing, pose: 'up' };
        else {
          const ok = this.patience >= (this.pose === 'belly' ? P.bellyKeep : P.bellyEnter);
          goal = { facing: this.facing, pose: ok ? 'belly' : 'crouch' };
        }
      } else if (!this.isHome && !this.manual) {
        this.homeT -= dt;
        if (this.homeT <= 0) { goal = HOME; auto = true; }
      }
      if (this.manual && this.tr) goal = this.tr.to; // 手感模式：按钮发起的转身不会被取消

      const same = goal && goal.facing === this.facing && goal.pose === this.pose;
      if (!goal || same) { this.tr = null; return; } // 预兆阶段可以被及时挽回
      if (!this.tr || this.tr.to.facing !== goal.facing || this.tr.to.pose !== goal.pose)
        this.startTransition(goal, auto);
      this.tr.t += dt;
      if (this.tr.t >= this.tr.dur) {
        this.tr.phase = 'move'; this.tr.t = 0;
        this.tr.from = { turn: this.facing, up: this.up, crouch: this.crouch, belly: this.bellyT };
        this.tr.dur = this.tr.to.facing !== this.facing ? T.body : T.pose;
        this.emit('move', { to: this.tr.to });
      }
    }

    advanceMove(dt) {
      const tr = this.tr, to = tr.to;
      tr.t += dt;
      const k = U.clamp01(tr.t / tr.dur), e = U.smooth(k);
      this.turn = U.lerp(tr.from.turn, to.facing, e);
      this.up = U.lerp(tr.from.up, to.pose === 'up' ? 1 : 0, e);
      this.crouch = U.lerp(tr.from.crouch, to.pose === 'crouch' ? 1 : 0, e);
      this.bellyT = U.lerp(tr.from.belly, to.pose === 'belly' ? 1 : 0, e);
      if (k >= 0.5 && !tr.flipped) {
        tr.flipped = true;
        const flip = this.facing !== to.facing, was = this.pose;
        this.facing = to.facing; this.pose = to.pose;
        if (to.pose === 'belly') { this.sq.v = -5.5; this.emit('flop'); }
        else { this.sq.v = was === 'belly' ? 3 : -2.2; this.emit('settle', { flip }); }
      }
      if (k >= 1) this.tr = null;
    }

    // 当前姿态下能刷到的区域
    activeZones() {
      if (this.pose === 'belly') return [this.zones.belly];
      const flank = this.facing < 0 ? this.zones.right : this.zones.left;
      return this.pose === 'up' ? [this.zones.ruff, flank] : [flank];
    }

    /* 设计坐标处的毛。只看最近的可见表面：头 / 耳 / 尾 / 腿挡住就是挡住，绝不穿到背后。
     * zone 为 null 表示这里刷不到毛；flow 是世界空间、位于切平面内的毛流单位向量。 */
    sample(x, y) {
      const hit = R.pick(this.rig, x, y);
      if (!hit) return null;
      hit.zone = null; hit.dist = 1e9;
      if (hit.part !== 'torso') return hit;
      let best = null;
      for (const id of RG.ZONES) for (const t of this.zones[id].tufts) {
        const d = V.dist(t.p, hit.local);
        if (d < hit.dist && V.dot(t.n, hit.ln) > 0.2) { hit.dist = d; best = t; }
      }
      if (!best) return hit;
      const z = this.zones[best.zone];
      if (hit.dist < C.brush.touch && this.activeZones().includes(z)) {
        hit.zone = z;
        hit.flow = V.tangent(M.dir(this.rig.torso, best.f), hit.n);
      }
      return hit;
    }

    // 沿表面影响半径内的毛簇；法线夹角过滤防止跨曲面误伤
    eachNear(hit, rad, zoneOnly, fn) {
      if (!hit || !hit.local) return;
      for (const z of this.activeZones()) {
        if (zoneOnly && z !== zoneOnly) continue;
        for (const t of z.tufts) {
          const d = V.dist(t.p, hit.local) / rad;
          if (d < 1 && V.dot(t.n, hit.ln) > 0.2) fn(t, 1 - d * d, z);
        }
      }
    }

    beginStroke() {
      for (const id of RG.ZONES) for (const t of this.zones[id].tufts) t.got = 0;
    }

    // 顺毛滑过 d 像素，返回梳下来的毛量
    groom(hit, d, zone) {
      const B = C.brush;
      let sum = 0;
      this.eachNear(hit, B.radius, zone, (t, w, z) => {
        t.br = Math.max(0, t.br - d * w * 0.03);
        t.shine = Math.min(1, t.shine + d * w * 0.02);
        if (t.g >= 1) return;
        const bonus = z.id === 'belly' ? B.bellyBonus : 1;
        const add = Math.min(d * w * B.gain * bonus, B.strokeCap * bonus - t.got, 1 - t.g);
        if (add <= 0) return;
        t.g += add; t.got += add; sum += add * bonus;
        if (t.g > B.snap) t.g = 1;
      });
      return sum;
    }

    // 逆毛滑过 d 像素：局部炸起；已经完工的区域只炸一下，不会倒退
    ruffle(hit, d) {
      this.eachNear(hit, C.brush.radius, null, (t, w, z) => {
        t.br = Math.min(1, t.br + d * w * 0.022);
        t.shine = 0;
        if (!z.done) t.g = Math.max(0, t.g - d * w * 0.0011);
      });
    }

    // 抬手时检查：快梳完的区域自动收尾。返回新完工的区域 id
    settleZones() {
      const done = [];
      for (const id of RG.ZONES) {
        const z = this.zones[id];
        if (z.done || RG.zoneClean(z) < C.brush.zoneSnap) continue;
        z.done = true;
        for (const t of z.tufts) { t.g = 1; t.shine = 1; }
        done.push(id);
      }
      return done;
    }

    messUp(id) {
      const z = this.zones[id];
      z.done = false;
      for (const t of z.tufts) { t.g = 0; t.br = 1; t.shine = 0; }
      this.sq.v = 4;
    }

    progress(ids) {
      let s = 0, n = 0;
      for (const id of ids || RG.ZONES) for (const t of this.zones[id].tufts) { s += t.g; n++; }
      return s / n;
    }

    /* env: { treatDir, scratchDir, mode, hand:{x,y}, comb:{x,y,down}, calm, scripted } */
    update(dt, env) {
      this.time += dt;
      if (!env.scripted) this.updateIntent(dt, env.treatDir);
      this.updateWant(dt, env);

      // 毛簇的瞬时量回落
      for (const id of RG.ZONES) for (const t of this.zones[id].tufts) {
        if (t.br > 0) t.br = Math.max(0, t.br - dt * 0.55);
        if (t.shine > 0) t.shine = Math.max(0, t.shine - dt * 0.9);
        t.press *= Math.exp(-dt * 14);
      }
      if (env.comb.down && env.comb.onFur && !this.turning)
        this.eachNear(env.comb.hit, C.brush.radius * 1.15, null, (t, w) => { t.press = Math.max(t.press, w); });

      this.anger = Math.max(0, this.anger - dt * 0.75);
      this.sq.step(dt);
      this.updateMood(dt, env);
      this.updateHead(dt, env);
      this.solve();
    }

    updateWant(dt, env) {
      this.wantT -= dt;
      if (this.wantT <= 0) {
        this.want = U.pick(['W', 'A', 'S', 'D'].filter(d => d !== this.want));
        this.wantT = U.rand(C.want.min, C.want.max);
        this.lean = 0; // 头先回中，再拱向新方向，玩家才看得出“换了”
        this.emit('want');
      }
      const show = env.mode === 'scratch' && !this.tr && !env.calm && !env.scripted;
      this.lean = U.damp(this.lean, show ? 1 : 0, show ? 7 : 14, dt);
      const hit = show && env.scratchDir === this.want, miss = show && env.scratchDir && !hit;
      this.bliss = U.damp(this.bliss, hit && this.anger < 0.3 ? 1 : 0, 9, dt);
      this.disdain = U.damp(this.disdain, miss ? 1 : 0, 9, dt);
      this.focus = U.damp(this.focus, env.mode === 'treat' && !env.calm && !env.scripted ? 1 : 0, 9, dt);
      this.scratched = hit;
    }

    updateMood(dt, env) {
      const p = this.patience / C.patience.max;
      // 耳朵：0 竖起放松 → 1 飞机耳 → 2 贴平
      let ears = p > 0.6 ? 0 : p > 0.3 ? (0.6 - p) / 0.3 : 1 + (0.3 - p) / 0.3;
      ears = Math.max(ears, this.anger * 2) * (1 - this.bliss * 0.7);
      if (this.telegraphing) ears *= 0.3;
      this.ears = U.damp(this.ears, ears, 12, dt);
      this.earTwitch = Math.max(0, this.earTwitch - dt * 2.4);
      // 尾巴：轻晃 → 快甩 → 鸡毛掸子
      const speed = U.lerp(7.5, 1.5, U.clamp01(p * 1.25)) + this.anger * 5;
      this.tailPhase += dt * speed;
      this.tailAmp = U.lerp(0.075, 0.035, U.clamp01(p * 1.2));
      const puff = Math.max(this.anger > 0.45 ? this.anger : 0, p < 0.25 ? 1 - p * 2.4 : 0);
      this.puff = U.damp(this.puff, puff, 10, dt);

      this.blink -= dt;
      if (this.blink < -0.13) this.blink = U.rand(1.8, 4.5);

      const f = this.face, k = 16;
      let open = 1, happy = 0, angry = p < 0.35 ? (0.35 - p) * 1.6 : 0, lid = p < 0.6 ? (0.6 - p) * 0.35 : 0;
      let pupil = 0.58, lx = this.facing * 0.25, ly = 0, mouth = 'smile';
      const look = (x, y, s) => {
        const dx = x - this.hs[0], dy = y - this.hs[1], m = Math.hypot(dx, dy) || 1;
        lx = dx / m * s; ly = dy / m * s;
      };
      if (env.won) {
        happy = 1; mouth = 'bliss';
      } else if (env.scripted) {
        angry = 0.45; lid = 0.42; pupil = 0.4; mouth = 'frown';
      } else if (this.anger > 0.12) {
        look(env.comb.x, env.comb.y, 0.95);
        angry = 0.35 + this.anger * 0.6; pupil = U.lerp(0.5, 0.22, this.anger); open = 1.08; lid = 0;
        mouth = this.anger > 0.8 ? 'hiss' : 'frown';
      } else if (this.bliss > 0.4) {
        happy = 1; mouth = 'bliss';
      } else if (this.disdain > 0.4) {
        const d = DIR[this.want];
        lid = 0.5; lx = -(env.hand.x < this.hs[0] ? -1 : 1) * 0.9; ly = -0.5 + d[1] * 0.1;
        pupil = 0.42; angry = 0; mouth = 'flat';
      } else if (this.focus > 0.4) {
        look(env.hand.x, env.hand.y, 1);
        pupil = 0.92; open = 1.12; lid *= 0.4; angry *= 0.5; mouth = env.treatDir ? 'lick' : 'smile';
        if (this.pose === 'crouch') { angry = 0.4; lid = 0.3; pupil = 0.5; mouth = 'flat'; }
      } else if (this.telegraphing) {
        lx = this.tr.to.facing; pupil = 0.75; open = 1.1;
      } else if (env.comb.down) {
        look(env.comb.x, env.comb.y, 0.5);
        if (p > 0.6) lid = 0.28; // 被顺毛刷得很受用
      }
      if (this.blink < 0) open = 0.06;
      f.open = U.damp(f.open, open, 34, dt);
      f.happy = U.damp(f.happy, happy, k, dt); f.angry = U.damp(f.angry, angry, k, dt);
      f.lid = U.damp(f.lid, lid, k, dt); f.pupil = U.damp(f.pupil, pupil, k, dt);
      f.lx = U.damp(f.lx, lx, k, dt); f.ly = U.damp(f.ly, ly, k, dt);
      f.mouth = mouth;
    }

    updateHead(dt, env) {
      const t = this.time;
      const tp = this.tr && this.tr.phase === 'move' ? this.tr.to.pose : this.pose;
      // 身体偏 55°，头单独回转看镜头，只留约 25° 侧脸
      let x = 0, y = Math.sin(t * 1.7) * 2.2, roll = 0, yaw = this.facing * 0.44, pitch = 0;

      if (tp === 'up') { pitch = -0.42; roll = this.facing * -0.08; }
      if (tp === 'crouch') pitch = 0.12;
      if (tp === 'belly') { roll = this.facing * 0.62; yaw = this.facing * 0.1; pitch = -0.1; }

      if (this.telegraphing) { // 先转头
        const to = this.tr.to, k = U.clamp01(this.tr.t / 0.16);
        if (to.facing !== this.facing) { yaw = to.facing * 1.05 * k; x += to.facing * 46 * k; y -= 8 * k; roll += to.facing * 0.10 * k; }
        else if (to.pose === 'side') { yaw = this.facing * -0.4; y += this.pose === 'up' ? 22 : -10; }
        else if (to.pose === 'up') { pitch = -0.35; y -= 18; }
        else { pitch = 0.35; y += 18; }
      }
      if (this.lean > 0.01) { // 把头往想被挠的方向拱、蹭
        const d = DIR[this.want], l = this.lean, rub = Math.sin(t * 5.4) * 6;
        x += (d[0] * 27 + (d[0] ? 0 : rub)) * l;
        y += (d[1] * (d[1] < 0 ? 24 : 18) + (d[0] ? rub * 0.8 : 0)) * l;
        roll += (d[0] * 0.20 + (d[0] ? 0 : rub * 0.012)) * l;
        yaw += d[0] * 0.35 * l; pitch += d[1] * (d[1] < 0 ? 0.3 : -0.45) * l;
      }
      if (this.bliss > 0.05) { x += Math.sin(t * 74) * 1.1 * this.bliss; y += Math.sin(t * 61) * 0.9 * this.bliss; }
      if (this.focus > 0.05 && !this.tr && tp !== 'belly') {
        const dx = env.hand.x - this.hs[0];
        x += U.clamp(dx * 0.10, -18, 18) * this.focus; yaw += U.clamp(dx / 260, -0.6, 0.6) * this.focus;
      }
      if (this.anger > 0.12 && !env.scripted) { // 回头瞪梳子
        const dx = env.comb.x - this.hs[0];
        yaw = U.clamp(dx / 200, -0.95, 0.95); roll -= yaw * 0.08; y -= 8 * this.anger;
        x += Math.sin(t * 50) * 1.6 * this.anger;
      }
      yaw = U.clamp(yaw, -1.05, 1.05); if (!this.telegraphing && this.anger <= 0.12) yaw = U.clamp(yaw, -0.72, 0.72); // 脸始终读得到
      this.ox.to = x; this.oy.to = y; this.roll.to = roll; this.yaw.to = yaw; this.pitch.to = pitch;
      for (const s of [this.ox, this.oy, this.roll, this.yaw, this.pitch]) s.step(dt);
    }
  };
})(globalThis.RG = globalThis.RG || {});
